// Bespoke Song-Ming HD-2D 3D diegetic encounter props for Wave 6E Ky Ngo #7 (Lang Ba Vi Bo):
// - lac_thu_stele (#7A Bia Da Cuu Cung): carved celadon-stone 3x3 Lo Shu stele + cool mountain mist motes.
// - crane_jade_seal (#7B Bong Hac Vach Ngoc): weathered cliff cairn holding glowing pale jade seal + drifting white crane feathers.
// - jade_statue_cushion (#7C Tuong Ngoc Lang Hoan): twin celadon jade incense bowls + glowing sandalwood embers flanking the Bo Doan.

import * as THREE from 'three'
import type { DiegeticMoteCluster, SharedPropMaterials } from './ws3dDiegeticWorldProps'
import { addPropMesh, attachTintedMotes } from './ws3dKyNgoPropsHelper'

function createLacThuGridTexture(): THREE.DataTexture {
  const size = 64
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4
      const margin = 7
      const inBox = x >= margin && x <= size - 1 - margin && y >= margin && y <= size - 1 - margin
      const cellSpan = (size - margin * 2) / 3
      const nearBorder =
        inBox &&
        (Math.abs(x - margin) <= 1 ||
          Math.abs(x - (size - 1 - margin)) <= 1 ||
          Math.abs(y - margin) <= 1 ||
          Math.abs(y - (size - 1 - margin)) <= 1)
      const nearDiv =
        inBox &&
        (Math.abs(x - (margin + cellSpan)) <= 1 ||
          Math.abs(x - (margin + cellSpan * 2)) <= 1 ||
          Math.abs(y - (margin + cellSpan)) <= 1 ||
          Math.abs(y - (margin + cellSpan * 2)) <= 1)
      const grain = ((x * 5 + y * 13) % 9) - 4
      if (nearBorder || nearDiv) {
        data[idx] = 88
        data[idx + 1] = 176
        data[idx + 2] = 152
      } else {
        data[idx] = Math.min(255, Math.max(0, 124 + grain * 2))
        data[idx + 1] = Math.min(255, Math.max(0, 144 + grain * 2))
        data[idx + 2] = Math.min(255, Math.max(0, 134 + grain * 2))
      }
      data[idx + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

function createWhiteFeatherTexture(): THREE.DataTexture {
  const size = 24
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x - size * 0.5) / (size * 0.42)
      const ny = (y - size * 0.5) / (size * 0.46)
      // Elongated curved white crane plume silhouette.
      const curve = nx - 0.18 * Math.sin(ny * 2.4)
      const halfWidth = Math.max(0.05, 0.34 * (1 - ny * ny * 0.85))
      const inside = Math.abs(ny) <= 0.95 && Math.abs(curve) <= halfWidth
      const idx = (y * size + x) * 4
      if (inside) {
        const core = 1 - Math.abs(curve) / halfWidth
        data[idx] = 246
        data[idx + 1] = 250
        data[idx + 2] = 248
        data[idx + 3] = Math.round(Math.min(255, (0.48 + core * 0.52) * 245))
      } else {
        data[idx] = 0
        data[idx + 1] = 0
        data[idx + 2] = 0
        data[idx + 3] = 0
      }
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

function buildLacThuSteleProp(
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = 'WS3D_KyNgoProp_lac_thu_stele'

  const gridTex = createLacThuGridTexture()
  const gridMat = new THREE.MeshStandardMaterial({
    map: gridTex,
    roughness: 0.72,
    metalness: 0.08,
    emissive: new THREE.Color(0x286e5c),
    emissiveIntensity: 0.24,
  })
  const mossStoneMat = new THREE.MeshStandardMaterial({
    color: 0x62746c,
    roughness: 0.88,
    metalness: 0.04,
  })
  disposables.push(gridTex, gridMat, mossStoneMat)

  // Stepped Song-Ming carved celadon stone altar pedestal + 3x3 Lo Shu inscribed slab.
  addPropMesh(group, new THREE.CylinderGeometry(0.68, 0.78, 0.18, 8), mats.stoneDark, disposables, [0, 0.09, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.82, 0.16, 0.72), mossStoneMat, disposables, [0, 0.26, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.66, 0.86, 0.34), mossStoneMat, disposables, [0, 0.76, -0.06])
  addPropMesh(group, new THREE.BoxGeometry(0.56, 0.56, 0.06), gridMat, disposables, [0, 0.82, 0.13])
  addPropMesh(group, new THREE.BoxGeometry(0.84, 0.12, 0.5), mats.roofSlate, disposables, [0, 1.25, -0.06])
  addPropMesh(group, new THREE.BoxGeometry(0.56, 0.08, 0.32), mats.roofSlate, disposables, [0, 1.35, -0.06])

  const motes = attachTintedMotes(
    group,
    mats,
    disposables,
    [0xa8e8d4, 0xd8f5ec, 0xc9b478],
    8,
    0.55,
    0.56,
    1.35,
    seed,
    1.35,
  )
  return { group, motes }
}

function buildCraneJadeSealProp(
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = 'WS3D_KyNgoProp_crane_jade_seal'

  const celadonSealMat = new THREE.MeshStandardMaterial({
    color: 0x7ef2d4,
    roughness: 0.24,
    metalness: 0.16,
    emissive: new THREE.Color(0x2fb896),
    emissiveIntensity: 0.72,
  })
  const craneMarbleMat = new THREE.MeshStandardMaterial({
    color: 0xe6ece8,
    roughness: 0.42,
    metalness: 0.06,
  })
  const featherTex = createWhiteFeatherTexture()
  disposables.push(celadonSealMat, craneMarbleMat, featherTex)

  // Weathered mountain cairn with a glowing pale celadon jade crane-seal resting atop.
  addPropMesh(group, new THREE.CylinderGeometry(0.46, 0.58, 0.24, 7), mats.stoneDark, disposables, [0, 0.12, 0])
  addPropMesh(group, new THREE.CylinderGeometry(0.32, 0.42, 0.36, 7), mats.stoneLight, disposables, [0, 0.42, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.46, 0.08, 0.46), mats.woodDark, disposables, [0, 0.64, 0], [0, 0.32, 0])
  // Glowing celadon jade seal medallion & upright carved white crane finial.
  addPropMesh(group, new THREE.CylinderGeometry(0.18, 0.18, 0.07, 8), celadonSealMat, disposables, [0, 0.715, 0], [0, 0.32, 0], false)
  addPropMesh(group, new THREE.ConeGeometry(0.08, 0.26, 6), craneMarbleMat, disposables, [0, 0.87, 0])
  // Fallen white crane feathers scattered around the stone base.
  addPropMesh(group, new THREE.BoxGeometry(0.24, 0.015, 0.07), craneMarbleMat, disposables, [0.42, 0.02, 0.18], [0, 0.62, 0], false)
  addPropMesh(group, new THREE.BoxGeometry(0.22, 0.015, 0.065), craneMarbleMat, disposables, [-0.36, 0.02, 0.26], [0, -0.44, 0], false)

  // Drifting white crane feathers & soft celadon mist ascending around the cliff seal.
  const motes = attachTintedMotes(
    group,
    mats,
    disposables,
    [0xf8fafc, 0xd8f5ec, 0x7ef2d4, 0xe8f4f0],
    12,
    0.42,
    0.68,
    1.85,
    seed,
    2.2,
    featherTex,
    0.85,
  )
  return { group, motes }
}

function buildJadeStatueCushionProp(
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = 'WS3D_KyNgoProp_jade_statue_cushion'

  const celadonBowlMat = new THREE.MeshStandardMaterial({
    color: 0x5ba892,
    roughness: 0.36,
    metalness: 0.22,
  })
  const incenseEmberMat = new THREE.MeshStandardMaterial({
    color: 0xf4a259,
    roughness: 0.35,
    metalness: 0.05,
    emissive: new THREE.Color(0xd97706),
    emissiveIntensity: 0.82,
  })
  disposables.push(celadonBowlMat, incenseEmberMat)

  // Subtle flanking carved celadon incense brazier cleanly offset East of the Bo Doan cushion.
  for (const [sx, sz] of [[0.62, -0.45], [0.98, 0.16]] as const) {
    addPropMesh(group, new THREE.CylinderGeometry(0.14, 0.18, 0.14, 8), mats.stoneDark, disposables, [sx, 0.07, sz])
    addPropMesh(group, new THREE.CylinderGeometry(0.12, 0.09, 0.16, 8), celadonBowlMat, disposables, [sx, 0.22, sz])
    addPropMesh(group, new THREE.CylinderGeometry(0.014, 0.014, 0.24, 5), mats.woodPlank, disposables, [sx, 0.36, sz], [0.06, 0, -0.05])
    addPropMesh(group, new THREE.SphereGeometry(0.024, 6, 5), incenseEmberMat, disposables, [sx - 0.01, 0.48, sz + 0.01], [0, 0, 0], false)
  }

  const motes = attachTintedMotes(
    group,
    mats,
    disposables,
    [0xa8f0cf, 0xf2e2b4, 0x79d8ba],
    8,
    0.45,
    0.72,
    1.5,
    seed,
    1.45,
  )
  return { group, motes }
}

export function buildKyNgoWave6eProp(
  kind: 'lac_thu_stele' | 'crane_jade_seal' | 'jade_statue_cushion',
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  if (kind === 'lac_thu_stele') return buildLacThuSteleProp(mats, disposables, seed)
  if (kind === 'crane_jade_seal') return buildCraneJadeSealProp(mats, disposables, seed)
  return buildJadeStatueCushionProp(mats, disposables, seed)
}
