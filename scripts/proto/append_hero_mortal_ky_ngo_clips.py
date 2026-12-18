#!/usr/bin/env python3
"""Append kneel_pray (QT24_U + QT25_U) and drink_wine (QT21_L / QT21_R) clips
into public/assets/ws3d/rig2d/sheets/hero_mortal_auth.sheet.json and atlas p1
without altering any of the 53 existing clips or adding a third atlas page.
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
from typing import Any

from PIL import Image

REPO_ROOT = Path(os.environ.get("CLOUD_REPO_ROOT", Path(__file__).resolve().parents[2]))
RIG2D_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "rig2d"
SHEET_PATH = RIG2D_DIR / "sheets" / "hero_mortal_auth.sheet.json"
ATLAS_P1_PATH = RIG2D_DIR / "atlases" / "sheets" / "hero_mortal_auth_p1.png"

HERO_WORLD_HEIGHT_M = 1.55
HERO_STANDING_PX = 34.0
HERO_TEXEL_M = HERO_WORLD_HEIGHT_M / HERO_STANDING_PX
DEFAULT_FRAME_3D = [[0, 0, 0], [180, 780, 120], [-180, 780, 120], [-260, 820, 260]]

# Compass 8 order in hero_mortal_auth.sheet.json:
# 0: south, 1: south-east, 2: east, 3: north-east, 4: north, 5: north-west, 6: west, 7: south-west
DIR8_LEFT_RIGHT_PICK = ["R", "R", "R", "R", "R", "L", "L", "L"]


def slice_strip(path: Path, frame_count: int) -> list[Image.Image]:
    im = Image.open(path).convert("RGBA")
    w, h = im.size
    if w % frame_count != 0:
        raise RuntimeError(f"Strip {path.name} width {w} is not divisible by {frame_count}")
    fw = w // frame_count
    frames: list[Image.Image] = []
    for i in range(frame_count):
        crop = im.crop((i * fw, 0, (i + 1) * fw, h))
        bbox = crop.getbbox()
        if bbox is None:
            frames.append(crop)
            continue
        # Preserve bottom grounding relative to strip bottom so knees/feet never float.
        left, top, right, bottom = bbox
        trimmed = crop.crop((left, top, right, bottom))
        frames.append(trimmed)
    return frames


def build_frame_dir_entry(
    page_idx: int,
    rect: tuple[int, int, int, int],
    atlas_w: int,
    atlas_h: int,
) -> list[float]:
    px, py, pw, ph = rect
    u0 = round(px / atlas_w, 6)
    u1 = round((px + pw) / atlas_w, 6)
    v0 = round(1.0 - (py + ph) / atlas_h, 6)
    v1 = round(1.0 - py / atlas_h, 6)
    w_m = round(pw * HERO_TEXEL_M, 4)
    h_m = round(ph * HERO_TEXEL_M, 4)
    # Foot-centered grounding: anchor_x = 0.5, anchor_y = 0.0 (quad bottom sits at y=0).
    return [page_idx, u0, v0, u1, v1, w_m, h_m, 0.5, 0.0]


def rescale_v_for_page(entry: list[float], target_page: int, old_h: int, new_h: int) -> None:
    if int(entry[0]) != target_page or old_h == new_h:
        return
    old_v0 = float(entry[2])
    old_v1 = float(entry[4])
    y_bot = (1.0 - old_v0) * old_h
    y_top = (1.0 - old_v1) * old_h
    entry[2] = round(1.0 - y_bot / new_h, 6)
    entry[4] = round(1.0 - y_top / new_h, 6)


def main() -> None:
    parser = argparse.ArgumentParser(description="Append kneel_pray and drink_wine clips into hero_mortal_auth.")
    default_src = os.environ.get(
        "HERO_MORTAL_SCRATCH_DIR",
        str(Path(os.environ.get("CLOUD_SCRATCH_DIR", str(REPO_ROOT / ".tmp_hero_mortal"))) / "hero_mortal_full"),
    )
    parser.add_argument("--src-dir", type=Path, default=Path(default_src))
    args = parser.parse_args()

    src_dir: Path = args.src_dir
    qt24_path = src_dir / "sheets" / "social_dodge" / "PFB_TY_Hero_QT24_U.png"
    qt25_path = src_dir / "sheets" / "social_dodge" / "PFB_TY_Hero_QT25_U.png"
    qt21_l_path = src_dir / "sheets" / "life_arts" / "PFB_TY_Hero_QT21_L.png"
    qt21_r_path = src_dir / "sheets" / "life_arts" / "PFB_TY_Hero_QT21_R.png"
    for p in (qt24_path, qt25_path, qt21_l_path, qt21_r_path):
        if not p.exists():
            raise FileNotFoundError(f"Missing required redrawn hero strip: {p}")

    sheet: dict[str, Any] = json.loads(SHEET_PATH.read_text(encoding="utf-8"))
    if "kneel_pray" in sheet["clips"] or "drink_wine" in sheet["clips"]:
        print("[SKIP] kneel_pray / drink_wine already present in hero_mortal_auth.sheet.json")
        return

    # Kneel + pray sequence: 6f kneel transition (QT24_U) + 2f pray hold (QT25_U) = 8 frames @ 5 FPS.
    kneel_frames = slice_strip(qt24_path, 6) + slice_strip(qt25_path, 2)
    drink_l_frames = slice_strip(qt21_l_path, 10)
    drink_r_frames = slice_strip(qt21_r_path, 10)

    # Shelf-pack the 28 new cropped sprites directly beneath existing atlas p1 content.
    p1_old = Image.open(ATLAS_P1_PATH).convert("RGBA")
    atlas_w, old_h = p1_old.size
    pad = 2
    cursor_x = pad
    cursor_y = old_h + pad
    row_h = 0

    new_items: list[tuple[str, Image.Image]] = []
    for idx, im in enumerate(kneel_frames):
        new_items.append((f"kp_{idx}", im))
    for idx, im in enumerate(drink_l_frames):
        new_items.append((f"dw_l_{idx}", im))
    for idx, im in enumerate(drink_r_frames):
        new_items.append((f"dw_r_{idx}", im))

    placements: dict[str, tuple[int, int, int, int]] = {}
    for key, im in new_items:
        w, h = im.size
        if cursor_x + w + pad > atlas_w and cursor_x > pad:
            cursor_x = pad
            cursor_y += row_h + pad
            row_h = 0
        placements[key] = (cursor_x, cursor_y, w, h)
        cursor_x += w + pad
        row_h = max(row_h, h)

    new_h = ((cursor_y + row_h + pad + 3) // 4) * 4
    if new_h > 4096:
        raise RuntimeError(f"Expanded atlas p1 height {new_h} exceeds 4096px")

    p1_new = Image.new("RGBA", (atlas_w, new_h), (0, 0, 0, 0))
    p1_new.paste(p1_old, (0, 0))
    for key, im in new_items:
        px, py, _pw, _ph = placements[key]
        p1_new.paste(im, (px, py), im)

    p1_new.save(ATLAS_P1_PATH, optimize=True)

    # Rescale existing page-1 V coordinates cleanly so every prior horse overlay stays pixel-exact.
    for fd in sheet["framesDir"]:
        rescale_v_for_page(fd, 1, old_h, new_h)
    for ov in sheet.get("overlayByFrameDir", {}).values():
        rescale_v_for_page(ov, 1, old_h, new_h)

    sheet["pages"][1]["height"] = new_h
    sheet["pages"][1]["bytes"] = ATLAS_P1_PATH.stat().st_size

    # Append clip 1: kneel_pray (8f @ 5 FPS, loop=False, north-facing QT24_U + QT25_U).
    kp_first = len(sheet["frames3d"])
    sheet["clips"]["kneel_pray"] = {
        "fps": 5.0,
        "loop": False,
        "durationMs": int(round((len(kneel_frames) / 5.0) * 1000)),
        "frameCount": len(kneel_frames),
        "firstFrameIdx": kp_first,
    }
    for fi in range(len(kneel_frames)):
        sheet["frames3d"].append(DEFAULT_FRAME_3D)
        fd_entry = build_frame_dir_entry(1, placements[f"kp_{fi}"], atlas_w, new_h)
        for _dir_idx in range(8):
            sheet["framesDir"].append(list(fd_entry))

    # Append clip 2: drink_wine (10f @ 3 FPS, loop=False, west=QT21_L / east=QT21_R).
    dw_first = len(sheet["frames3d"])
    sheet["clips"]["drink_wine"] = {
        "fps": 3.0,
        "loop": False,
        "durationMs": int(round((len(drink_l_frames) / 3.0) * 1000)),
        "frameCount": len(drink_l_frames),
        "firstFrameIdx": dw_first,
    }
    for fi in range(len(drink_l_frames)):
        sheet["frames3d"].append(DEFAULT_FRAME_3D)
        fd_l = build_frame_dir_entry(1, placements[f"dw_l_{fi}"], atlas_w, new_h)
        fd_r = build_frame_dir_entry(1, placements[f"dw_r_{fi}"], atlas_w, new_h)
        for dir_idx in range(8):
            chosen = fd_l if DIR8_LEFT_RIGHT_PICK[dir_idx] == "L" else fd_r
            sheet["framesDir"].append(list(chosen))

    SHEET_PATH.write_text(json.dumps(sheet, separators=(",", ":")), encoding="utf-8")
    print(
        f"[APPENDED] hero_mortal_auth.sheet.json now has {len(sheet['clips'])} clips, "
        f"{len(sheet['frames3d'])} frames3d, {len(sheet['framesDir'])} framesDir; "
        f"p1={atlas_w}x{new_h} ({ATLAS_P1_PATH.stat().st_size:,} bytes)"
    )


if __name__ == "__main__":
    main()
