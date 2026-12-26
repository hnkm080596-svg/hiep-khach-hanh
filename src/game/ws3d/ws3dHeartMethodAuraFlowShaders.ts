// NOSTRA-style Sprite-Emitted Volumetric Pixel-Plume Aura ShaderMaterial for all 15 Wuxia v3.4 Heart Methods.
// Modeled directly on Runecraft Studios NOSTRA set auras (Oath of the Iron Council, Hearthguard, Stars of the Astral Path,
// The Graustein Watch, Regalia of the Quiet Choir):
//   - Zero 1-2px sprite selection outline (protects 100% of the hero dark pixel-art outline).
//   - Spine-and-foot-anchored localSubPx pixel grid (zero atlas-cell noise/particle jump during idle frames!).
//   - Localized uPropSide night-lantern mask excludes handheld night lanterns (|x|=0.43..0.84m, y=0.07..0.71m)
//     WITHOUT squeezing wide auras (such as Kim Chung Trao 1.24m Golden Bell) onto the body!
//   - Smooth emerge01 gather-in on equip (zero wide flare on activation).
// Follows ws3d-vfx-shader-craft: toneMapped=false, depthWrite=false, premultiplied luminous blend, rest RGB <= 0.92.

import * as THREE from 'three'
import { HEART_AURA_TIER4_TO_5_OUTER_GLSL } from './ws3dHeartMethodAuraArchetypeGlsl'
import {
  HEART_AURA_ARCHETYPE_MOTES_GLSL,
  HEART_AURA_CUU_DUONG_AND_T1_T3_GLSL,
} from './ws3dHeartMethodAuraMotesGlsl'

const SPRITE_AURA_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vec4 clipPos = projectionMatrix * mvPos;
  // Subtle camera-ward bias so front translucent wisps & motes layer cleanly over Rig2dQuad_hero
  // while respecting 3D world wall/roof/tree occlusion.
  clipPos.z -= 2.5e-5 * clipPos.w;
  gl_Position = clipPos;
}
`

const SPRITE_AURA_FRAG = /* glsl */ `
uniform sampler2D uSpriteMap;
uniform float uHasSprite;
uniform float uPropSide;
uniform vec2 uAtlasSize;
uniform vec4 uCellBounds;
uniform vec4 uQuadUvBounds;
uniform vec2 uSpineFootUv;
uniform vec2 uUvToMeter;
uniform float uTime;
uniform float uOpacity;
uniform float uTier;
uniform float uStack01;
uniform float uFusion01;
uniform float uReactive01;
uniform float uPulse01;
uniform float uResting01;
uniform float uArchetype;
uniform vec3 uInkColor;
uniform vec3 uPrimaryColor;
uniform vec3 uAccentColor;
uniform vec3 uReactiveColor;
varying vec2 vUv;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbmQi(vec2 p, float tStep) {
  float n1 = vnoise(p);
  float n2 = vnoise(p * 2.05 + vec2(5.7, -tStep * 1.5));
  return n1 * 0.64 + n2 * 0.36;
}

vec2 uvToLocalMeters(vec2 sUv) {
  return (sUv - uSpineFootUv) * uUvToMeter;
}

float sampleRawSpriteAlpha(vec2 sUv) {
  if (sUv.x < uCellBounds.x || sUv.x > uCellBounds.z || sUv.y < uCellBounds.y || sUv.y > uCellBounds.w) {
    return 0.0;
  }
  if (uHasSprite < 0.5) {
    vec2 m = uvToLocalMeters(sUv);
    float body = length(vec2(m.x / 0.19, (m.y - 0.68) / 0.56));
    return step(body, 1.0);
  }
  return step(0.48, texture2D(uSpriteMap, sUv).a);
}

// Excludes handheld night lantern (|x|>=0.43m), stick, umbrella, and fishing rod from emitting Qi.
float sampleHeroBodyAlpha(vec2 sUv) {
  float rawA = sampleRawSpriteAlpha(sUv);
  if (rawA < 0.5) return 0.0;
  vec2 m = uvToLocalMeters(sUv);
  float bodyMaskX = smoothstep(0.355, 0.275, abs(m.x));
  float bodyMaskY = smoothstep(-0.08, 0.01, m.y) * smoothstep(1.58, 1.44, m.y);
  return rawA * bodyMaskX * bodyMaskY;
}

${HEART_AURA_ARCHETYPE_MOTES_GLSL}
${HEART_AURA_CUU_DUONG_AND_T1_T3_GLSL}
${HEART_AURA_TIER4_TO_5_OUTER_GLSL}

