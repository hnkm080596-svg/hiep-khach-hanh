// @vitest-environment jsdom
import { registerStandingTree } from '@/core/orchestration/SessionMinigameValidation'
import * as THREE from 'three'
import { createPinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import {
  canRespawnFelledTree,
  computeGrainVisibilityAlpha,
  createWorldWoodcutSession,
  resolveWoodcutYieldByGrade,
  rollWoodcutYieldQty,
  WORLD_WOODCUT_HOAT_LUC_COST,
  WORLD_WOODCUT_TIME_LIMIT_MS,
} from '@/core/homestead/WorldWoodcutEngine'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import {
  resolveActiveWoodcutCameraOrbit,
  stepWoodcutCameraBlend,
  Ws3dChoppableTreeController,
} from '@/game/ws3d/Ws3dChoppableTreeController'
import { DEFAULT_WS3D_COORD_MAPPER } from '@/game/ws3d/ws3dProtoSchema'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import OverworldWoodcutHud from './OverworldWoodcutHud.vue'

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

describe('World 3D Woodcutting v3.8 (Chem Trung 3 Van Mo An Hien in 960x620 3D Cutout Window)', () => {
  it('generates 3 un-numbered breathing wood-grain lines, scores matching slashes (8..10 go_tho), and enforces 0-loss cancel', () => {
    expect(WORLD_WOODCUT_HOAT_LUC_COST).toBe(10)
    expect(WORLD_WOODCUT_TIME_LIMIT_MS).toBe(18_000)
    expect(rollWoodcutYieldQty(() => 0.05)).toBe(8)
    expect(resolveWoodcutYieldByGrade('good')).toBe(9)
    expect(resolveWoodcutYieldByGrade('perfect')).toBe(10)

    const s = createWorldWoodcutSession('tree_starter_10_20', { random: () => 0.42 })
    let receipt: object | undefined
    expect(s.start().grains).toHaveLength(3)
    for (let t = 0; t < 2500; t += 220) {
      s.step(220)
      for (const g of s.getSnapshot().grains) {
        if (!g.cleaved && computeGrainVisibilityAlpha(g, s.getSnapshot().elapsedMs) >= 0.3) {
          const dx = Math.cos(g.angleRad) * g.lengthPx * 0.48
          const dy = Math.sin(g.angleRad) * g.lengthPx * 0.48
          const strike = s.slash({ startX: g.centerX - dx, startY: g.centerY - dy, endX: g.centerX + dx, endY: g.centerY + dy })
          expect(strike.hit).toBe(true)
          if (strike.receipt) receipt = strike.receipt
        }
      }
    }
    expect(s.getSnapshot().status).toBe('completed')
    expect(createWorldWoodcutSession('tree_cancel').cancel().status).toBe('cancelled')

    const nowMs = 1_770_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
      random: () => 0.92,
    })
    coord.bootOrRestore()
    const activityEnergy = () => {
      const pools = coord.getDetachedSlices().resourcePools
      if (!pools) throw new Error('Resource pools missing after boot')
      return pools.activityEnergy
    }

    const hlStart = activityEnergy()
    const blockedStory = coord.dispatchV3Action({ kind: 'six_arts_homestead_v3.chop_world_tree', treeId: 'story_sacred_peach_tree' })
    expect(blockedStory.ok).toBe(false)
    expect(blockedStory.reason).toBe('invalid_activity_result')
    expect(activityEnergy()).toBe(hlStart)

    const pos = coord.combatRuntime.getPlayerWorldPosition()!
    const treeId = 'tree_starter_10_20'
    const register = () => registerStandingTree(coord.kernel, coord.getSnapshot().zoneId, {treeId, coreX: pos.x, coreY: pos.y})
    const claim = () => coord.dispatchV3Action({ kind: 'six_arts_homestead_v3.chop_world_tree', treeId, receipt })
    register()
    const res = claim()
    register()
    expect(claim().ok).toBe(false)
    expect(res.ok).toBe(true)
    expect(res.data?.materialId).toBe('go_tho')
    expect(res.data?.qty).toBe(10)
    expect(activityEnergy()).toBe(hlStart - 10)
    expect(coord.getDetachedSlices().equipment?.materials.go_tho).toBeGreaterThanOrEqual(10)
  })

  it('indexes existing walkable InstancedMesh trees, Bayer-fades out, holds respawn when hero stands <=0.85m, and fades back in', () => {
    const zoneRoot = new THREE.Group()
    const geo = new THREE.BoxGeometry(0.4, 2.2, 0.4)
    const hideAttr = new THREE.InstancedBufferAttribute(new Float32Array(2), 1)
    geo.setAttribute('aTreeHide', hideAttr)
    const inst = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), 2)
    // Instance 0 inside walkable bounds (4, 0, 5); Instance 1 outside cliff edge (45, 0, 45)
    inst.setMatrixAt(0, new THREE.Matrix4().makeTranslation(4, 0, 5))
    inst.setMatrixAt(1, new THREE.Matrix4().makeTranslation(45, 0, 45))
    inst.userData.ws3dChoppableTreeBatch = {
      hideAttr,
      centers: new Float32Array([4, 0, 5, 45, 0, 45]),
      meshSlot: 'cm_foliage_pine_ancient_b',
    }
    zoneRoot.add(inst)

    const interactiveMeshes: THREE.Mesh[] = []
    const disposables: { dispose: () => void }[] = []
    const ctrl = new Ws3dChoppableTreeController({
      zoneRoot,
      zoneId: 'zone_starter_courtyard',
      playableBoundsM: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
      heightfield: null,
      coordMapper: DEFAULT_WS3D_COORD_MAPPER,
      getGroundHeight: () => 0,
      interactiveMeshes,
      disposables,
    })

    expect(ctrl.getTreeCount()).toBe(1)
    expect(interactiveMeshes.some((m) => m.userData.interactiveKind === 'choppableTree')).toBe(true)
    const treeId = 'tree_zone_starter_courtyard_40_50'
    expect(ctrl.getTreeById(treeId)?.state).toBe('standing')

    // Fell tree with deterministic 90s respawn
    expect(ctrl.fellTree(treeId, () => 0)).toBe(true)
    ctrl.step(0.25, new THREE.Vector3(10, 0, 10))
    expect(hideAttr.getX(0)).toBeGreaterThan(0.5)
    ctrl.step(0.3, new THREE.Vector3(10, 0, 10))
    expect(hideAttr.getX(0)).toBe(1)
    expect(ctrl.getTreeById(treeId)?.state).toBe('waiting_respawn')

    // Anti-stuck: after 95s, hero standing right on stump (dist 0.3m <= 0.85m) prevents respawn
    expect(canRespawnFelledTree({ elapsedRespawnSec: 95, respawnDurationSec: 90, heroDistFromTrunkM: 0.3 })).toBe(false)
    ctrl.step(95, new THREE.Vector3(4.2, 0, 5.1))
    expect(ctrl.getTreeById(treeId)?.state).toBe('waiting_respawn')

    // Hero steps away (> 0.85m) -> begins smooth fade-in back to standing
    ctrl.step(0.1, new THREE.Vector3(6.5, 0, 5.0))
    expect(ctrl.getTreeById(treeId)?.state).toBe('fading_in')
    ctrl.step(0.6, new THREE.Vector3(6.5, 0, 5.0))
    expect(ctrl.getTreeById(treeId)?.state).toBe('standing')
    expect(hideAttr.getX(0)).toBe(0)
  })

  it('locks close-up woodcutting camera (~14.8m) and drives right-side 272px OverworldWoodcutHud', async () => {
    let blend = 0
    for (let i = 0; i < 6; i += 1) blend = stepWoodcutCameraBlend(blend, true, 0.1)
    const orbit = resolveActiveWoodcutCameraOrbit(blend, -2)!
    expect(orbit.distM).toBeCloseTo(14.8, 2)
    expect(orbit.yawDeg).toBeCloseTo(-16, 2)

    let fakeNow = 0
    const rafQueue: FrameRequestCallback[] = []
    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow)
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    let completedId: string | null = null
    const hud = mountComp(OverworldWoodcutHud, {
      treeId: 'tree_starter_40_50',
      treeCoreX: 1400,
      treeCoreY: 960,
      canChopNext: true,
      lastChoppedQty: null,
      sessionCollectedQty: 0,
      randomFn: () => 0.42,
      onComplete: (p: { readonly treeId: string }) => {
        completedId = p.treeId
        hud.state.lastChoppedQty = 10
        hud.state.sessionCollectedQty = 10
      },
    })

    expect(hud.host.querySelector('[data-testid="woodcut-right-hud"]')).not.toBeNull()
    expect(hud.host.querySelector('[data-testid="woodcut-possible-go_tho"]')?.textContent).toContain('8-10')
    ;(hud.host.querySelector('[data-testid="btn-woodcut-start"]') as HTMLButtonElement).click()
    await nextTick()
    const stage = hud.host.querySelector('[data-testid="woodcut-camera-stage"]') as HTMLElement
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 642, height: 492 } as DOMRect)
    const mirror = createWorldWoodcutSession('tree_starter_40_50', { random: () => 0.42, autoStart: true })
    for (let i = 0; i < 15 && !completedId; i += 1) {
      fakeNow += 220
      mirror.step(220)
      rafQueue.shift()?.(fakeNow)
      for (const g of mirror.getSnapshot().grains) {
        if (computeGrainVisibilityAlpha(g, mirror.getSnapshot().elapsedMs) >= 0.3) {
          const dx = Math.cos(g.angleRad) * g.lengthPx * 0.48
          const dy = Math.sin(g.angleRad) * g.lengthPx * 0.48
          stage.dispatchEvent(new MouseEvent('pointerdown', { clientX: g.centerX - dx, clientY: g.centerY - dy, bubbles: true }))
          stage.dispatchEvent(new MouseEvent('pointerup', { clientX: g.centerX + dx, clientY: g.centerY + dy, bubbles: true }))
        }
      }
      await nextTick()
    }
    expect(completedId).toBe('tree_starter_40_50')
    expect(hud.host.querySelector('[data-testid="woodcut-collected-go_tho"]')?.textContent).toContain('x10')
    hud.unmount()
    perfSpy.mockRestore()
    rafSpy.mockRestore()
  })
})
