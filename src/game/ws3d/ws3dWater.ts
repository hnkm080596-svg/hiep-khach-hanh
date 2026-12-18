// Wandering Sword HD-2D water shaders: crystal-clear Beer-Lambert reflective water, southbound cleft flow, and retro pixel mode.

import * as THREE from 'three'
import type { Ws3dDayNightState } from './ws3dDayNight'
import type { Ws3dElevationField } from './ws3dElevation'
import { freezeWs3dStaticSubtree } from './ws3dMaterialPolicy'
import type { Ws3dSceneManifest } from './ws3dSchema'

export interface Ws3dWaterArea { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }

export interface Ws3dWaterUpdater {
  readonly update: (elapsedSec: number, dayNight: Ws3dDayNightState, wetness?: number, snowAmount?: number) => void
  readonly dispose: () => void
}

export interface Ws3dWaterHandle extends Ws3dWaterUpdater {
  readonly material: THREE.ShaderMaterial
}

export interface Ws3dWaterMaterialOptions {
  readonly bankAxis?: 'x' | 'z'
  readonly bankWidthM?: number
  readonly splatMap?: THREE.Texture | null
  readonly worldWidthM?: number
  readonly worldDepthM?: number
  readonly isEmbeddedMesh?: boolean
  readonly pixelWaterMode?: boolean
  readonly lanternLights?: ReadonlyArray<readonly [number, number, number, number]>
  readonly flowDir?: readonly [number, number]
  readonly depthMap?: THREE.Texture | null
  readonly depthBounds?: THREE.Vector4
  readonly reflectionMap?: THREE.Texture | null
  readonly waterfallPlungePos?: { readonly wx: number; readonly wy: number; readonly wz: number; readonly radiusM: number } | null
}

interface BiomeWaterTuning {
  readonly waveSpeed: number; readonly rippleScale: number; readonly foamBoost: number; readonly selfGlow: number
}

const WATER_TUNING: Readonly<Record<string, BiomeWaterTuning>> = {
  stream: { waveSpeed: 0.72, rippleScale: 1.45, foamBoost: 0.85, selfGlow: 0.0 },
  canal: { waveSpeed: 0.52, rippleScale: 1.25, foamBoost: 0.7, selfGlow: 0.0 },
  river: { waveSpeed: 0.68, rippleScale: 1.35, foamBoost: 0.8, selfGlow: 0.0 },
  lake: { waveSpeed: 0.35, rippleScale: 1.05, foamBoost: 0.5, selfGlow: 0.0 },
  sea: { waveSpeed: 0.62, rippleScale: 1.15, foamBoost: 0.85, selfGlow: 0.0 },
  poison_marsh: { waveSpeed: 0.28, rippleScale: 1.55, foamBoost: 0.45, selfGlow: 0.42 },
  lava: { waveSpeed: 0.22, rippleScale: 1.2, foamBoost: 0.75, selfGlow: 0.92 },
}

const DEFAULT_WATER_TUNING = WATER_TUNING.stream!

const WATER_VERT = /* glsl */ `
varying vec3 vWorldPos;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`

