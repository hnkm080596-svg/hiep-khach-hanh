#!/usr/bin/env python3
"""Deterministic local DSP synthesizer for balanced, instant-onset Wuxia combat SFX.

Generates 14 stereo 44.1 kHz 16-bit PCM WAV files under public/assets/audio/combat/
and updates public/assets/audio/audio-manifest.json (preserving all existing entries).
Zero external/cloud APIs or paid credits used ($0 local NumPy DSP synthesis).
"""

from __future__ import annotations

import json
import math
import wave
from pathlib import Path

import numpy as np

SR = 44100
REPO_ROOT = Path(__file__).resolve().parents[2]
AUDIO_DIR = REPO_ROOT / "public" / "assets" / "audio"
COMBAT_DIR = AUDIO_DIR / "combat"
MANIFEST_PATH = AUDIO_DIR / "audio-manifest.json"


def _rng(seed: int) -> np.random.Generator:
    return np.random.default_rng(seed)


def _fft_bandpass(x: np.ndarray, lo_hz: float, hi_hz: float, sr: int = SR) -> np.ndarray:
    n = len(x)
    freqs = np.fft.rfftfreq(n, 1.0 / sr)
    spec = np.fft.rfft(x)
    lo = max(20.0, lo_hz)
    hi = min(sr * 0.48, hi_hz)
    low_pass = 1.0 / (1.0 + (freqs / hi) ** 4)
    high_pass = 1.0 / (1.0 + (lo / np.maximum(freqs, 1.0)) ** 4)
    mask = low_pass * high_pass
    mask[0] = 0.0
    return np.fft.irfft(spec * mask, n=n)


def _swept_bandpass_noise(
    dur: float,
    f_start: float,
    f_end: float,
    q: float,
    seed: int,
    curve: float = 1.0,
) -> np.ndarray:
    """Chunked 2-pole resonant swept-frequency bandpass noise for organic air/blade whooshes."""
    n = int(round(dur * SR))
    white = _rng(seed).standard_normal(n)
    hop = 64
    out = np.zeros(n, dtype=np.float64)
    y1 = y2 = x1 = x2 = 0.0
    for start in range(0, n, hop):
        end = min(n, start + hop)
        u = ((start + end) * 0.5) / max(1, n)
        f = max(40.0, min(SR * 0.45, f_start + (f_end - f_start) * (u ** curve)))
        w0 = 2.0 * math.pi * f / SR
        alpha = math.sin(w0) / max(0.35, 2.0 * q)
        cos_w0 = math.cos(w0)
        a0 = 1.0 + alpha
        ib0 = alpha / a0
        ib2 = -alpha / a0
        ia1 = (-2.0 * cos_w0) / a0
        ia2 = (1.0 - alpha) / a0
        for i in range(start, end):
            x0 = white[i]
            y0 = ib0 * x0 + ib2 * x2 - ia1 * y1 - ia2 * y2
            out[i] = y0
            x2 = x1
            x1 = x0
            y2 = y1
            y1 = y0
    return out


def _pitch_sweep_sine(
    t: np.ndarray, f_start: float, f_end: float, decay_rate: float
) -> np.ndarray:
    """Exponential pitch-glide oscillator for tight punch/impact/wood bodies."""
    dur = max(1e-4, float(t[-1]))
    tau = dur / max(0.5, decay_rate)
    phase = 2.0 * math.pi * (f_end * t + (f_start - f_end) * tau * (1.0 - np.exp(-t / tau)))
    return np.sin(phase)


def _modal_bank(
    t: np.ndarray,
    modes: list[tuple[float, float, float]],
    detune_ratio: float = 1.0,
) -> np.ndarray:
    """Sum of exponentially decaying sinusoidal partials (steel, wood, bronze)."""
    sig = np.zeros_like(t)
    for freq, amp, decay_sec in modes:
        env = np.exp(-t / max(0.004, decay_sec))
        sig += amp * env * np.sin(2.0 * math.pi * (freq * detune_ratio) * t)
    return sig


def _karplus_strong(
    freq: float,
    dur: float,
    seed: int,
    brightness: float = 0.52,
    damping: float = 0.9962,
    pluck_pos: float = 0.21,
) -> np.ndarray:
    """Physical-modeling plucked silk string (Chinese Guqin)."""
    n = int(round(dur * SR))
    period = max(2, int(round(SR / freq)))
    exc = _rng(seed).standard_normal(period)
    comb_shift = max(1, int(round(period * pluck_pos)))
    exc = exc - np.roll(exc, comb_shift) * 0.72
    exc = _fft_bandpass(exc, 160.0, min(4600.0, freq * (4.0 + 5.0 * brightness)))
    exc /= max(1e-6, float(np.max(np.abs(exc))))

    buf = np.zeros(n, dtype=np.float64)
    buf[:period] = exc
    a = max(0.05, min(0.95, brightness))
    b = 1.0 - a
    prev = exc[-1]
    for i in range(period, n):
        cur = buf[i - period]
        buf[i] = damping * (a * cur + b * prev)
        prev = cur
    return buf


