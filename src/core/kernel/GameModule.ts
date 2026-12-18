// Pluggable Feature Module contract (v3.1.1).
// Every domain (PianXiang, XinfaDeck, Body, MingJi, DuongThanh, Homestead, SixArts, Sects, etc.)
// implements this narrow interface so modules can be plugged in or unplugged cleanly without core edits.

import type { KernelDomainEvent } from './KernelEventBus'

export type StatLayerIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6

export type KernelPianXiangKey = 'yin' | 'rou' | 'yang' | 'gang' | 'du'

export interface StatContribution {
  readonly sourceId: string
  readonly layer: StatLayerIndex
  readonly flatStats?: Readonly<Partial<Record<string, number>>>
  readonly pctStats?: Readonly<Partial<Record<string, number>>>
  readonly pianXiang?: Readonly<Partial<Record<KernelPianXiangKey, number>>>
  readonly tags?: readonly string[]
}

export interface KernelCommand {
  readonly moduleId: string
  readonly action: string
  readonly payload?: Readonly<Record<string, unknown>>
}

export interface KernelCommandResult {
  readonly ok: boolean
  readonly reason?: string
  readonly data?: Readonly<Record<string, unknown>>
  readonly epochNeutral?: boolean
}

export interface KernelOfflineSettleInput {
  readonly previousSavedWallMs: number
  readonly nowMs: number
  readonly rawElapsedSeconds: number
  readonly chuThienClampedSeconds: number
  readonly poolElapsedSeconds: number
}

export interface KernelEmitOptions {
  readonly epochNeutral?: boolean
}

export interface KernelModuleContext {
  readonly nowMs: () => number
  readonly emit: (type: string, payload?: Readonly<Record<string, unknown>>, options?: KernelEmitOptions) => void
  readonly dispatchCommand: (command: KernelCommand) => KernelCommandResult
  readonly getReadonlyState: <TState>(moduleId: string) => Readonly<TState> | undefined
  readonly hasModule: (moduleId: string) => boolean
  readonly collectStatContributions?: () => Readonly<Record<StatLayerIndex, readonly StatContribution[]>>
}

export interface GameFeatureModule<TState = Record<string, unknown>> {
  readonly id: string
  readonly saveSliceKey?: string
  readonly priority?: number
  createInitialState(nowMs: number): TState
  validateState(raw: unknown, nowMs: number): TState
  resetRuntime?(state: TState, ctx: KernelModuleContext): void
  settleOffline?(
    state: TState,
    input: KernelOfflineSettleInput,
    ctx: KernelModuleContext,
  ): Readonly<Record<string, unknown>> | void
  onTick1Hz?(state: TState, dtSeconds: number, ctx: KernelModuleContext): boolean | void
  onTick60Hz?(state: TState, dtSeconds: number, ctx: KernelModuleContext): void
  contributeStats?(state: TState, ctx: KernelModuleContext): readonly StatContribution[]
  handleCommand?(
    state: TState,
    action: string,
    payload: Readonly<Record<string, unknown>> | undefined,
    ctx: KernelModuleContext,
  ): KernelCommandResult
  onEvent?(state: TState, event: KernelDomainEvent, ctx: KernelModuleContext): void
  exportUiContract?(state: TState, ctx: KernelModuleContext): Readonly<Record<string, unknown>>
}
