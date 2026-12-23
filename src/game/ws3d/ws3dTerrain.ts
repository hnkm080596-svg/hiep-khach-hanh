// Multi-tier stepped terrain, vertical pixel-art cliff retaining walls, 3D stone stairs, sky dome, and grass tufts.

import * as THREE from 'three'
import type { Ws3dAssetCache } from './ws3dAssets'
import type { Ws3dDayNightState } from './ws3dDayNight'
import type { Ws3dCliffSegment, Ws3dElevationField } from './ws3dElevation'
import { freezeWs3dStaticSubtree } from './ws3dMaterialPolicy'
import type { Ws3dSceneManifest, Ws3dStairDef } from './ws3dSchema'
import { applyWsArchShader, applyWsTerrainShader, type Ws3dShaderUniforms } from './ws3dShaders'

export interface SkyDomeHandle {
  readonly mesh: THREE.Mesh
  readonly updateDayNight: (dayNight: Ws3dDayNightState) => void
}

function createHashRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function cloneRepeatedTexture(base: THREE.Texture, repeatX: number, repeatY: number): THREE.Texture {
  const tex = base.clone()
  tex.colorSpace = base.colorSpace
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(Math.max(0.1, repeatX), Math.max(0.1, repeatY))
  tex.needsUpdate = true
  return tex
}

export async function loadSkinTerrainTextures(
  assetCache: Ws3dAssetCache,
  skinTheme: string,
): Promise<Map<string, THREE.Texture>> {
  const map = new Map<string, THREE.Texture>()
  const slots: ReadonlyArray<readonly [string, string, number, boolean]> = [
    ['grass', 'ground_grass.png', 0x4b6b32, true],
    ['dirt', 'ground_dirt.png', 0x7b6545, true],
    ['flagstone', 'ground_flagstone.png', 0x80745c, true],
    ['pebble', 'ground_pebble.png', 0x4b4e48, true],
    ['cliff_wall', 'cliff_wall.png', 0x5c5c4a, true],
    ['stair_stone', 'stair_stone.png', 0x847a66, true],
  ]
  const jobs = slots.map(([key, file, fallback, repeat]) =>
    assetCache.loadSkinTexture(skinTheme, file, { srgb: true, repeat, fallbackColorHex: fallback }).then((tex) => {
      map.set(key, tex)
    }),
  )
  jobs.push(
    assetCache
      .loadTexture('hd2d:shared:grass_strip', 'assets/hd2d/shared/grass_strip.png', {
        srgb: true, repeat: false, fallbackColorHex: 0x567a34,
      })
      .then((tex) => { map.set('shared:grass_strip', tex) }),
  )
  await Promise.all(jobs)
  return map
}

