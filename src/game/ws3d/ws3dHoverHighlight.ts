// Subtle antique-gold hover highlight and cursor feedback for 3D interactive world targets.
// Uses temporary cloned MeshStandardMaterials on hover (sharing textures, zero neon rings).

import * as THREE from 'three'

interface SwappedMeshMat {
  readonly mesh: THREE.Mesh
  readonly origMat: THREE.Material
  readonly tempMat: THREE.Material
}

export interface HoverCursorTarget {
  readonly style: { cursor: string }
}

const HOVER_TARGET_ROOTS = new WeakMap<THREE.Object3D, THREE.Object3D>()

export function registerHoverHighlightTarget(hitObj: THREE.Object3D, visualRoot: THREE.Object3D): void {
  HOVER_TARGET_ROOTS.set(hitObj, visualRoot)
}

const HOVER_EMISSIVE_HEX = 0x9a7a38
const HOVER_EMISSIVE_INTENSITY = 0.32
const HOVER_THROTTLE_FRAMES = 3

export class Ws3dHoverHighlightController {
  private readonly swapped: SwappedMeshMat[] = []
  private hoveredKey = ''
  private framesSinceProbe = HOVER_THROTTLE_FRAMES
  private lastCursor = ''

  public clear(domElement?: HoverCursorTarget | null): void {
    this.restoreMaterials()
    this.hoveredKey = ''
    if (domElement && this.lastCursor !== '') {
      domElement.style.cursor = ''
      this.lastCursor = ''
    }
  }

  public tickFrame(): void {
    if (this.framesSinceProbe < HOVER_THROTTLE_FRAMES) this.framesSinceProbe += 1
  }

  public shouldProbe(): boolean {
    return this.framesSinceProbe >= HOVER_THROTTLE_FRAMES
  }

  public updateFromRaycast(
    domElement: HoverCursorTarget,
    raycaster: THREE.Raycaster,
    interactiveMeshes: readonly THREE.Object3D[],
    enabled: boolean,
  ): void {
    if (!enabled) {
      this.clear(domElement)
      return
    }
    this.framesSinceProbe = 0

    const hits = raycaster.intersectObjects(interactiveMeshes as THREE.Object3D[], true)
    const hitObj = hits[0]?.object
    const data = hitObj?.userData as {
      interactiveKind?: string
      targetId?: string
    } | undefined
    const rawKind = data?.interactiveKind
    // Keep Du Tien Dao island spots purely proximity-based (zero 3D hover highlight or tooltips).
    const kind = rawKind === 'islandSpot' ? undefined : rawKind
    const targetId = kind ? data?.targetId : undefined
    const nextCursor = !kind || !targetId ? '' : kind === 'enemy' ? 'crosshair' : 'pointer'
    if (domElement.style.cursor !== nextCursor) {
      domElement.style.cursor = nextCursor
      this.lastCursor = nextCursor
    }

    const nextKey = kind && targetId ? `${kind}:${targetId}` : ''
    if (nextKey === this.hoveredKey) return
    this.restoreMaterials()
    this.hoveredKey = nextKey
    if (!hitObj || !kind || !targetId) return

    const targetRoot = HOVER_TARGET_ROOTS.get(hitObj) ?? (kind === 'boat' ? hitObj : null)
    if (!targetRoot) return
    this.applyHighlight(targetRoot)
  }

  public getHoveredKey(): string {
    return this.hoveredKey
  }

  private applyHighlight(targetRoot: THREE.Object3D): void {
    targetRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return
      if (!(obj.material instanceof THREE.MeshStandardMaterial)) return
      const origMat = obj.material
      const tempMat = origMat.clone()
      // Preserve custom shader hooks & cache keys (e.g. applyWsArchShader) so WebGLPrograms reuses compiled programs.
      tempMat.onBeforeCompile = origMat.onBeforeCompile
      tempMat.customProgramCacheKey = origMat.customProgramCacheKey
      if (origMat.defines) tempMat.defines = { ...origMat.defines }
      tempMat.userData = { ...origMat.userData }
      const baseIntensity = origMat.emissive.getHex() === 0 ? 0 : origMat.emissiveIntensity
      tempMat.emissive.setHex(HOVER_EMISSIVE_HEX)
      tempMat.emissiveIntensity = Math.min(0.68, Math.max(baseIntensity + 0.16, HOVER_EMISSIVE_INTENSITY))
      obj.material = tempMat
      this.swapped.push({ mesh: obj, origMat, tempMat })
    })
  }

  private restoreMaterials(): void {
    for (const entry of this.swapped) {
      entry.mesh.material = entry.origMat
      entry.tempMat.dispose()
    }
    this.swapped.length = 0
  }

  public dispose(domElement?: HoverCursorTarget | null): void {
    this.clear(domElement)
  }
}
