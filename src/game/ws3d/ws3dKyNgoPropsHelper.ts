// Bespoke Song-Ming HD-2D 3D diegetic encounter props for Wave 6B Ky Ngo encounters:
// - poison_gourd (#1 Van Doc Chan Kinh): emerald-lacquer poison gourd, steaming bronze venom censer,
//   and rising purple-green poison mist motes beside the poisoned Ngu Doc Elder.
// - tangmen_three_boxes (#2 Man Thien Hoa Vu): dark-wood mechanism table displaying 3 distinct
//   lacquer needle boxes (rosewood-silver, cinnabar-brass, lockless ironwood) with subtle glints.

import * as THREE from 'three'
import type { DiegeticMoteCluster, SharedPropMaterials } from './ws3dDiegeticWorldProps'

const NOOP_RAYCAST = (): void => {
  // Encounter prop visuals defer pointer raycasting to their encounter spot hit cylinder.
}

export function addPropMesh(
  parent: THREE.Group,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  disposables: { dispose: () => void }[],
  pos: readonly [number, number, number],
  rot: readonly [number, number, number] = [0, 0, 0],
  castShadow = true,
): THREE.Mesh {
  disposables.push(geo)
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(pos[0], pos[1], pos[2])
  mesh.rotation.set(rot[0], rot[1], rot[2])
  mesh.castShadow = castShadow
  mesh.receiveShadow = true
  mesh.raycast = NOOP_RAYCAST
  parent.add(mesh)
  return mesh
}

function createVenomMistDecalTexture(): THREE.DataTexture {
  const size = 24
  const data = new Uint8Array(size * size * 4)
  const center = (size - 1) * 0.5
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x - center) / center
      const dy = (y - center) / center
      const r = Math.hypot(dx, dy)
      const angle = Math.atan2(dy, dx)
      const wisp = 0.5 + 0.5 * Math.sin(angle * 3 + r * 5.2)
      const edge = Math.max(0, 1 - r)
      const alpha = Math.round(Math.pow(edge, 1.8) * (0.55 + 0.45 * wisp) * 168)
      const idx = (y * size + x) * 4
      // Blend eerie Ngu Doc emerald-jade with deep violet along the outer swirls.
      const violetMix = Math.max(0, Math.min(1, r * 0.85 + wisp * 0.35 - 0.15))
      data[idx] = Math.round(48 * (1 - violetMix) + 132 * violetMix)
      data[idx + 1] = Math.round(196 * (1 - violetMix) + 76 * violetMix)
      data[idx + 2] = Math.round(118 * (1 - violetMix) + 188 * violetMix)
      data[idx + 3] = alpha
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

function createPoisonMistWispTexture(): THREE.DataTexture {
  const size = 24
  const data = new Uint8Array(size * size * 4)
  const center = (size - 1) * 0.5
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x - center) / center
      const dy = (y - center) / center
      const r = Math.hypot(dx, dy)
      const lobe = 0.82 + 0.18 * Math.sin(Math.atan2(dy, dx) * 3 + r * 3.2)
      const falloff = Math.max(0, 1 - r / lobe)
      const alpha = Math.round(Math.pow(falloff, 1.45) * 235)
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

export function attachTintedMotes(
  parent: THREE.Group,
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  paletteHex: readonly number[],
  count: number,
  baseY: number,
  spreadR: number,
  riseSpan: number,
  seed: number,
  scale = 1,
  mapOverride?: THREE.Texture,
  opacity = 0.68,
): DiegeticMoteCluster {
  const moteMats = paletteHex.map((hex) => {
    const m = new THREE.MeshBasicMaterial({
      map: mapOverride ?? mats.moteMat.map,
      color: hex,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      toneMapped: true,
    })
    disposables.push(m)
    return m
  })
  const items: Array<{
    readonly mesh: THREE.Mesh
    readonly baseX: number
    readonly baseY: number
    readonly baseZ: number
    readonly phase: number
    readonly radius: number
    readonly riseSpan: number
    readonly speed: number
    readonly baseScale: number
  }> = []
  for (let i = 0; i < count; i += 1) {
    const angle = seed * 1.3 + (i / Math.max(1, count)) * Math.PI * 2
    const r = spreadR * (0.28 + ((i * 29) % 10) * 0.072)
    const mesh = new THREE.Mesh(mats.moteGeo, moteMats[i % moteMats.length]!)
    const bx = Math.cos(angle) * r
    const bz = Math.sin(angle) * r
    mesh.position.set(bx, baseY + (i / Math.max(1, count)) * riseSpan, bz)
    mesh.scale.setScalar(scale)
    mesh.castShadow = false
    mesh.receiveShadow = false
    mesh.raycast = NOOP_RAYCAST
    mesh.userData.ws3dHideInReflection = true
    parent.add(mesh)
    items.push({
      mesh,
      baseX: bx,
      baseY,
      baseZ: bz,
      phase: seed + i * 1.19,
      radius: 0.1 + (i % 3) * 0.055,
      riseSpan,
      speed: 0.42 + (i % 3) * 0.11,
      baseScale: scale,
    })
  }
  return { items }
}

