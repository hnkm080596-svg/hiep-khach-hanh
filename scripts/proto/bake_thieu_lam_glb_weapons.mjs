#!/usr/bin/env node
// Bake Wave 3 Thieu Lam 3D Co Long GLB pixelized weapon flipbooks + weapon impacts:
//   1) combat/tl-saber-phuc-ma          -> tl_saber_phuc_ma.webp          (96x96,   4x2 8F @ 16FPS) [wp3001a_saber.glb rot.z=PI]
//   2) combat/tl-saber-phuc-ma-hit      -> tl_saber_phuc_ma_hit.webp      (64x64,   4x2 8F @ 16FPS)
//   3) combat/tl-staff-vi-da            -> tl_staff_vi_da.webp            (80x128,  4x2 8F @ 16FPS) [wp4002a_staff.glb vertical slam]
//   4) combat/tl-staff-vi-da-hit        -> tl_staff_vi_da_hit.webp        (96x96,   4x2 8F @ 16FPS) [ground_flat]
//   5) combat/tl-phong-ma-staff-topple  -> tl_phong_ma_staff_topple.webp  (112x96,  4x2 8F @ 16FPS) [wp4002a_staff.glb 0->90 topple]
//   6) combat/tl-phong-ma-ground-hit    -> tl_phong_ma_ground_hit.webp    (88x88,   4x2 8F @ 16FPS) [ground_flat]
//   7) combat/tl-phuc-ma-18-staff-ghost -> tl_phuc_ma_18_staff_ghost.webp (112x64,  4x2 8F @ 16FPS, loop=true) [3 orbiting ghosts]
// Updates public/assets/hd2d/fx/fx-manifest.json and writes test-results/wave3-thieu-lam/contact_glb_weapons.png.

import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const require = createRequire(path.join(REPO_ROOT, 'package.json'))
const { chromium } = require('playwright')

const FX_DIR = path.join(REPO_ROOT, 'public', 'assets', 'hd2d', 'fx')
const MANIFEST_PATH = path.join(FX_DIR, 'fx-manifest.json')
const CONTACT_SHEET_OUT = path.join(REPO_ROOT, 'test-results', 'wave3-thieu-lam', 'contact_glb_weapons.png')

const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)
const INK_WARM = [24, 17, 12] // #18110c warm dark ink sel-out

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

// --- Minimal PNG encoder for Pillow WebP bridge ---
const CRC_TABLE = new Uint32Array(256)
for (let n = 0; n < 256; n += 1) {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  CRC_TABLE[n] = c >>> 0
}
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const tag = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0)
  return Buffer.concat([len, tag, data, crc])
}
function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc(h * (1 + w * 4))
  for (let y = 0; y < h; y += 1) {
    raw[y * (1 + w * 4)] = 0
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (1 + w * 4) + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })), pngChunk('IEND', Buffer.alloc(0))])
}

function writeLosslessWebp(rgba, w, h, outPath) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-w3-glb-'))
  try {
    const tmpPng = path.join(tmpDir, 'sheet.png')
    fs.writeFileSync(tmpPng, encodePNG(w, h, rgba))
    const py = 'import sys\nfrom PIL import Image\nImage.open(sys.argv[1]).convert("RGBA").save(sys.argv[2], "WEBP", lossless=True, quality=100, method=6)\n'
    const res = spawnSync('python', ['-c', py, tmpPng, outPath], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`Pillow WebP save failed: ${res.stderr || res.stdout}`)
    return fs.statSync(outPath).size
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

function clearEdgeMargin(rgba, w, h, margin = 2) {
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (x < margin || x >= w - margin || y < margin || y >= h - margin) {
        const i = (y * w + x) * 4
        rgba[i] = 0; rgba[i + 1] = 0; rgba[i + 2] = 0; rgba[i + 3] = 0
      }
    }
  }
}

function applyDarkSelOut(rgba, w, h, inkRgb, minSolidAlpha = 180, outlineAlpha = 245, minNeighbors = 1) {
  const copy = new Uint8ClampedArray(rgba)
  for (let y = 2; y < h - 2; y += 1) {
    for (let x = 2; x < w - 2; x += 1) {
      const idx = (y * w + x) * 4
      if (copy[idx + 3] >= minSolidAlpha) continue
      let neighbors = 0
      if (copy[((y - 1) * w + x) * 4 + 3] >= minSolidAlpha) neighbors += 1
      if (copy[((y + 1) * w + x) * 4 + 3] >= minSolidAlpha) neighbors += 1
      if (copy[(y * w + x - 1) * 4 + 3] >= minSolidAlpha) neighbors += 1
      if (copy[(y * w + x + 1) * 4 + 3] >= minSolidAlpha) neighbors += 1
      if (neighbors < minNeighbors) continue
      if (rgba[idx + 3] < outlineAlpha) {
        rgba[idx] = inkRgb[0]; rgba[idx + 1] = inkRgb[1]; rgba[idx + 2] = inkRgb[2]; rgba[idx + 3] = outlineAlpha
      }
    }
  }
}

function applyBayerDissolve(rgba, w, h, keepFrac) {
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4
      if (rgba[idx + 3] === 0) continue
      const thr = BAYER_4X4[((y & 3) << 2) | (x & 3)]
      if (keepFrac <= thr) {
        rgba[idx] = 0; rgba[idx + 1] = 0; rgba[idx + 2] = 0; rgba[idx + 3] = 0
      }
    }
  }
}

function capMaxLuma(rgba, maxChan = 242) {
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue
    if (rgba[i] > maxChan) rgba[i] = maxChan
    if (rgba[i + 1] > maxChan) rgba[i + 1] = maxChan
    if (rgba[i + 2] > maxChan) rgba[i + 2] = maxChan
  }
}

function blendPixel(rgba, w, h, x, y, r, g, b, a) {
  if (x < 2 || x >= w - 2 || y < 2 || y >= h - 2 || a <= 0) return
  const idx = (y * w + x) * 4
  const sa = a / 255
  const da = rgba[idx + 3] / 255
  const outA = sa + da * (1 - sa)
  if (outA <= 1e-4) return
  rgba[idx] = Math.round((r * sa + rgba[idx] * da * (1 - sa)) / outA)
  rgba[idx + 1] = Math.round((g * sa + rgba[idx + 1] * da * (1 - sa)) / outA)
  rgba[idx + 2] = Math.round((b * sa + rgba[idx + 2] * da * (1 - sa)) / outA)
  rgba[idx + 3] = Math.round(outA * 255)
}

