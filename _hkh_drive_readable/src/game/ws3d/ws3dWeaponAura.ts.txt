// Pure-2D additive HDR blade flame ribbon aligned to Hero's 2D weapon_R guard->tip sockets.

import * as THREE from 'three'
import { setWs3dSubtreeActive } from './ws3dMaterialPolicy'

export interface Ws3dModularWeaponAuraHandle {
  readonly root: THREE.Group
  update(
    dtSec: number,
    guardWorld: THREE.Vector3,
    tipWorld: THREE.Vector3,
    camYawRad: number,
    visible: boolean,
    auraKind?: string | null,
    flameTex?: THREE.Texture | null,
  ): void
  dispose(): void
}

const BLADE_FLAME_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const BLADE_FLAME_FRAG = /* glsl */ `
uniform sampler2D uFlameMap;
uniform float uTime;
uniform float uIntensity;
uniform vec3 uCoreColor;
uniform vec3 uEdgeColor;
varying vec2 vUv;

void main() {
  float radial = 1.0 - abs(vUv.x * 2.0 - 1.0);
  float bladeEnv = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
  float taper = mix(0.95, 0.38, vUv.y);
  float widthMask = smoothstep(0.0, taper, radial);

  vec2 uvA = vec2(vUv.x, fract(vUv.y * 1.4 - uTime * 2.6));
  vec2 uvB = vec2(fract(vUv.x * 1.2 + 0.35), fract(vUv.y * 2.1 - uTime * 3.8));
  float nA = texture2D(uFlameMap, uvA).r;
  float nB = texture2D(uFlameMap, uvB).g;
  float tongue = clamp(nA * 0.65 + nB * 0.55, 0.0, 1.35);

  float alpha = widthMask * bladeEnv * tongue * uIntensity;
  if (alpha <= 0.02) discard;
  vec3 col = mix(uEdgeColor, uCoreColor, smoothstep(0.35, 0.92, radial * tongue));
  gl_FragColor = vec4(col * alpha, alpha);
}
`

function createFallbackFlameTexture(): THREE.DataTexture {
  const w = 16
  const h = 32
  const data = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4
      const u = x / (w - 1)
      const v = y / (h - 1)
      const wave = 0.5 + 0.5 * Math.sin(v * Math.PI * 4 + u * Math.PI * 2)
      const val = Math.round((0.45 + 0.55 * wave) * 255)
      data[i] = val
      data[i + 1] = Math.round(val * 0.85)
      data[i + 2] = 64
      data[i + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

export function createFullBladeFlameAura(): Ws3dModularWeaponAuraHandle {
  const root = new THREE.Group()
  root.name = 'Rig2dBladeFlameAura'
  setWs3dSubtreeActive(root, false)

  const fallbackTex = createFallbackFlameTexture()
  const geo = new THREE.PlaneGeometry(1, 1)
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uFlameMap: { value: fallbackTex },
      uTime: { value: 0 },
      uIntensity: { value: 1.45 },
      uCoreColor: { value: new THREE.Color(2.4, 1.55, 0.42) },
      uEdgeColor: { value: new THREE.Color(1.85, 0.42, 0.12) },
    },
    vertexShader: BLADE_FLAME_VERT,
    fragmentShader: BLADE_FLAME_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  })

  const mesh = new THREE.Mesh(geo, mat)
  mesh.renderOrder = 23
  mesh.frustumCulled = false
  root.add(mesh)

  let clockSec = 0
  return {
    root,
    update(dtSec, guardWorld, tipWorld, camYawRad, visible, auraKind, flameTex) {
      clockSec += Math.max(0, dtSec)
      const dx = tipWorld.x - guardWorld.x
      const dy = tipWorld.y - guardWorld.y
      const dz = tipWorld.z - guardWorld.z
      const len = Math.hypot(dx, dy, dz)
      if (!visible || !auraKind || auraKind === 'none' || len < 0.06) {
        setWs3dSubtreeActive(root, false)
        return
      }
      setWs3dSubtreeActive(root, true)
      if (mat.uniforms.uFlameMap) mat.uniforms.uFlameMap.value = flameTex ?? fallbackTex
      if (mat.uniforms.uTime) mat.uniforms.uTime.value = clockSec

      const c = Math.cos(camYawRad)
      const s = Math.sin(camYawRad)
      const camRightDx = dx * c - dz * s
      const zTilt = Math.atan2(-camRightDx, dy)

      root.position.set(
        (guardWorld.x + tipWorld.x) * 0.5 + s * 0.035,
        (guardWorld.y + tipWorld.y) * 0.5,
        (guardWorld.z + tipWorld.z) * 0.5 + c * 0.035,
      )
      mesh.rotation.order = 'YXZ'
      mesh.rotation.set(0, camYawRad, zTilt)
      mesh.scale.set(0.24, len * 1.15, 1)
    },
    dispose() {
      root.parent?.remove(root)
      geo.dispose()
      mat.dispose()
      fallbackTex.dispose()
    },
  }
}
