#!/usr/bin/env python3
"""Download & master 9 verified PeriTune Wuxia/Chinese BGM tracks (CC BY 4.0)."""

from __future__ import annotations

import json
import subprocess
import urllib.request
from pathlib import Path
import imageio_ffmpeg
import numpy as np
from wuxia_wave1_dsp_primitives import SR, equal_power_loop

REPO_ROOT = Path(__file__).resolve().parents[2]
CACHE_DIR = REPO_ROOT / "art-source" / "audio" / "peritune_cc_by_4"
PUB_AUDIO = REPO_ROOT / "public" / "assets" / "audio"
MANIFEST_PATH = PUB_AUDIO / "audio-manifest.json"

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) HiepKhachHanh-AudioFetcher/1.0"

PERITUNE_TRACKS = [
    (
        "bgm_pt_wuxia",
        "Wuxia",
        "https://peritune.com/music/PerituneMaterial_Wuxia.mp3",
        "https://peritune.com/blog/2018/06/24/wuxia/",
        "PeriTune Wuxia heroic Chinese orchestral Boss battle BGM (CC BY 4.0)",
    ),
    (
        "bgm_pt_wuxia2",
        "Wuxia2 (Orchestra)",
        "https://peritune.com/music/PerituneMaterial_Wuxia2.mp3",
        "https://peritune.com/blog/2018/10/13/wuxia2/",
        "PeriTune Wuxia2 high-intensity martial combat BGM (CC BY 4.0)",
    ),
    (
        "bgm_pt_wuxia2_guzheng",
        "Wuxia2 (Guzheng & Pipa)",
        "https://peritune.com/music/PerituneMaterial_Wuxia2_Guzheng_Pipa.mp3",
        "https://peritune.com/blog/2018/10/13/wuxia2/",
        "PeriTune Wuxia2 Guzheng and Pipa mountain pass BGM (CC BY 4.0)",
    ),
    (
        "bgm_pt_wuxia3",
        "Wuxia3 (Orchestra)",
        "https://peritune.com/music/PerituneMaterial_Wuxia3.mp3",
        "https://peritune.com/blog/2021/05/22/wuxia3/",
        "PeriTune Wuxia3 Dizi and Erhu orchestral combat BGM (CC BY 4.0)",
    ),
    (
        "bgm_pt_wuxia3_healing",
        "Wuxia3 (Healing)",
        "https://peritune.com/music/PerituneMaterial_Wuxia3_Healing.mp3",
        "https://peritune.com/blog/2021/05/22/wuxia3/",
        "PeriTune Wuxia3 Healing serene Dizi and Guzheng travel BGM (CC BY 4.0)",
    ),
    (
        "bgm_pt_shenxian",
        "Shenxian",
        "https://peritune.com/music/PerituneMaterial_Shenxian.mp3",
        "https://peritune.com/blog/2020/06/05/shenxian/",
        "PeriTune Shenxian Daoist immortal orchestral sanctuary BGM (CC BY 4.0)",
    ),
    (
        "bgm_pt_shenxian_drumless",
        "Shenxian (Drumless)",
        "https://peritune.com/music/PerituneMaterial_Shenxian_Drumless.mp3",
        "https://peritune.com/blog/2020/06/05/shenxian/",
        "PeriTune Shenxian Drumless Peach Blossom island mist BGM (CC BY 4.0)",
    ),
    (
        "bgm_pt_chinatown",
        "Chinatown",
        "https://peritune.com/music/PerituneMaterial_Chinatown.mp3",
        "https://peritune.com/blog/2017/06/22/chinatown/",
        "PeriTune Chinatown lively capital and Beggar Sect BGM (CC BY 4.0)",
    ),
    (
        "bgm_pt_chinatown_healing",
        "Chinatown (Healing)",
        "https://peritune.com/music/PerituneMaterial_Chinatown_Healing.mp3",
        "https://peritune.com/blog/2017/06/22/chinatown/",
        "PeriTune Chinatown Healing peaceful Jiangnan river town BGM (CC BY 4.0)",
    ),
]

def _fetch_cached(url: str, cache_file: Path) -> Path:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    if cache_file.is_file() and cache_file.stat().st_size > 400_000:
        return cache_file
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=45) as resp:
        data = resp.read()
    if len(data) < 400_000:
        raise RuntimeError(f"Incomplete download for {url}: {len(data)} bytes")
    cache_file.write_bytes(data)
    return cache_file


def _decode_and_loop(ffmpeg: str, src_mp3: Path) -> np.ndarray:
    proc = subprocess.run(
        [ffmpeg, "-v", "error", "-i", str(src_mp3), "-ac", "2", "-ar", str(SR), "-f", "s16le", "-"],
        capture_output=True, check=True,
    )
    pcm = np.frombuffer(proc.stdout, dtype=np.int16).astype(np.float64).reshape(-1, 2) / 32768.0
    mag = np.max(np.abs(pcm), axis=1)
    active = np.flatnonzero(mag > 0.0045)
    if len(active) > SR * 6:
        i0 = max(0, int(active[0]) - int(0.02 * SR))
        i1 = min(len(pcm), int(active[-1]) + int(0.15 * SR))
        pcm = pcm[i0:i1, :]
    looped = equal_power_loop(pcm, fade_sec=1.8)
    rms = float(np.sqrt(np.mean(looped ** 2))) + 1e-9
    looped = looped * (0.145 / rms)
    pk = float(np.max(np.abs(looped)))
    if pk > 0.88:
        looped = np.tanh(looped / 0.88) * 0.88
    return np.clip(looped, -0.98, 0.98)


def main() -> None:
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    by_id = {e["id"]: e for e in manifest["entries"]}
    order = [e["id"] for e in manifest["entries"]]

    for eid, title, mp3_url, page_url, role in PERITUNE_TRACKS:
        raw_path = _fetch_cached(mp3_url, CACHE_DIR / mp3_url.rsplit("/", 1)[-1])
        pcm = _decode_and_loop(ffmpeg, raw_path)
        dur = round(float(len(pcm)) / SR, 3)
        s16 = (pcm * 32767.0).astype(np.int16).tobytes()
        rel = f"bgm/{eid}.mp3"
        out_p = PUB_AUDIO / "bgm" / f"{eid}.mp3"
        out_p.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            [ffmpeg, "-y", "-v", "error", "-f", "s16le", "-ar", str(SR), "-ac", "2",
             "-i", "-", "-c:a", "libmp3lame", "-b:a", "192k", str(out_p)],
            input=s16, check=True,
        )
        entry = {
            "id": eid, "category": "bgm", "file": rel, "format": "mp3",
            "bytes": out_p.stat().st_size, "role": role,
            "source": f"cc-by-4.0:PeriTune (Sei Mutsuki) - {title} ({page_url})",
            "channels": 2, "sampleRateHz": SR, "durationSec": dur,
        }
        if eid not in by_id:
            order.append(eid)
        by_id[eid] = entry
        print(f"OK {rel}: {dur:.1f}s, {entry['bytes']}B")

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
