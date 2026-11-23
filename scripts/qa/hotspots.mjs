// Advisory git hotspot and change-coupling analyzer ported from tutienidle (feat/qa-lean).
// Non-blocking: exits 0 even on repositories with no commits yet.

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const EXCLUDED_EXT_RE = /\.(md|snap|json|png|css)$/i
const EXCLUDED_PATH_RE = /(?:^|\/)(?:__tests__|tests)\/|\.(?:test|spec)\./i

function normalizePath(filePath) {
  return String(filePath ?? '').replaceAll('\\', '/').trim()
}

export function parseGitLog(text) {
  const commits = []
  let current = null
  for (const rawLine of String(text ?? '').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    if (line.startsWith('@@@')) {
      current = { sha: line.slice(3).trim(), files: [] }
      commits.push(current)
      continue
    }
    if (!current || line.includes('=>')) continue
    const parts = line.split('\t')
    if (parts.length < 3) continue
    const added = parts[0] === '-' ? 0 : Number.parseInt(parts[0], 10)
    const deleted = parts[1] === '-' ? 0 : Number.parseInt(parts[1], 10)
    const filePath = normalizePath(parts.slice(2).join('\t'))
    if (!filePath) continue
    current.files.push({
      path: filePath,
      added: Number.isFinite(added) ? added : 0,
      deleted: Number.isFinite(deleted) ? deleted : 0,
    })
  }
  return commits
}

export function isExcluded(filePath) {
  const p = normalizePath(filePath)
  if (!p) return true
  return EXCLUDED_PATH_RE.test(p) || EXCLUDED_EXT_RE.test(p)
}

export function layerOf(filePath) {
  const segments = normalizePath(filePath).split('/').filter(Boolean)
  const seg = segments[0] === 'src' ? segments[1] : segments[0]
  if (seg === 'core' || seg === 'data') return 'domain'
  if (seg === 'services' || seg === 'stores') return 'app'
  if (seg === 'components' || seg === 'game' || seg === 'presentation' || seg === 'composables') {
    return 'presentation'
  }
  return 'other'
}

export function moduleOf(filePath) {
  const segments = normalizePath(filePath).split('/').filter(Boolean)
  const idx = segments[0] === 'src' ? 1 : 0
  const mod = segments[idx] ?? 'root'
  if ((mod === 'core' || mod === 'data') && segments[idx + 1]) {
    return `${mod}/${segments[idx + 1]}`
  }
  return mod
}

export function analyze(
  commits,
  { maxCommitFiles = 30, minShared = 5, minDegree = 30, top = 20 } = {},
) {
  const revs = new Map()
  const churn = new Map()
  const sharedCounts = new Map()

  for (const commit of commits) {
    const uniqueFiles = new Map()
    for (const entry of commit.files ?? []) {
      const p = normalizePath(entry.path)
      if (!p || isExcluded(p)) continue
      const prev = uniqueFiles.get(p) ?? { added: 0, deleted: 0 }
      uniqueFiles.set(p, {
        added: prev.added + (entry.added ?? 0),
        deleted: prev.deleted + (entry.deleted ?? 0),
      })
    }

    const touched = [...uniqueFiles.keys()].sort()
    for (const file of touched) {
      revs.set(file, (revs.get(file) ?? 0) + 1)
      const delta = uniqueFiles.get(file)
      churn.set(file, (churn.get(file) ?? 0) + delta.added + delta.deleted)
    }

    if (touched.length >= 2 && touched.length <= maxCommitFiles) {
      for (let i = 0; i < touched.length; i++) {
        for (let j = i + 1; j < touched.length; j++) {
          const key = `${touched[i]}|${touched[j]}`
          sharedCounts.set(key, (sharedCounts.get(key) ?? 0) + 1)
        }
      }
    }
  }

  const hotspots = [...revs.entries()]
    .map(([file, revisions]) => ({
      file,
      revisions,
      churn: churn.get(file) ?? 0,
      refactorCandidate: revisions > 30,
    }))
    .sort((a, b) => b.revisions - a.revisions || b.churn - a.churn || a.file.localeCompare(b.file))
    .slice(0, top)

  const coupling = []
  for (const [key, shared] of sharedCounts.entries()) {
    if (shared < minShared) continue
    const sep = key.indexOf('|')
    const fileA = key.slice(0, sep)
    const fileB = key.slice(sep + 1)
    const avgRevs = ((revs.get(fileA) ?? 0) + (revs.get(fileB) ?? 0)) / 2
    const degree = avgRevs > 0 ? Math.round((shared / avgRevs) * 100) : 0
    if (degree < minDegree) continue

    const flags = []
    const isCross = moduleOf(fileA) !== moduleOf(fileB)
    if (isCross) flags.push('cross-module')
    const layerA = layerOf(fileA)
    const layerB = layerOf(fileB)
    if (
      (layerA === 'domain' && layerB === 'presentation') ||
      (layerA === 'presentation' && layerB === 'domain')
    ) {
      flags.push('domain<->presentation')
    }
    if (isCross && degree > 40) {
      flags.push('REFACTOR_CANDIDATE')
    }
    coupling.push({ fileA, fileB, shared, degree, flags })
  }

  coupling.sort(
    (a, b) =>
      b.shared - a.shared ||
      b.degree - a.degree ||
      a.fileA.localeCompare(b.fileA) ||
      a.fileB.localeCompare(b.fileB),
  )

  return {
    commitsAnalyzed: commits.length,
    hotspots,
    coupling: coupling.slice(0, top),
  }
}

