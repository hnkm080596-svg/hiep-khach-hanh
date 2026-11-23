// Live 3D-to-2D cel-pixel sprite card baker: 128x128 NearestFilter RT, 1px pixel-ink outline, real shadows, and 2D jade X-Ray.

import * as THREE from 'three'
import { WS3D_XRAY_JADE_HEX } from './ws3dCelShader'

export const WS3D_SPRITE_BAKE_RES = 128
const WS3D_CARD_INK_HEX = 0x181310
export const WS3D_BAKE_ELEV_RAD = (20.6 * Math.PI) / 180

const BAKE_CAM_DIST_M = 12
// Foot anchor leaves ~18.5 texels below center ankle for striding boot toes + 1px ink outline.
export const WS3D_BAKE_FOOT_V = 0.145
// Ray-aligned pull along camera elevation vector (0, sin(20.6), cos(20.6)): zero screen-space float while
// clearing +1.8m stone stair nosings and arched bridge planks cleanly without ankle clipping.
export const WS3D_CARD_CAMERA_PULL_M = 0.16
const CARD_ALPHA_TEST = 0.45
const CARD_POLYGON_OFFSET_FACTOR = -1.5
const CARD_POLYGON_OFFSET_UNITS = -2.0
const SHADOW_DEPTH_OFFSET_FACTOR = 2.0
const SHADOW_DEPTH_OFFSET_UNITS = 2.0
const NOOP_RAYCAST = (): void => undefined

export interface Ws3dSpriteCardGrounding {
  readonly orthoSpan: number
  readonly targetY: number
  readonly cardWidth: number
  readonly cardHeight: number
  readonly cardBaseY: number
  readonly footLiftM: number
  readonly cameraZBiasM: number
}

export function computeSpriteCardGrounding(heightM: number): Ws3dSpriteCardGrounding {
  const cosElev = Math.cos(WS3D_BAKE_ELEV_RAD)
  const sinElev = Math.sin(WS3D_BAKE_ELEV_RAD)
  const orthoSpan = Math.max(2.75, heightM * 1.54)
  const targetY = ((0.5 - WS3D_BAKE_FOOT_V) * orthoSpan) / cosElev
  const cardWidth = orthoSpan
  const cardHeight = orthoSpan / cosElev
  const footLiftM = WS3D_CARD_CAMERA_PULL_M * sinElev
  const cameraZBiasM = WS3D_CARD_CAMERA_PULL_M * cosElev
  const cardBaseY = cardHeight * (0.5 - WS3D_BAKE_FOOT_V) + footLiftM
  return { orthoSpan, targetY, cardWidth, cardHeight, cardBaseY, footLiftM, cameraZBiasM }
}

export function disposeObjectGpuResources(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    geometries.add(obj.geometry)
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const mat of mats) {
      materials.add(mat)
      if (
        (mat instanceof THREE.MeshStandardMaterial ||
          mat instanceof THREE.MeshBasicMaterial ||
          mat instanceof THREE.MeshToonMaterial) &&
        mat.map
      ) {
        textures.add(mat.map)
      }
    }
  })
  for (const geo of geometries) geo.dispose()
  for (const tex of textures) tex.dispose()
  for (const mat of materials) mat.dispose()
}

export interface Ws3dSpriteCardRig {
  readonly renderTarget: THREE.WebGLRenderTarget
  readonly cardMesh: THREE.Mesh
  readonly xrayMesh: THREE.Mesh
  readonly grounding: Ws3dSpriteCardGrounding
  readonly orthoSpan: number
  readonly targetY: number
  readonly cardWidth: number
  readonly cardHeight: number
  applyDayNight(nightFactor: number, tintColor: THREE.Color): void
  setHitFlash(intensity01: number): void
  setOpacity(opacity01: number): void
  setOccluded(occluded: boolean): void
  setCastShadow(cast: boolean): void
  setBillboardYaw(yawRad: number): void
  dispose(): void
}

const CARD_INK_UNIFORMS = `#include <common>
uniform vec3 uCardInkColor;
uniform vec3 uCardDayNightTint;
uniform float uCardHitFlash;
uniform float uCardTexelStep;`

const CARD_INK_MAP_HOOK = `#ifdef USE_MAP
vec4 sampledDiffuseColor = texture2D( map, vMapUv );
float ws3dCenterA = sampledDiffuseColor.a;
float ws3dNbrA = max(
  max( texture2D( map, vMapUv + vec2( uCardTexelStep, 0.0 ) ).a, texture2D( map, vMapUv - vec2( uCardTexelStep, 0.0 ) ).a ),
  max( texture2D( map, vMapUv + vec2( 0.0, uCardTexelStep ) ).a, texture2D( map, vMapUv - vec2( 0.0, uCardTexelStep ) ).a )
);
if ( ws3dCenterA < 0.45 && ws3dNbrA >= 0.45 ) {
  sampledDiffuseColor = vec4( uCardInkColor, 1.0 );
}
diffuseColor *= sampledDiffuseColor;
#endif`

