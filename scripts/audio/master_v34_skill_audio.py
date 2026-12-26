#!/usr/bin/env python3
"""Idempotent Wuxia v3.4 combat & skill audio mastering + distinct multi-beat SFX builder.

1. Backs up original public/assets/audio/combat/sfx_*.mp3 masters to art-source/audio/halac_masters/
   on first run so subsequent runs are 100% deterministic and non-destructive.
2. Fixes sluggish onset latency (85-281ms -> <=10ms) on existing sfx_* combat cues, lowers
   sfx_hit_impact dominance so skill timbres shine through, and balances climax RMS levels.
3. Builds 36 distinct, authentic Wuxia skill & multi-beat SFX cues by hybridizing real sliced
   studio transients from art-source/audio/combat/*.wav & HaLac masters with physical-modeling
   Wuxia resonators (calligraphy horsehair brush, vermilion jade seal, Shaolin bronze vajra,
   blazing fire saber, Wudang soft cotton/Taiji qi, 7-star flying sword plunge, bamboo dizi/qin,
   brass needle-box mechanism, water splash & cloud silk step).
4. Encodes clean 44.1 kHz stereo 128 kbps MP3s and updates public/assets/audio/audio-manifest.json.
"""

from __future__ import annotations

import json
import math
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path

import imageio_ffmpeg
import numpy as np

SR = 44100
REPO_ROOT = Path(__file__).resolve().parents[2]
ART_COMBAT_DIR = REPO_ROOT / "art-source" / "audio" / "combat"
HALAC_BACKUP_DIR = REPO_ROOT / "art-source" / "audio" / "halac_masters"
PUB_AUDIO_DIR = REPO_ROOT / "public" / "assets" / "audio"
PUB_COMBAT_DIR = PUB_AUDIO_DIR / "combat"
MANIFEST_PATH = PUB_AUDIO_DIR / "audio-manifest.json"


def _rng(seed: int) -> np.random.Generator:
    return np.random.default_rng(seed)


def _time_axis(dur: float) -> np.ndarray:
    return np.linspace(0.0, dur, max(16, int(round(dur * SR))), endpoint=False)


def _fft_bandpass(x: np.ndarray, lo_hz: float, hi_hz: float) -> np.ndarray:
    n = len(x)
    if n < 8:
        return x.copy()
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    spec = np.fft.rfft(x)
    lo = max(25.0, lo_hz)
    hi = min(SR * 0.48, hi_hz)
    mask = (1.0 / (1.0 + (freqs / hi) ** 4)) * (1.0 / (1.0 + (lo / np.maximum(freqs, 1.0)) ** 4))
    mask[0] = 0.0
    return np.fft.irfft(spec * mask, n=n)


def _swept_bandpass_noise(
    dur: float, f_start: float, f_end: float, q: float, seed: int, curve: float = 1.0
) -> np.ndarray:
    n = max(16, int(round(dur * SR)))
    white = _rng(seed).standard_normal(n)
    hop = 64
    out = np.zeros(n, dtype=np.float64)
    y1 = y2 = x1 = x2 = 0.0
    for start in range(0, n, hop):
        end = min(n, start + hop)
        u = ((start + end) * 0.5) / max(1, n)
        f = max(45.0, min(SR * 0.45, f_start + (f_end - f_start) * (u ** curve)))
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
            x2, x1 = x1, x0
            y2, y1 = y1, y0
    return out


def _pitch_sweep_sine(t: np.ndarray, f_start: float, f_end: float, decay_rate: float) -> np.ndarray:
    dur = max(1e-4, float(t[-1]))
    tau = dur / max(0.5, decay_rate)
    phase = 2.0 * math.pi * (f_end * t + (f_start - f_end) * tau * (1.0 - np.exp(-t / tau)))
    return np.sin(phase)


def _modal_bank(t: np.ndarray, modes: list[tuple[float, float, float]], detune: float = 1.0) -> np.ndarray:
    sig = np.zeros_like(t)
    for freq, amp, decay_sec in modes:
        sig += amp * np.exp(-t / max(0.004, decay_sec)) * np.sin(2.0 * math.pi * (freq * detune) * t)
    return sig


def _karplus_strong(freq: float, dur: float, seed: int, brightness: float = 0.56, damping: float = 0.9962) -> np.ndarray:
    n = max(16, int(round(dur * SR)))
    period = max(2, int(round(SR / freq)))
    exc = _rng(seed).standard_normal(period)
    exc = exc - np.roll(exc, max(1, int(round(period * 0.21)))) * 0.72
    exc = _fft_bandpass(exc, 150.0, min(5200.0, freq * (4.0 + 5.0 * brightness)))
    exc /= max(1e-6, float(np.max(np.abs(exc))))
    buf = np.zeros(n, dtype=np.float64)
    buf[: min(n, period)] = exc[: min(n, period)]
    a = max(0.05, min(0.95, brightness))
    b = 1.0 - a
    prev = exc[-1]
    for i in range(period, n):
        cur = buf[i - period]
        buf[i] = damping * (a * cur + b * prev)
        prev = cur
    return buf


def _decode_stereo(ffmpeg_exe: str, path: Path) -> np.ndarray:
    proc = subprocess.run(
        [ffmpeg_exe, "-v", "error", "-i", str(path), "-ac", "2", "-ar", str(SR), "-f", "s16le", "-"],
        capture_output=True,
        check=True,
    )
    arr = np.frombuffer(proc.stdout, dtype=np.int16).astype(np.float64) / 32768.0
    return arr.reshape(-1, 2)


def _resample_stereo(stereo: np.ndarray, rate: float) -> np.ndarray:
    if abs(rate - 1.0) < 1e-4:
        return stereo.copy()
    n_in = len(stereo)
    n_out = max(16, int(round(n_in / rate)))
    x_in = np.linspace(0.0, 1.0, n_in, endpoint=False)
    x_out = np.linspace(0.0, 1.0, n_out, endpoint=False)
    l = np.interp(x_out, x_in, stereo[:, 0])
    r = np.interp(x_out, x_in, stereo[:, 1])
    return np.stack([l, r], axis=1)


def _slice_clean_burst(
    stereo: np.ndarray,
    start_sec: float,
    dur_sec: float,
    rate: float = 1.0,
    lo_hz: float = 65.0,
    hi_hz: float = 12000.0,
) -> np.ndarray:
    s0 = max(0, min(len(stereo) - 16, int(round(start_sec * SR))))
    s1 = max(s0 + 16, min(len(stereo), s0 + int(round(dur_sec * rate * SR))))
    seg = _resample_stereo(stereo[s0:s1], rate)
    n_target = max(16, int(round(dur_sec * SR)))
    if len(seg) < n_target:
        seg = np.pad(seg, ((0, n_target - len(seg)), (0, 0)))
    else:
        seg = seg[:n_target]
    seg[:, 0] = _fft_bandpass(seg[:, 0], lo_hz, hi_hz)
    seg[:, 1] = _fft_bandpass(seg[:, 1], lo_hz, hi_hz)
    peak = float(np.max(np.abs(seg)))
    if peak > 1e-6:
        seg /= peak
    return seg


