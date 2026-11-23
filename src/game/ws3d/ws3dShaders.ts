// Wandering Sword HD-2D shader suite: Bayer dither fade, wetness, night emissive, cloud shadows, and 4-channel terrain splat.

import * as THREE from 'three'
import type { ActiveWeatherKind } from './ws3dAtmosphere'
import type { Ws3dDayNightState } from './ws3dDayNight'

export interface Ws3dShaderUniforms {
  readonly uTime: { value: number }
  readonly uWetness: { value: number }
  readonly uNightGlow: { value: number }
  readonly uCloudOffset: { value: THREE.Vector2 }
  readonly uWindStrength: { value: number }
  readonly uWindDir: { value: THREE.Vector2 }
  readonly uCloudStrength: { value: number }
}

export interface Ws3dArchShaderOptions {
  readonly foliageSway?: number
  readonly hasEmissiveMap?: boolean
}

export interface Ws3dTerrainShaderParams {
  readonly splatTex: THREE.Texture | null
  readonly dirtTex: THREE.Texture | null
  readonly flagstoneTex: THREE.Texture | null
  readonly pebbleTex: THREE.Texture | null
  readonly worldW: number
  readonly worldD: number
  readonly groundRepeatM: number
}

const BAYER_GLSL_HELPER = /* glsl */ `
float wsBayer4x4(vec2 coord) {
  vec2 c = mod(floor(coord), 4.0);
  int idx = int(c.y) * 4 + int(c.x);
  if (idx == 0) return 0.0;
  if (idx == 1) return 8.0;
  if (idx == 2) return 2.0;
  if (idx == 3) return 10.0;
  if (idx == 4) return 12.0;
  if (idx == 5) return 4.0;
  if (idx == 6) return 14.0;
  if (idx == 7) return 6.0;
  if (idx == 8) return 3.0;
  if (idx == 9) return 11.0;
  if (idx == 10) return 1.0;
  if (idx == 11) return 9.0;
  if (idx == 12) return 15.0;
  if (idx == 13) return 7.0;
  if (idx == 14) return 13.0;
  return 5.0;
}
`

const CLOUD_NOISE_GLSL_HELPER = /* glsl */ `
float wsHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float wsValueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(wsHash21(i), wsHash21(i + vec2(1.0, 0.0)), u.x),
    mix(wsHash21(i + vec2(0.0, 1.0)), wsHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float wsCloudShadowField(vec2 worldXZ, vec2 cloudOffset) {
  vec2 p = worldXZ * 0.042 + cloudOffset * 0.042;
  float n = wsValueNoise(p) * 0.58;
  n += wsValueNoise(p * 2.13 + vec2(7.3, -4.1)) * 0.28;
  n += wsValueNoise(p * 4.27 + vec2(-3.7, 9.2)) * 0.14;
  return smoothstep(0.42, 0.72, n);
}
`

export function createWs3dShaderUniforms(windStrength = 0.5, windAngleRad = 0.25): Ws3dShaderUniforms {
  return {
    uTime: { value: 0 },
    uWetness: { value: 0 },
    uNightGlow: { value: 0.14 },
    uCloudOffset: { value: new THREE.Vector2(0, 0) },
    uWindStrength: { value: windStrength },
    uWindDir: { value: new THREE.Vector2(Math.cos(windAngleRad), Math.sin(windAngleRad)) },
    uCloudStrength: { value: 1.0 },
  }
}

export function updateWs3dShaderUniforms(
  uniforms: Ws3dShaderUniforms,
  dtSec: number,
  elapsedSec: number,
  dayNight: Ws3dDayNightState,
  effectiveWeather: ActiveWeatherKind,
  windStrength: number,
  windAngleRad: number,
): void {
  uniforms.uTime.value = elapsedSec
  uniforms.uWindStrength.value = windStrength
  uniforms.uWindDir.value.set(Math.cos(windAngleRad), Math.sin(windAngleRad))

  const targetWet = effectiveWeather === 'rain' ? 0.92 : effectiveWeather === 'mist' ? 0.28 : 0.0
  const wetBlend = Math.min(1, Math.max(0.02, dtSec * (targetWet > uniforms.uWetness.value ? 0.85 : 0.35)))
  uniforms.uWetness.value += (targetWet - uniforms.uWetness.value) * wetBlend

  const glowRamp = Math.max(0, Math.min(1, (dayNight.nightFactor - 0.25) / 0.42))
  uniforms.uNightGlow.value = 0.12 + glowRamp * 2.15

  const cloudDrift = Math.max(0.35, windStrength * 1.15)
  uniforms.uCloudOffset.value.set(
    elapsedSec * cloudDrift * 0.92,
    elapsedSec * cloudDrift * 0.38,
  )
  const dayFactor = Math.max(0, 1 - dayNight.nightFactor * 1.35)
  const weatherAtten = effectiveWeather === 'rain' ? 0.25 : effectiveWeather === 'mist' ? 0.5 : 1.0
  uniforms.uCloudStrength.value = dayFactor * weatherAtten
}

