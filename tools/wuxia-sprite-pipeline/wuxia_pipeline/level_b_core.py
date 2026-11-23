"""Level B (128px Hi-Bit Pixel) downsampling, binary alpha hygiene, palette LUT,
3-layer compositor, sprite-strip packing, and MCS manifest builder.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Sequence

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from .constants import CELL_SIZE, DIRECTION_YAW_DEG, SCHEMA_VERSION, compute_foot_pivot

_PACK_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")
_SAFE_SEGMENT_RE = re.compile(r"^[A-Za-z0-9._-]+$")


def load_font(size: int) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
    """Load a bold readable Windows font for optional preview boards, falling back cleanly."""
    for p in (
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\arial.ttf",
    ):
        if Path(p).is_file():
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def prepare_pixel_frame(raw_im: Image.Image, target_res: int = CELL_SIZE) -> tuple[np.ndarray, np.ndarray]:
    """Premultiplied BOX downsample, hard binary alpha, orphan removal, cluster smoothing, and grading."""
    if target_res <= 0:
        raise ValueError(f"target_res must be positive, got {target_res}")

    arr = np.asarray(raw_im.convert("RGBA"), dtype=np.float32) / 255.0
    a = arr[:, :, 3]
    rgb_pm = arr[:, :, :3] * a[:, :, None]

    def resize_box(ch: np.ndarray) -> np.ndarray:
        return np.asarray(
            Image.fromarray(ch, mode="F").resize((target_res, target_res), Image.Resampling.BOX),
            dtype=np.float32,
        )

    a_rs = np.clip(resize_box(a), 0.0, 1.0)
    valid = a_rs > 0.05
    denom = np.where(valid, a_rs, 1.0)
    r = np.where(valid, resize_box(rgb_pm[:, :, 0]) / denom, 0.0)
    g = np.where(valid, resize_box(rgb_pm[:, :, 1]) / denom, 0.0)
    b = np.where(valid, resize_box(rgb_pm[:, :, 2]) / denom, 0.0)
    rgb = np.clip(np.stack([r, g, b], axis=2), 0.0, 1.0)

    mask = a_rs >= 0.38
    nb = np.zeros_like(mask, dtype=bool)
    nb[1:, :] |= mask[:-1, :]
    nb[:-1, :] |= mask[1:, :]
    nb[:, 1:] |= mask[:, :-1]
    nb[:, :-1] |= mask[:, 1:]
    mask = mask & nb

    acc = np.zeros_like(rgb)
    cnt = np.zeros((target_res, target_res), dtype=np.float32)
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        ys_dst = slice(max(0, dy), target_res + min(0, dy))
        xs_dst = slice(max(0, dx), target_res + min(0, dx))
        ys_src = slice(max(0, -dy), target_res + min(0, -dy))
        xs_src = slice(max(0, -dx), target_res + min(0, -dx))
        m_nb = mask[ys_src, xs_src] & mask[ys_dst, xs_dst]
        diff = rgb[ys_src, xs_src] - rgb[ys_dst, xs_dst]
        dist = np.sqrt(np.sum(diff * diff, axis=2))
        keep = m_nb & (dist < 0.14)
        acc[ys_dst, xs_dst] += rgb[ys_src, xs_src] * keep[:, :, None]
        cnt[ys_dst, xs_dst] += keep.astype(np.float32)

    has_sim = mask & (cnt > 0)
    mean_nb = np.where(has_sim[:, :, None], acc / np.maximum(cnt[:, :, None], 1.0), rgb)
    rgb = np.where(has_sim[:, :, None], 0.68 * rgb + 0.32 * mean_nb, rgb)

    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    lum_c = np.clip(0.45 + (lum - 0.45) * 1.14, 0.0, 1.0)
    rgb = np.clip(lum_c[:, :, None] + (rgb - lum[:, :, None]) * 1.20, 0.0, 1.0)

    w_sh = np.clip((0.35 - lum_c) / 0.35, 0.0, 1.0)
    w_hi = np.clip((lum_c - 0.60) / 0.40, 0.0, 1.0)
    rgb[:, :, 0] = rgb[:, :, 0] - 0.012 * w_sh + 0.025 * w_hi
    rgb[:, :, 1] = rgb[:, :, 1] + 0.014 * w_hi
    rgb[:, :, 2] = rgb[:, :, 2] + 0.028 * w_sh - 0.015 * w_hi
    rgb = np.clip(rgb, 0.0, 1.0)

    lum_now = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    max_nb_lum = np.zeros_like(lum_now)
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        ys_dst = slice(max(0, dy), target_res + min(0, dy))
        xs_dst = slice(max(0, dx), target_res + min(0, dx))
        ys_src = slice(max(0, -dy), target_res + min(0, -dy))
        xs_src = slice(max(0, -dx), target_res + min(0, -dx))
        nb_lum = np.where(mask[ys_src, xs_src], lum_now[ys_src, xs_src], 0.0)
        max_nb_lum[ys_dst, xs_dst] = np.maximum(max_nb_lum[ys_dst, xs_dst], nb_lum)

    crease = mask & ((max_nb_lum - lum_now) > 0.22) & (lum_now < 0.52)
    rgb = np.where(crease[:, :, None], rgb * 0.87, rgb)
    rgb = np.where(mask[:, :, None], np.clip(rgb, 0.0, 1.0), 0.0)
    return rgb, mask


def build_master_palette(
    prep_list: Sequence[tuple[np.ndarray, np.ndarray]],
    colors: int = 36,
) -> np.ndarray:
    """Build a character/slot-locked palette weighting warm skin and saturated trims higher."""
    if colors < 1 or colors > 256:
        raise ValueError(f"colors must be in [1, 256], got {colors}")

    chunks = []
    for rgb, mask in prep_list:
        px = rgb[mask]
        if len(px) == 0:
            continue
        cmax = np.max(px, axis=1)
        cmin = np.min(px, axis=1)
        sat = np.where(cmax > 1e-4, (cmax - cmin) / np.maximum(cmax, 1e-4), 0.0)
        skin_mask = (px[:, 0] > px[:, 1]) & (px[:, 1] > px[:, 2]) & (px[:, 0] > 0.38) & ((px[:, 0] - px[:, 2]) > 0.08)
        weights = np.where(skin_mask, 3, np.where(sat > 0.14, 2, 1))
        chunks.append(np.repeat(px, weights, axis=0))

    if not chunks:
        return np.array([[22.0, 19.0, 26.0]], dtype=np.float32)

    pooled = np.concatenate(chunks, axis=0)
    pooled_u8 = np.clip(np.round(pooled * 255.0), 0, 255).astype(np.uint8)
    w = 256
    n = len(pooled_u8)
    h = (n + w - 1) // w
    pad = h * w - n
    if pad > 0:
        pooled_u8 = np.vstack([pooled_u8, np.repeat(pooled_u8[-1:], pad, axis=0)])
    pool_im = Image.fromarray(pooled_u8.reshape(h, w, 3), mode="RGB")
    pal_im = pool_im.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    used_indices = np.unique(np.asarray(pal_im))
    pal_table = np.asarray(pal_im.getpalette(), dtype=np.float32).reshape(-1, 3)
    return pal_table[used_indices]


def add_selout_ink_outline(rgba_in: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Apply a single-pixel 4-connected selective-out dark ink outline around the binary mask."""
    h, w = mask.shape
    out_rgba = rgba_in.copy()
    rgb_f = out_rgba[:, :, :3].astype(np.float32)
    adj_sum = np.zeros((h, w, 3), dtype=np.float32)
    adj_cnt = np.zeros((h, w), dtype=np.float32)
    has_nb = np.zeros((h, w), dtype=bool)
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        ys_dst = slice(max(0, dy), h + min(0, dy))
        xs_dst = slice(max(0, dx), w + min(0, dx))
        ys_src = slice(max(0, -dy), h + min(0, -dy))
        xs_src = slice(max(0, -dx), w + min(0, -dx))
        m_src = mask[ys_src, xs_src]
        has_nb[ys_dst, xs_dst] |= m_src
        adj_sum[ys_dst, xs_dst] += rgb_f[ys_src, xs_src] * m_src[:, :, None]
        adj_cnt[ys_dst, xs_dst] += m_src.astype(np.float32)

    outline = (~mask) & has_nb
    if np.any(outline):
        mean_adj = adj_sum[outline] / np.maximum(adj_cnt[outline][:, None], 1.0)
        ink_base = np.array([22.0, 19.0, 26.0], dtype=np.float32)
        sel_out = np.clip(np.round(0.24 * mean_adj + 0.76 * ink_base), 0, 255).astype(np.uint8)
        out_rgba[outline, :3] = sel_out
        out_rgba[outline, 3] = 255
    return out_rgba


