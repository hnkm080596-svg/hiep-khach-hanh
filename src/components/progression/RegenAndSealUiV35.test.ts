// @vitest-environment jsdom
// Component and view-model tests for Items #8 and #13:
// - Combined 2s HP/MP regen display in buildDeckAggregatedRows, TamPhapVanHanhTab, and CharacterDetailColumn
// - [30, 75, 135] organic Luc Can seal thresholds in RealmFocusCard across realm tiers.

import { createApp, h, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import { stepCombatPeriodicTurnEffects } from '@/core/combat/WuxiaDamagePipeline'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '@/core/stats/CompactRealmCaps'
import { assembleUnitStats } from '@/core/stats/UnitStatAssembler'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import en from '@/locales/en.json'
import vi from '@/locales/vi.json'
import CharacterDetailColumn from './CharacterDetailColumn.vue'
import RealmFocusCard from './RealmFocusCard.vue'
import TamPhapVanHanhTab from './TamPhapVanHanhTab.vue'
import { buildDeckAggregatedRows } from './tamPhapViewModel'

function mountWithI18n(component: Component, props: Record<string, unknown>) {
  const i18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi, en } })
  const host = document.createElement('div')
  const app = createApp({ render: () => h(component, props) }).use(i18n)
  app.mount(host)
  return { host, unmount: () => app.unmount() }
}