void main() {
  if (uOpacity <= 0.01) discard;

  vec2 quad01 = (vUv - uQuadUvBounds.xy) / max(vec2(1e-4), uQuadUvBounds.zw - uQuadUvBounds.xy);
  float quadFade = smoothstep(0.0, 0.10, quad01.x) * smoothstep(1.0, 0.90, quad01.x)
    * smoothstep(0.0, 0.08, quad01.y) * smoothstep(1.0, 0.88, quad01.y);
  if (quadFade <= 0.005) discard;

  int arch = int(floor(uArchetype + 0.5));
  float tierIdx = clamp(uTier - 1.0, 0.0, 4.0);
  vec2 fragLocalM = uvToLocalMeters(vUv);

  // Localized night-lantern cutout: during normal combat/idle/walk/rest (uPropSide == 0), lateralGuard is a wide
  // 0.94m so spacious skills like Kim Chung Trao (0.62m bell radius) are NEVER squashed onto the body!
  // During night-lantern frames (uPropSide == +-1), carves out ONLY the hanging paper lantern box!
  float lateralGuard = smoothstep(0.94, 0.78, abs(fragLocalM.x));
  if (abs(uPropSide) > 0.5) {
    float sideX = fragLocalM.x * uPropSide;
    float lanternBox = smoothstep(0.35, 0.43, sideX) * smoothstep(0.94, 0.84, sideX)
      * smoothstep(0.00, 0.07, fragLocalM.y) * smoothstep(0.82, 0.71, fragLocalM.y);
    lateralGuard *= (1.0 - lanternBox);
  }
  if (lateralGuard <= 0.004) discard;

  vec2 safeAtlas = max(vec2(24.0), uAtlasSize);
  vec2 texel = 1.0 / safeAtlas;
  vec2 pxIdx = floor(vUv * safeAtlas);
  vec2 heroUv = (pxIdx + 0.5) / safeAtlas;

  // Spine-and-foot-locked local 2x sub-pixel grid: immune to sprite-sheet atlas cell jumps on idle frames!
  vec2 texelM2 = max(vec2(0.015), abs(uUvToMeter) / safeAtlas);
  vec2 subTexelM2 = 0.5 * texelM2;
  vec2 localSubPx = floor(fragLocalM / subTexelM2 + 0.5);
  vec2 noisePx = localSubPx + vec2(256.0, 128.0);
  vec2 pm = localSubPx * subTexelM2;
  vec2 plumeUv = uSpineFootUv + pm / uUvToMeter;
  vec2 meterToSub = 1.0 / subTexelM2;

  float h01 = clamp(fragLocalM.y / 1.46, -0.25, 1.98);
  float tStep = floor(uTime * 12.0) / 12.0;
  float breath01 = 0.5 + 0.5 * sin(uTime * 2.1);
  float activeState01 = clamp(max(uResting01, max(uReactive01 * 0.85, uStack01 * 0.75)), 0.0, 1.0);
  float emerge01 = smoothstep(0.0, 0.88, uOpacity);
  float sizeBoost = clamp(0.34 * activeState01 + 0.15 * breath01, 0.0, 1.0);
  float lumBoost = clamp(sizeBoost + 0.45 * uPulse01, 0.0, 1.0);

  vec2 flowGrid = vec2(noisePx.x * 0.130, noisePx.y * 0.074 - tStep * 2.75);
  float qiWave = fbmQi(flowGrid, tStep);
  float fineWave = vnoise(vec2(noisePx.x * 0.27 + 9.4, noisePx.y * 0.18 - tStep * 3.80));

  float moteCountF = 6.0 + 2.0 * tierIdx;
  if (arch == 1 || arch == 3) moteCountF = 10.0;
  else if (arch == 2) moteCountF = 8.0;
  else if (arch == 4 || arch == 5 || arch == 7 || arch == 8 || arch == 10 || arch == 15) moteCountF = 12.0;
  else if (arch == 6 || arch == 11 || arch == 16) moteCountF = 14.0;
  else if (arch == 13) moteCountF = 16.0;
  else if (arch == 14) moteCountF = 6.0;

  float backMote = 0.0;
  float frontMote = 0.0;
  float moteTone01 = 0.5;
  evalArchetypeMotes(arch, moteCountF, localSubPx, meterToSub, tStep, sizeBoost, backMote, frontMote, moteTone01);

  float rawCenterA = sampleRawSpriteAlpha(heroUv);
  float topFadeEnd = 1.36 + 0.085 * tierIdx;
  float bodyVertical = smoothstep(0.02, 0.17, h01) * smoothstep(topFadeEnd, 0.80 + 0.04 * tierIdx, h01);

  // INSIDE HERO SPRITE: 0% 1px outline touch + subtle NOSTRA ambient armor sheen & front motes!
  if (rawCenterA > 0.5) {
    if (abs(fragLocalM.x) > 0.30 || fragLocalM.y > 1.48) discard;

    float aL1 = sampleRawSpriteAlpha(heroUv + vec2(-texel.x, 0.0));
    float aR1 = sampleRawSpriteAlpha(heroUv + vec2( texel.x, 0.0));
    float aU1 = sampleRawSpriteAlpha(heroUv + vec2(0.0,  texel.y));
    float aD1 = sampleRawSpriteAlpha(heroUv + vec2(0.0, -texel.y));
    float deepInterior = min(min(aL1, aR1), min(aU1, aD1));
    float fadeIn = uOpacity * quadFade * lateralGuard;

    // Special monochrome Black & White Yin-Yang front spirit comet pass for #9 Thai Cuc Than Cong!
    if (arch == 9) {
      float mHit9 = frontMote * deepInterior * smoothstep(0.06, 0.18, h01);
      float taijiSheen = torsoMaskFromQi(deepInterior, h01, fragLocalM.x, qiWave, tierIdx, lumBoost) * 0.65;
      if (mHit9 > 0.15) {
        bool isDark = (moteTone01 < 0.15) || (moteTone01 >= 0.60 && moteTone01 <= 0.85);
        if (isDark) {
          float darkA = clamp(0.74 * mHit9 * fadeIn, 0.0, 0.74);
          gl_FragColor = vec4(vec3(0.012, 0.014, 0.018) * darkA, darkA);
          return;
        }
        float whiteA = clamp(0.56 * mHit9 * fadeIn, 0.0, 0.56);
        gl_FragColor = vec4(vec3(0.88, 0.90, 0.92) * whiteA, whiteA);
        return;
      }
      if (taijiSheen * fadeIn <= 0.012) discard;
      float sA = clamp(taijiSheen * 0.30, 0.0, 0.36) * fadeIn;
      gl_FragColor = vec4(vec3(0.86, 0.88, 0.90) * (taijiSheen * fadeIn * 0.76), sA);
      return;
    }

    float chestTop = 0.66 + 0.03 * tierIdx;
    float torsoMask = deepInterior * smoothstep(0.08, 0.24, h01) * smoothstep(chestTop, chestTop - 0.22, h01)
      * smoothstep(0.28, 0.14, abs(fragLocalM.x));
    float frontFx = smoothstep(0.54, 0.80, qiWave) * torsoMask * ((0.14 + 0.015 * tierIdx) + 0.12 * lumBoost);

    vec3 inCol = mix(uPrimaryColor, uAccentColor, 0.50);
    if (arch == 2) {
      float dy = mix(0.54, 0.38, uResting01);
      float pearl = deepInterior * exp(-pow(length(vec2(fragLocalM.x / 0.11, (fragLocalM.y - dy) / 0.13)), 2.0)) * 0.26;
      frontFx = max(frontFx, pearl);
      inCol = mix(vec3(0.24, 0.92, 0.82), vec3(1.0, 0.82, 0.34), pearl > frontFx * 0.8 ? 0.85 : 0.35);
    } else if (arch == 3) {
      // Gentle Shaolin golden inner chest warmth while true 3D Dai Hong Chung mesh wraps around hero:
      frontFx = max(frontFx * 0.60, torsoMask * 0.11);
      inCol = vec3(1.0, 0.86, 0.36);
    } else if (arch == 6) {
      inCol = vec3(0.68, 0.92, 1.0);
      frontFx = max(frontFx, torsoMask * 0.15);
    } else if (arch == 8) {
      inCol = vec3(1.0, 0.62, 0.18);
      frontFx = max(frontFx, torsoMask * 0.18);
    } else if (arch == 4) {
      inCol = vec3(0.45, 0.90, 1.0);
      frontFx = max(frontFx, torsoMask * 0.16);
    } else if (arch == 15) {
      inCol = vec3(1.0, 0.58, 0.74);
      frontFx = max(frontFx, torsoMask * 0.16);
    } else if (arch == 10) {
      float hy = mix(0.66, 0.48, uResting01);
      float soulHeart = deepInterior * exp(-pow(length(vec2(fragLocalM.x / 0.14, (fragLocalM.y - hy) / 0.16)), 2.0)) * 0.24;
      frontFx = max(frontFx, soulHeart);
      inCol = vec3(1.0, 0.84, 0.48);
    } else if (arch == 11 || arch == 16) {
      // Serene Tier-5 Bodhi heart warmth pulsing softly inside chest:
      frontFx = max(frontFx * 0.70, torsoMask * (0.14 + 0.05 * breath01));
      inCol = vec3(0.99, 0.90, 0.60);
    } else if (arch == 13) {
      // Pure downward starlight kiss on top of head/shoulders only (zero upward fire, zero lower blur):
      frontFx = deepInterior * smoothstep(0.66, 0.96, h01) * 0.08;
      inCol = vec3(0.88, 0.95, 1.0);
    } else if (arch == 14) {
      inCol = vec3(0.38, 0.82, 0.96);
    }

    float moteHit = frontMote * deepInterior * smoothstep(0.06, 0.18, h01) * (0.76 + 0.22 * lumBoost);
    float inGlow = clamp((frontFx + moteHit) * fadeIn, 0.0, 0.78);
    if (inGlow <= 0.012) discard;

    vec3 finalInCol = mix(inCol, uAccentColor, moteHit > 0.2 ? 0.65 : 0.0);
    finalInCol = mix(finalInCol, uReactiveColor, clamp(uPulse01 * 0.40, 0.0, 0.40));
    float inAlpha = clamp(moteHit * 0.48 + frontFx * 0.32, 0.0, 0.50) * fadeIn;
    gl_FragColor = vec4(min(vec3(0.88), finalInCol * inGlow * 0.88), inAlpha);
    return;
  }

  // OUTSIDE HERO SPRITE (strictly driven by sampleHeroBodyAlpha -> 0% night-lantern emission!):
  float tierHaloScale = 1.0 + 0.11 * tierIdx;
  float haloSpan = mix(0.72, 1.0, emerge01) * tierHaloScale;
  float haloSum =
      0.155 * (sampleHeroBodyAlpha(vUv + vec2(-1.3 * haloSpan * texel.x, 0.0)) + sampleHeroBodyAlpha(vUv + vec2(1.3 * haloSpan * texel.x, 0.0)))
    + 0.140 * (sampleHeroBodyAlpha(vUv + vec2(0.0, -1.3 * haloSpan * texel.y)) + sampleHeroBodyAlpha(vUv + vec2(0.0, 1.3 * haloSpan * texel.y)))
    + 0.105 * (sampleHeroBodyAlpha(vUv + vec2(-2.7 * haloSpan * texel.x, 0.4 * texel.y)) + sampleHeroBodyAlpha(vUv + vec2(2.7 * haloSpan * texel.x, 0.4 * texel.y)))
    + 0.095 * (sampleHeroBodyAlpha(vUv + vec2(-2.4 * haloSpan * texel.x, -1.6 * texel.y)) + sampleHeroBodyAlpha(vUv + vec2(2.4 * haloSpan * texel.x, -1.6 * texel.y)))
    + 0.070 * (sampleHeroBodyAlpha(vUv + vec2(-4.5 * haloSpan * texel.x, 0.9 * texel.y)) + sampleHeroBodyAlpha(vUv + vec2(4.5 * haloSpan * texel.x, 0.9 * texel.y)))
    + 0.065 * (sampleHeroBodyAlpha(vUv + vec2(0.0, -3.4 * haloSpan * texel.y)) + sampleHeroBodyAlpha(vUv + vec2(0.0, 3.2 * haloSpan * texel.y)))
    + 0.042 * (sampleHeroBodyAlpha(vUv + vec2(-6.4 * haloSpan * texel.x, 1.5 * texel.y)) + sampleHeroBodyAlpha(vUv + vec2(6.4 * haloSpan * texel.x, 1.5 * texel.y)))
    + 0.025 * (sampleHeroBodyAlpha(vUv + vec2(-8.2 * haloSpan * texel.x, 2.0 * texel.y)) + sampleHeroBodyAlpha(vUv + vec2(8.2 * haloSpan * texel.x, 2.0 * texel.y)));

  float swayA = sin(noisePx.y * 0.18 - tStep * 2.8) * 1.1;
  float swayB = sin(noisePx.y * 0.12 - tStep * 2.8 + 1.3) * 1.9;
  float plumeReach = mix(0.68, 1.0, emerge01) * (1.0 + 0.17 * tierIdx) * (1.0 + 0.22 * sizeBoost);
  float plumeEmit =
      0.24 * sampleHeroBodyAlpha(plumeUv + vec2(swayA * 0.35 * texel.x, -1.4 * plumeReach * texel.y))
    + 0.18 * sampleHeroBodyAlpha(plumeUv + vec2((swayA * 0.7 - 1.3) * texel.x, -2.8 * plumeReach * texel.y))
    + 0.18 * sampleHeroBodyAlpha(plumeUv + vec2((swayA * 0.7 + 1.3) * texel.x, -2.8 * plumeReach * texel.y))
    + 0.13 * sampleHeroBodyAlpha(plumeUv + vec2((swayB - 1.8) * texel.x, -4.6 * plumeReach * texel.y))
    + 0.13 * sampleHeroBodyAlpha(plumeUv + vec2((swayB + 1.8) * texel.x, -4.6 * plumeReach * texel.y))
    + 0.09 * sampleHeroBodyAlpha(plumeUv + vec2(swayB * 0.9 * texel.x, -6.8 * plumeReach * texel.y))
    + 0.05 * sampleHeroBodyAlpha(plumeUv + vec2(-swayA * 0.8 * texel.x, -9.2 * plumeReach * texel.y));

  float moteSpark = (backMote + frontMote * 0.65) * (0.85 + 0.25 * lumBoost) * emerge01;
  float fadeWeight = uOpacity * quadFade * lateralGuard;

  // Dispatch NOSTRA bespoke renderer for archetypes 0..11, 13, 14, 15:
  vec3 bespokeRgb = vec3(0.0);
  float bespokeAlpha = 0.0;
  if (evalBespokeOuterArchetype(
    arch, fragLocalM, pm, noisePx, haloSum, plumeEmit, qiWave, fineWave, h01, bodyVertical,
    tStep, sizeBoost, activeState01, lumBoost, emerge01, moteSpark, moteTone01, bespokeRgb, bespokeAlpha
  )) {
    if (max(bespokeAlpha, max(max(bespokeRgb.r, bespokeRgb.g), bespokeRgb.b)) <= 0.008) discard;
    bespokeRgb = mix(bespokeRgb, uReactiveColor * (0.84 * bespokeAlpha), clamp(uPulse01 * 0.36, 0.0, 0.36));
    vec3 finalRgb = min(vec3(0.92), bespokeRgb * fadeWeight);
    float finalA = clamp(bespokeAlpha * fadeWeight, 0.0, 0.76);
    if (max(finalA, max(max(finalRgb.r, finalRgb.g), finalRgb.b)) <= 0.010) discard;
    gl_FragColor = vec4(finalRgb, finalA);
    return;
  }

  // #12 (T5 Vo Dang) THUAN DUONG VO CUC: Preserved user-approved Royal Violet Tu Khi clouds + Pure-Yang Gold lightning!
  float halo01 = smoothstep(0.032, 0.46, haloSum) * (0.80 + 0.20 * qiWave) * bodyVertical * emerge01;
  halo01 *= ((0.86 + 0.05 * tierIdx) + 0.26 * sizeBoost);
  float vy = mix(0.96, 0.74, uResting01);
  float vr = length(vec2(fragLocalM.x / 0.44, (fragLocalM.y - vy) / 0.48));
  float motifGlow = smoothstep(1.04, 0.16, vr) * smoothstep(0.015, 0.14, haloSum) * (0.48 + 0.20 * activeState01);
  float ridge = 1.0 - abs(fineWave * 2.0 - 1.0);
  float sharpAccent = step(0.84, ridge) * smoothstep(0.06, 0.26, plumeEmit + haloSum * 0.5) * bodyVertical * (0.62 + 0.25 * lumBoost);
  halo01 = max(halo01, motifGlow * emerge01);

  float sculptedPlume = (plumeEmit * 0.78 + haloSum * 0.28) * (0.24 + 1.12 * qiWave)
    * (0.82 + 0.26 * fineWave) * bodyVertical * mix(0.76, 1.0, emerge01);
  sculptedPlume *= ((0.90 + 0.045 * tierIdx) + 0.24 * sizeBoost);

  float midPlumeBand = step(0.224, sculptedPlume);
  float corePlumeBand = step(0.418, sculptedPlume);
  float crestPlumeBand = step(0.598, sculptedPlume);
  if (max(max(halo01 * 0.48, midPlumeBand * 0.56), max(moteSpark, sharpAccent)) <= 0.012) discard;

  vec3 haloCol = uPrimaryColor * 0.95;
  vec3 midTone = mix(uPrimaryColor, uAccentColor, 0.36);
  vec3 brightCore = mix(uPrimaryColor, uAccentColor, 0.78);
  vec3 highCrest = uReactiveColor;
  vec3 sparkCol = mix(uAccentColor, uReactiveColor, 0.38);

  vec3 accumRgb = mix(haloCol, midTone, motifGlow * 0.48) * (halo01 * 0.46);
  float accumAlpha = halo01 * 0.21;
  if (midPlumeBand > 0.5) {
    vec3 tongueCol = crestPlumeBand > 0.5 ? highCrest : (corePlumeBand > 0.5 ? brightCore : midTone);
    float tongueLum = crestPlumeBand > 0.5 ? (0.68 + 0.16 * lumBoost) : (corePlumeBand > 0.5 ? (0.58 + 0.16 * lumBoost) : (0.39 + 0.12 * lumBoost));
    accumRgb = max(accumRgb, tongueCol * tongueLum);
    accumAlpha = max(accumAlpha, crestPlumeBand > 0.5 ? 0.41 : (corePlumeBand > 0.5 ? 0.35 : 0.22));
  }
  if (sharpAccent > 0.04) {
    accumRgb = max(accumRgb, highCrest * (0.76 * sharpAccent));
    accumAlpha = max(accumAlpha, 0.42 * sharpAccent);
  }
  if (moteSpark > 0.05) {
    accumRgb = max(accumRgb, sparkCol * (0.80 * moteSpark));
    accumAlpha = max(accumAlpha, 0.52 * moteSpark);
  }
  accumRgb = mix(accumRgb, uReactiveColor * 0.84, clamp(uPulse01 * 0.38, 0.0, 0.38));

  vec3 premulRgb = min(vec3(0.92), accumRgb * fadeWeight);
  float outAlpha = clamp(accumAlpha * fadeWeight, 0.0, 0.66);
  if (max(max(premulRgb.r, premulRgb.g), premulRgb.b) <= 0.010) discard;
  gl_FragColor = vec4(premulRgb, outAlpha);
}
`

/** Builds a dynamic 4-vertex quad geometry whose vertices & UVs snap directly around Rig2dQuad_hero. */
export function createHeartSpriteAuraGeometry(): {
  readonly geometry: THREE.BufferGeometry
  readonly posAttr: THREE.BufferAttribute
  readonly uvAttr: THREE.BufferAttribute
} {
  const geometry = new THREE.BufferGeometry()
  const positions = new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1.5, 0, -0.5, 1.5, 0])
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1])
  const posAttr = new THREE.BufferAttribute(positions, 3)
  posAttr.setUsage(THREE.DynamicDrawUsage)
  const uvAttr = new THREE.BufferAttribute(uvs, 2)
  uvAttr.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', posAttr)
  geometry.setAttribute('uv', uvAttr)
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  return { geometry, posAttr, uvAttr }
}

/** Creates the NOSTRA-style Volumetric Pixel-Plume ShaderMaterial for all 15 Heart Methods. */
export function createHeartFlowSealShaderMaterial(fallbackTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSpriteMap: { value: fallbackTex },
      uHasSprite: { value: 0 },
      uPropSide: { value: 0 },
      uAtlasSize: { value: new THREE.Vector2(2048, 2048) },
      uCellBounds: { value: new THREE.Vector4(0, 0, 1, 1) },
      uQuadUvBounds: { value: new THREE.Vector4(-0.55, -0.11, 1.55, 1.43) },
      uSpineFootUv: { value: new THREE.Vector2(0.5, 0.0) },
      uUvToMeter: { value: new THREE.Vector2(0.82, 1.50) },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uTier: { value: 1 },
      uStack01: { value: 0 },
      uFusion01: { value: 0 },
      uReactive01: { value: 0 },
      uPulse01: { value: 0 },
      uResting01: { value: 0 },
      uArchetype: { value: 0 },
      uInkColor: { value: new THREE.Color(0x101b16) },
      uPrimaryColor: { value: new THREE.Color(0x4fb396) },
      uAccentColor: { value: new THREE.Color(0xe2fff3) },
      uReactiveColor: { value: new THREE.Color(0xfff3cb) },
    },
    vertexShader: SPRITE_AURA_VERT,
    fragmentShader: SPRITE_AURA_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    toneMapped: false,
  })
}
