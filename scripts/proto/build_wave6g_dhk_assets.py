#!/usr/bin/env python3
"""
Wave 6G: Build 100% original 18C HD-2D textures, 5 bespoke Dao Hiep Khach focal GLBs,
and Blender Cycles stormy volcanic sea-crag north_vista_parallax.png via Blender 5.2 headless.
Zero UE4 PAK copies, zero Pillow-paste, zero Pillow ImageFont.
"""

from __future__ import annotations

import math
import sys
from pathlib import Path
from typing import List, Sequence, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from sect_zone_build_utils import (
    MESH_DIR,
    ORIGINAL_ZONES_ROOT,
    TEX_DIR,
    externalize_glb_textures_for_zone,
    run_blender_script,
)

ZONE_DIR = ORIGINAL_ZONES_ROOT / "dao_hiep_khach"
PARALLAX_PATH = ZONE_DIR / "north_vista_parallax.png"


# ==============================================================================
# PROCEDURAL 18C PIXEL-SNAPPED TEXTURE SYNTHESIS (PURE NUMPY, ZERO FONT/PASTE)
# ==============================================================================
def _hash2d(ix, iz, seed: int):
    import numpy as np

    n = (ix.astype(np.int64) * 374761393 + iz.astype(np.int64) * 668265263 + int(seed) * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFFFF).astype(np.float32) / float(0xFFFFFF)


def _fbm_grid(h: int, w: int, scale: float, seed: int, octaves: int = 4):
    import numpy as np

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    total = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    freq = scale
    for o in range(octaves):
        gx = xx * freq / float(w)
        gz = yy * freq / float(h)
        ix = np.floor(gx).astype(np.int64)
        iz = np.floor(gz).astype(np.int64)
        fx = gx - ix
        fz = gz - iz
        ux = fx * fx * (3.0 - 2.0 * fx)
        uz = fz * fz * (3.0 - 2.0 * fz)
        px = max(1, int(round(freq)))
        ix0 = np.mod(ix, px)
        ix1 = np.mod(ix + 1, px)
        iz0 = np.mod(iz, px)
        iz1 = np.mod(iz + 1, px)
        v00 = _hash2d(ix0, iz0, seed + o * 97)
        v10 = _hash2d(ix1, iz0, seed + o * 97)
        v01 = _hash2d(ix0, iz1, seed + o * 97)
        v11 = _hash2d(ix1, iz1, seed + o * 97)
        nx0 = v00 + (v10 - v00) * ux
        nx1 = v01 + (v11 - v01) * ux
        total += amp * (nx0 + (nx1 - nx0) * uz)
        norm += amp
        amp *= 0.5
        freq *= 2.0
    return total / max(norm, 1e-6)


def _quantize_rgb(arr, steps: int = 12):
    import numpy as np

    q = np.floor(np.clip(arr, 0.0, 1.0) * steps + 0.5) / float(steps)
    return (np.clip(q, 0.0, 1.0) * 255.0).astype(np.uint8)


def _save_png(arr_u8, path: Path) -> None:
    from PIL import Image

    path.parent.mkdir(parents=True, exist_ok=True)
    mode = "RGBA" if arr_u8.ndim == 3 and arr_u8.shape[2] == 4 else "RGB"
    Image.fromarray(arr_u8, mode=mode).save(path, optimize=True)


def _stamp_bezier_stroke(
    canvas,
    p0: Tuple[float, float],
    p1: Tuple[float, float],
    p2: Tuple[float, float],
    r_start: float,
    r_end: float,
    strength: float,
) -> None:
    import numpy as np

    h, w = canvas.shape
    steps = max(8, int(math.hypot(p2[0] - p0[0], p2[1] - p0[1]) * 1.4))
    for i in range(steps + 1):
        t = i / float(steps)
        omt = 1.0 - t
        cx = omt * omt * p0[0] + 2.0 * omt * t * p1[0] + t * t * p2[0]
        cy = omt * omt * p0[1] + 2.0 * omt * t * p1[1] + t * t * p2[1]
        rad = r_start + (r_end - r_start) * t
        x0 = max(0, int(math.floor(cx - rad - 1.5)))
        x1 = min(w - 1, int(math.ceil(cx + rad + 1.5)))
        y0 = max(0, int(math.floor(cy - rad - 1.5)))
        y1 = min(h - 1, int(math.ceil(cy + rad + 1.5)))
        if x1 < x0 or y1 < y0:
            continue
        yy, xx = np.mgrid[y0 : y1 + 1, x0 : x1 + 1].astype(np.float32)
        dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
        val = np.clip(1.0 - (dist - rad * 0.55) / max(0.65, rad * 0.65), 0.0, 1.0) * strength
        canvas[y0 : y1 + 1, x0 : x1 + 1] = np.maximum(canvas[y0 : y1 + 1, x0 : x1 + 1], val)


