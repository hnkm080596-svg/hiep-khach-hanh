// NOSTRA-style Sprite-Emitted Volumetric Pixel-Plume Aura ShaderMaterial for all 15 Wuxia v3.4 Heart Methods.
// Calibrated to the exact 18x33 hero sprite cell scale (1 atlas texel = 4.56cm in hero_mortal_auth.sheet.json):
//   - Zero 1-2px sprite selection outline (protects 100% of the hero dark pixel-art outline).
//   - Height-aware spine-local body mask excludes handheld night lanterns (|x|=0.43..0.84m, y=0.07..0.71m),
//     lantern sticks, umbrellas, and fishing rods across all 15 scrolls (T1..T5).
//   - Smooth emerge01 gather-in on equip (zero wide flare on activation).
//   - Bespoke visual identity per scroll (uArchetype 0..14) with strict T1 < T2 < T3 < T4 < T5 progression:
//       0: T1 co_ban_noi_cong               (Celadon-Jade Tho Nap breath & 6 spirit motes)
//       1: T2 thieu_lam_thien_tong_van_thu  (Sandalwood-Gold 3-column Zen incense, Tue Quang halo & + sarira)
//       2: T2 vo_dang_noi_dan_tam_phap      (Cyan-Jade figure-8 Tieu Chu Thien spiral & Dantian elixir pearl)
//       3: T3 thieu_lam_kim_chung_trao      (Pixel-stepped Golden Bell ward silhouette & sonic chime ripples)
//       4: T3 vo_dang_cuu_duong_cong        (Warm Dawn Sun-Crest 5-ray morning yang & rising heat-shimmer)
//       5: T3 giang_ho_van_doc_chan_kinh    (Dark-Violet miasma halo, Venom-Green boiling clouds & 2x2 poison bubbles)
//       6: T3 giang_ho_huyen_am_tam_phap    (Crystalline Ice-Blue chill mist & 3x3 + / X pixel snowflakes)
//       7: T3 giang_ho_thien_nhan_quyet     (28-deg slanted Razor-Wind Crimson slashes & 1x3 blade sparks)
//       8: T4 thieu_lam_cuu_duong_cong      (Roaring 3-tone Blazing Solar Fire & Solar Wheel berserk halo)
//       9: T4 vo_dang_thai_cuc_than_cong    (Swirling Yin-Yang Dual-Polarity Teal-Jade x Moon-Silver vortex)
//      10: T4 giang_ho_than_chieu_cong      (Serene Moonlight-Gold Soul Pillar & 3x3 sacred diamond stars)
//      11: T5 thieu_lam_dich_can_kinh       (Majestic 12-Ray Rotating Bodhi Buddha-Halo & supreme golden mantle)
//      12: T5 vo_dang_thuan_duong_vo_cuc    (Royal Violet Tu Khi Dong Lai clouds + Golden Pure-Yang lightning arcs)
//      13: T5 giang_ho_thai_huyen_than_cong (Midnight-Azure Astral Nebula + vertical Silver-Cyan Sword-Qi streaks)
//      14: T5 giang_ho_bac_minh_than_cong   (Sumi-e Black-Ink & Silver Inward-Absorbing Abyssal Vortex + Lang Ba fusion)
// Follows ws3d-vfx-shader-craft: toneMapped=false, depthWrite=false, premultiplied luminous blend, rest RGB <= 0.92.

import * as THREE from 'three'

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

