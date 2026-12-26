// Wave 2A HD-2D 16 FPS Pixel Art VFX + Rig2D Afterimage controller for ALL 4 [Space] Than Phap skills:
// 1) Kim Nhan Cong: pixelfx holy/feather-burst strictly at cast origin (zero old sheets/ghosts)
// 2) Nhat Vi Do Giang: low 0.25s water-skim + pixelfx water-step ripples & splashes along trail + landing
// 3) The Van Tung: 2-stage aerial cloud-step hovering sumi-e pad underfoot at stage altitude
// 4) Lang Ba Vi Bo: persistent terrain-conformed Cuu Cung Do toggle formation + micro-sidestep afterimage
// 100% strictly lazy-loaded on first cast/activation (zero boot preloads), HDR <= 0.96.

import * as THREE from 'three'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import { logicalAngleToWorldDir } from '@/core/world-combat/spatial/worldCombatMeters'
import type { Ws3dAfterimageActorHandle } from './ws3dRig2dAfterimages'
import type { HeroAfterimageSpawnerFn } from './ws3dSaberAfterimages'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { Ws3dVfxLangBaCuuCungController } from './ws3dVfxLangBaCuuCung'
import { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import { SHAOLIN_VAN_PHAT_LAND_DELAY_SEC, type ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'

const NOOP_RAYCAST = (): void => undefined

const THAN_PHAP_PRESETS: ReadonlySet<string> = new Set([
  'gh_kim_nhan_glide',
  'tp_kim_nhan_feather_burst',
  'tl_van_phat_swastika',
  'tp_nhat_vi_water_step',
  'vd_luu_van_glide',
  'tp_the_van_cloud_step',
  'gh_lang_ba_mirage',
  'lang_ba_cuu_cung_stance',
  'lang_ba_micro_sidestep',
])

const LAZY_PREFETCH_BY_PRESET: Readonly<Record<string, readonly string[]>> = {
  gh_kim_nhan_glide: ['combat/tp-kim-nhan-feather-burst'],
  tp_kim_nhan_feather_burst: ['combat/tp-kim-nhan-feather-burst'],
  tl_van_phat_swastika: ['combat/tp-nhat-vi-water-ripple', 'combat/tp-nhat-vi-water-splash'],
  tp_nhat_vi_water_step: ['combat/tp-nhat-vi-water-ripple', 'combat/tp-nhat-vi-water-splash'],
  vd_luu_van_glide: ['combat/tp-the-van-cloud-pad'],
  tp_the_van_cloud_step: ['combat/tp-the-van-cloud-pad'],
  gh_lang_ba_mirage: [],
  lang_ba_cuu_cung_stance: [],
  lang_ba_micro_sidestep: ['combat/tp-nhat-vi-water-ripple'],
}

export type LangBaMicroSidestepListener = (
  dodgeDirX: number,
  dodgeDirZ: number,
  offsetM: number,
  durationSec: number,
) => void

export interface LangBaStanceVisualSyncInput {
  readonly dtSec: number
  readonly active: boolean
  readonly palaceRadiusM: number
  readonly heroWx: number
  readonly heroY?: number
  readonly heroWz: number
  readonly groundHeightFn: (wx: number, wz: number) => number
  readonly fusionActive?: boolean
  readonly syncYawRad?: number
  readonly heroIsMoving?: boolean
  readonly heroFacingYawRad?: number
  readonly heroClipName?: string | null
}

interface ActiveAfterimageEntry {
  readonly handle: Ws3dAfterimageActorHandle
  delayRemainingSec: number
  readonly poseOffsetSec: number
  ageSec: number
  readonly maxAgeSec: number
  readonly baseOpacity: number
}

interface PendingNhatViLanding {
  remainingSec: number
  wx: number
  wy: number
  wz: number
  yawRad: number
  nightFactor: number
  groundHeightFn: (wx: number, wz: number) => number
  onImpulse: (hitstopMs: number, shakePx: number) => void
}

function resolveDashMotion(
  evt: SkillVfxEvent,
  ctx: ShaolinVfxDispatchContext,
  isBackleap = false,
): {
  readonly dirX: number
  readonly dirZ: number
  readonly travelYawRad: number
  readonly heroFacingYawRad: number
} {
  const aim = logicalAngleToWorldDir(evt.rotationRad)
  const heroFacingYawRad = Math.atan2(aim.dirWx, aim.dirWz)
  const dx = ctx.endWx - ctx.heroWx
  const dz = ctx.endWz - ctx.heroWz
  const len = Math.hypot(dx, dz)
  if (len > 0.1) {
    return { dirX: dx / len, dirZ: dz / len, travelYawRad: Math.atan2(dx, dz), heroFacingYawRad }
  }
  const dirX = isBackleap ? -aim.dirWx : aim.dirWx
  const dirZ = isBackleap ? -aim.dirWz : aim.dirWz
  return { dirX, dirZ, travelYawRad: Math.atan2(dirX, dirZ), heroFacingYawRad }
}

export class Ws3dVfxThanPhapController {
  public readonly root = new THREE.Group()
  private readonly pools: Ws3dVfxPools
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private readonly cuuCungFormation: Ws3dVfxLangBaCuuCungController
  private readonly activeAfterimages: ActiveAfterimageEntry[] = []
  private readonly pendingNhatViLandings: PendingNhatViLanding[] = []
  private heroAfterimageSpawner: HeroAfterimageSpawnerFn | null = null
  private langBaSidestepListener: LangBaMicroSidestepListener | null = null
  private lastCamYawRad = 0
  private lastHeroFootY = 0
  private hasHeroFootY = false
  private hasLastStancePos = false
  private lastStanceWx = 0
  private lastStanceWz = 0
  private lastStanceFootY = 0
  private stanceTrailCooldownSec = 0
  private stanceTrailAccumDistM = 0
  private stanceStepIndex = 0
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_ThanPhapPixelVfx'
    this.root.raycast = NOOP_RAYCAST
    this.pools = pools
    // Zero eager preloadIds: all Than Phap sheets lazy-load strictly on first cast or stance activation.
    this.flipbookPool = new Ws3dVfxPixelFlipbookPool(assetBank.getAssetCache(), 28, 'WS3D_ThanPhapFlipbooks')
    this.cuuCungFormation = new Ws3dVfxLangBaCuuCungController(this.flipbookPool, assetBank.getFallbackTexture(), assetBank.getAssetCache())
    this.root.add(this.flipbookPool.root, this.cuuCungFormation.root)
  }

  public setHeroAfterimageSpawner(fn: HeroAfterimageSpawnerFn | null): void {
    this.heroAfterimageSpawner = fn
  }

  public setLangBaMicroSidestepListener(fn: LangBaMicroSidestepListener | null): void {
    this.langBaSidestepListener = fn
  }

  public getFlipbookPool(): Ws3dVfxPixelFlipbookPool {
    return this.flipbookPool
  }

  public getCuuCungController(): Ws3dVfxLangBaCuuCungController {
    return this.cuuCungFormation
  }

  public getActiveAfterimageCount(): number {
    return this.activeAfterimages.length
  }

  public getPendingNhatViLandingCount(): number {
    return this.pendingNhatViLandings.length
  }

  public syncLangBaStance(input: LangBaStanceVisualSyncInput): void {
    if (this.disposed) return
    if (typeof input.heroY === 'number' && Number.isFinite(input.heroY)) {
      this.lastHeroFootY = input.heroY
      this.hasHeroFootY = true
    }
    // Underfoot Lang Ba aura is permanently disabled; active stance emits character afterimages while moving.
    this.cuuCungFormation.update({ ...input, active: false })
    if (!input.active) {
      this.hasLastStancePos = false
      this.stanceTrailCooldownSec = 0
      this.stanceTrailAccumDistM = 0
      return
    }
    this.stepLangBaMovementAfterimages(input)
  }

  private stepLangBaMovementAfterimages(input: LangBaStanceVisualSyncInput): void {
    const dt = Math.max(0, Math.min(0.1, input.dtSec))
    this.stanceTrailCooldownSec = Math.max(0, this.stanceTrailCooldownSec - dt)
    const footY = typeof input.heroY === 'number' && Number.isFinite(input.heroY)
      ? input.heroY
      : input.groundHeightFn(input.heroWx, input.heroWz)
    if (!this.hasLastStancePos) {
      this.lastStanceWx = input.heroWx
      this.lastStanceWz = input.heroWz
      this.lastStanceFootY = footY
      this.hasLastStancePos = true
      return
    }
    const dx = input.heroWx - this.lastStanceWx
    const dz = input.heroWz - this.lastStanceWz
    const stepDistM = Math.hypot(dx, dz)
    if (stepDistM > 3.8) {
      this.lastStanceWx = input.heroWx
      this.lastStanceWz = input.heroWz
      this.lastStanceFootY = footY
      this.stanceTrailAccumDistM = 0
      return
    }
    const isMoving = stepDistM > 0.012 || (Boolean(input.heroIsMoving) && stepDistM > 0.001)
    if (!isMoving) {
      this.stanceTrailAccumDistM = 0
      this.lastStanceFootY = footY
      return
    }
    const prevWx = this.lastStanceWx
    const prevWz = this.lastStanceWz
    const prevFootY = this.lastStanceFootY
    this.lastStanceWx = input.heroWx
    this.lastStanceWz = input.heroWz
    this.lastStanceFootY = footY
    this.stanceTrailAccumDistM += stepDistM
    const readyByDist = this.stanceTrailAccumDistM >= 0.22 || (Boolean(input.heroIsMoving) && this.stanceTrailAccumDistM >= 0.04)
    if (this.stanceTrailCooldownSec > 1e-6 || !readyByDist || this.activeAfterimages.length >= 10) return
    const rawClip = input.heroClipName?.trim() ?? ''
    const clipName = rawClip && rawClip !== 'idle' && rawClip !== 'rest' ? rawClip : 'run'
    const yawRad = typeof input.heroFacingYawRad === 'number' && Number.isFinite(input.heroFacingYawRad)
      ? input.heroFacingYawRad
      : (stepDistM > 0.004 ? Math.atan2(dx, dz) : 0)
    const parity = this.stanceStepIndex % 2 === 0
    const fused = Boolean(input.fusionActive)
    const tintHex = fused ? (parity ? 0x9ad8f8 : 0xd4eeff) : (parity ? 0xdcecf8 : 0xb8d8f0)
    this.stanceStepIndex = (this.stanceStepIndex + 1) % 6
    this.spawnSingleAfterimage({
      clipName,
      tintHex,
      wx: prevWx,
      wy: prevFootY,
      wz: prevWz,
      yawRad,
      delaySec: 0,
      poseOffsetSec: 0.04 + this.stanceStepIndex * 0.055,
      baseOpacity: fused ? 0.60 : 0.54,
      maxAgeSec: fused ? 0.38 : 0.34,
    })
    this.stanceTrailCooldownSec = 0.08
    this.stanceTrailAccumDistM = 0
  }

  public prefetchForEvent(evt: SkillVfxEvent): void {
    if (this.disposed) return
    const presetId = evt.vfx3d?.presetId ?? evt.burstKind
    const ids = LAZY_PREFETCH_BY_PRESET[presetId]
    if (!ids) return
    for (const fxId of ids) this.flipbookPool.ensureLoaded(fxId)
  }

  public handleEvent(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): boolean {
    if (this.disposed) return false
    const presetId = evt.vfx3d?.presetId ?? evt.burstKind
    if (!THAN_PHAP_PRESETS.has(presetId)) return false
    this.prefetchForEvent(evt)
    if (presetId === 'gh_kim_nhan_glide' || presetId === 'tp_kim_nhan_feather_burst') {
      this.spawnKimNhanCong(ctx)
    } else if (presetId === 'tl_van_phat_swastika' || presetId === 'tp_nhat_vi_water_step') {
      this.spawnNhatViDoGiang(evt, ctx)
    } else if (presetId === 'vd_luu_van_glide' || presetId === 'tp_the_van_cloud_step') {
      this.spawnTheVanTung(evt, ctx)
    } else if (presetId === 'lang_ba_micro_sidestep') {
      this.spawnLangBaMicroSidestep(evt, ctx)
    } else {
      this.spawnLangBaStanceActivation(ctx)
    }
    return true
  }

  private spawnGroundStep(opts: {
    readonly fxId: string
    readonly wx: number
    readonly wz: number
    readonly footY?: number
    readonly diamM: number
    readonly delaySec: number
    readonly ttlSec: number
    readonly yawRad: number
    readonly opacity?: number
    readonly hdr?: number
    readonly monochrome?: boolean
    readonly groundLiftM?: number
    readonly groundHeightFn: (wx: number, wz: number) => number
  }): void {
    const lift = opts.groundLiftM ?? 0.075
    const groundY = opts.groundHeightFn(opts.wx, opts.wz)
    const airborneFoot = opts.footY !== undefined && Number.isFinite(opts.footY) && opts.footY - groundY > 0.04
    const baseY = airborneFoot ? opts.footY! : groundY
    this.flipbookPool.spawn({
      fxId: opts.fxId,
      wx: opts.wx,
      wy: baseY + lift,
      wz: opts.wz,
      widthM: opts.diamM,
      heightM: opts.diamM,
      delaySec: opts.delaySec,
      ttlSec: opts.ttlSec,
      groundYawRad: opts.yawRad,
      ...(airborneFoot ? {} : { groundHeightFn: opts.groundHeightFn }),
      groundLiftM: lift,
      orientation: 'ground_flat',
      opacity: opts.opacity ?? 0.96,
      hdr: opts.hdr ?? 0.94,
      monochrome: opts.monochrome,
      renderOrder: 17,
    })
  }

  private spawnSingleAfterimage(opts: {
    readonly clipName: string
    readonly tintHex: number
    readonly wx: number
    readonly wy: number
    readonly wz: number
    readonly yawRad: number
    readonly delaySec: number
    readonly poseOffsetSec: number
    readonly baseOpacity: number
    readonly maxAgeSec: number
  }): void {
    const ghost = this.heroAfterimageSpawner?.(opts.clipName, opts.tintHex) ?? null
    if (!ghost) return
    ghost.root.position.set(opts.wx, opts.wy, opts.wz)
    ghost.root.rotation.y = opts.yawRad
    ghost.root.visible = opts.delaySec <= 0
    this.root.add(ghost.root)
    if (opts.delaySec <= 0) ghost.update(opts.poseOffsetSec, opts.baseOpacity, this.lastCamYawRad)
    this.activeAfterimages.push({
      handle: ghost,
      delayRemainingSec: opts.delaySec,
      poseOffsetSec: opts.poseOffsetSec,
      ageSec: 0,
      maxAgeSec: opts.maxAgeSec,
      baseOpacity: opts.baseOpacity,
    })
  }

  // Kim Nhan Cong: crisp pixelfx feather-burst strictly at cast origin.
  private spawnKimNhanCong(ctx: ShaolinVfxDispatchContext): void {
    this.flipbookPool.spawn({
      fxId: 'combat/tp-kim-nhan-feather-burst',
      wx: ctx.heroWx,
      wy: ctx.heroY + 0.72,
      wz: ctx.heroWz,
      widthM: 2.95,
      heightM: 2.95,
      delaySec: 0,
      ttlSec: 0.75,
      orientation: 'billboard',
      opacity: 0.98,
      hdr: 0.94,
      renderOrder: 22,
    })
    this.pools.spawnImpactLight(ctx.heroWx, ctx.heroY + 0.72, ctx.heroWz, 0xe8efe4, 2.2, 0.56, ctx.nightFactor)
  }

  // Nhat Vi Do Giang: low 0.25s water-skim + crisp pixelfx water-step ripples and splashes.
  private spawnNhatViDoGiang(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const { travelYawRad, heroFacingYawRad } = resolveDashMotion(evt, ctx)
    const fracs = [0.06, 0.38, 0.70] as const
    const delays = [0, 0.065, 0.13] as const
    const tints = [0xa8f2f0, 0x5cccd4, 0x2c94a8] as const
    for (let i = 0; i < fracs.length; i += 1) {
      const f = fracs[i]!
      const wx = ctx.heroWx + (ctx.endWx - ctx.heroWx) * f
      const wz = ctx.heroWz + (ctx.endWz - ctx.heroWz) * f
      const wy = ctx.groundHeightFn(wx, wz)
      this.spawnSingleAfterimage({
        clipName: 'agile_dash',
        tintHex: tints[i]!,
        wx,
        wy,
        wz,
        yawRad: heroFacingYawRad,
        delaySec: delays[i]!,
        poseOffsetSec: 0.08 + i * 0.05,
        baseOpacity: 0.76 - i * 0.14,
        maxAgeSec: 0.36 + i * 0.04,
      })
      this.spawnGroundStep({
        fxId: 'combat/tp-nhat-vi-water-ripple',
        wx,
        wz,
        diamM: 2.15 + i * 0.18,
        delaySec: delays[i]!,
        ttlSec: 0.48,
        yawRad: travelYawRad + i * 0.45,
        hdr: 0.94,
        groundHeightFn: ctx.groundHeightFn,
      })
      this.flipbookPool.spawn({
        fxId: 'combat/tp-nhat-vi-water-splash',
        wx,
        wy: wy + 0.36,
        wz,
        widthM: 1.48,
        heightM: 1.18,
        delaySec: delays[i]!,
        ttlSec: 0.42,
        orientation: 'billboard',
        opacity: 0.96,
        hdr: 0.94,
        renderOrder: 21,
      })
    }

    const remainingSec = Math.max(0, SHAOLIN_VAN_PHAT_LAND_DELAY_SEC - Math.max(0, evt.delayMs) * 0.001)
    this.pendingNhatViLandings.push({
      remainingSec,
      wx: ctx.endWx,
      wy: ctx.endY,
      wz: ctx.endWz,
      yawRad: travelYawRad,
      nightFactor: ctx.nightFactor,
      groundHeightFn: ctx.groundHeightFn,
      onImpulse: ctx.onImpulse,
    })
  }

  // The Van Tung: 2-stage aerial cloud-step hovering sumi-e pad underfoot at stage altitude.
  private spawnTheVanTung(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const { travelYawRad, heroFacingYawRad } = resolveDashMotion(evt, ctx)
    const padAltM = typeof evt.amount === 'number' && Number.isFinite(evt.amount) ? Math.max(0.08, evt.amount) : 0.32
    const isSoftLanding = padAltM <= 0.12
    const padWy = ctx.heroY + padAltM

    // Hovering midair sumi-e cloud-step pad right under the hero's boots (or soft ground cloud landing).
    this.flipbookPool.spawn({
      fxId: 'combat/tp-the-van-cloud-pad',
      wx: ctx.heroWx,
      wy: padWy,
      wz: ctx.heroWz,
      widthM: isSoftLanding ? 2.05 : padAltM > 0.5 ? 2.55 : 2.35,
      heightM: isSoftLanding ? 2.05 : padAltM > 0.5 ? 2.55 : 2.35,
      delaySec: 0,
      ttlSec: isSoftLanding ? 0.42 : 0.54,
      groundYawRad: travelYawRad,
      orientation: 'ground_flat',
      opacity: isSoftLanding ? 0.86 : 0.98,
      hdr: isSoftLanding ? 0.88 : 0.94,
      renderOrder: 20,
    })

    // Subtle ink-azure midair afterimage left at kick-off point (omitted on ground landing puff).
    if (!isSoftLanding) {
      this.spawnSingleAfterimage({
        clipName: 'khinh_cong_leap',
        tintHex: padAltM > 0.5 ? 0xb4e4ff : 0x8cc8ec,
        wx: ctx.heroWx,
        wy: padWy,
        wz: ctx.heroWz,
        yawRad: heroFacingYawRad,
        delaySec: 0,
        poseOffsetSec: 0.14,
        baseOpacity: 0.72,
        maxAgeSec: 0.42,
      })
    }

    this.pools.spawnImpactLight(ctx.heroWx, padWy, ctx.heroWz, 0xb8e4ff, 2.4, 0.68, ctx.nightFactor)
    ctx.onImpulse(0, 1.0)
  }

  private spawnLangBaStanceActivation(_ctx: ShaolinVfxDispatchContext): void {
    // Aura removed: toggling Lang Ba ON emits zero underfoot aura ring; movement spawns trailing character afterimages.
  }

  // Lang Ba Vi Bo Ne Nhe Sat Mep auto-micro-sidestep: monochrome silver-white Rig2D anchor afterimage + foot-locked ripple.
  private spawnLangBaMicroSidestep(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const footY = this.hasHeroFootY ? this.lastHeroFootY : ctx.heroY
    let dirX = ctx.endWx - ctx.heroWx
    let dirZ = ctx.endWz - ctx.heroWz
    const len = Math.hypot(dirX, dirZ)
    if (len > 0.05) {
      dirX /= len
      dirZ /= len
    } else {
      dirX = Math.cos(evt.rotationRad)
      dirZ = Math.sin(evt.rotationRad)
    }
    const offsetM = typeof evt.amount === 'number' && Number.isFinite(evt.amount) ? Math.max(0.35, Math.min(3.0, evt.amount)) : 0.78
    const durSec = Math.max(0.18, Math.min(0.48, (evt.ttlMs || 280) * 0.001))
    const sidestepYaw = Math.atan2(dirX, dirZ)

    this.spawnSingleAfterimage({
      clipName: 'skill_vd_luu_van_dash',
      tintHex: 0xe6eef6,
      wx: ctx.heroWx,
      wy: footY,
      wz: ctx.heroWz,
      yawRad: sidestepYaw,
      delaySec: 0,
      poseOffsetSec: 0.12,
      baseOpacity: 0.86,
      maxAgeSec: 0.42,
    })

    this.spawnGroundStep({
      fxId: 'combat/tp-nhat-vi-water-ripple',
      wx: ctx.heroWx,
      wz: ctx.heroWz,
      footY,
      diamM: 1.85,
      delaySec: 0,
      ttlSec: 0.44,
      yawRad: sidestepYaw,
      opacity: 0.92,
      hdr: 0.92,
      monochrome: true,
      groundHeightFn: ctx.groundHeightFn,
    })

    this.langBaSidestepListener?.(dirX, dirZ, offsetM, durSec)
    this.pools.spawnImpactLight(ctx.heroWx, footY, ctx.heroWz, 0xeef4f8, 2.0, 0.54, ctx.nightFactor)
  }

  private stepPendingNhatViLandings(dt: number): void {
    for (let i = this.pendingNhatViLandings.length - 1; i >= 0; i -= 1) {
      const item = this.pendingNhatViLandings[i]!
      item.remainingSec -= dt
      if (item.remainingSec > 1e-6) continue
      this.pendingNhatViLandings.splice(i, 1)
      this.spawnGroundStep({
        fxId: 'combat/tp-nhat-vi-water-ripple',
        wx: item.wx,
        wz: item.wz,
        diamM: 3.15,
        delaySec: 0,
        ttlSec: 0.52,
        yawRad: item.yawRad,
        opacity: 0.98,
        hdr: 0.94,
        groundLiftM: 0.08,
        groundHeightFn: item.groundHeightFn,
      })
      this.flipbookPool.spawn({
        fxId: 'combat/tp-nhat-vi-water-splash',
        wx: item.wx,
        wy: item.wy + 0.48,
        wz: item.wz,
        widthM: 2.15,
        heightM: 1.66,
        delaySec: 0,
        ttlSec: 0.46,
        orientation: 'billboard',
        opacity: 0.98,
        hdr: 0.95,
        renderOrder: 22,
      })
      this.pools.spawnImpactLight(item.wx, item.wy, item.wz, 0x7ce4e4, 2.8, 0.72, item.nightFactor)
      item.onImpulse(18, 2.2)
    }
  }

  private stepActiveAfterimages(dt: number, camYawRad: number): void {
    for (let i = this.activeAfterimages.length - 1; i >= 0; i -= 1) {
      const entry = this.activeAfterimages[i]!
      if (entry.delayRemainingSec > 0) {
        entry.delayRemainingSec = Math.max(0, entry.delayRemainingSec - dt)
        if (entry.delayRemainingSec <= 0) {
          entry.handle.root.visible = true
          entry.handle.update(entry.poseOffsetSec, entry.baseOpacity, camYawRad)
        }
        continue
      }
      entry.ageSec += dt
      if (entry.ageSec >= entry.maxAgeSec) {
        entry.handle.dispose()
        this.activeAfterimages.splice(i, 1)
        continue
      }
      entry.handle.update(dt, entry.baseOpacity * (1 - entry.ageSec / entry.maxAgeSec), camYawRad)
    }
  }

  public syncCameraYaw(camYawRad: number): void {
    if (this.disposed) return
    this.lastCamYawRad = camYawRad
    this.flipbookPool.syncCameraYaw(camYawRad)
  }

  public update(dtSec: number, camYawRad: number, heroWx?: number, heroY?: number, heroWz?: number): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, dtSec))
    this.lastCamYawRad = camYawRad
    if (typeof heroY === 'number' && Number.isFinite(heroY)) {
      this.lastHeroFootY = heroY
      this.hasHeroFootY = true
    }
    this.stepPendingNhatViLandings(dt)
    this.flipbookPool.update(dt, camYawRad, heroWx, heroY, heroWz)
    this.stepActiveAfterimages(dt, camYawRad)
  }

  public getActiveCount(): number {
    return (
      this.flipbookPool.getActiveCount() +
      this.activeAfterimages.length +
      this.pendingNhatViLandings.length +
      (this.cuuCungFormation.isActive() ? 1 : 0)
    )
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.pendingNhatViLandings.length = 0
    this.cuuCungFormation.dispose()
    this.flipbookPool.dispose()
    for (const a of this.activeAfterimages) a.handle.dispose()
    this.activeAfterimages.length = 0
    this.heroAfterimageSpawner = null
    this.langBaSidestepListener = null
    this.root.parent?.remove(this.root)
  }
}
