// Lazy loader and cache for native Wandering Sword + Co Long 3D VFX GLB meshes and Linear HDR textures.

import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { z } from 'zod'
import type { Ws3dAssetCache } from './ws3dAssets'
import { parseGlbBuffer } from './ws3dOcclusion'

export const WS3D_VFX_MESH_KINDS = [
  'slash_arc_wide',
  'slash_arc_crescent',
  'thrust_cone',
  'shockwave_ring',
  'vortex_pillar',
  'shield_dome',
  'projectile_bolt',
] as const

export type Ws3dVfxMeshKind = (typeof WS3D_VFX_MESH_KINDS)[number]

const SAFE_REL_RE = /^[A-Za-z0-9._/-]+$/
const isSafeRelPath = (v: string): boolean =>
  v.length > 0 && !v.startsWith('/') && !v.includes('..') && SAFE_REL_RE.test(v)

const vfxMeshEntrySchema = z.object({
  id: z.string().min(1),
  file: z.string().refine((v) => isSafeRelPath(v) && v.endsWith('.glb'), 'Invalid VFX mesh .glb path'),
  verts: z.number().int().positive(),
  tris: z.number().int().positive().max(1500),
  boundsMin: z.tuple([z.number(), z.number(), z.number()]).optional(),
  boundsMax: z.tuple([z.number(), z.number(), z.number()]).optional(),
  role: z.string().optional(),
})

const vfxTextureEntrySchema = z.object({
  id: z.string().min(1),
  file: z.string().refine((v) => isSafeRelPath(v) && (v.endsWith('.png') || v.endsWith('.webp')), 'Invalid VFX texture path'),
  category: z.string().min(1),
  element: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  rows: z.number().int().min(1).max(8),
  cols: z.number().int().min(1).max(8),
  frameCount: z.number().int().min(1).max(64),
  blendMode: z.enum(['additive', 'alpha']),
  hdrBoost: z.number().finite().min(0.5).max(5.0),
  role: z.string().optional(),
})

export const ws3dVfxManifestSchema = z.object({
  schemaVersion: z.literal('1.0.0-ws3d-vfx-pack'),
  packId: z.string().min(1),
  sampling: z.literal('LINEAR'),
  totalBytes: z.number().int().positive(),
  meshCount: z.number().int().positive(),
  textureCount: z.number().int().positive(),
  meshes: z.array(vfxMeshEntrySchema).min(7),
  textures: z.array(vfxTextureEntrySchema).min(1),
})

export type Ws3dVfxManifest = z.infer<typeof ws3dVfxManifestSchema>
export type Ws3dVfxTextureEntry = z.infer<typeof vfxTextureEntrySchema>

export interface Ws3dSubUvRect {
  readonly repeatX: number
  readonly repeatY: number
  readonly offsetX: number
  readonly offsetY: number
}

export function computeSubUvOffset(frameIndex: number, rows: number, cols: number): Ws3dSubUvRect {
  const safeRows = Math.max(1, Math.floor(rows))
  const safeCols = Math.max(1, Math.floor(cols))
  const total = safeRows * safeCols
  const idx = ((Math.floor(frameIndex) % total) + total) % total
  const col = idx % safeCols
  const row = Math.floor(idx / safeCols)
  return {
    repeatX: 1 / safeCols,
    repeatY: 1 / safeRows,
    offsetX: col / safeCols,
    offsetY: 1 - (row + 1) / safeRows,
  }
}

function createTransparentPlaceholderTexture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

