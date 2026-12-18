#!/usr/bin/env node
// Generate 6 monochrome #f5f2e8 Wuxia equipment silhouettes and 4 shaded Wuxia utility icons.
// Renders crafted 512x512 SVG artwork via Playwright headless Chromium (omitBackground: true),
// downsamples cleanly in premultiplied RGBA space to 256x256, and verifies PNG/alpha invariants.

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const CONTROLS_DIR = path.join(REPO_ROOT, 'public/assets/ui/wuxia-ui/controls')

const SUPERSAMPLE_SIZE = 512
const FINAL_SIZE = 256
const LINE_ART_HEX = '#f5f2e8'
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii')
  const lenBuf = Buffer.alloc(4)
  lenBuf.writeUInt32BE(data.length, 0)
  const crcInput = Buffer.concat([typeBuf, data])
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(crcInput), 0)
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf])
}

function paethPredictor(a, b, c) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  if (pb <= pc) return b
  return c
}

function decodeRgbaPng(pngBuffer) {
  if (!pngBuffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Invalid PNG signature from Chromium screenshot')
  }
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  const idatParts = []

  let offset = 8
  while (offset + 8 <= pngBuffer.length) {
    const length = pngBuffer.readUInt32BE(offset)
    const chunkType = pngBuffer.subarray(offset + 4, offset + 8).toString('ascii')
    const dataStart = offset + 8
    const dataEnd = dataStart + length
    const chunkData = pngBuffer.subarray(dataStart, dataEnd)

    if (chunkType === 'IHDR') {
      width = chunkData.readUInt32BE(0)
      height = chunkData.readUInt32BE(4)
      bitDepth = chunkData[8]
      colorType = chunkData[9]
    } else if (chunkType === 'IDAT') {
      idatParts.push(chunkData)
    } else if (chunkType === 'IEND') {
      break
    }
    offset = dataEnd + 4
  }

  if (bitDepth !== 8 || colorType !== 6) {
    throw new Error(`Expected 8-bit RGBA PNG, got bitDepth=${bitDepth} colorType=${colorType}`)
  }

  const raw = zlib.inflateSync(Buffer.concat(idatParts))
  const bpp = 4
  const stride = width * bpp
  const pixels = new Uint8Array(width * height * bpp)

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1)
    const filterType = raw[rowStart]
    const outRow = y * stride
    const prevRow = (y - 1) * stride

    for (let x = 0; x < stride; x += 1) {
      const rawByte = raw[rowStart + 1 + x]
      const a = x >= bpp ? pixels[outRow + x - bpp] : 0
      const b = y > 0 ? pixels[prevRow + x] : 0
      const c = y > 0 && x >= bpp ? pixels[prevRow + x - bpp] : 0

      let recon = rawByte
      if (filterType === 1) recon = (rawByte + a) & 0xff
      else if (filterType === 2) recon = (rawByte + b) & 0xff
      else if (filterType === 3) recon = (rawByte + ((a + b) >> 1)) & 0xff
      else if (filterType === 4) recon = (rawByte + paethPredictor(a, b, c)) & 0xff

      pixels[outRow + x] = recon
    }
  }

  return { width, height, pixels }
}

function encodeRgbaPng(width, height, pixels) {
  const stride = width * 4
  const raw = Buffer.alloc(height * (stride + 1))
  for (let y = 0; y < height; y += 1) {
    const rawRow = y * (stride + 1)
    raw[rawRow] = 0
    Buffer.from(pixels.buffer, pixels.byteOffset + y * stride, stride).copy(raw, rawRow + 1)
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const compressed = zlib.deflateSync(raw, { level: 9 })
  return Buffer.concat([
    PNG_SIGNATURE,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ])
}

function downsample2xPremultiplied(srcWidth, srcHeight, srcPixels) {
  const dstWidth = srcWidth >> 1
  const dstHeight = srcHeight >> 1
  const dstPixels = new Uint8Array(dstWidth * dstHeight * 4)

  for (let y = 0; y < dstHeight; y += 1) {
    const sy0 = y * 2
    const sy1 = sy0 + 1
    for (let x = 0; x < dstWidth; x += 1) {
      const sx0 = x * 2
      const sx1 = sx0 + 1
      const indices = [
        (sy0 * srcWidth + sx0) * 4,
        (sy0 * srcWidth + sx1) * 4,
        (sy1 * srcWidth + sx0) * 4,
        (sy1 * srcWidth + sx1) * 4,
      ]

      let sumA = 0
      let sumPr = 0
      let sumPg = 0
      let sumPb = 0
      for (const idx of indices) {
        const a = srcPixels[idx + 3] / 255
        sumA += a
        sumPr += srcPixels[idx] * a
        sumPg += srcPixels[idx + 1] * a
        sumPb += srcPixels[idx + 2] * a
      }

      const avgA = sumA * 0.25
      const outIdx = (y * dstWidth + x) * 4
      if (avgA <= 1e-4) {
        dstPixels[outIdx] = 0
        dstPixels[outIdx + 1] = 0
        dstPixels[outIdx + 2] = 0
        dstPixels[outIdx + 3] = 0
      } else {
        dstPixels[outIdx] = Math.min(255, Math.max(0, Math.round(sumPr / sumA)))
        dstPixels[outIdx + 1] = Math.min(255, Math.max(0, Math.round(sumPg / sumA)))
        dstPixels[outIdx + 2] = Math.min(255, Math.max(0, Math.round(sumPb / sumA)))
        dstPixels[outIdx + 3] = Math.min(255, Math.max(0, Math.round(avgA * 255)))
      }
    }
  }

  return { width: dstWidth, height: dstHeight, pixels: dstPixels }
}

function countInteriorPinholes(width, height, pixels, maxArea = 40) {
  const binary = new Uint8Array(width * height)
  for (let i = 0; i < width * height; i += 1) {
    binary[i] = pixels[i * 4 + 3] >= 128 ? 1 : 0
  }

  const pw = width + 2
  const ph = height + 2
  const visited = new Uint8Array(pw * ph)
  const queueX = new Int32Array(pw * ph)
  const queueY = new Int32Array(pw * ph)
  let head = 0
  let tail = 0

  visited[0] = 1
  queueX[tail] = 0
  queueY[tail] = 0
  tail += 1

  while (head < tail) {
    const cx = queueX[head]
    const cy = queueY[head]
    head += 1

    const neighbors = [
      [cx - 1, cy],
      [cx + 1, cy],
      [cx, cy - 1],
      [cx, cy + 1],
    ]
    for (const [nx, ny] of neighbors) {
      if (nx < 0 || nx >= pw || ny < 0 || ny >= ph) continue
      const pIdx = ny * pw + nx
      if (visited[pIdx]) continue
      const insideImg = nx >= 1 && nx <= width && ny >= 1 && ny <= height
      const isFg = insideImg && binary[(ny - 1) * width + (nx - 1)] === 1
      if (!isFg) {
        visited[pIdx] = 1
        queueX[tail] = nx
        queueY[tail] = ny
        tail += 1
      }
    }
  }

  const seenHole = new Uint8Array(width * height)
  const smallHoles = []
  const cxArr = new Int32Array(width * height)
  const cyArr = new Int32Array(width * height)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x
      if (binary[idx] === 1 || seenHole[idx] === 1) continue
      if (visited[(y + 1) * pw + (x + 1)] === 1) continue

      let compHead = 0
      let compTail = 0
      seenHole[idx] = 1
      cxArr[compTail] = x
      cyArr[compTail] = y
      compTail += 1

      while (compHead < compTail) {
        const px = cxArr[compHead]
        const py = cyArr[compHead]
        compHead += 1
        const dirs = [
          [px - 1, py],
          [px + 1, py],
          [px, py - 1],
          [px, py + 1],
        ]
        for (const [nx, ny] of dirs) {
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue
          const nIdx = ny * width + nx
          if (seenHole[nIdx] === 1 || binary[nIdx] === 1) continue
          if (visited[(ny + 1) * pw + (nx + 1)] === 1) continue
          seenHole[nIdx] = 1
          cxArr[compTail] = nx
          cyArr[compTail] = ny
          compTail += 1
        }
      }

      if (compTail <= maxArea) {
        smallHoles.push(compTail)
      }
    }
  }

  return smallHoles
}

function wrapMaskedLineArtSvg(maskContent) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <mask id="cutout" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
      <rect width="512" height="512" fill="black"/>
      ${maskContent}
    </mask>
  </defs>
  <rect width="512" height="512" fill="${LINE_ART_HEX}" mask="url(#cutout)"/>
