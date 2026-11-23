// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import {
  MAX_BOTTLENECK_RECOMMENDATIONS,
  type BottleneckRecommendation,
} from '@/core/cultivation/ProgressionBottleneckAdvisor'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import {
  CombatDefeatTelemetry,
  type DefeatRecommendationDrawer,
} from '@/core/world-combat/CombatDefeatTelemetry'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import CombatDefeatReportCard from './CombatDefeatReportCard.vue'
import ProgressionBottleneckCard from './ProgressionBottleneckCard.vue'
import RelayTravelModal from './RelayTravelModal.vue'
import { createWorldViewportControllers } from './createWorldViewportControllers'

function mountReactive(component: Component, propsObj: Record<string, unknown>) {
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  const host = document.createElement('div')
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, state) }).use(i18n)
  app.mount(host)
  return { host, state, unmount: () => app.unmount() }
}

describe('M9 UX UI: Guiding Wind Relay, Bottleneck Advisor (<=2), and Combat Defeat Telemetry Card', () => {
  it('triggers Guiding Wind target via RelayTravelModal btn-guide-zone-* with zero player auto-walk and zero missing keys', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()

    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore()
    const initialSnap = coordinator.getSnapshot()

    const setWindSpy = vi.fn()
    const dispatchSpy = vi.fn()
    const controllers = createWorldViewportControllers({
      hudStore,
      getCoordinator: () => coordinator,
      getPhaserHost: () =>
        ({
          setGuidingWindTarget: setWindSpy,
        }) as never,
      isDisposed: () => false,
      dispatchWorldCommand: dispatchSpy,
    })

    const guidedEvents: string[] = []
    const relayModal = mountReactive(RelayTravelModal, {
      travelZones: coordinator.listResolvedTravelZones(),
      unlockedRelayIds: initialSnap ? coordinator.getDetachedSlices().world.unlockedRelayStationIds : [],
      currentZoneId: initialSnap.zoneId,
      guidedZoneId: hudStore.guidedZoneId,
      satKhi: 0,
      redNameRelayExempt: false,
      onGuide: (zoneId: string) => {
        guidedEvents.push(zoneId)
        controllers.selectGuidingTarget(zoneId)
        relayModal.state.guidedZoneId = hudStore.guidedZoneId
      },
    })

    const guideBtn = relayModal.host.querySelector(
      '[data-testid="btn-guide-zone-sect_ngu_doc"]',
    ) as HTMLButtonElement
    expect(guideBtn).not.toBeNull()
    guideBtn.click()
    await nextTick()

    expect(guidedEvents).toEqual(['sect_ngu_doc'])
    expect(hudStore.guidedZoneId).toBe('sect_ngu_doc')
    expect(hudStore.guidingRoute?.steps.length).toBeGreaterThan(1)
    expect(setWindSpy).toHaveBeenCalledWith(hudStore.guidingRoute?.nextPortalPoint)
    // Strictly zero player auto-walk / movement dispatch on guidance.
    expect(dispatchSpy).not.toHaveBeenCalled()
    expect(coordinator.getSnapshot().player.x).toBe(initialSnap.player.x)
    expect(coordinator.getSnapshot().player.y).toBe(initialSnap.player.y)

    controllers.selectGuidingTarget(null)
    expect(hudStore.guidedZoneId).toBeNull()
    expect(setWindSpy).toHaveBeenLastCalledWith(null)
    relayModal.unmount()

    const intlifyWarns = warnSpy.mock.calls.filter((args) =>
      String(args[0] ?? '').includes('[intlify]'),
    )
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })

  it('caps ProgressionBottleneckCard to <= 2 pills, avoids single Combat Power numbers, and opens target drawer', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()

    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore()
    const realRecs = coordinator.getProgressionBottlenecks()
    expect(realRecs.length).toBeLessThanOrEqual(MAX_BOTTLENECK_RECOMMENDATIONS)
    expect(realRecs.length).toBeGreaterThan(0)

    const threeRecs: BottleneckRecommendation[] = [
      ...realRecs,
      {
        id: 'bn_claim_pool_near_cap',
        reason: 'claim_pool_near_cap',
        priority: 85,
        targetDrawer: 'dungeon_bestiary',
        titleKey: 'advisor.bottleneck.claimPoolNearCap.title',
        descriptionKey: 'advisor.bottleneck.claimPoolNearCap.desc',
        metricCurrent: 95,
        metricTarget: 85,
      },
      {
        id: 'bn_unspent_insight',
        reason: 'unspent_insight',
        priority: 72,
        targetDrawer: 'heart_methods',
        titleKey: 'advisor.bottleneck.unspentInsight.title',
        descriptionKey: 'advisor.bottleneck.unspentInsight.desc',
        metricCurrent: 80,
        metricTarget: 50,
      },
    ]

    const openedDrawers: string[] = []
    const controllers = createWorldViewportControllers({
      hudStore,
      getCoordinator: () => coordinator,
      getPhaserHost: () => null,
      isDisposed: () => false,
      dispatchWorldCommand: () => {},
    })

    const advisorCard = mountReactive(ProgressionBottleneckCard, {
      recommendations: threeRecs,
      onOpenDrawer: (drawer: string) => {
        openedDrawers.push(drawer)
        controllers.openDrawerExclusiveOrToggle(drawer as 'equipment')
      },
    })

    const pills = advisorCard.host.querySelectorAll('[data-testid^="btn-bottleneck-"]')
    expect(pills.length).toBeLessThanOrEqual(2)
    expect(pills.length).toBe(2)
    const advisorText = advisorCard.host.textContent ?? ''
    expect(advisorText).not.toMatch(/Lực Chiến|Combat Power/i)
    // Verify title template placeholders are interpolated (no empty (%) or (/)).
    expect(advisorText).not.toMatch(/\(\s*[%\/]\s*\)/)
    expect(advisorText).toContain('0/7')

    ;(pills[0] as HTMLButtonElement).click()
    await nextTick()
    expect(openedDrawers[0]).toBe(threeRecs[0]!.targetDrawer)
    expect(hudStore.activeM2Drawer).toBe(threeRecs[0]!.targetDrawer)
    advisorCard.unmount()

    // Also verify claimPoolNearCap title interpolates percentage cleanly without empty (%).
    const capCard = mountReactive(ProgressionBottleneckCard, {
      recommendations: [threeRecs[2]!],
    })
    expect(capCard.host.textContent).toContain('95%')
    expect(capCard.host.textContent).not.toContain('(%)')
    capCard.unmount()

    const intlifyWarns = warnSpy.mock.calls.filter((args) =>
      String(args[0] ?? '').includes('[intlify]'),
    )
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })

  it('renders normalized [0..100] CombatDefeatReportCard scores, localized enemy/tier source, modern drawers, and clean dismiss', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const telemetry = new CombatDefeatTelemetry()
    telemetry.recordDamageTaken({
      sourceId: 'boss_wild_truc_lam',
      sourceSkillId: 'boss_tam_ma_tong_su:boss',
      damageTaken: 160,
      isTelegraph: true,
      dodged: false,
      timestampMs: 1000,
    })
    telemetry.recordDamageTaken({
      sourceId: 'mob_bandit_1',
      sourceSkillId: 'son_tac_bc003:elite',
      damageTaken: 40,
      isTelegraph: true,
      dodged: false,
      timestampMs: 1050,
    })
    telemetry.recordOutOfManaCastFailure({
      skillId: 'sword_qi',
      slotId: 'special',
      requiredMp: 30,
      currentMp: 5,
      timestampMs: 1100,
    })
    const report = telemetry.buildDefeatReport({
      zoneId: 'road_hiem_dia_tay_nam',
      playerMaxHp: 200,
      defeatedAtMs: 1500,
    })

    const jumped: DefeatRecommendationDrawer[] = []
    let dismissed = false
    const defeatCard = mountReactive(CombatDefeatReportCard, {
      report,
      onOpenDrawer: (drawer: DefeatRecommendationDrawer) => jumped.push(drawer),
      onDismiss: () => {
        dismissed = true
      },
    })

    const cardText = defeatCard.host.textContent ?? ''
    expect(defeatCard.host.querySelector('[data-testid="combat-defeat-telemetry-card"]')).not.toBeNull()
    expect(cardText).toContain(viLocale.world.roadHiemDia)
    expect(cardText).toContain(viLocale.enemies.boss_tam_ma_tong_su.eliteName)
    expect(cardText).toContain(viLocale.ux.defeatReport.tiers.boss)
    expect(cardText).toContain(viLocale.enemies.son_tac_bc003.eliteName)
    expect(cardText).toContain(viLocale.ux.defeatReport.tiers.elite)
    expect(cardText).not.toContain('boss_tam_ma_tong_su:boss')
    expect(cardText).not.toContain('son_tac_bc003:elite')
    for (const cat of ['telegraph_avoidance', 'qi_management', 'defensive_gear', 'crowd_control']) {
      const row = defeatCard.host.querySelector(`[data-testid="defeat-score-${cat}"]`)
      expect(row?.textContent).toContain(`${report.scores[cat as keyof typeof report.scores]}/100`)
    }
    expect(defeatCard.host.textContent).not.toContain('equipment_hall')

    ;(
      defeatCard.host.querySelector(
        `[data-testid="btn-defeat-open-${report.recommendedDrawer}"]`,
      ) as HTMLButtonElement
    ).click()
    await nextTick()
    expect(jumped).toEqual([report.recommendedDrawer])

    ;(defeatCard.host.querySelector('[data-testid="btn-dismiss-defeat-report"]') as HTMLButtonElement).click()
    await nextTick()
    expect(dismissed).toBe(true)
    defeatCard.unmount()

    const intlifyWarns = warnSpy.mock.calls.filter((args) =>
      String(args[0] ?? '').includes('[intlify]'),
    )
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })
})
