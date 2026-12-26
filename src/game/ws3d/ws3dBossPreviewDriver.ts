// Live F9 Boss Telegraph, Elemental Burst, Pixel Projectile, Scale, Missing-Die Dissolve
// and Vietnamese Top-Center Boss Bar preview driver for the Dojo and visual QA.

import type { ElementOrPhysical } from '@/core/contracts/combat'
import type {
  EnemyTelegraphShapeKind,
  EnemyTelegraphVisualKind,
  SkillVfxEvent,
  WorldActorVisualState,
  WorldGroundZoneVisualState,
  WorldProjectileVisualState,
} from '@/core/contracts/worldRuntime'
import {
  logicalAngleToWorldDir,
  px46ToMeters,
  worldDirToLogicalAngleRad,
  worldDirToLogicalDeltaPx,
} from '@/core/world-combat/spatial/worldCombatMeters'
import { resolveEnemyAnimSyncPlan } from '@/core/world-combat/WorldBossAnimSync'
import { resolveEffectiveHeartMethodAura } from './ws3dHeartMethodAuraSpecs'
import type { Ws3dBossPreviewPresetId, Ws3dLiveTunerOverrides } from './ws3dLivingWorldTypes'
import type { Ws3dSkillPreviewDriver } from './ws3dSkillPreviewDriver'

export interface BossPreviewStepResult {
  readonly active: boolean
  readonly previewEnemies: readonly WorldActorVisualState[]
  readonly events: readonly SkillVfxEvent[]
  readonly projectiles: readonly WorldProjectileVisualState[]
  readonly groundZones: readonly WorldGroundZoneVisualState[]
  readonly audioIds: readonly string[]
}

interface BossPreviewConfig {
  readonly presetId: Ws3dBossPreviewPresetId
  readonly packId: string
  readonly displayName: string
  readonly element: ElementOrPhysical
  readonly bossPhase: 1 | 2
  readonly enragedActive: boolean
  readonly jx1Auras: readonly string[]
  readonly shape?: EnemyTelegraphShapeKind
  readonly telegraphKind?: EnemyTelegraphVisualKind
  readonly skillId: string
  readonly skillNameKey: string
  readonly animClip?: string
  readonly radiusPx: number
  readonly innerRadiusPx?: number
  readonly arcAngleDeg?: number
  readonly windupSec: number
  readonly totalDurationSec: number
  readonly hpRatio: number
  readonly ward: number
  readonly isBroken?: boolean
  readonly includeEliteSidekick?: boolean
  readonly spawnProjectiles?: readonly { readonly skillId: string; readonly element: ElementOrPhysical; readonly offsetY: number; readonly spreadDeg: number }[]
  readonly spawnGroundZone?: boolean
  readonly triggerDissolveAtSec?: number
  readonly telegraphAudioId?: string
  readonly impactAudioId?: string
}

const PREVIEW_BOSS_ID = 'preview_boss_f9'
const PREVIEW_ELITE_ID = 'preview_elite_f9'

