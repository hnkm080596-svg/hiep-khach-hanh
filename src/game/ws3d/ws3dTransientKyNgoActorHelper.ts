// Shared 3D Transient Ky Ngo Rig2D NPC Helper (Wave 6A).
// Renders an active per-player KyNgoActiveSpawn as a live 3D Rig2D NPC with a golden-jade "Ky Ngo"
// nameplate and interactiveKind: 'encounterSpot' raycast hit box; disappears immediately when consumed.

import * as THREE from 'three'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import {
  encodeKyNgoEncounterTargetId,
  type KyNgoActiveSpawn,
  type KyNgoNpcPose,
  type KyNgoStepDef,
} from '@/core/ky-ngo/KyNgoContracts'
import {
  applyFallbackSpriteVisuals,
  createActorBinding,
  disposeActorBinding,
  stepActorSpriteSheet,
  type ActorSharedAssets,
  type ActorVisualBinding,
} from './ws3dActorUi'
import type { Ws3dAssetCache } from './ws3dAssets'
import { registerHoverHighlightTarget } from './ws3dHoverHighlight'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import type { Ws3dRig2dPool } from './ws3dRig2dRenderer'
import type { Ws3dRig2dSheetRenderer } from './ws3dRig2dSheetRenderer'

export interface TransientKyNgoSpawnVisualInput {
  readonly spawn: KyNgoActiveSpawn
  readonly step: KyNgoStepDef
}

interface TransientKyNgoActorEntry {
  readonly spawnId: string
  readonly stepId: string
  readonly targetId: string
  readonly packId: string
  readonly npcPose: KyNgoNpcPose
  readonly coreX: number
  readonly coreY: number
  readonly binding: ActorVisualBinding
  facing: CompassDirection
  engaged: boolean
}

function paintKyNgoNamePlate(
  canvas: HTMLCanvasElement | null,
  texture: THREE.Texture,
  badgeText: string,
  npcName: string,
): void {
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) return
  const badge = badgeText.normalize('NFC')
  const name = npcName.normalize('NFC')
  const maxTextW = Math.max(80, canvas.width - 16)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  // Subtle golden-jade pill plaque behind badge.
  const pillW = 104
  const pillH = 22
  const pillX = (canvas.width - pillW) * 0.5
  const pillY = 4
  ctx.fillStyle = 'rgba(18, 42, 34, 0.88)'
  ctx.strokeStyle = '#e8c46a'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.roundRect(pillX, pillY, pillW, pillH, 6)
  ctx.fill()
  ctx.stroke()

  ctx.font = 'bold 13px "PC Paper Serif", serif'
  ctx.fillStyle = '#f5d98a'
  ctx.fillText(badge, canvas.width * 0.5, pillY + pillH * 0.5 + 0.5, pillW - 10)

  ctx.font = 'bold 18px "PC Paper Serif", serif'
  ctx.lineWidth = 5
  ctx.strokeStyle = 'rgba(10, 12, 14, 0.94)'
  ctx.strokeText(name, canvas.width * 0.5, 44, maxTextW)
  ctx.fillStyle = '#a8f0cf'
  ctx.fillText(name, canvas.width * 0.5, 44, maxTextW)
  texture.needsUpdate = true
}

function resolveFacingTowardHero(npcPos: THREE.Vector3, heroPos: THREE.Vector3): CompassDirection {
  const dx = heroPos.x - npcPos.x
  const dz = heroPos.z - npcPos.z
  if (Math.hypot(dx, dz) < 0.1) return 'south'
  if (Math.abs(dx) > Math.abs(dz)) return dx >= 0 ? 'east' : 'west'
  return dz >= 0 ? 'south' : 'north'
}

export class Ws3dTransientKyNgoActorController {
  private entry: TransientKyNgoActorEntry | null = null
  private lastSig = ''

  constructor(
    private readonly root: THREE.Group,
    private readonly sharedAssets: ActorSharedAssets,
    private readonly assetCache: Ws3dAssetCache,
    private readonly rig2dPool: Ws3dRig2dPool,
    private readonly sheetRenderer: Ws3dRig2dSheetRenderer,
    private readonly translate?: (k: string, p?: Record<string, unknown>) => string,
  ) {}

  private resolveNameplateStrings(input: TransientKyNgoSpawnVisualInput): {
    readonly badge: string
    readonly name: string
  } {
    const fallbackBadge = 'K\u1ef3 Ng\u1ed9'
    const fallbackVeiled = 'K\u1ef3 Nh\u00e2n B\u00ed \u1ea8n'
    const rawBadge = this.translate ? this.translate('kyNgo.worldBadge') : fallbackBadge
    const badge = !rawBadge || rawBadge === 'kyNgo.worldBadge' ? fallbackBadge : rawBadge
    if (!input.spawn.engaged) {
      const veiled = this.translate ? this.translate('kyNgo.ui.veiledStrangerNameplate') : fallbackVeiled
      const name =
        !veiled || veiled === 'kyNgo.ui.veiledStrangerNameplate' ? fallbackVeiled : veiled
      return { badge, name }
    }
    const rawName = this.translate ? this.translate(input.step.npcNameKey) : input.step.npcNameKey
    return { badge, name: rawName }
  }

