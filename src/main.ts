// Application bootstrap wiring Pinia, vue-i18n, starter world registration, and root App.

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import App from './App.vue'
import vi from './locales/vi.json'
import en from './locales/en.json'
import { registerProductionZone } from './core/world/WorldZoneRegistry'
import {
  STARTER_ZONE_DEF,
  STARTER_ZONE_GROUND_MANIFEST,
} from './data/maps/starterZoneManifest'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

const i18n = createI18n({
  legacy: false,
  locale: 'vi',
  fallbackLocale: 'en',
  messages: { vi, en },
})

const app = createApp(App)
app.use(createPinia())
app.use(i18n)
app.mount('#app')
