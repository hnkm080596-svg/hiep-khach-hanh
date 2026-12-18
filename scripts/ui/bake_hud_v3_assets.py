#!/usr/bin/env python3
"""Bake modular @2x 3-slice HUD V3 ('Huyen Kim') assets and measured layout manifest.

Extracts all transparent RGBA UI plates strictly from the approved concept sheet
(hud_v3_components_atlas.png) using border BFS flood-fill, anti-aliased de-spill
feathering, seamless horizontal 3-slice track tiling, and measured socket rects.

Outputs:
  - public/assets/ui/wuxia-ui/hud-v3/*.png
  - src/ui/hud-v3-manifest.json
  - <artifact>/hud_v3_redesign/hud_v3_baked_contact_sheet.png
"""

from __future__ import annotations

import collections
import json
import shutil
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

REPO_ROOT = Path(__file__).resolve().parents[2]
REDESIGN_DIR = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\hud_v3_redesign"
)
ATLAS_PATH = REDESIGN_DIR / "hud_v3_components_atlas.png"
BAMBOO_PLATE_PATH = REDESIGN_DIR / "hud_v3_bamboo_vitals_plate.png"
BAMBOO_DEBUG_PATH = REDESIGN_DIR / "hud_v3_bamboo_measured_debug.png"
OUT_DIR = REPO_ROOT / "public/assets/ui/wuxia-ui/hud-v3"
MANIFEST_OUT = REPO_ROOT / "src/ui/hud-v3-manifest.json"
LEGACY_HUD_B_DIR = REPO_ROOT / "public/assets/ui/wuxia-ui/hud-b"


def load_rgb(path: Path) -> np.ndarray:
    if not path.exists():
        raise FileNotFoundError(f"Missing atlas plate: {path}")
    return np.asarray(Image.open(path).convert("RGB"), dtype=np.float32)


def sample_border_bg(rgb: np.ndarray) -> np.ndarray:
    top = rgb[0, :, :]
    bot = rgb[-1, :, :]
    left = rgb[:, 0, :]
    right = rgb[:, -1, :]
    return np.median(np.vstack([top, bot, left, right]), axis=0).astype(np.float32)


def border_bfs_key(
    crop_rgb: np.ndarray,
    bg_rgb: np.ndarray,
    tol: float = 16.0,
) -> Image.Image:
    """Extract foreground from flat charcoal bg via border BFS flood-fill + 1px de-spill."""
    h, w, _ = crop_rgb.shape
    pad = 2
    padded = np.pad(crop_rgb, ((pad, pad), (pad, pad), (0, 0)), mode="edge")
    padded[0, :, :] = bg_rgb
    padded[-1, :, :] = bg_rgb
    padded[:, 0, :] = bg_rgb
    padded[:, -1, :] = bg_rgb
    ph, pw, _ = padded.shape

    dist = np.linalg.norm(padded - bg_rgb[None, None, :], axis=2)
    walkable = dist <= tol

    ext = np.zeros((ph, pw), dtype=bool)
    queue: collections.deque[tuple[int, int]] = collections.deque()

    for x in range(pw):
        for y in (0, ph - 1):
            if walkable[y, x] and not ext[y, x]:
                ext[y, x] = True
                queue.append((y, x))
    for y in range(ph):
        for x in (0, pw - 1):
            if walkable[y, x] and not ext[y, x]:
                ext[y, x] = True
                queue.append((y, x))

    while queue:
        cy, cx = queue.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < ph and 0 <= nx < pw and walkable[ny, nx] and not ext[ny, nx]:
                ext[ny, nx] = True
                queue.append((ny, nx))

    ext_crop = ext[pad:-pad, pad:-pad]
    dist_crop = dist[pad:-pad, pad:-pad]

    ext_img = Image.fromarray((ext_crop.astype(np.uint8) * 255), mode="L")
    near_ext = np.asarray(ext_img.filter(ImageFilter.MaxFilter(3)), dtype=np.uint8) > 0
    fringe = (~ext_crop) & near_ext

    alpha = np.where(ext_crop, 0.0, 1.0).astype(np.float32)
    fringe_alpha = np.clip((dist_crop - tol * 0.5) / max(6.0, tol * 0.9), 0.08, 1.0)
    alpha = np.where(fringe, fringe_alpha, alpha)

    # Drop tiny disconnected exterior dust specks
    alpha_bin = alpha > 0.16
    alpha_img = Image.fromarray((alpha_bin.astype(np.uint8) * 255), mode="L")
    has_neighbor = np.asarray(alpha_img.filter(ImageFilter.MaxFilter(3)), dtype=np.uint8) > 0
    alpha_eroded = np.asarray(alpha_img.filter(ImageFilter.MinFilter(3)), dtype=np.uint8) > 0
    keep_core = Image.fromarray((alpha_eroded.astype(np.uint8) * 255), mode="L")
    near_core = np.asarray(keep_core.filter(ImageFilter.MaxFilter(5)), dtype=np.uint8) > 0
    dust = (~near_core) & (dist_crop < tol * 1.4) & has_neighbor
    alpha = np.where(dust, 0.0, alpha)

    # Unpremultiply semi-transparent edge fringe to remove dark halo
    out_rgb = crop_rgb.copy()
    semi = (alpha > 0.02) & (alpha < 0.94)
    if np.any(semi):
        a_safe = np.maximum(alpha[semi, None], 0.22)
        despill = (crop_rgb[semi] - bg_rgb[None, :] * (1.0 - a_safe)) / a_safe
        out_rgb[semi] = np.clip(despill, 0.0, 255.0)
    out_rgb[alpha <= 0.02] = 0.0

    rgba = np.dstack([out_rgb, alpha * 255.0])
    return Image.fromarray(np.clip(np.round(rgba), 0, 255).astype(np.uint8), mode="RGBA")


