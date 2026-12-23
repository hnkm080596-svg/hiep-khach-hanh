import { describe, expect, it } from 'vitest'
import {
  extractScriptFromVue,
  readRepoFile,
  stripJsComments,
  walkRepoFiles,
} from './helpers/scanFiles'

const FORBIDDEN_WALL_CLOCK = /\bDate\.now\s*\(|\bnew\s+Date\s*\(/
const FORBIDDEN_DIRECT_STATE_WRITES =
  /\.(?:currentHp|currentMp|ward|externalWard|earthArmor|insightCurrent|totalInsightGained|realmInsightAccumulated|silverBalance|activityEnergy|cultivationSpirit|combatStamina|combatExp|professionExp)\s*(?:\+|-|\*|\/)?=(?!=)/

describe('architecture: presentation authority boundary', () => {
  it('presentation, game, components, and stores never use wall clock or mutate core gameplay fields', () => {
    const files = [
      ...walkRepoFiles('src/presentation', ['.ts']),
      ...walkRepoFiles('src/game', ['.ts']),
      ...walkRepoFiles('src/components', ['.ts', '.vue']),
      ...walkRepoFiles('src/stores', ['.ts']),
      'src/App.vue',
    ].filter((f) => !f.endsWith('.test.ts'))

    const violations: string[] = []
    for (const file of files) {
      const raw = readRepoFile(file)
      const code = stripJsComments(file.endsWith('.vue') ? extractScriptFromVue(raw) : raw)
      if (FORBIDDEN_WALL_CLOCK.test(code)) {
        violations.push(`${file}: wall-clock call outside TimeAuthority`)
      }
      if (FORBIDDEN_DIRECT_STATE_WRITES.test(code)) {
        violations.push(`${file}: direct gameplay field mutation in presentation/UI`)
      }
    }
    expect(violations).toEqual([])
  })
})
