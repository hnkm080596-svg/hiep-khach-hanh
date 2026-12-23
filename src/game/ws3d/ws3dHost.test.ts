// Unit tests for PhaserHost + Ws3dWorldHost, live outfit swap, 60 FPS hero diagnostic, VFX, and teardown.
// @vitest-environment jsdom

import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { FOOT_THIEU_LAM_ZONE_DEF } from '@/data/maps/footThieuLamZoneManifest'
import { GIA_HUNG_TOWN_DEF } from '@/data/maps/giaHungZoneManifest'
import { HAC_THUY_TOWN_DEF } from '@/data/maps/hacThuyZoneManifest'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST } from '@/data/maps/starterZoneManifest'
import { SHARED_WORLD_RESOURCE_NODES } from '@/data/professions/wuXingWorldNodes'
import { mountPhaserHost, type Ws3dEnvironmentMode } from '@/game/PhaserHost'
import { WorldAmbientAudioController } from '@/game/audio/WorldAmbientAudioController'
import { WuxiaAudioBridge } from '@/game/audio/WuxiaAudioBridge'
import { Ws3dActorLayer } from './ws3dActorLayer'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dDayNightController } from './ws3dDayNight'
import { prunePassedWaypoints, Ws3dGuidingWindController } from './ws3dGuidingWind'
import { detectSoftwareWebglRenderer, Ws3dHostInputController } from './ws3dHostInput'
import { resolveHostBoatPositions } from './ws3dHostPrewarm'
import { type Ws3dProtoZoneHandle } from './ws3dProtoSceneLoader'
import { DEFAULT_WS3D_COORD_MAPPER } from './ws3dProtoSchema'
import { stepZoneDiegeticWorldProps } from './ws3dDiegeticWorldProps'
import { buildZoneInteractiveMarkers } from './ws3dInteractiveMarkers'
import { buildProtoStaticActors, type ProtoBoatSpot } from './ws3dProtoActors'
import { isProtoActorBoat } from './ws3dProtoMeshBank'
import { createSyntheticRig2dV3Fixtures } from '../../../tests/helpers/ws3dRig2dTestFixtures'
import type { Rig2dLitQuadMaterialHandle } from './ws3dRig2dMath'
import { createWs3dShaderUniforms } from './ws3dShaders'
import { Ws3dVfxLayer } from './ws3dVfxLayer'
import { Ws3dWorldHost } from './Ws3dWorldHost'

function makeSpritePackJson(packId: string): Record<string, unknown> {
  return {
    schemaVersion: '1.0.0-wuxia-sprite',
    packId,
    displayName: packId,
    characterCode: packId,
    cellSize: 80,
    displayScale: 1,
    filterMode: 'NEAREST',
    worldHeightM: 2.5,
    footPivot: { x: 0.5, y: 0.9 },
    defaultAction: 'idle',
    defaultDirection: 'south-east',
    actions: {
      idle: {
        fps: 8, loop: true, frameCount: 8,
        directions: { 'south-east': { composite: 'sheets/idle_south-east_composite.webp' }, south: { composite: 'sheets/idle_south_composite.webp' } },
      },
      run: {
        fps: 12, loop: true, frameCount: 8,
        directions: { 'south-east': { composite: 'sheets/run_south-east_composite.webp' }, south: { composite: 'sheets/run_south_composite.webp' } },
      },
    },
  }
}

function createFakeActor(overrides: Partial<WorldActorVisualState> = {}): WorldActorVisualState {
  return {
    id: 'player', kind: 'player', templateId: 'player_hero', displayName: 'Vo Danh',
    spritePackId: 'vo_mon_nam_ba026', tier: 'normal', element: 'wood',
    x: 500, y: 420, facing: 'south-east', pose: 'idle', moveSpeedPxPerSec: 180,
    isMoving: false, isResting: false, isSelectedTarget: false, alive: true,
    hp: 100, maxHp: 100, mp: 80, maxMp: 80, ward: 0, earthArmor: 0,
    hitFlashRemainingMs: 0, activeSeals: [],
    ...overrides,
  }
}

async function flushMicrotasks(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 15))
}

