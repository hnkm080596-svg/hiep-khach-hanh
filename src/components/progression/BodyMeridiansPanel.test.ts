// @vitest-environment jsdom
// Component tests for Items 1-8: Luc Can radar & thresholds, Luyen The sequential locking,
// non-selectable unlocked-only Ky Kinh + multi-meridian Dieu Khi, and Ngu Khi Quy Tang anatomical organ PNGs.

import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi as vitestVi } from 'vitest'
import { useTooltip } from '@/composables/useTooltip'
import {
  createInitialBodyChaptersV3State,
  evaluateBodyChapterLocks,
  MERIDIAN_IDS,
  ORGAN_IDS,
  type BodyChaptersV3State,
} from '@/core/body/BodyMeridiansV3'
import type { ProgressionSlice } from '@/core/contracts/progression'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { RealmId } from '@/core/foundation/realm'
import { assembleUnitStats } from '@/core/stats/UnitStatAssembler'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '@/core/stats/CompactRealmCaps'
import en from '@/locales/en.json'
import vi from '@/locales/vi.json'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import BodyMeridiansPanel from './BodyMeridiansPanel.vue'
import CharacterCoreColumn from './CharacterCoreColumn.vue'
import CharacterDetailColumn from './CharacterDetailColumn.vue'
import { resolveCoreBreakdown } from './characterProgressionHelpers'
import LucCanHexagonChart, { type LucCanHexRow } from './LucCanHexagonChart.vue'
import RealmFocusCard from './RealmFocusCard.vue'

function makeProgression(): ProgressionSlice {
  return {
    equippedHeartMethods: { cultivationId: 'hm_cult_base', professionId: null },
    ownedCultivationHeartMethodIds: ['hm_cult_base'],
    ownedCombatHeartMethodIds: ['vo_mon_basic_kit'],
    ownedProfessionHeartMethodIds: [],
    combatTechniqueProgress: { vo_mon_basic_kit: { level: 1, nodeLevels: {} } },
    professionTechniqueProgress: {},
    unlockedPassiveIds: [],
    equippedPassiveIds: [],
    lastProfessionSwitchWeekBucket: -1,
    completedHiddenBodyRealms: [],
    bodyChapters: {
      refinementTier: 0,
      unlockedMeridianIds: [],
      nineTurnsSteps: 0,
      fiveOrgansProgress: {},
      quanTheEnabled: false,
      quanTheProgress: 0,
      hiddenExtremeProgress: {},
    },
    nguCanTrainingDaily: { utcDayBucket: 1, successesToday: 0 },
    selectedTalentIds: [],
    pendingBreakthroughTalentChoices: [],
    ordinaryAptitudeStarterSeedRolled: true,
    breakthroughHistory: {},
  }
}

function makeContracts(overrides: {
  readonly realmId?: RealmId
  readonly insightCurrent: number
  readonly combatExp: number
  readonly bodyMutator?: (body: BodyChaptersV3State) => void
  readonly toiCotLevel?: number
}): V3OwnerUiContractsBundle {
  const realmId = overrides.realmId ?? 'postnatal'
  const body = createInitialBodyChaptersV3State()
  if (overrides.toiCotLevel !== undefined) body.toiCotLevel = overrides.toiCotLevel
  overrides.bodyMutator?.(body)
  const chapterLocks = evaluateBodyChapterLocks(body)
  return {
    hudHeaderAndPools: {
      realmId,
      insightCurrent: overrides.insightCurrent,
      combatExp: overrides.combatExp,
    },
    unitStats: {
      bodyAndMeridians: {
        ...(body as unknown as Record<string, unknown>),
        chapterLocks,
      } as unknown as Readonly<Record<string, unknown>>,
    },
  } as unknown as V3OwnerUiContractsBundle
}

function mountComp<T extends Record<string, unknown>>(component: Component, initialProps: T) {
  const i18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi, en } })
  const state = reactive(initialProps)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const app = createApp({ render: () => h(component as never, state) }).use(i18n)
  app.mount(host)
  return {
    host,
    state,
    unmount: () => {
      app.unmount()
      host.remove()
    },
  }
}

