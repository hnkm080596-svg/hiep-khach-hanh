// Local $0 Node DSP synthesizer for 6 Wuxia Boss SFX WAVs (-12 LUFS, peak <= -1 dBFS).
// Updates public/assets/audio/audio-manifest.json in-place while preserving existing entries.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const AUDIO_DIR = path.join(REPO_ROOT, 'public', 'assets', 'audio');
const COMBAT_DIR = path.join(AUDIO_DIR, 'combat');
const MANIFEST_PATH = path.join(AUDIO_DIR, 'audio-manifest.json');

const SR = 44100;
const CHANNELS = 2;
const TARGET_LUFS = -12.0;
const MAX_PEAK_LINEAR = Math.pow(10, -1.0 / 20.0); // -1.0 dBFS (~0.891)

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeStereo(durationSec) {
  const n = Math.max(1, Math.round(durationSec * SR));
  return { n, left: new Float64Array(n), right: new Float64Array(n) };
}

function biquadFilter(input, b0, b1, b2, a1, a2) {
  const out = new Float64Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i += 1) {
    const x0 = input[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
}

function bandpass(input, freqHz, q) {
  const w0 = (2 * Math.PI * freqHz) / SR;
  const alpha = Math.sin(w0) / (2 * q);
  const cosW0 = Math.cos(w0);
  const a0 = 1 + alpha;
  return biquadFilter(
    input,
    alpha / a0,
    0,
    -alpha / a0,
    (-2 * cosW0) / a0,
    (1 - alpha) / a0,
  );
}

function lowpass(input, freqHz, q = 0.707) {
  const w0 = (2 * Math.PI * freqHz) / SR;
  const alpha = Math.sin(w0) / (2 * q);
  const cosW0 = Math.cos(w0);
  const a0 = 1 + alpha;
  return biquadFilter(
    input,
    ((1 - cosW0) / 2) / a0,
    (1 - cosW0) / a0,
    ((1 - cosW0) / 2) / a0,
    (-2 * cosW0) / a0,
    (1 - alpha) / a0,
  );
}

function highpass(input, freqHz, q = 0.707) {
  const w0 = (2 * Math.PI * freqHz) / SR;
  const alpha = Math.sin(w0) / (2 * q);
  const cosW0 = Math.cos(w0);
  const a0 = 1 + alpha;
  return biquadFilter(
    input,
    ((1 + cosW0) / 2) / a0,
    (-(1 + cosW0)) / a0,
    ((1 + cosW0) / 2) / a0,
    (-2 * cosW0) / a0,
    (1 - alpha) / a0,
  );
}

// ITU-R BS.1770-4 K-weighting coefficients adapted for 44.1 kHz via bilinear transform.
function kWeightChannel(samples) {
  // Stage 1: +4 dB high-shelf at ~1681 Hz
  const pre = biquadFilter(
    samples,
    1.5308412300498355,
    -2.6509799951536985,
    1.1690790799210682,
    -1.6636551132560204,
    0.7125954280732254,
  );
  // Stage 2: RLB high-pass at ~38 Hz
  return biquadFilter(
    pre,
    1.0,
    -2.0,
    1.0,
    -1.9891696736297957,
    0.9891990357870394,
  );
}

function measureLufs(left, right) {
  const kl = kWeightChannel(left);
  const kr = kWeightChannel(right);
  const n = left.length;
  let sumSq = 0;
  for (let i = 0; i < n; i += 1) {
    sumSq += kl[i] * kl[i] + kr[i] * kr[i];
  }
  const meanPower = Math.max(1e-12, sumSq / n);
  return -0.691 + 10 * Math.log10(meanPower);
}

function softLimit(x, ceiling) {
  const ax = Math.abs(x);
  const knee = ceiling * 0.88;
  if (ax <= knee) return x;
  const over = (ax - knee) / (ceiling - knee);
  const compressed = knee + (ceiling - knee) * Math.tanh(over);
  return Math.sign(x) * Math.min(ceiling, compressed);
}

function normalizeAndMaster(buf, targetLufs = TARGET_LUFS) {
  const { n, left, right } = buf;
  // Remove DC offset and apply short fade-in/out to prevent clicks.
  let dcL = 0;
  let dcR = 0;
  for (let i = 0; i < n; i += 1) {
    dcL += left[i];
    dcR += right[i];
  }
  dcL /= n;
  dcR /= n;
  const fadeIn = Math.min(Math.round(0.004 * SR), Math.floor(n / 8));
  const fadeOut = Math.min(Math.round(0.025 * SR), Math.floor(n / 4));
  for (let i = 0; i < n; i += 1) {
    let env = 1;
    if (i < fadeIn) env *= i / fadeIn;
    if (i >= n - fadeOut) env *= (n - 1 - i) / fadeOut;
    left[i] = (left[i] - dcL) * env;
    right[i] = (right[i] - dcR) * env;
  }

  // Iterative LUFS + true-peak ceiling convergence.
  for (let iter = 0; iter < 5; iter += 1) {
    const lufs = measureLufs(left, right);
    const gainDb = targetLufs - lufs;
    const gain = Math.pow(10, gainDb / 20);
    for (let i = 0; i < n; i += 1) {
      left[i] = softLimit(left[i] * gain, MAX_PEAK_LINEAR);
      right[i] = softLimit(right[i] * gain, MAX_PEAK_LINEAR);
    }
  }

  let peak = 0;
  for (let i = 0; i < n; i += 1) {
    const al = Math.abs(left[i]);
    const ar = Math.abs(right[i]);
    if (al > peak) peak = al;
    if (ar > peak) peak = ar;
  }
  if (peak > MAX_PEAK_LINEAR) {
    const scale = MAX_PEAK_LINEAR / peak;
    for (let i = 0; i < n; i += 1) {
      left[i] *= scale;
      right[i] *= scale;
    }
    peak = MAX_PEAK_LINEAR;
  }

  return {
    lufs: measureLufs(left, right),
    peakDbfs: 20 * Math.log10(Math.max(1e-9, peak)),
  };
}

function writeStereoWav16(filePath, left, right) {
  const n = left.length;
  const dataBytes = n * CHANNELS * 2;
  const buffer = Buffer.alloc(44 + dataBytes);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(CHANNELS, 22);
  buffer.writeUInt32LE(SR, 24);
  buffer.writeUInt32LE(SR * CHANNELS * 2, 28);
  buffer.writeUInt16LE(CHANNELS * 2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataBytes, 40);

  let offset = 44;
  for (let i = 0; i < n; i += 1) {
    const sL = Math.max(-1, Math.min(1, left[i]));
    const sR = Math.max(-1, Math.min(1, right[i]));
    buffer.writeInt16LE(Math.round(sL * 32767), offset);
    offset += 2;
    buffer.writeInt16LE(Math.round(sR * 32767), offset);
    offset += 2;
  }
  fs.writeFileSync(filePath, buffer);
  return buffer.length;
}

function buildNoise(n, seed) {
  const rand = mulberry32(seed);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    out[i] = rand() * 2 - 1;
  }
  return out;
}

