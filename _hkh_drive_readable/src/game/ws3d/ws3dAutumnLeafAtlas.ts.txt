// Procedural 128x128 2x2 botanical autumn leaf atlas (Maple, Ginkgo, Peach, Dry Cluster), 4-tri cupped mesh, and 2x2 snowflake atlas.

import * as THREE from 'three'

const ATLAS_SIZE = 128
const CELL_SIZE = 64

function paintCellPixel(
  data: Uint8Array, cellX: number, cellY: number, px: number, py: number,
  r: number, g: number, b: number, a: number,
): void {
  const x = cellX * CELL_SIZE + px
  const y = cellY * CELL_SIZE + py
  if (x < 0 || x >= ATLAS_SIZE || y < 0 || y >= ATLAS_SIZE) return
  const idx = (y * ATLAS_SIZE + x) * 4
  if (a <= data[idx + 3]!) return
  data[idx] = r; data[idx + 1] = g; data[idx + 2] = b; data[idx + 3] = a
}

function paintMapleCell(data: Uint8Array, cellX: number, cellY: number): void {
  for (let py = 0; py < CELL_SIZE; py += 1) {
    const v = (py + 0.5) / CELL_SIZE
    for (let px = 0; px < CELL_SIZE; px += 1) {
      const u = (px + 0.5) / CELL_SIZE
      const dx = u - 0.5
      const dy = v - 0.44
      const dist = Math.hypot(dx, dy)
      const angle = Math.atan2(dy, dx)
      const primary = Math.pow(Math.max(0, Math.cos((angle - Math.PI * 0.5) * 2.5)), 1.55)
      const subTip = Math.pow(Math.max(0, Math.cos(angle * 5.0)), 3.0) * 0.06
      const lowerMask = v < 0.22 ? Math.max(0, (v - 0.10) / 0.12) : 1.0
      const maxR = (0.14 + 0.26 * primary + subTip) * lowerMask
      const inBlade = dist > 0.01 && dist <= maxR
      const inStem = v >= 0.04 && v <= 0.28 && Math.abs(dx + Math.sin(v * 8.0) * 0.012) <= 0.018
      if (!inBlade && !inStem) continue
      const vein = inBlade ? Math.exp(-Math.pow(Math.sin((angle - Math.PI * 0.5) * 2.5) * 4.5, 2)) : 0
      const edgeFade = inStem ? 1 : Math.min(1, (maxR - dist) / 0.032)
      const lum = Math.round((inStem ? 0.62 : 0.86 + (1 - dist / Math.max(0.05, maxR)) * 0.14 - vein * 0.15) * 255)
      paintCellPixel(data, cellX, cellY, px, py, lum, Math.max(150, lum - 6), Math.max(140, lum - 20), Math.round(edgeFade * 255))
    }
  }
}

function paintGinkgoCell(data: Uint8Array, cellX: number, cellY: number): void {
  for (let py = 0; py < CELL_SIZE; py += 1) {
    const v = (py + 0.5) / CELL_SIZE
    for (let px = 0; px < CELL_SIZE; px += 1) {
      const u = (px + 0.5) / CELL_SIZE
      const dx = u - 0.5
      const dy = v - 0.22
      const dist = Math.hypot(dx, dy)
      const angle = Math.atan2(dy, dx) - Math.PI * 0.5
      const inSector = Math.abs(angle) < 1.02 && v > 0.22
      const notch = Math.exp(-Math.pow(angle * 7.2, 2)) * 0.18
      const scallop = Math.cos(angle * 16.0) * 0.015
      const outerR = 0.66 - notch + scallop
      const innerR = 0.05
      const inFan = inSector && dist >= innerR && dist <= outerR
      const inStem = v >= 0.05 && v <= 0.27 && Math.abs(dx - (0.22 - v) * 0.08) <= 0.015
      if (!inFan && !inStem) continue
      const rib = inFan ? (0.5 + 0.5 * Math.cos(angle * 22.0)) * 0.09 : 0
      const edgeFade = inStem ? 1 : Math.min(1, Math.min(outerR - dist, 1.02 - Math.abs(angle)) / 0.05)
      const lum = Math.round((inStem ? 0.68 : 0.88 + (dist / outerR) * 0.10 - rib) * 255)
      paintCellPixel(data, cellX, cellY, px, py, lum, lum, Math.max(155, lum - 24), Math.round(Math.max(0.2, edgeFade) * 255))
    }
  }
}

