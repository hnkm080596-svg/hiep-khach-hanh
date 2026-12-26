#!/usr/bin/env python3
"""Stereo wind gust, bamboo grove rustle, and night cricket loop recipes."""

from __future__ import annotations

import math
import numpy as np
from wuxia_wave1_dsp_primitives import (
    SR,
    colored_noise,
    equal_power_loop,
    fft_band,
    make_rng,
    modal_bank,
    swept_resonator,
)


def _norm_stereo_loop(left: np.ndarray, right: np.ndarray, target_rms: float) -> np.ndarray:
    st = np.column_stack([left, right])
    y = equal_power_loop(st, fade_sec=2.5)
    rms = float(np.sqrt(np.mean(y ** 2))) + 1e-9
    y *= target_rms / rms
    pk = float(np.max(np.abs(y)))
    if pk > 0.84:
        y = np.tanh(y / 0.84) * 0.84
    return y


def synth_env_wind_gust() -> np.ndarray:
    rng = make_rng(202607)
    n = int(20.5 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    f_l = 320.0 + 165.0 * np.sin(2 * math.pi * 0.11 * t) + 75.0 * np.sin(2 * math.pi * 0.27 * t + 0.6)
    f_r = 340.0 + 160.0 * np.sin(2 * math.pi * 0.11 * t + 0.8) + 70.0 * np.sin(2 * math.pi * 0.25 * t + 1.4)
    wl = swept_resonator(colored_noise(n, 0.55, rng), f_l, 150.0)
    wr = swept_resonator(colored_noise(n, 0.55, rng), f_r, 150.0)
    whistle_l = swept_resonator(colored_noise(n, 0.35, rng), f_l * 1.65, 48.0) * 0.28
    whistle_r = swept_resonator(colored_noise(n, 0.35, rng), f_r * 1.62, 48.0) * 0.28
    low_l = fft_band(colored_noise(n, 0.9, rng), 45.0, 210.0) * 0.38
    low_r = fft_band(colored_noise(n, 0.9, rng), 45.0, 210.0) * 0.38
    return _norm_stereo_loop(wl + whistle_l + low_l, wr + whistle_r + low_r, target_rms=0.115)


def synth_env_bamboo_rustle() -> np.ndarray:
    rng = make_rng(202608)
    n = int(20.5 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    sway_l = 0.45 + 0.55 * np.maximum(0.0, np.sin(2 * math.pi * 0.19 * t + 0.3 * np.sin(2 * math.pi * 0.08 * t)))
    sway_r = 0.45 + 0.55 * np.maximum(0.0, np.sin(2 * math.pi * 0.19 * t + 0.9))
    leaves_l = fft_band(colored_noise(n, 0.22, rng), 1350.0, 7600.0) * sway_l
    leaves_r = fft_band(colored_noise(n, 0.22, rng), 1350.0, 7600.0) * sway_r
    for _ in range(18):
        i0 = int(rng.integers(0, n - int(0.35 * SR)))
        f0 = float(rng.uniform(360.0, 620.0))
        knock = modal_bank(0.24, f0, [(1.0, 0.5, 0.045), (2.31, 0.32, 0.024), (3.85, 0.16, 0.014)])
        pan = float(rng.uniform(0.2, 0.8))
        amp = float(rng.uniform(0.10, 0.26))
        leaves_l[i0 : i0 + len(knock)] += amp * (1.0 - pan) * knock
        leaves_r[i0 : i0 + len(knock)] += amp * pan * knock
    return _norm_stereo_loop(leaves_l, leaves_r, target_rms=0.10)


def synth_env_night_crickets() -> np.ndarray:
    rng = make_rng(202609)
    n = int(22.5 * SR)
    left = fft_band(colored_noise(n, 0.8, rng), 80.0, 650.0) * 0.05
    right = fft_band(colored_noise(n, 0.8, rng), 80.0, 650.0) * 0.05
    for voice in range(5):
        fc = 4150.0 + voice * 135.0
        pan = 0.18 + 0.16 * voice
        pos = int(rng.uniform(0.1, 1.4) * SR)
        syl = int(0.026 * SR)
        ts = np.arange(syl, dtype=np.float64) / SR
        env_s = np.sin(math.pi * np.arange(syl) / syl) ** 1.3
        grain = env_s * (0.78 * np.sin(2 * math.pi * fc * ts) + 0.22 * np.sin(4 * math.pi * fc * ts))
        while pos < n - int(0.5 * SR):
            pulses = int(rng.integers(3, 6))
            amp = float(rng.uniform(0.08, 0.22))
            for p in range(pulses):
                ip = pos + p * int(0.038 * SR)
                if ip + syl < n:
                    left[ip : ip + syl] += amp * math.sqrt(1.0 - pan) * grain
                    right[ip : ip + syl] += amp * math.sqrt(pan) * grain
            pos += int(rng.uniform(0.45, 1.35) * SR)
    return _norm_stereo_loop(left, right, target_rms=0.075)
