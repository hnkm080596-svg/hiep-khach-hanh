// Zero-GC 1.5x True 3D Imperial Seal Slam Pool for Vo Dang Y Thien Do Long Cong (Hit 5)
// Locked to the exact same 4.68m unified seal footprint (+/-1.179m outer square edge) as
// Ws3dVfxVoDangGroundCharPool (Hits 1..4 at +/-0.538m quadrant centers), so when the 3D Seal slams down
// it fits 1:1 right over the 4 black-ink characters, stamps the red outer frame & '+' divider around them,
// turns all 4 characters Vermilion-Red, and releases cleanly to reveal the unified 4-character Red Seal!

import * as THREE from 'three'
import { logicalAngleToWorldDir } from '@/core/world-combat/spatial/worldCombatMeters'
import type { Ws3dAssetCache } from './ws3dAssets'
import {
  buildVoDangImperialSealGeometry,
  createVoDangSeal3dPair,
  syncVoDangSeal3dPair,
  type Seal3dPair,
} from './ws3dVoDangSeal3d'
import type { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import {
  Ws3dVfxVoDangGroundCharPool,
  YTDL_UNIFIED_SEAL_DIAM_M,
  type FallingSmallCharSpawnSpec,
} from './ws3dVfxVoDangGroundChars'

export type { FallingSmallCharSpawnSpec }

const NOOP_RAYCAST = (): void => undefined
const SEAL_3D_POOL_SIZE = 6
const IMPRINT_FX_ID = 'combat/vd-ytdl-seal-ground-imprint'
const SHOCKWAVE_FX_ID = 'combat/vd-ytdl-seal-air-shockwave'

// Exact 1:1 physical footprint match: ground seal border = +/-(0.72 * 0.35 * 4.68) = +/-1.1794m;
// 3D Seal geometry stamp lip halfExt = 0.730 -> baseScale = 1.1794 / 0.730 = 1.6156!
const UNIFIED_SEAL_3D_BASE_SCALE = (0.72 * 0.35 * YTDL_UNIFIED_SEAL_DIAM_M) / 0.73

function resolveSealWorldYawRad(logicalAngleRad: number): number {
  const { dirWx, dirWz } = logicalAngleToWorldDir(logicalAngleRad)
  return Math.atan2(-dirWx, -dirWz)
}

export interface FallingSealSpawnSpec {
  readonly wx: number
  readonly groundY: number
  readonly wz: number
  readonly scale: number
  readonly isClimax: boolean
  readonly yawRad: number
  readonly nightFactor: number
  readonly groundHeightFn: (wx: number, wz: number) => number
  readonly showSkill: boolean
  readonly showImpact: boolean
  readonly attackSpeedScale?: number
  readonly onImpulse?: (hitstopMs: number, shakePx: number) => void
}

interface FallingSeal3dSlot {
  active: boolean
  elapsedSec: number
  condenseSec: number
  plungeSec: number
  pinHoldSec: number
  fadeSec: number
  asScale: number
  wx: number
  groundY: number
  wz: number
  scale: number
  isClimax: boolean
  yawRad: number
  nightFactor: number
  groundHeightFn: (wx: number, wz: number) => number
  showImpact: boolean
  imprintSpawned: boolean
  onImpulse?: (hitstopMs: number, shakePx: number) => void
  mainPair: Seal3dPair | null
  ghostPairs: readonly Seal3dPair[]
}

export class Ws3dVfxVoDangFallingSealPool {
  public readonly root = new THREE.Group()
  private readonly groundCharPool: Ws3dVfxVoDangGroundCharPool
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private readonly pools: Ws3dVfxPools
  private readonly sealSlots: FallingSeal3dSlot[] = []
  private sharedSealGeo: THREE.BufferGeometry | null = null
  private timeAccumSec = 0
  private sealCursor = 0
  private lastCamYawRad = 0
  private disposed = false

  constructor(
    flipbookPool: Ws3dVfxPixelFlipbookPool,
    pools: Ws3dVfxPools,
    assetCache: Ws3dAssetCache | null = null,
  ) {
    this.root.name = 'WS3D_VoDangFallingSeals3D'
    this.root.raycast = NOOP_RAYCAST
    this.flipbookPool = flipbookPool
    this.pools = pools
    this.groundCharPool = new Ws3dVfxVoDangGroundCharPool(flipbookPool, pools, assetCache)
    this.root.add(this.groundCharPool.root)
    const flatGround = (): number => 0

    for (let i = 0; i < SEAL_3D_POOL_SIZE; i += 1) {
      this.sealSlots.push({
        active: false, elapsedSec: 0, condenseSec: 0.13, plungeSec: 0.105, pinHoldSec: 0.15, fadeSec: 0.22,
        asScale: 1, wx: 0, groundY: 0, wz: 0, scale: 1, isClimax: false, yawRad: 0, nightFactor: 0,
        groundHeightFn: flatGround, showImpact: true, imprintSpawned: false, onImpulse: undefined,
        mainPair: null, ghostPairs: [],
      })
    }
  }

  private ensureSeal3dSlotBuilt(slot: FallingSeal3dSlot): void {
    if (slot.mainPair) return
    if (!this.sharedSealGeo) this.sharedSealGeo = buildVoDangImperialSealGeometry()
    const mainPair = createVoDangSeal3dPair(this.sharedSealGeo, 21, 23, false)
    const g1 = createVoDangSeal3dPair(this.sharedSealGeo, 19, 20, true)
    const g2 = createVoDangSeal3dPair(this.sharedSealGeo, 18, 19, true)
    const g3 = createVoDangSeal3dPair(this.sharedSealGeo, 17, 18, true)
    this.root.add(g3.group, g2.group, g1.group, mainPair.group)
    slot.mainPair = mainPair
    slot.ghostPairs = [g1, g2, g3]
  }

  public spawnSmallCharDrop(spec: FallingSmallCharSpawnSpec): void {
    this.groundCharPool.spawn(spec)
  }

  public spawn(spec: FallingSealSpawnSpec): void {
    if (this.disposed) return
    if (spec.showImpact) {
      this.flipbookPool.ensureLoaded(IMPRINT_FX_ID)
      this.flipbookPool.ensureLoaded(SHOCKWAVE_FX_ID)
    }
    const asScale = Number.isFinite(spec.attackSpeedScale) && (spec.attackSpeedScale ?? 0) > 0
      ? Math.max(0.6, Math.min(2.0, spec.attackSpeedScale!))
      : 1
    if (!spec.showSkill) {
      if (spec.showImpact) {
        this.groundCharPool.activateGroundedNear(spec.wx, spec.wz)
        this.spawnImprintAndShockwave(
          spec.wx, spec.groundY, spec.wz, spec.isClimax, spec.yawRad,
          spec.nightFactor, spec.groundHeightFn, asScale, spec.onImpulse,
        )
      }
      return
    }

    const slot = this.sealSlots.find((s) => !s.active) ?? this.sealSlots[this.sealCursor++ % this.sealSlots.length]!
    this.ensureSeal3dSlotBuilt(slot)
    slot.active = true
    slot.elapsedSec = 0
    slot.asScale = asScale
    slot.condenseSec = (spec.isClimax ? 0.14 : 0.125) / asScale
    slot.plungeSec = (spec.isClimax ? 0.11 : 0.10) / asScale
    slot.pinHoldSec = 0.15
    slot.fadeSec = 0.22
    slot.wx = spec.wx
    slot.groundY = spec.groundY
    slot.wz = spec.wz
    slot.scale = 1.0
    slot.isClimax = spec.isClimax
    slot.yawRad = spec.yawRad
    slot.nightFactor = spec.nightFactor
    slot.groundHeightFn = spec.groundHeightFn
    slot.showImpact = spec.showImpact
    slot.imprintSpawned = false
    slot.onImpulse = spec.onImpulse
    this.syncSeal3dSlot(slot)
  }

  private triggerTouchdown(slot: FallingSeal3dSlot): void {
    if (slot.imprintSpawned) return
    slot.imprintSpawned = true
    this.groundCharPool.activateGroundedNear(slot.wx, slot.wz)
    if (slot.showImpact) {
      this.spawnImprintAndShockwave(
        slot.wx, slot.groundY, slot.wz, slot.isClimax,
        slot.yawRad, slot.nightFactor, slot.groundHeightFn, slot.asScale, slot.onImpulse,
      )
    }
  }

  private spawnImprintAndShockwave(
    wx: number, groundY: number, wz: number, isClimax: boolean,
    yawRad: number, nightFactor: number, groundHeightFn: (wx: number, wz: number) => number,
    asScale: number, onImpulse?: (hitstopMs: number, shakePx: number) => void,
  ): void {
    const worldYaw = resolveSealWorldYawRad(yawRad)
    const shockWidthM = isClimax ? 6.45 : 5.65
    const shockHeightM = shockWidthM * (128 / 240)
    // Exact 4.68m open 4-quadrant seal frame matching the 4 fallen characters at (+-0.538m, +-0.538m)!
    this.flipbookPool.spawn({
      fxId: IMPRINT_FX_ID, wx, wy: groundY + 0.075, wz,
      widthM: YTDL_UNIFIED_SEAL_DIAM_M, heightM: YTDL_UNIFIED_SEAL_DIAM_M, delaySec: 0,
      ttlSec: 3.2, animDurationSec: 0.46, fadeOutSec: 0.85,
      orientation: 'ground_flat', groundYawRad: worldYaw, groundHeightFn, groundLiftM: 0.075,
      opacity: 0.98, hdr: 0.98, renderOrder: 17,
    })
    // Bottom-flush 240x128 sheet (OY=124/128): quad bottom +0.015m above terrain keeps blast flush on dirt with zero clipping
    this.flipbookPool.spawn({
      fxId: SHOCKWAVE_FX_ID, wx, wy: groundY + shockHeightM * 0.5 + 0.015, wz,
      widthM: shockWidthM, heightM: shockHeightM, delaySec: 0, ttlSec: (isClimax ? 0.72 : 0.62) / asScale,
      orientation: 'billboard', flipX: (Math.round(wx * 10 + wz * 10) & 1) === 1,
      opacity: 0.98, hdr: 1.0, renderOrder: 20,
    })
    this.pools.spawnImpactLight(wx, groundY + 0.42, wz, 0xf2b498, isClimax ? 6.2 : 4.9, isClimax ? 0.92 : 0.84, nightFactor)
    onImpulse?.(isClimax ? 42 : 32, isClimax ? 5.8 : 4.6)
  }

  private syncSeal3dSlot(slot: FallingSeal3dSlot): void {
    if (!slot.mainPair) return
    const totalSec = slot.condenseSec + slot.plungeSec + slot.pinHoldSec + slot.fadeSec
    const alive = slot.elapsedSec < totalSec
    const startY = slot.groundY + 4.35
    const landY = slot.groundY + 0.035
    const targetYaw = resolveSealWorldYawRad(slot.yawRad)
    const baseScale = UNIFIED_SEAL_3D_BASE_SCALE

    let wy = startY
    let radialScale = baseScale
    let heightScale = baseScale
    let opacity = 0.96
    let yaw = targetYaw
    let tiltX = 0.12
    let ghostBaseOp = 0
    let impactPulse = 0

    if (slot.elapsedSec < slot.condenseSec) {
      const u = Math.max(0, Math.min(1, slot.elapsedSec / Math.max(1e-4, slot.condenseSec)))
      wy = startY + 0.22 * Math.sin(u * Math.PI * 0.5)
      radialScale = baseScale * (0.82 + 0.18 * u)
      heightScale = radialScale
      opacity = 0.38 + 0.60 * u
      yaw = targetYaw + (1 - u) * 0.42
      tiltX = 0.12 * (1 - 0.4 * u)
    } else if (slot.elapsedSec < slot.condenseSec + slot.plungeSec) {
      const u = Math.max(0, Math.min(1, (slot.elapsedSec - slot.condenseSec) / Math.max(1e-4, slot.plungeSec)))
      const slam = Math.pow(u, 3.4)
      const apexY = startY + 0.22
      wy = apexY + (landY - apexY) * slam
      radialScale = baseScale
      heightScale = baseScale * (1.02 + 0.14 * u)
      opacity = 0.98
      tiltX = 0.07 * (1 - slam)
      ghostBaseOp = 0.66
    } else {
      const groundElapsed = slot.elapsedSec - slot.condenseSec - slot.plungeSec
      this.triggerTouchdown(slot)
      wy = landY
      tiltX = 0
      if (groundElapsed < 0.12) {
        const bu = groundElapsed / 0.12
        const compress = Math.sin(bu * Math.PI) * 0.18
        radialScale = baseScale * (1.0 + compress * 0.45)
        heightScale = baseScale * (1.0 - compress)
      }
      impactPulse = Math.max(0, 1 - groundElapsed / 0.26)
      // After stamping firmly, lifts slightly and dissolves cleanly so the 4-character Red Seal inside is clearly revealed!
      if (groundElapsed >= slot.pinHoldSec) {
        const fu = Math.min(1, (groundElapsed - slot.pinHoldSec) / Math.max(0.05, slot.fadeSec))
        wy = landY + 0.24 * fu
        opacity = (1 - fu) * (1 - fu) * 0.94
      }
    }

    slot.mainPair.group.position.set(slot.wx, wy, slot.wz)
    slot.mainPair.group.scale.set(radialScale, heightScale, radialScale)
    slot.mainPair.group.rotation.set(tiltX, yaw, 0, 'YXZ')
    syncVoDangSeal3dPair(slot.mainPair, alive, this.timeAccumSec, opacity, slot.isClimax, impactPulse)

    const gMaxDys = [0.84, 1.72, 2.64]
    const gScs = [0.96, 0.90, 0.84]
    const gOps = [0.82, 0.54, 0.28]
    const travelledM = Math.max(0, startY + 0.22 - wy)
    for (let i = 0; i < slot.ghostPairs.length; i += 1) {
      const gp = slot.ghostPairs[i]!
      const gOp = travelledM > 0.08 ? ghostBaseOp * gOps[i]! : 0
      const gWy = wy + Math.min(gMaxDys[i]!, travelledM * ((i + 1) / 3.4))
      const vis = alive && gOp > 0.015
      if (vis) {
        const sc = radialScale * gScs[i]!
        gp.group.position.set(slot.wx, gWy, slot.wz)
        gp.group.scale.set(sc, heightScale * gScs[i]! * 1.08, sc)
        gp.group.rotation.set(tiltX, yaw, 0, 'YXZ')
      }
      syncVoDangSeal3dPair(gp, vis, this.timeAccumSec, gOp, slot.isClimax, 0)
    }
  }

  public syncCameraYaw(camYawRad: number): void {
    this.lastCamYawRad = camYawRad
    this.groundCharPool.syncCameraYaw(camYawRad)
  }

  private stepSingleSeal(s: FallingSeal3dSlot, dt: number): void {
    s.elapsedSec += dt
    if (s.elapsedSec >= s.condenseSec + s.plungeSec + s.pinHoldSec + s.fadeSec) {
      this.triggerTouchdown(s)
      s.active = false
      if (s.mainPair) syncVoDangSeal3dPair(s.mainPair, false, 0, 0, false, 0)
      for (const gp of s.ghostPairs) syncVoDangSeal3dPair(gp, false, 0, 0, false, 0)
      return
    }
    this.syncSeal3dSlot(s)
  }

  public update(dtSec: number, camYawRad: number): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, dtSec))
    this.timeAccumSec += dt
    this.lastCamYawRad = camYawRad
    this.groundCharPool.update(dt, camYawRad)
    for (const s of this.sealSlots) if (s.active) this.stepSingleSeal(s, dt)
  }

  public getActiveCount(): number {
    return this.groundCharPool.getActiveCount() + this.getActiveSeal3dCount()
  }

  public getActiveSeal3dCount(): number {
    let n = 0
    for (const s of this.sealSlots) if (s.active) n += 1
    return n
  }

  public getActiveSmallCharDropCount(): number {
    return this.groundCharPool.getActiveCount()
  }

  public getActiveSealedRedCharCount(): number {
    return this.groundCharPool.getActiveSealedRedCount()
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.groundCharPool.dispose()
    for (const s of this.sealSlots) {
      s.mainPair?.backMat.dispose()
      s.mainPair?.frontMat.dispose()
      for (const gp of s.ghostPairs) {
        gp.backMat.dispose()
        gp.frontMat.dispose()
      }
    }
    this.sharedSealGeo?.dispose()
    this.sharedSealGeo = null
    this.root.parent?.remove(this.root)
  }
}
