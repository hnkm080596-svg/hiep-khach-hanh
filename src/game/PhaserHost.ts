// Dynamic-import world host mounting official HD-2D Three.js overworld and lazy Phaser arena.

import type Phaser from 'phaser'
import type {
  BreakthroughArenaCommand,
  BreakthroughArenaSnapshot,
} from '@/core/contracts/breakthrough'
import type { CombatCommand } from '@/core/contracts/combat'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import { WuxiaAudioBridge } from '@/game/audio/WuxiaAudioBridge'
import type {
  TimeOfDayMode,
  WeatherOverrideMode,
  Ws3dEnvironmentMode,
} from './ws3d/ws3dSchema'

export type { TimeOfDayMode, WeatherOverrideMode, Ws3dEnvironmentMode }

export interface MountPhaserHostOptions {
  readonly container: HTMLElement
  readonly coordinator: SessionCoordinator
  readonly zoneDef: WorldZoneDef
  readonly groundManifest: WorldZoneGroundManifestDef
  readonly initialMuted?: boolean
  readonly initialCollisionDebug?: boolean
  readonly initialWorldInputEnabled?: boolean
  readonly translate?: (key: string) => string
  readonly onClickPortal?: (portalId: string) => void
  readonly onClickRelay?: (relayId: string) => void
  readonly onClickNpc?: (npcId: string) => void
  readonly onReady?: () => void
  readonly onSnapshot?: (snapshot: WorldCombatStateSnapshot) => void
  readonly onZoneTransitionChange?: (transitioning: boolean, zoneId: string) => void
}

export interface MountedPhaserHost {
  dispatchCommand(cmd: CombatCommand): void
  dispatchBreakthroughCommand(cmd: BreakthroughArenaCommand): BreakthroughArenaSnapshot | null
  enterBreakthroughArenaScene(onArenaSnapshot: (snapshot: BreakthroughArenaSnapshot) => void): Promise<void>
  exitBreakthroughArenaScene(): void
  setAudioMuted(muted: boolean): void
  isAudioMuted(): boolean
  setCollisionDebugVisible(visible: boolean): void
  isCollisionDebugVisible(): boolean
  setWorldInputEnabled(enabled: boolean): void
  setGuidingWindTarget(point: { readonly x: number; readonly y: number } | null): void
  setActiveDialogNpcId?(npcId: string | null): void
  setEnvironmentMode?(mode: Ws3dEnvironmentMode): void
  destroy(): void
}

const ARENA_VIEWPORT_WIDTH = 1280
const ARENA_VIEWPORT_HEIGHT = 720

