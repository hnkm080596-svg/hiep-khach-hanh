// Lifecycle ownership checks, stale-mutation rejection, and detach/destroy ops for AffineQuadControllerImpl.

import {
  computeRenderStateSignature,
  computeTrsMatrixFromGameObject,
  isValidFiniteAffine2D,
  readPhaserMatrix2D,
} from './phaserQuadEval'
import { inspectPhaserGameObjectLifecycle } from './phaserLifecycle'
import {
  evaluateControllerQuad,
  makeOpResult,
  restorePriorTransformerSlot,
  snapshotTexturerNode,
  type ControllerMutableState,
} from './phaserQuadNodeHelper'
import {
  attachedControllers,
  inspectPhaserTransformerSlot,
  targetOwnershipRecords,
} from './phaserSlotInspect'
import type { ReadonlyAffine2D } from '../types/spatialTypes'
import type {
  PhaserControllerOperationResult,
  PhaserControllerOperationStatus,
  PhaserDrawingContextLike,
  PhaserMatrix2DLike,
  PhaserQuadRenderableGameObjectLike,
  PhaserQuadTransformerNodeLike,
  PhaserRenderNodeOwnershipSnapshot,
  PhaserTexturerNodeLike,
} from './phaserTypes'

export function checkInternalOwner(
  st: ControllerMutableState,
  gameObject: PhaserQuadRenderableGameObjectLike,
  controllerGeneration: number,
): boolean {
  if (inspectPhaserGameObjectLifecycle(gameObject).isDestroyed) {
    if (st.lifecycleState !== 'destroyed') {
      st.lifecycleState = 'destroyed'
      st.disposalReason = 'game_object_destroyed'
      st.hasRenderedCurrentStateFlag = false
      st.destroyListenerActive = false
      if (targetOwnershipRecords.get(gameObject)?.generation === controllerGeneration) {
        attachedControllers.delete(gameObject)
        targetOwnershipRecords.delete(gameObject)
      }
    }
    return false
  }
  const r = st.disposalReason
  if (
    st.lifecycleState === 'destroyed' ||
    r === 'explicit_detach' ||
    r === 'superseded_by_new_controller' ||
    r === 'controller_notify_destroyed'
  ) {
    return false
  }
  const rec = targetOwnershipRecords.get(gameObject)
  if (
    !rec ||
    rec.generation !== controllerGeneration ||
    attachedControllers.get(gameObject) !== rec.controller
  ) {
    st.lifecycleState = 'detached'
    if (st.disposalReason === 'none') st.disposalReason = 'superseded_by_new_controller'
    st.hasRenderedCurrentStateFlag = false
    st.destroyListenerActive = false
    return false
  }
  return true
}

export function buildRejectedOperationResult(
  st: ControllerMutableState,
  gameObject: PhaserQuadRenderableGameObjectLike,
  controllerGeneration: number,
  actionName: string,
  throwOnDetachedMutation: boolean,
): PhaserControllerOperationResult {
  const activeGen = targetOwnershipRecords.get(gameObject)?.generation ?? null
  let status: PhaserControllerOperationStatus = 'rejected_detached'
  if (st.lifecycleState === 'destroyed' || inspectPhaserGameObjectLifecycle(gameObject).isDestroyed) {
    status = 'rejected_destroyed'
    st.lifecycleState = 'destroyed'
    if (st.disposalReason === 'none') st.disposalReason = 'game_object_destroyed'
  } else if (activeGen !== null && activeGen !== controllerGeneration) {
    status = 'rejected_superseded'
    st.lifecycleState = 'detached'
    st.disposalReason = 'superseded_by_new_controller'
  } else if (
    activeGen === controllerGeneration &&
    st.disposalReason === 'external_rendernode_takeover'
  ) {
    status = 'rejected_external_rendernode'
    st.lifecycleState = 'detached'
  } else {
    st.lifecycleState = 'detached'
  }
  st.lastOperationResult = makeOpResult(
    false,
    status,
    st.lifecycleState,
    controllerGeneration,
    activeGen,
  )
  if (throwOnDetachedMutation) {
    throw new Error(`Cannot execute ${actionName} on ${st.lifecycleState} controller (${status}).`)
  }
  return st.lastOperationResult
}

