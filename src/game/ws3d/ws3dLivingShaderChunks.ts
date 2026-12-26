// Reusable GLSL chunks for WS3D living-world wind, hero grass bend, quantized 4-season hue remap, Bayer/smooth splat terrain, and waterfalls.

export const BAYER_GLSL_HELPER = /* glsl */ `
float wsBayer4x4(vec2 coord) {
  vec2 c = mod(floor(coord), 4.0);
  vec2 b0 = mod(c, 2.0);
  vec2 b1 = floor(c * 0.5);
  float l0 = 2.0 * abs(b0.x - b0.y) + b0.y;
  float l1 = 2.0 * abs(b1.x - b1.y) + b1.y;
  return l0 * 4.0 + l1;
}
float wsWorldBayer(vec2 worldXZ, float ppm) {
  return (wsBayer4x4(floor(worldXZ * ppm)) + 0.5) / 16.0;
}
`

export const VALUE_NOISE_GLSL_HELPER = /* glsl */ `
float wsHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float wsValueNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(wsHash21(i), wsHash21(i + vec2(1.0, 0.0)), u.x), mix(wsHash21(i + vec2(0.0, 1.0)), wsHash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float wsNoise3D(vec3 p) {
  return wsValueNoise(p.xz + vec2(p.y * 0.73, -p.y * 0.41));
}
float wsMeadowPatchField(vec2 worldXZ) {
  float macro = wsValueNoise(worldXZ * 0.085 + vec2(8.0, -3.0));
  float meso = wsValueNoise(worldXZ * 0.21 + vec2(2.1, 5.6));
  float micro = wsValueNoise(worldXZ * 0.47 + vec2(3.1, -4.7));
  return macro * 0.22 + meso * 0.52 + micro * 0.26;
}
`

export const CLOUD_NOISE_GLSL_HELPER = /* glsl */ `
${VALUE_NOISE_GLSL_HELPER}
float wsCloudShadowField(vec2 worldXZ, vec2 cloudOffset) {
  vec2 p = worldXZ * 0.042 + cloudOffset * 0.042;
  float n = wsValueNoise(p) * 0.58 + wsValueNoise(p * 2.13 + vec2(7.3, -4.1)) * 0.28 + wsValueNoise(p * 4.27 + vec2(-3.7, 9.2)) * 0.14;
  return smoothstep(0.42, 0.72, n);
}
`

export const SNOW_SHELTER_GLSL_HELPER = /* glsl */ `
float wsComputeShelterMask(vec3 p) {
  float s = 0.0;
  for (int i = 0; i < 4; i++) {
    if (uShelterBoxMin[i].w > 0.5) {
      vec3 bMin = uShelterBoxMin[i].xyz; vec3 bMax = uShelterBoxMax[i].xyz;
      float f = max(0.08, uShelterBoxMax[i].w);
      vec3 edgeIn = min(p - bMin, bMax - p);
      float m = clamp(min(edgeIn.x, edgeIn.z) / f, 0.0, 1.0) * step(bMin.y, p.y) * clamp((bMax.y - p.y) / 0.12, 0.0, 1.0);
      s = max(s, m);
    }
  }
  return s;
}
`

export const SEASON_COLOR_GLSL_HELPER = /* glsl */ `
vec3 wsNormSwatch(vec3 targetLinear, float gain) {
  return targetLinear * (gain / max(0.08, dot(targetLinear, vec3(0.2126, 0.7152, 0.0722))));
}
vec3 wsClampMapped(vec3 mapped) {
  float maxC = max(mapped.r, max(mapped.g, mapped.b));
  return maxC > 0.86 ? (mapped * (0.86 / maxC)) : mapped;
}
vec3 wsRemapHue(vec3 src, vec3 targetLinear, float gain) {
  float srcLuma = max(0.008, dot(src, vec3(0.2126, 0.7152, 0.0722)));
  return wsClampMapped(wsNormSwatch(targetLinear, gain) * srcLuma);
}
vec3 wsSelectSeasonColor(vec3 sp, vec3 su, vec3 au, vec3 wi, vec4 w, float wSum, bool pix, float bay) {
  vec4 wn = w / wSum;
  if (!pix) return sp * wn.x + su * wn.y + au * wn.z + wi * wn.w;
  if (bay < wn.x) return sp;
  if (bay < wn.x + wn.y) return su;
  if (bay < wn.x + wn.y + wn.z) return au;
  return wi;
}
vec3 wsApplySeasonalMeadow(vec3 baseCol, vec2 worldXZ, float bankAccent) {
  vec4 w = uSeasonWeights;
  bool wsPixMode = uEnableFourSeasons > 0.5 && uSmoothGround < 0.5;
  vec2 wsPxXZ = wsPixMode ? (floor(worldXZ * 16.0) / 16.0) : worldXZ;
  float srcLuma = max(0.008, dot(baseCol, vec3(0.2126, 0.7152, 0.0722)));
  float bankMask = clamp(bankAccent, 0.0, 1.0);
  vec3 spCol = baseCol; vec3 suCol = baseCol; vec3 auCol = baseCol; vec3 wiCol = baseCol;
  if (w.x > 0.001) {
    float sunN = wsValueNoise(wsPxXZ * 0.09 + vec2(2.3, -5.1)) * 0.62 + wsValueNoise(wsPxXZ * 0.23 - vec2(6.4, 1.8)) * 0.38;
    float sunMask = smoothstep(0.42, 0.78, sunN) * 0.55;
    vec3 spSw = mix(wsNormSwatch(vec3(0.21, 0.27, 0.075), 0.96), wsNormSwatch(vec3(0.29, 0.36, 0.095), 1.02), sunMask);
    spCol = mix(baseCol, wsClampMapped(spSw * srcLuma), 0.56);
  }
  if (w.y + w.z > 0.001) {
    float goldN = wsValueNoise(wsPxXZ * 0.14 + vec2(3.1, -2.4)) * 0.65 + wsValueNoise(wsPxXZ * 0.34 - vec2(5.2, 4.1)) * 0.35;
    float goldBand = smoothstep(0.28, 0.72, goldN);
    if (w.y > 0.001) {
      vec3 suGreen = wsNormSwatch(vec3(0.42, 0.34, 0.085), 1.00);
      vec3 suMid = wsNormSwatch(vec3(0.60, 0.44, 0.090), 1.03);
      vec3 suGold = wsNormSwatch(vec3(0.74, 0.50, 0.095), 1.06);
      vec3 suSw = goldBand < 0.5 ? mix(suGreen, suMid, goldBand * 2.0) : mix(suMid, suGold, (goldBand - 0.5) * 2.0);
      suSw = mix(suSw, wsNormSwatch(vec3(0.46, 0.34, 0.085), 0.98), bankMask * 0.36);
      suCol = mix(baseCol, wsClampMapped(suSw * srcLuma), 0.76);
    }
    if (w.z > 0.001) {
      vec3 auSoilLo = wsNormSwatch(vec3(0.22, 0.18, 0.095), 0.94);
      vec3 auSoilMid = wsNormSwatch(vec3(0.30, 0.23, 0.110), 0.98);
      vec3 auSoilDry = wsNormSwatch(vec3(0.36, 0.26, 0.120), 1.02);
      vec3 auSw = goldBand < 0.5 ? mix(auSoilLo, auSoilMid, goldBand * 2.0) : mix(auSoilMid, auSoilDry, (goldBand - 0.5) * 2.0);
      auSw = mix(auSw, wsNormSwatch(vec3(0.24, 0.16, 0.080), 0.92), bankMask * 0.36);
      auCol = wsClampMapped(auSw * srcLuma);
    }
  }
  if (w.w > 0.001) {
    wiCol = mix(wsRemapHue(baseCol, vec3(0.26, 0.34, 0.29), 0.92), baseCol * vec3(0.84, 0.92, 0.96), wsPixMode ? 0.22 : 0.35);
  }
  return wsSelectSeasonColor(spCol, suCol, auCol, wiCol, w, max(0.001, w.x + w.y + w.z + w.w), false, 0.5);
}
`

