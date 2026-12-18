"""Offline Blender 5.2 Co Long 3D -> Pure 2D Rig2D v4 Baker (176px HD-2D + Whole-Body Sheets).

Generates v4 Pure-2D assets in public/assets/ws3d/rig2d/:
  - 2 Modular Hero actors (vo_mon_nam_ba026, vo_mon_nu_dd001) @ 176px (5.6123m = 31.36 px/m, 10 FPS)
  - 28 Modular parts (10 hairs with poseOverrides + 18 outfits with gravity drape) @ 176px
  - 12 Hand weapons (5 combat + 7 tools) with thin-blade alpha preservation + 8-dir bladeSpanBind @ 176px
  - 22 Scene 01B Creation entries @ 176px (exact same faceless HD-2D density as gameplay)
  - 37 Whole-Body 8-Dir Sheets (34 NPCs @ 5 FPS 8f + 2 Mobs & 1 Boss @ 10 FPS 15 clips), packed <= 2048px PNGs
  - 2 R2D3 binary animation banks (hero_male.rig2d.bin, hero_female.rig2d.bin)

Usage:
  Stage 1 smoke test + proof contact sheet:
    "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --python scripts/proto/bake_colong_rig2d_v4.py -- --stage1 --smoke-sheet <path.png>
  Full 4-worker parallel bake + clean v3 removal + audit + roster proof:
    python scripts/proto/bake_colong_rig2d_v4.py --parallel 4 --clean-v3 --roster-sheet <path.png>
  Audit existing v4 output:
    python scripts/proto/bake_colong_rig2d_v4.py --audit-only
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import struct
import subprocess
import sys
import tempfile
import time
import zlib
from collections import defaultdict
from typing import Any

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(line_buffering=True)
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(line_buffering=True)

import numpy as np

_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if _THIS_DIR not in sys.path:
    sys.path.insert(0, _THIS_DIR)

from rig2d_pixel_hygiene import (  # noqa: E402
    apply_outer_ink_outline_1px_clean,
    clean_tile_hygiene,
    downsample_tile_mode,
    quantize_tiles_regional_ws,
    sanitize_rgb_fg,
    simplify_material_albedo,
)

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
REPO_ASSETS_WS3D = os.path.join(REPO_ROOT, "public", "assets", "ws3d")
ARCHIVE_SOURCE_WS3D = os.path.join(REPO_ROOT, "art-source", "colong_3d_source")
PBR_MAPS_ROOT = os.path.join(REPO_ROOT, "tools", "wuxia-sprite-pipeline", "work", "_pbr_maps")
OUT_DIR = os.path.join(REPO_ASSETS_WS3D, "rig2d")
PARTS_DIR = os.path.join(OUT_DIR, "parts")
SHEETS_DIR = os.path.join(OUT_DIR, "sheets")
BANKS_DIR = os.path.join(OUT_DIR, "banks")
ATLASES_DIR = os.path.join(OUT_DIR, "atlases")

BLENDER_EXE_DEFAULT = r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"

SCHEMA_VERSION = "4.0.0-colong-rig2d"
SPAN_M = 5.6123
RES_PX = 176
BUST_RES_PX = 176
BUST_SPAN_M = SPAN_M
BUST_CAM_CENTER_Y = 1.02
RENDER_SCALE = 3
CAM_CENTER_Y = 1.02
CAM_ELEV_DEG = 6.0
CAM_ELEV_RAD = math.radians(CAM_ELEV_DEG)
CAM_DIST = 16.0
STEPPED_FPS = 10
NPC_STEPPED_FPS = 5
NPC_CLIP_FRAMES = 8
ALPHA_THRESHOLD = 0.42
ALPHA_THRESHOLD_HAIR = 0.14
SCALE_MIN = 0.45
SCALE_MAX = 1.18
TILE_PAD_PX = 2
MAX_ATLAS_PAGE_PX = 2048
MAX_PALETTE_COLORS = 64

DIRS_8: list[str] = [
    "south", "south-east", "east", "north-east",
    "north", "north-west", "west", "south-west",
]
DIR_INDEX = {d: i for i, d in enumerate(DIRS_8)}
DIR_YAW_RAD: dict[str, float] = {
    "south": 0.0,
    "south-east": math.pi * 0.25,
    "east": math.pi * 0.5,
    "north-east": math.pi * 0.75,
    "north": math.pi,
    "north-west": -math.pi * 0.75,
    "west": -math.pi * 0.5,
    "south-west": -math.pi * 0.25,
}

BONES: list[str] = [
    "pelvis", "torso", "head", "hair_back_1", "hair_back_2",
    "upperarm_L", "forearm_L", "hand_L", "upperarm_R", "forearm_R", "hand_R",
    "thigh_L", "calf_L", "foot_L", "thigh_R", "calf_R", "foot_R",
    "skirt_L", "skirt_R", "weapon_R", "weapon_L",
]
BONE_INDEX = {name: idx for idx, name in enumerate(BONES)}
BONE_PARENTS: list[int] = [
    -1, 0, 1, 2, 3,
    1, 5, 6,
    1, 8, 9,
    0, 11, 12,
    0, 14, 15,
    0, 0,
    10, 7,
]

SLOTS: list[str] = [
    "hair_back", "weapon_L", "skirt_back",
    "thigh_L", "calf_L", "foot_L",
    "thigh_R", "calf_R", "foot_R",
    "pelvis", "torso_skirt", "torso",
    "upperarm_L", "forearm_L", "hand_L",
    "upperarm_R", "forearm_R", "hand_R",
    "head", "hair_front", "weapon_R", "outfit_hood",
]
SLOT_INDEX = {name: idx for idx, name in enumerate(SLOTS)}

SLOT_PRIMARY_BONE: dict[str, int] = {
    "hair_back": BONE_INDEX["hair_back_1"],
    "weapon_L": BONE_INDEX["weapon_L"],
    "skirt_back": BONE_INDEX["pelvis"],
    "thigh_L": BONE_INDEX["thigh_L"],
    "calf_L": BONE_INDEX["calf_L"],
    "foot_L": BONE_INDEX["foot_L"],
    "thigh_R": BONE_INDEX["thigh_R"],
    "calf_R": BONE_INDEX["calf_R"],
    "foot_R": BONE_INDEX["foot_R"],
    "pelvis": BONE_INDEX["pelvis"],
    "torso_skirt": BONE_INDEX["pelvis"],
    "torso": BONE_INDEX["torso"],
    "upperarm_L": BONE_INDEX["upperarm_L"],
    "forearm_L": BONE_INDEX["forearm_L"],
    "hand_L": BONE_INDEX["hand_L"],
    "upperarm_R": BONE_INDEX["upperarm_R"],
    "forearm_R": BONE_INDEX["forearm_R"],
    "hand_R": BONE_INDEX["hand_R"],
    "head": BONE_INDEX["head"],
    "hair_front": BONE_INDEX["head"],
    "weapon_R": BONE_INDEX["weapon_R"],
    "outfit_hood": BONE_INDEX["head"],
}

DEFORMABLE_SLOTS = {"torso_skirt", "skirt_back", "hair_back"}
MESH_ALLOWED_BONES: dict[str, list[int]] = {
    "torso_skirt": [
        BONE_INDEX["pelvis"],
        BONE_INDEX["thigh_L"], BONE_INDEX["thigh_R"],
        BONE_INDEX["skirt_L"], BONE_INDEX["skirt_R"],
    ],
    "skirt_back": [
        BONE_INDEX["pelvis"],
        BONE_INDEX["thigh_L"], BONE_INDEX["thigh_R"],
        BONE_INDEX["skirt_L"], BONE_INDEX["skirt_R"],
    ],
    "hair_back": [
        BONE_INDEX["head"], BONE_INDEX["hair_back_1"], BONE_INDEX["hair_back_2"],
    ],
}

POSE_FLAG_LOTUS = 1 << 0
POSE_FLAG_PRONE = 1 << 1
POSE_FLAG_INVERTED = 1 << 2

LOTUS_OVERRIDE_SLOTS = [
    "torso", "pelvis", "torso_skirt", "skirt_back",
    "thigh_L", "calf_L", "foot_L",
    "thigh_R", "calf_R", "foot_R",
    "hair_front", "hair_back", "outfit_hood",
]
PRONE_OVERRIDE_SLOTS = [
    "torso", "pelvis", "torso_skirt", "skirt_back",
    "thigh_L", "calf_L", "foot_L",
    "thigh_R", "calf_R", "foot_R",
    "upperarm_L", "forearm_L", "hand_L",
    "upperarm_R", "forearm_R", "hand_R",
    "head", "hair_front", "hair_back", "outfit_hood",
]
INVERTED_OVERRIDE_SLOTS = [
    "torso", "pelvis", "torso_skirt", "skirt_back",
    "thigh_L", "calf_L", "foot_L",
    "thigh_R", "calf_R", "foot_R",
    "head", "hair_front", "hair_back", "outfit_hood",
]

CUTOUT_MAT_RE = re.compile(
    r"hair|cutout|transparent|transpant|cut_mod|beard|bread|eyebrow|eyeblow|cloth_?a|cloth_?c|cloht_c|cloth_mod|2side|fur|decorate",
    re.I,
)
EYE_SUPPRESS_RE = re.compile(r"eye(?:brow|blow)?|mouth|lash", re.I)
FACE_MAT_RE = re.compile(r"face|head", re.I)
DRAPE_CHAIN_RE = re.compile(r"cloth_(?:upperarm|forearm|clavicle|cloak|top|head_b)|ccloth_loak|^cloak_", re.I)
SKIP_RIGID_SEC_RE = re.compile(
    r"cloth_(?:upperarm|clavicle|cloak|spine|pelvis|cloth|coat|scarf|top|[fblr]{1,3}\d*$)|ccloth_loak|cloak_|skirt|ribbon|rope_|waist_acc|wee_belt|rock_|^(?:r|l|f|b|fl|fr|bl|br)\d",
    re.I,
)

PBR_SUBDIR_BY_ACTOR: dict[str, str] = {
    "vo_mon_nam_ba026": "ba026",
    "vo_mon_nu_dd001": "dd001",
    "mob_moc_nhan_za001": "za001",
    "mob_son_tac_bc003": "bc003",
}

HERO_ACTOR_IDS = ("vo_mon_nam_ba026", "vo_mon_nu_dd001")
ORDINARY_CITIZEN_WALK_IDS: tuple[str, ...] = (
    "npc_tap_hoa_bb001",
    "npc_tieu_nhi_bc022",
    "npc_truong_thon_bb018",
    "npc_nghe_moc_lao_nong_bd076",
    "npc_nghe_hoa_tuu_quan_ec001",
    "npc_nghe_thuy_dai_phu_bb003",
    "npc_nghe_kim_tho_ren_bc002",
    "npc_cai_bang_de_tu_bd035",
)
WEAPON_IDS: list[str] = [
    "wp2001a_sword", "wp3001a_saber", "wp4002a_staff", "wp_dagger", "wp_flute",
    "wp_pickaxe", "wp_hammer", "wp_blade_blank", "wp_furnace_fan", "wp_alchemy_ladle", "wp_wine_gourd", "wp_open_book",
]
ACTIVE_ORIGIN_OUTFIT_IDS: list[str] = [
    "outfit_ba001", "outfit_ba010", "outfit_ba018", "outfit_ba020", "outfit_bb033",
    "outfit_da001", "outfit_da004", "outfit_da011", "outfit_db005", "outfit_db018",
]
HERO_ANIM_PACKS: list[str] = [
    "hero_anim_du_tien_dao.glb",
    "hero_anim_thieu_lam_con.glb",
    "hero_anim_thieu_lam_dao.glb",
    "hero_anim_vo_dang_kiem.glb",
    "hero_anim_vo_dang_quyen.glb",
    "hero_anim_vo_mon_quyen.glb",
    "hero_anim_weapon_locomotion.glb",
]
ONE_SHOT_EXACT = {
    "die", "hurt", "attack", "parry",
    "run_stop", "draw_weapon", "sheath_weapon", "jump_start", "jump_land",
}

WP_TIP_LOCAL_BL = (-0.2359, -0.0017, -0.9888)
# ha_Hand_L in Co Long skeletons is ~180deg X-rotated relative to ha_Hand_R.
WP_TIP_L_LOCAL_BL = (-0.2359, 0.0017, 0.9888)
SABER_GUARD_LOCAL_BL = (-0.0899, 0.0015, -0.0794)
SABER_TIP_LOCAL_BL = (-0.2396, -0.0018, -1.0117)


def src_ws3d_path(*parts: str) -> str:
    live = os.path.join(REPO_ASSETS_WS3D, *parts)
    return live if os.path.isfile(live) else os.path.join(ARCHIVE_SOURCE_WS3D, *parts)


def is_repeating_clip_key(key: str) -> bool:
    if (
        key in ONE_SHOT_EXACT
        or key.endswith(("_enter", "_exit"))
        or key.startswith(("attack_", "skill_", "parry_", "hurt_"))
    ):
        return False
    return (
        key.endswith("_loop")
        or key.startswith("combat_idle")
        or key.startswith("idle_relaxed_")
        or key.startswith("stance_")
        or key.startswith("run_")
        or key.startswith("walk_")
        or True
    )


def q4(val: float) -> float:
    if not math.isfinite(val):
        raise ValueError(f"Non-finite float: {val}")
    r = round(float(val), 4)
    return 0.0 if r == 0.0 else r


def q6(val: float) -> float:
    if not math.isfinite(val):
        raise ValueError(f"Non-finite float: {val}")
    r = round(float(val), 6)
    return 0.0 if r == 0.0 else r


def tile_uv_rect_q6(ax0: int, ay0: int, ax1: int, ay1: int, aw: int, ah: int) -> tuple[float, float, float, float]:
    return q6(ax0 / aw), q6(ay0 / ah), q6(ax1 / aw), q6(ay1 / ah)


def clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else (hi if v > hi else v)


def next_pow2(n: int) -> int:
    p = 1
    while p < n:
        p <<= 1
    return p


def write_compact_json(path: str, obj: Any) -> int:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    text = json.dumps(obj, separators=(",", ":"), ensure_ascii=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    return len(text.encode("utf-8"))


def write_png_rgba(path: str, rgba_bottom_up: np.ndarray) -> None:
    h, w, c = rgba_bottom_up.shape
    assert c == 4 and rgba_bottom_up.dtype == np.uint8
    top_down = np.ascontiguousarray(rgba_bottom_up[::-1])
    raw = bytearray()
    stride = w * 4
    buf = top_down.tobytes()
    for y in range(h):
        raw.append(0)
        raw.extend(buf[y * stride : (y + 1) * stride])

    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=6)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)


def read_png_rgba_top_down(path: str) -> np.ndarray:
    with open(path, "rb") as f:
        sig = f.read(8)
        assert sig == b"\x89PNG\r\n\x1a\n", f"Bad PNG signature: {path}"
        w = h = 0
        idat_parts: list[bytes] = []
        while True:
            hdr = f.read(8)
            if len(hdr) < 8:
                break
            length, ctype = struct.unpack(">I4s", hdr)
            data = f.read(length)
            f.read(4)
            if ctype == b"IHDR":
                w, h = struct.unpack(">II", data[:8])
            elif ctype == b"IDAT":
                idat_parts.append(data)
            elif ctype == b"IEND":
                break
    raw = zlib.decompress(b"".join(idat_parts))
    stride = w * 4 + 1
    out = np.empty((h, w, 4), dtype=np.uint8)
    for y in range(h):
        out[y] = np.frombuffer(raw, dtype=np.uint8, count=w * 4, offset=y * stride + 1).reshape((w, 4))
    return out


def read_targa_raw_rgba_bottom_up(path: str) -> np.ndarray:
    with open(path, "rb") as f:
        data = f.read()
    id_len, _, img_type, _, _, _, _, _, w, h, bpp, desc = struct.unpack("<BBBHHBHHHHBB", data[:18])
    assert img_type == 2 and bpp == 32, f"Unsupported TGA format: img_type={img_type}, bpp={bpp}"
    arr = np.frombuffer(data, dtype=np.uint8, count=w * h * 4, offset=18 + id_len).reshape((h, w, 4))
    rgba = arr[:, :, [2, 1, 0, 3]]
    if desc & 0x20:
        rgba = rgba[::-1]
    return np.ascontiguousarray(rgba)


def downsample_tile_vectorized(
    rgba_hi: np.ndarray,
    out_res: int,
    is_weapon: bool = False,
    is_hair: bool = False,
    is_whole_body: bool = False,
) -> np.ndarray:
    """3x3 mode downsample + RC-B4 per-tile pixel hygiene (pinholes, 1px bridge, island prune, stray scrub)."""
    ds = downsample_tile_mode(rgba_hi, out_res, RENDER_SCALE, is_weapon=is_weapon, is_hair=is_hair)
    return clean_tile_hygiene(ds, is_weapon=is_weapon, is_whole_body=is_whole_body)


def apply_outer_ink_outline_1px(rgba_bottom_up: np.ndarray) -> np.ndarray:
    """Apply strict exterior-only 1px #1b1613 outer ink contour with 0 interior holes/ink."""
    return apply_outer_ink_outline_1px_clean(rgba_bottom_up)


def quantize_tiles_v4(
    tiles_list: list[dict[str, Any]],
    max_colors: int = MAX_PALETTE_COLORS,
    preserve_outline_ink: bool = False,
) -> None:
    """Regional 2-3 tone cel quantization (Wandering Sword style) + post-quantization stray scrub."""
    quantize_tiles_regional_ws(tiles_list, max_colors=max_colors, preserve_outline_ink=preserve_outline_ink)


def pack_tiles_pow2(
    tiles: list[dict[str, Any]],
    pad: int = TILE_PAD_PX,
    max_dim: int = MAX_ATLAS_PAGE_PX,
) -> tuple[np.ndarray, int, int, dict[str, tuple[int, int, int, int]]]:
    """Pack single-page atlas <= max_dim x max_dim."""
    if not tiles:
        return np.zeros((64, 64, 4), dtype=np.uint8), 64, 64, {}
    sorted_tiles = sorted(tiles, key=lambda t: (-t["h"], -t["w"], t["key"]))
    total_area = sum((t["w"] + 2 * pad) * (t["h"] + 2 * pad) for t in sorted_tiles)
    max_tw = max(t["w"] + 2 * pad for t in sorted_tiles)
    max_th = max(t["h"] + 2 * pad for t in sorted_tiles)
    cands = [p for p in (64, 128, 256, 512, 1024, 2048) if p <= max_dim]
    best_layout = None
    best_area = 10**18
    for w_cand in cands:
        if w_cand < max_tw or w_cand * max_dim < total_area:
            continue
        x = y = shelf_h = 0
        placements: dict[str, tuple[int, int, int, int]] = {}
        ok = True
        for t in sorted_tiles:
            pw, ph = t["w"] + 2 * pad, t["h"] + 2 * pad
            if x + pw > w_cand:
                x, y, shelf_h = 0, y + shelf_h, 0
            if y + ph > max_dim:
                ok = False
                break
            placements[t["key"]] = (x + pad, y + pad, x + pad + t["w"], y + pad + t["h"])
            x += pw
            shelf_h = max(shelf_h, ph)
        if not ok:
            continue
        h_needed = next_pow2(max(64, y + shelf_h, max_th))
        if h_needed > max_dim:
            continue
        area = w_cand * h_needed
        if area < best_area or (area == best_area and abs(w_cand - h_needed) < abs(best_layout[0] - best_layout[1])):
            best_area = area
            best_layout = (w_cand, h_needed, placements)
    if best_layout is None:
        raise RuntimeError(f"Tiles exceed {max_dim}x{max_dim} single-page atlas budget")
    aw, ah, placements = best_layout
    atlas = np.zeros((ah, aw, 4), dtype=np.uint8)
    for t in sorted_tiles:
        x0, y0, x1, y1 = placements[t["key"]]
        atlas[y0:y1, x0:x1, :] = t["rgba"]
    return atlas, aw, ah, placements


def pack_tiles_pages_pow2(
    tiles: list[dict[str, Any]],
    pad: int = TILE_PAD_PX,
    max_dim: int = MAX_ATLAS_PAGE_PX,
) -> tuple[list[tuple[np.ndarray, int, int]], dict[str, tuple[int, int, int, int, int]]]:
    """Lossless deduplicating multi-page shelf packer where every PNG is strictly <= max_dim x max_dim."""
    if not tiles:
        return [(np.zeros((64, 64, 4), dtype=np.uint8), 64, 64)], {}

    # Content-addressed deduplication so identical sprites share one atlas rect
    uniq_tiles: list[dict[str, Any]] = []
    hash_to_rep: dict[bytes, str] = {}
    key_to_rep: dict[str, str] = {}
    for t in tiles:
        sig = struct.pack("<HH", t["w"], t["h"]) + hashlib.blake2b(t["rgba"].tobytes(), digest_size=16).digest()
        rep = hash_to_rep.get(sig)
        if rep is None:
            rep = t["key"]
            hash_to_rep[sig] = rep
            uniq_tiles.append(t)
        key_to_rep[t["key"]] = rep

    sorted_uniq = sorted(uniq_tiles, key=lambda t: (-t["h"], -t["w"], t["key"]))
    pages_out: list[tuple[np.ndarray, int, int]] = []
    rep_place: dict[str, tuple[int, int, int, int, int]] = {}

    remaining = sorted_uniq
    while remaining:
        # Try single-page optimal power-of-2 first if remaining fits on one <= max_dim page
        try:
            atlas, aw, ah, pl = pack_tiles_pow2(remaining, pad=pad, max_dim=max_dim)
            pidx = len(pages_out)
            pages_out.append((atlas, aw, ah))
            for k, (x0, y0, x1, y1) in pl.items():
                rep_place[k] = (pidx, x0, y0, x1, y1)
            break
        except RuntimeError:
            pass

        # Fill a max_dim x max_dim page greedily via shelf packing
        pidx = len(pages_out)
        atlas = np.zeros((max_dim, max_dim, 4), dtype=np.uint8)
        x = y = shelf_h = 0
        next_rem: list[dict[str, Any]] = []
        placed_any = False
        for idx, t in enumerate(remaining):
            pw, ph = t["w"] + 2 * pad, t["h"] + 2 * pad
            if x + pw > max_dim:
                x, y, shelf_h = 0, y + shelf_h, 0
            if y + ph > max_dim:
                next_rem = remaining[idx:]
                break
            x0, y0, x1, y1 = x + pad, y + pad, x + pad + t["w"], y + pad + t["h"]
            atlas[y0:y1, x0:x1, :] = t["rgba"]
            rep_place[t["key"]] = (pidx, x0, y0, x1, y1)
            x += pw
            shelf_h = max(shelf_h, ph)
            placed_any = True
        if not placed_any:
            raise RuntimeError(f"Single tile exceeds {max_dim}x{max_dim}")
        pages_out.append((atlas, max_dim, max_dim))
        remaining = next_rem

    final_places = {k: rep_place[rep] for k, rep in key_to_rep.items()}
    return pages_out, final_places


def dir_from_world_fwd(fx: float, fy: float, fallback: str) -> str:
    if math.hypot(fx, fy) < 0.15:
        return fallback
    ang = math.atan2(fx, -fy)
    sector = int(math.floor((ang + math.pi / 8.0) / (math.pi / 4.0))) % 8
    return DIRS_8[sector]


def glb_clip_duration_sec(glb_path: str, clip_name: str) -> float:
    with open(glb_path, "rb") as f:
        f.read(12)
        clen, _ = struct.unpack("<II", f.read(8))
        g = json.loads(f.read(clen).decode("utf-8"))
    accs = g.get("accessors", [])
    for a in g.get("animations", []):
        if a.get("name", "") == clip_name:
            max_t = 0.0
            for s in a.get("samplers", []):
                acc = accs[s["input"]]
                if "max" in acc and acc["max"]:
                    max_t = max(max_t, float(acc["max"][0]))
            return max_t
    raise KeyError(f"Clip {clip_name!r} not found in {glb_path}")


def normalize_bone_key(name: str) -> str:
    return name.strip().lower().replace("_", " ")


def is_right_side_token(low: str) -> bool:
    return bool(re.search(r"(?:^|\s)(?:r|fr|br|rb|rf|brr|brm|rbo|fri|fro|ri|tfr|rm|rt)\d*(?:\s|$)", low))


def is_left_side_token(low: str) -> bool:
    return bool(re.search(r"(?:^|\s)(?:l|fl|bl|lb|lf|bll|blm|lbo|fli|flo|li|tfl|lm|lt)\d*(?:\s|$)", low))


