// 128x128 2x2 4-species Spring botanical atlas & 16m frustum-culled chunk builder for Du Tien Dao.

import * as THREE from 'three'
import type { Ws3dHeightfield } from './ws3dHeightfield'
import {
  createSeededRng, isFlatWalkableMeadow, type Ws3dExclusionRect, type Ws3dSplatReader,
} from './ws3dGrassCarpet'
import {
  BAYER_GLSL_HELPER, buildLivingVertexProjectChunk, CLOUD_NOISE_GLSL_HELPER,
  LIVING_WORLDPOS_VERTEX_CHUNK, WORLD_NORMAL_VERTEX_CHUNK,
} from './ws3dLivingShaderChunks'
import { freezeWs3dStaticSubtree } from './ws3dMaterialPolicy'
import type { Ws3dWutongScene } from './ws3dProtoSchema'
import type { Ws3dShaderUniforms } from './ws3dShaders'

const MAX_SPRING_FLOWERS = 0
const SPRING_TILE_SIZE_M = 16
const NOOP_RAYCAST = (): void => undefined

// 4 species palette tints applied cleanly on top of crisp white/cream pixel heads (preserves stem green)
const SPECIES_TINTS: readonly (readonly number[])[] = [
  [0xfff8f0, 0xffe4ec], // 0: White daisies + soft blush peach florets
  [0xffe048, 0xffc824], // 1: Golden rapeseed (Hoa Cai)
  [0xb894ff, 0x7db8ff], // 2: Violet & sky-blue wild iris spikes
  [0xff7ca8, 0xff9ec4], // 3: Coral-pink peach & azalea blossoms
]

export interface SpringTileEntry {
  readonly mesh: THREE.InstancedMesh
  readonly maxCount: number
}

interface SpringPlacement {
  readonly wx: number
  readonly wy: number
  readonly wz: number
  readonly yaw: number
  readonly scaleY: number
  readonly scaleXZ: number
  readonly species: number
  readonly colorHex: number
}

function setPixel(
  data: Uint8Array,
  w: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a = 255,
): void {
  if (x < 0 || x >= w || y < 0 || y >= w) return
  const idx = (y * w + x) * 4
  data[idx] = Math.max(22, Math.min(252, Math.round(r)))
  data[idx + 1] = Math.max(22, Math.min(252, Math.round(g)))
  data[idx + 2] = Math.max(22, Math.min(252, Math.round(b)))
  data[idx + 3] = a >= 128 ? 255 : 0
}

function paintDisc(
  data: Uint8Array, w: number, cx: number, cy: number, radius: number,
  r: number, g: number, b: number,
): void {
  const r2 = radius * radius
  const x0 = Math.floor(cx - radius - 1); const x1 = Math.ceil(cx + radius + 1)
  const y0 = Math.floor(cy - radius - 1); const y1 = Math.ceil(cy + radius + 1)
  for (let py = y0; py <= y1; py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      if ((px + 0.5 - cx) ** 2 + (py + 0.5 - cy) ** 2 <= r2) {
        setPixel(data, w, px, py, r, g, b)
      }
    }
  }
}

function paintFivePetal(data: Uint8Array, w: number, cx: number, cy: number, rad: number, coreRGB: [number, number, number]): void {
  const r2 = rad * rad
  for (let py = Math.floor(cy - rad - 1); py <= Math.ceil(cy + rad + 1); py += 1) {
    for (let px = Math.floor(cx - rad - 1); px <= Math.ceil(cx + rad + 1); px += 1) {
      const dx = px + 0.5 - cx; const dy = py + 0.5 - cy
      const d = Math.hypot(dx, dy)
      const lobe = 0.76 + 0.24 * Math.cos(Math.atan2(dy, dx) * 5.0)
      if (d <= rad * 0.32) {
        setPixel(data, w, px, py, coreRGB[0], coreRGB[1], coreRGB[2])
      } else if (d * d <= r2 * lobe * lobe) {
        const shade = 248 - Math.round((d / rad) * 24)
        setPixel(data, w, px, py, shade, shade - 4, shade)
      }
    }
  }
}

