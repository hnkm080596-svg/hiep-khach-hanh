// Boss visual scale presence helper (boosting humanoid bosses < 2.0m to ~2.12m-2.22m without
// shrinking >= 2.0m beasts) and missing-'die' clip 0.55s HD-2D hit-flash + pixel alpha dissolve controller.

import type { CompassDirection } from '@/core/foundation/spatial25d'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import type { HeroDissolveFrameState } from './ws3dPlayerDissolve'

export const DORMANT_BOSS_PACK_ID = 'boss_cu_mang_yeu_vuong'
export const BOSS_DEFEAT_DISSOLVE_DURATION_SEC = 0.55
const BOSS_DISSOLVE_FLASH_PHASE_SEC = 0.11
const BOSS_DISSOLVE_RIM_CORE_HEX = 0xfff0d4
const BOSS_DISSOLVE_RIM_GLOW_HEX = 0xff3b58

// Canonical humanoid boss scale boosts targeting 2.12m-2.22m world height (from rig2d manifest heights).
// Existing >= 2.0m beasts (boss_tu_tuong_co_ton 2.37m) and dormant boss_cu_mang_yeu_vuong stay at 1.0.
const BOSS_VISUAL_SCALE_BY_PACK: Readonly<Record<string, number>> = {
  boss_huyet_cot_ma_quan: 1.42, // 1.55m -> 2.20m
  boss_vo_lam_loi_chu: 1.38, // 1.55m -> 2.14m
  boss_xich_thiet_lo_chu: 1.38, // 1.55m -> 2.14m
  boss_tu_bao_trang_chu: 1.33, // 1.5956m -> 2.12m
  boss_gold_water: 1.33, // 1.5956m -> 2.12m
  boss_gold_metal: 1.32, // 1.6412m -> 2.17m
  boss_tam_ma_tong_su: 1.27, // 1.7324m -> 2.20m
  boss_gold_fire: 1.26, // 1.7324m -> 2.18m
  boss_ho_kinh_kim_cang: 1.22, // 1.8235m -> 2.22m
  boss_van_doc_duoc_vuong: 1.18, // 1.8235m -> 2.15m
  boss_gold_wood: 1.15, // 1.8691m -> 2.15m
  boss_gold_earth: 1.13, // 1.9603m -> 2.21m
}

// Four canonical bosses verified in public/assets/ws3d/rig2d/manifest.json without baked 'die' clips.
export const BOSS_PACKS_MISSING_DIE_CLIP: ReadonlySet<string> = new Set([
  'boss_gold_metal',
  'boss_gold_earth',
  'boss_tu_bao_trang_chu',
  'boss_van_doc_duoc_vuong',
])

export function resolveBossVisualScale(
  packId: string,
  tier: WorldActorVisualState['tier'],
  loadedHeightM?: number | null,
): number {
  if (tier !== 'boss' || packId === DORMANT_BOSS_PACK_ID) return 1
  const explicit = BOSS_VISUAL_SCALE_BY_PACK[packId]
  if (explicit !== undefined) return explicit
  if (typeof loadedHeightM === 'number' && Number.isFinite(loadedHeightM) && loadedHeightM > 0.4 && loadedHeightM < 2.0) {
    return Math.max(1, Math.min(1.45, 2.15 / loadedHeightM))
  }
  return 1
}

export function isBossMissingDieClip(
  packId: string,
  tier: WorldActorVisualState['tier'],
  hasBakedDieClip?: boolean | null,
): boolean {
  if (tier !== 'boss' || packId === DORMANT_BOSS_PACK_ID) return false
  if (hasBakedDieClip === false) return true
  if (hasBakedDieClip === true) return false
  return BOSS_PACKS_MISSING_DIE_CLIP.has(packId)
}

export interface BossDissolveEvalResult {
  readonly dissolve: HeroDissolveFrameState
  readonly hitFlashRemainingMs: number
  readonly opacity: number
  readonly finished: boolean
}