def map_raw_bone_to_canonical(raw_name: str, is_modular_outfit: bool = False) -> int:
    """Bug-free canonical bone mapper (no ^ anchor trap, no 'lo'->'cloth' collision, full cloth coverage)."""
    low = normalize_bone_key(raw_name)
    if any(k in low for k in ["bone061", "bone067", "head", "hairacc", "moustache"]):
        if not is_modular_outfit and ("cloth head b" in low or "cloth head tb" in low):
            m = re.search(r"0?(\d+)$", low)
            num = int(m.group(1)) if m else 1
            return BONE_INDEX["hair_back_2"] if num >= 3 else BONE_INDEX["hair_back_1"]
        return BONE_INDEX["head"]
    if not is_modular_outfit and ("cloth hair b" in low or "hairtail b" in low):
        m = re.search(r"0?(\d+)$", low)
        num = int(m.group(1)) if m else 1
        return BONE_INDEX["hair_back_2"] if num >= 3 else BONE_INDEX["hair_back_1"]
    if "cloth hair" in low or "cloth rope" in low or "cloth face" in low:
        return BONE_INDEX["head"]

    # Sleeves & forearm cuffs (incl. cloth_Forearm_L/R in outfit_da001!)
    if any(k in low for k in ["cloth cloth lh", "cloth arm l", "cloth forearm l", "sleeve l", "l forearm", "l foretwist", "box arm l 003"]):
        return BONE_INDEX["forearm_L"]
    if any(k in low for k in ["cloth cloth rh", "cloth arm r", "cloth forearm r", "sleeve r", "r forearm", "r foretwist", "box arm r 003"]):
        return BONE_INDEX["forearm_R"]

    if any(k in low for k in ["l upperarm", "l uparm", "box arm l 02", "box arm l 004"]):
        return BONE_INDEX["upperarm_L"]
    if any(k in low for k in ["r upperarm", "r uparm", "box arm r 02", "box arm r 004"]):
        return BONE_INDEX["upperarm_R"]
    if "cloth upperarm" in low:
        # Shawl ribbons (LM/MM/RM/Lt/Mt/Rt on da004) map to torso/skirt instead of flinging rigid arm wings
        if re.search(r"cloth upperarm [lmr][mt]", low):
            return BONE_INDEX["torso"]
        if is_left_side_token(low) and not is_right_side_token(low):
            return BONE_INDEX["upperarm_L"]
        if is_right_side_token(low) and not is_left_side_token(low):
            return BONE_INDEX["upperarm_R"]
        return BONE_INDEX["torso"]

    if "l hand" in low or "l finger" in low or "ha hand l" in low:
        return BONE_INDEX["hand_L"]
    if "r hand" in low or "r finger" in low or "ha hand r" in low:
        return BONE_INDEX["hand_R"]

    if "l thigh" in low:
        return BONE_INDEX["thigh_L"]
    if "l calf" in low:
        return BONE_INDEX["calf_L"]
    if "l foot" in low or "l toe" in low:
        return BONE_INDEX["foot_L"]
    if "r thigh" in low:
        return BONE_INDEX["thigh_R"]
    if "r calf" in low:
        return BONE_INDEX["calf_R"]
    if "r foot" in low or "r toe" in low:
        return BONE_INDEX["foot_R"]

    if any(k in low for k in [
        "spine2", "spine1", "neck", "clavicle", "cloth chest", "chest acc",
        "cloth spine t", "cloth spine2", "cloth clavicle",
    ]):
        return BONE_INDEX["torso"]

    # Skirt / coat tails / cloak / lower spine-drape robes / dangling ropes & belts
    if any(k in low for k in [
        "skirt", "cloth cloth", "cloth coat", "cloth scarf", "ribbon", "cloth pelvis",
        "cloth top", "cloth cloak", "ccloth loak", "cloak ", "cloth spine",
        "rope ", "waist acc", "wee belt", "rock ", "bag fr", "pipe fr", "reel fl", "tool rf",
    ]) or re.search(r"(?:^|\s)cloth (?:f|b|l|r|fl|fr|bl|br|brr|brm|bll|blm|lf|rf|lb|rb)\d*", low) or re.search(r"(?:^|\s)(?:r|l|f|b|fl|fr|bl|br)\d+$", low):
        if is_right_side_token(low) and not is_left_side_token(low):
            return BONE_INDEX["skirt_R"]
        return BONE_INDEX["skirt_L"]

    if "pelvis" in low or "spine" in low or low == "bip001":
        return BONE_INDEX["pelvis"]
    return BONE_INDEX["torso"]


def load_actor_manifest() -> dict[str, Any]:
    with open(src_ws3d_path("actors", "manifest.json"), "r", encoding="utf-8") as f:
        return json.load(f)["packs"]


def load_modular_manifest() -> list[dict[str, Any]]:
    with open(src_ws3d_path("modular", "manifest.json"), "r", encoding="utf-8") as f:
        return json.load(f)["parts"]


def build_hero_bank_specs(actor_manifest: dict[str, Any]) -> dict[str, dict[str, Any]]:
    clip_path_by_id: dict[str, str] = {}
    clip_order: list[str] = []
    male_glb = src_ws3d_path("actors", "vo_mon_nam_ba026.glb")

    def _register_clip(cid: str, path: str, allow_override: bool = False) -> None:
        if cid not in clip_path_by_id:
            clip_order.append(cid)
            clip_path_by_id[cid] = path
        elif allow_override:
            clip_path_by_id[cid] = path

    for cid in actor_manifest["vo_mon_nam_ba026"]["clips"]:
        _register_clip(cid, male_glb, allow_override=False)
    for pname in HERO_ANIM_PACKS:
        pabs = src_ws3d_path("actors", "anims", pname)
        with open(pabs, "rb") as f:
            f.read(12)
            clen, _ = struct.unpack("<II", f.read(8))
            g = json.loads(f.read(clen).decode("utf-8"))
        allow_ovr = pname == "hero_anim_du_tien_dao.glb"
        for a in g.get("animations", []):
            cid = a.get("name", "")
            if cid:
                _register_clip(cid, pabs, allow_override=allow_ovr)

    hero_clips = [(cid, clip_path_by_id[cid]) for cid in clip_order]
    hero_f_glb = src_ws3d_path("actors", "vo_mon_nu_dd001.glb")
    hero_f_clips = [(cid, hero_f_glb if p == male_glb else p) for cid, p in hero_clips]
    return {
        "hero_male": {"actorId": "vo_mon_nam_ba026", "extraPacks": HERO_ANIM_PACKS, "clips": hero_clips, "clipSet": "hero"},
        "hero_female": {"actorId": "vo_mon_nu_dd001", "extraPacks": HERO_ANIM_PACKS, "clips": hero_f_clips, "clipSet": "hero"},
    }


def list_mob_clips(aid: str, hurt_pack: str, actor_manifest: dict[str, Any]) -> list[tuple[str, str]]:
    aglb = src_ws3d_path("actors", f"{aid}.glb")
    hglb = src_ws3d_path("actors", "anims", hurt_pack)
    out: list[tuple[str, str]] = []
    seen: set[str] = set()
    for cid in actor_manifest[aid]["clips"]:
        seen.add(cid)
        out.append((cid, aglb))
    with open(hglb, "rb") as f:
        f.read(12)
        clen, _ = struct.unpack("<II", f.read(8))
        g = json.loads(f.read(clen).decode("utf-8"))
    for a in g.get("animations", []):
        cid = a.get("name", "")
        if cid and cid not in seen:
            seen.add(cid)
            out.append((cid, hglb))
    return out


def write_bank_binary(
    out_path: str,
    clips_meta: list[dict[str, Any]],
    frames_3d: list[tuple[tuple[int, int, int], tuple[int, int, int], tuple[int, int, int], tuple[int, int, int], int]],
    frames_dir: list[tuple[list[tuple[int, int, int, int, int]], list[int]]],
) -> int:
    header_size = 24
    toc_buf = bytearray()
    for cm in sorted(clips_meta, key=lambda c: c["id"]):
        cid_bytes = cm["id"].encode("ascii")
        flags = 1 if cm["loop"] else 0
        toc_buf.extend(struct.pack("<B", len(cid_bytes)))
        toc_buf.extend(cid_bytes)
        toc_buf.extend(struct.pack("<BBHII", flags, 0, cm["frameCount"], cm["durationMs"], cm["firstFrameIdx"]))
    if (header_size + len(toc_buf)) % 2 == 1:
        toc_buf.append(0)
    frame_table_offset = header_size + len(toc_buf)
    frame_stride = 26
    fd_table_offset = frame_table_offset + len(frames_3d) * frame_stride
    header = struct.pack(
        "<4sHBBBBHIII",
        b"R2D3", 3, len(DIRS_8), len(BONES), len(SLOTS), STEPPED_FPS,
        len(clips_meta), len(frames_3d), frame_table_offset, fd_table_offset,
    )
    f3d_buf = bytearray(len(frames_3d) * frame_stride)
    for fi, (pel, hl, hr, tip, pflags) in enumerate(frames_3d):
        struct.pack_into(
            "<12hBB", f3d_buf, fi * frame_stride,
            pel[0], pel[1], pel[2], hl[0], hl[1], hl[2], hr[0], hr[1], hr[2], tip[0], tip[1], tip[2], pflags, 0,
        )
    fd_stride = len(BONES) * 8 + len(SLOTS)
    fd_buf = bytearray(len(frames_dir) * fd_stride)
    slot_fmt = f"<{len(SLOTS)}B"
    for fdi, (bposes, sorder) in enumerate(frames_dir):
        off = fdi * fd_stride
        for bi, (x_mm, y_mm, rot_s15, sx_pct, bdir) in enumerate(bposes):
            struct.pack_into("<3hBB", fd_buf, off + bi * 8, x_mm, y_mm, rot_s15, sx_pct, bdir)
        struct.pack_into(slot_fmt, fd_buf, off + len(BONES) * 8, *sorder)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(header)
        f.write(toc_buf)
        f.write(f3d_buf)
        f.write(fd_buf)
    return os.path.getsize(out_path)


def read_bank_binary_header(path: str) -> dict[str, Any]:
    with open(path, "rb") as f:
        data = f.read()
    magic, ver, dcnt, bcnt, scnt, fps, ccnt, tframes, foff, fdoff = struct.unpack("<4sHBBBBHIII", data[:24])
    assert magic == b"R2D3" and ver == 3
    assert dcnt == len(DIRS_8) and bcnt == len(BONES) and scnt == len(SLOTS) and fps == STEPPED_FPS
    pos = 24
    clips: dict[str, dict[str, Any]] = {}
    for _ in range(ccnt):
        id_len = data[pos]; pos += 1
        cid = data[pos : pos + id_len].decode("ascii"); pos += id_len
        flags, _, fcnt, dms, fidx = struct.unpack("<BBHII", data[pos : pos + 12]); pos += 12
        clips[cid] = {"loop": bool(flags & 1), "frameCount": fcnt, "durationMs": dms, "firstFrameIdx": fidx}
    expected_bytes = fdoff + tframes * dcnt * (bcnt * 8 + scnt)
    assert len(data) == expected_bytes, f"{path}: size {len(data)} != expected {expected_bytes}"
    pose_flags = [data[foff + fi * 26 + 24] for fi in range(tframes)]
    return {"clipCount": ccnt, "totalFrames": tframes, "clips": clips, "bytes": len(data), "poseFlags": pose_flags}


