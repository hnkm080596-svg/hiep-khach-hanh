// Static actor and instanced batch builders for Wutong Village prototype 3D scenes.

import * as THREE from 'three'
import type { Ws3dOccluderGroup } from './ws3dOcclusion'
import {
  createProtoPartMaterial,
  isProtoActorSolidOccluder,
  isProtoActorWalkableSurface,
  type ProtoMeshPart,
} from './ws3dProtoMeshBank'
import type { Ws3dProtoInstancedBatch, Ws3dWutongScene } from './ws3dProtoSchema'
import type { Ws3dShaderUniforms } from './ws3dShaders'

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
  }
  ctx.occluderGroups.push(group)
  return group
}

function isProtoRoadOverlay(category: string, meshSlot: string): boolean {
  return category === 'ground_road' && meshSlot.toLowerCase().includes('road')
}

function attachStaticActorParts(
  ctx: ProtoActorsBuildContext,
  actor: Ws3dWutongScene['staticActors'][number],
  parts: readonly ProtoMeshPart[],
  actorNode: THREE.Group,
  occGroup: Ws3dOccluderGroup | null,
  category: string,
): void {
  const meshDef = ctx.scene.meshes[actor.meshSlot]
  const isWalkableSurface = isProtoActorWalkableSurface(actor.meshSlot, category)
  const isRoadOverlay = isProtoRoadOverlay(category, actor.meshSlot)
  const negativeScale = actor.scale[0] * actor.scale[1] * actor.scale[2] < 0

  for (const part of parts) {
    const overridePath = actor.materialOverrides?.[String(part.slotIndex)]
    const overrideTex = overridePath ? (ctx.overrideTextures.get(overridePath) ?? null) : null
    const { material, depthMaterial } = createProtoPartMaterial(
      part,
      meshDef,
      ctx.sharedUniforms,
      {
        fadeUniform: occGroup?.bayerUniform ?? null,
        isFoliage: Boolean(meshDef?.isFoliage),
        isRoadOverlay,
        forceDoubleSide: negativeScale,
        overrideTex,
        depthMatCache: ctx.depthMatCache,
      },
      ctx.disposables,
    )
    const mesh = new THREE.Mesh(part.geometry, material)
    mesh.applyMatrix4(part.localMatrix)
    mesh.castShadow = isRoadOverlay ? false : (meshDef?.castShadow ?? true)
    mesh.receiveShadow = true
    if (isRoadOverlay) mesh.renderOrder = 2
    if (depthMaterial) mesh.customDepthMaterial = depthMaterial
    if (occGroup) {
      mesh.userData.occluderGroupId = occGroup.id
      occGroup.meshes.push(mesh)
      ctx.occluderMeshes.push(mesh)
    }
    if (isWalkableSurface) ctx.terrainMeshes.push(mesh)
    actorNode.add(mesh)
  }
}

export function buildProtoStaticActors(ctx: ProtoActorsBuildContext): number {
  const staticRoot = new THREE.Group()
  staticRoot.name = 'WS3D_ProtoWutong_StaticActors'
  let placed = 0

  for (const actor of ctx.scene.staticActors) {
    const parts = ctx.meshBank.get(actor.meshSlot)
    if (!parts || parts.length === 0) continue
    placed += 1

    const category = ctx.scene.meshes[actor.meshSlot]?.category ?? 'prop'
    const occGroup = createOccluderGroupIfSolid(ctx, actor.meshSlot, category, actor.id)
    const actorNode = new THREE.Group()
    actorNode.name = actor.id
    actorNode.position.set(actor.pos[0], actor.pos[1], actor.pos[2])
    actorNode.quaternion.set(actor.quat[0], actor.quat[1], actor.quat[2], actor.quat[3])
    actorNode.scale.set(actor.scale[0], actor.scale[1], actor.scale[2])
    attachStaticActorParts(ctx, actor, parts, actorNode, occGroup, category)
    staticRoot.add(actorNode)
  }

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

function buildSingleInstancedBatch(
  ctx: ProtoActorsBuildContext,
  instRoot: THREE.Group,
  batch: Ws3dProtoInstancedBatch,
  parts: readonly ProtoMeshPart[],
  scratch: InstancedScratch,
): void {
  const meshDef = ctx.scene.meshes[batch.meshSlot]
  const category = meshDef?.category ?? (batch.isFoliage ? 'foliage' : 'prop')
  const isRoadOverlay = isProtoRoadOverlay(category, batch.meshSlot)
  const hasNegScale = hasNegativeInstanceScale(batch)
  const isWalkable = isProtoActorWalkableSurface(batch.meshSlot, category)

  for (const part of parts) {
    const { material, depthMaterial } = createProtoPartMaterial(
      part,
      meshDef,
      ctx.sharedUniforms,
      {
        fadeUniform: null,
        isFoliage: batch.isFoliage || Boolean(meshDef?.isFoliage),
        isRoadOverlay,
        forceDoubleSide: hasNegScale,
        depthMatCache: ctx.depthMatCache,
      },
      ctx.disposables,
    )
    const inst = new THREE.InstancedMesh(part.geometry, material, batch.transforms.length)
    inst.castShadow = isRoadOverlay ? false : (meshDef?.castShadow ?? true)
    inst.receiveShadow = true
    if (isRoadOverlay) inst.renderOrder = 2
    if (depthMaterial) inst.customDepthMaterial = depthMaterial

    for (let i = 0; i < batch.transforms.length; i += 1) {
      const t = batch.transforms[i]!
      scratch.pos.set(t[0], t[1], t[2])
      scratch.quat.set(t[3], t[4], t[5], t[6])
      scratch.scl.set(t[7], t[8], t[9])
      scratch.actorMat.compose(scratch.pos, scratch.quat, scratch.scl)
      scratch.instMat.multiplyMatrices(scratch.actorMat, part.localMatrix)
      inst.setMatrixAt(i, scratch.instMat)
    }
    inst.instanceMatrix.needsUpdate = true
    inst.computeBoundingBox()
    inst.computeBoundingSphere()
    instRoot.add(inst)
    if (isWalkable) ctx.terrainMeshes.push(inst)
  }
}

export function buildProtoInstancedBatches(ctx: ProtoActorsBuildContext): number {
  const instRoot = new THREE.Group()
  instRoot.name = 'WS3D_ProtoWutong_Instanced'
  const scratch: InstancedScratch = {
    pos: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
    scl: new THREE.Vector3(),
    actorMat: new THREE.Matrix4(),
    instMat: new THREE.Matrix4(),
  }
  let instanceCount = 0

  for (const batch of ctx.scene.instancedBatches) {
    if (batch.transforms.length === 0) continue
    const parts = ctx.meshBank.get(batch.meshSlot)
    if (!parts || parts.length === 0) continue
    instanceCount += batch.transforms.length
    buildSingleInstancedBatch(ctx, instRoot, batch, parts, scratch)
  }

  ctx.root.add(instRoot)
  return instanceCount
}
