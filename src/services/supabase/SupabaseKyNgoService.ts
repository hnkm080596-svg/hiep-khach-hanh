// Server-Authoritative Ky Ngo RPC Client + Local Solo Director Router (Wave 6A).
// In WorldMode === 'solo', routes cleanly to LocalKyNgoDirectorStub & KyNgoResolutionEngine.
// In online modes (worldMode !== 'solo'), flushes checkpoint_character_save_v3 and invokes Supabase RPCs.

import type { SaveEnvelopeV1 } from '@/core/foundation/saveContracts'
import type { RealmId } from '@/core/foundation/realm'
import {
  kyNgoActiveSpawnSchema,
  type KyNgoActiveSpawn,
  type KyNgoPlayerSlice,
  type KyNgoResolutionOutcome,
  type KyNgoStepId,
  type KyNgoWorldMode,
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
import {
  defaultSupabaseCloudSaveService,
  isAuthenticatedOnlineSession,
  type SupabaseCloudSaveService,
} from './SupabaseCloudSaveService'
import { getSupabaseConfig, type SupabaseConfig } from './SupabaseConfig'
import { requestSupabase, SupabaseHttpError } from './SupabaseHttp'
import { resolveSupabaseSession, type StoredSupabaseSession } from './SupabaseSession'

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

interface RawRemoteRollResponse {
  readonly ok?: boolean
  readonly activeSpawn?: unknown
  readonly spawnedNow?: boolean
  readonly expiredPrevious?: boolean
  readonly nextRollEligibleAtMs?: number
  readonly reason?: string
}

interface RawRemoteResolveResponse {
  readonly ok?: boolean
  readonly consumedSpawn?: boolean
  readonly status?: KyNgoResolutionOutcome['status']
  readonly stepId?: KyNgoStepId
  readonly chainId?: KyNgoActiveSpawn['chainId']
  readonly narrativeKey?: string
  readonly clueKey?: string
  readonly awardedScrollId?: KyNgoResolutionOutcome['awardedScrollId']
  readonly reward?: KyNgoResolutionOutcome['reward']
  readonly consumedItemId?: string
  readonly consumedMaterials?: Readonly<Record<string, number>>
  readonly consumedSilver?: number
  readonly completedStepId?: KyNgoStepId
  readonly triggerHeroClip?: string
  readonly triggerScriptedDefeat?: KyNgoResolutionOutcome['triggerScriptedDefeat']
  readonly combatEffect?: KyNgoResolutionOutcome['combatEffect']
  readonly sfxIds?: readonly string[]
  readonly nextRollEligibleAtMs?: number | string
  readonly reason?: string
}

function parseRemoteSpawn(raw: unknown): KyNgoActiveSpawn | null {
  if (!raw || typeof raw !== 'object') return null
  const parsed = kyNgoActiveSpawnSchema.safeParse(raw)
  return parsed.success ? parsed.data : null
}

function parseOptionalTimestampMs(raw: number | string | undefined): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return Math.trunc(raw)
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const parsed = Number(raw)
    if (Number.isFinite(parsed) && parsed >= 0) return Math.trunc(parsed)
  }
  return undefined
}

function createFailClosedOutcome(reason: string): KyNgoResolutionOutcome {
  return {
    ok: false,
    consumedSpawn: false,
    status: 'no_active_spawn',
    narrativeKey: 'kyNgo.outcomes.noActiveSpawn',
    reason,
  }
}

function applyRemoteResolveToSlice(
  slice: KyNgoPlayerSlice,
  res: RawRemoteResolveResponse,
): KyNgoResolutionOutcome {
  if (res.consumedSpawn) {
    slice.activeSpawn = null
  }
  const nextRollAt = parseOptionalTimestampMs(res.nextRollEligibleAtMs)
  if (nextRollAt !== undefined) {
    slice.nextRollEligibleAtMs = nextRollAt
  }
  if (res.completedStepId && !slice.completedStepIds.includes(res.completedStepId)) {
    slice.completedStepIds.push(res.completedStepId)
  }
  if (res.awardedScrollId && !slice.claimedManualScrollIds.includes(res.awardedScrollId)) {
    slice.claimedManualScrollIds.push(res.awardedScrollId)
  }
  return {
    ok: Boolean(res.ok),
    consumedSpawn: Boolean(res.consumedSpawn),
    status: res.status ?? 'no_active_spawn',
    stepId: res.stepId,
    chainId: res.chainId,
    narrativeKey: res.narrativeKey ?? 'kyNgo.outcomes.abortedQuietly',
    clueKey: res.clueKey,
    awardedScrollId: res.awardedScrollId,
    reward: res.reward,
    ...(res.consumedItemId ? { consumedItemId: res.consumedItemId } : {}),
    ...(res.consumedMaterials && typeof res.consumedMaterials === 'object'
      ? { consumedMaterials: res.consumedMaterials }
      : {}),
    ...(typeof res.consumedSilver === 'number' && res.consumedSilver > 0
      ? { consumedSilver: Math.trunc(res.consumedSilver) }
      : {}),
    completedStepId: res.completedStepId,
    triggerHeroClip: res.triggerHeroClip,
    triggerScriptedDefeat: res.triggerScriptedDefeat,
    ...(res.combatEffect ? { combatEffect: res.combatEffect } : {}),
    ...(Array.isArray(res.sfxIds) ? { sfxIds: res.sfxIds } : {}),
    ...(nextRollAt !== undefined ? { nextRollEligibleAtMs: nextRollAt } : {}),
    reason: res.reason,
  }
}

