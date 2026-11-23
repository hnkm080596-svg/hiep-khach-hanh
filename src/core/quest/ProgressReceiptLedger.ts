// Permanent idempotent progress receipt ledger preventing duplicate rewards across reloads.

import type { QuestReceiptEntry } from '../contracts/wuxiaContent'

export function hasQuestReceipt(
  receipts: Readonly<Record<string, QuestReceiptEntry>>,
  questId: string,
): boolean {
  return Object.prototype.hasOwnProperty.call(receipts, questId)
}

export function getQuestReceipt(
  receipts: Readonly<Record<string, QuestReceiptEntry>>,
  questId: string,
): QuestReceiptEntry | undefined {
  return receipts[questId]
}

export function recordQuestReceipt(
  receipts: Record<string, QuestReceiptEntry>,
  questId: string,
  nowMs: number,
  branchChoiceId?: string,
): boolean {
  if (hasQuestReceipt(receipts, questId)) return false
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  receipts[questId] = {
    claimedAtMs: safeNow,
    ...(branchChoiceId ? { branchChoiceId } : {}),
  }
  return true
}
