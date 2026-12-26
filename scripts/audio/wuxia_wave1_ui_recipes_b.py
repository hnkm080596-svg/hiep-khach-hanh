#!/usr/bin/env python3
"""Part B of 100% copyright-clean Wuxia UI SFX recipes (44.1 kHz stereo)."""

from __future__ import annotations

import math
import numpy as np
from wuxia_wave1_dsp_primitives import (
    SR,
    fft_band,
    karplus_pluck,
    make_rng,
    master_one_shot,
    modal_bank,
)
from wuxia_wave1_ui_recipes import _to_stereo


def synth_ui_consume_elixir() -> np.ndarray:
    rng = make_rng(3007)
    n = int(0.52 * SR)
    out = np.zeros(n, dtype=np.float64)
    cork = modal_bank(0.08, 620.0, [(1.0, 0.75, 0.011), (1.72, 0.35, 0.006)], pitch_drop_hz=260.0, pitch_drop_tau=0.012)
    out[: len(cork)] += cork
    qi = modal_bank(0.44, 659.25, [(1.0, 0.55, 0.16), (1.50, 0.42, 0.14), (2.0, 0.25, 0.10)], beat_detune=0.003)
    off = int(0.08 * SR)
    ln_qi = min(len(qi), n - off)
    out[off : off + ln_qi] += qi[:ln_qi]
    fizz = fft_band(rng.standard_normal(n - off), 1800.0, 7200.0) * np.exp(-np.arange(n - off) / (0.11 * SR)) * 0.12
    out[off:] += fizz
    return _to_stereo(master_one_shot(out, target_rms=0.125, peak_limit=0.78, attack_ms=1.0, release_ms=55.0), 0.4, 0.12)


def synth_ui_mount_saddle() -> np.ndarray:
    rng = make_rng(3008)
    n = int(0.46 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    leather = fft_band(rng.standard_normal(n), 180.0, 1450.0) * np.sin(math.pi * np.minimum(1.0, t / 0.26)) * 0.65
    thud = modal_bank(0.16, 138.0, [(1.0, 0.75, 0.032), (1.85, 0.35, 0.018)], pitch_drop_hz=-32.0)
    stirrup = modal_bank(0.32, 2380.0, [(1.0, 0.48, 0.055), (2.14, 0.26, 0.032), (3.42, 0.14, 0.018)], beat_detune=0.003)
    out = leather
    out[: len(thud)] += thud
    off = int(0.095 * SR)
    out[off : off + len(stirrup)] += stirrup[: max(0, n - off)]
    return _to_stereo(master_one_shot(out, target_rms=0.125, peak_limit=0.78, attack_ms=1.4, release_ms=40.0))


def synth_ui_coin_pouch() -> np.ndarray:
    rng = make_rng(3009)
    n = int(0.48 * SR)
    out = fft_band(rng.standard_normal(n), 450.0, 2600.0) * np.exp(-np.arange(n) / (0.14 * SR)) * 0.16
    for off_s, f0, amp in [(0.0, 3880.0, 0.85), (0.048, 4320.0, 0.72), (0.105, 3640.0, 0.62), (0.175, 4590.0, 0.48)]:
        hit = modal_bank(0.24, f0, [(1.0, 1.0, 0.048), (2.13, 0.45, 0.026), (3.38, 0.22, 0.014)], beat_detune=0.002)
        i0 = int(off_s * SR)
        ln = min(len(hit), n - i0)
        out[i0 : i0 + ln] += amp * hit[:ln]
    return _to_stereo(master_one_shot(out, target_rms=0.12, peak_limit=0.76, attack_ms=0.8, release_ms=42.0), 0.5, 0.15)


def synth_ui_meridian_pulse() -> np.ndarray:
    rng = make_rng(3010)
    n = int(0.84 * SR)
    pulse = modal_bank(0.55, 110.0, [(1.0, 0.85, 0.16), (2.0, 0.42, 0.12)], pitch_drop_hz=28.0, pitch_drop_tau=0.06)
    chime = karplus_pluck(440.0, 0.78, 0.996, rng) * 0.52 + karplus_pluck(659.25, 0.78, 0.996, rng) * 0.38
    out = np.zeros(n, dtype=np.float64)
    out[: len(pulse)] += pulse
    off_c = int(0.02 * SR)
    ln_c = min(len(chime), n - off_c)
    out[off_c : off_c + ln_c] += chime[:ln_c]
    return _to_stereo(master_one_shot(out, target_rms=0.135, peak_limit=0.80, attack_ms=1.6, release_ms=85.0), 0.6, 0.16)


def synth_ui_breakthrough_gong() -> np.ndarray:
    rng = make_rng(3011)
    partials = [
        (0.50, 0.55, 1.95), (1.00, 1.00, 1.75), (1.22, 0.62, 1.45),
        (1.51, 0.48, 1.20), (2.03, 0.44, 0.95), (2.78, 0.28, 0.68), (3.62, 0.18, 0.45),
    ]
    gong = modal_bank(2.55, 130.81, partials, beat_detune=0.0035)
    t = np.arange(len(gong), dtype=np.float64) / SR
    bloom = fft_band(rng.standard_normal(len(gong)), 260.0, 3400.0) * (t / 0.18) * np.exp(-t / 0.38) * 0.35
    qing = modal_bank(1.8, 1046.5, [(1.0, 0.38, 0.55), (2.71, 0.18, 0.30)], beat_detune=0.002)
    gong += bloom
    off_q = int(0.04 * SR)
    ln_q = min(len(qing), len(gong) - off_q)
    gong[off_q : off_q + ln_q] += qing[:ln_q]
    return _to_stereo(master_one_shot(gong, target_rms=0.155, peak_limit=0.84, attack_ms=2.0, release_ms=180.0), 0.8, 0.18)


def synth_ui_error_seal() -> np.ndarray:
    """125ms crisp muted-jade double tap (G6 -> E6) for disabled/locked actions (zero bass thud)."""
    from wuxia_wave1_ui_recipes import _master_clean_peak
    n = int(0.125 * SR)
    out = np.zeros(n, dtype=np.float64)
    k1 = modal_bank(0.06, 1567.98, [(1.0, 0.85, 0.0055), (1.5, 0.32, 0.0035)], pitch_drop_hz=90.0, pitch_drop_tau=0.0018)
    k2 = modal_bank(0.075, 1318.51, [(1.0, 0.76, 0.0065), (1.5, 0.28, 0.0040)], pitch_drop_hz=70.0, pitch_drop_tau=0.0018)
    out[: len(k1)] += k1
    off = int(0.042 * SR)
    out[off : off + len(k2)] += k2[: max(0, n - off)]
    return _to_stereo(_master_clean_peak(out, target_peak=0.52, attack_ms=0.4))