export function buildOwnershipSnapshot(
  st: ControllerMutableState,
  gameObject: PhaserQuadRenderableGameObjectLike,
  controllerGeneration: number,
  customNode: PhaserQuadTransformerNodeLike,
  isSlotBound: boolean,
): PhaserRenderNodeOwnershipSnapshot {
  const internallyRegistered = checkInternalOwner(st, gameObject, controllerGeneration)
  const slotState = inspectPhaserTransformerSlot(gameObject)
  const actuallyBound = internallyRegistered && isSlotBound
  const externalNodeDetected =
    internallyRegistered && slotState.slotObservable && slotState.currentSlotNode !== customNode
  if (externalNodeDetected && st.lifecycleState === 'attached') {
    st.lifecycleState = 'detached'
    st.disposalReason = 'external_rendernode_takeover'
    st.hasRenderedCurrentStateFlag = false
  }
  return {
    internallyRegistered,
    actuallyBound,
    slotObservable: slotState.slotObservable,
    externalNodeDetected,
    slotClassification: slotState.classification,
    currentSlotNode: slotState.currentSlotNode,
    expectedControllerNode: customNode,
    controllerGeneration,
    activeOwnerGeneration: targetOwnershipRecords.get(gameObject)?.generation ?? null,
    lifecycleState: st.lifecycleState,
    disposalReason: st.disposalReason,
  }
}

export function executeControllerDetach(
  st: ControllerMutableState,
  gameObject: PhaserQuadRenderableGameObjectLike,
  controllerGeneration: number,
  customNode: PhaserQuadTransformerNodeLike,
  priorTransformerToRestore: unknown,
  hadPriorSlotKey: boolean,
  onGameObjectDestroy: () => void,
): PhaserControllerOperationResult {
  if (!checkInternalOwner(st, gameObject, controllerGeneration)) {
    st.lastOperationResult = makeOpResult(
      false,
      'already_detached',
      st.lifecycleState,
      controllerGeneration,
      targetOwnershipRecords.get(gameObject)?.generation ?? null,
    )
    return st.lastOperationResult
  }
  st.destroyListenerActive = false
  st.lifecycleState = 'detached'
  st.disposalReason = 'explicit_detach'
  st.hasRenderedCurrentStateFlag = false
  if (typeof gameObject.off === 'function') gameObject.off('destroy', onGameObjectDestroy)
  restorePriorTransformerSlot(gameObject, customNode, priorTransformerToRestore, hadPriorSlotKey)
  if (targetOwnershipRecords.get(gameObject)?.generation === controllerGeneration) {
    attachedControllers.delete(gameObject)
    targetOwnershipRecords.delete(gameObject)
  }
  st.lastOperationResult = makeOpResult(true, 'applied', 'detached', controllerGeneration, null)
  return st.lastOperationResult
}

export function executeControllerNotifyDestroyed(
  st: ControllerMutableState,
  gameObject: PhaserQuadRenderableGameObjectLike,
  controllerGeneration: number,
  customNode: PhaserQuadTransformerNodeLike,
  priorTransformerToRestore: unknown,
  hadPriorSlotKey: boolean,
  onGameObjectDestroy: () => void,
): PhaserControllerOperationResult {
  const rec = targetOwnershipRecords.get(gameObject)
  const activeGen = rec ? rec.generation : null
  if (st.lifecycleState === 'destroyed') {
    st.lastOperationResult = makeOpResult(
      false,
      'already_destroyed',
      'destroyed',
      controllerGeneration,
      activeGen,
    )
    return st.lastOperationResult
  }
  if (
    st.disposalReason === 'explicit_detach' ||
    st.disposalReason === 'superseded_by_new_controller' ||
    !rec ||
    rec.generation !== controllerGeneration
  ) {
    const status: PhaserControllerOperationStatus =
      activeGen !== null && activeGen !== controllerGeneration
        ? 'rejected_superseded'
        : 'rejected_detached'
    st.lastOperationResult = makeOpResult(
      false,
      status,
      st.lifecycleState,
      controllerGeneration,
      activeGen,
    )
    return st.lastOperationResult
  }
  st.destroyListenerActive = false
  if (typeof gameObject.off === 'function') gameObject.off('destroy', onGameObjectDestroy)
  restorePriorTransformerSlot(gameObject, customNode, priorTransformerToRestore, hadPriorSlotKey)
  attachedControllers.delete(gameObject)
  targetOwnershipRecords.delete(gameObject)
  st.lifecycleState = 'destroyed'
  st.disposalReason = inspectPhaserGameObjectLifecycle(gameObject).isDestroyed
    ? 'game_object_destroyed'
    : 'controller_notify_destroyed'
  st.hasRenderedCurrentStateFlag = false
  st.lastOperationResult = makeOpResult(true, 'applied', 'destroyed', controllerGeneration, null)
  return st.lastOperationResult
}

