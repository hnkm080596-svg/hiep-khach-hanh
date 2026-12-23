// Static render performance invariants protecting WebGL2 single-pass transparency,
// shader cache stability, PointLight ownership, live HUD CSS compositing, and UI/map asset budgets.

import { existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PROJECT_ROOT, readRepoFile, toPosix, walkRepoFiles } from './helpers/scanFiles'

const MAX_UI_OR_MAP_ASSET_BYTES = 512 * 1024

const CLOSED_3D_DOUBLE_SIDE_ALLOWLIST: Readonly<Record<string, { readonly maxCount: number; readonly reason: string }>> = {
  // Inward-wound halo sword blade + single-sided crossguard (`depthWrite: true, NormalBlending`); FrontSide would cull visible back faces.
  'src/game/ws3d/ws3dFloatingSwordHalo.ts': { maxCount: 1, reason: 'closed-3d halo spirit sword geometry' },
  // Closed-3D fallback flying_sword_dao mesh with depthWrite: true & NormalBlending fade-in/out.
  'src/game/ws3d/ws3dVfxVoDangChanVo.ts': { maxCount: 1, reason: 'closed-3d fallback flying sword mesh' },
}

const LIGHT_OWNER_ALLOWLIST = new Set([
  'src/game/ws3d/ws3dDayNight.ts',
  'src/game/ws3d/ws3dDynamicLightPool.ts',
  'src/game/ws3d/ws3dHeroLanternLight.ts',
  'src/game/ws3d/ws3dHostInput.ts',
  'src/game/ws3d/ws3dOcclusion.ts',
  'src/game/ws3d/ws3dVfxPools.ts',
])

const MAT_CTOR_RE = /\bnew\s+THREE\.(MeshBasicMaterial|MeshStandardMaterial|MeshLambertMaterial|MeshPhongMaterial|ShaderMaterial|RawShaderMaterial|PointsMaterial|SpriteMaterial)\s*\(\s*\{/g
const LIGHT_CTOR_RE = /\bnew\s+THREE\.(PointLight|DirectionalLight|HemisphereLight|AmbientLight|SpotLight|RectAreaLight)\b/g

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1')
}

function extractBalancedBlock(src: string, openBraceIdx: number): string {
  let depth = 1
  let i = openBraceIdx + 1
  while (i < src.length && depth > 0) {
    if (src[i] === '{') depth += 1
    else if (src[i] === '}') depth -= 1
    i += 1
  }
  return src.slice(openBraceIdx, i)
}

function findDoubleSideMaterialViolations(file: string, raw: string): string[] {
  const clean = stripComments(raw)
  const allow = CLOSED_3D_DOUBLE_SIDE_ALLOWLIST[file]
  const violations: string[] = []
  let allowedSeen = 0
  let m: RegExpExecArray | null
  MAT_CTOR_RE.lastIndex = 0
  while ((m = MAT_CTOR_RE.exec(clean)) !== null) {
    const braceIdx = m.index + m[0].length - 1
    const block = extractBalancedBlock(clean, braceIdx)
    const hasDouble = /\bside\s*:\s*THREE\.DoubleSide\b/.test(block)
    const hasTransp = /\btransparent\s*:\s*true\b/.test(block)
    const hasSinglePass = /\bforceSinglePass\s*:\s*true\b/.test(block)
    if (!hasDouble || !hasTransp || hasSinglePass) continue
    const lineNo = clean.slice(0, m.index).split(/\r?\n/).length
    if (allow && /\bdepthWrite\s*:\s*true\b/.test(block) && /\bblending\s*:\s*THREE\.NormalBlending\b/.test(block)) {
      allowedSeen += 1
      if (allowedSeen <= allow.maxCount) continue
    }
    violations.push(`${file}:${lineNo} DoubleSide+transparent material missing forceSinglePass: true`)
  }
  const lines = clean.split(/\r?\n/)
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!
    if (!/\.side\s*=\s*THREE\.DoubleSide\b/.test(line)) continue
    const win = lines.slice(Math.max(0, i - 2), Math.min(lines.length, i + 4)).join(' ')
    if (/\.transparent\s*=\s*true\b/.test(win) && !/(forceSinglePass|enforceSinglePassMaterial|enforceSinglePassSubtree)/.test(win)) {
      violations.push(`${file}:${i + 1} imperative DoubleSide+transparent missing forceSinglePass`)
    }
  }
  return violations
}

function findMaterialNeedsUpdateViolations(file: string, raw: string): string[] {
  if (file === 'src/game/ws3d/ws3dMaterialPolicy.ts') return []
  const lines = stripComments(raw).split(/\r?\n/)
  const out: string[] = []
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!
    if (!/\.needsUpdate\s*=\s*true\b/.test(line) || /\bshadow\.needsUpdate\b/.test(line)) continue
    const win = lines.slice(Math.max(0, i - 2), Math.min(lines.length, i + 2)).join(' ')
    if (/\.(blending|alphaTest|map)\s*=/.test(win)) {
      out.push(`${file}:${i + 1} runtime material needsUpdate flip (${line.trim()})`)
    }
  }
  return out
}

