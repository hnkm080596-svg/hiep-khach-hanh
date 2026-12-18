#!/usr/bin/env node
// Bake the 6 remaining HD-2D Overhead Vo Y flipbooks from real Co Long / WS3D GLB assets:
//   1) combat/voy-saber-cleave  -> voy_saber_cleave.webp  (88x88, 12F @ 16FPS)
//   2) combat/voy-staff-whirl   -> voy_staff_whirl.webp   (96x88, 12F @ 16FPS)
//   3) combat/voy-fist-strike   -> voy_fist_strike.webp   (88x88, 12F @ 16FPS)
//   4) combat/voy-amkhi-3       -> voy_amkhi_3.webp       (88x88, 12F @ 16FPS)
//   5) combat/voy-amkhi-5       -> voy_amkhi_5.webp       (96x88, 12F @ 16FPS)
//   6) combat/voy-flute-channel -> voy_flute_channel.webp (96x88, 12F @ 16FPS, loop=true)
// Registers all 6 in public/assets/hd2d/fx/fx-manifest.json and exports 2 zoomed contact sheets for visual audit.

import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire('E:\\HiepKhachHanh\\package.json')
const { chromium } = require('playwright')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const FX_DIR = path.join(REPO_ROOT, 'public', 'assets', 'hd2d', 'fx')
const MANIFEST_PATH = path.join(FX_DIR, 'fx-manifest.json')
const SCRATCH_DIR =
  'C:\\Users\\hnkm0\\.gemini\\antigravity\\brain\\1f8d1254-7ab6-4fae-9122-49e60cef4872\\scratch\\all6_voy'

function getMime(p) {
  if (p.endsWith('.js') || p.endsWith('.mjs')) return 'application/javascript; charset=utf-8'
  if (p.endsWith('.glb')) return 'model/gltf-binary'
  if (p.endsWith('.html')) return 'text/html; charset=utf-8'
  return 'application/octet-stream'
}

const BAKERY_HTML = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>html,body{margin:0;background:transparent;overflow:hidden}</style></head>
<body>
<canvas id="c" width="96" height="88"></canvas>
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
const gltfCache = new Map()
async function loadModel(url) {
  if (!gltfCache.has(url)) gltfCache.set(url, await loader.loadAsync(url))
  return gltfCache.get(url).scene.clone(true)
}

function makeBaseScene(W, H, halfW, halfH, camPos = [0, 0.55, 5.4]) {
  canvas.width = W; canvas.height = H
  renderer.setSize(W, H, false)
  const scene = new THREE.Scene()
  const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 30)
  cam.position.set(...camPos)
  cam.lookAt(0, 0, 0)
  const key = new THREE.DirectionalLight(0xffffff, 2.75)
  key.position.set(-2.2, 3.6, 3.4)
  const rim = new THREE.DirectionalLight(0xffe0a8, 1.8)
  rim.position.set(2.8, -0.8, 2.4)
  const hemi = new THREE.HemisphereLight(0xfff5e0, 0x383c4e, 1.35)
  scene.add(key, rim, hemi)
  return { scene, cam }
}

function setEmissive(root, hex, intensity) {
  root.traverse((n) => {
    if (!n.isMesh) return
    const mats = Array.isArray(n.material) ? n.material : [n.material]
    for (const m of mats) {
      if (m) {
        m.side = THREE.DoubleSide
        if (m.isMeshStandardMaterial) {
          m.roughness = 0.28; m.metalness = 0.25
          m.emissive = new THREE.Color(hex)
          m.emissiveIntensity = intensity
        }
      }
    }
  })
}

function projectPx(obj3d, cam, W, H) {
  const v = new THREE.Vector3()
  obj3d.getWorldPosition(v)
  v.project(cam)
  return [(v.x * 0.5 + 0.5) * W, (-v.y * 0.5 + 0.5) * H]
}

window.__RENDER_SABER__ = async (poses) => {
  const W = 88, H = 88
  const { scene, cam } = makeBaseScene(W, H, 1.44, 1.44, [0, 0.45, 5.4])
  const raw = await loadModel('/art-source/colong_3d_source/weapons/wp3001a_saber.glb')
  // wp3001a_saber: rotate Z by PI so hilt is at -Y and blade tip is at +Y, keeping sharp curved belly leading downward chop.
  const align = new THREE.Group()
  const ctr = new THREE.Box3().setFromObject(raw).getCenter(new THREE.Vector3())
  raw.position.sub(ctr)
  raw.rotation.z = Math.PI
  align.add(raw)
  align.updateMatrixWorld(true)
  const b2 = new THREE.Box3().setFromObject(align)
  const sz = b2.getSize(new THREE.Vector3())
  const scale = 1.42 / Math.max(sz.y, 0.001)
  align.scale.set(scale * 1.42, scale, scale * 1.35)
  align.position.set(0, -b2.min.y * scale - 0.18, 0)

  const norm = new THREE.Group()
  norm.add(align)
  setEmissive(norm, 0x6e3a10, 0.42)
  const pivot = new THREE.Group()
  scene.add(pivot)
  pivot.add(norm)
  norm.updateMatrixWorld(true)
  const b3 = new THREE.Box3().setFromObject(norm)
  const hiltM = new THREE.Object3D(); hiltM.position.set(0, b3.min.y + 0.08, 0)
  const guardM = new THREE.Object3D(); guardM.position.set(0, b3.min.y + 0.24, 0)
  const tipM = new THREE.Object3D(); tipM.position.set(0.06, b3.max.y - 0.04, 0)
  pivot.add(hiltM, guardM, tipM)

  const frames = []
  for (const p of poses) {
    pivot.position.set(p.px, p.py, 0)
    pivot.rotation.set(0, 0, THREE.MathUtils.degToRad(-(p.ang + 90)))
    pivot.scale.setScalar(p.sc)
    norm.rotation.set(THREE.MathUtils.degToRad(p.roll), THREE.MathUtils.degToRad(p.face), 0)
    pivot.updateMatrixWorld(true)
    renderer.clear(); renderer.render(scene, cam)
    frames.push({
      dataUrl: canvas.toDataURL('image/png'),
      hiltPx: projectPx(hiltM, cam, W, H),
      guardPx: projectPx(guardM, cam, W, H),
      tipPx: projectPx(tipM, cam, W, H),
    })
  }
  return frames
}

