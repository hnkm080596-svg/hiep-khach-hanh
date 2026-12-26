// Song-Ming HD-2D diegetic world props and subtle antique golden-ink motes
// replacing legacy 7-color neon rings, diamond icons, and spinning HDR crystals.

import * as THREE from 'three'
import type { SharedResourceNodeDef } from '@/core/contracts/professionEconomy'
import type { WorldRelayStationDef, WorldZoneDef } from '@/core/world/WorldMapContract'
import type { ScheduledEncounterMarkerKind } from '@/core/world/WorldScheduleSystem'
import { getFishingDocksForZone } from '@/data/world/fishingDockCatalog'
import { getIncenseShrinesForZone, type WorldIncenseShrineDef } from '@/data/world/incenseShrineCatalog'
import { createDiegeticPropTexturePack } from './ws3dDiegeticPropTextures'
import { buildDiegeticFishingDockProp, stepSpiritShoalRipples, type SpiritShoalRippleHandle } from './ws3dFishingDockPropsHelper'
import { buildKyNgoMidChainProp } from './ws3dKyNgoMidPropsHelper'
import { buildKyNgoSpecialProp } from './ws3dKyNgoPropsHelper'
import { buildKyNgoWave6dProp } from './ws3dKyNgoWave6dPropsHelper'
import { buildKyNgoWave6eProp } from './ws3dKyNgoWave6ePropsHelper'
import { buildKyNgoWave6fProp } from './ws3dKyNgoWave6fPropsHelper'
import { buildKyNgoWave6gProp } from './ws3dKyNgoWave6gPropsHelper'
import { freezeWs3dStaticSubtree } from './ws3dMaterialPolicy'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'

type WorldZonePortalDef = WorldZoneDef['portals'][number]

const NOOP_RAYCAST = (): void => {
  // Diegetic prop visuals defer pointer raycasting to their companion hit volume.
}

const DIEGETIC_PORTAL_PROP_IDS: ReadonlySet<string> = new Set([
  'portal_foot_thieu_lam_to_road_so_cap',
  'portal_foot_thieu_lam_to_thieu_lam',
  'portal_foot_vo_dang_to_road_so_cap',
  'portal_foot_vo_dang_to_vo_dang',
  'portal_road_hiem_dia_to_lac_duong',
  'portal_road_hiem_dia_to_dao_hoa',
  'portal_road_hiem_dia_to_hac_thuy',
  'portal_hac_thuy_to_road_hiem_dia',
  'portal_hac_thuy_to_ngu_doc',
])

const MOUNTAIN_GATE_PORTAL_IDS: ReadonlySet<string> = new Set([
  'portal_foot_thieu_lam_to_thieu_lam',
  'portal_foot_vo_dang_to_vo_dang',
])

const DIEGETIC_RELAY_PROP_IDS: ReadonlySet<string> = new Set([
  'relay_town_hac_thuy',
  'relay_road_hiem_dia_tay_nam',
])

type DiegeticResourcePropKind =
  | 'herb_bush'
  | 'ore_vein'
  | 'timber_stump'
  | 'hearth_brazier'
  | 'cargo_crates'

interface DiegeticMoteItem {
  readonly mesh: THREE.Mesh; readonly baseX: number; readonly baseY: number; readonly baseZ: number
  readonly phase: number; readonly radius: number; readonly riseSpan: number; readonly speed: number
  readonly baseScale?: number
}

export interface DiegeticMoteCluster {
  readonly items: readonly DiegeticMoteItem[]
}

export interface SharedPropMaterials {
  readonly stoneDark: THREE.MeshStandardMaterial; readonly stoneLight: THREE.MeshStandardMaterial
  readonly stelePlaque: THREE.MeshStandardMaterial; readonly roofSlate: THREE.MeshStandardMaterial
  readonly woodDark: THREE.MeshStandardMaterial; readonly woodPlank: THREE.MeshStandardMaterial
  readonly heartwood: THREE.MeshStandardMaterial; readonly ironDark: THREE.MeshStandardMaterial
  readonly bronzeMuted: THREE.MeshStandardMaterial; readonly oreRock: THREE.MeshStandardMaterial
  readonly herbDeep: THREE.MeshStandardMaterial; readonly herbMid: THREE.MeshStandardMaterial
  readonly herbBlossom: THREE.MeshStandardMaterial; readonly burlap: THREE.MeshStandardMaterial
  readonly silkCrimson: THREE.MeshStandardMaterial; readonly lanternPaper: THREE.MeshStandardMaterial
  readonly emberWarm: THREE.MeshStandardMaterial; readonly moteMat: THREE.MeshBasicMaterial
  readonly moteGeo: THREE.PlaneGeometry
}

