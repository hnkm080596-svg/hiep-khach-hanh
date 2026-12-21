import { describe, expect, it } from 'vitest'
import {
  MARTIAL_SECT_KIT_PORT_NAMES,
  type MartialSectKitPortName,
} from '@/core/sect/MartialSectKit'
import { createDefaultMartialSectId } from '@/core/sect/MartialSectRegistry'
import {
  extractImportSpecifiers,
  extractScriptFromVue,
  readRepoFile,
  stripJsComments,
  walkRepoFiles,
} from './helpers/scanFiles'

describe('architecture: Rule A13 MartialSectKit isolation', () => {
  it('exposes all 8 narrow ports and defaults cleanly to sectless null', () => {
    const expectedPorts: readonly MartialSectKitPortName[] = [
      'combatGaugeHook',
      'pianxiangChannelHook',
      'passiveWeightHook',
      'merchantPriceHook',
      'pkComplianceHook',
      'offlineSettlementHook',
      'professionSynergyHook',
      'marketIntelHook',
    ]
    expect(MARTIAL_SECT_KIT_PORT_NAMES).toEqual(expectedPorts)
    expect(createDefaultMartialSectId()).toBeNull()
  })

  it('forbids any sectId equality branching or switch statements outside src/core/sect/modules/**', () => {
    const files = walkRepoFiles('src', ['.ts', '.vue']).filter(
      (f) => !f.endsWith('.test.ts') && !f.startsWith('src/core/sect/modules/'),
    )
    const branchPattern =
      /\bsectId\s*={2,3}\s*['"`]|\bsectId\s*!={1,2}\s*['"`]|['"`][a-z0-9_-]+['"`]\s*={2,3}\s*sectId\b|switch\s*\([^)]*\bsectId\b/i
    const violations: string[] = []

    for (const file of files) {
      const raw = readRepoFile(file)
      const code = stripJsComments(file.endsWith('.vue') ? extractScriptFromVue(raw) : raw)
      if (branchPattern.test(code)) {
        violations.push(file)
      }
    }
    expect(violations).toEqual([])
  })

  it('forbids cross-imports between isolated sect module directories', () => {
    const sectModuleFiles = walkRepoFiles('src/core/sect/modules', ['.ts']).filter(
      (f) => !f.endsWith('.test.ts'),
    )
    const violations: string[] = []

    for (const file of sectModuleFiles) {
      const match = /^src\/core\/sect\/modules\/([^/]+)\//.exec(file)
      const ownerSect = match?.[1]
      if (!ownerSect) continue
      const specs = extractImportSpecifiers(readRepoFile(file))
      for (const spec of specs) {
        if (spec.includes('sect/modules/') && !spec.includes(`sect/modules/${ownerSect}/`)) {
          violations.push(`${file} -> ${spec}`)
        }
        if (spec.startsWith('../') && !spec.startsWith('../..')) {
          violations.push(`${file} -> ${spec}`)
        }
      }
    }
    expect(violations).toEqual([])
  })
})