// Evaluates 6..14 tier-graduated pixel-locked spirit motes with bespoke per-archetype shapes & trajectories.
void evalArchetypeMotes(
  int arch,
  float moteCountF,
  vec2 subPx,
  vec2 subAtlas,
  float tStep,
  float sizeBoost,
  out float backMote,
  out float frontMote,
  out float motePol01
) {
  backMote = 0.0;
  frontMote = 0.0;
  motePol01 = 0.5;
  float spineSubX = floor(uSpineFootUv.x * subAtlas.x + 0.5);
  float footSubY = floor(uSpineFootUv.y * subAtlas.y + 0.5);
  float meterToSubX = subAtlas.x / max(0.2, abs(uUvToMeter.x));
  float meterToSubY = subAtlas.y / max(0.2, abs(uUvToMeter.y));
  float spreadScale = 0.24 + 0.022 * clamp(uTier - 1.0, 0.0, 4.0);
  float spreadX = clamp(spreadScale * meterToSubX, 6.0, 16.0);
  float bodySubH = clamp(1.38 * meterToSubY, 36.0, 76.0);

  float speedRate = 0.36;
  if (arch == 1 || arch == 3 || arch == 10 || arch == 11) speedRate = 0.30;
  else if (arch == 5 || arch == 6) speedRate = 0.25;
  else if (arch == 7 || arch == 8 || arch == 13) speedRate = 0.52;
  else if (arch == 14) speedRate = 0.42 + 0.12 * uFusion01;

  for (int i = 0; i < 14; i++) {
    float fi = float(i);
    if (fi >= moteCountF) break;
    float clock = tStep * speedRate + fi / moteCountF;
    float cycleIdx = floor(clock);
    float phase = fract(clock);
    float fade = smoothstep(0.0, 0.18, phase) * smoothstep(1.0, 0.66, phase);
    float seed = hash12(vec2(fi * 13.7 + float(arch) * 19.3, cycleIdx));
    float anchorSide = mod(fi, 2.0) < 0.5 ? -1.0 : 1.0;

    float mx = spineSubX;
    float my = footSubY;

    if (arch == 14) {
      // Bac Minh Than Cong: inward-absorbing spiral pulling external Qi motes INTO the Dantian!
      float dantianSubY = footSubY + floor(bodySubH * mix(0.52, 0.38, uResting01));
      float startAng = fi * 2.39996 + cycleIdx * 1.1;
      float spinAng = startAng + phase * (2.6 + 1.4 * uFusion01);
      float rad = mix(spreadX * 1.32, 1.5, phase);
      mx = spineSubX + floor(cos(spinAng) * rad + 0.5);
      my = dantianSubY + floor(sin(spinAng) * rad * 0.85 + 0.5);
    } else {
      float laneX = anchorSide * (0.22 + 0.74 * fract(fi * 0.37)) * spreadX + (seed - 0.5) * 3.2;
      float swayAmp = (arch == 1 || arch == 10 || arch == 13) ? 1.0 : ((arch == 2 || arch == 9) ? 2.8 : 1.8);
      float swayPx = floor(sin(phase * 6.2831 + fi * 1.9) * swayAmp + 0.5);
      if (arch == 7) {
        // Thien Nhan Quyet: slanted razor wind trajectory.
        swayPx = floor(phase * 5.0 * anchorSide + 0.5);
      }
      mx = spineSubX + floor(laneX + 0.5) + swayPx;
      float startRatio = 0.18 + 0.38 * fract(fi * 0.61);
      float travelBase = 14.0 + 3.2 * clamp(uTier - 1.0, 0.0, 4.0);
      if (arch == 8 || arch == 13) travelBase += 5.0;
      my = footSubY + floor(bodySubH * startRatio) + floor((travelBase + 7.0 * sizeBoost) * phase + 0.5);
    }

    vec2 d = abs(subPx - vec2(mx, my));
    float hitCore = step(d.x, 0.45) * step(d.y, 0.45);
    float mVal = 0.0;

    if (arch == 5) {
      // Van Doc Chan Kinh: 2x2 hollow pixel venom bubbles / spores.
      vec2 bd = subPx - vec2(mx, my);
      float ring2x2 = step(-0.5, bd.x) * step(bd.x, 1.45) * step(-0.5, bd.y) * step(bd.y, 1.45);
      float hollow = (i == 0 || i == 3 || i == 6) ? (0.45 + 0.55 * abs(bd.x - bd.y)) : 1.0;
      mVal = ring2x2 * hollow * fade;
    } else if (arch == 6) {
      // Huyen Am Tam Phap: 3x3 + and X crystalline snowflakes (NOSTRA Quiet Choir style).
      float plusArm = (step(d.x, 0.45) * step(d.y, 1.45) + step(d.y, 0.45) * step(d.x, 1.45)) * 0.56;
      float diagArm = step(abs(d.x - 1.0), 0.45) * step(abs(d.y - 1.0), 0.45) * 0.48;
      float snow = (mod(fi, 2.0) < 0.5) ? max(hitCore, min(0.62, plusArm)) : max(hitCore, diagArm);
      mVal = snow * fade * (0.76 + 0.24 * sin(phase * 12.56 + fi));
    } else if (arch == 7 || arch == 13) {
      // Thien Nhan / Thai Huyen: 1x3 & 1x4 razor blade / astral sword-intent streaks!
      float streakLen = arch == 13 ? 2.45 : 1.45;
      float bladeStreak = step(d.x, 0.45) * step(d.y, streakLen) * (1.0 - d.y / (streakLen + 0.8));
      float starCross = (arch == 13 && (i == 0 || i == 5 || i == 10))
        ? (step(d.y, 0.45) * step(d.x, 1.45) * 0.55) : 0.0;
      mVal = max(max(hitCore, bladeStreak * 0.82), starCross) * fade;
    } else if ((arch == 1 || arch == 3 || arch == 10 || arch == 11 || arch == 12) && mod(fi, 3.0) < 0.5) {
      // Sacred 3x3 + Dharma / Immortal star crosses & diamonds.
      float arms = (step(d.x, 0.45) * step(d.y, 1.45) + step(d.y, 0.45) * step(d.x, 1.45)) * 0.54;
      float twinkle = 0.75 + 0.25 * sin(phase * 12.566 + fi);
      mVal = max(hitCore, min(0.60, arms)) * fade * twinkle;
    } else if (arch == 2 && (i == 0 || i == 4)) {
      // Vo Dang Noi Dan: 1x3 vertical elixir dew drop.
      float drop = step(d.x, 0.45) * step(d.y, 1.45) * mix(1.0, 0.52, d.y);
      mVal = drop * fade;
    } else {
      float hitTail = step(d.x, 0.45) * step(abs(subPx.y - (my - 1.0)), 0.45)
        * smoothstep(0.22, 0.52, fade) * 0.48;
      mVal = max(hitCore, hitTail) * fade;
    }

    if (mVal > max(backMote, frontMote)) {
      motePol01 = mod(fi, 2.0) < 0.5 ? 0.0 : 1.0;
    }
    if (i == 1 || i == 4 || i == 9 || i == 12) {
      frontMote = max(frontMote, mVal);
    } else {
      backMote = max(backMote, mVal);
    }
  }
}

