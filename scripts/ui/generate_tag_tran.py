#!/usr/bin/env python3
"""Generate 300x175 RGBA 'Tran' (Tran Phai Ky) skill tag matching sibling brush seals.

Preserves the authentic outer sumi-e dry-brush silhouette from sibling seals while
reconstructing the central dark ink core cleanly (zero ghosting of sibling glyphs),
then composites supersampled UTM-Ong-Do-Gia-Regular.ttf calligraphy for 'Trấn'.
"""

from __future__ import annotations

import unicodedata
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

REPO_ROOT = Path(__file__).resolve().parents[2]
FONT_PATH = REPO_ROOT / "public/assets/fonts/UTM-Ong-Do-Gia-Regular.ttf"
TAGS_DIR = REPO_ROOT / "public/assets/ui/wuxia-ui/icons/skill-tags"
OUT_PATH = TAGS_DIR / "tag-tran.png"

W, H = 300, 175
SUPERSAMPLE = 2
TEXT = unicodedata.normalize("NFC", "Trấn")


def build_clean_brush_backdrop() -> Image.Image:
    """Keep authentic outer dry-brush fringe from tag-tuyet while painting a clean ink core."""
    ref = np.asarray(Image.open(TAGS_DIR / "tag-tuyet.png").convert("RGBA"), dtype=np.float32)

    # Sample clean horizontal brush streaks from unoccluded ink regions (top & bottom bands)
    # and reconstruct a smooth, dark sumi-e core with horizontal bristle grain.
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    rng = np.random.default_rng(20260304)
    # Horizontal bristle streaks (slightly tilted ~-6 deg matching the brush stroke angle).
    tilt_y = yy + (xx - W * 0.5) * 0.10
    row_noise = rng.normal(0.0, 4.2, H + 40).astype(np.float32)
    idx_f = np.clip(tilt_y + 20.0, 0, H + 38)
    idx0 = np.floor(idx_f).astype(np.int32)
    frac = idx_f - idx0
    streak = row_noise[idx0] * (1.0 - frac) + row_noise[idx0 + 1] * frac
    fine_grain = rng.normal(0.0, 1.4, (H, W)).astype(np.float32)

    # Subtle radial ink depth matching tag-vo/tag-tuyet interior (rich dark umber-ink).
    rx = (xx - 150.0) / 108.0
    ry = (yy - 88.0) / 62.0
    rad = np.clip(np.hypot(rx, ry), 0.0, 1.2)
    center_rgb = np.array([46.0, 40.0, 31.0], dtype=np.float32)
    mid_rgb = np.array([62.0, 54.0, 42.0], dtype=np.float32)
    t_rad = np.clip(rad, 0.0, 1.0) ** 1.4
    core_rgb = (
        center_rgb[None, None, :] * (1.0 - t_rad[:, :, None])
        + mid_rgb[None, None, :] * t_rad[:, :, None]
        + (streak + fine_grain)[:, :, None]
    )

    # Feather smoothly from the reconstructed ink core inside the glyph ellipse
    # into the authentic outer frayed brushstroke silhouette.
    ellipse_d = np.hypot((xx - 150.0) / 108.0, (yy - 87.0) / 68.0)
    core_blend = np.clip((1.06 - ellipse_d) / 0.24, 0.0, 1.0)
    core_blend = core_blend * core_blend * (3.0 - 2.0 * core_blend)

    # Also catch any bright sibling pixels slightly outside the core ellipse.
    ref_luma = 0.299 * ref[:, :, 0] + 0.587 * ref[:, :, 1] + 0.114 * ref[:, :, 2]
    bright_fringe = (ref_luma > 118.0) & (ref[:, :, 3] > 140.0)
    if np.any(bright_fringe):
        fringe_mask = Image.fromarray((bright_fringe.astype(np.uint8) * 255), mode="L").filter(
            ImageFilter.MaxFilter(5)
        ).filter(ImageFilter.GaussianBlur(radius=2.5))
        core_blend = np.maximum(core_blend, np.asarray(fringe_mask, dtype=np.float32) / 255.0)

    out_rgb = ref[:, :, :3] * (1.0 - core_blend[:, :, None]) + core_rgb * core_blend[:, :, None]
    out_rgba = np.concatenate([out_rgb, ref[:, :, 3:4]], axis=2)
    return Image.fromarray(np.clip(np.round(out_rgba), 0, 255).astype(np.uint8), mode="RGBA")


