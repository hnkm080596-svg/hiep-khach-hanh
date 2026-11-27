// Canonical swappable gear and skin-slot descriptors for live 3D-to-2D actor reskinning.

import * as THREE from 'three'
import { z } from 'zod'

export const WS3D_ACTOR_SKIN_SLOT_IDS = [
  'hat',
  'coat',
  'vest',
  'sash',
  'trousers',
  'weapon_right_hand',
] as const

export type Ws3dActorSkinSlotId = (typeof WS3D_ACTOR_SKIN_SLOT_IDS)[number]

export const ws3dActorSkinSlotIdSchema = z.enum(WS3D_ACTOR_SKIN_SLOT_IDS)

export interface Ws3dActorSkinSlotUvRegion {
  readonly uMin: number
  readonly uMax: number
  readonly vMin: number
  readonly vMax: number
}

export interface Ws3dActorSkinSlotDescriptor {
  readonly id: Ws3dActorSkinSlotId
  readonly kind: 'attachment' | 'surface'
  readonly boneName: string
  readonly boneFallbackAliases: readonly string[]
  readonly materialPattern: RegExp
  readonly defaultColorHex: number
  readonly uvRegion: Ws3dActorSkinSlotUvRegion
  readonly description: string
}

export interface Ws3dActorSkinSlotOverride {
  readonly tintColor?: THREE.ColorRepresentation
  readonly texture?: THREE.Texture
  readonly attachmentMesh?: THREE.Object3D | null
}

export const WS3D_ACTOR_SKIN_SLOTS: Readonly<Record<Ws3dActorSkinSlotId, Ws3dActorSkinSlotDescriptor>> = {
  hat: {
    id: 'hat',
    kind: 'attachment',
    boneName: 'Bip001 Head',
    boneFallbackAliases: ['Bip001_Head', 'Head'],
    materialPattern: /hkh_bamboo_hat|headdress/i,
    defaultColorHex: 0xd2b47c,
    uvRegion: { uMin: 0.0, uMax: 1.0, vMin: 0.0, vMax: 1.0 },
    description: 'Woven bamboo conical hat or martial headgear skinned to head bone.',
  },
  coat: {
    id: 'coat',
    kind: 'surface',
    boneName: 'Bip001 Spine2',
    boneFallbackAliases: ['Bip001_Spine2', 'Bip001 Spine', 'Bip001_Spine'],
    materialPattern: /clotha/i,
    defaultColorHex: 0xe6dfd0,
    uvRegion: { uMin: 0.0, uMax: 1.0, vMin: 0.55, vMax: 1.0 },
    description: 'Outer hemp Jianghu robe, sleeves, and antique bronze hem trim.',
  },
  vest: {
    id: 'vest',
    kind: 'surface',
    boneName: 'Bip001 Spine1',
    boneFallbackAliases: ['Bip001_Spine1', 'Bip001 Spine', 'Bip001_Spine'],
    materialPattern: /clotha/i,
    defaultColorHex: 0x243548,
    uvRegion: { uMin: 0.43, uMax: 1.0, vMin: 0.0, vMax: 0.55 },
    description: 'Inner martial vest, crossed lapels, and chest clasp hardware.',
  },
  sash: {
    id: 'sash',
    kind: 'surface',
    boneName: 'Bip001 Pelvis',
    boneFallbackAliases: ['Bip001_Pelvis', 'Bip001'],
    materialPattern: /clothb|clotha/i,
    defaultColorHex: 0x9e2a2b,
    uvRegion: { uMin: 0.84, uMax: 1.0, vMin: 0.0, vMax: 0.44 },
    description: 'Crimson martial waist sash banner, belt trim, and wrist wraps.',
  },
  trousers: {
    id: 'trousers',
    kind: 'surface',
    boneName: 'Bip001 Pelvis',
    boneFallbackAliases: ['Bip001_Pelvis', 'Bip001'],
    materialPattern: /clothb/i,
    defaultColorHex: 0x243548,
    uvRegion: { uMin: 0.0, uMax: 0.74, vMin: 0.0, vMax: 0.85 },
    description: 'Inner slate-indigo martial trousers, leg linings, and travelling boots.',
  },
  weapon_right_hand: {
    id: 'weapon_right_hand',
    kind: 'attachment',
    boneName: 'Bip001 R Hand',
    boneFallbackAliases: ['Bip001_R_Hand', 'R Hand', 'R_Hand'],
    materialPattern: /hkh_truong_kiem|slot_weapon|wp\d+/i,
    defaultColorHex: 0xb8cadb,
    uvRegion: { uMin: 0.0, uMax: 1.0, vMin: 0.0, vMax: 1.0 },
    description: 'Right-hand martial weapon socket (longsword, saber, staff, or fan).',
  },
}

