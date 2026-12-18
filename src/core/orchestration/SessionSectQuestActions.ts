// Dedicated orchestration helper for v3.2 Pass 2B-2 Pillars 3 & 4 (#6 + A5 + #13):
// - Auto-activates and progresses Daily (DQ-01..05 -> 125 Nhan Du), Weekly (WK-01..04), and Sect Cong Khoa from real actions.
// - Triggers natural Ky Ngo encounters on zone transitions, world harvesting, and combat victories (emits duyen MingJi telemetry).

import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { GameKernel } from '../kernel/GameKernel'
import { DUONG_THANH_MODULE_ID, type DuongThanhDrillCompletedEvent } from '../duong-thanh/DuongThanhModule'
import { assembleKernelUnitStats } from '../kernel/registerV3CoreModules'
import { triggerOnlineRandomEncounter } from '../quest/RandomEncounterDirector'
import { evaluateServerWideEncounterSchedule } from '../quest/ServerWideEncounterScheduler'
import { advanceWuxiaQuestProgress, ensureActiveRecurringQuests } from '../quest/WuxiaQuestSystem'
import { recordSectDutyActivity } from '../sect/sectAutoDutyBoard'
import { ensureSectSlicePresent } from './SessionM3Actions'
import { resolveSessionWorldMode } from './SessionCoordinatorKyNgoHelper'
import { ensureM5SlicePresent } from './SessionM5Actions'

export type RealGameplayProgressEvent =
  | 'enemy_killed'
  | 'herb_harvested'
  | 'world_node_gathered'
  | 'forge_crafted'
  | 'alchemy_poison_crafted'
  | 'safe_zone_rest'
  | 'music_chess'
  | 'sect_duty_completed'
  | 'duong_thanh_drill'
  | 'dungeon_cleared'
  | 'zone_transition'

function ensureRecurringQuestsActive(slices: SaveV1SlicesBundle, nowMs: number): void {
  const wuxia = ensureM5SlicePresent(slices, nowMs)
  ensureActiveRecurringQuests(wuxia, nowMs)
}

function tryTriggerNaturalEncounter(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel?: GameKernel
  readonly nowMs: number
  readonly rng: () => number
  readonly activitySource: 'zone_transition' | 'combat_or_profession'
}): boolean {
  const wuxia = ensureM5SlicePresent(input.slices, input.nowMs)
  const activeKyNgo = wuxia.kyNgoV1?.activeSpawn
  if (activeKyNgo && input.nowMs < activeKyNgo.expiresAtMs) return false
  const sw = evaluateServerWideEncounterSchedule(
    input.nowMs,
    wuxia.randomEncounters.claimedServerWindowIds,
    wuxia.questReceipts,
  )
  const isSolo = resolveSessionWorldMode(input.slices) === 'solo'
  const swActiveAndReachable =
    !sw.claimedByPlayer &&
    (sw.phase === 'rumor' || sw.phase === 'active') &&
    (!isSolo || input.slices.world.unlockedZoneIds.includes(sw.targetZoneId))
  if (swActiveAndReachable) return false

  const assembledFuYuan = input.kernel ? assembleKernelUnitStats(input.kernel).fuYuan : 0
  const effectiveFortune = Math.max(input.slices.player.jianghu?.fortune ?? 0, assembledFuYuan)
  const res = triggerOnlineRandomEncounter({
    wuxiaSlice: wuxia,
    nowMs: input.nowMs,
    activitySource: input.activitySource,
    currentZoneId: input.slices.world.currentZoneId,
    roll01: input.rng,
    fortune: effectiveFortune,
    mingJiLegendaryPityBonus: 0,
  })
  if (res.ok && res.encounterId) {
    input.kernel?.emitEvent('combat:telemetry', { kind: 'encounter', delta: 8 })
    return true
  }
  return false
}