def _make_stereo(
    left: np.ndarray,
    right: np.ndarray,
    target_act_rms_dbfs: float = -13.5,
    peak_ceiling_dbfs: float = -1.0,
    fade_in_ms: float = 1.5,
    fade_out_ms: float = 18.0,
) -> np.ndarray:
    """DC-strip, smooth fade, high-pass sub-rumble, calibrate active RMS, and soft-limit."""
    n = min(len(left), len(right))
    l = _fft_bandpass(np.array(left[:n], dtype=np.float64), 55.0, 11000.0)
    r = _fft_bandpass(np.array(right[:n], dtype=np.float64), 55.0, 11000.0)
    l -= np.mean(l)
    r -= np.mean(r)

    fi = min(n // 4, max(1, int(round(fade_in_ms * SR / 1000.0))))
    fo = min(n // 3, max(1, int(round(fade_out_ms * SR / 1000.0))))
    l[:fi] *= np.linspace(0.0, 1.0, fi)
    r[:fi] *= np.linspace(0.0, 1.0, fi)
    fade_out = 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, fo)))
    l[-fo:] *= fade_out
    r[-fo:] *= fade_out

    stereo = np.stack([l, r], axis=1)
    # Calibrate by active RMS, apply gentle peak ceiling, then re-trim active RMS so every weapon balances cleanly.
    ceiling = 10.0 ** (peak_ceiling_dbfs / 20.0)
    target_rms = 10.0 ** (target_act_rms_dbfs / 20.0)
    for _ in range(2):
        mono = stereo.mean(axis=1)
        raw_peak = float(np.max(np.abs(mono)))
        if raw_peak > 1e-9:
            active = mono[np.abs(mono) >= raw_peak * 0.04]
            cur_rms = float(np.sqrt(np.mean(active ** 2))) if len(active) else raw_peak * 0.25
            stereo *= target_rms / max(1e-9, cur_rms)
        cur_peak = float(np.max(np.abs(stereo)))
        if cur_peak > ceiling:
            drive = min(1.85, cur_peak / ceiling)
            stereo = np.tanh((stereo / cur_peak) * drive) * (ceiling / math.tanh(drive))
    return np.clip(stereo, -0.995, 0.995)


def _time_axis(dur: float) -> np.ndarray:
    return np.linspace(0.0, dur, int(round(dur * SR)), endpoint=False)


# ---- 14 Balanced Wuxia Combat SFX Recipes ----


def synth_fist_strike() -> np.ndarray:
    dur = 0.24
    t = _time_axis(dur)
    # Crisp cloth/air punch whoosh + leather knuckle snap + tight punch body (never boomy sub-bass)
    env_w = (1.0 - np.exp(-t / 0.004)) * np.exp(-t / 0.075)
    w_l = _swept_bandpass_noise(dur, 1550, 380, 1.6, 101, curve=0.8) * env_w * 1.4
    w_r = _swept_bandpass_noise(dur, 1460, 350, 1.6, 102, curve=0.8) * env_w * 1.4
    snap_l = _fft_bandpass(_rng(103).standard_normal(len(t)), 750, 3100) * np.exp(-t / 0.020) * 1.35
    snap_r = _fft_bandpass(_rng(104).standard_normal(len(t)), 720, 2950) * np.exp(-t / 0.020) * 1.35
    thump = _pitch_sweep_sine(t, 190, 82, 7.5) * np.exp(-t / 0.036) * 0.62
    return _make_stereo(w_l + snap_l + thump, w_r + snap_r + thump, target_act_rms_dbfs=-13.6, fade_in_ms=1.0)


def synth_palm_qi() -> np.ndarray:
    dur = 0.38
    t = _time_axis(dur)
    # Grounded Qi palm air-push + warm bronze-dantian chord + tight kinetic body
    air_env = (1.0 - np.exp(-t / 0.006)) * np.exp(-t / 0.11)
    air_l = _swept_bandpass_noise(dur, 1200, 290, 1.4, 201, curve=0.85) * air_env * 1.45
    air_r = _swept_bandpass_noise(dur, 1120, 270, 1.4, 202, curve=0.85) * air_env * 1.45
    qi_modes = [(293.66, 0.34, 0.18), (440.0, 0.24, 0.15), (587.33, 0.16, 0.12), (880.0, 0.09, 0.09)]
    qi_l = _modal_bank(t, qi_modes, 0.997)
    qi_r = _modal_bank(t, qi_modes, 1.003)
    body = _pitch_sweep_sine(t, 210, 78, 6.0) * np.exp(-t / 0.058) * 0.58
    slap = _fft_bandpass(_rng(203).standard_normal(len(t)), 550, 2400) * np.exp(-t / 0.022) * 0.85
    return _make_stereo(air_l + qi_l * 0.72 + body + slap, air_r + qi_r * 0.72 + body + slap * 0.92, target_act_rms_dbfs=-13.4)


def synth_sword_slash() -> np.ndarray:
    dur = 0.28
    t = _time_axis(dur)
    # Full-bodied Jian steel air-cut (warm 450-2400Hz blade rush) + refined metallic edge shimmer
    env_cut = (1.0 - np.exp(-t / 0.004)) * np.exp(-t / 0.082)
    body_l = _swept_bandpass_noise(dur, 2450, 520, 1.6, 301, curve=0.75) * env_cut * 1.55
    body_r = _swept_bandpass_noise(dur, 2300, 480, 1.6, 302, curve=0.75) * env_cut * 1.55
    edge_l = _swept_bandpass_noise(dur, 3900, 1450, 2.4, 303, curve=0.7) * np.exp(-t / 0.055) * 0.72
    edge_r = _swept_bandpass_noise(dur, 3700, 1380, 2.4, 304, curve=0.7) * np.exp(-t / 0.055) * 0.72
    steel_modes = [(1320.0, 0.24, 0.09), (2180.0, 0.22, 0.095), (3290.0, 0.13, 0.065)]
    sing_l = _modal_bank(t, steel_modes, 0.997)
    sing_r = _modal_bank(t, steel_modes, 1.003)
    return _make_stereo(body_l + edge_l + sing_l * 0.65, body_r + edge_r + sing_r * 0.65, target_act_rms_dbfs=-13.4, fade_in_ms=1.0)


