// @vitest-environment jsdom
// Component tests verifying:
// 1. DungeonRunTab has ZERO 1-click dungeon_complete cheat button and emits enterDungeonArena(dungeonId).
// 2. BestiaryBossTab has ZERO 1-click damageDealt:1500 / assassin_complete cheat buttons and emits guideToWorldTarget.
// 3. EscortAgencyModal renders 3 routes, Hoat Luc cost, Silver payout, and active escort progress cleanly.

import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import EscortAgencyModal from '@/components/convoy/EscortAgencyModal.vue'
import { CONVOY_ESCORT_ROUTES, ConvoyEscortRuntime } from '@/core/convoy/ConvoyEscortRuntime'
import { DungeonArenaRuntime } from '@/core/dungeon/DungeonArenaRuntime'
import { createDefaultDungeonRewardSlice, acceptAssassinContract } from '@/core/dungeon/DungeonSystem'
import type { M6ActionCommand, M6UiSnapshot } from '@/core/orchestration/SessionM6Actions'
import {
  GOLDEN_WORLD_BOSSES,
  JX1_AURAS_CATALOG,
  WUXIA_DUNGEONS_CATALOG,
} from '@/data/dungeons/wuxiaDungeonsCatalog'
import { MOB_TIER_KINDS } from '@/core/contracts/dungeonReward'
import enBase from '@/locales/en.json'
import viBase from '@/locales/vi.json'
import { buildFallbackPlayerAssembledStats, buildResolvedCombatStatsFromAssembled } from '@/core/combat/assembledCombatAdapter'
import { DEFAULT_FIVE_BASE_STATS } from '@/core/contracts/stats'
import { asCombatEntityId } from '@/core/foundation/ids'
import { createPinia, setActivePinia } from 'pinia'
import { createWorldM6Controller } from '@/components/world/useWorldM6Controller'
import { useWorldHudStore } from '@/stores/worldHudStore'
import DungeonBestiaryPanel from './DungeonBestiaryPanel.vue'

function mountWithLocales(component: Component, propsObj: Record<string, unknown>) {
  const host = document.createElement('div')
  const state = reactive(propsObj)
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viBase, en: enBase },
  })
  const app = createApp({ render: () => h(component, state) }).use(i18n)
  app.mount(host)
  return { host, state, unmount: () => app.unmount() }
}

function makeM6Snapshot(): M6UiSnapshot {
  return {
    staminaCurrent: 480,
    staminaMax: 480,
    staminaLastRefillMs: 1_000,
    dungeonReward: createDefaultDungeonRewardSlice(1_000),
    dailyAssassinCap: 3,
    canAccessBeggarIntel: false,
    dungeons: WUXIA_DUNGEONS_CATALOG,
    jx1Auras: JX1_AURAS_CATALOG,
    mobTiers: MOB_TIER_KINDS,
    goldenWorldBosses: GOLDEN_WORLD_BOSSES,
  }
}

function makePlayerEntity() {
  const assembled = buildFallbackPlayerAssembledStats({ realmId: 'innate', baseStats: DEFAULT_FIVE_BASE_STATS })
  const stats = buildResolvedCombatStatsFromAssembled({ assembled, zoneTierIndex: 1 })
  return {
    id: asCombatEntityId('hero'),
    name: 'Hero',
    type: 'player' as const,
    baseStats: stats,
    stats,
    currentHp: stats.maxHp,
    maxHp: stats.maxHp,
    currentMp: stats.maxMp,
    maxMp: stats.maxMp,
    currentWard: 0,
    currentEarthArmor: 0,
    maxEarthArmor: 0,
    secondsSinceLastHitLanded: 99,
    realmIndex: 1,
    zoneTierIndex: 1,
    alive: true,
  }
}

