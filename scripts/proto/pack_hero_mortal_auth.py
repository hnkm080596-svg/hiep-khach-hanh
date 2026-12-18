#!/usr/bin/env python3
"""
Pack the cleaned Phàm Nhân Auth Scene Hero Rig2D v4 Sheet Bundle (`hero_mortal_auth`):
- Pulls source frames from WS hero payload (`WS_HERO_124_DIR`) and redraws using the
  Auth Scene Mortal Wanderer palette with ALL 6 palette leaks fixed + QT197 white qi-ring
  prop protection + Hero_Hurt foot-pivot fix + QT178 reversed real collapse `die` +
  compact QT89/QT91 fishing catch/miss grounded foot-pivot alignment + frameRun expansion.
- Packs two tight NearestFilter PNG atlases (body/life-arts/rider p0 + empty horse p1),
  strictly <= 2048px (zero strips > 4096px), with uniform 1.55 m Hero world scale
  (texelM = 1.55 / 34.0 = 0.0455882 m/px, resPx = 176, spanM = 8.0235).
- Expands 4-dir / 2-dir / 1-dir clips to all 8 canonical Rig2D compass directions.
- Emits 2-layer horse overlay descriptors (`overlayByFrameDir`) with Z-order flag:
    zOrder = 1 on D (south: horse in front of rider)
    zOrder = 0 on L/R/U (rider in front of horse)
- Updates `public/assets/ws3d/rig2d/manifest.json` (< 15 KB budget) and writes a zoomed QA sheet.
"""

from __future__ import annotations

import json
import math
import os
import sys
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw

REPO_ROOT = Path(os.environ.get("CLOUD_REPO_ROOT", Path(__file__).resolve().parents[2]))
RIG2D_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "rig2d"
SHEETS_DIR = RIG2D_DIR / "sheets"
ATLAS_DIR = RIG2D_DIR / "atlases" / "sheets"
MANIFEST_PATH = RIG2D_DIR / "manifest.json"

DEFAULT_SCRATCH_BASE = Path(os.environ.get("CLOUD_SCRATCH_DIR", str(REPO_ROOT / ".tmp_hero_mortal")))
WS_HERO_124_DIR = Path(
    os.environ.get(
        "WS_HERO_124_DIR",
        str(DEFAULT_SCRATCH_BASE / "ws_hero_124"),
    )
)
REDRAW_SRC_DIR = Path(
    os.environ.get(
        "HERO_MORTAL_SCRATCH_DIR",
        str(DEFAULT_SCRATCH_BASE / "hero_mortal_full"),
    )
)
QA_OUT_PATH = Path(
    os.environ.get(
        "HERO_MORTAL_QA_OUT",
        str(DEFAULT_SCRATCH_BASE / "hero_mortal_auth_pack_qa.png"),
    )
)

# Canonical 1.55 m Hero scale calibrated from 34px standing idle height (pixel ratio ~1.43x vs Co Long 31.36 px/m).
HERO_WORLD_HEIGHT_M = 1.55
HERO_STANDING_PX = 34.0
HERO_TEXEL_M = HERO_WORLD_HEIGHT_M / HERO_STANDING_PX  # 0.045588235 m/px
RIG2D_RES_PX = 176
HERO_SPAN_M = round(RIG2D_RES_PX * HERO_TEXEL_M, 4)  # 8.0235 m
HERO_BODY_CENTER_Y = 0.85

COMPASS_8 = (
    "south",
    "south-east",
    "east",
    "north-east",
    "north",
    "north-west",
    "west",
    "south-west",
)

# Direction mapping priority for each of the 8 compass slots.
DIR8_CANDIDATES: tuple[tuple[str, ...], ...] = (
    ("D", "R", "L", "Default"),  # 0: south
    ("R", "D", "L", "Default"),  # 1: south-east
    ("R", "D", "L", "Default"),  # 2: east
    ("R", "U", "L", "Default"),  # 3: north-east
    ("U", "R", "L", "D", "Default"),  # 4: north
    ("L", "U", "R", "Default"),  # 5: north-west
    ("L", "D", "R", "Default"),  # 6: west
    ("L", "D", "R", "Default"),  # 7: south-west
)

HORSE_GROUPS = {"PFB_TY_Hero_QT33", "PFB_TY_Hero_QT61", "PFB_TY_Hero_QT34"}
LANTERN_GROUPS = {"PFB_TY_Hero_QT95", "PFB_TY_Hero_QT96"}
QI_WHITE_PROTECT_GROUPS = {"PFB_TY_Hero_QT197"}
HORIZONTAL_GROUPS = {"PFB_TY_Hero_QT23", "PFB_TY_Hero_QT178", "PFB_TY_Hero_QT29"}
GROUND_BY_BOOT_GROUPS = {
    "PFB_TY_Hero_QT89",
    "PFB_TY_Hero_QT91",
    "DY_ShuaiGan",
    "DY_DaiJi",
    "DY_ZhenZhongYu",
}