const WATER_FRAG = /* glsl */ `
uniform float uTime;
uniform float uNightFactor;
uniform float uWetness;
uniform float uSnowAmount;
uniform vec3 uDayNightTint;
uniform vec3 uSunDir;
uniform vec3 uSkyColor;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform float uWaveSpeed;
uniform float uRippleScale;
uniform float uFoamBoost;
uniform float uSelfGlow;
uniform float uUseXAxis;
uniform vec2 uFlowDir;
uniform float uBankWidthM;
uniform sampler2D uSplatMap;
uniform vec2 uWorldSize;
uniform float uUseSplatMask;
uniform float uUseEdgeFade;
uniform float uPixelWater;
uniform sampler2D uDepthMap;
uniform vec4 uDepthBounds;
uniform float uUseDepthMap;
uniform sampler2D uReflectionMap;
uniform mat4 uReflectMatrix;
uniform float uHasReflection;
uniform vec2 uResolution;
uniform vec4 uWaterfallPlungePos;
uniform vec4 uLanternLights[4];
varying vec3 vWorldPos;
varying vec2 vUv;

float wBayer4x4(vec2 coord) {
  vec2 c = mod(floor(coord), 4.0); vec2 b0 = mod(c, 2.0); vec2 b1 = floor(c * 0.5);
  return ((2.0 * abs(b0.x - b0.y) + b0.y) * 4.0 + (2.0 * abs(b1.x - b1.y) + b1.y) + 0.5) / 16.0;
}
float wHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.5); return fract(p.x * p.y);
}
float wNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
vec3 wNoiseDeriv(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 du = 6.0 * f * (1.0 - f);
  float a = wHash(i);
  float b = wHash(i + vec2(1.0, 0.0));
  float c = wHash(i + vec2(0.0, 1.0));
  float d = wHash(i + vec2(1.0, 1.0));
  float k1 = b - a;
  float k2 = c - a;
  float k3 = a - b - c + d;
  return vec3(a + k1 * u.x + k2 * u.y + k3 * u.x * u.y, du.x * (k1 + k3 * u.y), du.y * (k2 + k3 * u.x));
}
vec2 waterSplatUv(vec2 xz) {
  return vec2(clamp(xz.x / max(1.0, uWorldSize.x), 0.0, 1.0), 1.0 - clamp(xz.y / max(1.0, uWorldSize.y), 0.0, 1.0));
}
vec3 sampleRippleHeightAndGrad(vec2 xz, float t, float cleftMask) {
  vec2 seaDrift = vec2(0.16, 0.85);
  vec2 baseFlow = length(uFlowDir) > 1e-4 ? normalize(uFlowDir) : (uUseXAxis > 0.5 ? vec2(0.0, -1.0) : vec2(1.0, 0.14));
  vec2 flow = uUseDepthMap > 0.5 ? normalize(mix(seaDrift, baseFlow, cleftMask) + vec2(1e-4, 0.0)) : baseFlow;
  vec2 crossDir = vec2(flow.y, -flow.x);
  float scA = 0.95 * uRippleScale;
  float scB = 2.05 * uRippleScale;
  vec2 pA = xz * scA - flow * (t * uWaveSpeed * 1.15);
  vec2 pB = xz * scB - (flow * 0.86 + crossDir * 0.34) * (t * uWaveSpeed * 0.82);
  vec3 dA1 = wNoiseDeriv(pA);
  vec3 dA2 = wNoiseDeriv(pA * 2.03 + 7.1);
  vec3 dB1 = wNoiseDeriv(pB);
  vec3 dB2 = wNoiseDeriv(pB * 1.97 - 4.3);
  float val = ((dA1.x * 0.62 + dA2.x * 0.38) + (dB1.x * 0.58 + dB2.x * 0.42)) * 0.5;
  vec2 grad = ((dA1.yz * 0.62 + dA2.yz * (0.38 * 2.03)) * scA + (dB1.yz * 0.58 + dB2.yz * (0.42 * 1.97)) * scB) * 0.5;
  return vec3(val, grad.x, grad.y);
}
float sampleRainRings(vec2 xz, float t) {
  vec2 cell = floor(xz * 1.15); vec2 local = fract(xz * 1.15) - 0.5;
  float phase = fract(t * 1.15 + wHash(cell) * 4.3);
  vec2 jitter = (vec2(wHash(cell + 13.7), wHash(cell + 29.1)) - 0.5) * 0.42;
  float d = length(local - jitter); float dr = (d - phase * 0.46) * 24.0;
  return exp(-(dr * dr)) * (1.0 - phase) * sin((d - phase * 0.46) * 42.0);
}

void main() {
  bool isPixW = uPixelWater > 0.5;
  vec2 xz = isPixW ? (floor(vWorldPos.xz * 18.0) / 18.0) : vWorldPos.xz;
  float wTime = isPixW ? (floor(uTime * 10.0) / 10.0) : uTime;
  float wBay = wBayer4x4(floor(vWorldPos.xz * 18.0));
  float edgeAlpha = 1.0; float depth01 = 0.7; float depthM = 1.4; float cleftMask = 0.0;

  if (uUseDepthMap > 0.5) {
    vec2 dUv = (xz - uDepthBounds.xy) / max(vec2(1.0), uDepthBounds.zw);
    float outDist = max(max(-dUv.x, dUv.x - 1.0), max(-dUv.y, dUv.y - 1.0));
    vec4 dSamp = texture2D(uDepthMap, clamp(dUv, 0.0, 1.0));
    float dWide = dSamp.r * 3.2;
    float dFine = dSamp.b * 0.8;
    float dLocal = mix(dFine, dWide, smoothstep(0.55, 0.78, dWide));
    depthM = mix(dLocal, max(dLocal, 2.55), smoothstep(0.0, 0.05, outDist));
    cleftMask = dSamp.g * (1.0 - smoothstep(0.0, 0.02, outDist));
    edgeAlpha = smoothstep(0.0, 0.05, depthM);
    if (edgeAlpha < 0.01) discard;
    depth01 = clamp(depthM / 2.2, 0.0, 1.0);
  } else if (uUseSplatMask > 0.5) {
    float c0 = texture2D(uSplatMap, waterSplatUv(xz)).a;
    float iL = texture2D(uSplatMap, waterSplatUv(xz + vec2(-0.55, 0.0))).a;
    float iR = texture2D(uSplatMap, waterSplatUv(xz + vec2(0.55, 0.0))).a;
    float iU = texture2D(uSplatMap, waterSplatUv(xz + vec2(0.0, -0.55))).a;
    float iD = texture2D(uSplatMap, waterSplatUv(xz + vec2(0.0, 0.55))).a;
    float oD = texture2D(uSplatMap, waterSplatUv(xz + vec2(-0.85, -0.85))).a + texture2D(uSplatMap, waterSplatUv(xz + vec2(0.85, -0.85))).a
             + texture2D(uSplatMap, waterSplatUv(xz + vec2(-0.85, 0.85))).a + texture2D(uSplatMap, waterSplatUv(xz + vec2(0.85, 0.85))).a;
    edgeAlpha = smoothstep(0.22, 0.56, c0 * 0.48 + (iL + iR + iU + iD) * 0.13);
    if (edgeAlpha < 0.01) discard;
    depth01 = smoothstep(0.24, 0.92, (iL + iR + iU + iD + oD) * 0.125);
    depthM = depth01 * 1.8;
  } else if (uUseEdgeFade > 0.5) {
    float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)) * uBankWidthM;
    edgeAlpha = isPixW ? step(wBay, smoothstep(0.0, 0.55, edgeDist)) : smoothstep(0.0, 0.55, edgeDist);
    depth01 = smoothstep(0.05, 1.8, edgeDist);
    depthM = depth01 * 1.8;
  } else {
    depth01 = 0.24 + 0.66 * smoothstep(0.16, 0.84, wNoise(xz * 0.16 + vec2(1.7, -2.3)));
    depthM = depth01 * 1.8;
  }

  vec3 hg = sampleRippleHeightAndGrad(xz, wTime, cleftMask);
  float hC = hg.x;
  float rainRipple = uWetness > 0.05 ? sampleRainRings(xz, wTime) * clamp(uWetness, 0.0, 1.0) : 0.0;
  float normGain = (uUseDepthMap > 0.5 ? 1.55 : 2.1) * 0.09;
  vec3 N = normalize(vec3(-hg.y * normGain + rainRipple * 0.25, 1.0, -hg.z * normGain + rainRipple * 0.25));
  vec3 V = normalize(cameraPosition - vWorldPos + vec3(0.0, 1e-4, 0.0));
  vec3 L = normalize(uSunDir + vec3(0.0, 1e-4, 0.0));

  float snow01 = clamp(uSnowAmount, 0.0, 1.0);
  vec3 shallowEmerald = uUseDepthMap > 0.5 ? mix(uShallowColor * 0.52, vec3(0.11, 0.48, 0.43), 0.62) : uShallowColor;
  vec3 shallowTint = mix(shallowEmerald, vec3(0.68, 0.85, 0.94), snow01 * 0.36);
  float depthBand = isPixW ? (floor(clamp(depth01 * 2.0 + wBay, 0.0, 2.99)) * 0.5) : smoothstep(0.0, 1.0, depth01);
  vec3 beerAbsorb = exp(-depthM * vec3(1.18, 0.36, 0.24));
  vec3 baseCol = uUseDepthMap > 0.5
    ? mix(shallowTint * mix(vec3(0.45), beerAbsorb, 0.72), uDeepColor, smoothstep(0.55, 2.25, depthM))
    : mix(shallowTint, uDeepColor, depthBand);
  vec2 cFlow = length(uFlowDir) > 1e-4 ? normalize(uFlowDir) : vec2(0.0, 1.0);
  float caustA = wNoise(xz * 2.6 - cFlow * (wTime * 0.52) + vec2(0.25 * wTime, 0.0));
  float caustB = wNoise(xz * 3.9 - cFlow * (wTime * 0.38) + vec2(-0.32 * wTime, 0.0));
  float caustic = smoothstep(0.54, 0.86, 1.0 - abs(caustA - caustB) * 2.2) * (1.0 - depth01 * 0.52) * (1.0 - uNightFactor * 0.78);
  if (isPixW) {
    float waveBand = floor(clamp(hC * 3.0, 0.0, 2.99)) * 0.5;
    float pixCaust = step(0.44, caustic);
    baseCol = baseCol * mix(0.86, 1.12, waveBand) + shallowTint * pixCaust * 0.28;
  } else {
    baseCol += shallowTint * caustic * (uUseDepthMap > 0.5 ? 0.20 : 0.26);
  }
  baseCol *= mix(mix(1.0, 0.24, uNightFactor), 1.0, uSelfGlow);

  float ndv = max(dot(N, V), 0.0);
  float schlick = clamp(0.08 + 0.68 * pow(max(1e-4, 1.0 - ndv), 2.0), 0.08, 0.72);
  float fresRaw = uUseDepthMap > 0.5 ? schlick : (pow(max(1e-4, 1.0 - ndv), 3.2) * mix(0.42, 0.50, uNightFactor));
  float fresnel = isPixW ? (floor(clamp(fresRaw * 3.0 + wBay * 0.5, 0.0, 2.0)) * 0.22) : fresRaw;
  vec3 skyReflect = mix(uSkyColor, shallowTint * 1.15, 0.25) * mix(1.0, 0.28, uNightFactor);
  vec3 envReflect = skyReflect;
  if (!isPixW && uHasReflection > 0.5) {
    vec4 reflClip = uReflectMatrix * vec4(vWorldPos, 1.0);
    vec2 baseReflUv = (reflClip.xy / max(0.0001, reflClip.w)) * 0.5 + 0.5;
    vec2 reflUv = clamp(baseReflUv + vec2(N.x * 0.020, N.z * 0.028), vec2(0.002), vec2(0.998));
    vec3 planarCol = texture2D(uReflectionMap, reflUv).rgb * mix(1.0, 0.88, uNightFactor);
    envReflect = mix(skyReflect, planarCol, 0.92);
  }
  float beerAlpha = 1.0 - exp(-depthM * 0.42);
  float seaRamp = uUseDepthMap > 0.5 ? smoothstep(0.95, 2.20, depthM) * 0.34 : 0.0;
  float waterOpacity = uUseDepthMap > 0.5
    ? clamp(mix(beerAlpha + seaRamp, max(beerAlpha + seaRamp, 0.80), uNightFactor * 0.45), 0.0, 0.90)
    : mix(mix(0.28, 0.82, isPixW ? depthBand : smoothstep(0.0, 0.92, depth01)), mix(0.55, 0.92, isPixW ? depthBand : smoothstep(0.0, 0.92, depth01)), uNightFactor);
  float reflWeight = fresnel * 0.72;
  float bodyAlpha = uUseDepthMap > 0.5 ? clamp(waterOpacity + reflWeight * (1.0 - waterOpacity) * 0.92, 0.0, 0.90) : waterOpacity;
  float mirrorRatio = uUseDepthMap > 0.5 ? clamp((reflWeight * 1.25) / max(0.14, bodyAlpha), clamp(fresnel * 1.2, 0.0, 0.88), 0.88) : fresnel;
  vec3 col = mix(baseCol, envReflect, mirrorRatio);

  vec3 H = normalize(L + V);
  float ndh = max(1e-4, dot(N, H));
  float specSharp = pow(ndh, 68.0) * (uUseDepthMap > 0.5 ? 0.78 : 1.05);
  float specSoft = pow(ndh, 16.0) * 0.12;
  float pixWave = hC;
  vec3 pixN = normalize(vec3(-hg.y * 0.216, 1.0, -hg.z * 0.216));
  float pixGlint = step(isPixW ? 0.76 : 0.86, pow(max(1e-4, dot(pixN, H)), 42.0) * (0.65 + 0.55 * pixWave)) * (isPixW ? 0.72 : 0.36);
  float pixShimmer = isPixW ? (step(0.86, wNoise(vec2(xz.x * 1.4, xz.y * 4.6) + vec2(wTime * 0.5, 0.0))) * 0.22) : 0.0;
  vec3 glintTint = mix(vec3(1.0, 0.95, 0.78), vec3(0.76, 0.88, 1.0), uNightFactor);
  float glintAtten = mix(1.0, 0.42, uNightFactor) * mix(1.0, 0.68, clamp(uWetness, 0.0, 1.0));
  float glintEnergy = isPixW ? (pixGlint + pixShimmer) : min(0.88, (specSharp + specSoft + pixGlint) * (0.45 + 0.55 * hC));
  col += glintTint * glintEnergy * glintAtten;

  float shoreBand = uUseDepthMap > 0.5
    ? (smoothstep(0.015, 0.055, depthM) * (1.0 - smoothstep(0.08, 0.19, depthM)))
    : (smoothstep(0.02, 0.15, depth01) * (1.0 - smoothstep(0.16, 0.44, depth01)));
  float foamNoise = shoreBand > 0.002
    ? (wNoise(xz * 3.8 - cFlow * (wTime * 0.85)) * 0.65 + wNoise(xz * 7.4 - cFlow * (wTime * 1.25) + 1.9) * 0.35)
    : 0.0;
  float plungeFoam = 0.0; float plungeCalm = 0.0;
  if (uWaterfallPlungePos.w > 0.01) {
    vec2 pDelta = xz - uWaterfallPlungePos.xz;
    float d2 = dot(pDelta, pDelta);
    if (d2 < (uWaterfallPlungePos.w + 2.5) * (uWaterfallPlungePos.w + 2.5)) {
      plungeCalm = 1.0 - smoothstep(1.2, uWaterfallPlungePos.w, sqrt(d2));
      float southEnv = smoothstep(2.0, 0.25, abs(pDelta.x)) * smoothstep(-1.4, -0.1, pDelta.y) * (1.0 - smoothstep(1.2, 4.3, pDelta.y));
      if (southEnv > 0.002) {
        float sNoise = wNoise(vec2(pDelta.x * 3.1, pDelta.y * 0.85 - wTime * 2.25)) * 0.62 + wNoise(vec2(pDelta.x * 6.4 + 2.1, pDelta.y * 1.75 - wTime * 3.35)) * 0.38;
        plungeFoam = southEnv * smoothstep(0.28, 0.72, sNoise + exp(-d2 * 0.45) * 0.65);
      }
    }
  }
  float foam = shoreBand * smoothstep(0.42, 0.74, foamNoise) * uFoamBoost * 0.65 + plungeFoam * 0.78 + max(0.0, rainRipple) * 0.22;
  float lotusRim = (isPixW && depthBand < 0.99) ? (step(0.72, wNoise(vec2(xz.x * 1.6, xz.y * 5.2) + vec2(wTime * 0.38, 0.0))) * (1.0 - depthBand) * 0.34) : 0.0;
  float foamAmt = isPixW ? (step(wBay, clamp(foam * 1.45 + lotusRim, 0.0, 1.0)) * 0.72) : foam;
  float nightFoam = clamp(foamAmt * mix(1.0, 0.32, uNightFactor), 0.0, 0.78);
  vec3 foamCol = mix(vec3(0.88, 0.94, 0.94), vec3(0.32, 0.44, 0.54), uNightFactor);
  col = mix(col, foamCol, nightFoam);

  float frostBand = 0.0;
  if (snow01 > 0.005) {
    float frostNoise = wNoise(xz * 2.4 + vec2(4.1, -2.7)) * 0.65 + wNoise(xz * 5.8 - vec2(1.9, 3.3)) * 0.35;
    float frostShore = snow01 * (1.0 - smoothstep(0.12, 0.62, depth01)) * smoothstep(0.32, 0.68, frostNoise) * (1.0 - plungeCalm);
    frostBand = isPixW ? step(wBay, frostShore) : frostShore;
    vec3 iceCol = mix(vec3(0.76, 0.89, 0.96), vec3(0.92, 0.97, 1.0), isPixW ? step(0.5, frostNoise) : frostNoise) * mix(1.0, 0.38, uNightFactor);
    col = mix(col, iceCol, frostBand * 0.82);
  }

  vec3 lanternGlow = vec3(0.0);
  float nightLanternGain = smoothstep(0.18, 0.72, uNightFactor);
  if (nightLanternGain > 0.01) {
    for (int i = 0; i < 4; i++) {
      vec4 lt = uLanternLights[i];
      if (lt.w <= 0.01) continue;
      vec3 toLight = lt.xyz - vWorldPos;
      float distSq = dot(toLight, toLight);
      float atten = lt.w / (1.0 + distSq * 0.14);
      vec3 lDir = normalize(toLight + vec3(0.0, 1e-4, 0.0));
      vec3 lHalf = normalize(lDir + V);
      float lSpec = pow(max(1e-4, dot(N, lHalf)), 34.0);
      float lRip = 0.55 + 0.45 * sin(xz.x * 5.2 + xz.y * 4.8 + wTime * 3.1 + float(i) * 1.7);
      float pixLantern = isPixW ? (step(wBay, clamp(lSpec * lRip * 1.85, 0.0, 1.0)) * 0.85) : (step(0.62, lSpec * lRip * 1.45) * 0.55 + lSpec * 0.75);
      lanternGlow += vec3(1.0, 0.66, 0.28) * atten * (0.06 + pixLantern * 0.95);
    }
    lanternGlow = min(lanternGlow * nightLanternGain, vec3(0.92, 0.62, 0.26));
  }

  vec3 litCol = col + lanternGlow;
  float specAlpha = isPixW ? (pixGlint * 0.24) : (specSharp * 0.22);
  float finalAlpha = clamp(bodyAlpha + nightFoam * 0.34 + specAlpha * glintAtten + frostBand * 0.28, 0.0, 0.94) * edgeAlpha;
  gl_FragColor = vec4(litCol, finalAlpha);
}`

