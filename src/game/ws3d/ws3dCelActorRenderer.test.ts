// Unit tests for live 3D-to-2D cel-pixel sprite baker, 8-dir snap, steady 30FPS cadence, and instant gear hooks.

import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'
import { DEFAULT_PRODUCTION_ZONE_ENTRIES } from '@/data/world/giaHungTownCatalog'
import { WUXIA_FORBIDDEN_POSES } from '@/presentation/assets/wuxiaSpritePack'
import {
  applyActorSkinSlotMaterialOverrides,
  findActorBoneForSlot,
  getActorSkinSlotDescriptor,
  WS3D_ACTOR_SKIN_SLOT_IDS,
  WS3D_ACTOR_SKIN_SLOTS,
  ws3dActorSkinSlotIdSchema,
} from './ws3dActorSkinSlots'
import { resolveNpcDialogPose } from './ws3dActorUi'
import {
  COMPASS_TO_YAW_RAD,
  WS3D_ACTORS_SCHEMA_VERSION,
  Ws3dCelActorCache,
  ws3dActorsManifestSchema,
} from './ws3dCelActorRenderer'
import {
  computeDeterministicPhaseOffsetSec,
  directionFromDeltaXZ,
  NPC_ARCHETYPE_PACK_IDS,
  NPC_VISUAL_PACK_MAP,
  resolveNpcActorPackId,
} from './ws3dNpcVisualCatalog'
import {
  applyCelAnimeRigMaterials,
  getSharedCelGradientMap,
  WS3D_DEFAULT_OUTLINE_WIDTH,
  WS3D_INK_OUTLINE_HEX,
  WS3D_XRAY_JADE_HEX,
} from './ws3dCelShader'
import {
  computeSpriteCardGrounding,
  WS3D_BAKE_ELEV_RAD,
  WS3D_BAKE_FOOT_V,
  WS3D_CARD_CAMERA_PULL_M,
  WS3D_SPRITE_BAKE_RES,
} from './ws3dSpriteBaker'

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
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4))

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

