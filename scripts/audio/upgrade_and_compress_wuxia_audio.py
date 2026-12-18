#!/usr/bin/env python3
"""Upgrade 27 dsp-synth combat SFX from authentic Ha Lac & Co Long WAVs and
compress all 99 audio-manifest entries to high-quality MP3 under public/assets/audio.

Reads lossless masters from art-source/audio and E:\\HaLacAsset\\AudioClip without
modifying those source directories, trims leading/trailing dead air on the 27
combat cues so attack audio fires within 5ms of cast, masters peaks/loudness
cleanly, encodes transparent MP3s, removes superseded .wav files in
public/assets/audio, and updates audio-manifest.json.
"""

from __future__ import annotations

import json
import subprocess
import tempfile
import wave
from pathlib import Path

import imageio_ffmpeg
import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
ART_AUDIO_DIR = REPO_ROOT / "art-source" / "audio"
PUB_AUDIO_DIR = REPO_ROOT / "public" / "assets" / "audio"
MANIFEST_PATH = PUB_AUDIO_DIR / "audio-manifest.json"
HALAC_DIR = Path(r"E:\HaLacAsset\AudioClip")

TARGET_SR = 44100
BITRATE_BY_CAT = {
    "bgm": "192k",
    "ambient": "160k",
    "combat": "128k",
    "profession": "128k",
    "ui": "128k",
    "footstep": "128k",
}

