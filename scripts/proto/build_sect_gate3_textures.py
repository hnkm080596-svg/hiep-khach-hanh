# -*- coding: utf-8 -*-
"""
18C Wandering Sword Pixel-Art Texture Packer for Shaolin & Wudang Sects (Gate 3).

Builds 11 harmonized 18C texture sheets inside:
  public/assets/ws3d/original_kits/core_song_ming/textures/
    - tl_amber_glazed_tiles.png (256x256 RGB, seamless)
    - tl_ochre_temple_wall.png (256x256 RGB, X-seamless)
    - tl_temple_flagstone.png (256x256 RGB, seamless)
    - tl_crimson_hall_atlas.png (512x512 RGB, 4 clean horizontal trim bands)
    - tl_mountain_dirt_grass.png (256x256 RGB, seamless)
    - vd_emerald_glazed_tiles.png (256x256 RGB, seamless)
    - vd_taoist_wall.png (256x256 RGB, X-seamless)
    - vd_courtyard_stone.png (256x256 RGB, seamless)
    - vd_sanctuary_atlas.png (512x512 RGB, 4 clean horizontal trim bands)
    - vd_taiji_medallion.png (512x512 RGBA, binary alpha + 4px RGB bleed)
    - cm_cloud_bank_layer.png (512x256 RGBA, stepped soft mist rim + X-seamless + 4px bleed)

Plus 4 panoramic north vista backdrops (1024x256 RGBA) inside:
  public/assets/ws3d/original_zones/{thieu_lam,foot_thieu_lam,vo_dang,foot_vo_dang}/north_vista_parallax.png

Reads bespoke 18C masters from:
  art-source/sect_18c_masters/
"""

from __future__ import annotations

from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image
from scipy import ndimage

REPO_ROOT = Path(__file__).resolve().parents[2]
MASTERS_DIR = REPO_ROOT / "art-source" / "sect_18c_masters"
TEX_OUT_DIR = (
    REPO_ROOT
    / "public"
    / "assets"
    / "ws3d"
    / "original_kits"
    / "core_song_ming"
    / "textures"
)
ZONES_ROOT_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "original_zones"


def _load_master_rgb(filename: str) -> np.ndarray:
    path = MASTERS_DIR / filename
    if not path.exists():
        raise FileNotFoundError(f"Missing 18C sect master texture: {path}")
    return np.asarray(Image.open(path).convert("RGB"), dtype=np.uint8)


def sanitize_rgb_array(arr: np.ndarray) -> np.ndarray:
    """Clamp RGB away from pure black (0,0,0) and magenta (#FF00FF)."""
    out = arr.astype(np.int32).copy()
    out = np.clip(out, 20, 244)
    mag = (out[:, :, 0] >= 225) & (out[:, :, 1] <= 35) & (out[:, :, 2] >= 225)
    out[mag, 1] = 52
    return out.astype(np.uint8)


