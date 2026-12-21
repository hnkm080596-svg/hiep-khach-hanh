// Wandering Sword-inspired vertical qi-wall cylinder and protective barrier dome shaders.
// Follows ws3d-vfx-shader-craft: toneMapped=false, Fresnel center-clearance over pixel hero,
// seamless cylindrical UV wrapping (zero ClampToEdge seams), and rest RGB <= 0.94.

import * as THREE from 'three'

const WALL_VERT = /* glsl */ `
uniform float uTopFlare;
varying vec2 vUv;
varying vec3 vNormalView;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec3 pos = position;
  float flare = mix(1.0, max(0.85, uTopFlare), uv.y);
  pos.xz *= flare;
  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  vNormalView = normalize(normalMatrix * vec3(normal.x / flare, normal.y, normal.z / flare));
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}`

const WALL_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uTime;
uniform float uOpacity;
uniform float uWallStyle;
uniform float uRiseSpeed;
uniform float uReactive01;
uniform float uPulse01;
uniform float uPixelSnap;
uniform vec3 uPrimaryColor;
uniform vec3 uAccentColor;
uniform vec3 uReactiveColor;
varying vec2 vUv;
varying vec3 vNormalView;
varying vec3 vViewDir;

const float TWO_PI = 6.2831853;

void main() {
  float t = uPixelSnap > 0.5 ? floor(uTime * 12.0) / 12.0 : uTime;
  float uAng = uPixelSnap > 0.5 ? (floor(vUv.x * 72.0) + 0.5) / 72.0 : vUv.x;
  float y = uPixelSnap > 0.5 ? (floor(vUv.y * 54.0) + 0.5) / 54.0 : vUv.y;
  float ang = uAng * TWO_PI;

  // Periodic mirrored texture sampling prevents any seam on ClampToEdgeWrapping textures.
  float uMirror = abs(fract(uAng * 2.0) * 2.0 - 1.0);
  float vScrollA = fract(y * 0.95 - t * uRiseSpeed * 0.58);
  float vScrollB = fract(y * 1.35 - t * uRiseSpeed * 0.92 + 0.31);
  vec4 texA = uHasMap > 0.5 ? texture2D(uMap, vec2(uMirror, vScrollA)) : vec4(0.65);
  vec4 texB = uHasMap > 0.5 ? texture2D(uMap, vec2(fract(uMirror + 0.37), vScrollB)) : vec4(0.60);
  float texLuma = 0.55 * max(texA.a * 0.65, dot(texA.rgb, vec3(0.30, 0.59, 0.11)))
                + 0.45 * max(texB.a * 0.65, dot(texB.rgb, vec3(0.30, 0.59, 0.11)));

  // Periodic cylindrical wave field (exact C1 continuity at seam).
  float pattern = 0.5;
  float tipBreak = 0.85;
  if (uWallStyle > 0.5 && uWallStyle < 1.5) {
    // Style 1: WS P_ky_aura_fire jagged flickering flame tongues.
    float flameA = 0.5 + 0.5 * cos(ang * 7.0 - y * 5.2 + t * uRiseSpeed * 4.4);
    float flameB = 0.5 + 0.5 * sin(ang * 13.0 + y * 8.4 - t * uRiseSpeed * 5.8);
    float lick = pow(max(1e-4, 0.62 * flameA + 0.38 * flameB), 1.65);
    tipBreak = 0.52 + 0.48 * (0.5 + 0.5 * cos(ang * 5.0 + t * 1.4));
    pattern = mix(0.28, 1.0, lick);
  } else if (uWallStyle >= 1.5 && uWallStyle < 2.5) {
    // Style 2: WS P_positiveCircle rising spiral wind-lines & qi streams.
    float spiralA = pow(max(1e-4, 0.5 + 0.5 * cos(ang * 6.0 - y * 8.5 + t * uRiseSpeed * 3.8)), 1.9);
    float spiralB = pow(max(1e-4, 0.5 + 0.5 * sin(ang * 10.0 - y * 12.0 + t * uRiseSpeed * 5.2)), 2.2);
    pattern = clamp(0.18 + 0.62 * spiralA + 0.52 * spiralB, 0.0, 1.0);
    tipBreak = 0.68 + 0.32 * (0.5 + 0.5 * cos(ang * 6.0 + t * 1.1));
  } else if (uWallStyle >= 2.5) {
    // Style 3: WS AuraFX01 / JinZhongZao sacred vertical light-shaft pillars.
    float colA = pow(max(1e-4, 0.5 + 0.5 * cos(ang * 10.0 + sin(y * 4.5 - t * 2.2) * 0.85)), 2.2);
    float colB = pow(max(1e-4, 0.5 + 0.5 * cos(ang * 16.0 - y * 3.5 + t * uRiseSpeed * 2.8)), 2.6);
    float shimmer = 0.78 + 0.22 * sin(y * 11.0 - t * uRiseSpeed * 5.0 + ang * 2.0);
    pattern = clamp((0.20 + 0.65 * colA + 0.42 * colB) * shimmer, 0.0, 1.0);
    tipBreak = 0.72 + 0.28 * (0.5 + 0.5 * cos(ang * 8.0));
  } else {
    // Style 0: Soft rising meditative mist / miasma veil.
    float wispA = 0.5 + 0.5 * cos(ang * 4.0 - y * 3.8 + t * uRiseSpeed * 2.4);
    float wispB = 0.5 + 0.5 * sin(ang * 7.0 + y * 5.6 - t * uRiseSpeed * 3.1);
    pattern = clamp(0.22 + 0.50 * wispA + 0.36 * wispB, 0.0, 1.0);
    tipBreak = 0.64 + 0.36 * (0.5 + 0.5 * cos(ang * 3.0 - t * 0.9));
  }

  float topTrim = smoothstep(1.0, 0.86, y);
  float vFade = smoothstep(0.0, 0.11, y) * smoothstep(min(0.92, tipBreak), 0.22, y) * topTrim;
  float footCorona = exp(-y * 5.6) * (0.42 + 0.28 * pattern) * topTrim;

  // Smooth C1 Fresnel framing: front center over pixel hero stays transparent (~0.12) while edges + back glow.
  vec3 N = normalize(vNormalView);
  vec3 V = normalize(vViewDir);
  float frontDot = dot(N, V);
  float backBias = smoothstep(0.35, -0.35, frontDot);
  float rim = pow(max(1e-4, 1.0 - abs(frontDot)), 1.22);
  float silhouetteMask = clamp(mix(mix(0.12, 0.48, backBias), 1.0, rim), 0.0, 1.0);

  float texGain = uHasMap > 0.5 ? mix(0.68, 1.24, clamp(texLuma, 0.0, 1.0)) : 1.0;
  float bodyEnergy = (pattern * vFade * texGain + footCorona * 0.55) * silhouetteMask;
  float intensity = clamp(bodyEnergy * uOpacity * (1.0 + 0.34 * uReactive01 + 0.42 * uPulse01), 0.0, 0.96);
  if (intensity < 0.008) discard;

  vec3 col = mix(uPrimaryColor, uAccentColor, clamp(rim * 0.62 + pattern * 0.42, 0.0, 1.0));
  col = mix(col, uReactiveColor, clamp(uReactive01 * 0.48 + uPulse01 * 0.62, 0.0, 0.85));
  float hdrScale = mix(0.86, 1.22, clamp(uReactive01 * 0.65 + uPulse01 * 0.95, 0.0, 1.0));
  gl_FragColor = vec4(col * (intensity * hdrScale), intensity);
}`

const DOME_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalView;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vNormalView = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}`