# (id, source_path, source_label, role, max_active_sec, norm_rms)
COMBAT_UPGRADES: dict[str, tuple[Path, str, str, float, float]] = {
    "sfx_fist_strike": (
        HALAC_DIR / "ky_nang__mu_skill_wp0a015.wav",
        "halac:ky_nang__mu_skill_wp0a015.wav",
        "Ha Lac unarmed fist strike (Hoa Quyen)",
        0.70,
        0.18,
    ),
    "sfx_palm_qi": (
        HALAC_DIR / "ky_nang__mu_skill_wp0a024.wav",
        "halac:ky_nang__mu_skill_wp0a024.wav",
        "Ha Lac internal palm qi strike (Lien Hoa Chuong)",
        1.10,
        0.19,
    ),
    "sfx_sword_slash": (
        HALAC_DIR / "ky_nang__skill_ma0302_b01.wav",
        "halac:ky_nang__skill_ma0302_b01.wav",
        "Ha Lac flowing sword slash (Nhieu Chi Nhu Kiem)",
        0.95,
        0.18,
    ),
    "sfx_sword_qi_fly": (
        HALAC_DIR / "ky_nang__skill_ma0306_b02.wav",
        "halac:ky_nang__skill_ma0306_b02.wav",
        "Ha Lac soaring sword qi wave (Hao Nhien Kiem Khi)",
        1.15,
        0.19,
    ),
    "sfx_saber_cleave": (
        HALAC_DIR / "ky_nang__mu_skill_wp1c037.wav",
        "halac:ky_nang__mu_skill_wp1c037.wav",
        "Ha Lac heavy saber cleave (Bat Dao Thuat)",
        0.95,
        0.19,
    ),
    "sfx_staff_sweep": (
        HALAC_DIR / "ky_nang__mu_skill_wp3c014.wav",
        "halac:ky_nang__mu_skill_wp3c014.wav",
        "Ha Lac Shaolin staff sweep (Thai To Con Phap)",
        0.95,
        0.19,
    ),
    "sfx_dart_throw": (
        HALAC_DIR / "ky_nang__mu_skill_wp0b018.wav",
        "halac:ky_nang__mu_skill_wp0b018.wav",
        "Ha Lac hidden-dart volley (Bich Lan Cham)",
        0.75,
        0.18,
    ),
    "sfx_guqin_wave": (
        HALAC_DIR / "ky_nang__skill_ma0601_a01.wav",
        "halac:ky_nang__skill_ma0601_a01.wav",
        "Ha Lac guqin harmonic wave",
        1.20,
        0.18,
    ),
    "sfx_flute_wave": (
        HALAC_DIR / "ky_nang__skill_ma0607_c01.wav",
        "halac:ky_nang__skill_ma0607_c01.wav",
        "Ha Lac bamboo flute qi resonance",
        1.20,
        0.18,
    ),
    "sfx_qinggong_dash": (
        HALAC_DIR / "ky_nang__mu_skill_sprint004a.wav",
        "halac:ky_nang__mu_skill_sprint004a.wav",
        "Ha Lac qinggong sprint whoosh",
        0.52,
        0.17,
    ),
    "sfx_parry_clang": (
        ART_AUDIO_DIR / "combat" / "block.wav",
        "colong:assets/resources_audio/skillsound/block.wav",
        "Co Long steel weapon parry clang",
        0.65,
        0.19,
    ),
    "sfx_hit_impact": (
        HALAC_DIR / "hieu_ung__q_damage.wav",
        "halac:hieu_ung__q_damage.wav",
        "Ha Lac crisp hit impact",
        0.35,
        0.21,
    ),
    "sfx_hit_crit": (
        HALAC_DIR / "ky_nang__skill_ma1202_a03.wav",
        "halac:ky_nang__skill_ma1202_a03.wav",
        "Ha Lac heavy critical strike impact",
        0.60,
        0.23,
    ),
    "sfx_enemy_defeat": (
        ART_AUDIO_DIR / "combat" / "collapse.wav",
        "colong:assets/resources_audio/skillsound/collapse.wav",
        "Co Long enemy defeat collapse",
        1.05,
        0.19,
    ),
    "sfx_climax_buddha_palm": (
        HALAC_DIR / "ky_nang__mu_skill_wp0a013.wav",
        "halac:ky_nang__mu_skill_wp0a013.wav",
        "Ha Lac climax Buddha palm slam (Kim Cuong An)",
        1.45,
        0.22,
    ),
    "sfx_climax_tinh_viem": (
        HALAC_DIR / "ky_nang__skill_ma0205_c01.wav",
        "halac:ky_nang__skill_ma0205_c01.wav",
        "Ha Lac climax purifying strike (Tam Gioi Diet Tuyet)",
        1.55,
        0.22,
    ),
    "sfx_climax_toai_mach": (
        HALAC_DIR / "ky_nang__skill_ma1301_b02.wav",
        "halac:ky_nang__skill_ma1301_b02.wav",
        "Ha Lac climax meridian shatter (Bac Minh Ngu Kinh Chi)",
        1.35,
        0.21,
    ),
    "sfx_climax_bac_dau": (
        HALAC_DIR / "ky_nang__skill_ma0303_c01.wav",
        "halac:ky_nang__skill_ma0303_c01.wav",
        "Ha Lac climax seven-star sword drop (Nhat Kiem Tay Lai)",
        1.55,
        0.22,
    ),
    "sfx_climax_taiji_chime": (
        HALAC_DIR / "ky_nang__mu_skill_wp0a008.wav",
        "halac:ky_nang__mu_skill_wp0a008.wav",
        "Ha Lac climax Taiji resonance (Cuu Cung Bat Quai)",
        1.45,
        0.21,
    ),
    "sfx_climax_bich_hai": (
        HALAC_DIR / "ky_nang__skill_ma0604_c01.wav",
        "halac:ky_nang__skill_ma0604_c01.wav",
        "Ha Lac climax jade-sea tidal flute (Bich Hai Trieu Sinh)",
        1.85,
        0.20,
    ),
    "sfx_climax_phuc_ma_con": (
        HALAC_DIR / "ky_nang__skill_ma0512_c01.wav",
        "halac:ky_nang__skill_ma0512_c01.wav",
        "Ha Lac climax demon-subduing staff (Dai Vi Da Xu)",
        1.55,
        0.22,
    ),
    "sfx_boss_telegraph_amber": (
        HALAC_DIR / "ky_nang__mu_ml_cast003.wav",
        "halac:ky_nang__mu_ml_cast003.wav",
        "Ha Lac boss amber directional windup cue",
        0.95,
        0.18,
    ),
    "sfx_boss_telegraph_crimson": (
        HALAC_DIR / "ky_nang__mu_ml_cast005.wav",
        "halac:ky_nang__mu_ml_cast005.wav",
        "Ha Lac boss crimson heavy windup cue",
        1.10,
        0.20,
    ),
    "sfx_boss_phase2_baokhi": (
        HALAC_DIR / "ky_nang__mu_skill_wp0c016.wav",
        "halac:ky_nang__mu_skill_wp0c016.wav",
        "Ha Lac boss Phase 2 roar awakening (Su Tu Hong)",
        1.75,
        0.22,
    ),
    "sfx_boss_heavy_impact": (
        HALAC_DIR / "hieu_ung__q_heavyfall.wav",
        "halac:hieu_ung__q_heavyfall.wav",
        "Ha Lac boss heavy slam earthshake",
        1.25,
        0.22,
    ),
    "sfx_boss_break_stagger": (
        ART_AUDIO_DIR / "combat" / "explode.wav",
        "colong:assets/resources_audio/skillsound/explode.wav",
        "Co Long boss posture break shatter",
        1.05,
        0.21,
    ),
    "sfx_boss_defeat_gong": (
        HALAC_DIR / "hieu_ung__q_dong.wav",
        "halac:hieu_ung__q_dong.wav",
        "Ha Lac temple bronze gong boss defeat",
        2.35,
        0.20,
    ),
}


