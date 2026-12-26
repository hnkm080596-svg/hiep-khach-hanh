import { describe, expect, it } from 'vitest'
import { readRepoFile, walkRepoFiles } from './helpers/scanFiles'

const LEGACY_DENYLIST = [
  'TurnBattle',
  'CombatScene',
  'VanDaoEngine',
  'LifeCycleManager',
  'FateRiskCalculator',
  'DongFu',
  'MainScene',
  'Companion',
  'FormationMaster',
  'Talisman',
  'GemCombatRuntime',
  'HanhDao',
  'StageSystem',
  'SpiritSeeker',
  'BetaScopeLock',
  'equipmentRolls',
  'ngu_uan',
  'kiem_tong',
  'tran_nhac',
  'hpRegenPerTurn',
  'sword_flight',
  'qi_refining',
  'foundation_establishment',
  'golden_core',
  'nascent_soul',
  'soul_transformation',
  'VoDanh',
  'VongThien',
  'meditate',
] as const

describe('architecture: zero legacy Xianxia leakage', () => {
  it('bans all legacy Xianxia identifiers, realm IDs, and forbid-list symbols across source and runtime tests', () => {
    const files = [
      ...walkRepoFiles('src', ['.ts', '.vue', '.json']),
      ...(process.env.HKH_MCS === '1' ? walkRepoFiles('tools/map-creation-studio/src', ['.ts', '.vue']) : []),
      ...walkRepoFiles('tests/property', ['.ts']),
      ...walkRepoFiles('tests/e2e', ['.ts']),
    ]

    const hits: string[] = []
    for (const file of files) {
      let content = readRepoFile(file)
      if (file === 'src/presentation/assets/wuxiaSpritePack.ts') {
        content = content.replace(
          /export const WUXIA_FORBIDDEN_POSES\s*=\s*\[[^\]]*\]\s*as const/,
          '',
        )
      }
      for (const token of LEGACY_DENYLIST) {
        const pattern = new RegExp(`\\b${token}\\b`)
        if (pattern.test(content)) {
          hits.push(`${file} matched '${token}'`)
        }
      }
    }
    expect(hits).toEqual([])
  })
})
