// Map Creation Studio entry point (standalone dev tool app, R0 ADR-008).
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import StudioApp from './app/StudioApp.vue'
import './app/styles.css'

const app = createApp(StudioApp)
app.use(createPinia())
app.mount('#app')
