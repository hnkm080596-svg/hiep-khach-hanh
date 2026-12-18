#!/usr/bin/env node
// Bake crisp 16 FPS pixel-art Overhead Vo Y sword flipbook (voy_sword_cleave.webp) from real 3D weapon GLB,
// projecting exact world-to-pixel hilt/tip coordinates into Python for true arc smear alignment, 1px sumi-ink
// sel-out outline, crisp celadon-jade blade highlights, tip cross-glint, and ordered ink-ember dissipation.

import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const FX_DIR = path.join(REPO_ROOT, 'public', 'assets', 'hd2d', 'fx')
const SCRATCH_DIR =
  'C:\\Users\\hnkm0\\.gemini\\antigravity\\brain\\1f8d1254-7ab6-4fae-9122-49e60cef4872\\scratch\\pilot_vfx'
const DEFAULT_SHEET_OUT = path.join(FX_DIR, 'voy_sword_cleave.webp')
const DEFAULT_CONTACT_OUT = path.join(SCRATCH_DIR, 'voy_sword_contact_sheet.png')

const FRAME_W = 88
const FRAME_H = 88
const COLS = 4
const ROWS = 3
const FPS = 16
const SWORD_GLB_REL = 'public/assets/ws3d/weapons/wp2005a_sword.glb'

function getMimeType(filePath) {
  if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) return 'application/javascript; charset=utf-8'
  if (filePath.endsWith('.glb')) return 'model/gltf-binary'
  if (filePath.endsWith('.html')) return 'text/html; charset=utf-8'
  return 'application/octet-stream'
}

const BAKERY_HTML = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>html,body{margin:0;background:transparent;overflow:hidden}</style></head>
<body>
<canvas id="c" width="${FRAME_W}" height="${FRAME_H}"></canvas>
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

const FRAME_W = ${FRAME_W}
const FRAME_H = ${FRAME_H}
const canvas = document.getElementById('c')
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, preserveDrawingBuffer: true })
renderer.setSize(FRAME_W, FRAME_H, false)
renderer.setPixelRatio(1)
renderer.setClearColor(0x000000, 0)
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.NoToneMapping

const scene = new THREE.Scene()
// Orthographic frustum matched to crisp pixel reading (2.78m span across 88px -> 31.65 px/m ~ exact hero texel density)
const halfSpan = 1.46
const cam = new THREE.OrthographicCamera(-halfSpan, halfSpan, halfSpan, -halfSpan, 0.1, 30)
cam.position.set(0, 0.55, 5.4)
cam.lookAt(0, 0, 0)

const keyLight = new THREE.DirectionalLight(0xffffff, 2.8)
keyLight.position.set(-2.4, 3.8, 3.6)
const rimLight = new THREE.DirectionalLight(0x8af4ff, 1.9)
rimLight.position.set(2.8, -0.5, 2.4)
const hemi = new THREE.HemisphereLight(0xd6f6ff, 0x35506d, 1.35)
scene.add(keyLight, rimLight, hemi)

const pivot = new THREE.Group()
scene.add(pivot)
const hiltMarker = new THREE.Object3D()
const guardMarker = new THREE.Object3D()
const tipMarker = new THREE.Object3D()
pivot.add(hiltMarker, guardMarker, tipMarker)

const loader = new GLTFLoader()
let weaponContainer = null

function measureUpperVsLowerWidth(obj) {
  obj.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(obj)
  const midY = (box.min.y + box.max.y) * 0.5
  let topSpan = 0
  let botSpan = 0
  obj.traverse((n) => {
    if (!n.isMesh || !n.geometry) return
    const pos = n.geometry.getAttribute('position')
    if (!pos) return
    const v = new THREE.Vector3()
    let tMinX = Infinity, tMaxX = -Infinity, bMinX = Infinity, bMaxX = -Infinity
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i).applyMatrix4(n.matrixWorld)
      if (v.y >= midY) { tMinX = Math.min(tMinX, v.x); tMaxX = Math.max(tMaxX, v.x) }
      else { bMinX = Math.min(bMinX, v.x); bMaxX = Math.max(bMaxX, v.x) }
    }
    if (tMaxX > tMinX) topSpan = Math.max(topSpan, tMaxX - tMinX)
    if (bMaxX > bMinX) botSpan = Math.max(botSpan, bMaxX - bMinX)
  })
  return { topSpan, botSpan }
}

