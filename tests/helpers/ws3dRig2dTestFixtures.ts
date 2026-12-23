// Shared synthetic Rig2D v3/v4 binary & manifest fixtures for WS3D unit test suites.

import { RIG2D_SCHEMA_VERSION } from '@/game/ws3d/ws3dRig2dLoader'
import {
  RIG2D_BUST_CAM_CENTER_Y,
  RIG2D_BUST_RES_PX,
  RIG2D_BUST_SPAN_M,
  RIG2D_COMPASS_DIRECTIONS,
  RIG2D_RES_PX,
  RIG2D_SPAN_M,
} from '@/game/ws3d/ws3dRig2dMath'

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
