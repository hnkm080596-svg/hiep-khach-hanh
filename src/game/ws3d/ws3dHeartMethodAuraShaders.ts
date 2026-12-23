// HDR-safe Wandering Sword / Thuy Mac surge and spiral wind-line shaders for Heart Method auras.
// Follows ws3d-vfx-shader-craft: toneMapped=false, fwidth() antialiasing on samples:0, <0.95 rest RGB.

import * as THREE from 'three'

const TWO_PI = Math.PI * 2

const SURGE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const SURGE_FRAG = /* glsl */ `
uniform float uTime;
uniform float uPulse01;
uniform float uReactive01;
uniform float uSteppedArc;
uniform float uHdrPeak;
uniform float uPixelSnap;
uniform vec3 uAccentColor;
uniform vec3 uReactiveColor;
varying vec2 vUv;

void main() {
  vec2 rawP = vUv * 2.0 - 1.0;
  float rRaw = length(rawP);
  if (rRaw > 0.98) discard;
  float r = uPixelSnap > 0.5 ? (floor(rRaw * 34.0) + 0.5) / 34.0 : rRaw;
  float ang = atan(rawP.y, rawP.x);
  float t = uPixelSnap > 0.5 ? floor(uTime * 12.0) / 12.0 : uTime;
  float fw = clamp(fwidth(rRaw) * 2.0, 0.01, 0.08);

  float waveR = mix(0.26, 0.92, clamp(1.0 - uPulse01, 0.0, 1.0));
  float ring = exp(-pow(max(1e-4, abs(r - waveR) / max(0.055, fw * 1.4)), 2.0)) * uPulse01;

  float qStep = floor(t * 24.0);
  float jag = uSteppedArc > 0.5 ? sin(ang * 9.0 + qStep * 1.73) * 0.045 * max(uPulse01, uReactive01) : 0.0;
  float activeEdge = abs(r - clamp(0.76 + jag, 0.55, 0.92));
  float arcBand = exp(-pow(max(1e-4, activeEdge / max(0.04, fw * 1.25)), 2.0)) * uReactive01 * 0.68;
  if (uSteppedArc > 0.5) {
    arcBand *= 0.65 + 0.35 * sin(qStep * 3.1 + ang * 5.0);
  }

  float centerClear = mix(0.24, 1.0, smoothstep(0.20, 0.58, rRaw));
  float energy = (ring * 1.05 + arcBand * 0.74) * smoothstep(0.98, 0.82, r) * centerClear;
  if (energy < 0.006) discard;
  vec3 rgb = mix(uAccentColor, uReactiveColor, clamp(uPulse01 + 0.35, 0.0, 1.0)) * (energy * uHdrPeak);
  gl_FragColor = vec4(rgb, clamp(energy, 0.0, 0.94));
}`

const RIBBON_VERT = /* glsl */ `
uniform float uTime;
uniform float uWaveSign;
uniform float uPixelSnap;
varying vec2 vUv;
void main() {
  vUv = uv;
  float t = uPixelSnap > 0.5 ? floor(uTime * 12.0) / 12.0 : uTime;
  vec3 pos = position;
  float edgeLock = sin(uv.x * 3.14159265);
  pos.y += sin(uv.x * 6.2831853 + t * 2.4 * uWaveSign) * 0.026 * edgeLock;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}`

const RIBBON_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uTime;
uniform float uScrollSpeed;
uniform float uOpacity;
uniform float uReactive01;
uniform float uPixelSnap;
uniform vec3 uInkColor;
uniform vec3 uPrimaryColor;
uniform vec3 uAccentColor;
varying vec2 vUv;