describe('v3.5 UI checks for Item #8 2s HP/MP regen and Item #13 [30, 75, 135] seals', () => {
  it('surfaces combined 2s HP and MP regen in TamPhapVanHanhTab and CharacterDetailColumn with safe fallbacks', () => {
    const rows = buildDeckAggregatedRows(
      { maxHp: 600, maxMp: 120, flatHpRegenPerTick: 4, flatMpRegenPerTick: 3 },
      { regenHpTurnPct: 0.01, regenMpTurnPct: 0.015 },
      0.45,
      {
        maxHp: 1_000,
        maxMp: 200,
        healingEffectiveness: 1,
        flatHpRegenPerTick: 4,
        flatMpRegenPerTick: 3,
        regenHpTurnPct: 0.01,
        regenMpTurnPct: 0.02,
        pianxiangResonance: { regenHpPerTurn: 6, regenMpPerTurn: 5 },
      },
    )
    expect(rows.find((r) => r.key === 'regenHpPer2s')?.formattedValue).toBe('+20/2s')
    expect(rows.find((r) => r.key === 'regenMpPer2s')?.formattedValue).toBe('+12/2s')

    const nowMs = 1_700_000_000_000
    const session = new SessionCoordinator({ timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => 0 }) })
    session.bootOrRestore(nowMs)
    const v3Contracts = session.exportV3UiContracts()

    const tp = mountWithI18n(TamPhapVanHanhTab, {
      v3Contracts,
      playerRealmId: 'postnatal',
      activeSectId: null,
      nowMs,
    })
    const tpText = tp.host.querySelector('[data-testid="tp-vanhanh-stats"]')?.textContent ?? ''
    expect(tpText).toContain('Hồi Khí Huyết / 2s')
    expect(tpText).toContain('Hồi Nội Lực / 2s')
    expect(tpText).toContain('+4/2s')
    expect(tpText).toContain('+3/2s')
    tp.unmount()

    const detail = mountWithI18n(CharacterDetailColumn, { v3Contracts })
    const detailText = detail.host.querySelector('[data-testid="character-detail-scroll"]')?.textContent ?? ''
    expect(detailText).toContain('Hồi Khí Huyết / 2s')
    expect(detailText).toContain('Hồi Nội Lực')
    expect(detail.host.querySelectorAll('.char-detail-list > div').length).toBeGreaterThanOrEqual(25)
    detail.unmount()
  })

  it('aligns RealmFocusCard Luc Can seal thresholds to [30, 75, 135] organic milestones', () => {
    const innate = mountWithI18n(RealmFocusCard, {
      focusedRealmId: 'innate',
      currentRealmId: 'innate',
      buildFocus: 'martial',
      lucCanValues: { tiLi: 30, shenFa: 20, genGu: 10, neiLi: 0, zhiJue: 0, jingJue: 0 },
    })
    expect(innate.host.querySelector('[data-testid="realm-luccan-seal-tiLi"]')?.getAttribute('data-seal-state')).toBe('active')
    expect(innate.host.querySelector('[data-testid="realm-luccan-seal-shenFa"]')?.getAttribute('data-seal-state')).toBe('normal')
    expect(innate.host.querySelector('[data-testid="realm-luccan-seal-genGu"]')?.getAttribute('data-seal-state')).toBe('dim')
    innate.unmount()

    const gm = mountWithI18n(RealmFocusCard, {
      focusedRealmId: 'grandmaster',
      currentRealmId: 'grandmaster',
      buildFocus: 'internal',
      lucCanValues: { tiLi: 0, shenFa: 0, genGu: 29, neiLi: 75, zhiJue: 30, jingJue: 0 },
    })
    expect(gm.host.querySelector('[data-testid="realm-luccan-seal-neiLi"]')?.getAttribute('data-seal-state')).toBe('active')
    expect(gm.host.querySelector('[data-testid="realm-luccan-seal-zhiJue"]')?.getAttribute('data-seal-state')).toBe('normal')
    expect(gm.host.querySelector('[data-testid="realm-luccan-seal-genGu"]')?.getAttribute('data-seal-state')).toBe('dim')
    gm.unmount()

    const ggm = mountWithI18n(RealmFocusCard, {
      focusedRealmId: 'great_grandmaster',
      currentRealmId: 'great_grandmaster',
      buildFocus: 'body',
      lucCanValues: { tiLi: 74, shenFa: 75, genGu: 135, neiLi: 0, zhiJue: 0, jingJue: 0 },
    })
    expect(ggm.host.querySelector('[data-testid="realm-luccan-seal-genGu"]')?.getAttribute('data-seal-state')).toBe('active')
    expect(ggm.host.querySelector('[data-testid="realm-luccan-seal-shenFa"]')?.getAttribute('data-seal-state')).toBe('normal')
    expect(ggm.host.querySelector('[data-testid="realm-luccan-seal-tiLi"]')?.getAttribute('data-seal-state')).toBe('dim')
    ggm.unmount()
  })

  it('matches WuxiaDamagePipeline 2s rounding and clamps on fractional sub heart regen + healingEffectiveness', () => {
    const base = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
    })
    const fractionalActor = {
      ...base,
      maxHp: 800,
      maxMp: 120,
      healingEffectiveness: 1.15,
      flatHpRegenPerTick: 12 / 3,
      flatMpRegenPerTick: 20 / 3,
      regenHpTurnPct: 0.015,
      regenMpTurnPct: 0.25,
      pianxiangResonance: { ...base.pianxiangResonance, regenHpPerTurn: 2, regenMpPerTurn: 0 },
    }
    const pipeline = stepCombatPeriodicTurnEffects({ phaseAccumSec: 0, dtSeconds: 2.0, actor: fractionalActor })
    const rows = buildDeckAggregatedRows({}, {}, 0.5, fractionalActor)
    expect(rows.find((r) => r.key === 'regenHpPer2s')?.formattedValue).toBe(`+${pipeline.hpHealed}/2s`)
    expect(rows.find((r) => r.key === 'regenMpPer2s')?.formattedValue).toBe(`+${pipeline.mpRestored}/2s`)

    const nowMs = 1_700_000_000_000
    const session = new SessionCoordinator({ timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => 0 }) })
    session.bootOrRestore(nowMs)
    const bundle = session.exportV3UiContracts()
    const detail = mountWithI18n(CharacterDetailColumn, {
      v3Contracts: { ...bundle, unitStats: { ...bundle.unitStats, assembled: fractionalActor } },
    })
    const text = detail.host.querySelector('[data-testid="character-detail-scroll"]')?.textContent ?? ''
    expect(text).toContain(String(pipeline.hpHealed))
    expect(text).toContain(String(pipeline.mpRestored))
    expect(text).toContain('Hồi Thể Khí / s')
    expect(text).toContain(`${Number(fractionalActor.battleStaminaRegenPerSec.toFixed(2))}/s`)
    expect(pipeline.mpRestored).toBe(34)
    detail.unmount()

    const boostedDetail = mountWithI18n(CharacterDetailColumn, {
      v3Contracts: {
        ...bundle,
        unitStats: {
          ...bundle.unitStats,
          assembled: { ...fractionalActor, battleStaminaRegenPerSec: 18.1 },
        },
      },
    })
    const boostedText = boostedDetail.host.querySelector('[data-testid="character-detail-scroll"]')?.textContent ?? ''
    expect(boostedText).toContain('Hồi Thể Khí / s')
    expect(boostedText).toContain('18.1/s')
    boostedDetail.unmount()
  })
})
