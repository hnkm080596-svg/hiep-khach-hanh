// Zod-validated Rig2D v4 index, lazy actor/modular/weapon/sheet descriptors, and binary .rig2d.bin loader.

import * as THREE from 'three'
import { z } from 'zod'
import { resolveWs3dAssetUrl } from './ws3dAssets'
import {
  HERO_RIG2D_CLIPS, invertAffine2d,
  RIG2D_BUST_CAM_CENTER_Y, RIG2D_BUST_RES_PX, RIG2D_BUST_SPAN_M,
  setAffine2d,
} from './ws3dRig2dMath'

export { HERO_RIG2D_CLIPS }

export const RIG2D_SCHEMA_VERSION = '4.0.0-colong-rig2d' as const
const RIG2D_BANK_MAGIC = 'R2D3' as const
export const RIG2D_POSE_FLAG_LOTUS = 1
export const RIG2D_POSE_FLAG_PRONE = 2
export const RIG2D_POSE_FLAG_INVERTED = 4

export function deriveRig2dAtlasPath(partPath: string, isBust = false): string {
  return partPath.replace(/^parts\//, 'atlases/').replace(/\.rig2d\.json$/, isBust ? '_bust.png' : '.png')
}

export type Rig2dPoseOverrideKey = 'lotus' | 'prone' | 'inverted'

const bone2dTupleSchema = z.tuple([z.number(), z.number(), z.number(), z.number(), z.number()])
const angleEntrySchema = z.object({
  uv: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  bindBounds: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  verts: z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])).optional(),
  tris: z.array(z.number().int().nonnegative()).optional(),
  weights: z.array(z.array(z.tuple([z.number().int().nonnegative(), z.number()]))).optional(),
}).passthrough()

const partEntrySchema = z.object({
  bone: z.number().int().nonnegative(),
  kind: z.enum(['rigid', 'mesh']),
  angles: z.record(z.string(), angleEntrySchema),
  poseOverrides: z.object({
    lotus: z.record(z.string(), angleEntrySchema).optional(),
    prone: z.record(z.string(), angleEntrySchema).optional(),
    inverted: z.record(z.string(), angleEntrySchema).optional(),
  }).optional(),
}).passthrough()

const atlasMetaSchema = z.object({
  image: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  bytes: z.number().nonnegative().optional(),
}).passthrough()

type Vec3MmTuple = [number, number, number]
type SheetFrame3dTuple = [Vec3MmTuple, Vec3MmTuple, Vec3MmTuple, Vec3MmTuple]
type SheetFrameDirTuple = [number, number, number, number, number, number, number, number, number]
type SheetOverlayDirTuple = [number, number, number, number, number, number, number, number, number, number]

function isVec3MmTuple(val: unknown): val is Vec3MmTuple {
  return Array.isArray(val) && val.length === 3 && Number.isFinite(val[0]) && Number.isFinite(val[1]) && Number.isFinite(val[2])
}

function isValidFrames3dArray(val: unknown): val is SheetFrame3dTuple[] {
  if (!Array.isArray(val) || val.length < 1) return false
  for (let i = 0; i < val.length; i += 1) {
    const f = val[i]
    if (!Array.isArray(f) || f.length !== 4 || !isVec3MmTuple(f[0]) || !isVec3MmTuple(f[1]) || !isVec3MmTuple(f[2]) || !isVec3MmTuple(f[3])) {
      return false
    }
  }
  return true
}

function isValidDirEntryTuple(val: unknown, len: 9 | 10): boolean {
  if (!Array.isArray(val) || val.length !== len) return false
  if (!Number.isInteger(val[0]) || (val[0] as number) < 0) return false
  for (let j = 1; j < 9; j += 1) {
    const n = val[j]
    if (typeof n !== 'number' || !Number.isFinite(n)) return false
    if ((j === 5 || j === 6) && n < 0) return false
  }
  return len === 9 || (val[9] === 0 || val[9] === 1)
}

function isValidFramesDirArray(val: unknown): val is SheetFrameDirTuple[] {
  if (!Array.isArray(val) || val.length < 1) return false
  for (let i = 0; i < val.length; i += 1) {
    if (!isValidDirEntryTuple(val[i], 9)) return false
  }
  return true
}

function isValidOverlayRecord(val: unknown): val is Record<string, SheetOverlayDirTuple> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false
  for (const entry of Object.values(val as Record<string, unknown>)) {
    if (!isValidDirEntryTuple(entry, 10)) return false
  }
  return true
}

const sheetClipMetaSchema = z.object({
  fps: z.number().positive(),
  loop: z.boolean(),
  durationMs: z.number().nonnegative(),
  frameCount: z.number().int().positive(),
  firstFrameIdx: z.number().int().nonnegative(),
}).passthrough()