function compositeOver(dst, src, w, h, alphaScale = 1, tint = null) {
  for (let y = 2; y < h - 2; y += 1) {
    for (let x = 2; x < w - 2; x += 1) {
      const idx = (y * w + x) * 4
      const sa = Math.round(src[idx + 3] * alphaScale)
      if (sa < 16) continue
      const r = tint ? Math.min(242, Math.round(src[idx] * tint[0] + tint[3])) : src[idx]
      const g = tint ? Math.min(242, Math.round(src[idx + 1] * tint[1] + tint[4])) : src[idx + 1]
      const b = tint ? Math.min(242, Math.round(src[idx + 2] * tint[2] + tint[5])) : src[idx + 2]
      blendPixel(dst, w, h, x, y, r, g, b, sa)
    }
  }
}

function packGrid(frames, w, h, cols) {
  const rows = Math.ceil(frames.length / cols)
  const sheetW = cols * w
  const sheetH = rows * h
  const sheetRgba = new Uint8ClampedArray(sheetW * sheetH * 4)
  for (let idx = 0; idx < frames.length; idx += 1) {
    const col = idx % cols
    const row = Math.floor(idx / cols)
    const fr = frames[idx]
    for (let y = 0; y < h; y += 1) {
      const srcOff = y * w * 4
      const dstOff = ((row * h + y) * sheetW + col * w) * 4
      sheetRgba.set(fr.subarray(srcOff, srcOff + w * 4), dstOff)
    }
  }
  return { cols, rows, sheetW, sheetH, sheetRgba }
}

function resolveChromiumExecutable() {
  try {
    const def = chromium.executablePath()
    if (def && fs.existsSync(def)) return def
  } catch {
    // scan local cache below
  }
  const cacheRoot = path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright')
  if (fs.existsSync(cacheRoot)) {
    const dirs = fs.readdirSync(cacheRoot).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()
    for (const d of dirs) {
      const cand = path.join(cacheRoot, d, 'chrome-win64', 'chrome.exe')
      if (fs.existsSync(cand)) return cand
    }
  }
  return undefined
}

const BAKE_HTML = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>html,body{margin:0;background:transparent;overflow:hidden}</style></head>
<body>
<canvas id="c" width="128" height="128"></canvas>
<script type="importmap">
{
  "imports": {
    "three": "/node_modules/three/build/three.module.js",
    "three/examples/jsm/": "/node_modules/three/examples/jsm/"
  }
}
</script>
<script type="module">
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const canvas = document.getElementById('c')
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, preserveDrawingBuffer: true })
renderer.setPixelRatio(1)
renderer.setClearColor(0x000000, 0)
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.NoToneMapping

const loader = new GLTFLoader()
const glbCache = new Map()

async function loadWeapon(url) {
  if (!glbCache.has(url)) glbCache.set(url, await loader.loadAsync(url))
  return glbCache.get(url).scene.clone(true)
}

function readPixelsTopDown(W, H) {
  const gl = renderer.getContext()
  const pixels = new Uint8Array(W * H * 4)
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  const flipped = new Uint8Array(W * H * 4)
  for (let y = 0; y < H; y += 1) {
    const src = (H - 1 - y) * W * 4
    flipped.set(pixels.subarray(src, src + W * 4), y * W * 4)
  }
  return Array.from(flipped)
}

function styleWeaponMaterials(root, emissiveHex, emissiveInt, metalBoost = 0.25) {
  root.traverse((n) => {
    if (!n.isMesh) return
    const mats = Array.isArray(n.material) ? n.material : [n.material]
    for (const m of mats) {
      if (!m) continue
      m.side = THREE.DoubleSide
      if (m.isMeshStandardMaterial) {
        m.roughness = 0.28
        m.metalness = Math.min(0.85, (m.metalness ?? 0.2) + metalBoost)
        m.emissive = new THREE.Color(emissiveHex)
        m.emissiveIntensity = emissiveInt
      }
    }
  })
}

function addStudioLights(scene) {
  const key = new THREE.DirectionalLight(0xfff4df, 2.7)
  key.position.set(-2.5, 4.0, 3.8)
  const rim = new THREE.DirectionalLight(0xffcb68, 1.95)
  rim.position.set(2.8, -0.4, 2.4)
  const hemi = new THREE.HemisphereLight(0xfff2d8, 0x3b2818, 1.45)
  scene.add(key, rim, hemi)
}

function projectPx(obj, cam, W, H) {
  const v = new THREE.Vector3()
  obj.getWorldPosition(v)
  v.project(cam)
  return [(v.x * 0.5 + 0.5) * W, (-v.y * 0.5 + 0.5) * H]
}

// 1) Phuc Ma Dao: wp3001a_saber.glb with raw.rotation.z = Math.PI (hilt -Y, tip +Y)
window.__RENDER_SABER_PHUC_MA__ = async (poses) => {
  const W = 96, H = 96
  canvas.width = W; canvas.height = H; renderer.setSize(W, H, false)
  const halfW = 1.92, halfH = 1.92
  const scene = new THREE.Scene()
  const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 30)
  cam.position.set(0, 0, 6.0); cam.lookAt(0, 0, 0)
  addStudioLights(scene)

  const raw = await loadWeapon('/art-source/colong_3d_source/weapons/wp3001a_saber.glb')
  // Mandatory orientation: flip Z by PI so hilt sits at -Y and curved blade tip points +Y!
  raw.rotation.z = Math.PI
  raw.updateMatrixWorld(true)
  const rawBox = new THREE.Box3().setFromObject(raw)
  const rawCtr = rawBox.getCenter(new THREE.Vector3())
  raw.position.sub(rawCtr)
  const rawSz = rawBox.getSize(new THREE.Vector3())
  const maxAxis = Math.max(rawSz.y, rawSz.x, 0.001)
  const lenScale = 2.15 / maxAxis
  raw.scale.set(lenScale * 1.45, lenScale, lenScale * 1.45)
  styleWeaponMaterials(raw, 0xa0601e, 0.48, 0.36)

  const gripGroup = new THREE.Group()
  raw.updateMatrixWorld(true)
  const nBox = new THREE.Box3().setFromObject(raw)
  // Place hilt/grip at local origin so blade extends +Y
  raw.position.y -= nBox.min.y + (nBox.max.y - nBox.min.y) * 0.12
  gripGroup.add(raw)

  const pivot = new THREE.Group()
  pivot.add(gripGroup)
  scene.add(pivot)
  gripGroup.updateMatrixWorld(true)

  const gBox = new THREE.Box3().setFromObject(gripGroup)
  const tipMarker = new THREE.Object3D()
  tipMarker.position.set(0, gBox.max.y - 0.04, 0)
  pivot.add(tipMarker)

  const out = []
  for (const p of poses) {
    pivot.position.set(p.px, p.py, 0)
    pivot.rotation.set(0, 0, THREE.MathUtils.degToRad(-(p.angDeg + 90)))
    pivot.scale.setScalar(p.sc)
    gripGroup.rotation.set(THREE.MathUtils.degToRad(p.tiltX || 0), THREE.MathUtils.degToRad(p.spinY || 0), 0)
    pivot.updateMatrixWorld(true)
    renderer.clear(); renderer.render(scene, cam)
    out.push({ rgba: readPixelsTopDown(W, H), pivotPx: projectPx(pivot, cam, W, H), tipPx: projectPx(tipMarker, cam, W, H) })
  }
  return out
}

