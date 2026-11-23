import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { useWorldHudStore } from './worldHudStore'

function makeSampleSnapshot(overrides: Partial<WorldCombatStateSnapshot> = {}): WorldCombatStateSnapshot {
  return {
    snapshotTimestampMs: 5000,
    zoneId: 'zone_starter_courtyard',
    zoneTierIndex: 0,
    player: {
      id: 'player',
      kind: 'player',
      templateId: 'player',
      spritePackId: 'vo_mon_nam_ba026',
      displayName: 'Vô Danh Hiệp Khách',
      x: 1000,
      y: 746,
      facing: 'south',
      pose: 'idle',
      hp: 160,
      maxHp: 200,
      mp: 75,
      maxMp: 100,
      ward: 12,
      earthArmor: 8,
      alive: true,
      moveSpeedPxPerSec: 120,
      isMoving: false,
      isResting: false,
      isSelectedTarget: false,
      hitFlashRemainingMs: 0,
      activeSeals: [],
    },
    enemies: [
      {
        id: 'enemy_1',
        kind: 'enemy',
        templateId: 'son_tac_bc003',
        spritePackId: 'mob_son_tac_bc003',
        displayName: 'Sơn Tặc Lục Lâm',
        x: 610,
        y: 660,
        facing: 'east',
        pose: 'idle',
        hp: 90,
        maxHp: 120,
        mp: 0,
        maxMp: 0,
        ward: 0,
        earthArmor: 0,
        alive: true,
        moveSpeedPxPerSec: 95,
        isMoving: false,
        isResting: false,
        isSelectedTarget: true,
        tier: 'normal',
        element: 'metal',
        hitFlashRemainingMs: 0,
        activeSeals: [{ element: 'fire', stacks: 2, remainingSec: 4 }],
      },
    ],
    selectedTargetId: 'enemy_1',
    skillSlots: [
      {
        slotId: 'auto',
        keyLabel: '1',
        skillId: 'vo_mon_tam_bo_quyen',
        nameKey: 'skills.vo_mon_tam_bo_quyen.name',
        element: 'wood',
        mpCost: 0,
        cooldownSec: 0,
        remainingCooldownSec: 0,
        engageRangePx: 72,
        isReady: true,
      },
    ],
    vfxEvents: [],
    audioEvents: [],
    isInCombat: true,
    autoCombatEnabled: false,
    isResting: false,
    playerRealmId: 'postnatal',
    playerSectId: null,
    combatExp: 45,
    insightCurrent: 12.5,
    totalInsightGained: 24,
    staminaCurrent: 450,
    staminaMax: 480,
    chuThienRemainderSeconds: 32,
    simTickCount: 42,
    simElapsedSeconds: 0.7,
    ...overrides,
  }
}

describe('useWorldHudStore thin projection', () => {
  it('projects detached combat snapshot fields and selected target seals cleanly', () => {
    setActivePinia(createPinia())
    const store = useWorldHudStore()
    const snap = makeSampleSnapshot()

    store.applySnapshot(snap)
    expect(store.playerHp).toBe(160)
    expect(store.playerWard).toBe(12)
    expect(store.selectedTarget?.id).toBe('enemy_1')
    expect(store.selectedTarget?.activeSeals).toHaveLength(1)

    snap.enemies[0]!.activeSeals[0]!.stacks = 99
    expect(store.selectedTarget?.activeSeals[0]?.stacks).toBe(2)
  })

  it('filters duplicate or sub-minute reload reports and dismisses cleanly', () => {
    setActivePinia(createPinia())
    const store = useWorldHudStore()

    store.setOfflineReport({
      settledAtMs: 2000,
      previousSavedAtMs: 0,
      rawElapsedSeconds: 2,
      clampedElapsedSeconds: 2,
      wasCapped: false,
      idempotentDuplicate: false,
      insightGained: 2,
      staminaRecovered: 0,
      chuThienMinorGained: 0,
      chuThienMajorGained: 0,
      chuThienPerfectGained: 0,
      chuThienRemainderSeconds: 2,
      nguCanDelta: { strength: 0, dexterity: 0, intelligence: 0, attunement: 0, vitality: 0 },
    })
    expect(store.offlineReport).toBeNull()

    store.setOfflineReport({
      settledAtMs: 120_000,
      previousSavedAtMs: 0,
      rawElapsedSeconds: 120,
      clampedElapsedSeconds: 120,
      wasCapped: false,
      idempotentDuplicate: false,
      insightGained: 120,
      staminaRecovered: 20,
      chuThienMinorGained: 2,
      chuThienMajorGained: 0,
      chuThienPerfectGained: 0,
      chuThienRemainderSeconds: 0,
      nguCanDelta: { strength: 0, dexterity: 0, intelligence: 0, attunement: 0, vitality: 0 },
    })
    expect(store.offlineReport?.insightGained).toBe(120)
    store.dismissOfflineReport()
    expect(store.offlineReport).toBeNull()
  })

  it('projects detached M2 progression, equipment, and toggles drawers cleanly', () => {
    setActivePinia(createPinia())
    const store = useWorldHudStore()
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore()

    store.syncM2State({
      slices: coordinator.getDetachedSlices(),
      eligibility: coordinator.getBreakthroughEligibility(),
      effectiveStatCap: 20,
      offlineMaxHours: 8,
      professionCooldownDaysLeft: 0,
    })

    expect(store.equippedCombatKitId).toBe('vo_mon_basic_kit')
    expect(store.effectiveStatCap).toBe(20)
    expect(store.progression).not.toBeNull()
    expect(store.equipment).not.toBeNull()

    store.setActiveM2Drawer('equipment')
    expect(store.activeM2Drawer).toBe('equipment')
    store.setActiveM2Drawer('equipment')
    expect(store.activeM2Drawer).toBeNull()
  })
})
