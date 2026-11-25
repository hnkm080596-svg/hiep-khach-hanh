#!/usr/bin/env python3
"""Processes raw Google Flow Music / Veo audio exports (Flow credits only) into game-ready
assets and safely merges strict metadata into public/assets/audio/audio-manifest.json.

Supported inputs in $CLOUD_AUDIO_FLOW_RAW/<category>/:
  .wav, .mp3, .flac, .ogg, .m4a, .mp4 (demuxes native audio track from Flow+Veo videos)

Features:
  - --list-prompts prints all curated Google Flow Music prompts and shows which tracks are present/missing
  - EBU R128 loudness normalization (-16 LUFS BGM, -20 LUFS ambient, -12 LUFS combat/ui)
  - Optional equal-power seamless loop crossfade for BGM & ambient tracks
  - Dual output formats: web-compact Ogg Vorbis (--format ogg) and/or 48kHz PCM WAV (--format wav|both)
  - --manifest-format selects the single canonical format registered per track id in audio-manifest.json
  - Writes mastering telemetry (loopSeamless, lufsTarget, sourceDurationSec, all formats) to flow-audio-report.json
  - --merge-report merges a Colab/local flow-audio-report.json into audio-manifest.json without ffmpeg
  - Preserves strict 1.0.0-wuxia-audio-m1 manifest schema, unique IDs, and all 6 canonical category counts

Usage:
  python3 infra/cloud/audio/process_flow_audio.py --list-prompts
  python3 infra/cloud/audio/process_flow_audio.py --dry-run
  python3 infra/cloud/audio/process_flow_audio.py --format both --manifest-format ogg --crossfade-sec 2.0 --sync-drive-mirror
  python3 infra/cloud/audio/process_flow_audio.py --merge-report /path/to/flow-audio-report.json --manifest-format ogg
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

SUPPORTED_EXTS = {".wav", ".mp3", ".flac", ".ogg", ".m4a", ".mp4", ".webm"}
CANONICAL_CATEGORIES = ("ambient", "bgm", "combat", "footstep", "profession", "ui")
VALID_CATEGORIES = ("bgm", "ambient", "combat", "footstep", "profession", "ui")
ALLOWED_AUDIO_FORMATS = ("ogg", "wav", "mp3")
WUXIA_AUDIO_SCHEMA_VERSION = "1.0.0-wuxia-audio-m1"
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


def to_strict_manifest_entry(raw: dict[str, Any]) -> dict[str, Any]:
    """Extracts and validates only fields permitted by audioManifestEntrySchema (.strict())."""
    entry_id = str(raw.get("id", "")).strip()
    if not entry_id:
        raise ValueError("Audio manifest entry is missing non-empty 'id'")

    category = str(raw.get("category", "")).strip()
    if category not in CANONICAL_CATEGORIES:
        raise ValueError(f"Audio entry '{entry_id}' has unsupported category '{category}'")

    fmt = str(raw.get("format", "")).strip().lower()
    if fmt not in ALLOWED_AUDIO_FORMATS:
        raise ValueError(f"Audio entry '{entry_id}' has unsupported format '{fmt}'")

    rel_file = str(raw.get("file", "")).strip().replace("\\", "/")
    if not rel_file or not rel_file.lower().endswith(f".{fmt}"):
        raise ValueError(f"Audio entry '{entry_id}' file '{rel_file}' does not match format '{fmt}'")

    size_bytes = int(raw["bytes"])
    channels = int(raw["channels"])
    sample_rate_hz = int(raw["sampleRateHz"])
    duration_sec = round(float(raw["durationSec"]), 3)
    source = str(raw.get("source", "")).strip()

    if size_bytes <= 0:
        raise ValueError(f"Audio entry '{entry_id}' bytes must be positive")
    if not (1 <= channels <= 8):
        raise ValueError(f"Audio entry '{entry_id}' channels must be in 1..8")
    if sample_rate_hz <= 0:
        raise ValueError(f"Audio entry '{entry_id}' sampleRateHz must be positive")
    if duration_sec <= 0:
        raise ValueError(f"Audio entry '{entry_id}' durationSec must be positive")
    if not source:
        raise ValueError(f"Audio entry '{entry_id}' is missing non-empty 'source'")

    entry: dict[str, Any] = {
        "id": entry_id,
        "category": category,
        "file": rel_file,
        "format": fmt,
        "bytes": size_bytes,
    }
    role = raw.get("role")
    if isinstance(role, str) and role.strip():
        entry["role"] = role.strip()

    entry["source"] = source
    entry["channels"] = channels
    entry["sampleRateHz"] = sample_rate_hz
    entry["durationSec"] = duration_sec
    return entry


def select_canonical_entries(
    records: list[dict[str, Any]],
    manifest_format: str,
) -> list[dict[str, Any]]:
    """Selects exactly one strict manifest entry per unique track id, preferring manifest_format."""
    grouped: dict[str, list[dict[str, Any]]] = {}
    order: list[str] = []
    for rec in records:
        if not isinstance(rec, dict):
            continue
        eid = str(rec.get("id", "")).strip()
        if not eid:
            continue
        if eid not in grouped:
            grouped[eid] = []
            order.append(eid)
        grouped[eid].append(rec)

    selected: list[dict[str, Any]] = []
    for eid in order:
        candidates = grouped[eid]
        preferred = [r for r in candidates if str(r.get("format", "")).strip().lower() == manifest_format]
        chosen = preferred[-1] if preferred else candidates[-1]
        selected.append(to_strict_manifest_entry(chosen))
    return selected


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


def update_manifest(manifest_path: Path, new_entries: list[dict[str, Any]]) -> dict[str, Any]:
    """Merges strict entries by unique entry.id and emits all 6 canonical category counts."""
    if manifest_path.is_file():
        existing_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        raw_existing = list(existing_manifest.get("entries") or [])
    else:
        raw_existing = []

    entries: list[dict[str, Any]] = []
    existing_by_id: dict[str, int] = {}

    for item in raw_existing:
        strict_item = to_strict_manifest_entry(item)
        eid = strict_item["id"]
        if eid in existing_by_id:
            entries[existing_by_id[eid]] = strict_item
        else:
            existing_by_id[eid] = len(entries)
            entries.append(strict_item)

    for item in new_entries:
        strict_item = to_strict_manifest_entry(item)
        eid = strict_item["id"]
        if eid in existing_by_id:
            entries[existing_by_id[eid]] = strict_item
        else:
            existing_by_id[eid] = len(entries)
            entries.append(strict_item)

    cat_counts: dict[str, int] = {cat: 0 for cat in CANONICAL_CATEGORIES}
    for item in entries:
        cat_counts[item["category"]] += 1

    manifest = {
        "schemaVersion": WUXIA_AUDIO_SCHEMA_VERSION,
        "totalFiles": len(entries),
        "categories": cat_counts,
        "entries": entries,
    }

    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


def merge_report_into_manifest(
    report_path: Path,
    manifest_path: Path,
    manifest_format: str,
) -> int:
    if not report_path.is_file():
        print(f"[ERROR] Flow audio report not found: {report_path}", file=sys.stderr)
        return 1

    payload = json.loads(report_path.read_text(encoding="utf-8"))
    if isinstance(payload, list):
        records = payload
    elif isinstance(payload, dict):
        if isinstance(payload.get("processed"), list):
            records = payload["processed"]
        elif isinstance(payload.get("entries"), list):
            records = payload["entries"]
        else:
            print(f"[ERROR] Report JSON missing 'processed' list: {report_path}", file=sys.stderr)
            return 1
    else:
        print(f"[ERROR] Unexpected JSON root in {report_path}", file=sys.stderr)
        return 1

    canonical_entries = select_canonical_entries(records, manifest_format)
    manifest = update_manifest(manifest_path, canonical_entries)
    print(
        f"[OK] Merged {len(canonical_entries)} unique track(s) (format={manifest_format}) "
        f"from {report_path} into {manifest_path} (totalFiles={manifest['totalFiles']})."
    )
    return 0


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


def resolve_manifest_format(args: argparse.Namespace) -> str:
    if args.merge_report:
        return args.manifest_format or ("ogg" if args.format == "both" else args.format)
    if args.format == "both":
        return args.manifest_format or "ogg"
    if args.manifest_format and args.manifest_format != args.format:
        raise ValueError(
            f"--manifest-format {args.manifest_format} requires --format {args.manifest_format} or --format both"
        )
    return args.manifest_format or args.format


def main() -> int:
    parser = argparse.ArgumentParser(description="Master Google Flow Music raw exports (Flow credits only) for Hiep Khach Hanh.")
    parser.add_argument("--repo-root", default=None)
    parser.add_argument("--input-dir", default=None, help="Raw Google Flow audio folder (expects category subdirs).")
    parser.add_argument("--output-dir", default=None, help="Target game audio dir (default: public/assets/audio).")
    parser.add_argument("--format", choices=["ogg", "wav", "both"], default="ogg", help="Output audio format.")
    parser.add_argument(
        "--manifest-format",
        choices=["ogg", "wav"],
        default=None,
        help="Single canonical format registered per track id in audio-manifest.json (default: 'ogg' when --format both, else matches --format).",
    )
    parser.add_argument(
        "--report-path",
        default=None,
        help="Output path for mastering telemetry JSON (default: <output-dir>/flow-audio-report.json).",
    )
    parser.add_argument(
        "--merge-report",
        default=None,
        help="Merge a Colab/local flow-audio-report.json into audio-manifest.json without running ffmpeg.",
    )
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

    try:
        manifest_format = resolve_manifest_format(args)
    except ValueError as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 1

    manifest_path = out_dir / "audio-manifest.json"
    if args.merge_report:
        return merge_report_into_manifest(Path(args.merge_report), manifest_path, manifest_format)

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
            print(
                f"  [DRY-RUN] {cat}/{f.name} -> format={args.format}, "
                f"manifest_format={manifest_format}, lufs={DEFAULT_LUFS[cat]}"
            )
        return 0

    ffmpeg, ffprobe = require_ffmpeg()
    formats = ["ogg", "wav"] if args.format == "both" else [args.format]
    report_entries: list[dict[str, Any]] = []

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
            report_entries.append(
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
                    "sourceDurationSec": info["sourceDurationSec"],
                }
            )

    manifest_entries = select_canonical_entries(report_entries, manifest_format)
    manifest = update_manifest(manifest_path, manifest_entries)
    print(
        f"[OK] Updated {manifest_path} (+{len(manifest_entries)} unique track(s), "
        f"manifest_format={manifest_format}, totalFiles={manifest['totalFiles']})."
    )

    report_path = Path(args.report_path) if args.report_path else (out_dir / "flow-audio-report.json")
    report_payload = {
        "status": "SUCCESS",
        "finished_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
        "output_formats": formats,
        "manifest_format": manifest_format,
        "processed": report_entries,
    }
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report_payload, indent=2) + "\n", encoding="utf-8")
    print(f"[OK] Wrote mastering telemetry report to {report_path} ({len(report_entries)} file record(s)).")

    if args.sync_drive_mirror:
        mirror_root = os.environ.get("CLOUD_ASSETS_MIRROR")
        if mirror_root:
            mirror_audio = Path(mirror_root) / "audio"
            for entry in report_entries:
                src_out = out_dir / entry["file"]
                dst_mirror = mirror_audio / entry["file"]
                dst_mirror.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src_out, dst_mirror)
            mirror_report = mirror_audio / "flow-audio-report.json"
            mirror_report.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(report_path, mirror_report)
            print(f"[OK] Mirrored {len(report_entries)} mastered audio file(s) and report to {mirror_audio}")
        else:
            print("[WARN] CLOUD_ASSETS_MIRROR env var not set; skipped Drive mirror copy.")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
