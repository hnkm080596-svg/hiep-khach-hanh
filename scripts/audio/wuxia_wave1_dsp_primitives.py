#!/usr/bin/env python3
"""Pure-NumPy physical modeling & spectral DSP primitives for Wave 1 Wuxia audio.

100% copyright-clean synthesis helpers (modal resonators, overlap-add LFO swept
bandpass, Extended Karplus-Strong string plucks, Poisson transient scatter, and
quarter-sine equal-power loop baking) at 44.1 kHz.
"""

from __future__ import annotations

import math
import numpy as np

SR = 44100


def make_rng(seed: int) -> np.random.Generator:
    return np.random.default_rng(seed)


def fft_band(x: np.ndarray, lo_hz: float, hi_hz: float, slope: int = 4) -> np.ndarray:
    n = len(x)
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    spec = np.fft.rfft(x)
    lo = max(14.0, lo_hz)
    hi = min(SR * 0.48, hi_hz)
    lp = 1.0 / (1.0 + (freqs / hi) ** slope)
    hp = 1.0 / (1.0 + (lo / np.maximum(freqs, 1.0)) ** slope)
    mask = lp * hp
    mask[0] = 0.0
    return np.fft.irfft(spec * mask, n=n)


def colored_noise(n: int, alpha: float, rng: np.random.Generator) -> np.ndarray:
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    spec = rng.standard_normal(len(freqs)) + 1j * rng.standard_normal(len(freqs))
    spec[0] = 0.0
    scale = 1.0 / (np.maximum(freqs, 14.0) ** alpha)
    y = np.fft.irfft(spec * scale, n=n)
    return y / (np.max(np.abs(y)) + 1e-9)


def swept_resonator(noise: np.ndarray, f_curve: np.ndarray, bw_hz: float) -> np.ndarray:
    hop = 512
    win_len = 1024
    win = np.hanning(win_len)
    n = len(noise)
    out = np.zeros(n + win_len, dtype=np.float64)
    padded = np.pad(noise, (0, win_len))
    freqs = np.fft.rfftfreq(win_len, 1.0 / SR)
    bw = max(22.0, bw_hz)
    for pos in range(0, n, hop):
        fc = float(f_curve[min(n - 1, pos + hop // 2)])
        frame = padded[pos : pos + win_len] * win
        spec = np.fft.rfft(frame)
        band = np.exp(-0.5 * ((freqs - fc) / bw) ** 2)
        band[0] = 0.0
        out[pos : pos + win_len] += np.fft.irfft(spec * band, n=win_len) * win
    return out[:n]


def modal_bank(
    dur_sec: float,
    f0_hz: float,
    partials: list[tuple[float, float, float]],
    beat_detune: float = 0.0,
    pitch_drop_hz: float = 0.0,
    pitch_drop_tau: float = 0.03,
) -> np.ndarray:
    n = int(dur_sec * SR)
    t = np.arange(n, dtype=np.float64) / SR
    out = np.zeros(n, dtype=np.float64)
    for ratio, amp, tau in partials:
        f = f0_hz * ratio
        if f >= SR * 0.46:
            continue
        phase = 2.0 * math.pi * f * t
        if pitch_drop_hz != 0.0:
            phase += 2.0 * math.pi * pitch_drop_hz * ratio * pitch_drop_tau * (1.0 - np.exp(-t / pitch_drop_tau))
        env = np.exp(-t / max(0.002, tau))
        wave = np.sin(phase)
        if beat_detune > 0.0:
            wave = 0.62 * wave + 0.38 * np.sin(phase * (1.0 + beat_detune) + 0.35)
        out += amp * env * wave
    return out


def karplus_pluck(freq_hz: float, dur_sec: float, damping: float, rng: np.random.Generator) -> np.ndarray:
    n = int(dur_sec * SR)
    period = max(8, int(round(SR / max(40.0, freq_hz))))
    burst = fft_band(rng.standard_normal(period), 120.0, min(7200.0, freq_hz * 9.0))
    burst /= np.max(np.abs(burst)) + 1e-9
    buf = np.zeros(n, dtype=np.float64)
    buf[:period] = burst
    g = min(0.9992, max(0.90, damping))
    for i in range(period, n):
        buf[i] = g * (0.54 * buf[i - period] + 0.46 * buf[i - period + 1])
    return buf


def equal_power_loop(x: np.ndarray, fade_sec: float = 2.5) -> np.ndarray:
    fn = int(fade_sec * SR)
    theta = np.linspace(0.0, math.pi * 0.5, fn, endpoint=False)
    if x.ndim == 1:
        seam = x[-fn:] * np.cos(theta) + x[:fn] * np.sin(theta)
        return np.concatenate([x[fn:-fn], seam])
    c = np.cos(theta)[:, None]
    s = np.sin(theta)[:, None]
    seam = x[-fn:, :] * c + x[:fn, :] * s
    return np.concatenate([x[fn:-fn, :], seam], axis=0)


def master_one_shot(
    mono_or_stereo: np.ndarray,
    target_rms: float = 0.14,
    peak_limit: float = 0.84,
    attack_ms: float = 1.4,
    release_ms: float = 10.0,
) -> np.ndarray:
    y = np.array(mono_or_stereo, dtype=np.float64, copy=True)
    mag = np.abs(y) if y.ndim == 1 else np.max(np.abs(y), axis=1)
    peak_raw = float(np.max(mag)) + 1e-12
    idx = np.flatnonzero(mag > peak_raw * 0.015)
    if len(idx) > 0:
        start = max(0, int(idx[0]) - int(0.0005 * SR))
        y = y[start:] if y.ndim == 1 else y[start:, :]
    n = len(y)
    att = min(n // 3, max(4, int(attack_ms * 0.001 * SR)))
    rel = min(n // 2, max(8, int(release_ms * 0.001 * SR)))
    env = np.ones(n, dtype=np.float64)
    env[:att] = np.linspace(0.0, 1.0, att)
    env[-rel:] = np.linspace(1.0, 0.0, rel) ** 1.4
    y = y * env if y.ndim == 1 else y * env[:, None]
    rms = float(np.sqrt(np.mean(y ** 2))) + 1e-9
    y *= target_rms / rms
    pk = float(np.max(np.abs(y)))
    if pk > peak_limit:
        y = np.tanh(y / peak_limit) * peak_limit
    return y
