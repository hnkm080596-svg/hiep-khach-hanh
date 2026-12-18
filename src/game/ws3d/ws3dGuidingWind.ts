// Kim Tuyen Dan Lo wayfinding controller:
// Single-mesh ethereal camera-facing golden filament spanning hero-to-destination along a
// centripetal Catmull-Rom A* spline, with periodic and [F]-triggered travelling electric-gold flashes.

import * as THREE from 'three'
import type { WorldPoint } from '@/core/foundation/spatial25d'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import { resolveBiomeWindPalette } from './ws3dAmbientWindWeather'
import { computeGuidingWindWaypoints, GuidingWindSplineLut, prunePassedWaypoints } from './ws3dGuidingWindNav'
import {
  buildGoldenThreadGeometry,
  createGoldenThreadMaterial,
  createWindNoiseDataTexture,
  GOLDEN_THREAD_SEGMENTS,
  smoothStepRange,
} from './ws3dGuidingWindVisuals'
import type { Ws3dHeightfield } from './ws3dHeightfield'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'

export { computeGuidingWindWaypoints, prunePassedWaypoints, resolveBiomeWindPalette }

export interface GuidingWindNavContext {
  readonly zoneDef: WorldZoneDef | null
  readonly heightfield: Ws3dHeightfield | null
  readonly coordMapper: Ws3dCoordMapper
  readonly groundHeightFn: (wx: number, wz: number) => number
}

export interface GuidingWindStatsSnapshot {
  readonly active: boolean
  readonly pulsing: boolean
  readonly waypointCount: number
  readonly biomeZoneId: string | null
}

const NOOP_RAYCAST = (): void => undefined
const THREAD_MAX_LENGTH_M = 180
const REPATH_DRIFT_PX = 115
const REPATH_COOLDOWN_SEC = 0.35
const CAM_ELEV_RAD = (20.6 * Math.PI) / 180
const COS_CAM_ELEV = Math.cos(CAM_ELEV_RAD)
const SIN_CAM_ELEV = Math.sin(CAM_ELEV_RAD)
const NOMINAL_CAM_DIST_M = 32.6
const NOMINAL_CAM_FOCUS_Y = 1.15
const SPARK_SPEED_MPS = 26
const SPARK_INTERVAL_SEC = 5.2
const SPARK_TAIL_MARGIN_M = 2.5
const SPARK_MIN_LULL_SEC = 1.5
const SPARK_IDLE_DIST_M = -10

export class Ws3dGuidingWindController {
  public readonly root = new THREE.Group()
  private readonly noiseTex = createWindNoiseDataTexture()
  private readonly threadGeo = buildGoldenThreadGeometry(GOLDEN_THREAD_SEGMENTS)
  private readonly threadMat: THREE.ShaderMaterial
  private readonly threadMesh: THREE.Mesh
  private readonly lut = new GuidingWindSplineLut()
  private readonly tmpPos = new THREE.Vector3()
  private readonly tmpTan = new THREE.Vector3()
  private readonly tmpToCam = new THREE.Vector3()
  private readonly tmpSide = new THREE.Vector3()
  private navCtx: GuidingWindNavContext = {
    zoneDef: null,
    heightfield: null,
    coordMapper: DEFAULT_WS3D_COORD_MAPPER,
    groundHeightFn: () => 0,
  }
  private targetCore: WorldPoint | null = null
  private cachedWaypoints: readonly WorldPoint[] = []
  private lastRepathOrigin: WorldPoint | null = null
  private repathCooldownSec = 0
  private clockSec = 0
  private pulseRemainingSec = 0
  private sparkDistM = SPARK_IDLE_DIST_M
  private sparkCooldownSec = SPARK_INTERVAL_SEC
  private disposed = false

  constructor() {
    this.root.name = 'WS3D_GuidingWind'
    this.root.raycast = NOOP_RAYCAST

    this.threadMat = createGoldenThreadMaterial(this.noiseTex)
    this.threadMesh = new THREE.Mesh(this.threadGeo, this.threadMat)
    this.threadMesh.name = 'WS3D_KimTuyenThread'
    this.threadMesh.visible = false
    this.threadMesh.frustumCulled = false
    this.threadMesh.renderOrder = 22
    this.threadMesh.raycast = NOOP_RAYCAST
    this.root.add(this.threadMesh)
  }

  public setNavigationContext(ctx: GuidingWindNavContext): void {
    this.navCtx = ctx
    this.lastRepathOrigin = null
    this.cachedWaypoints = []
  }

