#!/usr/bin/env node
// Bake all 7 Wave 2A HD-2D 16 FPS combat & Than Phap pixel-art flipbooks:
//   1) combat/basic-con-sweep           -> basic_con_sweep.webp           (128x112, 8F @ 16FPS) [3D wp4002a_staff.glb ortho smash, impact F3]
//   2) combat/basic-con-shockring       -> basic_con_shockring.webp       (128x128, 8F @ 16FPS) [ground_flat dust-and-wind shockwave ring]
//   3) combat/tp-kim-nhan-feather-burst -> tp_kim_nhan_feather_burst.webp (112x112, 12F @ 16FPS) [pixelfx holy/feather-burst jade-ivory]
//   4) combat/tp-nhat-vi-water-ripple   -> tp_nhat_vi_water_ripple.webp   (112x112, 8F @ 16FPS) [pixelfx water/ripples ground_flat]
//   5) combat/tp-nhat-vi-water-splash   -> tp_nhat_vi_water_splash.webp   (112x88,  8F @ 16FPS) [pixelfx water/splash crown + droplets]
//   6) combat/tp-the-van-cloud-pad      -> tp_the_van_cloud_pad.webp      (120x120, 8F @ 16FPS) [sumi-e midair cloud-step pad]
//   7) combat/tp-lang-ba-cuu-cung       -> tp_lang_ba_cuu_cung.webp       (160x160, 8F @ 16FPS, loop=true) [Nine Palaces Bagua ground grid]
// Updates public/assets/hd2d/fx/fx-manifest.json and exports test-results/wave2a-basic-thanphap/wave2a_fx_contact_sheet.png.

import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const require = createRequire(path.join(REPO_ROOT, 'package.json'))
const { chromium } = require('playwright')

const FX_DIR = path.join(REPO_ROOT, 'public', 'assets', 'hd2d', 'fx')
const MANIFEST_PATH = path.join(FX_DIR, 'fx-manifest.json')
const PIXELFX_ROOT = path.join(REPO_ROOT, 'tools', 'wuxia-sprite-pipeline', 'work', '_pixelfx_src')
const CONTACT_SHEET_OUT = path.join(REPO_ROOT, 'test-results', 'wave2a-basic-thanphap', 'wave2a_fx_contact_sheet.png')

const core = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'core', 'index.js')).href)
const impactsLib = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'impacts', '_lib.js')).href)
const holyLib = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'holy', '_lib.js')).href)
const waterLib = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'water', '_lib.js')).href)

const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)

// --- Minimal PNG encoder for temporary Pillow bridge ---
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-w2a-webp-'))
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
        rgba[i] = 0
        rgba[i + 1] = 0
        rgba[i + 2] = 0
        rgba[i + 3] = 0
      }
    }
  }
}

function quantizeBinaryBayerAlpha(rgba, w, h, cutLow = 44, cutHigh = 196) {
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4
      const a = rgba[idx + 3]
      if (a === 0) continue
      if (a >= cutHigh) {
        rgba[idx + 3] = 255
        continue
      }
      if (a < cutLow) {
        rgba[idx] = 0
        rgba[idx + 1] = 0
        rgba[idx + 2] = 0
        rgba[idx + 3] = 0
        continue
      }
      const thr = BAYER_4X4[((y & 3) << 2) | (x & 3)]
      if (a / 255 > thr) {
        rgba[idx + 3] = 255
      } else {
        rgba[idx] = 0
        rgba[idx + 1] = 0
        rgba[idx + 2] = 0
        rgba[idx + 3] = 0
      }
    }
  }
}

