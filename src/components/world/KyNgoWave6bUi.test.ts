// @vitest-environment jsdom
// Component regression tests for Wave 6B Ky Ngo modal & vitals HUD fixes:
// 1. Leave confirmation blocks Digit1..3 shortcuts in KyNgoThreeBoxesPicker.
// 2. Resolved modal hides pre-choice warning badge and renders sixArtsExp reward pills.
// 3. CombatVitalsHud displays player poisoned status chip when worldHudStore reports active poison.

import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { getKyNgoStepDef } from '@/core/ky-ngo/KyNgoCatalog'
import type { KyNgoActiveSpawn, KyNgoResolutionOutcome } from '@/core/ky-ngo/KyNgoContracts'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import CombatVitalsHud from './CombatVitalsHud.vue'
import KyNgoDialogueModal from './KyNgoDialogueModal.vue'

function mountComponent(component: Component, props: Record<string, unknown>) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const pinia = createPinia()
  setActivePinia(pinia)
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'vi',
    messages: { vi: viLocale, en },
  })
  const state = reactive(props)
  const app = createApp({
    render: () => h(component, state),
  })
  app.use(pinia)
  app.use(i18n)
  app.mount(host)
  return {
    host,
    state,
    cleanup: () => {
      app.unmount()
      host.remove()
    },
  }
}

function makeSpawn(stepId: 'kn_01' | 'kn_02'): KyNgoActiveSpawn {
  return {
    spawnId: `test_spawn_${stepId}`,
    chainId: stepId === 'kn_01' ? 'kn_01_van_doc' : 'kn_02_man_thien',
    stepId,
    zoneId: stepId === 'kn_01' ? 'road_so_cap_giang_nam' : 'town_lac_duong',
    position: { x: 1000, y: 1000 },
    spawnedAtMs: 1_760_000_000_000,
    expiresAtMs: 1_760_001_000_000,
    engaged: false,
    source: 'debug_forced',
  }
}

describe('Wave 6B UI Regression: KyNgoDialogueModal & CombatVitalsHud', () => {
  it('blocks Digit1 keyboard selection in three_boxes mode while leave confirmation is open', async () => {
    const onChoose = vi.fn()
    const onAbort = vi.fn()
    const mounted = mountComponent(KyNgoDialogueModal, {
      open: true,
      activeSpawn: makeSpawn('kn_02'),
      outcome: null,
      onChoose,
      onAbort,
      onCloseOutcome: () => undefined,
    })
    await nextTick()

    const closeBtn = mounted.host.querySelector(
      '[data-testid="btn-ky-ngo-close"]',
    ) as HTMLButtonElement | null
    expect(closeBtn).not.toBeNull()
    closeBtn!.click()
    await nextTick()

    expect(mounted.host.querySelector('[data-testid="ky-ngo-leave-confirm"]')).not.toBeNull()

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1', key: '1', bubbles: true }))
    await nextTick()

    expect(onChoose).not.toHaveBeenCalled()
    expect(mounted.host.querySelector('[data-testid="ky-ngo-leave-confirm"]')).not.toBeNull()

    // Background HUD projection sync clones activeSpawn with the same spawnId; confirm dialog must stay open.
    mounted.state.activeSpawn = { ...makeSpawn('kn_02') }
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="ky-ngo-leave-confirm"]')).not.toBeNull()
    mounted.cleanup()
  })

  it('hides pre-choice leave warning badge and renders sixArtsExp pill when kn_01 resolves', async () => {
    const step = getKyNgoStepDef('kn_01')!
    const outcome: KyNgoResolutionOutcome = {
      ok: true,
      status: 'secret_success',
      chainId: step.chainId,
      stepId: step.stepId,
      narrativeKey: 'kyNgo.steps.kn_01.outcomeSecret',
      consumedSpawn: true,
      awardedScrollId: 'giang_ho_van_doc_chan_kinh',
      reward: step.secretReward,
    }

    const mounted = mountComponent(KyNgoDialogueModal, {
      open: true,
      activeSpawn: null,
      outcome,
      onChoose: () => undefined,
      onAbort: () => undefined,
      onCloseOutcome: () => undefined,
    })
    await nextTick()

    expect(mounted.host.querySelector('[data-testid="ky-ngo-close-warning-badge"]')).toBeNull()
    const rewardPills = [...mounted.host.querySelectorAll('.ky-ngo-pill')].map(
      (el) => el.textContent?.trim() ?? '',
    )
    expect(
      rewardPills.some(
        (txt) => txt.includes('+80') && txt.includes(viLocale.homestead.sixArtsNames.doc_thuat),
      ),
    ).toBe(true)
    mounted.cleanup()
  })

  it('shows and hides player-poisoned-chip in CombatVitalsHud from worldHudStore', async () => {
    const mounted = mountComponent(CombatVitalsHud, {
      playerDisplayName: 'Wave6B Hero',
      hp: 400,
      maxHp: 1000,
      mp: 120,
      maxMp: 200,
      ward: 0,
      earthArmor: 0,
      alive: true,
      isInCombat: false,
      isResting: false,
      autoCombatEnabled: false,
      combatExp: 0,
      insightPool: 0,
      chuThienRemainderSeconds: 0,
    })
    const hudStore = useWorldHudStore()
    hudStore.playerPoisonedRemainingSec = 6
    await nextTick()

    const chip = mounted.host.querySelector('[data-testid="player-poisoned-chip"]')
    expect(chip).not.toBeNull()
    expect(chip?.textContent).toContain(viLocale.hud.poisoned)
    expect(chip?.textContent).toContain('6s')

    hudStore.playerPoisonedRemainingSec = 0
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="player-poisoned-chip"]')).toBeNull()
    mounted.cleanup()
  })
})
