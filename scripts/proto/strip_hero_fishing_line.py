"""
Strip baked white fishing lines, bobbers, lures, and water splashes from
hero_mortal_auth fishing frames while measuring per-frame bamboo rod tip
positions for runtime 3D dynamic fishing line + fish attachment.
"""

from __future__ import annotations

import json
import math
import shutil
from collections import deque
from pathlib import Path
from typing import Dict, List, Set, Tuple

from PIL import Image, ImageDraw

REPO_ROOT = Path(__file__).resolve().parents[2]
RIG2D_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "rig2d"
SHEET_JSON_PATH = RIG2D_DIR / "sheets" / "hero_mortal_auth.sheet.json"
ATLAS_P0_PATH = RIG2D_DIR / "atlases" / "sheets" / "hero_mortal_auth_p0.png"
SCRATCH_DIR = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\scratch"
)
BACKUP_P0_PATH = SCRATCH_DIR / "hero_mortal_auth_p0_before_fishstrip.png"
QA_CONTACT_PATH = SCRATCH_DIR / "fishing_frames_cleaned_qa.png"

FISHING_CLIPS = (
    "art_cau_ca_cast",
    "art_cau_ca_wait",
    "art_cau_ca_bite",
    "art_cau_ca",
    "art_cau_ca_won",
    "art_cau_ca_lost",
)

ROD_RGBS: Set[Tuple[int, int, int]] = {
    (59, 42, 11),
    (123, 90, 33),
    (95, 69, 22),
    (32, 22, 4),
}
LINE_WHITE_RGBS: Set[Tuple[int, int, int]] = {(255, 255, 255)}
BOBBER_LURE_RGBS: Set[Tuple[int, int, int]] = {
    (79, 21, 4),
    (127, 38, 11),
    (191, 54, 12),
    (205, 154, 0),
    (255, 193, 7),
    (73, 0, 162),
    (96, 104, 119),
}
WATER_CYAN_RGBS: Set[Tuple[int, int, int]] = {
    (106, 175, 203),
    (147, 214, 241),
    (189, 236, 255),
    (232, 251, 251),
}
STRAY_DARK_RGBS: Set[Tuple[int, int, int]] = {(24, 24, 24), (74, 73, 73), (86, 85, 85)}
FISH_SILVER_RGBS: Set[Tuple[int, int, int]] = {
    (0, 0, 0),
    (26, 33, 33),
    (54, 57, 57),
    (84, 108, 108),
    (95, 94, 82),
    (137, 146, 149),
    (162, 177, 182),
    (195, 209, 206),
    (204, 209, 195),
}


def decode_rect(fd_entry: List[float], pw: int, ph: int) -> Tuple[int, int, int, int]:
    u0, v0, u1, v1 = fd_entry[1], fd_entry[2], fd_entry[3], fd_entry[4]
    x0 = int(round(u0 * pw))
    x1 = int(round(u1 * pw))
    y0 = int(round((1.0 - v1) * ph))
    y1 = int(round((1.0 - v0) * ph))
    return x0, y0, x1, y1


def measure_rod_tip_px(crop: Image.Image, anchor_x: float, anchor_y: float) -> Tuple[int, int]:
    """Find the exact bamboo-rod tip pixel before stripping the connected white line."""
    w, h = crop.size
    px = crop.load()
    pivot_x = anchor_x * w
    pivot_y = (1.0 - anchor_y) * h

    adj_candidates: List[Tuple[float, int, int]] = []
    all_rod: List[Tuple[float, int, int]] = []
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 128 or (r, g, b) not in ROD_RGBS:
                continue
            dist = math.hypot(x - pivot_x, y - pivot_y)
            all_rod.append((dist, x, y))
            touches_white = False
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h:
                        nr, ng, nb, na = px[nx, ny]
                        if na >= 128 and (nr, ng, nb) in LINE_WHITE_RGBS:
                            touches_white = True
                            break
                if touches_white:
                    break
            if touches_white:
                adj_candidates.append((dist, x, y))

    if adj_candidates:
        _, best_x, best_y = max(adj_candidates, key=lambda item: (item[0], item[1], -item[2]))
        return best_x, best_y
    if all_rod:
        _, best_x, best_y = max(all_rod, key=lambda item: (item[0], item[1], -item[2]))
        return best_x, best_y
    return max(0, int(round(pivot_x + w * 0.25))), max(0, int(round(pivot_y - h * 0.45)))


