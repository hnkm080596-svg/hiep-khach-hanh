// Bespoke Song-Ming HD-2D 3D diegetic encounter props for Wave 6C Ky Ngo encounters:
// - night_guqin_table (#3 That Luat Doan Hon Cam): night-lacquer guqin desk, 7-string guqin,
//   celadon incense burner, and pale blue-gold incense wisps beside the Black-Robed Guqin Master.
// - prisoner_shackles_mat (#4A Lao Tu Nhan): worn woven straw mat, broken rusted iron shackles,
//   scattered chain links, and chipped clay bowl in a quiet town street corner.
// - ambush_campfire (#4B Vong Vay Hac Y Nhan): ringed stone roadside campfire with charred logs,
//   glowing ember coals, and flickering flame shards & rising sparks.

import * as THREE from 'three'
import type { DiegeticMoteCluster, SharedPropMaterials } from './ws3dDiegeticWorldProps'
import { addPropMesh, attachTintedMotes } from './ws3dKyNgoPropsHelper'

function createSoftWispTexture(): THREE.DataTexture {
  const size = 20
  const data = new Uint8Array(size * size * 4)
  const center = (size - 1) * 0.5
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x - center) / center
      const dy = (y - center) / center
      const r = Math.hypot(dx, dy)
      const falloff = Math.max(0, 1 - r)
      const alpha = Math.round(Math.pow(falloff, 1.65) * 235)
      const idx = (y * size + x) * 4
      data[idx] = 255
      data[idx + 1] = 255
      data[idx + 2] = 255
      data[idx + 3] = alpha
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

function buildNightGuqinTableProp(
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = 'WS3D_KyNgoProp_night_guqin_table'

  const nightLacquer = new THREE.MeshStandardMaterial({
    color: 0x1a1622,
    roughness: 0.28,
    metalness: 0.18,
  })
  const guqinBodyMat = new THREE.MeshStandardMaterial({
    color: 0x3b1f1a,
    roughness: 0.32,
    metalness: 0.14,
  })
  const indigoRunner = new THREE.MeshStandardMaterial({
    color: 0x1c3547,
    roughness: 0.78,
    metalness: 0.06,
  })
  const silverStrings = new THREE.MeshStandardMaterial({
    color: 0xd8eef8,
    roughness: 0.22,
    metalness: 0.85,
    emissive: new THREE.Color(0x56a8d6),
    emissiveIntensity: 0.25,
  })
  const celadonCenser = new THREE.MeshStandardMaterial({
    color: 0x5c8b7f,
    roughness: 0.36,
    metalness: 0.32,
  })
  const incenseCoal = new THREE.MeshStandardMaterial({
    color: 0xf4d17c,
    roughness: 0.4,
    metalness: 0.05,
    emissive: new THREE.Color(0xe6b85c),
    emissiveIntensity: 0.65,
  })
  const wispTex = createSoftWispTexture()
  disposables.push(nightLacquer, guqinBodyMat, indigoRunner, silverStrings, celadonCenser, incenseCoal, wispTex)

  // Low Song-Ming night lacquer guqin desk (1.42m x 0.52m x 0.64m).
  const tableY = 0.62
  for (const [lx, lz] of [[-0.6, -0.2], [0.6, -0.2], [-0.6, 0.2], [0.6, 0.2]] as const) {
    addPropMesh(group, new THREE.BoxGeometry(0.08, 0.6, 0.08), nightLacquer, disposables, [lx, 0.3, lz])
  }
  addPropMesh(group, new THREE.BoxGeometry(1.2, 0.05, 0.05), nightLacquer, disposables, [0, 0.14, -0.2])
  addPropMesh(group, new THREE.BoxGeometry(1.2, 0.05, 0.05), nightLacquer, disposables, [0, 0.14, 0.2])
  addPropMesh(group, new THREE.BoxGeometry(1.42, 0.068, 0.52), nightLacquer, disposables, [0, tableY, 0])
  addPropMesh(group, new THREE.BoxGeometry(1.34, 0.055, 0.44), mats.woodDark, disposables, [0, tableY - 0.055, 0])
  // Deep indigo-slate silk table runner.
  addPropMesh(group, new THREE.BoxGeometry(1.22, 0.012, 0.32), indigoRunner, disposables, [0, tableY + 0.04, 0], [0, 0, 0], false)

  // Seven-string Song-Ming Guqin resting cleanly along the desk.
  const qinY = tableY + 0.082
  addPropMesh(group, new THREE.BoxGeometry(1.04, 0.058, 0.19), guqinBodyMat, disposables, [-0.08, qinY, 0.02], [0, 0.04, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.24, 0.052, 0.14), guqinBodyMat, disposables, [0.48, qinY - 0.002, 0.0], [0, 0.04, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.045, 0.068, 0.195), mats.bronzeMuted, disposables, [-0.56, qinY + 0.008, 0.04], [0, 0.04, 0])
  // Glowing silver-moon string bed across the guqin bridge.
  for (let s = -2; s <= 2; s += 1) {
    addPropMesh(
      group,
      new THREE.BoxGeometry(0.96, 0.008, 0.012),
      silverStrings,
      disposables,
      [-0.04, qinY + 0.036, 0.02 + s * 0.032],
      [0, 0.04, 0],
      false,
    )
  }

  // Celadon incense burner on the corner of the table.
  const censerX = 0.54
  const censerZ = -0.14
  addPropMesh(group, new THREE.CylinderGeometry(0.09, 0.11, 0.12, 8), celadonCenser, disposables, [censerX, tableY + 0.095, censerZ])
  addPropMesh(group, new THREE.CylinderGeometry(0.072, 0.072, 0.024, 8), incenseCoal, disposables, [censerX, tableY + 0.155, censerZ], [0, 0, 0], false)

  // Pale blue-gold incense wisps drifting up into the night air.
  const motes = attachTintedMotes(
    group,
    mats,
    disposables,
    [0x7dd3fc, 0xf6d57f, 0x99f6e4, 0xe2e8f0],
    10,
    tableY + 0.22,
    0.52,
    1.55,
    seed,
    2.1,
    wispTex,
    0.72,
  )
  return { group, motes }
}

