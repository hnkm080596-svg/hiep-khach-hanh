// Unit tests for Wave 1B hero interaction clips, 6-weapon Dien Vo Truong Overhead Vo Y, and unified [E]/click triggers.

import * as THREE from 'three'
import { ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { SCHEDULED_ENCOUNTER_BY_ID } from '@/core/world/WorldScheduleSystem'
import { SHARED_WORLD_RESOURCE_NODES } from '@/data/professions/wuXingWorldNodes'
import { createWorldM5Controller } from '@/components/world/useWorldM5Controller'
import { createWorldViewportInputHandlers } from '@/components/world/useWorldViewportHotkeys'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import { createSharedDiegeticMaterials } from './ws3dDiegeticWorldProps'
import { Ws3dHoverHighlightController, registerHoverHighlightTarget } from './ws3dHoverHighlight'
import {
  HERO_MORTAL_AUTH_PACK_ID,
  resolveHeroMortalSheetClip,
} from './ws3dHeroSheetResolver'
import {
  resolveDrillDienVoOverheadWeaponKind,
  resolveEncounterSpotHeroClip,
  resolveResourceNodeHeroClip,
  Ws3dDrillVoYPulseController,
  Ws3dHeroActionTriggerController,
} from './ws3dHeroActionTrigger'
import { CANONICAL_MAI_HOA_THUNG_POSTS, resolveHeroStationChoreographyFrame } from './ws3dStationChoreography'
import { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { Ws3dOverheadWeaponVfxController } from './ws3dVfxOverheadWeapon'

function makePlayer(overrides: Partial<WorldActorVisualState> = {}): WorldActorVisualState {
  return {
    id: 'player',
    kind: 'player',
    templateId: 'vo_mon_nam',
    spritePackId: HERO_MORTAL_AUTH_PACK_ID,
    displayName: 'Pham Nhan',
    x: 0,
    y: 0,
    facing: 'south',
    pose: 'idle',
    hp: 500,
    maxHp: 500,
    mp: 120,
    maxMp: 120,
    ward: 0,
    earthArmor: 0,
    alive: true,
    moveSpeedPxPerSec: 180,
    isMoving: false,
    isResting: false,
    isSelectedTarget: false,
    hitFlashRemainingMs: 0,
    activeSeals: [],
    inCombat: false,
    equippedWeaponType: 'sword',
    mountTier: 2,
    ...overrides,
  }
}

describe('ws3dHeroActionTrigger & Wave 1B hero interaction clips', () => {
  it('resolves resource node, encounter spot, and 6-weapon Dien Vo Truong clips with clean timer cancellation', () => {
    const herbNode = SHARED_WORLD_RESOURCE_NODES.find((n) => n.nodeId === 'node_starter_spring_unlimited')!
    const oreNode = SHARED_WORLD_RESOURCE_NODES.find((n) => n.nodeId === 'node_starter_iron_unlimited')!
    const woodNode = SHARED_WORLD_RESOURCE_NODES.find((n) => n.nodeId === 'node_road_timber_unlimited')!
    const crateNode = SHARED_WORLD_RESOURCE_NODES.find((n) => n.nodeId === 'node_gia_hung_escort_post_unlimited')!

    expect(resolveResourceNodeHeroClip(herbNode).clipName).toBe('art_trong_duoc')
    expect(resolveResourceNodeHeroClip(oreNode).clipName).toBe('art_khai_khoang')
    expect(resolveResourceNodeHeroClip(woodNode).clipName).toBe('woodcut')
    expect(resolveResourceNodeHeroClip(crateNode).clipName).toBe('open_chest')

    expect(resolveEncounterSpotHeroClip('lantern_npc').clipName).toBe('bow')
    expect(resolveEncounterSpotHeroClip('herb_cache').clipName).toBe('open_chest')
    expect(resolveEncounterSpotHeroClip('ore_vein').clipName).toBe('open_chest')
    expect(resolveEncounterSpotHeroClip('scroll_stele').clipName).toBe('read_scroll_stand')

    const ctrl = new Ws3dHeroActionTriggerController()
    ctrl.trigger('open_chest', 1.2)
    expect(ctrl.getSeq()).toBe(1)
    // 1-frame residual deceleration right after stop_move does NOT prematurely wipe the clip.
    expect(ctrl.step(0.016, false, true)).toBe('open_chest')
    expect(ctrl.step(0.5, false, false)).toBe('open_chest')
    // Post-settle movement or explicit cancel immediately stops the clip.
    expect(ctrl.step(0.016, false, true)).toBeNull()
    ctrl.trigger('woodcut', 1.2)
    expect(ctrl.step(0.1, true)).toBeNull()
    expect(ctrl.getActiveClip()).toBeNull()

    // Triggered action clip dismounts hero_mortal_auth cleanly while standing still.
    const sheetRes = resolveHeroMortalSheetClip({
      player: makePlayer({ mountTier: 2 }),
      poseKey: 'idle',
      heroIsMoving: false,
      lowHpInjured: false,
      choreoClipOverride: undefined,
      fishingState: null,
      activeStationSpotId: null,
      mountToggleEnabled: true,
      activeWeather: 'clear',
      nightFactor: 0,
      triggeredActionClip: 'open_chest',
    })
    expect(sheetRes.clipName).toBe('open_chest')
    expect(sheetRes.isMounted).toBe(false)
  })

  it('pulses Overhead Vo Y calligraphy across all 6 Dien Vo Truong weapon drills', () => {
    const pulse = new Ws3dDrillVoYPulseController()
    const bank = new Ws3dVfxAssetBank(null)
    const overhead = new Ws3dOverheadWeaponVfxController(bank)
    const pairs = [
      ['drill_weapon_quyen', 'fist'],
      ['drill_weapon_kiem', 'sword'],
      ['drill_weapon_dao', 'saber'],
      ['drill_weapon_con', 'staff'],
      ['drill_weapon_amkhi', 'hidden_weapon'],
      ['drill_weapon_amluat', 'flute'],
    ] as const

    for (const [clip, expectedKind] of pairs) {
      expect(resolveDrillDienVoOverheadWeaponKind(clip, null)).toBe(expectedKind)
      const triggered = pulse.step(0.016, clip, null)
      expect(triggered).toBe(expectedKind)
      expect(overhead.triggerDrillStamp(triggered!)).toBe(true)
      expect(overhead.getActiveCount()).toBe(1)
    }
    // Non-drill clip resets cadence cleanly.
    expect(pulse.step(0.016, 'idle', null)).toBeNull()
    overhead.dispose()
    bank.dispose()
  })

  it('triggers matching hero action clips across BOTH click and [E] hotkey for resource nodes and encounter spots', () => {
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore()
    const triggered: Array<{ clip: string; dur?: number }> = []
    const hostStub: Partial<MountedPhaserHost> = {
      getEnvironmentState: () => ({ timeOfDay: 'night', weather: 'clear', season: 'summer' }),
      getSimulationEnvironmentState: () => ({ timeOfDay: 'auto', weather: 'clear', season: 'summer' }),
      setGuidingWindTarget: vi.fn(),
      triggerGuidingWindPulse: vi.fn(() => true),
      dispatchCommand: vi.fn(),
      triggerHeroActionClip: (clip, dur) => {
        triggered.push({ clip, dur })
      },
    }

    const hudStub = {
      m4Snapshot: { zoneResourceNodes: SHARED_WORLD_RESOURCE_NODES },
      activeM2Drawer: null,
      selectedTarget: null,
      collisionDebugVisible: false,
      offlineReport: null,
      activeNpcDialog: null,
      relayModalOpen: false,
      settingsDrawerOpen: false,
      activeIslandStationSpotId: null,
      escortModalOpen: false,
      mountModalOpen: false,
      setM5StatusKey: vi.fn(),
      syncM5State: vi.fn(),
      applySnapshot: vi.fn(),
      bumpStatusChannelSeq: vi.fn(),
      setCollisionDebugVisible: vi.fn(),
      setActiveM2Drawer: vi.fn(),
      setRelayModalOpen: vi.fn(),
      setSettingsDrawerOpen: vi.fn(),
      setEscortModalOpen: vi.fn(),
      setMountModalOpen: vi.fn(),
      setActiveNpcDialog: vi.fn(),
      setActiveIslandStationSpotId: vi.fn(),
    }
    const toastStub = { pushToast: vi.fn() }
    const encounterHandler = vi.fn()

    const m5Ctrl = createWorldM5Controller({
      hudStore: hudStub as unknown as Parameters<typeof createWorldM5Controller>[0]['hudStore'],
      getCoordinator: () => coordinator,
      onAfterMutation: vi.fn(),
    })
    const spyPerform = vi.spyOn(coordinator, 'performM5Action').mockReturnValue({ ok: true })
    const baseSnap = coordinator.getSnapshot()

    const dispatchWorldCommandSpy = vi.fn()
    const handlers = createWorldViewportInputHandlers({
      hudStore: hudStub as unknown as Parameters<typeof createWorldViewportInputHandlers>[0]['hudStore'],
      toastStore: toastStub as unknown as Parameters<typeof createWorldViewportInputHandlers>[0]['toastStore'],
      dockCollapsed: ref(true),
      poolPopoverOpen: ref(false),
      confirmReturnTitleOpen: ref(false),
      poolFeedbackKey: ref(null),
      poolFeedbackTone: ref(null),
      getCoordinator: () => coordinator,
      getPhaserHost: () => hostStub as MountedPhaserHost,
      dispatchWorldCommand: dispatchWorldCommandSpy,
      syncAllProjections: vi.fn(),
      handleToggleDrawer: vi.fn(),
      handleWorldNpcClick: vi.fn(),
      handleRelayClick: vi.fn(),
      handlePortalTrigger: vi.fn(),
      handleIslandSpotClick: vi.fn(),
      handleEncounterSpotClick: (id) => {
        encounterHandler(id)
        m5Ctrl.handleEncounterSpotClick(id, { host: hostStub as MountedPhaserHost })
      },
      openRelayModal: vi.fn(),
      selectGuidingTarget: vi.fn(),
      harvestResourceNode: () => ({ ok: true }),
    })

    // Resource node harvest halts movement and triggers woodcut, mining, and herb gather clips.
    handlers.handleClickResourceNode('node_road_timber_unlimited')
    handlers.handleClickResourceNode('node_starter_iron_unlimited')
    handlers.handleClickResourceNode('node_starter_spring_unlimited')
    expect(triggered.map((t) => t.clip)).toEqual(['woodcut', 'art_khai_khoang', 'art_trong_duoc'])
    expect(dispatchWorldCommandSpy).toHaveBeenCalledWith({ kind: 'stop_move' })

    // Mouse click on each encounter markerKind triggers bow / open_chest / read_scroll_stand.
    const encounterCases = [
      ['RQ-COM-01', 'bow'],
      ['RQ-COM-05', 'open_chest'],
      ['RQ-COM-02', 'read_scroll_stand'],
    ] as const
    for (const [encounterId, expectedClip] of encounterCases) {
      const def = SCHEDULED_ENCOUNTER_BY_ID.get(encounterId)!
      vi.spyOn(coordinator, 'getSnapshot').mockReturnValue({
        ...baseSnap,
        zoneId: def.zoneId,
        player: { ...baseSnap.player, x: def.position.x, y: def.position.y },
      })
      const beforeLen = triggered.length
      const res = m5Ctrl.handleEncounterSpotClick(encounterId, { host: hostStub as MountedPhaserHost })
      expect(res.ok).toBe(true)
      expect(triggered[beforeLen]?.clip).toBe(expectedClip)
    }

    // Pressing [E] hotkey near an active encounter spot routes through the EXACT same handler & animation!
    const nightSpot = SCHEDULED_ENCOUNTER_BY_ID.get('RQ-COM-01')!
    vi.spyOn(coordinator, 'getSnapshot').mockReturnValue({
      ...baseSnap,
      worldTimeOfDay01: 0.75,
      zoneId: nightSpot.zoneId,
      player: { ...baseSnap.player, x: nightSpot.position.x, y: nightSpot.position.y },
    })
    const beforeE = triggered.length
    handlers.handleContextInteract()
    expect(encounterHandler).toHaveBeenCalledWith('RQ-COM-01')
    expect(triggered[beforeE]?.clip).toBe('bow')
    expect(hostStub.dispatchCommand).toHaveBeenCalledWith({ kind: 'stop_move' })
    spyPerform.mockRestore()
  })

  it('resolves all 6 WeaponMasteryKey drills in Dien Vo Truong and isolates diegetic hover highlights with pixel textures', () => {
    const masteryPairs = [
      ['quyen', 'drill_weapon_quyen'],
      ['kiem', 'drill_weapon_kiem'],
      ['dao', 'drill_weapon_dao'],
      ['con', 'drill_weapon_con'],
      ['amkhi', 'drill_weapon_amkhi'],
      ['amluat', 'drill_weapon_amluat'],
    ] as const
    for (const [weaponKey, expectedClip] of masteryPairs) {
      const frame = resolveHeroStationChoreographyFrame({
        player: makePlayer({ mountTier: 0 }),
        poseKey: 'idle',
        heroIsMoving: false,
        fishingActive: false,
        fishingState: null,
        activeIslandActivity: {
          spotId: 'drill_dien_vo',
          animActionKey: 'drill_dien_vo',
          targetWeaponKey: weaponKey,
          progress01: 0.25,
          durationSec: 2.5,
        },
        stationShowcase: null,
        maiHoaPosts: CANONICAL_MAI_HOA_THUNG_POSTS,
        anchorWx: 1.5,
        anchorGroundY: 2.0,
        anchorWz: 4.0,
        zoneId: 'tieu_vien_gia_vien',
        groundHeightFn: () => 2.0,
      })
      expect(frame.clipOverride).toBe(expectedClip)
    }

    const disposables: { dispose: () => void }[] = []
    const mats = createSharedDiegeticMaterials(disposables)
    expect(mats.stoneLight.map).toBeInstanceOf(THREE.DataTexture)
    expect(mats.woodPlank.map).toBeInstanceOf(THREE.DataTexture)
    expect(mats.herbDeep.map).toBeInstanceOf(THREE.DataTexture)
    expect(mats.stelePlaque.map).toBeInstanceOf(THREE.DataTexture)

    const propA = new THREE.Group()
    const meshA = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mats.stoneLight)
    propA.add(meshA)
    const meshB = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mats.stoneLight)
    const hitA = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2, 1.5), new THREE.MeshBasicMaterial({ visible: false }))
    hitA.position.set(0, 1, 0)
    hitA.userData = { interactiveKind: 'resourceNode', targetId: 'node_a' }
    registerHoverHighlightTarget(hitA, propA)
    hitA.updateMatrixWorld(true)

    const hover = new Ws3dHoverHighlightController()
    const dom = { style: { cursor: '' } }
    const rc = new THREE.Raycaster(new THREE.Vector3(0, 1, 5), new THREE.Vector3(0, 0, -1))
    hover.updateFromRaycast(dom, rc, [hitA], true)
    expect(dom.style.cursor).toBe('pointer')
    expect(hover.getHoveredKey()).toBe('resourceNode:node_a')
    expect(meshA.material).not.toBe(mats.stoneLight)
    expect(meshB.material).toBe(mats.stoneLight)
    expect(mats.stoneLight.emissive.getHex()).toBe(0x000000)
    expect((meshA.material as THREE.MeshStandardMaterial).emissive.getHex()).toBe(0x9a7a38)
    expect((meshA.material as THREE.MeshStandardMaterial).emissiveIntensity).toBeCloseTo(0.32, 3)

    hover.dispose(dom)
    expect(dom.style.cursor).toBe('')
    expect(meshA.material).toBe(mats.stoneLight)
    meshA.geometry.dispose()
    meshB.geometry.dispose()
    hitA.geometry.dispose()
    ;(hitA.material as THREE.Material).dispose()
    for (const d of disposables) d.dispose()
  })
})