const CARD_TINT_HOOK = `outgoingLight = outgoingLight * uCardDayNightTint;
outgoingLight = mix( outgoingLight, vec3( 1.0, 0.90, 0.68 ), uCardHitFlash );
#include <opaque_fragment>`

const XRAY_CARD_MAP_HOOK = `#ifdef USE_MAP
diffuseColor.a *= texture2D( map, vMapUv ).a;
#endif`

function createTiltedSpriteCardGeometry(width: number, height: number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 1, 1)
  // Upward-forward shading normal ensures upright 2D cards receive golden sunlight & moonlight from any azimuth.
  const nrm = new THREE.Vector3(0, 0.86, 0.51).normalize()
  const attr = geo.attributes.normal
  if (attr) {
    for (let i = 0; i < attr.count; i += 1) {
      attr.setXYZ(i, nrm.x, nrm.y, nrm.z)
    }
    attr.needsUpdate = true
  }
  return geo
}

function createPixelInkCardMaterial(texture: THREE.Texture): {
  readonly material: THREE.MeshStandardMaterial
  readonly uDayNightTint: { value: THREE.Color }
  readonly uHitFlash: { value: number }
} {
  const uInkColor = { value: new THREE.Color(WS3D_CARD_INK_HEX) }
  const uDayNightTint = { value: new THREE.Color(0xffffff) }
  const uHitFlash = { value: 0 }
  const uTexelStep = { value: 1 / WS3D_SPRITE_BAKE_RES }

  const mat = new THREE.MeshStandardMaterial({
    name: 'ws3d_2d_sprite_card',
    color: 0xffffff,
    map: texture,
    roughness: 0.92,
    metalness: 0.0,
    alphaTest: CARD_ALPHA_TEST,
    transparent: false,
    side: THREE.DoubleSide,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: CARD_POLYGON_OFFSET_FACTOR,
    polygonOffsetUnits: CARD_POLYGON_OFFSET_UNITS,
  })
  mat.customProgramCacheKey = () => 'ws3d_2d_card_ink_v1'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCardInkColor = uInkColor
    shader.uniforms.uCardDayNightTint = uDayNightTint
    shader.uniforms.uCardHitFlash = uHitFlash
    shader.uniforms.uCardTexelStep = uTexelStep
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', CARD_INK_UNIFORMS)
      .replace('#include <map_fragment>', CARD_INK_MAP_HOOK)
      .replace('#include <opaque_fragment>', CARD_TINT_HOOK)
  }
  return { material: mat, uDayNightTint, uHitFlash }
}

function createXrayCardMaterial(texture: THREE.Texture): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    name: 'ws3d_2d_xray_card',
    color: WS3D_XRAY_JADE_HEX,
    map: texture,
    alphaTest: CARD_ALPHA_TEST,
    transparent: true,
    opacity: 0.58,
    depthTest: true,
    depthFunc: THREE.GreaterDepth,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  mat.customProgramCacheKey = () => 'ws3d_2d_xray_card_v1'
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', XRAY_CARD_MAP_HOOK)
  }
  return mat
}

export function createSpriteCardRig(packId: string, heightM: number): Ws3dSpriteCardRig {
  const rt = new THREE.WebGLRenderTarget(WS3D_SPRITE_BAKE_RES, WS3D_SPRITE_BAKE_RES, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    format: THREE.RGBAFormat,
    generateMipmaps: false,
    depthBuffer: true,
    stencilBuffer: false,
  })
  rt.texture.colorSpace = THREE.LinearSRGBColorSpace
  rt.texture.minFilter = THREE.NearestFilter
  rt.texture.magFilter = THREE.NearestFilter
  rt.texture.generateMipmaps = false

  const grounding = computeSpriteCardGrounding(heightM)
  const { orthoSpan, targetY, cardWidth, cardHeight, cardBaseY, cameraZBiasM } = grounding

  const cardGeo = createTiltedSpriteCardGeometry(cardWidth, cardHeight)
  const { material: cardMat, uDayNightTint, uHitFlash } = createPixelInkCardMaterial(rt.texture)
  const depthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: rt.texture,
    alphaTest: CARD_ALPHA_TEST,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: SHADOW_DEPTH_OFFSET_FACTOR,
    polygonOffsetUnits: SHADOW_DEPTH_OFFSET_UNITS,
  })

  const cardMesh = new THREE.Mesh(cardGeo, cardMat)
  cardMesh.name = `Ws3dCard_${packId}`
  cardMesh.position.set(0, cardBaseY, cameraZBiasM)
  cardMesh.customDepthMaterial = depthMat
  cardMesh.receiveShadow = true
  cardMesh.castShadow = false
  cardMesh.frustumCulled = false
  cardMesh.raycast = NOOP_RAYCAST

  const xrayMat = createXrayCardMaterial(rt.texture)
  const xrayMesh = new THREE.Mesh(cardGeo, xrayMat)
  xrayMesh.name = `Ws3dXrayCard_${packId}`
  xrayMesh.position.set(0, cardBaseY, cameraZBiasM)
  xrayMesh.visible = false
  xrayMesh.renderOrder = 25
  xrayMesh.castShadow = false
  xrayMesh.receiveShadow = false
  xrayMesh.frustumCulled = false
  xrayMesh.raycast = NOOP_RAYCAST

  return {
    renderTarget: rt, cardMesh, xrayMesh, grounding, orthoSpan, targetY, cardWidth, cardHeight,
    applyDayNight(_nightFactor: number, tintColor: THREE.Color): void {
      uDayNightTint.value.copy(tintColor)
    },
    setHitFlash(intensity01: number): void {
      uHitFlash.value = Math.max(0, Math.min(1, intensity01))
    },
    setOpacity(opacity01: number): void {
      const clamped = Math.max(0, Math.min(1, opacity01))
      cardMat.transparent = clamped < 0.99
      cardMat.opacity = clamped
    },
    setOccluded(occluded: boolean): void {
      xrayMesh.visible = occluded
    },
    setCastShadow(cast: boolean): void {
      cardMesh.castShadow = cast
    },
    setBillboardYaw(yawRad: number): void {
      const ox = Math.sin(yawRad) * cameraZBiasM
      const oz = Math.cos(yawRad) * cameraZBiasM
      cardMesh.position.set(ox, cardBaseY, oz)
      xrayMesh.position.set(ox, cardBaseY, oz)
      cardMesh.rotation.y = yawRad
      xrayMesh.rotation.y = yawRad
    },
    dispose(): void {
      cardMesh.parent?.remove(cardMesh)
      xrayMesh.parent?.remove(xrayMesh)
      cardGeo.dispose()
      cardMat.dispose()
      depthMat.dispose()
      xrayMat.dispose()
      rt.dispose()
    },
  }
}

