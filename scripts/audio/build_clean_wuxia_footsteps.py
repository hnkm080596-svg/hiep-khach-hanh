#!/usr/bin/env python3
"""Synthesize & master 8 crisp, organic Wuxia terrain footstep MP3s (-5.5 dBFS peak, 192k)."""
from __future__ import annotations
import json, math, subprocess, tempfile, wave
from pathlib import Path
import imageio_ffmpeg
import numpy as np
from wuxia_wave1_dsp_primitives import SR, colored_noise, fft_band, make_rng, modal_bank

PUB_DIR = Path(__file__).resolve().parents[2] / "public" / "assets" / "audio" / "footstep"

def _finish(sig: np.ndarray, peak_db: float = -5.5, fade_in_ms: float = 1.8, fade_out_ms: float = 28.0) -> np.ndarray:
    x = sig.astype(np.float64).copy()
    fi = max(1, int(fade_in_ms * 0.001 * SR))
    fo = max(1, int(fade_out_ms * 0.001 * SR))
    x[:fi] *= np.linspace(0.0, 1.0, fi) ** 1.2
    x[-fo:] *= np.linspace(1.0, 0.0, fo) ** 1.6
    target_pk = 10.0 ** (peak_db / 20.0)
    pk = float(np.max(np.abs(x))) + 1e-9
    x = np.tanh((x / pk) * 1.12) * (target_pk / math.tanh(1.12))
    return np.column_stack([x, x])

def _cloth_rustle(n: int, rng: np.random.Generator, amp: float = 0.14) -> np.ndarray:
    t = np.arange(n, dtype=np.float64) / SR
    silk = fft_band(colored_noise(n, 0.55, rng), 650.0, 3600.0)
    silk /= np.max(np.abs(silk)) + 1e-9
    env = np.exp(-((t - 0.042) / 0.048) ** 2)
    return silk * env * amp

def synth_road() -> np.ndarray:
    rng = make_rng(8801); dur = 0.22; n = int(dur * SR); t = np.arange(n) / SR
    heel = modal_bank(dur, 112.0, [(1.0, 1.0, 0.030), (1.74, 0.52, 0.019), (2.6, 0.25, 0.012)], pitch_drop_hz=-34.0)
    grit = fft_band(colored_noise(n, 0.45, rng), 420.0, 3800.0)
    grit /= np.max(np.abs(grit)) + 1e-9
    grit_env = (np.exp(-((t - 0.012) / 0.016) ** 2) + 0.65 * np.exp(-((t - 0.052) / 0.026) ** 2))
    return _finish(0.78 * heel + 0.42 * grit * grit_env + _cloth_rustle(n, rng, 0.12), -5.5)

def synth_stone() -> np.ndarray:
    rng = make_rng(8802); dur = 0.20; n = int(dur * SR); t = np.arange(n) / SR
    sole = modal_bank(dur, 148.0, [(1.0, 0.92, 0.024), (2.15, 0.58, 0.015), (3.42, 0.34, 0.009)], pitch_drop_hz=-40.0)
    tap = modal_bank(dur, 620.0, [(1.0, 0.48, 0.008), (1.68, 0.30, 0.005)], pitch_drop_hz=-90.0)
    scuff = fft_band(colored_noise(n, 0.35, rng), 800.0, 4600.0)
    scuff /= np.max(np.abs(scuff)) + 1e-9
    return _finish(0.76 * sole + 0.46 * tap + 0.24 * scuff * np.exp(-t / 0.020) + _cloth_rustle(n, rng, 0.10), -5.5)

def synth_grass() -> np.ndarray:
    rng = make_rng(8803); dur = 0.24; n = int(dur * SR); t = np.arange(n) / SR
    earth = modal_bank(dur, 92.0, [(1.0, 0.85, 0.034), (1.8, 0.36, 0.020)], pitch_drop_hz=-24.0)
    blades = fft_band(colored_noise(n, 0.38, rng), 900.0, 6200.0)
    blades /= np.max(np.abs(blades)) + 1e-9
    b_env = np.exp(-((t - 0.022) / 0.024) ** 2) + 0.72 * np.exp(-((t - 0.068) / 0.038) ** 2)
    return _finish(0.66 * earth + 0.54 * blades * b_env + _cloth_rustle(n, rng, 0.16), -6.0)

def synth_leaves() -> np.ndarray:
    rng = make_rng(8804); dur = 0.25; n = int(dur * SR); t = np.arange(n) / SR
    earth = modal_bank(dur, 98.0, [(1.0, 0.70, 0.028), (1.9, 0.32, 0.018)], pitch_drop_hz=-26.0)
    crisp = np.zeros(n, dtype=np.float64)
    for onset, f_lo, f_hi, amp in [(0.006, 1200, 7400, 0.75), (0.028, 1600, 8200, 0.90), (0.056, 950, 6400, 0.62), (0.086, 1400, 7000, 0.45)]:
        i0 = int(onset * SR); ln = min(n - i0, int(0.036 * SR))
        st = np.arange(ln) / SR
        c = fft_band(rng.standard_normal(ln), f_lo, f_hi)
        c /= np.max(np.abs(c)) + 1e-9
        crisp[i0 : i0 + ln] += amp * c * np.exp(-st / 0.011)
    return _finish(0.58 * earth + 0.62 * crisp + _cloth_rustle(n, rng, 0.14), -6.0)

