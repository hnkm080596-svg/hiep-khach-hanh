// Lazy-instantiated bridge for the 7 legacy 3D VFX controllers so boot & modern pixel combat pay zero allocation/shader cost.

import type * as THREE from 'three'
import type { SkillVfxEvent, WorldProjectileVisualState } from '@/core/contracts/worldRuntime'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import { enforceSinglePassSubtree, setWs3dSubtreeActive } from './ws3dMaterialPolicy'
import type { HeroAfterimageSpawnerFn } from './ws3dSaberAfterimages'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import type { Ws3dVfxDecalManager } from './ws3dVfxDecals'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import type { ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'
import { Ws3dShaolinVfxController } from './ws3dVfxShaolinPresets'
import { Ws3dShaolinSaberVfxController } from './ws3dVfxShaolinSaber'
import { Ws3dShaolinStaffVfxController } from './ws3dVfxShaolinStaff'
import { Ws3dStarterFistVfxController } from './ws3dVfxStarterFist'
import { Ws3dVoDangChanVoVfxController } from './ws3dVfxVoDangChanVo'
import { Ws3dVoDangVfxController, type SwordTipWorldResolverFn } from './ws3dVfxVoDangPresets'
import { Ws3dVoDangQuyenVfxController } from './ws3dVfxVoDangQuyen'

type HandResolverFn = ((outLeft: THREE.Vector3, outRight: THREE.Vector3) => boolean) | null

export interface LegacyUpdateParams {
  readonly dt: number
  readonly heroWx: number
  readonly heroY: number
  readonly heroWz: number
  readonly yawAngle: number
  readonly alive: boolean
  readonly activeAnimClip: string | null | undefined
  readonly weaponAuraKind: string | null | undefined
  readonly groundAuraKind: string | null | undefined
  readonly transformBuffRemainingSec: number
  readonly facingYawRad: number
  readonly baguaLitMask: number
}

const LEGACY_EVENT_GRACE_SEC = 4.0

function isStaffLegacyPreset(presetId: string): boolean {
  return (
    presetId.startsWith('vd_auto_dinh_giang_')
    || presetId.startsWith('vd_hoanh_tao_')
    || presetId.startsWith('vd_lac_tinh_')
    || presetId.startsWith('vd_dat_ma_')
  )
}

function isQuyenLegacyPreset(presetId: string): boolean {
  return presetId.startsWith('vd_quyen_') || presetId === 'vd_bat_quai_yinyang_burst'
}

function isStaffSpinClip(clip: string | null | undefined): boolean {
  return clip === 'skill_vd_dat_ma_spin_stand_loop' || clip === 'skill_vd_dat_ma_spin_move_loop'
}

export class Ws3dVfxLegacyBridge {
  private starterFist: Ws3dStarterFistVfxController | null = null
  private shaolin: Ws3dShaolinVfxController | null = null
  private staff: Ws3dShaolinStaffVfxController | null = null
  private saber: Ws3dShaolinSaberVfxController | null = null
  private voDang: Ws3dVoDangVfxController | null = null
  private quyen: Ws3dVoDangQuyenVfxController | null = null
  private chanVo: Ws3dVoDangChanVoVfxController | null = null
  private handResolver: HandResolverFn = null
  private swordTipResolver: SwordTipWorldResolverFn | null = null
  private afterimageSpawner: HeroAfterimageSpawnerFn | null = null
  private modularSwordTemplate: THREE.Object3D | null = null
  private reflectionExcluder: ((obj: THREE.Object3D) => void) | null = null
  private readonly graceSec = { starter: 0, shaolin: 0, staff: 0, saber: 0, voDang: 0, quyen: 0, chanVo: 0 }
  private disposed = false

  constructor(
    private readonly parentRoot: THREE.Group,
    private readonly assetBank: Ws3dVfxAssetBank,
    private readonly decals: Ws3dVfxDecalManager,
    private readonly pools: Ws3dVfxPools,
  ) {}

  public setReflectionExcluder(fn: ((obj: THREE.Object3D) => void) | null): void {
    this.reflectionExcluder = fn
    if (fn) for (const c of this.parentRoot.children) if (c.userData.ws3dHideInReflection === true) fn(c)
  }

  private mountSubRoot(subRoot: THREE.Group): void {
    subRoot.userData.ws3dHideInReflection = true
    enforceSinglePassSubtree(subRoot)
    setWs3dSubtreeActive(subRoot, false)
    this.reflectionExcluder?.(subRoot)
    this.parentRoot.add(subRoot)
  }

  public ensureStarterFist(): Ws3dStarterFistVfxController {
    if (!this.starterFist) {
      this.starterFist = new Ws3dStarterFistVfxController(this.assetBank, this.decals, this.pools)
      if (this.handResolver) this.starterFist.setHandPositionResolver(this.handResolver)
      this.mountSubRoot(this.starterFist.root)
    }
    return this.starterFist
  }

  public ensureShaolin(): Ws3dShaolinVfxController {
    if (!this.shaolin) {
      this.shaolin = new Ws3dShaolinVfxController(this.assetBank, this.decals, this.pools)
      if (this.handResolver) this.shaolin.setHandPositionResolver(this.handResolver)
      this.mountSubRoot(this.shaolin.root)
    }
    return this.shaolin
  }

  public ensureStaff(): Ws3dShaolinStaffVfxController {
    if (!this.staff) {
      this.staff = new Ws3dShaolinStaffVfxController(this.assetBank, this.pools)
      this.mountSubRoot(this.staff.root)
    }
    return this.staff
  }

  public ensureSaber(): Ws3dShaolinSaberVfxController {
    if (!this.saber) {
      this.saber = new Ws3dShaolinSaberVfxController(this.assetBank, this.decals, this.pools)
      if (this.afterimageSpawner) this.saber.setHeroAfterimageSpawner(this.afterimageSpawner)
      this.mountSubRoot(this.saber.root)
    }
    return this.saber
  }

  public ensureVoDang(): Ws3dVoDangVfxController {
    if (!this.voDang) {
      this.voDang = new Ws3dVoDangVfxController(this.assetBank, this.decals, this.pools)
      if (this.swordTipResolver) this.voDang.setSwordTipPositionResolver(this.swordTipResolver)
      this.mountSubRoot(this.voDang.root)
    }
    return this.voDang
  }

  public ensureQuyen(): Ws3dVoDangQuyenVfxController {
    if (!this.quyen) {
      this.quyen = new Ws3dVoDangQuyenVfxController(this.assetBank, this.pools)
      if (this.afterimageSpawner) this.quyen.setHeroAfterimageSpawner(this.afterimageSpawner)
      this.mountSubRoot(this.quyen.root)
    }
    return this.quyen
  }

  public ensureChanVo(): Ws3dVoDangChanVoVfxController {
    if (!this.chanVo) {
      this.chanVo = new Ws3dVoDangChanVoVfxController(this.assetBank, this.pools)
      if (this.modularSwordTemplate) this.chanVo.attachModularSwordTemplate(this.modularSwordTemplate)
      this.mountSubRoot(this.chanVo.root)
    }
    return this.chanVo
  }

  public setHandPositionResolver(fn: HandResolverFn): void {
    this.handResolver = fn
    this.shaolin?.setHandPositionResolver(fn)
    this.starterFist?.setHandPositionResolver(fn)
  }

  public setSwordTipPositionResolver(fn: SwordTipWorldResolverFn | null): void {
    this.swordTipResolver = fn
    this.voDang?.setSwordTipPositionResolver(fn)
  }

  public setHeroAfterimageSpawner(fn: HeroAfterimageSpawnerFn | null): void {
    this.afterimageSpawner = fn
    this.saber?.setHeroAfterimageSpawner(fn)
    this.quyen?.setHeroAfterimageSpawner(fn)
  }

  public attachModularSwordTemplate(template: THREE.Object3D): void {
    this.modularSwordTemplate = template
    this.chanVo?.attachModularSwordTemplate(template)
  }

  public isWorldPointInBigDipper(wx: number, wz: number): boolean {
    return this.chanVo?.isWorldPointInBigDipper(wx, wz) ?? false
  }

  public isHeroVisualVanished(): boolean {
    return this.saber?.isHeroVisualVanished() ?? false
  }

  public getStaffActiveCount(): number {
    return this.staff?.getActiveCount() ?? 0
  }

  public spawnStaffTargetHitImpact(wx: number, wy: number, wz: number, hex: number, isCrit: boolean): void {
    if (this.disposed) return
    this.ensureStaff().spawnTargetHitImpact(wx, wy, wz, hex, isCrit)
    this.graceSec.staff = LEGACY_EVENT_GRACE_SEC
  }

  public syncProjectiles(
    projectiles: readonly WorldProjectileVisualState[],
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
  ): readonly WorldProjectileVisualState[] {
    if (!this.chanVo) {
      let hasBolt = false
      for (let i = 0; i < projectiles.length; i += 1) {
        if (projectiles[i]!.vfx3d?.presetId === 'vd_cv_flying_sword_bolt') { hasBolt = true; break }
      }
      if (!hasBolt) return projectiles
    }
    return this.ensureChanVo().syncProjectiles(projectiles, coordMapper, groundHeightFn)
  }

  public handleEvent(routedEvt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): boolean {
    const presetId = routedEvt.vfx3d?.presetId ?? routedEvt.burstKind
    if (!presetId) return false
    if (presetId.startsWith('colong_')) {
      const ok = this.ensureStarterFist().handleEvent(routedEvt, ctx)
      if (ok) this.graceSec.starter = LEGACY_EVENT_GRACE_SEC
      return ok
    }
    if (presetId.startsWith('vd_cv_')) {
      const ok = this.ensureChanVo().handleEvent(routedEvt, ctx)
      if (ok) this.graceSec.chanVo = LEGACY_EVENT_GRACE_SEC
      return ok
    }
    if (isQuyenLegacyPreset(presetId)) {
      const ok = this.ensureQuyen().handleEvent(routedEvt, ctx)
      if (ok) this.graceSec.quyen = LEGACY_EVENT_GRACE_SEC
      return ok
    }
    if (isStaffLegacyPreset(presetId)) {
      const ok = this.ensureStaff().handleEvent(routedEvt, ctx)
      if (ok) this.graceSec.staff = LEGACY_EVENT_GRACE_SEC
      return ok
    }
    if (presetId.startsWith('vd_')) {
      const ok = this.ensureVoDang().handleEvent(routedEvt, ctx)
      if (ok) this.graceSec.voDang = LEGACY_EVENT_GRACE_SEC
      return ok
    }
    if (presetId.startsWith('nm_') || presetId === 'tl_tam_gioi_cleave') {
      const ok = this.ensureSaber().handleEvent(routedEvt, ctx)
      if (ok) this.graceSec.saber = LEGACY_EVENT_GRACE_SEC
      return ok
    }
    if (presetId.startsWith('tl_')) {
      const ok = this.ensureShaolin().handleEvent(routedEvt, ctx)
      if (ok) this.graceSec.shaolin = LEGACY_EVENT_GRACE_SEC
      return ok
    }
    return false
  }

  public update(p: LegacyUpdateParams): void {
    const { dt, heroWx, heroY, heroWz, yawAngle, activeAnimClip } = p
    this.updateStarterFist(dt, heroWx, heroY, heroWz, yawAngle, activeAnimClip)
    this.updateShaolin(dt, heroWx, heroY, heroWz)
    this.updateStaff(dt, heroWx, heroY, heroWz, yawAngle, activeAnimClip)
    this.updateSaber(p)
    this.updateVoDang(dt, heroWx, heroY, heroWz, yawAngle)
    this.updateQuyen(p)
    this.updateChanVo(p)
  }

  private updateStarterFist(dt: number, wx: number, wy: number, wz: number, yaw: number, clip: string | null | undefined): void {
    if (!this.starterFist) return
    this.graceSec.starter = Math.max(0, this.graceSec.starter - dt)
    if (this.starterFist.getActiveCount() > 0 || this.graceSec.starter > 0 || Boolean(clip?.startsWith('attack_dc_'))) {
      this.starterFist.update(dt, wx, wy, wz, yaw, clip)
    }
    setWs3dSubtreeActive(this.starterFist.root, this.starterFist.getActiveCount() > 0)
  }

  private updateShaolin(dt: number, wx: number, wy: number, wz: number): void {
    if (!this.shaolin) return
    this.graceSec.shaolin = Math.max(0, this.graceSec.shaolin - dt)
    if (this.shaolin.getActiveCount() > 0 || this.graceSec.shaolin > 0) this.shaolin.update(dt, wx, wy, wz)
    setWs3dSubtreeActive(this.shaolin.root, this.shaolin.getActiveCount() > 0)
  }

  private updateStaff(dt: number, wx: number, wy: number, wz: number, yaw: number, clip: string | null | undefined): void {
    if (!this.staff) return
    this.graceSec.staff = Math.max(0, this.graceSec.staff - dt)
    if (this.staff.getActiveCount() > 0 || this.graceSec.staff > 0 || isStaffSpinClip(clip)) {
      this.staff.syncHeroActiveClip(clip); this.staff.update(dt, wx, wy, wz, yaw)
    }
    setWs3dSubtreeActive(this.staff.root, this.staff.getActiveCount() > 0)
  }

  private updateVoDang(dt: number, wx: number, wy: number, wz: number, yaw: number): void {
    if (!this.voDang) return
    this.graceSec.voDang = Math.max(0, this.graceSec.voDang - dt)
    if (this.voDang.getActiveCount() > 0 || this.graceSec.voDang > 0) this.voDang.update(dt, wx, wy, wz, yaw)
    setWs3dSubtreeActive(this.voDang.root, this.voDang.getActiveCount() > 0)
  }

  private updateSaber(p: LegacyUpdateParams): void {
    const phapTuongActive = p.weaponAuraKind === 'golden_flame_blade' || p.transformBuffRemainingSec > 0
    const swastika = p.groundAuraKind === 'swastika_golden'
    if (phapTuongActive || swastika) this.ensureSaber()
    if (!this.saber) return
    this.graceSec.saber = Math.max(0, this.graceSec.saber - p.dt)
    if (this.saber.getActiveCount() > 0 || this.graceSec.saber > 0 || phapTuongActive || swastika || this.saber.isHeroVisualVanished()) {
      this.saber.syncHeroActiveClip(p.activeAnimClip)
      this.saber.update(p.dt, p.heroWx, p.heroY, p.heroWz, p.yawAngle, p.facingYawRad, phapTuongActive, swastika)
    }
    setWs3dSubtreeActive(this.saber.root, this.saber.getActiveCount() > 0)
  }

  private updateQuyen(p: LegacyUpdateParams): void {
    const needDot = p.groundAuraKind === 'luong_nghi_dot_ring'
    if (needDot) this.ensureQuyen()
    if (!this.quyen) return
    this.graceSec.quyen = Math.max(0, this.graceSec.quyen - p.dt)
    if (this.quyen.getActiveCount() > 0 || this.graceSec.quyen > 0 || needDot) {
      this.quyen.update(p.dt, p.heroWx, p.heroY, p.heroWz, p.yawAngle, p.groundAuraKind, p.alive, p.activeAnimClip)
    }
    setWs3dSubtreeActive(this.quyen.root, this.quyen.getActiveCount() > 0)
  }

  private updateChanVo(p: LegacyUpdateParams): void {
    if (!this.chanVo) return
    this.graceSec.chanVo = Math.max(0, this.graceSec.chanVo - p.dt)
    const activeTotal = this.chanVo.getActiveCount() + this.chanVo.getActiveProjectileCount()
    if (activeTotal > 0 || this.graceSec.chanVo > 0) {
      this.chanVo.update(p.dt, p.heroWx, p.heroY, p.heroWz, p.yawAngle, p.groundAuraKind, p.baguaLitMask, p.alive)
    }
    setWs3dSubtreeActive(this.chanVo.root, this.chanVo.getActiveCount() + this.chanVo.getActiveProjectileCount() > 0)
  }

  public getActiveCount(): number {
    return (this.starterFist?.getActiveCount() ?? 0) + (this.shaolin?.getActiveCount() ?? 0) + (this.staff?.getActiveCount() ?? 0)
      + (this.saber?.getActiveCount() ?? 0) + (this.voDang?.getActiveCount() ?? 0) + (this.quyen?.getActiveCount() ?? 0) + (this.chanVo?.getActiveCount() ?? 0)
  }

  public getActiveProjectileCount(): number {
    return this.chanVo?.getActiveProjectileCount() ?? 0
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.chanVo?.dispose(); this.quyen?.dispose(); this.voDang?.dispose()
    this.saber?.dispose(); this.staff?.dispose(); this.shaolin?.dispose(); this.starterFist?.dispose()
    this.chanVo = null; this.quyen = null; this.voDang = null
    this.saber = null; this.staff = null; this.shaolin = null; this.starterFist = null
  }
}