function applyDarkSelOut(rgba, w, h, inkRgb, minSolidAlpha = 185, outlineAlpha = 235, minNeighbors = 1) {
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
        rgba[idx] = inkRgb[0]
        rgba[idx + 1] = inkRgb[1]
        rgba[idx + 2] = inkRgb[2]
        rgba[idx + 3] = outlineAlpha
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

function renderPixelfxModule(spec) {
  const {
    mod,
    opts,
    frameCount,
    fps,
    cols,
    startOffsetSec = 0,
    dtScale = 1,
    selOutInk = null,
    binaryBayer = false,
    maxLuma = 242,
    selOutMinNeighbors = 1,
  } = spec
  const [w, h] = mod.meta.size
  const [ox, oy] = mod.meta.origin
  const bare = core.createFrame(w, h)
  const inst = core.createFx(mod, { x: ox, y: oy, ...opts })
  if (startOffsetSec > 0) inst.update(startOffsetSec)
  const frames = []
  for (let i = 0; i < frameCount; i += 1) {
    if (i > 0) inst.update((1 / fps) * dtScale)
    core.clearFrame(bare)
    if (typeof inst.drawBack === 'function') inst.drawBack(bare)
    inst.draw(bare)
    const rgba = core.composite(bare, new Uint8ClampedArray(w * h * 4), null, opts.light ?? 0.22)
    if (binaryBayer) quantizeBinaryBayerAlpha(rgba, w, h)
    if (selOutInk) {
      applyDarkSelOut(rgba, w, h, selOutInk, binaryBayer ? 240 : 180, binaryBayer ? 255 : 230, selOutMinNeighbors)
    }
    capMaxLuma(rgba, maxLuma)
    clearEdgeMargin(rgba, w, h, 2)
    frames.push(rgba)
  }
  const packed = packGrid(frames, w, h, cols)
  return { w, h, ...packed, frames, pivot: [ox, oy] }
}

// =========================================================================
// 1) combat/basic-con-sweep: Orthographic pixelized Co Long wp4002a_staff.glb
//    Overhead downward staff smash, exact touchdown on Frame 3 (F3 @ ~0.2075s).
// =========================================================================
function resolveChromiumExecutable() {
  try {
    const def = chromium.executablePath()
    if (def && fs.existsSync(def)) return def
  } catch {
    // fall through to local ms-playwright cache scan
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

async function bakeBasicConSweepFromGlb() {
  const W = 128
  const H = 112
  const COLS = 4
  const FRAME_COUNT = 8
  const FPS = 16

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>html,body{margin:0;background:transparent;overflow:hidden}</style></head>
<body>
<canvas id="c" width="${W}" height="${H}"></canvas>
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

window.__RENDER_CON_SMASH__ = async (poses) => {
  const W = ${W}, H = ${H}
  // 25 px/m density: 128px / 25 = 5.12m wide => halfW = 2.56m, halfH = 2.24m
  const halfW = 2.56
  const halfH = 2.24
  canvas.width = W
  canvas.height = H
  renderer.setSize(W, H, false)

  const scene = new THREE.Scene()
  const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 30)
  cam.position.set(0, 0, 6.0)
  cam.lookAt(0, 0, 0)

  const key = new THREE.DirectionalLight(0xfff4df, 2.65)
  key.position.set(-2.4, 3.8, 3.6)
  const rim = new THREE.DirectionalLight(0xffcb78, 1.85)
  rim.position.set(2.8, -0.5, 2.2)
  const hemi = new THREE.HemisphereLight(0xfff1d6, 0x3a2a1c, 1.4)
  scene.add(key, rim, hemi)

  // Cancel wp4002a_staff.glb intrinsic +9.11035 deg XY shaft lean so 0 deg is strictly flat horizontal!
  const STAFF_AXIS_ALIGN_RAD = THREE.MathUtils.degToRad(9.11035)
  const gltf = await loader.loadAsync('/art-source/colong_3d_source/weapons/wp4002a_staff.glb')
  const raw = gltf.scene.clone(true)
  raw.rotation.set(0, 0, STAFF_AXIS_ALIGN_RAD)
  raw.updateMatrixWorld(true)
  const rawBox = new THREE.Box3().setFromObject(raw)
  const rawCtr = rawBox.getCenter(new THREE.Vector3())
  raw.position.sub(rawCtr)
  const alignGroup = new THREE.Group()
  alignGroup.add(raw)
  alignGroup.updateMatrixWorld(true)

  const aBox = new THREE.Box3().setFromObject(alignGroup)
  const aSz = aBox.getSize(new THREE.Vector3())
  const lenScale = 2.68 / Math.max(aSz.y, 0.001)
  const gripGroup = new THREE.Group()
  gripGroup.add(alignGroup)
  gripGroup.scale.set(lenScale * 2.45, lenScale, lenScale * 2.45)
  raw.traverse((n) => {
    if (!n.isMesh) return
    const mats = Array.isArray(n.material) ? n.material : [n.material]
    for (const m of mats) {
      if (!m) continue
      m.side = THREE.DoubleSide
      if (m.isMeshStandardMaterial) {
        m.roughness = 0.30
        m.metalness = 0.24
        m.emissive = new THREE.Color(0x6b3e14)
        m.emissiveIntensity = 0.45
      }
    }
  })
  gripGroup.updateMatrixWorld(true)
  const sBox = new THREE.Box3().setFromObject(gripGroup)
  const sCtr = sBox.getCenter(new THREE.Vector3())
  // Seat bottom butt ferrule at local y = 0 and center X/Z at 0 for exact flat horizontal ground contact.
  gripGroup.position.set(-sCtr.x, -sBox.min.y, -sCtr.z)

  const pivot = new THREE.Group()
  pivot.add(gripGroup)
  scene.add(pivot)
  pivot.updateMatrixWorld(true)

  const tipMarker = new THREE.Object3D()
  const buttMarker = new THREE.Object3D()
  const staffHeight = sBox.max.y - sBox.min.y
  tipMarker.position.set(0, staffHeight - 0.04, 0)
  buttMarker.position.set(0, 0.04, 0)
  pivot.add(tipMarker, buttMarker)

  function projectPx(obj) {
    const v = new THREE.Vector3()
    obj.getWorldPosition(v)
    v.project(cam)
    return [(v.x * 0.5 + 0.5) * W, (-v.y * 0.5 + 0.5) * H]
  }

  const out = []
  for (const p of poses) {
    pivot.position.set(p.px, p.py, 0)
    // p.angDeg: 0 = exact flat horizontal (+X), -90 = exact straight vertical overhead (+Y)
    pivot.rotation.set(0, 0, THREE.MathUtils.degToRad(-(p.angDeg + 90)))
    pivot.scale.setScalar(p.sc)
    gripGroup.rotation.set(0, THREE.MathUtils.degToRad(p.spinY || 0), 0)
    pivot.updateMatrixWorld(true)
    renderer.clear()
    renderer.render(scene, cam)
    const gl = renderer.getContext()
    const pixels = new Uint8Array(W * H * 4)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    // Flip Y from WebGL bottom-up to top-down RGBA
    const flipped = new Uint8Array(W * H * 4)
    for (let y = 0; y < H; y += 1) {
      const src = (H - 1 - y) * W * 4
      flipped.set(pixels.subarray(src, src + W * 4), y * W * 4)
    }
    out.push({
      rgba: Array.from(flipped),
      pivotPx: projectPx(pivot),
      tipPx: projectPx(tipMarker),
      buttPx: projectPx(buttMarker),
    })
  }
  return out
}
</script>
</body>
</html>`

  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0]
    if (cleanUrl === '/' || cleanUrl === '/bake.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(html)
      return
    }
    const targetPath = path.resolve(REPO_ROOT, cleanUrl.replace(/^\/+/, ''))
    if (!targetPath.startsWith(REPO_ROOT) || !fs.existsSync(targetPath)) {
      res.writeHead(404)
      res.end('Not found')
      return
    }
    const ext = path.extname(targetPath).toLowerCase()
    const mime =
      ext === '.js' || ext === '.mjs'
        ? 'application/javascript; charset=utf-8'
        : ext === '.glb'
          ? 'model/gltf-binary'
          : 'application/octet-stream'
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
    const page = await browser.newPage({ viewport: { width: W, height: H } })
    await page.goto(`http://127.0.0.1:${port}/bake.html`, { waitUntil: 'networkidle' })
    // 8 frames @ 16 FPS: F0 overhead raised (-84 deg) -> F1/F2 straight downward whip -> F3 EXACT FLAT HORIZONTAL GROUND SLAM (0 deg) -> F4 micro-bounce (-3 deg) -> F5 flat settle (0 deg) -> F6/F7 Bayer dissolve flat on ground
    const poses = [
      { px: -1.32, py: -1.26, angDeg: -84, sc: 0.96, spinY: 0 },   // F0: raised nearly straight overhead
      { px: -1.32, py: -1.30, angDeg: -52, sc: 1.02, spinY: 22 },  // F1: accelerating straight down
      { px: -1.32, py: -1.34, angDeg: -20, sc: 1.06, spinY: 44 },  // F2: whipping down with golden-tan smear
      { px: -1.32, py: -1.38, angDeg: 0, sc: 1.08, spinY: 64 },    // F3: EXACT 0-DEG FLAT GROUND IMPACT (~0.2075s)
      { px: -1.32, py: -1.38, angDeg: -3, sc: 1.05, spinY: 72 },   // F4: tiny bounce on flat ground
      { px: -1.32, py: -1.38, angDeg: 0, sc: 1.02, spinY: 78 },    // F5: resting completely straight flat on ground
      { px: -1.32, py: -1.38, angDeg: 0, sc: 1.0, spinY: 82 },     // F6: Bayer pixel dissolve flat on ground
      { px: -1.32, py: -1.38, angDeg: 0, sc: 0.98, spinY: 86 },    // F7: final Bayer wisp dissolve flat on ground
    ]
    const rendered = await page.evaluate((ps) => window.__RENDER_CON_SMASH__(ps), poses)

    // Composite amber-gold overhead motion smear + F3 impact flash underneath/around the 3D pixelized staff!
    const frames = []
    const smearRamp = [
      [136, 78, 28],
      [186, 118, 38],
      [226, 170, 68],
      [240, 214, 128],
      [244, 236, 198],
    ]

    for (let fi = 0; fi < FRAME_COUNT; fi += 1) {
      const r = rendered[fi]
      const staffRgba = new Uint8ClampedArray(r.rgba)
      const out = new Uint8ClampedArray(W * H * 4)

      // 1) Paint crisp golden-amber overhead arc smear strictly on downward swing F1..F3 (zero soot spikes on F4+!)
      if (fi >= 1 && fi <= 3) {
        const cx = r.pivotPx[0]
        const cy = r.pivotPx[1]
        const tipDist = Math.hypot(r.tipPx[0] - cx, r.tipPx[1] - cy)
        const headAng = Math.atan2(r.tipPx[1] - cy, r.tipPx[0] - cx)
        const sweepSpan = fi === 1 ? 0.62 : fi === 2 ? 1.08 : 1.18
        const fade = fi <= 2 ? 0.96 : 0.88
        for (let y = 2; y < H - 2; y += 1) {
          for (let x = 2; x < W - 2; x += 1) {
            const dx = x - cx
            const dy = y - cy
            const dist = Math.hypot(dx, dy)
            // Keep smear as a crisp crescent blade band along outer half of staff (hollow near grip!)
            const rMin = tipDist * 0.60
            const rMax = tipDist * 1.05
            if (dist < rMin || dist > rMax) continue
            const ang = Math.atan2(dy, dx)
            let delta = headAng - ang
            while (delta > Math.PI) delta -= Math.PI * 2
            while (delta < -Math.PI) delta += Math.PI * 2
            if (delta < 0.02 || delta > sweepSpan) continue
            const u = core.clamp(delta / sweepSpan)
            const radial = (dist - rMin) / Math.max(1, rMax - rMin)
            // Outer tip edge is brightest and thickest; tapers cleanly to thin crescent tail
            const bandMask = radial > 0.14 + u * 0.48 ? 1.0 : 0.0
            if (bandMask <= 0) continue
            const outerBias = Math.pow(radial, 0.65) * Math.sin(Math.min(1, radial * 1.04) * Math.PI * 0.92)
            const streak = 0.84 + 0.16 * Math.sin(radial * 20 + fi * 2.1)
            const strength = (1 - u * 0.80) * outerBias * fade * streak
            if (strength < 0.24) continue
            const thr = BAYER_4X4[((y & 3) << 2) | (x & 3)]
            if (strength < 0.46 && strength < thr * 0.72) continue
            const ci = strength > 0.78 ? 4 : strength > 0.60 ? 3 : strength > 0.42 ? 2 : strength > 0.30 ? 1 : 0
            const rgb = smearRamp[ci]
            const idx = (y * W + x) * 4
            out[idx] = rgb[0]
            out[idx + 1] = rgb[1]
            out[idx + 2] = rgb[2]
            out[idx + 3] = 255
          }
        }
      }

      // 2) Composite pixelized 3D staff over smear (with Bayer fade on F6-F7)
      const staffFade = fi <= 4 ? 1.0 : fi === 5 ? 0.88 : fi === 6 ? 0.52 : 0.24
      for (let y = 2; y < H - 2; y += 1) {
        for (let x = 2; x < W - 2; x += 1) {
          const idx = (y * W + x) * 4
          const a = staffRgba[idx + 3]
          if (a < 90) continue
          if (staffFade < 0.99) {
            const thr = BAYER_4X4[((y & 3) << 2) | (x & 3)]
            if (staffFade < thr) continue
          }
          // Slightly warm-boost the 3D wood staff pixels so they match Wuxia palette cleanly
          out[idx] = Math.min(242, Math.round(staffRgba[idx] * 1.08 + 10))
          out[idx + 1] = Math.min(238, Math.round(staffRgba[idx + 1] * 1.03 + 6))
          out[idx + 2] = Math.min(220, Math.round(staffRgba[idx + 2] * 0.94))
          out[idx + 3] = 255
        }
      }

      // 3) Exact touchdown impact starburst + horizontal ground-contact shock flash along the flat staff shaft on F3-F4
      if (fi === 3 || fi === 4) {
        const tx = Math.round(r.tipPx[0])
        const ty = Math.round(r.tipPx[1])
        const bx = Math.round(r.buttPx[0])
        const by = Math.round(r.buttPx[1])
        // Linear golden impact gleam directly underneath the flat resting shaft
        const flashW = fi === 3 ? 4 : 2
        for (let x = Math.max(2, Math.min(bx, tx) - 4); x <= Math.min(W - 3, Math.max(bx, tx) + 6); x += 1) {
          const u = (x - bx) / Math.max(1, tx - bx)
          const baseY = Math.round(by + (ty - by) * Math.max(0, Math.min(1, u))) + 3
          const weight = 0.45 + 0.55 * Math.max(0, Math.min(1, u))
          for (let dy = -flashW; dy <= flashW; dy += 1) {
            const yy = baseY + dy
            if (yy < 2 || yy >= H - 2) continue
            const s = (1 - Math.abs(dy) / (flashW + 1)) * weight * (fi === 3 ? 0.95 : 0.55)
            if (s < 0.25) continue
            const idx = (yy * W + x) * 4
            if (out[idx + 3] >= 240 && dy < 0) continue
            const c = s > 0.72 ? smearRamp[4] : s > 0.48 ? smearRamp[3] : smearRamp[2]
            out[idx] = c[0]; out[idx + 1] = c[1]; out[idx + 2] = c[2]; out[idx + 3] = 255
          }
        }
        const rad = fi === 3 ? 18 : 13
        for (let y = Math.max(2, ty - rad); y < Math.min(H - 2, ty + rad); y += 1) {
          for (let x = Math.max(2, tx - rad); x < Math.min(W - 2, tx + rad); x += 1) {
            const dx = x - tx
            const dy = y - ty
            const d = Math.hypot(dx, dy)
            const a = Math.atan2(dy, dx)
            const starR = (fi === 3 ? 11 : 6.5) * (0.65 + 0.55 * Math.pow(Math.abs(Math.cos(a * 4 + 0.3)), 2.2))
            if (d > starR) continue
            const idx = (y * W + x) * 4
            const c = d < starR * 0.45 ? smearRamp[4] : d < starR * 0.8 ? smearRamp[3] : smearRamp[2]
            out[idx] = c[0]
            out[idx + 1] = c[1]
            out[idx + 2] = c[2]
            out[idx + 3] = 255
          }
        }
      }

      // 4) Crisp 1px dark warm-ink sel-out & hygiene
      applyDarkSelOut(out, W, H, [24, 18, 14], 240, 255, 1)
      capMaxLuma(out, 242)
      clearEdgeMargin(out, W, H, 2)
      frames.push(out)
    }

    const packed = packGrid(frames, W, H, COLS)
    const outWebp = path.join(FX_DIR, 'basic_con_sweep.webp')
    const bytes = writeLosslessWebp(packed.sheetRgba, packed.sheetW, packed.sheetH, outWebp)
    return {
      entry: {
        id: 'combat/basic-con-sweep',
        name: 'Basic Con Pixelized Co Long Staff Smash',
        category: 'combat',
        sheet: 'basic_con_sweep.webp',
        frameWidth: W,
        frameHeight: H,
        frameCount: FRAME_COUNT,
        cols: packed.cols,
        rows: packed.rows,
        imageWidth: packed.sheetW,
        imageHeight: packed.sheetH,
        fps: FPS,
        loop: false,
        pivot: [Math.round(W * 0.24), Math.round(H * 0.81)],
        bytes,
        mitAttribution: 'HKH Co Long 3D Ortho Pixel Bake + patch-gg/pixelfx (MIT)',
      },
      w: W,
      h: H,
      frames,
      bytes,
    }
  } finally {
    await browser.close()
    server.close()
  }
}

// =========================================================================
// 2) combat/basic-con-shockring: Ground-flat dust & wind air pressure ring
// =========================================================================
const basicConShockringMod = {
  meta: {
    name: 'Basic Con Ground Shockwave Air-Ring',
    desc: 'Top-down terrain-conformed air pressure ring, radial wind streaks, and earthen dust expanding from staff touchdown.',
    tags: ['melee', 'staff', 'shockwave', 'ground', 'one-shot'],
    size: [128, 128],
    origin: [64, 64],
    duration: 0.5,
    loop: false,
    fps: 16,
    bg: 'ground',
    options: {
      palette: ['#18120e', '#4d3826', '#8d6a46', '#c8a16b', '#e6cca0', '#f4e8ce', '#f2efe6'],
      seed: 131,
    },
  },
  create(o) {
    const C = core.fit(o.palette, 7)
    const R = new core.Rng(o.seed)
    const segs = Array.from({ length: 10 }, (_, i) => ({
      a: (i / 10) * core.TAU + R.range(-0.12, 0.12),
      gap: R.range(0.55, 0.85),
      dr: R.range(0.12, 0.34),
      w: R.range(0.85, 1.45),
    }))
    const streaks = Array.from({ length: 12 }, (_, i) => ({
      a: (i / 12) * core.TAU + R.range(-0.14, 0.14),
      len: R.range(10, 18),
      r0: R.range(12, 18),
      spd: R.range(68, 112),
      w: R.range(1.4, 2.5),
    }))
    const puffs = Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * core.TAU + R.range(-0.2, 0.2)
      const spd = R.range(52, 96)
      return {
        x: Math.cos(a) * R.range(8, 14),
        y: Math.sin(a) * R.range(8, 14),
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: R.range(2.8, 4.8),
        life: R.range(0.28, 0.44),
        max: 0.44,
      }
    })
    let t = 0
    return {
      update(dt) {
        t += dt
        for (const q of puffs) {
          q.life -= dt
          q.vx -= q.vx * 3.8 * dt
          q.vy -= q.vy * 3.8 * dt
          q.x += q.vx * dt
          q.y += q.vy * dt
        }
      },
      draw(p) {
        const u = core.clamp(t / 0.46)
        if (u >= 0.99) return
        // Primary expanding air pressure ring (top-down circular sy=1.0 for ground_flat)
        const rMain = 12 + 44 * core.ease.outCubic(u)
        const thick = Math.max(1.2, 5.2 * (1 - u * 0.72))
        const ci = u < 0.22 ? 6 : u < 0.5 ? 5 : u < 0.78 ? 4 : 3
        impactsLib.brokenRing(p, 0, 0, rMain, thick, segs, 0.08 + u * 0.78, C[ci], C[Math.max(1, ci - 2)], 1 - Math.pow(u, 1.5), 1.0, 48)

        // Secondary trailing inner wind ring
        if (u > 0.06 && u < 0.85) {
          const u2 = core.clamp((u - 0.06) / 0.78)
          const rInner = 8 + 31 * core.ease.outCubic(u2)
          impactsLib.brokenRing(p, 0, 0, rInner, Math.max(0.9, 2.8 * (1 - u2)), segs, 0.24 + u2 * 0.65, C[4], C[2], (1 - u2) * 0.85, 1.0, 36)
        }

        // Sharp radial air-rush wind streaks radiating outward
        if (u < 0.65) {
          const su = u / 0.65
          for (const s of streaks) {
            const rStart = s.r0 + s.spd * t * 0.42
            const rEnd = rStart + s.len * (1 - su * 0.55)
            const ca = Math.cos(s.a)
            const sa = Math.sin(s.a)
            p.line(ca * rStart, sa * rStart, ca * rEnd, sa * rEnd, su < 0.35 ? C[5] : C[4], 1 - su * 0.7)
          }
        }

        // Warm earthen dust puffs kicking outward
        for (const q of puffs) {
          const k = q.life / q.max
          if (k <= 0.08) continue
          const rad = q.r * (0.75 + (1 - k) * 0.5)
          p.circle(q.x, q.y, rad, k > 0.55 ? C[3] : C[2], k)
        }
      },
    }
  },
}