// Exact measured shaft lean of wp4002a_staff.glb: top=(-0.0036,+0.4522) bot=(-0.2800,-1.2715) => +9.11035 deg XY lean.
// Straighten inside alignGroup BEFORE applying thickness scale & local spinY so the shaft stays strictly 0.000 deg vertical!
const STAFF_AXIS_ALIGN_RAD = THREE.MathUtils.degToRad(9.11035)

function createStraightenedStaff(raw, targetLen, thicknessMult, emissiveHex, metalBoost, emissiveInt) {
  const alignGroup = new THREE.Group()
  raw.rotation.set(0, 0, STAFF_AXIS_ALIGN_RAD)
  raw.updateMatrixWorld(true)
  const rawBox = new THREE.Box3().setFromObject(raw)
  const rawCtr = rawBox.getCenter(new THREE.Vector3())
  raw.position.sub(rawCtr)
  alignGroup.add(raw)
  alignGroup.updateMatrixWorld(true)

  const aBox = new THREE.Box3().setFromObject(alignGroup)
  const aSz = aBox.getSize(new THREE.Vector3())
  const lenScale = targetLen / Math.max(aSz.y, 0.001)
  const scaleGroup = new THREE.Group()
  scaleGroup.add(alignGroup)
  scaleGroup.scale.set(lenScale * thicknessMult, lenScale, lenScale * thicknessMult)
  styleWeaponMaterials(raw, emissiveHex, metalBoost, emissiveInt)
  scaleGroup.updateMatrixWorld(true)

  const sBox = new THREE.Box3().setFromObject(scaleGroup)
  const sCtr = sBox.getCenter(new THREE.Vector3())
  // Center X/Z at 0 and place bottom ferrule exactly at y = 0 for wobble-free spin and vertical slam/topple!
  scaleGroup.position.set(-sCtr.x, -sBox.min.y, -sCtr.z)
  return { scaleGroup, height: sBox.max.y - sBox.min.y }
}

// 2) Vi Da Tao Duong: Upright vertical wp4002a_staff.glb slamming straight down (112x176 padded canvas)
window.__RENDER_VI_DA_STAFF__ = async (poses) => {
  const W = 112, H = 176
  canvas.width = W; canvas.height = H; renderer.setSize(W, H, false)
  const halfW = 2.24, halfH = 3.52
  const scene = new THREE.Scene()
  const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 30)
  cam.position.set(0, 0, 6.0); cam.lookAt(0, 0, 0)
  addStudioLights(scene)

  const raw = await loadWeapon('/art-source/colong_3d_source/weapons/wp4002a_staff.glb')
  const { scaleGroup, height } = createStraightenedStaff(raw, 3.05, 2.35, 0x995816, 0.50, 0.30)

  const pivot = new THREE.Group()
  pivot.add(scaleGroup)
  scene.add(pivot)

  const topMarker = new THREE.Object3D()
  topMarker.position.set(0, height, 0)
  pivot.add(topMarker)

  const out = []
  for (const p of poses) {
    pivot.position.set(p.px, p.py, 0)
    // Shaft is pre-straightened to exact 0 deg vertical (+Y); spinY rotates cleanly around centered shaft axis!
    pivot.rotation.set(0, 0, THREE.MathUtils.degToRad(p.rotZ || 0))
    scaleGroup.rotation.set(0, THREE.MathUtils.degToRad(p.spinY || 0), 0)
    pivot.scale.set(p.sx || 1, p.sy || 1, p.sx || 1)
    pivot.updateMatrixWorld(true)
    renderer.clear(); renderer.render(scene, cam)
    out.push({ rgba: readPixelsTopDown(W, H), basePx: projectPx(pivot, cam, W, H), topPx: projectPx(topMarker, cam, W, H) })
  }
  return out
}

// 3) Phong Ma Toan Truong: Upright wp4002a_staff.glb toppling 0->90 around grounded base
window.__RENDER_PHONG_MA_TOPPLE__ = async (poses) => {
  const W = 112, H = 96
  canvas.width = W; canvas.height = H; renderer.setSize(W, H, false)
  const halfW = 2.24, halfH = 1.92
  const scene = new THREE.Scene()
  const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 30)
  cam.position.set(0, 0, 6.0); cam.lookAt(0, 0, 0)
  addStudioLights(scene)

  const raw = await loadWeapon('/art-source/colong_3d_source/weapons/wp4002a_staff.glb')
  const { scaleGroup, height } = createStraightenedStaff(raw, 2.72, 2.35, 0x9f5d1a, 0.52, 0.30)

  const pivot = new THREE.Group()
  pivot.add(scaleGroup)
  scene.add(pivot)

  const tipMarker = new THREE.Object3D()
  tipMarker.position.set(0, height, 0)
  pivot.add(tipMarker)

  const out = []
  for (const p of poses) {
    pivot.position.set(p.px, p.py, 0)
    // p.toppleDeg: 0 = exact straight upright (+Y), 90 = exact flat right (+X) ground slam in XY plane!
    pivot.rotation.set(0, 0, -THREE.MathUtils.degToRad(p.toppleDeg))
    scaleGroup.rotation.set(0, THREE.MathUtils.degToRad(p.spinY || 0), 0)
    pivot.scale.setScalar(p.sc || 1)
    pivot.updateMatrixWorld(true)
    renderer.clear(); renderer.render(scene, cam)
    out.push({ rgba: readPixelsTopDown(W, H), pivotPx: projectPx(pivot, cam, W, H), tipPx: projectPx(tipMarker, cam, W, H) })
  }
  return out
}

