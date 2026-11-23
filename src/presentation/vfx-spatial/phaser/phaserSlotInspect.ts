// WeakMap ownership registries and Phaser 4 Transformer RenderNode slot inspection.

import type {
  Phaser4AffineQuadController,
  PhaserQuadRenderableGameObjectLike,
  PhaserQuadTransformerNodeLike,
  PhaserTransformerSlotClassification,
  PhaserTransformerSlotInspection,
  SpatialPoolState,
} from './phaserTypes'

export interface TargetOwnershipRecord {
  readonly controller: Phaser4AffineQuadController
  readonly generation: number
  readonly customNode: PhaserQuadTransformerNodeLike
  readonly priorTransformerToRestore: unknown
  readonly hadPriorSlotKey: boolean
  readonly detachForSupersession: () => void
}

export interface SpatialPoolLifecycleRecord {
  state: SpatialPoolState
  releaseCount: number
  reinitializeCount: number
}

export const attachedControllers = new WeakMap<object, Phaser4AffineQuadController>()
export const targetOwnershipRecords = new WeakMap<object, TargetOwnershipRecord>()
export const targetGenerationCounters = new WeakMap<object, number>()
export const observedRoleBindings = new WeakMap<object, unknown>()
const interceptedSetRenderNodeRoleTargets = new WeakSet<object>()
export const vfxSpatialTransformerNodes = new WeakSet<object>()
const originalDefaultTransformers = new WeakMap<object, unknown>()
export const spatialPoolStateMap = new WeakMap<object, SpatialPoolLifecycleRecord>()

export function supportsPhaser4AffineQuadRenderNode(
  target: unknown,
): target is PhaserQuadRenderableGameObjectLike {
  if (!target || typeof target !== 'object') return false
  const obj = target as PhaserQuadRenderableGameObjectLike
  return (
    typeof obj.setRenderNodeRole === 'function' ||
    obj.customRenderNodes !== undefined ||
    obj.defaultRenderNodes !== undefined
  )
}

export function installSetRenderNodeRoleObserver(targetObj: PhaserQuadRenderableGameObjectLike): void {
  if (
    typeof targetObj.setRenderNodeRole !== 'function' ||
    interceptedSetRenderNodeRoleTargets.has(targetObj)
  ) {
    return
  }
  const originalSetRenderNodeRole = targetObj.setRenderNodeRole
  interceptedSetRenderNodeRoleTargets.add(targetObj)
  targetObj.setRenderNodeRole = function (
    this: PhaserQuadRenderableGameObjectLike,
    role: string,
    renderNode: unknown,
    ...rest: unknown[]
  ): unknown {
    const result = (
      originalSetRenderNodeRole as (
        this: PhaserQuadRenderableGameObjectLike,
        r: string,
        n: unknown,
        ...args: unknown[]
      ) => unknown
    ).call(this, role, renderNode, ...rest)
    if (role === 'Transformer') {
      const actualFromMap = this.customRenderNodes?.Transformer
      observedRoleBindings.set(this, actualFromMap !== undefined ? actualFromMap : renderNode)
    }
    return result
  }
}

export function inspectPhaserTransformerSlot(target: unknown): PhaserTransformerSlotInspection {
  if (!target || typeof target !== 'object') {
    return {
      classification: 'empty_slot',
      slotObservable: false,
      currentSlotNode: undefined,
      defaultTransformerNode: undefined,
      isOwnedByActiveVfxController: false,
    }
  }
  const obj = target as PhaserQuadRenderableGameObjectLike
  const liveDefaultNode = obj.defaultRenderNodes?.Transformer
  if (liveDefaultNode !== undefined && !originalDefaultTransformers.has(obj)) {
    originalDefaultTransformers.set(obj, liveDefaultNode)
  }
  const recordedDefaultNode = originalDefaultTransformers.get(obj)
  const defaultTransformerNode = liveDefaultNode ?? recordedDefaultNode

  const hasCustomMap = Boolean(obj.customRenderNodes && typeof obj.customRenderNodes === 'object')
  const slotObservable = hasCustomMap || observedRoleBindings.has(obj)
  const currentSlotNode = hasCustomMap
    ? obj.customRenderNodes?.Transformer
    : observedRoleBindings.get(obj)

  const record = targetOwnershipRecords.get(obj)
  const registeredVfxController =
    record && record.controller.isInternallyRegistered() ? record.controller : undefined

  let classification: PhaserTransformerSlotClassification = 'external_custom_transformer'
  if (currentSlotNode === undefined || currentSlotNode === null) {
    classification = 'empty_slot'
  } else if (typeof currentSlotNode === 'object' && vfxSpatialTransformerNodes.has(currentSlotNode)) {
    classification = 'vfx_spatial_transformer'
  } else if (currentSlotNode === liveDefaultNode || currentSlotNode === recordedDefaultNode) {
    classification = 'default_transformer'
  }

  const isOwnedByActiveVfxController = Boolean(
    record && registeredVfxController && (!slotObservable || currentSlotNode === record.customNode),
  )

  return {
    classification,
    slotObservable,
    currentSlotNode,
    defaultTransformerNode,
    registeredVfxController,
    isOwnedByActiveVfxController,
  }
}