window.__LOAD_SWORD__ = async (url) => {
  const gltf = await loader.loadAsync(url)
  const obj = gltf.scene
  const box = new THREE.Box3().setFromObject(obj)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const alignGroup = new THREE.Group()
  obj.position.sub(center)
  if (size.z >= size.x && size.z >= size.y) obj.rotation.x = -Math.PI * 0.5
  else if (size.x >= size.y && size.x >= size.z) obj.rotation.z = Math.PI * 0.5
  alignGroup.add(obj)

  // Check where crossguard sits (wider half = hilt); flip 180 deg if hilt was on +Y so hilt ALWAYS sits at local Y=0, tip at +Y!
  const { topSpan, botSpan } = measureUpperVsLowerWidth(alignGroup)
  if (topSpan > botSpan * 1.15) {
    alignGroup.rotation.z += Math.PI
  }
  alignGroup.updateMatrixWorld(true)
  const box2 = new THREE.Box3().setFromObject(alignGroup)
  const size2 = box2.getSize(new THREE.Vector3())
  const scale = 1.44 / Math.max(size2.x, size2.y, size2.z, 0.001)

  const norm = new THREE.Group()
  alignGroup.scale.set(scale * 1.24, scale, scale * 1.20)
  // Seat grip near pivot (local y = +0.06..+1.50) so full bold Jian silhouette fills frame cleanly without hitting 2px border
  alignGroup.position.set(0, -box2.min.y * scale - 0.18, 0)
  norm.add(alignGroup)

  norm.traverse((n) => {
    if (!n.isMesh) return
    const mats = Array.isArray(n.material) ? n.material : [n.material]
    for (const m of mats) {
      if (m && m.isMeshStandardMaterial) {
        m.roughness = 0.28
        m.metalness = 0.25
        m.emissive = new THREE.Color(0x3a88a8)
        m.emissiveIntensity = 0.42
      }
    }
  })

  norm.updateMatrixWorld(true)
  const box3 = new THREE.Box3().setFromObject(norm)
  hiltMarker.position.set(0, box3.min.y + 0.08, 0)
  guardMarker.position.set(0, box3.min.y + 0.22, 0)
  tipMarker.position.set(0, box3.max.y - 0.03, 0)

  weaponContainer = norm
  pivot.add(norm)
  return { topSpan, botSpan, flipped: topSpan > botSpan * 1.15, minY: box3.min.y, maxY: box3.max.y }
}

function projectPx(obj3d) {
  const v = new THREE.Vector3()
  obj3d.getWorldPosition(v)
  v.project(cam)
  return [(v.x * 0.5 + 0.5) * FRAME_W, (-v.y * 0.5 + 0.5) * FRAME_H]
}

window.__RENDER_SWORD_POSE__ = (bladeAngleDegFromEast, faceYDeg, rollDeg, pivotX = 0, pivotY = 0, scaleMul = 1.0) => {
  if (!weaponContainer) throw new Error('Sword not loaded')
  // Local +Y points straight UP (90 deg in screen polar coords); convert standard right-handed blade angle (+0 = East/+X, -135 = Up-Left, +20 = Down-Right)
  // Screen +Y is down, so standard canvas polar angle theta means worldDir = (cos(theta), -sin(theta)).
  // Local +Y rotated by rotZ gives (-sin(rotZ), cos(rotZ)). Setting rotZ = -(theta + 90deg):
  // -sin(-theta - 90) = cos(theta), cos(-theta - 90) = -sin(theta) -> EXACT match to canvas atan2(dy, dx)!
  const rotZDeg = -(bladeAngleDegFromEast + 90)
  pivot.position.set(pivotX, pivotY, 0)
  pivot.rotation.set(0, 0, THREE.MathUtils.degToRad(rotZDeg))
  pivot.scale.setScalar(scaleMul)
  weaponContainer.rotation.set(THREE.MathUtils.degToRad(rollDeg), THREE.MathUtils.degToRad(faceYDeg), 0)
  pivot.updateMatrixWorld(true)
  renderer.clear()
  renderer.render(scene, cam)
  const hiltPx = projectPx(hiltMarker)
  const guardPx = projectPx(guardMarker)
  const tipPx = projectPx(tipMarker)
  return {
    dataUrl: canvas.toDataURL('image/png'),
    hiltPx,
    guardPx,
    tipPx,
    pivotPx: projectPx(pivot),
  }
}
</script>
</body>
</html>`

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0]
      if (urlPath === '/bakery.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(BAKERY_HTML)
        return
      }
      const cleanRel = urlPath.replace(/^\/+/, '')
      const abs = path.resolve(REPO_ROOT, cleanRel)
      if (!abs.startsWith(REPO_ROOT) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
        res.writeHead(404)
        res.end('Not found')
        return
      }
      res.writeHead(200, { 'Content-Type': getMimeType(abs) })
      fs.createReadStream(abs).pipe(res)
    })
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }))
  })
}

const PYTHON_POST_PROCESS = `
import json, math, os, sys
from PIL import Image, ImageDraw

