/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BACKEND_MODE?: string
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  readonly VITE_VPS_WS_URL?: string
}

interface HkhDiagnosticSceneManager {
  readonly pause: (key: string) => void
  readonly resume: (key: string) => void
  readonly getScene: (key: string) => unknown
}

interface HkhDiagnosticBridge {
  readonly scene: HkhDiagnosticSceneManager
}

interface HkhDebugBridge {
  readonly setActiveDialogNpcId: (npcId: string | null) => void
  readonly getNpcStates: () => readonly unknown[]
  readonly getLoadedCelPackIds: () => readonly string[]
  readonly getVfxStats: () => {
    readonly meshPackLoaded: boolean
    readonly activeMeshFxCount: number
    readonly activeProjectileCount: number
    readonly activeGroundZoneCount: number
    readonly activeLightCount: number
    readonly totalNativeMeshes: number
    readonly totalNativeTextures: number
  }
}

interface Window {
  __hkhPhaserGame?: import('phaser').Game | HkhDiagnosticBridge
  __HKH_DEBUG__?: HkhDebugBridge
}
