// Static actor and instanced batch builders for Wutong Village prototype 3D scenes.

import * as THREE from 'three'
import type { Ws3dOccluderGroup } from './ws3dOcclusion'
import {
  createProtoPartMaterial,
  isProtoActorBoat,
  isProtoActorSolidOccluder,
  isProtoActorWalkableSurface,
  isProtoMeshTrueFoliage,
  resolveOpaqueInstancedDepthMaterial,
  resolveProtoGroundCoverClass,
  WS3D_GROUND_COVER_CLASSES,
  type ProtoMeshPart,
  type Ws3dGroundCoverClass,
} from './ws3dProtoMeshBank'
import type { Ws3dProtoInstancedBatch, Ws3dProtoMeshDef, Ws3dWutongScene } from './ws3dProtoSchema'
import { WS3D_MAX_SHELTER_BOXES, type Ws3dShaderUniforms } from './ws3dShaders'

export interface ProtoBoatSpot {
  readonly id: string
  readonly wx: number
  readonly wy: number
  readonly wz: number
}

export interface ProtoActorsBuildContext {
  readonly root: THREE.Group
  readonly scene: Ws3dWutongScene
  readonly meshBank: ReadonlyMap<string, ProtoMeshPart[]>
  readonly overrideTextures: ReadonlyMap<string, THREE.Texture>
  readonly depthMatCache: Map<string, THREE.MeshDepthMaterial>
  readonly sharedUniforms: Ws3dShaderUniforms
  readonly terrainMeshes: THREE.Mesh[]
  readonly occluderMeshes: THREE.Mesh[]
  readonly occluderGroups: Ws3dOccluderGroup[]
  readonly disposables: { dispose: () => void }[]
  readonly interactiveMeshes?: THREE.Mesh[]
  readonly boatPositions?: ProtoBoatSpot[]
  readonly suppressBoats?: boolean
  readonly excludedStaticActorIds?: readonly string[]
}

function hasNegativeInstanceScale(batch: Ws3dProtoInstancedBatch): boolean {
  for (const t of batch.transforms) {
    if (t[7] * t[8] * t[9] < 0) return true
  }
  return false
}

function createOccluderGroupIfSolid(
  ctx: ProtoActorsBuildContext,
  meshSlot: string,
  category: string,
  actorId: string,
): Ws3dOccluderGroup | null {
  if (!isProtoActorSolidOccluder(meshSlot, category, actorId)) return null
  const group: Ws3dOccluderGroup = {
    id: `PROTO_OCC_${actorId}`,
    meshes: [],
    bayerUniform: { value: 1.0 },
    minFadeAlpha: 0.28,
    currentOpacity: 1.0,
    targetOpacity: 1.0,
    fadeBindings: [],
    isFadingMaterials: false,
  }
  ctx.occluderGroups.push(group)
  return group
}

function isProtoRoadOverlay(category: string, meshSlot: string): boolean {
  return category === 'ground_road' && meshSlot.toLowerCase().includes('road')
}

const LOW_GROUND_COVER_TOKENS = [
  'huacao',
  'yanshicao',
  'gouweicao',
  'huacong',
  'tianyeshuisu',
  'changzacao',
  'cheqiancao',
  'maocao',
  'zacao',
  'cujiangcao',
  'yvlinzhiwu',
  'zhizihua',
  'shisuan',
  'silan',
  'jialianqiao',
  'juhua',
  'zihuadiding',
  'luwei',
  'heye',
  'hehua',
  'lotus',
  'petal',
  'guanmu',
  'grass',
  'flower',
  'azalea',
  'rapeseed',
  'plume',
  'reed',
  'weed',
  'clover',
  'fern',
  'moss',
  'sm_ground',
] as const

/** Low ground-cover grass/flower/road batches should never cast shadow maps (saves 26k+ alpha-tested shadow draws). */
export function isLowGroundCoverMeshSlot(meshSlot: string, category: string): boolean {
  if (category === 'ground_road') return true
  const lower = meshSlot.toLowerCase()
  return LOW_GROUND_COVER_TOKENS.some((tok) => lower.includes(tok))
}