</svg>`
}

function cleanPanChangKnotMask(cx, cy, scale) {
  // Traditional 4-loop rotated Chinese mystic knot (Dong Tam Ket) with zero self-intersection speckles.
  return `
    <g transform="translate(${cx} ${cy}) rotate(45) scale(${scale})" stroke-linecap="round" stroke-linejoin="round">
      <!-- Black silhouette clearance -->
      <path d="M-12,-28 L12,-28 C28,-28 28,-10 12,-10 L28,-10 C28,10 10,10 10,28 L-10,28 C-10,10 -28,10 -28,-10 L-12,-10 C-28,-10 -28,-28 -12,-28 Z" fill="black" stroke="black" stroke-width="10"/>
      <!-- 4 crisp clover-braid loops -->
      <path d="M-11,-9 C-27,-9 -27,-27 -11,-27 L11,-27 C27,-27 27,-9 11,-9" fill="none" stroke="white" stroke-width="4.5"/>
      <path d="M-11,9 C-27,9 -27,27 -11,27 L11,27 C27,27 27,9 11,9" fill="none" stroke="white" stroke-width="4.5"/>
      <path d="M-9,-11 C-9,-27 -27,-27 -27,-11 L-27,11 C-27,27 -9,27 -9,11" fill="none" stroke="white" stroke-width="4.5"/>
      <path d="M9,-11 C9,-27 27,-27 27,-11 L27,11 C27,27 9,27 9,11" fill="none" stroke="white" stroke-width="4.5"/>
      <!-- Clean inner woven crossbars with black halo gaps -->
      <line x1="-11" y1="-9" x2="11" y2="-9" stroke="black" stroke-width="9"/>
      <line x1="-11" y1="-9" x2="11" y2="-9" stroke="white" stroke-width="4.5"/>
      <line x1="-11" y1="9" x2="11" y2="9" stroke="black" stroke-width="9"/>
      <line x1="-11" y1="9" x2="11" y2="9" stroke="white" stroke-width="4.5"/>
      <line x1="-9" y1="-11" x2="-9" y2="11" stroke="black" stroke-width="9"/>
      <line x1="-9" y1="-11" x2="-9" y2="11" stroke="white" stroke-width="4.5"/>
      <line x1="9" y1="-11" x2="9" y2="11" stroke="black" stroke-width="9"/>
      <line x1="9" y1="-11" x2="9" y2="11" stroke="white" stroke-width="4.5"/>
      <!-- Center diamond opening -->
      <rect x="-4.5" y="-4.5" width="9" height="9" fill="black" stroke="none"/>
    </g>
  `
}

function buildSaberSvg() {
  // Curved Wuxia Dao broadsword angled 45 deg matching weapon-v1 diagonal poise.
  // Smooth continuous concave spine, gently flared curved cutting belly, sculpted cloud guard, and outer ring tassel.
  return wrapMaskedLineArtSvg(`
    <g transform="translate(-8 -4) rotate(42 256 256)" stroke-linecap="round" stroke-linejoin="round">
      <!-- Graceful curved Nhan Linh Dao blade (no abrupt spine notch) -->
      <path d="M242,190 C235,286 237,374 252,456 C258,486 268,508 278,526 C306,478 312,414 300,342 C290,282 280,234 272,190 Z" fill="black" stroke="none"/>
      <path d="M242,190 C235,286 237,374 252,456 C258,486 268,508 278,526 C306,478 312,414 300,342 C290,282 280,234 272,190 Z" fill="none" stroke="white" stroke-width="5.2"/>

      <!-- Curved blood fuller groove & hardened edge bevel -->
      <path d="M250,214 C245,302 248,378 260,448 C264,470 270,488 278,504" fill="none" stroke="white" stroke-width="2.6"/>
      <path d="M262,224 C258,292 262,364 272,430" fill="none" stroke="white" stroke-width="2.2"/>
      <path d="M280,494 C296,456 300,404 291,346" fill="none" stroke="white" stroke-width="2.2"/>
      <!-- Ricasso Ruyi collar & fuller spear tip -->
      <path d="M246,198 C252,216 256,226 258,238 C261,226 266,214 270,198" fill="none" stroke="white" stroke-width="2.4"/>
      <path d="M258,200 L264,212 L258,224 L252,212 Z" fill="none" stroke="white" stroke-width="2.0"/>

      <!-- Tapered contoured cord-wrapped hilt -->
      <path d="M244,72 C240,104 241,138 245,168 L269,168 C272,138 272,104 269,72 Z" fill="black" stroke="black" stroke-width="9"/>
      <path d="M244,72 C240,104 241,138 245,168 L269,168 C272,138 272,104 269,72 Z" fill="none" stroke="white" stroke-width="4.8"/>
      <path d="M242,83 L271,83 M242,92 L271,92 M242,150 L271,150 M243,159 L270,159" fill="none" stroke="white" stroke-width="2.6"/>
      <!-- Contoured overlapping leather cord wrap bands (matches weapon-v1 hilt craft) -->
      <path d="M242,102 C250,108 262,108 270,102 M242,115 C250,121 262,121 270,115 M242,128 C250,134 262,134 270,128 M243,141 C250,146 262,146 269,141" fill="none" stroke="white" stroke-width="2.5"/>
      <path d="M243,104 L270,114 M242,117 L270,127 M243,130 L269,140 M243,142 L269,149" fill="none" stroke="white" stroke-width="2.2"/>

      <!-- Song cloud crossguard with curled inner volutes and central jewel -->
      <path d="M201,176 C188,170 182,152 195,144 C205,139 216,147 214,158 C225,154 236,163 243,170 L257,158 L271,170 C278,162 289,154 300,158 C298,147 309,139 319,144 C332,152 326,170 313,178 C304,183 294,182 287,177 L279,196 L257,208 L235,196 L227,177 C220,182 210,181 201,176 Z" fill="black" stroke="black" stroke-width="9"/>
      <path d="M201,176 C188,170 182,152 195,144 C205,139 216,147 214,158 C225,154 236,163 243,170 L257,158 L271,170 C278,162 289,154 300,158 C298,147 309,139 319,144 C332,152 326,170 313,178 C304,183 294,182 287,177 L279,196 L257,208 L235,196 L227,177 C220,182 210,181 201,176 Z" fill="none" stroke="white" stroke-width="5.0"/>
      <path d="M257,168 L267,178 L257,190 L247,178 Z" fill="none" stroke="white" stroke-width="2.6"/>
      <path d="M199,168 C194,163 195,152 203,152 C209,152 209,161 203,162" fill="none" stroke="white" stroke-width="2.2"/>
      <path d="M315,168 C320,163 319,152 311,152 C305,152 305,161 311,162" fill="none" stroke="white" stroke-width="2.2"/>

      <!-- Large Dai Hoan Dao ring pommel with outer jump-ring ear -->
      <circle cx="257" cy="45" r="27" fill="black" stroke="black" stroke-width="9"/>
      <circle cx="257" cy="45" r="27" fill="none" stroke="white" stroke-width="5.0"/>
      <circle cx="257" cy="45" r="14" fill="none" stroke="white" stroke-width="3.2"/>
      <circle cx="257" cy="14" r="6" fill="black" stroke="black" stroke-width="5"/>
      <circle cx="257" cy="14" r="6" fill="none" stroke="white" stroke-width="3.4"/>
      <path d="M238,68 C246,76 268,76 276,68" fill="none" stroke="white" stroke-width="3.0"/>
    </g>

    <!-- Flowing silk tassel anchored cleanly at outer pommel loop (matches weapon-v1) -->
    <g stroke-linecap="round" stroke-linejoin="round">
      <path d="M412,74 C432,88 438,114 432,138" fill="none" stroke="white" stroke-width="3.4"/>
      <circle cx="432" cy="146" r="7" fill="black" stroke="black" stroke-width="6"/>
      <circle cx="432" cy="146" r="7" fill="none" stroke="white" stroke-width="3.6"/>
      <path d="M425,158 L439,158 L441,168 L423,168 Z" fill="black" stroke="white" stroke-width="3.0"/>
      <path d="M425,169 C434,206 462,238 450,278 C443,302 424,314 436,334 C410,318 406,288 418,262 C428,240 424,206 421,169" fill="black" stroke="black" stroke-width="7"/>
      <path d="M425,169 C434,206 462,238 450,278 C443,302 424,314 436,334 C410,318 406,288 418,262 C428,240 424,206 421,169" fill="none" stroke="white" stroke-width="4.0"/>
      <path d="M437,169 C454,202 478,236 460,280 C452,298 436,316 436,334" fill="none" stroke="white" stroke-width="3.2"/>
      <path d="M429,178 C442,212 452,244 438,278 C432,294 428,306 430,318" fill="none" stroke="white" stroke-width="2.1"/>
    </g>
  `)
}

function buildSpearStaffSvg() {
  // Diagonal Wuxia Bo martial staff (Con) with sculpted Song bronze ferrules, braided grip, and flowing ribbon tassel.
  return wrapMaskedLineArtSvg(`
    <g transform="rotate(45 256 256)" stroke-linecap="round" stroke-linejoin="round">
      <!-- Continuous sculpted hardwood shaft -->
      <rect x="244" y="-6" width="24" height="524" rx="5" fill="black" stroke="none"/>
      <line x1="244" y1="6" x2="244" y2="506" stroke="white" stroke-width="5.0"/>
      <line x1="268" y1="6" x2="268" y2="506" stroke="white" stroke-width="5.0"/>
      <!-- Subtle wood fluting -->
      <line x1="251" y1="88" x2="251" y2="162" stroke="white" stroke-width="2.2"/>
      <line x1="261" y1="104" x2="261" y2="152" stroke="white" stroke-width="1.9"/>
      <line x1="251" y1="350" x2="251" y2="424" stroke="white" stroke-width="2.2"/>
      <line x1="261" y1="360" x2="261" y2="408" stroke="white" stroke-width="1.9"/>

      <!-- Upper sculpted bronze ferrule with Song cloud bolster -->
      <path d="M236,76 L241,6 C244,-14 268,-14 271,6 L276,76 Z" fill="black" stroke="black" stroke-width="8"/>
      <path d="M236,76 L241,6 C244,-14 268,-14 271,6 L276,76 Z" fill="none" stroke="white" stroke-width="5.0"/>
      <path d="M240,14 L272,14 M239,23 L273,23 M237,65 L275,65 M234,76 L278,76" fill="none" stroke="white" stroke-width="2.8"/>
      <path d="M256,28 L264,44 L256,59 L248,44 Z" fill="none" stroke="white" stroke-width="2.4"/>
      <path d="M237,82 C243,89 269,89 275,82" fill="none" stroke="white" stroke-width="2.6"/>

      <!-- Lower sculpted bronze ferrule -->
      <path d="M236,436 L241,506 C244,526 268,526 271,506 L276,436 Z" fill="black" stroke="black" stroke-width="8"/>
      <path d="M236,436 L241,506 C244,526 268,526 271,506 L276,436 Z" fill="none" stroke="white" stroke-width="5.0"/>
      <path d="M240,498 L272,498 M239,489 L273,489 M237,447 L275,447 M234,436 L278,436" fill="none" stroke="white" stroke-width="2.8"/>
      <path d="M256,484 L264,468 L256,453 L248,468 Z" fill="none" stroke="white" stroke-width="2.4"/>
      <path d="M237,430 C243,423 269,423 275,430" fill="none" stroke="white" stroke-width="2.6"/>

      <!-- Central braided cord grip with curved bolsters -->
      <rect x="238" y="168" width="36" height="176" rx="5" fill="black" stroke="black" stroke-width="9"/>
      <rect x="238" y="168" width="36" height="176" rx="5" fill="none" stroke="white" stroke-width="5.0"/>
      <path d="M234,168 L278,168 M234,178 L278,178 M235,188 L277,188 M235,324 L277,324 M234,334 L278,334 M234,344 L278,344" fill="none" stroke="white" stroke-width="2.8"/>
      <path d="M239,194 C249,202 263,202 273,194 M239,216 C249,224 263,224 273,216 M239,238 C249,246 263,246 273,238 M239,260 C249,268 263,268 273,260 M239,282 C249,290 263,290 273,282 M239,304 C249,312 263,312 273,304" fill="none" stroke="white" stroke-width="2.4"/>
      <path d="M242,196 L270,218 M270,196 L242,218 M242,218 L270,240 M270,218 L242,240 M242,240 L270,262 M270,240 L242,262 M242,262 L270,284 M270,262 L242,284 M242,284 L270,306 M270,284 L242,306 M242,306 L270,322 M270,306 L242,322" fill="none" stroke="white" stroke-width="2.3"/>
    </g>

    <!-- Flowing twin silk tassel neatly bound below upper-right ferrule collar -->
    <g stroke-linecap="round" stroke-linejoin="round">
      <circle cx="384" cy="138" r="7" fill="black" stroke="black" stroke-width="6"/>
      <circle cx="384" cy="138" r="7" fill="none" stroke="white" stroke-width="3.6"/>
      <path d="M378,149 L392,149 L394,158 L376,158 Z" fill="black" stroke="white" stroke-width="3.0"/>
      <path d="M388,159 C418,176 448,208 446,248 C444,272 426,286 438,308 C412,294 406,266 414,242 C420,216 404,186 382,159" fill="black" stroke="black" stroke-width="7"/>
      <path d="M388,159 C418,176 448,208 446,248 C444,272 426,286 438,308 C412,294 406,266 414,242 C420,216 404,186 382,159" fill="none" stroke="white" stroke-width="4.0"/>
      <path d="M380,159 C386,198 370,234 378,274 C382,296 394,310 400,326 C378,314 358,284 360,252 C362,218 370,188 375,159" fill="black" stroke="black" stroke-width="7"/>
      <path d="M380,159 C386,198 370,234 378,274 C382,296 394,310 400,326 C378,314 358,284 360,252 C362,218 370,188 375,159" fill="none" stroke="white" stroke-width="3.8"/>
      <path d="M390,168 C416,192 434,224 426,260 C422,276 424,288 430,298" fill="none" stroke="white" stroke-width="2.1"/>
      <path d="M376,172 C374,208 368,244 376,278" fill="none" stroke="white" stroke-width="2.1"/>
    </g>
  `)
}

function wuxiaClenchedFistBracer(scale, tx, ty, rotateDeg, flipX, occludeBehind) {
  // 3/4 martial fist + tapered Song forearm bracer (Quyen):
  // scalloped 4-knuckle crest, 4 curled finger segments, tucked thumb, diamond wrist wraps, and tapered bracer.
  const outerSil = `M198,108 C206,86 226,80 240,92 C252,78 274,80 284,96 C298,88 316,96 318,116 C332,114 342,128 336,148 L322,188 C334,200 330,224 312,232 L296,240 L314,358 C278,378 206,376 172,354 L196,236 L186,184 C180,152 186,124 198,108 Z`
  const sx = flipX ? -scale : scale
  const halo = occludeBehind
    ? `<path d="${outerSil}" fill="black" stroke="black" stroke-width="15"/>
       <path d="M294,258 C328,274 352,306 356,348 C332,334 314,314 298,288 Z" fill="black" stroke="black" stroke-width="14"/>`
    : ''

  return `
    <g transform="translate(${tx} ${ty}) rotate(${rotateDeg} 256 232) translate(256 232) scale(${sx} ${scale}) translate(-256 -232)" stroke-linecap="round" stroke-linejoin="round">
      ${halo}
      <path d="${outerSil}" fill="black" stroke="none"/>
      <path d="${outerSil}" fill="none" stroke="white" stroke-width="5.2"/>

      <!-- 4 articulated curled martial fingers (scalloped knuckles + tucked tips, unmistakably a clenched fist) -->
      <path d="M238,94 L228,154 M282,98 L270,156 M316,118 L302,164" fill="none" stroke="white" stroke-width="3.4"/>
      <path d="M196,126 C210,118 224,120 232,128 M236,120 C252,114 266,116 276,124 M278,124 C292,120 304,124 312,132 M310,136 C320,134 328,138 334,146" fill="none" stroke="white" stroke-width="2.4"/>
      <path d="M192,158 C224,148 282,154 320,174" fill="none" stroke="white" stroke-width="3.6"/>

      <!-- Tucked thumb wrapping naturally from the outer side across index and middle fingers -->
      <path d="M192,218 C184,200 198,176 226,174 C248,172 268,182 272,196 C276,208 264,218 246,220 C224,222 204,216 196,206" fill="black" stroke="black" stroke-width="6"/>
      <path d="M192,218 C184,200 198,176 226,174 C248,172 268,182 272,196 C276,208 264,218 246,220 C224,222 204,216 196,206" fill="none" stroke="white" stroke-width="4.2"/>
      <path d="M214,183 C232,180 250,184 260,194" fill="none" stroke="white" stroke-width="2.1"/>

      <!-- Side armored palm guard contour -->
      <path d="M320,186 C332,200 328,220 310,228" fill="none" stroke="white" stroke-width="3.0"/>

      <!-- Tapered cloth wrist wraps hugging slender forearm -->
      <path d="M194,230 C224,242 276,242 300,232 M186,282 C220,294 278,294 306,282" fill="none" stroke="white" stroke-width="4.4"/>
      <path d="M192,246 C222,258 276,258 302,248 M189,264 C222,276 276,276 304,266" fill="none" stroke="white" stroke-width="2.7"/>
      <path d="M206,236 L284,284 M286,236 L204,284" fill="none" stroke="white" stroke-width="2.5"/>

      <!-- Flowing cloth wrap ribbon tails streaming from wrist knot -->
      <path d="M294,256 C328,274 352,306 356,348 C332,334 314,314 298,286 Z" fill="black" stroke="black" stroke-width="7"/>
      <path d="M294,256 C328,274 352,306 356,348 C332,334 314,314 298,286" fill="none" stroke="white" stroke-width="4.0"/>
      <path d="M302,270 C322,288 336,308 344,332" fill="none" stroke="white" stroke-width="2.1"/>
      <path d="M292,282 C308,312 316,338 318,366 C302,348 294,322 288,292" fill="black" stroke="black" stroke-width="6"/>
      <path d="M292,282 C308,312 316,338 318,366 C302,348 294,322 288,292" fill="none" stroke="white" stroke-width="3.6"/>

      <!-- Flared riveted Song forearm vambrace plates -->
      <path d="M174,344 C210,364 278,364 312,346 M178,332 C212,350 276,350 308,334" fill="none" stroke="white" stroke-width="3.0"/>
      <path d="M212,288 L198,350 M246,292 L244,356 M280,288 L292,348" fill="none" stroke="white" stroke-width="2.6"/>
      <path d="M222,308 L234,320 L222,332 L210,320 Z M268,308 L280,320 L268,332 L256,320 Z" fill="none" stroke="white" stroke-width="2.1"/>
    </g>
  `
}

function buildFistSvg() {
  // Paired dynamic 3/4 martial clenched fists & forearm bracers (Quyen), scaled to match slot visual weight.
  return wrapMaskedLineArtSvg(`
    <g transform="translate(256 256) scale(1.16) translate(-266 -246)">
      ${wuxiaClenchedFistBracer(0.84, -64, -26, -16, true, false)}
      ${wuxiaClenchedFistBracer(0.96, 68, 44, -10, false, true)}
    </g>
  `)
}

function singleShortDagger(rotateDeg, occludeBehind) {
  const halo = occludeBehind
    ? `
      <path d="M256,14 C277,86 280,174 274,264 L318,264 C308,288 282,298 272,302 L275,402 C288,412 284,442 256,448 C228,442 224,412 237,402 L240,302 C230,298 204,288 194,264 L238,264 C232,174 235,86 256,14 Z" fill="black" stroke="black" stroke-width="15"/>
      <path d="M192,248 C206,274 232,286 256,286 C280,286 306,274 320,248" fill="black" stroke="black" stroke-width="15"/>`
    : ''

  return `
    <g transform="rotate(${rotateDeg} 256 260)" stroke-linecap="round" stroke-linejoin="round">
      ${halo}
      <!-- Willow-leaf double-edged dagger blade -->
      <path d="M256,16 C275,86 279,174 272,266 L240,266 C233,174 237,86 256,16 Z" fill="black" stroke="none"/>
      <path d="M256,16 C275,86 279,174 272,266 L240,266 C233,174 237,86 256,16 Z" fill="none" stroke="white" stroke-width="5.2"/>
      <!-- Central fuller & beveled edge linework -->
      <path d="M256,50 L256,246" fill="none" stroke="white" stroke-width="2.6"/>
      <path d="M247,188 C245,142 249,96 256,64 C263,96 267,142 265,188" fill="none" stroke="white" stroke-width="2.2"/>
      <path d="M256,220 L265,238 L256,256 L247,238 Z" fill="none" stroke="white" stroke-width="2.4"/>

      <!-- Swept Song cloud crossguard with curled wings -->
      <path d="M196,248 C188,268 208,288 238,290 L256,299 L274,290 C304,288 324,268 316,248 C306,265 287,271 270,268 L256,259 L242,268 C225,271 206,265 196,248 Z" fill="black" stroke="black" stroke-width="8"/>
      <path d="M196,248 C188,268 208,288 238,290 L256,299 L274,290 C304,288 324,268 316,248 C306,265 287,271 270,268 L256,259 L242,268 C225,271 206,265 196,248 Z" fill="none" stroke="white" stroke-width="4.8"/>
      <path d="M256,268 L264,278 L256,289 L248,278 Z" fill="none" stroke="white" stroke-width="2.4"/>

      <!-- Tapered contoured cord-wrapped hilt & ring pommel -->
      <path d="M242,292 L270,292 L267,392 L245,392 Z" fill="black" stroke="black" stroke-width="7"/>
      <path d="M242,292 L270,292 L267,392 L245,392 Z" fill="none" stroke="white" stroke-width="4.8"/>
      <path d="M242,304 L270,304 M243,318 C250,324 262,324 269,318 M243,336 C250,342 262,342 269,336 M244,354 C250,360 262,360 268,354 M245,378 L267,378" fill="none" stroke="white" stroke-width="2.2"/>
      <path d="M246,316 L266,334 M266,316 L246,334 M246,336 L266,354 M266,336 L246,354 M247,356 L265,372 M265,356 L247,372" fill="none" stroke="white" stroke-width="2.0"/>

      <circle cx="256" cy="414" r="22" fill="black" stroke="black" stroke-width="7"/>
      <circle cx="256" cy="414" r="22" fill="none" stroke="white" stroke-width="4.8"/>
      <circle cx="256" cy="414" r="10.5" fill="none" stroke="white" stroke-width="2.8"/>
    </g>
  `
}

function buildDualDaggerSvg() {
  // Symmetrical crossed X-pose dual short daggers (Song Doan / Am Khi) with flowing S-curved tassels.
  return wrapMaskedLineArtSvg(`
    ${singleShortDagger(-44, false)}
    ${singleShortDagger(44, true)}
    <g stroke-linecap="round" stroke-linejoin="round">
      <circle cx="132" cy="390" r="6" fill="black" stroke="white" stroke-width="3.2"/>
      <path d="M128,396 C110,418 96,448 118,478 C134,464 140,432 135,396" fill="black" stroke="black" stroke-width="6"/>
      <path d="M128,396 C110,418 96,448 118,478 C134,464 140,432 135,396" fill="none" stroke="white" stroke-width="3.8"/>
      <path d="M130,408 C120,428 114,448 119,466" fill="none" stroke="white" stroke-width="2.0"/>

      <circle cx="380" cy="390" r="6" fill="black" stroke="white" stroke-width="3.2"/>
      <path d="M384,396 C402,418 416,448 394,478 C378,464 372,432 377,396" fill="black" stroke="black" stroke-width="6"/>
      <path d="M384,396 C402,418 416,448 394,478 C378,464 372,432 377,396" fill="none" stroke="white" stroke-width="3.8"/>
      <path d="M382,408 C392,428 398,448 393,466" fill="none" stroke="white" stroke-width="2.0"/>
    </g>
  `)
}

function buildHiddenFluteSvg() {
  // Diagonal Wuxia bamboo/jade vertical flute (Ngoc Tieu) with clean mouthpiece, joints, holes, knot & tapered tassel.
  return wrapMaskedLineArtSvg(`
    <g transform="rotate(44 256 256)" stroke-linecap="round" stroke-linejoin="round">
      <rect x="243" y="4" width="26" height="504" rx="4" fill="black" stroke="none"/>
      <line x1="243" y1="6" x2="243" y2="504" stroke="white" stroke-width="4.8"/>
      <line x1="269" y1="6" x2="269" y2="504" stroke="white" stroke-width="4.8"/>

      <!-- Flush U-cut Xiao blowing notch and carved jade mouthpiece -->
      <path d="M243,4 C250,15 262,15 269,4 C264,-2 248,-2 243,4 Z" fill="black" stroke="white" stroke-width="4.2"/>
      <path d="M240,24 L272,24 M241,32 L271,32" fill="none" stroke="white" stroke-width="2.6"/>

      <!-- 4 carved bamboo internode ridges -->
      <path d="M238,100 C248,96 264,96 274,100 M238,110 C248,114 264,114 274,110" fill="none" stroke="white" stroke-width="3.4"/>
      <path d="M238,194 C248,190 264,190 274,194 M238,204 C248,208 264,208 274,204" fill="none" stroke="white" stroke-width="3.4"/>
      <path d="M238,314 C248,310 264,310 274,314 M238,324 C248,328 264,328 274,324" fill="none" stroke="white" stroke-width="3.4"/>
      <path d="M238,418 C248,414 264,414 274,418 M238,428 C248,432 264,432 274,428" fill="none" stroke="white" stroke-width="3.4"/>

      <!-- Subtle specular rib lines -->
      <line x1="249" y1="42" x2="249" y2="90" stroke="white" stroke-width="2.0"/>
      <line x1="249" y1="122" x2="249" y2="182" stroke="white" stroke-width="2.0"/>

      <!-- 6 ringed finger holes (3 + 3) and 2 lower vents -->
      <circle cx="256" cy="230" r="5.8" fill="none" stroke="white" stroke-width="3.0"/>
      <circle cx="256" cy="256" r="5.8" fill="none" stroke="white" stroke-width="3.0"/>
      <circle cx="256" cy="282" r="5.8" fill="none" stroke="white" stroke-width="3.0"/>

      <circle cx="256" cy="348" r="5.8" fill="none" stroke="white" stroke-width="3.0"/>
      <circle cx="256" cy="374" r="5.8" fill="none" stroke="white" stroke-width="3.0"/>
      <circle cx="256" cy="400" r="5.8" fill="none" stroke="white" stroke-width="3.0"/>

      <circle cx="256" cy="448" r="4.2" fill="none" stroke="white" stroke-width="2.6"/>
      <circle cx="256" cy="468" r="4.2" fill="none" stroke="white" stroke-width="2.6"/>

      <!-- Lower carved jade bell collar -->
      <path d="M240,490 L272,490 M240,498 L272,498 M243,505 C250,512 262,512 269,505" fill="none" stroke="white" stroke-width="3.6"/>
    </g>

    <!-- Dot-free Pan Chang mystic knot & gracefully tapered split-tip tassel -->
    <g stroke-linecap="round" stroke-linejoin="round">
      <circle cx="315" cy="210" r="6" fill="black" stroke="black" stroke-width="5"/>
      <circle cx="315" cy="210" r="6" fill="none" stroke="white" stroke-width="3.4"/>
      <line x1="315" y1="216" x2="315" y2="227" stroke="white" stroke-width="3.2"/>
      ${cleanPanChangKnotMask(315, 250, 0.7)}
      <circle cx="315" cy="285" r="7.5" fill="black" stroke="black" stroke-width="5"/>
      <circle cx="315" cy="285" r="7.5" fill="none" stroke="white" stroke-width="3.6"/>
      <path d="M306,295 L324,295 L328,307 L302,307 Z" fill="black" stroke="white" stroke-width="3.2"/>
      <!-- Primary flowing silk ribbon ending in tapered Wuxia split point -->
      <path d="M305,308 C296,352 310,400 338,448 C316,422 292,390 290,352 C290,334 298,320 303,308" fill="black" stroke="black" stroke-width="6"/>
      <path d="M305,308 C296,352 310,400 338,448 C316,422 292,390 290,352 C290,334 298,320 303,308" fill="none" stroke="white" stroke-width="4.0"/>
      <!-- Distinct gracefully split secondary silk tail -->
      <path d="M324,308 C338,342 362,376 364,418 C354,404 342,386 334,368 C328,348 322,328 318,308" fill="black" stroke="black" stroke-width="6"/>
      <path d="M324,308 C338,342 362,376 364,418 C354,404 342,386 334,368 C328,348 322,328 318,308" fill="none" stroke="white" stroke-width="3.6"/>
      <path d="M312,316 C312,354 322,390 333,424" fill="none" stroke="white" stroke-width="2.1"/>
    </g>
  `)
}

function buildNecklaceSvg() {
  // Traditional carved circular Ngoc Boi bi-disc jade pendant with wide cloud ear-lugs,
  // clean annular Song cloud relief, dot-free Pan Chang knot, and graceful flared twin tassels.
  const annularScroll = (angle) => `
    <g transform="rotate(${angle} 256 260)">
      <path d="M256,170 C282,170 304,182 318,200 C328,214 322,232 308,228 C298,225 299,212 307,210" fill="none" stroke="white" stroke-width="3.4"/>
      <path d="M258,182 C280,182 298,192 310,206" fill="none" stroke="white" stroke-width="2.2"/>
      <path d="M276,198 C292,204 304,216 312,232 C317,242 329,240 330,229" fill="none" stroke="white" stroke-width="2.4"/>
    </g>`

  const sideEarLug = (flipX) => `
    <g transform="translate(256 260) scale(${flipX ? -1 : 1} 1) translate(-256 -260)">
      <path d="M366,222 C384,218 396,232 386,246 C398,252 398,268 386,274 C396,288 384,302 366,298" fill="black" stroke="black" stroke-width="8"/>
      <path d="M366,222 C384,218 396,232 386,246 C398,252 398,268 386,274 C396,288 384,302 366,298" fill="none" stroke="white" stroke-width="4.4"/>
      <path d="M372,238 C380,238 382,248 375,252 M372,282 C380,282 382,272 375,268" fill="none" stroke="white" stroke-width="2.2"/>
    </g>`

  return wrapMaskedLineArtSvg(`
    <g stroke-linecap="round" stroke-linejoin="round">
      <!-- Top braided suspension cord loop -->
      <path d="M238,76 C238,44 247,34 256,34 C265,34 274,44 274,76" fill="none" stroke="white" stroke-width="4.4"/>
      <path d="M245,76 C245,52 250,43 256,43 C262,43 267,52 267,76" fill="none" stroke="white" stroke-width="2.3"/>

      <!-- Dot-free woven Dong Tam / Pan Chang mystic knot -->
      ${cleanPanChangKnotMask(256, 102, 0.96)}

      <!-- Upper carved jade bead & Ruyi suspension crown -->
      <circle cx="256" cy="138" r="9.5" fill="black" stroke="black" stroke-width="6"/>
      <circle cx="256" cy="138" r="9.5" fill="none" stroke="white" stroke-width="4.2"/>
      <path d="M222,158 C234,142 278,142 290,158" fill="none" stroke="white" stroke-width="3.8"/>

      <!-- Ornate Song cloud ear-lugs flanking the circular bi-disc -->
      ${sideEarLug(false)}
      ${sideEarLug(true)}

      <!-- Substantial circular Ngoc Boi bi-disc medallion -->
      <circle cx="256" cy="260" r="112" fill="black" stroke="black" stroke-width="8"/>
      <circle cx="256" cy="260" r="112" fill="none" stroke="white" stroke-width="5.2"/>
      <circle cx="256" cy="260" r="100" fill="none" stroke="white" stroke-width="2.8"/>
      <circle cx="256" cy="260" r="46" fill="none" stroke="white" stroke-width="2.8"/>
      <circle cx="256" cy="260" r="33" fill="none" stroke="white" stroke-width="5.0"/>

      <!-- 4 symmetrical Song cloud relief curls strictly inside the annular channel (r=48..98) -->
      ${annularScroll(0)}
      ${annularScroll(90)}
      ${annularScroll(180)}
      ${annularScroll(270)}

      <!-- Lower sculpted Ruyi clasp cleanly positioned below continuous bi-disc rim -->
      <path d="M234,376 C244,386 268,386 278,376" fill="none" stroke="white" stroke-width="3.4"/>
      <circle cx="256" cy="393" r="9.5" fill="black" stroke="black" stroke-width="6"/>
      <circle cx="256" cy="393" r="9.5" fill="none" stroke="white" stroke-width="4.2"/>

      <path d="M242,394 L214,412 L234,420 Z" fill="black" stroke="white" stroke-width="3.2"/>
      <path d="M216,418 C196,442 184,462 194,484 C216,472 228,448 232,420" fill="black" stroke="black" stroke-width="6"/>
      <path d="M216,418 C196,442 184,462 194,484 C216,472 228,448 232,420" fill="none" stroke="white" stroke-width="4.0"/>
      <path d="M222,424 C212,446 202,462 198,476" fill="none" stroke="white" stroke-width="2.1"/>

      <path d="M270,394 L298,412 L278,420 Z" fill="black" stroke="white" stroke-width="3.2"/>
      <path d="M296,418 C316,442 328,462 318,484 C296,472 284,448 280,420" fill="black" stroke="black" stroke-width="6"/>
      <path d="M296,418 C316,442 328,462 318,484 C296,472 284,448 280,420" fill="none" stroke="white" stroke-width="4.0"/>
      <path d="M290,424 C300,446 310,462 314,476" fill="none" stroke="white" stroke-width="2.1"/>
    </g>
  `)
}

function buildLockWuxiaSvg() {
  // Antique brass & dark bronze Wuxia padlock with sculpted Song cloud relief and spiral filigree.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="shackleGrad" x1="18%" y1="10%" x2="82%" y2="90%">
      <stop offset="0%" stop-color="#fff0bc"/>
      <stop offset="30%" stop-color="#dbb054"/>
      <stop offset="68%" stop-color="#8b5c1c"/>
      <stop offset="100%" stop-color="#452a09"/>
    </linearGradient>
    <linearGradient id="brassBevel" x1="12%" y1="8%" x2="88%" y2="92%">
      <stop offset="0%" stop-color="#fff2c6"/>
      <stop offset="28%" stop-color="#e4b653"/>
      <stop offset="62%" stop-color="#a87221"/>
      <stop offset="100%" stop-color="#58370b"/>
    </linearGradient>
    <linearGradient id="bronzeBody" x1="20%" y1="10%" x2="80%" y2="90%">
      <stop offset="0%" stop-color="#573d22"/>
      <stop offset="45%" stop-color="#2f1e0e"/>
      <stop offset="100%" stop-color="#170d04"/>
    </linearGradient>
    <linearGradient id="goldRelief" x1="15%" y1="0%" x2="85%" y2="100%">
      <stop offset="0%" stop-color="#fff6cf"/>
      <stop offset="45%" stop-color="#e3b149"/>
      <stop offset="100%" stop-color="#875412"/>
    </linearGradient>
  </defs>

  <!-- Forged U-shackle -->
  <path d="M164,224 L164,158 C164,96 204,54 256,54 C308,54 348,96 348,158 L348,224 L306,224 L306,160 C306,120 284,96 256,96 C228,96 206,120 206,160 L206,224 Z" fill="url(#shackleGrad)" stroke="#160c04" stroke-width="6" stroke-linejoin="round"/>
  <path d="M178,208 L178,158 C178,106 212,68 256,68 C294,68 320,94 330,132" fill="none" stroke="#fff6d4" stroke-width="5" stroke-linecap="round" opacity="0.58"/>
  <rect x="150" y="192" width="68" height="28" rx="6" fill="url(#brassBevel)" stroke="#160c04" stroke-width="5"/>
  <rect x="294" y="192" width="68" height="28" rx="6" fill="url(#brassBevel)" stroke="#160c04" stroke-width="5"/>

  <!-- Ornate chamfered padlock housing -->
  <path d="M122,216 L390,216 L422,248 L422,416 L388,452 L124,452 L90,416 L90,248 Z" fill="url(#brassBevel)" stroke="#160c04" stroke-width="6" stroke-linejoin="round"/>
  <path d="M138,236 L374,236 L398,260 L398,404 L372,428 L140,428 L114,404 L114,260 Z" fill="url(#bronzeBody)" stroke="#160c04" stroke-width="4.5" stroke-linejoin="round"/>
  <path d="M144,244 L368,244 L390,266 L390,398 L368,420 L144,420 L122,398 L122,266 Z" fill="none" stroke="#c99335" stroke-width="2.5" opacity="0.68"/>

  <!-- 4 corner brass dome rivets -->
  <circle cx="112" cy="250" r="9" fill="url(#goldRelief)" stroke="#160c04" stroke-width="3.5"/>
  <circle cx="400" cy="250" r="9" fill="url(#goldRelief)" stroke="#160c04" stroke-width="3.5"/>
  <circle cx="112" cy="414" r="9" fill="url(#goldRelief)" stroke="#160c04" stroke-width="3.5"/>
  <circle cx="400" cy="414" r="9" fill="url(#goldRelief)" stroke="#160c04" stroke-width="3.5"/>

  <!-- Sculpted Song Ruyi cloud relief filigree with spiral volute curls -->
  <path d="M144,274 C140,254 166,246 184,260 C196,248 224,248 256,248 C288,248 316,248 328,260 C346,246 372,254 368,274 C362,286 346,284 340,276 C332,284 316,282 310,272 C294,264 276,262 256,262 C236,262 218,264 202,272 C196,282 180,284 172,276 C166,284 150,286 144,274 Z" fill="url(#goldRelief)" stroke="#160c04" stroke-width="3.2" stroke-linejoin="round"/>
  <path d="M158,272 C154,265 162,258 170,262 C174,264 173,270 168,270 M354,272 C358,265 350,258 342,262 C338,264 339,270 344,270" fill="none" stroke="#422607" stroke-width="2.4" stroke-linecap="round"/>

  <path d="M150,396 C148,414 172,418 190,404 C206,412 230,414 256,414 C282,414 306,412 322,404 C340,418 364,414 362,396 C356,384 340,386 334,394 C326,386 312,388 306,396 C290,402 272,402 256,402 C240,402 222,402 206,396 C200,388 186,386 178,394 C172,386 156,384 150,396 Z" fill="url(#goldRelief)" stroke="#160c04" stroke-width="3.2" stroke-linejoin="round"/>
  <path d="M164,397 C160,403 168,408 175,404 M348,397 C352,403 344,408 337,404" fill="none" stroke="#422607" stroke-width="2.4" stroke-linecap="round"/>

  <!-- Central octagonal Ruyi keyhole escutcheon -->
  <path d="M256,280 L300,305 L300,360 L256,388 L212,360 L212,305 Z" fill="url(#brassBevel)" stroke="#160c04" stroke-width="4.5" stroke-linejoin="round"/>
  <path d="M256,292 L290,311 L290,354 L256,376 L222,354 L222,311 Z" fill="#281809" stroke="#d49e3a" stroke-width="2.2"/>
  <path d="M256,304 C267,304 275,312 275,323 C275,330 270,337 263,340 L268,364 L244,364 L249,340 C242,337 237,330 237,323 C237,312 245,304 256,304 Z" fill="#0d0703" stroke="#cfa044" stroke-width="1.8" stroke-linejoin="round"/>
</svg>`
}

