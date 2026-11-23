// Low-level RenderNode runner and slot synchronization helpers for AffineQuadControllerImpl.

import type { Affine2D, ProjectedQuad2D, ReadonlyAffine2D } from '../types/spatialTypes'
import { inspectPhaserGameObjectLifecycle } from './phaserLifecycle'
import {
  computeRenderStateSignature,
  computeTrsMatrixFromGameObject,
  evaluateProjectedQuadInternal,
  readPhaserMatrix2D,
} from './phaserQuadEval'
import {
  observedRoleBindings,
} from './phaserSlotInspect'
import type {
  PhaserAdapterRenderMode,
  PhaserControllerDisposalReason,
  PhaserControllerLifecycleState,
  PhaserControllerOperationResult,
  PhaserControllerOperationStatus,
  PhaserDrawingContextLike,
  PhaserMatrix2DLike,
  PhaserQuadRenderableGameObjectLike,
  PhaserQuadTransformerNodeLike,
  PhaserTexturerNodeLike,
} from './phaserTypes'

export interface BaseTransformerDelegate {
  onRunBegin?: (ctx: unknown) => void
  onRunEnd?: (ctx: unknown) => void
  run?: (...args: unknown[]) => void
}

export interface ControllerMutableState {
  lifecycleState: PhaserControllerLifecycleState
  disposalReason: PhaserControllerDisposalReason
  destroyListenerActive: boolean
  renderMode: PhaserAdapterRenderMode
  readonly quadBuffer: Float32Array
  readonly currentMatrix: Affine2D
  lastProjectedQuad: ProjectedQuad2D
  lastRenderedQuad: ProjectedQuad2D | null
  hasRenderedCurrentStateFlag: boolean
  cachedDrawingContext: PhaserDrawingContextLike | undefined
  cachedLiveTexturerRef: PhaserTexturerNodeLike | undefined
  cachedLiveTexturerFrameIdentity: unknown
  cachedTargetFrameIdentity: unknown
  cachedTexturerSnapshot: PhaserTexturerNodeLike | undefined
  cachedParentMatrix: Affine2D | undefined
  lastRenderedStateSignature: string
  lastSyncedDesiredSignature: string
  lastOperationResult: PhaserControllerOperationResult
}

export function createInitialControllerState(
  gameObject: PhaserQuadRenderableGameObjectLike,
  controllerGeneration: number,
  initialMatrix?: ReadonlyAffine2D,
): ControllerMutableState {
  const currentMatrix: Affine2D = initialMatrix
    ? { ...initialMatrix }
    : { a: 1, b: 0, c: 0, d: 1, tx: gameObject.x, ty: gameObject.y }
  if (initialMatrix) {
    gameObject.x = initialMatrix.tx
    gameObject.y = initialMatrix.ty
  }
  return {
    lifecycleState: 'attached',
    disposalReason: 'none',
    destroyListenerActive: false,
    renderMode: 'exact_affine_quad',
    quadBuffer: new Float32Array(8),
    currentMatrix,
    lastProjectedQuad: {
      tlX: 0, tlY: 0, blX: 0, blY: 0, brX: 0, brY: 0, trX: 0, trY: 0, determinant: 1, chirality: 1,
    },
    lastRenderedQuad: null,
    hasRenderedCurrentStateFlag: false,
    cachedDrawingContext: undefined,
    cachedLiveTexturerRef: undefined,
    cachedLiveTexturerFrameIdentity: undefined,
    cachedTargetFrameIdentity: undefined,
    cachedTexturerSnapshot: undefined,
    cachedParentMatrix: undefined,
    lastRenderedStateSignature: '',
    lastSyncedDesiredSignature: '',
    lastOperationResult: {
      ok: true,
      status: 'applied',
      lifecycleState: 'attached',
      controllerGeneration,
      activeOwnerGeneration: controllerGeneration,
    },
  }
}

export function snapshotTexturerNode(node?: PhaserTexturerNodeLike): PhaserTexturerNodeLike | undefined {
  if (!node) return undefined
  return {
    frameWidth: node.frameWidth,
    frameHeight: node.frameHeight,
    uvSource: node.uvSource ? { x: node.uvSource.x, y: node.uvSource.y } : undefined,
    frame: node.frame
      ? {
          realWidth: node.frame.realWidth,
          realHeight: node.frame.realHeight,
          customPivot: node.frame.customPivot,
          x: node.frame.x,
          y: node.frame.y,
          cutX: node.frame.cutX,
          cutY: node.frame.cutY,
        }
      : undefined,
  }
}