def synth_sword_qi_fly() -> np.ndarray:
    dur = 0.36
    t = _time_axis(dur)
    # Singing flying-sword harmonic trail + crisp mid-high sword-wind rush
    modes = [(587.33, 0.28, 0.22), (1174.66, 0.30, 0.18), (1760.0, 0.20, 0.14), (2637.0, 0.11, 0.09)]
    m_l = _modal_bank(t, modes, 0.9965)
    m_r = _modal_bank(t, modes, 1.0035)
    env_w = (1.0 - np.exp(-t / 0.005)) * np.exp(-t / 0.12)
    w_l = _swept_bandpass_noise(dur, 2900, 920, 2.2, 401, curve=0.8) * env_w * 1.25
    w_r = _swept_bandpass_noise(dur, 2720, 860, 2.2, 402, curve=0.8) * env_w * 1.25
    glide = _pitch_sweep_sine(t, 1320, 988, 3.6) * np.exp(-t / 0.14) * 0.24
    return _make_stereo(m_l * 0.75 + w_l + glide, m_r * 0.75 + w_r + glide, target_act_rms_dbfs=-13.6)


def synth_saber_cleave() -> np.ndarray:
    dur = 0.33
    t = _time_axis(dur)
    # Heavy broad-blade Dao low-mid wind roar + forged steel bite
    env_roar = (1.0 - np.exp(-t / 0.005)) * np.exp(-t / 0.105)
    r_l = _swept_bandpass_noise(dur, 1750, 310, 1.5, 501, curve=0.78) * env_roar * 1.6
    r_r = _swept_bandpass_noise(dur, 1640, 290, 1.5, 502, curve=0.78) * env_roar * 1.6
    weight = _pitch_sweep_sine(t, 235, 84, 5.8) * np.exp(-t / 0.055) * 0.56
    steel = [(580.0, 0.28, 0.12), (1080.0, 0.25, 0.095), (1920.0, 0.16, 0.065)]
    s_l = _modal_bank(t, steel, 0.997)
    s_r = _modal_bank(t, steel, 1.003)
    return _make_stereo(r_l + weight + s_l * 0.7, r_r + weight + s_r * 0.7, target_act_rms_dbfs=-13.2)


def synth_staff_sweep() -> np.ndarray:
    dur = 0.30
    t = _time_axis(dur)
    # Hardwood Bo-staff air-whip + dry resonant oak/bamboo crack
    env_whip = (1.0 - np.exp(-t / 0.005)) * np.exp(-t / 0.092)
    w_l = _swept_bandpass_noise(dur, 1180, 320, 1.8, 601, curve=0.85) * env_whip * 1.45
    w_r = _swept_bandpass_noise(dur, 1100, 300, 1.8, 602, curve=0.85) * env_whip * 1.45
    wood_modes = [(340.0, 0.42, 0.062), (710.0, 0.36, 0.048), (1460.0, 0.24, 0.032), (2350.0, 0.12, 0.020)]
    wood_l = _modal_bank(t, wood_modes, 0.994)
    wood_r = _modal_bank(t, wood_modes, 1.006)
    thud = _pitch_sweep_sine(t, 225, 88, 6.2) * np.exp(-t / 0.042) * 0.45
    return _make_stereo(w_l + wood_l * 0.85 + thud, w_r + wood_r * 0.85 + thud, target_act_rms_dbfs=-13.5)


def synth_dart_throw() -> np.ndarray:
    dur = 0.20
    t = _time_axis(dur)
    # Crisp dry wrist-flick air snap + focused steel needle zip (no piercing >5kHz laser chirp)
    env_air = (1.0 - np.exp(-t / 0.0025)) * np.exp(-t / 0.048)
    a_l = _swept_bandpass_noise(dur, 3800, 1150, 2.2, 701, curve=0.7) * env_air * 1.5
    a_r = _swept_bandpass_noise(dur, 3600, 1080, 2.2, 702, curve=0.7) * env_air * 1.5
    flick = _fft_bandpass(_rng(703).standard_normal(len(t)), 900, 3200) * np.exp(-t / 0.015) * 1.0
    zip_osc = _pitch_sweep_sine(t, 3100, 1250, 7.0) * np.exp(-t / 0.036) * 0.32
    ping_l = _modal_bank(t, [(2480.0, 0.22, 0.055), (3720.0, 0.12, 0.038)], 0.996)
    ping_r = _modal_bank(t, [(2480.0, 0.22, 0.055), (3720.0, 0.12, 0.038)], 1.004)
    return _make_stereo(a_l + flick + zip_osc + ping_l * 0.55, a_r + flick * 0.9 + zip_osc + ping_r * 0.55, target_act_rms_dbfs=-13.8, fade_in_ms=0.8)