frames_dir = sys.argv[1]
meta_path = sys.argv[2]
sheet_out = sys.argv[3]
contact_out = sys.argv[4]
W, H = int(sys.argv[5]), int(sys.argv[6])
COLS, ROWS = int(sys.argv[7]), int(sys.argv[8])
FPS = int(sys.argv[9])

with open(meta_path, 'r', encoding='utf-8') as f:
  poses = json.load(f)

BAYER = [
  [ 0/16,  8/16,  2/16, 10/16],
  [12/16,  4/16, 14/16,  6/16],
  [ 3/16, 11/16,  1/16,  9/16],
  [15/16,  7/16, 13/16,  5/16],
]

INK       = (18, 24, 34, 255)      # Deep sumi ink 1px outline
SHADOW    = (36, 62, 92, 255)      # Dark celadon-steel shadow
STEEL_DK  = (70, 128, 168, 255)    # Rich azure-steel blade
STEEL_MD  = (134, 206, 232, 255)   # Crisp light blade steel
QI_MID    = (92, 224, 244, 255)    # Jade-cyan spirit qi
QI_BRIGHT = (196, 250, 255, 255)   # Luminous qi band
CORE_WHT  = (255, 255, 255, 255)   # Razor highlight / cross-glint core
BRONZE_DK = (120, 82, 40, 255)     # Crossguard shadow
BRONZE_LT = (224, 174, 86, 255)    # Crossguard gold highlight

def quantize_blade_pixel(r, g, b, x, y, dist_along):
  lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
  warmth = (r - b) / 255.0
  if dist_along < 0.24 and warmth > -0.02:
    return BRONZE_LT if lum > 0.36 else BRONZE_DK
  # Boost tip brightness slightly so point reads razor sharp
  boost = 0.08 * dist_along
  v = lum + boost
  if v > 0.68:
    return CORE_WHT
  if v > 0.52:
    return QI_BRIGHT
  if v > 0.38:
    return STEEL_MD
  if v > 0.25:
    return STEEL_DK
  return SHADOW

def quantize_and_outline(im, meta):
  im = im.convert("RGBA")
  px = im.load()
  hx, hy = meta['hiltPx']
  tx, ty = meta['tipPx']
  vx, vy = tx - hx, ty - hy
  len_sq = max(1.0, vx * vx + vy * vy)
  solid = [[False]*W for _ in range(H)]
  out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
  opx = out.load()
  for y in range(H):
    for x in range(W):
      r, g, b, a = px[x, y]
      if a >= 90:
        solid[y][x] = True
        along = max(0.0, min(1.0, ((x - hx) * vx + (y - hy) * vy) / len_sq))
        opx[x, y] = quantize_blade_pixel(r, g, b, x, y, along)
  for y in range(H):
    for x in range(W):
      if solid[y][x]:
        continue
      nbr = False
      for dx, dy in ((1,0), (-1,0), (0,1), (0,-1)):
        nx, ny = x + dx, y + dy
        if 0 <= nx < W and 0 <= ny < H and solid[ny][nx]:
          nbr = True
          break
      if nbr:
        opx[x, y] = INK
  return out