export async function mountPhaserHost(
  options: MountPhaserHostOptions,
): Promise<MountedPhaserHost> {
  const audioBridge = new WuxiaAudioBridge({
    initialMuted: options.initialMuted ?? false,
  })
  const { Ws3dWorldHost } = await import('./ws3d/Ws3dWorldHost')

  const worldHost = new Ws3dWorldHost({
    container: options.container,
    coordinator: options.coordinator,
    zoneDef: options.zoneDef,
    groundManifest: options.groundManifest,
    audioBridge,
    initialCollisionDebug: options.initialCollisionDebug,
    initialWorldInputEnabled: options.initialWorldInputEnabled,
    translate: options.translate,
    onClickPortal: options.onClickPortal,
    onClickRelay: options.onClickRelay,
    onClickNpc: options.onClickNpc,
    onReady: options.onReady,
    onSnapshot: options.onSnapshot,
    onZoneTransitionChange: options.onZoneTransitionChange,
  })

  let arenaGame: Phaser.Game | null = null

  const diagnosticBridge = {
    scene: {
      pause(key: string) {
        if (key === 'WorldScene') {
          worldHost.setPaused(true)
          return
        }
        arenaGame?.scene.pause(key)
      },
      resume(key: string) {
        if (key === 'WorldScene') {
          worldHost.setPaused(false)
          return
        }
        arenaGame?.scene.resume(key)
      },
      getScene(key: string): unknown {
        if (key === 'WorldScene') {
          return worldHost.getWorldSceneDiagnosticProxy()
        }
        return arenaGame?.scene.getScene(key) ?? null
      },
    },
  }

  const debugBridge: HkhDebugBridge = {
    setActiveDialogNpcId: (npcId) => worldHost.setActiveDialogNpcId(npcId),
    getNpcStates: () => worldHost.getNpcDiagnosticStates(),
    getLoadedCelPackIds: () => worldHost.getLoadedCelPackIds(),
    getVfxStats: () => worldHost.getVfxStats(),
  }

  window.__hkhPhaserGame = diagnosticBridge
  window.__HKH_DEBUG__ = debugBridge

  return {
    dispatchCommand(cmd: CombatCommand) {
      worldHost.dispatchCommand(cmd)
    },
    dispatchBreakthroughCommand(cmd: BreakthroughArenaCommand): BreakthroughArenaSnapshot | null {
      void audioBridge.unlock()
      return options.coordinator.dispatchBreakthroughCommand(cmd, 0.016)
    },
    async enterBreakthroughArenaScene(onArenaSnapshot: (snapshot: BreakthroughArenaSnapshot) => void) {
      worldHost.setPaused(true)
      worldHost.detachCanvasFromContainer()

      const [phaserModule, { BreakthroughArenaScene }] = await Promise.all([
        import('phaser'),
        import('./breakthrough/BreakthroughArenaScene'),
      ])
      const PhaserLib = phaserModule.default

      if (!arenaGame) {
        arenaGame = new PhaserLib.Game({
          type: PhaserLib.AUTO,
          parent: options.container,
          width: Math.min(options.zoneDef.width, ARENA_VIEWPORT_WIDTH),
          height: Math.min(options.zoneDef.height, ARENA_VIEWPORT_HEIGHT),
          backgroundColor: '#111714',
          input: { windowEvents: false },
          render: { pixelArt: false, antialias: true, roundPixels: false },
          scale: { mode: PhaserLib.Scale.FIT, autoCenter: PhaserLib.Scale.CENTER_BOTH },
        })
      }

      if (!arenaGame.scene.getScene('BreakthroughArenaScene')) {
        arenaGame.scene.add('BreakthroughArenaScene', BreakthroughArenaScene, true, {
          coordinator: options.coordinator,
          onArenaSnapshot,
        })
      } else {
        arenaGame.scene.start('BreakthroughArenaScene', {
          coordinator: options.coordinator,
          onArenaSnapshot,
        })
      }
    },
    exitBreakthroughArenaScene() {
      if (arenaGame) {
        if (arenaGame.scene.getScene('BreakthroughArenaScene')) {
          arenaGame.scene.stop('BreakthroughArenaScene')
        }
        arenaGame.destroy(true)
        arenaGame = null
      }
      worldHost.attachCanvasToContainer()
      worldHost.setPaused(false)
    },
    setAudioMuted(muted: boolean) {
      audioBridge.setMuted(muted)
      if (!muted) {
        void audioBridge.unlock().then(() => audioBridge.loadManifest())
      }
    },
    isAudioMuted(): boolean {
      return audioBridge.getStatus().muted
    },
    setCollisionDebugVisible(visible: boolean) {
      worldHost.setCollisionDebugVisible(visible)
    },
    isCollisionDebugVisible(): boolean {
      return worldHost.isCollisionDebugVisible()
    },
    setWorldInputEnabled(enabled: boolean) {
      worldHost.setWorldInputEnabled(enabled)
    },
    setGuidingWindTarget(point: { readonly x: number; readonly y: number } | null) {
      worldHost.setGuidingWindTarget(point)
    },
    setActiveDialogNpcId(npcId: string | null) {
      worldHost.setActiveDialogNpcId(npcId)
    },
    setEnvironmentMode(mode: Ws3dEnvironmentMode) {
      worldHost.setEnvironmentMode(mode)
    },
    destroy() {
      if (window.__hkhPhaserGame === diagnosticBridge) {
        delete window.__hkhPhaserGame
      }
      if (window.__HKH_DEBUG__ === debugBridge) {
        delete window.__HKH_DEBUG__
      }
      if (arenaGame) {
        arenaGame.destroy(true)
        arenaGame = null
      }
      worldHost.destroy()
    },
  }
}