def synth_guqin_wave() -> np.ndarray:
    dur = 0.52
    t = _time_axis(dur)
    n = len(t)
    # Warm resonant Chinese Guqin pentatonic chord (D4, A4, D5) + paulownia wood body resonance
    notes = [(293.66, 0.000, 1.00, 801), (440.00, 0.012, 0.82, 802), (587.33, 0.024, 0.64, 803)]
    sig_l = np.zeros(n, dtype=np.float64)
    sig_r = np.zeros(n, dtype=np.float64)
    for freq, delay, gain, seed in notes:
        start = int(round(delay * SR))
        rem = dur - delay
        pluck_l = _karplus_strong(freq, rem, seed, brightness=0.58, damping=0.9960, pluck_pos=0.20)
        pluck_r = _karplus_strong(freq * 1.0018, rem, seed + 50, brightness=0.56, damping=0.9960, pluck_pos=0.22)
        end = min(n, start + len(pluck_l))
        seg = end - start
        env = np.exp(-np.linspace(0.0, rem, seg) / 0.26)
        sig_l[start:end] += pluck_l[:seg] * gain * env
        sig_r[start:end] += pluck_r[:seg] * gain * env
    # Soundboard warm wooden body formant (220-1100 Hz) + light Qi air ripple
    body_l = _fft_bandpass(sig_l, 200.0, 1150.0) * 0.45
    body_r = _fft_bandpass(sig_r, 200.0, 1150.0) * 0.45
    air_env = (1.0 - np.exp(-t / 0.008)) * np.exp(-t / 0.14)
    air = _swept_bandpass_noise(dur, 1500, 580, 2.0, 810) * air_env * 0.26
    return _make_stereo(sig_l + body_l + air, sig_r + body_r + air * 0.9, target_act_rms_dbfs=-13.5, fade_in_ms=1.2, fade_out_ms=26.0)


def synth_flute_wave() -> np.ndarray:
    dur = 0.42
    t = _time_axis(dur)
    # Breathy bamboo Xiao/Dizi puff (rich bamboo air chuff + soft warm pentatonic D5 tone, non-piercing)
    f_curve = 587.33 + (622.25 - 587.33) * np.exp(-t / 0.065) + 3.2 * np.sin(2.0 * math.pi * 5.2 * t)
    phase = 2.0 * math.pi * np.cumsum(f_curve) / SR
    tone_env = (1.0 - np.exp(-t / 0.016)) * np.exp(-t / 0.17)
    tone = (np.sin(phase) * 0.52 + np.sin(2.0 * phase) * 0.14 + np.sin(3.0 * phase) * 0.04) * tone_env
    # Authentic embouchure breath chuff + airy bamboo tube resonance
    chuff_env = (1.0 - np.exp(-t / 0.004)) * np.exp(-t / 0.045)
    breath_env = (1.0 - np.exp(-t / 0.008)) * np.exp(-t / 0.15)
    b_l = _fft_bandpass(_rng(901).standard_normal(len(t)), 650, 2700) * (breath_env * 0.55 + chuff_env * 0.75)
    b_r = _fft_bandpass(_rng(902).standard_normal(len(t)), 620, 2550) * (breath_env * 0.55 + chuff_env * 0.75)
    tube_l = _swept_bandpass_noise(dur, 1400, 580, 2.4, 903) * breath_env * 0.52
    tube_r = _swept_bandpass_noise(dur, 1320, 560, 2.4, 904) * breath_env * 0.52
    return _make_stereo(tone + b_l + tube_l, tone + b_r + tube_r, target_act_rms_dbfs=-14.2, fade_in_ms=2.0, fade_out_ms=24.0)


def synth_qinggong_dash() -> np.ndarray:
    dur = 0.31
    t = _time_axis(dur)
    # Light Khinh Cong silk-wind lift + crisp soft foot-launch tap
    env_up = (1.0 - np.exp(-t / 0.006)) * np.exp(-t / 0.115)
    w_l = _swept_bandpass_noise(dur, 420, 1850, 1.8, 1001, curve=0.75) * env_up * 1.35
    w_r = _swept_bandpass_noise(dur, 470, 1700, 1.8, 1002, curve=0.75) * env_up * 1.35
    silk = _swept_bandpass_noise(dur, 2300, 820, 2.2, 1003, curve=1.15) * np.exp(-t / 0.085) * 0.58
    step_tap = _pitch_sweep_sine(t, 205, 88, 7.0) * np.exp(-t / 0.028) * 0.36
    return _make_stereo(w_l + silk + step_tap, w_r + silk * 0.9 + step_tap, target_act_rms_dbfs=-14.2, fade_in_ms=1.8, fade_out_ms=20.0)


def synth_parry_clang() -> np.ndarray:
    dur = 0.38
    t = _time_axis(dur)
    # Forged tempered-steel clash (balanced mid-high metallic partials + crisp contact spark)
    clash_modes = [
        (980.0, 0.42, 0.21),
        (1640.0, 0.38, 0.18),
        (2480.0, 0.32, 0.14),
        (3490.0, 0.22, 0.10),
        (4680.0, 0.12, 0.06),
    ]
    m_l = _modal_bank(t, clash_modes, 0.996)
    m_r = _modal_bank(t, clash_modes, 1.004)
    spark_l = _fft_bandpass(_rng(1101).standard_normal(len(t)), 1400, 5200) * np.exp(-t / 0.016) * 0.95
    spark_r = _fft_bandpass(_rng(1102).standard_normal(len(t)), 1350, 4950) * np.exp(-t / 0.016) * 0.95
    low_ring = _pitch_sweep_sine(t, 440, 260, 5.0) * np.exp(-t / 0.042) * 0.38
    return _make_stereo(m_l + spark_l + low_ring, m_r + spark_r + low_ring, target_act_rms_dbfs=-13.0, fade_in_ms=0.8, fade_out_ms=22.0)