function buildPoisonGourdProp(
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = 'WS3D_KyNgoProp_poison_gourd'

  const emeraldLacquer = new THREE.MeshStandardMaterial({
    color: 0x167856,
    roughness: 0.34,
    metalness: 0.18,
    emissive: new THREE.Color(0x0d3b28),
    emissiveIntensity: 0.28,
  })
  const verdigrisBronze = new THREE.MeshStandardMaterial({
    color: 0x627254,
    roughness: 0.48,
    metalness: 0.56,
  })
  const venomBroth = new THREE.MeshStandardMaterial({
    color: 0x3bd87f,
    roughness: 0.26,
    metalness: 0.1,
    emissive: new THREE.Color(0x36c978),
    emissiveIntensity: 0.52,
  })
  const gourdCork = new THREE.MeshStandardMaterial({
    color: 0xb78f56,
    roughness: 0.84,
    metalness: 0.02,
  })
  const mistTex = createVenomMistDecalTexture()
  const wispTex = createPoisonMistWispTexture()
  const mistMat = new THREE.MeshBasicMaterial({
    map: mistTex,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: true,
  })
  disposables.push(emeraldLacquer, verdigrisBronze, venomBroth, gourdCork, mistTex, wispTex, mistMat)

  // Subtle purple-green venom miasma decal around the censer and gourd base.
  const mistGeo = new THREE.PlaneGeometry(1.56, 1.56)
  mistGeo.rotateX(-Math.PI * 0.5)
  const mistMesh = addPropMesh(group, mistGeo, mistMat, disposables, [0, 0.03, 0], [0, 0, 0], false)
  mistMesh.userData.ws3dHideInReflection = true

  // Weathered low stone base under the bronze venom censer.
  addPropMesh(group, new THREE.CylinderGeometry(0.42, 0.48, 0.09, 8), mats.stoneDark, disposables, [0.16, 0.045, 0.02])

  // Steaming bronze tripod venom censer (ding cauldron).
  const censerX = 0.16
  const censerZ = 0.02
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2 + 0.4
    addPropMesh(
      group,
      new THREE.CylinderGeometry(0.04, 0.032, 0.28, 6),
      verdigrisBronze,
      disposables,
      [censerX + Math.cos(a) * 0.17, 0.21, censerZ + Math.sin(a) * 0.17],
      [Math.sin(a) * 0.14, 0, -Math.cos(a) * 0.14],
    )
  }
  addPropMesh(group, new THREE.SphereGeometry(0.24, 10, 8), verdigrisBronze, disposables, [censerX, 0.42, censerZ])
  addPropMesh(group, new THREE.CylinderGeometry(0.26, 0.22, 0.09, 10), mats.bronzeMuted, disposables, [censerX, 0.56, censerZ])
  addPropMesh(group, new THREE.CylinderGeometry(0.2, 0.2, 0.04, 10), venomBroth, disposables, [censerX, 0.6, censerZ], [0, 0, 0], false)
  // Twin vertical bronze ding ear handles.
  addPropMesh(group, new THREE.TorusGeometry(0.075, 0.02, 6, 10), verdigrisBronze, disposables, [censerX - 0.24, 0.61, censerZ], [0, Math.PI * 0.5, 0])
  addPropMesh(group, new THREE.TorusGeometry(0.075, 0.02, 6, 10), verdigrisBronze, disposables, [censerX + 0.24, 0.61, censerZ], [0, Math.PI * 0.5, 0])

  // Emerald-lacquer double-bulb poison gourd resting slightly tilted beside the censer.
  const gourd = new THREE.Group()
  gourd.position.set(-0.32, 0.24, 0.14)
  gourd.rotation.set(0.18, 0.35, -0.26)
  addPropMesh(gourd, new THREE.SphereGeometry(0.21, 10, 8), emeraldLacquer, disposables, [0, 0, 0])
  addPropMesh(gourd, new THREE.TorusGeometry(0.125, 0.028, 6, 12), mats.silkCrimson, disposables, [0, 0.19, 0], [Math.PI * 0.5, 0, 0])
  addPropMesh(gourd, new THREE.SphereGeometry(0.14, 10, 8), emeraldLacquer, disposables, [0, 0.31, 0])
  addPropMesh(gourd, new THREE.CylinderGeometry(0.055, 0.07, 0.11, 8), emeraldLacquer, disposables, [0, 0.45, 0])
  addPropMesh(gourd, new THREE.CylinderGeometry(0.042, 0.036, 0.09, 7), gourdCork, disposables, [0, 0.53, 0])
  group.add(gourd)

  // Rising purple-green poison mist wisps curling above the censer and gourd.
  const motes = attachTintedMotes(
    group,
    mats,
    disposables,
    [0x46e68a, 0xa864e6, 0x2ec474, 0x8d4fd4],
    12,
    0.56,
    0.52,
    1.48,
    seed,
    2.6,
    wispTex,
    0.78,
  )
  return { group, motes }
}

