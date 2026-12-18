// High-res Chromium Canvas2D/SVG sculptor + HD-2D Bayer-dithered pixelizer
// for Item 2 (Bich Hai Ocean Wave + Explosion), Item 4 (Padded Vi Da Staff),
// Item 5 (2D Calligraphic Depth Palm + Air Shockwave + Cracked Earth), and Item 8 (Luc Dao Wheel).

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const require = createRequire(path.join(REPO_ROOT, 'package.json'))
const { chromium } = require('playwright')

const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)

const PALETTE_OCEAN = [
  [10, 32, 46],
  [16, 58, 76],
  [24, 98, 116],
  [36, 146, 154],
  [64, 198, 192],
  [124, 234, 218],
  [188, 242, 236],
  [236, 242, 242],
  [164, 72, 108],
  [222, 118, 156],
  [242, 174, 202],
  [242, 218, 228],
]

const PALETTE_GOLD_PALM = [
  [48, 22, 8],
  [88, 42, 12],
  [138, 72, 18],
  [184, 108, 26],
  [218, 148, 42],
  [238, 192, 68],
  [242, 220, 118],
  [242, 238, 194],
]

const PALETTE_CRATER = [
  [26, 18, 12],
  [54, 38, 26],
  [88, 64, 42],
  [126, 94, 62],
  [184, 116, 34],
  [234, 176, 56],
  [242, 224, 132],
  [242, 240, 206],
]

const PALETTE_FIRE_WHEEL = [
  [52, 14, 6],
  [118, 26, 10],
  [186, 52, 16],
  [228, 104, 26],
  [240, 164, 48],
  [242, 214, 96],
  [242, 238, 188],
]

