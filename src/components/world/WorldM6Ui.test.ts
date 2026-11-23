// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { M6ActionCommand } from '@/core/orchestration/SessionM6Actions'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import DungeonBestiaryPanel from '@/components/dungeon/DungeonBestiaryPanel.vue'
import SectPanel from '@/components/sect/SectPanel.vue'
import WorldHudHeader from './WorldHudHeader.vue'
import { createWorldM6Controller } from './useWorldM6Controller'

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

describe('M6 DungeonBestiaryPanel UI, Beggar Intel, Wave 3 Zones & 5/5 Sect Localization', () => {
  it('runs 0-Stamina dungeon entry/clear, 2x reward claim, 0-Stamina dismiss, assassin & world boss offers, and Beggar Intel with 0 missing keys', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()

    const wallMs = 1_700_000_000_000
    let savedEnvelope: unknown = null
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
      storage: { loadRaw: () => savedEnvelope, saveRaw: (env) => (savedEnvelope = env) },
    })
    coordinator.bootOrRestore()

    const m6Controller = createWorldM6Controller({
      hudStore,
      getCoordinator: () => coordinator,
      onAfterMutation: () => {},
    })
    m6Controller.openDungeonDrawer()
    expect(hudStore.activeM2Drawer).toBe('dungeon_bestiary')
    expect(hudStore.m6Snapshot).not.toBeNull()

    const panel = mountReactiveComp(DungeonBestiaryPanel, {
      m6Snapshot: hudStore.m6Snapshot,
      playerRealmId: 'postnatal',
      nowMs: wallMs,
      statusKey: hudStore.m6StatusKey,
      onAction: (cmd: M6ActionCommand) => {
        m6Controller.handleM6Action(cmd)
        panel.state.m6Snapshot = hudStore.m6Snapshot
        panel.state.statusKey = hudStore.m6StatusKey
      },
    })

    // Zero complete-gear badge visible; enter & complete dungeon deduct 0 Stamina.
    expect(panel.host.querySelector('[data-testid="badge-m6-zero-equipment"]')).not.toBeNull()
    const staminaStart = hudStore.m6Snapshot!.staminaCurrent
    const bagBefore = coordinator.getDetachedSlices().equipment?.bag.length ?? 0

    ;(panel.host.querySelector('[data-testid="btn-dungeon-enter-dungeon_tang_kinh_cac"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m6Snapshot?.staminaCurrent).toBe(staminaStart)

    ;(panel.host.querySelector('[data-testid="btn-dungeon-complete-dungeon_tang_kinh_cac"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m6Snapshot?.staminaCurrent).toBe(staminaStart)
    expect(hudStore.m6Snapshot?.dungeonReward.pendingOffers.length).toBe(1)

    // Complete a second dungeon so we can test 2x claim AND 0-Stamina dismiss cleanly.
    ;(panel.host.querySelector('[data-testid="btn-dungeon-complete-dungeon_huyet_tri_luyen_cot"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m6Snapshot?.dungeonReward.pendingOffers.length).toBe(2)

    const offer1 = hudStore.m6Snapshot!.dungeonReward.pendingOffers[0]!
    const offer2 = hudStore.m6Snapshot!.dungeonReward.pendingOffers[1]!

    // Switch to Bestiary tab -> assassin contract accept/complete + Golden World Boss challenge.
    ;(panel.host.querySelector('[data-testid="m6-tab-bestiary"]') as HTMLButtonElement).click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="beggar-intel-callout"]')).toBeNull()

    ;(panel.host.querySelector('[data-testid="btn-accept-assassin"]') as HTMLButtonElement).click()
    await nextTick()
    ;(panel.host.querySelector('[data-testid="btn-complete-assassin"]') as HTMLButtonElement).click()
    await nextTick()
    ;(panel.host.querySelector('[data-testid="btn-challenge-world-boss-boss_gold_metal"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m6Snapshot?.dungeonReward.weeklyWorldBossDamage).toBe(1500)

    // Switch to Offers tab -> claim offer1 at 2x (deducts exact 2 * 40 = 80 Stamina, 0 completed gear added).
    ;(panel.host.querySelector('[data-testid="m6-tab-offers"]') as HTMLButtonElement).click()
    await nextTick()
    const silverBefore = coordinator.getDetachedSlices().equipment?.silver ?? 0
    ;(panel.host.querySelector(`[data-testid="btn-claim-offer-${offer1.offerId}-2"]`) as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m6Snapshot?.staminaCurrent).toBe(staminaStart - offer1.baseStaminaCost * 2)
    expect(coordinator.getDetachedSlices().equipment?.silver).toBe(silverBefore + offer1.rewards.silver * 2)
    expect(coordinator.getDetachedSlices().equipment?.bag.length).toBe(bagBefore)

    // Dismiss offer2 at 0 Stamina cost.
    const staminaAfterClaim = hudStore.m6Snapshot!.staminaCurrent
    ;(panel.host.querySelector(`[data-testid="btn-dismiss-offer-${offer2.offerId}"]`) as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m6Snapshot?.staminaCurrent).toBe(staminaAfterClaim)

    // Enrolling in Beggar Sect unlocks Beggar Intel Feed in BestiaryBossTab.
    coordinator.advanceSectTrial('cai_bang', 3, 'tinh_y')
    expect(coordinator.enrollSect('cai_bang', 'tinh_y', 'caibang_hang_long_thap_bat').ok).toBe(true)
    m6Controller.syncM6Projection()
    panel.state.m6Snapshot = hudStore.m6Snapshot
    ;(panel.host.querySelector('[data-testid="m6-tab-bestiary"]') as HTMLButtonElement).click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="beggar-intel-callout"]')).not.toBeNull()
    panel.unmount()

    // Wave 3 WorldHudHeader labels render cleanly in Vietnamese.
    const header = mountReactiveComp(WorldHudHeader, {
      activeRealmId: 'grandmaster',
      activeSectId: 'cai_bang',
      currentZoneId: 'sect_cai_bang',
      simTickCount: 10,
      simElapsedSeconds: 1.5,
      phaserReady: true,
    })
    expect(header.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(viLocale.world.caiBangSect)
    expect(header.host.querySelector('[data-testid="hud-sect"]')?.textContent?.trim()).toBe(viLocale.sects.cai_bang.name)

    header.state.currentZoneId = 'sect_dao_hoa_dao'
    header.state.activeSectId = 'dao_hoa_dao'
    await nextTick()
    expect(header.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(viLocale.world.daoHoaSect)
    expect(header.host.querySelector('[data-testid="hud-sect"]')?.textContent?.trim()).toBe(viLocale.sects.dao_hoa_dao.name)

    header.state.currentZoneId = 'sect_ngu_doc'
    header.state.activeSectId = 'ngu_doc'
    await nextTick()
    expect(header.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(viLocale.world.nguDocSect)
    expect(header.host.querySelector('[data-testid="hud-sect"]')?.textContent?.trim()).toBe(viLocale.sects.ngu_doc.name)
    header.unmount()

    const intlifyWarns = warnSpy.mock.calls.filter((args) =>
      String(args[0] ?? '').includes('[intlify]'),
    )
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })

  it('renders SectPanel across all 5 Wu Xing Sects cleanly with zero missing i18n keys', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const sectIds = ['thieu_lam', 'vo_dang', 'ngu_doc', 'dao_hoa_dao', 'cai_bang'] as const

    // Sectless card lists all 5 sects cleanly.
    const cLess = new SessionCoordinator()
    cLess.bootOrRestore()
    const lessPanel = mountReactiveComp(SectPanel, {
      sectSnapshot: cLess.getSectStateSnapshot(),
      progression: cLess.getDetachedSlices().progression,
      onAction: () => {},
    })
    for (const sectId of sectIds) {
      expect(lessPanel.host.querySelector(`[data-testid="sect-card-${sectId}"]`)).not.toBeNull()
    }
    lessPanel.unmount()

    // Active Sect view renders cleanly for each of the 5 sects.
    for (const sectId of sectIds) {
      const coord = new SessionCoordinator()
      coord.bootOrRestore()
      coord.advanceSectTrial(sectId, 3)
      expect(coord.enrollSect(sectId).ok).toBe(true)
      const activePanel = mountReactiveComp(SectPanel, {
        sectSnapshot: coord.getSectStateSnapshot(),
        progression: coord.getDetachedSlices().progression,
        onAction: () => {},
      })
      expect(activePanel.host.querySelector('[data-testid="sect-active-view"]')).not.toBeNull()
      activePanel.unmount()
    }

    const intlifyWarns = warnSpy.mock.calls.filter((args) =>
      String(args[0] ?? '').includes('[intlify]'),
    )
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })
})
