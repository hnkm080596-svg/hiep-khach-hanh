// Procedural textures, geometries, and GLSL shaders for ambient wind wisps and Kim Tuyen Dan Lo wayfinding.

import * as THREE from 'three'

export const GOLDEN_THREAD_SEGMENTS = 200
const PHI = 0.6180339887498949

export interface BiomeWindPalette {
  readonly ribbonPrimary: number
  readonly ribbonAccent: number
  readonly particleA: number
  readonly particleB: number
  readonly vortexHex: number
}

const BIOME_WIND_PALETTES: Readonly<Record<string, BiomeWindPalette>> = {
  sect_dao_hoa_dao: { ribbonPrimary: 0xe8b4c8, ribbonAccent: 0xf7e4ec, particleA: 0xff8cb6, particleB: 0xffe0eb, vortexHex: 0xe49eb8 },
  sect_ngu_doc: { ribbonPrimary: 0x8cc8be, ribbonAccent: 0xc5d8d6, particleA: 0x2dd4bf, particleB: 0xa78bfa, vortexHex: 0x7cbdb2 },
  sect_tung_son_thieu_lam: { ribbonPrimary: 0xe6c88c, ribbonAccent: 0xf6ead0, particleA: 0xeba834, particleB: 0xd96b27, vortexHex: 0xdab474 },
  foot_thieu_lam: { ribbonPrimary: 0xdfc490, ribbonAccent: 0xf3e8d0, particleA: 0xe5a83b, particleB: 0xd97736, vortexHex: 0xd0b07a },
  road_so_cap_giang_nam: { ribbonPrimary: 0xe4cca0, ribbonAccent: 0xf4ece0, particleA: 0xe5a235, particleB: 0xc96f28, vortexHex: 0xcbb88c },
  sect_vo_dang: { ribbonPrimary: 0xc4e2dc, ribbonAccent: 0xedf6f4, particleA: 0x5eead4, particleB: 0xd8f3ec, vortexHex: 0xa8d4cc },
  foot_vo_dang: { ribbonPrimary: 0xc6deda, ribbonAccent: 0xeaf4f2, particleA: 0x4fd1c5, particleB: 0xe2f3ef, vortexHex: 0xa6cec6 },
  tieu_vien_gia_vien: { ribbonPrimary: 0xd8d2b4, ribbonAccent: 0xf2eee2, particleA: 0x34d399, particleB: 0xf59e0b, vortexHex: 0xc2c8a4 },
}
const DEFAULT_WIND_PALETTE: BiomeWindPalette = {
  ribbonPrimary: 0xd8dfd8,
  ribbonAccent: 0xf2efe6,
  particleA: 0x2cc99e,
  particleB: 0xe5aa35,
  vortexHex: 0xc8d8cc,
}

export function resolveBiomeWindPalette(zoneId: string | null | undefined): BiomeWindPalette {
  return zoneId ? (BIOME_WIND_PALETTES[zoneId] ?? DEFAULT_WIND_PALETTE) : DEFAULT_WIND_PALETTE
}

export function smoothStepRange(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function hash2Periodic(ix: number, iy: number, px: number, py: number, seed: number): number {
  const wx = ((ix % px) + px) % px
  const wy = ((iy % py) + py) % py
  const n = Math.sin(wx * 127.1 + wy * 311.7 + seed * 74.7) * 43758.5453123
  return n - Math.floor(n)
}

function sampleTileableValueNoise(u: number, v: number, periodX: number, periodY: number, seed: number): number {
  const x = u * periodX
  const y = v * periodY
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)

  const n00 = hash2Periodic(ix, iy, periodX, periodY, seed)
  const n10 = hash2Periodic(ix + 1, iy, periodX, periodY, seed)
  const n01 = hash2Periodic(ix, iy + 1, periodX, periodY, seed)
  const n11 = hash2Periodic(ix + 1, iy + 1, periodX, periodY, seed)

  const nx0 = n00 + (n10 - n00) * sx
  const nx1 = n01 + (n11 - n01) * sx
  return nx0 + (nx1 - nx0) * sy
}