def synth_hit_impact() -> np.ndarray:
    dur = 0.15
    t = _time_axis(dur)
    # Tactile, crisp non-fatiguing martial hit contact (balanced slap + short body, NOT muffled sub-bass)
    slap_l = _fft_bandpass(_rng(1201).standard_normal(len(t)), 580, 3200) * np.exp(-t / 0.019) * 1.45
    slap_r = _fft_bandpass(_rng(1202).standard_normal(len(t)), 540, 3050) * np.exp(-t / 0.019) * 1.45
    crack = _modal_bank(t, [(420.0, 0.35, 0.025), (960.0, 0.25, 0.018)], 1.0)
    thud = _pitch_sweep_sine(t, 215, 86, 7.2) * np.exp(-t / 0.032) * 0.56
    return _make_stereo(slap_l + crack + thud, slap_r + crack * 0.94 + thud, target_act_rms_dbfs=-15.5, fade_in_ms=0.8, fade_out_ms=14.0)


def synth_hit_crit() -> np.ndarray:
    dur = 0.25
    t = _time_axis(dur)
    # Authoritative critical strike snap + crisp steel/Qi chime accent
    burst_l = _fft_bandpass(_rng(1301).standard_normal(len(t)), 900, 4600) * np.exp(-t / 0.020) * 1.3
    burst_r = _fft_bandpass(_rng(1302).standard_normal(len(t)), 850, 4400) * np.exp(-t / 0.020) * 1.3
    spark_modes = [(1480.0, 0.32, 0.11), (2217.5, 0.26, 0.09), (3322.0, 0.15, 0.06)]
    sp_l = _modal_bank(t, spark_modes, 0.997)
    sp_r = _modal_bank(t, spark_modes, 1.003)
    thud = _pitch_sweep_sine(t, 240, 82, 6.2) * np.exp(-t / 0.045) * 0.62
    return _make_stereo(burst_l + sp_l * 0.9 + thud, burst_r + sp_r * 0.9 + thud, target_act_rms_dbfs=-13.2, fade_in_ms=0.8, fade_out_ms=18.0)


def synth_enemy_defeat() -> np.ndarray:
    dur = 0.34
    t = _time_axis(dur)
    # Decisive finishing strike + cloth/body drop & wind settle (zero sci-fi sub-bass boom)
    cloth_env = (1.0 - np.exp(-t / 0.005)) * np.exp(-t / 0.115)
    c_l = _swept_bandpass_noise(dur, 1350, 280, 1.4, 1401, curve=0.85) * cloth_env * 1.45
    c_r = _swept_bandpass_noise(dur, 1250, 260, 1.4, 1402, curve=0.85) * cloth_env * 1.45
    snap_l = _fft_bandpass(_rng(1403).standard_normal(len(t)), 420, 2400) * np.exp(-t / 0.024) * 1.15
    snap_r = _fft_bandpass(_rng(1404).standard_normal(len(t)), 400, 2250) * np.exp(-t / 0.024) * 1.15
    body = _pitch_sweep_sine(t, 195, 74, 5.8) * np.exp(-t / 0.055) * 0.52
    wood_drop = _modal_bank(t, [(290.0, 0.28, 0.048), (540.0, 0.18, 0.032)], 1.0)
    return _make_stereo(c_l + snap_l + body + wood_drop, c_r + snap_r + body + wood_drop * 0.92, target_act_rms_dbfs=-13.5, fade_in_ms=1.0, fade_out_ms=22.0)


# ---- 6 Signature Climax / Detonation Combat SFX Recipes ----


def synth_climax_buddha_palm() -> np.ndarray:
    dur = 0.72
    t = _time_axis(dur)
    # Deep Shaolin temple bronze gong + descending golden palm pressure wave + earth-seal crack
    gong_modes = [
        (146.83, 0.42, 0.48),
        (293.66, 0.48, 0.42),
        (436.0, 0.36, 0.34),
        (618.0, 0.26, 0.26),
        (882.0, 0.18, 0.20),
        (1310.0, 0.10, 0.13),
    ]
    g_l = _modal_bank(t, gong_modes, 0.996)
    g_r = _modal_bank(t, gong_modes, 1.004)
    # Gentle gong beat shimmer
    beat = 1.0 + 0.12 * np.sin(2.0 * math.pi * 6.5 * t)
    air_env = (1.0 - np.exp(-t / 0.005)) * np.exp(-t / 0.16)
    air_l = _swept_bandpass_noise(dur, 1450, 260, 1.4, 2101, curve=0.75) * air_env * 1.45
    air_r = _swept_bandpass_noise(dur, 1360, 240, 1.4, 2102, curve=0.75) * air_env * 1.45
    seal_crack = _fft_bandpass(_rng(2103).standard_normal(len(t)), 520, 2900) * np.exp(-t / 0.022) * 1.35
    impact = _pitch_sweep_sine(t, 240, 86, 6.2) * np.exp(-t / 0.075) * 0.62
    return _make_stereo(
        g_l * beat * 0.95 + air_l + seal_crack + impact,
        g_r * beat * 0.95 + air_r + seal_crack * 0.92 + impact,
        target_act_rms_dbfs=-12.8,
        fade_in_ms=1.0,
        fade_out_ms=34.0,
    )


