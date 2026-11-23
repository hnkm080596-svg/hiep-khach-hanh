// Class implementation of Phaser 4 custom Transformer RenderNode controller.

import type { Affine2D, ProjectedQuad2D, ReadonlyAffine2D } from '../types/spatialTypes'
import {
  computeRenderStateSignature,
  computeTrsMatrixFromGameObject,
} from './phaserQuadEval'
import {
  applyControllerAffine2D,
  applyControllerTRSMode,
  buildOwnershipSnapshot,
  buildRejectedOperationResult,
  checkInternalOwner,
  executeControllerDetach,
  executeControllerNodeRun,
  executeControllerNotifyDestroyed,
} from './phaserQuadLifecycleOps'
import {
  canObserveTransformerSlot,
  createInitialControllerState,
  evaluateControllerQuad,
  makeOpResult,
  readTransformerSlotNode,
  resolveEffectiveTexturer,
  restorePriorTransformerSlot,
  type BaseTransformerDelegate,
  type ControllerMutableState,
} from './phaserQuadNodeHelper'
import {
  attachedControllers,
  inspectPhaserTransformerSlot,
  observedRoleBindings,
  spatialPoolStateMap,
  targetOwnershipRecords,
  vfxSpatialTransformerNodes,
} from './phaserSlotInspect'
import type {
  Phaser4AffineQuadController,
  PhaserAdapterRenderMode,
  PhaserControllerDisposalReason,
  PhaserControllerLifecycleState,
  PhaserControllerOperationResult,
  PhaserDrawingContextLike,
  PhaserMatrix2DLike,
  PhaserQuadRenderableGameObjectLike,
  PhaserQuadTransformerNodeLike,
  PhaserRenderNodeOwnershipSnapshot,
  PhaserTexturerNodeLike,
} from './phaserTypes'

export type { BaseTransformerDelegate }

export class AffineQuadControllerImpl implements Phaser4AffineQuadController {
  private readonly gameObject: PhaserQuadRenderableGameObjectLike
  private readonly controllerGeneration: number
  private readonly throwOnDetachedMutation: boolean
  private readonly priorTransformerToRestore: unknown
  private readonly hadPriorSlotKey: boolean
  private readonly baseTransformer: BaseTransformerDelegate | undefined
  public readonly customNode: PhaserQuadTransformerNodeLike
  private readonly st: ControllerMutableState

  constructor(
    gameObject: PhaserQuadRenderableGameObjectLike,
    controllerGeneration: number,
    initialMatrix: ReadonlyAffine2D | undefined,
    priorTransformerToRestore: unknown,
    hadPriorSlotKey: boolean,
    baseTransformer: BaseTransformerDelegate | undefined,
    throwOnDetachedMutation: boolean,
  ) {
    this.gameObject = gameObject
    this.controllerGeneration = controllerGeneration
    this.priorTransformerToRestore = priorTransformerToRestore
    this.hadPriorSlotKey = hadPriorSlotKey
    this.baseTransformer = baseTransformer
    this.throwOnDetachedMutation = throwOnDetachedMutation
    this.st = createInitialControllerState(gameObject, controllerGeneration, initialMatrix)

    const node: PhaserQuadTransformerNodeLike = {
      name: 'Transformer25DAffineQuad',
      quad: this.st.quadBuffer,
      onRunBegin: (ctx) => this.baseTransformer?.onRunBegin?.(ctx),
      onRunEnd: (ctx) => this.baseTransformer?.onRunEnd?.(ctx),
      run: (dc, targetObj, tn, pm, el) => this.handleNodeRun(node, dc, targetObj, tn, pm, el),
    }
    this.customNode = node
    vfxSpatialTransformerNodes.add(node)
  }

  private handleNodeRun(
    node: PhaserQuadTransformerNodeLike,
    drawingContext?: PhaserDrawingContextLike,
    targetObj?: PhaserQuadRenderableGameObjectLike,
    texturerNode?: PhaserTexturerNodeLike,
    parentMatrix?: PhaserMatrix2DLike,
    element?: unknown,
  ): void {
    if (!this.isOwnerActive()) {
      this.baseTransformer?.run?.(
        drawingContext,
        targetObj ?? this.gameObject,
        texturerNode,
        parentMatrix,
        element,
      )
      return
    }
    executeControllerNodeRun(
      this.st,
      this.gameObject,
      node,
      drawingContext,
      targetObj,
      texturerNode,
      parentMatrix,
    )
  }

