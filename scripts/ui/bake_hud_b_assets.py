#!/usr/bin/env python3
"""Bake @2x transparent painterly HUD assets for Concept B ('Thuy Mac Phan Khoi').

Extracts clean RGBA @2x sprites from the 3 approved Full-HD plates using border
BFS flood-fill (tol=15-18 so #131512 obsidian lacquer interiors stay 100% opaque),
1px de-spilled edge feathering, gentle Huyen Kim warm-gold grading on Plate 3,
LANCZOS scaling, and crisp UnsharpMask sharpening.

Outputs to: public/assets/ui/wuxia-ui/hud-b/
"""

from __future__ import annotations

import collections
from pathlib import Path
from typing import Iterable

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

REPO_ROOT = Path(__file__).resolve().parents[2]
PLATES_DIR = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872"
)
PLATE_SPLIT = PLATES_DIR / "hud_creative_B_split.png"
PLATE_BOSS = PLATES_DIR / "hud_nano_boss_v2_hd.png"
PLATE_ICONS = PLATES_DIR / "hud_nano_icons_hd.png"

OUT_DIR = REPO_ROOT / "public/assets/ui/wuxia-ui/hud-b"


def load_rgb(path: Path) -> np.ndarray:
    if not path.exists():
        raise FileNotFoundError(f"Missing source plate: {path}")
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
    """Extract foreground from dark bg via border BFS flood-fill + 1px de-spill feather."""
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

    # 1px smooth anti-aliased edge feather only on pixels bordering exterior
    ext_img = Image.fromarray((ext_crop.astype(np.uint8) * 255), mode="L")
    near_ext = np.asarray(ext_img.filter(ImageFilter.MaxFilter(3)), dtype=np.uint8) > 0
    fringe = (~ext_crop) & near_ext

    alpha = np.where(ext_crop, 0.0, 1.0).astype(np.float32)
    fringe_alpha = np.clip((dist_crop - tol * 0.52) / max(6.0, tol * 0.88), 0.08, 1.0)
    alpha = np.where(fringe, fringe_alpha, alpha)

    # Remove tiny isolated exterior dust specks (<= 3px islands surrounded by transparent pixels)
    alpha_bin = alpha > 0.15
    alpha_img = Image.fromarray((alpha_bin.astype(np.uint8) * 255), mode="L")
    has_neighbor = np.asarray(alpha_img.filter(ImageFilter.MaxFilter(3)), dtype=np.uint8) > 0
    alpha_eroded = np.asarray(alpha_img.filter(ImageFilter.MinFilter(3)), dtype=np.uint8) > 0
    keep_core = Image.fromarray((alpha_eroded.astype(np.uint8) * 255), mode="L")
    near_core = np.asarray(keep_core.filter(ImageFilter.MaxFilter(5)), dtype=np.uint8) > 0
    # Drop isolated faint dust whose dist is close to bg and disconnected from main opaque body
    dust = (~near_core) & (dist_crop < tol * 1.45) & has_neighbor
    alpha = np.where(dust, 0.0, alpha)

    # Unpremultiply / de-spill semi-transparent boundary pixels to eliminate dark halos
    out_rgb = crop_rgb.copy()
    semi = (alpha > 0.02) & (alpha < 0.94)
    if np.any(semi):
        a_safe = np.maximum(alpha[semi, None], 0.22)
        despill = (crop_rgb[semi] - bg_rgb[None, :] * (1.0 - a_safe)) / a_safe
        out_rgb[semi] = np.clip(despill, 0.0, 255.0)
    out_rgb[alpha <= 0.02] = 0.0

    rgba = np.dstack([out_rgb, alpha * 255.0])
    return Image.fromarray(np.clip(np.round(rgba), 0, 255).astype(np.uint8), mode="RGBA")


