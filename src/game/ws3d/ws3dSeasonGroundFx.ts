// 4-season ground FX: wake-parted & gradual-accumulation Autumn leaf carpet, 3D leaf scatter, and snow footprints.

import * as THREE from 'three'
import { createAutumnLeafAtlasTexture, createCuppedLeafGeometry } from './ws3dAutumnLeafAtlas'
import type { Ws3dHeightfield } from './ws3dHeightfield'
import {
  applyGrassDensityScale, applySeasonalGroundCoverVisibility, createSeededRng, createSplatCpuSampler, isPointInExclusionRects,
  type ScalableGrassEntry, type Ws3dExclusionRect, type Ws3dSplatReader,
} from './ws3dGrassCarpet'
import { CLOUD_NOISE_GLSL_HELPER } from './ws3dLivingShaderChunks'
import { WS3D_QUALITY_SPECS, type Ws3dActiveSeason, type Ws3dQualityProfile } from './ws3dLivingWorldTypes'
import type { Ws3dWutongScene } from './ws3dProtoSchema'
import type { Ws3dSeasonAccumulationState } from './ws3dSeasonAccumulation'
import type { Ws3dShaderUniforms } from './ws3dShaders'
import { isInsideShelterBoxes, Ws3dSnowFootprintsController } from './ws3dSnowFootprints'
import {
  buildSpringFloraGroup, createSpringBlossomAtlasTexture, createSpringBlossomClusterGeometry,
  type SpringTileEntry,
} from './ws3dSpringFloraAtlas'
import {
  collectDeciduousTreeAnchors, collectGroundFxExclusionRects, type Ws3dDeciduousTreeAnchor, type Ws3dWalkableSurfaceIndex,
} from './ws3dWalkableSurface'

export { createSpringBlossomAtlasTexture, createSpringBlossomClusterGeometry }

const MAX_AUTUMN_CARPET_LEAVES = 9600; const MAX_SCATTER_LEAVES = 128
const TILE_SIZE_M = 16; const SCATTER_STRIDE_M = 0.55; const TELEPORT_THRESHOLD_M = 8.0
const NOOP_RAYCAST = (): void => undefined
const AUTUMN_CARPET_HUES = [0xd93828, 0xe86c22, 0xf4be2a, 0xe48e24, 0xc92c24, 0xc2541e] as const
const PALETTE_HUES = { crimson: [0xc92c24, 0xd93828, 0xe86c22], gold: [0xf4be2a, 0xe48e24, 0xe86c22], ochre: [0xe86c22, 0xc2541e, 0xf4be2a] } as const

interface AutumnPlacement {
  readonly wx: number; readonly wy: number; readonly wz: number
  readonly nx: number; readonly ny: number; readonly nz: number
  readonly yaw: number; readonly scale: number; readonly variant: number; readonly pushScale: number
  readonly accumRank: number; readonly colorHex: number
}
interface AutumnTileEntry {
  readonly mesh: THREE.InstancedMesh
  readonly maxCount: number
  readonly baseMatrices: Float32Array
  readonly baseColors: Float32Array | null
  readonly baseVariants: Float32Array
  readonly basePushScales: Float32Array
  readonly baseRanks: Float32Array
  readonly activeRanks: Float32Array
  activeMaxCount: number
  appliedScale: number
}

function createAutumnTileEntry(
  mesh: THREE.InstancedMesh, variants: Float32Array, pushScales: Float32Array, accumRanks: Float32Array,
): AutumnTileEntry {
  return {
    mesh,
    maxCount: accumRanks.length,
    baseMatrices: Float32Array.from(mesh.instanceMatrix.array as Float32Array),
    baseColors: mesh.instanceColor ? Float32Array.from(mesh.instanceColor.array as Float32Array) : null,
    baseVariants: Float32Array.from(variants),
    basePushScales: Float32Array.from(pushScales),
    baseRanks: Float32Array.from(accumRanks),
    activeRanks: Float32Array.from(accumRanks),
    activeMaxCount: accumRanks.length,
    appliedScale: 1.0,
  }
}

function applyTileQualityCompaction(tile: AutumnTileEntry, scale: number): void {
  if (Math.abs(tile.appliedScale - scale) < 1e-4) return
  const targetCount = scale >= 0.999 ? tile.maxCount : Math.max(Math.min(1, tile.maxCount), Math.min(tile.maxCount, Math.round(tile.maxCount * scale)))
  const matArr = tile.mesh.instanceMatrix.array as Float32Array
  const colArr = tile.mesh.instanceColor ? (tile.mesh.instanceColor.array as Float32Array) : null
  const varAttr = tile.mesh.geometry.getAttribute('aLeafVariant') as THREE.InstancedBufferAttribute
  const pushAttr = tile.mesh.geometry.getAttribute('aLeafPushScale') as THREE.InstancedBufferAttribute
  const rankAttr = tile.mesh.geometry.getAttribute('aAccumRank') as THREE.InstancedBufferAttribute
  const varArr = varAttr.array as Float32Array; const pushArr = pushAttr.array as Float32Array; const rankArr = rankAttr.array as Float32Array
  if (targetCount >= tile.maxCount) {
    matArr.set(tile.baseMatrices); if (colArr && tile.baseColors) colArr.set(tile.baseColors)
    varArr.set(tile.baseVariants); pushArr.set(tile.basePushScales); rankArr.set(tile.baseRanks); tile.activeRanks.set(tile.baseRanks)
  } else {
    for (let i = 0; i < targetCount; i += 1) {
      const src = Math.floor((i * tile.maxCount) / targetCount)
      matArr.set(tile.baseMatrices.subarray(src * 16, src * 16 + 16), i * 16)
      if (colArr && tile.baseColors) colArr.set(tile.baseColors.subarray(src * 3, src * 3 + 3), i * 3)
      varArr[i] = tile.baseVariants[src]!; pushArr[i] = tile.basePushScales[src]!
      rankArr[i] = tile.baseRanks[src]!; tile.activeRanks[i] = tile.baseRanks[src]!
    }
  }
  tile.mesh.instanceMatrix.needsUpdate = true; if (tile.mesh.instanceColor) tile.mesh.instanceColor.needsUpdate = true
  varAttr.needsUpdate = true; pushAttr.needsUpdate = true; rankAttr.needsUpdate = true
  tile.activeMaxCount = targetCount; tile.appliedScale = scale
}
interface ScatterLeafSlot {
  active: boolean; landed: boolean; fadingOverWater: boolean; ageSec: number; ttlSec: number; landAgeSec: number
  x: number; y: number; z: number; vx: number; vy: number; vz: number
  rx: number; ry: number; rz: number; sx: number; sy: number; sz: number; scale: number; phase: number
}
export interface Ws3dSeasonGroundFxOptions {
  readonly root: THREE.Group; readonly scene: Ws3dWutongScene; readonly heightfield: Ws3dHeightfield
  readonly splatTex: THREE.Texture | null; readonly sharedUniforms: Ws3dShaderUniforms
  readonly enableFourSeasons: boolean; readonly disposables: { dispose: () => void }[]
  readonly splatSampler?: Ws3dSplatReader | null; readonly walkableSurface?: Ws3dWalkableSurfaceIndex | null
  readonly waterSurfaceY?: number; readonly hasWater?: boolean; readonly smoothGround?: boolean
}
export interface Ws3dSeasonGroundFxSnapshot {
  readonly springFlowerCount: number; readonly autumnLeafCarpetCount: number; readonly autumnScatterActiveCount: number
}
export interface Ws3dSeasonGroundFxDiagnostics {
  readonly activeSeason: Ws3dActiveSeason; readonly grassCarpetVisible: boolean
  readonly springFlowerCount: number; readonly autumnLeafCarpetCount: number
  readonly autumnScatterActiveCount: number; readonly snowFootprintCount: number; readonly snowPuffActiveCount: number
}