export function recordRealGameplayAction(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel?: GameKernel
  readonly event: RealGameplayProgressEvent
  readonly delta?: number
  readonly nowMs: number
  readonly rng?: () => number
}): { readonly encounterTriggered: boolean } {
  const { slices, kernel, event, nowMs } = input
  const step = Math.max(1, Math.trunc(input.delta ?? 1))
  const rng = input.rng ?? Math.random
  ensureRecurringQuestsActive(slices, nowMs)
  const wuxia = ensureM5SlicePresent(slices, nowMs)
  const sect = ensureSectSlicePresent(slices)
  let encounterTriggered = false

  if (event === 'enemy_killed') {
    advanceWuxiaQuestProgress({ wuxiaSlice: wuxia, questId: 'DQ-01', delta: step })
    advanceWuxiaQuestProgress({ wuxiaSlice: wuxia, questId: 'WK-01', delta: step })
    recordSectDutyActivity(sect, 'kills', step, nowMs)
    encounterTriggered = tryTriggerNaturalEncounter({
      slices,
      kernel,
      nowMs,
      rng,
      activitySource: 'combat_or_profession',
    })
  } else if (event === 'herb_harvested' || event === 'world_node_gathered') {
    advanceWuxiaQuestProgress({ wuxiaSlice: wuxia, questId: 'DQ-02', delta: step })
    encounterTriggered = tryTriggerNaturalEncounter({
      slices,
      kernel,
      nowMs,
      rng,
      activitySource: 'combat_or_profession',
    })
  } else if (event === 'forge_crafted' || event === 'alchemy_poison_crafted') {
    advanceWuxiaQuestProgress({ wuxiaSlice: wuxia, questId: 'DQ-03', delta: step })
    advanceWuxiaQuestProgress({ wuxiaSlice: wuxia, questId: 'WK-02', delta: step })
    recordSectDutyActivity(sect, 'craft_or_drills', step, nowMs)
  } else if (event === 'safe_zone_rest' || event === 'music_chess') {
    advanceWuxiaQuestProgress({ wuxiaSlice: wuxia, questId: 'DQ-04', delta: step })
    advanceWuxiaQuestProgress({ wuxiaSlice: wuxia, questId: 'WK-04', delta: step })
    recordSectDutyActivity(sect, 'rest_cycles', step, nowMs)
  } else if (event === 'sect_duty_completed' || event === 'duong_thanh_drill') {
    advanceWuxiaQuestProgress({ wuxiaSlice: wuxia, questId: 'DQ-05', delta: step })
    advanceWuxiaQuestProgress({ wuxiaSlice: wuxia, questId: 'WK-04', delta: step })
    if (event === 'duong_thanh_drill') {
      recordSectDutyActivity(sect, 'craft_or_drills', step, nowMs)
    }
  } else if (event === 'dungeon_cleared') {
    advanceWuxiaQuestProgress({ wuxiaSlice: wuxia, questId: 'WK-03', delta: step })
  } else if (event === 'zone_transition') {
    encounterTriggered = tryTriggerNaturalEncounter({
      slices,
      kernel,
      nowMs,
      rng,
      activitySource: 'zone_transition',
    })
  }

  return { encounterTriggered }
}

const MUSIC_CHESS_ACTIONS = new Set(['play_cam_dai', 'play_ky_ban', 'play_music_chess'])

export function recordKernelCommandGameplayAction(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly moduleId: string
  readonly action: string
  readonly nowMs: number
  readonly rng?: () => number
  readonly payload?: Readonly<Record<string, unknown>>
}): void {
  if (input.moduleId === 'six_arts_homestead_v3' && MUSIC_CHESS_ACTIONS.has(input.action)) {
    recordRealGameplayAction({
      slices: input.slices,
      kernel: input.kernel,
      event: 'music_chess',
      nowMs: input.nowMs,
      rng: input.rng,
    })
  } else if (input.moduleId === 'duong_thanh_v3' && input.action === 'run_drill') {
    if (input.payload?.status === 'practice' || input.payload?.source === 'homestead') {
      return
    }
    recordRealGameplayAction({
      slices: input.slices,
      kernel: input.kernel,
      event: 'duong_thanh_drill',
      nowMs: input.nowMs,
      rng: input.rng,
    })
  }
}

export function processDuongThanhDrillCompletedEvents(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly nowMs: number
  readonly rng?: () => number
  readonly events?: readonly DuongThanhDrillCompletedEvent[]
}): number {
  let processed = 0
  let events: readonly DuongThanhDrillCompletedEvent[] = input.events ?? []
  if (!input.events && input.kernel.hasModule(DUONG_THANH_MODULE_ID)) {
    const drained = input.kernel.dispatchCommand({
      moduleId: DUONG_THANH_MODULE_ID,
      action: 'drain_completed_drill_events',
    })
    const raw = drained.data?.events
    if (Array.isArray(raw)) {
      events = raw as readonly DuongThanhDrillCompletedEvent[]
    }
  }
  for (const _ev of events) {
    recordRealGameplayAction({
      slices: input.slices,
      kernel: input.kernel,
      event: 'duong_thanh_drill',
      nowMs: input.nowMs,
      rng: input.rng,
    })
    processed += 1
  }
  return processed
}