def grade_plate3_warm_gold(rgb: np.ndarray) -> np.ndarray:
    """Shift Plate 3 cooler bronze/slate rims gently toward warm Huyen Kim #E8C35A/#F4D98B."""
    r = rgb[:, :, 0]
    g = rgb[:, :, 1]
    b = rgb[:, :, 2]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = (mx - mn) / np.maximum(mx, 1.0)

    is_cool_vivid = ((b > r + 14.0) | (g > r + 24.0)) & (sat > 0.28)
    gold_mask = (~is_cool_vivid) & (mx > 44.0) & (r >= b - 8.0)
    w = np.where(gold_mask, np.clip((mx - 44.0) / 80.0, 0.0, 1.0), 0.0)

    out = rgb.copy()
    out[:, :, 0] = np.clip(r + w * (r * 0.072 + 4.5), 0.0, 255.0)
    out[:, :, 1] = np.clip(g + w * (g * 0.038 + 1.5), 0.0, 255.0)
    out[:, :, 2] = np.clip(b - w * (b * 0.135), 0.0, 255.0)
    return out


def resample_and_sharpen(
    img: Image.Image,
    size: tuple[int, int] | None = None,
    sharpen: bool = True,
) -> Image.Image:
    """Resize with LANCZOS and apply crisp UnsharpMask on RGB while keeping smooth alpha."""
    work = img.convert("RGBA")
    if size is not None and work.size != size:
        work = work.resize(size, Image.Resampling.LANCZOS)
    if sharpen:
        r, g, b, a = work.split()
        rgb_sharp = Image.merge("RGB", (r, g, b)).filter(
            ImageFilter.UnsharpMask(radius=0.8, percent=65, threshold=2)
        )
        sr, sg, sb = rgb_sharp.split()
        work = Image.merge("RGBA", (sr, sg, sb, a))
    arr = np.asarray(work, dtype=np.uint8).copy()
    arr[arr[:, :, 3] == 0, :3] = 0
    return Image.fromarray(arr, mode="RGBA")


def save_png(img: Image.Image, name: str) -> Path:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / name
    img.save(out_path, format="PNG", optimize=True)
    return out_path


def octagon_polygon(cx: float, cy: float, r: float) -> list[tuple[float, float]]:
    """Vertex coordinates of an axis-aligned regular octagon with apothem r."""
    k = r * 0.41421356237
    return [
        (cx - k, cy - r),
        (cx + k, cy - r),
        (cx + r, cy - k),
        (cx + r, cy + k),
        (cx + k, cy + r),
        (cx - k, cy + r),
        (cx - r, cy + k),
        (cx - r, cy - k),
    ]


