// Canonical baked attack-clip timing table and pure animation-to-telegraph
// sync planner for all 14 Bosses, 3 Elites, 2 Formations, and 23 Normal Mobs.
// Kept 1:1 with public/assets/ws3d/rig2d/sheets/{boss,mob}_*.sheet.json via
// WorldBossAnimSync.test.ts disk-parity enforcement.

export const ENEMY_ANIM_SYNC_MIN_TIME_SCALE = 0.35
export const ENEMY_ANIM_SYNC_MAX_TIME_SCALE = 3.5
const ENEMY_ANIM_SYNC_MIN_WINDUP_SEC = 0.25
const ENEMY_ANIM_SYNC_MIN_RECOVERY_SEC = 0.22
const ENEMY_ANIM_SYNC_MAX_RECOVERY_SEC = 0.85

export interface EnemyBakedAttackClipMeta {
  readonly durationSec: number
  readonly contactRatio: number
}

export interface EnemyAnimSyncPlan {
  readonly animTimeScale: number
  readonly effectiveWindupSec: number
  readonly plannedRecoverySec: number
  readonly hasBakedClip: boolean
}

const STD = 0.64

function clip(durationSec: number, contactRatio = STD): EnemyBakedAttackClipMeta {
  return { durationSec, contactRatio }
}

export const ENEMY_BAKED_ANIM_CLIPS: Readonly<
  Record<string, Readonly<Record<string, EnemyBakedAttackClipMeta>>>
> = {
  // 14 Bosses (13 canonical live bosses + boss_cu_mang_yeu_vuong)
  boss_cu_mang_yeu_vuong: { attack: clip(1.875), attack_2: clip(1.5) },
  boss_gold_earth: { attack: clip(0.7) },
  boss_gold_fire: { attack: clip(1.3) },
  boss_gold_metal: { attack: clip(0.8) },
  boss_gold_water: { attack: clip(0.6) },
  boss_gold_wood: { attack: clip(0.8), attack_2: clip(0.6), attack_3: clip(5.2, 0.55) },
  boss_ho_kinh_kim_cang: { attack: clip(0.8) },
  boss_huyet_cot_ma_quan: { attack: clip(0.6), attack_2: clip(1.0), attack_3: clip(1.5, 0.58) },
  boss_tam_ma_tong_su: { attack: clip(1.3), attack_2: clip(0.9), attack_3: clip(1.875, 0.57) },
  boss_tu_bao_trang_chu: { attack: clip(1.1), attack_2: clip(1.2) },
  boss_tu_tuong_co_ton: { attack: clip(0.6) },
  boss_van_doc_duoc_vuong: { attack: clip(1.25) },
  boss_vo_lam_loi_chu: { attack: clip(0.7), attack_2: clip(1.6), attack_3: clip(2.3, 0.56) },
  boss_xich_thiet_lo_chu: { attack: clip(1.0) },

  // 3 Elites
  mob_tinh_anh_doc_vu: { attack: clip(0.6), attack_2: clip(0.6) },
  mob_tinh_anh_tat_phong: { attack: clip(0.6) },
  mob_tinh_anh_thiet_huyet: { attack: clip(0.8), attack_2: clip(0.6) },

  // 2 Sect Exit Formations
  mob_dong_nhan_la_han: { attack: clip(0.6) },
  mob_vo_dang_that_tiet: { attack: clip(0.7) },

  // 23 Normal Mobs
  mob_am_khi_thu_giang_ho: { attack: clip(0.9) },
  mob_co_lo_ho_ve: { attack: clip(0.6) },
  mob_cung_thu_luc_lam: { attack: clip(1.2) },
  mob_da_lang: { attack: clip(0.6) },
  mob_da_tru: { attack: clip(0.8) },
  mob_da_vien: { attack: clip(0.6), attack_2: clip(0.9), attack_3: clip(1.4, 0.58) },
  mob_dao_khach_giang_ho: { attack: clip(0.6) },
  mob_doc_hiet: { attack: clip(1.0), attack_2: clip(1.1) },
  mob_doc_su_mieu_cuong: { attack: clip(0.6), attack_2: clip(0.6), attack_3: clip(0.6) },
  mob_doc_thu: { attack: clip(0.75) },
  mob_doc_xa: { attack: clip(0.5) },
  mob_hac_bao: { attack: clip(1.0) },
  mob_hac_hung: { attack: clip(1.0), attack_2: clip(1.3) },
  mob_hac_phong_nu: { attack: clip(1.0) },
  mob_kim_thiem: { attack: clip(0.6), attack_2: clip(1.5) },
  mob_lang_hac_bach_be0104: { attack: clip(0.8) },
  mob_lang_xam_be0107: { attack: clip(0.8) },
  mob_manh_ho: { attack: clip(0.8) },
  mob_moc_nhan_za001: { attack: clip(0.9), attack_2: clip(0.8) },
  mob_son_tac_bc003: { attack: clip(0.6) },
  mob_ta_giao_do: { attack: clip(0.8) },
  mob_thuong_khach_quan_dao: { attack: clip(0.9) },
  mob_vo_tac_son_lam: { attack: clip(0.8) },
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000
}

export function lookupEnemyBakedAttackClip(
  spritePackId: string | undefined,
  clipName: string | undefined,
): EnemyBakedAttackClipMeta | null {
  if (!spritePackId) return null
  const pack = ENEMY_BAKED_ANIM_CLIPS[spritePackId]
  if (!pack) return null
  const key = clipName && clipName.length > 0 ? clipName : 'attack'
  return pack[key] ?? pack.attack ?? null
}

export function resolveEnemyAnimSyncPlan(
  spritePackId: string | undefined,
  clipName: string | undefined,
  desiredWindupSec: number,
  fallbackRecoverySec = 0.35,
): EnemyAnimSyncPlan {
  const safeDesired = Math.max(
    ENEMY_ANIM_SYNC_MIN_WINDUP_SEC,
    Number.isFinite(desiredWindupSec) ? desiredWindupSec : 0.75,
  )
  const safeFallbackRec = Math.max(
    ENEMY_ANIM_SYNC_MIN_RECOVERY_SEC,
    Math.min(
      ENEMY_ANIM_SYNC_MAX_RECOVERY_SEC,
      Number.isFinite(fallbackRecoverySec) ? fallbackRecoverySec : 0.35,
    ),
  )
  const meta = lookupEnemyBakedAttackClip(spritePackId, clipName)
  if (!meta || meta.durationSec <= 0) {
    return {
      animTimeScale: 1,
      effectiveWindupSec: round3(safeDesired),
      plannedRecoverySec: round3(safeFallbackRec),
      hasBakedClip: false,
    }
  }
  const clipContactSec = meta.durationSec * meta.contactRatio
  const clipTailSec = Math.max(0.05, meta.durationSec * (1 - meta.contactRatio))
  const rawScale = clipContactSec / safeDesired
  const animTimeScale = round3(
    Math.max(ENEMY_ANIM_SYNC_MIN_TIME_SCALE, Math.min(ENEMY_ANIM_SYNC_MAX_TIME_SCALE, rawScale)),
  )
  const effectiveWindupSec = round3(clipContactSec / animTimeScale)
  const plannedRecoverySec = round3(
    Math.max(
      ENEMY_ANIM_SYNC_MIN_RECOVERY_SEC,
      Math.min(ENEMY_ANIM_SYNC_MAX_RECOVERY_SEC, clipTailSec / animTimeScale),
    ),
  )
  return {
    animTimeScale,
    effectiveWindupSec,
    plannedRecoverySec,
    hasBakedClip: true,
  }
}
