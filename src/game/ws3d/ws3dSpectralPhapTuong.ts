// Live-synchronized 1.48x translucent spectral golden Phap Tuong shroud overlaying Hero's body (#708 Fix #1).
// Mirrors Hero's live skeleton bones every frame (0ms drift) with a pure ghostly Fresnel mist shader:
// transparent center (0.04) so Hero stays 100% crisp inside, glowing golden-amber rim (<= 0.85 sub-bloom) outside.

import * as THREE from 'three'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import { findRigHandRightSocket, setRigWeaponSubmeshesVisible } from './ws3dActorSkinSlots'

export interface Ws3dSpectralPhapTuongHandle {
  readonly root: THREE.Group
  attachSpectralWeapon(weaponId: string, sourceWeaponRoot: THREE.Object3D): boolean
  sync(active: boolean, activeModularWeaponId: string | null, noiseTex: THREE.Texture | null, dtSec: number): void
  isActive(): boolean
  dispose(): void
}

const NOOP_RAYCAST = (): void => undefined
const SPECTRAL_SCALE = 1.65
const FADE_DURATION_SEC = 0.4

const SPEC_VERT_PARS = `#include <common>
varying vec3 vSpecViewPos;
varying vec3 vSpecNormal;
varying vec3 vSpecWorldPos;`

const SPEC_NORMAL_HOOK = `#include <defaultnormal_vertex>
vSpecNormal = normalize( transformedNormal );`

const SPEC_VERT_HOOK = `#include <project_vertex>
vSpecViewPos = -mvPosition.xyz;
vSpecWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`

const SPEC_FRAG_PARS = `#include <common>
uniform sampler2D uSpecNoiseMap;
uniform float uSpecHasNoise;
uniform float uSpecTime;
uniform float uSpecOpacity;
varying vec3 vSpecViewPos;
varying vec3 vSpecNormal;
varying vec3 vSpecWorldPos;`

const SPEC_FRAG_HOOK = `float specNdv = clamp( abs( dot( normalize( vSpecNormal ), normalize( vSpecViewPos ) ) ), 0.0, 1.0 );
float specRim = pow( 1.0 - specNdv, 1.55 );
vec2 specUv = vec2( vSpecWorldPos.x * 0.42 + vSpecWorldPos.z * 0.42 + uSpecTime * 0.28, vSpecWorldPos.y * 0.58 - uSpecTime * 1.35 );
float specNoise = uSpecHasNoise > 0.5 ? texture2D( uSpecNoiseMap, specUv ).a : 0.72;
float specTurb = mix( 0.58, 1.16, specNoise );
// Single alpha attenuation (AdditiveBlending multiplies rgb * alpha in GPU blend stage) for vivid daylight ghostliness (#712).
float specAlpha = clamp( ( 0.16 + 0.84 * specRim * specTurb ) * uSpecOpacity, 0.0, 0.88 );
vec3 specRgb = mix( vec3( 1.0, 0.42, 0.08 ), vec3( 1.0, 0.78, 0.24 ), clamp( specRim * 0.85 + specNoise * 0.25, 0.0, 1.0 ) );
outgoingLight = specRgb * ( 0.92 + 0.38 * specRim );
diffuseColor.a = specAlpha;
#include <opaque_fragment>`

function isHelperOverlayNode(node: THREE.Object3D): boolean {
  const n = node.name
  return Boolean(
    node.userData?.ws3dSourceMesh
    || n.endsWith('_outline')
    || n.endsWith('_xray')
    || n.startsWith('wp_golden_flame_blade')
    || n.startsWith('wp_full_blade_flame'),
  )
}

function createSpectralFresnelMaterial(fallbackTex: THREE.Texture): {
  readonly material: THREE.MeshLambertMaterial
  readonly uniforms: {
    readonly uSpecNoiseMap: { value: THREE.Texture }
    readonly uSpecHasNoise: { value: number }
    readonly uSpecTime: { value: number }
    readonly uSpecOpacity: { value: number }
  }
} {
  const uniforms = {
    uSpecNoiseMap: { value: fallbackTex },
    uSpecHasNoise: { value: 0 },
    uSpecTime: { value: 0 },
    uSpecOpacity: { value: 0 },
  }
  // Use MeshLambertMaterial so Three.js unconditionally runs beginnormal/skinnormal/defaultnormal on SkinnedMesh & Mesh (#712).
  const material = new THREE.MeshLambertMaterial({
    name: 'ws3d_spectral_phap_tuong',
    color: 0xffae24,
    emissive: 0xffae24,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    toneMapped: true,
  })
  material.customProgramCacheKey = () => 'ws3d_spectral_phap_tuong_lambert_v2'
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', SPEC_VERT_PARS)
      .replace('#include <defaultnormal_vertex>', SPEC_NORMAL_HOOK)
      .replace('#include <project_vertex>', SPEC_VERT_HOOK)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', SPEC_FRAG_PARS)
      .replace('#include <opaque_fragment>', SPEC_FRAG_HOOK)
  }
  return { material, uniforms }
}

function stripHelperChildrenAndApplyMaterial(cloneRoot: THREE.Object3D, material: THREE.Material): void {
  const toRemove: THREE.Object3D[] = []
  cloneRoot.traverse((node) => {
    if (isHelperOverlayNode(node)) { toRemove.push(node); return }
    if (!(node instanceof THREE.Mesh)) return
    node.material = material
    node.castShadow = false
    node.receiveShadow = false
    node.frustumCulled = false
    node.renderOrder = 19
    node.raycast = NOOP_RAYCAST
  })
  for (const node of toRemove) node.parent?.remove(node)
}

