// Local $0 Node DSP synthesizer for Slice C Sect Climax SFX WAV (-12 LUFS, peak <= -1 dBFS).
// Synthesizes sfx_climax_phuc_ma_con.wav (resonant bronze vajra staff slam + Shaolin temple bell chime)
// and updates public/assets/audio/audio-manifest.json in-place.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const AUDIO_DIR = path.join(REPO_ROOT, 'public', 'assets', 'audio')
const COMBAT_DIR = path.join(AUDIO_DIR, 'combat')
const MANIFEST_PATH = path.join(AUDIO_DIR, 'audio-manifest.json')

const SR = 44100
const CHANNELS = 2
const TARGET_LUFS = -12.0
const MAX_PEAK_LINEAR = Math.pow(10, -1.0 / 20.0)

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeStereo(durationSec) {
  const n = Math.max(1, Math.round(durationSec * SR))
  return { n, left: new Float64Array(n), right: new Float64Array(n) }
}

function biquadFilter(input, b0, b1, b2, a1, a2) {
  const out = new Float64Array(input.length)
  let x1 = 0
  let x2 = 0
  let y1 = 0
  let y2 = 0
  for (let i = 0; i < input.length; i += 1) {
    const x0 = input[i]
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    out[i] = y0
    x2 = x1
    x1 = x0
    y2 = y1
    y1 = y0
  }
  return out
}

function bandpass(input, freqHz, q) {
  const w0 = (2 * Math.PI * freqHz) / SR
  const alpha = Math.sin(w0) / (2 * q)
  const cosW0 = Math.cos(w0)
  const a0 = 1 + alpha
  return biquadFilter(input, alpha / a0, 0, -alpha / a0, (-2 * cosW0) / a0, (1 - alpha) / a0)
}

function lowpass(input, freqHz, q = 0.707) {
  const w0 = (2 * Math.PI * freqHz) / SR
  const alpha = Math.sin(w0) / (2 * q)
  const cosW0 = Math.cos(w0)
  const a0 = 1 + alpha
  return biquadFilter(
    input,
    ((1 - cosW0) / 2) / a0,
    (1 - cosW0) / a0,
    ((1 - cosW0) / 2) / a0,
    (-2 * cosW0) / a0,
    (1 - alpha) / a0,
  )
}

function kWeightChannel(samples) {
  const pre = biquadFilter(
    samples,
    1.5308412300498355,
    -2.6509799951536985,
    1.1690790799210682,
    -1.6636551132560204,
    0.7125954280732254,
  )
  return biquadFilter(pre, 1.0, -2.0, 1.0, -1.9891696736297957, 0.9891990357870394)
}

function measureLufs(left, right) {
  const kl = kWeightChannel(left)
  const kr = kWeightChannel(right)
  let sumSq = 0
  for (let i = 0; i < left.length; i += 1) sumSq += kl[i] * kl[i] + kr[i] * kr[i]
  return -0.691 + 10 * Math.log10(Math.max(1e-12, sumSq / left.length))
}

function softLimit(x, ceiling) {
  const ax = Math.abs(x)
  const knee = ceiling * 0.88
  if (ax <= knee) return x
  const over = (ax - knee) / (ceiling - knee)
  return Math.sign(x) * Math.min(ceiling, knee + (ceiling - knee) * Math.tanh(over))
}

function normalizeAndMaster(buf, targetLufs = TARGET_LUFS) {
  const { n, left, right } = buf
  let dcL = 0
  let dcR = 0
  for (let i = 0; i < n; i += 1) {
    dcL += left[i]
    dcR += right[i]
  }
  dcL /= n
  dcR /= n
  const fadeIn = Math.min(Math.round(0.003 * SR), Math.floor(n / 8))
  const fadeOut = Math.min(Math.round(0.03 * SR), Math.floor(n / 4))
  for (let i = 0; i < n; i += 1) {
    let env = 1
    if (i < fadeIn) env *= i / fadeIn
    if (i >= n - fadeOut) env *= (n - 1 - i) / fadeOut
    left[i] = (left[i] - dcL) * env
    right[i] = (right[i] - dcR) * env
  }
  for (let iter = 0; iter < 5; iter += 1) {
    const gain = Math.pow(10, (targetLufs - measureLufs(left, right)) / 20)
    for (let i = 0; i < n; i += 1) {
      left[i] = softLimit(left[i] * gain, MAX_PEAK_LINEAR)
      right[i] = softLimit(right[i] * gain, MAX_PEAK_LINEAR)
    }
  }
  let peak = 0
  for (let i = 0; i < n; i += 1) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
  if (peak > MAX_PEAK_LINEAR) {
    const scale = MAX_PEAK_LINEAR / peak
    for (let i = 0; i < n; i += 1) {
      left[i] *= scale
      right[i] *= scale
    }
    peak = MAX_PEAK_LINEAR
  }
  return { lufs: measureLufs(left, right), peakDbfs: 20 * Math.log10(Math.max(1e-9, peak)) }
}