// =========================================================================
// 3) combat/tp-kim-nhan-feather-burst: pixelfx holy/feather-burst adapted
//    Crisp white-jade/ivory swallow feathers left behind at cast origin.
// =========================================================================
const kimNhanFeatherBurstMod = {
  meta: {
    name: 'Kim Nhan Cong Feather Burst',
    desc: 'Adapted from pixelfx holy/feather-burst: airy ivory-jade swallow feather puff left behind at cast origin.',
    tags: ['holy', 'feather', 'burst', 'than-phap', 'one-shot'],
    size: [112, 112],
    origin: [56, 52],
    duration: 0.75,
    loop: false,
    fps: 16,
    bg: 'ground',
    options: {
      palette: ['#28363c', '#546e75', '#8aa8aa', '#c6dedb', '#edf3e8', '#f5f2e6'],
      glow: '#e4efe4',
      seed: 19,
    },
  },
  create(o) {
    const F = core.fit(o.palette, 6)
    const G = core.hex(o.glow)
    const R = new core.Rng(o.seed)
    const ps = new core.Particles({ rng: R, ground: () => Infinity, sparks: [F[5], F[4], F[3], F[2]] })
    const loose = new holyLib.Feathers(R, 1e6)
    const lobes = Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * core.TAU + R.range(-0.22, 0.22)
      const d = R.range(4, 11)
      return { x: Math.cos(a) * d, y: Math.sin(a) * d * 0.85, r0: R.range(2.2, 3.6), r1: R.range(5.2, 8.0), life: R.range(0.24, 0.42) }
    })
    for (let i = 0; i < 18; i += 1) {
      const a = (i / 18) * core.TAU + R.range(-0.18, 0.18)
      const sp = R.range(105, 195)
      loose.add({
        x: Math.cos(a) * 3.0,
        y: Math.sin(a) * 3.0,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp * 0.88 - 22,
        a: a + R.range(-0.4, 0.4),
        len: R.range(11, 15),
        wid: R.range(2.9, 3.8),
        life: R.range(0.72, 0.92),
        delay: R.range(0, 0.02),
        sink: R.range(22, 32),
        amp: R.range(8, 13),
      })
    }
    for (let i = 0; i < 8; i += 1) {
      const a = R.range(0, core.TAU)
      const sp = R.range(42, 98)
      loose.add({
        x: 0,
        y: 0,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 14,
        a: R.range(0, core.TAU),
        len: R.range(5.5, 7.5),
        wid: R.range(1.7, 2.2),
        life: R.range(0.5, 0.68),
        back: true,
        sink: R.range(18, 26),
      })
    }
    for (let i = 0; i < 14; i += 1) {
      const a = R.range(0, core.TAU)
      const sp = R.range(28, 108)
      ps.spawn(core.P.FLAKE, R.range(-2, 2), R.range(-2, 2), Math.cos(a) * sp, Math.sin(a) * sp - 10, R.range(0.45, 0.72), R.chance(0.55) ? F[5] : F[4], R.range(0.8, 1.5))
    }
    let t = 0
    return {
      update(dt) {
        t += dt
        ps.update(dt)
        loose.update(dt)
      },
      drawBack(p) {
        loose.draw(p, F, 'back')
        ps.draw(p, 'back')
        for (const l of lobes) {
          const u = t / l.life
          if (u >= 1) continue
          const e = core.ease.outCubic(u)
          const x = l.x * (0.45 + e * 1.2)
          const y = l.y * (0.45 + e * 1.2) - u * 4
          const r = (l.r0 + (l.r1 - l.r0) * core.ease.outCubic(Math.min(1, u * 3))) * (1 - core.ease.inQuad(u))
          if (r < 0.7) continue
          p.circle(x, y, r + 0.7, F[2])
          p.circle(x, y, r, (d, a) => (d > 0.55 && Math.sin(a + 0.8) > 0.2 ? F[3] : d < 0.45 ? F[5] : F[4]))
        }
      },
      draw(p) {
        if (t < 0.08) p.circle(0, 0, 7.5 * (1 - t / 0.14), F[5])
        if (t < 0.22) {
          const u = t / 0.22
          p.ring(0, 0, 5 + 22 * core.ease.outCubic(u), Math.max(1, 2.3 * (1 - u)), (v) => (v > 0.5 ? F[5] : core.mix(F[4], G, 0.35)), 1.0 - u)
        }
        if (t < 0.16) core.sparkle(p, 0, 0, 8 * (1 - t / 0.16), F[5], G, 0.55)
        loose.draw(p, F, 'front')
        ps.draw(p, 'front')
      },
    }
  },
}

