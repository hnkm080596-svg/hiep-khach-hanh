// Phaser 4 sprite SVD/TRS applicators for SolvedBillboardTransform25D.

import type { SolvedBillboardTransform25D } from '../billboard/billboardTypes'
import { decomposeAffine2DToSVD } from '../math/affine2d'
import type { Affine2DSvdDecomposition, ReadonlyAffine2D } from '../types/spatialTypes'
import {
  getAttachedAffineQuadController,
  getRegisteredAffineQuadController,
  inspectPhaserGameObjectLifecycle,
} from './phaserLifecycle'
import { attachPhaser4AffineQuadTransformer } from './phaserQuadController'
import { isValidFiniteAffine2D } from './phaserQuadEval'
import {
  inspectPhaserTransformerSlot,
  supportsPhaser4AffineQuadRenderNode,
} from './phaserSlotInspect'
import type {
  AppliedBillboardResult,
  ApplySolvedBillboardOptions,
  PhaserTransformTargetLike,
  ShearHandlingPolicy,
} from './phaserTypes'

function applySpriteFlipAndDepth(
  sprite: PhaserTransformTargetLike,
  flipX: boolean,
  flipY: boolean,
  depth?: number,
): void {
  if (typeof sprite.setFlip === 'function') {
    sprite.setFlip(flipX, flipY)
  } else {
    if (sprite.flipX !== undefined) sprite.flipX = flipX
    if (sprite.flipY !== undefined) sprite.flipY = flipY
  }
  if (depth !== undefined) {
    if (typeof sprite.setDepth === 'function') sprite.setDepth(depth)
    else sprite.depth = depth
  }
}

export function applySVDTransformToContainerAndSprite(
  parentContainer: PhaserTransformTargetLike,
  childSprite: PhaserTransformTargetLike,
  svdOrMatrix: Affine2DSvdDecomposition | ReadonlyAffine2D,
  depthSortKey?: number,
): Affine2DSvdDecomposition {
  const svd: Affine2DSvdDecomposition =
    'outerRotationRad' in svdOrMatrix ? svdOrMatrix : decomposeAffine2DToSVD(svdOrMatrix)

  parentContainer.x = svd.tx
  parentContainer.y = svd.ty
  parentContainer.rotation = svd.outerRotationRad
  parentContainer.scaleX = svd.scaleX
  parentContainer.scaleY = svd.scaleY
  if (depthSortKey !== undefined) {
    if (typeof parentContainer.setDepth === 'function') parentContainer.setDepth(depthSortKey)
    else parentContainer.depth = depthSortKey
  }

  childSprite.x = 0
  childSprite.y = 0
  childSprite.rotation = svd.innerRotationRad
  childSprite.scaleX = 1
  childSprite.scaleY = 1
  applySpriteFlipAndDepth(childSprite, false, false)
  return svd
}

function validateBillboardPreflight(
  sprite: PhaserTransformTargetLike,
  solved: SolvedBillboardTransform25D,
  options?: ApplySolvedBillboardOptions,
): { readonly requiresFullAffine: boolean; readonly maxTrsError: number; readonly policy: ShearHandlingPolicy } {
  const liveness = inspectPhaserGameObjectLifecycle(sprite)
  if (!liveness.canAttach || liveness.isDestroyed) {
    throw new Error(`applySolvedBillboardToSprite: unusable GameObject (${liveness.status}).`)
  }
  if (!solved || typeof solved !== 'object') {
    throw new Error('applySolvedBillboardToSprite: solved transform is invalid.')
  }
  const { directTRS, affine2D, depthSortKey } = solved
  if (
    !isValidFiniteAffine2D(affine2D) ||
    !Number.isFinite(directTRS.x) ||
    !Number.isFinite(directTRS.y) ||
    !Number.isFinite(directTRS.rotationRad) ||
    !Number.isFinite(directTRS.scaleX) ||
    !Number.isFinite(directTRS.scaleY) ||
    !Number.isFinite(depthSortKey)
  ) {
    throw new Error('applySolvedBillboardToSprite: solved transform contains non-finite values.')
  }
  const detAffine = affine2D.a * affine2D.d - affine2D.b * affine2D.c
  if (!solved.isIntentionalEdgeOnMode && Math.abs(detAffine) <= 1e-6) {
    throw new Error(`applySolvedBillboardToSprite: singular affine2D (det=${detAffine}).`)
  }

  const trsCos = Math.cos(directTRS.rotationRad)
  const trsSin = Math.sin(directTRS.rotationRad)
  const maxTrsError = Math.max(
    Math.abs(affine2D.a - trsCos * directTRS.scaleX),
    Math.abs(affine2D.b - trsSin * directTRS.scaleX),
    Math.abs(affine2D.c - -trsSin * directTRS.scaleY),
    Math.abs(affine2D.d - trsCos * directTRS.scaleY),
  )
  const requiresFullAffine = solved.hasAnisotropicShear || maxTrsError > 1e-5
  const policy: ShearHandlingPolicy = options?.shearPolicy ?? 'auto_attach_affine_quad'

  if (requiresFullAffine && policy === 'throw_on_shear') {
    throw new Error(`applySolvedBillboardToSprite: mode "${solved.mode}" has anisotropic shear.`)
  }
  if (
    requiresFullAffine &&
    policy === 'auto_attach_affine_quad' &&
    !supportsPhaser4AffineQuadRenderNode(sprite)
  ) {
    throw new Error('applySolvedBillboardToSprite: sprite lacks Phaser 4 RenderNode capability.')
  }

  const slotInspection = inspectPhaserTransformerSlot(sprite)
  if (slotInspection.classification === 'external_custom_transformer' && !options?.allowExternalTakeover) {
    slotInspection.registeredVfxController?.getRenderNodeOwnershipState()
    throw new Error('applySolvedBillboardToSprite: Transformer RenderNode slot owned externally.')
  }

  return { requiresFullAffine, maxTrsError, policy }
}

