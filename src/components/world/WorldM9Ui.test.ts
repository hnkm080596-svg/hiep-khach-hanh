// @vitest-environment jsdom
import * as THREE from 'three'
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { CombatDefeatTelemetry } from '@/core/world-combat/CombatDefeatTelemetry'
import { DU_TIEN_DAO_ZONE_DEF } from '@/data/maps/duTienDaoZoneManifest'
import { Ws3dHoverHighlightController } from '@/game/ws3d/ws3dHoverHighlight'
import { buildZoneInteractiveMarkers } from '@/game/ws3d/ws3dInteractiveMarkers'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useTooltip } from '@/composables/useTooltip'
import { useWorldHudStore } from '@/stores/worldHudStore'
import CombatDefeatReportCard from './CombatDefeatReportCard.vue'
import RelayTravelModal from './RelayTravelModal.vue'
import { createWorldViewportControllers } from './createWorldViewportControllers'
import { buildSonHaDoMapLayout } from './worldMapTravelLayout'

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

describe('M9 UX UI: 0-Tab Son Ha Do World Map and Combat Defeat Telemetry Card', () => {
  it('renders 11 public Wave 1 landmarks on unified 0-tab Son Ha Do without tabs, self-teleport, or Guiding Wind triggers', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()

    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore()
    const vanTeSlices = coordinator.getDetachedSlices()
    vanTeSlices.world.currentZoneId = 'tieu_vien_gia_vien'
    vanTeSlices.world.unlockedZoneIds = ['tieu_vien_gia_vien', 'town_gia_hung']
    vanTeSlices.world.unlockedRelayStationIds = ['relay_tieu_vien_gia_vien']
    expect(coordinator.restoreAndSettle({ version: 3, savedAtMs: 1_700_000_000_000, slices: vanTeSlices }, 1_700_000_000_000).restored).toBe(true)
    const initialSnap = coordinator.getSnapshot()
    expect(initialSnap.zoneId).toBe('tieu_vien_gia_vien')

    const { content: tooltipContent, hideTooltip } = useTooltip()
    hideTooltip()

    const setWindSpy = vi.fn()
    const dispatchSpy = vi.fn()
    const teleportedZones: string[] = []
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

    const relayModal = mountReactive(RelayTravelModal, {
      travelZones: coordinator.listResolvedTravelZones(),
      unlockedRelayIds: coordinator.getDetachedSlices().world.unlockedRelayStationIds,
      unlockedZoneIds: [initialSnap.zoneId, 'town_gia_hung'],
      currentZoneId: initialSnap.zoneId,
      satKhi: 0,
      redNameRelayExempt: false,
      onTeleportZone: (zoneId: string) => teleportedZones.push(zoneId),
    })

    // Zero legacy relay/boat tabs; all 11 Wave 1 zones are visible while secret story zones stay hidden.
    expect(relayModal.host.querySelector('[data-testid="relay-harbor-mode-tabs"]')).toBeNull()
    expect(relayModal.host.querySelector('[data-testid="btn-relay-mode-relay"]')).toBeNull()
    expect(relayModal.host.querySelector('[data-testid="btn-relay-mode-boat"]')).toBeNull()
    expect(relayModal.host.querySelector('[data-testid="map-node-zone-town_hac_thuy"]')).not.toBeNull()
    expect(relayModal.host.querySelector('[data-testid="map-node-zone-sect_dao_hoa_dao"]')).toBeNull()
    expect(relayModal.host.querySelector('[data-testid="map-node-zone-dao_hiep_khach"]')).toBeNull()
    expect(relayModal.host.querySelector('[data-testid^="btn-guide-zone-"]')).toBeNull()

    const currentPin = relayModal.host.querySelector(`[data-testid="map-node-zone-${initialSnap.zoneId}"]`) as HTMLButtonElement
    expect(currentPin.disabled).toBe(true)

    // Hovering wrapper around disabled cross-sea pin triggers explanatory tooltip even while button is disabled.
    const lockedLacDuongPin = relayModal.host.querySelector('[data-testid="map-node-zone-town_lac_duong"]') as HTMLButtonElement
    const lockedLacDuongSlot = relayModal.host.querySelector('[data-testid="map-pin-slot-town_lac_duong"]') as HTMLElement
    expect(lockedLacDuongPin.disabled).toBe(true)
    lockedLacDuongSlot.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }))
    expect(tooltipContent.value?.description).toBe(viLocale.relay.errors.island_requires_boat_travel)
    lockedLacDuongSlot.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }))

    // Clicking a reachable sea pin opens anchored popover locally without Guiding Wind or auto-walk.
    ;(relayModal.host.querySelector('[data-testid="map-node-zone-town_gia_hung"]') as HTMLButtonElement).click()
    await nextTick()
    expect(relayModal.host.querySelector('[data-testid="map-node-popover"]')).not.toBeNull()
    controllers.selectGuidingTarget('town_gia_hung')
    expect(hudStore.guidedZoneId).toBe('town_gia_hung')
    expect(dispatchSpy).not.toHaveBeenCalled()
    expect(setWindSpy).toHaveBeenLastCalledWith({ x: 757, y: 1787 })

    ;(relayModal.host.querySelector('[data-testid="btn-confirm-map-travel"]') as HTMLButtonElement).click()
    expect(teleportedZones).toEqual(['town_gia_hung'])
    relayModal.unmount()

    // Foothill self-relay guard: standing at foot_thieu_lam must not treat sect_tung_son_thieu_lam as a clickable relay.
    const footLayout = buildSonHaDoMapLayout({
      travelZones: coordinator.listResolvedTravelZones(),
      unlockedRelayIds: new Set(['relay_foot_thieu_lam']),
      currentZoneId: 'foot_thieu_lam',
      satKhi: 0,
      redNameRelayExempt: false,
      convoyLocked: false,
      inCombat: false,
    })
    const sectNodeFromFoot = footLayout.nodes.find((n) => n.zoneId === 'sect_tung_son_thieu_lam')
    expect(sectNodeFromFoot?.canTravel).toBe(false)
    expect(sectNodeFromFoot?.isDisabled).toBe(true)
    expect(sectNodeFromFoot?.disabledReasonKey).toBe('relay.errors.already_in_zone')

    const intlifyWarns = warnSpy.mock.calls.filter((args) =>
      String(args[0] ?? '').includes('[intlify]'),
    )
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })

  it('aligns Relay_StoneStele hit targets and highlights multi-part boat meshes coherently', () => {
    const zoneGroup = new THREE.Group()
    const steleGroup = new THREE.Group()
    steleGroup.name = 'Relay_StoneStele'
    steleGroup.position.set(1.5, 1.9, 2.0)
    const steleMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial())
    steleMesh.userData.ws3dMeshSlot = 'cm_relay_stone_stele'
    steleGroup.add(steleMesh)
    zoneGroup.add(steleGroup)

    const rqSteleGroup = new THREE.Group()
    rqSteleGroup.name = 'Stele_RQ_COM_02'
    rqSteleGroup.position.set(0.1, 0, 0.1)
    zoneGroup.add(rqSteleGroup)

    const boatGroup = new THREE.Group()
    boatGroup.name = 'SW_Sampan_Boat'
    const hullMesh = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 4), new THREE.MeshStandardMaterial())
    hullMesh.userData = { interactiveKind: 'boat', targetId: 'SW_Sampan_Boat' }
    const canopyMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial())
    canopyMesh.userData = { interactiveKind: 'boat', targetId: 'SW_Sampan_Boat' }
    boatGroup.add(hullMesh, canopyMesh)
    zoneGroup.add(boatGroup)

    const disposables: { dispose: () => void }[] = []
    const mapper = {
      pxPerMeterX: 43.313,
      pxPerMeterZ: 26.854,
      coreToWorldXZ: () => ({ wx: 0, wz: 0 }),
      worldXZToCore: () => ({ x: 0, y: 0 }),
    }
    const markers = buildZoneInteractiveMarkers(
      zoneGroup,
      DU_TIEN_DAO_ZONE_DEF,
      [],
      () => 0,
      disposables,
      mapper,
      [{ id: 'SW_Sampan_Boat', wx: -5, wy: 0, wz: 5 }],
    )
    const relayMarker = markers.find(
      (m) => (m.userData as { interactiveKind?: string }).interactiveKind === 'relay',
    )
    expect(relayMarker).toBeDefined()
    expect(relayMarker!.position.x).toBeCloseTo(1.5, 4)
    expect(relayMarker!.position.z).toBeCloseTo(2.0, 4)

    const hoverCtrl = new Ws3dHoverHighlightController()
    const domStub = { style: { cursor: '' } }
    const origHullMat = hullMesh.material
    const origCanopyMat = canopyMesh.material
    const fakeRaycaster = {
      intersectObjects: () => [{ object: hullMesh }],
    } as unknown as THREE.Raycaster
    hoverCtrl.updateFromRaycast(domStub, fakeRaycaster, [hullMesh, canopyMesh], true)
    expect(hullMesh.material).not.toBe(origHullMat)
    expect(canopyMesh.material).not.toBe(origCanopyMat)
    hoverCtrl.clear(domStub)
    expect(hullMesh.material).toBe(origHullMat)
    expect(canopyMesh.material).toBe(origCanopyMat)

    steleMesh.geometry.dispose()
    ;(steleMesh.material as THREE.Material).dispose()
    hullMesh.geometry.dispose()
    ;(origHullMat as THREE.Material).dispose()
    canopyMesh.geometry.dispose()
    ;(origCanopyMat as THREE.Material).dispose()
    for (const d of disposables) d.dispose()
  })

  it('renders normalized [0..100] CombatDefeatReportCard scores without drawer shortcut buttons and dismisses cleanly', async () => {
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
      sourceId: 'boss_wild_truc_lam',
      sourceSkillId: 'tm_tam_ma_kiem_tram',
      damageTaken: 90,
      isTelegraph: true,
      dodged: false,
      timestampMs: 1020,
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

    let dismissed = false
    const defeatCard = mountReactive(CombatDefeatReportCard, {
      report,
      onDismiss: () => {
        dismissed = true
      },
    })

    const cardText = defeatCard.host.textContent ?? ''
    expect(defeatCard.host.querySelector('[data-testid="combat-defeat-telemetry-card"]')).not.toBeNull()
    expect(cardText).toContain(viLocale.world.roadHiemDia)
    expect(cardText).toContain(viLocale.enemies.boss_tam_ma_tong_su.eliteName)
    expect(cardText).toContain(viLocale.ux.defeatReport.tiers.boss)
    expect(cardText).toContain(viLocale.enemySkills.tm_tam_ma_kiem_tram.name)
    expect(cardText).toContain(viLocale.enemies.son_tac_bc003.eliteName)
    expect(cardText).toContain(viLocale.ux.defeatReport.tiers.elite)
    expect(cardText).not.toContain('boss_tam_ma_tong_su:boss')
    expect(cardText).not.toContain('tm_tam_ma_kiem_tram')
    expect(cardText).not.toContain('son_tac_bc003:elite')
    expect(cardText).not.toContain(viLocale.ux.defeatReport.unknownSkill)
    for (const cat of ['telegraph_avoidance', 'qi_management', 'defensive_gear', 'crowd_control']) {
      const row = defeatCard.host.querySelector(`[data-testid="defeat-score-${cat}"]`)
      expect(row?.textContent).toContain(`${report.scores[cat as keyof typeof report.scores]}/100`)
    }
    expect(defeatCard.host.querySelector('[data-testid^="btn-defeat-open-"]')).toBeNull()

    const dismissBtn = defeatCard.host.querySelector('[data-testid="btn-dismiss-defeat-report"]') as HTMLButtonElement
    expect(dismissBtn.tagName).toBe('BUTTON')
    dismissBtn.click()
    await nextTick()
    expect(dismissed).toBe(true)
    defeatCard.unmount()

    const vueOrIntlifyWarns = warnSpy.mock.calls.filter((args) => {
      const msg = String(args[0] ?? '')
      return msg.includes('[intlify]') || msg.includes('[Vue warn]')
    })
    expect(vueOrIntlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })

  it('resolves synthesized ranged_shot, aura_, phase2_shockwave, and worldBosses IDs without unknownSkill fallback', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const telemetry = new CombatDefeatTelemetry()
    telemetry.recordDamageTaken({
      sourceId: 'mob_ranged_1',
      sourceSkillId: 'am_khi_thu_giang_ho_ranged_shot',
      damageTaken: 500,
      isTelegraph: false,
      dodged: false,
      timestampMs: 1000,
    })
    telemetry.recordDamageTaken({
      sourceId: 'boss_fire_1',
      sourceSkillId: 'boss_gold_fire:aura_phan_chan',
      damageTaken: 420,
      isTelegraph: false,
      dodged: false,
      timestampMs: 1020,
    })
    telemetry.recordDamageTaken({
      sourceId: 'boss_wild_truc_lam',
      sourceSkillId: 'boss_tam_ma_tong_su:phase2_shockwave',
      damageTaken: 380,
      isTelegraph: true,
      dodged: false,
      timestampMs: 1040,
    })
    const report = telemetry.buildDefeatReport({
      zoneId: 'road_hiem_dia_tay_nam',
      playerMaxHp: 200,
      defeatedAtMs: 1500,
    })

    const defeatCard = mountReactive(CombatDefeatReportCard, {
      report,
      onDismiss: () => undefined,
    })
    await nextTick()

    const cardText = defeatCard.host.textContent ?? ''
    expect(cardText).toContain(viLocale.enemies.am_khi_thu_giang_ho.name)
    expect(cardText).toContain(viLocale.enemies.hostile_projectile.name)
    expect(cardText).toContain(viLocale.worldBosses.boss_gold_fire.name)
    expect(cardText).toContain(viLocale.auras.phan_chan.name)
    expect(cardText).toContain(viLocale.enemies.boss_tam_ma_tong_su.name)
    expect(cardText).toContain(viLocale.enemySkills.boss_phase2_shockwave.name)
    expect(cardText).not.toContain(viLocale.ux.defeatReport.unknownSkill)
    expect(cardText).not.toContain('am_khi_thu_giang_ho_ranged_shot')
    expect(cardText).not.toContain('boss_gold_fire:aura_phan_chan')
    expect(cardText).not.toContain('boss_tam_ma_tong_su:phase2_shockwave')
    defeatCard.unmount()

    const vueOrIntlifyWarns = warnSpy.mock.calls.filter((args) => {
      const msg = String(args[0] ?? '')
      return msg.includes('[intlify]') || msg.includes('[Vue warn]')
    })
    expect(vueOrIntlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })
})
