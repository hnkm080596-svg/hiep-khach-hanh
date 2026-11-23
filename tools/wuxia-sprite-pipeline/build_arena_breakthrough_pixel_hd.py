"""Build crisp HD-2D Pixel Art (Octopath / Wandering Sword style) `arena_breakthrough_dais`.

Renders an exact 500x400 integer pixel-art canvas upscaled 2x NEAREST -> 1000x800 (matching the
client's 2x HD-2D pixel grid and WorldHd2dPixelTextures palette) without quantize_image_chunked grain.

Staged strictly in art-source/maps/arena_breakthrough_dais/ and _previews/m2_* pending approval.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from wuxia_pipeline.pixel_hd_map import (  # noqa: E402
    SUN_SHADOW_DX_PER_PX,
    SUN_SHADOW_DY_PER_PX,
    build_zoom_proof,
    composite_grounded_sprites,
)

PACKS_DIR = SCRIPT_DIR.parent.parent / "art-source" / "wuxia-sprite-packs"
PREVIEWS_DIR = PACKS_DIR / "_previews"
STAGED_MAP_DIR = SCRIPT_DIR.parent.parent / "art-source" / "maps" / "arena_breakthrough_dais"

TARGET_W = 1000
TARGET_H = 800
GRID_W = 500
GRID_H = 400
CX = 250
CY = 200
R_DAIS = 190  # Exact 2x = 380px circular stone dais


def _hex(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


# Locked Song/Ming HD-2D pixel-art palettes harmonized with WorldHd2dPixelTextures.ts
INK_DARK = _hex("#201e1a")
MORTAR_DARK = _hex("#3b372e")
MORTAR_MID = _hex("#524c40")

SLAB_SHADOW = _hex("#7c7462")
SLAB_BASE = _hex("#948b76")
SLAB_MID = _hex("#a49b85")
SLAB_LIGHT = _hex("#b5ac94")
SLAB_HI = _hex("#cac0a5")

RIM_DARK = _hex("#6e6655")
RIM_BASE = _hex("#9e947e")
RIM_HI = _hex("#cfc5aa")

SKIRT_DARK = _hex("#2f2c25")
SKIRT_MID = _hex("#464137")
SKIRT_LIGHT = _hex("#5c5649")

SLATE_INLAY = _hex("#4b4942")
SLATE_LIGHT = _hex("#68655b")
JADE_GOLD = _hex("#a48d56")

COURT_DARK = _hex("#232520")
COURT_BASE = _hex("#2f322a")
COURT_STONE = _hex("#3d4036")
COURT_HI = _hex("#4d5044")
COURT_MORTAR = _hex("#181916")

MOSS_COLORS = (_hex("#22411e"), _hex("#35592b"), _hex("#4a7f3c"), _hex("#6da14f"))
ROCK_COLORS = (_hex("#252829"), _hex("#3b4042"), _hex("#53595c"), _hex("#6f777a"), _hex("#899194"))


def _render_courtyard_floor(arr: np.ndarray, xx: np.ndarray, yy: np.ndarray) -> None:
    """Paint crisp staggered dark slate flagstones and pixel-art moss clusters outside the dais."""
    # Staggered stone courtyard pavers (18x12 texel blocks on 500x400 grid)
    bw, bh = 20, 13
    row = yy // bh
    x_off = (row % 2) * (bw // 2)
    col = (xx + x_off) // bw
    lx = (xx + x_off) % bw
    ly = yy % bh

    tile_hash = ((col * 73 + row * 139) ^ (col * 19 + row * 31)) % 11
    col_map = np.full((GRID_H, GRID_W, 3), COURT_BASE, dtype=np.uint8)
    col_map[tile_hash <= 2] = COURT_DARK
    col_map[(tile_hash >= 7) & (tile_hash <= 9)] = COURT_STONE
    col_map[tile_hash == 10] = COURT_HI

    # Crisp 1-texel mortar seam and subtle top-left bevel highlight
    is_mortar = (lx == 0) | (ly == 0)
    is_bevel = ((lx == 1) | (ly == 1)) & ~is_mortar
    col_map[is_bevel] = np.clip(col_map[is_bevel].astype(np.int32) + 8, 0, 255).astype(np.uint8)
    col_map[is_mortar] = COURT_MORTAR

    # Clean sparse pixel-art surface texture inside stone tiles (deterministic 2x1 stone specks)
    speck = (((xx * 17 + yy * 29) ^ (xx * 7 - yy * 11)) % 37 == 0) & ~is_mortar
    col_map[speck] = COURT_STONE

    arr[:, :] = col_map

    # Crisp pixel-art moss/grass clusters creeping along courtyard joints (organic irregular shapes)
    rng = np.random.default_rng(2026)
    for _ in range(110):
        mx = int(rng.integers(8, GRID_W - 8))
        my = int(rng.integers(8, GRID_H - 8))
        dist = math.hypot(mx - CX, my - CY)
        if dist < R_DAIS + 9:
            continue
        # Paint organic jagged moss patch + blade tufts (avoiding symmetrical oval dots)
        n_lumps = int(rng.integers(2, 4))
        for _lump in range(n_lumps):
            ox = mx + int(rng.integers(-6, 7))
            oy = my + int(rng.integers(-3, 4))
            rad_x = int(rng.integers(3, 8))
            rad_y = int(rng.integers(2, 5))
            for dy in range(-rad_y, rad_y + 1):
                for dx in range(-rad_x, rad_x + 1):
                    px_x, px_y = ox + dx, oy + dy
                    if not (0 <= px_x < GRID_W and 0 <= px_y < GRID_H):
                        continue
                    if math.hypot(px_x - CX, px_y - CY) <= R_DAIS + 3:
                        continue
                    d_norm = (dx / max(1, rad_x)) ** 2 + (dy / max(1, rad_y)) ** 2
                    n_jit = ((abs((dx + ox) * 7 + (dy + oy) * 13) % 7) - 3) * 0.11
                    if d_norm + n_jit > 0.88:
                        continue
                    shade = 3 if (dy < -rad_y * 0.2 and dx < rad_x * 0.25) else (0 if d_norm > 0.58 or dy > rad_y * 0.25 else (2 if d_norm < 0.26 else 1))
                    arr[px_y, px_x] = MOSS_COLORS[shade]


def _render_elevated_stone_dais(arr: np.ndarray, xx: np.ndarray, yy: np.ndarray) -> None:
    """Paint crisp circular Song/Ming granite dais, Taiji medallion, Qi inlays, and 2.5D stone skirt."""
    dx = xx.astype(np.float32) - CX
    dy = yy.astype(np.float32) - CY
    r = np.sqrt(dx * dx + dy * dy)
    theta = np.arctan2(dy, dx)  # [-pi, pi]

    # 1. Soft dark drop shadow beneath raised circular dais on lower courtyard
    sh_dx = dx - 4.0
    sh_dy = dy - 9.0
    r_sh = np.sqrt(sh_dx * sh_dx + sh_dy * sh_dy)
    shadow_band = (r > R_DAIS) & (r_sh <= R_DAIS + 5.0)
    arr[shadow_band] = (arr[shadow_band].astype(np.float32) * 0.48).astype(np.uint8)

    # 2. Raised southern stone drum wall skirt descending below r <= R_DAIS (9 texels tall = 18px)
    skirt_h = 9.0
    # Lower rim curve shifted down by skirt_h
    dy_bot = (yy.astype(np.float32) - skirt_h) - CY
    r_bot = np.sqrt(dx * dx + dy_bot * dy_bot)
    in_skirt = (r > R_DAIS) & (r_bot <= R_DAIS + 1.0) & (dy > 0.0)
    skirt_ang = np.arctan2(dy_bot, dx)
    block_idx = np.floor((skirt_ang + math.pi) / (2.0 * math.pi) * 44.0).astype(np.int32)
    is_skirt_seam = (np.abs(np.mod((skirt_ang + math.pi) * 44.0 / (2.0 * math.pi), 1.0)) < 0.09)
    skirt_col = np.full((GRID_H, GRID_W, 3), SKIRT_MID, dtype=np.uint8)
    # Lit left/SW side (cos < 0.15) vs cool shaded right side
    skirt_col[dx < -25] = SKIRT_LIGHT
    skirt_col[dx > 55] = SKIRT_DARK
    skirt_col[(block_idx % 2 == 0) & (dx >= -25) & (dx <= 55)] = SKIRT_MID
    skirt_col[is_skirt_seam] = INK_DARK
    # Crisp 1-texel ink contour along bottom skirt edge
    skirt_edge = in_skirt & (r_bot >= R_DAIS - 0.3)
    skirt_col[skirt_edge] = INK_DARK
    arr[in_skirt] = skirt_col[in_skirt]

    # 3. Walkable circular dais surface (r <= R_DAIS)
    in_dais = r <= R_DAIS
    ring_edges = np.array([0.0, 44.0, 74.0, 104.0, 134.0, 162.0, 181.0, float(R_DAIS + 1)], dtype=np.float32)
    ring_idx = np.clip(np.digitize(r, ring_edges) - 1, 0, len(ring_edges) - 2)
    slab_counts = np.array([1, 12, 18, 24, 30, 36, 48], dtype=np.float32)
    n_slabs = slab_counts[ring_idx]

    ang_shifted = np.mod(theta + math.pi + (ring_idx % 2) * (math.pi / np.maximum(n_slabs, 1.0)), 2.0 * math.pi)
    slab_idx = np.floor(ang_shifted / (2.0 * math.pi) * n_slabs).astype(np.int32)
    slab_hash = ((ring_idx * 37 + slab_idx * 53) ^ (slab_idx * 13)) % 9

    dais_rgb = np.full((GRID_H, GRID_W, 3), SLAB_BASE, dtype=np.uint8)
    dais_rgb[slab_hash <= 1] = SLAB_SHADOW
    dais_rgb[(slab_hash >= 5) & (slab_hash <= 7)] = SLAB_MID
    dais_rgb[slab_hash == 8] = SLAB_LIGHT

    # Outer carved stone coping rim (r = 181..190)
    in_rim = (r >= 181.0) & in_dais
    dais_rgb[in_rim] = RIM_BASE
    dais_rgb[in_rim & ((slab_hash % 3) == 0)] = SLAB_MID
    # Crisp 1-texel warm sunlit highlight along outer rim top-left arc, shaded right edge
    dais_rgb[in_dais & (r >= 181.0) & (r < 182.5)] = RIM_HI
    dais_rgb[in_dais & (r >= R_DAIS - 1.2)] = INK_DARK

    # Clean integer pixel mortar grooves between rings & radial flagstones
    ring_dist = np.min(np.abs(r[:, :, None] - ring_edges[None, None, 1:-1]), axis=2)
    is_ring_seam = in_dais & (ring_dist < 0.78)
    is_ring_hi = in_dais & ~is_ring_seam & (np.abs(r - np.floor(r)) < 1.0) & np.any(
        (r[:, :, None] - ring_edges[None, None, 1:-1] > 0.78) & (r[:, :, None] - ring_edges[None, None, 1:-1] < 1.75),
        axis=2,
    )

    ang_frac = np.mod(ang_shifted / (2.0 * math.pi) * n_slabs, 1.0)
    arc_px = np.minimum(ang_frac, 1.0 - ang_frac) * (2.0 * math.pi * np.maximum(r, 1.0) / np.maximum(n_slabs, 1.0))
    is_rad_seam = in_dais & (ring_idx >= 1) & (r < 189.0) & (arc_px < 0.75)

    # Subtle SW-facing stone block highlight & clean pixel grain (2px clusters, zero dither mud)
    sw_bevel = is_ring_hi & (dy < 160.0)
    dais_rgb[sw_bevel] = SLAB_HI
    # Subtle 2-texel stone chisel speckles inside slabs
    grain = in_dais & (ring_idx >= 1) & (((xx * 13 + yy * 29) ^ (xx * 5)) % 47 == 0)
    dais_rgb[grain] = SLAB_MID

    dais_rgb[is_ring_seam | is_rad_seam] = MORTAR_DARK
    dais_rgb[in_dais & (r >= 180.4) & (r <= 181.4)] = INK_DARK

    # Tiny mossy tufts tucked into select outer-ring mortar corners
    moss_joint = (
        in_dais
        & (ring_idx >= 4)
        & (ring_idx <= 5)
        & (is_ring_seam | is_rad_seam)
        & (((xx * 11 + yy * 19) % 19) < 4)
    )
    dais_rgb[moss_joint] = MOSS_COLORS[1]

    # 4. Central Taiji & Bagua Mandala Inlay (r <= 44, pure crisp pixel art on flat floor)
    in_medallion = r <= 44.0
    dais_rgb[in_medallion] = SLAB_MID
    dais_rgb[(r >= 42.5) & (r <= 44.0)] = MORTAR_DARK
    dais_rgb[(r >= 27.5) & (r <= 29.0)] = SLATE_INLAY

    # Crisp pixel Taiji symbol (r < 27.5)
    in_taiji = r < 27.5
    r_top_lobe = np.sqrt(dx * dx + (dy + 13.75) ** 2)
    r_bot_lobe = np.sqrt(dx * dx + (dy - 13.75) ** 2)
    is_yin = in_taiji & (((dx >= 0.0) & (r_top_lobe >= 13.75)) | (r_bot_lobe < 13.75))
    dot_top = np.sqrt(dx * dx + (dy + 13.75) ** 2) < 4.0
    dot_bot = np.sqrt(dx * dx + (dy - 13.75) ** 2) < 4.0
    is_yin = (is_yin | dot_top) & ~dot_bot
    dais_rgb[in_taiji] = SLAB_HI
    dais_rgb[is_yin] = SLATE_INLAY
    dais_rgb[(r >= 26.8) & (r < 27.8)] = MORTAR_DARK

    # Crisp 8 Bagua trigram dashes inlaid in outer medallion ring (r = 31..40)
    for oct_i in range(8):
        ang = oct_i * math.pi / 4.0
        ca, sa = math.cos(ang), math.sin(ang)
        u = ca * dx + sa * dy
        v = -sa * dx + ca * dy
        for bar_i, r_bar in enumerate((32.5, 36.0, 39.5)):
            broken = ((oct_i >> bar_i) & 1) == 1
            in_bar = (np.abs(u - r_bar) < 1.0) & (np.abs(v) <= 5.0)
            if broken:
                in_bar &= np.abs(v) >= 1.5
            dais_rgb[in_bar] = SLATE_INLAY

    # 5. Four Cardinal Qi Node Inlay Medallions at N/E/S/W (r_center = 117.5 -> 235px)
    qi_r = 117.5
    for qx, qy in ((0.0, -qi_r), (qi_r, 0.0), (0.0, qi_r), (-qi_r, 0.0)):
        qd = np.sqrt((dx - qx) ** 2 + (dy - qy) ** 2)
        dais_rgb[qd <= 13.0] = SLAB_LIGHT
        dais_rgb[(qd >= 11.8) & (qd <= 13.2)] = SLATE_INLAY
        dais_rgb[(qd >= 7.0) & (qd <= 8.2)] = SLATE_LIGHT
        dais_rgb[qd <= 2.6] = JADE_GOLD

    arr[in_dais] = dais_rgb[in_dais]


def _draw_stone_steps(im: Image.Image) -> None:
    """Draw 4 compact pixel-art 2-step granite entry landings fitting inside 500x400."""
    dr = ImageDraw.Draw(im)
    for tag, x0, y0, w, h in (
        ("north", CX - 22, CY - R_DAIS - 8, 44, 8),
        ("south", CX - 22, CY + R_DAIS + 1, 44, 8),
        ("west", CX - R_DAIS - 10, CY - 20, 10, 40),
        ("east", CX + R_DAIS, CY - 20, 10, 40),
    ):
        dr.rectangle([x0 - 1, y0 - 1, x0 + w + 1, min(GRID_H - 1, y0 + h + 1)], fill=COURT_MORTAR)
        if tag in ("north", "south"):
            dr.rectangle([x0, y0, x0 + w, y0 + h // 2], fill=SLAB_BASE, outline=INK_DARK)
            dr.line([x0 + 1, y0 + 1, x0 + w - 1, y0 + 1], fill=SLAB_HI)
            dr.rectangle([x0 + 2, y0 + h // 2, x0 + w - 2, min(GRID_H - 1, y0 + h)], fill=SKIRT_LIGHT, outline=INK_DARK)
            if y0 + h // 2 + 1 < GRID_H:
                dr.line([x0 + 3, y0 + h // 2 + 1, x0 + w - 3, y0 + h // 2 + 1], fill=SLAB_LIGHT)
        else:
            step_w = w // 2
            x_a = x0 if tag == "east" else x0 + step_w
            x_b = x0 + step_w if tag == "east" else x0
            dr.rectangle([x_a, y0, x_a + step_w, y0 + h], fill=SLAB_LIGHT, outline=INK_DARK)
            dr.rectangle([x_b, y0 + 2, x_b + step_w, y0 + h - 2], fill=SLAB_SHADOW, outline=INK_DARK)


def _draw_pixel_lantern(im: Image.Image, cx: int, fy: int) -> None:
    """Paint a crisp Song/Ming carved stone pagoda lantern anchored at bottom foot (cx, fy)."""
    arr = np.asarray(im, dtype=np.uint8).copy()
    # 1. Directional NE ground shadow aligned to KeyWarmSun
    dr = ImageDraw.Draw(im)
    dr.ellipse([cx - 10, fy - 4, cx + 10, fy + 4], fill=(20, 22, 20))
    for dy_s in range(0, 24):
        sx = int(round(cx + dy_s * SUN_SHADOW_DX_PER_PX))
        sy = int(round(fy + dy_s * SUN_SHADOW_DY_PER_PX))
        hw = 7 if dy_s < 6 else (3 if dy_s < 15 else (9 if dy_s < 20 else 3))
        dr.line([sx - hw, sy, sx + hw, sy], fill=(22, 24, 21))

    # 2. Stepped stone pedestal base (cx, fy-6..fy)
    dr.rectangle([cx - 9, fy - 6, cx + 9, fy], fill=SKIRT_LIGHT, outline=INK_DARK)
    dr.rectangle([cx - 7, fy - 8, cx + 7, fy - 5], fill=SLAB_BASE, outline=INK_DARK)
    dr.line([cx - 6, fy - 7, cx + 5, fy - 7], fill=SLAB_HI)

    # 3. Carved shaft & collar
    dr.rectangle([cx - 3, fy - 20, cx + 3, fy - 8], fill=SLAB_SHADOW, outline=INK_DARK)
    dr.line([cx - 2, fy - 19, cx - 2, fy - 9], fill=SLAB_LIGHT)
    dr.rectangle([cx - 6, fy - 23, cx + 6, fy - 20], fill=SLAB_BASE, outline=INK_DARK)
    dr.line([cx - 5, fy - 22, cx + 4, fy - 22], fill=SLAB_HI)

    # 4. Warm glowing paper firebox + dark stone corner pillars
    dr.rectangle([cx - 5, fy - 30, cx + 5, fy - 23], fill=_hex("#e89a34"), outline=INK_DARK)
    dr.rectangle([cx - 3, fy - 28, cx + 3, fy - 25], fill=_hex("#ffe084"))
    dr.rectangle([cx - 2, fy - 27, cx + 1, fy - 26], fill=_hex("#fff6c4"))
    dr.line([cx - 4, fy - 29, cx - 4, fy - 24], fill=SLAB_SHADOW)
    dr.line([cx + 4, fy - 29, cx + 4, fy - 24], fill=SKIRT_DARK)

    # 5. Flared pagoda eaves & lotus stone finial
    for row_i, hw in enumerate((11, 9, 7, 5, 3)):
        ry = fy - 31 - row_i
        c_fill = SLAB_HI if row_i >= 3 else (SLAB_MID if row_i >= 1 else SLAB_SHADOW)
        dr.line([cx - hw, ry, cx + hw, ry], fill=INK_DARK)
        if hw > 1:
            dr.line([cx - hw + 1, ry, cx, ry], fill=c_fill)
            dr.line([cx + 1, ry, cx + hw - 1, ry], fill=SLAB_SHADOW if row_i < 2 else SLAB_BASE)
    dr.rectangle([cx - 1, fy - 38, cx + 1, fy - 36], fill=SLAB_HI, outline=INK_DARK)
    dr.point((cx, fy - 39), fill=INK_DARK)
    del arr


def _draw_pixel_boulder_and_bamboo(im: Image.Image, cx: int, fy: int, mirror: bool, seed: int) -> None:
    """Paint asymmetrical cliff boulders and feathered swaying bamboo culms (WorldHd2dPixelTextures palette)."""
    dr = ImageDraw.Draw(im)
    dr.ellipse([cx - 19, fy - 6, cx + 23, fy + 6], fill=(20, 22, 20))

    # Crisp pixel-art asymmetrical cliff boulder
    pts_w = 18 + (seed % 4)
    pts_h = 11 + ((seed // 2) % 3)
    skew = -0.18 if mirror else 0.16
    for dy in range(-pts_h * 2, 2):
        for dx in range(-pts_w, pts_w + 1):
            nx = (dx + dy * skew) / float(pts_w)
            ny = (dy + pts_h * 0.6) / float(pts_h)
            d = nx * nx + ny * ny * 1.15
            bump = ((abs((dx + seed * 3) * 7 + dy * 11) % 7) - 3) * 0.055
            if d + bump > 1.0:
                continue
            px_x, px_y = cx + dx, fy + dy - 5
            if not (0 <= px_x < GRID_W and 0 <= px_y < GRID_H):
                continue
            if d + bump > 0.85:
                col = ROCK_COLORS[0]
            elif dy < -pts_h * 0.85 and dx < 5:
                col = ROCK_COLORS[4]
            elif dx < 2 and dy < -2:
                col = ROCK_COLORS[3]
            elif dx > 5 or dy > -1:
                col = ROCK_COLORS[1]
            else:
                col = ROCK_COLORS[2]
            im.putpixel((px_x, px_y), col)

    # Moss ridge & crevices on stone shoulder
    for mx_off, my_off, rx, ry in ((-5, -14, 6, 3), (4, -11, 5, 2)):
        for dy in range(-ry, ry + 1):
            for dx in range(-rx, rx + 1):
                if (dx / max(1, rx)) ** 2 + (dy / max(1, ry)) ** 2 <= 0.82:
                    lx, ly = cx + mx_off + dx, fy + my_off + dy
                    if 0 <= lx < GRID_W and 0 <= ly < GRID_H:
                        im.putpixel((lx, ly), MOSS_COLORS[2 if dy < 0 else 1])

    # Graceful 3-culm bamboo clump with feathered layered leaf sprays (no lollipop blobs)
    sign = -1 if mirror else 1
    stalks = (
        (cx + sign * 11, fy - 2, 34, 3.0),
        (cx + sign * 16, fy + 1, 28, 4.0),
        (cx + sign * 6, fy + 2, 25, 1.8),
    )
    for bx, by, h_st, curve in stalks:
        for step in range(h_st):
            t = step / float(h_st)
            sx = int(round(bx + sign * curve * (t ** 1.25)))
            sy = by - step
            if 0 <= sx < GRID_W - 1 and 0 <= sy < GRID_H:
                is_node = (step % 7) == 0
                im.putpixel((sx, sy), MOSS_COLORS[0] if is_node else MOSS_COLORS[1])
                im.putpixel((sx + 1, sy), MOSS_COLORS[3] if is_node else MOSS_COLORS[2])

    # Layered feathery bamboo foliage sprays at multiple heights
    sprays = (
        (cx + sign * 12, fy - 28, 9, 5),
        (cx + sign * 19, fy - 22, 8, 4),
        (cx + sign * 7, fy - 20, 7, 4),
        (cx + sign * 14, fy - 14, 6, 3),
    )
    for sx_c, sy_c, rx, ry in sprays:
        for dy in range(-ry, ry + 1):
            for dx in range(-rx, rx + 1):
                d = (dx / float(rx)) ** 2 + (dy / float(ry)) ** 2
                jit = ((abs((dx + seed) * 5 + dy * 13) % 5) - 2) * 0.11
                if d + jit <= 0.88:
                    lx, ly = sx_c + dx, sy_c + dy
                    if 0 <= lx < GRID_W and 0 <= ly < GRID_H:
                        shade = 3 if (dy < -1 and dx < 1) else (0 if d > 0.58 else (2 if d < 0.28 else 1))
                        im.putpixel((lx, ly), MOSS_COLORS[shade])


def build_arena_hd2d_ground() -> Image.Image:
    """Build 500x400 clean pixel-art arena and upscale 2x NEAREST -> 1000x800."""
    yy, xx = np.mgrid[0:GRID_H, 0:GRID_W].astype(np.int32)
    arr = np.zeros((GRID_H, GRID_W, 3), dtype=np.uint8)

    _render_courtyard_floor(arr, xx, yy)
    _render_elevated_stone_dais(arr, xx, yy)

    grid_im = Image.fromarray(arr, mode="RGB")
    _draw_stone_steps(grid_im)

    # 4 corner stone pagoda lanterns outside r = 190 (strictly outside walkable arena)
    for lx, ly in ((88, 62), (412, 62), (88, 342), (412, 342)):
        _draw_pixel_lantern(grid_im, lx, ly)

    # 4 corner cliff boulders + bamboo accents at far left & right edges
    _draw_pixel_boulder_and_bamboo(grid_im, 28, 96, mirror=False, seed=1)
    _draw_pixel_boulder_and_bamboo(grid_im, 472, 98, mirror=True, seed=3)
    _draw_pixel_boulder_and_bamboo(grid_im, 28, 306, mirror=False, seed=5)
    _draw_pixel_boulder_and_bamboo(grid_im, 472, 306, mirror=True, seed=7)

    # Upscale 2x NEAREST -> crisp 1000x800 HD-2D pixel texels matching client scale=2
    return grid_im.resize((TARGET_W, TARGET_H), Image.Resampling.NEAREST)


def main() -> None:
    parser = argparse.ArgumentParser(description="Build & stage crisp HD-2D Pixel Art arena_breakthrough_dais.")
    parser.add_argument("--out-dir", type=Path, default=STAGED_MAP_DIR)
    args = parser.parse_args()

    out_dir: Path = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    PREVIEWS_DIR.mkdir(parents=True, exist_ok=True)

    clean_im = build_arena_hd2d_ground()
    clean_out = out_dir / "ground.png"
    clean_im.save(clean_out)
    clean_im.save(PREVIEWS_DIR / "m2_arena_breakthrough_dais_clean.png")

    sha = hashlib.sha256(clean_out.read_bytes()).hexdigest()
    manifest = {
        "schemaVersion": "1.0.0-wuxia-map",
        "zoneId": "zone_breakthrough_dais",
        "slug": "arena_breakthrough_dais",
        "displayName": "Loi Dai Pha Canh (Co Thach Vien Dai)",
        "width": TARGET_W,
        "height": TARGET_H,
        "groundUrl": "maps/arena_breakthrough_dais/ground.png",
        "groundSha256": sha,
        "occluders": [],
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    # Sync MCS source scene.json ground digest if the MCS project exists
    mcs_scene = SCRIPT_DIR.parent / "map-creation-studio" / "projects" / "arena_breakthrough_dais" / "source" / "scene.json"
    if mcs_scene.is_file():
        sdoc = json.loads(mcs_scene.read_text(encoding="utf-8"))
        sdoc.setdefault("artSourceHashes", {})["ground"] = sha
        mcs_scene.write_text(json.dumps(sdoc, indent=2) + "\n", encoding="utf-8")

    placements = [
        {"pack_id": "vo_mon_nam_ba026", "action": "idle", "dir": "north-east", "frame": 0, "cx": 420, "foot_y": 540, "rx": 14, "ry": 6},
    ]
    if (PACKS_DIR / "boss_tam_ma_tong_su" / "manifest.json").is_file():
        placements.append({"pack_id": "boss_tam_ma_tong_su", "action": "attack", "dir": "south-west", "frame": 3, "cx": 545, "foot_y": 295, "rx": 16, "ry": 7})

    with_chars_im = composite_grounded_sprites(
        clean_im,
        PACKS_DIR,
        PREVIEWS_DIR / "m2_arena_breakthrough_dais_with_chars.png",
        placements=placements,
    )
    build_zoom_proof(
        with_chars_im,
        PREVIEWS_DIR / "m2_arena_breakthrough_dais_zoom_proof.png",
        panels=[
            ("1. Center Taiji Inlay + Boss & Player", 340, 230),
            ("2. Northwest Stone Lantern & Coping Rim", 105, 35),
            ("3. South Dais Step & Flagstone Texels", 340, 440),
        ],
    )
    print(f"ARENA_HD2D_STAGED ground={clean_out} sha256={sha}")


if __name__ == "__main__":
    main()
