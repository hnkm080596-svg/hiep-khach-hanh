// Pure 2D matrix reading, render-state signatures, and 4-corner quad evaluation for Phaser 4.

import { affine2DToQuad } from '../math/affine2d'
import type { Affine2D, ProjectedQuad2D, ReadonlyAffine2D } from '../types/spatialTypes'
import type {
  PhaserAdapterRenderMode,
  PhaserDrawingContextLike,
  PhaserMatrix2DLike,
  PhaserQuadRenderableGameObjectLike,
  PhaserTexturerNodeLike,
} from './phaserTypes'

export function isValidFiniteAffine2D(mat: unknown): mat is ReadonlyAffine2D {
  if (!mat || typeof mat !== 'object') return false
  const m = mat as ReadonlyAffine2D
  return (
    Number.isFinite(m.a) &&
    Number.isFinite(m.b) &&
    Number.isFinite(m.c) &&
    Number.isFinite(m.d) &&
    Number.isFinite(m.tx) &&
    Number.isFinite(m.ty)
  )
}

export function readPhaserMatrix2D(mat?: PhaserMatrix2DLike): Affine2D {
  if (!mat) {
    return { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }
  }
  const arr = mat.matrix
  return {
    a: mat.a ?? arr?.[0] ?? 1,
    b: mat.b ?? arr?.[1] ?? 0,
    c: mat.c ?? arr?.[2] ?? 0,
    d: mat.d ?? arr?.[3] ?? 1,
    tx: mat.e ?? mat.tx ?? arr?.[4] ?? 0,
    ty: mat.f ?? mat.ty ?? arr?.[5] ?? 0,
  }
}

export function computeTrsMatrixFromGameObject(
  targetObj: PhaserQuadRenderableGameObjectLike,
): Affine2D {
  const rot = targetObj.rotation ?? 0
  const cosR = Math.cos(rot)
  const sinR = Math.sin(rot)
  const sx = targetObj.scaleX ?? 1
  const sy = targetObj.scaleY ?? 1
  return {
    a: cosR * sx,
    b: sinR * sx,
    c: -sinR * sy,
    d: cosR * sy,
    tx: targetObj.x,
    ty: targetObj.y,
  }
}

function sigVal(v: unknown, fallback: string | number | boolean = ''): string | number | boolean {
  return v === undefined || v === null ? fallback : (v as string | number | boolean)
}

function formatMatrixSig(m?: PhaserMatrix2DLike): string {
  if (!m) return ''
  const r = readPhaserMatrix2D(m)
  return `${r.a},${r.b},${r.c},${r.d},${r.tx},${r.ty}`
}

export function computeRenderStateSignature(
  renderMode: PhaserAdapterRenderMode,
  currentMatrix: ReadonlyAffine2D,
  targetObj: PhaserQuadRenderableGameObjectLike,
  drawingContext?: PhaserDrawingContextLike,
  texturerNode?: PhaserTexturerNodeLike,
  parentMatrix?: Affine2D,
): string {
  const activeMat =
    renderMode === 'exact_affine_quad' ? currentMatrix : computeTrsMatrixFromGameObject(targetObj)
  const objFrame = targetObj.frame
  const texFrame = texturerNode?.frame
  const uv = texturerNode?.uvSource
  const cam = drawingContext?.camera
  const viewMat =
    cam && typeof cam.getViewMatrix === 'function'
      ? cam.getViewMatrix(!drawingContext?.useCanvas)
      : undefined
  const pc = targetObj.parentContainer

  return [
    renderMode,
    activeMat.a,
    activeMat.b,
    activeMat.c,
    activeMat.d,
    activeMat.tx,
    activeMat.ty,
    Boolean(targetObj.flipX),
    Boolean(targetObj.flipY),
    sigVal(targetObj.originX, 0.5),
    sigVal(targetObj.originY, 0.5),
    sigVal(targetObj.displayOriginX),
    sigVal(targetObj.displayOriginY),
    sigVal(targetObj.width),
    sigVal(targetObj.height),
    sigVal(targetObj.scrollFactorX, 1),
    sigVal(targetObj.scrollFactorY, 1),
    sigVal(objFrame?.realWidth),
    sigVal(objFrame?.realHeight),
    Boolean(objFrame?.customPivot),
    sigVal(objFrame?.x),
    sigVal(objFrame?.y),
    sigVal(objFrame?.cutX),
    sigVal(objFrame?.cutY),
    sigVal(texturerNode?.frameWidth),
    sigVal(texturerNode?.frameHeight),
    sigVal(uv?.x),
    sigVal(uv?.y),
    sigVal(texFrame?.realWidth),
    sigVal(texFrame?.realHeight),
    Boolean(texFrame?.customPivot),
    sigVal(cam?.scrollX),
    sigVal(cam?.scrollY),
    sigVal(cam?.zoom),
    sigVal(cam?.rotation),
    formatMatrixSig(viewMat),
    formatMatrixSig(parentMatrix),
    pc ? `${pc.x},${pc.y},${sigVal(pc.rotation, 0)},${sigVal(pc.scaleX, 1)},${sigVal(pc.scaleY, 1)}` : '',
  ].join('|')
}

