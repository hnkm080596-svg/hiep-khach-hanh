// Palettes, noise helpers, cloud puff builders, and star/meteor specs for Ws3dPixelFxSky.
// Algorithms adapted cleanly from patch-gg/pixelfx (MIT License, Hugo Duprez / Sprite Fusion).

import type { Ws3dDayPhase } from './ws3dDayNight'

export const PIXELFX_SKY_WIDTH = 320
export const PIXELFX_SKY_HEIGHT = 180
export const SKY_DRAW_HORIZON_Y = 128

export const BAYER4: readonly (readonly number[])[] = [
  [0 / 16, 8 / 16, 2 / 16, 10 / 16],
  [12 / 16, 4 / 16, 14 / 16, 6 / 16],
  [3 / 16, 11 / 16, 1 / 16, 9 / 16],
  [15 / 16, 7 / 16, 13 / 16, 5 / 16],
]

export type RgbTuple = readonly [number, number, number]

export interface SkyPhasePalette {
  readonly stops: readonly [RgbTuple, RgbTuple, RgbTuple, RgbTuple, RgbTuple]
  readonly cloudShadow: RgbTuple
  readonly cloudRim: RgbTuple
  readonly celestialCore: RgbTuple
  readonly celestialHalo: RgbTuple
}

export const PHASE_PALETTES: Readonly<Record<Ws3dDayPhase, SkyPhasePalette>> = {
  night: {
    stops: [
      [13, 11, 20],
      [18, 15, 30],
      [24, 20, 43],
      [34, 29, 51],
      [45, 37, 66],
    ],
    cloudShadow: [22, 24, 42],
    cloudRim: [134, 148, 188],
    celestialCore: [240, 244, 232],
    celestialHalo: [148, 174, 212],
  },
  dawn: {
    stops: [
      [43, 51, 92],
      [77, 81, 122],
      [143, 100, 120],
      [212, 137, 108],
      [242, 190, 133],
    ],
    cloudShadow: [118, 89, 118],
    cloudRim: [246, 201, 157],
    celestialCore: [252, 238, 196],
    celestialHalo: [244, 178, 122],
  },
  noon: {
    stops: [
      [43, 97, 158],
      [67, 130, 186],
      [101, 163, 207],
      [147, 196, 222],
      [199, 226, 236],
    ],
    cloudShadow: [154, 184, 208],
    cloudRim: [245, 247, 242],
    celestialCore: [252, 246, 214],
    celestialHalo: [244, 218, 154],
  },
  dusk: {
    stops: [
      [33, 28, 61],
      [74, 42, 84],
      [140, 61, 89],
      [204, 104, 73],
      [236, 162, 90],
    ],
    cloudShadow: [86, 48, 78],
    cloudRim: [244, 159, 92],
    celestialCore: [250, 196, 128],
    celestialHalo: [232, 118, 88],
  },
}

export const STORM_DAY_STOPS: readonly [RgbTuple, RgbTuple, RgbTuple, RgbTuple, RgbTuple] = [
  [36, 44, 58],
  [52, 62, 78],
  [72, 84, 102],
  [94, 107, 124],
  [118, 130, 144],
]

export const STORM_NIGHT_STOPS: readonly [RgbTuple, RgbTuple, RgbTuple, RgbTuple, RgbTuple] = [
  [12, 14, 22],
  [16, 19, 30],
  [22, 26, 40],
  [30, 35, 52],
  [40, 46, 66],
]

export interface CloudSpec {
  readonly baseX: number
  readonly baseY: number
  readonly w: number
  readonly h: number
  readonly speed: number
  readonly layer: 0 | 1 | 2
  readonly seed: number
}

export interface StarSpec {
  readonly x: number
  readonly y: number
  readonly phase: number
  readonly size: 1 | 2
  readonly bright: number
}

