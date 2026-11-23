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