// =========================================================================
// 4) combat/tp-nhat-vi-water-ripple: pixelfx water/ripples adapted for ground_flat
// =========================================================================
const JADE_WATER = ['#0c222c', '#154454', '#1f6d7d', '#3399a6', '#5cc2c8', '#9be2e2', '#d8f4f2', '#f0faf8']

const nhatViWaterRippleMod = {
  meta: {
    name: 'Nhat Vi Water-Step Ripple',
    desc: 'Adapted from pixelfx water/ripples: top-down circular jade-aqua stepping ripples with foam crests.',
    tags: ['water', 'ripples', 'than-phap', 'ground', 'one-shot'],
    size: [112, 112],
    origin: [56, 56],
    duration: 0.5,
    loop: false,
    fps: 16,
    bg: 'ground',
    options: { palette: JADE_WATER, seed: 47 },
  },
  create(o) {
    const C = core.fit(o.palette, 8)
    let t = 0
    return {
      update(dt) {
        t += dt
      },
      draw(p) {
        const u = core.clamp(t / 0.48)
        if (u >= 0.99) return
        const rOuter = 9 + 41 * core.ease.outCubic(u)
        const kOuter = Math.pow(1 - u, 1.15) * Math.min(1, (t + 0.04) / 0.08)
        // Top-down sy=1.0 circular ripples with bold outer crest + inner ripple
        p.ring(0, 0, rOuter, Math.max(1.2, 2.6 * (1 - u * 0.5)), u < 0.25 ? C[7] : u < 0.6 ? C[6] : C[5], kOuter * 0.92)
        waterLib.ring(p, 0, 0, rOuter, 1.0, 1.15 * kOuter, C, {
          n: 2,
          gap: 5.5 + u * 3.5,
          half: 0,
          hot: u < 0.24,
          glint: kOuter * 0.95,
          seed: o.seed,
          wob: 0.7 + u * 1.4,
        })
        if (u > 0.14) {
          const u2 = core.clamp((u - 0.14) / 0.86)
          const rInner = 6 + 26 * core.ease.outCubic(u2)
          const kInner = Math.pow(1 - u2, 1.3)
          waterLib.ring(p, 0, 0, rInner, 1.0, 0.9 * kInner, C, {
            n: 1,
            gap: 3,
            half: 0,
            hot: u2 < 0.18,
            glint: kInner * 0.7,
            seed: o.seed + 7,
            wob: 0.5 + u2 * 1.0,
          })
        }
        // Subtle jade water sheen disc fading at center
        if (u < 0.55) {
          const aDisc = (1 - u / 0.55) * 0.45
          p.circle(0, 0, Math.max(4, rOuter * 0.48), C[3], aDisc)
        }
        // Crisp center drop glints on F0..F1
        if (u < 0.22) {
          p.circle(0, 0, 3.2 * (1 - u / 0.22), C[7])
          p.px(-2, 0, C[6])
          p.px(2, 0, C[6])
          p.px(0, -2, C[6])
          p.px(0, 2, C[6])
        }
      },
    }
  },
}