function createProceduralFallbackGlowTexture(): THREE.DataTexture {
  const size = 32
  const data = new Uint8Array(size * size * 4)
  const center = (size - 1) * 0.5
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = Math.min(1, Math.hypot((x - center) / center, (y - center) / center))
      const a = Math.round(Math.pow(Math.max(0, 1 - r), 2.2) * 255)
      const idx = (y * size + x) * 4
      data[idx] = 255
      data[idx + 1] = 255
      data[idx + 2] = 255
      data[idx + 3] = a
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

function buildFallbackGeometries(): Record<Ws3dVfxMeshKind, THREE.BufferGeometry> {
  const wide = new THREE.RingGeometry(0.45, 1.0, 18, 1, -1.35, 2.7)
  wide.rotateX(-Math.PI / 2)
  const crescent = new THREE.RingGeometry(0.42, 0.96, 16, 1, -1.1, 2.2)
  crescent.rotateX(-Math.PI / 2)
  const thrust = new THREE.ConeGeometry(0.38, 1.0, 12, 1, true)
  thrust.rotateX(Math.PI / 2)
  thrust.translate(0, 0, 0.5)
  const ring = new THREE.RingGeometry(0.62, 1.0, 24)
  ring.rotateX(-Math.PI / 2)
  const pillar = new THREE.CylinderGeometry(0.75, 0.95, 2.0, 14, 1, true)
  pillar.translate(0, 1.0, 0)
  const dome = new THREE.SphereGeometry(1.0, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)
  const bolt = new THREE.ConeGeometry(0.14, 1.0, 8)
  bolt.rotateX(Math.PI / 2)
  return {
    slash_arc_wide: wide,
    slash_arc_crescent: crescent,
    thrust_cone: thrust,
    shockwave_ring: ring,
    vortex_pillar: pillar,
    shield_dome: dome,
    projectile_bolt: bolt,
  }
}

function extractFirstGlbGeometry(root: THREE.Object3D): THREE.BufferGeometry | null {
  root.updateMatrixWorld(true)
  let found: THREE.BufferGeometry | null = null
  root.traverse((node) => {
    if (found || !(node instanceof THREE.Mesh) || !node.geometry) return
    const geo = node.geometry.clone()
    geo.applyMatrix4(node.matrixWorld)
    if (!geo.getAttribute('uv')) {
      const count = geo.getAttribute('position')?.count ?? 0
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
    }
    found = geo
  })
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    node.geometry?.dispose()
    const mats = Array.isArray(node.material) ? node.material : [node.material]
    for (const m of mats) m?.dispose()
  })
  return found
}

const VFX_BASE_DIR = 'assets/ws3d/vfx'

