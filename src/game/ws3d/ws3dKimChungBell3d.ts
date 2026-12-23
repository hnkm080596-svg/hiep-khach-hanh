// True 3D Revolved Shaolin Temple Golden Bell (Dai Hong Chung / Kim Chung Trao) for #3 thieu_lam_kim_chung_trao.
// Replaces flat 2D billboard bell outlines with an authentic classical Tang/Ming Buddhist bronze bell mesh
// enclosing the hero in real 3D world space:
//   - Two-pass hardware Z-depth ordered rendering around Rig2dQuad_hero (depthWrite=true at renderOrder 0):
//       1) BackSide pass (renderOrder = 17): hollow inner bronze-gold cavity & back scalloped lip behind hero.
//       2) FrontSide pass (renderOrder = 19): crystal-clear (~4%) center in front of hero face/body,
//          gleaming 3D grazing Fresnel golden walls, 8-lobed scalloped cast mouth lip, 4 vertical Dharma ribs,
//          upper panel Nhu Dinh acoustic studs, 360-deg Buddhist Sanskrit mantra band, and 3D Bo Lao arch handle!
//   - Slowly revolves in 3D (0.28 rad/s) so ribs, handle, scalloped mouth, and glyphs show true 3D parallax.
//   - Lazily built on first Kim Chung Trao equip (zero boot overhead, zero GC per frame, detached on other scrolls).

import * as THREE from 'three'

const NOOP_RAYCAST = (): void => undefined

// Classical Chinese Dai Hong Chung profile [radiusM, heightM] from mouth lip (y=0.042) to lotus crown (y=1.555):
const TEMPLE_BELL_PROFILE: readonly (readonly [number, number])[] = [
  [0.612, 0.042],
  [0.646, 0.062],
  [0.640, 0.092],
  [0.608, 0.138],
  [0.574, 0.195],
  [0.548, 0.255],
  [0.532, 0.298],
  [0.542, 0.314], // Lower cast-bronze moulding ring
  [0.526, 0.332],
  [0.518, 0.410],
  [0.510, 0.505],
  [0.518, 0.520], // Lower Sanskrit sutra border ring
  [0.504, 0.536],
  [0.496, 0.635],
  [0.490, 0.734],
  [0.502, 0.750], // Upper Sanskrit sutra border ring
  [0.486, 0.766],
  [0.478, 0.900],
  [0.470, 1.045],
  [0.480, 1.062], // Upper shoulder moulding ring
  [0.462, 1.080],
  [0.446, 1.165],
  [0.416, 1.250],
  [0.368, 1.330],
  [0.302, 1.398],
  [0.222, 1.452],
  [0.182, 1.482],
  [0.194, 1.502], // Sculpted Lotus Crown Seat (Lien Hoa Toa) outer petal rim
  [0.160, 1.528],
  [0.104, 1.546],
  [0.042, 1.554],
  [0.000, 1.556],
]