export function createSharedDiegeticMaterials(disposables: { dispose: () => void }[]): SharedPropMaterials {
  const tex = createDiegeticPropTexturePack(disposables)
  const std = (
    opts: {
      readonly map?: THREE.DataTexture
      readonly color?: number
      readonly roughness: number
      readonly metalness?: number
      readonly emissive?: number
      readonly emissiveIntensity?: number
    },
  ): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({
      color: opts.color ?? 0xffffff,
      map: opts.map ?? null,
      roughness: opts.roughness,
      metalness: opts.metalness ?? 0.05,
      ...(opts.emissive !== undefined
        ? { emissive: new THREE.Color(opts.emissive), emissiveIntensity: opts.emissiveIntensity ?? 0.3 }
        : {}),
    })
    disposables.push(mat)
    return mat
  }
  const moteMat = new THREE.MeshBasicMaterial({
    map: tex.moteTex, color: 0xd4b878, transparent: true, opacity: 0.48, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: true,
  })
  const moteGeo = new THREE.PlaneGeometry(0.085, 0.085)
  disposables.push(moteMat, moteGeo)
  return {
    stoneDark: std({ map: tex.stoneDark, roughness: 0.9, metalness: 0.06 }),
    stoneLight: std({ map: tex.stoneLight, roughness: 0.86, metalness: 0.05 }),
    stelePlaque: std({ map: tex.stelePlaque, roughness: 0.64, metalness: 0.36 }),
    roofSlate: std({ map: tex.roofSlate, roughness: 0.78, metalness: 0.14 }),
    woodDark: std({ map: tex.woodDark, roughness: 0.86, metalness: 0.04 }),
    woodPlank: std({ map: tex.woodPlank, roughness: 0.82, metalness: 0.04 }),
    heartwood: std({ map: tex.heartwood, roughness: 0.8, metalness: 0.02 }),
    ironDark: std({ color: 0x3a3b40, roughness: 0.6, metalness: 0.52 }),
    bronzeMuted: std({ color: 0xaa8b54, roughness: 0.52, metalness: 0.48 }),
    oreRock: std({ map: tex.oreVein, roughness: 0.76, metalness: 0.28 }),
    herbDeep: std({ map: tex.herbDeep, roughness: 0.88, metalness: 0.02 }),
    herbMid: std({ map: tex.herbMid, roughness: 0.84, metalness: 0.02 }),
    herbBlossom: std({ color: 0xd8c182, roughness: 0.72, metalness: 0.02 }),
    burlap: std({ map: tex.burlap, roughness: 0.92, metalness: 0.02 }),
    silkCrimson: std({ map: tex.silkCrimson, roughness: 0.82, metalness: 0.04 }),
    lanternPaper: std({ map: tex.lanternPaper, roughness: 0.72, metalness: 0.02, emissive: 0xb88642, emissiveIntensity: 0.34 }),
    emberWarm: std({ map: tex.emberWarm, roughness: 0.8, metalness: 0.04, emissive: 0xb85c24, emissiveIntensity: 0.4 }),
    moteMat,
    moteGeo,
  }
}

function addPart(
  parent: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, disposables: { dispose: () => void }[],
  pos: readonly [number, number, number], rot: readonly [number, number, number] = [0, 0, 0], castShadow = true,
): THREE.Mesh {
  disposables.push(geo)
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(pos[0], pos[1], pos[2]); mesh.rotation.set(rot[0], rot[1], rot[2])
  mesh.castShadow = castShadow; mesh.receiveShadow = true; mesh.raycast = NOOP_RAYCAST
  parent.add(mesh)
  return mesh
}

