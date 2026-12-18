#!/usr/bin/env python3
"""
Redesign hero_mortal_auth_p1.png horse cells into an original Song-Ming Wuxia Warhorse base
distinct from Wandering Sword while preserving exact cell UVs in hero_mortal_auth.sheet.json
and leaving all non-horse rows (y > 228) completely untouched.
"""

from __future__ import annotations

import argparse
import json
from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw

REPO_ROOT = Path(__file__).resolve().parents[2]
SHEET_JSON_PATH = REPO_ROOT / "public" / "assets" / "ws3d" / "rig2d" / "sheets" / "hero_mortal_auth.sheet.json"
ATLAS_P1_PATH = REPO_ROOT / "public" / "assets" / "ws3d" / "rig2d" / "atlases" / "sheets" / "hero_mortal_auth_p1.png"

OUTLINE_RGBS = {(0, 0, 0), (4, 1, 15)}

# Chestnut coat shades mapped to neutral sculptural pearl-ivory luminance ramp for multi-tier shader tinting.
COAT_TO_NEUTRAL: dict[tuple[int, int, int], tuple[int, int, int, int]] = {
    (207, 133, 97): (240, 236, 226, 255),
    (160, 89, 59): (216, 212, 203, 255),
    (133, 64, 40): (190, 186, 178, 255),
    (119, 55, 40): (170, 166, 159, 255),
    (94, 55, 32): (154, 150, 144, 255),
    (94, 44, 32): (146, 142, 136, 255),
    (76, 41, 24): (128, 124, 120, 255),
    (58, 27, 16): (114, 110, 107, 255),
    (53, 12, 3): (104, 100, 97, 255),
    (37, 13, 5): (94, 90, 88, 255),
    (25, 4, 2): (78, 75, 74, 255),
    (22, 13, 10): (64, 61, 60, 255),
}

# Warm cream halter/strap replaced with Song-Ming vermilion silk strap + gilded chest stud.
STRAP_TO_CRIMSON_SILK: dict[tuple[int, int, int], tuple[int, int, int, int]] = {
    (218, 204, 170): (234, 188, 72, 255),
    (179, 165, 130): (214, 58, 42, 255),
    (122, 112, 83): (152, 28, 24, 255),
}

# Cool steel hardware recolored to antique gilded brass.
STEEL_TO_GOLD: dict[tuple[int, int, int], tuple[int, int, int, int]] = {
    (153, 171, 175): (244, 212, 110, 255),
    (125, 140, 143): (224, 178, 68, 255),
    (90, 99, 104): (186, 134, 42, 255),
    (72, 82, 88): (152, 104, 30, 255),
    (57, 75, 86): (138, 92, 28, 255),
    (36, 47, 54): (98, 64, 20, 255),
    (120, 110, 104): (194, 148, 56, 255),
}

DARK_TACK_SHADES: dict[tuple[int, int, int], int] = {
    (100, 82, 73): 3,
    (80, 77, 72): 3,
    (74, 59, 43): 2,
    (70, 56, 56): 2,
    (61, 60, 58): 2,
    (61, 49, 43): 2,
    (51, 44, 23): 1,
    (44, 43, 41): 1,
    (42, 30, 30): 1,
    (37, 23, 5): 1,
    (30, 23, 19): 1,
    (29, 24, 10): 1,
    (27, 26, 25): 0,
    (27, 26, 24): 0,
    (25, 21, 17): 0,
    (24, 24, 24): 0,
    (17, 16, 15): 0,
}

INK_MANE_RAMP = (
    (26, 24, 32, 255),
    (38, 35, 46, 255),
    (54, 50, 64, 255),
    (76, 70, 88, 255),
)

CRIMSON_SADDLE_RAMP = (
    (128, 22, 22, 255),
    (168, 32, 28, 255),
    (204, 50, 38, 255),
    (232, 78, 54, 255),
)
GOLD_BROCADE = (232, 190, 84, 255)


def extract_unique_horse_rects(sheet_path: Path, im_w: int, im_h: int) -> list[tuple[int, int, int, int]]:
    data = json.loads(sheet_path.read_text(encoding="utf-8"))
    rects: set[tuple[int, int, int, int]] = set()
    for entry in (data.get("overlayByFrameDir") or {}).values():
        if entry[0] != 1:
            continue
        x0 = max(0, round(float(entry[1]) * im_w))
        y0 = max(0, round((1.0 - float(entry[4])) * im_h))
        x1 = min(im_w, round(float(entry[3]) * im_w))
        y1 = min(im_h, round((1.0 - float(entry[2])) * im_h))
        if x1 > x0 and y1 > y0:
            rects.add((x0, y0, x1, y1))
    return sorted(rects, key=lambda r: (r[1], r[0]))


