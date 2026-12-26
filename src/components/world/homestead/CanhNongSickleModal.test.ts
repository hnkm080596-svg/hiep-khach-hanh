// @vitest-environment jsdom
import { createPinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { createCanhNongSickleSession } from '@/core/homestead/CanhNongSickleEngine'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import CanhNongSickleModal from './CanhNongSickleModal.vue'
import CanhNongStationPanel from '../CanhNongStationPanel.vue'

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

describe('CanhNongSickleModal v3.8 ("Nhat But Dien Canh" 6x5 One-Stroke Puzzle)', () => {
  it('launches directly without outer station modal, switches pools inline, and completes 6x5 one-stroke path', async () => {
    vi.useFakeTimers()
    try {
      const completed: Record<string, unknown>[] = []
      const panel = mountComp(CanhNongStationPanel, {
        sixArts: { tuu_nghe: { score: 100, exp: 0 }, cong_tuong: { score: 150, exp: 0 } },
        activityEnergy: 40,
        dailyRunCount: 0,
        dailyRunCap: 6,
        equipment: null,
        lastRewards: null,
        onCompleteFarm: (p: Record<string, unknown>) => completed.push(p),
      })
      expect(panel.host.querySelector('[data-testid="farm-sickle-modal"]')).not.toBeNull()
      expect(panel.host.querySelectorAll('[data-testid^="farm-plot-"]').length).toBe(30)
      ;(panel.host.querySelector('[data-testid="btn-farm-pool-silk"]') as HTMLButtonElement).click()
      await nextTick()
      panel.unmount()

      const modal = mountComp(CanhNongSickleModal, {
        poolId: 'silk',
        masteryScore: 150,
        randomFn: () => 0.37,
        onComplete: (p: Record<string, unknown>) => completed.push(p),
      })
      ;(modal.host.querySelector('[data-testid="btn-farm-sickle-start"]') as HTMLButtonElement).click()
      vi.advanceTimersByTime(500)
      await nextTick()

      const mirror = createCanhNongSickleSession({ poolId: 'silk', masteryScore: 150, random: () => 0.37 })
      const sol = mirror.getSnapshot().solutionPath
      for (let i = 1; i < sol.length; i += 1) {
        ;(modal.host.querySelector(`[data-testid="farm-plot-${sol[i]}"]`) as HTMLButtonElement).click()
        await nextTick()
      }
      expect(modal.host.querySelector('[data-testid="farm-one-stroke-svg"]')).not.toBeNull()
      ;(modal.host.querySelector('[data-testid="btn-farm-sickle-claim"]') as HTMLButtonElement).click()
      await nextTick()
      expect(completed).toHaveLength(1)
      expect(completed[0]).toMatchObject({ poolId: 'silk', grade: 'perfect' })
      modal.unmount()
    } finally {
      vi.useRealTimers()
    }
  })
})