const manifestActorEntrySchema = z.object({
  kind: z.literal('actor').optional().default('actor'),
  part: z.string().min(1), atlas: z.string().min(1).optional(), bank: z.string().min(1),
  heightM: z.number().positive(), camCenterY: z.number().optional(), spanM: z.number().optional(),
  resPx: z.number().int().positive().optional(),
}).passthrough()

const manifestSheetEntrySchema = z.object({
  kind: z.literal('sheet'),
  sheet: z.string().min(1),
  heightM: z.number().positive(), camCenterY: z.number().optional(), spanM: z.number().optional(),
  resPx: z.number().int().positive().optional(),
}).passthrough()

export const rig2dManifestSchema = z.object({
  schemaVersion: z.literal(RIG2D_SCHEMA_VERSION), spanM: z.number().positive(), resPx: z.number().int().positive(),
  bustResPx: z.number().int().positive().optional().default(RIG2D_BUST_RES_PX),
  bustSpanM: z.number().positive().optional().default(RIG2D_BUST_SPAN_M),
  bustCamCenterY: z.number().optional().default(RIG2D_BUST_CAM_CENTER_Y),
  camCenterY: z.number(), camElevDeg: z.number(),
  steppedFps: z.number().positive().default(10), dirs: z.array(z.string().min(1)).min(1),
  bones: z.array(z.string().min(1)).min(1), boneParents: z.array(z.number().int()), slots: z.array(z.string().min(1)).min(1),
  clipSets: z.record(z.string(), z.array(z.string())),
  banks: z.record(z.string(), z.object({ file: z.string().min(1), bytes: z.number().nonnegative(), frameCount: z.number().int().nonnegative(), clipCount: z.number().int().nonnegative(), clipSet: z.string().min(1) }).passthrough()),
  actors: z.record(z.string(), z.union([manifestSheetEntrySchema, manifestActorEntrySchema])),
  modular: z.record(z.string(), z.object({ part: z.string().min(1), atlas: z.string().min(1).optional(), slot: z.enum(['hair', 'outfit']), gender: z.enum(['male', 'female']) }).passthrough()),
  weapons: z.record(z.string(), z.object({ part: z.string().min(1), atlas: z.string().min(1).optional() }).passthrough()),
  busts: z.record(z.string(), z.object({ part: z.string().min(1), atlas: z.string().min(1).optional(), kind: z.enum(['actor', 'hair', 'outfit']), resPx: z.number().int().positive() }).passthrough()),
}).passthrough()

export const rig2dActorPartSchema = z.object({
  schemaVersion: z.literal(RIG2D_SCHEMA_VERSION), id: z.string().min(1), kind: z.literal('actor'),
  bank: z.string().min(1), heightM: z.number().positive(), camCenterY: z.number().optional(), spanM: z.number().optional(),
  bustSpanM: z.number().positive().optional(), bustCamCenterY: z.number().optional(),
  resPx: z.number().int().positive(), dirs: z.array(z.string().min(1)).optional(), atlas: atlasMetaSchema,
  bindBones2d: z.record(z.string(), z.array(bone2dTupleSchema)),
  poseBindBones2d: z.object({ lotus: z.record(z.string(), z.array(bone2dTupleSchema)).optional(), prone: z.record(z.string(), z.array(bone2dTupleSchema)).optional(), inverted: z.record(z.string(), z.array(bone2dTupleSchema)).optional() }).optional(),
  parts: z.record(z.string(), partEntrySchema),
}).passthrough()

const mountSpeciesOverlayEntrySchema = z.object({
  overlayByFrameDir: z.custom<Record<string, SheetOverlayDirTuple>>(isValidOverlayRecord),
  riderOffsetByFrameDir: z.record(z.string(), z.tuple([z.number(), z.number()])).optional(),
}).passthrough()

export const rig2dSheetPartSchema = z.object({
  schemaVersion: z.literal(RIG2D_SCHEMA_VERSION), id: z.string().min(1), kind: z.literal('sheet'),
  heightM: z.number().positive(), resPx: z.number().int().positive(), spanM: z.number().positive(),
  camCenterY: z.number(), camElevDeg: z.number(), dirs: z.array(z.string().min(1)).min(1),
  bodyCenterY: z.number().positive().optional(),
  pages: z.array(atlasMetaSchema).min(1),
  clips: z.record(z.string(), sheetClipMetaSchema),
  frames3d: z.custom<SheetFrame3dTuple[]>(isValidFrames3dArray),
  framesDir: z.custom<SheetFrameDirTuple[]>(isValidFramesDirArray),
  overlayByFrameDir: z.custom<Record<string, SheetOverlayDirTuple>>(isValidOverlayRecord).optional(),
  mountSpeciesOverlays: z.record(z.string(), mountSpeciesOverlayEntrySchema).optional(),
}).passthrough()

export const rig2dModularPartSchema = z.object({
  schemaVersion: z.literal(RIG2D_SCHEMA_VERSION), id: z.string().min(1), kind: z.enum(['hair', 'outfit']),
  gender: z.enum(['male', 'female']).optional(), targetActor: z.string().min(1), replacesSlots: z.array(z.string()),
  resPx: z.number().int().positive().optional(), dirs: z.array(z.string().min(1)).optional(), atlas: atlasMetaSchema,
  parts: z.record(z.string(), partEntrySchema),
}).passthrough()

