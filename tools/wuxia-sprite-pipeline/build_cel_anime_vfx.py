"""Generate the 4 live Wave 1 VFX flipbook packs in Mau 3B Cel Anime NORMAL style.

Publishes identical sheet PNG + .vfx.json manifests to BOTH:
  - art-source/vfx/<vfx_id>/
  - public/assets/vfx/<vfx_id>/
and updates public/assets/vfx/vfx-manifest.json to blendMode="NORMAL".
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import sys
from pathlib import Path
from typing import Any, Callable

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from wuxia_pipeline.constants import VFX_SCHEMA_VERSION  # noqa: E402
from wuxia_pipeline.level_b_core import build_horizontal_sprite_sheet  # noqa: E402

SS_FACTOR = 4
FINAL_SIZE = 128
CANVAS_SIZE = FINAL_SIZE * SS_FACTOR  # 512x512 4x MSAA workspace
FRAME_COUNT = 12

# Mau 3B Five-Element + Physical Cel Anime palette: (name, fill_rgb, outline_rgb, core_rgb).
WUXING_3B_PALETTE: tuple[tuple[str, tuple[int, int, int], tuple[int, int, int], tuple[int, int, int]], ...] = (
    ("Kim", (212, 138, 20), (118, 66, 8), (255, 232, 138)),
    ("Moc", (30, 142, 78), (16, 76, 42), (146, 240, 176)),
    ("Thuy", (29, 111, 209), (16, 56, 118), (146, 222, 255)),
    ("Hoa", (217, 50, 38), (120, 24, 18), (255, 228, 128)),
    ("Tho", (168, 94, 30), (92, 48, 14), (246, 202, 126)),
)


def _rgba(rgb: tuple[int, int, int], alpha: float) -> tuple[int, int, int, int]:
    return (int(rgb[0]), int(rgb[1]), int(rgb[2]), int(np.clip(round(alpha * 255.0), 0, 255)))


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = float(np.clip((x - edge0) / max(1e-6, edge1 - edge0), 0.0, 1.0))
    return t * t * (3.0 - 2.0 * t)


def _ribbon_polygon(
    pts: list[tuple[float, float]],
    widths: list[float],
    offset_fn: Callable[[float], float] | None = None,
) -> list[tuple[float, float]]:
    """Build a closed polygon along a polyline with variable width and normal offset."""
    n = len(pts)
    if n < 2:
        return []
    left: list[tuple[float, float]] = []
    right: list[tuple[float, float]] = []
    for i in range(n):
        x, y = pts[i]
        p_prev = pts[max(0, i - 1)]
        p_next = pts[min(n - 1, i + 1)]
        tx, ty = p_next[0] - p_prev[0], p_next[1] - p_prev[1]
        mag = math.hypot(tx, ty) or 1.0
        nx, ny = -ty / mag, tx / mag
        u = i / max(1, n - 1)
        off = offset_fn(u) if offset_fn is not None else 0.0
        hw = max(0.3, widths[i] * 0.5)
        left.append((x + nx * (off + hw), y + ny * (off + hw)))
        right.append((x + nx * (off - hw), y + ny * (off - hw)))
    return left + list(reversed(right))


def _scale_layer_alpha(layer: Image.Image, alpha_scale: float) -> Image.Image:
    """Scale an already-composited cel layer uniformly so outlines never bleed through fill."""
    if alpha_scale >= 0.999:
        return layer
    if alpha_scale <= 0.005:
        return _new_canvas()
    arr = np.asarray(layer, dtype=np.float32)
    arr[:, :, 3] = np.clip(arr[:, :, 3] * alpha_scale, 0.0, 255.0)
    return Image.fromarray(arr.astype(np.uint8), mode="RGBA")


def _draw_cel_ribbon(
    layer: Image.Image,
    pts: list[tuple[float, float]],
    widths: list[float],
    outline_rgb: tuple[int, int, int],
    fill_rgb: tuple[int, int, int],
    core_rgb: tuple[int, int, int],
    alpha_scale: float = 1.0,
    outline_pad: float = 8.0,
    core_ratio: float = 0.40,
    core_offset_px: float = 0.0,
) -> None:
    """Draw a sharp 3-band Cel Anime ribbon (darkened local-hue outline -> fill -> bright core)."""
    if len(pts) < 3 or alpha_scale <= 0.01:
        return
    sub = _new_canvas()
    d = ImageDraw.Draw(sub)
    w_out = [w + outline_pad if w > 0.5 else 0.0 for w in widths]
    w_core = [max(0.4, w * core_ratio) if w > 1.2 else 0.0 for w in widths]
    poly_out = _ribbon_polygon(pts, w_out)
    poly_fill = _ribbon_polygon(pts, widths)
    poly_core = _ribbon_polygon(pts, w_core, (lambda _u: core_offset_px) if core_offset_px != 0.0 else None)
    if poly_out:
        d.polygon(poly_out, fill=_rgba(outline_rgb, 0.98))
    if poly_fill:
        d.polygon(poly_fill, fill=_rgba(fill_rgb, 1.0))
    if poly_core:
        d.polygon(poly_core, fill=_rgba(core_rgb, 1.0))
    if alpha_scale < 0.999:
        sub = _scale_layer_alpha(sub, alpha_scale)
    layer.alpha_composite(sub)


def _draw_cel_star(
    d: ImageDraw.ImageDraw,
    cx: float,
    cy: float,
    points: int,
    outer_r: float,
    inner_r: float,
    rot_rad: float,
    outline_rgb: tuple[int, int, int],
    fill_rgb: tuple[int, int, int],
    core_rgb: tuple[int, int, int],
    alpha_scale: float = 1.0,
    outline_px: float = 5.0,
) -> None:
    """Draw a crisp multi-point anime star flare with darkened local-hue outline."""
    if outer_r <= 2.0 or alpha_scale <= 0.01:
        return
    total = points * 2
    bands = (
        (outer_r + outline_px, inner_r + outline_px * 0.55, outline_rgb, 0.98),
        (outer_r, inner_r, fill_rgb, 1.0),
        (outer_r * 0.62, inner_r * 0.60, core_rgb, 1.0),
    )
    a_val = float(np.clip(alpha_scale, 0.0, 1.0))
    for ro, ri, col, base_a in bands:
        poly = []
        for k in range(total):
            a = rot_rad + k * (2.0 * math.pi / total)
            rad = ro if k % 2 == 0 else ri
            poly.append((cx + math.cos(a) * rad, cy + math.sin(a) * rad))
        d.polygon(poly, fill=_rgba(col, base_a * a_val))


def _draw_cel_diamond(
    d: ImageDraw.ImageDraw,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    rot_rad: float,
    outline_rgb: tuple[int, int, int],
    fill_rgb: tuple[int, int, int],
    core_rgb: tuple[int, int, int],
    alpha_scale: float = 1.0,
    outline_px: float = 4.0,
) -> None:
    """Draw a crisp 4-point diamond spark with darkened local-hue outline."""
    if rx <= 1.5 or ry <= 1.5 or alpha_scale <= 0.01:
        return
    ca, sa = math.cos(rot_rad), math.sin(rot_rad)
    a_val = float(np.clip(alpha_scale, 0.0, 1.0))
    for sx, sy, col, base_a in (
        (rx + outline_px, ry + outline_px, outline_rgb, 0.98),
        (rx, ry, fill_rgb, 1.0),
        (rx * 0.56, ry * 0.56, core_rgb, 1.0),
    ):
        pts = []
        for lx, ly in ((sx, 0.0), (0.0, sy), (-sx, 0.0), (0.0, -sy)):
            pts.append((cx + lx * ca - ly * sa, cy + lx * sa + ly * ca))
        d.polygon(pts, fill=_rgba(col, base_a * a_val))


def _draw_cel_bamboo_leaf(
    d: ImageDraw.ImageDraw,
    cx: float,
    cy: float,
    angle_rad: float,
    length: float,
    width: float,
    fill_rgb: tuple[int, int, int],
    hi_rgb: tuple[int, int, int],
    outline_rgb: tuple[int, int, int],
    alpha_scale: float = 1.0,
    outline_w: float = 5.5,
) -> None:
    """Draw a pointed Cel Anime bamboo leaf with darkened emerald outline and highlight."""
    if alpha_scale <= 0.01:
        return
    dx, dy = math.cos(angle_rad), math.sin(angle_rad)
    nx, ny = -dy, dx

    def _leaf_poly(hl: float, w: float) -> list[tuple[float, float]]:
        return [
            (cx - dx * hl, cy - dy * hl),
            (cx - dx * hl * 0.35 + nx * w * 0.42, cy - dy * hl * 0.35 + ny * w * 0.42),
            (cx + dx * hl * 0.08 + nx * w * 0.50, cy + dy * hl * 0.08 + ny * w * 0.50),
            (cx + dx * hl * 0.48 + nx * w * 0.32, cy + dy * hl * 0.48 + ny * w * 0.32),
            (cx + dx * hl, cy + dy * hl),
            (cx + dx * hl * 0.48 - nx * w * 0.32, cy + dy * hl * 0.48 - ny * w * 0.32),
            (cx + dx * hl * 0.08 - nx * w * 0.50, cy + dy * hl * 0.08 - ny * w * 0.50),
            (cx - dx * hl * 0.35 - nx * w * 0.42, cy - dy * hl * 0.35 - ny * w * 0.42),
        ]

    a_val = float(np.clip(alpha_scale, 0.0, 1.0))
    d.polygon(_leaf_poly(length * 0.5, width), fill=_rgba(outline_rgb, 0.98 * a_val))
    iw = max(3.0, width - outline_w * 1.4)
    il = max(6.0, length - outline_w * 1.7) * 0.5
    d.polygon(_leaf_poly(il, iw), fill=_rgba(fill_rgb, a_val))
    hi_poly = [
        (cx - dx * il * 0.64, cy - dy * il * 0.64),
        (cx + dx * il * 0.06 + nx * iw * 0.36, cy + dy * il * 0.06 + ny * iw * 0.36),
        (cx + dx * il * 0.72, cy + dy * il * 0.72),
        (cx + dx * il * 0.06 + nx * iw * 0.04, cy + dy * il * 0.06 + ny * iw * 0.04),
    ]
    d.polygon(hi_poly, fill=_rgba(hi_rgb, a_val))


def _new_canvas() -> Image.Image:
    return Image.new("RGBA", (CANVAS_SIZE, CANVAS_SIZE), (0, 0, 0, 0))


def _composite_straight_layer(dst: Image.Image, src: Image.Image) -> Image.Image:
    """Alpha-composite src onto dst cleanly."""
    return Image.alpha_composite(dst, src)


def _finalize_vfx_frame(canvas_512: Image.Image) -> Image.Image:
    """Premultiplied 4x BOX downsample (512 -> 128) + border fade + RGB bleed for clean NORMAL LINEAR."""
    arr = np.asarray(canvas_512.convert("RGBA"), dtype=np.float32) / 255.0
    a = arr[:, :, 3:4]
    pm = np.dstack([arr[:, :, :3] * a, a])

    chans = [
        np.asarray(
            Image.fromarray(pm[:, :, c], mode="F").resize((FINAL_SIZE, FINAL_SIZE), Image.Resampling.BOX),
            dtype=np.float32,
        )
        for c in range(4)
    ]
    a_128 = np.clip(chans[3], 0.0, 1.0)

    # Zero outermost 1px border and gently taper 2nd px so strip neighbors never bleed under LINEAR.
    xs = np.minimum(np.arange(FINAL_SIZE, dtype=np.float32), FINAL_SIZE - 1 - np.arange(FINAL_SIZE, dtype=np.float32))
    ys = np.minimum(np.arange(FINAL_SIZE, dtype=np.float32), FINAL_SIZE - 1 - np.arange(FINAL_SIZE, dtype=np.float32))
    border_dist = np.minimum(ys[:, None], xs[None, :])
    border_mask = np.clip(border_dist / 2.0, 0.0, 1.0)
    a_128 *= border_mask

    rgb_128 = np.zeros((FINAL_SIZE, FINAL_SIZE, 3), dtype=np.float32)
    safe_a = np.maximum(a_128, 1e-4)
    vis = a_128 > (3.0 / 255.0)
    for c in range(3):
        rgb_128[:, :, c] = np.where(vis, np.clip(chans[c] / safe_a, 0.0, 1.0), 0.0)

    a_u8 = np.where(vis, np.clip(np.round(a_128 * 255.0), 0, 255), 0).astype(np.uint8)
    rgb_u8 = np.clip(np.round(rgb_128 * 255.0), 0, 255).astype(np.uint8)

    # Bleed local-hue outline RGB into zero-alpha pixels to eliminate black fringes on LINEAR sampling.
    fg = a_u8 > 0
    if fg.any() and (~fg).any():
        _, indices = ndimage.distance_transform_edt(~fg, return_indices=True)
        bg = ~fg
        for c in range(3):
            rgb_u8[bg, c] = rgb_u8[indices[0][bg], indices[1][bg], c]

    return Image.fromarray(np.dstack([rgb_u8, a_u8]), mode="RGBA")


def _vfx_envelope(k: int) -> float:
    """Crisp anime NORMAL opacity curve: snappy ignition on f00, solid body, clean tail dissolve."""
    if k == 0:
        return 0.88
    if k <= 7:
        return 1.0
    return {8: 0.92, 9: 0.78, 10: 0.58, 11: 0.38}[k]


def _render_slash_basic_frames() -> list[Image.Image]:
    """Golden-vermilion Cel Anime sword slash crescent + white-gold core + darkened rust outline."""
    cx, cy = CANVAS_SIZE * 0.5, CANVAS_SIZE * 0.5
    rx, ry = 172.0, 152.0
    out_rust = (124, 26, 18)
    main_vermilion = (217, 50, 38)
    mid_orange = (250, 138, 28)
    core_gold = (255, 246, 178)
    wake_amber = (246, 174, 48)
    wake_out = (138, 58, 16)

    frames: list[Image.Image] = []
    for k in range(FRAME_COUNT):
        t = k / float(FRAME_COUNT - 1)
        canvas = _new_canvas()
        amp = _vfx_envelope(k)

        # Ease-out angular whip from -132 deg through 0 deg (east) to +118 deg.
        eased = 1.0 - (1.0 - t) ** 1.55
        lead_deg = -132.0 + 250.0 * eased
        span_deg = 56.0 + 118.0 * math.sin(math.pi * min(1.0, t * 1.12))
        tail_deg = lead_deg - span_deg

        # In frames 7..11, crescent narrows and snaps cleanly toward tip while embers fan out.
        if k >= 7:
            tail_deg += (k - 6) * 16.0
        n_pts = 72
        angs = np.linspace(math.radians(tail_deg), math.radians(lead_deg), n_pts)
        pts = [(cx + math.cos(a) * rx, cy + math.sin(a) * ry) for a in angs]
        u_arr = np.linspace(0.0, 1.0, n_pts)
        belly = (np.sin(np.pi * (u_arr ** 0.72)) ** 0.78) * (0.28 + 0.72 * u_arr)
        width_scale = max(0.32, 1.0 - max(0.0, t - 0.55) / 0.45 * 0.68)
        widths = [float(66.0 * p * width_scale) for p in belly]

        # Secondary outer cel wind-cut echo ribbon during peak & follow-through frames.
        if 1 <= k <= 10:
            echo_layer = _new_canvas()
            e_angs = np.linspace(math.radians(tail_deg + 10.0), math.radians(lead_deg - 4.0), 48)
            e_pts = [(cx + math.cos(a) * (rx + 28.0), cy + math.sin(a) * (ry + 24.0)) for a in e_angs]
            e_u = np.linspace(0.0, 1.0, 48)
            e_w = [float(22.0 * (math.sin(math.pi * u) ** 0.8) * width_scale) for u in e_u]
            _draw_cel_ribbon(
                echo_layer,
                e_pts,
                e_w,
                wake_out,
                wake_amber,
                core_gold,
                alpha_scale=0.95 * amp,
                outline_pad=7.5,
                core_ratio=0.38,
            )
            canvas = _composite_straight_layer(canvas, echo_layer)

        # Primary Cel Anime slash ribbon (2-step body + bright white-gold inner edge).
        if lead_deg - tail_deg > 10.0:
            main_layer = _new_canvas()
            _draw_cel_ribbon(
                main_layer,
                pts,
                widths,
                out_rust,
                main_vermilion,
                mid_orange,
                alpha_scale=1.0,
                outline_pad=11.0,
                core_ratio=0.62,
                core_offset_px=4.0,
            )
            core_w = [w * 0.30 for w in widths]
            core_poly = _ribbon_polygon(pts, core_w, lambda _u: 6.5)
            if core_poly:
                ImageDraw.Draw(main_layer).polygon(core_poly, fill=_rgba(core_gold, 1.0))
            canvas = _composite_straight_layer(canvas, _scale_layer_alpha(main_layer, amp))

        # Impact starburst and crisp cel sparks around leading tip.
        sparks_layer = _new_canvas()
        sd = ImageDraw.Draw(sparks_layer)
        if k <= 8:
            star_amp = 0.62 if k == 0 else math.sin(math.pi * (k + 0.2) / 9.0) ** 0.72
            tip_rad = math.radians(lead_deg - 6.0)
            sx = cx + math.cos(tip_rad) * (rx * 0.92)
            sy = cy + math.sin(tip_rad) * (ry * 0.92)
            _draw_cel_star(
                sd,
                sx,
                sy,
                points=8,
                outer_r=58.0 * star_amp,
                inner_r=18.0 * star_amp,
                rot_rad=0.22 + k * 0.14,
                outline_rgb=out_rust,
                fill_rgb=main_vermilion,
                core_rgb=core_gold,
                alpha_scale=1.0,
                outline_px=6.5,
            )

        # Flying diamond embers persisting cleanly through f11.
        spark_specs = (
            (-42.0, 0.92, 17.0),
            (-12.0, 1.06, 21.0),
            (18.0, 0.98, 18.0),
            (48.0, 0.88, 16.0),
            (78.0, 0.96, 18.0),
            (108.0, 0.90, 16.0),
        )
        for idx, (ang_off, r_mul, sz) in enumerate(spark_specs):
            sp_t = np.clip((t - 0.08 - idx * 0.05) / 0.88, 0.0, 1.0)
            if sp_t <= 0.02:
                continue
            a = math.radians(ang_off)
            dist = (rx * r_mul) * (0.76 + 0.38 * sp_t)
            px = cx + math.cos(a) * dist
            py = cy + math.sin(a) * dist
            cur_r = sz * (1.0 - 0.42 * sp_t)
            _draw_cel_diamond(
                sd,
                px,
                py,
                cur_r * 1.28,
                cur_r * 0.74,
                a,
                out_rust,
                wake_amber,
                core_gold,
                alpha_scale=1.0,
                outline_px=4.8,
            )

        canvas = _composite_straight_layer(canvas, _scale_layer_alpha(sparks_layer, amp))
        frames.append(_finalize_vfx_frame(canvas))
    return frames


def _render_wind_strike_frames() -> list[Image.Image]:
    """Emerald-teal Cel Anime gale blades + concentric wind wave oriented along +X."""
    cy = CANVAS_SIZE * 0.5
    out_teal = (12, 74, 62)
    fill_emerald = (28, 166, 114)
    fill_teal = (34, 188, 178)
    core_aqua = (204, 255, 240)

    frames: list[Image.Image] = []
    for k in range(FRAME_COUNT):
        t = k / float(FRAME_COUNT - 1)
        canvas = _new_canvas()
        amp = _vfx_envelope(k)

        eased = 1.0 - (1.0 - t) ** 1.4
        front_x = 190.0 + 206.0 * eased
        taper = max(0.35, 1.0 - max(0.0, t - 0.55) / 0.45 * 0.65)

        # 1. Rear concentric expanding gale wave ring.
        if 1 <= k <= 11:
            ring_layer = _new_canvas()
            ring_cx = 164.0 + 130.0 * eased
            ring_rx = 34.0 + 52.0 * eased
            ring_ry = 86.0 + 96.0 * eased
            r_angs = np.linspace(math.radians(-78), math.radians(78), 44)
            r_pts = [(ring_cx + math.cos(a) * ring_rx, cy + math.sin(a) * ring_ry) for a in r_angs]
            r_u = np.linspace(0.0, 1.0, 44)
            r_w = [float(24.0 * math.sin(math.pi * u) * taper) for u in r_u]
            _draw_cel_ribbon(
                ring_layer,
                r_pts,
                r_w,
                out_teal,
                fill_teal,
                core_aqua,
                alpha_scale=0.92 * amp,
                outline_pad=8.0,
                core_ratio=0.40,
            )
            canvas = _composite_straight_layer(canvas, ring_layer)

        # 2. Primary forward curved gale shock-crescent leading the strike.
        wave_layer = _new_canvas()
        w_angs = np.linspace(math.radians(-84), math.radians(84), 60)
        w_rx = 82.0 + 38.0 * math.sin(math.pi * min(1.0, t * 1.1))
        w_ry = 148.0 + 42.0 * eased
        w_pts = [(front_x - 62.0 + math.cos(a) * w_rx, cy + math.sin(a) * w_ry) for a in w_angs]
        w_u = np.linspace(0.0, 1.0, 60)
        w_widths = [float(44.0 * (math.sin(math.pi * u) ** 0.72) * taper) for u in w_u]
        _draw_cel_ribbon(
            wave_layer,
            w_pts,
            w_widths,
            out_teal,
            fill_emerald,
            core_aqua,
            alpha_scale=amp,
            outline_pad=9.5,
            core_ratio=0.48,
            core_offset_px=-3.5,
        )
        canvas = _composite_straight_layer(canvas, wave_layer)

        # 3. Three streamlined cel gale blades surging left-to-right.
        blades_layer = _new_canvas()
        blade_specs = (
            (0.0, 1.00, 38.0, 178.0, fill_emerald),
            (-54.0, 0.86, 25.0, 142.0, fill_teal),
            (54.0, 0.86, 25.0, 142.0, fill_teal),
        )
        for y_off, speed_mul, base_w, blade_len, col_fill in blade_specs:
            bx_tip = min(458.0, front_x + 28.0 * speed_mul)
            bx_tail = max(56.0, bx_tip - blade_len * (0.72 + 0.36 * math.sin(math.pi * t)))
            n_b = 32
            b_u = np.linspace(0.0, 1.0, n_b)
            curve_y = cy + y_off * (1.0 - 0.28 * eased)
            b_pts = [
                (bx_tail + (bx_tip - bx_tail) * u, curve_y - math.sin(math.pi * u) * (y_off * 0.22))
                for u in b_u
            ]
            b_widths = [float(base_w * (math.sin(math.pi * u) ** 0.65) * (0.35 + 0.65 * u) * taper) for u in b_u]
            _draw_cel_ribbon(
                blades_layer,
                b_pts,
                b_widths,
                out_teal,
                col_fill,
                core_aqua,
                alpha_scale=1.0,
                outline_pad=8.5,
                core_ratio=0.45,
            )

        # 4. Crisp trailing wind flecks and diamond air motes.
        bd = ImageDraw.Draw(blades_layer)
        for _idx, (yo, phase) in enumerate(((-94.0, 0.0), (96.0, 0.12), (-36.0, 0.24), (38.0, 0.32))):
            ft = np.clip((t - phase * 0.45) / 0.88, 0.0, 1.0)
            if ft <= 0.03:
                continue
            fx = 120.0 + 305.0 * ft
            fy = cy + yo * (0.9 - 0.25 * ft)
            _draw_cel_diamond(
                bd,
                fx,
                fy,
                22.0 * (1.0 - 0.35 * ft),
                9.5 * (1.0 - 0.30 * ft),
                0.0,
                out_teal,
                fill_teal,
                core_aqua,
                alpha_scale=1.0,
                outline_px=4.8,
            )

        canvas = _composite_straight_layer(canvas, _scale_layer_alpha(blades_layer, amp))
        frames.append(_finalize_vfx_frame(canvas))
    return frames


def _render_qinggong_dash_frames() -> list[Image.Image]:
    """Sky-jade Cel Anime movement trail ribbon + bamboo leaves (groundSquashY=0.55)."""
    cx, cy = CANVAS_SIZE * 0.5, CANVAS_SIZE * 0.5
    out_teal = (15, 78, 92)
    fill_sky = (31, 168, 196)
    fill_aqua = (72, 212, 222)
    core_ice = (188, 250, 254)

    out_leaf = (16, 76, 44)
    fill_leaf = (34, 168, 92)
    hi_leaf = (128, 234, 158)

    frames: list[Image.Image] = []
    for k in range(FRAME_COUNT):
        t = k / float(FRAME_COUNT - 1)
        canvas = _new_canvas()
        amp = _vfx_envelope(k)
        eased = 1.0 - (1.0 - t) ** 1.35
        taper = max(0.36, 1.0 - max(0.0, t - 0.55) / 0.45 * 0.64)

        # 1. Expanding sky-jade ground footwork ripple ring (renders elliptical after 0.55 Y squash).
        if k <= 10:
            ring_layer = _new_canvas()
            r_rad = 68.0 + 132.0 * eased
            ang_start = math.radians(32.0 + t * 55.0)
            ang_end = ang_start + math.radians(286.0 - 70.0 * max(0.0, t - 0.45) / 0.55)
            angs = np.linspace(ang_start, ang_end, 64)
            r_pts = [(cx + math.cos(a) * r_rad, cy + math.sin(a) * r_rad) for a in angs]
            r_u = np.linspace(0.0, 1.0, 64)
            r_w = [float(32.0 * (math.sin(math.pi * u) ** 0.72) * taper) for u in r_u]
            _draw_cel_ribbon(
                ring_layer,
                r_pts,
                r_w,
                out_teal,
                fill_sky,
                core_ice,
                alpha_scale=0.94 * amp,
                outline_pad=8.5,
                core_ratio=0.42,
            )
            canvas = _composite_straight_layer(canvas, ring_layer)

        # 2. Primary + secondary sweeping S-curve Qinggong slipstream ribbons.
        rib_layer = _new_canvas()
        n_r = 56
        u_arr = np.linspace(0.0, 1.0, n_r)
        head_u = min(1.0, 0.28 + eased * 0.85)
        tail_u = max(0.0, eased * 0.92 - 0.52)
        if head_u - tail_u > 0.08:
            sub_u = np.linspace(tail_u, head_u, n_r)
            pts_a = [
                (
                    76.0 + 360.0 * u,
                    cy + 58.0 * math.sin(u * 2.0 * math.pi + 0.4) * (1.0 - 0.25 * u),
                )
                for u in sub_u
            ]
            w_a = [float(42.0 * (math.sin(math.pi * v) ** 0.70) * taper) for v in u_arr]
            _draw_cel_ribbon(
                rib_layer,
                pts_a,
                w_a,
                out_teal,
                fill_sky,
                core_ice,
                alpha_scale=amp,
                outline_pad=9.0,
                core_ratio=0.42,
            )

            pts_b = [
                (
                    96.0 + 336.0 * u,
                    cy - 44.0 * math.sin(u * 2.0 * math.pi + 0.9) * (1.0 - 0.2 * u),
                )
                for u in sub_u
            ]
            w_b = [float(24.0 * (math.sin(math.pi * v) ** 0.75) * taper) for v in u_arr]
            _draw_cel_ribbon(
                rib_layer,
                pts_b,
                w_b,
                out_teal,
                fill_aqua,
                core_ice,
                alpha_scale=0.96 * amp,
                outline_pad=7.0,
                core_ratio=0.38,
            )
        canvas = _composite_straight_layer(canvas, rib_layer)

        # 3. Stylized cel bamboo leaves tumbling through the breeze.
        leaf_layer = _new_canvas()
        ld = ImageDraw.Draw(leaf_layer)
        leaf_specs = (
            (-110.0, -48.0, 120.0, -56.0, -0.35, 58.0, 22.0, 0.00),
            (-72.0, 52.0, 134.0, 42.0, 0.28, 52.0, 20.0, 0.06),
            (-24.0, -76.0, 142.0, -24.0, -0.58, 48.0, 18.0, 0.12),
            (18.0, 68.0, 118.0, 38.0, 0.18, 60.0, 22.0, 0.04),
            (54.0, -28.0, 108.0, -48.0, -0.22, 46.0, 17.0, 0.16),
            (-146.0, 16.0, 152.0, -26.0, 0.46, 44.0, 16.0, 0.18),
        )
        for x0, y0, dx, dy, ang0, llen, lw, delay in leaf_specs:
            lt = np.clip((t - delay) / (1.0 - delay), 0.0, 1.0)
            if lt <= 0.01 and k > 0:
                continue
            lx = cx + x0 + dx * lt
            ly = cy + y0 + dy * lt - 22.0 * math.sin(math.pi * lt)
            ang = ang0 + 0.9 * lt
            _draw_cel_bamboo_leaf(
                ld,
                lx,
                ly,
                ang,
                llen,
                lw,
                fill_leaf,
                hi_leaf,
                out_leaf,
                alpha_scale=1.0,
                outline_w=5.5,
            )

        canvas = _composite_straight_layer(canvas, _scale_layer_alpha(leaf_layer, amp))
        frames.append(_finalize_vfx_frame(canvas))
    return frames


def _render_wuxing_burst_frames() -> list[Image.Image]:
    """Multi-ring 5-element Cel Anime burst + crisp star flares in saturated 3B cel shading."""
    cx, cy = CANVAS_SIZE * 0.5, CANVAS_SIZE * 0.5
    hoa_fill, hoa_out, _hoa_core = WUXING_3B_PALETTE[3][1:]
    kim_fill, _kim_out, kim_core = WUXING_3B_PALETTE[0][1:]

    frames: list[Image.Image] = []
    for k in range(FRAME_COUNT):
        t = k / float(FRAME_COUNT - 1)
        canvas = _new_canvas()
        amp = _vfx_envelope(k)
        eased = 1.0 - (1.0 - t) ** 1.45
        taper = max(0.36, 1.0 - max(0.0, t - 0.50) / 0.50 * 0.64)

        # 1. Outer 5-element segmented rotating cel shock ring (Kim, Moc, Thuy, Hoa, Tho).
        ring_layer = _new_canvas()
        outer_r = 72.0 + 134.0 * eased
        arc_span_deg = 54.0 - 16.0 * max(0.0, t - 0.45) / 0.55
        rot_base_deg = -90.0 + t * 88.0
        for idx, (_name, fill_rgb, out_rgb, core_rgb) in enumerate(WUXING_3B_PALETTE):
            a_mid = rot_base_deg + idx * 72.0
            angs = np.linspace(
                math.radians(a_mid - arc_span_deg * 0.5),
                math.radians(a_mid + arc_span_deg * 0.5),
                24,
            )
            pts = [(cx + math.cos(a) * outer_r, cy + math.sin(a) * outer_r) for a in angs]
            u_arr = np.linspace(0.0, 1.0, 24)
            widths = [float(32.0 * (math.sin(math.pi * u) ** 0.75) * taper) for u in u_arr]
            _draw_cel_ribbon(
                ring_layer,
                pts,
                widths,
                out_rgb,
                fill_rgb,
                core_rgb,
                alpha_scale=amp,
                outline_pad=8.5,
                core_ratio=0.42,
            )
        canvas = _composite_straight_layer(canvas, ring_layer)

        # 2. Inner golden-vermilion shockwave ring expanding behind the starburst.
        if k <= 9:
            inner_layer = _new_canvas()
            in_r = 38.0 + 108.0 * eased
            in_a = max(0.45, (1.0 - t * 0.55)) * amp
            angs = np.linspace(0.0, 2.0 * math.pi, 65)
            pts = [(cx + math.cos(a) * in_r, cy + math.sin(a) * in_r) for a in angs]
            widths = [float(22.0 * max(0.35, 1.0 - t * 0.65))] * len(pts)
            _draw_cel_ribbon(
                inner_layer,
                pts,
                widths,
                hoa_out,
                kim_fill,
                kim_core,
                alpha_scale=float(in_a),
                outline_pad=7.5,
                core_ratio=0.45,
            )
            canvas = _composite_straight_layer(canvas, inner_layer)

        # 3. Central crisp 8-point anime star core + radiating 5-element diamond flares.
        flare_layer = _new_canvas()
        fd = ImageDraw.Draw(flare_layer)
        if k <= 8:
            core_pulse = 0.62 if k == 0 else math.sin(math.pi * min(1.0, (k + 0.5) / 9.2)) ** 0.65
            _draw_cel_star(
                fd,
                cx,
                cy,
                points=8,
                outer_r=118.0 * core_pulse,
                inner_r=36.0 * core_pulse,
                rot_rad=t * 0.55,
                outline_rgb=hoa_out,
                fill_rgb=hoa_fill,
                core_rgb=kim_core,
                alpha_scale=1.0,
                outline_px=7.5,
            )

        for idx, (_name, fill_rgb, out_rgb, core_rgb) in enumerate(WUXING_3B_PALETTE):
            a = math.radians(rot_base_deg + 36.0 + idx * 72.0)
            dist = 44.0 + 158.0 * (t ** 0.75)
            sx = cx + math.cos(a) * dist
            sy = cy + math.sin(a) * dist
            sp_size = 24.0 * (1.0 - 0.48 * max(0.0, t - 0.4) / 0.6)
            _draw_cel_star(
                fd,
                sx,
                sy,
                points=4,
                outer_r=sp_size * 1.35,
                inner_r=sp_size * 0.42,
                rot_rad=a,
                outline_rgb=out_rgb,
                fill_rgb=fill_rgb,
                core_rgb=core_rgb,
                alpha_scale=1.0,
                outline_px=5.5,
            )
            if k >= 2:
                tx = cx + math.cos(a - 0.14) * (dist * 0.72)
                ty = cy + math.sin(a - 0.14) * (dist * 0.72)
                _draw_cel_diamond(
                    fd,
                    tx,
                    ty,
                    14.0 * (1.0 - 0.40 * t),
                    9.0 * (1.0 - 0.40 * t),
                    a,
                    out_rgb,
                    fill_rgb,
                    core_rgb,
                    alpha_scale=1.0,
                    outline_px=4.5,
                )

        canvas = _composite_straight_layer(canvas, _scale_layer_alpha(flare_layer, amp))
        frames.append(_finalize_vfx_frame(canvas))
    return frames


def build_all_cel_anime_vfx(
    art_vfx_root: Path = REPO_ROOT / "art-source" / "vfx",
    public_vfx_root: Path = REPO_ROOT / "public" / "assets" / "vfx",
) -> list[dict[str, Any]]:
    """Render and publish all 4 Mau 3B Cel Anime NORMAL VFX packs to stage and public."""
    specs: tuple[tuple[str, Callable[[], list[Image.Image]], int, float], ...] = (
        ("vfx_slash_basic", _render_slash_basic_frames, 20, 1.0),
        ("vfx_wind_strike", _render_wind_strike_frames, 18, 1.0),
        ("vfx_qinggong_dash", _render_qinggong_dash_frames, 20, 0.55),
        ("vfx_wuxing_burst", _render_wuxing_burst_frames, 18, 1.0),
    )

    results: list[dict[str, Any]] = []
    manifest_entries: list[dict[str, Any]] = []

    for vfx_id, renderer, fps, squash_y in specs:
        frames = renderer()
        assert len(frames) == FRAME_COUNT, f"{vfx_id}: expected {FRAME_COUNT} frames"
        sheet = build_horizontal_sprite_sheet(frames)
        assert sheet.size == (FINAL_SIZE * FRAME_COUNT, FINAL_SIZE), f"{vfx_id}: bad sheet size {sheet.size}"

        sheet_name = f"{vfx_id}_sheet.png"
        meta_name = f"{vfx_id}.vfx.json"
        vfx_meta: dict[str, Any] = {
            "schemaVersion": VFX_SCHEMA_VERSION,
            "vfxId": vfx_id,
            "sheet": sheet_name,
            "frameWidth": FINAL_SIZE,
            "frameHeight": FINAL_SIZE,
            "frameCount": FRAME_COUNT,
            "fps": fps,
            "loop": False,
            "blendMode": "NORMAL",
            "finish": "hd",
            "sampling": "LINEAR",
            "anchor": {"x": 0.5, "y": 0.5},
            "groundSquashY": float(squash_y),
            "litRange": {"start": 0, "end": FRAME_COUNT - 1},
        }
        meta_text = json.dumps(vfx_meta, indent=2)

        stage_dir = art_vfx_root / vfx_id
        pub_dir = public_vfx_root / vfx_id
        stage_dir.mkdir(parents=True, exist_ok=True)
        pub_dir.mkdir(parents=True, exist_ok=True)

        stage_sheet = stage_dir / sheet_name
        stage_meta = stage_dir / meta_name
        sheet.save(stage_sheet, optimize=True)
        stage_meta.write_text(meta_text, encoding="utf-8")

        shutil.copy2(stage_sheet, pub_dir / sheet_name)
        (pub_dir / meta_name).write_text(meta_text, encoding="utf-8")

        # Measure alpha & border integrity stats.
        arr = np.asarray(sheet, dtype=np.uint8)
        opaque = arr[:, :, 3] > 20
        border_ok = True
        for i in range(FRAME_COUNT):
            sub_a = arr[:, i * FINAL_SIZE : (i + 1) * FINAL_SIZE, 3]
            if sub_a[0, :].max() > 0 or sub_a[-1, :].max() > 0 or sub_a[:, 0].max() > 0 or sub_a[:, -1].max() > 0:
                border_ok = False
        print(
            f"[CEL VFX] {vfx_id}: size={sheet.size} fps={fps} blend=NORMAL "
            f"opaque_px={int(opaque.sum())} border_clean={border_ok}"
        )

        manifest_entries.append(
            {
                "vfxId": vfx_id,
                "manifest": f"{vfx_id}/{meta_name}",
                "sheet": f"{vfx_id}/{sheet_name}",
                "frameWidth": FINAL_SIZE,
                "frameHeight": FINAL_SIZE,
                "frameCount": FRAME_COUNT,
                "fps": fps,
                "blendMode": "NORMAL",
                "sampling": "LINEAR",
                "groundSquashY": float(squash_y),
            }
        )
        results.append(
            {
                "manifest": vfx_meta,
                "sheet_path": str(pub_dir / sheet_name),
                "meta_path": str(pub_dir / meta_name),
            }
        )

    index_payload = {
        "schemaVersion": "1.0.0-wuxia-vfx-index",
        "entries": manifest_entries,
    }
    public_vfx_root.mkdir(parents=True, exist_ok=True)
    (public_vfx_root / "vfx-manifest.json").write_text(
        json.dumps(index_payload, indent=2),
        encoding="utf-8",
    )
    print(f"[CEL VFX] Updated {public_vfx_root / 'vfx-manifest.json'}")
    return results


def build_vfx_contact_panel(
    public_vfx_root: Path,
    cell: int = 112,
    pad: int = 8,
    label_w: int = 196,
) -> Image.Image:
    """Render a 4x12 contact proof panel on alternating sunlit meadow grass and stone plaza."""
    from wuxia_pipeline.level_b_core import load_font

    ids = ("vfx_slash_basic", "vfx_wind_strike", "vfx_qinggong_dash", "vfx_wuxing_burst")
    row_h = cell + 28
    w = label_w + FRAME_COUNT * (cell + pad) + pad
    h = 46 + len(ids) * (row_h + pad) + pad
    panel = Image.new("RGBA", (w, h), (24, 27, 33, 255))
    d = ImageDraw.Draw(panel)
    f_hdr = load_font(16)
    f_lbl = load_font(12)
    d.text(
        (14, 12),
        "Mau 3B Cel Anime VFX (blendMode=NORMAL, LINEAR, darkened local-hue outline) on Sunlit Grass & Stone Plaza",
        fill=(246, 234, 206, 255),
        font=f_hdr,
    )

    for row_idx, vid in enumerate(ids):
        meta = json.loads((public_vfx_root / vid / f"{vid}.vfx.json").read_text(encoding="utf-8"))
        sheet = Image.open(public_vfx_root / vid / meta["sheet"]).convert("RGBA")
        fw = int(meta["frameWidth"])
        fh = int(meta["frameHeight"])
        sq_y = float(meta["groundSquashY"])
        y0 = 46 + row_idx * (row_h + pad)

        d.rounded_rectangle(
            [10, y0, label_w - 8, y0 + cell],
            radius=6,
            fill=(34, 38, 46, 255),
            outline=(78, 88, 104, 255),
            width=1,
        )
        d.text((18, y0 + 12), vid, fill=(248, 224, 162, 255), font=f_lbl)
        d.text((18, y0 + 34), f"{fw}x{fh} x {meta['frameCount']}f @ {meta['fps']}fps", fill=(204, 218, 232, 255), font=f_lbl)
        d.text((18, y0 + 54), f"blend={meta['blendMode']} ({meta['sampling']})", fill=(144, 232, 188, 255), font=f_lbl)
        d.text((18, y0 + 74), f"groundSquashY={sq_y}", fill=(186, 198, 214, 255), font=f_lbl)

        for col_idx in range(FRAME_COUNT):
            x0 = label_w + col_idx * (cell + pad)
            is_grass = (col_idx % 2) == 0
            bg_fill = (122, 170, 84, 255) if is_grass else (196, 185, 162, 255)
            d.rounded_rectangle(
                [x0, y0, x0 + cell - 1, y0 + cell - 1],
                radius=4,
                fill=bg_fill,
                outline=(62, 68, 78, 255),
                width=1,
            )
            fr = sheet.crop((col_idx * fw, 0, (col_idx + 1) * fw, fh))
            if abs(sq_y - 1.0) > 1e-3:
                sh_h = max(8, int(round(cell * sq_y)))
                fr_disp = fr.resize((cell, sh_h), Image.Resampling.LANCZOS)
                panel.alpha_composite(fr_disp, (x0, y0 + (cell - sh_h) // 2))
            else:
                fr_disp = fr.resize((cell, cell), Image.Resampling.LANCZOS)
                panel.alpha_composite(fr_disp, (x0, y0))
            bg_tag = "grass" if is_grass else "stone"
            d.text((x0 + 4, y0 + cell + 3), f"f{col_idx:02d} ({bg_tag})", fill=(182, 194, 210, 255), font=f_lbl)
    return panel


def main() -> None:
    parser = argparse.ArgumentParser(description="Build 4 live Mau 3B Cel Anime NORMAL VFX packs.")
    parser.add_argument("--art-vfx-root", type=Path, default=REPO_ROOT / "art-source" / "vfx")
    parser.add_argument("--public-vfx-root", type=Path, default=REPO_ROOT / "public" / "assets" / "vfx")
    parser.add_argument("--preview-out", type=Path, default=None, help="Optional preview PNG path")
    args = parser.parse_args()
    build_all_cel_anime_vfx(args.art_vfx_root, args.public_vfx_root)
    if args.preview_out is not None:
        args.preview_out.parent.mkdir(parents=True, exist_ok=True)
        build_vfx_contact_panel(args.public_vfx_root).save(args.preview_out)
        print(f"[CEL VFX] Saved preview -> {args.preview_out}")
    print("CEL_ANIME_VFX_COMPLETE")


if __name__ == "__main__":
    main()
