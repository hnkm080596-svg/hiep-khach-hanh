// Real Three.js runtime invariants for constant light budgets, Mesh vs InstancedMesh split,
// idle VFX matrix pruning, forceSinglePass audit, material swap stability, and activity preloads.
// @vitest-environment jsdom

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import { CONVOY_ESCORT_ROUTES } from '@/core/convoy/ConvoyEscortRuntime'
import { DUNGEON_ARENA_BLUEPRINTS } from '@/core/dungeon/DungeonArenaRuntime'
import { KY_NGO_9D_BOSS_TEMPLATE_ID } from '@/core/ky-ngo/KyNgoCombatTrialHelper'
import { SECT_EXIT_FORMATIONS } from '@/core/sect/SectExitTrialRuntime'
import { resolveAllActivityPreloadPacks, resolveActivityPreloadPacksFor, resolveEquippedSkillPreloadPresets } from './ws3dActivityPreload'
import { Ws3dActorLayer } from './ws3dActorLayer'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dDayNightController } from './ws3dDayNight'
import { Ws3dDynamicLightPool } from './ws3dDynamicLightPool'
import { getPrewarmMaterialSig, renderHostSceneFrame } from './ws3dHostPrewarm'
import { WS3D_QUALITY_SPECS } from './ws3dLivingWorldTypes'
import { freezeWs3dStaticSubtree, getShared1x1WhiteTexture, setWs3dSubtreeActive, swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import { Ws3dOverworldFishingRig } from './ws3dOverworldFishingRig'
import { buildProtoInstancedBatches, buildProtoStaticActors, type ProtoActorsBuildContext } from './ws3dProtoActors'
import type { ProtoMeshPart } from './ws3dProtoMeshBank'
import { ws3dWutongSceneSchema } from './ws3dProtoSchema'
import { createWs3dShaderUniforms } from './ws3dShaders'
import { Ws3dVfxLayer } from './ws3dVfxLayer'
import { createPlanarWaterReflection } from './ws3dWaterReflection'

function countReachableVisibleNodes(root: THREE.Object3D): number {
  let count = 0
  const walk = (node: THREE.Object3D): void => {
    if (!node.visible) return
    count += 1
    for (const c of node.children) walk(c)
  }
  walk(root)
  return count
}

function collectForceSinglePassViolations(root: THREE.Object3D): string[] {
  const issues: string[] = []
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh || obj instanceof THREE.Sprite)) return
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const m of mats) {
      if (!m || !m.transparent || m.side !== THREE.DoubleSide) continue
      if (m.blending === THREE.NormalBlending && m.depthWrite) continue
      if ((m as { forceSinglePass?: boolean }).forceSinglePass !== true) {
        issues.push(`${obj.name || obj.type}:${m.type}`)
      }
    }
  })
  return issues
}

