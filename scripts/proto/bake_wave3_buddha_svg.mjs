#!/usr/bin/env node
// Renders museum-grade 512x512 Song-Ming Ink-and-Gold Temple Dharma Buddha illustrations
// via headless Chromium HTML5 SVG/Canvas2D and quantizes them into crisp 128x128 8F HD-2D pixel flipbooks:
//   - combat/tl-tam-gioi-buddha-phantom  (crimson-gold fiery mandorla + solemn Dharma seal)
//   - combat/tl-ban-nhuoc-buddha-press   (golden lotus mandorla + pressing Dharma palm)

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

// Curated 16-tone Song-Ming Gilt-Bronze & Vermilion-Gold pixel palette (capped <= 242 for bloom restraint).
const PALETTE_GOLD = [
  [36, 18, 8],
  [64, 32, 12],
  [98, 52, 18],
  [136, 76, 22],
  [172, 104, 28],
  [204, 138, 42],
  [228, 174, 64],
  [240, 206, 106],
  [242, 228, 162],
  [242, 238, 198],
]

const PALETTE_CRIMSON_GOLD = [
  ...PALETTE_GOLD,
  [78, 18, 10],
  [128, 28, 14],
  [178, 48, 20],
  [218, 84, 28],
  [236, 128, 40],
]

