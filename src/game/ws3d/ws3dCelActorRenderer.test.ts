// Unit tests for direct 3D cel-anime actors, 3D ink outline LOD, jade X-Ray, weapon sync, pelvis tracking, and gear hooks.

import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'
import { DEFAULT_PRODUCTION_ZONE_ENTRIES } from '@/data/world/giaHungTownCatalog'
import { WUXIA_FORBIDDEN_POSES } from '@/presentation/assets/wuxiaSpritePack'
import { Ws3dActorLayer } from './ws3dActorLayer'
import {
  applyActorSkinSlotMaterialOverrides,
  findActorBoneForSlot,
  getActorSkinSlotDescriptor,
  WS3D_ACTOR_SKIN_SLOT_IDS,
  WS3D_ACTOR_SKIN_SLOTS,
  ws3dActorSkinSlotIdSchema,
} from './ws3dActorSkinSlots'
import {
  createActorBinding, createActorSharedAssets, disposeActorBinding, disposeActorSharedAssets,
  resolveHeroEquipmentVisuals, resolveNpcDialogPose, stepBindingCelVisuals,
} from './ws3dActorUi'
import { Ws3dAssetCache } from './ws3dAssets'
import {
  COMPASS_TO_YAW_RAD,
  WS3D_ACTORS_SCHEMA_VERSION,
  Ws3dCelActorCache,
  ws3dActorsManifestSchema,
} from './ws3dCelActorRenderer'
import {
  applyCelAnimeRigMaterials,
  getSharedCelGradientMap,
  WS3D_DEFAULT_OUTLINE_WIDTH,
  WS3D_INK_OUTLINE_HEX,
  WS3D_XRAY_JADE_HEX,
} from './ws3dCelShader'
import {
  computeDeterministicPhaseOffsetSec,
  directionFromDeltaXZ,
  NPC_ARCHETYPE_PACK_IDS,
  NPC_VISUAL_PACK_MAP,
  resolveNpcActorPackId,
} from './ws3dNpcVisualCatalog'

function buildMockSkinnedGltf(): GLTF {
  const root = new THREE.Group()
  root.name = 'ActorRoot'

  const hip = new THREE.Bone()
  hip.name = 'Bip001'
  const chest = new THREE.Bone()
  chest.name = 'Bip001_Spine'
  chest.position.set(0, 0.9, 0)
  const head = new THREE.Bone()
  head.name = 'Bip001 Head'
  head.position.set(0, 0.7, 0)
  const rightHand = new THREE.Bone()
  rightHand.name = 'Bip001 R Hand'
  rightHand.position.set(0.35, 0.1, 0.15)
  chest.add(head, rightHand)
  hip.add(chest)
  root.add(hip)

  const geo = new THREE.BoxGeometry(0.4, 1.8, 0.3)
  const count = geo.attributes.position!.count
  const skinIndices = new Uint16Array(count * 4)
  const skinWeights = new Float32Array(count * 4)
  for (let i = 0; i < count; i += 1) {
    skinIndices[i * 4] = 0
    skinWeights[i * 4] = 1
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4))
  geo.setAttribute('skinWeight', new THREE.Uint16BufferAttribute(skinWeights, 4))

  const tex = new THREE.DataTexture(new Uint8Array([220, 180, 150, 255]), 1, 1, THREE.RGBAFormat)
  const coatMat = new THREE.MeshStandardMaterial({ name: 'ba026_clotha', map: tex })
  const bodyMat = new THREE.MeshStandardMaterial({ name: 'ba026_clothb', map: tex })
  const hairMat = new THREE.MeshStandardMaterial({ name: 'ba026_hair_cutout', map: tex, alphaTest: 0.42 })
  const hatMat = new THREE.MeshStandardMaterial({ name: 'hkh_bamboo_hat', map: tex })
  const swordMat = new THREE.MeshStandardMaterial({ name: 'hkh_truong_kiem', map: tex })

  const mesh = new THREE.SkinnedMesh(geo, [coatMat, bodyMat, hairMat, hatMat, swordMat])
  mesh.name = 'vo_mon_nam_ba026_mesh'
  mesh.bind(new THREE.Skeleton([hip, chest, head, rightHand]))
  root.add(mesh)

  const makeClip = (name: string): THREE.AnimationClip =>
    new THREE.AnimationClip(name, 1.0, [new THREE.VectorKeyframeTrack('Bip001.position', [0, 1], [0, 0, 0, 0, 0.05, 0])])

  return {
    scene: root,
    scenes: [root],
    animations: ['idle', 'walk', 'run', 'attack', 'hurt', 'die', 'rest'].map(makeClip),
    cameras: [],
    asset: { version: '2.0' },
    parser: {} as GLTF['parser'],
    userData: {},
  }
}

const VALID_MANIFEST = {
  schemaVersion: WS3D_ACTORS_SCHEMA_VERSION,
  packs: {
    vo_mon_nam_ba026: {
      file: 'vo_mon_nam_ba026.glb',
      heightM: 1.93,
      radiusM: 0.42,
      triCount: 5844,
      clips: ['idle', 'walk', 'run', 'attack', 'hurt', 'die', 'rest'],
      outlineThickness: WS3D_DEFAULT_OUTLINE_WIDTH,
    },
  },
}

