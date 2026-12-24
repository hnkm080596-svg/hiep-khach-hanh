// True 3D Sculpted Daoist/Imperial Square Calligraphy Seal (An Trien 3D) for #36 vo_dang_y_thien_do_long_cong.
// Crafted to the same procedural 3D standard as Ws3dKimChungBell3d (ws3dKimChungBell3d.ts):
//   - Multi-part merged 3D BufferGeometry:
//       * partKind = 0: 14-tier chamfered 4-sided square Imperial Seal Pedestal (An Dai) with glowing
//         vermilion-cinnabar bottom stamp plate, cast-gold mouldings, 4 bevelled corner pillars, and stepped altar crown.
//       * partKind = 1: 3D Crossed Twin-Arch Sovereign Dragon Knob (Giao Long An Nuu) + Taiji finial pearl on top.
//   - Two-pass BackSide/FrontSide premultiplied custom ShaderMaterial (toneMapped: false) with 3D view-space
//     directional gold/jade/cinnabar lighting, Bagua & archaic seal-script carved reliefs, earth-crushing
//     impact shock-pulse (uImpactPulse), and 3D ghost afterimages!

import * as THREE from 'three'

const NOOP_RAYCAST = (): void => undefined

const SEAL_BLOCK_PROFILE: readonly (readonly [number, number])[] = [
  [0.000, 0.000],
  [0.715, 0.000],
  [0.730, 0.022],
  [0.730, 0.068],
  [0.752, 0.092],
  [0.706, 0.118],
  [0.706, 0.182],
  [0.724, 0.198],
  [0.702, 0.214],
  [0.702, 0.486],
  [0.726, 0.504],
  [0.704, 0.522],
  [0.744, 0.578],
  [0.668, 0.632],
  [0.535, 0.718],
  [0.485, 0.748],
  [0.000, 0.752],
]

const CHAMFER_SQUARE_RING: readonly (readonly [number, number])[] = [
  [1.00, -0.85],
  [1.00, 0.85],
  [0.85, 1.00],
  [-0.85, 1.00],
  [-1.00, 0.85],
  [-1.00, -0.85],
  [-0.85, -1.00],
  [0.85, -1.00],
]

function buildChamferedSealBlockGeometry(): THREE.BufferGeometry {
  const ringCount = SEAL_BLOCK_PROFILE.length
  const segs = CHAMFER_SQUARE_RING.length
  const cols = segs + 1
  const vertCount = ringCount * cols
  const positions = new Float32Array(vertCount * 3)
  const indexList: number[] = []

  for (let r = 0; r < ringCount; r += 1) {
    const [halfExt, y] = SEAL_BLOCK_PROFILE[r]!
    for (let c = 0; c < cols; c += 1) {
      const [ux, uz] = CHAMFER_SQUARE_RING[c % segs]!
      const idx = (r * cols + c) * 3
      positions[idx] = ux * halfExt
      positions[idx + 1] = y
      positions[idx + 2] = uz * halfExt
    }
  }

  for (let r = 0; r < ringCount - 1; r += 1) {
    for (let c = 0; c < segs; c += 1) {
      const a = r * cols + c
      const b = a + 1
      const d = (r + 1) * cols + c
      const e = d + 1
      indexList.push(a, d, b, b, d, e)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setIndex(indexList)
  geo.computeVertexNormals()
  return geo
}

function appendIndexedPart(
  src: THREE.BufferGeometry,
  kindVal: number,
  posOut: number[],
  normOut: number[],
  kindOut: number[],
  idxOut: number[],
): void {
  const pAttr = src.getAttribute('position') as THREE.BufferAttribute
  const nAttr = src.getAttribute('normal') as THREE.BufferAttribute
  const idx = src.getIndex()
  const baseVert = posOut.length / 3
  for (let i = 0; i < pAttr.count; i += 1) {
    posOut.push(pAttr.getX(i), pAttr.getY(i), pAttr.getZ(i))
    normOut.push(nAttr.getX(i), nAttr.getY(i), nAttr.getZ(i))
    kindOut.push(kindVal)
  }
  if (idx) {
    for (let i = 0; i < idx.count; i += 1) idxOut.push(baseVert + idx.getX(i))
  } else {
    for (let i = 0; i < pAttr.count; i += 1) idxOut.push(baseVert + i)
  }
}

export function buildVoDangImperialSealGeometry(): THREE.BufferGeometry {
  const blockGeo = buildChamferedSealBlockGeometry()
  const archX = new THREE.TorusGeometry(0.285, 0.056, 10, 22, Math.PI)
  archX.translate(0, 0.735, 0)

  const archZ = new THREE.TorusGeometry(0.285, 0.056, 10, 22, Math.PI)
  archZ.rotateY(Math.PI * 0.5)
  archZ.translate(0, 0.735, 0)

  const finialPearl = new THREE.SphereGeometry(0.098, 14, 10)
  finialPearl.scale(1.0, 1.16, 1.0)
  finialPearl.translate(0, 1.075, 0)

  const posOut: number[] = []
  const normOut: number[] = []
  const kindOut: number[] = []
  const idxOut: number[] = []

  appendIndexedPart(blockGeo, 0, posOut, normOut, kindOut, idxOut)
  appendIndexedPart(archX, 1, posOut, normOut, kindOut, idxOut)
  appendIndexedPart(archZ, 1, posOut, normOut, kindOut, idxOut)
  appendIndexedPart(finialPearl, 1, posOut, normOut, kindOut, idxOut)

  blockGeo.dispose()
  archX.dispose()
  archZ.dispose()
  finialPearl.dispose()

  const merged = new THREE.BufferGeometry()
  merged.setAttribute('position', new THREE.Float32BufferAttribute(posOut, 3))
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normOut, 3))
  merged.setAttribute('aPartKind', new THREE.Float32BufferAttribute(kindOut, 1))
  merged.setIndex(idxOut)
  merged.computeBoundingSphere()
  return merged
}

