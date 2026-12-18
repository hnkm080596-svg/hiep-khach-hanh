// Strict architectural and geometric quality gates for Gia Hung Tran v2 (zero-regression guard).

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { isZonePointBlocked } from '@/core/world/WorldMovementSystem'
import { registerProductionZone, getWorldZone } from '@/core/world/WorldZoneRegistry'
import { GIA_HUNG_TOWN_DEF, GIA_HUNG_ZONE_GROUND_MANIFEST } from '@/data/maps/giaHungZoneManifest'
import { Ws3dHeightfield, ws3dHeightfieldSchema } from '@/game/ws3d/ws3dHeightfield'
import { probeWs3dHeadSilhouette } from '@/game/ws3d/ws3dOcclusion'
import { getProtoZoneRoute } from '@/game/ws3d/ws3dProtoCatalog'
import { isProtoActorWalkableSurface } from '@/game/ws3d/ws3dProtoMeshBank'
import { createProtoCoordMapper, ws3dWutongSceneSchema } from '@/game/ws3d/ws3dProtoSchema'
import { createRig2dJadeXrayMaterial } from '@/game/ws3d/ws3dRig2dMath'
import { rig2dSheetPartSchema } from '@/game/ws3d/ws3dRig2dLoader'
import {
  GIA_HUNG_PEDESTRIAN_ROUTES,
  GIA_HUNG_STALL_VENDORS,
  ORDINARY_CITIZEN_PACK_IDS,
  resolveVendorDuskPosition,
} from '@/game/ws3d/ws3dTownCrowdData'
import { collectDeciduousTreeAnchors } from '@/game/ws3d/ws3dWalkableSurface'
import { hasSyncedBinaryAssets } from './helpers/binaryAssetsGuard'
import { PROJECT_ROOT } from './helpers/scanFiles'

function decodeSimplePngRgba(pngPath: string): { readonly w: number; readonly h: number; readonly ch: number; readonly data: Uint8Array } {
  const buf = fs.readFileSync(pngPath)
  let off = 8
  let w = 0; let h = 0; let colorType = 2
  const idatChunks: Buffer[] = []
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off)
    const typ = buf.subarray(off + 4, off + 8).toString('ascii')
    const payload = buf.subarray(off + 8, off + 8 + len)
    if (typ === 'IHDR') {
      w = payload.readUInt32BE(0)
      h = payload.readUInt32BE(4)
      colorType = payload[9]!
    } else if (typ === 'IDAT') {
      idatChunks.push(payload)
    } else if (typ === 'IEND') {
      break
    }
    off += 12 + len
  }
  const ch = colorType === 6 ? 4 : 3
  const raw = zlib.inflateSync(Buffer.concat(idatChunks))
  const stride = w * ch
  const out = new Uint8Array(h * stride)
  for (let y = 0; y < h; y += 1) {
    const filter = raw[y * (stride + 1)]!
    const rowIn = y * (stride + 1) + 1
    const rowOut = y * stride
    for (let i = 0; i < stride; i += 1) {
      const x = raw[rowIn + i]!
      const a = i >= ch ? out[rowOut + i - ch]! : 0
      const b = y > 0 ? out[rowOut - stride + i]! : 0
      const c = y > 0 && i >= ch ? out[rowOut - stride + i - ch]! : 0
      let recon = x
      if (filter === 1) recon = (x + a) & 0xff
      else if (filter === 2) recon = (x + b) & 0xff
      else if (filter === 3) recon = (x + ((a + b) >> 1)) & 0xff
      else if (filter === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c)
        recon = (x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff
      }
      out[rowOut + i] = recon
    }
  }
  return { w, h, ch, data: out }
}

interface Box3Bounds {
  readonly minX: number
  readonly maxX: number
  readonly minY: number
  readonly maxY: number
  readonly minZ: number
  readonly maxZ: number
}

interface ParsedGlbBox extends Box3Bounds {
  readonly uris: readonly string[]
  readonly embeddedCount: number
  readonly maxYOutsideCenterX: number
  readonly materialBounds: Readonly<Record<string, Box3Bounds>>
  readonly groundBounds: Box3Bounds | null
  readonly foliageMaxAbsZ: number
  readonly materialNames: readonly string[]
}

interface GltfAccessorMeta {
  readonly bufferView?: number
  readonly byteOffset?: number
  readonly count: number
  readonly type: string
}

interface GltfJsonDoc {
  readonly accessors?: readonly GltfAccessorMeta[]
  readonly bufferViews?: readonly { readonly byteOffset?: number; readonly byteLength: number; readonly byteStride?: number }[]
  readonly images?: readonly { readonly uri?: string; readonly bufferView?: number }[]
  readonly materials?: readonly { readonly name?: string }[]
  readonly meshes?: readonly {
    readonly primitives?: readonly { readonly material?: number; readonly attributes?: Readonly<Record<string, number>> }[]
  }[]
  readonly nodes?: readonly {
    readonly mesh?: number
    readonly translation?: readonly [number, number, number]
    readonly scale?: readonly [number, number, number]
    readonly rotation?: readonly [number, number, number, number]
  }[]
}

function rotateByQuat(
  vx: number,
  vy: number,
  vz: number,
  q: readonly [number, number, number, number],
): readonly [number, number, number] {
  const [qx, qy, qz, qw] = q
  const tx = 2 * (qy * vz - qz * vy)
  const ty = 2 * (qz * vx - qx * vz)
  const tz = 2 * (qx * vy - qy * vx)
  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx),
  ]
}

function parseGlbVerticesAndBounds(glbPath: string): ParsedGlbBox {
  const buf = fs.readFileSync(glbPath)
  expect(buf.subarray(0, 4).toString('ascii'), `${path.basename(glbPath)} GLB magic`).toBe('glTF')
  const jsonLen = buf.readUInt32LE(12)
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as GltfJsonDoc
  const binOff = 20 + jsonLen + 8
  const bin = binOff <= buf.length ? buf.subarray(binOff) : Buffer.alloc(0)
  const uris = (gltf.images ?? []).map((i) => i.uri ?? '').filter((u) => u.length > 0)
  const embeddedCount = (gltf.images ?? []).filter((i) => i.bufferView !== undefined).length
  const materialNames = (gltf.materials ?? []).map((m) => m.name ?? '').filter((n) => n.length > 0)

  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  let gMinX = Infinity
  let gMaxX = -Infinity
  let gMinY = Infinity
  let gMaxY = -Infinity
  let gMinZ = Infinity
  let gMaxZ = -Infinity
  let maxYOutsideCenterX = -Infinity
  let foliageMaxAbsZ = 0
  const matMutable: Record<string, { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number }> = {}

  const meshNodes = new Map<number, NonNullable<GltfJsonDoc['nodes']>[number][]>()
  for (const n of gltf.nodes ?? []) {
    if (n.mesh === undefined) continue
    const list = meshNodes.get(n.mesh) ?? []
    list.push(n)
    meshNodes.set(n.mesh, list)
  }

  for (let mIdx = 0; mIdx < (gltf.meshes?.length ?? 0); mIdx += 1) {
    const mesh = gltf.meshes![mIdx]!
    const instances = meshNodes.get(mIdx) ?? [{}]
    for (const prim of mesh.primitives ?? []) {
      const posAccIdx = prim.attributes?.POSITION
      if (posAccIdx === undefined) continue
      const acc = gltf.accessors?.[posAccIdx]
      if (!acc || acc.bufferView === undefined) continue
      const bv = gltf.bufferViews?.[acc.bufferView]
      if (!bv) continue
      const matName = prim.material !== undefined ? (gltf.materials?.[prim.material]?.name ?? 'default') : 'default'
      const isFoliageMat = /(tree|bonsai|canopy)/i.test(matName)
      const mb = matMutable[matName] ?? { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity }
      matMutable[matName] = mb
      const stride = bv.byteStride ?? 12
      const start = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0)
      for (let i = 0; i < acc.count; i += 1) {
        const off = start + i * stride
        if (off + 12 > bin.length) break
        const lx = bin.readFloatLE(off)
        const ly = bin.readFloatLE(off + 4)
        const lz = bin.readFloatLE(off + 8)
        for (const node of instances) {
          const scl = node.scale ?? [1, 1, 1]
          const rot = node.rotation ?? [0, 0, 0, 1]
          const tr = node.translation ?? [0, 0, 0]
          const [rx, ry, rz] = rotateByQuat(lx * scl[0], ly * scl[1], lz * scl[2], rot)
          const wx = rx + tr[0]
          const wy = ry + tr[1]
          const wz = rz + tr[2]
          if (wx < minX) minX = wx
          if (wx > maxX) maxX = wx
          if (wy < minY) minY = wy
          if (wy > maxY) maxY = wy
          if (wz < minZ) minZ = wz
          if (wz > maxZ) maxZ = wz
          if (wx < mb.minX) mb.minX = wx
          if (wx > mb.maxX) mb.maxX = wx
          if (wy < mb.minY) mb.minY = wy
          if (wy > mb.maxY) mb.maxY = wy
          if (wz < mb.minZ) mb.minZ = wz
          if (wz > mb.maxZ) mb.maxZ = wz
          if (!isFoliageMat && wy <= 2.2) {
            if (wx < gMinX) gMinX = wx
            if (wx > gMaxX) gMaxX = wx
            if (wy < gMinY) gMinY = wy
            if (wy > gMaxY) gMaxY = wy
            if (wz < gMinZ) gMinZ = wz
            if (wz > gMaxZ) gMaxZ = wz
          }
          if (isFoliageMat && Math.abs(wz) > foliageMaxAbsZ) foliageMaxAbsZ = Math.abs(wz)
          if (Math.abs(wx) >= 4.1 && wy > maxYOutsideCenterX) maxYOutsideCenterX = wy
        }
      }
    }
  }
  const groundBounds = Number.isFinite(gMinX) ? { minX: gMinX, maxX: gMaxX, minY: gMinY, maxY: gMaxY, minZ: gMinZ, maxZ: gMaxZ } : null
  return { minX, maxX, minY, maxY, minZ, maxZ, uris, embeddedCount, maxYOutsideCenterX, materialBounds: matMutable, groundBounds, foliageMaxAbsZ, materialNames }
}

