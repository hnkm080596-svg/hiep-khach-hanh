// Clean-slate NOSTRA-style Texel-Locked Sprite-Alpha Heart Method Aura Controller.
// Zero 3D cylinders, zero 3D domes, zero 3D ribbons, zero floating backdrop ovals, zero boot preloads.
// Clings pixel-for-pixel onto the live Rig2dQuad_hero sprite frame (inner robe sheen + stepped pixel contour).
// Currently enables ONLY designed scrolls (starting one-by-one with #1: co_ban_noi_cong).

import * as THREE from 'three'
import type { HeartMethodAuraVisualState } from '@/core/contracts/worldRuntime'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import {
  createHeartFlowSealShaderMaterial,
  createHeartSpriteAuraGeometry,
} from './ws3dHeartMethodAuraFlowShaders'
import { resolveHeartMethodAuraSpec, type HeartMethodAuraSpec } from './ws3dHeartMethodAuraSpecs'
import type { HeroSilhouetteBounds, HeroSpriteFrameAuraBinding } from './ws3dTravelRespawnParticles'

const NOOP_RAYCAST = (): void => undefined
const PULSE_DURATION_SEC = 0.45
const PAD_SIDE_PX = 10
const PAD_BOTTOM_PX = 4
const PAD_TOP_PX = 14

export interface Ws3dHeartMethodAuraSyncInput {
  readonly dtSec: number
  readonly heroWx: number
  readonly heroY: number
  readonly heroWz: number
  readonly camYawRad: number
  readonly aura: HeartMethodAuraVisualState | null | undefined
  readonly inCombat: boolean
  readonly isResting: boolean
  readonly alive: boolean
  readonly vanished: boolean
  readonly pixelSnap?: boolean
  readonly fusionActive?: boolean
  readonly fusionYawRad?: number
  readonly groundHeightFn?: (wx: number, wz: number) => number
  readonly heroSilhouetteBounds?: HeroSilhouetteBounds
}

export interface HeartMethodAuraStatsSnapshot {
  readonly activeScrollId: string | null
  readonly tier: number
  readonly archetype: number
  readonly opacity: number
  readonly spriteBound: boolean
  readonly fusionActive: boolean
}

export class Ws3dHeartMethodAuraController {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank
  private readonly auraGeo: THREE.BufferGeometry
  private readonly posAttr: THREE.BufferAttribute
  private readonly uvAttr: THREE.BufferAttribute
  private readonly auraMat: THREE.ShaderMaterial
  private readonly spriteAuraMesh: THREE.Mesh

