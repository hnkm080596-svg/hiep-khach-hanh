// Unit tests for Slice B Auto-Pinned Top-Center Vietnamese Boss Bar (Phase I/II Bao Khi toast,
// 2-tier Cast Bar, Break Gauge, localized JX1 Auras) and F9 Boss Preview Tuner tab.

// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import { DEFAULT_WS3D_LIVE_TUNER_OVERRIDES, type Ws3dLiveTunerOverrides } from '@/game/ws3d/ws3dLivingWorldTypes'
import viLocale from '@/locales/vi.json'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import WorldCombatHudOverlay from './WorldCombatHudOverlay.vue'
import Ws3dSkillVfxTunerSection from './Ws3dSkillVfxTunerSection.vue'

function mountComp<P extends Record<string, unknown>>(component: Component, initialProps: P) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const state = reactive({ ...initialProps }) as P
  const i18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'vi', messages: { vi: viLocale } })
  const app = createApp({ render: () => h(component, state) })
  app.use(pinia)
  app.use(i18n)
  app.mount(host)
  return { host, state, unmount: () => { app.unmount(); host.remove() } }
}

function makeBoss(overrides: Partial<WorldActorVisualState> = {}): WorldActorVisualState {
  return {
    id: 'boss_hc_1',
    kind: 'enemy',
    templateId: 'boss_huyet_cot_ma_quan',
    spritePackId: 'boss_huyet_cot_ma_quan',
    displayName: 'Huyết Cốt Ma Quân',
    x: 620,
    y: 480,
    facing: 'west',
    pose: 'attack',
    hp: 3600,
    maxHp: 4800,
    mp: 500,
    maxMp: 500,
    ward: 420,
    earthArmor: 0,
    alive: true,
    isResting: false,
    isMoving: false,
    moveSpeedPxPerSec: 0,
    isSelectedTarget: false,
    hitFlashRemainingMs: 0,
    tier: 'boss',
    element: 'fire',
    activeSeals: [],
    breakGauge: 120,
    maxBreakGauge: 200,
    isBroken: false,
    bossPhase: 1,
    jx1Auras: ['phan_chan', 'doc_vu'],
    activeTelegraphKind: 'amber_directional',
    activeSkillId: 'gm_kim_mao_cuong_tram',
    activeSkillNameKey: 'enemySkills.gm_kim_mao_cuong_tram.name',
    windupProgressPct: 55,
    enragedActive: false,
    ...overrides,
  }
}