// 1) sfx_boss_telegraph_amber: taut metallic blade-draw + rising bronze tension chime (0.42s)
function synthTelegraphAmber() {
  const buf = makeStereo(0.42);
  const noiseL = bandpass(buildNoise(buf.n, 101), 2400, 3.2);
  const noiseR = bandpass(buildNoise(buf.n, 102), 2650, 3.2);
  let phaseA = 0;
  let phaseB = 0;
  let phaseSub = 0;
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SR;
    const p = t / 0.42;
    const env = Math.min(1, t / 0.008) * Math.pow(1 - p, 0.72);
    const sweepHz = 440 * Math.pow(1.92, p * p);
    const overHz = sweepHz * 1.498;
    const subHz = 148 + 42 * p;
    phaseA += (2 * Math.PI * sweepHz) / SR;
    phaseB += (2 * Math.PI * overHz) / SR;
    phaseSub += (2 * Math.PI * subHz) / SR;

    const chimePing = Math.exp(-t * 14) * Math.sin(2 * Math.PI * 1180 * t) * 0.42;
    const steelSweep = (Math.sin(phaseA) * 0.45 + Math.sin(phaseB) * 0.28) * env;
    const lowPulse = Math.sin(phaseSub) * Math.exp(-t * 6.5) * 0.48;
    const scrape = Math.min(1, t / 0.01) * Math.exp(-t * 8.5) * 0.55;

    buf.left[i] = steelSweep + chimePing + lowPulse + noiseL[i] * scrape;
    buf.right[i] = steelSweep * 0.96 + chimePing * 1.04 + lowPulse + noiseR[i] * scrape;
  }
  return buf;
}