def draw_sword_smear(cx, cy, tip_x, tip_y, start_deg, end_deg, width_px, trail_fade=False):
  """True clockwise smear arc in canvas pixel space anchored on actual sword pivot & exact blade tip radius."""
  im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
  opx = im.load()
  r_outer = math.hypot(tip_x - cx, tip_y - cy) + 1.5
  a0 = math.radians(start_deg)
  a1 = math.radians(end_deg)
  span = (a1 - a0) % (2.0 * math.pi)
  if span < 0.05:
    return im
  for y in range(2, H - 2):
    for x in range(2, W - 2):
      dx = x - cx
      dy = y - cy
      r = math.hypot(dx, dy)
      if r > r_outer + 1.5 or r < max(8.0, r_outer - width_px - 3.0):
        continue
      ang = math.atan2(dy, dx)
      u = (ang - a0) % (2.0 * math.pi)
      if u > span:
        continue
      v = u / span  # 0 at windup tail, 1 at leading blade edge!
      local_w = width_px * (0.28 + 0.72 * (v ** 0.75)) * (math.sin(math.pi * min(1.0, 0.15 + 0.85 * v)) ** 0.35)
      if trail_fade:
        local_w *= 0.65
      if local_w < 1.0:
        continue
      d_out = r_outer - r
      if d_out < -0.9 or d_out > local_w:
        continue
      if v < 0.30 and BAYER[y & 3][x & 3] > (v / 0.30):
        continue
      if trail_fade and BAYER[y & 3][x & 3] > (0.30 + 0.65 * v):
        continue
      if d_out < 0.15:
        opx[x, y] = INK
      elif d_out < 2.2 and v > 0.38:
        opx[x, y] = CORE_WHT if v > 0.68 else QI_BRIGHT
      elif d_out < local_w * 0.45:
        opx[x, y] = QI_BRIGHT if v > 0.50 else QI_MID
      elif d_out < local_w * 0.82:
        opx[x, y] = QI_MID if v > 0.42 else STEEL_MD
      else:
        opx[x, y] = STEEL_DK
  return im

def draw_cross_glint(cx, cy, arm_main, arm_cross, dir_rad=0.0):
  im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
  opx = im.load()
  def plot(px_x, px_y, col):
    ix, iy = int(round(px_x)), int(round(px_y))
    if 2 <= ix < W - 2 and 2 <= iy < H - 2:
      opx[ix, iy] = col
  # Asymmetric forward glint along blade direction + shorter perpendicular cross
  ca, sa = math.cos(dir_rad), math.sin(dir_rad)
  px_a, py_a = -sa, ca
  for step in range(-int(arm_main * 0.45), arm_main + 1):
    u = abs(step) / max(1.0, arm_main)
    col = CORE_WHT if u < 0.42 else (QI_BRIGHT if u < 0.78 else QI_MID)
    plot(cx + ca * step, cy + sa * step, col)
    if u < 0.35:
      plot(cx + ca * step + px_a, cy + sa * step + py_a, QI_BRIGHT)
      plot(cx + ca * step - px_a, cy + sa * step - py_a, QI_MID)
  for step in range(-arm_cross, arm_cross + 1):
    u = abs(step) / max(1.0, arm_cross)
    col = CORE_WHT if u < 0.42 else (QI_BRIGHT if u < 0.78 else QI_MID)
    plot(cx + px_a * step, cy + py_a * step, col)
  for dy in range(-2, 3):
    for dx in range(-2, 3):
      m = abs(dx) + abs(dy)
      if m <= 2:
        plot(cx + dx, cy + dy, CORE_WHT)
      elif m == 3 and opx[max(0, min(W-1, int(round(cx+dx)))), max(0, min(H-1, int(round(cy+dy))))][3] == 0:
        plot(cx + dx, cy + dy, INK)
  return im

def add_sparks(im, points):
  opx = im.load()
  for (sx, sy, col, size) in points:
    for dy in range(size):
      for dx in range(size):
        ix, iy = int(round(sx + dx)), int(round(sy + dy))
        if 2 <= ix < W - 2 and 2 <= iy < H - 2:
          opx[ix, iy] = col

