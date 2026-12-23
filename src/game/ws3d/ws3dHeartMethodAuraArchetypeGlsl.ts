/**
 * Bespoke per-Heart-Method outer aura renderer (Tier 4-5 + delegation to Tier 1-3).
 *
 * Strictly NOSTRA volumetric pixel-plume & soft-light aesthetic:
 * - #8 Thieu Lam Cuu Duong / #4 Vo Dang Cuu Duong / #15 Nga Mi Cuu Duong:
 *   Unified NOSTRA Hearthguard blazing fire tongues recolored per sect.
 * - #9 Thai Cuc Than Cong: Authentic Black & White (Sumi-Ink Yin x Luminous Snow-White Yang)
 *   revolving plumes + counter-orbiting Black & White spirit pearls with opposite-polarity eyes.
 * - #10 Than Chieu Cong: Warm Chieu Menh Golden-Amber & Peach-Ivory soul radiance pulsing from chest.
 * - #11 Dich Can Kinh: Serene, gentle Zen Buddhist golden-ivory breath + delicate Bodhi wisps (zero lightning).
 * - #12 Thuan Duong Vo Cuc: Returns false so main shader executes user-approved Royal Violet + Gold clouds.
 * - #13 Thai Huyen Than Cong: Zero swords; NOSTRA "Stars of the Astral Path" downward sky shaft tapering cleanly
 *   at shoulder/chest height + crisp pixel-stepped body wisps (zero blurry lower-body fog).
 * - #14 Bac Minh Than Cong: Zero white-on-black dot speckles; smooth Northern-Abyss dark ocean shroud
 *   with 3 wide silky moonlit sea-cyan logarithmic vortex streams curling inward into the Dantian.
 */