function paintGreenStems(data: Uint8Array, w: number, ox: number, oy: number, topRow: number): void {
  for (let py = 3; py <= topRow; py += 1) {
    const t = py / Math.max(1, topRow)
    const sway = Math.sin(t * 2.5) * 2.0
    for (const bx of [22 + sway, 31 + sway * 0.5, 42 - sway, 26 - t * 6, 38 + t * 6]) {
      const x = ox + Math.round(bx)
      const y = oy + py
      setPixel(data, w, x, y, 224, 242, 212)
      setPixel(data, w, x + 1, y, 210, 232, 196)
      if (py < 20 && py % 4 === 0) {
        const lx = x + (bx > 32 ? 3 : -3)
        setPixel(data, w, lx, y, 200, 226, 188)
        setPixel(data, w, lx + 1, y + 1, 200, 226, 188)
      }
    }
  }
}

/** Crisp 128x128 2x2 4-species Spring botanical atlas: [0] daisies, [1] rapeseed, [2] wild iris, [3] coral azalea. */
export function createSpringBlossomAtlasTexture(disposables?: { dispose: () => void }[]): THREE.DataTexture {
  const size = 128
  const data = new Uint8Array(size * size * 4)

  // Q0 (top-left in GL -> y=64..127): 5-petal white daisies & peach florets with leafy stems
  paintGreenStems(data, size, 0, 64, 38)
  paintFivePetal(data, size, 32, 108, 11.5, [252, 224, 96])
  paintFivePetal(data, size, 17, 94, 8.5, [250, 214, 84])
  paintFivePetal(data, size, 47, 96, 8.8, [250, 214, 84])

  // Q1 (top-right in GL -> x=64..127, y=64..127): Tiered golden rapeseed spikes (Hoa Cai)
  paintGreenStems(data, size, 64, 64, 34)
  for (const [sx, baseY] of [[84, 94], [96, 104], [108, 96]] as const) {
    for (let tier = 0; tier < 3; tier += 1) {
      paintDisc(data, size, sx + (tier % 2 === 0 ? -3 : 3), baseY + tier * 6, 5.2, 244, 240, 228)
      paintDisc(data, size, sx, baseY + tier * 6 - 1, 4.2, 252, 250, 240)
    }
  }

  // Q2 (bottom-left in GL -> x=0..63, y=0..63): Upright violet/blue wild iris spikes
  paintGreenStems(data, size, 0, 0, 32)
  for (const [ix, iy] of [[20, 44], [32, 52], [44, 42]] as const) {
    paintDisc(data, size, ix, iy, 6.2, 232, 226, 246)
    paintDisc(data, size, ix - 4, iy - 4, 4.2, 216, 210, 242)
    paintDisc(data, size, ix + 4, iy - 4, 4.2, 216, 210, 242)
    paintDisc(data, size, ix, iy + 4, 3.6, 250, 236, 178)
  }

  // Q3 (bottom-right in GL -> x=64..127, y=0..63): Coral-pink azalea blossom sprays
  paintGreenStems(data, size, 64, 0, 36)
  for (const [ax, ay, ar] of [[82, 36, 7.6], [96, 46, 9.2], [110, 36, 7.6], [96, 30, 6.8]] as const) {
    paintFivePetal(data, size, ax, ay, ar, [252, 236, 148])
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.generateMipmaps = false
  tex.needsUpdate = true
  disposables?.push(tex)
  return tex
}

function appendAtlasQuad(
  out: { pos: number[]; norm: number[]; uv: number[]; part: number[]; idx: number[] },
  cx: number, cy: number, cz: number, hw: number, hh: number,
  rotX: number, rotY: number, rotZ: number, vMin: number, vMax: number, partFlag: number,
): void {
  const base = out.pos.length / 3
  const e = new THREE.Euler(rotX, rotY, rotZ)
  const nVec = new THREE.Vector3(0, partFlag > 0.5 ? 0.86 : 0.42, partFlag > 0.5 ? 0.51 : 0.90).normalize()
  const v = new THREE.Vector3()
  for (const [lx, ly, lz] of [[-hw, -hh, 0], [hw, -hh, 0], [hw, hh, 0], [-hw, hh, 0]] as const) {
    v.set(lx, ly, lz).applyEuler(e)
    out.pos.push(cx + v.x, cy + v.y, cz + v.z)
    out.norm.push(nVec.x, nVec.y, nVec.z)
    out.part.push(partFlag)
  }
  out.uv.push(0.03, vMin, 0.97, vMin, 0.97, vMax, 0.03, vMax)
  out.idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
}

/** 10-tri varied botanical clump geometry lifting petals cleanly at y = 0.28..0.58m above grass tips. */
export function createSpringBlossomClusterGeometry(): THREE.BufferGeometry {
  const out = { pos: [] as number[], norm: [] as number[], uv: [] as number[], part: [] as number[], idx: [] as number[] }
  // Lower crossed leafy stems (bottom 54% of species cell)
  appendAtlasQuad(out, 0, 0.21, 0, 0.14, 0.21, 0, 0, 0, 0.02, 0.54, 0)
  appendAtlasQuad(out, 0, 0.20, 0, 0.13, 0.20, 0, 1.15, 0, 0.02, 0.54, 0)
  // Upper tilted flower sprays (top 48% of species cell, positioned cleanly at y = 0.28..0.56m)
  appendAtlasQuad(out, 0, 0.44, 0.01, 0.13, 0.13, -0.62, 0, 0, 0.50, 0.98, 1)
  appendAtlasQuad(out, -0.07, 0.37, 0.03, 0.10, 0.10, -0.54, 0.22, 0.25, 0.50, 0.98, 1)
  appendAtlasQuad(out, 0.07, 0.39, -0.02, 0.10, 0.10, -0.68, -0.22, -0.22, 0.50, 0.98, 1)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(out.norm, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2))
  geo.setAttribute('aFlowerPart', new THREE.Float32BufferAttribute(out.part, 1))
  geo.setIndex(out.idx)
  geo.computeBoundingSphere()
  return geo
}

