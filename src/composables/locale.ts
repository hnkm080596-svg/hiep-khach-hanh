// Persisted locale selection synced with vue-i18n for Auth Scene and in-game settings.

export const LOCALE_OPTIONS = ['vi', 'en'] as const
export type AppLocale = (typeof LOCALE_OPTIONS)[number]

export interface I18nLocaleTarget {
  readonly availableLocales: readonly string[]
  readonly locale: { value: string }
  setLocaleMessage: (locale: 'en', message: Record<string, unknown>) => void
}

const LOCALE_STORAGE_KEY = 'hiep_khach_hanh.locale.v1'
let enMessagesPromise: Promise<Record<string, unknown>> | null = null

export async function ensureLocaleMessages(i18n: I18nLocaleTarget, next: AppLocale): Promise<void> {
  if (next !== 'en' || i18n.availableLocales.includes('en')) return
  if (!enMessagesPromise) {
    enMessagesPromise = import('@/locales/en.json').then(
      (mod) => mod.default as unknown as Record<string, unknown>,
    )
  }
  const messages = await enMessagesPromise
  i18n.setLocaleMessage('en', messages)
}

export function applyAppLocale(i18n: I18nLocaleTarget, next: AppLocale): Promise<void> | void {
  if (next !== 'en' || i18n.availableLocales.includes('en')) {
    i18n.locale.value = next
    saveLocalePreference(next)
    return
  }
  return ensureLocaleMessages(i18n, next).then(() => {
    i18n.locale.value = next
    saveLocalePreference(next)
  })
}

export function loadSavedLocale(): AppLocale {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LOCALE_STORAGE_KEY) : null
    return raw === 'en' ? 'en' : 'vi'
  } catch {
    return 'vi'
  }
}

function saveLocalePreference(next: AppLocale): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCALE_STORAGE_KEY, next)
    }
  } catch {
    // Storage unavailable; locale remains applied in memory.
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next
  }
}
