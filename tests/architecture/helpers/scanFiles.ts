// Shared repository file scanner and parser helpers for architecture guardrails.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PROJECT_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

const IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  'dist-ssr',
  '.git',
  'coverage',
  'playwright-report',
  'test-results',
  '__pycache__',
  'work',
  '_audit_bundles',
  '_hkh_drive_readable',
  'legacy',
])

export function toPosix(p: string): string {
  return p.replace(/\\/g, '/')
}

export function walkRepoFiles(
  dirRelPath: string,
  extensions: readonly string[],
): string[] {
  const startDir = join(PROJECT_ROOT, dirRelPath)
  if (!existsSync(startDir)) {
    return []
  }

  const out: string[] = []
  const stack: string[] = [startDir]

  while (stack.length > 0) {
    const current = stack.pop()!
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          stack.push(join(current, entry.name))
        }
        continue
      }
      if (!entry.isFile()) continue
      if (extensions.some((ext) => entry.name.endsWith(ext))) {
        out.push(toPosix(relative(PROJECT_ROOT, join(current, entry.name))))
      }
    }
  }

  return out.sort()
}

export function readRepoFile(relPath: string): string {
  return readFileSync(join(PROJECT_ROOT, relPath), 'utf8')
}

export function extractScriptFromVue(vueSource: string): string {
  const matches = vueSource.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)
  const parts: string[] = []
  for (const m of matches) {
    parts.push(m[1] ?? '')
  }
  return parts.join('\n')
}

export function extractTemplateFromVue(vueSource: string): string {
  const match = vueSource.match(/<template\b[^>]*>([\s\S]*?)<\/template>/i)
  return match?.[1] ?? ''
}

export function stripJsComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, '')
}

export function extractImportSpecifiers(source: string, isVue = false): string[] {
  const code = stripJsComments(isVue ? extractScriptFromVue(source) : source)
  const specs: string[] = []

  const staticImport = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g
  for (const m of code.matchAll(staticImport)) {
    if (m[1]) specs.push(m[1])
  }

  const dynamicImport = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g
  for (const m of code.matchAll(dynamicImport)) {
    if (m[1]) specs.push(m[1])
  }

  return specs
}

export function extractComments(source: string, isVue: boolean): string[] {
  const comments: string[] = []
  const code = isVue
    ? `${extractScriptFromVue(source)}\n${extractStyleFromVue(source)}`
    : source

  // Note: ignore URLs like https:// inside strings by skipping quoted literals first.
  const withoutStrings = code
    .replace(/`(?:\\[\s\S]|[^`\\])*`/g, '""')
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")

  for (const m of withoutStrings.matchAll(/\/\*[\s\S]*?\*\//g)) {
    comments.push(m[0])
  }
  for (const m of withoutStrings.matchAll(/\/\/[^\n]*/g)) {
    comments.push(m[0])
  }

  if (isVue) {
    for (const m of source.matchAll(/<!--[\s\S]*?-->/g)) {
      comments.push(m[0])
    }
  }

  return comments
}

function extractStyleFromVue(vueSource: string): string {
  const matches = vueSource.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)
  const parts: string[] = []
  for (const m of matches) {
    parts.push(m[1] ?? '')
  }
  return parts.join('\n')
}
