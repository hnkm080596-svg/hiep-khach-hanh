import { useUiNotificationStore } from './uiNotificationStore'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import type { DungeonArenaSnapshot } from '@/core/dungeon/DungeonArenaRuntime'
import type { ConvoyEscortSnapshot } from '@/core/convoy/ConvoyEscortRuntime'
import type { SectExitTrialSnapshot } from '@/core/sect/SectExitTrialRuntime'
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
    const small = { ...store.offlineReport!, chuThienMinorGained: 0 }
    store.setOfflineReport(small)
    expect(store.offlineReport).toBeNull()
    store.setOfflineReport({ ...small, idempotentDuplicate: true })
    expect(useUiNotificationStore().toasts.map(t => t.params)).toEqual([{ seconds: 120, insight: '120.0', stamina: 20 }])
    store.setOfflineReport({ ...small, clampedElapsedSeconds: 301 })
    expect(store.offlineReport?.clampedElapsedSeconds).toBe(301)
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
      effectiveStatCap: 300,
      offlineMaxHours: 8,
      professionCooldownDaysLeft: 0,
    })

    expect(store.equippedCombatKitId).toBe('vo_mon_basic_kit')
    expect(store.effectiveStatCap).toBe(300)
    expect(store.progression).not.toBeNull()
    expect(store.equipment).not.toBeNull()

    store.setActiveM2Drawer('equipment')
    expect(store.activeM2Drawer).toBe('equipment')
    store.setActiveM2Drawer('equipment')
    expect(store.activeM2Drawer).toBeNull()
  })

  it('preserves selectedTarget reference on identical 12.5Hz snapshots and propagates debuff/seal/aura updates cleanly', () => {
    setActivePinia(createPinia())
    const store = useWorldHudStore()
    const makeDebuffSnap = (vitalMask: number) =>
      makeSampleSnapshot({
        enemies: [
          {
            ...makeSampleSnapshot().enemies[0]!,
            jx1Auras: ['phan_chan'],
            activeDebuffs: [
              {
                debuffId: 'tu_tuong_vital',
                visualKind: 'tai_chi_vital',
                stacks: 2,
                maxStacks: 4,
                vitalMask,
                remainingSec: 5,
              },
            ],
          },
        ],
      })

    const snap1 = makeDebuffSnap(1)
    store.applySnapshot(snap1)
    const refAfterFirst = store.selectedTarget
    expect(refAfterFirst?.activeDebuffs?.[0]?.vitalMask).toBe(1)

    // Mutating caller snapshot arrays in place must not mutate detached store state.
    snap1.enemies[0]!.jx1Auras!.push('doc_vu')
    snap1.enemies[0]!.activeDebuffs![0]!.vitalMask = 15
    expect(store.selectedTarget?.jx1Auras).toEqual(['phan_chan'])
    expect(store.selectedTarget?.activeDebuffs?.[0]?.vitalMask).toBe(1)

    // Identical cloned snapshot must keep selectedTarget reference identity (zero 12.5Hz churn).
    store.applySnapshot(makeDebuffSnap(1))
    expect(store.selectedTarget).toBe(refAfterFirst)

    // Changing debuff vitalMask must invalidate equality and update selectedTarget.
    store.applySnapshot(makeDebuffSnap(3))
    expect(store.selectedTarget).not.toBe(refAfterFirst)
    expect(store.selectedTarget?.activeDebuffs?.[0]?.vitalMask).toBe(3)
  })

  it('guards live dungeon, convoy, and sect exit snapshots against identical-reference churn', () => {
    setActivePinia(createPinia())
    const store = useWorldHudStore()

    const arenaBase = {
      dungeonId: 'dungeon_tang_kinh_cac',
      dungeonNameKey: 'dungeons.tangKinhCac.name',
      stage: 'wave_1_elites',
      stageIndex: 1,
      totalStages: 3,
      bossPhase: null,
      bossPhase2TelegraphKey: null,
      bossDamageMultiplier: 1,
      bossNameKey: null,
      bossHp: 0,
      bossMaxHp: 0,
      livingEnemyCount: 1,
      totalWaveEnemyCount: 1,
      totalDamageDealt: 0,
      chestClaimUnlocked: false,
      bonusTanTuScrollId: null,
      rewardOfferId: null,
      staminaLost: 0,
      previousZoneId: 'town_lac_duong',
      enemies: [{ id: 'e1', nameKey: 'e.name', spritePackId: 'mob_son_tac_bc003', isBoss: false, hp: 100, maxHp: 100, alive: true, x: 10, y: 20 }],
      startedAtMs: 1000,
      endedAtMs: null,
    } as unknown as DungeonArenaSnapshot

    store.setActiveDungeonArena(arenaBase)
    const arenaRef = store.activeDungeonArena
    store.setActiveDungeonArena(structuredClone(arenaBase))
    expect(store.activeDungeonArena).toBe(arenaRef)
    store.setActiveDungeonArena({ ...arenaBase, enemies: [{ ...arenaBase.enemies[0]!, hp: 80 }] })
    expect(store.activeDungeonArena).not.toBe(arenaRef)
    expect(store.activeDungeonArena?.enemies[0]?.hp).toBe(80)

    const convoyBase = {
      status: 'in_progress',
      routeId: 'convoy_tier_normal',
      routeNameKey: 'convoy.routes.normal.name',
      tier: 'normal',
      originZoneId: 'town_gia_hung',
      roadZoneId: 'road_so_cap_giang_nam',
      destinationZoneId: 'town_lac_duong',
      cartHp: 1200,
      cartMaxHp: 1200,
      cartHpRatio: 1,
      progress01: 0.25,
      cartPosition: { x: 100, y: 200 },
      waypoints: [],
      triggeredAmbushCount: 0,
      totalAmbushWaves: 2,
      ambushActive: false,
      livingBanditCount: 0,
      bandits: [],
      activityEnergySpent: 30,
      silverPayout: 180,
      depositSilver: 45,
      depositReturned: 0,
      depositLost: 0,
      startedAtMs: 2000,
      endedAtMs: null,
    } as unknown as ConvoyEscortSnapshot

    store.setActiveEscortConvoy(convoyBase)
    const convoyRef = store.activeEscortConvoy
    store.setActiveEscortConvoy(structuredClone(convoyBase))
    expect(store.activeEscortConvoy).toBe(convoyRef)
    store.setActiveEscortConvoy({ ...convoyBase, progress01: 0.35 })
    expect(store.activeEscortConvoy).not.toBe(convoyRef)

    const trialBase = {
      status: 'active',
      formationId: 'thap_bat_dong_nhan',
      nameKey: 'sectExit.name',
      arenaZoneId: 'sect_tung_son_thieu_lam',
      returnZoneId: 'sect_tung_son_thieu_lam',
      currentWave: 1,
      totalWaves: 3,
      livingEnemyCount: 6,
      totalEnemiesDefeated: 0,
      totalFormationEnemies: 18,
      sharedDamageLink: false,
      reflectRate: 0.25,
      lawfulExitCleared: false,
      penaltySilver: 0,
      staminaLost: 0,
      enemies: [],
      startedAtMs: 3000,
      endedAtMs: null,
    } as unknown as SectExitTrialSnapshot

    store.setActiveSectExitTrial(trialBase)
    const trialRef = store.activeSectExitTrial
    store.setActiveSectExitTrial(structuredClone(trialBase))
    expect(store.activeSectExitTrial).toBe(trialRef)
    store.setActiveSectExitTrial({ ...trialBase, currentWave: 2 })
    expect(store.activeSectExitTrial).not.toBe(trialRef)
  })

  it('keeps drawer open via openM2Drawer without toggling closed and resets session HUD state while preserving audioMuted', () => {
    setActivePinia(createPinia())
    const store = useWorldHudStore()
    store.openM2Drawer('cong_tuong_forge')
    expect(store.activeM2Drawer).toBe('cong_tuong_forge')
    store.openM2Drawer('cong_tuong_forge')
    expect(store.activeM2Drawer).toBe('cong_tuong_forge')

    store.setAudioMuted(true)
    store.setSaveQuarantined(true)
    store.setRelayModalOpen(true)
    store.openKyNgoModal()
    store.resetSessionHudState()

    expect(store.audioMuted).toBe(true)
    expect(store.activeM2Drawer).toBeNull()
    expect(store.saveQuarantined).toBe(false)
    expect(store.relayModalOpen).toBe(false)
    expect(store.kyNgoModalOpen).toBe(false)
  })
})
