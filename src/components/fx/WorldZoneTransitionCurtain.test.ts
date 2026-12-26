// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DU_TIEN_DAO_ZONE_ID } from '@/core/homestead/DuTienDaoIslandCatalog'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import CombatVitalsHud from '@/components/world/CombatVitalsHud.vue'
import HudUtilityTray from '@/components/world/HudUtilityTray.vue'
import {
  resolveNearestWorldInteractable,
  resolveWorldInteractLabel,
} from '@/components/world/worldInteractResolver'
import { STARTER_ZONE_DEF } from '@/data/maps/starterZoneManifest'
import { THIEU_LAM_ZONE_DEF } from '@/data/maps/thieuLamZoneManifest'
import { VO_DANG_ZONE_DEF } from '@/data/maps/voDangZoneManifest'
import WorldPlayerDefeatDock from '@/components/world/WorldPlayerDefeatDock.vue'
import { useWorldTransitionDirector } from '@/composables/useWorldTransitionDirector'
import {
  BURN_CANVAS_H,
  BURN_CANVAS_W,
  BURN_CLOSE_MS,
  renderBurnAwayFrame,
} from '@/ui/transitions/burnAwayCurtain'
import {
  BUTTERFLY_DREAM_CLOSE_MS,
  BUTTERFLY_DREAM_COVERED_COMMIT_DELAY_MS,
  BUTTERFLY_DREAM_HERO_DISSOLVE_DELAY_MS,
  BUTTERFLY_DREAM_MIN_HOLD_MS,
  BUTTERFLY_DREAM_OPEN_MS,
  BUTTERFLY_DREAM_POST_LOAD_GLIDE_MS,
  BUTTERFLY_DREAM_REFORM_PROGRESS,
} from '@/ui/transitions/butterflyDreamTransition'
import {
  createPetals,
  petalCountFor,
  stormPetalFrames,
  veilSpan,
} from '@/ui/transitions/peachBlossomStorm'
import WorldZoneTransitionCurtain from './WorldZoneTransitionCurtain.vue'

function mountReactiveComp(component: Component, propsObj: Record<string, unknown>) {
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  const host = document.createElement('div')
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, state) }).use(i18n)
  app.mount(host)
  return { host, state, unmount: () => app.unmount() }
}

function createMockAnimatedHost(screenY: number | null = 0.48): MountedPhaserHost {
  return {
    dispatchCommand: vi.fn(),
    setAudioMuted: vi.fn(),
    isAudioMuted: () => false,
    setCollisionDebugVisible: vi.fn(),
    isCollisionDebugVisible: () => false,
    setWorldInputEnabled: vi.fn(),
    setGuidingWindTarget: vi.fn(),
    playHeroDisintegrate: vi.fn(),
    playPeacefulHeroDisintegrate: vi.fn(),
    playHeroDepartureSeal: vi.fn(),
    playHeroArrivalReform: vi.fn(),
    setHeroTransitionHidden: vi.fn(),
    setTransitionFrozen: vi.fn(),
    setTransitionSweep: vi.fn(),
    setTransitionAudioOpenness: vi.fn(),
    prefetchZoneAssets: vi.fn(),
    notifyWorldZoneMutated: vi.fn(),
    getHeroChestNormalized: vi.fn(() => ({ nx: 0.5, ny: 0.54 })),
    getHeroScreenYNormalized: vi.fn(() => screenY),
    destroy: vi.fn(),
  }
}

function createTestCoordinator(): SessionCoordinator {
  const wallMs = 1_760_000_000_000
  const coord = new SessionCoordinator({
    timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    random: () => 0.5,
  })
  coord.startNewCharacter({
    characterName: 'Hiep Khach',
    gender: 'male',
    hairId: 'default',
    outfitId: 'default',
    originId: 'vo_gia',
    wuXing: 5,
    fuYuan: 5,
  })
  return coord
}

afterEach(() => {
  vi.useRealTimers()
  delete document.documentElement.dataset.reducedMotion
})

