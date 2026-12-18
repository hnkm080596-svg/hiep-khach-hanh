// @vitest-environment jsdom
// UI verification suite for Pass 2B-2 pillars:
// #16 IslandStationModal layer0BaseStats/weaponMasteries parity, #13 SectPanel lock + rejoinCooldownUntilMs > nowMs,
// #7 parked NPC M3 controller routing, and #8 OutfitWardrobeTab recentPulls order + JiangHuChroniclePanel lock.

import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import JiangHuChroniclePanel from '@/components/jianghu/JiangHuChroniclePanel.vue'
import OutfitWardrobeTab from '@/components/jianghu/OutfitWardrobeTab.vue'
import SectPanel from '@/components/sect/SectPanel.vue'
import CharacterCreationTalentCard from '@/components/onboarding/CharacterCreationTalentCard.vue'
import BreweryFishingSilkStationPanel from '@/components/world/BreweryFishingSilkStationPanel.vue'
import IslandStationModal from '@/components/world/IslandStationModal.vue'
import RelayTravelModal from '@/components/world/RelayTravelModal.vue'
import { createWorldM3Controller } from '@/components/world/useWorldM3Controller'
import { HAC_THUY_TOWN_DEF } from '@/data/maps/hacThuyZoneManifest'
import { GIA_HUNG_TOWN_DEF } from '@/data/maps/giaHungZoneManifest'
import { ROAD_SO_CAP_ZONE_DEF } from '@/data/maps/roadSoCapZoneManifest'
import { STARTER_ZONE_DEF } from '@/data/maps/starterZoneManifest'
import { LocalOutfitGachaRpc } from '@/core/cosmetic/LocalOutfitGachaRpc'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { UNIT_STATS_MODULE_ID } from '@/core/stats/UnitStatsModule'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'

function mountReactive(component: Component, propsObj: Record<string, unknown>) {
  const i18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi: viLocale, en } })
  const host = document.createElement('div')
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, state) }).use(i18n)
  app.mount(host)
  return {
    host,
    state,
    unmount: () => app.unmount(),
  }
}