function resolveChromiumExecutable() {
  try {
    const def = chromium.executablePath()
    if (def && fs.existsSync(def)) return def
  } catch {
    // scan local ms-playwright cache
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

function buildBuddhaSvg(mode, frameIdx) {
  const isTamGioi = mode === 'tam_gioi'
  const riseY = frameIdx === 0 ? 18 : frameIdx === 1 ? 4 : 0
  const breathY = Math.sin(frameIdx * 0.85) * 3.5
  const pressShiftY = isTamGioi ? 0 : (frameIdx === 0 ? -12 : frameIdx === 1 ? 2 : frameIdx <= 4 ? 10 + (frameIdx - 2) * 3 : 12)
  const pressScale = isTamGioi ? 1 : (frameIdx === 0 ? 0.92 : frameIdx === 1 ? 1.02 : frameIdx <= 4 ? 1.08 : 1.02)
  const haloRot = frameIdx * (isTamGioi ? 2.4 : 1.8)
  const urnaPulse = 0.85 + 0.15 * Math.sin(frameIdx * 1.1)

  const hCx = 256
  const hCy = 178 + riseY + breathY

  // 16 graceful Song-Ming flowing flame wisps seated smoothly behind the lotus mandorla
  let outerFlames = ''
  const flameCount = 16
  for (let i = 0; i < flameCount; i += 1) {
    const deg = (i * 360) / flameCount + haloRot
    const len = (i % 2 === 0 ? 38 : 24) + Math.sin(frameIdx * 1.3 + i * 1.7) * 3.5
    const baseR = 108
    const w = i % 2 === 0 ? 12.5 : 9.0
    const sway = (i % 2 === 0 ? 1 : -1) * (10 + Math.sin(frameIdx + i) * 2.5)
    outerFlames += `<g transform="translate(${hCx},${hCy}) rotate(${deg.toFixed(1)})">
      <path d="M ${-w} ${-baseR} C ${-w * 0.85} ${-baseR - len * 0.42} ${sway * 0.85 - 3} ${-baseR - len * 0.74} ${sway * 0.3} ${-baseR - len}
               C ${w * 0.5 + sway * 0.32} ${-baseR - len * 0.66} ${w * 0.9} ${-baseR - len * 0.36} ${w} ${-baseR} Z"
        fill="url(#haloFlameGrad)" stroke="${isTamGioi ? '#6e1c0a' : '#7a3c0e'}" stroke-width="1.8" stroke-linejoin="round" opacity="0.92"/>
      <path d="M ${-w * 0.38} ${-baseR - 3} Q ${sway * 0.45} ${-baseR - len * 0.48} ${sway * 0.2} ${-baseR - len * 0.78} Q ${w * 0.35} ${-baseR - len * 0.48} ${w * 0.38} ${-baseR - 3} Z"
        fill="url(#haloCoreGrad)" opacity="0.92"/>
    </g>`
  }

  // 24 sculpted overlapping golden lotus petals inside the mandorla
  let lotusPetals = ''
  const petalCount = 24
  for (let i = 0; i < petalCount; i += 1) {
    const deg = (i * 360) / petalCount - haloRot * 0.4
    lotusPetals += `<g transform="translate(${hCx},${hCy}) rotate(${deg.toFixed(1)})">
      <path d="M -11 -90 Q -12 -114 0 -126 Q 12 -114 11 -90 Z"
        fill="url(#lotusGrad)" stroke="#3c1b0a" stroke-width="2.2"/>
      <line x1="0" y1="-93" x2="0" y2="-119" stroke="#6a3610" stroke-width="1.6" opacity="0.7"/>
    </g>`
  }

  // 16 delicate inner dharma rays
  let dharmaRays = ''
  for (let i = 0; i < 16; i += 1) {
    const deg = (i * 360) / 16 + haloRot * 0.3
    dharmaRays += `<line x1="${hCx}" y1="${hCy - 56}" x2="${hCx}" y2="${hCy - 86}"
      transform="rotate(${deg.toFixed(1)} ${hCx} ${hCy})"
      stroke="#ffe38a" stroke-width="${i % 2 === 0 ? 3.0 : 1.8}" opacity="0.65"/>`
  }

  // Sculpted classical spiral-curl ushnisha hair bumps (3 tiers around cranial dome + topknot)
  const curls = [
    // Topknot (ushnisha) curls
    [256, 86, 9], [243, 92, 8.5], [269, 92, 8.5], [233, 102, 8], [256, 99, 8.5], [279, 102, 8],
    // Upper crown tier
    [220, 114, 9], [236, 111, 9], [256, 110, 9.2], [276, 111, 9], [292, 114, 9],
    // Hairline framing tier
    [209, 128, 8.8], [222, 124, 8.6], [238, 122, 8.5], [256, 121, 8.5], [274, 122, 8.5], [290, 124, 8.6], [303, 128, 8.8],
    // Side temples
    [204, 142, 8], [308, 142, 8],
  ]
  const curlMarkup = curls.map(([cx, cy, r]) => `
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#hairCurlGrad)" stroke="#241106" stroke-width="2.2"/>
    <path d="M ${cx - r * 0.45} ${cy - r * 0.25} A ${r * 0.48} ${r * 0.48} 0 1 1 ${cx + r * 0.35} ${cy + r * 0.35}"
      fill="none" stroke="#e2a642" stroke-width="1.8" stroke-linecap="round" opacity="0.72"/>
  `).join('')

  // Gilded monastic prayer beads (mala) draping cleanly along the collar
  const beadPts = [
    [214, 240], [224, 253], [237, 263], [256, 267], [275, 263], [288, 253], [298, 240],
  ]
  const malaMarkup = beadPts.map(([bx, by]) => `
    <circle cx="${bx}" cy="${by}" r="7.5" fill="url(#beadGrad)" stroke="#2c1406" stroke-width="2.2"/>
    <circle cx="${bx - 2.2}" cy="${by - 2.2}" r="2.2" fill="#fff2c2" opacity="0.9"/>
  `).join('')

  // Counterclockwise sacred Buddhist Van Tu emblem on chest
  const chestVanTu = (cx, cy, s) => {
    const t = s * 0.22
    return `<g transform="translate(${cx},${cy})" fill="#fff0b6" stroke="#3a1907" stroke-width="2.4" stroke-linejoin="miter">
      <path d="
        M ${-t} ${-s} L ${t} ${-s} L ${t} ${-t} L ${s - t * 2} ${-t} L ${s - t * 2} ${-s} L ${s} ${-s} L ${s} ${t} L ${t} ${t}
        L ${t} ${s - t * 2} L ${s} ${s - t * 2} L ${s} ${s} L ${-t} ${s} L ${-t} ${t} L ${-s + t * 2} ${t} L ${-s + t * 2} ${s}
        L ${-s} ${s} L ${-s} ${-t} L ${-t} ${-t} L ${-t} ${-s + t * 2} L ${-s} ${-s + t * 2} L ${-s} ${-s} Z" />
    </g>`
  }

  // Distinct Dharma Mudra hand poses positioned cleanly beside shoulders so both read vividly around nameplates!
  const mudraMarkup = isTamGioi
    ? `
      <!-- Tam Gioi: Majestic Poised Dharma Saber (right hand) + Solemn Single-Hand Chest Dharma Seal (left hand) -->
      <g transform="translate(0, ${Math.sin(frameIdx * 0.9) * 2.2})">
        <!-- Left arm across chest forming a solemn upright single-hand Dharma Blade-Finger Mudra (Kiem Quyet) -->
        <ellipse cx="256" cy="336" rx="${34 + Math.sin(frameIdx * 1.2) * 3}" ry="38" fill="url(#sealAuraGrad)" opacity="0.72"/>
        <path d="M 148 362 Q 194 366 238 368 L 242 402 Q 186 406 140 396 Z"
          fill="url(#robeShadowGrad)" stroke="#261106" stroke-width="3.2"/>
        <path d="M 236 367 L 248 368 L 251 403 L 238 403 Z"
          fill="url(#robeTrimGrad)" stroke="#261106" stroke-width="2.4"/>
        <!-- Single poised left hand with 2 extended vertical Dharma sword-fingers -->
        <path d="M 244 394 Q 242 368 250 342 L 252 310 Q 256 302 260 310 L 261 344 Q 272 356 268 386 Q 262 400 244 394 Z"
          fill="url(#goldHighlightGrad)" stroke="#261106" stroke-width="3.0" stroke-linejoin="round"/>
        <line x1="256" y1="312" x2="256" y2="352" stroke="#5c2c0a" stroke-width="2.0" stroke-linecap="round"/>

        <!-- Raised Right Forearm & Flaming Dharma Saber (radiant crimson-gold Dao held aloft outside right shoulder!) -->
        <path d="M 342 314 Q 368 320 388 308 L 396 332 Q 368 352 332 346 Z"
          fill="url(#robeShadowGrad)" stroke="#261106" stroke-width="3.2"/>
        <g transform="translate(394, ${248 + Math.sin(frameIdx * 1.1) * 4}) rotate(${(-8 + Math.sin(frameIdx * 0.9) * 2.5).toFixed(1)})">
          <!-- Blazing crimson-gold flame aura enveloping the Dharma blade -->
          <path d="M -20 42 C -34 -18 -26 -96 4 -156 C 28 -108 32 -30 16 42 Z"
            fill="url(#sealAuraGrad)" opacity="0.88"/>
          <path d="M -12 36 C -22 -14 -16 -82 3 -142 C 20 -92 22 -24 10 36 Z"
            fill="url(#haloFlameGrad)" opacity="0.92"/>
          <!-- Sculpted curved Song-Ming Dharma Saber blade (bright burnished gold spine + glowing edge) -->
          <path d="M -6 38 L -8 -74 Q -4 -116 14 -138 Q 22 -96 14 -52 L 8 38 Z"
            fill="url(#goldHighlightGrad)" stroke="#2e1206" stroke-width="3.0" stroke-linejoin="round"/>
          <path d="M 1 32 L 2 -72 Q 5 -104 12 -124" fill="none" stroke="#fff6d2" stroke-width="2.6" stroke-linecap="round"/>
          <!-- Ornate lotus crossguard & gilded pommel grip -->
          <path d="M -22 36 Q 2 24 26 36 Q 16 48 2 46 Q -12 48 -22 36 Z"
            fill="url(#robeTrimGrad)" stroke="#261106" stroke-width="2.8"/>
          <rect x="-6" y="45" width="12" height="34" rx="4" fill="#7c2810" stroke="#261106" stroke-width="2.6"/>
          <circle cx="0" cy="82" r="8" fill="url(#beadGrad)" stroke="#261106" stroke-width="2.4"/>
          <!-- Sculpted golden Buddha hand gripping the Dharma Saber hilt -->
          <path d="M -14 48 Q -18 64 -8 76 L 12 74 Q 18 60 12 48 Z"
            fill="url(#goldSkinGrad)" stroke="#261106" stroke-width="2.8"/>
        </g>
      </g>
    `
    : `
      <!-- Ban Nhuoc: Prominent Authoritative Raised/Pressing Open Dharma Palm (Phat Chuong An) outside right shoulder! -->
      <g transform="translate(388, ${234 + pressShiftY}) scale(${(pressScale * 1.18).toFixed(3)})">
        <!-- Expanding golden Dharma pressure ripples radiating cleanly outside shoulder -->
        <circle cx="0" cy="-10" r="${54 + (frameIdx % 4) * 7}" fill="none" stroke="#ffe484" stroke-width="3.6" opacity="${(0.84 - (frameIdx % 4) * 0.16).toFixed(2)}"/>
        <circle cx="0" cy="-10" r="${38 + (frameIdx % 3) * 5}" fill="none" stroke="#fff2bc" stroke-width="2.4" opacity="0.72"/>
        <circle cx="0" cy="-10" r="42" fill="url(#palmAuraGrad)" opacity="0.78"/>
        <!-- Raised forearm draped in golden sleeve connecting to shoulder -->
        <path d="M -42 96 Q -14 62 2 34 L 22 42 Q 10 82 -18 112 Z"
          fill="url(#robeGrad)" stroke="#261106" stroke-width="3.4"/>
        <!-- Bold sculpted anatomical 5-finger open Dharma Palm facing forward -->
        <path d="
          M -20 34 Q -33 16 -31 -4 L -48 -18 Q -54 -27 -44 -32 L -24 -16
          L -28 -58 Q -26 -69 -17 -66 L -13 -24
          L -9 -74 Q -4 -84 4 -74 L 5 -24
          L 15 -66 Q 22 -73 27 -60 L 19 -20
          L 31 -46 Q 39 -52 40 -40 L 25 4
          Q 22 24 11 36 Z"
          fill="url(#goldSkinGrad)" stroke="#261106" stroke-width="3.4" stroke-linejoin="round"/>
        <!-- Crisp palm life-line & radiant mini Van Tu on the pressing palm -->
        <path d="M -14 16 Q 0 6 14 15" fill="none" stroke="#6e360e" stroke-width="2.4" stroke-linecap="round"/>
        ${chestVanTu(-2, 2, 13)}
      </g>
    `

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}</style></head>
<body>
<svg id="buddhaSvg" xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <!-- Halo Gradients -->
    <linearGradient id="haloFlameGrad" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0%" stop-color="${isTamGioi ? '#a82610' : '#b86814'}"/>
      <stop offset="48%" stop-color="${isTamGioi ? '#e4581c' : '#e6a632'}"/>
      <stop offset="85%" stop-color="${isTamGioi ? '#f6b23e' : '#f8da72'}"/>
      <stop offset="100%" stop-color="#fff2be"/>
    </linearGradient>
    <linearGradient id="haloCoreGrad" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0%" stop-color="${isTamGioi ? '#f08c28' : '#f4c854'}"/>
      <stop offset="100%" stop-color="#fff4c8"/>
    </linearGradient>
    <linearGradient id="lotusGrad" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0%" stop-color="#8c4a12"/>
      <stop offset="50%" stop-color="#dea030"/>
      <stop offset="88%" stop-color="#fae084"/>
      <stop offset="100%" stop-color="#fff2c2"/>
    </linearGradient>
    <radialGradient id="haloDiscGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${isTamGioi ? '#ffcb68' : '#fff0b2'}" stop-opacity="0.72"/>
      <stop offset="68%" stop-color="${isTamGioi ? '#d45a1e' : '#d89626'}" stop-opacity="0.48"/>
      <stop offset="100%" stop-color="${isTamGioi ? '#6e1c0c' : '#7a4010'}" stop-opacity="0.16"/>
    </radialGradient>

    <!-- Gilt-Bronze Song-Ming Sculpture Shading -->
    <radialGradient id="goldSkinGrad" cx="44%" cy="34%" r="64%">
      <stop offset="0%" stop-color="#fff0bc"/>
      <stop offset="28%" stop-color="#f6d272"/>
      <stop offset="62%" stop-color="#d49228"/>
      <stop offset="88%" stop-color="#965214"/>
      <stop offset="100%" stop-color="#5c2c0a"/>
    </radialGradient>
    <linearGradient id="goldHighlightGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fff2c4"/>
      <stop offset="55%" stop-color="#e4a638"/>
      <stop offset="100%" stop-color="#8e4a12"/>
    </linearGradient>
    <radialGradient id="hairCurlGrad" cx="35%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#8f541e"/>
      <stop offset="52%" stop-color="#4e260c"/>
      <stop offset="100%" stop-color="#281206"/>
    </radialGradient>
    <linearGradient id="robeGrad" x1="0.15" y1="0" x2="0.85" y2="1">
      <stop offset="0%" stop-color="#f2c45a"/>
      <stop offset="32%" stop-color="#cf8622"/>
      <stop offset="72%" stop-color="${isTamGioi ? '#9a3a14' : '#965416'}"/>
      <stop offset="100%" stop-color="#4c220a"/>
    </linearGradient>
    <linearGradient id="robeShadowGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#c4781c"/>
      <stop offset="50%" stop-color="${isTamGioi ? '#882c10' : '#7c4212'}"/>
      <stop offset="100%" stop-color="#3c1a08"/>
    </linearGradient>
    <linearGradient id="robeTrimGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#b86c1a"/>
      <stop offset="50%" stop-color="#fae084"/>
      <stop offset="100%" stop-color="#b86c1a"/>
    </linearGradient>
    <radialGradient id="beadGrad" cx="35%" cy="30%" r="68%">
      <stop offset="0%" stop-color="#ffefc0"/>
      <stop offset="50%" stop-color="#d89226"/>
      <stop offset="100%" stop-color="#68320c"/>
    </radialGradient>
    <radialGradient id="sealAuraGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fff2c2" stop-opacity="0.95"/>
      <stop offset="55%" stop-color="#f06820" stop-opacity="0.65"/>
      <stop offset="100%" stop-color="#a8240c" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="palmAuraGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fff4c8" stop-opacity="0.92"/>
      <stop offset="60%" stop-color="#f2b83a" stop-opacity="0.58"/>
      <stop offset="100%" stop-color="#c4741a" stop-opacity="0"/>
    </radialGradient>

    <!-- Smooth ethereal lower-waist sumi-e mist dissolve (ZERO hard horizontal edge!) -->
    <linearGradient id="waistFadeGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="1"/>
      <stop offset="60%" stop-color="#ffffff" stop-opacity="1"/>
      <stop offset="72%" stop-color="#ffffff" stop-opacity="0.78"/>
      <stop offset="82%" stop-color="#ffffff" stop-opacity="0.32"/>
      <stop offset="90%" stop-color="#ffffff" stop-opacity="0"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="torsoClip">
      <path d="M 96 490 Q 104 342 136 286 Q 158 248 214 236 L 298 236 Q 354 248 376 286 Q 408 342 416 490 Z"/>
    </clipPath>
    <mask id="waistMask">
      <rect x="0" y="0" width="512" height="512" fill="url(#waistFadeGrad)"/>
    </mask>
  </defs>

  <g mask="url(#waistMask)">
    <!-- 1) GRAND CONCENTRIC SONG-MING MANDORLA HALO -->
    <g>
      <circle cx="${hCx}" cy="${hCy}" r="118" fill="url(#haloDiscGrad)"/>
      ${outerFlames}
      <circle cx="${hCx}" cy="${hCy}" r="116" fill="none" stroke="#3a1608" stroke-width="4.5"/>
      <circle cx="${hCx}" cy="${hCy}" r="116" fill="none" stroke="${isTamGioi ? '#f4a236' : '#f8d870'}" stroke-width="2.4"/>
      ${lotusPetals}
      <circle cx="${hCx}" cy="${hCy}" r="91" fill="none" stroke="#3c1a08" stroke-width="5.5"/>
      <circle cx="${hCx}" cy="${hCy}" r="91" fill="none" stroke="#fae084" stroke-width="2.8"/>
      <circle cx="${hCx}" cy="${hCy}" r="82" fill="none" stroke="#b86c1a" stroke-width="2.2" stroke-dasharray="7 5"/>
      ${dharmaRays}
    </g>

    <!-- 2) DIGNIFIED SONG-MING DHARMA BUDDHA UPPER-BODY BUST -->
    <g transform="translate(0, ${(riseY + breathY).toFixed(2)})">
      <!-- Broad statuesque shoulders & draped monastic Ca Sa robe torso (all internal folds clipped cleanly!) -->
      <path d="M 96 470 Q 104 342 136 286 Q 158 248 214 236 L 298 236 Q 354 248 376 286 Q 408 342 416 470 Z"
        fill="url(#robeGrad)" stroke="#261106" stroke-width="4.6" stroke-linejoin="round"/>

      <g clip-path="url(#torsoClip)">
        <!-- Wide flowing left & right monastic sleeve drapes -->
        <path d="M 136 286 Q 100 338 92 470 L 154 470 Q 160 368 176 318 Z"
          fill="url(#robeShadowGrad)" stroke="#261106" stroke-width="3.6"/>
        <path d="M 376 286 Q 412 338 420 470 L 358 470 Q 352 368 336 318 Z"
          fill="url(#robeShadowGrad)" stroke="#261106" stroke-width="3.6"/>

        <!-- Exposed golden chest triangle framed by crossing monastic lapels -->
        <path d="M 206 238 L 256 354 L 306 238 Q 256 248 206 238 Z"
          fill="url(#goldSkinGrad)" stroke="#261106" stroke-width="3.2"/>

        <!-- Rich diagonal Ca Sa outer robe fold sweeping from left shoulder across chest -->
        <path d="M 164 252 Q 214 316 328 372 L 362 470 L 146 470 Q 146 340 164 252 Z"
          fill="url(#robeGrad)" stroke="#261106" stroke-width="3.6"/>
        <!-- Ornate gold-embroidered lapel collar borders -->
        <path d="M 188 242 Q 222 308 294 358 L 284 372 Q 208 320 172 248 Z"
          fill="url(#robeTrimGrad)" stroke="#261106" stroke-width="2.8"/>
        <path d="M 324 242 Q 304 294 268 334 L 278 344 Q 318 302 338 248 Z"
          fill="url(#robeTrimGrad)" stroke="#261106" stroke-width="2.8"/>

        <!-- Crisp classical sumi-e ink drapery fold curves & gold rim ridges (strictly inside torso!) -->
        <path d="M 152 294 Q 208 352 322 400" fill="none" stroke="#2c1406" stroke-width="3.4" stroke-linecap="round"/>
        <path d="M 156 290 Q 212 347 324 394" fill="none" stroke="#fae088" stroke-width="2.0" stroke-linecap="round" opacity="0.72"/>
        <path d="M 146 348 Q 214 398 340 428" fill="none" stroke="#2c1406" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M 150 343 Q 216 392 340 422" fill="none" stroke="#f6d272" stroke-width="1.8" stroke-linecap="round" opacity="0.68"/>
        <path d="M 358 292 Q 328 334 296 356" fill="none" stroke="#2c1406" stroke-width="3.0" stroke-linecap="round"/>
        <path d="M 366 338 Q 338 378 310 402" fill="none" stroke="#2c1406" stroke-width="2.8" stroke-linecap="round"/>
      </g>
      <!-- Outer shoulder contour stroke re-drawn crisply over clipped fills -->
      <path d="M 96 470 Q 104 342 136 286 Q 158 248 214 236 L 298 236 Q 354 248 376 286 Q 408 342 416 470"
        fill="none" stroke="#261106" stroke-width="4.4" stroke-linejoin="round"/>

      <!-- Sacred chest Van Tu emblem & golden prayer beads mala -->
      ${chestVanTu(256, isTamGioi ? 286 : 294, isTamGioi ? 13.5 : 15)}
      ${malaMarkup}

      <!-- Sculpted Neck with Classical Three Auspicious Folds (Tam Dao Van) -->
      <path d="M 228 206 L 222 244 Q 256 260 290 244 L 284 206 Z"
        fill="url(#goldSkinGrad)" stroke="#261106" stroke-width="3.4"/>
      <path d="M 232 224 Q 256 232 280 224" fill="none" stroke="#6c360e" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M 229 235 Q 256 244 283 235" fill="none" stroke="#6c360e" stroke-width="2.2" stroke-linecap="round"/>

      <!-- Elongated Sacred Earlobes (Thuy Nhi) -->
      <path d="M 208 152 Q 194 156 196 184 Q 197 216 205 224 Q 214 226 215 212 Q 214 196 213 182 Z"
        fill="url(#goldSkinGrad)" stroke="#261106" stroke-width="3.2"/>
      <path d="M 203 166 Q 202 192 206 214" fill="none" stroke="#6e380e" stroke-width="2.0" stroke-linecap="round"/>
      <path d="M 304 152 Q 318 156 316 184 Q 315 216 307 224 Q 298 226 297 212 Q 298 196 299 182 Z"
        fill="url(#goldSkinGrad)" stroke="#261106" stroke-width="3.2"/>
      <path d="M 309 166 Q 310 192 306 214" fill="none" stroke="#6e380e" stroke-width="2.0" stroke-linecap="round"/>

      <!-- Serene Classical Sculpted Song-Ming Face -->
      <path d="M 209 138 Q 208 186 226 209 Q 241 224 256 225 Q 271 224 286 209 Q 304 186 303 138 Q 300 106 256 106 Q 212 106 209 138 Z"
        fill="url(#goldSkinGrad)" stroke="#261106" stroke-width="3.8"/>

      <!-- Sculpted Spiral-Curl Ushnisha Hair Crown -->
      <path d="M 205 144 Q 203 114 232 102 Q 238 80 256 80 Q 274 80 280 102 Q 309 114 307 144
               Q 296 126 256 125 Q 216 126 205 144 Z"
        fill="#3a1c0a" stroke="#220f05" stroke-width="3.2"/>
      ${curlMarkup}

      <!-- Facial Features: Arched Brows, Serene Half-Closed Meditative Eyes, Slender Nose, Compassionate Lips, Radiant Urna -->
      <!-- Graceful arched eyebrows (Ngoc Mi) -->
      <path d="M 218 156 Q 233 145 251 153" fill="none" stroke="#321608" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M 294 156 Q 279 145 261 153" fill="none" stroke="#321608" stroke-width="3.2" stroke-linecap="round"/>
      <!-- Soft upper-lid shading -->
      <path d="M 222 164 Q 236 157 248 164 Q 236 170 222 164 Z" fill="#b46c1e" opacity="0.45"/>
      <path d="M 290 164 Q 276 157 264 164 Q 276 170 290 164 Z" fill="#b46c1e" opacity="0.45"/>
      <!-- Calm downcast curved Buddha eyes -->
      <path d="M 221 163 Q 235 170 248 165" fill="none" stroke="#281206" stroke-width="3.4" stroke-linecap="round"/>
      <path d="M 291 163 Q 277 170 264 165" fill="none" stroke="#281206" stroke-width="3.4" stroke-linecap="round"/>
      <path d="M 225 168 Q 235 172 245 168" fill="none" stroke="#6c360e" stroke-width="1.6" stroke-linecap="round" opacity="0.8"/>
      <path d="M 287 168 Q 277 172 267 168" fill="none" stroke="#6c360e" stroke-width="1.6" stroke-linecap="round" opacity="0.8"/>
      <!-- Slender sculpted nose bridge & nostrils -->
      <path d="M 253 154 L 251 182 Q 256 187 261 182 L 259 154" fill="none" stroke="#6c360e" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="256" y1="156" x2="256" y2="179" stroke="#fff0bc" stroke-width="2.0" opacity="0.65"/>
      <!-- Serene bow-shaped compassionate Buddha lips -->
      <path d="M 242 197 Q 250 194 256 196 Q 262 194 270 197 Q 256 205 242 197 Z"
        fill="#a85618" stroke="#361808" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M 241 197 Q 256 201 271 197" fill="none" stroke="#2a1206" stroke-width="2.2" stroke-linecap="round"/>
      <!-- Chin highlight -->
      <path d="M 248 212 Q 256 216 264 212" fill="none" stroke="#8a4814" stroke-width="1.8" stroke-linecap="round"/>
      <!-- Radiant forehead Urna (Bach Hao) -->
      <circle cx="256" cy="144" r="${(7.5 * urnaPulse).toFixed(2)}" fill="#ffe894" opacity="0.55"/>
      <circle cx="256" cy="144" r="4.2" fill="#fff6d0" stroke="#7a3e10" stroke-width="1.6"/>

      <!-- 3) STATELY POSE MUDRA -->
      ${mudraMarkup}
    </g>
  </g>