describe('burnAwayCurtain & peachBlossomStorm pure transition renderers', () => {
  it('enforces 100% opaque cover at burn closing=1 and covered, diagonal veins, and 100% clear at opening=1', () => {
    const buf = new Uint8ClampedArray(BURN_CANVAS_W * BURN_CANVAS_H * 4)

    renderBurnAwayFrame(buf, 'idle', 0, 0)
    expect(buf.every((v, idx) => idx % 4 !== 3 || v === 0)).toBe(true)

    renderBurnAwayFrame(buf, 'closing', 1, 1.15)
    let opaqueClosing = 0
    for (let i = 3; i < buf.length; i += 4) if (buf[i] === 255) opaqueClosing += 1
    expect(opaqueClosing).toBe(BURN_CANVAS_W * BURN_CANVAS_H)

    renderBurnAwayFrame(buf, 'covered', 0.8, 1.5)
    let opaqueCovered = 0
    let glowingVeins = 0
    for (let i = 0; i < buf.length; i += 4) {
      if (buf[i + 3] === 255) opaqueCovered += 1
      if (buf[i]! > 90 && buf[i]! > buf[i + 2]! * 2) glowingVeins += 1
    }
    expect(opaqueCovered).toBe(BURN_CANVAS_W * BURN_CANVAS_H)
    expect(glowingVeins).toBeGreaterThan(20)

    renderBurnAwayFrame(buf, 'opening', 0.3, 2.0)
    let transparentMid = 0
    let opaqueMid = 0
    for (let i = 3; i < buf.length; i += 4) {
      if (buf[i] === 0) transparentMid += 1
      else if (buf[i] === 255) opaqueMid += 1
    }
    expect(transparentMid).toBeGreaterThan(1000)
    expect(opaqueMid).toBeGreaterThan(1000)

    renderBurnAwayFrame(buf, 'opening', 1, 2.8)
    let clearEnd = 0
    for (let i = 3; i < buf.length; i += 4) if (buf[i] === 0) clearEnd += 1
    expect(clearEnd).toBe(BURN_CANVAS_W * BURN_CANVAS_H)
  })

  it('sweeps peach-blossom storm veil to 100% coverage on close and fully clears on open', () => {
    const w = 1280
    const h = 720
    const petals = createPetals(42, petalCountFor(w, h))
    expect(petals.length).toBeGreaterThanOrEqual(80)

    for (let y = 0; y <= h; y += 60) {
      expect(veilSpan('closing', w, y, 1)).toEqual([0, w])
      expect(veilSpan('closed', w, y, 0.5)).toEqual([0, w])
      expect(veilSpan('opening', w, y, 1)).toBeNull()
      expect(veilSpan('opened', w, y, 0)).toBeNull()
    }
    expect(stormPetalFrames(petals, 'closing', 0.5, 500, w, h).length).toBeGreaterThan(20)
    expect(stormPetalFrames(petals, 'closed', 0.5, 500, w, h).length).toBeGreaterThan(5)
    expect(stormPetalFrames(petals, 'opened', 1, 1000, w, h)).toEqual([])
  })
})