def generate_dhk_textures() -> None:
    import numpy as np

    TEX_DIR.mkdir(parents=True, exist_ok=True)
    h, w = 256, 256
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    # 1. dhk_volcanic_basalt.png (dark coastal basalt rock with crisp fractures + sea mineral flecks)
    n_base = _fbm_grid(h, w, 6.0, 6101, 4)
    n_det = _fbm_grid(h, w, 24.0, 6102, 3)
    crack_field = np.abs(np.sin((xx * 0.085 + n_base * 4.2) * math.pi) * np.cos((yy * 0.075 - n_det * 3.1) * math.pi))
    crack_mask = np.clip((0.12 - crack_field) / 0.12, 0.0, 1.0)
    strata = 0.5 + 0.5 * np.sin((yy * 0.14 + n_base * 6.0))
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    rgb[..., 0] = 0.14 + 0.13 * n_base + 0.06 * strata + 0.04 * n_det - 0.09 * crack_mask
    rgb[..., 1] = 0.17 + 0.14 * n_base + 0.06 * strata + 0.04 * n_det - 0.10 * crack_mask
    rgb[..., 2] = 0.22 + 0.16 * n_base + 0.07 * strata + 0.05 * n_det - 0.11 * crack_mask
    salt = (n_det > 0.78).astype(np.float32) * 0.14
    rgb[..., 0] += salt * 0.90
    rgb[..., 1] += salt * 0.95
    rgb[..., 2] += salt * 1.00
    _save_png(_quantize_rgb(rgb, 14), TEX_DIR / "dhk_volcanic_basalt.png")

    # 2. dhk_basalt_flagstone.png (Song courtyard interlocking dark basalt pavers)
    n_stone = _fbm_grid(h, w, 8.0, 6201, 3)
    n_grain = _fbm_grid(h, w, 32.0, 6202, 2)
    row_h = 32.0
    col_w = 64.0
    row_idx = np.floor(yy / row_h)
    x_shift = np.mod(xx + np.mod(row_idx, 2.0) * (col_w * 0.5), float(w))
    col_idx = np.floor(x_shift / col_w)
    ly = np.mod(yy, row_h)
    lx = np.mod(x_shift, col_w)
    mortar = ((ly < 2.5) | (ly > row_h - 1.5) | (lx < 2.5) | (lx > col_w - 1.5)).astype(np.float32)
    bevel = (((ly >= 2.5) & (ly < 5.0)) | ((lx >= 2.5) & (lx < 5.0))).astype(np.float32)
    tile_tint = _hash2d(col_idx.astype(np.int64), row_idx.astype(np.int64), 6203)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    base_v = 0.22 + 0.10 * tile_tint + 0.07 * n_stone + 0.04 * n_grain + 0.07 * bevel - 0.16 * mortar
    rgb[..., 0] = base_v * 0.90
    rgb[..., 1] = base_v * 0.96
    rgb[..., 2] = base_v * 1.12
    _save_png(_quantize_rgb(rgb, 14), TEX_DIR / "dhk_basalt_flagstone.png")

    # 3. dhk_black_sail_cloth.png (top half obsidian ribbed junk sailcloth; bottom half aged dark hull timber)
    n_cloth = _fbm_grid(h, w, 16.0, 6301, 3)
    weave = 0.03 * np.sin(xx * 0.85) * np.cos(yy * 0.85)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    top_mask = (yy < 144.0)
    # Obsidian sail with bamboo batten seams and subtle golden emblem trim
    batten = (np.mod(yy, 24.0) < 3.5).astype(np.float32)
    seam_v = (np.mod(xx, 42.0) < 1.8).astype(np.float32)
    sail_r = 0.10 + 0.06 * n_cloth + weave + 0.14 * batten - 0.03 * seam_v
    sail_g = 0.11 + 0.06 * n_cloth + weave + 0.10 * batten - 0.03 * seam_v
    sail_b = 0.14 + 0.07 * n_cloth + weave + 0.05 * batten - 0.03 * seam_v
    # Crisp antique-gold horizontal trim bar along sail top/bottom hem
    gold_trim = ((yy > 128.0) & (yy < 136.0)).astype(np.float32)
    sail_r = sail_r * (1.0 - gold_trim) + 0.72 * gold_trim
    sail_g = sail_g * (1.0 - gold_trim) + 0.54 * gold_trim
    sail_b = sail_b * (1.0 - gold_trim) + 0.22 * gold_trim
    # Bottom half: weathered dark ironwood boat planks
    plank_seam = (np.mod(yy, 14.0) < 1.8).astype(np.float32)
    wood_grain = _fbm_grid(h, w, 24.0, 6302, 3)
    hull_r = 0.24 + 0.10 * wood_grain - 0.11 * plank_seam
    hull_g = 0.17 + 0.07 * wood_grain - 0.08 * plank_seam
    hull_b = 0.13 + 0.05 * wood_grain - 0.06 * plank_seam
    rgb[..., 0] = np.where(top_mask, sail_r, hull_r)
    rgb[..., 1] = np.where(top_mask, sail_g, hull_g)
    rgb[..., 2] = np.where(top_mask, sail_b, hull_b)
    _save_png(_quantize_rgb(rgb, 14), TEX_DIR / "dhk_black_sail_cloth.png")

    # 4. dhk_banquet_hall_atlas.png (4 crisp quadrants: slate tiles, walnut timber, charcoal plaster, studded doors)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    n_atl = _fbm_grid(h, w, 16.0, 6401, 3)
    # Q1 (top-left x<128, y<128): dark-slate Song scalloped roof tiles
    tile_x = np.mod(xx, 16.0)
    tile_y = np.mod(yy, 16.0)
    ridge_hl = np.exp(-((tile_x - 8.0) / 3.8) ** 2) * 0.10
    drip_sh = (tile_y < 2.5).astype(np.float32) * 0.11
    q1_r = 0.17 + ridge_hl + 0.05 * n_atl - drip_sh
    q1_g = 0.20 + ridge_hl + 0.05 * n_atl - drip_sh
    q1_b = 0.26 + ridge_hl + 0.06 * n_atl - drip_sh
    # Q2 (top-right x>=128, y<128): deep walnut lacquered pillars & eaves timber
    q2_grain = 0.04 * np.sin(xx * 0.9 + n_atl * 5.0)
    q2_r = 0.30 + 0.08 * n_atl + q2_grain
    q2_g = 0.18 + 0.05 * n_atl + q2_grain * 0.7
    q2_b = 0.13 + 0.04 * n_atl + q2_grain * 0.5
    # Q3 (bottom-left x<128, y>=128): austere dark stone-plaster wall + timber lattice mullions
    lat_v = (np.mod(xx, 24.0) < 3.0).astype(np.float32)
    lat_h = (np.mod(yy, 24.0) < 3.0).astype(np.float32)
    lat = np.maximum(lat_v, lat_h)
    q3_r = (0.34 + 0.08 * n_atl) * (1.0 - lat) + 0.18 * lat
    q3_g = (0.35 + 0.08 * n_atl) * (1.0 - lat) + 0.14 * lat
    q3_b = (0.38 + 0.08 * n_atl) * (1.0 - lat) + 0.12 * lat
    # Q4 (bottom-right x>=128, y>=128): deep vermilion-obsidian ceremonial doors + brass studs
    dx_q = xx - 128.0
    dy_q = yy - 128.0
    stud_x = np.mod(dx_q + 8.0, 20.0) - 10.0
    stud_y = np.mod(dy_q + 8.0, 20.0) - 10.0
    stud = (np.sqrt(stud_x**2 + stud_y**2) < 2.6).astype(np.float32)
    frame_d = ((dx_q < 8.0) | (dx_q > 120.0) | (dy_q < 8.0) | (dy_q > 120.0) | (np.abs(dx_q - 64.0) < 3.0)).astype(np.float32)
    q4_r = (0.42 + 0.07 * n_atl) * (1.0 - frame_d) + 0.16 * frame_d
    q4_g = (0.14 + 0.04 * n_atl) * (1.0 - frame_d) + 0.11 * frame_d
    q4_b = (0.12 + 0.03 * n_atl) * (1.0 - frame_d) + 0.10 * frame_d
    q4_r = q4_r * (1.0 - stud) + 0.85 * stud
    q4_g = q4_g * (1.0 - stud) + 0.68 * stud
    q4_b = q4_b * (1.0 - stud) + 0.28 * stud

    left = xx < 128.0
    top = yy < 128.0
    rgb[..., 0] = np.where(top, np.where(left, q1_r, q2_r), np.where(left, q3_r, q4_r))
    rgb[..., 1] = np.where(top, np.where(left, q1_g, q2_g), np.where(left, q3_g, q4_g))
    rgb[..., 2] = np.where(top, np.where(left, q1_b, q2_b), np.where(left, q3_b, q4_b))
    _save_png(_quantize_rgb(rgb, 14), TEX_DIR / "dhk_banquet_hall_atlas.png")

    # 5. dhk_bronze_cauldron.png (RGBA: top iron-bronze patina, bottom-left glowing coals, bottom-right herbal porridge)
    rgba = np.ones((h, w, 4), dtype=np.float32)
    n_br = _fbm_grid(h, w, 14.0, 6501, 4)
    band = ((yy > 42.0) & (yy < 66.0)).astype(np.float32)
    scroll = (0.5 + 0.5 * np.sin(xx * 0.25) * np.cos(yy * 0.25)) * band
    br_r = 0.22 + 0.10 * n_br + 0.18 * scroll
    br_g = 0.20 + 0.11 * n_br + 0.15 * scroll
    br_b = 0.16 + 0.09 * n_br + 0.08 * scroll
    # Patina verdigris tint on ridges
    pat = np.clip((n_br - 0.64) * 3.0, 0.0, 1.0) * 0.16
    br_g += pat
    br_b += pat * 0.8
    # Bottom-left: hot glowing crimson-orange coal bed
    coal_glow = np.clip(n_br * 1.45 - 0.25, 0.0, 1.0)
    cl_r = 0.24 + 0.76 * coal_glow
    cl_g = 0.07 + 0.48 * (coal_glow ** 1.6)
    cl_b = 0.04 + 0.14 * (coal_glow ** 2.4)
    # Bottom-right: simmering amber-jade Laba herbal porridge broth + aromatic herb flecks
    herb = (n_br > 0.70).astype(np.float32)
    pr_r = (0.56 + 0.16 * n_br) * (1.0 - herb * 0.45)
    pr_g = (0.48 + 0.18 * n_br) * (1.0 - herb * 0.15) + herb * 0.12
    pr_b = (0.24 + 0.10 * n_br) * (1.0 - herb * 0.35)
    rgba[..., 0] = np.where(top, br_r, np.where(left, cl_r, pr_r))
    rgba[..., 1] = np.where(top, br_g, np.where(left, cl_g, pr_g))
    rgba[..., 2] = np.where(top, br_b, np.where(left, cl_b, pr_b))
    out_cauldron = np.zeros((h, w, 4), dtype=np.uint8)
    out_cauldron[..., :3] = _quantize_rgb(rgba[..., :3], 14)
    out_cauldron[..., 3] = 255
    _save_png(out_cauldron, TEX_DIR / "dhk_bronze_cauldron.png")

    # 6. dhk_envoy_banner_cloth.png (RGBA obsidian-and-gold Song Envoy pennant, geometric medallion, ZERO font)
    rgba_b = np.zeros((h, w, 4), dtype=np.float32)
    n_bn = _fbm_grid(h, w, 12.0, 6601, 3)
    # Tapered forked pennant cutout in alpha (solid top 80%, dramatic V-notch at bottom)
    u = xx / float(w)
    v = yy / float(h)
    alpha_mask = np.ones((h, w), dtype=np.float32)
    notch_y = 0.80 + 0.18 * np.abs(u - 0.5) * 2.0
    alpha_mask = np.where((v > notch_y) | (u < 0.06) | (u > 0.94) | (v < 0.03), 0.0, 1.0)
    # Gold border lines & twin circular geometric crests
    border = (
        ((u > 0.10) & (u < 0.145) & (v > 0.06) & (v < notch_y - 0.04))
        | ((u > 0.855) & (u < 0.90) & (v > 0.06) & (v < notch_y - 0.04))
        | ((v > 0.06) & (v < 0.10) & (u > 0.10) & (u < 0.90))
    ).astype(np.float32)
    du = u - 0.5
    dv1 = (v - 0.34) * 1.15
    dv2 = (v - 0.62) * 1.15
    r1 = np.sqrt(du**2 + dv1**2)
    r2 = np.sqrt(du**2 + dv2**2)
    ring1 = ((r1 > 0.13) & (r1 < 0.175)) | ((r1 < 0.065) & (np.abs(du) < 0.022)) | ((r1 < 0.11) & (np.abs(dv1) < 0.018))
    ring2 = ((r2 > 0.10) & (r2 < 0.135)) | ((r2 < 0.055) & (np.abs(du - dv2) < 0.022)) | ((r2 < 0.055) & (np.abs(du + dv2) < 0.022))
    gold = np.maximum(border, np.maximum(ring1.astype(np.float32), ring2.astype(np.float32)))
    rgba_b[..., 0] = (0.11 + 0.05 * n_bn) * (1.0 - gold) + 0.86 * gold
    rgba_b[..., 1] = (0.11 + 0.05 * n_bn) * (1.0 - gold) + 0.68 * gold
    rgba_b[..., 2] = (0.14 + 0.06 * n_bn) * (1.0 - gold) + 0.26 * gold
    out_bn = np.zeros((h, w, 4), dtype=np.uint8)
    out_bn[..., :3] = _quantize_rgb(rgba_b[..., :3], 14)
    out_bn[..., 3] = (alpha_mask * 255.0).astype(np.uint8)
    _save_png(out_bn, TEX_DIR / "dhk_envoy_banner_cloth.png")

    # 7 & 8. dhk_thai_huyen_wall_albedo.png + dhk_thai_huyen_wall_emissive.png (512x256)
    # 24 vertical classical calligraphy columns + swirling ancient sword-stroke veins (pure procedural Bezier math!)
    wh, ww = 256, 512
    n_rock = _fbm_grid(wh, ww, 8.0, 6701, 4)
    n_micro = _fbm_grid(wh, ww, 32.0, 6702, 3)
    groove = np.zeros((wh, ww), dtype=np.float32)
    vein = np.zeros((wh, ww), dtype=np.float32)

    # Draw 24 vertical verse columns (5 stylized sword-calligraphy glyphs per column, right-to-left)
    rng = np.random.default_rng(2409)
    margin_x = 34.0
    col_span = (ww - 2.0 * margin_x) / 24.0
    for col in range(24):
        cx = ww - margin_x - (col + 0.5) * col_span
        for row in range(5):
            cy = 44.0 + row * 36.0 + float(rng.uniform(-2.0, 2.0))
            n_strokes = int(rng.integers(3, 6))
            for s in range(n_strokes):
                kind = int(rng.integers(0, 5))
                dx = float(rng.uniform(-5.2, 5.2))
                dy = float(rng.uniform(-9.5, 9.5))
                if kind == 0:  # horizontal sweep (hoanh)
                    p0 = (cx - 5.5, cy + dy * 0.65)
                    p1 = (cx + float(rng.uniform(-1.5, 1.5)), cy + dy * 0.55 - 1.8)
                    p2 = (cx + 5.8, cy + dy * 0.45)
                elif kind == 1:  # vertical blade-stroke (thu)
                    p0 = (cx + dx * 0.6, cy - 11.0)
                    p1 = (cx + dx * 0.4 + float(rng.uniform(-2.2, 2.2)), cy)
                    p2 = (cx + dx * 0.5, cy + 11.5)
                elif kind == 2:  # diagonal slash left (phiet)
                    p0 = (cx + 4.8, cy - 8.5 + dy * 0.3)
                    p1 = (cx + 1.0, cy + dy * 0.3)
                    p2 = (cx - 5.5, cy + 9.5 + dy * 0.2)
                elif kind == 3:  # sweeping right curve (nai)
                    p0 = (cx - 4.5, cy - 7.5 + dy * 0.25)
                    p1 = (cx + 0.5, cy + 2.0)
                    p2 = (cx + 6.0, cy + 9.0)
                else:  # cursive sword hook loop (cau)
                    p0 = (cx - 3.5, cy - 5.5)
                    p1 = (cx + 5.5, cy + float(rng.uniform(-4.0, 6.0)))
                    p2 = (cx - 2.5, cy + 8.5)
                _stamp_bezier_stroke(groove, p0, p1, p2, 1.55, 0.95, 0.92)
                if (col + row + s) % 2 == 0:
                    _stamp_bezier_stroke(vein, p0, p1, p2, 1.05, 0.65, 0.85)

    # Add 3 sweeping sword-intent calligraphy arcs weaving across the 24 columns
    _stamp_bezier_stroke(vein, (32.0, 198.0), (225.0, 68.0), (480.0, 118.0), 2.1, 0.9, 0.72)
    _stamp_bezier_stroke(vein, (478.0, 186.0), (275.0, 132.0), (42.0, 74.0), 1.8, 0.8, 0.66)
    _stamp_bezier_stroke(vein, (110.0, 224.0), (256.0, 162.0), (402.0, 42.0), 1.5, 0.7, 0.58)
    groove = np.maximum(groove, vein * 0.78)

    # Carved basalt border frame
    wy, wx = np.mgrid[0:wh, 0:ww].astype(np.float32)
    frame_rim = ((wx < 18.0) | (wx > ww - 18.0) | (wy < 16.0) | (wy > wh - 16.0)).astype(np.float32)
    bevel_hl = np.roll(groove, 1, axis=0) - groove
    bevel_hl = np.clip(bevel_hl, 0.0, 1.0)

    albedo = np.zeros((wh, ww, 3), dtype=np.float32)
    base_stone = 0.13 + 0.11 * n_rock + 0.04 * n_micro + 0.05 * frame_rim
    albedo[..., 0] = base_stone * 0.90 - 0.08 * groove + 0.16 * bevel_hl + 0.30 * vein
    albedo[..., 1] = base_stone * 0.94 - 0.08 * groove + 0.14 * bevel_hl + 0.22 * vein
    albedo[..., 2] = base_stone * 1.08 - 0.09 * groove + 0.12 * bevel_hl + 0.06 * vein
    _save_png(_quantize_rgb(albedo, 16), TEX_DIR / "dhk_thai_huyen_wall_albedo.png")

    # Calibrated golden-ink emissive map (strictly 0 on rock, rich warm gold-amber in razor veins)
    em_mask = np.clip((vein - 0.24) / 0.76, 0.0, 1.0) ** 1.25
    emissive = np.zeros((wh, ww, 3), dtype=np.float32)
    emissive[..., 0] = em_mask * 0.98
    emissive[..., 1] = em_mask * 0.74
    emissive[..., 2] = em_mask * 0.24
    _save_png((np.clip(emissive, 0.0, 1.0) * 255.0).astype(np.uint8), TEX_DIR / "dhk_thai_huyen_wall_emissive.png")
    print("Generated 8 original Wave 6G Dao Hiep Khach textures (0 Pillow-paste, 0 ImageFont).")


