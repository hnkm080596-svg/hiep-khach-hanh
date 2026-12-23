// Rig2D v3 modular wardrobe interleaving (base + outfit + hair + weaponR + weaponL) and shared batch builder.

import type { HeroBattleStanceId, HeroStanceVisualMode } from '@/core/contracts/combat'
import type { WeaponQualificationKey } from '@/core/contracts/qualifications'
import { HERO_FLUTE_WEAPON_ID, resolveHeroVisualState } from './ws3dHeroLocomotion'
import { resolveGenderSafeModularWardrobe, type ModularHairId, type ModularOutfitId } from './ws3dModularWardrobe'
import {
  RIG2D_POSE_FLAG_INVERTED,
  RIG2D_POSE_FLAG_LOTUS,
  RIG2D_POSE_FLAG_PRONE,
  type Rig2dAngleEntry,
  type Rig2dLoadedActorBundle,
  type Rig2dLoadedModularBundle,
  type Rig2dLoadedWeaponBundle,
  type Rig2dPartEntry,
  type Rig2dPoseOverrideKey,
} from './ws3dRig2dLoader'
import { mulAffine2d, type Rig2dDrawBatch } from './ws3dRig2dMath'

export const RIG2D_TEX_SLOT = { BASE: 0, OUTFIT: 1, HAIR: 2, WEAPON_R: 3, WEAPON_L: 4 } as const
export type Rig2dTexSlotIndex = (typeof RIG2D_TEX_SLOT)[keyof typeof RIG2D_TEX_SLOT]
export type Rig2dInvBindSource = 'actor' | 'weaponR' | 'weaponL'

export interface Rig2dResolvedDrawSlot {
  readonly slotName: string
  readonly texIdx: Rig2dTexSlotIndex
  readonly part: Rig2dPartEntry
  readonly bone: number
  readonly invBindSource: Rig2dInvBindSource
}

export interface HeroRig2dLoadoutInput {
  readonly packId: string
  readonly pose: string
  readonly equippedWeaponType?: WeaponQualificationKey
  readonly inCombat?: boolean
  readonly battleStanceId?: HeroBattleStanceId
  readonly stanceVisualMode?: HeroStanceVisualMode
  readonly activeAnimClip?: string
  readonly relaxedIdleClip?: string
  readonly lowHpInjured?: boolean
  readonly hairId?: ModularHairId | null
  readonly outfitId?: ModularOutfitId | null
}

export interface HeroRig2dLoadoutResult {
  readonly clipName: string
  readonly hairId: ModularHairId | null
  readonly outfitId: ModularOutfitId | null
  readonly rightWeaponId: string | null
  readonly leftWeaponId: string | null
  readonly stanceVisualMode: HeroStanceVisualMode | undefined
}

export interface DrillWeaponRigOverride {
  readonly rightWeaponId: string | null
  readonly leftWeaponId: string | null
}