describe('game/ws3d: direct 3D cel-anime actor renderer, outline/shadow LOD, weapon sync, and pelvis tracking', () => {
  it('validates actor manifest schema and rejects forbidden pose keys', () => {
    expect(ws3dActorsManifestSchema.safeParse(VALID_MANIFEST).success).toBe(true)
    const bad = {
      ...VALID_MANIFEST,
      packs: {
        vo_mon_nam_ba026: {
          ...VALID_MANIFEST.packs.vo_mon_nam_ba026,
          clips: ['idle', WUXIA_FORBIDDEN_POSES[0]],
        },
      },
    }
    expect(ws3dActorsManifestSchema.safeParse(bad).success).toBe(false)
  })

  it('builds lifted HD-2D 3-band toon ramp, skinned ink outline, and GreaterDepth X-Ray pass', () => {
    const gradA = getSharedCelGradientMap()
    const gradB = getSharedCelGradientMap()
    expect(gradA).toBe(gradB)
    expect(gradA.minFilter).toBe(THREE.NearestFilter)
    expect(gradA.magFilter).toBe(THREE.NearestFilter)
    expect((gradA.image.data as Uint8Array)[0]).toBeGreaterThanOrEqual(150)

    const gltf = buildMockSkinnedGltf()
    const matSet = applyCelAnimeRigMaterials(gltf.scene, WS3D_DEFAULT_OUTLINE_WIDTH)
    expect(matSet.celMaterials).toHaveLength(5)
    expect(matSet.celMaterials[1]!.gradientMap).toBe(gradA)
    expect(matSet.celMaterials[2]!.alphaTest).toBeCloseTo(0.42, 4)
    expect(matSet.celMaterials[2]!.side).toBe(THREE.DoubleSide)
    expect(matSet.outlineMeshes).toHaveLength(1)
    expect(matSet.outlineMeshes[0] instanceof THREE.SkinnedMesh).toBe(true)
    expect(matSet.outlineMeshes[0]!.frustumCulled).toBe(false)
    expect(matSet.outlineMaterials[0]!.color.getHex()).toBe(WS3D_INK_OUTLINE_HEX)
    expect(matSet.xrayMeshes).toHaveLength(1)
    expect(matSet.xrayMeshes[0] instanceof THREE.SkinnedMesh).toBe(true)
    expect(matSet.xrayMeshes[0]!.frustumCulled).toBe(false)
    expect(matSet.xrayMaterials[0]!.depthFunc).toBe(THREE.GreaterDepth)
    expect(matSet.xrayMaterials[0]!.color.getHex()).toBe(WS3D_XRAY_JADE_HEX)
    matSet.dispose()
  })

  it('exposes canonical swappable actor skin slots and applies live 3D rig overrides cleanly', async () => {
    expect(WS3D_ACTOR_SKIN_SLOT_IDS).toEqual(['hat', 'coat', 'vest', 'sash', 'trousers', 'weapon_right_hand'])
    for (const slotId of WS3D_ACTOR_SKIN_SLOT_IDS) {
      expect(ws3dActorSkinSlotIdSchema.safeParse(slotId).success).toBe(true)
      const desc = getActorSkinSlotDescriptor(slotId)
      expect(desc).toBe(WS3D_ACTOR_SKIN_SLOTS[slotId])
      expect(desc.uvRegion.uMin).toBeGreaterThanOrEqual(0)
      expect(desc.uvRegion.uMax).toBeLessThanOrEqual(1)
      expect(desc.uvRegion.vMin).toBeGreaterThanOrEqual(0)
      expect(desc.uvRegion.vMax).toBeLessThanOrEqual(1)
      expect(desc.uvRegion.uMax).toBeGreaterThan(desc.uvRegion.uMin)
      expect(desc.uvRegion.vMax).toBeGreaterThan(desc.uvRegion.vMin)
    }

    const mockTemplate = buildMockSkinnedGltf()
    expect(findActorBoneForSlot(mockTemplate.scene, 'hat')?.name).toBe('Bip001 Head')
    expect(findActorBoneForSlot(mockTemplate.scene, 'weapon_right_hand')?.name).toBe('Bip001 R Hand')
    expect(findActorBoneForSlot(mockTemplate.scene, 'coat')?.name).toBe('Bip001_Spine')

    const standaloneSet = applyCelAnimeRigMaterials(buildMockSkinnedGltf().scene, WS3D_DEFAULT_OUTLINE_WIDTH)
    expect(applyActorSkinSlotMaterialOverrides(standaloneSet.celMaterials, 'hat', { tintColor: 0xc29b61 })).toBe(1)
    standaloneSet.dispose()

    const mockFetch = (async (input: RequestInfo | URL): Promise<Response> => {
      if (String(input).endsWith('manifest.json')) return { ok: true, json: async () => VALID_MANIFEST } as Response
      return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer } as Response
    }) as typeof fetch
    const cache = new Ws3dCelActorCache({ baseUrl: '/', fetchFn: mockFetch, parseGlbFn: async () => mockTemplate })
    const hero = (await cache.loadActor('vo_mon_nam_ba026'))!

    const customSwordA = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.1, 0.05))
    const customSwordB = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.2, 0.05))
    expect(hero.applySkinSlotOverride('weapon_right_hand', { attachmentMesh: customSwordA })).toBe(true)
    expect(customSwordA.parent?.name).toBe('Bip001 R Hand')
    expect(hero.applySkinSlotOverride('weapon_right_hand', { attachmentMesh: customSwordB })).toBe(true)
    expect(customSwordA.parent).toBeNull()
    expect(customSwordB.parent?.name).toBe('Bip001 R Hand')
    expect(hero.clearSkinSlotAttachment('weapon_right_hand')).toBe(true)
    expect(customSwordB.parent).toBeNull()

    const altTex = new THREE.DataTexture(new Uint8Array([120, 140, 175, 255]), 1, 1, THREE.RGBAFormat)
    expect(hero.applySkinSlotOverride('coat', { tintColor: 0xd8cdb8, texture: altTex })).toBe(true)
    expect(hero.getActiveSkinSlotOverrides()).toEqual(expect.arrayContaining(['weapon_right_hand', 'coat']))

    altTex.dispose()
    customSwordA.geometry.dispose()
    customSwordB.geometry.dispose()
    hero.dispose()
    cache.dispose()
  })

  it('mounts direct 3D cel rigs with outline/shadow distance LOD, 30/18/10FPS cadence, day/night & hitFlash, and gear hooks', async () => {
    let glbFetchCount = 0
    const mockTemplate = buildMockSkinnedGltf()
    const mockFetch = (async (input: RequestInfo | URL): Promise<Response> => {
      const url = String(input)
      if (url.endsWith('manifest.json')) return { ok: true, json: async () => VALID_MANIFEST } as Response
      glbFetchCount += 1
      return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer } as Response
    }) as typeof fetch

    const cache = new Ws3dCelActorCache({ baseUrl: '/', fetchFn: mockFetch, parseGlbFn: async () => mockTemplate })
    const [hero, nearMob, midMob, farMob] = await Promise.all([
      cache.loadActor('vo_mon_nam_ba026'),
      cache.loadActor('vo_mon_nam_ba026'),
      cache.loadActor('vo_mon_nam_ba026'),
      cache.loadActor('vo_mon_nam_ba026'),
    ])
    expect(glbFetchCount).toBe(1)
    expect(hero!.is3dCelActive()).toBe(true)

    // Root mounts modelPivot directly with real 3D body + skinned outline + jade X-Ray siblings (zero 2D card).
    const pivot = (hero as unknown as { modelPivot: THREE.Group }).modelPivot
    const matSet = (hero as unknown as { materialSet: { bodyMeshes: THREE.Mesh[]; outlineMeshes: THREE.Mesh[]; xrayMeshes: THREE.Mesh[]; celUniforms: Array<{ uHitFlash: { value: number }; uNightFactor: { value: number } }> } }).materialSet
    expect(pivot.parent).toBe(hero!.root)
    expect(matSet.bodyMeshes.length).toBeGreaterThanOrEqual(1)
    expect(matSet.outlineMeshes.length).toBeGreaterThanOrEqual(1)
    expect(matSet.xrayMeshes.length).toBeGreaterThanOrEqual(1)
    expect(matSet.bodyMeshes.every((m) => !m.frustumCulled)).toBe(true)
    expect(matSet.outlineMeshes.every((m) => !m.frustumCulled)).toBe(true)
    expect(matSet.xrayMeshes.every((m) => !m.frustumCulled && !m.visible)).toBe(true)

    // Occlusion, day/night tint, and hitFlash forward directly to the 3D cel material set.
    hero!.setOccluded(true)
    expect(matSet.xrayMeshes.every((m) => m.visible)).toBe(true)
    hero!.setOccluded(false)
    expect(matSet.xrayMeshes.every((m) => !m.visible)).toBe(true)
    hero!.setHitFlash(0.68)
    expect(matSet.celUniforms[0]!.uHitFlash.value).toBeCloseTo(0.68, 4)
    hero!.applyDayNight(0.75, new THREE.Color(0x99b8ff))
    expect(matSet.celUniforms[0]!.uNightFactor.value).toBeCloseTo(0.75, 4)

    // Discrete 8-way direction snap & forbidden pose normalization ('rest').
    hero!.setPose(WUXIA_FORBIDDEN_POSES[0], 'east', 1 / 60, 0, true)
    expect(hero!.getActiveAction()).toBe('rest')
    expect(hero!.getSnappedYawRad()).toBeCloseTo(COMPASS_TO_YAW_RAD.east, 5)
    expect(pivot.rotation.y).toBeCloseTo(COMPASS_TO_YAW_RAD.east, 5)

    // Instant gear attach + material tint work live on 3D skeleton.
    const gear = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1))
    expect(hero!.attachGearMesh('Bip001_Spine', gear)).toBe(true)
    hero!.setMaterialTint(0xf4ead8)

    // Smooth 60 FPS Hero interpolation + 30/18/10 FPS mob distance LOD + shadow (<18m) and 3D outline (<22m) LOD.
    const h0 = hero!.getMixerStepCount()
    const n0 = nearMob!.getMixerStepCount()
    const m0 = midMob!.getMixerStepCount()
    const f0 = farMob!.getMixerStepCount()
    for (let i = 0; i < 60; i += 1) {
      hero!.setPose('run', 'south-east', 1 / 60, 0, true)
      nearMob!.setPose('walk', 'west', 1 / 60, 12, false)
      midMob!.setPose('walk', 'north', 1 / 60, 24, false)
      farMob!.setPose('idle', 'south', 1 / 60, 40, false)
    }

    expect(hero!.getMixerStepCount() - h0).toBeGreaterThanOrEqual(59)
    expect(hero!.getMixerStepCount() - h0).toBeLessThanOrEqual(61)
    expect(nearMob!.getMixerStepCount() - n0).toBeGreaterThanOrEqual(29)
    expect(nearMob!.getMixerStepCount() - n0).toBeLessThanOrEqual(31)
    expect(midMob!.getMixerStepCount() - m0).toBeGreaterThanOrEqual(15)
    expect(midMob!.getMixerStepCount() - m0).toBeLessThanOrEqual(20)
    expect(farMob!.getMixerStepCount() - f0).toBeGreaterThanOrEqual(9)
    expect(farMob!.getMixerStepCount() - f0).toBeLessThanOrEqual(11)

    expect(hero!.isCastingShadow()).toBe(true)
    expect(nearMob!.isCastingShadow()).toBe(true)
    expect(midMob!.isCastingShadow()).toBe(false)
    expect(farMob!.isCastingShadow()).toBe(false)
    expect(hero!.isOutlineActive()).toBe(true)
    expect(nearMob!.isOutlineActive()).toBe(true)
    expect(midMob!.isOutlineActive()).toBe(false)
    expect(farMob!.isOutlineActive()).toBe(false)
    const midOutlines = (midMob as unknown as { materialSet: { outlineMeshes: THREE.Mesh[] } }).materialSet.outlineMeshes
    expect(midOutlines.every((m) => !m.visible)).toBe(true)

    hero!.dispose()
    nearMob!.dispose()
    midMob!.dispose()
    farMob!.dispose()
    cache.dispose()
  })

  it('returns null cleanly in headless or network-failure environments without throwing', async () => {
    const failingFetch = (async (): Promise<Response> => {
      throw new Error('offline')
    }) as typeof fetch
    const cache = new Ws3dCelActorCache({ baseUrl: '/', fetchFn: failingFetch })
    expect(await cache.loadManifest()).toBeNull()
    expect(await cache.loadActor('vo_mon_nam_ba026')).toBeNull()
    cache.dispose()
  })

  it('maps all 59 world NPCs across 11 zones to 34 archetypes with deterministic phases and 8-way facing', () => {
    const coreCombatPacks = new Set([
      'vo_mon_nam_ba026', 'vo_mon_nu_dd001', 'mob_moc_nhan_za001', 'mob_son_tac_bc003', 'boss_tam_ma_tong_su',
    ])
    const archetypeSet = new Set(NPC_ARCHETYPE_PACK_IDS)
    expect(NPC_ARCHETYPE_PACK_IDS).toHaveLength(34)
    expect(archetypeSet.size).toBe(34)
    for (const packId of NPC_ARCHETYPE_PACK_IDS) expect(coreCombatPacks.has(packId)).toBe(false)

    const seenNpcIds = new Set<string>()
    const usedPacks = new Set<string>()
    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      for (const npc of entry.zoneDef.npcPlacements ?? []) {
        seenNpcIds.add(npc.npcId)
        const mapped = NPC_VISUAL_PACK_MAP[npc.npcId]
        expect(mapped, `Missing NPC_VISUAL_PACK_MAP entry for ${npc.npcId}`).toBeDefined()
        expect(archetypeSet.has(mapped!), `Pack ${mapped} not in 34 archetypes`).toBe(true)
        expect(resolveNpcActorPackId(npc.npcId, npc.role)).toBe(mapped)
        usedPacks.add(mapped!)
      }
    }
    expect(seenNpcIds.size).toBe(59)
    expect(usedPacks.size).toBe(34)
    expect(resolveNpcActorPackId('unknown_npc_x', 'merchant')).toBe('npc_tap_hoa_bb001')
    expect(resolveNpcActorPackId('unknown_npc_y')).toBe('npc_truong_thon_bb018')

    const p1 = computeDeterministicPhaseOffsetSec('npc_truong_thon')
    expect(p1).toBe(computeDeterministicPhaseOffsetSec('npc_truong_thon'))
    expect(p1).toBeGreaterThanOrEqual(0)
    expect(p1).toBeLessThan(3)
    expect(p1).not.toBe(computeDeterministicPhaseOffsetSec('npc_vo_su'))

    expect(directionFromDeltaXZ(0, 5)).toBe('south')
    expect(directionFromDeltaXZ(5, 0)).toBe('east')
    expect(directionFromDeltaXZ(0, -5)).toBe('north')
    expect(directionFromDeltaXZ(-5, 0)).toBe('west')
    expect(directionFromDeltaXZ(4, 4)).toBe('south-east')
    expect(directionFromDeltaXZ(-4, -4)).toBe('north-west')

    const talking = resolveNpcDialogPose(
      true, false, { x: 100, y: 100 }, { x: 140, y: 100 }, 110,
      new THREE.Vector3(10, 0, 20), new THREE.Vector3(15, 0, 20), 'south',
    )
    expect(talking).toEqual({ action: 'talk', dir: 'west', clearDialog: false })
    const walkedAway = resolveNpcDialogPose(
      true, true, { x: 500, y: 100 }, { x: 140, y: 100 }, 110,
      new THREE.Vector3(25, 0, 20), new THREE.Vector3(15, 0, 20), 'south',
    )
    expect(walkedAway).toEqual({ action: 'idle', dir: 'south', clearDialog: true })
  })

  it('plays talk clip when present, falls back to idle when absent, and evicts unused zone templates', async () => {
    const npcManifest = {
      schemaVersion: WS3D_ACTORS_SCHEMA_VERSION,
      packs: {
        ...VALID_MANIFEST.packs,
        npc_truong_thon_bb018: {
          file: 'npc_truong_thon_bb018.glb',
          heightM: 1.75,
          radiusM: 0.4,
          triCount: 4100,
          clips: ['idle', 'talk'],
          outlineThickness: WS3D_DEFAULT_OUTLINE_WIDTH,
        },
      },
    }
    const mockFetch = (async (input: RequestInfo | URL): Promise<Response> => {
      if (String(input).endsWith('manifest.json')) return { ok: true, json: async () => npcManifest } as Response
      return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer } as Response
    }) as typeof fetch

    const cache = new Ws3dCelActorCache({
      baseUrl: '/',
      fetchFn: mockFetch,
      parseGlbFn: async (_buf, url) => {
        const gltf = buildMockSkinnedGltf()
        if (url.includes('npc_truong_thon_bb018')) {
          const mk = (name: string): THREE.AnimationClip =>
            new THREE.AnimationClip(name, 2.0, [new THREE.VectorKeyframeTrack('Bip001.position', [0, 2], [0, 0, 0, 0, 0.04, 0])])
          gltf.animations = [mk('idle'), mk('talk')]
        }
        return gltf
      },
    })

    const hero = (await cache.loadActor('vo_mon_nam_ba026'))!
    const elder = (await cache.loadActor('npc_truong_thon_bb018'))!
    expect(cache.getCachedPackIds()).toHaveLength(2)

    hero.setPose('talk', 'south', 1 / 30, 0, true)
    expect(hero.getActiveAction()).toBe('idle')
    elder.setPhaseOffset(1.25)
    elder.setPose('talk', 'east', 1 / 30, 2, false)
    expect(elder.getActiveAction()).toBe('talk')
    elder.setPose('idle', 'south', 1 / 30, 2, false)
    expect(elder.getActiveAction()).toBe('idle')

    elder.dispose()
    expect(cache.releaseUnusedTemplates(new Set(['vo_mon_nam_ba026']))).toBe(1)
    expect(cache.getCachedPackIds()).toEqual(['vo_mon_nam_ba026'])

    hero.dispose()
    cache.dispose()
  })

  it('hides hero_weapon_sword together with its 3D _outline and _xray siblings across opacity & occlusion updates (#653)', async () => {
    const fistManifest = {
      ...VALID_MANIFEST,
      packs: {
        ...VALID_MANIFEST.packs,
        vo_mon_nam_ba026: {
          ...VALID_MANIFEST.packs.vo_mon_nam_ba026,
          clips: ['idle', 'walk', 'run', 'attack', 'hurt', 'die', 'rest', 'attack_fist_1', 'attack_fist_2', 'attack_fist_3'],
        },
      },
    }
    const mockFetch = (async (input: RequestInfo | URL): Promise<Response> => {
      if (String(input).endsWith('manifest.json')) return { ok: true, json: async () => fistManifest } as Response
      return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer } as Response
    }) as typeof fetch

    const cache = new Ws3dCelActorCache({
      baseUrl: '/',
      fetchFn: mockFetch,
      parseGlbFn: async () => {
        const gltf = buildMockSkinnedGltf()
        const bodyMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.4, 1, 0.2),
          new THREE.MeshStandardMaterial({ name: 'ba026_clotha.001' }),
        )
        bodyMesh.name = 'hero_body'
        const swordMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.05, 0.9, 0.05),
          new THREE.MeshStandardMaterial({ name: 'hkh_truong_kiem' }),
        )
        swordMesh.name = 'hero_weapon_sword'
        gltf.scene.add(bodyMesh, swordMesh)
        const mk = (name: string): THREE.AnimationClip =>
          new THREE.AnimationClip(name, 0.6, [new THREE.VectorKeyframeTrack('Bip001.position', [0, 0.6], [0, 0, 0, 0, 0.1, 0])])
        gltf.animations.push(mk('attack_fist_1'), mk('attack_fist_2'), mk('attack_fist_3'))
        return gltf
      },
    })

    const hero = (await cache.loadActor('vo_mon_nam_ba026'))!
    const findMesh = (name: string): THREE.Mesh | null => {
      let found: THREE.Mesh | null = null
      hero.root.traverse((obj) => { if (obj instanceof THREE.Mesh && obj.name === name) found = obj })
      return found
    }
    const bodyMesh = findMesh('hero_body')!
    const bodyOutline = findMesh('hero_body_outline')!
    const swordMesh = findMesh('hero_weapon_sword')!
    const swordOutline = findMesh('hero_weapon_sword_outline')!
    const swordXray = findMesh('hero_weapon_sword_xray')!
    expect(swordMesh).not.toBeNull()
    expect(swordOutline).not.toBeNull()
    expect(swordXray).not.toBeNull()

    // Combo punch sequence switches cleanly between attack_fist_1 -> 2 -> 3 and falls back to 'attack' if missing.
    hero.setPose('attack', 'south', 1 / 30, 0, true, 'attack_fist_1')
    expect(hero.getActiveAction()).toBe('attack_fist_1')
    hero.setPose('attack', 'south', 1 / 30, 0, true, 'attack_fist_2')
    expect(hero.getActiveAction()).toBe('attack_fist_2')
    hero.setPose('attack', 'south', 1 / 30, 0, true, 'attack_fist_3')
    expect(hero.getActiveAction()).toBe('attack_fist_3')
    hero.setPose('attack', 'south', 1 / 30, 0, true, 'attack_missing_99')
    expect(hero.getActiveAction()).toBe('attack')

    // Hide sword: sword body + _outline + _xray ALL stay hidden even when Hero is alive and occluded behind a tree.
    hero.setWeaponPropVisible(false)
    hero.setAliveOpacity(true)
    hero.setOccluded(true)
    expect(hero.isWeaponPropVisible()).toBe(false)
    expect(swordMesh.visible).toBe(false)
    expect(swordMesh.castShadow).toBe(false)
    expect(swordOutline.visible).toBe(false)
    expect(swordXray.visible).toBe(false)
    expect(bodyMesh.visible).toBe(true)
    expect(bodyOutline.visible).toBe(true)

    // Restore sword: sword body + _outline + _xray restore cleanly.
    hero.setWeaponPropVisible(true)
    expect(swordMesh.visible).toBe(true)
    expect(swordMesh.castShadow).toBe(true)
    expect(swordOutline.visible).toBe(true)
    expect(swordXray.visible).toBe(true)

    hero.dispose()
    cache.dispose()
  })

  it('starts in combat_idle_fist, chains 1.0x Shaolin clips, tracks live 3D hands & pelvis for shadow/label, and interpolates leap arc', async () => {
    const tlManifest = {
      ...VALID_MANIFEST,
      packs: {
        ...VALID_MANIFEST.packs,
        vo_mon_nam_ba026: {
          ...VALID_MANIFEST.packs.vo_mon_nam_ba026,
          clips: [
            'idle', 'combat_idle_fist', 'combat_idle_single', 'run', 'attack',
            'attack_tl_jab', 'attack_tl_hook', 'attack_tl_shoulder', 'skill_tl_van_phat_leap',
          ],
        },
      },
    }
    const mockFetch = (async (input: RequestInfo | URL): Promise<Response> => {
      if (String(input).endsWith('manifest.json')) return { ok: true, json: async () => tlManifest } as Response
      return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer } as Response
    }) as typeof fetch

    const cache = new Ws3dCelActorCache({
      baseUrl: '/',
      fetchFn: mockFetch,
      parseGlbFn: async () => {
        const gltf = buildMockSkinnedGltf()
        const lh = new THREE.Object3D(); lh.name = 'ha_Hand_L'; lh.position.set(-0.35, 1.15, 0.25)
        const rh = new THREE.Object3D(); rh.name = 'ha_Hand_R'; rh.position.set(0.35, 1.15, 0.25)
        gltf.scene.add(lh, rh)
        const mk = (name: string, dur = 1.15): THREE.AnimationClip =>
          new THREE.AnimationClip(name, dur, [new THREE.VectorKeyframeTrack('Bip001.position', [0, dur], [0, 0, 0, 0, 0.05, 0])])
        // Hit 3 shoulder lunge has +1.8m forward horizontal root motion on Bip001.
        const shoulderClip = new THREE.AnimationClip('attack_tl_shoulder', 1.5, [
          new THREE.VectorKeyframeTrack('Bip001.position', [0, 0.4, 1.0, 1.5], [0, 0, 0, 0, 0, 1.8, 0, 0, 1.8, 0, 0, 0]),
        ])
        // Airborne leap clip lifting pelvis +1.6m at peak t=0.45s and landing cleanly at t=0.90s.
        const leapClip = new THREE.AnimationClip('skill_tl_van_phat_leap', 1.33, [
          new THREE.VectorKeyframeTrack('Bip001.position', [0, 0.45, 0.9, 1.33], [0, 0, 0, 0, 1.6, 0, 0, 0, 0, 0, 0, 0]),
        ])
        gltf.animations.push(
          mk('combat_idle_fist', 3.0), mk('combat_idle_single', 4.0),
          mk('attack_tl_jab', 1.125), mk('attack_tl_hook', 1.167), shoulderClip, leapClip,
        )
        return gltf
      },
    })

    const hero = (await cache.loadActor('vo_mon_nam_ba026'))!
    expect(hero.getActiveAction()).toBe('combat_idle_fist')

    // Mount inside a non-origin world group to verify root-local pelvis & hand sampling ignores world translation.
    const shadowTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat)
    const sharedAssets = createActorSharedAssets(shadowTex)
    const binding = createActorBinding('hero_test', sharedAssets, null, 2.55)
    binding.group.position.set(42, 1.5, 24)
    binding.celActor = hero
    binding.group.add(hero.root)

    // Strict 1.0x speed + animStartOffsetSec seeking + continuous aimYawOverrideRad.
    hero.setPose('attack', 'south', 1 / 30, 0, true, 'attack_tl_jab', 0.85, 0)
    expect(hero.getActiveAction()).toBe('attack_tl_jab')
    expect(hero.getSnappedYawRad()).toBeCloseTo(0.85, 4)
    const activeAct = (): THREE.AnimationAction => (hero as unknown as { activeAction: THREE.AnimationAction }).activeAction
    expect(activeAct().getEffectiveTimeScale()).toBe(1)

    hero.setPose('attack', 'south', 1 / 30, 0, true, 'attack_tl_hook', 0.85, 0.125)
    expect(hero.getActiveAction()).toBe('attack_tl_hook')
    expect(activeAct().getEffectiveTimeScale()).toBe(1)
    expect(activeAct().time).toBeGreaterThanOrEqual(0.12)

    // Live 3D lunge tracks pelvis offset in root space so shadowMesh & labelMesh follow Hero's real 3D body (#653).
    const pelvisOut = new THREE.Vector3()
    for (let i = 0; i < 13; i += 1) {
      stepBindingCelVisuals(binding, 'attack', 'east', 1 / 30, binding.group.position, undefined, {
        isHero: true, occluded: false, hitFlashMs: 0, alive: true,
        animClipOverride: 'attack_tl_shoulder', animStartOffsetSec: 0.125, aimYawOverrideRad: Math.PI * 0.5,
      })
    }
    hero.getLivePelvisOffset(pelvisOut)
    expect(pelvisOut.x).toBeGreaterThan(1.4)
    expect(binding.shadowMesh.position.x).toBeCloseTo(pelvisOut.x, 3)
    expect(binding.labelMesh.position.x).toBeCloseTo(pelvisOut.x, 3)

    // Airborne jump lifts labelMesh above Hero's head and shrinks grounded shadow cleanly.
    hero.setPose('combat_idle_fist', 'south', 1 / 30, 0, true, undefined, null, 0)
    expect(hero.getActiveAction()).toBe('combat_idle_fist')
    for (let i = 0; i < 15; i += 1) {
      stepBindingCelVisuals(binding, 'attack', 'south', 1 / 30, binding.group.position, undefined, {
        isHero: true, occluded: false, hitFlashMs: 0, alive: true, animClipOverride: 'skill_tl_van_phat_leap',
      })
    }
    hero.getLivePelvisOffset(pelvisOut)
    expect(pelvisOut.y).toBeGreaterThan(1.0)
    expect(binding.labelMesh.position.y).toBeCloseTo(binding.baseLabelY + pelvisOut.y, 3)
    expect(binding.shadowMesh.scale.x).toBeLessThan(0.8)

    // Live 3D hand sockets stay exact in root-local coordinates regardless of world translation (42, 1.5, 24).
    const leftPos = new THREE.Vector3(); const rightPos = new THREE.Vector3()
    expect(hero.sampleHandLocalOffsets(leftPos, rightPos)).toBe(true)
    expect(leftPos.y).toBeCloseTo(1.15, 2)
    expect(rightPos.x).toBeCloseTo(0.35, 2)

    // Ws3dActorLayer smoothly interpolates Hero XZ across 0.00..0.90s during skill_tl_van_phat_leap (#641).
    const assetCache = new Ws3dAssetCache({ fetchFn: async () => new Response(null, { status: 404 }) })
    const layer = new Ws3dActorLayer(assetCache)
    const basePlayer = {
      id: 'player', kind: 'player' as const, templateId: 'hero', spritePackId: 'vo_mon_nam_ba026',
      displayName: 'Hero', x: 460, y: 460, facing: 'east' as const, aimAngleRad: 0, pose: 'idle' as const,
      hp: 100, maxHp: 100, mp: 100, maxMp: 100, ward: 0, earthArmor: 0, alive: true,
      moveSpeedPxPerSec: 200, isMoving: false, isResting: false, isSelectedTarget: false,
      hitFlashRemainingMs: 0, activeSeals: [],
    }
    layer.update(basePlayer, [], 0, 0, false, 0.016)
    const heroGroup = (layer as unknown as { hero: { group: THREE.Group } }).hero.group
    const startWx = heroGroup.position.x
    layer.update({ ...basePlayer, x: 644, pose: 'attack', activeAnimClip: 'skill_tl_van_phat_leap' }, [], 0.45, 0, false, 0.45)
    expect(heroGroup.position.x).toBeCloseTo(startWx + 2.0, 1)
    layer.update({ ...basePlayer, x: 644, pose: 'attack', activeAnimClip: 'skill_tl_van_phat_leap' }, [], 0.9, 0, false, 0.45)
    expect(heroGroup.position.x).toBeCloseTo(startWx + 4.0, 1)

    // LP-C pole-vault stays rooted during 0..0.75s staff plant + 180-deg handstand, then smoothly flies across 0.75s..1.417s into ground slam (#679).
    layer.update({ ...basePlayer, x: 644, pose: 'idle', activeAnimClip: undefined }, [], 1.0, 0, false, 0.05)
    layer.update({ ...basePlayer, x: 828, pose: 'attack', activeAnimClip: 'skill_vd_lac_tinh' }, [], 1.6, 0, false, 0.6)
    expect(heroGroup.position.x).toBeCloseTo(startWx + 4.0, 1)
    layer.update({ ...basePlayer, x: 828, pose: 'attack', activeAnimClip: 'skill_vd_lac_tinh' }, [], 2.0835, 0, false, 0.4835)
    expect(heroGroup.position.x).toBeCloseTo(startWx + 6.0, 1)
    layer.update({ ...basePlayer, x: 828, pose: 'attack', activeAnimClip: 'skill_vd_lac_tinh' }, [], 2.45, 0, false, 0.3665)
    expect(heroGroup.position.x).toBeCloseTo(startWx + 8.0, 1)

    layer.dispose()
    assetCache.disposeAll()
    disposeActorBinding(binding)
    disposeActorSharedAssets(sharedAssets)
    shadowTex.dispose()
    cache.dispose()
  })

  it('loads shared staff anim pack (_loop Repeat + phase-preserving stand<->move swap) and modular wp4002a_staff on ha_Hand_R (#662)', async () => {
    const mockFetch = (async (input: RequestInfo | URL): Promise<Response> => {
      if (String(input).endsWith('manifest.json')) return { ok: true, json: async () => VALID_MANIFEST } as Response
      return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer } as Response
    }) as typeof fetch

    const cache = new Ws3dCelActorCache({
      baseUrl: '/',
      fetchFn: mockFetch,
      parseGlbFn: async (_buf, url) => {
        if (url.includes('hero_anim_thieu_lam_con.glb')) {
          const mk = (name: string, dur: number): THREE.AnimationClip =>
            new THREE.AnimationClip(name, dur, [new THREE.VectorKeyframeTrack('Bip001.position', [0, dur], [0, 0, 0, 0, 0.04, 0])])
          return {
            scene: new THREE.Group(),
            scenes: [],
            animations: [
              mk('combat_idle_staff', 2.4),
              mk('skill_vd_dat_ma_spin_stand_loop', 1.0),
              mk('skill_vd_dat_ma_spin_move_loop', 1.0),
              mk('skill_vd_lac_tinh', 1.5),
            ],
            cameras: [], asset: { version: '2.0' }, parser: {} as GLTF['parser'], userData: {},
          }
        }
        if (url.includes('wp4002a_staff.glb')) {
          const staffRoot = new THREE.Group()
          const staffMesh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.03, 0.03, 2.0, 8),
            new THREE.MeshStandardMaterial({ name: 'wp4002a_mat' }),
          )
          staffMesh.name = 'wp4002a_mesh'
          staffRoot.add(staffMesh)
          return { scene: staffRoot, scenes: [staffRoot], animations: [], cameras: [], asset: { version: '2.0' }, parser: {} as GLTF['parser'], userData: {} }
        }
        const gltf = buildMockSkinnedGltf()
        const handR = new THREE.Object3D(); handR.name = 'ha_Hand_R'
        const swordMesh = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, 0.05), new THREE.MeshStandardMaterial({ name: 'hkh_truong_kiem' }))
        swordMesh.name = 'hero_weapon_sword'
        gltf.scene.add(handR, swordMesh)
        return gltf
      },
    })

    const hero = (await cache.loadActor('vo_mon_nam_ba026'))!
    const extraClips = await cache.loadAnimPackClips('assets/ws3d/actors/anims/hero_anim_thieu_lam_con.glb')
    expect(extraClips).toHaveLength(4)
    expect(hero.registerExtraClips(extraClips!)).toBe(4)

    // _loop clips use THREE.LoopRepeat and preserve phase when crossfading stand_loop <-> move_loop.
    hero.setPose('attack', 'south', 1 / 30, 0, true, 'skill_vd_dat_ma_spin_stand_loop')
    for (let i = 0; i < 12; i += 1) hero.setPose('attack', 'south', 1 / 30, 0, true, 'skill_vd_dat_ma_spin_stand_loop')
    const actBefore = (hero as unknown as { activeAction: THREE.AnimationAction }).activeAction
    expect(actBefore.loop).toBe(THREE.LoopRepeat)
    const phaseBefore = actBefore.time
    expect(phaseBefore).toBeGreaterThan(0.3)

    hero.setPose('attack', 'south', 1 / 30, 0, true, 'skill_vd_dat_ma_spin_move_loop')
    const actAfter = (hero as unknown as { activeAction: THREE.AnimationAction }).activeAction
    expect(hero.getActiveAction()).toBe('skill_vd_dat_ma_spin_move_loop')
    expect(actAfter.loop).toBe(THREE.LoopRepeat)
    expect(actAfter.getEffectiveTimeScale()).toBe(1)
    expect(actAfter.time).toBeCloseTo(phaseBefore, 2)

    // Modular wp4002a_staff attaches to ha_Hand_R with 3D cel outline + xray and toggles independently of hero_weapon_sword.
    const staffInstance = await cache.loadWeaponInstance('wp4002a_staff', 'assets/ws3d/weapons/wp4002a_staff.glb')
    expect(staffInstance).not.toBeNull()
    expect(hero.attachModularWeapon('wp4002a_staff', staffInstance!)).toBe(true)
    expect(staffInstance!.parent?.name).toBe('ha_Hand_R')

    const findMesh = (name: string): THREE.Mesh | null => {
      let found: THREE.Mesh | null = null
      hero.root.traverse((obj) => { if (obj instanceof THREE.Mesh && obj.name === name) found = obj })
      return found
    }
    const sword = findMesh('hero_weapon_sword')!
    const staffMesh = findMesh('wp4002a_mesh')!
    const staffOutline = findMesh('wp4002a_mesh_outline')!
    const staffXray = findMesh('wp4002a_mesh_xray')!
    expect(staffOutline).not.toBeNull()
    expect(staffXray).not.toBeNull()

    // Equipment routing contract: fist -> hide both; spear_staff -> hide sword, show staff + combat_idle_staff; sword -> show sword, hide staff.
    expect(resolveHeroEquipmentVisuals('idle', 'fist', 'wp4002a_staff')).toEqual({
      heroCelPose: 'combat_idle_fist', weaponVisible: false, activeModularWeaponId: null,
    })
    expect(resolveHeroEquipmentVisuals('idle', 'spear_staff', 'wp4002a_staff')).toEqual({
      heroCelPose: 'combat_idle_staff', weaponVisible: false, activeModularWeaponId: 'wp4002a_staff',
    })
    expect(resolveHeroEquipmentVisuals('idle', 'sword', 'wp4002a_staff')).toEqual({
      heroCelPose: 'combat_idle_sword', weaponVisible: false, activeModularWeaponId: 'wp2001a_sword',
    })

    hero.setWeaponPropVisible(false)
    hero.setActiveModularWeapon('wp4002a_staff')
    hero.setOccluded(true)
    expect(sword.visible).toBe(false)
    expect(staffInstance!.visible).toBe(true)
    expect(staffOutline.visible).toBe(true)
    expect(staffXray.visible).toBe(true)
    expect(staffMesh.castShadow).toBe(true)

    hero.setActiveModularWeapon(null)
    expect(staffInstance!.visible).toBe(false)
    expect(staffOutline.visible).toBe(false)
    expect(staffXray.visible).toBe(false)
    expect(staffMesh.castShadow).toBe(false)

    // Saber routing (Nhien Moc Tu Bi Dao): saber -> wp3001a_saber + combat_idle_saber + full-blade golden flame aura (0 round orb!).
    expect(resolveHeroEquipmentVisuals('idle', 'saber', 'wp4002a_staff', 'wp3001a_saber')).toEqual({
      heroCelPose: 'combat_idle_saber', weaponVisible: false, activeModularWeaponId: 'wp3001a_saber',
    })
    const saberRoot = new THREE.Group()
    const saberMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.0, 0.05), new THREE.MeshStandardMaterial({ color: 0xd0d6de }))
    saberMesh.name = 'wp3001a_blade'
    saberRoot.add(saberMesh)
    expect(hero.attachModularWeapon('wp3001a_saber', saberRoot)).toBe(true)
    hero.setActiveModularWeapon('wp3001a_saber')
    expect(saberRoot.visible).toBe(true)
    expect(hero.isModularWeaponAuraActive()).toBe(false)
    expect(hero.isSpectralPhapTuongActive()).toBe(false)
    hero.setModularWeaponAura('golden_flame_blade', null, 0.1)
    expect(hero.isModularWeaponAuraActive()).toBe(true)
    expect(hero.isSpectralPhapTuongActive()).toBe(true)
    // Verify 1.65x spectral overlay uses MeshLambertMaterial (safe on SkinnedMesh!) and mirrors late async weapons (#712).
    const spectral = (hero as unknown as { spectralPhapTuong: { root: THREE.Group } }).spectralPhapTuong
    expect(spectral.root.scale.x).toBeCloseTo(1.65, 2)
    let foundSpectralLambert = false
    spectral.root.traverse((n) => { if (n instanceof THREE.Mesh && n.material instanceof THREE.MeshLambertMaterial) foundSpectralLambert = true })
    expect(foundSpectralLambert).toBe(true)
    const lateSaber = new THREE.Group()
    lateSaber.add(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.9, 0.04), new THREE.MeshStandardMaterial({ color: 0xffffff })))
    expect(hero.attachModularWeapon('wp3001a_saber_late', lateSaber)).toBe(true)
    expect(spectral.root.getObjectByName('modular_weapon_wp3001a_saber_late')).toBeDefined()
    const saberCelMat = saberMesh.material as unknown as THREE.MeshToonMaterial
    expect(saberCelMat.emissive.getHex()).toBe(0xffbe2e)
    expect(saberCelMat.emissiveIntensity).toBeGreaterThan(0.2)
    // Turning aura off fades smoothly (0.40s) and restores steel emissive & spectral Phap Tuong back off.
    for (let i = 0; i < 10; i += 1) hero.setModularWeaponAura(null, null, 0.1)
    expect(hero.isModularWeaponAuraActive()).toBe(false)
    expect(hero.isSpectralPhapTuongActive()).toBe(false)
    expect(saberCelMat.emissiveIntensity).toBe(0)

    // Visibility override (for [3] Tu Bi Nhat Thiem instant vanish) and translucent 3D afterimage clone.
    hero.setVisibilityOverride(false)
    expect(hero.root.visible).toBe(false)
    hero.setVisibilityOverride(true)
    expect(hero.root.visible).toBe(true)
    const afterimage = cache.createTranslucentAfterimageClone('vo_mon_nam_ba026', 'wp4002a_staff', 'attack_vd_dinh_giang_1', 0xffb838)
    expect(afterimage).not.toBeNull()
    afterimage!.update(0.05, 0.72)
    expect(afterimage!.root.visible).toBe(true)
    afterimage!.dispose()

    const unarmedBong = cache.createTranslucentAfterimageClone('vo_mon_nam_ba026', null, 'attack_vd_du_long_counter', 0xe4eaf4)
    expect(unarmedBong).not.toBeNull()
    let visibleEmbeddedWeaponMeshes = 0
    let ghostMeshCount = 0
    unarmedBong!.root.traverse((n) => {
      if (n instanceof THREE.Mesh && /weapon|sword|wp/i.test(n.name) && n.visible) visibleEmbeddedWeaponMeshes += 1
      if (n instanceof THREE.Mesh && n.material instanceof THREE.MeshBasicMaterial) {
        ghostMeshCount += 1
        expect(n.material.transparent).toBe(true)
        expect(n.material.depthWrite).toBe(false)
      }
    })
    expect(visibleEmbeddedWeaponMeshes).toBe(0)
    expect(ghostMeshCount).toBeGreaterThan(0)
    unarmedBong!.dispose()

    // Register shared Co Long target hurt clips as one-shot LoopOnce reactions with forceRestart on repeat hurts.
    const makeHurtClip = (name: string): THREE.AnimationClip =>
      new THREE.AnimationClip(name, 0.75, [new THREE.VectorKeyframeTrack('Bip001.position', [0, 0.75], [0, 0, 0, 0, 0.08, 0])])
    expect(hero.registerExtraClips(['hurt_colong_l1', 'hurt_colong_t1', 'hurt_colong_bighurt'].map(makeHurtClip))).toBe(3)
    hero.setPose('hurt', 'south', 0.1, 2, false, 'hurt_colong_l1', null, 0, true)
    expect(hero.getActiveAction()).toBe('hurt_colong_l1')
    hero.setPose('hurt', 'south', 0.35, 2, false, 'hurt_colong_l1', null, 0, true)
    expect(hero.getActiveAction()).toBe('hurt_colong_l1')
    expect(hero.getActiveActionTime()).toBeLessThan(0.2)

    hero.dispose()
    cache.dispose()
  })
})
