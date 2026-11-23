// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { M5ActionCommand } from '@/core/orchestration/SessionM5Actions'
import { PROFESSION_RECIPES } from '@/data/professions/wuXingProfessionCatalog'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import JiangHuChroniclePanel from '@/components/jianghu/JiangHuChroniclePanel.vue'
import ConsignmentMarketTab from '@/components/profession/ConsignmentMarketTab.vue'
import ProfessionActiveJobsBox from '@/components/profession/ProfessionActiveJobsBox.vue'
import ProfessionCraftTab from '@/components/profession/ProfessionCraftTab.vue'
import WorldHudHeader from './WorldHudHeader.vue'
import { createWorldM5Controller } from './useWorldM5Controller'

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
}

function mountReactiveComp(component: Component, propsObj: Record<string, unknown>) {
  const host = document.createElement('div')
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, state) }).use(createTestI18n())
  app.mount(host)
  return { host, state, unmount: () => app.unmount() }
}

describe('M5 JiangHu Chronicle UI, Titles, Gacha Swap, Wave 2 HUD & M4 UI Polish', () => {
  it('completes quests, branching side quest, random encounter, achievements, titles, and full model swap with 0 missing i18n keys', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()

    const wallMs = 1_700_000_000_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
      random: () => 0.5,
    })
    coordinator.bootOrRestore()

    // Grant 2 relays unlocked + 20 silver/silk via natural achievement path for deterministic testing.
    const seeded = coordinator.getDetachedSlices()
    seeded.world.unlockedRelayStationIds = ['relay_thanh_phong_nam_mon', 'relay_town_gia_hung']
    const saved = { ...coordinator.saveNow(), slices: seeded }
    let env: unknown = saved
    const liveCoord = new SessionCoordinator({
      timeAuthority: coordinator.timeAuthority,
      random: () => 0.5,
      storage: { loadRaw: () => env, saveRaw: (e) => (env = e) },
    })
    liveCoord.bootOrRestore()

    const m5Controller = createWorldM5Controller({
      hudStore,
      getCoordinator: () => liveCoord,
      onAfterMutation: () => {},
    })
    m5Controller.openOrToggleDrawer()
    expect(hudStore.activeM2Drawer).toBe('jianghu_chronicle')
    expect(hudStore.m5Snapshot).not.toBeNull()

    const mounted = mountReactiveComp(JiangHuChroniclePanel, {
      m5Snapshot: hudStore.m5Snapshot,
      currentZoneId: 'zone_starter_courtyard',
      playerRealmId: 'postnatal',
      playerSectId: null,
      marketSlotBonus: 0,
      nowMs: wallMs,
      statusKey: hudStore.m5StatusKey,
      onAction: (cmd: M5ActionCommand) => {
        m5Controller.handleM5Action(cmd)
        mounted.state.m5Snapshot = hudStore.m5Snapshot
        mounted.state.statusKey = hudStore.m5StatusKey
      },
    })

    // Quest tab checks: 0 complete-gear roll badge, WQ-01 accept/claim, branching UQ-01, encounter trigger/claim.
    expect(mounted.host.querySelector('[data-testid="badge-zero-equipment-rolls"]')).not.toBeNull()
    ;(mounted.host.querySelector('[data-testid="btn-quest-accept-WQ-01"]') as HTMLButtonElement).click()
    await nextTick()
    ;(mounted.host.querySelector('[data-testid="btn-quest-claim-WQ-01"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m5Snapshot?.wuxiaContent.unlockedTitleIds).toContain('title_tan_thu_giang_ho')

    ;(mounted.host.querySelector('[data-testid="btn-quest-branch-UQ-01-duel_honor"]') as HTMLButtonElement).click()
    ;(mounted.host.querySelector('[data-testid="btn-quest-accept-UQ-01"]') as HTMLButtonElement).click()
    await nextTick()
    ;(mounted.host.querySelector('[data-testid="btn-quest-claim-UQ-01"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m5Snapshot?.wuxiaContent.unlockedTitleIds).toContain('title_doc_hanh_hiep')

    ;(mounted.host.querySelector('[data-testid="btn-trigger-encounter"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="active-encounter-box"]')).not.toBeNull()
    ;(mounted.host.querySelector('[data-testid="btn-encounter-claim"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m5Snapshot?.wuxiaContent.randomEncounters.commonClaimedToday).toBe(1)

    // Achievements & Titles tab: claim relay pioneer (+20 silk), check slot badge, equip title onto HUD header.
    ;(mounted.host.querySelector('[data-testid="m5-tab-achievements"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="badge-consignment-slot-bonus"]')?.textContent).toContain('10')
    ;(mounted.host.querySelector('[data-testid="btn-achievement-claim-ach_relay_pioneer"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m5Snapshot?.wuxiaContent.cosmeticGacha.cosmeticSilk).toBe(20)

    ;(mounted.host.querySelector('[data-testid="btn-equip-title-title_tan_thu_giang_ho"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m5Snapshot?.wuxiaContent.equippedTitleId).toBe('title_tan_thu_giang_ho')

    // Wardrobe tab: 0 P2W badge, pull x1, exchange 20 silk for female starter outfit & live full model swap.
    ;(mounted.host.querySelector('[data-testid="m5-tab-wardrobe"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="badge-zero-p2w"]')).not.toBeNull()
    const tokensBefore = hudStore.m5Snapshot?.wuxiaContent.cosmeticGacha.outfitTokens ?? 0
    ;(mounted.host.querySelector('[data-testid="btn-gacha-pull-1"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m5Snapshot?.wuxiaContent.cosmeticGacha.outfitTokens).toBe(tokensBefore - 1)
    expect(mounted.host.querySelector('[data-testid="gacha-recent-pulls"]')).not.toBeNull()

    const exchangeNuBtn = mounted.host.querySelector(
      '[data-testid="btn-exchange-silk-outfit_vo_mon_nu_default"]',
    ) as HTMLButtonElement | null
    if (exchangeNuBtn) {
      exchangeNuBtn.click()
      await nextTick()
    }
    ;(mounted.host.querySelector('[data-testid="btn-equip-outfit-outfit_vo_mon_nu_default"]') as HTMLButtonElement).click()
    await nextTick()
    expect(liveCoord.getSnapshot().player.spritePackId).toBe('vo_mon_nu_dd001')

    ;(mounted.host.querySelector('[data-testid="btn-equip-outfit-outfit_vo_mon_nam_default"]') as HTMLButtonElement).click()
    await nextTick()
    expect(liveCoord.getSnapshot().player.spritePackId).toBe('vo_mon_nam_ba026')
    mounted.unmount()

    // HUD Header: equipped title pill + Wave 2 zones + Vo Dang Sect label.
    const header = mountReactiveComp(WorldHudHeader, {
      activeRealmId: 'innate',
      activeSectId: 'vo_dang',
      currentZoneId: 'town_lac_duong',
      equippedTitleId: hudStore.m5Snapshot?.wuxiaContent.equippedTitleId,
      simTickCount: 42,
      simElapsedSeconds: 2.5,
      phaserReady: true,
    })
    expect(header.host.querySelector('[data-testid="hud-player-title"]')?.textContent?.trim()).toBe(
      viLocale.titles.title_tan_thu_giang_ho.name,
    )
    expect(header.host.querySelector('[data-testid="hud-sect"]')?.textContent?.trim()).toBe(
      viLocale.sects.vo_dang.name,
    )
    expect(header.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(
      viLocale.world.lacDuongTown,
    )
    header.state.currentZoneId = 'road_so_cap_giang_nam'
    await nextTick()
    expect(header.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(
      viLocale.world.roadSoCap,
    )
    header.state.currentZoneId = 'sect_vo_dang'
    await nextTick()
    expect(header.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(
      viLocale.world.voDangSect,
    )
    header.unmount()

    const intlifyWarns = warnSpy.mock.calls.filter((args) =>
      String(args[0] ?? '').includes('[intlify]'),
    )
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })

  it('verifies M4 UI polish fixes: non-blank gem assist select, active job spacing, localized seed sellers', () => {
    const coord = new SessionCoordinator()
    coord.bootOrRestore()
    coord.performM4Action({ kind: 'market_seed_offers' })
    const m4Snap = coord.getM4Snapshot()
    const slices = coord.getDetachedSlices()

    const craftHost = mountReactiveComp(ProfessionCraftTab, {
      m4Snapshot: m4Snap,
      equipment: slices.equipment,
      m4NowMs: coord.timeAuthority.now(),
    })
    const gemSelect = craftHost.host.querySelector('[data-testid^="select-assist-gem-"]') as HTMLSelectElement | null
    expect(gemSelect).not.toBeNull()
    expect(gemSelect?.value).toBe('')
    expect(gemSelect?.selectedOptions[0]?.textContent?.trim().length).toBeGreaterThan(0)
    craftHost.unmount()

    const jobEconomy = structuredClone(m4Snap.professionEconomy)
    const firstRecipe = PROFESSION_RECIPES[0]!
    jobEconomy.activeJobs.push({
      jobId: 'job_test_1',
      recipeId: firstRecipe.recipeId,
      professionElement: firstRecipe.element,
      quantity: 2,
      startedAtMs: 0,
      durationMs: 10_000,
      completesAtMs: 10_000,
      status: 'in_progress',
    })
    const jobsHost = mountReactiveComp(ProfessionActiveJobsBox, {
      economy: jobEconomy,
      m4NowMs: 2_000,
    })
    expect(jobsHost.host.textContent).toContain('x2')
    expect(jobsHost.host.textContent).toContain('|')
    jobsHost.unmount()

    const marketHost = mountReactiveComp(ConsignmentMarketTab, {
      m4Snapshot: m4Snap,
      equipment: slices.equipment,
      m4NowMs: coord.timeAuthority.now(),
    })
    expect(marketHost.host.textContent).toContain(viLocale.market.seedSellers.npc_seed_merchant_kim)
    expect(marketHost.host.textContent).not.toContain('npc_seed_merchant_kim')
    marketHost.unmount()
  })
})
