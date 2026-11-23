// Phaser 4 GameObject liveness inspection, spatial pool lifecycle, and controller lookup.

import {
  attachedControllers,
  inspectPhaserTransformerSlot,
  spatialPoolStateMap,
  supportsPhaser4AffineQuadRenderNode,
  targetOwnershipRecords,
} from './phaserSlotInspect'
import type {
  Phaser4AffineQuadController,
  PhaserControllerOperationResult,
  PhaserGameObjectLifecycleInspection,
  PhaserGameObjectLivenessStatus,
  PhaserQuadRenderableGameObjectLike,
  SpatialPoolReinitializeStatus,
  SpatialPoolState,
} from './phaserTypes'

type InspectableGameObject = PhaserQuadRenderableGameObjectLike & {
  scene?: { sys?: unknown } | null
  type?: string
  anims?: unknown
  texture?: unknown
  active?: boolean
  visible?: boolean
}

function buildDestroyedResult(
  status: PhaserGameObjectLivenessStatus,
  hasSceneProp: boolean,
  hasValidScene: boolean,
  hasValidRenderNodes: boolean,
  hasValidTextureAndFrame: boolean,
  isInactive: boolean,
  isHidden: boolean,
  reason: string,
): PhaserGameObjectLifecycleInspection {
  return {
    canAttach: false,
    isDestroyed: true,
    isPhaserGameObject: hasSceneProp,
    isPooled: false,
    isPooledInactive: false,
    isInactive,
    isHidden,
    poolState: 'not_pooled',
    status,
    hasValidScene,
    hasValidRenderNodes,
    hasValidTextureAndFrame,
    reason,
  }
}

export function inspectPhaserGameObjectLifecycle(
  target: unknown,
): PhaserGameObjectLifecycleInspection {
  if (!target || typeof target !== 'object') {
    return buildDestroyedResult(
      'invalid_target',
      false,
      false,
      false,
      false,
      true,
      true,
      'Target is not a valid object.',
    )
  }

  const obj = target as InspectableGameObject
  const hasSceneProp = 'scene' in obj
  const hasValidScene = hasSceneProp
    ? Boolean(obj.scene && typeof obj.scene === 'object' && (!('sys' in obj.scene) || obj.scene.sys))
    : true
  const hasValidRenderNodes = supportsPhaser4AffineQuadRenderNode(obj)
  const hasTextureProp = 'texture' in obj
  const hasFrameProp = 'frame' in obj
  const hasValidTextureAndFrame =
    (!hasTextureProp || Boolean(obj.texture)) && (!hasSceneProp || !hasFrameProp || Boolean(obj.frame))
  const isInactive = obj.active === false
  const isHidden = obj.visible === false
  const poolState: SpatialPoolState = spatialPoolStateMap.get(obj)?.state ?? 'not_pooled'

  if (obj.isDestroyed === true) {
    return buildDestroyedResult(
      'destroyed_flag_set',
      hasSceneProp,
      hasValidScene,
      hasValidRenderNodes,
      hasValidTextureAndFrame,
      isInactive,
      isHidden,
      'GameObject.isDestroyed is true.',
    )
  }
  if (hasSceneProp && !hasValidScene) {
    return buildDestroyedResult(
      'destroyed_phaser_scene_severed',
      true,
      false,
      hasValidRenderNodes,
      hasValidTextureAndFrame,
      isInactive,
      isHidden,
      'Phaser GameObject.scene is severed.',
    )
  }
  if (hasSceneProp && obj.type === 'Sprite' && 'anims' in obj && obj.anims === undefined) {
    return buildDestroyedResult(
      'destroyed_phaser_sprite_anims_severed',
      true,
      hasValidScene,
      hasValidRenderNodes,
      hasValidTextureAndFrame,
      isInactive,
      isHidden,
      'Phaser Sprite.anims is undefined.',
    )
  }
  if (!hasValidTextureAndFrame) {
    return {
      canAttach: false,
      isDestroyed: false,
      isPhaserGameObject: hasSceneProp,
      isPooled: false,
      isPooledInactive: false,
      isInactive,
      isHidden,
      poolState,
      status: 'invalid_missing_texture_or_frame',
      hasValidScene,
      hasValidRenderNodes,
      hasValidTextureAndFrame: false,
      reason: 'GameObject has null or undefined texture/frame.',
    }
  }

  const isExplicitlyPooled =
    poolState === 'pooled_released' || poolState === 'pooled_reinitialized'
  if (isExplicitlyPooled) {
    return {
      canAttach: true,
      isDestroyed: false,
      isPhaserGameObject: hasSceneProp,
      isPooled: true,
      isPooledInactive: true,
      isInactive,
      isHidden,
      poolState,
      status: 'pooled_inactive_phaser_object',
      hasValidScene: true,
      hasValidRenderNodes,
      hasValidTextureAndFrame: true,
    }
  }

  let status: PhaserGameObjectLivenessStatus = 'live_structural_mock'
  if (hasSceneProp) {
    status = isInactive
      ? 'inactive_phaser_object'
      : isHidden
        ? 'hidden_phaser_object'
        : 'live_phaser_object'
  }
  return {
    canAttach: true,
    isDestroyed: false,
    isPhaserGameObject: hasSceneProp,
    isPooled: false,
    isPooledInactive: false,
    isInactive,
    isHidden,
    poolState: 'not_pooled',
    status,
    hasValidScene: true,
    hasValidRenderNodes,
    hasValidTextureAndFrame: true,
  }
}