describe('BodyMeridiansPanel 5-Chapter Linear v3.5, Clickable Meridians, 9-Ring Dantian & Kim Cang', () => {
  it('supports 5 previewable tabs, dual currency 15% Vo Hoc, and Toi Cot Tier 1..4 aura', async () => {
    useTooltip().hideTooltip()
    const noCombatExp = mountComp(BodyMeridiansPanel, {
      progression: makeProgression(),
      v3Contracts: makeContracts({ insightCurrent: 500, combatExp: 0 }),
    })
    expect((noCombatExp.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement).disabled).toBe(true)
    expect(noCombatExp.host.querySelector('[data-testid="body-cost-combat-exp"]')).not.toBeNull()
    noCombatExp.unmount()

    const emitted: V3KernelAction[] = []
    const panel = mountComp(BodyMeridiansPanel, {
      progression: makeProgression(),
      v3Contracts: makeContracts({ insightCurrent: 5000, combatExp: 5000, toiCotLevel: 0 }),
      onV3Action: (cmd: V3KernelAction) => emitted.push(cmd),
    })

    const tabIds = ['refinement', 'meridian', 'cycle', 'core', 'kim_cang'] as const
    for (const id of tabIds) {
      expect(panel.host.querySelector(`[data-testid="btn-body-chapter-${id}"]`)).not.toBeNull()
    }
    const btnMeridian = panel.host.querySelector('[data-testid="btn-body-chapter-meridian"]') as HTMLButtonElement
    const btnCycle = panel.host.querySelector('[data-testid="btn-body-chapter-cycle"]') as HTMLButtonElement
    const btnCore = panel.host.querySelector('[data-testid="btn-body-chapter-core"]') as HTMLButtonElement
    const btnKimCang = panel.host.querySelector('[data-testid="btn-body-chapter-kim_cang"]') as HTMLButtonElement
    expect(btnMeridian.dataset.locked).toBe('true')
    expect(btnCycle.dataset.locked).toBe('true')
    expect(btnCore.dataset.locked).toBe('true')
    expect(btnKimCang.dataset.locked).toBe('true')
    expect(panel.host.querySelector('[data-testid="body-tab-lock-meridian"]')).not.toBeNull()

    // Toi Cot tier pill displays Bac 1 cleanly.
    expect(panel.host.querySelector('[data-testid="toicot-tier-pill"]')?.textContent).toContain('Bậc 1')

    // Locked tabs CAN be clicked to preview, while Practice stays disabled with lock tooltip!
    btnMeridian.click()
    await nextTick()
    expect(panel.host.querySelector('.body-card-title h2')?.textContent).toBe(vi.v3.meridians.nham)
    expect(panel.host.querySelector('[data-testid="body-gate-hint"]')?.textContent).toContain('0/6')
    const lockedInvest = panel.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement
    expect(lockedInvest.disabled).toBe(true)

    const wrapMeridian = panel.host.querySelector('[data-testid="wrap-body-chapter-meridian"]') as HTMLElement
    wrapMeridian.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.description).toContain('0/6')
    wrapMeridian.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    expect(useTooltip().content.value).toBeNull()

    // Return to Toi Cot, verify Tier 2 aura (steps >= 7) on clean contract update, then invest cleanly.
    ;(panel.host.querySelector('[data-testid="btn-body-chapter-refinement"]') as HTMLButtonElement).click()
    await nextTick()
    panel.state.v3Contracts = makeContracts({ insightCurrent: 5000, combatExp: 5000, toiCotLevel: 7 })
    await nextTick()
    expect(panel.host.querySelector('[data-testid="toicot-tier-pill"]')?.textContent).toContain('Bậc 2')
    expect(panel.host.querySelector('.toicot-tier-aura')?.getAttribute('data-tier')).toBe('2')

    const btnInvest = panel.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement
    expect(btnInvest.disabled).toBe(false)
    btnInvest.click()
    await nextTick()
    expect(emitted.at(-1)).toEqual({ kind: 'body_meridians_v3.advance_chapter', chapter: 'toi_cot' })
    panel.unmount()
  })

  it('renders all 8 clickable acupoints, live Ngu Tinh bar, direct rank upgrades, and Doc->Nham Rank 2..4 glow', async () => {
    const emitted: V3KernelAction[] = []
    const panel = mountComp(BodyMeridiansPanel, {
      progression: makeProgression(),
      v3Contracts: makeContracts({
        realmId: 'postnatal',
        insightCurrent: 99_999,
        combatExp: 99_999,
        toiCotLevel: 6,
      }),
      onV3Action: (cmd: V3KernelAction) => emitted.push(cmd),
    })

    ;(panel.host.querySelector('[data-testid="btn-body-chapter-meridian"]') as HTMLButtonElement).click()
    await nextTick()

    // All 8 acupoint buttons render immediately with crisp Vietnamese labels (zero Hanzi) + live Ngu Tinh summary bar.
    const orbs = panel.host.querySelectorAll('[data-testid^="body-orb-"]')
    expect(orbs).toHaveLength(8)
    for (const orb of orbs) {
      expect(orb.tagName).toBe('BUTTON')
      expect(orb.textContent).not.toMatch(/[任督冲带]/)
    }
    expect(panel.host.querySelector('[data-testid="body-ngutinh-summary"]')).not.toBeNull()
    expect(panel.host.querySelector('[data-testid="body-ngutinh-harmony"]')).not.toBeNull()

    // Click Doc Mach orb directly -> selects doc & upgrade emits mode: 'full_rank'.
    const docOrb = panel.host.querySelector('[data-testid="body-orb-doc"]') as HTMLButtonElement
    docOrb.click()
    await nextTick()
    expect(panel.host.querySelector('.body-card-title h2')?.textContent).toBe(vi.v3.meridians.doc)
    ;(panel.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement).click()
    await nextTick()
    expect(emitted.at(-1)).toEqual({
      kind: 'body_meridians_v3.upgrade_meridian',
      meridianId: 'doc',
      mode: 'full_rank',
    })

    // Unlock Nham Rank 2 & Doc Rank 2 -> closing link 7-0 illuminates at link-tier 2 + Dieu Khi allocates cleanly!
    panel.state.v3Contracts = makeContracts({
      realmId: 'postnatal',
      insightCurrent: 99_999,
      combatExp: 99_999,
      bodyMutator: (b) => {
        b.toiCotLevel = 6
        b.meridianRanks.nham = 2
        b.meridianRanks.doc = 2
      },
    })
    await nextTick()
    const docNhamLink = panel.host.querySelector('[data-link-key="7-0"]')
    expect(docNhamLink?.getAttribute('data-link-active')).toBe('true')
    expect(docNhamLink?.getAttribute('data-link-tier')).toBe('2')

    const dieuKhiList = panel.host.querySelector('[data-testid="body-dieukhi-list"]')
    expect(dieuKhiList?.querySelectorAll('[data-testid^="dieu-khi-row-"]')).toHaveLength(2)
    ;(dieuKhiList?.querySelector('[data-testid="btn-meridian-pianxiang-nham-du"]') as HTMLButtonElement).click()
    expect(emitted.at(-1)).toEqual({
      kind: 'body_meridians_v3.allocate_meridian_pianxiang',
      meridianId: 'nham',
      pianxiang: 'du',
    })
    panel.unmount()
  })

  it('renders Ch.3 Golden-Jade 9-ring Dantian (/s unit), Ch.4 4 Resonances + organ auto-advance, and Ch.5 Kim Cang tab', async () => {
    useTooltip().hideTooltip()
    const emitted: V3KernelAction[] = []
    const panel = mountComp(BodyMeridiansPanel, {
      progression: makeProgression(),
      v3Contracts: makeContracts({
        realmId: 'postnatal',
        insightCurrent: 99_999,
        combatExp: 99_999,
        bodyMutator: (b) => {
          b.toiCotLevel = 6
          for (const id of MERIDIAN_IDS) b.meridianRanks[id] = 1
          b.cuuChuyenStep = 9
          b.organRanks = { can: 3, tam: 4, ty: 3, phe: 3, than: 3 }
        },
      }),
      onV3Action: (cmd: V3KernelAction) => emitted.push(cmd),
    })

    // Ch.3 renders Golden-Jade 9-Ring Dantian (no purple galaxy), /s stamina regen unit, and matching tier pill/card.
    const cycleTab = panel.host.querySelector('[data-testid="btn-body-chapter-cycle"]') as HTMLButtonElement
    expect(cycleTab.dataset.locked).toBe('false')
    cycleTab.click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="body-dantian-9ring"]')).not.toBeNull()
    expect(panel.host.querySelector('.galaxy-core')).toBeNull()
    expect(panel.host.textContent).toContain('/s')
    expect(panel.host.querySelector('.cycle-tier-pill')?.textContent).toContain('Bậc 1')
    expect(panel.host.querySelector('.body-identity')?.textContent).toContain('Bậc 1')

    // Ch.4 renders 5 organs + hover tip + all 4 interactive Resonance chips (incl. ngu_khi_quy_nguyen).
    const coreTab = panel.host.querySelector('[data-testid="btn-body-chapter-core"]') as HTMLButtonElement
    coreTab.click()
    await nextTick()

    for (const id of ORGAN_IDS) {
      const btn = panel.host.querySelector(`[data-testid="body-organ-${id}"]`) as HTMLButtonElement
      expect(btn.querySelector('img.organ-art')?.getAttribute('src')).toBe(`/assets/ui/wuxia-ui/body/organs/organ-${id}-v1.png`)
      expect(btn.textContent).toContain(vi.body.organs[id])
    }
    const canOrganBtn = panel.host.querySelector('[data-testid="body-organ-can"]') as HTMLButtonElement
    canOrganBtn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    await nextTick()
    expect(panel.host.querySelector('[data-testid="organ-hover-tip"]')?.textContent).toContain(vi.body.organs.can)
    canOrganBtn.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    await nextTick()
    expect(panel.host.querySelector('[data-testid="organ-hover-tip"]')).toBeNull()
    const res4Btn = panel.host.querySelector('[data-testid="body-resonance-ngu_khi_quy_nguyen"]') as HTMLButtonElement
    expect(res4Btn).not.toBeNull()
    res4Btn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.title).toBe(vi.body.organResonances.ngu_khi_quy_nguyen)
    res4Btn.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))

    // When current selected organ (can) hits Rank 4, panel auto-advances selection to next non-capped organ (ty).
    panel.state.v3Contracts = makeContracts({
      realmId: 'postnatal',
      insightCurrent: 99_999,
      combatExp: 99_999,
      bodyMutator: (b) => {
        b.toiCotLevel = 6
        for (const id of MERIDIAN_IDS) b.meridianRanks[id] = 1
        b.cuuChuyenStep = 9
        b.organRanks = { can: 4, tam: 4, ty: 3, phe: 3, than: 3 }
      },
    })
    await nextTick()
    expect(panel.host.querySelector('.body-card-title h2')?.textContent).toBe(vi.body.organs.ty)

    // Clicking a single capped organ explicitly shows organCappedHint (not chapterCappedHint!).
    ;(panel.host.querySelector('[data-testid="body-organ-tam"]') as HTMLButtonElement).click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="body-gate-hint"]')?.textContent).toBe(vi.body.organCappedHint)

    // Ch.5 Kim Cang Tab unlocks when all 5 organs >= 3, shows 0/9 Vajra aura + maxHp gain + emits kim_cang.
    const kcTab = panel.host.querySelector('[data-testid="btn-body-chapter-kim_cang"]') as HTMLButtonElement
    expect(kcTab.dataset.locked).toBe('false')
    kcTab.click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="body-kim-cang-figure"]')).not.toBeNull()
    expect(panel.host.querySelector('.body-progress-value')?.textContent?.trim()).toBe('0 / 9')
    expect(panel.host.textContent).toContain('+120')
    ;(panel.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement).click()
    await nextTick()
    expect(emitted.at(-1)).toEqual({ kind: 'body_meridians_v3.advance_chapter', chapter: 'kim_cang' })
    panel.unmount()
  })

  it('animates lightweight scalar pour for both Tam Dac and Vo Hoc without DOM motes or premature red flash', async () => {
    let now = 0
    let rafId = 1
    const cbs = new Map<number, FrameRequestCallback>()
    const perfSpy = vitestVi.spyOn(performance, 'now').mockImplementation(() => now)
    const rafSpy = vitestVi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      const id = rafId++
      cbs.set(id, cb)
      return id
    })
    const cafSpy = vitestVi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      cbs.delete(id)
    })

    // Exact cost for Toi Cot step 1 is 120 Insight + 18 Vo Hoc -> after spend, remaining < step 2 cost!
    // During pour, neither currency row should flash .is-missing!
    const panel = mountComp(BodyMeridiansPanel, {
      progression: makeProgression(),
      v3Contracts: makeContracts({
        realmId: 'postnatal',
        insightCurrent: 120,
        combatExp: 18,
      }),
    })
    await nextTick()
    ;(panel.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement).click()
    panel.state.v3Contracts = makeContracts({
      realmId: 'postnatal',
      insightCurrent: 0,
      combatExp: 0,
      toiCotLevel: 1,
    })
    await nextTick()

    expect(document.querySelectorAll('.body-pour-mote')).toHaveLength(0)
    const insightRow = panel.host.querySelector('[data-testid="body-cost-insight"]')!
    const combatExpRow = panel.host.querySelector('[data-testid="body-cost-combat-exp"]')!
    expect(insightRow.classList.contains('is-pouring')).toBe(true)
    expect(combatExpRow.classList.contains('is-pouring')).toBe(true)
    expect(insightRow.classList.contains('is-missing')).toBe(false)
    expect(combatExpRow.classList.contains('is-missing')).toBe(false)

    // Complete pour animation -> settles cleanly and shows insufficient next-step color after pour finishes.
    now = 900
    const batch = [...cbs.values()]
    cbs.clear()
    for (const cb of batch) cb(now)
    await nextTick()
    expect(insightRow.classList.contains('is-pouring')).toBe(false)
    expect(insightRow.classList.contains('is-missing')).toBe(true)

    panel.unmount()
    perfSpy.mockRestore()
    rafSpy.mockRestore()
    cafSpy.mockRestore()
  })
})

