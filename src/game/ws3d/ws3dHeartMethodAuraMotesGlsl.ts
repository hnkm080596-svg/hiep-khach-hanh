// NOSTRA-inspired Pixel-Art Micro-VFX Particles & T1..T3 Aura Envelopes (GLSL) for Wuxia v3.4 Heart Methods.
// Modeled directly on Runecraft Studios NOSTRA pixel-art set auras: soft organic full-body + head atmospheric glow
// paired with crisp 1px-5px pixel particles (snowflakes, embers, Yin-Yang orbs, popping bubbles, descending astral stars).
// ASCII-only comments enforced by tests/architecture/asciiComments.test.ts.

export const HEART_AURA_ARCHETYPE_MOTES_GLSL = /* glsl */ `
float torsoMaskFromQi(float deepInterior, float h01, float localX, float qiWave, float tierIdx, float lumBoost) {
  float chestTop = 0.66 + 0.03 * tierIdx;
  float torso = deepInterior * smoothstep(0.08, 0.24, h01) * smoothstep(chestTop, chestTop - 0.22, h01)
    * smoothstep(0.28, 0.14, abs(localX));
  return smoothstep(0.54, 0.80, qiWave) * torso * ((0.14 + 0.015 * tierIdx) + 0.12 * lumBoost);
}

void evalArchetypeMotes(
  int arch,
  float moteCountF,
  vec2 localSubPx,
  vec2 meterToSub,
  float tStep,
  float sizeBoost,
  out float backMote,
  out float frontMote,
  out float moteTone01
) {
  backMote = 0.0;
  frontMote = 0.0;
  moteTone01 = 0.5;

  float tierIdx = clamp(uTier - 1.0, 0.0, 4.0);
  float spreadX = clamp((0.24 + 0.025 * tierIdx) * meterToSub.x, 6.0, 18.0);
  float bodySubH = clamp(1.40 * meterToSub.y, 36.0, 76.0);

  // #9 Thai Cuc: Twin counter-orbiting Black Yin & White Yang Spirit Comets (each with opposite Yin/Yang eye dot)!
  if (arch == 9) {
    float centerY = floor(bodySubH * mix(0.56, 0.42, uResting01));
    for (int c = 0; c < 2; c++) {
      float fc = float(c);
      float baseAng = uTime * 2.0 + fc * 3.14159;
      for (int t = 0; t < 5; t++) {
        float ft = float(t);
        float a = baseAng - ft * 0.19;
        float rx = spreadX * 1.12;
        float ry = bodySubH * 0.33;
        float cx = floor(cos(a) * rx + 0.5);
        float cy = centerY + floor(sin(a) * ry + sin(a * 2.0) * 3.0 + 0.5);
        vec2 d = abs(localSubPx - vec2(cx, cy));
        float hit = 0.0;
        if (t == 0) {
          // Rounded 3x3 Taiji spirit pearl with 1px opposite-polarity center eye:
          hit = step(d.x, 1.45) * step(d.y, 1.45) * step(d.x + d.y, 2.1);
        } else {
          hit = step(d.x, 0.45) * step(d.y, 0.45) * (1.0 - ft * 0.16);
        }
        if (hit > max(backMote, frontMote)) {
          bool isEye = (t == 0) && (d.x <= 0.45) && (d.y <= 0.45);
          moteTone01 = (c == 0) ? (isEye ? 0.28 : 0.0) : (isEye ? 0.72 : 1.0);
        }
        if (sin(a) >= 0.0) frontMote = max(frontMote, hit);
        else backMote = max(backMote, hit);
      }
    }
    return;
  }

  float speedRate = 0.35;
  if (arch == 11) speedRate = 0.17;
  else if (arch == 1 || arch == 3 || arch == 5) speedRate = 0.25;
  else if (arch == 6) speedRate = 0.20;
  else if (arch == 10) speedRate = 0.24;
  else if (arch == 4 || arch == 7 || arch == 8 || arch == 15) speedRate = 0.54;
  else if (arch == 13) speedRate = 0.30;
  else if (arch == 14) speedRate = 0.38 + 0.14 * uFusion01;

  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    if (fi >= moteCountF) break;
    float clock = tStep * speedRate + fi / max(1.0, moteCountF);
    float cycleIdx = floor(clock);
    float phase = fract(clock);
    float fade = smoothstep(0.0, 0.16, phase) * smoothstep(1.0, 0.68, phase);
    float seed = hash12(vec2(fi * 13.7 + float(arch) * 19.3, cycleIdx));
    float side = mod(fi, 2.0) < 0.5 ? -1.0 : 1.0;

    float mx = 0.0;
    float my = 0.0;

    if (arch == 2) {
      // #2 Noi Dan: 8 orbiting Golden & Jade Elixir Orbs with comet wakes circling waist-to-head!
      float ang = phase * 6.28318 + fi * 0.7854;
      float bandY = floor(bodySubH * (0.26 + 0.54 * fract(fi * 0.39)));
      float rx = spreadX * (0.88 + 0.20 * fract(fi * 0.61));
      mx = floor(sin(ang) * rx + 0.5);
      my = bandY + floor(cos(ang) * 4.5 + 0.5);
      fade = 0.50 + 0.50 * cos(ang);
      vec2 d0 = abs(localSubPx - vec2(mx, my));
      float headHit = step(d0.x, 0.85) * step(d0.y, 0.85) * max(step(d0.x, 0.45), step(d0.y, 0.45));
      float mxTail = floor(sin(ang - 0.24) * rx + 0.5);
      float tailHit = step(abs(localSubPx.x - mxTail), 0.45) * step(abs(localSubPx.y - my), 0.45) * 0.55;
      float orbVal = max(headHit, tailHit) * (0.45 + 0.55 * fade);
      if (orbVal > max(backMote, frontMote)) moteTone01 = mod(fi, 2.0) < 0.5 ? 0.0 : 1.0;
      if (cos(ang) > 0.0) frontMote = max(frontMote, orbVal);
      else backMote = max(backMote, orbVal);
      continue;
    } else if (arch == 3) {
      // #3 Kim Chung Trao: golden chime sparkles floating gently around the wide 1.24m flared bell rim & dome!
      float bellW = clamp(0.56 * meterToSub.x, 12.0, 28.0);
      mx = floor(side * (0.44 + 0.56 * fract(fi * 0.43)) * bellW + sin(phase * 6.28 + fi) * 1.5 + 0.5);
      my = floor(bodySubH * (0.08 + 0.74 * fract(fi * 0.67)) + phase * 7.0 + 0.5);
    } else if (arch == 6) {
      // #6 Huyen Am (NOSTRA Quiet Choir): delicate crystal snowflakes hovering & gently drifting close around shoulders & crown!
      float laneX = side * (0.28 + 0.74 * fract(fi * 0.37)) * (spreadX * 0.96) + sin(phase * 5.2 + fi * 1.7) * 1.6;
      mx = floor(laneX + 0.5);
      float topStart = 0.34 + 0.78 * fract(fi * 0.53);
      my = floor(bodySubH * topStart - (6.0 + 4.0 * seed) * phase + 0.5);
    } else if (arch == 10) {
      // #10 Than Chieu Cong: warm golden spirit-lantern fireflies rising gently from the chest & shoulders!
      float laneX = side * (0.18 + 0.72 * fract(fi * 0.41)) * (spreadX * 0.92) + sin(phase * 6.0 + fi) * 1.8;
      mx = floor(laneX + 0.5);
      float startRatio = 0.24 + 0.48 * fract(fi * 0.63);
      my = floor(bodySubH * startRatio + (14.0 + 6.0 * seed) * phase + 0.5);
    } else if (arch == 13) {
      // #13 Thai Huyen Kinh (NOSTRA Stars of the Astral Path): twinkling celestial stars descending gently onto crown & shoulders!
      float colSpread = spreadX * (0.56 + 0.18 * phase);
      mx = floor(side * fract(fi * 0.41 + seed * 0.25) * colSpread + sin(phase * 4.5 + fi) * 1.0 + 0.5);
      float highStart = 0.90 + 0.70 * fract(fi * 0.59);
      my = floor(bodySubH * highStart - (18.0 + 9.0 * seed) * phase + 0.5);
      fade = smoothstep(0.0, 0.14, phase) * smoothstep(1.0, 0.66, phase);
    } else if (arch == 14) {
      // #14 Bac Minh: 6 soft curving sea-cyan vortex wisps spiralling smoothly inward along the dark ocean streams!
      float centerY = bodySubH * mix(0.52, 0.38, uResting01);
      float baseAng = fi * 1.0472 + cycleIdx * 0.7;
      float curAng = baseAng + phase * 1.85;
      float curR = mix(spreadX * 1.32, spreadX * 0.22, phase * phase);
      mx = floor(cos(curAng) * curR + 0.5);
      my = floor(centerY + sin(curAng) * (curR * 0.85) + 0.5);
      fade = smoothstep(0.0, 0.22, phase) * smoothstep(1.0, 0.74, phase) * 0.70;
    } else {
      float laneX = side * (0.16 + 0.84 * fract(fi * 0.37)) * spreadX + (seed - 0.5) * 3.2;
      float swayPx = floor(sin(phase * 6.2831 + fi * 1.9) * 1.8 + 0.5);
      if (arch == 7) swayPx = floor((phase - 0.25) * 8.0 * side + 0.5);
      mx = floor(laneX + 0.5) + swayPx;
      float startRatio = (arch == 11 ? 0.22 : 0.16) + 0.50 * fract(fi * 0.61);
      float travel = arch == 11 ? 13.0 : (15.0 + 3.5 * tierIdx + ((arch == 4 || arch == 8 || arch == 15) ? 7.0 : 0.0));
      my = floor(bodySubH * startRatio) + floor((travel + (arch == 11 ? 2.5 : 6.0) * sizeBoost) * phase + 0.5);
    }

    vec2 bd = localSubPx - vec2(mx, my);
    vec2 d = abs(bd);
    float hitCore = step(d.x, 0.45) * step(d.y, 0.45);
    float mVal = 0.0;

    if (arch == 1) {
      if (mod(fi, 3.0) < 0.5) {
        float arms = max(step(d.x, 0.45) * step(d.y, 1.45), step(d.y, 0.45) * step(d.x, 1.45)) * 0.62;
        mVal = max(hitCore, arms) * fade;
      } else {
        float tilt = sin(phase * 8.0 + fi) > 0.0 ? 1.0 : -1.0;
        mVal = max(hitCore, step(abs(bd.x - tilt), 0.45) * step(d.y, 0.45) * 0.80) * fade;
      }
    } else if (arch == 5) {
      if (mod(fi, 2.0) < 0.5) {
        if (phase < 0.82) {
          float rBub = length(bd);
          float ring = step(0.85, rBub) * step(rBub, 1.80);
          float glint = step(abs(bd.x + 1.0), 0.45) * step(abs(bd.y - 1.0), 0.45) * 0.50;
          mVal = (ring * 0.86 + glint) * smoothstep(0.0, 0.16, phase);
        } else {
          float popD = 1.0 + floor((phase - 0.82) * 9.0);
          mVal = step(abs(d.x - popD), 0.45) * step(abs(d.y - popD), 0.45) * smoothstep(1.0, 0.82, phase);
        }
      } else {
        mVal = hitCore * fade;
      }
    } else if (arch == 6) {
      // NOSTRA Quiet Choir crystal snowflakes: crisp twinkling 1x1 frost dust, 3x3 + ice stars, and fine 5x5 crystal stars!
      float twinkle = 0.64 + 0.36 * sin(phase * 15.7 + fi * 2.3);
      if (mod(fi, 5.0) < 0.5) {
        float arm5 = max(step(d.x, 0.45) * step(d.y, 2.45), step(d.y, 0.45) * step(d.x, 2.45)) * (1.0 - max(d.x, d.y) * 0.24);
        float diag3 = step(abs(d.x - 1.0), 0.45) * step(abs(d.y - 1.0), 0.45) * 0.52;
        mVal = max(hitCore, max(arm5, diag3)) * fade * twinkle;
      } else if (mod(fi, 2.0) < 0.5) {
        float plus3 = max(step(d.x, 0.45) * step(d.y, 1.45), step(d.y, 0.45) * step(d.x, 1.45)) * 0.66;
        mVal = max(hitCore, plus3) * fade * twinkle;
      } else {
        mVal = hitCore * fade * twinkle;
      }
    } else if (arch == 7) {
      mVal = max(hitCore, step(abs(bd.x - bd.y * side), 0.55) * step(max(d.x, d.y), 1.55) * 0.86) * fade;
    } else if (arch == 13) {
      // NOSTRA Stars of the Astral Path: twinkling 1x1 & 3x3 4-point celestial stars descending gently (zero swords!):
      float twinkle = 0.60 + 0.40 * sin(phase * 18.8 + fi * 2.7);
      if (mod(fi, 3.0) < 1.0) {
        float starArms = max(step(d.x, 0.45) * step(d.y, 1.45), step(d.y, 0.45) * step(d.x, 1.45)) * 0.68;
        mVal = max(hitCore, starArms) * fade * twinkle;
      } else {
        float trailUp = step(d.x, 0.45) * step(abs(bd.y - 1.0), 0.45) * 0.45;
        mVal = max(hitCore, trailUp) * fade * twinkle;
      }
    } else if (arch == 14) {
      float softOrb = step(d.x, 0.95) * step(d.y, 0.95) * (1.0 - 0.35 * (d.x + d.y));
      mVal = max(hitCore, softOrb) * fade;
    } else if ((arch == 3 || arch == 10 || arch == 11 || arch == 12) && mod(fi, 3.0) < 0.5) {
      float arms = max(step(d.x, 0.45) * step(d.y, 1.45), step(d.y, 0.45) * step(d.x, 1.45)) * 0.60;
      mVal = max(hitCore, arms) * fade * (0.76 + 0.24 * sin(phase * 12.56 + fi));
    } else {
      float tail = step(d.x, 0.45) * step(abs(localSubPx.y - (my - 1.0)), 0.45) * 0.48;
      mVal = max(hitCore, tail) * fade;
    }

    if (mVal > max(backMote, frontMote)) moteTone01 = mod(fi, 2.0) < 0.5 ? 0.0 : 1.0;
    if (i == 1 || i == 4 || i == 9 || i == 13) frontMote = max(frontMote, mVal);
    else backMote = max(backMote, mVal);
  }
}
`

