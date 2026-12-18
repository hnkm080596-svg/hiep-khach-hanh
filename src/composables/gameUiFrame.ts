// Shared 1440x810 proportional UI frame geometry for overlay scaling, tooltips, toasts, and pan/zoom trees.
import { computed, shallowRef } from 'vue'
import { readActiveUiScale } from './uiScale'

export type StageDensity = 'normal' | 'compact' | 'tight'

export const GAME_UI_WIDTH = 1440
export const GAME_UI_HEIGHT = 810

export interface GameUiFrame {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
  readonly stageWidth: number
  readonly stageHeight: number
  readonly scale: number
  readonly fitScale: number
  readonly userScale: number
}

function clampUserScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1
  return Math.max(0.85, Math.min(1.25, scale))
}

/**
 * Compute proportional UI frame bounds within a physical viewport.
 * When respectUserScale is true, virtual stage scales inversely with userScale so panels
 * scale cleanly with --hkh-ui-scale while corners remain pinned and 1065x608 panels never clip.
 * When fillViewport is true, the virtual stage expands to span 100% of the physical viewport at
 * the same proportional scale so 4-corner HUD elements stay anchored to actual screen edges on
 * any aspect ratio (16:9, 21:9 ultrawide, 32:9, 16:10, 4:3, mobile landscape).
 */
export function computeGameUiFrame(
  viewportWidth: number,
  viewportHeight: number,
  options?: {
    readonly baseWidth?: number
    readonly baseHeight?: number
    readonly userScale?: number
    readonly respectUserScale?: boolean
    readonly fillViewport?: boolean
  },
): GameUiFrame {
  const baseWidth = options?.baseWidth ?? GAME_UI_WIDTH
  const baseHeight = options?.baseHeight ?? GAME_UI_HEIGHT
  const userScale = options?.respectUserScale ? clampUserScale(options.userScale ?? readActiveUiScale()) : 1
  const baseStageWidth = Math.round(baseWidth / userScale)
  const baseStageHeight = Math.round(baseHeight / userScale)
  if (viewportWidth <= 0 || viewportHeight <= 0) {
    return {
      left: 0,
      top: 0,
      width: baseWidth,
      height: baseHeight,
      stageWidth: baseStageWidth,
      stageHeight: baseStageHeight,
      scale: userScale,
      fitScale: 1,
      userScale,
    }
  }
  const fitScale = Math.min(viewportWidth / baseWidth, viewportHeight / baseHeight)
  const scale = fitScale * userScale
  if (options?.fillViewport) {
    const stageWidth = Math.max(1, Number((viewportWidth / scale).toFixed(2)))
    const stageHeight = Math.max(1, Number((viewportHeight / scale).toFixed(2)))
    return {
      left: 0,
      top: 0,
      width: viewportWidth,
      height: viewportHeight,
      stageWidth,
      stageHeight,
      scale,
      fitScale,
      userScale,
    }
  }
  const width = baseStageWidth * scale
  const height = baseStageHeight * scale
  return {
    left: (viewportWidth - width) / 2,
    top: (viewportHeight - height) / 2,
    width,
    height,
    stageWidth: baseStageWidth,
    stageHeight: baseStageHeight,
    scale,
    fitScale,
    userScale,
  }
}

let activeOwnerToken: symbol | null = null
const liveFrameRef = shallowRef<GameUiFrame | null>(null)

export function publishLiveGameUiFrame(token: symbol, frame: GameUiFrame): void {
  activeOwnerToken = token
  liveFrameRef.value = frame
}

export function clearLiveGameUiFrame(token: symbol): void {
  if (activeOwnerToken === token) {
    activeOwnerToken = null
    liveFrameRef.value = null
  }
}

export function readGameUiFrame(): GameUiFrame {
  if (liveFrameRef.value) return liveFrameRef.value
  const vw = typeof window !== 'undefined' ? window.innerWidth : GAME_UI_WIDTH
  const vh = typeof window !== 'undefined' ? window.innerHeight : GAME_UI_HEIGHT
  return computeGameUiFrame(vw, vh, { respectUserScale: false })
}

export function useLiveGameUiFrame() {
  return liveFrameRef
}

export function useStageDensity() {
  return computed<StageDensity>(() => {
    const w = liveFrameRef.value?.stageWidth ?? GAME_UI_WIDTH
    const h = liveFrameRef.value?.stageHeight ?? GAME_UI_HEIGHT
    if (w < 1220 || h < 690) return 'tight'
    if (w < 1380 || h < 760) return 'compact'
    return 'normal'
  })
}