function extractCssSources(file: string, raw: string): string {
  if (file.endsWith('.css')) return raw
  const blocks: string[] = []
  for (const m of raw.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    blocks.push(m[1] ?? '')
  }
  return blocks.join('\n')
}

function findCssPerfViolations(file: string, raw: string): string[] {
  const css = extractCssSources(file, raw).replace(/\/\*[\s\S]*?\*\//g, '')
  const out: string[] = []
  if (/\bfilter\s*:[^;]*\bdrop-shadow\s*\(/i.test(css)) {
    out.push(`${file}: contains forbidden filter: drop-shadow`)
  }
  if (/(?:-webkit-)?backdrop-filter\s*:/i.test(css)) {
    out.push(`${file}: contains forbidden backdrop-filter`)
  }
  const kfRe = /@keyframes\s+[\w-]+\s*\{/gi
  let km: RegExpExecArray | null
  while ((km = kfRe.exec(css)) !== null) {
    const block = extractBalancedBlock(css, km.index + km[0].length - 1)
    if (/\b(filter|box-shadow)\s*:/i.test(block)) {
      out.push(`${file}: @keyframes animates filter or box-shadow`)
    }
  }
  for (const m of css.matchAll(/\btransition(?:-property)?\s*:([^;{}]+)/gi)) {
    const decl = m[1] ?? ''
    if (/\b(width|all)\b/i.test(decl)) {
      out.push(`${file}: CSS transition animates width/all (${decl.trim()})`)
    }
  }
  return out
}

function collectFilesRecursive(relDir: string): string[] {
  const root = join(PROJECT_ROOT, relDir)
  if (!existsSync(root)) return []
  const out: string[] = []
  const stack = [root]
  while (stack.length > 0) {
    const dir = stack.pop()!
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (entry.isFile()) out.push(full)
    }
  }
  return out.sort()
}

describe('architecture: WS3D render perf, HUD CSS compositing, and asset budgets', () => {
  it('Rule 1 & 2: requires forceSinglePass on DoubleSide+transparent mats and bans runtime material needsUpdate flips', () => {
    const ws3dFiles = walkRepoFiles('src/game/ws3d', ['.ts']).filter((f) => !f.endsWith('.test.ts'))
    const violations: string[] = []
    for (const file of ws3dFiles) {
      const raw = readRepoFile(file)
      violations.push(...findDoubleSideMaterialViolations(file, raw))
      violations.push(...findMaterialNeedsUpdateViolations(file, raw))
    }
    expect(violations).toEqual([])
  })

  it('Rule 3: restricts THREE.*Light construction strictly to canonical light owner files', () => {
    const srcFiles = walkRepoFiles('src', ['.ts', '.vue']).filter((f) => !f.endsWith('.test.ts'))
    const violations: string[] = []
    for (const file of srcFiles) {
      if (LIGHT_OWNER_ALLOWLIST.has(file)) continue
      const clean = stripComments(readRepoFile(file))
      LIGHT_CTOR_RE.lastIndex = 0
      const match = LIGHT_CTOR_RE.exec(clean)
      if (match) violations.push(`${file}: unauthorized ${match[0]}`)
    }
    expect(violations).toEqual([])
  })

  it('Rule 4 & 5: bans drop-shadow, backdrop-filter, keyframe filter/box-shadow, and width transitions in live world UI', () => {
    const requiredTargets = [
      'src/components/shell/LoadingScreen.vue',
      'src/assets/wuxia-tokens.css',
    ]
    for (const req of requiredTargets) {
      expect(existsSync(join(PROJECT_ROOT, req))).toBe(true)
    }
    const liveOverlayDirs = [
      'src/components/world',
      'src/components/convoy',
      'src/components/dungeon',
      'src/components/fx',
      'src/components/homestead',
      'src/components/jianghu',
      'src/components/multiplayer',
      'src/components/profession',
      'src/components/sect',
      'src/components/shell',
      'src/components/breakthrough',
    ]
    const targets = [
      ...liveOverlayDirs.flatMap((dir) => walkRepoFiles(dir, ['.vue'])),
      ...requiredTargets,
    ]
    const violations: string[] = []
    for (const file of targets) {
      violations.push(...findCssPerfViolations(file, readRepoFile(file)))
    }
    expect(violations).toEqual([])
  })

  it('Rule 6: keeps every published UI and map asset <= 512 KB', () => {
    const violations: string[] = []
    for (const dir of ['public/assets/ui', 'public/assets/maps']) {
      for (const full of collectFilesRecursive(dir)) {
        const size = statSync(full).size
        if (size > MAX_UI_OR_MAP_ASSET_BYTES) {
          violations.push(`${toPosix(full)} (${Math.round(size / 1024)} KB > 512 KB)`)
        }
      }
    }
    expect(violations).toEqual([])
  })
})