describe('Items 1-4 & 6: Luc Can hexagon radar, zero fallbacks, and seal thresholds', () => {
  it('renders strict 3-layer hexagon with 0 at center, no dots/legend/dashed rings, and golden overcap glow', async () => {
    const emptyBd = resolveCoreBreakdown(
      'zhiJue',
      null,
      { strength: 0, dexterity: 0, intelligence: 0, attunement: 0, vitality: 0 },
      'postnatal',
    )
    expect(emptyBd.finalTotal).toBe(0)
    expect(emptyBd.layer0).toBe(0)

    const makeRow = (key: LucCanHexRow['key'], baseValue: number, value: number): LucCanHexRow => ({
      key,
      label: key,
      value,
      baseValue,
      cap: 60,
      visualState: value <= 0 ? 'dim' : value >= 60 ? 'active' : 'normal',
      icon: '/assets/ui/wuxia-ui/icons/wuxia-seals/luccan-tili.png',
      breakdown: {
        layer0: baseValue,
        layer1: 0,
        layer2: 0,
        layer5: 0,
        layer6: 0,
        inCombatBonus: value - baseValue,
        outOfCombatTotal: baseValue,
        finalTotal: value,
        realmCap: 60,
      },
    })

    const zeroHex = mountComp(LucCanHexagonChart, {
      rows: [
        makeRow('tiLi', 0, 0),
        makeRow('shenFa', 0, 0),
        makeRow('genGu', 0, 0),
        makeRow('neiLi', 0, 0),
        makeRow('zhiJue', 0, 0),
        makeRow('jingJue', 0, 0),
      ],
      realmCap: 60,
    })
    expect(zeroHex.host.querySelector('[data-testid="luccan-hex-legend"]')).toBeNull()
    expect(zeroHex.host.querySelectorAll('.hex-dot-current, .hex-dot-base')).toHaveLength(0)
    expect(zeroHex.host.querySelectorAll('.hex-web-ring')).toHaveLength(0)
    expect(zeroHex.host.querySelector('[data-testid="luccan-hex-overcap-ring"]')).toBeNull()
    const zeroBasePts = (
      zeroHex.host.querySelector('[data-testid="luccan-hex-base-poly"]')?.getAttribute('points') ?? ''
    ).split(/\s+/)
    expect(new Set(zeroBasePts)).toEqual(new Set(['183.0,116.0']))

    // Verify hex-poly-current sits behind hex-poly-base and overcap clamps cleanly + renders overcap ring.
    const polys = [...zeroHex.host.querySelectorAll('polygon')].map((el) => el.getAttribute('data-testid'))
    expect(polys.indexOf('luccan-hex-current-poly')).toBeLessThan(polys.indexOf('luccan-hex-base-poly'))

    zeroHex.state.rows = [
      makeRow('tiLi', 16, 75),
      makeRow('shenFa', 16, 60),
      makeRow('genGu', 16, 40),
      makeRow('neiLi', 16, 30),
      makeRow('zhiJue', 0, 0),
      makeRow('jingJue', 0, 0),
    ]
    await nextTick()
    expect(zeroHex.host.querySelector('[data-testid="luccan-hex-overcap-ring"]')).not.toBeNull()
    const maxPts = (zeroHex.host.querySelector('[data-testid="luccan-hex-max-poly"]')?.getAttribute('points') ?? '').split(/\s+/)
    const curPts = (zeroHex.host.querySelector('[data-testid="luccan-hex-current-poly"]')?.getAttribute('points') ?? '').split(/\s+/)
    expect(curPts[0]).toBe(maxPts[0])
    zeroHex.unmount()
  })

  it('lights Luc Can, Ngu Tinh (0.333 & ties), Luc Binh (equipped 0 mastery stays dim), and Realm/Dialog seals accurately', async () => {
    const assembled = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: {
        ...createInitialLayer0BaseStats(),
        tiLi: 256,
        shenFa: 5,
      },
      layer0WeaponMasteries: {
        ...createInitialWeaponMasteries(),
        kiem: 0,
        dao: 5,
      },
      contributions: [
        {
          sourceId: 'test_layers_tili_cap',
          layer: 1,
          flatStats: { tiLi: 10 },
        },
        {
          sourceId: 'test_layers_tili_equip',
          layer: 2,
          flatStats: { tiLi: 12 },
        },
        {
          sourceId: 'test_layers_tili_talent',
          layer: 6,
          flatStats: { tiLi: 2 },
        },
        {
          sourceId: 'test_sub_heart',
          layer: 5,
          flatStats: { tiLi: 20 },
          pianXiang: { yin: 0.333, rou: 10, yang: 10, gang: 0, du: 0 },
        },
      ],
    })

    const col = mountComp(CharacterCoreColumn, {
      playerRealmId: 'postnatal',
      baseStats: { strength: 60, dexterity: 5, intelligence: 0, attunement: 0, vitality: 0 },
      equippedWeaponType: 'kiem',
      v3Contracts: { unitStats: { assembled } } as unknown as V3OwnerUiContractsBundle,
    })

    expect(col.host.querySelector('[data-testid="luccan-seal-tiLi"]')?.getAttribute('data-seal-state')).toBe('active')
    expect(col.host.querySelector('[data-testid="luccan-seal-shenFa"]')?.getAttribute('data-seal-state')).toBe('normal')
    expect(col.host.querySelector('[data-testid="luccan-seal-genGu"]')?.getAttribute('data-seal-state')).toBe('dim')

    expect(col.host.querySelector('[data-testid="pianxiang-seal-yin"]')?.getAttribute('data-seal-state')).toBe('normal')
    expect(col.host.querySelector('[data-testid="pianxiang-seal-rou"]')?.getAttribute('data-seal-state')).toBe('active')
    expect(col.host.querySelector('[data-testid="pianxiang-seal-yang"]')?.getAttribute('data-seal-state')).toBe('active')
    expect(col.host.querySelector('[data-testid="pianxiang-seal-gang"]')?.getAttribute('data-seal-state')).toBe('dim')

    expect(col.host.querySelector('[data-testid="v3-mastery-kiem"]')?.getAttribute('data-seal-state')).toBe('dim')
    expect(col.host.querySelector('[data-testid="v3-mastery-dao"]')?.getAttribute('data-seal-state')).toBe('normal')
    col.unmount()

    const focus = mountComp(RealmFocusCard, {
      focusedRealmId: 'postnatal',
      currentRealmId: 'postnatal',
      buildFocus: 'martial',
      lucCanValues: { tiLi: 60, shenFa: 15, genGu: 0, neiLi: 0, zhiJue: 0, jingJue: 0 },
    })
    expect(focus.host.querySelector('[data-testid="realm-luccan-seal-tiLi"]')?.getAttribute('data-seal-state')).toBe('active')
    expect(focus.host.querySelector('[data-testid="realm-luccan-seal-shenFa"]')?.getAttribute('data-seal-state')).toBe('normal')
    expect(focus.host.querySelector('[data-testid="realm-luccan-seal-genGu"]')?.getAttribute('data-seal-state')).toBe('dim')
    focus.unmount()
  })

  it('renders [C] Six Arts detail section and gates BodyMeridiansPanel invest notification on v3ActionErrorSeq', async () => {
    setActivePinia(createPinia())
    const notifyStore = useUiNotificationStore()
    const baseStats = createInitialLayer0BaseStats()
    const masteries = createInitialWeaponMasteries()
    const assembled = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: baseStats,
      layer0WeaponMasteries: masteries,
    })
    const v3Contracts = {
      unitStats: { assembled, layer0Summary: null, bodyAndMeridians: null },
      sixArtsHomestead: {
        sixArts: {
          cong_tuong: { score: 8, exp: 34 },
          cam_nghe: { score: 5, exp: 60 },
          ky_nghe: { score: 3, exp: 20 },
          y_thuat: { score: 12, exp: 75 },
          doc_thuat: { score: 2, exp: 10 },
          tuu_nghe: { score: 4, exp: 90 },
        },
      },
    } as unknown as V3OwnerUiContractsBundle

    const detail = mountComp(CharacterDetailColumn, { v3Contracts })
    await nextTick()
    const sixSection = detail.host.querySelector('[data-testid="char-six-arts-section"]')
    expect(sixSection).not.toBeNull()
    expect(sixSection?.textContent).toContain('Công Tượng')
    expect(sixSection?.textContent).toContain('Cầm Nghệ')
    expect(sixSection?.textContent).toContain('Kỳ Nghệ')
    expect(sixSection?.textContent).toContain('Y Thuật')
    expect(sixSection?.textContent).toContain('Độc Thuật')
    expect(sixSection?.textContent).toContain('Tửu Nghệ')
    const yThuatText = detail.host.querySelector('[data-testid="char-six-art-val-y_thuat"]')?.textContent ?? ''
    expect(yThuatText).toContain('Bậc 1/10 · Nhập Môn')
    expect(yThuatText).not.toContain('/ 200')
    expect(yThuatText).not.toContain('Cấp')
    expect(yThuatText).not.toContain('KN')
    detail.unmount()

    const bodyState = createInitialBodyChaptersV3State()
    const progression = makeProgression()
    let failNext = true
    const panelProps = reactive<Record<string, unknown>>({
      progression,
      playerRealmId: 'postnatal',
      insightPool: 500,
      combatExpPool: 500,
      v3ActionError: null,
      v3ActionErrorSeq: 0,
      v3Contracts: {
        hudHeaderAndPools: { realmId: 'postnatal' },
        unitStats: {
          assembled,
          bodyAndMeridians: { bodyState },
        },
      } as unknown as V3OwnerUiContractsBundle,
      onV3Action: () => {
        if (failNext) {
          panelProps.v3ActionError = 'insufficient_insight_or_combat_exp'
          panelProps.v3ActionErrorSeq = Number(panelProps.v3ActionErrorSeq ?? 0) + 1
        } else {
          panelProps.v3ActionError = null
        }
      },
    })
    const bodyMount = mountComp(BodyMeridiansPanel, panelProps)
    await nextTick()
    const btnInvest = bodyMount.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement | null
    expect(btnInvest).not.toBeNull()
    btnInvest?.click()
    await nextTick()
    await nextTick()
    expect(notifyStore.history.some((e) => e.text === vi.body.investSubmitted)).toBe(false)

    failNext = false
    btnInvest?.click()
    await nextTick()
    await nextTick()
    expect(notifyStore.history.some((e) => e.text === vi.body.investSubmitted)).toBe(true)

    // Verify Kim Cang Tab 5 gates notification via v3ActionErrorSeq and maps blocked_in_combat to body.errors.blocked_in_combat!
    const coreState = createInitialBodyChaptersV3State()
    coreState.toiCotLevel = 24
    coreState.meridianRanks = { ...coreState.meridianRanks, doc: 4, nham: 4, xung: 4, doi: 4, am_kieu: 4, duong_kieu: 4, am_duy: 4, duong_duy: 4 }
    coreState.cuuChuyenStep = 36
    coreState.organRanks = { can: 3, tam: 3, ty: 3, phe: 3, than: 3 }
    const countBeforeKc = notifyStore.history.filter((e) => e.text === vi.body.investSubmitted).length
    let kcFail = true
    const kcProps = reactive<Record<string, unknown>>({
      progression,
      playerRealmId: 'grandmaster',
      insightPool: 50_000,
      combatExpPool: 50_000,
      v3ActionError: null,
      v3ActionErrorSeq: 0,
      v3Contracts: {
        hudHeaderAndPools: { realmId: 'grandmaster' },
        unitStats: { assembled, bodyAndMeridians: coreState },
      } as unknown as V3OwnerUiContractsBundle,
      onV3Action: () => {
        if (kcFail) {
          kcProps.v3ActionError = 'blocked_in_combat'
          kcProps.v3ActionErrorSeq = Number(kcProps.v3ActionErrorSeq ?? 0) + 1
        } else {
          kcProps.v3ActionError = null
        }
      },
    })
    const kcMount = mountComp(BodyMeridiansPanel, kcProps)
    await nextTick()
    const kcTab = kcMount.host.querySelector('[data-testid="btn-body-chapter-kim_cang"]') as HTMLButtonElement | null
    kcTab?.click()
    await nextTick()
    const kcInvest = kcMount.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement | null
    expect(kcInvest).not.toBeNull()
    kcInvest?.click()
    await nextTick()
    await nextTick()
    expect(notifyStore.history.filter((e) => e.text === vi.body.investSubmitted).length).toBe(countBeforeKc)
    expect(notifyStore.history.some((e) => e.text === vi.body.errors.blocked_in_combat)).toBe(true)
    expect(notifyStore.history.some((e) => e.text === vi.homestead.errors.blocked_in_combat)).toBe(false)
    kcFail = false
    kcInvest?.click()
    await nextTick()
    await nextTick()
    expect(notifyStore.history.filter((e) => e.text === vi.body.investSubmitted).length).toBe(countBeforeKc + 1)
    kcMount.unmount()
    bodyMount.unmount()
  })
})