def render_tran_glyph() -> Image.Image:
    """Render supersampled ivory-cream 'Trấn' calligraphy with crisp ink shadow."""
    cw, ch = W * SUPERSAMPLE, H * SUPERSAMPLE
    font = ImageFont.truetype(str(FONT_PATH), 220)

    pad = 96
    bbox = font.getbbox(TEXT, stroke_width=4)
    tw = max(4, bbox[2] - bbox[0])
    th = max(4, bbox[3] - bbox[1])
    tmp = Image.new("L", (tw + pad * 2, th + pad * 2), 0)
    td = ImageDraw.Draw(tmp)
    td.text((pad - bbox[0], pad - bbox[1]), TEXT, font=font, fill=255, stroke_width=3, stroke_fill=255)
    real_bbox = tmp.getbbox()
    assert real_bbox is not None
    crop_mask = tmp.crop(real_bbox)

    # Fit nicely inside the central ink zone matching 'Tuyệt' & 'Võ'.
    max_w, max_h = int(190 * SUPERSAMPLE), int(112 * SUPERSAMPLE)
    scale = min(max_w / crop_mask.width, max_h / crop_mask.height)
    new_w = max(1, int(round(crop_mask.width * scale)))
    new_h = max(1, int(round(crop_mask.height * scale)))
    mask_hi = crop_mask.resize((new_w, new_h), Image.Resampling.LANCZOS)

    ox = (cw - new_w) // 2
    oy = (ch - new_h) // 2 - 2

    # Crisp dark ink shadow behind the ivory glyph.
    shadow_alpha = Image.new("L", (cw, ch), 0)
    shadow_alpha.paste(mask_hi, (ox + 3, oy + 5))
    shadow_alpha = shadow_alpha.filter(ImageFilter.GaussianBlur(radius=4.5))
    sh_arr = np.zeros((ch, cw, 4), dtype=np.uint8)
    sh_arr[:, :, :3] = (14, 10, 6)
    sh_arr[:, :, 3] = np.clip(np.asarray(shadow_alpha, dtype=np.float32) * 0.72, 0, 255).astype(np.uint8)
    shadow_layer = Image.fromarray(sh_arr, mode="RGBA")

    # Warm ivory-cream gradient matching sibling tags.
    grad = np.zeros((new_h, new_w, 4), dtype=np.float32)
    t_y = np.linspace(0.0, 1.0, new_h, dtype=np.float32)[:, None]
    top_rgb = np.array([251.0, 242.0, 214.0], dtype=np.float32)
    bot_rgb = np.array([239.0, 224.0, 186.0], dtype=np.float32)
    grad[:, :, :3] = top_rgb[None, None, :] * (1.0 - t_y[:, :, None]) + bot_rgb[None, None, :] * t_y[:, :, None]
    grad[:, :, 3] = np.asarray(mask_hi, dtype=np.float32)
    glyph_patch = Image.fromarray(np.clip(np.round(grad), 0, 255).astype(np.uint8), mode="RGBA")

    glyph_layer = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    glyph_layer.alpha_composite(shadow_layer)
    glyph_layer.alpha_composite(glyph_patch, (ox, oy))
    return glyph_layer.resize((W, H), Image.Resampling.LANCZOS)


def main() -> None:
    if not FONT_PATH.exists():
        raise FileNotFoundError(f"Missing font: {FONT_PATH}")
    base = build_clean_brush_backdrop()
    glyph = render_tran_glyph()
    base.alpha_composite(glyph)
    base.save(OUT_PATH, "PNG", optimize=True)
    assert base.size == (W, H) and base.mode == "RGBA"
    print(f"Generated {OUT_PATH} ({base.size[0]}x{base.size[1]} {base.mode})")


if __name__ == "__main__":
    main()