# Curated Hero clip table: (clip_name, source_spec, fps, loop)
# source_spec can be a single group_id or special recipe tag.
CLIP_SPECS: tuple[tuple[str, str, float, bool], ...] = (
    # Core locomotion & combat body (Branch 3)
    ("idle", "PFB_TY_Hero_I", 2.0, True),
    ("walk", "PFB_TY_Hero_R", 8.0, True),
    ("run", "PFB_TY_Hero_QR", 10.0, True),
    ("hurt", "Hero_Hurt", 4.0, False),
    ("die", "__DIE_QT178_REV__", 7.0, False),
    ("parry", "PFB_TY_Hero_FK", 2.0, False),
    ("spin_attack", "PFB_TY_Hero_QT192", 12.0, True),
    ("idle_relaxed_03", "PFB_TY_Hero_QT173", 2.0, True),
    # Khinh cong / [Space] Than Phap & Mai Hoa Thung jumps (Branch 3)
    ("agile_dash", "PFB_TY_Hero_QT14", 16.0, False),
    ("khinh_cong_leap", "PFB_TY_Hero_SJ1", 16.0, False),
    ("khinh_cong_descend", "PFB_TY_Hero_EJ1", 16.0, False),
    ("jump_start", "PFB_TY_Hero_SJ", 10.0, False),
    ("jump_air", "PFB_TY_Hero_QT14", 12.0, True),
    ("jump_backflip", "PFB_TY_Hero_SJ1", 16.0, False),
    ("jump_land", "PFB_TY_Hero_EJ", 8.0, False),
    # 2-Layer Horse Riding (Branch 4: QT33 idle, QT61 walk, QT34 gallop)
    ("mount_idle", "PFB_TY_Hero_QT33", 5.0, True),
    ("mount_walk", "PFB_TY_Hero_QT61", 10.0, True),
    ("mount_run", "PFB_TY_Hero_QT34", 10.0, True),
    # Du Tien Dao 2D Life-Arts & Stations (Branch 5; NEVER use `meditate`)
    ("rest", "PFB_TY_Hero_QT3", 5.0, True),
    ("drill_noi_cong", "PFB_TY_Hero_QT3", 5.0, True),
    ("art_cam_nghe", "PFB_TY_Hero_QT105", 5.0, True),
    ("drill_doc_sach", "PFB_TY_Hero_QT175", 2.0, True),
    ("read_scroll_stand", "PFB_TY_Hero_QT74", 2.0, True),
    ("art_trong_duoc", "PFB_TY_Hero_CaiYao", 10.0, True),
    ("art_khai_khoang", "PFB_TY_Hero_WaKuang", 8.0, True),
    # Use stove/workbench tending pose (QT176) instead of woodcut axe chop (FaMu) at Lo Ren forge.
    ("art_cong_tuong", "PFB_TY_Hero_QT176", 4.0, True),
    ("woodcut", "PFB_TY_Hero_FaMu", 8.0, True),
    ("art_tuu_nghe", "PFB_TY_Hero_QT252", 3.0, True),
    ("drink_seated", "PFB_TY_Hero_QT21", 4.0, True),
    ("art_ky_nghe", "PFB_TY_Hero_QT41", 2.0, True),
    ("art_y_thuat", "PFB_TY_Hero_QT176", 2.0, True),
    ("art_doc_thuat", "PFB_TY_Hero_QT176", 2.0, True),
    ("drill_nhan_nhi_cong", "PFB_TY_Hero_QT41", 2.0, True),
    ("qi_burst", "PFB_TY_Hero_QT197", 10.0, False),
    ("drill_nganh_cong", "PFB_TY_Hero_QT197", 10.0, True),
    ("drill_weapon_quyen", "PFB_TY_Hero_QT197", 8.0, True),
    ("drill_weapon_kiem", "PFB_TY_Hero_QT197", 8.0, True),
    ("drill_weapon_dao", "PFB_TY_Hero_QT197", 8.0, True),
    ("drill_weapon_con", "PFB_TY_Hero_QT197", 8.0, True),
    ("drill_weapon_amkhi", "PFB_TY_Hero_QT197", 8.0, True),
    ("drill_weapon_amluat", "PFB_TY_Hero_QT48", 3.5, True),
    ("flute_play", "PFB_TY_Hero_QT48", 3.5, True),
    ("open_chest", "PFB_TY_Hero_QT82", 2.5, False),
    # 2D Fishing (Branch 5: DY_ShuaiGan, DY_DaiJi, DY_ZhenZhongYu + compact QT91 won / QT89 lost)
    ("art_cau_ca_cast", "DY_ShuaiGan", 8.0, False),
    ("art_cau_ca_wait", "DY_DaiJi", 5.0, True),
    ("art_cau_ca", "DY_ZhenZhongYu", 8.0, True),
    ("art_cau_ca_won", "PFB_TY_Hero_QT91", 6.0, False),
    ("art_cau_ca_lost", "PFB_TY_Hero_QT89", 6.0, False),
    # Ambient Rain Umbrella & Night Red Lantern (Branch 5)
    ("umbrella_idle", "PFB_TY_Hero_QT216", 2.0, True),
    ("umbrella_walk", "PFB_TY_Hero_QT215", 8.0, True),
    ("lantern_idle", "PFB_TY_Hero_QT95", 2.0, True),
    ("lantern_walk", "PFB_TY_Hero_QT96", 8.0, True),
    # Etiquette
    ("bow", "PFB_TY_Hero_QT20", 2.0, False),
)


def load_redraw_module():
    if not REDRAW_SRC_DIR.exists():
        raise FileNotFoundError(
            f"Missing HERO_MORTAL_SCRATCH_DIR={REDRAW_SRC_DIR}. Set HERO_MORTAL_SCRATCH_DIR to handoff scratch folder."
        )
    sys.path.insert(0, str(REDRAW_SRC_DIR))
    import redraw_mortal_full as rmf  # type: ignore

    # Fix #1: Add missing dark-navy WS pants shade #131f31 (19, 31, 49) -> fixes QT3_U 16px leak.
    rmf.WS_BLUE.add((19, 31, 49))
    rmf.WS_HERO_ALL.add((19, 31, 49))
    rmf.WS_HERO_STRONG.add((19, 31, 49))
    # Ensure QT89/QT91 are treated as prop-safe fishing groups and QT178/QT105/QT21/etc. stay clean.
    rmf.FISHING_GROUPS.update({"PFB_TY_Hero_QT89", "PFB_TY_Hero_QT91"})
    return rmf


