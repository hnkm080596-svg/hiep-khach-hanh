// Pure geometry constants for 5-Chapter Luyen The figures (1024x936 aspect -> 1000x914 SVG viewBox):
// Ch.1 Ren Than blood vessels, Ch.2 Ky Kinh smooth splines & 8 acupoints,
// Ch.4 Ngu Khi anatomical calligraphy nodes & arterial blood vessels, Ch.5 Hon Nguyen 9 concentric rings.

import { HON_NGUYEN_RING_SPECS, type MeridianId, type OrganId } from '@/core/body/BodyMeridiansV3'

export const BODY_STAGE_VIEW_W = 1000
export const BODY_STAGE_VIEW_H = 914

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

// Original 8 acupoint anchor percentages aligned to silhouette-stance-v1.png.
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
  { ownerId: 'doc' as MeridianId, from: 7, to: 0, seed: 88, ctrl: [33, 28] as [number, number] },
  { ownerId: 'nham' as MeridianId, from: 0, to: 1, seed: 88, ctrl: [33, 36] as [number, number] },
  { ownerId: 'doi' as MeridianId, from: 1, to: 2, seed: 88, ctrl: [38, 55] as [number, number] },
  { ownerId: 'am_kieu' as MeridianId, from: 2, to: 3, seed: 88, ctrl: [20, 74] as [number, number] },
  { ownerId: 'am_duy' as MeridianId, from: 3, to: 4, seed: 88, ctrl: [52, 82] as [number, number] },
  { ownerId: 'duong_duy' as MeridianId, from: 4, to: 5, seed: 88, ctrl: [78, 73] as [number, number] },
  { ownerId: 'duong_kieu' as MeridianId, from: 5, to: 6, seed: 88, ctrl: [79, 45] as [number, number] },
  { ownerId: 'xung' as MeridianId, from: 6, to: 7, seed: 88, ctrl: [72, 23] as [number, number] },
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
  '1-2:d1': [43.2, 51.2], '1-2:d2': [40.6, 54.8], '1-2:d3': [37.4, 58.0], '1-2:d4': [33.8, 60.3],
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

export function toStageSvgPoint(pctPt: readonly [number, number]): readonly [number, number] {
  return [
    Number(((pctPt[0] / 100) * BODY_STAGE_VIEW_W).toFixed(1)),
    Number(((pctPt[1] / 100) * BODY_STAGE_VIEW_H).toFixed(1)),
  ]
}

// Builds a smooth Catmull-Rom cubic Bezier SVG path through waypoint dots in proportional 1000x914 space.
export function buildSmoothMeridianPath(pctDots: readonly (readonly [number, number])[]): string {
  const pts = pctDots.map(toStageSvgPoint)
  if (pts.length === 0) return ''
  if (pts.length === 1) return `M ${pts[0]![0]} ${pts[0]![1]}`
  const segs: string[] = [`M ${pts[0]![0]} ${pts[0]![1]}`]
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[Math.max(0, i - 1)]!
    const p1 = pts[i]!
    const p2 = pts[i + 1]!
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!
    const c1x = Number((p1[0] + (p2[0] - p0[0]) / 6).toFixed(1))
    const c1y = Number((p1[1] + (p2[1] - p0[1]) / 6).toFixed(1))
    const c2x = Number((p2[0] - (p3[0] - p1[0]) / 6).toFixed(1))
    const c2y = Number((p2[1] - (p3[1] - p1[1]) / 6).toFixed(1))
    segs.push(`C ${c1x} ${c1y} ${c2x} ${c2y} ${p2[0]} ${p2[1]}`)
  }
  return segs.join(' ')
}

// Ch.4 Ngu Khi Quy Tang: exact anatomical torso positions on seated silhouette (Tam -> Can -> Ty -> Phe -> Than).
export interface NguKhiOrganMeta {
  readonly id: OrganId
  readonly x: number
  readonly y: number
}

export const NGU_KHI_ORGAN_META: readonly NguKhiOrganMeta[] = [
  { id: 'tam', x: 55.6, y: 42.2 },
  { id: 'can', x: 43.2, y: 50.6 },
  { id: 'ty', x: 56.8, y: 51.6 },
  { id: 'phe', x: 44.6, y: 36.8 },
  { id: 'than', x: 50.0, y: 61.6 },
]

const NGU_KHI_ORGAN_BY_ID: Readonly<Record<OrganId, NguKhiOrganMeta>> = {
  tam: NGU_KHI_ORGAN_META[0]!,
  can: NGU_KHI_ORGAN_META[1]!,
  ty: NGU_KHI_ORGAN_META[2]!,
  phe: NGU_KHI_ORGAN_META[3]!,
  than: NGU_KHI_ORGAN_META[4]!,
}