void main() {
  if (uOpacity <= 0.01) discard;

  vec2 quad01 = (vUv - uQuadUvBounds.xy) / max(vec2(1e-4), uQuadUvBounds.zw - uQuadUvBounds.xy);
  float quadFade = smoothstep(0.0, 0.13, quad01.x) * smoothstep(1.0, 0.87, quad01.x)
    * smoothstep(0.0, 0.11, quad01.y) * smoothstep(1.0, 0.84, quad01.y);
  if (quadFade <= 0.005) discard;

  int arch = int(floor(uArchetype + 0.5));
  float tierIdx = clamp(uTier - 1.0, 0.0, 4.0);
  vec2 fragLocalM = uvToLocalMeters(vUv);

  // Height-aware lateral guard: cuts tightly at |x|=0.44m in the lower lantern zone (y < 0.82m) so NO scroll
  // ever touches the handheld night lantern (|x|=0.45..0.84m, y=0.07..0.71m), while opening up around
  // shoulders & crown (y >= 0.92m) for higher-tier T3..T5 grandeur!
  float upperTierSpanM = 0.48 + 0.055 * tierIdx;
  float lanternHeightZone = 1.0 - smoothstep(0.74, 0.94, fragLocalM.y);
  float maxLateralM = mix(upperTierSpanM, 0.44, lanternHeightZone);
  float lateralGuard = smoothstep(maxLateralM, maxLateralM - 0.15, abs(fragLocalM.x));
  if (lateralGuard <= 0.004) discard;

  vec2 safeAtlas = max(vec2(24.0), uAtlasSize);
  vec2 texel = 1.0 / safeAtlas;
  vec2 pxIdx = floor(vUv * safeAtlas);
  vec2 heroUv = (pxIdx + 0.5) / safeAtlas;
  vec2 subAtlas = safeAtlas * 2.0;
  vec2 subPx = floor(vUv * subAtlas);
  vec2 plumeUv = (subPx + 0.5) / subAtlas;

  float h01 = clamp(fragLocalM.y / 1.46, -0.25, 1.75);
  float tStep = floor(uTime * 12.0) / 12.0;
  float breathRate = (arch == 1 || arch == 3 || arch == 9 || arch == 10 || arch == 11) ? 1.75 : ((arch == 7 || arch == 8 || arch == 13) ? 2.8 : 2.1);
  float breath01 = 0.5 + 0.5 * sin(uTime * breathRate);
  float activeState01 = clamp(max(uResting01, max(uReactive01 * 0.85, uStack01 * 0.75)), 0.0, 1.0);
  float emerge01 = smoothstep(0.0, 0.88, uOpacity);
  float sizeBoost = clamp(0.34 * activeState01 + 0.15 * breath01, 0.0, 1.0);
  float lumBoost = clamp(sizeBoost + 0.45 * uPulse01, 0.0, 1.0);

  // Per-archetype flow coordinate warp & scroll speed on the 2x fine pixel-art grid.
  vec2 flowScale = vec2(0.135, 0.088);
  float flowSpeed = 2.55;
  vec2 flowWarp = vec2(0.0);
  if (arch == 1 || arch == 10 || arch == 11) {
    flowScale = vec2(0.155, 0.070);
    flowSpeed = 2.10;
  } else if (arch == 2) {
    // Vo Dang Noi Dan figure-8 Tieu Chu Thien weave.
    flowScale = vec2(0.14, 0.082);
    flowSpeed = 2.30;
    flowWarp.x = sin(subPx.y * 0.13 - tStep * 2.3) * 0.75;
  } else if (arch == 4) {
    flowSpeed = 3.10;
  } else if (arch == 5) {
    // Van Doc heavy boiling miasma.
    flowScale = vec2(0.115, 0.095);
    flowSpeed = 1.85;
    flowWarp.x = cos(subPx.y * 0.11 + tStep * 1.6) * 0.55;
  } else if (arch == 6) {
    // Huyen Am slow crystalline frost drift.
    flowScale = vec2(0.145, 0.092);
    flowSpeed = 1.60;
  } else if (arch == 7) {
    // Thien Nhan 28-deg slanted razor wind slashes.
    flowScale = vec2(0.175, 0.095);
    flowSpeed = 4.20;
    flowWarp.x = -subPx.y * 0.068;
  } else if (arch == 8) {
    // Thieu Lam Cuu Duong roaring solar fire.
    flowScale = vec2(0.145, 0.078);
    flowSpeed = 3.75;
  } else if (arch == 9) {
    // Vo Dang Thai Cuc rotational Yin-Yang swirl.
    flowScale = vec2(0.125, 0.080);
    flowSpeed = 2.25;
    flowWarp.x = sin(subPx.y * 0.11 - tStep * 2.0) * 0.95;
  } else if (arch == 12) {
    flowScale = vec2(0.130, 0.074);
    flowSpeed = 2.75;
  } else if (arch == 13) {
    // Thai Huyen vertical astral sword-intent streams.
    flowScale = vec2(0.210, 0.058);
    flowSpeed = 3.90;
  } else if (arch == 14) {
    // Bac Minh REVERSED inward-pulling vortex flow!
    flowScale = vec2(0.130, 0.085);
    flowSpeed = -(2.10 + 1.10 * uFusion01);
  }

  vec2 flowGrid = vec2(subPx.x * flowScale.x, subPx.y * flowScale.y - tStep * flowSpeed) + flowWarp;
  float qiWave = fbmQi(flowGrid, tStep);
  float fineWave = vnoise(vec2(subPx.x * 0.27 + 9.4, subPx.y * 0.18 - tStep * (abs(flowSpeed) * 1.38)));
  if (arch == 5) {
    // Rounded boiling poison cloud pockets.
    qiWave = mix(qiWave, 1.0 - abs(qiWave * 2.0 - 1.0), 0.52);
  } else if (arch == 6) {
    // Sharp angular frost-crystal facets.
    qiWave = clamp(pow(qiWave, 1.18) * 1.12, 0.0, 1.0);
  }

  // Dual-polarity angle for Thai Cuc (arch 9) & inward spiral for Bac Minh (arch 14).
  float centerChestY = mix(0.82, 0.60, uResting01);
  vec2 relChest = vec2(fragLocalM.x, fragLocalM.y - centerChestY);
  float chestR = length(relChest);
  float chestAng = atan(relChest.y, relChest.x);
  float yangPol01 = 0.5 + 0.5 * sin(chestAng - uTime * 1.35 + chestR * 6.2);

  float moteCountF = 6.0 + 2.0 * tierIdx;
  float backMote = 0.0;
  float frontMote = 0.0;
  float motePol01 = 0.5;
  evalArchetypeMotes(arch, moteCountF, subPx, subAtlas, tStep, sizeBoost, backMote, frontMote, motePol01);

  float rawCenterA = sampleRawSpriteAlpha(heroUv);
  float topFadeEnd = 1.36 + 0.085 * tierIdx;
  float bodyVertical = smoothstep(0.02, 0.17, h01) * smoothstep(topFadeEnd, 0.80 + 0.04 * tierIdx, h01);

  if (rawCenterA > 0.5) {
    // Discard immediately on handheld night lantern, stick, umbrella, or far weapon pixels!
    if (abs(fragLocalM.x) > 0.30 || fragLocalM.y > 1.48) discard;

    // Protect 100% of the hero 1px dark pixel-art outline (zero sprite-border highlight!).
    float aL1 = sampleRawSpriteAlpha(heroUv + vec2(-texel.x, 0.0));
    float aR1 = sampleRawSpriteAlpha(heroUv + vec2( texel.x, 0.0));
    float aU1 = sampleRawSpriteAlpha(heroUv + vec2(0.0,  texel.y));
    float aD1 = sampleRawSpriteAlpha(heroUv + vec2(0.0, -texel.y));
    float deepInterior = min(min(aL1, aR1), min(aU1, aD1));

    float chestTop = 0.64 + 0.03 * tierIdx;
    float frontTorsoMask = deepInterior * smoothstep(0.10, 0.24, h01) * smoothstep(chestTop, chestTop - 0.20, h01)
      * smoothstep(0.28, 0.14, abs(fragLocalM.x));
    float frontWisp = smoothstep(0.54, 0.80, qiWave) * frontTorsoMask * ((0.14 + 0.015 * tierIdx) + 0.13 * lumBoost);

    float coreOrganGlow = 0.0;
    if (arch == 1 || arch == 11) {
      float cd = length(vec2(fragLocalM.x / 0.15, (fragLocalM.y - 0.74) / 0.24));
      coreOrganGlow = deepInterior * smoothstep(1.0, 0.15, cd) * (0.08 + 0.07 * breath01 + 0.07 * activeState01);
    } else if (arch == 2 || arch == 14) {
      // Lower Dantian pearl / Bac Minh abyssal Dantian sink.
      float dyTarget = mix(0.56, 0.38, uResting01);
      float dd = length(vec2(fragLocalM.x / 0.13, (fragLocalM.y - dyTarget) / 0.17));
      coreOrganGlow = deepInterior * smoothstep(1.0, 0.12, dd) * (0.11 + 0.09 * breath01 + 0.08 * activeState01);
    }

    float moteHit = frontMote * smoothstep(0.08, 0.20, h01) * (0.72 + 0.24 * lumBoost);
    float inGlow = clamp((frontWisp + coreOrganGlow + moteHit) * uOpacity * quadFade * lateralGuard, 0.0, 0.76);
    if (inGlow <= 0.012) discard;

    vec3 baseInCol = uPrimaryColor;
    if (arch == 9) baseInCol = mix(uPrimaryColor, uAccentColor, yangPol01);
    else if (arch == 12) baseInCol = mix(uPrimaryColor, uAccentColor, 0.55);
    vec3 inCol = mix(baseInCol, uAccentColor, moteHit > 0.15 ? 0.86 : 0.48);
    inCol = mix(inCol, uReactiveColor, clamp(uPulse01 * 0.40, 0.0, 0.40));
    float inAlpha = clamp(moteHit * 0.46 + (frontWisp + coreOrganGlow) * 0.23, 0.0, 0.50) * uOpacity * quadFade * lateralGuard;
    if (arch == 14) {
      // Subtle sumi-e ink-and-silver Dantian swirl inside torso.
      float inkMix = smoothstep(0.62, 0.35, qiWave) * 0.55;
      vec3 bmRgb = mix(inCol * inGlow * 0.82, uInkColor * 0.35, inkMix);
      gl_FragColor = vec4(min(vec3(0.88), bmRgb), clamp(inAlpha + inkMix * 0.16 * frontTorsoMask, 0.0, 0.52));
      return;
    }
    gl_FragColor = vec4(min(vec3(0.88), inCol * inGlow * 0.88), inAlpha);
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

  float swayMul = (arch == 1 || arch == 3 || arch == 10 || arch == 11 || arch == 13) ? 0.62 : ((arch == 2 || arch == 9) ? 1.25 : 1.0);
  float swayA = sin(subPx.y * 0.18 - tStep * 2.8) * 1.1 * swayMul;
  float swayB = sin(subPx.y * 0.12 - tStep * 2.8 + 1.3) * 1.9 * swayMul;
  if (arch == 7) {
    // Slanted wind offset so plumes whip diagonally!
    swayA += 1.6;
    swayB += 2.8;
  }

  // Strict tier graduation in rising plume height: T1=1.00, T2=1.18, T3=1.34, T4=1.50, T5=1.68!
  float tierReach = 1.0 + 0.17 * tierIdx;
  if (arch == 14) tierReach = 1.42;
  float plumeReach = mix(0.68, 1.0, emerge01) * tierReach * (1.0 + 0.22 * sizeBoost);
  float plumeEmit =
      0.24 * sampleHeroBodyAlpha(plumeUv + vec2(swayA * 0.35 * texel.x, -1.4 * plumeReach * texel.y))
    + 0.18 * sampleHeroBodyAlpha(plumeUv + vec2((swayA * 0.7 - 1.3) * texel.x, -2.8 * plumeReach * texel.y))
    + 0.18 * sampleHeroBodyAlpha(plumeUv + vec2((swayA * 0.7 + 1.3) * texel.x, -2.8 * plumeReach * texel.y))
    + 0.13 * sampleHeroBodyAlpha(plumeUv + vec2((swayB - 1.8) * texel.x, -4.6 * plumeReach * texel.y))
    + 0.13 * sampleHeroBodyAlpha(plumeUv + vec2((swayB + 1.8) * texel.x, -4.6 * plumeReach * texel.y))
    + 0.09 * sampleHeroBodyAlpha(plumeUv + vec2(swayB * 0.9 * texel.x, -6.8 * plumeReach * texel.y))
    + 0.05 * sampleHeroBodyAlpha(plumeUv + vec2(-swayA * 0.8 * texel.x, -9.2 * plumeReach * texel.y));

  float halo01 = smoothstep(0.032, 0.46, haloSum) * (0.80 + 0.20 * qiWave) * bodyVertical * emerge01;
  halo01 *= ((0.86 + 0.05 * tierIdx) + 0.26 * sizeBoost);

  // Bespoke per-scroll sacred / martial backdrop motif & plume column sculpting!
  float motifGlow = 0.0;
  float sharpAccent = 0.0;
  float plumeBias = 1.0;

  if (arch == 1) {
    // T2 Shaolin Thien Tong Van Thu: serene Tue Quang crown glow + 3 upright incense streams.
    float cy = mix(1.08, 0.86, uResting01);
    float cd = length(vec2(fragLocalM.x / 0.30, (fragLocalM.y - cy) / 0.34));
    motifGlow = smoothstep(1.0, 0.18, cd) * smoothstep(0.02, 0.18, haloSum) * (0.34 + 0.14 * breath01 + 0.18 * activeState01);
    plumeBias = 0.86 + 0.18 * cos(fragLocalM.x * 23.0 + sin(subPx.y * 0.10 - tStep * 2.0) * 0.8);
  } else if (arch == 2) {
    // T2 Vo Dang Noi Dan: lower Dantian elixir aura swell + twin helical Chu Thien wave.
    float dy = mix(0.58, 0.40, uResting01);
    float dd = length(vec2(fragLocalM.x / 0.27, (fragLocalM.y - dy) / 0.28));
    motifGlow = smoothstep(1.0, 0.15, dd) * smoothstep(0.02, 0.16, haloSum) * (0.32 + 0.16 * breath01 + 0.16 * activeState01);
    plumeBias = 0.84 + 0.22 * sin(fragLocalM.x * 16.0 + fragLocalM.y * 5.2 - tStep * 2.4);
  } else if (arch == 3) {
    // T3 Shaolin Kim Chung Trao: pixel-stepped Golden Bell protective ward silhouette + sonic chime ripples!
    vec2 subLocalM = uvToLocalMeters(plumeUv);
    float bellTop = mix(1.42, 1.14, uResting01);
    float bellT = clamp((subLocalM.y - 0.10) / max(0.3, bellTop - 0.10), 0.0, 1.0);
    float flareSkirt = 0.045 * exp(-pow((bellT - 0.08) / 0.11, 2.0));
    float domeCap = smoothstep(1.0, 0.72, bellT);
    float bellHalfW = (mix(0.32, 0.23, bellT) * mix(0.55, 1.0, domeCap) + flareSkirt) * mix(0.75, 1.0, emerge01);
    float inBellY = step(0.08, subLocalM.y) * step(subLocalM.y, bellTop);
    float bellEdgeDist = abs(abs(subLocalM.x) - bellHalfW);
    float bellRim = inBellY * smoothstep(0.055, 0.012, bellEdgeDist) * smoothstep(0.01, 0.14, haloSum);
    float topArch = inBellY * smoothstep(0.86, 0.98, bellT) * step(abs(subLocalM.x), bellHalfW) * 0.75;
    float sonicWave = 0.68 + 0.32 * sin(subLocalM.y * 22.0 + tStep * 5.5);
    sharpAccent = max(bellRim, topArch) * sonicWave * (0.48 + 0.26 * activeState01 + 0.24 * uPulse01);
    motifGlow = inBellY * step(abs(subLocalM.x), bellHalfW) * smoothstep(0.01, 0.15, haloSum) * 0.26;
  } else if (arch == 4) {
    // T3 Vo Dang Cuu Duong Cong: Rising Dawn Sun-Crest with 5 warm morning sunbeams behind shoulders.
    float sy = mix(0.92, 0.70, uResting01);
    vec2 sd = vec2(fragLocalM.x, fragLocalM.y - sy);
    float sr = length(sd / vec2(0.34, 0.38));
    float rays5 = sd.y > -0.05 ? pow(max(0.0, 0.5 + 0.5 * cos(atan(sd.y, sd.x) * 5.0 - 1.57)), 2.2) : 0.0;
    motifGlow = smoothstep(1.05, 0.15, sr) * (0.65 + 0.45 * rays5) * smoothstep(0.02, 0.16, haloSum) * (0.38 + 0.18 * activeState01);
  } else if (arch == 8) {
    // T4 Shaolin Cuu Duong Cong: Blazing Solar Wheel (Nhat Luan) + roaring fire columns!
    float sy = mix(0.96, 0.74, uResting01);
    vec2 sd = vec2(fragLocalM.x, fragLocalM.y - sy);
    float sr = length(sd / vec2(0.38, 0.42));
    float solarRing = smoothstep(0.95, 0.58, sr) * (0.65 + 0.35 * smoothstep(0.30, 0.68, sr));
    motifGlow = solarRing * smoothstep(0.02, 0.14, haloSum) * (0.46 + 0.26 * activeState01);
    plumeBias = 0.85 + 0.24 * sin(subPx.x * 0.35 + sin(subPx.y * 0.16 - tStep * 4.0));
  } else if (arch == 9) {
    // T4 Vo Dang Thai Cuc Than Cong: Swirling Yin-Yang Taiji vortex behind torso!
    float tr = length(relChest / vec2(0.38, 0.42));
    float taijiSwirl = smoothstep(1.02, 0.14, tr) * (0.72 + 0.28 * sin(chestAng * 2.0 - uTime * 2.7 + tr * 8.0));
    motifGlow = taijiSwirl * smoothstep(0.02, 0.14, haloSum) * (0.42 + 0.20 * activeState01);
  } else if (arch == 10) {
    // T4 Giang Ho Than Chieu Cong: Serene Moonlight Soul Pillar rising straight behind spine!
    float pillarX = exp(-pow(fragLocalM.x / 0.21, 2.0));
    float pillarY = smoothstep(0.04, 0.28, h01) * smoothstep(1.56, 0.92, h01);
    motifGlow = pillarX * pillarY * smoothstep(0.015, 0.12, haloSum + plumeEmit * 0.5) * (0.48 + 0.22 * activeState01);
    plumeBias = 0.82 + 0.26 * pillarX;
  } else if (arch == 11) {
    // T5 Shaolin Dich Can Kinh: Radiant 12-Ray Rotating Bodhi Buddha-Halo behind head & shoulders!
    float by = mix(1.08, 0.84, uResting01);
    vec2 bd = vec2(fragLocalM.x, fragLocalM.y - by);
    float br = length(bd / vec2(0.45, 0.46));
    float bAng = atan(bd.y, bd.x) - tStep * 0.55;
    float rays12 = pow(max(0.0, 0.5 + 0.5 * cos(bAng * 12.0)), 2.6);
    float outerRing = smoothstep(1.02, 0.72, br) * smoothstep(0.42, 0.68, br);
    motifGlow = smoothstep(1.04, 0.16, br) * (0.62 + 0.48 * rays12) * smoothstep(0.01, 0.12, haloSum + 0.08) * (0.48 + 0.22 * activeState01);
    sharpAccent = outerRing * (0.55 + 0.45 * rays12) * smoothstep(0.01, 0.12, haloSum + 0.06) * (0.42 + 0.22 * lumBoost);
  } else if (arch == 12) {
    // T5 Vo Dang Thuan Duong Vo Cuc: Royal Violet Tu Khi clouds + crisp Pure-Yang lightning filaments!
    float vy = mix(0.96, 0.74, uResting01);
    float vr = length(vec2(fragLocalM.x / 0.44, (fragLocalM.y - vy) / 0.48));
    motifGlow = smoothstep(1.04, 0.16, vr) * smoothstep(0.015, 0.14, haloSum) * (0.48 + 0.20 * activeState01);
    float ridge = 1.0 - abs(fineWave * 2.0 - 1.0);
    sharpAccent = step(0.84, ridge) * smoothstep(0.06, 0.26, plumeEmit + haloSum * 0.5) * bodyVertical * (0.62 + 0.25 * lumBoost);
  } else if (arch == 13) {
    // T5 Giang Ho Thai Huyen Than Cong: Astral Sword-Poem Nebula + vertical Sword-Qi starlight filaments!
    float swordHarmonic = pow(max(0.0, 0.5 + 0.5 * cos(subPx.x * 0.78 + sin(subPx.y * 0.09 - tStep * 3.0) * 0.9)), 3.2);
    plumeBias = 0.78 + 0.42 * swordHarmonic;
    sharpAccent = step(0.72, swordHarmonic) * step(0.32, plumeEmit + haloSum * 0.35) * bodyVertical * (0.58 + 0.24 * lumBoost);
    motifGlow = smoothstep(0.02, 0.22, haloSum) * bodyVertical * 0.38;
  } else if (arch == 14) {
    // T5 Giang Ho Bac Minh Than Cong: Inward-Absorbing Sumi-e Ink & Silver Abyssal Vortex!
    float vr = length(relChest / vec2(0.44, 0.48));
    float spiralArms = 0.5 + 0.5 * sin(chestAng * 3.0 + vr * 13.0 + tStep * (3.6 + 1.8 * uFusion01));
    motifGlow = smoothstep(1.05, 0.10, vr) * smoothstep(0.015, 0.14, haloSum + 0.04) * (0.45 + 0.35 * spiralArms);
    if (uFusion01 > 0.5) {
      // 8-spoke Bagua fusion ripple synced with 2.4m underfoot Lang Ba Cuu Cung Do!
      float bagua8 = pow(max(0.0, 0.5 + 0.5 * cos(chestAng * 8.0 - tStep * 2.4)), 3.0);
      sharpAccent = smoothstep(0.96, 0.48, vr) * smoothstep(0.24, 0.46, vr) * bagua8 * 0.52;
    }
    plumeBias = 0.74 + 0.46 * spiralArms;
  }

  halo01 = max(halo01, motifGlow * emerge01);

  float sculptedPlume = (plumeEmit * 0.78 + haloSum * 0.28) * (0.24 + 1.12 * qiWave)
    * (0.82 + 0.26 * fineWave) * plumeBias * bodyVertical * mix(0.76, 1.0, emerge01);
  sculptedPlume *= ((0.90 + 0.045 * tierIdx) + 0.24 * sizeBoost);

  float midThresh = 0.28 - 0.014 * tierIdx;
  float coreThresh = 0.49 - 0.018 * tierIdx;
  float crestThresh = 0.67 - 0.018 * tierIdx;
  float midPlumeBand = step(midThresh, sculptedPlume);
  float corePlumeBand = step(coreThresh, sculptedPlume);
  float crestPlumeBand = uTier >= 1.5 ? step(crestThresh, sculptedPlume) : 0.0;
  float moteSpark = (backMote + frontMote * 0.65) * (0.85 + 0.25 * lumBoost) * emerge01;

  float totalSignal = max(max(halo01 * 0.48, midPlumeBand * 0.56), max(moteSpark, sharpAccent));
  if (totalSignal <= 0.012) discard;

  // Dedicated Sumi-e Black-Ink + Silver-White Qi rendering for #15 Bac Minh Than Cong (arch == 14)!
  if (arch == 14) {
    vec3 inkCol = vec3(0.03, 0.045, 0.068);
    vec3 silverMid = uPrimaryColor * 0.82;
    vec3 silverBright = uAccentColor * 0.94;

    // Dark ink vortex halo attenuates bright background while silver inward spiral arms glow luminously!
    float inkDensity = clamp((halo01 * 0.48 + midPlumeBand * 0.16) * (1.0 - corePlumeBand * 0.55), 0.0, 0.54);
    vec3 bmRgb = inkCol * inkDensity;
    float bmAlpha = inkDensity;

    if (corePlumeBand > 0.5 || sharpAccent > 0.08) {
      vec3 sCol = crestPlumeBand > 0.5 ? silverBright : silverMid;
      float sLum = max(crestPlumeBand > 0.5 ? (0.68 + 0.16 * lumBoost) : (0.46 + 0.12 * lumBoost), sharpAccent * 0.82);
      bmRgb = max(bmRgb, sCol * sLum);
      bmAlpha = max(bmAlpha, 0.38);
    }
    if (moteSpark > 0.05) {
      bmRgb = max(bmRgb, silverBright * (0.82 * moteSpark));
      bmAlpha = max(bmAlpha, 0.52 * moteSpark);
    }
    float fw = uOpacity * quadFade * lateralGuard;
    gl_FragColor = vec4(min(vec3(0.90), bmRgb * fw), clamp(bmAlpha * fw, 0.0, 0.66));
    return;
  }

  // Color palette construction across the remaining 14 Heart Methods:
  vec3 haloCol = uPrimaryColor * (0.88 + 0.02 * tierIdx);
  vec3 midTone = mix(uPrimaryColor, uAccentColor, 0.40);
  vec3 brightCore = mix(uPrimaryColor, uAccentColor, 0.76);
  vec3 highCrest = mix(uAccentColor, uReactiveColor, 0.45);
  vec3 sparkCol = mix(uAccentColor, uReactiveColor, 0.38);

  if (arch == 5) {
    // Van Doc Chan Kinh: Toxic Purple miasma backlight -> vivid Venom-Green vapor tongues!
    haloCol = mix(uInkColor * 3.4, uAccentColor, 0.58);
    midTone = uPrimaryColor * 0.94;
    brightCore = mix(uPrimaryColor, uReactiveColor, 0.58);
    highCrest = uReactiveColor;
    sparkCol = mix(uReactiveColor, uAccentColor, 0.35);
  } else if (arch == 7) {
    // Thien Nhan Quyet: Deep Blood-Shadow crimson backlight -> blazing Scarlet-Amber razor blades!
    haloCol = uPrimaryColor * 0.76;
    midTone = mix(uPrimaryColor, uAccentColor, 0.28);
    brightCore = mix(uPrimaryColor, uAccentColor, 0.68);
  } else if (arch == 9) {
    // Vo Dang Thai Cuc Than Cong: Dual-Polarity Yin (Teal-Jade) x Yang (Pure Moon-Silver) swirl!
    vec3 yinBase = uPrimaryColor * 0.88;
    vec3 yangBase = uAccentColor * 0.86;
    haloCol = mix(yinBase, yangBase, yangPol01 * 0.72);
    midTone = mix(uPrimaryColor, uAccentColor, 0.25 + 0.60 * yangPol01);
    brightCore = mix(uPrimaryColor, uAccentColor, 0.55 + 0.42 * yangPol01);
    sparkCol = mix(uPrimaryColor * 1.15, uAccentColor, motePol01);
  } else if (arch == 12) {
    // Vo Dang Thuan Duong Vo Cuc: Royal Immortal Violet (Tu Khi) clouds + Pure-Yang Gold core & lightning!
    haloCol = uPrimaryColor * 0.95;
    midTone = mix(uPrimaryColor, uAccentColor, 0.36);
    brightCore = mix(uPrimaryColor, uAccentColor, 0.78);
    highCrest = uReactiveColor;
  }

  float haloGain = 0.36 + 0.025 * tierIdx;
  vec3 accumRgb = mix(haloCol, midTone, motifGlow * 0.48) * (halo01 * haloGain);
  float accumAlpha = halo01 * (0.15 + 0.015 * tierIdx);

  if (midPlumeBand > 0.5) {
    vec3 tongueCol = crestPlumeBand > 0.5 ? highCrest : (corePlumeBand > 0.5 ? brightCore : midTone);
    float tongueLum = crestPlumeBand > 0.5
      ? (0.68 + 0.16 * lumBoost)
      : (corePlumeBand > 0.5 ? (0.58 + 0.16 * lumBoost) : (0.39 + 0.12 * lumBoost));
    float tongueA = crestPlumeBand > 0.5 ? 0.41 : (corePlumeBand > 0.5 ? 0.35 : 0.22);
    accumRgb = max(accumRgb, tongueCol * tongueLum);
    accumAlpha = max(accumAlpha, tongueA);
  }

  if (sharpAccent > 0.04) {
    vec3 accentRgb = (arch == 12 || arch == 3 || arch == 11) ? highCrest : brightCore;
    accumRgb = max(accumRgb, accentRgb * (0.76 * sharpAccent));
    accumAlpha = max(accumAlpha, 0.42 * sharpAccent);
  }

  if (moteSpark > 0.05) {
    accumRgb = max(accumRgb, sparkCol * (0.80 * moteSpark));
    accumAlpha = max(accumAlpha, 0.52 * moteSpark);
  }

  accumRgb = mix(accumRgb, uReactiveColor * 0.84, clamp(uPulse01 * 0.38, 0.0, 0.38));

  float fadeWeight = uOpacity * quadFade * lateralGuard;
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
      uAtlasSize: { value: new THREE.Vector2(2048, 2048) },
      uCellBounds: { value: new THREE.Vector4(0, 0, 1, 1) },
      uQuadUvBounds: { value: new THREE.Vector4(-0.22, -0.10, 1.22, 1.30) },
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