def _trim_onset_and_master(
    stereo: np.ndarray,
    max_dur_sec: float,
    target_act_rms: float,
    onset_ratio: float = 0.11,
    pre_roll_ms: float = 2.5,
    fade_in_ms: float = 1.5,
    fade_out_ms: float = 28.0,
    peak_ceiling: float = 0.89,
) -> np.ndarray:
    mono_abs = np.max(np.abs(stereo), axis=1)
    peak = float(np.max(mono_abs)) if len(mono_abs) else 0.0
    if peak < 1e-6:
        raise ValueError("Silent audio buffer encountered")
    thresh = max(0.014, peak * onset_ratio)
    idx = np.where(mono_abs >= thresh)[0]
    start = max(0, int(idx[0]) - int(round(pre_roll_ms * SR / 1000.0))) if len(idx) else 0
    tail_idx = np.where(mono_abs >= max(0.008, peak * 0.035))[0]
    natural_end = (int(tail_idx[-1]) + int(round(0.035 * SR))) if len(tail_idx) else len(stereo)
    end = min(len(stereo), natural_end, start + int(round(max_dur_sec * SR)))
    if end - start < int(round(0.09 * SR)):
        end = min(len(stereo), start + int(round(max_dur_sec * SR)))

    out = stereo[start:end].copy()
    out[:, 0] -= float(np.mean(out[:, 0]))
    out[:, 1] -= float(np.mean(out[:, 1]))

    fi = min(len(out) // 5, max(1, int(round(fade_in_ms * SR / 1000.0))))
    fo = min(len(out) // 2, max(1, int(round(fade_out_ms * SR / 1000.0))))
    out[:fi] *= np.linspace(0.0, 1.0, fi)[:, None]
    out[-fo:] *= (0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, fo))))[:, None]

    for _ in range(2):
        mono = out.mean(axis=1)
        m_peak = float(np.max(np.abs(mono)))
        act = mono[np.abs(mono) >= max(1e-5, m_peak * 0.05)]
        cur_rms = float(np.sqrt(np.mean(act ** 2))) if len(act) else max(1e-5, m_peak * 0.3)
        out *= target_act_rms / max(1e-6, cur_rms)
        c_peak = float(np.max(np.abs(out)))
        if c_peak > peak_ceiling:
            drive = min(1.9, c_peak / peak_ceiling)
            out = np.tanh((out / c_peak) * drive) * (peak_ceiling / math.tanh(drive))
    return np.clip(out, -0.96, 0.96)


def _mix_layers(dur: float, layers: list[tuple[np.ndarray, float]]) -> np.ndarray:
    n = max(16, int(round(dur * SR)))
    acc = np.zeros((n, 2), dtype=np.float64)
    for arr, gain in layers:
        seg = arr
        if seg.ndim == 1:
            seg = np.stack([seg, seg], axis=1)
        m = min(n, len(seg))
        acc[:m] += seg[:m] * gain
    return acc


def _stereo_from_lr(l: np.ndarray, r: np.ndarray) -> np.ndarray:
    n = min(len(l), len(r))
    return np.stack([l[:n], r[:n]], axis=1)


def _encode_pcm_to_mp3(ffmpeg_exe: str, stereo: np.ndarray, dst_mp3: Path, tmp_dir: Path) -> tuple[int, int, float]:
    tmp_wav = tmp_dir / f"{dst_mp3.stem}.wav"
    pcm = np.clip(np.round(stereo * 32767.0), -32768, 32767).astype(np.int16)
    with wave.open(str(tmp_wav), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())

    dst_mp3.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            ffmpeg_exe, "-y", "-v", "error", "-i", str(tmp_wav),
            "-vn", "-ar", str(SR), "-ac", "2", "-c:a", "libmp3lame",
            "-b:a", "128k", "-write_xing", "1", str(dst_mp3),
        ],
        check=True,
    )
    dur = round(len(stereo) / SR, 3)
    return 2, SR, dur


def ensure_halac_backups() -> None:
    HALAC_BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    for mp3 in sorted(PUB_COMBAT_DIR.glob("sfx_*.mp3")):
        backup = HALAC_BACKUP_DIR / mp3.name
        if not backup.exists():
            shutil.copy2(mp3, backup)