window.__RENDER_STAFF__ = async (poses) => {
  const W = 96, H = 88
  const { scene, cam } = makeBaseScene(W, H, 1.56, 1.43, [0, 0.25, 5.4])
  const raw = await loadModel('/art-source/colong_3d_source/weapons/wp4002a_staff.glb')
  const ctr = new THREE.Box3().setFromObject(raw).getCenter(new THREE.Vector3())
  raw.position.sub(ctr)
  const b1 = new THREE.Box3().setFromObject(raw)
  const sz = b1.getSize(new THREE.Vector3())
  const scale = 1.98 / Math.max(sz.y, 0.001)
  raw.scale.set(scale * 1.95, scale, scale * 1.95)
  const norm = new THREE.Group(); norm.add(raw)
  setEmissive(norm, 0x5c3c18, 0.45)
  const pivot = new THREE.Group(); scene.add(pivot); pivot.add(norm)
  norm.updateMatrixWorld(true)
  const b2 = new THREE.Box3().setFromObject(norm)
  const endA = new THREE.Object3D(); endA.position.set(0, b2.max.y - 0.04, 0)
  const endB = new THREE.Object3D(); endB.position.set(0, b2.min.y + 0.04, 0)
  pivot.add(endA, endB)

  const frames = []
  for (const p of poses) {
    pivot.position.set(p.px, p.py, 0)
    pivot.rotation.set(0, 0, THREE.MathUtils.degToRad(-(p.ang + 90)))
    pivot.scale.setScalar(p.sc)
    norm.rotation.set(THREE.MathUtils.degToRad(p.tiltX), THREE.MathUtils.degToRad(p.face), 0)
    pivot.updateMatrixWorld(true)
    renderer.clear(); renderer.render(scene, cam)
    frames.push({
      dataUrl: canvas.toDataURL('image/png'),
      ctrPx: projectPx(pivot, cam, W, H),
      endAPx: projectPx(endA, cam, W, H),
      endBPx: projectPx(endB, cam, W, H),
    })
  }
  return frames
}

window.__RENDER_PALM__ = async (poses) => {
  const W = 88, H = 88
  const { scene, cam } = makeBaseScene(W, H, 1.38, 1.38, [0, 0.40, 5.4])
  // Lower directional light blowout so sculpted finger valleys & golden-bronze metal contrast cleanly!
  scene.children.forEach((ch) => {
    if (ch.isDirectionalLight) ch.intensity *= 0.48
    if (ch.isHemisphereLight) { ch.intensity = 0.85; ch.color.setHex(0xffd494); ch.groundColor.setHex(0x2a180a) }
  })
  const raw = await loadModel('/public/assets/ws3d/vfx/meshes/buddha_palm_sky.glb')
  const ctr = new THREE.Box3().setFromObject(raw).getCenter(new THREE.Vector3())
  raw.position.sub(ctr)
  const norm = new THREE.Group()
  raw.rotation.y = Math.PI * 0.5
  norm.add(raw)
  norm.updateMatrixWorld(true)
  const b2 = new THREE.Box3().setFromObject(norm)
  const sz = b2.getSize(new THREE.Vector3())
  const scale = 1.46 / Math.max(sz.x, sz.z, 0.001)
  norm.scale.set(scale, scale * 1.35, scale * 1.15)
  raw.traverse((n) => {
    if (!n.isMesh) return
    const mats = Array.isArray(n.material) ? n.material : [n.material]
    for (const m of mats) {
      if (m && m.isMeshStandardMaterial) {
        m.color = new THREE.Color(0xc88a38)
        m.roughness = 0.42; m.metalness = 0.25
        m.emissive = new THREE.Color(0x4a2408); m.emissiveIntensity = 0.20
      }
    }
  })
  const pivot = new THREE.Group(); scene.add(pivot); pivot.add(norm)
  const palmCenter = new THREE.Object3D(); palmCenter.position.set(0.08, 0, 0)
  const tipM = new THREE.Object3D(); tipM.position.set(0.70, 0, 0)
  const wristM = new THREE.Object3D(); wristM.position.set(-0.60, 0, 0)
  pivot.add(palmCenter, tipM, wristM)

  const frames = []
  for (const p of poses) {
    pivot.position.set(p.px, p.py, 0)
    pivot.rotation.set(THREE.MathUtils.degToRad(p.rx), THREE.MathUtils.degToRad(p.ry), THREE.MathUtils.degToRad(p.rz))
    pivot.scale.setScalar(p.sc)
    pivot.updateMatrixWorld(true)
    renderer.clear(); renderer.render(scene, cam)
    frames.push({
      dataUrl: canvas.toDataURL('image/png'),
      ctrPx: projectPx(palmCenter, cam, W, H),
      tipPx: projectPx(tipM, cam, W, H),
      wristPx: projectPx(wristM, cam, W, H),
    })
  }
  return frames
}

window.__RENDER_STAFF_CLEAVE__ = async (poses) => {
  const W = 88, H = 88
  const { scene, cam } = makeBaseScene(W, H, 1.44, 1.44, [0, 0.45, 5.4])
  const raw = await loadModel('/art-source/colong_3d_source/weapons/wp4002a_staff.glb')
  const align = new THREE.Group()
  const ctr = new THREE.Box3().setFromObject(raw).getCenter(new THREE.Vector3())
  raw.position.sub(ctr)
  align.add(raw)
  align.updateMatrixWorld(true)
  const b2 = new THREE.Box3().setFromObject(align)
  const sz = b2.getSize(new THREE.Vector3())
  const scale = 1.46 / Math.max(sz.y, 0.001)
  align.scale.set(scale * 2.15, scale, scale * 2.15)
  align.position.set(0, -b2.min.y * scale - 0.24, 0)

  const norm = new THREE.Group()
  norm.add(align)
  setEmissive(norm, 0x5c3c18, 0.45)
  const pivot = new THREE.Group()
  scene.add(pivot)
  pivot.add(norm)
  norm.updateMatrixWorld(true)
  const b3 = new THREE.Box3().setFromObject(norm)
  const hiltM = new THREE.Object3D(); hiltM.position.set(0, b3.min.y + 0.08, 0)
  const guardM = new THREE.Object3D(); guardM.position.set(0, b3.min.y + 0.30, 0)
  const tipM = new THREE.Object3D(); tipM.position.set(0, b3.max.y - 0.04, 0)
  pivot.add(hiltM, guardM, tipM)

  const frames = []
  for (const p of poses) {
    pivot.position.set(p.px, p.py, 0)
    pivot.rotation.set(0, 0, THREE.MathUtils.degToRad(-(p.ang + 90)))
    pivot.scale.setScalar(p.sc)
    norm.rotation.set(THREE.MathUtils.degToRad(p.roll), THREE.MathUtils.degToRad(p.face), 0)
    pivot.updateMatrixWorld(true)
    renderer.clear(); renderer.render(scene, cam)
    frames.push({
      dataUrl: canvas.toDataURL('image/png'),
      hiltPx: projectPx(hiltM, cam, W, H),
      guardPx: projectPx(guardM, cam, W, H),
      tipPx: projectPx(tipM, cam, W, H),
    })
  }
  return frames
}