# ==============================================================================
# BLENDER 5.2 HEADLESS BUILDER FOR 5 BESPOKE GLBS + VOLCANIC PARALLAX VISTA
# ==============================================================================
def _make_mat(
    name: str,
    tex_name: str,
    rough: float = 0.84,
    metallic: float = 0.0,
    emissive_tex_name: str = "",
    emissive_strength: float = 0.0,
    emissive_color: Tuple[float, float, float] | None = None,
    alpha_blend: bool = False,
):
    import bpy

    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = rough
    if "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = metallic
    tex = nt.nodes.new("ShaderNodeTexImage")
    img_p = TEX_DIR / tex_name
    img = bpy.data.images.load(str(img_p), check_existing=True)
    img.name = img_p.stem
    tex.image = img
    tex.interpolation = "Closest"
    tex.extension = "REPEAT"
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha_blend:
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        mat.blend_method = "CLIP"
    if emissive_tex_name:
        etex = nt.nodes.new("ShaderNodeTexImage")
        eimg_p = TEX_DIR / emissive_tex_name
        eimg = bpy.data.images.load(str(eimg_p), check_existing=True)
        eimg.name = eimg_p.stem
        etex.image = eimg
        etex.interpolation = "Closest"
        nt.links.new(etex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emissive_strength
    elif emissive_color is not None and emissive_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emissive_color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emissive_strength
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def _export_objs_to_glb(objs, out_path: Path) -> None:
    import bpy

    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )
    externalize_glb_textures_for_zone(out_path, TEX_DIR)
    print(f"Exported {out_path.name} ({out_path.stat().st_size} bytes)")