export const rig2dWeaponPartSchema = z.object({
  schemaVersion: z.literal(RIG2D_SCHEMA_VERSION), id: z.string().min(1), kind: z.literal('weapon'), atlas: atlasMetaSchema,
  bindBones2d: z.record(z.string(), z.union([bone2dTupleSchema, z.array(bone2dTupleSchema)])),
  bladeSpanBind: z.record(z.string(), z.tuple([z.number(), z.number(), z.number(), z.number()])).optional(),
  parts: z.record(z.string(), partEntrySchema),
}).passthrough()

export type Rig2dBoneTuple = z.infer<typeof bone2dTupleSchema>
export type Rig2dAngleEntry = z.infer<typeof angleEntrySchema>
export type Rig2dPartEntry = z.infer<typeof partEntrySchema>
export type Rig2dManifest = z.infer<typeof rig2dManifestSchema>
export type Rig2dActorPart = z.infer<typeof rig2dActorPartSchema>
export type Rig2dSheetPart = z.infer<typeof rig2dSheetPartSchema>
export type Rig2dModularPart = z.infer<typeof rig2dModularPartSchema>
export type Rig2dWeaponPart = z.infer<typeof rig2dWeaponPartSchema>
export type Rig2dSheetClipMeta = z.infer<typeof sheetClipMetaSchema>

export interface Rig2dBankClipMeta {
  readonly id: string; readonly loop: boolean; readonly frameCount: number; readonly durationMs: number; readonly firstFrameIdx: number
}
export interface Rig2dBankData {
  readonly version: number; readonly dirCount: number; readonly boneCount: number; readonly slotCount: number
  readonly fps: number; readonly clipCount: number; readonly totalFrames: number
  readonly frameTableOffset: number; readonly fdTableOffset: number
  readonly clips: ReadonlyMap<string, Rig2dBankClipMeta>; readonly clipIds: readonly string[]; readonly view: DataView
}
export interface Rig2dLoadedActorBundle {
  readonly manifest: Rig2dManifest; readonly def: Rig2dActorPart; readonly bank: Rig2dBankData; readonly texture: THREE.Texture
  readonly invBind2d: Readonly<Record<string, Float32Array>>
  readonly invPoseBind2d: Partial<Record<Rig2dPoseOverrideKey, Readonly<Record<string, Float32Array>>>>
}
export interface Rig2dLoadedSheetBundle {
  readonly manifest: Rig2dManifest
  readonly def: Rig2dSheetPart
  readonly textures: readonly THREE.Texture[]
  readonly clips: ReadonlyMap<string, Rig2dSheetClipMeta>
}
export interface Rig2dLoadedModularBundle { readonly def: Rig2dModularPart; readonly texture: THREE.Texture }
export interface Rig2dLoadedWeaponBundle {
  readonly def: Rig2dWeaponPart; readonly texture: THREE.Texture; readonly invBind2d: Readonly<Record<string, Float32Array>>
}
export interface Ws3dRig2dAssetStoreOptions {
  readonly baseUrl?: string; readonly assetRev?: string; readonly resolveUrlFn?: (relPath: string) => string
  readonly fetchJsonFn?: (url: string) => Promise<unknown>
  readonly fetchBufferFn?: (url: string) => Promise<ArrayBuffer | null>
  readonly loadImageFn?: (url: string) => Promise<CanvasImageSource>
  readonly onAssetLoaded?: () => void
  readonly onTextureDecoded?: (tex: THREE.Texture) => void
}

export function parseRig2dManifest(raw: unknown): Rig2dManifest | null {
  const res = rig2dManifestSchema.safeParse(raw); return res.success ? res.data : null
}
export function parseRig2dActorPart(raw: unknown): Rig2dActorPart | null {
  const res = rig2dActorPartSchema.safeParse(raw); return res.success ? res.data : null
}
export function parseRig2dSheetPart(raw: unknown): Rig2dSheetPart | null {
  const res = rig2dSheetPartSchema.safeParse(raw); return res.success ? res.data : null
}
export function parseRig2dModularPart(raw: unknown): Rig2dModularPart | null {
  const res = rig2dModularPartSchema.safeParse(raw); return res.success ? res.data : null
}
export function parseRig2dWeaponPart(raw: unknown): Rig2dWeaponPart | null {
  const res = rig2dWeaponPartSchema.safeParse(raw); return res.success ? res.data : null
}

