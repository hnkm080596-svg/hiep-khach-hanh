// Unit tests for Gate 11 Rig2D v4 pipeline: schemas, R2D3 binary parser, Whole-Body sheets, 8-dir math, playback,
// HalfFloatType FBO + per-slot cache, lit billboards, Jade X-Ray, afterimages, spectral shroud, and Scene 01B 176px previews.
// @vitest-environment jsdom

import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import {
  ACTOR_CONTACT_SHADOW_Y,
  applyContactShadowMode,
  createActorBinding,
  createActorSharedAssets,
  disposeActorBinding,
  disposeActorSharedAssets,
  resolveContactShadowOpacity,
} from './ws3dActorUi'
import type { Ws3dDayNightState } from './ws3dDayNight'
import { Ws3dRig2dAfterimagePool } from './ws3dRig2dAfterimages'
import {
  HERO_RIG2D_CLIPS,
  parseRig2dBankBinary,
  parseRig2dManifest,
  parseRig2dSheetPart,
  readRig2dFrameDirBlended,
  RIG2D_POSE_FLAG_INVERTED,
  RIG2D_POSE_FLAG_LOTUS,
  RIG2D_POSE_FLAG_PRONE,
  RIG2D_SCHEMA_VERSION,
  Ws3dRig2dAssetStore,
} from './ws3dRig2dLoader'
import {
  computeRig2dSceneLighting,
  createNearestTarget,
  createRig2dLitQuadMaterial,
  createRig2dOutlineMaterial,
  createSkyTiltedCardGeo,
  RIG2D_BUST_CAM_CENTER_Y,
  RIG2D_BUST_RES_PX,
  RIG2D_BUST_SPAN_M,
  RIG2D_COMPASS_DIRECTIONS,
  RIG2D_RES_PX,
  RIG2D_SPAN_M,
  RIG2D_TEXEL_M,
  RIG2D_WORLD_ELEV_RAD,
  RIG2D_XRAY_OPACITY,
  RIG2D_XRAY_RENDER_ORDER,
  RIG2D_Y_COMP_SCALE,
  Rig2dDrawBatch,
  type Rig2dLitQuadMaterialHandle,
  selectRig2dSteppedFrameIndex,
  snapDir8,
  snapDir8Index,
  snapRig2dAnchorToTexelGrid,
} from './ws3dRig2dMath'
import { resolveMountTierCoatVisual } from './ws3dMountCoatVisuals'
import {
  computeNpcDeterministicPhaseSec,
  createRig2dPlaybackState,
  resolveRig2dClipName,
  stepRig2dPlayback,
} from './ws3dRig2dPlayback'
import { computePreviewBlitPlacement, resolvePreviewCropRect } from './ws3dCharacterPreviewPreload'
import { Ws3dRig2dPool } from './ws3dRig2dRenderer'
import { Ws3dRig2dSheetRenderer } from './ws3dRig2dSheetRenderer'
import {
  computeWeaponBladeAnchor2d,
  enforceRig2dUprightSlotOrder,
  resolveHeroRig2dLoadout,
  resolveRig2dSlotRenderList,
  type Rig2dResolvedDrawSlot,
} from './ws3dRig2dWardrobe'
import { createSpectralPhapTuongOverlay } from './ws3dSpectralPhapTuong'
import { VFX_SPIRIT_SWORD_REL_PATH, Ws3dVfxWeaponLoader } from './ws3dVfxWeaponLoader'

export function buildSyntheticR2d3Binary(
  clipDefs: ReadonlyArray<{ readonly id: string; readonly loop: boolean; readonly durationMs: number; readonly frames: number }>,
  options: { readonly pelvisMm?: readonly [number, number, number]; readonly tipMm?: readonly [number, number, number]; readonly poseFlags?: number } = {},
): ArrayBuffer {
  const dirCount = 8
  const boneCount = 21
  const slotCount = 22
  const fps = 10
  const totalFrames = clipDefs.reduce((s, c) => s + c.frames, 0)
  let tocSize = 0
  for (const c of clipDefs) tocSize += 13 + c.id.length
  const frameTableOffset = (24 + tocSize + 1) & ~1
  const fdTableOffset = frameTableOffset + totalFrames * 26
  const fdStride = boneCount * 8 + slotCount
  const totalBytes = fdTableOffset + totalFrames * dirCount * fdStride

  const buf = new ArrayBuffer(totalBytes)
  const view = new DataView(buf)
  const bytes = new Uint8Array(buf)
  bytes.set([0x52, 0x32, 0x44, 0x33], 0)
  view.setUint16(4, 3, true)
  view.setUint8(6, dirCount)
  view.setUint8(7, boneCount)
  view.setUint8(8, slotCount)
  view.setUint8(9, fps)
  view.setUint16(10, clipDefs.length, true)
  view.setUint32(12, totalFrames, true)
  view.setUint32(16, frameTableOffset, true)
  view.setUint32(20, fdTableOffset, true)

  let off = 24
  let firstFrameIdx = 0
  for (const c of clipDefs) {
    view.setUint8(off, c.id.length); off += 1
    for (let i = 0; i < c.id.length; i += 1) bytes[off + i] = c.id.charCodeAt(i)
    off += c.id.length
    view.setUint8(off, c.loop ? 1 : 0)
    view.setUint8(off + 1, 0)
    view.setUint16(off + 2, c.frames, true)
    view.setUint32(off + 4, c.durationMs, true)
    view.setUint32(off + 8, firstFrameIdx, true)
    off += 12
    firstFrameIdx += c.frames
  }

  const [px, py, pz] = options.pelvisMm ?? [150, 220, -80]
  const [tx, ty, tz] = options.tipMm ?? [400, 1400, 300]
  const poseFlags = options.poseFlags ?? 0
  for (let fi = 0; fi < totalFrames; fi += 1) {
    const fOff = frameTableOffset + fi * 26
    view.setInt16(fOff, px + fi * 20, true)
    view.setInt16(fOff + 2, py, true)
    view.setInt16(fOff + 4, pz, true)
    view.setInt16(fOff + 6, -250, true); view.setInt16(fOff + 8, 950, true); view.setInt16(fOff + 10, 120, true)
    view.setInt16(fOff + 12, 260, true); view.setInt16(fOff + 14, 980, true); view.setInt16(fOff + 16, 150, true)
    view.setInt16(fOff + 18, tx, true); view.setInt16(fOff + 20, ty, true); view.setInt16(fOff + 22, tz, true)
    view.setUint8(fOff + 24, poseFlags)

    for (let d = 0; d < dirCount; d += 1) {
      const dBase = fdTableOffset + (fi * dirCount + d) * fdStride
      for (let b = 0; b < boneCount; b += 1) {
        const bOff = dBase + b * 8
        view.setInt16(bOff, fi * 100, true)
        view.setInt16(bOff + 2, 0, true)
        view.setInt16(bOff + 4, Math.round((0.1 * 32767) / Math.PI), true)
        view.setUint8(bOff + 6, 100)
        view.setUint8(bOff + 7, d)
      }
      for (let s = 0; s < slotCount; s += 1) view.setUint8(dBase + boneCount * 8 + s, s)
    }
  }
  return buf
}

