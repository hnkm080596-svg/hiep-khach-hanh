// Attachment entrypoint for Phaser 4 custom Transformer RenderNode controllers.

import type { ReadonlyAffine2D } from '../types/spatialTypes'
import { inspectPhaserGameObjectLifecycle } from './phaserLifecycle'
import { AffineQuadControllerImpl, type BaseTransformerDelegate } from './phaserQuadImpl'
import { isValidFiniteAffine2D } from './phaserQuadEval'
import {
  inspectPhaserTransformerSlot,
  installSetRenderNodeRoleObserver,
  spatialPoolStateMap,
  supportsPhaser4AffineQuadRenderNode,
  targetGenerationCounters,
  targetOwnershipRecords,
} from './phaserSlotInspect'
import type {
  Phaser4AffineQuadController,
  PhaserQuadRenderableGameObjectLike,
  PhaserTransformerSlotInspection,
} from './phaserTypes'

export interface AttachTransformerOptions {
  readonly requireRenderNodeCapability?: boolean
  readonly forceNewController?: boolean
  readonly throwOnDetachedMutation?: boolean
  readonly allowExternalTakeover?: boolean
  readonly restorePolicy?: 'restore_previous' | 'default_transformer'
}

function preflightAttachTarget(
  gameObject: PhaserQuadRenderableGameObjectLike,
  initialMatrix: ReadonlyAffine2D | undefined,
  options?: AttachTransformerOptions,
): void {
  if (options?.requireRenderNodeCapability && !supportsPhaser4AffineQuadRenderNode(gameObject)) {
    throw new Error('Target GameObject does not support Phaser 4 RenderNodes.')
  }
  const liveness = inspectPhaserGameObjectLifecycle(gameObject)
  if (!liveness.canAttach || liveness.isDestroyed) {
    throw new Error(`Cannot attach controller to ${liveness.status}: ${liveness.reason ?? 'invalid'}`)
  }
  if (initialMatrix !== undefined && !isValidFiniteAffine2D(initialMatrix)) {
    throw new Error('Cannot attach controller: initialMatrix contains non-finite values.')
  }
  const slotInspection = inspectPhaserTransformerSlot(gameObject)
  if (
    slotInspection.classification === 'external_custom_transformer' &&
    !options?.allowExternalTakeover
  ) {
    targetOwnershipRecords.get(gameObject)?.controller.getRenderNodeOwnershipState()
    throw new Error('Transformer RenderNode slot is owned by an external custom RenderNode.')
  }
}

function reuseRegisteredController(
  gameObject: PhaserQuadRenderableGameObjectLike,
  controller: Phaser4AffineQuadController,
  initialMatrix: ReadonlyAffine2D | undefined,
  allowExternalTakeover: boolean,
): Phaser4AffineQuadController {
  if (!controller.isRenderNodeBound()) {
    const rebindRes = controller.rebindRenderNode({ allowExternalTakeover })
    if (!rebindRes.ok || !controller.isAttached()) {
      throw new Error(`Cannot reuse controller: rebind failed (${rebindRes.status}).`)
    }
  }
  if (initialMatrix) {
    const setRes = controller.setAffine2D(initialMatrix)
    if (!setRes.ok || !controller.isAttached()) {
      throw new Error(`Cannot reuse controller: setAffine2D failed (${setRes.status}).`)
    }
  }
  const poolRec = spatialPoolStateMap.get(gameObject)
  if (poolRec && poolRec.state !== 'not_pooled') poolRec.state = 'not_pooled'
  return controller
}

function resolvePriorTransformer(
  slotInspection: PhaserTransformerSlotInspection,
  hasInheritedPrior: boolean,
  inheritedPrior: unknown,
  restorePolicy?: 'restore_previous' | 'default_transformer',
): unknown {
  if (restorePolicy === 'default_transformer') return slotInspection.defaultTransformerNode
  if (hasInheritedPrior) return inheritedPrior
  return slotInspection.classification === 'external_custom_transformer'
    ? slotInspection.currentSlotNode
    : slotInspection.defaultTransformerNode
}

export function attachPhaser4AffineQuadTransformer(
  gameObject: PhaserQuadRenderableGameObjectLike,
  initialMatrix?: ReadonlyAffine2D,
  options?: AttachTransformerOptions,
): Phaser4AffineQuadController {
  preflightAttachTarget(gameObject, initialMatrix, options)
  const slotInspection = inspectPhaserTransformerSlot(gameObject)
  installSetRenderNodeRoleObserver(gameObject)

  const existingRecord = targetOwnershipRecords.get(gameObject)
  let inheritedPrior: unknown = undefined
  let hasInheritedPrior = false
  if (existingRecord && existingRecord.controller.isInternallyRegistered()) {
    if (!options?.forceNewController) {
      return reuseRegisteredController(
        gameObject,
        existingRecord.controller,
        initialMatrix,
        Boolean(options?.allowExternalTakeover),
      )
    }
    inheritedPrior = existingRecord.priorTransformerToRestore
    hasInheritedPrior = true
    existingRecord.detachForSupersession()
  }

  const controllerGeneration = (targetGenerationCounters.get(gameObject) ?? 0) + 1
  targetGenerationCounters.set(gameObject, controllerGeneration)

  const defaultTransformerRef = slotInspection.defaultTransformerNode as
    | BaseTransformerDelegate
    | undefined
  const priorTransformerToRestore = resolvePriorTransformer(
    slotInspection,
    hasInheritedPrior,
    inheritedPrior,
    options?.restorePolicy,
  )
  const hadPriorSlotKey = Boolean(
    gameObject.customRenderNodes && 'Transformer' in gameObject.customRenderNodes,
  )
  const baseTransformer = (defaultTransformerRef ??
    (slotInspection.classification === 'external_custom_transformer'
      ? slotInspection.currentSlotNode
      : undefined)) as BaseTransformerDelegate | undefined

  const impl = new AffineQuadControllerImpl(
    gameObject,
    controllerGeneration,
    initialMatrix,
    priorTransformerToRestore,
    hadPriorSlotKey,
    baseTransformer,
    Boolean(options?.throwOnDetachedMutation),
  )
  impl.initBindings()
  return impl
}
