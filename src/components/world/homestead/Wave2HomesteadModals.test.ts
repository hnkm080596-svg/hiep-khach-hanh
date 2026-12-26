// @vitest-environment jsdom
import { createPinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import IslandStationModal from '../IslandStationModal.vue'
import KhaiKhoangMatch3Modal from './KhaiKhoangMatch3Modal.vue'
import VuonDuocMatch2Modal from './VuonDuocMatch2Modal.vue'
import vuonDuocModalRaw from './VuonDuocMatch2Modal.vue?raw'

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

function makeContracts(opts?: {
  readonly activityEnergy?: number
  readonly dailyGardenRunCount?: number
  readonly dailyMiningRunCount?: number
  readonly congTuongScore?: number
}): V3OwnerUiContractsBundle {
  return {
    hudHeaderAndPools: {
      realmId: 'postnatal',
      layer0SubCap: 16,
      weaponMasteryCap: 50,
      isCultivatingChuThien: false,
      pools: {
        activityEnergy: opts?.activityEnergy ?? 240,
        cultivationSpirit: 240,
        combatStamina: 480,
      },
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
        y_thuat: { score: 60, exp: 0 },
        doc_thuat: { score: 80, exp: 0 },
        tuu_nghe: { score: 10, exp: 0 },
        cong_tuong: { score: opts?.congTuongScore ?? 100, exp: 0 },
      },
      plots: [],
      permanentFoodStatGained: 0,
      dailyGardenRunCount: opts?.dailyGardenRunCount ?? 0,
      dailyGardenRunCap: 6,
      dailyMiningRunCount: opts?.dailyMiningRunCount ?? 0,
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

function hasAnyLineMatch(board: readonly string[]): boolean {
  for (let r = 0; r < 6; r += 1) {
    for (let c = 0; c <= 5; c += 1) {
      const i = r * 8 + c
      if (board[i] && board[i] === board[i + 1] && board[i] === board[i + 2]) return true
    }
  }
  for (let c = 0; c < 8; c += 1) {
    for (let r = 0; r <= 3; r += 1) {
      const i = r * 8 + c
      if (board[i] && board[i] === board[i + 8] && board[i] === board[i + 16]) return true
    }
  }
  return false
}

function readDomMatch3Board(host: HTMLElement): string[] {
  const out: string[] = []
  for (let idx = 0; idx < 48; idx += 1) {
    const kind = host.querySelector(`[data-testid="mining-tile-${idx}"]`)?.getAttribute('data-tile-kind') ?? ''
    out.push(kind)
  }
  return out
}

function findDomSwapByValidity(board: readonly string[], wantValid: boolean): [number, number] | null {
  for (let idx = 0; idx < 48; idx += 1) {
    const row = Math.floor(idx / 8)
    const col = idx % 8
    const neighbors = [col < 7 ? idx + 1 : -1, row < 5 ? idx + 8 : -1]
    for (const next of neighbors) {
      if (next < 0) continue
      const copy = [...board]
      const tmp = copy[idx]!
      copy[idx] = copy[next]!
      copy[next] = tmp
      if (hasAnyLineMatch(copy) === wantValid) return [idx, next]
    }
  }
  return null
}

describe('Wave 2 Du Tien Dao 5x4 Match-2 & 8x6 Mining Match-3 UI Modals', () => {
  it('completes Vuon Duoc 5x4 Match-2 with Start->Center-Stack Deal choreography, Possible/Collected sidebar, and quota gating', async () => {
    vi.useFakeTimers()
    try {
      const actions: Record<string, unknown>[] = []
      const nowMs = 1_760_000_000_000
      const station = mountComp(IslandStationModal, {
        spotId: 'art_trong_duoc',
        v3Contracts: makeContracts({ activityEnergy: 40 }),
        equipment: null,
        nowMs,
        statusKey: null,
        onClose: () => {},
        onAction: (payload: Record<string, unknown>) => actions.push(payload),
      })

      expect(station.host.querySelector('[data-testid="island-station-modal"]')).toBeNull()
      expect(station.host.querySelector('[data-testid="garden-match2-modal"]')).not.toBeNull()
      ;(station.host.querySelector('[data-testid="btn-garden-pool-poison"]') as HTMLButtonElement).click()
      await nextTick()
      expect(station.host.querySelector('[data-testid="garden-match2-modal"]')).not.toBeNull()
      expect(station.host.querySelector('.wx-mg-stage--split')).not.toBeNull()
      expect(station.host.querySelector('[data-testid="garden-possible-drops"]')).not.toBeNull()
      expect(station.host.querySelector('[data-testid="garden-collected-tally"]')).not.toBeNull()
      expect(station.host.querySelector('[data-testid="garden-start-overlay"]')).not.toBeNull()
      expect(station.host.querySelectorAll('[data-testid^="garden-card-"]').length).toBe(20)
      expect(station.host.querySelectorAll('.gm2-card.is-deck-stacked').length).toBe(20)
      expect(station.host.querySelector('[data-testid="garden-card-20"]')).toBeNull()

      ;(station.host.querySelector('[data-testid="btn-garden-match2-start"]') as HTMLButtonElement).click()
      await nextTick()
      expect(station.host.querySelectorAll('.gm2-card.is-dealing').length).toBe(20)
      vi.advanceTimersByTime(560)
      await nextTick()
      expect(station.host.querySelector('[data-testid="garden-start-overlay"]')).toBeNull()
      expect(station.host.querySelector('.wx-mg-foot [data-testid="garden-match2-preview"]')).not.toBeNull()

      const pairsByIconSrc = new Map<string, number[]>()
      for (let idx = 0; idx < 20; idx += 1) {
        const cardBtn = station.host.querySelector(`[data-testid="garden-card-${idx}"]`) as HTMLButtonElement
        expect(cardBtn.querySelector('.gm2-card-inner')).not.toBeNull()
        expect(cardBtn.querySelector('.gm2-face-back')).not.toBeNull()
        expect(cardBtn.querySelector('.gm2-card-name')).toBeNull()
        expect(cardBtn.getAttribute('title')).toBeNull()
        const img = cardBtn.querySelector('.gm2-face-front img') as HTMLImageElement
        expect(img.getAttribute('alt')).toBe('')
        expect(img.getAttribute('title')).toBeNull()
        const src = img.getAttribute('src') ?? ''
        expect(src.length).toBeGreaterThan(0)
        const bucket = pairsByIconSrc.get(src) ?? []
        bucket.push(idx)
        pairsByIconSrc.set(src, bucket)
      }
      expect([...pairsByIconSrc.values()].every((pair) => pair.length >= 2 && pair.length % 2 === 0)).toBe(true)

      for (const bucket of pairsByIconSrc.values()) {
        for (let k = 0; k < bucket.length; k += 2) {
          const firstBtn = station.host.querySelector(`[data-testid="garden-card-${bucket[k]!}"]`) as HTMLButtonElement
          const secondBtn = station.host.querySelector(`[data-testid="garden-card-${bucket[k + 1]!}"]`) as HTMLButtonElement
          firstBtn.click()
          await nextTick()
          const revealedAria = firstBtn.getAttribute('aria-label') ?? ''
          expect(revealedAria).toContain(String(bucket[k]! + 1))
          expect(revealedAria).not.toContain('Phụ Tử')
          expect(revealedAria).not.toContain('Ô Đầu')
          secondBtn.click()
          await nextTick()
          expect(firstBtn.classList.contains('is-matched')).toBe(true)
          expect(secondBtn.classList.contains('is-matched')).toBe(true)
          expect(firstBtn.classList.contains('is-face-up')).toBe(true)
          expect(secondBtn.classList.contains('is-face-up')).toBe(true)
          expect(firstBtn.querySelector('.gm2-face-front')?.getAttribute('aria-hidden')).toBe('false')
          expect(secondBtn.querySelector('.gm2-face-front')?.getAttribute('aria-hidden')).toBe('false')
        }
      }
      expect(station.host.querySelectorAll('[data-testid="garden-collected-tally"] .gm2-collected-item').length).toBeGreaterThanOrEqual(1)

      const glowLine = vuonDuocModalRaw.split(/\r?\n/).find((line) => line.includes('@keyframes gm2MatchGlow')) ?? ''
      expect(glowLine).toContain('0%')
      expect(glowLine).toContain('45%')
      expect(glowLine).toContain('100%')
      expect(glowLine.match(/rotateY\(180deg\)/g)?.length ?? 0).toBeGreaterThanOrEqual(3)
      expect(vuonDuocModalRaw).toContain('.gm2-card.is-matched .gm2-card-icon')
      expect(vuonDuocModalRaw).toContain('animation: gm2MatchIconPop')
      expect(vuonDuocModalRaw).toContain('background: transparent')
      expect(vuonDuocModalRaw).toContain('prefers-reduced-motion: reduce')

      expect(station.host.querySelector('.wx-mg-foot [data-testid="garden-match2-result"]')).not.toBeNull()
      expect(station.host.querySelector('[data-testid="btn-garden-match2-claim"]')).not.toBeNull()
      ;(station.host.querySelector('[data-testid="btn-garden-match2-claim"]') as HTMLButtonElement).click()
      await nextTick()

      expect(actions).toHaveLength(1)
      expect(actions[0]).toMatchObject({ kind: 'complete_garden_match2', poolId: 'poison', grade: 'perfect' })
      station.state.lastGardenRewards = { phu_tu: 3, o_dau: 2 }
      await nextTick()
      expect(station.host.querySelector('[data-testid="garden-last-rewards"]')).not.toBeNull()
      station.unmount()

      const gated = mountComp(IslandStationModal, {
        spotId: 'art_trong_duoc',
        v3Contracts: makeContracts({ dailyGardenRunCount: 6, activityEnergy: 240 }),
        equipment: null,
        nowMs,
        statusKey: null,
        onClose: () => {},
        onAction: () => actions.push({ kind: 'unexpected' }),
      })
      expect((gated.host.querySelector('[data-testid="btn-garden-match2-start"]') as HTMLButtonElement).disabled).toBe(true)
      gated.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('plays Khai Khoang 8x6 Match-3 with Start->48 Falling Ores choreography, Possible/Collected sidebar, and gates low HL', async () => {
    vi.useFakeTimers()
    try {
      const actions: Record<string, unknown>[] = []
      const nowMs = 1_760_000_000_000
      const station = mountComp(IslandStationModal, {
        spotId: 'art_khai_khoang',
        v3Contracts: makeContracts({ activityEnergy: 40, congTuongScore: 100 }),
        equipment: null,
        nowMs,
        statusKey: null,
        onClose: () => {},
        onAction: (payload: Record<string, unknown>) => actions.push(payload),
      })

      expect(station.host.querySelector('[data-testid="island-station-modal"]')).toBeNull()
      expect(station.host.textContent).not.toContain('Gỗ Thô')
      expect(station.host.textContent).not.toContain('Gỗ Thân')
      expect(station.host.querySelector('[data-testid="mining-match3-modal"]')).not.toBeNull()
      expect(station.host.querySelector('.mm3-board-frame')).toBeNull()
      expect(station.host.querySelector('[data-testid="mining-grade-progress"]')).not.toBeNull()
      expect(station.host.querySelector('[data-testid="mining-possible-drops"]')).not.toBeNull()
      expect(station.host.querySelector('[data-testid="mining-ore-tally"]')).not.toBeNull()
      expect(station.host.querySelector('[data-testid="mining-start-overlay"]')).not.toBeNull()
      expect(station.host.querySelectorAll('.mm3-tile.is-pre-drop')).toHaveLength(48)

      ;(station.host.querySelector('[data-testid="btn-mining-match3-start"]') as HTMLButtonElement).click()
      await nextTick()
      expect(station.host.querySelectorAll('.mm3-tile.is-intro-dropping')).toHaveLength(48)
      vi.advanceTimersByTime(500)
      await nextTick()
      expect(station.host.querySelector('[data-testid="mining-start-overlay"]')).toBeNull()

      const tileIcons = station.host.querySelectorAll('.mm3-tile-icon') as NodeListOf<HTMLImageElement>
      expect(tileIcons).toHaveLength(48)
      for (const img of tileIcons) expect(img.getAttribute('src')?.length).toBeGreaterThan(0)

      const invalidPair = findDomSwapByValidity(readDomMatch3Board(station.host), false)
      expect(invalidPair).not.toBeNull()
      ;(station.host.querySelector(`[data-testid="mining-tile-${invalidPair![0]}"]`) as HTMLButtonElement).click()
      ;(station.host.querySelector(`[data-testid="mining-tile-${invalidPair![1]}"]`) as HTMLButtonElement).click()
      await nextTick()
      expect(station.host.querySelector('[data-testid="mining-moves-left"]')?.textContent).toContain('10')
      expect(station.host.querySelector('[data-testid="mining-tile-' + invalidPair![0] + '"]')?.classList.contains('is-invalid')).toBe(true)
      vi.advanceTimersByTime(300)
      await nextTick()

      for (let move = 0; move < 10; move += 1) {
        const validPair = findDomSwapByValidity(readDomMatch3Board(station.host), true)
        expect(validPair).not.toBeNull()
        ;(station.host.querySelector(`[data-testid="mining-tile-${validPair![0]}"]`) as HTMLButtonElement).click()
        ;(station.host.querySelector(`[data-testid="mining-tile-${validPair![1]}"]`) as HTMLButtonElement).click()
        await nextTick()
        vi.advanceTimersByTime(2500)
        await nextTick()
      }

      expect(station.host.querySelector('[data-testid="mining-match3-result"]')).not.toBeNull()
      ;(station.host.querySelector('[data-testid="btn-mining-match3-claim"]') as HTMLButtonElement).click()
      await nextTick()

      expect(actions).toHaveLength(1)
      expect(actions[0]).toMatchObject({ kind: 'complete_mining_match3' })
      station.unmount()

      const lowHl = mountComp(IslandStationModal, {
        spotId: 'art_khai_khoang',
        v3Contracts: makeContracts({ activityEnergy: 5 }),
        equipment: null,
        nowMs,
        statusKey: null,
        onClose: () => {},
        onAction: () => {},
      })
      expect((lowHl.host.querySelector('[data-testid="btn-mining-match3-start"]') as HTMLButtonElement).disabled).toBe(true)
      lowHl.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('animates KhaiKhoangMatch3Modal shatter/drop waves, supports fast-click flush, pointer drag-swipe, and progress bar updates on 8x6', async () => {
    vi.useFakeTimers()
    try {
      const modal = mountComp(KhaiKhoangMatch3Modal, {
        congTuongScore: 100,
        randomFn: () => 0.35,
        onClose: () => {},
        onComplete: () => {},
      })
      await nextTick()
      ;(modal.host.querySelector('[data-testid="btn-mining-match3-start"]') as HTMLButtonElement).click()
      vi.advanceTimersByTime(500)
      await nextTick()

      const progressFill = modal.host.querySelector('[data-testid="mining-grade-progress"] .mm3-progress-fill') as HTMLElement
      expect(progressFill.style.transform).toContain('scaleX(0.0000)')

      const firstPair = findDomSwapByValidity(readDomMatch3Board(modal.host), true)
      expect(firstPair).not.toBeNull()
      ;(modal.host.querySelector(`[data-testid="mining-tile-${firstPair![0]}"]`) as HTMLButtonElement).click()
      ;(modal.host.querySelector(`[data-testid="mining-tile-${firstPair![1]}"]`) as HTMLButtonElement).click()
      await nextTick()
      expect(modal.host.querySelector('[data-testid="mining-moves-left"]')?.textContent).toContain('9')

      vi.advanceTimersByTime(130)
      await nextTick()
      expect(modal.host.querySelectorAll('.mm3-tile.is-clearing').length).toBeGreaterThanOrEqual(3)
      expect(progressFill.style.transform).not.toContain('scaleX(0.0000)')

      ;(modal.host.querySelector('[data-testid="mining-tile-0"]') as HTMLButtonElement).click()
      await nextTick()
      expect(modal.host.querySelectorAll('.mm3-tile.is-clearing')).toHaveLength(0)

      const board = readDomMatch3Board(modal.host)
      const dragPair = findDomSwapByValidity(board, true)
      expect(dragPair).not.toBeNull()
      const [a, b] = dragPair!
      const dx = ((b % 8) - (a % 8)) * 42
      const dy = (Math.floor(b / 8) - Math.floor(a / 8)) * 42
      const tileA = modal.host.querySelector(`[data-testid="mining-tile-${a}"]`) as HTMLButtonElement
      const boardEl = modal.host.querySelector('[data-testid="mining-match3-board"]') as HTMLElement
      tileA.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 100, clientY: 100 }))
      boardEl.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 100 + dx, clientY: 100 + dy }))
      boardEl.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
      await nextTick()
      expect(modal.host.querySelector('[data-testid="mining-moves-left"]')?.textContent).toContain('8')

      modal.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('animates VuonDuocMatch2Modal center-stack deal-out, 3D deal-down stagger across 5x4, early preview click exemption, and mismatch shake', async () => {
    vi.useFakeTimers()
    let fakeNow = 0
    const rafQueue: FrameRequestCallback[] = []
    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow)
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
      rafQueue.length = 0
    })

    try {
      const naturalModal = mountComp(VuonDuocMatch2Modal, {
        poolId: 'herb',
        masteryScore: 60,
        randomFn: () => 0.35,
        onClose: () => {},
        onComplete: () => {},
      })
      await nextTick()
      expect(naturalModal.host.querySelectorAll('.gm2-card.is-deck-stacked')).toHaveLength(20)
      ;(naturalModal.host.querySelector('[data-testid="btn-garden-match2-start"]') as HTMLButtonElement).click()
      await nextTick()
      expect(naturalModal.host.querySelectorAll('.gm2-card.is-dealing')).toHaveLength(20)
      vi.advanceTimersByTime(560)
      await nextTick()

      for (let step = 0; step < 26; step += 1) {
        fakeNow += 70
        const cb = rafQueue.shift()
        if (cb) cb(fakeNow)
      }
      await nextTick()
      expect(naturalModal.host.querySelector('[data-testid="garden-match2-preview"]')).not.toBeNull()
      const card0Inner = naturalModal.host.querySelector('[data-testid="garden-card-0"] .gm2-card-inner') as HTMLElement
      const card2Inner = naturalModal.host.querySelector('[data-testid="garden-card-2"] .gm2-card-inner') as HTMLElement
      const card19Inner = naturalModal.host.querySelector('[data-testid="garden-card-19"] .gm2-card-inner') as HTMLElement
      expect(card0Inner.style.transitionDelay).toBe('')
      expect(card2Inner.style.transitionDelay).toBe('44ms')
      expect(card19Inner.style.transitionDelay).toBe('154ms')
      naturalModal.unmount()

      const earlyModal = mountComp(VuonDuocMatch2Modal, {
        poolId: 'herb',
        masteryScore: 60,
        randomFn: () => 0.35,
        onClose: () => {},
        onComplete: () => {},
      })
      await nextTick()
      ;(earlyModal.host.querySelector('[data-testid="btn-garden-match2-start"]') as HTMLButtonElement).click()
      vi.advanceTimersByTime(560)
      await nextTick()

      const firstCard = earlyModal.host.querySelector('[data-testid="garden-card-5"]') as HTMLButtonElement
      const firstSrc = firstCard.querySelector('.gm2-face-front img')?.getAttribute('src') ?? ''
      firstCard.click()
      await nextTick()
      expect(earlyModal.host.querySelector('[data-testid="garden-match2-preview"]')).not.toBeNull()
      expect(firstCard.classList.contains('is-revealed')).toBe(true)
      expect(firstCard.classList.contains('is-face-up')).toBe(true)
      expect((firstCard.querySelector('.gm2-card-inner') as HTMLElement).style.transitionDelay).toBe('')
      expect((earlyModal.host.querySelector('[data-testid="garden-card-19"] .gm2-card-inner') as HTMLElement).style.transitionDelay).toBe('154ms')

      let mismatchIdx = -1
      for (let idx = 0; idx < 20; idx += 1) {
        if (idx === 5) continue
        const src = earlyModal.host.querySelector(`[data-testid="garden-card-${idx}"] .gm2-face-front img`)?.getAttribute('src') ?? ''
        if (src && src !== firstSrc) { mismatchIdx = idx; break }
      }
      expect(mismatchIdx).toBeGreaterThanOrEqual(0)
      const secondCard = earlyModal.host.querySelector(`[data-testid="garden-card-${mismatchIdx}"]`) as HTMLButtonElement
      secondCard.click()
      await nextTick()
      expect(firstCard.classList.contains('is-mismatch')).toBe(true)
      expect(secondCard.classList.contains('is-mismatch')).toBe(true)

      earlyModal.unmount()
    } finally {
      perfSpy.mockRestore()
      rafSpy.mockRestore()
      cancelRafSpy.mockRestore()
      vi.useRealTimers()
    }
  })
})