function resolveChromiumExecutable() {
  try {
    const def = chromium.executablePath()
    if (def && fs.existsSync(def)) return def
  } catch { /* probe cache */ }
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

function quantizeFrame(rawRgba, w, h, palette, inkRgb, marginPx = 2, alphaCut = 88) {
  const out = new Uint8ClampedArray(w * h * 4)
  for (let y = marginPx; y < h - marginPx; y += 1) {
    for (let x = marginPx; x < w - marginPx; x += 1) {
      const idx = (y * w + x) * 4
      const a = rawRgba[idx + 3]
      if (a < 28) continue
      const bayer = BAYER_4X4[((y & 3) << 2) | (x & 3)]
      if (a < alphaCut && (a / alphaCut) <= bayer * 0.92) continue
      const r = rawRgba[idx]; const g = rawRgba[idx + 1]; const b = rawRgba[idx + 2]
      let best1 = 0; let d1 = 1e9
      let best2 = 0; let d2 = 1e9
      for (let pi = 0; pi < palette.length; pi += 1) {
        const pr = palette[pi][0]; const pg = palette[pi][1]; const pb = palette[pi][2]
        const dist = (r - pr) * (r - pr) * 0.30 + (g - pg) * (g - pg) * 0.58 + (b - pb) * (b - pb) * 0.12
        if (dist < d1) { d2 = d1; best2 = best1; d1 = dist; best1 = pi }
        else if (dist < d2) { d2 = dist; best2 = pi }
      }
      const mixRatio = d1 + d2 > 1e-4 ? d1 / (d1 + d2) : 0
      const chosen = mixRatio > bayer * 0.65 && d2 < d1 * 2.1 ? palette[best2] : palette[best1]
      out[idx] = Math.min(242, chosen[0])
      out[idx + 1] = Math.min(242, chosen[1])
      out[idx + 2] = Math.min(242, chosen[2])
      out[idx + 3] = 255
    }
  }
  // 1px dark-ink sel-out contour around opaque pixels
  const copy = new Uint8ClampedArray(out)
  for (let y = marginPx; y < h - marginPx; y += 1) {
    for (let x = marginPx; x < w - marginPx; x += 1) {
      const idx = (y * w + x) * 4
      if (copy[idx + 3] > 0) continue
      const n4 =
        (copy[((y - 1) * w + x) * 4 + 3] > 0 ? 1 : 0) +
        (copy[((y + 1) * w + x) * 4 + 3] > 0 ? 1 : 0) +
        (copy[(y * w + x - 1) * 4 + 3] > 0 ? 1 : 0) +
        (copy[(y * w + x + 1) * 4 + 3] > 0 ? 1 : 0)
      if (n4 >= 1) {
        out[idx] = inkRgb[0]; out[idx + 1] = inkRgb[1]; out[idx + 2] = inkRgb[2]; out[idx + 3] = 255
      }
    }
  }
  return out
}

const BROWSER_PAINTER_HTML = /* html */ `<!doctype html><html><body style="margin:0;background:transparent"><canvas id="c" width="512" height="512"></canvas><script>
function sampleCanvas(w, h) {
  const src = document.getElementById('c');
  const tmp = document.createElement('canvas');
  tmp.width = w; tmp.height = h;
  const tctx = tmp.getContext('2d');
  tctx.imageSmoothingEnabled = true;
  tctx.imageSmoothingQuality = 'high';
  tctx.clearRect(0, 0, w, h);
  tctx.drawImage(src, 0, 0, w, h);
  return Array.from(tctx.getImageData(0, 0, w, h).data);
}

function drawPetal(ctx, x, y, r, rot, shade = 1) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  const g = ctx.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.1, 0, 0, r * 1.2);
  g.addColorStop(0, shade > 0.6 ? '#fff0f6' : '#ffd8e8');
  g.addColorStop(0.55, '#ff8eb8');
  g.addColorStop(1, '#a8446c');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.bezierCurveTo(r * 0.9, -r * 0.65, r * 0.85, r * 0.55, 0, r);
  ctx.bezierCurveTo(-r * 0.85, r * 0.55, -r * 0.9, -r * 0.65, 0, -r);
  ctx.fill();
  ctx.strokeStyle = '#6c2444'; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.restore();
}

// 1) Traveling Song-Ming Curling Ocean Wave (+X is forward RIGHT!)
window.__DRAW_BICH_HAI_WAVE_PROJ__ = (fi, isClimax, tw, th) => {
  const c = document.getElementById('c'); const ctx = c.getContext('2d');
  const W = 512, H = 512; ctx.clearRect(0, 0, W, H);
  const phase = (fi / 8) * Math.PI * 2;
  const surge = Math.sin(phase) * 9;
  const roll = Math.cos(phase) * 7;

  // Tapered foaming ground wake tail curves smoothly without flat box corners
  const wakeGrad = ctx.createLinearGradient(34, 424, 418, 424);
  wakeGrad.addColorStop(0, 'rgba(64,198,192,0)');
  wakeGrad.addColorStop(0.25, '#186274');
  wakeGrad.addColorStop(0.75, '#40c6c0');
  wakeGrad.addColorStop(1, '#dcfaf6');
  ctx.fillStyle = wakeGrad;
  ctx.beginPath();
  ctx.moveTo(42, 434);
  ctx.bezierCurveTo(140, 412, 260, 404 + Math.sin(phase) * 5, 398 + surge * 0.4, 414);
  ctx.bezierCurveTo(422 + surge * 0.4, 422, 410 + surge * 0.4, 444, 370, 444);
  ctx.bezierCurveTo(240, 448, 120, 448, 42, 434);
  ctx.closePath(); ctx.fill();

  // Back secondary ocean swell crest
  const backG = ctx.createLinearGradient(110, 210, 300, 430);
  backG.addColorStop(0, '#44ccc4'); backG.addColorStop(0.5, '#186274'); backG.addColorStop(1, '#0b2232');
  ctx.fillStyle = backG;
  ctx.beginPath();
  ctx.moveTo(86, 430);
  ctx.bezierCurveTo(132, 326, 206, 224 + roll * 0.6, 286 + surge * 0.4, 214);
  ctx.bezierCurveTo(250, 286, 256, 368, 316, 430);
  ctx.closePath(); ctx.fill();

  // Main towering Song-Ming curling wave wall surging forward to RIGHT (+X) with clean right margin
  const topY = isClimax ? 72 : 102;
  const noseX = (isClimax ? 404 : 388) + surge * 0.7;
  const curlTipX = (isClimax ? 430 : 412) + surge * 0.7;
  const curlTipY = (isClimax ? 236 : 250) + roll;

  const waveG = ctx.createLinearGradient(120, topY, noseX, 436);
  waveG.addColorStop(0, '#9cf5e4');
  waveG.addColorStop(0.28, '#40c6c0');
  waveG.addColorStop(0.65, '#186274');
  waveG.addColorStop(1, '#0a202e');
  ctx.fillStyle = waveG;
  ctx.beginPath();
  ctx.moveTo(106, 436);
  ctx.bezierCurveTo(152, 338, 194, 174, 306 + surge * 0.3, topY + 14);
  ctx.bezierCurveTo(374 + surge * 0.5, topY - 10, curlTipX, topY + 54, curlTipX - 18, curlTipY);
  ctx.bezierCurveTo(curlTipX - 52, curlTipY - 40, 344, topY + 98, 324, 266);
  ctx.bezierCurveTo(308, 324, 330, 386, 392, 434);
  ctx.closePath(); ctx.fill();

  // Crisp turquoise inner sweep lines along hollow barrel
  for (let r = 0; r < 4; r += 1) {
    ctx.strokeStyle = r % 2 === 0 ? '#8ef2e0' : '#dcfaf6';
    ctx.lineWidth = isClimax ? 6.5 : 5;
    ctx.beginPath();
    const ox = 148 + r * 32; const oy = 420 - r * 13;
    ctx.moveTo(ox, oy);
    ctx.bezierCurveTo(ox + 30, 294 - r * 18, ox + 104 + surge * 0.4, topY + 34 + r * 20, noseX - 30 - r * 12, curlTipY - 22 + r * 11);
    ctx.stroke();
  }

  // Unified sculpted jagged Hokusai white seafoam crest crown (NO polka-dot bead gaps!)
  ctx.fillStyle = '#eefcfc';
  ctx.beginPath();
  ctx.moveTo(256, topY + 46);
  const segs = 12;
  for (let k = 0; k <= segs; k += 1) {
    const u = k / segs;
    const bx = 258 + u * (curlTipX - 252);
    const by = topY + 12 + Math.pow(u, 1.45) * (curlTipY - topY - 8);
    const out = 16 + Math.sin(u * Math.PI) * 14 + Math.sin(phase + k * 2.1) * 6;
    const ang = -1.35 + u * 2.15;
    ctx.lineTo(bx + Math.cos(ang) * out, by + Math.sin(ang) * out);
    if (u > 0.35 && k % 2 === 0) {
      // Hokusai breaking foam claw tongue reaching forward!
      ctx.lineTo(bx + Math.cos(ang + 0.15) * (out + 20), by + Math.sin(ang + 0.15) * (out + 18));
    }
  }
  for (let k = segs; k >= 0; k -= 1) {
    const u = k / segs;
    const bx = 258 + u * (curlTipX - 266);
    const by = topY + 26 + Math.pow(u, 1.45) * (curlTipY - topY - 12);
    ctx.lineTo(bx - 6, by + 6);
  }
  ctx.closePath(); ctx.fill();

  // Inner aqua foam highlight shadow band
  ctx.strokeStyle = '#9cf5e4'; ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(266, topY + 28);
  ctx.quadraticCurveTo(352, topY + 22, curlTipX - 24, curlTipY - 12);
  ctx.stroke();

  // Trailing sea spray droplets
  for (let d = 0; d < (isClimax ? 12 : 8); d += 1) {
    const ang = ((d + fi * 0.7) % 9) / 9;
    const dx = Math.min(476, curlTipX - 10 + Math.cos(ang * 2.0 - 0.6) * (20 + d * 2.4));
    const dy = curlTipY + 10 + Math.sin(ang * 2.5 - 0.8) * 34;
    ctx.fillStyle = d % 2 === 0 ? '#eefcfc' : '#7ee8dc';
    ctx.beginPath(); ctx.arc(dx, dy, 5 + (d % 3) * 2.2, 0, Math.PI * 2); ctx.fill();
  }

  // Peach blossom petals on Climax 3rd tidal surge
  if (isClimax) {
    const pSpots = [[240, 210], [315, 130], [385, 165], [355, 290], [285, 345], [435, 270], [190, 315]];
    pSpots.forEach(([px, py], idx) => {
      const wobble = Math.sin(phase + idx * 1.3) * 14;
      drawPetal(ctx, px + wobble * 0.6, py + Math.cos(phase + idx) * 10, 14 + (idx % 2) * 4, phase * 0.5 + idx);
    });
  }
  return sampleCanvas(tw, th);
};

// 2) Erupting Ocean Water Column Explosion (Enemy Contact / Blossom Climax)
window.__DRAW_BICH_HAI_EXPLODE__ = (fi, isBlossom, tw, th) => {
  const c = document.getElementById('c'); const ctx = c.getContext('2d');
  const W = 512, H = 512; ctx.clearRect(0, 0, W, H);
  const t = fi / 7;
  const fade = fi <= 4 ? 1.0 : Math.max(0.18, 1 - (fi - 4) * 0.26);
  ctx.globalAlpha = fade;
  const colHeight = fi === 0 ? 150 : fi === 1 ? 290 : fi <= 4 ? 360 - (fi - 2) * 15 : 270 - (fi - 4) * 38;
  const spread = 85 + Math.pow(t, 0.55) * (isBlossom ? 148 : 122);
  const baseY = 428;

  // Base violent radial seafoam splash ring
  const baseG = ctx.createRadialGradient(256, baseY, 18, 256, baseY, spread);
  baseG.addColorStop(0, '#d8fcf8'); baseG.addColorStop(0.55, '#34b8b2'); baseG.addColorStop(1, '#0b2434');
  ctx.fillStyle = baseG;
  ctx.beginPath(); ctx.ellipse(256, baseY, spread, 34 + t * 14, 0, 0, Math.PI * 2); ctx.fill();

  // Central erupting ocean geyser pillar + flanking curling plumes
  const plumes = [
    { dx: 0, hMul: 1.0, w: 68, tilt: 0 },
    { dx: -spread * 0.48, hMul: 0.72, w: 50, tilt: -0.42 },
    { dx: spread * 0.48, hMul: 0.72, w: 50, tilt: 0.42 },
  ];
  plumes.forEach((p, idx) => {
    const px = 256 + p.dx * (0.4 + 0.6 * Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.5));
    const topY = baseY - colHeight * p.hMul;
    const pg = ctx.createLinearGradient(px, topY, px, baseY);
    pg.addColorStop(0, '#eefcfc');
    pg.addColorStop(0.32, '#5adcd4');
    pg.addColorStop(0.75, '#186a7c');
    pg.addColorStop(1, '#0c2a3a');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.moveTo(px - p.w * 0.75, baseY);
    ctx.bezierCurveTo(px - p.w * 0.4, baseY - colHeight * p.hMul * 0.45, px + p.tilt * 75 - p.w * 0.55, topY + 24, px + p.tilt * 110, topY);
    ctx.bezierCurveTo(px + p.tilt * 75 + p.w * 0.55, topY + 24, px + p.w * 0.4, baseY - colHeight * p.hMul * 0.45, px + p.w * 0.75, baseY);
    ctx.closePath(); ctx.fill();

    // Crown foam puffs at tip of each water plume
    const capX = px + p.tilt * 110;
    for (let k = -2; k <= 2; k += 1) {
      ctx.fillStyle = Math.abs(k) < 2 ? '#eefcfc' : '#8ef2e0';
      ctx.beginPath(); ctx.arc(capX + k * 14, topY + Math.abs(k) * 8, p.w * 0.34 - Math.abs(k) * 3, 0, Math.PI * 2); ctx.fill();
    }
  });

  // Arcing sea droplets
  const dropN = isBlossom ? 18 : 14;
  for (let d = 0; d < dropN; d += 1) {
    const frac = (d + 0.5) / dropN;
    const ang = -Math.PI * 0.92 + frac * Math.PI * 0.84;
    const dist = 120 + (0.35 + t * 0.85) * 145;
    const dx = 256 + Math.cos(ang) * dist;
    const dy = baseY - 60 + Math.sin(ang) * dist * 0.88 + t * t * 90;
    if (isBlossom && d % 2 === 0) {
      drawPetal(ctx, dx, dy, 13 + (d % 3) * 3, ang + t * 2.4);
    } else {
      ctx.fillStyle = d % 2 === 0 ? '#eefcfc' : '#6ae0d6';
      ctx.beginPath(); ctx.arc(dx, dy, 7 + (d % 3) * 2.5, 0, Math.PI * 2); ctx.fill();
    }
  }
  return sampleCanvas(tw, th);
};

// 3) Ground Tide / Blossom Foam Ring (ground_flat)
window.__DRAW_BICH_HAI_GROUND_RING__ = (fi, isBlossom, tw, th) => {
  const c = document.getElementById('c'); const ctx = c.getContext('2d');
  const W = 512, H = 512; ctx.clearRect(0, 0, W, H);
  const t = fi / 7;
  const fade = fi <= 4 ? 1.0 : Math.max(0.15, 1 - (fi - 4) * 0.28);
  ctx.globalAlpha = fade;
  const rOut = 88 + Math.pow(t, 0.58) * 142;
  const rIn = rOut * 0.54;
  ctx.strokeStyle = '#186a7c'; ctx.lineWidth = 34 * (1 - t * 0.35);
  ctx.beginPath(); ctx.arc(256, 256, rOut - 10, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#62ded4'; ctx.lineWidth = 18 * (1 - t * 0.3);
  ctx.beginPath(); ctx.arc(256, 256, rOut - 6, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#eefcfc'; ctx.lineWidth = 10 * (1 - t * 0.3);
  ctx.beginPath(); ctx.arc(256, 256, rOut - 2, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#9cf5e4'; ctx.lineWidth = 10 * (1 - t * 0.4);
  ctx.beginPath(); ctx.arc(256, 256, rIn, 0, Math.PI * 2); ctx.stroke();
  if (isBlossom) {
    for (let k = 0; k < 10; k += 1) {
      const a = (k / 10) * Math.PI * 2 + t * 0.6;
      const pr = rIn * 0.72 + (k % 2) * (rOut - rIn) * 0.7;
      drawPetal(ctx, 256 + Math.cos(a) * pr, 256 + Math.sin(a) * pr, 15, a + t * 2);
    }
  }
  return sampleCanvas(tw, th);
};

// 4) Vi Da Vertical Shaolin Staff (generous >= 14% top/bottom transparent margins -> zero clipping)
window.__DRAW_VI_DA_STAFF__ = (fi, tw, th) => {
  const c = document.getElementById('c'); const ctx = c.getContext('2d');
  const W = 512, H = 512; ctx.clearRect(0, 0, W, H);
  // Staff sits strictly within y=[68..424] inside [0..512] -> ~13.3% top margin & 17.2% bottom margin!
  const dropProg = fi === 0 ? 0.0 : fi === 1 ? 0.08 : fi === 2 ? 0.42 : fi === 3 ? 0.82 : 1.0;
  const fade = fi <= 4 ? 1.0 : Math.max(0.18, 1 - (fi - 4) * 0.25);
  ctx.globalAlpha = fade;
  const botY = 230 + dropProg * 168; // max = 398 (< 424 even with shock flare!)
  const topY = botY - 196;

  // Plunge wind streak aura behind descending shaft
  if (fi >= 2 && fi <= 5) {
    const sg = ctx.createLinearGradient(256, Math.max(54, topY - 40), 256, botY + 10);
    sg.addColorStop(0, 'rgba(242,216,120,0)');
    sg.addColorStop(0.5, '#f2bd44');
    sg.addColorStop(1, '#fff2bc');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(222, Math.max(54, topY - 26));
    ctx.lineTo(290, Math.max(54, topY - 26));
    ctx.lineTo(274, botY + 6);
    ctx.lineTo(238, botY + 6);
    ctx.closePath(); ctx.fill();
  }

  // Sculpted cylindrical ironwood Shaolin Bo staff + gilded copper ferrules
  const shaftG = ctx.createLinearGradient(236, 0, 276, 0);
  shaftG.addColorStop(0, '#3a1b08');
  shaftG.addColorStop(0.32, '#9c5a2a');
  shaftG.addColorStop(0.55, '#c87e42');
  shaftG.addColorStop(1, '#4c260e');
  ctx.fillStyle = shaftG;
  ctx.strokeStyle = '#241006'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.roundRect(241, topY, 30, 196, 8); ctx.fill(); ctx.stroke();

  const goldBand = (gy, gh) => {
    const gg = ctx.createLinearGradient(232, 0, 280, 0);
    gg.addColorStop(0, '#78440e'); gg.addColorStop(0.38, '#f8d262'); gg.addColorStop(0.6, '#fff4c8'); gg.addColorStop(1, '#844e12');
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.roundRect(236, gy, 40, gh, 5); ctx.fill(); ctx.stroke();
  };
  goldBand(topY, 30);
  goldBand(topY + 86, 16);
  goldBand(botY - 30, 30);

  // Ground ferrule impact starburst + compact horizontal ring kept cleanly inside y <= 438
  if (fi === 4 || fi === 5) {
    const rx = fi === 4 ? 140 : 162; const ry = 36;
    ctx.strokeStyle = '#f8d262'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.ellipse(256, botY, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#fff4c8'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(256, botY, rx * 0.72, ry * 0.68, 0, 0, Math.PI * 2); ctx.stroke();
    // 4-point diamond impact star
    ctx.fillStyle = '#fff4c8';
    ctx.beginPath();
    ctx.moveTo(256, botY - 52); ctx.lineTo(270, botY - 12); ctx.lineTo(324, botY); ctx.lineTo(270, botY + 12);
    ctx.lineTo(256, botY + 52); ctx.lineTo(242, botY + 12); ctx.lineTo(188, botY); ctx.lineTo(242, botY - 12);
    ctx.closePath(); ctx.fill();
  }
  return sampleCanvas(tw, th);
};

// 5a) High-Craft 2D Calligraphic Chiaroscuro Golden Buddha Palm (Fingertips UP -Y!)
window.__DRAW_CALLIGRAPHIC_PALM__ = (fi, tw, th) => {
  const c = document.getElementById('c'); const ctx = c.getContext('2d');
  const W = 512, H = 512; ctx.clearRect(0, 0, W, H);
  // 2-beat cadence: F0..F2 = Gather swirl strokes -> F3..F5 = Volume plunge -> F6..F7 = Touchdown seal flare
  const isGather = fi <= 2;
  const gatherU = fi <= 2 ? fi / 2 : 1.0;
  const scale = isGather ? (0.76 + 0.24 * gatherU) : fi <= 5 ? 1.0 : 1.04;
  const fade = fi === 7 ? 0.58 : fi === 0 ? 0.78 : 1.0;
  ctx.globalAlpha = fade;

  ctx.save();
  ctx.translate(256, 286);
  ctx.scale(scale, scale);

  // Beat 1 (F0..F2): Swirling golden calligraphic brush spirals condensing inward!
  if (isGather) {
    for (let arm = 0; arm < 5; arm += 1) {
      const a0 = (arm / 5) * Math.PI * 2 + fi * 0.55;
      const rOuter = 205 - gatherU * 75;
      const rInner = 64;
      ctx.strokeStyle = arm % 2 === 0 ? '#ffe482' : '#f2aa32';
      ctx.lineWidth = 10 - gatherU * 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let s = 0; s <= 12; s += 1) {
        const u = s / 12;
        const r = rOuter + (rInner - rOuter) * u;
        const a = a0 + u * 1.45;
        if (s === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r - 28);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r - 28);
      }
      ctx.stroke();
    }
  } else if (fi <= 5) {
    // Beat 2 Plunge: detached tapered air-slipstream streaks flanking outer edges & behind wrist (zero fingernail bars!)
    const pu = (fi - 3) / 2;
    const streaks = [
      [-158, -112 + pu * 14, -166, -210 + pu * 18, 8.5],
      [-114, 18 + pu * 10, -126, -112 + pu * 14, 6.5],
      [134, -96 + pu * 12, 144, -196 + pu * 16, 8.0],
      [112, 46 + pu * 10, 124, -76 + pu * 12, 6.5],
      [-64, 108 + pu * 8, -76, 18 + pu * 10, 5.5],
      [68, 104 + pu * 8, 82, 16 + pu * 10, 5.5],
    ];
    streaks.forEach(([x0, y0, x1, y1, lw], si) => {
      ctx.save();
      ctx.globalAlpha = fade * (0.72 - (si % 2) * 0.16);
      const sg = ctx.createLinearGradient(x0, y0, x1, y1);
      sg.addColorStop(0, si % 2 === 0 ? '#fff2b0' : '#f7ba3e');
      sg.addColorStop(1, 'rgba(242,170,50,0)');
      ctx.strokeStyle = sg;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo((x0 + x1) * 0.52, (y0 + y1) * 0.5, x1, y1);
      ctx.stroke();
      ctx.restore();
    });
  }

  // Sculpted 3D-shaded 2D Palm core (rounded tapered fingertips + anatomical palm mounds)
  const drawLimb = (x0, y0, x1, y1, w0, w1, rimFlip = 1) => {
    const ang = Math.atan2(y1 - y0, x1 - x0);
    const len = Math.hypot(x1 - x0, y1 - y0);
    ctx.save(); ctx.translate(x0, y0); ctx.rotate(ang);
    const g = ctx.createLinearGradient(0, -w0, 0, w0);
    g.addColorStop(0, rimFlip > 0 ? '#ffe898' : '#74340a');
    g.addColorStop(0.35, '#eec04a');
    g.addColorStop(0.7, '#ba6818');
    g.addColorStop(1, rimFlip > 0 ? '#5c2406' : '#ffe898');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#261004'; ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.moveTo(0, -w0);
    ctx.quadraticCurveTo(len * 0.68, -(w0 * 0.3 + w1 * 0.72), len - w1 * 0.35, -w1 * 0.88);
    ctx.arc(len - w1 * 0.35, 0, w1 * 0.88, -Math.PI / 2, Math.PI / 2);
    ctx.quadraticCurveTo(len * 0.68, w0 * 0.3 + w1 * 0.72, 0, w0);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // Subtle phalanx creases + golden knuckle specular highlight
    ctx.strokeStyle = '#7c380b'; ctx.lineWidth = 2.2;
    [0.36, 0.66].forEach((u) => {
      const rx = len * u; const rw = w0 + (w1 - w0) * u;
      ctx.beginPath(); ctx.moveTo(rx, -rw * 0.54); ctx.lineTo(rx, rw * 0.54); ctx.stroke();
    });
    ctx.strokeStyle = '#fff2c2'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(len * 0.14, -w0 * 0.38); ctx.lineTo(len * 0.82, -w1 * 0.32); ctx.stroke();
    ctx.restore();
  };

  // Opposable sculpted Thumb (pointing forward-left)
  drawLimb(-52, 46, -138, -46, 22, 13, 1);
  // Index, Middle, Ring, Pinky — graceful Bodhisattva fan pointing upward (-Y!)
  drawLimb(-54, -22, -74, -184, 16.2, 9.6, 1);
  drawLimb(-14, -34, -10, -214, 17.2, 10.2, 1);
  drawLimb(28, -26, 52, -190, 15.8, 9.4, 1);
  drawLimb(66, -4, 110, -136, 14.0, 8.2, 1);

  // Palm Base (Sculpted thenar & hypothenar mounds + wrist cuff)
  const pGrad = ctx.createRadialGradient(-18, -4, 14, 4, 22, 115);
  pGrad.addColorStop(0, '#fff2c4');
  pGrad.addColorStop(0.26, '#f6ca54');
  pGrad.addColorStop(0.58, '#c8761a');
  pGrad.addColorStop(0.88, '#803c0a');
  pGrad.addColorStop(1, '#4c1e04');
  ctx.fillStyle = pGrad;
  ctx.strokeStyle = '#261004'; ctx.lineWidth = 4.8;
  ctx.beginPath();
  ctx.moveTo(-74, -22);
  ctx.bezierCurveTo(-92, 14, -84, 88, -50, 116);
  ctx.quadraticCurveTo(6, 134, 60, 114);
  ctx.bezierCurveTo(96, 86, 98, 16, 78, -14);
  ctx.quadraticCurveTo(4, -52, -74, -22);
  ctx.closePath(); ctx.fill(); ctx.stroke();

  // Sculpted dark chiaroscuro crescent along hypothenar & palm hollow crease
  ctx.strokeStyle = '#642c08'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(10, 42, 46, -2.6, -0.3); ctx.stroke();
  ctx.beginPath(); ctx.arc(-28, 36, 36, 0.2, 1.8); ctx.stroke();

  // Luminous sculpted inner-palm Van Tu seal with dark bronze inset bevel so it reads razor-sharp
  ctx.save(); ctx.translate(2, 34);
  const vs = 29; const vt = 6.2;
  ctx.fillStyle = '#4e2006';
  ctx.beginPath(); ctx.arc(0, 0, 42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = fi >= 6 ? '#fff8d8' : '#ffe68e';
  ctx.beginPath();
  ctx.rect(-vt, -vs, vt * 2, vs * 2);
  ctx.rect(-vs, -vt, vs * 2, vt * 2);
  ctx.rect(-vs, -vs, vs, vt * 2);
  ctx.rect(0, vs - vt * 2, vs, vt * 2);
  ctx.rect(vs - vt * 2, -vs, vt * 2, vs);
  ctx.rect(-vs, 0, vt * 2, vs);
  ctx.fill();
  ctx.restore();

  if (fi >= 6) {
    ctx.strokeStyle = '#fff4bc'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(2, 34, 48 + (fi - 6) * 18, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
  return sampleCanvas(tw, th);
};

// 5b) Outward Air Shockwave Ring (ground_flat strictly on Touchdown!)
window.__DRAW_AIR_SHOCKWAVE__ = (fi, tw, th) => {
  const c = document.getElementById('c'); const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);
  const t = fi / 7;
  const fade = fi <= 3 ? 1.0 : Math.max(0.14, 1 - (fi - 3) * 0.22);
  ctx.globalAlpha = fade;
  const rOut = 64 + Math.pow(t, 0.52) * 158;
  // Bright ivory-gold air pressure shock rim
  ctx.strokeStyle = '#d49a38'; ctx.lineWidth = 24 * (1 - t * 0.48);
  ctx.beginPath(); ctx.arc(256, 256, rOut, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#fff4c8'; ctx.lineWidth = 12 * (1 - t * 0.45);
  ctx.beginPath(); ctx.arc(256, 256, rOut + 4, 0, Math.PI * 2); ctx.stroke();
  // 16 sharp outward sonic air streaks
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2 + (i % 2) * 0.08;
    const r0 = Math.max(24, rOut - 48); const r1 = rOut + 22;
    ctx.strokeStyle = i % 2 === 0 ? '#fff4c8' : '#e6b248';
    ctx.lineWidth = i % 2 === 0 ? 5.5 : 3.5;
    ctx.beginPath(); ctx.moveTo(256 + Math.cos(a) * r0, 256 + Math.sin(a) * r0);
    ctx.lineTo(256 + Math.cos(a) * r1, 256 + Math.sin(a) * r1); ctx.stroke();
  }
  return sampleCanvas(tw, th);
};

// 5c) Ground Fractured Earth & Gilded Fissure Cracks (Dai Luc / Ban Nhuoc Touchdown!)
window.__DRAW_CRACKED_EARTH_CRATER__ = (fi, isGrand, tw, th) => {
  const c = document.getElementById('c'); const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);
  const t = fi / 7;
  const fade = fi <= 4 ? 1.0 : Math.max(0.20, 1 - (fi - 4) * 0.25);
  ctx.globalAlpha = fade;
  const maxR = (isGrand ? 210 : 185) * (fi === 0 ? 0.85 : 1.0);
  // Central recessed dark earth basin
  const bg = ctx.createRadialGradient(256, 256, 12, 256, 256, maxR * 0.72);
  bg.addColorStop(0, '#5a3a22'); bg.addColorStop(0.5, '#2b1b11'); bg.addColorStop(1, 'rgba(26,18,12,0)');
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(256, 256, maxR * 0.72, 0, Math.PI * 2); ctx.fill();

  const branches = isGrand ? 13 : 9;
  for (let b = 0; b < branches; b += 1) {
    const baseA = (b / branches) * Math.PI * 2 + 0.18;
    const len = maxR * (0.72 + (b % 3) * 0.12);
    const pts = [[256 + Math.cos(baseA) * 16, 256 + Math.sin(baseA) * 16]];
    for (let s = 1; s <= 5; s += 1) {
      const u = s / 5;
      const jag = Math.sin(b * 3.7 + s * 2.9) * (isGrand ? 18 : 14);
      const a = baseA + jag * 0.012;
      pts.push([256 + Math.cos(a) * len * u, 256 + Math.sin(a) * len * u]);
    }
    // Outer dark fractured stone trench
    ctx.strokeStyle = '#1c120c'; ctx.lineWidth = isGrand ? 14 : 11; ctx.lineCap = 'round'; ctx.lineJoin = 'miter';
    ctx.beginPath(); pts.forEach(([px, py], i) => i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)); ctx.stroke();
    // Molten golden qi glowing up from inside fissure!
    ctx.strokeStyle = fi <= 2 ? '#ffe484' : '#dc9428'; ctx.lineWidth = isGrand ? 5.5 : 4.2;
    ctx.beginPath(); pts.forEach(([px, py], i) => i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)); ctx.stroke();
    // Sub-fork crack
    if (b % 2 === 0) {
      const mp = pts[2]; const fa = baseA + (b % 4 === 0 ? 0.42 : -0.42);
      ctx.strokeStyle = '#1c120c'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(mp[0], mp[1]); ctx.lineTo(mp[0] + Math.cos(fa) * 58, mp[1] + Math.sin(fa) * 58); ctx.stroke();
      ctx.strokeStyle = '#f2b840'; ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.moveTo(mp[0], mp[1]); ctx.lineTo(mp[0] + Math.cos(fa) * 52, mp[1] + Math.sin(fa) * 52); ctx.stroke();
    }
  }
  // Subtle concentric fractured slab arc + upturned rubble chips
  ctx.strokeStyle = '#6c4c30'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(256, 256, maxR * 0.42, 0.2, 2.3); ctx.stroke();
  ctx.beginPath(); ctx.arc(256, 256, maxR * 0.42, 3.1, 5.6); ctx.stroke();
  return sampleCanvas(tw, th);
};

// 6) Tam Gioi Luc Dao Luan Hoi (Six-Path Samsara Convergence Wheel)
window.__DRAW_LUC_DAO_WHEEL__ = (fi, tw, th) => {
  const c = document.getElementById('c'); const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);
  const t = fi / 7;
  const fade = fi <= 3 ? 1.0 : Math.max(0.16, 1 - (fi - 3) * 0.25);
  ctx.globalAlpha = fade;
  const rad = 112 + Math.pow(t, 0.48) * 102;
  const rot = t * 0.45;
  // Blazing vermilion-gold outer wheel rim
  ctx.strokeStyle = '#c83412'; ctx.lineWidth = 26 * (1 - t * 0.4);
  ctx.beginPath(); ctx.arc(256, 256, rad, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#ffd254'; ctx.lineWidth = 10 * (1 - t * 0.35);
  ctx.beginPath(); ctx.arc(256, 256, rad, 0, Math.PI * 2); ctx.stroke();
  // 6 Samsara Gate spokes + hexagonal nodes
  for (let k = 0; k < 6; k += 1) {
    const a = rot + (k * Math.PI) / 3;
    const gx = 256 + Math.cos(a) * rad; const gy = 256 + Math.sin(a) * rad;
    ctx.strokeStyle = '#e86e1c'; ctx.lineWidth = 14 * (1 - t * 0.4);
    ctx.beginPath(); ctx.moveTo(256, 256); ctx.lineTo(gx, gy); ctx.stroke();
    ctx.strokeStyle = '#fff0b2'; ctx.lineWidth = 5 * (1 - t * 0.4);
    ctx.beginPath(); ctx.moveTo(256, 256); ctx.lineTo(gx, gy); ctx.stroke();
    ctx.fillStyle = '#fff0b2'; ctx.strokeStyle = '#7c1a08'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(gx, gy, 20 * (1 - t * 0.3), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.fillStyle = '#fff4c4'; ctx.beginPath(); ctx.arc(256, 256, 28 * (1 - t * 0.25), 0, Math.PI * 2); ctx.fill();
  return sampleCanvas(tw, th);
};
</script></body></html>`

export async function renderCanvas2dPolishSheets() {
  const executablePath = resolveChromiumExecutable()
  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox'] })
  try {
    const page = await browser.newPage({ viewport: { width: 512, height: 512 } })
    await page.setContent(BROWSER_PAINTER_HTML, { waitUntil: 'load' })
    const jobs = [
      { id: 'combat/gh-bich-hai-wave-proj', name: 'Bich Hai Traveling Ocean Wave', sheet: 'gh_bich_hai_wave_proj.webp', w: 160, h: 128, loop: true, pivot: [80, 92], pal: PALETTE_OCEAN, ink: [7, 24, 36], fn: '__DRAW_BICH_HAI_WAVE_PROJ__', arg: false },
      { id: 'combat/gh-bich-hai-3rd-wave-proj', name: 'Bich Hai Blossom Tsunami Wave', sheet: 'gh_bich_hai_3rd_wave_proj.webp', w: 192, h: 144, loop: true, pivot: [96, 108], pal: PALETTE_OCEAN, ink: [7, 24, 36], fn: '__DRAW_BICH_HAI_WAVE_PROJ__', arg: true },
      { id: 'combat/gh-bich-hai-wave-explode', name: 'Bich Hai Ocean Column Explosion', sheet: 'gh_bich_hai_wave_explode.webp', w: 160, h: 160, loop: false, pivot: [80, 134], pal: PALETTE_OCEAN, ink: [7, 24, 36], fn: '__DRAW_BICH_HAI_EXPLODE__', arg: false },
      { id: 'combat/gh-bich-hai-blossom-crest', name: 'Bich Hai Blossom Eruption', sheet: 'gh_bich_hai_blossom_crest.webp', w: 168, h: 144, loop: false, pivot: [84, 120], pal: PALETTE_OCEAN, ink: [7, 24, 36], fn: '__DRAW_BICH_HAI_EXPLODE__', arg: true },
      { id: 'combat/gh-bich-hai-tide', name: 'Bich Hai Ground Ocean Ripple', sheet: 'gh_bich_hai_tide.webp', w: 144, h: 144, loop: false, pivot: [72, 72], pal: PALETTE_OCEAN, ink: [7, 24, 36], fn: '__DRAW_BICH_HAI_GROUND_RING__', arg: false },
      { id: 'combat/gh-bich-hai-blossom-tide', name: 'Bich Hai Climax Blossom Ripple', sheet: 'gh_bich_hai_blossom_tide.webp', w: 168, h: 168, loop: false, pivot: [84, 84], pal: PALETTE_OCEAN, ink: [7, 24, 36], fn: '__DRAW_BICH_HAI_GROUND_RING__', arg: true },
      { id: 'combat/tl-dai-luc-sky-palm', name: 'Thieu Lam Calligraphic Depth Sky Palm', sheet: 'tl_dai_luc_sky_palm.webp', w: 160, h: 160, loop: false, pivot: [80, 88], pal: PALETTE_GOLD_PALM, ink: [38, 16, 4], fn: '__DRAW_CALLIGRAPHIC_PALM__', arg: null },
      { id: 'combat/tl-palm-air-shockwave', name: 'Thieu Lam Palm Air Shockwave Ring', sheet: 'tl_palm_air_shockwave.webp', w: 160, h: 160, loop: false, pivot: [80, 80], pal: PALETTE_GOLD_PALM, ink: [64, 34, 12], fn: '__DRAW_AIR_SHOCKWAVE__', arg: null },
      { id: 'combat/tl-dai-luc-ground-crater', name: 'Thieu Lam Cracked Earth Palm Crater', sheet: 'tl_dai_luc_ground_crater.webp', w: 160, h: 160, loop: false, pivot: [80, 80], pal: PALETTE_CRATER, ink: [24, 16, 10], fn: '__DRAW_CRACKED_EARTH_CRATER__', arg: false },
      { id: 'combat/tl-sky-buddha-crater', name: 'Thieu Lam Grand Shatter Palm Crater', sheet: 'tl_sky_buddha_crater.webp', w: 160, h: 160, loop: false, pivot: [80, 80], pal: PALETTE_CRATER, ink: [24, 16, 10], fn: '__DRAW_CRACKED_EARTH_CRATER__', arg: true },
      { id: 'combat/tl-tam-gioi-detonate-ring', name: 'Thieu Lam Luc Dao Luan Hoi Samsara Ring', sheet: 'tl_tam_gioi_detonate_ring.webp', w: 160, h: 160, loop: false, pivot: [80, 80], pal: PALETTE_FIRE_WHEEL, ink: [42, 12, 6], fn: '__DRAW_LUC_DAO_WHEEL__', arg: null },
    ]
    const out = []
    for (const j of jobs) {
      const frames = []
      const margin = j.id === 'combat/tl-staff-vi-da' ? 8 : 2
      for (let fi = 0; fi < 8; fi += 1) {
        const raw = await page.evaluate(({ fn, fi: f, arg, w, h }) => {
          return arg === null ? window[fn](f, w, h) : window[fn](f, arg, w, h)
        }, { fn: j.fn, fi, arg: j.arg, w: j.w, h: j.h })
        frames.push(quantizeFrame(new Uint8ClampedArray(raw), j.w, j.h, j.pal, j.ink, margin, 76))
      }
      out.push({ id: j.id, name: j.name, sheet: j.sheet, w: j.w, h: j.h, frames, loop: j.loop, pivot: j.pivot })
    }
    return out
  } finally {
    await browser.close()
  }
}
