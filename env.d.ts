/// <reference types="vite/client" />

declare const __WS3D_ASSET_REV__: string | undefined
declare const __APP_VERSION__: string | undefined

interface ImportMetaEnv {
  readonly VITE_BACKEND_MODE?: string
  readonly VITE_CLOUD_ONLY_SAVE?: string
  readonly VITE_ALLOW_SELF_SIGNUP?: string
  readonly VITE_FIREBASE_API_KEY?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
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
  readonly setHeroHairId?: (id: import('@/game/ws3d/ws3dModularWardrobe').ModularHairId) => void
  readonly getHeroHairId?: () => import('@/game/ws3d/ws3dModularWardrobe').ModularHairId
  readonly setHeroOutfitId?: (id: import('@/game/ws3d/ws3dModularWardrobe').ModularOutfitId) => void
  readonly getHeroOutfitId?: () => import('@/game/ws3d/ws3dModularWardrobe').ModularOutfitId
  readonly setEnvironmentMode: (mode: import('@/game/ws3d/ws3dSchema').Ws3dEnvironmentMode) => void
  readonly setQualityProfile: (profile: import('@/game/ws3d/ws3dLivingWorldTypes').Ws3dQualityProfile) => void
  readonly setSeasonMode: (mode: import('@/game/ws3d/ws3dLivingWorldTypes').Ws3dSeasonMode) => void
  readonly setLiveTunerOverrides: (overrides: import('@/game/ws3d/ws3dLivingWorldTypes').Ws3dLiveTunerOverrides) => void
  readonly getLiveTunerState: () => import('@/game/ws3d/Ws3dWorldHost').Ws3dLiveTunerStateSnapshot
  readonly getEnvironmentState: () => import('@/game/ws3d/Ws3dWorldHost').Ws3dEnvironmentStateSnapshot
  readonly getSimulationEnvironmentState?: () => {
    readonly timeOfDay: 'auto' | 'dawn' | 'noon' | 'dusk' | 'night'
    readonly weather: string
    readonly season: string
  }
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

interface HkhKyNgoTestBridge {
  readonly getState: () => import('@/core/orchestration/SessionCoordinatorKyNgoHelper').KyNgoUiSnapshot | null
  readonly forceSpawnNearHero: (stepId: import('@/core/ky-ngo/KyNgoContracts').KyNgoStepId) => import('@/core/ky-ngo/KyNgoContracts').KyNgoActiveSpawn | null
  readonly forceSpawnAtCanonical: (stepId: import('@/core/ky-ngo/KyNgoContracts').KyNgoStepId, zoneId?: string) => import('@/core/ky-ngo/KyNgoContracts').KyNgoActiveSpawn | null
  readonly openModal: () => boolean
  readonly choose: (choiceId: string) => Promise<import('@/core/ky-ngo/KyNgoContracts').KyNgoResolutionOutcome | null>
  readonly abort: (reason?: string) => Promise<void>
  readonly performDailyKarma: () => { readonly ok: boolean; readonly reason?: string }
  readonly triggerHeroClip: (clipName: string, durationSec?: number) => boolean
  readonly openLacThuPuzzle: (choiceId?: string) => boolean
  readonly stepKneelRitual: (targetCount: number) => Promise<import('@/core/ky-ngo/KyNgoContracts').KyNgoResolutionOutcome | null>
  readonly triggerScriptedDefeat: (sourceId: string, reasonKey: string) => boolean
}

interface Window {
  __hkhPhaserGame?: import('phaser').Game | HkhDiagnosticBridge
  __HKH_DEBUG__?: HkhDebugBridge
  __HKH_KY_NGO_TEST__?: HkhKyNgoTestBridge
}
