import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
function readSlice(rel, start = 1, end = 9999) {
  const full = path.join(root, rel)
  const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/)
  return lines.slice(start - 1, end).map((l, i) => `${start + i}: ${l}`).join('\n')
}

console.log('--- WorldCombatRuntime.ts 551..680 ---')
console.log(readSlice('src/core/world-combat/WorldCombatRuntime.ts', 551, 680))

console.log('\n--- npcDedicatedProfiles.ts 115..260 ---')
console.log(readSlice('src/data/npcs/npcDedicatedProfiles.ts', 115, 260))

console.log('\n--- WorldXinfaPassiveHelper.ts ---')
console.log(readSlice('src/core/world-combat/WorldXinfaPassiveHelper.ts', 1, 200))
