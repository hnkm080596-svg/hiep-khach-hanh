// Polygon validation rules (SPEC v2.3 section 4.3).
// Port + extension of the proven lab validator (game/labs/vong-thien-walk/editor-model.ts):
// 3-512 vertices, finite in-bounds coordinates, no duplicates, no self-intersection,
// usable area, hole containment. Extended with per-domain error reporting for the editor.

import type { McsPolygon } from '../domain/sceneDocument'
import {
  boundingBox,
  hasDuplicateVertices,
  polygonArea,
  polygonContainedIn,
  polygonSelfIntersects,
} from './primitives'

export const MIN_VERTICES = 3
export const MAX_VERTICES = 512
/** Minimum usable polygon area in world units^2 (lab kernel uses area >= 2 px^2). */
export const MIN_AREA_SQ_UNITS = 2

export type PolygonRuleId =
  | 'vertexCount'
  | 'finiteVertices'
  | 'duplicateVertices'
  | 'selfIntersection'
  | 'areaTooSmall'
  | 'outOfBounds'
  | 'holeNotContained'

export interface PolygonRuleViolation {
  readonly ruleId: PolygonRuleId
  readonly message: string
}

export interface PolygonBounds {
  readonly width: number
  readonly height: number
}

/**
 * Validates one polygon against the shared rule set.
 * `bounds` = projected canvas limits; pass `skipBounds: true` for structural checks on
 * world-plane polygons (bounds only apply to projected space once tier offsets exist).
 */
export function validatePolygon(
  poly: McsPolygon,
  bounds: PolygonBounds,
  options: {
    readonly isHole?: boolean
    readonly container?: McsPolygon
    readonly skipBounds?: boolean
  } = {},
): readonly PolygonRuleViolation[] {
  const violations: PolygonRuleViolation[] = []
  if (poly.length < MIN_VERTICES || poly.length > MAX_VERTICES) {
    violations.push({
      ruleId: 'vertexCount',
      message: `Polygon needs ${MIN_VERTICES}-${MAX_VERTICES} vertices (got ${poly.length})`,
    })
    return violations
  }
  if (!poly.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))) {
    violations.push({ ruleId: 'finiteVertices', message: 'Vertices must be finite numbers' })
    return violations
  }
  if (hasDuplicateVertices(poly)) {
    violations.push({ ruleId: 'duplicateVertices', message: 'Duplicate vertices are not allowed' })
  }
  if (polygonSelfIntersects(poly)) {
    violations.push({ ruleId: 'selfIntersection', message: 'Polygon edges cannot cross or touch' })
  }
  if (polygonArea(poly) < MIN_AREA_SQ_UNITS) {
    violations.push({ ruleId: 'areaTooSmall', message: `Polygon area below ${MIN_AREA_SQ_UNITS} unit^2` })
  }
  const box = boundingBox(poly)
  if (!options.skipBounds && (box.minX < 0 || box.minY < 0 || box.maxX >= bounds.width || box.maxY >= bounds.height)) {
    violations.push({ ruleId: 'outOfBounds', message: 'Vertex outside canvas bounds' })
  }
  if (options.isHole && options.container && !polygonContainedIn(poly, options.container)) {
    violations.push({ ruleId: 'holeNotContained', message: 'Hole must lie fully inside its walk region' })
  }
  return violations
}
