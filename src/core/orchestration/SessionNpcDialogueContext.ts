// Assemble NPC dialogue context from the authoritative session slices and kernel.
import { PROLOGUE_MILESTONES_BY_ID } from '../../data/quests/wuxiaStoryQuests'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { GameKernel } from '../kernel/GameKernel'
import { buildActivityNpcDialogueContext } from './SessionActivityBridgeHelpers'
import { readOwnedScrollIds } from './SessionDungeonActivityHelper'

export function resolveSessionNpcDialogueContext(slices: SaveV1SlicesBundle, kernel: GameKernel, npcId: string, affinity: number) {
  const receipts = slices.wuxiaContent?.questReceipts
  const completedPrologueStepIds = receipts ? [...PROLOGUE_MILESTONES_BY_ID.keys()].filter((id) => Boolean(receipts[id])) : []
  return buildActivityNpcDialogueContext({ slices, kernel, npcId, affinity, completedPrologueStepIds, ownedScrollIds: readOwnedScrollIds(kernel, slices) })
}