function createAutumnCarpetMaterial(tex: THREE.DataTexture, u: Ws3dShaderUniforms): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    color: 0xffffff, map: tex, alphaTest: 0.35, transparent: false, depthWrite: true,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  })
  mat.customProgramCacheKey = () => 'ws3d_autumn_leaf_carpet_v3'
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uTime: u.uTime, uWindStrength: u.uWindStrength, uHeroPos: u.uHeroPos, uHeroPush: u.uHeroPush,
      uWetness: u.uWetness, uCloudOffset: u.uCloudOffset, uCloudStrength: u.uCloudStrength,
      uWakeMap: u.uWakeMap, uWakeParams: u.uWakeParams, uLeafAccum01: u.uLeafAccum01,
    })
    const vertDecl = `attribute float aLeafVariant;\nattribute float aLeafPushScale;\nattribute float aAccumRank;\nvarying vec2 vWsLeafXZ;\nuniform float uTime;\nuniform float uWindStrength;\nuniform vec3 uHeroPos;\nuniform vec4 uHeroPush;\nuniform sampler2D uWakeMap;\nuniform vec4 uWakeParams;\nuniform float uLeafAccum01;`
    const uvShift = '#include <uv_vertex>\nfloat wsVarIdx = floor(aLeafVariant + 0.5);\nvec2 wsCell = vec2(mod(wsVarIdx, 2.0), 1.0 - floor(wsVarIdx * 0.5));\n#ifdef USE_MAP\n  vMapUv = (wsCell + vMapUv) * 0.5;\n#endif'
    const wakeProject = /* glsl */ `
float wsAccumScale = smoothstep( aAccumRank - 0.04, aAccumRank + 0.01, uLeafAccum01 ) * smoothstep( 0.0, 0.03, uLeafAccum01 );
vec4 wsLocalPos = vec4( transformed * wsAccumScale, 1.0 ); vec4 wsRootLoc = vec4( 0.0, 0.0, 0.0, 1.0 );
#ifdef USE_INSTANCING
  wsLocalPos = instanceMatrix * wsLocalPos; wsRootLoc = instanceMatrix * wsRootLoc;
#endif
vec4 wsWorldPos = modelMatrix * wsLocalPos; vec3 wsRootW = ( modelMatrix * wsRootLoc ).xyz; vec3 wsLeafDisp = vec3( 0.0 );
vWsLeafXZ = wsRootW.xz;
if ( max( abs( wsRootW.x - uHeroPos.x ), abs( wsRootW.z - uHeroPos.z ) ) < 14.0 ) {
  float wsWakeWin = uWakeParams.w > 0.5 ? ( 1.0 - smoothstep( max( 0.0, uWakeParams.w - 1.5 ), uWakeParams.w, max( abs( wsRootW.x - uWakeParams.x ), abs( wsRootW.z - uWakeParams.y ) ) ) ) : 0.0;
  vec2 wsWakeUv = wsRootW.xz * uWakeParams.z;
  vec4 wsWakeTex = texture2D( uWakeMap, wsWakeUv );
  float wsWake = max( wsWakeTex.b, wsWakeTex.a * 0.45 ) * wsWakeWin;
  if ( wsWake > 0.02 ) {
    vec2 wsRawDir = wsWakeTex.rg * 2.0 - 1.0;
    float wsHash = fract( sin( dot( floor( wsRootW.xz * 8.0 + 0.5 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
    vec2 wsMove = length( uHeroPush.xy ) > 1e-4 ? normalize( uHeroPush.xy ) : vec2( 0.0, 1.0 );
    vec2 wsSide = vec2( -wsMove.y, wsMove.x ) * ( wsHash > 0.5 ? 1.0 : -1.0 );
    vec2 wsDir = length( wsRawDir ) >= 0.15 ? normalize( wsRawDir ) : normalize( wsSide + wsMove * 0.25 );
    wsLeafDisp.xz += wsDir * wsWake * 0.58; wsLeafDisp.y += wsWake * 0.045;
  }
  vec2 wsToHero = wsRootW.xz - uHeroPos.xz; float wsHDist = length( wsToHero ); float wsHRad = 0.62 + clamp( uHeroPush.w, 0.0, 2.0 ) * 0.32;
  if ( uHeroPush.z > 0.05 && wsHDist < wsHRad ) {
    float hk = ( 1.0 - wsHDist / wsHRad ) * clamp( uHeroPush.z * 0.45 + uHeroPush.w * 0.25, 0.0, 1.0 );
    wsLeafDisp.xz += ( wsHDist > 1e-4 ? ( wsToHero / wsHDist ) : vec2( 1.0, 0.0 ) ) * hk * 0.32; wsLeafDisp.y += hk * 0.03;
  }
}
wsLeafDisp.xz *= aLeafPushScale;
float wsDispLen = length( wsLeafDisp.xz ); if ( wsDispLen > 0.85 ) wsLeafDisp.xz *= 0.85 / wsDispLen;
wsLeafDisp.y += sin( uTime * 2.1 + wsRootW.x * 1.9 + wsRootW.z * 1.4 ) * 0.008 * clamp( uWindStrength, 0.0, 1.5 );
wsWorldPos.xyz += wsLeafDisp * wsAccumScale; vec4 mvPosition = viewMatrix * wsWorldPos; gl_Position = projectionMatrix * mvPosition;`
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${vertDecl}`)
      .replace('#include <uv_vertex>', uvShift)
      .replace('#include <project_vertex>', wakeProject)
    const fragDecl = `varying vec2 vWsLeafXZ;\nuniform float uWetness;\nuniform vec2 uCloudOffset;\nuniform float uCloudStrength;\n${CLOUD_NOISE_GLSL_HELPER}`
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${fragDecl}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat wsLfCloud = wsCloudShadowField(vWsLeafXZ, uCloudOffset) * clamp(uCloudStrength, 0.0, 1.0);\n#ifdef DOUBLE_SIDED\nif (!gl_FrontFacing) diffuseColor.rgb *= vec3(0.76, 0.72, 0.68);\n#endif\ndiffuseColor.rgb *= mix(1.0, 0.82, wsLfCloud) * mix(1.0, 0.76, clamp(uWetness, 0.0, 1.0));')
  }
  mat.needsUpdate = true; return mat
}

function createAutumnScatterMaterial(tex: THREE.DataTexture): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    color: 0xffffff, map: tex, transparent: true, alphaTest: 0.08, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
  mat.customProgramCacheKey = () => 'ws3d_autumn_scatter_leaf_v2'
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLeafAlpha;\nattribute float aLeafVariant;\nvarying float vInstAlpha;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nfloat wsSv = floor(aLeafVariant + 0.5);\n#ifdef USE_MAP\nvMapUv = (vec2(mod(wsSv, 2.0), 1.0 - floor(wsSv * 0.5)) + vMapUv) * 0.5;\n#endif')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInstAlpha = aLeafAlpha;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vInstAlpha;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n#ifdef DOUBLE_SIDED\nif (!gl_FrontFacing) diffuseColor.rgb *= vec3(0.76, 0.72, 0.68);\n#endif\ndiffuseColor.a *= clamp(vInstAlpha, 0.0, 1.0);')
  }
  mat.needsUpdate = true; return mat
}

function shuffleSlice<T>(items: T[], maxCount: number, rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1)); const tmp = items[i]!; items[i] = items[j]!; items[j] = tmp
  }
  if (items.length > maxCount) items.length = maxCount; return items
}

function computeLeafAccumRank(nearTree: boolean, treeCount: number, rng: () => number): number {
  if (treeCount === 0) return rng()
  return nearTree ? rng() * 0.55 : 0.04 + rng() * 0.96
}

function pickTreeBias(wx: number, wz: number, trees: readonly Ws3dDeciduousTreeAnchor[], rng: () => number, idx: number): { readonly variant: number; readonly colorHex: number; readonly nearTree: boolean } {
  for (const t of trees) {
    if (Math.hypot(wx - t.wx, wz - t.wz) <= t.radiusM) {
      const hues = PALETTE_HUES[t.palette]
      const vBase = t.palette === 'crimson' ? 0 : t.palette === 'gold' ? 1 : 2
      return { variant: rng() < 0.28 ? 3 : vBase, colorHex: hues[Math.floor(rng() * hues.length)]!, nearTree: true }
    }
  }
  return { variant: Math.floor(rng() * 4), colorHex: AUTUMN_CARPET_HUES[idx % AUTUMN_CARPET_HUES.length]!, nearTree: false }
}

function resolveAutumnPushScale(
  wx: number, wz: number, splatSampler: Ws3dSplatReader | null, nearTree: boolean, rng: () => number,
): number | null {
  if (!splatSampler) return rng() > (nearTree ? 0.62 : 0.22) ? null : 1.0
  const { g, b, a } = splatSampler(wx, wz)
  if (a >= 0.28) return rng() > (nearTree ? 0.68 : 0.12) ? null : 0.55
  if (g >= 0.45 || (b ?? 0) >= 0.45) return rng() > 0.32 ? null : 0.65
  return 1.0
}

function tryBuildAutumnPlacement(
  wx: number, wz: number, heightfield: Ws3dHeightfield, splatSampler: Ws3dSplatReader | null, rects: readonly Ws3dExclusionRect[],
  trees: readonly Ws3dDeciduousTreeAnchor[], walkableSurface: Ws3dWalkableSurfaceIndex | null, uniforms: Ws3dShaderUniforms,
  waterY: number, hasWater: boolean, rng: () => number, idx: number,
): AutumnPlacement | null {
  if (!heightfield.isWalkable(wx, wz) || isPointInExclusionRects(wx, wz, rects)) return null
  const hfY = heightfield.sampleHeight(wx, wz)
  const structKind = walkableSurface?.findStructureAt(wx, wz) ?? null
  if (structKind === 'curb') return null
  if (structKind) {
    if (rng() > 0.30) return null
    const hit = walkableSurface!.resolveSurfaceAt(wx, wz, hfY)
    if (!hit || isInsideShelterBoxes(wx, hit.y, wz, uniforms)) return null
    const pick = pickTreeBias(wx, wz, trees, rng, idx)
    return {
      wx, wy: hit.y + 0.024, wz, nx: hit.nx, ny: hit.ny, nz: hit.nz,
      yaw: rng() * Math.PI * 2, scale: 0.78 + rng() * 0.42, variant: pick.variant, pushScale: 0.30,
      accumRank: computeLeafAccumRank(pick.nearTree, trees.length, rng), colorHex: pick.colorHex,
    }
  }
  if ((hasWater && hfY <= waterY + 0.15) || isInsideShelterBoxes(wx, hfY, wz, uniforms)) return null
  const pick = pickTreeBias(wx, wz, trees, rng, idx)
  const pushScale = resolveAutumnPushScale(wx, wz, splatSampler, pick.nearTree, rng)
  if (pushScale === null) return null
  const dx = Math.abs(heightfield.sampleHeight(wx + 0.35, wz) - heightfield.sampleHeight(wx - 0.35, wz))
  const dz = Math.abs(heightfield.sampleHeight(wx, wz + 0.35) - heightfield.sampleHeight(wx, wz - 0.35))
  if (dx > 0.22 || dz > 0.22) return null
  const norm = new THREE.Vector3(
    heightfield.sampleHeight(wx - 0.25, wz) - heightfield.sampleHeight(wx + 0.25, wz), 0.5,
    heightfield.sampleHeight(wx, wz - 0.25) - heightfield.sampleHeight(wx, wz + 0.25),
  ).normalize()
  return {
    wx, wy: hfY + 0.032 + rng() * 0.014, wz, nx: norm.x, ny: norm.y, nz: norm.z,
    yaw: rng() * Math.PI * 2, scale: 0.85 + rng() * 0.52, variant: pick.variant, pushScale,
    accumRank: computeLeafAccumRank(pick.nearTree, trees.length, rng), colorHex: pick.colorHex,
  }
}

function buildAutumnTiledCarpet(
  scene: Ws3dWutongScene, heightfield: Ws3dHeightfield, splatSampler: Ws3dSplatReader | null, rects: readonly Ws3dExclusionRect[],
  walkableSurface: Ws3dWalkableSurfaceIndex | null, waterY: number, hasWater: boolean,
  leafAtlas: THREE.DataTexture, sharedUniforms: Ws3dShaderUniforms, disposables: { dispose: () => void }[],
): { readonly group: THREE.Group; readonly tiles: AutumnTileEntry[] } | null {
  const pb = scene.anchors.playableBoundsM; const rng = createSeededRng(2026113); const trees = collectDeciduousTreeAnchors(scene)
  const pts: AutumnPlacement[] = []
  for (let gz = pb.minZ + 0.4; gz <= pb.maxZ - 0.4; gz += 0.46) {
    for (let gx = pb.minX + 0.4; gx <= pb.maxX - 0.4; gx += 0.46) {
      const p = tryBuildAutumnPlacement(gx + (rng() - 0.5) * 0.40, gz + (rng() - 0.5) * 0.40, heightfield, splatSampler, rects, trees, walkableSurface, sharedUniforms, waterY, hasWater, rng, pts.length)
      if (p) pts.push(p)
    }
  }
  for (const t of trees) {
    for (let k = 0; k < 44; k += 1) {
      const ang = rng() * Math.PI * 2; const rad = 0.75 + Math.sqrt(rng()) * (t.radiusM - 0.75)
      const p = tryBuildAutumnPlacement(t.wx + Math.cos(ang) * rad, t.wz + Math.sin(ang) * rad, heightfield, splatSampler, rects, trees, walkableSurface, sharedUniforms, waterY, hasWater, rng, pts.length)
      if (p) pts.push(p)
    }
  }
  shuffleSlice(pts, MAX_AUTUMN_CARPET_LEAVES, rng)
  if (pts.length === 0) return null

  const tileMap = new Map<string, AutumnPlacement[]>()
  for (const p of pts) {
    const key = `${Math.floor(p.wx / TILE_SIZE_M)},${Math.floor(p.wz / TILE_SIZE_M)}`
    const arr = tileMap.get(key)
    if (arr) arr.push(p)
    else tileMap.set(key, [p])
  }
  const baseGeo = createCuppedLeafGeometry(0.22)
  const mat = createAutumnCarpetMaterial(leafAtlas, sharedUniforms)
  const group = new THREE.Group(); group.name = 'WS3D_AutumnFallenLeafCarpet'
  group.userData.ws3dHideInReflection = true
  disposables.push(baseGeo, mat)

  const tiles: AutumnTileEntry[] = []; const up = new THREE.Vector3(0, 1, 0); const norm = new THREE.Vector3()
  const qSlope = new THREE.Quaternion(); const qYaw = new THREE.Quaternion(); const pos = new THREE.Vector3()
  const scl = new THREE.Vector3(); const mat4 = new THREE.Matrix4(); const col = new THREE.Color()

  for (const [key, list] of tileMap.entries()) {
    list.sort((a, b) => a.accumRank - b.accumRank)
    const geo = baseGeo.clone()
    const variants = new Float32Array(list.length); const pushScales = new Float32Array(list.length); const accumRanks = new Float32Array(list.length)
    for (let i = 0; i < list.length; i += 1) {
      variants[i] = list[i]!.variant; pushScales[i] = list[i]!.pushScale; accumRanks[i] = list[i]!.accumRank
    }
    geo.setAttribute('aLeafVariant', new THREE.InstancedBufferAttribute(variants, 1))
    geo.setAttribute('aLeafPushScale', new THREE.InstancedBufferAttribute(pushScales, 1))
    geo.setAttribute('aAccumRank', new THREE.InstancedBufferAttribute(accumRanks, 1))
    const mesh = new THREE.InstancedMesh(geo, mat, list.length)
    mesh.name = `WS3D_AutumnLeafTile_${key}`; mesh.castShadow = false; mesh.receiveShadow = true
    mesh.frustumCulled = true; mesh.raycast = NOOP_RAYCAST; mesh.userData.ws3dHideInReflection = true
    for (let i = 0; i < list.length; i += 1) {
      const p = list[i]!; norm.set(p.nx, p.ny, p.nz).normalize()
      qSlope.setFromUnitVectors(up, norm).multiply(qYaw.setFromAxisAngle(up, p.yaw))
      pos.set(p.wx, p.wy, p.wz); scl.setScalar(p.scale); mat4.compose(pos, qSlope, scl); mesh.setMatrixAt(i, mat4)
      col.setHex(p.colorHex).multiplyScalar(0.88 + ((i * 19) % 14) * 0.01); mesh.setColorAt(i, col)
    }
    mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingBox(); mesh.computeBoundingSphere()
    mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false
    group.add(mesh); tiles.push(createAutumnTileEntry(mesh, variants, pushScales, accumRanks)); disposables.push(geo, mesh)
  }
  group.updateMatrixWorld(true); group.matrixAutoUpdate = false; group.matrixWorldAutoUpdate = false
  return { group, tiles }
}

function countSortedRankPrefix(ranks: Float32Array, threshold: number): number {
  let lo = 0; let hi = ranks.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (ranks[mid]! <= threshold) lo = mid + 1
    else hi = mid
  }
  return lo
}

export class Ws3dSeasonGroundFxController {
  public readonly root = new THREE.Group()
  private readonly getGroundHeight: (wx: number, wz: number) => number; private readonly enableFourSeasons: boolean
  private readonly sharedUniforms: Ws3dShaderUniforms
  private readonly walkableSurface: Ws3dWalkableSurfaceIndex | null; private readonly waterSurfaceY: number; private readonly hasWater: boolean
  private readonly rng = createSeededRng(2026115); private readonly springFloraGroup: THREE.Group | null; private readonly springTiles: readonly SpringTileEntry[]
  private readonly autumnCarpetGroup: THREE.Group | null; private readonly autumnTiles: readonly AutumnTileEntry[]
  private readonly scatterMesh: THREE.InstancedMesh; private readonly scatterAlphaAttr: THREE.InstancedBufferAttribute
  private readonly scatterSlots: ScatterLeafSlot[]
  private readonly tmpPos = new THREE.Vector3(); private readonly tmpEuler = new THREE.Euler()
  private readonly tmpQuat = new THREE.Quaternion(); private readonly tmpScale = new THREE.Vector3()
  private readonly tmpMat4 = new THREE.Matrix4(); private readonly zeroMat4 = new THREE.Matrix4().makeScale(0, 0, 0)
  private scatterCursor = 0; private dashCooldownSec = 0; private flutterClockSec = 0
  private lastScatterX = Number.NaN; private lastScatterZ = Number.NaN
  private activeSeason: Ws3dActiveSeason = 'summer'; private qualityDensityScale = 1.0
  private leafPresence01 = 0; private accumControlled = false; private disposed = false

  constructor(options: Ws3dSeasonGroundFxOptions) {
    this.root.name = 'WS3D_SeasonGroundFx'; this.root.userData.ws3dHideInReflection = true; this.root.raycast = NOOP_RAYCAST
    this.getGroundHeight = (wx, wz) => options.heightfield.sampleHeight(wx, wz); this.enableFourSeasons = options.enableFourSeasons
    this.sharedUniforms = options.sharedUniforms
    this.walkableSurface = options.walkableSurface ?? null; this.waterSurfaceY = options.waterSurfaceY ?? 0.0; this.hasWater = options.hasWater ?? true
    const leafAtlas = createAutumnLeafAtlasTexture(options.smoothGround === true, options.disposables)
    const rects = collectGroundFxExclusionRects(options.scene)
    const splatSampler = options.splatSampler ?? (options.splatTex ? createSplatCpuSampler(options.splatTex, options.scene.boundsM) : null)
    const springMinGroundY = this.hasWater ? this.waterSurfaceY + 0.18 : Number.NEGATIVE_INFINITY
    const builtSpring = this.enableFourSeasons && splatSampler
      ? buildSpringFloraGroup(options.scene, options.heightfield, splatSampler, rects, options.sharedUniforms, options.disposables, springMinGroundY)
      : null
    this.springFloraGroup = builtSpring && builtSpring.tiles.length > 0 ? builtSpring.group : null
    this.springTiles = builtSpring?.tiles ?? []
    const builtCarpet = this.enableFourSeasons
      ? buildAutumnTiledCarpet(options.scene, options.heightfield, splatSampler, rects, this.walkableSurface, this.waterSurfaceY, this.hasWater, leafAtlas, options.sharedUniforms, options.disposables)
      : null
    this.autumnCarpetGroup = builtCarpet?.group ?? null; this.autumnTiles = builtCarpet?.tiles ?? []
    if (this.springFloraGroup) this.root.add(this.springFloraGroup)
    if (this.autumnCarpetGroup) this.root.add(this.autumnCarpetGroup)

    const scatterGeo = createCuppedLeafGeometry(0.22)
    this.scatterAlphaAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SCATTER_LEAVES), 1)
    this.scatterAlphaAttr.setUsage(THREE.DynamicDrawUsage); scatterGeo.setAttribute('aLeafAlpha', this.scatterAlphaAttr)
    const scatterVariants = new Float32Array(MAX_SCATTER_LEAVES)
    for (let i = 0; i < MAX_SCATTER_LEAVES; i += 1) scatterVariants[i] = i % 3
    scatterGeo.setAttribute('aLeafVariant', new THREE.InstancedBufferAttribute(scatterVariants, 1))
    const scatterMat = createAutumnScatterMaterial(leafAtlas)
    this.scatterMesh = new THREE.InstancedMesh(scatterGeo, scatterMat, MAX_SCATTER_LEAVES)
    this.scatterMesh.name = 'WS3D_AutumnScatterLeaves'; this.scatterMesh.castShadow = false; this.scatterMesh.receiveShadow = true
    this.scatterMesh.frustumCulled = false; this.scatterMesh.renderOrder = 3; this.scatterMesh.raycast = NOOP_RAYCAST
    const col = new THREE.Color()
    for (let i = 0; i < MAX_SCATTER_LEAVES; i += 1) {
      this.scatterMesh.setMatrixAt(i, this.zeroMat4); this.scatterMesh.setColorAt(i, col.setHex(AUTUMN_CARPET_HUES[i % AUTUMN_CARPET_HUES.length]!).multiplyScalar(0.9 + ((i * 17) % 15) * 0.01))
    }
    this.scatterMesh.instanceMatrix.needsUpdate = true; if (this.scatterMesh.instanceColor) this.scatterMesh.instanceColor.needsUpdate = true
    this.scatterSlots = Array.from({ length: MAX_SCATTER_LEAVES }, () => ({ active: false, landed: false, fadingOverWater: false, ageSec: 0, ttlSec: 2.6, landAgeSec: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, sx: 0, sy: 0, sz: 0, scale: 1, phase: 0 }))
    this.root.add(this.scatterMesh); options.disposables.push(scatterGeo, scatterMat, this.scatterMesh); options.root.add(this.root); this.syncSeasonState('summer')
  }

  private applyAutumnTileCounts(): void {
    for (const tile of this.autumnTiles) {
      if (!this.accumControlled) {
        tile.mesh.count = tile.activeMaxCount
      } else if (this.leafPresence01 <= 0.005) {
        tile.mesh.count = 0
      } else {
        const ranks = tile.activeMaxCount === tile.maxCount ? tile.activeRanks : tile.activeRanks.subarray(0, tile.activeMaxCount)
        tile.mesh.count = Math.max(0, Math.min(tile.activeMaxCount, countSortedRankPrefix(ranks, this.leafPresence01 + 0.04)))
      }
    }
  }

  public setQualityProfile(profile: Ws3dQualityProfile): void {
    this.qualityDensityScale = WS3D_QUALITY_SPECS[profile].grassDensityScale
    for (const tile of this.springTiles) tile.mesh.count = Math.max(1, Math.min(tile.maxCount, Math.round(tile.maxCount * this.qualityDensityScale)))
    for (const tile of this.autumnTiles) applyTileQualityCompaction(tile, this.qualityDensityScale)
    this.applyAutumnTileCounts()
  }

  private sampleSurfaceY(wx: number, wz: number): number {
    const hfY = this.getGroundHeight(wx, wz)
    return this.walkableSurface?.resolveSurfaceAt(wx, wz, hfY)?.y ?? hfY
  }

  private hasActiveScatter(): boolean {
    for (const s of this.scatterSlots) if (s.active) return true
    return false
  }

  private clearScatter(): void {
    for (let i = 0; i < MAX_SCATTER_LEAVES; i += 1) { this.scatterSlots[i]!.active = false; this.scatterAlphaAttr.setX(i, 0); this.scatterMesh.setMatrixAt(i, this.zeroMat4) }
    this.scatterAlphaAttr.needsUpdate = true; this.scatterMesh.instanceMatrix.needsUpdate = true
    this.lastScatterX = Number.NaN; this.lastScatterZ = Number.NaN
  }

  private spawnScatterBurst(wx: number, wz: number, dirX: number, dirZ: number, count: number, dashBoost: number): void {
    const perpX = -dirZ; const perpZ = dirX; const groundY = this.sampleSurfaceY(wx, wz); const speedScale = 1 + dashBoost * 0.45
    for (let i = 0; i < count; i += 1) {
      const slot = this.scatterSlots[this.scatterCursor]!; this.scatterCursor = (this.scatterCursor + 1) % MAX_SCATTER_LEAVES
      const side = i % 2 === 0 ? 1 : -1; const latSpeed = (1.9 + this.rng() * 2.0) * speedScale * side; const fwdSpeed = (this.rng() - 0.55) * 1.15
      Object.assign(slot, {
        active: true, landed: false, fadingOverWater: false, ageSec: 0, landAgeSec: 0, ttlSec: 2.4 + this.rng() * 0.9,
        x: wx + perpX * side * 0.14 + (this.rng() - 0.5) * 0.18, y: groundY + 0.06 + this.rng() * 0.06, z: wz + perpZ * side * 0.14 + (this.rng() - 0.5) * 0.18,
        vx: perpX * latSpeed + dirX * fwdSpeed, vy: (1.45 + this.rng() * 1.45) * (1 + dashBoost * 0.25), vz: perpZ * latSpeed + dirZ * fwdSpeed,
        rx: this.rng() * Math.PI * 2, ry: this.rng() * Math.PI * 2, rz: this.rng() * Math.PI * 2,
        sx: (this.rng() - 0.5) * 10, sy: (this.rng() - 0.5) * 9, sz: (this.rng() - 0.5) * 10, scale: 0.8 + this.rng() * 0.48, phase: this.rng() * Math.PI * 2,
      })
    }
  }

  public syncAccumulationState(accumState: Ws3dSeasonAccumulationState): void {
    if (this.disposed) return
    this.accumControlled = true
    const prevPresence = this.leafPresence01
    this.activeSeason = accumState.activeSeason
    this.leafPresence01 = Math.max(0, Math.min(1, accumState.leafPresence01))
    this.sharedUniforms.uLeafAccum01.value = this.leafPresence01
    const leavesVisible = this.enableFourSeasons && this.leafPresence01 > 0.005
    const snowClearsSpring = accumState.seasonSnow01 < 0.35
    if (this.springFloraGroup) this.springFloraGroup.visible = this.enableFourSeasons && accumState.activeSeason === 'spring' && snowClearsSpring
    if (this.autumnCarpetGroup) this.autumnCarpetGroup.visible = leavesVisible
    this.scatterMesh.visible = leavesVisible || this.hasActiveScatter()
    if (prevPresence > 0.005 && !leavesVisible) this.clearScatter()
    this.applyAutumnTileCounts()
  }

  public syncSeasonState(season: Ws3dActiveSeason): void {
    if (this.disposed) return
    const prev = this.activeSeason; this.activeSeason = season
    if (!this.accumControlled) {
      this.leafPresence01 = season === 'autumn' ? 1.0 : 0.0
      if (season === 'autumn') this.sharedUniforms.uLeafAccum01.value = 1.0
      else if (prev === 'autumn') this.sharedUniforms.uLeafAccum01.value = 0.0
    }
    const leavesVisible = this.enableFourSeasons && this.leafPresence01 > 0.005
    if (this.springFloraGroup) this.springFloraGroup.visible = this.enableFourSeasons && season === 'spring' && this.sharedUniforms.uSeasonSnow.value < 0.35
    if (this.autumnCarpetGroup) this.autumnCarpetGroup.visible = leavesVisible
    this.scatterMesh.visible = leavesVisible || (this.enableFourSeasons && this.hasActiveScatter())
    if (prev === 'autumn' && season !== 'autumn' && !leavesVisible) this.clearScatter()
  }

  public pushStep(wx: number, wz: number, dirX: number, dirZ: number, _strength: number, dashBoost: number, season?: Ws3dActiveSeason): void {
    if (this.disposed) return
    if (season && !this.accumControlled) this.syncSeasonState(season)
    if (!this.enableFourSeasons || this.leafPresence01 < 0.12) return
    const len = Math.hypot(dirX, dirZ); const ux = len > 1e-4 ? dirX / len : 0; const uz = len > 1e-4 ? dirZ / len : 1
    if (!Number.isFinite(this.lastScatterX) || Math.hypot(wx - this.lastScatterX, wz - this.lastScatterZ) > TELEPORT_THRESHOLD_M) {
      this.lastScatterX = wx; this.lastScatterZ = wz; return
    }
    const triggerDash = dashBoost > 0.5 && this.dashCooldownSec <= 0
    if (Math.hypot(wx - this.lastScatterX, wz - this.lastScatterZ) < SCATTER_STRIDE_M && !triggerDash) return
    const surfY = this.sampleSurfaceY(wx, wz)
    const structKind = this.walkableSurface?.findStructureAt(wx, wz) ?? null
    const overWater = this.hasWater && !structKind && surfY <= this.waterSurfaceY + 0.15
    if (overWater || isInsideShelterBoxes(wx, surfY, wz, this.sharedUniforms)) {
      this.lastScatterX = wx; this.lastScatterZ = wz; return
    }
    this.lastScatterX = wx; this.lastScatterZ = wz; if (triggerDash) this.dashCooldownSec = 0.12
    const baseCount = triggerDash ? 14 + Math.floor(this.rng() * 5) : 7 + Math.floor(this.rng() * 6)
    const scaledCount = Math.max(1, Math.round(baseCount * Math.max(0.35, Math.min(1, this.leafPresence01))))
    this.spawnScatterBurst(wx, wz, ux, uz, scaledCount, dashBoost)
  }

  private stepScatterLeaves(dt: number): void {
    let dirty = false; const drag = Math.exp(-2.4 * dt)
    for (let i = 0; i < MAX_SCATTER_LEAVES; i += 1) {
      const s = this.scatterSlots[i]!; if (!s.active) continue
      dirty = true; s.ageSec += dt
      if (s.ageSec >= s.ttlSec) { s.active = false; this.scatterAlphaAttr.setX(i, 0); this.scatterMesh.setMatrixAt(i, this.zeroMat4); continue }
      if (!s.landed) {
        s.vx *= drag; s.vz *= drag; s.vy -= 6.8 * dt
        s.x += (s.vx + Math.sin(this.flutterClockSec * 5.2 + s.phase) * 0.42) * dt
        s.z += (s.vz + Math.cos(this.flutterClockSec * 4.6 + s.phase) * 0.42) * dt
        s.y += s.vy * dt; s.rx += s.sx * dt; s.ry += s.sy * dt; s.rz += s.sz * dt
        const surfY = this.sampleSurfaceY(s.x, s.z)
        const hitWater = this.hasWater && surfY <= this.waterSurfaceY + 0.12 && !this.walkableSurface?.findStructureAt(s.x, s.z)
        if (s.y <= surfY + 0.025) {
          s.y = hitWater ? this.waterSurfaceY + 0.02 : surfY + 0.025
          s.vx = 0; s.vy = 0; s.vz = 0; s.landed = true; s.landAgeSec = s.ageSec; s.rx = 0; s.rz = 0
          if (hitWater) { s.fadingOverWater = true; s.ttlSec = Math.min(s.ttlSec, s.ageSec + 0.18) }
        }
      }
      const fadeOut = s.landed ? Math.max(0, 1 - (s.ageSec - s.landAgeSec) / Math.max(0.15, s.ttlSec - s.landAgeSec)) : 1
      this.tmpPos.set(s.x, s.y, s.z); this.tmpEuler.set(s.rx, s.ry, s.rz); this.tmpQuat.setFromEuler(this.tmpEuler); this.tmpScale.setScalar(s.scale)
      this.tmpMat4.compose(this.tmpPos, this.tmpQuat, this.tmpScale)
      this.scatterAlphaAttr.setX(i, Math.min(1, s.ageSec / 0.05) * fadeOut * (s.fadingOverWater ? 0.55 : 0.94))
      this.scatterMesh.setMatrixAt(i, this.tmpMat4)
    }
    if (dirty) { this.scatterAlphaAttr.needsUpdate = true; this.scatterMesh.instanceMatrix.needsUpdate = true }
  }

  public update(deltaSec: number, season: Ws3dActiveSeason): void {
    if (this.disposed) return
    if (!this.accumControlled) this.syncSeasonState(season)
    const dt = Math.max(0, Math.min(0.1, Number.isFinite(deltaSec) ? deltaSec : 0))
    if (dt <= 0) return
    this.flutterClockSec += dt
    if (this.dashCooldownSec > 0) this.dashCooldownSec = Math.max(0, this.dashCooldownSec - dt)
    if (this.enableFourSeasons && (this.leafPresence01 > 0.005 || this.hasActiveScatter())) {
      this.stepScatterLeaves(dt)
      this.scatterMesh.visible = this.leafPresence01 > 0.005 || this.hasActiveScatter()
    }
  }

  public getDiagnostics(): Ws3dSeasonGroundFxSnapshot {
    let springFlowerCount = 0; for (const t of this.springTiles) springFlowerCount += t.mesh.count
    let autumnScatterActiveCount = 0; for (const s of this.scatterSlots) if (s.active) autumnScatterActiveCount += 1
    let autumnLeafCarpetCount = 0; for (const t of this.autumnTiles) autumnLeafCarpetCount += t.mesh.count
    return { springFlowerCount, autumnLeafCarpetCount, autumnScatterActiveCount }
  }
  public dispose(): void { if (!this.disposed) { this.disposed = true; this.root.parent?.remove(this.root) } }
}

export function createProtoSeasonFxBundle(input: {
  readonly root: THREE.Group; readonly scene: Ws3dWutongScene; readonly heightfield: Ws3dHeightfield
  readonly splatTex: THREE.Texture | null; readonly grassCarpetGroup: THREE.Group | null
  readonly scalableGrassMeshes: readonly ScalableGrassEntry[]; readonly enableFourSeasons: boolean
  readonly sharedUniforms: Ws3dShaderUniforms; readonly disposables: { dispose: () => void }[]; readonly getActiveSeason: () => Ws3dActiveSeason
  readonly splatSampler?: Ws3dSplatReader | null; readonly walkableSurface?: Ws3dWalkableSurfaceIndex | null
  readonly waterSurfaceY?: number; readonly hasWater?: boolean; readonly smoothGround?: boolean
}) {
  const { root, scene, heightfield, splatTex, grassCarpetGroup, scalableGrassMeshes, enableFourSeasons, sharedUniforms, disposables, getActiveSeason, splatSampler, walkableSurface, waterSurfaceY, hasWater, smoothGround } = input
  const seasonFx = new Ws3dSeasonGroundFxController({ root, scene, heightfield, splatTex, sharedUniforms, enableFourSeasons, disposables, splatSampler, walkableSurface, waterSurfaceY, hasWater, smoothGround })
  const snowFootprints = new Ws3dSnowFootprintsController({ root, scene, heightfield, getGroundHeight: (wx, wz) => heightfield.sampleHeight(wx, wz), sharedUniforms, disposables, walkableSurface, waterSurfaceY, hasWater })
  let qualityDensityScale = 1.0; let lastGrassPresence = 1.0; let lastSeasonSnow = 0; let lastSeason: Ws3dActiveSeason = 'summer'
  const syncCoverVisibility = (activeSeason: Ws3dActiveSeason, grassPresence01: number, seasonSnow01: number): void => {
    applyGrassDensityScale(scalableGrassMeshes, qualityDensityScale, grassPresence01)
    applySeasonalGroundCoverVisibility(scalableGrassMeshes, grassCarpetGroup, activeSeason, enableFourSeasons, grassPresence01, seasonSnow01)
  }
  const syncAccumulationState = (accumState: Ws3dSeasonAccumulationState): void => {
    const snow01 = enableFourSeasons ? accumState.seasonSnow01 : 0
    lastSeason = accumState.activeSeason; lastGrassPresence = accumState.grassPresence01; lastSeasonSnow = snow01
    seasonFx.syncAccumulationState(accumState)
    syncCoverVisibility(accumState.activeSeason, accumState.grassPresence01, snow01)
    snowFootprints.syncSeasonState(accumState.activeSeason, snow01)
  }
  const syncSeasonGroundState = (activeSeason: Ws3dActiveSeason): void => {
    lastSeason = activeSeason; lastSeasonSnow = enableFourSeasons ? sharedUniforms.uSeasonSnow.value : 0
    syncCoverVisibility(activeSeason, lastGrassPresence, lastSeasonSnow)
    seasonFx.syncSeasonState(activeSeason); snowFootprints.syncSeasonState(activeSeason, lastSeasonSnow)
  }
  const pushSeasonGroundFx = (wx: number, wz: number, dirX: number, dirZ: number, strength: number, dashBoost: number, activeSeason?: Ws3dActiveSeason): void => {
    const resolved = activeSeason ?? getActiveSeason()
    seasonFx.pushStep(wx, wz, dirX, dirZ, strength, dashBoost, resolved)
    if (enableFourSeasons) snowFootprints.pushStep(wx, wz, dirX, dirZ, dashBoost, resolved, sharedUniforms.uSeasonSnow.value)
  }
  const stepSeasonGroundFx = (deltaSec: number, _elapsedSec: number, _heroPos: THREE.Vector3, activeSeason: Ws3dActiveSeason, snowAmount = sharedUniforms.uSeasonSnow.value): void => {
    lastSeason = activeSeason; seasonFx.update(deltaSec, activeSeason); snowFootprints.update(deltaSec, activeSeason, enableFourSeasons ? snowAmount : 0)
  }
  const setQualityProfile = (profile: Ws3dQualityProfile): void => {
    qualityDensityScale = WS3D_QUALITY_SPECS[profile].grassDensityScale
    seasonFx.setQualityProfile(profile); syncCoverVisibility(lastSeason, lastGrassPresence, lastSeasonSnow)
  }
  const getDiagnostics = (): Ws3dSeasonGroundFxDiagnostics => {
    const fx = seasonFx.getDiagnostics(); const fp = snowFootprints.getDiagnostics()
    return {
      activeSeason: getActiveSeason(),
      grassCarpetVisible: grassCarpetGroup ? grassCarpetGroup.visible : scalableGrassMeshes.some((e) => e.groundCoverClass === 'meadow_grass' && e.mesh.visible),
      springFlowerCount: fx.springFlowerCount, autumnLeafCarpetCount: fx.autumnLeafCarpetCount,
      autumnScatterActiveCount: fx.autumnScatterActiveCount, snowFootprintCount: fp.activeFootprintCount, snowPuffActiveCount: fp.activePuffCount,
    }
  }
  syncSeasonGroundState('summer')
  return { root: seasonFx.root, snowRoot: snowFootprints.root, setQualityProfile, syncAccumulationState, syncSeasonGroundState, pushSeasonGroundFx, stepSeasonGroundFx, getDiagnostics, dispose: () => { seasonFx.dispose(); snowFootprints.dispose() } }
}
