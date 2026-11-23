"""Convert AI video / animated GIF / PNG sequences into Phaser-ready VFX flipbook sheets."""

from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Sequence

import numpy as np
from PIL import Image, ImageSequence

from .constants import VFX_SCHEMA_VERSION
from .level_b_core import (
    build_horizontal_sprite_sheet,
    build_master_palette,
    quantize_frame_indices,
)

VFX_MODES = ("luma-add", "ink-white", "alpha-normal")
VIDEO_EXTENSIONS = {".mp4", ".webm", ".mov", ".mkv", ".avi"}
ANIMATED_IMAGE_EXTENSIONS = {".gif", ".webp", ".apng"}


def _build_border_fade_mask(width: int, height: int, edge_fade_px: int) -> np.ndarray:
    """Compute [0, 1] smooth falloff reaching 0 on the outer border pixels to stop ADD box seams."""
    if edge_fade_px <= 0:
        return np.ones((height, width), dtype=np.float32)

    xs = np.minimum(np.arange(width, dtype=np.float32), width - 1 - np.arange(width, dtype=np.float32))
    ys = np.minimum(np.arange(height, dtype=np.float32), height - 1 - np.arange(height, dtype=np.float32))
    dist_edge = np.minimum(ys[:, None], xs[None, :])
    ramp = np.clip(dist_edge / float(edge_fade_px), 0.0, 1.0)
    # Hermite smoothstep keeps edge falloff soft and guarantees exact 0.0 on outer border (dist=0).
    return ramp * ramp * (3.0 - 2.0 * ramp)


def extract_vfx_alpha(
    frame_rgba: Image.Image | np.ndarray,
    mode: str = "luma-add",
    alpha_floor: int = 10,
    edge_fade_px: int = 8,
) -> np.ndarray:
    """Extract clean VFX alpha from black-background (luma-add), white-ink (ink-white), or RGBA frames."""
    if mode not in VFX_MODES:
        raise ValueError(f"Unsupported VFX mode '{mode}'. Expected one of {VFX_MODES}")
    if alpha_floor < 0 or alpha_floor >= 255:
        raise ValueError(f"alpha_floor must be in [0, 254], got {alpha_floor}")

    arr = np.asarray(
        frame_rgba.convert("RGBA") if isinstance(frame_rgba, Image.Image) else frame_rgba,
        dtype=np.float32,
    )
    if arr.ndim != 3 or arr.shape[2] != 4:
        raise ValueError(f"Expected HxWx4 RGBA frame, got {arr.shape}")

    h, w = arr.shape[:2]
    rgb = np.clip(arr[:, :, :3], 0.0, 255.0)
    fade = _build_border_fade_mask(w, h, edge_fade_px)

    if mode == "luma-add":
        raw_a = np.max(rgb, axis=2)
        out_rgb = rgb
    elif mode == "ink-white":
        min_ch = np.min(rgb, axis=2)
        raw_a = 255.0 - min_ch
        # Unmix white backdrop contamination so dark ink strokes do not carry bright fringes.
        a_norm = np.clip(raw_a / 255.0, 1e-4, 1.0)
        unmixed = 255.0 - (255.0 - rgb) / a_norm[:, :, None]
        out_rgb = np.clip(unmixed, 0.0, 255.0)
    else:
        raw_a = np.clip(arr[:, :, 3], 0.0, 255.0)
        out_rgb = rgb

    scaled = np.clip((raw_a - float(alpha_floor)) * (255.0 / float(255 - alpha_floor)), 0.0, 255.0)
    final_a = np.clip(np.round(scaled * fade), 0.0, 255.0).astype(np.uint8)

    out = np.zeros((h, w, 4), dtype=np.uint8)
    nonzero = final_a > 0
    out[nonzero, :3] = np.clip(np.round(out_rgb[nonzero]), 0, 255).astype(np.uint8)
    out[nonzero, 3] = final_a[nonzero]
    return out


def load_input_frames(input_path: Path, ffmpeg_exe: str | None = None) -> list[Image.Image]:
    """Load RGBA frames from a PNG directory, animated GIF/WebP, or MP4/WebM via ffmpeg."""
    src = Path(input_path)
    if not src.exists():
        raise FileNotFoundError(f"VFX input path not found: {src}")

    if src.is_dir():
        pngs = sorted(src.glob("*.png"))
        if not pngs:
            raise ValueError(f"No PNG frames found in directory: {src}")
        frames = []
        for p in pngs:
            with Image.open(p) as im:
                frames.append(im.convert("RGBA"))
        return frames

    ext = src.suffix.lower()
    if ext in ANIMATED_IMAGE_EXTENSIONS:
        frames = []
        with Image.open(src) as im:
            for fr in ImageSequence.Iterator(im):
                frames.append(fr.convert("RGBA"))
        if not frames:
            raise ValueError(f"No frames decoded from animated image: {src}")
        return frames

    if ext == ".png":
        with Image.open(src) as im:
            return [im.convert("RGBA")]

    if ext in VIDEO_EXTENSIONS:
        resolved_ffmpeg = ffmpeg_exe if ffmpeg_exe else shutil.which("ffmpeg")
        if not resolved_ffmpeg or (not Path(resolved_ffmpeg).is_file() and shutil.which(resolved_ffmpeg) is None):
            raise RuntimeError(
                "ffmpeg not found on PATH; install ffmpeg 5.1+ or supply a PNG frame directory / animated GIF"
            )
        with tempfile.TemporaryDirectory(prefix="wuxia_vfx_") as tmp_dir:
            pattern = str(Path(tmp_dir) / "f_%04d.png")
            proc = subprocess.run(
                [resolved_ffmpeg, "-y", "-i", str(src), pattern],
                capture_output=True,
                text=True,
                check=False,
            )
            if proc.returncode != 0:
                raise RuntimeError(f"ffmpeg decode failed (exit {proc.returncode}): {proc.stderr.strip()}")
            return load_input_frames(Path(tmp_dir))

    raise ValueError(f"Unsupported VFX input format '{src.suffix}': {src}")


