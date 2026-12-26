// @vitest-environment jsdom
import { createPinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { createDefaultEquipmentSlice } from '@/core/equipment/EquipmentSystem'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import CongTuongForgeModal from '@/components/equipment/CongTuongForgeModal.vue'
import ForgeCraftTab from '@/components/equipment/ForgeCraftTab.vue'
import IslandStationModal from '../IslandStationModal.vue'
import DocThatDistillModal from './DocThatDistillModal.vue'
import LoDanAlchemyModal from './LoDanAlchemyModal.vue'
import TuuPhuongDistillModal from './TuuPhuongDistillModal.vue'
import { createDocThatDistillSession } from '@/core/homestead/DocThatDistillEngine'
import { createLoDanAlchemySession } from '@/core/homestead/LoDanAlchemyEngine'
import { DocThatCanvasFxController } from './docThatCanvasFx'
import { LoDanCanvasFxController } from './loDanCanvasFx'

function mountComp(component: Component, propsObj: Record<string, unknown>) {
  const pinia = createPinia()
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  const host = document.createElement('div')
  document.body.appendChild(host)
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, state) }).use(pinia).use(i18n)
  app.mount(host)
  return {
    host,
    state,
    unmount: () => {
      app.unmount()
      host.remove()
    },
  }
}

function makeRichContracts(): V3OwnerUiContractsBundle {
  return {
    hudHeaderAndPools: {
      realmId: 'postnatal',
      layer0SubCap: 16,
      weaponMasteryCap: 50,
      isCultivatingChuThien: false,
      pools: { activityEnergy: 240, cultivationSpirit: 240, combatStamina: 480 },
    },
    unitStats: {
      layer0Summary: {
        layer0BaseStats: { genGu: 5, tiLi: 5, shenFa: 5, neiLi: 5, zhiJue: 5, jingJue: 5, wuXing: 5, fuYuan: 5 },
        layer0WeaponMasteries: { quyen: 0, kiem: 0, dao: 0, con: 0, amkhi: 2, amluat: 3 },
        layer0SubCap: 16,
        awarenessSubCap: 16,
        weaponMasteryCap: 50,
      },
    },
    sixArtsHomestead: {
      sixArts: {
        cam_nghe: { score: 10, exp: 0 },
        ky_nghe: { score: 10, exp: 0 },
        y_thuat: { score: 20, exp: 0 },
        doc_thuat: { score: 20, exp: 0 },
        tuu_nghe: { score: 20, exp: 0 },
        cong_tuong: { score: 20, exp: 0 },
      },
      plots: [],
      permanentFoodStatGained: 0,
      dailyGardenRunCount: 0,
      dailyGardenRunCap: 6,
      dailyMiningRunCount: 0,
      dailyMiningRunCap: 6,
      musicChessPavilion: {
        activeSongBuffId: null,
        solvedSteleIds: [],
        camDaiNextAvailableAtMs: 0,
        kyBanNextAvailableAtMs: 0,
        unlockedBgmTrackIds: [],
        selectedBgmTrackId: null,
      },
    },
  } as unknown as V3OwnerUiContractsBundle
}

function makeRichEq() {
  const eq = createDefaultEquipmentSlice(10_000)
  eq.materials.bp_basic_weapon_postnatal = 2
  eq.materials.quang_sat = 30
  eq.materials.than_cui = 30
  eq.materials.cam_thao = 40
  eq.materials.tam_that = 40
  eq.materials.duong_quy = 40
  eq.materials.phu_tu = 40
  eq.materials.o_dau = 40
  eq.materials.cao_luong = 40
  eq.materials.gao_nep = 40
  return eq
}

function createFakeRaf() {
  let fakeNow = 1_000
  const queue: FrameRequestCallback[] = []
  const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow)
  const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    queue.push(cb)
    return queue.length
  })
  const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
  return {
    step(ms: number) {
      fakeNow += ms
      const cb = queue.shift()
      if (cb) cb(fakeNow)
    },
    restore() {
      perfSpy.mockRestore()
      rafSpy.mockRestore()
      cancelSpy.mockRestore()
    },
  }
}

