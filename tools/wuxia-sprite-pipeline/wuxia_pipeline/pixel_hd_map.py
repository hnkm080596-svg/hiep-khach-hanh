"""Pixel-HD ground/occluder post-processing and grounded sprite compositor for Level B maps."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

from .constants import CELL_SIZE, compute_foot_pivot
from .level_b_core import (
    add_selout_ink_outline,
    build_master_palette,
    load_font,
    paste_pivot,
)

# Exact screen-pixel shadow shear per pixel of sprite height above footPivot,
# derived from KeyWarmSun Euler(44, 10, -38) deg and 60 deg orthographic camera.
SUN_SHADOW_DX_PER_PX = 0.5368
SUN_SHADOW_DY_PER_PX = -0.5088


def _paint_polyline_band(
    img: Image.Image,
    pts: list[tuple[float, float]],
    radius_px: int,
    fill: int,
) -> None:
    d = ImageDraw.Draw(img)
    for x, y in pts:
        d.ellipse([x - radius_px, y - radius_px, x + radius_px, y + radius_px], fill=fill)
    for (x0, y0), (x1, y1) in zip(pts[:-1], pts[1:]):
        d.line([x0, y0, x1, y1], fill=fill, width=radius_px * 2)


def build_layout_terrain_weight_map(
    spec: dict[str, Any],
    out_path: Path,
    width: int = 2000,
    height: int = 1280,
) -> Path:
    """Generate crisp structured RGB terrain splat map (R=packed dirt roads/plazas, G=stone aprons, B=brook)."""
    from PIL import ImageFilter

    dirt = Image.new("L", (width, height), 0)
    stone = Image.new("L", (width, height), 0)
    water = Image.new("L", (width, height), 0)

    dd = ImageDraw.Draw(dirt)
    ds = ImageDraw.Draw(stone)

    # Crisp rectangular earth streets, avenues, and courtyard grounds (tight edge feathering)
    for x0, y0, x1, y1, rad in spec.get("dirt_rects", []):
        if rad > 0:
            dd.rounded_rectangle([x0, y0, x1, y1], radius=rad, fill=244)
        else:
            dd.rectangle([x0, y0, x1, y1], fill=244)

    for cx, cy, rx, ry in spec.get("dirt_ellipses", []):
        dd.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=244)

    # Doorstep gravel / stone-paved courtyard aprons
    for x0, y0, x1, y1, rad in spec.get("stone_rects", []):
        if rad > 0:
            ds.rounded_rectangle([x0, y0, x1, y1], radius=rad, fill=210)
        else:
            ds.rectangle([x0, y0, x1, y1], fill=210)

    for cx, cy, rx, ry in spec.get("stone_ellipses", []):
        ds.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=200)

    # Straight or gentle winding village brook
    brook_pts: list[tuple[float, float]] = []
    bx_base = float(spec.get("brook_x", 1855.0))
    brook_half_w = int(spec.get("brook_half_w", 48))
    brook_amp = float(spec.get("brook_amp", 18.0))
    for py in range(-20, height + 21, 20):
        bx = bx_base + brook_amp * math.sin(py * 0.0052) + 8.0 * math.cos(py * 0.011)
        brook_pts.append((bx, float(py)))
    _paint_polyline_band(dirt, brook_pts, brook_half_w + 26, 224)  # Sandy creek shoulder
    _paint_polyline_band(water, brook_pts, brook_half_w, 255)      # Water channel

    rng = np.random.default_rng(77)
    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
    wave = (
        0.55 * np.sin(xx * 0.032 + yy * 0.024)
        + 0.30 * np.cos(xx * 0.075 - yy * 0.060)
        + 0.15 * rng.normal(0.0, 1.0, size=(height, width)).astype(np.float32)
    )

    # Tight blur (radius=7) keeps streets straight and purposeful while preventing pixelated stair edges
    r_arr = np.asarray(dirt.filter(ImageFilter.GaussianBlur(radius=7)), dtype=np.float32) / 255.0
    g_arr = np.asarray(stone.filter(ImageFilter.GaussianBlur(radius=6)), dtype=np.float32) / 255.0
    b_arr = np.asarray(water.filter(ImageFilter.GaussianBlur(radius=6)), dtype=np.float32) / 255.0

    r_arr = np.clip(r_arr + 0.05 * wave * (r_arr > 0.08) * (r_arr < 0.92), 0.0, 1.0)
    g_arr = np.clip(g_arr + 0.04 * wave * (g_arr > 0.08) * (g_arr < 0.92), 0.0, 1.0)

    out_rgb = np.stack([r_arr, g_arr, b_arr], axis=2)
    out_u8 = np.clip(np.round(out_rgb * 255.0), 0, 255).astype(np.uint8)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(out_u8, mode="RGB").save(out_path)
    return out_path


def build_layouts_compare_strip(
    items: list[tuple[str, Path, int]],
    out_path: Path,
) -> Image.Image:
    """Assemble 3 layout options side-by-side into a 1920x720 labeled comparison board."""
    board = Image.new("RGB", (1920, 720), (18, 20, 26))
    font = load_font(18)
    sub_font = load_font(13)
    cell_w, cell_h = 640, 410  # Exact 2000:1280 aspect ratio inside 640x720 slot (zoom + overview)

    for idx, (title, img_path, crop_cx) in enumerate(items[:3]):
        x_base = idx * 640
        with Image.open(img_path) as raw_im:
            rgb_im = raw_im.convert("RGB")
        # Top half: full 2000x1280 scaled to 640x410 overview; Bottom half: crisp 1:1 center detail crop (640x270)
        overview = rgb_im.resize((cell_w, cell_h), Image.Resampling.BOX)
        x0 = max(0, min(rgb_im.width - 640, int(crop_cx) - 320))
        crop_cy = 670
        detail = rgb_im.crop((x0, crop_cy - 135, x0 + 640, crop_cy + 135))

        slot = Image.new("RGBA", (640, 720), (24, 27, 34, 255))
        slot.paste(overview.convert("RGBA"), (0, 36))
        slot.paste(detail.convert("RGBA"), (0, 448))

        d = ImageDraw.Draw(slot)
        d.rectangle([0, 0, 639, 36], fill=(16, 18, 24, 255))
        d.text((12, 8), title, fill=(242, 232, 204, 255), font=font)
        d.rectangle([0, 446, 639, 448], fill=(82, 88, 102, 255))
        d.rectangle([6, 452, 212, 474], fill=(16, 18, 24, 210))
        d.text((12, 456), "1:1 Pixel-HD Detail Crop", fill=(210, 224, 235, 255), font=sub_font)
        d.rectangle([0, 0, 639, 719], outline=(72, 78, 92, 255), width=2)
        board.paste(slot.convert("RGB"), (x_base, 0))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    board.save(out_path)
    return board


def build_terrain_weight_map(
    nav_json_path: Path,
    out_path: Path,
    width: int = 2000,
    height: int = 1280,
) -> Path:
    """Generate RGB terrain splat map (R=packed earth road/plaza, G=cobble apron, B=stream)."""
    nav = json.loads(nav_json_path.read_text(encoding="utf-8"))
    dirt = Image.new("L", (width, height), 0)
    stone = Image.new("L", (width, height), 0)
    water = Image.new("L", (width, height), 0)

    dd = ImageDraw.Draw(dirt)
    ds = ImageDraw.Draw(stone)

    # Main central earth plaza matching safe_spawn courtyard
    dd.rounded_rectangle([620, 445, 1345, 860], radius=110, fill=245)

    # Organic earth roads aligned to navigation.json pathways and service zones
    roads = [
        ([(1000, 0), (1000, 470)], 68),         # North pass + Martial hall approach
        ([(1000, 820), (1000, 1280)], 68),      # South road through rustic timber gate
        ([(660, 710), (350, 710), (270, 835)], 54),   # West forge + ore spur
        ([(730, 560), (520, 520), (370, 550)], 48),   # NW clinic + herb spur
        ([(1310, 650), (1540, 645), (1735, 655)], 54), # East tavern boardwalk road
        ([(740, 490), (740, 435)], 40),         # Rare lingzhi gather spur
    ]
    for pts, rad in roads:
        _paint_polyline_band(dirt, pts, rad, 240)

    # Open compacted-earth SE Relay clearing for prop_tieu_xa
    dd.ellipse([1165, 755, 1555, 975], fill=250)

    # Gravel/worn-stone aprons at key entrances & service stations (never flat concrete)
    ds.rounded_rectangle([820, 420, 1180, 545], radius=45, fill=215)  # Martial hall forecourt
    ds.ellipse([435, 640, 635, 775], fill=200)                       # Forge hearth pad
    ds.ellipse([395, 455, 575, 550], fill=185)                       # Clinic veranda pad
    ds.rounded_rectangle([1260, 585, 1690, 675], radius=36, fill=195) # Tavern patio
    ds.ellipse([1235, 795, 1465, 925], fill=165)                     # Relay hitching pad

    # Gentle meandering eastern creek strictly east of walkRegions (x > 1775)
    creek_pts: list[tuple[float, float]] = []
    for py in range(-20, height + 21, 20):
        inn_push = 36.0 * math.exp(-((py - 540.0) / 170.0) ** 2)
        cx = 1865.0 + inn_push + 32.0 * math.sin(py * 0.0052) + 14.0 * math.cos(py * 0.011)
        creek_pts.append((cx, float(py)))
    _paint_polyline_band(dirt, creek_pts, 78, 220)   # Sandy shore margin
    _paint_polyline_band(water, creek_pts, 48, 255)  # Creek channel

    # Subtle deterministic organic edge breakup so plaza boundaries look natural in grass
    rng = np.random.default_rng(42)
    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
    wave = (
        0.55 * np.sin(xx * 0.025 + yy * 0.018)
        + 0.30 * np.cos(xx * 0.062 - yy * 0.049)
        + 0.15 * rng.normal(0.0, 1.0, size=(height, width)).astype(np.float32)
    )

    from PIL import ImageFilter

    r_arr = np.asarray(dirt.filter(ImageFilter.GaussianBlur(radius=22)), dtype=np.float32) / 255.0
    g_arr = np.asarray(stone.filter(ImageFilter.GaussianBlur(radius=16)), dtype=np.float32) / 255.0
    b_arr = np.asarray(water.filter(ImageFilter.GaussianBlur(radius=10)), dtype=np.float32) / 255.0

    r_arr = np.clip(r_arr + 0.07 * wave * (r_arr > 0.08) * (r_arr < 0.92), 0.0, 1.0)
    g_arr = np.clip(g_arr + 0.05 * wave * (g_arr > 0.08) * (g_arr < 0.92), 0.0, 1.0)

    # Ensure navigation spawns stay 100% inside compacted dirt/stone
    for sp in nav.get("spawns", []):
        sx, sy = int(round(sp["point"]["x"])), int(round(sp["point"]["y"]))
        y0, y1 = max(0, sy - 40), min(height, sy + 40)
        x0, x1 = max(0, sx - 40), min(width, sx + 40)
        r_arr[y0:y1, x0:x1] = np.maximum(r_arr[y0:y1, x0:x1], 0.85)

    out_rgb = np.stack([r_arr, g_arr, b_arr], axis=2)
    out_u8 = np.clip(np.round(out_rgb * 255.0), 0, 255).astype(np.uint8)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(out_u8, mode="RGB").save(out_path)
    return out_path


def downsample_premultiplied_box(
    raw_im: Image.Image,
    target_w: int,
    target_h: int,
    alpha_thresh: float = 0.38,
    strip_orphans: bool = True,
) -> tuple[np.ndarray, np.ndarray]:
    """2x premultiplied BOX downsample matching wuxia_pipeline.level_b_core.prepare_pixel_frame."""
    arr = np.asarray(raw_im.convert("RGBA"), dtype=np.float32) / 255.0
    a = arr[:, :, 3]
    rgb_pm = arr[:, :, :3] * a[:, :, None]

    def resize_box(ch: np.ndarray) -> np.ndarray:
        return np.asarray(
            Image.fromarray(ch, mode="F").resize((target_w, target_h), Image.Resampling.BOX),
            dtype=np.float32,
        )

    a_rs = np.clip(resize_box(a), 0.0, 1.0)
    valid = a_rs > 0.05
    denom = np.where(valid, a_rs, 1.0)
    r = np.where(valid, resize_box(rgb_pm[:, :, 0]) / denom, 0.0)
    g = np.where(valid, resize_box(rgb_pm[:, :, 1]) / denom, 0.0)
    b = np.where(valid, resize_box(rgb_pm[:, :, 2]) / denom, 0.0)
    rgb = np.clip(np.stack([r, g, b], axis=2), 0.0, 1.0)

    mask = a_rs >= alpha_thresh
    if strip_orphans:
        nb = np.zeros_like(mask, dtype=bool)
        nb[1:, :] |= mask[:-1, :]
        nb[:-1, :] |= mask[1:, :]
        nb[:, 1:] |= mask[:, :-1]
        nb[:, :-1] |= mask[:, 1:]
        mask = mask & nb
    return rgb, mask


def apply_pixel_hd_cluster_and_grade(
    rgb: np.ndarray,
    mask: np.ndarray,
    sat_boost: float = 1.20,
    contrast_boost: float = 1.14,
    crease_atten: float = 0.87,
) -> np.ndarray:
    """Apply level_b_core directional cluster smooth, cool-warm AgX grade, and crease emphasis."""
    h, w, _ = rgb.shape
    acc = np.zeros_like(rgb)
    cnt = np.zeros((h, w), dtype=np.float32)
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        ys_dst = slice(max(0, dy), h + min(0, dy))
        xs_dst = slice(max(0, dx), w + min(0, dx))
        ys_src = slice(max(0, -dy), h + min(0, -dy))
        xs_src = slice(max(0, -dx), w + min(0, -dx))
        m_nb = mask[ys_src, xs_src] & mask[ys_dst, xs_dst]
        diff = rgb[ys_src, xs_src] - rgb[ys_dst, xs_dst]
        dist = np.sqrt(np.sum(diff * diff, axis=2))
        keep = m_nb & (dist < 0.14)
        acc[ys_dst, xs_dst] += rgb[ys_src, xs_src] * keep[:, :, None]
        cnt[ys_dst, xs_dst] += keep.astype(np.float32)

    has_sim = mask & (cnt > 0)
    mean_nb = np.where(has_sim[:, :, None], acc / np.maximum(cnt[:, :, None], 1.0), rgb)
    out = np.where(has_sim[:, :, None], 0.68 * rgb + 0.32 * mean_nb, rgb)

    lum = 0.299 * out[:, :, 0] + 0.587 * out[:, :, 1] + 0.114 * out[:, :, 2]
    lum_c = np.clip(0.45 + (lum - 0.45) * contrast_boost, 0.0, 1.0)
    out = np.clip(lum_c[:, :, None] + (out - lum[:, :, None]) * sat_boost, 0.0, 1.0)

    w_sh = np.clip((0.35 - lum_c) / 0.35, 0.0, 1.0)
    w_hi = np.clip((lum_c - 0.60) / 0.40, 0.0, 1.0)
    out[:, :, 0] = out[:, :, 0] - 0.012 * w_sh + 0.025 * w_hi
    out[:, :, 1] = out[:, :, 1] + 0.014 * w_hi
    out[:, :, 2] = out[:, :, 2] + 0.028 * w_sh - 0.015 * w_hi
    out = np.clip(out, 0.0, 1.0)

    if crease_atten < 1.0:
        lum_now = 0.299 * out[:, :, 0] + 0.587 * out[:, :, 1] + 0.114 * out[:, :, 2]
        max_nb_lum = np.zeros_like(lum_now)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ys_dst = slice(max(0, dy), h + min(0, dy))
            xs_dst = slice(max(0, dx), w + min(0, dx))
            ys_src = slice(max(0, -dy), h + min(0, -dy))
            xs_src = slice(max(0, -dx), w + min(0, -dx))
            nb_lum = np.where(mask[ys_src, xs_src], lum_now[ys_src, xs_src], 0.0)
            max_nb_lum[ys_dst, xs_dst] = np.maximum(max_nb_lum[ys_dst, xs_dst], nb_lum)
        crease = mask & ((max_nb_lum - lum_now) > 0.22) & (lum_now < 0.52)
        out = np.where(crease[:, :, None], out * crease_atten, out)

    return np.where(mask[:, :, None], np.clip(out, 0.0, 1.0), 0.0)


def quantize_image_chunked(
    rgb: np.ndarray,
    mask: np.ndarray,
    colors: int,
    with_outline: bool = False,
    chunk_rows: int = 128,
) -> np.ndarray:
    """Adaptive MEDIANCUT palette quantization (no dither) with optional 1px sel-out outline."""
    pal = build_master_palette([(rgb, mask)], colors=colors)
    h, w, _ = rgb.shape
    out_rgba = np.zeros((h, w, 4), dtype=np.uint8)
    for y0 in range(0, h, chunk_rows):
        y1 = min(h, y0 + chunk_rows)
        sub_mask = mask[y0:y1, :]
        if not np.any(sub_mask):
            continue
        px = np.clip(rgb[y0:y1, :][sub_mask] * 255.0, 0.0, 255.0)
        d = px[:, None, :] - pal[None, :, :]
        dist = 0.299 * (d[:, :, 0] ** 2) + 0.587 * (d[:, :, 1] ** 2) + 0.114 * (d[:, :, 2] ** 2)
        q_idx = np.argmin(dist, axis=1)
        sub_out = out_rgba[y0:y1, :]
        sub_out[sub_mask, :3] = np.clip(np.round(pal[q_idx]), 0, 255).astype(np.uint8)
        sub_out[sub_mask, 3] = 255
    if with_outline:
        out_rgba = add_selout_ink_outline(out_rgba, mask)
    return out_rgba


def process_pixel_hd_passes(
    ground_raw_path: Path,
    occluders_raw_path: Path,
    clean_out_path: Path,
    target_w: int = 2000,
    target_h: int = 1280,
) -> Image.Image:
    """Convert raw 4000x2560 ground & occluder Blender passes into clean 2000x1280 Pixel-HD map."""
    with Image.open(ground_raw_path) as gim:
        g_rgb, _ = downsample_premultiplied_box(gim, target_w, target_h, alpha_thresh=0.0, strip_orphans=False)
    g_mask = np.ones((target_h, target_w), dtype=bool)
    g_graded = apply_pixel_hd_cluster_and_grade(g_rgb, g_mask, sat_boost=1.18, contrast_boost=1.12, crease_atten=0.92)
    g_rgba = quantize_image_chunked(g_graded, g_mask, colors=88, with_outline=False)

    with Image.open(occluders_raw_path) as oim:
        o_rgb, o_mask = downsample_premultiplied_box(oim, target_w, target_h, alpha_thresh=0.38, strip_orphans=True)
    o_graded = apply_pixel_hd_cluster_and_grade(o_rgb, o_mask, sat_boost=1.20, contrast_boost=1.14, crease_atten=0.87)
    o_rgba = quantize_image_chunked(o_graded, o_mask, colors=76, with_outline=True)

    comp = Image.alpha_composite(
        Image.fromarray(g_rgba, mode="RGBA"),
        Image.fromarray(o_rgba, mode="RGBA"),
    ).convert("RGB")
    clean_out_path.parent.mkdir(parents=True, exist_ok=True)
    comp.save(clean_out_path)
    return comp


def _load_pack_frame(
    packs_root: Path,
    pack_id: str,
    action: str,
    direction: str,
    frame_idx: int = 0,
) -> tuple[Image.Image, dict[str, float]]:
    manifest = json.loads((packs_root / pack_id / "manifest.json").read_text(encoding="utf-8"))
    cell_size = int(manifest.get("cellSize", CELL_SIZE))
    foot = manifest.get("footPivot", compute_foot_pivot())
    rel = manifest["actions"][action]["directions"][direction]["composite"]
    sheet = Image.open(packs_root / pack_id / rel).convert("RGBA")
    x0 = frame_idx * cell_size
    frame = sheet.crop((x0, 0, x0 + cell_size, cell_size))
    return frame, {"x": float(foot["x"]), "y": float(foot["y"])}


def _cast_directional_shadow(
    canvas: Image.Image,
    sprite: Image.Image,
    cx: int,
    foot_y: int,
    foot_pivot: dict[str, float],
    contact_rx: int,
    contact_ry: int,
) -> Image.Image:
    """Project directional ground shadow aligned to KeyWarmSun plus tight contact shadow."""
    w, h = sprite.size
    px_origin = int(round(cx - w * foot_pivot["x"]))
    py_origin = int(round(foot_y - h * foot_pivot["y"]))
    foot_local_y = foot_pivot["y"] * h

    alpha = np.asarray(sprite, dtype=np.uint8)[:, :, 3] > 128
    ys, xs = np.nonzero(alpha)

    sh_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    sh_draw = ImageDraw.Draw(sh_layer)
    # Soft ambient occlusion anchor directly beneath feet/wheels
    sh_draw.ellipse(
        [cx - contact_rx, foot_y - contact_ry, cx + contact_rx, foot_y + contact_ry],
        fill=(20, 22, 28, 72),
    )

    if len(ys) > 0:
        h_above = np.maximum(0.0, foot_local_y - ys.astype(np.float32))
        sx = np.rint(px_origin + xs.astype(np.float32) + SUN_SHADOW_DX_PER_PX * h_above).astype(np.int32)
        sy = np.rint(foot_y + SUN_SHADOW_DY_PER_PX * h_above).astype(np.int32)
        valid = (sx >= 0) & (sx < canvas.width) & (sy >= 0) & (sy < canvas.height)
        sx = sx[valid]
        sy = sy[valid]
        sh_arr = np.asarray(sh_layer, dtype=np.uint8).copy()
        sh_arr[sy, sx, 0] = 22
        sh_arr[sy, sx, 1] = 24
        sh_arr[sy, sx, 2] = 32
        sh_arr[sy, sx, 3] = np.maximum(sh_arr[sy, sx, 3], 86)
        sh_layer = Image.fromarray(sh_arr, mode="RGBA")

    return Image.alpha_composite(canvas, sh_layer)


def composite_grounded_sprites(
    clean_map_im: Image.Image,
    packs_root: Path,
    with_chars_out_path: Path,
    placements: list[dict[str, Any]] | None = None,
) -> Image.Image:
    """Composite Level B sprites with Blender-sun-aligned ground shadows onto clean Pixel-HD map."""
    if placements is None:
        placements = [
            {"pack_id": "mob_moc_nhan_za001", "action": "idle", "dir": "south-east", "frame": 0, "cx": 945, "foot_y": 500, "rx": 14, "ry": 6},
            {"pack_id": "mob_dong_nhan_za001", "action": "idle", "dir": "south-west", "frame": 0, "cx": 1055, "foot_y": 505, "rx": 14, "ry": 6},
            {"pack_id": "vo_mon_nu_dd001", "action": "idle", "dir": "south-east", "frame": 0, "cx": 925, "foot_y": 740, "rx": 13, "ry": 6},
            {"pack_id": "vo_mon_nam_ba026", "action": "idle", "dir": "south-east", "frame": 0, "cx": 1000, "foot_y": 748, "rx": 14, "ry": 6},
            {"pack_id": "mob_son_tac_bc003", "action": "idle", "dir": "south-west", "frame": 0, "cx": 1105, "foot_y": 738, "rx": 14, "ry": 6},
            {"pack_id": "prop_tieu_xa", "action": "idle", "dir": "south-east", "frame": 0, "cx": 1355, "foot_y": 865, "rx": 36, "ry": 14},
        ]

    # Sort back-to-front by foot_y so depth ordering stays strictly 2.5D isometric
    ordered = sorted(placements, key=lambda p: float(p["foot_y"]))
    loaded: list[tuple[dict[str, Any], Image.Image, dict[str, float]]] = []
    for pl in ordered:
        sp, foot = _load_pack_frame(packs_root, pl["pack_id"], pl["action"], pl["dir"], int(pl["frame"]))
        loaded.append((pl, sp, foot))

    canvas = clean_map_im.convert("RGBA")
    for pl, sp, foot in loaded:
        canvas = _cast_directional_shadow(
            canvas,
            sp,
            int(pl["cx"]),
            int(pl["foot_y"]),
            foot,
            int(pl.get("rx", 14)),
            int(pl.get("ry", 6)),
        )
    for pl, sp, foot in loaded:
        paste_pivot(canvas, sp, int(pl["cx"]), int(pl["foot_y"]), pivot_y=foot["y"])

    out_rgb = canvas.convert("RGB")
    with_chars_out_path.parent.mkdir(parents=True, exist_ok=True)
    out_rgb.save(with_chars_out_path)
    return out_rgb


def build_zoom_proof(
    with_chars_im: Image.Image,
    zoom_out_path: Path,
    panels: list[tuple[str, int, int]] | None = None,
) -> Image.Image:
    """Build 1920x720 (3 x 640x720) 2x NEAREST zoomed proof of characters grounded on terrain."""
    if panels is None:
        panels = [
            ("1. Central Plaza (dd001 + ba026 + bc003)", 835, 515),
            ("2. Martial Hall Forecourt (za001 Wood + Bronze)", 840, 315),
            ("3. SE Relay Clearing (prop_tieu_xa + Timber Gate)", 1130, 665),
        ]

    crop_w, crop_h = 320, 360
    board = Image.new("RGB", (1920, 720), (18, 20, 26))
    font = load_font(18)

    for idx, (label, x0, y0) in enumerate(panels[:3]):
        cx0 = max(0, min(with_chars_im.width - crop_w, int(x0)))
        cy0 = max(0, min(with_chars_im.height - crop_h, int(y0)))
        crop = with_chars_im.crop((cx0, cy0, cx0 + crop_w, cy0 + crop_h))
        up = crop.resize((640, 720), Image.Resampling.NEAREST).convert("RGBA")

        bar = Image.new("RGBA", (640, 34), (16, 18, 24, 205))
        up.alpha_composite(bar, (0, 0))
        d = ImageDraw.Draw(up)
        d.text((12, 7), label, fill=(240, 232, 208, 255), font=font)
        d.rectangle([0, 0, 639, 719], outline=(70, 76, 88, 255), width=2)
        board.paste(up.convert("RGB"), (idx * 640, 0))

    zoom_out_path.parent.mkdir(parents=True, exist_ok=True)
    board.save(zoom_out_path)
    return board
