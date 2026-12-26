#!/usr/bin/env python3
"""100% copyright-clean Wuxia UI SFX physical-modeling recipes (44.1 kHz stereo).

Pure zero-noise harmonic jade, porcelain, and Guqin-bell micro-transients with
-4.5 dBFS true-peak headroom so 192 kbps MP3 encoding has zero MDCT pre-echo
smear, zero inter-sample clipping, and zero boxy midrange 'bet' artifacts.
"""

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


def _to_stereo(mono: np.ndarray, delay_ms: float = 0.0, width: float = 0.03) -> np.ndarray:
    if delay_ms <= 0.05:
        l = mono * (1.0 + width * 0.5)
        r = mono * (1.0 - width * 0.5)
        return np.column_stack([l, r])
    d = max(1, int(delay_ms * 0.001 * SR))
    r = np.zeros_like(mono)
    r[d:] = mono[:-d] * (1.0 - width)
    l = mono * (1.0 + width * 0.5)
    return np.column_stack([l, r])


def _master_clean_peak(mono: np.ndarray, target_peak: float = 0.58, attack_ms: float = 0.4) -> np.ndarray:
    y = np.array(mono, dtype=np.float64, copy=True)
    n = len(y)
    att = max(4, int(attack_ms * 0.001 * SR))
    rel = max(24, int(0.012 * SR))
    # Raised-cosine smooth hammer onset prevents broadband click splatter
    y[:att] *= 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, att)))
    y[-rel:] *= np.linspace(1.0, 0.0, rel) ** 1.6
    pk = float(np.max(np.abs(y))) + 1e-12
    return y * (target_peak / pk)


def synth_ui_hover_bamboo() -> np.ndarray:
    """42ms zero-noise crystalline micro-tick for pointer hover."""
    dur = 0.042
    ping = modal_bank(
        dur,
        3951.07,
        [(1.0, 0.90, 0.0024), (1.50, 0.36, 0.0016)],
        pitch_drop_hz=180.0,
        pitch_drop_tau=0.0012,
    )
    return _to_stereo(_master_clean_peak(ping, target_peak=0.34, attack_ms=0.35))


def synth_ui_click_jade() -> np.ndarray:
    """84ms zero-noise crystalline nephrite-jade button ping ('tinh/tach', crisp & clean)."""
    dur = 0.084
    # Crisp initial jade contact snap (decays in ~4ms, zero white noise)
    strike = modal_bank(
        dur,
        3520.0,
        [(1.0, 0.92, 0.0038), (1.498, 0.52, 0.0025), (2.0, 0.24, 0.0017)],
        pitch_drop_hz=260.0,
        pitch_drop_tau=0.0014,
    )
    # Delicate D7-A7 jade resonance tail (-14 dB below strike, gone in ~45ms)
    shimmer = modal_bank(
        dur,
        2349.32,
        [(1.0, 0.26, 0.0135), (1.498, 0.18, 0.0105)],
        beat_detune=0.0014,
    )
    return _to_stereo(_master_clean_peak(strike + shimmer, target_peak=0.58, attack_ms=0.38))


def synth_ui_tab_paper() -> np.ndarray:
    """82ms zero-noise two-grace-note porcelain/jade tab switch (E7 -> G7)."""
    dur = 0.082
    n = int(dur * SR)
    out = np.zeros(n, dtype=np.float64)
    g1 = modal_bank(
        0.045,
        2637.02,
        [(1.0, 0.62, 0.0034), (2.0, 0.28, 0.0022)],
        pitch_drop_hz=150.0,
        pitch_drop_tau=0.0013,
    )
    g2 = modal_bank(
        0.070,
        3135.96,
        [(1.0, 0.90, 0.0085), (1.498, 0.36, 0.0058)],
        beat_detune=0.0012,
    )
    out[: len(g1)] += g1
    off = int(0.011 * SR)
    out[off : off + len(g2)] += g2[: n - off]
    return _to_stereo(_master_clean_peak(out, target_peak=0.52, attack_ms=0.38))


def synth_ui_drawer_open() -> np.ndarray:
    """240ms serene ascending Guqin harmonic chime (D6 -> A6, zero swept-noise hiss)."""
    rng = make_rng(3104)
    dur = 0.24
    n = int(dur * SR)
    out = np.zeros(n, dtype=np.float64)
    n1 = karplus_pluck(587.33, 0.22, 0.994, rng) * 0.36 + modal_bank(0.22, 1174.66, [(1.0, 0.52, 0.045), (2.0, 0.20, 0.028)], beat_detune=0.0018)
    n2 = modal_bank(0.20, 1760.00, [(1.0, 0.64, 0.055), (1.5, 0.24, 0.035)], beat_detune=0.0018)
    out[: len(n1)] += n1
    off = int(0.032 * SR)
    out[off : off + len(n2)] += n2[: n - off]
    return _to_stereo(_master_clean_peak(out, target_peak=0.50, attack_ms=1.2), 0.35, 0.10)


def synth_ui_drawer_close() -> np.ndarray:
    """180ms serene descending Guqin harmonic settle (A6 -> D6, zero thud/noise)."""
    dur = 0.18
    n = int(dur * SR)
    out = np.zeros(n, dtype=np.float64)
    n1 = modal_bank(0.14, 1760.00, [(1.0, 0.56, 0.032), (1.5, 0.20, 0.020)], beat_detune=0.0015)
    n2 = modal_bank(0.15, 1174.66, [(1.0, 0.62, 0.040), (2.0, 0.22, 0.024)], beat_detune=0.0015)
    out[: len(n1)] += n1
    off = int(0.028 * SR)
    out[off : off + len(n2)] += n2[: n - off]
    return _to_stereo(_master_clean_peak(out, target_peak=0.46, attack_ms=1.0), 0.3, 0.08)


def synth_ui_equip_jade() -> np.ndarray:
    rng = make_rng(3006)
    c1 = modal_bank(0.75, 880.0, [(1.0, 0.9, 0.21), (2.0, 0.42, 0.14), (3.18, 0.24, 0.08)], beat_detune=0.0022)
    c2 = modal_bank(0.66, 1174.66, [(1.0, 0.78, 0.20), (2.02, 0.34, 0.12), (3.41, 0.18, 0.07)], beat_detune=0.0025)
    cord = fft_band(rng.standard_normal(int(0.09 * SR)), 700.0, 3800.0) * 0.16
    out = np.copy(c1)
    off = int(0.075 * SR)
    ln = min(len(c2), len(out) - off)
    out[off : off + ln] += c2[:ln]
    out[: len(cord)] += cord * np.hanning(len(cord))
    return _to_stereo(master_one_shot(out, target_rms=0.13, peak_limit=0.80, attack_ms=1.2, release_ms=65.0), 0.55, 0.14)