export function parseRig2dBankBinary(buffer: ArrayBuffer): Rig2dBankData | null {
  if (buffer.byteLength < 24) return null
  const view = new DataView(buffer)
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3))
  const version = view.getUint16(4, true), dirCount = view.getUint8(6), boneCount = view.getUint8(7), slotCount = view.getUint8(8)
  const fps = view.getUint8(9), clipCount = view.getUint16(10, true), totalFrames = view.getUint32(12, true)
  const frameTableOffset = view.getUint32(16, true), fdTableOffset = view.getUint32(20, true)
  if (magic !== RIG2D_BANK_MAGIC || version !== 3 || dirCount < 1 || boneCount < 1 || slotCount < 1) return null
  if (frameTableOffset + totalFrames * 26 > buffer.byteLength || fdTableOffset + totalFrames * dirCount * (boneCount * 8 + slotCount) > buffer.byteLength) return null

  let off = 24
  const clips = new Map<string, Rig2dBankClipMeta>()
  const clipIds: string[] = []
  for (let i = 0; i < clipCount; i += 1) {
    if (off + 1 > buffer.byteLength) return null
    const idLen = view.getUint8(off); off += 1
    if (off + idLen + 12 > buffer.byteLength) return null
    let clipId = ''
    for (let c = 0; c < idLen; c += 1) clipId += String.fromCharCode(view.getUint8(off + c))
    off += idLen
    const flags = view.getUint8(off), frameCount = view.getUint16(off + 2, true), durationMs = view.getUint32(off + 4, true), firstFrameIdx = view.getUint32(off + 8, true)
    off += 12
    clips.set(clipId, { id: clipId, loop: (flags & 1) !== 0, frameCount, durationMs, firstFrameIdx })
    clipIds.push(clipId)
  }
  return { version, dirCount, boneCount, slotCount, fps: Math.max(1, fps), clipCount, totalFrames, frameTableOffset, fdTableOffset, clips, clipIds, view }
}

export function readRig2dFrame3d(bank: Rig2dBankData, absFrameIdx: number, outMmScaled: Float32Array): number {
  const clamped = Math.max(0, Math.min(bank.totalFrames - 1, absFrameIdx))
  const off = bank.frameTableOffset + clamped * 26
  for (let i = 0; i < 12; i += 1) outMmScaled[i] = bank.view.getInt16(off + i * 2, true) * 0.001
  return bank.view.getUint8(off + 24)
}

export function readRig2dFrameDir(
  bank: Rig2dBankData, absFrameIdx: number, dirIdx: number, outBoneMats: Float32Array, outBoneDirs: Uint8Array, outSlotOrder: Uint8Array,
): void {
  const clampedFrame = Math.max(0, Math.min(bank.totalFrames - 1, absFrameIdx))
  const clampedDir = Math.max(0, Math.min(bank.dirCount - 1, dirIdx))
  const base = bank.fdTableOffset + (clampedFrame * bank.dirCount + clampedDir) * (bank.boneCount * 8 + bank.slotCount)
  const v = bank.view
  for (let b = 0; b < bank.boneCount; b += 1) {
    const bOff = base + b * 8
    setAffine2d(outBoneMats, b * 6, v.getInt16(bOff, true) * 0.0001, v.getInt16(bOff + 2, true) * 0.0001, v.getInt16(bOff + 4, true) * (Math.PI / 32767), v.getUint8(bOff + 6) * 0.01, 1)
    const bucket = v.getUint8(bOff + 7)
    outBoneDirs[b] = bucket < bank.dirCount ? bucket : clampedDir
  }
  const slotOff = base + bank.boneCount * 8
  for (let s = 0; s < bank.slotCount; s += 1) outSlotOrder[s] = v.getUint8(slotOff + s)
}

function shortestArcDeltaRad(a: number, b: number): number {
  let d = b - a
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}

export function readRig2dFrameDirBlended(
  bank: Rig2dBankData,
  frameA: number,
  frameB: number,
  dirIdx: number,
  alpha: number,
  outBoneMats: Float32Array,
  outBoneDirs: Uint8Array,
  outSlotOrder: Uint8Array,
): void {
  const t = Math.max(0, Math.min(1, alpha))
  if (t <= 1e-4) {
    readRig2dFrameDir(bank, frameA, dirIdx, outBoneMats, outBoneDirs, outSlotOrder)
    return
  }
  if (t >= 1 - 1e-4) {
    readRig2dFrameDir(bank, frameB, dirIdx, outBoneMats, outBoneDirs, outSlotOrder)
    return
  }
  const cA = Math.max(0, Math.min(bank.totalFrames - 1, frameA))
  const cB = Math.max(0, Math.min(bank.totalFrames - 1, frameB))
  const cDir = Math.max(0, Math.min(bank.dirCount - 1, dirIdx))
  const stride = bank.boneCount * 8 + bank.slotCount
  const baseA = bank.fdTableOffset + (cA * bank.dirCount + cDir) * stride
  const baseB = bank.fdTableOffset + (cB * bank.dirCount + cDir) * stride
  const v = bank.view
  const useBDiscrete = t >= 0.5
  for (let b = 0; b < bank.boneCount; b += 1) {
    const offA = baseA + b * 8
    const offB = baseB + b * 8
    const x = v.getInt16(offA, true) * 0.0001 * (1 - t) + v.getInt16(offB, true) * 0.0001 * t
    const y = v.getInt16(offA + 2, true) * 0.0001 * (1 - t) + v.getInt16(offB + 2, true) * 0.0001 * t
    const rotA = v.getInt16(offA + 4, true) * (Math.PI / 32767)
    const rotB = v.getInt16(offB + 4, true) * (Math.PI / 32767)
    const rot = rotA + shortestArcDeltaRad(rotA, rotB) * t
    const sx = (v.getUint8(offA + 6) * (1 - t) + v.getUint8(offB + 6) * t) * 0.01
    setAffine2d(outBoneMats, b * 6, x, y, rot, sx, 1)
    const bucket = v.getUint8((useBDiscrete ? offB : offA) + 7)
    outBoneDirs[b] = bucket < bank.dirCount ? bucket : cDir
  }
  const slotOff = (useBDiscrete ? baseB : baseA) + bank.boneCount * 8
  for (let s = 0; s < bank.slotCount; s += 1) outSlotOrder[s] = v.getUint8(slotOff + s)
}