def build_new_wuxia_cues(src: dict[str, np.ndarray]) -> dict[str, tuple[np.ndarray, str, str, float, float]]:
    """Return {id: (raw_stereo, role, source_tag, max_dur_sec, target_rms)} for 36 specialized cues."""
    cues: dict[str, tuple[np.ndarray, str, str, float, float]] = {}

    # --- 3 Windup Gather Cues (crisp, airy, non-impact so delayed slams never double-hit at t=0) ---
    t = _time_axis(0.24)
    w_fire = _stereo_from_lr(
        _swept_bandpass_noise(0.24, 520, 2200, 1.7, 3101, 0.8) * np.exp(-t / 0.11),
        _swept_bandpass_noise(0.24, 480, 2050, 1.7, 3102, 0.8) * np.exp(-t / 0.11),
    )
    cues["sfx_windup_fire_blade"] = (
        _mix_layers(0.24, [(w_fire, 1.0), (_slice_clean_burst(src["q_blade_voice"], 0.04, 0.20, 1.15), 0.45)]),
        "Flame saber ignition gather windup",
        "hybrid:colong:q_blade_voice+dsp_fire_gather",
        0.24,
        0.125,
    )

    t = _time_axis(0.25)
    buddha_bell = _modal_bank(t, [(293.66, 0.35, 0.16), (587.33, 0.28, 0.14), (880.0, 0.18, 0.10)])
    w_buddha = _swept_bandpass_noise(0.25, 420, 1380, 2.0, 3111) * np.exp(-t / 0.12)
    cues["sfx_windup_buddha_seal"] = (
        _stereo_from_lr(buddha_bell + w_buddha * 0.55, buddha_bell * 0.98 + w_buddha * 0.52),
        "Shaolin Buddha hand-seal resonance windup",
        "hybrid:dsp_buddha_chime_gather",
        0.25,
        0.122,
    )

    t = _time_axis(0.22)
    sw_hum = _modal_bank(t, [(659.25, 0.30, 0.15), (1318.5, 0.34, 0.13), (1975.5, 0.20, 0.09)])
    sw_air = _swept_bandpass_noise(0.22, 850, 2800, 2.3, 3121) * np.exp(-t / 0.095)
    cues["sfx_windup_sword_array"] = (
        _stereo_from_lr(sw_hum + sw_air * 0.65, sw_hum * 0.97 + sw_air * 0.65),
        "Wudang sword-finger constellation gather hum",
        "hybrid:dsp_daoist_sword_hum",
        0.22,
        0.122,
    )

    # --- Jianghu Distinct Skill Cues ---
    t = _time_axis(0.36)
    wind_whistle = _swept_bandpass_noise(0.36, 3200, 860, 2.8, 3201, 0.72) * ((1 - np.exp(-t / 0.004)) * np.exp(-t / 0.11))
    jian_ring = _modal_bank(t, [(1174.66, 0.26, 0.13), (1760.0, 0.22, 0.10), (2637.0, 0.14, 0.07)])
    cues["sfx_sword_wind_cut"] = (
        _mix_layers(0.36, [
            (_slice_clean_burst(src["gl_skill_single_001"], 0.04, 0.34, 1.18, 220, 11000), 0.72),
            (_stereo_from_lr(wind_whistle + jian_ring, wind_whistle * 0.94 + jian_ring * 0.98), 0.85),
        ]),
        "Jianghu wind-riding swift sword cut (Ngu Phong Kiem Quyet)",
        "hybrid:colong:gl_skill_single_001+dsp_wind_jian",
        0.36,
        0.158,
    )

    t = _time_axis(0.42)
    gale1 = _swept_bandpass_noise(0.42, 1950, 340, 1.6, 3211, 0.75) * np.exp(-t / 0.09)
    gale2 = np.roll(_swept_bandpass_noise(0.42, 2250, 410, 1.7, 3212, 0.75) * np.exp(-t / 0.085), int(0.065 * SR))
    gale2[: int(0.065 * SR)] = 0.0
    cues["sfx_saber_gale_flurry"] = (
        _mix_layers(0.42, [
            (_slice_clean_burst(src["sfx_saber_cleave"], 0.015, 0.40, 1.12), 0.78),
            (_stereo_from_lr(gale1 + gale2 * 0.85, gale1 * 0.9 + gale2), 0.72),
        ]),
        "Jianghu furious gale saber twin-whip cleave (Cuong Phong Dao Phap)",
        "hybrid:halac:sfx_saber_cleave+dsp_twin_gale",
        0.42,
        0.162,
    )

    t = _time_axis(0.50)
    xiao_chord = (
        np.sin(2 * math.pi * 523.25 * t) * 0.42
        + np.sin(2 * math.pi * 659.25 * np.maximum(0, t - 0.028)) * (t > 0.028) * 0.34
        + np.sin(2 * math.pi * 783.99 * np.maximum(0, t - 0.055)) * (t > 0.055) * 0.28
    ) * ((1 - np.exp(-t / 0.010)) * np.exp(-t / 0.21))
    breath = _swept_bandpass_noise(0.50, 1650, 620, 2.5, 3221) * np.exp(-t / 0.14) * 0.55
    cues["sfx_flute_homing_chord"] = (
        _mix_layers(0.50, [
            (_slice_clean_burst(src["sfx_flute_wave"], 0.038, 0.48, 1.08), 0.65),
            (_stereo_from_lr(xiao_chord + breath, xiao_chord * 0.96 + breath * 0.92), 0.85),
        ]),
        "Spectral 3-note homing Xiao flute chord (Huyen Am Tieu Phap)",
        "hybrid:halac:sfx_flute_wave+dsp_xiao_triad",
        0.50,
        0.152,
    )

    t = _time_axis(0.52)
    qin_hi = _karplus_strong(587.33, 0.52, 3231, 0.66, 0.9965) + 0.75 * _karplus_strong(880.0, 0.52, 3232, 0.68, 0.9962)
    dizi_edge = np.sin(2 * math.pi * (1174.66 + 6 * np.sin(2 * math.pi * 6.0 * t)) * t) * ((1 - np.exp(-t / 0.006)) * np.exp(-t / 0.18)) * 0.32
    cues["sfx_flute_seven_note"] = (
        _mix_layers(0.52, [
            (_slice_clean_burst(src["sfx_guqin_wave"], 0.005, 0.50, 1.12), 0.75),
            (_stereo_from_lr(qin_hi * 0.55 + dizi_edge, qin_hi * 0.52 + dizi_edge * 0.95), 0.80),
        ]),
        "Seven-temperament piercing sonic blade chord (That Luat Doan Hon Tieu)",
        "hybrid:halac:sfx_guqin_wave+dsp_seven_temperament",
        0.52,
        0.155,
    )

    t = _time_axis(0.56)
    tide_surf = _swept_bandpass_noise(0.56, 1550, 280, 1.3, 3241, 0.82) * ((1 - np.exp(-t / 0.008)) * np.exp(-t / 0.22))
    low_xiao = (np.sin(2 * math.pi * 392.0 * t) * 0.45 + np.sin(2 * math.pi * 587.33 * t) * 0.25) * ((1 - np.exp(-t / 0.012)) * np.exp(-t / 0.24))
    cues["sfx_flute_tide_wave"] = (
        _mix_layers(0.56, [
            (_slice_clean_burst(src["sfx_flute_wave"], 0.038, 0.54, 0.90), 0.68),
            (_stereo_from_lr(tide_surf + low_xiao, tide_surf * 0.95 + low_xiao), 0.82),
        ]),
        "Jade-sea surging tidal flute wave (Bich Hai Trieu Sinh Khuc)",
        "hybrid:halac:sfx_flute_wave+dsp_sea_tide",
        0.56,
        0.154,
    )

    t = _time_axis(0.28)
    blow_snap = _pitch_sweep_sine(t, 2600, 780, 8.0) * np.exp(-t / 0.028) * 0.52
    venom_hiss = _swept_bandpass_noise(0.28, 4400, 1350, 2.5, 3251, 0.68) * ((1 - np.exp(-t / 0.002)) * np.exp(-t / 0.085))
    cues["sfx_dart_venom_shot"] = (
        _mix_layers(0.28, [
            (_slice_clean_burst(src["fight_shoot_001"], 1.07, 0.26, 1.22, 350, 11000), 0.72),
            (_stereo_from_lr(blow_snap + venom_hiss, blow_snap + venom_hiss * 0.92), 0.85),
        ]),
        "Soul-chasing poison blow-dart zip & venom hiss (Truy Hon Doc Tieu)",
        "hybrid:colong:fight_shoot_001+dsp_venom_dart",
        0.28,
        0.154,
    )

    t = _time_axis(0.32)
    fan_l = np.zeros_like(t)
    fan_r = np.zeros_like(t)
    for k, off in enumerate([0.0, 0.026, 0.052]):
        s = int(round(off * SR))
        rem = len(t) - s
        lt = _time_axis(rem / SR)
        whip = _swept_bandpass_noise(rem / SR, 3800 - k * 250, 1050, 2.2, 3260 + k) * np.exp(-lt / 0.045)
        ping = _modal_bank(lt, [(2350 + k * 210, 0.24, 0.045), (3520 + k * 190, 0.14, 0.030)])
        pan = 0.75 if k == 0 else (0.25 if k == 2 else 0.5)
        fan_l[s:] += (whip + ping) * pan * 1.4
        fan_r[s:] += (whip + ping) * (1.0 - pan) * 1.4
    cues["sfx_dart_fan_volley"] = (
        _mix_layers(0.32, [
            (_slice_clean_burst(src["sfx_dart_throw"], 0.003, 0.30, 1.10), 0.60),
            (_stereo_from_lr(fan_l, fan_r), 0.90),
        ]),
        "Triple-fan poison needle volley flutter (Man Thien Hoa Vu)",
        "hybrid:halac:sfx_dart_throw+dsp_fan_needles",
        0.32,
        0.155,
    )

    t = _time_axis(0.34)
    brass_click = _modal_bank(t, [(1420.0, 0.45, 0.025), (2840.0, 0.35, 0.022), (4120.0, 0.24, 0.016)])
    spring_whir = _pitch_sweep_sine(t, 620, 1840, 4.2) * np.exp(-t / 0.11) * 0.35
    ratchet = np.zeros_like(t)
    for k in range(4):
        s = int(round((0.018 * k) * SR))
        rem = len(t) - s
        lt = _time_axis(rem / SR)
        ratchet[s:] += _fft_bandpass(_rng(3270 + k).standard_normal(rem), 1600, 5200) * np.exp(-lt / 0.006) * 0.55
    cues["sfx_baovu_mech_launch"] = (
        _mix_layers(0.34, [
            (_slice_clean_burst(src["sfx_dart_throw"], 0.003, 0.32, 0.94), 0.52),
            (_stereo_from_lr(brass_click + spring_whir + ratchet, brass_click * 0.96 + spring_whir + ratchet * 0.9), 0.95),
        ]),
        "Brass pear-blossom mechanism box spring launch (Bao Vu Le Hoa Cham)",
        "hybrid:halac:sfx_dart_throw+dsp_brass_mechanism",
        0.34,
        0.158,
    )

    t = _time_axis(0.17)
    silver_ping = _modal_bank(t, [(2680.0, 0.36, 0.042), (3950.0, 0.26, 0.030), (5120.0, 0.14, 0.020)])
    needle_zip = _swept_bandpass_noise(0.17, 4200, 1450, 2.4, 3281, 0.7) * ((1 - np.exp(-t / 0.002)) * np.exp(-t / 0.038))
    cues["sfx_baovu_needle_ring"] = (
        _stereo_from_lr(silver_ping + needle_zip * 1.15, silver_ping * 0.95 + needle_zip * 1.08),
        "Crisp radial silver-needle ring burst tick (Bao Vu Le Hoa Cham pulse)",
        "dsp:baovu_silver_needle_ring",
        0.17,
        0.146,
    )

    t = _time_axis(0.34)
    wing_up = _swept_bandpass_noise(0.34, 680, 2650, 2.1, 3291, 0.72) * ((1 - np.exp(-t / 0.004)) * np.exp(-t / 0.11))
    feather_flutter = (1.0 + 0.32 * np.sin(2 * math.pi * 24.0 * t)) * _swept_bandpass_noise(0.34, 2400, 1100, 2.4, 3292) * np.exp(-t / 0.10)
    cues["sfx_qinggong_feather_leap"] = (
        _mix_layers(0.34, [
            (_slice_clean_burst(src["sfx_qinggong_dash"], 0.032, 0.30, 1.18), 0.62),
            (_stereo_from_lr(wing_up + feather_flutter * 0.5, wing_up * 0.94 + feather_flutter * 0.55), 0.85),
        ]),
        "Golden-goose feather-light backward leap (Kim Nhan Cong)",
        "hybrid:halac:sfx_qinggong_dash+dsp_feather_glide",
        0.34,
        0.145,
    )

    t = _time_axis(0.40)
    silk_ripple = _swept_bandpass_noise(0.40, 1850, 520, 2.2, 3301, 0.85) * ((1 - np.exp(-t / 0.005)) * np.exp(-t / 0.13))
    jade_step = _modal_bank(t, [(587.33, 0.24, 0.16), (880.0, 0.28, 0.14), (1318.5, 0.18, 0.10)])
    cues["sfx_qinggong_lang_ba"] = (
        _mix_layers(0.40, [
            (_slice_clean_burst(src["IsWater00"], 0.01, 0.32, 1.28, 180, 9000), 0.45),
            (_stereo_from_lr(silk_ripple + jade_step, silk_ripple * 0.93 + jade_step * 1.02), 0.88),
        ]),
        "Rippling wave-microstep Bagua stance activation (Lang Ba Vi Bo)",
        "hybrid:vsk:IsWater00+dsp_bagua_silk_step",
        0.40,
        0.148,
    )

    # --- Thieu Lam Distinct Skill Cues ---
    t = _time_axis(0.42)
    gold_blade = _modal_bank(t, [(440.0, 0.30, 0.18), (880.0, 0.28, 0.14), (1480.0, 0.20, 0.10)])
    qi_proj = _swept_bandpass_noise(0.42, 2300, 520, 1.8, 3401, 0.76) * ((1 - np.exp(-t / 0.004)) * np.exp(-t / 0.13))
    cues["sfx_saber_qi_wave"] = (
        _mix_layers(0.42, [
            (_slice_clean_burst(src["sfx_saber_cleave"], 0.015, 0.38, 1.06), 0.65),
            (_stereo_from_lr(gold_blade + qi_proj, gold_blade * 0.98 + qi_proj * 0.94), 0.80),
        ]),
        "Shaolin demon-subduing golden saber-qi wave (Phuc Ma Dao)",
        "hybrid:halac:sfx_saber_cleave+dsp_golden_saber_qi",
        0.42,
        0.160,
    )

    t = _time_axis(0.25)
    fire_rush = _swept_bandpass_noise(0.25, 2900, 420, 1.5, 3411, 0.70) * ((1 - np.exp(-t / 0.003)) * np.exp(-t / 0.082))
    ember_crackle = _fft_bandpass(_rng(3412).standard_normal(len(t)), 1400, 4800) * np.exp(-t / 0.045) * 0.55
    blade_bite = _modal_bank(t, [(660.0, 0.26, 0.075), (1320.0, 0.22, 0.055)])
    cues["sfx_saber_fire_wave"] = (
        _mix_layers(0.25, [
            (_slice_clean_burst(src["q_blade_voice"], 0.035, 0.20, 0.96), 0.62),
            (_stereo_from_lr(fire_rush + ember_crackle + blade_bite, fire_rush * 0.95 + ember_crackle * 0.85 + blade_bite), 0.92),
        ]),
        "Crisp blazing fire-saber wave for 3-beat rapid combo (Thien Truc Tuyet Dao)",
        "hybrid:colong:q_blade_voice+dsp_fire_wave",
        0.25,
        0.160,
    )

    t = _time_axis(0.54)
    slam_punch = _pitch_sweep_sine(t, 260, 72, 6.2) * np.exp(-t / 0.075) * 0.75
    flame_burst = _swept_bandpass_noise(0.54, 2600, 260, 1.35, 3421, 0.74) * ((1 - np.exp(-t / 0.003)) * np.exp(-t / 0.18))
    cues["sfx_saber_fire_slam"] = (
        _mix_layers(0.54, [
            (_slice_clean_burst(src["explode"], 0.065, 0.50, 1.15, 70, 9500), 0.68),
            (_stereo_from_lr(slam_punch + flame_burst, slam_punch + flame_burst * 0.94), 0.85),
        ]),
        "Three-realms blazing fire-saber earth cleave explosion (Tam Gioi Quy Thien)",
        "hybrid:colong:explode+dsp_fire_earth_cleave",
        0.54,
        0.175,
    )

    t = _time_axis(0.36)
    arhat_body = _pitch_sweep_sine(t, 230, 80, 6.8) * np.exp(-t / 0.052) * 0.72
    brass_ring = _modal_bank(t, [(330.0, 0.34, 0.11), (660.0, 0.24, 0.085), (1188.0, 0.15, 0.055)])
    cues["sfx_fist_arhat_punch"] = (
        _mix_layers(0.36, [
            (_slice_clean_burst(src["q_punch"], 0.16, 0.32, 1.04, 70, 9000), 0.78),
            (_stereo_from_lr(arhat_body + brass_ring, arhat_body + brass_ring * 0.96), 0.80),
        ]),
        "Shaolin Tiger-Taming Arhat golden fist strike (La Han Phuc Ho Quyen)",
        "hybrid:colong:q_punch+dsp_arhat_brass_fist",
        0.36,
        0.162,
    )

    t = _time_axis(0.48)
    vajra_gong = _modal_bank(t, [(196.0, 0.42, 0.26), (392.0, 0.36, 0.22), (587.33, 0.26, 0.16), (987.77, 0.15, 0.10)])
    cone_blast = _swept_bandpass_noise(0.48, 1650, 250, 1.4, 3441, 0.76) * ((1 - np.exp(-t / 0.004)) * np.exp(-t / 0.14))
    thump = _pitch_sweep_sine(t, 245, 76, 6.0) * np.exp(-t / 0.065) * 0.68
    cues["sfx_palm_vajra_blast"] = (
        _mix_layers(0.48, [
            (_slice_clean_burst(src["gl_skill_empty_001"], 0.60, 0.44, 1.12, 70, 9500), 0.68),
            (_stereo_from_lr(vajra_gong + cone_blast + thump, vajra_gong * 0.98 + cone_blast * 0.94 + thump), 0.82),
        ]),
        "Great-Strength Vajra bronze shock-cone palm (Dai Luc Kim Cang Chuong)",
        "hybrid:colong:gl_skill_empty_001+dsp_vajra_bronze",
        0.48,
        0.168,
    )

    t = _time_axis(0.24)
    sky_palm_thud = _pitch_sweep_sine(t, 255, 84, 7.2) * np.exp(-t / 0.048) * 0.75
    seal_bell = _modal_bank(t, [(293.66, 0.34, 0.11), (587.33, 0.26, 0.085), (880.0, 0.16, 0.055)])
    air_drop = _swept_bandpass_noise(0.24, 1550, 310, 1.6, 3451, 0.75) * ((1 - np.exp(-t / 0.003)) * np.exp(-t / 0.068))
    cues["sfx_palm_sky_drop"] = (
        _stereo_from_lr(sky_palm_thud + seal_bell + air_drop, sky_palm_thud + seal_bell * 0.97 + air_drop * 0.93),
        "Falling Prajna golden sky-palm earth seal thud (Ban Nhuoc Chuong drop)",
        "dsp:prajna_sky_palm_drop",
        0.24,
        0.158,
    )

    t = _time_axis(0.42)
    iron_wood = _modal_bank(t, [(280.0, 0.44, 0.085), (610.0, 0.35, 0.065), (1240.0, 0.24, 0.045), (2180.0, 0.14, 0.028)])
    earth_smash = _pitch_sweep_sine(t, 235, 74, 6.4) * np.exp(-t / 0.058) * 0.72
    cues["sfx_staff_ground_smash"] = (
        _mix_layers(0.42, [
            (_slice_clean_burst(src["gl_skill_both_001"], 0.20, 0.38, 1.12, 65, 9500), 0.74),
            (_stereo_from_lr(iron_wood + earth_smash, iron_wood * 0.96 + earth_smash), 0.84),
        ]),
        "Weituo Hall-Sweeping iron-shod staff ground smash (Vi Da Tao Duong)",
        "hybrid:colong:gl_skill_both_001+dsp_iron_staff_smash",
        0.42,
        0.164,
    )

    t = _time_axis(0.20)
    rapid_wood = _modal_bank(t, [(320.0, 0.46, 0.055), (690.0, 0.36, 0.040), (1420.0, 0.22, 0.025)])
    rapid_thud = _pitch_sweep_sine(t, 250, 86, 8.0) * np.exp(-t / 0.038) * 0.72
    whip_snap = _swept_bandpass_noise(0.20, 1650, 380, 1.8, 3471, 0.75) * ((1 - np.exp(-t / 0.0025)) * np.exp(-t / 0.052))
    cues["sfx_staff_rapid_slam"] = (
        _stereo_from_lr(rapid_wood + rapid_thud + whip_snap, rapid_wood * 0.95 + rapid_thud + whip_snap * 0.92),
        "Tight punchy staff slam for 0.10s 3-beat combo (Phong Ma Toan Truong)",
        "dsp:phong_ma_rapid_staff_slam",
        0.20,
        0.162,
    )

    t = _time_axis(0.20)
    spin_whoosh_l = _swept_bandpass_noise(0.20, 520, 1480, 1.9, 3481, 0.8) * ((1 - np.exp(-t / 0.004)) * np.exp(-t / 0.075))
    spin_whoosh_r = _swept_bandpass_noise(0.20, 1420, 480, 1.9, 3482, 0.8) * ((1 - np.exp(-t / 0.004)) * np.exp(-t / 0.075))
    pole_hum = _modal_bank(t, [(260.0, 0.30, 0.06), (540.0, 0.22, 0.045)])
    cues["sfx_staff_spin_tick"] = (
        _stereo_from_lr(spin_whoosh_l * 1.4 + pole_hum, spin_whoosh_r * 1.4 + pole_hum),
        "Whirling staff revolution wind-whip beat (Phuc Ma Thap Bat Con channel)",
        "dsp:whirling_staff_revolution",
        0.20,
        0.145,
    )

    t = _time_axis(0.38)
    splash_spray = _swept_bandpass_noise(0.38, 2600, 720, 1.7, 3491, 0.78) * ((1 - np.exp(-t / 0.004)) * np.exp(-t / 0.11))
    cues["sfx_qinggong_water_step"] = (
        _mix_layers(0.38, [
            (_slice_clean_burst(src["IsWater00"], 0.005, 0.34, 1.08, 140, 10000), 0.82),
            (_slice_clean_burst(src["sfx_qinggong_dash"], 0.032, 0.30, 1.05), 0.50),
            (_stereo_from_lr(splash_spray, splash_spray * 0.92), 0.52),
        ]),
        "One-Reed-Crossing-River water-skimming dash splash (Nhat Vi Do Giang)",
        "hybrid:vsk:IsWater00+halac:sfx_qinggong_dash",
        0.38,
        0.152,
    )

    # --- Vo Dang Distinct Skill Cues ---
    t = _time_axis(0.32)
    acupoint_Modes = [(1567.98, 0.32, 0.095), (2349.32, 0.28, 0.075), (3135.96, 0.18, 0.055)]
    jian_ping = _modal_bank(t, acupoint_Modes, 1.0)
    wrist_flick = _swept_bandpass_noise(0.32, 3400, 980, 2.5, 3501, 0.7) * ((1 - np.exp(-t / 0.003)) * np.exp(-t / 0.068))
    cues["sfx_sword_acupoint_ring"] = (
        _mix_layers(0.32, [
            (_slice_clean_burst(src["q_blade_voice"], 0.036, 0.19, 1.24), 0.65),
            (_stereo_from_lr(jian_ping + wrist_flick, jian_ping * 1.01 + wrist_flick * 0.94), 0.88),
        ]),
        "Shenmen 13-Sword nimble wrist-acupoint crystalline ring (Than Mon Thap Tam Kiem)",
        "hybrid:colong:q_blade_voice+dsp_shenmen_jian",
        0.32,
        0.156,
    )

    t = _time_axis(0.21)
    sky_plunge = _pitch_sweep_sine(t, 1980, 740, 7.5) * np.exp(-t / 0.045) * 0.36
    star_chime = _modal_bank(t, [(880.0, 0.34, 0.085), (1318.51, 0.30, 0.070), (1760.0, 0.22, 0.052), (2637.02, 0.14, 0.036)])
    blade_ground = _fft_bandpass(_rng(3511).standard_normal(len(t)), 900, 4400) * np.exp(-t / 0.022) * 0.85
    cues["sfx_sword_sky_drop"] = (
        _stereo_from_lr(sky_plunge + star_chime + blade_ground, sky_plunge + star_chime * 1.004 + blade_ground * 0.92),
        "Crisp celestial flying-sword plunge impact for 7-star barrage (Chan Vo That Tiet Kiem)",
        "dsp:chan_vo_sky_sword_plunge",
        0.21,
        0.154,
    )

    t = _time_axis(0.50)
    wheel_mod_l = 0.82 + 0.18 * np.sin(2 * math.pi * 7.5 * t)
    wheel_mod_r = 0.82 + 0.18 * np.cos(2 * math.pi * 7.5 * t)
    taiji_chord = _modal_bank(t, [(440.0, 0.32, 0.26), (659.25, 0.30, 0.22), (880.0, 0.24, 0.18), (1318.5, 0.16, 0.13)])
    wheel_wind = _swept_bandpass_noise(0.50, 920, 2100, 2.2, 3521, 0.85) * ((1 - np.exp(-t / 0.006)) * np.exp(-t / 0.18))
    cues["sfx_sword_taiji_wheel"] = (
        _mix_layers(0.50, [
            (_slice_clean_burst(src["sfx_sword_qi_fly"], 0.004, 0.46, 0.92), 0.55),
            (_stereo_from_lr(taiji_chord * wheel_mod_l + wheel_wind, taiji_chord * wheel_mod_r + wheel_wind * 0.95), 0.85),
        ]),
        "Swirling Yin-Yang ground sword-wheel hum (Vo Dang Thai Cuc Kiem)",
        "hybrid:halac:sfx_sword_qi_fly+dsp_taiji_sword_wheel",
        0.50,
        0.156,
    )

    t = _time_axis(0.40)
    cotton_air = _swept_bandpass_noise(0.40, 780, 240, 1.4, 3531, 0.9) * ((1 - np.exp(-t / 0.008)) * np.exp(-t / 0.15))
    soft_qi = _modal_bank(t, [(261.63, 0.34, 0.20), (392.0, 0.26, 0.17), (523.25, 0.16, 0.13)])
    silk_push = _pitch_sweep_sine(t, 165, 78, 5.2) * np.exp(-t / 0.065) * 0.48
    cues["sfx_palm_soft_cotton"] = (
        _stereo_from_lr(cotton_air * 1.35 + soft_qi + silk_push, cotton_air * 1.28 + soft_qi * 1.004 + silk_push),
        "Wudang soft-flowing Cotton Palm internal breath wave (Vo Dang Mien Chuong)",
        "dsp:wudang_soft_cotton_palm",
        0.40,
        0.152,
    )

    t = _time_axis(0.38)
    yin_bell = _modal_bank(t, [(220.0, 0.38, 0.20), (329.63, 0.30, 0.17), (440.0, 0.20, 0.13)])
    yin_flow = _swept_bandpass_noise(0.38, 1250, 310, 1.7, 3541, 0.85) * ((1 - np.exp(-t / 0.005)) * np.exp(-t / 0.13))
    cues["sfx_palm_bagua_yin"] = (
        _stereo_from_lr(yin_bell + yin_flow * 1.25, yin_bell * 0.995 + yin_flow * 1.18),
        "Bagua Roaming-Body cool deep Yin-trigram palm (Bat Quai Du Than Chuong Yin)",
        "dsp:wudang_bagua_yin_palm",
        0.38,
        0.154,
    )

    t = _time_axis(0.38)
    yang_bell = _modal_bank(t, [(329.63, 0.34, 0.19), (493.88, 0.32, 0.16), (659.25, 0.24, 0.13), (987.77, 0.14, 0.09)])
    yang_burst = _swept_bandpass_noise(0.38, 1950, 460, 1.7, 3551, 0.78) * ((1 - np.exp(-t / 0.004)) * np.exp(-t / 0.12))
    cues["sfx_palm_bagua_yang"] = (
        _stereo_from_lr(yang_bell + yang_burst * 1.2, yang_bell * 1.005 + yang_burst * 1.25),
        "Bagua Roaming-Body bright warm Yang-trigram palm (Bat Quai Du Than Chuong Yang)",
        "dsp:wudang_bagua_yang_palm",
        0.38,
        0.156,
    )

    t = _time_axis(0.23)
    taiji_drum = _pitch_sweep_sine(t, 210, 82, 6.8) * np.exp(-t / 0.048) * 0.68
    jade_pulse = _modal_bank(t, [(293.66, 0.34, 0.11), (440.0, 0.30, 0.09), (587.33, 0.22, 0.07)])
    swirl_snap = _swept_bandpass_noise(0.23, 1450, 380, 1.8, 3561, 0.8) * ((1 - np.exp(-t / 0.003)) * np.exp(-t / 0.065))
    cues["sfx_palm_taiji_pulse"] = (
        _stereo_from_lr(taiji_drum + jade_pulse + swirl_snap, taiji_drum + jade_pulse * 1.004 + swirl_snap * 0.94),
        "Tight Yin-Yang qi diagram pulse for 3-tier escalation (Vo Dang Thai Cuc Quyen)",
        "dsp:wudang_taiji_diagram_pulse",
        0.23,
        0.158,
    )

    t = _time_axis(0.40)
    cloud_breeze = _swept_bandpass_noise(0.40, 520, 1950, 2.0, 3571, 0.76) * ((1 - np.exp(-t / 0.005)) * np.exp(-t / 0.14))
    celestial_bell = _modal_bank(t, [(659.25, 0.24, 0.18), (987.77, 0.22, 0.15), (1318.51, 0.16, 0.12)])
    cues["sfx_qinggong_cloud_step"] = (
        _mix_layers(0.40, [
            (_slice_clean_burst(src["sfx_qinggong_dash"], 0.032, 0.32, 0.96), 0.52),
            (_stereo_from_lr(cloud_breeze + celestial_bell, cloud_breeze * 0.95 + celestial_bell * 1.005), 0.85),
        ]),
        "Cloud-Ladder Sky-Stepping celestial silk lift (The Van Dap Khong)",
        "hybrid:halac:sfx_qinggong_dash+dsp_cloud_chime",
        0.40,
        0.148,
    )

    # --- Vo Dang Calligraphy Brush & Imperial Seal Cues (replaces inappropriate dart-throw!) ---
    t = _time_axis(0.38)
    paper_friction_l = _swept_bandpass_noise(0.38, 1650, 620, 1.45, 3601, 0.82) * ((1 - np.exp(-t / 0.004)) * np.exp(-t / 0.12))
    paper_friction_r = _swept_bandpass_noise(0.38, 1520, 580, 1.45, 3602, 0.82) * ((1 - np.exp(-t / 0.004)) * np.exp(-t / 0.12))
    wet_ink_flick = _fft_bandpass(_rng(3603).standard_normal(len(t)), 420, 2200) * np.exp(-t / 0.030) * 0.85
    bamboo_shaft = _modal_bank(t, [(380.0, 0.28, 0.065), (790.0, 0.22, 0.045), (1280.0, 0.14, 0.030)])
    cues["sfx_brush_ink_sweep"] = (
        _stereo_from_lr(
            paper_friction_l * 1.45 + wet_ink_flick + bamboo_shaft,
            paper_friction_r * 1.45 + wet_ink_flick * 0.92 + bamboo_shaft * 0.98,
        ),
        "Horsehair calligraphy brush sweeping wet ink circle (Huyen Hu Diem Huyet)",
        "dsp:wudang_calligraphy_ink_sweep",
        0.38,
        0.156,
    )

    t = _time_axis(0.34)
    iron_brush = _swept_bandpass_noise(0.34, 2250, 520, 1.7, 3611, 0.74) * ((1 - np.exp(-t / 0.003)) * np.exp(-t / 0.095))
    ink_stamp = _pitch_sweep_sine(t, 240, 88, 7.2) * np.exp(-t / 0.045) * 0.65
    iron_hook_modes = _modal_bank(t, [(440.0, 0.32, 0.09), (880.0, 0.26, 0.07), (1568.0, 0.18, 0.048)])
    cues["sfx_brush_iron_stroke"] = (
        _stereo_from_lr(
            iron_brush * 1.3 + ink_stamp + iron_hook_modes,
            iron_brush * 1.24 + ink_stamp + iron_hook_modes * 1.005,
        ),
        "Silver-Hook Iron-Stroke forceful calligraphy character slash (Ngan Cau Thiet Hoach)",
        "dsp:wudang_iron_stroke_calligraphy",
        0.34,
        0.160,
    )

    t = _time_axis(0.19)
    glyph_brush = _swept_bandpass_noise(0.19, 1950, 540, 1.7, 3621, 0.75) * ((1 - np.exp(-t / 0.0025)) * np.exp(-t / 0.052))
    glyph_thud = _pitch_sweep_sine(t, 230, 92, 8.2) * np.exp(-t / 0.036) * 0.62
    scroll_snap = _modal_bank(t, [(392.0, 0.32, 0.055), (784.0, 0.24, 0.040), (1174.66, 0.15, 0.028)])
    cues["sfx_brush_glyph_drop"] = (
        _stereo_from_lr(glyph_brush * 1.25 + glyph_thud + scroll_snap, glyph_brush * 1.18 + glyph_thud + scroll_snap * 1.005),
        "Crisp grounded calligraphy glyph stamp for Yi-Tian-Tu-Long 4-char sequence",
        "dsp:wudang_calligraphy_glyph_stamp",
        0.19,
        0.156,
    )

    t = _time_axis(0.54)
    stone_slam = _pitch_sweep_sine(t, 245, 68, 6.2) * np.exp(-t / 0.082) * 0.85
    jade_seal_modes = _modal_bank(
        t,
        [(196.0, 0.42, 0.30), (293.66, 0.40, 0.26), (587.33, 0.32, 0.20), (880.0, 0.22, 0.15), (1480.0, 0.14, 0.09)],
    )
    stone_crack = _fft_bandpass(_rng(3631).standard_normal(len(t)), 480, 3400) * np.exp(-t / 0.026) * 1.25
    vermilion_wave = _swept_bandpass_noise(0.54, 1550, 260, 1.4, 3632, 0.78) * ((1 - np.exp(-t / 0.004)) * np.exp(-t / 0.16))
    cues["sfx_seal_vermilion_slam"] = (
        _stereo_from_lr(
            stone_slam + jade_seal_modes * 0.92 + stone_crack + vermilion_wave,
            stone_slam + jade_seal_modes * 0.94 + stone_crack * 0.92 + vermilion_wave * 0.95,
        ),
        "Grand 3D Vermilion Imperial Seal earth-shattering slam (Y Thien Do Long 5th hit)",
        "dsp:wudang_vermilion_imperial_seal_slam",
        0.54,
        0.184,
    )

    return cues