// 2) sfx_boss_telegraph_crimson: ominous war-drum thump + surging crimson bronze bell (0.56s)
function synthTelegraphCrimson() {
  const buf = makeStereo(0.56);
  const rawL = buildNoise(buf.n, 201);
  const rawR = buildNoise(buf.n, 202);
  const gritL = bandpass(rawL, 1150, 2.0);
  const gritR = bandpass(rawR, 1280, 2.0);
  let phDrum = 0;
  let phSurge = 0;
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SR;
    const p = t / 0.56;
    const drumFreq = 112 * Math.exp(-t * 8.5) + 46;
    phDrum += (2 * Math.PI * drumFreq) / SR;
    const drum = Math.sin(phDrum) * Math.min(1, t / 0.005) * Math.exp(-t * 5.2) * 0.85;

    const surgeFreq = 196 * Math.pow(1.65, p);
    phSurge += (2 * Math.PI * surgeFreq) / SR;
    const surgeEnv = Math.min(1, t / 0.012) * Math.sin(Math.PI * Math.min(1, p * 1.08));
    const bell = (
      Math.sin(phSurge) * 0.42
      + Math.sin(phSurge * 1.414) * 0.28 // tritone crimson tension
      + Math.sin(phSurge * 2.74) * 0.14
    ) * surgeEnv;

    const pulse2 = t > 0.24
      ? Math.sin(2 * Math.PI * 82 * (t - 0.24)) * Math.exp(-(t - 0.24) * 9) * 0.65
      : 0;

    buf.left[i] = drum + bell + pulse2 + gritL[i] * surgeEnv * 0.26;
    buf.right[i] = drum + bell * 1.03 + pulse2 + gritR[i] * surgeEnv * 0.26;
  }
  return buf;
}

// 3) sfx_boss_phase2_baokhi: Phase 2 Bao Khi shockwave boom + temple gong + qi gale (0.88s)
function synthPhase2BaoKhi() {
  const buf = makeStereo(0.88);
  const galeL = bandpass(buildNoise(buf.n, 301), 980, 1.15);
  const galeR = bandpass(buildNoise(buf.n, 302), 1120, 1.15);
  const crackL = highpass(buildNoise(buf.n, 303), 2400, 0.9);
  const crackR = highpass(buildNoise(buf.n, 304), 2600, 0.9);
  let phSub = 0;
  const gongRatios = [1.0, 1.498, 2.04, 2.78, 3.51, 4.35];
  const gongAmps = [0.52, 0.34, 0.24, 0.16, 0.11, 0.08];
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SR;
    const subHz = 135 * Math.exp(-t * 10.5) + 42;
    phSub += (2 * Math.PI * subHz) / SR;
    const subBoom = Math.tanh(Math.sin(phSub) * 1.6) * Math.min(1, t / 0.004) * Math.exp(-t * 3.1) * 0.95;

    let gongL = 0;
    let gongR = 0;
    const baseHz = 164.8;
    for (let k = 0; k < gongRatios.length; k += 1) {
      const f = baseHz * gongRatios[k];
      const decay = Math.exp(-t * (1.8 + k * 0.85));
      const wobble = 1 + 0.006 * Math.sin(2 * Math.PI * (5.2 + k) * t);
      gongL += Math.sin(2 * Math.PI * f * t * wobble) * gongAmps[k] * decay;
      gongR += Math.sin(2 * Math.PI * (f * 1.004) * t * wobble + 0.3 * k) * gongAmps[k] * decay;
    }

    const galeEnv = Math.min(1, t / 0.015) * Math.exp(-t * 2.6);
    const snapEnv = Math.exp(-t * 34);

    buf.left[i] = subBoom + gongL * 0.62 + galeL[i] * galeEnv * 0.58 + crackL[i] * snapEnv * 0.65;
    buf.right[i] = subBoom + gongR * 0.62 + galeR[i] * galeEnv * 0.58 + crackR[i] * snapEnv * 0.65;
  }
  return buf;
}