const DRILL_WEAPON_OVERRIDE_BY_CLIP: Readonly<Record<string, DrillWeaponRigOverride>> = {
  drill_weapon_quyen: { rightWeaponId: null, leftWeaponId: null },
  drill_weapon_kiem: { rightWeaponId: 'wp2001a_sword', leftWeaponId: null },
  drill_weapon_dao: { rightWeaponId: 'wp3001a_saber', leftWeaponId: null },
  drill_weapon_con: { rightWeaponId: 'wp4002a_staff', leftWeaponId: null },
  drill_weapon_amkhi: { rightWeaponId: 'wp_dagger', leftWeaponId: null },
  drill_weapon_amluat: { rightWeaponId: HERO_FLUTE_WEAPON_ID, leftWeaponId: null },
  amkhi_throw_quick: { rightWeaponId: 'wp_dagger', leftWeaponId: null },
  amkhi_throw_fan: { rightWeaponId: 'wp_dagger', leftWeaponId: null },
  amkhi_throw_barrage: { rightWeaponId: 'wp_dagger', leftWeaponId: null },
  flute_play: { rightWeaponId: HERO_FLUTE_WEAPON_ID, leftWeaponId: null },
  flute_play_stand_loop: { rightWeaponId: HERO_FLUTE_WEAPON_ID, leftWeaponId: null },
  flute_play_move_loop: { rightWeaponId: HERO_FLUTE_WEAPON_ID, leftWeaponId: null },
  art_cau_ca: { rightWeaponId: null, leftWeaponId: null },
  art_cau_ca_bite: { rightWeaponId: null, leftWeaponId: null },
  art_cau_ca_wait: { rightWeaponId: null, leftWeaponId: null },
  art_cau_ca_cast: { rightWeaponId: null, leftWeaponId: null },
  art_cau_ca_won: { rightWeaponId: null, leftWeaponId: null },
  art_cau_ca_lost: { rightWeaponId: null, leftWeaponId: null },
  kneel_pray: { rightWeaponId: null, leftWeaponId: null },
  drink_wine: { rightWeaponId: null, leftWeaponId: null },
  drink_seated: { rightWeaponId: null, leftWeaponId: null },
  bow: { rightWeaponId: null, leftWeaponId: null },
  open_chest: { rightWeaponId: null, leftWeaponId: null },
  art_khai_khoang: { rightWeaponId: 'wp_pickaxe', leftWeaponId: null },
  art_cong_tuong: { rightWeaponId: 'wp_hammer', leftWeaponId: 'wp_blade_blank' },
  art_y_thuat: { rightWeaponId: 'wp_furnace_fan', leftWeaponId: null },
  art_doc_thuat: { rightWeaponId: null, leftWeaponId: null },
  art_tuu_nghe: { rightWeaponId: 'wp_wine_gourd', leftWeaponId: null },
  art_trong_duoc: { rightWeaponId: null, leftWeaponId: null },
  art_cam_nghe: { rightWeaponId: null, leftWeaponId: null },
  art_ky_nghe: { rightWeaponId: null, leftWeaponId: null },
  drill_doc_sach: { rightWeaponId: null, leftWeaponId: 'wp_open_book' },
  drill_nganh_cong: { rightWeaponId: null, leftWeaponId: null },
  drill_noi_cong: { rightWeaponId: null, leftWeaponId: null },
  drill_nhan_nhi_cong: { rightWeaponId: null, leftWeaponId: null },
  drill_khinh_cong: { rightWeaponId: null, leftWeaponId: null },
  crouch_enter: { rightWeaponId: null, leftWeaponId: null },
  crouch_exit: { rightWeaponId: null, leftWeaponId: null },
  forge_enter: { rightWeaponId: null, leftWeaponId: null },
  forge_exit: { rightWeaponId: null, leftWeaponId: null },
  sit_enter: { rightWeaponId: null, leftWeaponId: null },
  sit_exit: { rightWeaponId: null, leftWeaponId: null },
  rest_enter: { rightWeaponId: null, leftWeaponId: null },
  rest_exit: { rightWeaponId: null, leftWeaponId: null },
}

function resolveDrillWeaponRigOverride(activeAnimClip: string | undefined): DrillWeaponRigOverride | null {
  if (!activeAnimClip) return null
  return DRILL_WEAPON_OVERRIDE_BY_CLIP[activeAnimClip] ?? null
}

export function resolveHeroRig2dLoadout(input: HeroRig2dLoadoutInput): HeroRig2dLoadoutResult {
  const visual = resolveHeroVisualState(
    input.pose, input.equippedWeaponType, 'wp4002a_staff', 'wp3001a_saber', 'wp2001a_sword', input.stanceVisualMode,
    { inCombat: input.inCombat, battleStanceId: input.battleStanceId, relaxedIdleClip: input.relaxedIdleClip, lowHpInjured: input.lowHpInjured },
  )
  const wardrobe = resolveGenderSafeModularWardrobe(input.packId, input.hairId ?? undefined, input.outfitId ?? undefined)
  const drillOverride = resolveDrillWeaponRigOverride(input.activeAnimClip)
  const rightWeaponId = drillOverride ? drillOverride.rightWeaponId : visual.activeModularWeaponId
  const leftWeaponId = drillOverride
    ? drillOverride.leftWeaponId
    : (visual.offhandSwordVisible ? (visual.offhandModularWeaponId ?? null) : null)
  return {
    clipName: visual.heroCelPose,
    hairId: wardrobe.hairId,
    outfitId: wardrobe.outfitId,
    rightWeaponId,
    leftWeaponId,
    stanceVisualMode: input.stanceVisualMode,
  }
}

