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
import {
  DEPARTURE_SEAL_PRE_CURTAIN_MS,
  DISINTEGRATE_PRE_CURTAIN_MS,
  useWorldTransitionDirector,
} from '@/composables/useWorldTransitionDirector'
import {
  BURN_CANVAS_H,
  BURN_CANVAS_W,
  BURN_CLOSE_MS,
  BURN_MIN_HOLD_MS,
  BURN_OPEN_MS,
  renderBurnAwayFrame,
} from '@/ui/transitions/burnAwayCurtain'
import {
  CLOUD_BLOSSOM_CLOSE_MS,
  CLOUD_BLOSSOM_MIN_HOLD_MS,
  CLOUD_BLOSSOM_OPEN_MS,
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
    playHeroDepartureSeal: vi.fn(),
    playHeroArrivalReform: vi.fn(),
    setHeroTransitionHidden: vi.fn(),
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
  it('completely unmounts world-zone-transition-curtain when active=false and renders burn vs cloud-blossom when active', async () => {
    const comp = mountReactiveComp(WorldZoneTransitionCurtain, {
      active: false,
      mode: 'burn',
      phase: 'idle',
      phaseStartedAtMs: 0,
      phaseDurationMs: BURN_CLOSE_MS,
      transitionKey: 1,
      zoneName: 'Thạch Khê Thôn',
      subtitle: 'Đang tụ khí hồi phục điều tức...',
    })
    expect(comp.host.querySelectorAll('[data-testid="world-zone-transition-curtain"]').length).toBe(0)

    comp.state.active = true
    comp.state.phase = 'covered'
    await nextTick()
    const burnEl = comp.host.querySelector('[data-testid="world-zone-transition-curtain"]')
    expect(burnEl).not.toBeNull()
    expect(burnEl?.getAttribute('data-mode')).toBe('burn')
    expect(comp.host.querySelector('.curtain-burn-canvas')).not.toBeNull()
    expect(comp.host.textContent).toContain('Thạch Khê Thôn')

    comp.state.mode = 'cloud-blossom'
    comp.state.zoneName = 'Vân Tê Đảo'
    comp.state.subtitle = 'Về Vân Tê Đảo'
    await nextTick()
    expect(comp.host.querySelector('.curtain-storm-canvas')).not.toBeNull()
    expect(comp.host.querySelector('.curtain-crane')).not.toBeNull()
    expect(comp.host.textContent).toContain('Vân Tê Đảo')

    comp.state.active = false
    await nextTick()
    expect(comp.host.querySelectorAll('[data-testid="world-zone-transition-curtain"]').length).toBe(0)
    comp.unmount()
  })

  it('keeps data-testid="btn-respawn" exclusively on WorldPlayerDefeatDock (zero duplicate in CombatVitalsHud)', async () => {
    const vitals = mountReactiveComp(CombatVitalsHud, {
      playerDisplayName: 'Hiệp Khách',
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

    // [E] Incense Shrine interactable resolution at all 3 canonical sanctuaries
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
    expect(respawnBtns[0]?.textContent).toContain('Về Vân Tê Đảo')
    expect(dock.host.querySelector('[data-testid="btn-respawn-home"]')).toBeNull()

    ;(respawnBtns[0] as HTMLButtonElement).click()
    expect(onRespawn).toHaveBeenCalledTimes(1)

    dock.state.topDocked = true
    dock.state.currentZoneId = DU_TIEN_DAO_ZONE_ID
    await nextTick()
    expect(dock.host.querySelector('.world-player-defeat-backdrop--top')).not.toBeNull()
    expect(dock.host.querySelector('[data-testid="btn-respawn-home"]')).toBeNull()

    dock.state.currentZoneId = 'zone_starter_courtyard'
    dock.state.convoyLocked = true
    await nextTick()
    expect(dock.host.querySelectorAll('[data-testid="btn-respawn"]').length).toBe(1)
    dock.unmount()
  })
})

describe('useWorldTransitionDirector deferred onCoveredSwap choreography & fast paths', () => {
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

  it('runs defeat disintegrate -> burn closing -> deferred respawnPlayer -> covered hold -> arrival reform -> unmount', () => {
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
    expect(host.playHeroDisintegrate).toHaveBeenCalledTimes(1)
    expect(director.curtainActive.value).toBe(false)
    expect(respawnSpy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(DISINTEGRATE_PRE_CURTAIN_MS)
    expect(director.curtainActive.value).toBe(true)
    expect(director.curtainMode.value).toBe('burn')
    expect(director.curtainPhase.value).toBe('closing')
    expect(respawnSpy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(BURN_CLOSE_MS)
    expect(director.curtainPhase.value).toBe('covered')
    expect(respawnSpy).toHaveBeenCalledTimes(1)
    expect(host.setHeroTransitionHidden).toHaveBeenCalledWith(true)
    expect(host.playHeroArrivalReform).not.toHaveBeenCalled()

    vi.advanceTimersByTime(BURN_MIN_HOLD_MS)
    expect(director.curtainPhase.value).toBe('opening')
    expect(host.setHeroTransitionHidden).toHaveBeenCalledWith(false)
    expect(host.playHeroArrivalReform).toHaveBeenCalledWith('home')

    vi.advanceTimersByTime(BURN_OPEN_MS)
    expect(director.curtainActive.value).toBe(false)
    expect(director.curtainPhase.value).toBe('idle')
    expect(director.isRespawningTransition.value).toBe(false)
    director.dispose()
  })

  it('validates boat/relay dry-run, defers commit until covered + zoneReady, skips seal on pathway portals, and fires boot reform once', () => {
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

    // Boot arrival reform triggers once when phaserReady becomes true.
    hudStore.setPhaserReady(true)
    vi.advanceTimersByTime(200)
    expect(host.playHeroArrivalReform).toHaveBeenCalledWith('home')
    expect(host.playHeroArrivalReform).toHaveBeenCalledTimes(1)

    // Dry-run failure aborts cleanly without closing modal or starting seal/curtain.
    hudStore.setRelayModalOpen(true, 'boat')
    const boatCheckSpy = vi.spyOn(coord, 'canTeleportViaBoat').mockReturnValue({ ok: false, reason: 'locked_in_combat' })
    const boatCommit = vi.fn()
    director.requestBoatTravel('town_gia_hung', boatCommit)
    expect(hudStore.travelToastKey).toBe('relay.errors.locked_in_combat')
    expect(hudStore.relayModalOpen).toBe(true)
    expect(host.playHeroDepartureSeal).not.toHaveBeenCalled()
    expect(boatCommit).not.toHaveBeenCalled()

    // Approved cross-zone boat travel (0 Silver): seal -> cloud-blossom closing -> covered swap -> wait zoneReady -> opening reform -> unmount.
    const fundedEnv = coord.saveNow()
    ;(fundedEnv.slices as unknown as { equipment?: { silver: number } }).equipment!.silver = 50
    coord.restoreAndSettle(fundedEnv, 1_760_000_000_000)
    boatCheckSpy.mockReturnValue({ ok: true, destinationZoneId: 'town_gia_hung' })
    director.requestBoatTravel('town_gia_hung', () => {
      boatCommit()
      coord.teleportViaBoat('town_gia_hung')
      hudStore.applySnapshot(coord.getSnapshot())
    })
    expect(hudStore.relayModalOpen).toBe(false)
    expect(dispatchSpy).toHaveBeenCalledWith({ kind: 'stop_move' })
    expect(host.playHeroDepartureSeal).toHaveBeenCalledTimes(1)
    expect(boatCommit).not.toHaveBeenCalled()

    vi.advanceTimersByTime(DEPARTURE_SEAL_PRE_CURTAIN_MS)
    expect(director.curtainActive.value).toBe(true)
    expect(director.curtainMode.value).toBe('cloud-blossom')
    expect(director.curtainPhase.value).toBe('closing')
    expect(boatCommit).not.toHaveBeenCalled()

    vi.advanceTimersByTime(CLOUD_BLOSSOM_CLOSE_MS)
    expect(director.curtainPhase.value).toBe('covered')
    expect(boatCommit).toHaveBeenCalledTimes(1)

    // Simulate Ws3dWorldHost cross-zone load handshake outlasting minHold.
    hudStore.setZoneTransition(true, 'town_gia_hung')
    vi.advanceTimersByTime(CLOUD_BLOSSOM_MIN_HOLD_MS)
    expect(director.curtainPhase.value).toBe('covered')

    hudStore.setZoneTransition(false, null)
    expect(director.curtainPhase.value).toBe('opening')
    expect(host.playHeroArrivalReform).toHaveBeenCalledWith('relay')

    vi.advanceTimersByTime(CLOUD_BLOSSOM_OPEN_MS)
    expect(director.curtainActive.value).toBe(false)

    // Natural pathway portal skips departure seal (0 magic array per SSOT) and opens cloud-blossom immediately.
    vi.spyOn(coord, 'canTraversePortal').mockReturnValue({ ok: true, destinationZoneId: 'zone_starter_courtyard' })
    const portalCommit = vi.fn()
    director.requestPortalTravel('portal_demo', portalCommit)
    expect(host.playHeroDepartureSeal).toHaveBeenCalledTimes(1)
    expect(director.curtainActive.value).toBe(true)
    expect(director.curtainMode.value).toBe('cloud-blossom')
    expect(portalCommit).not.toHaveBeenCalled()

    vi.advanceTimersByTime(CLOUD_BLOSSOM_CLOSE_MS)
    expect(portalCommit).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(CLOUD_BLOSSOM_MIN_HOLD_MS + CLOUD_BLOSSOM_OPEN_MS)
    expect(director.curtainActive.value).toBe(false)

    // Same-zone relay travel uses departure seal + cloud-blossom and opens after minHold without cross-zone stall.
    vi.spyOn(coord, 'canFastTravelRelay').mockReturnValue({ ok: true, destinationZoneId: coord.getSnapshot().zoneId })
    const sameZoneRelayCommit = vi.fn()
    director.requestRelayTravel('relay_same_zone_demo', sameZoneRelayCommit)
    expect(host.playHeroDepartureSeal).toHaveBeenCalledTimes(2)
    expect(sameZoneRelayCommit).not.toHaveBeenCalled()
    vi.advanceTimersByTime(DEPARTURE_SEAL_PRE_CURTAIN_MS + CLOUD_BLOSSOM_CLOSE_MS)
    expect(sameZoneRelayCommit).toHaveBeenCalledTimes(1)
    expect(director.curtainPhase.value).toBe('covered')
    vi.advanceTimersByTime(CLOUD_BLOSSOM_MIN_HOLD_MS)
    expect(director.curtainPhase.value).toBe('opening')
    expect(host.playHeroArrivalReform).toHaveBeenLastCalledWith('relay')
    vi.advanceTimersByTime(CLOUD_BLOSSOM_OPEN_MS)
    expect(director.curtainActive.value).toBe(false)

    // Defeat Return-Home triggers cross-zone burn curtain + respawnPlayer('tieu_vien_gia_vien') + arrival 'home'.
    hudStore.playerAlive = false
    const homeRespawnSpy = vi.spyOn(coord, 'respawnPlayer').mockImplementation((zoneId) => {
      if (zoneId === DU_TIEN_DAO_ZONE_ID) coord.teleportViaBoat(DU_TIEN_DAO_ZONE_ID)
      return { ok: true, destinationZoneId: DU_TIEN_DAO_ZONE_ID }
    })
    director.triggerDefeatRespawn(DU_TIEN_DAO_ZONE_ID)
    vi.advanceTimersByTime(DISINTEGRATE_PRE_CURTAIN_MS + BURN_CLOSE_MS)
    expect(homeRespawnSpy).toHaveBeenCalledWith(DU_TIEN_DAO_ZONE_ID)
    expect(director.curtainMode.value).toBe('burn')
    expect(director.curtainPhase.value).toBe('covered')
    hudStore.setZoneTransition(true, DU_TIEN_DAO_ZONE_ID)
    vi.advanceTimersByTime(BURN_MIN_HOLD_MS)
    expect(director.curtainPhase.value).toBe('covered')
    hudStore.setZoneTransition(false, null)
    expect(director.curtainPhase.value).toBe('opening')
    expect(host.playHeroArrivalReform).toHaveBeenLastCalledWith('home')
    vi.advanceTimersByTime(BURN_OPEN_MS)
    expect(director.curtainActive.value).toBe(false)
    director.dispose()
  })

  it('re-enables world input at opening, flushes pending respawn idempotently on save/unload, and accepts explicit travel during opening', () => {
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

    // 1. Trigger defeat respawn, then save/unload mid-peel -> commits once immediately and never double-fires at covered.
    director.triggerDefeatRespawn()
    expect(respawnSpy).not.toHaveBeenCalled()
    director.flushPendingCommitOnSaveOrUnload()
    director.flushPendingCommitOnSaveOrUnload()
    expect(respawnSpy).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(DISINTEGRATE_PRE_CURTAIN_MS + BURN_CLOSE_MS)
    expect(director.curtainPhase.value).toBe('covered')
    expect(respawnSpy).toHaveBeenCalledTimes(1)

    // 2. Entering opening immediately re-enables world input before openMs elapses.
    const inputSpy = host.setWorldInputEnabled as ReturnType<typeof vi.fn>
    inputSpy.mockClear()
    vi.advanceTimersByTime(BURN_MIN_HOLD_MS)
    expect(director.curtainPhase.value).toBe('opening')
    expect(inputSpy).toHaveBeenCalledWith(true)

    // 3. Explicit boat travel during opening settles the opening curtain and starts the new travel cleanly.
    vi.spyOn(coord, 'canTeleportViaBoat').mockReturnValue({ ok: true, destinationZoneId: 'town_gia_hung' })
    const boatCommit = vi.fn()
    director.requestBoatTravel('town_gia_hung', boatCommit)
    expect(host.playHeroDepartureSeal).toHaveBeenCalledTimes(1)
    expect(director.curtainActive.value).toBe(false)
    expect(boatCommit).not.toHaveBeenCalled()

    // While in pre-curtain / closing / covered, another explicit travel request remains blocked.
    const blockedRelay = vi.fn()
    vi.spyOn(coord, 'canFastTravelRelay').mockReturnValue({ ok: true, destinationZoneId: 'town_gia_hung' })
    director.requestRelayTravel('relay_blocked_during_seal', blockedRelay)
    expect(blockedRelay).not.toHaveBeenCalled()

    vi.advanceTimersByTime(DEPARTURE_SEAL_PRE_CURTAIN_MS + CLOUD_BLOSSOM_CLOSE_MS)
    expect(boatCommit).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(CLOUD_BLOSSOM_MIN_HOLD_MS + CLOUD_BLOSSOM_OPEN_MS)
    expect(director.curtainActive.value).toBe(false)
    director.dispose()
  })
})