function paintPeachLeafAt(
  data: Uint8Array, cellX: number, cellY: number,
  cx: number, cy: number, rotRad: number, scale: number, tintMul: number,
): void {
  const cosR = Math.cos(rotRad); const sinR = Math.sin(rotRad)
  for (let py = 0; py < CELL_SIZE; py += 1) {
    const ly = ((py + 0.5) / CELL_SIZE - cy) / scale
    for (let px = 0; px < CELL_SIZE; px += 1) {
      const lx = ((px + 0.5) / CELL_SIZE - cx) / scale
      const rx = lx * cosR - ly * sinR
      const ry = lx * sinR + ly * cosR
      const v = ry + 0.44
      const curveCenter = Math.sin(v * Math.PI) * 0.065
      const distX = Math.abs(rx - curveCenter)
      const halfW = v < 0.08 || v > 0.94 ? 0 : Math.pow(Math.sin(((v - 0.08) / 0.86) * Math.PI), 0.78) * (0.19 - Math.max(0, v - 0.5) * 0.12)
      const inStem = v >= 0.02 && v <= 0.14 && Math.abs(rx) <= 0.016
      const normD = halfW > 1e-4 ? distX / halfW : 2.0
      if (!inStem && normD > 1.0) continue
      const midrib = Math.exp(-Math.pow(distX * 26.0, 2)) * 0.14
      const alpha = inStem ? 235 : Math.round(Math.min(1, (1.0 - normD) / 0.25) * 255)
      const lum = Math.round(Math.max(0.45, Math.min(1, (0.85 + (1 - normD) * 0.15 - midrib) * tintMul)) * 255)
      paintCellPixel(data, cellX, cellY, px, py, lum, Math.max(120, lum - 8), Math.max(105, lum - 22), alpha)
    }
  }
}

function paintLeafClusterCell(data: Uint8Array, cellX: number, cellY: number): void {
  paintPeachLeafAt(data, cellX, cellY, 0.34, 0.44, -0.58, 0.72, 0.84)
  paintPeachLeafAt(data, cellX, cellY, 0.66, 0.52, 0.68, 0.68, 0.94)
  paintPeachLeafAt(data, cellX, cellY, 0.48, 0.60, 0.08, 0.74, 1.02)
}