function resolveActorShadowFlags(
  meshSlot: string,
  category: string,
  meshDef: Ws3dProtoMeshDef | undefined,
  isTrueFoliage: boolean,
): {
  readonly isRoadOverlay: boolean
  readonly groundCoverClass: Ws3dGroundCoverClass | null
  readonly castShadow: boolean
  readonly receiveShadow: boolean
} {
  const isRoadOverlay = isProtoRoadOverlay(category, meshSlot)
  const groundCoverClass = resolveProtoGroundCoverClass(meshSlot, meshDef)
  const isHangingVine = groundCoverClass === WS3D_GROUND_COVER_CLASSES.HANGING_VINE
  const isLowCover = !isHangingVine && ((groundCoverClass !== null) || isLowGroundCoverMeshSlot(meshSlot, category))
  const castShadow = isRoadOverlay || isLowCover ? false : (meshDef?.castShadow ?? true)
  // Disable self-shadowing across true tree canopies/vines while letting ground cover and pillars receive shadows.
  const receiveShadow = !(isTrueFoliage && !isLowCover)
  return { isRoadOverlay, groundCoverClass, castShadow, receiveShadow }
}

type SharedPartMaterialEntry = ReturnType<typeof createProtoPartMaterial>

const SHARED_OPAQUE_FADE_UNIFORM = { value: 1.0 }
const SUB_PART_NO_SHADOW_RE = /(window_glow|props_glow|props_atlas)/i
const CLIFF_SNOW_RE = /(cliff|boulder|sea_stack|pebble_moss|rock)/i

const flag01 = (cond: unknown): number => (cond ? 1 : 0)

function buildSolidPartKey(
  actor: Ws3dWutongScene['staticActors'][number],
  bm: THREE.MeshStandardMaterial,
  meshDef: Ws3dProtoMeshDef | undefined,
  instTag: string,
  hasColor4: string,
  hasTangent: string,
  isRoadOverlay: boolean,
  isWalkable: boolean,
  negativeScale: boolean,
  hasFade: boolean,
): string {
  const matName = bm.name || ''
  const dbl = Boolean(meshDef?.doubleSide || negativeScale) || bm.side === THREE.DoubleSide
  const alphaCut = isRoadOverlay ? 0.02 : (meshDef?.alphaTest ?? bm.alphaTest)
  const cliffTag = `${meshDef?.glb ?? ''} ${actor.meshSlot}`
  const isCliffSnow = meshDef?.category === 'rock' || CLIFF_SNOW_RE.test(cliffTag) || CLIFF_SNOW_RE.test(matName)
  return [
    'solid', instTag, hasColor4, hasTangent, matName, bm.map?.uuid ?? '0', bm.emissiveMap?.uuid ?? '0', bm.normalMap?.uuid ?? '0',
    bm.roughnessMap?.uuid ?? '0', bm.metalnessMap?.uuid ?? '0', bm.aoMap?.uuid ?? '0', bm.alphaMap?.uuid ?? '0',
    bm.color.getHex(), bm.emissive.getHex(), bm.emissiveIntensity.toFixed(2), bm.roughness.toFixed(2),
    bm.metalness.toFixed(2), alphaCut.toFixed(2), flag01(bm.transparent), bm.opacity.toFixed(2),
    flag01(bm.vertexColors), flag01(bm.depthWrite), bm.blending, flag01(dbl), flag01(isRoadOverlay), flag01(isWalkable), isCliffSnow ? 3 : 0, flag01(hasFade),
  ].join(':')
}