function buildTangmenThreeBoxesProp(
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = 'WS3D_KyNgoProp_tangmen_three_boxes'

  const rosewoodMat = new THREE.MeshStandardMaterial({
    color: 0x2e1d18,
    roughness: 0.46,
    metalness: 0.12,
  })
  const silverInlayMat = new THREE.MeshStandardMaterial({
    color: 0xd4dee6,
    roughness: 0.26,
    metalness: 0.82,
  })
  const cinnabarMat = new THREE.MeshStandardMaterial({
    color: 0xa62a21,
    roughness: 0.34,
    metalness: 0.14,
  })
  const brassClaspMat = new THREE.MeshStandardMaterial({
    color: 0xd8b156,
    roughness: 0.34,
    metalness: 0.68,
  })
  const ironwoodMat = new THREE.MeshStandardMaterial({
    color: 0x3b3833,
    roughness: 0.72,
    metalness: 0.24,
  })
  disposables.push(rosewoodMat, silverInlayMat, cinnabarMat, brassClaspMat, ironwoodMat)

  // Dark-wood Song-Ming mechanism table (1.36m wide x 0.60m deep x 0.72m tall).
  const tableY = 0.7
  const legOffsets: readonly (readonly [number, number])[] = [
    [-0.58, -0.22],
    [0.58, -0.22],
    [-0.58, 0.22],
    [0.58, 0.22],
  ]
  for (const [lx, lz] of legOffsets) {
    addPropMesh(group, new THREE.BoxGeometry(0.085, 0.68, 0.085), mats.woodDark, disposables, [lx, 0.34, lz])
  }
  // Lower stretchers and carved tabletop aprons.
  addPropMesh(group, new THREE.BoxGeometry(1.16, 0.055, 0.055), mats.woodDark, disposables, [0, 0.16, -0.22])
  addPropMesh(group, new THREE.BoxGeometry(1.16, 0.055, 0.055), mats.woodDark, disposables, [0, 0.16, 0.22])
  addPropMesh(group, new THREE.BoxGeometry(0.055, 0.055, 0.44), mats.woodDark, disposables, [-0.58, 0.16, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.055, 0.055, 0.44), mats.woodDark, disposables, [0.58, 0.16, 0])
  addPropMesh(group, new THREE.BoxGeometry(1.36, 0.075, 0.6), mats.woodPlank, disposables, [0, tableY, 0])
  addPropMesh(group, new THREE.BoxGeometry(1.28, 0.06, 0.52), mats.woodDark, disposables, [0, tableY - 0.065, 0])
  // Crimson brocade table runner beneath the 3 boxes.
  addPropMesh(group, new THREE.BoxGeometry(1.18, 0.014, 0.34), mats.silkCrimson, disposables, [0, tableY + 0.044, 0], [0, 0, 0], false)

  const boxBaseY = tableY + 0.135
  // Box 1 (Left): Rosewood with silver filigree inlay and silver clasp.
  addPropMesh(group, new THREE.BoxGeometry(0.28, 0.17, 0.22), rosewoodMat, disposables, [-0.4, boxBaseY, 0.02], [0, 0.08, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.295, 0.03, 0.235), silverInlayMat, disposables, [-0.4, boxBaseY + 0.04, 0.02], [0, 0.08, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.06, 0.065, 0.03), silverInlayMat, disposables, [-0.39, boxBaseY + 0.01, 0.14], [0, 0.08, 0])

  // Box 2 (Center): Glossy cinnabar vermilion lacquer with brass clasp.
  addPropMesh(group, new THREE.BoxGeometry(0.28, 0.18, 0.22), cinnabarMat, disposables, [0, boxBaseY + 0.005, 0], [0, 0, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.294, 0.026, 0.234), brassClaspMat, disposables, [0, boxBaseY + 0.048, 0], [0, 0, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.068, 0.07, 0.03), brassClaspMat, disposables, [0, boxBaseY + 0.015, 0.12], [0, 0, 0])

  // Box 3 (Right): Matte dark ironwood with seamless recessed hairline seam (no clasp).
  addPropMesh(group, new THREE.BoxGeometry(0.28, 0.17, 0.22), ironwoodMat, disposables, [0.4, boxBaseY, 0.02], [0, -0.09, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.288, 0.02, 0.228), mats.ironDark, disposables, [0.4, boxBaseY + 0.036, 0.02], [0, -0.09, 0])
  addPropMesh(group, new THREE.BoxGeometry(0.035, 0.175, 0.228), mats.ironDark, disposables, [0.4, boxBaseY, 0.02], [0, -0.09, 0])

  const motes = attachTintedMotes(
    group,
    mats,
    disposables,
    [0xe4ca82, 0xb8e6d2, 0xd8b468],
    6,
    tableY + 0.28,
    0.58,
    0.92,
    seed,
    1.15,
  )
  return { group, motes }
}

export function buildKyNgoSpecialProp(
  kind: 'poison_gourd' | 'tangmen_three_boxes',
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  if (kind === 'poison_gourd') return buildPoisonGourdProp(mats, disposables, seed)
  return buildTangmenThreeBoxesProp(mats, disposables, seed)
}