function readLoc(filePath, cwd) {
  try {
    const abs = path.resolve(cwd, filePath)
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return '-'
    const content = fs.readFileSync(abs, 'utf8')
    if (!content) return 0
    return content.split(/\r?\n/).length
  } catch {
    return '-'
  }
}

export function toMarkdown(result, cwd = process.cwd()) {
  const lines = [
    `Analyzed commits: ${result.commitsAnalyzed}`,
    '',
    '## Hotspots',
    '',
    '| # | File | Revisions | Churn | LOC | Flags |',
    '|---|---|---|---|---|---|',
  ]
  if (result.hotspots.length === 0) {
    lines.push('| - | (none) | 0 | 0 | - | - |')
  } else {
    result.hotspots.forEach((item, index) => {
      const flag = item.refactorCandidate ? 'REFACTOR_CANDIDATE' : '-'
      lines.push(
        `| ${index + 1} | \`${item.file}\` | ${item.revisions} | ${item.churn} | ${readLoc(item.file, cwd)} | ${flag} |`,
      )
    })
  }

  lines.push(
    '',
    '## Change coupling',
    '',
    '| File A | File B | Shared | Degree% | Flags |',
    '|---|---|---|---|---|',
  )
  if (result.coupling.length === 0) {
    lines.push('| (none) | - | 0 | 0% | - |')
  } else {
    for (const pair of result.coupling) {
      const flagText = pair.flags.length ? pair.flags.join(', ') : '-'
      lines.push(
        `| \`${pair.fileA}\` | \`${pair.fileB}\` | ${pair.shared} | ${pair.degree}% | ${flagText} |`,
      )
    }
  }

  lines.push(
    '',
    'Legend: advisory trend check only (revisions > 30 or cross-module coupling > 40% flags a refactor ticket).',
  )
  return `${lines.join('\n')}\n`
}

function readGitLogSafe(cwd, opts) {
  try {
    return execFileSync(
      'git',
      ['log', '--no-merges', `--since=${opts.since}`, '--numstat', '--format=@@@%H', '--relative', '--', opts.path],
      { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
    )
  } catch (err) {
    const msg = String(err?.stderr ?? err?.message ?? '')
    if (msg.includes('does not have any commits yet') || msg.includes('bad default revision')) {
      return ''
    }
    throw err
  }
}

function parseArgs(argv) {
  const opts = {
    since: '6 months ago',
    path: 'src',
    top: 20,
    maxCommitFiles: 30,
    minShared: 5,
    minDegree: 30,
    json: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]
    if (k === '--json') opts.json = true
    else if (k === '--since' && argv[i + 1]) opts.since = argv[++i]
    else if (k === '--path' && argv[i + 1]) opts.path = argv[++i]
    else if (k === '--top' && argv[i + 1]) opts.top = Number.parseInt(argv[++i], 10)
    else if (k === '--max-commit-files' && argv[i + 1]) opts.maxCommitFiles = Number.parseInt(argv[++i], 10)
    else if (k === '--min-shared' && argv[i + 1]) opts.minShared = Number.parseInt(argv[++i], 10)
    else if (k === '--min-degree' && argv[i + 1]) opts.minDegree = Number.parseInt(argv[++i], 10)
    else if (k === '--help') opts.help = true
    else throw new Error(`Unknown option: ${k}`)
  }
  return opts
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) {
    console.log(
      'Usage: hotspots.mjs [--since "6 months ago"] [--path src] [--top 20] [--max-commit-files 30] [--min-shared 5] [--min-degree 30] [--json]',
    )
  } else {
    const logText = readGitLogSafe(process.cwd(), opts)
    const commits = parseGitLog(logText)
    const result = analyze(commits, {
      maxCommitFiles: opts.maxCommitFiles,
      minShared: opts.minShared,
      minDegree: opts.minDegree,
      top: opts.top,
    })
    if (opts.json) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
    } else {
      process.stdout.write(toMarkdown(result, process.cwd()))
    }
  }
}