function pushSlotEntry(
  out: Rig2dResolvedDrawSlot[], slotName: string, texIdx: Rig2dTexSlotIndex,
  part: Rig2dPartEntry | undefined, boneOverride?: number, invBindSource: Rig2dInvBindSource = 'actor',
): void {
  if (part) out.push({ slotName, texIdx, part, bone: boneOverride ?? part.bone, invBindSource })
}

export function resolveRig2dSlotRenderList(
  slotOrderIndices: ArrayLike<number>, slotNames: readonly string[], actor: Rig2dLoadedActorBundle,
  outfit: Rig2dLoadedModularBundle | null, hair: Rig2dLoadedModularBundle | null,
  weaponR: Rig2dLoadedWeaponBundle | null, weaponL: Rig2dLoadedWeaponBundle | null,
  weaponBoneR = 19, weaponBoneL = 20, out: Rig2dResolvedDrawSlot[] = [],
): Rig2dResolvedDrawSlot[] {
  out.length = 0
  for (let i = 0; i < slotOrderIndices.length; i += 1) {
    const slotName = slotNames[slotOrderIndices[i] ?? 0]
    if (!slotName) continue
    if (slotName === 'weapon_R') {
      pushSlotEntry(out, slotName, RIG2D_TEX_SLOT.WEAPON_R, weaponR?.def.parts.weapon, weaponBoneR, 'weaponR')
    } else if (slotName === 'weapon_L') {
      pushSlotEntry(out, slotName, RIG2D_TEX_SLOT.WEAPON_L, weaponL?.def.parts.weapon, weaponBoneL, 'weaponL')
    } else if (hair && hair.def.replacesSlots.includes(slotName)) {
      pushSlotEntry(out, slotName, RIG2D_TEX_SLOT.HAIR, hair.def.parts[slotName])
    } else if (outfit && (outfit.def.replacesSlots.includes(slotName) || (slotName === 'outfit_hood' && Boolean(outfit.def.parts[slotName])))) {
      pushSlotEntry(out, slotName, RIG2D_TEX_SLOT.OUTFIT, outfit.def.parts[slotName])
    } else {
      pushSlotEntry(out, slotName, RIG2D_TEX_SLOT.BASE, actor.def.parts[slotName])
    }
  }
  return out
}

export function buildWardrobeSignature(
  actorId: string, outfit: Rig2dLoadedModularBundle | null, hair: Rig2dLoadedModularBundle | null,
  weaponR: Rig2dLoadedWeaponBundle | null, weaponL: Rig2dLoadedWeaponBundle | null,
): string {
  return `${actorId}|${outfit?.def.id ?? ''}|${hair?.def.id ?? ''}|${weaponR?.def.id ?? ''}|${weaponL?.def.id ?? ''}`
}

const DELTA_SCRATCH = new Float32Array(6)
const WEIGHT_SCRATCH = new Float32Array(6)
const ORDERED_SLOTS_SCRATCH: Rig2dResolvedDrawSlot[] = []

function moveSlotAfter(list: Rig2dResolvedDrawSlot[], targetName: string, afterName: string): void {
  let targetIdx = -1
  let afterIdx = -1
  for (let i = 0; i < list.length; i += 1) {
    const s = list[i]?.slotName
    if (s === targetName) targetIdx = i
    else if (s === afterName) afterIdx = i
  }
  if (targetIdx < 0 || afterIdx < 0 || targetIdx > afterIdx) return
  const entry = list.splice(targetIdx, 1)[0]
  if (entry) list.splice(afterIdx, 0, entry)
}