def quantize_frame_indices(
    rgb: np.ndarray,
    mask: np.ndarray,
    palette_f32: np.ndarray,
    with_outline: bool = False,
) -> tuple[np.ndarray, np.ndarray]:
    """Quantize masked pixels into the locked palette and return (RGBA uint8, index map)."""
    h, w = mask.shape
    out_rgba = np.zeros((h, w, 4), dtype=np.uint8)
    idx_map = np.full((h, w), -1, dtype=np.int32)
    if np.any(mask):
        px = np.clip(rgb[mask] * 255.0, 0.0, 255.0)
        d = px[:, None, :] - palette_f32[None, :, :]
        dist = 0.299 * (d[:, :, 0] ** 2) + 0.587 * (d[:, :, 1] ** 2) + 0.114 * (d[:, :, 2] ** 2)
        q_idx = np.argmin(dist, axis=1)
        idx_map[mask] = q_idx
        out_rgba[mask, :3] = np.clip(np.round(palette_f32[q_idx]), 0, 255).astype(np.uint8)
        out_rgba[mask, 3] = 255
    if with_outline:
        out_rgba = add_selout_ink_outline(out_rgba, mask)
    return out_rgba, idx_map


def build_crimson_gold_palette(body_pal_f32: np.ndarray) -> np.ndarray:
    """0-KB palette swap LUT: dark coat -> crimson martial robe, jade sash -> gold-amber, keep skin."""
    swapped = body_pal_f32.copy()
    for i in range(len(swapped)):
        r, g, b = swapped[i]
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        is_skin = (r > g > b) and ((r - b) > 18.0) and (r > 95.0)
        if is_skin:
            continue
        is_jade_sash = ((g - r) > 10.0 or (b - r) > 14.0) and g >= r and lum > 38.0
        if is_jade_sash:
            swapped[i, 0] = min(246.0, lum * 1.42 + 46.0)
            swapped[i, 1] = min(215.0, lum * 1.12 + 22.0)
            swapped[i, 2] = max(14.0, lum * 0.36)
        else:
            swapped[i, 0] = min(230.0, lum * 1.95 + 34.0)
            swapped[i, 1] = max(12.0, lum * 0.54)
            swapped[i, 2] = max(16.0, lum * 0.58)
    return swapped


