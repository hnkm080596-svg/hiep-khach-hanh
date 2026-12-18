// Sculpted procedural 155-deg horizontal golden crescent moon blade geometry & crisp NormalBlending shader (#729).
// Used for Normal [2] W flying blade-wave, W melee cleave, and exact blade-matched Auto [1] 1B slashes.

import * as THREE from 'three'

const ARC_SPAN_RAD = 155 * (Math.PI / 180)
const ANGULAR_SEGMENTS = 28

const GOLDEN_CRESCENT_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const GOLDEN_CRESCENT_FRAG = /* glsl */ `
uniform sampler2D uNoiseMap;
uniform float uHasNoise;
uniform vec3 uCoreColor;
uniform vec3 uPrimaryColor;
uniform vec3 uEdgeColor;
uniform float uAlpha;
uniform float uTime;
varying vec2 vUv;
void main() {
  // Smooth fade at horn tips (uv.x < 0.08 or > 0.92) and flame-wisped inner concave edge.
  float hornFade = smoothstep(0.0, 0.09, vUv.x) * smoothstep(1.0, 0.91, vUv.x);
  float wisp = uHasNoise > 0.5
    ? texture2D(uNoiseMap, vec2(vUv.x * 2.4 - uTime * 1.4, vUv.y * 1.8 - uTime * 2.2)).a
    : 0.55;
  float innerEdge = smoothstep(0.0, 0.25, vUv.y + (wisp - 0.5) * 0.14);
  float outerEdge = 1.0 - smoothstep(0.95, 1.0, vUv.y);
  float shapeAlpha = hornFade * innerEdge * outerEdge;
  // 3-band daylight-crisp golden blade: fiery amber tail -> imperial gold belly -> incandescent white-gold edge.
  float bellyMix = smoothstep(0.18, 0.56, vUv.y);
  float coreMix = smoothstep(0.70, 0.92, vUv.y);
  vec3 rgb = mix(uEdgeColor, uPrimaryColor, bellyMix);
  rgb = mix(rgb, uCoreColor, coreMix) * mix(0.96, 1.16, coreMix);
  float bandAlpha = mix(0.76, 0.98, smoothstep(0.24, 0.78, vUv.y));
  float alpha = clamp(shapeAlpha * bandAlpha * uAlpha, 0.0, 1.0);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(rgb, alpha);
}`

export function createGoldenCrescentBladeGeometry(innerBellyDepth = 0.44): THREE.BufferGeometry {
  // 3 radial rings (v=0 inner concave -> v=0.55 beveled center ridge +0.06m -> v=1 outer razor cutting edge R=1.0).
  const safeDepth = Math.max(0.1, Math.min(0.85, innerBellyDepth))
  const vSteps = [0.0, 0.55, 1.0] as const
  const cols = ANGULAR_SEGMENTS + 1
  const rows = vSteps.length
  const positions = new Float32Array(cols * rows * 3)
  const uvs = new Float32Array(cols * rows * 2)
  const indices: number[] = []
  const halfArc = ARC_SPAN_RAD * 0.5

  for (let i = 0; i < cols; i += 1) {
    const u = i / ANGULAR_SEGMENTS
    const theta = -halfArc + u * ARC_SPAN_RAD
    const sinT = Math.sin(theta)
    const cosT = Math.cos(theta)
    const belly = Math.sin(u * Math.PI)
    const rInner = 1.0 - safeDepth * Math.pow(belly, 0.72)

    for (let j = 0; j < rows; j += 1) {
      const v = vSteps[j]!
      const r = rInner + (1.0 - rInner) * v
      const y = j === 1 ? 0.06 * belly : 0
      const idx = i * rows + j
      positions[idx * 3] = sinT * r
      positions[idx * 3 + 1] = y
      positions[idx * 3 + 2] = cosT * r
      uvs[idx * 2] = u
      uvs[idx * 2 + 1] = v
    }
  }

  for (let i = 0; i < ANGULAR_SEGMENTS; i += 1) {
    for (let j = 0; j < rows - 1; j += 1) {
      const a = i * rows + j
      const b = (i + 1) * rows + j
      const c = (i + 1) * rows + (j + 1)
      const d = i * rows + (j + 1)
      indices.push(a, b, c, a, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

export function createGoldenCrescentMaterial(
  noiseTex: THREE.Texture,
  primaryHex = 0xffc826,
  edgeHex = 0xff7d14,
  coreHex = 0xfff8c8,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uNoiseMap: { value: noiseTex },
      uHasNoise: { value: noiseTex instanceof THREE.DataTexture ? 0 : 1 },
      uCoreColor: { value: new THREE.Color(coreHex) },
      uPrimaryColor: { value: new THREE.Color(primaryHex) },
      uEdgeColor: { value: new THREE.Color(edgeHex) },
      uAlpha: { value: 0.96 },
      uTime: { value: 0 },
    },
    vertexShader: GOLDEN_CRESCENT_VERT,
    fragmentShader: GOLDEN_CRESCENT_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.NormalBlending,
    toneMapped: false,
  })
}

export function configureCrescentProjectileMesh(
  mesh: THREE.Mesh,
  crescentGeo: THREE.BufferGeometry,
  mat: THREE.ShaderMaterial,
  noiseTex: THREE.Texture,
  elapsedSec: number,
  vertical: boolean,
): void {
  const u = mat.uniforms
  u.uNoiseMap!.value = noiseTex
  u.uHasNoise!.value = noiseTex instanceof THREE.DataTexture ? 0 : 1
  u.uAlpha!.value = 0.96
  u.uTime!.value = elapsedSec
  if (vertical) {
    // Sleek vertical gold-crimson crescent wave (~1.29m height) for Empowered [2] Khai Thien cone.
    // Local z = -0.44 places outer cutting edge at -0.44 + 0.62 = +0.18m ahead of proj center.
    ;(u.uCoreColor!.value as THREE.Color).setHex(0xfff2a8)
    ;(u.uPrimaryColor!.value as THREE.Color).setHex(0xff9a1c)
    ;(u.uEdgeColor!.value as THREE.Color).setHex(0xff3c14)
    mesh.scale.set(0.66, 1.0, 0.62)
    mesh.position.set(0, 0, -0.44)
    mesh.rotation.set(0, 0, Math.PI * 0.5)
  } else {
    // Sleek flat horizontal golden crescent moon blade (~1.21m width) for blade-wave projectiles.
    // Local z = -0.42 places outer cutting edge at -0.42 + 0.60 = +0.18m ahead of proj center.
    ;(u.uCoreColor!.value as THREE.Color).setHex(0xfff8c8)
    ;(u.uPrimaryColor!.value as THREE.Color).setHex(0xffc826)
    ;(u.uEdgeColor!.value as THREE.Color).setHex(0xff7d14)
    mesh.scale.set(0.62, 1.0, 0.6)
    mesh.position.set(0, 0, -0.42)
    mesh.rotation.set(0, 0, 0)
  }
  if (mesh.geometry !== crescentGeo) mesh.geometry = crescentGeo
  if (mesh.material !== mat) mesh.material = mat
}
