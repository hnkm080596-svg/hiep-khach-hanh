#!/usr/bin/env python3
"""100% copyright-clean 3D Spatial & Environmental audio recipes for Wave 1."""

from __future__ import annotations

import math
import numpy as np
from wuxia_wave1_dsp_primitives import (
    SR,
    colored_noise,
    equal_power_loop,
    fft_band,
    make_rng,
    master_one_shot,
    modal_bank,
    swept_resonator,
)


def _norm_loop(x: np.ndarray, target_rms: float, peak_limit: float = 0.85) -> np.ndarray:
    y = equal_power_loop(x, fade_sec=2.5)
    rms = float(np.sqrt(np.mean(y ** 2))) + 1e-9
    y = y * (target_rms / rms)
    pk = float(np.max(np.abs(y)))
    if pk > peak_limit:
        y = np.tanh(y / peak_limit) * peak_limit
    return y


def _scatter_bubbles(buf: np.ndarray, rate_hz: float, f_lo: float, f_hi: float, amp: float, rng: np.random.Generator) -> None:
    n = len(buf)
    dur_s = n / SR
    count = int(dur_s * rate_hz)
    for _ in range(count):
        i0 = int(rng.integers(0, max(1, n - int(0.03 * SR))))
        ln = int(rng.uniform(0.005, 0.019) * SR)
        t = np.arange(ln, dtype=np.float64) / SR
        f0 = float(rng.uniform(f_lo, f_hi))
        sweep = f0 * (1.0 + 0.38 * (t / (ln / SR)) ** 1.3)
        ph = 2.0 * math.pi * np.cumsum(sweep) / SR
        env = np.sin(math.pi * np.arange(ln) / ln) * np.exp(-t / 0.008)
        buf[i0 : i0 + ln] += amp * float(rng.uniform(0.35, 1.0)) * env * np.sin(ph)


def _scatter_fire_snaps(buf: np.ndarray, pop_rate: float, snap_rate: float, rng: np.random.Generator) -> None:
    n = len(buf)
    dur_s = n / SR
    for _ in range(int(dur_s * pop_rate)):
        i0 = int(rng.integers(0, max(1, n - 400)))
        ln = int(rng.uniform(0.0008, 0.0032) * SR)
        t = np.arange(ln, dtype=np.float64) / SR
        f = float(rng.uniform(1600.0, 5200.0))
        buf[i0 : i0 + ln] += float(rng.uniform(0.08, 0.28)) * np.exp(-t / 0.0009) * np.sin(2.0 * math.pi * f * t)
    for _ in range(int(dur_s * snap_rate)):
        i0 = int(rng.integers(0, max(1, n - 1200)))
        ln = int(rng.uniform(0.003, 0.012) * SR)
        t = np.arange(ln, dtype=np.float64) / SR
        burst = fft_band(rng.standard_normal(ln), 950.0, 8400.0)
        burst /= np.max(np.abs(burst)) + 1e-9
        buf[i0 : i0 + ln] += float(rng.uniform(0.22, 0.62)) * np.exp(-t / 0.0024) * burst


def synth_env_waterfall_heavy() -> np.ndarray:
    rng = make_rng(202601)
    n = int(22.5 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    sub = fft_band(colored_noise(n, 0.95, rng), 38.0, 190.0) * (0.85 + 0.15 * np.sin(2 * math.pi * 0.17 * t))
    mid = fft_band(colored_noise(n, 0.55, rng), 180.0, 1350.0) * (0.88 + 0.12 * np.sin(2 * math.pi * 0.29 * t + 1.1))
    spray = fft_band(colored_noise(n, 0.25, rng), 1300.0, 7400.0) * 0.48
    out = 0.62 * sub + 0.55 * mid + spray
    _scatter_bubbles(out, 24.0, 380.0, 1850.0, 0.14, rng)
    return _norm_loop(out, target_rms=0.145)


def synth_env_stream_flow() -> np.ndarray:
    rng = make_rng(202602)
    n = int(20.5 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    flow = fft_band(colored_noise(n, 0.55, rng), 210.0, 2400.0)
    mod = 0.72 + 0.18 * np.sin(2 * math.pi * 0.43 * t) + 0.10 * np.sin(2 * math.pi * 0.91 * t + 0.7)
    shimmer = fft_band(colored_noise(n, 0.30, rng), 2200.0, 6600.0) * 0.26
    out = flow * mod + shimmer
    _scatter_bubbles(out, 36.0, 520.0, 2750.0, 0.22, rng)
    return _norm_loop(out, target_rms=0.115)


def synth_env_fire_crackle() -> np.ndarray:
    rng = make_rng(202603)
    n = int(20.5 * SR)
    env_n = fft_band(colored_noise(n, 0.9, rng), 0.4, 7.0)
    env = 0.68 + 0.32 * (env_n / (np.max(np.abs(env_n)) + 1e-9))
    rumble = fft_band(colored_noise(n, 1.0, rng), 35.0, 165.0) * env * 0.65
    flicker = fft_band(colored_noise(n, 0.6, rng), 170.0, 1100.0) * env * 0.36
    out = rumble + flicker
    _scatter_fire_snaps(out, pop_rate=26.0, snap_rate=4.2, rng=rng)
    return _norm_loop(out, target_rms=0.11)


def synth_env_torch_flame() -> np.ndarray:
    rng = make_rng(202604)
    n = int(18.5 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    flutter = 0.64 + 0.24 * np.sin(2 * math.pi * 1.35 * t + 0.4 * np.sin(2 * math.pi * 0.31 * t))
    draft = fft_band(colored_noise(n, 0.85, rng), 55.0, 320.0) * flutter * 0.62
    hiss = fft_band(colored_noise(n, 0.45, rng), 350.0, 2800.0) * flutter * 0.28
    out = draft + hiss
    _scatter_fire_snaps(out, pop_rate=14.0, snap_rate=1.6, rng=rng)
    return _norm_loop(out, target_rms=0.095)


def synth_env_forge_ember() -> np.ndarray:
    rng = make_rng(202605)
    n = int(20.5 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    bellows = 0.50 + 0.50 * np.maximum(0.0, np.sin(2 * math.pi * 0.22 * t)) ** 1.6
    coal_roar = fft_band(colored_noise(n, 0.9, rng), 40.0, 260.0) * (0.55 + 0.45 * bellows)
    air_rush = fft_band(colored_noise(n, 0.4, rng), 320.0, 3100.0) * (0.18 + 0.42 * bellows)
    out = 0.72 * coal_roar + 0.45 * air_rush
    _scatter_fire_snaps(out, pop_rate=20.0, snap_rate=3.0, rng=rng)
    return _norm_loop(out, target_rms=0.115)


def synth_env_temple_bell() -> np.ndarray:
    partials = [
        (0.50, 0.42, 4.10),
        (1.00, 1.00, 3.65),
        (1.19, 0.58, 2.85),
        (1.50, 0.40, 2.30),
        (2.00, 0.46, 1.85),
        (2.74, 0.24, 1.20),
        (3.46, 0.15, 0.78),
        (4.21, 0.08, 0.42),
    ]
    bell = modal_bank(4.6, 196.0, partials, beat_detune=0.0028)
    wood_hit = modal_bank(0.14, 118.0, [(1.0, 0.45, 0.028), (1.82, 0.25, 0.016)], pitch_drop_hz=-28.0)
    bell[: len(wood_hit)] += wood_hit
    return master_one_shot(bell, target_rms=0.155, peak_limit=0.86, attack_ms=2.2, release_ms=140.0)