// =========================================================================
// 5) combat/tp-nhat-vi-water-splash: Faithful pixelfx water/splash crown,
//    translucent near-wall with vertical streaks, lane breakup, rolled white
//    foam lip, arcing fingers/beads, and low water mist.
// =========================================================================
const nhatViWaterSplashMod = {
  meta: {
    name: 'Nhat Vi Water-Step Splash',
    desc: 'Faithful pixelfx water/splash: translucent jade-aqua crown with bright vertical streaks, rolled white foam lip, tearing fingers, arcing droplets, and drifting mist.',
    tags: ['water', 'splash', 'than-phap', 'one-shot'],
    size: [112, 88],
    origin: [56, 68],
    duration: 0.5,
    loop: false,
    fps: 16,
    bg: 'ground',
    options: { palette: JADE_WATER, seed: 53 },
  },
  create(o) {
    const C = core.fit(o.palette, 8)
    const R = new core.Rng(o.seed)
    const SY = 0.24
    const FINGERS = 11
    const TEAR = 0.11
    const phi = R.range(0, core.TAU)
    const mist = new waterLib.Mist()
    const spikes = Array.from({ length: FINGERS }, (_, k) => ({
      a: ((k * core.TAU) / FINGERS + phi) % core.TAU,
      L: R.range(0.32, 0.54),
    }))
    const drops = new waterLib.Drops({ sy: SY, g: 680, drag: 0.28 })
    // First spray of fine arcing droplets thrown outward from the footstep
    for (let i = 0; i < 24; i += 1) {
      const a = (i / 24) * core.TAU + R.range(-0.18, 0.18)
      const spd = R.range(52, 138)
      drops.add({
        x: Math.cos(a) * R.range(3, 8),
        z: Math.sin(a) * R.range(3, 8),
        h: R.range(2, 11),
        vx: Math.cos(a) * spd,
        vz: Math.sin(a) * spd,
        vh: R.range(115, 225),
        s: i < 7 ? 3 : i < 15 ? 2 : 1,
        life: R.range(0.32, 0.48),
        delay: R.range(0, 0.03),
      })
    }
    // Low mist rolling out along the water surface
    for (let i = 0; i < 6; i += 1) {
      const s = i % 2 ? 1 : -1
      mist.add(
        s * R.range(4, 12),
        -R.range(1, 5),
        s * R.range(22, 58),
        -R.range(4, 14),
        R.range(2.2, 3.6),
        R.range(6, 10),
        R.range(0.32, 0.46),
        R.chance(0.5) ? C[6] : C[5],
        R.range(0.24, 0.36),
        R.range(0, 0.04),
      )
    }
    let t = 0
    let tore = false
    const crownH = (u) => 18.5 * core.ease.outCubic(core.clamp(u / 0.09)) * (1 - core.ease.inQuad(core.clamp((u - 0.11) / 0.25)))
    const crownFoot = (u) => 4 + 9.5 * core.ease.outCubic(core.clamp(u / 0.38))
    const crownLip = (u) => crownFoot(u) + crownH(u) * 0.44 + 3.2 * core.ease.outCubic(core.clamp(u / 0.24))
    const scallop = (a, h) => h * (0.82 + 0.18 * core.noise(Math.cos(a) * 2.3 + Math.sin(a) * 1.4 + phi * 2.7, o.seed))

    function drawCrown(p, back) {
      const h = crownH(t)
      if (h < 0.8) return
      const r0 = crownFoot(t)
      const rt = crownLip(t)
      const hot = t < 0.045
      const cells = new Map()
      const put = (x, y, c, a, rank) => {
        const X = Math.floor(x)
        const Y = Math.floor(y)
        const key = (Y + 4096) * 8192 + X + 4096
        const cur = cells.get(key)
        if (!cur || rank > cur.r) cells.set(key, { x: X, y: Y, c, a, r: rank })
      }
      const n = Math.ceil(rt * core.TAU * 1.55)
      for (let i = 0; i < n; i += 1) {
        const a = (i / n) * core.TAU
        const s = Math.sin(a)
        const c = Math.cos(a)
        if (s < 0 !== back) continue
        const lane = Math.floor(((a + phi) * rt) / 2.2)
        const streak = core.rand(lane, 31) < 0.34
        const H = scallop(a, h)
        const keep = 1 - core.clamp((t - 0.12 - 0.14 * core.rand(lane, 7)) / 0.1)
        const steps = Math.ceil(H * 1.35) + 2
        for (let k = 0; k <= steps * keep; k += 1) {
          const v = k / steps
          const r = r0 + (rt - r0) * Math.pow(v, 2.15)
          const x = c * r
          const y = s * r * SY - H * v
          if (hot) put(x, y, C[7], 1, 3)
          else if (back) put(x, y, v > 0.7 ? (streak ? C[5] : C[4]) : streak ? C[3] : C[2], streak || v > 0.72 ? 0.82 : 0.38, streak ? 1 : 0)
          else if (Math.abs(c) > 0.88) put(x, y, c < 0 ? (Math.abs(c) > 0.96 ? C[7] : C[6]) : C[5], 1, 2)
          else if (v < 0.12) put(x, y, v < 0.06 ? C[7] : C[6], 1, 2)
          else if (streak) put(x, y, c < -0.15 ? C[6] : C[5], 0.95, 1)
          else put(x, y, c < 0 ? C[5] : C[4], 0.22, 0)
        }
        if (!hot && keep >= 1) {
          const x = c * rt
          const y = s * rt * SY - H
          put(x, y, back ? C[5] : c < 0.45 ? C[7] : C[6], 1, 3)
          if (!back && c < 0.22) put(x, y + 1, C[6], 1, 2)
        }
      }
      for (const q of cells.values()) {
        if (q.a < 0.99) p.blend(q.x, q.y, q.c, q.a)
        else p.px(q.x, q.y, q.c)
      }
      // Fingers rising sharply off the rolled lip, tipping into water beads
      const reach = 1 - core.smooth(TEAR, TEAR + 0.12, t)
      for (const f of spikes) {
        if (Math.sin(f.a) < 0 !== back || reach <= 0) continue
        const H = scallop(f.a, h)
        const L = h * f.L * reach
        const x0 = Math.cos(f.a) * rt
        const y0 = Math.sin(f.a) * rt * SY - H
        const x1 = x0 + Math.cos(f.a) * L * 0.58
        const y1 = y0 - L
        if (L >= 1.2) p.line(x0, y0, x1, y1, hot ? C[7] : back ? C[5] : C[7])
        if (t > 0.02 && t < TEAR + 0.05) waterLib.bead(p, x1 - (back ? 0 : 0.5), y1 - 1, Math.cos(f.a) * 1.4, -2, back ? 1 : 2, C)
      }
    }

    return {
      update(dt) {
        t += dt
        if (!tore && t >= TEAR) {
          tore = true
          const h = crownH(TEAR)
          const rt = crownLip(TEAR)
          for (const f of spikes) {
            const a = f.a + R.range(-0.1, 0.1)
            const spd = R.range(36, 94)
            const L = h * f.L
            drops.add({
              x: Math.cos(f.a) * (rt + L * 0.5),
              z: Math.sin(f.a) * rt,
              h: h + L + 1,
              vx: Math.cos(a) * spd,
              vz: Math.sin(a) * spd,
              vh: R.range(85, 175),
              s: R.chance(0.35) ? 3 : 2,
              life: R.range(0.28, 0.42),
            })
          }
        }
        drops.update(dt)
        mist.update(dt)
      },
      drawBack(p) {
        waterLib.ring(p, 0, 0, 8 + 28 * core.ease.outCubic(core.clamp(t / 0.44)), SY, Math.max(0, 1 - t / 0.46), C, { n: 2, gap: 3.2, half: -1, hot: t < 0.06, seed: 3 })
        drops.draw(p, C, 'back')
        drawCrown(p, true)
      },
      draw(p) {
        drawCrown(p, false)
        mist.draw(p)
        drops.draw(p, C, 'front')
        waterLib.ring(p, 0, 0, 8 + 28 * core.ease.outCubic(core.clamp(t / 0.44)), SY, Math.max(0, 1 - t / 0.46), C, { n: 2, gap: 3.2, half: 1, hot: t < 0.06, glint: 0.78, seed: 3 })
      },
    }
  },
}