def synth_climax_tinh_viem() -> np.ndarray:
    dur = 0.58
    t = _time_axis(dur)
    n = len(t)
    # Searing fire-lotus ignition roar + crackling ember bursts + warm temple flame bell
    roar_env = (1.0 - np.exp(-t / 0.004)) * np.exp(-t / 0.17)
    r_l = _swept_bandpass_noise(dur, 2500, 290, 1.35, 2201, curve=0.72) * roar_env * 1.7
    r_r = _swept_bandpass_noise(dur, 2350, 270, 1.35, 2202, curve=0.72) * roar_env * 1.7
    # Crackling ember pops layered across 0..0.38s
    crackle_l = np.zeros(n, dtype=np.float64)
    crackle_r = np.zeros(n, dtype=np.float64)
    rng = _rng(2203)
    for k in range(12):
        onset = int(round((0.012 + k * 0.028 + float(rng.uniform(0.0, 0.012))) * SR))
        span = min(n - onset, int(round(0.026 * SR)))
        if span <= 8:
            continue
        pt = np.linspace(0.0, span / SR, span, endpoint=False)
        burst = _fft_bandpass(rng.standard_normal(span), 1300, 4400) * np.exp(-pt / 0.006)
        gain = 0.85 * math.exp(-k * 0.12)
        pan_l = 0.65 if (k % 2 == 0) else 0.35
        crackle_l[onset : onset + span] += burst * gain * pan_l
        crackle_r[onset : onset + span] += burst * gain * (1.0 - pan_l)
    lotus_modes = [(329.63, 0.30, 0.24), (523.25, 0.28, 0.20), (783.99, 0.20, 0.15), (1318.5, 0.11, 0.10)]
    m_l = _modal_bank(t, lotus_modes, 0.996)
    m_r = _modal_bank(t, lotus_modes, 1.004)
    ignition_punch = _pitch_sweep_sine(t, 280, 92, 6.5) * np.exp(-t / 0.055) * 0.65
    return _make_stereo(
        r_l + crackle_l + m_l * 0.72 + ignition_punch,
        r_r + crackle_r + m_r * 0.72 + ignition_punch,
        target_act_rms_dbfs=-12.9,
        fade_in_ms=0.9,
        fade_out_ms=28.0,
    )


def synth_climax_toai_mach() -> np.ndarray:
    dur = 0.48
    t = _time_axis(dur)
    # Razor poison-needle zip + brittle meridian-shatter burst + venom hiss tail
    hiss_env = (1.0 - np.exp(-t / 0.003)) * np.exp(-t / 0.145)
    h_l = _swept_bandpass_noise(dur, 3900, 920, 1.9, 2301, curve=0.68) * hiss_env * 1.55
    h_r = _swept_bandpass_noise(dur, 3650, 860, 1.9, 2302, curve=0.68) * hiss_env * 1.55
    shatter_modes = [
        (640.0, 0.32, 0.095),
        (1180.0, 0.36, 0.11),
        (1790.0, 0.30, 0.09),
        (2640.0, 0.24, 0.075),
        (3480.0, 0.14, 0.055),
    ]
    sh_l = _modal_bank(t, shatter_modes, 0.994)
    sh_r = _modal_bank(t, shatter_modes, 1.006)
    snap_l = _fft_bandpass(_rng(2303).standard_normal(len(t)), 1100, 4500) * np.exp(-t / 0.018) * 1.25
    snap_r = _fft_bandpass(_rng(2304).standard_normal(len(t)), 1050, 4250) * np.exp(-t / 0.018) * 1.25
    acid_tail = _fft_bandpass(_rng(2305).standard_normal(len(t)), 1800, 4600) * ((1.0 - np.exp(-t / 0.015)) * np.exp(-t / 0.19)) * 0.48
    pulse = _pitch_sweep_sine(t, 290, 110, 7.2) * np.exp(-t / 0.038) * 0.52
    return _make_stereo(
        h_l + sh_l * 0.85 + snap_l + acid_tail + pulse,
        h_r + sh_r * 0.85 + snap_r + acid_tail * 0.9 + pulse,
        target_act_rms_dbfs=-13.0,
        fade_in_ms=0.8,
        fade_out_ms=24.0,
    )