function setGameObjectDepth(targetObj: PhaserQuadRenderableGameObjectLike, depth: number): void {
  if (typeof targetObj.setDepth === 'function') targetObj.setDepth(depth)
  else targetObj.depth = depth
}

export function executeControllerNodeRun(
  st: ControllerMutableState,
  gameObject: PhaserQuadRenderableGameObjectLike,
  node: PhaserQuadTransformerNodeLike,
  drawingContext?: PhaserDrawingContextLike,
  targetObj?: PhaserQuadRenderableGameObjectLike,
  texturerNode?: PhaserTexturerNodeLike,
  parentMatrix?: PhaserMatrix2DLike,
): void {
  const resolved = targetObj ?? gameObject
  node.onRunBegin?.(drawingContext)
  if (drawingContext) {
    st.cachedDrawingContext = {
      useCanvas: drawingContext.useCanvas,
      camera: drawingContext.camera ?? st.cachedDrawingContext?.camera,
    }
  }
  st.cachedLiveTexturerRef = texturerNode
  st.cachedLiveTexturerFrameIdentity = texturerNode?.frame
  st.cachedTargetFrameIdentity = resolved.frame
  st.cachedTexturerSnapshot = snapshotTexturerNode(texturerNode)
  st.cachedParentMatrix = parentMatrix ? readPhaserMatrix2D(parentMatrix) : undefined
  const rendered = evaluateControllerQuad(
    st,
    gameObject,
    st.cachedDrawingContext,
    resolved,
    st.cachedTexturerSnapshot,
    st.cachedParentMatrix,
    true,
  )
  st.lastRenderedQuad = { ...rendered }
  st.lastRenderedStateSignature = computeRenderStateSignature(
    st.renderMode,
    st.currentMatrix,
    resolved,
    st.cachedDrawingContext,
    st.cachedTexturerSnapshot,
    st.cachedParentMatrix,
  )
  st.lastSyncedDesiredSignature = st.lastRenderedStateSignature
  st.hasRenderedCurrentStateFlag = true
  node.onRunEnd?.(drawingContext)
}

export function applyControllerAffine2D(
  st: ControllerMutableState,
  gameObject: PhaserQuadRenderableGameObjectLike,
  controllerGeneration: number,
  matrix: ReadonlyAffine2D,
  depthSortKey: number | undefined,
  recomputeCached: () => void,
): PhaserControllerOperationResult {
  if (!isValidFiniteAffine2D(matrix) || (depthSortKey !== undefined && !Number.isFinite(depthSortKey))) {
    st.lastOperationResult = makeOpResult(
      false, 'rejected_invalid_input', st.lifecycleState, controllerGeneration, controllerGeneration,
    )
    return st.lastOperationResult
  }
  st.renderMode = 'exact_affine_quad'
  st.hasRenderedCurrentStateFlag = false
  Object.assign(st.currentMatrix, matrix)
  gameObject.x = matrix.tx
  gameObject.y = matrix.ty
  if (depthSortKey !== undefined) setGameObjectDepth(gameObject, depthSortKey)
  recomputeCached()
  st.lastOperationResult = makeOpResult(
    true, 'applied', st.lifecycleState, controllerGeneration, controllerGeneration,
  )
  return st.lastOperationResult
}

export function applyControllerTRSMode(
  st: ControllerMutableState,
  gameObject: PhaserQuadRenderableGameObjectLike,
  controllerGeneration: number,
  mode: 'exact_trs' | 'approximated_trs',
  depthSortKey: number | undefined,
  recomputeCached: () => void,
): PhaserControllerOperationResult {
  if (depthSortKey !== undefined && !Number.isFinite(depthSortKey)) {
    st.lastOperationResult = makeOpResult(
      false, 'rejected_invalid_input', st.lifecycleState, controllerGeneration, controllerGeneration,
    )
    return st.lastOperationResult
  }
  st.renderMode = mode
  st.hasRenderedCurrentStateFlag = false
  if (depthSortKey !== undefined) setGameObjectDepth(gameObject, depthSortKey)
  Object.assign(st.currentMatrix, computeTrsMatrixFromGameObject(gameObject))
  recomputeCached()
  st.lastOperationResult = makeOpResult(
    true, 'applied', st.lifecycleState, controllerGeneration, controllerGeneration,
  )
  return st.lastOperationResult
}