export function getActorSkinSlotDescriptor(slotId: Ws3dActorSkinSlotId): Ws3dActorSkinSlotDescriptor {
  return WS3D_ACTOR_SKIN_SLOTS[slotId]
}

export function findActorBoneForSlot(rigRoot: THREE.Object3D, slotId: Ws3dActorSkinSlotId): THREE.Object3D | null {
  const desc = WS3D_ACTOR_SKIN_SLOTS[slotId]
  const needles = [desc.boneName, ...desc.boneFallbackAliases].map((s) => s.trim().toLowerCase())
  let fallbackNode: THREE.Object3D | null = null

  for (const needle of needles) {
    let boneMatch: THREE.Object3D | null = null
    rigRoot.traverse((node) => {
      if (boneMatch) return
      const nameLower = node.name.toLowerCase()
      if (!nameLower.includes(needle)) return
      if (node instanceof THREE.Bone) boneMatch = node
      else if (!fallbackNode) fallbackNode = node
    })
    if (boneMatch) return boneMatch
  }
  return fallbackNode
}

export function applyActorSkinSlotMaterialOverrides(
  celMaterials: readonly THREE.MeshToonMaterial[],
  slotId: Ws3dActorSkinSlotId,
  override: Pick<Ws3dActorSkinSlotOverride, 'tintColor' | 'texture'>,
): number {
  const desc = WS3D_ACTOR_SKIN_SLOTS[slotId]
  let updated = 0
  for (const mat of celMaterials) {
    if (!desc.materialPattern.test(mat.name)) continue
    let changed = false
    if (override.tintColor !== undefined) {
      mat.color.set(override.tintColor)
      changed = true
    }
    if (override.texture) {
      override.texture.colorSpace = THREE.SRGBColorSpace
      mat.map = override.texture
      mat.needsUpdate = true
      changed = true
    }
    if (changed) updated += 1
  }
  return updated
}

export function applyActorSkinSlotOverrideToRig(
  rigRoot: THREE.Object3D,
  celMaterials: readonly THREE.MeshToonMaterial[],
  slotAttachments: Map<Ws3dActorSkinSlotId, THREE.Object3D>,
  slotId: Ws3dActorSkinSlotId,
  override: Ws3dActorSkinSlotOverride,
): boolean {
  let mutated = false

  if (override.attachmentMesh !== undefined) {
    const prev = slotAttachments.get(slotId)
    if (prev) {
      prev.parent?.remove(prev)
      slotAttachments.delete(slotId)
      mutated = true
    }
    if (override.attachmentMesh) {
      const bone = findActorBoneForSlot(rigRoot, slotId)
      if (bone) {
        bone.add(override.attachmentMesh)
        slotAttachments.set(slotId, override.attachmentMesh)
        mutated = true
      }
    }
  }

  const matCount = applyActorSkinSlotMaterialOverrides(celMaterials, slotId, override)
  return mutated || matCount > 0
}

const WEAPON_NODE_NAME_RE = /hero_weapon_sword|hkh_truong_kiem|slot_weapon|sword|weapon|wp\d+/i

