// Structural TypeScript contracts for Phaser 4 GameObjects, RenderNodes, Graphics, and Rope.

import type { Affine2D, ProjectedQuad2D, ReadonlyAffine2D } from '../types/spatialTypes'

export interface PhaserTransformTargetLike {
  x: number
  y: number
  rotation: number
  scaleX: number
  scaleY: number
  depth?: number
  flipX?: boolean
  flipY?: boolean
  setPosition?(x: number, y?: number): unknown
  setRotation?(radians: number): unknown
  setScale?(x: number, y?: number): unknown
  setDepth?(value: number): unknown
  setFlip?(horizontal: boolean, vertical: boolean): unknown
}

export interface PhaserMatrix2DLike {
  readonly a?: number
  readonly b?: number
  readonly c?: number
  readonly d?: number
  readonly e?: number
  readonly f?: number
  readonly tx?: number
  readonly ty?: number
  readonly matrix?: ArrayLike<number>
}

export interface PhaserCameraLike {
  readonly scrollX?: number
  readonly scrollY?: number
  readonly zoom?: number
  readonly rotation?: number
  getViewMatrix?(forceComposite?: boolean): PhaserMatrix2DLike
}

export interface PhaserDrawingContextLike {
  readonly useCanvas?: boolean
  readonly camera?: PhaserCameraLike
}

export interface PhaserTexturerNodeLike {
  readonly frame?: {
    readonly realWidth?: number
    readonly realHeight?: number
    readonly customPivot?: boolean
    readonly x?: number
    readonly y?: number
    readonly cutX?: number
    readonly cutY?: number
  }
  readonly uvSource?: {
    readonly x?: number
    readonly y?: number
  }
  readonly frameWidth?: number
  readonly frameHeight?: number
}

export interface PhaserQuadTransformerNodeLike {
  readonly name?: string
  readonly quad: Float32Array
  onRunBegin?(drawingContext: unknown): void
  onRunEnd?(drawingContext: unknown): void
  run(
    drawingContext?: PhaserDrawingContextLike,
    gameObject?: PhaserQuadRenderableGameObjectLike,
    texturerNode?: PhaserTexturerNodeLike,
    parentMatrix?: PhaserMatrix2DLike,
    element?: unknown,
  ): void
}

export interface PhaserQuadRenderableGameObjectLike extends PhaserTransformTargetLike {
  width?: number
  height?: number
  displayOriginX?: number
  displayOriginY?: number
  originX?: number
  originY?: number
  scrollFactorX?: number
  scrollFactorY?: number
  active?: boolean
  scene?: unknown
  isDestroyed?: boolean
  parentContainer?: PhaserTransformTargetLike | null
  frame?: {
    readonly realWidth?: number
    readonly realHeight?: number
    readonly customPivot?: boolean
    readonly x?: number
    readonly y?: number
    readonly cutX?: number
    readonly cutY?: number
  }
  customRenderNodes?: Record<string, unknown>
  defaultRenderNodes?: Record<string, unknown>
  setRenderNodeRole?(role: string, node: unknown): unknown
  willRoundVertices?(camera: unknown, onlyTranslate: boolean): boolean
  once?(event: string, listener: (...args: unknown[]) => void, context?: unknown): unknown
  off?(event: string, listener: (...args: unknown[]) => void, context?: unknown): unknown
}

export interface PhaserGraphicsLike {
  lineStyle(lineWidth: number, color: number, alpha?: number): unknown
  fillStyle(color: number, alpha?: number): unknown
  beginPath(): unknown
  moveTo(x: number, y: number): unknown
  lineTo(x: number, y: number): unknown
  closePath(): unknown
  fillPath(): unknown
  strokePath(): unknown
}

export interface PhaserRopeLike {
  x?: number
  y?: number
  points?: Array<{ x: number; y: number }>
  vertices: Float32Array
  dirty?: boolean
  setDirty?(): unknown
  updateVertices?(): unknown
}

export type PhaserAdapterRenderMode = 'exact_affine_quad' | 'exact_trs' | 'approximated_trs'
export type PhaserControllerLifecycleState = 'attached' | 'detached' | 'destroyed'

export type PhaserControllerDisposalReason =
  | 'none'
  | 'explicit_detach'
  | 'superseded_by_new_controller'
  | 'external_rendernode_takeover'
  | 'game_object_destroyed'
  | 'controller_notify_destroyed'

export type PhaserControllerOperationStatus =
  | 'applied'
  | 'already_detached'
  | 'already_destroyed'
  | 'rejected_detached'
  | 'rejected_destroyed'
  | 'rejected_superseded'
  | 'rejected_external_rendernode'
  | 'rejected_not_pooled'
  | 'rejected_invalid_input'

export interface PhaserControllerOperationResult {
  readonly ok: boolean
  readonly status: PhaserControllerOperationStatus
  readonly lifecycleState: PhaserControllerLifecycleState
  readonly controllerGeneration: number
  readonly activeOwnerGeneration: number | null
}