def trim_and_master_wav(src: Path, dst_wav: Path, max_active_sec: float, target_rms: float) -> None:
    """Trim leading silence to <=5ms, cap decay tail with smooth fade, normalize without clipping."""
    with wave.open(str(src), "rb") as w:
        sr = w.getframerate()
        ch = w.getnchannels()
        sw = w.getsampwidth()
        raw = w.readframes(w.getnframes())
    if sw != 2:
        raise ValueError(f"Unsupported sample width {sw} in {src}")

    arr = np.frombuffer(raw, dtype=np.int16).astype(np.float64) / 32768.0
    frames = arr.reshape(-1, ch)
    if ch == 1:
        frames = np.repeat(frames, 2, axis=1)
        ch = 2

    mono_abs = np.max(np.abs(frames), axis=1)
    active = np.where(mono_abs > 0.012)[0]
    start_idx = max(0, int(active[0]) - int(0.005 * sr)) if len(active) else 0
    end_limit = start_idx + int(round(max_active_sec * sr))
    active_end = (int(active[-1]) + int(0.060 * sr)) if len(active) else len(frames)
    end_idx = min(len(frames), active_end, end_limit)
    if end_idx - start_idx < int(0.08 * sr):
        end_idx = min(len(frames), start_idx + int(max_active_sec * sr))

    clipped = frames[start_idx:end_idx].copy()
    fade_in = min(len(clipped), int(0.004 * sr))
    if fade_in > 0:
        clipped[:fade_in] *= np.linspace(0.0, 1.0, fade_in)[:, None]

    fade_out = min(len(clipped) // 2, int(0.095 * sr))
    if fade_out > 0:
        clipped[-fade_out:] *= np.linspace(1.0, 0.0, fade_out)[:, None]

    rms = float(np.sqrt(np.mean(clipped ** 2)))
    if rms < 1e-5:
        raise ValueError(f"Silent trimmed clip produced from {src}")
    gain = min(target_rms / rms, 0.89 / max(1e-6, float(np.max(np.abs(clipped)))))
    clipped = np.tanh(clipped * gain * 1.05) * 0.89
    pcm = np.clip(np.round(clipped * 32767.0), -32768, 32767).astype(np.int16)

    with wave.open(str(dst_wav), "wb") as out:
        out.setnchannels(ch)
        out.setsampwidth(2)
        out.setframerate(sr)
        out.writeframes(pcm.tobytes())


def encode_mp3(ffmpeg_exe: str, src_wav: Path, dst_mp3: Path, bitrate: str) -> tuple[int, int, float]:
    """Encode source WAV to clean 44.1kHz stereo/mono MP3 and return (channels, sr, durationSec)."""
    dst_mp3.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg_exe,
        "-y",
        "-v",
        "error",
        "-i",
        str(src_wav),
        "-vn",
        "-ar",
        str(TARGET_SR),
        "-c:a",
        "libmp3lame",
        "-b:a",
        bitrate,
        "-write_xing",
        "1",
        str(dst_mp3),
    ]
    subprocess.run(cmd, check=True)

    probe = subprocess.run(
        [ffmpeg_exe, "-v", "error", "-i", str(dst_mp3), "-f", "s16le", "-"],
        capture_output=True,
        check=True,
    )
    with wave.open(str(src_wav), "rb") as w:
        orig_ch = w.getnchannels()
        dur = round(w.getnframes() / w.getframerate(), 3)
    if len(probe.stdout) < 128:
        raise RuntimeError(f"Encoded MP3 decoded to empty PCM: {dst_mp3}")
    return orig_ch, TARGET_SR, dur