const BOSS_PREVIEW_CONFIGS: Readonly<Record<Ws3dBossPreviewPresetId, BossPreviewConfig>> = {
  melee_cleave: {
    presetId: 'melee_cleave', packId: 'boss_gold_metal', displayName: 'Kim Mao Sư Vương', element: 'metal',
    bossPhase: 1, enragedActive: false, jx1Auras: ['phan_chan', 'thiet_huyet'],
    shape: 'melee_cleave', telegraphKind: 'amber_directional', skillId: 'gm_kim_mao_cuong_tram',
    skillNameKey: 'enemySkills.gm_kim_mao_cuong_tram.name', radiusPx: 145, arcAngleDeg: 140,
    windupSec: 1.0, totalDurationSec: 2.8, hpRatio: 0.78, ward: 320,
    telegraphAudioId: 'sfx_boss_telegraph_amber', impactAudioId: 'sfx_boss_heavy_impact',
  },
  cone_aoe: {
    presetId: 'cone_aoe', packId: 'boss_gold_fire', displayName: 'Xích Diễm Pháp Vương', element: 'fire',
    bossPhase: 1, enragedActive: false, jx1Auras: ['cuong_bao', 'tat_phong'],
    shape: 'cone_aoe', telegraphKind: 'amber_directional', skillId: 'gf_hoa_lien_quat_thien',
    skillNameKey: 'enemySkills.gf_hoa_lien_quat_thien.name', radiusPx: 170, arcAngleDeg: 105,
    windupSec: 1.0, totalDurationSec: 2.8, hpRatio: 0.72, ward: 0,
    telegraphAudioId: 'sfx_boss_telegraph_amber', impactAudioId: 'sfx_boss_heavy_impact',
  },
  thrust_line: {
    presetId: 'thrust_line', packId: 'boss_gold_water', displayName: 'Bích Ba Giao Chủ', element: 'water',
    bossPhase: 1, enragedActive: false, jx1Auras: ['tat_phong', 'ho_khang'],
    shape: 'thrust_line', telegraphKind: 'amber_directional', skillId: 'gwa_han_bang_xuyen_lang',
    skillNameKey: 'enemySkills.gwa_han_bang_xuyen_lang.name', radiusPx: 235, arcAngleDeg: 42,
    windupSec: 1.0, totalDurationSec: 2.8, hpRatio: 0.68, ward: 240,
    telegraphAudioId: 'sfx_boss_telegraph_amber', impactAudioId: 'sfx_boss_heavy_impact',
  },
  projectile_volley: {
    presetId: 'projectile_volley', packId: 'boss_tu_bao_trang_chu', displayName: 'Tụ Bảo Trang Chủ', element: 'metal',
    bossPhase: 2, enragedActive: false, jx1Auras: ['ho_khang', 'phan_chan'],
    shape: 'projectile_volley', telegraphKind: 'amber_directional', skillId: 'dtb_thien_kim_tan_hoa',
    skillNameKey: 'enemySkills.dtb_thien_kim_tan_hoa.name', animClip: 'attack_2', radiusPx: 260, arcAngleDeg: 52,
    windupSec: 0.95, totalDurationSec: 3.0, hpRatio: 0.44, ward: 400,
    spawnProjectiles: [
      { skillId: 'dtb_thien_kim_tan_hoa', element: 'metal', offsetY: -22, spreadDeg: -20 },
      { skillId: 'dtb_thien_kim_tan_hoa', element: 'metal', offsetY: -10, spreadDeg: -10 },
      { skillId: 'dtb_thien_kim_tan_hoa', element: 'metal', offsetY: 0, spreadDeg: 0 },
      { skillId: 'dtb_thien_kim_tan_hoa', element: 'metal', offsetY: 10, spreadDeg: 10 },
      { skillId: 'dtb_thien_kim_tan_hoa', element: 'metal', offsetY: 22, spreadDeg: 20 },
    ],
    telegraphAudioId: 'sfx_boss_telegraph_amber', impactAudioId: 'sfx_boss_heavy_impact',
  },
  circle_aoe: {
    presetId: 'circle_aoe', packId: 'boss_gold_earth', displayName: 'Sơn Nhạc Kim Cang', element: 'earth',
    bossPhase: 1, enragedActive: false, jx1Auras: ['thiet_huyet', 'ho_khang'],
    shape: 'circle_aoe', telegraphKind: 'crimson_heavy', skillId: 'ge_son_nhac_tram_ap',
    skillNameKey: 'enemySkills.ge_son_nhac_tram_ap.name', radiusPx: 165,
    windupSec: 1.05, totalDurationSec: 2.9, hpRatio: 0.62, ward: 380,
    telegraphAudioId: 'sfx_boss_telegraph_crimson', impactAudioId: 'sfx_boss_heavy_impact',
  },
  poison_ground_zone: {
    presetId: 'poison_ground_zone', packId: 'boss_gold_wood', displayName: 'Độc Long Miêu Cương', element: 'wood',
    bossPhase: 2, enragedActive: false, jx1Auras: ['doc_vu', 'thiet_huyet'],
    shape: 'poison_ground_zone', telegraphKind: 'crimson_heavy', skillId: 'gw_van_xa_doc_vuc',
    skillNameKey: 'enemySkills.gw_van_xa_doc_vuc.name', animClip: 'attack_3', radiusPx: 165,
    windupSec: 1.05, totalDurationSec: 3.4, hpRatio: 0.41, ward: 0, spawnGroundZone: true,
    telegraphAudioId: 'sfx_boss_telegraph_crimson', impactAudioId: 'sfx_boss_heavy_impact',
  },
  expanding_ring: {
    presetId: 'expanding_ring', packId: 'boss_tam_ma_tong_su', displayName: 'Tâm Ma Tông Sư', element: 'fire',
    bossPhase: 2, enragedActive: true, jx1Auras: ['cuong_bao', 'phan_chan'],
    shape: 'expanding_ring', telegraphKind: 'crimson_heavy', skillId: 'tm_tam_ma_diet_the_hoan',
    skillNameKey: 'enemySkills.tm_tam_ma_diet_the_hoan.name', animClip: 'attack_3', radiusPx: 220, innerRadiusPx: 88,
    windupSec: 1.1, totalDurationSec: 3.0, hpRatio: 0.34, ward: 260,
    telegraphAudioId: 'sfx_boss_telegraph_crimson', impactAudioId: 'sfx_boss_heavy_impact',
  },
  phase2_baokhi: {
    presetId: 'phase2_baokhi', packId: 'boss_huyet_cot_ma_quan', displayName: 'Huyết Cốt Ma Quân', element: 'fire',
    bossPhase: 2, enragedActive: true, jx1Auras: ['cuong_bao', 'phan_chan', 'doc_vu'],
    shape: 'circle_aoe', telegraphKind: 'crimson_heavy', skillId: 'boss_phase2_shockwave',
    skillNameKey: 'enemySkills.boss_phase2_shockwave.name', animClip: 'attack_3', radiusPx: 195,
    windupSec: 0.95, totalDurationSec: 3.4, hpRatio: 0.46, ward: 450, includeEliteSidekick: true,
    telegraphAudioId: 'sfx_boss_phase2_baokhi', impactAudioId: 'sfx_boss_heavy_impact',
  },
  boss_volleys: {
    presetId: 'boss_volleys', packId: 'boss_vo_lam_loi_chu', displayName: 'Võ Lâm Lôi Chủ', element: 'metal',
    bossPhase: 2, enragedActive: false, jx1Auras: ['tat_phong', 'phan_chan'],
    skillId: 'gm_kim_dao_lien_hoan', skillNameKey: 'enemySkills.gm_kim_dao_lien_hoan.name', animClip: 'attack_2',
    radiusPx: 240, windupSec: 0.15, totalDurationSec: 2.8, hpRatio: 0.48, ward: 200, includeEliteSidekick: true,
    spawnProjectiles: [
      { skillId: 'gm_kim_dao_lien_hoan', element: 'metal', offsetY: -84, spreadDeg: -22 },
      { skillId: 'gw_doc_long_tram_phong', element: 'wood', offsetY: -56, spreadDeg: -14 },
      { skillId: 'gwa_bich_ba_kiem_khi', element: 'water', offsetY: -28, spreadDeg: -6 },
      { skillId: 'dtb_kim_tien_phi_tieu', element: 'metal', offsetY: 0, spreadDeg: 0 },
      { skillId: 'dtt_chu_tuoc_hoa_vu', element: 'fire', offsetY: 28, spreadDeg: 6 },
      { skillId: 'tm_van_kiem_quy_ma', element: 'fire', offsetY: 56, spreadDeg: 14 },
      { skillId: 'elite_gold_piercing_volley', element: 'earth', offsetY: 84, spreadDeg: 22 },
    ],
    impactAudioId: 'sfx_boss_heavy_impact',
  },
  mob_bolts: {
    presetId: 'mob_bolts', packId: 'boss_van_doc_duoc_vuong', displayName: 'Vạn Độc Dược Vương', element: 'wood',
    bossPhase: 1, enragedActive: false, jx1Auras: ['doc_vu'],
    skillId: 'ddv_van_doc_tieu_vu', skillNameKey: 'enemySkills.ddv_van_doc_tieu_vu.name',
    radiusPx: 220, windupSec: 0.12, totalDurationSec: 2.6, hpRatio: 0.85, ward: 0, includeEliteSidekick: true,
    spawnProjectiles: [
      { skillId: 'cung_thu_luc_lam_ranged_shot', element: 'physical', offsetY: -34, spreadDeg: -6 },
      { skillId: 'am_khi_thu_giang_ho_ranged_shot', element: 'metal', offsetY: 0, spreadDeg: 0 },
      { skillId: 'doc_su_mieu_cuong_ranged_shot', element: 'wood', offsetY: 34, spreadDeg: 6 },
    ],
  },
  defeat_dissolve: {
    presetId: 'defeat_dissolve', packId: 'boss_tu_bao_trang_chu', displayName: 'Tụ Bảo Trang Chủ', element: 'metal',
    bossPhase: 2, enragedActive: false, jx1Auras: ['ho_khang'],
    skillId: 'dtb_hoang_kim_tran_vuc', skillNameKey: 'enemySkills.dtb_hoang_kim_tran_vuc.name',
    radiusPx: 140, windupSec: 0.25, totalDurationSec: 1.8, hpRatio: 0.04, ward: 0,
    triggerDissolveAtSec: 0.25, impactAudioId: 'sfx_boss_defeat_gong',
  },
}