</svg>
</body>
</html>`
}

function quantizeAndStylizeBuddha128(rgba128, w, h, mode, frameIdx) {
  const pal = mode === 'tam_gioi' ? PALETTE_CRIMSON_GOLD : PALETTE_GOLD
  const out = new Uint8ClampedArray(w * h * 4)
  const env = frameIdx === 0 ? 0.78 : frameIdx <= 5 ? 1.0 : frameIdx === 6 ? 0.72 : 0.36
  for (let y = 2; y < h - 2; y += 1) {
    for (let x = 2; x < w - 2; x += 1) {
      const idx = (y * w + x) * 4
      const a = rgba128[idx + 3]
      if (a < 22) continue
      const r = rgba128[idx]
      const g = rgba128[idx + 1]
      const b = rgba128[idx + 2]
      // Snap each pixel cleanly to nearest curated Song-Ming gilt-bronze palette tone (zero muddy blur).
      let best = pal[0]
      let bestDist = 1e9
      for (let i = 0; i < pal.length; i += 1) {
        const dr = r - pal[i][0]
        const dg = g - pal[i][1]
        const db = b - pal[i][2]
        const d = dr * dr * 0.30 + dg * dg * 0.59 + db * db * 0.11
        if (d < bestDist) {
          bestDist = d
          best = pal[i]
        }
      }
      // Organic curved ethereal sumi-e cloud-mist dissolve at lower waist (ZERO straight horizontal cut!)
      const edgeArch = Math.pow((x - w * 0.5) / (w * 0.36), 2) * 8.0
      const mistWave = Math.sin(x * 0.18 + frameIdx * 0.45) * 2.6 + Math.cos(x * 0.09) * 2.0
      const fadeStartY = 82 - edgeArch + mistWave
      const fadeEndY = 112 - edgeArch * 0.7 + mistWave
      let waistFade = 1.0
      if (y > fadeStartY) {
        const u = Math.min(1, (y - fadeStartY) / Math.max(1, fadeEndY - fadeStartY))
        waistFade = (1 - u) * (1 - u)
        // Soft Bayer vapor dither near the outer mist fringe for authentic HD-2D ethereal dissolve
        if (waistFade < 0.55 && waistFade * 1.15 < BAYER_4X4[((y & 3) << 2) | (x & 3)]) {
          continue
        }
      }
      const luma = (best[0] * 0.3 + best[1] * 0.59 + best[2] * 0.11) / 255
      const etherealFactor = luma < 0.24 || luma > 0.72 ? 0.96 : 0.88
      const finalA = Math.min(248, Math.round(a * etherealFactor * env * waistFade))
      if (finalA < 14) continue
      out[idx] = Math.min(242, best[0])
      out[idx + 1] = Math.min(242, best[1])
      out[idx + 2] = Math.min(242, best[2])
      out[idx + 3] = finalA
    }
  }
  // Ordered Bayer 4x4 ink-dither vanish on F6..F7
  if (frameIdx === 6 || frameIdx === 7) {
    const keepFrac = frameIdx === 6 ? 0.66 : 0.30
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const idx = (y * w + x) * 4
        if (out[idx + 3] === 0) continue
        if (keepFrac <= BAYER_4X4[((y & 3) << 2) | (x & 3)]) {
          out[idx] = 0; out[idx + 1] = 0; out[idx + 2] = 0; out[idx + 3] = 0
        }
      }
    }
  }
  // Crisp 1px dark bronze-ink selective outline (#241106) STRICTLY ABOVE waist mist dissolve (ZERO horizontal bar!)
  const copy = new Uint8ClampedArray(out)
  for (let y = 2; y < 86; y += 1) {
    for (let x = 2; x < w - 2; x += 1) {
      const idx = (y * w + x) * 4
      if (copy[idx + 3] >= 155) continue
      const solidN =
        (copy[((y - 1) * w + x) * 4 + 3] >= 155 ? 1 : 0) +
        (copy[((y + 1) * w + x) * 4 + 3] >= 155 ? 1 : 0) +
        (copy[(y * w + x - 1) * 4 + 3] >= 155 ? 1 : 0) +
        (copy[(y * w + x + 1) * 4 + 3] >= 155 ? 1 : 0)
      if (solidN < 1) continue
      if (out[idx + 3] < 210) {
        out[idx] = 36; out[idx + 1] = 17; out[idx + 2] = 6; out[idx + 3] = Math.round(210 * env)
      }
    }
  }
  return out
}

export async function renderSongMingBuddhaFrames(options = {}) {
  const { writeMastersDir = null } = options
  const executablePath = resolveChromiumExecutable()
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox'],
  })

  try {
    const page = await browser.newPage({ viewport: { width: 512, height: 512 } })
    const results = {}

    for (const mode of ['tam_gioi', 'ban_nhuoc']) {
      const frames128 = []
      for (let fi = 0; fi < 8; fi += 1) {
        const html = buildBuddhaSvg(mode, fi)
        await page.setContent(html, { waitUntil: 'load' })
        if (writeMastersDir && fi === 2) {
          fs.mkdirSync(writeMastersDir, { recursive: true })
          await page.screenshot({
            path: path.join(writeMastersDir, `buddha_master_512_${mode}.png`),
            omitBackground: true,
          })
        }
        // Rasterize the 512x512 SVG onto an offscreen 128x128 Canvas2D inside Chromium with high-quality smoothing
        const raw128 = await page.evaluate(async () => {
          const svgEl = document.getElementById('buddhaSvg')
          const xml = new XMLSerializer().serializeToString(svgEl)
          const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' })
          const url = URL.createObjectURL(blob)
          const img = new Image()
          await new Promise((resolve, reject) => {
            img.onload = resolve
            img.onerror = reject
            img.src = url
          })
          const c = document.createElement('canvas')
          c.width = 128
          c.height = 128
          const ctx = c.getContext('2d')
          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = 'high'
          ctx.clearRect(0, 0, 128, 128)
          ctx.drawImage(img, 0, 0, 128, 128)
          URL.revokeObjectURL(url)
          return Array.from(ctx.getImageData(0, 0, 128, 128).data)
        })
        frames128.push(quantizeAndStylizeBuddha128(new Uint8ClampedArray(raw128), 128, 128, mode, fi))
      }
      results[mode] = frames128
    }
    return results
  } finally {
    await browser.close()
  }
}

// Allow standalone visual probe when invoked directly
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const outDir = path.join(REPO_ROOT, 'test-results', 'wave5a-thieu-lam-polish')
  renderSongMingBuddhaFrames({ writeMastersDir: outDir })
    .then(() => {
      console.log(`[OK] Wrote 512px Song-Ming Buddha masters to ${outDir}`)
      process.exit(0)
    })
    .catch((err) => {
      console.error('[BUDDHA SVG FAILED]', err)
      process.exit(1)
    })
}
