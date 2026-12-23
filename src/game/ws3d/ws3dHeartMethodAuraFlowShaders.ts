// 5-Tier x 15-Archetype Body-Enveloping Flow-Phase ShaderMaterial for all 15 Wuxia v3.4 Heart Method Auras.
// Combines lazy-loaded 256x256 lossless WebP R/G/B/A flow-phase maps with 15 bespoke martial body silhouettes:
//   0 = T1 Co Ban Noi Cong (subtle Dantian waist breath mist)
//   1 = T2 Thien Tong Van Thu (calm golden Zen lotus-bud torso halo)
//   2 = T2 Vo Dang Noi Dan (twin figure-8 jade-cyan Dan circulation)
//   3 = T3 Kim Chung Trao (Golden Temple Bell contour + Sanskrit ward rings)
//   4 = T3 Vo Dang Cuu Duong (warm morning-sun shoulder & spine heat waves)
//   5 = T3 Van Doc Chan Kinh (coiling dark-ink green-violet venom miasma)
//   6 = T3 Huyen Am Tam Phap (6-pointed crystalline frost spikes & chill mist)
//   7 = T3 Thien Nhan Quyet (high-speed diagonal crimson gale-blade slashes)
//   8 = T4 Thieu Lam Cuu Duong (blazing righteous Yang flames + 8-flare Solar Wheel back crest)
//   9 = T4 Thai Cuc Than Cong (orbiting Yin-Yang Twin-Fish upper-back crest)
//  10 = T4 Than Chieu Cong (sacred silver-gold resurrection lotus rays behind head/chest)
//  11 = T5 Dich Can Kinh (12-ray Golden Buddha Mandorla + heavenly vajra pillars)
//  12 = T5 Thuan Duong Vo Cuc (royal purple-gold Wuji immortal nebula + ascending twin plumes)
//  13 = T5 Thai Huyen Than Cong (meteoric vertical star-script sword-intent streams)
//  14 = T5 Bac Minh Than Cong (inward-absorbing sumi-e black-white black-hole vortex)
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
uniform float uArchetype;
uniform float uTier;
uniform vec3 uInkColor;
uniform vec3 uPrimaryColor;
uniform vec3 uAccentColor;
uniform vec3 uReactiveColor;
varying vec2 vUv;

const float PI = 3.14159265;
const float TWO_PI = 6.2831853;
const float EIGHTH_PI = 0.39269908;
const float QUARTER_PI = 0.78539816;