export function createSpringFloraMaterial(tex: THREE.DataTexture, u: Ws3dShaderUniforms): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    color: 0xffffff, map: tex, alphaTest: 0.42, transparent: false, depthWrite: true, side: THREE.DoubleSide,
  })
  mat.customProgramCacheKey = () => 'ws3d_spring_flowers_v3_atlas2x2'
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uTime: u.uTime, uWindStrength: u.uWindStrength, uWindDir: u.uWindDir,
      uHeroPos: u.uHeroPos, uHeroPush: u.uHeroPush, uWetness: u.uWetness,
      uCloudOffset: u.uCloudOffset, uCloudStrength: u.uCloudStrength,
      uWakeMap: u.uWakeMap, uWakeParams: u.uWakeParams,
      uGrassWither: u.uGrassWither, uSeasonWeights: u.uSeasonWeights,
    })
    shader.uniforms.uSwayAmp = { value: 0.06 }
    shader.uniforms.uSwayHeightM = { value: 0.54 }
    shader.uniforms.uSwayMinY = { value: 0.0 }
    shader.uniforms.uInvertWindHeight = { value: 0.0 }

    const vertDecl =
      'attribute float aFlowerPart;\nattribute float aFlowerSpecies;\nvarying float vFlowerPart;\nvarying vec3 vWsWorldPos;\nvarying vec3 vWorldNormal;\nuniform float uTime;\nuniform float uWindStrength;\nuniform vec2 uWindDir;\nuniform float uSwayAmp;\nuniform float uSwayHeightM;\nuniform float uSwayMinY;\nuniform float uInvertWindHeight;\nuniform vec3 uHeroPos;\nuniform vec4 uHeroPush;\nuniform sampler2D uWakeMap;\nuniform vec4 uWakeParams;\nuniform float uGrassWither;\nuniform vec4 uSeasonWeights;'
    const uvChunk =
      '#include <uv_vertex>\nfloat wsSpIdx = floor(aFlowerSpecies + 0.5);\nvec2 wsSpCell = vec2(mod(wsSpIdx, 2.0), 1.0 - floor(wsSpIdx * 0.5));\n#ifdef USE_MAP\n  vMapUv = (wsSpCell + vMapUv) * 0.5;\n#endif'
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${vertDecl}`)
      .replace('#include <uv_vertex>', uvChunk)
      .replace('#include <defaultnormal_vertex>', WORLD_NORMAL_VERTEX_CHUNK)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlowerPart = aFlowerPart;')
      .replace('#include <project_vertex>', buildLivingVertexProjectChunk({ hasSway: true, isInteractiveGrass: true, emitWorldPosVarying: true }))
      .replace('#include <worldpos_vertex>', LIVING_WORLDPOS_VERTEX_CHUNK)

    const fragDecl =
      `varying float vFlowerPart;\nvarying vec3 vWsWorldPos;\nvarying vec3 vWorldNormal;\nuniform float uWetness;\nuniform vec2 uCloudOffset;\nuniform float uCloudStrength;\n${BAYER_GLSL_HELPER}\n${CLOUD_NOISE_GLSL_HELPER}`
    const colorReplace =
      '#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )\n  diffuseColor.rgb *= mix(vec3(0.22, 0.54, 0.13), vColor.rgb * 1.14, step(0.5, vFlowerPart));\n#endif\nfloat wsFlCloud = wsCloudShadowField(vWsWorldPos.xz, uCloudOffset) * clamp(uCloudStrength, 0.0, 1.0);\ndiffuseColor.rgb *= mix(1.0, 0.84, wsFlCloud) * mix(1.0, 0.78, clamp(uWetness, 0.0, 1.0));'
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${fragDecl}`)
      .replace('#include <color_fragment>', colorReplace)
  }
  mat.needsUpdate = true
  return mat
}

