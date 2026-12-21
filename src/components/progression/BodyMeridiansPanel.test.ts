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
import {
  createHonNguyenRainState,
  stepHonNguyenRainState,
  type HonNguyenColumnGroup,
} from './honNguyenRainRenderer'
import { createNguKhiSpiralState } from './nguKhiSpiralRenderer'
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

describe('BodyMeridiansPanel 5-Chapter v3.6 (Grand Total + Active Frontier + Clean Figures)', () => {
  it('locks unreached chapter tabs, removes all figure rank badges, and renders grand-total card cleanly', async () => {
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
    expect(btnMeridian.disabled).toBe(true)
    expect(btnCycle.disabled).toBe(true)
    expect(btnCore.disabled).toBe(true)
    expect(btnKimCang.disabled).toBe(true)
    expect(panel.host.querySelector('[data-testid="body-tab-lock-meridian"]')).not.toBeNull()

    // Locked tabs stay blocked on click; right card stays on active frontier without rank/step numbers.
    btnMeridian.click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="body-refinement-figure"]')).not.toBeNull()
    expect(panel.host.querySelector('.body-card-title h2')?.textContent).toBe('Rèn Thân · Luyện Bì')
    expect(panel.host.querySelector('[data-testid="body-progress-pct"]')?.textContent?.trim()).toBe('0%')
    expect(panel.host.querySelector('[data-testid="toicot-tier-pill"]')).toBeNull()
    expect(panel.host.querySelector('[data-testid="body-col-gains"]')).toBeNull()
    expect(panel.host.querySelector('[data-testid="body-resonance-row"]')).toBeNull()
    expect(panel.host.querySelector('[data-testid="body-totals-empty"]')?.textContent?.trim()).toBe('Chưa khai mở')

    const wrapMeridian = panel.host.querySelector('[data-testid="wrap-body-chapter-meridian"]') as HTMLElement
    wrapMeridian.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(useTooltip().content.value?.description).toBe(vi.body.chapterLockClean.meridians_locked_require_toi_cot)
    wrapMeridian.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    expect(useTooltip().content.value).toBeNull()

    // Step 4 updates frontier title cleanly to Luyen Nhuc (17%), reveals active stat groups, and keeps offense hidden at 0.
    panel.state.v3Contracts = makeContracts({ insightCurrent: 5000, combatExp: 5000, toiCotLevel: 4 })
    await nextTick()
    expect(panel.host.querySelector('.body-card-title h2')?.textContent).toBe('Rèn Thân · Luyện Nhục')
    expect(panel.host.querySelector('[data-testid="body-progress-pct"]')?.textContent?.trim()).toBe('17%')
    expect(panel.host.querySelector('[data-testid="body-stat-group-luc_can"]')).not.toBeNull()
    expect(panel.host.querySelector('[data-testid="body-stat-group-vitality"]')).not.toBeNull()
    expect(panel.host.querySelector('[data-testid="body-stat-group-defense"]')).not.toBeNull()
    expect(panel.host.querySelector('[data-testid="body-stat-group-offense"]')).toBeNull()
    expect(panel.host.querySelector('.body-skin-layer')?.getAttribute('data-stage-tier')).toBe('4')
    expect(panel.host.querySelector('.body-glow')).not.toBeNull()

    panel.state.v3Contracts = makeContracts({ insightCurrent: 5000, combatExp: 5000, toiCotLevel: 13 })
    await nextTick()
    expect(panel.host.querySelectorAll('#wuxiaBvessels path[visibility="hidden"]').length).toBeGreaterThan(0)

    ;(panel.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement).click()
    await nextTick()
    expect(emitted.at(-1)).toEqual({ kind: 'body_meridians_v3.advance_chapter', chapter: 'toi_cot' })
    panel.unmount()
  })

  it('merges 4-group Grand Totals across chapters, renders Ch.4 spiral canvas, and keeps card locked to frontier during backward preview', async () => {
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

    // Automatically lands on Ch.4 (active frontier at 15/45 -> 33%), clean title & all 4 stat groups merged!
    await nextTick()
    expect(panel.host.querySelector('[data-testid="body-ngu-khi-figure"]')).not.toBeNull()
    expect(panel.host.querySelector('[data-testid="ngu-khi-lotus-wheel"]')).not.toBeNull()
    expect(panel.host.querySelector('[data-testid="ngu-khi-spiral-canvas"]')).not.toBeNull()
    expect(panel.host.querySelectorAll('.organ-rank-tag')).toHaveLength(0)
    expect(panel.host.querySelectorAll('.organ-glyph')).toHaveLength(0)
    expect(panel.host.querySelectorAll('.organ-vessel-svg')).toHaveLength(0)
    expect(panel.host.querySelectorAll('img.organ-art')).toHaveLength(0)
    for (const id of ORGAN_IDS) {
      const sector = panel.host.querySelector(`[data-testid="body-organ-${id}"]`)
      expect(sector).not.toBeNull()
      expect(sector?.getAttribute('data-organ-rank')).toBe('3')
      expect(sector?.getAttribute('data-lit-tier')).toBe('2')
    }
    expect(panel.host.querySelector('.body-card-title h2')?.textContent).toBe('Ngũ Khí · Tâm')
    expect(panel.host.querySelector('[data-testid="body-progress-pct"]')?.textContent?.trim()).toBe('33%')
    expect(panel.host.querySelector('[data-testid="body-stat-group-luc_can"]')).not.toBeNull()
    expect(panel.host.querySelector('[data-testid="body-stat-group-vitality"]')).not.toBeNull()
    expect(panel.host.querySelector('[data-testid="body-stat-group-offense"]')).not.toBeNull()
    expect(panel.host.querySelector('[data-testid="body-stat-group-defense"]')).not.toBeNull()

    // Can click backward to Ch.2 (no hover tooltip) and Ch.3 (no tier pill) while right card stays anchored on Ch.4.
    const merTab = panel.host.querySelector('[data-testid="btn-body-chapter-meridian"]') as HTMLButtonElement
    merTab.click()
    await nextTick()
    expect(panel.host.querySelectorAll('[data-testid^="body-orb-"]')).toHaveLength(8)
    expect(panel.host.querySelector('[data-testid="meridian-hover-tip"]')).toBeNull()
    expect(panel.host.querySelector('.body-card-title h2')?.textContent).toBe('Ngũ Khí · Tâm')

    const cycleTab = panel.host.querySelector('[data-testid="btn-body-chapter-cycle"]') as HTMLButtonElement
    cycleTab.click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="body-cuu-chuyen-figure"]')).not.toBeNull()
    expect(panel.host.querySelector('[data-testid="cuu-chuyen-tier-pill"]')).toBeNull()
    expect(panel.host.querySelector('.galaxy-core-wrap')?.getAttribute('data-compact')).toBe('false')
    expect(panel.host.querySelectorAll('.zt-inward-mote')).toHaveLength(24)

    // Advance frontier into Ch.5 step 5 (next is step 6 -> Tu Tuong, 9%), test backward preview + Invest snap-back!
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
    ;(panel.host.querySelector('[data-testid="btn-body-chapter-kim_cang"]') as HTMLButtonElement).click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="hon-nguyen-tier-pill"]')).toBeNull()
    expect(panel.host.querySelector('.body-card-title h2')?.textContent).toBe('Hỗn Nguyên · Tứ Tượng')
    expect(panel.host.querySelector('[data-testid="body-progress-pct"]')?.textContent?.trim()).toBe('9%')
    expect(panel.host.querySelector('[data-column-tier="1"]')?.getAttribute('data-column-words')).toBe('Âm Dương')
    expect(panel.host.querySelector('[data-column-tier="3"]')?.getAttribute('data-column-words')).toBe('')

    // Click backward to Ch.1 -> Ch.1 figure shows, card stays on Ch.5 Tu Tuong, clicking Invest jumps back to Ch.5!
    ;(panel.host.querySelector('[data-testid="btn-body-chapter-refinement"]') as HTMLButtonElement).click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="body-refinement-figure"]')).not.toBeNull()
    expect(panel.host.querySelector('.body-card-title h2')?.textContent).toBe('Hỗn Nguyên · Tứ Tượng')
    ;(panel.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement).click()
    await nextTick()
    expect(emitted.at(-1)).toEqual({ kind: 'body_meridians_v3.advance_chapter', chapter: 'kim_cang' })
    expect(panel.host.querySelector('[data-testid="body-kim-cang-figure"]')).not.toBeNull()

    // Maxed out 54/54 -> clean Hon Nguyen Vien Man title, 100%, maxed hint, button disabled.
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
    expect(panel.host.querySelector('.body-card-title h2')?.textContent).toBe(vi.body.allMaxedTitle)
    expect(panel.host.querySelector('[data-testid="body-progress-pct"]')?.textContent?.trim()).toBe('100%')
    expect(panel.host.querySelector('[data-testid="body-all-maxed-hint"]')?.textContent?.trim()).toBe(vi.body.allMaxedHint)
    expect((panel.host.querySelector('[data-testid="btn-body-invest"]') as HTMLButtonElement).disabled).toBe(true)
    panel.unmount()
  })

  it('animates lightweight scalar pour for Tam Dac and Vo Hoc without DOM motes and builds Ch.4 spiral vortexes only for lit organs', async () => {
    const idleSpiral = createNguKhiSpiralState(440, 402, [
      { id: 'tam', xPct: 54, yPct: 37, rank: 0 },
      { id: 'can', xPct: 44, yPct: 48, rank: 0 },
    ])
    expect(idleSpiral.motes).toHaveLength(0)
    expect(idleSpiral.stars).toHaveLength(0)

    const litSpiral = createNguKhiSpiralState(440, 402, [
      { id: 'tam', xPct: 52.2, yPct: 42.8, rank: 5 },
      { id: 'can', xPct: 43.6, yPct: 52.4, rank: 0 },
    ])
    expect(litSpiral.auras).toHaveLength(1)
    expect(litSpiral.auras[0]?.organId).toBe('tam')
    expect(litSpiral.motes.length).toBeGreaterThanOrEqual(24)
    expect(litSpiral.stars.length).toBeGreaterThanOrEqual(4)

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

  it('spawns only zenith at step 0 and strictly randomizes unlocked-only words across respawns', () => {
    const zenithOnlyGroups: readonly HonNguyenColumnGroup[] = [
      { tier: 1, id: 'luong_nghi', active: false, words: [], isZenithPillar: false },
      { tier: 2, id: 'tam_tai', active: false, words: [], isZenithPillar: false },
      { tier: 3, id: 'tu_tuong', active: false, words: [], isZenithPillar: false },
      { tier: 10, id: 'hon_nguyen', active: true, words: ['Hỗn', 'Nguyên'], isZenithPillar: true },
    ]
    const zeroState = createHonNguyenRainState(740, 480, zenithOnlyGroups, 0, 54)
    expect(zeroState.columns).toHaveLength(1)
    expect(zeroState.columns[0]?.isZenith).toBe(true)
    expect(zeroState.columns[0]?.words.every((w) => w === 'Hỗn' || w === 'Nguyên')).toBe(true)

    const partialGroups: readonly HonNguyenColumnGroup[] = [
      { tier: 1, id: 'luong_nghi', active: true, words: ['Âm', 'Dương'], isZenithPillar: false },
      { tier: 2, id: 'tam_tai', active: true, words: ['Thiên', 'Địa', 'Nhân'], isZenithPillar: false },
      { tier: 3, id: 'tu_tuong', active: false, words: [], isZenithPillar: false },
      { tier: 10, id: 'hon_nguyen', active: true, words: ['Hỗn', 'Nguyên'], isZenithPillar: true },
    ]
    const partialState = createHonNguyenRainState(740, 480, partialGroups, 5, 54)
    const allowedTierWords = new Set(['Âm', 'Dương', 'Thiên', 'Địa', 'Nhân'])
    const assertColumnsStrict = () => {
      for (const col of partialState.columns) {
        if (col.isZenith) {
          expect(col.words.every((w) => w === 'Hỗn' || w === 'Nguyên')).toBe(true)
        } else {
          expect(col.words.length).toBeGreaterThanOrEqual(6)
          expect(col.words.every((w) => allowedTierWords.has(w))).toBe(true)
        }
      }
    }
    assertColumnsStrict()
    for (let f = 0; f < 150; f++) {
      stepHonNguyenRainState(partialState, 0.05)
    }
    assertColumnsStrict()
  })
})