function writeStereoWav16(filePath, left, right) {
  const n = left.length
  const dataBytes = n * CHANNELS * 2
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + dataBytes, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(CHANNELS, 22)
  buffer.writeUInt32LE(SR, 24)
  buffer.writeUInt32LE(SR * CHANNELS * 2, 28)
  buffer.writeUInt16LE(CHANNELS * 2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(dataBytes, 40)
  let offset = 44
  for (let i = 0; i < n; i += 1) {
    buffer.writeInt16LE(Math.round(Math.max(-1, Math.min(1, left[i])) * 32767), offset)
    offset += 2
    buffer.writeInt16LE(Math.round(Math.max(-1, Math.min(1, right[i])) * 32767), offset)
    offset += 2
  }
  fs.writeFileSync(filePath, buffer)
  return buffer.length
}

function buildNoise(n, seed) {
  const rand = mulberry32(seed)
  const out = new Float64Array(n)
  for (let i = 0; i < n; i += 1) out[i] = rand() * 2 - 1
  return out
}

// sfx_climax_phuc_ma_con: Heavy iron-wood vajra staff ground slam + resonant Shaolin temple bell chime (0.70s).
function synthPhucMaConClimax() {
  const buf = makeStereo(0.70)
  const woodCrackL = bandpass(buildNoise(buf.n, 701), 1650, 1.8)
  const woodCrackR = bandpass(buildNoise(buf.n, 702), 1820, 1.8)
  const earthRumbleL = lowpass(buildNoise(buf.n, 703), 520, 0.9)
  const earthRumbleR = lowpass(buildNoise(buf.n, 704), 560, 0.9)
  const ringSweepL = bandpass(buildNoise(buf.n, 705), 3200, 3.0)
  const ringSweepR = bandpass(buildNoise(buf.n, 706), 3480, 3.0)

  const bellPartials = [
    { ratio: 1.0, amp: 0.46, decay: 2.6 },
    { ratio: 1.498, amp: 0.34, decay: 3.1 },
    { ratio: 2.012, amp: 0.28, decay: 3.8 },
    { ratio: 2.756, amp: 0.20, decay: 4.7 },
    { ratio: 3.62, amp: 0.14, decay: 5.8 },
    { ratio: 4.54, amp: 0.09, decay: 7.2 },
  ]
  const baseBellHz = 220.0 // Resonant A3 bronze temple bell

  let phSlam = 0
  let phIron = 0
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SR
    // Heavy staff butt slam into stone (0..0.16s)
    const slamHz = 185 * Math.exp(-t * 19.5) + 46
    phSlam += (2 * Math.PI * slamHz) / SR
    const slam = Math.tanh(Math.sin(phSlam) * 1.9) * Math.min(1, t / 0.0025) * Math.exp(-t * 6.2) * 0.95

    // Metallic iron-capped staff shaft ring (khanh-ring overtone)
    const ironHz = 540 * Math.exp(-t * 4.5) + 392
    phIron += (2 * Math.PI * ironHz) / SR
    const ironRing = (Math.sin(phIron) * 0.34 + Math.sin(phIron * 2.13) * 0.18) * Math.min(1, t / 0.004) * Math.exp(-t * 9.8)

    // Shaolin bronze temple bell harmonics blooming immediately from the slam
    let bellL = 0
    let bellR = 0
    const bellAtk = Math.min(1, t / 0.008)
    for (let k = 0; k < bellPartials.length; k += 1) {
      const p = bellPartials[k]
      const f = baseBellHz * p.ratio
      const env = bellAtk * Math.exp(-t * p.decay)
      const shimmer = 1 + 0.0035 * Math.sin(2 * Math.PI * (4.2 + k * 0.8) * t)
      bellL += Math.sin(2 * Math.PI * f * t * shimmer) * p.amp * env
      bellR += Math.sin(2 * Math.PI * f * 1.0038 * t * shimmer + 0.35 * k) * p.amp * env
    }

    const crackEnv = Math.exp(-t * 28)
    const rumbleEnv = Math.min(1, t / 0.004) * Math.exp(-t * 7.8)
    const windEnv = Math.min(1, t / 0.01) * Math.exp(-t * 5.2)

    buf.left[i] = slam + ironRing + bellL * 0.68 + woodCrackL[i] * crackEnv * 0.62 + earthRumbleL[i] * rumbleEnv * 0.50 + ringSweepL[i] * windEnv * 0.24
    buf.right[i] = slam + ironRing * 0.96 + bellR * 0.68 + woodCrackR[i] * crackEnv * 0.62 + earthRumbleR[i] * rumbleEnv * 0.50 + ringSweepR[i] * windEnv * 0.24
  }
  return buf
}

function main() {
  fs.mkdirSync(COMBAT_DIR, { recursive: true })
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  const buf = synthPhucMaConClimax()
  const stats = normalizeAndMaster(buf, TARGET_LUFS)
  const id = 'sfx_climax_phuc_ma_con'
  const relFile = `combat/${id}.wav`
  const outPath = path.join(AUDIO_DIR, relFile)
  const bytes = writeStereoWav16(outPath, buf.left, buf.right)
  const durationSec = Number((buf.n / SR).toFixed(3))
  const entry = {
    id,
    category: 'combat',
    file: relFile,
    format: 'wav',
    bytes,
    role: 'Thieu Lam Phuc Ma Thap Bat Con climax bronze vajra staff slam + temple bell chime',
    source: `dsp-synth:wuxia-climax/${id}.wav`,
    channels: CHANNELS,
    sampleRateHz: SR,
    durationSec,
  }
  const idx = manifest.entries.findIndex((e) => e.id === id)
  if (idx >= 0) manifest.entries[idx] = entry
  else manifest.entries.push(entry)

  const categories = {}
  for (const e of manifest.entries) categories[e.category] = (categories[e.category] ?? 0) + 1
  manifest.totalFiles = manifest.entries.length
  manifest.categories = categories
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  console.log(`[SECT CLIMAX SFX] ${id}.wav -> ${bytes} B, ${durationSec}s, ${stats.lufs.toFixed(2)} LUFS, peak ${stats.peakDbfs.toFixed(2)} dBFS (totalFiles=${manifest.totalFiles})`)
}

main()