function sampleSpringPlacements(
  scene: Ws3dWutongScene,
  heightfield: Ws3dHeightfield,
  splatSampler: Ws3dSplatReader,
  rects: readonly Ws3dExclusionRect[],
  minGroundY = 0.18,
): SpringPlacement[] {
  if (MAX_SPRING_FLOWERS <= 0) return []
  const pb = scene.anchors.playableBoundsM
  const rng = createSeededRng(2026111)
  const pts: SpringPlacement[] = []
  const stride = Math.max(0.48, Math.min(0.62, Math.sqrt(((pb.maxX - pb.minX) * (pb.maxZ - pb.minZ)) / (MAX_SPRING_FLOWERS * 1.7))))
  for (let gz = pb.minZ + 0.35; gz <= pb.maxZ - 0.35; gz += stride) {
    for (let gx = pb.minX + 0.35; gx <= pb.maxX - 0.35; gx += stride) {
      const wx = gx + (rng() - 0.5) * stride * 0.82
      const wz = gz + (rng() - 0.5) * stride * 0.82
      const { g, b, a } = splatSampler(wx, wz)
      if (g >= 0.42 || (b ?? 0) >= 0.45 || a >= 0.24) continue
      const groundY = isFlatWalkableMeadow(heightfield, wx, wz, rects, 0.14, minGroundY)
      if (groundY === null) continue
      const patchNoise = Math.sin(wx * 0.36 + wz * 0.27) * Math.cos(wx * 0.21 - wz * 0.41)
      if (patchNoise < -0.25 && rng() > 0.38) continue
      // Organic botanical species clustering across meadow
      const spRaw = (Math.sin(wx * 0.24 - wz * 0.19) * 0.5 + 0.5) * 3.99 + (rng() - 0.5) * 1.1
      const species = Math.max(0, Math.min(3, Math.floor(spRaw)))
      const tints = SPECIES_TINTS[species]!
      const colorHex = tints[Math.floor(rng() * tints.length)]!
      pts.push({
        wx,
        wy: groundY - 0.01,
        wz,
        yaw: (rng() - 0.5) * 2.2,
        scaleY: 0.85 + rng() * 0.52,
        scaleXZ: 0.86 + rng() * 0.34,
        species,
        colorHex,
      })
    }
  }
  for (let i = pts.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = pts[i]!
    pts[i] = pts[j]!
    pts[j] = tmp
  }
  if (pts.length > MAX_SPRING_FLOWERS) pts.length = MAX_SPRING_FLOWERS
  return pts
}