export const BOSS_PREVIEW_PRESET_LIST: readonly Ws3dBossPreviewPresetId[] = [
  'melee_cleave',
  'cone_aoe',
  'thrust_line',
  'projectile_volley',
  'circle_aoe',
  'poison_ground_zone',
  'expanding_ring',
  'phase2_baokhi',
  'boss_volleys',
  'mob_bolts',
  'defeat_dissolve',
]

export class Ws3dBossPreviewDriver {
  private activeConfig: BossPreviewConfig | null = null
  private elapsedSec = 0
  private seq = 0
  private animSeq = 0
  private effectiveWindupSec = 1.0
  private plannedRecoverySec = 0.45
  private animTimeScale = 1
  private bossX = 0
  private bossY = 0
  private aimRad = Math.PI
  private telegraphEmitted = false
  private impactEmitted = false
  private dissolveEmitted = false

  public trigger(
    presetId: Ws3dBossPreviewPresetId,
    player: WorldActorVisualState,
  ): { readonly audioId: string | null } {
    const cfg = BOSS_PREVIEW_CONFIGS[presetId]
    const clipName = cfg.animClip ?? 'attack'
    const sync = resolveEnemyAnimSyncPlan(cfg.packId, clipName, cfg.windupSec, 0.45)
    this.activeConfig = cfg
    this.elapsedSec = 0
    this.animSeq += 1
    this.effectiveWindupSec = cfg.shape ? sync.effectiveWindupSec : cfg.windupSec
    this.plannedRecoverySec = cfg.shape ? sync.plannedRecoverySec : 0.45
    this.animTimeScale = cfg.shape ? sync.animTimeScale : 1
    this.bossX = player.x + 128
    this.bossY = player.y - 6
    this.aimRad = Math.PI
    this.telegraphEmitted = false
    this.impactEmitted = false
    this.dissolveEmitted = false
    return { audioId: cfg.telegraphAudioId ?? null }
  }