def _add_box_mesh(bm, uv_layer, center, size, mat_idx: int, uv_rect=(0.0, 0.0, 1.0, 1.0), rot_z: float = 0.0):
    import bmesh
    from mathutils import Matrix

    cx, cy, cz = center
    sx, sy, sz = size
    ret = bmesh.ops.create_cube(bm, size=1.0)
    verts = ret["verts"]
    mat = Matrix.Translation((cx, cy, cz)) @ Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Diagonal((sx, sy, sz, 1.0))
    bmesh.ops.transform(bm, matrix=mat, verts=verts)
    vset = set(verts)
    u0, v0, u1, v1 = uv_rect
    for f in bm.faces:
        if all(v in vset for v in f.verts):
            f.material_index = mat_idx
            f.smooth = False
            coords = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
            for idx, loop in enumerate(f.loops):
                loop[uv_layer].uv = coords[idx % 4]


def _add_prism_frustum(
    bm,
    uv_layer,
    z0: float,
    z1: float,
    rx0: float,
    ry0: float,
    rx1: float,
    ry1: float,
    segs: int,
    mat_idx: int,
    cx: float = 0.0,
    cy: float = 0.0,
    uv_rect=(0.0, 0.0, 1.0, 1.0),
    cap_top: bool = True,
    cap_bot: bool = True,
):
    u0, v0, u1, v1 = uv_rect
    bot = []
    top = []
    for i in range(segs):
        a = (2.0 * math.pi * i) / segs
        bot.append(bm.verts.new((cx + math.cos(a) * rx0, cy + math.sin(a) * ry0, z0)))
        top.append(bm.verts.new((cx + math.cos(a) * rx1, cy + math.sin(a) * ry1, z1)))
    for i in range(segs):
        j = (i + 1) % segs
        f = bm.faces.new([bot[i], bot[j], top[j], top[i]])
        f.material_index = mat_idx
        f.smooth = False
        ua = u0 + (u1 - u0) * (i / float(segs))
        ub = u0 + (u1 - u0) * ((i + 1) / float(segs))
        for loop, uv in zip(f.loops, [(ua, v0), (ub, v0), (ub, v1), (ua, v1)]):
            loop[uv_layer].uv = uv
    if cap_top:
        ft = bm.faces.new(top)
        ft.material_index = mat_idx
        for loop in ft.loops:
            loop[uv_layer].uv = (0.5 * (u0 + u1), 0.5 * (v0 + v1))
    if cap_bot:
        fb = bm.faces.new(list(reversed(bot)))
        fb.material_index = mat_idx
        for loop in fb.loops:
            loop[uv_layer].uv = (0.5 * (u0 + u1), 0.5 * (v0 + v1))