function attachGoldenInkMotes(
  parent: THREE.Group, mats: SharedPropMaterials, count: number,
  baseY: number, spreadR: number, riseSpan: number, seed: number,
): DiegeticMoteCluster {
  const items: DiegeticMoteItem[] = []
  for (let i = 0; i < count; i += 1) {
    const angle = seed * 1.7 + (i / Math.max(1, count)) * Math.PI * 2
    const r = spreadR * (0.45 + ((i * 37) % 10) * 0.055)
    const mesh = new THREE.Mesh(mats.moteGeo, mats.moteMat)
    const bx = Math.cos(angle) * r; const bz = Math.sin(angle) * r
    mesh.position.set(bx, baseY + (i / Math.max(1, count)) * riseSpan, bz)
    mesh.castShadow = false; mesh.receiveShadow = false; mesh.raycast = NOOP_RAYCAST
    mesh.userData.ws3dHideInReflection = true
    mesh.userData.ws3dDynamicMatrix = true
    parent.add(mesh)
    items.push({ mesh, baseX: bx, baseY, baseZ: bz, phase: seed + i * 1.37, radius: 0.08 + (i % 3) * 0.04, riseSpan, speed: 0.34 + (i % 3) * 0.08 })
  }
  return { items }
}

export function stepDiegeticMotes(clusters: readonly DiegeticMoteCluster[], elapsedSec: number): void {
  for (const cluster of clusters) {
    for (const item of cluster.items) {
      const cycle = ((elapsedSec * item.speed + item.phase * 0.19) % 1 + 1) % 1
      const sway = elapsedSec * 1.15 + item.phase
      item.mesh.position.set(item.baseX + Math.cos(sway) * item.radius, item.baseY + cycle * item.riseSpan, item.baseZ + Math.sin(sway * 0.85) * item.radius)
      const scaleMul = item.baseScale ?? 1
      item.mesh.scale.setScalar((0.72 + Math.sin(cycle * Math.PI) * 0.45) * scaleMul)
      item.mesh.rotation.y = elapsedSec * 0.45 + item.phase
    }
  }
}

function resolveResourcePropKind(node: SharedResourceNodeDef): DiegeticResourcePropKind {
  if (node.nameKey.includes('rare_lotus') || node.nameKey.includes('jade_spring') || node.element === 'water') return 'herb_bush'
  if (node.element === 'metal') return 'ore_vein'
  if (node.element === 'wood') return 'timber_stump'
  if (node.element === 'fire') return 'hearth_brazier'
  return 'cargo_crates'
}

function buildOreCluster(group: THREE.Group, mats: SharedPropMaterials, disposables: { dispose: () => void }[], scale = 1): void {
  addPart(group, new THREE.CylinderGeometry(0.62 * scale, 0.72 * scale, 0.12 * scale, 7), mats.stoneDark, disposables, [0, 0.06 * scale, 0])
  addPart(group, new THREE.DodecahedronGeometry(0.46 * scale, 0), mats.oreRock, disposables, [0, 0.34 * scale, 0], [0.25, 0.5, 0.15])
  addPart(group, new THREE.DodecahedronGeometry(0.32 * scale, 0), mats.stoneLight, disposables, [-0.34 * scale, 0.24 * scale, 0.2 * scale], [0.5, 1.2, -0.2])
  addPart(group, new THREE.DodecahedronGeometry(0.28 * scale, 0), mats.oreRock, disposables, [0.34 * scale, 0.22 * scale, -0.16 * scale], [-0.3, 0.8, 0.3])
  addPart(group, new THREE.BoxGeometry(0.16 * scale, 0.28 * scale, 0.12 * scale), mats.bronzeMuted, disposables, [-0.1 * scale, 0.48 * scale, 0.26 * scale], [0.3, 0.4, -0.25])
  addPart(group, new THREE.BoxGeometry(0.14 * scale, 0.22 * scale, 0.12 * scale), mats.bronzeMuted, disposables, [0.22 * scale, 0.38 * scale, 0.14 * scale], [-0.2, -0.5, 0.35])
}

function buildCarvedStoneStele(
  group: THREE.Group, mats: SharedPropMaterials, disposables: { dispose: () => void }[], bodyH: number, widthM = 0.54,
): void {
  addPart(group, new THREE.BoxGeometry(widthM + 0.36, 0.2, 0.66), mats.stoneDark, disposables, [0, 0.1, 0])
  addPart(group, new THREE.BoxGeometry(widthM + 0.16, 0.16, 0.48), mats.stoneLight, disposables, [0, 0.28, 0])
  addPart(group, new THREE.BoxGeometry(widthM, bodyH, 0.28), mats.stoneLight, disposables, [0, 0.36 + bodyH * 0.5, 0])
  addPart(group, new THREE.BoxGeometry(widthM * 0.62, bodyH * 0.68, 0.04), mats.stelePlaque, disposables, [0, 0.38 + bodyH * 0.5, 0.15])
  const eaveY = 0.36 + bodyH
  addPart(group, new THREE.BoxGeometry(widthM + 0.32, 0.1, 0.56), mats.woodDark, disposables, [0, eaveY + 0.05, 0])
  addPart(group, new THREE.BoxGeometry(widthM + 0.46, 0.14, 0.68), mats.roofSlate, disposables, [0, eaveY + 0.16, 0])
  addPart(group, new THREE.BoxGeometry(widthM + 0.18, 0.12, 0.38), mats.roofSlate, disposables, [0, eaveY + 0.28, 0])
  addPart(group, new THREE.BoxGeometry(widthM * 0.85, 0.07, 0.12), mats.bronzeMuted, disposables, [0, eaveY + 0.36, 0])
}