// Primary sequential arterial connections (Tam -> Can -> Ty -> Phe -> Than -> Tam).
export const NGU_KHI_PRIMARY_EDGES: readonly {
  readonly id: string
  readonly from: OrganId
  readonly to: OrganId
  readonly unlockStep: number
  readonly bend: number
}[] = [
  { id: 'tam-can', from: 'tam', to: 'can', unlockStep: 2, bend: -16 },
  { id: 'can-ty', from: 'can', to: 'ty', unlockStep: 3, bend: 18 },
  { id: 'ty-phe', from: 'ty', to: 'phe', unlockStep: 4, bend: -15 },
  { id: 'phe-than', from: 'phe', to: 'than', unlockStep: 5, bend: -22 },
  { id: 'than-tam', from: 'than', to: 'tam', unlockStep: 5, bend: 20 },
]

// Full-cycle radiating chord vessels connecting each organ to every other organ once cycles complete.
export const NGU_KHI_CHORD_EDGES: readonly {
  readonly id: string
  readonly from: OrganId
  readonly to: OrganId
  readonly requiredCycle: number
  readonly bend: number
}[] = [
  { id: 'tam-ty', from: 'tam', to: 'ty', requiredCycle: 1, bend: 14 },
  { id: 'tam-phe', from: 'tam', to: 'phe', requiredCycle: 1, bend: -14 },
  { id: 'can-phe', from: 'can', to: 'phe', requiredCycle: 2, bend: -14 },
  { id: 'can-than', from: 'can', to: 'than', requiredCycle: 2, bend: 14 },
  { id: 'ty-than', from: 'ty', to: 'than', requiredCycle: 3, bend: -14 },
]

// Builds a curved blood-vessel strand from the exact center of `from` to `to` in 1000x914 space.
export function buildOrganVesselPath(
  fromId: OrganId,
  toId: OrganId,
  bendPx: number,
  strandOffsetPx = 0,
): string {
  const a = toStageSvgPoint([NGU_KHI_ORGAN_BY_ID[fromId].x, NGU_KHI_ORGAN_BY_ID[fromId].y])
  const b = toStageSvgPoint([NGU_KHI_ORGAN_BY_ID[toId].x, NGU_KHI_ORGAN_BY_ID[toId].y])
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = Math.hypot(dx, dy) || 1
  const nx = -dy / len
  const ny = dx / len
  const cx = Number(((a[0] + b[0]) / 2 + nx * (bendPx + strandOffsetPx)).toFixed(1))
  const cy = Number(((a[1] + b[1]) / 2 + ny * (bendPx + strandOffsetPx)).toFixed(1))
  return `M ${a[0]} ${a[1]} Q ${cx} ${cy} ${b[0]} ${b[1]}`
}

// Ch.5 Hon Nguyen Cuu Trung: 9 concentric word rings (2..10 = 54 words) around Dantian center,
// sized so outermost Ring 9 clears the bottom tier pill with zero text occlusion.
export const HON_NGUYEN_CENTER = { x: 500, y: 438 } as const

export interface HonNguyenWordPlacement {
  readonly globalStep: number
  readonly wordId: string
  readonly x: number
  readonly y: number
  readonly rotateDeg: number
}

export interface HonNguyenRingGeometry {
  readonly tier: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
  readonly id: string
  readonly radius: number
  readonly startStep: number
  readonly endStep: number
  readonly durationSec: number
  readonly reverse: boolean
  readonly words: readonly HonNguyenWordPlacement[]
}

export const HON_NGUYEN_RING_GEOMETRIES: readonly HonNguyenRingGeometry[] = HON_NGUYEN_RING_SPECS.map(
  (ring, ringIdx): HonNguyenRingGeometry => {
    const radius = 92 + ringIdx * 35.6
    const count = ring.wordIds.length
    const words: HonNguyenWordPlacement[] = ring.wordIds.map((wordId, idx) => {
      const deg = -90 + (idx / count) * 360
      const rad = (deg * Math.PI) / 180
      return {
        globalStep: ring.startStep + idx,
        wordId,
        x: Number((Math.cos(rad) * radius).toFixed(1)),
        y: Number((Math.sin(rad) * radius).toFixed(1)),
        rotateDeg: Number((deg + 90).toFixed(1)),
      }
    })
    return {
      tier: ring.tier,
      id: ring.id,
      radius,
      startStep: ring.startStep,
      endStep: ring.endStep,
      durationSec: 26 + ringIdx * 6,
      reverse: ring.tier % 2 === 0,
      words,
    }
  },
)