const SEAL_3D_VERT = /* glsl */ `
attribute float aPartKind;
varying vec3 vLocalPos;
varying vec3 vViewNormal;
varying vec3 vViewDir;
varying float vPartKind;

void main() {
  vPartKind = aPartKind;
  vLocalPos = position;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vViewNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`

const SEAL_3D_FRAG = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform float uPassSide;
uniform float uClimax;
uniform float uGhost;
uniform float uImpactPulse;
varying vec3 vLocalPos;
varying vec3 vViewNormal;
varying vec3 vViewDir;
varying float vPartKind;

float hashSeal12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float sealScriptPattern(vec2 uvGrid, float seedShift) {
  vec2 cell = floor(uvGrid);
  vec2 f = fract(uvGrid);
  float h = hashSeal12(cell + seedShift);
  float barH = step(0.42, h) * (1.0 - smoothstep(0.18, 0.30, abs(f.y - 0.5)));
  float barV = step(0.38, fract(h * 7.13)) * (1.0 - smoothstep(0.18, 0.30, abs(f.x - 0.5)));
  return clamp(max(barH, barV), 0.0, 1.0);
}

void main() {
  if (uOpacity <= 0.01) discard;

  vec3 N = normalize(vViewNormal) * uPassSide;
  vec3 V = normalize(vViewDir);
  float ndotv = clamp(dot(N, V), 0.0, 1.0);

  vec3 L1 = normalize(vec3(-0.46, 0.58, 0.67));
  vec3 L2 = normalize(vec3(0.52, -0.22, 0.82));
  vec3 H1 = normalize(L1 + V);
  float ndotl1 = clamp(dot(N, L1), 0.0, 1.0);
  float ndotl2 = clamp(dot(N, L2), 0.0, 1.0);
  float specRaw = pow(clamp(dot(N, H1), 0.0, 1.0), 20.0);
  float spec = mix(specRaw, floor(specRaw * 4.0 + 0.35) / 4.0, 0.42);
  float fresnel = pow(1.0 - ndotv, 2.10);

  vec3 xuanJadeDark = vec3(0.08, 0.13, 0.14);
  vec3 celadonJade = vec3(0.20, 0.36, 0.34);
  vec3 deepBronze = vec3(0.36, 0.18, 0.04);
  vec3 imperialGold = mix(vec3(0.93, 0.73, 0.24), vec3(0.99, 0.83, 0.33), uClimax);
  vec3 cinnabarRed = mix(vec3(0.84, 0.17, 0.12), vec3(0.96, 0.25, 0.15), uClimax);
  vec3 ivorySpec = vec3(0.97, 0.92, 0.78);

  if (uGhost > 0.5) {
    vec3 ghostCol = mix(cinnabarRed, imperialGold, clamp(0.28 + 0.58 * fresnel + 0.24 * vLocalPos.y, 0.0, 1.0));
    float ghostA = clamp((0.20 + 0.56 * fresnel + 0.16 * ndotl1) * uOpacity * (uPassSide < 0.0 ? 0.45 : 1.0), 0.0, 0.62);
    if (ghostA <= 0.008) discard;
    gl_FragColor = vec4(min(vec3(0.89), ghostCol * ghostA * 1.06), ghostA);
    return;
  }

  float y = vLocalPos.y;
  float shockWaveY = mix(0.02, 1.05, clamp(1.0 - uImpactPulse, 0.0, 1.0));
  float shockBand = uImpactPulse * exp(-pow((y - shockWaveY) / 0.18, 2.0));

  if (vPartKind > 0.5 || y >= 0.70) {
    float archScale = 0.5 + 0.5 * cos((vLocalPos.x + vLocalPos.z) * 26.0);
    vec3 knobCol = mix(deepBronze, imperialGold, clamp(0.26 + 0.66 * ndotl1 + 0.16 * archScale, 0.0, 1.0));
    knobCol = mix(knobCol, ivorySpec, clamp(spec * 0.85 + fresnel * 0.32 + shockBand * 0.55, 0.0, 1.0));
    float sideAtten = uPassSide < 0.0 ? 0.52 : 1.0;
    float knobA = clamp((0.70 + 0.22 * fresnel + 0.14 * spec) * uOpacity * sideAtten, 0.0, 0.90);
    gl_FragColor = vec4(min(vec3(0.92), knobCol * knobA * (1.06 + 0.18 * uImpactPulse)), knobA);
    return;
  }

  if (y <= 0.088) {
    vec2 stampUv = vLocalPos.xz / 0.715;
    float boxD = max(abs(stampUv.x), abs(stampUv.y));
    float outerBorder = smoothstep(0.80, 0.86, boxD) * (1.0 - smoothstep(0.95, 0.99, boxD));
    float crossDiv = (1.0 - smoothstep(0.03, 0.06, abs(stampUv.x))) + (1.0 - smoothstep(0.03, 0.06, abs(stampUv.y)));
    float glyphStroke = boxD < 0.77 ? sealScriptPattern((stampUv + 1.0) * 4.5, 3.0) : 0.0;
    float sealRelief = clamp(max(outerBorder, max(crossDiv * step(boxD, 0.84) * 0.85, glyphStroke)), 0.0, 1.0);

    vec3 baseRim = mix(deepBronze, cinnabarRed, 0.76);
    vec3 glowStamp = mix(cinnabarRed, ivorySpec, clamp(0.38 + 0.35 * uImpactPulse + 0.18 * sin(uTime * 6.0), 0.0, 1.0));
    vec3 botCol = mix(baseRim, glowStamp, sealRelief);
    float botA = clamp((0.74 + 0.20 * sealRelief) * uOpacity * (uPassSide < 0.0 ? 0.54 : 1.0), 0.0, 0.92);
    gl_FragColor = vec4(min(vec3(0.92), botCol * botA * (1.08 + 0.20 * uImpactPulse)), botA);
    return;
  }

  float absX = abs(vLocalPos.x);
  float absZ = abs(vLocalPos.z);
  float cornerChamfer = 1.0 - smoothstep(0.04, 0.13, abs(absX - absZ));
  float ringCollar = 1.0 - smoothstep(0.008, 0.022, abs(y - 0.094));
  float ringBot = 1.0 - smoothstep(0.007, 0.020, abs(y - 0.198));
  float ringTop = 1.0 - smoothstep(0.007, 0.020, abs(y - 0.504));
  float ringEave = 1.0 - smoothstep(0.010, 0.026, abs(y - 0.578));
  float goldFrame = clamp(max(cornerChamfer * 0.92, max(max(ringCollar, ringEave), max(ringBot, ringTop))), 0.0, 1.0);

  float faceCoord = absX > absZ ? vLocalPos.z : vLocalPos.x;
  float friezeGlyph = 0.0;
  if (y >= 0.228 && y <= 0.474 && abs(faceCoord) < 0.53) {
    vec2 fUv = vec2((faceCoord + 0.53) / 1.06 * 9.0, (y - 0.228) / 0.246 * 4.0);
    friezeGlyph = sealScriptPattern(fUv, absX > absZ ? 11.0 : 23.0) * 0.94;
  }

  vec3 jadeBody = mix(xuanJadeDark, celadonJade, clamp(0.24 + 0.56 * ndotl1 + 0.28 * ndotl2, 0.0, 1.0));
  vec3 goldTrim = mix(deepBronze, imperialGold, clamp(0.34 + 0.65 * ndotl1 + 0.25 * spec, 0.0, 1.0));
  vec3 glyphGlow = mix(cinnabarRed, imperialGold, clamp(0.42 + 0.35 * uImpactPulse + 0.18 * sin(uTime * 5.0 + y * 8.0), 0.0, 1.0));

  vec3 surfCol = mix(jadeBody, goldTrim, clamp(goldFrame * 0.88 + fresnel * 0.54, 0.0, 1.0));
  surfCol = mix(surfCol, glyphGlow, clamp(friezeGlyph * 0.88 + shockBand * 0.65, 0.0, 1.0));
  surfCol = mix(surfCol, ivorySpec, clamp(spec * 0.58 + shockBand * 0.35, 0.0, 1.0));

  float bodyA = 0.42 + 0.32 * fresnel + 0.24 * goldFrame + 0.22 * friezeGlyph + 0.16 * spec + 0.14 * uImpactPulse;
  float rawA = clamp(bodyA, 0.0, 0.90);
  if (uPassSide < 0.0) {
    surfCol = mix(xuanJadeDark, surfCol, 0.58);
    rawA *= 0.48;
  }
  float finalA = clamp(rawA * uOpacity, 0.0, 0.90);
  if (finalA <= 0.01) discard;

  gl_FragColor = vec4(min(vec3(0.92), surfCol * finalA * (1.06 + 0.18 * uImpactPulse)), finalA);
}
`

export function createVoDangSeal3dMaterial(side: THREE.Side, passSideVal: number, isGhost: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uPassSide: { value: passSideVal },
      uClimax: { value: 0 },
      uGhost: { value: isGhost ? 1 : 0 },
      uImpactPulse: { value: 0 },
    },
    vertexShader: SEAL_3D_VERT,
    fragmentShader: SEAL_3D_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    forceSinglePass: true,
    toneMapped: false,
  })
}

export interface Seal3dPair {
  readonly group: THREE.Group
  readonly backMat: THREE.ShaderMaterial
  readonly frontMat: THREE.ShaderMaterial
}

export function createVoDangSeal3dPair(
  sharedGeo: THREE.BufferGeometry,
  backOrder: number,
  frontOrder: number,
  isGhost: boolean,
): Seal3dPair {
  const group = new THREE.Group()
  group.visible = false
  group.raycast = NOOP_RAYCAST

  const backMat = createVoDangSeal3dMaterial(THREE.BackSide, -1, isGhost)
  const frontMat = createVoDangSeal3dMaterial(THREE.FrontSide, 1, isGhost)

  const backMesh = new THREE.Mesh(sharedGeo, backMat)
  backMesh.renderOrder = backOrder
  backMesh.frustumCulled = false
  backMesh.raycast = NOOP_RAYCAST

  const frontMesh = new THREE.Mesh(sharedGeo, frontMat)
  frontMesh.renderOrder = frontOrder
  frontMesh.frustumCulled = false
  frontMesh.raycast = NOOP_RAYCAST

  group.add(backMesh, frontMesh)
  return { group, backMat, frontMat }
}

export function syncVoDangSeal3dPair(
  pair: Seal3dPair,
  visible: boolean,
  timeSec: number,
  opacity: number,
  isClimax: boolean,
  impactPulse = 0,
): void {
  pair.group.visible = visible && opacity > 0.01
  if (!pair.group.visible) return
  const climaxVal = isClimax ? 1 : 0
  for (const mat of [pair.backMat, pair.frontMat]) {
    mat.uniforms.uTime!.value = timeSec
    mat.uniforms.uOpacity!.value = opacity
    mat.uniforms.uClimax!.value = climaxVal
    mat.uniforms.uImpactPulse!.value = impactPulse
  }
}