# Re-trim & loudness calibration table for existing sfx_* combat masters:
# (max_dur_sec, target_act_rms, onset_ratio)
EXISTING_SFX_REMASTER: dict[str, tuple[float, float, float]] = {
    "sfx_fist_strike": (0.40, 0.160, 0.14),
    "sfx_palm_qi": (0.58, 0.158, 0.10),
    "sfx_sword_slash": (0.44, 0.160, 0.14),
    "sfx_sword_qi_fly": (0.56, 0.158, 0.10),
    "sfx_saber_cleave": (0.48, 0.162, 0.12),
    "sfx_staff_sweep": (0.46, 0.160, 0.13),
    "sfx_dart_throw": (0.36, 0.154, 0.10),
    "sfx_guqin_wave": (0.72, 0.152, 0.10),
    "sfx_flute_wave": (0.64, 0.152, 0.12),
    "sfx_qinggong_dash": (0.38, 0.146, 0.12),
    "sfx_parry_clang": (0.48, 0.162, 0.12),
    "sfx_hit_impact": (0.20, 0.112, 0.12),
    "sfx_hit_crit": (0.42, 0.168, 0.12),
    "sfx_enemy_defeat": (0.78, 0.156, 0.10),
    "sfx_climax_buddha_palm": (1.15, 0.188, 0.12),
    "sfx_climax_tinh_viem": (1.15, 0.186, 0.14),
    "sfx_climax_toai_mach": (1.05, 0.184, 0.14),
    "sfx_climax_bac_dau": (1.15, 0.188, 0.14),
    "sfx_climax_taiji_chime": (1.12, 0.184, 0.14),
    "sfx_climax_bich_hai": (1.28, 0.184, 0.10),
    "sfx_climax_phuc_ma_con": (1.15, 0.186, 0.10),
}