def apply_palette_lut(idx_map: np.ndarray, pal_f32: np.ndarray) -> np.ndarray:
    """Materialize an RGBA uint8 image directly from cached palette indices (-1 = transparent)."""
    h, w = idx_map.shape
    out = np.zeros((h, w, 4), dtype=np.uint8)
    m = idx_map >= 0
    if np.any(m):
        out[m, :3] = np.clip(np.round(pal_f32[idx_map[m]]), 0, 255).astype(np.uint8)
        out[m, 3] = 255
    return out


def composite_modular_layers(
    body_rgba: np.ndarray | None,
    head_rgba: np.ndarray | None = None,
    weapon_rgba: np.ndarray | None = None,
) -> Image.Image:
    """Pure 2D runtime composition: Body -> Head/Hair -> Weapon, then ONE unified 1px sel-out outline."""
    first = next((layer for layer in (body_rgba, head_rgba, weapon_rgba) if layer is not None), None)
    if first is None:
        raise ValueError("At least one modular layer must be provided")
    h, w = first.shape[:2]
    comp = np.zeros((h, w, 4), dtype=np.uint8)
    comb_mask = np.zeros((h, w), dtype=bool)
    for layer in (body_rgba, head_rgba, weapon_rgba):
        if layer is None:
            continue
        if layer.shape[:2] != (h, w):
            raise ValueError(f"Layer shape mismatch: expected {(h, w)}, got {layer.shape[:2]}")
        m = layer[:, :, 3] > 0
        comp[m] = layer[m]
        comb_mask |= m
    outlined = add_selout_ink_outline(comp, comb_mask)
    return Image.fromarray(outlined, mode="RGBA")