  public clear(): void {
    this.activeConfig = null
    this.elapsedSec = 0
  }

  public isActive(): boolean {
    return this.activeConfig !== null
  }

  public step(dtSec: number, _player: WorldActorVisualState): BossPreviewStepResult {
    const cfg = this.activeConfig
    if (!cfg) return { active: false, previewEnemies: [], events: [], projectiles: [], groundZones: [], audioIds: [] }
    this.elapsedSec += Math.max(0, dtSec)
    if (this.elapsedSec >= cfg.totalDurationSec) {
      this.activeConfig = null
      return { active: false, previewEnemies: [], events: [], projectiles: [], groundZones: [], audioIds: [] }
    }

    const isDissolving = cfg.triggerDissolveAtSec !== undefined && this.elapsedSec >= cfg.triggerDissolveAtSec
    const { events, audioIds } = this.collectStepVfxAndAudio(cfg, isDissolving)
    const projectiles = this.buildStepProjectiles(cfg)
    const groundZones = this.buildStepGroundZones(cfg)
    const previewEnemies = this.buildPreviewActors(cfg, isDissolving)
    return { active: true, previewEnemies, events, projectiles, groundZones, audioIds }
  }

  private collectStepVfxAndAudio(
    cfg: BossPreviewConfig,
    isDissolving: boolean,
  ): { readonly events: SkillVfxEvent[]; readonly audioIds: string[] } {
    const events: SkillVfxEvent[] = []
    const audioIds: string[] = []
    if (cfg.shape && !this.telegraphEmitted) {
      this.telegraphEmitted = true
      events.push(this.buildTelegraphEvent(cfg))
    }
    if (!this.impactEmitted && this.elapsedSec >= this.effectiveWindupSec) {
      this.impactEmitted = true
      if (cfg.shape && cfg.shape !== 'projectile_volley') {
        events.push(this.buildImpactBurstEvent(cfg))
      }
      if (cfg.impactAudioId && cfg.triggerDissolveAtSec === undefined) {
        audioIds.push(cfg.impactAudioId)
      }
    }
    if (isDissolving && !this.dissolveEmitted) {
      this.dissolveEmitted = true
      const seq = ++this.seq
      events.push({
        id: `vfx_bdissolve_preview_${seq}`, seq, kind: 'death_dissolve', burstKind: 'boss_defeat_dissolve',
        vfxPackId: null, x: this.bossX, y: this.bossY, rotationRad: 0, radiusPx: 72, worldScale: 1,
        anchorPlane: 'body_25d', verticalOffsetPx: -26, element: cfg.element, delayMs: 0, ttlMs: 560,
      })
      if (cfg.impactAudioId) audioIds.push(cfg.impactAudioId)
    }
    return { events, audioIds }
  }

