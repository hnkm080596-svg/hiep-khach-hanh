import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { hasSyncedBinaryAssets } from './helpers/binaryAssetsGuard'

interface SceneActorEntry {
  readonly id: string
  readonly meshSlot: string
  readonly pos: readonly [number, number, number]
  readonly quat?: readonly [number, number, number, number]
  readonly scale?: readonly [number, number, number]
}

interface SceneInstancedBatch {
  readonly meshSlot: string
  readonly transforms: readonly (readonly number[])[]
}

interface SceneMeshEntry {
  readonly glb: string
  readonly alphaTest?: number
  readonly doubleSide?: boolean
}

interface ZoneSceneJson {
  readonly meshes: Readonly<Record<string, SceneMeshEntry>>
  readonly staticActors: readonly SceneActorEntry[]
  readonly instancedBatches?: readonly SceneInstancedBatch[]
}

interface GlbAabb {
  readonly min: readonly [number, number, number]
  readonly max: readonly [number, number, number]
}

const ROOT = process.cwd()
const KIT_DIR = resolve(ROOT, 'public/assets/ws3d/original_kits/core_song_ming')

function loadZoneScene(slug: string): ZoneSceneJson {
  const path = resolve(ROOT, `public/assets/ws3d/original_zones/${slug}/scene.json`)
  return JSON.parse(readFileSync(path, 'utf8')) as ZoneSceneJson
}

function readGlbBounds(glbPath: string): GlbAabb {
  const buf = readFileSync(glbPath)
  const chunkLen = buf.readUInt32LE(12)
  const gltf = JSON.parse(buf.subarray(20, 20 + chunkLen).toString('utf8')) as {
    readonly meshes?: ReadonlyArray<{
      readonly primitives?: ReadonlyArray<{
        readonly attributes?: Readonly<Record<string, number>>
      }>
    }>
    readonly accessors?: ReadonlyArray<{
      readonly min?: readonly number[]
      readonly max?: readonly number[]
    }>
  }
  const min: [number, number, number] = [Infinity, Infinity, Infinity]
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity]
  for (const mesh of gltf.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      const idx = prim.attributes?.POSITION
      if (idx === undefined) continue
      const acc = gltf.accessors?.[idx]
      if (!acc?.min || !acc.max) continue
      min[0] = Math.min(min[0], acc.min[0] ?? 0)
      min[1] = Math.min(min[1], acc.min[1] ?? 0)
      min[2] = Math.min(min[2], acc.min[2] ?? 0)
      max[0] = Math.max(max[0], acc.max[0] ?? 0)
      max[1] = Math.max(max[1], acc.max[1] ?? 0)
      max[2] = Math.max(max[2], acc.max[2] ?? 0)
    }
  }
  return { min, max }
}

function rotateQuat(
  q: readonly [number, number, number, number],
  v: readonly [number, number, number],
): readonly [number, number, number] {
  const [qx, qy, qz, qw] = q
  const [vx, vy, vz] = v
  const ix = qw * vx + qy * vz - qz * vy
  const iy = qw * vy + qz * vx - qx * vz
  const iz = qw * vz + qx * vy - qy * vx
  const iw = -qx * vx - qy * vy - qz * vz
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx,
  ]
}

function computeWorldAabb(
  actor: SceneActorEntry,
  scene: ZoneSceneJson,
  cache: Map<string, GlbAabb>,
): { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number } {
  let bounds = cache.get(actor.meshSlot)
  if (!bounds) {
    const glbRel = scene.meshes[actor.meshSlot]?.glb
    if (!glbRel) throw new Error(`Missing mesh entry ${actor.meshSlot}`)
    bounds = readGlbBounds(resolve(KIT_DIR, glbRel))
    cache.set(actor.meshSlot, bounds)
  }
  const [sx, sy, sz] = actor.scale ?? [1, 1, 1]
  const q = actor.quat ?? [0, 0, 0, 1]
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const lx of [bounds.min[0] * sx, bounds.max[0] * sx]) {
    for (const ly of [bounds.min[1] * sy, bounds.max[1] * sy]) {
      for (const lz of [bounds.min[2] * sz, bounds.max[2] * sz]) {
        const [rx, ry, rz] = rotateQuat(q, [lx, ly, lz])
        minX = Math.min(minX, actor.pos[0] + rx)
        maxX = Math.max(maxX, actor.pos[0] + rx)
        minY = Math.min(minY, actor.pos[1] + ry)
        maxY = Math.max(maxY, actor.pos[1] + ry)
        minZ = Math.min(minZ, actor.pos[2] + rz)
        maxZ = Math.max(maxZ, actor.pos[2] + rz)
      }
    }
  }
  return { minX, maxX, minY, maxY, minZ, maxZ }
}

