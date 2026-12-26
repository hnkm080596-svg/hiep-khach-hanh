// Verifies every Wuxia 9-slice chrome PNG and bundled UI font referenced by Wave 0 exists on disk.

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import chromeManifest from '@/ui/wuxia-chrome.json'
import {
  CANONICAL_BESPOKE_PASSIVE_IDS,
  CANONICAL_BESPOKE_SKILL_IDS,
  CANONICAL_XINFA_BOOK_SCROLL_IDS,
  HUD_V3_MANIFEST,
  WUXIA_VO_HOC_SEAL,
  wuxiaHudV3Url,
  wuxiaLucCanSealUrl,
  wuxiaPassiveIconUrl,
  wuxiaSealIconUrl,
  wuxiaSealStateIconUrl,
  wuxiaSkillIconUrl,
  wuxiaSkillTagUrl,
  wuxiaTalentNodeIconUrl,
} from '@/ui/wuxiaChrome'
import { WUXIA_UI_TOKENS, wuxiaVar, type WuxiaTokenKey } from '@/ui/wuxiaTokens'
import { HEART_METHOD_AURA_SPECS } from '@/game/ws3d/ws3dHeartMethodAuraSpecs'
import { REAL_HERBS_CATALOG } from '@/data/professions/realHerbsCatalog'
import { hasSyncedBinaryAssets } from './helpers/binaryAssetsGuard'
import { PROJECT_ROOT } from './helpers/scanFiles'