export const WORLD_NORMAL_VERTEX_CHUNK = /* glsl */ `
#include <defaultnormal_vertex>
vec3 wsObjNormal = objectNormal;
#ifdef USE_INSTANCING
  wsObjNormal = mat3( instanceMatrix ) * wsObjNormal;
#endif
vWorldNormal = normalize( mat3( modelMatrix ) * wsObjNormal + vec3( 0.0, 1e-4, 0.0 ) );
`

const WIND_DISPLACE_GLSL = /* glsl */ `
float wsSafeH = max(0.15, uSwayHeightM);
float wsRawNormH = clamp((position.y - uSwayMinY) / wsSafeH, 0.0, 1.0);
float wsNormH = uInvertWindHeight > 0.5 ? (1.0 - wsRawNormH) : wsRawNormH;
float wsHMask = smoothstep(0.08, 1.0, wsNormH);
float wsBendCurve = wsHMask * wsHMask * (0.25 + 0.75 * wsNormH);
float wsWind = clamp(uWindStrength, 0.0, 2.5);
float wsTrunkGate = smoothstep(0.06, 0.24, wsWind);
float wsAmp = uSwayAmp * wsWind;
// Tier 1: zero-DC rolling breeze gently swaying upper trunks and boughs during gusts.
float wsGustPhase = dot(wsWorldPos.xz, uWindDir) * 0.16 - uTime * 1.65;
float wsGust = 0.72 * sin(wsGustPhase) + 0.28 * sin(wsGustPhase * 1.87 + 1.17);
float wsBoughLag = sin(uTime * 1.25 + wsWorldPos.x * 0.38 - wsWorldPos.z * 0.33) * 0.38;
vec2 wsCrossWind = vec2(-uWindDir.y, uWindDir.x);
float wsTier1Amp = wsAmp * wsBendCurve * wsTrunkGate;
float wsTier1Main = (wsGust * 1.15 + wsBoughLag * 0.42) * wsTier1Amp;
float wsTier1Side = (wsBoughLag * 0.48 + sin(wsGustPhase * 0.76 + 0.8) * 0.26) * wsTier1Amp;
// Tier 2: gentle upper-canopy leaf tip flutter (whisper-subtle in calm air, graceful ~6-15px at gust peak).
float wsUpperMask = smoothstep(0.35, 0.94, wsNormH);
float wsRadialDist = length(position.xz);
float wsRadialWeight = clamp(0.28 + smoothstep(0.18, 1.55, wsRadialDist) * 0.92, 0.0, 1.20);
float wsLeafPhaseA = uTime * 2.65 + wsWorldPos.x * 1.65 + wsWorldPos.z * 1.42 + position.y * 1.15;
float wsLeafPhaseB = uTime * 4.10 - wsWorldPos.x * 2.15 + wsWorldPos.z * 1.92 - position.y * 0.88;
float wsFlutter = sin(wsLeafPhaseA) * 0.62 + sin(wsLeafPhaseB) * 0.38;
float wsCrossFlutter = cos(wsLeafPhaseA * 0.84 + 1.4) * 0.58 + sin(wsLeafPhaseB * 1.12) * 0.42;
float wsTier2Amp = wsAmp * wsUpperMask * wsRadialWeight * (0.85 + 0.25 * abs(wsGust));
wsDisp.x += wsTier1Main * uWindDir.x + wsTier1Side * wsCrossWind.x
          + (wsFlutter * 1.05 * uWindDir.x + wsCrossFlutter * 0.65 * wsCrossWind.x) * wsTier2Amp;
wsDisp.z += wsTier1Main * uWindDir.y + wsTier1Side * wsCrossWind.y
          + (wsFlutter * 1.05 * uWindDir.y + wsCrossFlutter * 0.65 * wsCrossWind.y) * wsTier2Amp;
wsDisp.y += (wsCrossFlutter * 0.24 * wsTier2Amp) - abs(wsTier1Main) * 0.06;
`

