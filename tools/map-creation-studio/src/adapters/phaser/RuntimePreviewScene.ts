// Phaser runtime preview (SPEC M1/R1 deliverable: real gameplay authority + Phaser actor).
// Renders compiled bundle geometry (walk regions, holes, static blockers, portals),
// swappable display backdrop (non-authoritative), and drives the actor strictly through
// McsWorldRuntimeBridge (real production movePlayer + usePortal, P17 compliant).

import Phaser from 'phaser'
import type { CompiledMapRuntimeBundle } from '../../compiler/bundleTypes'
import { createBundleNavKernel } from '../../compiler/compile'
import {
  advancePreviewStep,
  MAX_PREVIEW_SUBSTEP_PX,
  MAX_PREVIEW_SUBSTEPS_PER_FRAME,
  McsWorldRuntimeBridge,
  type AdvancePreviewStepResult,
} from '../world-runtime/provider'
import type { NavKernel } from '../../geometry/kernel'
import type { McsPoint, VisualBackdropKind } from '../../domain/sceneDocument'
import {
  resolveActionKey,
  resolveDirectionEntry,
  velocityToCompassDirection,
  type CompassDirection,
  type WuxiaSpriteActionDef,
  type WuxiaSpriteLayerPaths,
  type WuxiaSpritePackManifest,
} from '../../domain/wuxiaSpritePack'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'

export { advancePreviewStep, MAX_PREVIEW_SUBSTEP_PX, MAX_PREVIEW_SUBSTEPS_PER_FRAME, type AdvancePreviewStepResult }

export interface ActorSpritePreviewConfig {
  readonly packId: string
  readonly manifest: WuxiaSpritePackManifest
  readonly poseOverride: 'auto' | string
  readonly scale?: number
}

interface LayerSheetSpec {
  readonly slot: 'composite' | 'body' | 'head' | 'weapon'
  readonly texKey: string
  readonly url: string
}

export interface RuntimePreviewZoneEntry {
  readonly bundle: CompiledMapRuntimeBundle
  readonly zoneDef: WorldZoneDef
}

export interface RuntimePreviewSceneData {
  readonly initialZoneId: string
  readonly zones: ReadonlyMap<string, RuntimePreviewZoneEntry>
  readonly initialBackdropKind: VisualBackdropKind
  readonly onStateChange?: (state: {
    readonly zoneId: string
    readonly position: McsPoint
    readonly status: string
  }) => void
}

export class RuntimePreviewScene extends Phaser.Scene {
  static readonly KEY = 'mcs-runtime-preview'

  private bridge: McsWorldRuntimeBridge | null = null
  private zones = new Map<string, RuntimePreviewZoneEntry>()
  private kernels = new Map<string, NavKernel>()
  private currentZoneId = ''
  private backdropKind: VisualBackdropKind = 'none'
  private onStateChange: RuntimePreviewSceneData['onStateChange']

  private backdropGraphics: Phaser.GameObjects.Graphics | null = null
  private backdropLabel: Phaser.GameObjects.Text | null = null
  private geometryGraphics: Phaser.GameObjects.Graphics | null = null
  private portalLabels: Phaser.GameObjects.Text[] = []
  private actor: Phaser.GameObjects.Arc | null = null
  private targetMarker: Phaser.GameObjects.Arc | null = null
  private statusText: Phaser.GameObjects.Text | null = null
  private waypoints: readonly McsPoint[] = []
  private stallFrames = 0

  private spriteConfig: ActorSpritePreviewConfig | null = null
  private actorSpriteContainer: Phaser.GameObjects.Container | null = null
  private actorLayerSprites: Phaser.GameObjects.Sprite[] = []
  private actorFacing: CompassDirection = 'south-east'
  private actorMoving = false
  private activeActionKey: string | null = null
  private activeDirection: CompassDirection | null = null
  private spriteLoadSeq = 0
  private isSpriteLoaderBusy = false
  private pendingSpriteSync = false
  private activeLoadErrorHandler: ((fileObj: { key?: string }) => void) | null = null
  private activeLoadCompleteHandler: (() => void) | null = null

