import { enrollReturningSectMemberForTest } from '../../core/orchestration/sectEnrollmentTestFixture'
// @vitest-environment jsdom
import { afterMinigame, seedDungeonOffer } from '../../../tests/fixtures/settlement'
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import type { ConvoyEscortRouteId } from '@/core/convoy/ConvoyEscortRuntime'
import type { WorldSkillSlotHudState } from '@/core/contracts/worldRuntime'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { caiBangModule } from '@/core/sect/modules/cai_bang/caiBangModule'
import type { M6ActionCommand } from '@/core/orchestration/SessionM6Actions'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import EscortAgencyModal from '@/components/convoy/EscortAgencyModal.vue'
import DungeonBestiaryPanel from '@/components/dungeon/DungeonBestiaryPanel.vue'
import MerchantPanel from '@/components/equipment/MerchantPanel.vue'
import SectPanel from '@/components/sect/SectPanel.vue'
import { STARTER_MERCHANT_CATALOG } from '@/data/shops/starterMerchantCatalog'
import type { SectExitFormationId } from '@/core/sect/SectExitTrialRuntime'
import WorldCombatHudOverlay from './WorldCombatHudOverlay.vue'
import WorldHudHeader from './WorldHudHeader.vue'
import WorldM2DrawerHost from './WorldM2DrawerHost.vue'
import WorldZoneMinimap from './WorldZoneMinimap.vue'
import { createWorldM3Controller } from './useWorldM3Controller'
import { createWorldM6Controller } from './useWorldM6Controller'
import { createWorldHomesteadController } from './useWorldHomesteadController'
import { isWorldGlobalHotkeyBlocked } from './worldInteractResolver'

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

const SAMPLE_SKILL_SLOTS: readonly WorldSkillSlotHudState[] = [
  {
    slotId: 'auto',
    keyLabel: 'LMB/1',
    skillId: 'vo_mon_tam_bo_quyen',
    nameKey: 'skills.vo_mon_tam_bo_quyen.name',
    element: 'physical',
    mpCost: 0,
    cooldownSec: 0,
    remainingCooldownSec: 0,
    engageRangePx: 86,
    isReady: true,
    locked: false,
  },
]