export function buildSkyDome(
  zoneGroup: THREE.Group,
  worldW: number,
  worldD: number,
  disposables: { dispose: () => void }[],
): SkyDomeHandle {
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(0x5c9de0) },
    uHorizonColor: { value: new THREE.Color(0xf9ebd0) },
  }
  const skyGeo = new THREE.SphereGeometry(Math.max(180, worldW + worldD), 24, 16)
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
varying float vNormY;
void main() {
  vNormY = clamp(normalize(position).y * 0.5 + 0.5, 0.0, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uTopColor;
uniform vec3 uHorizonColor;
varying float vNormY;
void main() {
  gl_FragColor = vec4(mix(uHorizonColor, uTopColor, smoothstep(0.45, 0.88, vNormY)), 1.0);
}`,
  })
  const sky = new THREE.Mesh(skyGeo, skyMat)
  sky.renderOrder = -20
  sky.position.set(worldW * 0.5, 0, worldD * 0.5)
  disposables.push(skyGeo, skyMat)
  zoneGroup.add(sky)
  return {
    mesh: sky,
    updateDayNight(dayNight: Ws3dDayNightState) {
      skyUniforms.uTopColor.value.copy(dayNight.skyTopColor)
      skyUniforms.uHorizonColor.value.copy(dayNight.skyHorizonColor)
    },
  }
}

function buildCliffRetainingWalls(
  zoneGroup: THREE.Group,
  textures: ReadonlyMap<string, THREE.Texture>,
  segments: readonly Ws3dCliffSegment[],
  repM: number,
  wsUniforms: Ws3dShaderUniforms,
  disposables: { dispose: () => void }[],
): void {
  if (segments.length === 0) return
  const cliffBase = textures.get('cliff_wall')
  const baseTex = cliffBase ? cloneRepeatedTexture(cliffBase, 1, 1) : null
  if (baseTex) {
    baseTex.wrapT = THREE.ClampToEdgeWrapping
    disposables.push(baseTex)
  }
  const wallMat = new THREE.MeshStandardMaterial({
    map: baseTex,
    color: baseTex ? 0xffffff : 0x5c5c4a,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  })
  applyWsArchShader(wallMat, wsUniforms, null)
  disposables.push(wallMat)

  const capMats = new Map<string, THREE.MeshStandardMaterial>()
  const getCapMat = (surface: string): THREE.MeshStandardMaterial => {
    const cached = capMats.get(surface)
    if (cached) return cached
    const src = textures.get(surface) ?? textures.get('grass')
    const tex = src ? cloneRepeatedTexture(src, 1, 1) : null
    if (tex) disposables.push(tex)
    const mat = new THREE.MeshStandardMaterial({ map: tex, color: tex ? 0xffffff : 0x6a7846, roughness: 0.92, metalness: 0.0 })
    applyWsArchShader(mat, wsUniforms, null)
    disposables.push(mat)
    capMats.set(surface, mat)
    return mat
  }

  const wallGroup = new THREE.Group()
  wallGroup.name = 'WS3D_CliffWalls'
  const capDepth = 1.05
  for (const seg of segments) {
    const len = Math.hypot(seg.x1 - seg.x0, seg.z1 - seg.z0)
    const h = seg.topY - seg.bottomY + 0.14
    if (len < 0.2 || h < 0.2) continue

    const geo = new THREE.PlaneGeometry(len, h)
    const uv = geo.attributes.uv!
    const repeatU = Math.max(0.5, len / 3.2)
    for (let i = 0; i < uv.count; i += 1) uv.setX(i, uv.getX(i) * repeatU)
    uv.needsUpdate = true
    const mesh = new THREE.Mesh(geo, wallMat)
    const mx = (seg.x0 + seg.x1) * 0.5
    const mz = (seg.z0 + seg.z1) * 0.5
    mesh.position.set(mx, seg.bottomY - 0.1 + h * 0.5, mz)
    mesh.rotation.y = Math.atan2(seg.normalX, seg.normalZ)
    mesh.castShadow = true
    mesh.receiveShadow = true
    disposables.push(geo)
    wallGroup.add(mesh)

    // Crisp horizontal top rim cap bridging the inset terrain cells cleanly to the vertical cliff lip.
    const capGeo = new THREE.PlaneGeometry(len + 0.08, capDepth)
    capGeo.rotateX(-Math.PI / 2)
    const capUv = capGeo.attributes.uv!
    for (let i = 0; i < capUv.count; i += 1) {
      capUv.setXY(i, (capUv.getX(i) * len) / repM, (capUv.getY(i) * capDepth) / repM)
    }
    capUv.needsUpdate = true
    const cap = new THREE.Mesh(capGeo, getCapMat(seg.surface))
    cap.position.set(mx - seg.normalX * (capDepth * 0.48), seg.topY + 0.018, mz - seg.normalZ * (capDepth * 0.48))
    cap.rotation.y = Math.atan2(seg.normalX, seg.normalZ)
    cap.receiveShadow = true
    disposables.push(capGeo)
    wallGroup.add(cap)
  }
  zoneGroup.add(wallGroup)
  freezeWs3dStaticSubtree(wallGroup)
}

function orientStairGroup(stair: Ws3dStairDef, group: THREE.Group): void {
  group.position.set(stair.wx, 0, stair.wz)
  if (stair.ascentDir === 'north') group.rotation.y = 0
  else if (stair.ascentDir === 'south') group.rotation.y = Math.PI
  else if (stair.ascentDir === 'east') group.rotation.y = -Math.PI * 0.5
  else group.rotation.y = Math.PI * 0.5
}

function buildSingleStaircase(
  stair: Ws3dStairDef,
  mat: THREE.MeshStandardMaterial,
  disposables: { dispose: () => void }[],
): { readonly group: THREE.Group; readonly hitMeshes: THREE.Mesh[] } {
  const group = new THREE.Group()
  group.name = `WS3D_Stair_${stair.id}`
  orientStairGroup(stair, group)
  const hitMeshes: THREE.Mesh[] = []

  const rise = stair.toY - stair.fromY
  const steps = Math.max(6, Math.min(18, Math.round(Math.abs(rise) / 0.22)))
  const treadD = stair.lengthM / steps
  const stepRise = rise / steps
  const halfL = stair.lengthM * 0.5

  for (let i = 0; i < steps; i += 1) {
    const topY = stair.fromY + stepRise * (i + 1)
    const baseH = Math.max(0.18, topY - Math.min(stair.fromY, stair.toY) + 0.16)
    const geo = new THREE.BoxGeometry(stair.widthM, baseH, treadD + 0.03)
    const mesh = new THREE.Mesh(geo, mat)
    const lz = halfL - treadD * (i + 0.5)
    mesh.position.set(0, topY - baseH * 0.5, lz)
    mesh.castShadow = true
    mesh.receiveShadow = true
    disposables.push(geo)
    group.add(mesh)
    hitMeshes.push(mesh)
  }

  // Stepped stone cheek parapets rising alongside the stairs so bottom steps stay unobstructed.
  const cheekW = 0.32
  const cheekSegs = 3
  const segLen = stair.lengthM / cheekSegs
  for (let k = 0; k < cheekSegs; k += 1) {
    const segTopY = stair.fromY + rise * ((k + 1) / cheekSegs) + 0.28
    const segH = Math.max(0.42, segTopY - Math.min(stair.fromY, stair.toY) + 0.18)
    const cheekGeo = new THREE.BoxGeometry(cheekW, segH, segLen + 0.04)
    disposables.push(cheekGeo)
    const lz = halfL - segLen * (k + 0.5)
    for (const side of [-1, 1] as const) {
      const cheek = new THREE.Mesh(cheekGeo, mat)
      cheek.position.set(side * (stair.widthM * 0.5 + cheekW * 0.45), segTopY - segH * 0.5, lz)
      cheek.castShadow = true
      cheek.receiveShadow = true
      group.add(cheek)
    }
  }
  return { group, hitMeshes }
}

export function buildMultiTierTerrain(
  zoneGroup: THREE.Group,
  textures: ReadonlyMap<string, THREE.Texture>,
  scene3d: Ws3dSceneManifest | null,
  elevation: Ws3dElevationField,
  splatTex: THREE.DataTexture,
  wsUniforms: Ws3dShaderUniforms,
  disposables: { dispose: () => void }[],
): THREE.Mesh[] {
  const terrainMeshes: THREE.Mesh[] = []
  const worldW = elevation.worldWidthM
  const worldD = elevation.worldDepthM
  const repM = scene3d?.groundRepeatM ?? 5.5
  const fullW = worldW + 24
  const fullD = worldD + 24

  const grassBase = textures.get('grass')
  if (!grassBase) return terrainMeshes
  const clone1 = (t: THREE.Texture | undefined): THREE.Texture | null => (t ? cloneRepeatedTexture(t, 1, 1) : null)
  const gTex = cloneRepeatedTexture(grassBase, fullW / repM, fullD / repM)
  const dTex = clone1(textures.get('dirt'))
  const fTex = clone1(textures.get('flagstone'))
  const pTex = clone1(textures.get('pebble'))
  for (const extra of [dTex, fTex, pTex]) if (extra) disposables.push(extra)

  const geo = new THREE.PlaneGeometry(fullW, fullD, 256, 192)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position!
  for (let i = 0; i < pos.count; i += 1) {
    const wx = worldW * 0.5 + pos.getX(i)
    const wz = worldD * 0.5 + pos.getZ(i)
    pos.setY(i, elevation.getTerrainVertexHeight(wx, wz))
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()

  const mat = new THREE.MeshStandardMaterial({ map: gTex, roughness: 0.92, metalness: 0.0 })
  applyWsTerrainShader(
    mat,
    { splatTex, dirtTex: dTex, flagstoneTex: fTex, pebbleTex: pTex, worldW, worldD, groundRepeatM: repM },
    wsUniforms,
  )
  const groundMesh = new THREE.Mesh(geo, mat)
  groundMesh.position.set(worldW * 0.5, 0, worldD * 0.5)
  groundMesh.receiveShadow = true
  freezeWs3dStaticSubtree(groundMesh)
  disposables.push(gTex, geo, mat)
  zoneGroup.add(groundMesh)
  terrainMeshes.push(groundMesh)

  buildCliffRetainingWalls(zoneGroup, textures, elevation.computeCliffSegments(), repM, wsUniforms, disposables)

  const stairs = scene3d?.stairs ?? []
  if (stairs.length > 0) {
    const stairTex = clone1(textures.get('stair_stone'))
    if (stairTex) disposables.push(stairTex)
    const stairMat = new THREE.MeshStandardMaterial({ map: stairTex, color: stairTex ? 0xffffff : 0x847a66, roughness: 0.9, metalness: 0.0 })
    applyWsArchShader(stairMat, wsUniforms, null)
    disposables.push(stairMat)
    for (const stair of stairs) {
      const built = buildSingleStaircase(stair, stairMat, disposables)
      freezeWs3dStaticSubtree(built.group)
      zoneGroup.add(built.group)
      terrainMeshes.push(...built.hitMeshes)
    }
  }
  return terrainMeshes
}

export function buildZoneInstancedGrass(
  zoneGroup: THREE.Group,
  grassTex: THREE.Texture | undefined,
  elevation: Ws3dElevationField,
  wsUniforms: Ws3dShaderUniforms,
  disposables: { dispose: () => void }[],
  targetCount = 2200,
): THREE.InstancedMesh | null {
  if (!grassTex) return null
  const rng = createHashRng(74119)
  const dummy = new THREE.Object3D()
  const matrices: THREE.Matrix4[] = []
  const tints: THREE.Color[] = []
  const palette = [0xdcf0b8, 0xcce8a6, 0xe8f2c2, 0xf2e4a8, 0xf2d8b4]

  for (let i = 0; i < targetCount * 4 && matrices.length < targetCount; i += 1) {
    const wx = 1.5 + rng() * Math.max(4, elevation.worldWidthM - 3)
    const wz = 1.5 + rng() * Math.max(4, elevation.worldDepthM - 3)
    if (elevation.sampleSurface(wx, wz) !== 'grass') continue
    if (elevation.sampleStreamMask(wx, wz).water >= 0.08 || elevation.isInsideStair(wx, wz)) continue
    const wy = elevation.getGroundHeight(wx, wz)
    dummy.position.set(wx, wy - 0.01, wz)
    dummy.rotation.set(-0.08 + rng() * 0.12, (rng() - 0.5) * 0.65, 0)
    dummy.scale.set(0.72 + rng() * 0.46, 0.68 + rng() * 0.42, 1)
    dummy.updateMatrix()
    matrices.push(dummy.matrix.clone())
    const hex = rng() > 0.88 ? palette[3 + Math.floor(rng() * 2)]! : palette[Math.floor(rng() * 3)]!
    tints.push(new THREE.Color(hex))
  }

  if (matrices.length === 0) return null
  const geo = new THREE.PlaneGeometry(1.45, 0.6, 1, 2)
  geo.translate(0, 0.3, 0)
  const mat = new THREE.MeshStandardMaterial({ map: grassTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 })
  mat.customProgramCacheKey = () => 'ws3d_zone_grass_wind_v3'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wsUniforms.uTime
    shader.uniforms.uWindStrength = wsUniforms.uWindStrength
    shader.uniforms.uWindDir = wsUniforms.uWindDir
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWindStrength;\nuniform vec2 uWindDir;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#ifdef USE_INSTANCING
vec3 gBase = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
float tip = clamp(position.y / 0.6, 0.0, 1.0);
float sway = sin(uTime * 1.9 + gBase.x * 0.55 + gBase.z * 0.45) * 0.095 * clamp(uWindStrength, 0.0, 2.0);
transformed.x += sway * tip * tip * uWindDir.x;
transformed.z += sway * tip * tip * uWindDir.y;
#endif`,
      )
  }

  const instanced = new THREE.InstancedMesh(geo, mat, matrices.length)
  instanced.receiveShadow = true
  for (let i = 0; i < matrices.length; i += 1) {
    instanced.setMatrixAt(i, matrices[i]!)
    instanced.setColorAt(i, tints[i]!)
  }
  instanced.instanceMatrix.needsUpdate = true
  instanced.computeBoundingSphere()
  if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true
  freezeWs3dStaticSubtree(instanced)
  disposables.push(geo, mat, instanced)
  zoneGroup.add(instanced)
  return instanced
}
