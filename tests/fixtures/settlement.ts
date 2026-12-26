import { vi } from 'vitest'
import * as boundary from '@/core/orchestration/SessionMinigameValidation'
import { completeDungeonRun } from '@/core/dungeon/DungeonSystem'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'

// Isolate downstream resource, reward and UI tests from input timing. Only one
// synchronous settlement is stubbed. The public boundary has separate live-engine tests.
export function afterMinigame<T>(fn: () => T): T {
  const check = vi
    .spyOn(boundary, 'validateActivityCommand')
    .mockImplementationOnce((_kernel, _runtime, _zone, cmd) =>
      cmd.action === 'play_ky_ban'
        ? { ...cmd, payload: { movesCount: 9, outcome: 'player_won', ...cmd.payload } }
        : cmd,
    )
  try {
    return fn()
  } finally {
    check.mockRestore()
  }
}

export function seedDungeonOffer(session: SessionCoordinator, dungeonId: string) {
  const slices = session.getDetachedSlices()
  const nowMs = session.timeAuthority.now()
  const res = completeDungeonRun({ dungeonId, dungeonSlice: slices.dungeonReward!, nowMs })
  if (
    !res.offer ||
    !session.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices }, nowMs).restored
  )
    throw new Error('Could not seed earned offer')
  return { ok: res.ok, details: { offerId: res.offer.offerId } }
}