def pixel_to_local_m(
    tip_px: Tuple[int, int], w: int, h: int, fd_entry: List[float]
) -> Tuple[float, float]:
    w_m, h_m, anchor_x, anchor_y = fd_entry[5], fd_entry[6], fd_entry[7], fd_entry[8]
    u_frac = (tip_px[0] + 0.5) / max(1, w)
    v_frac = 1.0 - (tip_px[1] + 0.5) / max(1, h)
    local_x = round((u_frac - anchor_x) * w_m, 4)
    local_y = round((v_frac - anchor_y) * h_m, 4)
    return local_x, local_y


def collect_8_component(
    px: object,
    w: int,
    h: int,
    start_x: int,
    start_y: int,
    allowed_rgbs: Set[Tuple[int, int, int]],
    visited: Set[Tuple[int, int]],
) -> Set[Tuple[int, int]]:
    comp: Set[Tuple[int, int]] = set()
    q = deque([(start_x, start_y)])
    visited.add((start_x, start_y))
    while q:
        cx, cy = q.popleft()
        comp.add((cx, cy))
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                if dx == 0 and dy == 0:
                    continue
                nx, ny = cx + dx, cy + dy
                if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in visited:
                    nr, ng, nb, na = px[nx, ny]
                    if na >= 128 and (nr, ng, nb) in allowed_rgbs:
                        visited.add((nx, ny))
                        q.append((nx, ny))
    return comp


def strip_rect_in_place(crop: Image.Image, preserve_won_fish: bool) -> Image.Image:
    w, h = crop.size
    out = crop.copy()
    px = out.load()

    if preserve_won_fish:
        # Remove cyan splash rings and bottom disconnected splash pixels while keeping caught fish + short line intact.
        splash_set = WATER_CYAN_RGBS | LINE_WHITE_RGBS | STRAY_DARK_RGBS
        visited: Set[Tuple[int, int]] = set()
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a < 128:
                    continue
                if (r, g, b) in WATER_CYAN_RGBS:
                    px[x, y] = (0, 0, 0, 0)
                elif y >= h - 10 and (r, g, b) in LINE_WHITE_RGBS and (x, y) not in visited:
                    comp = collect_8_component(px, w, h, x, y, splash_set, visited)
                    touches_fish_or_rod = False
                    for cx, cy in comp:
                        for dx in (-1, 0, 1):
                            for dy in (-1, 0, 1):
                                nx, ny = cx + dx, cy + dy
                                if 0 <= nx < w and 0 <= ny < h:
                                    nr, ng, nb, na = px[nx, ny]
                                    if na >= 128 and (nr, ng, nb) in (ROD_RGBS | FISH_SILVER_RGBS):
                                        touches_fish_or_rod = True
                                        break
                            if touches_fish_or_rod:
                                break
                        if touches_fish_or_rod:
                            break
                    if not touches_fish_or_rod:
                        for cx, cy in comp:
                            px[cx, cy] = (0, 0, 0, 0)
        return out

    # Remove all baked fishing line, bobber, purple/slate lure, and water ovals/splashes.
    # Also sweep any tiny stray dark outline pixels strictly attached to the stripped lure/line and not touching hero/rod.
    direct_erase = LINE_WHITE_RGBS | BOBBER_LURE_RGBS | WATER_CYAN_RGBS
    seed_points: List[Tuple[int, int]] = []
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a >= 128 and (r, g, b) in direct_erase:
                seed_points.append((x, y))
                px[x, y] = (0, 0, 0, 0)

    # Clear stray dark dots isolated alongside erased line/lure (8-neighbors of erased line not near hero body).
    expanded: Set[Tuple[int, int]] = set()
    for sx, sy in seed_points:
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                nx, ny = sx + dx, sy + dy
                if 0 <= nx < w and 0 <= ny < h:
                    nr, ng, nb, na = px[nx, ny]
                    if na >= 128 and (nr, ng, nb) in STRAY_DARK_RGBS and (nx, ny) not in expanded:
                        # Ensure no non-rod/non-stray pixel touches this stray dot
                        touches_hero = False
                        for bx in (-1, 0, 1):
                            for by in (-1, 0, 1):
                                px2, py2 = nx + bx, ny + by
                                if 0 <= px2 < w and 0 <= py2 < h:
                                    rr, gg, bb, aa = px[px2, py2]
                                    if aa >= 128 and (rr, gg, bb) not in (STRAY_DARK_RGBS | ROD_RGBS):
                                        touches_hero = True
                                        break
                            if touches_hero:
                                break
                        if not touches_hero:
                            expanded.add((nx, ny))
    for ex, ey in expanded:
        px[ex, ey] = (0, 0, 0, 0)

    return out


