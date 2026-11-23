// Bundle code-split verification script:
//   node scripts/check-bundle-split.mjs [--dist <dir>]
// Asserts:
// (1) Entry chunk index-*.js exists and stays under 900KB.
// (2) Phaser is isolated into its own separate chunk (>= 900KB).
// (3) Total JS output chunks > 2.

import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

const args = process.argv.slice(2)
const distIndex = args.indexOf('--dist')
const reuseDist = distIndex >= 0 ? args[distIndex + 1] : undefined

const outDir = reuseDist ? join(ROOT, reuseDist) : join(ROOT, `dist-bundle-check-${Date.now()}`)

function listChunks(dir) {
  const assets = join(dir, 'assets')

  if (!existsSync(assets)) {
    console.error(`check-bundle-split: missing ${assets} - invalid build output.`)
    return null
  }

  return readdirSync(assets)
    .filter((f) => f.endsWith('.js'))
    .map((file) => ({ file, kb: Math.round(statSync(join(assets, file)).size / 1024) }))
}

function main() {
  try {
    if (!reuseDist) {
      const viteBin = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
      execFileSync(
        process.execPath,
        [viteBin, 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'error', '--mode', 'production'],
        {
          cwd: ROOT,
          stdio: 'pipe',
          env: { ...process.env, NODE_ENV: 'production' },
        },
      )
    }

    const chunks = listChunks(outDir)
    if (!chunks) {
      process.exitCode = 2
      return
    }

    const entry = chunks.find((c) => c.file.startsWith('index-'))
    if (!entry) {
      console.error(`FAIL: entry chunk index-*.js must exist - chunks: ${JSON.stringify(chunks)}`)
      process.exitCode = 1
      return
    }

    const phaser = chunks.find((c) => c.kb >= 900 && !c.file.startsWith('index-'))
    if (!phaser) {
      console.error(`FAIL: phaser chunk >= 900KB must split separately - chunks: ${JSON.stringify(chunks)}`)
      process.exitCode = 1
      return
    }

    if (entry.kb >= 900) {
      console.error(`FAIL: entry bundle must be < 900KB - actual ${entry.kb}KB`)
      process.exitCode = 1
      return
    }

    if (chunks.length <= 2) {
      console.error(`FAIL: total JS chunks must be > 2 - actual ${chunks.length}`)
      process.exitCode = 1
      return
    }

    console.log(
      `bundle-split OK: entry ${entry.kb}KB (<900), phaser ${phaser.kb}KB split, total ${chunks.length} chunks`,
    )
  } finally {
    if (!reuseDist) {
      rmSync(outDir, { recursive: true, force: true })
    }
  }
}

main()