describe('Pass 2B-2 Wuxia v3.2 UI Contracts', () => {
  it('#16 IslandStationModal reads live layer0BaseStats & layer0WeaponMasteries matching DuongThanhSystem 1:1', () => {
    const wallMs = 1_760_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    coord.bootOrRestore()
    coord.dispatchKernelCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'train_layer0_stat',
      payload: { statKey: 'genGu', delta: 5 },
    })
    const v3 = coord.exportV3UiContracts()
    const layer0 = v3.unitStats.layer0Summary as {
      layer0BaseStats: Record<string, number>
      layer0SubCap: number
    }
    const expectedGenGu = Math.floor(layer0.layer0BaseStats.genGu ?? 0)
    const expectedCap = layer0.layer0SubCap

    const modal = mountReactive(IslandStationModal, {
      spotId: 'drill_nganh_cong',
      v3Contracts: v3,
      equipment: coord.getDetachedSlices().equipment,
      nowMs: wallMs,
      statusKey: null,
    })
    expect(modal.host.textContent).toContain(`${expectedGenGu}/${expectedCap}`)
    modal.unmount()
  })

  it('#13 SectPanel enforces rejoinCooldownUntilMs > nowMs cleanly and renders Chua Mo for 3 locked sects', async () => {
    const wallMs = 1_760_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    coord.bootOrRestore()
    const atShaolin = coord.getDetachedSlices()
    atShaolin.world.currentZoneId = 'sect_tung_son_thieu_lam'
    atShaolin.sect!.rejoinCooldownUntilMs = wallMs + 60_000
    coord.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: atShaolin }, wallMs)

    const panel = mountReactive(SectPanel, {
      sectSnapshot: coord.getSectStateSnapshot(),
      progression: coord.getDetachedSlices().progression,
      currentZoneId: 'sect_tung_son_thieu_lam',
      nowMs: wallMs,
      onAction: () => {},
    })
    // Cooldown active -> enroll disabled.
    expect(panel.host.querySelector<HTMLButtonElement>('[data-testid="btn-enroll-thieu_lam"]')?.disabled).toBe(true)
    // Advance nowMs past rejoinCooldownUntilMs -> enroll enabled!
    panel.state.nowMs = wallMs + 120_000
    await nextTick()
    expect(panel.host.querySelector<HTMLButtonElement>('[data-testid="btn-enroll-thieu_lam"]')?.disabled).toBe(false)

    // Locked sects are greyed out + disabled with "Chua Mo" badge and refuse switching away from the live sect.
    for (const lockedSectId of ['ngu_doc', 'dao_hoa_dao', 'cai_bang'] as const) {
      const lockedBtn = panel.host.querySelector<HTMLButtonElement>(`[data-testid="sect-card-${lockedSectId}"]`)
      expect(lockedBtn?.disabled).toBe(true)
      expect(panel.host.querySelector(`[data-testid="sect-coming-soon-${lockedSectId}"]`)?.textContent?.trim()).toBe(
        'Chưa Mở',
      )
    }
    panel.host.querySelector<HTMLButtonElement>('[data-testid="sect-card-ngu_doc"]')?.click()
    await nextTick()
    expect(
      panel.host.querySelector<HTMLElement>('[data-testid="sect-intro-showcase"]')?.getAttribute('data-sect-theme'),
    ).toBe('thieu_lam')
    panel.unmount()
  })

  it('#7 useWorldM3Controller routes clean world services directly and parks beggar_intel/magistrate NPCs with toast', () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const wallMs = 1_760_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    coord.bootOrRestore()

    const lacDuong = coord.getResolvedWorldZone('town_lac_duong')!
    const beggar = lacDuong.npcPlacements!.find((n) => n.role === 'beggar_intel')!
    const forgeMaster = lacDuong.npcPlacements!.find((n) => n.npcId === 'npc_lac_duong_master_metal')!
    const seeded = coord.getDetachedSlices()
    seeded.world.currentZoneId = 'town_lac_duong'
    seeded.world.unlockedZoneIds.push('town_lac_duong')
    seeded.world.position = { ...beggar.position }
    coord.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: seeded }, wallMs)

    const m3 = createWorldM3Controller({
      hudStore,
      getCoordinator: () => coord,
      onSyncM2: () => {},
    })

    // Parked beggar_intel sets toast and never opens unfinished NPC dialog.
    m3.handleNpcInteract(beggar.npcId)
    expect(hudStore.activeNpcDialog).toBeNull()
    expect(hudStore.travelToastKey).toBe('npc.parkedServiceHint')

    // Canonical 5-Port service NPC (profession_master -> Lo Ren) opens NpcDialogOverlay first, then Port 5 opens cong_tuong_forge.
    const atForge = coord.getDetachedSlices()
    atForge.world.position = { ...forgeMaster.position }
    coord.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: atForge }, wallMs)
    m3.handleNpcInteract(forgeMaster.npcId)
    expect(hudStore.activeNpcDialog?.npcId).toBe(forgeMaster.npcId)
    expect(hudStore.activeNpcDialog?.kind).toBe('open_profession_master')
    m3.openProfessionDrawer()
    expect(hudStore.activeNpcDialog).toBeNull()
    expect(hudStore.activeM2Drawer).toBe('cong_tuong_forge')
  })

  it('#8 OutfitWardrobeTab displays recentPulls newest-first and JiangHuChroniclePanel locks wardrobe tab by default', async () => {
    const wallMs = 1_760_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
      random: () => 0.4,
    })
    coord.bootOrRestore()
    const seeded = coord.getDetachedSlices()
    seeded.wuxiaContent!.cosmeticGacha.outfitTokens = 10
    coord.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: seeded }, wallMs)
    expect(coord.performM5Action({ kind: 'gacha_pull', count: 1 })).toEqual({
      ok: false,
      reason: 'wardrobe_gacha_locked',
    })

    // Verify dormant OutfitWardrobeTab still sorts recentPulls newest-first on snapshot preview.
    const previewSnap = coord.getM5Snapshot()
    const rpc = new LocalOutfitGachaRpc()
    for (let i = 0; i < 3; i += 1) {
      expect(rpc.pullOutfits({ count: 1, nowMs: wallMs + i, wuxiaSlice: previewSnap.wuxiaContent, roll01: () => 0.4 }).ok).toBe(true)
    }

    const tab = mountReactive(OutfitWardrobeTab, {
      m5Snapshot: previewSnap,
      onAction: vi.fn(),
    })
    const pullTexts = [...tab.host.querySelectorAll('[data-testid="gacha-recent-pulls"] .pull-chip')].map(
      (el) => el.textContent?.trim() ?? '',
    )
    expect(pullTexts[0]).toContain('#3')
    expect(pullTexts[1]).toContain('#2')
    expect(pullTexts[2]).toContain('#1')
    tab.unmount()

    const chronicle = mountReactive(JiangHuChroniclePanel, {
      m5Snapshot: coord.getM5Snapshot(),
      currentZoneId: 'tieu_vien_gia_vien',
      playerRealmId: 'postnatal',
      playerSectId: null,
      marketSlotBonus: 0,
      nowMs: wallMs,
      onAction: vi.fn(),
    })
    expect(chronicle.host.querySelector('[data-testid="btn-trigger-encounter"]')).toBeNull()
    chronicle.host.querySelector<HTMLButtonElement>('[data-testid="m5-tab-wardrobe"]')?.click()
    await nextTick()
    expect(chronicle.host.querySelector('[data-testid="wardrobe-locked-placeholder"]')).not.toBeNull()
    expect(chronicle.host.querySelector('[data-testid="wardrobe-locked-badge"]')?.textContent?.trim()).toBe('Chưa Mở')
    chronicle.unmount()
  })

  it('renders Shaolin precept lock badges on Brewery/Fishing, vegetarian recipes, and omits spoiler Wu Xing warnings', async () => {
    const creationCard = mountReactive(CharacterCreationTalentCard, { originId: 'vo_gia' })
    expect(creationCard.host.querySelector('[data-testid="creation-wuxing-tradeoff-warning"]')).toBeNull()
    creationCard.unmount()

    const coord = new SessionCoordinator()
    coord.bootOrRestore()
    const slices = coord.getDetachedSlices()
    slices.equipment!.materials.ruou_thieu_dao_tu = 1
    slices.equipment!.materials.com_chay_tinh_tam = 1
    slices.equipment!.materials.ca_chep_thanh_giang = 1

    const brewery = mountReactive(BreweryFishingSilkStationPanel, {
      spotId: 'art_tuu_nghe',
      tuuNgheScore: 25,
      activityEnergy: 240,
      equipment: slices.equipment,
      foodStatGained: 0,
      blocksAlcoholConsumables: true,
      blocksMeatConsumables: true,
    })
    expect(brewery.host.querySelector('[data-testid="brewery-alcohol-precept-warn"]')).not.toBeNull()
    expect(brewery.host.querySelector('[data-testid="veg-recipe-recipe_com_chay_tinh_tam"]')).not.toBeNull()
    expect(brewery.host.querySelector<HTMLButtonElement>('[data-testid="btn-consume-item-ruou_thieu_dao_tu"]')?.disabled).toBe(true)
    expect(brewery.host.querySelector<HTMLButtonElement>('[data-testid="btn-consume-item-com_chay_tinh_tam"]')?.disabled).toBe(false)
    brewery.unmount()

    const fishing = mountReactive(BreweryFishingSilkStationPanel, {
      spotId: 'art_cau_ca',
      tuuNgheScore: 25,
      activityEnergy: 240,
      equipment: slices.equipment,
      foodStatGained: 0,
      blocksAlcoholConsumables: true,
      blocksMeatConsumables: true,
    })
    expect(fishing.host.querySelector('[data-testid="fishing-meat-precept-warn"]')).not.toBeNull()
    expect(fishing.host.querySelector('[data-testid="precept-lock-meat-ca_chep_thanh_giang"]')).not.toBeNull()
    expect(fishing.host.querySelector<HTMLButtonElement>('[data-testid="btn-eat-fish-ca_chep_thanh_giang"]')?.disabled).toBe(true)
    fishing.unmount()

    const readingModal = mountReactive(IslandStationModal, {
      spotId: 'drill_doc_sach',
      v3Contracts: coord.exportV3UiContracts(),
      equipment: slices.equipment,
      nowMs: 1000,
      statusKey: null,
    })
    expect(readingModal.host.querySelector('[data-testid="reading-wuxing-tradeoff-warning"]')).toBeNull()
    readingModal.unmount()

    const relayModal = mountReactive(RelayTravelModal, {
      travelZones: [STARTER_ZONE_DEF, GIA_HUNG_TOWN_DEF, ROAD_SO_CAP_ZONE_DEF, HAC_THUY_TOWN_DEF],
      unlockedRelayIds: ['relay_thanh_phong_nam_mon', 'relay_town_gia_hung', 'relay_road_so_cap', 'relay_town_hac_thuy'],
      unlockedZoneIds: [STARTER_ZONE_DEF.id, GIA_HUNG_TOWN_DEF.id, ROAD_SO_CAP_ZONE_DEF.id, HAC_THUY_TOWN_DEF.id],
      currentZoneId: GIA_HUNG_TOWN_DEF.id,
      satKhi: 0,
      redNameRelayExempt: false,
      convoyLocked: false,
      mode: 'relay',
    })
    expect(relayModal.host.querySelector('[data-testid="relay-toll-badge-relay_thanh_phong_nam_mon"]')).toBeNull()
    expect(relayModal.host.querySelector('[data-testid="relay-toll-badge-relay_road_so_cap"]')).toBeNull()
    expect(relayModal.host.querySelector('[data-testid="relay-toll-badge-relay_town_hac_thuy"]')).toBeNull()
    expect(relayModal.host.querySelector('.toll-pill')).toBeNull()
    expect(relayModal.host.querySelector<HTMLButtonElement>('[data-testid="btn-travel-relay-relay_road_so_cap"]')?.disabled).toBe(false)
    ;(relayModal.host.querySelector('[data-testid="map-node-zone-road_so_cap_giang_nam"]') as HTMLButtonElement).click()
    await nextTick()
    expect(relayModal.host.querySelector('[data-testid="map-node-popover"]')).not.toBeNull()
    expect(relayModal.host.querySelector('[data-testid="map-popover-toll"]')).toBeNull()
    expect(relayModal.host.querySelector('.toll-pill')).toBeNull()

    relayModal.state.convoyLocked = true
    await nextTick()
    expect(relayModal.host.querySelector('[data-testid="relay-convoy-lock-banner"]')).not.toBeNull()
    expect(relayModal.host.querySelector<HTMLButtonElement>('[data-testid="btn-travel-relay-relay_thanh_phong_nam_mon"]')?.disabled).toBe(true)
    expect(relayModal.host.querySelector<HTMLButtonElement>('[data-testid="btn-travel-relay-relay_road_so_cap"]')?.disabled).toBe(true)
    expect(relayModal.host.querySelector<HTMLButtonElement>('[data-testid="btn-travel-relay-relay_town_hac_thuy"]')?.disabled).toBe(true)
    relayModal.unmount()
  })
})