function invertBindPoseTable(bindBones2d: Readonly<Record<string, readonly Rig2dBoneTuple[]>>): Record<string, Float32Array> {
  const out: Record<string, Float32Array> = {}, scratch = new Float32Array(6)
  for (const [dir, bones] of Object.entries(bindBones2d)) {
    const table = new Float32Array(bones.length * 6)
    for (let i = 0; i < bones.length; i += 1) {
      const tuple = bones[i]
      if (!tuple) continue
      setAffine2d(scratch, 0, tuple[0], tuple[1], tuple[2], tuple[3], tuple[4])
      invertAffine2d(scratch, 0, table, i * 6)
    }
    out[dir] = table
  }
  return out
}

function invertWeaponBindTable(bindBones2d: Readonly<Record<string, Rig2dBoneTuple | readonly Rig2dBoneTuple[]>>): Record<string, Float32Array> {
  const out: Record<string, Float32Array> = {}, scratch = new Float32Array(6)
  for (const [dir, raw] of Object.entries(bindBones2d)) {
    const first = raw[0]
    const tuple = typeof first === 'number' ? (raw as Rig2dBoneTuple) : (first as Rig2dBoneTuple | undefined)
    const mat = new Float32Array(6)
    if (tuple) { setAffine2d(scratch, 0, tuple[0], tuple[1], tuple[2], tuple[3], tuple[4]); invertAffine2d(scratch, 0, mat, 0) }
    else { mat[0] = 1; mat[3] = 1 }
    out[dir] = mat
  }
  return out
}

function createNearestAtlasTexture(img: CanvasImageSource | null): THREE.Texture {
  const tex = img ? new THREE.Texture(img) : new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat)
  tex.minFilter = THREE.NearestFilter; tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false
  tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.ClampToEdgeWrapping
  tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true
  return tex
}

async function defaultFetchJson(url: string): Promise<unknown> {
  if (typeof globalThis.fetch !== 'function') return null
  try { const res = await globalThis.fetch(url); return res.ok ? await res.json() : null } catch { return null }
}
async function defaultFetchBuffer(url: string): Promise<ArrayBuffer | null> {
  if (typeof globalThis.fetch !== 'function') return null
  try { const res = await globalThis.fetch(url); return res.ok ? await res.arrayBuffer() : null } catch { return null }
}
function defaultLoadImage(url: string): Promise<CanvasImageSource> {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined') { reject(new Error('Image unavailable')); return }
    const img = new Image(); img.crossOrigin = 'anonymous'; img.decoding = 'async'
    img.onload = () => {
      if (typeof img.decode === 'function') { void img.decode().then(() => resolve(img), () => resolve(img)) }
      else resolve(img)
    }
    img.onerror = () => reject(new Error(`Failed to load ${url}`)); img.src = url
  })
}

class LazyStoreMap<T> {
  public readonly cache = new Map<string, T>()
  private readonly inflight = new Map<string, Promise<T | null>>()
  public getSync(key: string): T | null { return this.cache.get(key) ?? null }
  public load(key: string, isDisposed: () => boolean, fn: () => Promise<T | null>): Promise<T | null> {
    if (isDisposed()) return Promise.resolve(null)
    const hit = this.cache.get(key)
    if (hit !== undefined) return Promise.resolve(hit)
    const pending = this.inflight.get(key)
    if (pending) return pending
    const p = fn().then((val) => {
      if (val !== null && !isDisposed()) this.cache.set(key, val)
      return val
    }).finally(() => { this.inflight.delete(key) })
    this.inflight.set(key, p)
    return p
  }
  public clear(): void { this.cache.clear(); this.inflight.clear() }
}

const RIG2D_DEFAULT_TEX_BUDGET_BYTES = 128 * 1024 * 1024