const HERO_SPRING_BEND_GLSL = /* glsl */ `
vec4 wsPivotLocal = vec4( 0.0, 0.0, 0.0, 1.0 );
#ifdef USE_BATCHING
  wsPivotLocal = batchingMatrix * wsPivotLocal;
#endif
#ifdef USE_INSTANCING
  wsPivotLocal = instanceMatrix * wsPivotLocal;
#endif
vec3 wsPivot = ( modelMatrix * wsPivotLocal ).xyz;
float wsWitherScale = mix( 1.0, 0.34, clamp( uGrassWither, 0.0, 1.0 ) * clamp( uSeasonWeights.z + uSeasonWeights.w, 0.0, 1.0 ) );
float wsHeightAboveRoot = max( 0.0, wsWorldPos.y - wsPivot.y );
wsWorldPos.y = wsPivot.y + ( wsWorldPos.y - wsPivot.y ) * wsWitherScale;
wsDisp *= wsWitherScale;
float wsPartSeasonGate = clamp( uSeasonWeights.x + uSeasonWeights.y + uSeasonWeights.z, 0.0, 1.0 );
float wsWakeWin = uWakeParams.w > 0.5
  ? ( 1.0 - smoothstep( max( 0.0, uWakeParams.w - 1.5 ), uWakeParams.w, max( abs( wsWorldPos.x - uWakeParams.x ), abs( wsWorldPos.z - uWakeParams.y ) ) ) )
  : 0.0;
vec4 wsWakeSample = texture2D( uWakeMap, wsWorldPos.xz * uWakeParams.z );
float wsWakeMag = wsWakeSample.b * wsWakeWin;
vec2 wsWakeRawDir = wsWakeSample.rg * 2.0 - 1.0;
float wsCenterHash = fract( sin( dot( floor( wsWorldPos.xz * 8.0 + 0.5 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
vec2 wsFallbackMove = length( uHeroPush.xy ) > 1e-4 ? normalize( uHeroPush.xy ) : vec2( 0.0, 1.0 );
vec2 wsFallbackSide = vec2( -wsFallbackMove.y, wsFallbackMove.x ) * ( wsCenterHash > 0.5 ? 1.0 : -1.0 );
vec2 wsPartDir = length( wsWakeRawDir ) >= 0.15 ? normalize( wsWakeRawDir ) : normalize( wsFallbackSide + wsFallbackMove * 0.25 );
vec2 wsToTuft = wsPivot.xz - uHeroPos.xz;
float wsHeroDy = abs( wsPivot.y - uHeroPos.y );
float wsDistXZ = length( wsToTuft );
float wsPushRadius = 0.62 + clamp( uHeroPush.w, 0.0, 2.0 ) * 0.35;
float wsLivePush = 0.0;
vec2 wsLiveDir = wsPartDir;
if ( uHeroPush.z > 0.05 && wsDistXZ < wsPushRadius && wsHeroDy < 2.4 ) {
  float wsRadial = ( 1.0 - smoothstep( 0.08, wsPushRadius, wsDistXZ ) ) * ( 1.0 - smoothstep( 1.2, 2.4, wsHeroDy ) );
  vec2 wsRadialDir = wsDistXZ > 1e-4 ? ( wsToTuft / wsDistXZ ) : wsFallbackSide;
  vec2 wsMoveDir = length( uHeroPush.xy ) > 1e-4 ? normalize( uHeroPush.xy ) : wsRadialDir;
  wsLiveDir = normalize( mix( wsRadialDir, wsMoveDir, 0.38 * clamp( uHeroPush.z, 0.0, 1.0 ) ) + vec2( 1e-4, 0.0 ) );
  wsLivePush = wsRadial * clamp( clamp( uHeroPush.z, 0.0, 1.5 ) * 0.55 + clamp( uHeroPush.w, 0.0, 2.0 ) * 0.25, 0.0, 1.08 );
}
float wsCombinedPush = max( wsWakeMag * 1.02, wsLivePush );
if ( wsCombinedPush > 0.005 && wsPartSeasonGate > 0.005 ) {
  vec2 wsBendDir = normalize( mix( wsPartDir, wsLiveDir, clamp( wsLivePush / max( wsCombinedPush, 1e-4 ), 0.0, 1.0 ) ) + vec2( 1e-4, 0.0 ) );
  float wsH = max( 0.05, wsHeightAboveRoot * wsWitherScale );
  float wsPushMag = clamp( wsCombinedPush, 0.0, 1.12 ) * wsHMask * wsPartSeasonGate;
  wsDisp.x += wsBendDir.x * ( sin( wsPushMag ) * wsH );
  wsDisp.z += wsBendDir.y * ( sin( wsPushMag ) * wsH );
  wsDisp.y -= ( 1.0 - cos( wsPushMag ) ) * wsH;
}
`

export function buildLivingVertexProjectChunk(options: {
  readonly hasSway: boolean; readonly isInteractiveGrass: boolean; readonly emitWorldPosVarying: boolean
  readonly emitNormHVarying?: boolean
}): string {
  const swayCode = options.hasSway ? WIND_DISPLACE_GLSL : ''
  const heroCode = options.hasSway && options.isInteractiveGrass ? HERO_SPRING_BEND_GLSL : ''
  const emitParts: string[] = []
  if (options.emitWorldPosVarying) emitParts.push('vWsWorldPos = wsWorldPos.xyz;')
  if (options.emitNormHVarying) emitParts.push('vWsNormH = clamp( ( position.y - uBoundsMinY ) / max( 0.15, uBoundsSpanY ), 0.0, 1.0 );')
  const emitVarying = emitParts.join('\n')
  return /* glsl */ `
vec4 wsLocalPos = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  wsLocalPos = batchingMatrix * wsLocalPos;
#endif
#ifdef USE_INSTANCING
  wsLocalPos = instanceMatrix * wsLocalPos;
#endif
vec4 wsWorldPos = modelMatrix * wsLocalPos;
vec3 wsDisp = vec3( 0.0 );
${swayCode}
${heroCode}
wsWorldPos.xyz += wsDisp;
${emitVarying}
vec4 mvPosition = viewMatrix * wsWorldPos;
gl_Position = projectionMatrix * mvPosition;
`
}

export const LIVING_WORLDPOS_VERTEX_CHUNK = /* glsl */ `
#include <worldpos_vertex>
#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
  worldPosition.xyz = wsWorldPos.xyz;
#endif
`

const FOLIAGE_MASK_PREAMBLE_GLSL = /* glsl */ `
vec3 wsSrc = diffuseColor.rgb; bool wsPixFol = uSmoothGround < 0.5;
vec2 wsPxXZ = wsPixFol ? (floor(vWsWorldPos.xz * 16.0) / 16.0) : vWsWorldPos.xz;
float wsFolBay = wsWorldBayer(wsPxXZ, 16.0);
float wsLuma = dot(wsSrc, vec3(0.2126, 0.7152, 0.0722));
float wsGreenness = clamp((wsSrc.g - max(wsSrc.r, wsSrc.b) * 0.82) / max(wsLuma, 0.03), 0.0, 1.0);
float wsLeafMask = wsPixFol ? step(0.12, wsGreenness) : smoothstep(0.05, 0.26, wsGreenness);
float wsPetalSig = min(wsSrc.r, wsSrc.b * 1.15) - wsSrc.g * 0.78;
float wsPetalMask = wsPixFol ? (step(0.07, wsPetalSig) * step(0.12, wsLuma)) : (smoothstep(0.02, 0.16, wsPetalSig) * smoothstep(0.08, 0.24, wsLuma));
float wsWarmSig = (wsSrc.r - wsSrc.b * 1.55) / max(wsLuma, 0.03);
float wsWarmLeafMask = wsPixFol
  ? (step(0.45, wsWarmSig) * step(0.048, wsLuma) * step(0.24, vWsNormH))
  : (smoothstep(0.32, 0.58, wsWarmSig) * smoothstep(0.035, 0.075, wsLuma) * smoothstep(0.18, 0.30, vWsNormH));
float wsSeasonLeafMask = max(wsLeafMask, wsWarmLeafMask);
float wsCanopyMask = max(wsSeasonLeafMask, wsPetalMask);
`

