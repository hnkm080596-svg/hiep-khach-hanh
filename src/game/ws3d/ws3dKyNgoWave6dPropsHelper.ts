// Bespoke Song-Ming HD-2D 3D diegetic encounter props for Wave 6D Ky Ngo encounters:
// - blueprint_crate (#5A Co Quan Lao Tuong): brass-bound Tangmen blueprint chest + rolled parchment scroll.
// - tangmen_forge_bench (#5B Truong Lao Duong Mon): dark-iron anvil/workbench + brass caliper + glowing coals.
// - waterfront_go_board (#6A Thanh Y Quai Khach): carved wooden Go table + 15x15 ink grid + stone bowls.
// - moonlit_flute_lantern (#6B Thanh Y Quai Khach): jade flute rest + glowing sea-jade pier lantern + teal mist.

import * as THREE from 'three'
import type { DiegeticMoteCluster, SharedPropMaterials } from './ws3dDiegeticWorldProps'
import { addPropMesh, attachTintedMotes } from './ws3dKyNgoPropsHelper'

function createGoBoardGridTexture(): THREE.DataTexture {
  const size = 64
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4
      const margin = 4
      const inGrid = x >= margin && x <= size - 1 - margin && y >= margin && y <= size - 1 - margin
      const gx = (x - margin) % 4 === 0
      const gy = (y - margin) % 4 === 0
      const isLine = inGrid && (gx || gy)
      const grain = ((x * 3 + y * 11) % 7) - 3
      if (isLine) {
        data[idx] = 44
        data[idx + 1] = 32
        data[idx + 2] = 22
      } else {
        data[idx] = Math.min(255, Math.max(0, 212 + grain * 2))
        data[idx + 1] = Math.min(255, Math.max(0, 174 + grain * 2))
        data[idx + 2] = Math.min(255, Math.max(0, 114 + grain))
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

function createTealMistTexture(): THREE.DataTexture {
  const size = 20
  const data = new Uint8Array(size * size * 4)
  const center = (size - 1) * 0.5
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x - center) / center
      const dy = (y - center) / center
      const r = Math.hypot(dx, dy)
      const falloff = Math.max(0, 1 - r)
      const alpha = Math.round(Math.pow(falloff, 1.55) * 230)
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

function buildBlueprintCrateProp(
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = 'WS3D_KyNgoProp_blueprint_crate'

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd6ae54,
    roughness: 0.34,
    metalness: 0.74,
  })
  const parchmentMat = new THREE.MeshStandardMaterial({
    color: 0xf0e1bc,
    roughness: 0.86,
    metalness: 0.02,
  })
  const chestWood = new THREE.MeshStandardMaterial({
    color: 0x3b271c,
    roughness: 0.68,
    metalness: 0.08,
  })
  disposables.push(brassMat, parchmentMat, chestWood)

  // Timber skids and brass-bound Tangmen blueprint chest.
  addPropMesh(group, new THREE.BoxGeometry(0.9, 0.06, 0.1), mats.woodDark, disposables, [0, 0.03, -0.2], [0, 0.14, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.9, 0.06, 0.1), mats.woodDark, disposables, [0, 0.03, 0.2], [0, 0.14, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.84, 0.44, 0.52), chestWood, disposables, [0, 0.28, 0], [0, 0.14, 0])
  // Brass reinforcing bands and front lock plate.
  addPropMesh(group, new THREE.BoxGeometry(0.86, 0.055, 0.54), brassMat, disposables, [0, 0.12, 0], [0, 0.14, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.86, 0.055, 0.54), brassMat, disposables, [0, 0.46, 0], [0, 0.14, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.14, 0.15, 0.04), brassMat, disposables, [0.03, 0.38, 0.265], [0, 0.14, 0])
  // Slightly ajar lid catching lantern light.
  addPropMesh(group, new THREE.BoxGeometry(0.86, 0.11, 0.54), mats.woodPlank, disposables, [-0.01, 0.56, -0.02], [-0.12, 0.14, 0])
  // Rolled parchment blueprint scroll tied with crimson cord resting atop the lid.
  addPropMesh(group, new THREE.CylinderGeometry(0.065, 0.065, 0.56, 10), parchmentMat, disposables, [-0.14, 0.66, 0.04], [0, 0.34, Math.PI * 0.5])
  addPropMesh(group, new THREE.CylinderGeometry(0.072, 0.072, 0.045, 10), mats.silkCrimson, disposables, [-0.14, 0.66, 0.04], [0, 0.34, Math.PI * 0.5])
  // Brass tube blueprint cylinder resting beside the chest.
  addPropMesh(group, new THREE.CylinderGeometry(0.052, 0.052, 0.42, 8), brassMat, disposables, [0.48, 0.06, 0.16], [0, -0.42, Math.PI * 0.5])

  const motes = attachTintedMotes(
    group,
    mats,
    disposables,
    [0xf4d582, 0xd8b464, 0xffe8a3],
    7,
    0.62,
    0.52,
    1.12,
    seed,
    1.25,
  )
  return { group, motes }
}

