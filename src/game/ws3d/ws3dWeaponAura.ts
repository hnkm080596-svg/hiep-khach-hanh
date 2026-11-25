// Full-blade additive golden flame aura shell for modular weapons (wp3001a_saber, #699).
// Wraps 100% of the blade from guard to tip with zero round hand-balls or square borders.

import * as THREE from 'three'
import type { Ws3dCelMaterialSet } from './ws3dCelShader'

export interface Ws3dModularWeaponAuraHandle {
  readonly root: THREE.Group
  setActive(active: boolean, auraTexture: THREE.Texture | null, dtSec: number): void
  isActive(): boolean
  dispose(): void
}

const NOOP_RAYCAST = (): void => undefined

// Exact wp3001a_saber local guard->tip coordinates from #697 glTF hand socket space.
const SABER_GUARD_POS = new THREE.Vector3(-0.0899, -0.0794, -0.0015)
const SABER_TIP_POS = new THREE.Vector3(-0.2396, -1.0117, 0.0018)
const SABER_BLADE_MIN_Y = -1.04
const SABER_BLADE_MAX_Y = -0.075
const SABER_SHELL_INFLATE_M = 0.018

const BLADE_SHELL_VERT = /* glsl */ `
uniform float uInflate;
varying float vBladeT;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewPos;
void main() {
  vUv = uv;
  // Map local Y along guard (-0.075) -> tip (-1.04) into [0..1] so fire flows strictly along the blade.
  vBladeT = clamp((${SABER_BLADE_MAX_Y.toFixed(4)} - position.y) / ${(SABER_BLADE_MAX_Y - SABER_BLADE_MIN_Y).toFixed(4)}, 0.0, 1.0);
  vec3 pos = position + normalize(normal) * (uInflate * smoothstep(0.0, 0.14, vBladeT));
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewPos = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`

const BLADE_SHELL_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uTime;
uniform float uOpacity;
uniform vec3 uColor;
uniform vec3 uCoreColor;
varying float vBladeT;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewPos;
void main() {
  float hiltMask = smoothstep(0.02, 0.16, vBladeT);
  float tipMask = 1.0 - smoothstep(0.92, 1.0, vBladeT) * 0.25;
  vec2 scrollUv = vec2(vUv.x * 1.6 + uTime * 0.35, vBladeT * 2.2 - uTime * 2.4);
  vec4 tex = uHasMap > 0.5 ? texture2D(uMap, scrollUv) : vec4(1.0, 0.85, 0.35, 0.72);
  float fresnel = pow(1.0 - abs(dot(normalize(vNormalV), normalize(vViewPos))), 1.35);
  float flameMask = mix(0.45, 1.0, tex.a) * (0.42 + 0.85 * fresnel) * hiltMask * tipMask;
  float alpha = clamp(flameMask * uOpacity, 0.0, 1.0);
  if (alpha < 0.01) discard;
  vec3 rgb = mix(uColor, uCoreColor, clamp(tex.r * 0.65 + fresnel * 0.5, 0.0, 1.0)) * (1.75 * alpha);
  gl_FragColor = vec4(rgb, alpha);
}`

const BLADE_RIBBON_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const BLADE_RIBBON_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uTime;
uniform float uOpacity;
uniform vec3 uColor;
uniform vec3 uCoreColor;
varying vec2 vUv;
void main() {
  // vUv.y runs 0 at guard -> 1 at tip; vUv.x runs 0..1 across width with soft tapered edges (zero box).
  float widthFade = sin(vUv.x * 3.14159265);
  widthFade = pow(max(0.0, widthFade), 1.45);
  float lengthFade = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.78, 1.0, vUv.y));
  vec2 scrollUv = vec2(vUv.x * 1.15 + sin(vUv.y * 5.0 - uTime * 6.0) * 0.08, vUv.y * 1.9 - uTime * 2.6);
  vec4 tex = uHasMap > 0.5 ? texture2D(uMap, scrollUv) : vec4(1.0, 0.82, 0.32, 0.75);
  float mask = widthFade * lengthFade * mix(0.38, 1.0, tex.a);
  float alpha = clamp(mask * uOpacity, 0.0, 1.0);
  if (alpha < 0.01) discard;
  vec3 rgb = mix(uColor, uCoreColor, clamp(widthFade * 0.75 + tex.r * 0.35, 0.0, 1.0)) * (1.95 * alpha);
  gl_FragColor = vec4(rgb, alpha);
}`

function buildTaperedBladeRibbonGeometry(lengthM: number, widthM: number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(widthM, lengthM, 2, 10)
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i += 1) {
    const y = pos.getY(i)
    const t = (y / lengthM) + 0.5
    // Narrow slightly near guard and taper cleanly to a fiery saber point at tip.
    const taper = t < 0.15 ? 0.68 + (t / 0.15) * 0.32 : t > 0.7 ? Math.max(0.18, 1 - ((t - 0.7) / 0.3) * 0.82) : 1.0
    pos.setX(i, pos.getX(i) * taper)
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()
  return geo
}