window.__RENDER_DAGGER_FAN__ = async (W, H, count, poses, targetSpan = 0.50) => {
  const { scene, cam } = makeBaseScene(W, H, W / 60, H / 60, [0, 0.14, 5.4])
  const baseRaw = await loadModel('/art-source/colong_3d_source/weapons/wp_dagger.glb')
  const baseCtr = new THREE.Box3().setFromObject(baseRaw).getCenter(new THREE.Vector3())
  const b0 = new THREE.Box3().setFromObject(baseRaw)
  const sz0 = b0.getSize(new THREE.Vector3())
  const scale0 = targetSpan / Math.max(sz0.y, 0.001)

  const group = new THREE.Group()
  scene.add(group)
  const daggers = []
  for (let i = 0; i < count; i++) {
    const d = baseRaw.clone(true)
    d.position.sub(baseCtr)
    const aligned = new THREE.Group()
    aligned.add(d)
    d.rotation.z = Math.PI * 0.5
    d.rotation.x = 0.32
    d.scale.set(scale0 * 1.48, scale0 * 1.18, scale0 * 1.32)
    setEmissive(d, 0x26486c, 0.46)
    const holder = new THREE.Group()
    holder.add(aligned)
    const tipOffset = targetSpan * 0.52
    const tipObj = new THREE.Object3D(); tipObj.position.set(tipOffset, 0, 0)
    const tailObj = new THREE.Object3D(); tailObj.position.set(-tipOffset * 0.92, 0, 0)
    holder.add(tipObj, tailObj)
    group.add(holder)
    daggers.push({ holder, tipObj, tailObj })
  }

  const frames = []
  for (const p of poses) {
    const tips = []
    const tails = []
    for (let i = 0; i < count; i++) {
      const di = p.items[i]
      const { holder, tipObj, tailObj } = daggers[i]
      holder.visible = di.vis !== false
      holder.position.set(di.x, di.y, di.z ?? 0)
      holder.rotation.set(0, 0, THREE.MathUtils.degToRad(di.ang))
      holder.scale.setScalar(di.sc ?? 1)
      holder.updateMatrixWorld(true)
      tips.push(projectPx(tipObj, cam, W, H))
      tails.push(projectPx(tailObj, cam, W, H))
    }
    renderer.clear(); renderer.render(scene, cam)
    frames.push({ dataUrl: canvas.toDataURL('image/png'), tips, tails, rxPx: p.rxPx ?? 24, ryPx: p.ryPx ?? 14, cxPx: W * 0.5, cyPx: p.cyPx ?? H * 0.48, thetas: p.thetas ?? [] })
  }
  return frames
}

window.__RENDER_FLUTE__ = async (poses) => {
  const W = 96, H = 88
  const { scene, cam } = makeBaseScene(W, H, 1.56, 1.43, [0, 0.08, 5.4])
  const raw = await loadModel('/art-source/colong_3d_source/weapons/wp_flute.glb')
  const ctr = new THREE.Box3().setFromObject(raw).getCenter(new THREE.Vector3())
  raw.position.sub(ctr)
  const sz = new THREE.Box3().setFromObject(raw).getSize(new THREE.Vector3())
  const scale = 1.42 / Math.max(sz.y, 0.001)
  raw.scale.set(scale * 2.25, scale, scale * 2.25)
  const fluteGroup = new THREE.Group()
  fluteGroup.add(raw)
  setEmissive(fluteGroup, 0x16686e, 0.58)
  fluteGroup.updateMatrixWorld(true)
  const bf = new THREE.Box3().setFromObject(fluteGroup)
  const collarM = new THREE.Object3D(); collarM.position.set(0, bf.min.y + (bf.max.y - bf.min.y) * 0.72, 0)
  const tipM = new THREE.Object3D(); tipM.position.set(0, bf.min.y + 0.04, 0)
  const midM = new THREE.Object3D(); midM.position.set(0, (bf.min.y + bf.max.y) * 0.5, 0)
  fluteGroup.add(collarM, tipM, midM)

  const pivot = new THREE.Group(); scene.add(pivot); pivot.add(fluteGroup)

  const frames = []
  for (const p of poses) {
    pivot.position.set(p.px, p.py, 0)
    pivot.rotation.set(THREE.MathUtils.degToRad(p.rx), THREE.MathUtils.degToRad(p.ry), THREE.MathUtils.degToRad(p.rz))
    pivot.scale.setScalar(p.sc)
    pivot.updateMatrixWorld(true)
    renderer.clear(); renderer.render(scene, cam)
    frames.push({
      dataUrl: canvas.toDataURL('image/png'),
      collarPx: projectPx(collarM, cam, W, H),
      mouthPx: projectPx(tipM, cam, W, H),
      midPx: projectPx(midM, cam, W, H),
    })
  }
  return frames
}
</script>
</body>
</html>`

function startServer() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      const u = (req.url || '/').split('?')[0]
      if (u === '/bakery.html') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(BAKERY_HTML); return }
      const abs = path.resolve(REPO_ROOT, u.replace(/^\/+/, ''))
      if (!abs.startsWith(REPO_ROOT) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) { res.writeHead(404); res.end('404'); return }
      res.writeHead(200, { 'Content-Type': getMime(abs) }); fs.createReadStream(abs).pipe(res)
    })
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => resolve({ srv, port: srv.address().port }))
  })
}

const PYTHON_POST = `
import json, math, os, sys
from PIL import Image, ImageDraw

work_dir = sys.argv[1]
manifest_path = sys.argv[2]
fx_dir = sys.argv[3]
scratch_dir = sys.argv[4]

BAYER = [
  [ 0/16,  8/16,  2/16, 10/16],
  [12/16,  4/16, 14/16,  6/16],
  [ 3/16, 11/16,  1/16,  9/16],
  [15/16,  7/16, 13/16,  5/16],
]

PALETTES = {
  'saber': [
    (24, 16, 12, 255), (72, 40, 20, 255), (156, 86, 28, 255),
    (226, 152, 48, 255), (255, 214, 110, 255), (255, 244, 198, 255), (255, 255, 255, 255)
  ],
  'staff': [
    (22, 16, 12, 255), (68, 46, 28, 255), (118, 82, 46, 255),
    (184, 132, 66, 255), (234, 192, 104, 255), (255, 240, 178, 255), (255, 255, 255, 255)
  ],
  'fist': [
    (26, 16, 10, 255), (86, 48, 18, 255), (168, 104, 34, 255),
    (234, 166, 58, 255), (255, 222, 132, 255), (255, 246, 210, 255), (255, 255, 255, 255)
  ],
  'amkhi3': [
    (16, 20, 30, 255), (38, 52, 82, 255), (78, 108, 152, 255),
    (148, 182, 218, 255), (214, 234, 255, 255), (255, 255, 255, 255), (255, 255, 255, 255)
  ],
  'amkhi5': [
    (14, 28, 22, 255), (28, 72, 54, 255), (56, 152, 108, 255),
    (112, 224, 164, 255), (206, 255, 228, 255), (255, 255, 255, 255), (255, 255, 255, 255)
  ],
  'flute': [
    (12, 26, 30, 255), (24, 68, 74, 255), (44, 136, 146, 255),
    (96, 212, 216, 255), (186, 252, 244, 255), (228, 255, 252, 255), (255, 255, 255, 255)
  ],
}

