// Supabase client environment configuration with server-key leakage guard.

export interface SupabaseConfig {
  readonly url: string
  readonly anonKey: string
}

export interface SupabaseEnv {
  readonly [key: string]: unknown
  readonly VITE_BACKEND_MODE?: string
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
}

export function isSupabasePublishableKey(key: string): boolean {
  return key.trim().startsWith('sb_publishable_')
}

function decodeJwtRole(token: string): string | null {
  const parts = token.split('.')
  if (parts.length !== 3 || !parts[1]) return null
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
    const parsed: unknown = JSON.parse(atob(padded))
    if (typeof parsed === 'object' && parsed !== null && 'role' in parsed) {
      const role = (parsed as { role?: unknown }).role
      return typeof role === 'string' ? role : null
    }
    return null
  } catch {
    return null
  }
}

// Rejects Supabase server-only secrets so service_role keys can never run in the browser.
export function isForbiddenSupabaseServerKey(key: string): boolean {
  const trimmed = key.trim()
  if (/^(?:sb_secret_|sbp_)/i.test(trimmed)) return true
  return decodeJwtRole(trimmed) === 'service_role'
}

export function getSupabaseConfig(env?: SupabaseEnv): SupabaseConfig | null {
  const resolved = env ?? (import.meta.env as SupabaseEnv)
  const url = typeof resolved.VITE_SUPABASE_URL === 'string' ? resolved.VITE_SUPABASE_URL.trim() : ''
  const pubKey = typeof resolved.VITE_SUPABASE_PUBLISHABLE_KEY === 'string' ? resolved.VITE_SUPABASE_PUBLISHABLE_KEY.trim() : ''
  const anonKey = typeof resolved.VITE_SUPABASE_ANON_KEY === 'string' ? resolved.VITE_SUPABASE_ANON_KEY.trim() : ''
  const rawKey = pubKey || anonKey

  if (!url || !rawKey || isForbiddenSupabaseServerKey(rawKey)) {
    return null
  }

  return { url: url.replace(/\/+$/, ''), anonKey: rawKey }
}