function buildTempleBellGeometry(): THREE.BufferGeometry {
  const lathePts = TEMPLE_BELL_PROFILE.map(([r, y]) => new THREE.Vector2(r, y))
  const bellGeo = new THREE.LatheGeometry(lathePts, 48)

  // Build 3D upright Bo Lao suspension arch handle (half-torus loop atop the Lotus Crown Seat at y=1.545..1.665):
  const handleGeo = new THREE.TorusGeometry(0.082, 0.020, 10, 22, Math.PI)
  handleGeo.translate(0, 1.546, 0)

  const bPos = bellGeo.getAttribute('position') as THREE.BufferAttribute
  const bNorm = bellGeo.getAttribute('normal') as THREE.BufferAttribute
  const bIdx = bellGeo.getIndex()!

  const hPos = handleGeo.getAttribute('position') as THREE.BufferAttribute
  const hNorm = handleGeo.getAttribute('normal') as THREE.BufferAttribute
  const hIdx = handleGeo.getIndex()!

  const totalVerts = bPos.count + hPos.count
  const positions = new Float32Array(totalVerts * 3)
  const normals = new Float32Array(totalVerts * 3)
  const partKind = new Float32Array(totalVerts)

  positions.set(bPos.array as Float32Array, 0)
  normals.set(bNorm.array as Float32Array, 0)
  partKind.fill(0, 0, bPos.count)

  positions.set(hPos.array as Float32Array, bPos.count * 3)
  normals.set(hNorm.array as Float32Array, bNorm.count * 3)
  partKind.fill(1, bPos.count, totalVerts)

  const totalIndices = bIdx.count + hIdx.count
  const indices = new Uint32Array(totalIndices)
  for (let i = 0; i < bIdx.count; i += 1) {
    indices[i] = bIdx.getX(i)
  }
  const vertOffset = bPos.count
  for (let i = 0; i < hIdx.count; i += 1) {
    indices[bIdx.count + i] = hIdx.getX(i) + vertOffset
  }

  bellGeo.dispose()
  handleGeo.dispose()

  const merged = new THREE.BufferGeometry()
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  merged.setAttribute('aPartKind', new THREE.BufferAttribute(partKind, 1))
  merged.setIndex(new THREE.BufferAttribute(indices, 1))
  merged.computeBoundingSphere()
  return merged
}

const BELL_3D_VERT = /* glsl */ `
attribute float aPartKind;
uniform float uTime;
varying vec3 vLocalPos;
varying vec3 vViewNormal;
varying vec3 vViewDir;
varying float vPartKind;

void main() {
  vec3 pos = position;
  vPartKind = aPartKind;
  if (aPartKind < 0.5) {
    // Auspicious 8-lobed lotus-wave scalloped cast mouth rim + subtle acoustic breathing vibration:
    float theta = atan(pos.z, pos.x);
    float mouthMask = smoothstep(0.24, 0.045, pos.y);
    pos.y += 0.015 * cos(theta * 8.0) * mouthMask;
    float chimeVib = sin(pos.y * 18.0 - uTime * 5.4) * 0.0025 * smoothstep(1.20, 0.10, pos.y);
    pos.xz *= (1.0 + chimeVib);
  }
  vLocalPos = pos;
  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  vViewNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`

const BELL_3D_FRAG = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform float uPassSide;
uniform float uPulse01;
uniform float uReactive01;
varying vec3 vLocalPos;
varying vec3 vViewNormal;
varying vec3 vViewDir;
varying float vPartKind;