function estimateTextureBytes(tex: THREE.Texture): number {
  const img = tex.image as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number } | undefined
  const w = img?.naturalWidth ?? img?.width ?? 0
  const h = img?.naturalHeight ?? img?.height ?? 0
  return w > 1 && h > 1 ? w * h * 4 : 0
}
export class Ws3dRig2dAssetStore {
  private manifestCache: Rig2dManifest | null = null
  private manifestPromise: Promise<Rig2dManifest | null> | null = null
  private readonly actors = new LazyStoreMap<Rig2dLoadedActorBundle>()
  private readonly sheets = new LazyStoreMap<Rig2dLoadedSheetBundle>()
  private readonly modular = new LazyStoreMap<Rig2dLoadedModularBundle>()
  private readonly weapons = new LazyStoreMap<Rig2dLoadedWeaponBundle>()
  private readonly bustActors = new LazyStoreMap<Rig2dLoadedActorBundle>()
  private readonly bustModular = new LazyStoreMap<Rig2dLoadedModularBundle>()
  private readonly banks = new LazyStoreMap<Rig2dBankData>()
  private readonly textures = new Map<string, THREE.Texture>()
  private readonly inflightTextures = new Map<string, Promise<THREE.Texture | null>>()
  private readonly texBytes = new Map<string, number>()
  private totalTexBytes = 0
  private disposed = false

  constructor(private readonly options: Ws3dRig2dAssetStoreOptions = {}) {}

  public resolveUrl(relPath: string): string {
    return this.options.resolveUrlFn
      ? this.options.resolveUrlFn(relPath)
      : resolveWs3dAssetUrl(relPath, this.options.baseUrl, this.options.assetRev)
  }
  public getManifestSync(): Rig2dManifest | null { return this.manifestCache }
  public getActorSync(id: string): Rig2dLoadedActorBundle | null { return this.actors.getSync(id) }
  private touchSheetLru(id: string, bundle: Rig2dLoadedSheetBundle | null): void {
    if (!bundle) return
    this.sheets.cache.delete(id)
    this.sheets.cache.set(id, bundle)
  }

  public getSheetSync(id: string): Rig2dLoadedSheetBundle | null {
    const b = this.sheets.getSync(id)
    this.touchSheetLru(id, b)
    return b
  }

  public getTextureVramBytes(): number { return this.totalTexBytes }

  private collectPinnedTextures(keepIds: ReadonlySet<string>): Set<THREE.Texture> {
    const pinned = new Set<THREE.Texture>()
    for (const a of this.actors.cache.values()) pinned.add(a.texture)
    for (const m of this.modular.cache.values()) pinned.add(m.texture)
    for (const w of this.weapons.cache.values()) pinned.add(w.texture)
    for (const ba of this.bustActors.cache.values()) pinned.add(ba.texture)
    for (const bm of this.bustModular.cache.values()) pinned.add(bm.texture)
    for (const [id, sb] of this.sheets.cache.entries()) {
      if (keepIds.has(id)) for (const t of sb.textures) pinned.add(t)
    }
    return pinned
  }

  private evictTextureEntry(tex: THREE.Texture, pinned: ReadonlySet<THREE.Texture>): number {
    if (pinned.has(tex)) return 0
    let freed = 0
    for (const [key, cachedTex] of this.textures.entries()) {
      if (cachedTex !== tex) continue
      const bytes = this.texBytes.get(key) ?? 0
      this.totalTexBytes = Math.max(0, this.totalTexBytes - bytes)
      this.textures.delete(key); this.texBytes.delete(key); tex.dispose()
      freed += bytes
    }
    return freed
  }

  public evictUnusedSheets(keepIds: ReadonlySet<string>, maxBudgetBytes = RIG2D_DEFAULT_TEX_BUDGET_BYTES): number {
    if (this.disposed || this.totalTexBytes <= maxBudgetBytes) return 0
    const pinnedTextures = this.collectPinnedTextures(keepIds)
    let freed = 0
    for (const [id, sb] of [...this.sheets.cache.entries()]) {
      if (this.totalTexBytes <= maxBudgetBytes) break
      if (keepIds.has(id)) continue
      this.sheets.cache.delete(id)
      for (const tex of sb.textures) freed += this.evictTextureEntry(tex, pinnedTextures)
    }
    return freed
  }
  public getActorKindSync(id: string): 'actor' | 'sheet' | null {
    const meta = this.manifestCache?.actors[id]
    if (!meta) return null
    return meta.kind === 'sheet' ? 'sheet' : 'actor'
  }
  public getModularSync(id: string): Rig2dLoadedModularBundle | null { return this.modular.getSync(id) }
  public getWeaponSync(id: string): Rig2dLoadedWeaponBundle | null { return this.weapons.getSync(id) }
  public getBustActorSync(id: string): Rig2dLoadedActorBundle | null { return this.bustActors.getSync(id) }
  public getBustModularSync(id: string): Rig2dLoadedModularBundle | null {
    return this.bustModular.getSync(id) ?? this.modular.getSync(id)
  }
  public getBankSync(id: string): Rig2dBankData | null { return this.banks.getSync(id) }
  public getLoadedBundleIds(): readonly string[] { return [...this.actors.cache.keys(), ...this.sheets.cache.keys()] }