export interface MeteorSpec {
  readonly seed: number
  readonly periodSec: number
  readonly offsetSec: number
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

export function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export function hash01(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453123
  return s - Math.floor(s)
}

function buildCloudSpecs(): readonly CloudSpec[] {
  const specs: CloudSpec[] = []
  const layerCounts = [5, 4, 3] as const
  const speeds = [1.2, 2.3, 3.8] as const
  const yRanges: readonly (readonly [number, number])[] = [
    [14, 34],
    [28, 54],
    [46, 70],
  ]
  for (let layer = 0 as 0 | 1 | 2; layer < 3; layer = (layer + 1) as 0 | 1 | 2) {
    const count = layerCounts[layer]
    const [yMin, yMax] = yRanges[layer]!
    for (let i = 0; i < count; i += 1) {
      const h0 = hash01(layer * 97 + i * 31 + 5)
      const h1 = hash01(layer * 53 + i * 19 + 11)
      specs.push({
        baseX: (i / count) * (PIXELFX_SKY_WIDTH + 96) + h0 * 32,
        baseY: yMin + h1 * (yMax - yMin),
        w: 38 + Math.round(h0 * 26) + layer * 10,
        h: 9 + Math.round(h1 * 5) + layer * 2,
        speed: speeds[layer]! * (0.85 + h0 * 0.3),
        layer,
        seed: layer * 101 + i * 37 + 7,
      })
    }
  }
  return specs
}

function buildStarSpecs(count: number): readonly StarSpec[] {
  const stars: StarSpec[] = []
  for (let i = 0; i < count; i += 1) {
    const rx = hash01(i * 17 + 3)
    const ry = hash01(i * 41 + 9)
    const rp = hash01(i * 73 + 13)
    stars.push({
      x: Math.floor(rx * PIXELFX_SKY_WIDTH),
      y: Math.floor(ry * 96),
      phase: rp * Math.PI * 2,
      size: i % 11 === 0 ? 2 : 1,
      bright: 0.45 + rp * 0.55,
    })
  }
  return stars
}

export const CLOUD_SPECS = buildCloudSpecs()
export const STAR_SPECS = buildStarSpecs(92)
export const METEOR_SPECS: readonly MeteorSpec[] = [
  { seed: 101, periodSec: 7.5, offsetSec: 1.2 },
  { seed: 239, periodSec: 11.2, offsetSec: 5.4 },
  { seed: 383, periodSec: 14.8, offsetSec: 9.1 },
]

export function buildCloudPuffs(spec: CloudSpec, cx: number, cy: number): readonly (readonly [number, number, number])[] {
  const puffs: [number, number, number][] = []
  const baseN = 4 + (spec.layer % 2)
  for (let k = 0; k < baseN; k += 1) {
    const f = (k + 0.5) / baseN
    const r = spec.h * (0.48 + 0.34 * Math.sin(Math.PI * f)) * (0.8 + 0.4 * hash01(spec.seed + k * 13))
    puffs.push([cx + spec.w * (f - 0.5), cy - r * 0.25, r])
  }
  for (let k = 0; k < 2; k += 1) {
    const f = 0.32 + hash01(spec.seed + 40 + k * 7) * 0.36
    const r = spec.h * (0.68 + 0.28 * hash01(spec.seed + 60 + k))
    puffs.push([cx + spec.w * (f - 0.5), cy - spec.h * 0.45 - r * 0.15, r])
  }
  return puffs
}

export function evalPuffEnvelope(
  px: number,
  puffs: readonly (readonly [number, number, number])[],
): { readonly top: number; readonly top2: number } {
  let top = Infinity
  let top2 = Infinity
  for (const [ox, oy, rad] of puffs) {
    const dx = px - ox
    if (dx * dx >= rad * rad) continue
    const yt = oy - Math.sqrt(rad * rad - dx * dx)
    if (yt < top) {
      top2 = top
      top = yt
    } else if (yt < top2) {
      top2 = yt
    }
  }
  return { top, top2 }
}

export function computeCloudPixelShade(input: {
  readonly x: number
  readonly y: number
  readonly px: number
  readonly top: number
  readonly span: number
  readonly lobeRow: number
  readonly celCx: number
  readonly celCy: number
  readonly celActive: boolean
  readonly nightWeight: number
}): number {
  const d = input.y + 0.5 - input.top
  const v = d / input.span
  const th = (BAYER4[input.y & 3]![input.x & 3] ?? 0) * 0.18
  let shade = d < 1.2 ? 1.0 : v < 0.28 + th ? 0.72 : v < 0.65 + th ? 0.34 : 0.0
  if (input.y === input.lobeRow) shade = Math.max(shade, 0.72)
  if (input.celActive && input.nightWeight > 0.35 && (d < 1.8 || input.y === input.lobeRow)) {
    const md = Math.hypot(input.px - input.celCx, input.y - input.celCy)
    if (md < 48) shade = Math.min(1.0, shade + (1 - md / 48) * 0.45)
  }
  return shade
}