const FOLIAGE_FOUR_SEASON_GLSL = /* glsl */ `
${FOLIAGE_MASK_PREAMBLE_GLSL}
if (uEnableFourSeasons > 0.5) {
  vec4 wsW = uSeasonWeights; float wsWSum = max(0.001, wsW.x + wsW.y + wsW.z + wsW.w);
  vec3 wsLeafQ = wsPixFol ? (floor(vWsWorldPos * 4.0) / 4.0) : vWsWorldPos;
  float wsPatchRaw = wsValueNoise(wsLeafQ.xz * 0.36 + vec2(wsLeafQ.y * 0.48, 2.7));
  float wsPatch = wsPixFol ? (floor(clamp(wsPatchRaw * 3.0, 0.0, 2.99)) * 0.5) : wsPatchRaw;
  if (uSeasonKind > 3.5) {
    diffuseColor.rgb = mix(wsSrc, wsApplySeasonalMeadow(wsSrc, wsPxXZ, 0.0), wsLeafMask);
  } else if (uSeasonKind > 0.5) {
    bool wsIsBlossom = uSeasonKind > 2.5;
    bool wsIsGold = !wsIsBlossom && uSeasonKind > 1.5;
    vec3 wsSpringCol = wsSrc; vec3 wsSummerCol = wsSrc; vec3 wsAutumnCol = wsSrc; vec3 wsWinterCol = wsSrc;
    if (wsW.x > 0.001) {
      if (wsIsBlossom) {
        vec3 wsBlossomSw = mix(wsNormSwatch(vec3(0.88, 0.34, 0.52), 1.12), wsNormSwatch(vec3(0.92, 0.78, 0.84), 1.10), wsPixFol ? step(0.5, wsPatch) : smoothstep(0.45, 0.82, wsPatch));
        float wsBloomMix = wsPixFol ? max(wsPetalMask, step(0.45, wsPatch)) : max(wsPetalMask, smoothstep(0.38, 0.72, wsPatch) * 0.78);
        wsSpringCol = mix(wsRemapHue(wsSrc, vec3(0.22, 0.36, 0.09), 1.00), wsClampMapped(wsBlossomSw * max(0.008, wsLuma)), wsBloomMix);
      } else {
        wsSpringCol = wsRemapHue(wsSrc, wsIsGold ? vec3(0.22, 0.36, 0.09) : vec3(0.20, 0.34, 0.085), 1.00);
      }
    }
    if (wsIsBlossom && wsW.y > 0.001) wsSummerCol = mix(wsSrc, wsRemapHue(wsSrc, vec3(0.16, 0.45, 0.08), 1.02), wsPetalMask);
    if (wsW.z > 0.001) {
      vec3 auA = wsIsBlossom ? vec3(0.76, 0.40, 0.045) : (wsIsGold ? vec3(0.84, 0.58, 0.045) : vec3(0.68, 0.055, 0.022));
      vec3 auB = wsIsBlossom ? vec3(0.80, 0.22, 0.035) : (wsIsGold ? vec3(0.80, 0.34, 0.032) : vec3(0.82, 0.24, 0.032));
      wsAutumnCol = wsRemapHue(wsSrc, mix(auA, auB, wsPatch), wsIsGold ? 1.24 : (wsIsBlossom ? 1.14 : 1.12));
    }
    if (wsW.w > 0.001) {
      wsWinterCol = wsRemapHue(wsSrc, wsIsBlossom ? vec3(0.28, 0.34, 0.32) : (wsIsGold ? vec3(0.30, 0.34, 0.32) : vec3(0.28, 0.32, 0.30)), wsIsBlossom ? 0.92 : 0.90);
    }
    diffuseColor.rgb = mix(wsSrc, wsSelectSeasonColor(wsSpringCol, wsSummerCol, wsAutumnCol, wsWinterCol, wsW, wsWSum, wsPixFol, wsFolBay), wsIsBlossom ? wsCanopyMask : wsSeasonLeafMask);
  } else {
    vec3 wsEverTint = wsSelectSeasonColor(vec3(0.98, 1.06, 0.96), vec3(1.0), vec3(1.05, 1.01, 0.90), vec3(0.88, 0.96, 1.04), wsW, wsWSum, wsPixFol, wsFolBay);
    diffuseColor.rgb *= mix(vec3(1.0), wsEverTint, wsLeafMask);
  }
} else {
  diffuseColor.rgb *= uSeasonFoliageTint;
}
`