def quantize_palette(arr: np.ndarray, num_colors: int = 24) -> np.ndarray:
    """Reduce RGB array to clean 18C palette using PIL median-cut (dither-free)."""
    pil = Image.fromarray(arr, "RGB")
    pal = pil.quantize(colors=num_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    return sanitize_rgb_array(np.asarray(pal.convert("RGB"), dtype=np.uint8))


def _quantize_masked(rgb_arr: np.ndarray, mask: np.ndarray, num_colors: int) -> np.ndarray:
    """Quantize strictly within foreground pixels so transparent margins do not skew colors."""
    out = rgb_arr.copy()
    if not np.any(mask):
        return out
    sub = rgb_arr[mask]
    n_col = max(2, min(num_colors, len(sub)))
    pal_src = Image.fromarray(sub.reshape(1, -1, 3), "RGB").quantize(
        colors=n_col, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE
    )
    q_sub = np.asarray(
        Image.fromarray(sub.reshape(1, -1, 3), "RGB")
        .quantize(palette=pal_src, dither=Image.Dither.NONE)
        .convert("RGB"),
        dtype=np.uint8,
    )
    out[mask] = sanitize_rgb_array(q_sub.reshape(1, -1, 3)).reshape(-1, 3)
    return out


def _edge_jump_ratio(arr: np.ndarray, axis: int) -> float:
    """Compute edge wrap difference relative to interior neighbor step along axis (0=Y, 1=X)."""
    f = arr.astype(np.float32)
    if axis == 1:
        d_in = float(np.abs(f[:, 1:, :] - f[:, :-1, :]).mean())
        d_edge = float(np.abs(f[:, 0, :] - f[:, -1, :]).mean())
    else:
        d_in = float(np.abs(f[1:, :, :] - f[:-1, :, :]).mean())
        d_edge = float(np.abs(f[0, :, :] - f[-1, :, :]).mean())
    return d_edge / max(1.0, d_in)


def _translational_overlap_blend(
    arr: np.ndarray,
    wrap_x: bool,
    wrap_y: bool,
    blend_px: int = 28,
    seam_thresh: float = 1.95,
) -> np.ndarray:
    """
    Eliminate hard wrap seams ONLY when raw edge jump exceeds seam_thresh, using true
    non-mirrored translational overlap (crop[-b:] smoothly crossfaded into crop[:b]).
    Already-seamless masters remain untouched with zero blur or tartan ghosting.
    """
    work = arr.astype(np.float32).copy()
    if wrap_x and _edge_jump_ratio(work, axis=1) > seam_thresh:
        w = work.shape[1]
        b = max(8, min(blend_px, w // 12))
        new_w = w - b
        res = work[:, :new_w, :].copy()
        for d in range(b):
            t = 0.5 * (1.0 - np.cos(np.pi * d / float(b)))
            res[:, d, :] = work[:, new_w + d, :] * (1.0 - t) + work[:, d, :] * t
        work = res
    if wrap_y and _edge_jump_ratio(work, axis=0) > seam_thresh:
        h = work.shape[0]
        b = max(8, min(blend_px, h // 12))
        new_h = h - b
        res = work[:new_h, :, :].copy()
        for d in range(b):
            t = 0.5 * (1.0 - np.cos(np.pi * d / float(b)))
            res[d, :, :] = work[new_h + d, :, :] * (1.0 - t) + work[d, :, :] * t
        work = res
    return np.clip(work, 0, 255).astype(np.uint8)


def snap_tile(
    arr: np.ndarray,
    out_w: int,
    out_h: int,
    *,
    colors: int = 24,
    wrap_x: bool = False,
    wrap_y: bool = False,
    blend_px: int = 28,
) -> np.ndarray:
    """Convert raw master image into crisp 2x2 pixel-snapped seamlessly-tiling RGB tile."""
    prepped = _translational_overlap_blend(arr, wrap_x=wrap_x, wrap_y=wrap_y, blend_px=blend_px)
    gw = max(8, out_w // 2)
    gh = max(8, out_h // 2)
    small = np.asarray(
        Image.fromarray(prepped, "RGB").resize((gw, gh), Image.Resampling.BOX),
        dtype=np.uint8,
    )
    q_small = quantize_palette(small, num_colors=colors)
    big = Image.fromarray(q_small, "RGB").resize((out_w, out_h), Image.Resampling.NEAREST)
    return np.asarray(big, dtype=np.uint8)


def _dilate_rgb_fill(rgb_f: np.ndarray, mask: np.ndarray, steps: int = 4) -> Tuple[np.ndarray, np.ndarray]:
    """Propagate interior foreground RGB outward into transparent margins for clean mip/filter bleed."""
    h, w = mask.shape
    out = rgb_f.copy()
    filled = mask.copy()
    for _ in range(steps):
        if np.all(filled):
            break
        acc = np.zeros_like(out)
        cnt = np.zeros((h, w), dtype=np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                ys0, ys1 = max(0, -dy), h - max(0, dy)
                xs0, xs1 = max(0, -dx), w - max(0, dx)
                yd0, yd1 = max(0, dy), h - max(0, -dy)
                xd0, xd1 = max(0, dx), w - max(0, -dx)
                m = filled[ys0:ys1, xs0:xs1]
                acc[yd0:yd1, xd0:xd1][m] += out[ys0:ys1, xs0:xs1][m]
                cnt[yd0:yd1, xd0:xd1][m] += 1.0
        upd = (~filled) & (cnt > 0)
        if not np.any(upd):
            break
        out[upd] = acc[upd] / cnt[upd, None]
        filled[upd] = True
    return out, filled


def _flood_border_mask(candidate_bg: np.ndarray) -> np.ndarray:
    """Flood-fill background strictly from all 4 outer image borders."""
    lbl, _ = ndimage.label(candidate_bg)
    border_ids = (
        set(np.unique(lbl[0, :]).tolist())
        | set(np.unique(lbl[-1, :]).tolist())
        | set(np.unique(lbl[:, 0]).tolist())
        | set(np.unique(lbl[:, -1]).tolist())
    )
    border_ids.discard(0)
    if not border_ids:
        return np.zeros_like(candidate_bg, dtype=bool)
    return np.isin(lbl, list(border_ids))


def build_trim_atlas_4_bands(
    master_filename: str,
    band_rows: List[Tuple[int, int]],
    colors_per_band: int = 15,
) -> Image.Image:
    """
    Pack a 512x512 RGB horizontal trim-band atlas with 4 cleanly separated bands
    at [0..0.25, 0.25..0.5, 0.5..0.75, 0.75..1.0], ensuring zero vertical bleed across seams.
    """
    src = _load_master_rgb(master_filename)
    atlas = np.zeros((512, 512, 3), dtype=np.uint8)
    for idx, (y0, y1) in enumerate(band_rows):
        band_crop = src[y0:y1, :, :]
        band_tile = snap_tile(
            band_crop,
            512,
            128,
            colors=colors_per_band,
            wrap_x=True,
            wrap_y=False,
            blend_px=28,
        )
        atlas[idx * 128 : (idx + 1) * 128, :, :] = band_tile
    return Image.fromarray(sanitize_rgb_array(atlas), "RGB")


def build_taiji_medallion() -> Image.Image:
    """
    Extract 512x512 RGBA vd_taiji_medallion.png:
      - Flood-fills strictly from outer borders against #202120 dark background
        so the dark Yin-Yang fish and inner dark eye remain 100% opaque.
      - Pixel-snaps onto 2x2 lattice (256x256 -> 512x512) with <= 36 clean colors.
      - Enforces strict binary 0/255 alpha, corner(0,0)==0, and 4px RGB bleed.
    """
    src = _load_master_rgb("vd_master_taiji_medallion.jpg")
    ri = src[:, :, 0].astype(np.int32)
    gi = src[:, :, 1].astype(np.int32)
    bi = src[:, :, 2].astype(np.int32)
    max_c = np.maximum(np.maximum(ri, gi), bi)
    min_c = np.minimum(np.minimum(ri, gi), bi)
    sat = max_c - min_c
    is_bg_cand = (max_c <= 52) & (sat <= 12)
    ext_bg = _flood_border_mask(is_bg_cand)

    confident_fg = (~ext_bg) & (max_c >= 58)
    decontam_rgb, _ = _dilate_rgb_fill(src.astype(np.float32), confident_fg, steps=6)

    gw, gh = 256, 256
    rgb_small = np.asarray(
        Image.fromarray(np.clip(decontam_rgb, 0, 255).astype(np.uint8), "RGB").resize(
            (gw, gh), Image.Resampling.BOX
        ),
        dtype=np.uint8,
    )
    fg_small = (
        np.asarray(
            Image.fromarray((~ext_bg).astype(np.uint8) * 255, "L").resize(
                (gw, gh), Image.Resampling.BOX
            ),
            dtype=np.uint8,
        )
        >= 128
    )

    yy, xx = np.mgrid[0:gh, 0:gw]
    in_core = ((xx - gw * 0.5) ** 2 + (yy - gh * 0.5) ** 2) <= (82.0 ** 2)
    fg_small = fg_small | in_core

    q_small = _quantize_masked(rgb_small, fg_small, num_colors=36)

    fg_big = np.repeat(np.repeat(fg_small, 2, axis=0), 2, axis=1)
    rgb_big = np.repeat(np.repeat(q_small, 2, axis=0), 2, axis=1)

    fg_big[:2, :] = False
    fg_big[-2:, :] = False
    fg_big[:, :2] = False
    fg_big[:, -2:] = False

    bleed_rgb, filled_bleed = _dilate_rgb_fill(rgb_big.astype(np.float32), fg_big, steps=4)
    rgba = np.zeros((512, 512, 4), dtype=np.uint8)
    rgba[filled_bleed, :3] = sanitize_rgb_array(np.clip(bleed_rgb, 20, 244).astype(np.uint8))[
        filled_bleed
    ]
    rgba[fg_big, :3] = rgb_big[fg_big]
    rgba[fg_big, 3] = 255
    return Image.fromarray(rgba, "RGBA")


def build_cloud_bank_layer() -> Image.Image:
    """
    Build 512x256 RGBA cm_cloud_bank_layer.png:
      - Flood-fills from outer borders against #141820 dark backdrop.
      - Decontaminates edge RGB away from dark navy before wrapping/resizing.
      - Applies true translational cosine X-overlap (b=120px) on alpha-weighted RGB + alpha
        so 3D cloud planes drift infinitely without any vertical seam or ghosting.
      - Pixel-snaps RGB onto 2x2 lattice (256x128 -> 512x256, eq0 >= 0.60) with toroidal
        stepped semi-transparent outer mist rim (alpha 0..255), corner(0,0)==0, and 4px bleed.
    """
    src = _load_master_rgb("cm_master_cloud_bank_layer.jpg")
    # Crop y=72..684 (612x1344); after 120px X-overlap width becomes 1224 -> exact 2:1 for 512x256.
    crop = src[72:684, :, :]
    ri = crop[:, :, 0].astype(np.int32)
    gi = crop[:, :, 1].astype(np.int32)
    bi = crop[:, :, 2].astype(np.int32)
    max_c = np.maximum(np.maximum(ri, gi), bi)
    is_bg_cand = (max_c <= 46) & (ri <= 34) & (gi <= 38) & (bi <= 48)
    ext_bg = _flood_border_mask(is_bg_cand)

    int_dark = is_bg_cand & (~ext_bg)
    if np.any(int_dark):
        lbl_int, n_int = ndimage.label(int_dark)
        if n_int > 0:
            counts = np.bincount(lbl_int.ravel())
            small_ids = np.where((counts > 0) & (counts <= 140))[0]
            small_ids = small_ids[small_ids != 0]
            if len(small_ids) > 0:
                ext_bg = ext_bg | np.isin(lbl_int, small_ids)

    confident_cloud = (~ext_bg) & (max_c >= 72)
    decontam_rgb, _ = _dilate_rgb_fill(crop.astype(np.float32), confident_cloud, steps=10)
    alpha_hi = (~ext_bg).astype(np.float32)

    b_cm = 120
    w_wrap = crop.shape[1] - b_cm
    wrap_rgb = decontam_rgb[:, :w_wrap, :].copy()
    wrap_a = alpha_hi[:, :w_wrap].copy()
    for d in range(b_cm):
        t = 0.5 * (1.0 - np.cos(np.pi * d / float(b_cm)))
        a0 = alpha_hi[:, w_wrap + d]
        a1 = alpha_hi[:, d]
        an = a0 * (1.0 - t) + a1 * t
        wrap_a[:, d] = an
        denom = np.maximum(1e-4, an)
        wrap_rgb[:, d, :] = (
            decontam_rgb[:, w_wrap + d, :] * (a0 * (1.0 - t))[:, None]
            + decontam_rgb[:, d, :] * (a1 * t)[:, None]
        ) / denom[:, None]
        both_bg = (a0 < 0.01) & (a1 < 0.01)
        wrap_rgb[both_bg, d, :] = decontam_rgb[both_bg, d, :]

    w_out, h_out = 512, 256
    rgb_256 = np.asarray(
        Image.fromarray(np.clip(wrap_rgb, 0, 255).astype(np.uint8), "RGB").resize(
            (w_out // 2, h_out // 2), Image.Resampling.BOX
        ),
        dtype=np.uint8,
    )
    fg_512 = (
        np.asarray(
            Image.fromarray(np.clip(wrap_a * 255.0, 0, 255).astype(np.uint8), "L").resize(
                (w_out, h_out), Image.Resampling.BOX
            ),
            dtype=np.uint8,
        )
        >= 120
    )
    fg_512[:2, :] = False
    fg_512[-2:, :] = False

    fg_pad = np.concatenate([fg_512[:, -32:], fg_512, fg_512[:, :32]], axis=1)
    dist_in = ndimage.distance_transform_edt(fg_pad)[:, 32:-32]

    alpha = np.zeros((h_out, w_out), dtype=np.uint8)
    alpha[(dist_in > 0.0) & (dist_in <= 1.25)] = 72
    alpha[(dist_in > 1.25) & (dist_in <= 2.35)] = 144
    alpha[(dist_in > 2.35) & (dist_in <= 3.55)] = 208
    alpha[dist_in > 3.55] = 255

    rgb_512 = np.repeat(np.repeat(rgb_256, 2, axis=0), 2, axis=1)
    luma = 0.299 * rgb_512[:, :, 0] + 0.587 * rgb_512[:, :, 1] + 0.114 * rgb_512[:, :, 2]
    soft_tail = (dist_in > 3.55) & (dist_in <= 6.2) & (luma < 172.0)
    alpha[soft_tail] = 224

    vis_mask = alpha > 0
    rgb_q = _quantize_masked(rgb_512, vis_mask, num_colors=32)
    # Toroidal X padding during 4px RGB bleed ensures seamless mip/bilinear wrap at x=0/511.
    pad_x = 8
    rgb_tor = np.concatenate([rgb_q[:, -pad_x:, :], rgb_q, rgb_q[:, :pad_x, :]], axis=1)
    vis_tor = np.concatenate([vis_mask[:, -pad_x:], vis_mask, vis_mask[:, :pad_x]], axis=1)
    bleed_tor, filled_tor = _dilate_rgb_fill(rgb_tor.astype(np.float32), vis_tor, steps=4)
    bleed_rgb = bleed_tor[:, pad_x:-pad_x, :]
    filled_bleed = filled_tor[:, pad_x:-pad_x]

    rgba = np.zeros((h_out, w_out, 4), dtype=np.uint8)
    rgba[filled_bleed, :3] = sanitize_rgb_array(np.clip(bleed_rgb, 20, 244).astype(np.uint8))[
        filled_bleed
    ]
    rgba[vis_mask, :3] = rgb_q[vis_mask]
    rgba[:, :, 3] = alpha
    rgba[0, 0] = [0, 0, 0, 0]
    rgba[0, -1] = [0, 0, 0, 0]
    return Image.fromarray(rgba, "RGBA")


def build_north_vista_parallax(
    master_filename: str,
    *,
    crop_y0: int,
    max_horizon_frac: float,
    min_br_low: float,
    min_bg_low: float,
    min_luma_low: float,
    soft_haze_feather: int = 0,
) -> Image.Image:
    """
    Build 1024x256 RGBA north_vista_parallax.png matching gia_hung/north_vista_parallax.png:
      - Flood-fills upper sky gradient strictly from y=0 down to mountain ridges & clouds
        without leaving opaque horizon shelves, without eating snow/clouds, and with 0
        enclosed transparent holes.
      - Applies 2px silhouette feather + sky-halo despill + 3px RGB bleed + [20..244] clamp.
    """
    src = _load_master_rgb(master_filename)
    cropped = src[crop_y0:, :, :].astype(np.float32)
    h, w, _ = cropped.shape

    sm = ndimage.uniform_filter(cropped, size=(3, 3, 1))
    r, g, b = sm[:, :, 0], sm[:, :, 1], sm[:, :, 2]
    luma = 0.299 * r + 0.587 * g + 0.114 * b
    br = b - r
    bg = b - g
    gr = g - r

    yy = np.arange(h)[:, None]
    upper_sky = (b >= 205.0) & (luma >= 175.0) & (br >= 22.0) & (gr >= 10.0) & (bg >= 5.0)
    horizon_sky = (
        (yy <= int(h * max_horizon_frac))
        & (b >= 218.0)
        & (luma >= min_luma_low)
        & (br >= min_br_low)
        & (gr >= 8.0)
        & (bg >= min_bg_low)
    )
    cand = upper_sky | horizon_sky

    lbl, _ = ndimage.label(cand)
    top_ids = np.unique(lbl[0, :])
    top_ids = top_ids[top_ids > 0]
    sky = np.isin(lbl, top_ids) if len(top_ids) > 0 else np.zeros((h, w), dtype=bool)

    fg_lbl, nfg = ndimage.label(~sky)
    if nfg > 0:
        cnts = np.bincount(fg_lbl.ravel())
        tiny = np.where((cnts > 0) & (cnts <= 120))[0]
        tiny = tiny[tiny != 0]
        if len(tiny) > 0:
            sky = sky | np.isin(fg_lbl, tiny)

    s_lbl, _ = ndimage.label(sky)
    s_top = np.unique(s_lbl[0, :])
    s_top = s_top[s_top > 0]
    sky = np.isin(s_lbl, s_top) if len(s_top) > 0 else sky

    alpha = np.where(sky, 0.0, 255.0).astype(np.float32)
    pad_s = np.pad(sky, 1, mode="constant", constant_values=False)
    ridge_1 = (~sky) & (
        pad_s[:-2, 1:-1] | pad_s[2:, 1:-1] | pad_s[1:-1, :-2] | pad_s[1:-1, 2:]
    )
    pad_r1 = np.pad(ridge_1, 1, mode="constant", constant_values=False)
    ridge_2 = (~sky) & (~ridge_1) & (
        pad_r1[:-2, 1:-1] | pad_r1[2:, 1:-1] | pad_r1[1:-1, :-2] | pad_r1[1:-1, 2:]
    )

    out_rgb = cropped.copy()
    fringe_sky = ridge_1 & (br >= 12.0) & (luma >= 195.0)
    out_rgb[fringe_sky] = (
        out_rgb[fringe_sky] * 0.50 + np.array([175.0, 184.0, 178.0], dtype=np.float32) * 0.50
    )
    alpha[ridge_1] = np.clip(255.0 - np.maximum(0.0, luma[ridge_1] - 195.0) * 2.5, 96.0, 210.0)
    alpha[ridge_2] = np.clip(255.0 - np.maximum(0.0, luma[ridge_2] - 215.0) * 1.8, 190.0, 255.0)

    if soft_haze_feather > 0:
        dist_sky = ndimage.distance_transform_edt(~sky)
        haze_ramp = (
            (~sky)
            & (dist_sky <= float(soft_haze_feather))
            & (luma >= 224.0)
            & (yy <= int(h * (max_horizon_frac + 0.06)))
        )
        t_h = np.clip(dist_sky / float(soft_haze_feather), 0.0, 1.0)
        alpha[haze_ramp] = np.minimum(alpha[haze_ramp], 255.0 * (t_h[haze_ramp] ** 1.1))

    solid_fg = alpha >= 160.0
    decontam_rgb, _ = _dilate_rgb_fill(out_rgb, solid_fg, steps=4)

    w_out, h_out = 1024, 256
    rgb_out = np.asarray(
        Image.fromarray(np.clip(decontam_rgb, 0, 255).astype(np.uint8), "RGB").resize(
            (w_out, h_out), Image.Resampling.LANCZOS
        ),
        dtype=np.uint8,
    ).copy()
    alpha_u8 = np.asarray(
        Image.fromarray(np.clip(alpha, 0, 255).astype(np.uint8), "L").resize(
            (w_out, h_out), Image.Resampling.LANCZOS
        ),
        dtype=np.uint8,
    ).copy()
    alpha_u8[0, :] = 0
    alpha_u8[-1, :] = 255

    # Close any disconnected low-alpha pockets inside mountains after LANCZOS downsampling.
    for thr, fill_a in ((24, 200), (12, 220), (8, 220)):
        a_lbl, _ = ndimage.label(alpha_u8 <= thr)
        a_top = np.unique(a_lbl[0, :])
        a_top = a_top[a_top > 0]
        bad_holes = (alpha_u8 <= thr) & (~np.isin(a_lbl, a_top))
        if np.any(bad_holes):
            alpha_u8[bad_holes] = np.maximum(alpha_u8[bad_holes], fill_a)

    rgb_clean = sanitize_rgb_array(rgb_out)
    vis = alpha_u8 > 0
    bleed_rgb, filled_bleed = _dilate_rgb_fill(rgb_clean.astype(np.float32), vis, steps=3)

    out_rgba = np.zeros((h_out, w_out, 4), dtype=np.uint8)
    out_rgba[filled_bleed, :3] = sanitize_rgb_array(np.clip(bleed_rgb, 0, 255).astype(np.uint8))[
        filled_bleed
    ]
    out_rgba[vis, :3] = rgb_clean[vis]
    out_rgba[:, :, 3] = alpha_u8
    out_rgba[0, :] = [0, 0, 0, 0]
    return Image.fromarray(out_rgba, "RGBA")


def _snap_fill_rect(
    arr: np.ndarray,
    x0: int,
    y0: int,
    x1: int,
    y1: int,
    color: Tuple[int, ...],
    snap: int = 2,
) -> None:
    """Fill a 2x2 pixel-snapped rectangle inside an RGB or RGBA uint8 array."""
    h, w = arr.shape[:2]
    sx0 = max(0, (int(x0) // snap) * snap)
    sy0 = max(0, (int(y0) // snap) * snap)
    sx1 = min(w, ((int(x1) + snap - 1) // snap) * snap)
    sy1 = min(h, ((int(y1) + snap - 1) // snap) * snap)
    if sx1 > sx0 and sy1 > sy0:
        arr[sy0:sy1, sx0:sx1] = color


def build_cm_camp_relay_textures() -> Dict[str, Image.Image]:
    """
    Build deterministic 2x2 pixel-snapped atlases for compact Dich Tram & Bandit Camp GLBs:
      - cm_camp_relay_surface.png  (256x256 RGB): hemp tent, horse coat/mane/saddle, bark, hewn wood, rope, lacquer, charcoal, iron
      - cm_camp_relay_cutouts.png  (256x128 RGBA): Dich Tram pennant banner (left) + campfire flame cutout (right), 4px bleed
      - cm_camp_relay_emissive.png (256x128 RGB): aligned flame emissive glow mask
    """
    surf = np.full((256, 256, 3), (78, 60, 44), dtype=np.uint8)

    # Top-Left (0..128, 0..128): Weathered hemp canvas panels (CM_UV_HEMP: [4..124]x[4..124])
    _snap_fill_rect(surf, 0, 0, 128, 128, (148, 134, 102))
    for px in range(0, 128, 32):
        _snap_fill_rect(surf, px, 0, px + 4, 128, (96, 84, 62))
        _snap_fill_rect(surf, px + 4, 4, px + 30, 124, (164, 150, 114))
        _snap_fill_rect(surf, px + 6, 8, px + 26, 120, (148, 134, 100))
        for sy in range(8, 120, 8):
            _snap_fill_rect(surf, px + 10, sy, px + 22, sy + 2, (132, 118, 88))
    _snap_fill_rect(surf, 0, 0, 128, 6, (96, 84, 62))
    _snap_fill_rect(surf, 0, 122, 128, 128, (96, 84, 62))

    # Top-Right Top (128..256, 0..64): Chestnut horse coat (CM_UV_COAT)
    _snap_fill_rect(surf, 128, 0, 256, 64, (118, 66, 38))
    for gy in range(2, 62, 8):
        _snap_fill_rect(surf, 130, gy, 254, gy + 4, (134, 78, 44))
        for gx in range(132 + (gy % 12), 248, 16):
            _snap_fill_rect(surf, gx, gy + 4, gx + 6, gy + 6, (96, 52, 28))

    # Top-Right Mid (128..256, 64..96): Dark mane/tail/hoof hair (CM_UV_MANE)
    _snap_fill_rect(surf, 128, 64, 256, 96, (42, 36, 34))
    for gx in range(130, 254, 8):
        _snap_fill_rect(surf, gx, 66, gx + 4, 94, (58, 48, 44))

    # Top-Right Bottom (128..256, 96..128): Crimson/gold Song-Ming leather saddle (CM_UV_SADDLE)
    _snap_fill_rect(surf, 128, 96, 256, 128, (132, 42, 34))
    _snap_fill_rect(surf, 130, 98, 254, 102, (196, 156, 62))
    _snap_fill_rect(surf, 130, 122, 254, 126, (196, 156, 62))
    for gx in range(134, 250, 16):
        _snap_fill_rect(surf, gx, 108, gx + 4, 114, (164, 58, 42))

    # Bottom-Left Top (0..128, 128..208): Palisade log bark (CM_UV_LOG_BARK)
    _snap_fill_rect(surf, 0, 128, 128, 208, (86, 60, 40))
    for gx in range(0, 128, 12):
        _snap_fill_rect(surf, gx, 128, gx + 4, 208, (64, 44, 30))
        _snap_fill_rect(surf, gx + 6, 132, gx + 10, 204, (108, 76, 50))
        _snap_fill_rect(surf, gx + 4, 148, gx + 6, 174, (54, 36, 26))

    # Bottom-Left Mid (0..128, 208..232): Hewn palisade tip timber (CM_UV_HEWN)
    _snap_fill_rect(surf, 0, 208, 128, 232, (168, 134, 86))
    for gx in range(4, 124, 16):
        _snap_fill_rect(surf, gx, 212, gx + 8, 228, (186, 152, 100))

    # Bottom-Left Bottom (0..128, 232..256): Hemp rope binding (CM_UV_ROPE)
    _snap_fill_rect(surf, 0, 232, 128, 256, (152, 126, 78))
    for gx in range(0, 128, 8):
        _snap_fill_rect(surf, gx, 234, gx + 4, 244, (184, 154, 98))
        _snap_fill_rect(surf, gx + 4, 244, gx + 8, 254, (118, 94, 56))

    # Bottom-Right Top (128..256, 128..184): Red-lacquer carriage wood (CM_UV_LACQ)
    _snap_fill_rect(surf, 128, 128, 256, 184, (124, 42, 34))
    _snap_fill_rect(surf, 130, 132, 254, 136, (186, 148, 62))
    _snap_fill_rect(surf, 130, 174, 254, 178, (186, 148, 62))
    for gy in range(140, 172, 8):
        _snap_fill_rect(surf, 132, gy, 252, gy + 4, (146, 52, 42))

    # Bottom-Right Mid (128..256, 184..224): Charred logs & glowing embers (CM_UV_CHARRED)
    _snap_fill_rect(surf, 128, 184, 256, 224, (44, 34, 30))
    for gx in range(134, 248, 20):
        _snap_fill_rect(surf, gx, 192, gx + 8, 200, (196, 86, 32))
        _snap_fill_rect(surf, gx + 8, 208, gx + 14, 214, (226, 132, 44))

    # Bottom-Right Bottom (128..256, 224..256): Forged wheel rim iron (CM_UV_IRON)
    _snap_fill_rect(surf, 128, 224, 256, 256, (62, 68, 76))
    for gx in range(132, 250, 16):
        _snap_fill_rect(surf, gx, 232, gx + 8, 246, (88, 96, 108))

    surf = sanitize_rgb_array(surf)

    # Cutout RGBA sheet (256x128): Left = Relay Banner [22..106]x[4..124], Right = Campfire Flame [138..246]x[4..124]
    cut_art = np.zeros((128, 256, 4), dtype=np.uint8)
    # Top banner wooden crossbar
    _snap_fill_rect(cut_art, 22, 6, 104, 12, (62, 42, 28, 255))
    # Swallowtail banner crimson body + gold trim (solid interior, pointed notch bottom)
    for y in range(12, 120, 2):
        # y=96..120 cuts central inverted V notch
        if y < 96:
            _snap_fill_rect(cut_art, 28, y, 98, y + 2, (164, 42, 34, 255))
            _snap_fill_rect(cut_art, 28, y, 32, y + 2, (206, 162, 58, 255))
            _snap_fill_rect(cut_art, 94, y, 98, y + 2, (206, 162, 58, 255))
            if (y // 2) % 6 == 0:
                _snap_fill_rect(cut_art, 34, y, 92, y + 2, (132, 34, 28, 255))
        else:
            inset = (y - 96) + 2
            left_x1 = max(32, 62 - inset)
            right_x0 = min(94, 64 + inset)
            if left_x1 > 28:
                _snap_fill_rect(cut_art, 28, y, left_x1, y + 2, (164, 42, 34, 255))
                _snap_fill_rect(cut_art, 28, y, 32, y + 2, (206, 162, 58, 255))
                _snap_fill_rect(cut_art, max(28, left_x1 - 4), y, left_x1, y + 2, (206, 162, 58, 255))
            if 98 > right_x0:
                _snap_fill_rect(cut_art, right_x0, y, 98, y + 2, (164, 42, 34, 255))
                _snap_fill_rect(cut_art, 94, y, 98, y + 2, (206, 162, 58, 255))
                _snap_fill_rect(cut_art, right_x0, y, min(98, right_x0 + 4), y + 2, (206, 162, 58, 255))
    # Stylized Song-Ming seal medallion on banner center
    _snap_fill_rect(cut_art, 52, 34, 74, 78, (206, 162, 58, 255))
    _snap_fill_rect(cut_art, 56, 38, 70, 74, (148, 38, 30, 255))
    _snap_fill_rect(cut_art, 58, 42, 68, 50, (206, 162, 58, 255))
    _snap_fill_rect(cut_art, 60, 44, 66, 48, (148, 38, 30, 255))
    _snap_fill_rect(cut_art, 58, 54, 68, 58, (206, 162, 58, 255))
    _snap_fill_rect(cut_art, 60, 52, 66, 68, (206, 162, 58, 255))
    _snap_fill_rect(cut_art, 58, 66, 62, 70, (206, 162, 58, 255))
    _snap_fill_rect(cut_art, 64, 66, 68, 70, (206, 162, 58, 255))

    # Campfire layered flame on right side (x in 156..230, y in 18..124)
    flame_outer = (158, 50, 26, 255)
    flame_mid = (224, 118, 34, 255)
    flame_core = (242, 204, 104, 255)
    for y in range(20, 124, 2):
        t = (y - 20) / 104.0
        half_w = int(round(6 + 30 * (t ** 0.72)))
        if 48 <= y <= 76:
            half_w += 6
        _snap_fill_rect(cut_art, 192 - half_w, y, 192 + half_w, y + 2, flame_outer)
        if y >= 42:
            mw = max(4, int(half_w * 0.72))
            _snap_fill_rect(cut_art, 192 - mw, y, 192 + mw, y + 2, flame_mid)
        if y >= 68:
            cw = max(2, int(half_w * 0.44))
            _snap_fill_rect(cut_art, 192 - cw, y, 192 + cw, y + 2, flame_core)
    # 2x2 pixel embers above flame
    for ex, ey in ((170, 26), (182, 14), (194, 8), (208, 22)):
        _snap_fill_rect(cut_art, ex, ey, ex + 2, ey + 2, flame_mid[:3] + (255,))

    # Build aligned emissive sheet (flame glow only; dark elsewhere)
    emis = np.zeros((128, 256, 3), dtype=np.uint8)
    flame_mask = cut_art[:, 128:, 3] == 255
    emis[:, 128:][flame_mask] = cut_art[:, 128:, :3][flame_mask]

    # 4px RGB bleed around binary alpha cutouts so mip/linear edges never sample black
    fg = cut_art[:, :, 3] == 255
    cur = fg.copy()
    rgb = sanitize_rgb_array(cut_art[:, :, :3])
    cut_art[:, :, :3] = rgb
    for _ in range(4):
        src = rgb.copy()
        next_cur = cur.copy()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sh_y0, sh_y1 = max(0, dy), 128 + min(0, dy)
            sr_y0, sr_y1 = max(0, -dy), 128 + min(0, -dy)
            sh_x0, sh_x1 = max(0, dx), 256 + min(0, dx)
            sr_x0, sr_x1 = max(0, -dx), 256 + min(0, -dx)
            fill = (~next_cur[sh_y0:sh_y1, sh_x0:sh_x1]) & cur[sr_y0:sr_y1, sr_x0:sr_x1]
            rgb[sh_y0:sh_y1, sh_x0:sh_x1][fill] = src[sr_y0:sr_y1, sr_x0:sr_x1][fill]
            next_cur[sh_y0:sh_y1, sh_x0:sh_x1] |= fill
        cur = next_cur
    cut_art[:, :, :3] = rgb

    return {
        "cm_camp_relay_surface.png": Image.fromarray(surf, "RGB"),
        "cm_camp_relay_cutouts.png": Image.fromarray(cut_art, "RGBA"),
        "cm_camp_relay_emissive.png": Image.fromarray(emis, "RGB"),
    }


def build_all_sect_textures() -> Tuple[Dict[str, Image.Image], Dict[str, Image.Image]]:
    """Build all 11 core kit textures and 4 zone north_vista_parallax textures."""
    kit_outputs: Dict[str, Image.Image] = {
        "tl_amber_glazed_tiles.png": Image.fromarray(
            snap_tile(
                _load_master_rgb("tl_master_amber_glazed_tiles.jpg"),
                256,
                256,
                colors=24,
                wrap_x=True,
                wrap_y=True,
            ),
            "RGB",
        ),
        "tl_ochre_temple_wall.png": Image.fromarray(
            snap_tile(
                _load_master_rgb("tl_master_ochre_temple_wall.jpg"),
                256,
                256,
                colors=26,
                wrap_x=True,
                wrap_y=False,
            ),
            "RGB",
        ),
        "tl_temple_flagstone.png": Image.fromarray(
            snap_tile(
                _load_master_rgb("tl_master_temple_flagstone.jpg"),
                256,
                256,
                colors=24,
                wrap_x=True,
                wrap_y=True,
            ),
            "RGB",
        ),
        "tl_crimson_hall_atlas.png": build_trim_atlas_4_bands(
            "tl_master_crimson_hall_atlas.jpg",
            band_rows=[(0, 255), (257, 561), (562, 767), (769, 1024)],
            colors_per_band=15,
        ),
        "tl_mountain_dirt_grass.png": Image.fromarray(
            snap_tile(
                _load_master_rgb("tl_master_mountain_dirt_grass.jpg"),
                256,
                256,
                colors=24,
                wrap_x=True,
                wrap_y=True,
            ),
            "RGB",
        ),
        "vd_emerald_glazed_tiles.png": Image.fromarray(
            snap_tile(
                _load_master_rgb("vd_master_emerald_glazed_tiles.jpg"),
                256,
                256,
                colors=24,
                wrap_x=True,
                wrap_y=True,
            ),
            "RGB",
        ),
        "vd_taoist_wall.png": Image.fromarray(
            snap_tile(
                _load_master_rgb("vd_master_taoist_wall.jpg"),
                256,
                256,
                colors=26,
                wrap_x=True,
                wrap_y=False,
            ),
            "RGB",
        ),
        "vd_courtyard_stone.png": Image.fromarray(
            snap_tile(
                _load_master_rgb("vd_master_courtyard_stone.jpg"),
                256,
                256,
                colors=24,
                wrap_x=True,
                wrap_y=True,
            ),
            "RGB",
        ),
        "vd_sanctuary_atlas.png": build_trim_atlas_4_bands(
            "vd_master_sanctuary_atlas.jpg",
            band_rows=[(0, 255), (257, 511), (512, 767), (769, 1024)],
            colors_per_band=15,
        ),
        "vd_taiji_medallion.png": build_taiji_medallion(),
        "cm_cloud_bank_layer.png": build_cloud_bank_layer(),
    }
    kit_outputs.update(build_cm_camp_relay_textures())

    zone_vistas: Dict[str, Image.Image] = {
        "thieu_lam": build_north_vista_parallax(
            "tl_master_north_vista_parallax.jpg",
            crop_y0=180,
            max_horizon_frac=0.32,
            min_br_low=16.0,
            min_bg_low=3.0,
            min_luma_low=206.0,
            soft_haze_feather=8,
        ),
        "foot_thieu_lam": build_north_vista_parallax(
            "foot_tl_master_north_vista_parallax.jpg",
            crop_y0=64,
            max_horizon_frac=0.38,
            min_br_low=18.5,
            min_bg_low=5.0,
            min_luma_low=208.0,
            soft_haze_feather=0,
        ),
        "vo_dang": build_north_vista_parallax(
            "vd_master_north_vista_parallax.jpg",
            crop_y0=136,
            max_horizon_frac=0.28,
            min_br_low=13.5,
            min_bg_low=2.0,
            min_luma_low=210.0,
            soft_haze_feather=22,
        ),
        "foot_vo_dang": build_north_vista_parallax(
            "foot_vd_master_north_vista_parallax.jpg",
            crop_y0=92,
            max_horizon_frac=0.34,
            min_br_low=20.0,
            min_bg_low=5.5,
            min_luma_low=208.0,
            soft_haze_feather=0,
        ),
    }
    return kit_outputs, zone_vistas


def main() -> None:
    TEX_OUT_DIR.mkdir(parents=True, exist_ok=True)
    kit_outputs, zone_vistas = build_all_sect_textures()

    for fname, img in kit_outputs.items():
        out_path = TEX_OUT_DIR / fname
        img.save(out_path, format="PNG", optimize=True)
        print(
            f"Wrote {out_path} ({img.size[0]}x{img.size[1]} {img.mode}, "
            f"{round(out_path.stat().st_size / 1024, 1)} KB)"
        )

    for zone_slug, img in zone_vistas.items():
        zone_dir = ZONES_ROOT_DIR / zone_slug
        zone_dir.mkdir(parents=True, exist_ok=True)
        out_path = zone_dir / "north_vista_parallax.png"
        img.save(out_path, format="PNG", optimize=True)
        print(
            f"Wrote {out_path} ({img.size[0]}x{img.size[1]} {img.mode}, "
            f"{round(out_path.stat().st_size / 1024, 1)} KB)"
        )


if __name__ == "__main__":
    main()