describe('WorldZoneTransitionCurtain, WorldPlayerDefeatDock & single btn-respawn guardrail', () => {
  it('completely unmounts world-zone-transition-curtain when active=false and renders butterfly-dream, burn, and cloud-blossom when active', async () => {
    const comp = mountReactiveComp(WorldZoneTransitionCurtain, {
      active: false,
      mode: 'butterfly-dream',
      phase: 'idle',
      phaseStartedAtMs: 0,
      phaseDurationMs: BUTTERFLY_DREAM_CLOSE_MS,
      transitionKey: 1,
      zoneName: 'Thach Khe Thon',
      subtitle: 'Dang chuyen canh...',
    })
    expect(comp.host.querySelectorAll('[data-testid="world-zone-transition-curtain"]').length).toBe(0)

    comp.state.active = true
    comp.state.phase = 'covered'
    await nextTick()
    const butterflyEl = comp.host.querySelector('[data-testid="world-zone-transition-curtain"]')
    expect(butterflyEl).not.toBeNull()
    expect(butterflyEl?.getAttribute('data-mode')).toBe('butterfly-dream')
    expect(comp.host.querySelector('.curtain-butterfly-canvas')).not.toBeNull()

    comp.state.mode = 'burn'
    comp.state.phaseDurationMs = BURN_CLOSE_MS
    await nextTick()
    expect(comp.host.querySelector('.curtain-burn-canvas')).not.toBeNull()
    expect(comp.host.textContent).toContain('Thach Khe Thon')

    comp.state.mode = 'cloud-blossom'
    comp.state.zoneName = 'Van Te Dao'
    comp.state.subtitle = 'Ve Van Te Dao'
    await nextTick()
    expect(comp.host.querySelector('.curtain-storm-canvas')).not.toBeNull()
    expect(comp.host.querySelector('.curtain-crane')).not.toBeNull()
    expect(comp.host.textContent).toContain('Van Te Dao')

    comp.state.active = false
    await nextTick()
    expect(comp.host.querySelectorAll('[data-testid="world-zone-transition-curtain"]').length).toBe(0)
    comp.unmount()
  })

  it('keeps data-testid="btn-respawn" exclusively on WorldPlayerDefeatDock (zero duplicate in CombatVitalsHud)', async () => {
    const vitals = mountReactiveComp(CombatVitalsHud, {
      playerDisplayName: 'Hiep Khach',
      hp: 0,
      maxHp: 100,
      mp: 0,
      maxMp: 50,
      ward: 0,
      earthArmor: 0,
      alive: false,
      isInCombat: false,
      isResting: false,
      isCultivatingChuThien: false,
      autoCombatEnabled: false,
      combatExp: 10,
      insightPool: 20,
      chuThienRemainderSeconds: 0,
    })
    expect(vitals.host.querySelector('[data-testid="btn-respawn"]')).toBeNull()
    vitals.unmount()

    const onToggleRest = vi.fn()
    const tray = mountReactiveComp(HudUtilityTray, {
      isResting: false,
      isCultivatingChuThien: false,
      autoCombatEnabled: false,
      onToggleRest,
    })
    expect(tray.host.querySelector('[data-testid="btn-toggle-chu-thien"]')).toBeNull()
    const restBtn = tray.host.querySelector('[data-testid="btn-toggle-rest"]') as HTMLButtonElement | null
    expect(restBtn).not.toBeNull()
    restBtn!.click()
    expect(onToggleRest).toHaveBeenCalledTimes(1)
    tray.unmount()

    const starterHit = resolveNearestWorldInteractable({
      playerPos: { x: 2055, y: 1055 },
      zone: STARTER_ZONE_DEF,
    })
    expect(starterHit?.kind).toBe('incenseShrine')
    expect(starterHit?.id).toBe('shrine_starter_mieu_nho')
    expect(
      resolveWorldInteractLabel({
        kind: 'incenseShrine',
        id: 'shrine_starter_mieu_nho',
        zone: STARTER_ZONE_DEF,
        translate: (k) => k,
        hasKey: () => true,
      }),
    ).toBe('world.shrines.starterMieuNho')
    expect(
      resolveNearestWorldInteractable({ playerPos: { x: 2600, y: 1200 }, zone: THIEU_LAM_ZONE_DEF })?.id,
    ).toBe('shrine_thieu_lam_dai_hung')
    expect(
      resolveNearestWorldInteractable({ playerPos: { x: 2600, y: 1500 }, zone: VO_DANG_ZONE_DEF })?.id,
    ).toBe('shrine_vo_dang_tu_tieu')

    const onRespawn = vi.fn()
    const dock = mountReactiveComp(WorldPlayerDefeatDock, {
      visible: true,
      topDocked: false,
      currentZoneId: 'zone_starter_courtyard',
      convoyLocked: false,
      onRespawn,
    })
    const respawnBtns = dock.host.querySelectorAll('[data-testid="btn-respawn"]')
    expect(respawnBtns.length).toBe(1)
    expect(dock.host.querySelector('[data-testid="btn-respawn-home"]')).toBeNull()

    ;(respawnBtns[0] as HTMLButtonElement).click()
    expect(onRespawn).toHaveBeenCalledTimes(1)

    dock.state.topDocked = true
    dock.state.currentZoneId = DU_TIEN_DAO_ZONE_ID
    await nextTick()
    expect(dock.host.querySelector('.world-player-defeat-backdrop--top')).not.toBeNull()
    dock.unmount()
  })
})

