#!/usr/bin/env python3
"""Physical-modeling Chinese pentatonic instruments & FFT hall reverb for Wave 2 BGM."""

from __future__ import annotations

import math
import numpy as np
from wuxia_wave1_dsp_primitives import SR, equal_power_loop, fft_band, karplus_pluck, modal_bank


def midi_to_hz(note: float) -> float:
    return 440.0 * (2.0 ** ((note - 69.0) / 12.0))


def mix_at(track: np.ndarray, clip: np.ndarray, time_s: float, amp: float = 1.0, pan: float = 0.5) -> None:
    i0 = int(max(0.0, time_s) * SR)
    if i0 >= len(track):
        return
    ln = min(len(clip), len(track) - i0)
    if ln <= 0:
        return
    gl = amp * math.sqrt(max(0.0, 1.0 - pan))
    gr = amp * math.sqrt(max(0.0, pan))
    track[i0 : i0 + ln, 0] += gl * clip[:ln]
    track[i0 : i0 + ln, 1] += gr * clip[:ln]


def guqin_note(midi: float, dur_s: float, rng: np.random.Generator, glide_semi: float = 0.0) -> np.ndarray:
    f0 = midi_to_hz(midi)
    base = karplus_pluck(f0, dur_s, 0.9965, rng)
    n = len(base)
    t = np.arange(n, dtype=np.float64) / SR
    vib = 0.0045 * np.sin(2 * math.pi * 5.1 * t) * np.minimum(1.0, t / 0.32)
    slide = (2.0 ** ((glide_semi * (1.0 - np.exp(-t / 0.16))) / 12.0) - 1.0) if glide_semi != 0.0 else 0.0
    freq_t = f0 * (1.0 + vib + slide)
    ph = 2.0 * math.pi * np.cumsum(freq_t) / SR
    body = (0.42 * np.sin(ph) + 0.19 * np.sin(2.0 * ph) + 0.08 * np.sin(3.0 * ph)) * np.exp(-t / (dur_s * 0.55))
    out = 0.65 * fft_band(base, 75.0, 3400.0) + body
    rel = min(n // 3, int(0.08 * SR))
    out[-rel:] *= np.linspace(1.0, 0.0, rel)
    return out


def guzheng_pluck(midi: float, dur_s: float, rng: np.random.Generator) -> np.ndarray:
    f0 = midi_to_hz(midi)
    s1 = karplus_pluck(f0, dur_s, 0.995, rng)
    s2 = karplus_pluck(f0 * 2.0, dur_s, 0.992, rng) * 0.24
    pick = modal_bank(min(0.06, dur_s), f0 * 3.1, [(1.0, 0.28, 0.009), (1.7, 0.14, 0.005)])
    out = s1 + s2
    out[: len(pick)] += pick
    rel = min(len(out) // 3, int(0.05 * SR))
    out[-rel:] *= np.linspace(1.0, 0.0, rel)
    return out

def xiao_flute_note(midi: float, dur_s: float, rng: np.random.Generator, bright: float = 0.35) -> np.ndarray:
    f0 = midi_to_hz(midi)
    n = int(dur_s * SR)
    t = np.arange(n, dtype=np.float64) / SR
    att = np.minimum(1.0, t / 0.11) ** 1.2
    rel = np.minimum(1.0, np.maximum(0.0, (dur_s - t) / 0.14))
    env = att * rel * (0.86 + 0.14 * np.sin(2 * math.pi * 0.9 * t))
    vib = 0.0065 * np.sin(2 * math.pi * 4.9 * t) * np.minimum(1.0, np.maximum(0.0, (t - 0.16) / 0.25))
    ph = 2.0 * math.pi * np.cumsum(f0 * (1.0 + vib)) / SR
    tone = np.sin(ph) + (0.34 + 0.2 * bright) * np.sin(2 * ph) + (0.22 + 0.18 * bright) * np.sin(3 * ph) + 0.08 * np.sin(4 * ph)
    breath = fft_band(rng.standard_normal(n), max(220.0, f0 * 0.8), min(6800.0, f0 * 5.2))
    chiff = np.exp(-t / 0.055) * 0.22 + 0.075
    return env * (0.78 * tone + chiff * breath)


def tanggu_drum(low_hz: float, dur_s: float, rng: np.random.Generator, rim: bool = False) -> np.ndarray:
    if rim:
        return modal_bank(min(0.18, dur_s), 690.0, [(1.0, 0.9, 0.018), (1.76, 0.48, 0.010), (2.85, 0.25, 0.006)])
    boom = modal_bank(dur_s, low_hz, [(1.0, 1.0, 0.19), (1.58, 0.42, 0.10), (2.14, 0.20, 0.06)], pitch_drop_hz=low_hz * 0.85, pitch_drop_tau=0.028)
    slap = fft_band(rng.standard_normal(len(boom)), 240.0, 3800.0) * np.exp(-np.arange(len(boom)) / (0.012 * SR)) * 0.35
    return boom + slap

def bianzhong_bell(midi: float, dur_s: float) -> np.ndarray:
    f0 = midi_to_hz(midi)
    return modal_bank(dur_s, f0, [(1.0, 0.9, dur_s * 0.55), (1.19, 0.48, dur_s * 0.42), (2.02, 0.36, dur_s * 0.30), (2.76, 0.18, dur_s * 0.18)], beat_detune=0.0026)


def finalize_bgm_loop(stereo_raw: np.ndarray, fade_s: float, reverb_wet: float, target_rms: float, rng: np.random.Generator) -> np.ndarray:
    ir_len = int(1.85 * SR)
    t_ir = np.arange(ir_len, dtype=np.float64) / SR
    ir_l = np.zeros(ir_len, dtype=np.float64)
    ir_r = np.zeros(ir_len, dtype=np.float64)
    taps = rng.integers(int(0.018 * SR), ir_len, size=420)
    ir_l[taps] = rng.choice([-1.0, 1.0], size=420) * np.exp(-t_ir[taps] / 0.52)
    taps_r = rng.integers(int(0.021 * SR), ir_len, size=420)
    ir_r[taps_r] = rng.choice([-1.0, 1.0], size=420) * np.exp(-t_ir[taps_r] / 0.54)
    ir_l = fft_band(ir_l, 110.0, 5200.0)
    ir_r = fft_band(ir_r, 110.0, 5200.0)
    ir_l /= np.sqrt(np.sum(ir_l ** 2)) + 1e-9
    ir_r /= np.sqrt(np.sum(ir_r ** 2)) + 1e-9

    n_fft = 1 << (len(stereo_raw) + ir_len - 1).bit_length()
    wet_l = np.fft.irfft(np.fft.rfft(stereo_raw[:, 0], n=n_fft) * np.fft.rfft(ir_l, n=n_fft), n=n_fft)[: len(stereo_raw)]
    wet_r = np.fft.irfft(np.fft.rfft(stereo_raw[:, 1], n=n_fft) * np.fft.rfft(ir_r, n=n_fft), n=n_fft)[: len(stereo_raw)]
    mixed = np.column_stack([
        (1.0 - reverb_wet) * stereo_raw[:, 0] + reverb_wet * wet_l,
        (1.0 - reverb_wet) * stereo_raw[:, 1] + reverb_wet * wet_r,
    ])
    looped = equal_power_loop(mixed, fade_sec=fade_s) if fade_s > 0 else mixed
    rms = float(np.sqrt(np.mean(looped ** 2))) + 1e-9
    looped *= target_rms / rms
    pk = float(np.max(np.abs(looped)))
    if pk > 0.86:
        looped = np.tanh(looped / 0.86) * 0.86
    return looped