def apply_bayer_dissolve(im, meta, erode_progress, lift_y=0):
  src = im.copy()
  spx = src.load()
  hx, hy = meta['hiltPx']
  tx, ty = meta['tipPx']
  vx, vy = tx - hx, ty - hy
  len_sq = max(1.0, vx * vx + vy * vy)
  out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
  opx = out.load()
  for y in range(2, H - 2):
    for x in range(2, W - 2):
      c = spx[x, y]
      if c[3] == 0:
        continue
      # Hilt erodes first (along=0), tip lingers longest (along=1)
      along = max(0.0, min(1.0, ((x - hx) * vx + (y - hy) * vy) / len_sq))
      keep_prob = 1.0 - max(0.0, min(1.35, erode_progress * (1.28 - 0.55 * along)))
      b = BAYER[y & 3][x & 3]
      if keep_prob > b:
        opx[x, y] = c
      elif keep_prob > b - 0.18 and lift_y > 0:
        ny = max(2, y - lift_y - ((x + y) % 3))
        if (x * 7 + y * 11) % 4 == 0 and opx[x, ny][3] == 0:
          opx[x, ny] = QI_BRIGHT if c[1] > 140 else INK
  return out

frames = []
for i in range(12):
  meta = poses[i]
  raw = Image.open(os.path.join(frames_dir, f"raw_{i:02d}.png"))
  sword = quantize_and_outline(raw, meta)
  hx, hy = meta['hiltPx']
  gx, gy = meta['guardPx']
  tx, ty = meta['tipPx']
  comp = Image.new("RGBA", (W, H), (0, 0, 0, 0))

  if i == 0:
    comp = apply_bayer_dissolve(sword, meta, 0.55, lift_y=0)
    add_sparks(comp, [(tx - 2, ty - 2, QI_BRIGHT, 2), (gx + 3, gy + 3, QI_MID, 1), (tx - 6, ty - 5, INK, 2)])
  elif i == 1:
    comp.alpha_composite(sword)
    comp.alpha_composite(draw_cross_glint(gx, gy, 5, 4, math.radians(-130)))
    add_sparks(comp, [(tx - 3, ty - 3, QI_BRIGHT, 1), (tx + 3, ty - 5, QI_MID, 1)])
  elif i == 2:
    comp.alpha_composite(sword)
    comp.alpha_composite(draw_cross_glint(tx, ty, 6, 4, math.radians(-142)))
    add_sparks(comp, [(tx - 4, ty - 2, CORE_WHT, 2), (gx - 3, gy + 4, QI_MID, 1)])
  elif i == 3:
    # Fast snap clockwise from f2's exact projected tip angle -> current exact projected tip angle!
    tip_f2 = poses[2]['tipPx']
    hilt_f2 = poses[2]['hiltPx']
    start_a = math.degrees(math.atan2(tip_f2[1] - hilt_f2[1], tip_f2[0] - hilt_f2[0]))
    end_a = math.degrees(math.atan2(ty - hy, tx - hx))
    smear = draw_sword_smear(hx, hy, tx, ty, start_deg=start_a, end_deg=end_a, width_px=15, trail_fade=False)
    comp.alpha_composite(smear)
    comp.alpha_composite(sword)
    add_sparks(comp, [(tx + 5, ty + 2, CORE_WHT, 2), (tx + 2, ty + 6, QI_BRIGHT, 2), (tx - 4, ty + 8, QI_MID, 1), (W * 0.52, 9, INK, 2)])
  elif i == 4:
    end_a = math.degrees(math.atan2(ty - hy, tx - hx))
    smear = draw_sword_smear(hx, hy, tx, ty, start_deg=end_a - 88, end_deg=end_a, width_px=10, trail_fade=True)
    comp.alpha_composite(smear)
    comp.alpha_composite(sword)
    add_sparks(comp, [(tx + 6, ty + 3, CORE_WHT, 2), (tx + 3, ty + 8, QI_BRIGHT, 1), (tx - 5, ty + 10, QI_MID, 1)])
  elif i == 5:
    comp.alpha_composite(sword)
    strike_dir = math.atan2(ty - hy, tx - hx)
    comp.alpha_composite(draw_cross_glint(tx, ty, 10, 6, strike_dir))
    add_sparks(comp, [(tx + 9, ty + 4, CORE_WHT, 1), (tx - 4, ty + 7, QI_BRIGHT, 1), (tx + 2, ty - 8, QI_MID, 1)])
  elif i == 6:
    comp.alpha_composite(sword)
    comp.alpha_composite(draw_cross_glint(tx, ty, 5, 3, math.radians(18)))
    add_sparks(comp, [(tx + 4, ty - 5, QI_BRIGHT, 1), (gx + 2, gy - 6, STEEL_MD, 1)])
  elif i == 7:
    comp.alpha_composite(sword)
    add_sparks(comp, [(tx + 2, ty - 4, QI_MID, 1)])
  elif i == 8:
    comp = apply_bayer_dissolve(sword, meta, 0.30, lift_y=2)
  elif i == 9:
    comp = apply_bayer_dissolve(sword, meta, 0.58, lift_y=3)
  elif i == 10:
    comp = apply_bayer_dissolve(sword, meta, 0.85, lift_y=4)
  else:
    comp = apply_bayer_dissolve(sword, meta, 1.12, lift_y=5)

  cpx = comp.load()
  for y in range(H):
    for x in range(W):
      if x < 2 or x >= W - 2 or y < 2 or y >= H - 2:
        cpx[x, y] = (0, 0, 0, 0)
  frames.append(comp)