// 4) sfx_boss_heavy_impact: crushing earth/iron slam + stone shatter transient (0.44s)
function synthHeavyImpact() {
  const buf = makeStereo(0.44);
  const crushL = lowpass(buildNoise(buf.n, 401), 1900, 0.8);
  const crushR = lowpass(buildNoise(buf.n, 402), 2100, 0.8);
  const snapL = bandpass(buildNoise(buf.n, 403), 3600, 1.4);
  const snapR = bandpass(buildNoise(buf.n, 404), 3900, 1.4);
  let phBody = 0;
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SR;
    const bodyHz = 170 * Math.exp(-t * 22) + 48;
    phBody += (2 * Math.PI * bodyHz) / SR;
    const punch = Math.tanh(Math.sin(phBody) * 2.0) * Math.min(1, t / 0.0025) * Math.exp(-t * 6.8) * 0.95;
    const clang = (
      Math.sin(2 * Math.PI * 310 * t) * 0.25
      + Math.sin(2 * Math.PI * 695 * t) * 0.16
    ) * Math.exp(-t * 14.5);
    const debrisEnv = Math.min(1, t / 0.003) * Math.exp(-t * 9.5);
    const snapEnv = Math.exp(-t * 48);

    buf.left[i] = punch + clang + crushL[i] * debrisEnv * 0.68 + snapL[i] * snapEnv * 0.72;
    buf.right[i] = punch + clang * 0.95 + crushR[i] * debrisEnv * 0.68 + snapR[i] * snapEnv * 0.72;
  }
  return buf;
}

// 5) sfx_boss_break_stagger: jade/armor posture shatter + descending hollow chime (0.52s)
function synthBreakStagger() {
  const buf = makeStereo(0.52);
  const shatterL = highpass(buildNoise(buf.n, 501), 2800, 0.9);
  const shatterR = highpass(buildNoise(buf.n, 502), 3100, 0.9);
  let phDrop = 0;
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SR;
    const dropHz = 520 * Math.exp(-t * 5.8) + 125;
    phDrop += (2 * Math.PI * dropHz) / SR;
    const hollow = Math.sin(phDrop) * Math.min(1, t / 0.004) * Math.exp(-t * 5.0) * 0.62;

    const shardA = Math.sin(2 * Math.PI * 1680 * t) * Math.exp(-t * 16) * 0.34;
    const shardB = Math.sin(2 * Math.PI * 2340 * t) * Math.exp(-t * 21) * 0.28;
    const shardC = t > 0.045
      ? Math.sin(2 * Math.PI * 1960 * (t - 0.045)) * Math.exp(-(t - 0.045) * 14) * 0.26
      : 0;
    const chimeTail = (
      Math.sin(2 * Math.PI * 880 * t) * 0.22
      + Math.sin(2 * Math.PI * 659.25 * t) * 0.25
    ) * Math.exp(-t * 4.4);
    const crackEnv = Math.exp(-t * 28) + (t > 0.04 ? Math.exp(-(t - 0.04) * 32) * 0.65 : 0);

    buf.left[i] = hollow + shardA + shardB * 0.9 + shardC + chimeTail + shatterL[i] * crackEnv * 0.56;
    buf.right[i] = hollow + shardA * 0.9 + shardB + shardC * 1.1 + chimeTail * 1.05 + shatterR[i] * crackEnv * 0.56;
  }
  return buf;
}

