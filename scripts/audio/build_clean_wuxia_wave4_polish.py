#!/usr/bin/env python3
"""Build 6 copyright-clean Wave 4 weather and foley MP3s and update audio-manifest.json."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
import imageio_ffmpeg
import numpy as np

from wuxia_wave1_dsp_primitives import SR
from wuxia_wave4_polish_recipes import (
    synth_env_rain_shower,
    synth_env_thunder_distant,
    synth_ui_fishing_cast,
    synth_ui_fishing_splash,
    synth_ui_scroll_impart,
    synth_ui_weiqi_stone,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
PUB_AUDIO = REPO_ROOT / "public" / "assets" / "audio"
MANIFEST_PATH = PUB_AUDIO / "audio-manifest.json"

SPECS = [
    ("env_rain_shower", "ambient", synth_env_rain_shower, "Dynamic 3D weather rainfall canopy and droplet stereo loop"),
    ("env_thunder_distant", "ambient", synth_env_thunder_distant, "Dynamic 3D weather distant mountain valley thunder roll"),
    ("ui_fishing_cast", "profession", synth_ui_fishing_cast, "Bamboo fishing rod whip, silk line zip, and bobber plop"),
    ("ui_fishing_splash", "profession", synth_ui_fishing_splash, "Overworld fishing bite strike and water splash"),
    ("ui_weiqi_stone", "ui", synth_ui_weiqi_stone, "Yunzi Weiqi stone snap on resonant Kaya wood Goban"),
    ("ui_scroll_impart", "ui", synth_ui_scroll_impart, "Martial secret manual unfurl and pentatonic Qi impartation chime"),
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
        br = "160k" if cat == "ambient" else "128k"
        subprocess.run(
            [ffmpeg, "-y", "-v", "error", "-f", "s16le", "-ar", str(SR), "-ac", str(ch),
             "-i", "-", "-c:a", "libmp3lame", "-b:a", br, str(out_p)],
            input=s16, check=True,
        )
        entry = {
            "id": eid, "category": cat, "file": rel, "format": "mp3",
            "bytes": out_p.stat().st_size, "role": role,
            "source": f"dsp-clean-wave4:{eid}", "channels": ch,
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