function createFallbackFlyingSwordDaoGeometry(): THREE.BufferGeometry {
  // Sleek 1.20m Daoist straight sword along Z (-0.35m pommel -> -0.10m guard -> +0.85m +Z tip).
  const positions = new Float32Array([
    0, 0.016, -0.35, -0.022, 0, -0.12, 0.022, 0, -0.12, 0, -0.016, -0.35,
    -0.12, 0.014, -0.12, 0.12, 0.014, -0.12, 0.10, -0.014, -0.07, -0.10, -0.014, -0.07,
    0, 0.018, -0.08, -0.046, 0, -0.08, 0.046, 0, -0.08, 0, -0.018, -0.08,
    0, 0.014, 0.68, -0.036, 0, 0.68, 0.036, 0, 0.68, 0, -0.014, 0.68,
    0, 0, 0.85,
  ])
  const uvs = new Float32Array((positions.length / 3) * 2)
  for (let i = 0; i < positions.length / 3; i += 1) {
    uvs[i * 2] = 0.5 + positions[i * 3]! * 3.5
    uvs[i * 2 + 1] = (positions[i * 3 + 2]! + 0.35) / 1.2
  }
  const indices = [
    0, 1, 2, 3, 2, 1, 4, 5, 6, 4, 6, 7,
    8, 9, 13, 8, 13, 12, 8, 12, 14, 8, 14, 10,
    11, 13, 9, 11, 15, 13, 11, 10, 14, 11, 14, 15,
    12, 13, 16, 12, 16, 14, 15, 16, 13, 15, 14, 16,
  ]
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

export class Ws3dVfxAssetBank {
  private readonly assetCache: Ws3dAssetCache | null
  private readonly gltfLoader = new GLTFLoader()
  private readonly fallbackGeos: Record<Ws3dVfxMeshKind, THREE.BufferGeometry> = buildFallbackGeometries()
  private readonly customFallbackGeos = new Map<string, THREE.BufferGeometry>()
  private readonly fallbackTex: THREE.DataTexture = createProceduralFallbackGlowTexture()
  private readonly transparentPlaceholderTex: THREE.DataTexture = createTransparentPlaceholderTexture()
  private readonly loadedGeos = new Map<string, THREE.BufferGeometry>()
  private readonly pendingGeos = new Set<string>()
  private readonly loadedTextures = new Map<string, THREE.Texture>()
  private readonly pendingTextures = new Set<string>()
  private readonly textureMetaById = new Map<string, Ws3dVfxTextureEntry>()
  private manifest: Ws3dVfxManifest | null = null
  private manifestPromise: Promise<Ws3dVfxManifest | null> | null = null
  private disposed = false

  constructor(assetCache?: Ws3dAssetCache | null) {
    this.assetCache = assetCache ?? null
    this.customFallbackGeos.set('buddha_palm_sky', new THREE.BoxGeometry(0.95, 0.22, 1.25))
    this.customFallbackGeos.set('rock_chunk_gold', new THREE.DodecahedronGeometry(0.22, 0))
    this.customFallbackGeos.set('cyclone_funnel_wide', new THREE.CylinderGeometry(1.0, 0.72, 0.71, 20, 1, true))
    this.customFallbackGeos.set('cyclone_ribbon_sweep', new THREE.RingGeometry(0.55, 1.0, 24).rotateX(-Math.PI / 2))
    this.customFallbackGeos.set('cyclone_cone_shell', new THREE.CylinderGeometry(1.0, 0.48, 0.38, 18, 1, true))
    this.customFallbackGeos.set('staff_spin_twist', new THREE.CylinderGeometry(0.55, 1.0, 0.89, 18, 1, true))
    this.customFallbackGeos.set('fluid_shock_disc', new THREE.CircleGeometry(1.0, 24).rotateX(-Math.PI / 2))
    this.customFallbackGeos.set('buddha_phap_tuong_avatar', new THREE.CylinderGeometry(0.42, 0.48, 2.0, 12).translate(0, 1.0, 0))
    this.customFallbackGeos.set('buddha_halo_ring', new THREE.TorusGeometry(0.95, 0.06, 8, 24))
    this.customFallbackGeos.set('saber_wave_crescent', new THREE.RingGeometry(0.55, 1.0, 14, 1, -1.25, 2.5).rotateY(Math.PI * 0.5))
    this.customFallbackGeos.set('saber_flurry_arc', new THREE.RingGeometry(0.45, 0.88, 16, 1, -1.25, 2.5).rotateX(-Math.PI / 2))
    this.customFallbackGeos.set('flying_sword_dao', createFallbackFlyingSwordDaoGeometry())
  }

  public preloadCorePack(): void {
    if (this.disposed || !this.assetCache) return
    void this.ensureManifest().then((manifest) => {
      if (!manifest || this.disposed) return
      for (const m of manifest.meshes) this.requestMeshLoad(m.id)
      const preloadTexIds = [
        'tex_slash_sword_light', 'tex_slash_sweep_arc', 'tex_slash_daoguang_ribbon',
        'tex_hit_flash_burst', 'tex_hit_spark_cross', 'tex_hit_flashes_7x4',
        'tex_util_radial_glow', 'tex_util_ink_splash', 'tex_trail_qi_ribbon',
        'tex_kim_vajra_ring', 'tex_kim_bell_wave', 'tex_kim_shield_hex',
        'tex_kim_swastika', 'tex_kim_decal_seal',
        'tex_tho_crater_line', 'tex_fx_caustics_gold', 'tex_fx_fog_dust_8x8',
        'tex_vd_ink_dissolve_noise', 'tex_vd_cyclone_flow', 'tex_vd_cyclone_smoke',
        'tex_vd_spin_ribbon', 'tex_vd_sand_powder_2x2', 'tex_vd_sand_smoke',
        'tex_vd_hit_flashes_3x3', 'tex_vd_hit_shock_burst', 'tex_vd_airflow_ring', 'tex_vd_fluid_wave_lines',
        'tex_nm_slash_trail_gold', 'tex_nm_fire_blade_aura', 'tex_nm_buddha_script_ring',
        'tex_nm_earth_fissure_gold', 'tex_nm_x_flash_beam', 'tex_nm_ember_sparks',
        'tex_nm_swastika_aura', 'tex_nm_lotus_petal',
        'tex_vd_tai_chi_yinyang', 'tex_vd_taiji_half_yin', 'tex_vd_taiji_half_yang',
        'tex_vd_bagua_8trigram', 'tex_vd_di_hoa_lotus', 'tex_vd_flying_sword_d',
        'tex_vd_luu_van_ribbon', 'tex_vd_pha_chieu_vital',
        'tex_dc_flak_w', 'tex_dc_line_ray_w', 'tex_dc_pale_hook_arc',
        'tex_dc_electric_absorb', 'tex_dc_thunderball_w', 'tex_dc_shield_ring_w', 'tex_kim_thunder_arc',
      ]
      for (const texId of preloadTexIds) this.requestTextureLoad(texId)
    })
  }

  public ensureManifest(): Promise<Ws3dVfxManifest | null> {
    if (this.manifest) return Promise.resolve(this.manifest)
    if (this.manifestPromise) return this.manifestPromise
    if (!this.assetCache || this.disposed) return Promise.resolve(null)

    this.manifestPromise = this.assetCache
      .fetchJson(`${VFX_BASE_DIR}/manifest.json`, (raw) => {
        const parsed = ws3dVfxManifestSchema.safeParse(raw)
        return parsed.success ? parsed.data : null
      })
      .then((data) => {
        if (this.disposed || !data) return null
        this.manifest = data
        for (const t of data.textures) this.textureMetaById.set(t.id, t)
        return data
      })
    return this.manifestPromise
  }

  private requestMeshLoad(meshId: string): void {
    if (this.disposed || !this.assetCache || this.loadedGeos.has(meshId) || this.pendingGeos.has(meshId)) return
    const entry = this.manifest?.meshes.find((m) => m.id === meshId)
    if (!entry) return
    this.pendingGeos.add(meshId)
    void this.assetCache.fetchArrayBuffer(`${VFX_BASE_DIR}/${entry.file}`).then(async (buf) => {
      if (this.disposed || !buf || buf.byteLength <= 12) return
      const parsed = await parseGlbBuffer(this.gltfLoader, buf)
      if (this.disposed || !parsed) return
      const geo = extractFirstGlbGeometry(parsed)
      if (!geo) return
      if (this.disposed) { geo.dispose(); return }
      this.loadedGeos.set(meshId, geo)
    })
  }

  private requestTextureLoad(textureSlot: string): void {
    if (this.disposed || !this.assetCache || this.loadedTextures.has(textureSlot) || this.pendingTextures.has(textureSlot)) return
    const entry = this.textureMetaById.get(textureSlot)
    if (!entry) return
    this.pendingTextures.add(textureSlot)
    const isTiling =
      (entry.rows === 1 && entry.cols === 1 && (
        entry.category === 'slash_trail'
        || textureSlot.includes('caustics')
        || textureSlot.includes('noise')
        || textureSlot === 'tex_vd_cyclone_flow'
        || textureSlot === 'tex_vd_cyclone_smoke'
        || textureSlot === 'tex_vd_spin_ribbon'
        || textureSlot === 'tex_vd_fluid_wave_lines'
        || textureSlot === 'tex_vd_di_hoa_rays'
        || textureSlot === 'tex_nm_fire_blade_aura'
      ))
    void this.assetCache
      .loadTexture(`ws3d_vfx_tex:${textureSlot}`, `${VFX_BASE_DIR}/${entry.file}`, {
        srgb: true,
        repeat: isTiling,
        linearFilter: true,
        fallbackColorHex: 0x000000,
      })
      .then((tex) => {
        if (this.disposed || tex instanceof THREE.DataTexture) return
        tex.magFilter = THREE.LinearFilter
        tex.minFilter = THREE.LinearFilter
        tex.generateMipmaps = false
        tex.wrapS = isTiling ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
        tex.wrapT = isTiling && textureSlot !== 'tex_vd_di_hoa_rays' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
        tex.needsUpdate = true
        this.loadedTextures.set(textureSlot, tex)
      })
  }

  public getMeshGeometry(meshKind: Ws3dVfxMeshKind): THREE.BufferGeometry {
    const loaded = this.loadedGeos.get(meshKind)
    if (loaded) return loaded
    if (this.manifest) this.requestMeshLoad(meshKind)
    else if (this.assetCache) void this.ensureManifest().then(() => this.requestMeshLoad(meshKind))
    return this.fallbackGeos[meshKind]
  }

  public getCustomMeshGeometry(meshId: string): THREE.BufferGeometry {
    const loaded = this.loadedGeos.get(meshId)
    if (loaded) return loaded
    if (this.manifest) this.requestMeshLoad(meshId)
    else if (this.assetCache) void this.ensureManifest().then(() => this.requestMeshLoad(meshId))
    return this.customFallbackGeos.get(meshId) ?? this.fallbackGeos.shockwave_ring
  }

  public getTexture(textureSlot: string): { readonly texture: THREE.Texture; readonly meta: Ws3dVfxTextureEntry | null } {
    const meta = this.textureMetaById.get(textureSlot) ?? null
    const loaded = this.loadedTextures.get(textureSlot)
    if (loaded) return { texture: loaded, meta }
    if (this.manifest) this.requestTextureLoad(textureSlot)
    else if (this.assetCache) void this.ensureManifest().then(() => this.requestTextureLoad(textureSlot))
    // Return 1x1 transparent rgba(0,0,0,0) placeholder while async PNG decodes so cold decals never flash a solid square (TL-VFX-BUG-04).
    return { texture: this.transparentPlaceholderTex, meta }
  }

  public getFallbackTexture(): THREE.Texture {
    return this.fallbackTex
  }

  public getStats(): { readonly meshPackLoaded: boolean; readonly totalNativeMeshes: number; readonly totalNativeTextures: number } {
    return {
      meshPackLoaded: this.manifest !== null && this.loadedGeos.size > 0,
      totalNativeMeshes: this.loadedGeos.size,
      totalNativeTextures: this.loadedTextures.size,
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const geo of this.loadedGeos.values()) geo.dispose()
    this.loadedGeos.clear()
    for (const geo of Object.values(this.fallbackGeos)) geo.dispose()
    for (const geo of this.customFallbackGeos.values()) geo.dispose()
    this.customFallbackGeos.clear()
    this.fallbackTex.dispose()
    this.transparentPlaceholderTex.dispose()
    this.loadedTextures.clear()
    this.pendingGeos.clear()
    this.pendingTextures.clear()
    this.textureMetaById.clear()
    this.assetCache?.disposeByPrefix('ws3d_vfx_tex:')
  }
}