  private fetchJson(url: string): Promise<unknown> { return (this.options.fetchJsonFn ?? defaultFetchJson)(url) }
  private tryLoadTex(relPath: string): Promise<THREE.Texture | null> {
    if (this.disposed) return Promise.resolve(null)
    const existing = this.textures.get(relPath)
    if (existing) {
      if (existing.minFilter !== THREE.NearestFilter || existing.magFilter !== THREE.NearestFilter) {
        existing.minFilter = THREE.NearestFilter
        existing.magFilter = THREE.NearestFilter
        existing.generateMipmaps = false
        existing.needsUpdate = true
      }
      return Promise.resolve(existing)
    }
    const pending = this.inflightTextures.get(relPath)
    if (pending) return pending
    const loadPromise = (async (): Promise<THREE.Texture | null> => {
      let tex: THREE.Texture
      try { tex = createNearestAtlasTexture(await (this.options.loadImageFn ?? defaultLoadImage)(this.resolveUrl(relPath))) }
      catch { return null }
      if (!this.disposed) {
        this.textures.set(relPath, tex)
        const bytes = estimateTextureBytes(tex)
        this.texBytes.set(relPath, bytes)
        this.totalTexBytes += bytes
        this.options.onTextureDecoded?.(tex)
        return tex
      }
      tex.dispose()
      return null
    })().finally(() => { this.inflightTextures.delete(relPath) })
    this.inflightTextures.set(relPath, loadPromise)
    return loadPromise
  }

  private async loadTex(relPath: string): Promise<THREE.Texture> {
    return (await this.tryLoadTex(relPath)) ?? createNearestAtlasTexture(null)
  }

  public loadManifest(): Promise<Rig2dManifest | null> {
    if (this.disposed) return Promise.resolve(null)
    if (this.manifestCache) return Promise.resolve(this.manifestCache)
    if (this.manifestPromise) return this.manifestPromise
    this.manifestPromise = this.fetchJson(this.resolveUrl('assets/ws3d/rig2d/manifest.json')).then((raw) => {
      const parsed = parseRig2dManifest(raw)
      if (parsed && !this.disposed) { this.manifestCache = parsed; this.options.onAssetLoaded?.() }
      return parsed
    }).finally(() => { this.manifestPromise = null })
    return this.manifestPromise
  }

  public loadBank(bankId: string): Promise<Rig2dBankData | null> {
    return this.banks.load(bankId, () => this.disposed, async () => {
      const manifest = await this.loadManifest()
      const meta = manifest?.banks[bankId]
      if (!meta || this.disposed) return null
      const buf = await (this.options.fetchBufferFn ?? defaultFetchBuffer)(this.resolveUrl(`assets/ws3d/rig2d/${meta.file}`))
      const parsed = buf && !this.disposed ? parseRig2dBankBinary(buf) : null
      if (parsed) this.options.onAssetLoaded?.()
      return parsed
    })
  }

  private async buildActorBundle(manifest: Rig2dManifest, partPath: string, atlasPath: string, bankOverride?: string): Promise<Rig2dLoadedActorBundle | null> {
    const [rawPart, texture] = await Promise.all([
      this.fetchJson(this.resolveUrl(`assets/ws3d/rig2d/${partPath}`)),
      this.tryLoadTex(`assets/ws3d/rig2d/${atlasPath}`),
    ])
    const def = parseRig2dActorPart(rawPart)
    const bank = def && texture && !this.disposed ? await this.loadBank(bankOverride ?? def.bank) : null
    if (!def || !bank || !texture || this.disposed) return null
    const invPoseBind2d: Partial<Record<Rig2dPoseOverrideKey, Record<string, Float32Array>>> = {}
    if (def.poseBindBones2d?.lotus) invPoseBind2d.lotus = invertBindPoseTable(def.poseBindBones2d.lotus)
    if (def.poseBindBones2d?.prone) invPoseBind2d.prone = invertBindPoseTable(def.poseBindBones2d.prone)
    if (def.poseBindBones2d?.inverted) invPoseBind2d.inverted = invertBindPoseTable(def.poseBindBones2d.inverted)
    this.options.onAssetLoaded?.()
    return { manifest, def, bank, texture, invBind2d: invertBindPoseTable(def.bindBones2d), invPoseBind2d }
  }

  public loadActor(actorId: string): Promise<Rig2dLoadedActorBundle | null> {
    return this.actors.load(actorId, () => this.disposed, async () => {
      const m = await this.loadManifest(), meta = m?.actors[actorId]
      if (!m || !meta || meta.kind === 'sheet') return null
      return this.buildActorBundle(m, meta.part, meta.atlas ?? deriveRig2dAtlasPath(meta.part, false), meta.bank)
    })
  }

