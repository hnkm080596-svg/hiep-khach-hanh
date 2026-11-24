// Unit tests for SaveCoordinator, slice validators, LocalSaveRepository, and detachment invariants.

import { describe, expect, it } from 'vitest'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'
import { SAVE_SCHEMA_VERSION } from '@/core/foundation/saveContracts'
import { assertSaveEnvelopeV1Invariants } from './invariants'
import { createInMemorySaveStorage, LocalSaveRepository } from './LocalSaveRepository'
import { createDefaultM2SaveV1Slices, createDefaultSaveV1Slices, SaveCoordinator } from './SaveCoordinator'

describe('Save v1 slices, repository, and coordinator', () => {
  it('roundtrips Save v1 slices cleanly with strict structuredClone detachment', () => {
    const repo = new LocalSaveRepository(createInMemorySaveStorage())
    const coordinator = new SaveCoordinator(repo)
    const initial = createDefaultSaveV1Slices(1000)
    initial.player.baseStats.strength = 25.5
    initial.player.insightCurrent = 120
    initial.player.totalInsightGained = 250
    initial.player.combatExp = 400
    initial.player.chuThienRemainderSeconds = 37.5

    const saved = coordinator.saveSlices(initial, 5000)
    assertSaveEnvelopeV1Invariants(saved)

    // Mutating caller object after save must not corrupt stored repository state.
    initial.player.baseStats.strength = 9999

    const loaded = coordinator.loadFromRepository()
    expect(loaded.ok).toBe(true)
    expect(loaded.envelope?.version).toBe(SAVE_SCHEMA_VERSION)
    expect(loaded.envelope?.savedAtMs).toBe(5000)
    expect(loaded.slices?.player.baseStats.strength).toBe(25.5)
    expect(loaded.slices?.player.chuThienRemainderSeconds).toBe(37.5)
    expect(loaded.slices?.clock.lastSavedWallMs).toBe(5000)
  })

  it('rejects corrupt JSON, wrong version, unknown strict keys, and non-monotonic insight', () => {
    const storage = createInMemorySaveStorage()
    storage.setItem('test_key', '{bad json')
    const repo = new LocalSaveRepository(storage, 'test_key')
    const coordinator = new SaveCoordinator(repo)

    expect(coordinator.loadFromRepository().ok).toBe(false)

    const valid = createDefaultSaveV1Slices(1000)
    const badInsight = structuredClone(valid)
    badInsight.player.insightCurrent = 500
    badInsight.player.totalInsightGained = 100
    expect(
      coordinator.parseAndValidateEnvelope({
        version: 1,
        savedAtMs: 1000,
        slices: badInsight,
      }).ok,
    ).toBe(false)

    expect(
      coordinator.parseAndValidateEnvelope({
        version: 2,
        savedAtMs: 1000,
        slices: valid,
      }).ok,
    ).toBe(false)

    expect(
      coordinator.parseAndValidateEnvelope({
        version: 1,
        savedAtMs: 1000,
        slices: {
          ...valid,
          clock: { ...valid.clock, unknownField: 1 },
        },
      }).ok,
    ).toBe(false)
  })

  it('roundtrips M2 progression + equipment slices and rejects cross-slice invariant violations', () => {
    const repo = new LocalSaveRepository(createInMemorySaveStorage())
    const coordinator = new SaveCoordinator(repo)
    const m2 = createDefaultM2SaveV1Slices(2000)
    m2.progression.unlockedPassiveIds = ['p1', 'p2', 'p3', 'p4', 'p5']
    m2.progression.equippedPassiveIds = ['p1', 'p2', 'p3', 'p4']
    m2.equipment.bag.push(
      createEquipmentItemInstance({
        instanceId: 'blade_1',
        templateId: 'iron_dao_t0',
        nameKey: 'n',
        slotId: 'weapon',
        tierIndex: 0,
        rarity: 'common',
        origin: 'merchant',
      }),
    )

    const env = coordinator.saveSlices(m2, 3000)
    const loaded = coordinator.loadFromRepository()
    expect(loaded.ok).toBe(true)
    expect(loaded.slices?.progression?.equippedPassiveIds).toEqual(['p1', 'p2', 'p3', 'p4'])
    expect(loaded.slices?.equipment?.bag).toHaveLength(1)
    expect(env.slices.progression).toBeDefined()

    // Exceeding postnatal 4 passive slot cap (4 + realmIndex 0) must fail cross-slice invariant.
    const tooManyPassives = structuredClone(m2)
    tooManyPassives.progression.equippedPassiveIds = ['p1', 'p2', 'p3', 'p4', 'p5']
    expect(
      coordinator.parseAndValidateEnvelope({ version: 1, savedAtMs: 3000, slices: tooManyPassives }).ok,
    ).toBe(false)

    // Unowned combat kit in combatSlice must fail cross-slice invariant.
    const unownedKit = structuredClone(m2)
    unownedKit.combat.equippedCombatKitId = 'thanh_phong_kiem_quyet'
    expect(
      coordinator.parseAndValidateEnvelope({ version: 1, savedAtMs: 3000, slices: unownedKit }).ok,
    ).toBe(false)
  })

  it('validates M3 sectSlice persistence, Thieu Lam persisted state, betrayal locks, and M1 legacy omit', () => {
    const repo = new LocalSaveRepository(createInMemorySaveStorage())
    const coordinator = new SaveCoordinator(repo)
    expect(coordinator.registry.listKeys()).toContain('sect')

    // Legacy M1 save without sect slice loads cleanly.
    const legacyM1 = createDefaultSaveV1Slices(1000)
    const legacySaved = coordinator.saveSlices(legacyM1, 2000)
    expect(legacySaved.slices.sect).toBeUndefined()
    expect(coordinator.loadFromRepository().ok).toBe(true)

    // M3 save with active Thieu Lam tuc_gia state roundtrips cleanly.
    const m3 = createDefaultM2SaveV1Slices(1000)
    m3.player.sectId = 'thieu_lam'
    m3.sect.activeSectId = 'thieu_lam'
    m3.sect.rankId = 'tl_ky_danh_de_tu'
    m3.sect.contribution = 180
    m3.sect.sectStateById.thieu_lam = {
      sectElement: 'metal',
      branch: 'tuc_gia',
      phatPhapPoints: 30,
      martialPathMasteryFlags: { quyenUnlocked: true, conUnlocked: false, daoUnlocked: false },
      penanceRemainingSeconds: 0,
      tangKinhCacFrozen: false,
      lastWeeklyChoreBucket: -1,
      woodenDummyCleared: false,
      eighteenBronzeCleared: false,
      lawfulExitCleared: false,
    }
    coordinator.saveSlices(m3, 4000)
    const loadedM3 = coordinator.loadFromRepository()
    expect(loadedM3.ok).toBe(true)
    expect(loadedM3.slices?.sect?.rankId).toBe('tl_ky_danh_de_tu')

    // Reject tuc_gia state violating phatPhapPoints <= 45 cap.
    const badCap = structuredClone(m3)
    ;(badCap.sect.sectStateById.thieu_lam as { phatPhapPoints: number }).phatPhapPoints = 80
    expect(
      coordinator.parseAndValidateEnvelope({ version: 1, savedAtMs: 4000, slices: badCap }).ok,
    ).toBe(false)

    // Reject player.sectId divergence or equipped locked sect kit.
    const diverged = structuredClone(m3)
    diverged.player.sectId = null
    expect(
      coordinator.parseAndValidateEnvelope({ version: 1, savedAtMs: 4000, slices: diverged }).ok,
    ).toBe(false)

    const equippedLocked = structuredClone(m3)
    equippedLocked.progression.ownedCombatHeartMethodIds.push('shaolin_la_han_ban_nhuoc')
    equippedLocked.combat.equippedCombatKitId = 'shaolin_la_han_ban_nhuoc'
    equippedLocked.sect.lockedSectHeartMethodIds = ['shaolin_la_han_ban_nhuoc']
    expect(
      coordinator.parseAndValidateEnvelope({ version: 1, savedAtMs: 4000, slices: equippedLocked }).ok,
    ).toBe(false)
  })

  it('validates M7 multiplayerSlice persistence, roundtrip, and M1-M6 omit parity', () => {
    const repo = new LocalSaveRepository(createInMemorySaveStorage())
    const coordinator = new SaveCoordinator(repo)
    expect(coordinator.registry.listKeys()).toContain('multiplayer')

    const m7 = createDefaultM2SaveV1Slices(1000)
    m7.multiplayer.preferredShardId = 'town_gia_hung#1'
    m7.multiplayer.duelWins = 7
    m7.multiplayer.coopClears = 3
    m7.multiplayer.stolenContrabandSilver = 550
    coordinator.saveSlices(m7, 5000)
    const loaded = coordinator.loadFromRepository()
    expect(loaded.ok).toBe(true)
    expect(loaded.slices?.multiplayer?.preferredShardId).toBe('town_gia_hung#1')
    expect(loaded.slices?.multiplayer?.duelWins).toBe(7)
    expect(loaded.slices?.multiplayer?.coopClears).toBe(3)

    const omitM7 = structuredClone(m7) as Record<string, unknown>
    delete omitM7.multiplayer
    expect(
      coordinator.parseAndValidateEnvelope({ version: 1, savedAtMs: 5000, slices: omitM7 }).ok,
    ).toBe(true)
  })

  it('maintains Save v1 backward compatibility for legacy saves omitting jianghu and qualifications', () => {
    const repo = new LocalSaveRepository(createInMemorySaveStorage())
    const coordinator = new SaveCoordinator(repo)
    const modern = createDefaultM2SaveV1Slices(2_000)
    modern.player.jianghu = { insight: 42, karma: 250, reputation: 800, fortune: 75 }
    modern.progression.qualifications = {
      weapons: { fist: 30, sword: 120, saber: 0, spear_staff: 0, dual_dagger: 0, hidden_flute: 45 },
      elements: { wood: 10, fire: 0, earth: 90, metal: 20, water: 15 },
    }
    coordinator.saveSlices(modern, 3_000)
    const loadedModern = coordinator.loadFromRepository()
    expect(loadedModern.ok).toBe(true)
    expect(loadedModern.slices?.player.jianghu).toEqual(modern.player.jianghu)
    expect(loadedModern.slices?.progression?.qualifications).toEqual(modern.progression.qualifications)

    // Strip new optional fields to simulate an existing legacy Save v1 payload.
    const legacyPayload = structuredClone(modern)
    delete legacyPayload.player.jianghu
    delete legacyPayload.progression.qualifications
    const parsedLegacy = coordinator.parseAndValidateEnvelope({
      version: 1,
      savedAtMs: 3_000,
      slices: legacyPayload,
    })
    expect(parsedLegacy.ok).toBe(true)
    expect(parsedLegacy.slices?.player.jianghu).toBeUndefined()
    expect(parsedLegacy.slices?.progression?.qualifications).toBeUndefined()
  })
})