export function buildLivingSurfaceMapChunk(options: {
  readonly isFoliage: boolean
  readonly hasFade: boolean
  readonly hasTreeHide?: boolean
  readonly includePuddleRipples?: boolean
  readonly hasSnowResistance?: boolean
}): string {
  const includeRipples = options.includePuddleRipples ?? true
  const fadeLine = options.hasFade
    ? 'if (uFadeAlpha < 0.995) { float wsThreshold = (wsBayer4x4(gl_FragCoord.xy) + 0.5) / 16.0; if (uFadeAlpha <= wsThreshold) discard; }'
    : ''
  const treeHideLine = options.hasTreeHide
    ? 'if (vWsTreeFade < 0.995) { float wsTreeThr = (wsBayer4x4(gl_FragCoord.xy) + 0.5) / 16.0; if (vWsTreeFade <= wsTreeThr) discard; }'
    : ''
  const foliageTintLine = options.isFoliage ? FOLIAGE_FOUR_SEASON_GLSL : 'float wsLeafMask = 0.0;'
  const resistanceDecl = options.hasSnowResistance ? '' : 'float wsSnowResistance = 0.0;'
  const snowMix = options.isFoliage ? '(uSmoothGround > 0.5 ? 0.68 : 0.72)' : '(uSmoothGround > 0.5 ? 0.88 : 0.94)'
  const activeNoiseExpr = options.isFoliage
    ? `float wsDriftNoise = uSnowProfile > 0.5 ? (wsNoise3D(wsSnowXYZ * 0.48) * 0.62 + wsNoise3D(wsSnowXYZ * 1.45 + vec3(4.2, 1.9, -2.7)) * 0.38) : (wsValueNoise(wsSnowXZ * 0.32) * 0.65 + wsValueNoise(wsSnowXZ * 1.15 + 4.2) * 0.35);`
    : `float wsMacroDrift = wsValueNoise(wsSnowXZ * 0.095 + vec2(3.7, -5.2));
  float wsMesoDrift = wsValueNoise(wsSnowXZ * 0.31 - vec2(6.1, 2.4));
  float wsMicroRim = wsValueNoise(wsSnowXZ * 1.15 + vec2(1.9, 8.3));
  float wsDriftNoise = wsMacroDrift * 0.44 + wsMesoDrift * 0.36 + wsMicroRim * 0.20;`
  const creviceExpr = options.isFoliage
    ? 'float wsCreviceFill = 0.0;'
    : 'float wsSrcLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)); float wsCreviceFill = (1.0 - clamp(wsSrcLuma * 1.35, 0.0, 1.0)) * 0.14;'
  const snowProfileBlock = options.isFoliage
    ? `  float wsProfileCov = 0.0;
  if (uSnowProfile > 3.5) {
    wsProfileCov = 0.0;
  } else if (uSnowProfile > 2.5) {
    vec3 wsStoneBase = diffuseColor.rgb;
    float wsStoneLuma = dot(wsStoneBase, vec3(0.2126, 0.7152, 0.0722));
    float wsCliffMoss = smoothstep(0.06, 0.22, (wsStoneBase.g - wsStoneBase.r) / max(wsStoneLuma, 0.02)) * smoothstep(0.015, 0.05, wsStoneLuma);
    wsProfileCov = clamp(max(smoothstep(0.26, 0.58, wsNormY), wsCliffMoss * smoothstep(0.16, 0.48, wsNormY) * 0.85), 0.0, 1.0);
  } else if (uSnowProfile > 1.5) {
    wsProfileCov = wsLeafMask * smoothstep(0.24, 0.78, vWsNormH) * 0.94;
  } else if (uSnowProfile > 0.5) {
    float wsCrownTop = smoothstep(0.16, 0.64, vWsNormH);
    float wsCanopyUp = mix(0.78, 1.0, smoothstep(0.16, 0.74, wsNormY));
    wsProfileCov = wsCanopyMask * wsCrownTop * wsCanopyUp;
  } else {
    wsProfileCov = smoothstep(0.22, 0.56, wsNormY);
  }`
    : `  float wsProfileCov = 0.0;
  if (uSnowProfile > 3.5) {
    wsProfileCov = 0.0;
  } else if (uSnowProfile > 2.5) {
    vec3 wsStoneBase = diffuseColor.rgb;
    float wsStoneLuma = dot(wsStoneBase, vec3(0.2126, 0.7152, 0.0722));
    float wsCliffMoss = smoothstep(0.06, 0.22, (wsStoneBase.g - wsStoneBase.r) / max(wsStoneLuma, 0.02)) * smoothstep(0.015, 0.05, wsStoneLuma);
    wsProfileCov = clamp(max(smoothstep(0.26, 0.58, wsNormY), max(wsCliffMoss * smoothstep(0.16, 0.48, wsNormY) * 0.85, smoothstep(3.0, 10.5, vWsWorldPos.y) * smoothstep(0.22, 0.56, wsNormY) * 0.68)), 0.0, 1.0);
  } else {
    wsProfileCov = smoothstep(0.22, 0.56, wsNormY);
  }`
  const thawExtrasBlock = options.isFoliage
    ? ''
    : `  wsThawCollar = clamp(uSnowMelt, 0.0, 1.0) * smoothstep(-0.22, -0.02, wsRawMargin) * (1.0 - smoothstep(0.01, 0.12, wsRawMargin)) * (1.0 - wsShelter) * (1.0 - wsHearthMelt);
  diffuseColor.rgb *= mix(1.0, 0.66, wsThawCollar * 0.90);
  if (uMeltWetness > 0.005) {
    float wsBareFlat = smoothstep(0.76, 0.90, wsNormY) * (1.0 - wsSnowMask) * (1.0 - wsShelter);
    float wsPoolNoise = wsValueNoise(wsSnowXZ * 0.28 + vec2(-2.4, 4.1)) * 0.65 + wsValueNoise(wsSnowXZ * 0.82 + vec2(3.7, -1.9)) * 0.35;
    wsMeltPuddle = wsBareFlat * clamp(uMeltWetness, 0.0, 1.0) * smoothstep(0.44, 0.68, wsPoolNoise);
    diffuseColor.rgb *= mix(1.0, 0.84, clamp(uMeltWetness, 0.0, 1.0) * (1.0 - wsSnowMask) * (1.0 - wsShelter) * 0.72);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.70 + vec3(0.14, 0.20, 0.27) * 0.44, wsMeltPuddle * 0.78);
  }`
  const puddleBlock = options.isFoliage
    ? ''
    : includeRipples
      ? `if (uPuddleStrength > 0.005) {
  float wsPuddleFlat = smoothstep(0.72, 0.86, wsNormY);
  if (wsPuddleFlat > 0.005) {
    vec2 wsPuddleXZ = uSmoothGround > 0.5 ? vWsWorldPos.xz : (floor(vWsWorldPos.xz * 16.0) / 16.0);
    float wsPuddleField = wsValueNoise(wsPuddleXZ * 0.38 + vec2(3.1, -1.7)) * 0.65 + wsValueNoise(wsPuddleXZ * 1.15 - vec2(5.4, 2.3)) * 0.35;
    wsPuddleMask = wsPuddleFlat * clamp(uPuddleStrength, 0.0, 1.0) * smoothstep(0.46, 0.66, wsPuddleField) * (1.0 - wsSnowMask) * (1.0 - wsShelter);
    vec2 wsRpCell = floor(wsPuddleXZ * 1.8); vec2 wsRpLocal = fract(wsPuddleXZ * 1.8) - 0.5;
    float wsRpPhase = fract(uTime * 1.35 + wsHash21(wsRpCell) * 6.28);
    float wsRpDelta = (length(wsRpLocal) - wsRpPhase * 0.42) * 26.0;
    float wsRpRingRaw = exp(-(wsRpDelta * wsRpDelta)) * (1.0 - wsRpPhase);
    float wsRpRing = uSmoothGround > 0.5 ? wsRpRingRaw : smoothstep(0.24, 0.48, wsRpRingRaw);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.82 + vec3(0.14, 0.19, 0.24) * (0.35 + wsRpRing * 0.95), wsPuddleMask * 0.72);
  }
}`
      : `if (uPuddleStrength > 0.005) {
  float wsPuddleFlat = smoothstep(0.72, 0.86, wsNormY);
  if (wsPuddleFlat > 0.005) {
    vec2 wsPuddleXZ = uSmoothGround > 0.5 ? vWsWorldPos.xz : (floor(vWsWorldPos.xz * 16.0) / 16.0);
    wsPuddleMask = wsPuddleFlat * clamp(uPuddleStrength, 0.0, 1.0) * smoothstep(0.46, 0.66, wsValueNoise(wsPuddleXZ * 0.45 + vec2(3.1, -1.7))) * (1.0 - wsSnowMask) * (1.0 - wsShelter);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.82 + vec3(0.05, 0.07, 0.09), wsPuddleMask * 0.72);
  }
}`
  return /* glsl */ `
${fadeLine}
${treeHideLine}
${foliageTintLine}
${resistanceDecl}
  if (uAlbedoLift > 1.005) {
    float wsLiftLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    float wsLiftMask = 1.0 - smoothstep(0.16, 0.52, wsLiftLuma);
    diffuseColor.rgb *= mix(1.0, uAlbedoLift, wsLiftMask);
  }
  float wsNormY = normalize(vWorldNormal).y;
  float wsSnowMask = 0.0; float wsMeltRing = 0.0; float wsThawCollar = 0.0; float wsMeltPuddle = 0.0; float wsPuddleMask = 0.0;
  float wsShelter = (uSeasonSnow > 0.005 || uSnowMelt > 0.005 || uMeltWetness > 0.005 || uPuddleStrength > 0.005) ? wsComputeShelterMask(vWsWorldPos) : 0.0;
  diffuseColor.rgb *= mix(1.0, 0.78, clamp(uWetness, 0.0, 1.0));
  if (uSeasonSnow > 0.005 || uSnowMelt > 0.005 || uMeltWetness > 0.005) {
    vec2 wsSnowXZ = uSmoothGround > 0.5 ? vWsWorldPos.xz : (floor(vWsWorldPos.xz * 16.0) / 16.0);
    vec3 wsSnowXYZ = uSmoothGround > 0.5 ? vWsWorldPos : (floor(vWsWorldPos * 16.0) / 16.0);
    ${activeNoiseExpr}
    ${creviceExpr}
    float wsHearthMelt = 0.0;
    vec4 wsH0 = abs(uHearthPositions[0].w) > 0.01 ? uHearthPositions[0] : uHearthPos;
    for (int hi = 0; hi < 4; hi++) {
      vec4 wsHh = (hi == 0) ? wsH0 : (hi == 1 ? uHearthPositions[1] : (hi == 2 ? uHearthPositions[2] : uHearthPositions[3]));
      if (wsHh.w > 0.01) {
        float wsHNoise = (wsValueNoise(wsSnowXZ * 0.75 + vec2(float(hi) * 3.1, -1.7)) - 0.5) * 1.25;
        float wsHDist = length(wsSnowXZ - wsHh.xz) + wsHNoise;
        float wsHRad = max(0.5, wsHh.w);
        wsHearthMelt = max(wsHearthMelt, 1.0 - smoothstep(wsHRad * 0.46, wsHRad * 1.04, wsHDist));
        float wsHRim = smoothstep(wsHRad * 0.34, wsHRad * 0.70, wsHDist) * (1.0 - smoothstep(wsHRad * 0.84, wsHRad * 1.18, wsHDist));
        wsMeltRing = max(wsMeltRing, wsHRim * clamp(uSeasonSnow, 0.0, 1.0));
      }
    }
${snowProfileBlock}
    vec3 wsNormW = normalize(vWorldNormal + vec3(0.0, 1e-4, 0.0));
    float wsSunExposure = clamp(dot(wsNormW, normalize(uSunDir)), 0.0, 1.0);
    float wsMeltShift = clamp(uSnowMelt, 0.0, 1.0) * (0.14 + wsSunExposure * 0.22 + wsSnowResistance * 0.24 + (1.0 - clamp(wsDriftNoise, 0.0, 1.0)) * 0.14);
    float wsThreshold = clamp(0.10 + wsDriftNoise * 0.44 + wsSnowResistance * 0.22 - wsCreviceFill + wsMeltShift, 0.02, 0.92);
    float wsSnowCov = clamp(uSeasonSnow, 0.0, 1.0) * (1.0 - wsHearthMelt) * (1.0 - wsShelter) * wsProfileCov;
    float wsRawMargin = (wsSnowCov * 1.08) - wsThreshold;
    float wsSnowDepth = (uSeasonSnow > 0.005) ? clamp(wsRawMargin / 0.30, 0.0, 1.0) * smoothstep(0.015, 0.14, wsSnowCov) : 0.0;
    float wsFrostStage = smoothstep(0.0, 0.30, wsSnowDepth) * 0.52;
    float wsBankStage = mix(0.52, 0.90, smoothstep(0.28, 0.72, wsSnowDepth));
    float wsDeepStage = mix(0.90, 0.96, smoothstep(0.70, 1.0, wsSnowDepth));
    wsSnowMask = wsSnowDepth <= 0.30 ? wsFrostStage : (wsSnowDepth <= 0.72 ? wsBankStage : wsDeepStage);
    vec2 wsWindN = length(uWindDir) > 1e-4 ? normalize(uWindDir) : vec2(0.8, 0.35);
    float wsDriftPhase = dot(wsSnowXZ, wsWindN) * 0.42 + wsValueNoise(wsSnowXZ * 0.18 + vec2(4.2, -1.9)) * 2.2;
    float wsDriftCrest = smoothstep(0.25, 0.85, sin(wsDriftPhase * 3.14159) * 0.5 + 0.5) * smoothstep(0.32, 0.95, wsSnowDepth);
    float wsIcyRim = smoothstep(0.03, 0.18, wsSnowDepth) * (1.0 - smoothstep(0.24, 0.44, wsSnowDepth));
    vec3 wsSnowTroughCol = vec3(0.73, 0.82, 0.93);
    vec3 wsSnowCrestCol = vec3(0.94, 0.97, 1.00);
    vec3 wsSnowCol = mix(wsSnowTroughCol, wsSnowCrestCol, clamp(wsDriftCrest * 0.78 + wsDriftNoise * 0.22, 0.0, 1.0));
    wsSnowCol = mix(wsSnowCol, vec3(0.68, 0.78, 0.91), wsIcyRim * 0.42);
    ${thawExtrasBlock}
    float wsBankLip = smoothstep(0.14, 0.28, wsSnowDepth) * (1.0 - smoothstep(0.28, 0.52, wsSnowDepth));
    diffuseColor.rgb *= mix(1.0, 0.86, wsBankLip * 0.55);
    diffuseColor.rgb *= mix(1.0, 0.78, wsMeltRing);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(1.06, 0.97, 0.88), wsHearthMelt * clamp(uSeasonSnow, 0.0, 1.0) * 0.65);
    diffuseColor.rgb = mix(diffuseColor.rgb, wsSnowCol, wsSnowMask * ${snowMix});
  }
${puddleBlock}
`
}

