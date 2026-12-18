// Procedural NearestFilter Song-Ming HD-2D pixel-art textures for diegetic world props.
// Keeps all textures crisp, zero-network, tone-mapped, and deterministically disposable.

import * as THREE from 'three'

type Rgb = readonly [number, number, number]

function hash2d(x: number, y: number, seed: number): number {
  const n = Math.imul(x + 37, 374761393) ^ Math.imul(y + 17, 668265263) ^ Math.imul(seed + 11, 1442695041)
  return ((Math.imul(n ^ (n >>> 13), 1274126177) >>> 0) & 255) / 255
}

function makePixelTexture(
  size: number,
  paint: (x: number, y: number, size: number) => readonly [number, number, number, number],
  repeatWrap = true,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const [r, g, b, a] = paint(x, y, size)
      const idx = (y * size + x) * 4
      data[idx] = r; data[idx + 1] = g; data[idx + 2] = b; data[idx + 3] = a
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.wrapS = repeatWrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  tex.wrapT = repeatWrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

function shade(base: Rgb, delta: number): readonly [number, number, number, number] {
  const clamp = (v: number): number => Math.max(0, Math.min(255, Math.round(v)))
  return [clamp(base[0] + delta), clamp(base[1] + delta), clamp(base[2] + delta), 255]
}

function paintStoneAshlar(base: Rgb, seed: number, mossChance: number) {
  return (x: number, y: number): readonly [number, number, number, number] => {
    const row = Math.floor(y / 8)
    const bx = (x + (row % 2) * 4) % 8
    const by = y % 8
    if (by === 0 || bx === 0) return shade(base, -26)
    if (by === 1 || bx === 1) return shade(base, 14)
    const n = hash2d(x, y, seed)
    if (mossChance > 0 && n < mossChance && by <= 3) return [74, 96, 62, 255]
    return shade(base, Math.round((n - 0.5) * 24))
  }
}

function paintSteleCalligraphy(x: number, y: number, s: number): readonly [number, number, number, number] {
  const border = x === 0 || y === 0 || x === s - 1 || y === s - 1
  if (border) return [158, 128, 72, 255]
  if (x === 1 || y === 1 || x === s - 2 || y === s - 2) return [64, 54, 38, 255]
  const col = (x - 3) % 4
  const inGlyph = x >= 3 && x <= s - 4 && y >= 3 && y <= s - 4 && col <= 1
  if (inGlyph && hash2d(x, Math.floor(y / 2), 91) > 0.36) return [196, 166, 98, 255]
  return shade([78, 69, 52], Math.round((hash2d(x, y, 17) - 0.5) * 16))
}

function paintRoofTiles(x: number, y: number): readonly [number, number, number, number] {
  const tx = x % 4
  const ty = y % 4
  if (ty === 0) return [44, 50, 58, 255]
  if (tx === 0) return [52, 60, 70, 255]
  if (tx === 2 && ty >= 2) return [96, 108, 120, 255]
  return shade([70, 80, 90], Math.round((hash2d(x, y, 23) - 0.5) * 14))
}

function paintBarkWood(base: Rgb, seed: number) {
  return (x: number, y: number): readonly [number, number, number, number] => {
    const ridge = (x % 4 === 0) ? -22 : (x % 4 === 2 ? 12 : 0)
    const knot = hash2d(Math.floor(x / 2), Math.floor(y / 3), seed) > 0.86 ? -18 : 0
    return shade(base, ridge + knot + Math.round((hash2d(x, y, seed + 3) - 0.5) * 14))
  }
}

function paintHeartwoodRings(x: number, y: number, s: number): readonly [number, number, number, number] {
  const dx = x - (s - 1) * 0.5
  const dy = y - (s - 1) * 0.5
  const r = Math.hypot(dx, dy)
  if (r > s * 0.44) return shade([94, 66, 42], -12)
  const ring = Math.floor(r * 1.45) % 2 === 0 ? 14 : -14
  return shade([184, 148, 102], ring + Math.round((hash2d(x, y, 41) - 0.5) * 12))
}

function paintHerbCanopy(base: Rgb, seed: number) {
  return (x: number, y: number): readonly [number, number, number, number] => {
    const cluster = (x + (y & 1)) % 3 === 0 ? 18 : ((x + y) % 4 === 0 ? -20 : 0)
    const n = hash2d(x, y, seed)
    if (n > 0.91) return [198, 178, 114, 255]
    return shade(base, cluster + Math.round((n - 0.5) * 18))
  }
}

function paintOreVein(x: number, y: number): readonly [number, number, number, number] {
  const vein = ((x + y * 2) % 7 === 0 || (x * 2 - y + 16) % 9 === 0) && hash2d(x, y, 53) > 0.35
  if (vein) return hash2d(x, y, 59) > 0.45 ? [184, 148, 86, 255] : [138, 110, 66, 255]
  return shade([78, 76, 72], Math.round((hash2d(x, y, 61) - 0.5) * 28))
}

function paintLanternLattice(x: number, y: number): readonly [number, number, number, number] {
  if (x % 4 === 0 || y % 5 === 0) return [104, 72, 42, 255]
  const glow = Math.abs((y % 5) - 2.5) < 1.2 ? 18 : -6
  return shade([222, 186, 118], glow + Math.round((hash2d(x, y, 71) - 0.5) * 10))
}

function paintBurlap(x: number, y: number): readonly [number, number, number, number] {
  const weave = ((x + y) & 1) === 0 ? 12 : -12
  return shade([170, 148, 114], weave + Math.round((hash2d(x, y, 79) - 0.5) * 14))
}

function paintSilkBanner(x: number, y: number, s: number): readonly [number, number, number, number] {
  if (x <= 1 || x >= s - 2 || y <= 1 || y >= s - 2) return [184, 148, 84, 255]
  return shade([146, 62, 48], Math.round((hash2d(x, y, 83) - 0.5) * 18))
}

function paintEmberBed(x: number, y: number): readonly [number, number, number, number] {
  const n = hash2d(x, y, 89)
  if (n > 0.72) return [224, 128, 52, 255]
  if (n > 0.42) return [172, 74, 34, 255]
  return [58, 44, 38, 255]
}

function paintGoldenInkMote(x: number, y: number): readonly [number, number, number, number] {
  const dist = Math.abs(x - 3.5) + Math.abs(y - 3.5)
  if (dist <= 1.8) return [232, 205, 142, 235]
  if (dist <= 3.1) return [198, 166, 104, 135]
  if (dist <= 4.1) return [152, 122, 74, 48]
  return [0, 0, 0, 0]
}

export interface DiegeticPropTexturePack {
  readonly stoneDark: THREE.DataTexture
  readonly stoneLight: THREE.DataTexture
  readonly stelePlaque: THREE.DataTexture
  readonly roofSlate: THREE.DataTexture
  readonly woodDark: THREE.DataTexture
  readonly woodPlank: THREE.DataTexture
  readonly heartwood: THREE.DataTexture
  readonly oreVein: THREE.DataTexture
  readonly herbDeep: THREE.DataTexture
  readonly herbMid: THREE.DataTexture
  readonly burlap: THREE.DataTexture
  readonly silkCrimson: THREE.DataTexture
  readonly lanternPaper: THREE.DataTexture
  readonly emberWarm: THREE.DataTexture
  readonly moteTex: THREE.DataTexture
}

export function createDiegeticPropTexturePack(
  disposables: { dispose: () => void }[],
): DiegeticPropTexturePack {
  const pack: DiegeticPropTexturePack = {
    stoneDark: makePixelTexture(16, paintStoneAshlar([96, 94, 88], 11, 0.14)),
    stoneLight: makePixelTexture(16, paintStoneAshlar([136, 130, 118], 19, 0.08)),
    stelePlaque: makePixelTexture(16, paintSteleCalligraphy, false),
    roofSlate: makePixelTexture(16, paintRoofTiles),
    woodDark: makePixelTexture(16, paintBarkWood([92, 66, 44], 29)),
    woodPlank: makePixelTexture(16, paintBarkWood([142, 108, 72], 37)),
    heartwood: makePixelTexture(16, paintHeartwoodRings, false),
    oreVein: makePixelTexture(16, paintOreVein),
    herbDeep: makePixelTexture(16, paintHerbCanopy([64, 102, 66], 43)),
    herbMid: makePixelTexture(16, paintHerbCanopy([88, 128, 78], 47)),
    burlap: makePixelTexture(16, paintBurlap),
    silkCrimson: makePixelTexture(16, paintSilkBanner, false),
    lanternPaper: makePixelTexture(16, paintLanternLattice),
    emberWarm: makePixelTexture(16, paintEmberBed),
    moteTex: makePixelTexture(8, paintGoldenInkMote, false),
  }
  for (const tex of Object.values(pack)) disposables.push(tex)
  return pack
}