function buildDiegeticResourceProp(
  node: SharedResourceNodeDef, mats: SharedPropMaterials, disposables: { dispose: () => void }[],
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster | null } {
  const group = new THREE.Group()
  const kind = resolveResourcePropKind(node)
  group.name = `WS3D_DiegeticResource_${kind}_${node.nodeId}`
  if (kind === 'herb_bush') {
    addPart(group, new THREE.CylinderGeometry(0.58, 0.66, 0.14, 7), mats.stoneDark, disposables, [0, 0.07, 0])
    addPart(group, new THREE.DodecahedronGeometry(0.36, 0), mats.herbDeep, disposables, [0, 0.34, 0], [0.2, 0.4, 0.1])
    addPart(group, new THREE.DodecahedronGeometry(0.28, 0), mats.herbMid, disposables, [-0.28, 0.28, 0.14], [0.1, 1.1, -0.1])
    addPart(group, new THREE.DodecahedronGeometry(0.26, 0), mats.herbMid, disposables, [0.26, 0.3, -0.1], [-0.15, 0.6, 0.2])
    addPart(group, new THREE.SphereGeometry(0.08, 6, 5), mats.herbBlossom, disposables, [-0.12, 0.58, 0.16])
    addPart(group, new THREE.SphereGeometry(0.07, 6, 5), mats.herbBlossom, disposables, [0.16, 0.54, -0.06])
    addPart(group, new THREE.CylinderGeometry(0.2, 0.15, 0.22, 7), mats.burlap, disposables, [0.56, 0.11, 0.26])
  } else if (kind === 'ore_vein') {
    buildOreCluster(group, mats, disposables, 1)
  } else if (kind === 'timber_stump') {
    addPart(group, new THREE.CylinderGeometry(0.34, 0.44, 0.44, 7), mats.woodDark, disposables, [-0.14, 0.22, 0])
    addPart(group, new THREE.CylinderGeometry(0.31, 0.31, 0.04, 7), mats.heartwood, disposables, [-0.14, 0.45, 0])
    addPart(group, new THREE.BoxGeometry(0.16, 0.1, 0.24), mats.woodDark, disposables, [-0.46, 0.06, 0.16], [0, 0.5, 0])
    addPart(group, new THREE.CylinderGeometry(0.12, 0.12, 0.8, 7), mats.woodPlank, disposables, [0.38, 0.12, 0.12], [0, 0.4, Math.PI * 0.5])
    addPart(group, new THREE.CylinderGeometry(0.11, 0.11, 0.78, 7), mats.woodDark, disposables, [0.42, 0.12, -0.1], [0, 0.35, Math.PI * 0.5])
    addPart(group, new THREE.CylinderGeometry(0.1, 0.1, 0.76, 7), mats.woodPlank, disposables, [0.4, 0.28, 0.02], [0, 0.38, Math.PI * 0.5])
    addPart(group, new THREE.BoxGeometry(0.18, 0.08, 0.16), mats.ironDark, disposables, [-0.08, 0.54, 0.04], [0, 0.2, -0.35])
    addPart(group, new THREE.CylinderGeometry(0.025, 0.03, 0.46, 6), mats.woodPlank, disposables, [0.06, 0.66, 0.04], [0, 0.2, -0.58])
  } else if (kind === 'hearth_brazier') {
    addPart(group, new THREE.CylinderGeometry(0.56, 0.64, 0.22, 8), mats.stoneDark, disposables, [0, 0.11, 0])
    addPart(group, new THREE.CylinderGeometry(0.38, 0.42, 0.08, 8), mats.emberWarm, disposables, [0, 0.23, 0], [0, 0, 0], false)
    addPart(group, new THREE.CylinderGeometry(0.34, 0.26, 0.38, 8), mats.ironDark, disposables, [0, 0.44, 0])
    addPart(group, new THREE.BoxGeometry(0.12, 0.44, 0.12), mats.woodDark, disposables, [-0.52, 0.22, 0.18], [0, 0.3, 0.25])
    addPart(group, new THREE.BoxGeometry(0.12, 0.42, 0.12), mats.woodDark, disposables, [0.5, 0.21, -0.15], [0, -0.2, -0.2])
  } else {
    addPart(group, new THREE.BoxGeometry(0.66, 0.52, 0.54), mats.woodPlank, disposables, [-0.14, 0.26, 0], [0, 0.18, 0])
    addPart(group, new THREE.BoxGeometry(0.7, 0.08, 0.58), mats.ironDark, disposables, [-0.14, 0.46, 0], [0, 0.18, 0])
    addPart(group, new THREE.CylinderGeometry(0.22, 0.24, 0.46, 8), mats.woodDark, disposables, [0.42, 0.23, 0.16])
    addPart(group, new THREE.DodecahedronGeometry(0.24, 0), mats.burlap, disposables, [0.22, 0.2, -0.34])
  }
  const motes = node.availability === 'contested'
    ? attachGoldenInkMotes(group, mats, 3, 0.55, 0.45, 0.65, node.position.x * 0.01)
    : null
  return { group, motes }
}