describe('WorldBossBarHud & F9 Boss Preview Tuner', () => {
  it('auto-pins nearby untargeted Boss with Phase I/II Bao Khi toast, 2-tier Cast Bar, Break Gauge, and Vietnamese JX1 Auras', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const boss = makeBoss()
    const mounted = mountComp(WorldCombatHudOverlay, {
      playerDisplayName: 'Hiệp Khách',
      hp: 900, maxHp: 1000, mp: 300, maxMp: 400, ward: 0, earthArmor: 0,
      alive: true, isInCombat: true, isResting: false, combatExp: 100, insightPool: 50,
      chuThienRemainderSeconds: 0,
      selectedTarget: null,
      enemies: [boss],
      playerPos: { x: 520, y: 480 },
      skillSlots: [],
      autoCombatEnabled: false,
    })

    const bossBar = mounted.host.querySelector('[data-testid="hud-boss-bar"]')
    expect(bossBar).not.toBeNull()
    expect(bossBar?.textContent).toContain('Thủ Lĩnh')
    expect(bossBar?.textContent).toContain('Huyết Cốt Ma Quân')
    expect(bossBar?.textContent).toContain('Giai Đoạn I')
    expect(bossBar?.textContent).toContain('Hộ Thuẫn 420')
    expect(bossBar?.textContent).toContain('Vỡ Thế')
    expect(mounted.host.querySelector('[data-testid="boss-cast-bar-fill"]')?.className).toContain('is-amber')
    expect(mounted.host.querySelector('[data-testid="boss-cast-skill-name"]')?.textContent).toContain('Kim Mao Cương Trảm')
    expect(mounted.host.querySelector('[data-testid="boss-aura-phan_chan"]')?.textContent).toContain('Phản Chấn')
    expect(mounted.host.querySelector('[data-testid="boss-aura-doc_vu"]')?.textContent).toContain('Độc Vụ')
    expect(mounted.host.querySelector('[data-testid="boss-phase2-banner"]')).toBeNull()

    // Transition Boss to Phase 2 Bao Khi with crimson_heavy telegraph -> toast + crimson cast bar!
    mounted.state.enemies = [makeBoss({
      hp: 2100,
      bossPhase: 2,
      enragedActive: true,
      activeTelegraphKind: 'crimson_heavy',
      activeSkillId: 'boss_phase2_shockwave',
      activeSkillNameKey: 'enemySkills.boss_phase2_shockwave.name',
      windupProgressPct: 72,
    })]
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="boss-phase-badge"]')?.textContent).toContain('Giai Đoạn II · Bạo Khí')
    expect(mounted.host.querySelector('[data-testid="boss-enrage-badge"]')?.textContent).toContain('Cuồng Bạo')
    expect(mounted.host.querySelector('[data-testid="boss-cast-bar-fill"]')?.className).toContain('is-crimson')
    expect(mounted.host.querySelector('[data-testid="boss-phase2-banner"]')).toBeNull()
    expect(
      useUiNotificationStore().history.some((entry) => entry.text?.includes('BẠO KHÍ · GIAI ĐOẠN II')),
    ).toBe(true)

    // Boss in post-swing attack recovery (pose='attack', windupProgressPct=0, no activeTelegraphKind) must NOT fabricate a fake cast bar.
    mounted.state.enemies = [makeBoss({
      pose: 'attack',
      activeTelegraphKind: undefined,
      activeSkillId: undefined,
      activeSkillNameKey: undefined,
      windupProgressPct: 0,
    })]
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="target-windup-bar"]')).toBeNull()

    // Posture Broken hides cast bar and displays Vo The stagger label.
    mounted.state.enemies = [makeBoss({ isBroken: true, breakGauge: 0 })]
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="target-windup-bar"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="target-break-gauge"]')?.textContent).toContain('Vỡ Thế · Trọng Thương!')

    // Far-away undamaged idle boss does NOT auto-pin.
    mounted.state.enemies = [makeBoss({ x: 2500, y: 2500, hp: 4800, maxHp: 4800, activeTelegraphKind: undefined, windupProgressPct: 0, bossPhase: 1 })]
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="hud-boss-bar"]')).toBeNull()

    mounted.unmount()
    expect(warnSpy.mock.calls.filter((c) => String(c[0] ?? '').includes('[intlify]'))).toEqual([])
    warnSpy.mockRestore()
  })

  it('switches to F9 Boss Preview tab and dispatches bossPreviewPresetId + trigger seq', async () => {
    const patches: Partial<Ws3dLiveTunerOverrides>[] = []
    const mounted = mountComp(Ws3dSkillVfxTunerSection, {
      overrides: { ...DEFAULT_WS3D_LIVE_TUNER_OVERRIDES },
      'onUpdate:overrides': (patch: Partial<Ws3dLiveTunerOverrides>) => patches.push(patch),
    })

    const bossTab = mounted.host.querySelector('[data-testid="live-tuner-skill-tab-boss"]') as HTMLButtonElement
    expect(bossTab).not.toBeNull()
    bossTab.click()
    await nextTick()

    expect(mounted.host.querySelector('[data-testid="live-tuner-boss-section"]')).not.toBeNull()
    const ringBtn = mounted.host.querySelector('[data-testid="live-tuner-boss-expanding_ring"]') as HTMLButtonElement
    expect(ringBtn).not.toBeNull()
    ringBtn.click()
    await nextTick()

    expect(patches).toContainEqual({ bossPreviewPresetId: 'expanding_ring', bossPreviewTriggerSeq: 1 })
    mounted.unmount()
  })
})
