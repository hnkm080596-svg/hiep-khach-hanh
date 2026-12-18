#!/usr/bin/env python3
"""Generate 256x256 RGBA 'Tieu' weapon seals and preserve the 'Cam' Guqin seal.

1. Preserves the existing 'Cam' active seal (`weapon-amluat-active.png`) to
   `public/assets/ui/wuxia-ui/icons/cam-nghe-seal.png` (idempotently, only if
   not already copied) so Cam Dai keeps its original Guqin emblem.
2. Builds crisp 256x256 RGBA replacements for:
   - `public/assets/ui/wuxia-ui/icons/wuxia-seals/weapon-amluat.png`
   - `public/assets/ui/wuxia-ui/icons/wuxia-seals/weapon-amluat-active.png`
   - `public/assets/ui/wuxia-ui/icons/wuxia-seals/weapon-amluat-dim.png`
   rendering 'Tieu' in UTM-Ong-Do-Gia-Regular.ttf with visual parity to
   `weapon-kiem*.png` (exact circular brushstroke rim, ink disc, active glow,
   and vermilion seal dot).
"""

from __future__ import annotations

import shutil
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

REPO_ROOT = Path(__file__).resolve().parents[2]
FONT_PATH = REPO_ROOT / "public/assets/fonts/UTM-Ong-Do-Gia-Regular.ttf"
ICONS_DIR = REPO_ROOT / "public/assets/ui/wuxia-ui/icons"
SEALS_DIR = ICONS_DIR / "wuxia-seals"
CAM_NGHE_SEAL_PATH = ICONS_DIR / "cam-nghe-seal.png"

FINAL_SIZE = 256
SUPERSAMPLE = 2
CANVAS_SIZE = FINAL_SIZE * SUPERSAMPLE
GLYPH_TEXT = "Tiêu"


@dataclass(frozen=True)
class SealStateSpec:
    suffix: str
    inner_blend_r0: float
    inner_blend_r1: float
    center_rgb: tuple[float, float, float]
    edge_rgb: tuple[float, float, float]
    disc_alpha: float
    top_rgb: tuple[int, int, int]
    mid_rgb: tuple[int, int, int]
    bot_rgb: tuple[int, int, int]
    glyph_alpha_scale: float
    shadow_rgba: tuple[int, int, int, int]
    shadow_offset_y: int
    shadow_blur: float
    glow_layers: tuple[tuple[tuple[int, int, int], float, float], ...]


STATE_SPECS: tuple[SealStateSpec, ...] = (
    SealStateSpec(
        suffix="",
        inner_blend_r0=74.0,
        inner_blend_r1=84.0,
        center_rgb=(39.0, 36.0, 30.0),
        edge_rgb=(24.0, 23.0, 19.0),
        disc_alpha=255.0,
        top_rgb=(250, 233, 180),
        mid_rgb=(236, 202, 124),
        bot_rgb=(205, 159, 77),
        glyph_alpha_scale=1.0,
        shadow_rgba=(6, 4, 2, 175),
        shadow_offset_y=6,
        shadow_blur=6.0,
        glow_layers=(),
    ),
    SealStateSpec(
        suffix="-active",
        inner_blend_r0=66.0,
        inner_blend_r1=74.0,
        center_rgb=(20.0, 21.0, 16.0),
        edge_rgb=(20.0, 21.0, 16.0),
        disc_alpha=255.0,
        top_rgb=(255, 245, 204),
        mid_rgb=(255, 230, 152),
        bot_rgb=(239, 190, 88),
        glyph_alpha_scale=1.0,
        shadow_rgba=(10, 6, 2, 150),
        shadow_offset_y=4,
        shadow_blur=5.0,
        glow_layers=(
            ((255, 208, 108), 11.0, 0.56),
            ((244, 168, 56), 24.0, 0.42),
        ),
    ),
    SealStateSpec(
        suffix="-dim",
        inner_blend_r0=74.0,
        inner_blend_r1=84.0,
        center_rgb=(32.0, 33.0, 30.0),
        edge_rgb=(24.5, 25.0, 23.5),
        disc_alpha=208.0,
        top_rgb=(154, 141, 115),
        mid_rgb=(140, 128, 103),
        bot_rgb=(124, 112, 88),
        glyph_alpha_scale=0.84,
        shadow_rgba=(14, 14, 12, 115),
        shadow_offset_y=5,
        shadow_blur=5.5,
        glow_layers=(),
    ),
)


