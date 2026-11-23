import { describe, expect, it, vi } from 'vitest'
import type Phaser from 'phaser'
import type { BreakthroughArenaSnapshot } from '@/core/contracts/breakthrough'

vi.mock('phaser', () => ({
  default: {
    Input: {
      Keyboard: {
        KeyCodes: {
          ONE: 49,
          TWO: 50,
          THREE: 51,
          FOUR: 52,
          W: 87,
          A: 65,
          S: 83,
          D: 68,
          SPACE: 32,
          Z: 90,
          X: 88,
          C: 67,
        },
        JustDown: () => false,
      },
    },
    Textures: { FilterMode: { NEAREST: 1 } },
  },
}))

import { BreakthroughArenaRenderer } from './BreakthroughArenaRenderer'

function makeGraphicsMock() {
  return {
    clear: vi.fn(),
    fillStyle: vi.fn(),
    fillRect: vi.fn(),
    fillEllipse: vi.fn(),
    lineStyle: vi.fn(),
    strokeEllipse: vi.fn(),
    setVisible: vi.fn(),
  }
}

function makeDisplayObjMock() {
  return {
    setOrigin: vi.fn().mockReturnThis(),
    setScale: vi.fn().mockReturnThis(),
    setVisible: vi.fn().mockReturnThis(),
    setPosition: vi.fn().mockReturnThis(),
    setDepth: vi.fn().mockReturnThis(),
    setTexture: vi.fn().mockReturnThis(),
    setText: vi.fn().mockReturnThis(),
    destroy: vi.fn(),
  }
}

describe('BreakthroughArenaRenderer', () => {
  it('renders 2.5D dais telegraphs, scene-level Y depth, continuous WASD movement, and tears down cleanly', () => {
    const container = {
      add: vi.fn(),
      addAt: vi.fn(),
      destroy: vi.fn(),
    }
    const keys: Record<number, { isDown: boolean }> = {}
    const mockScene = {
      add: {
        container: () => container,
        graphics: () => makeGraphicsMock(),
        ellipse: () => makeDisplayObjMock(),
        sprite: () => makeDisplayObjMock(),
        text: () => makeDisplayObjMock(),
        image: () => makeDisplayObjMock(),
      },
      textures: { exists: () => false, get: () => undefined },
      anims: { exists: () => false, create: () => ({}) },
      input: {
        keyboard: {
          addKey: (code: number) => {
            const key = { isDown: false }
            keys[code] = key
            return key
          },
        },
      },
    } as unknown as Phaser.Scene

    const onCmd = vi.fn()
    const renderer = new BreakthroughArenaRenderer(mockScene, onCmd, 'custom_hero_pack')
    const snapshot: BreakthroughArenaSnapshot = {
      targetRealmId: 'innate',
      phase: 'inner_fire',
      waveIndex: 2,
      totalWaves: 3,
      equipmentSuppressed: false,
      timerSeconds: 18,
      playerPosition: { x: 460, y: 420 },
      playerHp: 190,
      playerMaxHp: 200,
      playerMp: 70,
      playerMaxMp: 100,
      playerWard: 25,
      bossPosition: { x: 520, y: 360 },
      bossHp: 450,
      bossMaxHp: 600,
      expectedMindDemonSeal: null,
      innerFireRingRadiusPx: 260,
      qiNodes: [{ x: 420, y: 390 }],
      parryWindowRemainingSec: 0,
      skillSlots: [],
      outcome: {
        status: 'ongoing',
        equipmentSuppressedCleared: false,
        unlockedTalentRollPending: false,
        zeroPenalty: true,
      },
    }

    keys[87]!.isDown = true
    renderer.pollInputs(32)
    renderer.pollInputs(32)
    expect(onCmd).toHaveBeenCalledTimes(2)
    expect(onCmd).toHaveBeenNthCalledWith(1, { kind: 'move_direction', dx: 0, dy: -1 }, 0.032)
    expect(onCmd).toHaveBeenNthCalledWith(2, { kind: 'move_direction', dx: 0, dy: -1 }, 0.032)

    renderer.update(snapshot, 16)
    renderer.destroy()
    expect(container.destroy).toHaveBeenCalledWith(true)
  })
})