function buildTangmenForgeBenchProp(
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = 'WS3D_KyNgoProp_tangmen_forge_bench'

  const anvilIron = new THREE.MeshStandardMaterial({
    color: 0x2d3238,
    roughness: 0.42,
    metalness: 0.78,
  })
  const brassTool = new THREE.MeshStandardMaterial({
    color: 0xe2bc62,
    roughness: 0.28,
    metalness: 0.82,
  })
  const forgeCoals = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.38,
    metalness: 0.08,
    emissive: new THREE.Color(0xea580c),
    emissiveIntensity: 0.86,
  })
  const wispTex = createTealMistTexture()
  disposables.push(anvilIron, brassTool, forgeCoals, wispTex)

  // Heavy ironwood anvil pedestal + Song-Ming horned dark-iron anvil on the left.
  addPropMesh(group, new THREE.CylinderGeometry(0.28, 0.33, 0.44, 8), mats.woodDark, disposables, [-0.42, 0.22, 0.05])
  addPropMesh(group, new THREE.BoxGeometry(0.32, 0.11, 0.22), anvilIron, disposables, [-0.42, 0.49, 0.05])
  addPropMesh(group, new THREE.BoxGeometry(0.22, 0.14, 0.16), anvilIron, disposables, [-0.42, 0.6, 0.05])
  addPropMesh(group, new THREE.BoxGeometry(0.46, 0.11, 0.22), anvilIron, disposables, [-0.42, 0.71, 0.05])
  addPropMesh(group, new THREE.ConeGeometry(0.085, 0.26, 6), anvilIron, disposables, [-0.14, 0.72, 0.05], [0, 0, -Math.PI * 0.5])

  // Compact Tangmen workbench with glowing coal brazier & brass calipers on the right.
  const benchY = 0.68
  for (const [lx, lz] of [[0.02, -0.22], [0.76, -0.22], [0.02, 0.22], [0.76, 0.22]] as const) {
    addPropMesh(group, new THREE.BoxGeometry(0.08, 0.66, 0.08), mats.woodDark, disposables, [lx, 0.33, lz])
  }
  addPropMesh(group, new THREE.BoxGeometry(0.86, 0.075, 0.56), mats.woodPlank, disposables, [0.39, benchY, 0])
  // Brazier basin with glowing coals.
  addPropMesh(group, new THREE.CylinderGeometry(0.22, 0.18, 0.14, 8), anvilIron, disposables, [0.58, benchY + 0.09, -0.06])
  addPropMesh(group, new THREE.CylinderGeometry(0.18, 0.18, 0.045, 8), forgeCoals, disposables, [0.58, benchY + 0.16, -0.06], [0, 0, 0], false)
  // Gleaming brass caliper arms & smithing hammer on benchtop.
  addPropMesh(group, new THREE.BoxGeometry(0.28, 0.024, 0.036), brassTool, disposables, [0.22, benchY + 0.055, 0.1], [0, 0.35, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.24, 0.024, 0.032), brassTool, disposables, [0.25, benchY + 0.058, 0.04], [0, -0.45, 0])
  addPropMesh(group, new THREE.CylinderGeometry(0.022, 0.022, 0.34, 6), mats.woodDark, disposables, [-0.42, 0.79, 0.05], [0, 0.4, Math.PI * 0.5])
  addPropMesh(group, new THREE.BoxGeometry(0.12, 0.075, 0.075), anvilIron, disposables, [-0.54, 0.8, 0.09], [0, 0.4, 0])

  const motes = attachTintedMotes(
    group,
    mats,
    disposables,
    [0xfbbf24, 0xf97316, 0xfde68a, 0xef4444],
    10,
    benchY + 0.2,
    0.5,
    1.45,
    seed,
    1.55,
    wispTex,
    0.76,
  )
  return { group, motes }
}