def build_dhk_black_sail_boat() -> None:
    import bpy
    import bmesh

    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat_sail_hull = _make_mat("DhkSailHull", "dhk_black_sail_cloth.png", rough=0.82)
    mat_lantern = _make_mat("DhkBowLantern", "dhk_bronze_cauldron.png", rough=0.45, emissive_color=(0.95, 0.58, 0.16), emissive_strength=0.85)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # Sculpted curved Song junk hull along X axis (-5.2..+5.2m), Z up
    hull_stations = [
        (-5.2, 0.32, 0.55, 0.35, 1.55),
        (-3.6, 1.25, 1.55, 0.05, 1.22),
        (-1.2, 1.72, 1.95, 0.00, 1.08),
        (1.4, 1.68, 1.92, 0.00, 1.12),
        (3.8, 1.18, 1.50, 0.08, 1.38),
        (5.4, 0.22, 0.45, 0.42, 1.82),
    ]
    rings = []
    for sx, wb, wt, zb, zt in hull_stations:
        ring = [
            bm.verts.new((sx, -wb, zb)),
            bm.verts.new((sx, wb, zb)),
            bm.verts.new((sx, wt, zt)),
            bm.verts.new((sx, -wt, zt)),
        ]
        rings.append(ring)
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for s in range(4):
            sn = (s + 1) % 4
            f = bm.faces.new([r0[s], r1[s], r1[sn], r0[sn]])
            f.material_index = 0
            f.smooth = False
            for loop, uv_p in zip(f.loops, [(0.0, 0.02), (1.0, 0.02), (1.0, 0.42), (0.0, 0.42)]):
                loop[uv].uv = uv_p
    for end_ring, rev in ((rings[0], True), (rings[-1], False)):
        fe = bm.faces.new(list(reversed(end_ring)) if rev else end_ring)
        fe.material_index = 0
        for loop in fe.loops:
            loop[uv].uv = (0.5, 0.20)

    # Stern deckhouse cabin & gunwale rail posts
    _add_box_mesh(bm, uv, (-2.6, 0.0, 1.72), (2.7, 2.35, 1.25), 0, (0.0, 0.02, 1.0, 0.42))
    _add_box_mesh(bm, uv, (-2.6, 0.0, 2.42), (3.05, 2.75, 0.22), 0, (0.0, 0.02, 1.0, 0.42))
    # Main mast & foremast
    _add_prism_frustum(bm, uv, 0.9, 7.6, 0.16, 0.16, 0.09, 0.09, 8, 0, cx=0.35, cy=0.0, uv_rect=(0.0, 0.02, 0.5, 0.40))
    _add_prism_frustum(bm, uv, 1.0, 5.4, 0.12, 0.12, 0.07, 0.07, 8, 0, cx=3.20, cy=0.0, uv_rect=(0.0, 0.02, 0.5, 0.40))

    # Billowing ribbed obsidian-black mainsail & foresail (curved multi-segment vertical ribs)
    def add_curved_sail(x_center: float, z_bot: float, z_top: float, width: float, bulge_y: float):
        cols = 6
        rows = 5
        grid = []
        for r in range(rows + 1):
            tr = r / float(rows)
            z = z_bot + (z_top - z_bot) * tr
            w_row = width * (1.0 - 0.18 * tr)
            row_v = []
            for c in range(cols + 1):
                tc = c / float(cols)
                x = x_center + (tc - 0.5) * w_row
                y = 0.24 + bulge_y * math.sin(tc * math.pi) * (0.45 + 0.55 * math.sin(tr * math.pi))
                row_v.append(bm.verts.new((x, y, z)))
            grid.append(row_v)
        for r in range(rows):
            for c in range(cols):
                f = bm.faces.new([grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]])
                f.material_index = 0
                f.smooth = False
                u0, u1 = c / float(cols), (c + 1) / float(cols)
                v0 = 0.47 + 0.51 * (r / float(rows))
                v1 = 0.47 + 0.51 * ((r + 1) / float(rows))
                for loop, uvp in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                    loop[uv].uv = uvp

    add_curved_sail(0.25, 2.05, 7.15, 4.10, 0.85)
    add_curved_sail(3.10, 2.00, 5.10, 2.40, 0.55)
    # Mounted dark-timber bow lantern post + hanging amber storm lantern (zero floating block!)
    _add_prism_frustum(bm, uv, 1.45, 2.52, 0.06, 0.06, 0.045, 0.045, 6, 0, cx=4.82, cy=0.0, uv_rect=(0.0, 0.02, 0.45, 0.40))
    _add_box_mesh(bm, uv, (5.00, 0.0, 2.48), (0.44, 0.07, 0.07), 0, (0.0, 0.02, 0.45, 0.40))
    _add_box_mesh(bm, uv, (5.16, 0.0, 2.40), (0.34, 0.34, 0.08), 0, (0.0, 0.02, 0.45, 0.40))
    _add_prism_frustum(bm, uv, 2.02, 2.38, 0.14, 0.14, 0.16, 0.16, 6, 1, cx=5.16, cy=0.0, uv_rect=(0.08, 0.08, 0.42, 0.42))
    _add_box_mesh(bm, uv, (5.16, 0.0, 1.99), (0.28, 0.28, 0.06), 0, (0.0, 0.02, 0.45, 0.40))

    mesh = bpy.data.meshes.new("DhkBlackSailBoat")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_sail_hull)
    mesh.materials.append(mat_lantern)
    obj = bpy.data.objects.new("DhkBlackSailBoat", mesh)
    bpy.context.scene.collection.objects.link(obj)
    _export_objs_to_glb([obj], MESH_DIR / "dhk_black_sail_boat.glb")