const DOME_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uTime;
uniform float uIntensity01;
uniform float uReactive01;
uniform float uPulse01;
uniform float uPixelSnap;
uniform vec3 uPrimaryColor;
uniform vec3 uAccentColor;
uniform vec3 uReactiveColor;
varying vec2 vUv;
varying vec3 vNormalView;
varying vec3 vViewDir;

const float TWO_PI = 6.2831853;

void main() {
  float t = uPixelSnap > 0.5 ? floor(uTime * 12.0) / 12.0 : uTime;
  float uAng = uPixelSnap > 0.5 ? (floor(vUv.x * 64.0) + 0.5) / 64.0 : vUv.x;
  float y = uPixelSnap > 0.5 ? (floor(vUv.y * 48.0) + 0.5) / 48.0 : vUv.y;
  float ang = uAng * TWO_PI;

  vec3 N = normalize(vNormalView);
  vec3 V = normalize(vViewDir);
  float rim = pow(max(1e-4, 1.0 - abs(dot(N, V))), 3.15);

  // Traveling WS JinZhongZao horizontal scan band + hex lattice ribs, preserving hero clarity in center.
  float scanPos = fract(t * 0.44);
  float scanBand = exp(-pow(max(1e-4, (y - scanPos) * 8.0), 2.0));
  float hexLattice = 0.5 + 0.5 * cos(ang * 12.0 + sin(y * 14.0) * 1.1) * cos(y * 18.0 - t * 1.2);
  float causticTex = 1.0;
  if (uHasMap > 0.5) {
    float uM = abs(fract(uAng * 2.0 - t * 0.08) * 2.0 - 1.0);
    float vM = fract(y * 1.5 - t * 0.14);
    vec4 tex = texture2D(uMap, vec2(uM, vM));
    causticTex = mix(0.76, 1.16, clamp(max(tex.a * 0.6, dot(tex.rgb, vec3(0.3, 0.59, 0.11))), 0.0, 1.0));
  }

  float baseLip = exp(-y * 9.0) * 0.42;
  float apexFade = smoothstep(1.0, 0.88, y);
  float domeSignal = (rim * (0.78 + 0.28 * hexLattice) + scanBand * (0.10 + 0.52 * rim) + baseLip * (0.28 + 0.72 * rim))
                   * causticTex * apexFade;

  float alpha = clamp(domeSignal * uIntensity01, 0.0, 0.66);
  if (alpha < 0.008) discard;

  vec3 col = mix(uPrimaryColor, uAccentColor, clamp(rim * 0.68 + scanBand * 0.35, 0.0, 1.0));
  col = mix(col, uReactiveColor, clamp(uPulse01 * 0.45, 0.0, 0.55));
  // Stay below UnrealBloomPass threshold=1.0 during steady reactive states; only scan ring glints lightly on pulse.
  float hdrGain = 0.82 + 0.14 * clamp(uReactive01, 0.0, 1.0) + 0.24 * clamp(uPulse01 * (rim + scanBand), 0.0, 1.0);
  gl_FragColor = vec4(col * (alpha * hdrGain), alpha);
}`

/** Builds an open cylindrical aura curtain (height 0..1, radius 1 at base, vertex normals outward). */
export function createHeartAuraWallGeometry(): THREE.BufferGeometry {
  const uSegs = 40
  const vSegs = 12
  const stride = vSegs + 1
  const positions = new Float32Array((uSegs + 1) * stride * 3)
  const uvs = new Float32Array((uSegs + 1) * stride * 2)
  const indices: number[] = []

  let pIdx = 0
  let tIdx = 0
  for (let iu = 0; iu <= uSegs; iu += 1) {
    const u = iu / uSegs
    const ang = u * Math.PI * 2
    const cx = Math.sin(ang)
    const cz = Math.cos(ang)
    for (let iv = 0; iv <= vSegs; iv += 1) {
      const v = iv / vSegs
      positions[pIdx++] = cx
      positions[pIdx++] = v
      positions[pIdx++] = cz
      uvs[tIdx++] = u
      uvs[tIdx++] = v
    }
  }

  for (let iu = 0; iu < uSegs; iu += 1) {
    for (let iv = 0; iv < vSegs; iv += 1) {
      const a = iu * stride + iv
      const b = (iu + 1) * stride + iv
      const c = (iu + 1) * stride + (iv + 1)
      const d = iu * stride + (iv + 1)
      indices.push(a, b, d, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/** Builds a protective bell-dome hemisphere (y = 0..1, unit radius at floor lip). */
export function createHeartAuraDomeGeometry(): THREE.BufferGeometry {
  const uSegs = 32
  const vSegs = 14
  const stride = vSegs + 1
  const positions = new Float32Array((uSegs + 1) * stride * 3)
  const uvs = new Float32Array((uSegs + 1) * stride * 2)
  const indices: number[] = []

  let pIdx = 0
  let tIdx = 0
  for (let iu = 0; iu <= uSegs; iu += 1) {
    const u = iu / uSegs
    const ang = u * Math.PI * 2
    const cx = Math.sin(ang)
    const cz = Math.cos(ang)
    for (let iv = 0; iv <= vSegs; iv += 1) {
      const v = iv / vSegs
      const phi = v * Math.PI * 0.5
      // Slight temple-bell shoulder profile before rounding cleanly to the apex.
      const r = Math.cos(phi) * (0.94 + 0.08 * Math.sin(v * Math.PI))
      const y = Math.sin(phi)
      positions[pIdx++] = cx * r
      positions[pIdx++] = y
      positions[pIdx++] = cz * r
      uvs[tIdx++] = u
      uvs[tIdx++] = v
    }
  }

  for (let iu = 0; iu < uSegs; iu += 1) {
    for (let iv = 0; iv < vSegs; iv += 1) {
      const a = iu * stride + iv
      const b = (iu + 1) * stride + iv
      const c = (iu + 1) * stride + (iv + 1)
      const d = iu * stride + (iv + 1)
      indices.push(a, b, d, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/** Creates an HDR-safe additive vertical qi-curtain ShaderMaterial. */
export function createHeartAuraWallShaderMaterial(fallbackTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex },
      uHasMap: { value: 0 },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uWallStyle: { value: 0 },
      uRiseSpeed: { value: 0.5 },
      uTopFlare: { value: 1.18 },
      uReactive01: { value: 0 },
      uPulse01: { value: 0 },
      uPixelSnap: { value: 0 },
      uPrimaryColor: { value: new THREE.Color(0xc99438) },
      uAccentColor: { value: new THREE.Color(0xfff0b3) },
      uReactiveColor: { value: new THREE.Color(0xfff7cc) },
    },
    vertexShader: WALL_VERT,
    fragmentShader: WALL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
}

/** Creates a Fresnel-rimmed JinZhongZao / Taiji shield-dome ShaderMaterial. */
export function createHeartAuraDomeShaderMaterial(fallbackTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex },
      uHasMap: { value: 0 },
      uTime: { value: 0 },
      uIntensity01: { value: 0 },
      uReactive01: { value: 0 },
      uPulse01: { value: 0 },
      uPixelSnap: { value: 0 },
      uPrimaryColor: { value: new THREE.Color(0xdca432) },
      uAccentColor: { value: new THREE.Color(0xffe48f) },
      uReactiveColor: { value: new THREE.Color(0xfff3b0) },
    },
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
}