def run_blender_bake(args: argparse.Namespace) -> None:
    import bmesh
    import bpy
    import mathutils

    t_start = time.time()
    for d in (OUT_DIR, PARTS_DIR, SHEETS_DIR, BANKS_DIR, ATLASES_DIR):
        os.makedirs(d, exist_ok=True)

    cos_e = math.cos(CAM_ELEV_RAD)
    sin_e = math.sin(CAM_ELEV_RAD)
    cam_right = mathutils.Vector((1.0, 0.0, 0.0))
    cam_up = mathutils.Vector((0.0, sin_e, cos_e))
    cam_to_eye = mathutils.Vector((0.0, -cos_e, sin_e))

    def project_pt(p: mathutils.Vector, target: mathutils.Vector) -> tuple[float, float, float]:
        d = p - target
        return float(d.dot(cam_right)), float(d.dot(cam_up)), float(d.dot(cam_to_eye))

    orig_img_buf_cache: dict[str, np.ndarray] = {}
    processed_img_cache: dict[tuple[str, bool, bool, bool, str], Any] = {}

    def clear_scene(res_px: int) -> None:
        rig_root_snapshots.clear()
        orig_img_buf_cache.clear()
        processed_img_cache.clear()
        hurt_driver_state["by_name"].clear()
        hurt_driver_state["constraints"].clear()
        hurt_driver_state["acts"].clear()
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        render_px = res_px * RENDER_SCALE
        scene.render.engine = "BLENDER_EEVEE"
        scene.render.resolution_x = render_px
        scene.render.resolution_y = render_px
        scene.render.resolution_percentage = 100
        scene.render.film_transparent = True
        scene.render.filter_size = 1.0
        scene.render.image_settings.file_format = "TARGA_RAW"
        scene.render.image_settings.color_mode = "RGBA"
        scene.render.image_settings.color_depth = "8"
        scene.render.use_persistent_data = True
        if hasattr(scene, "eevee"):
            scene.eevee.taa_render_samples = 4
            if hasattr(scene.eevee, "use_shadows"):
                scene.eevee.use_shadows = False
            if hasattr(scene.eevee, "use_raytracing"):
                scene.eevee.use_raytracing = False
            if hasattr(scene.eevee, "use_volumetric_shadows"):
                scene.eevee.use_volumetric_shadows = False
            if hasattr(scene.eevee, "use_taa_reprojection"):
                scene.eevee.use_taa_reprojection = False
            if hasattr(scene.eevee, "volumetric_samples"):
                scene.eevee.volumetric_samples = 1
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.look = "None"
        scene.view_settings.exposure = 0.0
        scene.view_settings.gamma = 1.0
        if scene.world is None:
            scene.world = bpy.data.worlds.new("World")

    def set_camera_target(cam_obj: Any, target: mathutils.Vector) -> None:
        cam_obj.location = mathutils.Vector((target.x, target.y - cos_e * CAM_DIST, target.z + sin_e * CAM_DIST))
        cam_obj.rotation_mode = "XYZ"
        cam_obj.rotation_euler = (math.pi * 0.5 - CAM_ELEV_RAD, 0.0, 0.0)

    def create_ortho_camera(target: mathutils.Vector, span_m: float) -> Any:
        cam_data = bpy.data.cameras.new("Rig2dV4Cam")
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = span_m
        cam_data.clip_start = 0.1
        cam_data.clip_end = 40.0
        cam_obj = bpy.data.objects.new("Rig2dV4Cam", cam_data)
        bpy.context.scene.collection.objects.link(cam_obj)
        bpy.context.scene.camera = cam_obj
        set_camera_target(cam_obj, target)
        return cam_obj

    def remove_junk_objects() -> None:
        for obj in list(bpy.data.objects):
            low = obj.name.lower()
            if (
                low == "icosphere"
                or low.startswith("icosphere.")
                or low.endswith("_outline")
                or low.endswith("_xray")
                or low in ("camera", "cube", "light")
            ):
                bpy.data.objects.remove(obj, do_unlink=True)

    def is_eye_suppress_mat(mat_name: str, actor_id: str) -> bool:
        if actor_id.startswith("mob_moc_nhan"):
            return False
        if re.search(r"mask|patch|blindfold|goggle|beard|bread|hat|helm", mat_name, re.I):
            return False
        return bool(EYE_SUPPRESS_RE.search(mat_name))

    def suppress_eye_submeshes_and_seal_sockets(mesh_obj: Any, actor_id: str) -> None:
        """Delete 3D eye/eyebrow/lash/mouth submeshes and seal resulting open head sockets cleanly."""
        if not mesh_obj or mesh_obj.type != "MESH" or actor_id.startswith("mob_moc_nhan"):
            return
        mats = list(mesh_obj.data.materials)
        eye_mat_idxs = {mi for mi, m in enumerate(mats) if m and is_eye_suppress_mat(m.name, actor_id)}
        if not eye_mat_idxs:
            return

        bm = bmesh.new()
        bm.from_mesh(mesh_obj.data)
        bm.verts.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        uv_layer = bm.loops.layers.uv.active

        face_mat_idxs = {
            mi for mi, m in enumerate(mats)
            if m and mi not in eye_mat_idxs
            and bool(FACE_MAT_RE.search(m.name))
            and not re.search(r"mask|beard|bread|hat|helm|headdress|headband|headwear|hair|accessories", m.name, re.I)
        }
        eye_faces = [f for f in bm.faces if f.material_index in eye_mat_idxs]
        eye_coords = [v.co.copy() for f in eye_faces for v in f.verts]
        if eye_faces:
            bmesh.ops.delete(bm, geom=eye_faces, context="FACES")

        bm.verts.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        bm.faces.ensure_lookup_table()

        face_zs = [
            float((mesh_obj.matrix_world @ v.co).z)
            for f in bm.faces if (not face_mat_idxs or f.material_index in face_mat_idxs)
            for v in f.verts
        ]
        neck_cut_z = (
            min(face_zs) + 0.16 * (max(face_zs) - min(face_zs))
            if face_zs else -999.0
        )

        # Trace small closed boundary loops on face/head surface (eye/mouth sockets) and seal them cleanly.
        visited_e: set[Any] = set()
        loops_to_fill: list[list[Any]] = []
        for e in bm.edges:
            if not e.is_boundary or e in visited_e:
                continue
            loop_e = [e]
            v_start = e.verts[0]
            cur_e = e
            cur_v = e.verts[1]
            visited_e.add(e)
            closed = False
            while len(loop_e) <= 32:
                if cur_v == v_start:
                    closed = True
                    break
                nxt = [ne for ne in cur_v.link_edges if ne.is_boundary and ne != cur_e and ne not in visited_e]
                if not nxt:
                    break
                cur_e = nxt[0]
                visited_e.add(cur_e)
                loop_e.append(cur_e)
                cur_v = cur_e.other_vert(cur_v)
            if not closed or len(loop_e) < 3 or len(loop_e) > 28:
                continue
            adj_mats = {lf.material_index for le in loop_e for lf in le.link_faces}
            if face_mat_idxs and not (adj_mats & face_mat_idxs):
                continue
            lverts = list({v for le in loop_e for v in le.verts})
            pts_w = [mesh_obj.matrix_world @ v.co for v in lverts]
            xs = [p.x for p in pts_w]; ys = [p.y for p in pts_w]; zs = [p.z for p in pts_w]
            diam = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs))
            near_eye = any((v.co - ec).length < 0.045 for v in lverts for ec in eye_coords)
            if near_eye or (diam < 0.09 and min(zs) > neck_cut_z):
                loops_to_fill.append(loop_e)

        new_faces_all: list[Any] = []
        for loop_e in loops_to_fill:
            # Snapshot boundary vertex UVs before filling so sealed sockets inherit clean skin UVs.
            vert_uvs: dict[Any, list[mathutils.Vector]] = defaultdict(list)
            adj_mat_cands: list[int] = []
            for le in loop_e:
                for lf in le.link_faces:
                    adj_mat_cands.append(lf.material_index)
                    if uv_layer is not None:
                        for lp in lf.loops:
                            if lp.vert in le.verts:
                                vert_uvs[lp.vert].append(lp[uv_layer].uv.copy())
            res = bmesh.ops.holes_fill(bm, edges=loop_e, sides=len(loop_e))
            nfaces = res.get("faces", [])
            if not nfaces:
                continue
            target_mi = next((mi for mi in adj_mat_cands if mi in face_mat_idxs), adj_mat_cands[0] if adj_mat_cands else 0)
            avg_all_uv = mathutils.Vector((0.5, 0.5))
            flat_uvs = [uv for uvs in vert_uvs.values() for uv in uvs]
            if flat_uvs:
                avg_all_uv = sum(flat_uvs, mathutils.Vector((0.0, 0.0))) / len(flat_uvs)
            for nf in nfaces:
                nf.material_index = target_mi
                if uv_layer is not None:
                    for lp in nf.loops:
                        vuvs = vert_uvs.get(lp.vert)
                        if vuvs:
                            lp[uv_layer].uv = sum(vuvs, mathutils.Vector((0.0, 0.0))) / len(vuvs)
                        else:
                            lp[uv_layer].uv = avg_all_uv.copy()
                new_faces_all.append(nf)

        if new_faces_all:
            bmesh.ops.recalc_face_normals(bm, faces=new_faces_all)
        bm.normal_update()
        bm.to_mesh(mesh_obj.data)
        bm.free()
        mesh_obj.data.update()
        if len(mesh_obj.data.polygons) == 0:
            mesh_obj.hide_render = True

    def convert_material_cel_v4(mat: Any, actor_id: str = "", allow_face_clean: bool = True) -> None:
        """Clean Wandering Sword HD-2D cel shading: 0 PBR noise, 0 rim confetti, 0 cutout bleed, faceless skin."""
        if not mat or not mat.node_tree:
            return
        nt = mat.node_tree
        if is_eye_suppress_mat(mat.name, actor_id):
            nt.nodes.clear()
            out_n = nt.nodes.new("ShaderNodeOutputMaterial")
            tr_n = nt.nodes.new("ShaderNodeBsdfTransparent")
            nt.links.new(tr_n.outputs["BSDF"], out_n.inputs["Surface"])
            if hasattr(mat, "blend_method"):
                mat.blend_method = "CLIP"
            return

        orig_nodes = nt.nodes
        tex_img = None
        base_rgba = (1.0, 1.0, 1.0, 1.0)
        had_alpha = False
        bsdf = next((n for n in orig_nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf:
            bc_in = bsdf.inputs.get("Base Color")
            if bc_in:
                if bc_in.is_linked and bc_in.links[0].from_node.type == "TEX_IMAGE":
                    tex_img = bc_in.links[0].from_node.image
                elif not bc_in.is_linked:
                    base_rgba = tuple(bc_in.default_value)
            al_in = bsdf.inputs.get("Alpha")
            if al_in and al_in.is_linked:
                had_alpha = True
        if tex_img is None:
            for n in orig_nodes:
                if n.type == "TEX_IMAGE" and n.image:
                    tex_img = n.image
                    break

        is_cutout = bool(
            had_alpha
            or CUTOUT_MAT_RE.search(mat.name)
            or getattr(mat, "blend_method", "OPAQUE") != "OPAQUE"
        )
        is_mask_or_beard = bool(re.search(r"mask|beard|bread|hat|helm|headdress|headband|headwear|hair|accessories", mat.name, re.I))
        is_face = allow_face_clean and (not actor_id.startswith("mob_moc_nhan")) and bool(FACE_MAT_RE.search(mat.name)) and not is_mask_or_beard
        is_hair = bool(re.search(r"hair|head|bangs|tassel|tuft|brow|beard|bread", mat.name, re.I)) and not is_face
        is_skin = (
            (not is_face)
            and (not is_mask_or_beard)
            and bool(re.search(r"(?:^|_)skin(?:_|\d|$)", mat.name, re.I))
            and not bool(re.search(r"cloth|robe|coat|armor|metal|leather|belt", mat.name, re.I))
        )

        if tex_img is not None and tex_img.size[0] > 0 and tex_img.size[1] > 0:
            tex_img.colorspace_settings.name = "sRGB"
            orig_name = tex_img.name
            if orig_name not in orig_img_buf_cache:
                raw_px = np.empty(len(tex_img.pixels), dtype=np.float32)
                tex_img.pixels.foreach_get(raw_px)
                orig_img_buf_cache[orig_name] = raw_px.reshape(int(tex_img.size[1]), int(tex_img.size[0]), 4)
            cache_key = (orig_name, is_cutout, is_face, is_skin, actor_id)
            if cache_key in processed_img_cache:
                tex_img = processed_img_cache[cache_key]
            else:
                clean_arr = simplify_material_albedo(
                    orig_img_buf_cache[orig_name],
                    is_cutout=is_cutout,
                    is_face=is_face,
                    is_skin=is_skin,
                    actor_id=actor_id,
                )
                work_img = tex_img.copy() if any(k[0] == orig_name for k in processed_img_cache) else tex_img
                work_img.colorspace_settings.name = "sRGB"
                work_img.pixels.foreach_set(np.ascontiguousarray(clean_arr, dtype=np.float32).ravel())
                work_img.update()
                processed_img_cache[cache_key] = work_img
                tex_img = work_img

        mat.use_backface_culling = False
        nt.nodes.clear()
        out_node = nt.nodes.new("ShaderNodeOutputMaterial")
        geom = nt.nodes.new("ShaderNodeNewGeometry")

        if tex_img is not None:
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = tex_img
            tex.interpolation = "Linear"
            base_col = tex.outputs["Color"]
            alpha_sock = tex.outputs["Alpha"]
        else:
            rgb = nt.nodes.new("ShaderNodeRGB")
            rgb.outputs[0].default_value = base_rgba
            base_col = rgb.outputs[0]
            alpha_sock = None

        # Gentle dark floor above #1b1613 outline ink without magnifying PBR compression noise.
        floor_v = nt.nodes.new("ShaderNodeVectorMath")
        floor_v.operation = "MAXIMUM"
        floor_v.inputs[1].default_value = (0.014, 0.012, 0.016)
        nt.links.new(base_col, floor_v.inputs[0])

        hs = nt.nodes.new("ShaderNodeHueSaturation")
        hs.inputs["Saturation"].default_value = 1.02 if is_face else 1.03
        hs.inputs["Value"].default_value = 1.00
        nt.links.new(floor_v.outputs["Vector"], hs.inputs["Color"])

        # Camera-front upper-left key light N.L -> clean 2-3 step Wandering Sword cel ramp
        dot_n = nt.nodes.new("ShaderNodeVectorMath")
        dot_n.operation = "DOT_PRODUCT"
        key_dir = mathutils.Vector((-0.36, -0.58, 0.73)).normalized()
        dot_n.inputs[1].default_value = (key_dir.x, key_dir.y, key_dir.z)
        nt.links.new(geom.outputs["Normal"], dot_n.inputs[0])

        map_r = nt.nodes.new("ShaderNodeMapRange")
        map_r.inputs["From Min"].default_value = -1.0
        map_r.inputs["From Max"].default_value = 1.0
        map_r.inputs["To Min"].default_value = 0.0
        map_r.inputs["To Max"].default_value = 1.0
        nt.links.new(dot_n.outputs["Value"], map_r.inputs["Value"])

        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.interpolation = "CONSTANT"
        els = ramp.color_ramp.elements
        while len(els) > 1:
            els.remove(els[-1])
        if is_face:
            els[0].position = 0.0
            els[0].color = (0.78, 0.76, 0.80, 1.0)
            e1 = els.new(0.42); e1.color = (0.95, 0.94, 0.94, 1.0)
            e2 = els.new(0.68); e2.color = (1.05, 1.03, 1.01, 1.0)
        else:
            els[0].position = 0.0
            els[0].color = (0.62, 0.62, 0.68, 1.0)
            e1 = els.new(0.47); e1.color = (0.90, 0.90, 0.91, 1.0)
            e2 = els.new(0.68); e2.color = (1.03, 1.02, 1.00, 1.0)
        nt.links.new(map_r.outputs["Result"], ramp.inputs["Fac"])

        mul = nt.nodes.new("ShaderNodeMix")
        mul.data_type = "RGBA"
        mul.blend_type = "MULTIPLY"
        mul.inputs[0].default_value = 1.0
        nt.links.new(hs.outputs["Color"], mul.inputs[6])
        nt.links.new(ramp.outputs["Color"], mul.inputs[7])
        final_col = mul.outputs[2]

        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Strength"].default_value = 1.0
        nt.links.new(final_col, em.inputs["Color"])

        if is_cutout and alpha_sock is not None:
            gt = nt.nodes.new("ShaderNodeMath"); gt.operation = "GREATER_THAN"
            gt.inputs[1].default_value = ALPHA_THRESHOLD_HAIR if is_hair else ALPHA_THRESHOLD
            nt.links.new(alpha_sock, gt.inputs[0])
            transp = nt.nodes.new("ShaderNodeBsdfTransparent")
            mix = nt.nodes.new("ShaderNodeMixShader")
            nt.links.new(gt.outputs["Value"], mix.inputs["Fac"])
            nt.links.new(transp.outputs["BSDF"], mix.inputs[1])
            nt.links.new(em.outputs["Emission"], mix.inputs[2])
            nt.links.new(mix.outputs["Shader"], out_node.inputs["Surface"])
        else:
            nt.links.new(em.outputs["Emission"], out_node.inputs["Surface"])

    def make_holdout_material() -> Any:
        mat = bpy.data.materials.get("Rig2dHoldoutMat")
        if mat is not None:
            return mat
        mat = bpy.data.materials.new("Rig2dHoldoutMat")
        mat.use_nodes = True
        nt = mat.node_tree; nt.nodes.clear()
        out_n = nt.nodes.new("ShaderNodeOutputMaterial")
        h_n = nt.nodes.new("ShaderNodeHoldout")
        nt.links.new(h_n.outputs["Holdout"], out_n.inputs["Surface"])
        return mat

    def create_ground_holdout(z_level: float = -0.02) -> Any:
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co.x *= 20.0; v.co.y *= 20.0
            v.co.z = (z_level - 4.0) if v.co.z < 0 else z_level
        me = bpy.data.meshes.new("Rig2dGroundHoldoutMesh")
        bm.to_mesh(me); bm.free()
        obj = bpy.data.objects.new("Rig2dGroundHoldout", me)
        bpy.context.scene.collection.objects.link(obj)
        obj.data.materials.append(make_holdout_material())
        obj.hide_render = True; obj.hide_viewport = True
        return obj

    def wrap_head_holdout(head_obj: Any | None, shrink_crown: bool = False) -> Any | None:
        if head_obj is None:
            return None
        dup = head_obj.copy(); dup.data = head_obj.data.copy()
        dup.name = "Rig2dHeadHoldout"
        bpy.context.scene.collection.objects.link(dup)
        bm = bmesh.new(); bm.from_mesh(dup.data)
        eye_mat_idxs = {
            mi for mi, mat in enumerate(dup.data.materials)
            if mat and ("eye" in mat.name.lower()) and ("brow" not in mat.name.lower())
        }
        eye_verts = {v for f in bm.faces if f.material_index in eye_mat_idxs for v in f.verts}
        eye_z_vals = [float((dup.matrix_world @ v.co).z) for v in eye_verts]
        if eye_z_vals:
            crown_cut_z = max(eye_z_vals) - 0.004
        else:
            all_z = [float((dup.matrix_world @ v.co).z) for v in bm.verts]
            crown_cut_z = min(all_z) + 0.56 * (max(all_z) - min(all_z)) if all_z else 999.0

        # Seal small eye-socket / mouth boundary openings so behind-face hair never shines through
        visited_e: set[Any] = set()
        small_bndry: list[Any] = []
        for e in bm.edges:
            if not e.is_boundary or e in visited_e:
                continue
            loop_e = [e]
            cur_e = e
            cur_v = e.verts[1]
            visited_e.add(e)
            while True:
                nxt = [ne for ne in cur_v.link_edges if ne.is_boundary and ne != cur_e and ne not in visited_e]
                if not nxt:
                    break
                cur_e = nxt[0]
                visited_e.add(cur_e)
                loop_e.append(cur_e)
                cur_v = cur_e.other_vert(cur_v)
            if len(loop_e) <= 28:
                small_bndry.extend(loop_e)
        if small_bndry:
            bmesh.ops.holes_fill(bm, edges=small_bndry, sides=28)

        bm.normal_update()
        for v in bm.verts:
            if v in eye_verts:
                continue
            wz = float((dup.matrix_world @ v.co).z)
            if shrink_crown and wz > crown_cut_z:
                v.co -= v.normal * 0.022
            else:
                v.co -= v.normal * 0.002
        bm.to_mesh(dup.data); bm.free(); dup.data.update()
        dup.data.materials.clear(); dup.data.materials.append(make_holdout_material())
        dup.hide_render = True; dup.hide_viewport = True
        return dup

    tmp_dir = tempfile.mkdtemp(prefix=f"colong_rig2d_v4_w{args.worker}_")
    tmp_render_path = os.path.join(tmp_dir, "frame.tga")

    def render_tile(res_px: int, is_weapon: bool = False, is_hair: bool = False, is_whole_body: bool = False) -> np.ndarray:
        scene = bpy.context.scene
        scene.render.filepath = tmp_render_path
        bpy.ops.render.render(write_still=True)
        rgba_hi = read_targa_raw_rgba_bottom_up(tmp_render_path)
        return downsample_tile_vectorized(rgba_hi, res_px, is_weapon=is_weapon, is_hair=is_hair, is_whole_body=is_whole_body)

    def crop_tile(rgba: np.ndarray, res_px: int, margin_px: int = 1) -> tuple[np.ndarray, int, int, int, int] | None:
        ys, xs = np.nonzero(rgba[:, :, 3] > 0)
        if len(xs) == 0:
            return None
        px0 = max(0, int(xs.min()) - margin_px)
        px1 = min(res_px, int(xs.max()) + 1 + margin_px)
        py0 = max(0, int(ys.min()) - margin_px)
        py1 = min(res_px, int(ys.max()) + 1 + margin_px)
        return np.ascontiguousarray(rgba[py0:py1, px0:px1, :]), px0, py0, px1, py1

    def px_box_to_bind_bounds(px0: int, py0: int, px1: int, py1: int, res_px: int, span_m: float) -> list[float]:
        return [
            q4((px0 / res_px - 0.5) * span_m),
            q4((py0 / res_px - 0.5) * span_m),
            q4((px1 / res_px - 0.5) * span_m),
            q4((py1 / res_px - 0.5) * span_m),
        ]

    def apply_gravity_drape(mod_arm: Any, hero_bnames: set[str], is_prone: bool = False, is_low_sit: bool = False) -> None:
        """Reset secondary cloth bones first, then drape sleeves/shawls/hoods cleanly downward."""
        for pb in mod_arm.pose.bones:
            if pb.name not in hero_bnames:
                pb.rotation_mode = "QUATERNION"
                pb.rotation_quaternion.identity()
        bpy.context.view_layer.update()

        def bone_depth(pb_node: Any) -> int:
            d = 0
            cur = pb_node.parent
            while cur is not None:
                d += 1
                cur = cur.parent
            return d

        for pb in sorted(mod_arm.pose.bones, key=bone_depth):
            if pb.name in hero_bnames or not DRAPE_CHAIN_RE.search(pb.name):
                continue
            children = [c for c in pb.children if c.name not in hero_bnames]
            if not children:
                continue
            m_w = mod_arm.matrix_world @ pb.matrix
            p0 = m_w.translation
            p1 = sum(((mod_arm.matrix_world @ c.matrix).translation for c in children), mathutils.Vector((0, 0, 0))) / len(children)
            cur_dir = p1 - p0
            if cur_dir.length < 0.01:
                continue
            cur_dir.normalize()
            is_arm_shawl = bool(re.search(r"cloth_(?:upperarm|forearm|clavicle|head_b)", pb.name, re.I))
            if cur_dir.z > -0.82 or (is_prone and p0.z < 0.45) or (is_low_sit and p0.z < 0.34) or (is_arm_shawl and not is_prone and abs(p0.x) > 0.22):
                if is_prone and p0.z < 0.45:
                    # Horizontal floor-rest (die only): keep ribbons from stabbing straight below ground
                    floor_x = (0.35 if p0.x >= 0 else -0.35) if abs(p0.x) >= 0.08 else cur_dir.x
                    target_dir = mathutils.Vector((floor_x, max(0.35, cur_dir.y), -0.05)).normalized()
                elif is_low_sit and p0.z < 0.34:
                    # Lotus seated floor fold: settle long tails gently inward just above ground
                    in_x = -0.14 if p0.x > 0.16 else (0.14 if p0.x < -0.16 else 0.0)
                    target_dir = mathutils.Vector((in_x, max(0.30, cur_dir.y), -0.25)).normalized()
                elif is_arm_shawl:
                    # Tuck shoulder/arm shawls cleanly downward behind torso/hip instead of flaring sideways wings
                    in_x = -0.12 if p0.x > 0.19 else (0.12 if p0.x < -0.19 else 0.0)
                    y_back = 0.22 if is_low_sit else 0.14
                    target_dir = mathutils.Vector((in_x, y_back, -1.0)).normalized()
                else:
                    out_x = (0.16 if p0.x >= 0 else -0.16) if abs(p0.x) >= 0.15 else 0.0
                    target_dir = mathutils.Vector((out_x, cur_dir.y * 0.25, -1.0)).normalized()
                q_delta = cur_dir.rotation_difference(target_dir)
                rot_local = (m_w.to_3x3().inverted() @ q_delta.to_matrix() @ m_w.to_3x3()).to_quaternion()
                pb.rotation_mode = "QUATERNION"
                pb.rotation_quaternion = pb.rotation_quaternion @ rot_local
                bpy.context.view_layer.update()

    def split_mesh_into_slots(
        src_mesh_obj: Any,
        arm_obj: Any,
        mod_kind: str | None = None,
    ) -> dict[str, Any]:
        """Split hero or modular mesh cleanly into canonical Rig2D slots (zero overlap, zero giant slabs)."""
        is_modular_hair = mod_kind == "hair"
        is_modular_outfit = mod_kind == "outfit"
        me = src_mesh_obj.data
        vg_names = [g.name for g in src_mesh_obj.vertex_groups]
        mw = src_mesh_obj.matrix_world
        pel_pb = arm_obj.pose.bones.get("Bip001 Pelvis")
        neck_pb = arm_obj.pose.bones.get("Bip001 Neck")
        calf_l_pb = arm_obj.pose.bones.get("Bip001 L Calf")
        calf_r_pb = arm_obj.pose.bones.get("Bip001 R Calf")
        pel_z = (arm_obj.matrix_world @ pel_pb.head).z if pel_pb else 0.976
        knee_z = (
            ((arm_obj.matrix_world @ calf_l_pb.head).z + (arm_obj.matrix_world @ calf_r_pb.head).z) * 0.5
            if (calf_l_pb and calf_r_pb)
            else 0.61
        )
        neck_pos = (arm_obj.matrix_world @ neck_pb.head) if neck_pb else mathutils.Vector((0.0, 0.02, 1.50))

        depsgraph = bpy.context.evaluated_depsgraph_get()
        eval_obj = src_mesh_obj.evaluated_get(depsgraph)
        eval_me = eval_obj.to_mesh()
        if len(eval_me.vertices) == len(me.vertices):
            emw = eval_obj.matrix_world
            v_world = [emw @ v.co for v in eval_me.vertices]
        else:
            v_world = [mw @ v.co for v in me.vertices]
        eval_obj.to_mesh_clear()

        v_canon: list[dict[int, float]] = []
        v_raw_names: list[list[tuple[str, float]]] = []
        for v in me.vertices:
            cw: dict[int, float] = defaultdict(float)
            rw: list[tuple[str, float]] = []
            for g in v.groups:
                if g.weight > 1e-4:
                    rn = vg_names[g.group]
                    rw.append((rn, g.weight))
                    cw[map_raw_bone_to_canonical(rn, is_modular_outfit)] += g.weight
            s = sum(cw.values())
            if s > 1e-6:
                v_canon.append({k: w / s for k, w in cw.items()})
            else:
                v_canon.append({BONE_INDEX["head" if is_modular_hair else "torso"]: 1.0})
            v_raw_names.append(rw)

        def is_preserved_neck_vert(vi: int) -> bool:
            if is_modular_outfit or is_modular_hair:
                return False
            nw = sum(w for rn, w in v_raw_names[vi] if normalize_bone_key(rn) in ("bip001 neck", "bip001 head"))
            if nw > 0.05:
                return True
            p = v_world[vi]
            return p.z >= neck_pos.z - 0.08 and math.hypot(p.x - neck_pos.x, p.y - neck_pos.y) <= 0.115

        mat_names = [(m.name.lower() if m else "") for m in me.materials]

        def mat_cat(mi: int) -> str:
            if is_modular_hair:
                return "hair"
            mn = mat_names[mi] if 0 <= mi < len(mat_names) else ""
            if "slot_weapon" in mn or re.search(r"weapon|wp\d+|truong_kiem", mn):
                return "weapon_builtin"
            if is_modular_outfit:
                return "skin" if "skin" in mn else "body"
            if "hat" in mn:
                return "hat"
            if any(k in mn for k in ["hair", "headdress", "accessories"]):
                return "hair"
            if any(k in mn for k in ["head", "face", "eye", "eyebrow", "eyeblow", "mouth", "bread", "beard", "mask"]):
                return "face"
            if "skin" in mn:
                return "skin"
            return "body"

        slot_polys: dict[str, set[int]] = defaultdict(set)
        poly_cat: list[str] = []
        poly_verts_map: dict[int, list[int]] = defaultdict(list)

        max_calf_z = 0.0
        if is_modular_outfit:
            for vi, cw in enumerate(v_canon):
                db = max(cw.items(), key=lambda kv: kv[1])[0]
                if db in (BONE_INDEX["calf_L"], BONE_INDEX["calf_R"]):
                    max_calf_z = max(max_calf_z, float(v_world[vi].z))
        promote_high_stocking_to_thigh = is_modular_outfit and max_calf_z >= knee_z + 0.02

        for pi, poly in enumerate(me.polygons):
            cat = mat_cat(poly.material_index)
            poly_cat.append(cat)
            verts = list(poly.vertices)
            for vi in verts:
                poly_verts_map[vi].append(pi)
            cpos = sum((v_world[vi] for vi in verts), mathutils.Vector((0.0, 0.0, 0.0))) / len(verts)

            pw: dict[int, float] = defaultdict(float)
            has_skirt_raw = False
            has_dangling_sec_raw = False
            has_head_or_hood_raw = False
            for vi in verts:
                for bidx, w in v_canon[vi].items():
                    pw[bidx] += w
                for rn, w in v_raw_names[vi]:
                    rlow = rn.lower()
                    if is_modular_outfit and w > 0.20 and ("head" in rlow or "cloth_head" in rlow):
                        has_head_or_hood_raw = True
                    if w > 0.18 and ("cloth_cloth_lh" not in rlow and "cloth_cloth_rh" not in rlow and "cloth_forearm" not in rlow):
                        if SKIP_RIGID_SEC_RE.search(rlow):
                            has_dangling_sec_raw = True
                            has_skirt_raw = True
            dom_bone = max(pw.items(), key=lambda kv: kv[1])[0]

            if cat == "weapon_builtin":
                slot_polys["weapon_R"].add(pi); continue
            if cat == "hat":
                slot_polys["hair_front"].add(pi); continue
            if cat == "face":
                slot_polys["head"].add(pi); continue
            if cat == "skin" and all(is_preserved_neck_vert(vi) for vi in verts):
                slot_polys["head"].add(pi); continue
            if cat == "hair" and not is_modular_outfit:
                hb_w = pw.get(BONE_INDEX["hair_back_1"], 0.0) + pw.get(BONE_INDEX["hair_back_2"], 0.0)
                total_w = sum(pw.values()) or 1.0
                if (hb_w / total_w) >= 0.30 or (cpos.y > 0.03 and cpos.z < neck_pos.z + 0.16):
                    slot_polys["hair_back"].add(pi)
                else:
                    slot_polys["hair_front"].add(pi)
                continue

            if is_modular_outfit and (dom_bone == BONE_INDEX["head"] or has_head_or_hood_raw):
                if cpos.z > neck_pos.z + 0.13 and cat != "skin":
                    slot_polys["outfit_hood"].add(pi)
                else:
                    slot_polys["torso"].add(pi)
                continue

            # Route hanging skirt/robe/pelvis-tail cloth strictly below waist (cpos.z < pel_z + 0.10) to deformable skirt slots.
            # Anything above waist (shoulder shawls, collars, neck ribbons, upper cape shoulders) stays cleanly in torso!
            mn = mat_names[poly.material_index] if poly.material_index < len(mat_names) else ""
            is_low_skirt_zone = cpos.z < pel_z + 0.10
            is_very_low_body = (cpos.z < pel_z - 0.14) and dom_bone in (BONE_INDEX["pelvis"], BONE_INDEX["torso"]) and cat != "skin"
            if is_low_skirt_zone and (
                dom_bone in (BONE_INDEX["skirt_L"], BONE_INDEX["skirt_R"])
                or has_skirt_raw
                or has_dangling_sec_raw
                or is_very_low_body
                or (
                    ("clotha" in mn or "cloth_a" in mn or "cloth_mod" in mn)
                    and cpos.z < pel_z + 0.04
                    and dom_bone in (BONE_INDEX["pelvis"], BONE_INDEX["torso"], BONE_INDEX["thigh_L"], BONE_INDEX["thigh_R"])
                )
            ):
                if cpos.y <= 0.0:
                    slot_polys["torso_skirt"].add(pi)
                else:
                    slot_polys["skirt_back"].add(pi)
                continue

            # Prevent base actor knee boot cuffs from poking above modular socks/stockings;
            # and promote over-the-knee outfit stockings into thigh_L/R so base thigh slots are replaced cleanly
            if not is_modular_outfit and not is_modular_hair and cat == "body" and dom_bone in (BONE_INDEX["thigh_L"], BONE_INDEX["thigh_R"]) and cpos.z <= knee_z + 0.08:
                slot_polys["calf_L" if dom_bone == BONE_INDEX["thigh_L"] else "calf_R"].add(pi)
                continue
            if promote_high_stocking_to_thigh and dom_bone in (BONE_INDEX["calf_L"], BONE_INDEX["calf_R"]) and cpos.z >= knee_z - 0.04:
                slot_polys["thigh_L" if dom_bone == BONE_INDEX["calf_L"] else "thigh_R"].add(pi)
                continue

            bone_to_slot = {
                BONE_INDEX["pelvis"]: "pelvis",
                BONE_INDEX["torso"]: "torso",
                BONE_INDEX["head"]: "head" if not is_modular_outfit else "torso",
                BONE_INDEX["hair_back_1"]: "hair_back" if not is_modular_outfit else "torso",
                BONE_INDEX["hair_back_2"]: "hair_back" if not is_modular_outfit else "torso",
                BONE_INDEX["upperarm_L"]: "upperarm_L",
                BONE_INDEX["forearm_L"]: "forearm_L",
                BONE_INDEX["hand_L"]: "hand_L",
                BONE_INDEX["upperarm_R"]: "upperarm_R",
                BONE_INDEX["forearm_R"]: "forearm_R",
                BONE_INDEX["hand_R"]: "hand_R",
                BONE_INDEX["thigh_L"]: "thigh_L",
                BONE_INDEX["calf_L"]: "calf_L",
                BONE_INDEX["foot_L"]: "foot_L",
                BONE_INDEX["thigh_R"]: "thigh_R",
                BONE_INDEX["calf_R"]: "calf_R",
                BONE_INDEX["foot_R"]: "foot_R",
                BONE_INDEX["skirt_L"]: "torso",
                BONE_INDEX["skirt_R"]: "torso",
            }
            slot_polys[bone_to_slot.get(dom_bone, "torso")].add(pi)

        def compatible_cat(sname: str, cat: str) -> bool:
            if sname in ("hair_front", "hair_back"):
                return cat in ("hair", "hat")
            if sname == "head":
                return cat in ("face", "skin")
            if sname == "weapon_R":
                return cat == "weapon_builtin"
            return cat in ("body", "skin")

        expanded: dict[str, set[int]] = {}
        for sname, core_set in slot_polys.items():
            if not core_set:
                continue
            target_bones = {SLOT_PRIMARY_BONE[sname]}
            if sname in ("torso_skirt", "skirt_back"):
                target_bones.update([BONE_INDEX["pelvis"], BONE_INDEX["skirt_L"], BONE_INDEX["skirt_R"]])
            elif sname == "hair_back":
                target_bones.update([BONE_INDEX["hair_back_1"], BONE_INDEX["hair_back_2"]])

            ring = set(core_set)
            bverts = {vi for pi in core_set for vi in me.polygons[pi].vertices}
            for vi in bverts:
                for npi in poly_verts_map[vi]:
                    if npi in ring or not compatible_cat(sname, poly_cat[npi]):
                        continue
                    cpos = sum((v_world[v] for v in me.polygons[npi].vertices), mathutils.Vector((0, 0, 0))) / len(me.polygons[npi].vertices)
                    if sname == "torso" and cpos.z < pel_z - 0.04:
                        continue
                    if sname == "torso_skirt" and (cpos.z >= pel_z + 0.10 or cpos.y > 0.0 or npi in slot_polys.get("skirt_back", ())):
                        continue
                    if sname == "skirt_back" and (cpos.z >= pel_z + 0.10 or cpos.y <= 0.0 or npi in slot_polys.get("torso_skirt", ())):
                        continue
                    # Only bridge seam triangles with meaningful weight (>= 0.25) on this slot's bone
                    if any(sum(v_canon[v].get(tb, 0.0) for tb in target_bones) >= 0.25 for v in me.polygons[npi].vertices):
                        ring.add(npi)
            expanded[sname] = ring

        part_objs: dict[str, Any] = {}
        for sname, keep_polys in expanded.items():
            if not keep_polys:
                continue
            dup = src_mesh_obj.copy(); dup.data = src_mesh_obj.data.copy()
            dup.name = f"slot_{sname}"
            bpy.context.scene.collection.objects.link(dup)
            bm = bmesh.new(); bm.from_mesh(dup.data); bm.faces.ensure_lookup_table()
            to_del = [f for i, f in enumerate(bm.faces) if i not in keep_polys]
            if to_del:
                bmesh.ops.delete(bm, geom=to_del, context="FACES")
            bm.to_mesh(dup.data); bm.free(); dup.data.update()
            dup.hide_render = True; dup.hide_viewport = True
            kept_verts = sorted({vi for pi in keep_polys for vi in me.polygons[pi].vertices})
            part_objs[sname] = {"obj": dup, "vert_indices": kept_verts, "v_world": v_world, "v_canon": v_canon}
        return part_objs

    def build_weighted_mesh_2d(
        slot_name: str, rgba_crop: np.ndarray, px0: int, py0: int, px1: int, py1: int,
        uv_rect: tuple[float, float, float, float], part_info: dict[str, Any], actor_yaw: float,
        cam_target: mathutils.Vector, res_px: int, span_m: float, pose_v_world: list[mathutils.Vector] | None = None,
    ) -> dict[str, Any]:
        u0, v0, u1, v1 = uv_rect
        min_x = (px0 / res_px - 0.5) * span_m
        min_y = (py0 / res_px - 0.5) * span_m
        max_x = (px1 / res_px - 0.5) * span_m
        max_y = (py1 / res_px - 0.5) * span_m
        h, w, _ = rgba_crop.shape
        nx, ny = (4 if w < 38 else 5), (5 if h >= 28 else 4)
        alpha = rgba_crop[:, :, 3] > 0
        active_cells = []
        for iy in range(ny):
            cy0 = int(math.floor(iy * h / ny)); cy1 = max(cy0 + 1, int(math.ceil((iy + 1) * h / ny)))
            for ix in range(nx):
                cx0 = int(math.floor(ix * w / nx)); cx1 = max(cx0 + 1, int(math.ceil((ix + 1) * w / nx)))
                if bool(alpha[cy0:cy1, cx0:cx1].any()):
                    active_cells.append((ix, iy))
        if not active_cells:
            active_cells = [(ix, iy) for iy in range(ny) for ix in range(nx)]

        rot_z = mathutils.Matrix.Rotation(actor_yaw, 4, "Z")
        allowed = set(MESH_ALLOWED_BONES[slot_name])
        fallback_bone = SLOT_PRIMARY_BONE[slot_name]
        src_pts, src_ws = [], []
        v_world = pose_v_world if pose_v_world is not None else part_info["v_world"]
        v_canon = part_info["v_canon"]
        for vi in part_info["vert_indices"]:
            x2, y2, _ = project_pt(rot_z @ v_world[vi], cam_target)
            filt = {b: wt for b, wt in v_canon[vi].items() if b in allowed and wt > 1e-4}
            s = sum(filt.values())
            filt = {b: wt / s for b, wt in filt.items()} if s > 1e-6 else {fallback_bone: 1.0}
            src_pts.append((x2, y2)); src_ws.append(filt)
        src_arr = np.array(src_pts, dtype=np.float32) if src_pts else np.zeros((0, 2), dtype=np.float32)

        def transfer_weights(gx: float, gy: float) -> list[list[Any]]:
            if len(src_arr) == 0:
                return [[fallback_bone, 1.0]]
            d2 = (src_arr[:, 0] - gx) ** 2 + (src_arr[:, 1] - gy) ** 2
            k = min(14, len(d2))
            idxs = np.argpartition(d2, k - 1)[:k]
            sigma2 = 0.075 * 0.075
            acc: dict[int, float] = defaultdict(float)
            for idx in idxs:
                rbf = math.exp(-float(d2[idx]) / (2.0 * sigma2)) + 1e-4
                for b, wt in src_ws[int(idx)].items():
                    acc[b] += wt * rbf
            items = sorted(acc.items(), key=lambda kv: -kv[1])[:4]
            if slot_name in ("skirt_back", "torso_skirt"):
                acc_dict = dict(items)
                th_cap = 0.15 if slot_name == "skirt_back" else 0.25
                th_keys = (BONE_INDEX["thigh_L"], BONE_INDEX["thigh_R"])
                th_sum = sum(acc_dict.get(k, 0.0) for k in th_keys)
                s_raw = sum(acc_dict.values()) or 1.0
                if th_sum > th_cap * s_raw and th_sum > 1e-6:
                    ratio = (th_cap * s_raw) / th_sum
                    excess = th_sum * (1.0 - ratio)
                    for k in th_keys:
                        if k in acc_dict:
                            acc_dict[k] *= ratio
                    acc_dict[BONE_INDEX["pelvis"]] = acc_dict.get(BONE_INDEX["pelvis"], 0.0) + excess
                # Keep waist anchored >= 42% to pelvis so leg strides do not swing rigid aprons upward.
                s_raw = sum(acc_dict.values()) or 1.0
                pel_bi = BONE_INDEX["pelvis"]
                min_pel = 0.42 * s_raw
                cur_pel = acc_dict.get(pel_bi, 0.0)
                if cur_pel < min_pel:
                    other_sum = max(1e-6, s_raw - cur_pel)
                    keep_ratio = (s_raw - min_pel) / other_sum
                    for k in list(acc_dict.keys()):
                        if k != pel_bi:
                            acc_dict[k] *= keep_ratio
                    acc_dict[pel_bi] = min_pel
                items = sorted(acc_dict.items(), key=lambda kv: -kv[1])[:4]
            items = [(b, wt) for b, wt in items if wt >= 0.02 * items[0][1]]
            s = sum(wt for _, wt in items) or 1.0
            normed = [[b, q4(wt / s)] for b, wt in items]
            residue = round(1.0 - sum(x[1] for x in normed), 4)
            normed[0][1] = q4(normed[0][1] + residue)
            return normed

        grid_vmap: dict[tuple[int, int], int] = {}
        verts: list[list[float]] = []; weights: list[list[list[Any]]] = []; tris: list[int] = []

        def get_vert(ix: int, iy: int) -> int:
            key = (ix, iy)
            if key in grid_vmap:
                return grid_vmap[key]
            tx, ty = ix / nx, iy / ny
            bx = q4(min_x + tx * (max_x - min_x)); by = q4(min_y + ty * (max_y - min_y))
            u = q6(clamp(u0 + tx * (u1 - u0), 0.0, 1.0)); v = q6(clamp(v0 + ty * (v1 - v0), 0.0, 1.0))
            idx = len(verts); grid_vmap[key] = idx
            verts.append([bx, by, u, v]); weights.append(transfer_weights(bx, by))
            return idx

        for ix, iy in active_cells:
            i00, i10, i11, i01 = get_vert(ix, iy), get_vert(ix + 1, iy), get_vert(ix + 1, iy + 1), get_vert(ix, iy + 1)
            tris.extend([i00, i10, i11, i00, i11, i01])

        return {"uv": [q6(u0), q6(v0), q6(u1), q6(v1)], "bindBounds": [q4(min_x), q4(min_y), q4(max_x), q4(max_y)], "verts": verts, "tris": tris, "weights": weights}

    class RigSampler:
        def __init__(self, arm_obj: Any, cam_center_y: float = CAM_CENTER_Y):
            self.arm = arm_obj
            self.cam_center_y = cam_center_y
            self.hr_empty = bpy.data.objects.get("ha_Hand_R")
            self.hl_empty = bpy.data.objects.get("ha_Hand_L")
            # Bug 10 fix: calibrate local forward vectors on NEUTRAL identity pose before loading twisted idle clips!
            for pb in arm_obj.pose.bones:
                pb.matrix_basis.identity()
            if arm_obj.animation_data:
                arm_obj.animation_data.action = None
            bpy.context.view_layer.update()
            self.neutral_mats = {pb.name: (arm_obj.matrix_world @ pb.matrix).copy() for pb in arm_obj.pose.bones}
            self.spine2_fwd_local = self._local_vec("Bip001 Spine2", mathutils.Vector((0.0, -1.0, 0.0)))
            self.head_fwd_local = self._local_vec("Bip001 Head", mathutils.Vector((0.0, -1.0, 0.0)))
            self.pelvis_fwd_local = self._local_vec("Bip001 Pelvis", mathutils.Vector((0.0, -1.0, 0.0)))
            self.head_up_local = self._local_vec("Bip001 Head", mathutils.Vector((0.0, 0.0, 1.0)))
            self.wp_r_fwd_local = (
                (self.hr_empty.matrix_world.to_3x3().inverted() @ mathutils.Vector((0.0, -1.0, 0.0))).normalized()
                if self.hr_empty is not None
                else mathutils.Vector((0.0, -1.0, 0.0))
            )
            self.wp_l_fwd_local = (
                (self.hl_empty.matrix_world.to_3x3().inverted() @ mathutils.Vector((0.0, -1.0, 0.0))).normalized()
                if self.hl_empty is not None
                else mathutils.Vector((0.0, -1.0, 0.0))
            )
            self.rest_pelvis_world = self._bone_pos_neutral("Bip001 Pelvis")
            self.rest_bone_len3d: list[float] = [0.25] * len(BONES)
            self.bind_bones_2d: dict[str, list[list[float]]] = {}
            self.bind_len_2d: dict[str, list[float]] = {}
            self.canon_wp_bind_len_2d: dict[str, float] = {}
            self.pose_bind_bones: dict[str, dict[str, list[list[float]]]] = {}

        def sync_rest_pelvis_from_standing(self) -> None:
            p = self._live_pos("Bip001 Pelvis")
            if p is not None:
                self.rest_pelvis_world = p.copy()

        def _local_vec(self, bname: str, world_dir: mathutils.Vector) -> mathutils.Vector:
            m = self.neutral_mats.get(bname)
            return (m.to_3x3().inverted() @ world_dir).normalized() if m is not None else world_dir.copy()

        def _bone_pos_neutral(self, bname: str) -> mathutils.Vector:
            m = self.neutral_mats.get(bname)
            return m.translation.copy() if m is not None else mathutils.Vector((0.0, 0.0, 0.976))

        def _live_mat(self, bname: str) -> mathutils.Matrix | None:
            pb = self.arm.pose.bones.get(bname)
            return (self.arm.matrix_world @ pb.matrix) if pb is not None else None

        def _live_pos(self, bname: str) -> mathutils.Vector | None:
            m = self._live_mat(bname)
            return m.translation.copy() if m is not None else None

        def _avg_live_pos(self, candidates: list[str]) -> mathutils.Vector | None:
            pts = [p for c in candidates if (p := self._live_pos(c)) is not None]
            return (sum(pts, mathutils.Vector((0.0, 0.0, 0.0))) / len(pts)) if pts else None

        def sample_3d_joints(self, actor_rot_z: mathutils.Matrix | None = None) -> dict[str, Any]:
            def xf(v: mathutils.Vector) -> mathutils.Vector:
                return (actor_rot_z @ v) if actor_rot_z is not None else v

            def xf_dir(v: mathutils.Vector) -> mathutils.Vector:
                return (actor_rot_z.to_3x3() @ v) if actor_rot_z is not None else v

            pel = self._live_pos("Bip001 Pelvis") or mathutils.Vector((0.0, 0.0, 0.976))
            sp1 = self._live_pos("Bip001 Spine1") or (pel + mathutils.Vector((0.0, 0.0, 0.22)))
            sp2 = self._live_pos("Bip001 Spine2") or (sp1 + mathutils.Vector((0.0, 0.0, 0.14)))
            neck = self._live_pos("Bip001 Neck") or (sp2 + mathutils.Vector((0.0, 0.0, 0.16)))
            head = self._live_pos("Bip001 Head") or (neck + mathutils.Vector((0.0, 0.0, 0.10)))
            m_sp2 = self._live_mat("Bip001 Spine2") or mathutils.Matrix.Identity(4)
            m_head = self._live_mat("Bip001 Head") or mathutils.Matrix.Identity(4)
            m_pel = self._live_mat("Bip001 Pelvis") or mathutils.Matrix.Identity(4)

            sp2_fwd = xf_dir(m_sp2.to_3x3() @ self.spine2_fwd_local)
            head_fwd = xf_dir(m_head.to_3x3() @ self.head_fwd_local)
            head_up = (m_head.to_3x3() @ self.head_up_local).normalized()
            pel_fwd = xf_dir(m_pel.to_3x3() @ self.pelvis_fwd_local)
            head_top = head + head_up * 0.26

            hb1_p0 = self._live_pos("Bip001 cloth_hair_B") or (head - (m_head.to_3x3() @ self.head_fwd_local) * 0.09 - head_up * 0.04)
            hb1_p1 = self._live_pos("Bip001 cloth_hair_B03") or (hb1_p0 - head_up * 0.20)
            hb2_p0 = hb1_p1
            hb2_p1 = self._live_pos("Bip001 cloth_hair_B05") or (hb2_p0 - head_up * 0.18)

            lua = self._live_pos("Bip001 L UpperArm") or (sp2 + mathutils.Vector((0.17, 0.0, 0.12)))
            lfa = self._live_pos("Bip001 L Forearm") or (lua + mathutils.Vector((0.16, 0.0, -0.20)))
            lha = self._live_pos("Bip001 L Hand") or (lfa + mathutils.Vector((0.14, 0.0, -0.17)))
            lha_tip = self._live_pos("Bip001 L Finger2") or (lha + (lha - lfa).normalized() * 0.12)

            rua = self._live_pos("Bip001 R UpperArm") or (sp2 + mathutils.Vector((-0.17, 0.0, 0.12)))
            rfa = self._live_pos("Bip001 R Forearm") or (rua + mathutils.Vector((-0.16, 0.0, -0.20)))
            rha = self._live_pos("Bip001 R Hand") or (rfa + mathutils.Vector((-0.14, 0.0, -0.17)))
            rha_tip = self._live_pos("Bip001 R Finger2") or (rha + (rha - rfa).normalized() * 0.12)

            lth = self._live_pos("Bip001 L Thigh") or (pel + mathutils.Vector((0.10, 0.0, 0.0)))
            lca = self._live_pos("Bip001 L Calf") or (lth + mathutils.Vector((0.0, 0.0, -0.41)))
            lfo = self._live_pos("Bip001 L Foot") or (lca + mathutils.Vector((0.0, 0.04, -0.42)))
            ltoe = self._live_pos("Bip001 L Toe0") or (lfo + mathutils.Vector((0.0, -0.14, -0.05)))

            rth = self._live_pos("Bip001 R Thigh") or (pel + mathutils.Vector((-0.10, 0.0, 0.0)))
            rca = self._live_pos("Bip001 R Calf") or (rth + mathutils.Vector((0.0, 0.0, -0.41)))
            rfo = self._live_pos("Bip001 R Foot") or (rca + mathutils.Vector((0.0, 0.04, -0.42)))
            rtoe = self._live_pos("Bip001 R Toe0") or (rfo + mathutils.Vector((0.0, -0.14, -0.05)))

            sk_l_p0 = pel.lerp(lth, 0.55)
            sk_l_cloth = self._avg_live_pos(["Bip001 cloth_cloth_FL03", "Bip001 cloth_cloth_L03", "Bip001 cloth_coat_L03"])
            sk_l_p1 = sk_l_cloth.lerp(lca, 0.25) if sk_l_cloth is not None else lca.copy()

            sk_r_p0 = pel.lerp(rth, 0.55)
            sk_r_cloth = self._avg_live_pos(["Bip001 cloth_cloth_FR03", "Bip001 cloth_cloth_R03", "Bip001 cloth_coat_R03"])
            sk_r_p1 = sk_r_cloth.lerp(rca, 0.25) if sk_r_cloth is not None else rca.copy()

            tip_v = mathutils.Vector(WP_TIP_LOCAL_BL)
            tip_l_v = mathutils.Vector(WP_TIP_L_LOCAL_BL)
            if self.hr_empty is not None:
                m_hr = self.hr_empty.matrix_world
                wp_r0 = m_hr.translation.copy(); wp_r1 = m_hr @ tip_v
                wp_r_fwd = xf_dir(m_hr.to_3x3() @ self.wp_r_fwd_local)
            else:
                wp_r0 = rha; wp_r1 = rha_tip; wp_r_fwd = sp2_fwd

            if self.hl_empty is not None:
                m_hl = self.hl_empty.matrix_world
                # ha_Hand_L uses the same local -Z blade/tool socket direction as ha_Hand_R (verified in Blender on art_cong_tuong & drill_doc_sach).
                wp_l0 = m_hl.translation.copy(); wp_l1 = m_hl @ tip_v
                wp_l_fwd = xf_dir(m_hl.to_3x3() @ self.wp_l_fwd_local)
            else:
                wp_l0 = lha; wp_l1 = lha_tip; wp_l_fwd = sp2_fwd

            pairs = [
                (pel, sp1), (sp1, neck), (head, head_top), (hb1_p0, hb1_p1), (hb2_p0, hb2_p1),
                (lua, lfa), (lfa, lha), (lha, lha_tip),
                (rua, rfa), (rfa, rha), (rha, rha_tip),
                (lth, lca), (lca, lfo), (lfo, ltoe),
                (rth, rca), (rca, rfo), (rfo, rtoe),
                (sk_l_p0, sk_l_p1), (sk_r_p0, sk_r_p1),
                (wp_r0, wp_r1), (wp_l0, wp_l1),
            ]
            return {
                "pairs": [(xf(a), xf(b)) for a, b in pairs],
                "pelvis": xf(pel), "neck": xf(neck), "head": xf(head),
                "hand_L_3d": wp_l0.copy(), "hand_R_3d": wp_r0.copy(), "wp_tip_3d": wp_r1.copy(),
                "pelvis_3d": pel.copy(), "sp2_fwd": sp2_fwd, "head_fwd": head_fwd,
                "pel_fwd": pel_fwd, "wp_r_fwd": wp_r_fwd, "wp_l_fwd": wp_l_fwd,
            }

        def compute_bind_bones_for_pose(self, dirs: list[str] | None = None, is_override_pose: bool = False) -> dict[str, list[list[float]]]:
            use_dirs = dirs or DIRS_8
            rest0 = self.sample_3d_joints()
            if not self.bind_bones_2d:
                for bi, (a, b) in enumerate(rest0["pairs"]):
                    self.rest_bone_len3d[bi] = max(0.05, float((b - a).length))
                tip_v = mathutils.Vector(WP_TIP_LOCAL_BL)
                for dname in DIRS_8:
                    rot_z = mathutils.Matrix.Rotation(DIR_YAW_RAD[dname], 4, "Z")
                    t0 = mathutils.Vector((0.0, 0.0, 0.0)); t1 = rot_z @ tip_v
                    x0, y0, _ = project_pt(t0, t0); x1, y1, _ = project_pt(t1, t0)
                    self.canon_wp_bind_len_2d[dname] = max(math.hypot(x1 - x0, y1 - y0), 0.35 * float(tip_v.length))

            out_pose: dict[str, list[list[float]]] = {}
            out_lens: dict[str, list[float]] = {}
            for dname in use_dirs:
                rot_z = mathutils.Matrix.Rotation(DIR_YAW_RAD[dname], 4, "Z")
                j = self.sample_3d_joints(rot_z)
                pel = j["pelvis"]
                dz = max(0.0, float(pel.z - self.rest_pelvis_world.z))
                target = mathutils.Vector((pel.x, pel.y, self.cam_center_y + dz))
                b_list, l_list = [], []
                for bi, (p0, p1) in enumerate(j["pairs"]):
                    x0, y0, _ = project_pt(p0, target)
                    x1, y1, _ = project_pt(p1, target)
                    dx, dy = x1 - x0, y1 - y0
                    l2d = math.hypot(dx, dy)
                    brot = math.atan2(dy, dx) if l2d > 1e-4 else (math.pi * 0.5)
                    # Bug 4 fix: poseBindBones2d MUST match standing_len_2d foreshortening ratio so liveBoneMats * invPoseBind == 1.0x!
                    if is_override_pose and self.bind_len_2d:
                        stand_len = self.canon_wp_bind_len_2d[dname] if (bi in (BONE_INDEX["weapon_R"], BONE_INDEX["weapon_L"]) and self.hr_empty is not None) else self.bind_len_2d[dname][bi]
                        bsx = clamp(l2d / max(stand_len, 0.05), SCALE_MIN, SCALE_MAX)
                    else:
                        bsx = 1.0
                    b_list.append([q4(x0), q4(y0), q4(brot), q4(bsx), 1.0])
                    l_list.append(max(l2d, 0.35 * self.rest_bone_len3d[bi]))
                out_pose[dname] = b_list
                out_lens[dname] = l_list
            if not self.bind_bones_2d:
                self.bind_bones_2d = out_pose
                self.bind_len_2d = out_lens
            return out_pose

        def compute_pose_bind_bones(self, actions_map: dict[str, Any], dirs: list[str] | None = None) -> dict[str, dict[str, list[list[float]]]]:
            pose_specs: list[tuple[str, str, float]] = []
            if "drill_noi_cong" in actions_map:
                pose_specs.append(("lotus", "drill_noi_cong", 0.0))
            if "die" in actions_map:
                pose_specs.append(("prone", "die", 1.0))
            if "skill_vd_lac_tinh" in actions_map:
                pose_specs.append(("inverted", "skill_vd_lac_tinh", 0.5))
            out: dict[str, dict[str, list[list[float]]]] = {}
            for ptag, cname, frac in pose_specs:
                act = actions_map[cname]
                bind_action(self.arm, act)
                f0, f1 = float(act.frame_range[0]), float(act.frame_range[1])
                fr = f0 + frac * (f1 - f0)
                bpy.context.scene.frame_set(int(math.floor(fr)), subframe=fr - int(math.floor(fr)))
                bpy.context.view_layer.update()
                out[ptag] = self.compute_bind_bones_for_pose(dirs or DIRS_8, is_override_pose=True)
            self.pose_bind_bones = out
            return out

        def sample_frame_3d_only(self, clip_base_xy: mathutils.Vector | None = None) -> tuple[list[int], list[int], list[int], list[int]]:
            j0 = self.sample_3d_joints()
            pel0 = j0["pelvis_3d"]
            bxy = clip_base_xy if clip_base_xy is not None else mathutils.Vector((0.0, 0.0, 0.0))
            pel0_norm = mathutils.Vector((pel0.x - bxy.x, pel0.y - bxy.y, pel0.z))
            hl0 = j0["hand_L_3d"] - bxy
            hr0 = j0["hand_R_3d"] - bxy
            tip0 = j0["wp_tip_3d"] - bxy

            def to_mm(vx: float, vy: float, vz: float) -> list[int]:
                return [
                    int(clamp(round(vx * 1000.0), -32767, 32767)),
                    int(clamp(round(vy * 1000.0), -32767, 32767)),
                    int(clamp(round(vz * 1000.0), -32767, 32767)),
                ]

            return (
                to_mm(pel0_norm.x, max(0.0, pel0_norm.z - self.rest_pelvis_world.z), -pel0_norm.y),
                to_mm(hl0.x, hl0.z, -hl0.y),
                to_mm(hr0.x, hr0.z, -hr0.y),
                to_mm(tip0.x, tip0.z, -tip0.y),
            )

        def compute_frame_3d_and_dirs(
            self,
            clip_base_xy: mathutils.Vector | None = None,
            clip_id: str = "",
        ) -> tuple[
            tuple[tuple[int, int, int], tuple[int, int, int], tuple[int, int, int], tuple[int, int, int], int],
            list[tuple[list[tuple[int, int, int, int, int]], list[int]]],
        ]:
            j0 = self.sample_3d_joints()
            pel0 = j0["pelvis_3d"]
            pel_mm_l, hl_mm_l, hr_mm_l, tip_mm_l = self.sample_frame_3d_only(clip_base_xy)
            pel_mm = tuple(pel_mm_l); hl_mm = tuple(hl_mm_l); hr_mm = tuple(hr_mm_l); tip_mm = tuple(tip_mm_l)

            # Strict clip-scoped poseFlags (0 false triggers on rest_enter mid-squats, leaps, attacks)
            spine_vec = j0["neck"] - pel0
            sz = float(spine_vec.z) / max(1e-4, float(spine_vec.length))
            pose_flags = 0
            if clip_id == "skill_vd_lac_tinh" and sz < -0.52:
                pose_flags |= POSE_FLAG_INVERTED
            elif (clip_id == "die" or clip_id.startswith("hurt_colong_")) and abs(sz) < 0.48 and pel0.z < 0.36:
                pose_flags |= POSE_FLAG_PRONE
            elif (
                clip_id in ("drill_noi_cong", "rest", "rest_enter", "rest_exit")
                and pel0.z < 0.36
                and sz > 0.65
            ):
                pose_flags |= POSE_FLAG_LOTUS

            active_pose_key = (
                "prone" if (pose_flags & POSE_FLAG_PRONE)
                else ("lotus" if (pose_flags & POSE_FLAG_LOTUS) else ("inverted" if (pose_flags & POSE_FLAG_INVERTED) else None))
            )
            lotus_bone_idxs = {
                BONE_INDEX["pelvis"], BONE_INDEX["torso"], BONE_INDEX["hair_back_1"], BONE_INDEX["hair_back_2"],
                BONE_INDEX["thigh_L"], BONE_INDEX["calf_L"], BONE_INDEX["foot_L"],
                BONE_INDEX["thigh_R"], BONE_INDEX["calf_R"], BONE_INDEX["foot_R"],
                BONE_INDEX["skirt_L"], BONE_INDEX["skirt_R"],
            }
            hair_back_idxs = (BONE_INDEX["hair_back_1"], BONE_INDEX["hair_back_2"])
            skirt_side_idxs = (BONE_INDEX["skirt_L"], BONE_INDEX["skirt_R"])

            is_upright_idle_loco = (
                clip_id in (
                    "idle", "walk", "run", "rest", "drill_noi_cong",
                    "rest_enter", "rest_exit", "sit_enter", "sit_exit",
                    "crouch_enter", "crouch_exit", "forge_enter", "forge_exit",
                    "run_stop", "draw_weapon", "sheath_weapon",
                )
                or clip_id.startswith(("idle_relaxed_", "walk_", "run_", "stance_", "drill_", "art_"))
            )

            def _coherent_dir(vec: mathutils.Vector, ref_dir: str) -> str:
                if math.hypot(vec.x, vec.y) < 0.35:
                    return ref_dir
                cand = dir_from_world_fwd(vec.x, vec.y, ref_dir)
                ti = DIR_INDEX[ref_dir]
                ci = DIR_INDEX[cand]
                diff = min((ci - ti) % 8, (ti - ci) % 8)
                return cand if diff <= 1 else ref_dir

            dirs_packed: list[tuple[list[tuple[int, int, int, int, int]], list[int]]] = []
            slot_tie = {s: idx for idx, s in enumerate(SLOTS)}
            for dname in DIRS_8:
                rot_z = mathutils.Matrix.Rotation(DIR_YAW_RAD[dname], 4, "Z")
                j = self.sample_3d_joints(rot_z)
                live_pel = j["pelvis"]
                dz = max(0.0, float(live_pel.z - self.rest_pelvis_world.z))
                target = mathutils.Vector((live_pel.x, live_pel.y, self.cam_center_y + dz))

                if pose_flags != 0 or is_upright_idle_loco:
                    torso_dir = dname
                    head_dir = dname
                    wp_r_dir = dname
                    wp_l_dir = dname
                else:
                    torso_vec = j["pel_fwd"].lerp(j["sp2_fwd"], 0.35)
                    torso_dir = dir_from_world_fwd(torso_vec.x, torso_vec.y, dname)
                    head_dir = _coherent_dir(j["head_fwd"], torso_dir)
                    wp_r_dir = _coherent_dir(j["wp_r_fwd"], torso_dir)
                    wp_l_dir = _coherent_dir(j["wp_l_fwd"], torso_dir)

                bposes: list[tuple[int, int, int, int, int]] = []
                for bi, (p0, p1) in enumerate(j["pairs"]):
                    x0, y0, _ = project_pt(p0, target)
                    x1, y1, _ = project_pt(p1, target)
                    dx, dy = x1 - x0, y1 - y0
                    l2d = math.hypot(dx, dy)
                    if bi in (BONE_INDEX["head"], BONE_INDEX["hair_back_1"], BONE_INDEX["hair_back_2"]):
                        bucket = head_dir
                    elif bi == BONE_INDEX["weapon_R"]:
                        bucket = wp_r_dir
                    elif bi == BONE_INDEX["weapon_L"]:
                        bucket = wp_l_dir
                    else:
                        bucket = torso_dir

                    bind_len = self.canon_wp_bind_len_2d[bucket] if (bi in (BONE_INDEX["weapon_R"], BONE_INDEX["weapon_L"]) and self.hr_empty is not None) else self.bind_len_2d[bucket][bi]
                    bind_entry = self.bind_bones_2d[bucket][bi]
                    rot = math.atan2(dy, dx) if l2d > 1e-4 else bind_entry[2]
                    sx = clamp(l2d / max(bind_len, 0.05), SCALE_MIN, SCALE_MAX)

                    # Prevent RC-H1 hair-across-chest flips and skirt spike rotations when upright/kneeling
                    if (pose_flags & (POSE_FLAG_PRONE | POSE_FLAG_INVERTED)) == 0:
                        if bi in hair_back_idxs:
                            base_rot = (
                                self.pose_bind_bones[active_pose_key][bucket][bi][2]
                                if (active_pose_key and active_pose_key in self.pose_bind_bones)
                                else bind_entry[2]
                            )
                            drot = math.atan2(math.sin(rot - base_rot), math.cos(rot - base_rot))
                            atten = clamp((l2d / max(bind_len, 1e-4) - 0.15) / 0.35, 0.0, 1.0)
                            drot = clamp(drot * atten, -math.radians(32.0), math.radians(32.0))
                            rot = math.atan2(math.sin(base_rot + drot), math.cos(base_rot + drot))
                            sx = clamp(sx, 0.72, 1.15)
                        elif bi in skirt_side_idxs:
                            base_rot = (
                                self.pose_bind_bones[active_pose_key][bucket][bi][2]
                                if (active_pose_key and active_pose_key in self.pose_bind_bones)
                                else bind_entry[2]
                            )
                            drot = clamp(
                                math.atan2(math.sin(rot - base_rot), math.cos(rot - base_rot)),
                                -math.radians(18.0),
                                math.radians(18.0),
                            )
                            rot = math.atan2(math.sin(base_rot + drot), math.cos(base_rot + drot))
                            sx = clamp(sx, 0.72, 1.05)
                            if active_pose_key != "lotus":
                                rest_pel_z = max(float(self.rest_pelvis_world.z), 0.5)
                                live_pel_z = float(j["pelvis"].z)
                                if live_pel_z < rest_pel_z * 0.84:
                                    kneel_max_sx = clamp((live_pel_z / rest_pel_z) * 1.15, 0.50, 1.02)
                                    sx = min(sx, kneel_max_sx)

                    if active_pose_key and active_pose_key in self.pose_bind_bones:
                        applies_override = (
                            (active_pose_key == "lotus" and bi in lotus_bone_idxs)
                            or (active_pose_key in ("prone", "inverted") and bi not in (BONE_INDEX["weapon_R"], BONE_INDEX["weapon_L"]))
                        )
                        if applies_override:
                            p_bsx = self.pose_bind_bones[active_pose_key][bucket][bi][3]
                            sx = clamp(sx, max(SCALE_MIN, 0.78 * p_bsx), min(SCALE_MAX, 1.22 * p_bsx))

                    bposes.append((
                        int(clamp(round(x0 * 10000.0), -32767, 32767)),
                        int(clamp(round(y0 * 10000.0), -32767, 32767)),
                        int(clamp(round((rot / math.pi) * 32767.0), -32767, 32767)),
                        int(clamp(round(sx * 100.0), 0, 255)),
                        DIR_INDEX[bucket],
                    ))

                sp2_fwd_n = j["sp2_fwd"].normalized() if j["sp2_fwd"].length > 1e-4 else mathutils.Vector((0.0, -1.0, 0.0))
                head_fwd_n = j["head_fwd"].normalized() if j["head_fwd"].length > 1e-4 else sp2_fwd_n
                pel_fwd_n = j["pel_fwd"].normalized() if j["pel_fwd"].length > 1e-4 else sp2_fwd_n
                depth_items: list[tuple[float, int, int]] = []
                for sidx, sname in enumerate(SLOTS):
                    bi = SLOT_PRIMARY_BONE[sname]
                    p0, p1 = j["pairs"][bi]
                    mid = p0.lerp(p1, 0.5)
                    if sname == "hair_back": mid = j["head"] - head_fwd_n * 0.12 - mathutils.Vector((0.0, 0.0, 0.04))
                    elif sname == "outfit_hood": mid = j["head"] - head_fwd_n * 0.14 + mathutils.Vector((0.0, 0.0, 0.03))
                    elif sname == "hair_front": mid = j["head"] + head_fwd_n * 0.07 + mathutils.Vector((0.0, 0.0, 0.06))
                    elif sname == "head": mid = j["head"] + head_fwd_n * 0.02
                    elif sname == "torso_skirt": mid = j["pelvis"] + pel_fwd_n * 0.11 - mathutils.Vector((0.0, 0.0, 0.22))
                    elif sname == "skirt_back": mid = j["pelvis"] - pel_fwd_n * 0.13 - mathutils.Vector((0.0, 0.0, 0.22))
                    elif sname == "pelvis": mid = j["pelvis"] + pel_fwd_n * 0.03
                    elif sname == "torso": mid = mid + sp2_fwd_n * 0.02
                    elif sname in ("weapon_R", "weapon_L"): mid = p0.lerp(p1, 0.15)
                    _, _, depth = project_pt(mid, target)
                    depth_items.append((depth, slot_tie[sname], sidx))
                depth_items.sort(key=lambda item: (round(item[0] / 0.015), item[1]))
                slot_order = [item[2] for item in depth_items]
                # Enforce RC-H1 North kneeling/crouch z-order: skirt_back drapes over calves/feet/thighs/pelvis, hair_back on top.
                if (pose_flags & (POSE_FLAG_PRONE | POSE_FLAG_INVERTED)) == 0 and torso_dir in ("north", "north-east", "north-west"):
                    sb_idx = SLOT_INDEX["skirt_back"]
                    hb_idx = SLOT_INDEX["hair_back"]
                    behind_skirt = {
                        SLOT_INDEX[s] for s in (
                            "thigh_L", "calf_L", "foot_L", "thigh_R", "calf_R", "foot_R", "pelvis", "torso_skirt"
                        )
                    }
                    if sb_idx in slot_order:
                        slot_order.remove(sb_idx)
                        ins = max((i for i, si in enumerate(slot_order) if si in behind_skirt), default=-1) + 1
                        slot_order.insert(ins, sb_idx)
                    if hb_idx in slot_order:
                        slot_order.remove(hb_idx)
                        top_req = {sb_idx, SLOT_INDEX["torso"], SLOT_INDEX["head"]}
                        ins_h = max((i for i, si in enumerate(slot_order) if si in top_req), default=len(slot_order) - 1) + 1
                        slot_order.insert(ins_h, hb_idx)
                dirs_packed.append((bposes, slot_order))

            return (pel_mm, hl_mm, hr_mm, tip_mm, pose_flags), dirs_packed  # type: ignore[return-value]

    rig_root_snapshots: list[tuple[Any, Any, str, Any, Any, Any]] = []
    hurt_driver_state: dict[str, Any] = {"by_name": {}, "constraints": [], "acts": set()}

    def snapshot_rig_roots(arm_obj: Any) -> None:
        rig_root_snapshots.clear()
        for obj in (arm_obj, arm_obj.parent):
            if obj is not None:
                rig_root_snapshots.append((
                    obj, obj.location.copy(), obj.rotation_mode,
                    obj.rotation_euler.copy(), obj.rotation_quaternion.copy(), obj.scale.copy(),
                ))

    def setup_moc_nhan_hurt_retarget(arm_obj: Any, tt_obj: Any, actor_root: Any, pack_rel: str, actions_map: dict[str, Any]) -> None:
        """Retarget skins:0 empty-object animations (enemy_anim_moc_nhan_hurt.glb) without rotating Bip001."""
        old_objs = set(bpy.data.objects)
        old_acts = set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=src_ws3d_path(pack_rel))
        new_objs = [o for o in bpy.data.objects if o not in old_objs]
        hurt_by_name: dict[str, Any] = {}
        for o in new_objs:
            if o.parent is None and o.name.startswith("ActorRoot"):
                o.parent = tt_obj
                o.matrix_parent_inverse.identity()
                o.scale = actor_root.scale.copy()
            bname = o.name.split(".")[0] if "." in o.name and o.name.split(".")[-1].isdigit() else o.name
            hurt_by_name[bname] = o
        for a in bpy.data.actions:
            if a not in old_acts and a.name not in actions_map:
                actions_map[a.name] = a
                hurt_driver_state["acts"].add(a.name)
        constraints = []
        for pb in arm_obj.pose.bones:
            target = hurt_by_name.get(pb.name)
            if target is not None:
                c = pb.constraints.new("COPY_TRANSFORMS")
                c.target = target
                c.influence = 0.0
                constraints.append(c)
        hurt_driver_state["by_name"] = hurt_by_name
        hurt_driver_state["constraints"] = constraints

    def bind_action(arm_obj: Any, act: Any) -> None:
        for obj, loc, rmode, reul, rquat, sc in rig_root_snapshots:
            obj.location = loc.copy(); obj.rotation_mode = rmode
            obj.rotation_euler = reul.copy(); obj.rotation_quaternion = rquat.copy(); obj.scale = sc.copy()
        for pb in arm_obj.pose.bones:
            pb.matrix_basis.identity()

        is_hurt_driver = act.name in hurt_driver_state["acts"]
        for c in hurt_driver_state["constraints"]:
            c.influence = 1.0 if is_hurt_driver else 0.0

        if is_hurt_driver:
            if arm_obj.animation_data:
                arm_obj.animation_data.action = None
            slot_by_name = {s.name_display: s for s in act.slots} if hasattr(act, "slots") else {}
            for bname, hobj in hurt_driver_state["by_name"].items():
                if bname in slot_by_name:
                    if not hobj.animation_data:
                        hobj.animation_data_create()
                    hobj.animation_data.action = act
                    if hasattr(hobj.animation_data, "action_slot"):
                        hobj.animation_data.action_slot = slot_by_name[bname]
            return

        if not arm_obj.animation_data:
            arm_obj.animation_data_create()
        arm_obj.animation_data.action = act
        if hasattr(arm_obj.animation_data, "action_slot") and len(act.slots) > 0:
            arm_slot = next((s for s in act.slots if s.name_display == arm_obj.name), None)
            if arm_slot is None:
                arm_slot = next(
                    (s for s in act.slots if s.name_display.startswith("Bip001") or getattr(s, "target_id_type", "") == "OBJECT"),
                    act.slots[0],
                )
            arm_obj.animation_data.action_slot = arm_slot

    def load_actions_from_pack(pack_rel: str, actions_map: dict[str, Any], allow_override: bool = False) -> None:
        old_objs = set(bpy.data.objects)
        old_acts = set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=src_ws3d_path(pack_rel))
        for a in list(bpy.data.actions):
            if a in old_acts:
                continue
            cname = a.name
            if allow_override and "." in cname:
                stem, suf = cname.rsplit(".", 1)
                if suf.isdigit() and stem in actions_map:
                    cname = stem
            if allow_override or cname not in actions_map:
                actions_map[cname] = a
        for o in list(bpy.data.objects):
            if o not in old_objs:
                bpy.data.objects.remove(o, do_unlink=True)
        remove_junk_objects()

    def find_main_actor_mesh(aid: str) -> Any:
        candidates = [
            o for o in bpy.data.objects
            if o.type == "MESH"
            and "icosphere" not in o.name.lower()
            and "hero_weapon" not in o.name.lower()
            and not o.name.lower().endswith(("_outline", "_xray"))
        ]
        for c in candidates:
            if aid in c.name:
                return c
        return candidates[0]

    def set_natural_bind_pose(arm_obj: Any, aid: str, actions_map: dict[str, Any], mod_arm: Any = None, hero_bnames: set[str] | None = None) -> None:
        if aid in HERO_ACTOR_IDS and "idle_relaxed_01" in actions_map:
            bind_action(arm_obj, actions_map["idle_relaxed_01"])
        elif "idle" in actions_map:
            bind_action(arm_obj, actions_map["idle"])
        bpy.context.scene.frame_set(0)
        bpy.context.view_layer.update()
        if mod_arm is not None and hero_bnames is not None:
            apply_gravity_drape(mod_arm, hero_bnames)

    def render_slots_for_pose(
        part_objs: dict[str, Any], slot_names: list[str], use_dirs: list[str], tt_obj: Any,
        arm_obj: Any, cam_obj: Any, rest_pelvis_world: mathutils.Vector, cam_center_y: float,
        res_px: int, tag_prefix: str, head_holdout: Any | None = None, ground_holdout: Any | None = None,
    ) -> dict[str, dict[str, tuple[np.ndarray, int, int, int, int]]]:
        crops: dict[str, dict[str, tuple[np.ndarray, int, int, int, int]]] = defaultdict(dict)
        if ground_holdout is not None:
            ground_holdout.hide_render = tag_prefix not in ("lotus__", "prone__")
        for sname in slot_names:
            pinfo = part_objs.get(sname)
            if not pinfo:
                continue
            pobj = pinfo["obj"]
            pobj.hide_render = False
            if head_holdout is not None:
                head_holdout.hide_render = sname not in ("hair_front", "outfit_hood")
            for dname in use_dirs:
                tt_obj.rotation_euler = (0.0, 0.0, DIR_YAW_RAD[dname])
                bpy.context.view_layer.update()
                pel = arm_obj.matrix_world @ arm_obj.pose.bones["Bip001 Pelvis"].head
                dz = max(0.0, float(pel.z - rest_pelvis_world.z))
                set_camera_target(cam_obj, mathutils.Vector((pel.x, pel.y, cam_center_y + dz)))
                cropped = crop_tile(render_tile(res_px, is_hair=(sname in ("hair_front", "hair_back"))), res_px)
                if cropped is not None:
                    crops[sname][dname] = cropped
            pobj.hide_render = True
            if head_holdout is not None:
                head_holdout.hide_render = True
        if ground_holdout is not None:
            ground_holdout.hide_render = True
        tt_obj.rotation_euler = (0.0, 0.0, 0.0)
        bpy.context.view_layer.update()
        return crops

    def capture_evaluated_verts(pinfo: dict[str, Any]) -> list[mathutils.Vector]:
        deps = bpy.context.evaluated_depsgraph_get()
        pobj = pinfo["obj"]
        ev = pobj.evaluated_get(deps)
        me = ev.to_mesh()
        v_map = {vi: (ev.matrix_world @ v.co).copy() for vi, v in zip(pinfo["vert_indices"], me.vertices)}
        ev.to_mesh_clear()
        full_len = len(pinfo["v_world"])
        out = [mathutils.Vector((0.0, 0.0, 0.0))] * full_len
        for vi, pt in v_map.items():
            out[vi] = pt
        return out

    def build_parts_dict(
        part_objs: dict[str, Any], normal_crops: dict[str, dict[str, tuple[np.ndarray, int, int, int, int]]],
        pose_crops: dict[str, dict[str, dict[str, tuple[np.ndarray, int, int, int, int]]]],
        places: dict[str, tuple[int, int, int, int]], aw: int, ah: int, use_dirs: list[str],
        rest_pelvis_world: mathutils.Vector, cam_center_y: float, res_px: int, span_m: float,
        pose_verts_cache: dict[str, dict[str, list[mathutils.Vector]]], pose_pelvis_cache: dict[str, mathutils.Vector],
    ) -> dict[str, Any]:
        parts_meta: dict[str, Any] = {}
        for sname, pinfo in part_objs.items():
            if not normal_crops.get(sname):
                continue
            is_mesh = sname in DEFORMABLE_SLOTS

            def encode_angles(dmap: dict[str, tuple[np.ndarray, int, int, int, int]], key_prefix: str, pose_tag: str | None) -> dict[str, Any]:
                angles_out: dict[str, Any] = {}
                for dname in use_dirs:
                    crop_entry = dmap.get(dname)
                    used_d = dname
                    if crop_entry is None:
                        for cand in use_dirs:
                            if cand in dmap:
                                crop_entry = dmap[cand]; used_d = cand; break
                    if crop_entry is None:
                        continue
                    crop_arr, px0, py0, px1, py1 = crop_entry
                    ax0, ay0, ax1, ay1 = places[f"{key_prefix}{sname}_{used_d}"]
                    uv_rect = tile_uv_rect_q6(ax0, ay0, ax1, ay1, aw, ah)
                    if is_mesh:
                        yaw = DIR_YAW_RAD[used_d]
                        base_pel = pose_pelvis_cache.get(pose_tag, rest_pelvis_world) if pose_tag else rest_pelvis_world
                        dz = max(0.0, float(base_pel.z - rest_pelvis_world.z))
                        pel = mathutils.Matrix.Rotation(yaw, 4, "Z") @ base_pel
                        p_verts = pose_verts_cache.get(pose_tag, {}).get(sname) if pose_tag else None
                        angles_out[dname] = build_weighted_mesh_2d(
                            sname, crop_arr, px0, py0, px1, py1, uv_rect, pinfo, yaw,
                            mathutils.Vector((pel.x, pel.y, cam_center_y + dz)), res_px, span_m, p_verts,
                        )
                    else:
                        angles_out[dname] = {
                            "uv": [uv_rect[0], uv_rect[1], uv_rect[2], uv_rect[3]],
                            "bindBounds": px_box_to_bind_bounds(px0, py0, px1, py1, res_px, span_m),
                        }
                return angles_out

            part_doc: dict[str, Any] = {"bone": SLOT_PRIMARY_BONE[sname], "kind": "mesh" if is_mesh else "rigid", "angles": encode_angles(normal_crops[sname], "", None)}
            p_over: dict[str, Any] = {}
            for ptag, p_dict in pose_crops.items():
                if p_dict.get(sname):
                    p_over[ptag] = encode_angles(p_dict[sname], f"{ptag}__", ptag)
            if p_over:
                part_doc["poseOverrides"] = p_over
            parts_meta[sname] = part_doc
        return parts_meta

    def bake_hero_part(aid: str, ainfo: dict[str, Any], is_bust: bool = False) -> dict[str, Any]:
        t0 = time.time()
        res_px = BUST_RES_PX if is_bust else RES_PX
        span_m = BUST_SPAN_M if is_bust else SPAN_M
        cam_cy = BUST_CAM_CENTER_Y if is_bust else CAM_CENTER_Y
        use_dirs = ["south"] if is_bust else DIRS_8

        clear_scene(res_px)
        bpy.ops.import_scene.gltf(filepath=src_ws3d_path("actors", ainfo["file"]))
        remove_junk_objects()
        tt = bpy.data.objects.new("TurntableRoot", None)
        bpy.context.scene.collection.objects.link(tt); tt.rotation_mode = "XYZ"
        actor_root = bpy.data.objects["ActorRoot"]; actor_root.parent = tt; actor_root.matrix_parent_inverse.identity()
        arm = bpy.data.objects.get("Bip001") or next(o for o in bpy.data.objects if o.type == "ARMATURE")
        mesh_obj = find_main_actor_mesh(aid)
        builtin_wp = bpy.data.objects.get("hero_weapon_sword")
        if builtin_wp:
            bpy.data.objects.remove(builtin_wp, do_unlink=True)

        suppress_eye_submeshes_and_seal_sockets(mesh_obj, aid)
        for mat in mesh_obj.data.materials:
            convert_material_cel_v4(mat, aid)

        actions_map: dict[str, Any] = {a.name: a for a in bpy.data.actions}
        load_actions_from_pack(os.path.join("actors", "anims", "hero_anim_weapon_locomotion.glb"), actions_map)
        if not is_bust:
            load_actions_from_pack(os.path.join("actors", "anims", "hero_anim_du_tien_dao.glb"), actions_map, allow_override=True)
            load_actions_from_pack(os.path.join("actors", "anims", "hero_anim_thieu_lam_con.glb"), actions_map)

        snapshot_rig_roots(arm)
        sampler = RigSampler(arm, cam_cy)
        set_natural_bind_pose(arm, aid, actions_map)
        sampler.sync_rest_pelvis_from_standing()
        bind_normal = sampler.compute_bind_bones_for_pose(use_dirs, is_override_pose=False)
        cam = create_ortho_camera(mathutils.Vector((sampler.rest_pelvis_world.x, sampler.rest_pelvis_world.y, cam_cy)), span_m)
        part_objs = split_mesh_into_slots(mesh_obj, arm, None)
        head_holdout = wrap_head_holdout(
            part_objs["head"]["obj"] if "head" in part_objs else None,
            shrink_crown=(aid == "vo_mon_nam_ba026"),
        )
        ground_holdout = create_ground_holdout(-0.02)

        for o in bpy.data.objects:
            if o.type == "MESH":
                o.hide_render = True

        normal_crops = render_slots_for_pose(
            part_objs, list(part_objs.keys()), use_dirs, tt, arm, cam,
            sampler.rest_pelvis_world, cam_cy, res_px, "", head_holdout=head_holdout, ground_holdout=ground_holdout,
        )

        pose_crops: dict[str, dict[str, dict[str, Any]]] = {}
        pose_bind_bones: dict[str, dict[str, list[list[float]]]] = {}
        pose_verts_cache: dict[str, dict[str, list[mathutils.Vector]]] = {}
        pose_pelvis_cache: dict[str, mathutils.Vector] = {}

        if not is_bust:
            pose_specs: list[tuple[str, str, float, list[str]]] = []
            if "drill_noi_cong" in actions_map: pose_specs.append(("lotus", "drill_noi_cong", 0.0, LOTUS_OVERRIDE_SLOTS))
            if "die" in actions_map: pose_specs.append(("prone", "die", 1.0, PRONE_OVERRIDE_SLOTS))
            if "skill_vd_lac_tinh" in actions_map: pose_specs.append(("inverted", "skill_vd_lac_tinh", 0.5, INVERTED_OVERRIDE_SLOTS))
            for ptag, cname, frac, pslots in pose_specs:
                act = actions_map[cname]
                bind_action(arm, act)
                f0, f1 = float(act.frame_range[0]), float(act.frame_range[1])
                fr = f0 + frac * (f1 - f0)
                bpy.context.scene.frame_set(int(math.floor(fr)), subframe=fr - int(math.floor(fr)))
                bpy.context.view_layer.update()
                pose_bind_bones[ptag] = sampler.compute_bind_bones_for_pose(use_dirs, is_override_pose=True)
                pose_pelvis_cache[ptag] = (arm.matrix_world @ arm.pose.bones["Bip001 Pelvis"].head).copy()
                pose_verts_cache[ptag] = {sn: capture_evaluated_verts(part_objs[sn]) for sn in pslots if sn in part_objs and sn in DEFORMABLE_SLOTS}
                pose_crops[ptag] = render_slots_for_pose(
                    part_objs, pslots, use_dirs, tt, arm, cam,
                    sampler.rest_pelvis_world, cam_cy, res_px, f"{ptag}__", head_holdout=head_holdout, ground_holdout=ground_holdout,
                )

        tiles: list[dict[str, Any]] = []
        for sname, dmap in normal_crops.items():
            for dname, (crop_arr, *_) in dmap.items():
                tiles.append({"key": f"{sname}_{dname}", "rgba": crop_arr, "w": crop_arr.shape[1], "h": crop_arr.shape[0]})
        for ptag, p_dict in pose_crops.items():
            for sname, dmap in p_dict.items():
                for dname, (crop_arr, *_) in dmap.items():
                    tiles.append({"key": f"{ptag}__{sname}_{dname}", "rgba": crop_arr, "w": crop_arr.shape[1], "h": crop_arr.shape[0]})

        quantize_tiles_v4(tiles, max_colors=MAX_PALETTE_COLORS, preserve_outline_ink=False)
        t_by_key = {t["key"]: t["rgba"] for t in tiles}
        for sname, dmap in normal_crops.items():
            for dname, (arr, px0, py0, px1, py1) in list(dmap.items()):
                dmap[dname] = (t_by_key[f"{sname}_{dname}"], px0, py0, px1, py1)
        for ptag, p_dict in pose_crops.items():
            for sname, dmap in p_dict.items():
                for dname, (arr, px0, py0, px1, py1) in list(dmap.items()):
                    dmap[dname] = (t_by_key[f"{ptag}__{sname}_{dname}"], px0, py0, px1, py1)

        atlas_rgba, aw, ah, places = pack_tiles_pow2(tiles)
        sub_dir = "busts" if is_bust else "actors"
        atlas_rel = f"atlases/{sub_dir}/{aid}{'_bust' if is_bust else ''}.png"
        atlas_abs = os.path.join(OUT_DIR, atlas_rel)
        write_png_rgba(atlas_abs, atlas_rgba)
        atlas_bytes = os.path.getsize(atlas_abs)

        parts_meta = build_parts_dict(
            part_objs, normal_crops, pose_crops, places, aw, ah, use_dirs,
            sampler.rest_pelvis_world, cam_cy, res_px, span_m, pose_verts_cache, pose_pelvis_cache,
        )
        part_rel = f"parts/{sub_dir}/{aid}.rig2d.json"
        doc: dict[str, Any] = {
            "schemaVersion": SCHEMA_VERSION, "id": aid, "kind": "actor",
            "bank": "hero_male" if aid == "vo_mon_nam_ba026" else "hero_female",
            "heightM": ainfo["heightM"], "camCenterY": cam_cy, "spanM": span_m, "resPx": res_px, "dirs": use_dirs,
            "atlas": {"image": atlas_rel, "width": aw, "height": ah, "bytes": atlas_bytes},
            "bindBones2d": bind_normal, "parts": parts_meta,
        }
        if pose_bind_bones:
            doc["poseBindBones2d"] = pose_bind_bones
        pbytes = write_compact_json(os.path.join(OUT_DIR, part_rel), doc)
        print(f"  [{'BUST' if is_bust else 'HERO'}] {aid}: {aw}x{ah} ({atlas_bytes//1024}KB PNG, {pbytes//1024}KB JSON) in {time.time()-t0:.1f}s")
        return doc

    def bake_modular_part(m_entry: dict[str, Any], actor_manifest: dict[str, Any], is_bust: bool = False) -> dict[str, Any]:
        t0 = time.time()
        pid = m_entry["id"]; slot_kind = m_entry["slot"]; gender = m_entry["gender"]
        target_actor = "vo_mon_nu_dd001" if gender == "female" else "vo_mon_nam_ba026"
        res_px = BUST_RES_PX if is_bust else RES_PX
        span_m = BUST_SPAN_M if is_bust else SPAN_M
        cam_cy = BUST_CAM_CENTER_Y if is_bust else CAM_CENTER_Y
        use_dirs = ["south"] if is_bust else DIRS_8

        clear_scene(res_px)
        bpy.ops.import_scene.gltf(filepath=src_ws3d_path("actors", actor_manifest[target_actor]["file"]))
        remove_junk_objects()
        tt = bpy.data.objects.new("TurntableRoot", None)
        bpy.context.scene.collection.objects.link(tt); tt.rotation_mode = "XYZ"
        actor_root = bpy.data.objects["ActorRoot"]; actor_root.parent = tt; actor_root.matrix_parent_inverse.identity()
        hero_arm = bpy.data.objects.get("Bip001") or next(o for o in bpy.data.objects if o.type == "ARMATURE")

        actions_map: dict[str, Any] = {a.name: a for a in bpy.data.actions}
        load_actions_from_pack(os.path.join("actors", "anims", "hero_anim_weapon_locomotion.glb"), actions_map)
        if not is_bust:
            load_actions_from_pack(os.path.join("actors", "anims", "hero_anim_du_tien_dao.glb"), actions_map, allow_override=True)
            load_actions_from_pack(os.path.join("actors", "anims", "hero_anim_thieu_lam_con.glb"), actions_map)

        old_objs = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=src_ws3d_path("modular", m_entry["file"]))
        new_objs = [o for o in bpy.data.objects if o not in old_objs]
        mod_arm = next(o for o in new_objs if o.type == "ARMATURE")
        mod_mesh = next(o for o in new_objs if o.type == "MESH" and "icosphere" not in o.name.lower())
        remove_junk_objects()

        hero_bnames = {pb.name for pb in hero_arm.pose.bones}
        for pb in mod_arm.pose.bones:
            if pb.name in hero_bnames:
                c = pb.constraints.new("COPY_TRANSFORMS"); c.target = hero_arm; c.subtarget = pb.name

        for mat in mod_mesh.data.materials:
            convert_material_cel_v4(mat, pid, allow_face_clean=False)

        snapshot_rig_roots(hero_arm)
        sampler = RigSampler(hero_arm, cam_cy)
        set_natural_bind_pose(hero_arm, target_actor, actions_map, mod_arm=mod_arm, hero_bnames=hero_bnames)
        sampler.sync_rest_pelvis_from_standing()
        cam = create_ortho_camera(mathutils.Vector((sampler.rest_pelvis_world.x, sampler.rest_pelvis_world.y, cam_cy)), span_m)

        actor_mesh = find_main_actor_mesh(target_actor)
        suppress_eye_submeshes_and_seal_sockets(actor_mesh, target_actor)
        for mat in actor_mesh.data.materials:
            convert_material_cel_v4(mat, target_actor)
        actor_parts = split_mesh_into_slots(actor_mesh, hero_arm, None)
        head_holdout = wrap_head_holdout(actor_parts["head"]["obj"] if "head" in actor_parts else None)
        for ap in actor_parts.values():
            bpy.data.objects.remove(ap["obj"], do_unlink=True)
        ground_holdout = create_ground_holdout(-0.02)
        part_objs = split_mesh_into_slots(mod_mesh, hero_arm, slot_kind)

        for o in bpy.data.objects:
            if o.type == "MESH":
                o.hide_render = True

        normal_crops = render_slots_for_pose(
            part_objs, list(part_objs.keys()), use_dirs, tt, hero_arm, cam,
            sampler.rest_pelvis_world, cam_cy, res_px, "", head_holdout=head_holdout, ground_holdout=ground_holdout,
        )
        if slot_kind == "outfit" and "outfit_hood" in normal_crops:
            min_hood_px = 28
            max_hood_px = max((int((entry[0][:, :, 3] > 0).sum()) for entry in normal_crops["outfit_hood"].values()), default=0)
            if max_hood_px < min_hood_px:
                normal_crops.pop("outfit_hood", None)
                if "outfit_hood" in part_objs:
                    bpy.data.objects.remove(part_objs["outfit_hood"]["obj"], do_unlink=True)
                    part_objs.pop("outfit_hood", None)

        # Bug 9 fix: bake poseOverrides for BOTH outfits AND all 10 modular hairs!
        pose_crops: dict[str, dict[str, dict[str, Any]]] = {}
        pose_verts_cache: dict[str, dict[str, list[mathutils.Vector]]] = {}
        pose_pelvis_cache: dict[str, mathutils.Vector] = {}
        if not is_bust:
            pose_specs = []
            if slot_kind == "hair":
                if "drill_noi_cong" in actions_map: pose_specs.append(("lotus", "drill_noi_cong", 0.0, ["hair_front", "hair_back"]))
                if "die" in actions_map: pose_specs.append(("prone", "die", 1.0, ["hair_front", "hair_back"]))
                if "skill_vd_lac_tinh" in actions_map: pose_specs.append(("inverted", "skill_vd_lac_tinh", 0.5, ["hair_front", "hair_back"]))
            else:
                if "drill_noi_cong" in actions_map: pose_specs.append(("lotus", "drill_noi_cong", 0.0, LOTUS_OVERRIDE_SLOTS))
                if "die" in actions_map: pose_specs.append(("prone", "die", 1.0, PRONE_OVERRIDE_SLOTS))
                if "skill_vd_lac_tinh" in actions_map: pose_specs.append(("inverted", "skill_vd_lac_tinh", 0.5, INVERTED_OVERRIDE_SLOTS))

            for ptag, cname, frac, pslots in pose_specs:
                act = actions_map[cname]
                bind_action(hero_arm, act)
                f0, f1 = float(act.frame_range[0]), float(act.frame_range[1])
                fr = f0 + frac * (f1 - f0)
                bpy.context.scene.frame_set(int(math.floor(fr)), subframe=fr - int(math.floor(fr)))
                bpy.context.view_layer.update()
                apply_gravity_drape(mod_arm, hero_bnames, is_prone=(ptag == "prone"), is_low_sit=(ptag == "lotus"))
                pose_pelvis_cache[ptag] = (hero_arm.matrix_world @ hero_arm.pose.bones["Bip001 Pelvis"].head).copy()
                pose_verts_cache[ptag] = {sn: capture_evaluated_verts(part_objs[sn]) for sn in pslots if sn in part_objs and sn in DEFORMABLE_SLOTS}
                pose_crops[ptag] = render_slots_for_pose(
                    part_objs, pslots, use_dirs, tt, hero_arm, cam,
                    sampler.rest_pelvis_world, cam_cy, res_px, f"{ptag}__", head_holdout=head_holdout, ground_holdout=ground_holdout,
                )

        tiles: list[dict[str, Any]] = []
        for sname, dmap in normal_crops.items():
            for dname, (crop_arr, *_) in dmap.items():
                tiles.append({"key": f"{sname}_{dname}", "rgba": crop_arr, "w": crop_arr.shape[1], "h": crop_arr.shape[0]})
        for ptag, p_dict in pose_crops.items():
            for sname, dmap in p_dict.items():
                for dname, (crop_arr, *_) in dmap.items():
                    tiles.append({"key": f"{ptag}__{sname}_{dname}", "rgba": crop_arr, "w": crop_arr.shape[1], "h": crop_arr.shape[0]})

        quantize_tiles_v4(tiles, max_colors=MAX_PALETTE_COLORS, preserve_outline_ink=False)
        t_by_key = {t["key"]: t["rgba"] for t in tiles}
        for sname, dmap in normal_crops.items():
            for dname, (arr, px0, py0, px1, py1) in list(dmap.items()):
                dmap[dname] = (t_by_key[f"{sname}_{dname}"], px0, py0, px1, py1)
        for ptag, p_dict in pose_crops.items():
            for sname, dmap in p_dict.items():
                for dname, (arr, px0, py0, px1, py1) in list(dmap.items()):
                    dmap[dname] = (t_by_key[f"{ptag}__{sname}_{dname}"], px0, py0, px1, py1)

        atlas_rgba, aw, ah, places = pack_tiles_pow2(tiles)
        sub_dir = "busts" if is_bust else "modular"
        atlas_rel = f"atlases/{sub_dir}/{pid}{'_bust' if is_bust else ''}.png"
        atlas_abs = os.path.join(OUT_DIR, atlas_rel)
        write_png_rgba(atlas_abs, atlas_rgba)
        atlas_bytes = os.path.getsize(atlas_abs)

        parts_meta = build_parts_dict(
            part_objs, normal_crops, pose_crops, places, aw, ah, use_dirs,
            sampler.rest_pelvis_world, cam_cy, res_px, span_m, pose_verts_cache, pose_pelvis_cache,
        )
        extra_replaces_by_outfit = {
            "outfit_bb033": ["thigh_L", "thigh_R"],
            "outfit_da002": ["thigh_L", "thigh_R"],
            "outfit_da011": ["thigh_L", "thigh_R"],
            "outfit_db016": ["thigh_L", "thigh_R"],
            "outfit_db018": ["skirt_back"],
        }
        # Bug 8 fix: exact non-empty slot intersection + full coverage overrides for long-robe outfits; suppress both hair slots for hair
        replaces_slots = (
            ["hair_back", "hair_front"]
            if slot_kind == "hair"
            else sorted(set(parts_meta.keys()) | set(extra_replaces_by_outfit.get(pid, ())))
        )

        part_rel = f"parts/{sub_dir}/{pid}.rig2d.json"
        doc: dict[str, Any] = {
            "schemaVersion": SCHEMA_VERSION, "id": pid, "kind": slot_kind, "gender": gender,
            "targetActor": target_actor, "replacesSlots": replaces_slots,
            "resPx": res_px, "spanM": span_m, "camCenterY": cam_cy, "dirs": use_dirs,
            "atlas": {"image": atlas_rel, "width": aw, "height": ah, "bytes": atlas_bytes},
            "parts": parts_meta,
        }
        write_compact_json(os.path.join(OUT_DIR, part_rel), doc)
        print(f"  [{'BUST' if is_bust else 'MOD'}] {pid}: {aw}x{ah} ({atlas_bytes//1024}KB PNG, slots={len(parts_meta)}) in {time.time()-t0:.1f}s")
        return doc

    def bake_weapon_part(wp_id: str) -> dict[str, Any]:
        t0 = time.time()
        clear_scene(RES_PX)
        bpy.ops.import_scene.gltf(filepath=src_ws3d_path("weapons", f"{wp_id}.glb"))
        remove_junk_objects()
        wp_obj = next(o for o in bpy.data.objects if o.type == "MESH")
        wp_obj.rotation_mode = "XYZ"
        for mat in wp_obj.data.materials:
            convert_material_cel_v4(mat, wp_id, allow_face_clean=False)

        # Derive exact local guard/tip endpoints for ALL 5 weapons (Bug 7)
        if wp_id == "wp3001a_saber":
            guard_local = mathutils.Vector(SABER_GUARD_LOCAL_BL)
            tip_local = mathutils.Vector(SABER_TIP_LOCAL_BL)
        elif wp_id == "wp2001a_sword":
            guard_local = mathutils.Vector((-0.085, 0.0, -0.065))
            tip_local = mathutils.Vector(WP_TIP_LOCAL_BL)
        else:
            pts = [wp_obj.matrix_world @ v.co for v in wp_obj.data.vertices]
            zs = [p.z for p in pts]
            z_min, z_max = min(zs), max(zs)
            span_z = max(0.05, z_max - z_min)
            tip_pts = [p for p in pts if p.z <= z_min + 0.06 * span_z]
            tip_local = sum(tip_pts, mathutils.Vector((0, 0, 0))) / max(1, len(tip_pts))
            if wp_id == "wp4002a_staff":
                top_pts = [p for p in pts if p.z >= z_max - 0.06 * span_z]
                guard_local = sum(top_pts, mathutils.Vector((0, 0, 0))) / max(1, len(top_pts))
            else:
                z_g = max(-0.06, z_min * 0.14)
                g_pts = [p for p in pts if abs(p.z - z_g) <= 0.08 * span_z]
                guard_local = sum(g_pts, mathutils.Vector((0, 0, 0))) / max(1, len(g_pts)) if g_pts else mathutils.Vector((-0.07, 0.0, z_g))

        origin = mathutils.Vector((0.0, 0.0, 0.0))
        cam = create_ortho_camera(origin, SPAN_M)
        tip_v = mathutils.Vector(WP_TIP_LOCAL_BL)

        crops: dict[str, tuple[np.ndarray, int, int, int, int]] = {}
        bind_bones: dict[str, list[float]] = {}
        blade_span_bind: dict[str, list[float]] = {}

        for dname in DIRS_8:
            yaw = DIR_YAW_RAD[dname]
            wp_obj.rotation_euler = (0.0, 0.0, yaw)
            bpy.context.view_layer.update()
            cropped = crop_tile(render_tile(RES_PX, is_weapon=True), RES_PX)
            if cropped is not None:
                crops[dname] = cropped
            rot_z = mathutils.Matrix.Rotation(yaw, 4, "Z")
            x1, y1, _ = project_pt(rot_z @ tip_v, origin)
            rot_wp = math.atan2(y1, x1) if math.hypot(x1, y1) > 1e-4 else (-math.pi * 0.5)
            bind_bones[dname] = [0.0, 0.0, q4(rot_wp), 1.0, 1.0]
            gx, gy, _ = project_pt(rot_z @ guard_local, origin)
            tx, ty, _ = project_pt(rot_z @ tip_local, origin)
            blade_span_bind[dname] = [q4(gx), q4(gy), q4(tx), q4(ty)]

        tiles = [{"key": dname, "rgba": arr, "w": arr.shape[1], "h": arr.shape[0]} for dname, (arr, *_) in crops.items()]
        quantize_tiles_v4(tiles, max_colors=MAX_PALETTE_COLORS, preserve_outline_ink=False)
        atlas_rgba, aw, ah, places = pack_tiles_pow2(tiles)
        atlas_rel = f"atlases/weapons/{wp_id}.png"
        atlas_abs = os.path.join(OUT_DIR, atlas_rel)
        write_png_rgba(atlas_abs, atlas_rgba)
        atlas_bytes = os.path.getsize(atlas_abs)

        angles_out: dict[str, Any] = {}
        for dname in DIRS_8:
            crop_entry = crops.get(dname)
            used_d = dname
            if crop_entry is None:
                for cand in DIRS_8:
                    if cand in crops:
                        crop_entry = crops[cand]; used_d = cand; break
            if crop_entry is None:
                continue
            _, px0, py0, px1, py1 = crop_entry
            ax0, ay0, ax1, ay1 = places[used_d]
            u0_w, v0_w, u1_w, v1_w = tile_uv_rect_q6(ax0, ay0, ax1, ay1, aw, ah)
            angles_out[dname] = {"uv": [u0_w, v0_w, u1_w, v1_w], "bindBounds": px_box_to_bind_bounds(px0, py0, px1, py1, RES_PX, SPAN_M)}

        doc: dict[str, Any] = {
            "schemaVersion": SCHEMA_VERSION, "id": wp_id, "kind": "weapon", "resPx": RES_PX, "spanM": SPAN_M, "dirs": DIRS_8,
            "atlas": {"image": atlas_rel, "width": aw, "height": ah, "bytes": atlas_bytes},
            "bindBones2d": bind_bones, "bladeSpanBind": blade_span_bind,
            "parts": {"weapon": {"bone": BONE_INDEX["weapon_R"], "kind": "rigid", "angles": angles_out}},
        }
        write_compact_json(os.path.join(OUT_DIR, f"parts/weapons/{wp_id}.rig2d.json"), doc)
        print(f"  [WEAPON] {wp_id}: {aw}x{ah} ({atlas_bytes//1024}KB PNG) in {time.time()-t0:.1f}s")
        return doc

    def bake_actor_sheet(aid: str, ainfo: dict[str, Any], actor_manifest: dict[str, Any]) -> dict[str, Any]:
        """Bake Whole-Body 8-dir sprite sheet (.sheet.json + <=2048px PNG pages) for NPC/Mob/Boss."""
        t0 = time.time()
        is_mob = aid.startswith(("mob_", "boss_"))
        hurt_driver_state["by_name"] = {}
        hurt_driver_state["constraints"] = []
        hurt_driver_state["acts"] = set()

        clear_scene(RES_PX)
        bpy.ops.import_scene.gltf(filepath=src_ws3d_path("actors", ainfo["file"]))
        remove_junk_objects()

        tt = bpy.data.objects.new("TurntableRoot", None)
        bpy.context.scene.collection.objects.link(tt); tt.rotation_mode = "XYZ"
        actor_root = bpy.data.objects["ActorRoot"]; actor_root.parent = tt; actor_root.matrix_parent_inverse.identity()
        arm = bpy.data.objects.get("Bip001") or next(o for o in bpy.data.objects if o.type == "ARMATURE")
        for o in bpy.data.objects:
            if o.type == "MESH":
                o.hide_render = False
                suppress_eye_submeshes_and_seal_sockets(o, aid)
                for mat in o.data.materials:
                    convert_material_cel_v4(mat, aid)

        actions_map: dict[str, Any] = {a.name: a for a in bpy.data.actions}
        if aid == "mob_moc_nhan_za001":
            clip_pairs = list_mob_clips(aid, "enemy_anim_moc_nhan_hurt.glb", actor_manifest)
            setup_moc_nhan_hurt_retarget(arm, tt, actor_root, os.path.join("actors", "anims", "enemy_anim_moc_nhan_hurt.glb"), actions_map)
        elif is_mob:
            clip_pairs = list_mob_clips(aid, "enemy_anim_colong_hurt.glb", actor_manifest)
            load_actions_from_pack(os.path.join("actors", "anims", "enemy_anim_colong_hurt.glb"), actions_map)
        else:
            clip_pairs = [(cid, src_ws3d_path("actors", ainfo["file"])) for cid in ("idle", "talk") if cid in actions_map]
            if aid in ORDINARY_CITIZEN_WALK_IDS:
                walk_actions: dict[str, Any] = {}
                walk_pack_rel = os.path.join("actors", "anims", "hero_anim_weapon_locomotion.glb")
                load_actions_from_pack(walk_pack_rel, walk_actions)
                if "walk_relaxed" in walk_actions:
                    actions_map["walk"] = walk_actions["walk_relaxed"]
                    clip_pairs.append(("walk", src_ws3d_path(walk_pack_rel)))

        snapshot_rig_roots(arm)
        sampler = RigSampler(arm, CAM_CENTER_Y)
        set_natural_bind_pose(arm, aid, actions_map)
        sampler.sync_rest_pelvis_from_standing()
        cam = create_ortho_camera(mathutils.Vector((sampler.rest_pelvis_world.x, sampler.rest_pelvis_world.y, CAM_CENTER_Y)), SPAN_M)
        ground_holdout = create_ground_holdout(-0.02)

        clips_meta: dict[str, dict[str, Any]] = {}
        frames_3d: list[list[list[int]]] = []
        raw_dir_entries: list[tuple[str, int, int, int, int] | None] = []
        tiles: list[dict[str, Any]] = []
        fps = STEPPED_FPS if is_mob else NPC_STEPPED_FPS

        for cid, pack_abs in clip_pairs:
            src_clip_name = "walk_relaxed" if (not is_mob and cid == "walk" and pack_abs.endswith("hero_anim_weapon_locomotion.glb")) else cid
            dur = glb_clip_duration_sec(pack_abs, src_clip_name)
            act = actions_map[cid]
            bind_action(arm, act)
            f_start, f_end = float(act.frame_range[0]), float(act.frame_range[1])
            is_citizen_walk = (not is_mob) and (cid == "walk")
            clip_fps = 8 if is_citizen_walk else fps
            loop = True if is_citizen_walk else is_repeating_clip_key(cid)
            if is_citizen_walk:
                n_frames = NPC_CLIP_FRAMES
                stepped_dur_ms = int(round((n_frames / clip_fps) * 1000))
            elif not is_mob:
                n_frames = NPC_CLIP_FRAMES
                stepped_dur_ms = int(round((n_frames / clip_fps) * 1000))
            elif loop:
                n_frames = max(4, int(round(dur * clip_fps)))
                stepped_dur_ms = int(round((n_frames / clip_fps) * 1000))
            else:
                n_frames = max(2, int(round(dur * clip_fps)) + 1)
                stepped_dur_ms = int(round((n_frames / clip_fps) * 1000))

            first_idx = len(frames_3d)
            clip_base_xy: mathutils.Vector | None = None
            is_lotus_clip = cid in ("rest", "drill_noi_cong")
            ground_holdout.hide_render = not is_lotus_clip

            for fi in range(n_frames):
                frac = (fi / n_frames) if (loop or not is_mob) else (fi / max(1, n_frames - 1))
                bl_frame = f_start + frac * (f_end - f_start)
                i_fr = int(math.floor(bl_frame))
                bpy.context.scene.frame_set(i_fr, subframe=bl_frame - i_fr)
                bpy.context.view_layer.update()
                if clip_base_xy is None:
                    pel_f0 = arm.matrix_world @ arm.pose.bones["Bip001 Pelvis"].head
                    clip_base_xy = mathutils.Vector((pel_f0.x, pel_f0.y, 0.0))
                pel_mm, hl_mm, hr_mm, tip_mm = sampler.sample_frame_3d_only(clip_base_xy)
                if is_citizen_walk:
                    pel_mm = [0, pel_mm[1], 0]
                frames_3d.append([pel_mm, hl_mm, hr_mm, tip_mm])

                for dname in DIRS_8:
                    tt.rotation_euler = (0.0, 0.0, DIR_YAW_RAD[dname])
                    bpy.context.view_layer.update()
                    pel = arm.matrix_world @ arm.pose.bones["Bip001 Pelvis"].head
                    dz = max(0.0, float(pel.z - sampler.rest_pelvis_world.z))
                    set_camera_target(cam, mathutils.Vector((pel.x, pel.y, CAM_CENTER_Y + dz)))
                    rendered = render_tile(RES_PX, is_weapon=False, is_whole_body=True)
                    cropped = crop_tile(rendered, RES_PX, margin_px=1)
                    if cropped is None:
                        raw_dir_entries.append(None)
                        continue
                    arr, px0, py0, px1, py1 = cropped
                    tkey = f"{cid}_{fi}_{dname}"
                    tiles.append({"key": tkey, "rgba": arr, "w": arr.shape[1], "h": arr.shape[0]})
                    raw_dir_entries.append((tkey, px0, py0, px1, py1))

            tt.rotation_euler = (0.0, 0.0, 0.0)
            clips_meta[cid] = {"fps": clip_fps, "loop": loop, "durationMs": stepped_dur_ms, "frameCount": n_frames, "firstFrameIdx": first_idx}

        # Quantize body cleanly first, then stamp crisp 1px #1b1613 outer contour around whole body
        quantize_tiles_v4(tiles, max_colors=MAX_PALETTE_COLORS - 1, preserve_outline_ink=False)
        for t in tiles:
            t["rgba"] = apply_outer_ink_outline_1px(t["rgba"])

        pages_imgs, places = pack_tiles_pages_pow2(tiles, pad=TILE_PAD_PX, max_dim=MAX_ATLAS_PAGE_PX)
        pages_meta: list[dict[str, Any]] = []
        total_png_b = 0
        for pidx, (atlas_rgba, aw, ah) in enumerate(pages_imgs):
            img_rel = f"atlases/sheets/{aid}_p{pidx}.png"
            img_abs = os.path.join(OUT_DIR, img_rel)
            write_png_rgba(img_abs, atlas_rgba)
            b = os.path.getsize(img_abs)
            total_png_b += b
            pages_meta.append({"image": img_rel, "width": aw, "height": ah, "bytes": b})

        frames_dir_out: list[list[float | int]] = []
        for entry in raw_dir_entries:
            if entry is None:
                frames_dir_out.append([0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.5, 0.0])
                continue
            tkey, px0, py0, px1, py1 = entry
            pidx, ax0, ay0, ax1, ay1 = places[tkey]
            aw, ah = pages_meta[pidx]["width"], pages_meta[pidx]["height"]
            x0 = (px0 / RES_PX - 0.5) * SPAN_M
            x1 = (px1 / RES_PX - 0.5) * SPAN_M
            y0 = CAM_CENTER_Y + (py0 / RES_PX - 0.5) * SPAN_M
            y1 = CAM_CENTER_Y + (py1 / RES_PX - 0.5) * SPAN_M
            wm = max(1e-4, x1 - x0); hm = max(1e-4, y1 - y0)
            anchor_x = -x0 / wm; anchor_y = -y0 / hm
            su0, sv0, su1, sv1 = tile_uv_rect_q6(ax0, ay0, ax1, ay1, aw, ah)
            frames_dir_out.append([
                pidx,
                su0, sv0, su1, sv1,
                q4(wm), q4(hm), q4(anchor_x), q4(anchor_y),
            ])

        sheet_doc: dict[str, Any] = {
            "schemaVersion": SCHEMA_VERSION, "id": aid, "kind": "sheet", "heightM": ainfo["heightM"],
            "resPx": RES_PX, "spanM": SPAN_M, "camCenterY": CAM_CENTER_Y, "camElevDeg": CAM_ELEV_DEG,
            "dirs": DIRS_8, "pages": pages_meta, "clips": clips_meta,
            "frames3d": frames_3d, "framesDir": frames_dir_out,
        }
        jbytes = write_compact_json(os.path.join(SHEETS_DIR, f"{aid}.sheet.json"), sheet_doc)
        print(f"  [SHEET] {aid}: {len(clips_meta)} clips, {len(frames_3d)}f, {len(pages_meta)}p ({total_png_b//1024}KB PNG, {jbytes//1024}KB JSON) in {time.time()-t0:.1f}s")
        return sheet_doc

    def bake_hero_clip_bank(bank_id: str, bspec: dict[str, Any], actor_manifest: dict[str, Any]) -> None:
        t0 = time.time()
        aid = bspec["actorId"]
        clear_scene(RES_PX)
        bpy.ops.import_scene.gltf(filepath=src_ws3d_path("actors", actor_manifest[aid]["file"]))
        remove_junk_objects()
        arm = bpy.data.objects.get("Bip001") or next(o for o in bpy.data.objects if o.type == "ARMATURE")
        actions_map: dict[str, Any] = {a.name: a for a in bpy.data.actions}
        for pname in bspec["extraPacks"]:
            load_actions_from_pack(os.path.join("actors", "anims", pname), actions_map, allow_override=(pname == "hero_anim_du_tien_dao.glb"))

        snapshot_rig_roots(arm)
        sampler = RigSampler(arm, CAM_CENTER_Y)
        set_natural_bind_pose(arm, aid, actions_map)
        sampler.sync_rest_pelvis_from_standing()
        sampler.compute_bind_bones_for_pose(DIRS_8, is_override_pose=False)
        sampler.compute_pose_bind_bones(actions_map, DIRS_8)

        clips_meta: list[dict[str, Any]] = []
        frames_3d: list[Any] = []; frames_dir: list[Any] = []
        for cid, pack_abs in bspec["clips"]:
            dur = glb_clip_duration_sec(pack_abs, cid)
            act = actions_map[cid]
            bind_action(arm, act)
            f_start, f_end = float(act.frame_range[0]), float(act.frame_range[1])
            loop = is_repeating_clip_key(cid)
            n_frames = max(4, int(round(dur * STEPPED_FPS))) if loop else max(2, int(round(dur * STEPPED_FPS)) + 1)
            stepped_dur_ms = int(round((n_frames / STEPPED_FPS) * 1000))
            first_idx = len(frames_3d)
            clip_base_xy: mathutils.Vector | None = None
            for fi in range(n_frames):
                frac = (fi / n_frames) if loop else (fi / max(1, n_frames - 1))
                bl_frame = f_start + frac * (f_end - f_start)
                i_fr = int(math.floor(bl_frame))
                bpy.context.scene.frame_set(i_fr, subframe=bl_frame - i_fr)
                bpy.context.view_layer.update()
                if clip_base_xy is None:
                    pel_f0 = arm.matrix_world @ arm.pose.bones["Bip001 Pelvis"].head
                    clip_base_xy = mathutils.Vector((pel_f0.x, pel_f0.y, 0.0))
                f3d, fdirs = sampler.compute_frame_3d_and_dirs(clip_base_xy, clip_id=cid)
                frames_3d.append(f3d); frames_dir.extend(fdirs)
            clips_meta.append({"id": cid, "loop": loop, "frameCount": n_frames, "durationMs": stepped_dur_ms, "firstFrameIdx": first_idx})

        out_bin = os.path.join(BANKS_DIR, f"{bank_id}.rig2d.bin")
        bbytes = write_bank_binary(out_bin, clips_meta, frames_3d, frames_dir)
        print(f"  [BANK] {bank_id}: {len(clips_meta)} clips, {len(frames_3d)}f ({bbytes//1024}KB) in {time.time()-t0:.1f}s")

    actor_manifest = load_actor_manifest()
    modular_manifest = load_modular_manifest()
    mod_by_id = {m["id"]: m for m in modular_manifest}
    bank_specs = build_hero_bank_specs(actor_manifest)

    tasks: list[tuple[str, Any]] = []
    if args.stage1:
        tasks = [
            ("actor", "vo_mon_nam_ba026"), ("actor", "vo_mon_nu_dd001"),
            ("modular", "outfit_da004"), ("modular", "outfit_ba020"), ("modular", "outfit_da001"),
            ("modular", "hair_da004"), ("modular", "hair_ba007"),
            ("weapon", "wp2001a_sword"), ("weapon", "wp_flute"),
            ("sheet", "mob_moc_nhan_za001"), ("sheet", "boss_tam_ma_tong_su"), ("sheet", "npc_truong_thon_bb018"),
            ("bust_actor", "vo_mon_nam_ba026"), ("bust_actor", "vo_mon_nu_dd001"),
            ("bust_mod", "hair_da004"), ("bust_mod", "outfit_da004"),
            ("bust_mod", "hair_ba007"), ("bust_mod", "outfit_ba020"),
            ("bank", "hero_male"), ("bank", "hero_female"),
        ]
    else:
        for aid in HERO_ACTOR_IDS:
            tasks.append(("actor", aid))
        for aid in actor_manifest:
            if aid not in HERO_ACTOR_IDS:
                tasks.append(("sheet", aid))
        for m in modular_manifest:
            tasks.append(("modular", m["id"]))
        for wid in WEAPON_IDS:
            tasks.append(("weapon", wid))
        for aid in HERO_ACTOR_IDS:
            tasks.append(("bust_actor", aid))
        for m in modular_manifest:
            if m["slot"] == "hair" or m["id"] in ACTIVE_ORIGIN_OUTFIT_IDS:
                tasks.append(("bust_mod", m["id"]))
        for bid in bank_specs:
            tasks.append(("bank", bid))

    if getattr(args, "only_id", ""):
        allow = {s.strip() for s in args.only_id.split(",") if s.strip()}
        tasks = [t for t in tasks if t[1] in allow]

    # Sort heaviest items first (mobs, boss, banks) for balanced parallel round-robin load across workers
    cost_weight = {"sheet": 2, "bank": 1, "actor": 3, "modular": 4, "bust_actor": 5, "bust_mod": 6, "weapon": 7}
    tasks_sorted = sorted(tasks, key=lambda t: (0 if t[1].startswith(("mob_", "boss_")) else cost_weight.get(t[0], 9), t[1]))
    my_tasks = [t for idx, t in enumerate(tasks_sorted) if idx % args.num_workers == args.worker]
    print(f"[Worker {args.worker}/{args.num_workers}] Executing {len(my_tasks)}/{len(tasks_sorted)} tasks...")

    def already_baked(kind: str, item_id: str) -> bool:
        if not getattr(args, "skip_existing", False):
            return False
        if kind == "actor":
            p = os.path.join(PARTS_DIR, "actors", f"{item_id}.rig2d.json")
        elif kind == "sheet":
            p = os.path.join(SHEETS_DIR, f"{item_id}.sheet.json")
        elif kind == "modular":
            p = os.path.join(PARTS_DIR, "modular", f"{item_id}.rig2d.json")
        elif kind == "weapon":
            p = os.path.join(PARTS_DIR, "weapons", f"{item_id}.rig2d.json")
        elif kind in ("bust_actor", "bust_mod"):
            p = os.path.join(PARTS_DIR, "busts", f"{item_id}.rig2d.json")
        elif kind == "bank":
            return False
        else:
            return False
        if not os.path.isfile(p) or kind in ("bust_actor", "bust_mod"):
            return False
        try:
            with open(p, "r", encoding="utf-8") as f:
                doc = json.load(f)
                return doc.get("schemaVersion") == SCHEMA_VERSION and doc.get("resPx") == RES_PX
        except Exception:
            return False

    for kind, item_id in my_tasks:
        if already_baked(kind, item_id):
            print(f"  [SKIP] {kind}:{item_id}")
            continue
        if kind == "actor": bake_hero_part(item_id, actor_manifest[item_id], False)
        elif kind == "sheet": bake_actor_sheet(item_id, actor_manifest[item_id], actor_manifest)
        elif kind == "modular": bake_modular_part(mod_by_id[item_id], actor_manifest, False)
        elif kind == "weapon": bake_weapon_part(item_id)
        elif kind == "bust_actor": bake_hero_part(item_id, actor_manifest[item_id], True)
        elif kind == "bust_mod": bake_modular_part(mod_by_id[item_id], actor_manifest, True)
        elif kind == "bank": bake_hero_clip_bank(item_id, bank_specs[item_id], actor_manifest)

    try:
        if os.path.exists(tmp_render_path):
            os.remove(tmp_render_path)
        os.rmdir(tmp_dir)
    except OSError:
        pass
    print(f"[Worker {args.worker}] Done in {time.time() - t_start:.1f}s")


