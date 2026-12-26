// Sect quest world adapter: resolve the current objective from the registered definition,
// never trust a UI-supplied target, count or world position.
import { routeForProgress } from '../sect/sectQuestRoute'
import { getWorldZoneOrM3Catalog } from '../../data/world/giaHungTownCatalog'
import { getIncenseShrineById } from '../../data/world/incenseShrineCatalog'
import type { WorldSlice } from '../contracts/saveSlices'
import type { WuxiaContentSlice } from '../contracts/wuxiaContent'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { getSectBranchRanks } from '../sect/sectLifecycleHelpers'
import type { SectQuestDef, SectQuestGuidanceTarget, SectQuestStepDef } from '../sect/SectQuestContracts'
import { advanceWuxiaQuestProgress } from '../quest/WuxiaQuestSystem'
import { checkSectQuestAcceptEligibility } from '../quest/SectQuestEvaluator'
import type { RewardApplicationContext } from '../quest/WuxiaRewardApplier'

type ActiveQuest = WuxiaContentSlice['activeQuests'][number]
export interface SectQuestWorldEntry {
  readonly def: SectQuestDef
  readonly guidance: SectQuestGuidanceTarget
  readonly nearby: boolean
  readonly action: 'accept' | 'claim' | 'interact' | 'combat' | 'locked'
  readonly lockReason?: string
}

function npcGuidance(def: SectQuestDef, npcId: string, registry: MartialSectRegistry, turnIn: boolean): SectQuestGuidanceTarget {
  const hub = registry.get(def.sectId)?.identity.hubZoneId ?? def.steps[0]!.guidance.zoneId
  // Givers can be on a relay outside the sect; all turn-ins are in the sect hub.
  const zoneId = turnIn ? hub : (def.steps.find((s) => s.guidance.targetKind === 'npc' && s.guidance.targetId === npcId)?.guidance.zoneId ?? hub)
  const npc = getWorldZoneOrM3Catalog(zoneId)?.npcPlacements?.find((n) => n.npcId === npcId)
  return { zoneId, targetKind: 'npc', targetId: npcId, ...(npc ? { fallbackPosition: npc.position } : {}) }
}

function resolveSectQuestWorldGuidance(def: SectQuestDef, active: ActiveQuest | undefined, registry: MartialSectRegistry): SectQuestGuidanceTarget {
  if (!active || active.readyToClaim) return npcGuidance(def, active ? def.turnInNpcId : def.giverNpcId, registry, !!active)
  const step = routeForProgress(def, active).steps[active.currentStepIndex ?? 0]
  if (!step) return npcGuidance(def, def.turnInNpcId, registry, true)
  return step.guidance
}

function isNearSectQuestWorldTarget(world: WorldSlice, target: SectQuestGuidanceTarget): boolean {
  if (world.currentZoneId !== target.zoneId) return false
  const zone = getWorldZoneOrM3Catalog(target.zoneId)
  if (!zone) return false
  const placement = target.targetKind === 'npc' ? zone.npcPlacements?.find((n) => n.npcId === target.targetId)
    : target.targetKind === 'landmark' ? zone.landmarks?.find((n) => n.landmarkId === target.targetId)
      : target.targetKind === 'shrine' ? getIncenseShrineById(target.targetId) : undefined
  const point = placement?.position ?? (target.targetKind === 'formation_arena' ? target.fallbackPosition : undefined)
  if (!point || !Number.isFinite(world.position.x) || !Number.isFinite(world.position.y)) return false
  return Math.hypot(world.position.x - point.x, world.position.y - point.y) <= Math.max(120, placement?.interactRadiusPx ?? 155)
}

export function currentSectQuestStep(def: SectQuestDef, active: ActiveQuest | undefined): SectQuestStepDef | undefined {
  if (!active || active.readyToClaim) return undefined
  return routeForProgress(def, active).steps[active.currentStepIndex ?? 0]
}

export function listSectQuestWorldEntries(ctx: RewardApplicationContext, world: WorldSlice): readonly SectQuestWorldEntry[] {
  const registry = ctx.sectRegistry
  if (!registry) return []
  const activeSect = ctx.sectSlice?.activeSectId ?? null
  const mod = activeSect ? registry.get(activeSect) : undefined
  const rankIndex = mod && activeSect
    ? Math.max(0, getSectBranchRanks(mod, ctx.sectSlice?.sectStateById[activeSect]).findIndex(r => r.rankId === ctx.sectSlice?.rankId))
    : -1
  const order = (action: SectQuestWorldEntry['action']) => action === 'locked' ? 2 : action === 'accept' ? 1 : 0
  return registry.listSectQuests().flatMap((registered): SectQuestWorldEntry[] => {
    const active = ctx.wuxiaSlice.activeQuests.find((q) => q.questId === registered.questId)
    const def = routeForProgress(registered, active)
    const reason = active ? null : checkSectQuestAcceptEligibility({ def, nowMs: ctx.nowMs, rewardCtx: ctx, activeSectId: activeSect })
    if (reason) {
      // Preview only the immediate promotion and the opening chapter of a realm-gated manual
      // chain within one rank of eligibility. Never surface claimed quests or other sects.
      const minRank = def.unlockPredicate.minRankIndex
      const nextTrial = def.pillar === 'rank_trial' && minRank === rankIndex
      const upcomingManual = def.pillar === 'secret_manual' && def.requiredRealmId && minRank !== undefined && rankIndex >= minRank - 1
      if (activeSect !== def.sectId || reason === 'quest_already_claimed' || (!nextTrial && !upcomingManual)) return []
      return [{ def, guidance: resolveSectQuestWorldGuidance(def, undefined, registry), nearby: false, action: 'locked', lockReason: reason }]
    }
    const guidance = resolveSectQuestWorldGuidance(def, active, registry)
    const step = currentSectQuestStep(def, active)
    const action = !active ? 'accept' : active.readyToClaim ? 'claim' :
      step?.objectiveKind === 'defeat_spawn' || step?.objectiveKind === 'complete_gathering_or_craft' ? 'combat' : 'interact'
    return [{ def, guidance, nearby: isNearSectQuestWorldTarget(world, guidance), action }]
  }).sort((a, b) => order(a.action) - order(b.action) || a.def.sortOrder - b.def.sortOrder)
}