// 4) Phuc Ma 18 Staff Ghosts: 3 orbiting translucent wp4002a_staff.glb silhouettes (seamless 8-frame loop)
window.__RENDER_PHUC_MA_18_GHOSTS__ = async (frameCount) => {
  const W = 112, H = 64
  canvas.width = W; canvas.height = H; renderer.setSize(W, H, false)
  const halfW = 2.65, halfH = 1.52
  const scene = new THREE.Scene()
  const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 30)
  cam.position.set(0, 3.2, 5.2); cam.lookAt(0, 0, 0)
  addStudioLights(scene)

  const ring = new THREE.Group()
  scene.add(ring)
  const baseRaw = await loadWeapon('/art-source/colong_3d_source/weapons/wp4002a_staff.glb')

  for (let i = 0; i < 3; i += 1) {
    const { scaleGroup, height } = createStraightenedStaff(baseRaw.clone(true), 1.88, 2.20, 0xe0962a, 1.0, 0.35)
    scaleGroup.position.y -= height * 0.5
    const arm = new THREE.Group()
    const holder = new THREE.Group()
    holder.add(scaleGroup)
    // Tangent along orbit perimeter (+Z at x=+R): rotate local +Y shaft onto +Z with slight dynamic roll!
    holder.rotation.set(Math.PI / 2, 0, 0.16)
    holder.position.set(1.52, (i - 1) * 0.12, 0)
    arm.add(holder)
    arm.rotation.y = (i * Math.PI * 2) / 3
    ring.add(arm)
  }

  const out = []
  for (let fi = 0; fi < frameCount; fi += 1) {
    // Rotate exactly 120 deg (2*PI/3) across 8 frames -> seamless 3-fold symmetry loop!
    ring.rotation.y = (fi / frameCount) * ((Math.PI * 2) / 3)
    ring.updateMatrixWorld(true)
    renderer.clear(); renderer.render(scene, cam)
    out.push({ rgba: readPixelsTopDown(W, H) })
  }
  return out
}
</script>
</body>
</html>`

function paintSmearArc(out, W, H, cx, cy, tipPx, sweepSpan, fade, rMinFrac, ramp) {
  const tipDist = Math.hypot(tipPx[0] - cx, tipPx[1] - cy)
  const headAng = Math.atan2(tipPx[1] - cy, tipPx[0] - cx)
  const rMin = tipDist * rMinFrac
  const rMax = tipDist * 1.07
  for (let y = 2; y < H - 2; y += 1) {
    for (let x = 2; x < W - 2; x += 1) {
      const dx = x - cx
      const dy = y - cy
      const dist = Math.hypot(dx, dy)
      if (dist < rMin || dist > rMax) continue
      const ang = Math.atan2(dy, dx)
      let delta = headAng - ang
      while (delta > Math.PI) delta -= Math.PI * 2
      while (delta < -Math.PI) delta += Math.PI * 2
      if (delta < 0.01 || delta > sweepSpan) continue
      const u = clamp01(delta / sweepSpan)
      const radial = (dist - rMin) / Math.max(1, rMax - rMin)
      if (radial < 0.08 + u * 0.45) continue
      const outerBias = Math.pow(radial, 0.62) * Math.sin(Math.min(1, radial * 1.04) * Math.PI * 0.92)
      const strength = (1 - u * 0.84) * outerBias * fade
      if (strength < 0.28) continue
      const thr = BAYER_4X4[((y & 3) << 2) | (x & 3)]
      if (strength < 0.48 && strength < thr * 0.78) continue
      const ci = strength > 0.8 ? 4 : strength > 0.64 ? 3 : strength > 0.48 ? 2 : strength > 0.36 ? 1 : 0
      const rgb = ramp[ci]
      const alpha = strength > 0.56 ? 245 : Math.round(clamp01((strength - 0.16) / 0.44) * 220)
      blendPixel(out, W, H, x, y, rgb[0], rgb[1], rgb[2], alpha)
    }
  }
}

function paintStarFlash(out, W, H, cx, cy, rad, intensity) {
  for (let y = 2; y < H - 2; y += 1) {
    for (let x = 2; x < W - 2; x += 1) {
      const dx = x - cx
      const dy = y - cy
      const d = Math.hypot(dx, dy)
      if (d > rad) continue
      const ang = Math.atan2(dy, dx)
      const spike = Math.pow(Math.abs(Math.cos(ang * 2)), 4) * 0.65 + Math.pow(Math.abs(Math.cos((ang + Math.PI / 4) * 2)), 6) * 0.4
      const core = Math.max(0, 1 - d / (rad * 0.52))
      const rays = Math.max(0, 1 - d / rad) * spike
      const v = clamp01((core * 1.1 + rays * 0.85) * intensity)
      if (v < 0.22) continue
      const r = v > 0.7 ? 242 : v > 0.45 ? 238 : 210
      const g = v > 0.7 ? 236 : v > 0.45 ? 196 : 138
      const b = v > 0.7 ? 194 : v > 0.45 ? 92 : 42
      blendPixel(out, W, H, x, y, r, g, b, Math.round(v * 255))
    }
  }
}

// 1) tl_saber_phuc_ma (96x96, 8F)
async function bakeSaberPhucMa(page) {
  const W = 96, H = 96
  const poses = [
    { px: -0.45, py: 0.14, angDeg: -132, sc: 0.96, tiltX: 6, spinY: 0 },  // F0: overhead windup
    { px: -0.42, py: 0.16, angDeg: -112, sc: 1.0, tiltX: 4, spinY: 6 },   // F1: windup apex
    { px: -0.34, py: 0.08, angDeg: -48, sc: 1.06, tiltX: 2, spinY: 10 },  // F2: forward cleave start
    { px: -0.26, py: -0.06, angDeg: 6, sc: 1.12, tiltX: 0, spinY: 12 },   // F3: full cleave smash (broadside!)
    { px: -0.24, py: -0.14, angDeg: 28, sc: 1.1, tiltX: 0, spinY: 14 },   // F4: cleave follow-through
    { px: -0.28, py: -0.12, angDeg: 22, sc: 1.04, tiltX: 2, spinY: 16 },  // F5: impact flash rebound
    { px: -0.32, py: -0.08, angDeg: 14, sc: 0.98, tiltX: 4, spinY: 18 },  // F6: settling flash
    { px: -0.34, py: -0.06, angDeg: 10, sc: 0.92, tiltX: 4, spinY: 20 },  // F7: Bayer dissolve
  ]
  const rendered = await page.evaluate((ps) => window.__RENDER_SABER_PHUC_MA__(ps), poses)
  const smearRamp = [[164, 92, 26], [202, 126, 36], [228, 166, 60], [242, 210, 114], [242, 236, 196]]
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const r = rendered[fi]
    const out = new Uint8ClampedArray(W * H * 4)
    if (fi >= 2 && fi <= 5) {
      const span = fi === 2 ? 1.05 : fi === 3 ? 1.85 : fi === 4 ? 1.65 : 0.85
      const fade = fi <= 4 ? 0.96 : 0.56
      paintSmearArc(out, W, H, r.pivotPx[0], r.pivotPx[1], r.tipPx, span, fade, 0.52, smearRamp)
    }
    const weapon = new Uint8ClampedArray(r.rgba)
    for (let i = 0; i < weapon.length; i += 4) weapon[i + 3] = weapon[i + 3] >= 90 ? 255 : 0
    compositeOver(out, weapon, W, H, 1)
    if (fi === 4 || fi === 5 || fi === 6) {
      const int = fi === 5 ? 1.0 : fi === 4 ? 0.72 : 0.48
      paintStarFlash(out, W, H, r.tipPx[0], r.tipPx[1], fi === 5 ? 20 : 15, int)
    }
    if (fi === 6) applyBayerDissolve(out, W, H, 0.72)
    if (fi === 7) applyBayerDissolve(out, W, H, 0.34)
    applyDarkSelOut(out, W, H, INK_WARM, 180, 245, 1)
    capMaxLuma(out, 242)
    clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }
  return { id: 'combat/tl-saber-phuc-ma', name: 'Thieu Lam Phuc Ma Saber Cleave', sheet: 'tl_saber_phuc_ma.webp', w: W, h: H, frames, loop: false, pivot: [48, 48] }
}

// 2) tl_saber_phuc_ma_hit (64x64, 8F)
function bakeSaberPhucMaHit() {
  const W = 64, H = 64
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    const t = fi / 7
    const cx = 32, cy = 32
    const slashLen = 10 + t * 18
    const slashW = fi <= 2 ? 4.2 - fi * 0.4 : Math.max(1.2, 3.4 - (fi - 2) * 0.55)
    const fade = fi <= 1 ? 0.9 + fi * 0.1 : Math.max(0.12, 1 - (fi - 1) * 0.145)
    for (let y = 2; y < H - 2; y += 1) {
      for (let x = 2; x < W - 2; x += 1) {
        const dx = x - cx, dy = y - cy
        // Primary diagonal cleave wound (-38 deg) + counter spark cross
        const u1 = dx * 0.788 - dy * 0.615
        const v1 = dx * 0.615 + dy * 0.788
        const slash1 = Math.max(0, 1 - Math.abs(v1) / (slashW * Math.max(0.25, 1 - Math.abs(u1) / slashLen))) * (Math.abs(u1) <= slashLen ? 1 : 0)
        const u2 = dx * 0.615 + dy * 0.788
        const v2 = -dx * 0.788 + dy * 0.615
        const slash2 = Math.max(0, 1 - Math.abs(v2) / (slashW * 0.55)) * (Math.abs(u2) <= slashLen * 0.58 ? 0.85 : 0)
        const d = Math.hypot(dx, dy)
        const ringR = 6 + t * 20
        const ring = Math.max(0, 1 - Math.abs(d - ringR) / 2.6) * (fi <= 5 ? 0.85 : 0.35)
        const s = clamp01(Math.max(slash1, slash2, ring) * fade)
        if (s < 0.2) continue
        const r = s > 0.72 ? 242 : s > 0.45 ? 236 : 196
        const g = s > 0.72 ? 234 : s > 0.45 ? 186 : 114
        const b = s > 0.72 ? 186 : s > 0.45 ? 78 : 34
        blendPixel(out, W, H, x, y, r, g, b, Math.round(s * 255))
      }
    }
    // Flying golden ember sparks
    for (let k = 0; k < 8; k += 1) {
      const ang = (k / 8) * Math.PI * 2 + 0.35
      const dist = 6 + t * (16 + (k % 3) * 5)
      const sx = Math.round(cx + Math.cos(ang) * dist)
      const sy = Math.round(cy + Math.sin(ang) * dist)
      if (fi <= 6) {
        blendPixel(out, W, H, sx, sy, 242, 214, 118, Math.round(fade * 255))
        blendPixel(out, W, H, sx + 1, sy, 224, 152, 48, Math.round(fade * 210))
      }
    }
    if (fi >= 6) applyBayerDissolve(out, W, H, fi === 6 ? 0.58 : 0.26)
    applyDarkSelOut(out, W, H, INK_WARM, 170, 235, 1)
    capMaxLuma(out, 242)
    clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }
  return { id: 'combat/tl-saber-phuc-ma-hit', name: 'Thieu Lam Phuc Ma Saber Hit', sheet: 'tl_saber_phuc_ma_hit.webp', w: W, h: H, frames, loop: false, pivot: [32, 32] }
}

// 3) tl_staff_vi_da (112x176, 8F): Upright vertical wp4002a_staff.glb slamming straight down onto ground plane
async function bakeStaffViDa(page) {
  const W = 112, H = 176
  const poses = [
    { px: 0, py: -0.42, sx: 0.94, sy: 0.94, rotZ: 0, spinY: 0 },   // F0: condense high overhead (exact 0 deg vertical)
    { px: 0, py: -0.66, sx: 0.98, sy: 0.98, rotZ: 0, spinY: 20 },  // F1: poised overhead charge
    { px: 0, py: -1.74, sx: 1.04, sy: 1.06, rotZ: 0, spinY: 45 },  // F2: rapid vertical plunge
    { px: 0, py: -2.82, sx: 1.06, sy: 1.04, rotZ: 0, spinY: 70 },  // F3: plunging toward ground
    { px: 0, py: -3.36, sx: 1.12, sy: 0.96, rotZ: 0, spinY: 90 },  // F4: ferrule ground stamp impact (row 172/176!)
    { px: 0, py: -3.28, sx: 1.06, sy: 1.0, rotZ: 0, spinY: 100 },  // F5: heavy reverberation hold on ground
    { px: 0, py: -3.33, sx: 1.0, sy: 1.0, rotZ: 0, spinY: 108 },   // F6: dissolve start on ground
    { px: 0, py: -3.35, sx: 0.96, sy: 0.98, rotZ: 0, spinY: 115 }, // F7: Bayer fade on ground
  ]
  const rendered = await page.evaluate((ps) => window.__RENDER_VI_DA_STAFF__(ps), poses)
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const r = rendered[fi]
    const out = new Uint8ClampedArray(W * H * 4)
    const cx = r.basePx[0]
    const by = r.basePx[1]
    const ty = r.topPx[1]

    // F0-F1: overhead golden aura halo rings
    if (fi <= 1) {
      const ringY = (by + ty) * 0.5
      for (let y = 2; y < H - 2; y += 1) {
        for (let x = 2; x < W - 2; x += 1) {
          const ex = (x - cx) / (15 + fi * 4)
          const ey = (y - ringY) / (6 + fi * 2)
          const d = Math.hypot(ex, ey)
          if (Math.abs(d - 1.0) < 0.2) blendPixel(out, W, H, x, y, 238, 194, 84, 210)
        }
      }
    }

    // F2-F4: crisp vertical plunge smear streaks behind staff shaft
    if (fi >= 2 && fi <= 4) {
      const topY = Math.max(4, Math.round(ty - (fi === 2 ? 12 : 24)))
      const botY = Math.min(H - 4, Math.round(by))
      for (let y = topY; y < botY; y += 1) {
        const vProg = (y - topY) / Math.max(1, botY - topY)
        const halfSpan = Math.round(5 + vProg * (fi === 4 ? 11 : 8))
        for (let x = Math.round(cx - halfSpan); x <= Math.round(cx + halfSpan); x += 1) {
          const dx = Math.abs(x - cx) / Math.max(1, halfSpan)
          const streak = 0.55 + 0.45 * Math.sin(x * 0.9 + fi * 1.4)
          const s = (1 - dx * 0.88) * (0.28 + 0.72 * vProg) * streak * (fi === 4 ? 0.75 : 0.95)
          if (s < 0.24) continue
          const cr = s > 0.7 ? 242 : s > 0.45 ? 236 : 196
          const cg = s > 0.7 ? 228 : s > 0.45 ? 176 : 112
          const cb = s > 0.7 ? 168 : s > 0.45 ? 66 : 28
          blendPixel(out, W, H, x, y, cr, cg, cb, Math.round(s * 240))
        }
      }
    }

    // Stamp the 3D pixelized staff cleanly
    const weapon = new Uint8ClampedArray(r.rgba)
    for (let i = 0; i < weapon.length; i += 4) weapon[i + 3] = weapon[i + 3] >= 88 ? 255 : 0
    compositeOver(out, weapon, W, H, 1)

    // F4-F5: ground ferrule impact shockwave flare anchored right at grounded ferrule base
    if (fi === 4 || fi === 5) {
      const flareY = Math.min(H - 8, by - 2)
      const rx = fi === 4 ? 30 : 34
      const ry = fi === 4 ? 5.5 : 6.5
      for (let y = 2; y < H - 2; y += 1) {
        for (let x = 2; x < W - 2; x += 1) {
          const d = Math.hypot((x - cx) / rx, (y - flareY) / ry)
          const ring = Math.max(0, 1 - Math.abs(d - (fi === 4 ? 0.72 : 0.94)) / 0.22)
          const core = fi === 4 ? Math.max(0, 1 - d / 0.5) : 0
          const s = clamp01(Math.max(ring * 0.92, core))
          if (s < 0.24) continue
          blendPixel(out, W, H, x, y, 242, s > 0.65 ? 226 : 172, s > 0.65 ? 148 : 54, Math.round(s * 245))
        }
      }
      if (fi === 4) paintStarFlash(out, W, H, cx, Math.min(H - 12, by - 3), 10, 0.95)
    }

    if (fi === 6) applyBayerDissolve(out, W, H, 0.62)
    if (fi === 7) applyBayerDissolve(out, W, H, 0.28)
    applyDarkSelOut(out, W, H, INK_WARM, 180, 245, 1)
    capMaxLuma(out, 242)
    clearEdgeMargin(out, W, H, 2)
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        if ((y < 2 || y >= H - 2 || x < 2 || x >= W - 2) && out[(y * W + x) * 4 + 3] > 0) {
          throw new Error(`Vi Da F${fi} leaked into 2px border at (${x},${y})`)
        }
      }
    }
    frames.push(out)
  }
  return { id: 'combat/tl-staff-vi-da', name: 'Thieu Lam Vi Da Vertical Staff Slam', sheet: 'tl_staff_vi_da.webp', w: W, h: H, frames, loop: false, pivot: [56, 172] }
}

// 4) tl_staff_vi_da_hit (96x96, 8F, ground_flat) & 6) tl_phong_ma_ground_hit (88x88, 8F, ground_flat)
function bakeGroundShockRing({ id, name, sheet, size, warmGold }) {
  const W = size, H = size
  const cx = W / 2, cy = H / 2
  const maxR = W * 0.44
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    const t = fi / 7
    const rOuter = maxR * (0.28 + 0.7 * Math.pow(t, 0.65))
    const rInner = maxR * (0.14 + 0.52 * Math.pow(t, 0.8))
    const fade = fi <= 2 ? 1.0 : Math.max(0.15, 1 - (fi - 2) * 0.165)
    for (let y = 2; y < H - 2; y += 1) {
      for (let x = 2; x < W - 2; x += 1) {
        const dx = x - cx, dy = y - cy
        const d = Math.hypot(dx, dy)
        const ang = Math.atan2(dy, dx)
        const crackWave = 0.72 + 0.28 * Math.sin(ang * 8 + 0.4)
        const outerBand = Math.max(0, 1 - Math.abs(d - rOuter) / (4.2 - t * 1.4)) * crackWave
        const innerBand = Math.max(0, 1 - Math.abs(d - rInner) / 2.8) * (fi <= 4 ? 0.8 : 0.3)
        // Radial stone fracture spokes
        const spokeHit = Math.pow(Math.abs(Math.cos(ang * 4 + (warmGold ? 0.2 : 0.6))), 12)
        const spokes = d > 4 && d < rOuter * 0.96 ? spokeHit * (1 - d / (maxR * 1.15)) * 0.85 : 0
        const centerBurst = fi <= 2 ? Math.max(0, 1 - d / (maxR * 0.34)) * (1 - fi * 0.25) : 0
        const s = clamp01(Math.max(outerBand, innerBand, spokes, centerBurst) * fade)
        if (s < 0.22) continue
        const r = s > 0.72 ? 242 : s > 0.46 ? (warmGold ? 236 : 216) : (warmGold ? 182 : 162)
        const g = s > 0.72 ? 228 : s > 0.46 ? (warmGold ? 184 : 158) : (warmGold ? 116 : 94)
        const b = s > 0.72 ? 164 : s > 0.46 ? (warmGold ? 72 : 58) : (warmGold ? 34 : 28)
        blendPixel(out, W, H, x, y, r, g, b, Math.round(s * 245))
      }
    }
    if (fi >= 6) applyBayerDissolve(out, W, H, fi === 6 ? 0.56 : 0.26)
    applyDarkSelOut(out, W, H, INK_WARM, 160, 225, 1)
    capMaxLuma(out, 242)
    clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }
  return { id, name, sheet, w: W, h: H, frames, loop: false, pivot: [Math.round(cx), Math.round(cy)] }
}

// 5) tl_phong_ma_staff_topple (112x96, 8F): upright wp4002a_staff.glb toppling 0->90 around grounded base
async function bakePhongMaTopple(page) {
  const W = 112, H = 96
  const poses = [
    { px: -1.18, py: -1.35, toppleDeg: 0, sc: 0.96, spinY: 0 },    // F0: planted exact 0 deg upright!
    { px: -1.18, py: -1.35, toppleDeg: 9, sc: 1.0, spinY: 18 },    // F1: leaning forward to topple
    { px: -1.18, py: -1.35, toppleDeg: 34, sc: 1.04, spinY: 42 },  // F2: accelerating downward arc
    { px: -1.18, py: -1.35, toppleDeg: 66, sc: 1.08, spinY: 68 },  // F3: whipping down with golden fan smear
    { px: -1.18, py: -1.35, toppleDeg: 90, sc: 1.1, spinY: 88 },   // F4: exact 90-DEG HORIZONTAL GROUND SLAM!
    { px: -1.18, py: -1.35, toppleDeg: 84, sc: 1.05, spinY: 98 },  // F5: slight impact rebound
    { px: -1.18, py: -1.35, toppleDeg: 89, sc: 1.0, spinY: 106 },  // F6: settle + dissolve
    { px: -1.18, py: -1.35, toppleDeg: 90, sc: 0.94, spinY: 112 }, // F7: Bayer wisp dissolve
  ]
  const rendered = await page.evaluate((ps) => window.__RENDER_PHONG_MA_TOPPLE__(ps), poses)
  const smearRamp = [[166, 94, 28], [204, 128, 38], [228, 166, 60], [240, 206, 108], [242, 234, 190]]
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const r = rendered[fi]
    const out = new Uint8ClampedArray(W * H * 4)
    if (fi >= 2 && fi <= 5) {
      const span = fi === 2 ? 0.50 : fi === 3 ? 1.05 : fi === 4 ? 1.32 : 0.65
      const fade = fi <= 4 ? 0.94 : 0.52
      paintSmearArc(out, W, H, r.pivotPx[0], r.pivotPx[1], r.tipPx, span, fade, 0.48, smearRamp)
    }
    const weapon = new Uint8ClampedArray(r.rgba)
    for (let i = 0; i < weapon.length; i += 4) weapon[i + 3] = weapon[i + 3] >= 88 ? 255 : 0
    compositeOver(out, weapon, W, H, 1)

    if (fi === 4 || fi === 5) {
      paintStarFlash(out, W, H, r.tipPx[0], r.tipPx[1], fi === 4 ? 20 : 14, fi === 4 ? 1.0 : 0.65)
      // Mid-shaft ground dust flash along toppled staff
      const midX = (r.pivotPx[0] + r.tipPx[0]) * 0.55
      const midY = (r.pivotPx[1] + r.tipPx[1]) * 0.5 + 3
      paintStarFlash(out, W, H, midX, midY, 13, fi === 4 ? 0.72 : 0.42)
    }
    if (fi === 6) applyBayerDissolve(out, W, H, 0.64)
    if (fi === 7) applyBayerDissolve(out, W, H, 0.28)
    applyDarkSelOut(out, W, H, INK_WARM, 180, 245, 1)
    capMaxLuma(out, 242)
    clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }
  return { id: 'combat/tl-phong-ma-staff-topple', name: 'Thieu Lam Phong Ma Staff Topple', sheet: 'tl_phong_ma_staff_topple.webp', w: W, h: H, frames, loop: false, pivot: [26, 78] }
}

// 7) tl_phuc_ma_18_staff_ghost (112x64, 8F, loop=true): 3 rotating translucent wp4002a_staff.glb phantoms
async function bakePhucMa18StaffGhost(page) {
  const W = 112, H = 64
  const rendered = await page.evaluate(() => window.__RENDER_PHUC_MA_18_GHOSTS__(8))
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    // Add subtle previous-frame afterimage ghost for silky motion-blur swirl
    const prev = rendered[(fi + 7) % 8].rgba
    const cur = rendered[fi].rgba
    const prevBuf = new Uint8ClampedArray(prev)
    const curBuf = new Uint8ClampedArray(cur)
    // Keep ghosts sleek and translucent golden-bronze so hero remains crystal-clear!
    compositeOver(out, prevBuf, W, H, 0.34, [0.95, 0.74, 0.28, 34, 18, 0])
    compositeOver(out, curBuf, W, H, 0.74, [1.05, 0.88, 0.42, 42, 24, 2])
    applyDarkSelOut(out, W, H, [42, 24, 12], 130, 195, 2)
    capMaxLuma(out, 240)
    clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }
  return { id: 'combat/tl-phuc-ma-18-staff-ghost', name: 'Thieu Lam Phuc Ma 18 Staff Ghosts', sheet: 'tl_phuc_ma_18_staff_ghost.webp', w: W, h: H, frames, loop: true, pivot: [56, 32] }
}

function buildContactSheet(renderedList) {
  const py = `