function directionYaw(dir: WorldZonePortalDef['arrowDirection']): number {
  if (dir === 'north') return 0
  if (dir === 'east') return -Math.PI * 0.5
  if (dir === 'south') return Math.PI
  if (dir === 'west') return Math.PI * 0.5
  return 0.25
}

function buildDiegeticPortalProp(
  portal: WorldZonePortalDef, mats: SharedPropMaterials, disposables: { dispose: () => void }[],
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  const isGatePillar = MOUNTAIN_GATE_PORTAL_IDS.has(portal.id)
  group.name = `WS3D_DiegeticPortal_${isGatePillar ? 'pillar' : 'signpost'}_${portal.id}`
  group.rotation.y = directionYaw(portal.arrowDirection)
  if (isGatePillar) {
    buildCarvedStoneStele(group, mats, disposables, 1.44, 0.54)
    addPart(group, new THREE.BoxGeometry(0.24, 0.5, 0.24), mats.stoneDark, disposables, [0.76, 0.25, 0.12])
    addPart(group, new THREE.BoxGeometry(0.2, 0.24, 0.2), mats.lanternPaper, disposables, [0.76, 0.62, 0.12], [0, 0, 0], false)
    addPart(group, new THREE.BoxGeometry(0.32, 0.08, 0.32), mats.roofSlate, disposables, [0.76, 0.78, 0.12])
  } else {
    addPart(group, new THREE.CylinderGeometry(0.28, 0.36, 0.24, 7), mats.stoneDark, disposables, [0, 0.12, 0])
    addPart(group, new THREE.BoxGeometry(0.16, 2.05, 0.16), mats.woodDark, disposables, [0, 1.12, 0])
    addPart(group, new THREE.BoxGeometry(1.08, 0.26, 0.08), mats.woodPlank, disposables, [0.22, 1.72, 0], [0, 0.14, 0])
    addPart(group, new THREE.BoxGeometry(0.86, 0.22, 0.08), mats.woodPlank, disposables, [-0.18, 1.38, 0.04], [0, -0.22, 0])
    addPart(group, new THREE.BoxGeometry(0.56, 0.1, 0.44), mats.roofSlate, disposables, [0, 2.18, 0])
    addPart(group, new THREE.BoxGeometry(0.34, 0.08, 0.26), mats.roofSlate, disposables, [0, 2.27, 0])
    addPart(group, new THREE.BoxGeometry(0.2, 0.28, 0.2), mats.lanternPaper, disposables, [0.58, 1.46, 0.08], [0, 0, 0], false)
    addPart(group, new THREE.BoxGeometry(0.24, 0.05, 0.24), mats.woodDark, disposables, [0.58, 1.62, 0.08])
  }
  return { group, motes: attachGoldenInkMotes(group, mats, 4, 0.65, 0.58, 1.35, portal.x * 0.013) }
}