export interface SupabaseKyNgoServiceDeps {
  readonly config?: SupabaseConfig | null
  readonly cloudSave?: SupabaseCloudSaveService
  readonly resolveSession?: (config: SupabaseConfig) => Promise<StoredSupabaseSession | null>
  readonly request?: typeof requestSupabase
}

export class SupabaseKyNgoService {
  private readonly explicitConfig: SupabaseConfig | null
  private readonly cloudSave: SupabaseCloudSaveService
  private readonly resolveSessionFn: (
    config: SupabaseConfig,
  ) => Promise<StoredSupabaseSession | null>
  private readonly requestFn: typeof requestSupabase

  constructor(opts?: SupabaseKyNgoServiceDeps) {
    this.explicitConfig = opts?.config ?? null
    this.cloudSave = opts?.cloudSave ?? defaultSupabaseCloudSaveService
    this.resolveSessionFn = opts?.resolveSession ?? resolveSupabaseSession
    this.requestFn = opts?.request ?? requestSupabase
  }

  private async flushCloudSaveBeforeOnlineRpc(
    getEnvelope?: () => SaveEnvelopeV1 | null,
  ): Promise<void> {
    if (!getEnvelope) return
    const envelope = getEnvelope()
    if (!envelope) return
    const first = await this.cloudSave.checkpointCharacterSaveV3({ envelope })
    if (!first.ok && first.reason === 'cas_revision_mismatch') {
      if (typeof first.serverRevision === 'number') {
        const retry = await this.cloudSave.checkpointCharacterSaveV3({
          envelope,
          expectedRevision: first.serverRevision,
        })
        if (!retry.ok) throw new Error(retry.reason ?? 'cas_revision_mismatch')
        return
      }
      throw new Error('cas_revision_mismatch')
    }
  }

  private async resolveAuth() {
    const config = this.explicitConfig ?? getSupabaseConfig()
    if (!config) return null
    const session = await this.resolveSessionFn(config)
    if (!isAuthenticatedOnlineSession(session)) return null
    return { config, session }
  }

  public async rollOrFetchSpawn(input: KyNgoRollServiceInput): Promise<RollKyNgoSpawnResult> {
    if (input.worldMode === 'solo') {
      return rollOrFetchLocalKyNgoSpawn(input)
    }
    const auth = await this.resolveAuth()
    if (!auth) {
      return { activeSpawn: input.slice.activeSpawn, spawnedNow: false, expiredPrevious: false }
    }
    try {
      await this.flushCloudSaveBeforeOnlineRpc(input.getSaveEnvelopeForCloudFlush)
      const res = await this.requestFn<RawRemoteRollResponse>(
        auth.config,
        '/rest/v1/rpc/ky_ngo_roll_or_fetch_v1',
        {
          method: 'POST',
          // Server derives UTC game clock, weather, and unlockedZoneIds authoritatively from character_saves_v3.
          body: JSON.stringify({
            p_current_zone_id: input.currentZoneId,
          }),
        },
        auth.session.accessToken,
      )
      if (!res?.ok) {
        return { activeSpawn: input.slice.activeSpawn, spawnedNow: false, expiredPrevious: false }
      }
      const spawn = parseRemoteSpawn(res.activeSpawn)
      input.slice.activeSpawn = spawn
      const nextRollAt = parseOptionalTimestampMs(res.nextRollEligibleAtMs)
      if (nextRollAt !== undefined) {
        input.slice.nextRollEligibleAtMs = nextRollAt
      }
      return {
        activeSpawn: spawn,
        spawnedNow: Boolean(res.spawnedNow),
        expiredPrevious: Boolean(res.expiredPrevious),
      }
    } catch {
      // Online modes are strictly server-authoritative: never roll local solo spawns on network error.
      return { activeSpawn: input.slice.activeSpawn, spawnedNow: false, expiredPrevious: false }
    }
  }