function packLanternUniforms(lights?: ReadonlyArray<readonly [number, number, number, number]>): THREE.Vector4[] {
  const out: THREE.Vector4[] = []
  for (let i = 0; i < 4; i += 1) {
    const item = lights?.[i]
    out.push(item ? new THREE.Vector4(item[0], item[1], item[2], item[3]) : new THREE.Vector4(0, 0, 0, 0))
  }
  return out
}

export function createBiomeWaterMaterial(
  waterKind: string, shallowHex = '#88e2d7', deepHex = '#0a4e6b', options: Ws3dWaterMaterialOptions = {},
): Ws3dWaterHandle {
  const tuning = WATER_TUNING[waterKind] ?? DEFAULT_WATER_TUNING
  const deepColor = new THREE.Color(deepHex || '#0a4e6b')
  const shallowColor = new THREE.Color(shallowHex || '#88e2d7')
  const uTime = { value: 0 }; const uNightFactor = { value: 0 }; const uWetness = { value: 0 }; const uSnowAmount = { value: 0 }
  const uDayNightTint = { value: new THREE.Color(0xffffff) }
  const uSunDir = { value: new THREE.Vector3(0.48, 0.53, 0.7).normalize() }
  const uSkyColor = { value: new THREE.Color(0xf9ebd0) }
  const defaultFlow = options.flowDir ?? (options.bankAxis === 'x' ? [0, -1] : [1, 0.14])
  const plunge = options.waterfallPlungePos

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime, uNightFactor, uWetness, uSnowAmount, uDayNightTint, uSunDir, uSkyColor,
      uDeepColor: { value: deepColor }, uShallowColor: { value: shallowColor },
      uWaveSpeed: { value: tuning.waveSpeed }, uRippleScale: { value: tuning.rippleScale },
      uFoamBoost: { value: tuning.foamBoost }, uSelfGlow: { value: tuning.selfGlow },
      uUseXAxis: { value: options.bankAxis === 'x' ? 1.0 : 0.0 },
      uFlowDir: { value: new THREE.Vector2(defaultFlow[0], defaultFlow[1]) },
      uBankWidthM: { value: options.bankWidthM ?? 3.2 },
      uSplatMap: { value: options.splatMap ?? null },
      uWorldSize: { value: new THREE.Vector2(options.worldWidthM ?? 84, options.worldDepthM ?? 64) },
      uUseSplatMask: { value: options.splatMap ? 1.0 : 0.0 },
      uUseEdgeFade: { value: options.isEmbeddedMesh ? 0.0 : 1.0 },
      uPixelWater: { value: options.pixelWaterMode ? 1.0 : 0.0 },
      uDepthMap: { value: options.depthMap ?? null },
      uDepthBounds: { value: options.depthBounds ? options.depthBounds.clone() : new THREE.Vector4(-60, -48, 120, 96) },
      uUseDepthMap: { value: options.depthMap ? 1.0 : 0.0 },
      uReflectionMap: { value: options.reflectionMap ?? null },
      uReflectMatrix: { value: new THREE.Matrix4() },
      uHasReflection: { value: options.reflectionMap ? 1.0 : 0.0 },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uWaterfallPlungePos: { value: plunge ? new THREE.Vector4(plunge.wx, plunge.wy, plunge.wz, plunge.radiusM) : new THREE.Vector4(0, 0, 0, 0) },
      uLanternLights: { value: packLanternUniforms(options.lanternLights) },
    },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
    vertexShader: WATER_VERT, fragmentShader: WATER_FRAG,
  })

  return {
    material,
    update(elapsedSec: number, dayNight: Ws3dDayNightState, wetness = 0, snowAmount = 0) {
      uTime.value = elapsedSec; uNightFactor.value = dayNight.nightFactor
      uWetness.value = wetness; uSnowAmount.value = snowAmount
      uDayNightTint.value.copy(dayNight.tintColor)
      uSunDir.value.copy(dayNight.sunDir)
      uSkyColor.value.copy(dayNight.skyHorizonColor)
    },
    dispose() { material.dispose() },
  }
}