function collectBoneMirrorPairs(srcRoot: THREE.Object3D, dstRoot: THREE.Object3D): Array<readonly [THREE.Object3D, THREE.Object3D]> {
  const srcByName = new Map<string, THREE.Object3D>()
  srcRoot.traverse((node) => {
    if (!node.name || isHelperOverlayNode(node) || node.userData?.ws3dModularWeapon) return
    if (!srcByName.has(node.name)) srcByName.set(node.name, node)
  })
  const pairs: Array<readonly [THREE.Object3D, THREE.Object3D]> = []
  dstRoot.traverse((node) => {
    if (!node.name || node.userData?.ws3dModularWeapon) return
    const src = srcByName.get(node.name)
    if (src) pairs.push([src, node] as const)
  })
  return pairs
}

export function createSpectralPhapTuongOverlay(
  heroModelPivot: THREE.Group,
  heroClonedScene: THREE.Object3D,
): Ws3dSpectralPhapTuongHandle {
  const root = new THREE.Group()
  root.name = 'WS3D_HeroSpectralPhapTuong'
  root.position.set(0, -0.04, -0.08)
  root.scale.setScalar(SPECTRAL_SCALE)
  root.visible = false
  root.raycast = NOOP_RAYCAST

  const fallbackTex = new THREE.DataTexture(new Uint8Array([255, 190, 64, 180]), 1, 1, THREE.RGBAFormat)
  fallbackTex.needsUpdate = true
  const { material, uniforms } = createSpectralFresnelMaterial(fallbackTex)

  const spectralClone = SkeletonUtils.clone(heroClonedScene)
  stripHelperChildrenAndApplyMaterial(spectralClone, material)
  setRigWeaponSubmeshesVisible(spectralClone, false)

  const spectralWeapons = new Map<string, THREE.Object3D>()
  spectralClone.traverse((node) => {
    if (node.name.startsWith('modular_weapon_')) {
      const wpId = node.name.slice('modular_weapon_'.length)
      spectralWeapons.set(wpId, node)
    }
  })

  const bonePairs = collectBoneMirrorPairs(heroClonedScene, spectralClone)
  root.add(spectralClone)
  heroModelPivot.add(root)

  let fade01 = 0
  let elapsedSec = 0
  let wantActive = false
  let lastActiveWeaponId: string | null = null

  return {
    root,
    attachSpectralWeapon(weaponId: string, sourceWeaponRoot: THREE.Object3D): boolean {
      const socket = findRigHandRightSocket(spectralClone)
      if (!socket || !weaponId.trim()) return false
      const prev = spectralWeapons.get(weaponId)
      if (prev) { prev.parent?.remove(prev); spectralWeapons.delete(weaponId) }
      const wpClone = SkeletonUtils.clone(sourceWeaponRoot)
      wpClone.name = `modular_weapon_${weaponId}`
      stripHelperChildrenAndApplyMaterial(wpClone, material)
      wpClone.visible = weaponId === lastActiveWeaponId
      socket.add(wpClone)
      spectralWeapons.set(weaponId, wpClone)
      return true
    },
    sync(active: boolean, activeModularWeaponId: string | null, noiseTex: THREE.Texture | null, dtSec: number): void {
      wantActive = active
      lastActiveWeaponId = activeModularWeaponId
      const clampedDt = Math.max(0, Math.min(0.1, dtSec))
      elapsedSec += clampedDt
      fade01 = active
        ? Math.min(1, fade01 + clampedDt / FADE_DURATION_SEC)
        : Math.max(0, fade01 - clampedDt / FADE_DURATION_SEC)
      root.visible = fade01 > 0.01
      if (!root.visible) return

      // Mirror Hero's live skeleton transforms in 1:1 real-time sync (0ms drift across every pose/combo!).
      for (const [src, dst] of bonePairs) {
        dst.position.copy(src.position)
        dst.quaternion.copy(src.quaternion)
        dst.scale.copy(src.scale)
      }
      for (const [wpId, wpObj] of spectralWeapons.entries()) {
        wpObj.visible = wpId === activeModularWeaponId
      }

      const hasNoise = Boolean(noiseTex && !(noiseTex instanceof THREE.DataTexture))
      if (hasNoise && noiseTex) {
        if (noiseTex.wrapS !== THREE.RepeatWrapping || noiseTex.wrapT !== THREE.RepeatWrapping) {
          noiseTex.wrapS = THREE.RepeatWrapping
          noiseTex.wrapT = THREE.RepeatWrapping
          noiseTex.needsUpdate = true
        }
        uniforms.uSpecNoiseMap.value = noiseTex
      }
      uniforms.uSpecHasNoise.value = hasNoise ? 1 : 0
      uniforms.uSpecTime.value = elapsedSec
      const pulse = 0.9 + 0.1 * Math.sin(elapsedSec * 4.8)
      uniforms.uSpecOpacity.value = fade01 * 0.92 * pulse
    },
    isActive(): boolean {
      return wantActive || fade01 > 0.01
    },
    dispose(): void {
      root.parent?.remove(root)
      material.dispose()
      fallbackTex.dispose()
    },
  }
}
