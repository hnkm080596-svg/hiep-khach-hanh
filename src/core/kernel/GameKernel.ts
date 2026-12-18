// Pluggable GameKernel orchestrating hot-swappable GameFeatureModules.
// Enforces Rule A1 (each module owns its own mutable state & save slice),
// Rule A2 (zero presentation imports), and SAVE_RESTORE_PHASES (restore -> reset -> settle).

import {
  CLAIM_POOL_FULL_REFILL_SECONDS,
  DEFAULT_MAX_OFFLINE_SECONDS,
} from '../foundation/clock'
import { SAVE_RESTORE_PHASES, type SaveRestorePhase } from '../foundation/saveContracts'
import { TimeAuthority } from '../idle/TimeAuthority'
import { KernelEventBus, type KernelDomainEvent } from './KernelEventBus'
import type {
  GameFeatureModule,
  KernelCommand,
  KernelCommandResult,
  KernelModuleContext,
  KernelOfflineSettleInput,
  StatContribution,
  StatLayerIndex,
} from './GameModule'

interface RegisteredModuleEntry {
  readonly module: GameFeatureModule<unknown>
  state: unknown
  readonly sliceKey: string
  readonly priority: number
}

export interface KernelRestoreResult {
  readonly executedPhases: readonly SaveRestorePhase[]
  readonly restoredModuleIds: readonly string[]
  readonly offlineReportsByModule: Readonly<Record<string, Readonly<Record<string, unknown>>>>
}

export interface GameKernelOptions {
  readonly nowMs?: () => number
}

export class GameKernel {
  private static readonly MAX_DISPATCH_DEPTH = 8
  private readonly nowMsProvider: () => number
  private readonly eventBus = new KernelEventBus()
  private readonly entries = new Map<string, RegisteredModuleEntry>()
  private orderedEntries: RegisteredModuleEntry[] = []
  private dispatchDepth = 0
  private stateEpoch = 0

  getStateEpoch(): number {
    return this.stateEpoch
  }

  constructor(options: GameKernelOptions = {}) {
    if (options.nowMs) {
      this.nowMsProvider = options.nowMs
    } else {
      const clock = new TimeAuthority()
      this.nowMsProvider = () => clock.now()
    }
  }

  registerModule<TState>(module: GameFeatureModule<TState>): void {
    if (this.entries.has(module.id)) {
      throw new Error(`GameKernel: module '${module.id}' is already registered`)
    }
    const nowMs = this.safeNowMs()
    const entry: RegisteredModuleEntry = {
      module: module as GameFeatureModule<unknown>,
      state: module.createInitialState(nowMs),
      sliceKey: module.saveSliceKey ?? module.id,
      priority: module.priority ?? 100,
    }
    this.entries.set(module.id, entry)
    this.rebuildOrder()

    if (entry.module.onEvent) {
      this.eventBus.subscribe(module.id, (event: KernelDomainEvent) => {
        const live = this.entries.get(module.id)
        if (!live || !live.module.onEvent) return
        live.module.onEvent(live.state, event, this.createContext(module.id))
      })
    }
  }

  unregisterModule(moduleId: string): boolean {
    if (!this.entries.has(moduleId)) return false
    this.eventBus.unsubscribe(moduleId)
    this.entries.delete(moduleId)
    this.rebuildOrder()
    this.stateEpoch += 1
    return true
  }

  hasModule(moduleId: string): boolean {
    return this.entries.has(moduleId)
  }

  listModuleIds(): readonly string[] {
    return this.orderedEntries.map((entry) => entry.module.id)
  }

  getDetachedSlice<TState = unknown>(moduleId: string): TState | undefined {
    const entry = this.entries.get(moduleId)
    if (!entry) return undefined
    return structuredClone(entry.state) as TState
  }

  /** Read a primitive scalar metric from a module without deep-cloning its entire state slice. */
  selectModuleMetric<TState = unknown>(
    moduleId: string,
    selector: (state: Readonly<TState>) => number | boolean | string | null,
  ): number | boolean | string | null | undefined {
    const entry = this.entries.get(moduleId)
    if (!entry) return undefined
    return selector(entry.state as Readonly<TState>)
  }