  public async resolveAttempt(input: KyNgoResolveServiceInput): Promise<KyNgoResolutionOutcome> {
    if (input.worldMode === 'solo') {
      return resolveKyNgoAttempt(input)
    }
    if (!input.slice.activeSpawn) {
      return createFailClosedOutcome('no_active_spawn')
    }
    const auth = await this.resolveAuth()
    if (!auth) {
      return createFailClosedOutcome('unauthenticated_or_offline')
    }
    try {
      await this.flushCloudSaveBeforeOnlineRpc(input.getSaveEnvelopeForCloudFlush)
      const spawnId = input.slice.activeSpawn.spawnId
      const receiptId = input.receiptId ?? `kn_res_${spawnId}_${input.choiceId}_${input.nowMs}`
      const res = await this.requestFn<RawRemoteResolveResponse>(
        auth.config,
        '/rest/v1/rpc/ky_ngo_resolve_attempt_v1',
        {
          method: 'POST',
          body: JSON.stringify({
            p_spawn_id: spawnId,
            p_choice_id: input.choiceId,
            p_receipt_id: receiptId,
            p_minigame_passed: input.minigamePassed ?? null,
            p_combat_won: input.combatWon ?? null,
          }),
        },
        auth.session.accessToken,
      )
      if (!res || !res.status) {
        return createFailClosedOutcome(res?.reason ?? 'invalid_remote_response')
      }
      return applyRemoteResolveToSlice(input.slice, res)
    } catch (err) {
      // Online modes are strictly server-authoritative: never mint manuals locally on RPC failure.
      if (err instanceof Error && err.message === 'cas_revision_mismatch') {
        return createFailClosedOutcome('cas_revision_mismatch')
      }
      const reason = err instanceof SupabaseHttpError ? `http_${err.status}` : 'remote_ky_ngo_error'
      return createFailClosedOutcome(reason)
    }
  }

  public async consumeOnAbort(input: KyNgoAbortServiceInput): Promise<KyNgoResolutionOutcome> {
    if (input.worldMode === 'solo') {
      return consumeKyNgoSpawnOnAbort(
        input.slice,
        input.nowMs,
        input.permanentFuYuan,
        input.reason ?? 'modal_dismissed',
      )
    }
    if (!input.slice.activeSpawn) {
      return createFailClosedOutcome('no_active_spawn')
    }
    const auth = await this.resolveAuth()
    if (!auth) {
      return createFailClosedOutcome('unauthenticated_or_offline')
    }
    const spawnId = input.slice.activeSpawn.spawnId
    const receiptId = input.receiptId ?? `kn_abort_${spawnId}_${input.nowMs}`
    try {
      const res = await this.requestFn<RawRemoteResolveResponse>(
        auth.config,
        '/rest/v1/rpc/ky_ngo_consume_on_abort_v1',
        {
          method: 'POST',
          body: JSON.stringify({
            p_spawn_id: spawnId,
            p_reason: input.reason ?? 'modal_dismissed',
            p_receipt_id: receiptId,
          }),
        },
        auth.session.accessToken,
      )
      const consumed = Boolean(res?.consumedSpawn)
      if (consumed) {
        input.slice.activeSpawn = null
      }
      const nextRollAt = parseOptionalTimestampMs(res?.nextRollEligibleAtMs)
      if (nextRollAt !== undefined) {
        input.slice.nextRollEligibleAtMs = nextRollAt
      }
      return {
        ok: Boolean(res?.ok),
        consumedSpawn: consumed,
        status: consumed ? 'aborted' : (res?.status ?? 'no_active_spawn'),
        stepId: res?.stepId,
        chainId: res?.chainId,
        narrativeKey: res?.narrativeKey ?? 'kyNgo.outcomes.abortedQuietly',
        ...(nextRollAt !== undefined ? { nextRollEligibleAtMs: nextRollAt } : {}),
        reason: res?.reason ?? input.reason ?? 'modal_dismissed',
      }
    } catch (err) {
      const reason = err instanceof SupabaseHttpError ? `http_${err.status}` : 'remote_ky_ngo_error'
      return createFailClosedOutcome(reason)
    }
  }
}

export const defaultSupabaseKyNgoService = new SupabaseKyNgoService()
