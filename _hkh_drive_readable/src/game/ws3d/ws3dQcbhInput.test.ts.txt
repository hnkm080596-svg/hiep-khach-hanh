// @vitest-environment jsdom
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import type { CombatCommand, ControlSchemeId } from '@/core/contracts/combat'
import { STARTER_ZONE_DEF } from '@/data/maps/starterZoneManifest'
import { resolveDefaultGuidingPoint, resolveNearestWorldInteractable, resolveQcbhDrawerHotkey } from '@/components/world/worldInteractResolver'
import { Ws3dHostInputController } from './ws3dHostInput'
import { resolveDirectionalVectorFromOrder, resolveEnemyClickEngagement } from './ws3dInputBindings'
import { buildProtoInstancedBatches, buildProtoStaticActors, isLowGroundCoverMeshSlot } from './ws3dProtoActors'
import { createWs3dShaderUniforms } from './ws3dShaders'

function createInputHarness(opts: {
  enabled?: boolean
  scheme?: ControlSchemeId
  inCombat?: boolean
  playerMoving?: boolean
  selectedTargetId?: string | null
  heroPos?: { x: number; y: number }
  enemies?: { id: string; x: number; y: number }[]
  interactiveMeshes?: THREE.Object3D[]
} = {}) {
  const dom = document.createElement('div')
  const getBoundingClientRectSpy = vi.fn(() => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 }))
  Object.defineProperty(dom, 'getBoundingClientRect', { value: getBoundingClientRectSpy })

  const cam = new THREE.PerspectiveCamera(40, 800 / 600, 0.5, 340)
  cam.position.set(16, 14, 24)
  cam.lookAt(16, 0, 12)
  cam.updateMatrixWorld()

  const commands: CombatCommand[] = []
  const callbacks = {
    onGroundMovePulse: vi.fn(),
    onClickNpc: vi.fn(),
    onContextInteract: vi.fn(),
    onGuidingWindPulse: vi.fn(),
    onToggleAutoCombat: vi.fn(),
    onClickResourceNode: vi.fn(),
    onCycleTarget: vi.fn(),
  }

  let currentScheme: ControlSchemeId = opts.scheme ?? 'mouse_keyboard'
  let combatActive = opts.inCombat ?? false
  let playerMoving = opts.playerMoving ?? false
  const ctrl = new Ws3dHostInputController({
    domElement: dom,
    getCamera: () => cam,
    getInteractiveMeshes: () => opts.interactiveMeshes ?? [],
    getTerrainMeshes: () => [],
    getHeroGroundY: () => 0,
    getHeroCorePos: () => opts.heroPos ?? { x: 100, y: 100 },
    isInputEnabled: () => opts.enabled ?? true,
    isPlayerCurrentlyMoving: () => playerMoving,
    isCombatContextActive: () => combatActive,
    getSelectedTargetId: () => opts.selectedTargetId ?? null,
    initialControlScheme: currentScheme,
    getControlScheme: () => currentScheme,
    getAliveEnemyTargets: () => opts.enemies ?? [],
    onCommand: (cmd) => commands.push(cmd),
    ...callbacks,
  })

  return {
    dom,
    commands,
    callbacks,
    ctrl,
    getBoundingClientRectSpy,
    setScheme: (next: ControlSchemeId) => {
      currentScheme = next
      ctrl.setControlScheme(next)
    },
    setInCombat: (next: boolean) => { combatActive = next },
    setPlayerMoving: (next: boolean) => { playerMoving = next },
  }
}