def main() -> None:
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    if not BACKUP_P0_PATH.exists():
        shutil.copy2(ATLAS_P0_PATH, BACKUP_P0_PATH)

    sheet = json.loads(SHEET_JSON_PATH.read_text(encoding="utf-8"))
    fd = sheet["framesDir"]
    src_img = Image.open(BACKUP_P0_PATH).convert("RGBA")
    pw, ph = src_img.size
    out_img = src_img.copy()

    rod_tips_east: Dict[str, List[Tuple[float, float]]] = {}
    cleaned_rects: Set[Tuple[int, int, int, int]] = set()
    qa_rows: List[Tuple[str, List[Tuple[Image.Image, Tuple[int, int]]]]] = []

    for clip_name in FISHING_CLIPS:
        clip = sheet["clips"][clip_name]
        f0 = clip["firstFrameIdx"]
        fc = clip["frameCount"]
        east_tips: List[Tuple[float, float]] = []
        row_items: List[Tuple[Image.Image, Tuple[int, int]]] = []

        for i in range(fc):
            abs_f = f0 + i
            # Measure East (dir=2) tip BEFORE stripping
            e_east = fd[abs_f * 8 + 2]
            rect_e = decode_rect(e_east, pw, ph)
            crop_e = src_img.crop(rect_e)
            tip_px = measure_rod_tip_px(crop_e, e_east[7], e_east[8])
            local_tip = pixel_to_local_m(tip_px, crop_e.width, crop_e.height, e_east)
            east_tips.append(local_tip)

            # Strip both East and West (and any other directions mapped to unique p0 rects)
            preserve_won_fish = clip_name == "art_cau_ca_won" and i >= 2
            for d in range(8):
                ent = fd[abs_f * 8 + d]
                if not ent or ent[0] != 0:
                    continue
                rect = decode_rect(ent, pw, ph)
                if rect not in cleaned_rects:
                    cleaned_rects.add(rect)
                    cleaned = strip_rect_in_place(src_img.crop(rect), preserve_won_fish)
                    out_img.paste(cleaned, (rect[0], rect[1]))

            cleaned_e = out_img.crop(rect_e)
            row_items.append((cleaned_e, tip_px))

        rod_tips_east[clip_name] = east_tips
        qa_rows.append((clip_name, row_items))

    out_img.save(ATLAS_P0_PATH, format="PNG", optimize=True)

    # Render zoomed 2x visual QA contact sheet with red tip crosshairs
    cell_w, cell_h = 156, 130
    max_cols = max(len(r[1]) for r in qa_rows)
    sheet_qa = Image.new("RGBA", (max_cols * cell_w + 30, len(qa_rows) * cell_h + 30), (24, 34, 40, 255))
    draw = ImageDraw.Draw(sheet_qa)
    for r_idx, (cname, items) in enumerate(qa_rows):
        draw.text((8, r_idx * cell_h + 6), cname, fill=(255, 220, 130, 255))
        for c_idx, (crop, tip_px) in enumerate(items):
            sc = crop.resize((crop.width * 2, crop.height * 2), Image.NEAREST)
            dx = 14 + c_idx * cell_w
            dy = 22 + r_idx * cell_h + max(0, cell_h - 26 - sc.height)
            # Clip display box if wide (since won frames may be narrow cleanly)
            draw.rectangle([dx - 1, dy - 1, dx + min(cell_w - 6, sc.width), dy + sc.height], outline=(76, 98, 108, 255))
            sheet_qa.alpha_composite(sc, (dx, dy))
            tx = dx + tip_px[0] * 2
            ty = dy + tip_px[1] * 2
            draw.line([tx - 4, ty, tx + 4, ty], fill=(255, 70, 70, 255), width=1)
            draw.line([tx, ty - 4, tx, ty + 4], fill=(255, 70, 70, 255), width=1)
    sheet_qa.save(QA_CONTACT_PATH)

    print(f"Stripped {len(cleaned_rects)} unique rects into {ATLAS_P0_PATH}")
    print(f"Saved QA contact sheet: {QA_CONTACT_PATH}")
    print("ROD_TIPS_EAST_TS = {")
    for cname, tips in rod_tips_east.items():
        pts = ", ".join(f"[{x:.4f}, {y:.4f}]" for x, y in tips)
        print(f"  {cname}: [{pts}],")
    print("}")


if __name__ == "__main__":
    main()