/** Creates a seamless 64x64 anisotropic noise DataTexture for silk/wind flow erosion. */
export function createWindNoiseDataTexture(): THREE.DataTexture {
  const size = 64
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    const v = y / size
    for (let x = 0; x < size; x += 1) {
      const u = x / size
      const r1 = sampleTileableValueNoise(u, v, 4, 8, 1.3)
      const r2 = sampleTileableValueNoise(u, v, 8, 16, 4.7)
      const g1 = sampleTileableValueNoise(u, v, 7, 14, 9.1)
      const g2 = sampleTileableValueNoise(u, v, 14, 28, 13.5)
      const b1 = sampleTileableValueNoise(u, v, 3, 5, 21.7)

      const idx = (y * size + x) * 4
      data[idx] = Math.round(Math.max(0, Math.min(1, r1 * 0.65 + r2 * 0.35)) * 255)
      data[idx + 1] = Math.round(Math.max(0, Math.min(1, g1 * 0.6 + g2 * 0.4)) * 255)
      data[idx + 2] = Math.round(b1 * 255)
      data[idx + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

/** Creates a 32x32 soft-edged pointed leaf/petal silhouette DataTexture for ambient wind gusts. */
export function createLeafSilhouetteTexture(): THREE.DataTexture {
  const size = 32
  const data = new Uint8Array(size * size * 4)
  for (let py = 0; py < size; py += 1) {
    const v = (py + 0.5) / size
    for (let px = 0; px < size; px += 1) {
      const u = (px + 0.5) / size
      const camber = Math.sin(u * Math.PI) * 0.08
      const dy = Math.abs(v - 0.5 - camber)
      const halfWidth = u < 0.06 || u > 0.96 ? 0 : Math.pow(Math.sin(u * Math.PI), 0.72) * (1 - u * 0.25) * 0.38
      const normDist = halfWidth > 1e-4 ? dy / halfWidth : 2.0
      const alpha = Math.max(0, Math.min(1, 1 - (normDist - 0.62) / 0.38))
      const midrib = Math.exp(-dy * 26) * 0.14
      const val = Math.round(Math.min(1, 0.84 + (1 - normDist) * 0.14 - midrib) * 255)
      const idx = (py * size + px) * 4
      data[idx] = val
      data[idx + 1] = val
      data[idx + 2] = Math.max(180, val - 12)
      data[idx + 3] = Math.round(alpha * 255)
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

/** Builds a preallocated BufferGeometry holding disconnected ambient wind filament strips. */
export function buildMergedWindRibbonGeometry(
  strandCount: number,
  segmentsPerStrand: number,
): THREE.BufferGeometry {
  const vertsPerStrand = (segmentsPerStrand + 1) * 2
  const totalVerts = strandCount * vertsPerStrand
  const positions = new Float32Array(totalVerts * 3)
  const uvs = new Float32Array(totalVerts * 2)
  const lifeAttr = new Float32Array(totalVerts)
  const seedAttr = new Float32Array(totalVerts)
  const indices: number[] = []

  for (let s = 0; s < strandCount; s += 1) {
    const baseVert = s * vertsPerStrand
    const strandSeed = ((s * PHI) % 1) + 0.13
    for (let i = 0; i <= segmentsPerStrand; i += 1) {
      const u = i / segmentsPerStrand
      const v0 = baseVert + i * 2
      const v1 = v0 + 1
      uvs[v0 * 2] = u; uvs[v0 * 2 + 1] = 0
      uvs[v1 * 2] = u; uvs[v1 * 2 + 1] = 1
      seedAttr[v0] = strandSeed; seedAttr[v1] = strandSeed
      if (i < segmentsPerStrand) indices.push(v0, v1, v0 + 2, v1, v1 + 2, v0 + 2)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setAttribute('aLife', new THREE.BufferAttribute(lifeAttr, 1))
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seedAttr, 1))
  geo.setIndex(indices)
  return geo
}

/** Builds a dynamic camera-facing golden filament BufferGeometry for Kim Tuyen Dan Lo. */
export function buildGoldenThreadGeometry(segments = GOLDEN_THREAD_SEGMENTS): THREE.BufferGeometry {
  const vertCount = (segments + 1) * 2
  const positions = new Float32Array(vertCount * 3)
  const uvs = new Float32Array(vertCount * 2)
  const distAttrData = new Float32Array(vertCount)
  const lifeAttrData = new Float32Array(vertCount)
  const indices: number[] = []

  for (let i = 0; i <= segments; i += 1) {
    const u = i / segments
    const v0 = i * 2
    const v1 = v0 + 1
    uvs[v0 * 2] = u; uvs[v0 * 2 + 1] = 0
    uvs[v1 * 2] = u; uvs[v1 * 2 + 1] = 1
    if (i < segments) indices.push(v0, v1, v0 + 2, v1, v1 + 2, v0 + 2)
  }

  const posAttr = new THREE.BufferAttribute(positions, 3)
  posAttr.setUsage(THREE.DynamicDrawUsage)
  const distAttr = new THREE.BufferAttribute(distAttrData, 1)
  distAttr.setUsage(THREE.DynamicDrawUsage)
  const lifeAttr = new THREE.BufferAttribute(lifeAttrData, 1)
  lifeAttr.setUsage(THREE.DynamicDrawUsage)

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', posAttr)
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setAttribute('aDistM', distAttr)
  geo.setAttribute('aLife', lifeAttr)
  geo.setIndex(indices)
  return geo
}

/** Creates a silky multi-filament air mist shader for ambient episodic wind gusts. */
export function createNaturalWindWispMaterial(
  noiseTex: THREE.DataTexture,
  biomeColorHex: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.NormalBlending,
    toneMapped: true,
    uniforms: {
      uNoiseTex: { value: noiseTex },
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uNightFactor: { value: 0 },
      uBaseTint: { value: new THREE.Color(0xf6f8f4) },
      uBiomeTint: { value: new THREE.Color(biomeColorHex) },
    },
    vertexShader:
      'attribute float aLife; attribute float aSeed; uniform float uTime; ' +
      'varying vec2 vUv; varying float vLife; varying float vSeed; ' +
      'void main() { ' +
      'vUv = uv; vLife = aLife; vSeed = aSeed; vec3 pos = position; ' +
      'float tipPin = sin(uv.x * 3.14159265); ' +
      'pos.y += sin(uv.x * 7.5 - uTime * 3.8 + aSeed * 6.28318) * 0.055 * tipPin; ' +
      'gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0); }',
    fragmentShader:
      'uniform sampler2D uNoiseTex; uniform float uTime; uniform float uPulse; ' +
      'uniform float uNightFactor; uniform vec3 uBaseTint; uniform vec3 uBiomeTint; ' +
      'varying vec2 vUv; varying float vLife; varying float vSeed; ' +
      'void main() { ' +
      'if (vLife <= 0.005) discard; ' +
      'float scroll = uTime * (0.48 + uPulse * 0.36); ' +
      'float warp = (texture2D(uNoiseTex, vec2(vUv.x * 0.9 - scroll * 0.38, vSeed)).r - 0.5) * 0.24; ' +
      'float vy = clamp(vUv.y + warp, 0.0, 1.0); ' +
      'float edgeDist = abs(vy - 0.5) * 2.0; ' +
      'float coreWisp = exp(-edgeDist * edgeDist * 6.8) * 0.72; ' +
      'float outerMist = exp(-edgeDist * edgeDist * 2.2) * 0.24; ' +
      'float subA = exp(-pow((vy - (0.28 + 0.10 * sin(vUv.x * 5.2 + vSeed * 6.28))) * 6.2, 2.0)) * 0.28; ' +
      'float subB = exp(-pow((vy - (0.72 - 0.10 * cos(vUv.x * 4.5 + vSeed * 4.1))) * 6.2, 2.0)) * 0.24; ' +
      'float widthProfile = clamp(coreWisp + outerMist + subA + subB, 0.0, 1.0); ' +
      'float n1 = texture2D(uNoiseTex, vec2(vUv.x * 1.35 - scroll, vy * 0.65 + vSeed)).r; ' +
      'float n2 = texture2D(uNoiseTex, vec2(vUv.x * 2.8 - scroll * 1.35, vy * 1.15 - vSeed * 1.7)).g; ' +
      'float noiseBreak = smoothstep(0.16, 0.88, n1 * 0.62 + n2 * 0.38); ' +
      'float lenMask = smoothstep(0.0, 0.30, vUv.x) * (1.0 - smoothstep(0.46, 1.0, vUv.x)); ' +
      'float finalAlpha = widthProfile * lenMask * (0.46 + 0.54 * noiseBreak) * mix(0.24, 0.33, uPulse) * vLife; ' +
      'if (finalAlpha < 0.006) discard; ' +
      'vec3 airCol = mix(uBaseTint, vec3(0.84, 0.91, 0.97), uNightFactor * 0.58); ' +
      'vec3 col = mix(mix(airCol, uBiomeTint, 0.16), vec3(0.99, 0.995, 0.98), coreWisp * 0.55); ' +
      'gl_FragColor = vec4(clamp(col * (0.94 + 0.06 * uPulse), 0.0, 0.98), finalAlpha); }',
  })
}

/** Creates the hairline pure-gold HDR filament shader with 24fps electric spark for Kim Tuyen Dan Lo. */
export function createGoldenThreadMaterial(noiseTex: THREE.DataTexture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uNoiseTex: { value: noiseTex },
      uTime: { value: 0 },
      uTotalLengthM: { value: 10 },
      uSparkDistM: { value: -10 },
      uNightFactor: { value: 0 },
    },
    vertexShader:
      'attribute float aLife; attribute float aDistM; ' +
      'varying vec2 vUv; varying float vLife; varying float vDistM; ' +
      'void main() { vUv = uv; vLife = aLife; vDistM = aDistM; ' +
      'gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader:
      'uniform sampler2D uNoiseTex; uniform float uTime; uniform float uTotalLengthM; ' +
      'uniform float uSparkDistM; uniform float uNightFactor; ' +
      'varying vec2 vUv; varying float vLife; varying float vDistM; ' +
      'void main() { ' +
      'if (vLife <= 0.004) discard; ' +
      'float remDistM = max(0.0, uTotalLengthM - vDistM); ' +
      'float endFade = smoothstep(0.0, 0.18, vDistM) * smoothstep(0.0, 0.22, remDistM); ' +
      'float outAlpha = endFade * vLife; ' +
      'if (outAlpha < 0.004) discard; ' +
      'float ahead = vDistM - uSparkDistM; ' +
      'float sparkHead = exp(-max(0.0, ahead) * 8.5); ' +
      'float sparkWake = exp(-max(0.0, -ahead) * 0.85); ' +
      'float sparkActive = step(-5.0, uSparkDistM) * smoothstep(uTotalLengthM + 2.5, uTotalLengthM + 1.4, uSparkDistM); ' +
      'float sparkEnv = sparkHead * sparkWake * sparkActive; ' +
      'float qStep = floor(uTime * 24.0); ' +
      'float arcA = texture2D(uNoiseTex, vec2(vDistM * 0.42 + qStep * 0.17, qStep * 0.31)).r; ' +
      'float arcB = texture2D(uNoiseTex, vec2(vDistM * 1.15 - qStep * 0.29, qStep * 0.53)).g; ' +
      'float arcJag = ((arcA * 0.6 + arcB * 0.4) - 0.5) * 0.44 * sparkEnv; ' +
      'float crackle = texture2D(uNoiseTex, vec2(vDistM * 0.78 - qStep * 0.37, qStep * 0.19)).g; ' +
      'float spark = clamp(sparkEnv * (0.75 + 0.55 * crackle), 0.0, 1.05); ' +
      'float vy = clamp(vUv.y + arcJag, 0.0, 1.0); ' +
      'float edge = abs(vy - 0.5) * 2.0; ' +
      'float fw = clamp(fwidth(vUv.y) * 2.0, 0.02, 0.75); ' +
      'float coreGauss = exp(-edge * edge * 18.0); ' +
      'float aaCore = 1.0 - smoothstep(0.05, max(0.24, fw * 1.35), edge); ' +
      'float core = clamp(coreGauss * 0.55 + aaCore * 0.45, 0.0, 1.0); ' +
      'float halo = exp(-edge * edge * 4.5) * 0.16 * smoothstep(1.0, 0.82, edge); ' +
      'if (core + halo < 0.004) discard; ' +
      'float n1 = texture2D(uNoiseTex, vec2(vDistM * 0.18 - uTime * 0.14, vUv.y * 0.5)).r; ' +
      'float n2 = texture2D(uNoiseTex, vec2(vDistM * 0.52 - uTime * 0.24, vUv.y * 0.8 + 0.37)).g; ' +
      'float silkBreak = 0.68 + 0.32 * smoothstep(0.15, 0.88, n1 * 0.62 + n2 * 0.38); ' +
      'vec3 bronzeGold = vec3(0.62, 0.38, 0.07); ' +
      'vec3 spunGold = vec3(0.96, 0.74, 0.22); ' +
      'vec3 electricCore = vec3(1.0, 0.95, 0.76); ' +
      'vec3 col = mix(bronzeGold, spunGold, smoothstep(0.05, 0.65, core + halo * 2.0)); ' +
      'col = mix(col, electricCore, clamp(core * 0.35 + spark * core * 0.95, 0.0, 1.0)); ' +
      'float nightGain = mix(1.0, 1.08, uNightFactor); ' +
      'vec3 hdrCol = col * (0.20 * silkBreak * (core + halo) + spark * core * 2.15) * nightGain; ' +
      'gl_FragColor = vec4(hdrCol, outAlpha); }',
  })
}