function buildSharedPartMaterialKey(
  actor: Ws3dWutongScene['staticActors'][number],
  part: ProtoMeshPart,
  meshDef: Ws3dProtoMeshDef | undefined,
  isRoadOverlay: boolean,
  isTrueFoliage: boolean,
  isWalkable: boolean,
  negativeScale: boolean,
  hasFade: boolean,
  isInstanced: boolean,
): string {
  const instTag = isInstanced ? 'inst' : 'mesh'
  const hasColor4 = (part.geometry.getAttribute('color')?.itemSize ?? 0) === 4 ? 'c4' : 'c0'
  const hasTangent = part.geometry.getAttribute('tangent') ? 't1' : 't0'
  const groundCoverClass = resolveProtoGroundCoverClass(actor.meshSlot, meshDef)
  if (isTrueFoliage || meshDef?.isWaterfall || groundCoverClass !== null) {
    return `${instTag}:${hasColor4}:${hasTangent}:${actor.meshSlot}:${part.slotIndex}:${flag01(isTrueFoliage)}:${flag01(isRoadOverlay)}:${flag01(isWalkable)}:${flag01(negativeScale)}:${flag01(hasFade)}`
  }
  return buildSolidPartKey(
    actor, part.baseMaterial, meshDef, instTag, hasColor4, hasTangent, isRoadOverlay, isWalkable, negativeScale, hasFade,
  )
}

function resolveStaticPartMaterial(
  ctx: ProtoActorsBuildContext,
  actor: Ws3dWutongScene['staticActors'][number],
  part: ProtoMeshPart,
  occGroup: Ws3dOccluderGroup | null,
  isRoadOverlay: boolean,
  isTrueFoliage: boolean,
  isWalkable: boolean,
  negativeScale: boolean,
  isInstanced: boolean,
  sharedMatCache: Map<string, SharedPartMaterialEntry>,
): SharedPartMaterialEntry {
  const meshDef = ctx.scene.meshes[actor.meshSlot]
  const overridePath = actor.materialOverrides?.[String(part.slotIndex)]
  const overrideTex = overridePath ? (ctx.overrideTextures.get(overridePath) ?? null) : null
  const canShareMat = !overrideTex
  const hasFade = Boolean(occGroup)
  const shareKey = canShareMat
    ? buildSharedPartMaterialKey(actor, part, meshDef, isRoadOverlay, isTrueFoliage, isWalkable, negativeScale, hasFade, isInstanced)
    : ''
  const cached = canShareMat ? sharedMatCache.get(shareKey) : undefined
  if (cached) return cached
  const created = createProtoPartMaterial(
    part,
    meshDef,
    ctx.sharedUniforms,
    {
      fadeUniform: hasFade ? SHARED_OPAQUE_FADE_UNIFORM : null,
      isFoliage: isTrueFoliage,
      isRoadOverlay,
      forceDoubleSide: negativeScale,
      overrideTex,
      depthMatCache: ctx.depthMatCache,
      meshSlot: actor.meshSlot,
      isInstanced,
    },
    ctx.disposables,
  )
  if (canShareMat) sharedMatCache.set(shareKey, created)
  return created
}