  public syncSpawn(
    input: TransientKyNgoSpawnVisualInput | null,
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
    preloadActorFallback: (binding: ActorVisualBinding, packId: string) => Promise<void>,
    onInteractiveChanged: () => void,
  ): void {
    const resolvedPose: KyNgoNpcPose = input?.step.npcPose ?? 'idle'
    const nextSig = input
      ? `${input.spawn.spawnId}:${input.spawn.stepId}:${input.spawn.zoneId}:${Math.round(input.spawn.position.x)}:${Math.round(input.spawn.position.y)}:${input.step.npcPackId}:${resolvedPose}`
      : ''
    const engaged = Boolean(input?.spawn.engaged)
    if (nextSig === this.lastSig) {
      if (input && this.entry && this.entry.engaged !== engaged) {
        this.entry.engaged = engaged
        const { badge, name } = this.resolveNameplateStrings(input)
        paintKyNgoNamePlate(this.entry.binding.labelCanvas, this.entry.binding.labelTex, badge, name)
      }
      return
    }
    this.lastSig = nextSig
    this.clearEntry()
    if (!input) {
      onInteractiveChanged()
      return
    }
    const targetId = encodeKyNgoEncounterTargetId(input.spawn.stepId)
    const slotId = `ky_ngo_${input.spawn.stepId}`
    const binding = createActorBinding(slotId, this.sharedAssets, null, 2.75)
    binding.requestedPackId = input.step.npcPackId
    binding.hitMesh.userData = {
      interactiveKind: 'encounterSpot',
      targetId,
      ws3dHideInReflection: true,
    }
    registerHoverHighlightTarget(binding.hitMesh, binding.group)

    const pos = coordMapper.coreToWorldXZ(input.spawn.position.x, input.spawn.position.y)
    binding.group.position.set(pos.wx, groundHeightFn(pos.wx, pos.wz), pos.wz)
    const { badge, name } = this.resolveNameplateStrings(input)
    paintKyNgoNamePlate(binding.labelCanvas, binding.labelTex, badge, name)
    this.root.add(binding.group)
    this.entry = {
      spawnId: input.spawn.spawnId,
      stepId: input.spawn.stepId,
      targetId,
      packId: input.step.npcPackId,
      npcPose: resolvedPose,
      coreX: input.spawn.position.x,
      coreY: input.spawn.position.y,
      binding,
      facing: 'south',
      engaged,
    }
    void preloadActorFallback(binding, input.step.npcPackId)
    onInteractiveChanged()
  }

  public reproject(
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
  ): void {
    if (!this.entry) return
    const pos = coordMapper.coreToWorldXZ(this.entry.coreX, this.entry.coreY)
    this.entry.binding.group.position.set(pos.wx, groundHeightFn(pos.wx, pos.wz), pos.wz)
  }

  public step(input: {
    readonly elapsedSec: number
    readonly heroPos: THREE.Vector3
    readonly isDisposed: () => boolean
    readonly stepRig: (
      slotId: string,
      packId: string,
      binding: ActorVisualBinding,
      pose: KyNgoNpcPose,
      facing: CompassDirection,
      seedId: string,
    ) => boolean
  }): void {
    const e = this.entry
    if (!e) return
    e.binding.group.visible = true
    e.binding.group.matrixWorldAutoUpdate = true
    e.facing = resolveFacingTowardHero(e.binding.group.position, input.heroPos)
    const slotId = `ky_ngo_${e.stepId}`
    const ok = input.stepRig(slotId, e.packId, e.binding, e.npcPose, e.facing, e.spawnId)
    if (!ok) {
      stepActorSpriteSheet(
        this.assetCache,
        e.binding,
        e.npcPose,
        e.facing,
        input.elapsedSec,
        input.isDisposed,
        () => applyFallbackSpriteVisuals(e.binding, true, false, 0, true),
      )
      applyFallbackSpriteVisuals(e.binding, true, false, 0, true)
    }
    e.binding.labelMesh.visible = true
  }

  public getInteractiveMesh(): THREE.Mesh | null {
    return this.entry?.binding.hitMesh ?? null
  }

  public getKeepPackId(): string | null {
    return this.entry?.packId ?? null
  }

  public getDiagnostic(): {
    readonly active: boolean
    readonly spawnId: string | null
    readonly stepId: string | null
    readonly packId: string | null
    readonly npcPose: KyNgoNpcPose | null
    readonly targetId: string | null
  } {
    const e = this.entry
    return {
      active: Boolean(e),
      spawnId: e?.spawnId ?? null,
      stepId: e?.stepId ?? null,
      packId: e?.packId ?? null,
      npcPose: e?.npcPose ?? null,
      targetId: e?.targetId ?? null,
    }
  }

  public clearEntry(): void {
    if (!this.entry) return
    const slotId = `ky_ngo_${this.entry.stepId}`
    this.rig2dPool.disposeSlot(slotId)
    this.sheetRenderer.disposeSlot(slotId)
    disposeActorBinding(this.entry.binding)
    this.entry = null
  }

  public dispose(): void {
    this.lastSig = ''
    this.clearEntry()
  }
}