// =========================================================================
// 6) combat/tp-the-van-cloud-pad: Hovering sumi-e midair cloud-step pad
// =========================================================================
const theVanCloudPadMod = {
  meta: {
    name: 'The Van Tung Aerial Cloud-Step Pad',
    desc: 'Hovering sumi-e ink-azure Taoist cloud-step pad bursting underfoot during 2-stage Dap Khong.',
    tags: ['cloud', 'aerial', 'taoist', 'than-phap', 'one-shot'],
    size: [120, 120],
    origin: [60, 60],
    duration: 0.5,
    loop: false,
    fps: 16,
    bg: 'ground',
    options: {
      palette: ['#141c28', '#263c54', '#467096', '#7cb2d2', '#b9dced', '#e3f2f8', '#f2f7f8'],
      seed: 71,
    },
  },
  create(o) {
    const C = core.fit(o.palette, 7)
    const R = new core.Rng(o.seed)
    const lobes = [
      { a: 0.1, dist: 16, r: 12.5, spin: 0.65 },
      { a: 1.05, dist: 23, r: 9.8, spin: 0.85 },
      { a: 1.85, dist: 14, r: 13.5, spin: 0.55 },
      { a: 2.75, dist: 26, r: 8.6, spin: 1.05 },
      { a: 3.45, dist: 17, r: 12.0, spin: 0.7 },
      { a: 4.35, dist: 24, r: 10.2, spin: 0.9 },
      { a: 5.2, dist: 15, r: 13.0, spin: 0.6 },
      { a: 5.95, dist: 27, r: 8.0, spin: 1.1 },
    ]
    const wisps = Array.from({ length: 12 }, (_, i) => ({
      a: (i / 12) * core.TAU + R.range(-0.2, 0.2),
      r0: R.range(16, 26),
      spd: R.range(26, 48),
      len: R.range(6, 11),
    }))
    let t = 0
    return {
      update(dt) {
        t += dt
      },
      draw(p) {
        const u = core.clamp(t / 0.48)
        if (u >= 0.99) return
        const pop = core.ease.outCubic(core.clamp(u / 0.22))
        const fade = u < 0.52 ? 1 : 1 - core.ease.inQuad((u - 0.52) / 0.48)
        const rot = u * 0.72

        // Outer qi pressure ring at foot kickoff (F0..F3)
        if (u < 0.65) {
          const ru = u / 0.65
          p.ring(0, 0, 14 + 34 * core.ease.outCubic(ru), Math.max(1.1, 3.2 * (1 - ru)), C[5], 1 - ru)
        }

        // Central Taiji-inspired cloud core
        const coreR = 13 * (0.6 + 0.55 * pop) * Math.max(0.2, fade)
        p.circle(0, 0, coreR + 1.5, C[2], fade * 0.9)
        p.circle(0, 0, coreR, (d, a) => (d < 0.42 ? C[6] : Math.sin(a * 2 + rot * 2) > 0 ? C[5] : C[4]), fade)

        // Coiled outer cloud-pad lobes rotating softly in midair
        for (const l of lobes) {
          const ang = l.a + rot * l.spin
          const d = l.dist * (0.45 + 0.78 * pop) + u * 6
          const rad = l.r * (0.55 + 0.55 * pop) * (0.35 + 0.65 * fade)
          if (rad < 1.2) continue
          const cx = Math.cos(ang) * d
          const cy = Math.sin(ang) * d
          p.circle(cx, cy, rad + 1.2, C[1], fade * 0.95)
          p.circle(cx, cy, rad, (rr, aa) => {
            if (rr < 0.45) return C[6]
            if (Math.cos(aa - ang) > 0.15) return C[5]
            return rr > 0.78 ? C[2] : C[4]
          }, fade)
        }

        // Spiraling sumi-e ink-wind wisps spinning off outer edge
        for (const w of wisps) {
          const a = w.a + rot * 1.4
          const r = w.r0 * pop + w.spd * t * 0.45
          const x0 = Math.cos(a) * r
          const y0 = Math.sin(a) * r
          const ta = a + 0.95
          const x1 = x0 + Math.cos(ta) * w.len * fade
          const y1 = y0 + Math.sin(ta) * w.len * fade
          if (fade > 0.15) p.line(x0, y0, x1, y1, fade > 0.55 ? C[5] : C[3], fade)
        }
      },
    }
  },
}