function computeCameraMatrix(
  targetObj: PhaserQuadRenderableGameObjectLike,
  drawingContext?: PhaserDrawingContextLike,
): Affine2D {
  const camera = drawingContext?.camera
  if (!camera) return { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }

  const viewMat =
    typeof camera.getViewMatrix === 'function'
      ? readPhaserMatrix2D(camera.getViewMatrix(!drawingContext?.useCanvas))
      : { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }
  const sx = (camera.scrollX ?? 0) * (1.0 - (targetObj.scrollFactorX ?? 1))
  const sy = (camera.scrollY ?? 0) * (1.0 - (targetObj.scrollFactorY ?? 1))

  return {
    a: viewMat.a,
    b: viewMat.b,
    c: viewMat.c,
    d: viewMat.d,
    tx: viewMat.a * sx + viewMat.c * sy + viewMat.tx,
    ty: viewMat.b * sx + viewMat.d * sy + viewMat.ty,
  }
}

export function evaluateProjectedQuadInternal(
  activeSpriteMatrix: ReadonlyAffine2D,
  targetObj: PhaserQuadRenderableGameObjectLike,
  drawingContext?: PhaserDrawingContextLike,
  texturerNode?: PhaserTexturerNodeLike,
  parentMatrix?: PhaserMatrix2DLike,
): ProjectedQuad2D {
  const frame = texturerNode?.frame ?? targetObj.frame
  const uvSource = texturerNode?.uvSource
  const frameX = uvSource?.x ?? 0
  const frameY = uvSource?.y ?? 0
  const frameW = texturerNode?.frameWidth ?? frame?.realWidth ?? targetObj.width ?? 64
  const frameH = texturerNode?.frameHeight ?? frame?.realHeight ?? targetObj.height ?? 64
  const realW = frame?.realWidth ?? frameW
  const realH = frame?.realHeight ?? frameH

  const displayOriginX = targetObj.displayOriginX ?? (targetObj.originX ?? 0.5) * realW
  const displayOriginY = targetObj.displayOriginY ?? (targetObj.originY ?? 0.5) * realH
  const customPivot = frame?.customPivot ?? false

  let x = -displayOriginX + frameX
  let y = -displayOriginY + frameY
  let flipX = 1
  let flipY = 1
  if (targetObj.flipX) {
    if (!customPivot) x += -realW + displayOriginX * 2
    flipX = -1
  }
  if (targetObj.flipY) {
    if (!customPivot) y += -realH + displayOriginY * 2
    flipY = -1
  }

  let calc = computeCameraMatrix(targetObj, drawingContext)
  if (parentMatrix) {
    const pm = readPhaserMatrix2D(parentMatrix)
    calc = {
      a: calc.a * pm.a + calc.c * pm.b,
      b: calc.b * pm.a + calc.d * pm.b,
      c: calc.a * pm.c + calc.c * pm.d,
      d: calc.b * pm.c + calc.d * pm.d,
      tx: calc.a * pm.tx + calc.c * pm.ty + calc.tx,
      ty: calc.b * pm.tx + calc.d * pm.ty + calc.ty,
    }
  }

  const spA = activeSpriteMatrix.a * flipX
  const spB = activeSpriteMatrix.b * flipX
  const spC = activeSpriteMatrix.c * flipY
  const spD = activeSpriteMatrix.d * flipY

  const finalMat: Affine2D = {
    a: calc.a * spA + calc.c * spB,
    b: calc.b * spA + calc.d * spB,
    c: calc.a * spC + calc.c * spD,
    d: calc.b * spC + calc.d * spD,
    tx: calc.a * activeSpriteMatrix.tx + calc.c * activeSpriteMatrix.ty + calc.tx,
    ty: calc.b * activeSpriteMatrix.tx + calc.d * activeSpriteMatrix.ty + calc.ty,
  }

  const projected = affine2DToQuad(finalMat, x, y, x + frameW, y + frameH)
  const camera = drawingContext?.camera
  const onlyTranslate =
    finalMat.a === 1 && finalMat.b === 0 && finalMat.c === 0 && finalMat.d === 1
  if (camera && typeof targetObj.willRoundVertices === 'function' && targetObj.willRoundVertices(camera, onlyTranslate)) {
    return {
      tlX: Math.round(projected.tlX),
      tlY: Math.round(projected.tlY),
      blX: Math.round(projected.blX),
      blY: Math.round(projected.blY),
      brX: Math.round(projected.brX),
      brY: Math.round(projected.brY),
      trX: Math.round(projected.trX),
      trY: Math.round(projected.trY),
      determinant: projected.determinant,
      chirality: projected.chirality,
    }
  }
  return projected
}