export const HEART_AURA_CUU_DUONG_AND_T1_T3_GLSL = /* glsl */ `
// Shared NOSTRA Hearthguard-style 3-Tone Blazing Cuu Duong Fire used by:
//   - arch == 8:  Thieu Lam Cuu Duong Cong (Crimson-Red -> Blazing Orange -> Lemon-Gold)
//   - arch == 4:  Vo Dang Cuu Duong Cong   (Taoist Azure-Blue -> Sky-Cyan -> Pure White-Gold)
//   - arch == 15: Nga Mi Cuu Duong Cong    (Rosy Dawn Magenta -> Sakura-Coral -> Peach-Ivory)
void evalCuuDuongBlazingFire(
  int arch,
  vec2 noisePx,
  float haloSum,
  float plumeEmit,
  float h01,
  float lumBoost,
  float emerge01,
  float moteSpark,
  out vec3 outRgb,
  out float outAlpha
) {
  float tFire = floor(uTime * 15.0) / 15.0;
  float fNoise1 = vnoise(vec2(noisePx.x * 0.17, noisePx.y * 0.10 - tFire * 4.8));
  float fNoise2 = vnoise(vec2(noisePx.x * 0.33 + 4.1, noisePx.y * 0.19 - tFire * 6.4));
  float flameTurb = pow(fNoise1 * 0.65 + fNoise2 * 0.35, 1.25);
  float fireField = (plumeEmit * 0.88 + haloSum * 0.36) * (0.26 + 1.34 * flameTurb)
    * smoothstep(0.0, 0.14, h01) * smoothstep(1.62, 0.90, h01) * emerge01;

  float outerBand = step(0.23, fireField);
  float midBand = step(0.43, fireField);
  float innerBand = step(0.65, fireField);

  vec3 colOuter = vec3(0.86, 0.14, 0.06);
  vec3 colMid = vec3(0.98, 0.48, 0.07);
  vec3 colCore = vec3(1.0, 0.95, 0.52);
  if (arch == 4) {
    colOuter = vec3(0.10, 0.42, 0.92);
    colMid = vec3(0.32, 0.86, 1.0);
    colCore = vec3(0.96, 0.99, 1.0);
  } else if (arch == 15) {
    colOuter = vec3(0.84, 0.18, 0.45);
    colMid = vec3(1.0, 0.50, 0.68);
    colCore = vec3(1.0, 0.95, 0.97);
  }

  float heatGlow = smoothstep(0.03, 0.46, haloSum) * smoothstep(0.01, 0.18, h01) * smoothstep(1.52, 0.92, h01) * emerge01;
  outRgb = colOuter * (heatGlow * 0.38);
  outAlpha = heatGlow * 0.20;
  if (outerBand > 0.5) {
    vec3 fCol = innerBand > 0.5 ? colCore : (midBand > 0.5 ? colMid : colOuter);
    float fLum = innerBand > 0.5 ? (0.85 + 0.07 * lumBoost) : (midBand > 0.5 ? 0.72 : 0.56);
    outRgb = max(outRgb, fCol * fLum);
    outAlpha = max(outAlpha, innerBand > 0.5 ? 0.52 : (midBand > 0.5 ? 0.42 : 0.30));
  }
  if (moteSpark > 0.05) {
    outRgb = max(outRgb, colCore * (0.88 * moteSpark));
    outAlpha = max(outAlpha, 0.54 * moteSpark);
  }
}

bool evalTier1To3OuterArchetype(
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

  // #0 (T1) CO BAN NOI CONG: Exact user-approved full-body + head NOSTRA Celadon-Jade aura!
  if (arch == 0) {
    float halo01 = smoothstep(0.032, 0.46, haloSum) * (0.80 + 0.20 * qiWave) * bodyVertical * emerge01 * (0.86 + 0.24 * sizeBoost);
    float sculpted = (plumeEmit * 0.78 + haloSum * 0.28) * (0.24 + 1.12 * qiWave) * (0.82 + 0.26 * fineWave)
      * bodyVertical * mix(0.76, 1.0, emerge01) * (0.90 + 0.22 * sizeBoost);
    float midBand = step(0.28, sculpted);
    float coreBand = step(0.49, sculpted);
    outRgb = (uPrimaryColor * 0.88) * (halo01 * 0.36);
    outAlpha = halo01 * 0.15;
    if (midBand > 0.5) {
      vec3 tCol = coreBand > 0.5 ? mix(uPrimaryColor, uAccentColor, 0.76) : mix(uPrimaryColor, uAccentColor, 0.40);
      outRgb = max(outRgb, tCol * (coreBand > 0.5 ? (0.58 + 0.14 * lumBoost) : (0.39 + 0.11 * lumBoost)));
      outAlpha = max(outAlpha, coreBand > 0.5 ? 0.35 : 0.22);
    }
    if (moteSpark > 0.05) {
      outRgb = max(outRgb, mix(uAccentColor, uReactiveColor, 0.35) * (0.80 * moteSpark));
      outAlpha = max(outAlpha, 0.52 * moteSpark);
    }
    return true;
  }

  // #1 (T2 Shaolin) THIEN TONG VAN THU: Serene Sandalwood-Gold NOSTRA glow + soft head Buddha-warmth + drifting rose/gold lotus sparks!
  if (arch == 1) {
    float headY = mix(1.16, 0.90, uResting01);
    float headGlow = exp(-pow(length(vec2(fragLocalM.x / 0.34, (fragLocalM.y - headY) / 0.36)), 2.0)) * 0.52;
    float halo01 = max(smoothstep(0.032, 0.46, haloSum) * bodyVertical * 0.88, headGlow * smoothstep(0.005, 0.12, haloSum + 0.04)) * emerge01;
    float calmColumns = 0.86 + 0.18 * cos(fragLocalM.x * 22.0 + sin(noisePx.y * 0.10 - tStep * 1.8) * 0.7);
    float sculpted = (plumeEmit * 0.74 + haloSum * 0.28) * (0.26 + 1.04 * qiWave) * calmColumns * bodyVertical * emerge01;
    float midBand = step(0.28, sculpted);
    float coreBand = step(0.49, sculpted);

    vec3 sandalwood = vec3(0.76, 0.44, 0.10);
    vec3 zenGold = vec3(1.0, 0.92, 0.65);
    vec3 lotusPink = vec3(1.0, 0.68, 0.78);
    outRgb = mix(sandalwood, zenGold, headGlow * 0.65) * (halo01 * 0.42);
    outAlpha = halo01 * 0.19;
    if (midBand > 0.5) {
      outRgb = max(outRgb, (coreBand > 0.5 ? zenGold : mix(sandalwood, zenGold, 0.48)) * (coreBand > 0.5 ? 0.64 : 0.44));
      outAlpha = max(outAlpha, coreBand > 0.5 ? 0.36 : 0.22);
    }
    if (moteSpark > 0.05) {
      outRgb = max(outRgb, mix(lotusPink, zenGold, moteTone01) * (0.86 * moteSpark));
      outAlpha = max(outAlpha, 0.54 * moteSpark);
    }
    return true;
  }

  // #2 (T2 Vo Dang) NOI DAN TAM PHAP: Full-body Jade-Cyan NOSTRA mist + warm Golden Dantian glow + 8 orbiting Golden/Cyan Comet Orbs!
  if (arch == 2) {
    float swirlWave = fbmQi(vec2(noisePx.x * 0.14 + sin(noisePx.y * 0.11 - tStep * 2.2) * 0.85, noisePx.y * 0.082 - tStep * 2.2), tStep);
    float dantianY = mix(0.58, 0.40, uResting01);
    float dantianWarm = exp(-pow(length(vec2(fragLocalM.x / 0.32, (fragLocalM.y - dantianY) / 0.32)), 2.0)) * smoothstep(0.02, 0.22, haloSum);
    float halo01 = smoothstep(0.032, 0.46, haloSum) * (0.80 + 0.20 * swirlWave) * bodyVertical * emerge01;
    float sculpted = (plumeEmit * 0.72 + haloSum * 0.30) * (0.24 + 1.08 * swirlWave) * bodyVertical * emerge01;
    float midBand = step(0.29, sculpted);
    float coreBand = step(0.50, sculpted);

    vec3 pineJade = vec3(0.16, 0.70, 0.62);
    vec3 iceJade = vec3(0.76, 1.0, 0.96);
    vec3 elixirGold = vec3(1.0, 0.80, 0.34);
    outRgb = mix(pineJade, elixirGold, dantianWarm * 0.75) * (max(halo01, dantianWarm * emerge01) * 0.40);
    outAlpha = max(halo01, dantianWarm * emerge01) * 0.18;
    if (midBand > 0.5) {
      outRgb = max(outRgb, (coreBand > 0.5 ? iceJade : mix(pineJade, iceJade, 0.45)) * (coreBand > 0.5 ? 0.60 : 0.41));
      outAlpha = max(outAlpha, coreBand > 0.5 ? 0.34 : 0.21);
    }
    if (moteSpark > 0.05) {
      outRgb = max(outRgb, mix(elixirGold, iceJade, moteTone01 * 0.55) * (0.88 * moteSpark));
      outAlpha = max(outAlpha, 0.56 * moteSpark);
    }
    return true;
  }

  // #3 (T3 Shaolin) KIM CHUNG TRAO: Clean C1-Continuous 2D SDF Golden Bell Shield (zero top horizontal bar, zero square finial)!
  if (arch == 3) {
    float bellTop = mix(1.56, 1.24, uResting01);
    float domeCy = mix(1.00, 0.78, uResting01);
    float domeRy = max(0.25, bellTop - domeCy);
    float scaleE = mix(0.86, 1.0, emerge01);
    float domeRx = 0.44 * scaleE;
    float skirtSpan = max(0.30, domeCy - 0.04);
    float skirtT = clamp((domeCy - pm.y) / skirtSpan, 0.0, 1.15);
    float bellHalfW = domeRx + (0.045 * min(1.0, skirtT) + 0.135 * pow(clamp((skirtT - 0.52) / 0.48, 0.0, 1.0), 1.85)) * scaleE;

    float xMouth = clamp(abs(pm.x) / max(0.10, bellHalfW), 0.0, 1.0);
    float botMouthY = 0.05 - 0.052 * sqrt(max(0.0, 1.0 - xMouth * xMouth));

    // True unmasked 2D Euclidean distance to the smooth elliptical dome arch and flared skirt walls:
    vec2 qDome = vec2(pm.x / max(0.08, domeRx), (pm.y - domeCy) / domeRy);
    float qLen = length(qDome);
    float dDome = abs(qLen - 1.0) / max(0.5, length(vec2(qDome.x / max(0.08, domeRx), qDome.y / domeRy)));
    float dWall = abs(abs(pm.x) - bellHalfW);
    float dMouth = abs(pm.y - botMouthY);

    bool inDome = (pm.y > domeCy) && (qLen <= 1.0);
    bool inSkirt = (pm.y <= domeCy) && (pm.y >= botMouthY) && (abs(pm.x) <= bellHalfW);
    bool insideBell = inDome || inSkirt;

    float shellOutsideDist = (pm.y > domeCy)
      ? max(0.0, (qLen - 1.0) * domeRx)
      : max(max(0.0, abs(pm.x) - bellHalfW), max(0.0, botMouthY - pm.y));
    float outsideBloom = smoothstep(0.17, 0.0, shellOutsideDist) * smoothstep(-0.08, 0.06, pm.y) * 0.28 * emerge01;

    vec3 bronzeAmber = vec3(0.76, 0.46, 0.08);
    vec3 buddhaGold = vec3(1.0, 0.82, 0.26);
    vec3 ivoryGold = vec3(1.0, 0.97, 0.76);

    outRgb = bronzeAmber * outsideBloom;
    outAlpha = outsideBloom * 0.42;

    if (insideBell) {
      float radialRatio = (pm.y > domeCy) ? clamp(qLen, 0.0, 1.0) : clamp(abs(pm.x) / max(0.10, bellHalfW), 0.0, 1.0);
      float fresnel = pow(radialRatio, 2.35);
      float acousticShimmer = 0.82 + 0.18 * sin(pm.y * 19.0 + tStep * 4.8);
      float shellStrength = fresnel * 0.80 * acousticShimmer;
      float bandMid = step(0.38, shellStrength);
      float bandRim = step(0.68, shellStrength);
      float fillLum = 0.11 + 0.28 * bandMid + 0.26 * bandRim;
      vec3 fillCol = bandRim > 0.5 ? ivoryGold : (bandMid > 0.5 ? buddhaGold : bronzeAmber);
      outRgb = max(outRgb, fillCol * (fillLum * (0.88 + 0.18 * activeState01 + 0.22 * uPulse01)));
      outAlpha = max(outAlpha, 0.07 + 0.17 * bandMid + 0.18 * bandRim);
    }

    float archRim = (pm.y > domeCy)
      ? step(dDome, 0.023)
      : (step(dWall, 0.023) * step(botMouthY, pm.y));
    float mouthRim = step(dMouth, 0.021) * step(abs(pm.x), bellHalfW + 0.015);
    float waistRing = insideBell ? (step(abs(pm.y - (botMouthY + 0.16)), 0.012) * 0.55) : 0.0;
    float crispContour = max(max(archRim, mouthRim), waistRing);

    if (crispContour > 0.4) {
      float rimScale = crispContour > 0.8 ? 1.0 : 0.72;
      outRgb = max(outRgb, mix(buddhaGold, ivoryGold, 0.55 + 0.40 * uPulse01) * ((0.84 + 0.08 * lumBoost) * rimScale));
      outAlpha = max(outAlpha, 0.50 * rimScale);
    }
    if (moteSpark > 0.05) {
      outRgb = max(outRgb, ivoryGold * (0.88 * moteSpark));
      outAlpha = max(outAlpha, 0.54 * moteSpark);
    }
    return true;
  }

  // #4 (T3 Vo Dang) VO DANG CUU DUONG CONG: Shared Cuu Duong blazing fire in Taoist Azure-Cyan-White!
  if (arch == 4) {
    evalCuuDuongBlazingFire(arch, noisePx, haloSum, plumeEmit, h01, lumBoost, emerge01, moteSpark, outRgb, outAlpha);
    return true;
  }

  // #5 (T3 Giang Ho) VAN DOC CHAN KINH: Full-body Toxic-Violet NOSTRA miasma + Venom-Emerald wisps + Popping 3x3 Poison Bubbles!
  if (arch == 5) {
    float boilWave = fbmQi(vec2(noisePx.x * 0.12 + cos(noisePx.y * 0.11 + tStep * 1.6) * 0.55, noisePx.y * 0.09 - tStep * 1.8), tStep);
    boilWave = mix(boilWave, 1.0 - abs(boilWave * 2.0 - 1.0), 0.48);
    float halo01 = smoothstep(0.028, 0.44, haloSum) * (0.82 + 0.18 * boilWave) * bodyVertical * emerge01;
    float sculpted = (plumeEmit * 0.76 + haloSum * 0.30) * (0.26 + 1.12 * boilWave) * bodyVertical * emerge01;
    float midBand = step(0.27, sculpted);
    float coreBand = step(0.48, sculpted);

    vec3 darkViolet = vec3(0.52, 0.14, 0.84);
    vec3 venomGreen = vec3(0.32, 0.88, 0.22);
    vec3 acidLime = vec3(0.80, 1.0, 0.38);

    outRgb = darkViolet * (halo01 * 0.48);
    outAlpha = halo01 * 0.24;
    if (midBand > 0.5) {
      outRgb = max(outRgb, (coreBand > 0.5 ? acidLime : venomGreen) * (coreBand > 0.5 ? 0.68 : 0.48));
      outAlpha = max(outAlpha, coreBand > 0.5 ? 0.40 : 0.25);
    }
    if (moteSpark > 0.05) {
      outRgb = max(outRgb, mix(acidLime, vec3(0.84, 0.52, 1.0), moteTone01 * 0.35) * (0.88 * moteSpark));
      outAlpha = max(outAlpha, 0.56 * moteSpark);
    }
    return true;
  }

  // #6 (T3 Giang Ho) HUYEN AM TAM PHAP: Authentic NOSTRA "Regalia of the Quiet Choir" (00:13..00:15)!
  // Tight silhouette-clinging 3-tone glacial frost-white -> ice-cyan -> arctic-cobalt mist + 1px ice facets + crystal snowflakes!
  if (arch == 6) {
    float frostWave = fbmQi(vec2(noisePx.x * 0.15 + sin(noisePx.y * 0.10 + tStep * 1.4) * 0.45, noisePx.y * 0.09 + tStep * 1.6), -tStep);
    float frostHalo = smoothstep(0.026, 0.45, haloSum) * (0.84 + 0.16 * frostWave) * bodyVertical * emerge01 * (0.90 + 0.20 * sizeBoost);
    float frostPlume = (plumeEmit * 0.68 + haloSum * 0.36) * (0.28 + 1.06 * frostWave) * (0.84 + 0.22 * fineWave)
      * bodyVertical * emerge01 * (0.92 + 0.18 * sizeBoost);

    float mistBand = step(0.28, frostPlume);
    float rimeBand = step(0.50, frostPlume);
    float iceFacet = step(0.86, 1.0 - abs(fineWave * 2.0 - 1.0)) * smoothstep(0.08, 0.28, haloSum + plumeEmit * 0.4) * bodyVertical;

    vec3 arcticCobalt = vec3(0.16, 0.50, 0.90);
    vec3 choirCyan = vec3(0.58, 0.89, 1.0);
    vec3 hoarfrostWhite = vec3(0.94, 0.99, 1.0);

    outRgb = mix(arcticCobalt, choirCyan, smoothstep(0.12, 0.42, haloSum)) * (frostHalo * 0.44);
    outAlpha = frostHalo * 0.20;
    if (mistBand > 0.5) {
      vec3 fCol = rimeBand > 0.5 ? hoarfrostWhite : choirCyan;
      float fLum = rimeBand > 0.5 ? (0.72 + 0.12 * lumBoost) : (0.48 + 0.10 * lumBoost);
      outRgb = max(outRgb, fCol * fLum);
      outAlpha = max(outAlpha, rimeBand > 0.5 ? 0.39 : 0.25);
    }
    if (iceFacet > 0.05) {
      outRgb = max(outRgb, hoarfrostWhite * (0.80 * iceFacet));
      outAlpha = max(outAlpha, 0.44 * iceFacet);
    }
    if (moteSpark > 0.05) {
      outRgb = max(outRgb, hoarfrostWhite * (0.90 * moteSpark));
      outAlpha = max(outAlpha, 0.58 * moteSpark);
    }
    return true;
  }

  // #7 (T3 Giang Ho) THIEN NHAN QUYET: Full-body Graustein Blood-Crimson glow + High-Clarity Crisscrossing Razor Crescent Slashes!
  if (arch == 7) {
    float slashWave = fbmQi(vec2(noisePx.x * 0.17 - noisePx.y * 0.06, noisePx.y * 0.09 - tStep * 4.0), tStep);
    float bloodHalo = smoothstep(0.028, 0.46, haloSum) * (0.80 + 0.20 * slashWave) * bodyVertical * emerge01;
    float bloodWisp = step(0.34, (plumeEmit * 0.72 + haloSum * 0.32) * (0.30 + 1.05 * slashWave) * bodyVertical * emerge01);

    vec3 deepCrimson = vec3(0.58, 0.06, 0.12);
    vec3 vividScarlet = vec3(0.98, 0.14, 0.24);
    vec3 whiteSteel = vec3(1.0, 0.95, 0.88);

    outRgb = deepCrimson * (bloodHalo * 0.48);
    outAlpha = bloodHalo * 0.26;
    if (bloodWisp > 0.5) {
      outRgb = max(outRgb, vividScarlet * 0.52);
      outAlpha = max(outAlpha, 0.30);
    }

    float slashEdge = 0.0;
    float slashWake = 0.0;
    for (int s = 0; s < 5; s++) {
      float fs = float(s);
      float sClock = tStep * 1.40 + fs * 0.20;
      float sPhase = fract(sClock);
      float dirSign = mod(fs + floor(sClock), 2.0) < 0.5 ? 1.0 : -1.0;
      float ang = dirSign * (0.62 + 0.12 * mod(fs, 3.0));
      vec2 rel = pm - vec2(0.0, mix(0.84, 0.62, uResting01) + (mod(fs, 3.0) - 1.0) * 0.28);
      vec2 rot = vec2(rel.x * cos(ang) + rel.y * sin(ang), -rel.x * sin(ang) + rel.y * cos(ang));
      float chordLen = 0.45 * mix(0.78, 1.0, emerge01);
      float dArc = abs(rot.y - 0.095 * (1.0 - pow(rot.x / max(0.1, chordLen), 2.0)));
      float inChord = step(abs(rot.x), chordLen) * smoothstep(chordLen, chordLen * 0.28, abs(rot.x));
      float sweepMask = smoothstep(-0.48, 0.04, mix(-0.42, 0.42, sPhase) - rot.x * (-dirSign)) * smoothstep(1.0, 0.58, sPhase);
      slashEdge = max(slashEdge, step(dArc, 0.020) * inChord * sweepMask);
      slashWake = max(slashWake, step(dArc, 0.044) * inChord * sweepMask * 0.88);
    }

    if (slashWake > 0.05) {
      outRgb = max(outRgb, (slashEdge > 0.35 ? whiteSteel : vividScarlet) * (slashEdge > 0.35 ? 0.90 : 0.78));
      outAlpha = max(outAlpha, slashEdge > 0.35 ? 0.62 : 0.48);
    }
    if (moteSpark > 0.05) {
      outRgb = max(outRgb, mix(vividScarlet, whiteSteel, 0.70) * (0.88 * moteSpark));
      outAlpha = max(outAlpha, 0.56 * moteSpark);
    }
    return true;
  }

  return false;
}
`
