/// <reference types="vite/client" />

// Map Creation Studio environment declarations (standalone dev tool app).
// The studio never reads game backend env vars; it only declares what Vite injects.
declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, never>, Record<string, never>, unknown>
  export default component
}