export function applySolvedBillboardToSprite(
  sprite: PhaserTransformTargetLike,
  solved: SolvedBillboardTransform25D,
  options?: ApplySolvedBillboardOptions,
): AppliedBillboardResult {
  const { requiresFullAffine, maxTrsError, policy } = validateBillboardPreflight(sprite, solved, options)
  const prevState = {
    x: sprite.x,
    y: sprite.y,
    rotation: sprite.rotation,
    scaleX: sprite.scaleX,
    scaleY: sprite.scaleY,
    flipX: sprite.flipX,
    flipY: sprite.flipY,
    depth: sprite.depth,
  }
  const rollback = (): void => {
    sprite.x = prevState.x
    sprite.y = prevState.y
    sprite.rotation = prevState.rotation
    sprite.scaleX = prevState.scaleX
    sprite.scaleY = prevState.scaleY
    applySpriteFlipAndDepth(sprite, Boolean(prevState.flipX), Boolean(prevState.flipY), prevState.depth)
  }

  if (requiresFullAffine && policy === 'auto_attach_affine_quad') {
    const controller = attachPhaser4AffineQuadTransformer(sprite, solved.affine2D, {
      requireRenderNodeCapability: true,
      allowExternalTakeover: options?.allowExternalTakeover,
    })
    applySpriteFlipAndDepth(sprite, false, false)
    const setRes = controller.setAffine2D(solved.affine2D, solved.depthSortKey)
    if (!setRes.ok || !controller.isAttached() || !controller.isRenderNodeBound()) {
      rollback()
      throw new Error(`applySolvedBillboardToSprite: setAffine2D failed (${setRes.status}).`)
    }
    return {
      mode: 'exact_affine_quad',
      hasAnisotropicShear: true,
      maxMatrixElementError: 0,
      affineQuadController: controller,
    }
  }

  const resolvedMode: 'exact_trs' | 'approximated_trs' = requiresFullAffine ? 'approximated_trs' : 'exact_trs'
  const registeredCtrl = getRegisteredAffineQuadController(sprite)
  if (registeredCtrl && !registeredCtrl.isRenderNodeBound()) {
    const rebindRes = registeredCtrl.rebindRenderNode({
      allowExternalTakeover: Boolean(options?.allowExternalTakeover),
    })
    if (!rebindRes.ok || !registeredCtrl.isAttached()) {
      throw new Error(`applySolvedBillboardToSprite: rebind failed (${rebindRes.status}).`)
    }
  }

  sprite.x = solved.directTRS.x
  sprite.y = solved.directTRS.y
  sprite.rotation = solved.directTRS.rotationRad
  sprite.scaleX = solved.directTRS.scaleX
  sprite.scaleY = solved.directTRS.scaleY
  applySpriteFlipAndDepth(sprite, false, false, solved.depthSortKey)

  const attached = getAttachedAffineQuadController(sprite)
  if (attached) {
    const trsRes = attached.setTRSMode(resolvedMode, solved.depthSortKey)
    if (!trsRes.ok || !attached.isAttached() || !attached.isRenderNodeBound()) {
      rollback()
      throw new Error(`applySolvedBillboardToSprite: setTRSMode failed (${trsRes.status}).`)
    }
  }

  return {
    mode: resolvedMode,
    hasAnisotropicShear: requiresFullAffine,
    maxMatrixElementError: requiresFullAffine ? maxTrsError : 0,
    affineQuadController: attached,
  }
}

export function applySolvedBillboardTRSApproximation(
  sprite: PhaserTransformTargetLike,
  solved: SolvedBillboardTransform25D,
  options?: { readonly allowExternalTakeover?: boolean },
): AppliedBillboardResult {
  return applySolvedBillboardToSprite(sprite, solved, {
    shearPolicy: 'allow_trs_approximation',
    allowExternalTakeover: options?.allowExternalTakeover,
  })
}
