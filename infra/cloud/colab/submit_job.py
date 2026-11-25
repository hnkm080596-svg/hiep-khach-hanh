#!/usr/bin/env python3
"""Packages a headless Blender or Unity ML-Agents job into the Google Drive Colab inbox
and inspects job statuses in the outbox.

Follows canonical cloud paths from .agents/rules/cloud-environment.md:
  CLOUD_DRIVE_ROOT default: /mnt/gdrive/HiepKhachHanh_Cloud
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import shutil
import sys
from pathlib import Path


def resolve_drive_root(override: str | None) -> Path:
    if override:
        return Path(override)
    env_root = os.environ.get("CLOUD_DRIVE_ROOT")
    if env_root:
        return Path(env_root)
    if sys.platform == "win32":
        return Path(r"G:\My Drive\HiepKhachHanh_Cloud")
    return Path("/mnt/gdrive/HiepKhachHanh_Cloud")


def cmd_submit_blender(args: argparse.Namespace) -> int:
    blend_src = Path(args.blend).resolve()
    if not blend_src.is_file():
        print(f"[ERROR] Blend file not found: {blend_src}", file=sys.stderr)
        return 1

    drive_root = resolve_drive_root(args.drive_root)
    inbox_root = drive_root / "02_colab_jobs" / "inbox"
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%d_%H%M%S")
    job_id = args.job_id or f"{args.task}_{stamp}"
    job_dir = inbox_root / job_id
    job_dir.mkdir(parents=True, exist_ok=True)

    blend_dst = job_dir / blend_src.name
    shutil.copy2(blend_src, blend_dst)

    job_spec = {
        "job_id": job_id,
        "task": args.task,
        "created_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
        "blend_file": blend_src.name,
        "engine": args.engine,
        "samples": args.samples,
        "frame_start": args.frame_start,
        "frame_end": args.frame_end,
        "resolution_x": args.res_x,
        "resolution_y": args.res_y,
        "export_format": args.export_format,
        "per_collection": bool(args.per_collection),
        "bake_size": args.bake_size,
        "extra_script": args.extra_script or "",
    }

    spec_path = job_dir / "job.json"
    spec_path.write_text(json.dumps(job_spec, indent=2), encoding="utf-8")

    print(f"[OK] Submitted Colab job: {job_id}")
    print(f"     Inbox: {job_dir}")
    print(f"     Spec : {spec_path}")
    return 0


def cmd_status(args: argparse.Namespace) -> int:
    drive_root = resolve_drive_root(args.drive_root)
    inbox_root = drive_root / "02_colab_jobs" / "inbox"
    outbox_root = drive_root / "02_colab_jobs" / "outbox"

    inbox_jobs = sorted(p.name for p in inbox_root.iterdir() if p.is_dir()) if inbox_root.exists() else []
    outbox_jobs = sorted(p.name for p in outbox_root.iterdir() if p.is_dir()) if outbox_root.exists() else []

    print(f"Drive Root : {drive_root}")
    print(f"Inbox Jobs : {len(inbox_jobs)}")
    for j in inbox_jobs[-10:]:
        print(f"  [QUEUED] {j}")

    print(f"Outbox Jobs: {len(outbox_jobs)}")
    for j in outbox_jobs[-10:]:
        status_file = outbox_root / j / "status.json"
        state = "UNKNOWN"
        if status_file.is_file():
            try:
                data = json.loads(status_file.read_text(encoding="utf-8"))
                state = f"{data.get('status', 'UNKNOWN')} ({data.get('elapsed_sec', '?')}s)"
            except json.JSONDecodeError:
                state = "CORRUPT_STATUS"
        print(f"  [DONE]   {j} -> {state}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Submit and inspect Google Colab headless jobs via Google Drive.")
    parser.add_argument("--drive-root", default=None, help="Override CLOUD_DRIVE_ROOT path.")
    sub = parser.add_subparsers(dest="command", required=True)

    p_blender = sub.add_parser("blender", help="Queue a Blender render, bake, or FBX/GLB export job.")
    p_blender.add_argument("--blend", required=True, help="Path to source .blend file.")
    p_blender.add_argument("--job-id", default=None, help="Optional custom job ID.")
    p_blender.add_argument(
        "--task",
        choices=["cycles_render", "cycles_render_and_fbx", "batch_fbx", "batch_glb", "bake_textures"],
        default="cycles_render",
    )
    p_blender.add_argument("--engine", choices=["CYCLES", "BLENDER_EEVEE_NEXT"], default="CYCLES")
    p_blender.add_argument("--samples", type=int, default=128)
    p_blender.add_argument("--frame-start", type=int, default=1)
    p_blender.add_argument("--frame-end", type=int, default=1)
    p_blender.add_argument("--res-x", type=int, default=1920)
    p_blender.add_argument("--res-y", type=int, default=1080)
    p_blender.add_argument("--export-format", choices=["fbx", "glb", "png"], default="png")
    p_blender.add_argument(
        "--per-collection",
        action="store_true",
        help="Export each top-level collection separately for FBX/GLB tasks.",
    )
    p_blender.add_argument(
        "--bake-size",
        type=int,
        default=2048,
        help="Texture bake image resolution in pixels for bake_textures tasks.",
    )
    p_blender.add_argument("--extra-script", default="", help="Optional bpy script path inside repo.")
    p_blender.set_defaults(func=cmd_submit_blender)

    p_status = sub.add_parser("status", help="List queued inbox jobs and completed outbox jobs.")
    p_status.set_defaults(func=cmd_status)
    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