export const FOLIAGE_LIGHTING_END_CHUNK = /* glsl */ `
#include <lights_fragment_end>
if (!receiveShadow) {
  vec3 wsFolN = normalize(vWorldNormal + vec3(0.0, 1e-4, 0.0));
  #ifdef DOUBLE_SIDED
    if (!gl_FrontFacing && vWorldNormal.y <= 0.35 && dot(wsFolN, uSunDir) <= 0.0) {
      wsFolN = -wsFolN;
    }
  #endif
  float wsRawNL = dot(wsFolN, uSunDir);
  float wsWrapNL = max(0.0, (wsRawNL + 0.52) / 1.52);
  float wsTransNL = max(0.0, (-wsRawNL + 0.35) / 1.35) * 0.24;
  float wsExtraDirect = max(0.0, wsWrapNL - max(0.0, wsRawNL)) + wsTransNL;
  float wsSnowDamp = 1.0 - 0.65 * wsSnowMask;
  reflectedLight.directDiffuse += material.diffuseContribution * uSunColor * (wsExtraDirect * RECIPROCAL_PI * wsSnowDamp);

  float wsShadeArea = clamp(1.0 - smoothstep(-0.20, 0.45, wsRawNL), 0.0, 1.0);
  float wsNight01L = clamp((uNightGlow - 0.14) / 2.1, 0.0, 1.0);
  vec3 wsShadeLift = mix(vec3(0.11, 0.14, 0.12), vec3(0.045, 0.070, 0.115), wsNight01L);
  reflectedLight.indirectDiffuse += material.diffuseContribution * wsShadeLift * wsShadeArea * wsSnowDamp;

  // World-space sun-up crown highlight (0% view-dependent Fresnel so canopy sunlight never shifts while walking past).
  float wsCrownUp = smoothstep(-0.10, 0.72, wsFolN.y);
  float wsRimSun = smoothstep(-0.15, 0.65, wsRawNL);
  float wsRimCrown = smoothstep(0.24, 0.86, vWsNormH);
  float wsRimMask = clamp(wsRimCrown * (0.35 + 0.65 * wsCrownUp) * wsRimSun, 0.0, 1.0) * (1.0 - 0.85 * wsSnowMask);
  reflectedLight.directDiffuse += material.diffuseContribution * uSunColor * vec3(1.06, 0.98, 0.76) * (wsRimMask * 0.24 * RECIPROCAL_PI * (1.0 - wsNight01L * 0.75));
}
`

