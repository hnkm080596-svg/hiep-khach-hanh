// @vitest-environment jsdom
import { createPinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { ISLAND_FISH_CATALOG, rollIslandFishCatch } from '@/data/professions/wineFishSilkCatalog'
import {
  getFishingDockById,
  getFishingDockRemainingCooldownSec,
  rollSpiritShoalRespawnMs,
  SPIRIT_SHOAL_RESPAWN_MAX_MS,
  SPIRIT_SHOAL_RESPAWN_MIN_MS,
  WORLD_FISHING_DOCKS,
} from '@/data/world/fishingDockCatalog'
import { resolveActiveFishingCameraOrbit, stepFishingCameraBlend } from '@/game/ws3d/ws3dOverworldFishingRig'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import type { Ws3dOverworldFishingVisualState } from '@/game/ws3d/ws3dOverworldFishingRig'
import OverworldFishingHud from './OverworldFishingHud.vue'

function mountComp(component: Component, propsObj: Record<string, unknown>) {
  const pinia = createPinia()
  const i18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi: viLocale, en } })
  const host = document.createElement('div')
  document.body.appendChild(host)
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, state) }).use(pinia).use(i18n)
  app.mount(host)
  return { host, state, unmount: () => { app.unmount(); host.remove() } }
}

describe('Overworld Fishing v3.7 (Docks, Dam Linh Ngu 90-120s, 2x Fish, Close-Up Camera & 272px Right HUD)', () => {
  it('defines 7 verified Overworld docks (standard + spirit_shoal) and rolls 90-120s cooldowns + Perfect rare artifacts', () => {
    expect(WORLD_FISHING_DOCKS.length).toBe(7)
    expect(WORLD_FISHING_DOCKS.filter((d) => d.tier === 'spirit_shoal').length).toBe(4)
    expect(ISLAND_FISH_CATALOG.map((f) => [f.sellSilver, f.moodRecovery, f.hpRecovery])).toEqual([
      [10, 16, 360],
      [14, 20, 440],
      [24, 28, 640],
      [44, 40, 1000],
      [72, 56, 1600],
    ])
    expect(rollSpiritShoalRespawnMs({ next: () => 0 })).toBe(SPIRIT_SHOAL_RESPAWN_MIN_MS)
    expect(rollSpiritShoalRespawnMs({ next: () => 0.999999 })).toBe(SPIRIT_SHOAL_RESPAWN_MAX_MS)

    const seq = (vals: readonly number[]) => {
      let idx = 0
      return () => vals[Math.min(idx++, vals.length - 1)]!
    }
    const perfHanThiet = rollIslandFishCatch({
      fuYuan: 50,
      minigameGrade: 'perfect',
      dockTier: 'spirit_shoal',
      speciesWeightMultipliers: { ca_que_kim_tuyen: 3.2 },
      rng: seq([0.96, 0.2, 0.1, 0.2]),
    })
    expect(perfHanThiet.fish.id).toBe('ca_que_kim_tuyen')
    expect(perfHanThiet.qty).toBe(2)
    expect(perfHanThiet.bonusMaterialId).toBe('han_thiet')

    const perfThanhNgoc = rollIslandFishCatch({
      fuYuan: 50,
      minigameGrade: 'perfect',
      dockTier: 'spirit_shoal',
      rng: seq([0.96, 0.2, 0.2, 0.8]),
    })
    expect(perfThanhNgoc.bonusMaterialId).toBe('thanh_ngoc_tuy')
  })

  it('enforces 90-120s cooldown on spirit_shoal docks with 0 HL loss while allowing unlimited casts on standard docks', () => {
    let nowMs = 1_770_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
      random: () => 0.2,
    })
    coord.bootOrRestore()
    const activityEnergy = () => {
      const pools = coord.getDetachedSlices().resourcePools
      if (!pools) throw new Error('Resource pools missing after boot')
      return pools.activityEnergy
    }

    // Standard dock can be cast back-to-back without cooldown
    const std1 = coord.dispatchV3Action({ kind: 'six_arts_homestead_v3.catch_island_fish', dockId: 'dock_starter_thanh_phong', minigameGrade: 'good' })
    const std2 = coord.dispatchV3Action({ kind: 'six_arts_homestead_v3.catch_island_fish', dockId: 'dock_starter_thanh_phong', minigameGrade: 'good' })
    expect(std1.ok).toBe(true)
    expect(std2.ok).toBe(true)

    // Spirit shoal succeeds once, enters 90-120s cooldown, blocks immediate re-cast with 0 HL spent, then unlocks after 121s
    const shoal1 = coord.dispatchV3Action({ kind: 'six_arts_homestead_v3.catch_island_fish', dockId: 'dock_gia_hung_nam_ho', minigameGrade: 'perfect' })
    expect(shoal1.ok).toBe(true)
    const readyAt = Number(shoal1.data?.spiritShoalReadyAtMs ?? 0)
    expect(readyAt - nowMs).toBeGreaterThanOrEqual(90_000)
    expect(readyAt - nowMs).toBeLessThanOrEqual(120_000)

    const hlBeforeReject = activityEnergy()
    const shoalBlocked = coord.dispatchV3Action({ kind: 'six_arts_homestead_v3.catch_island_fish', dockId: 'dock_gia_hung_nam_ho', minigameGrade: 'good' })
    expect(shoalBlocked.ok).toBe(false)
    expect(shoalBlocked.reason).toBe('spirit_shoal_cooldown')
    expect(activityEnergy()).toBe(hlBeforeReject)
    expect(getFishingDockRemainingCooldownSec({ dock_gia_hung_nam_ho: readyAt }, 'dock_gia_hung_nam_ho', nowMs)).toBeGreaterThanOrEqual(90)

    nowMs += 121_000
    const shoal2 = coord.dispatchV3Action({ kind: 'six_arts_homestead_v3.catch_island_fish', dockId: 'dock_gia_hung_nam_ho', minigameGrade: 'good' })
    expect(shoal2.ok).toBe(true)
  })

  it('blends close-up fishing camera (~14.8m, east/west yaw) and renders right-side 272px Possible & Collected HUD', async () => {
    let blend = 0
    for (let i = 0; i < 6; i += 1) blend = stepFishingCameraBlend(blend, true, 0.12)
    expect(blend).toBe(1)
    const eastOrbit = resolveActiveFishingCameraOrbit(blend, 'east')!
    const westOrbit = resolveActiveFishingCameraOrbit(blend, 'west')!
    expect(eastOrbit.distM).toBeCloseTo(14.8, 2)
    expect(eastOrbit.yawDeg).toBeCloseTo(18, 2)
    expect(westOrbit.yawDeg).toBeCloseTo(-18, 2)

    const visual: { latest: Ws3dOverworldFishingVisualState | null } = { latest: null }
    const hud = mountComp(OverworldFishingHud, {
      canContinue: true,
      dockId: 'dock_gia_hung_nam_ho',
      lastCatch: null,
      onVisualUpdate: (st: Ws3dOverworldFishingVisualState | null) => { visual.latest = st },
    })
    expect(hud.host.querySelector('[data-testid="fishing-right-hud"]')).not.toBeNull()
    expect(hud.host.querySelector('[data-testid="fishing-possible-drops"]')).not.toBeNull()
    expect(hud.host.querySelector('[data-testid="fishing-possible-ngan_ngu_thai_ho"]')?.classList.contains('is-specialty')).toBe(true)
    expect(hud.host.querySelector('[data-testid="fishing-possible-han_thiet"]')).not.toBeNull()
    expect(visual.latest?.facing).toBe(getFishingDockById('dock_gia_hung_nam_ho')?.facing)

    hud.state.lastCatch = {
      fishId: 'ca_que_kim_tuyen',
      qty: 2,
      rarity: 'epic',
      minigameGrade: 'perfect',
      bonusMaterialId: 'thanh_ngoc_tuy',
    }
    await nextTick()
    expect(hud.host.querySelector('[data-testid="fishing-collected-ca_que_kim_tuyen"]')?.textContent).toContain('x2')
    expect(hud.host.querySelector('[data-testid="fishing-collected-thanh_ngoc_tuy"]')?.textContent).toContain('x1')
    hud.unmount()
  })
})