def clean_obsolete_v3_files() -> None:
    """Remove stale rig2d artifacts (v3 files, old 304px/384px atlases, extra sheet pages) before full re-bake."""
    removed = 0
    for sub in (PARTS_DIR, SHEETS_DIR, BANKS_DIR, ATLASES_DIR):
        if not os.path.isdir(sub):
            continue
        for root_d, _dirs, files in os.walk(sub):
            for fn in files:
                os.remove(os.path.join(root_d, fn))
                removed += 1
    print(f"[Clean rig2d] Removed {removed} stale output files before clean re-bake")


def finalize_manifest(stage1_only: bool = False) -> None:
    actor_manifest = load_actor_manifest()
    modular_manifest = load_modular_manifest()
    bank_specs = build_hero_bank_specs(actor_manifest)

    actors_idx: dict[str, Any] = {}
    for aid in actor_manifest:
        if aid in HERO_ACTOR_IDS:
            pabs = os.path.join(PARTS_DIR, "actors", f"{aid}.rig2d.json")
            if not os.path.isfile(pabs):
                if stage1_only: continue
                raise FileNotFoundError(f"Missing hero part: {pabs}")
            with open(pabs, "r", encoding="utf-8") as f: doc = json.load(f)
            if stage1_only and (doc.get("schemaVersion") != SCHEMA_VERSION or int(doc.get("resPx", 0)) != RES_PX): continue
            actors_idx[aid] = {"kind": "actor", "part": f"parts/actors/{aid}.rig2d.json", "bank": doc["bank"], "heightM": doc["heightM"]}
        else:
            sabs = os.path.join(SHEETS_DIR, f"{aid}.sheet.json")
            if not os.path.isfile(sabs):
                if stage1_only: continue
                raise FileNotFoundError(f"Missing actor sheet: {sabs}")
            with open(sabs, "r", encoding="utf-8") as f: sdoc = json.load(f)
            if stage1_only and (sdoc.get("schemaVersion") != SCHEMA_VERSION or int(sdoc.get("resPx", 0)) != RES_PX): continue
            actors_idx[aid] = {"kind": "sheet", "sheet": f"sheets/{aid}.sheet.json", "heightM": sdoc["heightM"]}

    modular_idx: dict[str, Any] = {}
    for m in modular_manifest:
        pid = m["id"]; pabs = os.path.join(PARTS_DIR, "modular", f"{pid}.rig2d.json")
        if not os.path.isfile(pabs):
            if stage1_only: continue
            raise FileNotFoundError(f"Missing modular part: {pabs}")
        with open(pabs, "r", encoding="utf-8") as f: pdoc = json.load(f)
        if stage1_only and (pdoc.get("schemaVersion") != SCHEMA_VERSION or int(pdoc.get("resPx", 0)) != RES_PX): continue
        modular_idx[pid] = {"part": f"parts/modular/{pid}.rig2d.json", "slot": m["slot"], "gender": m["gender"]}

    weapons_idx: dict[str, Any] = {}
    for wid in WEAPON_IDS:
        pabs = os.path.join(PARTS_DIR, "weapons", f"{wid}.rig2d.json")
        if not os.path.isfile(pabs):
            if stage1_only: continue
            raise FileNotFoundError(f"Missing weapon part: {pabs}")
        with open(pabs, "r", encoding="utf-8") as f: wdoc = json.load(f)
        if stage1_only and (wdoc.get("schemaVersion") != SCHEMA_VERSION or int(wdoc.get("resPx", 0)) != RES_PX): continue
        weapons_idx[wid] = {"part": f"parts/weapons/{wid}.rig2d.json"}

    busts_idx: dict[str, Any] = {}
    if os.path.isdir(os.path.join(PARTS_DIR, "busts")):
        for fn in sorted(os.listdir(os.path.join(PARTS_DIR, "busts"))):
            if not fn.endswith(".rig2d.json"): continue
            bid = fn[: -len(".rig2d.json")]
            with open(os.path.join(PARTS_DIR, "busts", fn), "r", encoding="utf-8") as f: doc = json.load(f)
            if stage1_only and doc.get("schemaVersion") != SCHEMA_VERSION: continue
            if int(doc.get("resPx", 0)) != BUST_RES_PX:
                if stage1_only: continue
                raise RuntimeError(f"Stale bust resPx={doc.get('resPx')} on {bid}")
            busts_idx[bid] = {"part": f"parts/busts/{fn}", "kind": doc["kind"], "resPx": doc["resPx"]}

    clip_sets: dict[str, list[str]] = {
        "hero": [cid for cid, _ in bank_specs["hero_male"]["clips"]],
        "mob_za001": [cid for cid, _ in list_mob_clips("mob_moc_nhan_za001", "enemy_anim_moc_nhan_hurt.glb", actor_manifest)],
        "mob_colong": [cid for cid, _ in list_mob_clips("mob_son_tac_bc003", "enemy_anim_colong_hurt.glb", actor_manifest)],
        "npc": ["idle", "talk"],
    }

    banks_idx: dict[str, Any] = {}
    for bid, bspec in bank_specs.items():
        babs = os.path.join(BANKS_DIR, f"{bid}.rig2d.bin")
        if not os.path.isfile(babs):
            if stage1_only: continue
            raise FileNotFoundError(f"Missing binary bank: {babs}")
        hdr = read_bank_binary_header(babs)
        banks_idx[bid] = {
            "file": f"banks/{bid}.rig2d.bin", "bytes": hdr["bytes"],
            "frameCount": hdr["totalFrames"], "clipCount": hdr["clipCount"], "clipSet": bspec["clipSet"],
        }

    manifest = {
        "schemaVersion": SCHEMA_VERSION, "spanM": SPAN_M, "resPx": RES_PX,
        "worldSpanM": SPAN_M, "frameSize": RES_PX,
        "bustResPx": BUST_RES_PX, "bustSpanM": BUST_SPAN_M, "bustCamCenterY": BUST_CAM_CENTER_Y,
        "camCenterY": CAM_CENTER_Y, "camElevDeg": CAM_ELEV_DEG, "steppedFps": STEPPED_FPS,
        "dirs": DIRS_8, "bones": BONES, "boneParents": BONE_PARENTS, "slots": SLOTS,
        "clipSets": clip_sets, "banks": banks_idx, "actors": actors_idx,
        "modular": modular_idx, "weapons": weapons_idx, "busts": busts_idx,
    }
    mbytes = write_compact_json(os.path.join(OUT_DIR, "manifest.json"), manifest)
    print(f"[Manifest] Wrote v4 manifest.json ({mbytes} bytes / {mbytes/1024:.2f} KB)")


