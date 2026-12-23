// Slice B HD-2D 16 FPS Pixel Art VFX controller for all 13 Boss archetypes, Phase 2 Bao Khi,
// boss defeat ink-ember dissolve, hostile elemental ground zones, and hostile pixel projectiles
// (3 ranged normal mobs + 7 boss/elite volley silhouettes). 100% lazy-loaded on first cast/spawn.

import * as THREE from 'three'
import { elementToPianxiang } from '@/core/combat/weaponKeyBridge'
import type { ElementOrPhysical } from '@/core/contracts/combat'
import type {
  EnemyTelegraphShapeKind,
  SkillVfxEvent,
  WorldGroundZoneVisualState,
  WorldProjectileVisualState,
} from '@/core/contracts/worldRuntime'
import type { PianxiangId } from '@/core/pianxiang/pianxiang'
import { logicalAngleToWorldDir } from '@/core/world-combat/spatial/worldCombatMeters'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { Ws3dVfxPixelFlipbookPool, type PixelFlipbookSlot } from './ws3dVfxPixelFlipbook'
import { Ws3dVfxPixelProjectilePool, type PixelProjectileSpec } from './ws3dVfxPixelProjectiles'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import { isHostileFallbackBurst, resolveTelegraphRadiusM, vfxPxToWorldMeters } from './ws3dVfxScalePolicy'

const NOOP_RAYCAST = (): void => undefined

const MOB_ARROW_SPEC: PixelProjectileSpec = {
  fxId: 'combat/mob-arrow', lengthM: 1.48, heightM: 0.50, yLiftM: 0.96, opacity: 1, hdr: 0.96, renderOrder: 22,
}
const MOB_DART_SPEC: PixelProjectileSpec = {
  fxId: 'combat/mob-dart', lengthM: 1.24, heightM: 0.54, yLiftM: 0.96, opacity: 1, hdr: 0.96, renderOrder: 22,
}
const MOB_NEEDLE_SPEC: PixelProjectileSpec = {
  fxId: 'combat/mob-poison-needle', lengthM: 1.32, heightM: 0.50, yLiftM: 0.96, opacity: 1, hdr: 0.96, renderOrder: 22,
}
const BOSS_GOLD_SABER_SPEC: PixelProjectileSpec = {
  fxId: 'combat/boss-proj-gold-saber', lengthM: 1.96, heightM: 1.04, yLiftM: 1.00, opacity: 1, hdr: 0.98, renderOrder: 22,
}
const BOSS_VENOM_FANG_SPEC: PixelProjectileSpec = {
  fxId: 'combat/boss-proj-venom-fang', lengthM: 1.72, heightM: 0.74, yLiftM: 0.98, opacity: 1, hdr: 0.96, renderOrder: 22,
}
const BOSS_AZURE_SWORD_SPEC: PixelProjectileSpec = {
  fxId: 'combat/boss-proj-azure-sword', lengthM: 1.92, heightM: 0.94, yLiftM: 1.00, opacity: 1, hdr: 0.98, renderOrder: 22,
}
const BOSS_GOLD_COIN_SPEC: PixelProjectileSpec = {
  fxId: 'combat/boss-proj-gold-coin', lengthM: 1.38, heightM: 0.78, yLiftM: 1.00, opacity: 1, hdr: 0.98, renderOrder: 22,
}
const BOSS_FIRE_FEATHER_SPEC: PixelProjectileSpec = {
  fxId: 'combat/boss-proj-fire-feather', lengthM: 1.82, heightM: 0.84, yLiftM: 1.02, opacity: 1, hdr: 0.98, renderOrder: 22,
}
const BOSS_DEMON_SWORD_SPEC: PixelProjectileSpec = {
  fxId: 'combat/boss-proj-demon-sword', lengthM: 2.02, heightM: 0.84, yLiftM: 1.02, opacity: 1, hdr: 0.98, renderOrder: 22,
}
const BOSS_AMBER_BOLT_SPEC: PixelProjectileSpec = {
  fxId: 'combat/boss-proj-amber-bolt', lengthM: 1.56, heightM: 0.62, yLiftM: 0.98, opacity: 1, hdr: 0.96, renderOrder: 22,
}

