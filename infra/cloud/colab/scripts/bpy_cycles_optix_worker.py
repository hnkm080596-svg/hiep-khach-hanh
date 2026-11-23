#!/usr/bin/env python3
"""Blender headless Cycles OptiX GPU worker script.

Invoked inside Blender:
  blender -b scene.blend -P bpy_cycles_optix_worker.py -- \
    --out-dir /content/work/output --samples 128 --frame-start 1 --frame-end 1 --res-x 1920 --res-y 1080
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import bpy


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Configure Cycles OptiX GPU and render frames headlessly.")
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--samples", type=int, default=128)
    parser.add_argument("--frame-start", type=int, default=1)
    parser.add_argument("--frame-end", type=int, default=1)
    parser.add_argument("--res-x", type=int, default=0, help="0 keeps .blend resolution_x")
    parser.add_argument("--res-y", type=int, default=0, help="0 keeps .blend resolution_y")
    parser.add_argument("--device-type", choices=["OPTIX", "CUDA", "CPU"], default="OPTIX")
    return parser.parse_args(argv)


def configure_gpu(preferred_type: str) -> str:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    order = [preferred_type, "CUDA", "CPU"] if preferred_type == "OPTIX" else [preferred_type, "CPU"]

    for backend in order:
        if backend == "CPU":
            bpy.context.scene.cycles.device = "CPU"
            return "CPU"
        try:
            prefs.compute_device_type = backend
            prefs.get_devices()
            gpu_devices = [d for d in prefs.devices if d.type == backend]
            if gpu_devices:
                for dev in prefs.devices:
                    dev.use = dev.type == backend
                bpy.context.scene.cycles.device = "GPU"
                names = ", ".join(d.name for d in gpu_devices)
                print(f"[Cycles] Enabled {backend} on: {names}")
                return backend
        except Exception as exc:  # noqa: BLE001
            print(f"[Cycles] Backend {backend} unavailable: {exc}")

    bpy.context.scene.cycles.device = "CPU"
    return "CPU"


def main() -> None:
    args = parse_args()
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    active_backend = configure_gpu(args.device_type)

    scene.cycles.samples = args.samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = True
    if active_backend == "OPTIX":
        scene.cycles.denoiser = "OPTIX"

    if args.res_x > 0:
        scene.render.resolution_x = args.res_x
    if args.res_y > 0:
        scene.render.resolution_y = args.res_y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(out_dir / "frame_")

    scene.frame_start = args.frame_start
    scene.frame_end = args.frame_end

    print(
        f"[Render] Backend={active_backend} Samples={args.samples} "
        f"Frames={args.frame_start}..{args.frame_end} Res={scene.render.resolution_x}x{scene.render.resolution_y}"
    )

    if args.frame_start == args.frame_end:
        scene.frame_set(args.frame_start)
        scene.render.filepath = str(out_dir / f"frame_{args.frame_start:04d}.png")
        bpy.ops.render.render(write_still=True)
    else:
        bpy.ops.render.render(animation=True)

    print("[Render] Completed successfully.")


if __name__ == "__main__":
    main()