def vertical_top_bot_key(crop_rgb: np.ndarray, bg_rgb: np.ndarray, tol: float = 15.0) -> Image.Image:
    """Key a horizontal 3-slice middle strip cleanly from top & bottom edges ONLY (preserving left/right continuity)."""
    h, w, _ = crop_rgb.shape
    dist = np.linalg.norm(crop_rgb - bg_rgb[None, None, :], axis=2)
    walkable = dist <= tol
    ext = np.zeros((h, w), dtype=bool)
    queue: collections.deque[tuple[int, int]] = collections.deque()

    for x in range(w):
        for y in (0, h - 1):
            if walkable[y, x] and not ext[y, x]:
                ext[y, x] = True
                queue.append((y, x))

    while queue:
        cy, cx = queue.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and walkable[ny, nx] and not ext[ny, nx]:
                ext[ny, nx] = True
                queue.append((ny, nx))

    ext_img = Image.fromarray((ext.astype(np.uint8) * 255), mode="L")
    near_ext = np.asarray(ext_img.filter(ImageFilter.MaxFilter(3)), dtype=np.uint8) > 0
    fringe = (~ext) & near_ext
    alpha = np.where(ext, 0.0, 1.0).astype(np.float32)
    fringe_alpha = np.clip((dist - tol * 0.5) / max(6.0, tol * 0.9), 0.1, 1.0)
    alpha = np.where(fringe, fringe_alpha, alpha)

    out_rgb = crop_rgb.copy()
    semi = (alpha > 0.02) & (alpha < 0.94)
    if np.any(semi):
        a_safe = np.maximum(alpha[semi, None], 0.25)
        despill = (crop_rgb[semi] - bg_rgb[None, :] * (1.0 - a_safe)) / a_safe
        out_rgb[semi] = np.clip(despill, 0.0, 255.0)
    out_rgb[alpha <= 0.02] = 0.0

    rgba = np.dstack([out_rgb, alpha * 255.0])
    return Image.fromarray(np.clip(np.round(rgba), 0, 255).astype(np.uint8), mode="RGBA")


def make_seamless_mirror_tile(img: Image.Image) -> Image.Image:
    """Create a horizontally seamless tileable strip by mirror-pairing [img | flip_lr(img)]."""
    flipped = img.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    out = Image.new("RGBA", (img.width * 2, img.height), (0, 0, 0, 0))
    out.alpha_composite(img, (0, 0))
    out.alpha_composite(flipped, (img.width, 0))
    return out


def resample_and_sharpen(
    img: Image.Image,
    size: tuple[int, int] | None = None,
    sharpen: bool = True,
) -> Image.Image:
    work = img.convert("RGBA")
    if size is not None and work.size != size:
        work = work.resize(size, Image.Resampling.LANCZOS)
    if sharpen:
        r, g, b, a = work.split()
        rgb_sharp = Image.merge("RGB", (r, g, b)).filter(
            ImageFilter.UnsharpMask(radius=0.75, percent=60, threshold=2)
        )
        sr, sg, sb = rgb_sharp.split()
        work = Image.merge("RGBA", (sr, sg, sb, a))
    arr = np.asarray(work, dtype=np.uint8).copy()
    arr[arr[:, :, 3] == 0, :3] = 0
    return Image.fromarray(arr, mode="RGBA")


def save_png(img: Image.Image, fname: str) -> Path:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / fname
    img.save(out_path, format="PNG", optimize=True)
    return out_path