  private buildTelegraphEvent(cfg: BossPreviewConfig): SkillVfxEvent {
    const seq = ++this.seq
    const prefix = cfg.presetId === 'phase2_baokhi' ? `tele_bphase_${PREVIEW_BOSS_ID}` : `tele_sk_${PREVIEW_BOSS_ID}`
    return {
      id: `${prefix}_${seq}`, seq, kind: 'telegraph',
      burstKind: cfg.telegraphKind === 'crimson_heavy' ? 'enemy_telegraph_crimson' : 'enemy_telegraph_amber',
      vfxPackId: null, x: this.bossX, y: this.bossY, rotationRad: this.aimRad, radiusPx: cfg.radiusPx, worldScale: 1,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: cfg.element, delayMs: 0,
      ttlMs: Math.round(this.effectiveWindupSec * 1000), activeTelegraphKind: cfg.telegraphKind, telegraphShape: cfg.shape,
      ...(cfg.arcAngleDeg !== undefined ? { telegraphArcAngleDeg: cfg.arcAngleDeg } : {}),
      ...(cfg.innerRadiusPx !== undefined ? { telegraphInnerRadiusPx: cfg.innerRadiusPx } : {}),
      telegraphDurationMs: Math.round(this.effectiveWindupSec * 1000),
    }
  }

  private buildImpactBurstEvent(cfg: BossPreviewConfig): SkillVfxEvent {
    const seq = ++this.seq
    const burstKind = cfg.presetId === 'phase2_baokhi'
      ? 'boss_phase2_shockwave'
      : cfg.shape === 'poison_ground_zone'
        ? 'enemy_poison_zone'
        : `enemy_skill_${cfg.telegraphKind ?? 'amber_directional'}`
    return {
      id: `vfx_esk_preview_${seq}`, seq, kind: 'skill_burst', burstKind, vfxPackId: null,
      x: this.bossX, y: this.bossY, rotationRad: this.aimRad, radiusPx: cfg.radiusPx, worldScale: 1,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: cfg.element, delayMs: 0, ttlMs: 560,
      activeTelegraphKind: cfg.telegraphKind, telegraphShape: cfg.shape,
      ...(cfg.arcAngleDeg !== undefined ? { telegraphArcAngleDeg: cfg.arcAngleDeg } : {}),
      ...(cfg.innerRadiusPx !== undefined ? { telegraphInnerRadiusPx: cfg.innerRadiusPx } : {}),
    }
  }