def preserve_cam_nghe_seal() -> None:
    """Copy original 'Cam' active seal before overwriting weapon-amluat-active.png."""
    if CAM_NGHE_SEAL_PATH.exists():
        print(f"[skip] Preserved Cam seal already exists: {CAM_NGHE_SEAL_PATH}")
        return
    src = SEALS_DIR / "weapon-amluat-active.png"
    if not src.exists():
        raise FileNotFoundError(f"Expected existing Cam seal at {src}")
    CAM_NGHE_SEAL_PATH.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, CAM_NGHE_SEAL_PATH)
    print(f"[copy] Preserved original Cam seal -> {CAM_NGHE_SEAL_PATH}")


def build_clean_medallion_base(spec: SealStateSpec) -> Image.Image:
    """Keep exact outer rim & vermilion dot from sibling seals, with zero-ghosting ink disc interior."""
    ref_arr = np.asarray(
        Image.open(SEALS_DIR / f"weapon-amkhi{spec.suffix}.png").convert("RGBA"),
        dtype=np.float32,
    )
    dao_arr = np.asarray(
        Image.open(SEALS_DIR / f"weapon-dao{spec.suffix}.png").convert("RGBA"),
        dtype=np.float32,
    )
    con_arr = np.asarray(
        Image.open(SEALS_DIR / f"weapon-con{spec.suffix}.png").convert("RGBA"),
        dtype=np.float32,
    )
    # Pixelwise minimum in the transition ring eliminates any residual stroke or glow from sibling glyphs.
    clean_ring = np.minimum(np.minimum(ref_arr, dao_arr), con_arr)

    yy, xx = np.mgrid[0:FINAL_SIZE, 0:FINAL_SIZE].astype(np.float32)
    rr = np.hypot(xx - 127.5, yy - 127.5)
    outer_ref = np.where((rr < 88.0)[:, :, None], clean_ring, ref_arr)

    # Smooth radial dark ink disc matching the clean non-glyph zones of weapon-kiem*.png.
    t_rad = np.clip(rr / spec.inner_blend_r1, 0.0, 1.0) ** 1.35
    c_rgb = np.array(spec.center_rgb, dtype=np.float32)
    e_rgb = np.array(spec.edge_rgb, dtype=np.float32)
    disc_rgb = c_rgb[None, None, :] * (1.0 - t_rad[:, :, None]) + e_rgb[None, None, :] * t_rad[:, :, None]
    disc_a = np.full((FINAL_SIZE, FINAL_SIZE, 1), spec.disc_alpha, dtype=np.float32)
    disc_rgba = np.concatenate([disc_rgb, disc_a], axis=2)

    # Smoothly feather interior disc into the authentic outer brushstroke rim + vermilion dot.
    blend = np.clip((rr - spec.inner_blend_r0) / (spec.inner_blend_r1 - spec.inner_blend_r0), 0.0, 1.0)
    blend = blend * blend * (3.0 - 2.0 * blend)
    out = disc_rgba * (1.0 - blend[:, :, None]) + outer_ref * blend[:, :, None]
    return Image.fromarray(np.clip(np.round(out), 0, 255).astype(np.uint8), mode="RGBA")


