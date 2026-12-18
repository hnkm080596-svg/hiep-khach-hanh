// Pure geometry constants for 5-Chapter Luyen The figures: blood vessels, 8 meridians,
// Golden-Jade 9-Ring Dantian (Ch.3), 5 organs (Ch.4), and 9-Tier Golden Vajra Aura (Ch.5).
import type { MeridianId } from '@/core/body/BodyMeridiansV3'

export const VESSEL_PATHS: readonly { readonly w: number; readonly d: string }[] = [
  { w: 4.5, d: 'M712,568 C690,605 640,650 620,690 C600,728 610,770 600,815 C596,838 602,858 598,872' },
  { w: 4, d: 'M712,568 C645,555 575,530 500,505 C445,487 385,465 340,487 C305,505 285,545 275,590 C262,645 235,695 205,735 C185,762 168,795 160,822' },
  { w: 4, d: 'M712,568 C745,552 790,520 830,490 C865,465 895,485 905,530 C918,585 940,645 955,690 C972,735 1005,765 1022,790 C1038,812 1050,828 1058,845' },
  { w: 3, d: 'M712,568 C670,590 610,610 570,635 C540,655 535,690 545,720 C552,745 540,768 545,790' },
  { w: 3, d: 'M712,568 C745,595 780,620 800,650 C818,678 812,710 822,735 C830,758 825,782 832,800' },
  { w: 3, d: 'M712,575 C690,640 650,690 660,735 C668,775 640,800 648,830' },
  { w: 2.5, d: 'M712,565 C655,555 585,545 530,540 C490,536 450,548 430,575 C410,602 405,640 415,672' },
  { w: 2.5, d: 'M712,565 C760,552 820,540 860,550 C895,560 915,590 910,625 C905,655 915,685 908,715' },
  { w: 3, d: 'M712,570 C655,585 585,615 540,645 C505,670 495,705 505,738 C513,765 500,790 508,815' },
  { w: 3, d: 'M712,570 C760,590 815,620 845,655 C872,685 868,720 878,750 C886,775 880,800 888,822' },
  { w: 2.5, d: 'M712,568 C660,560 590,548 535,552 C490,556 455,575 440,605 C425,635 430,668 445,695' },
  { w: 2.5, d: 'M712,568 C768,558 835,552 875,565 C910,577 928,608 922,645 C917,678 925,708 918,738' },
  { w: 3, d: 'M712,565 C640,540 540,512 465,495 C405,480 350,485 320,515 C295,540 282,578 278,618' },
  { w: 3, d: 'M712,565 C780,542 855,515 900,500 C940,487 968,505 978,545 C988,585 990,630 985,672' },
  { w: 2.5, d: 'M712,575 C685,630 640,675 615,720 C595,755 600,795 592,828' },
  { w: 2.5, d: 'M712,575 C738,632 782,678 805,722 C825,758 818,798 828,832' },
  { w: 2, d: 'M340,487 C325,512 310,542 300,572' },
  { w: 2, d: 'M905,530 C918,555 925,575 930,600' },
  { w: 2, d: 'M275,590 C255,628 232,668 215,700' },
  { w: 2, d: 'M955,690 C972,722 995,752 1012,772' },
  { w: 2, d: 'M160,822 C152,842 146,860 142,876' },
  { w: 2, d: 'M1058,845 C1066,862 1072,876 1075,890' },
]

export const MERIDIAN_LOOP_ORDER: readonly MeridianId[] = [
  'nham',
  'doi',
  'am_kieu',
  'am_duy',
  'duong_duy',
  'duong_kieu',
  'xung',
  'doc',
]

export const MERIDIAN_POINTS: readonly (readonly [number, number])[] = [
  [17.64, 28.25],
  [44.07, 46.42],
  [29.83, 61.97],
  [14.46, 83.33],
  [90.57, 85.31],
  [59.26, 59.51],
  [93.0, 27.72],
  [51.76, 17.28],
]

const MERIDIAN_LINKS = [
  { from: 7, to: 0, seed: 88, ctrl: [33, 28] as [number, number] },
  { from: 0, to: 1, seed: 88, ctrl: [33, 36] as [number, number] },
  { from: 1, to: 2, seed: 88, ctrl: [38, 55] as [number, number] },
  { from: 2, to: 3, seed: 88, ctrl: [20, 74] as [number, number] },
  { from: 3, to: 4, seed: 88, ctrl: [52, 82] as [number, number] },
  { from: 4, to: 5, seed: 88, ctrl: [78, 73] as [number, number] },
  { from: 5, to: 6, seed: 88, ctrl: [79, 45] as [number, number] },
  { from: 6, to: 7, seed: 88, ctrl: [72, 23] as [number, number] },
] as const

// Sequential loop links starting at Nham (0->1->2->...->7) with closing Doc->Nham (7->0) last.
export const ORDERED_MERIDIAN_LINKS = [
  MERIDIAN_LINKS[1],
  MERIDIAN_LINKS[2],
  MERIDIAN_LINKS[3],
  MERIDIAN_LINKS[4],
  MERIDIAN_LINKS[5],
  MERIDIAN_LINKS[6],
  MERIDIAN_LINKS[7],
  MERIDIAN_LINKS[0],
] as const