  private buildStepProjectiles(cfg: BossPreviewConfig): WorldProjectileVisualState[] {
    if (!cfg.spawnProjectiles || this.elapsedSec < this.effectiveWindupSec) return []
    const flightSec = this.elapsedSec - this.effectiveWindupSec
    const speedM = px46ToMeters(220)
    const baseWorldAngle = logicalAngleToWorldDir(this.aimRad).worldAngleRad
    return cfg.spawnProjectiles.map((sp, i) => {
      const worldAng = baseWorldAngle + (sp.spreadDeg * Math.PI) / 180
      const dirWx = Math.cos(worldAng)
      const dirWz = Math.sin(worldAng)
      const vel = worldDirToLogicalDeltaPx(dirWx, dirWz, speedM)
      return {
        projectileId: `preview_hproj_${cfg.presetId}_${i}`, ownerId: PREVIEW_BOSS_ID, skillId: sp.skillId,
        x: this.bossX - 18 + vel.dxPx * flightSec, y: this.bossY + sp.offsetY + vel.dyPx * flightSec,
        vx: vel.dxPx, vy: vel.dyPx, rotationRad: worldDirToLogicalAngleRad(dirWx, dirWz), radiusPx: 18, element: sp.element,
      }
    })
  }

  private buildStepGroundZones(cfg: BossPreviewConfig): WorldGroundZoneVisualState[] {
    if (!cfg.spawnGroundZone || this.elapsedSec < this.effectiveWindupSec) return []
    return [{
      zoneId: `preview_hzone_${cfg.presetId}`, ownerId: PREVIEW_BOSS_ID, skillId: cfg.skillId,
      zoneVisualId: 'enemy_poison_zone', x: this.bossX, y: this.bossY, radiusPx: cfg.radiusPx, element: cfg.element,
      remainingSec: Math.max(0.1, cfg.totalDurationSec - this.elapsedSec),
      durationSec: Math.max(0.5, cfg.totalDurationSec - this.effectiveWindupSec),
    }]
  }

  private buildPreviewActors(cfg: BossPreviewConfig, isDissolving: boolean): WorldActorVisualState[] {
    const windingUp = Boolean(cfg.shape) && this.elapsedSec < this.effectiveWindupSec
    const windupPct = windingUp ? Math.min(100, Math.round((this.elapsedSec / Math.max(0.05, this.effectiveWindupSec)) * 100)) : 0
    const pose: WorldActorVisualState['pose'] = isDissolving
      ? 'die'
      : (windingUp || this.elapsedSec < this.effectiveWindupSec + this.plannedRecoverySec ? 'attack' : 'idle')
    const maxHp = 4800
    const telegraphPatch = windingUp
      ? {
          ...(cfg.telegraphKind ? { activeTelegraphKind: cfg.telegraphKind } : {}),
          activeSkillId: cfg.skillId, activeSkillNameKey: cfg.skillNameKey, windupProgressPct: windupPct,
          ...(cfg.shape ? { telegraphShape: cfg.shape, telegraphDurationMs: Math.round(this.effectiveWindupSec * 1000) } : {}),
          ...(cfg.arcAngleDeg !== undefined ? { telegraphArcAngleDeg: cfg.arcAngleDeg } : {}),
          ...(cfg.innerRadiusPx !== undefined ? { telegraphInnerRadiusPx: cfg.innerRadiusPx } : {}),
        }
      : {}
    const clipName = cfg.animClip ?? 'attack'
    const bossActor: WorldActorVisualState = {
      id: PREVIEW_BOSS_ID, kind: 'enemy', templateId: cfg.packId, spritePackId: cfg.packId,
      displayName: cfg.displayName, x: this.bossX, y: this.bossY, facing: 'west', aimAngleRad: this.aimRad, pose,
      hp: isDissolving ? 0 : Math.round(maxHp * cfg.hpRatio), maxHp, mp: 500, maxMp: 500,
      ward: isDissolving ? 0 : cfg.ward, earthArmor: 0, alive: !isDissolving, isResting: false, isMoving: false,
      moveSpeedPxPerSec: 0, isSelectedTarget: false, hitFlashRemainingMs: 0, tier: 'boss', element: cfg.element,
      activeSeals: [], breakGauge: cfg.isBroken ? 0 : 120, maxBreakGauge: 200, isBroken: Boolean(cfg.isBroken),
      bossPhase: cfg.bossPhase, jx1Auras: [...cfg.jx1Auras], enragedActive: cfg.enragedActive,
      ...telegraphPatch,
      ...(pose === 'attack'
        ? { activeAnimClip: clipName, activeAnimSeq: this.animSeq, animTimeScale: this.animTimeScale }
        : {}),
    }
    if (!cfg.includeEliteSidekick) return [bossActor]
    return [bossActor, {
      id: PREVIEW_ELITE_ID, kind: 'enemy', templateId: 'elite_huyet_dao_mon', spritePackId: 'mob_son_tac_bc003',
      displayName: 'Huyết Đao Hộ Pháp', x: this.bossX + 78, y: this.bossY + 34, facing: 'west', aimAngleRad: Math.PI,
      pose: 'idle', hp: 1450, maxHp: 1800, mp: 200, maxMp: 200, ward: 0, earthArmor: 0, alive: true, isResting: false,
      isMoving: false, moveSpeedPxPerSec: 0, isSelectedTarget: false, hitFlashRemainingMs: 0, tier: 'elite',
      element: 'fire', activeSeals: [], breakGauge: 60, maxBreakGauge: 100, isBroken: false,
    }]
  }
}