// =========================================================================
// 7) combat/tp-lang-ba-cuu-cung: Persistent looping Nine Palaces (Cuu Cung Do)
//    3x3 Luo Shu palace grid + 8 outer Bagua trigrams + cool jade-ink ring.
// =========================================================================
const langBaCuuCungMod = {
  meta: {
    name: 'Lang Ba Vi Bo Cuu Cung Do Formation',
    desc: 'Looping ground_flat cool jade-ink Nine Palaces grid with outer Bagua trigrams and flowing water-ink arcs.',
    tags: ['stance', 'formation', 'bagua', 'than-phap', 'loop'],
    size: [160, 160],
    origin: [80, 80],
    duration: 0.5,
    loop: true,
    fps: 16,
    bg: 'ground',
    options: {
      palette: ['#0a1a22', '#133844', '#1d6270', '#3196a2', '#5ec6cc', '#9ce0e2', '#d2f0ee'],
      seed: 88,
    },
  },
  create(o) {
    const C = core.fit(o.palette, 7)
    // 8 canonical Bagua trigrams (3 lines each: 1=yang solid, 0=yin broken)
    const TRIGRAMS = [
      [1, 1, 1], // Qian
      [0, 1, 1], // Dui
      [1, 0, 1], // Li
      [0, 0, 1], // Zhen
      [1, 1, 0], // Xun
      [0, 1, 0], // Kan
      [1, 0, 0], // Gen
      [0, 0, 0], // Kun
    ]
    let t = 0
    return {
      update(dt) {
        t += dt
      },
      draw(p) {
        const phase = ((t / 0.5) % 1) * core.TAU
        // Outer double containment circle (r = 71px and r = 56px)
        p.ring(0, 0, 71, 2.0, C[3], 0.95)
        p.ring(0, 0, 69.2, 1.0, C[5], 0.85)
        p.ring(0, 0, 54, 1.6, C[2], 0.92)
        p.ring(0, 0, 52.8, 0.9, C[4], 0.78)

        // Subtle flowing water-ink pulse orbiting between outer & inner circles (seamless loop)
        for (let k = 0; k < 4; k += 1) {
          const baseA = phase + (k * core.TAU) / 4
          for (let s = 0; s < 14; s += 1) {
            const a = baseA - s * 0.055
            const rr = 62.5 + Math.sin(a * 4 - phase) * 1.4
            const x = Math.cos(a) * rr
            const y = Math.sin(a) * rr
            p.dot(x, y, s < 4 ? C[6] : s < 9 ? C[5] : C[3], 1 - s / 15)
          }
        }

        // Helper to draw crisp 2px thick line so Cuu Cung grid & trigrams read cleanly at telephoto angle
        const boldLine = (x0, y0, x1, y1, col, alpha = 0.96) => {
          p.line(x0, y0, x1, y1, col, alpha)
          const dx = x1 - x0
          const dy = y1 - y0
          if (Math.abs(dx) >= Math.abs(dy)) p.line(x0, y0 + 1, x1, y1 + 1, col, alpha)
          else p.line(x0 + 1, y0, x1 + 1, y1, col, alpha)
        }

        // 8 Bagua trigrams placed crisply at the 8 compass bearings between r=57..67
        for (let ti = 0; ti < 8; ti += 1) {
          const ang = (ti * core.TAU) / 8
          const ca = Math.cos(ang)
          const sa = Math.sin(ang)
          const tx = -sa
          const ty = ca
          const bars = TRIGRAMS[ti]
          for (let bi = 0; bi < 3; bi += 1) {
            const rBar = 57.5 + bi * 3.8
            const cx = ca * rBar
            const cy = sa * rBar
            const halfLen = 7.8
            if (bars[bi] === 1) {
              boldLine(cx - tx * halfLen, cy - ty * halfLen, cx + tx * halfLen, cy + ty * halfLen, C[5], 0.98)
            } else {
              boldLine(cx - tx * halfLen, cy - ty * halfLen, cx - tx * 2.2, cy - ty * 2.2, C[5], 0.98)
              boldLine(cx + tx * 2.2, cy + ty * 2.2, cx + tx * halfLen, cy + ty * halfLen, C[5], 0.98)
            }
          }
        }

        // 3x3 Nine Palaces (Cuu Cung) square grid inside r=46 (halfSize = 36px, cell = 24px)
        const H = 36
        const STEP = 12
        const coords = [-H, -STEP, STEP, H]
        for (const c of coords) {
          boldLine(-H, c, H, c, Math.abs(c) === H ? C[5] : C[4], 0.94)
          boldLine(c, -H, c, H, Math.abs(c) === H ? C[5] : C[4], 0.94)
        }

        // 9 Luo Shu Palace glowing jade nodes at centers of each 3x3 cell
        const centers = [-24, 0, 24]
        let idx = 0
        for (const gy of centers) {
          for (const gx of centers) {
            const pulse = 0.55 + 0.45 * Math.sin(phase + idx * 0.78)
            const isCenter = gx === 0 && gy === 0
            p.circle(gx, gy, isCenter ? 4.4 : 2.8, C[2], 0.92)
            p.circle(gx, gy, isCenter ? 2.6 : 1.7, pulse > 0.72 ? C[6] : C[5], 0.96)
            idx += 1
          }
        }

        // Center delicate Taiji-water ring around Palace 5
        p.ring(0, 0, 9.5, 1.1, C[4], 0.85)
      },
    }
  },
}