import json, os, sys
from PIL import Image, ImageDraw
data = json.load(open(sys.argv[1], 'r', encoding='utf-8'))
out_path = sys.argv[2]
PAD, GAP, ROW_HDR = 12, 4, 20
max_cols = max(item['n'] for item in data)
cell_s = 96
w = PAD * 2 + max_cols * cell_s + (max_cols - 1) * GAP
h = PAD * 2 + 26 + sum(ROW_HDR + cell_s * 2 + GAP for _ in data)
cs = Image.new("RGBA", (w, h), (18, 20, 26, 255))
draw = ImageDraw.Draw(cs)
draw.text((PAD, 8), "WAVE 3 THIEU LAM GLB WEAPONS CONTACT SHEET (TOP: DAY / BOT: NIGHT)", fill=(242, 224, 178, 255))
cy = PAD + 24
for item in data:
  draw.text((PAD, cy), f"{item['id']} ({item['w']}x{item['h']}, {item['n']}F, {item['bytes']} B)", fill=(248, 212, 124, 255))
  cy += ROW_HDR
  scale = min(cell_s / max(1, item['w']), cell_s / max(1, item['h']))
  rw = max(1, round(item['w'] * scale))
  rh = max(1, round(item['h'] * scale))
  ox = (cell_s - rw) // 2
  oy = (cell_s - rh) // 2
  for fi in range(item['n']):
    x0 = PAD + fi * (cell_s + GAP)
    fr = Image.open(item['framePaths'][fi]).convert("RGBA").resize((rw, rh), Image.Resampling.NEAREST)
    top = Image.new("RGBA", (cell_s, cell_s), (206, 198, 180, 255))
    top.alpha_composite(fr, (ox, oy))
    bot = Image.new("RGBA", (cell_s, cell_s), (22, 26, 36, 255))
    bot.alpha_composite(fr, (ox, oy))
    cs.paste(top, (x0, cy))
    cs.paste(bot, (x0, cy + cell_s))
    draw.rectangle([x0 - 1, cy - 1, x0 + cell_s, cy + cell_s * 2], outline=(68, 74, 90, 255))
    draw.text((x0 + 3, cy + 2), f"F{fi}", fill=(36, 40, 48, 255))
  cy += cell_s * 2 + GAP