void evaluateArchetypeMask(
  int arch,
  vec2 p,
  float y01,
  float t,
  float speed,
  out float shapeEnv,
  out float crestCond,
  out float crestInk,
  out float inwardFlow
) {
  shapeEnv = 1.0;
  crestCond = 0.0;
  crestInk = 0.0;
  inwardFlow = 0.0;
  float r = length(p);
  float ang = atan(p.y, p.x);

  if (arch == 0) {
    // T1 Co Ban Noi Cong: concentrated gentle Dantian mist around waist/lower chest.
    float dantianDist = length(vec2(p.x / 0.68, (p.y + 0.10) / 0.56));
    float breathWisp = 0.75 + 0.25 * sin(y01 * 7.0 - t * 2.0 + p.x * 3.0);
    shapeEnv = smoothstep(1.0, 0.34, dantianDist) * breathWisp;
  } else if (arch == 1) {
    // T2 Thien Tong Van Thu: symmetrical 3-petal golden Zen lotus-bud behind shoulders.
    float petalW = 0.64 + 0.18 * sin(y01 * PI) + 0.06 * cos(p.x * 7.0);
    float lotus = smoothstep(petalW, petalW - 0.30, abs(p.x)) * smoothstep(0.04, 0.22, y01) * smoothstep(0.96, 0.72, y01);
    float rib = 1.0 - smoothstep(0.015, 0.055, abs(abs(p.x) - petalW * 0.78));
    shapeEnv = lotus;
    crestCond = rib * lotus * 0.55;
  } else if (arch == 2) {
    // T2 Vo Dang Noi Dan: twin figure-8 Dan circulation loops around torso.
    float loopA = abs(p.x - 0.44 * sin(y01 * TWO_PI - t * 1.8));
    float loopB = abs(p.x + 0.44 * sin(y01 * TWO_PI - t * 1.8));
    float band = max(1.0 - smoothstep(0.03, 0.16, loopA), 1.0 - smoothstep(0.03, 0.16, loopB));
    float vTrim = smoothstep(0.06, 0.20, y01) * smoothstep(0.96, 0.80, y01);
    shapeEnv = clamp(0.38 + band * 0.75, 0.0, 1.0) * vTrim;
    crestCond = band * vTrim * 0.72;
  } else if (arch == 3) {
    // T3 Kim Chung Trao: Golden Temple Bell silhouette + horizontal Sanskrit bell rings.
    float bellProfile = mix(0.84, 0.58, smoothstep(0.10, 0.78, y01)) * smoothstep(0.98, 0.82, y01);
    float bellWall = 1.0 - smoothstep(0.02, 0.11, abs(abs(p.x) - bellProfile));
    float bellDome = (1.0 - smoothstep(0.02, 0.09, abs(length(vec2(p.x / 0.60, (y01 - 0.68) / 0.26)) - 1.0))) * step(0.66, y01);
    float ringBand = (1.0 - smoothstep(0.012, 0.036, abs(y01 - 0.24))) + (1.0 - smoothstep(0.012, 0.036, abs(y01 - 0.54)));
    float insideBell = step(abs(p.x), bellProfile + 0.06) * smoothstep(0.04, 0.14, y01) * smoothstep(0.97, 0.86, y01);
    shapeEnv = clamp(insideBell * 0.65 + max(bellWall, bellDome) * 0.95, 0.0, 1.0);
    crestCond = clamp(max(max(bellWall, bellDome), ringBand * insideBell * 0.85), 0.0, 1.0);
    crestInk = max(bellWall, bellDome) * 0.80;
  } else if (arch == 4) {
    // T3 Vo Dang Cuu Duong: warm rounded morning-sun flame waves rising from shoulders.
    float lick = 0.5 + 0.5 * sin(ang * 6.0 - t * 3.4 + y01 * 5.0);
    float flameEnv = smoothstep(0.98, 0.48, r + 0.14 * lick) * smoothstep(0.06, 0.22, y01);
    shapeEnv = flameEnv;
    crestCond = pow(max(1e-4, lick), 1.8) * flameEnv * 0.60;
  } else if (arch == 5) {
    // T3 Van Doc Chan Kinh: heavy sinking/coiling green-violet venom miasma around waist & legs.
    float coil = 0.5 + 0.5 * sin(y01 * 10.0 + t * 2.4 + p.x * 5.0);
    float lowWeight = mix(1.12, 0.68, smoothstep(0.15, 0.92, y01));
    shapeEnv = smoothstep(1.0, 0.42, r / lowWeight) * (0.65 + 0.35 * coil);
    crestInk = (1.0 - coil) * shapeEnv * 0.85;
  } else if (arch == 6) {
    // T3 Huyen Am Tam Phap: 8 crystalline frost spikes radiating from torso + chill mist.
    float spikeWave = pow(max(1e-4, abs(cos(ang * 4.0 + sin(t * 1.1) * 0.18))), 3.2);
    float crystalReach = 0.58 + 0.36 * spikeWave;
    float shard = smoothstep(crystalReach, crystalReach - 0.18, r) * smoothstep(0.30, 0.52, r);
    shapeEnv = clamp(shard + smoothstep(0.76, 0.38, r) * 0.45, 0.0, 1.0);
    crestCond = spikeWave * shard * 0.88;
  } else if (arch == 7) {
    // T3 Thien Nhan Quyet: high-speed diagonal crimson gale-blade slashes (+/- 38 deg).
    float diagA = fract((p.x * 0.78 + p.y * 0.62) * 2.6 - t * speed * 1.8);
    float diagB = fract((-p.x * 0.78 + p.y * 0.62) * 2.6 - t * speed * 1.5 + 0.4);
    float slash = max(1.0 - smoothstep(0.02, 0.12, abs(diagA - 0.5)), 1.0 - smoothstep(0.02, 0.12, abs(diagB - 0.5)));
    shapeEnv = smoothstep(0.98, 0.45, r) * (0.48 + 0.62 * slash);
    crestCond = slash * smoothstep(0.94, 0.42, r) * 0.88;
  } else if (arch == 8) {
    // T4 Thieu Lam Cuu Duong: blazing righteous Yang flames + floating 8-flare Solar Wheel behind upper back.
    vec2 sunP = vec2(p.x, p.y - 0.24);
    float sunR = length(sunP);
    float sunAng = atan(sunP.y, sunP.x);
    float sunRing = 1.0 - smoothstep(0.016, 0.048, abs(sunR - 0.56));
    float sunRays = pow(max(1e-4, 0.5 + 0.5 * cos(sunAng * 8.0 - t * 2.6)), 2.8) * smoothstep(0.48, 0.56, sunR) * smoothstep(0.84, 0.60, sunR);
    float bodyFire = 0.5 + 0.5 * sin(ang * 9.0 - y01 * 8.0 + t * 5.0);
    shapeEnv = clamp(smoothstep(0.98, 0.46, r) * (0.62 + 0.38 * bodyFire) + max(sunRing, sunRays), 0.0, 1.0);
    crestCond = clamp(max(sunRing * 0.95, sunRays * 0.90), 0.0, 1.0);
    crestInk = (1.0 - smoothstep(0.028, 0.068, abs(sunR - 0.56))) * 0.78;
  } else if (arch == 9) {
    // T4 Thai Cuc Than Cong: orbiting Yin-Yang Twin-Fish wheel floating behind upper back (zero floor touch).
    vec2 tcP = vec2(p.x, p.y - 0.18);
    float tcR = length(tcP);
    float tcAng = atan(tcP.y, tcP.x) - t * 1.35;
    float outerWheel = 1.0 - smoothstep(0.015, 0.046, abs(tcR - 0.60));
    float sCurve = 1.0 - smoothstep(0.016, 0.052, abs(tcR * sin(tcAng) - 0.28 * cos(tcAng * 1.0)));
    float fishArcA = (1.0 - smoothstep(0.02, 0.06, abs(tcR - 0.54))) * smoothstep(-0.1, 0.7, sin(tcAng));
    float fishArcB = (1.0 - smoothstep(0.02, 0.06, abs(tcR - 0.54))) * smoothstep(-0.1, 0.7, -sin(tcAng));
    float inWheel = smoothstep(0.64, 0.56, tcR);
    shapeEnv = clamp(smoothstep(0.96, 0.50, r) * 0.62 + outerWheel + inWheel * 0.55, 0.0, 1.0);
    crestCond = clamp(max(outerWheel, max(fishArcA, sCurve * inWheel * 0.82)), 0.0, 1.0);
    crestInk = clamp(max(1.0 - smoothstep(0.028, 0.066, abs(tcR - 0.60)), fishArcB * 0.92), 0.0, 1.0);
  } else if (arch == 10) {
    // T4 Than Chieu Cong: sacred silver-gold 10-petal resurrection lotus halo behind head/shoulders.
    vec2 ltP = vec2(p.x, p.y - 0.20);
    float ltR = length(ltP);
    float ltAng = atan(ltP.y, ltP.x);
    float petalOutline = 0.48 + 0.18 * abs(cos(ltAng * 5.0 + t * 0.8));
    float lotusHalo = 1.0 - smoothstep(0.016, 0.054, abs(ltR - petalOutline));
    float softRays = pow(max(1e-4, 0.5 + 0.5 * cos(ltAng * 10.0)), 2.6) * smoothstep(0.32, 0.78, ltR) * smoothstep(0.96, 0.66, ltR);
    shapeEnv = clamp(smoothstep(0.96, 0.48, r) * 0.58 + lotusHalo + softRays, 0.0, 1.0);
    crestCond = clamp(max(lotusHalo * 0.96, softRays * 0.80), 0.0, 1.0);
  } else if (arch == 11) {
    // T5 Dich Can Kinh: Grandmaster 12-ray Golden Buddha Mandorla + vertical heavenly vajra pillars.
    vec2 bdP = vec2(p.x, p.y - 0.24);
    float bdR = length(bdP);
    float bdAng = atan(bdP.y, bdP.x);
    float mandorlaOuter = 1.0 - smoothstep(0.015, 0.048, abs(bdR - 0.64));
    float mandorlaInner = 1.0 - smoothstep(0.014, 0.042, abs(bdR - 0.46));
    float rays12 = pow(max(1e-4, 0.5 + 0.5 * cos(bdAng * 12.0 - t * 1.4)), 3.0) * smoothstep(0.42, 0.52, bdR) * smoothstep(0.92, 0.66, bdR);
    float pillar = (1.0 - smoothstep(0.02, 0.09, abs(abs(p.x) - 0.56))) * smoothstep(0.04, 0.20, y01) * smoothstep(0.98, 0.80, y01);
    shapeEnv = clamp(smoothstep(1.0, 0.45, r) * 0.72 + max(max(mandorlaOuter, mandorlaInner), max(rays12, pillar)), 0.0, 1.0);
    crestCond = clamp(max(max(mandorlaOuter, mandorlaInner * 0.9), max(rays12 * 0.95, pillar * 0.78)), 0.0, 1.0);
    crestInk = max(1.0 - smoothstep(0.028, 0.068, abs(bdR - 0.64)), 1.0 - smoothstep(0.026, 0.060, abs(bdR - 0.46))) * 0.82;
  } else if (arch == 12) {
    // T5 Thuan Duong Vo Cuc: Royal purple-gold Wuji double-nebula + ascending twin dragon plumes.
    vec2 wjP = vec2(p.x, p.y - 0.20);
    float wjR = length(wjP);
    float wjAng = atan(wjP.y, wjP.x);
    float spiralArmA = 1.0 - smoothstep(0.02, 0.07, abs(wjR - (0.44 + 0.16 * sin(wjAng * 2.0 - t * 2.4))));
    float spiralArmB = 1.0 - smoothstep(0.02, 0.07, abs(wjR - (0.52 + 0.14 * cos(wjAng * 3.0 + t * 2.0))));
    float crownPlume = pow(max(1e-4, 0.5 + 0.5 * cos(p.x * 8.0 - y01 * 5.0 + t * 3.6)), 2.2) * smoothstep(0.35, 0.85, y01) * smoothstep(0.96, 0.50, abs(p.x));
    shapeEnv = clamp(smoothstep(1.0, 0.44, r) * 0.70 + max(max(spiralArmA, spiralArmB), crownPlume), 0.0, 1.0);
    crestCond = clamp(max(max(spiralArmA, spiralArmB * 0.92), crownPlume * 0.85), 0.0, 1.0);
  } else if (arch == 13) {
    // T5 Thai Huyen Than Cong: vertical shooting star-script sword-intent comet streams.
    float laneX = floor((p.x + 1.0) * 6.0);
    float laneCenter = (laneX + 0.5) / 6.0 - 1.0;
    float laneDist = abs(p.x - laneCenter);
    float streakPhase = fract(y01 * 1.4 - t * (1.35 + mod(laneX, 3.0) * 0.35) + laneX * 0.37);
    float swordComet = (1.0 - smoothstep(0.010, 0.042, laneDist)) * exp(-streakPhase * 3.8) * smoothstep(0.96, 0.36, abs(p.x));
    float starHalo = 1.0 - smoothstep(0.016, 0.050, abs(length(vec2(p.x, p.y - 0.18)) - 0.62));
    shapeEnv = clamp(smoothstep(1.0, 0.46, r) * 0.62 + max(swordComet, starHalo), 0.0, 1.0);
    crestCond = clamp(max(swordComet * 1.0, starHalo * 0.82), 0.0, 1.0);
  } else {
    // T5 Bac Minh Than Cong (14): inward-absorbing sumi-e black-white black-hole vortex.
    inwardFlow = 1.0;
    vec2 bmP = vec2(p.x, p.y - 0.08);
    float bmR = length(bmP);
    float bmAng = atan(bmP.y, bmP.x);
    float vortexLog = bmAng * 2.0 + bmR * 5.8 + t * 2.8;
    float armWhite = pow(max(1e-4, 0.5 + 0.5 * cos(vortexLog * 2.0)), 2.4) * smoothstep(0.24, 0.46, bmR) * smoothstep(0.98, 0.68, bmR);
    float darkHorizon = 1.0 - smoothstep(0.018, 0.056, abs(bmR - 0.48));
    shapeEnv = clamp(smoothstep(1.0, 0.42, bmR) * 0.78 + max(armWhite, darkHorizon), 0.0, 1.0);
    crestCond = clamp(armWhite * 0.96, 0.0, 1.0);
    crestInk = clamp(max(darkHorizon * 0.98, (1.0 - armWhite) * smoothstep(0.90, 0.46, bmR) * 0.85), 0.0, 1.0);
  }
}