def synth_snow() -> np.ndarray:
    rng = make_rng(8805); dur = 0.24; n = int(dur * SR); t = np.arange(n) / SR
    pack = modal_bank(dur, 88.0, [(1.0, 0.80, 0.038), (1.6, 0.38, 0.022)], pitch_drop_hz=-22.0)
    crunch = fft_band(colored_noise(n, 0.5, rng), 520.0, 4200.0)
    crunch /= np.max(np.abs(crunch)) + 1e-9
    squeak = np.sin(2.0 * math.pi * (1280.0 * t - 260.0 * t * t)) * np.exp(-((t - 0.038) / 0.026) ** 2) * 0.14
    c_env = np.exp(-((t - 0.024) / 0.025) ** 2) + 0.68 * np.exp(-((t - 0.066) / 0.036) ** 2)
    return _finish(0.62 * pack + 0.56 * crunch * c_env + squeak, -5.8)

def synth_water(seed: int, f_base: float) -> np.ndarray:
    rng = make_rng(seed); dur = 0.28; n = int(dur * SR); t = np.arange(n) / SR
    splash = fft_band(colored_noise(n, 0.35, rng), 520.0, 5600.0)
    splash /= np.max(np.abs(splash)) + 1e-9
    plop = np.sin(2.0 * math.pi * (f_base * t + 720.0 * t * t)) * np.exp(-t / 0.024) * 0.65
    rip = np.sin(2.0 * math.pi * (f_base * 1.48 * t + 540.0 * t * t)) * np.exp(-((t - 0.055) / 0.028) ** 2) * 0.42
    env = (1.0 - np.exp(-t / 0.005)) * np.exp(-t / 0.075)
    return _finish(0.62 * splash * env + plop + rip, -5.8)

def synth_hoof_wood() -> np.ndarray:
    rng = make_rng(8808); dur = 0.22; n = int(dur * SR)
    clop1 = modal_bank(dur, 235.0, [(1.0, 1.0, 0.022), (1.54, 0.68, 0.015), (2.42, 0.40, 0.010)], pitch_drop_hz=-48.0)
    clop2_raw = modal_bank(dur, 310.0, [(1.0, 0.72, 0.018), (1.62, 0.48, 0.012)], pitch_drop_hz=-55.0)
    out = clop1.copy()
    off = int(0.046 * SR)
    out[off:] += clop2_raw[: n - off] * 0.68
    return _finish(out + _cloth_rustle(n, rng, 0.08), -5.2)

def encode_mp3(stereo: np.ndarray, dst: Path) -> None:
    ff = imageio_ffmpeg.get_ffmpeg_exe()
    pcm = np.clip(np.round(stereo * 32767.0), -32767, 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        wav_p = Path(tf.name)
    try:
        with wave.open(str(wav_p), "wb") as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
        subprocess.run([ff, "-y", "-i", str(wav_p), "-codec:a", "libmp3lame", "-b:a", "192k", str(dst)], check=True, capture_output=True)
    finally:
        wav_p.unlink(missing_ok=True)

def main() -> None:
    PUB_DIR.mkdir(parents=True, exist_ok=True)
    jobs = {
        "Road00.mp3": synth_road(), "ST00.mp3": synth_stone(), "Grass_Audio00.mp3": synth_grass(),
        "Leaves00.mp3": synth_leaves(), "Snow00.mp3": synth_snow(), "IsWater00.mp3": synth_water(8806, 390.0),
        "IsWater01.mp3": synth_water(8807, 455.0), "HObject00.mp3": synth_hoof_wood(),
    }
    manifest_path = PUB_DIR.parent / "audio-manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    entries = {e["file"]: e for e in manifest["entries"] if e["category"] == "footstep"}
    if set(entries) != {f"footstep/{name}" for name in jobs}:
        raise ValueError("Footstep manifest and synthesis jobs disagree")
    for name, buf in jobs.items():
        encode_mp3(buf, PUB_DIR / name)
        entries[f"footstep/{name}"].update(bytes=(PUB_DIR / name).stat().st_size, durationSec=round(len(buf) / SR, 3))
        pk_db = 20 * math.log10(float(np.max(np.abs(buf))) + 1e-9)
        rms_db = 20 * math.log10(float(np.sqrt(np.mean(buf ** 2))) + 1e-9)
        print(f"{name}: peak={pk_db:.1f}dB rms={rms_db:.1f}dB")

    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

if __name__ == "__main__":
    main()