export const LIVING_SURFACE_ROUGHNESS_CHUNK = /* glsl */ `
#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.64), clamp(uWetness, 0.0, 1.0));
roughnessFactor = mix(roughnessFactor, 0.12, max(wsPuddleMask, wsMeltPuddle * 0.88));
roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.22), max(wsMeltRing, wsThawCollar));
roughnessFactor = mix(roughnessFactor, 0.86, wsSnowMask);
`

export const WATERFALL_MAP_FRAGMENT_CHUNK = /* glsl */ `
#ifdef USE_MAP
  vec2 wfUvA = vec2(vMapUv.x + sin(uTime * 1.6 + vMapUv.y * 8.0) * 0.012, fract(vMapUv.y - uTime * 0.72));
  vec2 wfUvB = vec2(vMapUv.x * 1.35 - sin(uTime * 2.1 + vMapUv.y * 12.0) * 0.018, fract(vMapUv.y * 1.25 - uTime * 1.18 + 0.37));
  vec4 wfSampleA = texture2D(map, wfUvA);
  vec4 wfSampleB = texture2D(map, wfUvB);
  float wfFoam = smoothstep(0.18, 0.62, max(wfSampleA.r, wfSampleB.r * 0.85));
  float wfPlungeBase = smoothstep(0.66, 0.98, vMapUv.y);
  float wfPlungeWave = 0.55 + 0.45 * sin(vMapUv.x * 18.0 + uTime * 3.8 + wfSampleB.r * 4.0);
  float wfPlungeSpray = wfPlungeBase * (0.62 + 0.38 * wfPlungeWave);
  float wfCrestLip = smoothstep(0.12, 0.0, abs(vMapUv.y - 0.02)) * 0.24;
  float wfNormX = clamp(abs(vWfLocalX) / max(0.25, uWfHalfWidth), 0.0, 1.0);
  float wfEdgeJitter = (wfSampleB.r - 0.5) * 0.08;
  float wfSideFade = 1.0 - smoothstep(0.66, 0.96, clamp(wfNormX + wfEdgeJitter, 0.0, 1.0));
  float wfCrestFade = smoothstep(0.0, 0.10, vMapUv.y);
  float wfPlungeFade = 1.0 - smoothstep(0.84, 1.0, vMapUv.y);
  float wfNight01 = clamp((uNightGlow - 0.12) / 2.15, 0.0, 1.0);
  vec3 wfBodyTint = mix(vec3(0.14, 0.54, 0.56), vec3(0.05, 0.18, 0.25), wfNight01);
  vec3 wfBase = mix(mix(wfSampleA.rgb, wfSampleB.rgb, 0.35) * mix(1.0, 0.42, wfNight01), wfBodyTint, 0.32);
  vec3 wfHighlight = mix(vec3(0.76, 0.90, 0.92), vec3(0.32, 0.46, 0.58), wfNight01);
  vec3 wfCol = mix(wfBase, wfHighlight, clamp(wfFoam * 0.58 + wfPlungeSpray * 0.74 + wfCrestLip, 0.0, 0.86));
  wfCol = mix(wfCol, vec3(0.76, 0.86, 0.94) * mix(1.0, 0.46, wfNight01), clamp(uSeasonSnow, 0.0, 1.0) * 0.24);
  float wfAlpha = clamp(max(wfSampleA.a, wfSampleB.a * 0.85) * (0.78 + wfFoam * 0.20) + wfPlungeSpray * 0.10, 0.0, 0.92) * wfSideFade * wfCrestFade * wfPlungeFade;
  if (wfAlpha < 0.01) discard;
  diffuseColor *= vec4(wfCol, wfAlpha);
#else
  diffuseColor.rgb *= vec3(0.68, 0.88, 0.92) * (0.72 + 0.28 * sin(uTime * 6.0));
#endif
`

export const WATERFALL_EMISSIVE_FRAGMENT_CHUNK = /* glsl */ `
#include <emissivemap_fragment>
float wfNight01E = clamp((uNightGlow - 0.12) / 2.15, 0.0, 1.0);
float wfGlowAtten = mix(1.0, 0.34, wfNight01E);
totalEmissiveRadiance += vec3(0.04, 0.085, 0.10) * wfGlowAtten;
`

export const TERRAIN_SPLAT_UNIFORM_DECLS = /* glsl */ `
uniform sampler2D uSplatMap;
uniform vec2 uSplatSize;
uniform sampler2D uDirtTex;
uniform sampler2D uFlagstoneTex;
uniform sampler2D uPebbleTex;
uniform sampler2D uSecondaryTurfTex;
uniform vec2 uWorldOrigin;
uniform vec2 uWorldSize;
uniform float uGroundRepeatM;
uniform float uHasDirt;
uniform float uHasFlagstone;
uniform float uHasPebble;
uniform float uHasSecondaryTurf;
`

const TERRAIN_SURFACE_BLEND_CHUNK = /* glsl */ `
vec2 wsSurfPxXZ = (uEnableFourSeasons > 0.5 && uSmoothGround < 0.5) ? (floor(vWsWorldPos.xz * 16.0) / 16.0) : vWsWorldPos.xz;
if (uSurfaceBlendKind > 1.5) {
  float wsPatinaN = wsValueNoise(wsSurfPxXZ * 0.20 + vec2(3.4, -2.1)) * 0.65 + wsValueNoise(wsSurfPxXZ * 0.58 - vec2(5.7, 4.3)) * 0.35;
  diffuseColor.rgb *= mix(vec3(1.03, 1.00, 0.92), vec3(1.09, 1.03, 0.88), wsPatinaN);
} else if (uSurfaceBlendKind > 0.5) {
  if (uEnableFourSeasons > 0.5) {
    diffuseColor.rgb = wsApplySeasonalMeadow(diffuseColor.rgb, wsSurfPxXZ, 0.0);
  } else {
    float wsSunPatch = wsValueNoise(vWsWorldPos.xz * 0.11 + vec2(2.3, -5.1)) * 0.62 + wsValueNoise(vWsWorldPos.xz * 0.27 - vec2(6.4, 1.8)) * 0.38;
    float wsSunMask = smoothstep(0.46, 0.78, wsSunPatch);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(1.22, 1.13, 0.90), wsSunMask * 0.65);
    float wsMossN = wsValueNoise(vWsWorldPos.xz * 0.42 + vec2(-9.2, 4.4)) * 0.60 + wsValueNoise(vWsWorldPos.xz * 1.15 + vec2(3.7, -8.1)) * 0.40;
    float wsLushMoss = smoothstep(0.54, 0.82, wsMossN) * (1.0 - wsSunMask * 0.45);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.056, 0.104, 0.019), wsLushMoss * 0.42);
  }
}
`