function transformBox3(
  box: Box3Bounds,
  pos: readonly [number, number, number],
  quat: readonly [number, number, number, number],
  scale: readonly [number, number, number],
): Box3Bounds {
  let minX = Infinity; let maxX = -Infinity
  let minY = Infinity; let maxY = -Infinity
  let minZ = Infinity; let maxZ = -Infinity
  for (const x of [box.minX, box.maxX]) {
    for (const y of [box.minY, box.maxY]) {
      for (const z of [box.minZ, box.maxZ]) {
        const [rx, ry, rz] = rotateByQuat(x * scale[0], y * scale[1], z * scale[2], quat)
        const wx = pos[0] + rx; const wy = pos[1] + ry; const wz = pos[2] + rz
        if (wx < minX) minX = wx; if (wx > maxX) maxX = wx
        if (wy < minY) minY = wy; if (wy > maxY) maxY = wy
        if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz
      }
    }
  }
  return { minX, maxX, minY, maxY, minZ, maxZ }
}

const WS3D_ROOT = path.join(PROJECT_ROOT, 'public', 'assets', 'ws3d')
const GH_ZONE_DIR = path.join(WS3D_ROOT, 'original_zones', 'gia_hung')
const CORE_KIT_DIR = path.join(WS3D_ROOT, 'original_kits', 'core_song_ming')

