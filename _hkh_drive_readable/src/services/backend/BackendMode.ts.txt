// Runtime backend mode resolver locked to Backend 1A ('local' | 'firebase').

export type BackendMode = 'local' | 'firebase'

export interface BackendModeEnv {
  readonly [key: string]: unknown
  readonly VITE_BACKEND_MODE?: string
}

export function resolveBackendMode(env?: BackendModeEnv): BackendMode {
  const resolved = env ?? (import.meta.env as BackendModeEnv)
  const raw =
    typeof resolved.VITE_BACKEND_MODE === 'string'
      ? resolved.VITE_BACKEND_MODE.trim().toLowerCase()
      : 'local'
  if (raw === 'firebase') return 'firebase'
  return 'local'
}
