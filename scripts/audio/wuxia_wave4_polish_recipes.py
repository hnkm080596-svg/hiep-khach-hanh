#!/usr/bin/env python3
"""Pure-NumPy physical modeling recipes for Wave 4 weather, fishing, Weiqi and scroll audio."""

from __future__ import annotations

import math
import numpy as np

from wuxia_wave1_dsp_primitives import (
    SR, colored_noise, equal_power_loop, fft_band, karplus_pluck,
    make_rng, master_one_shot, modal_bank, swept_resonator,
)


def synth_env_rain_shower() -> np.ndarray:
    """16.0s stereo seamless rainfall canopy + tile/leaf droplet patter loop."""
    rng = make_rng(401)
    raw_sec = 19.0
    n = int(raw_sec * SR)
    t = np.arange(n, dtype=np.float64) / SR
    out = np.zeros((n, 2), dtype=np.float64)

    for ch in range(2):
        canopy = fft_band(colored_noise(n, 0.55, rng), 520.0, 7600.0, slope=4)
        mist = fft_band(colored_noise(n, 0.25, rng), 2600.0, 12000.0, slope=4)
        sway = 0.84 + 0.16 * np.sin(2.0 * math.pi * 0.08 * t + ch * 1.1)
        bed = (0.68 * canopy + 0.28 * mist) * sway
        out[:, ch] += bed * 0.34

    drop_count = int(raw_sec * 34)
    for _ in range(drop_count):
        pos = int(rng.integers(0, n - int(0.055 * SR)))
        f0 = float(rng.uniform(1050.0, 3400.0))
        dlen = int(0.042 * SR)
        dt = np.arange(dlen, dtype=np.float64) / SR
        chirp = np.sin(2.0 * math.pi * (f0 * dt + 420.0 * (dt ** 2) * 18.0))
        env = np.exp(-dt / float(rng.uniform(0.004, 0.011)))
        drop = chirp * env * float(rng.uniform(0.035, 0.115))
        pan = float(rng.uniform(0.15, 0.85))
        out[pos : pos + dlen, 0] += drop * math.cos(pan * math.pi * 0.5)
        out[pos : pos + dlen, 1] += drop * math.sin(pan * math.pi * 0.5)

    looped = equal_power_loop(out, fade_sec=1.5)
    rms = float(np.sqrt(np.mean(looped ** 2))) + 1e-9
    looped *= 0.135 / rms
    return np.tanh(looped * 1.08) * 0.86


def synth_env_thunder_distant() -> np.ndarray:
    """4.4s stereo distant mountain thunder roll with valley echo reflections."""
    rng = make_rng(402)
    dur = 4.4
    n = int(dur * SR)
    out = np.zeros((n, 2), dtype=np.float64)

    echoes = [
        (0.04, 0.95, 220.0, 0.55, 0.38),
        (0.38, 0.72, 165.0, 0.85, 0.64),
        (0.92, 0.54, 125.0, 1.15, 0.28),
        (1.65, 0.36, 95.0, 1.35, 0.70),
    ]
    for onset, amp, hi_hz, tau, pan in echoes:
        idx = int(onset * SR)
        seg_n = n - idx
        if seg_n <= 1024:
            continue
        st = np.arange(seg_n, dtype=np.float64) / SR
        rumble_l = fft_band(colored_noise(seg_n, 1.15, rng), 30.0, hi_hz, slope=4)
        rumble_r = fft_band(colored_noise(seg_n, 1.15, rng), 30.0, hi_hz * 0.96, slope=4)
        crack = fft_band(colored_noise(seg_n, 0.6, rng), 110.0, hi_hz * 2.1, slope=4) * np.exp(-st / 0.18)
        env = (1.0 - np.exp(-st / 0.065)) * np.exp(-st / tau)
        mod = 0.75 + 0.25 * np.sin(2.0 * math.pi * 5.2 * st + onset * 3.0)
        sig_l = (0.78 * rumble_l + 0.26 * crack) * env * mod * amp
        sig_r = (0.78 * rumble_r + 0.24 * crack) * env * mod * amp
        out[idx:, 0] += sig_l * math.cos(pan * math.pi * 0.5)
        out[idx:, 1] += sig_r * math.sin(pan * math.pi * 0.5)

    return master_one_shot(out, target_rms=0.145, peak_limit=0.84, attack_ms=14.0, release_ms=180.0)


