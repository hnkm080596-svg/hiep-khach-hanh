// Environment configuration and backend mode resolution for Firebase cloud-only playtest.

export type BackendMode = 'local' | 'firebase' | 'supabase'

export interface FirebaseConfig {
  readonly apiKey: string
  readonly projectId: string
}

export interface FirebaseEnv {
  readonly [key: string]: unknown
  readonly VITE_BACKEND_MODE?: string
  readonly VITE_FIREBASE_API_KEY?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
  readonly VITE_CLOUD_ONLY_SAVE?: string
}

export function readDefaultFirebaseEnv(): FirebaseEnv {
  return import.meta.env
}

export function resolveBackendMode(env?: FirebaseEnv): BackendMode {
  const resolved = env ?? readDefaultFirebaseEnv()
  const raw = typeof resolved.VITE_BACKEND_MODE === 'string' ? resolved.VITE_BACKEND_MODE.trim().toLowerCase() : 'local'
  if (raw === 'firebase') return 'firebase'
  if (raw === 'supabase') return 'supabase'
  return 'local'
}

export function getFirebaseConfig(env?: FirebaseEnv): FirebaseConfig | null {
  const resolved = env ?? readDefaultFirebaseEnv()
  const apiKey = typeof resolved.VITE_FIREBASE_API_KEY === 'string' ? resolved.VITE_FIREBASE_API_KEY.trim() : ''
  const projectId = typeof resolved.VITE_FIREBASE_PROJECT_ID === 'string' ? resolved.VITE_FIREBASE_PROJECT_ID.trim() : ''
  if (!apiKey || !projectId) {
    return null
  }
  return { apiKey, projectId }
}

export function isCloudOnlySaveMode(env?: FirebaseEnv): boolean {
  const resolved = env ?? readDefaultFirebaseEnv()
  if (resolveBackendMode(resolved) === 'firebase') {
    return true
  }
  return typeof resolved.VITE_CLOUD_ONLY_SAVE === 'string' && resolved.VITE_CLOUD_ONLY_SAVE.trim().toLowerCase() === 'true'
}

export function defaultBrowserFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  return globalThis.fetch(input, init)
}

export function resolveBrowserSafeFetch(customFetch?: typeof fetch | null): typeof fetch {
  if (!customFetch || customFetch === globalThis.fetch) {
    return defaultBrowserFetch
  }
  return customFetch
}