os.makedirs(os.path.dirname(out_path), exist_ok=True)
cs.save(out_path)
`
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-w3-cs-'))
  try {
    const jsonItems = renderedList.map((item) => {
      const framePaths = item.frames.map((rgba, fi) => {
        const fp = path.join(tmpDir, `${item.id.replace('/', '_')}_${fi}.png`)
        fs.writeFileSync(fp, encodePNG(item.w, item.h, rgba))
        return fp
      })
      return { id: item.id, w: item.w, h: item.h, n: item.frames.length, bytes: item.bytes, framePaths }
    })
    const metaFile = path.join(tmpDir, 'cs.json')
    const pyFile = path.join(tmpDir, 'cs.py')
    fs.writeFileSync(metaFile, JSON.stringify(jsonItems), 'utf8')
    fs.writeFileSync(pyFile, py, 'utf8')
    const res = spawnSync('python', [pyFile, metaFile, CONTACT_SHEET_OUT], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`Contact sheet failed: ${res.stderr || res.stdout}`)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

async function main() {
  fs.mkdirSync(FX_DIR, { recursive: true })
  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0]
    if (cleanUrl === '/' || cleanUrl === '/bake.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(BAKE_HTML)
      return
    }
    const targetPath = path.resolve(REPO_ROOT, cleanUrl.replace(/^\/+/, ''))
    if (!targetPath.startsWith(REPO_ROOT) || !fs.existsSync(targetPath)) {
      res.writeHead(404); res.end('Not found'); return
    }
    const ext = path.extname(targetPath).toLowerCase()
    const mime = ext === '.js' || ext === '.mjs' ? 'application/javascript; charset=utf-8' : ext === '.glb' ? 'model/gltf-binary' : 'application/octet-stream'
    res.writeHead(200, { 'Content-Type': mime })
    fs.createReadStream(targetPath).pipe(res)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const executablePath = resolveChromiumExecutable()
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  })

  try {
    const page = await browser.newPage({ viewport: { width: 128, height: 176 } })
    await page.goto(`http://127.0.0.1:${port}/bake.html`, { waitUntil: 'networkidle' })
    const onlyViDa = process.argv.includes('--only=vi-da')

    const results = onlyViDa
      ? [await bakeStaffViDa(page)]
      : [
          await bakeSaberPhucMa(page),
          bakeSaberPhucMaHit(),
          await bakeStaffViDa(page),
          bakeGroundShockRing({ id: 'combat/tl-staff-vi-da-hit', name: 'Thieu Lam Vi Da Ground Hit', sheet: 'tl_staff_vi_da_hit.webp', size: 96, warmGold: true }),
          await bakePhongMaTopple(page),
          bakeGroundShockRing({ id: 'combat/tl-phong-ma-ground-hit', name: 'Thieu Lam Phong Ma Ground Hit', sheet: 'tl_phong_ma_ground_hit.webp', size: 88, warmGold: false }),
          await bakePhucMa18StaffGhost(page),
        ]

    const newEntries = []
    const renderedList = []
    for (const item of results) {
      const packed = packGrid(item.frames, item.w, item.h, 4)
      const outPath = path.join(FX_DIR, item.sheet)
      const bytes = writeLosslessWebp(packed.sheetRgba, packed.sheetW, packed.sheetH, outPath)
      newEntries.push({
        id: item.id, name: item.name, category: 'combat', sheet: item.sheet,
        frameWidth: item.w, frameHeight: item.h, frameCount: item.frames.length,
        cols: packed.cols, rows: packed.rows, imageWidth: packed.sheetW, imageHeight: packed.sheetH,
        fps: 16, loop: item.loop, pivot: item.pivot, bytes,
        mitAttribution: 'Hiep Khach Hanh HD-2D Co Long GLB Baker',
      })
      renderedList.push({ id: item.id, w: item.w, h: item.h, frames: item.frames, bytes })
      console.log(`[BAKED] ${item.id} -> ${item.sheet} (${item.w}x${item.h}, ${item.frames.length}F, ${bytes} B)`)
    }

    const rawManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
    const newIds = new Set(newEntries.map((e) => e.id))
    const preserved = rawManifest.effects.filter((e) => !newIds.has(e.id))
    const nextEffects = [...preserved, ...newEntries]
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify({
      schemaVersion: '1.0.0-hd2d-fx',
      mitAttribution: rawManifest.mitAttribution ?? 'patch-gg/pixelfx (MIT)',
      count: nextEffects.length,
      effects: nextEffects,
    }, null, 2) + '\n', 'utf8')
    buildContactSheet(renderedList)
    console.log(`[OK] Updated fx-manifest.json (count=${nextEffects.length}) & wrote ${CONTACT_SHEET_OUT}`)
  } finally {
    await browser.close()
    server.close()
  }
}

main().then(() => process.exit(0)).catch((err) => { console.error('[BAKE FAILED]', err); process.exit(1) })