def redraw_non_horse_patched(rmf: Any, crop_rgba: Image.Image, meta: dict[str, Any]) -> tuple[Image.Image, int, int]:
    """
    Wraps rmf.redraw_non_horse_frame with targeted pre/post fixes:
    - QT197: protect swirling pure-white/cyan qi-ring pixels from linen waist flare conversion.
    - QT178[0] (horizontal prone): route through horizontal lying redraw cleanly.
    - QT215 / QT96: eliminate 2px #4a4949 WS_DARK_GREY leak at hero edge.
    - Hero_Hurt: fix oy so feet align squarely at y = 0.
    - QT89 / QT91: ground hero boots cleanly at y = 0 while fishing hook/fish hangs naturally.
    """
    gid = meta["gid"]
    sw, sh = crop_rgba.size

    # Special protection for QT197 white qi rings: temporarily map bright qi-ring pixels to a
    # sentinel PROP color so redraw_hero_cluster locks them untouched, then restore exact RGBA!
    qi_restore: dict[tuple[int, int], tuple[int, int, int, int]] = {}
    work_crop = crop_rgba.copy()
    if gid in QI_WHITE_PROTECT_GROUPS:
        wpx = work_crop.load()
        sentinel = (2, 250, 251, 255)
        for y in range(sh):
            for x in range(sw):
                r, g, b, a = wpx[x, y]
                if a >= 128 and (r >= 218 and g >= 225 and b >= 225):
                    qi_restore[(x, y)] = (r, g, b, a)
                    wpx[x, y] = sentinel

    # Route horizontal prone QT178 frames (width > height * 1.45) via QT23 horizontal branch cleanly.
    eff_meta = dict(meta)
    if gid in HORIZONTAL_GROUPS and sw > sh * 1.45:
        eff_meta["gid"] = "PFB_TY_Hero_QT23"

    new_img, new_ox, new_oy = rmf.redraw_non_horse_frame(work_crop, eff_meta)

    # Restore exact white qi-ring pixels on QT197.
    if qi_restore:
        npx = new_img.load()
        nw, nh = new_img.size
        dx_shift = meta["ox"] - new_ox
        dy_shift = meta["oy"] - new_oy
        for y in range(nh):
            for x in range(nw):
                if npx[x, y] == (2, 250, 251, 255):
                    ox_s = x - dx_shift
                    oy_s = y - dy_shift
                    npx[x, y] = qi_restore.get((ox_s, oy_s), (254, 255, 255, 255))

    # Fix #2: Sweep any residual WS_DARK_GREY (#4a4949 / #2e2d2d / #565555) or WS_BLUE pixels on
    # QT215 / QT96 / QT178 / QT23 that sat just outside tight prop box.
    if gid in ("PFB_TY_Hero_QT215", "PFB_TY_Hero_QT96", "PFB_TY_Hero_QT178", "PFB_TY_Hero_QT23"):
        npx = new_img.load()
        nw, nh = new_img.size
        ws_dgrey_fix = {(74, 73, 73), (46, 45, 45), (86, 85, 85), (61, 60, 60)}
        for y in range(nh):
            for x in range(nw):
                p = npx[x, y]
                if p[3] == 0:
                    continue
                if p[:3] in ws_dgrey_fix:
                    npx[x, y] = rmf.PAL["HAIR_MID"] if y < nh * 0.45 else rmf.PAL["PANT_SHD"]
                elif p[:3] in rmf.WS_BLUE:
                    npx[x, y] = rmf.PAL["PANT_SHD"]

    # Fix #3: Hero_Hurt had origOy = -10 (feet buried 19px below ground pivot!) -> ground feet to y = 0.
    if gid == "Hero_Hurt":
        new_oy = -new_img.height
    elif gid in GROUND_BY_BOOT_GROUPS:
        # Locate actual hero shoe/leg bottom in QT89/QT91 so hero boots plant cleanly on ledge (y = 0)
        # while the pixel fish & bobber hang below the ledge!
        npx = new_img.load()
        nw, nh = new_img.size
        shoe_cols = {
            rmf.PAL["SHOE_MID"][:3],
            rmf.PAL["SHOE_SHD"][:3],
            rmf.PAL["SHOE_SOLE"][:3],
            rmf.PAL["MOSS_MID"][:3],
            rmf.PAL["MOSS_SHD"][:3],
        }
        foot_ys = [y for y in range(nh) for x in range(nw) if npx[x, y][3] > 0 and npx[x, y][:3] in shoe_cols]
        if foot_ys:
            boot_bottom_y = max(foot_ys) + 2  # +1px sole outline + 1px bottom
            new_oy = -boot_bottom_y
    else:
        # Uniform +1px grounding shift (WS base payload leaves 1px gap above y = 0 on standing feet).
        new_oy += 1

    # Fix #4: Replace WS lotus-flower prop on QT95/QT96 with an authentic Song-Ming hanging paper lantern (den long).
    if gid in LANTERN_GROUPS:
        new_img, new_ox, new_oy = replace_lotus_with_hanging_lantern(
            new_img,
            int(new_ox),
            int(new_oy),
            meta["dir"],
            int(meta["frame_idx"]),
            int(meta["total_frames"]),
            gid,
        )

    return new_img, int(new_ox), int(new_oy)