function isInsideModularWeapon(node: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = node
  while (cur && cur !== stopAt) {
    if (cur.userData.ws3dModularWeapon === true) return true
    cur = cur.parent
  }
  return false
}

export function findRigHandRightSocket(rigRoot: THREE.Object3D): THREE.Object3D | null {
  for (const needle of HAND_BONE_ALIASES.right) {
    let exact: THREE.Object3D | null = null
    let partial: THREE.Object3D | null = null
    rigRoot.traverse((node) => {
      if (isInsideModularWeapon(node, rigRoot)) return
      const low = node.name.trim().toLowerCase()
      if (!exact && low === needle) exact = node
      else if (!partial && low.includes(needle)) partial = node
    })
    if (exact) return exact
    if (partial) return partial
  }
  return null
}

function toggleMeshWeaponVisibility(mesh: THREE.Mesh, matPattern: RegExp, visible: boolean): boolean {
  const srcMesh = mesh.userData.ws3dSourceMesh as THREE.Mesh | undefined
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
  const matchingMats = mats.filter((m) => m && matPattern.test(m.name))
  const isWeaponMesh =
    WEAPON_NODE_NAME_RE.test(mesh.name) ||
    Boolean(srcMesh && WEAPON_NODE_NAME_RE.test(srcMesh.name)) ||
    (matchingMats.length > 0 && matchingMats.length === mats.length)
  if (isWeaponMesh) {
    // Keep _xray hidden unless explicitly occluded; caller re-syncs outline/xray via materialSet.syncVisibilityStates().
    const nextVis = mesh.name.endsWith('_xray') ? false : visible
    if (mesh.visible === nextVis) return false
    mesh.visible = nextVis
    return true
  }
  let changed = false
  for (const mat of matchingMats) {
    if (mat.visible !== visible) { mat.visible = visible; changed = true }
  }
  return changed
}

export function setRigWeaponSubmeshesVisible(rigRoot: THREE.Object3D, visible: boolean): boolean {
  const matPattern = WS3D_ACTOR_SKIN_SLOTS.weapon_right_hand.materialPattern
  let changed = false
  rigRoot.traverse((node) => {
    if (isInsideModularWeapon(node, rigRoot)) return
    if (node instanceof THREE.Mesh) {
      if (toggleMeshWeaponVisibility(node, matPattern, visible)) changed = true
      return
    }
    if (WEAPON_NODE_NAME_RE.test(node.name) && node.visible !== visible) {
      node.visible = visible
      changed = true
    }
  })
  return changed
}

const HAND_BONE_ALIASES = {
  left: ['ha_hand_l', 'bip001 l hand', 'bip001_l_hand', 'l hand', 'l_hand'],
  right: ['ha_hand_r', 'bip001 r hand', 'bip001_r_hand', 'r hand', 'r_hand'],
} as const

// Exact wp2001a_sword guard & tip coordinates in ha_Hand_R glTF socket space (bladeLengthM = 0.9211m).
export const WP2001A_SWORD_GUARD_LOCAL_OFFSET = new THREE.Vector3(-0.0899, -0.0794, -0.0015)
export const WP2001A_SWORD_TIP_LOCAL_OFFSET = new THREE.Vector3(-0.2359, -0.9888, 0.0017)

export function sampleRigSwordTipLocalOffset(
  actorRoot: THREE.Object3D,
  outTip: THREE.Vector3,
  tipSocketLocal: THREE.Vector3 = WP2001A_SWORD_TIP_LOCAL_OFFSET,
): boolean {
  actorRoot.updateMatrixWorld(true)
  const socket = findRigHandRightSocket(actorRoot)
  if (!socket) return false
  outTip.copy(tipSocketLocal)
  socket.localToWorld(outTip)
  actorRoot.worldToLocal(outTip)
  return Number.isFinite(outTip.x) && Number.isFinite(outTip.y) && Number.isFinite(outTip.z)
}