function createCrossedBladeRibbons(material: THREE.ShaderMaterial): {
  readonly group: THREE.Group
  readonly geometry: THREE.BufferGeometry
} {
  const bladeVec = SABER_TIP_POS.clone().sub(SABER_GUARD_POS)
  const lengthM = bladeVec.length() + 0.02
  const mid = SABER_GUARD_POS.clone().add(SABER_TIP_POS).multiplyScalar(0.5)
  const dir = bladeVec.normalize()
  const geometry = buildTaperedBladeRibbonGeometry(lengthM, 0.26)

  const group = new THREE.Group()
  group.name = 'wp_full_blade_flame_ribbons'
  group.position.copy(mid)
  // Align ribbon +Y axis from guard -> tip so vUv.y=0 is guard and vUv.y=1 is tip.
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)

  const ribbonA = new THREE.Mesh(geometry, material)
  const ribbonB = new THREE.Mesh(geometry, material)
  ribbonB.rotation.y = Math.PI * 0.5
  for (const r of [ribbonA, ribbonB]) {
    r.renderOrder = 18
    r.frustumCulled = false
    r.raycast = NOOP_RAYCAST
    group.add(r)
  }
  return { group, geometry }
}

export function createFullBladeFlameAura(
  weaponRoot: THREE.Object3D,
  materialSet: Ws3dCelMaterialSet,
): Ws3dModularWeaponAuraHandle {
  const root = new THREE.Group()
  root.name = 'wp_golden_flame_blade_aura'
  root.visible = false
  root.raycast = NOOP_RAYCAST

  const fallbackTex = new THREE.DataTexture(new Uint8Array([255, 220, 120, 190]), 1, 1, THREE.RGBAFormat)
  fallbackTex.needsUpdate = true

  const shellMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex }, uHasMap: { value: 0 }, uTime: { value: 0 }, uOpacity: { value: 0 },
      uInflate: { value: SABER_SHELL_INFLATE_M },
      uColor: { value: new THREE.Color(0xffc938) }, uCoreColor: { value: new THREE.Color(0xfff3b8) },
    },
    vertexShader: BLADE_SHELL_VERT, fragmentShader: BLADE_SHELL_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
  })
  const ribbonMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex }, uHasMap: { value: 0 }, uTime: { value: 0 }, uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(0xffb82c) }, uCoreColor: { value: new THREE.Color(0xfff5c0) },
    },
    vertexShader: BLADE_RIBBON_VERT, fragmentShader: BLADE_RIBBON_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
  })

  // Clone actual weapon blade meshes into an inflated glowing aura shell (excluding outline/xray siblings).
  for (const bodyMesh of materialSet.bodyMeshes) {
    const shell = new THREE.Mesh(bodyMesh.geometry, shellMat)
    shell.position.copy(bodyMesh.position)
    shell.quaternion.copy(bodyMesh.quaternion)
    shell.scale.copy(bodyMesh.scale)
    shell.renderOrder = 17
    shell.frustumCulled = false
    shell.raycast = NOOP_RAYCAST
    root.add(shell)
  }

  const { group: ribbonGroup, geometry: ribbonGeo } = createCrossedBladeRibbons(ribbonMat)
  root.add(ribbonGroup)
  weaponRoot.add(root)

  let elapsedSec = 0
  let fade01 = 0
  let isCurrentlyActive = false
  let emissiveApplied = false

  const applySteelEmissive = (strength01: number): void => {
    if (strength01 <= 0.005) {
      if (!emissiveApplied) return
      emissiveApplied = false
      for (const mat of materialSet.celMaterials) { mat.emissive.setHex(0x000000); mat.emissiveIntensity = 0 }
      return
    }
    emissiveApplied = true
    const pulse = 0.75 + 0.5 * (0.5 + 0.5 * Math.sin(elapsedSec * 7.2))
    for (const mat of materialSet.celMaterials) {
      mat.emissive.setHex(0xffbe2e)
      mat.emissiveIntensity = pulse * strength01
    }
  }

  return {
    root,
    setActive(active: boolean, auraTexture: THREE.Texture | null, dtSec: number): void {
      isCurrentlyActive = active
      const clampedDt = Math.max(0, Math.min(0.1, dtSec))
      elapsedSec += clampedDt
      fade01 = active ? Math.min(1, fade01 + clampedDt * 4.5) : Math.max(0, fade01 - clampedDt * 4.5)
      root.visible = fade01 > 0.01
      applySteelEmissive(fade01)
      if (!root.visible) return
      const hasRealTex = Boolean(auraTexture && !(auraTexture instanceof THREE.DataTexture))
      if (hasRealTex && auraTexture) {
        if (auraTexture.wrapS !== THREE.RepeatWrapping || auraTexture.wrapT !== THREE.RepeatWrapping) {
          auraTexture.wrapS = THREE.RepeatWrapping
          auraTexture.wrapT = THREE.RepeatWrapping
          auraTexture.needsUpdate = true
        }
        shellMat.uniforms.uMap!.value = auraTexture
        ribbonMat.uniforms.uMap!.value = auraTexture
      }
      shellMat.uniforms.uHasMap!.value = hasRealTex ? 1 : 0
      ribbonMat.uniforms.uHasMap!.value = hasRealTex ? 1 : 0
      shellMat.uniforms.uTime!.value = elapsedSec
      ribbonMat.uniforms.uTime!.value = elapsedSec
      const shimmer = 0.88 + 0.12 * Math.sin(elapsedSec * 9.5)
      shellMat.uniforms.uOpacity!.value = fade01 * 0.78 * shimmer
      ribbonMat.uniforms.uOpacity!.value = fade01 * 0.86 * shimmer
    },
    isActive(): boolean {
      return isCurrentlyActive || fade01 > 0.01
    },
    dispose(): void {
      applySteelEmissive(0)
      root.parent?.remove(root)
      ribbonGeo.dispose()
      shellMat.dispose()
      ribbonMat.dispose()
      fallbackTex.dispose()
    },
  }
}