def audit_rig2d_v4(stage1_only: bool = False) -> None:
    mpath = os.path.join(OUT_DIR, "manifest.json")
    with open(mpath, "r", encoding="utf-8") as f:
        manifest = json.load(f)
    mbytes = os.path.getsize(mpath)
    assert manifest["schemaVersion"] == SCHEMA_VERSION
    assert manifest["resPx"] == RES_PX and manifest["bustResPx"] == BUST_RES_PX
    assert manifest["bustSpanM"] == BUST_SPAN_M and manifest["bustCamCenterY"] == BUST_CAM_CENTER_Y
    assert manifest["dirs"] == DIRS_8 and len(manifest["bones"]) == 21 and len(manifest["slots"]) == 22
    assert mbytes < 15 * 1024, f"manifest.json exceeds 15KB budget: {mbytes}"

    if not stage1_only:
        assert len(manifest["actors"]) == 39, f"Expected 39 actors, got {len(manifest['actors'])}"
        assert sum(1 for a in manifest["actors"].values() if a["kind"] == "actor") == 2
        assert sum(1 for a in manifest["actors"].values() if a["kind"] == "sheet") == 37
        assert len(manifest["modular"]) == 28
        assert len(manifest["weapons"]) == len(WEAPON_IDS)
        assert len(manifest["busts"]) == 22
        assert len(manifest["banks"]) == 2

    total_png_bytes = 0
    total_sheet_png_bytes = 0
    total_json_bytes = mbytes
    total_bin_bytes = 0

    def check_png(rel_img: str, label: str, expected_w: int | None = None, expected_h: int | None = None) -> int:
        p = os.path.join(OUT_DIR, rel_img)
        arr = read_png_rgba_top_down(p)
        h, w, _ = arr.shape
        assert w <= MAX_ATLAS_PAGE_PX and h <= MAX_ATLAS_PAGE_PX, f"{label} exceeds {MAX_ATLAS_PAGE_PX}px: {w}x{h}"
        if expected_w is not None: assert w == expected_w
        if expected_h is not None: assert h == expected_h
        a = arr[:, :, 3]
        assert np.all((a == 0) | (a == 255)), f"{label} non-binary alpha"
        vis = arr[a == 255][:, :3]
        assert len(vis) > 0, f"{label} empty atlas"
        assert not np.any((vis[:, 0] == 0) & (vis[:, 1] == 0) & (vis[:, 2] == 0)), f"{label} pure black pixel"
        packed = (vis[:, 0].astype(np.uint32) << 16) | (vis[:, 1].astype(np.uint32) << 8) | vis[:, 2].astype(np.uint32)
        ucols = int(np.unique(packed).size)
        assert ucols <= MAX_PALETTE_COLORS, f"{label} palette count {ucols} > {MAX_PALETTE_COLORS}"
        return os.path.getsize(p)

    def check_rigid_bounds_clean(pid: str, pdoc: dict[str, Any]) -> None:
        for sname, part in pdoc["parts"].items():
            if part["kind"] != "rigid": continue
            for d, aent in part["angles"].items():
                x0, y0, x1, y1 = aent["bindBounds"]
                w_m, h_m = x1 - x0, y1 - y0
                if max(w_m, h_m) >= 1.15:
                    raise AssertionError(f"Corrupted rigid slot >=1.15m: {pid}.{sname}[{d}] = {w_m:.2f}x{h_m:.2f}m")

    for aid, meta in manifest["actors"].items():
        if meta["kind"] == "actor":
            pabs = os.path.join(OUT_DIR, meta["part"])
            total_json_bytes += os.path.getsize(pabs)
            with open(pabs, "r", encoding="utf-8") as f: pdoc = json.load(f)
            assert pdoc["schemaVersion"] == SCHEMA_VERSION and pdoc["resPx"] == RES_PX
            check_rigid_bounds_clean(aid, pdoc)
            total_png_bytes += check_png(pdoc["atlas"]["image"], f"actors/{aid}", pdoc["atlas"]["width"], pdoc["atlas"]["height"])
        else:
            sabs = os.path.join(OUT_DIR, meta["sheet"])
            total_json_bytes += os.path.getsize(sabs)
            if stage1_only and aid not in ("mob_moc_nhan_za001", "boss_tam_ma_tong_su", "npc_truong_thon_bb018"):
                continue
            with open(sabs, "r", encoding="utf-8") as f: sdoc = json.load(f)
            assert sdoc["schemaVersion"] == SCHEMA_VERSION and sdoc["resPx"] == RES_PX
            assert len(sdoc["framesDir"]) == len(sdoc["frames3d"]) * 8
            for page in sdoc["pages"]:
                b = check_png(page["image"], f"sheets/{aid}", page["width"], page["height"])
                total_png_bytes += b; total_sheet_png_bytes += b
            if aid == "mob_moc_nhan_za001":
                for cname, cmeta in sdoc["clips"].items():
                    if cname.startswith("hurt_colong_"):
                        min_hm = 0.85 if cname == "hurt_colong_b1" else 1.10
                        f0 = cmeta["firstFrameIdx"]
                        for fi in range(cmeta["frameCount"]):
                            for d in range(8):
                                hm = sdoc["framesDir"][(f0 + fi) * 8 + d][6]
                                assert hm >= min_hm, f"mob_moc_nhan_za001 collapsed in {cname} f{fi} d{d}: hM={hm}"

    for pid, meta in manifest["modular"].items():
        if stage1_only and pid not in ("outfit_da004", "outfit_ba020", "outfit_da001", "hair_da004", "hair_ba007"):
            continue
        pabs = os.path.join(OUT_DIR, meta["part"])
        total_json_bytes += os.path.getsize(pabs)
        with open(pabs, "r", encoding="utf-8") as f: pdoc = json.load(f)
        assert pdoc["schemaVersion"] == SCHEMA_VERSION and pdoc["resPx"] == RES_PX
        check_rigid_bounds_clean(pid, pdoc)
        if meta["slot"] == "outfit":
            assert "head" not in pdoc["parts"], f"{pid} outfit overwrote head"
            assert "hair_back" not in pdoc["parts"], f"{pid} outfit leaked hair_back"
            assert set(pdoc["parts"].keys()).issubset(set(pdoc["replacesSlots"])), f"{pid} replacesSlots mismatch"
        else:
            for sname, part in pdoc["parts"].items():
                po = part.get("poseOverrides", {})
                assert all(k in po for k in ("lotus", "prone", "inverted")), f"Hair {pid}.{sname} missing poseOverrides"
        total_png_bytes += check_png(pdoc["atlas"]["image"], f"modular/{pid}", pdoc["atlas"]["width"], pdoc["atlas"]["height"])

    for wid, meta in manifest["weapons"].items():
        if stage1_only and wid not in ("wp2001a_sword", "wp_flute"):
            continue
        pabs = os.path.join(OUT_DIR, meta["part"])
        total_json_bytes += os.path.getsize(pabs)
        with open(pabs, "r", encoding="utf-8") as f: pdoc = json.load(f)
        assert pdoc["schemaVersion"] == SCHEMA_VERSION and pdoc["resPx"] == RES_PX
        assert len(pdoc.get("bladeSpanBind", {})) == 8, f"{wid} missing 8-dir bladeSpanBind"
        assert len(pdoc["parts"]["weapon"]["angles"]) == 8, f"{wid} missing angles"
        total_png_bytes += check_png(pdoc["atlas"]["image"], f"weapons/{wid}", pdoc["atlas"]["width"], pdoc["atlas"]["height"])

    for bid, meta in manifest["busts"].items():
        if stage1_only and bid not in ("vo_mon_nam_ba026", "vo_mon_nu_dd001", "outfit_da004", "outfit_ba020", "hair_da004", "hair_ba007"):
            continue
        pabs = os.path.join(OUT_DIR, meta["part"])
        total_json_bytes += os.path.getsize(pabs)
        with open(pabs, "r", encoding="utf-8") as f: pdoc = json.load(f)
        assert pdoc["schemaVersion"] == SCHEMA_VERSION and pdoc["resPx"] == BUST_RES_PX
        assert pdoc["spanM"] == BUST_SPAN_M and pdoc["camCenterY"] == BUST_CAM_CENTER_Y
        total_png_bytes += check_png(pdoc["atlas"]["image"], f"busts/{bid}", pdoc["atlas"]["width"], pdoc["atlas"]["height"])

    for bid, bmeta in manifest["banks"].items():
        babs = os.path.join(OUT_DIR, bmeta["file"])
        hdr = read_bank_binary_header(babs)
        total_bin_bytes += hdr["bytes"]
        expected_clips = set(manifest["clipSets"][bmeta["clipSet"]])
        assert set(hdr["clips"].keys()) == expected_clips
        pflags = hdr["poseFlags"]
        for cid, cm in hdr["clips"].items():
            assert cm["loop"] == is_repeating_clip_key(cid)
            f0, fc = cm["firstFrameIdx"], cm["frameCount"]
            clip_pfs = pflags[f0 : f0 + fc]
            if cid.startswith(("skill_tl_van_phat_leap", "attack_nm_phach_tuyet_")):
                assert all((pf & POSE_FLAG_PRONE) == 0 for pf in clip_pfs), f"False PRONE on {bid}.{cid}"
            if cid == "die":
                assert all((pf & POSE_FLAG_LOTUS) == 0 for pf in clip_pfs), f"False LOTUS on {bid}.die"
            if cid in ("rest", "drill_noi_cong"):
                assert all((pf & POSE_FLAG_LOTUS) != 0 for pf in clip_pfs), f"Missing LOTUS flag on {bid}.{cid}"

    print(
        f"[AUDIT PASS v4] manifest={mbytes/1024:.2f}KB | JSON={total_json_bytes/1024/1024:.2f}MB | "
        f"PNG={total_png_bytes/1024/1024:.2f}MB (sheets={total_sheet_png_bytes/1024/1024:.2f}MB) | "
        f"BIN={total_bin_bytes/1024/1024:.2f}MB | TOTAL={(total_json_bytes+total_png_bytes+total_bin_bytes)/1024/1024:.2f}MB"
    )