const PIXELFX_SPECS = [
  {
    id: 'combat/basic-con-shockring',
    name: 'Basic Con Ground Shockwave Air-Ring',
    category: 'combat',
    sheet: 'basic_con_shockring.webp',
    mod: basicConShockringMod,
    frameCount: 8,
    cols: 4,
    fps: 16,
    loop: false,
    binaryBayer: true,
    selOutInk: [24, 18, 14],
    selOutMinNeighbors: 1,
    maxLuma: 242,
    opts: { actor: false, light: 0, seed: 131 },
  },
  {
    id: 'combat/tp-kim-nhan-feather-burst',
    name: 'Kim Nhan Cong Feather Burst',
    category: 'combat',
    sheet: 'tp_kim_nhan_feather_burst.webp',
    mod: kimNhanFeatherBurstMod,
    frameCount: 12,
    cols: 4,
    fps: 16,
    loop: false,
    binaryBayer: false,
    selOutInk: [26, 27, 36],
    selOutMinNeighbors: 1,
    maxLuma: 242,
    opts: { actor: false, light: 0.08, seed: 19 },
  },
  {
    id: 'combat/tp-nhat-vi-water-ripple',
    name: 'Nhat Vi Water-Step Ripple',
    category: 'combat',
    sheet: 'tp_nhat_vi_water_ripple.webp',
    mod: nhatViWaterRippleMod,
    frameCount: 8,
    cols: 4,
    fps: 16,
    loop: false,
    binaryBayer: false,
    selOutInk: [12, 34, 44],
    selOutMinNeighbors: 2,
    maxLuma: 240,
    opts: { actor: false, light: 0.08, seed: 47 },
  },
  {
    id: 'combat/tp-nhat-vi-water-splash',
    name: 'Nhat Vi Water-Step Splash',
    category: 'combat',
    sheet: 'tp_nhat_vi_water_splash.webp',
    mod: nhatViWaterSplashMod,
    frameCount: 8,
    cols: 4,
    fps: 16,
    loop: false,
    startOffsetSec: 0.03,
    binaryBayer: false,
    selOutInk: [12, 36, 48],
    selOutMinNeighbors: 2,
    maxLuma: 240,
    opts: { actor: false, light: 0.08, seed: 53 },
  },
  {
    id: 'combat/tp-the-van-cloud-pad',
    name: 'The Van Tung Aerial Cloud-Step Pad',
    category: 'combat',
    sheet: 'tp_the_van_cloud_pad.webp',
    mod: theVanCloudPadMod,
    frameCount: 8,
    cols: 4,
    fps: 16,
    loop: false,
    binaryBayer: true,
    selOutInk: [20, 28, 40],
    selOutMinNeighbors: 1,
    maxLuma: 240,
    opts: { actor: false, light: 0, seed: 71 },
  },
  {
    id: 'combat/tp-lang-ba-cuu-cung',
    name: 'Lang Ba Vi Bo Cuu Cung Do Formation',
    category: 'combat',
    sheet: 'tp_lang_ba_cuu_cung.webp',
    mod: langBaCuuCungMod,
    frameCount: 8,
    cols: 4,
    fps: 16,
    loop: true,
    binaryBayer: false,
    selOutInk: [10, 26, 34],
    selOutMinNeighbors: 2,
    maxLuma: 230,
    opts: { actor: false, light: 0.04, seed: 88 },
  },
]

function buildContactSheet(renderedList) {
  const py = `
import json, os, sys
from PIL import Image, ImageDraw
data = json.load(open(sys.argv[1], 'r', encoding='utf-8'))
out_path = sys.argv[2]
PAD, GAP, ROW_HDR = 12, 5, 22
max_cols = max(item['n'] for item in data)
cell_s = 104
w = PAD * 2 + max_cols * cell_s + (max_cols - 1) * GAP
h = PAD * 2 + 28 + sum(ROW_HDR + cell_s * 2 + GAP for _ in data)
cs = Image.new("RGBA", (w, h), (18, 20, 26, 255))
draw = ImageDraw.Draw(cs)
draw.text((PAD, 8), "WAVE 2A HD-2D FX CONTACT SHEET (TOP: SUNLIT COURTYARD / BOT: NIGHT INK)", fill=(242, 224, 178, 255))
cy = PAD + 26
for item in data:
  draw.text((PAD, cy), f"{item['id']} ({item['w']}x{item['h']}, {item['n']}F @16FPS, {item['bytes']} B)", fill=(145, 228, 250, 255))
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-w2a-cs-'))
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
  const onlyConSweep = process.argv.includes('--only-con-sweep')
  const newManifestEntries = []
  const renderedList = []

  // 1) 3D Co Long staff ortho pixelized smash
  const conSweep = await bakeBasicConSweepFromGlb()
  newManifestEntries.push(conSweep.entry)
  renderedList.push({ id: conSweep.entry.id, w: conSweep.w, h: conSweep.h, frames: conSweep.frames, bytes: conSweep.bytes })
  console.log(`[BAKED] ${conSweep.entry.id} -> ${conSweep.entry.sheet} (${conSweep.w}x${conSweep.h}, 8F, ${conSweep.bytes} B)`)

  // 2..7) pixelfx HD-2D sheets (skipped when --only-con-sweep is passed)
  for (const spec of onlyConSweep ? [] : PIXELFX_SPECS) {
    const r = renderPixelfxModule(spec)
    const outWebp = path.join(FX_DIR, spec.sheet)
    const bytes = writeLosslessWebp(r.sheetRgba, r.sheetW, r.sheetH, outWebp)
    newManifestEntries.push({
      id: spec.id,
      name: spec.name,
      category: spec.category,
      sheet: spec.sheet,
      frameWidth: r.w,
      frameHeight: r.h,
      frameCount: spec.frameCount,
      cols: r.cols,
      rows: r.rows,
      imageWidth: r.sheetW,
      imageHeight: r.sheetH,
      fps: spec.fps,
      loop: Boolean(spec.loop),
      pivot: r.pivot,
      bytes,
      mitAttribution: 'patch-gg/pixelfx (MIT)',
    })
    renderedList.push({ id: spec.id, w: r.w, h: r.h, frames: r.frames, bytes })
    console.log(`[BAKED] ${spec.id} -> ${spec.sheet} (${r.w}x${r.h}, ${spec.frameCount}F, ${bytes} B)`)
  }

  const rawManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  const newIds = new Set(newManifestEntries.map((e) => e.id))
  const preserved = rawManifest.effects.filter((e) => !newIds.has(e.id))
  const nextEffects = [...preserved, ...newManifestEntries]
  const nextManifest = {
    schemaVersion: '1.0.0-hd2d-fx',
    mitAttribution: rawManifest.mitAttribution ?? 'patch-gg/pixelfx (MIT)',
    count: nextEffects.length,
    effects: nextEffects,
  }
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(nextManifest, null, 2) + '\n', 'utf8')
  if (!onlyConSweep) {
    buildContactSheet(renderedList)
  } else {
    const tmpOut = path.join(REPO_ROOT, 'test-results', 'wave5a-thieu-lam-polish', 'contact_basic_con_sweep.png')
    fs.mkdirSync(path.dirname(tmpOut), { recursive: true })
    const py = `import sys\nfrom PIL import Image, ImageDraw\nsheet = Image.open(sys.argv[1]).convert("RGBA")\nW, H = 128, 112\nout = Image.new("RGBA", (8*W, H*2), (20,22,28,255))\nfor fi in range(8):\n  c, r = fi % 4, fi // 4\n  fr = sheet.crop((c*W, r*H, (c+1)*W, (r+1)*H))\n  top = Image.new("RGBA", (W, H), (206,198,180,255)); top.alpha_composite(fr)\n  bot = Image.new("RGBA", (W, H), (22,26,36,255)); bot.alpha_composite(fr)\n  out.paste(top, (fi*W, 0)); out.paste(bot, (fi*W, H))\n  d = ImageDraw.Draw(out); d.line([(fi*W, 90), ((fi+1)*W-1, 90)], fill=(220,60,60,140)); d.text((fi*W+3, 2), f"F{fi}", fill=(20,20,20,255))\nout.save(sys.argv[2])\n`
    spawnSync('python', ['-c', py, path.join(FX_DIR, 'basic_con_sweep.webp'), tmpOut], { encoding: 'utf8' })
  }
  console.log(`[OK] Updated fx-manifest.json (count=${nextEffects.length})`)
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[BAKE FAILED]', err)
    process.exit(1)
  })
