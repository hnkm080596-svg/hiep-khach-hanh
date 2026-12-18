// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { DU_TIEN_DAO_ZONE_ID } from '@/core/homestead/DuTienDaoIslandCatalog'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import {
  evaluateServerWideEncounterSchedule,
  SERVER_ENCOUNTER_BASE_SLOT_MS,
} from '@/core/quest/ServerWideEncounterScheduler'
import { UNIT_STATS_MODULE_ID } from '@/core/stats/UnitStatsModule'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import { useWorldHudStore } from '@/stores/worldHudStore'
import KyNgoAmbientToast from './KyNgoAmbientToast.vue'
import DuTienDaoIslandHudHost from './DuTienDaoIslandHudHost.vue'
import IslandStationModal from './IslandStationModal.vue'
import RelayTravelModal from './RelayTravelModal.vue'
import WorldLShapeDock from './WorldLShapeDock.vue'
import WorldResourcePoolPopover from './WorldResourcePoolPopover.vue'
import { buildQuestRewardSlots } from '@/ui/wuxiaRewardSlots'
import { createWorldViewportControllers } from './createWorldViewportControllers'

function mountReactiveComp(component: Component, propsObj: Record<string, unknown>) {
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

describe('Du Tien Dao Quick-Walk Bar, Separated Station Modals, Stat-At-Cap & Server Encounter Pill', () => {
  it('replaces global [H] drawer with quick-walk bar, separated Cam/Ky stations, stat_at_cap pre-check, and boat map', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()

    let wallMs = 1_700_000_000_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
      random: () => 0.5,
    })
    coordinator.startNewCharacter({
      characterName: 'Hiệp Khách',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })

    const setWindSpy = vi.fn()
    const dispatchedCmds: unknown[] = []
    const controllers = createWorldViewportControllers({
      hudStore,
      getCoordinator: () => coordinator,
      getPhaserHost: () => ({ setGuidingWindTarget: setWindSpy }) as never,
      isDisposed: () => false,
      dispatchWorldCommand: (cmd) => {
        dispatchedCmds.push(cmd)
        coordinator.dispatchCommand(cmd)
      },
    })
    controllers.syncAllProjections()

    // Global L-Dock no longer contains [H] Du Tien Dao or remote Thuong Hoi merchant buttons, and shows Muc Luc [Tab].
    const toolbar = mountReactiveComp(WorldLShapeDock, {
      collapsed: false,
      activeDrawer: hudStore.activeM2Drawer,
      onToggleCollapse: () => {},
      onToggleDrawer: () => {},
    })
    expect(toolbar.host.querySelector('[data-testid="btn-drawer-du_tien_dao"]')).toBeNull()
    expect(toolbar.host.querySelector('[data-testid="btn-drawer-merchant"]')).toBeNull()
    expect(toolbar.host.querySelector('[data-testid="dock-master-label"]')?.textContent).toContain('Mục Lục [Tab]')
    toolbar.unmount()

    // Du Tien Dao uses proximity [E] only (zero quick-walk bar buttons), while walkToAndInteractSpot still opens stations cleanly.
    const hostNoQuick = mountReactiveComp(DuTienDaoIslandHudHost, {
      currentZoneId: DU_TIEN_DAO_ZONE_ID,
      activeDrawer: null,
      activeStationSpotId: null,
      activeActivity: null,
      statusKey: null,
    })
    expect(hostNoQuick.host.querySelector('[data-testid^="btn-quick-walk-"]')).toBeNull()
    hostNoQuick.unmount()

    controllers.homestead.walkToAndInteractSpot('art_cam_nghe')
    await nextTick()
    expect(dispatchedCmds.some((c) => (c as { kind?: string }).kind === 'move_to')).toBe(true)
    for (let i = 0; i < 120 && !hudStore.activeIslandStationSpotId; i += 1) {
      wallMs += 50
      coordinator.stepFrame(50)
      controllers.syncDrawersOnTick(false, false, false)
    }
    expect(hudStore.activeIslandStationSpotId).toBe('art_cam_nghe')

    const stationModal = mountReactiveComp(IslandStationModal, {
      spotId: hudStore.activeIslandStationSpotId,
      v3Contracts: hudStore.v3Contracts,
      equipment: hudStore.equipment,
      nowMs: wallMs,
      statusKey: hudStore.homesteadStatusKey,
      onClose: () => hudStore.setActiveIslandStationSpotId(null),
      onAction: (action: Parameters<typeof controllers.homestead.handleHomesteadAction>[0]) => {
        controllers.homestead.handleHomesteadAction(action)
        stationModal.state.v3Contracts = hudStore.v3Contracts
        stationModal.state.statusKey = hudStore.homesteadStatusKey
      },
    })
    expect(stationModal.host.querySelector('[data-testid="btn-play-zither-thanh-tam"]')).toBeNull()
    expect(stationModal.host.querySelector('[data-testid="btn-open-cam-dai-minigame"]')).not.toBeNull()
    expect(stationModal.host.querySelector('[data-testid="btn-solve-chess-tran-lung"]')).toBeNull()
    expect(stationModal.host.querySelector('[data-testid="btn-station-start-activity"]')).toBeNull()
    controllers.homestead.handleHomesteadAction({
      kind: 'play_music',
      songBuffId: 'thanh_tam_pho_thien_khuc',
      moodRecovery: 18,
      expGain: 75,
      trackId: 'bgm001',
    })
    stationModal.state.v3Contracts = hudStore.v3Contracts
    await nextTick()
    expect(stationModal.host.querySelector('[data-testid="cam-khuc-selector"]')).not.toBeNull()
    const masteries = hudStore.v3Contracts?.unitStats.layer0Summary?.layer0WeaponMasteries as Record<string, number> | undefined
    expect(masteries?.amluat ?? 0).toBeGreaterThanOrEqual(1)
    stationModal.unmount()

    // Click 'art_cong_tuong' -> walks and opens 'cong_tuong_forge' drawer directly.
    controllers.homestead.walkToAndInteractSpot('art_cong_tuong')
    for (let i = 0; i < 300 && hudStore.activeM2Drawer !== 'cong_tuong_forge'; i += 1) {
      wallMs += 50
      coordinator.stepFrame(50)
      controllers.syncDrawersOnTick(false, false, false)
    }
    expect(hudStore.activeM2Drawer).toBe('cong_tuong_forge')
    hudStore.setActiveM2Drawer(null)

    // Pre-walk stat_at_cap guard: capped khinh_cong at global 300 shows 'stat_at_cap' without walking or spending Spirit!
    coordinator.dispatchKernelCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'train_layer0_stat', payload: { statKey: 'shenFa', delta: 300 } })
    const cmdCountBefore = dispatchedCmds.length
    const capRes = controllers.homestead.walkToAndInteractSpot('drill_khinh_cong')
    expect(capRes).toEqual({ ok: false, reason: 'stat_at_cap' })
    expect(hudStore.homesteadStatusKey).toBe('homestead.errors.stat_at_cap')
    expect(dispatchedCmds.length).toBe(cmdCountBefore)

    // Boat dock action opens Boat Destination Map & teleports to town_gia_hung cleanly at 0 Silver boat fee.
    const boatFundedEnv = coordinator.saveNow()
    ;(boatFundedEnv.slices as unknown as { equipment?: { silver: number } }).equipment!.silver = 50
    coordinator.restoreAndSettle(boatFundedEnv, wallMs)
    controllers.homestead.handleHomesteadAction({ kind: 'open_boat_map' })
    expect(hudStore.relayModalOpen).toBe(true)
    expect(hudStore.travelModalMode).toBe('boat')
    const boatModal = mountReactiveComp(RelayTravelModal, {
      mode: hudStore.travelModalMode,
      travelZones: hudStore.travelZones,
      unlockedRelayIds: hudStore.unlockedRelayStationIds,
      currentZoneId: hudStore.currentZoneId,
      guidedZoneId: hudStore.guidedZoneId,
      satKhi: 0,
      redNameRelayExempt: false,
      convoyLocked: false,
      inCombat: false,
      errorKey: hudStore.travelToastKey,
      onTeleportZone: (zoneId: string) => controllers.m3.teleportViaBoat(zoneId),
      onClose: () => hudStore.setRelayModalOpen(false),
    })
    ;(boatModal.host.querySelector('[data-testid="btn-boat-teleport-town_gia_hung"]') as HTMLButtonElement).click()
    await nextTick()
    expect(coordinator.getSnapshot().zoneId).toBe('town_gia_hung')
    expect(coordinator.getDetachedSlices().equipment?.silver).toBe(50)
    boatModal.unmount()

    // KyNgoAmbientToast server-wide rumor check with 0 intlify warnings, zero visible DOM, no zone ID leak, and once-per-window chat log.
    const notifStore = useUiNotificationStore()
    const historyBefore = notifStore.history.length
    let baseSlotIdx = Math.floor(wallMs / SERVER_ENCOUNTER_BASE_SLOT_MS) + 2
    let sched = evaluateServerWideEncounterSchedule(baseSlotIdx * SERVER_ENCOUNTER_BASE_SLOT_MS, [], {})
    for (let step = 0; step < 64 && sched.targetZoneId !== 'town_gia_hung'; step += 1) {
      baseSlotIdx += 1
      sched = evaluateServerWideEncounterSchedule(baseSlotIdx * SERVER_ENCOUNTER_BASE_SLOT_MS, [], {})
    }
    if (sched.targetZoneId === 'town_gia_hung') {
      controllers.m3.teleportViaBoat('zone_starter_courtyard')
    }
    wallMs = sched.rumorStartsAtMs + 5_000
    coordinator.timeAuthority.rebase(wallMs)
    controllers.m5.syncM5Projection()
    const rumorHost = mountReactiveComp(KyNgoAmbientToast, {
      m5Snapshot: hudStore.m5Snapshot,
      currentZoneId: coordinator.getSnapshot().zoneId,
    })
    await nextTick()
    expect(rumorHost.host.querySelector('[data-testid="btn-hud-guide-server-encounter"]')).toBeNull()
    expect(rumorHost.host.textContent ?? '').toBe('')
    expect(notifStore.history.length).toBeGreaterThan(historyBefore)
    expect(notifStore.history[notifStore.history.length - 1]?.text ?? '').not.toContain(sched.targetZoneId)
    rumorHost.unmount()

    expect(warnSpy.mock.calls.filter((args) => String(args[0] ?? '').includes('[intlify]'))).toEqual([])
    warnSpy.mockRestore()
  })

  it('supports 3-way % Tra Dao popover conversion and Du Tien Dao Chu Thien interruption', async () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    let wallMs = 1_760_000_000_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
      random: () => 0.5,
    })
    coordinator.startNewCharacter({
      characterName: 'Hiệp Khách',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })
    const controllers = createWorldViewportControllers({
      hudStore,
      getCoordinator: () => coordinator,
      getPhaserHost: () => null,
      isDisposed: () => false,
      dispatchWorldCommand: () => {},
    })
    controllers.syncAllProjections()

    // 3-way % Tra Dao popover converts 10% activityEnergy -> cultivationSpirit cleanly.
    coordinator.dispatchKernelCommand({ moduleId: 'resource_pools_v3', action: 'spend_pool', payload: { poolKey: 'cultivationSpirit', amount: 120 } })
    controllers.homestead.syncV3Projection()
    const toPoolList = (raw: Record<string, unknown> | null | undefined) => [
      {
        key: 'activityEnergy' as const,
        current: Number(raw?.activityEnergy ?? 240),
        max: 240,
        dailyOutPct: Number((raw?.dailyOutPct as Record<string, number> | undefined)?.activityEnergy ?? 0),
        dailyInPct: Number((raw?.dailyInPct as Record<string, number> | undefined)?.activityEnergy ?? 0),
      },
      {
        key: 'cultivationSpirit' as const,
        current: Number(raw?.cultivationSpirit ?? 120),
        max: 240,
        dailyOutPct: Number((raw?.dailyOutPct as Record<string, number> | undefined)?.cultivationSpirit ?? 0),
        dailyInPct: Number((raw?.dailyInPct as Record<string, number> | undefined)?.cultivationSpirit ?? 0),
      },
      {
        key: 'combatStamina' as const,
        current: Number(raw?.combatStamina ?? 480),
        max: 480,
        dailyOutPct: Number((raw?.dailyOutPct as Record<string, number> | undefined)?.combatStamina ?? 0),
        dailyInPct: Number((raw?.dailyInPct as Record<string, number> | undefined)?.combatStamina ?? 0),
      },
    ]
    const pop = mountReactiveComp(WorldResourcePoolPopover, {
      open: true,
      v3Contracts: hudStore.v3Contracts,
      pools: toPoolList(hudStore.v3Contracts?.hudHeaderAndPools.pools),
      moodScore: 85,
      moodMultiplier: 1.2,
      feedbackKey: null,
      feedbackTone: null,
      onConvertPool: (payload: { fromPool: 'activityEnergy' | 'cultivationSpirit' | 'combatStamina'; toPool: 'activityEnergy' | 'cultivationSpirit' | 'combatStamina'; requestedOutPct: number }) => {
        controllers.handleV3Action({ kind: 'resource_pools_v3.convert_pool_pct', ...payload })
        pop.state.v3Contracts = hudStore.v3Contracts
        pop.state.pools = toPoolList(hudStore.v3Contracts?.hudHeaderAndPools.pools)
      },
      onClose: () => {},
    })
    ;(pop.host.querySelector('[data-testid="btn-tra-dao-convert-10"]') as HTMLButtonElement).click()
    await nextTick()
    expect(coordinator.exportV3UiContracts('solo').hudHeaderAndPools.pools?.activityEnergy).toBe(216)
    pop.unmount()

    // Option 4A: When Main Heart Method slot is empty, IslandStationModal displays inline reminder & jumps to Heart Methods.
    expect(coordinator.dispatchV3Action({ kind: 'xinfa_v3.equip_main_scroll', scrollId: null }).ok).toBe(true)
    controllers.homestead.syncV3Projection()
    let openedHeartMethods = false
    const restModal = mountReactiveComp(IslandStationModal, {
      spotId: 'drill_noi_cong_rest',
      v3Contracts: hudStore.v3Contracts,
      equipment: hudStore.equipment,
      nowMs: wallMs,
      statusKey: null,
      onClose: () => {},
      onAction: () => {},
      onOpenHeartMethods: () => {
        openedHeartMethods = true
      },
    })
    expect(restModal.host.querySelector('[data-testid="chu-thien-missing-scroll-hint"]')).not.toBeNull()
    expect(restModal.host.querySelector('[data-testid="chu-thien-missing-scroll-hint"]')?.textContent).not.toContain('Ô 0')
    const spiritDrillBtn = restModal.host.querySelector('[data-testid="btn-station-start-activity"]') as HTMLButtonElement
    expect(spiritDrillBtn.textContent).toContain('Tinh Lực')
    expect(spiritDrillBtn.textContent).not.toContain('Hoạt Lực')
    ;(restModal.host.querySelector('[data-testid="btn-station-open-heart-methods"]') as HTMLButtonElement).click()
    expect(openedHeartMethods).toBe(true)
    restModal.unmount()

    const hudHost = mountReactiveComp(DuTienDaoIslandHudHost, {
      currentZoneId: DU_TIEN_DAO_ZONE_ID,
      activeDrawer: null,
      activeStationSpotId: null,
      activeActivity: { spotId: 'art_cam_nghe', animActionKey: 'rest', progress01: 0.4, durationSec: 12 },
      statusKey: 'homestead.errors.stat_at_cap',
      onAction: () => {},
    })
    expect(hudHost.host.querySelector('[data-testid="hud-island-activity-pill"]')).not.toBeNull()
    expect(hudHost.host.querySelector('[data-testid^="btn-quick-walk-"]')).toBeNull()
    hudHost.unmount()

    // Quest reward slot builder includes both materials (RQ-COM-03) and passives (UQ-04 pardon_penitent).
    const matAndPassiveSlots = buildQuestRewardSlots(
      { materials: { tinh_luyen_thiet: 3, doan_bao_thach: 2 }, passiveId: 'passive_swift_qi' },
      (k) => k,
      () => true,
    )
    expect(matAndPassiveSlots.map((s) => s.key)).toEqual([
      'mat_tinh_luyen_thiet',
      'mat_doan_bao_thach',
      'passive_passive_swift_qi',
    ])

    // Chu Thien cultivation works on Du Tien Dao (with co_ban_noi_cong starter scroll equipped) and interrupts on move_direction preserving remainder.
    expect(coordinator.getSnapshot().zoneId).toBe(DU_TIEN_DAO_ZONE_ID)
    expect(
      coordinator.dispatchV3Action({ kind: 'xinfa_v3.equip_main_scroll', scrollId: 'co_ban_noi_cong' }).ok,
    ).toBe(true)
    expect(coordinator.toggleChuThienCultivation().ok).toBe(true)
    const insightBefore = coordinator.getDetachedSlices().player.insightCurrent
    wallMs += 3_000
    coordinator.stepFrame(3_000)
    expect(coordinator.getDetachedSlices().player.chuThienRemainderSeconds).toBe(3)
    expect(coordinator.getDetachedSlices().player.insightCurrent).toBeGreaterThan(insightBefore)

    coordinator.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 })
    wallMs += 1_000
    coordinator.stepFrame(1_000)
    expect(coordinator.getDetachedSlices().player.isCultivatingChuThien).toBe(false)
    expect(coordinator.getDetachedSlices().player.chuThienRemainderSeconds).toBe(3)
  })

  it('renders dedicated Tuu Phuong, Cau Ca, Khai Khoang Match-3, and Vuon Duoc Match-2 UI with zero raw practice buttons', async () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const wallMs = 1_760_000_000_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
      random: () => 0.1,
    })
    coordinator.bootOrRestore()
    const seeded = coordinator.getDetachedSlices()
    seeded.world.currentZoneId = DU_TIEN_DAO_ZONE_ID
    seeded.equipment!.silver = 1_000
    seeded.equipment!.materials.cao_luong = 5
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: seeded }, wallMs)

    const controllers = createWorldViewportControllers({
      hudStore,
      getCoordinator: () => coordinator,
      getPhaserHost: () => null,
      isDisposed: () => false,
      dispatchWorldCommand: () => {},
    })
    controllers.syncAllProjections()

    const openStation = (spotId: string) =>
      mountReactiveComp(IslandStationModal, {
        spotId,
        v3Contracts: hudStore.v3Contracts,
        equipment: hudStore.equipment,
        nowMs: wallMs,
        statusKey: hudStore.homesteadStatusKey,
        lastGardenRewards: controllers.homestead.lastGardenRewards.value,
        lastMiningRewards: controllers.homestead.lastMiningRewards.value,
        onClose: () => {},
        onAction: (action: Parameters<typeof controllers.homestead.handleHomesteadAction>[0]) => {
          controllers.homestead.handleHomesteadAction(action)
        },
      })

    // 1. Tuu Phuong: 6 wine recipes, no raw practice button, opens Distill Modal (cancel = 0 loss, claim = brew wine).
    const brewModal = openStation('art_tuu_nghe')
    expect(brewModal.host.querySelector('[data-testid="station-brewery-panel"]')).not.toBeNull()
    expect(brewModal.host.querySelector('[data-testid="btn-station-start-activity"]')).toBeNull()
    expect(brewModal.host.querySelectorAll('[data-testid^="wine-recipe-"]').length).toBe(6)
    ;(brewModal.host.querySelector('[data-testid="btn-brew-recipe_ruou_thieu_dao_tu"]') as HTMLButtonElement).click()
    await nextTick()
    expect(brewModal.host.querySelector('[data-testid="brew-minigame-modal"]')).not.toBeNull()
    ;(brewModal.host.querySelector('[data-testid="btn-brew-cancel"]') as HTMLButtonElement).click()
    await nextTick()
    expect(coordinator.getDetachedSlices().equipment!.materials.ruou_thieu_dao_tu ?? 0).toBe(0)

    let fakeNow = 3_000
    const rafQueue: FrameRequestCallback[] = []
    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow)
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { rafQueue.push(cb); return rafQueue.length })
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    ;(brewModal.host.querySelector('[data-testid="btn-brew-recipe_ruou_thieu_dao_tu"]') as HTMLButtonElement).click()
    await nextTick()
    ;(brewModal.host.querySelector('[data-testid="btn-craft-start"]') as HTMLButtonElement).click()
    await nextTick()
    for (let c = 0; c < 80 && brewModal.host.querySelector('[data-testid="craft-countdown-overlay"]'); c += 1) {
      fakeNow += 50
      rafQueue.shift()?.(fakeNow)
      await nextTick()
    }
    let catching = false
    for (let t = 0; t < 260 && !brewModal.host.querySelector('[data-testid="brew-minigame-result"]'); t += 1) {
      const stream = brewModal.host.querySelector('[data-testid="brew-stream-phase"]')?.getAttribute('data-stream-phase')
      if (stream) {
        const wantCatch = stream === 'heart'
        if (wantCatch !== catching) {
          ;(brewModal.host.querySelector('[data-testid="btn-brew-jar-toggle"]') as HTMLButtonElement)?.click()
          catching = wantCatch
          await nextTick()
        }
      } else {
        const sealBtn = brewModal.host.querySelector<HTMLButtonElement>('[data-testid="btn-brew-seal"]')
        if (sealBtn) { sealBtn.click(); await nextTick(); break }
      }
      fakeNow += 75
      rafQueue.shift()?.(fakeNow)
      await nextTick()
    }
    ;(brewModal.host.querySelector('[data-testid="btn-brew-claim"]') as HTMLButtonElement).click()
    await nextTick()
    perfSpy.mockRestore()
    rafSpy.mockRestore()
    cancelSpy.mockRestore()
    expect(coordinator.getDetachedSlices().equipment!.materials.ruou_thieu_dao_tu).toBeGreaterThanOrEqual(1)
    brewModal.unmount()

    // 2. Cau Ca: ? help button owns mechanics notes, 5 fish table, Cast Line opens overworld minigame with 0-loss before commit.
    const fishModal = openStation('art_cau_ca')
    expect(fishModal.host.querySelector('[data-testid="station-fishing-panel"]')).not.toBeNull()
    expect(fishModal.host.querySelector('[data-testid="btn-station-start-activity"]')).toBeNull()
    expect(fishModal.host.querySelector('[data-testid="island-station-help-btn"]')).not.toBeNull()
    expect(fishModal.host.querySelector('[data-testid="fishing-zero-exp-note"]')).toBeNull()
    expect(fishModal.host.querySelectorAll('[data-testid^="fish-species-"]').length).toBe(5)
    ;(fishModal.host.querySelector('[data-testid="btn-cast-fishing-line"]') as HTMLButtonElement).click()
    await nextTick()
    expect(controllers.homestead.overworldFishingOpen.value).toBe(true)
    const catchRes = controllers.homestead.handleHomesteadAction({
      kind: 'catch_island_fish',
      minigameGrade: 'perfect',
    })
    expect(catchRes.ok).toBe(true)
    expect(controllers.homestead.lastFishingCatch.value?.minigameGrade).toBe('perfect')
    expect(controllers.homestead.lastFishingCatch.value?.qty ?? 0).toBeGreaterThanOrEqual(2)
    controllers.homestead.closeOverworldFishing()
    fishModal.unmount()

    // 3. Khai Khoang Match-3 (replaces Nuoi Tam): opens 6x6 board, credits ores with 0 Six Arts EXP, and wires lastMiningRewards.
    const miningModal = openStation('art_khai_khoang')
    expect(miningModal.host.querySelector('[data-testid="station-mining-panel"]')).not.toBeNull()
    expect(miningModal.host.querySelector('[data-testid="btn-station-start-activity"]')).toBeNull()
    expect(miningModal.host.querySelector('[data-testid="island-station-help-btn"]')).not.toBeNull()
    const mineRes = controllers.homestead.handleHomesteadAction({
      kind: 'complete_mining_match3',
      grade: 'good',
      clearedByTile: { iron: 6, coal: 6 },
      veinBursts: 1,
      coreDetonations: 0,
    })
    expect(mineRes.ok).toBe(true)
    expect(coordinator.getDetachedSlices().equipment!.materials.quang_sat).toBeGreaterThanOrEqual(1)
    expect(controllers.homestead.lastMiningRewards.value?.quang_sat).toBeGreaterThanOrEqual(1)
    miningModal.state.lastMiningRewards = controllers.homestead.lastMiningRewards.value
    await nextTick()
    expect(miningModal.host.querySelector('[data-testid="mining-last-rewards"]')).not.toBeNull()
    miningModal.unmount()

    // 4. Vuon Duoc Match-2: 3 pools (herb/poison/crop_silk) and opens Match-2 modal cleanly.
    const gardenModal = openStation('art_trong_duoc')
    expect(gardenModal.host.querySelector('[data-testid="island-station-help-btn"]')).not.toBeNull()
    expect(gardenModal.host.textContent).not.toContain('0 Khí khi trồng')
    expect(gardenModal.host.querySelector('[data-testid="btn-garden-pool-herb"]')).not.toBeNull()
    expect(gardenModal.host.querySelector('[data-testid="btn-garden-pool-poison"]')).not.toBeNull()
    expect(gardenModal.host.querySelector('[data-testid="btn-garden-pool-crop_silk"]')).not.toBeNull()
    ;(gardenModal.host.querySelector('[data-testid="btn-garden-pool-crop_silk"]') as HTMLButtonElement).click()
    await nextTick()
    ;(gardenModal.host.querySelector('[data-testid="btn-open-garden-match2"]') as HTMLButtonElement).click()
    await nextTick()
    try {
      expect(document.body.querySelector('[data-testid="garden-match2-modal"]')).not.toBeNull()
      expect(document.body.querySelectorAll('[data-testid^="garden-card-"]').length).toBe(12)
    } finally {
      gardenModal.unmount()
    }
  })
})