def quantize_and_outline(im, W, H, pal, warm_gold=False, flute_mode=False):
  im = im.convert("RGBA")
  px = im.load()
  solid = [[False]*W for _ in range(H)]
  out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
  opx = out.load()
  for y in range(H):
    for x in range(W):
      r, g, b, a = px[x, y]
      if a >= 90:
        solid[y][x] = True
        lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
        if flute_mode and (r - b) > 38:
          opx[x, y] = (232, 180, 88, 255) if lum > 0.35 else (142, 98, 42, 255)
        elif warm_gold:
          if lum > 0.78: opx[x, y] = pal[6]
          elif lum > 0.62: opx[x, y] = pal[5]
          elif lum > 0.45: opx[x, y] = pal[4]
          elif lum > 0.30: opx[x, y] = pal[3]
          elif lum > 0.18: opx[x, y] = pal[2]
          else: opx[x, y] = pal[1]
        else:
          if lum > 0.72: opx[x, y] = pal[5]
          elif lum > 0.54: opx[x, y] = pal[4]
          elif lum > 0.38: opx[x, y] = pal[3]
          elif lum > 0.24: opx[x, y] = pal[2]
          else: opx[x, y] = pal[1]
  ink = pal[0]
  for y in range(H):
    for x in range(W):
      if solid[y][x]: continue
      for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)):
        nx, ny = x + dx, y + dy
        if 0 <= nx < W and 0 <= ny < H and solid[ny][nx]:
          opx[x, y] = ink
          break
  return out

def draw_smear(W, H, cx, cy, tip_x, tip_y, start_deg, end_deg, width_px, pal, fade=False):
  im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
  opx = im.load()
  r_outer = math.hypot(tip_x - cx, tip_y - cy) + 1.5
  a0, a1 = math.radians(start_deg), math.radians(end_deg)
  span = (a1 - a0) % (2.0 * math.pi)
  if span < 0.05: return im
  for y in range(2, H - 2):
    for x in range(2, W - 2):
      dx, dy = x - cx, y - cy
      r = math.hypot(dx, dy)
      if r > r_outer + 1.5 or r < max(6.0, r_outer - width_px - 3.0): continue
      u = (math.atan2(dy, dx) - a0) % (2.0 * math.pi)
      if u > span: continue
      v = u / span
      lw = width_px * (0.30 + 0.70 * (v ** 0.7)) * (math.sin(math.pi * min(1.0, 0.15 + 0.85 * v)) ** 0.35)
      if fade: lw *= 0.62
      if lw < 1.0: continue
      do = r_outer - r
      if do < -0.9 or do > lw: continue
      if v < 0.28 and BAYER[y & 3][x & 3] > (v / 0.28): continue
      if fade and BAYER[y & 3][x & 3] > (0.32 + 0.64 * v): continue
      if do < 0.15: opx[x, y] = pal[0]
      elif do < 2.2 and v > 0.38: opx[x, y] = pal[6] if v > 0.68 else pal[5]
      elif do < lw * 0.45: opx[x, y] = pal[5] if v > 0.5 else pal[4]
      elif do < lw * 0.84: opx[x, y] = pal[4] if v > 0.42 else pal[3]
      else: opx[x, y] = pal[2]
  return im

def draw_glint(W, H, cx, cy, arm_main, arm_cross, dir_rad, pal):
  im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
  opx = im.load()
  def plot(px_x, px_y, col):
    ix, iy = int(round(px_x)), int(round(px_y))
    if 2 <= ix < W - 2 and 2 <= iy < H - 2: opx[ix, iy] = col
  ca, sa = math.cos(dir_rad), math.sin(dir_rad)
  pxa, pya = -sa, ca
  for s in range(-int(arm_main * 0.42), arm_main + 1):
    u = abs(s) / max(1.0, arm_main)
    col = pal[6] if u < 0.42 else (pal[5] if u < 0.78 else pal[4])
    plot(cx + ca * s, cy + sa * s, col)
    if u < 0.35:
      plot(cx + ca * s + pxa, cy + sa * s + pya, pal[5])
      plot(cx + ca * s - pxa, cy + sa * s - pya, pal[4])
  for s in range(-arm_cross, arm_cross + 1):
    u = abs(s) / max(1.0, arm_cross)
    plot(cx + pxa * s, cy + pya * s, pal[6] if u < 0.42 else (pal[5] if u < 0.78 else pal[4]))
  for dy in range(-2, 3):
    for dx in range(-2, 3):
      m = abs(dx) + abs(dy)
      if m <= 2: plot(cx + dx, cy + dy, pal[6])
      elif m == 3 and opx[max(0, min(W-1, int(round(cx+dx)))), max(0, min(H-1, int(round(cy+dy))))][3] == 0:
        plot(cx + dx, cy + dy, pal[0])
  return im

def add_px(im, W, H, pts):
  opx = im.load()
  for (sx, sy, col, sz) in pts:
    for dy in range(sz):
      for dx in range(sz):
        ix, iy = int(round(sx + dx)), int(round(sy + dy))
        if 2 <= ix < W - 2 and 2 <= iy < H - 2: opx[ix, iy] = col

def draw_streak(im, W, H, x0, y0, length, angle_deg, col_head, col_tail, pal):
  opx = im.load()
  a = math.radians(angle_deg)
  ca, sa = math.cos(a), math.sin(a)
  for step in range(length):
    u = step / max(1, length)
    ix = int(round(x0 - ca * step))
    iy = int(round(y0 - sa * step))
    if 2 <= ix < W - 2 and 2 <= iy < H - 2:
      if u < 0.35: opx[ix, iy] = col_head
      elif u < 0.75: opx[ix, iy] = col_tail
      elif (step + ix) % 2 == 0: opx[ix, iy] = pal[2]

def bayer_erode(im, W, H, ax, ay, bx, by, progress, lift_y, pal, ember_col):
  spx = im.load()
  out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
  opx = out.load()
  vx, vy = bx - ax, by - ay
  lsq = max(1.0, vx * vx + vy * vy)
  for y in range(2, H - 2):
    for x in range(2, W - 2):
      c = spx[x, y]
      if c[3] == 0: continue
      along = max(0.0, min(1.0, ((x - ax) * vx + (y - ay) * vy) / lsq))
      kp = 1.0 - max(0.0, min(1.35, progress * (1.25 - 0.5 * along)))
      b = BAYER[y & 3][x & 3]
      if kp > b: opx[x, y] = c
      elif kp > b - 0.18 and lift_y > 0:
        ny = max(2, y - lift_y - ((x + y) % 3))
        if (x * 7 + y * 11) % 4 == 0 and opx[x, ny][3] == 0:
          opx[x, ny] = ember_col if c[0] > 140 else pal[0]
  return out