describe('Out-of-Combat vs In-Combat WS3D input controller & worldInteractResolver', () => {
  it('Out-of-Combat mouse_keyboard: LMB/RMB on ground moves cleanly via move_to + move pulse, zero raycasting on pointermove, WASD overrides click-to-move', () => {
    const { dom, commands, callbacks, ctrl, getBoundingClientRectSpy } = createInputHarness({ inCombat: false })

    // pointermove does ZERO synchronous layout/raycast work!
    dom.dispatchEvent(new MouseEvent('pointermove', { clientX: 400, clientY: 300 }))
    dom.dispatchEvent(new MouseEvent('pointermove', { clientX: 410, clientY: 295 }))
    expect(getBoundingClientRectSpy).not.toHaveBeenCalled()

    // LMB ground click out of combat emits move_to + ground pulse (never accidental empty-air punch!).
    dom.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 420, clientY: 290 }))
    expect(commands.filter((c) => c.kind === 'move_to').length).toBe(1)
    expect(commands.filter((c) => c.kind === 'cast_skill').length).toBe(0)
    expect(callbacks.onGroundMovePulse).toHaveBeenCalledTimes(1)

    // RMB ground click out of combat also moves cleanly and prevents contextmenu.
    const ctxEvt = new MouseEvent('contextmenu', { cancelable: true, clientX: 450, clientY: 280 })
    dom.dispatchEvent(ctxEvt)
    expect(ctxEvt.defaultPrevented).toBe(true)
    dom.dispatchEvent(new MouseEvent('pointerdown', { button: 2, clientX: 450, clientY: 280 }))
    expect(commands.filter((c) => c.kind === 'move_to').length).toBe(2)

    // Pressing WASD immediately overrides mouse click-to-move hold.
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD' }))
    expect(commands[commands.length - 1]).toEqual({ kind: 'move_direction', dx: 1, dy: 0 })
    window.dispatchEvent(new MouseEvent('pointerup', { button: 0 }))
    ctrl.dispose()
  })

  it('In-Combat mouse_keyboard: LMB click/hold casts directional [1] auto, Q and RMB emit ZERO parry commands, and Digit2/Digit3 trigger agile', () => {
    const { dom, commands, callbacks, ctrl } = createInputHarness({
      inCombat: true,
    })

    dom.dispatchEvent(new MouseEvent('pointermove', { clientX: 400, clientY: 300 }))
    dom.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 420, clientY: 290 }))
    ctrl.stepContinuousMovementGuard()
    window.dispatchEvent(new MouseEvent('pointerup', { button: 0 }))

    // Retired [Q] parry: RMB & Q are always ignored in combat!
    const countBeforeRetiredKeys = commands.length
    dom.dispatchEvent(new MouseEvent('pointerdown', { button: 2, clientX: 460, clientY: 280 }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }))
    expect(commands.filter((c) => c.kind === 'cast_skill' && c.slotId === 'auto').length).toBe(2)
    expect(commands.length).toBe(countBeforeRetiredKeys)

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1' }))
    expect(commands).toContainEqual({ kind: 'toggle_auto_attack', enabled: false })
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit2' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit3' }))
    const cycleEvt = new KeyboardEvent('keydown', { code: 'KeyT', cancelable: true })
    window.dispatchEvent(cycleEvt)

    expect(commands.filter((c) => c.kind === 'cast_skill' && c.slotId === 'special').length).toBe(0)
    expect(commands.filter((c) => c.kind === 'cast_skill' && c.slotId === 'agile').length).toBe(2)
    expect(cycleEvt.defaultPrevented).toBe(true)
    expect(callbacks.onCycleTarget).toHaveBeenCalledTimes(1)
    for (const c of commands) {
      if (c.kind === 'cast_skill') expect(c.aimPoint).toBeDefined()
    }
    ctrl.dispose()
  })

  it('supports keyboard_only zero-mouse combat/aim, hold-U chaining, U/O bindings with Q/L retired, nearest <=380px auto-target, and Last-Key-Wins SOCD WASD', () => {
    const { dom, commands, callbacks, ctrl, setScheme, setPlayerMoving } = createInputHarness({
      scheme: 'mouse_keyboard',
      inCombat: true,
      heroPos: { x: 200, y: 200 },
      enemies: [
        { id: 'far_foe', x: 900, y: 200 },
        { id: 'near_foe', x: 350, y: 240 },
      ],
    })

    // Hold LMB in mouse_keyboard, then switch to keyboard_only: held auto-attack clears immediately.
    dom.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 410, clientY: 305 }))
    setScheme('keyboard_only')
    const countAfterSwitch = commands.length
    ctrl.stepContinuousMovementGuard()
    expect(commands.length).toBe(countAfterSwitch)

    // Pointer clicks/moves on ground in keyboard_only emit zero movement or casts.
    dom.dispatchEvent(new MouseEvent('pointermove', { clientX: 500, clientY: 320 }))
    dom.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 500, clientY: 320 }))
    dom.dispatchEvent(new MouseEvent('pointerdown', { button: 2, clientX: 500, clientY: 320 }))
    expect(commands.length).toBe(countAfterSwitch)

    // U/O trigger auto/agile; retired L/Q keys emit zero commands!
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyU' }))
    ctrl.stepContinuousMovementGuard()
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyU' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyI' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyO' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP' }))
    const countBeforeQL = commands.length
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyL' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }))
    expect(commands.length).toBe(countBeforeQL)

    const kbCommands = commands.slice(countAfterSwitch)
    expect(kbCommands.filter((c) => c.kind === 'cast_skill' && c.slotId === 'auto').length).toBe(2)

    const cycleEvt = new KeyboardEvent('keydown', { code: 'KeyT', cancelable: true })
    window.dispatchEvent(cycleEvt)

    expect(commands).toContainEqual({ kind: 'select_target', actorId: 'near_foe', engage: false })
    expect(commands.some((c) => c.kind === 'cast_skill' && c.slotId === 'special')).toBe(false)
    expect(commands).toContainEqual({ kind: 'cast_skill', slotId: 'agile', aimPoint: { x: 350, y: 240 } })
    expect(commands.some((c) => c.kind === 'cast_skill' && c.slotId === 'ultimate')).toBe(false)
    expect(cycleEvt.defaultPrevented).toBe(true)
    expect(callbacks.onCycleTarget).toHaveBeenCalledTimes(1)

    // Last-Key-Wins SOCD WASD: holding A then pressing D moves East (+1), releasing D returns West (-1), and resume guard re-emits after motion interruption!
    expect(resolveDirectionalVectorFromOrder(['KeyA', 'KeyD'])).toEqual({ dx: 1, dy: 0 })
    expect(resolveDirectionalVectorFromOrder(['KeyD', 'KeyA'])).toEqual({ dx: -1, dy: 0 })
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD' }))
    expect(commands[commands.length - 1]).toEqual({ kind: 'move_direction', dx: 1, dy: 0 })
    setPlayerMoving(false)
    const beforeResume = commands.length
    ctrl.stepContinuousMovementGuard()
    expect(commands.length).toBe(beforeResume + 1)
    expect(commands[commands.length - 1]).toEqual({ kind: 'move_direction', dx: 1, dy: 0 })
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD' }))
    expect(commands[commands.length - 1]).toEqual({ kind: 'move_direction', dx: -1, dy: 0 })
    ctrl.dispose()
  })

  it('binds Space as primary [Than Phap] (agile) with preventDefault, keeps Shift & Q unbound, supports Digit2/Digit3 fallbacks, Z rest, E interact, F wind pulse, G auto-combat, and removes listeners on dispose()', () => {
    const { dom, commands, callbacks, ctrl } = createInputHarness()

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft' }))
    expect(commands).toHaveLength(0)
    const spaceEvt = new KeyboardEvent('keydown', { code: 'Space', cancelable: true })
    window.dispatchEvent(spaceEvt)
    expect(spaceEvt.defaultPrevented).toBe(true)
    expect(commands).toHaveLength(1)
    expect(commands[0]).toEqual(expect.objectContaining({ kind: 'cast_skill', slotId: 'agile' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit3' }))
    const countBeforeQ = commands.length
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }))
    expect(commands).toHaveLength(countBeforeQ)
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG' }))

    expect(commands.filter((c) => c.kind === 'cast_skill' && c.slotId === 'agile')).toHaveLength(2)
    expect(commands).toContainEqual({ kind: 'toggle_rest' })
    expect(callbacks.onContextInteract).toHaveBeenCalledTimes(1)
    expect(callbacks.onGuidingWindPulse).toHaveBeenCalledTimes(0)
    expect(callbacks.onToggleAutoCombat).toHaveBeenCalledTimes(1)

    ctrl.dispose()
    const countBefore = commands.length
    dom.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 400, clientY: 300 }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }))
    expect(commands.length).toBe(countBefore)
    expect(callbacks.onContextInteract).toHaveBeenCalledTimes(1)
  })

  it('resolves QCBH C/K/B/H/J/M drawer hotkeys, nearest interactables, default guiding wind targets, and grass shadow suppression', () => {
    expect(resolveQcbhDrawerHotkey('KeyC')).toBe('progression')
    expect(resolveQcbhDrawerHotkey('KeyK')).toBe('heart_methods')
    expect(resolveQcbhDrawerHotkey('KeyB')).toBe('equipment')
    expect(resolveQcbhDrawerHotkey('KeyH')).toBeNull()
    expect(resolveQcbhDrawerHotkey('KeyJ')).toBe('jianghu_chronicle')
    expect(resolveQcbhDrawerHotkey('KeyM')).toBe('map')
    expect(resolveQcbhDrawerHotkey('KeyX')).toBeNull()

    expect(isLowGroundCoverMeshSlot('SM_HD_Huacao017', 'foliage')).toBe(true)
    expect(isLowGroundCoverMeshSlot('SM_JN_YanshiCao003', 'foliage')).toBe(true)
    expect(isLowGroundCoverMeshSlot('JHRoad_Lu_SZ1_SM_Ground_2', 'prop')).toBe(true)
    expect(isLowGroundCoverMeshSlot('SM_Tree_Pine01', 'foliage')).toBe(false)
    expect(isLowGroundCoverMeshSlot('SM_Building_Inn', 'building')).toBe(false)

    const portal = STARTER_ZONE_DEF.portals[0]!
    const nearest = resolveNearestWorldInteractable({
      playerPos: { x: portal.x + 20, y: portal.y },
      zone: STARTER_ZONE_DEF,
    })
    expect(nearest?.kind).toBe('portal')
    expect(nearest?.id).toBe(portal.id)

    const far = resolveNearestWorldInteractable({
      playerPos: { x: -99_999, y: -99_999 },
      zone: STARTER_ZONE_DEF,
    })
    expect(far).toBeNull()

    const defWind = resolveDefaultGuidingPoint(STARTER_ZONE_DEF, STARTER_ZONE_DEF.safeSpawn)
    expect(defWind.zoneId).toBeTruthy()
  })

  it('defaults isParryAvailable to false (Rule 2), approaches distant clicked enemies before attacking, and batches static/instanced meshes into spatial InstancedMeshes', () => {
    // 1) Omitting isParryAvailable MUST default to false so normal characters never emit parry on Q or RMB.
    const dom = document.createElement('div')
    Object.defineProperty(dom, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 }),
    })
    const cam = new THREE.PerspectiveCamera(40, 800 / 600, 0.5, 340)
    cam.position.set(0, 14, 24)
    cam.lookAt(0, 0, 0)
    cam.updateMatrixWorld()

    const enemyMesh = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 6), new THREE.MeshBasicMaterial())
    enemyMesh.position.set(0, 0, 0)
    enemyMesh.updateMatrixWorld()
    enemyMesh.userData = { interactiveKind: 'enemy', targetId: 'bandit_far' }

    let heroPos = { x: 0, y: 0 }
    const enemies = [{ id: 'bandit_far', x: 320, y: 0 }]
    const cmds: CombatCommand[] = []
    const ctrl = new Ws3dHostInputController({
      domElement: dom,
      getCamera: () => cam,
      getInteractiveMeshes: () => [enemyMesh],
      getHeroCorePos: () => heroPos,
      getAliveEnemyTargets: () => enemies,
      getAutoAttackRangePx: () => 116,
      isInputEnabled: () => true,
      isCombatContextActive: () => true,
      getSelectedTargetId: () => null,
      onCommand: (c) => cmds.push(c),
    })

    // RMB & Q without isParryAvailable option -> both ignored, 0 commands!
    dom.dispatchEvent(new MouseEvent('pointerdown', { button: 2, clientX: 400, clientY: 300 }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }))
    expect(cmds).toHaveLength(0)

    // 2) Clicking a distant enemy (320px away > 136px reach) selects + approaches via move_to instead of punching empty air!
    expect(resolveEnemyClickEngagement(heroPos, enemies, 'bandit_far', 116).mode).toBe('approach')
    cmds.length = 0
    dom.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 400, clientY: 300 }))
    expect(cmds).toContainEqual({ kind: 'select_target', actorId: 'bandit_far', engage: false })
    expect(cmds.some((c) => c.kind === 'move_to')).toBe(true)
    expect(cmds.some((c) => c.kind === 'cast_skill')).toBe(false)

    // Once hero arrives within engage range, stepContinuousMovementGuard triggers the queued auto-attack automatically!
    heroPos = { x: 240, y: 0 }
    ctrl.stepContinuousMovementGuard()
    expect(cmds.filter((c) => c.kind === 'cast_skill' && c.slotId === 'auto')).toHaveLength(1)
    ctrl.dispose()

    // 3) Static actor instancing + spatial chunking dramatically reduces draw calls while keeping exact placed counts.
    const root = new THREE.Group()
    const boxGeo = new THREE.BoxGeometry(1, 2, 1)
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x887766 })
    const disposables: { dispose: () => void }[] = [boxGeo, boxMat]
    const repeatedFences = Array.from({ length: 60 }, (_, idx) => ({
      id: `Fence_${idx}`,
      meshSlot: 'SM_Fence_Test',
      pos: [(idx % 10) * 10 - 45, 0, Math.floor(idx / 10) * 10 - 25] as [number, number, number],
      quat: [0, 0, 0, 1] as [number, number, number, number],
      scale: [1, 1, 1] as [number, number, number],
    }))
    const largeGrassTransforms = Array.from({ length: 400 }, (_, idx) => [
      (idx % 20) * 5 - 50, 0, Math.floor(idx / 20) * 5 - 50,
      0, 0, 0, 1, 1, 1, 1,
    ] as [number, number, number, number, number, number, number, number, number, number])
    const scene = {
      schemaVersion: '1.0.0-ws3d-wutong-proto' as const,
      sourceMap: 'Test/PerfBatch',
      originOffsetM: [0, 0, 0] as [number, number, number],
      boundsM: { minX: -60, maxX: 60, minZ: -60, maxZ: 60, minY: -5, maxY: 10 },
      landscape: { glb: 'landscape.glb', albedoTexture: 'textures/landscape_albedo.png', heightfieldUrl: 'heightfield.json' },
      meshes: {
        SM_Fence_Test: { glb: 'meshes/SM_Fence_Test.glb', category: 'prop' as const },
        SM_HD_Huacao017: { glb: 'meshes/SM_HD_Huacao017.glb', category: 'foliage' as const, isFoliage: true },
      },
      staticActors: repeatedFences,
      instancedBatches: [{ meshSlot: 'SM_HD_Huacao017', source: 'foliage' as const, isFoliage: true, transforms: largeGrassTransforms }],
      waterPlanes: [],
      pointLights: [],
      anchors: {
        spawn: [0, 0, 0] as [number, number, number],
        worldScalePxPerMeter: 46,
        playableBoundsM: { minX: -60, maxX: 60, minZ: -60, maxZ: 60 },
        npcs: [],
        banditZone: { center: [10, 0, 10] as [number, number, number], radiusM: 4, gatePos: [5, 0, 5] as [number, number, number] },
        portals: [],
        gatherNodes: [],
        shrine: [0, 0, 0] as [number, number, number],
      },
    }
    const meshBank = new Map([
      ['SM_Fence_Test', [{ slotIndex: 0, geometry: boxGeo, localMatrix: new THREE.Matrix4(), baseMaterial: boxMat, embeddedTextures: [] }]],
      ['SM_HD_Huacao017', [{ slotIndex: 0, geometry: boxGeo, localMatrix: new THREE.Matrix4(), baseMaterial: boxMat, embeddedTextures: [] }]],
    ])
    const ctx = {
      root, scene, meshBank,
      overrideTextures: new Map<string, THREE.Texture>(),
      depthMatCache: new Map<string, THREE.MeshDepthMaterial>(),
      sharedUniforms: createWs3dShaderUniforms(0.4, 0.2),
      terrainMeshes: [] as THREE.Mesh[],
      occluderMeshes: [] as THREE.Mesh[],
      occluderGroups: [],
      disposables,
    }
    expect(buildProtoStaticActors(ctx)).toBe(60)
    expect(buildProtoInstancedBatches(ctx)).toBe(400)
    const staticGroup = root.getObjectByName('WS3D_ProtoWutong_StaticActors')!
    const instGroup = root.getObjectByName('WS3D_ProtoWutong_Instanced')!
    // 60 static fences collapsed into <= 16 spatial InstancedMesh tiles (instead of 60 individual Meshes).
    expect(staticGroup.children.length).toBeLessThan(20)
    expect(staticGroup.children.every((c) => c instanceof THREE.InstancedMesh)).toBe(true)
    // 400 grass instances partitioned into > 1 frustum-cullable spatial tile.
    expect(instGroup.children.length).toBeGreaterThan(1)
    expect(instGroup.children.every((c) => c instanceof THREE.InstancedMesh)).toBe(true)
  })

  it('tracks held WASD keys across disabled curtain transitions and resumes move_direction once re-enabled', () => {
    const cmds: CombatCommand[] = []
    let inputEnabled = false
    const dom = document.createElement('canvas')
    const ctrl = new Ws3dHostInputController({
      domElement: dom,
      getCamera: () => new THREE.PerspectiveCamera(),
      getInteractiveMeshes: () => [],
      isInputEnabled: () => inputEnabled,
      isCombatContextActive: () => false,
      getSelectedTargetId: () => null,
      onCommand: (c) => cmds.push(c),
    })

    // Key pressed while world input is locked by transition curtain: 0 commands dispatched yet.
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }))
    ctrl.stepContinuousMovementGuard()
    expect(cmds).toHaveLength(0)

    // Once curtain opens and input re-enables, stepContinuousMovementGuard immediately resumes KeyW movement.
    inputEnabled = true
    ctrl.stepContinuousMovementGuard()
    expect(cmds).toContainEqual({ kind: 'move_direction', dx: 0, dy: -1 })

    // Releasing a key while disabled still clears it so stale motion does not resume afterward.
    inputEnabled = false
    ctrl.clearMovementKeys()
    cmds.length = 0
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD' }))
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD' }))
    inputEnabled = true
    ctrl.stepContinuousMovementGuard()
    expect(cmds).toHaveLength(0)
    ctrl.dispose()
  })
})