export function buildTerrainMapFragmentChunk(hasSplat: boolean, needsSurfaceBlend = true): string {
  const livingSurface = buildLivingSurfaceMapChunk({ isFoliage: false, hasFade: false, includePuddleRipples: true, hasSnowResistance: true })
  if (!hasSplat) {
    const surfaceBlend = needsSurfaceBlend ? TERRAIN_SURFACE_BLEND_CHUNK : 'vec2 wsSurfPxXZ = vWsWorldPos.xz;'
    return /* glsl */ `
#include <map_fragment>
${surfaceBlend}
float cloudCover = wsCloudShadowField(wsSurfPxXZ, uCloudOffset) * clamp(uCloudStrength, 0.0, 1.0);
diffuseColor.rgb *= mix(vec3(1.0), vec3(1.03, 0.96, 0.84), 0.16) * mix(1.0, 0.80, cloudCover);
float wsSnowResistance = uSurfaceBlendKind > 1.5 ? 0.24 : 0.0;
${livingSurface}`
  }
  return /* glsl */ `
bool wsPixGround = uEnableFourSeasons > 0.5 && uSmoothGround < 0.5;
vec2 wsPxXZ = wsPixGround ? (floor(vWsWorldPos.xz * 16.0) / 16.0) : vWsWorldPos.xz;
vec2 wsXZ = wsPixGround ? wsPxXZ : (uSmoothGround > 0.5 ? vWsWorldPos.xz : (floor(vWsWorldPos.xz * 32.0) / 32.0));
vec2 sUv = vec2(clamp((wsXZ.x - uWorldOrigin.x) / max(1.0, uWorldSize.x), 0.0, 1.0), clamp(1.0 - (wsXZ.y - uWorldOrigin.y) / max(1.0, uWorldSize.y), 0.0, 1.0));
vec2 spSize = max(vec2(1.0), uSplatSize);
vec2 spCoord = sUv * spSize - 0.5;
vec2 spBase = floor(spCoord);
vec2 spFrac = fract(spCoord);
vec2 spInv = 1.0 / spSize;
vec4 splat = wsPixGround
  ? mix(
      mix(texture2D(uSplatMap, clamp((spBase + vec2(0.5, 0.5)) * spInv, 0.0, 1.0)),
          texture2D(uSplatMap, clamp((spBase + vec2(1.5, 0.5)) * spInv, 0.0, 1.0)), spFrac.x),
      mix(texture2D(uSplatMap, clamp((spBase + vec2(0.5, 1.5)) * spInv, 0.0, 1.0)),
          texture2D(uSplatMap, clamp((spBase + vec2(1.5, 1.5)) * spInv, 0.0, 1.0)), spFrac.x),
      spFrac.y)
  : texture2D(uSplatMap, sUv);
vec2 tileUv = (wsPixGround ? vWsWorldPos.xz : wsXZ) / max(0.5, uGroundRepeatM);
vec3 cGrass = texture2D(map, tileUv).rgb;
vec3 cMoss = uHasSecondaryTurf > 0.5 ? texture2D(uSecondaryTurfTex, tileUv).rgb : cGrass;
vec3 cDirt = uHasDirt > 0.5 ? texture2D(uDirtTex, tileUv).rgb : cGrass * 0.85;
vec3 cFlag = uHasFlagstone > 0.5 ? texture2D(uFlagstoneTex, tileUv).rgb : cDirt;
float sumW = max(0.001, splat.r + splat.g + splat.b);
float wsEdgeNoise = wsPixGround ? (wsValueNoise(wsPxXZ * 2.2) * 0.24 + wsHash21(floor(wsPxXZ * 16.0)) * 0.14 - 0.19) : 0.0;
float wsDirtRaw = splat.g / sumW;
float wsRoadEdge = wsPixGround ? smoothstep(0.30, 0.54, wsDirtRaw + wsEdgeNoise) : wsDirtRaw;
vec3 blended;
if (uEnableFourSeasons > 0.5) {
  float wsBankAccent = uHasFlagstone > 0.5 ? 0.0 : clamp(splat.b / sumW, 0.0, 1.0);
  float wsSpSuW = clamp(uSeasonWeights.x + uSeasonWeights.y, 0.0, 1.0);
  vec3 cSeasonGrass = wsApplySeasonalMeadow(cGrass, wsPxXZ, wsBankAccent);
  vec3 cSeasonMoss = mix(cMoss, wsApplySeasonalMeadow(cMoss, wsPxXZ, wsBankAccent), mix(1.0, 0.75, wsSpSuW));
  float wsPatchScore = wsMeadowPatchField(wsPxXZ) + (wsPixGround ? wsHash21(floor(wsPxXZ * 16.0)) * 0.18 : 0.06);
  float wsClearingMix = uHasSecondaryTurf > 0.5 ? (wsPixGround ? smoothstep(0.54, 0.66, wsPatchScore) : smoothstep(0.46, 0.62, wsPatchScore)) : 1.0;
  vec3 wsTurfCol = mix(cSeasonMoss, cSeasonGrass, wsClearingMix);
  float wsTurfFrac = clamp((uHasFlagstone > 0.5 ? splat.r : (splat.r + splat.b)) / sumW, 0.0, 1.0);
  float wsFlagFrac = uHasFlagstone > 0.5 ? clamp(splat.b / sumW, 0.0, 1.0) : 0.0;
  blended = uHasFlagstone > 0.5
    ? mix(wsTurfCol * wsTurfFrac + cFlag * wsFlagFrac, cDirt, wsRoadEdge) / max(0.001, mix(wsTurfFrac + wsFlagFrac, 1.0, wsRoadEdge))
    : mix(wsTurfCol, cDirt, wsRoadEdge);
} else {
  blended = (cGrass * splat.r + cDirt * splat.g + cFlag * splat.b) / sumW;
}
float wsShoreEdge = wsPixGround ? smoothstep(0.30, 0.54, splat.a + wsEdgeNoise) : smoothstep(0.14, 0.68, splat.a);
float damp = wsShoreEdge;
if (uHasPebble > 0.5 && damp > 0.01) {
  vec3 cPebble = texture2D(uPebbleTex, (wsPixGround ? vWsWorldPos.xz : wsXZ) / max(0.5, uGroundRepeatM * 0.85)).rgb;
  blended = mix(blended, cPebble, damp * 0.94);
}
float cloudCover = wsCloudShadowField(wsXZ, wsPixGround ? (floor(uCloudOffset * 8.0) / 8.0) : uCloudOffset) * clamp(uCloudStrength, 0.0, 1.0);
vec3 wsGroundHarmony = mix(vec3(1.0), vec3(1.03, 0.96, 0.84), uEnableFourSeasons > 0.5 ? 0.08 : 0.16);
float wsShoreDark = mix(1.0, uEnableFourSeasons > 0.5 ? 0.86 : 0.66, damp);
diffuseColor.rgb *= blended * wsGroundHarmony * wsShoreDark * mix(1.0, 0.80, cloudCover);
if (uEnableFourSeasons < 0.5) {
${TERRAIN_SURFACE_BLEND_CHUNK}
}
float wsFlagRes = uHasFlagstone > 0.5 ? clamp(splat.b / sumW, 0.0, 1.0) : 0.0;
float wsSnowResistance = clamp(wsRoadEdge * 0.26 + damp * 0.18 + wsFlagRes * 0.24, 0.0, 0.36);
${livingSurface}`
}
