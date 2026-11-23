// Phaser 4 Graphics and Rope 2.5D telegraph and ribbon renderers.

import { projectWorldToScreen } from '../projection/camera25dProjector'
import type { RibbonEdgeSample25D } from '../projection/curve3DRibbon'
import { PROJECTION_PRESETS } from '../projection/projectionPresets'
import type { Camera25DProjectionConfig, ReadonlyWorldVec3 } from '../types/spatialTypes'
import type { PhaserGraphicsLike, PhaserRopeLike } from './phaserTypes'

export function draw25DGroundCircleTelegraph(
  graphics: PhaserGraphicsLike,
  centerWorld: ReadonlyWorldVec3,
  radiusWorld: number,
  projection: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
  options: {
    readonly fillColor?: number
    readonly fillAlpha?: number
    readonly strokeColor?: number
    readonly strokeAlpha?: number
    readonly lineWidth?: number
    readonly segments?: number
  } = {},
): void {
  const segments = Math.max(12, options.segments ?? 36)
  graphics.beginPath()
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    const screen = projectWorldToScreen(
      {
        x: centerWorld.x + Math.cos(angle) * radiusWorld,
        y: centerWorld.y + Math.sin(angle) * radiusWorld,
        z: centerWorld.z,
      },
      projection,
    )
    if (i === 0) graphics.moveTo(screen.x, screen.y)
    else graphics.lineTo(screen.x, screen.y)
  }
  graphics.closePath()

  if (options.fillColor !== undefined && (options.fillAlpha ?? 0) > 0) {
    graphics.fillStyle(options.fillColor, options.fillAlpha ?? 0.25)
    graphics.fillPath()
  }
  if (options.strokeColor !== undefined && (options.strokeAlpha ?? 1) > 0) {
    graphics.lineStyle(options.lineWidth ?? 2, options.strokeColor, options.strokeAlpha ?? 0.85)
    graphics.strokePath()
  }
}

export function draw25DGroundConeTelegraph(
  graphics: PhaserGraphicsLike,
  originWorld: ReadonlyWorldVec3,
  worldYawRad: number,
  halfAngleRad: number,
  radiusWorld: number,
  projection: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
  options: {
    readonly fillColor?: number
    readonly fillAlpha?: number
    readonly strokeColor?: number
    readonly strokeAlpha?: number
    readonly lineWidth?: number
    readonly arcSegments?: number
  } = {},
): void {
  const segments = Math.max(8, options.arcSegments ?? 24)
  const originScreen = projectWorldToScreen(originWorld, projection)
  graphics.beginPath()
  graphics.moveTo(originScreen.x, originScreen.y)
  for (let i = 0; i <= segments; i++) {
    const thetaWorld = worldYawRad - halfAngleRad + (i / segments) * (2 * halfAngleRad)
    const screenPt = projectWorldToScreen(
      {
        x: originWorld.x + Math.cos(thetaWorld) * radiusWorld,
        y: originWorld.y + Math.sin(thetaWorld) * radiusWorld,
        z: originWorld.z,
      },
      projection,
    )
    graphics.lineTo(screenPt.x, screenPt.y)
  }
  graphics.closePath()

  if (options.fillColor !== undefined && (options.fillAlpha ?? 0) > 0) {
    graphics.fillStyle(options.fillColor, options.fillAlpha ?? 0.25)
    graphics.fillPath()
  }
  if (options.strokeColor !== undefined && (options.strokeAlpha ?? 1) > 0) {
    graphics.lineStyle(options.lineWidth ?? 2, options.strokeColor, options.strokeAlpha ?? 0.85)
    graphics.strokePath()
  }
}

export function draw25DRibbonStrip(
  graphics: PhaserGraphicsLike,
  samples: readonly RibbonEdgeSample25D[],
  options: {
    readonly fillColor: number
    readonly fillAlpha?: number
    readonly coreStrokeColor?: number
    readonly coreStrokeAlpha?: number
    readonly coreLineWidth?: number
  },
): void {
  const first = samples[0]
  if (samples.length < 2 || !first) return

  graphics.fillStyle(options.fillColor, options.fillAlpha ?? 0.85)
  graphics.beginPath()
  graphics.moveTo(first.left.x, first.left.y)
  for (let i = 1; i < samples.length; i++) {
    const s = samples[i]
    if (s) graphics.lineTo(s.left.x, s.left.y)
  }
  for (let i = samples.length - 1; i >= 0; i--) {
    const s = samples[i]
    if (s) graphics.lineTo(s.right.x, s.right.y)
  }
  graphics.closePath()
  graphics.fillPath()

  if (options.coreStrokeColor !== undefined && (options.coreStrokeAlpha ?? 1) > 0) {
    graphics.lineStyle(
      options.coreLineWidth ?? 2,
      options.coreStrokeColor,
      options.coreStrokeAlpha ?? 0.95,
    )
    graphics.beginPath()
    graphics.moveTo(first.center.x, first.center.y)
    for (let i = 1; i < samples.length; i++) {
      const s = samples[i]
      if (s) graphics.lineTo(s.center.x, s.center.y)
    }
    graphics.strokePath()
  }
}

export function writeRibbonStripToRopeVertices(
  rope: PhaserRopeLike,
  samples: readonly RibbonEdgeSample25D[],
): number {
  const applyCustomRibbonVertices = (): number => {
    const verts = rope.vertices
    const maxPairs = Math.min(samples.length, Math.floor(verts.length / 4))
    const originX = rope.x ?? 0
    const originY = rope.y ?? 0
    for (let i = 0; i < maxPairs; i++) {
      const s = samples[i]
      if (!s) continue
      const base = i * 4
      verts[base] = s.left.x - originX
      verts[base + 1] = s.left.y - originY
      verts[base + 2] = s.right.x - originX
      verts[base + 3] = s.right.y - originY
    }
    rope.dirty = false
    return maxPairs
  }

  rope.updateVertices = () => {
    applyCustomRibbonVertices()
  }
  return applyCustomRibbonVertices()
}