def render_rig2d_pose_image(
    actor_id: str, clip_id: str, dir_name: str, frame_idx: int | float,
    hair_id: str | None = None, outfit_id: str | None = None, weapon_r_id: str | None = None,
    use_bust: bool = False, weapon_l_id: str | None = None,
) -> np.ndarray:
    """Software compositor for v4 proof contact sheets (supports kind:actor, kind:sheet, and 176px busts)."""
    with open(os.path.join(OUT_DIR, "manifest.json"), "r", encoding="utf-8") as f:
        manifest = json.load(f)

    def load_img_bu(rel: str) -> np.ndarray:
        return np.ascontiguousarray(read_png_rgba_top_down(os.path.join(OUT_DIR, rel))[::-1])

    actor_meta = manifest["actors"][actor_id]
    if actor_meta["kind"] == "sheet" and not use_bust:
        with open(os.path.join(OUT_DIR, actor_meta["sheet"]), "r", encoding="utf-8") as f:
            sdoc = json.load(f)
        cm = sdoc["clips"][clip_id]
        fcnt, fidx = cm["frameCount"], cm["firstFrameIdx"]
        fi = int(round(frame_idx * (fcnt - 1))) if isinstance(frame_idx, float) and 0.0 <= frame_idx <= 1.0 else int(frame_idx)
        fi = max(0, min(fcnt - 1, fi))
        entry = sdoc["framesDir"][(fidx + fi) * 8 + DIR_INDEX[dir_name]]
        pidx, u0, v0, u1, v1, wm, hm, ax, ay = entry
        tex = load_img_bu(sdoc["pages"][pidx]["image"])
        res_px = int(sdoc["resPx"]); span_m = float(sdoc["spanM"]); cam_cy = float(sdoc["camCenterY"])
        canvas = np.zeros((res_px, res_px, 4), dtype=np.uint8)
        th, tw, _ = tex.shape
        tx0, tx1 = int(round(u0 * tw)), int(round(u1 * tw))
        ty0, ty1 = int(round(v0 * th)), int(round(v1 * th))
        tile = tex[ty0:ty1, tx0:tx1]
        x0_m = -ax * wm; y0_m = -ay * hm - cam_cy
        px0 = int(round((x0_m / span_m + 0.5) * res_px))
        py0 = int(round((y0_m / span_m + 0.5) * res_px))
        sh, sw, _ = tile.shape
        dx0 = max(0, px0); dy0 = max(0, py0)
        dx1 = min(res_px, px0 + sw); dy1 = min(res_px, py0 + sh)
        if dx1 > dx0 and dy1 > dy0:
            canvas[dy0:dy1, dx0:dx1] = tile[dy0 - py0 : dy1 - py0, dx0 - px0 : dx1 - px0]
        return np.ascontiguousarray(canvas[::-1])

    def load_part(rel: str) -> tuple[dict[str, Any], np.ndarray]:
        with open(os.path.join(OUT_DIR, rel), "r", encoding="utf-8") as f: doc = json.load(f)
        return doc, load_img_bu(doc["atlas"]["image"])

    actor_rel = manifest["busts"][actor_id]["part"] if use_bust else actor_meta["part"]
    actor_doc, actor_tex = load_part(actor_rel)
    res_px = int(actor_doc["resPx"])
    span_m = float(actor_doc.get("spanM", manifest["spanM"]))
    cam_cy_part = float(actor_doc.get("camCenterY", manifest["camCenterY"]))
    cam_cy_bank = float(manifest["camCenterY"])
    bust_y_shift = cam_cy_part - cam_cy_bank

    with open(os.path.join(OUT_DIR, manifest["banks"][actor_doc["bank"]]["file"]), "rb") as bf:
        bdata = bf.read()
    _, _, dcnt, bcnt, scnt, _, ccnt, _, foff, fdoff = struct.unpack("<4sHBBBBHIII", bdata[:24])
    pos = 24; clips = {}
    for _ in range(ccnt):
        ilen = bdata[pos]; pos += 1
        cid = bdata[pos : pos + ilen].decode("ascii"); pos += ilen
        _, _, fcnt, _, fidx = struct.unpack("<BBHII", bdata[pos : pos + 12]); pos += 12
        clips[cid] = (fcnt, fidx)
    fcnt, fidx = clips[clip_id]
    fi = int(round(frame_idx * (fcnt - 1))) if isinstance(frame_idx, float) and 0.0 <= frame_idx <= 1.0 else int(frame_idx)
    fi = max(0, min(fcnt - 1, fi))
    pose_flags = bdata[foff + (fidx + fi) * 26 + 24]
    fd_off = fdoff + ((fidx + fi) * dcnt + DIR_INDEX[dir_name]) * (bcnt * 8 + scnt)

    bone_mats: list[np.ndarray] = []; bone_dirs: list[str] = []
    for bi in range(bcnt):
        xm, ym, rs15, sxp, bdi = struct.unpack_from("<3hBB", bdata, fd_off + bi * 8)
        x, y, rot, sx = xm * 0.0001, ym * 0.0001, rs15 * (math.pi / 32767.0), sxp * 0.01
        c, s = math.cos(rot), math.sin(rot)
        bone_mats.append(np.array([[c * sx, -s, x], [s * sx, c, y], [0.0, 0.0, 1.0]], dtype=np.float32))
        bone_dirs.append(DIRS_8[bdi])
    slot_order = list(struct.unpack_from(f"<{scnt}B", bdata, fd_off + bcnt * 8))

    def inv_binds(table: dict[str, Any]) -> dict[str, list[np.ndarray]]:
        out = {}
        for d, entries in table.items():
            lst = []
            for bx, by, brot, bsx, bsy in entries:
                c, s = math.cos(brot), math.sin(brot)
                lst.append(np.linalg.inv(np.array([[c * bsx, -s * bsy, bx], [s * bsx, c * bsy, by], [0.0, 0.0, 1.0]], dtype=np.float32)))
            out[d] = lst
        return out

    inv_normal = inv_binds(actor_doc["bindBones2d"])
    inv_poses = {k: inv_binds(v) for k, v in actor_doc.get("poseBindBones2d", {}).items()}
    active_slots: dict[str, tuple[dict[str, Any], np.ndarray]] = {sn: (part, actor_tex) for sn, part in actor_doc["parts"].items()}
    for mid in (outfit_id, hair_id):
        if not mid or mid == "default": continue
        mrel = manifest["busts"][mid]["part"] if (use_bust and mid in manifest["busts"]) else manifest["modular"][mid]["part"]
        mdoc, mtex = load_part(mrel)
        for rs in mdoc.get("replacesSlots", []): active_slots.pop(rs, None)
        for sn, part in mdoc["parts"].items(): active_slots[sn] = (part, mtex)
    if weapon_r_id and not use_bust:
        wdoc, wtex = load_part(manifest["weapons"][weapon_r_id]["part"])
        winv = inv_binds({d: [b] for d, b in wdoc["bindBones2d"].items()})
        active_slots["weapon_R"] = (wdoc["parts"]["weapon"], wtex)
    else:
        winv = None
    if weapon_l_id and not use_bust:
        wdoc_l, wtex_l = load_part(manifest["weapons"][weapon_l_id]["part"])
        winv_l = inv_binds({d: [b] for d, b in wdoc_l["bindBones2d"].items()})
        l_part = dict(wdoc_l["parts"]["weapon"])
        l_part["bone"] = BONE_INDEX["weapon_L"]
        active_slots["weapon_L"] = (l_part, wtex_l)
    else:
        winv_l = None

    canvas = np.zeros((res_px, res_px, 4), dtype=np.uint8)

    def raster_tri(p0: tuple[float, float, float, float], p1: tuple[float, float, float, float], p2: tuple[float, float, float, float], tex: np.ndarray) -> None:
        def to_px(x: float, y: float) -> tuple[float, float]:
            return (x / span_m + 0.5) * res_px, ((y - bust_y_shift) / span_m + 0.5) * res_px
        x0, y0 = to_px(p0[0], p0[1]); x1, y1 = to_px(p1[0], p1[1]); x2, y2 = to_px(p2[0], p2[1])
        xmin = max(0, int(math.floor(min(x0, x1, x2)))); xmax = min(res_px - 1, int(math.ceil(max(x0, x1, x2))))
        ymin = max(0, int(math.floor(min(y0, y1, y2)))); ymax = min(res_px - 1, int(math.ceil(max(y0, y1, y2))))
        area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)
        if abs(area) < 1e-6: return
        inv_a = 1.0 / area; th, tw, _ = tex.shape
        for py in range(ymin, ymax + 1):
            cy = py + 0.5
            for px in range(xmin, xmax + 1):
                cx = px + 0.5
                w0 = ((x1 - cx) * (y2 - cy) - (y1 - cy) * (x2 - cx)) * inv_a
                w1 = ((x2 - cx) * (y0 - cy) - (y2 - cy) * (x0 - cx)) * inv_a
                w2 = 1.0 - w0 - w1
                if w0 >= -1e-4 and w1 >= -1e-4 and w2 >= -1e-4:
                    u = w0 * p0[2] + w1 * p1[2] + w2 * p2[2]
                    v = w0 * p0[3] + w1 * p1[3] + w2 * p2[3]
                    col = tex[max(0, min(th - 1, int(math.floor(v * th)))), max(0, min(tw - 1, int(math.floor(u * tw))))]
                    if col[3] >= 128: canvas[py, px] = col

    for si in slot_order:
        sname = SLOTS[si]; entry = active_slots.get(sname)
        if entry is None: continue
        part, tex = entry; bidx = part["bone"]
        angle_dir = bone_dirs[bidx] if bidx < len(bone_dirs) else dir_name
        pover = part.get("poseOverrides", {}); pose_key = None
        if (pose_flags & POSE_FLAG_PRONE) and angle_dir in pover.get("prone", {}): pose_key = "prone"
        elif (pose_flags & POSE_FLAG_LOTUS) and angle_dir in pover.get("lotus", {}): pose_key = "lotus"
        elif (pose_flags & POSE_FLAG_INVERTED) and angle_dir in pover.get("inverted", {}): pose_key = "inverted"
        angle_data = pover[pose_key][angle_dir] if pose_key else part["angles"].get(angle_dir)
        if angle_data is None: continue
        if sname == "weapon_R" and winv is not None: inv_table = {bi: winv[angle_dir][0] for bi in range(bcnt)}
        elif sname == "weapon_L" and winv_l is not None: inv_table = {bi: winv_l[angle_dir][0] for bi in range(bcnt)}
        elif pose_key and pose_key in inv_poses: inv_table = inv_poses[pose_key][angle_dir]
        else: inv_table = inv_normal[angle_dir]

        if part["kind"] == "mesh" and "verts" in angle_data:
            tverts = list(angle_data["verts"])
            for vi, wlist in enumerate(angle_data["weights"]):
                px_sum = py_sum = w_sum = 0.0
                bx, by, u, v = angle_data["verts"][vi]
                for wb, w in wlist:
                    wb_dir = bone_dirs[wb] if wb < len(bone_dirs) else angle_dir
                    wb_inv = inv_poses[pose_key][wb_dir][wb] if (pose_key and pose_key in inv_poses) else inv_normal[wb_dir][wb]
                    dm = bone_mats[wb] @ wb_inv
                    px_sum += w * (dm[0, 0] * bx + dm[0, 1] * by + dm[0, 2])
                    py_sum += w * (dm[1, 0] * bx + dm[1, 1] * by + dm[1, 2])
                    w_sum += w
                if w_sum > 1e-6: tverts[vi] = (px_sum / w_sum, py_sum / w_sum, u, v)
            tris = angle_data["tris"]
            for ti in range(0, len(tris), 3):
                raster_tri(tuple(tverts[tris[ti]]), tuple(tverts[tris[ti + 1]]), tuple(tverts[tris[ti + 2]]), tex)
        else:
            dm = bone_mats[bidx] @ inv_table[bidx]
            u0, v0, u1, v1 = angle_data["uv"]; x0, y0, x1, y1 = angle_data["bindBounds"]
            pts = [(float(dm[0, 0] * cx + dm[0, 1] * cy + dm[0, 2]), float(dm[1, 0] * cx + dm[1, 1] * cy + dm[1, 2]), cu, cv)
                   for cx, cy, cu, cv in ((x0, y0, u0, v0), (x1, y0, u1, v0), (x1, y1, u1, v1), (x0, y1, u0, v1))]
            raster_tri(pts[0], pts[1], pts[2], tex); raster_tri(pts[0], pts[2], pts[3], tex)

    return np.ascontiguousarray(apply_outer_ink_outline_1px(canvas)[::-1])