export function updateWaterUniforms(
  handles: readonly Ws3dWaterUpdater[], elapsedSec: number, dayNight: Ws3dDayNightState, wetness = 0, snowAmount = 0,
): void {
  for (const handle of handles) handle.update(elapsedSec, dayNight, wetness, snowAmount)
}

const NOOP_WATER_RAYCAST = (): void => undefined

export function buildWaterSurfaceRipples(
  zoneRoot: THREE.Group, waterAreas: readonly Ws3dWaterArea[], waterSurfaceY: number, disposables: { dispose: () => void }[],
): Ws3dWaterUpdater | null {
  if (waterAreas.length === 0) return null
  const ringCount = Math.min(8, Math.max(2, waterAreas.length))
  const ringGeo = new THREE.RingGeometry(0.18, 0.25, 24); ringGeo.rotateX(-Math.PI / 2)
  disposables.push(ringGeo)
  const rippleGroup = new THREE.Group(); rippleGroup.name = 'WS3D_WaterSurfaceRipples'
  rippleGroup.userData.ws3dHideInReflection = true; rippleGroup.raycast = NOOP_WATER_RAYCAST

  const rings: Array<{ readonly mesh: THREE.Mesh; readonly mat: THREE.MeshBasicMaterial; readonly phase: number; readonly maxScale: number }> = []
  for (let i = 0; i < ringCount; i += 1) {
    const area = waterAreas[Math.floor((i * waterAreas.length) / ringCount) % waterAreas.length]!
    const spanX = Math.max(0.4, area.maxX - area.minX); const spanZ = Math.max(0.4, area.maxZ - area.minZ)
    const mat = new THREE.MeshBasicMaterial({ color: 0xe4f7f4, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true })
    const mesh = new THREE.Mesh(ringGeo, mat)
    mesh.position.set(area.minX + spanX * (0.25 + ((i * 0.37) % 0.5)), waterSurfaceY + 0.02, area.minZ + spanZ * (0.25 + ((i * 0.53) % 0.5)))
    mesh.renderOrder = 3; mesh.userData.ws3dHideInReflection = true; mesh.raycast = NOOP_WATER_RAYCAST
    disposables.push(mat); rippleGroup.add(mesh)
    rings.push({ mesh, mat, phase: (i / ringCount) + 0.13 * (i % 3), maxScale: 1.45 + (i % 3) * 0.35 })
  }
  zoneRoot.add(rippleGroup)
  return {
    update(elapsedSec: number, dayNight: Ws3dDayNightState) {
      const peakAlpha = 0.28 - dayNight.nightFactor * 0.12
      for (const r of rings) {
        const p = (elapsedSec * 0.32 + r.phase) % 1
        const s = 0.4 + p * r.maxScale
        r.mesh.scale.set(s, 1, s)
        r.mat.opacity = Math.sin(p * Math.PI) * peakAlpha
        r.mat.color.copy(dayNight.tintColor).lerp(dayNight.skyHorizonColor, 0.2)
      }
    },
    dispose() { rippleGroup.parent?.remove(rippleGroup) },
  }
}