  public setTarget(point: WorldPoint | null): void {
    this.targetCore = point ? { x: point.x, y: point.y } : null
    this.lastRepathOrigin = null
    this.cachedWaypoints = []
    if (!point) {
      this.pulseRemainingSec = 0
      this.sparkDistM = SPARK_IDLE_DIST_M
      this.sparkCooldownSec = SPARK_INTERVAL_SEC
      this.hideAll()
    } else {
      this.pulseRemainingSec = 4.5
      this.sparkDistM = 0
      this.sparkCooldownSec = SPARK_INTERVAL_SEC
    }
  }

  public triggerPulse(durationSec = 4.5): boolean {
    if (this.disposed || !this.targetCore) return false
    this.pulseRemainingSec = Math.max(this.pulseRemainingSec, durationSec)
    this.sparkDistM = 0
    this.sparkCooldownSec = SPARK_INTERVAL_SEC
    return true
  }

  public getWaypoints(): readonly WorldPoint[] {
    return this.cachedWaypoints
  }

  public getStats(): GuidingWindStatsSnapshot {
    return {
      active: Boolean(this.targetCore),
      pulsing: this.pulseRemainingSec > 0,
      waypointCount: this.cachedWaypoints.length,
      biomeZoneId: this.navCtx.zoneDef?.id ?? null,
    }
  }

  private hideAll(): void {
    this.threadMesh.visible = false
  }

  private refreshWaypointsIfNeeded(heroX: number, heroY: number): void {
    if (!this.targetCore) return
    if (this.cachedWaypoints.length >= 2) {
      this.cachedWaypoints = prunePassedWaypoints(this.cachedWaypoints, heroX, heroY)
    }
    const drifted =
      !this.lastRepathOrigin ||
      Math.hypot(heroX - this.lastRepathOrigin.x, heroY - this.lastRepathOrigin.y) >= REPATH_DRIFT_PX
    if (this.cachedWaypoints.length >= 2 && (!drifted || this.repathCooldownSec > 0)) return
    const fresh = computeGuidingWindWaypoints({
      startCore: { x: heroX, y: heroY },
      goalCore: this.targetCore,
      zoneDef: this.navCtx.zoneDef,
      heightfield: this.navCtx.heightfield,
      coordMapper: this.navCtx.coordMapper,
    })
    this.cachedWaypoints = prunePassedWaypoints(fresh, heroX, heroY)
    this.lastRepathOrigin = { x: heroX, y: heroY }
    this.repathCooldownSec = REPATH_COOLDOWN_SEC
  }

  private stepElectricSpark(dtSec: number, threadLenM: number): void {
    this.sparkCooldownSec = Math.max(0, this.sparkCooldownSec - dtSec)
    if (this.sparkDistM >= 0) {
      this.sparkDistM += dtSec * SPARK_SPEED_MPS
      if (this.sparkDistM > threadLenM + SPARK_TAIL_MARGIN_M) {
        this.sparkDistM = SPARK_IDLE_DIST_M
        this.sparkCooldownSec = Math.max(this.sparkCooldownSec, SPARK_MIN_LULL_SEC)
      }
      return
    }
    if (this.sparkCooldownSec <= 0) {
      this.sparkDistM = 0
      this.sparkCooldownSec = SPARK_INTERVAL_SEC
    }
  }