function buildDiegeticRelayProp(
  relay: WorldRelayStationDef, mats: SharedPropMaterials, disposables: { dispose: () => void }[],
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = `WS3D_DiegeticRelay_${relay.id}`
  buildCarvedStoneStele(group, mats, disposables, 1.24, 0.54)
  addPart(group, new THREE.BoxGeometry(0.12, 1.54, 0.12), mats.woodDark, disposables, [0.76, 0.77, 0.12])
  addPart(group, new THREE.BoxGeometry(0.5, 0.08, 0.08), mats.woodDark, disposables, [0.95, 1.44, 0.12])
  addPart(group, new THREE.BoxGeometry(0.2, 0.28, 0.2), mats.lanternPaper, disposables, [1.1, 1.24, 0.12], [0, 0, 0], false)
  addPart(group, new THREE.BoxGeometry(0.24, 0.05, 0.24), mats.woodDark, disposables, [1.1, 1.4, 0.12])
  return { group, motes: attachGoldenInkMotes(group, mats, 4, 0.6, 0.55, 1.15, relay.position.x * 0.017) }
}

export function buildDiegeticEncounterProp(
  kind: ScheduledEncounterMarkerKind, tier: 'common' | 'legendary',
  mats: SharedPropMaterials, disposables: { dispose: () => void }[], seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  if (kind === 'poison_gourd' || kind === 'tangmen_three_boxes') {
    return buildKyNgoSpecialProp(kind, mats, disposables, seed)
  }
  if (
    kind === 'night_guqin_table' ||
    kind === 'prisoner_shackles_mat' ||
    kind === 'ambush_campfire'
  ) {
    return buildKyNgoMidChainProp(kind, mats, disposables, seed)
  }
  if (
    kind === 'blueprint_crate' ||
    kind === 'tangmen_forge_bench' ||
    kind === 'waterfront_go_board' ||
    kind === 'moonlit_flute_lantern'
  ) {
    return buildKyNgoWave6dProp(kind, mats, disposables, seed)
  }
  if (
    kind === 'lac_thu_stele' ||
    kind === 'crane_jade_seal' ||
    kind === 'jade_statue_cushion'
  ) {
    return buildKyNgoWave6eProp(kind, mats, disposables, seed)
  }
  if (
    kind === 'tieu_dao_stele' ||
    kind === 'cracked_qi_stone' ||
    kind === 'bac_minh_pedestal'
  ) {
    return buildKyNgoWave6fProp(kind, mats, disposables, seed)
  }
  if (
    kind === 'beggar_iron_token' ||
    kind === 'laba_porridge_bowl' ||
    kind === 'thai_huyen_wall_anchor'
  ) {
    return buildKyNgoWave6gProp(kind, mats, disposables, seed)
  }
  const group = new THREE.Group()
  const isLeg = tier === 'legendary'
  if (kind === 'scroll_stele') {
    buildCarvedStoneStele(group, mats, disposables, isLeg ? 1.4 : 1.18, 0.5)
    addPart(group, new THREE.CylinderGeometry(0.035, 0.035, 1.56, 6), mats.woodDark, disposables, [0.48, 0.78, 0.06])
    addPart(group, new THREE.BoxGeometry(0.26, 0.66, 0.03), mats.silkCrimson, disposables, [0.6, 1.14, 0.06])
  } else if (kind === 'lantern_npc') {
    addPart(group, new THREE.CylinderGeometry(0.26, 0.34, 0.22, 7), mats.stoneDark, disposables, [0, 0.11, 0])
    addPart(group, new THREE.BoxGeometry(0.14, 2.08, 0.14), mats.woodDark, disposables, [0, 1.15, 0])
    addPart(group, new THREE.BoxGeometry(0.64, 0.08, 0.08), mats.ironDark, disposables, [0.28, 2.08, 0])
    addPart(group, new THREE.BoxGeometry(0.26, 0.38, 0.26), mats.lanternPaper, disposables, [0.54, 1.8, 0], [0, 0, 0], false)
    addPart(group, new THREE.BoxGeometry(0.32, 0.06, 0.32), mats.woodDark, disposables, [0.54, 2.02, 0])
    addPart(group, new THREE.BoxGeometry(0.28, 0.06, 0.28), mats.woodDark, disposables, [0.54, 1.58, 0])
    addPart(group, new THREE.BoxGeometry(0.06, 0.24, 0.06), mats.silkCrimson, disposables, [0.54, 1.43, 0])
  } else if (kind === 'herb_cache') {
    addPart(group, new THREE.BoxGeometry(0.76, 0.44, 0.48), mats.woodDark, disposables, [-0.08, 0.22, 0], [0, 0.12, 0])
    addPart(group, new THREE.BoxGeometry(0.78, 0.14, 0.5), mats.woodPlank, disposables, [-0.08, 0.5, -0.05], [-0.22, 0.12, 0])
    addPart(group, new THREE.BoxGeometry(0.8, 0.07, 0.52), mats.ironDark, disposables, [-0.08, 0.34, 0], [0, 0.12, 0])
    addPart(group, new THREE.BoxGeometry(0.12, 0.14, 0.06), mats.bronzeMuted, disposables, [-0.05, 0.38, 0.26], [0, 0.12, 0])
    addPart(group, new THREE.CylinderGeometry(0.24, 0.18, 0.26, 7), mats.burlap, disposables, [0.52, 0.13, 0.16])
    addPart(group, new THREE.DodecahedronGeometry(0.18, 0), mats.herbMid, disposables, [0.52, 0.32, 0.16])
  } else {
    buildOreCluster(group, mats, disposables, 1.08)
  }
  return { group, motes: attachGoldenInkMotes(group, mats, isLeg ? 6 : 4, 0.55, 0.52, 1.15, seed) }
}

