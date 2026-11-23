// Enforces byte budgets for QA docs (< 15KB) and AGENTS.md (< 8KB total, < 2KB QA section).

import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { getCliFlag, walkWorkspaceFiles } from './lib/file-walk.mjs'

export const MAX_QA_DOCS_BYTES = 15 * 1024
export const MAX_QA_AGENTS_SECTION_BYTES = 2 * 1024
export const MAX_AGENTS_TOTAL_BYTES = 8 * 1024

export function checkDocsBudget({ rootDir = process.cwd() } = {}) {
  const errors = []
  const qaFiles = walkWorkspaceFiles(rootDir, 'docs/qa')
  const fileSizes = []
  let qaDocsBytes = 0

  for (const rel of qaFiles) {
    const bytes = fs.statSync(path.join(rootDir, rel)).size
    qaDocsBytes += bytes
    fileSizes.push({ file: rel, bytes })
  }

  if (qaDocsBytes > MAX_QA_DOCS_BYTES) {
    errors.push(`docs/qa/** total size ${qaDocsBytes} bytes exceeds ${MAX_QA_DOCS_BYTES} bytes (15KB)`)
  }

  const draftSectionPath = path.join(rootDir, 'docs/qa/qa-section-for-agents.md')
  let draftSectionBytes = 0
  if (fs.existsSync(draftSectionPath)) {
    draftSectionBytes = fs.statSync(draftSectionPath).size
    if (draftSectionBytes > MAX_QA_AGENTS_SECTION_BYTES) {
      errors.push(
        `docs/qa/qa-section-for-agents.md (${draftSectionBytes} bytes) exceeds ${MAX_QA_AGENTS_SECTION_BYTES} bytes (2KB)`,
      )
    }
  }

  const agentsPath = path.join(rootDir, 'AGENTS.md')
  let agentsTotalBytes = 0
  let agentsQaSectionBytes = 0
  if (fs.existsSync(agentsPath)) {
    const raw = fs.readFileSync(agentsPath, 'utf8')
    agentsTotalBytes = Buffer.byteLength(raw, 'utf8')
    if (agentsTotalBytes > MAX_AGENTS_TOTAL_BYTES) {
      errors.push(`AGENTS.md (${agentsTotalBytes} bytes) exceeds ${MAX_AGENTS_TOTAL_BYTES} bytes (8KB)`)
    }
    const qaMatch = /(?:^|\r?\n)(## (?:\d+\.\s*)?QA[^\r\n]*[\s\S]*?)(?=\r?\n## |\s*$)/.exec(raw)
    if (qaMatch) {
      agentsQaSectionBytes = Buffer.byteLength(qaMatch[1].trim(), 'utf8')
      if (agentsQaSectionBytes > MAX_QA_AGENTS_SECTION_BYTES) {
        errors.push(
          `AGENTS.md QA section (${agentsQaSectionBytes} bytes) exceeds ${MAX_QA_AGENTS_SECTION_BYTES} bytes (2KB)`,
        )
      }
    }
  }

  return {
    ok: errors.length === 0,
    qaDocsBytes,
    qaDocsBudget: MAX_QA_DOCS_BYTES,
    draftSectionBytes,
    agentsTotalBytes,
    agentsQaSectionBytes,
    fileSizes,
    errors,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const rootDir = path.resolve(getCliFlag(process.argv, '--root') ?? process.cwd())
  const json = process.argv.includes('--json')
  const result = checkDocsBudget({ rootDir })

  if (json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  } else if (result.ok) {
    console.log(
      `[PASS] check-docs-budget: docs/qa=${result.qaDocsBytes}/${result.qaDocsBudget}B, qa-section=${result.draftSectionBytes}/${MAX_QA_AGENTS_SECTION_BYTES}B, AGENTS.md=${result.agentsTotalBytes}/${MAX_AGENTS_TOTAL_BYTES}B`,
    )
  } else {
    console.error(`[FAIL] check-docs-budget: ${result.errors.length} error(s)`)
    for (const e of result.errors) console.error(`  - ${e}`)
  }

  if (!result.ok) process.exitCode = 1
}