def main() -> None:
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    entries = manifest["entries"]

    with tempfile.TemporaryDirectory(prefix="hkh_audio_upg_") as tmp_dir_str:
        tmp_dir = Path(tmp_dir_str)
        updated_entries = []

        for entry in entries:
            eid = entry["id"]
            cat = entry["category"]
            rel_old = Path(entry["file"])
            rel_mp3 = rel_old.with_suffix(".mp3")
            dst_mp3 = PUB_AUDIO_DIR / rel_mp3
            bitrate = BITRATE_BY_CAT[cat]

            if eid in COMBAT_UPGRADES:
                src_wav, src_label, role, max_sec, rms_target = COMBAT_UPGRADES[eid]
                if not src_wav.exists():
                    raise FileNotFoundError(f"Missing upgrade source WAV for {eid}: {src_wav}")
                mastered_wav = tmp_dir / f"{eid}.wav"
                trim_and_master_wav(src_wav, mastered_wav, max_sec, rms_target)
                ch, sr, dur = encode_mp3(ffmpeg_exe, mastered_wav, dst_mp3, bitrate)
                entry_source = src_label
                entry_role = role
            else:
                src_wav = ART_AUDIO_DIR / rel_old
                if not src_wav.exists():
                    src_wav = PUB_AUDIO_DIR / rel_old
                if not src_wav.exists():
                    raise FileNotFoundError(f"Missing master WAV for {eid}: {src_wav}")
                ch, sr, dur = encode_mp3(ffmpeg_exe, src_wav, dst_mp3, bitrate)
                entry_source = entry["source"]
                entry_role = entry.get("role")

            old_pub_wav = PUB_AUDIO_DIR / rel_old
            if old_pub_wav.exists() and old_pub_wav.suffix.lower() == ".wav":
                old_pub_wav.unlink()

            new_entry = {
                "id": eid,
                "category": cat,
                "file": rel_mp3.as_posix(),
                "format": "mp3",
                "bytes": dst_mp3.stat().st_size,
                **({"role": entry_role} if entry_role else {}),
                "source": entry_source,
                "channels": ch,
                "sampleRateHz": sr,
                "durationSec": dur,
            }
            updated_entries.append(new_entry)

    manifest["entries"] = updated_entries
    manifest["totalFiles"] = len(updated_entries)
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    total_bytes = sum(e["bytes"] for e in updated_entries)
    print(f"Upgraded 27 combat SFX & compressed {len(updated_entries)} MP3 files -> {total_bytes / (1024 * 1024):.2f} MiB")


if __name__ == "__main__":
    main()
