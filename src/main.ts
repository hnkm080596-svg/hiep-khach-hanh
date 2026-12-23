// Application bootstrap wiring Pinia, persisted vue-i18n locale, UI scale, starter world, and App.

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import './assets/wuxia-tokens.css'
import './assets/wuxia-paper.css'
import './assets/wuxia-skin.css'
import App from './App.vue'
import { ensureLocaleMessages, loadSavedLocale, type I18nLocaleTarget } from './composables/locale'
import { applyUiScale, loadUiScale } from './composables/uiScale'
import vi from './locales/vi.json'
import { installWuxiaUiAssets } from './ui/wuxiaChrome'
import { registerProductionZone } from './core/world/WorldZoneRegistry'
import {
  STARTER_ZONE_DEF,
  STARTER_ZONE_GROUND_MANIFEST,
} from './data/maps/starterZoneManifest'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)
applyUiScale(loadUiScale())
if (typeof document !== 'undefined') {
  installWuxiaUiAssets(document.documentElement)
}

const initialLocale = loadSavedLocale()
if (typeof document !== 'undefined') {
  document.documentElement.lang = initialLocale
}

const messages: { vi: typeof vi; en?: typeof vi } = { vi }

const i18n = createI18n({
  legacy: false,
  locale: 'vi',
  fallbackLocale: 'vi',
  messages,
})

const app = createApp(App)
app.use(createPinia())
app.use(i18n)

if (initialLocale === 'en') {
  void ensureLocaleMessages(i18n.global as unknown as I18nLocaleTarget, 'en')
    .then(() => {
      ;(i18n.global.locale as { value: string }).value = 'en'
      app.mount('#app')
    })
    .catch(() => {
      if (typeof document !== 'undefined') {
        document.documentElement.lang = 'vi'
      }
      app.mount('#app')
    })
} else {
  app.mount('#app')
}
