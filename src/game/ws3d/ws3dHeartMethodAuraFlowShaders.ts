// NOSTRA-style Texel-Locked Sprite-Alpha Aura ShaderMaterial for Heart Method Auras.
// Clings pixel-for-pixel to the live hero sprite frame (Rig2dQuad_hero) with zero 3D cylinders or floating ovals:
//   - Snap-quantized 1:1 to the exact sprite atlas texel grid (uAtlasSize) and stepped at 10-12 FPS.
//   - Strictly clamped inside the active sprite cell [u0, v0, u1, v1] (zero neighbor-frame atlas bleed).
//   - Renders 1-2px Inner Rim Sheen on the character robe/shoulder edge + stepped pixel-art contour wisps.
// Scroll #1 implemented: co_ban_noi_cong (T1 Co Ban Noi Cong - pure pale-jade Dantian breath & inner robe sheen).
// Follows ws3d-vfx-shader-craft: toneMapped=false, depthWrite=false, linear HDR rest <= 0.92.

import * as THREE from 'three'

const SPRITE_AURA_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vec4 clipPos = projectionMatrix * mvPos;
  // Subtle camera-ward depth bias so 1-2px inner rim sheen renders cleanly on top of Rig2dQuad_hero
  // while still respecting 3D world wall/roof occlusion.
  clipPos.z -= 2.5e-5 * clipPos.w;
  gl_Position = clipPos;
}
`

const SPRITE_AURA_FRAG = /* glsl */ `
uniform sampler2D uSpriteMap;
uniform float uHasSprite;
uniform vec2 uAtlasSize;
uniform vec4 uCellBounds;
uniform float uTime;
uniform float uOpacity;
uniform float uReactive01;
uniform float uPulse01;
uniform float uResting01;
uniform float uArchetype;
uniform vec3 uPrimaryColor;
uniform vec3 uAccentColor;
uniform vec3 uReactiveColor;
varying vec2 vUv;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float sampleHeroAlpha(vec2 sUv) {
  if (sUv.x < uCellBounds.x || sUv.x > uCellBounds.z || sUv.y < uCellBounds.y || sUv.y > uCellBounds.w) {
    return 0.0;
  }
  if (uHasSprite < 0.5) {
    vec2 norm = (sUv - uCellBounds.xy) / max(vec2(1e-4), uCellBounds.zw - uCellBounds.xy);
    float body = length(vec2((norm.x - 0.5) / 0.24, (norm.y - 0.46) / 0.38));
    return step(body, 1.0);
  }
  return step(0.48, texture2D(uSpriteMap, sUv).a);
}