def build_dhk_banquet_hall_facade() -> None:
    import bpy
    import bmesh

    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat_atlas = _make_mat("DhkBanquetHallAtlas", "dhk_banquet_hall_atlas.png", rough=0.82)
    mat_stone = _make_mat("DhkBanquetPlinth", "dhk_basalt_flagstone.png", rough=0.88)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # Stepped dark basalt foundation plinth (13.6m x 6.4m)
    _add_box_mesh(bm, uv, (0.0, 0.0, 0.36), (13.6, 6.4, 0.72), 1, (0.0, 0.0, 3.0, 1.0))
    _add_box_mesh(bm, uv, (0.0, -3.45, 0.18), (4.6, 0.9, 0.36), 1, (0.0, 0.0, 1.5, 0.5))
    # Main dark plaster body (Q3 bottom-left in UV: u 0..0.48, v 0.02..0.48)
    _add_box_mesh(bm, uv, (0.0, 0.35, 2.70), (11.6, 4.6, 4.0), 0, (0.02, 0.02, 0.48, 0.48))
    # Ceremonial iron-studded double doors on front face (Q4 bottom-right: u 0.52..0.98, v 0.02..0.48)
    _add_box_mesh(bm, uv, (0.0, -2.02, 2.35), (3.4, 0.24, 3.25), 0, (0.52, 0.02, 0.98, 0.48))
    # 6 heavy carved walnut verandah pillars (Q2 top-right: u 0.52..0.98, v 0.52..0.98)
    for px in (-5.6, -2.4, 2.4, 5.6):
        _add_prism_frustum(bm, uv, 0.70, 4.75, 0.24, 0.24, 0.21, 0.21, 8, 0, cx=px, cy=-2.65, uv_rect=(0.52, 0.52, 0.98, 0.98))
        _add_box_mesh(bm, uv, (px, -2.65, 0.80), (0.64, 0.64, 0.22), 1, (0.0, 0.0, 0.5, 0.5))
    # Verandah eaves lintel & carved dark-walnut plaque header
    _add_box_mesh(bm, uv, (0.0, -2.65, 4.55), (12.0, 0.42, 0.48), 0, (0.52, 0.52, 0.98, 0.98))
    _add_box_mesh(bm, uv, (0.0, -2.92, 4.28), (3.2, 0.16, 0.95), 0, (0.52, 0.02, 0.98, 0.48))

    # Sweeping double-tiered Song slate-tile roof (Q1 top-left: u 0.02..0.48, v 0.52..0.98)
    def add_roof_tier(z_bot: float, z_top: float, w_bot: float, d_bot: float, w_top: float, d_top: float):
        v_bot = [
            bm.verts.new((-w_bot * 0.5, -d_bot * 0.5, z_bot)),
            bm.verts.new((w_bot * 0.5, -d_bot * 0.5, z_bot)),
            bm.verts.new((w_bot * 0.5, d_bot * 0.5, z_bot)),
            bm.verts.new((-w_bot * 0.5, d_bot * 0.5, z_bot)),
        ]
        v_top = [
            bm.verts.new((-w_top * 0.5, -d_top * 0.5, z_top)),
            bm.verts.new((w_top * 0.5, -d_top * 0.5, z_top)),
            bm.verts.new((w_top * 0.5, d_top * 0.5, z_top)),
            bm.verts.new((-w_top * 0.5, d_top * 0.5, z_top)),
        ]
        for i in range(4):
            j = (i + 1) % 4
            f = bm.faces.new([v_bot[i], v_bot[j], v_top[j], v_top[i]])
            f.material_index = 0
            f.smooth = False
            for loop, uvp in zip(f.loops, [(0.02, 0.52), (0.48, 0.52), (0.48, 0.98), (0.02, 0.98)]):
                loop[uv].uv = uvp
        ft = bm.faces.new(v_top)
        ft.material_index = 0
        for loop in ft.loops:
            loop[uv].uv = (0.25, 0.75)

    add_roof_tier(4.65, 6.20, 14.6, 7.6, 10.6, 3.6)
    _add_box_mesh(bm, uv, (0.0, 0.0, 6.45), (9.8, 3.2, 0.75), 0, (0.52, 0.52, 0.98, 0.98))
    add_roof_tier(6.75, 8.15, 11.4, 4.6, 7.8, 0.35)
    # Heavy iron ridge beam & upturned roof corner finials
    _add_box_mesh(bm, uv, (0.0, 0.0, 8.26), (8.2, 0.36, 0.28), 0, (0.02, 0.52, 0.48, 0.98))
    for sx in (-4.1, 4.1):
        _add_box_mesh(bm, uv, (sx, 0.0, 8.58), (0.42, 0.36, 0.56), 0, (0.52, 0.52, 0.98, 0.98))

    mesh = bpy.data.meshes.new("DhkBanquetHallFacade")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_atlas)
    mesh.materials.append(mat_stone)
    obj = bpy.data.objects.new("DhkBanquetHallFacade", mesh)
    bpy.context.scene.collection.objects.link(obj)
    _export_objs_to_glb([obj], MESH_DIR / "dhk_banquet_hall_facade.glb")