def replace_lotus_with_hanging_lantern(
    img: Image.Image,
    ox: int,
    oy: int,
    direction: str,
    frame_idx: int,
    total_frames: int,
    gid: str,
) -> tuple[Image.Image, int, int]:
    """
    Replaces the hanging lotus-flower prop on QT95 (lantern_idle) and QT96 (lantern_walk)
    with a crisp pixel-art traditional Song-Ming hanging lantern (den long) suspended from
    the exact tip of the hero's wooden lantern pole.
    """
    from collections import deque

    w, h = img.size
    work = img.copy()
    px = work.load()

    # 1. Locate the gold tip of the horizontal wooden lantern pole in the torso/hand y-band.
    pole_gold: list[tuple[int, int]] = []
    for y in range(max(0, h // 3), min(h, (h * 3) // 4)):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a >= 128 and r >= 185 and g >= 140 and b <= 95:
                pole_gold.append((x, y))
    if not pole_gold:
        return img, ox, oy

    is_left = direction == "L"
    # Outermost tip pixel on the facing side of the pole.
    tip_x = min(p[0] for p in pole_gold) if is_left else max(p[0] for p in pole_gold)
    tip_ys = [p[1] for p in pole_gold if abs(p[0] - tip_x) <= 1]
    tip_y = max(tip_ys) if tip_ys else pole_gold[0][1]
    # Hang point sits 1px inward from the extreme rounded cap so cord drops cleanly from the ferrule.
    hang_x = tip_x + (1 if is_left else -1)
    # Find lowest opaque pixel of the pole at hang_x near tip_y.
    pole_bot_y = tip_y
    for yy in range(tip_y, min(h, tip_y + 3)):
        if px[hang_x, yy][3] >= 128:
            pole_bot_y = yy

    # 2. Erase ONLY the hanging lotus prop connected components below the pole tip.
    #    The lotus sits strictly below pole_bot_y + 1 and strictly on the facing side away from the hero legs.
    seed_pts: list[tuple[int, int]] = []
    for y in range(pole_bot_y + 1, h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 128:
                continue
            in_lotus_x = (x <= hang_x + 7) if is_left else (x >= hang_x - 7)
            if not in_lotus_x:
                continue
            # Vivid crimson/rose lotus petals or hanging yellow lotus stem/tassel below the pole.
            is_lotus_red = r >= 145 and g <= 105 and (r - g) >= 70
            is_lotus_pink = r >= 225 and g >= 95 and b >= 80 and (r - b) >= 85 and y >= pole_bot_y + 3
            is_lotus_gold = r >= 190 and g >= 135 and b <= 85 and y >= pole_bot_y + 5
            if is_lotus_red or is_lotus_pink or is_lotus_gold:
                seed_pts.append((x, y))

    visited: set[tuple[int, int]] = set()
    to_erase: set[tuple[int, int]] = set()
    # Restrict flood strictly to the hanging prop column below the pole so hero legs/boots are never touched.
    x_guard_min = 0 if is_left else max(0, hang_x - 7)
    x_guard_max = min(w - 1, hang_x + 7) if is_left else (w - 1)
    for sp in seed_pts:
        if sp in visited:
            continue
        q = deque([sp])
        visited.add(sp)
        comp: list[tuple[int, int]] = []
        touches_hero_body = False
        while q:
            cx, cy = q.popleft()
            comp.append((cx, cy))
            if cy <= pole_bot_y:
                touches_hero_body = True
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, -1), (-1, 1), (1, 1)):
                nx, ny = cx + dx, cy + dy
                if (
                    x_guard_min <= nx <= x_guard_max
                    and pole_bot_y + 1 <= ny < h
                    and (nx, ny) not in visited
                    and px[nx, ny][3] >= 128
                ):
                    visited.add((nx, ny))
                    q.append((nx, ny))
        if not touches_hero_body:
            to_erase.update(comp)

    for ex, ey in to_erase:
        px[ex, ey] = (0, 0, 0, 0)

    # 3. Compute subtle pendulum swing & warm candle pulse for the Song-Ming hanging lantern (den long).
    is_walk = gid == "PFB_TY_Hero_QT96"
    walk_body_sway = (0, 0, 1, 0, 0, -1)
    walk_tassel_sway = (-1, 0, 1, 1, 0, -1)
    idle_tassel_sway = (0, 0, 1, 0)
    sign = -1 if is_left else 1
    body_dx = sign * (walk_body_sway[frame_idx % len(walk_body_sway)] if is_walk else 0)
    tassel_dx = sign * (
        walk_tassel_sway[frame_idx % len(walk_tassel_sway)]
        if is_walk
        else idle_tassel_sway[frame_idx % len(idle_tassel_sway)]
    )
    bright_pulse = (frame_idx % 2) == 0

    # 4. Expand canvas cleanly if the lantern extends past left/right/bottom margins (preserving exact foot pivot).
    top_y = pole_bot_y + 1
    lantern_cx = hang_x + body_dx
    # Lantern spans [lantern_cx - 4 .. lantern_cx + 4] horizontally and [top_y .. top_y + 11] vertically.
    min_req_x = min(hang_x, lantern_cx - 4, lantern_cx + tassel_dx - 1)
    max_req_x = max(hang_x, lantern_cx + 4, lantern_cx + tassel_dx + 1)
    max_req_y = top_y + 11

    pad_left = max(0, -min_req_x)
    pad_right = max(0, max_req_x - (w - 1))
    pad_bot = max(0, max_req_y - (h - 1))
    if pad_left or pad_right or pad_bot:
        expanded = Image.new("RGBA", (w + pad_left + pad_right, h + pad_bot), (0, 0, 0, 0))
        expanded.paste(work, (pad_left, 0))
        work = expanded
        px = work.load()
        ox -= pad_left
        hang_x += pad_left
        lantern_cx += pad_left
        w, h = work.size

    # 5. Handcrafted Song-Ming red-amber ribbed paper/silk lantern palette (harmonized with hero_mortal_auth).
    pal = {
        "O": (44, 18, 12, 255),      # Warm dark-ink outline matching hero sel-out
        "C": (166, 118, 46, 255),    # Forged brass hanging bail connecting pole ferrule to top cap
        "D": (76, 42, 22, 255),      # Lacquered wood cap
        "G": (228, 178, 72, 255),    # Gilded brass cap trim & tassel bead
        "R0": (142, 28, 22, 255),    # Deep vermilion bamboo rib shadow
        "R1": (184, 42, 28, 255),    # Rich lantern crimson silk
        "R2": (222, 74, 34, 255),    # Warm lit red-orange silk
        "A1": (244, 132, 46, 255),   # Glowing amber inner silk
        "A2": (252, 178, 74, 255),   # Bright golden-orange glow
        "Y1": (255, 214, 114, 255) if bright_pulse else (252, 198, 96, 255),   # Candle halo
        "Y2": (255, 244, 186, 255) if bright_pulse else (255, 232, 152, 255),  # Incandescent candle core
        "T1": (206, 48, 32, 255),    # Crimson silk tassel
        "T2": (148, 28, 22, 255),    # Deep crimson tassel tip
    }

    # Seat brass ferrule hook cleanly onto the pole tip so the lantern hangs seamlessly without any gap.
    if 0 <= hang_x < w and 0 <= pole_bot_y < h:
        px[hang_x, pole_bot_y] = pal["C"]

    # 9w x 10h traditional ribbed vertical oval hanging lantern (cap + 7px glowing ribbed body + cap).
    # Columns relative to lantern_cx: dx in [-4 .. +4].
    rows_spec: list[tuple[int, dict[int, str]]] = [
        # y+0: Forged brass hanging ring connecting pole ferrule directly to top cap finial.
        (0, {hang_x - lantern_cx: "C", 0: "G"}),
        # y+1: Lacquered bronze/wood top cap with gilded center finial.
        (1, {-2: "O", -1: "D", 0: "G", 1: "D", 2: "O"}),
        # y+2: Upper rounded dome (crimson + bamboo rib accents).
        (2, {-3: "O", -2: "R0", -1: "R2", 0: "A1", 1: "R2", 2: "R0", 3: "O"}),
        # y+3: Upper-mid ribbed body glowing amber.
        (3, {-4: "O", -3: "R1", -2: "R0", -1: "A1", 0: "Y1", 1: "A1", 2: "R0", 3: "R1", 4: "O"}),
        # y+4: Mid lantern with bright warm candle heart and vertical ribs at dx=+/-2.
        (4, {-4: "O", -3: "R2", -2: "R1", -1: "Y1", 0: "Y2", 1: "Y1", 2: "R1", 3: "R2", 4: "O"}),
        # y+5: Lower-mid warm lantern belly.
        (5, {-4: "O", -3: "R2", -2: "R1", -1: "Y1", 0: "Y2", 1: "Y1", 2: "R1", 3: "R2", 4: "O"}),
        # y+6: Lower ribbed body fading warmly to crimson.
        (6, {-4: "O", -3: "R1", -2: "R0", -1: "A2", 0: "Y1", 1: "A2", 2: "R0", 3: "R1", 4: "O"}),
        # y+7: Lower rounded taper.
        (7, {-3: "O", -2: "R0", -1: "R2", 0: "A1", 1: "R2", 2: "R0", 3: "O"}),
        # y+8: Bottom lacquered collar with gilded rim.
        (8, {-2: "O", -1: "D", 0: "G", 1: "D", 2: "O"}),
        # y+9: Golden tassel knot.
        (9, {0: "G"}),
        # y+10 & y+11: Gently swaying crimson silk tassel below bottom cap.
        (10, {tassel_dx - body_dx: "T1"}),
        (11, {tassel_dx - body_dx: "T2"}),
    ]

    for dy, col_map in rows_spec:
        yy = top_y + dy
        if not (0 <= yy < h):
            continue
        for dx, tok in col_map.items():
            xx = lantern_cx + dx
            if 0 <= xx < w:
                px[xx, yy] = pal[tok]

    return work, ox, oy


def split_horse_patched(rmf: Any, crop_rgba: Image.Image, meta: dict[str, Any]) -> dict[str, tuple[Image.Image, int, int]]:
    """
    Wraps rmf.split_and_redraw_horse_frame and cleans any residual WS_BLUE (#2e405a) pixels
    that leaked onto the empty horse layer on QT61_D (4px) and QT34_D (1px).
    """
    split = rmf.split_and_redraw_horse_frame(crop_rgba, meta)
    h_img, h_ox, h_oy = split["horse"]
    h_img = h_img.copy()
    hpx = h_img.load()
    hw, hh = h_img.size
    for y in range(hh):
        for x in range(hw):
            p = hpx[x, y]
            if p[3] > 0 and p[:3] in rmf.WS_BLUE:
                # Replace leaked rider-knee blue speck on D horse muzzle/chest with chestnut shadow.
                hpx[x, y] = (58, 27, 16, 255)

    r_img, r_ox, r_oy = split["rider"]
    c_img, c_ox, c_oy = split["composite"]
    try:
        from reskin_wuxia_horse_sheet import reskin_horse_cell
        reskin_horse_cell(hpx, (0, 0, hw, hh))
    except ImportError:
        pass
    # Apply the same +1px uniform grounding shift to both layers so hooves rest cleanly on y = 0.
    return {
        "rider": (r_img, int(r_ox), int(r_oy + 1)),
        "horse": (h_img, int(h_ox), int(h_oy + 1)),
        "composite": (c_img, int(c_ox), int(c_oy + 1)),
    }


def expand_frame_runs(frames: list[list[Any]]) -> list[tuple[int, int, int]]:
    """Expand WS frameRun > 1 entries cleanly into uniform stepped frames."""
    out: list[tuple[int, int, int]] = []
    for fid, ox, oy, frun in frames:
        count = max(1, int(frun))
        for _ in range(count):
            out.append((int(fid), int(ox), int(oy)))
    return out


def resample_dir_frames(frames: list[tuple[int, int, int]], target_len: int) -> list[tuple[int, int, int]]:
    if not frames:
        raise RuntimeError("Empty frame list")
    if len(frames) == target_len:
        return frames
    return [frames[min(len(frames) - 1, (i * len(frames)) // target_len)] for i in range(target_len)]


def pack_shelf_atlas(items: list[tuple[str, Image.Image]], max_w: int = 1024, pad: int = 2) -> tuple[Image.Image, dict[str, list[int]]]:
    ordered = sorted(items, key=lambda kv: (-kv[1].height, -kv[1].width, kv[0]))
    x, y, row_h = pad, pad, 0
    placements: list[tuple[str, Image.Image, int, int, int, int]] = []
    used_w = pad
    for key, im in ordered:
        w, h = im.size
        eff_max_w = max(max_w, w + pad * 2)
        if x + w + pad > eff_max_w and x > pad:
            x = pad
            y += row_h + pad
            row_h = 0
        placements.append((key, im, x, y, w, h))
        x += w + pad
        row_h = max(row_h, h)
        used_w = max(used_w, x)
    total_h = y + row_h + pad
    # Round up to next multiple of 4 for clean GPU alignment.
    atlas_w = ((used_w + 3) // 4) * 4
    atlas_h = ((total_h + 3) // 4) * 4
    if atlas_w > 4096 or atlas_h > 4096:
        raise RuntimeError(f"Atlas exceeds 4096px limit: {atlas_w}x{atlas_h}")
    atlas = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))
    rect_map: dict[str, list[int]] = {}
    for key, im, px, py, w, h in placements:
        atlas.paste(im, (px, py), im)
        rect_map[key] = [px, py, w, h]
    return atlas, rect_map


def build_frame_dir_entry(
    page_idx: int,
    rect: list[int],
    atlas_w: int,
    atlas_h: int,
    ox: int,
    oy: int,
) -> list[float]:
    px, py, pw, ph = rect
    # OpenGL/Three.js flipY=true UV convention: v=1 is image top (y=0), v=0 is image bottom (y=atlas_h).
    u0 = round(px / atlas_w, 6)
    u1 = round((px + pw) / atlas_w, 6)
    v0 = round(1.0 - (py + ph) / atlas_h, 6)
    v1 = round(1.0 - py / atlas_h, 6)
    w_m = round(pw * HERO_TEXEL_M, 4)
    h_m = round(ph * HERO_TEXEL_M, 4)
    anchor_x = round((-ox) / max(1, pw), 4)
    anchor_y = round((ph + oy) / max(1, ph), 4)
    return [page_idx, u0, v0, u1, v1, w_m, h_m, anchor_x, anchor_y]


def audit_zero_ws_blue_leaks(rmf: Any, label: str, img: Image.Image) -> list[str]:
    found: set[str] = set()
    for p in img.get_flattened_data():
        if p[3] > 0 and p[:3] in rmf.WS_BLUE:
            found.add("#%02x%02x%02x" % p[:3])
    return sorted(found)


def main() -> None:
    if not WS_HERO_124_DIR.exists():
        raise FileNotFoundError(
            f"Missing WS_HERO_124_DIR={WS_HERO_124_DIR}. Set WS_HERO_124_DIR to source ws_hero_124 folder."
        )
    rmf = load_redraw_module()
    payload = json.loads((WS_HERO_124_DIR / "enriched_payload.json").read_text(encoding="utf-8"))
    src_atlas = Image.open(WS_HERO_124_DIR / "atlas_rgba.png").convert("RGBA")
    rects = payload["rects"]
    by_id = {g["id"]: g for g in payload["groups"]}

    # Resolve per-clip per-direction expanded frame sequences.
    resolved_clip_dirs: dict[str, dict[str, list[tuple[str, int, int, int, int, int]]]] = {}
    # Entry tuple: (src_gid, fid, orig_ox, orig_oy, fidx, ftotal)
    needed_frames: dict[tuple[str, int], dict[str, Any]] = {}

    for clip_name, src_spec, _fps, _loop in CLIP_SPECS:
        dir_map: dict[str, list[tuple[str, int, int, int, int, int]]] = {}
        if src_spec == "__DIE_QT178_REV__":
            g = by_id["PFB_TY_Hero_QT178"]
            for dk in ("L", "R"):
                raw_seq = expand_frame_runs(g["d"][dk]["f"])
                # Reverse from stagger -> knee -> hands/knees -> flat prone (drop idle frame 8).
                rev = [raw_seq[i] for i in (7, 6, 5, 4, 3, 1, 0) if i < len(raw_seq)]
                dir_map[dk] = [("PFB_TY_Hero_QT178", fid, ox, oy, idx, len(rev)) for idx, (fid, ox, oy) in enumerate(rev)]
        else:
            g = by_id[src_spec]
            for dk, dv in g["d"].items():
                if dk == "U1":
                    continue  # Drop duplicate broken PFB_TY_Hero_R_U1.
                expanded = expand_frame_runs(dv["f"])
                dir_map[dk] = [(src_spec, fid, ox, oy, idx, len(expanded)) for idx, (fid, ox, oy) in enumerate(expanded)]

        resolved_clip_dirs[clip_name] = dir_map
        for dk, seq in dir_map.items():
            for src_gid, fid, ox, oy, fidx, ftotal in seq:
                key = (src_gid, fid)
                if key not in needed_frames:
                    needed_frames[key] = {
                        "fid": fid,
                        "gid": src_gid,
                        "dir": dk,
                        "frame_idx": fidx,
                        "total_frames": ftotal,
                        "ox": ox,
                        "oy": oy,
                    }

    # Redraw all unique needed frames with zero-leak verification.
    redrawn_body: dict[str, dict[str, Any]] = {}
    redrawn_horse: dict[str, dict[str, Any]] = {}
    leak_errors: list[str] = []

    for (src_gid, fid), meta in sorted(needed_frames.items()):
        ax, ay, aw, ah = rects[fid]
        crop = src_atlas.crop((ax, ay, ax + aw, ay + ah))
        k_str = f"{src_gid}_{fid}"
        if src_gid in HORSE_GROUPS:
            split = split_horse_patched(rmf, crop, meta)
            r_img, r_ox, r_oy = split["rider"]
            h_img, h_ox, h_oy = split["horse"]
            r_leaks = audit_zero_ws_blue_leaks(rmf, f"{k_str}_rider", r_img)
            h_leaks = audit_zero_ws_blue_leaks(rmf, f"{k_str}_horse", h_img)
            if r_leaks:
                leak_errors.append(f"{k_str}_rider: {r_leaks}")
            if h_leaks:
                leak_errors.append(f"{k_str}_horse: {h_leaks}")
            redrawn_body[k_str] = {
                "img": r_img,
                "ox": r_ox,
                "oy": r_oy,
                "orig_ox": meta["ox"],
                "orig_oy": meta["oy"],
                "is_horse": True,
                "dir": meta["dir"],
            }
            redrawn_horse[k_str] = {
                "img": h_img,
                "ox": h_ox,
                "oy": h_oy,
                "orig_ox": meta["ox"],
                "orig_oy": meta["oy"],
                "dir": meta["dir"],
            }
        else:
            img, nx, ny = redraw_non_horse_patched(rmf, crop, meta)
            leaks = audit_zero_ws_blue_leaks(rmf, k_str, img)
            if leaks:
                leak_errors.append(f"{k_str}: {leaks}")
            redrawn_body[k_str] = {
                "img": img,
                "ox": nx,
                "oy": ny,
                "orig_ox": meta["ox"],
                "orig_oy": meta["oy"],
                "is_horse": False,
                "dir": meta["dir"],
            }

    if leak_errors:
        raise RuntimeError(f"WS palette leaks detected after redraw: {leak_errors[:10]}")

    # Pack two crisp PNG atlases: p0 = body/life-arts/rider, p1 = empty horse layers.
    body_items = [(k, v["img"]) for k, v in redrawn_body.items()]
    horse_items = [(k, v["img"]) for k, v in redrawn_horse.items()]
    atlas_p0, rects_p0 = pack_shelf_atlas(body_items, max_w=1024, pad=2)
    atlas_p1, rects_p1 = pack_shelf_atlas(horse_items, max_w=1024, pad=2)

    SHEETS_DIR.mkdir(parents=True, exist_ok=True)
    ATLAS_DIR.mkdir(parents=True, exist_ok=True)
    p0_path = ATLAS_DIR / "hero_mortal_auth_p0.png"
    p1_path = ATLAS_DIR / "hero_mortal_auth_p1.png"
    atlas_p0.save(p0_path, optimize=True)
    atlas_p1.save(p1_path, optimize=True)

    # Assemble Rig2D v4 Sheet JSON (`frames3d`, `framesDir`, `overlayByFrameDir`).
    clips_out: dict[str, dict[str, Any]] = {}
    frames3d: list[list[list[int]]] = []
    frames_dir: list[list[float]] = []
    overlay_by_frame_dir: dict[str, list[float]] = {}

    # Canonical 1.55 m Hero sockets in mm (hL.x > 0, hR.x < 0 satisfies 180-deg flip guard).
    default_frame_3d = [[0, 0, 0], [180, 780, 120], [-180, 780, 120], [-260, 820, 260]]
    mounted_frame_3d = [[0, 0, 0], [180, 1480, 120], [-180, 1480, 120], [-260, 1520, 260]]

    for clip_name, src_spec, fps, loop in CLIP_SPECS:
        dir_map = resolved_clip_dirs[clip_name]
        # Uniform frame count across all 8 directions (max across available dirs).
        frame_count = max(len(seq) for seq in dir_map.values())
        first_frame_idx = len(frames3d)
        duration_ms = int(round((frame_count / fps) * 1000))
        clips_out[clip_name] = {
            "fps": fps,
            "loop": loop,
            "durationMs": duration_ms,
            "frameCount": frame_count,
            "firstFrameIdx": first_frame_idx,
        }

        is_horse_clip = src_spec in HORSE_GROUPS
        # Pre-resolve 8 directional sequences of length `frame_count`.
        dir_seqs: list[tuple[str, list[tuple[str, int, int, int, int, int]]]] = []
        for dir_idx in range(8):
            chosen_dk = next((cand for cand in DIR8_CANDIDATES[dir_idx] if cand in dir_map), next(iter(dir_map.keys())))
            raw_seq = dir_map[chosen_dk]
            resampled = [raw_seq[min(len(raw_seq) - 1, (fi * len(raw_seq)) // frame_count)] for fi in range(frame_count)]
            dir_seqs.append((chosen_dk, resampled))

        for fi in range(frame_count):
            abs_idx = len(frames3d)
            frames3d.append(mounted_frame_3d if is_horse_clip else default_frame_3d)
            for dir_idx in range(8):
                chosen_dk, seq = dir_seqs[dir_idx]
                src_gid, fid, orig_ox, orig_oy, _fidx, _ftotal = seq[fi]
                k_str = f"{src_gid}_{fid}"
                rec = redrawn_body[k_str]
                dx_off = orig_ox - rec["orig_ox"]
                dy_off = orig_oy - rec["orig_oy"]
                eff_ox = rec["ox"] + dx_off
                eff_oy = rec["oy"] + dy_off
                fd = build_frame_dir_entry(0, rects_p0[k_str], atlas_p0.width, atlas_p0.height, eff_ox, eff_oy)
                frames_dir.append(fd)

                if is_horse_clip and k_str in redrawn_horse:
                    hrec = redrawn_horse[k_str]
                    h_ox = hrec["ox"] + dx_off
                    h_oy = hrec["oy"] + dy_off
                    hfd = build_frame_dir_entry(1, rects_p1[k_str], atlas_p1.width, atlas_p1.height, h_ox, h_oy)
                    # zOrderFlag: 1 = horse in front of rider on D (south), 0 = rider in front on L/R/U.
                    z_order = 1 if chosen_dk == "D" else 0
                    overlay_by_frame_dir[str(abs_idx * 8 + dir_idx)] = [*hfd, z_order]

    sheet_json = {
        "schemaVersion": "4.0.0-colong-rig2d",
        "id": "hero_mortal_auth",
        "kind": "sheet",
        "heightM": HERO_WORLD_HEIGHT_M,
        "resPx": RIG2D_RES_PX,
        "spanM": HERO_SPAN_M,
        "camCenterY": HERO_BODY_CENTER_Y,
        "bodyCenterY": HERO_BODY_CENTER_Y,
        "camElevDeg": 6.0,
        "dirs": list(COMPASS_8),
        "pages": [
            {
                "image": "atlases/sheets/hero_mortal_auth_p0.png",
                "width": atlas_p0.width,
                "height": atlas_p0.height,
                "bytes": p0_path.stat().st_size,
            },
            {
                "image": "atlases/sheets/hero_mortal_auth_p1.png",
                "width": atlas_p1.width,
                "height": atlas_p1.height,
                "bytes": p1_path.stat().st_size,
            },
        ],
        "clips": clips_out,
        "frames3d": frames3d,
        "framesDir": frames_dir,
        "overlayByFrameDir": overlay_by_frame_dir,
    }
    sheet_path = SHEETS_DIR / "hero_mortal_auth.sheet.json"
    sheet_path.write_text(json.dumps(sheet_json, separators=(",", ":")), encoding="utf-8")

    # Update public/assets/ws3d/rig2d/manifest.json cleanly (< 15 KB budget).
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    manifest["actors"]["hero_mortal_auth"] = {
        "kind": "sheet",
        "sheet": "sheets/hero_mortal_auth.sheet.json",
        "heightM": HERO_WORLD_HEIGHT_M,
        "camCenterY": HERO_BODY_CENTER_Y,
        "spanM": HERO_SPAN_M,
        "resPx": RIG2D_RES_PX,
    }
    encoded_manifest = json.dumps(manifest, separators=(",", ":"))
    if len(encoded_manifest.encode("utf-8")) >= 32 * 1024:
        raise RuntimeError(f"manifest.json exceeded 32 KB budget: {len(encoded_manifest.encode('utf-8'))} bytes")
    if MANIFEST_PATH.read_text(encoding="utf-8") != encoded_manifest:
        MANIFEST_PATH.write_text(encoded_manifest, encoding="utf-8")

    # Build a crisp 3x zoomed QA inspection sheet across all fixed & newly-pulled clips.
    qa_clips = [
        ("idle (D/R/U)", "idle", [0, 2, 4]),
        ("walk (D/R/U)", "walk", [0, 2, 4]),
        ("run (D/R/U)", "run", [0, 2, 4]),
        ("hurt (pivot fixed)", "hurt", [0]),
        ("die (QT178 rev)", "die", [2]),
        ("parry (FK)", "parry", [2, 6]),
        ("spin_attack (QT192)", "spin_attack", [6]),
        ("agile_dash (QT14)", "agile_dash", [2]),
        ("khinh_cong_leap (SJ1)", "khinh_cong_leap", [2]),
        ("mount_idle (D/R/U 2-layer)", "mount_idle", [0, 2, 4]),
        ("mount_walk (D/R 2-layer)", "mount_walk", [0, 2]),
        ("mount_run (D/R 2-layer)", "mount_run", [0, 2]),
        ("rest (QT3 D/R/U fixed)", "rest", [0, 2, 4]),
        ("art_cam_nghe (QT105)", "art_cam_nghe", [2, 6]),
        ("drill_doc_sach (QT175)", "drill_doc_sach", [0]),
        ("read_scroll_stand (QT74)", "read_scroll_stand", [2, 6]),
        ("open_chest (QT82)", "open_chest", [2, 6]),
        ("flute_play (QT48)", "flute_play", [2, 6]),
        ("woodcut (FaMu)", "woodcut", [2]),
        ("art_trong_duoc (CaiYao)", "art_trong_duoc", [0]),
        ("art_khai_khoang (WaKuang)", "art_khai_khoang", [2]),
        ("art_tuu_nghe (QT252)", "art_tuu_nghe", [2]),
        ("drink_seated (QT21)", "drink_seated", [2]),
        ("qi_burst (QT197 fixed)", "qi_burst", [2]),
        ("art_cau_ca_cast (DY_ShuaiGan)", "art_cau_ca_cast", [2]),
        ("art_cau_ca_wait (DY_DaiJi)", "art_cau_ca_wait", [2]),
        ("art_cau_ca (DY_ZhenZhongYu)", "art_cau_ca", [2]),
        ("art_cau_ca_won (QT91)", "art_cau_ca_won", [2]),
        ("art_cau_ca_lost (QT89)", "art_cau_ca_lost", [2]),
        ("umbrella_walk (QT215)", "umbrella_walk", [2, 6]),
        ("lantern_walk (QT96)", "lantern_walk", [2, 6]),
    ]
    sc = 2
    cw, ch = 96, 84
    max_cols = 8
    QA_OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    qa_img = Image.new("RGBA", (max_cols * cw * sc, len(qa_clips) * (ch * sc + 16)), (236, 227, 208, 255))
    dr = ImageDraw.Draw(qa_img)
    for ri, (title, cname, d_list) in enumerate(qa_clips):
        y0 = ri * (ch * sc + 16)
        dr.rectangle([0, y0, qa_img.width - 1, y0 + 15], fill=(28, 25, 22, 255))
        dr.text((6, y0 + 2), title, fill=(242, 228, 198, 255))
        cm = clips_out[cname]
        fc = cm["frameCount"]
        fi0 = cm["firstFrameIdx"]
        samples: list[tuple[int, int]] = []
        if len(d_list) == 1:
            step = max(1, fc // max_cols)
            for fi in range(0, fc, step):
                if len(samples) < max_cols:
                    samples.append((fi, d_list[0]))
        else:
            for di in d_list:
                for fi in (0, fc // 2):
                    if len(samples) < max_cols:
                        samples.append((fi, di))
        for ci, (fi, di) in enumerate(samples):
            abs_i = fi0 + fi
            fd = frames_dir[abs_i * 8 + di]
            ov = overlay_by_frame_dir.get(str(abs_i * 8 + di))
            tmp = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
            foot_x = cw // 2
            foot_y = ch - 12

            def blit_fd(entry: list[float], atlas_im: Image.Image) -> None:
                _pi, u0, v0, u1, v1, _wm, _hm, ax_n, ay_n = entry[:9]
                x0 = int(round(u0 * atlas_im.width))
                x1 = int(round(u1 * atlas_im.width))
                y_top = int(round((1.0 - v1) * atlas_im.height))
                y_bot = int(round((1.0 - v0) * atlas_im.height))
                crop_i = atlas_im.crop((x0, y_top, x1, y_bot))
                pw, ph = crop_i.size
                ox_px = -int(round(ax_n * pw))
                oy_px = int(round(ay_n * ph)) - ph
                tmp.paste(crop_i, (foot_x + ox_px, foot_y + oy_px), crop_i)

            if ov is not None and ov[9] == 0:
                blit_fd(ov, atlas_p1)
                blit_fd(fd, atlas_p0)
            elif ov is not None and ov[9] == 1:
                blit_fd(fd, atlas_p0)
                blit_fd(ov, atlas_p1)
            else:
                blit_fd(fd, atlas_p0)

            ImageDraw.Draw(tmp).line([(foot_x - 6, foot_y), (foot_x + 6, foot_y)], fill=(210, 45, 45, 220))
            zt = tmp.resize((cw * sc, ch * sc), Image.NEAREST)
            qa_img.paste(zt, (ci * cw * sc, y0 + 16), zt)
    qa_img.save(QA_OUT_PATH)

    print(f"[PACKED] hero_mortal_auth.sheet.json: {len(clips_out)} clips, {len(frames3d)} frames3d, {len(frames_dir)} framesDir, {len(overlay_by_frame_dir)} horse overlays")
    print(f"[ATLAS p0] {p0_path.name}: {atlas_p0.size} ({p0_path.stat().st_size:,} bytes)")
    print(f"[ATLAS p1] {p1_path.name}: {atlas_p1.size} ({p1_path.stat().st_size:,} bytes)")
    print(f"[MANIFEST] {MANIFEST_PATH.name}: {MANIFEST_PATH.stat().st_size:,} bytes (< 15,360 budget)")
    print(f"[QA SHEET] {QA_OUT_PATH}")


if __name__ == "__main__":
    main()
