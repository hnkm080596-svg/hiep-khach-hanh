"""CLI tool converting AI-generated video, animated GIF, or PNG sequence into a
Phaser-ready horizontal VFX flipbook sprite sheet and .vfx.json metadata file.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from wuxia_pipeline.vfx_flipbook import VFX_MODES, convert_to_vfx_flipbook  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert video/GIF/PNG sequence into Phaser VFX flipbook.")
    parser.add_argument("--input", required=True, type=Path, help="Input .mp4/.webm/.gif/.png or frames directory")
    parser.add_argument("--out-dir", required=True, type=Path, help="Destination directory for sheet + vfx.json")
    parser.add_argument("--id", required=True, help="Canonical VFX identifier (e.g. vfx_dragon_palm)")
    parser.add_argument("--mode", default="luma-add", choices=VFX_MODES, help="Alpha extraction mode")
    parser.add_argument("--size", type=int, default=128, help="Square frame pixel size (default 128)")
    parser.add_argument("--frames", type=int, default=12, help="Output frame count (uniform resample)")
    parser.add_argument("--fps", type=int, default=15, help="Playback FPS metadata")
    parser.add_argument("--finish", default="hd", choices=("hd", "pixel"), help="Smooth HD or Level B pixel quantization")
    parser.add_argument("--alpha-floor", type=int, default=10, help="Noise floor threshold [0..254]")
    parser.add_argument("--edge-fade", type=int, default=8, help="Border feather pixels to eliminate ADD box seams")
    parser.add_argument("--ground-squash-y", type=float, default=1.0, help="2.5D ground scaleY ratio (0.55 for decals)")
    parser.add_argument("--ffmpeg-exe", default=None, help="Optional explicit path to ffmpeg binary")
    args = parser.parse_args()

    result = convert_to_vfx_flipbook(
        input_path=args.input,
        out_dir=args.out_dir,
        vfx_id=args.id,
        mode=args.mode,
        target_size=args.size,
        target_frames=args.frames,
        fps=args.fps,
        finish=args.finish,
        alpha_floor=args.alpha_floor,
        edge_fade_px=args.edge_fade,
        ground_squash_y=args.ground_squash_y,
        ffmpeg_exe=args.ffmpeg_exe,
    )
    print(json.dumps(result, ensure_ascii=True))


if __name__ == "__main__":
    main()