export function releasePooledSpatialGameObject(
  gameObject: PhaserQuadRenderableGameObjectLike,
  options?: { readonly allowExternalTakeover?: boolean },
): PhaserControllerOperationResult {
  const liveness = inspectPhaserGameObjectLifecycle(gameObject)
  const record =
    gameObject && typeof gameObject === 'object' ? targetOwnershipRecords.get(gameObject) : undefined
  const activeGen = record ? record.generation : null

  if (!liveness.canAttach || liveness.isDestroyed) {
    return {
      ok: false,
      status: 'rejected_destroyed',
      lifecycleState: 'destroyed',
      controllerGeneration: activeGen ?? 0,
      activeOwnerGeneration: activeGen,
    }
  }

  const slotInspection = inspectPhaserTransformerSlot(gameObject)
  if (
    slotInspection.classification === 'external_custom_transformer' &&
    !options?.allowExternalTakeover
  ) {
    return {
      ok: false,
      status: 'rejected_external_rendernode',
      lifecycleState: 'detached',
      controllerGeneration: activeGen ?? 0,
      activeOwnerGeneration: activeGen,
    }
  }

  const detachRes =
    record && record.controller.isInternallyRegistered() ? record.controller.detach() : undefined

  const prevPool = spatialPoolStateMap.get(gameObject)
  spatialPoolStateMap.set(gameObject, {
    state: 'pooled_released',
    releaseCount: (prevPool?.releaseCount ?? 0) + 1,
    reinitializeCount: prevPool?.reinitializeCount ?? 0,
  })

  return (
    detachRes ?? {
      ok: true,
      status: 'applied',
      lifecycleState: 'detached',
      controllerGeneration: activeGen ?? 0,
      activeOwnerGeneration: null,
    }
  )
}

export function reinitializePooledSpatialGameObject(
  gameObject: PhaserQuadRenderableGameObjectLike,
): {
  readonly ok: boolean
  readonly status: SpatialPoolReinitializeStatus
  readonly reason?: string
} {
  const liveness = inspectPhaserGameObjectLifecycle(gameObject)
  if (!liveness.canAttach || liveness.isDestroyed) {
    return { ok: false, status: liveness.status, reason: liveness.reason }
  }
  const slotInspection = inspectPhaserTransformerSlot(gameObject)
  if (slotInspection.classification === 'external_custom_transformer') {
    return {
      ok: false,
      status: 'rejected_external_rendernode',
      reason: 'Transformer RenderNode slot is owned externally.',
    }
  }
  const poolRecord = spatialPoolStateMap.get(gameObject)
  if (
    !poolRecord ||
    (poolRecord.state !== 'pooled_released' && poolRecord.state !== 'pooled_reinitialized')
  ) {
    return {
      ok: false,
      status: 'rejected_not_pooled',
      reason: 'GameObject must be released via releasePooledSpatialGameObject() first.',
    }
  }

  poolRecord.state = 'pooled_reinitialized'
  poolRecord.reinitializeCount += 1
  const postCheck = inspectPhaserGameObjectLifecycle(gameObject)
  return { ok: postCheck.canAttach, status: postCheck.status, reason: postCheck.reason }
}

export function getAttachedAffineQuadController(
  target: object,
): Phaser4AffineQuadController | undefined {
  const ctrl = attachedControllers.get(target)
  if (!ctrl) return undefined
  if (!ctrl.isAttached()) {
    if (!ctrl.isInternallyRegistered()) {
      attachedControllers.delete(target)
      targetOwnershipRecords.delete(target)
    }
    return undefined
  }
  return ctrl
}

export function getRegisteredAffineQuadController(
  target: object,
): Phaser4AffineQuadController | undefined {
  const record = targetOwnershipRecords.get(target)
  if (!record) return undefined
  if (!record.controller.isInternallyRegistered()) {
    attachedControllers.delete(target)
    targetOwnershipRecords.delete(target)
    return undefined
  }
  return record.controller
}