export function buildBiomeWater(
  zoneRoot: THREE.Group, scene3d: Ws3dSceneManifest | null, elevation: Ws3dElevationField,
  splatTex: THREE.DataTexture, waterHandles: Ws3dWaterUpdater[], disposables: { dispose: () => void }[],
): Ws3dWaterArea[] {
  if (!elevation.hasWater()) return []
  const waterKind = scene3d?.biome.waterKind ?? 'stream'
  if (waterKind === 'none') return []
  const waterHandle = createBiomeWaterMaterial(waterKind, scene3d?.biome.waterTintShallow ?? '#88e2d7', scene3d?.biome.waterTintDeep ?? '#0a4e6b', {
    bankWidthM: 4, splatMap: splatTex, worldWidthM: elevation.worldWidthM, worldDepthM: elevation.worldDepthM,
  })
  const geo = new THREE.PlaneGeometry(elevation.worldWidthM, elevation.worldDepthM); geo.rotateX(-Math.PI / 2)
  const mesh = new THREE.Mesh(geo, waterHandle.material)
  mesh.position.set(elevation.worldWidthM * 0.5, elevation.waterSurfaceY, elevation.worldDepthM * 0.5)
  mesh.renderOrder = 2; mesh.userData.ws3dHideInReflection = true
  freezeWs3dStaticSubtree(mesh)
  disposables.push(geo); waterHandles.push(waterHandle); zoneRoot.add(mesh)
  const areas = elevation.findWaterPoints(28).map((p) => ({ minX: p.wx - 1.2, maxX: p.wx + 1.2, minZ: p.wz - 1.0, maxZ: p.wz + 1.0 }))
  const ripples = buildWaterSurfaceRipples(zoneRoot, areas, elevation.waterSurfaceY, disposables)
  if (ripples) waterHandles.push(ripples)
  return areas
}