export function resolveEffectiveTexturer(
  st: ControllerMutableState,
  targetObj: PhaserQuadRenderableGameObjectLike,
): PhaserTexturerNodeLike | undefined {
  if (st.cachedTargetFrameIdentity !== undefined && targetObj.frame !== st.cachedTargetFrameIdentity) {
    return undefined
  }
  if (st.cachedLiveTexturerRef && st.cachedLiveTexturerRef.frame === st.cachedLiveTexturerFrameIdentity) {
    return st.cachedLiveTexturerRef
  }
  return st.cachedTexturerSnapshot
}

export function evaluateControllerQuad(
  st: ControllerMutableState,
  defaultGameObject: PhaserQuadRenderableGameObjectLike,
  drawingContext?: PhaserDrawingContextLike,
  targetObj = defaultGameObject,
  texturerNode?: PhaserTexturerNodeLike,
  parentMatrix?: PhaserMatrix2DLike,
  writeToBuffer = true,
): ProjectedQuad2D {
  let activeMat: ReadonlyAffine2D = st.currentMatrix
  if (st.renderMode !== 'exact_affine_quad') {
    const trs = computeTrsMatrixFromGameObject(targetObj)
    if (writeToBuffer) Object.assign(st.currentMatrix, trs)
    activeMat = writeToBuffer ? st.currentMatrix : trs
  }
  const q = evaluateProjectedQuadInternal(activeMat, targetObj, drawingContext, texturerNode, parentMatrix)
  if (writeToBuffer) {
    st.quadBuffer[0] = q.tlX
    st.quadBuffer[1] = q.tlY
    st.quadBuffer[2] = q.blX
    st.quadBuffer[3] = q.blY
    st.quadBuffer[4] = q.brX
    st.quadBuffer[5] = q.brY
    st.quadBuffer[6] = q.trX
    st.quadBuffer[7] = q.trY
    st.lastProjectedQuad = q
    st.lastSyncedDesiredSignature = computeRenderStateSignature(
      st.renderMode,
      st.currentMatrix,
      targetObj,
      drawingContext,
      texturerNode,
      parentMatrix ? readPhaserMatrix2D(parentMatrix) : undefined,
    )
  }
  return q
}

export function readTransformerSlotNode(gameObject: PhaserQuadRenderableGameObjectLike): unknown {
  return gameObject.customRenderNodes && typeof gameObject.customRenderNodes === 'object'
    ? gameObject.customRenderNodes.Transformer
    : observedRoleBindings.get(gameObject)
}

export function canObserveTransformerSlot(gameObject: PhaserQuadRenderableGameObjectLike): boolean {
  return Boolean(
    (gameObject.customRenderNodes && typeof gameObject.customRenderNodes === 'object') ||
      observedRoleBindings.has(gameObject),
  )
}

export function restorePriorTransformerSlot(
  gameObject: PhaserQuadRenderableGameObjectLike,
  customNode: PhaserQuadTransformerNodeLike,
  priorTransformerToRestore: unknown,
  hadPriorSlotKey: boolean,
): void {
  const cur = readTransformerSlotNode(gameObject)
  if (cur !== undefined && cur !== customNode) return
  const destroyed = inspectPhaserGameObjectLifecycle(gameObject).isDestroyed
  if (!destroyed && priorTransformerToRestore !== undefined && typeof gameObject.setRenderNodeRole === 'function') {
    gameObject.setRenderNodeRole('Transformer', priorTransformerToRestore)
  }
  if (gameObject.customRenderNodes && 'Transformer' in gameObject.customRenderNodes) {
    if (priorTransformerToRestore !== undefined) {
      gameObject.customRenderNodes.Transformer = priorTransformerToRestore
    } else if (!hadPriorSlotKey) {
      delete gameObject.customRenderNodes.Transformer
    } else {
      gameObject.customRenderNodes.Transformer = undefined
    }
  }
  observedRoleBindings.set(gameObject, priorTransformerToRestore)
}

export function makeOpResult(
  ok: boolean,
  status: PhaserControllerOperationStatus,
  lifecycleState: PhaserControllerLifecycleState,
  controllerGeneration: number,
  activeOwnerGeneration: number | null,
): PhaserControllerOperationResult {
  return { ok, status, lifecycleState, controllerGeneration, activeOwnerGeneration }
}