export type PhaserTransformerSlotClassification =
  | 'empty_slot'
  | 'default_transformer'
  | 'vfx_spatial_transformer'
  | 'external_custom_transformer'

export interface PhaserTransformerSlotInspection {
  readonly classification: PhaserTransformerSlotClassification
  readonly slotObservable: boolean
  readonly currentSlotNode: unknown
  readonly defaultTransformerNode: unknown
  readonly registeredVfxController?: Phaser4AffineQuadController
  readonly isOwnedByActiveVfxController: boolean
}

export interface PhaserRenderNodeOwnershipSnapshot {
  readonly internallyRegistered: boolean
  readonly actuallyBound: boolean
  readonly slotObservable: boolean
  readonly externalNodeDetected: boolean
  readonly slotClassification: PhaserTransformerSlotClassification
  readonly currentSlotNode: unknown
  readonly expectedControllerNode: PhaserQuadTransformerNodeLike
  readonly controllerGeneration: number
  readonly activeOwnerGeneration: number | null
  readonly lifecycleState: PhaserControllerLifecycleState
  readonly disposalReason: PhaserControllerDisposalReason
}

export type SpatialPoolState = 'not_pooled' | 'pooled_released' | 'pooled_reinitialized'

export type PhaserGameObjectLivenessStatus =
  | 'live_phaser_object'
  | 'hidden_phaser_object'
  | 'inactive_phaser_object'
  | 'pooled_inactive_phaser_object'
  | 'live_structural_mock'
  | 'destroyed_flag_set'
  | 'destroyed_phaser_scene_severed'
  | 'destroyed_phaser_sprite_anims_severed'
  | 'invalid_missing_texture_or_frame'
  | 'invalid_target'

export type SpatialPoolReinitializeStatus =
  | PhaserGameObjectLivenessStatus
  | 'rejected_not_pooled'
  | 'rejected_external_rendernode'

export interface PhaserGameObjectLifecycleInspection {
  readonly canAttach: boolean
  readonly isDestroyed: boolean
  readonly isPhaserGameObject: boolean
  readonly isPooled: boolean
  readonly isPooledInactive: boolean
  readonly isInactive: boolean
  readonly isHidden: boolean
  readonly poolState: SpatialPoolState
  readonly status: PhaserGameObjectLivenessStatus
  readonly hasValidScene: boolean
  readonly hasValidRenderNodes: boolean
  readonly hasValidTextureAndFrame: boolean
  readonly reason?: string
}

export type ShearHandlingPolicy =
  | 'auto_attach_affine_quad'
  | 'throw_on_shear'
  | 'allow_trs_approximation'

export interface ApplySolvedBillboardOptions {
  readonly shearPolicy?: ShearHandlingPolicy
  readonly allowExternalTakeover?: boolean
}

export interface AppliedBillboardResult {
  readonly mode: 'exact_trs' | 'exact_affine_quad' | 'approximated_trs'
  readonly hasAnisotropicShear: boolean
  readonly maxMatrixElementError: number
  readonly affineQuadController?: Phaser4AffineQuadController
}

export interface Phaser4AffineQuadController {
  setAffine2D(matrix: ReadonlyAffine2D, depthSortKey?: number): PhaserControllerOperationResult
  setTRSMode(
    mode?: 'exact_trs' | 'approximated_trs',
    depthSortKey?: number,
  ): PhaserControllerOperationResult
  getRenderMode(): PhaserAdapterRenderMode
  detach(): PhaserControllerOperationResult
  notifyGameObjectDestroyed(): PhaserControllerOperationResult
  rebindRenderNode(options?: {
    readonly allowExternalTakeover?: boolean
  }): PhaserControllerOperationResult
  isAttached(): boolean
  isInternallyRegistered(): boolean
  isRenderNodeBound(): boolean
  getRenderNodeOwnershipState(): PhaserRenderNodeOwnershipSnapshot
  isDisposed(): boolean
  getLifecycleState(): PhaserControllerLifecycleState
  getDisposalReason(): PhaserControllerDisposalReason
  getOwnerGeneration(): number
  getLastOperationResult(): PhaserControllerOperationResult
  invalidateRenderState(): void
  getAffine2D(): Affine2D
  getQuadVertices(): Float32Array
  getLastRenderedQuad(): ProjectedQuad2D | null
  hasRenderedCurrentState(): boolean
  evaluateProjectedQuad(
    drawingContext?: PhaserDrawingContextLike,
    texturerNode?: PhaserTexturerNodeLike,
    parentMatrix?: PhaserMatrix2DLike,
  ): ProjectedQuad2D
  getProjectedQuad(
    drawingContext?: PhaserDrawingContextLike,
    texturerNode?: PhaserTexturerNodeLike,
    parentMatrix?: PhaserMatrix2DLike,
  ): ProjectedQuad2D
}