function attachStaticActorParts(
  ctx: ProtoActorsBuildContext,
  actor: Ws3dWutongScene['staticActors'][number],
  parts: readonly ProtoMeshPart[],
  actorNode: THREE.Group,
  occGroup: Ws3dOccluderGroup | null,
  category: string,
  sharedMatCache: Map<string, SharedPartMaterialEntry>,
): void {
  const meshDef = ctx.scene.meshes[actor.meshSlot]
  const isWalkableSurface = isProtoActorWalkableSurface(actor.meshSlot, category)
  const isBoat = !ctx.suppressBoats && isProtoActorBoat(actor.meshSlot, actor.id)
  const isTrueFoliage = isProtoMeshTrueFoliage(actor.meshSlot, meshDef)
  const { isRoadOverlay, groundCoverClass, castShadow, receiveShadow } = resolveActorShadowFlags(
    actor.meshSlot, category, meshDef, isTrueFoliage,
  )
  const negativeScale = actor.scale[0] * actor.scale[1] * actor.scale[2] < 0

  for (const part of parts) {
    const { material, depthMaterial } = resolveStaticPartMaterial(
      ctx, actor, part, occGroup, isRoadOverlay, isTrueFoliage, isWalkableSurface, negativeScale, false, sharedMatCache,
    )
    const mesh = new THREE.Mesh(part.geometry, material)
    mesh.applyMatrix4(part.localMatrix)
    const skipPartShadow = Boolean(occGroup) && SUB_PART_NO_SHADOW_RE.test(part.baseMaterial.name || part.meshName || '')
    mesh.castShadow = castShadow && !skipPartShadow
    mesh.receiveShadow = receiveShadow
    mesh.userData.ws3dMeshSlot = actor.meshSlot
    mesh.userData.ws3dGroundCoverClass = groundCoverClass
    if (isRoadOverlay) mesh.renderOrder = 2
    else if (meshDef?.isWaterfall) mesh.renderOrder = 4
    if (depthMaterial && mesh.castShadow) mesh.customDepthMaterial = depthMaterial
    if (occGroup) {
      mesh.userData.occluderGroupId = occGroup.id
      occGroup.meshes.push(mesh)
      ctx.occluderMeshes.push(mesh)
      const overridePath = actor.materialOverrides?.[String(part.slotIndex)]
      const overrideTex = overridePath ? (ctx.overrideTextures.get(overridePath) ?? null) : null
      occGroup.fadeBindings?.push({
        mesh,
        sharedMaterial: material,
        createFadeMaterial: () => createProtoPartMaterial(
          part,
          meshDef,
          ctx.sharedUniforms,
          {
            fadeUniform: occGroup.bayerUniform ?? null,
            isFoliage: isTrueFoliage,
            isRoadOverlay,
            forceDoubleSide: negativeScale,
            overrideTex,
            depthMatCache: ctx.depthMatCache,
            meshSlot: actor.meshSlot,
          },
          ctx.disposables,
        ).material,
      })
    }
    if (isBoat) {
      mesh.userData.interactiveKind = 'boat'
      mesh.userData.targetId = actor.id
      ctx.interactiveMeshes?.push(mesh)
    }
    if (isWalkableSurface) ctx.terrainMeshes.push(mesh)
    actorNode.add(mesh)
  }
}

type ProtoStaticActorEntry = Ws3dWutongScene['staticActors'][number]

const STATIC_BATCH_CHUNK_THRESHOLD = 24
const STATIC_BATCH_TILE_M = 36
const INSTANCED_BATCH_CHUNK_THRESHOLD = 256
const INSTANCED_BATCH_TILE_M = 28

interface StaticActorBucket {
  readonly meshSlot: string
  readonly category: string
  readonly negativeScale: boolean
  readonly parts: readonly ProtoMeshPart[]
  readonly actors: ProtoStaticActorEntry[]
}

function createInstancedScratch(): InstancedScratch {
  return {
    pos: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
    scl: new THREE.Vector3(),
    actorMat: new THREE.Matrix4(),
    instMat: new THREE.Matrix4(),
  }
}

function partitionBySpatialGrid<T>(
  items: readonly T[],
  threshold: number,
  tileSizeM: number,
  getXZ: (item: T) => readonly [number, number],
): readonly (readonly T[])[] {
  if (items.length < threshold) return [items]
  const tiles = new Map<string, T[]>()
  for (const item of items) {
    const [x, z] = getXZ(item)
    const key = `${Math.floor(x / tileSizeM)},${Math.floor(z / tileSizeM)}`
    const list = tiles.get(key)
    if (list) list.push(item)
    else tiles.set(key, [item])
  }
  return Array.from(tiles.values())
}

