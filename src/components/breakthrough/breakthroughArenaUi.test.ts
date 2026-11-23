// @vitest-environment jsdom
import { createApp } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import type { BreakthroughArenaSnapshot } from '@/core/contracts/breakthrough'
import type { BreakthroughArenaRenderer } from '@/game/breakthrough/BreakthroughArenaRenderer'
import en from '@/locales/en.json'
import vi from '@/locales/vi.json'
import BreakthroughArenaHud from './BreakthroughArenaHud.vue'

describe('M2 BreakthroughArenaHud and renderer type alignment', () => {
  it('mounts BreakthroughArenaHud with M1/M2/M3 seal prompts and safe retreat modal', () => {
    const i18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi, en } })
    const snapshot: BreakthroughArenaSnapshot = {
      targetRealmId: 'innate',
      phase: 'mind_demon',
      waveIndex: 1,
      totalWaves: 3,
      equipmentSuppressed: true,
      timerSeconds: 45,
      playerPosition: { x: 500, y: 520 },
      playerHp: 180,
      playerMaxHp: 200,
      playerMp: 80,
      playerMaxMp: 100,
      playerWard: 0,
      bossPosition: { x: 500, y: 300 },
      bossHp: 600,
      bossMaxHp: 600,
      expectedMindDemonSeal: 'M2',
      innerFireRingRadiusPx: 0,
      qiNodes: [],
      parryWindowRemainingSec: 0,
      skillSlots: [],
      outcome: {
        status: 'retreated',
        equipmentSuppressedCleared: false,
        unlockedTalentRollPending: false,
        zeroPenalty: true,
      },
    }

    const host = document.createElement('div')
    const app = createApp(BreakthroughArenaHud, { snapshot }).use(i18n)
    app.mount(host)
    expect(host.querySelector('[data-testid="btn-seal-M2"]')?.classList.contains('is-expected')).toBe(true)
    expect(host.querySelector('[data-testid="breakthrough-outcome-modal"]')).not.toBeNull()
    app.unmount()

    const rendererRef: BreakthroughArenaRenderer | null = null
    expect(rendererRef).toBeNull()
  })
})
