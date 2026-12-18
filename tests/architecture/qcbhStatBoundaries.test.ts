// Architecture boundary guards for QCBH -> Online Wuxia 4-Tier Stat System:
// 1. Fortune / JianghuProfile MUST NEVER be imported by src/core/combat/** or src/core/cosmetic/**.
// 2. Dual-Seal affix engine and catalog MUST contain zero concrete sectId branching (Rule A13).
// 3. Consignment market tax MUST remain strictly 10% (0.1).

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { dualSealAffixDefSchema, MIN_DUAL_SEAL_ICD_SECONDS } from '@/core/contracts/dualSealAffix'
import { CONSIGNMENT_TAX_RATE } from '@/core/contracts/professionEconomy'
import { WEAPON_QUALIFICATION_KEYS } from '@/core/contracts/qualifications'
import type { StatModifier } from '@/core/contracts/stats'
import { createDefaultMartialSectRegistry } from '@/core/sect/defaultSectRegistry'
import { INVARIANT_CONSIGNMENT_TAX_RATE } from '@/core/stats/JianghuProfile'
import { PRECIOUS_MINERAL_CATALOG } from '@/data/equipment/blueprintsAndMineralsCatalog'
import { SUB_AFFIX_POOL_KEYS } from '@/data/equipment/gemsAndItemsCatalog'
import { CANONICAL_DUAL_SEAL_AFFIXES } from '@/data/heart-methods/dualSealAffixCatalog'
import { COMBAT_HEART_METHODS } from '@/data/heart-methods/heartMethodsCatalog'
import { MING_JI_CATALOG_13 } from '@/core/mingji/MingJiCatalog'

const ROOT = resolve(process.cwd())

function listTsFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) out.push(...listTsFiles(full))
    else if (full.endsWith('.ts') && !full.endsWith('.test.ts')) out.push(full)
  }
  return out
}

describe('architecture: QCBH Online Wuxia 4-tier stat boundaries', () => {
  it('forbids fortune and JianghuProfile coupling in combat and cosmetic gacha domains', () => {
    const guardedDirs = [
      join(ROOT, 'src', 'core', 'combat'),
      join(ROOT, 'src', 'core', 'cosmetic'),
    ]
    const violations: string[] = []
    for (const dir of guardedDirs) {
      for (const file of listTsFiles(dir)) {
        const content = readFileSync(file, 'utf8')
        if (/JianghuProfile|contracts\/jianghu|\bfortune\b/i.test(content)) {
          violations.push(file)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('enforces zero sectId branches in XinfaDeck, CombatActionGuard, and dualSealAffixCatalog (Rule A13)', () => {
    const files = [
      join(ROOT, 'src', 'core', 'xinfa', 'XinfaDeck.ts'),
      join(ROOT, 'src', 'core', 'combat', 'CombatActionGuard.ts'),
      join(ROOT, 'src', 'data', 'heart-methods', 'dualSealAffixCatalog.ts'),
    ]
    for (const file of files) {
      const content = readFileSync(file, 'utf8')
      expect(content).not.toMatch(/sectId\s*===|thieu_lam|vo_dang|ngu_doc|dao_hoa_dao|cai_bang/)
    }
  })

  it('hard-locks consignment market tax rate at exactly 10% (0.1)', () => {
    expect(CONSIGNMENT_TAX_RATE).toBe(0.1)
    expect(INVARIANT_CONSIGNMENT_TAX_RATE).toBe(0.1)
  })

  it('requires explicit weaponQualification across all 20 combat kits covering 6/6 weapon tracks', () => {
    const registry = createDefaultMartialSectRegistry()
    const sectBoxes = registry
      .listRegisteredIds()
      .flatMap((id) => registry.get(id)?.content?.combatBoxes ?? [])
    const allBoxes = [...COMBAT_HEART_METHODS, ...sectBoxes]
    expect(allBoxes.length).toBe(20)
    const coveredWeapons = new Set<string>()
    for (const box of allBoxes) {
      expect(box.weaponQualification).toBeTruthy()
      coveredWeapons.add(box.weaponQualification)
    }
    for (const weaponKey of WEAPON_QUALIFICATION_KEYS) {
      expect(coveredWeapons.has(weaponKey)).toBe(true)
    }
  })

  it('forbids sub-1 fractional *Penetration modifiers across all combat kits, passives, minerals, and natal inscriptions', () => {
    const registry = createDefaultMartialSectRegistry()
    const sectBoxes = registry
      .listRegisteredIds()
      .flatMap((id) => registry.get(id)?.content?.combatBoxes ?? [])
    const sectPassives = registry
      .listRegisteredIds()
      .flatMap((id) => registry.get(id)?.content?.passives ?? [])
    const allMods: Array<{ readonly owner: string; readonly mod: StatModifier }> = []
    for (const box of [...COMBAT_HEART_METHODS, ...sectBoxes]) {
      for (const node of box.nodes) {
        for (const mod of node.statModifiers) allMods.push({ owner: `${box.id}:${node.nodeId}`, mod })
      }
    }
    for (const passive of sectPassives) {
      for (const mod of passive.modifiers) allMods.push({ owner: passive.passiveId, mod })
    }
    expect(PRECIOUS_MINERAL_CATALOG).toHaveLength(7)
    for (const mingJi of MING_JI_CATALOG_13) {
      for (const [stat, flat] of Object.entries(mingJi.mainFlatStats ?? {})) {
        allMods.push({
          owner: mingJi.wordId,
          mod: { id: `${mingJi.wordId}_flat_${stat}`, sourceId: mingJi.wordId, sourceType: 'equipment', stat: stat as StatModifier['stat'], flat },
        })
      }
      for (const [stat, flat] of Object.entries(mingJi.mainPctStats ?? {})) {
        allMods.push({
          owner: mingJi.wordId,
          mod: { id: `${mingJi.wordId}_pct_${stat}`, sourceId: mingJi.wordId, sourceType: 'equipment', stat: stat as StatModifier['stat'], flat },
        })
      }
    }
    const fractionalPens = allMods.filter(
      ({ mod }) =>
        mod.stat.endsWith('Penetration') &&
        typeof mod.flat === 'number' &&
        mod.flat > 0 &&
        mod.flat < 1,
    )
    expect(fractionalPens).toEqual([])
  })

  it('validates all 9 Dual-Seal affixes (4 Jianghu + 5 Sect-Native) with unique IDs and ICD >= 2.0s', () => {
    const registry = createDefaultMartialSectRegistry()
    const allAffixes = [...CANONICAL_DUAL_SEAL_AFFIXES, ...registry.listDualSealAffixes()]
    expect(allAffixes.length).toBe(9)
    const ids = new Set<string>()
    for (const affix of allAffixes) {
      expect(dualSealAffixDefSchema.safeParse(affix).success).toBe(true)
      expect(affix.icdSeconds).toBeGreaterThanOrEqual(MIN_DUAL_SEAL_ICD_SECONDS)
      ids.add(affix.affixId)
    }
    expect(ids.size).toBe(9)
  })

  it('forbids speed in tier-scaled equipment SUB_AFFIX_POOL_KEYS (prevents 10^tierIndex cadence explosion)', () => {
    expect((SUB_AFFIX_POOL_KEYS as readonly string[]).includes('speed')).toBe(false)
  })
})