def build_dhk_laba_cauldron() -> None:
    import bpy
    import bmesh

    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat_bronze = _make_mat("DhkBronzeCauldron", "dhk_bronze_cauldron.png", rough=0.62, metallic=0.35)
    mat_ember = _make_mat("DhkEmberGlow", "dhk_bronze_cauldron.png", rough=0.85, emissive_color=(1.0, 0.42, 0.10), emissive_strength=1.55)
    mat_basalt = _make_mat("DhkHearthBasalt", "dhk_volcanic_basalt.png", rough=0.92)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # Basalt hearth stone ring around coals
    for i in range(10):
        a = (2.0 * math.pi * i) / 10.0
        _add_box_mesh(bm, uv, (math.cos(a) * 1.12, math.sin(a) * 1.12, 0.20), (0.52, 0.44, 0.40), 2, (0.0, 0.0, 1.0, 1.0), rot_z=a)
    # Glowing coal ember bed
    _add_prism_frustum(bm, uv, 0.06, 0.34, 0.98, 0.98, 0.78, 0.78, 10, 1, uv_rect=(0.04, 0.04, 0.46, 0.46))
    # Heavy bronze tripod legs
    for i in range(3):
        a = (2.0 * math.pi * i) / 3.0 + 0.4
        _add_prism_frustum(bm, uv, 0.05, 0.85, 0.16, 0.16, 0.13, 0.13, 6, 0, cx=math.cos(a) * 0.76, cy=math.sin(a) * 0.76, uv_rect=(0.04, 0.54, 0.96, 0.96))
    # Bulbous bronze ritual cauldron belly + flared neck + thick rim
    _add_prism_frustum(bm, uv, 0.52, 1.08, 0.78, 0.78, 1.14, 1.14, 12, 0, uv_rect=(0.02, 0.54, 0.98, 0.96), cap_top=False)
    _add_prism_frustum(bm, uv, 1.08, 1.56, 1.14, 1.14, 1.02, 1.02, 12, 0, uv_rect=(0.02, 0.54, 0.98, 0.96), cap_top=False, cap_bot=False)
    _add_prism_frustum(bm, uv, 1.56, 1.74, 1.02, 1.02, 1.20, 1.20, 12, 0, uv_rect=(0.02, 0.54, 0.98, 0.96), cap_top=False, cap_bot=False)
    # Simmering amber-jade Laba porridge broth surface inside cauldron
    _add_prism_frustum(bm, uv, 1.46, 1.58, 0.96, 0.96, 0.98, 0.98, 12, 0, uv_rect=(0.54, 0.04, 0.96, 0.46))
    # Twin upright bronze ritual ear handles
    for sx in (-1.18, 1.18):
        _add_box_mesh(bm, uv, (sx, 0.0, 1.82), (0.18, 0.36, 0.46), 0, (0.04, 0.56, 0.46, 0.94))
    # Resting iron ladle propped out of porridge
    _add_box_mesh(bm, uv, (0.48, 0.18, 2.02), (0.10, 0.10, 1.15), 0, (0.04, 0.56, 0.30, 0.94), rot_z=0.35)

    mesh = bpy.data.meshes.new("DhkLabaCauldron")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_bronze)
    mesh.materials.append(mat_ember)
    mesh.materials.append(mat_basalt)
    obj = bpy.data.objects.new("DhkLabaCauldron", mesh)
    bpy.context.scene.collection.objects.link(obj)
    _export_objs_to_glb([obj], MESH_DIR / "dhk_laba_cauldron.glb")


def build_dhk_envoy_banner() -> None:
    import bpy
    import bmesh

    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat_banner = _make_mat("DhkEnvoyBannerCloth", "dhk_envoy_banner_cloth.png", rough=0.80, alpha_blend=True)
    mat_pole = _make_mat("DhkBannerPole", "dhk_banquet_hall_atlas.png", rough=0.72)
    mat_stone = _make_mat("DhkBannerPlinth", "dhk_volcanic_basalt.png", rough=0.90)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # Carved octagonal volcanic basalt plinth
    _add_prism_frustum(bm, uv, 0.0, 0.52, 0.56, 0.56, 0.42, 0.42, 8, 2, uv_rect=(0.0, 0.0, 1.0, 1.0))
    # Tall iron-lacquered staff + crossbar + spear finial
    _add_prism_frustum(bm, uv, 0.45, 4.65, 0.075, 0.075, 0.055, 0.055, 8, 1, uv_rect=(0.54, 0.54, 0.94, 0.94))
    _add_prism_frustum(bm, uv, 4.65, 5.05, 0.10, 0.10, 0.01, 0.01, 6, 1, uv_rect=(0.54, 0.04, 0.94, 0.44))
    _add_box_mesh(bm, uv, (0.0, 0.0, 4.38), (1.36, 0.09, 0.09), 1, (0.54, 0.54, 0.94, 0.94))

    # Gently wind-rippled hanging obsidian-and-gold silk pennant facing South (-Y in Blender -> +Z in Three.js)
    rows = 6
    grid = []
    for r in range(rows + 1):
        tr = r / float(rows)
        z = 4.34 - tr * 2.75
        wy = -0.10 - 0.14 * math.sin(tr * math.pi * 1.15)
        grid.append([bm.verts.new((-0.56, wy, z)), bm.verts.new((0.56, wy, z))])
    for r in range(rows):
        v0 = 1.0 - r / float(rows)
        v1 = 1.0 - (r + 1) / float(rows)
        f = bm.faces.new([grid[r][0], grid[r][1], grid[r + 1][1], grid[r + 1][0]])
        f.material_index = 0
        f.smooth = False
        for loop, uvp in zip(f.loops, [(0.0, v0), (1.0, v0), (1.0, v1), (0.0, v1)]):
            loop[uv].uv = uvp

    mesh = bpy.data.meshes.new("DhkEnvoyBanner")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_banner)
    mesh.materials.append(mat_pole)
    mesh.materials.append(mat_stone)
    obj = bpy.data.objects.new("DhkEnvoyBanner", mesh)
    bpy.context.scene.collection.objects.link(obj)
    _export_objs_to_glb([obj], MESH_DIR / "dhk_envoy_banner.glb")