def render_weapon_preview_tile(wp_id: str, dir_name: str) -> np.ndarray:
    with open(os.path.join(OUT_DIR, "parts", "weapons", f"{wp_id}.rig2d.json"), "r", encoding="utf-8") as f:
        wdoc = json.load(f)
    img = read_png_rgba_top_down(os.path.join(OUT_DIR, wdoc["atlas"]["image"]))[::-1]
    u0, v0, u1, v1 = wdoc["parts"]["weapon"]["angles"][dir_name]["uv"]
    th, tw, _ = img.shape
    tile = img[
        max(0, int(math.floor(v0 * th))):min(th, int(math.ceil(v1 * th))),
        max(0, int(math.floor(u0 * tw))):min(tw, int(math.ceil(u1 * tw))),
    ]
    return np.ascontiguousarray(tile[::-1])


def build_contact_sheet(cells: list[tuple[str, np.ndarray, int]], out_path: str, cols: int = 4) -> None:
    from PIL import Image, ImageDraw
    cell_w = max(240, max((im.shape[1] * sc + 24 for _, im, sc in cells), default=240))
    cell_h = max(260, max((im.shape[0] * sc + 36 for _, im, sc in cells), default=260))
    rows = (len(cells) + cols - 1) // cols
    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), (46, 50, 56, 255))
    draw = ImageDraw.Draw(sheet)
    for idx, (label, rgba_td, scale) in enumerate(cells):
        r, c = idx // cols, idx % cols
        ox, oy = c * cell_w, r * cell_h
        im = Image.fromarray(rgba_td, "RGBA")
        if scale != 1:
            im = im.resize((im.width * scale, im.height * scale), Image.Resampling.NEAREST)
        paste_x = ox + (cell_w - im.width) // 2
        paste_y = oy + (cell_h - 24 - im.height) // 2
        sheet.alpha_composite(im, (paste_x, paste_y))
        draw.rectangle([ox + 2, oy + 2, ox + cell_w - 3, oy + cell_h - 3], outline=(96, 104, 116, 255))
        draw.text((ox + 8, oy + cell_h - 18), label[:36], fill=(242, 236, 220, 255))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    sheet.save(out_path)
    print(f"[Proof] Saved 1:1 contact sheet: {out_path} ({sheet.width}x{sheet.height})")