function buildWaterfrontGoBoardProp(
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = 'WS3D_KyNgoProp_waterfront_go_board'

  const gridTex = createGoBoardGridTexture()
  const boardTopMat = new THREE.MeshStandardMaterial({
    map: gridTex,
    roughness: 0.46,
    metalness: 0.05,
  })
  const rosewoodMat = new THREE.MeshStandardMaterial({
    color: 0x3a2016,
    roughness: 0.42,
    metalness: 0.12,
  })
  const blackStoneMat = new THREE.MeshStandardMaterial({
    color: 0x16181c,
    roughness: 0.25,
    metalness: 0.22,
  })
  const whiteStoneMat = new THREE.MeshStandardMaterial({
    color: 0xf4efe2,
    roughness: 0.24,
    metalness: 0.08,
  })
  const bowlMat = new THREE.MeshStandardMaterial({
    color: 0x623b20,
    roughness: 0.48,
    metalness: 0.1,
  })
  disposables.push(gridTex, boardTopMat, rosewoodMat, blackStoneMat, whiteStoneMat, bowlMat)

  // Low carved Song-Ming Go table (1.12m x 0.78m x 0.64m).
  const tableY = 0.62
  for (const [lx, lz] of [[-0.46, -0.3], [0.46, -0.3], [-0.46, 0.3], [0.46, 0.3]] as const) {
    addPropMesh(group, new THREE.BoxGeometry(0.08, 0.6, 0.08), rosewoodMat, disposables, [lx, 0.3, lz])
  }
  addPropMesh(group, new THREE.BoxGeometry(0.92, 0.045, 0.05), rosewoodMat, disposables, [0, 0.16, -0.3])
  addPropMesh(group, new THREE.BoxGeometry(0.92, 0.045, 0.05), rosewoodMat, disposables, [0, 0.16, 0.3])
  addPropMesh(group, new THREE.BoxGeometry(1.12, 0.075, 0.78), rosewoodMat, disposables, [0, tableY, 0])
  // Inlaid 15x15 Go board slab centered on the table.
  addPropMesh(group, new THREE.BoxGeometry(0.62, 0.05, 0.62), boardTopMat, disposables, [0, tableY + 0.06, 0])

  // Scattered mid-game Go stones atop the board.
  const stones: readonly (readonly [number, number, boolean])[] = [
    [-0.14, -0.1, true], [-0.06, -0.1, false], [0.02, -0.02, true], [0.1, 0.06, false],
    [-0.1, 0.08, true], [0.06, -0.12, false], [0.14, -0.04, true], [-0.02, 0.12, false],
  ]
  for (const [sx, sz, isBlack] of stones) {
    addPropMesh(
      group,
      new THREE.CylinderGeometry(0.028, 0.028, 0.014, 8),
      isBlack ? blackStoneMat : whiteStoneMat,
      disposables,
      [sx, tableY + 0.092, sz],
      [0, 0, 0],
      false,
    )
  }

  // Twin Go stone bowls flanking the board (left black stones, right white stones).
  addPropMesh(group, new THREE.CylinderGeometry(0.11, 0.085, 0.1, 10), bowlMat, disposables, [-0.43, tableY + 0.085, 0.12])
  addPropMesh(group, new THREE.CylinderGeometry(0.088, 0.088, 0.024, 10), blackStoneMat, disposables, [-0.43, tableY + 0.135, 0.12], [0, 0, 0], false)
  addPropMesh(group, new THREE.CylinderGeometry(0.11, 0.085, 0.1, 10), bowlMat, disposables, [0.43, tableY + 0.085, -0.12])
  addPropMesh(group, new THREE.CylinderGeometry(0.088, 0.088, 0.024, 10), whiteStoneMat, disposables, [0.43, tableY + 0.135, -0.12], [0, 0, 0], false)

  const motes = attachTintedMotes(
    group,
    mats,
    disposables,
    [0x7fd8c4, 0xf2e6c8, 0x99f6e4],
    6,
    tableY + 0.24,
    0.55,
    0.95,
    seed,
    1.15,
  )
  return { group, motes }
}