def enforce_border(im, W, H):
  px = im.load()
  for y in range(H):
    for x in range(W):
      if x < 2 or x >= W - 2 or y < 2 or y >= H - 2: px[x, y] = (0, 0, 0, 0)
  return im

with open(os.path.join(work_dir, 'all_meta.json'), 'r', encoding='utf-8') as f:
  meta = json.load(f)

results = []

# 1. SABER CLEAVE
W, H = 88, 88
pal = PALETTES['saber']
saber_meta = meta['saber']
saber_frames = []
for i in range(12):
  m = saber_meta[i]
  raw = Image.open(os.path.join(work_dir, f'saber_{i:02d}.png'))
  body = quantize_and_outline(raw, W, H, pal, warm_gold=True)
  hx, hy = m['hiltPx']; gx, gy = m['guardPx']; tx, ty = m['tipPx']
  c = Image.new("RGBA", (W, H), (0, 0, 0, 0))
  if i == 0:
    c = bayer_erode(body, W, H, hx, hy, tx, ty, 0.55, 0, pal, pal[4])
  elif i == 1:
    c.alpha_composite(body)
    c.alpha_composite(draw_glint(W, H, gx, gy, 5, 4, math.radians(-130), pal))
  elif i == 2:
    c.alpha_composite(body)
    c.alpha_composite(draw_glint(W, H, tx, ty, 6, 4, math.radians(-140), pal))
    add_px(c, W, H, [(tx - 4, ty - 3, pal[6], 2), (tx + 3, ty - 4, pal[4], 1)])
  elif i == 3:
    sa = math.degrees(math.atan2(saber_meta[2]['tipPx'][1] - saber_meta[2]['hiltPx'][1], saber_meta[2]['tipPx'][0] - saber_meta[2]['hiltPx'][0]))
    ea = math.degrees(math.atan2(ty - hy, tx - hx))
    c.alpha_composite(draw_smear(W, H, hx, hy, tx, ty, sa, ea, 17, pal, False))
    c.alpha_composite(body)
    add_px(c, W, H, [(tx + 5, ty + 2, pal[6], 2), (tx + 2, ty + 7, pal[4], 2), (tx - 5, ty + 9, pal[3], 1)])
  elif i == 4:
    ea = math.degrees(math.atan2(ty - hy, tx - hx))
    c.alpha_composite(draw_smear(W, H, hx, hy, tx, ty, ea - 96, ea, 11, pal, True))
    c.alpha_composite(body)
    add_px(c, W, H, [(tx + 7, ty + 4, pal[6], 2), (tx + 3, ty + 9, pal[4], 1)])
  elif i == 5:
    c.alpha_composite(body)
    c.alpha_composite(draw_glint(W, H, tx, ty, 11, 7, math.atan2(ty - hy, tx - hx), pal))
    add_px(c, W, H, [(tx + 9, ty + 4, pal[6], 1), (tx - 4, ty + 8, pal[4], 1)])
  elif i in (6, 7):
    c.alpha_composite(body)
    if i == 6: c.alpha_composite(draw_glint(W, H, tx, ty, 5, 3, math.radians(20), pal))
  else:
    c = bayer_erode(body, W, H, hx, hy, tx, ty, (i - 7) * 0.28, i - 6, pal, pal[4])
  saber_frames.append(enforce_border(c, W, H))
results.append(('combat/voy-saber-cleave', 'Overhead Vo Y Saber Cleave', 'voy_saber_cleave.webp', W, H, 16, False, saber_frames))

# 2. STAFF WHIRL
W, H = 96, 88
pal = PALETTES['staff']
staff_meta = meta['staff']
staff_frames = []
for i in range(12):
  m = staff_meta[i]
  raw = Image.open(os.path.join(work_dir, f'staff_{i:02d}.png'))
  body = quantize_and_outline(raw, W, H, pal, warm_gold=True)
  cx, cy = m['ctrPx']; ax, ay = m['endAPx']; bx, by = m['endBPx']
  c = Image.new("RGBA", (W, H), (0, 0, 0, 0))
  if i == 0:
    c = bayer_erode(body, W, H, cx, cy, ax, ay, 0.50, 0, pal, pal[4])
  elif i == 1:
    c.alpha_composite(body)
    c.alpha_composite(draw_glint(W, H, ax, ay, 5, 4, math.radians(-120), pal))
  elif i in (2, 3, 4, 5):
    # Fast 360 whirl: smear behind BOTH ends endA & endB simultaneously!
    ea = math.degrees(math.atan2(ay - cy, ax - cx))
    eb = math.degrees(math.atan2(by - cy, bx - cx))
    fade = i == 5
    span_w = 105 if i < 5 else 82
    c.alpha_composite(draw_smear(W, H, cx, cy, ax, ay, ea - span_w, ea, 12, pal, fade))
    c.alpha_composite(draw_smear(W, H, cx, cy, bx, by, eb - span_w, eb, 11, pal, fade))
    c.alpha_composite(body)
    add_px(c, W, H, [(ax + 4, ay, pal[6], 2), (bx - 4, by, pal[5], 1)])
  elif i == 6:
    c.alpha_composite(body)
    c.alpha_composite(draw_glint(W, H, ax, ay, 10, 6, math.atan2(ay - cy, ax - cx), pal))
  elif i == 7:
    c.alpha_composite(body)
  else:
    c = bayer_erode(body, W, H, bx, by, ax, ay, (i - 7) * 0.28, i - 6, pal, pal[4])
  staff_frames.append(enforce_border(c, W, H))
results.append(('combat/voy-staff-whirl', 'Overhead Vo Y Staff Whirl', 'voy_staff_whirl.webp', W, H, 16, False, staff_frames))