describe('WS 3D World Host & Actor/VFX integration', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
    vi.restoreAllMocks()
  })

  it('mounts via PhaserHost, exposes full E2E diagnostic proxy, honors pause canary, and cleans up', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const match = String(input).match(/sprites\/([^/]+)\/manifest\.json/)
      if (match?.[1]) return new Response(JSON.stringify(makeSpritePackJson(match[1])), { status: 200 })
      return new Response('{}', { status: 404 })
    }) as typeof fetch

    const container = document.createElement('div')
    document.body.appendChild(container)
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore(1000)

    const mounted = await mountPhaserHost({
      container, coordinator, zoneDef: STARTER_ZONE_DEF, groundManifest: STARTER_ZONE_GROUND_MANIFEST, initialMuted: true,
    })
    expect(container.querySelector('canvas')).not.toBeNull()

    const diagGame = window.__hkhPhaserGame as {
      scene: {
        pause: (k: string) => void
        resume: (k: string) => void
        getScene: (k: string) => {
          activeRenderedZoneId?: string
          cameras?: { main?: { worldView?: { width: number; height: number } } }
          playerRenderer?: {
            silhouetteSprite?: unknown
            container?: { x: number; y: number }
            is3dCelActive?: () => boolean
            getHeroMixerStepCount?: () => number
            getHeroGroundY?: () => number
          }
          enemyRenderer?: { nodes?: Map<string, unknown> }
          npcRenderer?: { nodes?: unknown[] }
          zoneBuilder?: { isPlayerOccluded?: () => boolean; getMinOccludingAlpha?: () => number; placedDepthCount?: number; hasWaterSurface?: boolean; glowLightCount?: number }
          projectCoreToCanvasFraction?: (x: number, y: number) => { nx: number; ny: number }
          textures?: { getTextureKeys?: () => string[] }
          setEnvironmentMode?: (mode: Ws3dEnvironmentMode) => void
          setCameraOrbitOverride?: (yawDeg: number | null, elevDeg?: number, distM?: number) => void
          getEnvironmentState?: () => { phase: string; weather: string; nightFactor: number }
        } | null
      }
    }

    const sceneDiag = diagGame.scene.getScene('WorldScene')
    expect(sceneDiag?.activeRenderedZoneId).toBe(STARTER_ZONE_DEF.id)
    expect((sceneDiag?.cameras?.main?.worldView?.width ?? 0) > 400).toBe(true)
    expect(sceneDiag?.playerRenderer?.silhouetteSprite).toBeDefined()
    expect(typeof sceneDiag?.playerRenderer?.is3dCelActive).toBe('function')
    expect(typeof sceneDiag?.playerRenderer?.getHeroMixerStepCount).toBe('function')
    expect(typeof sceneDiag?.playerRenderer?.getHeroGroundY).toBe('function')
    expect(sceneDiag?.enemyRenderer?.nodes instanceof Map).toBe(true)
    expect(Array.isArray(sceneDiag?.npcRenderer?.nodes)).toBe(true)
    expect(typeof sceneDiag?.zoneBuilder?.isPlayerOccluded).toBe('function')
    expect(typeof sceneDiag?.zoneBuilder?.getMinOccludingAlpha).toBe('function')
    expect(typeof sceneDiag?.zoneBuilder?.placedDepthCount).toBe('number')
    expect(typeof sceneDiag?.zoneBuilder?.hasWaterSurface).toBe('boolean')
    expect(typeof sceneDiag?.zoneBuilder?.glowLightCount).toBe('number')
    const projected = sceneDiag?.projectCoreToCanvasFraction?.(500, 420)
    expect(Number.isFinite(projected?.nx)).toBe(true)
    expect(Number.isFinite(projected?.ny)).toBe(true)
    expect(Array.isArray(sceneDiag?.textures?.getTextureKeys?.())).toBe(true)

    mounted.setCollisionDebugVisible(true)
    expect(mounted.isCollisionDebugVisible()).toBe(true)
    mounted.setCollisionDebugVisible(false)
    expect(mounted.isCollisionDebugVisible()).toBe(false)

    sceneDiag?.setEnvironmentMode?.({ timeOfDay: 'night', weather: 'snow' })
    expect(sceneDiag?.getEnvironmentState?.().weather).toBe('snow')
    sceneDiag?.setCameraOrbitOverride?.(45, 22, 24)
    sceneDiag?.setCameraOrbitOverride?.(null)

    expect(window.__HKH_DEBUG__).toBeDefined()
    const vfxStats = window.__HKH_DEBUG__?.getVfxStats()
    expect(vfxStats).toBeDefined()
    expect(typeof vfxStats?.activeMeshFxCount).toBe('number')
    expect(typeof vfxStats?.activeProjectileCount).toBe('number')
    expect(typeof vfxStats?.activeGroundZoneCount).toBe('number')
    const starterNpcs = window.__HKH_DEBUG__?.getNpcStates() as Array<{ npcId: string; packId: string }>
    expect(starterNpcs).toHaveLength(6)
    expect(starterNpcs.find((n) => n.npcId === 'npc_truong_thon')?.packId).toBe('npc_truong_thon_bb018')
    expect(starterNpcs.find((n) => n.npcId === 'npc_tieu_nhi')?.packId).toBe('npc_tieu_nhi_bc022')
    window.__HKH_DEBUG__?.setActiveDialogNpcId('npc_truong_thon')
    window.__HKH_DEBUG__?.setActiveDialogNpcId(null)

    const ticksBeforePause = coordinator.getSnapshot().simTickCount
    diagGame.scene.pause('WorldScene')
    await flushMicrotasks()
    expect(coordinator.getSnapshot().simTickCount).toBe(ticksBeforePause)

    diagGame.scene.resume('WorldScene')
    mounted.destroy()
    expect(window.__hkhPhaserGame).toBeUndefined()
    expect(window.__HKH_DEBUG__).toBeUndefined()
    expect(container.querySelector('canvas')).toBeNull()
    container.remove()
  })

  it('supports live player outfit swap and evicts unused previous pack textures', async () => {
    const assetCache = new Ws3dAssetCache({
      fetchFn: async (input) => {
        const match = String(input).match(/sprites\/([^/]+)\/manifest\.json/)
        if (match?.[1]) return new Response(JSON.stringify(makeSpritePackJson(match[1])), { status: 200 })
        return new Response('{}', { status: 404 })
      },
      loadImageFn: async () => ({ naturalWidth: 640, naturalHeight: 80 }) as unknown as HTMLImageElement,
    })

    const actors = new Ws3dActorLayer(assetCache)
    expect(actors.getPlayerRendererDiagnostic().isHeroWeaponVisible()).toBe(false)
    const maleActor = createFakeActor({ spritePackId: 'vo_mon_nam_ba026', equippedWeaponType: 'fist' })
    actors.update(maleActor, [], 0.25, 0, false)
    expect(actors.getPlayerRendererDiagnostic().isHeroWeaponVisible()).toBe(false)
    await flushMicrotasks()
    actors.update(maleActor, [], 0.5, 0, false)
    await flushMicrotasks()

    const diagMale = actors.getPlayerRendererDiagnostic()
    expect(diagMale.isHeroWeaponVisible()).toBe(false)
    expect(diagMale.is3dCelActive()).toBe(false)
    expect(diagMale.getHeroMixerStepCount()).toBe(0)
    expect(diagMale.loadedPack?.packId).toBe('vo_mon_nam_ba026')
    expect(diagMale.bodySprite.texture.key).toContain('vo_mon_nam_ba026')
    const silMat = diagMale.silhouetteSprite.material as THREE.MeshBasicMaterial
    const maleMap = silMat.map
    expect(maleMap).not.toBeNull()

    const oocSwordActor = createFakeActor({ spritePackId: 'vo_mon_nu_dd001', x: 520, equippedWeaponType: 'sword', inCombat: false })
    actors.update(oocSwordActor, [], 0.6, 0, true)
    expect(actors.getPlayerRendererDiagnostic().isHeroWeaponVisible()).toBe(false)

    const femaleActor = createFakeActor({ spritePackId: 'vo_mon_nu_dd001', x: 540, equippedWeaponType: 'sword', inCombat: true })
    actors.update(femaleActor, [], 0.75, 0, true)
    expect(actors.getPlayerRendererDiagnostic().isHeroWeaponVisible()).toBe(true)
    await flushMicrotasks()
    actors.update(femaleActor, [], 1.0, 0, true)
    await flushMicrotasks()

    const diagFemale = actors.getPlayerRendererDiagnostic()
    expect(diagFemale.loadedPack?.packId).toBe('vo_mon_nu_dd001')
    expect(diagFemale.bodySprite.texture.key).toContain('vo_mon_nu_dd001')
    expect(assetCache.getLoadedKeys().some((k) => k.includes('vo_mon_nam_ba026'))).toBe(false)
    expect(diagFemale.silhouetteSprite.visible).toBe(true)
    expect(silMat.map).not.toBe(maleMap)

    actors.dispose()
    assetCache.disposeAll()
  })

  it('drives stepSimulationFrame with day/night lock, VFX events, guiding wind, and safe disposal', () => {
    const container = document.createElement('div')
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore(2000)
    const host = new Ws3dWorldHost({
      container, coordinator, zoneDef: STARTER_ZONE_DEF, groundManifest: STARTER_ZONE_GROUND_MANIFEST,
      audioBridge: new WuxiaAudioBridge({ initialMuted: true }), initialCollisionDebug: false,
    })

    host.setEnvironmentMode({ timeOfDay: 'night', weather: 'rain' })
    host.setGuidingWindTarget({ x: 900, y: 650 })
    const startTick = coordinator.getSnapshot().simTickCount
    const simBefore = coordinator.getSnapshot().simElapsedSeconds
    host.stepSimulationFrame(32)
    expect(coordinator.getSnapshot().simTickCount).toBeGreaterThan(startTick)
    expect(coordinator.getSnapshot().simElapsedSeconds).toBeGreaterThan(simBefore)
    expect(host.getVfxStats().activeProjectileCount).toBe(0)

    const env = host.getEnvironmentState()
    expect(env.phase).toBe('night')
    expect(env.nightFactor).toBeGreaterThan(0.75)
    expect(env.weather).toBe('rain')

    host.setPaused(true)
    const pausedTick = coordinator.getSnapshot().simTickCount
    host.stepSimulationFrame(32)
    expect(coordinator.getSnapshot().simTickCount).toBe(pausedTick)

    const vfx = new Ws3dVfxLayer()
    vfx.enqueueEvents([
      {
        id: 'vfx-test-dmg', kind: 'floating_text', burstKind: 'hit', vfxPackId: null,
        x: 400, y: 350, rotationRad: 0, radiusPx: 24, worldScale: 1,
        anchorPlane: 'body_25d', verticalOffsetPx: -12, element: 'fire', amount: 38, delayMs: 0, ttlMs: 650,
      },
    ])
    vfx.update(0.05, 400, 350, 0)
    vfx.dispose()
    host.destroy()
  })

  it('immediately evicts outgoing combat-zone mob packs on zone switch and keeps nameplates/markers depth-unclipped', async () => {
    const assetCache = new Ws3dAssetCache({
      fetchFn: async (input) => {
        const match = String(input).match(/sprites\/([^/]+)\/manifest\.json/)
        if (match?.[1]) return new Response(JSON.stringify(makeSpritePackJson(match[1])), { status: 200 })
        return new Response('{}', { status: 404 })
      },
      loadImageFn: async () => ({ naturalWidth: 640, naturalHeight: 80 }) as unknown as HTMLImageElement,
    })

    const actors = new Ws3dActorLayer(assetCache)
    const hero = createFakeActor({ spritePackId: 'vo_mon_nam_ba026' })
    const bandit = createFakeActor({ id: 'e_bandit', kind: 'enemy', spritePackId: 'mob_son_tac_bc003', x: 620 })
    const dummy = createFakeActor({ id: 'e_dummy', kind: 'enemy', spritePackId: 'mob_moc_nhan_za001', x: 680 })
    actors.setNpcPlacements(STARTER_ZONE_DEF.npcPlacements ?? [])
    actors.update(hero, [bandit, dummy], 0.25, 0, false)
    await flushMicrotasks()
    actors.update(hero, [bandit, dummy], 0.5, 0, false)
    await flushMicrotasks()
    expect(assetCache.getLoadedKeys().some((k) => k.includes('mob_son_tac_bc003'))).toBe(true)
    expect(assetCache.getLoadedKeys().some((k) => k.includes('mob_moc_nhan_za001'))).toBe(true)

    // Verify MAP10-BUG-04: all actor nameplate meshes disable depthTest/depthWrite and render on top.
    let nameplateChecks = 0
    actors.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.renderOrder >= 25 && obj.material instanceof THREE.MeshBasicMaterial && obj.material.transparent) {
        expect(obj.material.depthTest).toBe(false)
        expect(obj.material.depthWrite).toBe(false)
        nameplateChecks += 1
      }
    })
    expect(nameplateChecks).toBeGreaterThanOrEqual(3)

    // Verify Wave 1B Branch 2: zero neon floor rings / floating 24x24 diamond icons, intact invisible hit volumes, and diegetic props.
    const markerGroup = new THREE.Group()
    const markerDisposables: { dispose: () => void }[] = []
    const markers = buildZoneInteractiveMarkers(
      markerGroup,
      STARTER_ZONE_DEF,
      SHARED_WORLD_RESOURCE_NODES,
      () => 0,
      markerDisposables,
    )
    expect(markers.length).toBeGreaterThanOrEqual(2)
    for (const hitTarget of markers) {
      const mat = hitTarget.material as THREE.MeshBasicMaterial
      expect(mat.visible).toBe(false)
      expect(hitTarget.userData.interactiveKind).toBeTruthy()
      expect(hitTarget.userData.targetId).toBeTruthy()
    }
    let neonRingCount = 0
    let diegeticResourceCount = 0
    markerGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.RingGeometry) neonRingCount += 1
      if (obj.name.startsWith('WS3D_DiegeticResource_')) diegeticResourceCount += 1
    })
    expect(neonRingCount).toBe(0)
    expect(diegeticResourceCount).toBe(3)
    for (const d of markerDisposables) d.dispose()

    // Verify diegetic portal/relay props exist on missing-landmark zones with zero RingGeometry neon rings.
    const landmarkGroup = new THREE.Group()
    const landmarkDisposables: { dispose: () => void }[] = []
    buildZoneInteractiveMarkers(landmarkGroup, FOOT_THIEU_LAM_ZONE_DEF, [], () => 0, landmarkDisposables)
    buildZoneInteractiveMarkers(landmarkGroup, HAC_THUY_TOWN_DEF, SHARED_WORLD_RESOURCE_NODES, () => 0, landmarkDisposables)
    let portalProps = 0
    let relayProps = 0
    let landmarkRings = 0
    landmarkGroup.traverse((obj) => {
      if (obj.name.startsWith('WS3D_DiegeticPortal_')) portalProps += 1
      if (obj.name.startsWith('WS3D_DiegeticRelay_')) relayProps += 1
      if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.RingGeometry) landmarkRings += 1
    })
    expect(portalProps).toBe(4)
    expect(relayProps).toBe(1)
    expect(landmarkRings).toBe(0)
    stepZoneDiegeticWorldProps(landmarkGroup, 1.25)
    for (const d of landmarkDisposables) d.dispose()

    // Verify NPC-BUG-01: transitioning from combat zone into 0-enemy Gia Hung immediately evicts outgoing mob packs.
    actors.clearEnemies()
    actors.setNpcPlacements(GIA_HUNG_TOWN_DEF.npcPlacements ?? [])
    expect(actors.getEnemyNodesDiagnostic().size).toBe(0)
    expect(assetCache.getLoadedKeys().some((k) => k.includes('mob_son_tac_bc003'))).toBe(false)
    expect(assetCache.getLoadedKeys().some((k) => k.includes('mob_moc_nhan_za001'))).toBe(false)
    expect(actors.getLoadedCelPackIds().includes('mob_son_tac_bc003')).toBe(false)
    expect(actors.getLoadedCelPackIds().includes('mob_moc_nhan_za001')).toBe(false)

    actors.dispose()
    assetCache.disposeAll()
  })

  it('detects clickable 3D boat meshes, tags interactiveKind boat, and fires onClickBoat on pointer hit', () => {
    expect(isProtoActorBoat('SM_JN_xiaochuan001', 'Boat_01')).toBe(true)
    expect(isProtoActorBoat('SM_JN_chuangzi002', 'Window_01')).toBe(false)

    const root = new THREE.Group()
    const boatGeo = new THREE.BoxGeometry(4, 2, 4)
    const boatMat = new THREE.MeshStandardMaterial({ color: 0x8b6b4b })
    const boatMeshes: THREE.Mesh[] = []
    const boatPositions: ProtoBoatSpot[] = []
    const disposables: { dispose: () => void }[] = [boatGeo, boatMat]

    const placed = buildProtoStaticActors({
      root,
      scene: {
        schemaVersion: '1.0.0-ws3d-wutong-proto',
        sourceMap: 'Test/BoatMap',
        originOffsetM: [0, 0, 0],
        boundsM: { minX: -20, maxX: 20, minZ: -20, maxZ: 20, minY: -5, maxY: 10 },
        landscape: { glb: 'landscape.glb', albedoTexture: 'textures/landscape_albedo.png', heightfieldUrl: 'heightfield.json' },
        meshes: {
          SM_JN_xiaochuan001: { glb: 'meshes/SM_JN_xiaochuan001.glb', category: 'prop' },
        },
        staticActors: [
          { id: 'Boat_Pier_01', meshSlot: 'SM_JN_xiaochuan001', pos: [0, 0, 0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
        ],
        instancedBatches: [],
        waterPlanes: [],
        pointLights: [],
        anchors: {
          spawn: [0, 0, 0],
          worldScalePxPerMeter: 46,
          playableBoundsM: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
          npcs: [],
          banditZone: { center: [10, 0, 10], radiusM: 4, gatePos: [5, 0, 5] },
          portals: [],
          gatherNodes: [],
          shrine: [2, 0, 2],
        },
      },
      meshBank: new Map([
        ['SM_JN_xiaochuan001', [{ slotIndex: 0, geometry: boatGeo, localMatrix: new THREE.Matrix4(), baseMaterial: boatMat, embeddedTextures: [] }]],
      ]),
      overrideTextures: new Map(),
      depthMatCache: new Map(),
      sharedUniforms: createWs3dShaderUniforms(0.4, 0.2),
      terrainMeshes: [],
      occluderMeshes: [],
      occluderGroups: [],
      disposables,
      interactiveMeshes: boatMeshes,
      boatPositions,
    })

    expect(placed).toBe(1)
    expect(boatPositions).toEqual([{ id: 'Boat_Pier_01', wx: 0, wy: 0, wz: 0 }])
    expect(boatMeshes).toHaveLength(1)
    expect(boatMeshes[0]?.userData.interactiveKind).toBe('boat')
    expect(boatMeshes[0]?.userData.targetId).toBe('Boat_Pier_01')

    root.updateMatrixWorld(true)
    const cam = new THREE.PerspectiveCamera(40, 1, 0.5, 100)
    cam.position.set(0, 4, 8)
    cam.lookAt(0, 0, 0)
    cam.updateMatrixWorld(true)

    const domElement = document.createElement('div')
    domElement.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    const clickedBoats: string[] = []
    const input = new Ws3dHostInputController({
      domElement,
      getCamera: () => cam,
      getInteractiveMeshes: () => boatMeshes,
      isInputEnabled: () => true,
      getSelectedTargetId: () => null,
      onCommand: () => {},
      onClickBoat: (boatId) => clickedBoats.push(boatId),
    })

    domElement.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 50, clientY: 50 }))
    expect(clickedBoats).toEqual(['Boat_Pier_01'])

    // Verify resolveHostBoatPositions uses getWorldPosition when boat mesh sits at local (0,0,0) inside an offset parent node.
    const boatParent = new THREE.Group()
    boatParent.position.set(10.2, -1.6, 15.6)
    const nestedBoat = new THREE.Mesh(boatGeo, boatMat)
    nestedBoat.position.set(0, 0, 0)
    nestedBoat.userData = { interactiveKind: 'boat', targetId: 'Sampan_South_1' }
    boatParent.add(nestedBoat)
    const resolvedBoats = resolveHostBoatPositions(
      { interactiveMeshes: [nestedBoat] } as unknown as Ws3dProtoZoneHandle,
      DEFAULT_WS3D_COORD_MAPPER,
    )
    expect(resolvedBoats).toHaveLength(1)
    const expectedCore = DEFAULT_WS3D_COORD_MAPPER.worldXZToCore(10.2, 15.6)
    expect(resolvedBoats[0]?.id).toBe('Sampan_South_1')
    expect(resolvedBoats[0]?.x).toBeCloseTo(expectedCore.x, 3)
    expect(resolvedBoats[0]?.y).toBeCloseTo(expectedCore.y, 3)

    input.dispose()
    for (const d of disposables) d.dispose()
  })

  it('prunes passed waypoints to prevent 180-degree reversal and renders 1-mesh full-span Kim Tuyen golden filament with electric sparks', () => {
    const rawPath = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 250, y: 120 },
      { x: 450, y: 120 },
    ]
    // Hero walked past wp[1] (100, 0) to (135, 25): stale wp[1] must be pruned so next point is strictly forward (250, 120).
    const pruned = prunePassedWaypoints(rawPath, 135, 25)
    expect(pruned.length).toBe(3)
    expect(pruned[0]).toEqual({ x: 135, y: 25 })
    expect(pruned[1]).toEqual({ x: 250, y: 120 })
    expect(pruned[2]).toEqual({ x: 450, y: 120 })

    // Verify 1-mesh Kim Tuyen Dan Lo filament (zero destination seal/beacon/motes), full hero-to-goal span, and electric sparks.
    const ctrl = new Ws3dGuidingWindController()
    ctrl.setNavigationContext({
      zoneDef: STARTER_ZONE_DEF,
      heightfield: null,
      coordMapper: {
        pxPerMeterX: 46,
        pxPerMeterZ: 28.52,
        coreToWorldXZ: (x, y) => ({ wx: x / 46, wz: y / 28.52 }),
        worldXZToCore: (wx, wz) => ({ x: wx * 46, y: wz * 28.52 }),
      },
      groundHeightFn: () => 1.2,
    })
    ctrl.setTarget({ x: 1400, y: 400 })
    ctrl.update(0.1, 200, 400, 0, 0)
    expect(ctrl.getStats().active).toBe(true)

    const threadMesh = ctrl.root.getObjectByName('WS3D_KimTuyenThread') as THREE.Mesh
    expect(threadMesh.visible).toBe(true)
    expect(ctrl.root.getObjectByName('WS3D_KimTuyenSeal')).toBeUndefined()
    expect(ctrl.root.getObjectByName('WS3D_KimTuyenBeacon')).toBeUndefined()
    expect(ctrl.root.getObjectByName('WS3D_KimTuyenMotes')).toBeUndefined()
    expect(ctrl.root.children).toHaveLength(1)

    const mat = threadMesh.material as THREE.ShaderMaterial
    expect(mat.toneMapped).toBe(false)
    expect(mat.blending).toBe(THREE.AdditiveBlending)

    // Filament attaches cleanly at ground + 0.44m (< 0.60m above ground) and spans the full ~26.09m hero-to-destination path.
    const posAttr = threadMesh.geometry.getAttribute('position') as THREE.BufferAttribute
    const distAttr = threadMesh.geometry.getAttribute('aDistM') as THREE.BufferAttribute
    expect(posAttr.count).toBe(402)
    expect(distAttr.count).toBe(402)
    const startX = (posAttr.getX(0) + posAttr.getX(1)) * 0.5
    const endX = (posAttr.getX(posAttr.count - 2) + posAttr.getX(posAttr.count - 1)) * 0.5
    const startCenterY = (posAttr.getY(0) + posAttr.getY(1)) * 0.5
    expect(startCenterY - 1.2).toBeCloseTo(0.44, 2)
    expect(startCenterY - 1.2).toBeLessThan(0.6)
    expect(endX - startX).toBeGreaterThan(25.0)
    expect(distAttr.getX(distAttr.count - 1)).toBeGreaterThan(25.0)

    // Pressing [F] launches a forward-travelling electric-gold spark (uSparkDistM advancing in world meters).
    ctrl.triggerPulse(4.5)
    ctrl.update(0.25, 200, 400, 0, 0)
    const sparkA = mat.uniforms.uSparkDistM!.value as number
    ctrl.update(0.25, 200, 400, 0, 0)
    const sparkB = mat.uniforms.uSparkDistM!.value as number
    expect(sparkA).toBeGreaterThan(0)
    expect(sparkB).toBeGreaterThan(sparkA)

    // Periodic timer enters quiet lull (uSparkDistM < 0) and then automatically fires and advances a fresh spark every 5.2s.
    let sawLull = false
    let periodicSparkPrev = -10
    let sawPeriodicAdvance = false
    for (let tick = 0; tick < 28; tick += 1) {
      ctrl.update(0.25, 200, 400, 0, 0)
      const curSpark = mat.uniforms.uSparkDistM!.value as number
      if (curSpark < 0) {
        sawLull = true
      } else if (sawLull && periodicSparkPrev >= 0 && curSpark > periodicSparkPrev) {
        sawPeriodicAdvance = true
      }
      if (sawLull) periodicSparkPrev = curSpark
    }
    expect(sawLull).toBe(true)
    expect(sawPeriodicAdvance).toBe(true)

    ctrl.dispose()
  })

  it('eliminates 1-frame auto season lag, passes activeSeason to ambient audio, routes sheets, and syncs scene lighting tint', async () => {
    const audioUpdateSpy = vi.spyOn(WorldAmbientAudioController.prototype, 'update')
    const container = document.createElement('div')
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore(1000)
    const host = new Ws3dWorldHost({
      container, coordinator, zoneDef: STARTER_ZONE_DEF, groundManifest: STARTER_ZONE_GROUND_MANIFEST,
      audioBridge: new WuxiaAudioBridge({ initialMuted: true }), initialSeasonMode: 'auto',
    })

    // First auto frame resolves spring without stale season lag in ambientAudio.
    host.stepSimulationFrame(16)
    expect(audioUpdateSpy).toHaveBeenCalledWith(expect.any(Object), 16, expect.any(Number), 'spring')
    host.setSeasonMode('winter')
    host.stepSimulationFrame(16)
    expect(audioUpdateSpy).toHaveBeenLastCalledWith(expect.any(Object), 16, expect.any(Number), 'winter')
    expect(host.getEnvironmentState().season).toBe('winter')
    host.destroy()

    // Ws3dActorLayer routes kind: "sheet" bosses to Ws3dRig2dSheetRenderer with Jade X-Ray & lit billboard tint.
    const { files, buffers } = createSyntheticRig2dV3Fixtures()
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const rel = String(input).replace(/^\/+/, '').split('?')[0] ?? ''
      if (files[rel]) return new Response(JSON.stringify(files[rel]), { status: 200 })
      if (buffers[rel]) return new Response(buffers[rel], { status: 200 })
      return new Response('{}', { status: 404 })
    }) as typeof fetch
    const assetCache = new Ws3dAssetCache({
      fetchFn: async () => new Response('{}', { status: 404 }),
      loadImageFn: async () => ({ naturalWidth: 512, naturalHeight: 512, width: 512, height: 512 }) as unknown as HTMLImageElement,
    })
    const actors = new Ws3dActorLayer(assetCache)
    const store = (actors as unknown as {
      rig2dStore: { loadActorOrSheet: (id: string) => Promise<unknown>; loadTex?: unknown }
    }).rig2dStore
    ;(store as unknown as { options: { loadImageFn?: () => Promise<CanvasImageSource> } }).options.loadImageFn =
      async () => ({ naturalWidth: 512, naturalHeight: 512, width: 512, height: 512 }) as unknown as CanvasImageSource
    await Promise.all([store.loadActorOrSheet('vo_mon_nam_ba026'), store.loadActorOrSheet('boss_sheet_01')])

    const hero = createFakeActor({ spritePackId: 'vo_mon_nam_ba026' })
    const boss = createFakeActor({ id: 'boss_1', kind: 'enemy', spritePackId: 'boss_sheet_01', tier: 'boss', x: 640 })
    const duskState = {
      phase: 'dusk' as const, nightFactor: 0.35, cycleProgress01: 0.72,
      sunDir: new THREE.Vector3(0.5, 0.2, -0.5).normalize(),
      tintColor: new THREE.Color(0xffb884), skyTopColor: new THREE.Color(0x604870),
      skyHorizonColor: new THREE.Color(0xff9b66), fogColor: new THREE.Color(0x9a6d5c),
      fogDensity: 0.005, fogStartM: 28, fogMaxOpacity: 0.3, ambientGlowStrength: 0.5,
      sunColor: new THREE.Color(0xffa46a), sunIntensity: 1.8,
    }
    actors.update(hero, [boss], 0.1, 0, false, 0.05, duskState, 'rain', duskState.sunColor)

    const bossQuad = actors.root.getObjectByName('Rig2dQuad_enemy_boss_1') as THREE.Mesh
    const bossXray = actors.root.getObjectByName('Rig2dJadeXray_enemy_boss_1') as THREE.Mesh
    expect(bossQuad).toBeDefined()
    expect(bossXray?.visible).toBe(true)
    const litHandle = (bossQuad.material as THREE.Material).userData.rig2dLitHandle as Rig2dLitQuadMaterialHandle
    expect(litHandle.uSceneSunBoost.value).toBeLessThan(1.05)
    expect(litHandle.uSceneLightColor.value.r).toBeGreaterThan(litHandle.uSceneLightColor.value.b)

    // Regression: setting coordMapper + groundHeightResolver after setNpcPlacements reprojects NPCs (and Ws3dWorldHost places after handle resolve).
    actors.setNpcPlacements(STARTER_ZONE_DEF.npcPlacements ?? [])
    const offsetMapper = {
      pxPerMeterX: 46, pxPerMeterZ: 28.52,
      coreToWorldXZ: (x: number, y: number) => ({ wx: (x - 1680) / 46, wz: (y - 980) / 28.52 }),
      worldXZToCore: (wx: number, wz: number) => ({ x: wx * 46 + 1680, y: wz * 28.52 + 980 }),
    }
    actors.setCoordMapper(offsetMapper)
    actors.setGroundHeightResolver((wx) => 2.5 + wx * 0.1)
    const firstNpc = STARTER_ZONE_DEF.npcPlacements?.[0]
    expect(firstNpc).toBeDefined()
    const npcGroup = actors.root.getObjectByName(`Actor_npc_${firstNpc!.npcId}`)
    const expectedXz = offsetMapper.coreToWorldXZ(firstNpc!.position.x, firstNpc!.position.y)
    expect(npcGroup?.position.x).toBeCloseTo(expectedXz.wx, 4)
    expect(npcGroup?.position.y).toBeCloseTo(2.5 + expectedXz.wx * 0.1, 4)
    expect(npcGroup?.position.z).toBeCloseTo(expectedXz.wz, 4)

    actors.dispose()
    assetCache.disposeAll()
  })

  it('routes Ws3dWorldHost shadow frustum through updateZoneSunShadowFrustum (static <=135m vs roving smoothHeroY >135m)', async () => {
    globalThis.fetch = vi.fn(async () => new Response('{}', { status: 404 })) as typeof fetch
    vi.spyOn(Ws3dAssetCache.prototype, 'loadTexture').mockImplementation(
      async () => new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1),
    )
    const container = document.createElement('div')
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore(2000)
    const host = new Ws3dWorldHost({
      container, coordinator, zoneDef: STARTER_ZONE_DEF, groundManifest: STARTER_ZONE_GROUND_MANIFEST,
      audioBridge: new WuxiaAudioBridge({ initialMuted: true }),
    })
    host.setEnvironmentMode({ timeOfDay: 'noon', weather: 'clear' })
    const hostPriv = host as unknown as {
      renderer: { shadowMap: { enabled: boolean; needsUpdate: boolean }; setSize: () => void; setPixelRatio: () => void; setRenderTarget: () => void; render: () => void; dispose: () => void } | null
      sunLight: THREE.DirectionalLight
      zoneHandle: {
        worldWidthM: number; worldDepthM: number; worldCenterX: number; worldCenterY: number; worldCenterZ: number
        placedDepthCount: number; coordMapper: { pxPerMeterX: number; pxPerMeterZ: number; coreToWorldXZ: (x: number, y: number) => { wx: number; wz: number }; worldXZToCore: (wx: number, wz: number) => { x: number; y: number } }
        weatherDefault: string; biomeTint: { skyTintDay: string; skyTintDusk: string; skyTintNight: string; dayNightBias: 'balanced' }
        hasWaterSurface: boolean; glowLightCount: number; terrainMeshes: THREE.Mesh[]; interactiveMeshes: THREE.Mesh[]
        zoneRoot: THREE.Group; getGroundHeight: (wx: number, wz: number) => number; getWildlifeCount: () => number
        update: () => void; updateSightlineOccluders: () => void; isPlayerOccluded: () => boolean; getMinOccludingAlpha: () => number; dispose: () => void
      } | null
      shadowFrameCounter: number
      smoothHeroY: number
    }
    for (let i = 0; i < 40 && !hostPriv.zoneHandle; i += 1) await flushMicrotasks()
    const baseZone = hostPriv.zoneHandle
    expect(baseZone).not.toBeNull()
    expect(hostPriv.sunLight.target.position.x).toBeCloseTo((baseZone?.worldCenterX ?? 0), 0)
    expect(hostPriv.sunLight.target.position.z).toBeCloseTo((baseZone?.worldCenterZ ?? 0), 0)
    hostPriv.renderer = {
      shadowMap: { enabled: true, needsUpdate: false },
      setSize: () => {}, setPixelRatio: () => {}, setRenderTarget: () => {}, render: () => {}, dispose: () => {},
    }
    const mapper = baseZone?.coordMapper ?? {
      pxPerMeterX: 46, pxPerMeterZ: 28.52,
      coreToWorldXZ: (x: number, y: number) => ({ wx: x / 46, wz: y / 28.52 }),
      worldXZToCore: (wx: number, wz: number) => ({ x: wx * 46, y: wz * 28.52 }),
    }

    // Compact static-frustum zone (111x121m @ (-11.5, 0.66, 30.5)) locks full-island shadows without following hero.
    hostPriv.zoneHandle = {
      zoneRoot: baseZone?.zoneRoot ?? new THREE.Group(),
      worldWidthM: 111, worldDepthM: 121, worldCenterX: -11.5, worldCenterY: 0.66, worldCenterZ: 30.5,
      coordMapper: mapper, weatherDefault: 'clear',
      biomeTint: { skyTintDay: '#cfe4f2', skyTintDusk: '#d9825b', skyTintNight: '#162138', dayNightBias: 'balanced' },
      placedDepthCount: 700, hasWaterSurface: false, glowLightCount: 0, terrainMeshes: [], interactiveMeshes: [],
      getGroundHeight: (wx) => wx * 0.05, getWildlifeCount: () => 0,
      update: () => {}, updateSightlineOccluders: () => {}, isPlayerOccluded: () => false, getMinOccludingAlpha: () => 1, dispose: () => {},
    }
    hostPriv.shadowFrameCounter = 12
    host.stepSimulationFrame(16)
    expect(hostPriv.sunLight.shadow.camera.right).toBeGreaterThan(54)
    expect(hostPriv.sunLight.target.position.x).toBeCloseTo(-11.5, 0)
    expect(hostPriv.sunLight.target.position.z).toBeCloseTo(30.5, 0)
    const compactTargetA = hostPriv.sunLight.target.position.clone()

    coordinator.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 })
    for (let i = 0; i < 6; i += 1) host.stepSimulationFrame(32)
    expect(hostPriv.sunLight.target.position.distanceTo(compactTargetA)).toBeLessThan(1e-5)

    // Large zone (> 135m) switches to 54m roving frustum centered on heroWorldPos with smoothHeroY.
    hostPriv.zoneHandle = { ...hostPriv.zoneHandle, worldWidthM: 210, worldDepthM: 160 }
    hostPriv.shadowFrameCounter = 12
    hostPriv.smoothHeroY = 2.5
    host.stepSimulationFrame(16)
    expect(hostPriv.sunLight.shadow.camera.right).toBe(54)
    expect(hostPriv.sunLight.target.position.distanceTo(compactTargetA)).toBeGreaterThan(1)

    // Regression: idle heavy zone (shadowStride=12) + consumeShadowCasterLoaded() on frame 1 must NOT overwrite shadowFrameCounter=12 back down to 4.
    coordinator.dispatchCommand({ kind: 'stop_move' })
    hostPriv.zoneHandle = { ...hostPriv.zoneHandle, worldWidthM: 210, worldDepthM: 160 }
    hostPriv.shadowFrameCounter = 12
    host.stepSimulationFrame(16)
    expect(hostPriv.sunLight.shadow.camera.right).toBe(54)

    hostPriv.zoneHandle = {
      ...hostPriv.zoneHandle,
      worldWidthM: 111, worldDepthM: 121, worldCenterX: -11.5, worldCenterY: 0.66, worldCenterZ: 30.5, placedDepthCount: 700,
    }
    const actorLayerPriv = (host as unknown as { actorLayer: { shadowMapDirty: boolean } }).actorLayer
    actorLayerPriv.shadowMapDirty = true
    hostPriv.shadowFrameCounter = 12
    host.stepSimulationFrame(16)
    expect(hostPriv.sunLight.shadow.camera.right).toBeGreaterThan(54)
    expect(hostPriv.sunLight.target.position.x).toBeCloseTo(-11.5, 0)

    hostPriv.zoneHandle = baseZone
    host.destroy()
  })

  it('forces low quality profile on zoneHandle for softwareRenderer in loadZoneScene and setQualityProfile while preserving GPU high', async () => {
    const sampleScene = {
      schemaVersion: '1.0.0-ws3d-wutong-proto',
      sourceMap: 'Test/SoftwareProfile',
      originOffsetM: [0, 0, 0],
      boundsM: { minX: -20, maxX: 20, minZ: -20, maxZ: 20, minY: -2, maxY: 6 },
      landscape: { glb: 'landscape.glb', albedoTexture: 'textures/albedo.png', heightfieldUrl: 'heightfield.json' },
      meshes: {},
      staticActors: [],
      instancedBatches: [],
      waterPlanes: [{ id: 'Water_Pond', center: [0, -0.4, 0], size: [10, 10], waterY: -0.4 }],
      pointLights: [],
      anchors: {
        spawn: [0, 0, 0], worldScalePxPerMeter: 46,
        playableBoundsM: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
        npcs: [], banditZone: { center: [8, 0, 8], radiusM: 4, gatePos: [4, 0, 4] },
        portals: [], gatherNodes: [], shrine: [2, 0, 2],
      },
    }
    const sampleHf = {
      minX: -20, maxX: 20, minZ: -20, maxZ: 20, cols: 2, rows: 2, cellSizeM: 40,
      heights: [0, 0, 0, 0], walkable: [1, 1, 1, 1],
    }
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('original_zones/thanh_phong_thon/scene.json')) return new Response(JSON.stringify(sampleScene), { status: 200 })
      if (url.endsWith('heightfield.json')) return new Response(JSON.stringify(sampleHf), { status: 200 })
      return new Response('{}', { status: 404 })
    }) as typeof fetch
    vi.spyOn(Ws3dAssetCache.prototype, 'loadTexture').mockImplementation(
      async () => new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1),
    )
    const maxLightsSpy = vi.spyOn(Ws3dDayNightController.prototype, 'setMaxPointLights')

    const container = document.createElement('div')
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore(2000)
    const host = new Ws3dWorldHost({
      container, coordinator, zoneDef: STARTER_ZONE_DEF, groundManifest: STARTER_ZONE_GROUND_MANIFEST,
      audioBridge: new WuxiaAudioBridge({ initialMuted: true }), initialQualityProfile: 'high',
    })
    const hostPriv = host as unknown as {
      softwareRenderer: boolean
      scene: THREE.Scene
      camera: THREE.PerspectiveCamera
      zoneHandle: (Ws3dProtoZoneHandle & { setQualityProfile?: (profile: string) => void }) | null
      loadZoneScene: (z: typeof STARTER_ZONE_DEF, m: typeof STARTER_ZONE_GROUND_MANIFEST, init: boolean) => Promise<void>
    }
    for (let i = 0; i < 40 && !hostPriv.zoneHandle; i += 1) await flushMicrotasks()
    expect(hostPriv.zoneHandle).not.toBeNull()
    expect(hostPriv.softwareRenderer).toBe(true)
    expect(maxLightsSpy).toHaveBeenLastCalledWith(2)

    const reflectCam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100)
    reflectCam.position.set(0, 4, 8)
    reflectCam.lookAt(0, -0.4, 0)
    reflectCam.updateMatrixWorld(true)
    const renderSpy = vi.fn()
    const mockRenderer = {
      getDrawingBufferSize: (v: THREE.Vector2) => v.set(640, 360),
      getRenderTarget: () => null,
      shadowMap: { autoUpdate: false, needsUpdate: false },
      xr: { enabled: false },
      getViewport: (v: THREE.Vector4) => v.set(0, 0, 640, 360),
      setRenderTarget: vi.fn(),
      clear: vi.fn(),
      render: renderSpy,
      setViewport: vi.fn(),
    } as unknown as THREE.WebGLRenderer
    hostPriv.zoneHandle!.renderPrePasses(mockRenderer, hostPriv.scene, reflectCam)
    expect(renderSpy).not.toHaveBeenCalled()

    const zoneQualitySpy = vi.spyOn(hostPriv.zoneHandle!, 'setQualityProfile')
    host.setQualityProfile('ultra')
    expect(zoneQualitySpy).toHaveBeenCalledWith('low')
    expect(maxLightsSpy).toHaveBeenLastCalledWith(2)
    expect(host.getLiveTunerState().qualityProfile).toBe('ultra')
    hostPriv.zoneHandle!.renderPrePasses(mockRenderer, hostPriv.scene, reflectCam)
    expect(renderSpy).not.toHaveBeenCalled()

    hostPriv.softwareRenderer = false
    host.setQualityProfile('high')
    expect(zoneQualitySpy).toHaveBeenLastCalledWith('high')
    expect(maxLightsSpy).toHaveBeenLastCalledWith(10)
    hostPriv.zoneHandle!.renderPrePasses(mockRenderer, hostPriv.scene, reflectCam)
    expect(renderSpy).toHaveBeenCalledTimes(1)

    await hostPriv.loadZoneScene(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, true)
    expect(maxLightsSpy).toHaveBeenLastCalledWith(10)
    hostPriv.zoneHandle!.renderPrePasses(mockRenderer, hostPriv.scene, reflectCam)
    expect(renderSpy).toHaveBeenCalledTimes(2)
    host.destroy()
  })

  it('detectSoftwareWebglRenderer distinguishes SwiftShader/software adapters from hardware GPUs', () => {
    const makeRenderer = (unmasked: string | null, baseRenderer: string): THREE.WebGLRenderer =>
      ({
        getContext: () => ({
          RENDERER: 0x1f01,
          getExtension: (name: string) =>
            name === 'WEBGL_debug_renderer_info' && unmasked !== null ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : null,
          getParameter: (param: number) => (param === 0x9246 ? unmasked : baseRenderer),
        }),
      }) as unknown as THREE.WebGLRenderer

    expect(
      detectSoftwareWebglRenderer(
        makeRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', 'WebKit WebGL'),
      ),
    ).toBe(true)
    expect(detectSoftwareWebglRenderer(makeRenderer('llvmpipe (LLVM 15.0.7, 256 bits)', 'Mesa'))).toBe(true)
    expect(detectSoftwareWebglRenderer(makeRenderer(null, 'Microsoft Basic Render Driver'))).toBe(true)
    expect(
      detectSoftwareWebglRenderer(
        makeRenderer('ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 (0x00002184) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'WebKit WebGL'),
      ),
    ).toBe(false)
  })

  it('pauses 3D rendering completely on renderThrottled and skips stepSimulationFrame work during zoneLoadingSeq > 1', async () => {
    const container = document.createElement('div')
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore(3000)
    const onSnapshot = vi.fn()
    const host = new Ws3dWorldHost({
      container, coordinator, zoneDef: STARTER_ZONE_DEF, groundManifest: STARTER_ZONE_GROUND_MANIFEST,
      audioBridge: new WuxiaAudioBridge({ initialMuted: true }), onSnapshot,
    })
    const hostPriv = host as unknown as {
      zoneHandle: Ws3dProtoZoneHandle | null
      zoneLoadingSeq: number
      actorLayer: { update: (...args: unknown[]) => void }
      renderer: { render: () => void } | null
    }
    for (let i = 0; i < 40 && !hostPriv.zoneHandle; i += 1) await flushMicrotasks()
    const actorSpy = vi.spyOn(hostPriv.actorLayer, 'update')

    // Throttled opaque modal pauses 3D actor/render passes cleanly even across >100ms elapsed frames.
    host.setRenderThrottled(true)
    onSnapshot.mockClear()
    for (let i = 0; i < 6; i += 1) host.stepSimulationFrame(50)
    expect(actorSpy).not.toHaveBeenCalled()
    expect(onSnapshot).toHaveBeenCalledTimes(6)

    // Unthrottling resumes 3D updates immediately.
    host.setRenderThrottled(false)
    host.stepSimulationFrame(16)
    expect(actorSpy).toHaveBeenCalledTimes(1)

    // Active zone switch load skips simulation & snapshot projections until load finishes.
    const stepSpy = vi.spyOn(coordinator, 'stepFrame')
    onSnapshot.mockClear()
    hostPriv.zoneLoadingSeq = 2
    host.stepSimulationFrame(16)
    expect(stepSpy).not.toHaveBeenCalled()
    expect(onSnapshot).not.toHaveBeenCalled()
    hostPriv.zoneLoadingSeq = 0

    host.destroy()
  })
})
