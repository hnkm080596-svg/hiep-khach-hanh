// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, type Component, type VNode } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { MING_JI_CHARACTER_IDS, NATAL_WEAPON_PATHS, NATAL_WEAPON_TYPES } from '@/core/contracts/natalWeapon'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { PROFESSION_HEART_METHODS } from '@/data/heart-methods/heartMethodsCatalog'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import NatalWeaponPanel from '@/components/natal-weapon/NatalWeaponPanel.vue'
import HeartMethodPanel from '@/components/progression/HeartMethodPanel.vue'
import ProfessionMarketPanel from '@/components/profession/ProfessionMarketPanel.vue'
import { useWorldHudStore } from '@/stores/worldHudStore'
import NpcDialogOverlay from './NpcDialogOverlay.vue'
import { createWorldM2Controller } from './useWorldM2Controller'
import { createWorldM3Controller } from './useWorldM3Controller'
import { createWorldM4Controller } from './useWorldM4Controller'

function mountComp(component: Component, props: Record<string, unknown>) {
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  const host = document.createElement('div')
  const app = createApp(component, props).use(i18n)
  app.mount(host)
  return { host, unmount: () => app.unmount() }
}

function mountRender(renderFn: () => VNode | null) {
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  const host = document.createElement('div')
  const app = createApp({ render: renderFn }).use(i18n)
  app.mount(host)
  return { host, unmount: () => app.unmount() }
}