  constructor() {
    super(RuntimePreviewScene.KEY)
  }

  init(data: RuntimePreviewSceneData): void {
    this.bridge = null
    this.zones = new Map(data.zones)
    this.kernels.clear()
    this.currentZoneId = data.initialZoneId
    this.backdropKind = data.initialBackdropKind
    this.onStateChange = data.onStateChange
    this.backdropGraphics = null
    this.backdropLabel = null
    this.geometryGraphics = null
    this.portalLabels = []
    this.actor = null
    this.targetMarker = null
    this.statusText = null
    this.waypoints = []
    this.stallFrames = 0
    this.spriteConfig = null
    this.actorSpriteContainer = null
    this.actorLayerSprites = []
    this.actorFacing = 'south-east'
    this.actorMoving = false
    this.activeActionKey = null
    this.activeDirection = null
    this.spriteLoadSeq = 0
    this.isSpriteLoaderBusy = false
    this.pendingSpriteSync = false
    this.activeLoadErrorHandler = null
    this.activeLoadCompleteHandler = null
  }

  private getKernel(bundle: CompiledMapRuntimeBundle): NavKernel {
    const existing = this.kernels.get(bundle.sceneId)
    if (existing) return existing
    const profileId = bundle.spawns[0]?.actorProfileId ?? bundle.worldGeometry.actorProfiles[0]?.id
    const kernel = createBundleNavKernel(bundle, profileId ? { profileId } : undefined)!
    this.kernels.set(bundle.sceneId, kernel)
    return kernel
  }

