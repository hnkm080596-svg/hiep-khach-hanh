// Wave 5C HDR-safe Flow-Phase ShaderMaterial for all 15 bespoke WC3-inspired Heart Method Auras.
// Renders dedicated 256x256 lossless WebP R/G/B/A flow-phase maps:
//   R = crisp dark sumi-e structural ink outline & silhouette base
//   G = internal qi meridian flow-conduit mask
//   B = continuous 0..1 path-parameterized Flow-Phase (zero linear phase-seam bleed via 5-tap Nearest pick)
//   A = crisp master alpha
// Plus procedural 8-conduit radial bridge ignition when uFusion01 > 0 (Bac Minh x Lang Ba hidden synergy).
// Follows ws3d-vfx-shader-craft: toneMapped=false, linear HDR rest <= 0.94, tight comet tips <= 1.28.

import * as THREE from 'three'

const HEART_AURA_GROUND_SEGMENTS = 12
const CLIFF_FADE_START_M = 1.25
const CLIFF_FADE_SPAN_M = 0.85

const FLOW_SEAL_VERT = /* glsl */ `
attribute float aCliffAlpha;
varying vec2 vUv;
varying float vCliffAlpha;
void main() {
  vUv = uv;
  vCliffAlpha = aCliffAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const FLOW_SEAL_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uTime;
uniform float uOpacity;
uniform float uReactive01;
uniform float uPulse01;
uniform float uFlowSpeed;
uniform float uPixelSnap;
uniform float uMonochrome;
uniform float uFusion01;
uniform float uYawRad;
uniform vec3 uInkColor;
uniform vec3 uPrimaryColor;
uniform vec3 uAccentColor;
uniform vec3 uReactiveColor;
varying vec2 vUv;
varying float vCliffAlpha;

const float TWO_PI = 6.2831853;
const float EIGHTH_PI = 0.39269908;
const float QUARTER_PI = 0.78539816;

void main() {
  if (uHasMap < 0.5) discard;
  vec2 centered = vec2(vUv.x - 0.5, (1.0 - vUv.y) - 0.5);
  float cosY = cos(uYawRad);
  float sinY = sin(uYawRad);
  vec2 rawUv = vec2(
    centered.x * cosY - centered.y * sinY,
    centered.x * sinY + centered.y * cosY
  ) + 0.5;
  if (rawUv.x < 0.0 || rawUv.x > 1.0 || rawUv.y < 0.0 || rawUv.y > 1.0) discard;
  vec2 uv = uPixelSnap > 0.5
    ? (floor(clamp(rawUv, 0.002, 0.998) * 76.0) + 0.5) / 76.0
    : clamp(rawUv, 0.002, 0.998);
  float t = uPixelSnap > 0.5 ? floor(uTime * 12.0) / 12.0 : uTime;

  // Lightweight 5-tap Nearest-safe supersample prevents horizontal line dropout under 23.09 deg camera
  // while picking flowPhase strictly from the strongest conduit tap (zero 0..1 phase seam bleed).
  vec2 px = vec2(0.0046, 0.0074);
  vec4 s0 = texture2D(uMap, uv);
  vec4 s1 = texture2D(uMap, clamp(uv + vec2(0.0, px.y), 0.002, 0.998));
  vec4 s2 = texture2D(uMap, clamp(uv - vec2(0.0, px.y), 0.002, 0.998));
  vec4 s3 = texture2D(uMap, clamp(uv + vec2(px.x, 0.0), 0.002, 0.998));
  vec4 s4 = texture2D(uMap, clamp(uv - vec2(px.x, 0.0), 0.002, 0.998));

  float rawA = max(s0.a, max(max(s1.a, s2.a), max(s3.a, s4.a)) * 0.88);
  float inkMask = clamp(max(s0.r, max(max(s1.r, s2.r), max(s3.r, s4.r)) * 0.92), 0.0, 1.0);
  float conduitMask = s0.g;
  float flowPhase = s0.b;
  if (s1.g > conduitMask) { conduitMask = s1.g; flowPhase = s1.b; }
  if (s2.g > conduitMask) { conduitMask = s2.g; flowPhase = s2.b; }
  if (s3.g > conduitMask) { conduitMask = s3.g; flowPhase = s3.b; }
  if (s4.g > conduitMask) { conduitMask = s4.g; flowPhase = s4.b; }
  conduitMask = smoothstep(0.05, 0.68, clamp(conduitMask, 0.0, 1.0));

  // Hidden Bac Minh x Lang Ba Fusion: ignite 8 luminous radial bridge conduits across the r=0.50 seam!
  float fusionBridgeInk = 0.0;
  float fusionBridgeCond = 0.0;
  float fusionBridgeWave = 0.0;
  if (uFusion01 > 0.01) {
    vec2 p = uv * 2.0 - 1.0;
    float rNorm = length(p);
    if (rNorm >= 0.425 && rNorm <= 0.600) {
      float ang = atan(p.y, p.x);
      // Zero at k*PI/4 + PI/8 so all 8 radial bridges lock directly onto Lang Ba octagon corners & Bac Minh clasps.
      float angWrap = mod(ang + TWO_PI, QUARTER_PI) - EIGHTH_PI;
      float perpDist = abs(angWrap) * max(0.01, rNorm);
      float radialEnv = smoothstep(0.432, 0.458, rNorm) * smoothstep(0.594, 0.562, rNorm);
      float spokeInk = (1.0 - smoothstep(0.018, 0.032, perpDist)) * radialEnv;
      float spokeCond = (1.0 - smoothstep(0.008, 0.018, perpDist)) * radialEnv;
      float seamRingInk = 1.0 - smoothstep(0.015, 0.028, abs(rNorm - 0.505));
      float seamRingCond = 1.0 - smoothstep(0.007, 0.016, abs(rNorm - 0.505));
      float nodeDist = length(vec2(rNorm - 0.505, perpDist));
      float nodeInk = 1.0 - smoothstep(0.028, 0.044, nodeDist);
      float nodeCond = 1.0 - smoothstep(0.016, 0.030, nodeDist);
      fusionBridgeInk = clamp(max(max(spokeInk, seamRingInk * 0.94), nodeInk) * uFusion01, 0.0, 1.0);
      fusionBridgeCond = clamp(max(max(spokeCond, seamRingCond * 0.92), nodeCond) * uFusion01, 0.0, 1.0);
      float radU = clamp((rNorm - 0.438) / 0.145, 0.0, 1.0);
      float bWaveA = exp(-fract(t * 1.35 - radU) * 3.6);
      float bWaveB = exp(-fract(-t * 1.05 - (ang / TWO_PI + 1.0)) * 5.0);
      fusionBridgeWave = clamp(max(max(bWaveA, bWaveB * 0.88), nodeCond * 0.92), 0.0, 1.0);
    }
  }

  float mergedRawA = max(rawA, fusionBridgeInk);
  float baseAlpha = clamp(mergedRawA * uOpacity * vCliffAlpha, 0.0, 1.0);
  if (baseAlpha <= 0.01) discard;

  float speed = uFlowSpeed * mix(1.0, 1.38, clamp(uReactive01, 0.0, 1.0));
  float d1 = fract(t * speed - flowPhase);
  float c1 = exp(-d1 * 5.6) * (1.0 - smoothstep(0.92, 1.0, d1)) + smoothstep(0.92, 1.0, d1) * 0.92;
  float d2 = fract(-t * (speed * 1.30) - flowPhase + 0.5);
  float c2 = exp(-d2 * 7.2) * (1.0 - smoothstep(0.94, 1.0, d2)) + smoothstep(0.94, 1.0, d2) * 0.82;
  float flowWave = clamp(max(c1, c2 * 0.88), 0.0, 1.0);
  if (fusionBridgeCond > conduitMask) {
    flowWave = max(flowWave, fusionBridgeWave);
  }
  float tipGlint = smoothstep(0.62, 0.97, flowWave);
  float finalInkMask = max(inkMask, fusionBridgeInk);
  float finalCondMask = max(conduitMask, fusionBridgeCond);

  // True linear HDR colors: pitch-dark sumi-e ink outline vs vivid racing qi light streams (<=0.94 rest, <=1.32 reactive).
  vec3 inkCol = uMonochrome > 0.5 ? vec3(0.004, 0.006, 0.009) : uInkColor * 0.18;
  vec3 priCol = uMonochrome > 0.5 ? vec3(0.76, 0.78, 0.80) : uPrimaryColor;
  vec3 accCol = uMonochrome > 0.5 ? vec3(0.92, 0.935, 0.95) : uAccentColor;
  vec3 reactCol = uMonochrome > 0.5 ? vec3(0.97, 0.985, 1.00) : uReactiveColor;

  vec3 qiTint = mix(priCol, accCol, clamp(0.28 + flowWave * 0.62 + tipGlint * 0.25, 0.0, 1.0));
  qiTint = mix(qiTint, vec3(0.96, 0.98, 1.0), tipGlint * (uMonochrome > 0.5 ? 0.55 : 0.42));
  qiTint = mix(qiTint, reactCol, clamp(uReactive01 * 0.50 + uPulse01 * 0.45, 0.0, 0.80));

  float restBase = uMonochrome > 0.5 ? 0.24 : 0.34;
  float burst01 = clamp(uReactive01 * 0.70 + uPulse01 * 0.80 + uFusion01 * 0.25, 0.0, 1.0);
  float peakBody = mix(0.78, 1.04, burst01);
  float streamLum = mix(restBase, peakBody, pow(max(1e-4, flowWave), 0.74)) + tipGlint * mix(0.16, 0.28, burst01);
  vec3 conduitRgb = qiTint * min(1.32, streamLum);

  vec3 outRgb = mix(inkCol, conduitRgb, finalCondMask);
  float finalAlpha = clamp(baseAlpha * max(finalInkMask * 0.98, finalCondMask * (0.92 + 0.08 * flowWave)), 0.0, 0.98);
  if (finalAlpha <= 0.01) discard;
  gl_FragColor = vec4(outRgb, finalAlpha);
}
`