void main() {
  if (uHasMap < 0.5) discard;
  float y01 = clamp(vUv.y, 0.0, 1.0);
  float t = uPixelSnap > 0.5 ? floor(uTime * 12.0) / 12.0 : uTime;
  float speed = uFlowSpeed * mix(1.0, 1.38, clamp(uReactive01, 0.0, 1.0));
  int arch = int(floor(uArchetype + 0.5));

  vec2 p = vec2((vUv.x - 0.5) * 2.0, (y01 - 0.48) * 2.0);
  float swayAmp = 0.022 + 0.006 * clamp(uTier, 1.0, 5.0);
  float sway = sin(y01 * 5.4 - t * speed * 2.6) * swayAmp * smoothstep(0.06, 0.70, y01);
  float bodyWidthProfile = mix(0.82, 1.04, sin(clamp(y01 * 0.94 + 0.04, 0.0, 1.0) * PI));
  vec2 q = vec2((p.x + sway) / max(0.35, bodyWidthProfile), p.y);
  float rBody = length(q);
  if (rBody > 1.03) discard;

  float shapeEnv;
  float crestCond;
  float crestInk;
  float inwardFlow;
  evaluateArchetypeMask(arch, q, y01, t, speed, shapeEnv, crestCond, crestInk, inwardFlow);

  float cosY = cos(uYawRad);
  float sinY = sin(uYawRad);
  vec2 rotQ = vec2(q.x * cosY - q.y * sinY, q.x * sinY + q.y * cosY);
  vec2 rawUv = rotQ * 0.49 + 0.5;
  if (rawUv.x < 0.0 || rawUv.x > 1.0 || rawUv.y < 0.0 || rawUv.y > 1.0) discard;

  vec2 uv = uPixelSnap > 0.5
    ? (floor(clamp(rawUv, 0.002, 0.998) * 76.0) + 0.5) / 76.0
    : clamp(rawUv, 0.002, 0.998);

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
      fusionBridgeWave = clamp(exp(-fract(t * 1.35 + radU) * 3.6), 0.0, 1.0);
    }
  }

  // Keep pixel-art face and chest razor-sharp in the center while illuminating the bespoke silhouette.
  float innerHeroDist = length(vec2(p.x / 0.36, (p.y + 0.05) / 0.52));
  float heroClearance = mix(0.12, 1.0, smoothstep(0.34, 0.88, innerHeroDist));
  float outerFeather = smoothstep(1.02, 0.72, rBody) * smoothstep(0.0, 0.09, y01) * smoothstep(1.0, 0.88, y01);
  float bodyEnvelope = heroClearance * outerFeather * shapeEnv;

  float mergedRawA = max(max(rawA * 0.78, max(crestCond, crestInk)), fusionBridgeInk);
  float baseAlpha = clamp(mergedRawA * uOpacity * bodyEnvelope, 0.0, 0.92);
  if (baseAlpha <= 0.01) discard;

  float radialDir = inwardFlow > 0.5 ? (rBody * 0.85) : (-y01 * 0.24);
  float d1 = fract(t * speed - flowPhase - radialDir);
  float c1 = exp(-d1 * 5.4) * (1.0 - smoothstep(0.92, 1.0, d1)) + smoothstep(0.92, 1.0, d1) * 0.92;
  float d2 = fract(-t * (speed * 1.28) - flowPhase + 0.5 + radialDir);
  float c2 = exp(-d2 * 7.0) * (1.0 - smoothstep(0.94, 1.0, d2)) + smoothstep(0.94, 1.0, d2) * 0.82;
  float flowWave = clamp(max(max(c1, c2 * 0.88), crestCond * 0.86), 0.0, 1.0);
  if (fusionBridgeCond > conduitMask) {
    flowWave = max(flowWave, fusionBridgeWave);
  }
  float tipGlint = smoothstep(0.62, 0.97, flowWave);
  float finalInkMask = max(max(inkMask * 0.82, crestInk), fusionBridgeInk);
  float finalCondMask = max(max(conduitMask * 0.78, crestCond), fusionBridgeCond);

  vec3 inkCol = uMonochrome > 0.5 ? vec3(0.004, 0.006, 0.009) : uInkColor * 0.18;
  vec3 priCol = uMonochrome > 0.5 ? vec3(0.76, 0.78, 0.80) : uPrimaryColor;
  vec3 accCol = uMonochrome > 0.5 ? vec3(0.92, 0.935, 0.95) : uAccentColor;
  vec3 reactCol = uMonochrome > 0.5 ? vec3(0.97, 0.985, 1.00) : uReactiveColor;

  vec3 qiTint = mix(priCol, accCol, clamp(0.26 + flowWave * 0.60 + crestCond * 0.28, 0.0, 1.0));
  qiTint = mix(qiTint, vec3(0.96, 0.98, 1.0), tipGlint * (uMonochrome > 0.5 ? 0.55 : 0.38));
  qiTint = mix(qiTint, reactCol, clamp(uReactive01 * 0.50 + uPulse01 * 0.45, 0.0, 0.80));

  float tierGain = 0.82 + 0.045 * clamp(uTier, 1.0, 5.0);
  float restBase = (uMonochrome > 0.5 ? 0.24 : 0.32) * tierGain;
  float burst01 = clamp(uReactive01 * 0.70 + uPulse01 * 0.80 + uFusion01 * 0.25, 0.0, 1.0);
  float peakBody = mix(0.76, 1.02, burst01) * min(1.04, tierGain);
  float streamLum = mix(restBase, peakBody, pow(max(1e-4, flowWave), 0.74)) + tipGlint * mix(0.12, 0.24, burst01);
  vec3 conduitRgb = qiTint * min(1.26, streamLum);

  vec3 outRgb = mix(inkCol, conduitRgb, finalCondMask);
  float finalAlpha = clamp(baseAlpha * max(finalInkMask * 0.94, finalCondMask * (0.90 + 0.10 * flowWave)), 0.0, 0.92);
  if (finalAlpha <= 0.01) discard;
  gl_FragColor = vec4(outRgb, finalAlpha);
}
`

/** Builds an upright unit billboard plane for the body-enveloping Heart Method qi shroud. */
export function createHeartBodyShroudGeometry(): THREE.PlaneGeometry {
  return new THREE.PlaneGeometry(1, 1, 1, 1)
}

/** Creates the 5-Tier x 15-Archetype HDR-safe R/G/B/A Flow-Phase ShaderMaterial for body-wrapping Heart Method auras. */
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
      uArchetype: { value: 0 },
      uTier: { value: 1 },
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
