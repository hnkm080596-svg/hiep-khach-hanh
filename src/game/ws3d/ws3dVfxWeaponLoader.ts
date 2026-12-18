// Decoupled 3D weapon template loader for Floating Sword Halo and Vo Dang Chan Vo VFX (wp2005a_sword.glb only).

import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { resolveWs3dAssetUrl } from './ws3dAssets'
import { parseGlbBuffer } from './ws3dOcclusion'

export const VFX_SPIRIT_SWORD_REL_PATH = 'assets/ws3d/weapons/wp2005a_sword.glb' as const

export type SpiritSwordTemplateListener = (templateObj: THREE.Object3D) => void

function disposeObject3dResources(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.geometry?.dispose()
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const mat of mats) {
      if (!mat) continue
      const std = mat as THREE.MeshStandardMaterial
      std.map?.dispose()
      std.normalMap?.dispose()
      std.roughnessMap?.dispose()
      std.emissiveMap?.dispose()
      mat.dispose()
    }
  })
}

export class Ws3dVfxWeaponLoader {
  private cachedTemplate: THREE.Object3D | null = null
  private inflightPromise: Promise<THREE.Object3D | null> | null = null
  private readonly listeners = new Set<SpiritSwordTemplateListener>()
  private disposed = false

  constructor(
    private readonly resolveUrl: (relPath: string) => string = (relPath) => resolveWs3dAssetUrl(relPath),
    private readonly gltfLoader: GLTFLoader = new GLTFLoader(),
  ) {
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder)
  }

  public getLoadedSpiritSwordTemplate(): THREE.Object3D | null {
    return this.cachedTemplate
  }

  public subscribeSpiritSwordTemplate(listener: SpiritSwordTemplateListener): () => void {
    this.listeners.add(listener)
    if (this.cachedTemplate && !this.disposed) {
      listener(this.cachedTemplate)
    } else if (!this.disposed && !this.inflightPromise) {
      void this.loadSpiritSwordTemplate()
    }
    return () => {
      this.listeners.delete(listener)
    }
  }

  public notifySpiritSwordTemplateLoaded(templateObj: THREE.Object3D): void {
    if (this.disposed) return
    if (this.cachedTemplate && this.cachedTemplate !== templateObj) {
      disposeObject3dResources(this.cachedTemplate)
    }
    this.cachedTemplate = templateObj
    for (const listener of this.listeners) {
      listener(templateObj)
    }
  }

  public loadSpiritSwordTemplate(): Promise<THREE.Object3D | null> {
    if (this.disposed) return Promise.resolve(null)
    if (this.cachedTemplate) return Promise.resolve(this.cachedTemplate)
    if (this.inflightPromise) return this.inflightPromise

    const fetchFn = typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null
    if (!fetchFn) return Promise.resolve(null)

    const url = this.resolveUrl(VFX_SPIRIT_SWORD_REL_PATH)
    const slashIdx = url.lastIndexOf('/')
    const resourcePath = slashIdx >= 0 ? url.slice(0, slashIdx + 1) : ''

    this.inflightPromise = (async (): Promise<THREE.Object3D | null> => {
      try {
        const res = await fetchFn(url)
        if (!res.ok) return null
        const buf = await res.arrayBuffer()
        if (this.disposed || buf.byteLength === 0) return null
        const parsed = await parseGlbBuffer(this.gltfLoader, buf, resourcePath)
        if (!parsed || this.disposed) {
          if (parsed) disposeObject3dResources(parsed)
          return null
        }
        this.notifySpiritSwordTemplateLoaded(parsed)
        return parsed
      } catch {
        return null
      } finally {
        this.inflightPromise = null
      }
    })()

    return this.inflightPromise
  }

  public dispose(): void {
    this.disposed = true
    this.listeners.clear()
    this.inflightPromise = null
    if (this.cachedTemplate) {
      disposeObject3dResources(this.cachedTemplate)
      this.cachedTemplate = null
    }
  }
}