# 2B. STAFF DOWNWARD CLEAVE (basic con)
W, H = 88, 88
pal = PALETTES['staff']
sc_meta = meta['staff_cleave']
sc_frames = []
for i in range(12):
  m = sc_meta[i]
  raw = Image.open(os.path.join(work_dir, f'staff_cleave_{i:02d}.png'))
  body = quantize_and_outline(raw, W, H, pal, warm_gold=True)
  hx, hy = m['hiltPx']; gx, gy = m['guardPx']; tx, ty = m['tipPx']
  c = Image.new("RGBA", (W, H), (0, 0, 0, 0))
  if i == 0:
    c = bayer_erode(body, W, H, hx, hy, tx, ty, 0.55, 0, pal, pal[4])
  elif i == 1:
    c.alpha_composite(body)
    c.alpha_composite(draw_glint(W, H, gx, gy, 5, 4, math.radians(-130), pal))
  elif i == 2:
    c.alpha_composite(body)
    c.alpha_composite(draw_glint(W, H, tx, ty, 6, 4, math.radians(-140), pal))
    add_px(c, W, H, [(tx - 4, ty - 3, pal[6], 2), (tx + 3, ty - 4, pal[4], 1)])
  elif i == 3:
    sa = math.degrees(math.atan2(sc_meta[2]['tipPx'][1] - sc_meta[2]['hiltPx'][1], sc_meta[2]['tipPx'][0] - sc_meta[2]['hiltPx'][0]))
    ea = math.degrees(math.atan2(ty - hy, tx - hx))
    c.alpha_composite(draw_smear(W, H, hx, hy, tx, ty, sa, ea, 16, pal, False))
    c.alpha_composite(body)
    add_px(c, W, H, [(tx + 5, ty + 2, pal[6], 2), (tx + 2, ty + 7, pal[4], 2), (tx - 5, ty + 9, pal[3], 1)])
  elif i == 4:
    ea = math.degrees(math.atan2(ty - hy, tx - hx))
    c.alpha_composite(draw_smear(W, H, hx, hy, tx, ty, ea - 96, ea, 11, pal, True))
    c.alpha_composite(body)
    add_px(c, W, H, [(tx + 7, ty + 4, pal[6], 2), (tx + 3, ty + 9, pal[4], 1)])
  elif i == 5:
    c.alpha_composite(body)
    c.alpha_composite(draw_glint(W, H, tx, ty, 10, 6, math.atan2(ty - hy, tx - hx), pal))
    add_px(c, W, H, [(tx + 8, ty + 4, pal[6], 1), (tx - 4, ty + 8, pal[4], 1)])
  elif i in (6, 7):
    c.alpha_composite(body)
    if i == 6: c.alpha_composite(draw_glint(W, H, tx, ty, 5, 3, math.radians(20), pal))
  else:
    c = bayer_erode(body, W, H, hx, hy, tx, ty, (i - 7) * 0.28, i - 6, pal, pal[4])
  sc_frames.append(enforce_border(c, W, H))
results.append(('combat/voy-staff-cleave', 'Overhead Vo Y Staff Cleave', 'voy_staff_cleave.webp', W, H, 16, False, sc_frames))

# 3. PRESERVE voy_palm_strike.webp (owned by bake_voy_fist_punch.py + voy_fist_strike/right)

# 4 & 5. AM KHI 3 & AM KHI 5 (ORBITAL SPINNING RING ABOVE HERO HEAD)
def draw_orbit_trail(im, W, H, cx, cy, rx, ry, head_theta, arc_deg, pal):
  opx = im.load()
  steps = 28
  span_rad = math.radians(arc_deg)
  # Trail behind clockwise spinning blade (trailing theta = head_theta + u * span_rad)
  for s in range(1, steps + 1):
    u = s / steps
    th = head_theta + u * span_rad
    px_x = cx + rx * math.cos(th)
    px_y = cy - ry * math.sin(th)
    col = pal[5] if u < 0.30 else (pal[4] if u < 0.66 else pal[3])
    if u > 0.72 and s % 2 == 1: continue
    for dy_o in (0, 1) if u < 0.45 else (0,):
      ix, iy = int(round(px_x)), int(round(px_y + dy_o))
      if 2 <= ix < W - 2 and 2 <= iy < H - 2 and opx[ix, iy][3] == 0:
        opx[ix, iy] = col

for key, fid, fname, sheet_w, sheet_h, pal_key in [
  ('amkhi3', 'combat/voy-amkhi-3', 'Overhead Vo Y Hidden 3-Dart Ring', 88, 88, 'amkhi3'),
  ('amkhi5', 'combat/voy-amkhi-5', 'Overhead Vo Y Hidden 5-Fan Ring', 96, 88, 'amkhi5'),
]:
  if key not in meta: continue
  pal = PALETTES[pal_key]
  am_meta = meta[key]
  frames_list = []
  for i in range(12):
    m = am_meta[i]
    raw = Image.open(os.path.join(work_dir, f'{key}_{i:02d}.png'))
    body = quantize_and_outline(raw, sheet_w, sheet_h, pal, warm_gold=False)
    c = Image.new("RGBA", (sheet_w, sheet_h), (0, 0, 0, 0))
    cx_o, cy_o = m['cxPx'], m['cyPx']
    rx_o, ry_o = m['rxPx'], m['ryPx']
    thetas = m.get('thetas', [])
    if i == 0:
      c = bayer_erode(body, sheet_w, sheet_h, 12, sheet_h/2, sheet_w-12, sheet_h/2, 0.50, 0, pal, pal[4])
    elif i in (1, 2, 3, 4, 5, 6):
      arc_deg = 22 if i == 1 else (48 if i <= 5 else 28)
      for th in thetas:
        draw_orbit_trail(c, sheet_w, sheet_h, cx_o, cy_o, rx_o, ry_o, th, arc_deg, pal)
      c.alpha_composite(body)
      if i in (2, 4, 5):
        tip_pts = m['tips']
        pick = i % len(tip_pts)
        c.alpha_composite(draw_glint(sheet_w, sheet_h, tip_pts[pick][0], tip_pts[pick][1], 5, 4, 0.0, pal))
    elif i == 7:
      c.alpha_composite(body)
    else:
      c = bayer_erode(body, sheet_w, sheet_h, 20, sheet_h/2, sheet_w-10, sheet_h/2, (i - 7) * 0.28, i - 6, pal, pal[4])
    frames_list.append(enforce_border(c, sheet_w, sheet_h))
  results.append((fid, fname, f'voy_amkhi_{"3" if key=="amkhi3" else "5"}.webp', sheet_w, sheet_h, 16, False, frames_list))

