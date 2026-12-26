#!/usr/bin/env python3
"""Compose & encode 6 copyright-clean pentatonic Wuxia BGM & combat stinger MP3s."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
import imageio_ffmpeg
import numpy as np

from wuxia_wave1_dsp_primitives import SR, make_rng, master_one_shot
from wuxia_wave2_bgm_instruments import (
    bianzhong_bell,
    finalize_bgm_loop,
    guqin_note,
    guzheng_pluck,
    mix_at,
    tanggu_drum,
    xiao_flute_note,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
PUB_AUDIO = REPO_ROOT / "public" / "assets" / "audio"
MANIFEST_PATH = PUB_AUDIO / "audio-manifest.json"


def compose_guqin_tinh_tam() -> np.ndarray:
    rng = make_rng(8101)
    dur = 35.0
    st = np.zeros((int(dur * SR), 2), dtype=np.float64)
    # D Gong pentatonic: D3(50), A3(57), D4(62), E4(64), F#4(66), A4(69), B4(71), D5(74)
    bass_prog = [50, 57, 54, 47, 50, 57, 52, 57]
    melody = [69, 66, 64, 62, 66, 69, 71, 69, 74, 71, 69, 66, 64, 62, 64, 62]
    for bar, b_note in enumerate(bass_prog):
        t0 = bar * 4.2
        mix_at(st, guqin_note(b_note, 4.4, rng), t0, amp=0.58, pan=0.38)
        m1 = melody[(bar * 2) % len(melody)]
        m2 = melody[(bar * 2 + 1) % len(melody)]
        mix_at(st, guqin_note(m1, 2.5, rng, glide_semi=-2.0 if bar % 2 == 0 else 0.0), t0 + 0.65, amp=0.52, pan=0.60)
        mix_at(st, guqin_note(m2, 2.3, rng), t0 + 2.35, amp=0.46, pan=0.55)
        if bar % 2 == 1:
            mix_at(st, xiao_flute_note(m1 + 12 if m1 < 66 else m1, 3.1, rng, bright=0.22), t0 + 0.9, amp=0.24, pan=0.66)
    return finalize_bgm_loop(st, fade_s=3.0, reverb_wet=0.42, target_rms=0.125, rng=rng)


def compose_dao_hoa_hai_van() -> np.ndarray:
    rng = make_rng(8102)
    dur = 35.0
    st = np.zeros((int(dur * SR), 2), dtype=np.float64)
    # G Zhi pentatonic: G3(55), A3(57), B3(59), D4(62), E4(64), G4(67), A4(69), B4(71), D5(74), E5(76)
    arp_roots = [[55, 62, 67, 71], [52, 59, 64, 67], [57, 64, 69, 74], [50, 57, 62, 69]]
    xiao_line = [71, 74, 76, 74, 71, 69, 67, 69]
    for bar in range(8):
        t0 = bar * 4.2
        chord = arp_roots[bar % 4]
        for idx, note in enumerate(chord):
            mix_at(st, guzheng_pluck(note, 2.8, rng), t0 + idx * 0.42, amp=0.42, pan=0.30 + idx * 0.14)
        mix_at(st, guzheng_pluck(chord[2] + 12, 2.2, rng), t0 + 2.3, amp=0.32, pan=0.68)
        mix_at(st, xiao_flute_note(xiao_line[bar], 3.3, rng, bright=0.34), t0 + 0.5, amp=0.28, pan=0.52)
        if bar % 4 == 0:
            mix_at(st, bianzhong_bell(79, 3.6), t0 + 0.1, amp=0.16, pan=0.72)
    return finalize_bgm_loop(st, fade_s=3.0, reverb_wet=0.40, target_rms=0.13, rng=rng)

def compose_mieu_cuong_u_tich() -> np.ndarray:
    rng = make_rng(8103)
    dur = 33.0
    st = np.zeros((int(dur * SR), 2), dtype=np.float64)
    # E Yu minor pentatonic: E3(52), G3(55), A3(57), B3(59), D4(62), E4(64), G4(67), A4(69), B4(71)
    drones = [52, 55, 50, 52, 47, 50, 52, 52]
    motif = [64, 67, 69, 67, 64, 62, 59, 64]
    for bar in range(8):
        t0 = bar * 3.9
        mix_at(st, guqin_note(drones[bar], 4.0, rng), t0, amp=0.52, pan=0.40)
        mix_at(st, xiao_flute_note(motif[bar], 3.2, rng, bright=0.18), t0 + 0.45, amp=0.31, pan=0.62)
        mix_at(st, guzheng_pluck(motif[(bar + 3) % 8] + 12, 1.8, rng), t0 + 2.1, amp=0.25, pan=0.34)
        if bar % 2 == 0:
            mix_at(st, bianzhong_bell(52 + 12, 4.0), t0 + 1.4, amp=0.22, pan=0.70)
    return finalize_bgm_loop(st, fade_s=3.0, reverb_wet=0.48, target_rms=0.12, rng=rng)


def compose_combat_giang_ho() -> np.ndarray:
    rng = make_rng(8104)
    beat = 60.0 / 132.0
    bars = 16
    dur = bars * 4 * beat + 3.0
    st = np.zeros((int(dur * SR), 2), dtype=np.float64)
    riff = [62, 65, 67, 69, 72, 69, 67, 65, 62, 67, 69, 74, 72, 69, 67, 69]
    drum_low = tanggu_drum(78.0, 0.42, rng)
    drum_rim = tanggu_drum(78.0, 0.14, rng, rim=True)
    for b in range(bars * 4):
        tb = b * beat
        if b % 4 in (0, 2):
            mix_at(st, drum_low, tb, amp=0.56 if b % 4 == 0 else 0.44, pan=0.50)
        if b % 2 == 1:
            mix_at(st, drum_rim, tb + beat * 0.5, amp=0.28, pan=0.38 if b % 4 == 1 else 0.62)
        note = riff[b % len(riff)]
        mix_at(st, guzheng_pluck(note, 0.75, rng), tb, amp=0.44, pan=0.35 + (b % 3) * 0.15)
        if b % 4 == 0:
            mix_at(st, guqin_note(note - 12, 1.4, rng), tb, amp=0.42, pan=0.46)
        if b % 8 == 0:
            mix_at(st, xiao_flute_note(note + 12, beat * 3.4, rng, bright=0.62), tb, amp=0.30, pan=0.56)
    return finalize_bgm_loop(st, fade_s=2.4, reverb_wet=0.26, target_rms=0.145, rng=rng)

def compose_boss_quyet_chien() -> np.ndarray:
    rng = make_rng(8105)
    beat = 60.0 / 144.0
    bars = 18
    dur = bars * 4 * beat + 2.8
    st = np.zeros((int(dur * SR), 2), dtype=np.float64)
    ost = [57, 60, 62, 64, 67, 64, 62, 60, 57, 64, 67, 69, 72, 69, 67, 64]
    war_drum = tanggu_drum(62.0, 0.50, rng)
    sub_drum = tanggu_drum(48.0, 0.65, rng)
    rim = tanggu_drum(74.0, 0.14, rng, rim=True)
    for b in range(bars * 4):
        tb = b * beat
        mix_at(st, war_drum if b % 2 == 0 else rim, tb, amp=0.58 if b % 4 == 0 else 0.34, pan=0.50)
        if b % 4 == 3:
            mix_at(st, sub_drum, tb + beat * 0.5, amp=0.46, pan=0.48)
        n0 = ost[b % len(ost)]
        mix_at(st, guzheng_pluck(n0, 0.62, rng), tb, amp=0.46, pan=0.32)
        mix_at(st, guzheng_pluck(n0 + 7, 0.52, rng), tb + beat * 0.5, amp=0.34, pan=0.68)
        if b % 8 == 0:
            mix_at(st, bianzhong_bell(n0 - 12, 2.8), tb, amp=0.38, pan=0.50)
            mix_at(st, xiao_flute_note(n0 + 12, beat * 3.6, rng, bright=0.75), tb, amp=0.35, pan=0.55)
    return finalize_bgm_loop(st, fade_s=2.2, reverb_wet=0.28, target_rms=0.155, rng=rng)


def compose_combat_victory() -> np.ndarray:
    rng = make_rng(8106)
    st = np.zeros((int(3.4 * SR), 2), dtype=np.float64)
    gliss = [62, 64, 66, 69, 71, 74, 76, 78, 81]
    for i, note in enumerate(gliss):
        mix_at(st, guzheng_pluck(note, 1.9, rng), 0.03 + i * 0.065, amp=0.44, pan=0.25 + i * 0.06)
    mix_at(st, bianzhong_bell(62, 3.1), 0.58, amp=0.55, pan=0.50)
    mix_at(st, xiao_flute_note(74, 2.1, rng, bright=0.45), 0.60, amp=0.32, pan=0.54)
    return master_one_shot(finalize_bgm_loop(st, fade_s=0.0, reverb_wet=0.36, target_rms=0.145, rng=rng), target_rms=0.145, peak_limit=0.84, attack_ms=2.0, release_ms=220.0)

SPECS = [
    ("bgm_guqin_tinh_tam", "bgm", compose_guqin_tinh_tam, "Homestead Guqin and Xiao D-Gong meditation loop"),
    ("bgm_dao_hoa_hai_van", "bgm", compose_dao_hoa_hai_van, "Peach Blossom Island Guzheng and Xiao loop"),
    ("bgm_mieu_cuong_u_tich", "bgm", compose_mieu_cuong_u_tich, "Miao frontier Yu-mode Xiao and bronze bell loop"),
    ("bgm_combat_giang_ho", "bgm", compose_combat_giang_ho, "Jianghu 132-BPM martial skirmish BGM loop"),
    ("bgm_boss_quyet_chien", "bgm", compose_boss_quyet_chien, "Grand 144-BPM Boss duel war-drum BGM loop"),
    ("ui_combat_victory", "ui", compose_combat_victory, "Guzheng glissando and bronze bell victory stinger"),
]


def main() -> None:
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    by_id = {e["id"]: e for e in manifest["entries"]}
    order = [e["id"] for e in manifest["entries"]]

    for eid, cat, fn, role in SPECS:
        pcm = np.clip(fn(), -0.98, 0.98)
        ch = 1 if pcm.ndim == 1 else pcm.shape[1]
        dur = round(float(len(pcm)) / SR, 3)
        s16 = (pcm * 32767.0).astype(np.int16).tobytes()
        rel = f"{cat}/{eid}.mp3"
        out_p = PUB_AUDIO / cat / f"{eid}.mp3"
        out_p.parent.mkdir(parents=True, exist_ok=True)
        br = "192k" if cat == "bgm" else "128k"
        subprocess.run(
            [ffmpeg, "-y", "-v", "error", "-f", "s16le", "-ar", str(SR), "-ac", str(ch),
             "-i", "-", "-c:a", "libmp3lame", "-b:a", br, str(out_p)],
            input=s16, check=True,
        )
        entry = {
            "id": eid, "category": cat, "file": rel, "format": "mp3",
            "bytes": out_p.stat().st_size, "role": role,
            "source": f"dsp-clean-wave2:{eid}", "channels": ch,
            "sampleRateHz": SR, "durationSec": dur,
        }
        if eid not in by_id:
            order.append(eid)
        by_id[eid] = entry
        print(f"OK {rel}: {ch}ch, {dur:.2f}s, {entry['bytes']}B")

    entries = [by_id[k] for k in order]
    cats = {c: 0 for c in ["ambient", "bgm", "combat", "footstep", "profession", "ui"]}
    for e in entries:
        cats[e["category"]] += 1
    manifest["entries"] = entries
    manifest["totalFiles"] = len(entries)
    manifest["categories"] = cats
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print("UPDATED MANIFEST:", manifest["totalFiles"], cats)


if __name__ == "__main__":
    main()