sheet = Image.new("RGBA", (COLS * W, ROWS * H), (0, 0, 0, 0))
for idx, fr in enumerate(frames):
  sheet.paste(fr, ((idx % COLS) * W, (idx // COLS) * H))

os.makedirs(os.path.dirname(sheet_out), exist_ok=True)
sheet.save(sheet_out, format="WEBP", lossless=True, quality=100, method=6)
bytes_len = os.path.getsize(sheet_out)

Z = 3
CW, CH = W * Z, H * Z
PAD, GAP, HDR, LBL = 16, 10, 38, 18
BG_A, BG_B = (108, 104, 88, 255), (124, 118, 100, 255)
c_w = PAD * 2 + COLS * CW + (COLS - 1) * GAP
c_h = PAD * 2 + HDR + ROWS * (CH + LBL + GAP)
cs = Image.new("RGBA", (c_w, c_h), (24, 24, 30, 255))
draw = ImageDraw.Draw(cs)
draw.text((PAD, 10), f"VOY SWORD CLEAVE v2 ({W}x{H}, {len(frames)}F @ {FPS}FPS, {bytes_len} B) - HKH Stone Checker", fill=(240, 224, 180, 255))

NAMES = [
  "f0 Emerge", "f1 Anticipate", "f2 Coil Peak", "f3 Cleave+Smear",
  "f4 Follow+Sparks", "f5 Hitstop Glint", "f6 Rebound", "f7 Poise",
  "f8 Ink Erode", "f9 Erode Mid", "f10 Embers", "f11 Fade Clear"
]
for idx, fr in enumerate(frames):
  col, row = idx % COLS, idx // COLS
  x0 = PAD + col * (CW + GAP)
  y0 = PAD + HDR + row * (CH + LBL + GAP)
  draw.text((x0, y0), NAMES[idx], fill=(175, 225, 245, 255))
  fy = y0 + LBL
  tile = Image.new("RGBA", (CW, CH), BG_A)
  td = ImageDraw.Draw(tile)
  for ty in range(0, CH, 24):
    for tx in range(0, CW, 24):
      if ((tx // 24) + (ty // 24)) % 2 == 1:
        td.rectangle([tx, ty, tx + 23, ty + 23], fill=BG_B)
  up = fr.resize((CW, CH), Image.Resampling.NEAREST)
  tile.alpha_composite(up)
  cs.paste(tile, (x0, fy))
  draw.rectangle([x0 - 1, fy - 1, x0 + CW, fy + CH], outline=(90, 96, 112, 255))

os.makedirs(os.path.dirname(contact_out), exist_ok=True)
cs.save(contact_out)
print(json.dumps({"sheetOut": sheet_out, "contactOut": contact_out, "bytes": bytes_len, "imageSize": [COLS * W, ROWS * H]}))
`

async function main() {
  fs.mkdirSync(SCRATCH_DIR, { recursive: true })
  const rawFramesDir = path.join(SCRATCH_DIR, 'voy_sword_raw')
  fs.mkdirSync(rawFramesDir, { recursive: true })

  const { server, port } = await startStaticServer()
  let browser
  const poseTelemetry = []
  try {
    const channel = process.env.PLAYWRIGHT_CHANNEL?.trim() || (process.platform === 'win32' ? 'msedge' : undefined)
    browser = await chromium.launch({
      ...(channel ? { channel } : {}),
      headless: true,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    })
    const page = await browser.newPage({ viewport: { width: FRAME_W, height: FRAME_H }, deviceScaleFactor: 1 })
    await page.goto(`http://127.0.0.1:${port}/bakery.html`, { waitUntil: 'networkidle' })
    const info = await page.evaluate((rel) => window.__LOAD_SWORD__('/' + rel), SWORD_GLB_REL)
    console.log('[INFO] Loaded sword GLB:', JSON.stringify(info))

    // Angles in canvas screen-polar deg: 0 = East, -90 = Straight Up, -135 = Up-Left (windup), +18 = Down-Right (strike!)
    const poses = [
      { ang: -126, face: 14, roll: -8,  px: 0.04,  py: -0.04, sc: 0.96 }, // f0 emerge high-left
      { ang: -134, face: 10, roll: -6,  px: 0.06,  py: -0.04, sc: 1.00 }, // f1 anticipate
      { ang: -144, face: 8,  roll: -4,  px: 0.08,  py: -0.05, sc: 1.03 }, // f2 coil peak!
      { ang: 16,   face: 16, roll: 8,   px: -0.22, py: 0.06,  sc: 1.05 }, // f3 SNAP cleave down-right
      { ang: 27,   face: 20, roll: 10,  px: -0.20, py: 0.10,  sc: 1.02 }, // f4 follow-through
      { ang: 23,   face: 16, roll: 8,   px: -0.20, py: 0.08,  sc: 1.02 }, // f5 impact hitstop + cross-glint on tip!
      { ang: 18,   face: 14, roll: 6,   px: -0.18, py: 0.07,  sc: 1.00 }, // f6 rebound
      { ang: 16,   face: 12, roll: 4,   px: -0.17, py: 0.06,  sc: 1.00 }, // f7 poise
      { ang: 15,   face: 10, roll: 4,   px: -0.17, py: 0.07,  sc: 0.99 }, // f8 erode start
      { ang: 14,   face: 10, roll: 3,   px: -0.16, py: 0.09,  sc: 0.98 }, // f9 erode mid
      { ang: 12,   face: 8,  roll: 2,   px: -0.16, py: 0.11,  sc: 0.97 }, // f10 embers
      { ang: 11,   face: 6,  roll: 2,   px: -0.15, py: 0.13,  sc: 0.95 }, // f11 vanish
    ]

    for (let i = 0; i < poses.length; i += 1) {
      const p = poses[i]
      const res = await page.evaluate(
        (q) => window.__RENDER_SWORD_POSE__(q.ang, q.face, q.roll, q.px, q.py, q.sc),
        p,
      )
      const b64 = res.dataUrl.split(',')[1]
      fs.writeFileSync(path.join(rawFramesDir, `raw_${String(i).padStart(2, '0')}.png`), Buffer.from(b64, 'base64'))
      poseTelemetry.push({ hiltPx: res.hiltPx, guardPx: res.guardPx, tipPx: res.tipPx, pivotPx: res.pivotPx })
    }
  } finally {
    await browser?.close()
    server.close()
  }

  const metaPath = path.join(SCRATCH_DIR, 'voy_sword_meta.json')
  fs.writeFileSync(metaPath, JSON.stringify(poseTelemetry), 'utf8')
  const tmpPy = path.join(os.tmpdir(), 'hkh_voy_sword_post.py')
  fs.writeFileSync(tmpPy, PYTHON_POST_PROCESS, 'utf8')
  const pyRes = spawnSync(
    'python',
    [tmpPy, rawFramesDir, metaPath, DEFAULT_SHEET_OUT, DEFAULT_CONTACT_OUT, String(FRAME_W), String(FRAME_H), String(COLS), String(ROWS), String(FPS)],
    { encoding: 'utf8' },
  )
  if (pyRes.status !== 0) throw new Error(`Python post-process failed: ${pyRes.stderr || pyRes.stdout}`)
  console.log('[OK] Baked voy_sword_cleave v2:', pyRes.stdout.trim())
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