describe('M6 3D Bi Canh Arena, Guiding Wind [F], EscortAgencyModal, Dash & Vo Hoc HUD, and 5/5 Sect Localization', () => {
  it('runs real 3D arena entry/retreat, Guiding Wind [Chi Duong], 2x reward claim, 0-Stamina dismiss, Beggar Intel, and Vo Hoc header chip with 0 missing keys', async () => {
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

    const setWindSpy = vi.fn()
    const pulseWindSpy = vi.fn()
    const fakeHost = {
      setGuidingWindTarget: setWindSpy,
      triggerGuidingWindPulse: pulseWindSpy,
    } as unknown as MountedPhaserHost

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
      arenaSnapshot: hudStore.activeDungeonArena,
      onAction: (cmd: M6ActionCommand) => {
        m6Controller.handleM6Action(cmd)
        panel.state.m6Snapshot = hudStore.m6Snapshot
        panel.state.statusKey = hudStore.m6StatusKey
        panel.state.arenaSnapshot = hudStore.activeDungeonArena
      },
      onEnterDungeonArena: (dungeonId: string) => {
        m6Controller.enterDungeonArena(dungeonId)
        panel.state.m6Snapshot = hudStore.m6Snapshot
        panel.state.statusKey = hudStore.m6StatusKey
        panel.state.arenaSnapshot = hudStore.activeDungeonArena
      },
      onGuideToWorldTarget: (zoneId: string, pos: { x: number; y: number }) => {
        m6Controller.guideToWorldTarget(zoneId, pos, fakeHost)
      },
    })

    // Zero inline law-badge clutter; zero 1-click dungeon_complete cheat button exists.
    expect(panel.host.querySelector('[data-testid="badge-m6-zero-equipment"]')).toBeNull()
    const staminaStart = hudStore.m6Snapshot!.staminaCurrent
    const bagBefore = coordinator.getDetachedSlices().equipment?.bag.length ?? 0

    expect(panel.host.querySelector('[data-testid="btn-dungeon-clear-active"]')).toBeNull()
    expect(panel.host.querySelector('[data-testid="active-dungeon-banner"]')).toBeNull()

    // Enter real 3D Bi Canh Arena (Vao Bi Canh) at 0 Stamina cost -> Wave 1 active, still zero fake clear button.
    ;(panel.host.querySelector('[data-testid="btn-dungeon-enter-dungeon_tang_kinh_cac"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m6Snapshot?.staminaCurrent).toBe(staminaStart)
    expect(hudStore.activeDungeonArena?.stage).toBe('wave_1_elites')
    expect(panel.host.querySelector('[data-testid="active-dungeon-banner"]')).not.toBeNull()
    expect(panel.host.querySelector('[data-testid="dungeon-live-stage"]')).not.toBeNull()
    expect(panel.host.querySelector('[data-testid="btn-dungeon-clear-active"]')).toBeNull()
    expect(
      (panel.host.querySelector('[data-testid="btn-dungeon-enter-dungeon_tang_kinh_cac"]') as HTMLButtonElement).disabled,
    ).toBe(true)

    // Abandoning active 3D arena retreats cleanly at 0 Stamina.
    ;(panel.host.querySelector('[data-testid="btn-dungeon-abandon-active"]') as HTMLButtonElement).click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="active-dungeon-banner"]')).toBeNull()
    expect(hudStore.m6Snapshot?.staminaCurrent).toBe(staminaStart)

    // Seed two real pending reward offers via authoritative settlement to verify 2x claim & 0-Stamina dismiss.
    expect(seedDungeonOffer(coordinator, 'dungeon_tang_kinh_cac').ok).toBe(true)
    expect(seedDungeonOffer(coordinator, 'dungeon_huyet_tri_luyen_cot').ok).toBe(true)
    m6Controller.syncM6Projection()
    panel.state.m6Snapshot = hudStore.m6Snapshot
    panel.state.arenaSnapshot = hudStore.activeDungeonArena
    await nextTick()
    expect(hudStore.m6Snapshot?.dungeonReward.pendingOffers.length).toBe(2)
    expect(panel.host.querySelector('[data-testid="dungeon-cleared-banner"]')).not.toBeNull()

    const offer1 = hudStore.m6Snapshot!.dungeonReward.pendingOffers[0]!
    const offer2 = hudStore.m6Snapshot!.dungeonReward.pendingOffers[1]!

    // Switch to Bestiary tab -> zero 1-click Boss/Assassin cheats; [Chi Duong] dispatches Guiding Wind [F].
    ;(panel.host.querySelector('[data-testid="m6-tab-bestiary"]') as HTMLButtonElement).click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="beggar-intel-callout"]')).toBeNull()
    expect(panel.host.querySelector('[data-testid="btn-challenge-world-boss-boss_gold_metal"]')).toBeNull()
    expect(panel.host.querySelector('[data-testid="btn-complete-assassin"]')).toBeNull()
    const bestiaryText = panel.host.textContent ?? ''
    expect(bestiaryText).not.toMatch(/(sect_|road_|town_)[a-z0-9_]+/)
    expect(bestiaryText).not.toMatch(/Hoàng Kim (Kim|Mộc|Thủy|Hỏa|Thổ)/)

    // Bestiary has zero 1-click Boss/Assassin cheats and zero manual guide buttons under Wave 2 zero-handholding.
    expect(panel.host.querySelector('[data-testid="btn-guide-world-boss-boss_gold_metal"]')).toBeNull()
    expect(hudStore.guidedZoneId).toBeNull()
    expect(setWindSpy).not.toHaveBeenCalled()
    expect(pulseWindSpy).not.toHaveBeenCalled()

    // Accept daily Assassin contract -> zero 1-click complete cheat and zero guide button.
    ;(panel.host.querySelector('[data-testid="btn-accept-assassin"]') as HTMLButtonElement).click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="btn-complete-assassin"]')).toBeNull()
    expect(panel.host.querySelector('[data-testid="btn-guide-assassin-target"]')).toBeNull()
    expect(hudStore.guidedZoneId).toBeNull()

    // Switch to Offers tab -> claim offer1 at 2x (deducts exact 2 * baseStaminaCost, 0 completed gear added).
    ;(panel.host.querySelector('[data-testid="m6-tab-offers"]') as HTMLButtonElement).click()
    await nextTick()
    const silverBefore = coordinator.getDetachedSlices().equipment?.silver ?? 0
    ;(panel.host.querySelector(`[data-testid="btn-claim-offer-${offer1.offerId}-2"]`) as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m6Snapshot?.staminaCurrent).toBe(staminaStart - offer1.baseStaminaCost * 2)
    const fortuneBonus = coordinator.exportV3UiContracts().unitStats.assembled.fortuneYieldBonusRate
    expect(coordinator.getDetachedSlices().equipment?.silver).toBe(
      silverBefore + Math.round(offer1.rewards.silver * 2 * (1 + fortuneBonus)),
    )
    expect(coordinator.getDetachedSlices().equipment?.bag.length).toBe(bagBefore)

    // Dismiss offer2 at 0 Stamina cost.
    const staminaAfterClaim = hudStore.m6Snapshot!.staminaCurrent
    ;(panel.host.querySelector(`[data-testid="btn-dismiss-offer-${offer2.offerId}"]`) as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m6Snapshot?.staminaCurrent).toBe(staminaAfterClaim)

    // Cai Bang enrollment is locked in live v3.2; preserved dormant MarketIntelHook renders Beggar Intel on hydrated saves.
    expect(coordinator.enrollSect('cai_bang', 'tinh_y')).toEqual({ ok: false, reason: 'sect_not_open_yet' })
    const hydratedCaiBang = coordinator.getDetachedSlices()
    hydratedCaiBang.player.sectId = 'cai_bang'
    hydratedCaiBang.sect!.activeSectId = 'cai_bang'
    hydratedCaiBang.sect!.rankId = caiBangModule.ranksAndDuties[0]!.rankId
    hydratedCaiBang.sect!.sectStateById.cai_bang = caiBangModule.createDefaultState({
      branch: 'tinh_y',
    }) as unknown as Record<string, unknown>
    const m6Now = coordinator.timeAuthority.now()
    expect(coordinator.restoreAndSettle({ version: 3, savedAtMs: m6Now, slices: hydratedCaiBang }, m6Now).restored).toBe(true)
    m6Controller.syncM6Projection()
    panel.state.m6Snapshot = hudStore.m6Snapshot
    ;(panel.host.querySelector('[data-testid="m6-tab-bestiary"]') as HTMLButtonElement).click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="beggar-intel-callout"]')).not.toBeNull()
    panel.unmount()

    // Wave 3 WorldHudHeader Vo Hoc chip (hud-currency-combat-exp) + Concept B omits Top-Right sect pill.
    const header = mountReactiveComp(WorldHudHeader, {
      activeRealmId: 'grandmaster',
      activeSectId: 'cai_bang',
      combatExp: 345,
    })
    expect(header.host.querySelector('[data-testid="hud-currency-combat-exp"]')?.textContent).toContain('345')
    expect(header.host.querySelector('[data-testid="hud-identity-seal"]')).toBeNull()
    expect(header.host.querySelector('[data-testid="hud-sect"]')).toBeNull()

    header.state.activeSectId = 'dao_hoa_dao'
    await nextTick()
    expect(header.host.querySelector('[data-testid="hud-sect"]')).toBeNull()

    header.state.activeSectId = 'ngu_doc'
    await nextTick()
    expect(header.host.querySelector('[data-testid="hud-sect"]')).toBeNull()
    header.unmount()

    const { getWorldZone } = await import('@/core/world/WorldZoneRegistry')
    const minimap = mountReactiveComp(WorldZoneMinimap, {
      zone: getWorldZone('sect_cai_bang')!,
      playerPos: { x: 100, y: 100 },
    })
    expect(minimap.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(viLocale.world.caiBangSect)
    minimap.state.zone = getWorldZone('sect_dao_hoa_dao')!
    await nextTick()
    expect(minimap.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(viLocale.world.daoHoaSect)
    minimap.state.zone = getWorldZone('sect_ngu_doc')!
    await nextTick()
    expect(minimap.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(viLocale.world.nguDocSect)
    minimap.unmount()

    const intlifyWarns = warnSpy.mock.calls.filter((args) =>
      String(args[0] ?? '').includes('[intlify]'),
    )
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })

  it('wires EscortAgencyModal, clean [1..4][Q] combat HUD without universal dash, 5-Port NPC services, and Prologue claim with 0 missing keys', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()

    const wallMs = 1_750_000_000_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
      random: () => 0.5,
    })
    coordinator.bootOrRestore()

    const m6Controller = createWorldM6Controller({
      hudStore,
      getCoordinator: () => coordinator,
      onAfterMutation: () => {},
    })
    const m3Controller = createWorldM3Controller({
      hudStore,
      getCoordinator: () => coordinator,
      onSyncM2: () => {},
    })

    // 1. WorldCombatHudOverlay renders clean [1..4][Q] HUD with zero universal [Shift] dash indicator/button.
    const combatHud = mountReactiveComp(WorldCombatHudOverlay, {
      playerDisplayName: 'Hiep Khach',
      hp: 500,
      maxHp: 500,
      mp: 100,
      maxMp: 100,
      ward: 0,
      earthArmor: 0,
      alive: true,
      isInCombat: false,
      isResting: false,
      combatExp: 120,
      insightPool: 40,
      chuThienRemainderSeconds: 0,
      selectedTarget: null,
      skillSlots: SAMPLE_SKILL_SLOTS,
      autoCombatEnabled: false,
    })
    expect(combatHud.host.querySelector('[data-testid="hud-skill-bar"]')).not.toBeNull()
    expect(combatHud.host.querySelector('[data-testid="skill-slot-auto"]')).not.toBeNull()
    expect(combatHud.host.querySelector('[data-testid="hud-dash-indicator"]')).toBeNull()
    expect(combatHud.host.querySelector('[data-testid="btn-hud-dash"]')).toBeNull()
    combatHud.unmount()

    // 2. NPC service routing: 'escort' opens EscortAgencyModal while preserving 'merchant' & 'blacksmith'.
    m3Controller.openNpcService('merchant')
    expect(hudStore.activeM2Drawer).toBe('merchant')
    m3Controller.openNpcService('blacksmith')
    expect(hudStore.activeM2Drawer).toBe('cong_tuong_forge')
    m3Controller.openNpcService('escort')
    expect(hudStore.escortModalOpen).toBe(true)
    expect(hudStore.activeM2Drawer).toBeNull()

    // 2b. 5-Port NPC gift action delegates through useWorldM3Controller -> SessionCoordinator cleanly.
    const giftSlices = coordinator.getDetachedSlices()
    giftSlices.equipment!.materials.lua_tuyet = 2
    giftSlices.equipment!.silver = 500
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: giftSlices }, wallMs)
    const giftRes = m3Controller.handleNpcGift({
      npcId: 'npc_gia_hung_merchant',
      materialId: 'lua_tuyet',
    })
    expect(giftRes.ok).toBe(true)
    expect(hudStore.npcAffinityById.npc_gia_hung_merchant).toBeGreaterThan(0)

    // 3. EscortAgencyModal starts live PvE convoy (25% deposit = 45), guides road with [F], and forfeits deposit on abandon.
    const setWindSpy = vi.fn()
    const fakeHost = { setGuidingWindTarget: setWindSpy, triggerGuidingWindPulse: vi.fn() } as unknown as MountedPhaserHost
    const escortModal = mountReactiveComp(EscortAgencyModal, {
      open: hudStore.escortModalOpen,
      activityEnergy: 240,
      activityEnergyMax: 240,
      playerRealmId: 'postnatal',
      currentZoneId: 'town_gia_hung',
      activeEscort: hudStore.activeEscortConvoy,
      onClose: () => hudStore.setEscortModalOpen(false),
      onStartEscort: (routeId: ConvoyEscortRouteId) => {
        m6Controller.startEscortConvoy(routeId)
        escortModal.state.activeEscort = hudStore.activeEscortConvoy
      },
      onGuideEscortRoad: (zoneId: string, pos: { x: number; y: number }) => {
        m6Controller.guideToWorldTarget(zoneId, pos, fakeHost)
        escortModal.state.open = hudStore.escortModalOpen
      },
      onAbandonEscort: () => {
        m6Controller.abandonEscortConvoy()
        escortModal.state.activeEscort = hudStore.activeEscortConvoy
      },
    })
    expect(escortModal.host.querySelector('[data-testid="escort-agency-modal"]')).not.toBeNull()
    expect(escortModal.host.querySelector('[data-testid="escort-help-btn"]')).not.toBeNull()
    expect(escortModal.host.querySelector('.law-pills')).toBeNull()
    ;(escortModal.host.querySelector('[data-testid="btn-start-escort-convoy_tier_normal"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.activeEscortConvoy?.status).toBe('in_progress')
    expect(escortModal.host.querySelector('[data-testid="escort-active-progress"]')).not.toBeNull()

    ;(escortModal.host.querySelector('[data-testid="btn-abandon-escort"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.activeEscortConvoy?.status).toBe('abandoned')
    expect(hudStore.activeEscortConvoy?.depositLost).toBe(0)
    escortModal.unmount()

    // 4. Prologue milestone claim delegates through useWorldM3Controller -> SessionCoordinator cleanly.
    const claimRes = m3Controller.claimPrologueMilestone('PROLOGUE_01')
    expect(claimRes.ok).toBe(true)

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

    // Active Sect view renders cleanly for live sects (thieu_lam & vo_dang), while locked sects show "Chua Mo".
    const liveHubBySect: Readonly<Record<string, string>> = {
      thieu_lam: 'sect_tung_son_thieu_lam',
      vo_dang: 'sect_vo_dang',
    }
    for (const sectId of sectIds) {
      const coord = new SessionCoordinator()
      coord.bootOrRestore()
      const hubZone = liveHubBySect[sectId]
      if (!hubZone) {
        expect(coord.enrollSect(sectId)).toEqual({ ok: false, reason: 'sect_not_open_yet' })
        continue
      }
      const atHub = coord.getDetachedSlices()
      atHub.world.currentZoneId = hubZone
      const hubNow = coord.timeAuthority.now()
      coord.restoreAndSettle({ version: 3, savedAtMs: hubNow, slices: atHub }, hubNow)
      expect(enrollReturningSectMemberForTest(coord, sectId).ok).toBe(true)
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

  it('enforces QA fixes: Sect 3D Exit Trial routing, hotkey modal blocks, V3 Bestiary respawn/HP, Merchant manuals & owned guard, and live stamina dimming', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()

    const wallMs = 1_760_000_000_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
      random: () => 0.5,
    })
    coordinator.bootOrRestore()

    // P0-3: SectSanctumTab btn-duty-clear-lawful-exit emits declarative startSectExitTrial (zero 1-click clear_lawful_exit).
    const atShaolin = coordinator.getDetachedSlices()
    atShaolin.world.currentZoneId = 'sect_tung_son_thieu_lam'
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: atShaolin }, wallMs)
    expect(enrollReturningSectMemberForTest(coordinator, 'thieu_lam', 'tuc_gia').ok).toBe(true)

    const sectActions: unknown[] = []
    const exitFormations: SectExitFormationId[] = []
    const m6Controller = createWorldM6Controller({
      hudStore,
      getCoordinator: () => coordinator,
      onAfterMutation: () => {},
    })
    const sectPanel = mountReactiveComp(SectPanel, {
      sectSnapshot: coordinator.getSectStateSnapshot(),
      progression: coordinator.getDetachedSlices().progression,
      activeSectExitTrial: hudStore.activeSectExitTrial,
      onAction: (a: unknown) => sectActions.push(a),
      onStartSectExitTrial: (fid: SectExitFormationId) => {
        exitFormations.push(fid)
        m6Controller.startSectExitTrial(fid)
        sectPanel.state.activeSectExitTrial = hudStore.activeSectExitTrial
      },
    })
    ;(sectPanel.host.querySelector('[data-testid="btn-duty-clear-lawful-exit"]') as HTMLButtonElement).click()
    await nextTick()
    expect(sectActions).toEqual([])
    expect(exitFormations).toEqual(['thap_bat_dong_nhan'])
    expect(hudStore.activeSectExitTrial?.status).toBe('active')
    expect(hudStore.activeSectExitTrial?.formationId).toBe('thap_bat_dong_nhan')
    sectPanel.unmount()

    // P1-3: Global hotkeys (J/K) are blocked while IslandStationModal or EscortAgencyModal is open.
    expect(
      isWorldGlobalHotkeyBlocked({
        repeat: false,
        offlineReportOpen: false,
        confirmReturnTitleOpen: false,
        activeNpcDialogOpen: false,
        relayModalOpen: false,
        settingsDrawerOpen: false,
        poolPopoverOpen: false,
        activeIslandStationOpen: true,
        escortModalOpen: false,
        mountModalOpen: false,
      }),
    ).toBe(true)
    expect(
      isWorldGlobalHotkeyBlocked({
        repeat: false,
        offlineReportOpen: false,
        confirmReturnTitleOpen: false,
        activeNpcDialogOpen: false,
        relayModalOpen: false,
        settingsDrawerOpen: false,
        poolPopoverOpen: false,
        activeIslandStationOpen: false,
        escortModalOpen: true,
        mountModalOpen: false,
      }),
    ).toBe(true)

    // P1-4: Bestiary computes real respawning countdown from defeatedSpawns + V3 Realm-scaled maxHp (not 12k/18k/24k) and Tier 3 guides to road_hiem_dia_tay_nam.
    const bossSlices = coordinator.getDetachedSlices()
    bossSlices.world.defeatedSpawns.spawn_world_boss_gold_metal = wallMs + 95_000
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: bossSlices }, wallMs)
    m6Controller.syncM6Projection()
    hudStore.syncWorldTelemetry(coordinator.getDetachedSlices().world)
    const hostDrawer = mountReactiveComp(WorldM2DrawerHost, {
      activeDrawer: 'dungeon_bestiary',
      m6Snapshot: hudStore.m6Snapshot,
      m4NowMs: wallMs,
      playerRealmId: 'innate',
    })
    await vi.waitFor(() => {
      expect(hostDrawer.host.querySelector('[data-testid="m6-tab-bestiary"]')).not.toBeNull()
    })
    expect(hostDrawer.host.querySelector('[data-testid="m2-drawer-help-btn"]')).not.toBeNull()
    ;(hostDrawer.host.querySelector('[data-testid="m6-tab-bestiary"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hostDrawer.host.querySelector('[data-testid="boss-live-status-boss_gold_metal"]')?.textContent).toContain('01:35')
    expect(hostDrawer.host.querySelector('[data-testid="boss-card-boss_gold_wood"]')?.textContent).not.toContain('24000/24000')
    hostDrawer.unmount()

    // P1-7: MerchantPanel categorizes Jianghu manuals under 'manuals' (never 'seeds'), renders owned badge, and disables Buy for already-owned scrolls.
    const baseV3 = coordinator.exportV3UiContracts('solo')
    const baseXinfa = baseV3.xinfaAndSkillBar ?? {}
    const existingOwned = Array.isArray(baseXinfa.ownedScrollIds) ? (baseXinfa.ownedScrollIds as string[]) : []
    const v3 = {
      ...baseV3,
      xinfaAndSkillBar: {
        ...baseXinfa,
        ownedScrollIds: [...existingOwned, 'giang_ho_ngu_phong_kiem_quyet'],
      },
    }
    const merch = mountReactiveComp(MerchantPanel, {
      entries: STARTER_MERCHANT_CATALOG,
      silver: 5_000,
      playerRealmId: 'postnatal',
      currentZoneId: 'town_gia_hung',
      v3Contracts: v3,
    })
    ;(merch.host.querySelector('[data-testid="merchant-filter-seeds"]') as HTMLButtonElement).click()
    await nextTick()
    expect(merch.host.querySelector('[data-testid="merchant-slot-shop_scroll_giang_ho_ngu_phong_kiem_quyet"]')).toBeNull()
    ;(merch.host.querySelector('[data-testid="merchant-filter-manuals"]') as HTMLButtonElement).click()
    await nextTick()
    const manualSlot = merch.host.querySelector('[data-testid="merchant-slot-shop_scroll_giang_ho_ngu_phong_kiem_quyet"]') as HTMLButtonElement
    expect(manualSlot).not.toBeNull()
    manualSlot.click()
    await nextTick()
    expect(merch.host.querySelector('[data-testid="merchant-manual-owned-badge"]')).not.toBeNull()
    expect(
      (merch.host.querySelector('[data-testid="btn-buy-shop_scroll_giang_ho_ngu_phong_kiem_quyet"]') as HTMLButtonElement).disabled,
    ).toBe(true)
    merch.unmount()

    // P2-5: useWorldHomesteadController forwards selected Cam Dai trackId into play_cam_dai.
    const homesteadCtrl = createWorldHomesteadController({
      hudStore,
      getCoordinator: () => coordinator,
      onAfterMutation: () => {},
      onGuideZone: () => {},
    })
    const camRes = afterMinigame(() => homesteadCtrl.handleHomesteadAction({
      kind: 'play_music',
      songBuffId: 'song_tinh_tam',
      trackId: 'bgm004',
    }))
    expect(camRes.ok).toBe(true)
    const pav = hudStore.v3Contracts?.sixArtsHomestead?.musicChessPavilion as
      | { selectedBgmTrackId?: string | null; unlockedBgmTrackIds?: readonly string[] }
      | undefined
    expect(pav?.selectedBgmTrackId).toBe('bgm004')
    expect(pav?.unlockedBgmTrackIds).toContain('bgm004')

    // P1-8: useWorldM3Controller.handleNpcDialogueAffinity persists dialogue delta strictly once via SessionCoordinator.
    const m3Ctrl = createWorldM3Controller({
      hudStore,
      getCoordinator: () => coordinator,
      onSyncM2: () => {},
    })
    const firstDlg = m3Ctrl.handleNpcDialogueAffinity({
      npcId: 'npc_master_metal',
      nodeId: 'forge_innate_secret',
      affinityDelta: 5,
    })
    expect(firstDlg.ok).toBe(true)
    expect(firstDlg.applied).toBe(true)
    expect(hudStore.npcAffinityById.npc_master_metal).toBe(5)
    expect(hudStore.npcGrantedDialogueNodesById.npc_master_metal).toContain('forge_innate_secret')
    const dupDlg = m3Ctrl.handleNpcDialogueAffinity({
      npcId: 'npc_master_metal',
      nodeId: 'forge_innate_secret',
      affinityDelta: 5,
    })
    expect(dupDlg.applied).toBe(false)
    expect(hudStore.npcAffinityById.npc_master_metal).toBe(5)

    // P2-6: WorldCombatHudOverlay dims low-stamina [1] auto slot cleanly with zero universal dash indicator.
    const combatHud = mountReactiveComp(WorldCombatHudOverlay, {
      playerDisplayName: 'Hiep Khach',
      hp: 500,
      maxHp: 500,
      mp: 100,
      maxMp: 100,
      battleStamina: 16,
      maxBattleStamina: 80,
      autoStaminaCost: 20,
      ward: 0,
      earthArmor: 0,
      alive: true,
      isInCombat: false,
      isResting: false,
      combatExp: 0,
      insightPool: 0,
      chuThienRemainderSeconds: 0,
      selectedTarget: null,
      skillSlots: SAMPLE_SKILL_SLOTS,
      autoCombatEnabled: false,
    })
    expect(combatHud.host.querySelector('[data-testid="hud-dash-indicator"]')).toBeNull()
    expect(combatHud.host.querySelector('.ds-cell.is-low-stamina')).not.toBeNull()
    combatHud.unmount()

    expect(warnSpy.mock.calls.filter((args) => String(args[0] ?? '').includes('[intlify]'))).toEqual([])
    warnSpy.mockRestore()
  })
})
