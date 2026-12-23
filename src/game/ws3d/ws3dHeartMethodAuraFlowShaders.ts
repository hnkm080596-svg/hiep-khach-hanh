// Body-enveloping HDR-safe Flow-Phase ShaderMaterial for all 15 Wuxia v3.4 Heart Method Auras.
// Projects dedicated 256x256 lossless WebP R/G/B/A flow-phase maps onto an upright camera-facing
// body shroud enveloping the hero torso, shoulders, and crown (zero flat ground circle):
//   R = dark sumi-e structural ink contour & qi shroud silhouette
//   G = internal qi meridian flow-conduit mask
//   B = continuous 0..1 path-parameterized Flow-Phase (5-tap Nearest pick, zero seam bleed)
//   A = master alpha
// Follows ws3d-vfx-shader-craft: toneMapped=false, center hero clearance, linear HDR rest <= 0.94.

import * as THREE from 'three'

const BODY_SHROUD_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const BODY_SHROUD_FRAG = /* glsl */ `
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

const float TWO_PI = 6.2831853;
const float EIGHTH_PI = 0.39269908;
const float QUARTER_PI = 0.78539816;

void main() {
  if (uHasMap < 0.5) discard;
  float y01 = clamp(vUv.y, 0.0, 1.0);
  float t = uPixelSnap > 0.5 ? floor(uTime * 12.0) / 12.0 : uTime;
  float speed = uFlowSpeed * mix(1.0, 1.38, clamp(uReactive01, 0.0, 1.0));

  // Upright body-hugging qi silhouette: gentle rising sway and shoulder-to-crown taper, zero ground ring.
  vec2 p = vec2((vUv.x - 0.5) * 2.0, (y01 - 0.48) * 2.0);
  float sway = sin(y01 * 5.4 - t * speed * 2.6) * 0.042 * smoothstep(0.06, 0.70, y01);
  float bodyWidthProfile = mix(0.84, 1.05, sin(clamp(y01 * 0.94 + 0.04, 0.0, 1.0) * 3.14159265));
  vec2 q = vec2((p.x + sway) / max(0.35, bodyWidthProfile), p.y);
  float rBody = length(q);
  if (rBody > 1.02) discard;

  float cosY = cos(uYawRad);
  float sinY = sin(uYawRad);
  vec2 rotQ = vec2(q.x * cosY - q.y * sinY, q.x * sinY + q.y * cosY);
  vec2 rawUv = rotQ * 0.49 + 0.5;
  if (rawUv.x < 0.0 || rawUv.x > 1.0 || rawUv.y < 0.0 || rawUv.y > 1.0) discard;

  vec2 uv = uPixelSnap > 0.5
    ? (floor(clamp(rawUv, 0.002, 0.998) * 76.0) + 0.5) / 76.0
    : clamp(rawUv, 0.002, 0.998);

  // 5-tap Nearest-safe supersample picks flowPhase strictly from strongest conduit tap.
  vec2 px = vec2(0.0048, 0.0064);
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

  // Bac Minh x Lang Ba body meridian resonance: 8 radial qi filaments pulsing around the body shroud.
  float fusionBridgeInk = 0.0;
  float fusionBridgeCond = 0.0;
  float fusionBridgeWave = 0.0;
  if (uFusion01 > 0.01) {
    float rNorm = length(q);
    if (rNorm >= 0.42 && rNorm <= 0.94) {
      float ang = atan(q.y, q.x);
      float angWrap = mod(ang + TWO_PI, QUARTER_PI) - EIGHTH_PI;
      float perpDist = abs(angWrap) * max(0.01, rNorm);
      float radialEnv = smoothstep(0.43, 0.50, rNorm) * smoothstep(0.94, 0.82, rNorm);
      float spokeInk = (1.0 - smoothstep(0.018, 0.034, perpDist)) * radialEnv;
      float spokeCond = (1.0 - smoothstep(0.008, 0.020, perpDist)) * radialEnv;
      fusionBridgeInk = clamp(spokeInk * uFusion01, 0.0, 1.0);
      fusionBridgeCond = clamp(spokeCond * uFusion01, 0.0, 1.0);
      float radU = clamp((rNorm - 0.43) / 0.48, 0.0, 1.0);
      fusionBridgeWave = clamp(exp(-fract(t * 1.35 - radU) * 3.6), 0.0, 1.0);
    }
  }

  // Keep center over pixel-art face and torso clear while illuminating the body outline.
  float innerHeroDist = length(vec2(p.x / 0.38, (p.y + 0.04) / 0.54));
  float heroClearance = mix(0.14, 1.0, smoothstep(0.36, 0.90, innerHeroDist));
  float outerFeather = smoothstep(1.01, 0.70, rBody) * smoothstep(0.0, 0.10, y01) * smoothstep(1.0, 0.86, y01);
  float risingWisp = 0.82 + 0.18 * sin(y01 * 9.0 - t * speed * 4.2 + p.x * 3.5);
  float bodyEnvelope = heroClearance * outerFeather * risingWisp;

  float mergedRawA = max(rawA, fusionBridgeInk);
  float baseAlpha = clamp(mergedRawA * uOpacity * bodyEnvelope, 0.0, 0.92);
  if (baseAlpha <= 0.01) discard;

  float d1 = fract(t * speed - flowPhase + y01 * 0.22);
  float c1 = exp(-d1 * 5.6) * (1.0 - smoothstep(0.92, 1.0, d1)) + smoothstep(0.92, 1.0, d1) * 0.92;
  float d2 = fract(-t * (speed * 1.30) - flowPhase + 0.5 - y01 * 0.18);
  float c2 = exp(-d2 * 7.2) * (1.0 - smoothstep(0.94, 1.0, d2)) + smoothstep(0.94, 1.0, d2) * 0.82;
  float flowWave = clamp(max(c1, c2 * 0.88), 0.0, 1.0);
  if (fusionBridgeCond > conduitMask) {
    flowWave = max(flowWave, fusionBridgeWave);
  }
  float tipGlint = smoothstep(0.62, 0.97, flowWave);
  float finalInkMask = max(inkMask, fusionBridgeInk);
  float finalCondMask = max(conduitMask, fusionBridgeCond);

  vec3 inkCol = uMonochrome > 0.5 ? vec3(0.004, 0.006, 0.009) : uInkColor * 0.18;
  vec3 priCol = uMonochrome > 0.5 ? vec3(0.76, 0.78, 0.80) : uPrimaryColor;
  vec3 accCol = uMonochrome > 0.5 ? vec3(0.92, 0.935, 0.95) : uAccentColor;
  vec3 reactCol = uMonochrome > 0.5 ? vec3(0.97, 0.985, 1.00) : uReactiveColor;

  vec3 qiTint = mix(priCol, accCol, clamp(0.28 + flowWave * 0.62 + tipGlint * 0.25, 0.0, 1.0));
  qiTint = mix(qiTint, vec3(0.96, 0.98, 1.0), tipGlint * (uMonochrome > 0.5 ? 0.55 : 0.42));
  qiTint = mix(qiTint, reactCol, clamp(uReactive01 * 0.50 + uPulse01 * 0.45, 0.0, 0.80));

  float restBase = uMonochrome > 0.5 ? 0.24 : 0.34;
  float burst01 = clamp(uReactive01 * 0.70 + uPulse01 * 0.80 + uFusion01 * 0.25, 0.0, 1.0);
  float peakBody = mix(0.78, 1.02, burst01);
  float streamLum = mix(restBase, peakBody, pow(max(1e-4, flowWave), 0.74)) + tipGlint * mix(0.14, 0.26, burst01);
  vec3 conduitRgb = qiTint * min(1.28, streamLum);

  vec3 outRgb = mix(inkCol, conduitRgb, finalCondMask);
  float finalAlpha = clamp(baseAlpha * max(finalInkMask * 0.92, finalCondMask * (0.90 + 0.10 * flowWave)), 0.0, 0.92);
  if (finalAlpha <= 0.01) discard;
  gl_FragColor = vec4(outRgb, finalAlpha);
}
`

/** Builds an upright unit billboard plane for the body-enveloping Heart Method qi shroud. */
export function createHeartBodyShroudGeometry(): THREE.PlaneGeometry {
  return new THREE.PlaneGeometry(1, 1, 1, 1)
}

/** Creates the HDR-safe R/G/B/A Flow-Phase ShaderMaterial for body-wrapping Heart Method auras. */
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
    vertexShader: BODY_SHROUD_VERT,
    fragmentShader: BODY_SHROUD_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.NormalBlending,
    toneMapped: false,
  })
}
