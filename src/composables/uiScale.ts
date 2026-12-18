// Persisted UI scale preference for desktop readability across Auth Scene and HUD.
import { readonly, shallowRef } from 'vue'

export const UI_SCALE_OPTIONS = [0.9, 1.0, 1.1, 1.25] as const
const UI_SCALE_STORAGE_KEY = 'hiep_khach_hanh.uiScale.v1'

function clampScale(value: number): number {
  if (!Number.isFinite(value)) return 1.0
  return Math.max(0.85, Math.min(1.25, Number(value.toFixed(2))))
}

export function loadUiScale(): number {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(UI_SCALE_STORAGE_KEY) : null
    if (!raw) return 1.0
    const parsed = Number(raw)
    return Number.isFinite(parsed) ? clampScale(parsed) : 1.0
  } catch {
    return 1.0
  }
}

const activeUiScaleRef = shallowRef<number>(loadUiScale())

export function readActiveUiScale(): number {
  return activeUiScaleRef.value
}

export const activeUiScale = readonly(activeUiScaleRef)

export function applyUiScale(scale: number): void {
  const safe = clampScale(scale)
  activeUiScaleRef.value = safe
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--hkh-ui-scale', String(safe))
  }
}

export function saveUiScale(scale: number): void {
  const safe = clampScale(scale)
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(UI_SCALE_STORAGE_KEY, String(safe))
    }
  } catch {
    // Storage unavailable; scale remains active for current session.
  }
  applyUiScale(safe)
}