def extract_circular_medallion(
    rgb: np.ndarray,
    bg_rgb: np.ndarray,
    x0: int,
    y0: int,
    x1: int,
    y1: int,
    out_px: int = 64,
    tol: float = 17.0,
) -> Image.Image:
    crop = rgb[y0:y1, x0:x1].copy()
    ext = border_bfs_key(crop, bg_rgb, tol=tol)
    bbox = ext.getbbox()
    if bbox is not None:
        ext = ext.crop(bbox)
    side = max(ext.width, ext.height)
    sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    sq.alpha_composite(ext, ((side - ext.width) // 2, (side - ext.height) // 2))
    # Gentle outer circle feather so no corner stray pixel survives
    arr = np.asarray(sq, dtype=np.float32).copy()
    yy, xx = np.mgrid[0:side, 0:side]
    cx, cy = (side - 1) * 0.5, (side - 1) * 0.5
    rad = np.hypot(xx - cx, yy - cy)
    r_clip = side * 0.505
    mask = np.clip((r_clip - rad) / 1.1, 0.0, 1.0)
    arr[:, :, 3] = arr[:, :, 3] * mask
    clean = Image.fromarray(np.clip(np.round(arr), 0, 255).astype(np.uint8), mode="RGBA")
    return resample_and_sharpen(clean, (out_px, out_px))


def extract_bars_and_fills(rgb: np.ndarray, bg_rgb: np.ndarray) -> dict[str, Any]:
    # 1. Standard 3-slice horizontal bar from Row 1 MP bar (y=117..150, clean caps + clean dark track)
    # Trim top/bottom cleanly so top gold edge aligns at y=0 and bottom gold edge at y=H-1.
    std_y0, std_y1 = 117, 150
    std_h = std_y1 - std_y0  # 33px -> scale 2x cleanly to 48px high (@2x) for 24px 1x bar height
    target_std_h = 48
    scale_std = target_std_h / std_h

    # Left cap: x=68..96 (pointed gold finial through transition into flat horizontal rails)
    lcap_crop = rgb[std_y0:std_y1, 68:96].copy()
    # Replace baked azure fill inside left-cap interior with clean dark obsidian lacquer matching track
    lr, lg, lb = lcap_crop[:, :, 0], lcap_crop[:, :, 1], lcap_crop[:, :, 2]
    is_blue_fill = (lb > lr + 10.0) & (lb > 48.0)
    obsidian_bar = np.array([32.0, 33.0, 29.0], dtype=np.float32)
    lcap_crop[is_blue_fill] = obsidian_bar
    lcap_full = border_bfs_key(lcap_crop, bg_rgb, tol=16.0)
    # Restore any mistakenly keyed interior dark pixels near x=26..27 on right seam
    lcap_arr = np.asarray(lcap_full, dtype=np.uint8).copy()
    v_right = vertical_top_bot_key(lcap_crop, bg_rgb, tol=15.0)
    v_arr = np.asarray(v_right, dtype=np.uint8)
    lcap_arr[:, -6:, :] = v_arr[:, -6:, :]
    lcap_clean = Image.fromarray(lcap_arr, mode="RGBA")
    lcap_w = max(8, int(round(lcap_clean.width * scale_std)))
    save_png(resample_and_sharpen(lcap_clean, (lcap_w, target_std_h)), "bar-std-cap-left@2x.png")

    # Right cap: x=496..527
    rcap_crop = rgb[std_y0:std_y1, 496:528].copy()
    rcap_full = border_bfs_key(rcap_crop, bg_rgb, tol=16.0)
    rcap_arr = np.asarray(rcap_full, dtype=np.uint8).copy()
    vr_arr = np.asarray(vertical_top_bot_key(rcap_crop, bg_rgb, tol=15.0), dtype=np.uint8)
    rcap_arr[:, :4, :] = vr_arr[:, :4, :]
    rcap_clean = Image.fromarray(rcap_arr, mode="RGBA")
    rcap_w = max(8, int(round(rcap_clean.width * scale_std)))
    save_png(resample_and_sharpen(rcap_clean, (rcap_w, target_std_h)), "bar-std-cap-right@2x.png")

    # Middle empty track: clean obsidian rail segment x=452..492 (40px -> mirror tile 80px -> scale)
    mid_crop = rgb[std_y0:std_y1, 452:492].copy()
    mid_keyed = vertical_top_bot_key(mid_crop, bg_rgb, tol=15.0)
    mid_seamless = make_seamless_mirror_tile(mid_keyed)
    mid_w = max(16, int(round(mid_seamless.width * scale_std)))
    mid_final = resample_and_sharpen(mid_seamless, (mid_w, target_std_h), sharpen=False)
    save_png(mid_final, "bar-std-track-mid@2x.png")

    # Measure inner vertical opening of standard bar track (y=123..144 -> rows 6..26 inside 0..32)
    std_inset_top_pct = round((6.0 / std_h) * 100.0, 2)
    std_inset_bot_pct = round(((std_h - 27.0) / std_h) * 100.0, 2)

    # 2. Thin 3-slice Qi/Break bar from Row 2 BossQi (y=477..494, h=17px -> scale cleanly to 24px @2x)
    thin_y0, thin_y1 = 477, 494
    thin_h = thin_y1 - thin_y0  # 17px
    target_thin_h = 24
    scale_thin = target_thin_h / thin_h

    tl_crop = rgb[thin_y0:thin_y1, 369:390].copy()
    tl_full = border_bfs_key(tl_crop, bg_rgb, tol=16.0)
    tl_arr = np.asarray(tl_full, dtype=np.uint8).copy()
    tl_v = np.asarray(vertical_top_bot_key(tl_crop, bg_rgb, tol=15.0), dtype=np.uint8)
    tl_arr[:, -4:, :] = tl_v[:, -4:, :]
    tl_clean = Image.fromarray(tl_arr, mode="RGBA")
    tl_w = max(6, int(round(tl_clean.width * scale_thin)))
    save_png(resample_and_sharpen(tl_clean, (tl_w, target_thin_h)), "bar-thin-cap-left@2x.png")

    tr_crop = rgb[thin_y0:thin_y1, 978:999].copy()
    tr_full = border_bfs_key(tr_crop, bg_rgb, tol=16.0)
    tr_arr = np.asarray(tr_full, dtype=np.uint8).copy()
    tr_v = np.asarray(vertical_top_bot_key(tr_crop, bg_rgb, tol=15.0), dtype=np.uint8)
    tr_arr[:, :4, :] = tr_v[:, :4, :]
    tr_clean = Image.fromarray(tr_arr, mode="RGBA")
    tr_w = max(6, int(round(tr_clean.width * scale_thin)))
    save_png(resample_and_sharpen(tr_clean, (tr_w, target_thin_h)), "bar-thin-cap-right@2x.png")

    tmid_crop = rgb[thin_y0:thin_y1, 905:965].copy()
    tmid_keyed = vertical_top_bot_key(tmid_crop, bg_rgb, tol=15.0)
    tmid_seamless = make_seamless_mirror_tile(tmid_keyed)
    tmid_w = max(16, int(round(tmid_seamless.width * scale_thin)))
    save_png(resample_and_sharpen(tmid_seamless, (tmid_w, target_thin_h), sharpen=False), "bar-thin-track-mid@2x.png")

    thin_inset_top_pct = round((3.0 / thin_h) * 100.0, 2)
    thin_inset_bot_pct = round(((thin_h - 13.5) / thin_h) * 100.0, 2)

    # 3. Painted fill texture strips (seamless horizontal tiles from interior pixels)
    fill_specs = [
        ("fill-crimson@2x.png", (410, 437, 560, 463), (128, 34)),
        ("fill-azure@2x.png", (120, 123, 300, 143), (128, 34)),
        ("fill-amber@2x.png", (105, 165, 255, 184), (128, 34)),
        ("fill-gold-qi@2x.png", (420, 480, 610, 489), (128, 16)),
    ]
    for fname, (x0, y0, x1, y1), (fw, fh) in fill_specs:
        fcrop = Image.fromarray(np.clip(np.round(rgb[y0:y1, x0:x1]), 0, 255).astype(np.uint8), mode="RGB").convert("RGBA")
        fseamless = make_seamless_mirror_tile(fcrop)
        save_png(resample_and_sharpen(fseamless, (fw, fh), sharpen=False), fname)

    return {
        "std": {
            "heightPx2x": target_std_h,
            "capLeftW": lcap_w,
            "capRightW": rcap_w,
            "trackMidW": mid_w,
            "insetTopPct": std_inset_top_pct,
            "insetBottomPct": std_inset_bot_pct,
            "capOverlapInsetPx": 3,
        },
        "thin": {
            "heightPx2x": target_thin_h,
            "capLeftW": tl_w,
            "capRightW": tr_w,
            "trackMidW": tmid_w,
            "insetTopPct": thin_inset_top_pct,
            "insetBottomPct": thin_inset_bot_pct,
            "capOverlapInsetPx": 2,
        },
    }


def extract_medallions_and_boss(rgb: np.ndarray, bg_rgb: np.ndarray) -> None:
    med_specs = [
        ("medallion-buff-leaf@2x.png", 80, 203, 131, 256),
        ("medallion-buff-wine@2x.png", 137, 203, 188, 256),
        ("medallion-buff-xinfa@2x.png", 193, 203, 244, 256),
        ("medallion-buff-song@2x.png", 249, 203, 300, 256),
        ("medallion-buff-tea@2x.png", 305, 203, 357, 256),
        ("medallion-buff-shield@2x.png", 362, 203, 413, 256),
        ("medallion-debuff-poison@2x.png", 418, 203, 469, 256),
        ("medallion-debuff-injury@2x.png", 475, 203, 526, 256),
        ("boss-aura-1@2x.png", 596, 502, 644, 551),
        ("boss-aura-2@2x.png", 647, 502, 696, 551),
        ("boss-aura-3@2x.png", 699, 502, 748, 551),
    ]
    for fname, x0, y0, x1, y1 in med_specs:
        save_png(extract_circular_medallion(rgb, bg_rgb, x0, y0, x1, y1, out_px=64), fname)

    # Boss crimson diamond Nature Seal centered at (350, 449) with symmetrical L1 radius 34.8
    sx0, sy0, sx1, sy1 = 313, 412, 387, 486
    scrop = rgb[sy0:sy1, sx0:sx1].copy()
    yy, xx = np.mgrid[0 : scrop.shape[0], 0 : scrop.shape[1]]
    px_abs = xx + sx0
    py_abs = yy + sy0
    l1 = np.abs(px_abs - 350.0) + np.abs(py_abs - 449.0)
    # Trim right-side horizontal bar bleed cleanly along diamond L1 boundary
    scrop[l1 > 34.8] = bg_rgb
    seal_ext = border_bfs_key(scrop, bg_rgb, tol=16.0)
    sarr = np.asarray(seal_ext, dtype=np.float32).copy()
    mask_l1 = np.clip((35.2 - l1) / 1.1, 0.0, 1.0)
    sarr[:, :, 3] = sarr[:, :, 3] * mask_l1
    seal_clean = Image.fromarray(np.clip(np.round(sarr), 0, 255).astype(np.uint8), mode="RGBA")
    bbox = seal_clean.getbbox()
    assert bbox is not None
    seal_cropped = seal_clean.crop(bbox)
    side = max(seal_cropped.width, seal_cropped.height)
    sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    sq.alpha_composite(seal_cropped, ((side - seal_cropped.width) // 2, (side - seal_cropped.height) // 2))
    save_png(resample_and_sharpen(sq, (128, 128)), "boss-nature-seal@2x.png")


def extract_resource_ribbon(rgb: np.ndarray, bg_rgb: np.ndarray) -> dict[str, Any]:
    # Ribbon rails span y=308..381 (h=73px -> keep clean @2x scale h=96px)
    ry0, ry1 = 308, 381
    rh = ry1 - ry0  # 73px
    target_h = 96
    scale = target_h / rh

    # Left carved cloud cap x=310..384
    lc = rgb[ry0:ry1, 310:384].copy()
    lc_full = border_bfs_key(lc, bg_rgb, tol=16.0)
    lc_arr = np.asarray(lc_full, dtype=np.uint8).copy()
    lc_v = np.asarray(vertical_top_bot_key(lc, bg_rgb, tol=15.0), dtype=np.uint8)
    lc_arr[:, -6:, :] = lc_v[:, -6:, :]
    lc_clean = Image.fromarray(lc_arr, mode="RGBA")
    lc_w = max(16, int(round(lc_clean.width * scale)))
    save_png(resample_and_sharpen(lc_clean, (lc_w, target_h)), "ribbon-cap-left@2x.png")

    # Clean empty dark obsidian middle track x=385..510 (125px cleanly away from diamond divider at x=535)
    rmid = rgb[ry0:ry1, 385:510].copy()
    rmid_keyed = vertical_top_bot_key(rmid, bg_rgb, tol=15.0)
    rmid_seamless = make_seamless_mirror_tile(rmid_keyed)
    rmid_w = max(32, int(round(rmid_seamless.width * scale)))
    save_png(resample_and_sharpen(rmid_seamless, (rmid_w, target_h), sharpen=False), "ribbon-track-mid@2x.png")

    # Thin gold diamond divider strip from x=526..544 inside track interior y=318..371
    div_crop = rgb[318:371, 527:543].copy()
    div_bg = np.median(div_crop[:, :2, :], axis=(0, 1))
    div_ext = border_bfs_key(div_crop, div_bg, tol=14.0)
    save_png(resample_and_sharpen(div_ext, (20, 68)), "ribbon-divider@2x.png")

    # Right carved cloud cap x=978..1033 (start cleanly past the circular Shichen dial bezel)
    rc = rgb[ry0:ry1, 978:1033].copy()
    rc_full = border_bfs_key(rc, bg_rgb, tol=16.0)
    rc_arr = np.asarray(rc_full, dtype=np.uint8).copy()
    rc_v = np.asarray(vertical_top_bot_key(rc, bg_rgb, tol=15.0), dtype=np.uint8)
    rc_arr[:, :5, :] = rc_v[:, :5, :]
    rc_clean = Image.fromarray(rc_arr, mode="RGBA")
    rc_w = max(16, int(round(rc_clean.width * scale)))
    save_png(resample_and_sharpen(rc_clean, (rc_w, target_h)), "ribbon-cap-right@2x.png")

    # Shichen Sun & Moon Dial circular extract centered at (932.0, 344.5), outer radius ~46.5
    save_png(extract_circular_medallion(rgb, bg_rgb, 883, 296, 981, 394, out_px=128), "shichen-dial@2x.png")

    # Copy approved crystal pool orbs from hud-b if present so hud-v3 is completely self-contained
    for orb in ("pool-hoat-luc@2x.png", "pool-tinh-luc@2x.png", "pool-the-luc@2x.png"):
        src_orb = LEGACY_HUD_B_DIR / orb
        if src_orb.exists():
            OUT_DIR.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src_orb, OUT_DIR / orb)

    return {
        "heightPx2x": target_h,
        "capLeftW": lc_w,
        "capRightW": rc_w,
        "trackMidW": rmid_w,
        "insetTopPct": round(((317.0 - ry0) / rh) * 100.0, 2),
        "insetBottomPct": round(((ry1 - 372.0) / rh) * 100.0, 2),
    }


def synthesize_three_socket_left_tray(
    rgb: np.ndarray,
    lx0: int,
    lx1: int,
    tray_y0: int,
    tray_y1: int,
    _old_cxs: tuple[float, ...],
    new_cxs: tuple[float, ...],
    cy: float,
) -> np.ndarray:
    """Erase the 4 original sockets across the full tray interior and stamp 3 symmetrical socket rings."""
    lcrop = rgb[tray_y0:tray_y1, lx0:lx1].copy()
    h, w, _ = lcrop.shape
    yy, xx = np.mgrid[0:h, 0:w]
    px_abs = xx + lx0
    py_abs = yy + tray_y0

    # 1. Extract clean donor ring around s1 (276.0, 652.0) before erasing tray interior
    donor_cx, donor_cy = 276, int(round(cy))
    hw, hh_top, hh_bot = 38, 37, 40
    dy0, dy1 = donor_cy - hh_top, donor_cy + hh_bot + 1
    dx0, dx1 = donor_cx - hw, donor_cx + hw + 1
    ring_rgb = rgb[dy0:dy1, dx0:dx1].copy()
    ry, rx = np.mgrid[0 : ring_rgb.shape[0], 0 : ring_rgb.shape[1]]
    rdx = rx - hw
    rdy = ry - hh_top
    rrad = np.hypot(rdx, rdy)

    obsidian = np.array([25.0, 26.0, 24.0], dtype=np.float32)
    well_infill_w = np.clip((26.2 - rrad) / 1.2, 0.0, 1.0)
    ring_rgb = ring_rgb * (1.0 - well_infill_w[:, :, None]) + obsidian[None, None, :] * well_infill_w[:, :, None]

    # Outer alpha covers the carved gold bezel (r<=34.5) and subtle bottom drop shadow (dy<=+39)
    d_outer = np.hypot(rdx / 36.2, (rdy - 1.2) / 37.8)
    ring_alpha = np.clip((1.0 - d_outer) / 0.09, 0.0, 1.0)

    # 2. Build clean horizontal+vertical shaded obsidian-lacquer interior from 5 gap strips
    # Anchor strips in atlas coords: x=156, 236, 317, 398, 479 (each 5px wide, clean across y=612..692)
    anchors = (156, 236, 317, 398, 479)
    strip_profiles = np.stack(
        [rgb[tray_y0:tray_y1, (ax - 2) : (ax + 3)].mean(axis=1) for ax in anchors],
        axis=1,
    )  # shape (h, 5, 3)
    x_grid = np.arange(lx0, lx1, dtype=np.float32)
    synth_bg = np.zeros_like(lcrop)
    for c in range(3):
        for y_i in range(h):
            synth_bg[y_i, :, c] = np.interp(x_grid, anchors, strip_profiles[y_i, :, c])

    # Preserve matte lacquer micro-grain from clean mid gap [234..238] mirrored seamlessly
    grain_src = rgb[tray_y0:tray_y1, 234:238].copy() - strip_profiles[:, 1:2, :]
    grain_tile = np.concatenate([grain_src, grain_src[:, ::-1, :]], axis=1)
    tile_w = grain_tile.shape[1]
    grain_full = grain_tile[:, (np.arange(w) % tile_w), :]
    synth_bg = np.clip(synth_bg + grain_full, 0.0, 255.0)

    # Replace the entire interior rectangle (x=156..480, y=613..692) so zero old socket halos survive
    interior_x = np.clip((px_abs - 155.0) / 3.0, 0.0, 1.0) * np.clip((481.0 - px_abs) / 3.0, 0.0, 1.0)
    interior_y = np.clip((py_abs - 612.0) / 3.0, 0.0, 1.0) * np.clip((693.0 - py_abs) / 3.0, 0.0, 1.0)
    interior_mask = interior_x * interior_y
    lcrop = lcrop * (1.0 - interior_mask[:, :, None]) + synth_bg * interior_mask[:, :, None]

    # 3. Composite 3 symmetrical socket rings centered at new_cxs
    for ncx in new_cxs:
        tx_c = int(round(ncx)) - lx0
        ty_c = int(round(cy)) - tray_y0
        x_dst0, x_dst1 = tx_c - hw, tx_c + hw + 1
        y_dst0, y_dst1 = ty_c - hh_top, ty_c + hh_bot + 1
        a = ring_alpha[:, :, None]
        lcrop[y_dst0:y_dst1, x_dst0:x_dst1] = (
            lcrop[y_dst0:y_dst1, x_dst0:x_dst1] * (1.0 - a) + ring_rgb * a
        )

    return lcrop


def extract_bottom_action_dock(rgb: np.ndarray, bg_rgb: np.ndarray) -> dict[str, Any]:
    # Row 3 Left Tray & Right QuickRack share identical height y=598..706 (h=108px)
    # Row 3 Center Diamonds span y=578..725 (h=147px), sharing exact midline y=651.5
    tray_y0, tray_y1 = 598, 706
    center_y0, center_y1 = 578, 725

    # Exact 2x scale preserving mutual 108 : 147 height alignment!
    scale = 2

    # 1. Left Wing: extract 4 circular utility medallions cleanly (96x96 each)
    util_defs = [
        ("util-rest-z@2x.png", "rest", 195.5, 652.0),
        ("util-chuthien@2x.png", "chuthien", 276.5, 652.0),
        ("util-auto-g@2x.png", "auto", 357.5, 652.0),
        ("util-mount-h@2x.png", "mount", 438.5, 652.0),
    ]
    for fname, _uid, cx, cy in util_defs:
        r_crop = 35
        x0 = int(round(cx)) - r_crop
        y0 = int(round(cy)) - r_crop
        save_png(extract_circular_medallion(rgb, bg_rgb, x0, y0, x0 + r_crop * 2, y0 + r_crop * 2, out_px=96), fname)

    # Synthesize 3 evenly-spaced symmetrical sockets centered around midpoint 317.0 (cx = 216, 317, 418)
    lx0, lx1 = 83, 520
    three_socket_defs = [
        ("rest", 216.0, 652.0),
        ("auto", 317.0, 652.0),
        ("mount", 418.0, 652.0),
    ]
    lcrop = synthesize_three_socket_left_tray(
        rgb,
        lx0,
        lx1,
        tray_y0,
        tray_y1,
        tuple(cx for _fn, _uid, cx, _cy in util_defs),
        tuple(cx for _uid, cx, _cy in three_socket_defs),
        652.0,
    )

    left_tray_rgba = border_bfs_key(lcrop, bg_rgb, tol=16.0)
    lbbox = left_tray_rgba.getbbox()
    assert lbbox is not None
    # Keep tight horizontal bounds while locking vertical 598..706 so midline matches center diamonds!
    left_tray_trimmed = left_tray_rgba.crop((lbbox[0], 0, lbbox[2], tray_y1 - tray_y0))
    lt_w = left_tray_trimmed.width * scale
    lt_h = left_tray_trimmed.height * scale
    save_png(resample_and_sharpen(left_tray_trimmed, (lt_w, lt_h)), "dock-left-tray@2x.png")

    left_origin_x = lx0 + lbbox[0]
    left_w_raw = lbbox[2] - lbbox[0]
    left_h_raw = tray_y1 - tray_y0
    util_sockets = [
        {
            "id": uid,
            "cxPct": round(((cx - left_origin_x) / left_w_raw) * 100.0, 2),
            "cyPct": round(((cy - tray_y0) / left_h_raw) * 100.0, 2),
            "diamWidthPct": round((67.0 / left_w_raw) * 100.0, 2),
            "diamHeightPct": round((67.0 / left_h_raw) * 100.0, 2),
        }
        for uid, cx, cy in three_socket_defs
    ]

    # 2. Center Equal-Sized Skill Diamonds (x=520..822, y=578..725)
    cx0, cx1 = 520, 822
    ccrop = rgb[center_y0:center_y1, cx0:cx1].copy()
    center_rgba = border_bfs_key(ccrop, bg_rgb, tol=16.0)
    cbbox = center_rgba.getbbox()
    assert cbbox is not None
    center_trimmed = center_rgba.crop((cbbox[0], 0, cbbox[2], center_y1 - center_y0))
    c_origin_x = cx0 + cbbox[0]
    c_w_raw = cbbox[2] - cbbox[0]
    c_h_raw = center_y1 - center_y0
    # Punch transparent rotated-diamond wells inside the gold filigree bezels (<= 49px alpha 0, feather 49..51.5px).
    c_arr = np.asarray(center_trimmed, dtype=np.float32).copy()
    yy, xx = np.mgrid[0 : center_trimmed.height, 0 : center_trimmed.width]
    for px_atlas, py_atlas in ((594.0, 651.2), (749.0, 651.5)):
        dist_l1 = np.abs(xx - (px_atlas - c_origin_x)) + np.abs(yy - (py_atlas - center_y0))
        keep_frac = np.clip((dist_l1 - 49.0) / 2.5, 0.0, 1.0)
        c_arr[:, :, 3] *= keep_frac
    center_punched = Image.fromarray(np.clip(c_arr, 0, 255).astype(np.uint8), mode="RGBA")
    dc_w = center_punched.width * scale
    dc_h = center_punched.height * scale
    save_png(resample_and_sharpen(center_punched, (dc_w, dc_h)), "dock-center-diamonds@2x.png")

    # Measured centers from atlas probe: Crimson (594, 651), Jade (749, 651.5), inner half-axis 53px
    diamond_slots = [
        {
            "id": "auto",
            "cxPct": round(((594.0 - c_origin_x) / c_w_raw) * 100.0, 2),
            "cyPct": round(((651.2 - center_y0) / c_h_raw) * 100.0, 2),
            "widthPct": round((106.0 / c_w_raw) * 100.0, 2),
            "heightPct": round((106.0 / c_h_raw) * 100.0, 2),
        },
        {
            "id": "agile",
            "cxPct": round(((749.0 - c_origin_x) / c_w_raw) * 100.0, 2),
            "cyPct": round(((651.5 - center_y0) / c_h_raw) * 100.0, 2),
            "widthPct": round((106.0 / c_w_raw) * 100.0, 2),
            "heightPct": round((106.0 / c_h_raw) * 100.0, 2),
        },
    ]

    # 3. Right Wing 4-Slot Quick-Item Rack (x=824..1260, y=598..706)
    rx0, rx1 = 824, 1260
    rcrop = rgb[tray_y0:tray_y1, rx0:rx1].copy()
    right_rgba = border_bfs_key(rcrop, bg_rgb, tol=16.0)
    rbbox = right_rgba.getbbox()
    assert rbbox is not None
    right_trimmed = right_rgba.crop((rbbox[0], 0, rbbox[2], tray_y1 - tray_y0))
    rt_w = right_trimmed.width * scale
    rt_h = right_trimmed.height * scale
    save_png(resample_and_sharpen(right_trimmed, (rt_w, rt_h)), "dock-right-quickrack@2x.png")

    r_origin_x = rx0 + rbbox[0]
    r_w_raw = rbbox[2] - rbbox[0]
    r_h_raw = tray_y1 - tray_y0
    # Measured outer gold square rects: (872..939), (953..1019), (1034..1100), (1115..1181), y=619..685
    # Inset by 5px inside gold border so painted item icons never cover the corner filigree!
    inset = 5.0
    rack_bounds = [(872, 939), (953, 1019), (1034, 1100), (1115, 1181)]
    quick_sockets = []
    for idx, (sx_a, sx_b) in enumerate(rack_bounds):
        sx = sx_a + inset
        sw = (sx_b - sx_a + 1) - 2.0 * inset
        sy = 619.0 + inset
        sh = (685.0 - 619.0 + 1.0) - 2.0 * inset
        quick_sockets.append(
            {
                "slotIndex": idx,
                "leftPct": round(((sx - r_origin_x) / r_w_raw) * 100.0, 2),
                "topPct": round(((sy - tray_y0) / r_h_raw) * 100.0, 2),
                "widthPct": round((sw / r_w_raw) * 100.0, 2),
                "heightPct": round((sh / r_h_raw) * 100.0, 2),
            }
        )

    return {
        "leftTray": {"w": lt_w, "h": lt_h, "sockets": util_sockets},
        "centerDiamonds": {"w": dc_w, "h": dc_h, "slots": diamond_slots},
        "rightQuickRack": {"w": rt_w, "h": rt_h, "sockets": quick_sockets},
    }


def punch_enclosed_teal_pockets(
    rgba_img: Image.Image,
    crop_rgb: np.ndarray,
    bg_rgb: np.ndarray,
    crop_x0: int,
    crop_y0: int,
) -> Image.Image:
    """Clear enclosed slate-teal chroma holes inside the silk knot & leaves while protecting medallions."""
    arr = np.asarray(rgba_img, dtype=np.float32).copy()
    h, w, _ = crop_rgb.shape
    yy, xx = np.mgrid[0:h, 0:w]
    gx = xx + crop_x0
    gy = yy + crop_y0

    dist = np.linalg.norm(crop_rgb - bg_rgb[None, None, :], axis=2)
    r_c, g_c, b_c = crop_rgb[:, :, 0], crop_rgb[:, :, 1], crop_rgb[:, :, 2]
    is_teal = (dist <= 9.8) & (g_c > r_c + 10.0) & (b_c >= g_c - 2.5)

    # Protect all 3 carved medallion interiors + brass rims
    medallions = [(206.5, 159.0, 46.0), (203.0, 258.0, 48.0), (211.0, 353.0, 47.0)]
    protected = np.zeros((h, w), dtype=bool)
    for cx, cy, rad in medallions:
        protected |= np.hypot(gx - cx, gy - cy) <= rad
    # Only target knot/cord left zone & upper leaf pocket
    zone_knot = gx <= 292
    zone_leaf = (gx >= 235) & (gx <= 285) & (gy >= 105) & (gy <= 135)
    pocket = is_teal & (~protected) & (zone_knot | zone_leaf)

    if np.any(pocket):
        pocket_img = Image.fromarray((pocket.astype(np.uint8) * 255), mode="L")
        fringe = (np.asarray(pocket_img.filter(ImageFilter.MaxFilter(3)), dtype=np.uint8) > 0) & (~pocket)
        arr[pocket, 3] = 0.0
        arr[pocket, :3] = 0.0
        if np.any(fringe):
            fringe_alpha = np.clip((dist[fringe] - 6.0) / 8.0, 0.12, 1.0)
            arr[fringe, 3] = np.minimum(arr[fringe, 3], fringe_alpha * 255.0)
            semi = arr[:, :, 3] > 5.0
            a_f = np.maximum(arr[fringe & semi, 3:4] / 255.0, 0.25)
            despill = (crop_rgb[fringe & semi] - bg_rgb[None, :] * (1.0 - a_f)) / a_f
            arr[fringe & semi, :3] = np.clip(despill, 0.0, 255.0)

    return Image.fromarray(np.clip(np.round(arr), 0, 255).astype(np.uint8), mode="RGBA")


def extract_bamboo_vitals() -> dict[str, Any]:
    """Bake empty carved bamboo vitals chassis + 3 mineral fills + measured trough aperture rects."""
    rgb = load_rgb(BAMBOO_PLATE_PATH)
    bg_rgb = sample_border_bg(rgb)

    # 1. Extract the upper bamboo stalk chassis (y=0..540)
    top_rgb = rgb[:540, :, :].copy()
    keyed = border_bfs_key(top_rgb, bg_rgb, tol=17.0)
    keyed = punch_enclosed_teal_pockets(keyed, top_rgb, bg_rgb, 0, 0)
    bbox = keyed.getbbox()
    assert bbox is not None, "Empty bamboo chassis crop after alpha keying"

    pad = 2
    cx0 = max(0, bbox[0] - pad)
    cy0 = max(0, bbox[1] - pad)
    cx1 = min(top_rgb.shape[1], bbox[2] + pad)
    cy1 = min(top_rgb.shape[0], bbox[3] + pad)
    cropped = keyed.crop((cx0, cy0, cx1, cy1))

    target_w = 560
    target_h = max(1, int(round(cropped.height * target_w / cropped.width)))
    chassis_2x = resample_and_sharpen(cropped, (target_w, target_h), sharpen=True)
    save_png(chassis_2x, "bamboo-vitals-chassis@2x.png")

    # 2. Extract 3 clean mineral fill swatches from lower half -> 128x32 seamless @2x tiles
    swatch_specs = [
        ("fill-bamboo-crimson@2x.png", (90, 596, 436, 656)),
        ("fill-bamboo-azure@2x.png", (499, 596, 844, 656)),
        ("fill-bamboo-amber@2x.png", (906, 596, 1253, 656)),
    ]
    fills_2x: dict[str, Image.Image] = {}
    for fname, (sx0, sy0, sx1, sy1) in swatch_specs:
        fcrop = Image.fromarray(
            np.clip(np.round(rgb[sy0:sy1, sx0:sx1]), 0, 255).astype(np.uint8),
            mode="RGB",
        ).convert("RGBA")
        fseamless = make_seamless_mirror_tile(fcrop)
        tile_2x = resample_and_sharpen(fseamless, (128, 32), sharpen=False)
        save_png(tile_2x, fname)
        fills_2x[fname] = tile_2x

    # 3. Compute exact percentage rects relative to cropped chassis (cx0, cy0, cw, ch)
    cw = float(cx1 - cx0)
    ch = float(cy1 - cy0)

    def build_bar_metrics(
        tx0: float,
        ty0: float,
        tx1: float,
        ty1: float,
        cut_tip_end_x: float,
        node_xs: tuple[float, ...],
        taper_px: float = 4.0,
    ) -> dict[str, Any]:
        bw = tx1 - tx0
        return {
            "leftPct": round(((tx0 - cx0) / cw) * 100.0, 2),
            "topPct": round(((ty0 - cy0) / ch) * 100.0, 2),
            "widthPct": round((bw / cw) * 100.0, 2),
            "heightPct": round(((ty1 - ty0) / ch) * 100.0, 2),
            "tipBevelPct": round((taper_px / bw) * 100.0, 2),
            "nodePcts": [round(((nx - tx0) / bw) * 100.0, 2) for nx in node_xs],
            "readoutLeftPct": round(((cut_tip_end_x + 14.0 - cx0) / cw) * 100.0, 2),
            "readoutCyPct": round((((ty0 + ty1) * 0.5 - cy0) / ch) * 100.0, 2),
        }

    # Exact global trough measurements verified against hud_v3_bamboo_vitals_plate.png
    bars_cfg = {
        "hp": build_bar_metrics(357.0, 141.0, 1212.0, 176.0, 1287.0, (739.0, 1017.0), taper_px=6.0),
        "mp": build_bar_metrics(334.0, 246.0, 1014.0, 274.0, 1078.0, (516.0, 832.0), taper_px=5.0),
        "stamina": build_bar_metrics(331.0, 344.0, 890.0, 368.0, 945.0, (485.0, 746.0), taper_px=5.0),
    }
    # Clear twin hanging silk tassels cleanly (rightmost cord around x=235 in plate)
    buff_indent_pct = round(((246.0 - cx0) / cw) * 100.0, 2)

    vitals_meta: dict[str, Any] = {
        "w": target_w,
        "h": target_h,
        "buffIndentPct": buff_indent_pct,
        "bars": bars_cfg,
    }

    # 4. Save visual calibration debug composite so exact alignment is verified by eye
    build_bamboo_debug_image(chassis_2x, fills_2x, vitals_meta, BAMBOO_DEBUG_PATH)
    return vitals_meta


def build_bamboo_debug_image(
    chassis_2x: Image.Image,
    fills_2x: dict[str, Image.Image],
    vitals_meta: dict[str, Any],
    out_path: Path,
) -> None:
    cw, ch = chassis_2x.size
    canvas_w, canvas_h = cw + 240, ch + 48
    dbg = Image.new("RGBA", (canvas_w, canvas_h), (30, 38, 34, 255))
    draw = ImageDraw.Draw(dbg)
    for by in range(0, canvas_h, 16):
        for bx in range(0, canvas_w, 16):
            if ((bx + by) // 16) % 2 == 0:
                draw.rectangle([bx, by, bx + 15, by + 15], fill=(40, 50, 44, 255))

    ox, oy = 12, 12
    dbg.alpha_composite(chassis_2x, (ox, oy))

    sim = [
        ("hp", "fill-bamboo-crimson@2x.png", 0.77, "1420/1850"),
        ("mp", "fill-bamboo-azure@2x.png", 0.74, "310/420"),
        ("stamina", "fill-bamboo-amber@2x.png", 0.80, "64/80"),
    ]
    for key, fname, ratio, readout_txt in sim:
        b = vitals_meta["bars"][key]
        rx0 = ox + int(round(cw * b["leftPct"] / 100.0))
        ry0 = oy + int(round(ch * b["topPct"] / 100.0))
        rw = max(4, int(round(cw * b["widthPct"] / 100.0 * ratio)))
        rh = max(4, int(round(ch * b["heightPct"] / 100.0)))
        fw_full = max(4, int(round(cw * b["widthPct"] / 100.0)))

        # Tile horizontal fill swatch inside measured rect
        tile = fills_2x[fname].resize((128, rh), Image.Resampling.LANCZOS)
        strip = Image.new("RGBA", (rw, rh), (0, 0, 0, 0))
        for tx in range(0, rw, tile.width):
            strip.paste(tile, (tx, 0))
        dbg.alpha_composite(strip, (rx0, ry0))

        # Outline measured aperture rect in cyan and node markers in bright yellow
        draw.rectangle([rx0, ry0, rx0 + fw_full, ry0 + rh], outline=(90, 230, 255, 180), width=1)
        for npct in b["nodePcts"]:
            nx = rx0 + int(round(fw_full * npct / 100.0))
            draw.line([(nx, ry0), (nx, ry0 + rh)], fill=(255, 224, 120, 190), width=2)

        ax = ox + int(round(cw * b["readoutLeftPct"] / 100.0))
        ay = oy + int(round(ch * b["readoutCyPct"] / 100.0))
        draw.line([(ax - 4, ay), (ax + 4, ay)], fill=(255, 230, 140, 255), width=1)
        draw.text((ax + 6, ay - 6), readout_txt, fill=(245, 236, 214, 255))

    ix = ox + int(round(cw * vitals_meta["buffIndentPct"] / 100.0))
    draw.line([(ix, oy + ch - 18), (ix, oy + ch + 28)], fill=(120, 255, 160, 220), width=2)
    draw.text((ix + 6, oy + ch + 8), f"buffIndent={vitals_meta['buffIndentPct']}%", fill=(180, 255, 200, 255))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    dbg.save(out_path, format="PNG")


def build_contact_sheet(paths: list[Path], out_path: Path) -> None:
    if not paths:
        return
    cols = 6
    cell_w, cell_h = 196, 136
    rows = (len(paths) + cols - 1) // cols
    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), (44, 54, 48, 255))
    draw = ImageDraw.Draw(sheet)
    for idx, p in enumerate(paths):
        im = Image.open(p).convert("RGBA")
        r, c = divmod(idx, cols)
        x0, y0 = c * cell_w, r * cell_h
        # Checkerboard sub-rect for alpha visibility
        for by in range(y0 + 6, y0 + cell_h - 24, 12):
            for bx in range(x0 + 6, x0 + cell_w - 6, 12):
                if ((bx + by) // 12) % 2 == 0:
                    draw.rectangle([bx, by, min(bx + 11, x0 + cell_w - 7), min(by + 11, y0 + cell_h - 25)], fill=(54, 66, 58, 255))
        draw.rectangle([x0 + 2, y0 + 2, x0 + cell_w - 3, y0 + cell_h - 3], outline=(196, 160, 82, 190))
        scale = min((cell_w - 16) / max(1, im.width), (cell_h - 32) / max(1, im.height), 1.0)
        nw = max(1, int(round(im.width * scale)))
        nh = max(1, int(round(im.height * scale)))
        thumb = im.resize((nw, nh), Image.Resampling.LANCZOS)
        sheet.alpha_composite(thumb, (x0 + (cell_w - nw) // 2, y0 + 6 + (cell_h - 30 - nh) // 2))
        draw.text((x0 + 6, y0 + cell_h - 18), p.name[:27], fill=(244, 217, 139, 255))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, format="PNG")


def main() -> None:
    if OUT_DIR.exists():
        for old in OUT_DIR.glob("*.png"):
            if old.name.startswith("pool-") and not LEGACY_HUD_B_DIR.exists():
                continue
            old.unlink()

    rgb = load_rgb(ATLAS_PATH)
    bg_rgb = sample_border_bg(rgb)

    bars_meta = extract_bars_and_fills(rgb, bg_rgb)
    extract_medallions_and_boss(rgb, bg_rgb)
    ribbon_meta = extract_resource_ribbon(rgb, bg_rgb)
    dock_meta = extract_bottom_action_dock(rgb, bg_rgb)
    vitals_bamboo_meta = extract_bamboo_vitals()

    baked = sorted(OUT_DIR.glob("*.png"))
    assets_map: dict[str, dict[str, Any]] = {}
    for p in baked:
        im = Image.open(p)
        stem = p.stem.replace("@2x", "")
        assets_map[stem] = {
            "url": f"/assets/ui/wuxia-ui/hud-v3/{p.name}",
            "width": im.width,
            "height": im.height,
        }

    manifest = {
        "version": 3,
        "theme": "huyen_kim_3slice",
        "assets": assets_map,
        "bars": bars_meta,
        "ribbon": ribbon_meta,
        "dock": dock_meta,
        "vitalsBamboo": vitals_bamboo_meta,
    }
    MANIFEST_OUT.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST_OUT.write_text(json.dumps(manifest, indent=2, ensure_ascii=True) + "\n", encoding="utf-8")

    sheet_path = REDESIGN_DIR / "hud_v3_baked_contact_sheet.png"
    build_contact_sheet(baked, sheet_path)

    print(f"Baked {len(baked)} @2x HUD-V3 sprites into {OUT_DIR}")
    print(f"Manifest written to {MANIFEST_OUT}")
    print(f"Contact sheet written to {sheet_path}")


if __name__ == "__main__":
    main()
