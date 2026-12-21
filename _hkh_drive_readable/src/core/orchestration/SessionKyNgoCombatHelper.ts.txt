// Pure orchestration helper for Ky Ngo live combat trials (Wave 6C #4B, Wave 6D #5A, Wave 6F #8C, Wave 6G #9D Boss Duel).
// Extracted from SessionWorldActivityActions to keep both files well under 700 LOC and low cognitive complexity.

import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { WorldPoint } from '../foundation/spatial25d'
import {
  BAC_MINH_SAT_TRAN_TAG,
  buildKyNgo9dBossSpec,
  buildKyNgoAmbushWaveSpecs,
  getKyNgoStepDef,
  KY_NGO_4B_AMBUSH_TAG,
  KY_NGO_5A_AMBUSH_TAG,
  KY_NGO_9D_BOSS_TAG,
  type KyNgoCombatTrialHelper,
  type KyNgoCombatTrialSettlement,
  type KyNgoCombatTrialSnapshot,
} from '../ky-ngo'
import type { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'

const KY_NGO_9D_ENGAGED_GRACE_MS = 300_000
const KY_NGO_DEFAULT_ENGAGED_GRACE_MS = 180_000
// Dao Hiep Khach North Summit ends where Mid-Plateau safeRect starts (y >= 1120).
const DHK_SUMMIT_FLEE_SAFE_Y = 1120
const DHK_SUMMIT_MAX_LEASH_PX = 760

export function startSessionKyNgoCombatTrial(input: {
  readonly choiceId: string
  readonly slices: SaveV1SlicesBundle
  readonly nowMs: number
  readonly trial: KyNgoCombatTrialHelper
  readonly combatRuntime?: WorldCombatRuntime
}): { readonly ok: boolean; readonly reason?: string; readonly state?: KyNgoCombatTrialSnapshot } {
  const kyNgo = input.slices.wuxiaContent?.kyNgoV1
  const spawn = kyNgo?.activeSpawn
  if (!spawn) return { ok: false, reason: 'no_active_spawn' }
  const step = getKyNgoStepDef(spawn.stepId)
  const choice = step?.choices.find((c) => c.choiceId === input.choiceId)
  const isSatTran = Boolean(step && choice && step.interactionMode === 'sat_tran_8c' && choice.startsSatTran8c)
  const isBossDuel9d = Boolean(step && choice && step.interactionMode === 'boss_duel_9d' && choice.startsCombatWaveTag)
  const isAmbush = Boolean(step && choice && step.interactionMode === 'combat_wave' && choice.startsCombatWaveTag)
  if (!step || !choice || (!isSatTran && !isBossDuel9d && !isAmbush)) {
    return { ok: false, reason: 'not_combat_wave_choice' }
  }
  if ((isSatTran || isBossDuel9d) && !step.requiredPrevStepIds.every((id) => kyNgo.completedStepIds.includes(id))) {
    return { ok: false, reason: 'chained_prereq_unmet' }
  }
  if ((isSatTran || isBossDuel9d) && input.slices.world.currentZoneId !== spawn.zoneId) {
    return { ok: false, reason: 'wrong_zone' }
  }
  if (input.trial.isActive()) return { ok: false, reason: 'combat_trial_already_active' }

  const zoneId = input.slices.world.currentZoneId
  const graceMs = isBossDuel9d ? KY_NGO_9D_ENGAGED_GRACE_MS : KY_NGO_DEFAULT_ENGAGED_GRACE_MS
  kyNgo.activeSpawn = { ...spawn, engaged: true, expiresAtMs: Math.max(spawn.expiresAtMs, input.nowMs + graceMs) }

  if (isSatTran) {
    input.combatRuntime?.startBacMinhSatTran({
      spawnId: spawn.spawnId, choiceId: input.choiceId, zoneId, center: spawn.position, nowMs: input.nowMs,
    })
    const state = input.trial.startTrial({
      spawn, choiceId: input.choiceId, dynamicTag: BAC_MINH_SAT_TRAN_TAG, zoneId, specs: [], nowMs: input.nowMs,
    })
    input.combatRuntime?.pushActivityCallout('kyNgo.callouts.kn08cSatTranStart', 'water')
    return { ok: true, state }
  }

  if (isBossDuel9d) {
    const bossSpec = buildKyNgo9dBossSpec({
      spawn, zoneId, anchorPos: spawn.position, playerRealmId: input.slices.player.realmId, dynamicTag: KY_NGO_9D_BOSS_TAG,
    })
    input.combatRuntime?.spawnDynamicEncounterWave([bossSpec], input.nowMs)
    const state = input.trial.startTrial({
      spawn, choiceId: input.choiceId, dynamicTag: KY_NGO_9D_BOSS_TAG, zoneId, specs: [bossSpec], nowMs: input.nowMs,
    })
    input.combatRuntime?.pushActivityCallout('kyNgo.callouts.kn09dDuelStart', 'metal')
    return { ok: true, state }
  }

  const dynamicTag = choice.startsCombatWaveTag || KY_NGO_4B_AMBUSH_TAG
  const specs = buildKyNgoAmbushWaveSpecs({
    spawn, zoneId, anchorPos: spawn.position, playerRealmId: input.slices.player.realmId, dynamicTag,
  })
  input.combatRuntime?.spawnDynamicEncounterWave(specs, input.nowMs)
  const state = input.trial.startTrial({
    spawn, choiceId: input.choiceId, dynamicTag, zoneId, specs, nowMs: input.nowMs,
  })
  input.combatRuntime?.pushActivityCallout(
    dynamicTag === KY_NGO_5A_AMBUSH_TAG ? 'kyNgo.callouts.kn05aAmbush' : 'kyNgo.callouts.kn04bAmbush',
    'metal',
  )
  return { ok: true, state }
}

export function resolveKyNgoTrialVictoryCalloutKey(dynamicTag: string): string {
  if (dynamicTag === BAC_MINH_SAT_TRAN_TAG) return 'kyNgo.callouts.kn08cSatTranVictory'
  if (dynamicTag === KY_NGO_9D_BOSS_TAG) return 'kyNgo.callouts.kn09dVictory'
  if (dynamicTag === KY_NGO_5A_AMBUSH_TAG) return 'kyNgo.callouts.kn05aVictory'
  return 'kyNgo.callouts.kn04bVictory'
}

export function checkKyNgoSummitFleeSettlement(input: {
  readonly trial: KyNgoCombatTrialHelper
  readonly slices: SaveV1SlicesBundle
  readonly playerPos: WorldPoint
  readonly nowMs: number
}): KyNgoCombatTrialSettlement | null {
  if (input.trial.getActiveDynamicTag() !== KY_NGO_9D_BOSS_TAG) return null
  const spawn = input.slices.wuxiaContent?.kyNgoV1?.activeSpawn
  if (input.slices.world.currentZoneId !== 'dao_hiep_khach') {
    return input.trial.recordFledTrial(input.nowMs)
  }
  const anchor = spawn?.position ?? { x: 2898, y: 684 }
  const dist = Math.hypot(input.playerPos.x - anchor.x, input.playerPos.y - anchor.y)
  if (input.playerPos.y >= DHK_SUMMIT_FLEE_SAFE_Y || dist > DHK_SUMMIT_MAX_LEASH_PX) {
    return input.trial.recordFledTrial(input.nowMs)
  }
  return null
}
