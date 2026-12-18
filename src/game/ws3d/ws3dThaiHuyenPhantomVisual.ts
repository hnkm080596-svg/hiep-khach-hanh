// Bespoke Golden-Ink Emissive Phantom visual aura for Wave 6G #9D Boss (Huyen Anh Thach Bich).
// Follows ws3d-vfx-shader-craft: toneMapped: false, NaN-safe smooth edge feathering to 0 before quad bounds,
// and calibrated warm antique-gold energy (< 1.0 halo, crisp tapered calligraphy brush wisps).

import * as THREE from 'three'
import type { ActorVisualBinding } from './ws3dActorUi'

const THAI_HUYEN_PHANTOM_TEMPLATE_ID = 'boss_ky_ngo_9d_thai_huyen_phantom'

const RING_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const RING_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform vec3 uColorInner;
uniform vec3 uColorOuter;
varying vec2 vUv;
void main() {
  vec2 centered = vUv * 2.0 - 1.0;
  float r = length(centered);
  if (r > 0.98 || r < 0.34) discard;
  float angle = atan(centered.y, centered.x);
  float outerBand = exp(-pow((r - 0.84) / 0.075, 2.0));
  float innerBand = exp(-pow((r - 0.56) / 0.055, 2.0));
  float inkSwirl = 0.72 + 0.28 * sin(angle * 6.0 - uTime * 2.2 + r * 8.0);
  float edgeFade = smoothstep(0.98, 0.88, r) * smoothstep(0.34, 0.44, r);
  float intensity = (outerBand * 0.78 + innerBand * 0.52) * inkSwirl * edgeFade * uOpacity;
  if (intensity < 0.004) discard;
  vec3 col = mix(uColorOuter, uColorInner, clamp(innerBand * 1.15, 0.0, 1.0));
  gl_FragColor = vec4(col * intensity, intensity);
}
`

const WISP_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const WISP_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uPhase;
varying vec2 vUv;
void main() {
  float y = vUv.y;
  float sway = sin(y * 5.2 - uTime * 3.4 + uPhase) * 0.14 * (0.3 + 0.7 * y);
  float dx = abs((vUv.x - 0.5) * 2.0 - sway);
  float taper = mix(0.24, 0.88, sin(clamp(y, 0.0, 1.0) * 3.14159265));
  float normX = dx / max(taper, 0.05);
  float core = exp(-normX * normX * 6.5);
  float halo = exp(-normX * normX * 2.2) * 0.38;
  float endFade = smoothstep(0.0, 0.18, y) * smoothstep(1.0, 0.72, y);
  float boundFade = smoothstep(1.0, 0.78, abs((vUv.x - 0.5) * 2.0));
  float alpha = (core * 0.82 + halo) * endFade * boundFade * 0.68;
  if (alpha < 0.004) discard;
  vec3 outerGold = vec3(0.76, 0.50, 0.14);
  vec3 coreGold = vec3(0.96, 0.80, 0.42);
  vec3 col = mix(outerGold, coreGold, clamp(core, 0.0, 1.0));
  gl_FragColor = vec4(col * alpha, alpha);
}
`

interface PhantomWispNode {
  readonly mesh: THREE.Mesh
  readonly mat: THREE.ShaderMaterial
}

interface PhantomAuraState {
  readonly group: THREE.Group
  readonly ringMesh: THREE.Mesh
  readonly ringMat: THREE.ShaderMaterial
  readonly wisps: readonly PhantomWispNode[]
  readonly disposables: readonly { dispose: () => void }[]
}

const NOOP_RAYCAST = (): void => {
  // Visual aura only; clicks hit the Boss actor body collider.
}

function createPhantomAuraState(): PhantomAuraState {
  const group = new THREE.Group()
  group.name = 'WS3D_ThaiHuyenPhantomAura'
  const disposables: { dispose: () => void }[] = []

  const ringGeo = new THREE.PlaneGeometry(2.9, 2.9)
  const ringMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.72 },
      uColorInner: { value: new THREE.Color(0.94, 0.76, 0.38) },
      uColorOuter: { value: new THREE.Color(0.72, 0.46, 0.12) },
    },
    vertexShader: RING_VERTEX_SHADER,
    fragmentShader: RING_FRAGMENT_SHADER,
  })
  const ringMesh = new THREE.Mesh(ringGeo, ringMat)
  ringMesh.rotation.x = -Math.PI * 0.5
  ringMesh.position.y = 0.08
  ringMesh.raycast = NOOP_RAYCAST
  ringMesh.userData.ws3dHideInReflection = true
  group.add(ringMesh)
  disposables.push(ringGeo, ringMat)

  const wispGeo = new THREE.PlaneGeometry(0.24, 0.82)
  disposables.push(wispGeo)
  const wisps: PhantomWispNode[] = []
  for (let i = 0; i < 6; i += 1) {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      uniforms: {
        uTime: { value: 0 },
        uPhase: { value: i * 1.17 },
      },
      vertexShader: WISP_VERTEX_SHADER,
      fragmentShader: WISP_FRAGMENT_SHADER,
    })
    const mesh = new THREE.Mesh(wispGeo, mat)
    mesh.raycast = NOOP_RAYCAST
    mesh.userData.ws3dHideInReflection = true
    group.add(mesh)
    disposables.push(mat)
    wisps.push({ mesh, mat })
  }

  return { group, ringMesh, ringMat, wisps, disposables }
}

export function syncThaiHuyenPhantomAura(
  binding: ActorVisualBinding,
  templateId: string | undefined,
  alive: boolean,
  elapsedSec: number,
): boolean {
  const isPhantom = templateId === THAI_HUYEN_PHANTOM_TEMPLATE_ID
  let state = binding.group.userData.thaiHuyenPhantomAura as PhantomAuraState | undefined
  if (!isPhantom) {
    if (state) state.group.visible = false
    return false
  }
  if (!state) {
    state = createPhantomAuraState()
    binding.group.userData.thaiHuyenPhantomAura = state
    binding.group.add(state.group)
  }
  state.group.visible = alive
  if (!alive) return true
  const pulse = 0.94 + Math.sin(elapsedSec * 2.8) * 0.06
  state.ringMat.uniforms.uTime!.value = elapsedSec
  state.ringMesh.rotation.z = elapsedSec * 0.42
  state.ringMesh.scale.setScalar(pulse)
  for (let i = 0; i < state.wisps.length; i += 1) {
    const { mesh, mat } = state.wisps[i]!
    mat.uniforms.uTime!.value = elapsedSec
    const angle = elapsedSec * 1.15 + (i / state.wisps.length) * Math.PI * 2
    const r = 0.88 + Math.sin(elapsedSec * 1.9 + i) * 0.16
    const cycle = ((elapsedSec * 0.55 + i * 0.17) % 1 + 1) % 1
    const y = 0.48 + cycle * 1.38
    mesh.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r)
    mesh.rotation.y = -angle + Math.PI * 0.5
    mesh.rotation.z = Math.sin(elapsedSec * 2.1 + i) * 0.22
  }
  return true
}

export function disposeThaiHuyenPhantomAura(binding: ActorVisualBinding): void {
  const state = binding.group.userData.thaiHuyenPhantomAura as PhantomAuraState | undefined
  if (!state) return
  state.group.parent?.remove(state.group)
  for (const d of state.disposables) d.dispose()
  delete binding.group.userData.thaiHuyenPhantomAura
}
