// NOSTRA-inspired Pixel-Art T4..T5 Aura Envelopes (GLSL) for Wuxia v3.4 Heart Methods (#8..#15).
// Zero flat 2D vector stickers: every T4..T5 scroll blends lush organic full-body + head NOSTRA illumination
// with crisp 1px-5px pixel micro-VFX (Hearthguard fire, Astral Path tall starlight column, swirling dual-polarity
// vortex + twin spirit comets, Imperial sunburst + 1px golden lightning, shooting 1px sword-qi rays, and
// shadowy abyssal ink-mist pulling silver wisps inward).
// ASCII-only comments enforced by tests/architecture/asciiComments.test.ts.

export const HEART_AURA_TIER4_TO_5_OUTER_GLSL = /* glsl */ `
bool evalBespokeOuterArchetype(
  int arch,
  vec2 fragLocalM,
  vec2 pm,
  vec2 subPx,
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
  if (arch == 12) return false; // #12 Thuan Duong Vo Cuc runs its dedicated user-approved lightning-cloud path!

  if (arch <= 7) {
    return evalTier1To3OuterArchetype(
      arch, fragLocalM, pm, subPx, haloSum, plumeEmit, qiWave, fineWave, h01, bodyVertical,
      tStep, sizeBoost, activeState01, lumBoost, emerge01, moteSpark, moteTone01, outRgb, outAlpha
    );
  }

  // #8 (T4 Shaolin) THIEU LAM CUU DUONG CONG & #15 (Future Nga Mi) NGA MI CUU DUONG CONG:
  // Shared NOSTRA Hearthguard 3-Tone Blazing Cuu Duong Fire!
  if (arch == 8 || arch == 15) {
    evalCuuDuongBlazingFire(arch, subPx, haloSum, plumeEmit, h01, lumBoost, emerge01, moteSpark, outRgb, outAlpha);
    return true;
  }

  // #9 (T4 Vo Dang) THAI CUC THAN CONG: Lush Revolving Two-Tone Mystic Teal-Azure x Warm Moon-Ivory Vortex + Twin Spirit Comets!
  if (arch == 9) {
    vec2 rel = fragLocalM - vec2(0.0, mix(0.84, 0.62, uResting01));
    float ang = atan(rel.y, rel.x);
    float rad = length(rel);
    // Smooth revolving S-curve Yin-Yang polarity split across the soft full-body + head NOSTRA aura!
    float yangPol = smoothstep(-0.32, 0.32, sin(ang - uTime * 1.75 + rad * 5.2));
    float swirlNoise = fbmQi(vec2(subPx.x * 0.13 + sin(subPx.y * 0.11 - tStep * 2.1) * 0.9, subPx.y * 0.08 - tStep * 2.2), tStep);

    float halo01 = smoothstep(0.028, 0.44, haloSum) * (0.82 + 0.18 * swirlNoise) * bodyVertical * emerge01;
    float vortexGlow = exp(-pow(length(rel / vec2(0.46, 0.56)), 2.0)) * smoothstep(0.005, 0.12, haloSum + 0.04) * 0.46 * emerge01;
    halo01 = max(halo01, vortexGlow);

    float sculpted = (plumeEmit * 0.76 + haloSum * 0.30) * (0.26 + 1.12 * swirlNoise) * bodyVertical * emerge01;
    float midBand = step(0.25, sculpted);
    float coreBand = step(0.46, sculpted);

    vec3 yinDeep = vec3(0.08, 0.54, 0.62);
    vec3 yinBright = vec3(0.44, 0.96, 0.90);
    vec3 yangSoft = vec3(0.88, 0.92, 0.96);
    vec3 yangGold = vec3(1.0, 0.92, 0.62);

    vec3 sideHalo = mix(yinDeep, yangSoft, yangPol);
    vec3 sideMid = mix(mix(yinDeep, yinBright, 0.48), mix(yangSoft, yangGold, 0.45), yangPol);
    vec3 sideCore = mix(yinBright, yangGold, yangPol);

    outRgb = sideHalo * (halo01 * 0.42);
    outAlpha = halo01 * 0.20;
    if (midBand > 0.5) {
      outRgb = max(outRgb, (coreBand > 0.5 ? sideCore : sideMid) * (coreBand > 0.5 ? 0.68 : 0.46));
      outAlpha = max(outAlpha, coreBand > 0.5 ? 0.40 : 0.24);
    }
    if (moteSpark > 0.05) {
      vec3 cometCol = moteTone01 > 0.5 ? yangGold : yinBright;
      outRgb = max(outRgb, cometCol * (0.90 * moteSpark));
      outAlpha = max(outAlpha, 0.58 * moteSpark);
    }
    return true;
  }

  // #10 (T4 Giang Ho) THAN CHIEU CONG: Pure NOSTRA "Stars of the Astral Path" (00:07..00:09)
  // Silky Gaussian-soft vertical Champagne-Gold & Moonlight pillar tapering high into the sky + 16 ascending pixel stars!
  if (arch == 10) {
    float tallV = smoothstep(-0.04, 0.16, fragLocalM.y) * smoothstep(2.14, 0.92, fragLocalM.y);
    float colSigma = mix(0.32, 0.18, clamp((fragLocalM.y - 0.5) / 1.5, 0.0, 1.0));
    float softColumn = exp(-pow(fragLocalM.x / max(0.08, colSigma), 2.0)) * tallV * emerge01;
    float bodyBacklight = smoothstep(0.025, 0.44, haloSum) * bodyVertical * emerge01;
    float astralGlow = max(softColumn * 0.78, bodyBacklight * 0.92);

    float gentleShimmer = fbmQi(vec2(subPx.x * 0.16, subPx.y * 0.07 - tStep * 2.0), tStep);
    float innerSheen = step(0.42, (plumeEmit * 0.65 + softColumn * 0.45) * (0.45 + 0.75 * gentleShimmer) * tallV * emerge01);
    float brightCore = step(0.66, (plumeEmit * 0.65 + softColumn * 0.45) * (0.45 + 0.75 * gentleShimmer) * tallV * emerge01);

    vec3 astralWarm = vec3(0.86, 0.72, 0.40);
    vec3 astralCream = vec3(1.0, 0.93, 0.68);
    vec3 starWhite = vec3(1.0, 0.99, 0.88);

    outRgb = mix(astralWarm, astralCream, softColumn * 0.65) * (astralGlow * 0.48);
    outAlpha = astralGlow * 0.22;
    if (innerSheen > 0.5) {
      outRgb = max(outRgb, (brightCore > 0.5 ? starWhite : astralCream) * (brightCore > 0.5 ? 0.72 : 0.50));
      outAlpha = max(outAlpha, brightCore > 0.5 ? 0.40 : 0.25);
    }
    if (moteSpark > 0.05) {
      outRgb = max(outRgb, starWhite * (0.90 * moteSpark));
      outAlpha = max(outAlpha, 0.58 * moteSpark);
    }
    return true;
  }

  // #11 (T5 Shaolin) DICH CAN KINH: Supreme Imperial Buddha-Gold NOSTRA Sunburst + Soft God-Rays + 1px Golden Power Arcs!
  if (arch == 11) {
    vec2 sunRel = fragLocalM - vec2(0.0, mix(0.98, 0.74, uResting01));
    float sr = length(sunRel / vec2(0.54, 0.58));
    float sAng = atan(sunRel.y, sunRel.x) - uTime * 0.35;
    // Soft volumetric sinusoidal God-rays (smooth atmospheric light, ZERO hard cartwheel spokes!):
    float softRays = 0.68 + 0.32 * pow(0.5 + 0.5 * cos(sAng * 10.0), 1.8);
    float sunburst = exp(-sr * sr * 1.45) * softRays * 0.76 * emerge01;

    float halo01 = max(smoothstep(0.025, 0.44, haloSum) * bodyVertical, sunburst * smoothstep(0.0, 0.08, haloSum + 0.06));
    float sculpted = (plumeEmit * 0.78 + haloSum * 0.30) * (0.26 + 1.14 * qiWave) * (0.84 + 0.24 * fineWave) * bodyVertical * emerge01;
    float midBand = step(0.23, sculpted);
    float coreBand = step(0.43, sculpted);
    float crestBand = step(0.61, sculpted);

    // NOSTRA Iron Council style 1px crackling Golden Arhat Power Arcs!
    float ridge = 1.0 - abs(fineWave * 2.0 - 1.0);
    float goldArc = step(0.855, ridge) * smoothstep(0.06, 0.26, plumeEmit + haloSum * 0.5) * bodyVertical;

    vec3 warmAmber = vec3(0.86, 0.50, 0.10);
    vec3 buddhaGold = vec3(1.0, 0.82, 0.26);
    vec3 diamondGold = vec3(1.0, 0.98, 0.80);

    outRgb = mix(warmAmber, buddhaGold, 0.55) * (halo01 * 0.46);
    outAlpha = halo01 * 0.22;
    if (midBand > 0.5) {
      vec3 pCol = crestBand > 0.5 ? diamondGold : (coreBand > 0.5 ? buddhaGold : mix(warmAmber, buddhaGold, 0.45));
      float pLum = crestBand > 0.5 ? 0.76 : (coreBand > 0.5 ? 0.62 : 0.44);
      outRgb = max(outRgb, pCol * pLum);
      outAlpha = max(outAlpha, crestBand > 0.5 ? 0.44 : (coreBand > 0.5 ? 0.36 : 0.24));
    }
    if (goldArc > 0.05) {
      outRgb = max(outRgb, diamondGold * (0.84 * goldArc));
      outAlpha = max(outAlpha, 0.48 * goldArc);
    }
    if (moteSpark > 0.05) {
      outRgb = max(outRgb, diamondGold * (0.90 * moteSpark));
      outAlpha = max(outAlpha, 0.58 * moteSpark);
    }
    return true;
  }

  // #13 (T5 Giang Ho) THAI HUYEN THAN CONG: Deep Astral Midnight-Blue Starlight Nebula + Shooting 1px Silver-Cyan Sword-Qi Rays!
  if (arch == 13) {
    float astralWave = fbmQi(vec2(subPx.x * 0.20, subPx.y * 0.058 - tStep * 3.8), tStep);
    float halo01 = smoothstep(0.026, 0.44, haloSum) * (0.82 + 0.18 * astralWave) * bodyVertical * emerge01;
    // Crisp vertical sword-intent filaments inside the soft midnight-blue nebula:
    float swordFilament = pow(0.5 + 0.5 * cos(subPx.x * 0.76 + sin(subPx.y * 0.09 - tStep * 3.2) * 0.8), 3.0);
    float sculpted = (plumeEmit * 0.80 + haloSum * 0.28) * (0.24 + 1.15 * astralWave) * (0.78 + 0.42 * swordFilament) * bodyVertical * emerge01;
    float midBand = step(0.24, sculpted);
    float coreBand = step(0.45, sculpted);
    float razorStreak = step(0.76, swordFilament) * step(0.32, plumeEmit + haloSum * 0.35) * bodyVertical;

    vec3 midnightAzure = vec3(0.10, 0.34, 0.68);
    vec3 swordCyan = vec3(0.40, 0.86, 1.0);
    vec3 starSilver = vec3(0.95, 0.99, 1.0);

    outRgb = midnightAzure * (halo01 * 0.50);
    outAlpha = halo01 * 0.24;
    if (midBand > 0.5) {
      outRgb = max(outRgb, (coreBand > 0.5 ? swordCyan : mix(midnightAzure, swordCyan, 0.52)) * (coreBand > 0.5 ? 0.68 : 0.46));
      outAlpha = max(outAlpha, coreBand > 0.5 ? 0.38 : 0.24);
    }
    if (razorStreak > 0.5) {
      outRgb = max(outRgb, starSilver * 0.84);
      outAlpha = max(outAlpha, 0.50);
    }
    if (moteSpark > 0.05) {
      outRgb = max(outRgb, starSilver * (0.90 * moteSpark));
      outAlpha = max(outAlpha, 0.58 * moteSpark);
    }
    return true;
  }

  // #14 (T5 Giang Ho) BAC MINH THAN CONG: Organic Shadowy Sumi-Ink NOSTRA Shroud + Inward-Curling Silver Tendrils & 16 Inward Wisps!
  if (arch == 14) {
    // Reversed inward-flowing FBM coordinates pulling vapor DOWN & INWARD toward the body!
    vec2 rel = fragLocalM - vec2(0.0, mix(0.74, 0.54, uResting01));
    vec2 pullDir = normalize(rel + vec2(1e-4));
    vec2 pullGrid = vec2(subPx.x * 0.14, subPx.y * 0.09) + pullDir * (tStep * (2.6 + 1.2 * uFusion01));
    float inWave = fbmQi(pullGrid, -tStep);
    float inFine = vnoise(pullGrid * 2.1);

    float shadowHalo = smoothstep(0.024, 0.44, haloSum) * (0.82 + 0.18 * inWave) * bodyVertical * emerge01;
    // Soft premultiplied dark sumi-ink shroud gently darkens background around the silhouette (zero hard flat circle!):
    float inkAlpha = clamp(shadowHalo * 0.52, 0.0, 0.52);
    outRgb = vec3(0.015, 0.024, 0.038) * inkAlpha;
    outAlpha = inkAlpha;

    // Crisp 1px-2px Silver-White & Pale-Cyan inward energy tendrils & suction ridges!
    float suctionRidge = 1.0 - abs(inFine * 2.0 - 1.0);
    float silverTendril = step(0.81 - 0.04 * uFusion01, suctionRidge) * smoothstep(0.05, 0.30, haloSum + plumeEmit * 0.4) * bodyVertical;
    float innerSilverBand = step(0.52, (haloSum * 0.55 + plumeEmit * 0.45) * (0.30 + 1.10 * inWave) * bodyVertical * emerge01);

    vec3 abyssCyan = vec3(0.62, 0.86, 0.98);
    vec3 pureSilver = vec3(0.95, 0.98, 1.0);

    if (innerSilverBand > 0.5) {
      outRgb = max(outRgb, abyssCyan * 0.56);
      outAlpha = max(outAlpha, 0.38);
    }
    if (silverTendril > 0.5) {
      outRgb = max(outRgb, pureSilver * (0.80 + 0.10 * lumBoost));
      outAlpha = max(outAlpha, 0.52);
    }
    if (moteSpark > 0.05) {
      outRgb = max(outRgb, pureSilver * (0.90 * moteSpark));
      outAlpha = max(outAlpha, 0.58 * moteSpark);
    }
    return true;
  }

  return false;
}
`