export function applyWsArchShader(
  mat: THREE.MeshStandardMaterial,
  sharedUniforms: Ws3dShaderUniforms,
  fadeUniform: { value: number } | null = null,
  options: Ws3dArchShaderOptions = {},
): void {
  const swayAmp = options.foliageSway ?? 0
  const hasSway = swayAmp > 0.001
  const hasFade = Boolean(fadeUniform)
  const hasEmissive = options.hasEmissiveMap ?? Boolean(mat.emissiveMap)
  const cacheKey = `ws3d_arch_v2_f${hasFade ? 1 : 0}_s${hasSway ? swayAmp.toFixed(2) : '0'}_e${hasEmissive ? 1 : 0}`

  mat.customProgramCacheKey = () => cacheKey
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime
    shader.uniforms.uWetness = sharedUniforms.uWetness
    shader.uniforms.uNightGlow = sharedUniforms.uNightGlow
    shader.uniforms.uWindStrength = sharedUniforms.uWindStrength
    shader.uniforms.uWindDir = sharedUniforms.uWindDir
    if (fadeUniform) shader.uniforms.uFadeAlpha = fadeUniform

    if (hasSway) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWindStrength;\nuniform vec2 uWindDir;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float wsWindMask = clamp(uWindStrength, 0.0, 2.0) * smoothstep(0.08, 0.92, max(0.0, position.y));
vec2 wsSampleXZ = (modelMatrix * vec4(position, 1.0)).xz;
#ifdef USE_INSTANCING
wsSampleXZ += instanceMatrix[3].xz;
#endif
float wsPhase = uTime * 1.8 + wsSampleXZ.x * 0.62 + wsSampleXZ.y * 0.51;
float wsWave = sin(wsPhase) * ${swayAmp.toFixed(3)} * wsWindMask;
transformed.x += wsWave * uWindDir.x;
transformed.z += wsWave * uWindDir.y;`,
        )
    }

    const fragHeader = [
      'uniform float uWetness;',
      'uniform float uNightGlow;',
      hasFade ? 'uniform float uFadeAlpha;' : '',
      hasFade ? BAYER_GLSL_HELPER : '',
    ]
      .filter(Boolean)
      .join('\n')

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${fragHeader}`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
${hasFade ? 'if (uFadeAlpha < 0.995) { float wsThreshold = (wsBayer4x4(gl_FragCoord.xy) + 0.5) / 16.0; if (uFadeAlpha <= wsThreshold) discard; }' : ''}
diffuseColor.rgb *= mix(1.0, 0.78, clamp(uWetness, 0.0, 1.0));`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.64), clamp(uWetness, 0.0, 1.0));`,
      )

    if (hasEmissive) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance *= uNightGlow;`,
      )
    }
  }
  mat.needsUpdate = true
}

export function applyWsTerrainShader(
  mat: THREE.MeshStandardMaterial,
  params: Ws3dTerrainShaderParams,
  sharedUniforms: Ws3dShaderUniforms,
): void {
  const hasSplat = Boolean(params.splatTex)
  const hasDirt = Boolean(params.dirtTex)
  const hasFlagstone = Boolean(params.flagstoneTex)
  const hasPebble = Boolean(params.pebbleTex)
  const cacheKey = `ws3d_terrain_v3_s${hasSplat ? 1 : 0}_d${hasDirt ? 1 : 0}_f${hasFlagstone ? 1 : 0}_p${hasPebble ? 1 : 0}`

  mat.customProgramCacheKey = () => cacheKey
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWetness = sharedUniforms.uWetness
    shader.uniforms.uCloudOffset = sharedUniforms.uCloudOffset
    shader.uniforms.uCloudStrength = sharedUniforms.uCloudStrength
    if (hasSplat) {
      shader.uniforms.uSplatMap = { value: params.splatTex }
      shader.uniforms.uDirtTex = { value: params.dirtTex ?? params.splatTex }
      shader.uniforms.uFlagstoneTex = { value: params.flagstoneTex ?? params.splatTex }
      shader.uniforms.uPebbleTex = { value: params.pebbleTex ?? params.splatTex }
      shader.uniforms.uWorldSize = { value: new THREE.Vector2(params.worldW, params.worldD) }
      shader.uniforms.uGroundRepeatM = { value: params.groundRepeatM }
      shader.uniforms.uHasDirt = { value: hasDirt ? 1.0 : 0.0 }
      shader.uniforms.uHasFlagstone = { value: hasFlagstone ? 1.0 : 0.0 }
      shader.uniforms.uHasPebble = { value: hasPebble ? 1.0 : 0.0 }
    }

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldXZPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorldXZPos = (modelMatrix * vec4(position, 1.0)).xyz;')

    const splatDecls = hasSplat
      ? `uniform sampler2D uSplatMap;