export class Ws3dSharedSpriteBaker {
  private readonly bakeScene = new THREE.Scene()
  private readonly bakeCam = new THREE.OrthographicCamera(-1.5, 1.5, 1.5, -1.5, 0.1, 40)
  private readonly keyLight = new THREE.DirectionalLight(0xfff4d6, 1.85)
  private readonly hemiLight = new THREE.HemisphereLight(0xd2e4ff, 0x6f624e, 1.05)
  private readonly rimLight = new THREE.DirectionalLight(0xffe4ad, 0.65)
  private readonly savedClearColor = new THREE.Color()

  constructor() {
    this.keyLight.position.set(4.5, 6.2, 5.2)
    this.rimLight.position.set(-4.5, 4.0, -4.5)
    this.bakeScene.add(this.keyLight, this.hemiLight, this.rimLight)
  }

  public bake(
    renderer: THREE.WebGLRenderer | null,
    rig: Ws3dSpriteCardRig,
    modelPivot: THREE.Object3D,
    nightFactor = 0,
  ): boolean {
    if (!renderer) return false

    const half = rig.orthoSpan * 0.5
    this.bakeCam.left = -half
    this.bakeCam.right = half
    this.bakeCam.top = half
    this.bakeCam.bottom = -half
    this.bakeCam.position.set(
      0,
      rig.targetY + BAKE_CAM_DIST_M * Math.sin(WS3D_BAKE_ELEV_RAD),
      BAKE_CAM_DIST_M * Math.cos(WS3D_BAKE_ELEV_RAD),
    )
    this.bakeCam.lookAt(0, rig.targetY, 0)
    this.bakeCam.updateProjectionMatrix()
    this.bakeCam.updateMatrixWorld()

    // Keep offscreen cel-bake crisp and bright; main world lighting applies directional sun, lanterns, and night mood.
    const nf = Math.max(0, Math.min(1, nightFactor))
    this.keyLight.intensity = 1.85 - nf * 0.15
    this.hemiLight.intensity = 1.05 - nf * 0.08

    const prevTarget = renderer.getRenderTarget()
    const prevAutoClear = renderer.autoClear
    const prevShadows = renderer.shadowMap.enabled
    const prevToneMapping = renderer.toneMapping
    renderer.getClearColor(this.savedClearColor)
    const prevClearAlpha = renderer.getClearAlpha()

    this.bakeScene.add(modelPivot)
    modelPivot.updateMatrixWorld(true)

    try {
      renderer.shadowMap.enabled = false
      renderer.toneMapping = THREE.NoToneMapping
      renderer.autoClear = true
      renderer.setRenderTarget(rig.renderTarget)
      renderer.setClearColor(0x000000, 0)
      renderer.clear(true, true, false)
      renderer.render(this.bakeScene, this.bakeCam)
      return true
    } finally {
      this.bakeScene.remove(modelPivot)
      renderer.setRenderTarget(prevTarget)
      renderer.setClearColor(this.savedClearColor, prevClearAlpha)
      renderer.autoClear = prevAutoClear
      renderer.shadowMap.enabled = prevShadows
      renderer.toneMapping = prevToneMapping
    }
  }

  public dispose(): void {
    this.bakeScene.clear()
  }
}