  public initBindings(): void {
    if (typeof this.gameObject.once === 'function') {
      this.st.destroyListenerActive = true
      this.gameObject.once('destroy', this.onGameObjectDestroy)
    }
    attachedControllers.set(this.gameObject, this)
    targetOwnershipRecords.set(this.gameObject, {
      controller: this,
      generation: this.controllerGeneration,
      customNode: this.customNode,
      priorTransformerToRestore: this.priorTransformerToRestore,
      hadPriorSlotKey: this.hadPriorSlotKey,
      detachForSupersession: () => this.detachForSupersession(),
    })
    this.bindRenderNode()
    this.recomputeCached()
    const poolRec = spatialPoolStateMap.get(this.gameObject)
    if (poolRec && poolRec.state !== 'not_pooled') poolRec.state = 'not_pooled'
  }

  private readonly onGameObjectDestroy = (): void => {
    if (
      this.st.destroyListenerActive &&
      targetOwnershipRecords.get(this.gameObject)?.generation === this.controllerGeneration
    ) {
      this.notifyGameObjectDestroyed()
    }
    this.st.destroyListenerActive = false
  }

  private detachForSupersession(): void {
    this.st.destroyListenerActive = false
    if (typeof this.gameObject.off === 'function') {
      this.gameObject.off('destroy', this.onGameObjectDestroy)
    }
    restorePriorTransformerSlot(
      this.gameObject,
      this.customNode,
      this.priorTransformerToRestore,
      this.hadPriorSlotKey,
    )
    if (this.st.lifecycleState !== 'destroyed') {
      this.st.lifecycleState = 'detached'
      this.st.disposalReason = 'superseded_by_new_controller'
    }
    this.st.hasRenderedCurrentStateFlag = false
    if (targetOwnershipRecords.get(this.gameObject)?.generation === this.controllerGeneration) {
      attachedControllers.delete(this.gameObject)
      targetOwnershipRecords.delete(this.gameObject)
    }
  }

  private recomputeCached(): ProjectedQuad2D {
    return evaluateControllerQuad(
      this.st,
      this.gameObject,
      this.st.cachedDrawingContext,
      this.gameObject,
      resolveEffectiveTexturer(this.st, this.gameObject),
      this.st.cachedParentMatrix,
      true,
    )
  }

  private bindRenderNode(): void {
    if (typeof this.gameObject.setRenderNodeRole === 'function') {
      this.gameObject.setRenderNodeRole('Transformer', this.customNode)
    }
    if (this.gameObject.customRenderNodes) this.gameObject.customRenderNodes.Transformer = this.customNode
    observedRoleBindings.set(this.gameObject, this.customNode)
  }

  private isInternalOwner(): boolean {
    return checkInternalOwner(this.st, this.gameObject, this.controllerGeneration)
  }

  private isSlotBound(): boolean {
    return (
      this.isInternalOwner() &&
      (!canObserveTransformerSlot(this.gameObject) ||
        readTransformerSlotNode(this.gameObject) === this.customNode)
    )
  }

  private isOwnerActive(): boolean {
    if (!this.isInternalOwner()) return false
    if (!this.isSlotBound()) {
      this.st.lifecycleState = 'detached'
      this.st.disposalReason = 'external_rendernode_takeover'
      this.st.hasRenderedCurrentStateFlag = false
      return false
    }
    if (this.st.lifecycleState !== 'attached') {
      this.st.lifecycleState = 'attached'
      this.st.disposalReason = 'none'
    }
    return true
  }

  private rejectStale(actionName: string): PhaserControllerOperationResult {
    return buildRejectedOperationResult(
      this.st,
      this.gameObject,
      this.controllerGeneration,
      actionName,
      this.throwOnDetachedMutation,
    )
  }

  private syncDesiredIfMutated(): void {
    if (!this.isOwnerActive()) return
    const sig = computeRenderStateSignature(
      this.st.renderMode,
      this.st.currentMatrix,
      this.gameObject,
      this.st.cachedDrawingContext,
      resolveEffectiveTexturer(this.st, this.gameObject),
      this.st.cachedParentMatrix,
    )
    if (sig !== this.st.lastSyncedDesiredSignature) {
      if (sig !== this.st.lastRenderedStateSignature) this.st.hasRenderedCurrentStateFlag = false
      this.recomputeCached()
    }
  }

  public setAffine2D(matrix: ReadonlyAffine2D, depthSortKey?: number): PhaserControllerOperationResult {
    if (!this.isOwnerActive()) return this.rejectStale('setAffine2D')
    return applyControllerAffine2D(
      this.st,
      this.gameObject,
      this.controllerGeneration,
      matrix,
      depthSortKey,
      () => this.recomputeCached(),
    )
  }

  public setTRSMode(
    mode: 'exact_trs' | 'approximated_trs' = 'exact_trs',
    depthSortKey?: number,
  ): PhaserControllerOperationResult {
    if (!this.isOwnerActive()) return this.rejectStale('setTRSMode')
    return applyControllerTRSMode(
      this.st,
      this.gameObject,
      this.controllerGeneration,
      mode,
      depthSortKey,
      () => this.recomputeCached(),
    )
  }

  public getRenderMode(): PhaserAdapterRenderMode {
    return this.st.renderMode
  }