/** Builds a subdivided terrain-conformable unit ground plane with cliff-fade attribute. */
export function createHeartFlowGroundGeometry(): {
  readonly geometry: THREE.PlaneGeometry
  readonly cliffAttr: THREE.BufferAttribute
} {
  const geometry = new THREE.PlaneGeometry(1, 1, HEART_AURA_GROUND_SEGMENTS, HEART_AURA_GROUND_SEGMENTS)
  const cliffAttr = new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').count).fill(1), 1)
  geometry.setAttribute('aCliffAlpha', cliffAttr)
  return { geometry, cliffAttr }
}

/** Conforms the subdivided ground seal mesh cleanly onto arbitrary terrain heights around the Hero. */
export function conformHeartFlowGroundGeometry(input: {
  readonly geometry: THREE.PlaneGeometry
  readonly cliffAttr: THREE.BufferAttribute
  readonly mesh: THREE.Mesh
  readonly wx: number
  readonly wz: number
  readonly diamM: number
  readonly yawRad?: number
  readonly liftM: number
  readonly groundHeightFn?: (wx: number, wz: number) => number
}): void {
  const heightFn = input.groundHeightFn
  const rawBase = heightFn ? heightFn(input.wx, input.wz) : 0
  const baseY = Number.isFinite(rawBase) ? rawBase : 0
  const pos = input.geometry.getAttribute('position') as THREE.BufferAttribute
  const yaw = input.yawRad ?? 0
  const cosR = Math.cos(yaw)
  const sinR = Math.sin(yaw)
  const cols = HEART_AURA_GROUND_SEGMENTS + 1
  for (let i = 0; i < pos.count; i += 1) {
    const lx = ((i % cols) / HEART_AURA_GROUND_SEGMENTS - 0.5) * input.diamM
    const lz = (Math.floor(i / cols) / HEART_AURA_GROUND_SEGMENTS - 0.5) * input.diamM
    const rx = lx * cosR + lz * sinR
    const rz = -lx * sinR + lz * cosR
    const rawH = heightFn ? heightFn(input.wx + rx, input.wz + rz) : baseY
    const delta = Number.isFinite(rawH) ? rawH - baseY : 0
    const absD = Math.abs(delta)
    const fade = absD <= CLIFF_FADE_START_M ? 1 : Math.max(0, 1 - (absD - CLIFF_FADE_START_M) / CLIFF_FADE_SPAN_M)
    pos.setXYZ(i, rx, Math.max(-1.2, Math.min(1.6, delta)) + input.liftM, rz)
    input.cliffAttr.setX(i, fade)
  }
  pos.needsUpdate = true
  input.cliffAttr.needsUpdate = true
  input.mesh.position.set(0, 0, 0)
}

/** Creates the Wave 5C WC3-inspired R/G/B/A Flow-Phase ShaderMaterial for ground heart method auras. */
export function createHeartFlowSealShaderMaterial(fallbackTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex },
      uHasMap: { value: 0 },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uReactive01: { value: 0 },
      uPulse01: { value: 0 },
      uFlowSpeed: { value: 0.68 },
      uPixelSnap: { value: 0 },
      uMonochrome: { value: 0 },
      uFusion01: { value: 0 },
      uYawRad: { value: 0 },
      uInkColor: { value: new THREE.Color(0x0c0f14) },
      uPrimaryColor: { value: new THREE.Color(0xd49a34) },
      uAccentColor: { value: new THREE.Color(0xffe6a8) },
      uReactiveColor: { value: new THREE.Color(0xfff4c8) },
    },
    vertexShader: FLOW_SEAL_VERT,
    fragmentShader: FLOW_SEAL_FRAG,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.NormalBlending,
    toneMapped: false,
  })
}