describe('useWorldTransitionDirector unified butterfly-dream choreography & fast paths', () => {
  it('executes synchronously with zero timers when headless (host=null) or prefers-reduced-motion', () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const coord = createTestCoordinator()
    vi.spyOn(coord, 'canTeleportViaBoat').mockReturnValue({ ok: true, destinationZoneId: 'town_gia_hung' })
    const commits: string[] = []

    const headlessDirector = useWorldTransitionDirector({
      hudStore,
      getCoordinator: () => coord,
      getPhaserHost: () => null,
      dispatchWorldCommand: vi.fn(),
    })
    headlessDirector.requestBoatTravel('town_gia_hung', () => commits.push('boat'))
    expect(commits).toEqual(['boat'])
    expect(headlessDirector.curtainActive.value).toBe(false)
    headlessDirector.dispose()

    document.documentElement.dataset.reducedMotion = 'true'
    const host = createMockAnimatedHost()
    vi.spyOn(coord, 'canTraversePortal').mockReturnValue({ ok: true, destinationZoneId: 'town_gia_hung' })
    const reducedDirector = useWorldTransitionDirector({
      hudStore,
      getCoordinator: () => coord,
      getPhaserHost: () => host,
      dispatchWorldCommand: vi.fn(),
    })
    reducedDirector.requestPortalTravel('portal_1', () => commits.push('portal'))
    expect(commits).toEqual(['boat', 'portal'])
    expect(reducedDirector.curtainActive.value).toBe(false)
    reducedDirector.dispose()
  })

  it('freezes world immediately on defeat respawn, closes butterfly-dream without limb-flailing pre-curtain, holds until ready, and reforms hero', () => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    hudStore.playerAlive = false
    const coord = createTestCoordinator()
    const respawnSpy = vi.spyOn(coord, 'respawnPlayer').mockReturnValue({ ok: true, destinationZoneId: coord.getSnapshot().zoneId })
    const host = createMockAnimatedHost(0.74)

    const director = useWorldTransitionDirector({
      hudStore,
      getCoordinator: () => coord,
      getPhaserHost: () => host,
      dispatchWorldCommand: vi.fn(),
    })

    expect(director.isDefeatDockVisible.value).toBe(true)
    expect(director.isDefeatDockTopDocked.value).toBe(true)

    director.triggerDefeatRespawn()
    expect(director.isDefeatDockVisible.value).toBe(false)
    expect(director.isRespawningTransition.value).toBe(true)
    expect(BUTTERFLY_DREAM_HERO_DISSOLVE_DELAY_MS).toBe(0)
    expect(host.playPeacefulHeroDisintegrate).toHaveBeenCalledTimes(1)
    expect(host.prefetchZoneAssets).not.toHaveBeenCalled()
    expect(host.setTransitionFrozen).toHaveBeenCalledWith(true)
    expect(host.setTransitionSweep).toHaveBeenCalledWith({ centerNx: 0.5, centerNy: 0.54, irisNorm01: 1, blackFade01: 0, timeSec: 0 })
    expect(director.curtainActive.value).toBe(true)
    expect(director.curtainMode.value).toBe('butterfly-dream')
    expect(director.curtainPhase.value).toBe('closing')
    expect(respawnSpy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(BUTTERFLY_DREAM_CLOSE_MS - BUTTERFLY_DREAM_HERO_DISSOLVE_DELAY_MS)
    expect(director.curtainPhase.value).toBe('covered')
    expect(respawnSpy).not.toHaveBeenCalled()
    vi.advanceTimersByTime(BUTTERFLY_DREAM_COVERED_COMMIT_DELAY_MS)
    expect(respawnSpy).toHaveBeenCalledTimes(1)
    expect(host.notifyWorldZoneMutated).toHaveBeenCalledTimes(1)
    expect(host.setTransitionAudioOpenness).toHaveBeenCalledWith(0)
    expect(host.playHeroArrivalReform).not.toHaveBeenCalled()

    vi.advanceTimersByTime(BUTTERFLY_DREAM_MIN_HOLD_MS - BUTTERFLY_DREAM_COVERED_COMMIT_DELAY_MS + BUTTERFLY_DREAM_POST_LOAD_GLIDE_MS)
    expect(director.curtainPhase.value).toBe('opening')
    expect(host.playHeroArrivalReform).not.toHaveBeenCalled()

    const step6Ms = Math.round(BUTTERFLY_DREAM_OPEN_MS * BUTTERFLY_DREAM_REFORM_PROGRESS)
    vi.advanceTimersByTime(step6Ms)
    expect(host.playHeroArrivalReform).toHaveBeenCalledWith('home')
    expect(host.playHeroArrivalReform).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(BUTTERFLY_DREAM_OPEN_MS)
    expect(director.curtainActive.value).toBe(false)
    expect(director.curtainPhase.value).toBe('idle')
    expect(director.isRespawningTransition.value).toBe(false)
    expect(host.setTransitionAudioOpenness).toHaveBeenLastCalledWith(1)
    director.dispose()
  })

  it('unifies boat, relay, direct travel, and portal onto butterfly-dream and keeps butterfly wandering across long map loads (> 8s)', () => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const coord = createTestCoordinator()
    const host = createMockAnimatedHost(0.45)
    const dispatchSpy = vi.fn()

    const director = useWorldTransitionDirector({
      hudStore,
      getCoordinator: () => coord,
      getPhaserHost: () => host,
      dispatchWorldCommand: dispatchSpy,
    })

    hudStore.setPhaserReady(true)
    vi.advanceTimersByTime(200)
    expect(host.playHeroArrivalReform).toHaveBeenCalledWith('home')
    expect(host.playHeroArrivalReform).toHaveBeenCalledTimes(1)

    // Dry-run failure aborts cleanly without closing modal or freezing world
    hudStore.setRelayModalOpen(true, 'boat')
    const boatCheckSpy = vi.spyOn(coord, 'canTeleportViaBoat').mockReturnValue({ ok: false, reason: 'locked_in_combat' })
    const boatCommit = vi.fn()
    director.requestBoatTravel('town_gia_hung', boatCommit)
    expect(hudStore.travelToastKey).toBe('relay.errors.locked_in_combat')
    expect(hudStore.relayModalOpen).toBe(true)
    expect(director.curtainActive.value).toBe(false)

    // Approved cross-zone boat travel holds butterfly wandering even when heavy map takes 9500ms (> old 6000ms timeout)
    boatCheckSpy.mockReturnValue({ ok: true, destinationZoneId: 'town_gia_hung' })
    director.requestBoatTravel('town_gia_hung', () => {
      boatCommit()
      coord.teleportViaBoat('town_gia_hung')
      hudStore.applySnapshot(coord.getSnapshot())
      hudStore.setZoneTransition(true, 'town_gia_hung')
    })
    expect(hudStore.relayModalOpen).toBe(false)
    expect(dispatchSpy).toHaveBeenCalledWith({ kind: 'stop_move' })
    expect(host.playHeroDepartureSeal).not.toHaveBeenCalled()
    expect(director.curtainActive.value).toBe(true)
    expect(director.curtainMode.value).toBe('butterfly-dream')
    expect(director.curtainPhase.value).toBe('closing')
    expect(boatCommit).not.toHaveBeenCalled()

    vi.advanceTimersByTime(BUTTERFLY_DREAM_CLOSE_MS)
    expect(director.curtainPhase.value).toBe('covered')
    vi.advanceTimersByTime(BUTTERFLY_DREAM_COVERED_COMMIT_DELAY_MS)
    expect(boatCommit).toHaveBeenCalledTimes(1)

    // Even after 9.5 seconds of map loading, butterfly continues wandering in 'covered' without premature cut!
    vi.advanceTimersByTime(9500)
    expect(director.curtainPhase.value).toBe('covered')

    // Map finishes loading -> crystallizes into 'opening' -> reforms hero -> closes cleanly
    hudStore.setZoneTransition(false, null)
    expect(director.curtainPhase.value).toBe('covered')
    vi.advanceTimersByTime(BUTTERFLY_DREAM_POST_LOAD_GLIDE_MS)
    expect(director.curtainPhase.value).toBe('opening')
    vi.advanceTimersByTime(BUTTERFLY_DREAM_OPEN_MS)
    expect(director.curtainActive.value).toBe(false)
    expect(host.playHeroArrivalReform).toHaveBeenLastCalledWith('relay')

    // Portal travel also uses unified butterfly-dream immediately
    vi.spyOn(coord, 'canTraversePortal').mockReturnValue({ ok: true, destinationZoneId: 'zone_starter_courtyard' })
    const portalCommit = vi.fn()
    director.requestPortalTravel('portal_demo', portalCommit)
    expect(director.curtainMode.value).toBe('butterfly-dream')
    expect(director.curtainPhase.value).toBe('closing')
    vi.advanceTimersByTime(BUTTERFLY_DREAM_CLOSE_MS + BUTTERFLY_DREAM_COVERED_COMMIT_DELAY_MS)
    expect(portalCommit).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(BUTTERFLY_DREAM_MIN_HOLD_MS + BUTTERFLY_DREAM_POST_LOAD_GLIDE_MS + BUTTERFLY_DREAM_OPEN_MS)
    expect(director.curtainActive.value).toBe(false)
    director.dispose()
  })

  it('flushes pending commit idempotently on save/unload and settles active opening curtain when new travel starts', () => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    hudStore.playerAlive = false
    const coord = createTestCoordinator()
    const respawnSpy = vi.spyOn(coord, 'respawnPlayer').mockReturnValue({ ok: true, destinationZoneId: coord.getSnapshot().zoneId })
    const host = createMockAnimatedHost(0.5)

    const director = useWorldTransitionDirector({
      hudStore,
      getCoordinator: () => coord,
      getPhaserHost: () => host,
      dispatchWorldCommand: vi.fn(),
    })

    director.triggerDefeatRespawn()
    expect(respawnSpy).not.toHaveBeenCalled()
    director.flushPendingCommitOnSaveOrUnload()
    director.flushPendingCommitOnSaveOrUnload()
    expect(respawnSpy).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(BUTTERFLY_DREAM_CLOSE_MS)
    expect(director.curtainPhase.value).toBe('covered')
    expect(respawnSpy).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(BUTTERFLY_DREAM_MIN_HOLD_MS + BUTTERFLY_DREAM_POST_LOAD_GLIDE_MS)
    expect(director.curtainPhase.value).toBe('opening')

    // Explicit relay travel during opening settles the opening curtain and starts the new closing cycle cleanly
    vi.spyOn(coord, 'canFastTravelRelay').mockReturnValue({ ok: true, destinationZoneId: coord.getSnapshot().zoneId })
    const relayCommit = vi.fn()
    director.requestRelayTravel('relay_1', relayCommit)
    expect(director.curtainActive.value).toBe(true)
    expect(director.curtainPhase.value).toBe('closing')

    // Concurrent explicit travel while closing remains locked
    const blockedPortal = vi.fn()
    vi.spyOn(coord, 'canTraversePortal').mockReturnValue({ ok: true, destinationZoneId: 'town_gia_hung' })
    director.requestPortalTravel('portal_blocked', blockedPortal)
    expect(blockedPortal).not.toHaveBeenCalled()

    vi.advanceTimersByTime(BUTTERFLY_DREAM_CLOSE_MS + BUTTERFLY_DREAM_MIN_HOLD_MS + BUTTERFLY_DREAM_POST_LOAD_GLIDE_MS + BUTTERFLY_DREAM_OPEN_MS)
    expect(relayCommit).toHaveBeenCalledTimes(1)
    expect(director.curtainActive.value).toBe(false)
    director.dispose()
  })
})