  public rebindRenderNode(rebindOptions?: {
    readonly allowExternalTakeover?: boolean
  }): PhaserControllerOperationResult {
    if (!this.isInternalOwner()) return this.rejectStale('rebindRenderNode')
    const curSlot = inspectPhaserTransformerSlot(this.gameObject)
    if (
      curSlot.slotObservable &&
      curSlot.classification === 'external_custom_transformer' &&
      !rebindOptions?.allowExternalTakeover
    ) {
      this.st.lifecycleState = 'detached'
      this.st.disposalReason = 'external_rendernode_takeover'
      return this.rejectStale('rebindRenderNode')
    }
    this.bindRenderNode()
    this.st.lifecycleState = 'attached'
    this.st.disposalReason = 'none'
    this.st.hasRenderedCurrentStateFlag = false
    this.recomputeCached()
    this.st.lastOperationResult = makeOpResult(
      true, 'applied', 'attached', this.controllerGeneration, this.controllerGeneration,
    )
    return this.st.lastOperationResult
  }

  public detach(): PhaserControllerOperationResult {
    return executeControllerDetach(
      this.st,
      this.gameObject,
      this.controllerGeneration,
      this.customNode,
      this.priorTransformerToRestore,
      this.hadPriorSlotKey,
      this.onGameObjectDestroy,
    )
  }

  public notifyGameObjectDestroyed(): PhaserControllerOperationResult {
    return executeControllerNotifyDestroyed(
      this.st,
      this.gameObject,
      this.controllerGeneration,
      this.customNode,
      this.priorTransformerToRestore,
      this.hadPriorSlotKey,
      this.onGameObjectDestroy,
    )
  }

  public isAttached(): boolean { return this.isOwnerActive() }
  public isInternallyRegistered(): boolean { return this.isInternalOwner() }
  public isRenderNodeBound(): boolean { return this.isSlotBound() }

  public getRenderNodeOwnershipState(): PhaserRenderNodeOwnershipSnapshot {
    return buildOwnershipSnapshot(
      this.st,
      this.gameObject,
      this.controllerGeneration,
      this.customNode,
      this.isSlotBound(),
    )
  }

  public isDisposed(): boolean { return !this.isOwnerActive() }
  public getLifecycleState(): PhaserControllerLifecycleState { this.isOwnerActive(); return this.st.lifecycleState }
  public getDisposalReason(): PhaserControllerDisposalReason { this.isOwnerActive(); return this.st.disposalReason }
  public getOwnerGeneration(): number { return this.controllerGeneration }
  public getLastOperationResult(): PhaserControllerOperationResult { return this.st.lastOperationResult }
  public invalidateRenderState(): void {
    this.st.hasRenderedCurrentStateFlag = false
    this.st.lastRenderedStateSignature = ''
  }
  public getAffine2D(): Affine2D {
    return this.isOwnerActive() && this.st.renderMode !== 'exact_affine_quad'
      ? computeTrsMatrixFromGameObject(this.gameObject)
      : { ...this.st.currentMatrix }
  }
  public getQuadVertices(): Float32Array { this.syncDesiredIfMutated(); return this.st.quadBuffer }
  public getLastRenderedQuad(): ProjectedQuad2D | null {
    return this.st.lastRenderedQuad ? { ...this.st.lastRenderedQuad } : null
  }
  public hasRenderedCurrentState(): boolean {
    if (!this.isOwnerActive() || !this.st.hasRenderedCurrentStateFlag || this.st.lastRenderedQuad === null) return false
    return (
      computeRenderStateSignature(
        this.st.renderMode,
        this.st.currentMatrix,
        this.gameObject,
        this.st.cachedDrawingContext,
        resolveEffectiveTexturer(this.st, this.gameObject),
        this.st.cachedParentMatrix,
      ) === this.st.lastRenderedStateSignature
    )
  }
  public evaluateProjectedQuad(
    dc?: PhaserDrawingContextLike,
    tn?: PhaserTexturerNodeLike,
    pm?: PhaserMatrix2DLike,
  ): ProjectedQuad2D {
    return evaluateControllerQuad(
      this.st,
      this.gameObject,
      dc ?? this.st.cachedDrawingContext,
      this.gameObject,
      tn ?? resolveEffectiveTexturer(this.st, this.gameObject),
      pm ?? this.st.cachedParentMatrix,
      false,
    )
  }
  public getProjectedQuad(
    dc?: PhaserDrawingContextLike,
    tn?: PhaserTexturerNodeLike,
    pm?: PhaserMatrix2DLike,
  ): ProjectedQuad2D {
    if (dc !== undefined || tn !== undefined || pm !== undefined) return this.evaluateProjectedQuad(dc, tn, pm)
    this.syncDesiredIfMutated()
    return { ...this.st.lastProjectedQuad }
  }
}
