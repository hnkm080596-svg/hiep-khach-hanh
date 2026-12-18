#!/usr/bin/env python3
"""
18C Pixel-Art Texture Processor & Atlas Packer for Du Tien Dao 5 Hero Props (V2).

Reads the 7 approved flat orthographic 18C texture plates from the session brain
directory, downsamples on exact pixel-art lattices, median-cut quantizes cleanly
(28..56 colors on opaque 512x512, <= 44 colors on binary MASK cutouts), enforces
zero pure-black (#000000), zero magenta (#FF00FF), 1px same-hue sel-out, and 4px
RGB edge dilation bleed.

Stages outputs in:
  <brain>/scratch/dtd_duong_thanh_v2/textures/
and runs full Tier-1 pixel-art gate metrics before any promotion to public/assets.
"""

from __future__ import annotations

import argparse
from collections import deque
import json
import pathlib
import struct
import sys
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
if str(REPO_ROOT / "scripts" / "proto") not in sys.path:
    sys.path.insert(0, str(REPO_ROOT / "scripts" / "proto"))

from audit_hd2d_art_quality import audit_dtd_glb, compute_pixel_art_stats

DEFAULT_BRAIN_DIR = pathlib.Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872"
)
DEFAULT_STAGE_ROOT = DEFAULT_BRAIN_DIR / "scratch" / "dtd_duong_thanh_v2"
DEFAULT_STAGE_DIR = DEFAULT_STAGE_ROOT / "textures"
DEFAULT_STAGE_MESH_DIR = DEFAULT_STAGE_ROOT / "meshes"
PUBLIC_KIT_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "original_kits" / "core_song_ming"
PUBLIC_TEX_DIR = PUBLIC_KIT_DIR / "textures"
PUBLIC_MESH_DIR = PUBLIC_KIT_DIR / "meshes"

PLATE_1A = "gia_binh_khi_texture_atlas_2x2_v3_1797504739188.jpg"
PLATE_1B = "ornament_sprite_sheet_v2_1797504715419.jpg"
PLATE_2A = "coc_nganh_cong_texture_atlas_1797504691321.jpg"
PLATE_3A = "03_dai_toa_thien_atlas_flat_1797504715971.jpg"
PLATE_4A = "thu_an_doc_sach_atlas_2x2_1797504701554.jpg"
PLATE_5A = "thinh_phong_dai_texture_atlas_2x2_1797504690933.jpg"
PLATE_5B = "thinh_phong_dai_ornaments_sheet_1797504691758.jpg"


def sanitize_rgb_array(rgb: np.ndarray, min_val: int = 22, max_val: int = 248) -> np.ndarray:
    out = np.clip(rgb.astype(np.int32), min_val, max_val)
    r, g, b = out[:, :, 0], out[:, :, 1], out[:, :, 2]
    mag = (r >= 158) & (b >= 158) & (g <= 104)
    if np.any(mag):
        out[mag, 1] = 112
    return out.astype(np.uint8)