describe('DungeonRunTab & BestiaryBossTab no-1-click enforcement + EscortAgencyModal', () => {
  it('removes 1-click dungeon clear cheat, emits enterDungeonArena, shows live wave/boss status, and unlocks chest only after victory', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const onAction = vi.fn<(cmd: M6ActionCommand) => void>()
    const onEnterDungeonArena = vi.fn<(dungeonId: string) => void>()
    const m6Snapshot = makeM6Snapshot()

    const mounted = mountWithLocales(DungeonBestiaryPanel, {
      m6Snapshot,
      playerRealmId: 'innate',
      nowMs: 10_000,
      arenaSnapshot: null,
      onAction,
      onEnterDungeonArena,
    })

    // No 1-click clear button exists before or after entering.
    expect(mounted.host.querySelector('[data-testid="btn-dungeon-clear-active"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="dungeon-cleared-banner"]')).toBeNull()

    // Clicking Enter emits enterDungeonArena(dungeonId), never dungeon_complete.
    const enterBtn = mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-dungeon-enter-dungeon_tang_kinh_cac"]')
    expect(enterBtn).not.toBeNull()
    enterBtn!.click()
    await nextTick()
    expect(onEnterDungeonArena).toHaveBeenCalledWith('dungeon_tang_kinh_cac')
    expect(onAction).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'dungeon_complete' }))

    // Feed live 3D arena snapshot in Wave 1 -> shows live wave banner, still ZERO fake clear button!
    const arena = new DungeonArenaRuntime()
    arena.enterArena({
      dungeonId: 'dungeon_co_lo_ren',
      playerEntity: makePlayerEntity(),
      playerRealmId: 'innate',
      previousZoneId: 'town_gia_hung',
      dungeonSlice: m6Snapshot.dungeonReward,
      rng: () => 0.1,
    })
    mounted.state.arenaSnapshot = arena.getSnapshot()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="active-dungeon-banner"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="dungeon-live-stage"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-dungeon-clear-active"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="dungeon-cleared-banner"]')).toBeNull()

    // Clear all 3 stages -> chest claim banner appears ONLY after real victory!
    for (let s = 0; s < 3; s += 1) {
      for (const foe of arena.getActiveEntities()) {
        arena.applyPlayerDamageToEnemy(foe.id, foe.maxHp + 999)
      }
    }
    mounted.state.arenaSnapshot = arena.getSnapshot()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="dungeon-cleared-banner"]')).not.toBeNull()
    // R10-A: the bonus Tan Tu scroll rolls only when the Stamina chest is claimed, not on victory.
    expect(mounted.host.querySelector('[data-testid="dungeon-bonus-scroll-pill"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-dungeon-open-offers"]')).not.toBeNull()

    mounted.unmount()
    const intlifyWarns = warnSpy.mock.calls.filter((args) => String(args[0] ?? '').includes('[intlify]'))
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })

  it('removes 1-click Golden Boss & Assassin cheat buttons and replaces them with live status + Guiding Wind [F]', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const onAction = vi.fn<(cmd: M6ActionCommand) => void>()
    const onGuideToWorldTarget = vi.fn<(zoneId: string, pos: { x: number; y: number }) => void>()
    const m6Snapshot = makeM6Snapshot()
    acceptAssassinContract({ dungeonSlice: m6Snapshot.dungeonReward, zoneTierIndex: 1, nowMs: 10_000 })

    const mounted = mountWithLocales(DungeonBestiaryPanel, {
      m6Snapshot,
      playerRealmId: 'innate',
      nowMs: 10_000,
      worldBossStatuses: [
        {
          bossId: 'boss_gold_metal',
          zoneId: 'sect_tung_son_thieu_lam',
          position: { x: 2457, y: 1871 },
          status: 'alive',
          hp: 9_000,
          maxHp: 12_000,
          respawnRemainingSec: 0,
        },
        {
          bossId: 'boss_gold_fire',
          zoneId: 'road_hiem_dia_tay_nam',
          position: { x: 3246, y: 860 },
          status: 'respawning',
          hp: 0,
          maxHp: 18_000,
          respawnRemainingSec: 125,
        },
      ],
      onAction,
      onGuideToWorldTarget,
    })

    // Switch to Bestiary tab.
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="m6-tab-bestiary"]')!.click()
    await nextTick()

    // Old cheat buttons MUST NOT exist!
    expect(mounted.host.querySelector('[data-testid="btn-challenge-world-boss-boss_gold_metal"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-complete-assassin"]')).toBeNull()

    // Live status & respawn countdown render cleanly; zero Guiding Wind buttons under Wave 2 zero-handholding.
    expect(mounted.host.querySelector('[data-testid="boss-live-status-boss_gold_metal"]')?.textContent).toContain('Đang Hiện Diện')
    expect(mounted.host.querySelector('[data-testid="boss-live-status-boss_gold_fire"]')?.textContent).toContain('02:05')
    expect(mounted.host.querySelector('[data-testid="btn-guide-world-boss-boss_gold_metal"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-guide-assassin-target"]')).toBeNull()
    expect(onAction).not.toHaveBeenCalled()

    mounted.unmount()
    const intlifyWarns = warnSpy.mock.calls.filter((args) => String(args[0] ?? '').includes('[intlify]'))
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })

  it('renders EscortAgencyModal with all 3 routes, Hoat Luc costs, Silver payouts, and active escort progress', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const onStartEscort = vi.fn()
    const onGuideEscortRoad = vi.fn()
    const onAbandonEscort = vi.fn()

    const mounted = mountWithLocales(EscortAgencyModal, {
      open: true,
      activityEnergy: 120,
      activityEnergyMax: 240,
      playerRealmId: 'innate',
      activeEscort: null,
      onClose: () => {},
      onStartEscort,
      onGuideEscortRoad,
      onAbandonEscort,
    })

    expect(mounted.host.querySelector('[data-testid="escort-agency-modal"]')).not.toBeNull()
    for (const route of CONVOY_ESCORT_ROUTES) {
      expect(mounted.host.querySelector(`[data-testid="escort-route-${route.routeId}"]`)).not.toBeNull()
      expect(mounted.host.querySelector(`[data-testid="escort-cost-${route.routeId}"]`)?.textContent).toContain(
        String(route.activityEnergyCost),
      )
      expect(mounted.host.querySelector(`[data-testid="escort-payout-${route.routeId}"]`)?.textContent).toContain(
        String(route.baseSilverPayout),
      )
    }

    // Phuong An 2: Secret ledger route stays enterable (not disabled) and displays crimson Threat Seal warning!
    expect(
      mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-start-escort-convoy_tier_secret_ledger"]')?.disabled,
    ).toBe(false)
    expect(mounted.host.querySelector('[data-testid="escort-threat-seal-convoy_tier_secret_ledger"]')).not.toBeNull()

    // Clicking Accept on Precious route emits startEscort('convoy_tier_precious').
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-start-escort-convoy_tier_precious"]')!.click()
    expect(onStartEscort).toHaveBeenCalledWith('convoy_tier_precious')

    // Feed live active escort progress with ambush active.
    const escort = new ConvoyEscortRuntime()
    escort.startEscort({ routeId: 'convoy_tier_precious', playerRealmId: 'innate', nowMs: 1_000 })
    escort.tick(12, 2_000)
    mounted.state.activeEscort = escort.getSnapshot()
    await nextTick()

    expect(mounted.host.querySelector('[data-testid="escort-active-progress"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="escort-ambush-alert"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-guide-escort-road"]')).toBeNull()
    expect(onGuideEscortRoad).not.toHaveBeenCalled()
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-abandon-escort"]')!.click()
    expect(onAbandonEscort).toHaveBeenCalledTimes(1)

    // Verify Thuong Gia +15% convoy Silver bonus & Daily Silver Cap / 14-day Escrow notice banner.
    mounted.state.activeEscort = null
    mounted.state.playerOriginId = 'thuong_gia'
    mounted.state.silverDailyUsed = 550
    mounted.state.silverDailyCap = 550
    mounted.state.pendingEscrowSilver = 180
    await nextTick()

    expect(mounted.host.querySelector('[data-testid="escort-merchant-origin-bonus"]')?.textContent).toContain('15%')
    expect(mounted.host.querySelector('[data-testid="escort-payout-convoy_tier_normal"]')?.textContent).toContain('207')
    expect(mounted.host.querySelector('[data-testid="escort-payout-convoy_tier_precious"]')?.textContent).toContain('414')
    expect(mounted.host.querySelector('[data-testid="escort-payout-convoy_tier_secret_ledger"]')?.textContent).toContain('713')
    const capNotice = mounted.host.querySelector('[data-testid="escort-silver-cap-notice"]')
    expect(capNotice).not.toBeNull()
    expect(capNotice?.classList.contains('is-full')).toBe(true)
    expect(capNotice?.textContent).toContain('550')
    expect(capNotice?.textContent).toContain('180')

    mounted.state.silverDailyUsed = 300
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="escort-silver-cap-notice"]')?.classList.contains('is-full')).toBe(
      false,
    )

    mounted.unmount()
    const intlifyWarns = warnSpy.mock.calls.filter((args) => String(args[0] ?? '').includes('[intlify]'))
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })

  it('blocks UI-emitted 1-click dungeon_complete, assassin_complete, and golden_boss_contribute in useWorldM6Controller', () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const performSpy = vi.fn()
    const m6Ctrl = createWorldM6Controller({
      hudStore,
      getCoordinator: () => ({ performM6Action: performSpy }) as never,
      onAfterMutation: () => {},
    })
    expect(m6Ctrl.handleM6Action({ kind: 'dungeon_complete', dungeonId: 'dungeon_co_lo_ren' })).toEqual({
      ok: false,
      reason: 'live_combat_required',
    })
    expect(m6Ctrl.handleM6Action({ kind: 'assassin_complete' })).toEqual({
      ok: false,
      reason: 'live_combat_required',
    })
    expect(
      m6Ctrl.handleM6Action({ kind: 'golden_boss_contribute', bossId: 'boss_gold_metal', damageDealt: 1500 }),
    ).toEqual({
      ok: false,
      reason: 'live_combat_required',
    })
    expect(performSpy).not.toHaveBeenCalled()
    expect(hudStore.m6StatusKey).toBe('m6.errors.live_combat_required')
  })
})