export function getBossPreviewConfigSummaries(): readonly {
  readonly presetId: Ws3dBossPreviewPresetId
  readonly skillId: string
  readonly skillNameKey: string
}[] {
  return BOSS_PREVIEW_PRESET_LIST.map((presetId) => {
    const cfg = BOSS_PREVIEW_CONFIGS[presetId]
    return { presetId, skillId: cfg.skillId, skillNameKey: cfg.skillNameKey }
  })
}

export function syncLiveTunerPreviewDrivers(input: {
  readonly overrides: Ws3dLiveTunerOverrides
  readonly player: WorldActorVisualState
  readonly heroVisualYawRad: number
  readonly skillPreview: Ws3dSkillPreviewDriver
  readonly bossPreview: Ws3dBossPreviewDriver
  readonly lastSkillSeq: number
  readonly lastBossSeq: number
  readonly clearBossTelegraphs: () => void
  readonly playCombatSfx: (id: string, opts?: { readonly pitch?: number; readonly volume?: number }) => void
}): { readonly nextSkillSeq: number; readonly nextBossSeq: number } {
  let nextSkillSeq = input.lastSkillSeq
  let nextBossSeq = input.lastBossSeq
  const effectiveHeartScrollId =
    resolveEffectiveHeartMethodAura(input.player.heartMethodAura, input.overrides)?.scrollId ?? null
  input.skillPreview.syncEffectiveHeartScrollId(effectiveHeartScrollId)
  input.skillPreview.applyResetOriginSeq(input.overrides.skillPreviewResetOriginSeq ?? 0)
  const reqSkillSeq = input.overrides.skillPreviewTriggerSeq ?? 0
  if (reqSkillSeq > nextSkillSeq && input.overrides.skillPreviewSkillId) {
    nextSkillSeq = reqSkillSeq
    const coreAimRad = Math.PI * 0.5 - input.heroVisualYawRad
    const { audioId, audioPitch, audioVolume } = input.skillPreview.trigger(
      input.overrides.skillPreviewSkillId,
      input.overrides.skillPreviewMode ?? 'auto',
      input.player,
      Math.abs(Math.cos(coreAimRad)) < 0.2 ? 0.12 : coreAimRad,
      effectiveHeartScrollId,
    )
    if (audioId) input.playCombatSfx(audioId, { pitch: audioPitch, volume: audioVolume })
  } else if (reqSkillSeq === 0 && nextSkillSeq !== 0) {
    nextSkillSeq = 0
    input.skillPreview.clear()
  }
  const reqBossSeq = input.overrides.bossPreviewTriggerSeq ?? 0
  if (reqBossSeq > nextBossSeq && input.overrides.bossPreviewPresetId) {
    nextBossSeq = reqBossSeq
    input.clearBossTelegraphs()
    const { audioId } = input.bossPreview.trigger(input.overrides.bossPreviewPresetId, input.player)
    if (audioId) input.playCombatSfx(audioId)
  } else if (reqBossSeq === 0 && nextBossSeq !== 0) {
    nextBossSeq = 0
    input.bossPreview.clear()
    input.clearBossTelegraphs()
  }
  return { nextSkillSeq, nextBossSeq }
}