function emitInstancedMeshFromTransforms<T>(input: {
  readonly ctx: ProtoActorsBuildContext
  readonly parent: THREE.Group
  readonly part: ProtoMeshPart
  readonly material: THREE.Material
  readonly depthMaterial: THREE.MeshDepthMaterial | null
  readonly meshSlot: string
  readonly groundCoverClass: Ws3dGroundCoverClass | null
  readonly castShadow: boolean
  readonly receiveShadow: boolean
  readonly isRoadOverlay: boolean
  readonly isWalkable: boolean
  readonly isTrueFoliage?: boolean
  readonly items: readonly T[]
  readonly scratch: InstancedScratch
  readonly writeTransform: (item: T, scratch: InstancedScratch) => void
}): void {
  const {
    ctx, parent, part, material, depthMaterial, meshSlot, groundCoverClass,
    castShadow, receiveShadow, isRoadOverlay, isWalkable, isTrueFoliage, items, scratch, writeTransform,
  } = input
  const isChoppableTree = Boolean(isTrueFoliage && groundCoverClass === null)
  const instGeo = isChoppableTree ? part.geometry.clone() : part.geometry
  let hideAttr: THREE.InstancedBufferAttribute | null = null
  let centers: Float32Array | null = null
  if (isChoppableTree) {
    hideAttr = new THREE.InstancedBufferAttribute(new Float32Array(items.length), 1)
    instGeo.setAttribute('aTreeHide', hideAttr)
    centers = new Float32Array(items.length * 3)
    ctx.disposables.push(instGeo)
  }
  const inst = new THREE.InstancedMesh(instGeo, material, items.length)
  inst.castShadow = castShadow
  inst.receiveShadow = receiveShadow
  inst.userData.ws3dMeshSlot = meshSlot
  inst.userData.ws3dGroundCoverClass = groundCoverClass
  if (groundCoverClass === 'meadow_grass' || groundCoverClass === 'spring_flower' || groundCoverClass === 'spring_petal' || groundCoverClass === 'fern') {
    inst.userData.ws3dHideInReflection = true
  }
  if (isRoadOverlay) inst.renderOrder = 2
  if (inst.castShadow) {
    if (depthMaterial) {
      inst.customDepthMaterial = depthMaterial
    } else if (!inst.customDepthMaterial) {
      inst.customDepthMaterial = resolveOpaqueInstancedDepthMaterial(material.side, ctx.depthMatCache, ctx.disposables)
    }
  }
  for (let i = 0; i < items.length; i += 1) {
    writeTransform(items[i]!, scratch)
    if (centers) { centers[i * 3] = scratch.pos.x; centers[i * 3 + 1] = scratch.pos.y; centers[i * 3 + 2] = scratch.pos.z }
    scratch.actorMat.compose(scratch.pos, scratch.quat, scratch.scl)
    scratch.instMat.multiplyMatrices(scratch.actorMat, part.localMatrix)
    inst.setMatrixAt(i, scratch.instMat)
  }
  if (hideAttr && centers) inst.userData.ws3dChoppableTreeBatch = { hideAttr, centers, meshSlot }
  inst.instanceMatrix.needsUpdate = true
  inst.computeBoundingBox()
  inst.computeBoundingSphere()
  parent.add(inst)
  ctx.disposables.push(inst)
  if (isWalkable) ctx.terrainMeshes.push(inst)
}

function buildStaticActorNode(
  ctx: ProtoActorsBuildContext,
  staticRoot: THREE.Group,
  actor: ProtoStaticActorEntry,
  parts: readonly ProtoMeshPart[],
  occGroup: Ws3dOccluderGroup | null,
  category: string,
  sharedMatCache: Map<string, SharedPartMaterialEntry>,
): void {
  const actorNode = new THREE.Group()
  actorNode.name = actor.id
  actorNode.position.set(actor.pos[0], actor.pos[1], actor.pos[2])
  actorNode.quaternion.set(actor.quat[0], actor.quat[1], actor.quat[2], actor.quat[3])
  actorNode.scale.set(actor.scale[0], actor.scale[1], actor.scale[2])
  const meshDef = ctx.scene.meshes[actor.meshSlot]
  if (isProtoMeshTrueFoliage(actor.meshSlot, meshDef) && resolveProtoGroundCoverClass(actor.meshSlot, meshDef) === null) {
    actorNode.userData.ws3dStaticChoppableTree = { id: actor.id, meshSlot: actor.meshSlot, wx: actor.pos[0], wy: actor.pos[1], wz: actor.pos[2], occGroup }
  }
  attachStaticActorParts(ctx, actor, parts, actorNode, occGroup, category, sharedMatCache)
  staticRoot.add(actorNode)
}