  create(): void {
    const entry = this.zones.get(this.currentZoneId)
    if (!entry) return

    this.bridge = new McsWorldRuntimeBridge(entry.zoneDef)
    this.backdropGraphics = this.add.graphics().setDepth(0)
    this.backdropLabel = this.add.text(28, 28, '', { fontSize: '12px', color: '#ffd54f' }).setDepth(10)
    this.geometryGraphics = this.add.graphics().setDepth(2)

    this.actor = this.add.circle(0, 0, 9, 0x69f0ae).setDepth(5)
    this.targetMarker = this.add.circle(-100, -100, 4, 0x4dd0e1).setDepth(5).setVisible(false)
    this.statusText = this.add
      .text(16, entry.bundle.zoneHeight - 38, 'Click walkable floor to move via production movePlayer', {
        fontSize: '13px',
        color: '#9fb3a6',
      })
      .setDepth(10)

    this.renderCurrentZone()
    const spawn = entry.bundle.spawns[0]?.projected ?? entry.zoneDef.safeSpawn
    this.bridge.teleport(spawn)
    this.actor.setPosition(spawn.x, spawn.y)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanupSpriteActor())
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this.cleanupSpriteActor())

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!this.bridge) return
      const active = this.zones.get(this.currentZoneId)
      if (!active) return
      const worldPoint = pointer.positionToCamera(this.cameras.main) as Phaser.Math.Vector2
      const target = { x: worldPoint.x, y: worldPoint.y }
      const navKernel = this.getKernel(active.bundle)
      const origin = this.bridge.position
      let route = navKernel.findRoute(origin, target)
      if (route.length === 0 && !navKernel.canStand(origin) && this.bridge.canStand(origin)) {
        // Boundary band between kernel erosion and production 5-point sampling: probe inward for a standable start cell.
        let bestRoute: typeof route = []
        outer: for (const radius of [4, 8, 12]) {
          for (let k = 0; k < 8; k += 1) {
            const angle = (k * Math.PI) / 4
            const probe = {
              x: Math.round(origin.x + Math.cos(angle) * radius),
              y: Math.round(origin.y + Math.sin(angle) * radius),
            }
            if (navKernel.canStand(probe)) {
              const candidate = navKernel.findRoute(probe, target)
              if (candidate.length > 0) {
                bestRoute = candidate
                break outer
              }
            }
          }
        }
        route = bestRoute
      }
      this.waypoints = route.length > 0 ? route : [{ ...target }]
      this.stallFrames = 0
      this.targetMarker?.setPosition(target.x, target.y).setVisible(true)
    })

    this.publishState('ready')
  }

  private renderBackdrop(w: number, h: number): void {
    const g = this.backdropGraphics
    if (!g) return
    g.clear()
    this.backdropLabel?.setText('')

    if (this.backdropKind === 'none') {
      g.fillStyle(0x101418, 1)
      g.fillRect(0, 0, w, h)
      return
    }
    if (this.backdropKind === 'solid') {
      g.fillStyle(0x1a242c, 1)
      g.fillRect(0, 0, w, h)
      this.backdropLabel?.setText('Visual art: solid slate (walk/collision unchanged)')
      return
    }
    if (this.backdropKind === 'checker') {
      g.fillStyle(0x121820, 1)
      g.fillRect(0, 0, w, h)
      g.fillStyle(0x19232d, 1)
      const tile = 64
      for (let y = 0; y < h; y += tile) {
        for (let x = 0; x < w; x += tile) {
          if (((x / tile + y / tile) & 1) === 0) g.fillRect(x, y, tile, tile)
        }
      }
      this.backdropLabel?.setText('Visual art: checker tiles (walk/collision unchanged)')
      return
    }
    if (this.backdropKind === 'fakeRoadOverlay') {
      // fakeRoadOverlay: paints a tempting stone road over old_well & gap (anti-dual-authority check)
      g.fillStyle(0x1b241d, 1)
      g.fillRect(0, 0, w, h)
      g.lineStyle(42, 0xc4a66a, 0.85)
      g.beginPath()
      g.moveTo(150, 110)
      g.lineTo(320, 472)
      g.lineTo(520, 560)
      g.strokePath()
      this.backdropLabel?.setText('Visual art: FAKE ROAD over holes/gaps (authority must STILL block!)')
      return
    }
    g.fillStyle(0x161d24, 1)
    g.fillRect(0, 0, w, h)
    g.lineStyle(2, 0x3b4d5e, 0.9)
    g.strokeRect(24, 24, Math.max(8, w - 48), Math.max(8, h - 48))
    g.lineStyle(1, 0x2c3b48, 0.7)
    g.beginPath()
    g.moveTo(24, 24)
    g.lineTo(w - 24, h - 24)
    g.strokePath()
    this.backdropLabel?.setText('Visual art: custom image backdrop (walk/collision unchanged)')
  }

  private renderCurrentZone(): void {
    const entry = this.zones.get(this.currentZoneId)
    if (!entry || !this.geometryGraphics) return
    const { bundle } = entry

    this.renderBackdrop(bundle.zoneWidth, bundle.zoneHeight)

    const g = this.geometryGraphics
    g.clear()
    for (const label of this.portalLabels) label.destroy()
    this.portalLabels = []

    for (const surface of bundle.worldGeometry.projectedWalkSurfaces) {
      const fill = surface.id.startsWith('corridor_') ? 0xffa738 : 0x2e5d43
      g.fillStyle(fill, 0.72)
      g.fillPoints(
        surface.points.map((p) => new Phaser.Math.Vector2(p.x, p.y)),
        true,
      )
    }

    for (const obstacle of bundle.worldGeometry.projectedObstacles) {
      const isBorder = obstacle.provenance === 'borderMargin'
      const isBlocker = obstacle.provenance.startsWith('blocker:')
      const fill = isBorder ? 0x26313b : isBlocker ? 0x7b1fa2 : 0x8e2424
      g.fillStyle(fill, 0.85)
      g.fillPoints(
        obstacle.points.map((p) => new Phaser.Math.Vector2(p.x, p.y)),
        true,
      )
    }

    for (const portal of bundle.portals) {
      g.lineStyle(2, 0xffab6b, 1)
      g.strokePoints(
        portal.polyProjected.map((p) => new Phaser.Math.Vector2(p.x, p.y)),
        true,
      )
      const txt = this.add
        .text(portal.centerProjected.x - 36, portal.centerProjected.y - 6, portal.label, {
          fontSize: '11px',
          color: '#ffd180',
        })
        .setDepth(6)
      this.portalLabels.push(txt)
    }

    this.scale.resize(bundle.zoneWidth, bundle.zoneHeight)
    this.cameras.main.setViewport(0, 0, bundle.zoneWidth, bundle.zoneHeight)
    this.cameras.main.setBounds(0, 0, bundle.zoneWidth, bundle.zoneHeight)
    this.statusText?.setPosition(16, bundle.zoneHeight - 38)
  }

  setBackdropKind(kind: VisualBackdropKind): void {
    this.backdropKind = kind
    const entry = this.zones.get(this.currentZoneId)
    if (entry) this.renderBackdrop(entry.bundle.zoneWidth, entry.bundle.zoneHeight)
  }

  setStoryFlag(flag: string, enabled: boolean): void {
    this.bridge?.setStoryFlag(flag, enabled)
    this.publishState(`flag ${flag}=${enabled}`)
  }

  setActorSpritePack(config: ActorSpritePreviewConfig | null): void {
    this.spriteLoadSeq += 1
    if (!config) {
      this.spriteConfig = null
      this.pendingSpriteSync = false
      this.destroySpriteLayers()
      this.actor?.setVisible(true)
      return
    }
    this.spriteConfig = config
    this.actorFacing = config.manifest.defaultDirection
    this.syncSpritePresentation(true)
  }

  setActorPoseOverride(pose: 'auto' | string): void {
    if (!this.spriteConfig) return
    this.spriteConfig = { ...this.spriteConfig, poseOverride: pose }
    this.syncSpritePresentation(true)
  }

  private destroySpriteLayers(): void {
    for (const sp of this.actorLayerSprites) {
      sp.destroy()
    }
    this.actorLayerSprites = []
    this.actorSpriteContainer?.destroy()
    this.actorSpriteContainer = null
    this.activeActionKey = null
    this.activeDirection = null
  }

  private detachActiveLoaderListeners(): void {
    if (this.activeLoadErrorHandler) {
      this.load?.off(Phaser.Loader.Events.FILE_LOAD_ERROR, this.activeLoadErrorHandler)
      this.activeLoadErrorHandler = null
    }
    if (this.activeLoadCompleteHandler) {
      this.load?.off(Phaser.Loader.Events.COMPLETE, this.activeLoadCompleteHandler)
      this.activeLoadCompleteHandler = null
    }
  }

  private cleanupSpriteActor(): void {
    this.spriteLoadSeq += 1
    this.pendingSpriteSync = false
    this.isSpriteLoaderBusy = false
    this.detachActiveLoaderListeners()
    this.destroySpriteLayers()
  }

  private resolveDesiredActionKey(manifest: WuxiaSpritePackManifest, poseOverride: string): string | null {
    if (poseOverride !== 'auto') {
      return resolveActionKey(manifest, [poseOverride])
    }
    if (this.actorMoving) {
      return resolveActionKey(manifest, ['walk', 'combat_run', 'run', 'walk_flute'])
    }
    return resolveActionKey(manifest, ['idle', 'combat_idle', 'rest'])
  }

  private buildLayerSheetSpecs(
    packId: string,
    actionKey: string,
    direction: CompassDirection,
    entry: WuxiaSpriteLayerPaths,
  ): LayerSheetSpec[] {
    const encodedPack = encodeURIComponent(packId)
    const toUrl = (relPath: string): string => {
      const encodedRel = relPath
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/')
      return `/api/mcs/sprite-packs/${encodedPack}/assets/${encodedRel}`
    }

    if (entry.composite) {
      return [
        {
          slot: 'composite',
          texKey: `mcs_wuxia_${packId}_${actionKey}_${direction}_composite`,
          url: toUrl(entry.composite),
        },
      ]
    }
    if (entry.layers?.body) {
      const out: LayerSheetSpec[] = [
        {
          slot: 'body',
          texKey: `mcs_wuxia_${packId}_${actionKey}_${direction}_body`,
          url: toUrl(entry.layers.body),
        },
      ]
      if (entry.layers.head) {
        out.push({
          slot: 'head',
          texKey: `mcs_wuxia_${packId}_${actionKey}_${direction}_head`,
          url: toUrl(entry.layers.head),
        })
      }
      if (entry.layers.weapon) {
        out.push({
          slot: 'weapon',
          texKey: `mcs_wuxia_${packId}_${actionKey}_${direction}_weapon`,
          url: toUrl(entry.layers.weapon),
        })
      }
      return out
    }
    return []
  }

  private applyLoadedSpriteLayers(
    loadSeq: number,
    actionKey: string,
    direction: CompassDirection,
    actionDef: WuxiaSpriteActionDef,
    config: ActorSpritePreviewConfig,
    specs: readonly LayerSheetSpec[],
  ): void {
    if (loadSeq !== this.spriteLoadSeq || !this.sys?.isActive() || !this.bridge) return
    if (specs.length === 0 || specs.some((s) => !this.textures.exists(s.texKey))) {
      this.destroySpriteLayers()
      this.actor?.setVisible(true)
      return
    }

    const pos = this.bridge.position
    this.destroySpriteLayers()
    const container = this.add.container(pos.x, pos.y).setDepth(5)
    const scale = (config.scale ?? 1) * (config.manifest.displayScale ?? 1)
    const filterMode =
      config.manifest.filterMode === 'LINEAR'
        ? Phaser.Textures.FilterMode.LINEAR
        : Phaser.Textures.FilterMode.NEAREST
    const newSprites: Phaser.GameObjects.Sprite[] = []

    for (const item of specs) {
      const tex = this.textures.get(item.texKey)
      if (typeof tex.setFilter === 'function') {
        tex.setFilter(filterMode)
      }
      const animKey = `${item.texKey}_anim`
      if (!this.anims.exists(animKey)) {
        const availableFrames = Math.max(0, tex.frameTotal - 2)
        const endFrame = Math.min(Math.max(0, actionDef.frameCount - 1), availableFrames)
        const frames = this.anims.generateFrameNumbers(item.texKey, { start: 0, end: endFrame })
        if (frames.length > 0) {
          this.anims.create({
            key: animKey,
            frames,
            frameRate: actionDef.fps,
            repeat: actionDef.loop ? -1 : 0,
          })
        }
      }
      const sp = this.add
        .sprite(0, 0, item.texKey, 0)
        .setOrigin(config.manifest.footPivot.x, config.manifest.footPivot.y)
        .setScale(scale)
      if (this.anims.exists(animKey)) {
        sp.play(animKey)
      }
      container.add(sp)
      newSprites.push(sp)
    }

    this.actorSpriteContainer = container
    this.actorLayerSprites = newSprites
    this.activeActionKey = actionKey
    this.activeDirection = direction
    this.actor?.setVisible(false)
  }

  private syncSpritePresentation(forceReload = false): void {
    const config = this.spriteConfig
    if (!config || !this.sys?.isActive()) return

    const actionKey = this.resolveDesiredActionKey(config.manifest, config.poseOverride)
    if (!actionKey) {
      this.destroySpriteLayers()
      this.actor?.setVisible(true)
      return
    }
    const actionDef = config.manifest.actions[actionKey]
    if (!actionDef) return

    const resolved = resolveDirectionEntry(actionDef, this.actorFacing)
    if (!resolved) {
      this.destroySpriteLayers()
      this.actor?.setVisible(true)
      return
    }

    if (
      !forceReload &&
      this.activeActionKey === actionKey &&
      this.activeDirection === resolved.direction &&
      this.actorLayerSprites.length > 0
    ) {
      return
    }

    const specs = this.buildLayerSheetSpecs(config.packId, actionKey, resolved.direction, resolved.entry)
    if (specs.length === 0) {
      this.destroySpriteLayers()
      this.actor?.setVisible(true)
      return
    }

    if (specs.every((s) => this.textures.exists(s.texKey))) {
      this.applyLoadedSpriteLayers(this.spriteLoadSeq, actionKey, resolved.direction, actionDef, config, specs)
      return
    }

    if (this.isSpriteLoaderBusy) {
      this.pendingSpriteSync = true
      return
    }

    const loadSeq = this.spriteLoadSeq
    const expectedKeys = new Set(specs.map((s) => s.texKey))
    let failed = false
    this.isSpriteLoaderBusy = true

    for (const item of specs) {
      if (!this.textures.exists(item.texKey)) {
        this.load.spritesheet(item.texKey, item.url, {
          frameWidth: config.manifest.cellSize,
          frameHeight: config.manifest.cellSize,
        })
      }
    }

    const onFileError = (fileObj: { key?: string }): void => {
      if (fileObj.key && expectedKeys.has(fileObj.key)) {
        failed = true
      }
    }
    const onComplete = (): void => {
      this.detachActiveLoaderListeners()
      this.isSpriteLoaderBusy = false
      if (!this.sys?.isActive()) return

      if (!failed && loadSeq === this.spriteLoadSeq && this.spriteConfig) {
        this.applyLoadedSpriteLayers(loadSeq, actionKey, resolved.direction, actionDef, this.spriteConfig, specs)
      } else if (failed && loadSeq === this.spriteLoadSeq) {
        this.destroySpriteLayers()
        this.actor?.setVisible(true)
      }

      if (this.pendingSpriteSync) {
        this.pendingSpriteSync = false
        this.syncSpritePresentation(false)
      }
    }

    this.detachActiveLoaderListeners()
    this.activeLoadErrorHandler = onFileError
    this.activeLoadCompleteHandler = onComplete
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, onFileError)
    this.load.once(Phaser.Loader.Events.COMPLETE, onComplete)
    this.load.start()
  }

  triggerPortal(portalId: string): { readonly ok: boolean; readonly reason?: string } {
    if (!this.bridge) return { ok: false, reason: 'bridge_unready' }
    const outcome = this.bridge.usePortal(portalId)
    if (!outcome.ok) {
      this.publishState(`portal '${portalId}' denied: ${outcome.reason ?? 'locked'}`)
      return outcome
    }
    this.currentZoneId = this.bridge.currentZoneId
    this.waypoints = []
    this.stallFrames = 0
    this.targetMarker?.setVisible(false)
    this.renderCurrentZone()
    this.actor?.setPosition(this.bridge.position.x, this.bridge.position.y)
    this.actorSpriteContainer?.setPosition(this.bridge.position.x, this.bridge.position.y)
    if (this.actorMoving) {
      this.actorMoving = false
      this.syncSpritePresentation(false)
    }
    this.publishState(`entered ${this.currentZoneId}`)
    return outcome
  }

  private publishState(status: string): void {
    if (!this.bridge) return
    const pos = this.bridge.position
    this.statusText?.setText(
      `zone: ${this.currentZoneId} | actor @ (${pos.x}, ${pos.y}) | ${status}`,
    )
    this.onStateChange?.({ zoneId: this.currentZoneId, position: pos, status })
  }

  update(): void {
    if (!this.bridge || !this.actor) return
    if (this.waypoints.length === 0) return
    const prevPos = this.bridge.position
    const next = advancePreviewStep(this.bridge, this.waypoints, this.stallFrames)
    this.waypoints = next.waypoints
    this.stallFrames = next.stallFrames
    this.actor.setPosition(next.position.x, next.position.y)
    this.actorSpriteContainer?.setPosition(next.position.x, next.position.y)

    const dx = next.position.x - prevPos.x
    const dy = next.position.y - prevPos.y
    const nextFacing = velocityToCompassDirection(dx, dy, this.actorFacing)
    const nextMoving = this.waypoints.length > 0 && !next.arrived && !next.blocked
    if (nextFacing !== this.actorFacing || nextMoving !== this.actorMoving) {
      this.actorFacing = nextFacing
      this.actorMoving = nextMoving
      this.syncSpritePresentation(false)
    }

    if (next.arrived || next.blocked) {
      this.targetMarker?.setVisible(false)
    }
    if (next.status !== null) {
      this.publishState(next.status)
    }
  }
}
