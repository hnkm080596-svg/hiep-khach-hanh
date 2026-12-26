// Living Gia Hung town vendors and Shaolin/Wudang animated training disciples controller.

import * as THREE from 'three'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import {
  evaluateSectDiscipleSchedule,
  evaluateTownVendorSchedule,
  resolveEffectiveScheduleState,
  type EffectiveScheduleState,
} from '@/core/world/WorldScheduleSystem'
import { createActorBinding, disposeActorBinding, type ActorSharedAssets, type ActorVisualBinding } from './ws3dActorUi'
import type { Ws3dRig2dAssetStore } from './ws3dRig2dLoader'
import type { Ws3dRig2dSheetRenderer } from './ws3dRig2dSheetRenderer'
import {
  getSectCrowdKeepPackIds,
  getSectDisciplesForZone,
  type SectDiscipleSpec,
} from './ws3dSectCrowdData'
import {
  GIA_HUNG_PEDESTRIAN_ROUTES,
  GIA_HUNG_STALL_VENDORS,
  LAC_DUONG_STALL_VENDORS,
  ORDINARY_CITIZEN_PACK_IDS,
  THANH_PHONG_VILLAGERS,
  resolveVendorDuskPosition,
  type TownVendorSpec,
} from './ws3dTownCrowdData'

const GIA_HUNG_ZONE_ID = 'town_gia_hung'
const STARTER_ZONE_ID = 'zone_starter_courtyard'
const LAC_DUONG_TOWN_ID = 'town_lac_duong'
const CROWD_RENDER_RADIUS_M = 42
const DISCIPLE_RENDER_RADIUS_M = 52
const VENDOR_CRY_RADIUS_M = 24
const CRY_DURATION_SEC = 3.2
const CRY_FADE_IN_SEC = 0.35
const CRY_FADE_OUT_SEC = 0.50
const VENDOR_LABEL_BASE_Y = 2.48

interface VendorRuntime {
  readonly spec: TownVendorSpec
  readonly binding: ActorVisualBinding
  lastCryText: string
  pose: 'idle' | 'talk' | 'walk'
}

interface DiscipleRuntime {
  readonly spec: SectDiscipleSpec
  readonly binding: ActorVisualBinding
  pose: 'drill_martial' | 'idle'
}

export interface TownCrowdDiagnosticSnapshot {
  readonly zoneId: string
  readonly vendorCount: number
  readonly pedestrianCount: number
  readonly visibleVendors: number
  readonly visiblePedestrians: number
  readonly discipleCount: number
  readonly visibleDisciples: number
  readonly disciples: readonly {
    readonly id: string
    readonly visible: boolean
    readonly pose: 'drill_martial' | 'idle'
    readonly wx: number
    readonly wz: number
  }[]
  readonly vendors: readonly {
    readonly id: string
    readonly visible: boolean
    readonly pose: 'idle' | 'talk' | 'walk'
    readonly wx: number
    readonly wz: number
  }[]
  readonly activeCries: readonly { readonly id: string; readonly text: string; readonly alpha: number }[]
  readonly pedestrians: readonly {
    readonly id: string
    readonly packId: string
    readonly wx: number
    readonly wz: number
    readonly pose: 'walk' | 'idle'
    readonly facing: CompassDirection
    readonly paused: boolean
  }[]
}