def downsample_plate_crop(crop_rgb: np.ndarray, target_w: int, target_h: int) -> np.ndarray:
    """Grid-aware resample of a JPEG plate crop onto (target_w, target_h) art pixels."""
    sh, sw = crop_rgb.shape[:2]
    if sw >= target_w * 3 and sh >= target_h * 3:
        # Fast center-weighted sub-sampling avoiding JPEG block-edge ringing.
        xs = np.linspace(0, sw, target_w + 1)
        ys = np.linspace(0, sh, target_h + 1)
        x_idx = np.clip(np.round(0.5 * (xs[:-1] + xs[1:])).astype(np.int32), 1, sw - 2)
        y_idx = np.clip(np.round(0.5 * (ys[:-1] + ys[1:])).astype(np.int32), 1, sh - 2)
        # Average 2x2 center block around each cell center
        yy = y_idx[:, None]
        xx = x_idx[None, :]
        blk = (
            crop_rgb[yy, xx].astype(np.int32)
            + crop_rgb[yy, np.minimum(sw - 1, xx + 1)].astype(np.int32)
            + crop_rgb[np.minimum(sh - 1, yy + 1), xx].astype(np.int32)
            + crop_rgb[np.minimum(sh - 1, yy + 1), np.minimum(sw - 1, xx + 1)].astype(np.int32)
        )
        return np.clip((blk + 2) // 4, 0, 255).astype(np.uint8)
    pil = Image.fromarray(crop_rgb, mode="RGB").resize((target_w, target_h), Image.Resampling.BOX)
    return np.asarray(pil, dtype=np.uint8)


def pack_tile_with_bleed(
    canvas_art: np.ndarray,
    plate_arr: np.ndarray,
    src_box: Tuple[int, int, int, int],
    dst_art_box: Tuple[int, int, int, int],
    bleed_art: int = 2,
    wrap_x: bool = False,
    circle_mask_bleed: float = 0.0,
) -> None:
    """Pack cropped plate region into dst_art_box with bleed_art (= 2*bleed_art px) margin."""
    sx0, sy0, sx1, sy1 = src_box
    ax0, ay0, ax1, ay1 = dst_art_box
    aw = ax1 - ax0
    ah = ay1 - ay0
    iw = max(2, aw - 2 * bleed_art)
    ih = max(2, ah - 2 * bleed_art)
    tile = downsample_plate_crop(plate_arr[sy0:sy1, sx0:sx1], iw, ih).copy()

    if circle_mask_bleed > 0.0:
        # Preserve full circular rim up to radius fraction, bleeding dark rim cleanly into corners.
        yy, xx = np.mgrid[0:ih, 0:iw]
        cy, cx = (ih - 1) * 0.5, (iw - 1) * 0.5
        rad = min(iw, ih) * circle_mask_bleed
        dist = np.hypot(xx - cx, yy - cy)
        inside = dist <= rad
        if np.any(inside) and np.any(~inside):
            iy, ix = np.nonzero(~inside)
            ang = np.arctan2(iy - cy, ix - cx)
            rx = np.clip(np.round(cx + (rad - 0.5) * np.cos(ang)).astype(np.int32), 0, iw - 1)
            ry = np.clip(np.round(cy + (rad - 0.5) * np.sin(ang)).astype(np.int32), 0, ih - 1)
            tile[iy, ix] = tile[ry, rx]

    # Build padded tile (ah, aw, 3)
    padded = np.empty((ah, aw, 3), dtype=np.uint8)
    padded[bleed_art : bleed_art + ih, bleed_art : bleed_art + iw] = tile
    # Top and bottom bleed
    for b in range(bleed_art):
        padded[b, bleed_art : bleed_art + iw] = tile[0]
        padded[ah - 1 - b, bleed_art : bleed_art + iw] = tile[-1]
    # Left and right bleed
    for b in range(bleed_art):
        if wrap_x:
            padded[:, b] = padded[:, bleed_art + iw - bleed_art + b]
            padded[:, aw - bleed_art + b] = padded[:, bleed_art + b]
        else:
            padded[:, b] = padded[:, bleed_art]
            padded[:, aw - 1 - b] = padded[:, bleed_art + iw - 1]
    canvas_art[ay0:ay1, ax0:ax1] = padded


def _save_png_min(im: Image.Image, out_path: pathlib.Path) -> None:
    """Write bit-identical RGB/RGBA PNG picking minimal per-row PNG filter + zlib level 9."""
    import struct
    import zlib

    arr = np.asarray(im)
    h, w, c = arr.shape
    color_type = 2 if c == 3 else 6
    rows: List[bytes] = []
    zeros_row = np.zeros(w * c, dtype=np.int16)
    for y in range(h):
        cur = arr[y].reshape(-1).astype(np.int16)
        up = zeros_row if y == 0 else arr[y - 1].reshape(-1).astype(np.int16)
        left = np.concatenate([np.zeros(c, dtype=np.int16), cur[:-c]])
        up_left = np.concatenate([np.zeros(c, dtype=np.int16), up[:-c]])
        p = left + up - up_left
        pa, pb, pc = np.abs(p - left), np.abs(p - up), np.abs(p - up_left)
        paeth = np.where((pa <= pb) & (pa <= pc), left, np.where(pb <= pc, up, up_left))
        cands = (
            (0, cur),
            (1, (cur - left) & 255),
            (2, (cur - up) & 255),
            (4, (cur - paeth) & 255),
        )
        best_f, best_buf = min(cands, key=lambda x: int(np.count_nonzero(x[1])))
        rows.append(bytes([best_f]) + best_buf.astype(np.uint8).tobytes())

    def _chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, color_type, 0, 0, 0)
    png_bytes = b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", ihdr) + _chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + _chunk(b"IEND", b"")
    out_path.write_bytes(png_bytes)