  saveAllSlices(): Record<string, unknown> {
    const out: Record<string, unknown> = {}
    for (const entry of this.orderedEntries) {
      out[entry.sliceKey] = structuredClone(entry.state)
    }
    return out
  }

  restoreSlices(rawSlices: Readonly<Record<string, unknown>>, nowMsOverride?: number): void {
    const nowMs = this.sanitizeMs(nowMsOverride ?? this.safeNowMs())
    for (const entry of this.orderedEntries) {
      const raw = rawSlices[entry.sliceKey]
      entry.state =
        raw === undefined
          ? entry.module.createInitialState(nowMs)
          : entry.module.validateState(raw, nowMs)
    }
    this.stateEpoch += 1
  }

  resetAllRuntime(): void {
    for (const entry of this.orderedEntries) {
      entry.module.resetRuntime?.(entry.state, this.createContext(entry.module.id))
    }
    this.stateEpoch += 1
  }

  settleAllOffline(
    previousSavedWallMs: number,
    nowMsOverride?: number,
    maxChuThienSeconds: number = DEFAULT_MAX_OFFLINE_SECONDS,
  ): Readonly<Record<string, Readonly<Record<string, unknown>>>> {
    const nowMs = this.sanitizeMs(nowMsOverride ?? this.safeNowMs())
    const safePrevMs = this.sanitizeMs(previousSavedWallMs)
    const rawElapsedSeconds = Math.max(0, (nowMs - safePrevMs) / 1000)
    const safeMaxChuThien = Math.max(0, Number.isFinite(maxChuThienSeconds) ? maxChuThienSeconds : 0)
    const settleInput: KernelOfflineSettleInput = {
      previousSavedWallMs: safePrevMs,
      nowMs,
      rawElapsedSeconds,
      chuThienClampedSeconds: Math.min(rawElapsedSeconds, safeMaxChuThien),
      poolElapsedSeconds: Math.min(rawElapsedSeconds, CLAIM_POOL_FULL_REFILL_SECONDS),
    }

    const offlineReports: Record<string, Readonly<Record<string, unknown>>> = {}
    for (const entry of this.orderedEntries) {
      const report = entry.module.settleOffline?.(
        entry.state,
        settleInput,
        this.createContext(entry.module.id),
      )
      if (report) {
        offlineReports[entry.module.id] = structuredClone(report)
      }
    }
    if (offlineReports && Object.keys(offlineReports).length >= 0) {
      this.stateEpoch += 1
    }
    return offlineReports
  }

  restoreAndSettle(
    rawSlices: Readonly<Record<string, unknown>>,
    previousSavedWallMs: number,
    nowMsOverride?: number,
    maxChuThienSeconds: number = DEFAULT_MAX_OFFLINE_SECONDS,
  ): KernelRestoreResult {
    const phases: SaveRestorePhase[] = []
    this.restoreSlices(rawSlices, nowMsOverride)
    phases.push(SAVE_RESTORE_PHASES[0])

    this.resetAllRuntime()
    phases.push(SAVE_RESTORE_PHASES[1])

    const offlineReports = this.settleAllOffline(previousSavedWallMs, nowMsOverride, maxChuThienSeconds)
    phases.push(SAVE_RESTORE_PHASES[2])

    return {
      executedPhases: phases,
      restoredModuleIds: this.listModuleIds(),
      offlineReportsByModule: offlineReports,
    }
  }

  step1Hz(dtSeconds: number): void {
    const safeDt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0
    if (safeDt <= 0) return
    let mutated = false
    for (const entry of this.orderedEntries) {
      if (!entry.module.onTick1Hz) continue
      const tickRes = entry.module.onTick1Hz(entry.state, safeDt, this.createContext(entry.module.id))
      if (tickRes !== false) mutated = true
    }
    if (mutated) this.stateEpoch += 1
  }