describe('M4 Client UI: Natal Weapon, 13 Ming Ji, 5 Professions, Nodes & Market', () => {
  it('renders NatalWeaponPanel with non-destructive swaps, 13 Ming Ji telemetry/buttons, and zero forbidden terms', async () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const nowMs = 5_000_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })

    // Seed stage 3 Great Grandmaster state with Ming Ji telemetry via save bundle restore.
    const slices = coordinator.getDetachedSlices()
    slices.player.realmId = 'grandmaster'
    slices.equipment!.materials = { tinh_luyen_thiet: 30, doan_bao_thach: 50 }
    slices.natalWeapon!.level = 7
    slices.natalWeapon!.exp = 2_000
    slices.natalWeapon!.stage = 3
    slices.natalWeapon!.telemetry.killsTotal = 18
    slices.natalWeapon!.telemetry.damageByElement.fire = 4_200
    coordinator.restoreAndSettle({ version: 1, savedAtMs: nowMs, slices }, nowMs)

    const m2 = createWorldM2Controller({
      hudStore,
      getCoordinator: () => coordinator,
      getPhaserHost: () => null,
      isDisposed: () => false,
      onSyncM4: () => m4.syncM4Projection(),
    })
    const m4 = createWorldM4Controller({
      hudStore,
      getCoordinator: () => coordinator,
      dispatchWorldCommand: vi.fn(),
      onAfterMutation: () => m2.syncM2Projection(false),
    })

    m4.openOrToggleDrawer('natal_weapon')
    expect(hudStore.activeM2Drawer).toBe('natal_weapon')
    expect(hudStore.m4Snapshot).not.toBeNull()

    const mounted = mountComp(NatalWeaponPanel, {
      m4Snapshot: hudStore.m4Snapshot,
      equipment: coordinator.getDetachedSlices().equipment,
      playerRealmId: 'grandmaster',
      statusKey: hudStore.m4StatusKey,
      onAction: m4.handleM4Action,
    })

    expect(mounted.host.querySelector('[data-testid="natal-weapon-panel"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="natal-mingji-telemetry"]')).not.toBeNull()
    for (const wType of NATAL_WEAPON_TYPES) {
      expect(mounted.host.querySelector(`[data-testid="natal-type-${wType}"]`)).not.toBeNull()
    }
    for (const path of NATAL_WEAPON_PATHS) {
      expect(mounted.host.querySelector(`[data-testid="natal-path-${path}"]`)).not.toBeNull()
    }
    for (const charId of MING_JI_CHARACTER_IDS) {
      expect(mounted.host.querySelector(`[data-testid="btn-crystallize-${charId}"]`)).not.toBeNull()
    }

    // Ensure zero Xianxia talisman/formation terms inside rendered Natal Weapon + Ming Ji UI.
    const textLower = (mounted.host.textContent ?? '').toLowerCase()
    expect(textLower).not.toMatch(/\bphù\b|\btrận\b|\bpháp\b/)

    // Swap weapon type and path without losing level/exp/stage.
    ;(mounted.host.querySelector('[data-testid="natal-type-blade"]') as HTMLButtonElement).click()
    ;(mounted.host.querySelector('[data-testid="natal-path-defense"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m4Snapshot?.natalWeapon.weaponType).toBe('blade')
    expect(hudStore.m4Snapshot?.natalWeapon.selectedPath).toBe('defense')
    expect(hudStore.m4Snapshot?.natalWeapon.stage).toBe(3)
    expect(hudStore.m4Snapshot?.natalWeapon.level).toBe(7)

    // Upgrade grade using doan_bao_thach and crystallize top candidate 'chien'.
    ;(mounted.host.querySelector('[data-testid="btn-natal-upgrade-grade"]') as HTMLButtonElement).click()
    ;(mounted.host.querySelector('[data-testid="btn-crystallize-chien"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m4Snapshot?.natalWeapon.grade).toBe('linh')
    expect(hudStore.m4Snapshot?.natalWeapon.inscribedCharacterId).toBe('chien')
    mounted.unmount()
  })

  it('wires ProfessionMarketPanel 0 Stamina craft/jobs, Xuat Gia alcohol block, Shared Nodes walk, and Consignment Market', async () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    let nowMs = 8_000_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })

    // Setup Metal profession, materials, Silver, Xuat Gia Shaolin membership, and stand next to starter iron node.
    const slices = coordinator.getDetachedSlices()
    const ironNode = coordinator
      .getM4Snapshot()
      .zoneResourceNodes.find((n) => n.nodeId === 'node_starter_iron_unlimited')!
    slices.world.position = { ...ironNode.position }
    slices.progression!.ownedProfessionHeartMethodIds.push(PROFESSION_HEART_METHODS[0]!.id)
    slices.progression!.equippedHeartMethods.professionId = PROFESSION_HEART_METHODS[0]!.id
    slices.equipment!.silver = 3_000
    slices.equipment!.materials = {
      quang_sat: 12,
      than_cui: 6,
      tinh_luyen_thiet: 4,
      my_tuu_ngo_dao: 2,
    }
    coordinator.restoreAndSettle({ version: 1, savedAtMs: nowMs, slices }, nowMs)
    coordinator.advanceSectTrial('thieu_lam', 10, 'xuat_gia')
    coordinator.enrollSect('thieu_lam', 'xuat_gia')

    const spyMove = vi.fn()
    const m2 = createWorldM2Controller({
      hudStore,
      getCoordinator: () => coordinator,
      getPhaserHost: () => null,
      isDisposed: () => false,
      onSyncM4: () => m4.syncM4Projection(),
    })
    const m4 = createWorldM4Controller({
      hudStore,
      getCoordinator: () => coordinator,
      dispatchWorldCommand: spyMove,
      onAfterMutation: () => m2.syncM2Projection(false),
    })
    const m3 = createWorldM3Controller({
      hudStore,
      getCoordinator: () => coordinator,
      dispatchWorldCommand: spyMove,
      onSyncM2: () => m2.syncM2Projection(false),
      onOpenProfessionMarket: () => m4.openProfessionMarketExclusive(),
    })

    // NPC dialog openProfession opens profession_market and seeds default offers.
    hudStore.setActiveNpcDialog({
      npcId: 'npc_master_metal',
      nameKey: 'npc.master_metal.name',
      dialogKey: 'npc.master_metal.dialog',
      kind: 'open_profession_master',
    })
    const mountedNpc = mountComp(NpcDialogOverlay, {
      dialog: hudStore.activeNpcDialog,
      onClose: () => hudStore.setActiveNpcDialog(null),
      onOpenProfession: m3.openProfessionDrawer,
    })
    ;(mountedNpc.host.querySelector('[data-testid="btn-npc-open-profession"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.activeNpcDialog).toBeNull()
    expect(hudStore.activeM2Drawer).toBe('profession_market')
    expect(hudStore.m4Snapshot?.activeMarketListings.length).toBeGreaterThanOrEqual(2)
    mountedNpc.unmount()

    const mountedPm = mountRender(() =>
      hudStore.m4Snapshot && hudStore.equipment
        ? h(ProfessionMarketPanel, {
            m4Snapshot: hudStore.m4Snapshot,
            equipment: hudStore.equipment,
            m4NowMs: hudStore.m4NowMs,
            statusKey: hudStore.m4StatusKey,
            onAction: m4.handleM4Action,
          })
        : null,
    )
    expect(mountedPm.host.textContent).toContain('0 Thể Lực')

    // Start timed batch job, advance clock past maturity (stops once ready_to_claim), and claim.
    ;(
      mountedPm.host.querySelector('[data-testid="btn-start-job-metal_smelt_iron_ingot"]') as HTMLButtonElement
    ).click()
    await nextTick()
    const jobId = hudStore.m4Snapshot!.professionEconomy.activeJobs[0]!.jobId
    nowMs += 30_000
    coordinator.stepFrame(50)
    m4.syncM4Projection()
    await nextTick()
    const claimBtn = mountedPm.host.querySelector(`[data-testid="btn-claim-job-${jobId}"]`) as HTMLButtonElement
    expect(claimBtn.disabled).toBe(false)
    claimBtn.click()
    await nextTick()
    expect(hudStore.m4Snapshot!.professionEconomy.activeJobs[0]?.status).toBe('claimed')

    // Manual craft deducts 0 Stamina and increments Refined Iron.
    ;(
      mountedPm.host.querySelector('[data-testid="btn-manual-craft-metal_smelt_iron_ingot"]') as HTMLButtonElement
    ).click()
    await nextTick()
    expect(coordinator.getDetachedSlices().player.staminaCurrent).toBe(480)
    expect(coordinator.getDetachedSlices().equipment!.materials.tinh_luyen_thiet).toBeGreaterThanOrEqual(6)

    // Alcohol click by Xuat Gia monk renders localized sect prohibition error banner.
    ;(mountedPm.host.querySelector('[data-testid="btn-consume-my_tuu_ngo_dao"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m4StatusKey).toBe('sects.errors.alcohol_forbidden_by_sect')
    expect(mountedPm.host.querySelector('[data-testid="pm-status-banner"]')?.textContent).toContain('Xuất Gia')

    // Switch to Shared Resource Nodes tab: harvest in-range iron vein and walk toward out-of-range bamboo grove.
    ;(mountedPm.host.querySelector('[data-testid="m4-tab-nodes"]') as HTMLButtonElement).click()
    await nextTick()
    const ironBefore = coordinator.getDetachedSlices().equipment!.materials.quang_sat ?? 0
    ;(
      mountedPm.host.querySelector('[data-testid="btn-harvest-node-node_starter_iron_unlimited"]') as HTMLButtonElement
    ).click()
    await nextTick()
    expect(coordinator.getDetachedSlices().equipment!.materials.quang_sat).toBe(ironBefore + 3)
    ;(
      mountedPm.host.querySelector('[data-testid="btn-harvest-node-node_starter_bamboo_unlimited"]') as HTMLButtonElement
    ).click()
    await nextTick()
    expect(spyMove).toHaveBeenCalledWith(expect.objectContaining({ kind: 'move_to_point' }))
    expect(hudStore.m4StatusKey).toBe('m4.errors.out_of_range')
    expect(coordinator.getDetachedSlices().player.staminaCurrent).toBe(480)

    // Switch to Consignment Market tab, list item, buy seeded listing, and cancel own listing.
    ;(mountedPm.host.querySelector('[data-testid="m4-tab-market"]') as HTMLButtonElement).click()
    await nextTick()
    const beforeCount = hudStore.m4Snapshot!.activeMarketListings.length
    ;(mountedPm.host.querySelector('[data-testid="btn-market-create-listing"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m4Snapshot!.activeMarketListings.length).toBe(beforeCount + 1)
    const ownListing = hudStore.m4Snapshot!.activeMarketListings.find((l) => l.sellerId === 'local_player')!
    ;(
      mountedPm.host.querySelector(`[data-testid="btn-cancel-listing-${ownListing.listingId}"]`) as HTMLButtonElement
    ).click()
    await nextTick()
    expect(hudStore.m4Snapshot!.activeMarketListings.some((l) => l.listingId === ownListing.listingId)).toBe(false)
    ;(mountedPm.host.querySelector('[data-testid="btn-buy-listing-seed_listing_quang_sat"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m4Snapshot!.activeMarketListings.some((l) => l.listingId === 'seed_listing_quang_sat')).toBe(false)
    mountedPm.unmount()
  })

  it('learns an unowned profession on fresh boot via HeartMethodPanel, equips it, and gathers/crafts with 0 Stamina', async () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    let nowMs = 9_000_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })

    const m2 = createWorldM2Controller({
      hudStore,
      getCoordinator: () => coordinator,
      getPhaserHost: () => null,
      isDisposed: () => false,
      onSyncM4: () => m4.syncM4Projection(),
    })
    const m4 = createWorldM4Controller({
      hudStore,
      getCoordinator: () => coordinator,
      dispatchWorldCommand: vi.fn(),
      onAfterMutation: () => m2.syncM2Projection(false),
    })

    m2.syncM2Projection(false)
    m4.syncM4Projection()

    const mountedHm = mountRender(() =>
      hudStore.progression
        ? h(HeartMethodPanel, {
            progression: hudStore.progression,
            equippedCombatKitId: hudStore.equippedCombatKitId,
            playerRealmId: hudStore.activeRealmId,
            playerSectId: hudStore.activeSectId,
            insightPool: hudStore.insightPool,
            projectedCombatExp: hudStore.projectedCombatExp,
            professionExp: hudStore.projectedProfessionExp,
            offlineMaxHours: hudStore.offlineMaxHours,
            cultivationDefs: [],
            combatDefs: [],
            professionDefs: PROFESSION_HEART_METHODS,
            passiveDefs: [],
            professionCooldownDaysLeft: hudStore.professionCooldownDaysLeft,
            onLearnProfession: (id: string) =>
              m4.handleM4Action({ kind: 'profession_learn_method', methodId: id }),
            onEquipProfession: (id: string) =>
              m2.dispatchPanelAction({ kind: 'equip_profession', methodId: id }),
          })
        : null,
    )
    ;(mountedHm.host.querySelector('[data-testid="hm-tab-profession"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mountedHm.host.textContent).toContain('Chưa kích hoạt Tâm Pháp Nghề')

    const learnBtn = mountedHm.host.querySelector(
      '[data-testid="btn-learn-profession-profession_moc_lam_nong"]',
    ) as HTMLButtonElement
    expect(learnBtn).not.toBeNull()
    learnBtn.click()
    await nextTick()

    const equipBtn = mountedHm.host.querySelector(
      '[data-testid="btn-equip-profession-profession_moc_lam_nong"]',
    ) as HTMLButtonElement
    expect(equipBtn).not.toBeNull()
    expect(equipBtn.disabled).toBe(false)
    equipBtn.click()
    await nextTick()
    expect(hudStore.m4Snapshot?.activeProfessionElement).toBe('wood')
    expect(mountedHm.host.textContent).not.toContain('Chưa kích hoạt Tâm Pháp Nghề')

    // Walk in range of bamboo grove and harvest + craft with strictly 0 Stamina.
    const bambooNode = coordinator
      .getM4Snapshot()
      .zoneResourceNodes.find((n) => n.nodeId === 'node_starter_bamboo_unlimited')!
    coordinator.dispatchCommand({ kind: 'move_to_point', point: { ...bambooNode.position } })
    for (let i = 0; i < 140; i += 1) {
      nowMs += 50
      coordinator.stepFrame(50)
    }
    const harvestRes = m4.handleM4Action({
      kind: 'world_harvest_node',
      nodeId: 'node_starter_bamboo_unlimited',
    })
    expect(harvestRes.ok).toBe(true)
    const craftRes = m4.handleM4Action({
      kind: 'profession_manual_craft',
      recipeId: 'wood_log_bamboo_lumber',
      minigameScore01: 0.9,
    })
    expect(craftRes.ok).toBe(true)
    expect(coordinator.getDetachedSlices().player.staminaCurrent).toBe(480)
    expect(coordinator.getDetachedSlices().equipment!.materials.go_than).toBeGreaterThanOrEqual(2)
    mountedHm.unmount()
  })
})