def quantize_opaque_atlas(canvas_art: np.ndarray, target_colors: int = 46) -> Image.Image:
    """Median-cut quantize 256x256 art canvas (0 dither), sanitize RGB, and 2x NEAREST upscale -> 512x512."""
    san = sanitize_rgb_array(canvas_art)
    pil_art = Image.fromarray(san, mode="RGB")
    q_pil = pil_art.quantize(colors=target_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    q_arr = sanitize_rgb_array(np.asarray(q_pil.convert("RGB"), dtype=np.uint8))
    out = Image.fromarray(q_arr, mode="RGB").resize((512, 512), Image.Resampling.NEAREST)
    return out


def _dilate_rgb_bleed(rgba: np.ndarray, radius_px: int = 4) -> np.ndarray:
    """Dilate visible foreground RGB into alpha==0 pixels across radius_px rings."""
    out = rgba.copy()
    cur_mask = out[:, :, 3] == 255
    h, w = cur_mask.shape
    for _ in range(radius_px):
        next_mask = cur_mask.copy()
        acc = np.zeros((h, w, 3), dtype=np.int32)
        cnt = np.zeros((h, w), dtype=np.int32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                ys0, ys1 = max(0, -dy), min(h, h - dy)
                xs0, xs1 = max(0, -dx), min(w, w - dx)
                yd0, yd1 = max(0, dy), min(h, h + dy)
                xd0, xd1 = max(0, dx), min(w, w + dx)
                nbr_vis = cur_mask[ys0:ys1, xs0:xs1]
                fill = nbr_vis & (~cur_mask[yd0:yd1, xd0:xd1])
                acc[yd0:yd1, xd0:xd1][fill] += out[ys0:ys1, xs0:xs1, :3][fill]
                cnt[yd0:yd1, xd0:xd1][fill] += 1
        has_fill = cnt > 0
        out[:, :, :3][has_fill] = (acc[has_fill] // cnt[has_fill, None]).astype(np.uint8)
        next_mask |= has_fill
        cur_mask = next_mask
    return out


def _extract_ornament_mask(crop_rgb: np.ndarray) -> np.ndarray:
    """
    Extract crisp foreground mask removing #202120 exterior AND enclosed interior lattice holes.
    Background pixels are neutral dark grey (~[34..42]); wood/jade/crimson strokes carry chroma or brightness.
    """
    arr = crop_rgb.astype(np.int32)
    h, w = arr.shape[:2]
    # Sample border median neutral bg
    border = np.concatenate([arr[0, :], arr[-1, :], arr[:, 0], arr[:, -1]], axis=0)
    bg = np.median(border, axis=0)
    dist_bg = np.linalg.norm(arr - bg[None, None, :], axis=2)
    chroma = arr.max(axis=2) - arr.min(axis=2)
    luma = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]

    # Candidate neutral charcoal pixels matching backdrop/interior lattice holes
    is_neutral_bg = ((dist_bg <= 14.5) & (chroma <= 10)) | ((dist_bg <= 9.5) & (luma <= 48))

    # Exterior flood fill from all border pixels
    ext_bg = np.zeros((h, w), dtype=bool)
    q: deque[Tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if is_neutral_bg[y, x] and not ext_bg[y, x]:
                ext_bg[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if is_neutral_bg[y, x] and not ext_bg[y, x]:
                ext_bg[y, x] = True
                q.append((y, x))
    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not ext_bg[ny, nx] and is_neutral_bg[ny, nx]:
                ext_bg[ny, nx] = True
                q.append((ny, nx))

    # Also clear interior neutral holes (>= 2 pixels of clear neutral charcoal inside lattice/loops)
    interior_hole = (dist_bg <= 12.5) & (chroma <= 9) & (luma <= 47)
    bg_mask = ext_bg | interior_hole

    # Clean tiny 1px isolated foreground speckles inside holes
    fg = ~bg_mask
    nbr_fg = np.zeros((h, w), dtype=np.int32)
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        ys0, ys1 = max(0, -dy), min(h, h - dy)
        xs0, xs1 = max(0, -dx), min(w, w - dx)
        yd0, yd1 = max(0, dy), min(h, h + dy)
        xd0, xd1 = max(0, dx), min(w, w + dx)
        nbr_fg[yd0:yd1, xd0:xd1] += fg[ys0:ys1, xs0:xs1]
    fg &= nbr_fg >= 1
    return fg


def _place_cutout_sprite(
    canvas_rgba: np.ndarray,
    plate_arr: np.ndarray,
    src_box: Tuple[int, int, int, int],
    dst_box: Tuple[int, int, int, int],
    margin_px: int = 6,
    snap_2x2: bool = False,
) -> None:
    """Extract ornament from plate_arr, fit aspect-preserved inside dst_box, and composite RGBA."""
    sx0, sy0, sx1, sy1 = src_box
    dx0, dy0, dx1, dy1 = dst_box
    crop = plate_arr[sy0:sy1, sx0:sx1]
    fg_hi = _extract_ornament_mask(crop)
    ys, xs = np.nonzero(fg_hi)
    if len(ys) == 0:
        return
    # Tight trim around foreground
    ty0, ty1 = int(ys.min()), int(ys.max()) + 1
    tx0, tx1 = int(xs.min()), int(xs.max()) + 1
    crop_t = crop[ty0:ty1, tx0:tx1]
    mask_t = fg_hi[ty0:ty1, tx0:tx1]
    # Pre-dilate foreground RGB across bg BEFORE downsampling so #202120 never darkens brass/jade strokes.
    hi_rgba = np.dstack([crop_t, (mask_t.astype(np.uint8) * 255)])
    crop_dil = _dilate_rgb_bleed(hi_rgba, radius_px=6)[:, :, :3]

    avail_w = max(8, (dx1 - dx0) - 2 * margin_px)
    avail_h = max(8, (dy1 - dy0) - 2 * margin_px)
    th, tw = crop_t.shape[:2]
    scale = min(avail_w / max(1, tw), avail_h / max(1, th))
    if snap_2x2:
        art_w = max(4, int(round(tw * scale * 0.5)))
        art_h = max(4, int(round(th * scale * 0.5)))
        rgb_small = np.asarray(Image.fromarray(crop_dil, mode="RGB").resize((art_w, art_h), Image.Resampling.BOX))
        m_small = np.asarray(
            Image.fromarray((mask_t.astype(np.uint8) * 255), mode="L").resize((art_w, art_h), Image.Resampling.BILINEAR)
        ) >= 132
        luma_s = 0.299 * rgb_small[:, :, 0] + 0.587 * rgb_small[:, :, 1] + 0.114 * rgb_small[:, :, 2]
        pad_ms = np.pad(m_small, 1, mode="constant", constant_values=False)
        edge_s = m_small & (~(pad_ms[:-2, 1:-1] & pad_ms[2:, 1:-1] & pad_ms[1:-1, :-2] & pad_ms[1:-1, 2:]))
        glare_s = edge_s & (luma_s > 132.0)
        if np.any(glare_s):
            rgb_small = rgb_small.copy()
            rgb_small[glare_s] = np.clip(np.round(rgb_small[glare_s].astype(np.float32) * 0.78), 26, 240).astype(np.uint8)
        rgb_fit = np.repeat(np.repeat(rgb_small, 2, axis=0), 2, axis=1)
        m_fit = np.repeat(np.repeat(m_small, 2, axis=0), 2, axis=1)
    else:
        fit_w = max(4, int(round(tw * scale)))
        fit_h = max(4, int(round(th * scale)))
        rgb_fit = np.asarray(Image.fromarray(crop_dil, mode="RGB").resize((fit_w, fit_h), Image.Resampling.BOX))
        m_fit = np.asarray(
            Image.fromarray((mask_t.astype(np.uint8) * 255), mode="L").resize((fit_w, fit_h), Image.Resampling.BILINEAR)
        ) >= 128
        luma = 0.299 * rgb_fit[:, :, 0] + 0.587 * rgb_fit[:, :, 1] + 0.114 * rgb_fit[:, :, 2]
        padded_m = np.pad(m_fit, 1, mode="constant", constant_values=False)
        is_edge = m_fit & (~(padded_m[:-2, 1:-1] & padded_m[2:, 1:-1] & padded_m[1:-1, :-2] & padded_m[1:-1, 2:]))
        glare_edge = is_edge & (luma > 132.0)
        if np.any(glare_edge):
            rgb_fit = rgb_fit.copy()
            rgb_fit[glare_edge] = np.clip(np.round(rgb_fit[glare_edge].astype(np.float32) * 0.78), 26, 240).astype(np.uint8)

    fh, fw = rgb_fit.shape[:2]
    ox = (dx0 + ((dx1 - dx0) - fw) // 2) & ~1
    oy = (dy0 + ((dy1 - dy0) - fh) // 2) & ~1
    ox = max((dx0 + 2) & ~1, min((dx1 - fw - 2) & ~1, ox))
    oy = max((dy0 + 2) & ~1, min((dy1 - fh - 2) & ~1, oy))

    sub = canvas_rgba[oy : oy + fh, ox : ox + fw]
    sub[m_fit, :3] = sanitize_rgb_array(rgb_fit)[m_fit]
    sub[m_fit, 3] = 255


def finalize_cutout_rgba(canvas_rgba: np.ndarray, max_colors: int = 38) -> Image.Image:
    """Quantize foreground RGB to <= max_colors, binarize alpha {0,255}, clear (0,0), and 4px RGB bleed."""
    out = canvas_rgba.copy()
    out[0, 0, 3] = 0
    vis = out[:, :, 3] >= 128
    out[:, :, 3] = np.where(vis, 255, 0).astype(np.uint8)

    if np.any(vis):
        # Quantize ONLY visible pixels cleanly so transparent background color never steals palette slots.
        vis_pixels = out[vis, :3]
        n = len(vis_pixels)
        side = int(np.ceil(np.sqrt(n)))
        pad_buf = np.zeros((side * side, 3), dtype=np.uint8)
        pad_buf[:n] = vis_pixels
        pad_buf[n:] = vis_pixels[0]
        sq_im = Image.fromarray(pad_buf.reshape(side, side, 3), mode="RGB")
        q_im = sq_im.quantize(colors=max_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        q_vis = sanitize_rgb_array(np.asarray(q_im.convert("RGB"), dtype=np.uint8).reshape(-1, 3)[:n][None, :, :])[0]
        out[vis, :3] = q_vis

    out[~vis, :3] = 0
    out = _dilate_rgb_bleed(out, radius_px=4)
    # Fill remaining far background with clean median foreground tone (still alpha=0)
    if np.any(vis):
        med = np.median(out[vis, :3], axis=0).astype(np.uint8)
        far_zero = (out[:, :, 3] == 0) & (out[:, :, :3].max(axis=2) == 0)
        out[far_zero, :3] = np.maximum(22, med)
    return Image.fromarray(out, mode="RGBA")


def build_weapon_rack_textures(brain_dir: pathlib.Path, out_dir: pathlib.Path) -> None:
    p1a = np.asarray(Image.open(brain_dir / PLATE_1A).convert("RGB"))
    art = np.zeros((256, 256, 3), dtype=np.uint8)
    # Left half: Limestone plinth, steel blade, patina bronze, stitched leather, oiled staff wood
    pack_tile_with_bleed(art, p1a, (0, 0, 508, 508), (0, 0, 128, 128), bleed_art=2, wrap_x=True)
    pack_tile_with_bleed(art, p1a, (0, 518, 508, 632), (0, 128, 128, 160), bleed_art=2, wrap_x=True)
    pack_tile_with_bleed(art, p1a, (0, 644, 508, 760), (0, 160, 128, 192), bleed_art=2, wrap_x=True)
    pack_tile_with_bleed(art, p1a, (0, 770, 508, 892), (0, 192, 128, 224), bleed_art=2, wrap_x=True)
    pack_tile_with_bleed(art, p1a, (0, 898, 508, 1024), (0, 224, 128, 256), bleed_art=2, wrap_x=True)
    # Right half: Walnut planks, scroll frieze, un-squished riveted brass strip (~4:1 slice), vertical walnut door panel
    pack_tile_with_bleed(art, p1a, (516, 0, 1024, 380), (128, 0, 256, 96), bleed_art=2, wrap_x=True)
    pack_tile_with_bleed(art, p1a, (516, 386, 1024, 468), (128, 96, 256, 128), bleed_art=2, wrap_x=True)
    pack_tile_with_bleed(art, p1a, (516, 473, 668, 507), (128, 128, 256, 160), bleed_art=2, wrap_x=True)
    pack_tile_with_bleed(art, p1a, (516, 526, 1024, 1024), (128, 160, 256, 256), bleed_art=2, wrap_x=False)
    _save_png_min(quantize_opaque_atlas(art, target_colors=46), out_dir / "dtd_weapon_rack.png")

    p1b = np.asarray(Image.open(brain_dir / PLATE_1B).convert("RGB"))
    cut = np.zeros((256, 256, 4), dtype=np.uint8)
    _place_cutout_sprite(cut, p1b, (68, 74, 450, 458), (0, 0, 128, 128), margin_px=6, snap_2x2=True)
    _place_cutout_sprite(cut, p1b, (690, 44, 845, 492), (128, 0, 256, 128), margin_px=6, snap_2x2=True)
    _place_cutout_sprite(cut, p1b, (415, 625, 610, 990), (0, 128, 128, 256), margin_px=6, snap_2x2=True)
    _save_png_min(finalize_cutout_rgba(cut, max_colors=42), out_dir / "dtd_weapon_rack_cutout.png")


def build_striking_post_textures(brain_dir: pathlib.Path, out_dir: pathlib.Path) -> None:
    p2a = np.asarray(Image.open(brain_dir / PLATE_2A).convert("RGB"))
    art = np.zeros((256, 256, 3), dtype=np.uint8)
    pack_tile_with_bleed(art, p2a, (0, 0, 508, 508), (0, 0, 128, 128), bleed_art=2, wrap_x=True)
    pack_tile_with_bleed(art, p2a, (516, 0, 1024, 508), (128, 0, 256, 128), bleed_art=2, wrap_x=True)
    pack_tile_with_bleed(art, p2a, (24, 528, 488, 992), (0, 128, 128, 256), bleed_art=2, circle_mask_bleed=0.0)
    pack_tile_with_bleed(art, p2a, (516, 516, 1024, 1024), (128, 128, 256, 256), bleed_art=2, wrap_x=True)
    _save_png_min(quantize_opaque_atlas(art, target_colors=44), out_dir / "dtd_striking_post.png")

    # Softly drooping 2x2 frayed hemp ends sampled from 2A BR hemp palette (warm natural straw, not thorns)
    cut_art = np.zeros((64, 64, 4), dtype=np.uint8)
    ol = (76, 56, 36, 255)
    dk = (114, 86, 52, 255)
    md = (158, 124, 78, 255)
    md2 = (188, 154, 100, 255)
    hi = (214, 182, 126, 255)
    wisps = [
        (6, 8, 1, [(5, 10), (9, 13), (12, 17), (10, 10), (14, 14), (7, 15)]),
        (38, 8, -1, [(5, 10), (9, 14), (11, 18), (10, 9), (13, 13), (7, 16)]),
        (6, 40, 1, [(6, 10), (10, 13), (12, 16), (8, 14), (13, 17), (6, 16)]),
        (38, 40, -1, [(5, 10), (9, 12), (12, 16), (8, 15), (13, 15), (7, 17)]),
    ]
    for ox, oy, sign, tips in wisps:
        bx = ox if sign > 0 else ox + 16
        for dy in range(5, 11):
            for dx in range(3):
                cut_art[oy + dy, bx + dx] = ol if dy in (5, 10) else (dk if dx == 0 else md)
        for tx, ty in tips:
            sx0, sy0 = bx + 1, oy + 7
            ex, ey = bx + (tx if sign > 0 else -tx), oy + ty
            steps = max(3, max(abs(ex - sx0), abs(ey - sy0)))
            for k in range(steps + 1):
                t = k / steps
                px = int(round(sx0 + (ex - sx0) * t))
                py = int(round(sy0 + (ey - sy0) * (t * t * 0.65 + t * 0.35)))
                if 1 <= px < 63 and 1 <= py < 63:
                    col = hi if k == steps else (md2 if t > 0.6 else (md if t > 0.3 else dk))
                    cut_art[py, px] = col
                    for dy2 in (-1, 1):
                        if cut_art[py + dy2, px, 3] == 0:
                            cut_art[py + dy2, px] = ol
    cut_128 = np.asarray(Image.fromarray(cut_art, mode="RGBA").resize((128, 128), Image.Resampling.NEAREST))
    _save_png_min(finalize_cutout_rgba(cut_128, max_colors=24), out_dir / "dtd_striking_post_cutout.png")


def build_noi_cong_dais_texture(brain_dir: pathlib.Path, out_dir: pathlib.Path) -> None:
    p3a = np.asarray(Image.open(brain_dir / PLATE_3A).convert("RGB"))
    art = np.zeros((256, 256, 3), dtype=np.uint8)
    # TL: weathered limestone pavers; TR: Song cloud-scroll relief frieze
    pack_tile_with_bleed(art, p3a, (0, 0, 508, 508), (0, 0, 128, 128), bleed_art=2, wrap_x=True)
    pack_tile_with_bleed(art, p3a, (516, 0, 1024, 508), (128, 0, 256, 128), bleed_art=2, wrap_x=True)
    # BL: tightly cropped spiral Bo Doan cushion + golden lotus rim trim
    pack_tile_with_bleed(art, p3a, (72, 544, 434, 902), (0, 128, 128, 224), bleed_art=2, circle_mask_bleed=0.465)
    pack_tile_with_bleed(art, p3a, (0, 938, 508, 1024), (0, 224, 128, 256), bleed_art=2, wrap_x=True)
    # BR: patina bronze censer body + tight ash ember circle (inside dark rim) + incense wood
    pack_tile_with_bleed(art, p3a, (516, 516, 892, 1024), (128, 128, 224, 256), bleed_art=2, wrap_x=True)
    pack_tile_with_bleed(art, p3a, (922, 536, 998, 612), (224, 128, 256, 160), bleed_art=2, circle_mask_bleed=0.46)
    pack_tile_with_bleed(art, p3a, (898, 642, 1024, 1024), (224, 160, 256, 256), bleed_art=2, wrap_x=True)
    _save_png_min(quantize_opaque_atlas(art, target_colors=46), out_dir / "dtd_noi_cong_dais.png")


def build_doc_sach_desk_texture(brain_dir: pathlib.Path, out_dir: pathlib.Path) -> None:
    p4a = np.asarray(Image.open(brain_dir / PLATE_4A).convert("RGB"))
    # Clean 2D painted jade paperweights off the shanshui parchment header using pure cream sky rows.
    p4a_clean = p4a.copy()
    sky_patch = np.tile(p4a[150:158, 588:944], (8, 1, 1))
    p4a_clean[84:142, 588:944] = sky_patch[:58]
    art = np.zeros((256, 256, 3), dtype=np.uint8)
    # TL: rosewood planks + carved cloud-fretwork desk apron
    pack_tile_with_bleed(art, p4a_clean, (0, 0, 508, 410), (0, 0, 128, 100), bleed_art=2, wrap_x=True)
    pack_tile_with_bleed(art, p4a_clean, (0, 412, 508, 506), (0, 100, 128, 128), bleed_art=2, wrap_x=True)
    # TR: pure shanshui ink-wash scroll parchment interior (0 duplicate wooden borders or 2D paperweights)
    pack_tile_with_bleed(art, p4a_clean, (564, 58, 972, 454), (128, 0, 256, 128), bleed_art=2, wrap_x=False)
    # BL: celadon glaze, dark slate inkstone, indigo/tan stitched covers, plus ivory paper page edges
    pack_tile_with_bleed(art, p4a_clean, (0, 516, 246, 760), (0, 128, 64, 192), bleed_art=2, wrap_x=False)
    pack_tile_with_bleed(art, p4a_clean, (256, 516, 508, 760), (64, 128, 128, 192), bleed_art=2, wrap_x=False)
    pack_tile_with_bleed(art, p4a_clean, (18, 784, 224, 994), (0, 192, 64, 240), bleed_art=2, wrap_x=False)
    pack_tile_with_bleed(art, p4a_clean, (274, 784, 480, 994), (64, 192, 128, 240), bleed_art=2, wrap_x=False)
    pack_tile_with_bleed(art, p4a_clean, (46, 1005, 206, 1014), (0, 240, 128, 256), bleed_art=1, wrap_x=True)
    # BR: warm amber-gold flame glow swatch + bamboo brush shaft
    pack_tile_with_bleed(art, p4a_clean, (550, 610, 864, 936), (128, 128, 224, 256), bleed_art=2, wrap_x=False)
    pack_tile_with_bleed(art, p4a_clean, (898, 516, 1024, 1024), (224, 128, 256, 256), bleed_art=2, wrap_x=True)
    _save_png_min(quantize_opaque_atlas(art, target_colors=48), out_dir / "dtd_doc_sach_desk.png")


def build_nhan_nhi_textures(brain_dir: pathlib.Path, out_dir: pathlib.Path) -> None:
    p5a = np.asarray(Image.open(brain_dir / PLATE_5A).convert("RGB"))
    art = np.zeros((256, 256, 3), dtype=np.uint8)
    # TL: limestone pavers + lotus/cloud stone drum frieze
    pack_tile_with_bleed(art, p5a, (0, 0, 508, 382), (0, 0, 128, 96), bleed_art=2, wrap_x=True)
    pack_tile_with_bleed(art, p5a, (0, 388, 508, 508), (0, 96, 128, 128), bleed_art=2, wrap_x=True)
    # TR: dark walnut column grain + diamond/cloud lintel frieze
    pack_tile_with_bleed(art, p5a, (516, 0, 1024, 382), (128, 0, 256, 96), bleed_art=2, wrap_x=True)
    pack_tile_with_bleed(art, p5a, (516, 388, 1024, 508), (128, 96, 256, 128), bleed_art=2, wrap_x=True)
    # BL: curved grey cylindrical roof tiles + ridge cap
    pack_tile_with_bleed(art, p5a, (0, 516, 508, 1024), (0, 128, 128, 256), bleed_art=2, wrap_x=True)
    # BR: patina bronze wind-chime bell surface + crimson silk cord/tassels
    pack_tile_with_bleed(art, p5a, (516, 516, 1024, 882), (128, 128, 256, 222), bleed_art=2, wrap_x=True)
    pack_tile_with_bleed(art, p5a, (516, 888, 1024, 1024), (128, 222, 256, 256), bleed_art=2, wrap_x=True)
    _save_png_min(quantize_opaque_atlas(art, target_colors=48), out_dir / "dtd_nhan_nhi_frame.png")

    p5b = np.asarray(Image.open(brain_dir / PLATE_5B).convert("RGB"))
    cut = np.zeros((256, 256, 4), dtype=np.uint8)
    _place_cutout_sprite(cut, p5b, (252, 66, 396, 544), (0, 0, 128, 128), margin_px=6, snap_2x2=True)
    _place_cutout_sprite(cut, p5b, (574, 66, 784, 542), (128, 0, 256, 128), margin_px=6, snap_2x2=True)
    _place_cutout_sprite(cut, p5b, (244, 598, 778, 954), (0, 128, 256, 256), margin_px=6, snap_2x2=True)
    _save_png_min(finalize_cutout_rgba(cut, max_colors=44), out_dir / "dtd_nhan_nhi_cutout.png")


def verify_staged_textures(out_dir: pathlib.Path) -> Dict[str, Dict[str, object]]:
    expected = {
        "dtd_weapon_rack.png": ((512, 512), "RGB", 64, 0.65),
        "dtd_weapon_rack_cutout.png": ((256, 256), "RGBA", 48, 0.50),
        "dtd_striking_post.png": ((512, 512), "RGB", 64, 0.65),
        "dtd_striking_post_cutout.png": ((128, 128), "RGBA", 48, 0.50),
        "dtd_noi_cong_dais.png": ((512, 512), "RGB", 64, 0.65),
        "dtd_doc_sach_desk.png": ((512, 512), "RGB", 64, 0.65),
        "dtd_nhan_nhi_frame.png": ((512, 512), "RGB", 64, 0.65),
        "dtd_nhan_nhi_cutout.png": ((256, 256), "RGBA", 48, 0.50),
    }
    reports: Dict[str, Dict[str, object]] = {}
    failures: List[str] = []
    for fname, (exp_sz, exp_mode, max_c, min_eq0) in expected.items():
        fpath = out_dir / fname
        im = Image.open(fpath)
        arr = np.asarray(im)
        st = compute_pixel_art_stats(arr)
        min_rgb = int(arr[:, :, :3][arr[:, :, 3] > 0].min()) if exp_mode == "RGBA" else int(arr[:, :, :3].min())
        errs: List[str] = []
        if im.size != exp_sz:
            errs.append(f"size {im.size}!={exp_sz}")
        if im.mode != exp_mode:
            errs.append(f"mode {im.mode}!={exp_mode}")
        if st["uniqueColors"] > max_c:
            errs.append(f"colors {st['uniqueColors']}>{max_c}")
        if st["pureBlackPixels"] > 0 or min_rgb < 20:
            errs.append(f"min_rgb={min_rgb},black={st['pureBlackPixels']}")
        if st["magentaPixels"] > 0:
            errs.append(f"magenta={st['magentaPixels']}")
        if st["semiAlphaPixels"] > 0:
            errs.append(f"semiAlpha={st['semiAlphaPixels']}")
        if exp_mode == "RGBA" and st["cornerAlpha"] != 0:
            errs.append(f"cornerAlpha={st['cornerAlpha']}")
        if st["eq0Fg"] < min_eq0:
            errs.append(f"eq0Fg={st['eq0Fg']}<{min_eq0}")
        st["minRgb"] = min_rgb
        st["size"] = list(im.size)
        st["mode"] = im.mode
        st["failures"] = errs
        reports[fname] = st
        if errs:
            failures.append(f"{fname}: {errs}")
        print(
            f"  [{'PASS' if not errs else 'FAIL'}] {fname:30s} {im.size[0]}x{im.size[1]} {im.mode:4s} "
            f"colors={st['uniqueColors']:3d} eq0={st['eq0Fg']:.3f} minRGB={min_rgb:2d} "
            f"semi={st['semiAlphaPixels']} cornerA={st['cornerAlpha']} luma={st['fgLuma']:.1f} {errs}"
        )
    if failures:
        raise RuntimeError("Tier-1 texture checks failed:\n  " + "\n  ".join(failures))
    _print_cutout_bboxes(out_dir)
    return reports


def _print_cutout_bboxes(out_dir: pathlib.Path) -> None:
    quads = {
        "dtd_weapon_rack_cutout.png": [("fretwork", 0, 0, 128, 128), ("jade_amulet", 128, 0, 256, 128), ("spear_tassel", 0, 128, 128, 256)],
        "dtd_striking_post_cutout.png": [("tl", 0, 0, 64, 64), ("tr", 64, 0, 128, 64), ("bl", 0, 64, 64, 128), ("br", 64, 64, 128, 128)],
        "dtd_nhan_nhi_cutout.png": [("jade_plaque", 0, 0, 128, 128), ("mystic_knot", 128, 0, 256, 128), ("spandrel", 0, 128, 256, 256)],
    }
    for fname, boxes in quads.items():
        arr = np.asarray(Image.open(out_dir / fname))
        alpha = arr[:, :, 3] > 0
        line = [f"{fname}:"]
        for label, x0, y0, x1, y1 in boxes:
            ys, xs = np.nonzero(alpha[y0:y1, x0:x1])
            if len(xs) > 0:
                line.append(f"{label}=({x0+int(xs.min())},{y0+int(ys.min())},{x0+int(xs.max())+1},{y0+int(ys.max())+1})")
        print("  [cutout-bbox]", " ".join(line))


def _inspect_glb_bounds(glb_path: pathlib.Path) -> Tuple[List[float], List[float], int, List[object], List[object], object]:
    raw = glb_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    g = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    accs, mins, maxs, tris = g.get("accessors", []), [1e9, 1e9, 1e9], [-1e9, -1e9, -1e9], 0
    for mesh in g.get("meshes", []):
        for prim in mesh.get("primitives", []):
            pa = accs[prim["attributes"]["POSITION"]]
            for i in range(3):
                mins[i], maxs[i] = min(mins[i], pa["min"][i]), max(maxs[i], pa["max"][i])
            ia = prim.get("indices")
            tris += accs[ia]["count"] // 3 if ia is not None else pa["count"] // 3
    mats = [(m["name"], m.get("alphaMode", "OPAQUE"), m.get("doubleSided", False), bool(m.get("emissiveTexture"))) for m in g.get("materials", [])]
    smps = [(s.get("magFilter"), s.get("wrapS"), s.get("wrapT")) for s in g.get("samplers", [])]
    return mins, maxs, tris, mats, smps, g["nodes"][0]


def verify_staged_glbs(mesh_dir: pathlib.Path) -> None:
    specs = {
        "dtd_weapon_rack.glb": ((-0.76, 0.0, -0.32), (0.76, 2.20, 0.32)),
        "dtd_striking_post.glb": ((-0.34, 0.0, -0.34), (0.58, 1.80, 0.38)),
        "dtd_noi_cong_dais.glb": ((-0.96, 0.0, -0.96), (0.96, 0.56, 0.96)),
        "dtd_doc_sach_desk.glb": ((-0.74, 0.0, -0.82), (0.74, 0.90, 0.31)),
        "dtd_nhan_nhi_frame.glb": ((-1.28, 0.0, -0.32), (1.28, 2.74, 0.80)),
    }
    failures: List[str] = []
    for name, (lmin, lmax) in specs.items():
        p = mesh_dir / name
        res = audit_dtd_glb(p, min_tpm=12.0, max_tpm=65.0, min_eq0=0.50)
        mins, maxs, _, mats, smps, node = _inspect_glb_bounds(p)
        bmin, bmax, kb = [round(x, 4) for x in mins], [round(x, 4) for x in maxs], p.stat().st_size / 1024.0
        errs = list(res.get("failures", []))
        if not res["pass"]:
            errs.append("audit_dtd_glb_fail")
        if kb >= 150.0:
            errs.append(f"kb={kb:.1f}>=150")
        if not (42.0 <= float(res["medianTpm"]) <= 56.0):
            errs.append(f"medTpm={res['medianTpm']}")
        if abs(bmin[1]) > 0.001 or any(bmin[i] < lmin[i] - 0.001 or bmax[i] > lmax[i] + 0.001 for i in range(3)):
            errs.append(f"bounds:{bmin}..{bmax}")
        if node.get("translation") not in (None, [0, 0, 0], [0.0, 0.0, 0.0]):
            errs.append(f"nodeT={node.get('translation')}")
        if errs:
            failures.append(f"{name}: {errs}")
        print(f"  [{'PASS' if not errs else 'FAIL'}] {name:22s} {kb:5.1f}KB tris={res['tris']:4d} tpm={res['medianTpm']:5.2f} {bmin}..{bmax} mats={mats} smps={smps}")
    if failures:
        raise RuntimeError("Tier-2 GLB checks failed: " + "; ".join(failures))


def update_kit_manifest_preserving() -> None:
    mp = PUBLIC_KIT_DIR / "kit_manifest.json"
    m = json.loads(mp.read_text(encoding="utf-8"))
    tmap = {t["name"]: t for t in m.get("textures", []) if isinstance(t, dict) and "name" in t}
    mmap = {x["name"]: x for x in m.get("meshes", []) if isinstance(x, dict) and "name" in x}
    for p in sorted(PUBLIC_TEX_DIR.glob("*.png")):
        w, h = struct.unpack_from(">II", p.read_bytes()[:32], 16)
        mode = "RGBA" if p.read_bytes()[25] == 6 else "RGB"
        cat = "flora" if p.name.startswith(("dtd_azalea", "dtd_spring_", "dtd_tall_grass", "dtd_wildflower", "dtd_ws_grass", "flora_")) else "atlas"
        tmap[p.name] = {"name": p.name, "path": f"textures/{p.name}", "dims_px": [w, h], "mode": mode, "category": tmap.get(p.name, {}).get("category", cat), "file_kb": round(p.stat().st_size / 1024.0, 2), "reusable_12maps": True}
    for p in sorted(PUBLIC_MESH_DIR.glob("*.glb")):
        mins, maxs, tris, _, _, _ = _inspect_glb_bounds(p)
        mmap[p.name] = {"name": p.name, "path": f"meshes/{p.name}", "category": mmap.get(p.name, {}).get("category", "prop_or_flora"), "tris": tris, "dims_m": [round(maxs[i] - mins[i], 3) for i in range(3)], "minY": round(mins[1], 3), "file_kb": round(p.stat().st_size / 1024.0, 2), "reusable_12maps": True}
    m["textures"] = sorted(tmap.values(), key=lambda x: x["name"])
    m["meshes"] = sorted(mmap.values(), key=lambda x: x["name"])
    if isinstance(m.get("summary"), dict):
        s = m["summary"]
        s["texturesCount"], s["meshesCount"] = len(m["textures"]), len(m["meshes"])
        s["totalTris"] = sum(int(x.get("tris", 0)) for x in m["meshes"])
        s["totalMeshKB"] = round(sum(float(x.get("file_kb", 0.0)) for x in m["meshes"]), 2)
        s["totalTextureKB"] = round(sum(float(x.get("file_kb", 0.0)) for x in m["textures"]), 2)
        s["reusableMeshesCount"] = sum(1 for x in m["meshes"] if x.get("reusable_12maps"))
    mp.write_text(json.dumps(m, indent=2), encoding="utf-8")
    print(f"[kit_manifest] Updated textures={len(m['textures'])}, meshes={len(m['meshes'])}")


def main() -> None:
    ap = argparse.ArgumentParser(description="Build 18C pixel-snapped Du Tien Dao V2 prop textures.")
    ap.add_argument("--brain-dir", type=pathlib.Path, default=DEFAULT_BRAIN_DIR)
    ap.add_argument("--stage-dir", type=pathlib.Path, default=DEFAULT_STAGE_DIR)
    ap.add_argument("--stage-mesh-dir", type=pathlib.Path, default=DEFAULT_STAGE_MESH_DIR)
    ap.add_argument("--verify-glbs", action="store_true")
    ap.add_argument("--promote", action="store_true")
    args = ap.parse_args()
    if args.verify_glbs:
        verify_staged_glbs(args.stage_mesh_dir)
        return
    args.stage_dir.mkdir(parents=True, exist_ok=True)
    for fn in (build_weapon_rack_textures, build_striking_post_textures, build_noi_cong_dais_texture, build_doc_sach_desk_texture, build_nhan_nhi_textures):
        fn(args.brain_dir, args.stage_dir)
    verify_staged_textures(args.stage_dir)
    if args.promote:
        import shutil
        verify_staged_glbs(args.stage_mesh_dir)
        for p in sorted(args.stage_dir.glob("*.png")):
            assert p.name != "dtd_martial_props.png"
            shutil.copy2(p, PUBLIC_TEX_DIR / p.name)
        for p in sorted(args.stage_mesh_dir.glob("*.glb")):
            shutil.copy2(p, PUBLIC_MESH_DIR / p.name)
        update_kit_manifest_preserving()
        print(f"[promote] Promoted V2 textures & GLBs to {PUBLIC_KIT_DIR} (dtd_martial_props.png preserved)")


if __name__ == "__main__":
    main()