function buildShieldWuxiaSvg() {
  // Hexagonal dark bronze & gold-trimmed Wuxia guard shield with carved corner Song clouds and raised Ruyi boss.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="goldLit" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fff6cf"/>
      <stop offset="55%" stop-color="#e3b64f"/>
      <stop offset="100%" stop-color="#a8721e"/>
    </linearGradient>
    <linearGradient id="goldMid" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f2cd72"/>
      <stop offset="55%" stop-color="#c68f2c"/>
      <stop offset="100%" stop-color="#7c5012"/>
    </linearGradient>
    <linearGradient id="goldShadow" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#c99335"/>
      <stop offset="55%" stop-color="#875814"/>
      <stop offset="100%" stop-color="#4e3008"/>
    </linearGradient>
    <linearGradient id="plateLeft" x1="0%" y1="10%" x2="100%" y2="90%">
      <stop offset="0%" stop-color="#53473a"/>
      <stop offset="60%" stop-color="#332920"/>
      <stop offset="100%" stop-color="#1e1711"/>
    </linearGradient>
    <linearGradient id="plateRight" x1="0%" y1="10%" x2="100%" y2="90%">
      <stop offset="0%" stop-color="#3c3227"/>
      <stop offset="60%" stop-color="#221b15"/>
      <stop offset="100%" stop-color="#130f0b"/>
    </linearGradient>
    <radialGradient id="bossDome" cx="38%" cy="34%" r="68%">
      <stop offset="0%" stop-color="#fff2c2"/>
      <stop offset="30%" stop-color="#dfac42"/>
      <stop offset="72%" stop-color="#7c4e12"/>
      <stop offset="100%" stop-color="#381f05"/>
    </radialGradient>
    <linearGradient id="bossRelief" x1="20%" y1="0%" x2="80%" y2="100%">
      <stop offset="0%" stop-color="#fff9db"/>
      <stop offset="48%" stop-color="#eab84d"/>
      <stop offset="100%" stop-color="#966118"/>
    </linearGradient>
  </defs>

  <polygon points="256,50 422,118 406,332 256,462 106,332 90,118" fill="#171008" stroke="#0d0804" stroke-width="6" stroke-linejoin="round"/>

  <!-- 6 faceted directional metallic gold bevel border segments -->
  <polygon points="256,50 90,118 118,136 256,80" fill="url(#goldLit)" stroke="#171008" stroke-width="2.5" stroke-linejoin="round"/>
  <polygon points="256,50 422,118 394,136 256,80" fill="url(#goldMid)" stroke="#171008" stroke-width="2.5" stroke-linejoin="round"/>
  <polygon points="90,118 106,332 134,316 118,136" fill="url(#goldLit)" stroke="#171008" stroke-width="2.5" stroke-linejoin="round"/>
  <polygon points="422,118 406,332 378,316 394,136" fill="url(#goldShadow)" stroke="#171008" stroke-width="2.5" stroke-linejoin="round"/>
  <polygon points="106,332 256,462 256,426 134,316" fill="url(#goldMid)" stroke="#171008" stroke-width="2.5" stroke-linejoin="round"/>
  <polygon points="406,332 256,462 256,426 378,316" fill="url(#goldShadow)" stroke="#171008" stroke-width="2.5" stroke-linejoin="round"/>

  <!-- Dark bronze armor interior -->
  <polygon points="256,80 118,136 134,316 256,426" fill="url(#plateLeft)" stroke="#171008" stroke-width="2.5" stroke-linejoin="round"/>
  <polygon points="256,80 394,136 378,316 256,426" fill="url(#plateRight)" stroke="#171008" stroke-width="2.5" stroke-linejoin="round"/>
  <line x1="256" y1="82" x2="256" y2="424" stroke="#755d3e" stroke-width="3" opacity="0.65"/>

  <!-- Carved Song corner Ruyi scroll filigree inside bronze face -->
  <path d="M136,154 C146,138 170,136 184,148 C194,156 186,170 174,166 C168,164 168,156 172,154 C160,152 152,164 146,184 L138,194 Z" fill="url(#goldLit)" stroke="#171008" stroke-width="2.0" stroke-linejoin="round"/>
  <path d="M376,154 C366,138 342,136 328,148 C318,156 326,170 338,166 C344,164 344,156 340,154 C352,152 360,164 366,184 L374,194 Z" fill="url(#goldMid)" stroke="#171008" stroke-width="2.0" stroke-linejoin="round"/>
  <path d="M150,310 C166,336 196,362 228,376 C216,356 202,340 186,324 C178,316 164,310 150,310 Z" fill="url(#goldMid)" stroke="#171008" stroke-width="2.0" stroke-linejoin="round"/>
  <path d="M362,310 C346,336 316,362 284,376 C296,356 310,340 326,324 C334,316 348,310 362,310 Z" fill="url(#goldShadow)" stroke="#171008" stroke-width="2.0" stroke-linejoin="round"/>

  <!-- 6 gold dome rivets -->
  <circle cx="256" cy="88" r="7" fill="url(#goldLit)" stroke="#171008" stroke-width="2.5"/>
  <circle cx="126" cy="142" r="7" fill="url(#goldLit)" stroke="#171008" stroke-width="2.5"/>
  <circle cx="386" cy="142" r="7" fill="url(#goldLit)" stroke="#171008" stroke-width="2.5"/>
  <circle cx="140" cy="312" r="7" fill="url(#goldLit)" stroke="#171008" stroke-width="2.5"/>
  <circle cx="372" cy="312" r="7" fill="url(#goldLit)" stroke="#171008" stroke-width="2.5"/>
  <circle cx="256" cy="416" r="7" fill="url(#goldLit)" stroke="#171008" stroke-width="2.5"/>

  <!-- Central raised 3D metallic boss with imperial Ruyi cloud crest -->
  <circle cx="256" cy="244" r="78" fill="url(#goldShadow)" stroke="#130b04" stroke-width="5"/>
  <circle cx="256" cy="244" r="65" fill="#21170d" stroke="#dfb04e" stroke-width="3"/>
  <circle cx="256" cy="244" r="54" fill="url(#bossDome)" stroke="#171008" stroke-width="4"/>

  <!-- Regal embossed Song Ruyi lotus-cloud crest (no cartoon face) -->
  <path d="M256,204 C272,204 282,216 276,228 C294,224 306,238 296,254 C288,266 272,262 266,252 C262,262 256,272 256,280 C256,272 250,262 246,252 C240,262 224,266 216,254 C206,238 218,224 236,228 C230,216 240,204 256,204 Z" fill="url(#bossRelief)" stroke="#3d2305" stroke-width="3.0" stroke-linejoin="round"/>
  <path d="M256,216 L265,232 L256,248 L247,232 Z" fill="#fff7d4" stroke="#4d2c07" stroke-width="2.2" stroke-linejoin="round"/>
  <path d="M225,248 C221,242 226,234 234,236 M287,248 C291,242 286,234 278,236" fill="none" stroke="#4d2c07" stroke-width="2.2" stroke-linecap="round"/>
</svg>`
}

function buildToTamSvg() {
  // Lustrous warm ivory mulberry silk skein tied with crimson-gold cord beside two golden silkworm cocoons.
  // Zero floating background shadow blotch outside the silhouette.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="ivorySilk" x1="15%" y1="10%" x2="85%" y2="90%">
      <stop offset="0%" stop-color="#fffef9"/>
      <stop offset="32%" stop-color="#f6ebce"/>
      <stop offset="68%" stop-color="#ddc28a"/>
      <stop offset="100%" stop-color="#9e7c44"/>
    </linearGradient>
    <linearGradient id="ivoryLoop" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="48%" stop-color="#efe0ba"/>
      <stop offset="100%" stop-color="#b59457"/>
    </linearGradient>
    <linearGradient id="crimsonCord" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ef5a47"/>
      <stop offset="48%" stop-color="#b81e1a"/>
      <stop offset="100%" stop-color="#610b0a"/>
    </linearGradient>
    <linearGradient id="goldTrim" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fff4c4"/>
      <stop offset="50%" stop-color="#e3ae43"/>
      <stop offset="100%" stop-color="#8b5a14"/>
    </linearGradient>
    <radialGradient id="cocoonGold" cx="35%" cy="30%" r="72%">
      <stop offset="0%" stop-color="#fff7cf"/>
      <stop offset="35%" stop-color="#f0c358"/>
      <stop offset="76%" stop-color="#be811c"/>
      <stop offset="100%" stop-color="#6c3f06"/>
    </radialGradient>
    <clipPath id="skeinClip">
      <path d="M168,78 C196,62 240,62 268,78 C294,94 294,148 264,204 L254,234 L268,274 C296,332 292,388 262,406 C234,424 194,424 168,406 C142,388 138,332 166,274 L182,234 L168,204 C138,148 140,94 168,78 Z"/>
    </clipPath>
  </defs>

  <!-- Mulberry silk skein (bo to tam) with fine lustrous twisted filament highlights -->
  <g transform="rotate(-26 218 240)">
    <path d="M168,78 C196,62 240,62 268,78 C294,94 294,148 264,204 L254,234 L268,274 C296,332 292,388 262,406 C234,424 194,424 168,406 C142,388 138,332 166,274 L182,234 L168,204 C138,148 140,94 168,78 Z" fill="url(#ivorySilk)" stroke="#382510" stroke-width="5.5" stroke-linejoin="round"/>
    <g clip-path="url(#skeinClip)">
      <path d="M192,100 C178,128 184,166 208,214 L236,264 C260,314 262,360 242,390" fill="none" stroke="url(#ivoryLoop)" stroke-width="11" stroke-linecap="round"/>
      <path d="M242,100 C256,128 248,166 226,214 L200,264 C176,314 174,360 194,390" fill="none" stroke="#c8ab72" stroke-width="9" stroke-linecap="round" opacity="0.72"/>
      <!-- Fine spun silk filament sheen lines -->
      <path d="M166,104 C158,144 178,184 210,232 C240,278 256,334 246,380" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" opacity="0.86"/>
      <path d="M178,94 C172,134 192,176 220,226 C248,274 266,330 256,386" fill="none" stroke="#fffef7" stroke-width="2.0" stroke-linecap="round" opacity="0.72"/>
      <path d="M214,84 C236,104 242,144 218,204 C194,264 188,336 206,390" fill="none" stroke="#fffef7" stroke-width="2.6" stroke-linecap="round" opacity="0.78"/>
      <path d="M232,88 C254,110 258,148 232,208 C206,268 198,334 218,392" fill="none" stroke="#a68148" stroke-width="1.8" stroke-linecap="round" opacity="0.46"/>
      <path d="M188,118 C196,158 214,198 232,238" fill="none" stroke="#9e7a44" stroke-width="1.8" stroke-linecap="round" opacity="0.45"/>
      <!-- Contact shadow cast ONLY onto the silk skein itself behind the cocoons -->
      <ellipse cx="268" cy="346" rx="52" ry="64" transform="rotate(26 268 346)" fill="#3b2209" opacity="0.28"/>
    </g>

    <!-- Crimson-gold binding cord & curved knot ribbons -->
    <path d="M170,214 C198,224 238,224 266,214 L268,246 C238,256 198,256 168,246 Z" fill="url(#crimsonCord)" stroke="#2e0706" stroke-width="4.5" stroke-linejoin="round"/>
    <path d="M171,218 C198,228 238,228 265,218" fill="none" stroke="url(#goldTrim)" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M170,242 C198,252 238,252 266,242" fill="none" stroke="url(#goldTrim)" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M234,248 C252,272 268,290 284,300 C276,308 268,312 260,308 C246,294 236,274 226,252 Z" fill="url(#crimsonCord)" stroke="#2e0706" stroke-width="3.5" stroke-linejoin="round"/>
    <path d="M220,248 C212,278 198,302 184,320 C192,326 202,326 208,318 C218,298 224,274 228,252 Z" fill="url(#crimsonCord)" stroke="#2e0706" stroke-width="3.5" stroke-linejoin="round"/>
    <ellipse cx="225" cy="238" rx="14" ry="12" fill="url(#crimsonCord)" stroke="#2e0706" stroke-width="4"/>
    <ellipse cx="225" cy="238" rx="10" ry="8" fill="none" stroke="url(#goldTrim)" stroke-width="2.4"/>
  </g>

  <!-- Back plump golden silkworm cocoon -->
  <g transform="translate(324 316) rotate(22)">
    <path d="M0,-62 C33,-62 46,-32 42,0 C46,34 32,64 0,64 C-32,64 -46,34 -42,0 C-46,-32 -33,-62 0,-62 Z" fill="url(#cocoonGold)" stroke="#2d1805" stroke-width="5" stroke-linejoin="round"/>
    <path d="M-24,-34 C-6,-22 14,-6 28,16 M-28,-6 C-8,10 12,26 24,44 M24,-36 C4,-18 -14,4 -26,28" fill="none" stroke="#fff3c2" stroke-width="1.6" stroke-linecap="round" opacity="0.32"/>
    <ellipse cx="-14" cy="-24" rx="9" ry="18" transform="rotate(-14 -14 -24)" fill="#fffbe6" opacity="0.34"/>
  </g>

  <!-- Front plump golden silkworm cocoon -->
  <g transform="translate(376 376) rotate(-42)">
    <path d="M0,-66 C35,-66 49,-34 44,0 C49,36 34,68 0,68 C-34,68 -49,36 -44,0 C-49,-34 -35,-66 0,-66 Z" fill="url(#cocoonGold)" stroke="#2d1805" stroke-width="5" stroke-linejoin="round"/>
    <path d="M-24,-38 C-6,-24 16,-8 28,16 M-28,-6 C-8,10 14,26 24,46 M24,-38 C4,-20 -14,2 -26,28" fill="none" stroke="#fff5cf" stroke-width="1.6" stroke-linecap="round" opacity="0.36"/>
    <ellipse cx="-14" cy="-26" rx="10" ry="20" transform="rotate(-14 -14 -26)" fill="#fffbe6" opacity="0.46"/>
  </g>
</svg>`
}

