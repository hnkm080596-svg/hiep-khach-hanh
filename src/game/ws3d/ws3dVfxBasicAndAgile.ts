// Pooled HD-2D VFX facade for Batch 1: 6 Origin Basic skills (ws3dVfxBasicSix) + 4 [Space] Than Phap (ws3dVfxThanPhap).
// Zero legacy 3D smooth ribbons/meshes/decals and zero eager Than Phap preloads at boot.

import * as THREE from 'three'
import type { SkillVfxEvent, WorldProjectileVisualState } from '@/core/contracts/worldRuntime'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import type { HeroAfterimageSpawnerFn } from './ws3dSaberAfterimages'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { Ws3dVfxBasicSixController } from './ws3dVfxBasicSix'
import type { Ws3dVfxDecalManager } from './ws3dVfxDecals'
import type { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import type { ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'
import { Ws3dVfxThanPhapController, type LangBaMicroSidestepListener } from './ws3dVfxThanPhap'

const NOOP_RAYCAST = (): void => undefined

export class Ws3dBasicAndAgileVfxController {
  public readonly root = new THREE.Group()
  private readonly basicSix: Ws3dVfxBasicSixController
  private readonly thanPhap: Ws3dVfxThanPhapController
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank, _decals: Ws3dVfxDecalManager, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_BasicAndAgileVfx'
    this.root.raycast = NOOP_RAYCAST
    this.basicSix = new Ws3dVfxBasicSixController(assetBank, pools)
    this.thanPhap = new Ws3dVfxThanPhapController(assetBank, pools)
    this.root.add(this.basicSix.root, this.thanPhap.root)
  }

  public setHeroAfterimageSpawner(fn: HeroAfterimageSpawnerFn | null): void {
    this.thanPhap.setHeroAfterimageSpawner(fn)
  }

  public setLangBaMicroSidestepListener(fn: LangBaMicroSidestepListener | null): void {
    this.thanPhap.setLangBaMicroSidestepListener(fn)
  }

  public setAttackSpeed(scale: number): void {
    this.basicSix.setAttackSpeed(scale)
  }

  public getFlipbookPool(): Ws3dVfxPixelFlipbookPool {
    return this.thanPhap.getFlipbookPool()
  }

  public getBasicSixController(): Ws3dVfxBasicSixController {
    return this.basicSix
  }

  public getThanPhapController(): Ws3dVfxThanPhapController {
    return this.thanPhap
  }

  public prefetchForEvent(evt: SkillVfxEvent): void {
    if (!this.disposed) this.thanPhap.prefetchForEvent(evt)
  }

  public syncProjectiles(
    projectiles: readonly WorldProjectileVisualState[],
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
    camYawRad: number,
  ): readonly WorldProjectileVisualState[] {
    return this.basicSix.syncProjectiles(projectiles, coordMapper, groundHeightFn, camYawRad)
  }

  public filterProjectiles(projectiles: readonly WorldProjectileVisualState[]): readonly WorldProjectileVisualState[] {
    return this.basicSix.filterProjectiles(projectiles)
  }

  public syncLangBaStance(input: {
    readonly dtSec: number
    readonly active: boolean
    readonly palaceRadiusM: number
    readonly heroWx: number
    readonly heroY?: number
    readonly heroWz: number
    readonly groundHeightFn: (wx: number, wz: number) => number
    readonly fusionActive?: boolean
    readonly syncYawRad?: number
  }): void {
    if (!this.disposed) this.thanPhap.syncLangBaStance(input)
  }

  public getActiveAfterimageCount(): number {
    return this.thanPhap.getActiveAfterimageCount()
  }

  public handleEvent(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): boolean {
    if (this.disposed) return false
    return this.basicSix.handleEvent(evt, ctx) || this.thanPhap.handleEvent(evt, ctx)
  }

  public syncCameraYaw(camYawRad: number): void {
    if (this.disposed) return
    this.basicSix.syncCameraYaw(camYawRad)
    this.thanPhap.syncCameraYaw(camYawRad)
  }

  public update(
    dtSec: number,
    camYawRad: number,
    heroWx?: number,
    heroY?: number,
    heroWz?: number,
    groundHeightFn?: (wx: number, wz: number) => number,
  ): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, dtSec))
    this.basicSix.update(dt, camYawRad)
    this.thanPhap.update(dt, camYawRad, heroWx, heroY, heroWz, groundHeightFn)
  }

  public getActiveCount(): number {
    return this.basicSix.getActiveCount() + this.thanPhap.getActiveCount()
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.basicSix.dispose()
    this.thanPhap.dispose()
    this.root.parent?.remove(this.root)
  }
}