def extract_portrait_cluster(split_rgb: np.ndarray, split_bg: np.ndarray, icons_rgb: np.ndarray) -> None:
    # 1. Octagonal Portrait Frame from B_split (cx=125, cy=636, outer apothem ~96.5)
    x0, y0, x1, y1 = 22, 534, 232, 738
    crop = split_rgb[y0:y1, x0:x1].copy()
    local_cx, local_cy = 125.0 - x0, 636.0 - y0

    # Clip strictly to clean outer octagon + 4 cardinal finial clouds (removing right-side bar/shelf connector ears)
    yy, xx = np.mgrid[0 : crop.shape[0], 0 : crop.shape[1]]
    px_abs = xx + x0
    py_abs = yy + y0
    dx = np.abs(px_abs - 125.0)
    dy = np.abs(py_abs - 636.0)
    oct_dist = np.maximum(np.maximum(dx, dy), (dx + dy) * 0.70710678)
    in_cardinal_ear = (
        ((dx < 26.0) & (dy <= 102.0))
        | ((px_abs < 125.0) & (dy < 26.0) & (dx <= 102.0))
        | ((px_abs >= 125.0) & (dx <= 102.0) & (dy <= np.maximum(0.0, (102.0 - dx) * 1.4)))
    )
    crop[(oct_dist > 95.8) & (~in_cardinal_ear)] = split_bg
    blue_red_bleed = (px_abs >= 217) & (
        ((crop[:, :, 2] > crop[:, :, 0] + 15.0) & (crop[:, :, 2] > 42.0))
        | ((crop[:, :, 0] > crop[:, :, 1] + 55.0) & (crop[:, :, 0] > 75.0))
    )
    crop[blue_red_bleed] = split_bg

    extracted = border_bfs_key(crop, split_bg, tol=20.0)
    arr = np.asarray(extracted, dtype=np.float32)

    # Punch clean inner octagonal aperture (apothem 74.2) for hero bust
    ap_ss = Image.new("L", (crop.shape[1] * 4, crop.shape[0] * 4), 0)
    ImageDraw.Draw(ap_ss).polygon(
        [(px * 4, py * 4) for px, py in octagon_polygon(local_cx, local_cy, 74.2)],
        fill=255,
    )
    inner_hole = np.asarray(ap_ss.resize((crop.shape[1], crop.shape[0]), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    arr[:, :, 3] = arr[:, :, 3] * (1.0 - inner_hole)
    frame_img = Image.fromarray(np.clip(np.round(arr), 0, 255).astype(np.uint8), mode="RGBA")
    bbox = frame_img.getbbox()
    assert bbox is not None
    frame_cropped = frame_img.crop(bbox)
    save_png(resample_and_sharpen(frame_cropped, (184, 184)), "portrait-octagon-frame@2x.png")

    # 2. Hero Bust Mortal from high-res Plate 3 portrait interior, masked cleanly for octagon
    bust_crop = icons_rgb[144:413, 139:408]
    bust_pil = Image.fromarray(np.clip(np.round(bust_crop), 0, 255).astype(np.uint8), mode="RGB").resize(
        (160, 160), Image.Resampling.LANCZOS
    )
    bust_mask_ss = Image.new("L", (640, 640), 0)
    ImageDraw.Draw(bust_mask_ss).polygon(
        [(px, py) for px, py in octagon_polygon(320.0, 320.0, 304.0)],
        fill=255,
    )
    bust_mask = bust_mask_ss.resize((160, 160), Image.Resampling.LANCZOS)
    bust_rgba = bust_pil.convert("RGBA")
    bust_rgba.putalpha(bust_mask)
    save_png(resample_and_sharpen(bust_rgba, (160, 160)), "hero-bust-mortal@2x.png")


def extract_vitals_and_utilities(split_rgb: np.ndarray, split_bg: np.ndarray) -> Image.Image:
    # 1. Individual & combined mitered sword-blade tips from B_split (100% clean transparent fill aperture)
    tip_specs = [
        ("vitals-tip-hp@2x.png", (532, 577, 588, 617), (76, 40), 585.0, 608.6, 571.8, 596.5),
        ("vitals-tip-mp@2x.png", (492, 616, 548, 649), (68, 32), 623.6, 640.5, 531.6, 631.8),
        ("vitals-tip-stamina@2x.png", (458, 647, 514, 678), (64, 28), 654.6, 669.6, 497.6, 662.0),
    ]
    for fname, (x0, y0, x1, y1), out_size, iy_top, iy_bot, tip_x, tip_y in tip_specs:
        crop = split_rgb[y0:y1, x0:x1].copy()
        crop[0:2, :] = split_bg
        crop[-2:, :] = split_bg
        crop[:, -2:] = split_bg
        ext = border_bfs_key(crop, split_bg, tol=24.0)
        earr = np.asarray(ext, dtype=np.float32)
        eh, ew, _ = earr.shape
        ap_ss = Image.new("L", (ew * 4, eh * 4), 0)
        ly0 = (iy_top - y0) * 4.0
        ly1 = (iy_bot - y0) * 4.0
        l_tip_x = (tip_x - x0) * 4.0
        l_tip_y = (tip_y - y0) * 4.0
        l_shoulder_x = max(4.0, l_tip_x - (ly1 - ly0) * 0.5)
        ImageDraw.Draw(ap_ss).polygon(
            [(0.0, ly0), (l_shoulder_x, ly0), (l_tip_x, l_tip_y), (l_shoulder_x, ly1), (0.0, ly1)],
            fill=255,
        )
        ap_mask = np.asarray(ap_ss.resize((ew, eh), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
        earr[:, :, 3] = earr[:, :, 3] * (1.0 - ap_mask)
        earr[:, 0:1, 3] = 0.0
        ext_clean = Image.fromarray(np.clip(np.round(earr), 0, 255).astype(np.uint8), mode="RGBA")
        save_png(resample_and_sharpen(ext_clean, out_size), fname)

    tips_crop = split_rgb[576:678, 456:588]
    tips_ext = border_bfs_key(tips_crop, split_bg, tol=24.0)
    save_png(resample_and_sharpen(tips_ext, (128, 98)), "vitals-blade-tips@2x.png")

    # 2. Painterly obsidian-and-gold chamfered utility shelf bg matching Concept B with 4-sided warm gold bevel
    sw, sh = 248, 56
    shelf = Image.new("RGBA", (sw, sh), (0, 0, 0, 0))
    # Sample textured dark obsidian lacquer grain from B_split bar interior (x=405..428, y=698..705)
    sy_grid, sx_grid = np.mgrid[0:sh, 0:sw]
    grain = np.sin(sx_grid * 0.37) * 1.4 + np.cos(sy_grid * 0.51) * 1.1
    sd = ImageDraw.Draw(shelf)
    outer_poly = [(2, 3), (sw - 3, 3), (sw - 25, sh - 3), (2, sh - 3)]
    mid_poly = [(5, 6), (sw - 7, 6), (sw - 27, sh - 6), (5, sh - 6)]
    inner_poly = [(7, 8), (sw - 10, 8), (sw - 29, sh - 8), (7, sh - 8)]
    sd.polygon(outer_poly, fill=(132, 98, 46, 255))
    sd.polygon(mid_poly, fill=(78, 58, 28, 255))
    sd.polygon(inner_poly, fill=(21, 22, 19, 255))
    # Subtle grain inside obsidian core
    sarr = np.asarray(shelf, dtype=np.float32)
    core_mask = (sarr[:, :, 0] < 30) & (sarr[:, :, 3] > 200)
    for c_idx, base_c in enumerate((22.0, 23.0, 20.0)):
        sarr[:, :, c_idx] = np.where(core_mask, np.clip(base_c + grain, 14.0, 32.0), sarr[:, :, c_idx])
    shelf = Image.fromarray(np.clip(np.round(sarr), 0, 255).astype(np.uint8), mode="RGBA")
    sd = ImageDraw.Draw(shelf)
    sd.line([(3, 4), (sw - 4, 4)], fill=(244, 217, 139, 255), width=2)
    sd.line([(sw - 4, 4), (sw - 26, sh - 4)], fill=(216, 178, 92, 255), width=2)
    sd.line([(sw - 26, sh - 4), (3, sh - 4)], fill=(176, 138, 64, 255), width=2)
    sd.line([(3, 4), (3, sh - 4)], fill=(224, 186, 102, 255), width=2)
    sd.line([(7, 8), (sw - 10, 8), (sw - 29, sh - 8), (7, sh - 8), (7, 8)], fill=(122, 94, 44, 210), width=1)
    save_png(resample_and_sharpen(shelf, (sw, sh), sharpen=False), "utility-shelf-bg@2x.png")

    # 3. 3 carved yellow-gold circular utility medallions from B_split (exact centers measured!)
    util_specs = [
        ("util-rest-z@2x.png", 253.5, 708.5),
        ("util-chuthien@2x.png", 315.5, 708.5),
        ("util-auto-g@2x.png", 377.5, 708.5),
    ]
    r_crop = 28
    extracted_meds: dict[str, Image.Image] = {}
    for fname, cx, cy in util_specs:
        x0 = int(round(cx)) - r_crop
        y0 = int(round(cy)) - r_crop
        crop = split_rgb[y0 : y0 + r_crop * 2, x0 : x0 + r_crop * 2].copy()
        ch, cw, _ = crop.shape
        lcx, lcy = cx - x0, cy - y0
        yy, xx = np.mgrid[0:ch, 0:cw]
        rad = np.hypot(xx - lcx, yy - lcy)
        crop[rad > 24.8] = split_bg
        ext = border_bfs_key(crop, split_bg, tol=16.0)
        earr = np.asarray(ext, dtype=np.float32)
        circ_alpha = np.clip((24.6 - rad) / 1.2, 0.0, 1.0)
        earr[:, :, 3] = np.minimum(earr[:, :, 3], circ_alpha * 255.0)
        med_pil = Image.fromarray(np.clip(np.round(earr), 0, 255).astype(np.uint8), mode="RGBA")
        extracted_meds[fname] = resample_and_sharpen(med_pil, (64, 64))

    ry, rx = np.mgrid[0:64, 0:64]
    rr = np.hypot(rx - 31.5, ry - 31.5)
    chuthien_arr = np.asarray(extracted_meds["util-chuthien@2x.png"], dtype=np.float32)
    rim_only_mask = np.clip((rr - 24.4) / 1.2, 0.0, 1.0)
    inner_disc = np.clip((24.6 - rr) / 1.2, 0.0, 1.0)
    obsidian_core = np.array([19.0, 21.0, 18.0, 255.0], dtype=np.float32)
    bezel_arr = chuthien_arr * (1.0 - inner_disc[:, :, None]) + obsidian_core[None, None, :] * inner_disc[:, :, None]
    clean_bezel = Image.fromarray(np.clip(np.round(bezel_arr), 0, 255).astype(np.uint8), mode="RGBA")

    rim_overlay_arr = chuthien_arr.copy()
    rim_overlay_arr[:, :, 3] = rim_overlay_arr[:, :, 3] * rim_only_mask
    rim_overlay = Image.fromarray(np.clip(np.round(rim_overlay_arr), 0, 255).astype(np.uint8), mode="RGBA")
    for fname, med in extracted_meds.items():
        med_clean = med.copy()
        med_clean.alpha_composite(rim_overlay)
        save_png(med_clean, fname)

    # Build util-mount-h@2x.png by gold-embossing the engraved noble steed emblem onto clean_bezel
    mount_base = clean_bezel.copy()
    mount_src_path = REPO_ROOT / "public/assets/ui/wuxia-ui/controls/equipment-slot-mount-v1.png"
    if mount_src_path.exists():
        msrc_rgba = Image.open(mount_src_path).convert("RGBA")
        msrc_alpha = msrc_rgba.split()[3]
        mbbox = msrc_alpha.getbbox()
        if mbbox is not None:
            msrc_alpha = msrc_alpha.crop(mbbox)
        mside = max(msrc_alpha.width, msrc_alpha.height)
        mpad = Image.new("L", (mside, mside), 0)
        mpad.paste(msrc_alpha, ((mside - msrc_alpha.width) // 2, (mside - msrc_alpha.height) // 2))
        mscaled = mpad.resize((42, 42), Image.Resampling.LANCZOS)
        # Carve warm metallic gold highlight -> bronze gradient on the alpha-masked horse engraving
        marr = np.asarray(mscaled, dtype=np.float32) / 255.0
        my, mx = np.mgrid[0:42, 0:42]
        grad = np.clip((mx * 0.35 + my * 0.85) / 48.0, 0.0, 1.0)
        hi_col = np.array([250.0, 226.0, 146.0], dtype=np.float32)
        lo_col = np.array([172.0, 128.0, 56.0], dtype=np.float32)
        gold_grad = hi_col[None, None, :] * (1.0 - grad[:, :, None]) + lo_col[None, None, :] * grad[:, :, None]
        emboss_a = np.clip(marr * 1.15, 0.0, 1.0) * 255.0
        steed_icon = Image.fromarray(
            np.clip(np.round(np.dstack([gold_grad, emboss_a])), 0, 255).astype(np.uint8),
            mode="RGBA",
        )
        mount_base.alpha_composite(steed_icon, (11, 11))
    save_png(resample_and_sharpen(mount_base, (64, 64)), "util-mount-h@2x.png")

    return clean_bezel


def extract_right_action_cluster(split_rgb: np.ndarray, split_bg: np.ndarray) -> None:
    # 1. Crimson & Jade Diamond Frames with clean crimson / jade-ink lacquer interiors
    diamond_specs = [
        ("skill-diamond-crimson@2x.png", 812.5, 647.0, np.array([76.0, 20.0, 20.0]), np.array([34.0, 9.0, 10.0]), True),
        ("skill-diamond-jade@2x.png", 931.5, 647.0, np.array([26.0, 62.0, 56.0]), np.array([12.0, 28.0, 26.0]), False),
    ]
    for fname, cx, cy, col_mid, col_edge, is_left in diamond_specs:
        half = 60
        x0 = int(round(cx)) - half
        y0 = int(round(cy)) - half
        x1 = int(round(cx)) + half
        y1 = int(round(cy)) + half
        crop = split_rgb[y0:y1, x0:x1].copy()

        ch, cw, _ = crop.shape
        lcx, lcy = cx - x0, cy - y0
        yy, xx = np.mgrid[0:ch, 0:cw]
        l1 = np.abs(xx - lcx) + np.abs(yy - lcy)
        crop[l1 > 57.5] = split_bg
        if is_left:
            crop[xx - lcx > 56.5] = split_bg
        else:
            crop[xx - lcx < -56.5] = split_bg
            crop[xx - lcx > 56.5] = split_bg

        # Smoothly replace baked sample sword/wind graphic inside inner diamond pinstripe (l1 <= 44.0)
        t_rad = np.clip(l1 / 44.0, 0.0, 1.0)
        lacquer = col_mid[None, None, :] * (1.0 - t_rad[:, :, None]) + col_edge[None, None, :] * t_rad[:, :, None]
        blend = np.clip((44.0 - l1) / 2.2, 0.0, 1.0)
        crop = crop * (1.0 - blend[:, :, None]) + lacquer * blend[:, :, None]

        ext = border_bfs_key(crop, split_bg, tol=16.0)
        save_png(resample_and_sharpen(ext, (128, 128)), fname)

    # 2. 4-Slot Quick-Item Rack + Cloud Right Finial (x=[978..1320], y=[594..701])
    rx0, ry0, rx1, ry1 = 978, 594, 1320, 701
    rcrop = split_rgb[ry0:ry1, rx0:rx1].copy()
    rh, rw, _ = rcrop.shape
    for y in range(rh):
        py_abs = ry0 + y
        if py_abs < 601 or py_abs > 693:
            rcrop[y, : 1264 - rx0] = split_bg
        else:
            rcrop[y, :4] = split_bg
            rcrop[y, 4:7] = np.array([196.0, 160.0, 96.0], dtype=np.float32)
            rcrop[y, 7:13] = np.array([42.0, 42.0, 38.0], dtype=np.float32)

    rack_ext = border_bfs_key(rcrop, split_bg, tol=22.0)
    save_png(resample_and_sharpen(rack_ext, (360, 112)), "quick-rack-4slot@2x.png")


def extract_boss_v2_assets(boss_rgb: np.ndarray, boss_bg: np.ndarray) -> None:
    # 1. Crimson-lacquer diamond Ngu Tinh seal in Huyen Kim gold (trimmed cleanly behind blade collar)
    sx0, sy0, sx1, sy1 = 80, 224, 376, 534
    scrop = boss_rgb[sy0:sy1, sx0:sx1].copy()
    cut_col = 356 - sx0
    scrop[:, cut_col:] = boss_bg
    sh, sw, _ = scrop.shape
    yy, xx = np.mgrid[0:sh, 0:sw]
    px_abs = xx + sx0
    py_abs = yy + sy0
    beyond_ears = (px_abs > 343) & (np.abs(py_abs - 378.0) > 42)
    scrop[beyond_ears] = boss_bg
    seal_ext = border_bfs_key(scrop, boss_bg, tol=20.0)
    bbox = seal_ext.getbbox()
    assert bbox is not None
    seal_cropped = seal_ext.crop(bbox)
    max_side = max(seal_cropped.width, seal_cropped.height)
    sq = Image.new("RGBA", (max_side, max_side), (0, 0, 0, 0))
    sq.alpha_composite(seal_cropped, ((max_side - seal_cropped.width) // 2, (max_side - seal_cropped.height) // 2))
    save_png(resample_and_sharpen(sq, (224, 224)), "boss-v2-seal@2x.png")

    # 2. Tapered Ink-Blade Frame (x=[344..1264], y=[326..428]) keeping ink brush solid & dust-free
    bx0, by0, bx1, by1 = 344, 326, 1264, 428
    bcrop = boss_rgb[by0:by1, bx0:bx1].copy()
    bcrop[:6, :180] = boss_bg
    bcrop[-6:, :180] = boss_bg
    bcrop[: 336 - by0, : 920 - bx0] = boss_bg
    bcrop[418 - by0 :, : 1060 - bx0] = boss_bg
    blade_ext = border_bfs_key(bcrop, boss_bg, tol=9.5)

    barr = np.asarray(blade_ext, dtype=np.float32)
    bh, bw, _ = barr.shape
    ap_ss = Image.new("L", (bw * 2, bh * 2), 0)
    lx0 = (390 - bx0) * 2
    lx_taper = (1145 - bx0) * 2
    lx_tip = (1202 - bx0) * 2
    ly_top = (357.5 - by0) * 2
    ly_mid = (377.5 - by0) * 2
    ly_bot = (397.8 - by0) * 2
    ImageDraw.Draw(ap_ss).polygon(
        [(lx0, ly_top), (lx_taper, ly_top), (lx_tip, ly_mid), (lx_taper, ly_bot), (lx0, ly_bot)],
        fill=255,
    )
    ap_mask = np.asarray(ap_ss.resize((bw, bh), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    barr[:, :, 3] = barr[:, :, 3] * (1.0 - ap_mask)
    blade_hollow = Image.fromarray(np.clip(np.round(barr), 0, 255).astype(np.uint8), mode="RGBA")
    save_png(resample_and_sharpen(blade_hollow, (680, 76)), "boss-v2-blade-frame@2x.png")

    # 3. Golden circular aura ring (x=[619..668], y=[459..509])
    acrop = boss_rgb[459:509, 619:668].copy()
    ring_ext = border_bfs_key(acrop, boss_bg, tol=16.0)
    rarr = np.asarray(ring_ext, dtype=np.float32)
    rh, rw, _ = rarr.shape
    ry, rx = np.mgrid[0:rh, 0:rw]
    rcx, rcy = (rw - 1) * 0.5, (rh - 1) * 0.5
    inner_clear = np.clip((13.2 - np.hypot(rx - rcx, ry - rcy)) / 1.4, 0.0, 1.0)
    rarr[:, :, 3] = rarr[:, :, 3] * (1.0 - inner_clear)
    ring_clean = Image.fromarray(np.clip(np.round(rarr), 0, 255).astype(np.uint8), mode="RGBA")
    save_png(resample_and_sharpen(ring_clean, (64, 64)), "boss-v2-aura-ring@2x.png")


def extract_plate3_icons_and_header(
    icons_rgb_graded: np.ndarray,
    icons_bg: np.ndarray,
    medallion_bezel: Image.Image,
) -> None:
    # 1. Shichen Sun/Moon Dial
    dial_crop = icons_rgb_graded[102:454, 494:848]
    dial_ext = border_bfs_key(dial_crop, icons_bg, tol=16.0)
    bbox = dial_ext.getbbox()
    assert bbox is not None
    dial_cropped = dial_ext.crop(bbox)
    save_png(resample_and_sharpen(dial_cropped, (160, 160)), "shichen-dial@2x.png")

    # 2. Top-Right Ink Ribbon (preserve solid ink center; only feather outer brush tail x > 300)
    rib_crop = icons_rgb_graded[224:334, 882:1298]
    rib_ext = border_bfs_key(rib_crop, icons_bg, tol=14.0)
    rbbox = rib_ext.getbbox()
    assert rbbox is not None
    rib_cropped = rib_ext.crop(rbbox)
    save_png(resample_and_sharpen(rib_cropped, (408, 100), sharpen=False), "top-ink-ribbon@2x.png")

    # 3. 9 Circular Medallions (pools, buffs, debuffs) inside clean gold medallion bezel
    icon_specs: list[tuple[str, int, int]] = [
        ("pool-hoat-luc@2x.png", 111, 593),
        ("pool-tinh-luc@2x.png", 251, 593),
        ("pool-the-luc@2x.png", 392, 593),
        ("buff-wine@2x.png", 532, 593),
        ("buff-xinfa@2x.png", 672, 593),
        ("buff-song@2x.png", 812, 593),
        ("debuff-poison@2x.png", 952, 593),
        ("debuff-injury@2x.png", 1093, 593),
        ("buff-tea@2x.png", 1233, 593),
    ]
    bezel_arr = np.asarray(medallion_bezel, dtype=np.float32).copy()
    by, bx = np.mgrid[0:64, 0:64]
    brad = np.hypot(bx - 31.5, by - 31.5)
    rim_mask = np.clip((brad - 21.8) / 1.4, 0.0, 1.0)
    bezel_arr[:, :, 3] = bezel_arr[:, :, 3] * rim_mask
    rim_only = Image.fromarray(np.clip(np.round(bezel_arr), 0, 255).astype(np.uint8), mode="RGBA")

    for fname, cx, cy in icon_specs:
        r_in = 40
        sub = icons_rgb_graded[cy - r_in : cy + r_in, cx - r_in : cx + r_in].copy()
        sub_pil = Image.fromarray(np.clip(np.round(sub), 0, 255).astype(np.uint8), mode="RGB").resize(
            (48, 48), Image.Resampling.LANCZOS
        )
        sarr = np.asarray(sub_pil, dtype=np.float32)
        sy, sx = np.mgrid[0:48, 0:48]
        srad = np.hypot(sx - 23.5, sy - 23.5)
        circle_alpha = np.clip((22.5 - srad) / 2.2, 0.0, 1.0)
        icon_rgba = np.dstack([sarr, circle_alpha * 255.0])
        icon_img = Image.fromarray(np.clip(np.round(icon_rgba), 0, 255).astype(np.uint8), mode="RGBA")

        med = medallion_bezel.copy()
        med.alpha_composite(icon_img, (8, 8))
        med.alpha_composite(rim_only)
        save_png(resample_and_sharpen(med, (64, 64)), fname)


def build_contact_sheet(paths: Iterable[Path], out_path: Path) -> None:
    items = [Image.open(p).convert("RGBA") for p in sorted(paths)]
    if not items:
        return
    cols = 6
    cell_w, cell_h = 180, 140
    rows = (len(items) + cols - 1) // cols
    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), (48, 56, 52, 255))
    draw = ImageDraw.Draw(sheet)
    for idx, (p, im) in enumerate(zip(sorted(paths), items)):
        r, c = divmod(idx, cols)
        x0, y0 = c * cell_w, r * cell_h
        draw.rectangle([x0 + 2, y0 + 2, x0 + cell_w - 3, y0 + cell_h - 3], outline=(180, 150, 80, 180))
        scale = min((cell_w - 16) / max(1, im.width), (cell_h - 32) / max(1, im.height), 1.0)
        nw = max(1, int(round(im.width * scale)))
        nh = max(1, int(round(im.height * scale)))
        thumb = im.resize((nw, nh), Image.Resampling.LANCZOS)
        sheet.alpha_composite(thumb, (x0 + (cell_w - nw) // 2, y0 + 6 + (cell_h - 30 - nh) // 2))
        draw.text((x0 + 6, y0 + cell_h - 18), p.name[:24], fill=(244, 217, 139, 255))
    sheet.save(out_path, format="PNG")


def main() -> None:
    split_rgb = load_rgb(PLATE_SPLIT)
    split_bg = sample_border_bg(split_rgb)
    boss_rgb = load_rgb(PLATE_BOSS)
    boss_bg = sample_border_bg(boss_rgb)
    icons_raw = load_rgb(PLATE_ICONS)
    icons_bg = sample_border_bg(icons_raw)
    icons_graded = grade_plate3_warm_gold(icons_raw)

    extract_portrait_cluster(split_rgb, split_bg, icons_graded)
    clean_bezel = extract_vitals_and_utilities(split_rgb, split_bg)
    extract_right_action_cluster(split_rgb, split_bg)
    extract_boss_v2_assets(boss_rgb, boss_bg)
    extract_plate3_icons_and_header(icons_graded, icons_bg, clean_bezel)

    baked = sorted(OUT_DIR.glob("*.png"))
    sheet_path = PLATES_DIR / "hud_b_baked_contact_sheet.png"
    build_contact_sheet(baked, sheet_path)
    print(f"Baked {len(baked)} @2x HUD-B assets into {OUT_DIR}")
    for p in baked:
        im = Image.open(p)
        arr = np.asarray(im)
        corner_a = int(arr[0, 0, 3])
        print(f"  - {p.name}: {im.size[0]}x{im.size[1]} {im.mode} corner_a={corner_a}")
    print(f"Contact sheet: {sheet_path}")


if __name__ == "__main__":
    main()