  public loadSheet(sheetId: string): Promise<Rig2dLoadedSheetBundle | null> {
    return this.sheets.load(sheetId, () => this.disposed, async () => {
      const m = await this.loadManifest(), meta = m?.actors[sheetId]
      if (!m || !meta || meta.kind !== 'sheet' || this.disposed) return null
      const rawPart = await this.fetchJson(this.resolveUrl(`assets/ws3d/rig2d/${meta.sheet}`))
      const def = parseRig2dSheetPart(rawPart)
      if (!def || this.disposed) return null
      const textures = await Promise.all(def.pages.map((p) => this.tryLoadTex(`assets/ws3d/rig2d/${p.image}`)))
      if (this.disposed || textures.some((t) => t === null)) return null
      const readyTextures = textures.filter((t): t is THREE.Texture => t !== null)
      const clips = new Map<string, Rig2dSheetClipMeta>(Object.entries(def.clips))
      this.options.onAssetLoaded?.()
      return { manifest: m, def, textures: readyTextures, clips }
    })
  }

  public async loadActorOrSheet(id: string): Promise<'actor' | 'sheet' | null> {
    const m = await this.loadManifest()
    const meta = m?.actors[id]
    if (!meta || this.disposed) return null
    if (meta.kind === 'sheet') return (await this.loadSheet(id)) ? 'sheet' : null
    return (await this.loadActor(id)) ? 'actor' : null
  }

  public loadModular(partId: string): Promise<Rig2dLoadedModularBundle | null> {
    return this.modular.load(partId, () => this.disposed, async () => {
      const meta = (await this.loadManifest())?.modular[partId]
      if (!meta || this.disposed) return null
      const atlasPath = meta.atlas ?? deriveRig2dAtlasPath(meta.part, false)
      const [rawPart, texture] = await Promise.all([this.fetchJson(this.resolveUrl(`assets/ws3d/rig2d/${meta.part}`)), this.tryLoadTex(`assets/ws3d/rig2d/${atlasPath}`)])
      const def = parseRig2dModularPart(rawPart)
      if (!def || !texture || this.disposed) return null
      this.options.onAssetLoaded?.()
      return { def, texture }
    })
  }

  public loadWeapon(weaponId: string): Promise<Rig2dLoadedWeaponBundle | null> {
    return this.weapons.load(weaponId, () => this.disposed, async () => {
      const meta = (await this.loadManifest())?.weapons[weaponId]
      if (!meta || this.disposed) return null
      const atlasPath = meta.atlas ?? deriveRig2dAtlasPath(meta.part, false)
      const [rawPart, texture] = await Promise.all([this.fetchJson(this.resolveUrl(`assets/ws3d/rig2d/${meta.part}`)), this.tryLoadTex(`assets/ws3d/rig2d/${atlasPath}`)])
      const def = parseRig2dWeaponPart(rawPart)
      if (!def || !texture || this.disposed) return null
      this.options.onAssetLoaded?.()
      return { def, texture, invBind2d: invertWeaponBindTable(def.bindBones2d) }
    })
  }

  public loadBustActor(id: string): Promise<Rig2dLoadedActorBundle | null> {
    return this.bustActors.load(id, () => this.disposed, async () => {
      const m = await this.loadManifest(), meta = m?.busts[id]
      return m && meta && meta.kind === 'actor' ? this.buildActorBundle(m, meta.part, meta.atlas ?? deriveRig2dAtlasPath(meta.part, true)) : null
    })
  }

  public loadBustModular(id: string): Promise<Rig2dLoadedModularBundle | null> {
    return this.bustModular.load(id, () => this.disposed, async () => {
      const manifest = await this.loadManifest()
      if (!manifest || this.disposed) return null
      const meta = manifest.busts[id]
      if (!meta) {
        return manifest.modular[id] ? this.loadModular(id) : null
      }
      if (meta.kind === 'actor' || this.disposed) return null
      const atlasPath = meta.atlas ?? deriveRig2dAtlasPath(meta.part, true)
      const [rawPart, texture] = await Promise.all([this.fetchJson(this.resolveUrl(`assets/ws3d/rig2d/${meta.part}`)), this.tryLoadTex(`assets/ws3d/rig2d/${atlasPath}`)])
      const def = parseRig2dModularPart(rawPart)
      if (!def || !texture || this.disposed) return null
      this.options.onAssetLoaded?.()
      return { def, texture }
    })
  }

  public disposeAll(): void {
    this.disposed = true
    for (const tex of this.textures.values()) tex.dispose()
    this.textures.clear(); this.inflightTextures.clear(); this.texBytes.clear(); this.totalTexBytes = 0
    this.actors.clear(); this.sheets.clear(); this.modular.clear(); this.weapons.clear()
    this.bustActors.clear(); this.bustModular.clear(); this.banks.clear()
    this.manifestCache = null; this.manifestPromise = null
  }
}