function buildBatchedStaticBucket(
  ctx: ProtoActorsBuildContext,
  staticRoot: THREE.Group,
  bucket: StaticActorBucket,
  sharedMatCache: Map<string, SharedPartMaterialEntry>,
  scratch: InstancedScratch,
): void {
  if (bucket.actors.length === 1) {
    buildStaticActorNode(ctx, staticRoot, bucket.actors[0]!, bucket.parts, null, bucket.category, sharedMatCache)
    return
  }
  const meshDef = ctx.scene.meshes[bucket.meshSlot]
  const isWalkable = isProtoActorWalkableSurface(bucket.meshSlot, bucket.category)
  const isTrueFoliage = isProtoMeshTrueFoliage(bucket.meshSlot, meshDef)
  const { isRoadOverlay, groundCoverClass, castShadow, receiveShadow } = resolveActorShadowFlags(
    bucket.meshSlot, bucket.category, meshDef, isTrueFoliage,
  )
  const chunks = partitionBySpatialGrid(bucket.actors, STATIC_BATCH_CHUNK_THRESHOLD, STATIC_BATCH_TILE_M, (a) => [a.pos[0], a.pos[2]])
  const sampleActor = bucket.actors[0]!

  for (const part of bucket.parts) {
    const { material, depthMaterial } = resolveStaticPartMaterial(
      ctx, sampleActor, part, null, isRoadOverlay, isTrueFoliage, isWalkable && !isTrueFoliage, bucket.negativeScale, true, sharedMatCache,
    )
    for (const chunk of chunks) {
      emitInstancedMeshFromTransforms({
        ctx, parent: staticRoot, part, material, depthMaterial,
        meshSlot: bucket.meshSlot, groundCoverClass, castShadow, receiveShadow, isRoadOverlay, isWalkable, isTrueFoliage,
        items: chunk, scratch,
        writeTransform: (a, sc) => {
          sc.pos.set(a.pos[0], a.pos[1], a.pos[2])
          sc.quat.set(a.quat[0], a.quat[1], a.quat[2], a.quat[3])
          sc.scl.set(a.scale[0], a.scale[1], a.scale[2])
        },
      })
    }
  }
}

function freezeStaticMatrices(root: THREE.Object3D): void {
  root.updateMatrixWorld(true)
  root.matrixWorldAutoUpdate = false
  root.traverse((obj) => {
    obj.matrixAutoUpdate = false
    obj.matrixWorldAutoUpdate = false
  })
}

const NON_SHELTER_BUILDING_RE = /(bridge|qiao|dock|pier|forge|stair|taijie|wall|fence|gate|meng)/i

function buildExcludedActorIdSet(ctx: ProtoActorsBuildContext): ReadonlySet<string> | null {
  return ctx.excludedStaticActorIds && ctx.excludedStaticActorIds.length > 0
    ? new Set(ctx.excludedStaticActorIds)
    : null
}

function resolveShelterLocalBox(
  ctx: ProtoActorsBuildContext,
  actor: Ws3dWutongScene['staticActors'][number],
  excludedIds: ReadonlySet<string> | null,
  localBox: THREE.Box3,
  partBox: THREE.Box3,
): boolean {
  if (excludedIds?.has(actor.id)) return false
  const cat = ctx.scene.meshes[actor.meshSlot]?.category ?? ''
  if (cat !== 'building' || NON_SHELTER_BUILDING_RE.test(actor.meshSlot)) return false
  const parts = ctx.meshBank.get(actor.meshSlot)
  if (!parts || parts.length === 0) return false
  localBox.makeEmpty()
  for (const part of parts) {
    if (!part.geometry.boundingBox) part.geometry.computeBoundingBox()
    if (!part.geometry.boundingBox) continue
    partBox.copy(part.geometry.boundingBox).applyMatrix4(part.localMatrix)
    localBox.union(partBox)
  }
  if (localBox.isEmpty()) return false
  const spanY = localBox.max.y - localBox.min.y
  return spanY >= 2.6 && localBox.max.x - localBox.min.x >= 2.2 && localBox.max.z - localBox.min.z >= 2.0
}