function buildDiegeticIncenseShrineProp(
  shrine: WorldIncenseShrineDef, mats: SharedPropMaterials, disposables: { dispose: () => void }[],
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = `WS3D_DiegeticIncenseShrine_${shrine.shrineId}`
  addPart(group, new THREE.CylinderGeometry(0.68, 0.78, 0.22, 8), mats.stoneDark, disposables, [0, 0.11, 0])
  addPart(group, new THREE.CylinderGeometry(0.48, 0.56, 0.36, 8), mats.stoneLight, disposables, [0, 0.4, 0])
  addPart(group, new THREE.CylinderGeometry(0.32, 0.24, 0.34, 12), mats.bronzeMuted, disposables, [0, 0.75, 0])
  addPart(group, new THREE.CylinderGeometry(0.36, 0.32, 0.08, 12), mats.bronzeMuted, disposables, [0, 0.94, 0])
  for (const offset of [-0.07, 0, 0.07] as const) {
    addPart(group, new THREE.CylinderGeometry(0.012, 0.012, 0.32, 5), mats.woodDark, disposables, [offset, 1.12, offset * 0.4])
    addPart(group, new THREE.SphereGeometry(0.022, 6, 6), mats.emberWarm, disposables, [offset, 1.28, offset * 0.4], [0, 0, 0], false)
  }
  const seed = [...shrine.shrineId].reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
  return { group, motes: attachGoldenInkMotes(group, mats, 5, 1.18, 0.24, 0.95, seed) }
}