function buildMoonlitFluteLanternProp(
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = 'WS3D_KyNgoProp_moonlit_flute_lantern'

  const jadeFluteMat = new THREE.MeshStandardMaterial({
    color: 0x3cd4b8,
    roughness: 0.22,
    metalness: 0.18,
    emissive: new THREE.Color(0x168f7a),
    emissiveIntensity: 0.45,
  })
  const seaLanternGlow = new THREE.MeshStandardMaterial({
    color: 0x99f6e4,
    roughness: 0.2,
    metalness: 0.05,
    emissive: new THREE.Color(0x2dd4bf),
    emissiveIntensity: 0.82,
  })
  const lanternFrameMat = new THREE.MeshStandardMaterial({
    color: 0x1e2c33,
    roughness: 0.56,
    metalness: 0.36,
  })
  const wispTex = createTealMistTexture()
  disposables.push(jadeFluteMat, seaLanternGlow, lanternFrameMat, wispTex)

  // Tall Song-Ming sea-jade pier lantern on a carved stone plinth (left side).
  const lx = -0.32
  addPropMesh(group, new THREE.CylinderGeometry(0.24, 0.3, 0.2, 6), mats.stoneDark, disposables, [lx, 0.1, 0])
  addPropMesh(group, new THREE.CylinderGeometry(0.065, 0.075, 1.32, 6), lanternFrameMat, disposables, [lx, 0.84, 0])
  addPropMesh(group, new THREE.CylinderGeometry(0.22, 0.18, 0.08, 6), lanternFrameMat, disposables, [lx, 1.52, 0])
  addPropMesh(group, new THREE.CylinderGeometry(0.16, 0.16, 0.36, 6), seaLanternGlow, disposables, [lx, 1.74, 0], [0, 0, 0], false)
  addPropMesh(group, new THREE.ConeGeometry(0.28, 0.18, 6), mats.roofSlate, disposables, [lx, 2.01, 0])
  addPropMesh(group, new THREE.SphereGeometry(0.045, 6, 6), jadeFluteMat, disposables, [lx, 2.13, 0])

  // Carved lakeside jade flute rest holding a gleaming Ngoc Tieu (right side).
  const fx = 0.34
  const standY = 0.54
  addPropMesh(group, new THREE.BoxGeometry(0.76, 0.06, 0.28), mats.woodDark, disposables, [fx, 0.03, 0.06])
  addPropMesh(group, new THREE.BoxGeometry(0.065, standY, 0.065), mats.woodDark, disposables, [fx - 0.24, standY * 0.5, 0.06])
  addPropMesh(group, new THREE.BoxGeometry(0.065, standY, 0.065), mats.woodDark, disposables, [fx + 0.24, standY * 0.5, 0.06])
  addPropMesh(group, new THREE.BoxGeometry(0.56, 0.05, 0.06), mats.woodPlank, disposables, [fx, 0.24, 0.06])
  // Jade flute resting cleanly across the twin cradles + crimson silk tassel.
  addPropMesh(group, new THREE.CylinderGeometry(0.026, 0.026, 0.78, 8), jadeFluteMat, disposables, [fx, standY + 0.04, 0.06], [0, 0.08, Math.PI * 0.5])
  addPropMesh(group, new THREE.CylinderGeometry(0.018, 0.034, 0.22, 6), mats.silkCrimson, disposables, [fx + 0.34, standY - 0.08, 0.08], [0, 0, 0.14])

  // Glowing sea-jade moonlight mist motes drifting around the pier lantern & flute.
  const motes = attachTintedMotes(
    group,
    mats,
    disposables,
    [0x2dd4bf, 0x99f6e4, 0x38bdf8, 0xe0f2fe],
    12,
    0.45,
    0.62,
    1.75,
    seed,
    2.25,
    wispTex,
    0.74,
  )
  return { group, motes }
}

export function buildKyNgoWave6dProp(
  kind: 'blueprint_crate' | 'tangmen_forge_bench' | 'waterfront_go_board' | 'moonlit_flute_lantern',
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  if (kind === 'blueprint_crate') return buildBlueprintCrateProp(mats, disposables, seed)
  if (kind === 'tangmen_forge_bench') return buildTangmenForgeBenchProp(mats, disposables, seed)
  if (kind === 'waterfront_go_board') return buildWaterfrontGoBoardProp(mats, disposables, seed)
  return buildMoonlitFluteLanternProp(mats, disposables, seed)
}
