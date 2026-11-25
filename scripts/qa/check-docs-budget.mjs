// Enforces byte budgets separating active QA rules (< 15KB) from append-only records
// (completed intake <= 2KB/file, defects.jsonl <= 512B/line, archive excluded) and AGENTS.md (< 8KB).

import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { getCliFlag, walkWorkspaceFiles } from './lib/file-walk.mjs'

export const MAX_QA_DOCS_BYTES = 15 * 1024
export const MAX_INTAKE_RECORD_BYTES = 2 * 1024
export const MAX_DEFECT_ENTRY_BYTES = 512
export const MAX_QA_AGENTS_SECTION_BYTES = 2 * 1024
export const MAX_AGENTS_TOTAL_BYTES = 8 * 1024

function isCompletedIntakeRecord(relPath) {
  return (
    relPath.startsWith('docs/qa/intake/') &&
    relPath.endsWith('.md') &&
    path.posix.basename(relPath) !== '_template.md'
  )
}

function checkDefectsEntriesBudget(fullPath, errors) {
  const raw = fs.readFileSync(fullPath, 'utf8')
  const lines = raw.split(/\r?\n/)
  let defectEntryCount = 0
  let maxDefectEntryBytes = 0

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim()
    if (!trimmed) continue
    defectEntryCount++
    const lineNo = i + 1
    const entryBytes = Buffer.byteLength(trimmed, 'utf8')
    if (entryBytes > maxDefectEntryBytes) {
      maxDefectEntryBytes = entryBytes
    }
    if (entryBytes > MAX_DEFECT_ENTRY_BYTES) {
      errors.push(
        `docs/qa/defects.jsonl:${lineNo} entry (${entryBytes} bytes) exceeds ${MAX_DEFECT_ENTRY_BYTES} bytes (512B)`,
      )
    }
  }

  return { defectEntryCount, maxDefectEntryBytes }
}

function checkAgentsAndDraftSection(rootDir, errors) {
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

  return { draftSectionBytes, agentsTotalBytes, agentsQaSectionBytes }
}

export function checkDocsBudget({ rootDir = process.cwd() } = {}) {
  const errors = []
  const qaFiles = walkWorkspaceFiles(rootDir, 'docs/qa')
  const fileSizes = []
  const intakeRecords = []
  const archiveFiles = []
  let qaDocsBytes = 0
  let defectEntryCount = 0
  let maxDefectEntryBytes = 0

  for (const rel of qaFiles) {
    const full = path.join(rootDir, rel)
    if (rel.startsWith('docs/qa/archive/')) {
      archiveFiles.push({ file: rel, bytes: fs.statSync(full).size })
      continue
    }
    if (rel === 'docs/qa/defects.jsonl') {
      const defectStats = checkDefectsEntriesBudget(full, errors)
      defectEntryCount = defectStats.defectEntryCount
      maxDefectEntryBytes = defectStats.maxDefectEntryBytes
      continue
    }
    const bytes = fs.statSync(full).size
    if (isCompletedIntakeRecord(rel)) {
      intakeRecords.push({ file: rel, bytes })
      if (bytes > MAX_INTAKE_RECORD_BYTES) {
        errors.push(
          `${rel} (${bytes} bytes) exceeds ${MAX_INTAKE_RECORD_BYTES} bytes (2KB per completed intake record)`,
        )
      }
      continue
    }
    qaDocsBytes += bytes
    fileSizes.push({ file: rel, bytes })
  }

  if (qaDocsBytes > MAX_QA_DOCS_BYTES) {
    errors.push(
      `Active docs/qa/** rules size ${qaDocsBytes} bytes exceeds ${MAX_QA_DOCS_BYTES} bytes (15KB)`,
    )
  }

  const { draftSectionBytes, agentsTotalBytes, agentsQaSectionBytes } = checkAgentsAndDraftSection(
    rootDir,
    errors,
  )

  return {
    ok: errors.length === 0,
    qaDocsBytes,
    qaDocsBudget: MAX_QA_DOCS_BYTES,
    intakeRecords,
    intakeRecordBudget: MAX_INTAKE_RECORD_BYTES,
    defectEntryCount,
    maxDefectEntryBytes,
    defectEntryBudget: MAX_DEFECT_ENTRY_BYTES,
    archiveFiles,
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
      `[PASS] check-docs-budget: active-rules=${result.qaDocsBytes}/${result.qaDocsBudget}B, intake=${result.intakeRecords.length} (<=${result.intakeRecordBudget}B/file), defects=${result.defectEntryCount} (max ${result.maxDefectEntryBytes}/${result.defectEntryBudget}B/entry), qa-section=${result.draftSectionBytes}/${MAX_QA_AGENTS_SECTION_BYTES}B, AGENTS.md=${result.agentsTotalBytes}/${MAX_AGENTS_TOTAL_BYTES}B`,
    )
  } else {
    console.error(`[FAIL] check-docs-budget: ${result.errors.length} error(s)`)
    for (const e of result.errors) console.error(`  - ${e}`)
  }

  if (!result.ok) process.exitCode = 1
}