def resample_frames_uniform(frames: Sequence[Image.Image], target_count: int) -> list[Image.Image]:
    """Deterministically resample a frame list to target_count frames, pinning endpoints."""
    if not frames:
        raise ValueError("Cannot resample empty frame list")
    if target_count < 1:
        raise ValueError(f"target_count must be >= 1, got {target_count}")
    if target_count == 1 or len(frames) == 1:
        return [frames[0].copy() for _ in range(target_count)]
    n = len(frames)
    idxs = [int(round(i * (n - 1) / (target_count - 1))) for i in range(target_count)]
    return [frames[idx].copy() for idx in idxs]


def fit_frame_fixed_anchor(im: Image.Image, target_size: int, pixel_finish: bool = False) -> Image.Image:
    """Fit frame into target_size x target_size centered canvas without cropping content bounds."""
    if target_size <= 0:
        raise ValueError(f"target_size must be positive, got {target_size}")
    rgba = im.convert("RGBA")
    if rgba.size == (target_size, target_size):
        return rgba
    scale = min(target_size / max(1, rgba.width), target_size / max(1, rgba.height))
    nw = max(1, int(round(rgba.width * scale)))
    nh = max(1, int(round(rgba.height * scale)))
    resample = Image.Resampling.BOX if pixel_finish else Image.Resampling.LANCZOS
    resized = rgba.resize((nw, nh), resample)
    canvas = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    canvas.paste(resized, ((target_size - nw) // 2, (target_size - nh) // 2))
    return canvas


def convert_to_vfx_flipbook(
    input_path: Path,
    out_dir: Path,
    vfx_id: str,
    mode: str = "luma-add",
    target_size: int = 128,
    target_frames: int = 12,
    fps: int = 15,
    finish: str = "hd",
    alpha_floor: int = 10,
    edge_fade_px: int = 8,
    ground_squash_y: float = 1.0,
    ffmpeg_exe: str | None = None,
) -> dict[str, Any]:
    """End-to-end VFX flipbook builder emitting horizontal strip PNG + Phaser metadata JSON."""
    if finish not in ("hd", "pixel"):
        raise ValueError(f"Unsupported finish '{finish}'. Expected 'hd' or 'pixel'")
    if fps < 1:
        raise ValueError(f"fps must be >= 1, got {fps}")

    raw_frames = load_input_frames(input_path, ffmpeg_exe=ffmpeg_exe)
    sampled = resample_frames_uniform(raw_frames, target_frames)

    is_pixel = finish == "pixel"
    fitted = [fit_frame_fixed_anchor(fr, target_size, pixel_finish=is_pixel) for fr in sampled]
    cleaned_arrays = [
        extract_vfx_alpha(fr, mode=mode, alpha_floor=alpha_floor, edge_fade_px=edge_fade_px)
        for fr in fitted
    ]

    if is_pixel:
        prep = []
        for arr in cleaned_arrays:
            mask = arr[:, :, 3] >= 96
            rgb = arr[:, :, :3].astype(np.float32) / 255.0
            prep.append((rgb, mask))
        pal = build_master_palette(prep, colors=24)
        final_frames = [
            Image.fromarray(quantize_frame_indices(rgb, mask, pal, with_outline=False)[0], mode="RGBA")
            for rgb, mask in prep
        ]
    else:
        final_frames = [Image.fromarray(arr, mode="RGBA") for arr in cleaned_arrays]

    sheet = build_horizontal_sprite_sheet(final_frames)
    out_dir_p = Path(out_dir)
    out_dir_p.mkdir(parents=True, exist_ok=True)
    sheet_name = f"{vfx_id}_sheet.png"
    sheet_path = out_dir_p / sheet_name
    sheet.save(sheet_path)

    blend_mode = "ADD" if mode == "luma-add" else "NORMAL"
    manifest: dict[str, Any] = {
        "schemaVersion": VFX_SCHEMA_VERSION,
        "vfxId": vfx_id,
        "sheet": sheet_name,
        "frameWidth": int(target_size),
        "frameHeight": int(target_size),
        "frameCount": int(len(final_frames)),
        "fps": int(fps),
        "loop": False,
        "blendMode": blend_mode,
        "finish": finish,
        "sampling": "NEAREST" if is_pixel else "LINEAR",
        "anchor": {"x": 0.5, "y": 0.5},
        "groundSquashY": float(ground_squash_y),
        "litRange": {"start": 0, "end": max(0, len(final_frames) - 1)},
    }
    meta_path = out_dir_p / f"{vfx_id}.vfx.json"
    meta_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return {"manifest": manifest, "sheet_path": str(sheet_path), "meta_path": str(meta_path)}