export function createSyntheticRig2dV3Fixtures(): {
  readonly files: Record<string, unknown>
  readonly buffers: Record<string, ArrayBuffer>
} {
  const dirs = [...RIG2D_COMPASS_DIRECTIONS]
  const bones = [
    'pelvis', 'torso', 'head', 'hair_back_1', 'hair_back_2',
    'upperarm_L', 'forearm_L', 'hand_L', 'upperarm_R', 'forearm_R', 'hand_R',
    'thigh_L', 'calf_L', 'foot_L', 'thigh_R', 'calf_R', 'foot_R',
    'skirt_L', 'skirt_R', 'weapon_R', 'weapon_L',
  ]
  const slots = [
    'hair_back', 'weapon_L', 'skirt_back', 'thigh_L', 'calf_L', 'foot_L',
    'thigh_R', 'calf_R', 'foot_R', 'pelvis', 'torso_skirt', 'torso',
    'upperarm_L', 'forearm_L', 'hand_L', 'upperarm_R', 'forearm_R', 'hand_R',
    'head', 'hair_front', 'weapon_R', 'outfit_hood',
  ]
  const makeAngle = () => ({ uv: [0.1, 0.1, 0.4, 0.4] as const, bindBounds: [-0.2, -0.2, 0.2, 0.2] as const })
  const dirAngles = Object.fromEntries(dirs.map((d) => [d, makeAngle()]))
  const bindBones2d = Object.fromEntries(dirs.map((d) => [d, bones.map(() => [0, 0, 0, 1, 1])]))

  const makeActorPart = (
    id: string, bank: string, resPx = RIG2D_RES_PX, onlyDirs = dirs, spanM?: number, camCenterY?: number,
  ) => ({
    schemaVersion: RIG2D_SCHEMA_VERSION,
    id,
    kind: 'actor',
    bank,
    heightM: 1.9,
    resPx,
    ...(spanM ? { spanM } : {}),
    ...(camCenterY ? { camCenterY } : {}),
    dirs: onlyDirs,
    atlas: { image: `atlases/${onlyDirs.length === 1 ? 'busts' : 'actors'}/${id}.png`, width: 512, height: 512 },
    bindBones2d: Object.fromEntries(onlyDirs.map((d) => [d, bindBones2d[d]])),
    poseBindBones2d: { lotus: { south: bindBones2d.south } },
    parts: {
      pelvis: { bone: 0, kind: 'rigid', angles: dirAngles },
      torso: {
        bone: 1,
        kind: 'rigid',
        angles: dirAngles,
        poseOverrides: { lotus: { south: makeAngle() } },
      },
      hair_back: { bone: 3, kind: 'rigid', angles: dirAngles },
      hair_front: { bone: 2, kind: 'rigid', angles: dirAngles },
    },
  })

  const manifest = {
    schemaVersion: RIG2D_SCHEMA_VERSION,
    spanM: RIG2D_SPAN_M,
    resPx: RIG2D_RES_PX,
    worldSpanM: RIG2D_SPAN_M,
    frameSize: RIG2D_RES_PX,
    bustResPx: RIG2D_BUST_RES_PX,
    bustSpanM: RIG2D_BUST_SPAN_M,
    bustCamCenterY: RIG2D_BUST_CAM_CENTER_Y,
    camCenterY: 1.02,
    camElevDeg: 6.0,
    steppedFps: 10,
    dirs,
    bones,
    boneParents: [-1, 0, 1, 2, 3, 1, 5, 6, 1, 8, 9, 0, 11, 12, 0, 14, 15, 0, 0, 10, 7],
    slots,
    clipSets: { hero: ['idle', 'walk', 'run', 'attack', 'hurt', 'die', 'idle_relaxed_01', 'idle_relaxed_07'] },
    banks: {
      hero_male: { file: 'banks/hero_male.rig2d.bin', bytes: 1024, frameCount: 16, clipCount: 4, clipSet: 'hero' },
      mob_bc003: { file: 'banks/mob_bc003.rig2d.bin', bytes: 512, frameCount: 8, clipCount: 2, clipSet: 'hero' },
    },
    actors: {
      vo_mon_nam_ba026: { kind: 'actor', part: 'parts/actors/vo_mon_nam_ba026.rig2d.json', atlas: 'atlases/actors/vo_mon_nam_ba026.png', bank: 'hero_male', heightM: 1.92 },
      mob_son_tac_bc003: { kind: 'actor', part: 'parts/actors/mob_son_tac_bc003.rig2d.json', atlas: 'atlases/actors/mob_son_tac_bc003.png', bank: 'mob_bc003', heightM: 1.85 },
      mob_wide_custom: { kind: 'actor', part: 'parts/actors/mob_wide_custom.rig2d.json', atlas: 'atlases/actors/mob_wide_custom.png', bank: 'mob_bc003', heightM: 2.2 },
      boss_sheet_01: { kind: 'sheet', sheet: 'sheets/boss_sheet_01.sheet.json', heightM: 2.15 },
    },
    modular: {
      outfit_ba007: { part: 'parts/modular/outfit_ba007.rig2d.json', atlas: 'atlases/modular/outfit_ba007.png', slot: 'outfit', gender: 'male' },
      hair_ba007: { part: 'parts/modular/hair_ba007.rig2d.json', atlas: 'atlases/modular/hair_ba007.png', slot: 'hair', gender: 'male' },
    },
    weapons: {
      wp2001a_sword: { part: 'parts/weapons/wp2001a_sword.rig2d.json', atlas: 'atlases/weapons/wp2001a_sword.png' },
      wp4002a_staff: { part: 'parts/weapons/wp4002a_staff.rig2d.json', atlas: 'atlases/weapons/wp4002a_staff.png' },
    },
    busts: {
      vo_mon_nam_ba026: { part: 'parts/busts/vo_mon_nam_ba026.rig2d.json', atlas: 'atlases/busts/vo_mon_nam_ba026_bust.png', kind: 'actor', resPx: RIG2D_BUST_RES_PX },
      hair_ba007: { part: 'parts/busts/hair_ba007.rig2d.json', atlas: 'atlases/busts/hair_ba007_bust.png', kind: 'hair', resPx: RIG2D_BUST_RES_PX },
    },
  }

  const sheetFrames3d = Array.from({ length: 8 }, (_, i) => [
    [120 + i * 10, 0, -50],
    [-210, 960, 100],
    [220, 980, 120],
    [350, 1380, 220],
  ])
  const sheetFramesDir = Array.from({ length: 8 * 8 }, () => [0, 0.05, 0.1, 0.45, 0.9, 1.8, 2.2, 0.5, 0.1])

  const files: Record<string, unknown> = {
    'assets/ws3d/rig2d/manifest.json': manifest,
    'assets/ws3d/rig2d/parts/actors/vo_mon_nam_ba026.rig2d.json': makeActorPart('vo_mon_nam_ba026', 'hero_male', RIG2D_RES_PX),
    'assets/ws3d/rig2d/parts/actors/mob_son_tac_bc003.rig2d.json': makeActorPart('mob_son_tac_bc003', 'mob_bc003', RIG2D_RES_PX),
    'assets/ws3d/rig2d/parts/actors/mob_wide_custom.rig2d.json': makeActorPart('mob_wide_custom', 'mob_bc003', 256, dirs, 4.6, 1.3),
    'assets/ws3d/rig2d/sheets/boss_sheet_01.sheet.json': {
      schemaVersion: RIG2D_SCHEMA_VERSION,
      id: 'boss_sheet_01',
      kind: 'sheet',
      heightM: 2.15,
      resPx: RIG2D_RES_PX,
      spanM: RIG2D_SPAN_M,
      camCenterY: 1.02,
      camElevDeg: 6.0,
      dirs,
      pages: [{ image: 'atlases/sheets/boss_sheet_01_p0.png', width: 512, height: 512 }],
      clips: {
        idle: { fps: 10, firstFrameIdx: 0, frameCount: 4, durationMs: 800, loop: true },
        die: { fps: 10, firstFrameIdx: 4, frameCount: 4, durationMs: 400, loop: false },
      },
      frames3d: sheetFrames3d,
      framesDir: sheetFramesDir,
    },
    'assets/ws3d/rig2d/parts/modular/outfit_ba007.rig2d.json': {
      schemaVersion: RIG2D_SCHEMA_VERSION,
      id: 'outfit_ba007',
      kind: 'outfit',
      gender: 'male',
      targetActor: 'vo_mon_nam_ba026',
      replacesSlots: ['torso', 'outfit_hood'],
      atlas: { image: 'atlases/modular/outfit_ba007.png', width: 256, height: 256 },
      parts: {
        torso: { bone: 1, kind: 'rigid', angles: dirAngles },
        outfit_hood: { bone: 2, kind: 'rigid', angles: dirAngles },
      },
    },
    'assets/ws3d/rig2d/parts/modular/hair_ba007.rig2d.json': {
      schemaVersion: RIG2D_SCHEMA_VERSION,
      id: 'hair_ba007',
      kind: 'hair',
      gender: 'male',
      targetActor: 'vo_mon_nam_ba026',
      replacesSlots: ['hair_back', 'hair_front'],
      atlas: { image: 'atlases/modular/hair_ba007.png', width: 128, height: 128 },
      parts: { hair_front: { bone: 2, kind: 'rigid', angles: dirAngles } },
    },
    'assets/ws3d/rig2d/parts/weapons/wp2001a_sword.rig2d.json': {
      schemaVersion: RIG2D_SCHEMA_VERSION,
      id: 'wp2001a_sword',
      kind: 'weapon',
      atlas: { image: 'atlases/weapons/wp2001a_sword.png', width: 128, height: 128 },
      bindBones2d: Object.fromEntries(dirs.map((d) => [d, [0, 0, 0, 1, 1]])),
      bladeSpanBind: Object.fromEntries(dirs.map((d) => [d, [-0.08, -0.05, -0.22, -0.95]])),
      parts: { weapon: { bone: 19, kind: 'rigid', angles: dirAngles } },
    },
    'assets/ws3d/rig2d/parts/weapons/wp4002a_staff.rig2d.json': {
      schemaVersion: RIG2D_SCHEMA_VERSION,
      id: 'wp4002a_staff',
      kind: 'weapon',
      atlas: { image: 'atlases/weapons/wp4002a_staff.png', width: 128, height: 128 },
      bindBones2d: Object.fromEntries(dirs.map((d) => [d, [0, 0, 0, 1, 1]])),
      bladeSpanBind: Object.fromEntries(dirs.map((d) => [d, [0.0, -0.65, 0.0, 0.95]])),
      parts: { weapon: { bone: 19, kind: 'rigid', angles: dirAngles } },
    },
    'assets/ws3d/rig2d/parts/busts/vo_mon_nam_ba026.rig2d.json': makeActorPart('vo_mon_nam_ba026', 'hero_male', RIG2D_BUST_RES_PX, ['south']),
    'assets/ws3d/rig2d/parts/busts/hair_ba007.rig2d.json': {
      schemaVersion: RIG2D_SCHEMA_VERSION,
      id: 'hair_ba007',
      kind: 'hair',
      targetActor: 'vo_mon_nam_ba026',
      replacesSlots: ['hair_front'],
      resPx: RIG2D_BUST_RES_PX,
      dirs: ['south'],
      atlas: { image: 'atlases/busts/hair_ba007_bust.png', width: 512, height: 512 },
      parts: { hair_front: { bone: 2, kind: 'rigid', angles: { south: makeAngle() } } },
    },
  }

  const buffers: Record<string, ArrayBuffer> = {
    'assets/ws3d/rig2d/banks/hero_male.rig2d.bin': buildSyntheticR2d3Binary([
      { id: 'idle', loop: true, durationMs: 1000, frames: 4 },
      { id: 'walk', loop: true, durationMs: 800, frames: 4 },
      { id: 'attack', loop: false, durationMs: 600, frames: 4 },
      { id: 'die', loop: false, durationMs: 400, frames: 4 },
    ]),
    'assets/ws3d/rig2d/banks/mob_bc003.rig2d.bin': buildSyntheticR2d3Binary([
      { id: 'idle', loop: true, durationMs: 800, frames: 4 },
      { id: 'die', loop: false, durationMs: 400, frames: 4 },
    ], { pelvisMm: [-90, 0, 120] }),
  }
  return { files, buffers }
}