function buildPrisonerShacklesMatProp(
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = 'WS3D_KyNgoProp_prisoner_shackles_mat'

  const strawMat = new THREE.MeshStandardMaterial({
    color: 0xa68d5b,
    roughness: 0.94,
    metalness: 0.02,
  })
  const strawBorder = new THREE.MeshStandardMaterial({
    color: 0x7c653d,
    roughness: 0.92,
    metalness: 0.02,
  })
  const rustedIron = new THREE.MeshStandardMaterial({
    color: 0x4d3a31,
    roughness: 0.78,
    metalness: 0.58,
  })
  const clayBowl = new THREE.MeshStandardMaterial({
    color: 0x7b6352,
    roughness: 0.88,
    metalness: 0.04,
  })
  disposables.push(strawMat, strawBorder, rustedIron, clayBowl)

  // Worn woven straw mat resting flat on the street stones.
  addPropMesh(group, new THREE.BoxGeometry(1.18, 0.036, 0.78), strawBorder, disposables, [0, 0.018, 0], [0, 0.16, 0])
  addPropMesh(group, new THREE.BoxGeometry(1.06, 0.044, 0.66), strawMat, disposables, [0, 0.024, 0], [0, 0.16, 0])
  // Rolled ragged blanket bolster at one end of the mat.
  addPropMesh(group, new THREE.CylinderGeometry(0.11, 0.12, 0.58, 8), mats.burlap, disposables, [-0.36, 0.12, -0.08], [Math.PI * 0.5, 0, 0.22])

  // Broken rusted iron shackles and snapped chain links beside the mat.
  addPropMesh(group, new THREE.TorusGeometry(0.11, 0.028, 6, 12), rustedIron, disposables, [0.34, 0.055, 0.22], [Math.PI * 0.45, 0.2, 0])
  addPropMesh(group, new THREE.TorusGeometry(0.11, 0.028, 6, 12), rustedIron, disposables, [0.56, 0.055, -0.02], [Math.PI * 0.48, -0.3, 0.1])
  for (let i = 0; i < 4; i += 1) {
    const t = i / 3
    addPropMesh(
      group,
      new THREE.TorusGeometry(0.055, 0.016, 5, 8),
      rustedIron,
      disposables,
      [0.37 + t * 0.18, 0.042, 0.17 - t * 0.16],
      [Math.PI * 0.5, i * 0.6, 0.35 * (i % 2 === 0 ? 1 : -1)],
    )
  }

  // Chipped clay bowl and small cloth pouch near the corner.
  addPropMesh(group, new THREE.CylinderGeometry(0.12, 0.08, 0.1, 8), clayBowl, disposables, [0.1, 0.07, -0.24])

  const motes = attachTintedMotes(
    group,
    mats,
    disposables,
    [0xd6be8a, 0xb8a37a],
    5,
    0.26,
    0.55,
    0.78,
    seed,
    0.95,
  )
  return { group, motes }
}

