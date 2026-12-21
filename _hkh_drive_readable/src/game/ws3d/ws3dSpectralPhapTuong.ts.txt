// 1.65x Rig2D rawTarget Spectral Phap Tuong giant celestial silhouette behind Hero.

import * as THREE from 'three'
import { setWs3dSubtreeActive } from './ws3dMaterialPolicy'
import {
  computeRig2dDisplayCenterY,
  createSkyTiltedCardGeo,
  RIG2D_CAM_CENTER_Y,
  RIG2D_DISPLAY_CENTER_Y,
  RIG2D_RES_PX,
  RIG2D_SPAN_M,
  RIG2D_WORLD_ELEV_RAD,
} from './ws3dRig2dMath'

const SPECTRAL_SCALE = 1.65
const SPECTRAL_FADE_DURATION_SEC = 0.4

export interface Ws3dSpectralPhapTuongHandle {
  readonly root: THREE.Group
  update(
    dtSec: number,
    active: boolean,
    spectralTex: THREE.Texture | null,
    camYawRad: number,
    pelvisOffset: THREE.Vector3,
    nightFactor?: number,
    resPx?: number,
    spanM?: number,
    camCenterY?: number,
  ): void
  isActive(): boolean
  dispose(): void
}

const SPECTRAL_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const SPECTRAL_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uTime;
uniform float uOpacity;
uniform float uTexel;
uniform vec3 uBodyColor;
uniform vec3 uRimColor;
varying vec2 vUv;

void main() {
  float aC = texture2D(uMap, vUv).a;
  if (aC <= 0.1 || uOpacity <= 0.01) discard;
  float aL = texture2D(uMap, vUv + vec2(-uTexel, 0.0)).a;
  float aR = texture2D(uMap, vUv + vec2( uTexel, 0.0)).a;
  float aU = texture2D(uMap, vUv + vec2(0.0,  uTexel)).a;
  float aD = texture2D(uMap, vUv + vec2(0.0, -uTexel)).a;
  float rim = clamp(1.0 - min(min(aL, aR), min(aU, aD)), 0.0, 1.0);
  float shimmer = 0.85 + 0.15 * sin(vUv.y * 28.0 - uTime * 5.4);
  vec3 col = mix(uBodyColor, uRimColor, rim) * shimmer;
  float alpha = mix(0.46, 0.92, rim) * uOpacity;
  gl_FragColor = vec4(col, alpha);
}
`

export function createSpectralPhapTuongOverlay(): Ws3dSpectralPhapTuongHandle {
  const root = new THREE.Group()
  root.name = 'Rig2dSpectralPhapTuong'
  setWs3dSubtreeActive(root, false)

  let geo = createSkyTiltedCardGeo(
    RIG2D_SPAN_M * SPECTRAL_SCALE,
    RIG2D_DISPLAY_CENTER_Y * SPECTRAL_SCALE,
  )
  let curResPx = RIG2D_RES_PX
  let curSpanM = RIG2D_SPAN_M
  let curCamCenterY = RIG2D_CAM_CENTER_Y
  const fallbackTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat)
  fallbackTex.minFilter = THREE.NearestFilter
  fallbackTex.magFilter = THREE.NearestFilter
  fallbackTex.generateMipmaps = false
  fallbackTex.needsUpdate = true

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uTexel: { value: 1 / RIG2D_RES_PX },
      uBodyColor: { value: new THREE.Color(0.32, 0.96, 1.18) },
      uRimColor: { value: new THREE.Color(1.45, 1.28, 0.62) },
    },
    vertexShader: SPECTRAL_VERT,
    fragmentShader: SPECTRAL_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  })

  const mesh = new THREE.Mesh(geo, mat)
  mesh.renderOrder = 14
  mesh.frustumCulled = false
  root.add(mesh)

  let fade01 = 0
  let clockSec = 0
  return {
    root,
    update(
      dtSec,
      active,
      spectralTex,
      camYawRad,
      pelvisOffset,
      nightFactor = 0,
      resPx = RIG2D_RES_PX,
      spanM = RIG2D_SPAN_M,
      camCenterY = RIG2D_CAM_CENTER_Y,
    ) {
      const dt = Math.max(0, dtSec)
      clockSec += dt
      const step = dt / SPECTRAL_FADE_DURATION_SEC
      fade01 = active ? Math.min(1, fade01 + step) : Math.max(0, fade01 - step)
      if (fade01 <= 0.01 || !spectralTex) {
        setWs3dSubtreeActive(root, false)
        return
      }
      if (resPx > 0 && resPx !== curResPx) {
        curResPx = resPx
        if (mat.uniforms.uTexel) mat.uniforms.uTexel.value = 1 / resPx
      }
      if (Math.abs(spanM - curSpanM) > 1e-4 || Math.abs(camCenterY - curCamCenterY) > 1e-4) {
        const nextGeo = createSkyTiltedCardGeo(
          spanM * SPECTRAL_SCALE,
          computeRig2dDisplayCenterY(camCenterY) * SPECTRAL_SCALE,
        )
        mesh.geometry = nextGeo
        geo.dispose()
        geo = nextGeo
        curSpanM = spanM
        curCamCenterY = camCenterY
      }
      setWs3dSubtreeActive(root, true)
      const nightBoost = 1 + Math.max(0, Math.min(1, nightFactor)) * 0.25
      if (mat.uniforms.uMap) mat.uniforms.uMap.value = spectralTex
      if (mat.uniforms.uTime) mat.uniforms.uTime.value = clockSec
      if (mat.uniforms.uOpacity) mat.uniforms.uOpacity.value = fade01 * 0.72 * nightBoost

      const s = Math.sin(camYawRad)
      const c = Math.cos(camYawRad)
      root.position.set(pelvisOffset.x - s * 0.18, pelvisOffset.y, pelvisOffset.z - c * 0.18)
      mesh.rotation.order = 'YXZ'
      mesh.rotation.set(-RIG2D_WORLD_ELEV_RAD, camYawRad, 0)
    },
    isActive() {
      return fade01 > 0.01 && root.visible
    },
    dispose() {
      root.parent?.remove(root)
      geo.dispose()
      mat.dispose()
      fallbackTex.dispose()
    },
  }
}