def assert_frame_hygiene(rgba: np.ndarray, label: str = "frame", check_border_clip: bool = True) -> None:
    """Enforce Level B binary alpha {0, 255} and zero border-clipped opaque pixels."""
    if rgba.ndim != 3 or rgba.shape[2] != 4:
        raise ValueError(f"{label}: expected HxWx4 RGBA array, got {rgba.shape}")
    alpha = rgba[:, :, 3]
    unique_a = set(np.unique(alpha).tolist())
    if not unique_a.issubset({0, 255}):
        raise ValueError(f"{label}: non-binary alpha values detected: {sorted(unique_a)}")
    if check_border_clip and (
        alpha[0, :].max() > 0 or alpha[-1, :].max() > 0 or alpha[:, 0].max() > 0 or alpha[:, -1].max() > 0
    ):
        raise ValueError(f"{label}: opaque pixel touches canvas border")


def build_horizontal_sprite_sheet(frames: Sequence[Image.Image]) -> Image.Image:
    """Pack uniform RGBA frames left-to-right into a single horizontal strip (N*W x H)."""
    if not frames:
        raise ValueError("Cannot pack empty frame sequence into a sprite sheet")
    w, h = frames[0].size
    if w <= 0 or h <= 0:
        raise ValueError(f"Invalid frame dimensions: {(w, h)}")
    sheet = Image.new("RGBA", (w * len(frames), h), (0, 0, 0, 0))
    for idx, fr in enumerate(frames):
        if fr.size != (w, h):
            raise ValueError(f"Frame {idx} size {fr.size} mismatches expected {(w, h)}")
        sheet.paste(fr.convert("RGBA"), (idx * w, 0))
    return sheet


def scale_pixel_nearest(sp: Image.Image, factor: int) -> Image.Image:
    if factor == 1:
        return sp
    return sp.resize((sp.width * factor, sp.height * factor), Image.Resampling.NEAREST)


def paste_pivot(canvas: Image.Image, sp: Image.Image, cx: int, foot_y: int, pivot_y: float | None = None) -> None:
    foot = compute_foot_pivot()
    py_norm = foot["y"] if pivot_y is None else pivot_y
    px = int(round(cx - sp.width * foot["x"]))
    py = int(round(foot_y - sp.height * py_norm))
    canvas.alpha_composite(sp, (px, py))


def draw_pixel_shadow(canvas: Image.Image, cx: int, foot_y: int, rx: int, ry: int) -> Image.Image:
    sh = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(sh)
    d.ellipse([cx - rx, foot_y - ry, cx + rx, foot_y + ry], fill=(16, 13, 10, 80))
    d.ellipse([cx - int(rx * 0.65), foot_y - int(ry * 0.65), cx + int(rx * 0.65), foot_y + int(ry * 0.65)], fill=(14, 11, 9, 88))
    return Image.alpha_composite(canvas, sh)