def synth_climax_bac_dau() -> np.ndarray:
    dur = 0.66
    t = _time_axis(dur)
    # Celestial Big-Dipper grand sword plunge: descending blade wind + thunderous steel impact + singing Daoist chord
    plunge_env = (1.0 - np.exp(-t / 0.004)) * np.exp(-t / 0.15)
    p_l = _swept_bandpass_noise(dur, 3200, 420, 1.8, 2401, curve=0.72) * plunge_env * 1.5
    p_r = _swept_bandpass_noise(dur, 3000, 390, 1.8, 2402, curve=0.72) * plunge_env * 1.5
    sword_modes = [
        (293.66, 0.34, 0.38),
        (587.33, 0.40, 0.34),
        (880.00, 0.34, 0.28),
        (1174.66, 0.28, 0.24),
        (1760.00, 0.20, 0.18),
        (2637.02, 0.12, 0.11),
    ]
    sw_l = _modal_bank(t, sword_modes, 0.9965)
    sw_r = _modal_bank(t, sword_modes, 1.0035)
    glide = _pitch_sweep_sine(t, 1760, 587.33, 4.8) * np.exp(-t / 0.16) * 0.32
    clang = _fft_bandpass(_rng(2403).standard_normal(len(t)), 1200, 4800) * np.exp(-t / 0.020) * 1.15
    impact = _pitch_sweep_sine(t, 250, 88, 6.0) * np.exp(-t / 0.062) * 0.58
    return _make_stereo(
        p_l + sw_l * 0.85 + glide + clang + impact,
        p_r + sw_r * 0.85 + glide + clang * 0.92 + impact,
        target_act_rms_dbfs=-12.9,
        fade_in_ms=0.9,
        fade_out_ms=30.0,
    )


def synth_climax_taiji_chime() -> np.ndarray:
    dur = 0.62
    t = _time_axis(dur)
    # Harmonious Yin-Yang Tai Chi bronze-jade chime + swirling Qi silk breath + balanced crisp onset
    bell_modes = [
        (293.66, 0.36, 0.42),
        (440.00, 0.40, 0.38),
        (587.33, 0.34, 0.32),
        (880.00, 0.26, 0.26),
        (1318.51, 0.18, 0.20),
        (1760.00, 0.11, 0.14),
    ]
    b_l = _modal_bank(t, bell_modes, 0.997)
    b_r = _modal_bank(t, bell_modes, 1.003)
    swirl_l = 0.88 + 0.12 * np.sin(2.0 * math.pi * 4.2 * t)
    swirl_r = 0.88 + 0.12 * np.cos(2.0 * math.pi * 4.2 * t)
    qi_env = (1.0 - np.exp(-t / 0.006)) * np.exp(-t / 0.18)
    q_l = _swept_bandpass_noise(dur, 1850, 420, 1.9, 2501, curve=0.82) * qi_env * 1.1
    q_r = _swept_bandpass_noise(dur, 480, 1750, 1.9, 2502, curve=0.82) * qi_env * 1.1
    tap = _fft_bandpass(_rng(2503).standard_normal(len(t)), 900, 3800) * np.exp(-t / 0.016) * 0.95
    center_thump = _pitch_sweep_sine(t, 220, 96, 6.2) * np.exp(-t / 0.048) * 0.42
    return _make_stereo(
        b_l * swirl_l * 0.95 + q_l + tap + center_thump,
        b_r * swirl_r * 0.95 + q_r + tap * 0.92 + center_thump,
        target_act_rms_dbfs=-13.2,
        fade_in_ms=1.0,
        fade_out_ms=32.0,
    )


def synth_climax_bich_hai() -> np.ndarray:
    dur = 0.68
    t = _time_axis(dur)
    n = len(t)
    # Cascading pentatonic Guqin arpeggio (D4, E4, A4, D5, E5) + crashing jade-sea tide surge
    chord_notes = [
        (293.66, 0.000, 0.95, 2601),
        (329.63, 0.010, 0.85, 2602),
        (440.00, 0.022, 0.80, 2603),
        (587.33, 0.035, 0.72, 2604),
        (659.25, 0.048, 0.62, 2605),
    ]
    qin_l = np.zeros(n, dtype=np.float64)
    qin_r = np.zeros(n, dtype=np.float64)
    for freq, delay, gain, seed in chord_notes:
        start = int(round(delay * SR))
        rem = dur - delay
        pl_l = _karplus_strong(freq, rem, seed, brightness=0.60, damping=0.9964, pluck_pos=0.19)
        pl_r = _karplus_strong(freq * 1.0018, rem, seed + 50, brightness=0.58, damping=0.9964, pluck_pos=0.21)
        end = min(n, start + len(pl_l))
        seg = end - start
        env = np.exp(-np.linspace(0.0, rem, seg) / 0.34)
        qin_l[start:end] += pl_l[:seg] * gain * env
        qin_r[start:end] += pl_r[:seg] * gain * env
    tide_env = (1.0 - np.exp(-t / 0.006)) * np.exp(-t / 0.24)
    tide_l = _swept_bandpass_noise(dur, 1850, 320, 1.35, 2610, curve=0.78) * tide_env * 1.35
    tide_r = _swept_bandpass_noise(dur, 1720, 300, 1.35, 2611, curve=0.78) * tide_env * 1.35
    foam = _fft_bandpass(_rng(2612).standard_normal(n), 1400, 4400) * ((1.0 - np.exp(-t / 0.008)) * np.exp(-t / 0.14)) * 0.55
    return _make_stereo(
        qin_l * 0.82 + tide_l + foam,
        qin_r * 0.82 + tide_r + foam * 0.92,
        target_act_rms_dbfs=-13.1,
        fade_in_ms=1.1,
        fade_out_ms=34.0,
    )