export function enforceRig2dUprightSlotOrder(
  slots: Rig2dResolvedDrawSlot[],
  primaryDir: string,
  poseFlags: number,
): void {
  if ((poseFlags & (RIG2D_POSE_FLAG_PRONE | RIG2D_POSE_FLAG_INVERTED)) !== 0) return
  if (primaryDir === 'north' || primaryDir === 'north-east' || primaryDir === 'north-west') {
    moveSlotAfter(slots, 'hair_front', 'torso')
    moveSlotAfter(slots, 'hair_front', 'head')
    moveSlotAfter(slots, 'hair_back', 'torso')
    moveSlotAfter(slots, 'hair_back', 'head')
    moveSlotAfter(slots, 'hair_back', 'hair_front')
    return
  }
  moveSlotAfter(slots, 'head', 'torso')
  moveSlotAfter(slots, 'hair_front', 'head')
}

function resolveOverrideKeyFromFlags(poseFlags: number): Rig2dPoseOverrideKey | null {
  if ((poseFlags & RIG2D_POSE_FLAG_PRONE) !== 0) return 'prone'
  if ((poseFlags & RIG2D_POSE_FLAG_LOTUS) !== 0) return 'lotus'
  if ((poseFlags & RIG2D_POSE_FLAG_INVERTED) !== 0) return 'inverted'
  return null
}

function resolveInvTableForBone(
  slot: Rig2dResolvedDrawSlot, angleDir: string, overrideKey: Rig2dPoseOverrideKey | null,
  actor: Rig2dLoadedActorBundle, weaponR: Rig2dLoadedWeaponBundle | null, weaponL: Rig2dLoadedWeaponBundle | null,
): { readonly table: Float32Array | undefined; readonly offset: number } {
  if (slot.invBindSource === 'weaponR') return { table: weaponR?.invBind2d[angleDir] ?? weaponR?.invBind2d.south, offset: 0 }
  if (slot.invBindSource === 'weaponL') return { table: weaponL?.invBind2d[angleDir] ?? weaponL?.invBind2d.south, offset: 0 }
  if (overrideKey) {
    const t = actor.invPoseBind2d[overrideKey]?.[angleDir] ?? actor.invPoseBind2d[overrideKey]?.south
    if (t) return { table: t, offset: slot.bone * 6 }
  }
  return { table: actor.invBind2d[angleDir] ?? actor.invBind2d.south, offset: slot.bone * 6 }
}

function resolveSlotAngleEntry(
  part: Rig2dPartEntry, angleDir: string, overrideKey: Rig2dPoseOverrideKey | null,
): { readonly entry: Rig2dAngleEntry | null; readonly activeOverride: Rig2dPoseOverrideKey | null } {
  if (overrideKey) {
    const oAngles = part.poseOverrides?.[overrideKey]
    const oEntry = oAngles?.[angleDir] ?? oAngles?.south
    if (oEntry) return { entry: oEntry, activeOverride: overrideKey }
  }
  return { entry: part.angles[angleDir] ?? part.angles.south ?? Object.values(part.angles)[0] ?? null, activeOverride: null }
}

function resolveWeightedVertex2d(
  bx: number, by: number, wList: ReadonlyArray<readonly [number, number]>,
  primaryAngleDir: string, activeOverride: Rig2dPoseOverrideKey | null,
  dirs: readonly string[], liveBoneMats: Float32Array, liveBoneDirs: Uint8Array, actor: Rig2dLoadedActorBundle,
): { readonly x: number; readonly y: number } {
  let px = 0, py = 0, wSum = 0
  for (let wi = 0; wi < wList.length; wi += 1) {
    const wPair = wList[wi]
    if (!wPair || wPair[1] <= 1e-5) continue
    const [wb, w] = wPair
    const wbDir = dirs[liveBoneDirs[wb] ?? 0] ?? primaryAngleDir
    const invTable = (activeOverride ? actor.invPoseBind2d[activeOverride]?.[wbDir] : undefined) ??
      actor.invBind2d[wbDir] ?? actor.invBind2d[primaryAngleDir] ?? actor.invBind2d.south
    if (!invTable) continue
    mulAffine2d(liveBoneMats, wb * 6, invTable, wb * 6, WEIGHT_SCRATCH, 0)
    const m0 = WEIGHT_SCRATCH[0] ?? 0, m1 = WEIGHT_SCRATCH[1] ?? 0, m2 = WEIGHT_SCRATCH[2] ?? 0
    const m3 = WEIGHT_SCRATCH[3] ?? 0, m4 = WEIGHT_SCRATCH[4] ?? 0, m5 = WEIGHT_SCRATCH[5] ?? 0
    px += (m0 * bx + m2 * by + m4) * w
    py += (m1 * bx + m3 * by + m5) * w
    wSum += w
  }
  return wSum > 1e-6 ? { x: px / wSum, y: py / wSum } : { x: bx, y: by }
}