def render_stage1_smoke_sheet(out_path: str) -> None:
    cells: list[tuple[str, np.ndarray, int]] = [
        ("ba026+ba020 S (1:1)", render_rig2d_pose_image("vo_mon_nam_ba026", "idle_relaxed_01", "south", 0, None, "outfit_ba020"), 1),
        ("ba026+ba020 idle S", render_rig2d_pose_image("vo_mon_nam_ba026", "idle", "south", 0, None, "outfit_ba020"), 1),
        ("dd001+da004 S (1:1)", render_rig2d_pose_image("vo_mon_nu_dd001", "idle_relaxed_07", "south", 0, "hair_da004", "outfit_da004"), 1),
        ("dd001+da001 S (1:1)", render_rig2d_pose_image("vo_mon_nu_dd001", "idle_relaxed_01", "south", 0, "hair_da004", "outfit_da001"), 1),
        ("ba026+sword E", render_rig2d_pose_image("vo_mon_nam_ba026", "combat_idle_sword", "east", 0, "hair_ba007", "outfit_ba020", "wp2001a_sword"), 1),
        ("dd001+flute S", render_rig2d_pose_image("vo_mon_nu_dd001", "combat_idle_dual", "south", 0, "hair_da004", "outfit_da004", "wp_flute"), 1),
        ("wp2001a_sword E 2x", render_weapon_preview_tile("wp2001a_sword", "east"), 2),
        ("wp_flute E 2x", render_weapon_preview_tile("wp_flute", "east"), 2),
        ("moc_nhan idle SE", render_rig2d_pose_image("mob_moc_nhan_za001", "idle", "south-east", 0), 1),
        ("moc_nhan hurt_l1 SE", render_rig2d_pose_image("mob_moc_nhan_za001", "hurt_colong_l1", "south-east", 0.4), 1),
        ("boss_tam_ma atk SE", render_rig2d_pose_image("boss_tam_ma_tong_su", "attack", "south-east", 0.45), 1),
        ("npc_bb018 talk S", render_rig2d_pose_image("npc_truong_thon_bb018", "talk", "south", 0.4), 1),
        ("lotus ba020 SE", render_rig2d_pose_image("vo_mon_nam_ba026", "drill_noi_cong", "south-east", 0, "hair_ba007", "outfit_ba020"), 1),
        ("die prone dd001+da004 E", render_rig2d_pose_image("vo_mon_nu_dd001", "die", "east", 1.0, "hair_da004", "outfit_da004"), 1),
        ("lac_tinh ba026 S", render_rig2d_pose_image("vo_mon_nam_ba026", "skill_vd_lac_tinh", "south", 0.5, "hair_ba007", "outfit_ba020"), 1),
        ("leap ba026 S (no prone)", render_rig2d_pose_image("vo_mon_nam_ba026", "skill_tl_van_phat_leap", "south", 0.45, "hair_ba007", "outfit_ba020"), 1),
        ("bust 176 M ba020", render_rig2d_pose_image("vo_mon_nam_ba026", "idle_relaxed_01", "south", 0, "hair_ba007", "outfit_ba020", None, True), 1),
        ("bust 176 F da004", render_rig2d_pose_image("vo_mon_nu_dd001", "idle_relaxed_07", "south", 0, "hair_da004", "outfit_da004", None, True), 1),
    ]
    build_contact_sheet(cells, out_path, cols=4)


def render_full_roster_sheet(out_path: str) -> None:
    cells: list[tuple[str, np.ndarray, int]] = []
    for d in DIRS_8:
        cells.append((f"heroM {d}", render_rig2d_pose_image("vo_mon_nam_ba026", "stance_sword_taiji", d, 0, "hair_ba018", "outfit_ba018", "wp2001a_sword"), 1))
    cells.extend([
        ("boss atk S", render_rig2d_pose_image("boss_tam_ma_tong_su", "attack", "south", 0.45), 1),
        ("moc_nhan hurt_b1 SE", render_rig2d_pose_image("mob_moc_nhan_za001", "hurt_colong_b1", "south-east", 0.4), 1),
        ("son_tac atk SW", render_rig2d_pose_image("mob_son_tac_bc003", "attack", "south-west", 0.4), 1),
        ("ba026+saber", render_rig2d_pose_image("vo_mon_nam_ba026", "combat_idle_saber", "south-east", 0, "hair_ba001", "outfit_ba001", "wp3001a_saber"), 1),
        ("dd001+flute", render_rig2d_pose_image("vo_mon_nu_dd001", "combat_idle_dual", "south", 0, "hair_db016", "outfit_db018", "wp_flute"), 1),
        ("dd001+dagger", render_rig2d_pose_image("vo_mon_nu_dd001", "combat_idle_dual", "south-east", 0, "hair_da002", "outfit_da011", "wp_dagger"), 1),
        ("lotus ba007", render_rig2d_pose_image("vo_mon_nam_ba026", "drill_noi_cong", "south-east", 0, "hair_ba007", "outfit_ba007"), 1),
        ("die prone da004 E", render_rig2d_pose_image("vo_mon_nu_dd001", "die", "east", 1.0, "hair_da004", "outfit_da004"), 1),
        ("npc hat bb018", render_rig2d_pose_image("npc_truong_thon_bb018", "idle", "south", 0), 1),
        ("npc beard ba014", render_rig2d_pose_image("npc_cai_bang_bang_chu_ba014", "talk", "south-east", 0.3), 1),
        ("npc mask bc028", render_rig2d_pose_image("npc_ngu_doc_truong_lao_bc028", "idle", "south-west", 0), 1),
        ("npc petite ea002", render_rig2d_pose_image("npc_dao_hoa_co_nuong_ea002", "talk", "south", 0.3), 1),
        ("npc footless bd035", render_rig2d_pose_image("npc_cai_bang_de_tu_bd035", "idle", "east", 0), 1),
        ("dd001+dd005", render_rig2d_pose_image("vo_mon_nu_dd001", "idle_relaxed_01", "south", 0, "hair_db005", "outfit_dd005"), 1),
        ("bust 176 M ba020", render_rig2d_pose_image("vo_mon_nam_ba026", "idle_relaxed_01", "south", 0, "hair_ba007", "outfit_ba020", None, True), 1),
        ("bust 176 F da004", render_rig2d_pose_image("vo_mon_nu_dd001", "idle_relaxed_07", "south", 0, "hair_da004", "outfit_da004", None, True), 1),
    ])
    build_contact_sheet(cells, out_path, cols=4)


def run_parallel_blender(args: argparse.Namespace) -> None:
    t0 = time.time()
    blender_exe = args.blender or BLENDER_EXE_DEFAULT
    n_workers = max(1, args.parallel)
    script_abs = os.path.abspath(__file__)
    if args.clean_v3 and not args.stage1 and not args.skip_existing:
        clean_obsolete_v3_files()
    procs: list[subprocess.Popen[Any]] = []
    for wi in range(n_workers):
        cmd = [blender_exe, "-b", "--python", script_abs, "--", "--worker", str(wi), "--num-workers", str(n_workers)]
        if args.stage1: cmd.append("--stage1")
        if args.skip_existing: cmd.append("--skip-existing")
        if args.only_id: cmd.extend(["--only-id", args.only_id])
        procs.append(subprocess.Popen(cmd))
    codes = [p.wait() for p in procs]
    if any(c != 0 for c in codes):
        raise RuntimeError(f"Blender worker failed with exit codes: {codes}")
    is_partial = bool(args.stage1 or args.only_id)
    finalize_manifest(stage1_only=is_partial)
    if not args.only_id:
        audit_rig2d_v4(stage1_only=args.stage1)
    if args.stage1 and args.smoke_sheet: render_stage1_smoke_sheet(args.smoke_sheet)
    if not is_partial and args.roster_sheet: render_full_roster_sheet(args.roster_sheet)
    print(f"[Parallel {n_workers}x] Full v4 pipeline completed in {time.time() - t0:.1f}s")


def parse_cli() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    p = argparse.ArgumentParser(description="Co Long 3D -> Pure 2D Rig2D v4 Baker")
    p.add_argument("--stage1", action="store_true", help="Run Stage 1 smoke bake")
    p.add_argument("--worker", type=int, default=0, help="Worker index (0-based)")
    p.add_argument("--num-workers", type=int, default=1, help="Total worker count")
    p.add_argument("--parallel", type=int, default=0, help="Launch N parallel Blender subprocesses")
    p.add_argument("--blender", type=str, default=BLENDER_EXE_DEFAULT, help="Path to blender.exe")
    p.add_argument("--clean-v3", action="store_true", help="Remove obsolete v3 actor/bank files")
    p.add_argument("--finalize-only", action="store_true", help="Assemble manifest.json and audit only")
    p.add_argument("--audit-only", action="store_true", help="Run audit only")
    p.add_argument("--smoke-sheet", type=str, default="", help="Output path for Stage 1 composite PNG")
    p.add_argument("--roster-sheet", type=str, default="", help="Output path for Full Roster proof PNG")
    p.add_argument("--only-id", type=str, default="", help="Comma-separated item IDs filter")
    p.add_argument("--skip-existing", action="store_true", help="Skip items already baked with v4 schema")
    return p.parse_args(argv)


if __name__ == "__main__":
    cli = parse_cli()
    if cli.audit_only:
        audit_rig2d_v4(stage1_only=cli.stage1)
        if cli.smoke_sheet: render_stage1_smoke_sheet(cli.smoke_sheet)
        if cli.roster_sheet: render_full_roster_sheet(cli.roster_sheet)
    elif cli.finalize_only:
        if cli.clean_v3 and not cli.stage1: clean_obsolete_v3_files()
        finalize_manifest(stage1_only=cli.stage1)
        audit_rig2d_v4(stage1_only=cli.stage1)
        if cli.smoke_sheet: render_stage1_smoke_sheet(cli.smoke_sheet)
        if cli.roster_sheet: render_full_roster_sheet(cli.roster_sheet)
    elif cli.parallel > 0:
        run_parallel_blender(cli)
    else:
        if cli.clean_v3 and not cli.stage1 and cli.num_workers == 1:
            clean_obsolete_v3_files()
        run_blender_bake(cli)
        if cli.num_workers == 1:
            finalize_manifest(stage1_only=cli.stage1)
            audit_rig2d_v4(stage1_only=cli.stage1)
            if cli.smoke_sheet: render_stage1_smoke_sheet(cli.smoke_sheet)
            if cli.roster_sheet: render_full_roster_sheet(cli.roster_sheet)