void main() {
  if (uOpacity <= 0.01) discard;

  // Lock 1:1 to exact integer texels of the hero sprite sheet!
  vec2 safeAtlas = max(vec2(64.0), uAtlasSize);
  vec2 pxIdx = floor(vUv * safeAtlas);
  vec2 uv = (pxIdx + 0.5) / safeAtlas;
  vec2 texel = 1.0 / safeAtlas;

  float cellSpanY = max(1e-4, uCellBounds.w - uCellBounds.y);
  float h01 = clamp((uv.y - uCellBounds.y) / cellSpanY, -0.15, 1.35);

  // 10 FPS stepped pixel-art frame cadence + calm 3.0s Tho Nap breathing wave.
  float tStep = floor(uTime * 10.0) / 10.0;
  float breath01 = 0.5 + 0.5 * sin(uTime * 2.1);
  float meditate01 = clamp(max(uResting01, uReactive01 * 0.85), 0.0, 1.0);
  float activeBoost = clamp(0.35 * meditate01 + 0.55 * uPulse01 + 0.22 * breath01, 0.0, 1.0);

  float centerA = sampleHeroAlpha(uv);
  float aL1 = sampleHeroAlpha(uv + vec2(-texel.x, 0.0));
  float aR1 = sampleHeroAlpha(uv + vec2( texel.x, 0.0));
  float aU1 = sampleHeroAlpha(uv + vec2(0.0,  texel.y));
  float aD1 = sampleHeroAlpha(uv + vec2(0.0, -texel.y));

  // Archetype 0: T1 Co Ban Noi Cong (Pure Novice Dantian Breath & Inner Robe Sheen).
  // Concentrates gently around waist/Dantian, chest, forearms, and shoulders; leaves face interior 100% untouched.
  float torsoZone = smoothstep(0.06, 0.22, h01) * smoothstep(0.98, 0.72, h01);
  torsoZone = mix(torsoZone, smoothstep(0.04, 0.18, h01) * smoothstep(1.04, 0.82, h01), max(meditate01, uPulse01));

  if (centerA > 0.5) {
    // INSIDE HERO SPRITE: 1-2px NOSTRA Inner Rim Light catching sleeves, waist sash, and shoulders.
    float isEdge1 = 1.0 - min(min(aL1, aR1), min(aU1, aD1));
    float aL2 = sampleHeroAlpha(uv + vec2(-2.0 * texel.x, 0.0));
    float aR2 = sampleHeroAlpha(uv + vec2( 2.0 * texel.x, 0.0));
    float aU2 = sampleHeroAlpha(uv + vec2(0.0,  2.0 * texel.y));
    float aD2 = sampleHeroAlpha(uv + vec2(0.0, -2.0 * texel.y));
    float isEdge2 = (1.0 - isEdge1) * (1.0 - min(min(aL2, aR2), min(aU2, aD2)));
    if (isEdge1 < 0.5 && isEdge2 < 0.5) discard;

    float travelWave = 0.65 + 0.35 * sin(h01 * 7.5 - tStep * 3.4);
    float rimStrength = (isEdge1 * 0.32 + isEdge2 * 0.12) * torsoZone * travelWave * (0.82 + 0.45 * activeBoost);
    float rimAlpha = clamp(rimStrength * uOpacity, 0.0, 0.48);
    if (rimAlpha <= 0.015) discard;

    vec3 innerCol = mix(uPrimaryColor, uAccentColor, 0.76);
    innerCol = mix(innerCol, uReactiveColor, clamp(uPulse01 * 0.45, 0.0, 0.45));
    gl_FragColor = vec4(innerCol * 0.88, rimAlpha);
    return;
  }

  // OUTSIDE HERO SPRITE: Crisp 1-3px stepped pixel-art breath contour growing directly from sprite silhouette!
  float d1Card = max(max(aL1, aR1), max(aU1, aD1));
  float d1Diag = max(
    max(sampleHeroAlpha(uv + vec2(-texel.x, -texel.y)), sampleHeroAlpha(uv + vec2(texel.x, -texel.y))),
    max(sampleHeroAlpha(uv + vec2(-texel.x,  texel.y)), sampleHeroAlpha(uv + vec2(texel.x,  texel.y)))
  );
  float ring1 = max(d1Card, d1Diag * 0.85);

  // Upward-drifting 2px & 3px breath taps (samples 2-3px below current pixel so vapor rises off shoulders & waist).
  float swayPx = floor(sin(pxIdx.y * 0.42 - tStep * 3.2) + 0.5);
  float side2 = max(sampleHeroAlpha(uv + vec2(-2.0 * texel.x, 0.0)), sampleHeroAlpha(uv + vec2(2.0 * texel.x, 0.0)));
  float rise2 = max(
    sampleHeroAlpha(uv + vec2(0.0, -2.0 * texel.y)),
    max(sampleHeroAlpha(uv + vec2(-texel.x, -2.0 * texel.y)), sampleHeroAlpha(uv + vec2(texel.x, -2.0 * texel.y)))
  );
  float ring2 = max(rise2, side2 * 0.85);
  float rise3 = sampleHeroAlpha(uv + vec2(swayPx * texel.x, -3.0 * texel.y));

  // Stepped pixel cellular breakup on the exact sprite texel grid (zero blurry smooth falloff).
  vec2 flowCell = vec2(pxIdx.x, pxIdx.y - floor(tStep * 6.0));
  float cellNoise = hash12(flowCell);
  float dantianSwell = smoothstep(0.14, 0.32, h01) * smoothstep(0.82, 0.48, h01);
  float allow2 = step(0.30 - 0.18 * activeBoost - 0.12 * dantianSwell, cellNoise);
  float allow3 = step(0.68 - 0.24 * activeBoost - 0.14 * dantianSwell, cellNoise);

  float coreBand = ring1 * torsoZone;
  float midBand = (1.0 - ring1) * ring2 * allow2 * torsoZone;
  float outerWisp = (1.0 - ring1) * (1.0 - ring2) * rise3 * allow3 * torsoZone;

  if (coreBand < 0.5 && midBand < 0.5 && outerWisp < 0.5) discard;

  // Strictly 2 stepped pixel-art tones (bright jade-ivory 1px core -> soft celadon 2-3px breath wisp).
  vec3 coreRgb = mix(uPrimaryColor, uAccentColor, 0.78);
  vec3 wispRgb = mix(uPrimaryColor * 0.86, uAccentColor, 0.28);
  vec3 outCol = coreBand >= 0.5 ? coreRgb : wispRgb;
  outCol = mix(outCol, uReactiveColor, clamp(uPulse01 * 0.42, 0.0, 0.42));

  float bandAlpha = coreBand >= 0.5
    ? (0.50 + 0.18 * activeBoost)
    : (midBand >= 0.5 ? (0.28 + 0.14 * activeBoost) : (0.18 + 0.10 * activeBoost));
  float finalAlpha = clamp(bandAlpha * uOpacity, 0.0, 0.74);
  if (finalAlpha <= 0.015) discard;

  gl_FragColor = vec4(outCol * 0.88, finalAlpha);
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

/** Creates the NOSTRA-style Texel-Locked Sprite-Alpha ShaderMaterial for Heart Method auras. */
export function createHeartFlowSealShaderMaterial(fallbackTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSpriteMap: { value: fallbackTex },
      uHasSprite: { value: 0 },
      uAtlasSize: { value: new THREE.Vector2(2048, 2048) },
      uCellBounds: { value: new THREE.Vector4(0, 0, 1, 1) },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uReactive01: { value: 0 },
      uPulse01: { value: 0 },
      uResting01: { value: 0 },
      uArchetype: { value: 0 },
      uPrimaryColor: { value: new THREE.Color(0x67b89a) },
      uAccentColor: { value: new THREE.Color(0xe2fbf1) },
      uReactiveColor: { value: new THREE.Color(0xfff3cb) },
    },
    vertexShader: SPRITE_AURA_VERT,
    fragmentShader: SPRITE_AURA_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.NormalBlending,
    toneMapped: false,
  })
}