function pushDeformableSlot(
  batch: Rig2dDrawBatch, entry: Rig2dAngleEntry, texIdx: number, z: number,
  primaryAngleDir: string, activeOverride: Rig2dPoseOverrideKey | null,
  dirs: readonly string[], liveBoneMats: Float32Array, liveBoneDirs: Uint8Array, actor: Rig2dLoadedActorBundle,
): void {
  const { verts, tris, weights } = entry
  if (!verts || !tris || !weights) return
  const baseV = batch.getVertCount()
  for (let vi = 0; vi < verts.length; vi += 1) {
    const vert = verts[vi], wList = weights[vi]
    if (!vert || !wList) continue
    const pos = resolveWeightedVertex2d(vert[0], vert[1], wList, primaryAngleDir, activeOverride, dirs, liveBoneMats, liveBoneDirs, actor)
    batch.pushVertex(pos.x, pos.y, z, vert[2], vert[3], texIdx)
  }
  for (let ti = 0; ti + 2 < tris.length; ti += 3) {
    batch.pushTri(baseV + (tris[ti] ?? 0), baseV + (tris[ti + 1] ?? 0), baseV + (tris[ti + 2] ?? 0))
  }
}

function pushRigidSlot(
  batch: Rig2dDrawBatch, entry: Rig2dAngleEntry, invTable: Float32Array, invOffset: number,
  boneIdx: number, texIdx: number, z: number, liveBoneMats: Float32Array,
): void {
  mulAffine2d(liveBoneMats, boneIdx * 6, invTable, invOffset, DELTA_SCRATCH, 0)
  const [u0, v0, u1, v1] = entry.uv
  const [x0, y0, x1, y1] = entry.bindBounds
  const a = DELTA_SCRATCH[0] ?? 0, b = DELTA_SCRATCH[1] ?? 0, c = DELTA_SCRATCH[2] ?? 0
  const d = DELTA_SCRATCH[3] ?? 0, tx = DELTA_SCRATCH[4] ?? 0, ty = DELTA_SCRATCH[5] ?? 0
  const i0 = batch.pushVertex(a * x0 + c * y0 + tx, b * x0 + d * y0 + ty, z, u0, v0, texIdx)
  const i1 = batch.pushVertex(a * x1 + c * y0 + tx, b * x1 + d * y0 + ty, z, u1, v0, texIdx)
  const i2 = batch.pushVertex(a * x1 + c * y1 + tx, b * x1 + d * y1 + ty, z, u1, v1, texIdx)
  const i3 = batch.pushVertex(a * x0 + c * y1 + tx, b * x0 + d * y1 + ty, z, u0, v1, texIdx)
  batch.pushTri(i0, i1, i2); batch.pushTri(i0, i2, i3)
}