function buildMpCostSvg() {
  // Luminous azure-cyan swirling Noi Luc qi droplet/orb with tapered calligraphic spirit wisps.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="outerAura" cx="50%" cy="62%" r="48%">
      <stop offset="40%" stop-color="#35e2ff" stop-opacity="0.32"/>
      <stop offset="72%" stop-color="#0b86e6" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#062e66" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="qiDropGrad" cx="44%" cy="64%" r="58%">
      <stop offset="0%" stop-color="#ecfeff"/>
      <stop offset="28%" stop-color="#7ef2ff"/>
      <stop offset="62%" stop-color="#14a7ef"/>
      <stop offset="88%" stop-color="#0a54a6"/>
      <stop offset="100%" stop-color="#05214d"/>
    </radialGradient>
    <linearGradient id="wispRibbon" x1="20%" y1="0%" x2="80%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.96"/>
      <stop offset="55%" stop-color="#8cf4ff" stop-opacity="0.86"/>
      <stop offset="100%" stop-color="#16b0ff" stop-opacity="0.15"/>
    </linearGradient>
    <filter id="softGlow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="5"/>
    </filter>
  </defs>

  <circle cx="256" cy="296" r="188" fill="url(#outerAura)"/>

  <!-- Main azure-cyan qi droplet/orb silhouette -->
  <path d="M256,64 C282,124 388,224 388,318 C388,396 329,446 256,446 C183,446 124,396 124,318 C124,224 230,124 256,64 Z" fill="url(#qiDropGrad)" stroke="#051c3d" stroke-width="5.5" stroke-linejoin="round"/>

  <ellipse cx="254" cy="322" rx="74" ry="74" fill="#b4faff" opacity="0.46" filter="url(#softGlow)"/>

  <!-- Organic tapered S-spiral qi vortex ribbons wrapping cleanly to sharp points -->
  <path d="M256,118 C222,190 218,248 252,276 C284,302 328,288 342,248 C334,306 288,334 240,308 C196,284 198,214 256,118 Z" fill="url(#wispRibbon)" opacity="0.90"/>
  <path d="M164,296 C158,368 214,424 284,410 C324,402 348,374 356,336 C332,374 286,392 240,380 C196,368 174,334 164,296 Z" fill="url(#wispRibbon)" opacity="0.86"/>
  <path d="M255,252 C278,216 282,174 264,142 C272,178 268,216 255,252 Z" fill="#ffffff" opacity="0.82"/>
  <path d="M196,318 C212,352 250,366 290,348 C254,356 218,342 196,318 Z" fill="#ffffff" opacity="0.78"/>

  <!-- Glassy meniscus specular highlight & rising qi motes -->
  <path d="M222,158 C178,212 150,262 150,314 C150,342 158,364 174,380 C166,358 162,336 164,312 C166,262 192,214 222,158 Z" fill="#ffffff" opacity="0.68"/>
  <circle cx="256" cy="144" r="4.5" fill="#ffffff" opacity="0.92"/>
  <circle cx="232" cy="216" r="3.6" fill="#ffffff" opacity="0.88"/>
  <circle cx="288" cy="236" r="3.4" fill="#d8fcff" opacity="0.86"/>
  <circle cx="252" cy="318" r="14" fill="#ffffff" opacity="0.76" filter="url(#softGlow)"/>
</svg>`
}

const ICON_SPECS = [
  { filename: 'equipment-slot-weapon-saber-v1.png', kind: 'line', buildSvg: buildSaberSvg },
  { filename: 'equipment-slot-weapon-spear_staff-v1.png', kind: 'line', buildSvg: buildSpearStaffSvg },
  { filename: 'equipment-slot-weapon-fist-v1.png', kind: 'line', buildSvg: buildFistSvg },
  { filename: 'equipment-slot-weapon-dual_dagger-v1.png', kind: 'line', buildSvg: buildDualDaggerSvg },
  { filename: 'equipment-slot-weapon-hidden_flute-v1.png', kind: 'line', buildSvg: buildHiddenFluteSvg },
  { filename: 'equipment-slot-necklace-v1.png', kind: 'line', buildSvg: buildNecklaceSvg },
  { filename: 'icon-lock-wuxia-v1.png', kind: 'shaded', buildSvg: buildLockWuxiaSvg },
  { filename: 'icon-shield-wuxia-v1.png', kind: 'shaded', buildSvg: buildShieldWuxiaSvg },
  { filename: 'icon-to-tam-v1.png', kind: 'shaded', buildSvg: buildToTamSvg },
  { filename: 'icon-mp-cost-v1.png', kind: 'shaded', buildSvg: buildMpCostSvg },
]

async function launchPlaywrightBrowser() {
  const explicitChannel = process.env.PLAYWRIGHT_CHANNEL?.trim()
  const candidates = explicitChannel
    ? [{ headless: true, channel: explicitChannel }]
    : process.platform === 'win32'
      ? [
          { headless: true, channel: 'msedge' },
          { headless: true, channel: 'chrome' },
          { headless: true },
        ]
      : [{ headless: true }, { headless: true, channel: 'chrome' }, { headless: true, channel: 'msedge' }]

  let lastError = null
  for (const opts of candidates) {
    try {
      return await chromium.launch(opts)
    } catch (err) {
      lastError = err
    }
  }
  throw lastError ?? new Error('Unable to launch headless Chromium/Edge via Playwright')
}

function auditGeneratedIcon(spec, outPath) {
  const buf = fs.readFileSync(outPath)
  const { width, height, pixels } = decodeRgbaPng(buf)
  if (width !== FINAL_SIZE || height !== FINAL_SIZE) {
    throw new Error(`${spec.filename}: expected 256x256, got ${width}x${height}`)
  }

  const cornerAlpha = pixels[3]
  if (cornerAlpha !== 0) {
    throw new Error(`${spec.filename}: expected (0,0) alpha 0, got ${cornerAlpha}`)
  }

  let borderMax = 0
  for (let i = 0; i < FINAL_SIZE; i += 1) {
    borderMax = Math.max(
      borderMax,
      pixels[i * 4 + 3],
      pixels[((FINAL_SIZE - 1) * FINAL_SIZE + i) * 4 + 3],
      pixels[i * FINAL_SIZE * 4 + 3],
      pixels[(i * FINAL_SIZE + (FINAL_SIZE - 1)) * 4 + 3],
    )
  }
  if (borderMax !== 0) {
    throw new Error(`${spec.filename}: non-zero border alpha max=${borderMax}`)
  }

  // Enforce zero pinholes across solid shaded icons; line-art silhouettes naturally enclose interior pockets.
  const pinholes = spec.kind === 'shaded' ? countInteriorPinholes(width, height, pixels, 40) : []
  if (pinholes.length > 0) {
    throw new Error(`${spec.filename}: detected shaded interior pinholes <=40px: ${pinholes.join(',')}`)
  }

  return {
    name: spec.filename,
    kind: spec.kind,
    sizeKb: Math.round((buf.length / 1024) * 10) / 10,
    corner00Alpha: cornerAlpha,
    borderMaxAlpha: borderMax,
    pinholes: pinholes.length,
  }
}

async function main() {
  fs.mkdirSync(CONTROLS_DIR, { recursive: true })
  const browser = await launchPlaywrightBrowser()

  try {
    const page = await browser.newPage({
      viewport: { width: SUPERSAMPLE_SIZE, height: SUPERSAMPLE_SIZE },
      deviceScaleFactor: 1,
    })

    for (const spec of ICON_SPECS) {
      const svgMarkup = spec.buildSvg()
      await page.setContent(
        `<!doctype html><html><body style="margin:0;padding:0;background:transparent;overflow:hidden">${svgMarkup}</body></html>`,
      )
      const raw512 = await page.screenshot({ type: 'png', omitBackground: true })
      const decoded512 = decodeRgbaPng(raw512)
      if (decoded512.width !== SUPERSAMPLE_SIZE || decoded512.height !== SUPERSAMPLE_SIZE) {
        throw new Error(`${spec.filename}: expected 512x512 screenshot, got ${decoded512.width}x${decoded512.height}`)
      }

      const down256 = downsample2xPremultiplied(decoded512.width, decoded512.height, decoded512.pixels)
      const outPng = encodeRgbaPng(down256.width, down256.height, down256.pixels)
      const outPath = path.join(CONTROLS_DIR, spec.filename)
      fs.writeFileSync(outPath, outPng)

      const report = auditGeneratedIcon(spec, outPath)
      console.log('[icon]', JSON.stringify(report))
    }
  } finally {
    await browser.close()
  }
}

main().catch((err) => {
  console.error('[generate_equipment_slot_icons] failed:', err)
  process.exitCode = 1
})