function createMockWebGlRenderer() {
  let activeTarget: THREE.WebGLRenderTarget | null = null
  const clearColor = new THREE.Color(0x000000)
  const render = vi.fn()
  const renderer = {
    toneMapping: THREE.ACESFilmicToneMapping,
    shadowMap: { enabled: true, needsUpdate: false },
    getRenderTarget: () => activeTarget,
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { activeTarget = t },
    getClearColor: (out: THREE.Color) => out.copy(clearColor),
    getClearAlpha: () => 1,
    setClearColor: (c: THREE.ColorRepresentation) => { clearColor.set(c) },
    clear: vi.fn(),
    render,
  } as unknown as THREE.WebGLRenderer
  return { renderer, render }
}

function createMemoryStore(assetRev = ''): {
  readonly store: Ws3dRig2dAssetStore
  readonly fetchedUrls: string[]
  readonly onLoaded: ReturnType<typeof vi.fn>
} {
  const { files, buffers } = createSyntheticRig2dV3Fixtures()
  const fetchedUrls: string[] = []
  const onLoaded = vi.fn()
  const store = new Ws3dRig2dAssetStore({
    baseUrl: '/',
    assetRev,
    onAssetLoaded: onLoaded,
    fetchJsonFn: async (url) => {
      fetchedUrls.push(url)
      const rel = url.replace(/^\//, '').split('?')[0] ?? ''
      return files[rel] ?? null
    },
    fetchBufferFn: async (url) => {
      fetchedUrls.push(url)
      const rel = url.replace(/^\//, '').split('?')[0] ?? ''
      return buffers[rel] ?? null
    },
    loadImageFn: async (url) => {
      fetchedUrls.push(url)
      return { width: 256, height: 256 } as CanvasImageSource
    },
  })
  return { store, fetchedUrls, onLoaded }
}

describe('ws3dRig2d v4 full-game pure-2D pipeline', () => {
  it('validates Rig2D v4 manifest, Whole-Body sheet, and R2D3 binary banks while rejecting corrupted payloads', () => {
    const { files, buffers } = createSyntheticRig2dV3Fixtures()
    const parsed = parseRig2dManifest(files['assets/ws3d/rig2d/manifest.json'])
    expect(parsed?.schemaVersion).toBe(RIG2D_SCHEMA_VERSION)
    expect(parsed?.resPx).toBe(176)
    expect(parsed?.spanM).toBe(5.6123)
    expect(parsed?.bustResPx).toBe(176)
    expect(parsed?.bustSpanM).toBe(5.6123)
    expect(parsed?.bustCamCenterY).toBe(1.02)
    expect(parsed?.dirs).toHaveLength(8)
    expect(parseRig2dManifest({ schemaVersion: '3.0.0-colong-rig2d' })).toBeNull()

    const parsedSheet = parseRig2dSheetPart(files['assets/ws3d/rig2d/sheets/boss_sheet_01.sheet.json'])
    expect(parsedSheet?.kind).toBe('sheet')
    expect(parsedSheet?.frames3d).toHaveLength(8)
    expect(parsedSheet?.framesDir).toHaveLength(64)

    const hdrRaw = createNearestTarget(true, RIG2D_RES_PX)
    const ldrBaked = createNearestTarget(false, RIG2D_RES_PX)
    expect(hdrRaw.texture.type).toBe(THREE.HalfFloatType)
    expect(hdrRaw.texture.colorSpace).toBe(THREE.NoColorSpace)
    expect(hdrRaw.texture.minFilter).toBe(THREE.NearestFilter)
    expect(ldrBaked.texture.type).toBe(THREE.UnsignedByteType)
    expect(ldrBaked.texture.colorSpace).toBe(THREE.SRGBColorSpace)
    hdrRaw.dispose()
    ldrBaked.dispose()

    const bank = parseRig2dBankBinary(buffers['assets/ws3d/rig2d/banks/hero_male.rig2d.bin']!)
    expect(bank?.clipCount).toBe(4)
    expect(bank?.clips.get('attack')?.loop).toBe(false)
    expect(bank?.clips.get('idle')?.loop).toBe(true)
    expect(parseRig2dBankBinary(new ArrayBuffer(12))).toBeNull()
  })

  it('loads lazy v4 actor/sheet/modular/weapon/bust parts with ?v= cache busting and NearestFilter sRGB textures', async () => {
    const { store, fetchedUrls, onLoaded } = createMemoryStore('20261207')
    const actor = await store.loadActor('vo_mon_nam_ba026')
    const sheet = await store.loadActorOrSheet('boss_sheet_01')
    const outfit = await store.loadModular('outfit_ba007')
    const hair = await store.loadModular('hair_ba007')
    const weapon = await store.loadWeapon('wp2001a_sword')
    const staff = await store.loadWeapon('wp4002a_staff')
    const bust = await store.loadBustActor('vo_mon_nam_ba026')
    const fallbackBustOutfit = await store.loadBustModular('outfit_ba007')
    expect(fallbackBustOutfit?.def.id).toBe('outfit_ba007')
    expect(store.getBustModularSync('outfit_ba007')?.def.id).toBe('outfit_ba007')

    expect(store.getActorKindSync('vo_mon_nam_ba026')).toBe('actor')
    expect(store.getActorKindSync('boss_sheet_01')).toBe('sheet')
    expect(sheet).toBe('sheet')
    expect(store.getSheetSync('boss_sheet_01')?.def.kind).toBe('sheet')
    expect(store.getSheetSync('boss_sheet_01')?.textures[0]?.minFilter).toBe(THREE.NearestFilter)
    expect(store.getSheetSync('boss_sheet_01')?.textures[0]?.magFilter).toBe(THREE.NearestFilter)
    expect(actor?.texture.minFilter).toBe(THREE.NearestFilter)
    expect(actor?.texture.colorSpace).toBe(THREE.SRGBColorSpace)
    expect(outfit?.def.parts.outfit_hood?.bone).toBe(2)
    expect(hair?.def.replacesSlots).toContain('hair_back')
    expect(weapon?.invBind2d.south?.length).toBe(6)
    expect(bust?.def.resPx).toBe(176)
    expect(onLoaded).toHaveBeenCalled()
    expect(fetchedUrls.some((u) => u.endsWith('?v=20261207'))).toBe(true)

    const order = new Uint8Array([0, 11, 19, 20, 21])
    const resolved = resolveRig2dSlotRenderList(order, actor!.manifest.slots, actor!, outfit, hair, weapon, null)
    // hair_ba007 omits hair_back in parts even though replacesSlots includes it, suppressing base hair_back cleanly!
    expect(resolved.map((r) => `${r.slotName}:${r.texIdx}`)).toEqual(['torso:1', 'hair_front:2', 'weapon_R:3', 'outfit_hood:1'])
    const guard = { x: 0, y: 0 }, tip = { x: 0, y: 0 }
    const boneMats = new Float32Array(21 * 6)
    boneMats[19 * 6] = 1
    boneMats[19 * 6 + 3] = 1
    expect(computeWeaponBladeAnchor2d(weapon!, 'south', boneMats, 19, guard, tip)).toBe(true)
    expect(computeWeaponBladeAnchor2d(staff!, 'north', boneMats, 19, guard, tip)).toBe(true)
    expect(Math.hypot(tip.x - guard.x, tip.y - guard.y)).toBeGreaterThan(1.2)
    store.disposeAll()
  })

  it('supports 8-dir snapping, one-shot endpoint clamping, attackSpeed, hitstop, and loop phase sync', () => {
    const dirs: CompassDirection[] = ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west']
    dirs.forEach((d, idx) => expect(snapDir8(idx * Math.PI * 0.25, 0)).toBe(d))
    expect(snapDir8Index(Math.PI * 0.5, Math.PI * 0.5)).toBe(0)

    expect(selectRig2dSteppedFrameIndex(0.99, 600, 4, false)).toBe(3)
    expect(selectRig2dSteppedFrameIndex(1.0, 1000, 4, true)).toBe(0)
    expect(selectRig2dSteppedFrameIndex(0.0, 1000, 4, true, true)).toBe(3)
    expect(selectRig2dSteppedFrameIndex(0.76, 1000, 4, true, true)).toBe(0)
    expect(resolveMountTierCoatVisual(0).coatStrength).toBe(0)
    const coatHexes = new Set(Array.from({ length: 10 }, (_, idx) => resolveMountTierCoatVisual(idx + 1).coatHex))
    expect(coatHexes.size).toBe(10)
    expect(resolveMountTierCoatVisual(3).coatStrength).toBeGreaterThan(0.5)

    const st = createRig2dPlaybackState()
    const clips = new Map([['idle', 1.0], ['walk', 1.0], ['run', 2.0], ['attack', 1.0]])
    stepRig2dPlayback(st, { dtSec: 0.5, requestedClip: 'walk', hasClip: (k) => clips.has(k), getDurationSec: (k) => clips.get(k) ?? 1 })
    const rSync = stepRig2dPlayback(st, { dtSec: 0, requestedClip: 'run', hasClip: (k) => clips.has(k), getDurationSec: (k) => clips.get(k) ?? 1 })
    expect(rSync.normalizedTimeSec).toBeCloseTo(1.0, 3)

    stepRig2dPlayback(st, { dtSec: 0, requestedClip: 'attack', animSeq: 1, attackSpeed: 2.0, hasClip: (k) => clips.has(k), getDurationSec: (k) => clips.get(k) ?? 1 })
    const hitstopped = stepRig2dPlayback(st, { dtSec: 0, requestedClip: 'attack', animSeq: 1, attackSpeed: 2.0, hasClip: (k) => clips.has(k), getDurationSec: (k) => clips.get(k) ?? 1 })
    expect(hitstopped.normalizedTimeSec).toBe(0)
    const fast = stepRig2dPlayback(st, { dtSec: 0.2, requestedClip: 'attack', animSeq: 1, attackSpeed: 2.0, hasClip: (k) => clips.has(k), getDurationSec: (k) => clips.get(k) ?? 1 })
    expect(fast.normalizedTimeSec).toBeCloseTo(0.4, 3)
    expect(resolveRig2dClipName((k) => k === 'rest', 'drill_noi_cong')).toBe('rest')
    expect(computeNpcDeterministicPhaseSec('npc_a')).not.toBe(computeNpcDeterministicPhaseSec('npc_b'))
  })

  it('builds 5-texture Rig2dDrawBatch ShaderMaterial, restores Item 5B/5D shadows, Jade X-Ray, sockets, and disposes evicted slots', async () => {
    const { store } = createMemoryStore()
    const { renderer, render: renderSpy } = createMockWebGlRenderer()
    const pool = new Ws3dRig2dPool(store)
    pool.setRenderer(renderer)
    await Promise.all([
      store.loadActor('vo_mon_nam_ba026'),
      store.loadActor('mob_son_tac_bc003'),
      store.loadActor('mob_wide_custom'),
      store.loadWeapon('wp2001a_sword'),
    ])

    const batch = new Rig2dDrawBatch()
    expect(batch.material).toBeInstanceOf(THREE.ShaderMaterial)
    expect(batch.material.uniforms.uTex4).toBeDefined()
    expect(batch.geometry.getAttribute('aTexIdx')).toBeDefined()
    batch.dispose()

    const shadowTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
    const shared = createActorSharedAssets(shadowTex)
    expect(shared.shadowMat.polygonOffset).toBe(true)
    expect(resolveContactShadowOpacity(true, false)).toBeCloseTo(0.56, 4)
    expect(resolveContactShadowOpacity(false, false)).toBeCloseTo(0.84, 4)
    expect(resolveContactShadowOpacity(true, true)).toBeCloseTo(0.84, 4)
    applyContactShadowMode(shared, false, false)
    expect(shared.shadowMat.opacity).toBeCloseTo(0.84, 4)

    const heroBinding = createActorBinding('hero', shared, null, 2.5)
    const enemyBinding = createActorBinding('enemy_1', shared, null, 2.5)
    heroBinding.group.position.set(10, 0, 5)
    expect(heroBinding.shadowMesh.position.y).toBeCloseTo(ACTOR_CONTACT_SHADOW_Y, 4)
    expect(heroBinding.shadowMesh.renderOrder).toBe(1)

    const okUnoccluded = pool.stepActor({
      id: 'hero', packId: 'vo_mon_nam_ba026', binding: heroBinding, pose: 'idle', facing: 'south',
      camYawRad: 0, dtSec: 0.1, visible: true, occluded: false, isHero: true, rightWeaponId: 'wp2001a_sword',
    })
    expect(okUnoccluded).toBe(true)
    expect(pool.isHeroXrayActive()).toBe(false)

    const ok = pool.stepActor({
      id: 'hero', packId: 'vo_mon_nam_ba026', binding: heroBinding, pose: 'idle', facing: 'south',
      camYawRad: 0, dtSec: 0.1, visible: true, occluded: true, isHero: true, rightWeaponId: 'wp2001a_sword',
    })
    expect(ok).toBe(true)
    expect(heroBinding.shadowMesh.visible).toBe(true)
    expect(heroBinding.shadowMesh.position.x).toBeGreaterThan(0.1)
    expect(pool.isHeroXrayActive()).toBe(true)

    const xray = heroBinding.group.getObjectByName('Rig2dJadeXray_hero') as THREE.Mesh
    expect(xray.renderOrder).toBe(RIG2D_XRAY_RENDER_ORDER)
    expect((xray.material as THREE.ShaderMaterial).depthFunc).toBe(THREE.GreaterDepth)
    expect((xray.material as THREE.ShaderMaterial).uniforms.uOpacity?.value).toBeCloseTo(RIG2D_XRAY_OPACITY, 4)

    const quad = heroBinding.group.getObjectByName('Rig2dQuad_hero') as THREE.Mesh
    expect((quad.customDepthMaterial as THREE.MeshDepthMaterial).depthPacking).toBe(THREE.BasicDepthPacking)

    expect(quad.rotation.order).toBe('YXZ')
    expect(quad.rotation.x).toBeCloseTo(-RIG2D_WORLD_ELEV_RAD, 5)
    expect(RIG2D_Y_COMP_SCALE).toBe(1)

    const handL = new THREE.Vector3(), handR = new THREE.Vector3(), tip = new THREE.Vector3(), body = new THREE.Vector3()
    expect(pool.sampleSockets('hero', handL, handR, tip, body)).toBe(true)
    expect(tip.y).toBeCloseTo(1.4, 2)

    pool.stepActor({
      id: 'enemy_1', packId: 'mob_son_tac_bc003', binding: enemyBinding, pose: 'idle', facing: 'east',
      camYawRad: 0, dtSec: 0.1, visible: true, isHero: false,
    })
    expect(enemyBinding.labelMesh.visible).toBe(true)

    // Multi-actor cache non-busting: stepping idle hero & enemy on unchanged frames performs 0 re-bakes while keeping moving blade anchor updated.
    renderSpy.mockClear()
    heroBinding.group.position.set(14, 0, 8)
    pool.stepActor({
      id: 'hero', packId: 'vo_mon_nam_ba026', binding: heroBinding, pose: 'idle', facing: 'south',
      camYawRad: 0, dtSec: 0, visible: true, occluded: true, isHero: true, rightWeaponId: 'wp2001a_sword',
    })
    pool.stepActor({
      id: 'enemy_1', packId: 'mob_son_tac_bc003', binding: enemyBinding, pose: 'idle', facing: 'east',
      camYawRad: 0, dtSec: 0, visible: true, isHero: false,
    })
    expect(renderSpy).not.toHaveBeenCalled()
    const movedGuard = new THREE.Vector3(), movedTip = new THREE.Vector3()
    expect(pool.getHeroBladeSpanWorld(movedGuard, movedTip)).toBe(true)
    expect(movedGuard.x).toBeGreaterThan(13)

    // Scene lighting tinting updates hero quad shader uniforms without tinting ink borders dark.
    const duskState: Ws3dDayNightState = {
      phase: 'dusk', nightFactor: 0.3, cycleProgress01: 0.72,
      sunDir: new THREE.Vector3(0.4, 0.25, -0.5).normalize(),
      tintColor: new THREE.Color(0xffb884), skyTopColor: new THREE.Color(0x504068),
      skyHorizonColor: new THREE.Color(0xff9c66), fogColor: new THREE.Color(0x886258),
      fogDensity: 0.005, fogStartM: 28, fogMaxOpacity: 0.3, ambientGlowStrength: 0.5,
      sunColor: new THREE.Color(0xffa46a), sunIntensity: 1.8,
    }
    const litColor = new THREE.Color()
    const boost = computeRig2dSceneLighting(duskState, 'clear', duskState.sunColor, litColor)
    pool.setSceneLighting(litColor, boost)
    const litHandle = (quad.material as THREE.Material).userData.rig2dLitHandle as Rig2dLitQuadMaterialHandle
    expect(litHandle.uSceneSunBoost.value).toBeCloseTo(boost, 4)
    expect(litHandle.uSceneLightColor.value.r).toBeGreaterThan(litHandle.uSceneLightColor.value.b)
    expect((pool as unknown as { rawTarget: THREE.WebGLRenderTarget }).rawTarget.width).toBe(RIG2D_RES_PX)

    // Switching slot.packId resizes quadGeo + bakedTarget dynamically when spanM/camCenterY/resPx change.
    pool.stepActor({
      id: 'enemy_1', packId: 'mob_wide_custom', binding: enemyBinding, pose: 'idle', facing: 'south',
      camYawRad: 0, dtSec: 0.05, visible: true, isHero: false,
    })
    const enemyQuad = enemyBinding.group.getObjectByName('Rig2dQuad_enemy_1') as THREE.Mesh
    expect((enemyQuad.geometry as THREE.PlaneGeometry).parameters.width).toBeCloseTo(4.6, 3)

    pool.disposeSlot('enemy_1')
    expect(pool.getSlotDiagnostic('enemy_1')).toBeNull()

    const anchored = snapRig2dAnchorToTexelGrid(1.01, 0.01, -0.51, 0, new THREE.Vector3())
    expect(Math.round(anchored.x / RIG2D_TEXEL_M) * RIG2D_TEXEL_M).toBeCloseTo(anchored.x, 6)
    const snappedHeroX = heroBinding.group.position.x + quad.position.x
    expect(Math.round(snappedHeroX / RIG2D_TEXEL_M) * RIG2D_TEXEL_M).toBeCloseTo(snappedHeroX, 5)
    const bakedTex = (quad.material as THREE.MeshBasicMaterial).map
    expect(bakedTex?.minFilter).toBe(THREE.NearestFilter)
    expect(bakedTex?.magFilter).toBe(THREE.NearestFilter)
    const poolRawTarget = (pool as unknown as { rawTarget: THREE.WebGLRenderTarget }).rawTarget
    expect(poolRawTarget.width).toBe(256)
    expect(createSkyTiltedCardGeo().parameters.width).toBe(RIG2D_SPAN_M)
    expect(RIG2D_RES_PX).toBe(176)
    expect(RIG2D_SPAN_M).toBe(5.6123)
    expect(RIG2D_BUST_RES_PX).toBe(176)
    expect(RIG2D_BUST_SPAN_M).toBe(5.6123)
    expect(RIG2D_BUST_CAM_CENTER_Y).toBe(1.02)
    expect(HERO_RIG2D_CLIPS.REST_ENTER).toBe('rest_enter')
    expect(HERO_RIG2D_CLIPS.JUMP_BACKFLIP).toBe('jump_backflip')

    pool.dispose(); disposeActorBinding(heroBinding); disposeActorBinding(enemyBinding)
    disposeActorSharedAssets(shared); shadowTex.dispose(); store.disposeAll()
  })

  it('renders 0-FBO Whole-Body sheets with Jade X-Ray, sockets, lighting, fixed afterimage cam (0,0,5), and dynamic Spectral Phap Tuong', async () => {
    const { store } = createMemoryStore()
    await Promise.all([store.loadActor('vo_mon_nam_ba026'), store.loadSheet('boss_sheet_01')])
    const { renderer, render: renderSpy } = createMockWebGlRenderer()

    // 1. Ws3dRig2dSheetRenderer renders sheets directly with zero offscreen passes.
    const sheetRenderer = new Ws3dRig2dSheetRenderer(store)
    const shared = createActorSharedAssets(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1))
    const bossBinding = createActorBinding('boss_1', shared, null, 2.5)
    bossBinding.group.position.set(4.012, 0, -2.011)
    renderSpy.mockClear()
    const stepped = sheetRenderer.stepActor({
      id: 'boss_1', packId: 'boss_sheet_01', binding: bossBinding, pose: 'idle', facing: 'south',
      camYawRad: 0, dtSec: 0.05, visible: true, occluded: true, enableXray: true, hitFlashRemainingMs: 50,
    })
    expect(stepped).toBe(true)
    const bossQuad = bossBinding.group.getObjectByName('Rig2dQuad_boss_1') as THREE.Mesh
    const sheetTexelM = RIG2D_SPAN_M / RIG2D_RES_PX
    const snappedBossX = bossBinding.group.position.x + bossQuad.position.x
    expect(Math.round(snappedBossX / sheetTexelM) * sheetTexelM).toBeCloseTo(snappedBossX, 5)
    const bossLit = (bossQuad.material as THREE.Material).userData.rig2dLitHandle as Rig2dLitQuadMaterialHandle
    expect(bossLit.uHitFlash.value).toBeCloseTo(0.5, 4)
    expect(renderSpy).not.toHaveBeenCalled()
    expect(bossBinding.spriteMesh.visible).toBe(false)
    expect(bossBinding.group.getObjectByName('Rig2dJadeXray_boss_1')?.visible).toBe(true)
    const hL = new THREE.Vector3(), hR = new THREE.Vector3(), tip = new THREE.Vector3(), body = new THREE.Vector3()
    expect(sheetRenderer.sampleSockets('boss_1', hL, hR, tip, body)).toBe(true)
    expect(tip.y).toBeCloseTo(1.38, 2)
    sheetRenderer.dispose(); disposeActorBinding(bossBinding); disposeActorSharedAssets(shared)

    // 2. Ws3dRig2dAfterimagePool keeps offscreenCam centered at (0,0,5) and counter-rotates quads.
    const ghosts = new Ws3dRig2dAfterimagePool(store)
    ghosts.setRenderer(renderer)
    ghosts.setCamYawRad(0.75)

    const h = ghosts.spawnAfterimage('vo_mon_nam_ba026', 'idle', 0x9ee8ff)!
    h.root.rotation.set(0, 1.25, 0)
    h.update(0.1, 0.5)
    const cam = (ghosts as unknown as { offscreenCam: THREE.OrthographicCamera }).offscreenCam
    expect(cam.position.y).toBe(0)
    const child = h.root.children[0] as THREE.Mesh
    expect(child.rotation.order).toBe('YXZ')
    expect(child.rotation.x).toBeCloseTo(-RIG2D_WORLD_ELEV_RAD, 5)
    expect(child.rotation.y).toBeCloseTo(0.75 - 1.25, 5)
    expect(child.position.x).toBeGreaterThan(0.1)
    h.dispose(); ghosts.dispose()

    // 3. Spectral Phap Tuong updates uTexel + card geometry dynamically when resPx/spanM changes.
    const spectral = createSpectralPhapTuongOverlay()
    const specTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
    spectral.update(0.2, true, specTex, 0, new THREE.Vector3(), 0, RIG2D_RES_PX, RIG2D_SPAN_M, 1.02)
    const specMesh = spectral.root.children[0] as THREE.Mesh
    expect(specMesh.rotation.order).toBe('YXZ')
    expect(specMesh.rotation.x).toBeCloseTo(-RIG2D_WORLD_ELEV_RAD, 5)
    const specMat = specMesh.material as THREE.ShaderMaterial
    expect(specMat.uniforms.uTexel?.value).toBeCloseTo(1 / RIG2D_RES_PX, 6)
    spectral.update(0.1, true, specTex, 0, new THREE.Vector3(), 0, 256, 4.4, 1.2)
    expect(specMat.uniforms.uTexel?.value).toBeCloseTo(1 / 256, 6)
    expect((specMesh.geometry as THREE.PlaneGeometry).parameters.width).toBeCloseTo(4.4 * 1.65, 3)
    specTex.dispose(); spectral.dispose(); store.disposeAll()

    const loader = new Ws3dVfxWeaponLoader((p) => `/${p}`)
    const spy = vi.fn()
    loader.subscribeSpiritSwordTemplate(spy)
    const mockObj = new THREE.Group()
    loader.notifySpiritSwordTemplateLoaded(mockObj)
    expect(spy).toHaveBeenCalledWith(mockObj)
    expect(VFX_SPIRIT_SWORD_REL_PATH).toBe('assets/ws3d/weapons/wp2005a_sword.glb')
    loader.dispose()
  })

  it('supports 1x seam-closing exterior outlines, NearestFilter targets, zero ink-guard halo lit billboards, retryable texture loads, and Tier-2 shortest-arc crossfade', async () => {
    const rawTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 2, 2)
    const outlineMat = createRig2dOutlineMaterial(rawTex, RIG2D_RES_PX)
    expect(outlineMat.uniforms.uTexelSize?.value.x).toBeCloseTo(1 / 176, 6)
    expect(outlineMat.uniforms.uSupersampleScale).toBeUndefined()
    expect(outlineMat.fragmentShader).toContain('texture2D(uRawMap, vUv)')
    expect(outlineMat.fragmentShader).not.toContain('sampleRawCell')
    expect(outlineMat.fragmentShader).not.toContain('fillSum /')
    expect(outlineMat.fragmentShader).toContain('bool opposingH = (sL > 0.5 && sR > 0.5);')
    expect(outlineMat.fragmentShader).toContain('bool enclosed')
    expect(outlineMat.fragmentShader).toContain('pickMedoidNeighbor')
    expect(outlineMat.fragmentShader).toContain('willBeOpaque')
    expect(outlineMat.fragmentShader).toContain('vec4(0.0110, 0.0079, 0.0065, 1.0)')
    outlineMat.dispose()

    const nearestTarget = createNearestTarget(false, RIG2D_RES_PX)
    expect(nearestTarget.texture.minFilter).toBe(THREE.NearestFilter)
    expect(nearestTarget.texture.magFilter).toBe(THREE.NearestFilter)
    expect(nearestTarget.texture.generateMipmaps).toBe(false)
    const litHandle = createRig2dLitQuadMaterial(nearestTarget.texture, true)
    const dummyShader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: '#include <common>\n#include <uv_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <alphatest_fragment>',
    }
    litHandle.material.onBeforeCompile(dummyShader as never, {} as never)
    expect(dummyShader.fragmentShader).toContain('#include <map_fragment>')
    expect(dummyShader.fragmentShader).not.toContain('rigInkGuard')
    expect(dummyShader.fragmentShader).not.toContain('fwidth(rigPix)')
    expect(dummyShader.fragmentShader).not.toContain('pow(max(diffuseColor.rgb')
    litHandle.material.dispose(); nearestTarget.dispose(); rawTex.dispose()

    // Retryable texture failures: transient image rejection must NOT permanently cache an empty fallback.
    const { files, buffers } = createSyntheticRig2dV3Fixtures()
    let shouldFail = true
    const store = new Ws3dRig2dAssetStore({
      resolveUrlFn: (rel) => rel,
      fetchJsonFn: async (url) => files[url] ?? null,
      fetchBufferFn: async (url) => buffers[url] ?? null,
      loadImageFn: async () => {
        if (shouldFail) throw new Error('Transient network drop')
        return { width: 64, height: 64 } as unknown as CanvasImageSource
      },
    })
    const firstTry = await store.loadModular('outfit_ba007')
    expect(firstTry).toBeNull()
    shouldFail = false
    const secondTry = await store.loadModular('outfit_ba007')
    expect(secondTry).not.toBeNull()
    expect(secondTry?.texture.minFilter).toBe(THREE.NearestFilter)

    // Tier-2 shortest-arc bone interpolation across wraparound angles (-170 deg -> +170 deg goes via 180 deg, not 0).
    const bank = parseRig2dBankBinary(buffers['assets/ws3d/rig2d/banks/hero_male.rig2d.bin']!)!
    const fStride = bank.boneCount * 8 + bank.slotCount
    const setRot = (frameIdx: number, rotRad: number): void => {
      const off = bank.fdTableOffset + frameIdx * bank.dirCount * fStride
      const i16 = Math.max(-32767, Math.min(32767, Math.round((rotRad / Math.PI) * 32767)))
      bank.view.setInt16(off + 4, i16, true)
    }
    setRot(0, (-170 * Math.PI) / 180)
    setRot(1, (170 * Math.PI) / 180)
    const mats = new Float32Array(bank.boneCount * 6)
    const dirsOut = new Uint8Array(bank.boneCount)
    const orderOut = new Uint8Array(bank.slotCount)
    readRig2dFrameDirBlended(bank, 0, 1, 0, 0.5, mats, dirsOut, orderOut)
    const midAngle = Math.atan2(mats[1]!, mats[0]!)
    expect(Math.abs(Math.abs(midAngle) - Math.PI)).toBeLessThan(0.05)

    // PoseFlag gating: lotus cross-pose frames skip bone blending cleanly; same-pose crossfade triggers re-bake steps.
    const poseTableOff0 = bank.frameTableOffset + 0 * 26
    const poseTableOff2 = bank.frameTableOffset + 2 * 26
    bank.view.setUint8(poseTableOff0 + 24, 0)
    bank.view.setUint8(poseTableOff2 + 24, RIG2D_POSE_FLAG_LOTUS)
    const { renderer, render: renderSpy } = createMockWebGlRenderer()
    const pool = new Ws3dRig2dPool(store)
    pool.setRenderer(renderer)
    await store.loadActor('vo_mon_nam_ba026')
    const shared = createActorSharedAssets(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1))
    const bnd = createActorBinding('hero_blend', shared, null, 1.9)
    renderSpy.mockClear()
    pool.stepActor({
      id: 'hero_blend', packId: 'vo_mon_nam_ba026', binding: bnd, pose: 'walk', facing: 'south',
      camYawRad: 0, dtSec: 0.05, visible: true, isHero: true,
      blendFromClip: 'idle', blendFromTimeSec: 0, blendT: 0.5,
    })
    expect(renderSpy).toHaveBeenCalled()
    pool.dispose(); disposeActorBinding(bnd); disposeActorSharedAssets(shared); store.disposeAll()
  })

  it('equips calibrated homestead tools on right/left hands, suppresses kneel transitions for standing herb harvest, and bakes snappy transition timings', () => {
    const cases: ReadonlyArray<readonly [string, string | null, string | null]> = [
      ['art_khai_khoang', 'wp_pickaxe', null],
      ['art_cong_tuong', 'wp_hammer', 'wp_blade_blank'],
      ['art_y_thuat', 'wp_furnace_fan', null],
      ['art_doc_thuat', null, null],
      ['art_tuu_nghe', 'wp_wine_gourd', null],
      ['drill_doc_sach', null, 'wp_open_book'],
      ['drill_weapon_amkhi', 'wp_dagger', null],
      ['amkhi_throw_fan', 'wp_dagger', null],
      ['flute_play_stand_loop', 'wp_flute', null],
      ['art_trong_duoc', null, null],
      ['art_cam_nghe', null, null],
      ['art_ky_nghe', null, null],
    ]
    for (const [clip, expectedR, expectedL] of cases) {
      const loadout = resolveHeroRig2dLoadout({
        packId: 'vo_mon_nam_ba026',
        pose: 'idle',
        equippedWeaponType: 'sword',
        activeAnimClip: clip,
      })
      expect(loadout.rightWeaponId).toBe(expectedR)
      expect(loadout.leftWeaponId).toBe(expectedL)
    }

    const clips = new Map([
      ['idle_relaxed_01', 4.6], ['art_trong_duoc', 2.5], ['art_y_thuat', 2.5], ['art_doc_thuat', 2.5],
      ['crouch_enter', 0.6], ['crouch_exit', 0.6],
    ])
    const hasClip = (k: string): boolean => clips.has(k)
    const getDur = (k: string): number => clips.get(k) ?? 1

    const stHerb = createRig2dPlaybackState()
    stepRig2dPlayback(stHerb, { dtSec: 0.05, requestedClip: 'idle_relaxed_01', hasClip, getDurationSec: getDur })
    const herbStep = stepRig2dPlayback(stHerb, { dtSec: 0.05, requestedClip: 'art_trong_duoc', hasClip, getDurationSec: getDur })
    expect(herbStep.clipName).toBe('art_trong_duoc')
    const herbExit = stepRig2dPlayback(stHerb, { dtSec: 0.05, requestedClip: 'idle_relaxed_01', hasClip, getDurationSec: getDur })
    expect(herbExit.clipName).toBe('idle_relaxed_01')

    for (const crouchClip of ['art_y_thuat', 'art_doc_thuat'] as const) {
      const st = createRig2dPlaybackState()
      stepRig2dPlayback(st, { dtSec: 0.05, requestedClip: 'idle_relaxed_01', hasClip, getDurationSec: getDur })
      const enterStep = stepRig2dPlayback(st, { dtSec: 0.05, requestedClip: crouchClip, hasClip, getDurationSec: getDur })
      expect(enterStep.clipName).toBe('crouch_enter')
      stepRig2dPlayback(st, { dtSec: 0.65, requestedClip: crouchClip, hasClip, getDurationSec: getDur })
      const steadyStep = stepRig2dPlayback(st, { dtSec: 0.05, requestedClip: crouchClip, hasClip, getDurationSec: getDur })
      expect(steadyStep.clipName).toBe(crouchClip)
      expect(st.steadyTargetClip).toBe(crouchClip)
      const exitStep = stepRig2dPlayback(st, { dtSec: 0.05, requestedClip: 'idle_relaxed_01', hasClip, getDurationSec: getDur })
      expect(exitStep.clipName).toBe('crouch_exit')
    }
  })

  it('computes 176px Creation Preview full-body crops and exact integer Nearest blit placement without blurring', () => {
    expect(resolvePreviewCropRect(176, 'full', 5.6123, 5.6123)).toEqual({ sx: 50, sy: 50, cropPx: 76 })
    expect(resolvePreviewCropRect(176, 'waist_up', 5.6123, 5.6123)).toEqual({ sx: 65, sy: 50, cropPx: 46 })
    expect(resolvePreviewCropRect(384, 'waist_up', 1.92, 5.6123)).toEqual({ sx: 0, sy: 0, cropPx: 384 })

    expect(computePreviewBlitPlacement(384, 384, 76)).toEqual({ dx: 2, dy: 2, drawSize: 380, intScale: 5 })
    expect(computePreviewBlitPlacement(768, 768, 76)).toEqual({ dx: 4, dy: 4, drawSize: 760, intScale: 10 })
    expect(computePreviewBlitPlacement(64, 64, 76)).toEqual({ dx: 0, dy: 0, drawSize: 64, intScale: 1 })
  })

  it('enforces upright head/hair/torso draw order across front, side, and north hemispheres while preserving prone/inverted poses', () => {
    const mk = (slotName: string): Rig2dResolvedDrawSlot => ({
      slotName,
      texIdx: 0,
      part: { bone: 0, kind: 'rigid', angles: {} },
      bone: 0,
      invBindSource: 'actor',
    })
    // Simulate baked inversion from idle_relaxed_06 south: hair_front -> head -> torso -> hair_back.
    const southInverted = [mk('hair_back'), mk('hair_front'), mk('head'), mk('torso')]
    enforceRig2dUprightSlotOrder(southInverted, 'south', 0)
    expect(southInverted.map((s) => s.slotName)).toEqual(['hair_back', 'torso', 'head', 'hair_front'])

    // Lotus upright pose still enforces head/hair above torso on front-side hemispheres.
    const eastLotus = [mk('hair_front'), mk('head'), mk('torso')]
    enforceRig2dUprightSlotOrder(eastLotus, 'east', RIG2D_POSE_FLAG_LOTUS)
    expect(eastLotus.map((s) => s.slotName)).toEqual(['torso', 'head', 'hair_front'])

    // North upright/walk pose keeps hair_front over head and hair_back over both torso and head.
    const northInverted = [mk('hair_front'), mk('hair_back'), mk('torso'), mk('head')]
    enforceRig2dUprightSlotOrder(northInverted, 'north', 0)
    expect(northInverted.map((s) => s.slotName)).toEqual(['torso', 'head', 'hair_front', 'hair_back'])

    // Prone and inverted poses preserve baked raw slot ordering untouched.
    const proneOrder = [mk('hair_front'), mk('head'), mk('torso')]
    enforceRig2dUprightSlotOrder(proneOrder, 'south', RIG2D_POSE_FLAG_PRONE)
    expect(proneOrder.map((s) => s.slotName)).toEqual(['hair_front', 'head', 'torso'])

    const invertedOrder = [mk('hair_front'), mk('head'), mk('torso')]
    enforceRig2dUprightSlotOrder(invertedOrder, 'south', RIG2D_POSE_FLAG_INVERTED)
    expect(invertedOrder.map((s) => s.slotName)).toEqual(['hair_front', 'head', 'torso'])
  })

  it('deduplicates concurrent shared-atlas texture loads across multiple sheets and preserves shared textures during partial eviction', async () => {
    const { files, buffers } = createSyntheticRig2dV3Fixtures()
    const baseManifest = files['assets/ws3d/rig2d/manifest.json'] as Record<string, unknown> & { actors: Record<string, unknown> }
    const baseSheet = files['assets/ws3d/rig2d/sheets/boss_sheet_01.sheet.json'] as Record<string, unknown>
    baseManifest.actors.sheet_a = { kind: 'sheet', sheet: 'sheets/sheet_a.sheet.json', heightM: 1.6 }
    baseManifest.actors.sheet_b = { kind: 'sheet', sheet: 'sheets/sheet_b.sheet.json', heightM: 1.6 }
    files['assets/ws3d/rig2d/sheets/sheet_a.sheet.json'] = {
      ...baseSheet, id: 'sheet_a', pages: [{ image: 'atlases/sheets/shared_p0.png', width: 512, height: 512 }],
    }
    files['assets/ws3d/rig2d/sheets/sheet_b.sheet.json'] = {
      ...baseSheet, id: 'sheet_b', pages: [{ image: 'atlases/sheets/shared_p0.png', width: 512, height: 512 }],
    }

    const loadImageFn = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 15))
      return { width: 512, height: 512 } as unknown as CanvasImageSource
    })
    const store = new Ws3dRig2dAssetStore({
      resolveUrlFn: (rel) => rel,
      fetchJsonFn: async (url) => files[url] ?? null,
      fetchBufferFn: async (url) => buffers[url] ?? null,
      loadImageFn,
    })

    const [bundleA, bundleB] = await Promise.all([store.loadSheet('sheet_a'), store.loadSheet('sheet_b')])
    expect(bundleA).not.toBeNull()
    expect(bundleB).not.toBeNull()
    expect(loadImageFn).toHaveBeenCalledTimes(1)
    expect(bundleA!.textures[0]).toBe(bundleB!.textures[0])

    const vramBefore = store.getTextureVramBytes()
    expect(vramBefore).toBe(512 * 512 * 4)
    const freedKeepOne = store.evictUnusedSheets(new Set(['sheet_a']), 0)
    expect(freedKeepOne).toBe(0)
    expect(store.getTextureVramBytes()).toBe(vramBefore)
    expect(store.getSheetSync('sheet_a')).not.toBeNull()
    expect(store.getSheetSync('sheet_b')).toBeNull()

    const freedNoneKept = store.evictUnusedSheets(new Set(), 0)
    expect(freedNoneKept).toBe(vramBefore)
    expect(store.getTextureVramBytes()).toBe(0)
    store.disposeAll()
  })
})