float hashBell12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  if (uOpacity <= 0.01) discard;

  vec3 N = normalize(vViewNormal) * uPassSide;
  vec3 V = normalize(vViewDir);
  float ndotv = clamp(dot(N, V), 0.0, 1.0);

  // 3D directional temple-gold lighting in view space (sunward upper-left key + warm right-lower bounce):
  vec3 L1 = normalize(vec3(-0.48, 0.56, 0.67));
  vec3 L2 = normalize(vec3(0.54, -0.18, 0.82));
  vec3 H1 = normalize(L1 + V);
  float ndotl1 = clamp(dot(N, L1), 0.0, 1.0);
  float ndotl2 = clamp(dot(N, L2), 0.0, 1.0);
  float specRaw = pow(clamp(dot(N, H1), 0.0, 1.0), 18.0);
  // Subtle pixel-art friendly stepped sheen blended with smooth metallic gold highlight:
  float spec = mix(specRaw, floor(specRaw * 4.0 + 0.35) / 4.0, 0.40);
  float fresnel = pow(1.0 - ndotv, 2.35);

  vec3 deepBronze = vec3(0.38, 0.19, 0.03);
  vec3 antiqueGold = vec3(0.78, 0.48, 0.10);
  vec3 imperialGold = vec3(0.99, 0.80, 0.25);
  vec3 specularIvory = vec3(1.0, 0.96, 0.78);

  float y = vLocalPos.y;
  float theta = atan(vLocalPos.z, vLocalPos.x);

  // Top 3D Bo Lao suspension arch handle & sculpted Lotus Crown Seat (y >= 1.475):
  if (vPartKind > 0.5 || y >= 1.475) {
    float lotusPetal = (vPartKind < 0.5) ? (0.5 + 0.5 * cos(theta * 12.0)) : 0.6;
    vec3 crownCol = mix(deepBronze, imperialGold, clamp(0.22 + 0.68 * ndotl1 + 0.20 * lotusPetal, 0.0, 1.0));
    crownCol = mix(crownCol, specularIvory, clamp(spec * 0.85 + fresnel * 0.35, 0.0, 1.0));
    float sideAtten = uPassSide < 0.0 ? 0.48 : 1.0;
    float crownA = clamp((0.46 + 0.26 * fresnel + 0.18 * spec) * uOpacity * sideAtten, 0.0, 0.74);
    vec3 premulCrown = min(vec3(0.91), crownCol * (crownA * (1.05 + 0.22 * uPulse01)));
    gl_FragColor = vec4(premulCrown, crownA);
    return;
  }

  // 1) Cast-bronze architectural reliefs on the 3D bell body (revolve physically in 3D with mesh rotation!):
  // Rolled thick mouth lip bevel (follows the 8-lobed scalloped wave):
  float scallopY = 0.015 * cos(theta * 8.0);
  float lipRelY = y - scallopY;
  float mouthLip = smoothstep(0.125, 0.072, lipRelY);
  float mouthCrest = 1.0 - smoothstep(0.008, 0.024, abs(lipRelY - 0.068));

  // Horizontal cast moulding rings (lower waist, sutra borders, upper shoulder):
  float ringLower = 1.0 - smoothstep(0.006, 0.017, abs(y - 0.314));
  float ringSutraBot = 1.0 - smoothstep(0.005, 0.015, abs(y - 0.520));
  float ringSutraTop = 1.0 - smoothstep(0.005, 0.015, abs(y - 0.750));
  float ringShoulder = 1.0 - smoothstep(0.006, 0.017, abs(y - 1.062));
  float shoulderLotus = (1.0 - smoothstep(0.010, 0.028, abs(y - (1.115 + 0.018 * abs(cos(theta * 8.0)))))) * 0.72;
  float horzRings = max(max(ringLower, ringShoulder), max(max(ringSutraBot, ringSutraTop), shoulderLotus));

  // 4 traditional vertical temple-bell Dharma ribs dividing the circumference into 4 panels:
  float quadSin = abs(sin(theta * 2.0));
  float vertRib = (1.0 - smoothstep(0.014, 0.044, quadSin))
    * smoothstep(0.30, 0.34, y) * smoothstep(1.16, 1.06, y);

  // 3x3 Nhu Dinh (traditional raised golden acoustic boss studs) inside each of the 4 upper panels (y = 0.80..1.01):
  float panelPhase = fract((theta * 2.0) / 3.14159265);
  float studMasks = 0.0;
  if (y >= 0.78 && y <= 1.03 && panelPhase > 0.20 && panelPhase < 0.80) {
    float colU = (panelPhase - 0.24) / 0.52 * 2.0;
    float rowV = (y - 0.81) / 0.19 * 2.0;
    vec2 studCell = fract(vec2(colU, rowV) + 0.5) - 0.5;
    vec2 studIdx = floor(vec2(colU, rowV) + 0.5);
    if (studIdx.x >= 0.0 && studIdx.x <= 2.0 && studIdx.y >= 0.0 && studIdx.y <= 2.0) {
      float dStud = length(vec2(studCell.x * 0.075, studCell.y * 0.065));
      studMasks = 1.0 - smoothstep(0.010, 0.021, dStud);
    }
  }

  // Pixel-quantized Sacred Buddhist Sanskrit Mantra Band (y = 0.555..0.715) inside each quadrant panel:
  float sutraGlyph = 0.0;
  if (y >= 0.552 && y <= 0.718 && quadSin > 0.14) {
    float gx = floor(((theta + 3.14159265) / 6.2831853) * 96.0);
    float gy = floor(((y - 0.552) / 0.166) * 10.0);
    float charSlot = mod(gx, 4.0);
    if (charSlot < 2.8 && gy >= 1.0 && gy <= 8.0) {
      float hSeed = hashBell12(vec2(floor(gx / 4.0), gy));
      float stroke = step(0.38, hSeed) * (0.75 + 0.25 * sin(uTime * 2.6 + floor(gx / 4.0)));
      sutraGlyph = stroke * 0.88;
    }
  }

  // Acoustic downward chime wave + combat pulse resonance ring:
  float chimeRipple = 0.5 + 0.5 * sin(y * 20.0 - uTime * 4.2);
  float pulseWaveY = mix(1.45, 0.05, clamp(1.0 - uPulse01, 0.0, 1.0));
  float pulseBand = uPulse01 * exp(-pow((y - pulseWaveY) / 0.14, 2.0));

  float reliefMask = clamp(
    max(max(mouthLip * 0.88, mouthCrest), max(max(horzRings, vertRib * 0.90), max(studMasks, sutraGlyph))),
    0.0,
    1.0
  );

  // 2) Material Shading: Crystal-clear center (~3.5% alpha so hero sprite stays razor-sharp!) + glowing 3D gold walls & reliefs:
  vec3 metalBase = mix(deepBronze, antiqueGold, clamp(0.20 + 0.65 * ndotl1 + 0.25 * ndotl2, 0.0, 1.0));
  vec3 goldHighlight = mix(imperialGold, specularIvory, clamp(spec * 0.75 + mouthCrest * 0.55 + pulseBand * 0.60, 0.0, 1.0));
  vec3 surfaceCol = mix(metalBase, goldHighlight, clamp(fresnel * 0.62 + reliefMask * 0.72 + spec * 0.80, 0.0, 1.0));

  // Transparency profile: ultra-clean center window, rich 3D grazing edge & embossed relief definition:
  float baseWindowA = 0.036 + 0.018 * chimeRipple;
  float edgeWallA = fresnel * (0.34 + 0.08 * uReactive01);
  float reliefA = reliefMask * (0.36 + 0.14 * ndotl1);
  float specA = spec * 0.26 + pulseBand * 0.24;

  float rawAlpha = clamp(baseWindowA + edgeWallA + reliefA + specA, 0.0, 0.68);
  // BackSide recedes gently behind the hero into warm antique bronze depth:
  if (uPassSide < 0.0) {
    surfaceCol = mix(deepBronze, surfaceCol, 0.62);
    rawAlpha *= 0.44;
  }

  float finalA = clamp(rawAlpha * uOpacity, 0.0, 0.66);
  if (finalA <= 0.008) discard;

  float lumGain = (uPassSide > 0.0 ? 1.06 : 0.82) + 0.22 * uPulse01;
  vec3 premulRgb = min(vec3(0.91), surfaceCol * (finalA * lumGain));
  gl_FragColor = vec4(premulRgb, finalA);
}
`

export class Ws3dKimChungBell3d {
  public readonly group = new THREE.Group()
  private geo: THREE.BufferGeometry | null = null
  private backMat: THREE.ShaderMaterial | null = null
  private frontMat: THREE.ShaderMaterial | null = null
  private backMesh: THREE.Mesh | null = null
  private frontMesh: THREE.Mesh | null = null
  private heightScale = 1
  private smoothWorldY = Number.NaN
  private disposed = false

  constructor() {
    this.group.name = 'WS3D_KimChungBell3dGroup'
    this.group.visible = false
    this.group.raycast = NOOP_RAYCAST
  }

  private ensureBuilt(): void {
    if (this.geo) return
    this.geo = buildTempleBellGeometry()
    const makeMat = (side: THREE.Side, passSideVal: number): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0 },
          uPassSide: { value: passSideVal },
          uPulse01: { value: 0 },
          uReactive01: { value: 0 },
        },
        vertexShader: BELL_3D_VERT,
        fragmentShader: BELL_3D_FRAG,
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

    this.backMat = makeMat(THREE.BackSide, -1)
    this.frontMat = makeMat(THREE.FrontSide, 1)

    this.backMesh = new THREE.Mesh(this.geo, this.backMat)
    this.backMesh.name = 'WS3D_KimChungBell3dBack'
    this.backMesh.renderOrder = 17
    this.backMesh.frustumCulled = false
    this.backMesh.raycast = NOOP_RAYCAST

    this.frontMesh = new THREE.Mesh(this.geo, this.frontMat)
    this.frontMesh.name = 'WS3D_KimChungBell3dFront'
    this.frontMesh.renderOrder = 19
    this.frontMesh.frustumCulled = false
    this.frontMesh.raycast = NOOP_RAYCAST

    this.group.add(this.backMesh, this.frontMesh)
  }

  public isActive(): boolean {
    return this.group.visible && Boolean(this.group.parent)
  }

  public getFrontMaterial(): THREE.ShaderMaterial | null {
    return this.frontMat
  }

  public getSmoothWorldY(): number {
    return this.smoothWorldY
  }

  private resolveSmoothBellY(cleanFootY: number, groundWorldY: number | undefined, dtSec: number): number {
    const hasGround = groundWorldY !== undefined && Number.isFinite(groundWorldY)
    const targetY = hasGround && Math.abs(cleanFootY - groundWorldY) <= 0.14 ? groundWorldY : cleanFootY
    if (!Number.isFinite(this.smoothWorldY) || Math.abs(targetY - this.smoothWorldY) > 1.5) {
      this.smoothWorldY = targetY
      return targetY
    }
    const alpha = dtSec > 0 ? Math.min(1, Math.max(0.14, dtSec * 16)) : 1
    this.smoothWorldY += (targetY - this.smoothWorldY) * alpha
    return this.smoothWorldY
  }

  public sync(input: {
    readonly parentGroup: THREE.Group
    readonly active: boolean
    readonly dtSec: number
    readonly elapsedSec: number
    readonly opacity: number
    readonly fade01: number
    readonly pulse01: number
    readonly reactive01: number
    readonly isResting: boolean
    readonly heroWx: number
    readonly heroWz: number
    readonly footWorldY: number
    readonly groundWorldY?: number
    readonly rootWorldX: number
    readonly rootWorldY: number
    readonly rootWorldZ: number
  }): void {
    if (this.disposed) return
    if (!input.active || input.opacity <= 0.01) {
      this.group.visible = false
      if (this.group.parent) this.group.parent.remove(this.group)
      this.smoothWorldY = Number.NaN
      return
    }

    this.ensureBuilt()
    if (!this.group.parent) input.parentGroup.add(this.group)

    const targetScaleY = input.isResting ? 0.80 : 1.0
    const lerpT = input.dtSec > 0 ? Math.min(1, input.dtSec * 8.0) : 1
    this.heightScale += (targetScaleY - this.heightScale) * lerpT

    const bellY = this.resolveSmoothBellY(input.footWorldY, input.groundWorldY, input.dtSec)
    const emerge01 = Math.min(1, Math.max(0, input.fade01))
    const radialScale = 0.92 + 0.08 * emerge01
    // Cancel parent root's texel-snapped sprite position so the 3D bell glides smoothly at (heroWx, bellY, heroWz):
    this.group.position.set(input.heroWx - input.rootWorldX, bellY - input.rootWorldY, input.heroWz - input.rootWorldZ)
    this.group.scale.set(radialScale, this.heightScale * (0.94 + 0.06 * emerge01), radialScale)
    this.group.rotation.set(0, input.elapsedSec * 0.28, 0)
    this.group.visible = true

    for (const mat of [this.backMat, this.frontMat]) {
      if (!mat) continue
      mat.uniforms.uTime!.value = input.elapsedSec
      mat.uniforms.uOpacity!.value = Math.min(0.95, input.opacity)
      mat.uniforms.uPulse01!.value = input.pulse01
      mat.uniforms.uReactive01!.value = input.reactive01
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.geo?.dispose()
    this.backMat?.dispose()
    this.frontMat?.dispose()
    this.geo = null
    this.backMat = null
    this.frontMat = null
    this.backMesh = null
    this.frontMesh = null
    this.group.parent?.remove(this.group)
  }
}