  private updateGoldenThread(
    threadLenM: number,
    heroWx: number,
    heroWz: number,
    arrivalFade: number,
    camYawRad: number,
    nightFactor: number,
  ): void {
    const posAttr = this.threadGeo.getAttribute('position') as THREE.BufferAttribute
    const distAttr = this.threadGeo.getAttribute('aDistM') as THREE.BufferAttribute
    const lifeAttr = this.threadGeo.getAttribute('aLife') as THREE.BufferAttribute

    const toCamX = Math.sin(camYawRad) * COS_CAM_ELEV
    const toCamY = SIN_CAM_ELEV
    const toCamZ = Math.cos(camYawRad) * COS_CAM_ELEV
    const heroGroundY = this.navCtx.groundHeightFn(heroWx, heroWz)
    const camX = heroWx + toCamX * NOMINAL_CAM_DIST_M
    const camY = heroGroundY + NOMINAL_CAM_FOCUS_Y + toCamY * NOMINAL_CAM_DIST_M
    const camZ = heroWz + toCamZ * NOMINAL_CAM_DIST_M
    this.tmpToCam.set(toCamX, toCamY, toCamZ)

    for (let i = 0; i <= GOLDEN_THREAD_SEGMENTS; i += 1) {
      const distM = (i / GOLDEN_THREAD_SEGMENTS) * threadLenM
      this.lut.sampleAtDistance(distM, this.tmpPos, this.tmpTan)

      const cx = this.tmpPos.x
      const cz = this.tmpPos.z
      const groundY = this.navCtx.groundHeightFn(cx, cz)
      const camDist = Math.hypot(camX - cx, camY - (groundY + 0.14), camZ - cz)
      const hw = Math.max(0.042, Math.min(0.11, camDist * 0.00135))

      const endPin = smoothStepRange(0, 1.2, distM) * smoothStepRange(0, 1.2, Math.max(0, threadLenM - distM))
      const undulate = Math.sin(distM * 1.4 - this.clockSec * 2.2) * 0.015 * endPin
      const attachLift = 0.30 * Math.exp(-distM * 2.6)
      const cy = groundY + Math.max(Math.max(0.12, hw * 1.35), 0.14 + attachLift + undulate)

      this.tmpTan.y -= 0.78 * Math.exp(-distM * 2.6)
      if (this.tmpTan.lengthSq() > 1e-6) this.tmpTan.normalize()
      else this.tmpTan.set(0, 0, 1)

      this.tmpSide.crossVectors(this.tmpTan, this.tmpToCam)
      if (this.tmpSide.lengthSq() > 1e-6) {
        this.tmpSide.normalize()
      } else {
        const tLenXZ = Math.hypot(this.tmpTan.x, this.tmpTan.z)
        if (tLenXZ > 1e-4) this.tmpSide.set(-this.tmpTan.z / tLenXZ, 0, this.tmpTan.x / tLenXZ)
        else this.tmpSide.set(1, 0, 0)
      }

      const ox = this.tmpSide.x * hw
      const oy = this.tmpSide.y * hw
      const oz = this.tmpSide.z * hw
      const v0 = i * 2
      posAttr.setXYZ(v0, cx - ox, cy - oy, cz - oz)
      posAttr.setXYZ(v0 + 1, cx + ox, cy + oy, cz + oz)
      distAttr.setX(v0, distM)
      distAttr.setX(v0 + 1, distM)
      lifeAttr.setX(v0, arrivalFade)
      lifeAttr.setX(v0 + 1, arrivalFade)
    }

    posAttr.needsUpdate = true
    distAttr.needsUpdate = true
    lifeAttr.needsUpdate = true
    this.threadMat.uniforms.uTime!.value = this.clockSec
    this.threadMat.uniforms.uTotalLengthM!.value = threadLenM
    this.threadMat.uniforms.uSparkDistM!.value = this.sparkDistM
    this.threadMat.uniforms.uNightFactor!.value = nightFactor
    this.threadMesh.visible = true
  }

  public update(dtSec: number, heroCoreX: number, heroCoreY: number, camYawRad = 0, nightFactor = 0): void {
    if (this.disposed) return
    const safeDt = Math.max(0, Math.min(0.25, Number.isFinite(dtSec) ? dtSec : 0))
    if (this.pulseRemainingSec > 0) this.pulseRemainingSec = Math.max(0, this.pulseRemainingSec - safeDt)
    if (this.repathCooldownSec > 0) this.repathCooldownSec = Math.max(0, this.repathCooldownSec - safeDt)
    if (!this.targetCore) {
      this.hideAll()
      return
    }

    const goalWorld = this.navCtx.coordMapper.coreToWorldXZ(this.targetCore.x, this.targetCore.y)
    const heroWorld = this.navCtx.coordMapper.coreToWorldXZ(heroCoreX, heroCoreY)
    const directDist = Math.hypot(goalWorld.wx - heroWorld.wx, goalWorld.wz - heroWorld.wz)
    if (!Number.isFinite(directDist) || directDist < 0.75) {
      this.hideAll()
      return
    }

    this.refreshWaypointsIfNeeded(heroCoreX, heroCoreY)
    const arrivalFade = smoothStepRange(0.75, 3.6, directDist)
    this.clockSec += safeDt

    if (!this.lut.rebuild(this.cachedWaypoints, this.targetCore, heroCoreX, heroCoreY, this.navCtx.coordMapper, this.navCtx.groundHeightFn)) {
      this.hideAll()
      return
    }
    const threadLenM = Math.min(THREAD_MAX_LENGTH_M, this.lut.totalLength)
    this.stepElectricSpark(safeDt, threadLenM)
    this.updateGoldenThread(threadLenM, heroWorld.wx, heroWorld.wz, arrivalFade, camYawRad, nightFactor)
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.threadGeo.dispose()
    this.threadMat.dispose()
    this.noiseTex.dispose()
    this.root.parent?.remove(this.root)
  }
}