export const HEART_AURA_TIER4_TO_5_OUTER_GLSL = /* glsl */ `
bool evalBespokeOuterArchetype(
  int arch,
  vec2 fragLocalM,
  vec2 pm,
  vec2 noisePx,
  float haloSum,
  float plumeEmit,
  float qiWave,
  float fineWave,
  float h01,
  float bodyVertical,
  float tStep,
  float sizeBoost,
  float activeState01,
  float lumBoost,
  float emerge01,
  float moteSpark,
  float moteTone01,
  out vec3 outRgb,
  out float outAlpha
) {
  outRgb = vec3(0.0);
  outAlpha = 0.0;

  if (arch <= 7) {
    return evalTier1To3OuterArchetype(
      arch, fragLocalM, pm, noisePx, haloSum, plumeEmit, qiWave, fineWave, h01, bodyVertical,
      tStep, sizeBoost, activeState01, lumBoost, emerge01, moteSpark, moteTone01, outRgb, outAlpha
    );
  }

  // #8 Thieu Lam Cuu Duong & #15 Nga Mi Cuu Duong share the exact NOSTRA blazing fire with sect colors:
  if (arch == 8 || arch == 15) {
    evalCuuDuongBlazingFire(arch, noisePx, haloSum, plumeEmit, h01, lumBoost, emerge01, moteSpark, outRgb, outAlpha);
    return true;
  }

  // #12 Thuan Duong Vo Cuc uses its dedicated user-approved Royal Violet + Gold block in main():
  if (arch == 12) {
    return false;
  }

  // #9 (T4 Vo Dang) THAI CUC THAN CONG: Authentic Monochrome Black & White (Den - Trang) Yin-Yang Qi!
  // Revolving Pitch-Black Sumi-Ink Yin plumes x Pure Luminous Snow-White Yang plumes + Black/White spirit pearls!
  if (arch == 9) {
    vec2 tcCenter = vec2(0.0, mix(0.76, 0.56, uResting01));
    vec2 tcRel = pm - tcCenter;
    float rotA = uTime * (1.15 + 0.45 * uFusion01);
    vec2 tcRot = vec2(
      tcRel.x * cos(rotA) - tcRel.y * sin(rotA),
      tcRel.x * sin(rotA) + tcRel.y * cos(rotA)
    );
    float sCurve = tcRot.x + 0.22 * sin(tcRot.y * 4.4);
    float yangPol = smoothstep(-0.075, 0.075, sCurve);

    float taijiWave = fbmQi(vec2(
      noisePx.x * 0.13 + sin(noisePx.y * 0.10 - tStep * 2.1) * 0.75,
      noisePx.y * 0.085 - tStep * 2.0
    ), tStep);
    float halo01 = smoothstep(0.028, 0.45, haloSum) * (0.82 + 0.18 * taijiWave)
      * bodyVertical * emerge01 * (0.94 + 0.22 * sizeBoost);
    float sculpted = (plumeEmit * 0.76 + haloSum * 0.30) * (0.26 + 1.10 * taijiWave)
      * (0.84 + 0.22 * fineWave) * bodyVertical * emerge01 * (0.96 + 0.20 * sizeBoost);

    float midBand = step(0.26, sculpted);
    float coreBand = step(0.47, sculpted);
    float seam = exp(-pow(sCurve / 0.042, 2.0)) * halo01;

    // Premultiplied Sumi-Ink Black vs Luminous Snow-White:
    vec3 yinHaloRgb = vec3(0.016, 0.018, 0.024) * halo01;
    float yinHaloA = halo01 * 0.48;
    vec3 yangHaloRgb = vec3(0.84, 0.87, 0.91) * (halo01 * 0.50);
    float yangHaloA = halo01 * 0.24;

    outRgb = mix(yinHaloRgb, yangHaloRgb, yangPol) + vec3(0.20, 0.22, 0.25) * seam;
    outAlpha = mix(yinHaloA, yangHaloA, yangPol);

    if (midBand > 0.5) {
      // Yin plumes: deep opaque Sumi-Ink core with subtle silver-charcoal outer edge so black reads on dark night ground!
      vec3 yinPlumeRgb = coreBand > 0.5 ? vec3(0.010, 0.012, 0.016) : vec3(0.11, 0.12, 0.14);
      float yinPlumeA = coreBand > 0.5 ? 0.64 : 0.48;
      // Yang plumes: pure luminous snow-white & warm ivory-white core!
      vec3 yangPlumeRgb = (coreBand > 0.5 ? vec3(0.92, 0.93, 0.95) : vec3(0.74, 0.77, 0.82))
        * (coreBand > 0.5 ? (0.84 + 0.08 * lumBoost) : (0.58 + 0.10 * lumBoost));
      float yangPlumeA = coreBand > 0.5 ? 0.44 : 0.28;

      outRgb = mix(yinPlumeRgb, max(outRgb, yangPlumeRgb), yangPol);
      outAlpha = max(outAlpha, mix(yinPlumeA, yangPlumeA, yangPol));
    }

    if (moteSpark > 0.05) {
      bool isDarkOrb = (moteTone01 < 0.15) || (moteTone01 >= 0.60 && moteTone01 <= 0.85);
      if (isDarkOrb) {
        float orbA = clamp(0.74 * moteSpark, 0.0, 0.74);
        outRgb = mix(outRgb, vec3(0.012, 0.014, 0.018), clamp(moteSpark, 0.0, 1.0));
        outAlpha = max(outAlpha, orbA);
      } else {
        outRgb = max(outRgb, vec3(0.90, 0.91, 0.92) * moteSpark);
        outAlpha = max(outAlpha, 0.58 * moteSpark);
      }
    }
    return true;
  }

  // #10 (T4 Giang Ho) THAN CHIEU CONG: Warm Chieu Menh Golden-Amber & Peach-Ivory heart-soul revival radiance!
  if (arch == 10) {
    vec2 heartCenter = vec2(0.0, mix(0.68, 0.50, uResting01));
    vec2 hRel = vec2((pm.x - heartCenter.x) / 0.42, (pm.y - heartCenter.y) / 0.48);
    float hDist = length(hRel);
    float heartBloom = exp(-hDist * hDist * 1.45) * smoothstep(0.008, 0.18, haloSum + 0.02) * emerge01;
    float pulsePhase = fract(uTime * (0.48 + 0.18 * activeState01));
    float soulRipple = exp(-pow((hDist - mix(0.18, 0.98, pulsePhase)) / 0.11, 2.0))
      * smoothstep(0.0, 0.18, pulsePhase) * smoothstep(1.0, 0.52, pulsePhase)
      * smoothstep(0.006, 0.14, haloSum + 0.02) * emerge01;

    float warmWave = fbmQi(vec2(noisePx.x * 0.13, noisePx.y * 0.09 - tStep * 2.0), tStep);
    float halo01 = max(
      smoothstep(0.030, 0.45, haloSum) * (0.82 + 0.18 * warmWave) * bodyVertical,
      heartBloom * 0.85
    ) * emerge01;
    float sculpted = (plumeEmit * 0.74 + haloSum * 0.30) * (0.26 + 1.08 * warmWave) * bodyVertical * emerge01;
    float midBand = step(0.27, sculpted);
    float coreBand = step(0.48, sculpted);

    vec3 deepAmber = vec3(0.86, 0.48, 0.14);
    vec3 warmGold = vec3(1.0, 0.82, 0.42);
    vec3 peachIvory = vec3(1.0, 0.95, 0.80);

    outRgb = mix(deepAmber, warmGold, heartBloom * 0.70) * (halo01 * 0.46) + peachIvory * (soulRipple * 0.44);
    outAlpha = max(halo01 * 0.22, soulRipple * 0.32);
    if (midBand > 0.5) {
      outRgb = max(outRgb, (coreBand > 0.5 ? peachIvory : warmGold) * (coreBand > 0.5 ? (0.72 + 0.10 * lumBoost) : 0.50));
      outAlpha = max(outAlpha, coreBand > 0.5 ? 0.40 : 0.26);
    }
    if (moteSpark > 0.05) {
      outRgb = max(outRgb, peachIvory * (0.88 * moteSpark));
      outAlpha = max(outAlpha, 0.56 * moteSpark);
    }
    return true;
  }

  // #11 (T5 Thieu Lam) DICH CAN KINH: Serene, tranquil Zen Buddhist golden-ivory breath (zero lightning / zero spiky rays)!
  if (arch == 11) {
    float zenBreath = 0.5 + 0.5 * sin(uTime * 1.35);
    vec2 crownCenter = vec2(0.0, mix(1.04, 0.80, uResting01));
    vec2 cRel = pm - crownCenter;
    float cRad = length(vec2(cRel.x / 0.42, cRel.y / 0.46));
    float zenHalo = exp(-cRad * cRad * 1.65) * (0.88 + 0.12 * zenBreath)
      * smoothstep(0.010, 0.16, haloSum + 0.02) * emerge01;

    // Slow, peaceful temple-incense drift (less than half the turbulence speed, airy delicate wisps):
    float zenWave = fbmQi(vec2(
      noisePx.x * 0.12 + sin(noisePx.y * 0.08 - tStep * 1.1) * 0.35,
      noisePx.y * 0.075 - tStep * 1.15
    ), tStep * 0.6);
    float halo01 = max(
      smoothstep(0.036, 0.48, haloSum) * (0.86 + 0.14 * zenWave) * bodyVertical * 0.85,
      zenHalo * 0.72
    ) * emerge01;
    float sculpted = (plumeEmit * 0.70 + haloSum * 0.28) * (0.26 + 0.96 * zenWave)
      * bodyVertical * emerge01 * (0.92 + 0.12 * sizeBoost);
    float midBand = step(0.32, sculpted);
    float coreBand = step(0.54, sculpted);

    vec3 warmSandalwood = vec3(0.78, 0.54, 0.16);
    vec3 lotusGold = vec3(0.96, 0.84, 0.48);
    vec3 zenIvory = vec3(1.0, 0.96, 0.82);

    outRgb = mix(warmSandalwood, lotusGold, zenHalo * 0.60) * (halo01 * 0.34);
    outAlpha = halo01 * 0.16;
    if (midBand > 0.5) {
      vec3 wispCol = coreBand > 0.5 ? zenIvory : lotusGold;
      float wispLum = coreBand > 0.5 ? (0.56 + 0.08 * lumBoost) : (0.40 + 0.06 * lumBoost);
      outRgb = max(outRgb, wispCol * wispLum);
      outAlpha = max(outAlpha, coreBand > 0.5 ? 0.30 : 0.19);
    }
    if (moteSpark > 0.05) {
      outRgb = max(outRgb, mix(lotusGold, zenIvory, 0.65) * (0.76 * moteSpark));
      outAlpha = max(outAlpha, 0.44 * moteSpark);
    }
    return true;
  }

  // #13 (T5 Giang Ho) THAI HUYEN THAN CONG: Authentic NOSTRA "Stars of the Astral Path" (00:07..00:09)!
  // Upper sky shaft preserved intact; lower-body Gaussian fog eliminated and replaced with crisp NOSTRA pixel wisps!
  if (arch == 13) {
    float upperBaseY = mix(0.84, 0.62, uResting01);
    float skyV = smoothstep(upperBaseY - 0.22, upperBaseY + 0.30, pm.y) * smoothstep(2.42, 1.56, pm.y);
    float topRatio = clamp(pm.y / 2.25, 0.0, 1.0);
    float beamSigma = mix(0.26, 0.22, topRatio) * (1.0 + 0.12 * sizeBoost) * mix(0.84, 1.0, emerge01);
    float softColumn = exp(-pow(pm.x / max(0.08, beamSigma), 2.0)) * skyV * emerge01;
    float coreColumn = exp(-pow(pm.x / max(0.05, beamSigma * 0.46), 2.0)) * skyV * emerge01;

    // Silky downward-streaming astral light curtains (+tStep in Y makes light pour DOWNWARD from the stars!):
    float downStreamA = fbmQi(vec2(noisePx.x * 0.14, noisePx.y * 0.055 + tStep * 2.5), -tStep);
    float downStreamB = vnoise(vec2(noisePx.x * 0.28 + 5.7, noisePx.y * 0.08 + tStep * 3.6));
    float downShimmer = 0.72 + 0.28 * mix(downStreamA, downStreamB, 0.45);

    // Crisp silhouette-hugging NOSTRA pixel-stepped starlight wisps on the body (zero wide blurry lower-body fog!):
    float tightRim = smoothstep(0.065, 0.46, haloSum) * bodyVertical * emerge01;
    float astralSculpt = (plumeEmit * 0.66 + haloSum * 0.34) * (0.28 + 1.04 * downStreamA)
      * (0.85 + 0.20 * fineWave) * bodyVertical * emerge01;
    float astralMid = step(0.31, astralSculpt);
    float astralCore = step(0.52, astralSculpt);

    vec3 deepAstral = vec3(0.24, 0.52, 0.94);
    vec3 astralBlue = vec3(0.58, 0.82, 1.0);
    vec3 starlightWhite = vec3(0.93, 0.98, 1.0);

    float beamLum = (softColumn * 0.34 + coreColumn * 0.30) * downShimmer * (0.92 + 0.16 * lumBoost);
    vec3 beamCol = mix(deepAstral, astralBlue, clamp(coreColumn * 0.85 + topRatio * 0.25, 0.0, 1.0));
    beamCol = mix(beamCol, starlightWhite, coreColumn * 0.55);

    outRgb = beamCol * beamLum + deepAstral * (tightRim * 0.22);
    outAlpha = clamp(softColumn * 0.22 * downShimmer + coreColumn * 0.16 + tightRim * 0.10, 0.0, 0.52);

    if (astralMid > 0.5) {
      vec3 aCol = astralCore > 0.5 ? starlightWhite : astralBlue;
      float aLum = astralCore > 0.5 ? (0.68 + 0.10 * lumBoost) : (0.45 + 0.08 * lumBoost);
      outRgb = max(outRgb, aCol * aLum);
      outAlpha = max(outAlpha, astralCore > 0.5 ? 0.36 : 0.23);
    }
    if (moteSpark > 0.05) {
      outRgb = max(outRgb, starlightWhite * (0.90 * moteSpark));
      outAlpha = max(outAlpha, 0.62 * moteSpark);
    }
    return true;
  }

  // #14 (T5 Giang Ho) BAC MINH THAN CONG: Smooth Deep Northern-Abyss (Bac Minh) dark ocean vortex!
  // Zero high-frequency white-on-black dot speckles! Smooth dark-ocean shroud + 3 wide silky moonlit sea-cyan inward spiral arms!
  if (arch == 14) {
    vec2 dantianCenter = vec2(0.0, mix(0.72, 0.52, uResting01));
    vec2 rel = vec2((pm.x - dantianCenter.x) / 0.52, (pm.y - dantianCenter.y) / 0.60);
    float rad = length(rel);
    float ang = atan(rel.y, rel.x);

    // Smooth abyssal midnight-ocean depth around silhouette + vortex basin:
    float basinMask = smoothstep(1.12, 0.14, rad) * smoothstep(0.0, 0.12, pm.y + 0.04) * emerge01;
    float oceanHalo = max(smoothstep(0.030, 0.45, haloSum) * bodyVertical, basinMask * 0.78) * emerge01;

    // 3 wide, continuous logarithmic spiral currents curling smoothly INWARD (+uTime with +log(rad)):
    float logR = log(max(0.07, rad));
    float spinPhase = ang * 3.0 + logR * 5.2 + uTime * (2.5 + 1.1 * uFusion01);
    float waveMod = 0.5 + 0.5 * cos(spinPhase);
    float smoothFlow = fbmQi(vec2(ang * 1.9 + logR * 2.4, rad * 3.2 + tStep * 1.6), tStep);

    float spiralEnvelope = smoothstep(1.08, 0.24, rad) * smoothstep(0.05, 0.22, rad) * emerge01;
    float spiralArm = pow(waveMod, 2.2) * (0.76 + 0.24 * smoothFlow) * spiralEnvelope;
    float spiralCrest = smoothstep(0.56, 0.86, spiralArm) * spiralEnvelope;
    float sinkEye = exp(-rad * rad * 11.0) * emerge01;

    vec3 abyssInk = vec3(0.02, 0.08, 0.16);
    vec3 deepSeaTeal = vec3(0.09, 0.40, 0.58);
    vec3 moonSeaCyan = vec3(0.42, 0.84, 0.95);
    vec3 seafoamGlow = vec3(0.82, 0.97, 1.0);

    // Dark abyssal ocean water backdrop + smooth glowing inward tidal currents:
    outRgb = abyssInk * (oceanHalo * 0.42)
      + mix(deepSeaTeal, moonSeaCyan, clamp(spiralArm * 1.15, 0.0, 1.0)) * (spiralArm * (0.58 + 0.14 * lumBoost))
      + seafoamGlow * (spiralCrest * 0.34);
    outAlpha = clamp(oceanHalo * 0.36 + spiralArm * 0.24 + sinkEye * 0.14, 0.0, 0.54);

    // Dark whirlpool eye gently drawing surrounding light inward at the Dantian core:
    outRgb = mix(outRgb, abyssInk * 0.25, sinkEye * 0.45);

    if (moteSpark > 0.05) {
      outRgb = max(outRgb, mix(moonSeaCyan, seafoamGlow, 0.55) * (0.76 * moteSpark));
      outAlpha = max(outAlpha, 0.48 * moteSpark);
    }
    return true;
  }

  return false;
}
`