// 6) sfx_boss_defeat_gong: resonant deep bronze temple gong + dissipating wind tail (1.05s)
function synthDefeatGong() {
  const buf = makeStereo(1.05);
  const windL = bandpass(buildNoise(buf.n, 601), 620, 1.3);
  const windR = bandpass(buildNoise(buf.n, 602), 710, 1.3);
  const partials = [
    { ratio: 1.0, amp: 0.62, decay: 1.85 },
    { ratio: 1.503, amp: 0.42, decay: 2.2 },
    { ratio: 2.02, amp: 0.31, decay: 2.75 },
    { ratio: 2.76, amp: 0.22, decay: 3.4 },
    { ratio: 3.41, amp: 0.16, decay: 4.1 },
    { ratio: 4.18, amp: 0.11, decay: 5.0 },
  ];
  const baseHz = 130.81; // C3 solemn temple gong
  let phMallet = 0;
  for (let i = 0; i < buf.n; i += 1) {
    const t = i / SR;
    const malletHz = 140 * Math.exp(-t * 16) + 52;
    phMallet += (2 * Math.PI * malletHz) / SR;
    const mallet = Math.sin(phMallet) * Math.min(1, t / 0.005) * Math.exp(-t * 7.5) * 0.72;

    let sumL = 0;
    let sumR = 0;
    const attack = Math.min(1, t / 0.009);
    for (let k = 0; k < partials.length; k += 1) {
      const p = partials[k];
      const f = baseHz * p.ratio;
      const env = attack * Math.exp(-t * p.decay);
      const shimmer = 1 + 0.004 * Math.sin(2 * Math.PI * (3.2 + k * 0.9) * t);
      sumL += Math.sin(2 * Math.PI * f * t * shimmer) * p.amp * env;
      sumR += Math.sin(2 * Math.PI * f * 1.0035 * t * shimmer + 0.4 * k) * p.amp * env;
    }

    const windEnv = Math.min(1, t / 0.04) * Math.exp(-t * 2.2) * 0.24;
    buf.left[i] = mallet + sumL * 0.72 + windL[i] * windEnv;
    buf.right[i] = mallet + sumR * 0.72 + windR[i] * windEnv;
  }
  return buf;
}

const SPECS = [
  {
    id: 'sfx_boss_telegraph_amber',
    role: 'Boss directional amber telegraph warning',
    synth: synthTelegraphAmber,
  },
  {
    id: 'sfx_boss_telegraph_crimson',
    role: 'Boss heavy crimson telegraph warning',
    synth: synthTelegraphCrimson,
  },
  {
    id: 'sfx_boss_phase2_baokhi',
    role: 'Boss Phase 2 Bao Khi shockwave awakening',
    synth: synthPhase2BaoKhi,
  },
  {
    id: 'sfx_boss_heavy_impact',
    role: 'Boss heavy skill slam impact',
    synth: synthHeavyImpact,
  },
  {
    id: 'sfx_boss_break_stagger',
    role: 'Boss posture break Vo The stagger',
    synth: synthBreakStagger,
  },
  {
    id: 'sfx_boss_defeat_gong',
    role: 'Boss defeat temple bronze gong',
    synth: synthDefeatGong,
  },
];

function main() {
  fs.mkdirSync(COMBAT_DIR, { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const entryMap = new Map(manifest.entries.map((e) => [e.id, e]));

  for (const spec of SPECS) {
    const buf = spec.synth();
    const stats = normalizeAndMaster(buf, TARGET_LUFS);
    const relFile = `combat/${spec.id}.wav`;
    const outPath = path.join(AUDIO_DIR, relFile);
    const bytes = writeStereoWav16(outPath, buf.left, buf.right);
    const durationSec = Number((buf.n / SR).toFixed(3));
    const entry = {
      id: spec.id,
      category: 'combat',
      file: relFile,
      format: 'wav',
      bytes,
      role: spec.role,
      source: `dsp-synth:wuxia-boss/${spec.id}.wav`,
      channels: CHANNELS,
      sampleRateHz: SR,
      durationSec,
    };
    if (entryMap.has(spec.id)) {
      const idx = manifest.entries.findIndex((e) => e.id === spec.id);
      manifest.entries[idx] = entry;
    } else {
      manifest.entries.push(entry);
    }
    entryMap.set(spec.id, entry);
    console.log(
      `[BOSS SFX] ${spec.id}.wav -> ${bytes} B, ${durationSec}s, ${stats.lufs.toFixed(2)} LUFS, peak ${stats.peakDbfs.toFixed(2)} dBFS`,
    );
  }

  // Recompute category counts and totalFiles accurately.
  const categories = {};
  for (const e of manifest.entries) {
    categories[e.category] = (categories[e.category] ?? 0) + 1;
  }
  manifest.totalFiles = manifest.entries.length;
  manifest.categories = categories;
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`[MANIFEST] Updated ${MANIFEST_PATH} (totalFiles=${manifest.totalFiles}, combat=${categories.combat})`);
}

main();