describe('wuxia UI foundation disk assets', () => {
  it('maintains 1:1 token parity between wuxiaTokens.ts and src/assets/wuxia-tokens.css', () => {
    const cssSource = fs.readFileSync(path.join(PROJECT_ROOT, 'src/assets/wuxia-tokens.css'), 'utf8')
    const cssVars = new Set<string>()
    for (const match of cssSource.matchAll(/(--hk-[a-z0-9-]+)\s*:/g)) {
      if (match[1]) cssVars.add(match[1])
    }

    const tokenKeys = Object.keys(WUXIA_UI_TOKENS) as WuxiaTokenKey[]
    for (const key of tokenKeys) {
      const varExpr = wuxiaVar(key)
      const varName = varExpr.slice('var('.length, -1)
      expect(cssVars.has(varName), `Missing CSS variable ${varName}`).toBe(true)
    }
    expect(cssVars.size).toBe(tokenKeys.length)
  })

  it('ensures all 44 nine-slice chrome PNGs (1x/2x) and Wave 0 fonts exist under public/', () => {
    const hasBinaries = hasSyncedBinaryAssets()
    expect(chromeManifest.assets.length).toBe(44)
    for (const asset of chromeManifest.assets) {
      expect(asset.status).toBe('ready')
      if (hasBinaries) {
        const abs1x = path.join(PROJECT_ROOT, 'public', asset.url1x.replace(/^\/+/, ''))
        const abs2x = path.join(PROJECT_ROOT, 'public', asset.url2x.replace(/^\/+/, ''))
        expect(fs.existsSync(abs1x), `Missing 1x asset: ${abs1x}`).toBe(true)
        expect(fs.existsSync(abs2x), `Missing 2x asset: ${abs2x}`).toBe(true)
      }
    }

    const requiredTrackedFonts = [
      'public/assets/fonts/UTM-Ong-Do-Gia-Regular.woff2',
      'public/assets/fonts/source-serif-4/regular.woff2',
      'public/assets/fonts/source-serif-4/bold.woff2',
    ]
    for (const rel of requiredTrackedFonts) {
      expect(fs.existsSync(path.join(PROJECT_ROOT, rel)), `Missing font file: ${rel}`).toBe(true)
    }

    if (!hasBinaries) return

    const requiredStaticFiles = [
      'public/assets/ui/wuxia-ui/controls/button-primary-v1.png',
      'public/assets/ui/wuxia-ui/controls/button-secondary-v1.png',
      'public/assets/ui/wuxia-ui/controls/character-card-nine-slice-v2.png',
      'public/assets/ui/wuxia-ui/controls/equipment-filter-normal-v2.png',
      'public/assets/ui/wuxia-ui/controls/equipment-filter-selected-v2.png',
      'public/assets/ui/wuxia-ui/controls/equipment-filter-pressed-v2.png',
      'public/assets/ui/wuxia-ui/controls/equipment-level-seal-v1.png',
      'public/assets/ui/wuxia-ui/controls/equipment-slot-weapon-v1.png',
      'public/assets/ui/wuxia-ui/controls/equipment-slot-helmet-v1.png',
      'public/assets/ui/wuxia-ui/controls/equipment-slot-armor-v1.png',
      'public/assets/ui/wuxia-ui/controls/equipment-slot-boots-v1.png',
      'public/assets/ui/wuxia-ui/controls/equipment-slot-ring-v1.png',
      'public/assets/ui/wuxia-ui/controls/equipment-slot-necklace-v1.png',
      'public/assets/ui/wuxia-ui/controls/equipment-slot-mount-v1.png',
      'public/assets/ui/wuxia-ui/controls/item-slot-v1.png',
      'public/assets/ui/wuxia-ui/controls/inspector-v1.png',
      'public/assets/ui/wuxia-ui/runtime/slider-track@2x.png',
      'public/assets/ui/wuxia-ui/runtime/slider-thumb@2x.png',
      'public/assets/ui/wuxia-ui/source/shared-paper-page-v1.png',
      'public/assets/ui/wuxia-ui/source/shared-title-cloud-v1.png',
      'public/assets/ui/wuxia-ui/dialog/dialog-frame-ornate-v1.png',
      'public/assets/ui/wuxia-ui/dialog/title-banner-crest-v1.png',
      'public/assets/ui/wuxia-ui/dialog/badge-alert-v1.png',
      'public/assets/ui/wuxia-ui/dialog/badge-info-v1.png',
      'public/assets/ui/wuxia-ui/dialog/divider-ornate-v1.png',
      'public/assets/ui/wuxia-ui/dialog/info-card-v1.png',
      'public/assets/ui/wuxia-ui/dialog/button-gold-v1.png',
      'public/assets/ui/wuxia-ui/dialog/button-dark-v1.png',
      'public/assets/ui/wuxia-ui/dialog/button-close-v1.png',
    ]
    for (const rel of requiredStaticFiles) {
      expect(fs.existsSync(path.join(PROJECT_ROOT, rel)), `Missing file: ${rel}`).toBe(true)
    }

    const dockIconIds = [
      'compass',
      'character',
      'technique',
      'inventory',
      'quest',
      'settings',
      'homestead',
      'sect',
      'professions',
      'dungeon',
      'merchant',
      'jianghu_online',
    ]
    const dockStates = ['normal', 'hover', 'active', 'pressed', 'locked']
    for (const id of dockIconIds) {
      for (const st of dockStates) {
        const rel = `public/assets/ui/wuxia-ui/controls/dock-v1/icon-${id}-${st}.png`
        expect(fs.existsSync(path.join(PROJECT_ROOT, rel)), `Missing dock icon: ${rel}`).toBe(true)
      }
    }

    const skillIcons = [
      'fist_basic',
      'palm_heavy',
      'sword_slash',
      'blade_cleave',
      'agile_step',
      'ultimate_seal',
      'parry_guard',
      'fist_burst',
      'poison_palm',
      'music_wave',
    ]
    for (const sk of skillIcons) {
      const rel = `public/assets/ui/wuxia-skills/${sk}.png`
      expect(fs.existsSync(path.join(PROJECT_ROOT, rel)), `Missing wuxia skill icon: ${rel}`).toBe(true)
    }
  })

  it('ensures all 54 painterly wuxia-seals RGBA PNGs (256x256) and 6 M3 skill-tags PNGs exist on disk', () => {
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const statefulBases = [
      'pianxiang-yin',
      'pianxiang-rou',
      'pianxiang-yang',
      'pianxiang-gang',
      'pianxiang-du',
      'weapon-quyen',
      'weapon-kiem',
      'weapon-dao',
      'weapon-con',
      'weapon-amkhi',
      'weapon-amluat',
      'luccan-tili',
      'luccan-shenfa',
      'luccan-gengu',
      'luccan-neili',
      'luccan-zhijue',
      'luccan-jingjue',
    ] as const
    expect(WUXIA_VO_HOC_SEAL).toBe('vo-hoc')
    const singleIcons = ['tam-dac', 'tan-cong', WUXIA_VO_HOC_SEAL] as const
    const sealIcons: string[] = [
      ...singleIcons,
      ...statefulBases.flatMap((base) => [base, `${base}-dim`, `${base}-active`]),
    ]
    const hasBinaries = hasSyncedBinaryAssets()

    if (hasBinaries) {
      const sealDir = path.join(PROJECT_ROOT, 'public/assets/ui/wuxia-ui/icons/wuxia-seals')
      const actualFiles = fs
        .readdirSync(sealDir, { withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => e.name)
        .sort()
      const expectedFiles = sealIcons.map((name) => `${name}.png`).sort()
      expect(actualFiles, 'Unexpected or missing files in public/assets/ui/wuxia-ui/icons/wuxia-seals/').toEqual(
        expectedFiles,
      )
    }

    const stripQuery = (url: string): string => url.split('?')[0] ?? url

    for (const base of statefulBases) {
      expect(wuxiaSealStateIconUrl(base, 'normal')).toMatch(
        new RegExp(`^/assets/ui/wuxia-ui/icons/wuxia-seals/${base}\\.png\\?v=\\d+$`),
      )
      expect(wuxiaSealStateIconUrl(base, 'dim')).toMatch(
        new RegExp(`^/assets/ui/wuxia-ui/icons/wuxia-seals/${base}-dim\\.png\\?v=\\d+$`),
      )
      expect(wuxiaSealStateIconUrl(base, 'active')).toMatch(
        new RegExp(`^/assets/ui/wuxia-ui/icons/wuxia-seals/${base}-active\\.png\\?v=\\d+$`),
      )
    }

    expect(wuxiaLucCanSealUrl('tiLi', 'active')).toMatch(
      /^\/assets\/ui\/wuxia-ui\/icons\/wuxia-seals\/luccan-tili-active\.png\?v=\d+$/,
    )

    for (const name of sealIcons) {
      const versionedUrl = wuxiaSealIconUrl(name)
      expect(versionedUrl).toMatch(
        new RegExp(`^/assets/ui/wuxia-ui/icons/wuxia-seals/${name}\\.png\\?v=\\d+$`),
      )
      if (!hasBinaries) continue
      const relUrl = stripQuery(versionedUrl).replace(/^\/+/, '')
      const abs = path.join(PROJECT_ROOT, 'public', relUrl)
      expect(fs.existsSync(abs), `Missing wuxia seal icon: ${abs}`).toBe(true)
      const buf = fs.readFileSync(abs)
      expect(buf.length, `Seal icon ${name}.png is unexpectedly small`).toBeGreaterThanOrEqual(26)
      expect(buf.subarray(0, 8).equals(pngSignature), `Invalid PNG signature: ${name}.png`).toBe(true)
      expect(buf.subarray(12, 16).toString('ascii'), `Missing IHDR chunk: ${name}.png`).toBe('IHDR')
      const width = buf.readUInt32BE(16)
      const height = buf.readUInt32BE(20)
      const colorType = buf[25]
      expect(width, `Expected 256px width for ${name}.png`).toBe(256)
      expect(height, `Expected 256px height for ${name}.png`).toBe(256)
      expect(colorType, `Expected RGBA color type (6) for ${name}.png`).toBe(6)
    }

    const expectedTags = [
      { id: 'vo' as const, w: 300, h: 175 },
      { id: 'tuyet' as const, w: 300, h: 175 },
      { id: 'than' as const, w: 300, h: 175 },
      { id: 'tran' as const, w: 300, h: 175 },
      { id: 'phan' as const, w: 300, h: 175 },
      { id: 'van' as const, w: 240, h: 210 },
    ]
    if (hasBinaries) {
      const tagDir = path.join(PROJECT_ROOT, 'public/assets/ui/wuxia-ui/icons/skill-tags')
      const actualTagFiles = fs
        .readdirSync(tagDir, { withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => e.name)
        .sort()
      expect(actualTagFiles).toEqual(expectedTags.map((t) => `tag-${t.id}.png`).sort())
    }

    for (const tag of expectedTags) {
      const url = wuxiaSkillTagUrl(tag.id)
      expect(url).toMatch(new RegExp(`^/assets/ui/wuxia-ui/icons/skill-tags/tag-${tag.id}\\.png\\?v=\\d+$`))
      if (!hasBinaries) continue
      const abs = path.join(PROJECT_ROOT, 'public', stripQuery(url).replace(/^\/+/, ''))
      const buf = fs.readFileSync(abs)
      expect(buf.subarray(0, 8).equals(pngSignature), `Invalid PNG signature for tag-${tag.id}.png`).toBe(true)
      expect(buf.readUInt32BE(16), `Unexpected width for tag-${tag.id}.png`).toBe(tag.w)
      expect(buf.readUInt32BE(20), `Unexpected height for tag-${tag.id}.png`).toBe(tag.h)
      expect(buf[25], `Expected RGBA color type (6) for tag-${tag.id}.png`).toBe(6)
    }

    expect(CANONICAL_XINFA_BOOK_SCROLL_IDS.size).toBe(47)
    if (hasBinaries) {
      const booksDir = path.join(PROJECT_ROOT, 'public/assets/ui/wuxia-ui/xinfa/books')
      const actualBookFiles = fs
        .readdirSync(booksDir, { withFileTypes: true })
        .filter((e) => e.isFile() && e.name.endsWith('.png'))
        .map((e) => e.name)
        .sort()
      const expectedBookFiles = [...CANONICAL_XINFA_BOOK_SCROLL_IDS].map((id) => `${id}.png`).sort()
      expect(actualBookFiles).toEqual(expectedBookFiles)
      for (const scrollId of CANONICAL_XINFA_BOOK_SCROLL_IDS) {
        const abs = path.join(booksDir, `${scrollId}.png`)
        const buf = fs.readFileSync(abs)
        expect(buf.subarray(0, 8).equals(pngSignature), `Invalid PNG signature for ${scrollId}.png`).toBe(true)
        expect(buf.readUInt32BE(16), `Expected 256px width for ${scrollId}.png`).toBe(256)
        expect(buf.readUInt32BE(20), `Expected 256px height for ${scrollId}.png`).toBe(256)
        expect(buf[25], `Expected RGBA color type (6) for ${scrollId}.png`).toBe(6)
      }
    }

    // All 15 bespoke Wave 5C WC3 Heart Method flow-phase lossless WebPs exist on disk under public/assets/hd2d/auras/
    const auraSpecs = Object.values(HEART_METHOD_AURA_SPECS)
    expect(auraSpecs).toHaveLength(17)
    const bmSpec = HEART_METHOD_AURA_SPECS.giang_ho_bac_minh_than_cong!
    const bmFusionRel = bmSpec.fusionAuraFlowTexPath ?? ''
    expect(bmFusionRel).toBe('assets/hd2d/auras/aura_giang_ho_bac_minh_fusion.webp')
    if (!hasBinaries) return
    for (const spec of auraSpecs) {
      const absWebp = path.join(PROJECT_ROOT, 'public', spec.auraFlowTexPath)
      expect(fs.existsSync(absWebp), `Missing Heart Method aura WebP: ${absWebp}`).toBe(true)
      const buf = fs.readFileSync(absWebp)
      expect(buf.subarray(0, 4).toString('ascii'), `Invalid RIFF header for ${spec.auraFlowTexPath}`).toBe('RIFF')
      expect(buf.subarray(8, 12).toString('ascii'), `Invalid WEBP tag for ${spec.auraFlowTexPath}`).toBe('WEBP')
      expect(buf.subarray(12, 16).toString('ascii'), `Expected lossless VP8L for ${spec.auraFlowTexPath}`).toBe('VP8L')
      expect(buf[20], `Invalid VP8L signature byte for ${spec.auraFlowTexPath}`).toBe(0x2f)
      const bits = buf.readUInt32LE(21)
      expect((bits & 0x3fff) + 1, `Expected 256px width for ${spec.auraFlowTexPath}`).toBe(256)
      expect(((bits >>> 14) & 0x3fff) + 1, `Expected 256px height for ${spec.auraFlowTexPath}`).toBe(256)
      expect((bits >>> 28) & 1, `Expected alpha bit set for ${spec.auraFlowTexPath}`).toBe(1)
    }

    // Verify giang_ho_bac_minh_than_cong Solo & Fused WebPs: outer 64-hex ring (>5000px) and active inner vortex/Cuu Cung (>2000px)!
    const bmWebp = path.join(PROJECT_ROOT, 'public', bmSpec.auraFlowTexPath)
    const bmFusionWebp = path.join(PROJECT_ROOT, 'public', bmFusionRel)
    expect(fs.existsSync(bmFusionWebp), `Missing fused Bac Minh aura WebP: ${bmFusionWebp}`).toBe(true)
    const bmFusionBuf = fs.readFileSync(bmFusionWebp)
    expect(bmFusionBuf.subarray(0, 4).toString('ascii')).toBe('RIFF')
    expect(bmFusionBuf.subarray(8, 12).toString('ascii')).toBe('WEBP')
    expect(bmFusionBuf.subarray(12, 16).toString('ascii')).toBe('VP8L')
    const bmFusionBits = bmFusionBuf.readUInt32LE(21)
    expect((bmFusionBits & 0x3fff) + 1).toBe(256)
    expect(((bmFusionBits >>> 14) & 0x3fff) + 1).toBe(256)
    expect((bmFusionBits >>> 28) & 1).toBe(1)

    const pyCheck = spawnSync(
      process.platform === 'win32' ? 'python' : 'python3',
      [
        '-c',
        [
          'import math, sys; from PIL import Image',
          'for p in sys.argv[1:]:',
          '  im = Image.open(p).convert("RGBA")',
          '  px = im.load(); w, h = im.size; cx, cy = w * 0.5, h * 0.5; half = w * 0.5',
          '  mid_nonzero = 0; outer_nonzero = 0',
          '  for y in range(h):',
          '    for x in range(w):',
          '      rn = math.hypot(x + 0.5 - cx, y + 0.5 - cy) / half',
          '      a = px[x, y][3]',
          '      if 0.16 <= rn <= 0.49 and a > 64: mid_nonzero += 1',
          '      if 0.50 <= rn <= 0.96 and a > 128: outer_nonzero += 1',
          '  assert mid_nonzero > 2000, f"{p}: mid_nonzero={mid_nonzero}"',
          '  assert outer_nonzero > 5000, f"{p}: outer_nonzero={outer_nonzero}"',
          'print("OK:DUAL_BM")',
        ].join('\n'),
        bmWebp,
        bmFusionWebp,
      ],
      { encoding: 'utf8' },
    )
    if (pyCheck.error === undefined && pyCheck.status !== null) {
      expect(pyCheck.status, pyCheck.stderr || pyCheck.stdout).toBe(0)
      expect(pyCheck.stdout.trim()).toBe('OK:DUAL_BM')
    }
  })

  it('ensures all 16 real medicinal herb botanical PNG icons exist on disk under public/', () => {
    expect(REAL_HERBS_CATALOG).toHaveLength(16)
    const hasBinaries = hasSyncedBinaryAssets()
    const herbPngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    for (const herb of REAL_HERBS_CATALOG) {
      expect(herb.iconPath).toBe(`/assets/ui/wuxia-ui/icons/herbs/${herb.id}.png`)
      if (!hasBinaries) continue
      const abs = path.join(PROJECT_ROOT, 'public', herb.iconPath.replace(/^\/+/, ''))
      expect(fs.existsSync(abs), `Missing botanical herb icon: ${abs}`).toBe(true)
      const buf = fs.readFileSync(abs)
      expect(buf.subarray(0, 8).equals(herbPngHeader), `Invalid PNG header for ${herb.id}.png`).toBe(true)
    }
  })

  it('ensures all 26 Wave 2 UI assets (mastery tiers, 5 organs, 5 weapons, 4 control icons) are registered and valid 256x256 RGBA PNGs', () => {
    const hasBinaries = hasSyncedBinaryAssets()
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const expectedWave2Assets = [
      ...[0, 1, 2, 3, 4, 5].map((tier) => `public/assets/ui/wuxia-ui/icons/mastery-tiers/xinfa-tier-${tier}.png`),
      ...[0, 1, 2, 3, 4, 5].map((tier) => `public/assets/ui/wuxia-ui/icons/mastery-tiers/vohoc-tier-${tier}.png`),
      ...['can', 'tam', 'ty', 'phe', 'than'].map((org) => `public/assets/ui/wuxia-ui/body/organs/organ-${org}-v1.png`),
      ...['saber', 'spear_staff', 'fist', 'dual_dagger', 'hidden_flute'].map(
        (w) => `public/assets/ui/wuxia-ui/controls/equipment-slot-weapon-${w}-v1.png`,
      ),
      ...['lock-wuxia', 'shield-wuxia', 'to-tam', 'mp-cost'].map(
        (n) => `public/assets/ui/wuxia-ui/controls/icon-${n}-v1.png`,
      ),
    ]
    expect(expectedWave2Assets).toHaveLength(26)

    const manifestPath = path.join(PROJECT_ROOT, 'public/assets/ui/wuxia-ui/controls/equipment-component-manifest.json')
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      artifacts: Array<{ name: string; width: number; height: number; hasAlpha: boolean; cornerAlpha: number }>
    }
    const manifestByName = new Map(manifest.artifacts.map((entry) => [entry.name, entry]))

    for (const rel of expectedWave2Assets) {
      if (hasBinaries) {
        const abs = path.join(PROJECT_ROOT, rel)
        expect(fs.existsSync(abs), `Missing Wave 2 PNG: ${rel}`).toBe(true)
        const buf = fs.readFileSync(abs)
        expect(buf.subarray(0, 8).equals(pngSignature), `Invalid PNG signature: ${rel}`).toBe(true)
        expect(buf.readUInt32BE(16), `Expected 256px width for ${rel}`).toBe(256)
        expect(buf.readUInt32BE(20), `Expected 256px height for ${rel}`).toBe(256)
        expect(buf[25], `Expected RGBA color type (6) for ${rel}`).toBe(6)
      }

      const manifestName = rel
        .replace(/^public\/assets\/ui\/wuxia-ui\/controls\//, '')
        .replace(/^public\/assets\/ui\/wuxia-ui\//, '../')
        .replace(/\.png$/, '')
      const meta = manifestByName.get(manifestName)
      expect(meta, `Missing manifest entry ${manifestName} in equipment-component-manifest.json`).toBeDefined()
      expect(meta?.width).toBe(256)
      expect(meta?.height).toBe(256)
      expect(meta?.hasAlpha).toBe(true)
      expect(meta?.cornerAlpha).toBe(0)
    }
  })

  it('ensures all 41 HUD V3 modular 3-slice sprites and manifest metrics are valid RGBA PNGs in public/assets/ui/wuxia-ui/hud-v3', () => {
    const hasBinaries = hasSyncedBinaryAssets()
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const assetIds = Object.keys(HUD_V3_MANIFEST.assets) as Array<keyof typeof HUD_V3_MANIFEST.assets>
    expect(assetIds.length).toBe(41)

    for (const id of assetIds) {
      const entry = HUD_V3_MANIFEST.assets[id]
      expect(wuxiaHudV3Url(id)).toBe(entry.url)
      if (!hasBinaries) continue
      const rel = entry.url.replace(/^\/+/, '')
      const abs = path.join(PROJECT_ROOT, 'public', rel)
      expect(fs.existsSync(abs), `Missing HUD V3 sprite: ${rel}`).toBe(true)
      const buf = fs.readFileSync(abs)
      expect(buf.subarray(0, 8).equals(pngSignature), `Invalid PNG signature: ${rel}`).toBe(true)
      expect(buf.readUInt32BE(16), `Width mismatch for ${rel}`).toBe(entry.width)
      expect(buf.readUInt32BE(20), `Height mismatch for ${rel}`).toBe(entry.height)
      expect(buf[25], `Expected RGBA color type (6) for ${rel}`).toBe(6)
    }

    expect(HUD_V3_MANIFEST.dock.centerDiamonds.slots).toHaveLength(2)
    expect(HUD_V3_MANIFEST.dock.centerDiamonds.slots[0]?.widthPct).toBe(
      HUD_V3_MANIFEST.dock.centerDiamonds.slots[1]?.widthPct,
    )
    expect(HUD_V3_MANIFEST.dock.leftTray.w).toBe(872)
    expect(HUD_V3_MANIFEST.dock.leftTray.h).toBe(216)
    expect(HUD_V3_MANIFEST.dock.leftTray.sockets).toHaveLength(3)
    expect(HUD_V3_MANIFEST.dock.leftTray.sockets.map((s) => s.id)).toEqual(['rest', 'auto', 'mount'])
    expect(HUD_V3_MANIFEST.dock.rightQuickRack.sockets).toHaveLength(4)
    expect(HUD_V3_MANIFEST.vitalsBamboo.w).toBeGreaterThan(0)
    expect(HUD_V3_MANIFEST.vitalsBamboo.h).toBeGreaterThan(0)
    for (const key of ['hp', 'mp', 'stamina'] as const) {
      const bar = HUD_V3_MANIFEST.vitalsBamboo.bars[key]
      expect(bar.leftPct).toBeGreaterThan(0)
      expect(bar.widthPct).toBeGreaterThan(0)
      expect(bar.heightPct).toBeGreaterThan(0)
      expect(bar.readoutLeftPct).toBeGreaterThan(bar.leftPct + bar.widthPct)
    }
  })

  it('ensures all 90 bespoke painterly skill, passive, and talent node 256x256 RGBA PNGs exist on disk', () => {
    const hasBinaries = hasSyncedBinaryAssets()
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const stripQuery = (url: string): string => url.split('?')[0] ?? url
    const nodeKeys = [
      'node_mastery_quyen',
      'node_mastery_kiem',
      'node_mastery_dao',
      'node_mastery_con',
      'node_mastery_amkhi',
      'node_mastery_amluat',
      'node_guard_ward',
      'node_mp_regen',
      'node_vital_blood_bone',
      'node_inner_meridian_mind',
      'node_px_gang_body',
      'node_px_gang_qi',
      'node_px_rou_flow',
      'node_px_rou_dan',
      'node_px_yang_flame',
      'node_px_yang_spirit',
      'node_px_yin_moon',
      'node_px_yin_tide',
      'node_px_du_venom',
      'node_px_du_miasma',
    ] as const

    expect(CANONICAL_BESPOKE_SKILL_IDS.size).toBe(36)
    expect(CANONICAL_BESPOKE_PASSIVE_IDS.size).toBe(34)
    expect(nodeKeys.length).toBe(20)

    const allUrls = [
      ...[...CANONICAL_BESPOKE_SKILL_IDS].map((id) => wuxiaSkillIconUrl(`skill_${id}`)),
      ...[...CANONICAL_BESPOKE_PASSIVE_IDS].map((id) => wuxiaPassiveIconUrl(id)),
      ...nodeKeys.map((key) => wuxiaTalentNodeIconUrl(key)),
    ]
    expect(allUrls).toHaveLength(90)
    if (!hasBinaries) return

    for (const url of allUrls) {
      expect(url).toMatch(/\?v=\d+$/)
      const rel = stripQuery(url).replace(/^\/+/, '')
      const abs = path.join(PROJECT_ROOT, 'public', rel)
      expect(fs.existsSync(abs), `Missing bespoke icon: ${rel}`).toBe(true)
      const buf = fs.readFileSync(abs)
      expect(buf.subarray(0, 8).equals(pngSignature), `Invalid PNG signature: ${rel}`).toBe(true)
      expect(buf.readUInt32BE(16), `Expected 256px width for ${rel}`).toBe(256)
      expect(buf.readUInt32BE(20), `Expected 256px height for ${rel}`).toBe(256)
      expect(buf[25], `Expected RGBA color type (6) for ${rel}`).toBe(6)
      expect(buf.length, `Icon unexpectedly small (<40KB): ${rel}`).toBeGreaterThan(40_000)
    }
  })
})
