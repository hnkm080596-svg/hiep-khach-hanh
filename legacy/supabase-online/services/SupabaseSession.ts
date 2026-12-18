// Session storage, single-flight token refresh, and cross-tab supersession guard for Supabase Auth.

import { TimeAuthority } from '@/core/idle/TimeAuthority'
import type { SupabaseConfig } from './SupabaseConfig'
import { requestSupabase, SupabaseHttpError } from './SupabaseHttp'

export type SupabaseSessionMode = 'guest' | 'login' | 'register'

export interface StoredSupabaseSession {
  readonly accessToken: string
  readonly refreshToken: string
  readonly sessionId: string
  readonly userId?: string
  readonly mode?: SupabaseSessionMode
  readonly loginId?: string
  readonly expiresAtMs?: number
  readonly pendingUpgrade?: { readonly loginId: string }
}

const SESSION_KEY = 'hiep_khach_hanh.auth.session.v1'
const SESSION_CHANNEL_NAME = 'hiep_khach_hanh.auth.session.channel'
const REFRESH_SKEW_MS = 30_000

const sessionClock = new TimeAuthority()
let sessionGeneration = 0
let inflightRefresh: Promise<StoredSupabaseSession | null> | null = null
let sessionChannel: BroadcastChannel | null = null
let supersededByTabClaim = false

interface SessionClaimBroadcast {
  readonly userId: string
  readonly sessionId: string
}

interface GoTrueRefreshResponse {
  readonly access_token: string
  readonly refresh_token?: string
  readonly expires_in?: number
}

const memoryFallback = new Map<string, string>()

function readRawSlot(): string | null {
  try {
    if (typeof sessionStorage !== 'undefined') return sessionStorage.getItem(SESSION_KEY)
  } catch {
    // Fall through to in-memory storage when sessionStorage is unavailable.
  }
  return memoryFallback.get(SESSION_KEY) ?? null
}

function writeRawSlot(value: string): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(SESSION_KEY, value)
      return
    }
  } catch {
    // Fall through to in-memory storage.
  }
  memoryFallback.set(SESSION_KEY, value)
}

function removeRawSlot(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(SESSION_KEY)
    }
  } catch {
    // Ignore storage removal errors.
  }
  memoryFallback.delete(SESSION_KEY)
}

function ensureSessionChannel(): BroadcastChannel | null {
  if (sessionChannel) return sessionChannel
  if (typeof BroadcastChannel === 'undefined') return null
  try {
    sessionChannel = new BroadcastChannel(SESSION_CHANNEL_NAME)
    sessionChannel.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data as Partial<SessionClaimBroadcast> | null
      if (!data || typeof data.userId !== 'string' || typeof data.sessionId !== 'string') return
      const current = readSupabaseSession()
      if (current?.userId && data.userId === current.userId && data.sessionId !== current.sessionId) {
        supersededByTabClaim = true
        sessionGeneration += 1
      }
    }
    return sessionChannel
  } catch {
    return null
  }
}

export function isSupabaseSessionSupersededByOtherTab(): boolean {
  return supersededByTabClaim
}

export function readSupabaseSession(): StoredSupabaseSession | null {
  const raw = readRawSlot()
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<StoredSupabaseSession>
    if (typeof parsed.accessToken !== 'string' || !parsed.refreshToken || !parsed.sessionId) {
      return null
    }
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken,
      sessionId: parsed.sessionId,
      userId: typeof parsed.userId === 'string' ? parsed.userId : undefined,
      mode: parsed.mode,
      loginId: typeof parsed.loginId === 'string' ? parsed.loginId : undefined,
      expiresAtMs: typeof parsed.expiresAtMs === 'number' ? parsed.expiresAtMs : undefined,
      pendingUpgrade:
        typeof parsed.pendingUpgrade?.loginId === 'string'
          ? { loginId: parsed.pendingUpgrade.loginId }
          : undefined,
    }
  } catch {
    return null
  }
}

export function storeSupabaseSession(session: StoredSupabaseSession): void {
  const previous = readSupabaseSession()
  writeRawSlot(JSON.stringify(session))
  supersededByTabClaim = false
  sessionGeneration += 1

  if (
    session.userId &&
    session.sessionId &&
    (previous?.sessionId !== session.sessionId || previous?.userId !== session.userId)
  ) {
    try {
      ensureSessionChannel()?.postMessage({
        userId: session.userId,
        sessionId: session.sessionId,
      } satisfies SessionClaimBroadcast)
    } catch {
      // Cross-tab broadcast is best-effort; server RPC remains authoritative.
    }
  }
}

export function clearSupabaseSession(): void {
  removeRawSlot()
  supersededByTabClaim = false
  sessionGeneration += 1
}

function isTerminalRefreshRejection(error: unknown): boolean {
  return (
    error instanceof SupabaseHttpError &&
    (error.status === 400 || error.status === 401 || error.status === 403)
  )
}

async function performRefresh(
  config: SupabaseConfig,
  session: StoredSupabaseSession,
): Promise<StoredSupabaseSession | null> {
  const generation = sessionGeneration
  try {
    const auth = await requestSupabase<GoTrueRefreshResponse>(
      config,
      '/auth/v1/token?grant_type=refresh_token',
      {
        method: 'POST',
        body: JSON.stringify({ refresh_token: session.refreshToken }),
      },
    )
    if (generation !== sessionGeneration) {
      return readSupabaseSession()
    }
    const next: StoredSupabaseSession = {
      ...session,
      accessToken: auth.access_token,
      refreshToken: auth.refresh_token ?? session.refreshToken,
      expiresAtMs: auth.expires_in ? sessionClock.now() + auth.expires_in * 1000 : undefined,
    }
    storeSupabaseSession(next)
    return next
  } catch (error: unknown) {
    if (generation === sessionGeneration && isTerminalRefreshRejection(error)) {
      clearSupabaseSession()
    }
    return null
  }
}

export async function resolveSupabaseSession(
  config: SupabaseConfig,
): Promise<StoredSupabaseSession | null> {
  const session = readSupabaseSession()
  if (!session) return null
  if (
    session.accessToken.trim().length > 0 &&
    session.expiresAtMs !== undefined &&
    session.expiresAtMs - REFRESH_SKEW_MS > sessionClock.now()
  ) {
    return session
  }

  inflightRefresh ??= performRefresh(config, session).finally(() => {
    inflightRefresh = null
  })
  return inflightRefresh
}
