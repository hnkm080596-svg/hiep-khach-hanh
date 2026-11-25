#!/usr/bin/env python3
"""Processes raw Google Flow Music / Veo audio exports (Flow credits only) into game-ready
assets and safely merges metadata into public/assets/audio/audio-manifest.json.

Supported inputs in $CLOUD_AUDIO_FLOW_RAW/<category>/:
  .wav, .mp3, .flac, .ogg, .m4a, .mp4 (demuxes native audio track from Flow+Veo videos)

Features:
  - --list-prompts prints all curated Google Flow Music prompts and shows which tracks are present/missing
  - EBU R128 loudness normalization (-16 LUFS BGM, -20 LUFS ambient, -12 LUFS combat/ui)
  - Optional equal-power seamless loop crossfade for BGM & ambient tracks
  - Dual output formats: web-compact Ogg Vorbis (--format ogg) and/or 48kHz PCM WAV (--format wav|both)
  - Preserves existing 1.0.0-wuxia-audio-m1 manifest schema & existing tracks cleanly

Usage:
  python3 infra/cloud/audio/process_flow_audio.py --list-prompts
  python3 infra/cloud/audio/process_flow_audio.py --dry-run
  python3 infra/cloud/audio/process_flow_audio.py --format both --crossfade-sec 2.0 --sync-drive-mirror
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

SUPPORTED_EXTS = {".wav", ".mp3", ".flac", ".ogg", ".m4a", ".mp4", ".webm"}
VALID_CATEGORIES = ("bgm", "ambient", "combat", "footstep", "profession", "ui")
DEFAULT_LUFS: dict[str, float] = {
    "bgm": -16.0,
    "ambient": -20.0,
    "combat": -12.0,
    "footstep": -14.0,
    "profession": -14.0,
    "ui": -12.0,
}


def resolve_paths(args: argparse.Namespace) -> tuple[Path, Path, Path]:
    repo_root = Path(args.repo_root or os.environ.get("CLOUD_REPO_ROOT") or Path(__file__).resolve().parents[3])
    drive_root_env = os.environ.get("CLOUD_DRIVE_ROOT")
    if args.input_dir:
        in_dir = Path(args.input_dir)
    elif os.environ.get("CLOUD_AUDIO_FLOW_RAW"):
        in_dir = Path(os.environ["CLOUD_AUDIO_FLOW_RAW"])
    elif drive_root_env:
        in_dir = Path(drive_root_env) / "01_art_source" / "audio" / "flow_raw"
    else:
        in_dir = repo_root / "art-source" / "audio" / "flow_raw"

    out_dir = Path(args.output_dir) if args.output_dir else (repo_root / "public" / "assets" / "audio")
    return repo_root, in_dir, out_dir


def require_ffmpeg() -> tuple[str, str]:
    ffmpeg = shutil.which("ffmpeg")
    ffprobe = shutil.which("ffprobe")
    if not ffmpeg or not ffprobe:
        raise RuntimeError("ffmpeg and ffprobe are required. Install with: sudo apt-get install -y ffmpeg")
    return ffmpeg, ffprobe


def probe_audio(ffprobe: str, path: Path) -> dict[str, Any]:
    cmd = [
        ffprobe, "-v", "error", "-select_streams", "a:0",
        "-show_entries", "stream=channels,sample_rate:format=duration",
        "-of", "json", str(path),
    ]
    raw = subprocess.check_output(cmd, text=True)
    data = json.loads(raw)
    streams = data.get("streams") or []
    if not streams:
        raise ValueError(f"No audio stream found in {path}")
    stream = streams[0]
    dur = float((data.get("format") or {}).get("duration") or 0.0)
    return {
        "channels": int(stream.get("channels", 2)),
        "sampleRateHz": int(stream.get("sample_rate", 48000)),
        "durationSec": round(dur, 3),
    }


def master_track(
    ffmpeg: str,
    ffprobe: str,
    src: Path,
    dst: Path,
    *,
    category: str,
    fmt: str,
    lufs: float,
    crossfade_sec: float,
    sample_rate: int,
    ogg_quality: int,
) -> dict[str, Any]:
    dst.parent.mkdir(parents=True, exist_ok=True)
    meta = probe_audio(ffprobe, src)
    dur = meta["durationSec"]

    with tempfile.TemporaryDirectory(prefix="flow_audio_") as tmp:
        tmp_dir = Path(tmp)
        norm_wav = tmp_dir / "normalized.wav"

        # Stage 1: Demux, trim extreme silence edges, normalize EBU R128 loudness to 48kHz PCM WAV
        af_chain = (
            f"silenceremove=start_periods=1:start_silence=0.05:start_threshold=-55dB,"
            f"areverse,silenceremove=start_periods=1:start_silence=0.05:start_threshold=-55dB,areverse,"
            f"loudnorm=I={lufs}:TP=-1.5:LRA=11"
        )
        subprocess.run(
            [
                ffmpeg, "-y", "-v", "error", "-i", str(src),
                "-vn", "-af", af_chain,
                "-ar", str(sample_rate), "-ac", "2", "-c:a", "pcm_s16le",
                str(norm_wav),
            ],
            check=True,
        )

        norm_meta = probe_audio(ffprobe, norm_wav)
        norm_dur = norm_meta["durationSec"]
        final_wav = norm_wav

        # Stage 2: Optional seamless loop equal-power crossfade for BGM & ambient tracks
        use_loop = category in ("bgm", "ambient") and crossfade_sec > 0 and norm_dur > (crossfade_sec * 3.0)
        if use_loop:
            loop_wav = tmp_dir / "looped.wav"
            split_pt = round(norm_dur - crossfade_sec, 4)
            filter_complex = (
                f"[0:a]atrim=0:{split_pt},asetpts=PTS-STARTPTS[body];"
                f"[0:a]atrim={split_pt}:{norm_dur},asetpts=PTS-STARTPTS[tail];"
                f"[tail][body]acrossfade=d={crossfade_sec}:c1=tri:c2=tri[out]"
            )
            subprocess.run(
                [
                    ffmpeg, "-y", "-v", "error", "-i", str(norm_wav),
                    "-filter_complex", filter_complex, "-map", "[out]",
                    "-ar", str(sample_rate), "-ac", "2", "-c:a", "pcm_s16le",
                    str(loop_wav),
                ],
                check=True,
            )
            final_wav = loop_wav

        # Stage 3: Encode target format
        if fmt == "wav":
            shutil.copy2(final_wav, dst)
        elif fmt == "ogg":
            subprocess.run(
                [
                    ffmpeg, "-y", "-v", "error", "-i", str(final_wav),
                    "-c:a", "libvorbis", "-q:a", str(ogg_quality),
                    str(dst),
                ],
                check=True,
            )
        else:
            raise ValueError(f"Unsupported output format: {fmt}")

    out_meta = probe_audio(ffprobe, dst)
    return {
        "channels": out_meta["channels"],
        "sampleRateHz": out_meta["sampleRateHz"],
        "durationSec": out_meta["durationSec"],
        "bytes": dst.stat().st_size,
        "loopSeamless": use_loop,
        "lufsTarget": lufs,
        "sourceDurationSec": dur,
    }


def update_manifest(manifest_path: Path, new_entries: list[dict[str, Any]]) -> None:
    if manifest_path.is_file():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    else:
        manifest = {
            "schemaVersion": "1.0.0-wuxia-audio-m1",
            "totalFiles": 0,
            "categories": {},
            "entries": [],
        }

    existing_by_key: dict[tuple[str, str], int] = {}
    entries: list[dict[str, Any]] = list(manifest.get("entries") or [])
    for idx, item in enumerate(entries):
        existing_by_key[(item.get("id", ""), item.get("format", ""))] = idx

    for item in new_entries:
        key = (item["id"], item["format"])
        if key in existing_by_key:
            entries[existing_by_key[key]] = item
        else:
            existing_by_key[key] = len(entries)
            entries.append(item)

    cat_counts: dict[str, int] = {}
    for item in entries:
        cat = item.get("category", "bgm")
        cat_counts[cat] = cat_counts.get(cat, 0) + 1

    manifest["totalFiles"] = len(entries)
    manifest["categories"] = dict(sorted(cat_counts.items()))
    manifest["entries"] = entries

    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def list_flow_prompts(in_dir: Path) -> None:
    prompts_path = Path(__file__).resolve().parent / "wuxia_soundtrack_prompts.json"
    data = json.loads(prompts_path.read_text(encoding="utf-8"))
    tracks = data.get("tracks") or []
    print(f"Google Flow Music OST Checklist ({len(tracks)} tracks) | Raw drop dir: {in_dir}")
    for t in tracks:
        cat = t["category"]
        tid = t["id"]
        found = any((in_dir / cat / f"{tid}{ext}").is_file() for ext in SUPPORTED_EXTS)
        badge = "[READY]" if found else "[TODO] "
        print(f"\n{badge} {cat}/{tid} ({t.get('durationSecTarget', 120)}s, {t.get('lufsTarget', -16)} LUFS)")
        print(f"  Prompt: {t['flowPrompt']}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Master Google Flow Music raw exports (Flow credits only) for Hiep Khach Hanh.")
    parser.add_argument("--repo-root", default=None)
    parser.add_argument("--input-dir", default=None, help="Raw Google Flow audio folder (expects category subdirs).")
    parser.add_argument("--output-dir", default=None, help="Target game audio dir (default: public/assets/audio).")
    parser.add_argument("--format", choices=["ogg", "wav", "both"], default="ogg", help="Output audio format.")
    parser.add_argument("--crossfade-sec", type=float, default=2.0, help="Seamless loop crossfade seconds (0 disables).")
    parser.add_argument("--sample-rate", type=int, default=48000)
    parser.add_argument("--ogg-quality", type=int, default=5, help="Vorbis quality 0-10 (5 ~= 160 kbps).")
    parser.add_argument("--sync-drive-mirror", action="store_true", help="Copy outputs to $CLOUD_ASSETS_MIRROR/audio.")
    parser.add_argument("--list-prompts", action="store_true", help="Print Google Flow Music prompts and checklist status.")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    _, in_dir, out_dir = resolve_paths(args)
    if args.list_prompts:
        list_flow_prompts(in_dir)
        return 0
    if not in_dir.exists():
        print(f"[INFO] Flow raw audio directory does not exist yet: {in_dir}")
        print("       Drop Google Flow Music exports (.wav/.mp3/.mp4) into <input-dir>/<bgm|ambient|combat|ui>/.")
        return 0

    candidates: list[tuple[str, Path]] = []
    for cat in VALID_CATEGORIES:
        cat_dir = in_dir / cat
        if not cat_dir.is_dir():
            continue
        for f in sorted(cat_dir.iterdir()):
            if f.is_file() and f.suffix.lower() in SUPPORTED_EXTS:
                candidates.append((cat, f))

    if not candidates:
        print(f"[INFO] No audio/video files found under {in_dir}/<category>/.")
        return 0

    print(f"Found {len(candidates)} Google Flow raw file(s) in {in_dir}")
    if args.dry_run:
        for cat, f in candidates:
            print(f"  [DRY-RUN] {cat}/{f.name} -> format={args.format}, lufs={DEFAULT_LUFS[cat]}")
        return 0

    ffmpeg, ffprobe = require_ffmpeg()
    formats = ["ogg", "wav"] if args.format == "both" else [args.format]
    manifest_entries: list[dict[str, Any]] = []

    for cat, src in candidates:
        stem = src.stem
        lufs = DEFAULT_LUFS[cat]
        for fmt in formats:
            rel_file = f"{cat}/{stem}.{fmt}"
            dst = out_dir / rel_file
            print(f"==> Mastering {cat}/{src.name} -> {rel_file} ({lufs} LUFS)...")
            info = master_track(
                ffmpeg,
                ffprobe,
                src,
                dst,
                category=cat,
                fmt=fmt,
                lufs=lufs,
                crossfade_sec=args.crossfade_sec,
                sample_rate=args.sample_rate,
                ogg_quality=args.ogg_quality,
            )
            manifest_entries.append(
                {
                    "id": stem,
                    "category": cat,
                    "file": rel_file,
                    "format": fmt,
                    "bytes": info["bytes"],
                    "source": f"google-flow:{cat}/{src.name}",
                    "channels": info["channels"],
                    "sampleRateHz": info["sampleRateHz"],
                    "durationSec": info["durationSec"],
                    "loopSeamless": info["loopSeamless"],
                    "lufsTarget": info["lufsTarget"],
                }
            )

    manifest_path = out_dir / "audio-manifest.json"
    update_manifest(manifest_path, manifest_entries)
    print(f"[OK] Updated {manifest_path} (+{len(manifest_entries)} mastered entry/entries).")

    if args.sync_drive_mirror:
        mirror_root = os.environ.get("CLOUD_ASSETS_MIRROR")
        if mirror_root:
            mirror_audio = Path(mirror_root) / "audio"
            for entry in manifest_entries:
                src_out = out_dir / entry["file"]
                dst_mirror = mirror_audio / entry["file"]
                dst_mirror.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src_out, dst_mirror)
            print(f"[OK] Mirrored mastered audio to {mirror_audio}")
        else:
            print("[WARN] CLOUD_ASSETS_MIRROR env var not set; skipped Drive mirror copy.")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