# 6. FLUTE ONE-SHOT (NON-LOOPING: MATERIALIZE -> SONIC RIPPLES -> FULL BAYER DISSOLVE, VERTICALLY CENTERED)
W, H = 96, 88
pal = PALETTES['flute']
fl_meta = meta.get('flute')
fl_frames = []
TASSEL_DK, TASSEL_LT = (108, 24, 40, 255), (226, 68, 90, 255)
for i in range(12 if fl_meta else 0):
  m = fl_meta[i]
  raw = Image.open(os.path.join(work_dir, f'flute_{i:02d}.png'))
  body = quantize_and_outline(raw, W, H, pal, warm_gold=False, flute_mode=True)
  bpx = body.load()
  xs = [x for y in range(H) for x in range(W) if bpx[x, y][3] > 0]
  x_min, x_max = (min(xs), max(xs)) if xs else (25, 65)
  tip_ys = [y for y in range(H) if bpx[max(0, x_max - 2), y][3] > 0]
  mx, my = float(x_max - 1), float(sum(tip_ys) / len(tip_ys)) if tip_ys else 42.0
  collar_x = int(round(x_min + (x_max - x_min) * 0.28))
  collar_ys = [y for y in range(H) if bpx[collar_x, y][3] > 0]
  cx = float(collar_x)
  cy = float(max(collar_ys)) if collar_ys else 42.0

  base_fl = Image.new("RGBA", (W, H), (0, 0, 0, 0))
  base_fl.alpha_composite(body)
  opx_b = base_fl.load()
  for gy_i in range(int(round(cy - 2)), int(round(cy + 1))):
    if 2 <= gy_i < H - 2 and bpx[int(cx), gy_i][3] > 0:
      opx_b[int(cx), gy_i] = (238, 188, 92, 255)
  phase = i / 11.0
  sway = math.sin(phase * 2.0 * math.pi) * 2.2
  tassel_len = 10
  for ty_i in range(1, tassel_len + 1):
    frac = ty_i / tassel_len
    tx_i = int(round(cx + sway * (frac ** 1.3)))
    ty_px = int(round(cy + ty_i))
    w_strand = 1 if ty_i < 7 else 2
    for dx in range(-w_strand + 1, w_strand):
      px_x = tx_i + dx
      if 3 <= px_x < W - 3 and 12 <= ty_px <= 72:
        col = TASSEL_LT if (dx == 0 and ty_i % 2 == 1) else TASSEL_DK
        opx_b[px_x, ty_px] = col
        if opx_b[px_x - 1, ty_px][3] == 0: opx_b[px_x - 1, ty_px] = pal[0]
        if opx_b[px_x + 1, ty_px][3] == 0: opx_b[px_x + 1, ty_px] = pal[0]
        if ty_i == tassel_len and ty_px + 1 <= 72 and opx_b[px_x, ty_px + 1][3] == 0: opx_b[px_x, ty_px + 1] = pal[0]

  c = Image.new("RGBA", (W, H), (0, 0, 0, 0))
  if i == 0:
    c = bayer_erode(base_fl, W, H, x_min, cy, x_max, my, 0.52, 0, pal, pal[4])
  elif i == 1:
    c.alpha_composite(base_fl)
    c.alpha_composite(draw_glint(W, H, mx - 1, my, 5, 4, 0.0, pal))
  elif 2 <= i <= 6:
    wave_t = (i - 2) / 4.0
    for off in (0.0, 0.48):
      u = wave_t - off
      if 0.0 <= u <= 1.0:
        sm = draw_smear(W, H, mx - 3, my, mx + 5 + u * 21, my, -50, 50, max(2, int(round(5 * (1.0 - 0.55 * u)))), pal, fade=(u > 0.55))
        c.alpha_composite(sm)
    c.alpha_composite(base_fl)
    mote_x1 = min(W - 5, mx + 6 + (i - 2) * 4)
    mote_y1 = max(14, my - 8 - (i - 2))
    mote_x2 = min(W - 5, mx + 10 + (i - 2) * 3)
    mote_y2 = min(70, my + 7 + (i - 2))
    add_px(c, W, H, [(mote_x1, mote_y1, pal[6], 2), (mote_x2, mote_y2, pal[4], 1)])
  elif i == 7:
    c.alpha_composite(base_fl)
    add_px(c, W, H, [(min(W - 5, mx + 22), max(14, my - 10), pal[4], 1)])
  else:
    c = bayer_erode(base_fl, W, H, x_min, cy, x_max + 4, my, (i - 7) * 0.42, i - 7, pal, pal[4])
  fl_frames.append(enforce_border(c, W, H))
if fl_meta: results.append(('combat/voy-flute-channel', 'Overhead Vo Y Jade Flute Pulse', 'voy_flute_channel.webp', W, H, 16, False, fl_frames))

