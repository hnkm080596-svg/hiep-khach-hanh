// @vitest-environment jsdom
import { createCauCaFishingSession } from '@/core/homestead/CauCaFishingEngine'
import { createPinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { ISLAND_FISH_CATALOG, rollIslandFishCatch } from '@/data/professions/wineFishSilkCatalog'
import {
  getFishingDockById,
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
  it('defines 7 verified Overworld docks (standard + spirit_shoal) and includes rare shoals and Perfect rare artifacts', () => {
    expect(WORLD_FISHING_DOCKS.length).toBe(7)
    expect(WORLD_FISHING_DOCKS.filter((d) => d.tier === 'spirit_shoal').length).toBe(4)
    expect(ISLAND_FISH_CATALOG.map((f) => [f.sellSilver, f.moodRecovery, f.hpRecovery])).toEqual([
      [10, 16, 360],
      [14, 20, 440],
      [24, 28, 640],
      [44, 40, 1000],
      [72, 56, 1600],
    ])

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

  it('charges 20 Activity Energy at spirit shoals without a cooldown', () => {
    const nowMs = 1_770_000_000_000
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

    function win() {
    const session = createCauCaFishingSession({ difficultyTier: 0, random: () => 0.42 })

    // Advance until bite, strike once, then track fish to victory.
    let struck = false
    for (let i = 0; i < 1200; i += 1) {
      const snap = session.getSnapshot()
      if (snap.status === 'won' || snap.status === 'lost' || snap.status === 'cancelled') break
      if (snap.status === 'bite' && !struck) {
        session.input({ type: 'strike' })
        struck = true
      } else if (snap.status === 'playing') {
        if (snap.fishPosition > snap.zoneCenter + 0.015) {
          session.input({ type: 'reel', held: true, direction: 1 })
        } else if (snap.fishPosition < snap.zoneCenter - 0.015) {
          session.input({ type: 'reel', held: true, direction: -1 })
        } else {
          session.input({ type: 'reel', held: false, direction: 0 })
        }
      }
      session.step(16)
    }


      return session.toOutcome()!
    }
    function move(dockId:string) {
      const dock = getFishingDockById(dockId)!
      const slices = coord.getDetachedSlices()
      slices.world.currentZoneId = dock.zoneId
      slices.world.position = {...dock.position}
      expect(coord.restoreAndSettle({version:3,savedAtMs:nowMs,slices},nowMs).restored).toBe(true)
    }
    const fish = (dockId:string, receipt:object) => coord.dispatchV3Action({kind:'six_arts_homestead_v3.catch_island_fish',dockId,receipt})
    const standard = 'dock_starter_thanh_phong'
    const rare = 'dock_gia_hung_nam_ho'
    const first = win()
    expect(fish(rare,first).ok).toBe(false)
    move(standard)
    expect(fish(standard, {...first}).ok).toBe(false)
    // Standard dock can be cast back-to-back without cooldown
    const std1 = fish(standard, first)
    expect(fish(standard,first).ok).toBe(false)
    const std2 = fish(standard, win())
    expect(std1.ok).toBe(true)
    expect(std2.ok).toBe(true)

    // Rare dock consumes twice the Activity Energy, but can be used immediately.
    const before = activityEnergy()
    move(rare)
    const shoal1 = fish(rare,win())
    const shoal2 = fish(rare,win())
    expect(shoal1.ok).toBe(true)
    expect(shoal2.ok).toBe(true)
    expect(shoal1.data?.hoatLucSpent).toBe(20)
    expect(activityEnergy()).toBe(before - 40)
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
    expect(hud.host.querySelector('.fish-dock-chip')?.textContent).toContain('20')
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
