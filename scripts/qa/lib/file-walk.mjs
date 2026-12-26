// Shared workspace file walking, comment/string stripping, and import extraction utilities.

import fs from 'node:fs'
import path from 'node:path'

const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'dist-ssr',
  'coverage',
  'test-results',
  'playwright-report',
  'blob-report',
  '.vite',
  '.firebase',
  '__pycache__',
  '_audit_bundles',
  'Microsoft',
])

const SKIP_REL_PREFIXES = [
  'tools/map-creation-studio/',
  'legacy/supabase-online/',
  'tools/wuxia-sprite-pipeline/work/',
  'dist-bundle-check-',
]

const SKIP_FILE_RE = /\.(tsbuildinfo|log|local|pyc)$/i

export function toPosix(p) {
  return String(p ?? '').replaceAll('\\', '/')
}

function shouldSkipFile(relPosix) {
  const base = path.posix.basename(relPosix)
  if (SKIP_FILE_RE.test(base) || base === '.eslintcache' || base.startsWith('tmp-')) {
    return true
  }
  if (base === '.env' || (base.startsWith('.env.') && base !== '.env.example')) {
    return true
  }
  return false
}

export function walkWorkspaceFiles(rootDir, subDir = '') {
  const results = []
  const startAbs = subDir ? path.join(rootDir, subDir) : rootDir
  if (!fs.existsSync(startAbs)) return results

  function visit(absDir, relDir) {
    const entries = fs.readdirSync(absDir, { withFileTypes: true })
    for (const entry of entries) {
      const name = entry.name
      if (SKIP_DIRS.has(name)) continue
      const relPosix = relDir ? `${relDir}/${name}` : name
      const relWithSlash = `${relPosix}/`
      if (SKIP_REL_PREFIXES.some((p) => relWithSlash.startsWith(p) || relPosix.startsWith(p))) {
        continue
      }
      const full = path.join(absDir, name)
      if (entry.isDirectory()) {
        visit(full, relPosix)
      } else if (entry.isFile() && !shouldSkipFile(relPosix)) {
        results.push(relPosix)
      }
    }
  }

  visit(startAbs, toPosix(subDir).replace(/^\/+|\/+$/g, ''))
  results.sort()
  return results
}

export function globToRegExp(pattern) {
  const norm = toPosix(pattern).replace(/^\.\//, '')
  let rx = '^'
  for (let i = 0; i < norm.length; i++) {
    const ch = norm[i]
    if (ch === '*') {
      if (norm[i + 1] === '*') {
        if (norm[i + 2] === '/') {
          rx += '(?:.*/)?'
          i += 2
        } else {
          rx += '.*'
          i += 1
        }
      } else {
        rx += '[^/]*'
      }
    } else if (ch === '?') {
      rx += '[^/]'
    } else if ('\\^$.|+()[]{}'.includes(ch)) {
      rx += `\\${ch}`
    } else {
      rx += ch
    }
  }
  rx += '$'
  return new RegExp(rx)
}

function scanLex(source, blankStrings) {
  let out = ''
  const len = source.length
  let i = 0
  let prevNonSpace = ''

  while (i < len) {
    const ch = source[i]
    const next = source[i + 1]

    if (ch === '/' && next === '/') {
      out += '  '
      i += 2
      while (i < len && source[i] !== '\n') {
        out += source[i] === '\r' ? '\r' : ' '
        i++
      }
      continue
    }

    if (ch === '/' && next === '*') {
      out += '  '
      i += 2
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        out += source[i] === '\n' || source[i] === '\r' ? source[i] : ' '
        i++
      }
      if (i < len) {
        out += '  '
        i += 2
      }
      continue
    }

    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch
      out += quote
      i++
      while (i < len) {
        const sc = source[i]
        if (sc === '\\' && i + 1 < len) {
          out += blankStrings ? '  ' : sc + source[i + 1]
          i += 2
          continue
        }
        if (sc === quote) {
          out += quote
          i++
          break
        }
        out += sc === '\n' || sc === '\r' ? sc : blankStrings ? ' ' : sc
        i++
      }
      prevNonSpace = quote
      continue
    }

    if (ch === '/' && (prevNonSpace === '' || '(=:,[!&|?{};'.includes(prevNonSpace))) {
      out += '/'
      i++
      let inClass = false
      while (i < len) {
        const rc = source[i]
        if (rc === '\n' || rc === '\r') break
        if (rc === '\\' && i + 1 < len) {
          out += blankStrings ? '  ' : rc + source[i + 1]
          i += 2
          continue
        }
        if (rc === '[') inClass = true
        else if (rc === ']') inClass = false
        else if (rc === '/' && !inClass) {
          out += '/'
          i++
          break
        }
        out += blankStrings ? ' ' : rc
        i++
      }
      prevNonSpace = '/'
      continue
    }

    out += ch
    if (!/\s/.test(ch)) prevNonSpace = ch
    i++
  }

  return out
}

export function stripCommentsKeepLines(source) {
  return scanLex(source, false)
}

export function blankCommentsAndStrings(source) {
  return scanLex(source, true)
}

export function extractVueScripts(vueSource) {
  const blocks = []
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi
  let m
  while ((m = re.exec(vueSource)) !== null) {
    const tagEnd = vueSource.indexOf('>', m.index) + 1
    const startLine = vueSource.slice(0, tagEnd).split(/\r?\n/).length
    blocks.push({ code: m[1] ?? '', startLine })
  }
  return blocks
}

export function extractImports(source, startLine = 1) {
  const clean = stripCommentsKeepLines(source)
  const specs = []
  const patterns = [
    /\bimport\s+['"]([^'"]+)['"]/g,
    /\b(?:import|export)\s+(?:type\s+)?[^;'"`]+?\s+from\s+['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ]
  for (const pat of patterns) {
    pat.lastIndex = 0
    let m
    while ((m = pat.exec(clean)) !== null) {
      const line = startLine + clean.slice(0, m.index).split(/\r?\n/).length - 1
      specs.push({ specifier: m[1], line })
    }
  }
  return specs
}

export function getCliFlag(argv, name) {
  const idx = argv.indexOf(name)
  if (idx >= 0 && idx + 1 < argv.length) return argv[idx + 1]
  return undefined
}