def reskin_horse_cell(px: Any, rect: tuple[int, int, int, int]) -> None:
    x0, y0, x1, y1 = rect
    opaque_pts: list[tuple[int, int]] = []
    for yy in range(y0, y1):
        for xx in range(x0, x1):
            if px[xx, yy][3] > 0:
                opaque_pts.append((xx, yy))
    if not opaque_pts:
        return

    bx0 = min(p[0] for p in opaque_pts)
    bx1 = max(p[0] for p in opaque_pts)
    by0 = min(p[1] for p in opaque_pts)
    by1 = max(p[1] for p in opaque_pts)
    bw = max(1, bx1 - bx0 + 1)
    bh = max(1, by1 - by0 + 1)
    is_wide = bw >= 42

    # Group connected DARK_TACK pixels so saddle blanket components transform cleanly while mane/tail/hooves stay ink-black.
    dark_set = {(xx, yy) for (xx, yy) in opaque_pts if px[xx, yy][:3] in DARK_TACK_SHADES}
    visited: set[tuple[int, int]] = set()
    saddle_pixels: set[tuple[int, int]] = set()

    for seed in dark_set:
        if seed in visited:
            continue
        comp: list[tuple[int, int]] = []
        q = deque([seed])
        visited.add(seed)
        while q:
            cx, cy = q.popleft()
            comp.append((cx, cy))
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nb = (cx + dx, cy + dy)
                if nb in dark_set and nb not in visited:
                    visited.add(nb)
                    q.append(nb)

        xs = [p[0] for p in comp]
        ys = [p[1] for p in comp]
        avg_xf = (sum(xs) / len(comp) - bx0) / bw
        avg_yf = (sum(ys) / len(comp) - by0) / bh
        max_yf = (max(ys) - by0) / bh
        min_yf = (min(ys) - by0) / bh

        in_saddle_x = (0.24 <= avg_xf <= 0.76) if is_wide else (0.14 <= avg_xf <= 0.86)
        in_saddle_y = 0.22 <= avg_yf <= 0.66 and min_yf >= 0.16 and max_yf <= 0.74
        comp_span_w = max(xs) - min(xs) + 1
        is_rear_cantle = (not is_wide) and avg_yf <= 0.12 and comp_span_w >= 6 and (0.15 <= avg_xf <= 0.85)
        touches_coat_or_steel = any(
            x0 <= p[0] + dx < x1 and y0 <= p[1] + dy < y1
            and (px[p[0] + dx, p[1] + dy][:3] in COAT_TO_NEUTRAL or px[p[0] + dx, p[1] + dy][:3] in STEEL_TO_GOLD)
            for p in comp
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))
        )
        if is_rear_cantle or (in_saddle_x and in_saddle_y and touches_coat_or_steel and len(comp) >= 4):
            saddle_pixels.update(comp)

    orig_rgb = {(xx, yy): px[xx, yy][:3] for (xx, yy) in opaque_pts}
    strap_pts: list[tuple[int, int]] = []

    for xx, yy in opaque_pts:
        rgb = orig_rgb[(xx, yy)]
        if rgb in OUTLINE_RGBS:
            px[xx, yy] = (16, 12, 18, 255)
        elif rgb in COAT_TO_NEUTRAL:
            px[xx, yy] = COAT_TO_NEUTRAL[rgb]
        elif rgb in STRAP_TO_CRIMSON_SILK:
            px[xx, yy] = STRAP_TO_CRIMSON_SILK[rgb]
            strap_pts.append((xx, yy))
        elif rgb in STEEL_TO_GOLD:
            px[xx, yy] = STEEL_TO_GOLD[rgb]
        elif (xx, yy) in saddle_pixels:
            touches_coat_below_or_side = any(
                (xx + dx, yy + dy) in orig_rgb and orig_rgb[(xx + dx, yy + dy)] in COAT_TO_NEUTRAL
                for dx, dy in ((0, 1), (-1, 0), (1, 0))
            )
            saddle_row_xs = [p[0] for p in saddle_pixels if p[1] == yy]
            is_top_cantle_rim = (not is_wide) and yy <= by0 + 2 and (yy == by0 + 2 or xx in (min(saddle_row_xs), max(saddle_row_xs)))
            px[xx, yy] = GOLD_BROCADE if (touches_coat_below_or_side or is_top_cantle_rim) else CRIMSON_SADDLE_RAMP[DARK_TACK_SHADES[rgb]]
        elif rgb in DARK_TACK_SHADES:
            px[xx, yy] = INK_MANE_RAMP[DARK_TACK_SHADES[rgb]]

    # Subtle original silhouette signature: add a small 2px hanging crimson-gold chest tassel below strap center (strictly inside cell bounds).
    if strap_pts and bh >= 30:
        cx_strap = round(sum(p[0] for p in strap_pts) / len(strap_pts))
        cy_strap = max(p[1] for p in strap_pts if abs(p[0] - cx_strap) <= 3) if any(abs(p[0] - cx_strap) <= 3 for p in strap_pts) else max(p[1] for p in strap_pts)
        for dy, col in ((1, GOLD_BROCADE), (2, (204, 42, 34, 255)), (3, (152, 24, 22, 255))):
            ty = cy_strap + dy
            if y0 < ty < y1 - 1 and x0 < cx_strap < x1 - 1:
                if px[cx_strap, ty][3] > 0 and orig_rgb.get((cx_strap, ty)) in COAT_TO_NEUTRAL:
                    px[cx_strap, ty] = col


