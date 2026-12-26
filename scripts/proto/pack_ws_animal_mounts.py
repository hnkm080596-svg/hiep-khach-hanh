#!/usr/bin/env python3
"""
Extract 10 distinct non-horse quadruped animals from Wandering Sword (Content/JH/Characters/DongWu/),
redraw them in Hiep Khach Hanh's Song-Ming Wuxia pixel-art aesthetic with custom coat palettes,
brocade/armored Wuxia saddles, girth straps, gilded hardware, and animated 8-direction support
(including bespoke South front-view D and North rear-view U pixel sprites).

Outputs:
- public/assets/ws3d/rig2d/atlases/sheets/mount_beasts_wuxia_p*.png (<= 2048px, strict binary alpha)
- public/assets/ws3d/rig2d/sheets/mount_beasts_wuxia.sheet.json
- public/assets/ws3d/rig2d/manifest.json (registers mount_beasts_wuxia while keeping < 15 KB)
- public/assets/ui/wuxia-ui/icons/items/mounts/<mount_id>.png (10 crisp 128x128 Song-Ming UI icons)
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

THIS_DIR = Path(__file__).resolve().parent
REPO_ROOT = THIS_DIR.parents[1]
if str(THIS_DIR) not in sys.path:
    sys.path.insert(0, str(THIS_DIR))

from extract_wutong_lv25 import PAK_PATH  # noqa: E402
from pack_ws_npcs_mobs_synced import PakExtractor  # noqa: E402
from rig2d_pixel_hygiene import _binary_fill_holes_2d, _label_cc_2d  # noqa: E402

HERO_TEXEL_M = 1.55 / 34.0
RIG2D_RES_PX = 176
HERO_SPAN_M = round(RIG2D_RES_PX * HERO_TEXEL_M, 4)

RIG2D_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "rig2d"
HERO_SHEET_PATH = RIG2D_DIR / "sheets" / "hero_mortal_auth.sheet.json"
HERO_P0_PATH = RIG2D_DIR / "atlases" / "sheets" / "hero_mortal_auth_p0.png"
BEAST_SHEET_PATH = RIG2D_DIR / "sheets" / "mount_beasts_wuxia.sheet.json"
ATLAS_OUT_DIR = RIG2D_DIR / "atlases" / "sheets"
MANIFEST_PATH = RIG2D_DIR / "manifest.json"
MOUNT_ICONS_DIR = REPO_ROOT / "public" / "assets" / "ui" / "wuxia-ui" / "icons" / "items" / "mounts"

INK_OUTLINE = (16, 12, 18, 255)
GOLD_HI = (244, 210, 108, 255)
GOLD_MID = (214, 166, 62, 255)
GOLD_SHD = (146, 102, 30, 255)
LEATHER_DARK = (46, 32, 24, 255)
LEATHER_MID = (78, 52, 36, 255)

SADDLE_THEMES: dict[str, dict[str, tuple[int, int, int, int]]] = {
    "indigo_crimson": {
        "c0": (34, 44, 72, 255),
        "c1": (54, 70, 108, 255),
        "c2": (78, 98, 142, 255),
        "trim": (208, 58, 44, 255),
        "stud": GOLD_MID,
    },
    "daoist_celadon": {
        "c0": (34, 74, 72, 255),
        "c1": (52, 108, 102, 255),
        "c2": (82, 148, 136, 255),
        "trim": GOLD_MID,
        "stud": GOLD_HI,
    },
    "vermilion_gold": {
        "c0": (124, 22, 22, 255),
        "c1": (172, 36, 30, 255),
        "c2": (214, 62, 46, 255),
        "trim": GOLD_MID,
        "stud": GOLD_HI,
    },
    "frost_iron": {
        "c0": (44, 52, 68, 255),
        "c1": (72, 84, 108, 255),
        "c2": (156, 38, 36, 255),
        "trim": (212, 224, 240, 255),
        "stud": GOLD_MID,
    },
    "imperial_tiger": {
        "c0": (98, 18, 24, 255),
        "c1": (156, 28, 32, 255),
        "c2": (206, 48, 40, 255),
        "trim": GOLD_HI,
        "stud": GOLD_HI,
    },
}

SPECIES_SPECS: tuple[dict[str, Any], ...] = (
    {
        "mountId": "thanh_lu_giang_ho",
        "tier": 1,
        "folder": "LvZi",
        "idleR": "Lv3",
        "idleL": "Lv1",
        "walkR": "Lv4",
        "walkL": "Lv2",
        "runR": "Lv4",
        "runL": "Lv2",
        "scale": 1.08,
        "saddleTheme": "indigo_crimson",
        "saddleXFracR": (0.30, 0.56),
        "seatCenterFracR": 0.43,
        "headKind": "donkey",
        "frontWidth": 20,
        "frontHeight": 37,
        "rearHeight": 29,
        "ramp": [
            (46, 50, 60),
            (72, 78, 92),
            (104, 112, 128),
            (142, 150, 168),
            (188, 196, 212),
        ],
        "accent": (232, 228, 218),
    },
    {
        "mountId": "thanh_nguu_dao_gia",
        "tier": 2,
        "folder": "Niu_1",
        "idleR": "Niu2",
        "idleL": "Niu1",
        "walkR": "__SYNTH_OX_WALK_R__",
        "walkL": "__SYNTH_OX_WALK_L__",
        "runR": "__SYNTH_OX_RUN_R__",
        "runL": "__SYNTH_OX_RUN_L__",
        "scale": 1.18,
        "saddleTheme": "daoist_celadon",
        "saddleXFracR": (0.34, 0.62),
        "seatCenterFracR": 0.47,
        "headKind": "ox",
        "frontWidth": 26,
        "frontHeight": 33,
        "rearHeight": 31,
        "ramp": [
            (36, 46, 56),
            (56, 72, 86),
            (80, 102, 120),
            (110, 136, 156),
            (150, 178, 196),
        ],
        "accent": (228, 224, 204),
    },
    {
        "mountId": "linh_loc_tien_son",
        "tier": 3,
        "folder": "Milu",
        "idleR": "PFB_DW_ML_I_R",
        "idleL": "PFB_DW_ML_I_L",
        "walkR": "PFB_DW_ML_R_R",
        "walkL": "PFB_DW_ML_R_L",
        "runR": "PFB_DW_ML_R_R",
        "runL": "PFB_DW_ML_R_L",
        "scale": 1.32,
        "saddleTheme": "daoist_celadon",
        "saddleXFracR": (0.28, 0.56),
        "seatCenterFracR": 0.42,
        "headKind": "stag",
        "frontWidth": 24,
        "frontHeight": 43,
        "rearHeight": 32,
        "ramp": [
            (74, 40, 26),
            (112, 62, 38),
            (156, 92, 54),
            (198, 128, 78),
            (234, 178, 122),
        ],
        "accent": (246, 238, 218),
    },
    {
        "mountId": "lac_da_tay_vuc",
        "tier": 4,
        "folder": "LuoTuo",
        "idleR": "PFB_DW_LT_I_R",
        "idleL": "PFB_DW_LT_I_L",
        "walkR": "PFB_DW_LT_R_R",
        "walkL": "PFB_DW_LT_R_L",
        "runR": "PFB_DW_LT_R_R",
        "runL": "PFB_DW_LT_R_L",
        "scale": 1.00,
        "saddleTheme": "vermilion_gold",
        "saddleXFracR": (0.35, 0.58),
        "seatCenterFracR": 0.46,
        "headKind": "camel",
        "frontWidth": 26,
        "frontHeight": 47,
        "rearHeight": 44,
        "ramp": [
            (62, 40, 22),
            (96, 64, 34),
            (138, 94, 52),
            (178, 128, 74),
            (216, 168, 108),
        ],
        "accent": (240, 212, 162),
    },
    {
        "mountId": "kim_mao_son_tru",
        "tier": 5,
        "folder": "YeZhu_1",
        "idleR": "PFB_DW_YZ_1_I_R",
        "idleL": "PFB_DW_YZ_1_I_L",
        "walkR": "PFB_DW_YZ_1_R_R",
        "walkL": "PFB_DW_YZ_1_R_L",
        "runR": "PFB_DW_YZ_1_FR_R",
        "runL": "PFB_DW_YZ_1_FR_L",
        "scale": 1.02,
        "saddleTheme": "vermilion_gold",
        "saddleXFracR": (0.32, 0.58),
        "seatCenterFracR": 0.45,
        "headKind": "boar",
        "frontWidth": 26,
        "frontHeight": 35,
        "rearHeight": 32,
        "ramp": [
            (38, 30, 26),
            (62, 48, 40),
            (94, 72, 52),
            (148, 112, 54),
            (210, 166, 74),
        ],
        "accent": (244, 236, 212),
    },
    {
        "mountId": "thuong_lang_bac_nguyen",
        "tier": 6,
        "folder": "Lang_2",
        "idleR": "PFB_DW_L_2_I_R",
        "idleL": "PFB_DW_L_2_I_L",
        "walkR": "PFB_DW_L_2_R_R",
        "walkL": "PFB_DW_L_2_R_L",
        "runR": "PFB_DW_L_2_FR_R",
        "runL": "PFB_DW_L_2_FR_L",
        "scale": 1.34,
        "saddleTheme": "frost_iron",
        "saddleXFracR": (0.34, 0.60),
        "seatCenterFracR": 0.47,
        "headKind": "wolf",
        "frontWidth": 22,
        "frontHeight": 33,
        "rearHeight": 28,
        "ramp": [
            (42, 50, 66),
            (72, 84, 106),
            (110, 126, 152),
            (158, 178, 204),
            (216, 230, 244),
        ],
        "accent": (244, 248, 255),
    },
    {
        "mountId": "huyen_bao_am_anh",
        "tier": 7,
        "folder": "BaoZi_1",
        "idleR": "PFB_DW_BZ_1_I_R",
        "idleL": "PFB_DW_BZ_1_I_L",
        "walkR": "PFB_DW_BZ_1_R_R",
        "walkL": "PFB_DW_BZ_1_R_L",
        "runR": "PFB_DW_BZ_1_FR_R",
        "runL": "PFB_DW_BZ_1_FR_L",
        "scale": 1.00,
        "saddleTheme": "vermilion_gold",
        "saddleXFracR": (0.38, 0.62),
        "seatCenterFracR": 0.50,
        "headKind": "panther",
        "frontWidth": 22,
        "frontHeight": 34,
        "rearHeight": 30,
        "ramp": [
            (24, 22, 34),
            (38, 34, 52),
            (56, 52, 76),
            (80, 74, 104),
            (112, 104, 138),
        ],
        "accent": (236, 192, 82),
    },
    {
        "mountId": "hac_hung_thuong_son",
        "tier": 8,
        "folder": "Xiong",
        "idleR": "PFB_DW_X_I_R",
        "idleL": "PFB_DW_X_I_L",
        "walkR": "PFB_DW_X_R_R",
        "walkL": "PFB_DW_X_R_L",
        "runR": "PFB_DW_X_FR_R",
        "runL": "PFB_DW_X_FR_L",
        "scale": 1.06,
        "saddleTheme": "imperial_tiger",
        "saddleXFracR": (0.30, 0.58),
        "seatCenterFracR": 0.44,
        "headKind": "bear",
        "frontWidth": 28,
        "frontHeight": 36,
        "rearHeight": 35,
        "ramp": [
            (30, 22, 20),
            (48, 36, 32),
            (72, 54, 46),
            (100, 78, 66),
            (134, 106, 90),
        ],
        "accent": (238, 220, 176),
    },
    {
        "mountId": "thiet_giap_linh_te",
        "tier": 9,
        "folder": "XiNiu",
        "idleR": "PFB_DW_XN_I_R",
        "idleL": "PFB_DW_XN_I_L",
        "walkR": "PFB_DW_XN_R_R",
        "walkL": "PFB_DW_XN_R_L",
        "runR": "PFB_DW_XN_FR_R",
        "runL": "PFB_DW_XN_FR_L",
        "scale": 1.06,
        "saddleTheme": "imperial_tiger",
        "saddleXFracR": (0.28, 0.56),
        "seatCenterFracR": 0.42,
        "headKind": "rhino",
        "frontWidth": 28,
        "frontHeight": 38,
        "rearHeight": 36,
        "ramp": [
            (38, 42, 50),
            (60, 66, 78),
            (86, 94, 110),
            (118, 128, 146),
            (158, 168, 188),
        ],
        "accent": (238, 232, 208),
    },
    {
        "mountId": "khieu_son_manh_ho",
        "tier": 10,
        "folder": "LaoHu",
        "idleR": "PFB_DW_LH_I_R",
        "idleL": "PFB_DW_LH_I_L",
        "walkR": "PFB_DW_LH_R_R",
        "walkL": "PFB_DW_LH_R_L",
        "runR": "PFB_DW_LH_FR_R",
        "runL": "PFB_DW_LH_FR_L",
        "scale": 1.00,
        "saddleTheme": "imperial_tiger",
        "saddleXFracR": (0.34, 0.60),
        "seatCenterFracR": 0.47,
        "headKind": "tiger",
        "frontWidth": 26,
        "frontHeight": 41,
        "rearHeight": 37,
        "ramp": [
            (76, 36, 16),
            (130, 64, 24),
            (188, 102, 36),
            (228, 144, 52),
            (246, 190, 92),
        ],
        "accent": (246, 238, 224),
    },
)


def resample_list(seq: list[Any], target_len: int) -> list[Any]:
    if not seq:
        raise RuntimeError("Cannot resample empty sequence")
    if len(seq) == target_len:
        return list(seq)
    return [seq[min(len(seq) - 1, (i * len(seq)) // target_len)] for i in range(target_len)]


def synthesize_ox_locomotion(base_frames: list[dict[str, Any]], is_run: bool, target_len: int) -> list[dict[str, Any]]:
    """Animate 4-hoof alternating stride & subtle body bob from Niu_1 frames so Thanh Nguu walks & charges smoothly."""
    out: list[dict[str, Any]] = []
    amp_x = 3 if is_run else 2
    bob_cycle = [0, -1, 0, 1] if is_run else [0, 0, -1, 0, 0]
    for i in range(target_len):
        src = base_frames[(i * len(base_frames)) // target_len]
        arr = src["crop"].copy()
        h, w, _ = arr.shape
        phase = (2.0 * math.pi * i) / max(1, target_len)
        s_front = int(round(amp_x * math.sin(phase)))
        s_hind = int(round(-amp_x * math.sin(phase)))
        lift_f = 1 if math.cos(phase) > 0.35 else 0
        lift_h = 1 if math.cos(phase) < -0.35 else 0

        leg_top = max(0, h - 9)
        leg_band = arr[leg_top:h, :, :].copy()
        arr[leg_top:h, :, :] = 0
        mid_x = w // 2
        for yy in range(leg_top, h):
            ly = yy - leg_top
            decay = max(0.35, (ly + 1) / max(1, h - leg_top))
            for xx in range(w):
                px = leg_band[ly, xx]
                if px[3] < 128:
                    continue
                is_right_half = xx >= mid_x
                dx = int(round((s_front if is_right_half else s_hind) * decay))
                dy = -(lift_f if is_right_half else lift_h) if ly >= (h - leg_top) - 3 else 0
                nx = max(0, min(w - 1, xx + dx))
                ny = max(leg_top, min(h - 1, yy + dy))
                arr[ny, nx] = px

        bob = bob_cycle[i % len(bob_cycle)]
        if bob != 0:
            shifted = np.zeros_like(arr)
            if bob < 0:
                shifted[: h + bob, :] = arr[-bob:, :]
            else:
                shifted[bob:, :] = arr[: h - bob, :]
            arr = shifted

        out.append({
            "crop": arr,
            "w": w,
            "h": h,
            "ox": int(src["ox"]),
            "oy": int(src["oy"]),
        })
    return out


def clean_binary_hygiene(arr: np.ndarray) -> np.ndarray:
    """Enforce binary alpha (0 or 255), zero RGB on transparent pixels, fill <=12px holes, drop <=6px islands."""
    out = arr.copy()
    mask = out[:, :, 3] >= 128
    if not np.any(mask):
        out[:, :, :] = 0
        return out

    # Fill enclosed micro-holes up to 12 pixels
    filled = _binary_fill_holes_2d(mask)
    enclosed = filled & (~mask)
    if np.any(enclosed):
        hlbl, hnum = _label_cc_2d(enclosed, eight_conn=False)
        hsizes = np.bincount(hlbl.ravel())
        for hid in range(1, hnum + 1):
            if hsizes[hid] <= 12:
                ys, xs = np.where(hlbl == hid)
                for y, x in zip(ys, xs):
                    # Copy nearest opaque neighbor RGB
                    picked = INK_OUTLINE
                    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        ny, nx = y + dy, x + dx
                        if 0 <= ny < out.shape[0] and 0 <= nx < out.shape[1] and mask[ny, nx]:
                            picked = tuple(int(v) for v in out[ny, nx, :3]) + (255,)
                            break
                    out[y, x] = picked
                    mask[y, x] = True

    # Remove tiny detached islands <= 6 pixels (unless only component)
    lbl, num = _label_cc_2d(mask, eight_conn=True)
    if num > 1:
        sizes = np.bincount(lbl.ravel())
        max_sz = int(sizes[1:].max())
        for cid in range(1, num + 1):
            if sizes[cid] <= 6 and sizes[cid] < max_sz:
                mask[lbl == cid] = False

    out[~mask] = (0, 0, 0, 0)
    out[mask, 3] = 255
    return out


def redraw_side_frame(
    raw_crop: np.ndarray,
    orig_ox: int,
    orig_oy: int,
    spec: dict[str, Any],
    facing_right: bool,
    frame_idx: int,
) -> tuple[Image.Image, int, int, int, int]:
    """
    Scale, remap coat palette into Song-Ming Wuxia pigments, paint custom saddle + girth + brass tack,
    reinforce dark-ink outline, and return (image, ox, oy, saddle_cx_px, saddle_top_above_ground_px).
    """
    scale = float(spec["scale"])
    pil_raw = Image.fromarray(raw_crop, "RGBA")
    if abs(scale - 1.0) > 1e-3:
        nw = max(8, int(round(pil_raw.width * scale)))
        nh = max(8, int(round(pil_raw.height * scale)))
        pil_raw = pil_raw.resize((nw, nh), Image.Resampling.NEAREST)
        ox = int(round(orig_ox * scale))
    else:
        ox = int(orig_ox)

    arr = np.array(pil_raw, dtype=np.uint8)
    h, w, _ = arr.shape
    mask = arr[:, :, 3] >= 128

    # Tight vertical grounding so hooves/paws always plant cleanly on ground y = 0 (oy = -h)
    ys_all, xs_all = np.where(mask)
    if len(ys_all) > 0:
        bot_trim = (h - 1) - int(ys_all.max())
        if bot_trim > 0:
            arr = arr[: h - bot_trim, :, :]
            h = arr.shape[0]
            mask = arr[:, :, 3] >= 128
            ys_all, xs_all = np.where(mask)
    oy = -h

    ramp: list[tuple[int, int, int]] = spec["ramp"]
    accent: tuple[int, int, int] = spec["accent"]
    kind = spec["headKind"]

    # Compute luminance on opaque pixels for sculptural Song-Ming palette remapping
    out = np.zeros_like(arr)
    for y, x in zip(ys_all, xs_all):
        r, g, b = int(arr[y, x, 0]), int(arr[y, x, 1]), int(arr[y, x, 2])
        luma = 0.299 * r + 0.587 * g + 0.114 * b

        # Detect border pixel (1px silhouette contour)
        is_border = (
            x == 0 or x == w - 1 or y == 0 or y == h - 1
            or not mask[y - 1, x] or not mask[y + 1, x]
            or not mask[y, x - 1] or not mask[y, x + 1]
        )
        if is_border and luma < 145:
            out[y, x] = INK_OUTLINE
            continue
        if luma < 26:
            # Keep crisp interior ink stripes/mane/eyes (e.g. tiger stripes, hooves)
            out[y, x] = INK_OUTLINE if kind == "tiger" else (ramp[0][0], ramp[0][1], ramp[0][2], 255)
            continue

        # Horn / tusk / antler / pale-belly highlight detection
        head_side = (x >= int(w * 0.68)) if facing_right else (x <= int(w * 0.32))
        if kind == "stag" and y <= int(h * 0.34) and head_side:
            col = GOLD_HI if luma > 120 else GOLD_MID
            out[y, x] = col
            continue
        if kind in ("ox", "rhino", "boar") and head_side and luma >= 150:
            out[y, x] = (accent[0], accent[1], accent[2], 255)
            continue
        if kind == "tiger" and y >= int(h * 0.56) and luma >= 145:
            out[y, x] = (accent[0], accent[1], accent[2], 255)
            continue

        # Map luminance cleanly into 5-stop Wuxia mineral ramp
        t = max(0.0, min(0.999, (luma - 24.0) / 185.0))
        idx = min(len(ramp) - 1, int(t * len(ramp)))
        rc = ramp[idx]
        out[y, x] = (rc[0], rc[1], rc[2], 255)

    # Signature Wuxia species hand-painted details:
    # - Stag: celestial ivory star-dapples along flank
    # - Bear: moon-bear golden-ivory chest crescent
    # - Wolf / Panther: glowing amber Wuxia eye speck
    bx0, bx1 = (int(xs_all.min()), int(xs_all.max())) if len(xs_all) else (0, w - 1)
    bw = max(1, bx1 - bx0 + 1)
    if kind == "stag":
        for fx, fy in ((0.30, 0.50), (0.38, 0.56), (0.48, 0.52), (0.24, 0.57)):
            rx = bx0 + int(round((fx if facing_right else (1.0 - fx)) * bw))
            ry = int(round(fy * h))
            if 1 <= rx < w - 1 and 1 <= ry < h - 1 and mask[ry, rx] and mask[ry, rx - 1]:
                out[ry, rx] = (accent[0], accent[1], accent[2], 255)
    elif kind == "bear":
        cx_chest = bx0 + int(round((0.76 if facing_right else 0.24) * bw))
        cy_chest = int(round(0.48 * h))
        for dx, dy in ((0, 0), (-1, 1), (1, 1)):
            px_x, px_y = cx_chest + dx, cy_chest + dy
            if 1 <= px_x < w - 1 and 1 <= px_y < h - 1 and mask[px_y, px_x]:
                out[px_y, px_x] = (accent[0], accent[1], accent[2], 255)

    # Paint custom Wuxia Saddle Blanket + Gilded Border + Girth Strap + Chest Harness
    f0, f1 = spec["saddleXFracR"]
    seat_frac = float(spec["seatCenterFracR"])
    if not facing_right:
        f0, f1 = 1.0 - f1, 1.0 - f0
        seat_frac = 1.0 - seat_frac

    sx0 = max(1, min(w - 3, bx0 + int(round(f0 * bw))))
    sx1 = max(sx0 + 4, min(w - 2, bx0 + int(round(f1 * bw))))
    seat_cx = max(sx0 + 1, min(sx1 - 1, bx0 + int(round(seat_frac * bw))))
    theme = SADDLE_THEMES[spec["saddleTheme"]]

    spine_ys: list[int] = []
    saddle_depth = max(5, min(8, int(round(h * 0.19))))
    girth_x = (sx0 + sx1) // 2

    for xx in range(sx0, sx1 + 1):
        col_ys = np.where(mask[:, xx])[0]
        if len(col_ys) == 0:
            continue
        y_top = int(col_ys.min())
        y_bot_body = int(col_ys.max())
        spine_ys.append(y_top)
        is_edge_x = xx in (sx0, sx1)
        for dy in range(0, saddle_depth + 1):
            yy = y_top + dy
            if yy >= h or not mask[yy, xx]:
                continue
            if dy == 0:
                out[yy, xx] = INK_OUTLINE
            elif dy == saddle_depth or is_edge_x:
                out[yy, xx] = theme["trim"]
            elif dy == 1:
                out[yy, xx] = theme["c2"]
            elif dy == saddle_depth - 1 and ((xx - sx0) % 3 == 1):
                out[yy, xx] = theme["stud"]
            else:
                out[yy, xx] = theme["c1"] if ((xx + dy) % 2 == 0) else theme["c0"]

        # Girth leather strap cinching under belly at center of saddle
        if abs(xx - girth_x) <= 0:
            for yy in range(y_top + saddle_depth + 1, min(h - 4, y_bot_body - 2)):
                if mask[yy, xx]:
                    out[yy, xx] = GOLD_MID if yy == y_top + saddle_depth + 2 else LEATHER_DARK

    # Crimson-gold chest strap & brass medallion across the breast
    chest_frac = 0.72 if facing_right else 0.28
    chest_x0 = bx0 + int(round((chest_frac - 0.08) * bw))
    chest_x1 = bx0 + int(round((chest_frac + 0.08) * bw))
    chest_y = int(round(h * 0.48))
    for xx in range(max(1, chest_x0), min(w - 1, chest_x1 + 1)):
        if 1 <= chest_y < h - 1 and mask[chest_y, xx]:
            out[chest_y, xx] = GOLD_HI if xx == (chest_x0 + chest_x1) // 2 else theme["trim"]
            if chest_y + 1 < h - 1 and mask[chest_y + 1, xx] and xx == (chest_x0 + chest_x1) // 2:
                # Hanging crimson tassel (bobs 1px on odd frames)
                ty = min(h - 2, chest_y + 1 + (frame_idx % 2))
                if mask[ty, xx]:
                    out[ty, xx] = (204, 46, 36, 255)

    out = clean_binary_hygiene(out)

    # Measure exact saddle top height above ground at seat_cx
    seat_cols = [
        int(np.where(out[:, cx, 3] == 255)[0].min())
        for cx in range(max(0, seat_cx - 2), min(w, seat_cx + 3))
        if np.any(out[:, cx, 3] == 255)
    ]
    saddle_top_y = min(seat_cols) if seat_cols else (min(spine_ys) if spine_ys else int(h * 0.25))
    saddle_above_ground_px = max(14, h - saddle_top_y)
    saddle_world_cx_px = ox + seat_cx

    return Image.fromarray(out, "RGBA"), ox, oy, saddle_world_cx_px, saddle_above_ground_px


def _put_sym(arr: np.ndarray, cx: int, dx: int, y: int, col: tuple[int, int, int, int]) -> None:
    h, w, _ = arr.shape
    if 0 <= y < h:
        for x in (cx - dx, cx + dx):
            if 0 <= x < w:
                arr[y, x] = col


def synthesize_front_or_rear_frame(
    spec: dict[str, Any],
    is_front: bool,
    clip_kind: str,
    frame_idx: int,
    total_frames: int,
) -> tuple[Image.Image, int, int, int]:
    """
    Handcraft crisp Song-Ming Wuxia pixel-art Front (D, South, zOrder=1) and Rear (U, North, zOrder=0)
    animated mount sprites for each of the 10 species with species-specific horns/antlers/ears/tusks/stripes/tails.
    Returns (image, ox, oy, saddle_above_ground_px).
    """
    w = int(spec["frontWidth"])
    base_h = int(spec["frontHeight"] if is_front else spec["rearHeight"])
    h = base_h + 2
    arr = np.zeros((h, w, 4), dtype=np.uint8)
    cx = w // 2
    ramp: list[tuple[int, int, int]] = spec["ramp"]
    accent: tuple[int, int, int] = spec["accent"]
    theme = SADDLE_THEMES[spec["saddleTheme"]]
    kind = spec["headKind"]

    c_dark = (*ramp[0], 255)
    c_shd = (*ramp[1], 255)
    c_mid = (*ramp[2], 255)
    c_lit = (*ramp[3], 255)
    c_hi = (*ramp[4], 255)
    c_acc = (*accent, 255)

    phase = (2.0 * math.pi * frame_idx) / max(1, total_frames)
    is_moving = clip_kind != "mount_idle"
    leg_l_lift = (1 if math.sin(phase) > 0.25 else 0) * (2 if clip_kind == "mount_run" else 1) if is_moving else 0
    leg_r_lift = (1 if math.sin(phase) < -0.25 else 0) * (2 if clip_kind == "mount_run" else 1) if is_moving else 0
    body_bob = (int(round(math.cos(phase))) if clip_kind == "mount_run" else 0)
    head_bob = (1 if (frame_idx % 6 in (2, 3)) else 0) if not is_moving else body_bob

    # Barrel / torso ellipse sitting above legs
    leg_h = max(8, int(round(base_h * 0.30)))
    body_bot = h - 1 - leg_h + body_bob
    body_half_w = max(6, (w // 2) - 3)
    body_top = max(5, h - base_h + (7 if is_front else 3) + body_bob)

    for yy in range(body_top, body_bot + 1):
        t = (yy - body_top) / max(1, body_bot - body_top)
        hw = max(3, int(round(body_half_w * math.sin(max(0.18, min(0.95, 0.22 + 0.72 * math.sin(t * math.pi)))))))
        for dx in range(0, hw + 1):
            if dx == hw or yy in (body_top, body_bot):
                col = INK_OUTLINE
            elif not is_front and yy <= body_top + 4 and dx <= hw - 1:
                # Rear saddle cantle & brocade skirt peeking under rider's back
                col = theme["trim"] if (yy == body_top + 4 or dx == hw - 1) else theme["c1"]
            elif is_front and abs(yy - ((body_top + body_bot) // 2 + 2)) <= 1 and dx <= hw - 1:
                # Front crimson-gold chest harness + center gilded medallion
                col = GOLD_HI if dx <= 1 else theme["trim"]
            else:
                shade = c_hi if dx <= 2 and t < 0.55 else (c_lit if dx <= hw // 2 else (c_mid if t < 0.75 else c_shd))
                if kind == "tiger" and (yy % 3 == 0) and dx >= 2:
                    shade = INK_OUTLINE
                elif kind == "stag" and not is_front and (yy + dx) % 5 == 0 and dx >= 2:
                    shade = c_acc
                elif kind == "bear" and is_front and abs(yy - (body_top + 6)) <= 1 and dx in (1, 2, 3):
                    shade = c_acc
                col = shade
            _put_sym(arr, cx, dx, yy, col)

    # Left & Right Legs grounded cleanly to y = h - 1 (minus stride lift)
    leg_off = max(3, body_half_w - 3)
    leg_w = 3 if w >= 26 else 2
    for side_sign, lift in ((-1, leg_l_lift), (1, leg_r_lift)):
        lx_center = cx + side_sign * leg_off
        y_end = h - 1 - lift
        for yy in range(body_bot - 1, y_end + 1):
            for ldx in range(-(leg_w // 2), (leg_w // 2) + 1):
                xx = lx_center + ldx
                if not (0 <= xx < w and 0 <= yy < h):
                    continue
                is_edge = ldx in (-(leg_w // 2), leg_w // 2) or yy == y_end
                hoof = yy >= y_end - 1
                arr[yy, xx] = INK_OUTLINE if (is_edge or hoof) else (c_mid if ldx == 0 else c_shd)

    if is_front:
        # Species-specific Front Head, Ears, Horns, Antlers, Tusks, or Rhino Horn (zOrder = 1 in front of rider lap!)
        head_cy = max(7, body_top + 2 + head_bob)
        head_hw = max(4, body_half_w - 2)
        head_hh = max(5, int(round(base_h * 0.17)))
        for yy in range(max(2, head_cy - head_hh), min(h - 4, head_cy + head_hh + 1)):
            ty = (yy - (head_cy - head_hh)) / max(1, 2 * head_hh)
            hw = max(2, int(round(head_hw * (1.0 - 0.35 * abs(ty - 0.45)))))
            for dx in range(0, hw + 1):
                if dx == hw or yy in (head_cy - head_hh, head_cy + head_hh):
                    col = INK_OUTLINE
                elif abs(yy - head_cy) == 0 and dx == max(2, hw - 2):
                    col = (244, 188, 56, 255) if kind in ("wolf", "panther", "tiger") else INK_OUTLINE
                elif ty > 0.65 and dx <= 2:
                    col = c_acc if kind in ("donkey", "tiger", "stag", "wolf") else c_lit
                else:
                    col = INK_OUTLINE if (kind == "tiger" and yy % 3 == 1 and dx >= 2) else (c_hi if dx <= 1 else c_mid)
                _put_sym(arr, cx, dx, yy, col)

        top_head_y = max(2, head_cy - head_hh)
        if kind == "donkey":
            # Tall upright Jianghu Donkey ears!
            for ey in range(max(0, top_head_y - 6), top_head_y + 1):
                _put_sym(arr, cx, head_hw - 1, ey, INK_OUTLINE)
                _put_sym(arr, cx, max(1, head_hw - 2), ey, c_lit if ey > top_head_y - 5 else INK_OUTLINE)
        elif kind == "ox":
            # Wide sweeping curved Daoist Ox horns + brass nose ring!
            for hdx in range(head_hw, min(cx, head_hw + 5)):
                hy = max(1, top_head_y + 2 - (hdx - head_hw))
                _put_sym(arr, cx, hdx, hy, c_acc)
                _put_sym(arr, cx, hdx, min(h - 1, hy + 1), INK_OUTLINE)
            if head_cy + head_hh - 1 < h:
                _put_sym(arr, cx, 1, head_cy + head_hh - 1, GOLD_HI)
        elif kind == "stag":
            # Branching golden-jade Celestial Antlers!
            for step in range(1, 8):
                ay = max(0, top_head_y - step)
                adx = min(cx - 1, 2 + (step * 3) // 4)
                _put_sym(arr, cx, adx, ay, GOLD_HI if step % 2 == 0 else GOLD_MID)
                if step in (3, 5) and adx + 2 < cx:
                    _put_sym(arr, cx, adx + 1, ay, GOLD_HI)
                    _put_sym(arr, cx, adx + 2, max(0, ay - 1), GOLD_HI)
        elif kind == "camel":
            # Tall front hump crown behind head + warm woolly neck!
            for yy in range(max(1, top_head_y - 4), top_head_y + 1):
                for dx in range(0, 4):
                    _put_sym(arr, cx, dx, yy, INK_OUTLINE if (dx == 3 or yy == max(1, top_head_y - 4)) else c_lit)
        elif kind == "boar":
            # Upward-curving white ivory tusks flanking snout!
            tusk_y = min(h - 4, head_cy + head_hh - 2)
            for tdy in range(0, 3):
                _put_sym(arr, cx, min(cx - 1, head_hw + 1), max(1, tusk_y - tdy), c_acc if tdy < 2 else GOLD_HI)
        elif kind == "rhino":
            # Mighty central nasal horn jutting upward!
            for rdy in range(0, 6):
                ry = max(1, head_cy - 1 - rdy)
                rw = 2 if rdy < 3 else 1
                for dx in range(0, rw + 1):
                    _put_sym(arr, cx, dx, ry, INK_OUTLINE if dx == rw else c_acc)
        elif kind in ("wolf", "panther", "tiger", "bear"):
            ear_h = 3 if kind in ("wolf", "tiger") else 2
            for edy in range(1, ear_h + 1):
                _put_sym(arr, cx, max(2, head_hw - 1), max(0, top_head_y - edy), INK_OUTLINE)
                _put_sym(arr, cx, max(1, head_hw - 2), max(0, top_head_y - edy + 1), c_lit)
    else:
        # Rear (North, U) swaying species tail + peeking antlers/horns/hump
        tail_sway = int(round(math.sin(phase) * (2 if is_moving else 1)))
        tail_top = body_top + 4
        tail_len = 8 if kind in ("panther", "tiger", "ox", "donkey", "wolf") else 4
        for tdy in range(0, tail_len):
            ty = min(h - 3, tail_top + tdy)
            tx = max(1, min(w - 2, cx + (tail_sway * tdy) // max(1, tail_len - 1)))
            arr[ty, tx] = INK_OUTLINE if tdy == tail_len - 1 else c_dark
            if tx + 1 < w - 1:
                arr[ty, tx + 1] = INK_OUTLINE
        if kind == "stag":
            # Antler tips visible above rear silhouette
            for step in range(1, 5):
                _put_sym(arr, cx, min(cx - 1, 4 + step), max(0, body_top - step), GOLD_MID)
        elif kind == "ox":
            for hdx in range(body_half_w, min(cx, body_half_w + 3)):
                _put_sym(arr, cx, hdx, max(1, body_top + 1 - (hdx - body_half_w)), c_acc)
        elif kind == "camel":
            # Rear Bactrian hump rising cleanly under saddle
            for yy in range(max(1, body_top - 4), body_top + 1):
                for dx in range(0, 4):
                    _put_sym(arr, cx, dx, yy, INK_OUTLINE if (dx == 3 or yy == max(1, body_top - 4)) else c_mid)

    arr = clean_binary_hygiene(arr)
    ys_op, _ = np.where(arr[:, :, 3] == 255)
    if len(ys_op) > 0:
        y0_crop = max(0, int(ys_op.min()))
        y1_crop = int(ys_op.max()) + 1
        arr = arr[y0_crop:y1_crop, :, :]
    ch, cw, _ = arr.shape
    ox = -(cw // 2)
    oy = -ch
    saddle_above_ground_px = max(16, ch - (6 if is_front else 2))
    return Image.fromarray(arr, "RGBA"), ox, oy, saddle_above_ground_px


def generate_mount_icon(side_img_r: Image.Image, spec: dict[str, Any], out_path: Path) -> None:
    """Render a crisp 128x128 Song-Ming Wuxia medallion icon matching existing mounts/*.png framing."""
    canvas = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    theme = SADDLE_THEMES[spec["saddleTheme"]]

    # Rich dark lacquer circular medallion plaque (bbox [10..117], transparent corners matching tuan_ma_thuong.png)
    draw.ellipse((10, 10, 117, 117), fill=(22, 18, 16, 255), outline=(146, 106, 44, 255), width=3)
    draw.ellipse((15, 15, 112, 112), fill=(34, 28, 24, 255), outline=(218, 174, 78, 255), width=1)
    # Subtle warm horizon ground arc inside medallion
    draw.chord((18, 22, 109, 109), start=20, end=160, fill=(48, 38, 30, 255))
    draw.ellipse((20, 20, 107, 107), outline=(theme["trim"][0], theme["trim"][1], theme["trim"][2], 140), width=1)

    # Crop tight around redrawn right-facing beast and scale cleanly with NEAREST to fit [20..108]
    arr = np.array(side_img_r)
    ys, xs = np.where(arr[:, :, 3] > 0)
    crop = side_img_r.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    max_dim = max(crop.width, crop.height)
    target_px = 84
    zoom = max(1.0, min(2.4, target_px / max(1, max_dim)))
    zw = max(16, int(round(crop.width * zoom)))
    zh = max(16, int(round(crop.height * zoom)))
    spr = crop.resize((zw, zh), Image.Resampling.NEAREST)

    px = (128 - zw) // 2
    py = (128 - zh) // 2 + 2
    canvas.alpha_composite(spr, (px, py))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, optimize=True)


def pack_multi_page_atlases(
    items: list[tuple[str, Image.Image]],
    max_w: int = 2048,
    max_h: int = 2048,
    pad: int = 2,
) -> tuple[list[Image.Image], dict[str, tuple[int, list[int]]]]:
    ordered = sorted(items, key=lambda kv: (-kv[1].height, -kv[1].width, kv[0]))
    pages_placements: list[list[tuple[str, Image.Image, int, int, int, int]]] = [[]]
    pages_dims: list[tuple[int, int]] = []

    x, y, row_h, used_w = pad, pad, 0, pad
    for key, im in ordered:
        w, h = im.size
        if x + w + pad > max_w and x > pad:
            x = pad
            y += row_h + pad
            row_h = 0
        if y + h + pad > max_h and pages_placements[-1]:
            pages_dims.append((((used_w + 3) // 4) * 4, ((y + row_h + pad + 3) // 4) * 4))
            pages_placements.append([])
            x, y, row_h, used_w = pad, pad, 0, pad
        pages_placements[-1].append((key, im, x, y, w, h))
        x += w + pad
        row_h = max(row_h, h)
        used_w = max(used_w, x)

    pages_dims.append((((used_w + 3) // 4) * 4, ((y + row_h + pad + 3) // 4) * 4))

    atlases: list[Image.Image] = []
    rect_map: dict[str, tuple[int, list[int]]] = {}
    for p_idx, (placements, (aw, ah)) in enumerate(zip(pages_placements, pages_dims)):
        aw = max(4, min(2048, aw))
        ah = max(4, min(2048, ah))
        atlas = Image.new("RGBA", (aw, ah), (0, 0, 0, 0))
        for key, im, px, py, w, h in placements:
            atlas.paste(im, (px, py), im)
            rect_map[key] = (p_idx, [px, py, w, h])
        atlases.append(atlas)
    return atlases, rect_map


def build_uv_tuple(
    page_idx: int,
    rect: list[int],
    atlas_w: int,
    atlas_h: int,
    ox: int,
    oy: int,
) -> list[float]:
    px, py, pw, ph = rect
    u0 = round(px / atlas_w, 6)
    u1 = round((px + pw) / atlas_w, 6)
    v0 = round(1.0 - (py + ph) / atlas_h, 6)
    v1 = round(1.0 - py / atlas_h, 6)
    w_m = round(pw * HERO_TEXEL_M, 4)
    h_m = round(ph * HERO_TEXEL_M, 4)
    anchor_x = round((-ox) / max(1, pw), 4)
    anchor_y = round((ph + oy) / max(1, ph), 4)
    return [page_idx, u0, v0, u1, v1, w_m, h_m, anchor_x, anchor_y]


def load_pak_flipbook(ext: PakExtractor, folder: str, fb_name: str, base_ox_cache: dict[str, list[dict[str, Any]]]) -> list[dict[str, Any]]:
    if fb_name.startswith("__SYNTH_OX_"):
        is_run = "RUN" in fb_name
        is_right = fb_name.endswith("_R__")
        base_key = "Niu2" if is_right else "Niu1"
        if base_key not in base_ox_cache:
            rk = ext.pak.resolve_key(f"Wandering_Sword/Content/JH/Characters/DongWu/Niu_1/{base_key}.uasset")
            fb = ext.read_flipbook(rk)
            base_ox_cache[base_key] = fb["frames"]
        return synthesize_ox_locomotion(base_ox_cache[base_key], is_run=is_run, target_len=7 if is_run else 10)

    rk = ext.pak.resolve_key(f"Wandering_Sword/Content/JH/Characters/DongWu/{folder}/{fb_name}.uasset")
    if not rk:
        raise FileNotFoundError(f"Missing flipbook in PAK: {folder}/{fb_name}.uasset")
    fb = ext.read_flipbook(rk)
    if not fb or not fb["frames"]:
        raise RuntimeError(f"Empty flipbook: {rk}")
    return fb["frames"]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--qa-out", type=Path, default=None)
    args = parser.parse_args()

    ext = PakExtractor(PAK_PATH)
    hero_sheet = json.loads(HERO_SHEET_PATH.read_text(encoding="utf-8"))
    hero_p0 = Image.open(HERO_P0_PATH).convert("RGBA")

    mount_clips = (
        ("mount_idle", 12, 5.0),
        ("mount_walk", 10, 10.0),
        ("mount_run", 7, 10.0),
    )

    unique_sprites: dict[str, Image.Image] = {}
    sprite_meta: dict[str, tuple[int, int, int, int]] = {}  # key -> (ox, oy, saddle_cx_px, saddle_above_ground_px)
    species_clip_dir_keys: dict[str, dict[str, dict[int, list[str]]]] = {}
    icon_source_by_species: dict[str, Image.Image] = {}
    base_ox_cache: dict[str, list[dict[str, Any]]] = {}

    for spec in SPECIES_SPECS:
        mid = spec["mountId"]
        folder = spec["folder"]
        species_clip_dir_keys[mid] = {}

        for clip_name, target_frames, _fps in mount_clips:
            if clip_name == "mount_idle":
                fb_r = load_pak_flipbook(ext, folder, spec["idleR"], base_ox_cache)
                fb_l = load_pak_flipbook(ext, folder, spec["idleL"], base_ox_cache)
            elif clip_name == "mount_walk":
                fb_r = load_pak_flipbook(ext, folder, spec["walkR"], base_ox_cache)
                fb_l = load_pak_flipbook(ext, folder, spec["walkL"], base_ox_cache)
            else:
                fb_r = load_pak_flipbook(ext, folder, spec["runR"], base_ox_cache)
                fb_l = load_pak_flipbook(ext, folder, spec["runL"], base_ox_cache)

            seq_r = resample_list(fb_r, target_frames)
            seq_l = resample_list(fb_l, target_frames)

            keys_r: list[str] = []
            keys_l: list[str] = []
            keys_d: list[str] = []
            keys_u: list[str] = []

            for f_idx in range(target_frames):
                fr_r = seq_r[f_idx]
                kr = f"{mid}_{clip_name}_R_{f_idx}"
                im_r, ox_r, oy_r, scx_r, sag_r = redraw_side_frame(
                    fr_r["crop"], int(fr_r["ox"]), int(fr_r["oy"]), spec, True, f_idx
                )
                unique_sprites[kr] = im_r
                sprite_meta[kr] = (ox_r, oy_r, scx_r, sag_r)
                keys_r.append(kr)
                if clip_name == "mount_idle" and f_idx == 0:
                    icon_source_by_species[mid] = im_r

                fr_l = seq_l[f_idx]
                kl = f"{mid}_{clip_name}_L_{f_idx}"
                im_l, ox_l, oy_l, scx_l, sag_l = redraw_side_frame(
                    fr_l["crop"], int(fr_l["ox"]), int(fr_l["oy"]), spec, False, f_idx
                )
                unique_sprites[kl] = im_l
                sprite_meta[kl] = (ox_l, oy_l, scx_l, sag_l)
                keys_l.append(kl)

                kd = f"{mid}_{clip_name}_D_{f_idx}"
                im_d, ox_d, oy_d, sag_d = synthesize_front_or_rear_frame(
                    spec, True, clip_name, f_idx, target_frames
                )
                unique_sprites[kd] = im_d
                sprite_meta[kd] = (ox_d, oy_d, 0, sag_d)
                keys_d.append(kd)

                ku = f"{mid}_{clip_name}_U_{f_idx}"
                im_u, ox_u, oy_u, sag_u = synthesize_front_or_rear_frame(
                    spec, False, clip_name, f_idx, target_frames
                )
                unique_sprites[ku] = im_u
                sprite_meta[ku] = (ox_u, oy_u, 0, sag_u)
                keys_u.append(ku)

            species_clip_dir_keys[mid][clip_name] = {
                0: keys_d,
                1: keys_r,
                2: keys_r,
                3: keys_r,
                4: keys_u,
                5: keys_l,
                6: keys_l,
                7: keys_l,
            }

        # Generate 128x128 Song-Ming UI icon for this beast
        generate_mount_icon(icon_source_by_species[mid], spec, MOUNT_ICONS_DIR / f"{mid}.png")

    # Deduplicate identical images across frames before shelf-packing to keep atlas compact!
    digest_to_canonical: dict[bytes, str] = {}
    key_alias: dict[str, str] = {}
    dedup_items: list[tuple[str, Image.Image]] = []
    for k, im in unique_sprites.items():
        sig = im.size[0].to_bytes(2, "little") + im.size[1].to_bytes(2, "little") + im.tobytes()
        if sig in digest_to_canonical:
            key_alias[k] = digest_to_canonical[sig]
        else:
            digest_to_canonical[sig] = k
            key_alias[k] = k
            dedup_items.append((k, im))

    atlases, rect_map = pack_multi_page_atlases(dedup_items, max_w=2048, max_h=2048, pad=2)
    ATLAS_OUT_DIR.mkdir(parents=True, exist_ok=True)
    pages_meta: list[dict[str, Any]] = []
    for p_idx, atlas in enumerate(atlases):
        fname = f"mount_beasts_wuxia_p{p_idx}.png"
        out_p = ATLAS_OUT_DIR / fname
        atlas.save(out_p, optimize=True)
        pages_meta.append({
            "image": f"atlases/sheets/{fname}",
            "width": atlas.width,
            "height": atlas.height,
            "bytes": out_p.stat().st_size,
        })
        print(f"Saved {fname}: {atlas.width}x{atlas.height} ({out_p.stat().st_size} bytes)")

    # Build valid Rig2dSheetPart clips + frames3d + framesDir AND mountSpeciesOverlays keyed by hero fdIdx!
    clips_out: dict[str, dict[str, Any]] = {}
    frames3d: list[list[list[int]]] = []
    frames_dir: list[list[float]] = []
    mount_species_overlays: dict[str, dict[str, Any]] = {}
    default_f3d = [[0, 0, 0], [180, 1280, 120], [-180, 1280, 120], [-260, 1320, 260]]

    for spec in SPECIES_SPECS:
        mid = spec["mountId"]
        ov_by_fd: dict[str, list[float]] = {}
        rider_offset_by_fd: dict[str, list[float]] = {}

        for clip_name, target_frames, fps in mount_clips:
            hero_clip = hero_sheet["clips"][clip_name]
            hero_first = int(hero_clip["firstFrameIdx"])

            sheet_clip_id = f"{mid}_{clip_name}"
            first_idx = len(frames3d)
            clips_out[sheet_clip_id] = {
                "fps": fps,
                "loop": True,
                "durationMs": int(round((target_frames / fps) * 1000)),
                "frameCount": target_frames,
                "firstFrameIdx": first_idx,
            }

            for f_idx in range(target_frames):
                frames3d.append(default_f3d)
                hero_abs_f = hero_first + f_idx
                for d_idx in range(8):
                    raw_key = species_clip_dir_keys[mid][clip_name][d_idx][f_idx]
                    canon_key = key_alias[raw_key]
                    p_idx, rect = rect_map[canon_key]
                    aw = pages_meta[p_idx]["width"]
                    ah = pages_meta[p_idx]["height"]
                    ox, oy, scx_px, sag_px = sprite_meta[raw_key]

                    fd_tuple = build_uv_tuple(p_idx, rect, aw, ah, ox, oy)
                    frames_dir.append(fd_tuple)

                    hero_fd_idx = hero_abs_f * 8 + d_idx
                    z_order = 1 if d_idx == 0 else 0
                    ov_by_fd[str(hero_fd_idx)] = [*fd_tuple, z_order]

                    # Compute exact (dxM, dyM) so Hero's seated rider quad lands squarely on this beast's saddle!
                    hero_r_fd = hero_sheet["framesDir"][hero_fd_idx]
                    r_wm, r_hm, r_ax, r_ay = float(hero_r_fd[5]), float(hero_r_fd[6]), float(hero_r_fd[7]), float(hero_r_fd[8])
                    cur_rider_bot_px = (-r_ay * r_hm) / HERO_TEXEL_M
                    cur_rider_cx_px = ((-r_ax + 0.5) * r_wm) / HERO_TEXEL_M

                    if d_idx == 0:
                        target_rider_bot_px = max(12.0, min(30.0, float(sag_px) - 11.0))
                        dx_px = 0.0
                    elif d_idx == 4:
                        target_rider_bot_px = max(12.0, min(30.0, float(sag_px) - 7.0))
                        dx_px = 0.0
                    else:
                        # Side view: rider's hanging boot sole sits 14px below the groin/saddle top (min 8px above ground)
                        target_rider_bot_px = max(8.0, min(28.0, float(sag_px) - 14.0))
                        dx_px = float(scx_px) - cur_rider_cx_px

                    dy_m = round((target_rider_bot_px - cur_rider_bot_px) * HERO_TEXEL_M, 4)
                    dx_m = round(dx_px * HERO_TEXEL_M, 4)
                    rider_offset_by_fd[str(hero_fd_idx)] = [dx_m, dy_m]

        mount_species_overlays[mid] = {
            "overlayByFrameDir": ov_by_fd,
            "riderOffsetByFrameDir": rider_offset_by_fd,
        }

    sheet_doc = {
        "schemaVersion": "4.0.0-colong-rig2d",
        "id": "mount_beasts_wuxia",
        "kind": "sheet",
        "heightM": 1.55,
        "resPx": RIG2D_RES_PX,
        "spanM": HERO_SPAN_M,
        "camCenterY": 0.85,
        "camElevDeg": 6.0,
        "bodyCenterY": 0.85,
        "dirs": hero_sheet["dirs"],
        "pages": pages_meta,
        "clips": clips_out,
        "frames3d": frames3d,
        "framesDir": frames_dir,
        "mountSpeciesOverlays": mount_species_overlays,
    }
    BEAST_SHEET_PATH.write_text(json.dumps(sheet_doc, separators=(",", ":")), encoding="utf-8")
    print(f"Saved {BEAST_SHEET_PATH.name} ({BEAST_SHEET_PATH.stat().st_size} bytes, {len(SPECIES_SPECS)} species)")

    # Register mount_beasts_wuxia in manifest.json cleanly (< 48 KB budget)
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    manifest["actors"]["mount_beasts_wuxia"] = {
        "kind": "sheet",
        "sheet": "sheets/mount_beasts_wuxia.sheet.json",
        "heightM": 1.55,
        "camCenterY": 0.85,
        "spanM": HERO_SPAN_M,
        "resPx": RIG2D_RES_PX,
    }
    manifest_bytes = json.dumps(manifest, separators=(",", ":")).encode("utf-8")
    if len(manifest_bytes) >= 49_152:
        raise RuntimeError(f"manifest.json exceeded 48 KB budget: {len(manifest_bytes)} bytes")
    MANIFEST_PATH.write_bytes(manifest_bytes)
    print(f"Updated manifest.json ({len(manifest_bytes)} bytes < 48 KB)")

    if args.qa_out:
        build_composite_qa_sheet(args.qa_out, hero_sheet, hero_p0, atlases, mount_species_overlays)


def build_composite_qa_sheet(
    qa_out: Path,
    hero_sheet: dict[str, Any],
    hero_p0: Image.Image,
    beast_atlases: list[Image.Image],
    mount_species_overlays: dict[str, dict[str, Any]],
) -> None:
    """Render zoomed composite proof showing Hero Rider seated on all 10 redrawn beasts across East/West/South/North + Run."""
    zoom = 3
    col_w = 270
    row_h = 185
    poses = [
        ("Idle East", "mount_idle", 0, 2),
        ("Run East", "mount_run", 2, 2),
        ("Walk West", "mount_walk", 3, 6),
        ("Front South", "mount_idle", 0, 0),
        ("Rear North", "mount_idle", 0, 4),
    ]
    canvas = Image.new("RGBA", (220 + len(poses) * col_w, len(SPECIES_SPECS) * row_h + 30), (24, 28, 34, 255))
    draw = ImageDraw.Draw(canvas)

    for r_idx, spec in enumerate(SPECIES_SPECS):
        mid = spec["mountId"]
        y_row = 16 + r_idx * row_h
        draw.text((12, y_row + 65), f"T{spec['tier']} {mid}", fill=(244, 222, 168, 255))
        # Also paste generated 128x128 icon scaled to 56x56
        icon_p = MOUNT_ICONS_DIR / f"{mid}.png"
        if icon_p.exists():
            ic = Image.open(icon_p).convert("RGBA").resize((56, 56), Image.Resampling.BILINEAR)
            canvas.alpha_composite(ic, (12, y_row + 86))

        sp_data = mount_species_overlays[mid]
        for c_idx, (lbl, cname, f_off, d_idx) in enumerate(poses):
            cmeta = hero_sheet["clips"][cname]
            abs_f = int(cmeta["firstFrameIdx"]) + min(f_off, int(cmeta["frameCount"]) - 1)
            fd_idx = abs_f * 8 + d_idx

            r_fd = hero_sheet["framesDir"][fd_idx]
            rx0 = round(float(r_fd[1]) * hero_p0.width)
            rx1 = round(float(r_fd[3]) * hero_p0.width)
            ry0 = round((1.0 - float(r_fd[4])) * hero_p0.height)
            ry1 = round((1.0 - float(r_fd[2])) * hero_p0.height)
            r_crop = hero_p0.crop((rx0, ry0, rx1, ry1))

            ov = sp_data["overlayByFrameDir"][str(fd_idx)]
            dx_m, dy_m = sp_data["riderOffsetByFrameDir"][str(fd_idx)]
            b_atlas = beast_atlases[int(ov[0])]
            bx0 = round(float(ov[1]) * b_atlas.width)
            bx1 = round(float(ov[3]) * b_atlas.width)
            by0 = round((1.0 - float(ov[4])) * b_atlas.height)
            by1 = round((1.0 - float(ov[2])) * b_atlas.height)
            b_crop = b_atlas.crop((bx0, by0, bx1, by1))

            # Composite in pixel coordinates anchored at ground pivot (cx, ground_y)
            cell = Image.new("RGBA", (96, 64), (0, 0, 0, 0))
            piv_x, piv_y = 48, 58
            b_px = piv_x + int(round((-float(ov[7]) * float(ov[5])) / HERO_TEXEL_M))
            b_py = piv_y - int(round(((1.0 - float(ov[8])) * float(ov[6])) / HERO_TEXEL_M))
            r_px = piv_x + int(round(((-float(r_fd[7]) * float(r_fd[5])) + dx_m) / HERO_TEXEL_M))
            r_py = piv_y - int(round((((1.0 - float(r_fd[8])) * float(r_fd[6])) + dy_m) / HERO_TEXEL_M))

            z_order = int(ov[9])
            if z_order == 1:
                cell.alpha_composite(r_crop, (r_px, r_py))
                cell.alpha_composite(b_crop, (b_px, b_py))
            else:
                cell.alpha_composite(b_crop, (b_px, b_py))
                cell.alpha_composite(r_crop, (r_px, r_py))

            zcell = cell.resize((cell.width * zoom, cell.height * zoom), Image.Resampling.NEAREST)
            x_col = 220 + c_idx * col_w
            canvas.alpha_composite(zcell, (x_col - 10, y_row - 8))
            draw.line((x_col + 20, y_row + 58 * zoom - 8, x_col + 230, y_row + 58 * zoom - 8), fill=(90, 110, 90, 180))
            if r_idx == 0:
                draw.text((x_col + 24, 4), lbl, fill=(200, 224, 246, 255))

    qa_out.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(qa_out)
    print(f"Saved QA composite proof: {qa_out}")


if __name__ == "__main__":
    main()
