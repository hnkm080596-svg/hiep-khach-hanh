// @vitest-environment jsdom
// Component tests for Luyen The 5-Chapter v3.6 (Ren Than -> Ky Kinh -> Cuu Chuyen -> Ngu Khi -> Hon Nguyen)
// and Luc Can hexagon radar / Six Arts detail section.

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

describe('BodyMeridiansPanel 5-Chapter v3.6 (Ren Than -> Ky Kinh -> Cuu Chuyen -> Ngu Khi -> Hon Nguyen)', () => {
  it('renders 5 Vietnamese vertical tabs, sequential 24/32/36/45 locks, dual currency, and stage-first Ren Than without SVG halo', async () => {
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

    const expectedTabs = [
      ['refinement', 'Rèn Thân'],
      ['meridian', 'Kỳ Kinh'],
      ['cycle', 'Cửu Chuyển'],
      ['core', 'Ngũ Khí'],
      ['kim_cang', 'Hỗn Nguyên'],
    ] as const
    for (const [id, label] of expectedTabs) {
      const btn = panel.host.querySelector(`[data-testid="btn-body-chapter-${id}"]`) as HTMLButtonElement
      expect(btn).not.toBeNull()
      expect(btn.textContent).toContain(label)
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

    // Stage-first Ren Than starts at Luyen Bi 1/4, zero added SVG aura ring, 2-col stats layout,
    // and shows "Chua khai mo" in totals empty state (while maxed states show "Da toi da" in gains).
    expect(panel.host.querySelector('[data-testid="toicot-tier-pill"]')?.textContent).toContain('Luyện Bì')
    expect(panel.host.querySelector('.toicot-tier-aura')).toBeNull()
    expect(panel.host.querySelector('[data-testid="body-col-gains"]')).not.toBeNull()
    expect(panel.host.querySelector('[data-testid="body-col-totals"]')).not.toBeNull()
    expect(panel.host.querySelector('[data-testid="body-totals-empty"]')?.textContent?.trim()).toBe('Chưa khai mở')

    // Locked tabs preview cleanly while Practice stays disabled with 0/24 lock hint and tooltip.
    btnMeridian.click()
    await nextTick()
    expect(panel.host.querySelector('.body-card-title h2')?.textContent).toBe(vi.v3.meridians.nham)
    expect(panel.host.querySelector('[data-testid="body-gate-hint"]')?.textContent).toContain('0/24')
    expect((panel.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement).disabled).toBe(true)

    const wrapMeridian = panel.host.querySelector('[data-testid="wrap-body-chapter-meridian"]') as HTMLElement
    wrapMeridian.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.description).toContain('0/24')
    wrapMeridian.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    expect(useTooltip().content.value).toBeNull()

    // Advance Ren Than to step 4 -> stage 2 (Luyen Nhuc 1/4) with skin fully at tier 4,
    // and step 13 (Luyen Huyet 1/4) hides unreached blood vessel paths cleanly.
    ;(panel.host.querySelector('[data-testid="btn-body-chapter-refinement"]') as HTMLButtonElement).click()
    await nextTick()
    panel.state.v3Contracts = makeContracts({ insightCurrent: 5000, combatExp: 5000, toiCotLevel: 4 })
    await nextTick()
    expect(panel.host.querySelector('[data-testid="toicot-tier-pill"]')?.textContent).toContain('Luyện Nhục')
    expect(panel.host.querySelector('.body-skin-layer')?.getAttribute('data-stage-tier')).toBe('4')

    panel.state.v3Contracts = makeContracts({ insightCurrent: 5000, combatExp: 5000, toiCotLevel: 13 })
    await nextTick()
    const hiddenVessels = panel.host.querySelectorAll('#wuxiaBvessels path[visibility="hidden"]')
    expect(hiddenVessels.length).toBeGreaterThan(0)
    panel.state.v3Contracts = makeContracts({ insightCurrent: 5000, combatExp: 5000, toiCotLevel: 4 })
    await nextTick()

    const btnInvest = panel.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement
    expect(btnInvest.disabled).toBe(false)
    btnInvest.click()
    await nextTick()
    expect(emitted.at(-1)).toEqual({ kind: 'body_meridians_v3.advance_chapter', chapter: 'toi_cot' })
    panel.unmount()
  })

  it('renders Ky Kinh inspect-only orbs, sequential invest, 4 Dai Chu Thien seals, per-meridian lighting, and zero Dieu Khi/Ngu Tinh', async () => {
    useTooltip().hideTooltip()
    const emitted: V3KernelAction[] = []
    const panel = mountComp(BodyMeridiansPanel, {
      progression: makeProgression(),
      v3Contracts: makeContracts({
        realmId: 'postnatal',
        insightCurrent: 99_999,
        combatExp: 99_999,
        toiCotLevel: 24,
      }),
      onV3Action: (cmd: V3KernelAction) => emitted.push(cmd),
    })

    const merTab = panel.host.querySelector('[data-testid="btn-body-chapter-meridian"]') as HTMLButtonElement
    expect(merTab.dataset.locked).toBe('false')
    merTab.click()
    await nextTick()

    // All 8 acupoint buttons render with clean Vietnamese labels, zero Dieu Khi / Ngu Tinh UI.
    const orbs = panel.host.querySelectorAll('[data-testid^="body-orb-"]')
    expect(orbs).toHaveLength(8)
    for (const orb of orbs) {
      expect(orb.tagName).toBe('BUTTON')
      expect(orb.textContent).not.toMatch(/[任督冲带]/)
    }
    expect(panel.host.querySelector('[data-testid="body-ngutinh-summary"]')).toBeNull()
    expect(panel.host.querySelector('[data-testid="body-dieukhi-list"]')).toBeNull()

    // 4 Dai Chu Thien resonance seals render in 1 row with hover tooltips.
    const resRow = panel.host.querySelector('[data-testid="body-resonance-row"]')
    expect(resRow?.querySelectorAll('.resonance-seal-btn')).toHaveLength(4)
    const seal1 = panel.host.querySelector('[data-testid="body-resonance-so_thong_bat_mach"]') as HTMLButtonElement
    seal1.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.title).toBe(vi.body.meridianResonanceFullNames.so_thong_bat_mach)
    expect(useTooltip().content.value?.description).toContain('8/32')
    seal1.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))

    // Clicking Doc Mach inspects Doc Mach details, shows next-in-cycle hint, yet clicking Invest ALWAYS advances Nham (next sequential).
    const docOrb = panel.host.querySelector('[data-testid="body-orb-doc"]') as HTMLButtonElement
    docOrb.click()
    await nextTick()
    expect(panel.host.querySelector('.body-card-title h2')?.textContent).toBe(vi.v3.meridians.doc)
    expect(panel.host.querySelector('[data-testid="body-next-cycle-hint"]')?.textContent).toContain(vi.v3.meridians.nham)
    ;(panel.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement).click()
    await nextTick()
    expect(emitted.at(-1)).toEqual({
      kind: 'body_meridians_v3.upgrade_meridian',
      meridianId: 'nham',
      mode: 'full_rank',
    })

    // Per-meridian rank lighting: Nham Rank 3, Doi Rank 1, Doc Rank 0 -> each channel reflects its own owner meridian rank.
    panel.state.v3Contracts = makeContracts({
      realmId: 'postnatal',
      insightCurrent: 99_999,
      combatExp: 99_999,
      bodyMutator: (b) => {
        b.toiCotLevel = 24
        b.meridianRanks.nham = 3
        b.meridianRanks.doi = 1
        b.meridianRanks.doc = 0
      },
    })
    await nextTick()
    const nhamSeg = panel.host.querySelector('[data-owner-meridian="nham"]')
    const doiSeg = panel.host.querySelector('[data-owner-meridian="doi"]')
    const docSeg = panel.host.querySelector('[data-owner-meridian="doc"]')
    expect(nhamSeg?.getAttribute('data-link-tier')).toBe('3')
    expect(nhamSeg?.getAttribute('data-link-active')).toBe('true')
    expect(doiSeg?.getAttribute('data-link-tier')).toBe('1')
    expect(docSeg?.getAttribute('data-link-tier')).toBe('0')
    expect(docSeg?.getAttribute('data-link-active')).toBe('false')

    // At 32/32 maxed, inspecting any meridian keeps single-meridian totals (no 16-row overflow) and shows "Da toi da".
    panel.state.v3Contracts = makeContracts({
      realmId: 'postnatal',
      insightCurrent: 99_999,
      combatExp: 99_999,
      bodyMutator: (b) => {
        b.toiCotLevel = 24
        for (const id of MERIDIAN_IDS) b.meridianRanks[id] = 4
      },
    })
    await nextTick()
    expect(panel.host.querySelectorAll('[data-testid="body-col-totals"] .body-stat-list > div').length).toBeLessThanOrEqual(3)
    expect(panel.host.querySelector('[data-testid="body-gains-empty"]')?.textContent?.trim()).toBe('Đã tối đa')
    panel.unmount()
  })

  it('renders Ch.3 Galaxy Cuu Chuyen, Ch.4 calligraphy Ngu Khi blood vessels & 4 flow tiers, and Ch.5 9-ring Hon Nguyen', async () => {
    useTooltip().hideTooltip()
    const emitted: V3KernelAction[] = []
    const panel = mountComp(BodyMeridiansPanel, {
      progression: makeProgression(),
      v3Contracts: makeContracts({
        realmId: 'postnatal',
        insightCurrent: 99_999,
        combatExp: 99_999,
        bodyMutator: (b) => {
          b.toiCotLevel = 24
          for (const id of MERIDIAN_IDS) b.meridianRanks[id] = 4
          b.cuuChuyenStep = 36
          b.organRanks = { tam: 3, can: 3, ty: 3, phe: 3, than: 3 }
        },
      }),
      onV3Action: (cmd: V3KernelAction) => emitted.push(cmd),
    })

    // Ch.3 renders golden Galaxy core + dimmed seated silhouette + "Tang X · Chuyen Y/9" pill + /s unit.
    const cycleTab = panel.host.querySelector('[data-testid="btn-body-chapter-cycle"]') as HTMLButtonElement
    expect(cycleTab.dataset.locked).toBe('false')
    cycleTab.click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="body-cuu-chuyen-figure"]')).not.toBeNull()
    expect(panel.host.querySelector('.galaxy-core-wrap')?.getAttribute('data-compact')).toBe('false')
    expect(panel.host.querySelector('[data-testid="cuu-chuyen-tier-pill"]')?.textContent).toContain('Tầng 4')
    expect(panel.host.querySelector('[data-testid="cuu-chuyen-tier-pill"]')?.textContent).toContain('9/9')
    expect(panel.host.textContent).toContain('/s')

    // Ch.4 renders 5 anatomical calligraphy buttons (no organ PNGs), beating Tam, active blood vessels + chord spread,
    // flow tier 2 at 3 completed cycles (15/45), 4 Ngu Khi resonance seals, and inspect-only vs sequential invest.
    const coreTab = panel.host.querySelector('[data-testid="btn-body-chapter-core"]') as HTMLButtonElement
    expect(coreTab.dataset.locked).toBe('false')
    coreTab.click()
    await nextTick()

    const nguKhiFig = panel.host.querySelector('[data-testid="body-ngu-khi-figure"]') as HTMLElement
    expect(nguKhiFig.dataset.flowTier).toBe('2')
    expect(panel.host.querySelectorAll('img.organ-art')).toHaveLength(0)
    expect(panel.host.querySelector('[data-testid="body-organ-tam"] .organ-glyph.beating')).not.toBeNull()
    for (const id of ORGAN_IDS) {
      const btn = panel.host.querySelector(`[data-testid="body-organ-${id}"]`) as HTMLButtonElement
      expect(btn.textContent).toContain(vi.body.organs[id])
    }
    expect(panel.host.querySelectorAll('[data-vessel-active="true"]').length).toBeGreaterThanOrEqual(5)
    expect(panel.host.querySelectorAll('[data-vessel-chord="true"]').length).toBeGreaterThan(0)

    const res4Btn = panel.host.querySelector('[data-testid="body-resonance-ngu_khi_quy_nguyen"]') as HTMLButtonElement
    expect(res4Btn).not.toBeNull()
    res4Btn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.title).toBe(vi.body.organResonances.ngu_khi_quy_nguyen)
    res4Btn.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))

    // Click Than to inspect, then click Invest -> still emits next sequential organ (tam at cycle 4).
    ;(panel.host.querySelector('[data-testid="body-organ-than"]') as HTMLButtonElement).click()
    await nextTick()
    expect(panel.host.querySelector('.body-card-title h2')?.textContent).toBe(vi.body.organs.than)
    ;(panel.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement).click()
    await nextTick()
    expect(emitted.at(-1)).toEqual({
      kind: 'body_meridians_v3.advance_chapter',
      chapter: 'ngu_tang',
      organId: 'tam',
    })

    // Ch.5 stays locked at 15/45, then unlocks at 45/45 (flow tier 4 unified stream).
    const kcTab = panel.host.querySelector('[data-testid="btn-body-chapter-kim_cang"]') as HTMLButtonElement
    expect(kcTab.dataset.locked).toBe('true')

    // Legacy out-of-order organ ranks (can: 3, tam: 0) must NOT activate vessels attached to rank-0 organs.
    panel.state.v3Contracts = makeContracts({
      realmId: 'postnatal',
      insightCurrent: 99_999,
      combatExp: 99_999,
      bodyMutator: (b) => {
        b.toiCotLevel = 24
        for (const id of MERIDIAN_IDS) b.meridianRanks[id] = 4
        b.cuuChuyenStep = 36
        b.organRanks = { tam: 0, can: 3, ty: 0, phe: 0, than: 0 }
      },
    })
    await nextTick()
    expect(panel.host.querySelectorAll('[data-vessel-active="true"]')).toHaveLength(0)

    panel.state.v3Contracts = makeContracts({
      realmId: 'postnatal',
      insightCurrent: 99_999,
      combatExp: 99_999,
      bodyMutator: (b) => {
        b.toiCotLevel = 24
        for (const id of MERIDIAN_IDS) b.meridianRanks[id] = 4
        b.cuuChuyenStep = 36
        b.organRanks = { tam: 9, can: 9, ty: 9, phe: 9, than: 9 }
        b.kimCangLevel = 5
      },
    })
    await nextTick()
    expect(panel.host.querySelector('[data-testid="body-ngu-khi-figure"]')?.getAttribute('data-flow-tier')).toBe('4')
    expect(kcTab.dataset.locked).toBe('false')

    // Ch.5 Hon Nguyen renders shrunk spinning Galaxy + 9 concentric rings (54 calligraphy words).
    // At step 5 (2 + 3), Ring 1 (2 words, cw) and Ring 2 (3 words, ccw) spin; Ring 3 (4 words) is static.
    kcTab.click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="body-kim-cang-figure"]')).not.toBeNull()
    expect(
      panel.host.querySelector('[data-testid="body-kim-cang-figure"] .galaxy-core-wrap')?.getAttribute('data-compact'),
    ).toBe('true')
    expect(panel.host.querySelectorAll('[data-ring-tier]')).toHaveLength(9)
    expect(panel.host.querySelectorAll('[data-word-step]')).toHaveLength(54)
    expect(panel.host.querySelectorAll('[data-word-lit="true"]')).toHaveLength(5)
    expect(panel.host.querySelector('[data-ring-tier="1"]')?.getAttribute('data-ring-spinning')).toBe('true')
    expect(panel.host.querySelector('[data-ring-tier="1"]')?.getAttribute('data-ring-direction')).toBe('cw')
    expect(panel.host.querySelector('[data-ring-tier="2"]')?.getAttribute('data-ring-spinning')).toBe('true')
    expect(panel.host.querySelector('[data-ring-tier="2"]')?.getAttribute('data-ring-direction')).toBe('ccw')
    expect(panel.host.querySelector('[data-ring-tier="3"]')?.getAttribute('data-ring-spinning')).toBe('false')
    expect(panel.host.querySelector('.body-progress-value')?.textContent?.trim()).toBe('5 / 54')
    ;(panel.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement).click()
    await nextTick()
    expect(emitted.at(-1)).toEqual({ kind: 'body_meridians_v3.advance_chapter', chapter: 'kim_cang' })

    // At 54/54 maxed, left gain column shows "Da toi da" instead of "Chua khai mo".
    panel.state.v3Contracts = makeContracts({
      realmId: 'postnatal',
      insightCurrent: 99_999,
      combatExp: 99_999,
      bodyMutator: (b) => {
        b.toiCotLevel = 24
        for (const id of MERIDIAN_IDS) b.meridianRanks[id] = 4
        b.cuuChuyenStep = 36
        b.organRanks = { tam: 9, can: 9, ty: 9, phe: 9, than: 9 }
        b.kimCangLevel = 54
      },
    })
    await nextTick()
    expect(panel.host.querySelector('[data-testid="body-gains-empty"]')?.textContent?.trim()).toBe('Đã tối đa')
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

    // Exact cost for Ren Than step 1 is 60 Insight + 9 Vo Hoc -> after spend, remaining < step 2 cost!
    // During pour, neither currency row should flash .is-missing!
    const panel = mountComp(BodyMeridiansPanel, {
      progression: makeProgression(),
      v3Contracts: makeContracts({
        realmId: 'postnatal',
        insightCurrent: 60,
        combatExp: 9,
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
    expect(detail.host.querySelector('[data-testid="character-detail-scroll"]')?.textContent).toContain(
      vi.v3.char.detailStats.regenMpTurnPct.label,
    )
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

    // Verify Hon Nguyen Tab 5 gates notification via v3ActionErrorSeq and maps blocked_in_combat to body.errors.blocked_in_combat!
    const coreState = createInitialBodyChaptersV3State()
    coreState.toiCotLevel = 24
    coreState.meridianRanks = { ...coreState.meridianRanks, doc: 4, nham: 4, xung: 4, doi: 4, am_kieu: 4, duong_kieu: 4, am_duy: 4, duong_duy: 4 }
    coreState.cuuChuyenStep = 36
    coreState.organRanks = { tam: 9, can: 9, ty: 9, phe: 9, than: 9 }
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