export function evaluateBossMissingDieDissolve(elapsedSec: number): BossDissolveEvalResult {
  const t = Math.max(0, elapsedSec)
  // Rig2D dissolve shader discards pixels where local cell V > uDissolveCutV:
  // cutV >= 1.0 keeps full sprite visible; peeling crown -> feet sweeps cutV from 1.0 -> 0.0.
  if (t >= BOSS_DEFEAT_DISSOLVE_DURATION_SEC) {
    return {
      dissolve: {
        phase: 'hidden_locked',
        active: true,
        mode: 1,
        cutV: -0.05,
        timeSec: t,
        elapsedMs: Math.round(t * 1000),
        flash: 0,
        rimCoreHex: BOSS_DISSOLVE_RIM_CORE_HEX,
        rimGlowHex: BOSS_DISSOLVE_RIM_GLOW_HEX,
        jitterPx: 0,
        hidden: true,
      },
      hitFlashRemainingMs: 0,
      opacity: 0,
      finished: true,
    }
  }
  if (t < BOSS_DISSOLVE_FLASH_PHASE_SEC) {
    const p = t / BOSS_DISSOLVE_FLASH_PHASE_SEC
    return {
      dissolve: {
        phase: 'peeling',
        active: true,
        mode: 1,
        cutV: 1.05,
        timeSec: t,
        elapsedMs: Math.round(t * 1000),
        flash: 1 - p * 0.25,
        rimCoreHex: BOSS_DISSOLVE_RIM_CORE_HEX,
        rimGlowHex: BOSS_DISSOLVE_RIM_GLOW_HEX,
        jitterPx: Math.sin(t * 95) * 1.6,
        hidden: false,
      },
      hitFlashRemainingMs: Math.round((1 - p * 0.35) * 110),
      opacity: 1,
      finished: false,
    }
  }
  const dp = Math.min(1, (t - BOSS_DISSOLVE_FLASH_PHASE_SEC) / (BOSS_DEFEAT_DISSOLVE_DURATION_SEC - BOSS_DISSOLVE_FLASH_PHASE_SEC))
  const eased = dp * dp * (3 - 2 * dp)
  return {
    dissolve: {
      phase: 'peeling',
      active: true,
      mode: 1,
      cutV: 1.0 - eased * 1.04,
      timeSec: t,
      elapsedMs: Math.round(t * 1000),
      flash: Math.max(0, (1 - dp) * 0.55),
      rimCoreHex: BOSS_DISSOLVE_RIM_CORE_HEX,
      rimGlowHex: BOSS_DISSOLVE_RIM_GLOW_HEX,
      jitterPx: (1 - dp) * Math.sin(t * 70) * 0.9,
      hidden: false,
    },
    hitFlashRemainingMs: Math.round(Math.max(0, (1 - dp * 2) * 85)),
    opacity: Math.max(0.05, 1 - eased * 0.88),
    finished: false,
  }
}

export interface BossDissolveRecord {
  readonly enemyId: string
  readonly packId: string
  readonly visualScale: number
  readonly facing: CompassDirection
  readonly aimAngleRad: number | null
  elapsedSec: number
  vfxNotified: boolean
}

export class Ws3dBossDissolveTracker {
  private readonly records = new Map<string, BossDissolveRecord>()
  private readonly trackedBossMeta = new Map<
    string,
    {
      readonly packId: string
      readonly tier: WorldActorVisualState['tier']
      readonly visualScale: number
      readonly facing: CompassDirection
      readonly aimAngleRad: number | null
      readonly missingDie: boolean
    }
  >()

  public trackAliveEnemy(
    enemy: WorldActorVisualState,
    packId: string,
    visualScale: number,
    missingDie: boolean,
  ): void {
    if (enemy.tier !== 'boss') return
    if (enemy.alive && enemy.pose !== 'die') {
      this.records.delete(enemy.id)
      this.trackedBossMeta.set(enemy.id, {
        packId,
        tier: enemy.tier,
        visualScale,
        facing: enemy.facing,
        aimAngleRad: typeof enemy.aimAngleRad === 'number' ? enemy.aimAngleRad : null,
        missingDie,
      })
    }
  }

  public stepInListDeadBoss(
    enemy: WorldActorVisualState,
    packId: string,
    visualScale: number,
    missingDie: boolean,
    dtSec: number,
  ): { readonly evalResult: BossDissolveEvalResult; readonly justStarted: boolean } | null {
    if (!missingDie || (enemy.alive && enemy.pose !== 'die')) return null
    let rec = this.records.get(enemy.id)
    let justStarted = false
    if (!rec) {
      rec = {
        enemyId: enemy.id,
        packId,
        visualScale,
        facing: enemy.facing,
        aimAngleRad: typeof enemy.aimAngleRad === 'number' ? enemy.aimAngleRad : null,
        elapsedSec: 0,
        vfxNotified: true,
      }
      this.records.set(enemy.id, rec)
      justStarted = true
    } else {
      rec.elapsedSec += Math.max(0, dtSec)
    }
    return { evalResult: evaluateBossMissingDieDissolve(rec.elapsedSec), justStarted }
  }

  public tryBeginVanishedBossDissolve(enemyId: string): BossDissolveRecord | null {
    const existing = this.records.get(enemyId)
    if (existing) return existing
    const meta = this.trackedBossMeta.get(enemyId)
    if (!meta || !meta.missingDie) return null
    const rec: BossDissolveRecord = {
      enemyId,
      packId: meta.packId,
      visualScale: meta.visualScale,
      facing: meta.facing,
      aimAngleRad: meta.aimAngleRad,
      elapsedSec: 0,
      vfxNotified: false,
    }
    this.records.set(enemyId, rec)
    this.trackedBossMeta.delete(enemyId)
    return rec
  }

  public advanceVanishedRecord(rec: BossDissolveRecord, dtSec: number): BossDissolveEvalResult {
    rec.elapsedSec += Math.max(0, dtSec)
    return evaluateBossMissingDieDissolve(rec.elapsedSec)
  }

  public remove(enemyId: string): void {
    this.records.delete(enemyId)
    this.trackedBossMeta.delete(enemyId)
  }

  public clearAll(): void {
    this.records.clear()
    this.trackedBossMeta.clear()
  }

  public getActiveCount(): number {
    return this.records.size
  }
}