describe('game/ws3d: WS3D render performance runtime invariants', () => {
  it('Invariant 1: locks PointLight slot count to 12 across zones and protects light ancestors', () => {
    const emptyRoot = new THREE.Group(); const crowdedRoot = new THREE.Group()
    const disposables: { dispose: () => void }[] = []
    const emitters20 = Array.from({ length: 20 }, (_, i) => ({
      id: `l_${i}`, pos: [i * 3, 2, 0] as const, color: '#ffba5c', intensity: 4, distance: 12,
    }))
    const emptyPool = new Ws3dDynamicLightPool(emptyRoot, [], disposables)
    const crowdedPool = new Ws3dDynamicLightPool(crowdedRoot, emitters20, disposables)
    const l0 = emptyRoot.children.filter((c): c is THREE.PointLight => c instanceof THREE.PointLight)
    const l20 = crowdedRoot.children.filter((c): c is THREE.PointLight => c instanceof THREE.PointLight)
    expect(l0).toHaveLength(12); expect(l20).toHaveLength(12)
    expect(emptyRoot.userData.ws3dHasLight).toBe(true)

    for (const profile of ['low', 'medium', 'high', 'ultra'] as const) {
      const budget = WS3D_QUALITY_SPECS[profile].maxPointLights
      crowdedPool.syncVisibleBudget(budget)
      expect(l20.filter((l) => l.visible)).toHaveLength(budget)
      expect(l20[11]!.visible).toBe(profile === 'ultra')
      if (budget < 12) {
        expect(l20[11]!.position.y).toBe(-1000)
        expect(l20[11]!.intensity).toBe(0)
        expect(l20[11]!.distance).toBe(0.01)
      }
    }
    setWs3dSubtreeActive(crowdedRoot, false)
    expect(crowdedRoot.visible).toBe(true)
    const reflScene = new THREE.Scene(); reflScene.add(crowdedRoot)
    const refl = createPlanarWaterReflection(0); refl.addExcludedObject(crowdedRoot)
    const mockReflGl = {
      getDrawingBufferSize: (v: THREE.Vector2) => v.set(640, 360),
      getRenderTarget: () => null, setRenderTarget: () => undefined,
      render: () => { expect(crowdedRoot.visible).toBe(true) },
    } as unknown as THREE.WebGLRenderer
    refl.renderPrePasses(mockReflGl, reflScene, new THREE.PerspectiveCamera())
    expect(crowdedRoot.visible).toBe(true)
    refl.dispose(); emptyPool.dispose(); crowdedPool.dispose()
  })

  it('Invariant 2: isolates Mesh vs InstancedMesh materials and depthMaterials without _depthMaterial sharing', () => {
    const scene = ws3dWutongSceneSchema.parse({
      schemaVersion: '1.0.0-ws3d-wutong-proto',
      sourceMap: 'Map25/LV_25_S2',
      originOffsetM: [0, 0, 0],
      boundsM: { minX: -20, maxX: 20, minZ: -20, maxZ: 20, minY: -2, maxY: 10 },
      landscape: { glb: 'landscape.glb', albedoTexture: 'textures/albedo.png', heightfieldUrl: 'heightfield.json' },
      meshes: {
        prop_box: { glb: 'meshes/prop_box.glb', category: 'prop', castShadow: true },
        tree_cut: { glb: 'meshes/tree_cut.glb', category: 'foliage', isFoliage: true, castShadow: true, windSway: 0.2 },
      },
      staticActors: [
        { id: 'single_box', meshSlot: 'prop_box', pos: [0, 0, 0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
        { id: 'single_tree', meshSlot: 'tree_cut', pos: [2, 0, 0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
      ],
      instancedBatches: [
        { meshSlot: 'prop_box', source: 'jh_ism', isFoliage: false, transforms: [[4, 0, 0, 0, 0, 0, 1, 1, 1, 1], [6, 0, 0, 0, 0, 0, 1, 1, 1, 1]] },
        { meshSlot: 'tree_cut', source: 'foliage', isFoliage: true, transforms: [[8, 0, 0, 0, 0, 0, 1, 1, 1, 1], [10, 0, 0, 0, 0, 0, 1, 1, 1, 1]] },
      ],
      anchors: { spawn: [0, 0, 0], shrine: [0, 0, 0], playableBoundsM: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 }, worldScalePxPerMeter: 46 },
    })
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat); tex.needsUpdate = true
    const mkPart = (withAttr: boolean): ProtoMeshPart => {
      const geometry = new THREE.BoxGeometry(1, 1, 1)
      if (withAttr) {
        const count = geometry.getAttribute('position').count
        geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 4).fill(1), 4))
        geometry.setAttribute('tangent', new THREE.BufferAttribute(new Float32Array(count * 4).fill(1), 4))
      }
      return { geometry, baseMaterial: new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff }), localMatrix: new THREE.Matrix4(), slotIndex: 0, embeddedTextures: [] }
    }
    const root = new THREE.Group(); const disposables: { dispose: () => void }[] = []
    const ctx: ProtoActorsBuildContext = {
      root, scene, meshBank: new Map([['prop_box', [mkPart(false)]], ['tree_cut', [mkPart(true)]]]),
      overrideTextures: new Map(), depthMatCache: new Map(), sharedUniforms: createWs3dShaderUniforms(),
      terrainMeshes: [], occluderMeshes: [], occluderGroups: [], disposables,
    }
    buildProtoStaticActors(ctx); buildProtoInstancedBatches(ctx)
    const meshes: THREE.Mesh[] = []; const insts: THREE.InstancedMesh[] = []
    root.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) insts.push(o)
      else if (o instanceof THREE.Mesh) meshes.push(o)
    })
    expect(meshes.length).toBeGreaterThanOrEqual(2); expect(insts).toHaveLength(2)
    for (const m of meshes) for (const inst of insts) expect(inst.material).not.toBe(m.material)
    const opaqueInst = insts.find((i) => i.userData.ws3dMeshSlot === 'prop_box')!
    const foliageInst = insts.find((i) => i.userData.ws3dMeshSlot === 'tree_cut')!
    const foliageMesh = meshes.find((m) => m.userData.ws3dMeshSlot === 'tree_cut')!
    expect(opaqueInst.customDepthMaterial).toBeInstanceOf(THREE.MeshDepthMaterial)
    expect(foliageInst.customDepthMaterial).toBeInstanceOf(THREE.MeshDepthMaterial)
    expect(foliageInst.customDepthMaterial).not.toBe(foliageMesh.customDepthMaterial)
    expect(opaqueInst.customDepthMaterial).not.toBe(foliageInst.customDepthMaterial)
    for (const d of disposables) d.dispose(); tex.dispose()
  })

  it('Invariant 3 & 4: prunes idle VFX nodes <= 30, preserves livePixel proxies & lights, and enforces single-pass', () => {
    const cache = new Ws3dAssetCache()
    const vfx = new Ws3dVfxLayer(cache)
    const lights: THREE.PointLight[] = []
    vfx.root.traverse((o) => { if (o instanceof THREE.PointLight) lights.push(o) })
    expect(lights).toHaveLength(4)
    expect(lights.every((l) => l.visible)).toBe(true)
    expect(countReachableVisibleNodes(vfx.root)).toBeLessThanOrEqual(30)

    const actors = new Ws3dActorLayer(cache)
    const fishing = new Ws3dOverworldFishingRig()
    expect(collectForceSinglePassViolations(vfx.root)).toEqual([])
    expect(collectForceSinglePassViolations(actors.root)).toEqual([])
    expect(collectForceSinglePassViolations(fishing.root)).toEqual([])

    const sub = new THREE.Group(); setWs3dSubtreeActive(sub, false); sub.position.set(12, 3, -7)
    setWs3dSubtreeActive(sub, true)
    expect(sub.matrixWorld.elements.slice(12, 15)).toEqual([12, 3, -7])

    const scene = new THREE.Scene(); scene.matrixAutoUpdate = false
    const hiddenStatic = new THREE.Group(); hiddenStatic.visible = false; hiddenStatic.position.set(5, 0, 0)
    const hiddenProxy = new THREE.Group(); hiddenProxy.visible = false; hiddenProxy.userData.ws3dKeepMatrixWhenHidden = true; hiddenProxy.position.set(9, 1, -2)
    const dynParent = new THREE.Group(); const dynChild = new THREE.Group(); dynChild.userData.ws3dDynamicMatrix = true
    dynParent.add(dynChild); freezeWs3dStaticSubtree(dynParent)
    expect(dynParent.matrixWorldAutoUpdate).toBe(true)
    scene.add(hiddenStatic, hiddenProxy)
    renderHostSceneFrame({
      renderer: null, scene, camera: new THREE.PerspectiveCamera(), zoneHandle: null, postPipeline: null,
      qualityProfile: 'medium', reflectionWarmReady: false, focusPos: new THREE.Vector3(), pWorld: { wx: 0, wz: 0 },
      smoothHeroY: 0, dayNightState: new Ws3dDayNightController().getState(), elapsedSec: 1, activeWeather: 'clear',
    })
    expect(hiddenStatic.matrixWorld.elements[12]).toBe(0)
    expect(hiddenProxy.matrixWorld.elements.slice(12, 15)).toEqual([9, 1, -2])
    expect(scene.matrixAutoUpdate).toBe(false)

    fishing.dispose(); actors.dispose(); vfx.dispose(); cache.disposeAll()
  })

  it('reuses pooled enemy ActorVisualBindings across waves and drains pool on clearEnemies', () => {
    const cache = new Ws3dAssetCache()
    const actors = new Ws3dActorLayer(cache)
    const mkActor = (id: string, kind: 'player' | 'enemy', spritePackId: string): WorldActorVisualState => ({
      id, kind, templateId: spritePackId, spritePackId, displayName: id, x: 100, y: 100,
      facing: 'south', pose: 'idle', hp: 100, maxHp: 100, mp: 10, maxMp: 10, ward: 0,
      alive: true, moveSpeedPxPerSec: 120, isMoving: false, isResting: false,
      isSelectedTarget: false, hitFlashRemainingMs: 0, activeSeals: [],
    })
    const hero = mkActor('hero', 'player', 'hero_mortal_auth')
    actors.update(hero, [mkActor('wave1_mob', 'enemy', 'mob_son_tac_bc003')], 1, 0, false)
    const bindingA = actors.getEnemyNodesDiagnostic().get('wave1_mob')
    actors.update(hero, [], 2, 0, false)
    actors.update(hero, [mkActor('wave2_mob', 'enemy', 'mob_am_khi_thu_giang_ho')], 3, 0, false)
    const bindingB = actors.getEnemyNodesDiagnostic().get('wave2_mob')
    expect(bindingA).toBeDefined(); expect(bindingB).toBeDefined()
    expect((bindingB as { binding?: unknown }).binding).toBe((bindingA as { binding?: unknown }).binding)
    actors.clearEnemies()
    expect(actors.getEnemyNodesDiagnostic().size).toBe(0)
    actors.dispose(); cache.disposeAll()
  })

  it('Invariant 5 & 6: differentiates prewarm sigs, avoids map-swap compiles, and resolves all activity preloads', () => {
    const stdA = new THREE.MeshStandardMaterial({ alphaTest: 0, vertexColors: false, side: THREE.FrontSide, transparent: false })
    const stdB = new THREE.MeshStandardMaterial({ alphaTest: 0.5, vertexColors: true, side: THREE.DoubleSide, transparent: true })
    const shA = new THREE.ShaderMaterial({ defines: { FOIL: 1 }, fragmentShader: 'void main(){gl_FragColor=vec4(1.0);}' })
    const shB = new THREE.ShaderMaterial({ defines: { FOIL: 2 }, fragmentShader: 'void main(){gl_FragColor=vec4(0.5);}' })
    const sigs = new Set([
      getPrewarmMaterialSig(stdA, new THREE.Mesh()),
      getPrewarmMaterialSig(stdA, new THREE.InstancedMesh(new THREE.BoxGeometry(), stdA, 1)),
      getPrewarmMaterialSig(stdB, new THREE.Mesh()),
      getPrewarmMaterialSig(shA, new THREE.Mesh()),
      getPrewarmMaterialSig(shB, new THREE.Mesh()),
    ])
    expect(sigs.size).toBe(5)

    const swappable = new THREE.MeshBasicMaterial({ map: getShared1x1WhiteTexture() })
    const dm = new THREE.MeshDepthMaterial({ map: getShared1x1WhiteTexture() })
    const nextTex = new THREE.DataTexture(new Uint8Array([0, 255, 0, 255]), 1, 1, THREE.RGBAFormat); nextTex.needsUpdate = true
    const beforeVer = swappable.version; const dmBeforeVer = dm.version
    swapWs3dMaterialMap(swappable, nextTex); swapWs3dMaterialMap(swappable, null); swapWs3dMaterialMap(dm, nextTex)
    expect(swappable.version).toBe(beforeVer); expect(dm.version).toBe(dmBeforeVer)
    const bare = new THREE.MeshBasicMaterial()
    swapWs3dMaterialMap(bare, nextTex)
    expect(bare.version).toBeGreaterThan(0)

    const allPacks = new Set(resolveAllActivityPreloadPacks())
    for (const bp of Object.values(DUNGEON_ARENA_BLUEPRINTS)) {
      expect(allPacks.has(bp.eliteSpritePackId)).toBe(true); expect(allPacks.has(bp.bossSpritePackId)).toBe(true)
    }
    for (const f of Object.values(SECT_EXIT_FORMATIONS)) expect(allPacks.has(f.spritePackId)).toBe(true)
    expect(CONVOY_ESCORT_ROUTES.length).toBeGreaterThan(0)
    expect(resolveActivityPreloadPacksFor('convoy')).toContain('mob_son_tac_bc003')
    for (const id of ['mob_son_tac_bc003', 'mob_am_khi_thu_giang_ho', 'mob_dao_khach_giang_ho', 'boss_tam_ma_tong_su']) {
      expect(allPacks.has(id)).toBe(true)
    }
    expect(allPacks.has(KY_NGO_9D_BOSS_TEMPLATE_ID)).toBe(false)
    const vdPresets = resolveEquippedSkillPreloadPresets(['vo_dang_thai_cuc_kiem', 'vd_chan_vo_that_tiet_kiem', 'the_van_dap_khong'])
    expect(vdPresets).toEqual(expect.arrayContaining(['vd_thai_cuc_kiem_climax', 'vd_cv_sky_sword_drop', 'vd_cv_sky_sword_impact', 'tp_the_van_cloud_step']))
    stdA.dispose(); stdB.dispose(); shA.dispose(); shB.dispose(); swappable.dispose(); bare.dispose(); dm.dispose(); nextTex.dispose()
  })
})
