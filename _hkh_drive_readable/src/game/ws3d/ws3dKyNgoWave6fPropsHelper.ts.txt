// Bespoke Song-Ming HD-2D 3D diegetic encounter props for Wave 6F Ky Ngo #8 (Bac Minh Than Cong):
// - tieu_dao_stele (#8A Bia Da Tieu Dao Du): dark jade-ink Daoist stele with vertical calligraphy + swirling pale mist.
// - cracked_qi_stone (#8B Cao Thu Tau Hoa Nhap Ma): fractured indigo-jade spirit stone emitting flickering yin-qi sparks.
// - bac_minh_pedestal (#8C Thach That Bac Minh): carved jade hexagram resonance seal atop central chamber plinth.

import * as THREE from 'three'
import type { DiegeticMoteCluster, SharedPropMaterials } from './ws3dDiegeticWorldProps'
import { addPropMesh, attachTintedMotes } from './ws3dKyNgoPropsHelper'

function createTieuDaoCalligraphyTexture(): THREE.DataTexture {
  const size = 64
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4
      const margin = 6
      const inFrame = x >= margin && x <= size - 1 - margin && y >= margin && y <= size - 1 - margin
      const onBorder =
        inFrame &&
        (Math.abs(x - margin) <= 1 ||
          Math.abs(x - (size - 1 - margin)) <= 1 ||
          Math.abs(y - margin) <= 1 ||
          Math.abs(y - (size - 1 - margin)) <= 1)
      // Three vertical calligraphic columns with delicate pale jade-silver brushstrokes.
      const colDist = Math.min(Math.abs(x - 19), Math.abs(x - 32), Math.abs(x - 45))
      const glyphBand = y >= 13 && y <= 51 && ((y + Math.floor(x / 12) * 3) % 7) <= 4
      const stroke = inFrame && colDist <= 1 && glyphBand && ((x * 7 + y * 11) % 5 !== 0)
      const grain = ((x * 3 + y * 9) % 7) - 3
      if (onBorder) {
        data[idx] = 110
        data[idx + 1] = 178
        data[idx + 2] = 186
      } else if (stroke) {
        data[idx] = 196
        data[idx + 1] = 236
        data[idx + 2] = 242
      } else {
        data[idx] = Math.max(0, Math.min(255, 26 + grain * 2))
        data[idx + 1] = Math.max(0, Math.min(255, 44 + grain * 2))
        data[idx + 2] = Math.max(0, Math.min(255, 48 + grain * 2))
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

function createMistWispTexture(): THREE.DataTexture {
  const size = 24
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x - size * 0.5) / (size * 0.48)
      const ny = (y - size * 0.5) / (size * 0.48)
      const r = Math.hypot(nx, ny)
      const alpha = r >= 1 ? 0 : Math.pow(1 - r, 1.8) * 0.85
      const idx = (y * size + x) * 4
      data[idx] = 236
      data[idx + 1] = 248
      data[idx + 2] = 255
      data[idx + 3] = Math.round(Math.max(0, Math.min(255, alpha * 255)))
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

function buildTieuDaoSteleProp(
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = 'WS3D_KyNgoProp_tieu_dao_stele'

  const inkJadeMat = new THREE.MeshStandardMaterial({
    color: 0x22383c,
    roughness: 0.72,
    metalness: 0.14,
  })
  const calligraphyTex = createTieuDaoCalligraphyTexture()
  const plaqueMat = new THREE.MeshStandardMaterial({
    map: calligraphyTex,
    roughness: 0.52,
    metalness: 0.16,
    emissive: new THREE.Color(0x3a8896),
    emissiveIntensity: 0.34,
  })
  const mistTex = createMistWispTexture()
  disposables.push(inkJadeMat, calligraphyTex, plaqueMat, mistTex)

  // Octagonal Daoist lotus plinth + tall dark jade-ink stele + curved eaves + soft pale mist wisps.
  addPropMesh(group, new THREE.CylinderGeometry(0.72, 0.84, 0.2, 8), mats.stoneDark, disposables, [0, 0.1, 0])
  addPropMesh(group, new THREE.CylinderGeometry(0.58, 0.66, 0.16, 8), inkJadeMat, disposables, [0, 0.28, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.76, 1.46, 0.3), inkJadeMat, disposables, [0, 1.08, -0.04])
  addPropMesh(group, new THREE.BoxGeometry(0.62, 1.18, 0.06), plaqueMat, disposables, [0, 1.1, 0.12])
  addPropMesh(group, new THREE.BoxGeometry(1.02, 0.14, 0.5), mats.roofSlate, disposables, [0, 1.86, -0.04])
  addPropMesh(group, new THREE.BoxGeometry(0.64, 0.1, 0.34), mats.roofSlate, disposables, [0, 1.97, -0.04])
  addPropMesh(group, new THREE.SphereGeometry(0.09, 8, 6), mats.bronzeMuted, disposables, [0, 2.08, -0.04])

  const motes = attachTintedMotes(
    group,
    mats,
    disposables,
    [0xdcf4f8, 0xa8dce6, 0xf2fafc, 0x8cc8d6],
    12,
    0.72,
    0.52,
    1.85,
    seed,
    2.0,
    mistTex,
    0.54,
  )
  return { group, motes }
}

function buildCrackedQiStoneProp(
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = 'WS3D_KyNgoProp_cracked_qi_stone'

  const indigoStoneMat = new THREE.MeshStandardMaterial({
    color: 0x2a2f4d,
    roughness: 0.62,
    metalness: 0.22,
  })
  const riftCoreMat = new THREE.MeshStandardMaterial({
    color: 0x9fa8ff,
    roughness: 0.2,
    metalness: 0.12,
    emissive: new THREE.Color(0x5248e6),
    emissiveIntensity: 1.05,
  })
  disposables.push(indigoStoneMat, riftCoreMat)

  // Weathered rocky seat + fractured indigo-jade qi monolith split down the middle revealing yin sparks.
  addPropMesh(group, new THREE.CylinderGeometry(0.62, 0.74, 0.18, 7), mats.stoneDark, disposables, [0, 0.09, 0])
  addPropMesh(group, new THREE.DodecahedronGeometry(0.36, 0), indigoStoneMat, disposables, [-0.22, 0.56, 0.02], [0.16, 0.3, 0.24])
  addPropMesh(group, new THREE.DodecahedronGeometry(0.34, 0), indigoStoneMat, disposables, [0.24, 0.52, -0.02], [-0.14, -0.22, -0.26])
  addPropMesh(group, new THREE.OctahedronGeometry(0.22, 0), riftCoreMat, disposables, [0, 0.56, 0.02], [0.2, 0.6, 0.1], false)
  // Scattered cracked indigo-jade splinters around the base.
  addPropMesh(group, new THREE.TetrahedronGeometry(0.14, 0), indigoStoneMat, disposables, [0.44, 0.12, 0.28], [0.4, 0.8, 0.2])
  addPropMesh(group, new THREE.TetrahedronGeometry(0.12, 0), indigoStoneMat, disposables, [-0.46, 0.1, 0.22], [-0.3, 1.1, 0.4])
  addPropMesh(group, new THREE.TetrahedronGeometry(0.11, 0), riftCoreMat, disposables, [0.16, 0.1, 0.44], [0.2, 0.4, -0.3], false)

  const motes = attachTintedMotes(
    group,
    mats,
    disposables,
    [0x818cf8, 0xe0e7ff, 0x6366f1, 0xf472b6],
    12,
    0.58,
    0.44,
    1.42,
    seed,
    1.65,
  )
  return { group, motes }
}

function buildBacMinhPedestalProp(
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = 'WS3D_KyNgoProp_bac_minh_pedestal'

  const obsidianMat = new THREE.MeshStandardMaterial({
    color: 0x1c2233,
    roughness: 0.46,
    metalness: 0.32,
  })
  const hexSealMat = new THREE.MeshStandardMaterial({
    color: 0xe0e7ff,
    roughness: 0.24,
    metalness: 0.18,
    emissive: new THREE.Color(0x6366f1),
    emissiveIntensity: 0.88,
  })
  disposables.push(obsidianMat, hexSealMat)

  // Low subtle resonant jade seal disk sitting cleanly beside/over the central pedestal.
  addPropMesh(group, new THREE.CylinderGeometry(0.42, 0.5, 0.14, 8), obsidianMat, disposables, [0, 0.07, 0])
  addPropMesh(group, new THREE.CylinderGeometry(0.32, 0.34, 0.05, 8), hexSealMat, disposables, [0, 0.18, 0], [0, 0.39, 0], false)
  addPropMesh(group, new THREE.TorusGeometry(0.36, 0.024, 6, 24), hexSealMat, disposables, [0, 0.22, 0], [Math.PI * 0.5, 0, 0], false)

  const motes = attachTintedMotes(
    group,
    mats,
    disposables,
    [0xe0e7ff, 0x818cf8, 0xc7d2fe, 0x93c5fd],
    10,
    0.52,
    0.35,
    1.65,
    seed,
    1.8,
  )
  return { group, motes }
}

export function buildKyNgoWave6fProp(
  kind: 'tieu_dao_stele' | 'cracked_qi_stone' | 'bac_minh_pedestal',
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  if (kind === 'tieu_dao_stele') return buildTieuDaoSteleProp(mats, disposables, seed)
  if (kind === 'cracked_qi_stone') return buildCrackedQiStoneProp(mats, disposables, seed)
  return buildBacMinhPedestalProp(mats, disposables, seed)
}
