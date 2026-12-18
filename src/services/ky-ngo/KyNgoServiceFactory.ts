// Backend 1A Ky Ngo service factory routing encounters exclusively through LocalKyNgoDirectorStub
// and KyNgoResolutionEngine in Solo mode (fail-closed when worldMode !== 'solo').

import type { SaveEnvelopeV1 } from '@/core/foundation/saveContracts'
import type { RealmId } from '@/core/foundation/realm'
import type {
  KyNgoPlayerSlice,
  KyNgoResolutionOutcome,
  KyNgoWorldMode,
} from '@/core/ky-ngo/KyNgoContracts'
import {
  consumeKyNgoSpawnOnAbort,
  resolveKyNgoAttempt,
  type ResolveKyNgoAttemptInput,
} from '@/core/ky-ngo/KyNgoResolutionEngine'
import {
  rollOrFetchLocalKyNgoSpawn,
  type RollKyNgoSpawnResult,
} from '@/core/ky-ngo/LocalKyNgoDirectorStub'
import type { SixArtKey } from '@/core/stats/CompactRealmCaps'
import type { WorldClockState } from '@/core/world/WorldClock'

export interface KyNgoRollServiceInput {
  readonly worldMode: KyNgoWorldMode
  readonly slice: KyNgoPlayerSlice
  readonly userId: string
  readonly nowMs: number
  readonly currentZoneId: string
  readonly availableZoneIds: readonly string[]
  readonly zoneUnlockFlagById?: Readonly<Record<string, string | undefined>>
  readonly storyFlags?: Readonly<Record<string, boolean>>
  readonly clockState: WorldClockState
  readonly weather?: string | null
  readonly playerRealmId?: RealmId
  readonly selfCultivatedNeiLi?: number
  readonly sixArtScores?: Readonly<Partial<Record<SixArtKey, number>>>
  readonly permanentFuYuan: number
  readonly getSaveEnvelopeForCloudFlush?: () => SaveEnvelopeV1 | null
}

export interface KyNgoResolveServiceInput extends ResolveKyNgoAttemptInput {
  readonly worldMode: KyNgoWorldMode
  readonly receiptId?: string
  readonly getSaveEnvelopeForCloudFlush?: () => SaveEnvelopeV1 | null
}

export interface KyNgoAbortServiceInput {
  readonly worldMode: KyNgoWorldMode
  readonly slice: KyNgoPlayerSlice
  readonly nowMs: number
  readonly permanentFuYuan: number
  readonly reason?: string
  readonly receiptId?: string
}

export interface KyNgoServicePort {
  rollOrFetchSpawn(input: KyNgoRollServiceInput): Promise<RollKyNgoSpawnResult>
  resolveAttempt(input: KyNgoResolveServiceInput): Promise<KyNgoResolutionOutcome>
  consumeOnAbort(
    input: KyNgoAbortServiceInput,
  ): Promise<{ readonly consumedSpawn: boolean; readonly nextRollEligibleAtMs?: number }>
}

class LocalKyNgoService implements KyNgoServicePort {
  async rollOrFetchSpawn(input: KyNgoRollServiceInput): Promise<RollKyNgoSpawnResult> {
    if (input.worldMode === 'solo') {
      return rollOrFetchLocalKyNgoSpawn(input)
    }
    return { activeSpawn: input.slice.activeSpawn, spawnedNow: false, expiredPrevious: false }
  }

  async resolveAttempt(input: KyNgoResolveServiceInput): Promise<KyNgoResolutionOutcome> {
    if (input.worldMode === 'solo') {
      return resolveKyNgoAttempt(input)
    }
    return {
      ok: false,
      consumedSpawn: false,
      status: 'no_active_spawn',
      narrativeKey: 'kyNgo.outcomes.noActiveSpawn',
      reason: 'online_ky_ngo_disabled',
    }
  }

  async consumeOnAbort(
    input: KyNgoAbortServiceInput,
  ): Promise<{ readonly consumedSpawn: boolean; readonly nextRollEligibleAtMs?: number }> {
    if (input.worldMode === 'solo') {
      const outcome = consumeKyNgoSpawnOnAbort(input.slice, input.nowMs, input.permanentFuYuan)
      return {
        consumedSpawn: outcome.consumedSpawn,
        nextRollEligibleAtMs: outcome.nextRollEligibleAtMs ?? input.slice.nextRollEligibleAtMs,
      }
    }
    return { consumedSpawn: false, nextRollEligibleAtMs: input.slice.nextRollEligibleAtMs }
  }
}

export function createKyNgoService(): KyNgoServicePort {
  return new LocalKyNgoService()
}

export const defaultKyNgoService: KyNgoServicePort = createKyNgoService()