/** Builds 128x128 2x2 botanical autumn leaf atlas: Maple (0), Ginkgo (1), Peach/Mulberry (2), Dry Cluster (3). */
export function createAutumnLeafAtlasTexture(
  smoothFilter = false,
  disposables?: { dispose: () => void }[],
): THREE.DataTexture {
  const data = new Uint8Array(ATLAS_SIZE * ATLAS_SIZE * 4)
  paintMapleCell(data, 0, 1)
  paintGinkgoCell(data, 1, 1)
  paintPeachLeafAt(data, 0, 0, 0.50, 0.48, 0.12, 0.95, 1.0)
  paintLeafClusterCell(data, 1, 0)
  const tex = new THREE.DataTexture(data, ATLAS_SIZE, ATLAS_SIZE, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  const filter = smoothFilter ? THREE.LinearFilter : THREE.NearestFilter
  tex.magFilter = filter; tex.minFilter = filter
  tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.ClampToEdgeWrapping
  tex.generateMipmaps = false; tex.needsUpdate = true
  disposables?.push(tex)
  return tex
}

/** 4-triangle, 6-vertex cupped botanical leaf mesh so leaves catch 23.09 deg telephoto sun without edge-on squashing. */
export function createCuppedLeafGeometry(sizeM = 0.22): THREE.BufferGeometry {
  const h = sizeM * 0.5
  const cup = sizeM * 0.11
  const tipLift = sizeM * 0.07
  // Row-ordered: left-base, spine-base, right-base, left-mid, spine-tip, right-tip -> convex 4-tri fold.
  const positions = new Float32Array([
    -h * 0.85, cup * 0.85, h,
    0, tipLift * 0.25, h * 0.92,
    h * 0.85, cup * 0.85, h,
    -h, cup, -h * 0.15,
    0, tipLift, -h,
    h, cup, -h * 0.15,
  ])
  const uvs = new Float32Array([
    0.02, 0.02, 0.5, 0.04, 0.98, 0.02,
    0.02, 0.62, 0.5, 0.98, 0.98, 0.62,
  ])
  const nLen = Math.hypot(0.24, 0.97)
  const nx = 0.24 / nLen; const ny = 0.97 / nLen
  const normals = new Float32Array([
    nx, ny, 0.06, 0, 1, 0, -nx, ny, 0.06,
    nx, ny, -0.05, 0, 0.99, -0.1, -nx, ny, -0.05,
  ])
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex([0, 1, 3, 1, 4, 3, 1, 2, 5, 1, 5, 4])
  geo.computeBoundingSphere()
  return geo
}

function paintSnowCell(data: Uint8Array, cellX: number, cellY: number, kind: 0 | 1 | 2 | 3): void {
  for (let py = 0; py < CELL_SIZE; py += 1) {
    const dy = ((py + 0.5) / CELL_SIZE) * 2 - 1
    for (let px = 0; px < CELL_SIZE; px += 1) {
      const dx = ((px + 0.5) / CELL_SIZE) * 2 - 1
      const r = Math.hypot(dx, dy)
      const angle = Math.atan2(dy, dx)
      let cov = 0
      if (kind === 0) {
        const arm = Math.pow(Math.max(0, Math.cos(angle * 3.0)), 4.0)
        const branch = Math.sin(r * 14.0) > 0.05 ? arm * 0.34 : 0
        cov = Math.max(1 - r / 0.48, arm * (1 - r / 0.90) + branch * (1 - r))
      } else if (kind === 1) {
        const lobe = 0.62 + 0.18 * Math.cos(angle * 3.0 + 0.4) + 0.08 * Math.sin(angle * 5.0)
        cov = 1 - r / lobe
      } else if (kind === 2) {
        const manh = (Math.abs(dx) + Math.abs(dy)) * 1.05
        cov = 1 - Math.max(manh, r * 0.85) / 0.68
      } else {
        const star = Math.pow(Math.max(0, Math.cos(angle * 4.0)), 3.2)
        cov = Math.max(1 - r / 0.52, star * (1 - r / 0.86))
      }
      if (cov <= 0) continue
      const alpha = Math.min(1, Math.pow(Math.max(0, cov * 1.9), 1.05))
      // Cool steel-blue silhouette rim (92,124,164) around frost-white core (240,248,255) pops over white snow ground.
      const coreMix = Math.min(1, Math.max(0, (cov - 0.12) * 2.2))
      const red = Math.round(92 + coreMix * 148)
      const green = Math.round(124 + coreMix * 124)
      const blue = Math.round(164 + coreMix * 91)
      paintCellPixel(data, cellX, cellY, px, py, red, green, blue, Math.round(Math.max(0.18, alpha) * 252))
    }
  }
}

/** Builds 128x128 2x2 HD-2D snow atlas with subtle cool-slate edge contrast (RGB strictly < 0.90 linear). */
export function createSnowflakeAtlasTexture(disposables?: { dispose: () => void }[]): THREE.DataTexture {
  const data = new Uint8Array(ATLAS_SIZE * ATLAS_SIZE * 4)
  paintSnowCell(data, 0, 1, 0)
  paintSnowCell(data, 1, 1, 1)
  paintSnowCell(data, 0, 0, 2)
  paintSnowCell(data, 1, 0, 3)
  const tex = new THREE.DataTexture(data, ATLAS_SIZE, ATLAS_SIZE, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter
  tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.ClampToEdgeWrapping
  tex.generateMipmaps = false; tex.needsUpdate = true
  disposables?.push(tex)
  return tex
}