function populateBuildingShelterBoxes(ctx: ProtoActorsBuildContext, excludedIds: ReadonlySet<string> | null): void {
  for (let i = 0; i < WS3D_MAX_SHELTER_BOXES; i += 1) {
    ctx.sharedUniforms.uShelterBoxMin.value[i]?.set(0, 0, 0, 0)
    ctx.sharedUniforms.uShelterBoxMax.value[i]?.set(0, 0, 0, 0)
  }
  const localBox = new THREE.Box3()
  const partBox = new THREE.Box3()
  const worldBox = new THREE.Box3()
  const actorMatrix = new THREE.Matrix4()
  const pos = new THREE.Vector3(); const quat = new THREE.Quaternion(); const scl = new THREE.Vector3()
  let slotIdx = 0
  for (const actor of ctx.scene.staticActors) {
    if (slotIdx >= WS3D_MAX_SHELTER_BOXES) break
    if (!resolveShelterLocalBox(ctx, actor, excludedIds, localBox, partBox)) continue
    const spanY = localBox.max.y - localBox.min.y
    const eaveTopY = localBox.min.y + Math.min(2.32, spanY * 0.46)
    localBox.min.set(localBox.min.x + 0.04, localBox.min.y - 0.5, localBox.min.z + 0.03)
    localBox.max.set(localBox.max.x - 0.04, eaveTopY, localBox.max.z - 0.03)
    pos.set(actor.pos[0], actor.pos[1], actor.pos[2])
    quat.set(actor.quat[0], actor.quat[1], actor.quat[2], actor.quat[3])
    scl.set(actor.scale[0], actor.scale[1], actor.scale[2])
    actorMatrix.compose(pos, quat, scl)
    worldBox.copy(localBox).applyMatrix4(actorMatrix)
    ctx.sharedUniforms.uShelterBoxMin.value[slotIdx]?.set(worldBox.min.x, worldBox.min.y, worldBox.min.z, 1.0)
    ctx.sharedUniforms.uShelterBoxMax.value[slotIdx]?.set(worldBox.max.x, worldBox.max.y, worldBox.max.z, 0.25)
    slotIdx += 1
  }
}

export function buildProtoStaticActors(ctx: ProtoActorsBuildContext): number {
  const excludedIds = buildExcludedActorIdSet(ctx)
  populateBuildingShelterBoxes(ctx, excludedIds)
  const staticRoot = new THREE.Group()
  staticRoot.name = 'WS3D_ProtoWutong_StaticActors'
  const sharedMatCache = new Map<string, SharedPartMaterialEntry>()
  const batchBuckets = new Map<string, StaticActorBucket>()
  let placed = 0

  for (const actor of ctx.scene.staticActors) {
    if (excludedIds?.has(actor.id)) continue
    const parts = ctx.meshBank.get(actor.meshSlot)
    if (!parts || parts.length === 0) continue
    placed += 1

    const category = ctx.scene.meshes[actor.meshSlot]?.category ?? 'prop'
    const isBoat = isProtoActorBoat(actor.meshSlot, actor.id)
    if (ctx.suppressBoats && isBoat) continue
    const occGroup = createOccluderGroupIfSolid(ctx, actor.meshSlot, category, actor.id)
    if (isBoat) ctx.boatPositions?.push({ id: actor.id, wx: actor.pos[0], wy: actor.pos[1], wz: actor.pos[2] })
    const hasOverrides = Boolean(actor.materialOverrides && Object.keys(actor.materialOverrides).length > 0)
    if (!occGroup && !isBoat && !hasOverrides) {
      const negativeScale = actor.scale[0] * actor.scale[1] * actor.scale[2] < 0
      const key = `${actor.meshSlot}:${negativeScale ? 1 : 0}`
      const existing = batchBuckets.get(key)
      if (existing) existing.actors.push(actor)
      else batchBuckets.set(key, { meshSlot: actor.meshSlot, category, negativeScale, parts, actors: [actor] })
      continue
    }
    buildStaticActorNode(ctx, staticRoot, actor, parts, occGroup, category, sharedMatCache)
  }

  const scratch = createInstancedScratch()
  for (const bucket of batchBuckets.values()) {
    buildBatchedStaticBucket(ctx, staticRoot, bucket, sharedMatCache, scratch)
  }

  freezeStaticMatrices(staticRoot)
  ctx.root.add(staticRoot)
  return placed
}