def simulate_shader_coat(src: Image.Image, coat_hex: int, strength: float) -> Image.Image:
    cr = ((coat_hex >> 16) & 0xFF) / 255.0
    cg = ((coat_hex >> 8) & 0xFF) / 255.0
    cb = (coat_hex & 0xFF) / 255.0
    out = src.copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            rf, gf, bf = r / 255.0, g / 255.0, b / 255.0
            luma = 0.299 * rf + 0.587 * gf + 0.114 * bf
            sat = max(rf, gf, bf) - min(rf, gf, bf)
            m_luma = max(0.0, min(1.0, (luma - 0.22) / 0.12))
            m_luma = m_luma * m_luma * (3.0 - 2.0 * m_luma)
            m_sat = max(0.0, min(1.0, (sat - 0.14) / 0.12))
            m_sat = m_sat * m_sat * (3.0 - 2.0 * m_sat)
            mask = m_luma * (1.0 - m_sat) * strength
            gain = max(0.0, min(1.35, luma * 1.22))
            nr = rf * (1.0 - mask) + (cr * gain) * mask
            ng = gf * (1.0 - mask) + (cg * gain) * mask
            nb = bf * (1.0 - mask) + (cb * gain) * mask
            px[x, y] = (min(255, int(nr * 255)), min(255, int(ng * 255)), min(255, int(nb * 255)), a)
    return out


def build_qa_sheet(before_im: Image.Image, after_im: Image.Image, qa_out: Path) -> None:
    samples = [
        ("Gallop W", (2, 2, 87, 50)),
        ("Trot W", (334, 2, 393, 49)),
        ("Front S", (2, 195, 24, 228)),
        ("Rear N", (250, 195, 272, 228)),
    ]
    # Verify actual Front/Rear rects from sheet rects dynamically
    rects = extract_unique_horse_rects(SHEET_JSON_PATH, after_im.width, after_im.height)
    narrow = [r for r in rects if (r[2] - r[0]) <= 26]
    if len(narrow) >= 2:
        samples[2] = ("Front/Idle", narrow[0])
        samples[3] = ("Narrow Alt", narrow[-1])
    tiers = [
        ("Original WS", None, None),
        ("Neutral Base", after_im, None),
        ("T1 Tuan Ma (Bay)", after_im, (0xD48E54, 0.95)),
        ("T3 Bach Ngoc Cau", after_im, (0xF0F4F8, 0.85)),
        ("T4 O Truy (Black)", after_im, (0x3E4250, 0.95)),
        ("T5 Xich Tho (Red)", after_im, (0xCF452D, 0.95)),
    ]
    scale = 3
    col_w = 270
    row_h = 160
    canvas = Image.new("RGBA", (180 + len(samples) * col_w, len(tiers) * row_h + 24), (24, 28, 34, 255))
    draw = ImageDraw.Draw(canvas)
    for r_idx, (label, base_img, tint_cfg) in enumerate(tiers):
        yy = 12 + r_idx * row_h
        draw.text((12, yy + 60), label, fill=(242, 224, 178, 255))
        src_img = before_im if base_img is None else (
            simulate_shader_coat(base_img, tint_cfg[0], tint_cfg[1]) if tint_cfg else base_img
        )
        for c_idx, (_, rect) in enumerate(samples):
            crop = src_img.crop(rect)
            zoomed = crop.resize((crop.width * scale, crop.height * scale), Image.Resampling.NEAREST)
            xx = 180 + c_idx * col_w + (col_w - zoomed.width) // 2
            canvas.paste(zoomed, (xx, yy + (row_h - zoomed.height) // 2), zoomed)
    qa_out.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(qa_out)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=ATLAS_P1_PATH)
    parser.add_argument("--qa-out", type=Path, default=None)
    args = parser.parse_args()

    before_im = Image.open(args.source).convert("RGBA")
    rects = extract_unique_horse_rects(SHEET_JSON_PATH, before_im.width, before_im.height)
    after_im = before_im.copy()
    px = after_im.load()
    for rect in rects:
        reskin_horse_cell(px, rect)
    after_im.save(ATLAS_P1_PATH)
    if args.qa_out:
        build_qa_sheet(before_im, after_im, args.qa_out)
    print(f"Reskinned {len(rects)} horse cells in {ATLAS_P1_PATH} (non-horse bottom rows untouched).")


if __name__ == "__main__":
    main()