def build_dhk_thai_huyen_wall() -> None:
    import bpy
    import bmesh

    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat_rock = _make_mat("DhkWallBasalt", "dhk_volcanic_basalt.png", rough=0.92)
    mat_tablet = _make_mat(
        "DhkThaiHuyenTablet",
        "dhk_thai_huyen_wall_albedo.png",
        rough=0.78,
        emissive_tex_name="dhk_thai_huyen_wall_emissive.png",
        emissive_strength=1.55,
    )

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # Massive volcanic basalt cliff backing + stepped crag shoulders (~14.4m wide x 7.4m tall x 3.4m deep)
    _add_box_mesh(bm, uv, (0.0, 0.35, 3.30), (14.4, 2.75, 6.60), 0, (0.0, 0.0, 3.5, 2.0))
    # Jagged volcanic crest crags crowning the monument
    crest_specs = [
        (-5.8, 0.45, 6.85, 2.9, 2.5, 1.55),
        (-2.6, 0.55, 7.25, 3.6, 2.6, 1.95),
        (0.4, 0.60, 7.55, 3.8, 2.6, 2.15),
        (3.4, 0.50, 7.10, 3.2, 2.5, 1.75),
        (6.0, 0.40, 6.65, 2.6, 2.4, 1.40),
    ]
    for cx, cy, cz, sx, sy, sz in crest_specs:
        _add_box_mesh(bm, uv, (cx, cy, cz), (sx, sy, sz), 0, (0.0, 0.0, 1.2, 1.0))
    # Flanking sculpted stone buttress shoulders framing the carved tablet
    for sx in (-6.55, 6.55):
        _add_box_mesh(bm, uv, (sx, -0.78, 3.15), (1.45, 1.25, 6.30), 0, (0.0, 0.0, 1.0, 2.2))
    # Stone offering ledge & base step right beneath the 24 verses
    _add_box_mesh(bm, uv, (0.0, -1.22, 0.38), (12.4, 1.25, 0.76), 0, (0.0, 0.0, 3.0, 0.5))
    _add_box_mesh(bm, uv, (0.0, -1.48, 0.16), (11.2, 0.65, 0.32), 0, (0.0, 0.0, 3.0, 0.3))

    # Front-facing deeply carved 24-verse calligraphy tablet face (-Y in Blender -> faces South +Z in Three.js!)
    # Mapped 1:1 to dhk_thai_huyen_wall_albedo.png + dhk_thai_huyen_wall_emissive.png
    x0, x1 = -5.75, 5.75
    z0, z1 = 1.05, 6.15
    y_face = -1.06
    v0 = bm.verts.new((x0, y_face, z0))
    v1 = bm.verts.new((x1, y_face, z0))
    v2 = bm.verts.new((x1, y_face, z1))
    v3 = bm.verts.new((x0, y_face, z1))
    f_tab = bm.faces.new([v0, v1, v2, v3])
    f_tab.material_index = 1
    f_tab.smooth = False
    for loop, uvp in zip(f_tab.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
        loop[uv].uv = uvp

    mesh = bpy.data.meshes.new("DhkThaiHuyenWall")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_rock)
    mesh.materials.append(mat_tablet)
    obj = bpy.data.objects.new("DhkThaiHuyenWall", mesh)
    bpy.context.scene.collection.objects.link(obj)
    _export_objs_to_glb([obj], MESH_DIR / "dhk_thai_huyen_wall.glb")


def render_dhk_north_vista_parallax() -> None:
    """Render 1024x256 RGBA stormy volcanic sea-crag silhouettes in Blender Cycles CPU."""
    import bpy
    import bmesh

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 20
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 256
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"

    cam_data = bpy.data.cameras.new("VistaCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 88.0
    cam_obj = bpy.data.objects.new("VistaCam", cam_data)
    cam_obj.location = (0.0, -52.0, 10.6)
    cam_obj.rotation_euler = (math.radians(90.0), 0.0, 0.0)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    sun_data = bpy.data.lights.new("StormSun", type="SUN")
    sun_data.energy = 3.2
    sun_data.color = (0.98, 0.80, 0.56)
    sun_obj = bpy.data.objects.new("StormSun", sun_data)
    sun_obj.rotation_euler = (math.radians(64.0), math.radians(-22.0), math.radians(38.0))
    scene.collection.objects.link(sun_obj)

    fill_data = bpy.data.lights.new("SeaFill", type="SUN")
    fill_data.energy = 1.4
    fill_data.color = (0.42, 0.60, 0.84)
    fill_obj = bpy.data.objects.new("SeaFill", fill_data)
    fill_obj.rotation_euler = (math.radians(56.0), math.radians(28.0), math.radians(-142.0))
    scene.collection.objects.link(fill_obj)

    def make_ridge(name: str, y_dist: float, col: Tuple[float, float, float], peaks: Sequence[Tuple[float, float, float]]):
        bm = bmesh.new()
        xs = [(-48.0 + i * 1.5) for i in range(65)]
        bot_v = []
        mid_v = []
        top_v = []
        for idx, x in enumerate(xs):
            h_val = 1.0
            for px, ph, pw in peaks:
                d = abs(x - px) / max(pw, 0.5)
                if d < 2.1:
                    h_val += ph * max(0.0, 1.0 - (d / 1.75) ** 1.25)
            h_val += 0.65 * math.sin(x * 0.62 + y_dist * 0.25) + 0.35 * math.cos(x * 1.35)
            y_j = y_dist + 2.6 * math.sin(idx * 0.85 + y_dist)
            bot_v.append(bm.verts.new((x, y_dist - 1.2, -2.5)))
            mid_v.append(bm.verts.new((x, y_j - 1.6, h_val * 0.52)))
            top_v.append(bm.verts.new((x, y_j, h_val)))
        for i in range(len(xs) - 1):
            bm.faces.new([bot_v[i], bot_v[i + 1], mid_v[i + 1], mid_v[i]])
            bm.faces.new([mid_v[i], mid_v[i + 1], top_v[i + 1], top_v[i]])
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        mat = bpy.data.materials.new(name=f"Mat_{name}")
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (*col, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.90
        mesh.materials.append(mat)
        obj = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(obj)

    # 3 receding stormy volcanic archipelago ridge bands (clean headroom below top border)
    make_ridge(
        "FarVolcanicPeaks",
        38.0,
        (0.18, 0.25, 0.36),
        [(-34.0, 12.2, 10.0), (-15.0, 15.6, 11.2), (8.0, 14.2, 10.5), (29.0, 15.0, 11.0)],
    )
    make_ridge(
        "MidSeaCrags",
        20.0,
        (0.11, 0.16, 0.24),
        [(-40.0, 9.8, 7.8), (-22.0, 12.4, 8.2), (-2.0, 9.2, 7.5), (19.0, 12.6, 8.4), (38.0, 10.4, 7.5)],
    )
    make_ridge(
        "NearBasaltSpurs",
        6.0,
        (0.06, 0.09, 0.14),
        [(-35.0, 7.2, 5.8), (-14.0, 6.8, 5.4), (14.0, 7.4, 5.8), (34.0, 6.9, 5.4)],
    )

    PARALLAX_PATH.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(PARALLAX_PATH)
    bpy.ops.render.render(write_still=True)
    print(f"Exported {PARALLAX_PATH.name} ({PARALLAX_PATH.stat().st_size} bytes)")


def run_in_blender() -> None:
    build_dhk_black_sail_boat()
    build_dhk_banquet_hall_facade()
    build_dhk_laba_cauldron()
    build_dhk_envoy_banner()
    build_dhk_thai_huyen_wall()
    render_dhk_north_vista_parallax()


def main() -> None:
    if "--blender" in sys.argv:
        run_in_blender()
        return
    generate_dhk_textures()
    run_blender_script(Path(__file__), ["--blender"])
    print("Wave 6G Dao Hiep Khach assets complete.")


if __name__ == "__main__":
    main()
