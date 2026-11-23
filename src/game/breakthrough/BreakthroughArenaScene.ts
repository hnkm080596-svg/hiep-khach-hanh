// Phaser 4 scene driving BreakthroughArenaRuntime frames and BreakthroughArenaRenderer visuals.

import Phaser from 'phaser'
import {
  BREAKTHROUGH_ARENA_DIMENSIONS,
  type BreakthroughArenaCommand,
  type BreakthroughArenaSnapshot,
} from '@/core/contracts/breakthrough'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { BreakthroughArenaRenderer } from './BreakthroughArenaRenderer'

export interface BreakthroughArenaSceneInitData {
  readonly coordinator: SessionCoordinator
  readonly onArenaSnapshot?: (snapshot: BreakthroughArenaSnapshot) => void
}

export class BreakthroughArenaScene extends Phaser.Scene {
  private initData: BreakthroughArenaSceneInitData | null = null
  private arenaRenderer: BreakthroughArenaRenderer | null = null
  private lastSnapshot: BreakthroughArenaSnapshot | null = null
  private lastSavedWaveIndex = 1
  private settledNotified = false
  private destroyed = false

  constructor() {
    super({ key: 'BreakthroughArenaScene' })
  }

  public init(data: BreakthroughArenaSceneInitData): void {
    this.initData = data
    this.lastSnapshot = data.coordinator.getBreakthroughArenaSnapshot()
    this.lastSavedWaveIndex = this.lastSnapshot?.waveIndex ?? 1
    this.settledNotified = false
    this.destroyed = false
  }

  public create(): void {
    const data = this.initData
    if (!data) return

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanupScene())
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this.cleanupScene())

    const playerPackId = data.coordinator.getSnapshot().player.spritePackId
    this.arenaRenderer = new BreakthroughArenaRenderer(
      this,
      (cmd, dtSec) => this.handleCommand(cmd, dtSec),
      playerPackId,
    )

    const { width, height, daisCenter } = BREAKTHROUGH_ARENA_DIMENSIONS
    this.cameras.main.setBounds(0, 0, width, height)
    this.cameras.main.centerOn(daisCenter.x, daisCenter.y)

    if (this.lastSnapshot) {
      this.arenaRenderer.update(this.lastSnapshot, 0)
      data.onArenaSnapshot?.(this.lastSnapshot)
    }
  }

  private handleCommand(cmd: BreakthroughArenaCommand, dtSeconds = 0.016): void {
    const data = this.initData
    if (!data || this.destroyed || this.settledNotified) return
    const next = data.coordinator.dispatchBreakthroughCommand(cmd, dtSeconds)
    if (next) {
      this.lastSnapshot = next
      if (next.outcome.status !== 'ongoing') {
        this.settledNotified = true
        data.coordinator.saveNow()
      } else if (next.waveIndex !== this.lastSavedWaveIndex) {
        this.lastSavedWaveIndex = next.waveIndex
        data.coordinator.saveNow()
      }
      this.arenaRenderer?.update(next, 0)
      data.onArenaSnapshot?.(next)
    }
  }

  public update(_time: number, delta: number): void {
    const data = this.initData
    if (!data || this.destroyed || this.settledNotified) return

    this.arenaRenderer?.pollInputs(delta)
    data.coordinator.stepFrame(delta)

    const liveSnap = data.coordinator.getBreakthroughArenaSnapshot()
    if (liveSnap) {
      this.lastSnapshot = liveSnap
      if (liveSnap.waveIndex !== this.lastSavedWaveIndex) {
        this.lastSavedWaveIndex = liveSnap.waveIndex
        data.coordinator.saveNow()
      }
      this.arenaRenderer?.update(liveSnap, delta)
      data.onArenaSnapshot?.(liveSnap)
      return
    }

    const finalOutcome = data.coordinator.getLastBreakthroughOutcome()
    if (finalOutcome && this.lastSnapshot) {
      const settledSnap: BreakthroughArenaSnapshot = {
        ...this.lastSnapshot,
        outcome: finalOutcome,
      }
      this.lastSnapshot = settledSnap
      this.settledNotified = true
      data.coordinator.saveNow()
      this.arenaRenderer?.update(settledSnap, 0)
      data.onArenaSnapshot?.(settledSnap)
    }
  }

  private cleanupScene(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.arenaRenderer?.destroy()
    this.arenaRenderer = null
  }
}