uniform sampler2D uDirtTex;
uniform sampler2D uFlagstoneTex;
uniform sampler2D uPebbleTex;
uniform vec2 uWorldSize;
uniform float uGroundRepeatM;
uniform float uHasDirt;
uniform float uHasFlagstone;
uniform float uHasPebble;`
      : ''

    const mapFragmentBody = hasSplat
      ? `vec2 pxXZ = floor(vWorldXZPos.xz * 32.0) / 32.0;
vec2 sUv = vec2(clamp(pxXZ.x / uWorldSize.x, 0.0, 1.0), 1.0 - clamp(pxXZ.y / uWorldSize.y, 0.0, 1.0));
vec4 splat = texture2D(uSplatMap, sUv);
vec2 tileUv = pxXZ / max(0.5, uGroundRepeatM);
vec3 cGrass = texture2D(map, tileUv).rgb;
vec3 cDirt = uHasDirt > 0.5 ? texture2D(uDirtTex, tileUv).rgb : cGrass * 0.85;
vec3 cFlag = uHasFlagstone > 0.5 ? texture2D(uFlagstoneTex, tileUv).rgb : cDirt;
float sumW = max(0.001, splat.r + splat.g + splat.b);
vec3 blended = (cGrass * splat.r + cDirt * splat.g + cFlag * splat.b) / sumW;
float damp = smoothstep(0.14, 0.68, splat.a);
if (uHasPebble > 0.5 && damp > 0.01) {
  vec3 cPebble = texture2D(uPebbleTex, pxXZ / max(0.5, uGroundRepeatM * 0.85)).rgb;
  blended = mix(blended, cPebble, damp * 0.94);
}
float cloudCover = wsCloudShadowField(pxXZ, uCloudOffset) * clamp(uCloudStrength, 0.0, 1.0);
vec3 wsGroundHarmony = mix(vec3(1.0), vec3(1.03, 0.96, 0.84), 0.16);
diffuseColor.rgb *= blended * wsGroundHarmony * mix(1.0, 0.66, damp) * mix(1.0, 0.80, cloudCover) * mix(1.0, 0.79, clamp(uWetness, 0.0, 1.0));`
      : `#include <map_fragment>
float cloudCover = wsCloudShadowField(vWorldXZPos.xz, uCloudOffset) * clamp(uCloudStrength, 0.0, 1.0);
diffuseColor.rgb *= mix(vec3(1.0), vec3(1.03, 0.96, 0.84), 0.16) * mix(1.0, 0.80, cloudCover) * mix(1.0, 0.79, clamp(uWetness, 0.0, 1.0));`

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uWetness;
uniform vec2 uCloudOffset;
uniform float uCloudStrength;
${splatDecls}
varying vec3 vWorldXZPos;
${CLOUD_NOISE_GLSL_HELPER}`,
      )
      .replace('#include <map_fragment>', mapFragmentBody)
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.72), clamp(uWetness, 0.0, 1.0));`,
      )
  }
  mat.needsUpdate = true
}
