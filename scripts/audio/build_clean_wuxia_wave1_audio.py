#!/usr/bin/env python3
"""Build 21 copyright-clean Wave 1 spatial ambient & Wuxia UI MP3s and update manifest."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
import imageio_ffmpeg
import numpy as np

from wuxia_wave1_dsp_primitives import SR
from wuxia_wave1_env_recipes import (
    synth_env_fire_crackle, synth_env_forge_ember, synth_env_stream_flow,
    synth_env_temple_bell, synth_env_torch_flame, synth_env_waterfall_heavy,
)
from wuxia_wave1_sky_recipes import (
    synth_env_bamboo_rustle, synth_env_night_crickets, synth_env_wind_gust,
)
from wuxia_wave1_ui_recipes import (
    synth_ui_click_jade, synth_ui_drawer_close, synth_ui_drawer_open,
    synth_ui_equip_jade, synth_ui_hover_bamboo, synth_ui_tab_paper,
)
from wuxia_wave1_ui_recipes_b import (
    synth_ui_breakthrough_gong, synth_ui_coin_pouch, synth_ui_consume_elixir,
    synth_ui_error_seal, synth_ui_meridian_pulse, synth_ui_mount_saddle,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
PUB_AUDIO = REPO_ROOT / "public" / "assets" / "audio"
MANIFEST_PATH = PUB_AUDIO / "audio-manifest.json"

SPECS = [
    ("env_waterfall_heavy", "ambient", synth_env_waterfall_heavy, "3D positional heavy waterfall cascade loop"),
    ("env_stream_flow", "ambient", synth_env_stream_flow, "3D positional stream and waterwheel flow loop"),
    ("env_fire_crackle", "ambient", synth_env_fire_crackle, "3D positional campfire and hearth crackle loop"),
    ("env_torch_flame", "ambient", synth_env_torch_flame, "3D positional brazier and torch flame loop"),
    ("env_forge_ember", "ambient", synth_env_forge_ember, "3D positional blacksmith stone forge loop"),
    ("env_temple_bell", "ambient", synth_env_temple_bell, "3D positional cast-bronze temple bell toll"),
    ("env_wind_gust", "ambient", synth_env_wind_gust, "Episodic mountain wind gust stereo loop"),
    ("env_bamboo_rustle", "ambient", synth_env_bamboo_rustle, "Bamboo grove wind foliage stereo loop"),
    ("env_night_crickets", "ambient", synth_env_night_crickets, "Outdoor night cricket chorus stereo loop"),
    ("ui_hover_bamboo", "ui", synth_ui_hover_bamboo, "Bamboo slip soft UI hover tick"),
    ("ui_click_jade", "ui", synth_ui_click_jade, "Jade token and hardwood UI button tap"),
    ("ui_tab_paper", "ui", synth_ui_tab_paper, "Rice-paper page and tab switch"),
    ("ui_drawer_open", "ui", synth_ui_drawer_open, "Silk scroll unfurl drawer open"),
    ("ui_drawer_close", "ui", synth_ui_drawer_close, "Silk scroll settle drawer close"),
    ("ui_equip_jade", "ui", synth_ui_equip_jade, "Jade pendant chime equip cue"),
    ("ui_consume_elixir", "ui", synth_ui_consume_elixir, "Elixir gourd cork and qi resonance"),
    ("ui_mount_saddle", "ui", synth_ui_mount_saddle, "Leather saddle cinch and stirrup clink"),
    ("ui_coin_pouch", "ui", synth_ui_coin_pouch, "Silver tael and copper coin trade clink"),
    ("ui_meridian_pulse", "ui", synth_ui_meridian_pulse, "Dantian meridian pulse and harmonic"),
    ("ui_breakthrough_gong", "ui", synth_ui_breakthrough_gong, "Bronze gong breakthrough and trial bloom"),
    ("ui_error_seal", "ui", synth_ui_error_seal, "Muted wooden seal block rejection thud"),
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
        br = "160k" if cat == "ambient" else "192k"
        subprocess.run(
            [ffmpeg, "-y", "-v", "error", "-f", "s16le", "-ar", str(SR), "-ac", str(ch),
             "-i", "-", "-c:a", "libmp3lame", "-b:a", br, str(out_p)],
            input=s16, check=True,
        )
        entry = {
            "id": eid, "category": cat, "file": rel, "format": "mp3",
            "bytes": out_p.stat().st_size, "role": role,
            "source": f"dsp-clean-wave1:{eid}", "channels": ch,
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