describe('architecture: Stage 4 3D geometry seating, alpha flags, and horizon framing', () => {
  it('seats Vo Dang stair balustrades flush inside retaining walls and closes upper plateau West edge', () => {
    const scene = loadZoneScene('vo_dang')
    const hasBinaries = hasSyncedBinaryAssets()
    const cache = new Map<string, GlbAabb>()

    const l1Bals = scene.staticActors.filter(
      (a) => (a.id.startsWith('StairBal_L1_') || a.id.startsWith('FlatBal_L1_')),
    )
    expect(l1Bals.length).toBeGreaterThanOrEqual(10)
    if (hasBinaries) {
      for (const bal of l1Bals) {
        const box = computeWorldAabb(bal, scene, cache)
        expect(box.minX).toBeGreaterThanOrEqual(-15.92)
        expect(box.maxX).toBeLessThanOrEqual(-11.08)
      }
    }

    const l2Bals = scene.staticActors.filter(
      (a) => (a.id.startsWith('StairBal_L2_') || a.id.startsWith('FlatBal_L2_')),
    )
    expect(l2Bals.length).toBeGreaterThanOrEqual(10)
    if (hasBinaries) {
      for (const bal of l2Bals) {
        const box = computeWorldAabb(bal, scene, cache)
        expect(box.minZ).toBeGreaterThanOrEqual(-36.52)
        expect(box.maxZ).toBeLessThanOrEqual(-31.48)
      }
    }

    const topWestBals = scene.staticActors.filter((a) => a.id.startsWith('Bal_Top_W'))
    expect(topWestBals.length).toBeGreaterThanOrEqual(2)
    if (hasBinaries) {
      for (const bal of topWestBals) {
        const box = computeWorldAabb(bal, scene, cache)
        expect(box.minX).toBeGreaterThanOrEqual(5.48)
        expect(box.maxX).toBeLessThanOrEqual(5.96)
      }
    }
  })

  it('grounds Vo Dang cliff-base rockery and flora with zero floating hanging vines or overlaps', () => {
    const scene = loadZoneScene('vo_dang')
    const cache = new Map<string, GlbAabb>()
    const floatingVines = scene.staticActors.filter((a) => a.meshSlot === 'cm_hanging_cliff_vines')
    expect(floatingVines).toEqual([])

    const cliffBaseProps = scene.staticActors.filter(
      (a) => a.id.startsWith('Nook_') || a.id.startsWith('UpperBase_'),
    )
    for (const prop of cliffBaseProps) {
      expect(prop.pos[1], `${prop.id} should sit grounded on Y=0`).toBe(0)
    }

    const nookRocks = scene.staticActors.filter(
      (a) => a.id.startsWith('Nook_') && /^(?:dtd_cliff|cm_cliff|dtd_coastal)/.test(a.meshSlot),
    )
    const nookTrees = scene.staticActors.filter(
      (a) => a.id.startsWith('Nook_') && /^(?:cm_foliage_|dtd_tree_)/.test(a.meshSlot),
    )
    const upperBaseRocks = scene.staticActors.filter(
      (a) => a.id.startsWith('UpperBase_') && /^(?:dtd_cliff|cm_cliff|dtd_coastal)/.test(a.meshSlot),
    )
    const upperBaseTrees = scene.staticActors.filter(
      (a) => a.id.startsWith('UpperBase_') && /^(?:cm_foliage_|dtd_tree_)/.test(a.meshSlot),
    )
    expect(nookRocks.length).toBeGreaterThanOrEqual(6)
    expect(nookTrees.length).toBeGreaterThanOrEqual(5)
    expect(upperBaseRocks.length).toBeGreaterThanOrEqual(3)
    expect(upperBaseTrees.length).toBeGreaterThanOrEqual(2)

    if (!hasSyncedBinaryAssets()) return

    const allBaseRocks = [...nookRocks, ...upperBaseRocks]
    const allBaseTrees = [...nookTrees, ...upperBaseTrees]
    for (const tree of allBaseTrees) {
      const [tx, , tz] = tree.pos
      for (const rock of allBaseRocks) {
        const box = computeWorldAabb(rock, scene, cache)
        const overlaps =
          tx >= box.minX - 0.45 &&
          tx <= box.maxX + 0.45 &&
          tz >= box.minZ - 0.45 &&
          tz <= box.maxZ + 0.45
        expect(overlaps, `${tree.id} overlaps ${rock.id}`).toBe(false)
      }
    }
  })

  it('frames Thieu Lam North Arena and East Wing outer horizons against sky exposure', () => {
    const scene = loadZoneScene('thieu_lam')
    const northArenaCliffs = scene.staticActors.filter(
      (a) =>
        a.pos[2] < -41.0 &&
        a.pos[0] >= 10.0 &&
        a.pos[0] <= 36.0 &&
        /^(?:dtd_cliff|cm_cliff)/.test(a.meshSlot),
    )
    const northArenaTrees = scene.staticActors.filter(
      (a) =>
        a.pos[2] < -41.0 &&
        a.pos[0] >= 10.0 &&
        a.pos[0] <= 36.0 &&
        /^(?:cm_foliage_|dtd_tree_)/.test(a.meshSlot),
    )
    expect(northArenaCliffs.length).toBeGreaterThanOrEqual(2)
    expect(northArenaTrees.length).toBeGreaterThanOrEqual(3)

    const eastRimCliffs = scene.staticActors.filter(
      (a) =>
        a.pos[0] > 54.5 &&
        a.pos[2] >= -26.0 &&
        a.pos[2] <= 18.0 &&
        /^(?:dtd_cliff|cm_cliff)/.test(a.meshSlot),
    )
    const eastRimTrees = scene.staticActors.filter(
      (a) =>
        a.pos[0] > 54.5 &&
        a.pos[2] >= -26.0 &&
        a.pos[2] <= 18.0 &&
        /^(?:cm_foliage_|dtd_tree_)/.test(a.meshSlot),
    )
    expect(eastRimCliffs.length).toBeGreaterThanOrEqual(4)
    expect(eastRimTrees.length).toBeGreaterThanOrEqual(4)
  })

  it('registers alphaTest and doubleSide on alpha foliage/rock slots and keeps GLBs under 300 KiB', () => {
    const hasBinaries = hasSyncedBinaryAssets()
    const alphaSlots = new Set([
      'dtd_spring_rapeseed_patch',
      'dtd_moss_rock_sprite',
      'dtd_shore_pebbles',
      'dtd_shore_reeds',
    ])
    for (const slug of ['thieu_lam', 'vo_dang', 'foot_thieu_lam', 'foot_vo_dang']) {
      if (hasBinaries) {
        const glbPath = resolve(ROOT, `public/assets/ws3d/original_zones/${slug}/landscape.glb`)
        expect(statSync(glbPath).size).toBeLessThan(300 * 1024)
      }
      const scene = loadZoneScene(slug)
      const usedSlots = new Set<string>([
        ...scene.staticActors.map((a) => a.meshSlot),
        ...(scene.instancedBatches ?? []).map((b) => b.meshSlot),
      ])
      for (const slot of usedSlots) {
        const entry = scene.meshes[slot]
        expect(entry, `${slug} missing mesh entry ${slot}`).toBeDefined()
        if (!entry) continue
        if (hasBinaries) {
          expect(existsSync(resolve(KIT_DIR, entry.glb)), `${slug} missing GLB ${entry.glb}`).toBe(true)
        }
        if (alphaSlots.has(slot)) {
          expect(entry.alphaTest, `${slug}.${slot}.alphaTest`).toBe(0.5)
          expect(entry.doubleSide, `${slug}.${slot}.doubleSide`).toBe(true)
        }
      }
    }
  })
})