const BEND_DEFAULTS: Record<string, readonly [number, number]> = {
  '0-1:d1': [29.64, 31.77], '0-1:d2': [36.76, 32.65], '0-1:d3': [39.2, 37.95], '0-1:d4': [46.14, 36.51],
  '1-2:d1': [47.26, 54.99], '1-2:d2': [38.45, 53.63], '1-2:d3': [41.08, 59.07],
  '2-3:d1': [20.83, 61.49], '2-3:d2': [20.08, 68.89], '2-3:d3': [14.64, 70.25], '2-3:d4': [16.92, 78.91],
  '3-4:d1': [23.45, 69.78], '3-4:d2': [39.76, 65.35], '3-4:d3': [53.82, 63.23], '3-4:d4': [78.76, 73.5],
  '4-5:d1': [86.44, 75.45], '4-5:d2': [82.13, 68.74], '4-5:d3': [72.76, 65.84], '4-5:d4': [73.13, 60.86],
  '5-6:d1': [50.45, 45.3], '5-6:d2': [57.38, 37.64], '5-6:d3': [78.19, 38.89], '5-6:d4': [92.25, 33.78],
  '6-7:d1': [90.0, 33.46], '6-7:d2': [79.88, 35.99], '6-7:d3': [60.2, 35.44], '6-7:d4': [49.89, 32.06],
  '7-0:d1': [49.32, 24.51], '7-0:d2': [45.39, 29.93], '7-0:d3': [45.95, 33.55], '7-0:d4': [34.51, 28.49],
}

function seededJitter(seed: number, i: number): number {
  const v = Math.sin(seed * 97.31 + i * 53.77) * 43758.5453
  return (v - Math.floor(v)) * 2 - 1
}

export function buildMeridianChannelDots(
  link: { readonly from: number; readonly to: number; readonly seed: number; readonly ctrl?: readonly [number, number] },
): [number, number][] {
  const a = MERIDIAN_POINTS[link.from] ?? [50, 50]
  const b = MERIDIAN_POINTS[link.to] ?? [50, 50]
  const dots: [number, number][] = [[a[0], a[1]]]
  for (let i = 1; i <= 4; i += 1) {
    const key = `${link.from}-${link.to}:d${i}`
    const baked = BEND_DEFAULTS[key]
    if (baked) {
      dots.push([baked[0], baked[1]])
      continue
    }
    const t = i / 5
    const c = link.ctrl ?? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    const u = 1 - t
    const px = u * u * a[0] + 2 * u * t * c[0] + t * t * b[0]
    const py = u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy) || 1
    const side = i % 2 === 0 ? 1 : -1
    const amp = 1 + Math.abs(seededJitter(link.seed, i)) * 2.5
    dots.push([
      px + (-dy / len) * side * amp + seededJitter(link.seed + 5, i) * 1.5,
      py + (dx / len) * side * amp + seededJitter(link.seed + 7, i) * 1.5,
    ])
  }
  dots.push([b[0], b[1]])
  return dots
}

export const DANTIAN_CENTER = { x: 50, y: 53.5 } as const

// 9 concentric Qi circulation rings for Ch.3 Cuu Chuyen Chan Khi (radius in 0..100 SVG space).
export const CUU_CHUYEN_RINGS: readonly {
  readonly index: number
  readonly r: number
  readonly dash: string
  readonly durationSec: number
  readonly reverse: boolean
}[] = Array.from({ length: 9 }, (_, idx) => ({
  index: idx + 1,
  r: Number((4.8 + idx * 2.25).toFixed(2)),
  dash: idx % 2 === 0 ? '4.5 2.2' : '7.0 2.6',
  durationSec: 12 + idx * 3,
  reverse: idx % 2 === 1,
}))

// 4 nine-step milestones (9 / 18 / 27 / 36) positioned around the Dantian outer seal ring.
export const CUU_CHUYEN_MILESTONES: readonly {
  readonly step: 9 | 18 | 27 | 36
  readonly tier: 1 | 2 | 3 | 4
  readonly x: number
  readonly y: number
}[] = [
  { step: 9, tier: 1, x: 50, y: 26.2 },
  { step: 18, tier: 2, x: 77.3, y: 53.5 },
  { step: 27, tier: 3, x: 50, y: 80.8 },
  { step: 36, tier: 4, x: 22.7, y: 53.5 },
]

export const TRIEU_DAN_CORE_CENTER = { x: 50, y: 50.2 } as const
export const TRIEU_DAN_ORGAN_META = [
  { id: 'tam', x: 50, y: 38.6 },
  { id: 'phe', x: 60.4, y: 45.2 },
  { id: 'ty', x: 57.2, y: 59.0 },
  { id: 'than', x: 42.8, y: 59.0 },
  { id: 'can', x: 39.6, y: 45.2 },
] as const

export const KIM_CANG_CENTER = { x: 50, y: 48.0 } as const

export const KIM_CANG_SEAL_NODES: readonly {
  readonly step: number
  readonly x: number
  readonly y: number
}[] = Array.from({ length: 9 }, (_, i) => {
  const rad = ((-90 + i * 40) * Math.PI) / 180
  return {
    step: i + 1,
    x: Number((KIM_CANG_CENTER.x + Math.cos(rad) * 35.5).toFixed(2)),
    y: Number((KIM_CANG_CENTER.y + Math.sin(rad) * 35.5).toFixed(2)),
  }
})

export const KIM_CANG_OCTAGON_POINTS = Array.from({ length: 8 }, (_, i) => {
  const rad = ((-90 + i * 45) * Math.PI) / 180
  return `${(KIM_CANG_CENTER.x + Math.cos(rad) * 28.5).toFixed(2)},${(KIM_CANG_CENTER.y + Math.sin(rad) * 28.5).toFixed(2)}`
}).join(' ')