# Save lossless WebPs, update fx-manifest.json, and export 2 contact sheets
new_entries = []
for fid, fname, sheet_file, W, H, fps, loop_flag, fr_list in results:
  cols, rows = 4, 3
  sheet = Image.new("RGBA", (cols * W, rows * H), (0, 0, 0, 0))
  for idx, fr in enumerate(fr_list):
    sheet.paste(fr, ((idx % cols) * W, (idx // cols) * H))
  out_webp = os.path.join(fx_dir, sheet_file)
  sheet.save(out_webp, format="WEBP", lossless=True, quality=100, method=6)
  b = os.path.getsize(out_webp)
  new_entries.append({
    'id': fid,
    'name': fname,
    'category': 'combat',
    'sheet': sheet_file,
    'frameWidth': W,
    'frameHeight': H,
    'frameCount': 12,
    'cols': cols,
    'rows': rows,
    'imageWidth': cols * W,
    'imageHeight': rows * H,
    'fps': fps,
    'loop': loop_flag,
    'pivot': [W // 2, H // 2],
    'bytes': b,
    'mitAttribution': 'HiepKhachHanh CoLong3D + MRRengi/rng-vfx (MIT)',
  })
  print(f"[BAKED] {fid} -> {sheet_file} ({W}x{H}, 12F, {b} B)")

with open(manifest_path, 'r', encoding='utf-8') as f:
  man = json.load(f)
new_ids = {e['id'] for e in new_entries}
preserved = [e for e in man['effects'] if e['id'] not in new_ids]
next_effects = preserved + new_entries
man['effects'] = next_effects
man['count'] = len(next_effects)
with open(manifest_path, 'w', encoding='utf-8') as f:
  json.dump(man, f, indent=2)
  f.write('\\n')

def save_contact_sheet(group_items, out_name):
  Z = 2
  PAD, GAP, ROW_H = 14, 8, 20
  # Show all 12 frames in 2 rows of 6 per weapon so zero details missed!
  max_w = max(it[3] * Z for it in group_items)
  cw_max = 6 * max_w + 5 * GAP + PAD * 2
  total_h = PAD + 26 + sum(ROW_H + 2 * (it[4] * Z + 6) + PAD for it in group_items)
  cs = Image.new("RGBA", (cw_max, total_h), (20, 22, 28, 255))
  d = ImageDraw.Draw(cs)
  d.text((PAD, 8), f"OVERHEAD VOY ALL-FRAMES AUDIT ({out_name}) - 12F @ 16 FPS", fill=(242, 224, 180, 255))
  cy = PAD + 26
  for fid, fname, sf, W, H, fps, lp, fr_list in group_items:
    d.text((PAD, cy), f"{fid} ({W}x{H}, loop={lp})", fill=(140, 225, 255, 255))
    cy += ROW_H
    cw, ch = W * Z, H * Z
    for r in range(2):
      for c_i in range(6):
        idx = r * 6 + c_i
        x0 = PAD + c_i * (cw + GAP)
        y0 = cy + r * (ch + 6)
        tile = Image.new("RGBA", (cw, ch), (108, 104, 88, 255))
        td = ImageDraw.Draw(tile)
        for ty in range(0, ch, 16):
          for tx in range(0, cw, 16):
            if ((tx // 16) + (ty // 16)) % 2 == 1: td.rectangle([tx, ty, tx + 15, ty + 15], fill=(124, 118, 100, 255))
        tile.alpha_composite(fr_list[idx].resize((cw, ch), Image.Resampling.NEAREST))
        cs.paste(tile, (x0, y0))
        d.text((x0 + 3, y0 + 2), f"f{idx}", fill=(255, 240, 175, 255))
    cy += 2 * (ch + 6) + PAD
  out_p = os.path.join(scratch_dir, out_name)
  cs.save(out_p)
  print("[CONTACT]", out_p)

save_contact_sheet(results[0:3], 'staff_cleave_contact_sheet.png')
print(f"[DONE] fx-manifest count = {man['count']}")
`

async function main() {
  fs.mkdirSync(SCRATCH_DIR, { recursive: true })
  const workDir = path.join(SCRATCH_DIR, 'raw_parts')
  fs.rmSync(workDir, { recursive: true, force: true })
  fs.mkdirSync(workDir, { recursive: true })

  const { srv, port } = await startServer()
  let browser
  const metaOut = {}
  try {
    const channel = process.env.PLAYWRIGHT_CHANNEL?.trim() || (process.platform === 'win32' ? 'msedge' : undefined)
    browser = await chromium.launch({
      ...(channel ? { channel } : {}),
      headless: true,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    })
    const page = await browser.newPage({ viewport: { width: 96, height: 88 }, deviceScaleFactor: 1 })
    await page.goto(`http://127.0.0.1:${port}/bakery.html`, { waitUntil: 'networkidle' })

    const saveFrames = (prefix, frames) => {
      metaOut[prefix] = frames.map((f, i) => {
        fs.writeFileSync(path.join(workDir, `${prefix}_${String(i).padStart(2, '0')}.png`), Buffer.from(f.dataUrl.split(',')[1], 'base64'))
        const rest = { ...f }
        delete rest.dataUrl
        return rest
      })
    }

    // 1. Saber chop (-138 deg high-left -> +22 deg down-right heavy cleave)
    const saberPoses = [
      { ang: -130, face: 16, roll: -8, px: 0.04, py: -0.04, sc: 0.96 },
      { ang: -138, face: 12, roll: -6, px: 0.06, py: -0.05, sc: 1.00 },
      { ang: -148, face: 10, roll: -4, px: 0.08, py: -0.06, sc: 1.04 },
      { ang: 18,   face: 18, roll: 8,  px: -0.22, py: 0.06, sc: 1.06 },
      { ang: 30,   face: 22, roll: 10, px: -0.20, py: 0.10, sc: 1.03 },
      { ang: 25,   face: 18, roll: 8,  px: -0.20, py: 0.08, sc: 1.02 },
      { ang: 20,   face: 15, roll: 6,  px: -0.18, py: 0.07, sc: 1.00 },
      { ang: 18,   face: 14, roll: 4,  px: -0.17, py: 0.06, sc: 1.00 },
      { ang: 17,   face: 12, roll: 3,  px: -0.17, py: 0.07, sc: 0.99 },
      { ang: 16,   face: 10, roll: 3,  px: -0.16, py: 0.09, sc: 0.98 },
      { ang: 14,   face: 8,  roll: 2,  px: -0.16, py: 0.11, sc: 0.97 },
      { ang: 13,   face: 6,  roll: 2,  px: -0.15, py: 0.13, sc: 0.95 },
    ]
    saveFrames('saber', await page.evaluate((p) => window.__RENDER_SABER__(p), saberPoses))

    // 2. Staff whirl (tight flat spin round center -> halted angled down-right strike)
    const staffPoses = [
      { ang: -140, tiltX: 4, face: 8,  px: 0, py: 0, sc: 0.96 },
      { ang: -155, tiltX: 5, face: 10, px: 0, py: 0, sc: 1.00 },
      { ang: -55,  tiltX: 6, face: 10, px: 0, py: 0, sc: 1.02 },
      { ang: 48,   tiltX: 6, face: 10, px: 0, py: 0, sc: 1.04 },
      { ang: 150,  tiltX: 6, face: 10, px: 0, py: 0, sc: 1.03 },
      { ang: 265,  tiltX: 5, face: 10, px: 0.04, py: 0, sc: 1.02 },
      { ang: 35,   tiltX: 5, face: 8,  px: 0.06, py: 0.02, sc: 1.02 },
      { ang: 30,   tiltX: 4, face: 8,  px: 0.05, py: 0.02, sc: 1.00 },
      { ang: 28,   tiltX: 4, face: 6,  px: 0.04, py: 0.03, sc: 0.99 },
      { ang: 26,   tiltX: 3, face: 6,  px: 0.04, py: 0.04, sc: 0.98 },
      { ang: 25,   tiltX: 3, face: 4,  px: 0.03, py: 0.05, sc: 0.97 },
      { ang: 24,   tiltX: 2, face: 4,  px: 0.02, py: 0.06, sc: 0.95 },
    ]
    saveFrames('staff', await page.evaluate((p) => window.__RENDER_STAFF__(p), staffPoses))

    // 2B. Staff downward chop (matching sword & saber cleave arc)
    const staffCleavePoses = [
      { ang: -130, face: 14, roll: -8, px: 0.04, py: -0.04, sc: 0.96 },
      { ang: -138, face: 12, roll: -6, px: 0.06, py: -0.05, sc: 1.00 },
      { ang: -148, face: 10, roll: -4, px: 0.08, py: -0.06, sc: 1.04 },
      { ang: 18,   face: 16, roll: 8,  px: -0.22, py: 0.06, sc: 1.06 },
      { ang: 30,   face: 18, roll: 10, px: -0.20, py: 0.10, sc: 1.03 },
      { ang: 25,   face: 14, roll: 8,  px: -0.20, py: 0.08, sc: 1.02 },
      { ang: 20,   face: 12, roll: 6,  px: -0.18, py: 0.07, sc: 1.00 },
      { ang: 18,   face: 10, roll: 4,  px: -0.17, py: 0.06, sc: 1.00 },
      { ang: 17,   face: 10, roll: 3,  px: -0.17, py: 0.07, sc: 0.99 },
      { ang: 16,   face: 8,  roll: 3,  px: -0.16, py: 0.09, sc: 0.98 },
      { ang: 14,   face: 6,  roll: 2,  px: -0.16, py: 0.11, sc: 0.97 },
      { ang: 13,   face: 6,  roll: 2,  px: -0.15, py: 0.13, sc: 0.95 },
    ]
    saveFrames('staff_cleave', await page.evaluate((p) => window.__RENDER_STAFF_CLEAVE__(p), staffCleavePoses))
  } finally {
    await browser?.close()
    srv.close()
  }

  fs.writeFileSync(path.join(workDir, 'all_meta.json'), JSON.stringify(metaOut), 'utf8')
  const pyTmp = path.join(os.tmpdir(), 'hkh_all6_voy_post.py')
  fs.writeFileSync(pyTmp, PYTHON_POST, 'utf8')
  const pyRes = spawnSync('python', [pyTmp, workDir, MANIFEST_PATH, FX_DIR, SCRATCH_DIR], { encoding: 'utf8' })
  if (pyRes.status !== 0) throw new Error(`Python failed: ${pyRes.stderr || pyRes.stdout}`)
  console.log(pyRes.stdout.trim())
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