def render_glyph_mask() -> tuple[Image.Image, tuple[int, int, int, int]]:
    """Render supersampled calligraphy glyph alpha mask centered symmetrically."""
    font = ImageFont.truetype(str(FONT_PATH), size=194)
    scratch = Image.new("L", (CANVAS_SIZE, CANVAS_SIZE), 0)
    draw = ImageDraw.Draw(scratch)
    draw.text(
        (CANVAS_SIZE // 2, CANVAS_SIZE // 2),
        GLYPH_TEXT,
        font=font,
        fill=255,
        anchor="mm",
        stroke_width=2,
        stroke_fill=255,
    )
    bbox = scratch.getbbox()
    if bbox is None:
        raise RuntimeError(f"Failed to render glyph {GLYPH_TEXT!r} with {FONT_PATH}")

    cropped = scratch.crop(bbox)
    cw, ch = cropped.size
    # Match weapon-kiem visual centering on 512px supersampled canvas.
    dx = (CANVAS_SIZE - cw) // 2
    dy = (CANVAS_SIZE - ch) // 2 + 4
    centered = Image.new("L", (CANVAS_SIZE, CANVAS_SIZE), 0)
    centered.paste(cropped, (dx, dy))
    return centered, (dx, dy, dx + cw, dy + ch)


def paint_gradient_glyph(
    mask: Image.Image,
    bbox: tuple[int, int, int, int],
    spec: SealStateSpec,
) -> Image.Image:
    """Fill calligraphy mask with 3-stop vertical metallic gold gradient."""
    mask_arr = np.asarray(mask, dtype=np.float32) / 255.0
    _, y0, _, y1 = bbox
    h = max(1.0, float(y1 - y0))
    yy = np.arange(CANVAS_SIZE, dtype=np.float32)[:, None]
    t = np.clip((yy - float(y0)) / h, 0.0, 1.0)

    top = np.array(spec.top_rgb, dtype=np.float32)
    mid = np.array(spec.mid_rgb, dtype=np.float32)
    bot = np.array(spec.bot_rgb, dtype=np.float32)

    upper = np.clip(t / 0.48, 0.0, 1.0)
    lower = np.clip((t - 0.48) / 0.52, 0.0, 1.0)
    row_rgb = np.where(
        t < 0.48,
        top[None, :] * (1.0 - upper) + mid[None, :] * upper,
        mid[None, :] * (1.0 - lower) + bot[None, :] * lower,
    )
    rgb = np.broadcast_to(row_rgb[:, None, :], (CANVAS_SIZE, CANVAS_SIZE, 3))
    alpha = np.clip(mask_arr * 255.0 * spec.glyph_alpha_scale, 0.0, 255.0)[:, :, None]
    rgba = np.concatenate([rgb, alpha], axis=2)
    return Image.fromarray(np.clip(np.round(rgba), 0, 255).astype(np.uint8), mode="RGBA")


def build_seal(spec: SealStateSpec, glyph_mask: Image.Image, glyph_bbox: tuple[int, int, int, int]) -> Image.Image:
    """Compose clean medallion base + optional golden glow + drop shadow + gradient glyph."""
    base = build_clean_medallion_base(spec).resize((CANVAS_SIZE, CANVAS_SIZE), Image.Resampling.LANCZOS)
    mask_arr = np.asarray(glyph_mask, dtype=np.float32)

    # Active golden halo layers around calligraphy strokes.
    for glow_rgb, radius, strength in spec.glow_layers:
        blurred = glyph_mask.filter(ImageFilter.GaussianBlur(radius=radius))
        b_arr = np.asarray(blurred, dtype=np.float32)
        layer = np.zeros((CANVAS_SIZE, CANVAS_SIZE, 4), dtype=np.uint8)
        layer[:, :, 0] = glow_rgb[0]
        layer[:, :, 1] = glow_rgb[1]
        layer[:, :, 2] = glow_rgb[2]
        layer[:, :, 3] = np.clip(np.round(b_arr * strength), 0, 255).astype(np.uint8)
        base.alpha_composite(Image.fromarray(layer, mode="RGBA"))

    # Grounded ink drop shadow behind strokes.
    shifted = Image.new("L", (CANVAS_SIZE, CANVAS_SIZE), 0)
    shifted.paste(glyph_mask, (0, spec.shadow_offset_y))
    sh_blur = shifted.filter(ImageFilter.GaussianBlur(radius=spec.shadow_blur))
    sh_arr = np.asarray(sh_blur, dtype=np.float32) / 255.0
    sh_layer = np.zeros((CANVAS_SIZE, CANVAS_SIZE, 4), dtype=np.uint8)
    sh_layer[:, :, 0] = spec.shadow_rgba[0]
    sh_layer[:, :, 1] = spec.shadow_rgba[1]
    sh_layer[:, :, 2] = spec.shadow_rgba[2]
    sh_layer[:, :, 3] = np.clip(np.round(sh_arr * spec.shadow_rgba[3]), 0, 255).astype(np.uint8)
    base.alpha_composite(Image.fromarray(sh_layer, mode="RGBA"))

    # Crisp metallic gold calligraphy glyph.
    _ = mask_arr
    glyph_rgba = paint_gradient_glyph(glyph_mask, glyph_bbox, spec)
    base.alpha_composite(glyph_rgba)

    return base.resize((FINAL_SIZE, FINAL_SIZE), Image.Resampling.LANCZOS)


def main() -> None:
    if not FONT_PATH.exists():
        raise FileNotFoundError(f"Missing required font: {FONT_PATH}")

    preserve_cam_nghe_seal()
    glyph_mask, glyph_bbox = render_glyph_mask()

    for spec in STATE_SPECS:
        out_path = SEALS_DIR / f"weapon-amluat{spec.suffix}.png"
        img = build_seal(spec, glyph_mask, glyph_bbox)
        assert img.size == (FINAL_SIZE, FINAL_SIZE) and img.mode == "RGBA"
        img.save(out_path, format="PNG")
        print(f"[write] {out_path} ({img.size[0]}x{img.size[1]} {img.mode})")


if __name__ == "__main__":
    main()