export function sampleRigHandLocalOffsets(
  actorRoot: THREE.Object3D,
  outLeft: THREE.Vector3,
  outRight: THREE.Vector3,
): boolean {
  actorRoot.updateMatrixWorld(true)
  let leftNode: THREE.Object3D | null = null
  let rightNode: THREE.Object3D | null = null
  actorRoot.traverse((node) => {
    const low = node.name.toLowerCase()
    if (!leftNode && HAND_BONE_ALIASES.left.some((a) => low.includes(a))) leftNode = node
    if (!rightNode && HAND_BONE_ALIASES.right.some((a) => low.includes(a))) rightNode = node
  })
  if (!leftNode && !rightNode) return false
  if (leftNode) { (leftNode as THREE.Object3D).getWorldPosition(outLeft); actorRoot.worldToLocal(outLeft) }
  if (rightNode) { (rightNode as THREE.Object3D).getWorldPosition(outRight); actorRoot.worldToLocal(outRight) }
  if (!leftNode) outLeft.copy(outRight)
  if (!rightNode) outRight.copy(outLeft)
  return true
}

const PELVIS_BONE_ALIASES = ['bip001 pelvis', 'bip001_pelvis', 'pelvis', 'bip001'] as const

export function findRigPelvisNode(rigRoot: THREE.Object3D): THREE.Object3D | null {
  for (const needle of PELVIS_BONE_ALIASES) {
    let exact: THREE.Object3D | null = null
    let partial: THREE.Object3D | null = null
    rigRoot.traverse((node) => {
      const low = node.name.trim().toLowerCase()
      if (!exact && low === needle) exact = node
      else if (!partial && low.includes(needle)) partial = node
    })
    if (exact) return exact
    if (partial) return partial
  }
  return null
}

const TMP_PELVIS_POS = new THREE.Vector3()
const TMP_REST_ROT = new THREE.Vector3()

export function sampleRigPelvisLocalPos(
  modelPivot: THREE.Object3D,
  pelvisNode: THREE.Object3D | null,
  outPos: THREE.Vector3,
): boolean {
  if (!pelvisNode) return false
  modelPivot.updateMatrixWorld(true)
  pelvisNode.getWorldPosition(TMP_PELVIS_POS)
  modelPivot.worldToLocal(TMP_PELVIS_POS)
  if (!Number.isFinite(TMP_PELVIS_POS.x) || !Number.isFinite(TMP_PELVIS_POS.y) || !Number.isFinite(TMP_PELVIS_POS.z)) {
    return false
  }
  outPos.copy(TMP_PELVIS_POS)
  return true
}

export function sampleRigPelvisOffset(
  actorRoot: THREE.Object3D,
  modelPivot: THREE.Object3D,
  pelvisNode: THREE.Object3D | null,
  restPelvisLocalPos: THREE.Vector3,
  outOffset: THREE.Vector3,
): boolean {
  if (!pelvisNode) { outOffset.set(0, 0, 0); return false }
  actorRoot.updateMatrixWorld(true)
  pelvisNode.getWorldPosition(TMP_PELVIS_POS)
  actorRoot.worldToLocal(TMP_PELVIS_POS)
  if (!Number.isFinite(TMP_PELVIS_POS.x) || !Number.isFinite(TMP_PELVIS_POS.y) || !Number.isFinite(TMP_PELVIS_POS.z)) {
    outOffset.set(0, 0, 0)
    return false
  }
  // Rotate rest pelvis by modelPivot orientation so turning produces zero drift while live 3D root motion tracks cleanly in root space.
  TMP_REST_ROT.copy(restPelvisLocalPos).applyQuaternion(modelPivot.quaternion)
  outOffset.set(
    Math.max(-4, Math.min(4, TMP_PELVIS_POS.x - TMP_REST_ROT.x)),
    Math.max(0, Math.min(4.5, TMP_PELVIS_POS.y - TMP_REST_ROT.y)),
    Math.max(-4, Math.min(4, TMP_PELVIS_POS.z - TMP_REST_ROT.z)),
  )
  return true
}