void main() {
  float t = uPixelSnap > 0.5 ? floor(uTime * 12.0) / 12.0 : uTime;
  float u = uPixelSnap > 0.5 ? (floor(vUv.x * 40.0) + 0.5) / 40.0 : vUv.x;
  float v = uPixelSnap > 0.5 ? (floor(vUv.y * 12.0) + 0.5) / 12.0 : vUv.y;

  float endFeather = smoothstep(0.0, 0.18, u) * smoothstep(1.0, 0.82, u);
  float edgeDist = abs(v - 0.5) * 2.0;
  float fw = clamp(fwidth(vUv.y) * 2.0, 0.02, 0.35);
  float silkCore = 1.0 - smoothstep(max(0.14, 0.48 - fw), 0.88, edgeDist);
  float scrollU = abs(fract((u * 1.25 + t * uScrollSpeed) * 0.5) * 2.0 - 1.0);
  vec4 tex = uHasMap > 0.5 ? texture2D(uMap, vec2(scrollU, v)) : vec4(0.9, 0.96, 0.95, 0.8);
  float silkTex = uHasMap > 0.5
    ? clamp(max(tex.a, dot(tex.rgb, vec3(0.3, 0.59, 0.11))), 0.22, 1.0)
    : (0.62 + 0.32 * sin(scrollU * 6.2831853));

  float alpha = clamp(endFeather * silkCore * silkTex * uOpacity, 0.0, 0.90);
  if (alpha < 0.008) discard;
  vec3 coreCol = mix(uPrimaryColor, uAccentColor, clamp(silkCore * 0.88, 0.0, 1.0));
  coreCol = mix(uInkColor * 0.35 + coreCol * 0.65, coreCol, clamp(silkCore * 1.1, 0.0, 1.0));
  float hdrGain = mix(0.86, 1.12, clamp(uReactive01, 0.0, 1.0));
  gl_FragColor = vec4(coreCol * (alpha * hdrGain), alpha);
}`

export interface HeartHelicalRibbonParams {
  readonly radiusM: number
  readonly arcSpanRad: number
  readonly yStartM: number
  readonly yEndM: number
  readonly waveAmpM: number
  readonly ribbonHeightM: number
}

/** Builds a tapered helical WS wind-line spiral geometry ascending around the Hero. */
export function createHeartAuraRibbonGeometry(params: HeartHelicalRibbonParams): THREE.BufferGeometry {
  const uSegs = 40
  const vSegs = 4
  const stride = vSegs + 1
  const positions = new Float32Array((uSegs + 1) * stride * 3)
  const uvs = new Float32Array((uSegs + 1) * stride * 2)
  const indices: number[] = []

  let pIdx = 0
  let tIdx = 0
  for (let iu = 0; iu <= uSegs; iu += 1) {
    const u = iu / uSegs
    const ang = (u - 0.5) * params.arcSpanRad
    const radialScale = params.radiusM * (0.94 + 0.14 * u)
    const x = Math.sin(ang) * radialScale
    const z = Math.cos(ang) * radialScale
    const yc = params.yStartM + (params.yEndM - params.yStartM) * u + Math.sin(u * TWO_PI) * params.waveAmpM
    const hLocal = params.ribbonHeightM * (0.24 + 0.76 * Math.sin(u * Math.PI))
    for (let iv = 0; iv <= vSegs; iv += 1) {
      const v = iv / vSegs
      positions[pIdx++] = x
      positions[pIdx++] = yc + (v - 0.5) * hLocal
      positions[pIdx++] = z
      uvs[tIdx++] = u
      uvs[tIdx++] = 1 - v
    }
  }

  for (let iu = 0; iu < uSegs; iu += 1) {
    for (let iv = 0; iv < vSegs; iv += 1) {
      const a = iu * stride + iv
      const b = (iu + 1) * stride + iv
      const c = (iu + 1) * stride + (iv + 1)
      const d = iu * stride + (iv + 1)
      indices.push(a, b, d, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/** Creates an HDR-selective radial surge & stepped micro-arc ShaderMaterial. */
export function createHeartSurgeShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulse01: { value: 0 },
      uReactive01: { value: 0 },
      uSteppedArc: { value: 0 },
      uHdrPeak: { value: 1.45 },
      uPixelSnap: { value: 0 },
      uAccentColor: { value: new THREE.Color(0xffe48f) },
      uReactiveColor: { value: new THREE.Color(0xfff5cc) },
    },
    vertexShader: SURGE_VERT,
    fragmentShader: SURGE_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
}

/** Creates an orbiting luminous WS spiral wind-line ShaderMaterial. */
export function createHeartRibbonShaderMaterial(fallbackTex: THREE.Texture, scrollSpeed: number, waveSign: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex },
      uHasMap: { value: 0 },
      uTime: { value: 0 },
      uScrollSpeed: { value: scrollSpeed },
      uWaveSign: { value: waveSign },
      uOpacity: { value: 0 },
      uReactive01: { value: 0 },
      uPixelSnap: { value: 0 },
      uInkColor: { value: new THREE.Color(0x161c1a) },
      uPrimaryColor: { value: new THREE.Color(0x8354b8) },
      uAccentColor: { value: new THREE.Color(0xf5cf7a) },
    },
    vertexShader: RIBBON_VERT,
    fragmentShader: RIBBON_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
}