function createMockWebglRenderer(): { readonly renderer: THREE.WebGLRenderer; renderCalls: number } {
  let target: THREE.WebGLRenderTarget | null = null
  const clearColor = new THREE.Color(0x112233)
  let clearAlpha = 1
  const state = {
    renderCalls: 0,
    renderer: null as unknown as THREE.WebGLRenderer,
  }
  state.renderer = {
    autoClear: true,
    toneMapping: THREE.ACESFilmicToneMapping,
    shadowMap: { enabled: true },
    getRenderTarget: () => target,
    setRenderTarget: (rt: THREE.WebGLRenderTarget | null) => {
      target = rt
    },
    getClearColor: (out: THREE.Color) => out.copy(clearColor),
    getClearAlpha: () => clearAlpha,
    setClearColor: (c: THREE.ColorRepresentation, a?: number) => {
      clearColor.set(c)
      if (a !== undefined) clearAlpha = a
    },
    clear: () => undefined,
    render: () => {
      state.renderCalls += 1
    },
  } as unknown as THREE.WebGLRenderer
  return state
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

describe('game/ws3d: live 3D-to-2D cel-pixel sprite baker and actor renderer', () => {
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
    expect(matSet.outlineMaterials[0]!.color.getHex()).toBe(WS3D_INK_OUTLINE_HEX)
    expect(matSet.xrayMaterials[0]!.depthFunc).toBe(THREE.GreaterDepth)
    expect(matSet.xrayMaterials[0]!.color.getHex()).toBe(WS3D_XRAY_JADE_HEX)
    matSet.dispose()
  })

  it('maintains ray-aligned stair and bridge grounding with anti-acne shadow biases', () => {
    const heroG = computeSpriteCardGrounding(1.927)
    const bossG = computeSpriteCardGrounding(2.25)

    // Foot lift and camera Z pull stay strictly collinear with the 20.6 deg camera ray (zero floating).
    expect(heroG.footLiftM / heroG.cameraZBiasM).toBeCloseTo(Math.tan(WS3D_BAKE_ELEV_RAD), 5)
    expect(Math.hypot(heroG.footLiftM, heroG.cameraZBiasM)).toBeCloseTo(WS3D_CARD_CAMERA_PULL_M, 5)
    expect(heroG.footLiftM).toBeGreaterThan(0.05)
    expect(heroG.cameraZBiasM).toBeGreaterThan(0.14)

    // Generous toe/ink margin below feet and sword/hat headroom above crown for hero and boss rigs.
    expect(heroG.cardHeight * WS3D_BAKE_FOOT_V).toBeGreaterThan(0.4)
    expect(heroG.cardHeight * (1 - WS3D_BAKE_FOOT_V) - 1.927).toBeGreaterThan(0.75)
    expect(bossG.cardHeight * (1 - WS3D_BAKE_FOOT_V) - 2.25).toBeGreaterThan(0.85)
  })

  it('exposes canonical swappable actor skin slots and applies live rig overrides cleanly', async () => {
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

    const standaloneSet = applyCelAnimeRigMaterials(buildMockSkinnedGltf().scene, WS3D_DEFAULT_OUTLINE_WIDTH, {
      include3dOutline: false,
      include3dXray: false,
    })
    expect(applyActorSkinSlotMaterialOverrides(standaloneSet.celMaterials, 'hat', { tintColor: 0xc29b61 })).toBe(1)
    standaloneSet.dispose()

    const mockFetch = (async (input: RequestInfo | URL): Promise<Response> => {
      const url = String(input)
      if (url.endsWith('manifest.json')) return { ok: true, json: async () => VALID_MANIFEST } as Response
      return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer } as Response
    }) as typeof fetch
    const cache = new Ws3dCelActorCache({ baseUrl: '/', fetchFn: mockFetch, parseGlbFn: async () => mockTemplate })
    const hero = (await cache.loadActor('vo_mon_nam_ba026'))!
    const mockGl = createMockWebglRenderer()
    expect(cache.bakeDirtyActors(mockGl.renderer)).toBe(1)

    const customSwordA = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.1, 0.05))
    const customSwordB = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.2, 0.05))
    expect(hero.applySkinSlotOverride('weapon_right_hand', { attachmentMesh: customSwordA })).toBe(true)
    expect(customSwordA.parent?.name).toBe('Bip001 R Hand')
    expect(hero.isDirtyForBake()).toBe(true)
    expect(cache.bakeDirtyActors(mockGl.renderer)).toBe(1)

    // Swapping attachment detaches previous mesh automatically and queues immediate rebake.
    expect(hero.applySkinSlotOverride('weapon_right_hand', { attachmentMesh: customSwordB })).toBe(true)
    expect(customSwordA.parent).toBeNull()
    expect(customSwordB.parent?.name).toBe('Bip001 R Hand')
    expect(hero.clearSkinSlotAttachment('weapon_right_hand')).toBe(true)
    expect(customSwordB.parent).toBeNull()

    // Surface slot tint + texture updates only matching slot material and queues rebake.
    const altTex = new THREE.DataTexture(new Uint8Array([120, 140, 175, 255]), 1, 1, THREE.RGBAFormat)
    expect(hero.applySkinSlotOverride('coat', { tintColor: 0xd8cdb8, texture: altTex })).toBe(true)
    expect(hero.getActiveSkinSlotOverrides()).toEqual(expect.arrayContaining(['weapon_right_hand', 'coat']))
    expect(cache.bakeDirtyActors(mockGl.renderer)).toBe(1)

    altTex.dispose()
    customSwordA.geometry.dispose()
    customSwordB.geometry.dispose()
    hero.dispose()
    cache.dispose()
  })

  it('bakes live 3D rigs onto 128x128 NearestFilter 2D cards with 8-dir snap, 30/18/10FPS cadence, and gear hooks', async () => {
    let glbFetchCount = 0
    const mockTemplate = buildMockSkinnedGltf()
    const mockFetch = (async (input: RequestInfo | URL): Promise<Response> => {
      const url = String(input)
      if (url.endsWith('manifest.json')) return { ok: true, json: async () => VALID_MANIFEST } as Response
      glbFetchCount += 1
      return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer } as Response
    }) as typeof fetch

    const cache = new Ws3dCelActorCache({
      baseUrl: '/',
      fetchFn: mockFetch,
      parseGlbFn: async () => mockTemplate,
    })

    const [hero, nearMob, midMob, farMob] = await Promise.all([
      cache.loadActor('vo_mon_nam_ba026'),
      cache.loadActor('vo_mon_nam_ba026'),
      cache.loadActor('vo_mon_nam_ba026'),
      cache.loadActor('vo_mon_nam_ba026'),
    ])
    expect(glbFetchCount).toBe(1)
    expect(hero!.is2dCardActive()).toBe(true)

    // Root contains ONLY upright 2D card + 2D jade X-Ray card (not raw 3D mesh).
    const cardMesh = hero!.root.children[0] as THREE.Mesh
    const xrayMesh = hero!.root.children[1] as THREE.Mesh
    expect(cardMesh.geometry).toBeInstanceOf(THREE.PlaneGeometry)
    const cardMat = cardMesh.material as THREE.MeshStandardMaterial
    expect(cardMat.map!.minFilter).toBe(THREE.NearestFilter)
    expect(cardMat.map!.magFilter).toBe(THREE.NearestFilter)
    expect((cardMat.map!.image as { readonly width: number }).width).toBe(WS3D_SPRITE_BAKE_RES)
    expect(cardMat.polygonOffset).toBe(true)
    expect(cardMat.polygonOffsetFactor).toBeLessThan(0)
    const depthMat = cardMesh.customDepthMaterial as THREE.MeshDepthMaterial
    expect(depthMat).toBeInstanceOf(THREE.MeshDepthMaterial)
    expect(depthMat.polygonOffset).toBe(true)
    expect(depthMat.polygonOffsetFactor).toBeGreaterThan(0)
    const grounding = hero!.getSpriteCardGrounding()
    expect(cardMesh.position.y).toBeCloseTo(grounding.cardBaseY, 5)
    expect(cardMesh.position.z).toBeCloseTo(grounding.cameraZBiasM, 5)
    hero!.setBillboardYaw(Math.PI * 0.25)
    expect(cardMesh.position.x).toBeCloseTo(Math.sin(Math.PI * 0.25) * grounding.cameraZBiasM, 5)
    expect(cardMesh.position.z).toBeCloseTo(Math.cos(Math.PI * 0.25) * grounding.cameraZBiasM, 5)
    hero!.setBillboardYaw(0)
    expect((xrayMesh.material as THREE.MeshBasicMaterial).depthFunc).toBe(THREE.GreaterDepth)
    expect(xrayMesh.visible).toBe(false)
    hero!.setOccluded(true)
    expect(xrayMesh.visible).toBe(true)

    // Discrete 8-way direction snap is instantaneous (zero smooth 3D spin).
    hero!.setPose(WUXIA_FORBIDDEN_POSES[0], 'east', 1 / 60, 0, true)
    expect(hero!.getActiveAction()).toBe('rest')
    expect(hero!.getSnappedYawRad()).toBeCloseTo(COMPASS_TO_YAW_RAD.east, 5)

    // Headless bakeDirtyActors(null) is a safe no-op; WebGL mock bakes dirty actors and restores state.
    expect(cache.bakeDirtyActors(null)).toBe(0)
    const mockGl = createMockWebglRenderer()
    expect(cache.bakeDirtyActors(mockGl.renderer, { nightFactor: 0.2 })).toBe(4)
    expect(cache.bakeDirtyActors(mockGl.renderer)).toBe(0)
    expect(hero!.getBakeCount()).toBe(1)
    expect(mockGl.renderer.shadowMap.enabled).toBe(true)
    expect(mockGl.renderer.toneMapping).toBe(THREE.ACESFilmicToneMapping)

    // Instant gear attach + material tint mark actor dirty for immediate rebake.
    const gear = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1))
    expect(hero!.attachGearMesh('Bip001_Spine', gear)).toBe(true)
    expect(hero!.isDirtyForBake()).toBe(true)
    expect(cache.bakeDirtyActors(mockGl.renderer)).toBe(1)
    hero!.setMaterialTint(0xf4ead8)
    expect(hero!.isDirtyForBake()).toBe(true)
    expect(cache.bakeDirtyActors(mockGl.renderer)).toBe(1)

    // Steady 30/18/10 FPS 2D anime cadence over 60 frames (1.0s).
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

    expect(hero!.getMixerStepCount() - h0).toBeGreaterThanOrEqual(29)
    expect(hero!.getMixerStepCount() - h0).toBeLessThanOrEqual(31)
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
    for (const packId of NPC_ARCHETYPE_PACK_IDS) {
      expect(coreCombatPacks.has(packId)).toBe(false)
    }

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
    const p2 = computeDeterministicPhaseOffsetSec('npc_truong_thon')
    const p3 = computeDeterministicPhaseOffsetSec('npc_vo_su')
    expect(p1).toBe(p2)
    expect(p1).toBeGreaterThanOrEqual(0)
    expect(p1).toBeLessThan(3)
    expect(p1).not.toBe(p3)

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
    expect(talking.action).toBe('talk')
    expect(talking.dir).toBe('west')
    expect(talking.clearDialog).toBe(false)

    const walkedAway = resolveNpcDialogPose(
      true, true, { x: 500, y: 100 }, { x: 140, y: 100 }, 110,
      new THREE.Vector3(25, 0, 20), new THREE.Vector3(15, 0, 20), 'south',
    )
    expect(walkedAway.action).toBe('idle')
    expect(walkedAway.clearDialog).toBe(true)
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
      const url = String(input)
      if (url.endsWith('manifest.json')) return { ok: true, json: async () => npcManifest } as Response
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

    // Hero pack lacks 'talk' clip -> gracefully falls back to 'idle'.
    hero.setPose('talk', 'south', 1 / 30, 0, true)
    expect(hero.getActiveAction()).toBe('idle')

    // NPC pack has 'talk' clip -> switches cleanly to 'talk', supports deterministic phase offset, and returns to 'idle'.
    elder.setPhaseOffset(1.25)
    expect(elder.isDirtyForBake()).toBe(true)
    elder.setPose('talk', 'east', 1 / 30, 2, false)
    expect(elder.getActiveAction()).toBe('talk')
    elder.setPose('idle', 'south', 1 / 30, 2, false)
    expect(elder.getActiveAction()).toBe('idle')

    // Disposing the elder instance and switching zone releases ONLY unused NPC template while keeping hero template.
    elder.dispose()
    const released = cache.releaseUnusedTemplates(new Set(['vo_mon_nam_ba026']))
    expect(released).toBe(1)
    expect(cache.getCachedPackIds()).toEqual(['vo_mon_nam_ba026'])

    hero.dispose()
    cache.dispose()
  })
})