const HOSTILE_PROJECTILE_PRESETS: Readonly<Record<string, PixelProjectileSpec>> = {
  mob_proj_arrow: MOB_ARROW_SPEC,
  mob_proj_dart: MOB_DART_SPEC,
  mob_proj_poison_needle: MOB_NEEDLE_SPEC,
  boss_proj_gold_saber: BOSS_GOLD_SABER_SPEC,
  boss_proj_venom_fang: BOSS_VENOM_FANG_SPEC,
  boss_proj_azure_sword: BOSS_AZURE_SWORD_SPEC,
  boss_proj_gold_coin: BOSS_GOLD_COIN_SPEC,
  boss_proj_fire_feather: BOSS_FIRE_FEATHER_SPEC,
  boss_proj_demon_sword: BOSS_DEMON_SWORD_SPEC,
  boss_proj_amber_bolt: BOSS_AMBER_BOLT_SPEC,
}

const HOSTILE_SKILL_SPEC_RULES: ReadonlyArray<readonly [(sid: string) => boolean, PixelProjectileSpec]> = [
  [(s) => s.includes('cung_thu_luc_lam'), MOB_ARROW_SPEC],
  [(s) => s.includes('am_khi_thu_giang_ho'), MOB_DART_SPEC],
  [(s) => s.includes('doc_su_mieu_cuong'), MOB_NEEDLE_SPEC],
  [(s) => s.startsWith('dtb_') || s.includes('kim_tien') || s.includes('thien_kim'), BOSS_GOLD_COIN_SPEC],
  [(s) => s.startsWith('dtt_chu_tuoc') || s.includes('hoa_vu'), BOSS_FIRE_FEATHER_SPEC],
  [(s) => s.startsWith('tm_') || s.includes('huyet_cot') || s.includes('quy_ma'), BOSS_DEMON_SWORD_SPEC],
  [(s) => s.startsWith('gm_') || s.includes('kim_dao'), BOSS_GOLD_SABER_SPEC],
  [(s) => s.startsWith('gw_') || s.startsWith('ddv_') || s.includes('doc_long') || s.includes('van_doc'), BOSS_VENOM_FANG_SPEC],
  [(s) => s.startsWith('gwa_') || s.includes('bich_ba'), BOSS_AZURE_SWORD_SPEC],
  [(s) => s.startsWith('elite_'), BOSS_AMBER_BOLT_SPEC],
]

const PIANXIANG_PROJ_SPECS: Readonly<Record<string, PixelProjectileSpec>> = {
  gang: BOSS_GOLD_SABER_SPEC,
  du: BOSS_VENOM_FANG_SPEC,
  yin: BOSS_AZURE_SWORD_SPEC,
  yang: BOSS_FIRE_FEATHER_SPEC,
}

function isHostileDartPresetOrSkill(presetId: string | undefined, sid: string): boolean {
  if (presetId) return presetId.startsWith('boss_proj_') || presetId.startsWith('mob_proj_')
  return sid.includes('cung_thu_luc_lam') || sid.includes('am_khi_thu_giang_ho') || sid.includes('doc_su_mieu_cuong')
}

export function resolveHostilePixelProjectileSpec(
  p: Pick<WorldProjectileVisualState, 'ownerId' | 'skillId' | 'element' | 'vfx3d'>,
): PixelProjectileSpec | undefined {
  const presetId = p.vfx3d?.presetId
  if (presetId && HOSTILE_PROJECTILE_PRESETS[presetId]) return HOSTILE_PROJECTILE_PRESETS[presetId]
  if (presetId && !presetId.startsWith('boss_proj_') && !presetId.startsWith('mob_proj_')) return undefined
  const sid = p.skillId.toLowerCase()
  const isHeroOwner = p.ownerId === 'player' || p.ownerId.startsWith('hero')
  if (isHeroOwner && !isHostileDartPresetOrSkill(presetId, sid)) return undefined
  for (const [match, spec] of HOSTILE_SKILL_SPEC_RULES) {
    if (match(sid)) return spec
  }
  return PIANXIANG_PROJ_SPECS[resolveBossPianxiang(p.element)] ?? BOSS_AMBER_BOLT_SPEC
}