  private activeSpec: HeartMethodAuraSpec | null = null
  private lastPulseSeq = 0
  private pulseRemainingSec = 0
  private elapsedSec = 0
  private fade01 = 0
  private currentOpacity = 0
  private lastSpriteBound = false
  private lastFusionActive = false
  private lastWidthM = 0
  private lastHeightM = 0
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank) {
    this.root.name = 'WS3D_HeartMethodAura'
    this.root.visible = false
    this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank

    const fallback = assetBank.getFallbackTexture()
    const built = createHeartSpriteAuraGeometry()
    this.auraGeo = built.geometry
    this.posAttr = built.posAttr
    this.uvAttr = built.uvAttr
    this.auraMat = createHeartFlowSealShaderMaterial(fallback)

    this.spriteAuraMesh = new THREE.Mesh(this.auraGeo, this.auraMat)
    this.spriteAuraMesh.name = 'WS3D_HeartSpriteAuraQuad'
    this.spriteAuraMesh.renderOrder = 18
    this.spriteAuraMesh.frustumCulled = false
    this.spriteAuraMesh.visible = false
    this.spriteAuraMesh.raycast = NOOP_RAYCAST
    this.spriteAuraMesh.rotation.order = 'YXZ'
    this.root.add(this.spriteAuraMesh)
  }

  public update(input: Ws3dHeartMethodAuraSyncInput): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, input.dtSec))
    this.elapsedSec += dt

    const rawSpec = resolveHeartMethodAuraSpec(input.aura?.scrollId)
    const nextSpec = rawSpec && rawSpec.designed ? rawSpec : null
    const active = input.alive && !input.vanished && nextSpec !== null

    if (nextSpec) {
      if (this.activeSpec?.scrollId !== nextSpec.scrollId) {
        this.activeSpec = nextSpec
        this.lastPulseSeq = input.aura?.reactivePulseSeq ?? 0
        this.pulseRemainingSec = 0.36
      } else if ((input.aura?.reactivePulseSeq ?? 0) > this.lastPulseSeq) {
        this.lastPulseSeq = input.aura?.reactivePulseSeq ?? 0
        this.pulseRemainingSec = PULSE_DURATION_SEC
      }
    }

    this.pulseRemainingSec = Math.max(0, this.pulseRemainingSec - dt)
    this.fade01 = active ? Math.min(1, this.fade01 + dt * 5.0) : Math.max(0, this.fade01 - dt * 5.0)

    if ((!active && this.fade01 <= 0.005) || !this.activeSpec) {
      this.root.visible = false
      this.spriteAuraMesh.visible = false
      this.activeSpec = null
      this.currentOpacity = 0
      this.lastPulseSeq = 0
      this.lastSpriteBound = false
      this.lastFusionActive = Boolean(input.fusionActive && rawSpec?.scrollId === 'giang_ho_bac_minh_than_cong')
      this.lastWidthM = 0
      this.lastHeightM = 0
      return
    }

    const spec = this.activeSpec
    this.lastFusionActive = Boolean(input.fusionActive && spec.scrollId === 'giang_ho_bac_minh_than_cong')
    const reactive01 = Math.max(0, Math.min(1, input.aura?.reactiveIntensity01 ?? 0))
    const stack01 = Math.max(0, Math.min(1, input.aura?.stackRatio01 ?? 0))
    const pulse01 = this.pulseRemainingSec > 0 ? this.pulseRemainingSec / PULSE_DURATION_SEC : 0
    const breath = 0.96 + 0.04 * Math.sin(this.elapsedSec * 2.1)

    this.currentOpacity = Math.min(0.95, spec.restOpacity * (1 + 0.12 * Math.max(stack01, reactive01)) * breath * this.fade01)
    this.root.visible = this.currentOpacity > 0.01
    this.spriteAuraMesh.visible = this.root.visible
    if (!this.root.visible) return

    const sf = input.heroSilhouetteBounds?.spriteFrame
    if (sf) {
      this.syncToHeroSpriteFrame(sf)
      this.lastSpriteBound = true
    } else {
      this.syncFallbackQuad(input)
      this.lastSpriteBound = false
    }

    this.auraMat.uniforms.uTime!.value = this.elapsedSec
    this.auraMat.uniforms.uOpacity!.value = this.currentOpacity
    this.auraMat.uniforms.uReactive01!.value = reactive01
    this.auraMat.uniforms.uPulse01!.value = pulse01
    this.auraMat.uniforms.uResting01!.value = input.isResting ? 1 : 0
    this.auraMat.uniforms.uArchetype!.value = spec.shroudArchetype
    ;(this.auraMat.uniforms.uPrimaryColor!.value as THREE.Color).setHex(spec.primaryHex)
    ;(this.auraMat.uniforms.uAccentColor!.value as THREE.Color).setHex(spec.accentHex)
    ;(this.auraMat.uniforms.uReactiveColor!.value as THREE.Color).setHex(spec.reactiveHex)
  }

  private syncToHeroSpriteFrame(sf: HeroSpriteFrameAuraBinding): void {
    const duSpan = Math.max(1e-5, sf.u1 - sf.u0)
    const dvSpan = Math.max(1e-5, sf.v1 - sf.v0)
    const frameW = Math.max(0.1, sf.x1 - sf.x0)
    const frameH = Math.max(0.1, sf.y1 - sf.y0)

    const atlasW = Math.max(64, sf.atlasWidthPx)
    const atlasH = Math.max(64, sf.atlasHeightPx)
    const texelU = 1 / atlasW
    const texelV = 1 / atlasH

    const pxWorldX = frameW / Math.max(1, duSpan * atlasW)
    const pxWorldY = frameH / Math.max(1, dvSpan * atlasH)

    const ax0 = sf.x0 - PAD_SIDE_PX * pxWorldX
    const ax1 = sf.x1 + PAD_SIDE_PX * pxWorldX
    const ay0 = sf.y0 - PAD_BOTTOM_PX * pxWorldY
    const ay1 = sf.y1 + PAD_TOP_PX * pxWorldY

    const au0 = sf.u0 - PAD_SIDE_PX * texelU
    const au1 = sf.u1 + PAD_SIDE_PX * texelU
    const av0 = sf.v0 - PAD_BOTTOM_PX * texelV
    const av1 = sf.v1 + PAD_TOP_PX * texelV

    this.writeQuad(ax0, ay0, ax1, ay1, au0, av0, au1, av1)
    this.root.position.set(sf.worldX, sf.worldY, sf.worldZ)
    this.spriteAuraMesh.position.set(0, 0, 0)
    this.spriteAuraMesh.rotation.set(sf.rotX, sf.rotY, 0)

    this.auraMat.uniforms.uSpriteMap!.value = sf.texture
    this.auraMat.uniforms.uHasSprite!.value = 1
    ;(this.auraMat.uniforms.uAtlasSize!.value as THREE.Vector2).set(atlasW, atlasH)
    ;(this.auraMat.uniforms.uCellBounds!.value as THREE.Vector4).set(sf.u0, sf.v0, sf.u1, sf.v1)
  }

  private syncFallbackQuad(input: Ws3dHeartMethodAuraSyncInput): void {
    const w = input.heroSilhouetteBounds?.widthM ?? 0.82
    const y0 = input.heroSilhouetteBounds?.bottomY ?? 0
    const y1 = input.heroSilhouetteBounds?.topY ?? 1.50
    this.writeQuad(-w * 0.65, y0 - 0.08, w * 0.65, y1 + 0.24, -0.1, -0.05, 1.1, 1.15)
    this.root.position.set(input.heroWx, input.heroY, input.heroWz)
    this.spriteAuraMesh.position.set(0, 0, 0)
    this.spriteAuraMesh.rotation.set(-THREE.MathUtils.degToRad(20.6), input.camYawRad, 0)

    this.auraMat.uniforms.uSpriteMap!.value = this.assetBank.getFallbackTexture()
    this.auraMat.uniforms.uHasSprite!.value = 0
    ;(this.auraMat.uniforms.uAtlasSize!.value as THREE.Vector2).set(64, 64)
    ;(this.auraMat.uniforms.uCellBounds!.value as THREE.Vector4).set(0, 0, 1, 1)
  }

  private writeQuad(
    x0: number, y0: number, x1: number, y1: number,
    u0: number, v0: number, u1: number, v1: number,
  ): void {
    const pos = this.posAttr.array as Float32Array
    pos[0] = x0; pos[1] = y0; pos[2] = 0
    pos[3] = x1; pos[4] = y0; pos[5] = 0
    pos[6] = x1; pos[7] = y1; pos[8] = 0
    pos[9] = x0; pos[10] = y1; pos[11] = 0
    const uv = this.uvAttr.array as Float32Array
    uv[0] = u0; uv[1] = v0; uv[2] = u1; uv[3] = v0
    uv[4] = u1; uv[5] = v1; uv[6] = u0; uv[7] = v1
    this.posAttr.needsUpdate = true
    this.uvAttr.needsUpdate = true
    this.auraGeo.computeBoundingSphere()
    this.lastWidthM = x1 - x0
    this.lastHeightM = y1 - y0
  }

  public invalidateGroundCache(): void {
    // Sprite-clinging aura owns zero ground vertices.
  }

  public isActive(): boolean { return this.root.visible && this.fade01 > 0.01 }
  public getActiveCount(): number { return this.isActive() ? 1 : 0 }
  public getActiveScrollId(): string | null { return this.isActive() ? (this.activeSpec?.scrollId ?? null) : null }
  public getActiveArchetype(): number | null { return this.isActive() ? (this.activeSpec?.shroudArchetype ?? null) : null }
  public getSpriteAuraMaterial(): THREE.ShaderMaterial { return this.auraMat }
  public getBodyShroudMaterial(): THREE.ShaderMaterial { return this.auraMat }
  public getGroundSealMaterial(): THREE.ShaderMaterial { return this.auraMat }
  public getLastGroundDiameterM(): number { return 0 }
  public getBodyShroudDimensionsM(): { readonly widthM: number; readonly heightM: number } {
    return { widthM: this.lastWidthM, heightM: this.lastHeightM }
  }

  public getStats(): HeartMethodAuraStatsSnapshot {
    return {
      activeScrollId: this.getActiveScrollId(),
      tier: this.activeSpec?.tier ?? 0,
      archetype: this.activeSpec?.shroudArchetype ?? -1,
      opacity: Number(this.currentOpacity.toFixed(3)),
      spriteBound: this.lastSpriteBound,
      fusionActive: this.lastFusionActive,
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.auraGeo.dispose()
    this.auraMat.dispose()
    this.spriteAuraMesh.parent?.remove(this.spriteAuraMesh)
    this.root.parent?.remove(this.root)
  }
}