def main() -> None:
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    ensure_halac_backups()

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    entries_by_id: dict[str, dict[str, object]] = {e["id"]: dict(e) for e in manifest["entries"]}
    ordered_ids: list[str] = [e["id"] for e in manifest["entries"]]

    # Load lossless & backup source pools once
    source_pool: dict[str, np.ndarray] = {}
    for wav_name in [
        "q_blade_voice", "q_punch", "explode", "gl_skill_single_001",
        "gl_skill_empty_001", "gl_skill_both_001", "fight_shoot_001",
    ]:
        source_pool[wav_name] = _decode_stereo(ffmpeg_exe, ART_COMBAT_DIR / f"{wav_name}.wav")
    source_pool["IsWater00"] = _decode_stereo(ffmpeg_exe, PUB_AUDIO_DIR / "footstep" / "IsWater00.mp3")
    for sfx_id in [
        "sfx_saber_cleave", "sfx_flute_wave", "sfx_guqin_wave",
        "sfx_dart_throw", "sfx_qinggong_dash", "sfx_sword_qi_fly",
    ]:
        source_pool[sfx_id] = _decode_stereo(ffmpeg_exe, HALAC_BACKUP_DIR / f"{sfx_id}.mp3")

    with tempfile.TemporaryDirectory(prefix="hkh_v34_sfx_") as tmp_str:
        tmp_dir = Path(tmp_str)

        # 1. Remaster existing sfx_* combat cues from untouched backups
        for sfx_id, (max_dur, target_rms, onset_ratio) in EXISTING_SFX_REMASTER.items():
            raw = _decode_stereo(ffmpeg_exe, HALAC_BACKUP_DIR / f"{sfx_id}.mp3")
            mastered = _trim_onset_and_master(raw, max_dur, target_rms, onset_ratio=onset_ratio)
            dst_mp3 = PUB_COMBAT_DIR / f"{sfx_id}.mp3"
            ch, sr, dur = _encode_pcm_to_mp3(ffmpeg_exe, mastered, dst_mp3, tmp_dir)
            entry = entries_by_id[sfx_id]
            entry["bytes"] = dst_mp3.stat().st_size
            entry["channels"] = ch
            entry["sampleRateHz"] = sr
            entry["durationSec"] = dur

        # 2. Build & encode 33 distinct new Wuxia skill & multi-beat cues
        new_cues = build_new_wuxia_cues(source_pool)
        for sfx_id, (raw_stereo, role, src_tag, max_dur, target_rms) in new_cues.items():
            mastered = _trim_onset_and_master(raw_stereo, max_dur, target_rms, onset_ratio=0.10, fade_out_ms=22.0)
            dst_mp3 = PUB_COMBAT_DIR / f"{sfx_id}.mp3"
            ch, sr, dur = _encode_pcm_to_mp3(ffmpeg_exe, mastered, dst_mp3, tmp_dir)
            rel_file = f"combat/{sfx_id}.mp3"
            entries_by_id[sfx_id] = {
                "id": sfx_id,
                "category": "combat",
                "file": rel_file,
                "format": "mp3",
                "bytes": dst_mp3.stat().st_size,
                "role": role,
                "source": src_tag,
                "channels": ch,
                "sampleRateHz": sr,
                "durationSec": dur,
            }
            if sfx_id not in ordered_ids:
                ordered_ids.append(sfx_id)

    final_entries = [entries_by_id[eid] for eid in ordered_ids]
    cat_counts: dict[str, int] = {k: 0 for k in manifest["categories"].keys()}
    for e in final_entries:
        cat_counts[str(e["category"])] += 1

    manifest["entries"] = final_entries
    manifest["categories"] = cat_counts
    manifest["totalFiles"] = len(final_entries)
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(
        f"Mastered {len(EXISTING_SFX_REMASTER)} existing combat SFX + built {len(new_cues)} distinct skill SFX "
        f"-> {len(final_entries)} total manifest entries (combat={cat_counts['combat']})"
    )


if __name__ == "__main__":
    main()