export interface BossPianxiangVisualSet {
  readonly directionalFxId: string
  readonly radialFxId: string
  readonly ringFxId: string
  readonly zoneFxId: string
  readonly radialUprightFxId?: string
  readonly lightHex: number
}

const LEGACY_ELEMENT_TO_BOSS_PIANXIANG: Readonly<Record<string, PianxiangId>> = {
  metal: 'gang',
  wood: 'du',
  water: 'yin',
  fire: 'yang',
  earth: 'rou',
  physical: 'rou',
}

function resolveBossPianxiang(elementOrPianxiang?: ElementOrPhysical | PianxiangId): PianxiangId {
  if (!elementOrPianxiang) return 'rou'
  if (elementOrPianxiang in PIANXIANG_BOSS_VISUALS) return elementOrPianxiang as PianxiangId
  return LEGACY_ELEMENT_TO_BOSS_PIANXIANG[elementOrPianxiang] ?? elementToPianxiang(elementOrPianxiang as ElementOrPhysical)
}

const PIANXIANG_BOSS_VISUALS: Readonly<Record<PianxiangId, BossPianxiangVisualSet>> = {
  gang: {
    directionalFxId: 'combat/boss-metal-cleave',
    radialFxId: 'combat/boss-metal-ring',
    ringFxId: 'combat/boss-metal-ring',
    zoneFxId: 'combat/boss-metal-ring',
    lightHex: 0xffcf5c,
  },
  du: {
    directionalFxId: 'combat/boss-wood-venom-burst',
    radialFxId: 'combat/boss-wood-venom-burst',
    ringFxId: 'combat/boss-wood-venom-burst',
    zoneFxId: 'combat/boss-wood-miasma-zone',
    radialUprightFxId: 'combat/boss-wood-venom-burst',
    lightHex: 0x4ee87a,
  },
  yin: {
    directionalFxId: 'combat/boss-water-frost-wave',
    radialFxId: 'combat/boss-water-tide-ring',
    ringFxId: 'combat/boss-water-tide-ring',
    zoneFxId: 'combat/boss-water-tide-ring',
    lightHex: 0x5cc4ff,
  },
  yang: {
    directionalFxId: 'combat/boss-fire-flame-cone',
    radialFxId: 'combat/boss-fire-magma-zone',
    ringFxId: 'combat/boss-phase2-baokhi',
    zoneFxId: 'combat/boss-fire-magma-zone',
    radialUprightFxId: 'combat/boss-phase2-pillar',
    lightHex: 0xff6b2e,
  },
  rou: {
    directionalFxId: 'combat/boss-earth-quake-slam',
    radialFxId: 'combat/boss-earth-shock-ring',
    ringFxId: 'combat/boss-earth-shock-ring',
    zoneFxId: 'combat/boss-earth-shock-ring',
    radialUprightFxId: 'combat/boss-earth-quake-slam',
    lightHex: 0xe6ab52,
  },
}

function isDirectionalShape(shape: EnemyTelegraphShapeKind | undefined): boolean {
  return shape === 'melee_cleave' || shape === 'cone_aoe' || shape === 'thrust_line'
}

export interface BossBurstDispatchContext {
  readonly endWx: number
  readonly endY: number
  readonly endWz: number
  readonly radiusM: number
  readonly ttlSec: number
  readonly nightFactor: number
  readonly groundHeightFn: (wx: number, wz: number) => number
  readonly onImpulse?: (hitstopMs: number, shakePx: number) => void
}