interface InstancedScratch {
  readonly pos: THREE.Vector3
  readonly quat: THREE.Quaternion
  readonly scl: THREE.Vector3
  readonly actorMat: THREE.Matrix4
  readonly instMat: THREE.Matrix4
}

function hashSlotSeed(slot: string, chunkIdx: number): number {
  let h = (2166136261 ^ chunkIdx) >>> 0
  for (let i = 0; i < slot.length; i += 1) h = Math.imul(h ^ slot.charCodeAt(i), 16777619) >>> 0
  return h || 1
}

function shuffleTransformsDeterministically<T>(items: readonly T[], slot: string, chunkIdx: number): T[] {
  const copy = [...items]
  let state = hashSlotSeed(slot, chunkIdx)
  for (let i = copy.length - 1; i > 0; i -= 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const j = state % (i + 1)
    const tmp = copy[i]!; copy[i] = copy[j]!; copy[j] = tmp
  }
  return copy
}

function buildSingleInstancedBatch(
  ctx: ProtoActorsBuildContext,
  instRoot: THREE.Group,
  batch: Ws3dProtoInstancedBatch,
  parts: readonly ProtoMeshPart[],
  scratch: InstancedScratch,
): void {
  const meshDef = ctx.scene.meshes[batch.meshSlot]
  const category = meshDef?.category ?? (batch.isFoliage ? 'foliage' : 'prop')
  const isTrueFoliage = isProtoMeshTrueFoliage(batch.meshSlot, meshDef, batch.isFoliage)
  const hasNegScale = hasNegativeInstanceScale(batch)
  const isWalkable = !isTrueFoliage && isProtoActorWalkableSurface(batch.meshSlot, category)
  const { isRoadOverlay, groundCoverClass, castShadow, receiveShadow } = resolveActorShadowFlags(
    batch.meshSlot, category, meshDef, isTrueFoliage,
  )
  const rawChunks = partitionBySpatialGrid(batch.transforms, INSTANCED_BATCH_CHUNK_THRESHOLD, INSTANCED_BATCH_TILE_M, (t) => [t[0], t[2]])
  const chunks = groundCoverClass === WS3D_GROUND_COVER_CLASSES.MEADOW_GRASS
    ? rawChunks.map((c, idx) => shuffleTransformsDeterministically(c, batch.meshSlot, idx))
    : rawChunks

  for (const part of parts) {
    const { material, depthMaterial } = createProtoPartMaterial(
      part,
      meshDef,
      ctx.sharedUniforms,
      {
        fadeUniform: null,
        isFoliage: isTrueFoliage,
        isRoadOverlay,
        forceDoubleSide: hasNegScale,
        depthMatCache: ctx.depthMatCache,
        meshSlot: batch.meshSlot,
        isInstanced: true,
      },
      ctx.disposables,
    )
    for (const chunk of chunks) {
      emitInstancedMeshFromTransforms({
        ctx, parent: instRoot, part, material, depthMaterial,
        meshSlot: batch.meshSlot, groundCoverClass, castShadow, receiveShadow, isRoadOverlay, isWalkable, isTrueFoliage,
        items: chunk, scratch,
        writeTransform: (t, sc) => {
          sc.pos.set(t[0], t[1], t[2])
          sc.quat.set(t[3], t[4], t[5], t[6])
          sc.scl.set(t[7], t[8], t[9])
        },
      })
    }
  }
}

export function buildProtoInstancedBatches(ctx: ProtoActorsBuildContext): number {
  const instRoot = new THREE.Group()
  instRoot.name = 'WS3D_ProtoWutong_Instanced'
  const scratch = createInstancedScratch()
  let instanceCount = 0

  for (const batch of ctx.scene.instancedBatches) {
    if (batch.transforms.length === 0) continue
    const parts = ctx.meshBank.get(batch.meshSlot)
    if (!parts || parts.length === 0) continue
    instanceCount += batch.transforms.length
    buildSingleInstancedBatch(ctx, instRoot, batch, parts, scratch)
  }

  freezeStaticMatrices(instRoot)
  ctx.root.add(instRoot)
  return instanceCount
}