export function populateRig2dDrawBatch(params: {
  readonly batch: Rig2dDrawBatch
  readonly resolvedSlots: readonly Rig2dResolvedDrawSlot[]
  readonly dirs: readonly string[]
  readonly primaryDirIdx: number
  readonly poseFlags: number
  readonly liveBoneMats: Float32Array
  readonly liveBoneDirs: Uint8Array
  readonly actor: Rig2dLoadedActorBundle
  readonly outfit: Rig2dLoadedModularBundle | null
  readonly hair: Rig2dLoadedModularBundle | null
  readonly weaponR: Rig2dLoadedWeaponBundle | null
  readonly weaponL: Rig2dLoadedWeaponBundle | null
}): void {
  const { batch, resolvedSlots, dirs, primaryDirIdx, poseFlags, liveBoneMats, liveBoneDirs, actor } = params
  batch.reset()
  batch.setTextures(actor.texture, params.outfit?.texture ?? null, params.hair?.texture ?? null, params.weaponR?.texture ?? null, params.weaponL?.texture ?? null)
  const overrideKey = resolveOverrideKeyFromFlags(poseFlags)
  const fallbackDir = dirs[primaryDirIdx] ?? dirs[0] ?? 'south'
  ORDERED_SLOTS_SCRATCH.length = 0
  for (let i = 0; i < resolvedSlots.length; i += 1) {
    const entry = resolvedSlots[i]
    if (entry) ORDERED_SLOTS_SCRATCH.push(entry)
  }
  enforceRig2dUprightSlotOrder(ORDERED_SLOTS_SCRATCH, fallbackDir, poseFlags)

  for (let i = 0; i < ORDERED_SLOTS_SCRATCH.length; i += 1) {
    const slot = ORDERED_SLOTS_SCRATCH[i]
    if (!slot) continue
    const angleDir = dirs[liveBoneDirs[slot.bone] ?? primaryDirIdx] ?? fallbackDir
    const { entry, activeOverride } = resolveSlotAngleEntry(slot.part, angleDir, overrideKey)
    if (!entry) continue
    const z = i * 0.002
    if (slot.part.kind === 'mesh' && entry.verts && entry.tris && entry.weights) {
      pushDeformableSlot(batch, entry, slot.texIdx, z, angleDir, activeOverride, dirs, liveBoneMats, liveBoneDirs, actor)
      continue
    }
    const inv = resolveInvTableForBone(slot, angleDir, activeOverride, actor, params.weaponR, params.weaponL)
    if (inv.table) pushRigidSlot(batch, entry, inv.table, inv.offset, slot.bone, slot.texIdx, z, liveBoneMats)
  }
  batch.commit()
}

export function computeWeaponBladeAnchor2d(
  weapon: Rig2dLoadedWeaponBundle, angleDir: string, liveBoneMats: Float32Array, weaponBoneIdx = 19,
  outGuard: { x: number; y: number } = { x: 0, y: 0 }, outTip: { x: number; y: number } = { x: 0, y: 0 },
): boolean {
  const hasDirPair = Boolean(weapon.invBind2d[angleDir] && weapon.def.bladeSpanBind?.[angleDir])
  const resolvedDir = hasDirPair ? angleDir : (weapon.invBind2d.south && weapon.def.bladeSpanBind?.south ? 'south' : '')
  const inv = resolvedDir ? weapon.invBind2d[resolvedDir] : (weapon.invBind2d[angleDir] ?? weapon.invBind2d.south)
  const span = resolvedDir
    ? weapon.def.bladeSpanBind?.[resolvedDir]
    : (weapon.def.bladeSpanBind?.[angleDir] ?? weapon.def.bladeSpanBind?.south)
  if (!inv || !span) return false
  mulAffine2d(liveBoneMats, weaponBoneIdx * 6, inv, 0, DELTA_SCRATCH, 0)
  const [gx, gy, tx, ty] = span
  const a = DELTA_SCRATCH[0] ?? 0, b = DELTA_SCRATCH[1] ?? 0, c = DELTA_SCRATCH[2] ?? 0
  const d = DELTA_SCRATCH[3] ?? 0, tx2 = DELTA_SCRATCH[4] ?? 0, ty2 = DELTA_SCRATCH[5] ?? 0
  outGuard.x = a * gx + c * gy + tx2
  outGuard.y = b * gx + d * gy + ty2
  outTip.x = a * tx + c * ty + tx2
  outTip.y = b * tx + d * ty + ty2
  return true
}