RECIPES = [
    ("sfx_fist_strike", synth_fist_strike),
    ("sfx_palm_qi", synth_palm_qi),
    ("sfx_sword_slash", synth_sword_slash),
    ("sfx_sword_qi_fly", synth_sword_qi_fly),
    ("sfx_saber_cleave", synth_saber_cleave),
    ("sfx_staff_sweep", synth_staff_sweep),
    ("sfx_dart_throw", synth_dart_throw),
    ("sfx_guqin_wave", synth_guqin_wave),
    ("sfx_flute_wave", synth_flute_wave),
    ("sfx_qinggong_dash", synth_qinggong_dash),
    ("sfx_parry_clang", synth_parry_clang),
    ("sfx_hit_impact", synth_hit_impact),
    ("sfx_hit_crit", synth_hit_crit),
    ("sfx_enemy_defeat", synth_enemy_defeat),
    ("sfx_climax_buddha_palm", synth_climax_buddha_palm),
    ("sfx_climax_tinh_viem", synth_climax_tinh_viem),
    ("sfx_climax_toai_mach", synth_climax_toai_mach),
    ("sfx_climax_bac_dau", synth_climax_bac_dau),
    ("sfx_climax_taiji_chime", synth_climax_taiji_chime),
    ("sfx_climax_bich_hai", synth_climax_bich_hai),
]


def write_wav_and_qc(sfx_id: str, stereo: np.ndarray) -> dict[str, object]:
    if not np.all(np.isfinite(stereo)):
        raise ValueError(f"{sfx_id}: non-finite samples detected")
    peak = float(np.max(np.abs(stereo)))
    if peak < 0.25 or peak > 0.999:
        raise ValueError(f"{sfx_id}: peak out of range ({peak:.4f})")
    mono = stereo.mean(axis=1)
    abs_mono = np.abs(mono)
    mono_peak = float(np.max(abs_mono))
    onset_indices = np.where(abs_mono >= mono_peak * 0.10)[0]
    if len(onset_indices) == 0:
        raise ValueError(f"{sfx_id}: empty waveform")
    onset_ms = float(onset_indices[0]) * 1000.0 / SR
    if onset_ms > 12.0:
        raise ValueError(f"{sfx_id}: onset latency too slow ({onset_ms:.2f} ms > 12 ms)")

    active = mono[abs_mono >= mono_peak * 0.04]
    act_rms_db = 20.0 * math.log10(max(1e-9, float(np.sqrt(np.mean(active ** 2)))))
    if act_rms_db < -16.5 or act_rms_db > -12.0:
        raise ValueError(f"{sfx_id}: active RMS out of balanced range ({act_rms_db:.1f} dBFS)")

    spec = np.abs(np.fft.rfft(mono))
    freqs = np.fft.rfftfreq(len(mono), 1.0 / SR)
    total_e = max(1e-9, float(np.sum(spec ** 2)))
    lf_pct = 100.0 * float(np.sum(spec[freqs < 200.0] ** 2)) / total_e
    hf_pct = 100.0 * float(np.sum(spec[freqs > 5000.0] ** 2)) / total_e
    centroid = float(np.sum(freqs * spec)) / max(1e-9, float(np.sum(spec)))
    if lf_pct > 65.0:
        raise ValueError(f"{sfx_id}: excessive sub-bass boom ({lf_pct:.1f}% < 200 Hz)")
    if hf_pct > 15.0:
        raise ValueError(f"{sfx_id}: excessive high-frequency harshness ({hf_pct:.1f}% > 5 kHz)")

    pcm = np.round(stereo * 32767.0).astype("<i2")
    out_path = COMBAT_DIR / f"{sfx_id}.wav"
    COMBAT_DIR.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())

    size_bytes = out_path.stat().st_size
    duration_sec = round(len(stereo) / SR, 3)
    print(
        f"  [OK] {sfx_id:18s} dur={duration_sec:.2f}s onset={onset_ms:4.1f}ms "
        f"peak={20*math.log10(peak):5.1f}dB actRMS={act_rms_db:5.1f}dB "
        f"ctr={centroid:4.0f}Hz LF={lf_pct:4.1f}% HF={hf_pct:4.1f}%"
    )
    return {
        "id": sfx_id,
        "category": "combat",
        "file": f"combat/{sfx_id}.wav",
        "format": "wav",
        "bytes": size_bytes,
        "source": f"dsp-synth:wuxia-combat/{sfx_id}.wav",
        "channels": 2,
        "sampleRateHz": SR,
        "durationSec": duration_sec,
    }


def main() -> None:
    print(f"Generating {len(RECIPES)} balanced Wuxia combat SFX WAVs into {COMBAT_DIR} ...")
    generated_by_id: dict[str, dict[str, object]] = {}
    for sfx_id, fn in RECIPES:
        stereo = fn()
        generated_by_id[sfx_id] = write_wav_and_qc(sfx_id, stereo)

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    preserved = [e for e in manifest["entries"] if e["id"] not in generated_by_id]
    merged = preserved + [generated_by_id[sfx_id] for sfx_id, _ in RECIPES]

    counts = {"ambient": 0, "bgm": 0, "combat": 0, "footstep": 0, "profession": 0, "ui": 0}
    for entry in merged:
        cat = entry["category"]
        counts[cat] = counts.get(cat, 0) + 1

    manifest["totalFiles"] = len(merged)
    manifest["categories"] = counts
    manifest["entries"] = merged

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Updated {MANIFEST_PATH}: totalFiles={manifest['totalFiles']}, combat={counts['combat']}")


if __name__ == "__main__":
    main()