def synth_ui_fishing_cast() -> np.ndarray:
    """0.62s bamboo rod whip + silk line zip + distant bobber water plop."""
    rng = make_rng(403)
    dur = 0.62
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR

    f_whip = 340.0 + 1450.0 * np.exp(-((t - 0.075) / 0.052) ** 2)
    whip = swept_resonator(colored_noise(n, 0.35, rng), f_whip, bw_hz=260.0)
    whip_env = np.exp(-((t - 0.08) / 0.065) ** 2)

    zip_f = 2400.0 + 1800.0 * np.sin(2.0 * math.pi * 9.0 * t)
    line_zip = np.sin(2.0 * math.pi * np.cumsum(zip_f) / SR) * np.exp(-t / 0.19) * 0.12

    plop_idx = int(0.41 * SR)
    plop_n = n - plop_idx
    pt = np.arange(plop_n, dtype=np.float64) / SR
    plop = (
        np.sin(2.0 * math.pi * (460.0 * pt + 980.0 * (pt ** 2) * 8.0)) * np.exp(-pt / 0.028) * 0.65
        + fft_band(colored_noise(plop_n, 0.4, rng), 700.0, 4800.0) * np.exp(-pt / 0.045) * 0.42
    )
    out = whip * whip_env * 0.95 + line_zip
    out[plop_idx:] += plop * 0.72
    return master_one_shot(out, target_rms=0.14, peak_limit=0.84, attack_ms=2.0, release_ms=24.0)


def synth_ui_fishing_splash() -> np.ndarray:
    """0.88s energetic water surface strike splash and droplet scatter."""
    rng = make_rng(404)
    dur = 0.88
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR

    plunge_f = 220.0 + 960.0 * np.exp(-t / 0.09)
    plunge = swept_resonator(colored_noise(n, 0.45, rng), plunge_f, bw_hz=320.0)
    spray = fft_band(colored_noise(n, 0.2, rng), 900.0, 7800.0, slope=4)
    env1 = (1.0 - np.exp(-t / 0.008)) * np.exp(-t / 0.15)
    env2 = np.exp(-((t - 0.21) / 0.095) ** 2) * 0.68
    out = plunge * (env1 + env2) * 0.85 + spray * (env1 * 0.65 + env2 * 0.55)

    for _ in range(18):
        pos = int(rng.integers(int(0.05 * SR), n - int(0.05 * SR)))
        dlen = int(0.036 * SR)
        dt = np.arange(dlen, dtype=np.float64) / SR
        f0 = float(rng.uniform(780.0, 2600.0))
        bub = np.sin(2.0 * math.pi * (f0 * dt + 1100.0 * (dt ** 2) * 14.0)) * np.exp(-dt / 0.014)
        out[pos : pos + dlen] += bub * float(rng.uniform(0.09, 0.24))

    return master_one_shot(out, target_rms=0.15, peak_limit=0.85, attack_ms=1.5, release_ms=35.0)


def synth_ui_weiqi_stone() -> np.ndarray:
    """0.24s crisp Yunzi Weiqi stone snap onto a resonant Kaya wood Goban board."""
    rng = make_rng(405)
    dur = 0.24
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR

    stone_click = modal_bank(
        dur, 2680.0,
        [(1.0, 0.85, 0.0065), (1.47, 0.58, 0.0045), (2.11, 0.36, 0.0032)],
        pitch_drop_hz=180.0, pitch_drop_tau=0.004,
    )
    board_body = modal_bank(
        dur, 310.0,
        [(1.0, 0.72, 0.032), (1.62, 0.44, 0.022), (2.38, 0.24, 0.014)],
        pitch_drop_hz=45.0, pitch_drop_tau=0.008,
    )
    snap_noise = fft_band(colored_noise(n, 0.2, rng), 1400.0, 8200.0) * np.exp(-t / 0.0035) * 0.42
    out = 0.66 * stone_click + 0.54 * board_body + snap_noise
    return master_one_shot(out, target_rms=0.145, peak_limit=0.84, attack_ms=0.6, release_ms=14.0)


def synth_ui_scroll_impart() -> np.ndarray:
    """1.15s martial secret scroll unfurl + pentatonic Guqin-bell Qi resonance."""
    rng = make_rng(406)
    dur = 1.15
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR

    paper = fft_band(colored_noise(n, 0.35, rng), 900.0, 6200.0) * np.exp(-((t - 0.045) / 0.038) ** 2) * 0.38
    notes = [(0.02, 293.66, 0.55), (0.09, 440.00, 0.48), (0.17, 587.33, 0.42), (0.25, 659.25, 0.36)]
    chord = np.zeros(n, dtype=np.float64)
    for onset, freq, amp in notes:
        idx = int(onset * SR)
        seg_dur = dur - onset
        pluck = karplus_pluck(freq, seg_dur, 0.9965, rng)
        bell = modal_bank(seg_dur, freq * 2.0, [(1.0, 0.24, 0.38), (2.0, 0.11, 0.22)], beat_detune=0.003)
        seg = (0.72 * pluck + 0.35 * bell) * amp
        chord[idx : idx + len(seg)] += seg[: n - idx]

    sub_pulse = np.sin(2.0 * math.pi * 146.83 * t) * (1.0 - np.exp(-t / 0.04)) * np.exp(-t / 0.42) * 0.24
    return master_one_shot(paper + chord + sub_pulse, target_rms=0.145, peak_limit=0.84, attack_ms=2.0, release_ms=55.0)