  step60Hz(dtSeconds: number): void {
    const safeDt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0
    if (safeDt <= 0) return
    for (const entry of this.orderedEntries) {
      if (!entry.module.onTick60Hz) continue
      entry.module.onTick60Hz(entry.state, safeDt, this.createContext(entry.module.id))
    }
  }

  collectStatContributions(): Readonly<Record<StatLayerIndex, readonly StatContribution[]>> {
    const byLayer: Record<StatLayerIndex, StatContribution[]> = {
      0: [],
      1: [],
      2: [],
      3: [],
      4: [],
      5: [],
      6: [],
    }
    for (const entry of this.orderedEntries) {
      const list = entry.module.contributeStats?.(entry.state, this.createContext(entry.module.id))
      if (!list) continue
      for (const item of list) {
        byLayer[item.layer].push(structuredClone(item))
      }
    }
    return byLayer
  }

  dispatchCommand(command: KernelCommand): KernelCommandResult {
    if (this.dispatchDepth >= GameKernel.MAX_DISPATCH_DEPTH) {
      return { ok: false, reason: 'command_recursion_limit_exceeded' }
    }
    const entry = this.entries.get(command.moduleId)
    if (!entry) {
      return { ok: false, reason: 'module_not_registered' }
    }
    if (!entry.module.handleCommand) {
      return { ok: false, reason: 'module_has_no_command_handler' }
    }
    this.dispatchDepth += 1
    try {
      const res = entry.module.handleCommand(
        entry.state,
        command.action,
        command.payload,
        this.createContext(entry.module.id),
      )
      if (res.ok && !command.action.startsWith('peek_') && !res.epochNeutral) {
        this.stateEpoch += 1
      }
      return res
    } finally {
      this.dispatchDepth -= 1
    }
  }

  emitEvent(
    type: string,
    payload: Readonly<Record<string, unknown>>,
    sourceModuleId = 'orchestrator',
  ): void {
    this.stateEpoch += 1
    this.eventBus.emit({
      type,
      sourceModuleId,
      timestampMs: this.safeNowMs(),
      payload,
    })
  }

  exportModuleUiContract(moduleId: string): Readonly<Record<string, unknown>> | undefined {
    const entry = this.entries.get(moduleId)
    if (!entry?.module.exportUiContract) return undefined
    const exported = entry.module.exportUiContract(
      entry.state,
      this.createContext(entry.module.id),
    )
    return exported ? structuredClone(exported) : undefined
  }

  exportAllUiContracts(): Readonly<Record<string, Readonly<Record<string, unknown>>>> {
    const contracts: Record<string, Readonly<Record<string, unknown>>> = {}
    for (const entry of this.orderedEntries) {
      const exported = entry.module.exportUiContract?.(
        entry.state,
        this.createContext(entry.module.id),
      )
      if (exported) {
        contracts[entry.module.id] = structuredClone(exported)
      }
    }
    return contracts
  }

  private createContext(sourceModuleId: string): KernelModuleContext {
    return {
      nowMs: () => this.safeNowMs(),
      emit: (type, payload, options) => {
        if (!options?.epochNeutral) this.stateEpoch += 1
        this.eventBus.emit({
          type,
          sourceModuleId,
          timestampMs: this.safeNowMs(),
          payload,
        })
      },
      dispatchCommand: (command) => this.dispatchCommand(command),
      getReadonlyState: <TState>(targetId: string): Readonly<TState> | undefined => {
        const target = this.entries.get(targetId)
        if (!target) return undefined
        return structuredClone(target.state) as Readonly<TState>
      },
      hasModule: (targetId: string) => this.entries.has(targetId),
      collectStatContributions: () => this.collectStatContributions(),
    }
  }

  private rebuildOrder(): void {
    this.orderedEntries = Array.from(this.entries.values()).sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority
      return a.module.id.localeCompare(b.module.id)
    })
  }

  private safeNowMs(): number {
    return this.sanitizeMs(this.nowMsProvider())
  }

  private sanitizeMs(ms: number): number {
    return Number.isFinite(ms) && ms >= 0 ? Math.trunc(ms) : 0
  }
}
