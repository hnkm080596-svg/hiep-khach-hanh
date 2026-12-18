// Tilted drifting 3D mountain cloud bank planes (active on all quality profiles including low).

import * as THREE from 'three'
import type { Ws3dAssetCache } from './ws3dAssets'
import type { Ws3dDayNightState } from './ws3dDayNight'
import type { Ws3dWaterReflectionController } from './ws3dWaterReflection'

export const WS3D_MOUNTAIN_CLOUD_TEX_URL =
  'assets/ws3d/original_kits/core_song_ming/textures/cm_cloud_bank_layer.png'
const WS3D_MOUNTAIN_CLOUD_CACHE_KEY = 'ws3d:shared:cm_cloud_bank_layer'

const NOOP_RAYCAST = (): void => undefined
const DAY_CLOUD_TINT = new THREE.Color(0xf6f8fb)
const DUSK_CLOUD_TINT = new THREE.Color(0xedd2c3)
const NIGHT_CLOUD_TINT = new THREE.Color(0x7c92b8)
const TMP_CLOUD_TINT = new THREE.Color()

export interface Ws3dMountainCloudLayerSpec {
  readonly centerX: number
  readonly centerY: number
  readonly centerZ: number
  readonly widthM: number
  readonly heightM: number
  readonly tiltXRad: number
  readonly opacity: number
  readonly driftSpeedMPerSec: number
  readonly bobAmplitudeM: number
  readonly phaseRad: number
}

export interface Ws3dMountainCloudsLoadInput {
  readonly root: THREE.Group
  readonly assetCache: Ws3dAssetCache
  readonly layers?: readonly Ws3dMountainCloudLayerSpec[]
  readonly waterReflection?: Ws3dWaterReflectionController | null
  readonly disposables?: { dispose: () => void }[]
}

export interface Ws3dMountainCloudsHandle {
  readonly root: THREE.Group
  readonly layers: readonly THREE.Mesh[]
  readonly activeOnLowQuality: boolean
  readonly update: (deltaSec: number, elapsedSec: number, dayNightState: Ws3dDayNightState) => void
  readonly dispose: () => void
}

interface CloudLayerRuntime {
  readonly spec: Ws3dMountainCloudLayerSpec
  readonly mesh: THREE.Mesh
  readonly material: THREE.MeshBasicMaterial
  readonly texture: THREE.Texture
  uvOffsetX: number
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function resolveCloudTintColor(dayNightState: Ws3dDayNightState, out: THREE.Color): THREE.Color {
  const duskMix = dayNightState.phase === 'dusk' || dayNightState.phase === 'dawn' ? 0.45 : 0
  out.copy(DAY_CLOUD_TINT)
  if (duskMix > 0) out.lerp(DUSK_CLOUD_TINT, duskMix)
  const night = clamp01(dayNightState.nightFactor)
  if (night > 0) out.lerp(NIGHT_CLOUD_TINT, night * 0.85)
  return out
}

export async function loadMountainCloudBanks(
  input: Ws3dMountainCloudsLoadInput,
): Promise<Ws3dMountainCloudsHandle | null> {
  const specs = input.layers
  if (!specs || specs.length === 0) return null

  const baseTex = await input.assetCache.loadTexture(
    WS3D_MOUNTAIN_CLOUD_CACHE_KEY,
    WS3D_MOUNTAIN_CLOUD_TEX_URL,
    { srgb: true, repeat: true, linearFilter: true, fallbackColorHex: 0xf4f7fa },
  )

  const group = new THREE.Group()
  group.name = 'WS3D_MountainCloudBanks'
  group.visible = true

  const runtimes: CloudLayerRuntime[] = []
  const meshes: THREE.Mesh[] = []

  for (let i = 0; i < specs.length; i += 1) {
    const spec = specs[i]!
    const texture = baseTex.clone()
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.ClampToEdgeWrapping
    texture.needsUpdate = true

    const baseOpacity = Math.max(0.05, Math.min(0.98, spec.opacity))
    const geo = new THREE.PlaneGeometry(spec.widthM, spec.heightM)
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      color: DAY_CLOUD_TINT.clone(),
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    })
    material.customProgramCacheKey = () => 'ws3d_mountain_cloud_feather_v1'
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vCloudRawUv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloudRawUv = uv;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vCloudRawUv;')
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\nfloat cloudFeatherY = smoothstep(0.0, 0.26, vCloudRawUv.y) * smoothstep(1.0, 0.64, vCloudRawUv.y);\nfloat cloudFeatherX = smoothstep(0.0, 0.14, vCloudRawUv.x) * smoothstep(1.0, 0.86, vCloudRawUv.x);\ndiffuseColor.a *= cloudFeatherY * cloudFeatherX;',
        )
    }

    const mesh = new THREE.Mesh(geo, material)
    mesh.name = `WS3D_MountainCloudLayer_${i}`
    mesh.position.set(spec.centerX, spec.centerY, spec.centerZ)
    mesh.rotation.x = spec.tiltXRad
    mesh.renderOrder = 6
    mesh.castShadow = false
    mesh.receiveShadow = false
    mesh.raycast = NOOP_RAYCAST

    group.add(mesh)
    input.waterReflection?.addExcludedObject(mesh)
    meshes.push(mesh)
    runtimes.push({ spec, mesh, material, texture, uvOffsetX: (spec.phaseRad / (Math.PI * 2)) % 1 })
  }

  input.root.add(group)
  input.waterReflection?.addExcludedObject(group)

  let disposed = false
  const handle: Ws3dMountainCloudsHandle = {
    root: group,
    layers: meshes,
    activeOnLowQuality: true,
    update(deltaSec: number, elapsedSec: number, dayNightState: Ws3dDayNightState): void {
      if (disposed) return
      const dt = Math.max(0, Math.min(0.25, deltaSec))
      const tint = resolveCloudTintColor(dayNightState, TMP_CLOUD_TINT)
      for (const rt of runtimes) {
        const uvStep = (rt.spec.driftSpeedMPerSec / Math.max(1, rt.spec.widthM)) * dt
        rt.uvOffsetX = (((rt.uvOffsetX + uvStep) % 1) + 1) % 1
        rt.texture.offset.x = rt.uvOffsetX
        rt.mesh.position.y =
          rt.spec.centerY + Math.sin(elapsedSec * 0.52 + rt.spec.phaseRad) * rt.spec.bobAmplitudeM
        const breathe = 0.93 + 0.07 * Math.sin(elapsedSec * 0.38 + rt.spec.phaseRad * 1.3)
        rt.material.opacity = Math.max(0.05, Math.min(0.98, rt.spec.opacity * breathe))
        rt.material.color.copy(tint)
      }
    },
    dispose(): void {
      if (disposed) return
      disposed = true
      group.parent?.remove(group)
      for (const rt of runtimes) {
        rt.mesh.geometry.dispose()
        rt.material.dispose()
        rt.texture.dispose()
      }
      runtimes.length = 0
    },
  }

  input.disposables?.push(handle)
  return handle
}