function buildAmbushCampfireProp(
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = 'WS3D_KyNgoProp_ambush_campfire'

  const charredLog = new THREE.MeshStandardMaterial({
    color: 0x2a1f1a,
    roughness: 0.92,
    metalness: 0.04,
  })
  const emberCore = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.42,
    metalness: 0.05,
    emissive: new THREE.Color(0xea580c),
    emissiveIntensity: 0.85,
  })
  const flameInner = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    toneMapped: true,
  })
  const flameOuter = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    toneMapped: true,
  })
  const wispTex = createSoftWispTexture()
  disposables.push(charredLog, emberCore, flameInner, flameOuter, wispTex)

  // Stone hearth ring (8 weathered stones around ash pit).
  addPropMesh(group, new THREE.CylinderGeometry(0.46, 0.54, 0.08, 10), mats.stoneDark, disposables, [0, 0.04, 0])
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 + 0.2
    addPropMesh(
      group,
      new THREE.DodecahedronGeometry(0.14 + (i % 2) * 0.02, 0),
      i % 2 === 0 ? mats.stoneLight : mats.stoneDark,
      disposables,
      [Math.cos(a) * 0.48, 0.12, Math.sin(a) * 0.48],
      [i * 0.4, a, 0.2],
    )
  }
  // Glowing ember bed & crossed charred logs.
  addPropMesh(group, new THREE.CylinderGeometry(0.32, 0.36, 0.07, 9), emberCore, disposables, [0, 0.09, 0], [0, 0, 0], false)
  addPropMesh(group, new THREE.CylinderGeometry(0.06, 0.07, 0.74, 7), charredLog, disposables, [0, 0.16, 0], [0.22, 0.4, Math.PI * 0.5])
  addPropMesh(group, new THREE.CylinderGeometry(0.06, 0.07, 0.72, 7), charredLog, disposables, [0, 0.19, 0], [-0.24, 1.55, Math.PI * 0.5])
  addPropMesh(group, new THREE.CylinderGeometry(0.055, 0.065, 0.66, 7), mats.woodDark, disposables, [0.05, 0.22, -0.04], [0.15, -0.7, Math.PI * 0.46])

  // Stylized warm campfire flame cones.
  addPropMesh(group, new THREE.ConeGeometry(0.22, 0.54, 6), flameOuter, disposables, [0, 0.38, 0], [0.06, 0.3, -0.05], false)
  addPropMesh(group, new THREE.ConeGeometry(0.14, 0.42, 6), flameInner, disposables, [0.03, 0.35, 0.02], [-0.05, 1.1, 0.04], false)

  // Rising campfire ember sparks & warm smoke wisps.
  const motes = attachTintedMotes(
    group,
    mats,
    disposables,
    [0xfbbf24, 0xf97316, 0xef4444, 0xfde68a],
    10,
    0.42,
    0.42,
    1.52,
    seed,
    1.75,
    wispTex,
    0.78,
  )
  return { group, motes }
}

export function buildKyNgoMidChainProp(
  kind: 'night_guqin_table' | 'prisoner_shackles_mat' | 'ambush_campfire',
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  if (kind === 'night_guqin_table') return buildNightGuqinTableProp(mats, disposables, seed)
  if (kind === 'prisoner_shackles_mat') return buildPrisonerShacklesMatProp(mats, disposables, seed)
  return buildAmbushCampfireProp(mats, disposables, seed)
}
