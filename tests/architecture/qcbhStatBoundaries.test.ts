// Architecture boundary guards for QCBH -> Online Wuxia 4-Tier Stat System:
// 1. Fortune / JianghuProfile MUST NEVER be imported by src/core/combat/** or src/core/cosmetic/**.
// 2. Dual-Seal affix engine and catalog MUST contain zero concrete sectId branching (Rule A13).
// 3. Consignment market tax MUST remain strictly 10% (0.1).

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CONSIGNMENT_TAX_RATE } from '@/core/contracts/professionEconomy'
import { INVARIANT_CONSIGNMENT_TAX_RATE } from '@/core/stats/JianghuProfile'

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

  it('enforces zero sectId branches in DualSealAffixRunner and dualSealAffixCatalog (Rule A13)', () => {
    const files = [
      join(ROOT, 'src', 'core', 'nodes', 'DualSealAffixRunner.ts'),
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
})