async function startAndFinishCountdown(host: HTMLElement, raf: ReturnType<typeof createFakeRaf>) {
  expect(host.querySelector('[data-testid="craft-ready-overlay"]')).not.toBeNull()
  ;(host.querySelector('[data-testid="btn-craft-start"]') as HTMLButtonElement).click()
  await nextTick()
  expect(host.querySelector('[data-testid="craft-ready-overlay"]')).toBeNull()
  expect(host.querySelector('[data-testid="craft-countdown-overlay"]')).not.toBeNull()
  expect(host.querySelector('[data-testid="craft-countdown-num"]')?.textContent?.trim()).toBe('3')
  for (let i = 0; i < 80 && host.querySelector('[data-testid="craft-countdown-overlay"]'); i += 1) {
    raf.step(50)
    await nextTick()
  }
  expect(host.querySelector('[data-testid="craft-countdown-overlay"]')).toBeNull()
}

describe('Wave 3 Craft Minigame UI Modals & Batching', () => {
  it('ForgeCraftTab opens CongTuongForgeModal with Ready -> 3-2-1 Countdown, supports 0-loss cancel, and emits minigameGrade on win', async () => {
    const raf = createFakeRaf()
    const emitted: Record<string, unknown>[] = []
    const tab = mountComp(ForgeCraftTab, {
      equipment: makeRichEq(),
      congTuongScore: 20,
      v3Contracts: makeRichContracts(),
      onForgeEquipment: (p: Record<string, unknown>) => emitted.push(p),
    })

    ;(tab.host.querySelector('[data-testid="btn-forge-craft-equipment"]') as HTMLButtonElement).click()
    await nextTick()
    expect(tab.host.querySelector('[data-testid="forge-minigame-modal"]')).not.toBeNull()
    expect(tab.host.querySelector('[data-testid="craft-ready-overlay"]')).not.toBeNull()
    expect(tab.host.querySelector('[data-testid="btn-forge-minigame-action"]')).toBeNull()
    ;(tab.host.querySelector('[data-testid="btn-forge-minigame-cancel"]') as HTMLButtonElement).click()
    await nextTick()
    expect(emitted).toHaveLength(0)

    ;(tab.host.querySelector('[data-testid="btn-forge-craft-equipment"]') as HTMLButtonElement).click()
    await nextTick()
    expect(tab.host.querySelector('.wx-mg-backdrop.wx-mg-backdrop--standalone')).not.toBeNull()
    await startAndFinishCountdown(tab.host, raf)
    expect(tab.host.querySelector('.wx-mg-foot [data-testid="btn-forge-minigame-action"]')).not.toBeNull()
    const trackStyle = (tab.host.querySelector('.cfm-cursor-track') as HTMLElement | null)?.getAttribute('style') ?? ''
    expect(trackStyle).toContain('translate3d(')

    for (let stepIdx = 0; stepIdx < 6; stepIdx += 1) {
      for (let tick = 0; tick < 30; tick += 1) {
        raf.step(40)
        await nextTick()
        const ind = Number(tab.host.querySelector('[data-testid="forge-minigame-indicator"]')?.getAttribute('data-indicator') ?? 0)
        if (ind >= 0.4 && ind <= 0.6) break
      }
      ;(tab.host.querySelector('[data-testid="btn-forge-minigame-action"]') as HTMLButtonElement).click()
      await nextTick()
    }
    ;(tab.host.querySelector('[data-testid="btn-forge-minigame-claim"]') as HTMLButtonElement).click()
    await nextTick()

    expect(emitted).toHaveLength(1)
    expect(emitted[0]).toMatchObject({
      blueprintId: 'bp_basic_weapon_postnatal',
      slotId: 'weapon',
      minigameGrade: 'perfect',
    })
    tab.unmount()
    raf.restore()
  })

  it('LoDanAlchemyModal supports Ready -> Countdown -> Playing, x1/x3/x5 batching, GPU slider, cancel 0-loss, and emits craft_alchemy_poison', async () => {
    const raf = createFakeRaf()
    const actions: Record<string, unknown>[] = []
    const station = mountComp(IslandStationModal, {
      spotId: 'art_y_thuat',
      v3Contracts: makeRichContracts(),
      equipment: makeRichEq(),
      nowMs: 1_760_000_000_000,
      statusKey: null,
      onClose: () => {},
      onAction: (p: Record<string, unknown>) => actions.push(p),
    })

    ;(station.host.querySelector('[data-testid="btn-alchemy-batch-3"]') as HTMLButtonElement).click()
    await nextTick()
    ;(station.host.querySelector('[data-testid="btn-craft-recipe_kim_sang_duoc"]') as HTMLButtonElement).click()
    await nextTick()
    expect(station.host.querySelector('[data-testid="alchemy-minigame-modal"]')).not.toBeNull()
    expect(station.host.querySelector('[data-testid="craft-ready-overlay"]')).not.toBeNull()
    ;(station.host.querySelector('[data-testid="btn-alchemy-cancel"]') as HTMLButtonElement).click()
    await nextTick()
    expect(actions).toHaveLength(0)

    ;(station.host.querySelector('[data-testid="btn-craft-recipe_kim_sang_duoc"]') as HTMLButtonElement).click()
    await nextTick()
    await startAndFinishCountdown(station.host, raf)

    // Real recipe herbs from AlchemyPoisonStationPanel (Tam That & Cam Thao) are rendered inside SVG-framed octagonal slots.
    const herbNames = Array.from(station.host.querySelectorAll('.lam-herb-name')).map((el) => el.textContent?.trim())
    expect(herbNames).toEqual(['Tam Thất', 'Cam Thảo'])
    expect(station.host.querySelector('.lam-chip-icon')).not.toBeNull()
    expect(station.host.querySelectorAll('.lam-herb-oct-svg')).toHaveLength(2)
    expect(station.host.querySelector('.lam-arc-optimal')).not.toBeNull()
    expect(station.host.querySelector('.lam-needle-track svg.lam-needle-blade')).not.toBeNull()
    expect(station.host.querySelector('[data-phase-index]')?.getAttribute('data-phase-index')).toBe('0')

    const needleTrackStyle = (station.host.querySelector('.lam-needle-track') as HTMLElement | null)?.getAttribute('style') ?? ''
    expect(needleTrackStyle).toContain('translate3d(')
    expect(needleTrackStyle).toContain('rotate(')

    for (let t = 0; t < 240 && !station.host.querySelector('[data-testid="alchemy-minigame-result"]'); t += 1) {
      raf.step(75)
      await nextTick()
      const heatText = station.host.querySelector('[data-testid="alchemy-heat-value"]')?.textContent ?? ''
      const heatNum = Number(/\d+/.exec(heatText)?.[0] ?? 50)
      if (heatNum < 45) (station.host.querySelector('[data-testid="btn-alchemy-stoke"]') as HTMLButtonElement)?.click()
      if (station.host.querySelector('[data-testid="alchemy-herb-window-banner"]')) {
        ;(station.host.querySelector('[data-testid="btn-alchemy-drop-herb"]') as HTMLButtonElement)?.click()
      }
      await nextTick()
    }
    expect(station.host.querySelector('.wx-mg-foot [data-testid="alchemy-minigame-result"]')).not.toBeNull()

    ;(station.host.querySelector('[data-testid="btn-alchemy-claim"]') as HTMLButtonElement).click()
    await nextTick()
    expect(actions).toHaveLength(1)
    expect(actions[0]).toMatchObject({ kind: 'craft_alchemy_poison', recipeId: 'recipe_kim_sang_duoc', batchCount: 3 })
    station.unmount()
    raf.restore()
  })

  it('DocThatDistillModal enforces Ready -> Countdown before tapping slots, collects essence, and emits craft_alchemy_poison', async () => {
    const raf = createFakeRaf()
    const rndSpy = vi.spyOn(Math, 'random').mockReturnValue(0.6)
    const actions: Record<string, unknown>[] = []
    const station = mountComp(IslandStationModal, {
      spotId: 'art_doc_thuat',
      v3Contracts: makeRichContracts(),
      equipment: makeRichEq(),
      nowMs: 1_760_000_000_000,
      statusKey: null,
      onClose: () => {},
      onAction: (p: Record<string, unknown>) => actions.push(p),
    })

    ;(station.host.querySelector('[data-testid="btn-alchemy-batch-5"]') as HTMLButtonElement).click()
    await nextTick()
    ;(station.host.querySelector('[data-testid="btn-craft-recipe_o_dau_thoi_cot_cao"]') as HTMLButtonElement).click()
    await nextTick()
    expect(station.host.querySelector('[data-testid="poison-minigame-modal"]')).not.toBeNull()
    expect(station.host.querySelector('.dtm-chip-icon')).not.toBeNull()
    expect(station.host.querySelector('.dtm-bridge-svg')).not.toBeNull()
    expect(station.host.querySelectorAll('.dtm-vial-svg .dtm-vial-tier-txt')).toHaveLength(3)
    expect((station.host.querySelector('.dtm-liquid-rise') as HTMLElement | null)?.getAttribute('style')).toContain('translateY(118.00px)')
    expect((station.host.querySelector('[data-testid="poison-slot-0"]') as HTMLButtonElement).disabled).toBe(true)

    await startAndFinishCountdown(station.host, raf)
    expect((station.host.querySelector('[data-testid="poison-slot-0"]') as HTMLButtonElement).disabled).toBe(false)

    for (let t = 0; t < 240 && !station.host.querySelector('[data-testid="poison-minigame-result"]'); t += 1) {
      for (let idx = 0; idx < 6; idx += 1) {
        const slot = station.host.querySelector<HTMLButtonElement>(`[data-testid="poison-slot-${idx}"]`)
        const kind = slot?.getAttribute('data-bubble-kind')
        if (kind === 'essence' || kind === 'catalyst') slot?.click()
      }
      raf.step(75)
      await nextTick()
    }
    const finalLiquidStyle = (station.host.querySelector('.dtm-liquid-rise') as HTMLElement | null)?.getAttribute('style') ?? ''
    expect(finalLiquidStyle).not.toContain('translateY(118.00px)')
    expect(station.host.querySelector('.wx-mg-foot [data-testid="poison-minigame-result"]')).not.toBeNull()

    ;(station.host.querySelector('[data-testid="btn-poison-claim"]') as HTMLButtonElement).click()
    await nextTick()
    expect(actions).toHaveLength(1)
    expect(actions[0]).toMatchObject({ kind: 'craft_alchemy_poison', recipeId: 'recipe_o_dau_thoi_cot_cao', batchCount: 5 })
    station.unmount()
    rndSpy.mockRestore()
    raf.restore()
  })

  it('TuuPhuongDistillModal plays Ready -> Countdown -> Playing, catches amber heart stream, seals jar with GPU slider, and emits brew_island_wine', async () => {
    const raf = createFakeRaf()
    const actions: Record<string, unknown>[] = []
    const station = mountComp(IslandStationModal, {
      spotId: 'art_tuu_nghe',
      v3Contracts: makeRichContracts(),
      equipment: makeRichEq(),
      nowMs: 1_760_000_000_000,
      statusKey: null,
      onClose: () => {},
      onAction: (p: Record<string, unknown>) => actions.push(p),
    })

    ;(station.host.querySelector('[data-testid="btn-brew-batch-3"]') as HTMLButtonElement).click()
    await nextTick()
    ;(station.host.querySelector('[data-testid="btn-brew-recipe_ruou_thieu_dao_tu"]') as HTMLButtonElement).click()
    await nextTick()
    expect(station.host.querySelector('[data-testid="brew-minigame-modal"]')).not.toBeNull()
    await startAndFinishCountdown(station.host, raf)

    let catching = false
    for (let t = 0; t < 260 && !station.host.querySelector('[data-testid="brew-minigame-result"]'); t += 1) {
      const stream = station.host.querySelector('[data-testid="brew-stream-phase"]')?.getAttribute('data-stream-phase')
      if (stream) {
        const wantCatch = stream === 'heart'
        if (wantCatch !== catching) {
          ;(station.host.querySelector('[data-testid="btn-brew-jar-toggle"]') as HTMLButtonElement)?.click()
          catching = wantCatch
          await nextTick()
        }
      } else {
        const cursorStyle = (station.host.querySelector('.tpm-seal-cursor-track') as HTMLElement | null)?.getAttribute('style') ?? ''
        expect(cursorStyle).toContain('translate3d(')
        const sealBtn = station.host.querySelector<HTMLButtonElement>('[data-testid="btn-brew-seal"]')
        if (sealBtn) {
          sealBtn.click()
          await nextTick()
          break
        }
      }
      raf.step(75)
      await nextTick()
    }
    expect(station.host.querySelector('.wx-mg-foot [data-testid="brew-minigame-result"]')).not.toBeNull()

    ;(station.host.querySelector('[data-testid="btn-brew-claim"]') as HTMLButtonElement).click()
    await nextTick()
    expect(actions).toHaveLength(1)
    expect(actions[0]).toMatchObject({ kind: 'brew_island_wine', recipeId: 'recipe_ruou_thieu_dao_tu', batchCount: 3 })
    station.unmount()
    raf.restore()
  })

  it('LoDan, TuuPhuong, CongTuong, and DocThat support autoStart + !event.repeat spam protection + smooth hold controls', async () => {
    const raf = createFakeRaf()

    // 1. LoDanAlchemyModal: Space/Shift hold, blur release, pointer hold vs synthetic click, repeat guard, autoStart + countdownMs=0.
    const loDan = mountComp(LoDanAlchemyModal, {
      recipeName: 'Kim Sang Duoc',
      batchCount: 1,
      autoStart: true,
      countdownMs: 0,
      onClose: () => {},
      onComplete: () => {},
    })
    await nextTick()
    expect(loDan.host.querySelector('[data-testid="craft-ready-overlay"]')).toBeNull()
    expect(loDan.host.querySelector('[data-testid="btn-alchemy-stoke"]')).not.toBeNull()

    // Holding ShiftLeft (repeat: true must NOT re-trigger or break state); release on keyup.
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft', key: 'Shift', repeat: false, cancelable: true }))
    await nextTick()
    raf.step(300)
    await nextTick()
    const cooledHeat = Number(/\d+/.exec(loDan.host.querySelector('[data-testid="alchemy-heat-value"]')?.textContent ?? '')?.[0] ?? 50)
    expect(cooledHeat).toBeLessThan(50)

    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft', key: 'Shift', cancelable: true }))
    // Repeated Space keydown MUST stay trapped (defaultPrevented) and be ignored until non-repeat keydown; blur & pointerup without click clear guard cleanly.
    const leakedKeys: string[] = []
    const onLeakedKey = (e: KeyboardEvent) => leakedKeys.push(e.code || e.key)
    window.addEventListener('keydown', onLeakedKey)
    try {
      const repeatSpace = new KeyboardEvent('keydown', { code: 'Space', key: ' ', repeat: true, cancelable: true })
      window.dispatchEvent(repeatSpace)
      await nextTick()
      expect(repeatSpace.defaultPrevented).toBe(true)
      expect(leakedKeys).toEqual([])
      const stokeBtn = loDan.host.querySelector('[data-testid="btn-alchemy-stoke"]') as HTMLButtonElement
      expect(stokeBtn.classList.contains('gold')).toBe(false)

      // Pointer hold + pointerup without click (drag/right-click suppress edge case) recovers synthetic click via timeout(0).
      stokeBtn.dispatchEvent(new Event('pointerdown', { cancelable: true }))
      await nextTick()
      expect(stokeBtn.classList.contains('gold')).toBe(true)
      stokeBtn.dispatchEvent(new Event('pointerup', { cancelable: true }))
      await new Promise((resolve) => setTimeout(resolve, 10))
      await nextTick()
      expect(stokeBtn.classList.contains('gold')).toBe(false)
      const heatBeforeClick = Number(/\d+/.exec(loDan.host.querySelector('[data-testid="alchemy-heat-value"]')?.textContent ?? '')?.[0] ?? 0)
      stokeBtn.click()
      await nextTick()
      const heatAfterClick = Number(/\d+/.exec(loDan.host.querySelector('[data-testid="alchemy-heat-value"]')?.textContent ?? '')?.[0] ?? 0)
      expect(heatAfterClick).toBeGreaterThan(heatBeforeClick)

      stokeBtn.dispatchEvent(new Event('pointerdown', { cancelable: true }))
      await nextTick()
      expect(stokeBtn.classList.contains('gold')).toBe(true)
      window.dispatchEvent(new Event('blur'))
      await nextTick()
      expect(stokeBtn.classList.contains('gold')).toBe(false)
    } finally {
      window.removeEventListener('keydown', onLeakedKey)
      loDan.unmount()
    }

    // 2. CongTuongForgeModal: Space repeat=true traps key & does NOT strike, repeat=false strikes once; autoStart enters countdown when countdownMs>0.
    const forge = mountComp(CongTuongForgeModal, {
      slotLabel: 'Vu Khi',
      realmLabel: 'Hau Thien',
      autoStart: true,
      countdownMs: 600,
      onClose: () => {},
      onComplete: () => {},
    })
    await nextTick()
    expect(forge.host.querySelector('[data-testid="craft-countdown-overlay"]')).not.toBeNull()
    for (let i = 0; i < 20 && forge.host.querySelector('[data-testid="craft-countdown-overlay"]'); i += 1) {
      raf.step(50)
      await nextTick()
    }
    const forgeRepeatSpace = new KeyboardEvent('keydown', { code: 'Space', key: ' ', repeat: true, cancelable: true })
    window.dispatchEvent(forgeRepeatSpace)
    await nextTick()
    expect(forgeRepeatSpace.defaultPrevented).toBe(true)
    expect(forge.host.querySelectorAll('.cfm-badge').length).toBe(0)
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', repeat: false, cancelable: true }))
    await nextTick()
    expect(forge.host.querySelectorAll('.cfm-badge').length).toBe(1)
    forge.unmount()

    // 3. TuuPhuongDistillModal: Enter starts from ready, Space repeat=true traps key & ignored during playing.
    const brew = mountComp(TuuPhuongDistillModal, {
      recipeName: 'Thieu Dao Tu',
      batchCount: 1,
      countdownMs: 0,
      onClose: () => {},
      onComplete: () => {},
    })
    await nextTick()
    expect(brew.host.querySelector('[data-testid="craft-ready-overlay"]')).not.toBeNull()
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter', repeat: false, cancelable: true }))
    await nextTick()
    expect(brew.host.querySelector('[data-testid="craft-ready-overlay"]')).toBeNull()
    const beforeBtnText = brew.host.querySelector('[data-testid="btn-brew-jar-toggle"]')?.textContent
    const brewRepeatSpace = new KeyboardEvent('keydown', { code: 'Space', key: ' ', repeat: true, cancelable: true })
    window.dispatchEvent(brewRepeatSpace)
    await nextTick()
    expect(brewRepeatSpace.defaultPrevented).toBe(true)
    expect(brew.host.querySelector('[data-testid="btn-brew-jar-toggle"]')?.textContent).toBe(beforeBtnText)
    brew.unmount()

    // 4. DocThatDistillModal: autoStart + countdownMs=0 mounts ready-to-tap slots immediately, supports Q/W/E/A/S/D hotkeys,
    // charges Tran Doc [Space] to 4/4, and purifies active miasma traps cleanly.
    raf.restore()
    const poisonRaf = createFakeRaf()
    let fakeRnd = 0.62
    const poison = mountComp(DocThatDistillModal, {
      recipeName: 'O Dau Cao',
      batchCount: 1,
      randomFn: () => fakeRnd,
      autoStart: true,
      countdownMs: 0,
      onClose: () => {},
      onComplete: () => {},
    })
    await nextTick()
    expect(poison.host.querySelector('[data-testid="craft-ready-overlay"]')).toBeNull()
    expect((poison.host.querySelector('[data-testid="poison-slot-0"]') as HTMLButtonElement).disabled).toBe(false)
    const purifyBtn = poison.host.querySelector('[data-testid="btn-poison-purify"]') as HTMLButtonElement
    expect(purifyBtn.disabled).toBe(true)
    const poisonSpace = new KeyboardEvent('keydown', { code: 'Space', key: ' ', repeat: false, cancelable: true })
    window.dispatchEvent(poisonSpace)
    expect(poisonSpace.defaultPrevented).toBe(true)

    const leakedPoisonKeys: string[] = []
    const onPoisonKey = (e: KeyboardEvent) => leakedPoisonKeys.push(e.code || e.key)
    window.addEventListener('keydown', onPoisonKey)
    try {
      const repeatQ = new KeyboardEvent('keydown', { code: 'KeyQ', key: 'q', repeat: true, cancelable: true })
      window.dispatchEvent(repeatQ)
      expect(repeatQ.defaultPrevented).toBe(true)
      expect(leakedPoisonKeys).toEqual([])
      expect(poison.host.querySelector('[data-testid="poison-slot-0"]')?.getAttribute('data-bubble-kind')).toBe('essence')
    } finally {
      window.removeEventListener('keydown', onPoisonKey)
    }

    const hotkeys = ['KeyQ', 'KeyW', 'KeyE', 'KeyA', 'KeyS', 'KeyD'] as const
    const advanceSpawnCycle = async () => {
      for (let f = 0; f < 13; f += 1) {
        poisonRaf.step(75)
        await nextTick()
      }
    }
    // Tap initial slot 0 via KeyQ, then step & tap 3 more essence/catalyst slots via hotkeys to reach 4/4 purify charge.
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', key: 'q', repeat: false, cancelable: true }))
    await nextTick()
    for (let step = 0; step < 3; step += 1) {
      await advanceSpawnCycle()
      for (let idx = 0; idx < 6; idx += 1) {
        const slot = poison.host.querySelector<HTMLButtonElement>(`[data-testid="poison-slot-${idx}"]`)
        const kind = slot?.getAttribute('data-bubble-kind')
        if (kind === 'essence' || kind === 'catalyst') {
          window.dispatchEvent(new KeyboardEvent('keydown', { code: hotkeys[idx]!, repeat: false, cancelable: true }))
          await nextTick()
          break
        }
      }
    }
    expect(purifyBtn.disabled).toBe(false)
    expect(purifyBtn.classList.contains('gold')).toBe(true)

    // Spawn a miasma trap, then activate [Space] Tran Doc purify to clear it!
    fakeRnd = 0.1
    await advanceSpawnCycle()
    expect(poison.host.querySelectorAll('[data-bubble-kind="miasma"]').length).toBeGreaterThanOrEqual(1)
    const purityBefore = Number(/\d+/.exec(poison.host.querySelector('[data-testid="poison-purity-value"]')?.textContent ?? '')?.[0] ?? 0)
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', repeat: false, cancelable: true }))
    await nextTick()
    expect(poison.host.querySelectorAll('[data-bubble-kind="miasma"]').length).toBe(0)
    expect(purifyBtn.disabled).toBe(true)
    const purityAfter = Number(/\d+/.exec(poison.host.querySelector('[data-testid="poison-purity-value"]')?.textContent ?? '')?.[0] ?? 0)
    expect(purityAfter).toBeGreaterThan(purityBefore)
    poison.unmount()

    // 5. LoDanAlchemyModal defaults herbs to Cam Thao + Nhan Sam when ingredients prop is omitted.
    const loDanDefaults = mountComp(LoDanAlchemyModal, {
      recipeName: 'Kim Sang Duoc',
      batchCount: 1,
      autoStart: true,
      countdownMs: 0,
      onClose: () => {},
      onComplete: () => {},
    })
    await nextTick()
    const defaultHerbNames = Array.from(loDanDefaults.host.querySelectorAll('.lam-herb-name')).map((el) => el.textContent?.trim())
    expect(defaultHerbNames).toEqual(['Cam Thảo', 'Nhân Sâm'])
    loDanDefaults.unmount()

    poisonRaf.restore()
  })

  it('BreweryFishingSilkStationPanel renders painted item icons in ingredient chips and owned drink rows', async () => {
    const eq = makeRichEq()
    eq.materials.ruou_thieu_dao_tu = 2
    eq.materials.com_chay_tinh_tam = 3
    eq.materials.thanh_tam_tra = 1

    const station = mountComp(IslandStationModal, {
      spotId: 'art_tuu_nghe',
      v3Contracts: makeRichContracts(),
      equipment: eq,
      nowMs: 1_760_000_000_000,
      statusKey: null,
      onClose: () => {},
      onAction: () => {},
    })
    await nextTick()

    const ingImgs = Array.from(station.host.querySelectorAll<HTMLImageElement>('.bfs-ing img'))
    expect(ingImgs.length).toBeGreaterThan(0)
    for (const img of ingImgs) {
      expect(img.getAttribute('src')).toMatch(/^\/assets\/ui\/wuxia-ui\/icons\/(items|herbs)\/.*\.png$/)
    }

    const ownedRows = Array.from(station.host.querySelectorAll('.bfs-owned-row'))
    expect(ownedRows.length).toBe(3)
    const ownedImgs = Array.from(station.host.querySelectorAll<HTMLImageElement>('.bfs-owned-row img'))
    expect(ownedImgs.length).toBe(3)
    const srcs = ownedImgs.map((img) => img.getAttribute('src') ?? '')
    expect(srcs.some((s) => s.endsWith('/items/consumables/ruou_thieu_dao_tu.png'))).toBe(true)
    expect(srcs.some((s) => s.endsWith('/items/consumables/com_chay_tinh_tam.png'))).toBe(true)
    expect(srcs.some((s) => s.endsWith('/items/consumables/thanh_tam_tra.png'))).toBe(true)

    station.unmount()
  })

  it('LoDanCanvasFxController and DocThatCanvasFxController render flames/arcs/streams safely, guard no-op resize, and drain active FX', () => {
    let clearCalls = 0
    const fakeGrad = { addColorStop: () => {} }
    const fakeCtx = {
      setTransform: () => {},
      clearRect: () => { clearCalls += 1 },
      createRadialGradient: () => fakeGrad,
      beginPath: () => {},
      arc: () => {},
      ellipse: () => {},
      moveTo: () => {},
      quadraticCurveTo: () => {},
      bezierCurveTo: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      save: () => {},
      restore: () => {},
      translate: () => {},
      strokeText: () => {},
      fillText: () => {},
    } as unknown as CanvasRenderingContext2D

    const loCanvas = document.createElement('canvas')
    loCanvas.getContext = (() => fakeCtx) as unknown as typeof loCanvas.getContext
    const loFx = new LoDanCanvasFxController(loCanvas)
    const loSess = createLoDanAlchemySession()
    const baseSnap = loSess.getSnapshot()

    loFx.tickAndRender(0.016, baseSnap, false)
    const clearsAfterFirst = clearCalls
    loFx.resize(640, 310)
    expect(clearCalls).toBe(clearsAfterFirst)
    loFx.resize(720, 320)
    expect(clearCalls).toBe(clearsAfterFirst + 1)

    loFx.emitStokeImpulse()
    loFx.emitVentImpulse()
    loFx.emitDropBurst(0, 'exact', 'Chuan Hoa Hau!')
    loFx.emitDropBurst(-1, 'outside', 'Lech Thoi Co')
    expect(loFx.hasActiveEffects()).toBe(true)
    for (let i = 0; i < 45; i += 1) loFx.tickAndRender(0.04, { ...baseSnap, heatExact: i % 2 === 0 ? 15 : 92 }, true)
    expect(loFx.hasActiveEffects()).toBe(false)
    loFx.dispose()

    const docCanvas = document.createElement('canvas')
    docCanvas.getContext = (() => fakeCtx) as unknown as typeof docCanvas.getContext
    const docFx = new DocThatCanvasFxController(docCanvas)
    const docSess = createDocThatDistillSession()
    const docSnap = docSess.getSnapshot()

    docFx.tickAndRender(0.016, docSnap, false)
    const docClears = clearCalls
    docFx.resize(640, 310)
    expect(clearCalls).toBe(docClears)
    docFx.resize(760, 320)
    expect(clearCalls).toBe(docClears + 1)

    docFx.emitExtraction(0, 'essence', 18, 'Lien Kich x2')
    docFx.emitExtraction(2, 'catalyst', 30)
    docFx.emitBacklash(3, 'Phan Phe!')
    docFx.emitPurifyWave([1, 4], 'Tran Doc Thanh Tay! +28')
    expect(docFx.hasActiveEffects()).toBe(true)
    for (let i = 0; i < 45; i += 1) docFx.tickAndRender(0.04, docSnap, true)
    expect(docFx.hasActiveEffects()).toBe(false)
    docFx.dispose()
  })
})
