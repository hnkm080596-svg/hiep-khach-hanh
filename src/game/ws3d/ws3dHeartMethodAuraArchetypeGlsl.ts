/**
 * Bespoke per-Heart-Method outer aura renderer (Tier 4-5 + delegation to Tier 1-3).
 *
 * Strictly NOSTRA volumetric pixel-plume & soft-light aesthetic:
 * - #8 Thieu Lam Cuu Duong / #4 Vo Dang Cuu Duong / #15 Nga Mi Cuu Duong:
 *   Unified NOSTRA Hearthguard blazing fire tongues recolored per sect.
 * - #9 Thai Cuc Than Cong: Domain-warped marbled & intertwined Black & White (Sumi-Ink Yin x
 *   Silver-Mist confluence x Luminous Snow-White Yang) silk streams blending organically around
 *   the body + counter-orbiting Black & White spirit pearls (paired with underfoot Bagua seal).
 * - #10 Than Chieu Cong: Warm Chieu Menh Golden-Amber & Peach-Ivory soul radiance pulsing from chest.
 * - #11 Dich Can Kinh: Tier-5 Supreme Shaolin Buddhist Enlightenment - concentric Phat Quang Mandorla
 *   (inner Bodhi ring + slow 12-petal Golden Lotus Aureole), twin ascending helical Dharma silk ribbons,
 *   and sacred Xa Loi / lotus-petal motes (paired with underfoot Chu Van lotus seal, zero lightning).
 * - #12 Thuan Duong Vo Cuc: Returns false so main shader executes user-approved Royal Violet + Gold clouds.
 * - #13 Thai Huyen Than Cong: Zero swords, zero upward lower-body flames (0% plumeEmit), zero lower blur;
 *   pure NOSTRA "Stars of the Astral Path" celestial starlight beam pouring DOWNWARD onto head & shoulders.
 * - #14 Bac Minh Than Cong: Smooth Northern-Abyss dark ocean shroud + 3 wide silky moonlit sea-cyan
 *   logarithmic vortex streams curling inward into the Dantian.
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

  // #9 (T4 Vo Dang) THAI CUC THAN CONG: Marbled, Intertwining, Harmoniously Blended Black & White Qi!
  // Domain-warped Sumi-Ink Black & Snow-White silk streams curling and dissolving into one another all around the body!
  if (arch == 9 || arch == 17) {
    vec2 swirlUv = vec2(noisePx.x * 0.102, noisePx.y * 0.076 - tStep * 1.45);
    float warpA = fbmQi(swirlUv + vec2(cos(uTime * 0.92), sin(uTime * 0.84)) * 0.82, tStep);
    float warpB = fbmQi(swirlUv * 1.38 + vec2(warpA * 2.1 - 1.0, -warpA * 1.7 + tStep * 0.55), -tStep);
    // Double-helical silk phase warped by FBM so Black & White ribbons braid and blend organically everywhere:
    float helixA = 0.5 + 0.5 * sin((pm.x * 9.2 + pm.y * 5.4) - uTime * 1.95 + warpB * 5.8);
    float helixB = 0.5 + 0.5 * cos((pm.x * 7.6 - pm.y * 6.1) + uTime * 1.65 - warpA * 5.2);
    float marbledField = mix(warpB, mix(helixA, helixB, 0.45), 0.54);
    float yangPol = smoothstep(0.16, 0.84, marbledField);
    // Misty silver-pearl confluence where black and white streams kiss and merge:
    float confluence = exp(-pow((marbledField - 0.50) / 0.16, 2.0));

    float halo01 = smoothstep(0.026, 0.44, haloSum) * (0.82 + 0.18 * warpA)
      * bodyVertical * emerge01 * (0.94 + 0.22 * sizeBoost);
    float flowEnvelope = smoothstep(0.14, 0.58, (plumeEmit * 0.74 + haloSum * 0.32) * (0.30 + 1.06 * warpA))
      * bodyVertical * emerge01 * (0.96 + 0.20 * sizeBoost);
    float silkThread = smoothstep(0.58, 0.84, fineWave) * flowEnvelope;

    // Premultiplied Sumi-Ink Black, Silver-Mist Confluence, and Luminous Snow-White blending seamlessly:
    vec3 sumiInkRgb = arch == 17 ? vec3(0.03, 0.14, 0.18) : vec3(0.022, 0.025, 0.032);
    vec3 silverMistRgb = arch == 17 ? vec3(0.38, 0.78, 0.74) : vec3(0.46, 0.49, 0.54);
    vec3 snowYangRgb = arch == 17 ? vec3(0.92, 0.99, 0.97) : vec3(0.90, 0.92, 0.95);

    float envStrength = clamp(max(halo01 * 0.78, flowEnvelope), 0.0, 1.0);
    float yinA = envStrength * (0.44 + 0.16 * flowEnvelope);
    float yangA = envStrength * (0.24 + 0.18 * flowEnvelope);
    float mixedA = mix(yinA, yangA, yangPol);

    vec3 yinStream = mix(sumiInkRgb, vec3(0.10, 0.11, 0.13), silkThread * 0.65) * envStrength;
    vec3 yangStream = mix(vec3(0.72, 0.75, 0.80), snowYangRgb, clamp(flowEnvelope * 0.7 + silkThread * 0.5, 0.0, 1.0))
      * (envStrength * (0.64 + 0.14 * lumBoost));
    vec3 mistBridge = silverMistRgb * (confluence * envStrength * 0.44);

    outRgb = mix(yinStream, yangStream, yangPol) + mistBridge;
    outAlpha = clamp(mixedA + confluence * envStrength * 0.10, 0.0, 0.66);

    if (moteSpark > 0.05) {
      bool isDarkOrb = (moteTone01 < 0.15) || (moteTone01 >= 0.60 && moteTone01 <= 0.85);
      if (isDarkOrb) {
        float orbA = clamp(0.72 * moteSpark, 0.0, 0.72);
        outRgb = mix(outRgb, vec3(0.014, 0.016, 0.022), clamp(moteSpark, 0.0, 1.0));
        outAlpha = max(outAlpha, orbA);
      } else {
        outRgb = max(outRgb, vec3(0.90, 0.91, 0.93) * moteSpark);
        outAlpha = max(outAlpha, 0.56 * moteSpark);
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

  // #11 (T5 Thieu Lam) DICH CAN KINH: Tier-5 Supreme Shaolin Buddhist Enlightenment!
  // Sacred Concentric Phat Quang Mandorla (Inner Bodhi Halo + 12-Petal Golden Lotus Aureole) + Twin Helical Dharma Silk Ribbons!
  if (arch == 11 || arch == 16) {
    float zenBreath = 0.5 + 0.5 * sin(uTime * 1.45);
    vec2 mandorlaCenter = vec2(0.0, mix(1.06, 0.82, uResting01));
    vec2 mRel = pm - mandorlaCenter;
    float mDist = length(mRel);
    float mAng = atan(mRel.y, mRel.x);

    // 1) Sacred Head & Upper-Back Phat Quang Mandorla (serene, divine, zero jagged spikes or electric lightning):
    float zenHaloGlow = exp(-pow(mDist / 0.38, 2.0)) * (0.88 + 0.12 * zenBreath) * emerge01;
    float innerBodhiRing = step(abs(mDist - 0.25 * mix(0.88, 1.0, emerge01)), 0.014) * 0.82 * emerge01;
    float lotusPetalRadius = (0.44 + 0.042 * abs(sin(mAng * 6.0 - uTime * 0.30))) * mix(0.88, 1.0, emerge01);
    float lotusMandala = step(abs(mDist - lotusPetalRadius), 0.015) * smoothstep(-0.26, 0.02, mRel.y) * 0.76 * emerge01;
    float lotusFill = smoothstep(lotusPetalRadius + 0.03, lotusPetalRadius - 0.18, mDist)
      * smoothstep(-0.28, 0.04, mRel.y) * 0.36 * emerge01;

    // 2) Twin slow-ascending helical Golden Dharma silk ribbons wrapping gracefully around the whole body:
    float ribA = exp(-pow(sin(pm.y * 5.2 - pm.x * 6.4 - uTime * 1.35) / 0.24, 2.0));
    float ribB = exp(-pow(sin(pm.y * 5.2 + pm.x * 6.4 - uTime * 1.20 + 1.4) / 0.26, 2.0));
    float ribbonEnv = smoothstep(0.015, 0.26, haloSum + plumeEmit * 0.35) * bodyVertical * emerge01;
    float dharmaRibbon = max(ribA, ribB * 0.85) * ribbonEnv * (0.68 + 0.18 * lumBoost);

    // 3) Serene layered NOSTRA golden-ivory body plumes (unhurried, noble upward flow):
    float zenWave = fbmQi(vec2(
      noisePx.x * 0.125 + sin(noisePx.y * 0.085 - tStep * 1.30) * 0.42,
      noisePx.y * 0.078 - tStep * 1.35
    ), tStep * 0.7);
    float halo01 = max(
      smoothstep(0.030, 0.45, haloSum) * (0.84 + 0.16 * zenWave) * bodyVertical,
      max(zenHaloGlow * 0.82, lotusFill)
    ) * emerge01;
    float sculpted = (plumeEmit * 0.74 + haloSum * 0.30) * (0.28 + 1.04 * zenWave)
      * bodyVertical * emerge01 * (0.96 + 0.18 * sizeBoost);
    float midBand = step(0.28, sculpted);
    float coreBand = step(0.50, sculpted);

    vec3 sandalwoodAmber = arch == 16 ? vec3(0.86, 0.66, 0.30) : vec3(0.82, 0.54, 0.14);
    vec3 buddhaGold = arch == 16 ? vec3(0.96, 0.89, 0.68) : vec3(0.99, 0.83, 0.36);
    vec3 diamondIvory = arch == 16 ? vec3(1.0, 0.99, 0.94) : vec3(1.0, 0.97, 0.82);

    outRgb = mix(sandalwoodAmber, buddhaGold, clamp(zenHaloGlow + lotusFill, 0.0, 1.0) * 0.75) * (halo01 * 0.46);
    outAlpha = halo01 * 0.22;

    if (midBand > 0.5) {
      vec3 wispCol = coreBand > 0.5 ? diamondIvory : buddhaGold;
      float wispLum = coreBand > 0.5 ? (0.70 + 0.10 * lumBoost) : (0.50 + 0.08 * lumBoost);
      outRgb = max(outRgb, wispCol * wispLum);
      outAlpha = max(outAlpha, coreBand > 0.5 ? 0.38 : 0.25);
    }
    if (dharmaRibbon > 0.12) {
      outRgb = max(outRgb, mix(buddhaGold, diamondIvory, 0.55) * (0.74 * dharmaRibbon));
      outAlpha = max(outAlpha, 0.36 * dharmaRibbon);
    }
    float sacredRings = max(innerBodhiRing, lotusMandala);
    if (sacredRings > 0.2) {
      outRgb = max(outRgb, mix(buddhaGold, diamondIvory, 0.65) * (0.82 * sacredRings));
      outAlpha = max(outAlpha, 0.46 * sacredRings);
    }
    if (moteSpark > 0.05) {
      outRgb = max(outRgb, mix(buddhaGold, diamondIvory, 0.72) * (0.88 * moteSpark));
      outAlpha = max(outAlpha, 0.54 * moteSpark);
    }
    return true;
  }

  // #13 (T5 Giang Ho) THAI HUYEN THAN CONG: Authentic NOSTRA "Stars of the Astral Path" (00:07..00:09)!
  // Pure downward celestial starlight beam pouring onto crown & shoulders: 0% swords, 0% upward plumeEmit flames, 0% lower blur!
  if (arch == 13) {
    float upperBaseY = mix(0.84, 0.62, uResting01);
    float skyV = smoothstep(upperBaseY - 0.20, upperBaseY + 0.32, pm.y) * smoothstep(2.42, 1.56, pm.y);
    float topRatio = clamp(pm.y / 2.25, 0.0, 1.0);
    float beamSigma = mix(0.22, 0.25, topRatio) * (1.0 + 0.10 * sizeBoost) * mix(0.84, 1.0, emerge01);
    float softColumn = exp(-pow(pm.x / max(0.08, beamSigma), 2.0)) * skyV * emerge01;
    float coreColumn = exp(-pow(pm.x / max(0.05, beamSigma * 0.46), 2.0)) * skyV * emerge01;

    // Silky downward-streaming astral light curtains (+tStep in Y makes light pour purely DOWNWARD from the heavens!):
    float downStreamA = fbmQi(vec2(noisePx.x * 0.14, noisePx.y * 0.055 + tStep * 2.5), -tStep);
    float downStreamB = vnoise(vec2(noisePx.x * 0.28 + 5.7, noisePx.y * 0.08 + tStep * 3.6));
    float downShimmer = 0.72 + 0.28 * mix(downStreamA, downStreamB, 0.45);

    // Subtle tight downward-draping starlight rim on head & upper shoulders ONLY (zero plumeEmit upward flames!):
    float starRim = smoothstep(0.16, 0.48, haloSum)
      * smoothstep(0.36, 0.72, h01) * smoothstep(1.28, 0.92, h01)
      * (0.76 + 0.24 * downStreamA) * emerge01;

    vec3 deepAstral = vec3(0.24, 0.52, 0.94);
    vec3 astralBlue = vec3(0.58, 0.82, 1.0);
    vec3 starlightWhite = vec3(0.93, 0.98, 1.0);

    float beamLum = (softColumn * 0.35 + coreColumn * 0.31) * downShimmer * (0.92 + 0.16 * lumBoost);
    vec3 beamCol = mix(deepAstral, astralBlue, clamp(coreColumn * 0.85 + topRatio * 0.25, 0.0, 1.0));
    beamCol = mix(beamCol, starlightWhite, coreColumn * 0.55);

    outRgb = beamCol * beamLum + mix(astralBlue, starlightWhite, 0.50) * (starRim * 0.30);
    outAlpha = clamp(softColumn * 0.22 * downShimmer + coreColumn * 0.16 + starRim * 0.14, 0.0, 0.52);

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
