// 8-direction procedural Level B (128x128) placeholder canvas texture generator.

import {
  COMPASS_DIRECTIONS,
  WUXIA_LEVEL_B_CELL_SIZE,
  WUXIA_LEVEL_B_FOOT_PIVOT,
  type CompassDirection,
  type WuxiaSpriteFilterMode,
} from './wuxiaSpritePack'

export const PHASER_LINEAR_FILTER = 0
export const PHASER_NEAREST_FILTER = 1

export interface SpriteTextureLike {
  setFilter?(filterMode: number): void
  add?(
    name: string | number,
    sourceIndex: number,
    x: number,
    y: number,
    width: number,
    height: number,
  ): unknown
}

export interface SpriteTextureManagerLike {
  exists(key: string): boolean
  get?(key: string): SpriteTextureLike | undefined
  addSpriteSheet?(
    key: string,
    source: HTMLImageElement | SpriteTextureLike,
    config: { readonly frameWidth: number; readonly frameHeight: number },
  ): SpriteTextureLike | null
  addCanvas?(key: string, source: HTMLCanvasElement, skipCache?: boolean): SpriteTextureLike | null
}

export interface SpriteAnimManagerLike {
  exists(key: string): boolean
  create(config: {
    readonly key: string
    readonly frames: readonly { readonly key: string; readonly frame: number }[]
    readonly frameRate: number
    readonly repeat: number
  }): unknown
}

export interface SpriteHostAdapter {
  readonly textures: SpriteTextureManagerLike
  readonly anims?: SpriteAnimManagerLike
}

const COMPASS_ANGLE_RAD: Readonly<Record<CompassDirection, number>> = {
  east: 0,
  'south-east': Math.PI * 0.25,
  south: Math.PI * 0.5,
  'south-west': Math.PI * 0.75,
  west: Math.PI,
  'north-west': -Math.PI * 0.75,
  north: -Math.PI * 0.5,
  'north-east': -Math.PI * 0.25,
}

export function applyTextureFilter(
  tex: SpriteTextureLike | null | undefined,
  filterMode: WuxiaSpriteFilterMode,
): void {
  tex?.setFilter?.(filterMode === 'LINEAR' ? PHASER_LINEAR_FILTER : PHASER_NEAREST_FILTER)
}

export function applyNearestFilter(tex: SpriteTextureLike | null | undefined): void {
  applyTextureFilter(tex, 'NEAREST')
}

export function compositeLayerImagesToCanvas(
  images: readonly HTMLImageElement[],
  cellSize: number,
  frameCount: number,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || images.length === 0) return null
  const width = Math.max(cellSize * frameCount, ...images.map((im) => im.naturalWidth || cellSize))
  const height = Math.max(cellSize, ...images.map((im) => im.naturalHeight || cellSize))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.imageSmoothingEnabled = false
  for (const img of images) {
    ctx.drawImage(img, 0, 0)
  }
  return canvas
}

function buildPlaceholderCanvas(
  direction: CompassDirection,
  tintHex: number,
  cellSize: number,
  footPivot: { readonly x: number; readonly y: number },
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = cellSize
  canvas.height = cellSize
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.imageSmoothingEnabled = false

  const cx = Math.round(cellSize * footPivot.x)
  const cy = Math.round(cellSize * footPivot.y)
  const r = (tintHex >> 16) & 0xff
  const g = (tintHex >> 8) & 0xff
  const b = tintHex & 0xff

  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)'
  ctx.beginPath()
  ctx.ellipse(cx, cy, 18, 10, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = `rgb(${r}, ${g}, ${b})`
  ctx.strokeStyle = '#181410'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.ellipse(cx, cy - 22, 13, 21, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = '#ead8bc'
  ctx.beginPath()
  ctx.arc(cx, cy - 48, 9, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  const angle = COMPASS_ANGLE_RAD[direction]
  const tipX = cx + Math.cos(angle) * 22
  const tipY = cy - 4 + Math.sin(angle) * 0.62 * 22
  ctx.fillStyle = '#f2c96e'
  ctx.beginPath()
  ctx.arc(tipX, tipY, 4.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  return canvas
}

export function ensurePlaceholderTextures(
  host: SpriteHostAdapter | undefined,
  packId: string,
  tintHex: number,
): Readonly<Partial<Record<CompassDirection, string>>> {
  const keys: Partial<Record<CompassDirection, string>> = {}
  if (!host) return keys

  for (const dir of COMPASS_DIRECTIONS) {
    const texKey = `wuxia_placeholder:${packId}:${dir}`
    if (!host.textures.exists(texKey)) {
      const canvas = buildPlaceholderCanvas(
        dir,
        tintHex,
        WUXIA_LEVEL_B_CELL_SIZE,
        WUXIA_LEVEL_B_FOOT_PIVOT,
      )
      if (canvas && host.textures.addCanvas) {
        const tex = host.textures.addCanvas(texKey, canvas)
        tex?.add?.(0, 0, 0, 0, WUXIA_LEVEL_B_CELL_SIZE, WUXIA_LEVEL_B_CELL_SIZE)
        applyNearestFilter(tex)
      }
    } else {
      applyNearestFilter(host.textures.get?.(texKey))
    }
    if (host.textures.exists(texKey)) {
      keys[dir] = texKey
    }
  }
  return keys
}