def quantize_gif_sequence(rgb_frames: Sequence[Image.Image], colors: int = 128) -> list[Image.Image]:
    if not rgb_frames:
        return []
    sample_count = min(6, len(rgb_frames))
    if sample_count == 1:
        indices = [0]
    else:
        indices = sorted({int(round(i * (len(rgb_frames) - 1) / (sample_count - 1))) for i in range(sample_count)})
    samples = [rgb_frames[idx] for idx in indices]
    w, h = samples[0].size
    montage = Image.new("RGB", (w * len(samples), h))
    for i, fr in enumerate(samples):
        montage.paste(fr, (i * w, 0))
    master_pal = montage.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    return [fr.quantize(palette=master_pal, dither=Image.Dither.NONE) for fr in rgb_frames]


def is_safe_relative_png_path(rel_path: str) -> bool:
    """Validate relative POSIX PNG path without traversal or drive specifiers."""
    if not isinstance(rel_path, str) or not rel_path:
        return False
    if rel_path.startswith("/") or "\\" in rel_path or ":" in rel_path or "\x00" in rel_path:
        return False
    if not rel_path.lower().endswith(".png"):
        return False
    parts = rel_path.split("/")
    for seg in parts:
        if not seg or seg in (".", "..") or not _SAFE_SEGMENT_RE.match(seg):
            return False
    return True


def build_pack_manifest(
    pack_id: str,
    display_name: str,
    character_code: str,
    actions: dict[str, dict[str, Any]],
    cell_size: int = CELL_SIZE,
    foot_pivot: dict[str, float] | None = None,
    default_action: str | None = None,
    default_direction: str = "south-east",
    variants: dict[str, list[str]] | None = None,
) -> dict[str, Any]:
    """Construct and validate a canonical MCS-compatible Wuxia sprite pack manifest."""
    if not _PACK_ID_RE.match(pack_id):
        raise ValueError(f"Invalid pack_id '{pack_id}'")
    if not isinstance(cell_size, int) or cell_size < 16 or cell_size > 1024:
        raise ValueError(f"Invalid cell_size '{cell_size}'")
    if default_direction not in DIRECTION_YAW_DEG:
        raise ValueError(f"Invalid default_direction '{default_direction}'")
    if not actions:
        raise ValueError("Manifest actions cannot be empty")

    pivot = dict(foot_pivot) if foot_pivot is not None else compute_foot_pivot()
    for axis in ("x", "y"):
        val = float(pivot[axis])
        if not (0.0 <= val <= 1.0):
            raise ValueError(f"foot_pivot[{axis}] out of [0, 1]: {val}")

    resolved_default_action = default_action if default_action in actions else next(iter(actions.keys()))

    for act_name, act_def in actions.items():
        if int(act_def.get("fps", 0)) < 1 or int(act_def.get("frameCount", 0)) < 1:
            raise ValueError(f"Action '{act_name}' must have positive fps and frameCount")
        dirs = act_def.get("directions", {})
        if not dirs:
            raise ValueError(f"Action '{act_name}' has no directions")
        for dir_key, dir_entry in dirs.items():
            if dir_key not in DIRECTION_YAW_DEG:
                raise ValueError(f"Invalid direction '{dir_key}' in action '{act_name}'")
            comp = dir_entry.get("composite")
            layers = dir_entry.get("layers") or {}
            if not comp and not layers.get("body"):
                raise ValueError(f"Action '{act_name}/{dir_key}' needs 'composite' or 'layers.body'")
            for p_candidate in (comp, layers.get("body"), layers.get("head"), layers.get("weapon")):
                if p_candidate is not None and not is_safe_relative_png_path(p_candidate):
                    raise ValueError(f"Unsafe relative asset path '{p_candidate}' in '{act_name}/{dir_key}'")

    manifest: dict[str, Any] = {
        "schemaVersion": SCHEMA_VERSION,
        "packId": pack_id,
        "displayName": display_name,
        "characterCode": character_code,
        "cellSize": int(cell_size),
        "footPivot": {"x": float(pivot["x"]), "y": float(pivot["y"])},
        "defaultAction": resolved_default_action,
        "defaultDirection": default_direction,
        "actions": actions,
    }
    if variants is not None:
        manifest["variants"] = variants
    return manifest