type WorldQuestCommand =
  | { readonly kind: 'quest_interact'; readonly questId: string; readonly stepId: string; readonly choiceId?: string }
  | { readonly kind: 'quest_accept' | 'quest_claim' | 'quest_select_branch' | 'quest_advance'; readonly questId: string }
type QuestWorldResult = { readonly ok: boolean; readonly reason?: string; readonly details?: Record<string, unknown> }

function interactSectQuestStep(cmd: Extract<WorldQuestCommand, { kind: 'quest_interact' }>, step: SectQuestStepDef | undefined, ctx: RewardApplicationContext): QuestWorldResult {
  if (!step || step.stepId !== cmd.stepId) return { ok: false, reason: 'quest_step_changed' }
  if (!['talk_npc', 'interact_shrine', 'interact_world_landmark', 'submit_materials', 'reach_sect_state'].includes(step.objectiveKind)) {
    return { ok: false, reason: 'quest_world_action_required' }
  }
  const result = advanceWuxiaQuestProgress({ wuxiaSlice: ctx.wuxiaSlice, questId: cmd.questId, delta: step.objectiveKind === 'submit_materials' ? step.targetCount : 1, branchId: cmd.choiceId, rewardCtx: ctx })
  return { ok: result.ok, reason: result.reason, details: { ...result } }
}

export function handleSectQuestWorldCommand(cmd: WorldQuestCommand, world: WorldSlice, ctx: RewardApplicationContext): QuestWorldResult | null {
  const registry = ctx.sectRegistry
  const sectDef = registry?.findSectQuest(cmd.questId)
  if (sectDef && registry) {
    const active = ctx.wuxiaSlice.activeQuests.find((q) => q.questId === cmd.questId)
    const step = currentSectQuestStep(sectDef, active)
    if (cmd.kind === 'quest_advance') return { ok: false, reason: 'quest_world_action_required' }
    if (cmd.kind !== 'quest_select_branch') {
      const guidance = resolveSectQuestWorldGuidance(sectDef, cmd.kind === 'quest_accept' ? undefined : active, registry)
      if (!isNearSectQuestWorldTarget(world, guidance)) return { ok: false, reason: 'quest_target_out_of_range' }
    }
    if (cmd.kind === 'quest_interact') {
      return interactSectQuestStep(cmd, step, ctx)
    }
    if (cmd.kind === 'quest_select_branch' && step?.objectiveKind !== 'defeat_spawn') return { ok: false, reason: 'quest_world_action_required' }
  }
  if (cmd.kind === 'quest_interact') return { ok: false, reason: 'unknown_quest' }
  return null
}

export function routeSectQuestTrialCommand(input: {
  readonly cmd: WorldQuestCommand
  readonly world: WorldSlice
  readonly wuxia?: WuxiaContentSlice
  readonly registry: MartialSectRegistry
  readonly activeSectId: string | null
  readonly combatLocked: boolean
  readonly startSpar: (targetId: string) => QuestWorldResult
  readonly startFormation: (targetId: string) => QuestWorldResult
}): QuestWorldResult | null {
  const { cmd, registry } = input
  const def = registry.findSectQuest(cmd.questId)
  if (!def) return null
  if (cmd.kind !== 'quest_select_branch' && input.combatLocked) return { ok: false, reason: 'locked_in_combat' }
  if (cmd.kind !== 'quest_interact') return null
  const step = currentSectQuestStep(def, input.wuxia?.activeQuests.find((q) => q.questId === cmd.questId))
  if (step?.stepId !== cmd.stepId || (step.objectiveKind !== 'spar_npc' && step.objectiveKind !== 'clear_exit_formation')) return null
  if (def.unlockPredicate.requireNoActiveSect ? input.activeSectId !== null : input.activeSectId !== def.sectId) return { ok: false, reason: 'sect_requirement_unmet' }
  if (!isNearSectQuestWorldTarget(input.world, step.guidance)) return { ok: false, reason: 'quest_target_out_of_range' }
  const r = step.objectiveKind === 'spar_npc' ? input.startSpar(step.targetId) : input.startFormation(step.targetId)
  return { ok: r.ok, reason: r.reason, details: r.ok ? { trialStarted: true } : undefined }
}

export class SectQuestSparTracker {
  private pending: { npcId: string; opponentId: string; zoneId: string } | null = null
  get active(): boolean { return this.pending !== null }
  reset(): void { this.pending = null }
  start(npcId: string, opponentId: string, zoneId: string): void { this.pending = { npcId, opponentId, zoneId } }
  settle(winner: 'player' | 'npc', actorId: string, zoneId: string): string | null {
    const pending = this.pending
    this.reset()
    return winner === 'player' && pending && actorId === pending.opponentId && zoneId === pending.zoneId ? pending.npcId : null
  }
}