/** Build 16m frustum-culled tiled Spring wildflower group with 4 varied-height botanical species. */
export function buildSpringFloraGroup(
  scene: Ws3dWutongScene,
  heightfield: Ws3dHeightfield,
  splatSampler: Ws3dSplatReader,
  rects: readonly Ws3dExclusionRect[],
  sharedUniforms: Ws3dShaderUniforms,
  disposables: { dispose: () => void }[],
  minGroundY = 0.18,
): { readonly group: THREE.Group; readonly tiles: SpringTileEntry[] } {
  const group = new THREE.Group()
  group.name = 'WS3D_SpringBloomingFlowers'
  const pts = sampleSpringPlacements(scene, heightfield, splatSampler, rects, minGroundY)
  const tiles: SpringTileEntry[] = []
  if (pts.length === 0) return { group, tiles }

  const baseGeo = createSpringBlossomClusterGeometry()
  const tex = createSpringBlossomAtlasTexture(disposables)
  const mat = createSpringFloraMaterial(tex, sharedUniforms)
  disposables.push(baseGeo, mat)

  const byTile = new Map<string, SpringPlacement[]>()
  for (const p of pts) {
    const key = `${Math.floor(p.wx / SPRING_TILE_SIZE_M)},${Math.floor(p.wz / SPRING_TILE_SIZE_M)}`
    const bucket = byTile.get(key)
    if (bucket) bucket.push(p)
    else byTile.set(key, [p])
  }

  const dummy = new THREE.Object3D()
  const col = new THREE.Color()
  for (const [key, list] of byTile.entries()) {
    const geo = baseGeo.clone()
    const speciesArr = new Float32Array(list.length)
    for (let i = 0; i < list.length; i += 1) speciesArr[i] = list[i]!.species
    geo.setAttribute('aFlowerSpecies', new THREE.InstancedBufferAttribute(speciesArr, 1))

    const mesh = new THREE.InstancedMesh(geo, mat, list.length)
    mesh.name = `WS3D_SpringFlowerTile_${key}`
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.frustumCulled = true
    mesh.raycast = NOOP_RAYCAST

    let minX = Infinity; let minY = Infinity; let minZ = Infinity
    let maxX = -Infinity; let maxY = -Infinity; let maxZ = -Infinity
    for (let i = 0; i < list.length; i += 1) {
      const p = list[i]!
      dummy.position.set(p.wx, p.wy, p.wz)
      dummy.rotation.set(0, p.yaw, 0)
      dummy.scale.set(p.scaleXZ, p.scaleY, p.scaleXZ)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      mesh.setColorAt(i, col.setHex(p.colorHex))
      minX = Math.min(minX, p.wx - 0.35); minY = Math.min(minY, p.wy)
      minZ = Math.min(minZ, p.wz - 0.35); maxX = Math.max(maxX, p.wx + 0.35)
      maxY = Math.max(maxY, p.wy + p.scaleY * 0.65); maxZ = Math.max(maxZ, p.wz + 0.35)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    geo.boundingSphere = new THREE.Box3(
      new THREE.Vector3(minX, minY, minZ),
      new THREE.Vector3(maxX, maxY, maxZ),
    ).getBoundingSphere(new THREE.Sphere())
    mesh.boundingSphere = geo.boundingSphere
    group.add(mesh)
    tiles.push({ mesh, maxCount: list.length })
    disposables.push(geo, mesh)
  }
  freezeWs3dStaticSubtree(group)
  return { group, tiles }
}