describe('architecture: Gia Hung Tran v2 quality, wall alignment, urban trees, collision, and horizon gates', () => {
  it('enforces externalized compact GH GLBs, solid gatehouse wings, trimmed landscape, and preserved shared kit entries', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(CORE_KIT_DIR, 'kit_manifest.json'), 'utf8')) as {
      readonly meshes: readonly { readonly name: string }[]
    }
    const meshNames = new Set(manifest.meshes.map((m) => m.name))
    expect(meshNames.has('dtd_tree_ginkgo.glb')).toBe(true)
    expect(meshNames.has('cm_foliage_pine_ancient_a.glb')).toBe(true)
    expect(meshNames.has('gh_planter_willow.glb')).toBe(true)
    expect(meshNames.has('gh_planter_peach.glb')).toBe(true)
    expect(meshNames.has('gh_planter_pine.glb')).toBe(true)
    expect(meshNames.has('gh_corral_fence.glb')).toBe(true)
    expect(meshNames.has('gh_corral_post.glb')).toBe(true)
    expect(meshNames.has('gh_terrace_balustrade.glb')).toBe(true)
    expect(meshNames.has('gh_wall_corner_pier.glb')).toBe(true)
    expect(meshNames.has('gh_shophouse_1f_awning.glb')).toBe(true)
    expect(meshNames.has('gh_courtyard_house_1f.glb')).toBe(true)
    expect(meshNames.has('gh_stair_balustrade.glb')).toBe(false)
    expect(meshNames.has('gh_tree_planter_box.glb')).toBe(false)
    expect(meshNames.has('gh_weeping_willow.glb')).toBe(false)

    if (!hasSyncedBinaryAssets()) return

    const meshDir = path.join(CORE_KIT_DIR, 'meshes')
    const ghGlbs = fs.readdirSync(meshDir).filter((f) => /^gh_.*\.glb$/i.test(f)).sort()
    expect(ghGlbs.length).toBeGreaterThanOrEqual(41)

    let totalBytes = 0
    for (const fname of ghGlbs) {
      const fpath = path.join(meshDir, fname)
      totalBytes += fs.statSync(fpath).size
      const parsed = parseGlbVerticesAndBounds(fpath)
      expect(parsed.embeddedCount, `${fname} should externalize textures instead of embedding binary images`).toBe(0)
      for (const uri of parsed.uris) {
        expect(uri.startsWith('../textures/'), `${fname} texture URI (${uri}) must stay externalized`).toBe(true)
      }
      if (fname === 'gh_city_gatehouse.glb') {
        expect(parsed.maxYOutsideCenterX, 'Gatehouse side wing bastions must reach >=4.10m matching city walls').toBeGreaterThanOrEqual(4.1)
      }
    }
    expect(totalBytes).toBeLessThan(1200 * 1024)

    const landPath = path.join(GH_ZONE_DIR, 'landscape.glb')
    expect(fs.statSync(landPath).size).toBeLessThan(300 * 1024)
    const landBox = parseGlbVerticesAndBounds(landPath)
    expect(landBox.minX).toBeGreaterThanOrEqual(-49.0)
    expect(landBox.maxX).toBeLessThanOrEqual(49.0)

    const vistaPng = path.join(GH_ZONE_DIR, 'north_vista_parallax.png')
    expect(fs.existsSync(vistaPng)).toBe(true)
    expect(fs.readFileSync(vistaPng).subarray(0, 4).toString('hex')).toBe('89504e47')
  })

  it('enforces compact Co To walls (X=+-46, North Z=-24), 13-planter urban grid, zero south-avenue buildings, and camera/backdrop bounds', () => {
    const scene = ws3dWutongSceneSchema.parse(
      JSON.parse(fs.readFileSync(path.join(GH_ZONE_DIR, 'scene.json'), 'utf8')) as unknown,
    )

    const meshSlots = Object.keys(scene.meshes)
    expect(meshSlots.some((s) => /^dtd_tree_|^cm_foliage_|^cm_bamboo_/.test(s))).toBe(false)
    expect(meshSlots).not.toContain('gh_stair_balustrade')
    expect(meshSlots).not.toContain('gh_tree_planter_box')
    expect(meshSlots).not.toContain('gh_weeping_willow')
    expect(meshSlots).not.toContain('gh_shaolin_pavilion')
    expect(meshSlots).not.toContain('gh_beggar_alley_outpost')
    expect(meshSlots).not.toContain('gh_artisan_workshop')

    const allWallActors = [
      ...scene.staticActors.map((a) => ({ id: a.id, pos: a.pos })),
      ...scene.instancedBatches.flatMap((b) =>
        b.transforms.map((t, idx) => ({ id: `${b.meshSlot}_${idx}`, pos: [t[0], t[1], t[2]] as const })),
      ),
    ]
    expect(scene.staticActors.some((a) => /^(Shaolin_|Beggar_|Forge_|Mansion_|Shrine_)/.test(a.id))).toBe(false)
    const westGate = scene.staticActors.find((a) => a.id === 'Gate_West')
    const eastGate = scene.staticActors.find((a) => a.id === 'Gate_East')
    expect(westGate?.pos[0]).toBeCloseTo(-46.0, 1)
    expect(eastGate?.pos[0]).toBeCloseTo(46.0, 1)

    const cityWalls = [
      ...scene.staticActors.filter((a) => a.meshSlot === 'gh_city_wall_segment').map((a) => a.pos),
      ...scene.instancedBatches
        .filter((b) => b.meshSlot === 'gh_city_wall_segment')
        .flatMap((b) => b.transforms.map((t) => [t[0], t[1], t[2]] as const)),
    ]
    expect(cityWalls.some((pos) => Math.abs(pos[0] + 46.0) <= 0.15)).toBe(true)
    expect(cityWalls.some((pos) => Math.abs(pos[0] - 46.0) <= 0.15)).toBe(true)
    expect(cityWalls.some((pos) => Math.abs(pos[2] + 24.0) <= 0.15)).toBe(true)
    expect(cityWalls.some((pos) => Math.abs(pos[0]) >= 48.0)).toBe(false)
    expect(allWallActors.some((a) => /^Ext_/.test(a.id))).toBe(false)

    const buildingSlots = new Set([
      'gh_lakeside_teahouse',
      'gh_merchant_guild_hall',
      'gh_relay_horse_stable',
      'gh_shophouse_2f',
      'gh_shophouse_1f',
      'gh_shophouse_1f_awning',
      'gh_courtyard_house_1f',
      'gh_breakthrough_pavilion',
      'gh_ferry_pavilion',
    ])
    const southBuildings = scene.staticActors.filter(
      (a) => buildingSlots.has(a.meshSlot) && a.pos[2] > 3.6 && a.id !== 'Ferry_Dock_Pavilion',
    )
    expect(southBuildings).toHaveLength(0)

    const treePositions: Array<{ readonly slot: string; readonly wx: number; readonly wz: number; readonly yaw: number }> = []
    for (const batch of scene.instancedBatches) {
      if (batch.meshSlot === 'gh_potted_greenery') {
        for (const tr of batch.transforms) {
          const yaw = 2 * Math.atan2(tr[4], tr[6])
          expect(Math.abs(yaw), `Potted bonsai ${batch.meshSlot} must stay front-facing yaw=0`).toBeLessThanOrEqual(1e-4)
        }
      }
      if (!batch.meshSlot.startsWith('gh_planter_')) continue
      for (const tr of batch.transforms) {
        const yaw = 2 * Math.atan2(tr[4], tr[6])
        treePositions.push({ slot: batch.meshSlot, wx: tr[0], wz: tr[2], yaw })
      }
    }
    for (const actor of scene.staticActors) {
      if (!actor.meshSlot.startsWith('gh_planter_')) continue
      const yaw = 2 * Math.atan2(actor.quat[1], actor.quat[3])
      treePositions.push({ slot: actor.meshSlot, wx: actor.pos[0], wz: actor.pos[2], yaw })
    }
    expect(treePositions).toHaveLength(13)
    for (let i = 0; i < treePositions.length; i += 1) {
      const a = treePositions[i]!
      expect(['gh_planter_willow', 'gh_planter_peach', 'gh_planter_pine']).toContain(a.slot)
      expect(Math.abs(a.yaw), `Tree planter #${i} (${a.slot}) must be strictly orthogonal yaw=0`).toBeLessThanOrEqual(1e-4)
      for (let j = i + 1; j < treePositions.length; j += 1) {
        const b = treePositions[j]!
        expect(Math.hypot(a.wx - b.wx, a.wz - b.wz), `Trees ${i} and ${j} too close`).toBeGreaterThanOrEqual(4.0)
      }
    }

    const ghRoute = getProtoZoneRoute('town_gia_hung')
    const dtdRoute = getProtoZoneRoute('tieu_vien_gia_vien')
    expect(ghRoute?.biomeTheme.cameraBoundsM).toEqual({
      minX: -45.5,
      maxX: 45.5,
      minZ: -21.0,
      maxZ: 15.0,
    })
    expect(ghRoute?.biomeTheme.northParallaxBackdrop?.texture).toBe('north_vista_parallax.png')
    expect(ghRoute?.biomeTheme.northParallaxBackdrop?.zM).toBeCloseTo(-35.0, 2)
    expect(dtdRoute?.biomeTheme.cameraBoundsM).toEqual({
      minX: -48,
      maxX: 51,
      minZ: -36,
      maxZ: 38,
    })
    expect(dtdRoute?.biomeTheme.northParallaxBackdrop).toBeUndefined()
  })

  it('enforces non-walkable balustrades and >= 0.75m South-face collision clearance against real 3D GLBs', () => {
    if (!getWorldZone(GIA_HUNG_TOWN_DEF.id)) {
      registerProductionZone(GIA_HUNG_TOWN_DEF, GIA_HUNG_ZONE_GROUND_MANIFEST)
    }
    const scene = ws3dWutongSceneSchema.parse(
      JSON.parse(fs.readFileSync(path.join(GH_ZONE_DIR, 'scene.json'), 'utf8')) as unknown,
    )
    const hf = new Ws3dHeightfield(
      ws3dHeightfieldSchema.parse(
        JSON.parse(fs.readFileSync(path.join(GH_ZONE_DIR, scene.landscape.heightfieldUrl), 'utf8')) as unknown,
      ),
    )
    const mapper = createProtoCoordMapper(scene, GIA_HUNG_TOWN_DEF)

    expect(isProtoActorWalkableSurface('gh_terrace_balustrade', 'wall_fence')).toBe(false)
    expect(isProtoActorWalkableSurface('gh_stone_balustrade', 'wall_fence')).toBe(false)

    if (!hasSyncedBinaryAssets()) return

    const meshBounds = new Map<string, ParsedGlbBox>()
    const getGlbBox = (meshSlot: string): ParsedGlbBox => {
      let cached = meshBounds.get(meshSlot)
      if (!cached) {
        const def = scene.meshes[meshSlot]!
        cached = parseGlbVerticesAndBounds(path.join(CORE_KIT_DIR, def.glb))
        meshBounds.set(meshSlot, cached)
      }
      return cached
    }

    const tallCheckSlots = new Set([
      'gh_wall_corner_pier',
      'gh_shophouse_2f',
      'gh_shophouse_1f',
      'gh_shophouse_1f_awning',
      'gh_courtyard_house_1f',
      'gh_lakeside_teahouse',
      'gh_merchant_guild_hall',
      'gh_relay_horse_stable',
      'gh_terrace_balustrade',
      'gh_stone_balustrade',
    ])

    const placements = [
      ...scene.staticActors.map((a) => ({ id: a.id, slot: a.meshSlot, pos: a.pos, quat: a.quat, scale: a.scale })),
      ...scene.instancedBatches.flatMap((b) =>
        b.transforms.map((t, i) => ({
          id: `${b.meshSlot}_${i}`,
          slot: b.meshSlot,
          pos: [t[0], t[1], t[2]] as const,
          quat: [t[3], t[4], t[5], t[6]] as const,
          scale: [t[7], t[8], t[9]] as const,
        })),
      ),
    ]

    let checkedSouthFaces = 0
    for (const p of placements) {
      if (!tallCheckSlots.has(p.slot)) continue
      const b = getGlbBox(p.slot)
      // Sample left/right flanks away from centered doorways (x +- max(0.8, 0.3*spanX)) cleanly on axis-aligned walls/facades.
      const q = p.quat
      const yawAbs = Math.abs(Math.atan2(2 * (q[3] * q[1] + q[0] * q[2]), 1 - 2 * (q[1] * q[1] + q[2] * q[2])))
      if (yawAbs > 0.05 && Math.abs(yawAbs - Math.PI) > 0.05) continue
      const flip = yawAbs > Math.PI * 0.5 ? -1 : 1
      const localMaxZ = flip > 0 ? b.maxZ * p.scale[2] : -b.minZ * p.scale[2]
      const worldMaxZ = p.pos[2] + localMaxZ
      const halfW = ((b.maxX - b.minX) * 0.5) * p.scale[0]
      const probeXs = p.slot.includes('courtyard_wall') || p.slot.includes('balustrade') || p.slot.includes('pier')
        ? [p.pos[0]]
        : [p.pos[0] - Math.max(0.8, halfW * 0.65), p.pos[0] + Math.max(0.8, halfW * 0.65)]

      for (const px of probeXs) {
        const zCheck = worldMaxZ + 0.55
        if (zCheck >= scene.anchors.playableBoundsM.maxZ - 0.5) continue
        checkedSouthFaces += 1
        expect(
          hf.isWalkable(px, zCheck),
          `${p.id} (${p.slot}) South probe (${px.toFixed(2)}, ${zCheck.toFixed(2)}) must block in 0.25m heightfield for >=0.75m clearance`,
        ).toBe(false)
        const core = mapper.worldXZToCore(px, zCheck)
        expect(
          isZonePointBlocked(GIA_HUNG_TOWN_DEF, core.x, core.y),
          `${p.id} (${p.slot}) South probe (${px.toFixed(2)}, ${zCheck.toFixed(2)}) must block in bundle`,
        ).toBe(true)
      }
    }
    expect(checkedSouthFaces).toBeGreaterThan(20)
  })

  it('seals West/East gate outer corridors past +-46.8m while keeping portals walkable', () => {
    const scene = ws3dWutongSceneSchema.parse(
      JSON.parse(fs.readFileSync(path.join(GH_ZONE_DIR, 'scene.json'), 'utf8')) as unknown,
    )
    if (!getWorldZone(GIA_HUNG_TOWN_DEF.id)) {
      registerProductionZone(GIA_HUNG_TOWN_DEF, GIA_HUNG_ZONE_GROUND_MANIFEST)
    }
    const mapper = createProtoCoordMapper(scene, GIA_HUNG_TOWN_DEF)
    const hf = new Ws3dHeightfield(
      ws3dHeightfieldSchema.parse(JSON.parse(fs.readFileSync(path.join(GH_ZONE_DIR, 'heightfield.json'), 'utf8')) as unknown),
    )
    expect(hf.isWalkable(-46.3, 6.9)).toBe(true)
    expect(hf.isWalkable(46.3, 6.9)).toBe(true)
    expect(hf.isWalkable(-47.2, 6.9)).toBe(false)
    expect(hf.isWalkable(47.2, 6.9)).toBe(false)

    const westPortalCore = mapper.worldXZToCore(-45.2, 6.9)
    const eastPortalCore = mapper.worldXZToCore(45.2, 6.9)
    const westOutCore = mapper.worldXZToCore(-47.2, 6.9)
    const eastOutCore = mapper.worldXZToCore(47.2, 6.9)
    expect(isZonePointBlocked(GIA_HUNG_TOWN_DEF, westPortalCore.x, westPortalCore.y)).toBe(false)
    expect(isZonePointBlocked(GIA_HUNG_TOWN_DEF, eastPortalCore.x, eastPortalCore.y)).toBe(false)
    expect(isZonePointBlocked(GIA_HUNG_TOWN_DEF, westOutCore.x, westOutCore.y)).toBe(true)
    expect(isZonePointBlocked(GIA_HUNG_TOWN_DEF, eastOutCore.x, eastOutCore.y)).toBe(true)
  })

  it('guards Jade X-Ray shader clip-Z bias and prevents false back-wall head occlusion', () => {
    const mat = createRig2dJadeXrayMaterial(new THREE.Texture())
    expect(mat.depthFunc).toBe(THREE.GreaterDepth)
    expect(mat.vertexShader).toContain('modelViewMatrix * vec4(position, 1.0)')
    expect(mat.vertexShader).toContain('clipPos.z -=')
    mat.dispose()

    const wallGeo = new THREE.BoxGeometry(8, 4.2, 1.2)
    const wallMesh = new THREE.Mesh(wallGeo, new THREE.MeshBasicMaterial())
    wallMesh.position.set(0, 2.1, -38.6)
    wallMesh.updateMatrixWorld(true)
    const raycaster = new THREE.Raycaster()
    const tmpDir = new THREE.Vector3()
    const tmpStart = new THREE.Vector3()
    const tmpEnd = new THREE.Vector3()
    // Hero standing unoccluded South of Wall_North with camera South looking North
    const camPos = new THREE.Vector3(0, 12.6, -7.0)
    expect(probeWs3dHeadSilhouette([wallMesh], raycaster, tmpDir, tmpStart, tmpEnd, camPos, new THREE.Vector3(0, 0, -37.2))).toBe(false)
    // Hero standing behind wall from camera POV triggers head silhouette
    expect(probeWs3dHeadSilhouette([wallMesh], raycaster, tmpDir, tmpStart, tmpEnd, camPos, new THREE.Vector3(0, 0, -40.5))).toBe(true)
    wallGeo.dispose()
    wallMesh.material.dispose()
  })

  it('enforces single front-facing Wandering Sword tree cutouts and zero wall/pier/corral/terrace gaps', () => {
    const scene = ws3dWutongSceneSchema.parse(
      JSON.parse(fs.readFileSync(path.join(GH_ZONE_DIR, 'scene.json'), 'utf8')) as unknown,
    )
    if (!hasSyncedBinaryAssets()) return

    const meshDir = path.join(CORE_KIT_DIR, 'meshes')
    for (const fname of ['gh_planter_willow.glb', 'gh_planter_peach.glb', 'gh_planter_pine.glb', 'gh_potted_greenery.glb']) {
      const parsed = parseGlbVerticesAndBounds(path.join(meshDir, fname))
      expect(parsed.foliageMaxAbsZ, `${fname} foliage must lie on single front-facing z=0 plane (0 crossed cards)`).toBeLessThanOrEqual(1e-3)
      expect(parsed.materialNames.some((n) => /canopy/i.test(n)), `${fname} still contains legacy crossed canopy material`).toBe(false)
      const folEntry = Object.entries(parsed.materialBounds).find(([m]) => /(tree|bonsai)/i.test(m))
      expect(folEntry, `${fname} missing foliage sub-material`).toBeDefined()
      const folTexUri = parsed.uris.find((u) => /(tree|bonsai)/i.test(u))
      expect(folTexUri, `${fname} missing foliage texture URI`).toBeDefined()
      const pngHdr = fs.readFileSync(path.join(meshDir, folTexUri!)).subarray(0, 24)
      const texW = pngHdr.readUInt32BE(16)
      const folWidthM = folEntry![1].maxX - folEntry![1].minX
      const folTpm = texW / Math.max(0.01, folWidthM)
      expect(folTpm, `${fname} foliage TPM ${folTpm.toFixed(1)} out of [12, 65]`).toBeGreaterThanOrEqual(12)
      expect(folTpm, `${fname} foliage TPM ${folTpm.toFixed(1)} out of [12, 65]`).toBeLessThanOrEqual(65)
      if (fname.startsWith('gh_planter_')) {
        const curb = parsed.materialBounds.mat_gh_seawall
        expect(curb, `${fname} missing mat_gh_seawall curb`).toBeDefined()
        expect(curb!.maxX - curb!.minX).toBeCloseTo(1.84, 2)
        expect(curb!.maxZ - curb!.minZ).toBeCloseTo(1.84, 2)
      }
    }

    const boxByActorId = new Map<string, { readonly all: Box3Bounds; readonly mats: Readonly<Record<string, Box3Bounds>> }>()
    const parsedCache = new Map<string, ParsedGlbBox>()
    for (const actor of scene.staticActors) {
      const def = scene.meshes[actor.meshSlot]
      if (!def) continue
      let parsed = parsedCache.get(actor.meshSlot)
      if (!parsed) {
        parsed = parseGlbVerticesAndBounds(path.join(CORE_KIT_DIR, def.glb))
        parsedCache.set(actor.meshSlot, parsed)
      }
      const mats: Record<string, Box3Bounds> = {}
      for (const [mname, mb] of Object.entries(parsed.materialBounds)) {
        mats[mname] = transformBox3(mb, actor.pos, actor.quat, actor.scale)
      }
      boxByActorId.set(actor.id, { all: transformBox3(parsed, actor.pos, actor.quat, actor.scale), mats })
    }

    const assertJunctionGap = (
      aId: string,
      bId: string,
      axis: 'x' | 'z',
      matA: string,
      matB: string,
      capCheck?: readonly [number, number],
      maxGapM = 0.015,
    ) => {
      const a = boxByActorId.get(aId)
      const b = boxByActorId.get(bId)
      expect(a, `Missing actor ${aId}`).toBeDefined()
      expect(b, `Missing actor ${bId}`).toBeDefined()
      const ba = a!.mats[matA]
      const bb = b!.mats[matB]
      expect(ba, `Missing ${matA} on ${aId}`).toBeDefined()
      expect(bb, `Missing ${matB} on ${bId}`).toBeDefined()
      const gap = axis === 'x' ? Math.max(ba!.minX - bb!.maxX, bb!.minX - ba!.maxX) : Math.max(ba!.minZ - bb!.maxZ, bb!.minZ - ba!.maxZ)
      expect(gap, `Junction ${aId} <-> ${bId} (${axis}/${matA}->${matB}) gap ${gap.toFixed(4)}m > ${maxGapM}m`).toBeLessThanOrEqual(maxGapM)
      if (capCheck) {
        const capDiff = b!.all.maxY - a!.all.maxY
        expect(capDiff, `Cap height diff ${bId} - ${aId} = ${capDiff.toFixed(4)}m`).toBeGreaterThanOrEqual(capCheck[0])
        expect(capDiff, `Cap height diff ${bId} - ${aId} = ${capDiff.toFixed(4)}m`).toBeLessThanOrEqual(capCheck[1])
      }
    }

    // Corral post-to-rail & plinth corner joins
    assertJunctionGap('Corral_Fence_W_1', 'Corral_Post_N', 'z', 'mat_gh_timber', 'mat_gh_timber')
    assertJunctionGap('Corral_Fence_W_2', 'Corral_Post_Corner', 'z', 'mat_gh_timber', 'mat_gh_timber')
    assertJunctionGap('Corral_Fence_W_2', 'Corral_Post_Corner', 'z', 'mat_gh_seawall', 'mat_gh_seawall')
    assertJunctionGap('Corral_Fence_S_1', 'Corral_Post_Corner', 'x', 'mat_gh_timber', 'mat_gh_timber')
    assertJunctionGap('Corral_Fence_S_1', 'Corral_Post_Corner', 'x', 'mat_gh_seawall', 'mat_gh_seawall')
    assertJunctionGap('Corral_Fence_S_2', 'Corral_Post_E', 'x', 'mat_gh_timber', 'mat_gh_timber')

    // North Terrace balustrade-to-stair (0.030m Round-1 step curb offset) & ALL 6 pier joins (<=0.015m)
    assertJunctionGap('Terrace_Rail_South_L_1', 'Stair_Balustrade_L', 'x', 'mat_gh_seawall', 'mat_gh_seawall', undefined, 0.035)
    assertJunctionGap('Terrace_Rail_South_L_1', 'Stair_Balustrade_L', 'x', 'mat_gh_bluestone', 'mat_gh_bluestone', undefined, 0.035)
    assertJunctionGap('Terrace_Rail_South_R_1', 'Stair_Balustrade_R', 'x', 'mat_gh_seawall', 'mat_gh_seawall', undefined, 0.035)
    assertJunctionGap('Terrace_Rail_South_R_1', 'Stair_Balustrade_R', 'x', 'mat_gh_bluestone', 'mat_gh_bluestone', undefined, 0.035)
    const terracePierJoins: ReadonlyArray<readonly [string, string, 'x' | 'z']> = [
      ['Terrace_Rail_West_1', 'Terrace_Pier_NW', 'z'],
      ['Terrace_Rail_North_L_1', 'Terrace_Pier_NW', 'x'],
      ['Terrace_Rail_East_1', 'Terrace_Pier_NE', 'z'],
      ['Terrace_Rail_North_R_1', 'Terrace_Pier_NE', 'x'],
      ['Terrace_Rail_North_L_1', 'Terrace_Pier_NL', 'x'],
      ['Terrace_Rail_North_C_1', 'Terrace_Pier_NL', 'x'],
      ['Terrace_Rail_North_C_2', 'Terrace_Pier_NR', 'x'],
      ['Terrace_Rail_North_R_1', 'Terrace_Pier_NR', 'x'],
      ['Terrace_Rail_South_L_1', 'Terrace_Pier_SW', 'x'],
      ['Terrace_Rail_West_3', 'Terrace_Pier_SW', 'z'],
      ['Terrace_Rail_South_R_1', 'Terrace_Pier_SE', 'x'],
      ['Terrace_Rail_East_3', 'Terrace_Pier_SE', 'z'],
    ]
    for (const [rId, pId, axis] of terracePierJoins) {
      assertJunctionGap(rId, pId, axis, 'mat_gh_seawall', 'mat_gh_seawall')
      assertJunctionGap(rId, pId, axis, 'mat_gh_bluestone', 'mat_gh_plaster')
    }

    // Direct Doorway Clear Zone check on scene.json (0 props/stalls/trees obstructing entrance fwd [0.05..3.60], |lat|<=1.60)
    const doorwaySpansBySlot: Readonly<Record<string, ReadonlyArray<readonly [number, number, number, number]>>> = {
      gh_lakeside_teahouse: [[0.0, 3.3, 0.0, 1.0]],
      gh_merchant_guild_hall: [[0.0, 3.4, 0.0, 1.0]],
      gh_relay_horse_stable: [[3.1, 2.7, 0.0, 1.0]],
      gh_shophouse_2f: [[-1.7, 2.7, 0.0, 1.0]],
      gh_shophouse_1f: [[1.3, 2.5, 0.0, 1.0]],
      gh_shophouse_1f_awning: [[0.0, 2.5, 0.0, 1.0]],
      gh_courtyard_house_1f: [[-0.8, 2.5, 0.0, 1.0], [2.4, 2.5, 0.0, 1.0]],
      gh_breakthrough_pavilion: [[0.0, 2.6, 0.0, 1.0]],
      gh_ferry_pavilion: [[0.0, 1.6, 0.0, 1.0], [0.0, -1.6, 0.0, -1.0]],
    }
    const flatGroundSlots = new Set(['cm_herb_plot_bed', 'cm_lotus_pad_and_bloom', 'dtd_shore_reeds'])
    const solidObjects: Array<{ readonly id: string; readonly ownerId: string; readonly y: number; readonly box: Box3Bounds }> = []
    for (const a of scene.staticActors) {
      if (flatGroundSlots.has(a.meshSlot)) continue
      const parsed = parsedCache.get(a.meshSlot) ?? parseGlbVerticesAndBounds(path.join(CORE_KIT_DIR, scene.meshes[a.meshSlot]!.glb))
      parsedCache.set(a.meshSlot, parsed)
      const localGround = parsed.groundBounds ?? parsed
      solidObjects.push({ id: a.id, ownerId: a.id, y: a.pos[1], box: transformBox3(localGround, a.pos, a.quat, a.scale) })
    }
    for (const b of scene.instancedBatches) {
      if (flatGroundSlots.has(b.meshSlot)) continue
      const parsed = parsedCache.get(b.meshSlot) ?? parseGlbVerticesAndBounds(path.join(CORE_KIT_DIR, scene.meshes[b.meshSlot]!.glb))
      parsedCache.set(b.meshSlot, parsed)
      const localGround = parsed.groundBounds ?? parsed
      b.transforms.forEach((tr, idx) => {
        solidObjects.push({
          id: `${b.meshSlot}_${idx}`,
          ownerId: `${b.meshSlot}_${idx}`,
          y: tr[1],
          box: transformBox3(localGround, [tr[0], tr[1], tr[2]], [tr[3], tr[4], tr[5], tr[6]], [tr[7], tr[8], tr[9]]),
        })
      })
    }
    const doorwayIntruders: string[] = []
    for (const actor of scene.staticActors) {
      const spans = doorwaySpansBySlot[actor.meshSlot]
      if (!spans) continue
      for (const [lx, lz, flx, flz] of spans) {
        const [dlx, , dlz] = rotateByQuat(lx * actor.scale[0], 0, lz * actor.scale[2], actor.quat)
        const [fx, , fz] = rotateByQuat(flx, 0, flz, actor.quat)
        const fLen = Math.max(1e-6, Math.hypot(fx, fz))
        const fwdX = fx / fLen
        const fwdZ = fz / fLen
        const latX = -fwdZ
        const latZ = fwdX
        const dwx = actor.pos[0] + dlx
        const dwz = actor.pos[2] + dlz
        const effFwdM = actor.id === 'Ferry_Dock_Pavilion' && fwdZ > 0.5 ? Math.min(3.6, Math.max(0.05, 13.55 - dwz)) : 3.6
        for (const s of solidObjects) {
          if (s.ownerId === actor.id || Math.abs(s.y - actor.pos[1]) > 0.4) continue
          let hit = false
          for (let fi = 0; fi <= 16 && !hit; fi += 1) {
            const fv = 0.05 + (effFwdM - 0.05) * (fi / 16)
            for (let li = 0; li <= 12; li += 1) {
              const lv = -1.6 + 3.2 * (li / 12)
              const px = dwx + fv * fwdX + lv * latX
              const pz = dwz + fv * fwdZ + lv * latZ
              if (px > s.box.minX + 1e-3 && px < s.box.maxX - 1e-3 && pz > s.box.minZ + 1e-3 && pz < s.box.maxZ - 1e-3) {
                hit = true
                break
              }
            }
          }
          for (let xi = 0; xi <= 4 && !hit; xi += 1) {
            const sx = s.box.minX + (s.box.maxX - s.box.minX) * (xi / 4)
            for (let zi = 0; zi <= 4; zi += 1) {
              const sz = s.box.minZ + (s.box.maxZ - s.box.minZ) * (zi / 4)
              const dx = sx - dwx
              const dz = sz - dwz
              const fv = dx * fwdX + dz * fwdZ
              const lv = dx * latX + dz * latZ
              if (fv > 0.05 && fv < effFwdM && Math.abs(lv) < 1.6) {
                hit = true
                break
              }
            }
          }
          if (hit) doorwayIntruders.push(`${actor.id}->${s.id}`)
        }
      }
    }
    expect(doorwayIntruders, `Doorway intruders detected: ${doorwayIntruders.join(', ')}`).toEqual([])
  })

  it('enables four seasons and resolves deciduous leaf anchors in Lac Duong and Hac Thuy', () => {
    for (const zid of ['town_lac_duong', 'town_hac_thuy']) {
      const route = getProtoZoneRoute(zid)
      expect(route?.biomeTheme.enableFourSeasons).toBe(true)
      const scPath = path.join(PROJECT_ROOT, 'public', route!.sceneDir, route!.sceneFile)
      const parsed = ws3dWutongSceneSchema.parse(JSON.parse(fs.readFileSync(scPath, 'utf8')) as unknown)
      const anchors = collectDeciduousTreeAnchors(parsed)
      expect(anchors.length).toBeGreaterThan(0)
    }
  })

  it('guards solid Song-Ming awnings, native WS tree cutouts & low soil beds, central stone removal, high-contrast avenue, and Pavilion-to-Pier alignment', () => {
    const scene = ws3dWutongSceneSchema.parse(
      JSON.parse(fs.readFileSync(path.join(GH_ZONE_DIR, 'scene.json'), 'utf8')) as unknown,
    )
    const hf = new Ws3dHeightfield(
      ws3dHeightfieldSchema.parse(
        JSON.parse(fs.readFileSync(path.join(GH_ZONE_DIR, scene.landscape.heightfieldUrl), 'utf8')) as unknown,
      ),
    )

    // 1. Both central stones removed while West Relay Monument stays intact
    const actorIds = new Set(scene.staticActors.map((a) => a.id))
    expect(actorIds.has('Stele_Breakthrough_Sword')).toBe(false)
    expect(actorIds.has('Earth_Courtyard_Rockery')).toBe(false)
    expect(actorIds.has('Stele_Relay_Monument')).toBe(true)

    // 2. Ferry_Dock_Pavilion overlooks seawall & walkable inverted-L pier at X=0.0 -> east wing X<=15.0
    if (!getWorldZone(GIA_HUNG_TOWN_DEF.id)) {
      registerProductionZone(GIA_HUNG_TOWN_DEF, GIA_HUNG_ZONE_GROUND_MANIFEST)
    }
    const mapper = createProtoCoordMapper(scene, GIA_HUNG_TOWN_DEF)
    const ferryPav = scene.staticActors.find((a) => a.id === 'Ferry_Dock_Pavilion')
    expect(ferryPav).toBeDefined()
    expect(ferryPav!.pos[0]).toBeCloseTo(0.0, 2)
    expect(ferryPav!.pos[2]).toBeCloseTo(12.0, 2)
    for (const wzWalk of [10.5, 12.5, 14.2, 17.5, 19.3]) {
      expect(hf.isWalkable(0.0, wzWalk), `Harbor spine (0.0, ${wzWalk}) must be walkable`).toBe(true)
      const c = mapper.worldXZToCore(0.0, wzWalk)
      expect(isZonePointBlocked(GIA_HUNG_TOWN_DEF, c.x, c.y), `Harbor spine bundle (0.0, ${wzWalk}) blocked`).toBe(false)
    }
    for (const wxWing of [0.0, 5.0, 12.0]) {
      expect(hf.isWalkable(wxWing, 19.3), `East L-pier wing (${wxWing}, 19.3) must be walkable`).toBe(true)
    }
    const southWater = scene.waterPlanes.find((w) => w.id === 'water_south_lake')
    expect(southWater).toBeDefined()
    expect(southWater!.useDepthMap).toBe(true)
    expect(southWater!.center[2] - southWater!.size[1] / 2).toBeCloseTo(14.0, 2)
    expect(southWater!.center[2] + southWater!.size[1] / 2).toBeCloseTo(25.0, 2)
    expect(hf.isWalkable(-20, 14.5)).toBe(false)
    expect(hf.isWalkable(25, 14.5)).toBe(false)
    expect(isZonePointBlocked(GIA_HUNG_TOWN_DEF, 865, 733)).toBe(false)
    expect(GIA_HUNG_TOWN_DEF.relayStations[0]?.position).toEqual({ x: 534, y: 1118 })
    for (let py = 1118; py <= 1215; py += 24) {
      expect(isZonePointBlocked(GIA_HUNG_TOWN_DEF, 534, py), `West Gate Relay exit (534, ${py}) blocked`).toBe(false)
    }
    for (let py = 850; py <= 1210; py += 40) {
      expect(isZonePointBlocked(GIA_HUNG_TOWN_DEF, 814, py), `ave_west_relay_alley (814, ${py}) blocked`).toBe(false)
    }
    for (let px = 814; px >= 129; px -= 60) {
      expect(isZonePointBlocked(GIA_HUNG_TOWN_DEF, px, 1215), `West avenue (${px}, 1215) blocked`).toBe(false)
    }
    expect(isZonePointBlocked(GIA_HUNG_TOWN_DEF, 129, 1230)).toBe(false)

    const maxContiguousSpanZ = (wx: number, zLo: number, zHi: number): readonly [number, readonly [number, number] | null] => {
      let bestHf = 0; let bestBundle = 0
      let hfStart: number | null = null; let bestHfSpan: readonly [number, number] | null = null
      let bStart: number | null = null
      for (let wz = zLo; wz <= zHi + 1e-6; wz += 0.25) {
        const z = Math.round(wz * 100) / 100
        if (hf.isWalkable(wx, z)) {
          if (hfStart === null) hfStart = z
        } else if (hfStart !== null) {
          const len = z - 0.25 - hfStart
          if (len > bestHf) { bestHf = len; bestHfSpan = [hfStart, z - 0.25] }
          hfStart = null
        }
        const c = mapper.worldXZToCore(wx, z)
        if (!isZonePointBlocked(GIA_HUNG_TOWN_DEF, c.x, c.y)) {
          if (bStart === null) bStart = z
        } else if (bStart !== null) {
          bestBundle = Math.max(bestBundle, z - 0.25 - bStart)
          bStart = null
        }
      }
      if (hfStart !== null) {
        const len = zHi - hfStart
        if (len > bestHf) { bestHf = len; bestHfSpan = [hfStart, zHi] }
      }
      if (bStart !== null) bestBundle = Math.max(bestBundle, zHi - bStart)
      return [Math.min(bestHf, bestBundle), bestHfSpan] as const
    }

    const maxContiguousSpanX = (wz: number, xLo: number, xHi: number): number => {
      let bestHf = 0; let bestBundle = 0
      let hfStart: number | null = null; let bStart: number | null = null
      for (let wx = xLo; wx <= xHi + 1e-6; wx += 0.25) {
        const x = Math.round(wx * 100) / 100
        if (hf.isWalkable(x, wz)) {
          if (hfStart === null) hfStart = x
        } else if (hfStart !== null) {
          bestHf = Math.max(bestHf, x - 0.25 - hfStart)
          hfStart = null
        }
        const c = mapper.worldXZToCore(x, wz)
        if (!isZonePointBlocked(GIA_HUNG_TOWN_DEF, c.x, c.y)) {
          if (bStart === null) bStart = x
        } else if (bStart !== null) {
          bestBundle = Math.max(bestBundle, x - 0.25 - bStart)
          bStart = null
        }
      }
      if (hfStart !== null) bestHf = Math.max(bestHf, xHi - hfStart)
      if (bStart !== null) bestBundle = Math.max(bestBundle, xHi - bStart)
      return Math.min(bestHf, bestBundle)
    }

    // Continuous >= 2.0m back corridors and avenue entry alleys clear of obstacles in both heightfield & bundle
    for (const [label, xLo, xHi, zLo, zHi] of [
      ['west_back_corridor', -43.0, -10.5, -12.5, -6.5],
      ['east_back_corridor', 10.0, 42.5, -12.5, -5.8],
    ] as const) {
      let prevSpan: readonly [number, number] | null = null
      for (let wx = xLo; wx <= xHi + 1e-6; wx += 0.5) {
        const [spanM, spanRng] = maxContiguousSpanZ(wx, zLo, zHi)
        expect(spanM, `${label} @ wx=${wx} must be >= 2.0m in both heightfield and bundle`).toBeGreaterThanOrEqual(2.0)
        expect(spanRng).not.toBeNull()
        if (prevSpan !== null && spanRng !== null) {
          const overlapM = Math.min(prevSpan[1], spanRng[1]) - Math.max(prevSpan[0], spanRng[0])
          expect(overlapM, `${label} @ wx=${wx} adjacent corridor overlap < 1.25m`).toBeGreaterThanOrEqual(1.25)
        }
        prevSpan = spanRng
      }
    }
    for (const [label, zLo, zHi, xLo, xHi] of [
      ['west_alley_entry', -10.25, 5.75, -32.2, -28.4],
      ['east_alley_entry', -9.25, 5.75, 24.0, 27.8],
    ] as const) {
      for (let wz = zLo; wz <= zHi + 1e-6; wz += 0.5) {
        const spanM = maxContiguousSpanX(wz, xLo, xHi)
        expect(spanM, `${label} @ wz=${wz} must be >= 2.0m in both heightfield and bundle`).toBeGreaterThanOrEqual(2.0)
      }
    }
    const polyAabb = (poly: { readonly points: readonly (readonly [number, number])[] }) => {
      const xs = poly.points.map((p) => p[0])
      const ys = poly.points.map((p) => p[1])
      return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }
    }
    const relayStelePoly = GIA_HUNG_ZONE_GROUND_MANIFEST.walkableObstacles.find((o) => o.id === 'actor_Stele_Relay_Monument')
    const relayLanternPoly = GIA_HUNG_ZONE_GROUND_MANIFEST.walkableObstacles.find((o) => o.id === 'inst_gh_lantern_pole_1')
    expect(relayStelePoly).toBeDefined()
    expect(relayLanternPoly).toBeDefined()
    const steleBox = polyAabb(relayStelePoly!)
    const lanternBox = polyAabb(relayLanternPoly!)
    const steleLanternOverlapX = Math.min(steleBox.x1, lanternBox.x1) - Math.max(steleBox.x0, lanternBox.x0)
    const steleLanternOverlapY = Math.min(steleBox.y1, lanternBox.y1) - Math.max(steleBox.y0, lanternBox.y0)
    expect(steleLanternOverlapX > 0 && steleLanternOverlapY > 0, 'Stele_Relay_Monument and Lantern_Teahouse_E colliders must not overlap').toBe(false)

    if (!hasSyncedBinaryAssets()) return

    // 3. Low bluestone planter curb (<= 0.17m) + soil mound crown above foliage root base (sunk roots!)
    const meshDir = path.join(CORE_KIT_DIR, 'meshes')
    for (const fname of ['gh_planter_willow.glb', 'gh_planter_peach.glb', 'gh_planter_pine.glb']) {
      const parsed = parseGlbVerticesAndBounds(path.join(meshDir, fname))
      const curb = parsed.materialBounds.mat_gh_seawall!
      const soil = parsed.materialBounds.mat_gh_soil!
      const folEntry = Object.entries(parsed.materialBounds).find(([m]) => /tree/i.test(m))!
      expect(curb.maxY, `${fname} curb must stay low (<=0.17m)`).toBeLessThanOrEqual(0.17)
      expect(soil.maxY, `${fname} soil mound must bury tree root base by >=0.04m`).toBeGreaterThanOrEqual(folEntry[1].minY + 0.04)
    }

    // 4. High-contrast warm main avenue vs cool dark courtyard + stripe-free awnings + canopy cutouts
    const texDir = path.join(CORE_KIT_DIR, 'textures')
    const avePng = decodeSimplePngRgba(path.join(texDir, 'gh_bluestone_avenue.png'))
    const crtPng = decodeSimplePngRgba(path.join(texDir, 'gh_courtyard_slate.png'))
    const meanStats = (png: { readonly w: number; readonly h: number; readonly ch: number; readonly data: Uint8Array }) => {
      let r = 0; let b = 0; let l = 0
      const n = png.w * png.h
      for (let i = 0; i < n; i += 1) {
        const pr = png.data[i * png.ch]!; const pg = png.data[i * png.ch + 1]!; const pb = png.data[i * png.ch + 2]!
        r += pr; b += pb; l += 0.299 * pr + 0.587 * pg + 0.114 * pb
      }
      return { r: r / n, b: b / n, luma: l / n }
    }
    const aveStats = meanStats(avePng)
    const crtStats = meanStats(crtPng)
    expect(aveStats.luma).toBeGreaterThanOrEqual(124)
    expect(aveStats.luma).toBeLessThanOrEqual(148)
    expect(crtStats.luma).toBeGreaterThanOrEqual(86)
    expect(crtStats.luma).toBeLessThanOrEqual(108)
    expect(aveStats.luma - crtStats.luma).toBeGreaterThanOrEqual(30)
    expect(Math.abs(aveStats.r - aveStats.b)).toBeLessThanOrEqual(14)
    expect(Math.abs(crtStats.b - crtStats.r)).toBeLessThanOrEqual(14)

    const atlasPng = decodeSimplePngRgba(path.join(texDir, 'gh_market_props_atlas.png'))
    for (const [x0, x1] of [[0, 128], [128, 256]] as const) {
      let minCol = Infinity; let maxCol = -Infinity
      for (let x = x0; x < x1; x += 1) {
        let sum = 0
        for (let y = 68; y < 118; y += 1) {
          const idx = (y * atlasPng.w + x) * atlasPng.ch
          sum += 0.299 * atlasPng.data[idx]! + 0.587 * atlasPng.data[idx + 1]! + 0.114 * atlasPng.data[idx + 2]!
        }
        const mean = sum / 50
        if (mean < minCol) minCol = mean
        if (mean > maxCol) maxCol = mean
      }
      expect(maxCol - minCol).toBeLessThan(24)
    }

    for (const tName of ['gh_planter_willow_tree.png', 'gh_planter_peach_tree.png', 'gh_planter_pine_tree.png']) {
      const tp = decodeSimplePngRgba(path.join(texDir, tName))
      let minX = tp.w; let maxX = 0; let minY = tp.h; let maxY = 0
      for (let y = 0; y < tp.h; y += 1) {
        for (let x = 0; x < tp.w; x += 1) {
          if (tp.data[(y * tp.w + x) * 4 + 3]! > 0) {
            if (x < minX) minX = x; if (x > maxX) maxX = x
            if (y < minY) minY = y; if (y > maxY) maxY = y
          }
        }
      }
      const cy0 = minY + Math.floor(0.15 * (maxY - minY)); const cy1 = minY + Math.floor(0.60 * (maxY - minY))
      const cx0 = minX + Math.floor(0.18 * (maxX - minX)); const cx1 = minX + Math.floor(0.82 * (maxX - minX))
      let holes = 0; let total = 0
      for (let y = cy0; y < cy1; y += 1) {
        for (let x = cx0; x < cx1; x += 1) {
          total += 1
          if (tp.data[(y * tp.w + x) * 4 + 3]! === 0) holes += 1
        }
      }
      expect(holes / Math.max(1, total), `${tName} must preserve transparent interior canopy cutouts`).toBeGreaterThanOrEqual(0.01)
    }
  })

  it('enforces clean Inverted-T avenue/square, 10 asymmetric lanterns, 9 non-north Co To stalls, and differentiated houses', () => {
    if (hasSyncedBinaryAssets()) {
      const meshDir = path.join(CORE_KIT_DIR, 'meshes')
      expect(fs.readdirSync(meshDir).filter((f) => /^gh_.*\.glb$/i.test(f)).length).toBe(43)
      expect(fs.existsSync(path.join(CORE_KIT_DIR, 'textures', 'gh_coto_stall_goods.png'))).toBe(true)
    }

    const scene = ws3dWutongSceneSchema.parse(JSON.parse(fs.readFileSync(path.join(GH_ZONE_DIR, 'scene.json'), 'utf8')) as unknown)
    const allCoords = [...scene.staticActors.map((a) => a.pos), ...scene.instancedBatches.flatMap((b) => b.transforms.map((t) => [t[0], t[1], t[2]] as const))]
    expect(allCoords.filter(([x, , z]) => Math.abs(x) <= 44.0 && z >= 4.2 && z <= 9.6)).toHaveLength(0)
    expect(allCoords.filter(([x, , z]) => x >= -3.8 && x <= 3.8 && z >= -2.8 && z <= 11.0)).toHaveLength(0)

    const streetLanterns = scene.instancedBatches.filter((b) => b.meshSlot === 'gh_lantern_pole').flatMap((b) => b.transforms)
    expect(streetLanterns).toHaveLength(10)

    const stalls = scene.staticActors.filter((a) => /^gh_market_stall_/.test(a.meshSlot))
    expect(stalls).toHaveLength(9)
    expect(new Set(stalls.map((s) => s.meshSlot)).size).toBe(6)
    for (const s of stalls) {
      const yaw = 2 * Math.atan2(s.quat[1], s.quat[3])
      if (s.pos[2] > 10.6) {
        expect(Math.cos(yaw), `South Promenade stall ${s.id} must face north into Main Avenue`).toBeLessThanOrEqual(-0.95)
      } else {
        expect(Math.cos(yaw), `North/Square stall ${s.id} cannot face north`).toBeGreaterThanOrEqual(-0.05)
      }
    }

    const houseSlots = new Set(scene.staticActors.map((a) => a.meshSlot))
    expect(houseSlots.has('gh_shophouse_1f')).toBe(true)
    expect(houseSlots.has('gh_shophouse_2f')).toBe(true)
    expect(houseSlots.has('gh_shophouse_1f_awning')).toBe(true)
    expect(houseSlots.has('gh_courtyard_house_1f')).toBe(true)
    expect(scene.staticActors.some((a) => /^(Shaolin_|Beggar_|Forge_|Mansion_)/.test(a.id))).toBe(false)
  })

  it('verifies 8 ordinary citizen walk sheets on disk, 0 pedestrians, and 9 walkable non-north vendor stands in heightfield.json', () => {
    const rig2dRoot = path.join(WS3D_ROOT, 'rig2d')
    for (const packId of ORDINARY_CITIZEN_PACK_IDS) {
      const sheetPath = path.join(rig2dRoot, 'sheets', `${packId}.sheet.json`)
      expect(fs.existsSync(sheetPath), `Missing sheet ${sheetPath}`).toBe(true)
      const parsed = rig2dSheetPartSchema.parse(JSON.parse(fs.readFileSync(sheetPath, 'utf8')) as unknown)
      expect(parsed.dirs.length).toBe(8)
      expect(parsed.clips.idle, `${packId} missing idle clip`).toBeDefined()
      expect(parsed.clips.talk, `${packId} missing talk clip`).toBeDefined()
      const walk = parsed.clips.walk
      expect(walk, `${packId} missing walk clip`).toBeDefined()
      expect(walk!.loop).toBe(true)
      expect(walk!.fps).toBe(10)
      expect(walk!.frameCount).toBe(6)
      const startPel = parsed.frames3d[walk!.firstFrameIdx]![0]!
      const endPel = parsed.frames3d[walk!.firstFrameIdx + walk!.frameCount - 1]![0]!
      expect(Math.abs(startPel[0])).toBeLessThanOrEqual(5)
      expect(Math.abs(startPel[2])).toBeLessThanOrEqual(5)
      expect(Math.abs(endPel[0])).toBeLessThanOrEqual(5)
      expect(Math.abs(endPel[2])).toBeLessThanOrEqual(5)
    }

    const scene = ws3dWutongSceneSchema.parse(JSON.parse(fs.readFileSync(path.join(GH_ZONE_DIR, 'scene.json'), 'utf8')) as unknown)
    const hf = new Ws3dHeightfield(ws3dHeightfieldSchema.parse(JSON.parse(fs.readFileSync(path.join(GH_ZONE_DIR, scene.landscape.heightfieldUrl), 'utf8')) as unknown))
    expect(GIA_HUNG_PEDESTRIAN_ROUTES).toHaveLength(0)
    expect(GIA_HUNG_STALL_VENDORS).toHaveLength(9)
    const sceneStalls = scene.staticActors.filter((a) => a.meshSlot.startsWith('gh_market_stall_'))
    expect(sceneStalls).toHaveLength(9)
    const matchedStallIds = new Set<string>()
    for (const v of GIA_HUNG_STALL_VENDORS) {
      if (v.wz > 10.6) {
        expect(v.facing, `South Promenade vendor ${v.id} must face north`).toBe('north')
      } else {
        expect(v.facing, `North/Square vendor ${v.id} must not face north`).not.toBe('north')
      }
      expect(hf.isWalkable(v.wx, v.wz), `Vendor ${v.id} (${v.wx}, ${v.wz}) blocked`).toBe(true)
      for (let step = 0; step <= 16; step += 1) {
        const t = step / 16
        const { wx: dwx, wz: dwz } = resolveVendorDuskPosition(v, t)
        expect(hf.isWalkable(dwx, dwz), `Vendor ${v.id} dusk t=${t} (${dwx.toFixed(2)}, ${dwz.toFixed(2)}) blocked`).toBe(true)
        expect(Math.abs(hf.sampleHeight(dwx, dwz)), `Vendor ${v.id} dusk t=${t} must stay on promenade`).toBeLessThanOrEqual(0.3)
      }
      const match = sceneStalls.find((s) => {
        const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(...s.quat))
        const expectedWx = s.pos[0] - 1.10 * fwd.x
        const expectedWz = s.pos[2] - 1.10 * fwd.z
        return Math.hypot(v.wx - expectedWx, v.wz - expectedWz) <= 0.05
      })
      expect(match, `Vendor ${v.id} (${v.wx}, ${v.wz}) must sit 1.10m behind a scene.json stall`).toBeDefined()
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(...match!.quat))
      const expectedFacing = fwd.z < -0.7 ? 'north' : fwd.z > 0.7 ? 'south' : fwd.x > 0.7 ? 'east' : 'west'
      expect(v.facing).toBe(expectedFacing)
      matchedStallIds.add(match!.id)
    }
    expect(matchedStallIds.size).toBe(9)
  })
})