function wrapTwoLines(ctx: CanvasRenderingContext2D, text: string, maxWidthPx: number): string[] {
  if (ctx.measureText(text).width <= maxWidthPx) return [text]
  const words = text.split(' ')
  if (words.length <= 1) return [text]
  const mid = Math.ceil(words.length / 2)
  let bestSplit = mid
  let bestDiff = Infinity
  for (let i = 1; i < words.length; i += 1) {
    const a = words.slice(0, i).join(' ')
    const b = words.slice(i).join(' ')
    const diff = Math.abs(ctx.measureText(a).width - ctx.measureText(b).width)
    if (diff < bestDiff) { bestDiff = diff; bestSplit = i }
  }
  return [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')]
}

function drawRoundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function paintVendorCryCanvas(canvas: HTMLCanvasElement | null, tex: THREE.Texture, text: string): void {
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const normalized = text.normalize('NFC')
  const w = canvas.width
  const h = canvas.height
  ctx.clearRect(0, 0, w, h)
  ctx.font = '600 15px "PC Paper Serif", serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const lines = wrapTwoLines(ctx, normalized, w - 42)
  const pillW = Math.min(w - 10, Math.max(116, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 26))
  const pillH = lines.length > 1 ? 44 : 30
  const px = (w - pillW) * 0.5
  const py = Math.max(6, h - pillH - 14)
  drawRoundedRectPath(ctx, px, py, pillW, pillH, 8)
  ctx.fillStyle = 'rgba(248, 240, 220, 0.90)'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(116, 88, 52, 0.78)'
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(w * 0.5 - 5, py + pillH - 1)
  ctx.lineTo(w * 0.5, py + pillH + 6)
  ctx.lineTo(w * 0.5 + 5, py + pillH - 1)
  ctx.closePath()
  ctx.fillStyle = 'rgba(248, 240, 220, 0.90)'
  ctx.fill()

  ctx.fillStyle = '#2a2117'
  const maxTextW = Math.max(64, pillW - 14)
  if (lines.length === 1) {
    ctx.fillText(lines[0]!, w * 0.5, py + pillH * 0.5 + 1, maxTextW)
  } else {
    ctx.fillText(lines[0]!, w * 0.5, py + 14, maxTextW)
    ctx.fillText(lines[1]!, w * 0.5, py + 31, maxTextW)
  }
  tex.needsUpdate = true
}

export function localGreeting(id: string, state: Pick<EffectiveScheduleState, 'activeWeather' | 'isDuskDeparture'>): string {
  if (state.isDuskDeparture) return 'dusk'
  if (state.activeWeather === 'rain' && (id.includes('produce') || id.includes('herb'))) return 'rain'
  return id.startsWith('villager_') ? 'village' : 'stall'
}

function computeCryState(spec: TownVendorSpec, elapsedSec: number): { readonly cryText: string | null; readonly fadeAlpha: number } {
  const interval = Math.max(CRY_DURATION_SEC + 1, spec.cryIntervalSec)
  const shifted = Math.max(0, elapsedSec + spec.cryPhaseSec)
  const cycleIdx = Math.floor(shifted / interval)
  const localT = shifted - cycleIdx * interval
  if (localT >= CRY_DURATION_SEC) return { cryText: null, fadeAlpha: 0 }
  let alpha = 1
  if (localT < CRY_FADE_IN_SEC) alpha = localT / CRY_FADE_IN_SEC
  else if (localT > CRY_DURATION_SEC - CRY_FADE_OUT_SEC) alpha = (CRY_DURATION_SEC - localT) / CRY_FADE_OUT_SEC
  const clampedAlpha = Math.max(0, Math.min(1, alpha))
  return { cryText: spec.cries[cycleIdx % spec.cries.length]!, fadeAlpha: clampedAlpha }
}

export class Ws3dTownCrowdController {
  private readonly vendors: VendorRuntime[] = []
  private readonly disciples: DiscipleRuntime[] = []
  private activeZoneId = ''
  private duskDepartStartSec: number | null = null
  private disposed = false

  constructor(
    private readonly root: THREE.Group,
    private readonly sharedAssets: ActorSharedAssets,
    private readonly rig2dStore: Ws3dRig2dAssetStore,
    private readonly sheetRenderer: Ws3dRig2dSheetRenderer,
    private groundHeightFn: (wx: number, wz: number) => number,
    private readonly translate?: (key: string) => string,
  ) {}

  public invalidateLabelsForFontLoad(): void {
    for (const v of this.vendors) v.lastCryText = ''
  }

  public setGroundHeightResolver(fn: (wx: number, wz: number) => number): void {
    this.groundHeightFn = fn
    for (const v of this.vendors) v.binding.group.position.set(v.spec.wx, fn(v.spec.wx, v.spec.wz), v.spec.wz)
    for (const d of this.disciples) d.binding.group.position.set(d.spec.wx, fn(d.spec.wx, d.spec.wz), d.spec.wz)
  }

  public setZone(zoneId: string): void {
    if (this.disposed || zoneId === this.activeZoneId) return
    this.clear()
    this.activeZoneId = zoneId
    if (zoneId === GIA_HUNG_ZONE_ID || zoneId === STARTER_ZONE_ID || zoneId === LAC_DUONG_TOWN_ID) {
      const specs =
        zoneId === GIA_HUNG_ZONE_ID
          ? GIA_HUNG_STALL_VENDORS
          : zoneId === STARTER_ZONE_ID
            ? THANH_PHONG_VILLAGERS
            : LAC_DUONG_STALL_VENDORS
      for (const spec of specs) {
        const binding = createActorBinding(spec.id, this.sharedAssets, null, VENDOR_LABEL_BASE_Y)
        binding.requestedPackId = spec.packId
        binding.labelMesh.scale.set(0.84, 0.84, 1)
        binding.labelMesh.visible = false
        binding.group.position.set(spec.wx, this.groundHeightFn(spec.wx, spec.wz), spec.wz)
        this.root.add(binding.group)
        this.vendors.push({ spec, binding, lastCryText: '', pose: 'idle' })
      }
      return
    }
    for (const spec of getSectDisciplesForZone(zoneId)) {
      const binding = createActorBinding(spec.id, this.sharedAssets, null, VENDOR_LABEL_BASE_Y)
      binding.requestedPackId = spec.packId
      binding.labelMesh.visible = false
      binding.group.position.set(spec.wx, this.groundHeightFn(spec.wx, spec.wz), spec.wz)
      this.root.add(binding.group)
      this.disciples.push({ spec, binding, pose: spec.pose })
    }
  }

  public getKeepPackIds(): readonly string[] {
    if (
      this.activeZoneId === GIA_HUNG_ZONE_ID ||
      this.activeZoneId === STARTER_ZONE_ID ||
      this.activeZoneId === LAC_DUONG_TOWN_ID
    ) {
      return ORDINARY_CITIZEN_PACK_IDS
    }
    return getSectCrowdKeepPackIds(this.activeZoneId)
  }

  private stepSheetActor(
    slotId: string, packId: string, binding: ActorVisualBinding, pose: string,
    facing: CompassDirection, camYawRad: number, dtSec: number,
    hasRenderer: boolean, seedId: string,
  ): void {
    const kind = this.rig2dStore.getActorKindSync(packId)
    if (kind === null) { if (hasRenderer) void this.rig2dStore.loadActorOrSheet(packId); return }
    if (kind !== 'sheet') return
    this.sheetRenderer.stepActor({
      id: slotId, packId, binding, pose, facing, aimAngleRad: null, camYawRad,
      dtSec, visible: true, alive: true, npcPhaseSeedId: seedId,
    })
  }

  private syncVendorCryLabel(
    v: VendorRuntime,
    mode: 'stall' | 'dusk_depart' | 'retired',
    cry: { readonly cryText: string | null; readonly fadeAlpha: number },
    camYawRad: number,
  ): void {
    const showCry = mode !== 'retired' && Boolean(cry.cryText) && cry.fadeAlpha > 0.02
    if (!showCry || !cry.cryText) {
      v.binding.labelMesh.visible = false
      return
    }
    if (v.lastCryText !== cry.cryText) {
      v.lastCryText = cry.cryText
      paintVendorCryCanvas(v.binding.labelCanvas, v.binding.labelTex, cry.cryText)
    }
    v.binding.labelMesh.visible = true
    v.binding.labelMesh.rotation.y = camYawRad
    v.binding.labelMesh.position.y = VENDOR_LABEL_BASE_Y + (1 - cry.fadeAlpha) * 0.06
    ;(v.binding.labelMesh.material as THREE.MeshBasicMaterial).opacity = cry.fadeAlpha * 0.92
  }

  private updateVendors(
    elapsedSec: number,
    dtSec: number,
    camYawRad: number,
    heroPos: THREE.Vector3,
    hasRenderer: boolean,
    scheduleState: EffectiveScheduleState,
  ): void {
    if (!scheduleState.isDuskDeparture) this.duskDepartStartSec = null
    else if (this.duskDepartStartSec === null) this.duskDepartStartSec = elapsedSec

    for (let idx = 0; idx < this.vendors.length; idx += 1) {
      const v = this.vendors[idx]!
      const departRaw =
        this.duskDepartStartSec === null
          ? 0
          : (elapsedSec - this.duskDepartStartSec - (idx % 3) * 0.22) / 3.0
      const cry =
        !hasRenderer || v.binding.group.position.distanceTo(heroPos) <= VENDOR_CRY_RADIUS_M
          ? computeCryState(v.spec, elapsedSec)
          : { cryText: null, fadeAlpha: 0 }
      const decision = evaluateTownVendorSchedule(scheduleState, Math.max(0, departRaw), cry.cryText ? 'talk' : 'idle')
      const pos = decision.mode === 'dusk_depart'
        ? resolveVendorDuskPosition(v.spec, decision.duskWalkProgress01)
        : { wx: v.spec.wx, wz: v.spec.wz, facing: v.spec.facing }
      v.binding.group.position.set(pos.wx, this.groundHeightFn(pos.wx, pos.wz), pos.wz)

      const show = decision.visible && (!hasRenderer || v.binding.group.position.distanceTo(heroPos) <= CROWD_RENDER_RADIUS_M)
      if (!show) {
        this.sheetRenderer.hideSlot(v.spec.id)
        v.binding.group.visible = false
        v.binding.labelMesh.visible = false
        v.binding.group.matrixWorldAutoUpdate = false
        continue
      }
      v.binding.group.visible = true
      v.binding.group.matrixWorldAutoUpdate = true
      v.pose = decision.clip
      const near = hasRenderer && v.binding.group.position.distanceTo(heroPos) < 3
      const greeting = near && this.translate && decision.mode !== 'retired'
        ? this.translate('npc.dialogue.' + localGreeting(v.spec.id, scheduleState))
        : null
      this.syncVendorCryLabel(v, decision.mode, greeting ? { cryText: greeting, fadeAlpha: 1 } : decision.mode === 'stall' ? cry : { cryText: null, fadeAlpha: 0 }, camYawRad)
      const facing: CompassDirection = pos.facing
      this.stepSheetActor(v.spec.id, v.spec.packId, v.binding, v.pose, facing, camYawRad, dtSec, hasRenderer, v.spec.id)
    }
  }

  private updateDisciples(
    dtSec: number,
    camYawRad: number,
    heroPos: THREE.Vector3,
    hasRenderer: boolean,
    scheduleState: EffectiveScheduleState,
  ): void {
    for (const d of this.disciples) {
      const decision = evaluateSectDiscipleSchedule(this.activeZoneId, d.spec.id, scheduleState)
      const wx = decision.guardAnchor ? decision.guardAnchor.guardWx : d.spec.wx
      const wz = decision.guardAnchor ? decision.guardAnchor.guardWz : d.spec.wz
      d.binding.group.position.set(wx, this.groundHeightFn(wx, wz), wz)
      d.pose = decision.clip

      const dist = d.binding.group.position.distanceTo(heroPos)
      const show = decision.visible && (!hasRenderer || dist <= DISCIPLE_RENDER_RADIUS_M)
      if (!show) {
        this.sheetRenderer.hideSlot(d.spec.id)
        d.binding.group.visible = false
        d.binding.labelMesh.visible = false
        d.binding.group.matrixWorldAutoUpdate = false
        continue
      }
      d.binding.group.visible = true
      d.binding.group.matrixWorldAutoUpdate = true
      d.binding.labelMesh.visible = false
      const facing: CompassDirection = decision.guardAnchor ? 'south' : d.spec.facing
      this.stepSheetActor(
        d.spec.id,
        d.spec.packId,
        d.binding,
        d.pose,
        facing,
        camYawRad,
        dtSec,
        hasRenderer,
        d.spec.phaseSeedId,
      )
    }
  }

  public update(
    elapsedSec: number,
    dtSec: number,
    camYawRad: number,
    heroPos: THREE.Vector3,
    hasRenderer: boolean,
    scheduleState?: EffectiveScheduleState,
  ): void {
    if (this.disposed || (this.vendors.length === 0 && this.disciples.length === 0)) return
    const effective = scheduleState ?? resolveEffectiveScheduleState({ worldTimeOfDay01: 0.25 })
    if (this.vendors.length > 0) this.updateVendors(elapsedSec, dtSec, camYawRad, heroPos, hasRenderer, effective)
    if (this.disciples.length > 0) this.updateDisciples(dtSec, camYawRad, heroPos, hasRenderer, effective)
  }

  public getDiagnostic(): TownCrowdDiagnosticSnapshot {
    const activeCries = this.vendors
      .filter((v) => v.binding.labelMesh.visible && v.lastCryText.length > 0)
      .map((v) => ({ id: v.spec.id, text: v.lastCryText, alpha: (v.binding.labelMesh.material as THREE.MeshBasicMaterial).opacity }))
    return {
      zoneId: this.activeZoneId,
      vendorCount: this.vendors.length,
      pedestrianCount: GIA_HUNG_PEDESTRIAN_ROUTES.length,
      visibleVendors: this.vendors.filter((v) => v.binding.group.visible).length,
      visiblePedestrians: 0,
      discipleCount: this.disciples.length,
      visibleDisciples: this.disciples.filter((d) => d.binding.group.visible).length,
      disciples: this.disciples.map((d) => ({
        id: d.spec.id,
        visible: d.binding.group.visible,
        pose: d.pose,
        wx: d.binding.group.position.x,
        wz: d.binding.group.position.z,
      })),
      vendors: this.vendors.map((v) => ({
        id: v.spec.id,
        visible: v.binding.group.visible,
        pose: v.pose,
        wx: v.binding.group.position.x,
        wz: v.binding.group.position.z,
      })),
      activeCries,
      pedestrians: [],
    }
  }

  public clear(): void {
    for (const v of this.vendors) { this.sheetRenderer.disposeSlot(v.spec.id); disposeActorBinding(v.binding) }
    for (const d of this.disciples) { this.sheetRenderer.disposeSlot(d.spec.id); disposeActorBinding(d.binding) }
    this.vendors.length = 0
    this.disciples.length = 0
    this.activeZoneId = ''
    this.duskDepartStartSec = null
  }

  public dispose(): void { this.disposed = true; this.clear() }
}