export function populateZoneDiegeticWorldProps(input: {
  readonly zoneGroup: THREE.Group
  readonly zoneDef: WorldZoneDef
  readonly resourceNodes: readonly SharedResourceNodeDef[]
  readonly getGroundHeight: (wx: number, wz: number) => number
  readonly disposables: { dispose: () => void }[]
  readonly coordMapper: Ws3dCoordMapper
}): ReadonlyMap<string, THREE.Group> {
  const hoverGroups = new Map<string, THREE.Group>()
  const zoneResources = input.resourceNodes.filter((n) => n.zoneId === input.zoneDef.id)
  const zonePortals = input.zoneDef.portals.filter((p) => DIEGETIC_PORTAL_PROP_IDS.has(p.id))
  const zoneRelays = input.zoneDef.relayStations.filter((r) => DIEGETIC_RELAY_PROP_IDS.has(r.id))
  const zoneShrines = getIncenseShrinesForZone(input.zoneDef.id)
  const zoneFishingDocks = getFishingDocksForZone(input.zoneDef.id)
  const hasDuTienDaoCenser = input.zoneDef.id === 'tieu_vien_gia_vien'
  if (
    zoneResources.length === 0
    && zonePortals.length === 0
    && zoneRelays.length === 0
    && zoneShrines.length === 0
    && zoneFishingDocks.length === 0
    && !hasDuTienDaoCenser
  ) return hoverGroups

  const mats = createSharedDiegeticMaterials(input.disposables)
  const clusters: DiegeticMoteCluster[] = []
  const shoalRipples: SpiritShoalRippleHandle[] = []
  const propsRoot = new THREE.Group()
  propsRoot.name = 'WS3D_DiegeticWorldProps'

  for (const node of zoneResources) {
    const pos = input.coordMapper.coreToWorldXZ(node.position.x, node.position.y)
    const built = buildDiegeticResourceProp(node, mats, input.disposables)
    built.group.position.set(pos.wx, input.getGroundHeight(pos.wx, pos.wz), pos.wz)
    propsRoot.add(built.group)
    hoverGroups.set(`resourceNode:${node.nodeId}`, built.group)
    if (built.motes) clusters.push(built.motes)
  }
  for (const portal of zonePortals) {
    const pos = input.coordMapper.coreToWorldXZ(portal.x, portal.y)
    const built = buildDiegeticPortalProp(portal, mats, input.disposables)
    built.group.position.set(pos.wx, input.getGroundHeight(pos.wx, pos.wz), pos.wz)
    propsRoot.add(built.group)
    hoverGroups.set(`portal:${portal.id}`, built.group)
    clusters.push(built.motes)
  }
  for (const relay of zoneRelays) {
    const pos = input.coordMapper.coreToWorldXZ(relay.position.x, relay.position.y)
    const built = buildDiegeticRelayProp(relay, mats, input.disposables)
    built.group.position.set(pos.wx, input.getGroundHeight(pos.wx, pos.wz), pos.wz)
    propsRoot.add(built.group)
    hoverGroups.set(`relay:${relay.id}`, built.group)
    clusters.push(built.motes)
  }
  for (const shrine of zoneShrines) {
    const pos = input.coordMapper.coreToWorldXZ(shrine.position.x, shrine.position.y)
    const built = buildDiegeticIncenseShrineProp(shrine, mats, input.disposables)
    built.group.position.set(pos.wx, input.getGroundHeight(pos.wx, pos.wz), pos.wz)
    propsRoot.add(built.group)
    hoverGroups.set(`incenseShrine:${shrine.shrineId}`, built.group)
    clusters.push(built.motes)
  }
  for (const dock of zoneFishingDocks) {
    const pos = input.coordMapper.coreToWorldXZ(dock.position.x, dock.position.y)
    const groundY = input.getGroundHeight(pos.wx, pos.wz)
    const built = buildDiegeticFishingDockProp({ dock, groundY, mats, disposables: input.disposables })
    built.group.position.set(pos.wx, groundY, pos.wz)
    propsRoot.add(built.group)
    hoverGroups.set(`fishingDock:${dock.dockId}`, built.group)
    if (built.shoalRipple) shoalRipples.push(built.shoalRipple)
  }
  if (hasDuTienDaoCenser) {
    // Subtle translucent incense smoke wisps over Du Tien Dao Dai Toa Thien NE tripod censer only.
    const incenseMat = mats.moteMat.clone()
    incenseMat.color.setHex(0xdad4c6)
    incenseMat.opacity = 0.34
    incenseMat.transparent = true
    incenseMat.depthWrite = false
    ;(incenseMat as { forceSinglePass?: boolean }).forceSinglePass = true
    input.disposables.push(incenseMat)
    const censerGroup = new THREE.Group()
    censerGroup.name = 'DTD_NoiCongCenserIncense'
    censerGroup.position.set(3.98, 2.48, 15.13)
    const smokeMats: SharedPropMaterials = { ...mats, moteMat: incenseMat }
    const censerMotes = attachGoldenInkMotes(censerGroup, smokeMats, 6, 0.02, 0.055, 0.72, 398)
    propsRoot.add(censerGroup)
    clusters.push(censerMotes)
  }
  input.zoneGroup.add(propsRoot)
  freezeWs3dStaticSubtree(propsRoot)
  if (clusters.length > 0 || shoalRipples.length > 0) {
    input.zoneGroup.userData.stepDiegeticWorldProps = (elapsedSec: number): void => {
      if (clusters.length > 0) stepDiegeticMotes(clusters, elapsedSec)
      if (shoalRipples.length > 0) stepSpiritShoalRipples(shoalRipples, elapsedSec)
    }
  }
  return hoverGroups
}

export function stepZoneDiegeticWorldProps(zoneGroup: THREE.Group, elapsedSec: number): void {
  const fn = zoneGroup.userData.stepDiegeticWorldProps as ((t: number) => void) | undefined
  fn?.(elapsedSec)
}