export class Ws3dVfxBossKitController {
  public readonly root = new THREE.Group()
  private readonly pools: Ws3dVfxPools
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private readonly projectilePool: Ws3dVfxPixelProjectilePool
  private readonly activeZoneSlots = new Map<string, { readonly slot: PixelFlipbookSlot; readonly fxId: string }>()
  private readonly seenZoneIds = new Set<string>()
  private elapsedClockSec = 0
  private lastDissolveClockSec = -10
  private lastDissolveWx = 0
  private lastDissolveWz = 0
  private lastCamYawRad = 0
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_BossPixelVfx'
    this.root.raycast = NOOP_RAYCAST
    this.pools = pools
    // Zero boot preloads: all 23 Slice B boss/mob sheets lazy-load on first telegraph/cast/spawn.
    this.flipbookPool = new Ws3dVfxPixelFlipbookPool(assetBank.getAssetCache(), 32, 'WS3D_BossFlipbooks')
    this.projectilePool = new Ws3dVfxPixelProjectilePool(
      this.flipbookPool,
      assetBank.getFallbackTexture(),
      HOSTILE_PROJECTILE_PRESETS,
      28,
      'WS3D_HostilePixelProjectiles',
      (p) => resolveHostilePixelProjectileSpec(p),
    )
    this.root.add(this.flipbookPool.root, this.projectilePool.root)
  }

  public prefetchForTelegraph(evt: SkillVfxEvent): void {
    if (this.disposed) return
    if (evt.id.startsWith('tele_bphase_') || evt.burstKind === 'boss_phase2_shockwave') {
      this.flipbookPool.ensureLoaded('combat/boss-phase2-baokhi')
      this.flipbookPool.ensureLoaded('combat/boss-phase2-pillar')
      return
    }
    const vis = PIANXIANG_BOSS_VISUALS[resolveBossPianxiang(evt.element)]
    this.flipbookPool.ensureLoaded(vis.directionalFxId)
    this.flipbookPool.ensureLoaded(vis.radialFxId)
    this.flipbookPool.ensureLoaded(vis.ringFxId)
    if (vis.radialUprightFxId) this.flipbookPool.ensureLoaded(vis.radialUprightFxId)
    if (evt.telegraphShape === 'poison_ground_zone') {
      this.flipbookPool.ensureLoaded(vis.zoneFxId)
    }
  }

  public handleEvent(evt: SkillVfxEvent, ctx: BossBurstDispatchContext): boolean {
    if (this.disposed) return false
    if (evt.kind === 'death_dissolve' || evt.burstKind === 'boss_defeat_dissolve') {
      this.spawnBossDefeatDissolve(ctx.endWx, ctx.endY, ctx.endWz, ctx.nightFactor)
      return true
    }
    if (evt.burstKind === 'boss_phase2_shockwave') {
      this.spawnPhase2BaoKhi(evt, ctx)
      return true
    }
    if (!isHostileFallbackBurst(evt)) return false
    this.spawnPianxiangBossBurst(evt, ctx)
    return true
  }

  public spawnBossDefeatDissolve(wx: number, groundY: number, wz: number, nightFactor = 0): void {
    if (this.disposed) return
    // Deduplicate near-simultaneous core death_dissolve + missing-die vanish callback at the same boss position.
    if (
      this.elapsedClockSec - this.lastDissolveClockSec < 0.25
      && Math.hypot(wx - this.lastDissolveWx, wz - this.lastDissolveWz) < 1.25
    ) {
      return
    }
    this.lastDissolveClockSec = this.elapsedClockSec
    this.lastDissolveWx = wx
    this.lastDissolveWz = wz
    this.flipbookPool.spawn({
      fxId: 'combat/boss-defeat-dissolve',
      wx,
      wy: groundY + 1.15,
      wz,
      widthM: 2.75,
      heightM: 2.75,
      ttlSec: 0.56,
      orientation: 'billboard',
      opacity: 1,
      hdr: 1.04,
      renderOrder: 24,
    })
    this.pools.spawnImpactLight(wx, groundY, wz, 0xff623b, 4.2, 1.35, nightFactor)
  }

  private spawnPhase2BaoKhi(evt: SkillVfxEvent, ctx: BossBurstDispatchContext): void {
    const trueRadiusM = Math.max(ctx.radiusM, resolveTelegraphRadiusM(evt.radiusPx))
    const diamM = Math.max(3.8, Math.min(10.5, trueRadiusM * 2.12))
    this.flipbookPool.spawn({
      fxId: 'combat/boss-phase2-baokhi',
      wx: ctx.endWx,
      wy: ctx.endY + 0.08,
      wz: ctx.endWz,
      widthM: diamM,
      heightM: diamM,
      ttlSec: 0.62,
      orientation: 'ground_flat',
      groundHeightFn: ctx.groundHeightFn,
      groundLiftM: 0.085,
      opacity: 1,
      hdr: 1.08,
      renderOrder: 18,
    })
    this.flipbookPool.spawn({
      fxId: 'combat/boss-phase2-pillar',
      wx: ctx.endWx,
      wy: ctx.endY + 1.64,
      wz: ctx.endWz,
      widthM: 2.85,
      heightM: 3.55,
      ttlSec: 0.56,
      orientation: 'billboard',
      opacity: 0.98,
      hdr: 1.05,
      renderOrder: 23,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xff3b58, Math.max(4.6, trueRadiusM * 1.9), 1.55, ctx.nightFactor)
    ctx.onImpulse?.(34, 5.5)
  }

  private spawnPianxiangBossBurst(evt: SkillVfxEvent, ctx: BossBurstDispatchContext): void {
    const vis = PIANXIANG_BOSS_VISUALS[resolveBossPianxiang(evt.element)]
    const shape = evt.telegraphShape
    if (shape === 'projectile_volley') return
    const trueRadiusM = Math.max(ctx.radiusM, resolveTelegraphRadiusM(evt.radiusPx))
    const diamM = Math.max(2.0, Math.min(10.6, trueRadiusM * 2.08))
    const ttl = Math.max(0.42, Math.min(0.68, ctx.ttlSec))

    if (shape === 'poison_ground_zone' || evt.burstKind === 'enemy_poison_zone' || evt.burstKind === 'enemy_aura_doc_vu') {
      if (evt.burstKind === 'enemy_aura_doc_vu') {
        this.flipbookPool.spawn({
          fxId: vis.zoneFxId,
          wx: ctx.endWx,
          wy: ctx.endY + 0.07,
          wz: ctx.endWz,
          widthM: diamM,
          heightM: diamM,
          ttlSec: Math.max(0.54, ttl),
          orientation: 'ground_flat',
          groundHeightFn: ctx.groundHeightFn,
          groundLiftM: 0.07,
          opacity: 0.94,
          hdr: 0.98,
          renderOrder: 16,
        })
      }
      const burstAccent = vis.radialUprightFxId ?? vis.ringFxId
      this.flipbookPool.spawn({
        fxId: burstAccent,
        wx: ctx.endWx,
        wy: ctx.endY + 1.05,
        wz: ctx.endWz,
        widthM: Math.min(3.4, diamM * 0.48),
        heightM: Math.min(3.4, diamM * 0.48),
        ttlSec: 0.50,
        orientation: 'billboard',
        opacity: 0.95,
        hdr: 0.98,
        renderOrder: 21,
      })
    } else if (isDirectionalShape(shape)) {
      const { dirWx, dirWz, worldAngleRad } = logicalAngleToWorldDir(evt.rotationRad)
      const reachM = Math.max(1.1, Math.min(3.0, trueRadiusM * 0.55))
      const fxWx = ctx.endWx + dirWx * reachM
      const fxWz = ctx.endWz + dirWz * reachM
      const fxY = ctx.groundHeightFn(fxWx, fxWz)
      const camRightX = Math.cos(this.lastCamYawRad)
      const camRightZ = -Math.sin(this.lastCamYawRad)
      const flipX = dirWx * camRightX + dirWz * camRightZ < -0.15
      const widthM = Math.max(2.6, Math.min(5.2, trueRadiusM * 1.18))
      const heightM = Math.max(2.0, Math.min(3.6, widthM * 0.74))
      this.flipbookPool.spawn({
        fxId: vis.directionalFxId,
        wx: fxWx,
        wy: fxY + 0.96,
        wz: fxWz,
        widthM,
        heightM,
        ttlSec: ttl,
        flipX,
        orientation: 'billboard',
        opacity: 1,
        hdr: 1.02,
        renderOrder: 22,
      })
      if (evt.element === 'earth' || evt.element === 'physical' || evt.activeTelegraphKind === 'crimson_heavy') {
        const groundDiamM = Math.max(2.4, Math.min(6.4, trueRadiusM * 1.25))
        this.flipbookPool.spawn({
          fxId: vis.radialFxId,
          wx: fxWx,
          wy: fxY + 0.07,
          wz: fxWz,
          widthM: groundDiamM,
          heightM: groundDiamM,
          ttlSec: ttl * 1.05,
          orientation: 'ground_flat',
          groundYawRad: -worldAngleRad,
          groundHeightFn: ctx.groundHeightFn,
          groundLiftM: 0.07,
          opacity: 0.9,
          hdr: 1.0,
          renderOrder: 17,
        })
      }
    } else {
      // Radial circle_aoe or true hollow expanding_ring scaled 1:1 to hitbox diameter.
      const groundFxId = shape === 'expanding_ring' ? vis.ringFxId : vis.radialFxId
      this.flipbookPool.spawn({
        fxId: groundFxId,
        wx: ctx.endWx,
        wy: ctx.endY + 0.075,
        wz: ctx.endWz,
        widthM: diamM,
        heightM: diamM,
        ttlSec: Math.max(0.52, ttl),
        orientation: 'ground_flat',
        groundHeightFn: ctx.groundHeightFn,
        groundLiftM: 0.075,
        opacity: 0.98,
        hdr: 1.04,
        renderOrder: 17,
      })
      // Keep expanding_ring inner center clean and symmetric; spawn vertical upright accent only for non-ring slams.
      if (shape !== 'expanding_ring' && vis.radialUprightFxId) {
        const uprightW = Math.max(2.2, Math.min(3.4, diamM * 0.44))
        this.flipbookPool.spawn({
          fxId: vis.radialUprightFxId,
          wx: ctx.endWx,
          wy: ctx.endY + 1.15,
          wz: ctx.endWz,
          widthM: uprightW,
          heightM: uprightW * 1.1,
          ttlSec: 0.48,
          orientation: 'billboard',
          opacity: 0.94,
          hdr: 1.0,
          renderOrder: 21,
        })
      }
    }

    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, vis.lightHex, Math.max(3.6, trueRadiusM * 1.6), 1.24, ctx.nightFactor)
    if (evt.activeTelegraphKind === 'crimson_heavy') ctx.onImpulse?.(22, 3.6)
  }

  public syncProjectiles(
    projectiles: readonly WorldProjectileVisualState[],
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
    camYawRad: number,
  ): readonly WorldProjectileVisualState[] {
    if (this.disposed) return projectiles
    this.lastCamYawRad = camYawRad
    return this.projectilePool.syncProjectiles(projectiles, coordMapper, groundHeightFn, camYawRad)
  }

  private isOwnedActiveZoneSlot(entry: { readonly slot: PixelFlipbookSlot; readonly fxId: string } | undefined): boolean {
    return Boolean(entry && entry.slot.active && entry.slot.loop && entry.slot.fxId === entry.fxId)
  }

  private upsertHostileZoneSlot(
    z: WorldGroundZoneVisualState,
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
  ): void {
    const existing = this.activeZoneSlots.get(z.zoneId)
    if (this.isOwnedActiveZoneSlot(existing)) {
      const slot = existing!.slot
      slot.ttlSec = Math.max(slot.elapsedSec + z.remainingSec, slot.elapsedSec + 0.25)
      slot.opacity = Math.min(0.95, Math.max(0.2, z.remainingSec / 0.4))
      return
    }
    const vis = PIANXIANG_BOSS_VISUALS[resolveBossPianxiang(z.element ?? 'wood')]
    const pos = coordMapper.coreToWorldXZ(z.x, z.y)
    const diamM = Math.max(1.8, vfxPxToWorldMeters(z.radiusPx) * 2.08)
    const slot = this.flipbookPool.spawn({
      fxId: vis.zoneFxId,
      wx: pos.wx,
      wy: groundHeightFn(pos.wx, pos.wz) + 0.06,
      wz: pos.wz,
      widthM: diamM,
      heightM: diamM,
      ttlSec: Math.max(0.5, z.remainingSec + 0.15),
      orientation: 'ground_flat',
      groundHeightFn,
      groundLiftM: 0.06,
      opacity: 0.94,
      hdr: 0.96,
      renderOrder: 15,
      loop: true,
    })
    if (slot) this.activeZoneSlots.set(z.zoneId, { slot, fxId: vis.zoneFxId })
  }

  public syncGroundZones(
    zones: readonly WorldGroundZoneVisualState[],
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
  ): readonly WorldGroundZoneVisualState[] {
    if (this.disposed) return zones
    this.seenZoneIds.clear()
    let remaining: WorldGroundZoneVisualState[] | null = null

    for (let i = 0; i < zones.length; i += 1) {
      const z = zones[i]!
      const isHostile =
        z.zoneVisualId === 'enemy_poison_zone'
        || z.zoneVisualId.startsWith('enemy_')
        || z.zoneVisualId.startsWith('boss_')
      if (!isHostile) {
        if (remaining) remaining.push(z)
        continue
      }
      if (!remaining) remaining = zones.slice(0, i)
      if (z.remainingSec <= 0) continue
      this.seenZoneIds.add(z.zoneId)
      this.upsertHostileZoneSlot(z, coordMapper, groundHeightFn)
    }

    for (const [id, entry] of this.activeZoneSlots.entries()) {
      const stillOwned = this.isOwnedActiveZoneSlot(entry)
      if (this.seenZoneIds.has(id) && stillOwned) continue
      if (stillOwned) {
        entry.slot.active = false
        entry.slot.mesh.visible = false
      }
      this.activeZoneSlots.delete(id)
    }
    return remaining ?? zones
  }

  public syncCameraYaw(camYawRad: number, dtSec = 0): void {
    if (this.disposed) return
    this.elapsedClockSec += Math.max(0, Math.min(0.1, dtSec))
    this.lastCamYawRad = camYawRad
    this.flipbookPool.syncCameraYaw(camYawRad)
    this.projectilePool.syncCameraYaw(camYawRad)
  }

  public update(dtSec: number, camYawRad: number): void {
    if (this.disposed) return
    this.elapsedClockSec += Math.max(0, Math.min(0.1, dtSec))
    this.lastCamYawRad = camYawRad
    this.flipbookPool.update(dtSec, camYawRad)
    this.projectilePool.update(dtSec, camYawRad)
  }

  public getActiveCount(): number {
    return this.flipbookPool.getActiveCount()
  }

  public getActiveProjectileCount(): number {
    return this.projectilePool.getActiveProjectileCount()
  }

  public getActiveZoneCount(): number {
    return this.activeZoneSlots.size
  }

  public getFlipbookPool(): Ws3dVfxPixelFlipbookPool {
    return this.flipbookPool
  }

  public getProjectilePool(): Ws3dVfxPixelProjectilePool {
    return this.projectilePool
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.activeZoneSlots.clear()
    this.seenZoneIds.clear()
    this.projectilePool.dispose()
    this.flipbookPool.dispose()
    this.root.parent?.remove(this.root)
  }
}
