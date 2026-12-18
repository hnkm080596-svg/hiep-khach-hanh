"""Offline Blender 5.2 Co Long 3D -> Pure 2D 8-Dir 104px Rigged Baker (v3).

Generates full-game 8-direction 104x104 (3.84m, 6.0 deg elev, 10 FPS) atlases,
split lazy descriptors, 8 scale-exact binary clip banks (.rig2d.bin), pose-override
tiles (lotus/prone/inverted), and 2x 208x208 south-only Scene 01B Creation Busts:
  public/assets/ws3d/rig2d/

Usage:
  Stage 1 smoke test (5 assets + contact sheet):
    "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --python scripts/proto/bake_colong_rig2d_v3.py -- --stage1
  Full 4-worker parallel bake + merge + audit:
    python scripts/proto/bake_colong_rig2d_v3.py --parallel 4
  Audit existing output:
    python scripts/proto/bake_colong_rig2d_v3.py --audit-only
"""

from __future__ import annotations

import argparse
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

import numpy as np

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
REPO_ASSETS_WS3D = os.path.join(REPO_ROOT, "public", "assets", "ws3d")
ARCHIVE_SOURCE_WS3D = os.path.join(REPO_ROOT, "art-source", "colong_3d_source")
PBR_MAPS_ROOT = os.path.join(REPO_ROOT, "tools", "wuxia-sprite-pipeline", "work", "_pbr_maps")
OUT_DIR = os.path.join(REPO_ASSETS_WS3D, "rig2d")
PARTS_DIR = os.path.join(OUT_DIR, "parts")
BANKS_DIR = os.path.join(OUT_DIR, "banks")
ATLASES_DIR = os.path.join(OUT_DIR, "atlases")


def src_ws3d_path(*parts: str) -> str:
    live = os.path.join(REPO_ASSETS_WS3D, *parts)
    return live if os.path.isfile(live) else os.path.join(ARCHIVE_SOURCE_WS3D, *parts)

BLENDER_EXE_DEFAULT = r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"

SCHEMA_VERSION = "3.0.0-colong-rig2d"
SPAN_M = 3.84
RES_PX = 104
BUST_RES_PX = 208
RENDER_SCALE = 3
CAM_CENTER_Y = 1.02
CAM_ELEV_DEG = 6.0
CAM_ELEV_RAD = math.radians(CAM_ELEV_DEG)
CAM_DIST = 16.0
STEPPED_FPS = 10
ALPHA_THRESHOLD = 0.42
SCALE_MIN = 0.25
SCALE_MAX = 1.18
TILE_PAD_PX = 2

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
    "pelvis",       # 0
    "torso",        # 1
    "head",         # 2
    "hair_back_1",  # 3
    "hair_back_2",  # 4
    "upperarm_L",   # 5
    "forearm_L",    # 6
    "hand_L",       # 7
    "upperarm_R",   # 8
    "forearm_R",    # 9
    "hand_R",       # 10
    "thigh_L",      # 11
    "calf_L",       # 12
    "foot_L",       # 13
    "thigh_R",      # 14
    "calf_R",       # 15
    "foot_R",       # 16
    "skirt_L",      # 17
    "skirt_R",      # 18
    "weapon_R",     # 19
    "weapon_L",     # 20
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
    "hair_back",    # 0  (mesh)
    "weapon_L",     # 1  (rigid modular offhand)
    "skirt_back",   # 2  (mesh)
    "thigh_L",      # 3  (rigid)
    "calf_L",       # 4  (rigid)
    "foot_L",       # 5  (rigid)
    "thigh_R",      # 6  (rigid)
    "calf_R",       # 7  (rigid)
    "foot_R",       # 8  (rigid)
    "pelvis",       # 9  (rigid)
    "torso_skirt",  # 10 (mesh)
    "torso",        # 11 (rigid)
    "upperarm_L",   # 12 (rigid)
    "forearm_L",    # 13 (rigid)
    "hand_L",       # 14 (rigid)
    "upperarm_R",   # 15 (rigid)
    "forearm_R",    # 16 (rigid)
    "hand_R",       # 17 (rigid)
    "head",         # 18 (rigid, includes base neck skin)
    "hair_front",   # 19 (rigid)
    "weapon_R",     # 20 (rigid)
    "outfit_hood",  # 21 (rigid optional hood on head bone)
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
        BONE_INDEX["pelvis"], BONE_INDEX["torso"],
        BONE_INDEX["thigh_L"], BONE_INDEX["calf_L"],
        BONE_INDEX["thigh_R"], BONE_INDEX["calf_R"],
        BONE_INDEX["skirt_L"], BONE_INDEX["skirt_R"],
    ],
    "skirt_back": [
        BONE_INDEX["pelvis"], BONE_INDEX["torso"],
        BONE_INDEX["thigh_L"], BONE_INDEX["calf_L"],
        BONE_INDEX["thigh_R"], BONE_INDEX["calf_R"],
        BONE_INDEX["skirt_L"], BONE_INDEX["skirt_R"],
    ],
    "hair_back": [
        BONE_INDEX["head"], BONE_INDEX["hair_back_1"], BONE_INDEX["hair_back_2"],
    ],
}

# Pose override bit flags in Frame3d.poseFlags
POSE_FLAG_LOTUS = 1 << 0
POSE_FLAG_PRONE = 1 << 1
POSE_FLAG_INVERTED = 1 << 2

LOTUS_OVERRIDE_SLOTS = [
    "torso", "pelvis", "torso_skirt", "skirt_back",
    "thigh_L", "calf_L", "foot_L",
    "thigh_R", "calf_R", "foot_R",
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

PBR_SUBDIR_BY_ACTOR: dict[str, str] = {
    "vo_mon_nam_ba026": "ba026",
    "vo_mon_nu_dd001": "dd001",
    "mob_moc_nhan_za001": "za001",
    "mob_son_tac_bc003": "bc003",
}

WEAPON_IDS: list[str] = [
    "wp2001a_sword",
    "wp3001a_saber",
    "wp4002a_staff",
    "wp_dagger",
    "wp_flute",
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

ONE_SHOT_EXACT = {"die", "hurt", "attack", "parry"}

# Canonical glTF tip (-0.2359, -0.9888, 0.0017) mapped to Blender Z-up (x, -z, y)
WP_TIP_LOCAL_BL = (-0.2359, -0.0017, -0.9888)
SABER_GUARD_LOCAL_BL = (-0.0899, 0.0015, -0.0794)
SABER_TIP_LOCAL_BL = (-0.2396, -0.0018, -1.0117)

PER_ACTOR_CAMERA_OVERRIDES: dict[str, dict[str, float]] = {}


def is_repeating_clip_key(key: str) -> bool:
    if (
        key.endswith("_loop")
        or key.startswith("combat_idle")
        or key.startswith("idle_relaxed_")
        or key.startswith("stance_")
        or key.startswith("run_")
        or key.startswith("walk_")
    ):
        return True
    return not (
        key in ONE_SHOT_EXACT
        or key.startswith("attack_")
        or key.startswith("skill_")
        or key.startswith("parry_")
        or key.startswith("hurt_")
    )


def q4(val: float) -> float:
    if not math.isfinite(val):
        raise ValueError(f"Non-finite float: {val}")
    r = round(float(val), 4)
    return 0.0 if r == 0.0 else r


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
    idat = zlib.compress(bytes(raw), level=9)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)


def read_png_rgba_top_down(path: str) -> np.ndarray:
    """Decode RGBA PNG written by write_png_rgba into top-down (H, W, 4) uint8."""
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
        row = np.frombuffer(raw, dtype=np.uint8, count=w * 4, offset=y * stride + 1)
        out[y] = row.reshape((w, 4))
    return out


def read_targa_raw_rgba_bottom_up(path: str) -> np.ndarray:
    """Read uncompressed 32-bit BGRA TARGA_RAW written by Blender into bottom-up (H, W, 4) uint8."""
    with open(path, "rb") as f:
        data = f.read()
    id_len, cmap_type, img_type, _, _, _, _, _, w, h, bpp, desc = struct.unpack("<BBBHHBHHHHBB", data[:18])
    assert img_type == 2 and bpp == 32, f"Unsupported TGA format: img_type={img_type}, bpp={bpp}"
    offset = 18 + id_len
    arr = np.frombuffer(data, dtype=np.uint8, count=w * h * 4, offset=offset).reshape((h, w, 4))
    rgba = arr[:, :, [2, 1, 0, 3]]
    if desc & 0x20:
        rgba = rgba[::-1]
    return np.ascontiguousarray(rgba)


def downsample_tile_vectorized(rgba_hi: np.ndarray, out_res: int) -> np.ndarray:
    """Vectorized 3x3 integer block downsample with binary alpha & bit-exact median filter."""
    s = RENDER_SCALE
    assert rgba_hi.shape[0] == out_res * s and rgba_hi.shape[1] == out_res * s
    blk = (
        rgba_hi.reshape(out_res, s, out_res, s, 4)
        .transpose(0, 2, 1, 3, 4)
        .reshape(out_res * out_res, s * s, 4)
    )
    mask = blk[:, :, 3] >= 128
    cnt = mask.sum(axis=1)
    out_flat = np.zeros((out_res * out_res, 4), dtype=np.uint8)

    for k in range(4, s * s + 1):
        idx_k = np.nonzero(cnt == k)[0]
        if len(idx_k) == 0:
            continue
        pts = blk[idx_k][mask[idx_k]][:, :3].reshape(len(idx_k), k, 3).astype(np.float32)
        med = np.median(pts, axis=1)
        d2 = np.sum((pts - med[:, None, :]) ** 2, axis=2)
        best = np.argmin(d2, axis=1)
        chosen = pts[np.arange(len(idx_k)), best]
        out_flat[idx_k, :3] = np.clip(np.round(chosen), 0, 255).astype(np.uint8)
        out_flat[idx_k, 3] = 255

    out = out_flat.reshape(out_res, out_res, 4)

    # Vectorized 1px interior pinhole fill (3+ opaque 4-neighbors)
    a = out[:, :, 3] == 255
    padded_a = np.pad(a, 1, mode="constant", constant_values=False)
    n4 = (
        padded_a[:-2, 1:-1].astype(np.int32)
        + padded_a[2:, 1:-1].astype(np.int32)
        + padded_a[1:-1, :-2].astype(np.int32)
        + padded_a[1:-1, 2:].astype(np.int32)
    )
    holes = (~a) & (n4 >= 3)
    if np.any(holes):
        padded_rgb = np.pad(out[:, :, :3].astype(np.float32), ((1, 1), (1, 1), (0, 0)), mode="constant")
        sum_rgb = (
            padded_rgb[:-2, 1:-1] * padded_a[:-2, 1:-1, None]
            + padded_rgb[2:, 1:-1] * padded_a[2:, 1:-1, None]
            + padded_rgb[1:-1, :-2] * padded_a[1:-1, :-2, None]
            + padded_rgb[1:-1, 2:] * padded_a[1:-1, 2:, None]
        )
        avg_rgb = sum_rgb[holes] / n4[holes, None]
        out[holes, :3] = np.clip(np.round(avg_rgb), 0, 255).astype(np.uint8)
        out[holes, 3] = 255

    # Fast exact <3px orphan speck removal when main body >= 12px
    vis_mask = out[:, :, 3] == 255
    total_vis = int(vis_mask.sum())
    if total_vis >= 12:
        pad_v = np.pad(vis_mask, 1, mode="constant", constant_values=False)
        deg = (
            pad_v[:-2, 1:-1].astype(np.int32)
            + pad_v[2:, 1:-1].astype(np.int32)
            + pad_v[1:-1, :-2].astype(np.int32)
            + pad_v[1:-1, 2:].astype(np.int32)
        )
        # Any 1px speck has deg == 0; any 2px speck has both pixels at deg == 1
        out[vis_mask & (deg == 0)] = 0
        vis_mask = out[:, :, 3] == 255
        cand_ys, cand_xs = np.nonzero(vis_mask & (deg == 1))
        if len(cand_ys) > 0:
            visited = np.zeros((out_res, out_res), dtype=bool)
            for sy, sx in zip(cand_ys, cand_xs):
                if visited[sy, sx] or not vis_mask[sy, sx]:
                    continue
                comp: list[tuple[int, int]] = []
                stack = [(int(sy), int(sx))]
                visited[sy, sx] = True
                while stack and len(comp) < 3:
                    cy, cx = stack.pop()
                    comp.append((cy, cx))
                    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < out_res and 0 <= nx < out_res and vis_mask[ny, nx] and not visited[ny, nx]:
                            visited[ny, nx] = True
                            stack.append((ny, nx))
                if len(comp) < 3:
                    for cy, cx in comp:
                        out[cy, cx] = 0
    return out


def median_cut_palette(pts: np.ndarray, max_colors: int) -> np.ndarray:
    if len(pts) == 0:
        return np.zeros((1, 3), dtype=np.float32)
    uniq = np.unique(pts.astype(np.uint8), axis=0)
    if len(uniq) <= max_colors:
        return uniq.astype(np.float32)
    buckets: list[np.ndarray] = [pts.astype(np.float32)]
    while len(buckets) < max_colors:
        best_idx = -1
        best_score = -1.0
        best_axis = 0
        for i, b in enumerate(buckets):
            if len(b) < 2:
                continue
            ranges = b.max(axis=0) - b.min(axis=0)
            ax = int(np.argmax(ranges))
            rng = float(ranges[ax])
            score = rng * math.sqrt(len(b))
            if rng > 1.0 and score > best_score:
                best_score = score
                best_idx = i
                best_axis = ax
        if best_idx < 0:
            break
        b = buckets.pop(best_idx)
        b = b[np.argsort(b[:, best_axis], kind="mergesort")]
        mid = len(b) // 2
        buckets.append(b[:mid])
        buckets.append(b[mid:])
    return np.array([b.mean(axis=0) for b in buckets if len(b) > 0], dtype=np.float32)


def apply_shadow_lift_srgb(rgb: np.ndarray) -> np.ndarray:
    f = rgb.astype(np.float32)
    luma = 0.299 * f[:, 0] + 0.587 * f[:, 1] + 0.114 * f[:, 2]
    out = f.copy()
    mask = luma < 116.0
    if np.any(mask):
        lm = luma[mask]
        target = np.maximum(38.0, lm + (116.0 - lm) * 0.42)
        near_zero = lm < 6.0
        scale = target / np.maximum(lm, 6.0)
        lifted = f[mask] * scale[:, None]
        if np.any(near_zero):
            lifted[near_zero] = np.array([42.0, 40.0, 48.0], dtype=np.float32)
        out[mask] = np.clip(lifted, 0.0, 255.0)
    mag = (out[:, 0] > 160) & (out[:, 2] > 160) & (out[:, 1] < 100)
    if np.any(mag):
        out[mag, 1] = np.maximum(out[mag, 1], np.minimum(out[mag, 0], out[mag, 2]) * 0.72)
    return np.clip(np.round(out), 24, 255).astype(np.uint8)


def quantize_tiles_and_selout(tiles_list: list[dict[str, Any]]) -> None:
    """In-place <=32 base + <=14 interior sel-out palette quantization (<=48 colors total)."""
    all_fg: list[np.ndarray] = []
    for t in tiles_list:
        arr = t["rgba"]
        vis = arr[arr[:, :, 3] == 255][:, :3]
        if len(vis) > 0:
            all_fg.append(apply_shadow_lift_srgb(vis))
    if not all_fg:
        return

    base_pal = median_cut_palette(np.vstack(all_fg), 32)
    selout_samples: list[np.ndarray] = []
    bmasks: list[np.ndarray | None] = []

    for t in tiles_list:
        nc = t["rgba"].copy()
        alpha = nc[:, :, 3] == 255
        ys, xs = np.nonzero(alpha)
        if len(xs) > 0:
            lifted = apply_shadow_lift_srgb(nc[ys, xs, :3]).astype(np.float32)
            d2 = np.sum((lifted[:, None, :] - base_pal[None, :, :]) ** 2, axis=2)
            nc[ys, xs, :3] = np.clip(np.round(base_pal[np.argmin(d2, axis=1)]), 24, 255).astype(np.uint8)
        pad_a = np.pad(alpha, 1, mode="constant", constant_values=False)
        n4 = (
            pad_a[:-2, 1:-1].astype(np.int32)
            + pad_a[2:, 1:-1].astype(np.int32)
            + pad_a[1:-1, :-2].astype(np.int32)
            + pad_a[1:-1, 2:].astype(np.int32)
        )
        has_empty_nb = (~pad_a[:-2, 1:-1]) | (~pad_a[2:, 1:-1]) | (~pad_a[1:-1, :-2]) | (~pad_a[1:-1, 2:])
        bmask = alpha & has_empty_nb & (n4 >= 2)
        bmasks.append(bmask if np.any(bmask) else None)
        if np.any(bmask):
            selout_samples.append(np.clip(np.round(nc[bmask][:, :3].astype(np.float32) * 0.74), 28.0, 230.0))
        t["rgba"] = nc

    if selout_samples:
        sel_pal = median_cut_palette(np.vstack(selout_samples), 14)
        for t, bmask in zip(tiles_list, bmasks):
            if bmask is None:
                continue
            nc = t["rgba"]
            bys, bxs = np.nonzero(bmask)
            dark = np.clip(nc[bys, bxs, :3].astype(np.float32) * 0.74, 28.0, 230.0)
            d2 = np.sum((dark[:, None, :] - sel_pal[None, :, :]) ** 2, axis=2)
            nc[bys, bxs, :3] = np.clip(np.round(sel_pal[np.argmin(d2, axis=1)]), 24, 255).astype(np.uint8)

    unique_cols: set[tuple[int, int, int]] = set()
    for t in tiles_list:
        nc = t["rgba"]
        for r, g, b in nc[nc[:, :, 3] == 255][:, :3]:
            unique_cols.add((int(r), int(g), int(b)))
    if len(unique_cols) > 48:
        fpal = median_cut_palette(np.array(sorted(unique_cols), dtype=np.float32), 44)
        for t in tiles_list:
            nc = t["rgba"]
            ys, xs = np.nonzero(nc[:, :, 3] == 255)
            if len(xs) == 0:
                continue
            pts = nc[ys, xs, :3].astype(np.float32)
            d2 = np.sum((pts[:, None, :] - fpal[None, :, :]) ** 2, axis=2)
            nc[ys, xs, :3] = np.clip(np.round(fpal[np.argmin(d2, axis=1)]), 24, 255).astype(np.uint8)


def pack_tiles_pow2(
    tiles: list[dict[str, Any]], pad: int = TILE_PAD_PX
) -> tuple[np.ndarray, int, int, dict[str, tuple[int, int, int, int]]]:
    if not tiles:
        return np.zeros((64, 64, 4), dtype=np.uint8), 64, 64, {}
    sorted_tiles = sorted(tiles, key=lambda t: (-t["h"], -t["w"], t["key"]))
    total_area = sum((t["w"] + 2 * pad) * (t["h"] + 2 * pad) for t in sorted_tiles)
    max_tw = max(t["w"] + 2 * pad for t in sorted_tiles)
    max_th = max(t["h"] + 2 * pad for t in sorted_tiles)
    best_layout = None
    best_area = 10**18
    for w_cand in [64, 128, 256, 512, 1024]:
        if w_cand < max_tw or w_cand * 1024 < total_area:
            continue
        x, y, shelf_h = 0, 0, 0
        placements: dict[str, tuple[int, int, int, int]] = {}
        ok = True
        for t in sorted_tiles:
            pw, ph = t["w"] + 2 * pad, t["h"] + 2 * pad
            if x + pw > w_cand:
                x, y, shelf_h = 0, y + shelf_h, 0
            if y + ph > 1024:
                ok = False
                break
            placements[t["key"]] = (x + pad, y + pad, x + pad + t["w"], y + pad + t["h"])
            x += pw
            shelf_h = max(shelf_h, ph)
        if not ok:
            continue
        h_needed = next_pow2(max(64, y + shelf_h, max_th))
        if h_needed > 1024:
            continue
        area = w_cand * h_needed
        if area < best_area or (area == best_area and abs(w_cand - h_needed) < abs(best_layout[0] - best_layout[1])):
            best_area = area
            best_layout = (w_cand, h_needed, placements)
    if best_layout is None:
        raise RuntimeError("Tiles exceed 1024x1024 atlas budget")
    aw, ah, placements = best_layout
    atlas = np.zeros((ah, aw, 4), dtype=np.uint8)
    for t in sorted_tiles:
        x0, y0, x1, y1 = placements[t["key"]]
        atlas[y0:y1, x0:x1, :] = t["rgba"]
    return atlas, aw, ah, placements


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


def map_raw_bone_to_canonical(raw_name: str, is_modular_outfit: bool = False) -> int:
    low = normalize_bone_key(raw_name)
    if any(k in low for k in ["bone061", "bone067", "head", "hairacc", "moustache"]):
        if not is_modular_outfit and ("cloth head b" in low or "cloth head tb" in low):
            m = re.search(r"0(\d)$", low)
            num = int(m.group(1)) if m else 1
            return BONE_INDEX["hair_back_2"] if num >= 3 else BONE_INDEX["hair_back_1"]
        return BONE_INDEX["head"]
    if "cloth hair b" in low:
        m = re.search(r"0(\d)$", low)
        num = int(m.group(1)) if m else 1
        return BONE_INDEX["hair_back_2"] if num >= 3 else BONE_INDEX["hair_back_1"]
    if "cloth hair" in low or "cloth rope" in low or "cloth face" in low:
        return BONE_INDEX["head"]

    if "cloth cloth lh" in low or "cloth arm l" in low:
        return BONE_INDEX["forearm_L"]
    if "cloth cloth rh" in low or "cloth arm r" in low:
        return BONE_INDEX["forearm_R"]
    if "sleeve l" in low or "l forearm" in low or "l foretwist" in low or "box arm l 003" in low:
        return BONE_INDEX["forearm_L"]
    if "sleeve r" in low or "r forearm" in low or "r foretwist" in low or "box arm r 003" in low:
        return BONE_INDEX["forearm_R"]
    if "l upperarm" in low or "l uparm" in low or "box arm l 02" in low or "box arm l 004" in low or "cloth upperarm l" in low:
        return BONE_INDEX["upperarm_L"]
    if "r upperarm" in low or "r uparm" in low or "box arm r 02" in low or "box arm r 004" in low or "cloth upperarm r" in low:
        return BONE_INDEX["upperarm_R"]
    if "cloth upperarm m" in low:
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

    if "cloth cloak" in low or "cloth spine2" in low or "cloth clavicle" in low:
        return BONE_INDEX["torso"]

    if any(k in low for k in ["skirt", "cloth cloth", "cloth coat", "cloth scarf", "ribbon", "cloth pelvis", "cloth top"]):
        if any(k in low for k in [" r", "fr", "br", "rb", "ro"]) and not any(k in low for k in [" l", "fl", "bl", "lb", "lo"]):
            return BONE_INDEX["skirt_R"]
        return BONE_INDEX["skirt_L"]

    # Outfit short cloth bones (L1..L3 / R1..R3 / F1..F2 / FL1..FL3 / cloth_FL / cloth_BL / cloth_L)
    if is_modular_outfit and (
        re.match(r"^(r|l|f|fl|fr|bl|br)\d", low)
        or re.match(r"^cloth (f|b|l|r)[lro0-9]*$", low)
    ):
        if low.startswith(("r", "fr", "br")) or " r" in low:
            return BONE_INDEX["skirt_R"]
        return BONE_INDEX["skirt_L"]

    if any(k in low for k in ["spine2", "spine1", "neck", "clavicle", "cloth chest", "cloth spine"]):
        return BONE_INDEX["torso"]
    if "pelvis" in low or "spine" in low or low == "bip001":
        return BONE_INDEX["pelvis"]
    return BONE_INDEX["torso"]


def load_actor_manifest() -> dict[str, Any]:
    with open(src_ws3d_path("actors", "manifest.json"), "r", encoding="utf-8") as f:
        return json.load(f)["packs"]


def load_modular_manifest() -> list[dict[str, Any]]:
    with open(src_ws3d_path("modular", "manifest.json"), "r", encoding="utf-8") as f:
        return json.load(f)["parts"]


def get_bank_id_for_actor(actor_id: str, actor_glb_path: str) -> str:
    if actor_id == "vo_mon_nam_ba026":
        return "hero_male"
    if actor_id == "vo_mon_nu_dd001":
        return "hero_female"
    if actor_id == "mob_moc_nhan_za001":
        return "mob_za001"
    if actor_id == "mob_son_tac_bc003":
        return "mob_bc003"
    if actor_id == "boss_tam_ma_tong_su":
        return "boss_tam_ma"
    with open(actor_glb_path, "rb") as f:
        f.read(12)
        clen, _ = struct.unpack("<II", f.read(8))
        g = json.loads(f.read(clen).decode("utf-8"))
    nodes = {n.get("name", ""): n for n in g.get("nodes", [])}
    bip_y = float(nodes.get("Bip001", {}).get("translation", [0.0, 0.0, 0.0])[1])
    sc = float(nodes.get("ActorRoot", {}).get("scale", [1.0, 1.0, 1.0])[0])
    eff = bip_y * sc
    if eff < 0.88:
        return "npc_female_petite"
    if eff < 0.94:
        return "npc_female_std"
    return "npc_male"


def build_bank_specs(actor_manifest: dict[str, Any]) -> dict[str, dict[str, Any]]:
    hero_clips: list[tuple[str, str]] = []
    seen: set[str] = set()
    # Actor embedded clips first, then 7 shared hero packs (matching ws3dActorLayer order)
    male_glb = src_ws3d_path("actors", "vo_mon_nam_ba026.glb")
    for cid in actor_manifest["vo_mon_nam_ba026"]["clips"]:
        if cid not in seen:
            seen.add(cid)
            hero_clips.append((cid, male_glb))
    for pname in HERO_ANIM_PACKS:
        pabs = src_ws3d_path("actors", "anims", pname)
        with open(pabs, "rb") as f:
            f.read(12)
            clen, _ = struct.unpack("<II", f.read(8))
            g = json.loads(f.read(clen).decode("utf-8"))
        for a in g.get("animations", []):
            cid = a.get("name", "")
            if cid and cid not in seen:
                seen.add(cid)
                hero_clips.append((cid, pabs))

    hero_f_glb = src_ws3d_path("actors", "vo_mon_nu_dd001.glb")
    hero_f_clips = [
        (cid, hero_f_glb if p == male_glb else p) for cid, p in hero_clips
    ]

    def mob_clips(aid: str, hurt_pack: str) -> list[tuple[str, str]]:
        aglb = src_ws3d_path("actors", f"{aid}.glb")
        hglb = src_ws3d_path("actors", "anims", hurt_pack)
        out: list[tuple[str, str]] = []
        mseen: set[str] = set()
        for cid in actor_manifest[aid]["clips"]:
            mseen.add(cid)
            out.append((cid, aglb))
        with open(hglb, "rb") as f:
            f.read(12)
            clen, _ = struct.unpack("<II", f.read(8))
            g = json.loads(f.read(clen).decode("utf-8"))
        for a in g.get("animations", []):
            cid = a.get("name", "")
            if cid and cid not in mseen:
                mseen.add(cid)
                out.append((cid, hglb))
        return out

    def npc_clips(aid: str) -> list[tuple[str, str]]:
        aglb = src_ws3d_path("actors", f"{aid}.glb")
        return [(cid, aglb) for cid in actor_manifest[aid]["clips"]]

    return {
        "hero_male": {
            "actorId": "vo_mon_nam_ba026",
            "extraPacks": HERO_ANIM_PACKS,
            "clips": hero_clips,
            "clipSet": "hero",
        },
        "hero_female": {
            "actorId": "vo_mon_nu_dd001",
            "extraPacks": HERO_ANIM_PACKS,
            "clips": hero_f_clips,
            "clipSet": "hero",
        },
        "mob_za001": {
            "actorId": "mob_moc_nhan_za001",
            "extraPacks": ["enemy_anim_moc_nhan_hurt.glb"],
            "clips": mob_clips("mob_moc_nhan_za001", "enemy_anim_moc_nhan_hurt.glb"),
            "clipSet": "mob_za001",
        },
        "mob_bc003": {
            "actorId": "mob_son_tac_bc003",
            "extraPacks": ["enemy_anim_colong_hurt.glb"],
            "clips": mob_clips("mob_son_tac_bc003", "enemy_anim_colong_hurt.glb"),
            "clipSet": "mob_colong",
        },
        "boss_tam_ma": {
            "actorId": "boss_tam_ma_tong_su",
            "extraPacks": ["enemy_anim_colong_hurt.glb"],
            "clips": mob_clips("boss_tam_ma_tong_su", "enemy_anim_colong_hurt.glb"),
            "clipSet": "mob_colong",
        },
        "npc_male": {
            "actorId": "npc_truong_thon_bb018",
            "extraPacks": [],
            "clips": npc_clips("npc_truong_thon_bb018"),
            "clipSet": "npc",
        },
        "npc_female_std": {
            "actorId": "npc_ngu_doc_thieu_chu_dc001",
            "extraPacks": [],
            "clips": npc_clips("npc_ngu_doc_thieu_chu_dc001"),
            "clipSet": "npc",
        },
        "npc_female_petite": {
            "actorId": "npc_dao_hoa_co_nuong_ea002",
            "extraPacks": [],
            "clips": npc_clips("npc_dao_hoa_co_nuong_ea002"),
            "clipSet": "npc",
        },
    }


def write_bank_binary(
    out_path: str,
    clips_meta: list[dict[str, Any]],
    frames_3d: list[tuple[tuple[int, int, int], tuple[int, int, int], tuple[int, int, int], tuple[int, int, int], int]],
    frames_dir: list[tuple[list[tuple[int, int, int, int, int]], list[int]]],
) -> int:
    """Serialize .rig2d.bin (R2D3 v3, little-endian, 2-byte aligned tables)."""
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
        b"R2D3",
        3,
        len(DIRS_8),
        len(BONES),
        len(SLOTS),
        STEPPED_FPS,
        len(clips_meta),
        len(frames_3d),
        frame_table_offset,
        fd_table_offset,
    )

    f3d_buf = bytearray(len(frames_3d) * frame_stride)
    for fi, (pel, hl, hr, tip, pflags) in enumerate(frames_3d):
        struct.pack_into(
            "<12hBB",
            f3d_buf,
            fi * frame_stride,
            pel[0], pel[1], pel[2],
            hl[0], hl[1], hl[2],
            hr[0], hr[1], hr[2],
            tip[0], tip[1], tip[2],
            pflags, 0,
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
        id_len = data[pos]
        pos += 1
        cid = data[pos : pos + id_len].decode("ascii")
        pos += id_len
        flags, _, fcnt, dms, fidx = struct.unpack("<BBHII", data[pos : pos + 12])
        pos += 12
        clips[cid] = {
            "loop": bool(flags & 1),
            "frameCount": fcnt,
            "durationMs": dms,
            "firstFrameIdx": fidx,
        }
    expected_bytes = fdoff + tframes * dcnt * (bcnt * 8 + scnt)
    assert len(data) == expected_bytes, f"{path}: size {len(data)} != expected {expected_bytes}"
    return {"clipCount": ccnt, "totalFrames": tframes, "clips": clips, "bytes": len(data)}


def run_blender_bake(args: argparse.Namespace) -> None:
    import bmesh
    import bpy
    import mathutils

    t_start = time.time()
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(PARTS_DIR, exist_ok=True)
    os.makedirs(BANKS_DIR, exist_ok=True)
    os.makedirs(ATLASES_DIR, exist_ok=True)

    cos_e = math.cos(CAM_ELEV_RAD)
    sin_e = math.sin(CAM_ELEV_RAD)
    cam_right = mathutils.Vector((1.0, 0.0, 0.0))
    cam_up = mathutils.Vector((0.0, sin_e, cos_e))
    cam_to_eye = mathutils.Vector((0.0, -cos_e, sin_e))

    def project_pt(p: mathutils.Vector, target: mathutils.Vector) -> tuple[float, float, float]:
        d = p - target
        return float(d.dot(cam_right)), float(d.dot(cam_up)), float(d.dot(cam_to_eye))

    def clear_scene(res_px: int) -> None:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        render_px = res_px * RENDER_SCALE
        scene.render.engine = "BLENDER_EEVEE"
        scene.render.resolution_x = render_px
        scene.render.resolution_y = render_px
        scene.render.resolution_percentage = 100
        scene.render.film_transparent = True
        scene.render.filter_size = 0.01
        scene.render.image_settings.file_format = "TARGA_RAW"
        scene.render.image_settings.color_mode = "RGBA"
        scene.render.image_settings.color_depth = "8"
        if hasattr(scene, "eevee"):
            scene.eevee.taa_render_samples = 1
            if hasattr(scene.eevee, "use_shadows"):
                scene.eevee.use_shadows = False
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
        cam_data = bpy.data.cameras.new("Rig2dV3Cam")
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = span_m
        cam_data.clip_start = 0.1
        cam_data.clip_end = 40.0
        cam_obj = bpy.data.objects.new("Rig2dV3Cam", cam_data)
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

    def img_mean_rgb(img: Any) -> tuple[float, float, float]:
        px = np.empty(len(img.pixels), dtype=np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(-1, 4)
        mask = px[:, 3] > ALPHA_THRESHOLD
        if int(mask.sum()) == 0:
            return (0.0, 0.0, 0.0)
        m = px[mask, :3].mean(axis=0)
        return (float(m[0]), float(m[1]), float(m[2]))

    def upgrade_pbr_albedo_if_matching(mat: Any, pbr_subdir: str | None) -> None:
        if not pbr_subdir or not mat or not mat.node_tree:
            return
        tex_node = next((n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image), None)
        if not tex_node or not tex_node.image:
            return
        mkey = mat.name.split(".")[0]
        pbr_path = os.path.join(PBR_MAPS_ROOT, pbr_subdir, mkey, "albedo.png")
        if not os.path.isfile(pbr_path):
            return
        try:
            pimg = bpy.data.images.load(pbr_path, check_existing=True)
            if pimg.size[0] <= tex_node.image.size[0]:
                return
            m1 = img_mean_rgb(tex_node.image)
            m2 = img_mean_rgb(pimg)
            if sum(abs(a - b) for a, b in zip(m1, m2)) / 3.0 < 0.04:
                pimg.colorspace_settings.name = "sRGB"
                tex_node.image = pimg
        except Exception as exc:
            print(f"[warn] PBR upgrade skipped for {mat.name}: {exc}")

    def convert_material_flat_ambient(mat: Any, pbr_subdir: str | None) -> None:
        if not mat or not mat.node_tree:
            return
        upgrade_pbr_albedo_if_matching(mat, pbr_subdir)
        orig_nodes = mat.node_tree.nodes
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
        if tex_img is not None:
            tex_img.colorspace_settings.name = "sRGB"

        is_cutout = bool(
            had_alpha
            or CUTOUT_MAT_RE.search(mat.name)
            or getattr(mat, "blend_method", "OPAQUE") != "OPAQUE"
        )
        mat.use_backface_culling = False
        nt = mat.node_tree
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

        dot_n = nt.nodes.new("ShaderNodeVectorMath")
        dot_n.operation = "DOT_PRODUCT"
        dot_n.inputs[1].default_value = (0.20, -0.45, 0.87)
        nt.links.new(geom.outputs["Normal"], dot_n.inputs[0])

        wrap = nt.nodes.new("ShaderNodeMath")
        wrap.operation = "MULTIPLY_ADD"
        wrap.inputs[1].default_value = 0.09
        wrap.inputs[2].default_value = 0.96
        nt.links.new(dot_n.outputs["Value"], wrap.inputs[0])

        lit = nt.nodes.new("ShaderNodeVectorMath")
        lit.operation = "SCALE"
        nt.links.new(base_col, lit.inputs[0])
        nt.links.new(wrap.outputs["Value"], lit.inputs["Scale"])

        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Strength"].default_value = 1.0
        nt.links.new(lit.outputs["Vector"], em.inputs["Color"])

        if is_cutout and alpha_sock is not None:
            gt = nt.nodes.new("ShaderNodeMath")
            gt.operation = "GREATER_THAN"
            gt.inputs[1].default_value = ALPHA_THRESHOLD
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
        nt = mat.node_tree
        nt.nodes.clear()
        out_n = nt.nodes.new("ShaderNodeOutputMaterial")
        h_n = nt.nodes.new("ShaderNodeHoldout")
        nt.links.new(h_n.outputs["Holdout"], out_n.inputs["Surface"])
        return mat

    def create_ground_holdout(z_level: float = -0.02) -> Any:
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co.x *= 20.0
            v.co.y *= 20.0
            v.co.z = (z_level - 4.0) if v.co.z < 0 else z_level
        me = bpy.data.meshes.new("Rig2dGroundHoldoutMesh")
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new("Rig2dGroundHoldout", me)
        bpy.context.scene.collection.objects.link(obj)
        obj.data.materials.append(make_holdout_material())
        obj.hide_render = True
        obj.hide_viewport = True
        return obj

    def wrap_head_holdout(head_obj: Any | None) -> Any | None:
        if head_obj is None:
            return None
        dup = head_obj.copy()
        dup.data = head_obj.data.copy()
        dup.name = "Rig2dHeadHoldout"
        bpy.context.scene.collection.objects.link(dup)
        dup.data.materials.clear()
        dup.data.materials.append(make_holdout_material())
        dup.hide_render = True
        dup.hide_viewport = True
        return dup

    tmp_dir = tempfile.mkdtemp(prefix=f"colong_rig2d_v3_w{args.worker}_")
    tmp_render_path = os.path.join(tmp_dir, "frame.tga")

    def render_tile(res_px: int) -> np.ndarray:
        scene = bpy.context.scene
        scene.render.filepath = tmp_render_path
        bpy.ops.render.render(write_still=True)
        rgba_hi = read_targa_raw_rgba_bottom_up(tmp_render_path)
        return downsample_tile_vectorized(rgba_hi, res_px)

    def crop_tile(rgba: np.ndarray, res_px: int) -> tuple[np.ndarray, int, int, int, int] | None:
        ys, xs = np.nonzero(rgba[:, :, 3] > 0)
        if len(xs) == 0:
            return None
        px0 = max(0, int(xs.min()) - 1)
        px1 = min(res_px, int(xs.max()) + 2)
        py0 = max(0, int(ys.min()) - 1)
        py1 = min(res_px, int(ys.max()) + 2)
        return np.ascontiguousarray(rgba[py0:py1, px0:px1, :]), px0, py0, px1, py1

    def px_box_to_bind_bounds(px0: int, py0: int, px1: int, py1: int, res_px: int, span_m: float) -> list[float]:
        return [
            q4((px0 / res_px - 0.5) * span_m),
            q4((py0 / res_px - 0.5) * span_m),
            q4((px1 / res_px - 0.5) * span_m),
            q4((py1 / res_px - 0.5) * span_m),
        ]

    def split_mesh_into_slots(
        src_mesh_obj: Any,
        arm_obj: Any,
        mod_kind: str | None = None,
    ) -> dict[str, Any]:
        """Split a character or modular mesh into canonical Rig2D slots."""
        is_modular_hair = mod_kind == "hair"
        is_modular_outfit = mod_kind == "outfit"
        me = src_mesh_obj.data
        vg_names = [g.name for g in src_mesh_obj.vertex_groups]
        mw = src_mesh_obj.matrix_world
        pel_pb = arm_obj.pose.bones.get("Bip001 Pelvis")
        neck_pb = arm_obj.pose.bones.get("Bip001 Neck")
        pel_z = (arm_obj.matrix_world @ pel_pb.head).z if pel_pb else 0.976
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

        for pi, poly in enumerate(me.polygons):
            cat = mat_cat(poly.material_index)
            poly_cat.append(cat)
            verts = list(poly.vertices)
            for vi in verts:
                poly_verts_map[vi].append(pi)
            cpos = sum((v_world[vi] for vi in verts), mathutils.Vector((0.0, 0.0, 0.0))) / len(verts)

            pw: dict[int, float] = defaultdict(float)
            has_skirt_raw = False
            has_head_or_hood_raw = False
            for vi in verts:
                for bidx, w in v_canon[vi].items():
                    pw[bidx] += w
                for rn, w in v_raw_names[vi]:
                    rlow = rn.lower()
                    if is_modular_outfit and w > 0.20 and ("head" in rlow or "cloth_head" in rlow):
                        has_head_or_hood_raw = True
                    if w > 0.15 and ("cloth_cloth_lh" not in rlow and "cloth_cloth_rh" not in rlow):
                        if any(k in rlow for k in ["skirt", "cloth_cloth", "cloth_coat", "cloth_scarf", "ribbon", "cloth_pelvis", "cloth_fl", "cloth_bl", "cloth_fr", "cloth_br"]):
                            has_skirt_raw = True
            dom_bone = max(pw.items(), key=lambda kv: kv[1])[0]

            if cat == "weapon_builtin":
                slot_polys["weapon_R"].add(pi)
                continue
            if cat == "hat":
                slot_polys["hair_front"].add(pi)
                continue
            if cat == "face":
                slot_polys["head"].add(pi)
                continue
            if cat == "skin" and all(is_preserved_neck_vert(vi) for vi in verts):
                slot_polys["head"].add(pi)
                continue
            if cat == "hair":
                hb_w = pw.get(BONE_INDEX["hair_back_1"], 0.0) + pw.get(BONE_INDEX["hair_back_2"], 0.0)
                total_w = sum(pw.values()) or 1.0
                if (hb_w / total_w) >= 0.30 or (cpos.y > 0.03 and cpos.z < neck_pos.z + 0.16):
                    slot_polys["hair_back"].add(pi)
                else:
                    slot_polys["hair_front"].add(pi)
                continue

            if is_modular_outfit and (dom_bone == BONE_INDEX["head"] or has_head_or_hood_raw):
                # Hoods above neck/ears route to outfit_hood (bone head); collars below route to torso
                if cpos.z > neck_pos.z + 0.06 and cat != "skin":
                    slot_polys["outfit_hood"].add(pi)
                else:
                    slot_polys["torso"].add(pi)
                continue

            mn = mat_names[poly.material_index] if poly.material_index < len(mat_names) else ""
            if (
                dom_bone in (BONE_INDEX["skirt_L"], BONE_INDEX["skirt_R"])
                or (has_skirt_raw and cpos.z < pel_z + 0.10)
                or (
                    ("clotha" in mn or "cloth_a" in mn or "cloth_mod" in mn)
                    and cpos.z < pel_z + 0.04
                    and dom_bone in (BONE_INDEX["pelvis"], BONE_INDEX["torso"], BONE_INDEX["thigh_L"], BONE_INDEX["thigh_R"])
                )
            ):
                if cpos.y <= 0.03:
                    slot_polys["torso_skirt"].add(pi)
                if cpos.y >= -0.03:
                    slot_polys["skirt_back"].add(pi)
                continue

            bone_to_slot = {
                BONE_INDEX["pelvis"]: "pelvis",
                BONE_INDEX["torso"]: "torso",
                BONE_INDEX["head"]: "head" if not is_modular_outfit else "torso",
                BONE_INDEX["hair_back_1"]: "hair_back",
                BONE_INDEX["hair_back_2"]: "hair_back",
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
                BONE_INDEX["skirt_L"]: "torso_skirt",
                BONE_INDEX["skirt_R"]: "torso_skirt",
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
                    if sname in ("torso_skirt", "skirt_back", "torso"):
                        cpos = sum((v_world[v] for v in me.polygons[npi].vertices), mathutils.Vector((0, 0, 0))) / len(me.polygons[npi].vertices)
                        if sname == "torso" and cpos.z < pel_z - 0.04:
                            continue
                        if (sname == "torso_skirt" and cpos.y > 0.05) or (sname == "skirt_back" and cpos.y < -0.05):
                            continue
                    ring.add(npi)

            if sname not in ("torso_skirt", "skirt_back", "hair_front", "hair_back", "outfit_hood", "weapon_R"):
                for pi, poly in enumerate(me.polygons):
                    if pi in ring or not compatible_cat(sname, poly_cat[pi]):
                        continue
                    if sname == "torso":
                        cpos = sum((v_world[v] for v in poly.vertices), mathutils.Vector((0, 0, 0))) / len(poly.vertices)
                        if cpos.z < pel_z - 0.05:
                            continue
                    if any(sum(v_canon[vi].get(tb, 0.0) for tb in target_bones) >= 0.12 for vi in poly.vertices):
                        ring.add(pi)
            expanded[sname] = ring

        part_objs: dict[str, Any] = {}
        for sname, keep_polys in expanded.items():
            if not keep_polys:
                continue
            dup = src_mesh_obj.copy()
            dup.data = src_mesh_obj.data.copy()
            dup.name = f"slot_{sname}"
            bpy.context.scene.collection.objects.link(dup)
            bm = bmesh.new()
            bm.from_mesh(dup.data)
            bm.faces.ensure_lookup_table()
            to_del = [f for i, f in enumerate(bm.faces) if i not in keep_polys]
            if to_del:
                bmesh.ops.delete(bm, geom=to_del, context="FACES")
            bm.to_mesh(dup.data)
            bm.free()
            dup.data.update()
            dup.hide_render = True
            dup.hide_viewport = True
            kept_verts = sorted({vi for pi in keep_polys for vi in me.polygons[pi].vertices})
            part_objs[sname] = {
                "obj": dup,
                "vert_indices": kept_verts,
                "v_world": v_world,
                "v_canon": v_canon,
            }
        return part_objs

    def build_weighted_mesh_2d(
        slot_name: str,
        rgba_crop: np.ndarray,
        px0: int,
        py0: int,
        px1: int,
        py1: int,
        uv_rect: tuple[float, float, float, float],
        part_info: dict[str, Any],
        actor_yaw: float,
        cam_target: mathutils.Vector,
        res_px: int,
        span_m: float,
        pose_v_world: list[mathutils.Vector] | None = None,
    ) -> dict[str, Any]:
        u0, v0, u1, v1 = uv_rect
        min_x = (px0 / res_px - 0.5) * span_m
        min_y = (py0 / res_px - 0.5) * span_m
        max_x = (px1 / res_px - 0.5) * span_m
        max_y = (py1 / res_px - 0.5) * span_m
        h, w, _ = rgba_crop.shape
        nx, ny = (3 if w < 22 else 4), (4 if h >= 16 else 3)
        alpha = rgba_crop[:, :, 3] > 0
        active_cells = []
        for iy in range(ny):
            cy0 = int(math.floor(iy * h / ny))
            cy1 = max(cy0 + 1, int(math.ceil((iy + 1) * h / ny)))
            for ix in range(nx):
                cx0 = int(math.floor(ix * w / nx))
                cx1 = max(cx0 + 1, int(math.ceil((ix + 1) * w / nx)))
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
            src_pts.append((x2, y2))
            src_ws.append(filt)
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
            items = [(b, wt) for b, wt in items if wt >= 0.02 * items[0][1]]
            s = sum(wt for _, wt in items) or 1.0
            normed = [[b, q4(wt / s)] for b, wt in items]
            residue = round(1.0 - sum(x[1] for x in normed), 4)
            normed[0][1] = q4(normed[0][1] + residue)
            return normed

        grid_vmap: dict[tuple[int, int], int] = {}
        verts: list[list[float]] = []
        weights: list[list[list[Any]]] = []
        tris: list[int] = []

        def get_vert(ix: int, iy: int) -> int:
            key = (ix, iy)
            if key in grid_vmap:
                return grid_vmap[key]
            tx, ty = ix / nx, iy / ny
            bx = q4(min_x + tx * (max_x - min_x))
            by = q4(min_y + ty * (max_y - min_y))
            u = q4(clamp(u0 + tx * (u1 - u0), 0.0, 1.0))
            v = q4(clamp(v0 + ty * (v1 - v0), 0.0, 1.0))
            idx = len(verts)
            grid_vmap[key] = idx
            verts.append([bx, by, u, v])
            weights.append(transfer_weights(bx, by))
            return idx

        for ix, iy in active_cells:
            i00, i10, i11, i01 = get_vert(ix, iy), get_vert(ix + 1, iy), get_vert(ix + 1, iy + 1), get_vert(ix, iy + 1)
            tris.extend([i00, i10, i11, i00, i11, i01])

        return {
            "uv": [q4(u0), q4(v0), q4(u1), q4(v1)],
            "bindBounds": [q4(min_x), q4(min_y), q4(max_x), q4(max_y)],
            "verts": verts,
            "tris": tris,
            "weights": weights,
        }

    class RigSampler:
        def __init__(self, arm_obj: Any, cam_center_y: float = CAM_CENTER_Y):
            self.arm = arm_obj
            self.cam_center_y = cam_center_y
            self.hr_empty = bpy.data.objects.get("ha_Hand_R")
            self.hl_empty = bpy.data.objects.get("ha_Hand_L")
            self.rest_world_mats = {pb.name: (arm_obj.matrix_world @ pb.matrix).copy() for pb in arm_obj.pose.bones}
            self.spine2_fwd_local = self._local_vec("Bip001 Spine2", mathutils.Vector((0.0, -1.0, 0.0)))
            self.head_fwd_local = self._local_vec("Bip001 Head", mathutils.Vector((0.0, -1.0, 0.0)))
            self.pelvis_fwd_local = self._local_vec("Bip001 Pelvis", mathutils.Vector((0.0, -1.0, 0.0)))
            self.head_up_local = self._local_vec("Bip001 Head", mathutils.Vector((0.0, 0.0, 1.0)))
            self.rest_pelvis_world = self._bone_pos_rest("Bip001 Pelvis")
            self.rest_bone_len3d: list[float] = [0.25] * len(BONES)
            self.bind_bones_2d: dict[str, list[list[float]]] = {}
            self.bind_len_2d: dict[str, list[float]] = {}
            self.canon_wp_bind_len_2d: dict[str, float] = {}

        def _local_vec(self, bname: str, world_dir: mathutils.Vector) -> mathutils.Vector:
            m = self.rest_world_mats.get(bname)
            return (m.to_3x3().inverted() @ world_dir).normalized() if m is not None else world_dir.copy()

        def _bone_pos_rest(self, bname: str) -> mathutils.Vector:
            m = self.rest_world_mats.get(bname)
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
            if self.hr_empty is not None:
                m_hr = self.hr_empty.matrix_world
                wp_r0 = m_hr.translation.copy()
                wp_r1 = m_hr @ tip_v
                wp_r_fwd = xf_dir(m_hr.to_3x3() @ mathutils.Vector((0.0, -1.0, 0.0)))
            else:
                wp_r0 = rha
                wp_r1 = rha_tip
                wp_r_fwd = sp2_fwd

            if self.hl_empty is not None:
                m_hl = self.hl_empty.matrix_world
                wp_l0 = m_hl.translation.copy()
                wp_l1 = m_hl @ tip_v
                wp_l_fwd = xf_dir(m_hl.to_3x3() @ mathutils.Vector((0.0, -1.0, 0.0)))
            else:
                wp_l0 = lha
                wp_l1 = lha_tip
                wp_l_fwd = sp2_fwd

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
                "pelvis": xf(pel),
                "neck": xf(neck),
                "head": xf(head),
                "hand_L_3d": wp_l0.copy(),
                "hand_R_3d": wp_r0.copy(),
                "wp_tip_3d": wp_r1.copy(),
                "pelvis_3d": pel.copy(),
                "sp2_fwd": sp2_fwd,
                "head_fwd": head_fwd,
                "pel_fwd": pel_fwd,
                "wp_r_fwd": wp_r_fwd,
                "wp_l_fwd": wp_l_fwd,
            }

        def compute_bind_bones_for_pose(self, dirs: list[str] | None = None) -> dict[str, list[list[float]]]:
            use_dirs = dirs or DIRS_8
            rest0 = self.sample_3d_joints()
            if not self.bind_bones_2d:
                for bi, (a, b) in enumerate(rest0["pairs"]):
                    self.rest_bone_len3d[bi] = max(0.05, float((b - a).length))
                tip_v = mathutils.Vector(WP_TIP_LOCAL_BL)
                for dname in DIRS_8:
                    rot_z = mathutils.Matrix.Rotation(DIR_YAW_RAD[dname], 4, "Z")
                    t0 = mathutils.Vector((0.0, 0.0, 0.0))
                    t1 = rot_z @ tip_v
                    x0, y0, _ = project_pt(t0, t0)
                    x1, y1, _ = project_pt(t1, t0)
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
                    b_list.append([q4(x0), q4(y0), q4(brot), 1.0, 1.0])
                    l_list.append(max(l2d, 0.35 * self.rest_bone_len3d[bi]))
                out_pose[dname] = b_list
                out_lens[dname] = l_list
            if not self.bind_bones_2d:
                self.bind_bones_2d = out_pose
                self.bind_len_2d = out_lens
            return out_pose

        def compute_frame_3d_and_dirs(
            self,
            clip_base_xy: mathutils.Vector | None = None,
        ) -> tuple[
            tuple[tuple[int, int, int], tuple[int, int, int], tuple[int, int, int], tuple[int, int, int], int],
            list[tuple[list[tuple[int, int, int, int, int]], list[int]]],
        ]:
            # Unrotated (yaw=0) 3D joints -> Three.js actor-local mm (bx, bz, -by)
            j0 = self.sample_3d_joints()
            pel0 = j0["pelvis_3d"]
            bxy = clip_base_xy if clip_base_xy is not None else mathutils.Vector((0.0, 0.0, 0.0))
            pel0_norm = mathutils.Vector((pel0.x - bxy.x, pel0.y - bxy.y, pel0.z))
            hl0 = j0["hand_L_3d"] - bxy
            hr0 = j0["hand_R_3d"] - bxy
            tip0 = j0["wp_tip_3d"] - bxy

            def to_mm(vx: float, vy: float, vz: float) -> tuple[int, int, int]:
                return (
                    int(clamp(round(vx * 1000.0), -32767, 32767)),
                    int(clamp(round(vy * 1000.0), -32767, 32767)),
                    int(clamp(round(vz * 1000.0), -32767, 32767)),
                )

            pel_mm = to_mm(pel0_norm.x, max(0.0, pel0_norm.z - self.rest_pelvis_world.z), -pel0_norm.y)
            hl_mm = to_mm(hl0.x, hl0.z, -hl0.y)
            hr_mm = to_mm(hr0.x, hr0.z, -hr0.y)
            tip_mm = to_mm(tip0.x, tip0.z, -tip0.y)

            spine_vec = j0["neck"] - pel0
            spine_len = max(1e-4, float(spine_vec.length))
            sz = float(spine_vec.z) / spine_len
            pose_flags = 0
            if sz < -0.52:
                pose_flags |= POSE_FLAG_INVERTED
            elif abs(sz) < 0.52 and pel0.z < 0.65:
                pose_flags |= POSE_FLAG_PRONE
            elif pel0.z < 0.45 and sz > 0.65:
                pose_flags |= POSE_FLAG_LOTUS

            dirs_packed: list[tuple[list[tuple[int, int, int, int, int]], list[int]]] = []
            slot_tie = {s: idx for idx, s in enumerate(SLOTS)}
            for dname in DIRS_8:
                rot_z = mathutils.Matrix.Rotation(DIR_YAW_RAD[dname], 4, "Z")
                j = self.sample_3d_joints(rot_z)
                live_pel = j["pelvis"]
                dz = max(0.0, float(live_pel.z - self.rest_pelvis_world.z))
                target = mathutils.Vector((live_pel.x, live_pel.y, self.cam_center_y + dz))

                torso_dir = dir_from_world_fwd(j["sp2_fwd"].x, j["sp2_fwd"].y, dname)
                head_dir = dir_from_world_fwd(j["head_fwd"].x, j["head_fwd"].y, torso_dir)
                wp_r_dir = dir_from_world_fwd(j["wp_r_fwd"].x, j["wp_r_fwd"].y, torso_dir)
                wp_l_dir = dir_from_world_fwd(j["wp_l_fwd"].x, j["wp_l_fwd"].y, torso_dir)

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

                    if bi in (BONE_INDEX["weapon_R"], BONE_INDEX["weapon_L"]) and self.hr_empty is not None:
                        bind_len = self.canon_wp_bind_len_2d[bucket]
                    else:
                        bind_len = self.bind_len_2d[bucket][bi]
                    bind_entry = self.bind_bones_2d[bucket][bi]
                    rot = math.atan2(dy, dx) if l2d > 1e-4 else bind_entry[2]
                    sx = clamp(l2d / max(bind_len, 0.05), SCALE_MIN, SCALE_MAX)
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
                    if sname == "hair_back":
                        mid = j["head"] - head_fwd_n * 0.12 - mathutils.Vector((0.0, 0.0, 0.04))
                    elif sname == "outfit_hood":
                        mid = j["head"] - head_fwd_n * 0.14 + mathutils.Vector((0.0, 0.0, 0.03))
                    elif sname == "hair_front":
                        mid = j["head"] + head_fwd_n * 0.07 + mathutils.Vector((0.0, 0.0, 0.06))
                    elif sname == "head":
                        mid = j["head"] + head_fwd_n * 0.02
                    elif sname == "torso_skirt":
                        mid = j["pelvis"] + pel_fwd_n * 0.11 - mathutils.Vector((0.0, 0.0, 0.22))
                    elif sname == "skirt_back":
                        mid = j["pelvis"] - pel_fwd_n * 0.13 - mathutils.Vector((0.0, 0.0, 0.22))
                    elif sname == "pelvis":
                        mid = j["pelvis"] + pel_fwd_n * 0.03
                    elif sname == "torso":
                        mid = mid + sp2_fwd_n * 0.02
                    elif sname in ("weapon_R", "weapon_L"):
                        mid = p0.lerp(p1, 0.38)
                    _, _, depth = project_pt(mid, target)
                    depth_items.append((depth, slot_tie[sname], sidx))
                depth_items.sort(key=lambda item: (round(item[0], 4), item[1]))
                dirs_packed.append((bposes, [item[2] for item in depth_items]))

            frame3d = (pel_mm, hl_mm, hr_mm, tip_mm, pose_flags)
            return frame3d, dirs_packed

    rig_root_snapshots: list[tuple[Any, Any, str, Any, Any, Any]] = []

    def snapshot_rig_roots(arm_obj: Any) -> None:
        rig_root_snapshots.clear()
        for obj in (arm_obj, arm_obj.parent):
            if obj is not None:
                rig_root_snapshots.append((
                    obj,
                    obj.location.copy(),
                    obj.rotation_mode,
                    obj.rotation_euler.copy(),
                    obj.rotation_quaternion.copy(),
                    obj.scale.copy(),
                ))

    def bind_action(arm_obj: Any, act: Any) -> None:
        for obj, loc, rmode, reul, rquat, sc in rig_root_snapshots:
            obj.location = loc.copy()
            obj.rotation_mode = rmode
            obj.rotation_euler = reul.copy()
            obj.rotation_quaternion = rquat.copy()
            obj.scale = sc.copy()
        for pb in arm_obj.pose.bones:
            pb.matrix_basis.identity()
        if not arm_obj.animation_data:
            arm_obj.animation_data_create()
        arm_obj.animation_data.action = act
        if hasattr(arm_obj.animation_data, "action_slot") and len(act.slots) > 0:
            arm_obj.animation_data.action_slot = act.slots[0]

    def load_actions_from_pack(pack_rel: str, actions_map: dict[str, Any]) -> None:
        old_objs = set(bpy.data.objects)
        old_acts = set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=src_ws3d_path(pack_rel))
        for a in bpy.data.actions:
            if a not in old_acts and a.name not in actions_map:
                actions_map[a.name] = a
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

    def set_natural_bind_pose(arm_obj: Any, aid: str, actions_map: dict[str, Any]) -> None:
        if aid in ("vo_mon_nam_ba026", "vo_mon_nu_dd001") and "idle_relaxed_01" in actions_map:
            bind_action(arm_obj, actions_map["idle_relaxed_01"])
        elif "idle" in actions_map:
            bind_action(arm_obj, actions_map["idle"])
        bpy.context.scene.frame_set(0)
        bpy.context.view_layer.update()

    def render_slots_for_pose(
        part_objs: dict[str, Any],
        slot_names: list[str],
        use_dirs: list[str],
        tt_obj: Any,
        arm_obj: Any,
        cam_obj: Any,
        rest_pelvis_world: mathutils.Vector,
        cam_center_y: float,
        res_px: int,
        tag_prefix: str,
        head_holdout: Any | None = None,
        ground_holdout: Any | None = None,
    ) -> dict[str, dict[str, tuple[np.ndarray, int, int, int, int]]]:
        crops: dict[str, dict[str, tuple[np.ndarray, int, int, int, int]]] = defaultdict(dict)
        if ground_holdout is not None:
            ground_holdout.hide_render = not (tag_prefix == "lotus__")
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
                cropped = crop_tile(render_tile(res_px), res_px)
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

    def build_parts_dict(
        part_objs: dict[str, Any],
        normal_crops: dict[str, dict[str, tuple[np.ndarray, int, int, int, int]]],
        pose_crops: dict[str, dict[str, dict[str, tuple[np.ndarray, int, int, int, int]]]],
        places: dict[str, tuple[int, int, int, int]],
        aw: int,
        ah: int,
        use_dirs: list[str],
        rest_pelvis_world: mathutils.Vector,
        cam_center_y: float,
        res_px: int,
        span_m: float,
        pose_verts_cache: dict[str, dict[str, list[mathutils.Vector]]],
        pose_pelvis_cache: dict[str, mathutils.Vector],
    ) -> dict[str, Any]:
        parts_meta: dict[str, Any] = {}
        for sname, pinfo in part_objs.items():
            if not normal_crops.get(sname):
                continue
            is_mesh = sname in DEFORMABLE_SLOTS

            def encode_angles(
                dmap: dict[str, tuple[np.ndarray, int, int, int, int]],
                key_prefix: str,
                pose_tag: str | None,
            ) -> dict[str, Any]:
                angles_out: dict[str, Any] = {}
                for dname in use_dirs:
                    crop_entry = dmap.get(dname)
                    used_d = dname
                    if crop_entry is None:
                        for cand in use_dirs:
                            if cand in dmap:
                                crop_entry = dmap[cand]
                                used_d = cand
                                break
                    if crop_entry is None:
                        continue
                    crop_arr, px0, py0, px1, py1 = crop_entry
                    ax0, ay0, ax1, ay1 = places[f"{key_prefix}{sname}_{used_d}"]
                    uv_rect = (ax0 / aw, ay0 / ah, ax1 / aw, ay1 / ah)
                    if is_mesh:
                        yaw = DIR_YAW_RAD[used_d]
                        base_pel = pose_pelvis_cache.get(pose_tag, rest_pelvis_world) if pose_tag else rest_pelvis_world
                        dz = max(0.0, float(base_pel.z - rest_pelvis_world.z))
                        pel = mathutils.Matrix.Rotation(yaw, 4, "Z") @ base_pel
                        p_verts = pose_verts_cache.get(pose_tag, {}).get(sname) if pose_tag else None
                        angles_out[dname] = build_weighted_mesh_2d(
                            sname, crop_arr, px0, py0, px1, py1, uv_rect, pinfo, yaw,
                            mathutils.Vector((pel.x, pel.y, cam_center_y + dz)),
                            res_px, span_m, p_verts,
                        )
                    else:
                        angles_out[dname] = {
                            "uv": [q4(uv_rect[0]), q4(uv_rect[1]), q4(uv_rect[2]), q4(uv_rect[3])],
                            "bindBounds": px_box_to_bind_bounds(px0, py0, px1, py1, res_px, span_m),
                        }
                return angles_out

            part_doc: dict[str, Any] = {
                "bone": SLOT_PRIMARY_BONE[sname],
                "kind": "mesh" if is_mesh else "rigid",
                "angles": encode_angles(normal_crops[sname], "", None),
            }
            p_over: dict[str, Any] = {}
            for ptag, p_dict in pose_crops.items():
                if p_dict.get(sname):
                    p_over[ptag] = encode_angles(p_dict[sname], f"{ptag}__", ptag)
            if p_over:
                part_doc["poseOverrides"] = p_over
            parts_meta[sname] = part_doc
        return parts_meta

    def capture_evaluated_verts(pinfo: dict[str, Any]) -> list[mathutils.Vector]:
        deps = bpy.context.evaluated_depsgraph_get()
        pobj = pinfo["obj"]
        ev = pobj.evaluated_get(deps)
        me = ev.to_mesh()
        v_map = {vi: (ev.matrix_world @ v.co).copy() for vi, v in zip(pinfo["vert_indices"], me.vertices)}
        ev.to_mesh_clear()
        # Map back indexed by full source vertex index
        full_len = len(pinfo["v_world"])
        out = [mathutils.Vector((0.0, 0.0, 0.0))] * full_len
        for vi, pt in v_map.items():
            out[vi] = pt
        return out

    def bake_actor_part(
        aid: str,
        ainfo: dict[str, Any],
        res_px: int = RES_PX,
        is_bust: bool = False,
    ) -> dict[str, Any]:
        t0 = time.time()
        use_dirs = ["south"] if is_bust else DIRS_8
        ov = PER_ACTOR_CAMERA_OVERRIDES.get(aid, {})
        cam_cy = float(ov.get("camCenterY", CAM_CENTER_Y))
        span_m = float(ov.get("spanM", SPAN_M))
        clear_scene(res_px)
        bpy.ops.import_scene.gltf(filepath=src_ws3d_path("actors", ainfo["file"]))
        remove_junk_objects()

        tt = bpy.data.objects.new("TurntableRoot", None)
        bpy.context.scene.collection.objects.link(tt)
        tt.rotation_mode = "XYZ"
        actor_root = bpy.data.objects["ActorRoot"]
        actor_root.parent = tt
        actor_root.matrix_parent_inverse.identity()

        arm = bpy.data.objects.get("Bip001") or next(o for o in bpy.data.objects if o.type == "ARMATURE")
        mesh_obj = find_main_actor_mesh(aid)
        builtin_wp = bpy.data.objects.get("hero_weapon_sword")
        if builtin_wp:
            bpy.data.objects.remove(builtin_wp, do_unlink=True)

        pbr_sub = PBR_SUBDIR_BY_ACTOR.get(aid)
        for mat in mesh_obj.data.materials:
            convert_material_flat_ambient(mat, pbr_sub)

        actions_map: dict[str, Any] = {a.name: a for a in bpy.data.actions}
        is_hero = aid in ("vo_mon_nam_ba026", "vo_mon_nu_dd001")
        is_mob = aid.startswith(("mob_", "boss_"))
        if is_hero:
            load_actions_from_pack(os.path.join("actors", "anims", "hero_anim_weapon_locomotion.glb"), actions_map)
            if not is_bust:
                load_actions_from_pack(os.path.join("actors", "anims", "hero_anim_du_tien_dao.glb"), actions_map)
                load_actions_from_pack(os.path.join("actors", "anims", "hero_anim_thieu_lam_con.glb"), actions_map)
        elif is_mob and not is_bust:
            hp = "enemy_anim_moc_nhan_hurt.glb" if aid == "mob_moc_nhan_za001" else "enemy_anim_colong_hurt.glb"
            load_actions_from_pack(os.path.join("actors", "anims", hp), actions_map)

        snapshot_rig_roots(arm)
        set_natural_bind_pose(arm, aid, actions_map)
        sampler = RigSampler(arm, cam_cy)
        bind_normal = sampler.compute_bind_bones_for_pose(use_dirs)
        cam = create_ortho_camera(mathutils.Vector((sampler.rest_pelvis_world.x, sampler.rest_pelvis_world.y, cam_cy)), span_m)
        part_objs = split_mesh_into_slots(mesh_obj, arm, None)
        head_holdout = wrap_head_holdout(part_objs["head"]["obj"] if "head" in part_objs else None)
        ground_holdout = create_ground_holdout(-0.02)

        for o in bpy.data.objects:
            if o.type == "MESH":
                o.hide_render = True

        normal_crops = render_slots_for_pose(
            part_objs, list(part_objs.keys()), use_dirs, tt, arm, cam,
            sampler.rest_pelvis_world, cam_cy, res_px, "",
            head_holdout=head_holdout, ground_holdout=ground_holdout,
        )

        pose_crops: dict[str, dict[str, dict[str, Any]]] = {}
        pose_bind_bones: dict[str, dict[str, list[list[float]]]] = {}
        pose_verts_cache: dict[str, dict[str, list[mathutils.Vector]]] = {}
        pose_pelvis_cache: dict[str, mathutils.Vector] = {}

        if not is_bust and (is_hero or is_mob):
            # Bake lotus + prone (and optional inverted) overrides
            pose_specs: list[tuple[str, str, float, list[str]]] = []
            if is_hero and "drill_noi_cong" in actions_map:
                pose_specs.append(("lotus", "drill_noi_cong", 0.0, LOTUS_OVERRIDE_SLOTS))
            elif is_mob and "rest" in actions_map:
                pose_specs.append(("lotus", "rest", 0.0, LOTUS_OVERRIDE_SLOTS))
            if "die" in actions_map:
                pose_specs.append(("prone", "die", 1.0, PRONE_OVERRIDE_SLOTS))
            if is_hero and "skill_vd_lac_tinh" in actions_map:
                pose_specs.append(("inverted", "skill_vd_lac_tinh", 0.5, INVERTED_OVERRIDE_SLOTS))

            for ptag, cname, frac, pslots in pose_specs:
                act = actions_map[cname]
                bind_action(arm, act)
                f0, f1 = float(act.frame_range[0]), float(act.frame_range[1])
                fr = f0 + frac * (f1 - f0)
                bpy.context.scene.frame_set(int(math.floor(fr)), subframe=fr - int(math.floor(fr)))
                bpy.context.view_layer.update()
                pose_bind_bones[ptag] = sampler.compute_bind_bones_for_pose(use_dirs)
                pose_pelvis_cache[ptag] = (arm.matrix_world @ arm.pose.bones["Bip001 Pelvis"].head).copy()
                pose_verts_cache[ptag] = {
                    sn: capture_evaluated_verts(part_objs[sn])
                    for sn in pslots if sn in part_objs and sn in DEFORMABLE_SLOTS
                }
                pose_crops[ptag] = render_slots_for_pose(
                    part_objs, pslots, use_dirs, tt, arm, cam,
                    sampler.rest_pelvis_world, cam_cy, res_px, f"{ptag}__",
                    head_holdout=head_holdout, ground_holdout=ground_holdout,
                )

        tiles: list[dict[str, Any]] = []
        for sname, dmap in normal_crops.items():
            for dname, (crop_arr, *_) in dmap.items():
                tiles.append({"key": f"{sname}_{dname}", "rgba": crop_arr, "w": crop_arr.shape[1], "h": crop_arr.shape[0]})
        for ptag, p_dict in pose_crops.items():
            for sname, dmap in p_dict.items():
                for dname, (crop_arr, *_) in dmap.items():
                    tiles.append({"key": f"{ptag}__{sname}_{dname}", "rgba": crop_arr, "w": crop_arr.shape[1], "h": crop_arr.shape[0]})

        quantize_tiles_and_selout(tiles)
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
        bank_id = get_bank_id_for_actor(aid, src_ws3d_path("actors", ainfo["file"]))
        doc: dict[str, Any] = {
            "schemaVersion": SCHEMA_VERSION,
            "id": aid,
            "kind": "actor",
            "bank": bank_id,
            "heightM": ainfo["heightM"],
            "camCenterY": cam_cy,
            "spanM": span_m,
            "resPx": res_px,
            "dirs": use_dirs,
            "atlas": {"image": atlas_rel, "width": aw, "height": ah, "bytes": atlas_bytes},
            "bindBones2d": bind_normal,
            "parts": parts_meta,
        }
        if pose_bind_bones:
            doc["poseBindBones2d"] = pose_bind_bones
        pbytes = write_compact_json(os.path.join(OUT_DIR, part_rel), doc)
        print(f"  [{'BUST' if is_bust else 'ACTOR'}] {aid}: {aw}x{ah} ({atlas_bytes//1024}KB PNG, {pbytes//1024}KB JSON) in {time.time()-t0:.1f}s")
        return doc

    def bake_modular_part(
        m_entry: dict[str, Any],
        actor_manifest: dict[str, Any],
        res_px: int = RES_PX,
        is_bust: bool = False,
    ) -> dict[str, Any]:
        t0 = time.time()
        pid = m_entry["id"]
        slot_kind = m_entry["slot"]  # "hair" | "outfit"
        gender = m_entry["gender"]
        target_actor = "vo_mon_nu_dd001" if gender == "female" else "vo_mon_nam_ba026"
        use_dirs = ["south"] if is_bust else DIRS_8

        clear_scene(res_px)
        bpy.ops.import_scene.gltf(filepath=src_ws3d_path("actors", actor_manifest[target_actor]["file"]))
        remove_junk_objects()
        tt = bpy.data.objects.new("TurntableRoot", None)
        bpy.context.scene.collection.objects.link(tt)
        tt.rotation_mode = "XYZ"
        actor_root = bpy.data.objects["ActorRoot"]
        actor_root.parent = tt
        actor_root.matrix_parent_inverse.identity()
        hero_arm = bpy.data.objects.get("Bip001") or next(o for o in bpy.data.objects if o.type == "ARMATURE")

        actions_map: dict[str, Any] = {a.name: a for a in bpy.data.actions}
        load_actions_from_pack(os.path.join("actors", "anims", "hero_anim_weapon_locomotion.glb"), actions_map)
        if not is_bust and slot_kind == "outfit":
            load_actions_from_pack(os.path.join("actors", "anims", "hero_anim_du_tien_dao.glb"), actions_map)
            load_actions_from_pack(os.path.join("actors", "anims", "hero_anim_thieu_lam_con.glb"), actions_map)

        # Import modular GLB and rebind via COPY_TRANSFORMS to Hero Bip001 (inherits 0.990 M / 1.09217 F scale)
        old_objs = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=src_ws3d_path("modular", m_entry["file"]))
        new_objs = [o for o in bpy.data.objects if o not in old_objs]
        mod_arm = next(o for o in new_objs if o.type == "ARMATURE")
        mod_mesh = next(o for o in new_objs if o.type == "MESH" and "icosphere" not in o.name.lower())
        remove_junk_objects()

        hero_bnames = {pb.name for pb in hero_arm.pose.bones}
        for pb in mod_arm.pose.bones:
            if pb.name in hero_bnames:
                c = pb.constraints.new("COPY_TRANSFORMS")
                c.target = hero_arm
                c.subtarget = pb.name

        for mat in mod_mesh.data.materials:
            convert_material_flat_ambient(mat, None)

        snapshot_rig_roots(hero_arm)
        set_natural_bind_pose(hero_arm, target_actor, actions_map)
        sampler = RigSampler(hero_arm, CAM_CENTER_Y)
        cam = create_ortho_camera(mathutils.Vector((sampler.rest_pelvis_world.x, sampler.rest_pelvis_world.y, CAM_CENTER_Y)), SPAN_M)
        actor_mesh = find_main_actor_mesh(target_actor)
        actor_parts = split_mesh_into_slots(actor_mesh, hero_arm, None)
        head_holdout = wrap_head_holdout(actor_parts["head"]["obj"] if "head" in actor_parts else None)
        for sn_a, ap in actor_parts.items():
            bpy.data.objects.remove(ap["obj"], do_unlink=True)
        ground_holdout = create_ground_holdout(-0.02)
        part_objs = split_mesh_into_slots(mod_mesh, hero_arm, slot_kind)

        for o in bpy.data.objects:
            if o.type == "MESH":
                o.hide_render = True

        normal_crops = render_slots_for_pose(
            part_objs, list(part_objs.keys()), use_dirs, tt, hero_arm, cam,
            sampler.rest_pelvis_world, CAM_CENTER_Y, res_px, "",
            head_holdout=head_holdout, ground_holdout=ground_holdout,
        )

        pose_crops: dict[str, dict[str, dict[str, Any]]] = {}
        pose_verts_cache: dict[str, dict[str, list[mathutils.Vector]]] = {}
        pose_pelvis_cache: dict[str, mathutils.Vector] = {}
        if not is_bust and slot_kind == "outfit":
            pose_specs = []
            if "drill_noi_cong" in actions_map:
                pose_specs.append(("lotus", "drill_noi_cong", 0.0, LOTUS_OVERRIDE_SLOTS))
            if "die" in actions_map:
                pose_specs.append(("prone", "die", 1.0, PRONE_OVERRIDE_SLOTS))
            if "skill_vd_lac_tinh" in actions_map:
                pose_specs.append(("inverted", "skill_vd_lac_tinh", 0.5, INVERTED_OVERRIDE_SLOTS))
            for ptag, cname, frac, pslots in pose_specs:
                act = actions_map[cname]
                bind_action(hero_arm, act)
                f0, f1 = float(act.frame_range[0]), float(act.frame_range[1])
                fr = f0 + frac * (f1 - f0)
                bpy.context.scene.frame_set(int(math.floor(fr)), subframe=fr - int(math.floor(fr)))
                bpy.context.view_layer.update()
                pose_pelvis_cache[ptag] = (hero_arm.matrix_world @ hero_arm.pose.bones["Bip001 Pelvis"].head).copy()
                pose_verts_cache[ptag] = {
                    sn: capture_evaluated_verts(part_objs[sn])
                    for sn in pslots if sn in part_objs and sn in DEFORMABLE_SLOTS
                }
                pose_crops[ptag] = render_slots_for_pose(
                    part_objs, pslots, use_dirs, tt, hero_arm, cam,
                    sampler.rest_pelvis_world, CAM_CENTER_Y, res_px, f"{ptag}__",
                    head_holdout=head_holdout, ground_holdout=ground_holdout,
                )

        tiles: list[dict[str, Any]] = []
        for sname, dmap in normal_crops.items():
            for dname, (crop_arr, *_) in dmap.items():
                tiles.append({"key": f"{sname}_{dname}", "rgba": crop_arr, "w": crop_arr.shape[1], "h": crop_arr.shape[0]})
        for ptag, p_dict in pose_crops.items():
            for sname, dmap in p_dict.items():
                for dname, (crop_arr, *_) in dmap.items():
                    tiles.append({"key": f"{ptag}__{sname}_{dname}", "rgba": crop_arr, "w": crop_arr.shape[1], "h": crop_arr.shape[0]})

        quantize_tiles_and_selout(tiles)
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
            sampler.rest_pelvis_world, CAM_CENTER_Y, res_px, SPAN_M, pose_verts_cache, pose_pelvis_cache,
        )

        if slot_kind == "hair":
            replaces_slots = ["hair_back", "hair_front"]
        else:
            # Replace torso/limbs/skirts, plus hands/feet/hood ONLY when present in this outfit
            core_body = [
                "torso", "torso_skirt", "skirt_back", "pelvis",
                "upperarm_L", "forearm_L", "upperarm_R", "forearm_R",
                "thigh_L", "calf_L", "thigh_R", "calf_R",
            ]
            replaces_slots = [s for s in core_body]
            for opt in ("hand_L", "hand_R", "foot_L", "foot_R", "outfit_hood"):
                if opt in parts_meta:
                    replaces_slots.append(opt)

        part_rel = f"parts/{sub_dir}/{pid}.rig2d.json"
        doc: dict[str, Any] = {
            "schemaVersion": SCHEMA_VERSION,
            "id": pid,
            "kind": slot_kind,
            "gender": gender,
            "targetActor": target_actor,
            "replacesSlots": replaces_slots,
            "resPx": res_px,
            "dirs": use_dirs,
            "atlas": {"image": atlas_rel, "width": aw, "height": ah, "bytes": atlas_bytes},
            "parts": parts_meta,
        }
        pbytes = write_compact_json(os.path.join(OUT_DIR, part_rel), doc)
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
            convert_material_flat_ambient(mat, None)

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
            cropped = crop_tile(render_tile(RES_PX), RES_PX)
            if cropped is not None:
                crops[dname] = cropped
            rot_z = mathutils.Matrix.Rotation(yaw, 4, "Z")
            t1 = rot_z @ tip_v
            x1, y1, _ = project_pt(t1, origin)
            rot_wp = math.atan2(y1, x1) if math.hypot(x1, y1) > 1e-4 else (-math.pi * 0.5)
            bind_bones[dname] = [0.0, 0.0, q4(rot_wp), 1.0, 1.0]
            if wp_id == "wp3001a_saber":
                gx, gy, _ = project_pt(rot_z @ mathutils.Vector(SABER_GUARD_LOCAL_BL), origin)
                tx, ty, _ = project_pt(rot_z @ mathutils.Vector(SABER_TIP_LOCAL_BL), origin)
                blade_span_bind[dname] = [q4(gx), q4(gy), q4(tx), q4(ty)]

        tiles = [
            {"key": dname, "rgba": arr, "w": arr.shape[1], "h": arr.shape[0]}
            for dname, (arr, *_) in crops.items()
        ]
        quantize_tiles_and_selout(tiles)
        t_by_key = {t["key"]: t["rgba"] for t in tiles}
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
                        crop_entry = crops[cand]
                        used_d = cand
                        break
            if crop_entry is None:
                continue
            _, px0, py0, px1, py1 = crop_entry
            ax0, ay0, ax1, ay1 = places[used_d]
            angles_out[dname] = {
                "uv": [q4(ax0 / aw), q4(ay0 / ah), q4(ax1 / aw), q4(ay1 / ah)],
                "bindBounds": px_box_to_bind_bounds(px0, py0, px1, py1, RES_PX, SPAN_M),
            }

        part_rel = f"parts/weapons/{wp_id}.rig2d.json"
        doc: dict[str, Any] = {
            "schemaVersion": SCHEMA_VERSION,
            "id": wp_id,
            "kind": "weapon",
            "resPx": RES_PX,
            "dirs": DIRS_8,
            "atlas": {"image": atlas_rel, "width": aw, "height": ah, "bytes": atlas_bytes},
            "bindBones2d": bind_bones,
            "parts": {
                "weapon": {"bone": BONE_INDEX["weapon_R"], "kind": "rigid", "angles": angles_out},
            },
        }
        if blade_span_bind:
            doc["bladeSpanBind"] = blade_span_bind
        write_compact_json(os.path.join(OUT_DIR, part_rel), doc)
        print(f"  [WEAPON] {wp_id}: {aw}x{ah} ({atlas_bytes//1024}KB PNG) in {time.time()-t0:.1f}s")
        return doc

    def bake_clip_bank(bank_id: str, bspec: dict[str, Any], actor_manifest: dict[str, Any]) -> None:
        t0 = time.time()
        aid = bspec["actorId"]
        ov = PER_ACTOR_CAMERA_OVERRIDES.get(aid, {})
        cam_cy = float(ov.get("camCenterY", CAM_CENTER_Y))
        clear_scene(RES_PX)
        bpy.ops.import_scene.gltf(filepath=src_ws3d_path("actors", actor_manifest[aid]["file"]))
        remove_junk_objects()
        arm = bpy.data.objects.get("Bip001") or next(o for o in bpy.data.objects if o.type == "ARMATURE")
        actions_map: dict[str, Any] = {a.name: a for a in bpy.data.actions}
        for pname in bspec["extraPacks"]:
            load_actions_from_pack(os.path.join("actors", "anims", pname), actions_map)

        snapshot_rig_roots(arm)
        set_natural_bind_pose(arm, aid, actions_map)
        sampler = RigSampler(arm, cam_cy)
        sampler.compute_bind_bones_for_pose(DIRS_8)

        clips_meta: list[dict[str, Any]] = []
        frames_3d: list[Any] = []
        frames_dir: list[Any] = []

        for cid, pack_abs in bspec["clips"]:
            dur = glb_clip_duration_sec(pack_abs, cid)
            act = actions_map[cid]
            bind_action(arm, act)
            f_start, f_end = float(act.frame_range[0]), float(act.frame_range[1])
            loop = is_repeating_clip_key(cid)
            if loop:
                n_frames = max(4, int(round(dur * STEPPED_FPS)))
            else:
                n_frames = max(2, int(round(dur * STEPPED_FPS)) + 1)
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
                f3d, fdirs = sampler.compute_frame_3d_and_dirs(clip_base_xy)
                frames_3d.append(f3d)
                frames_dir.extend(fdirs)

            clips_meta.append({
                "id": cid,
                "loop": loop,
                "frameCount": n_frames,
                "durationMs": stepped_dur_ms,
                "firstFrameIdx": first_idx,
            })

        out_bin = os.path.join(BANKS_DIR, f"{bank_id}.rig2d.bin")
        bbytes = write_bank_binary(out_bin, clips_meta, frames_3d, frames_dir)
        print(f"  [BANK] {bank_id}: {len(clips_meta)} clips, {len(frames_3d)}f ({bbytes//1024}KB) in {time.time()-t0:.1f}s")

    actor_manifest = load_actor_manifest()
    modular_manifest = load_modular_manifest()
    mod_by_id = {m["id"]: m for m in modular_manifest}
    bank_specs = build_bank_specs(actor_manifest)

    # Build task list
    tasks: list[tuple[str, Any]] = []
    if args.stage1:
        tasks = [
            ("actor", "vo_mon_nam_ba026"),
            ("actor", "vo_mon_nu_dd001"),
            ("actor", "boss_tam_ma_tong_su"),
            ("modular", "outfit_ba007"),
            ("modular", "outfit_da011"),
            ("modular", "hair_ba007"),
            ("modular", "hair_da001"),
            ("weapon", "wp4002a_staff"),
            ("bust_actor", "vo_mon_nam_ba026"),
            ("bust_actor", "vo_mon_nu_dd001"),
            ("bust_mod", "hair_ba007"),
            ("bust_mod", "outfit_da011"),
            ("bank", "hero_male"),
            ("bank", "hero_female"),
            ("bank", "boss_tam_ma"),
        ]
    else:
        for aid in actor_manifest:
            tasks.append(("actor", aid))
        for m in modular_manifest:
            tasks.append(("modular", m["id"]))
        for wid in WEAPON_IDS:
            tasks.append(("weapon", wid))
        for aid in ("vo_mon_nam_ba026", "vo_mon_nu_dd001"):
            tasks.append(("bust_actor", aid))
        for m in modular_manifest:
            if m["slot"] == "hair" or m["id"] in ACTIVE_ORIGIN_OUTFIT_IDS:
                tasks.append(("bust_mod", m["id"]))
        for bid in bank_specs:
            tasks.append(("bank", bid))

    if getattr(args, "only_id", ""):
        allow = {s.strip() for s in args.only_id.split(",") if s.strip()}
        tasks = [t for t in tasks if t[1] in allow]

    # Shard tasks across workers (cost-balanced round-robin sorting banks/actors first)
    my_tasks = [t for idx, t in enumerate(tasks) if idx % args.num_workers == args.worker]
    print(f"[Worker {args.worker}/{args.num_workers}] Executing {len(my_tasks)}/{len(tasks)} tasks...")

    for kind, item_id in my_tasks:
        if kind == "actor":
            bake_actor_part(item_id, actor_manifest[item_id], RES_PX, False)
        elif kind == "modular":
            bake_modular_part(mod_by_id[item_id], actor_manifest, RES_PX, False)
        elif kind == "weapon":
            bake_weapon_part(item_id)
        elif kind == "bust_actor":
            bake_actor_part(item_id, actor_manifest[item_id], BUST_RES_PX, True)
        elif kind == "bust_mod":
            bake_modular_part(mod_by_id[item_id], actor_manifest, BUST_RES_PX, True)
        elif kind == "bank":
            bake_clip_bank(item_id, bank_specs[item_id], actor_manifest)

    try:
        if os.path.exists(tmp_render_path):
            os.remove(tmp_render_path)
        os.rmdir(tmp_dir)
    except OSError:
        pass
    print(f"[Worker {args.worker}] Done in {time.time() - t_start:.1f}s")


def finalize_manifest(stage1_only: bool = False) -> None:
    """Assemble compact <15 KB root index manifest.json from baked parts and banks."""
    actor_manifest = load_actor_manifest()
    modular_manifest = load_modular_manifest()
    bank_specs = build_bank_specs(actor_manifest)

    actors_idx: dict[str, Any] = {}
    for aid in actor_manifest:
        pabs = os.path.join(PARTS_DIR, "actors", f"{aid}.rig2d.json")
        if not os.path.isfile(pabs):
            if stage1_only:
                continue
            raise FileNotFoundError(f"Missing baked actor part: {pabs}")
        with open(pabs, "r", encoding="utf-8") as f:
            doc = json.load(f)
        entry: dict[str, Any] = {
            "part": f"parts/actors/{aid}.rig2d.json",
            "bank": doc["bank"],
            "heightM": doc["heightM"],
        }
        if abs(doc.get("camCenterY", CAM_CENTER_Y) - CAM_CENTER_Y) > 1e-4:
            entry["camCenterY"] = doc["camCenterY"]
        if abs(doc.get("spanM", SPAN_M) - SPAN_M) > 1e-4:
            entry["spanM"] = doc["spanM"]
        actors_idx[aid] = entry

    modular_idx: dict[str, Any] = {}
    for m in modular_manifest:
        pid = m["id"]
        pabs = os.path.join(PARTS_DIR, "modular", f"{pid}.rig2d.json")
        if not os.path.isfile(pabs):
            if stage1_only:
                continue
            raise FileNotFoundError(f"Missing baked modular part: {pabs}")
        with open(pabs, "r", encoding="utf-8") as f:
            doc = json.load(f)
        modular_idx[pid] = {
            "part": f"parts/modular/{pid}.rig2d.json",
            "slot": m["slot"],
            "gender": m["gender"],
        }

    weapons_idx: dict[str, Any] = {}
    for wid in WEAPON_IDS:
        pabs = os.path.join(PARTS_DIR, "weapons", f"{wid}.rig2d.json")
        if not os.path.isfile(pabs):
            if stage1_only:
                continue
            raise FileNotFoundError(f"Missing baked weapon part: {pabs}")
        weapons_idx[wid] = {
            "part": f"parts/weapons/{wid}.rig2d.json",
        }

    busts_idx: dict[str, Any] = {}
    if os.path.isdir(os.path.join(PARTS_DIR, "busts")):
        for fn in sorted(os.listdir(os.path.join(PARTS_DIR, "busts"))):
            if not fn.endswith(".rig2d.json"):
                continue
            bid = fn[: -len(".rig2d.json")]
            with open(os.path.join(PARTS_DIR, "busts", fn), "r", encoding="utf-8") as f:
                doc = json.load(f)
            busts_idx[bid] = {
                "part": f"parts/busts/{fn}",
                "kind": doc["kind"],
                "resPx": doc["resPx"],
            }

    clip_sets: dict[str, list[str]] = {
        "hero": [cid for cid, _ in bank_specs["hero_male"]["clips"]],
        "mob_za001": [cid for cid, _ in bank_specs["mob_za001"]["clips"]],
        "mob_colong": [cid for cid, _ in bank_specs["mob_bc003"]["clips"]],
        "npc": ["idle", "talk"],
    }

    banks_idx: dict[str, Any] = {}
    for bid, bspec in bank_specs.items():
        babs = os.path.join(BANKS_DIR, f"{bid}.rig2d.bin")
        if not os.path.isfile(babs):
            if stage1_only:
                continue
            raise FileNotFoundError(f"Missing baked binary bank: {babs}")
        hdr = read_bank_binary_header(babs)
        banks_idx[bid] = {
            "file": f"banks/{bid}.rig2d.bin",
            "bytes": hdr["bytes"],
            "frameCount": hdr["totalFrames"],
            "clipCount": hdr["clipCount"],
            "clipSet": bspec["clipSet"],
        }

    manifest = {
        "schemaVersion": SCHEMA_VERSION,
        "spanM": SPAN_M,
        "resPx": RES_PX,
        "bustResPx": BUST_RES_PX,
        "camCenterY": CAM_CENTER_Y,
        "camElevDeg": CAM_ELEV_DEG,
        "steppedFps": STEPPED_FPS,
        "dirs": DIRS_8,
        "bones": BONES,
        "boneParents": BONE_PARENTS,
        "slots": SLOTS,
        "clipSets": clip_sets,
        "banks": banks_idx,
        "actors": actors_idx,
        "modular": modular_idx,
        "weapons": weapons_idx,
        "busts": busts_idx,
    }
    mbytes = write_compact_json(os.path.join(OUT_DIR, "manifest.json"), manifest)
    print(f"[Manifest] Wrote manifest.json ({mbytes} bytes / {mbytes/1024:.2f} KB)")


def audit_rig2d_v3(stage1_only: bool = False) -> None:
    mpath = os.path.join(OUT_DIR, "manifest.json")
    with open(mpath, "r", encoding="utf-8") as f:
        manifest = json.load(f)
    mbytes = os.path.getsize(mpath)
    assert manifest["schemaVersion"] == SCHEMA_VERSION
    assert manifest["dirs"] == DIRS_8
    assert len(manifest["bones"]) == 21
    assert len(manifest["slots"]) == 22
    assert mbytes < 15 * 1024, f"manifest.json exceeds 15KB budget: {mbytes}"

    if not stage1_only:
        assert len(manifest["actors"]) == 39, f"Expected 39 actors, got {len(manifest['actors'])}"
        assert len(manifest["modular"]) == 28, f"Expected 28 modular, got {len(manifest['modular'])}"
        assert len(manifest["weapons"]) == 5, f"Expected 5 weapons, got {len(manifest['weapons'])}"
        assert len(manifest["busts"]) == 22, f"Expected 22 busts, got {len(manifest['busts'])}"
        assert len(manifest["banks"]) == 8, f"Expected 8 banks, got {len(manifest['banks'])}"

    total_png_bytes = 0
    total_json_bytes = mbytes
    total_bin_bytes = 0

    def check_png(rel_img: str, label: str) -> int:
        p = os.path.join(OUT_DIR, rel_img)
        arr = read_png_rgba_top_down(p)
        a = arr[:, :, 3]
        assert np.all((a == 0) | (a == 255)), f"{label} non-binary alpha"
        vis = arr[a == 255][:, :3]
        assert len(vis) > 0, f"{label} empty atlas"
        assert not np.any((vis[:, 0] > 160) & (vis[:, 2] > 160) & (vis[:, 1] < 100)), f"{label} magenta pixel"
        assert not np.any((vis[:, 0] == 0) & (vis[:, 1] == 0) & (vis[:, 2] == 0)), f"{label} pure black pixel"
        ucols = len({tuple(int(x) for x in px) for px in vis})
        assert ucols <= 48, f"{label} palette count {ucols} > 48"
        return os.path.getsize(p)

    for grp in ("actors", "modular", "weapons", "busts"):
        for pid, meta in manifest[grp].items():
            pabs = os.path.join(OUT_DIR, meta["part"])
            total_json_bytes += os.path.getsize(pabs)
            with open(pabs, "r", encoding="utf-8") as pf:
                pdoc = json.load(pf)
            assert pdoc["schemaVersion"] == SCHEMA_VERSION
            # Check hair_back has no torso bone weights
            hb = pdoc["parts"].get("hair_back")
            if hb:
                for d, aent in hb["angles"].items():
                    for wlist in aent.get("weights", []):
                        for wb, _ in wlist:
                            assert wb != BONE_INDEX["torso"], f"{pid} hair_back still references torso bone in {d}"
            # Check outfit_ba007 hood never overwrites head
            if grp == "modular" and meta.get("slot") == "outfit":
                assert "head" not in pdoc["parts"], f"{pid} outfit illegally overwrote head slot"
            atlas_rel = meta.get("atlas") or meta["part"].replace("parts/", "atlases/", 1).replace(
                ".rig2d.json", "_bust.png" if grp == "busts" else ".png"
            )
            assert atlas_rel == pdoc["atlas"]["image"], f"{grp}/{pid} derived atlas mismatch: {atlas_rel} != {pdoc['atlas']['image']}"
            total_png_bytes += check_png(atlas_rel, f"{grp}/{pid}")

    for bid, bmeta in manifest["banks"].items():
        babs = os.path.join(OUT_DIR, bmeta["file"])
        hdr = read_bank_binary_header(babs)
        total_bin_bytes += hdr["bytes"]
        expected_clips = set(manifest["clipSets"][bmeta["clipSet"]])
        assert set(hdr["clips"].keys()) == expected_clips, f"Bank {bid} clip set mismatch"
        for cid, cm in hdr["clips"].items():
            assert cm["loop"] == is_repeating_clip_key(cid), f"Bank {bid} clip {cid} loop mismatch"

    print(
        f"[AUDIT PASS] manifest={mbytes/1024:.2f}KB | JSON={total_json_bytes/1024/1024:.2f}MB | "
        f"PNG={total_png_bytes/1024/1024:.2f}MB | BIN={total_bin_bytes/1024/1024:.2f}MB | "
        f"TOTAL={(total_json_bytes+total_png_bytes+total_bin_bytes)/1024/1024:.2f}MB"
    )


# ---------------------------------------------------------------------------
# Pure-2D Software Rig2D Compositor for Contact Sheet Verification
# ---------------------------------------------------------------------------
def render_rig2d_pose_image(
    actor_id: str,
    clip_id: str,
    dir_name: str,
    frame_idx: int | float,
    hair_id: str | None = None,
    outfit_id: str | None = None,
    weapon_r_id: str | None = None,
    use_bust: bool = False,
) -> np.ndarray:
    """Compose a Rig2D frame using exact v3 JSON + .rig2d.bin + PNG atlases (104px or 208px) + 1px ink border."""
    with open(os.path.join(OUT_DIR, "manifest.json"), "r", encoding="utf-8") as f:
        manifest = json.load(f)

    def load_part(rel: str) -> tuple[dict[str, Any], np.ndarray]:
        with open(os.path.join(OUT_DIR, rel), "r", encoding="utf-8") as f:
            doc = json.load(f)
        img = read_png_rgba_top_down(os.path.join(OUT_DIR, doc["atlas"]["image"]))
        # Convert image array to bottom-up for UV convention (flipY=True in Three.js)
        return doc, np.ascontiguousarray(img[::-1])

    actor_rel = manifest["busts"][actor_id]["part"] if use_bust else manifest["actors"][actor_id]["part"]
    actor_doc, actor_tex = load_part(actor_rel)
    res_px = int(actor_doc["resPx"])
    span_m = float(actor_doc.get("spanM", manifest["spanM"]))
    bank_id = actor_doc["bank"]

    # Read binary frame from bank
    with open(os.path.join(OUT_DIR, manifest["banks"][bank_id]["file"]), "rb") as bf:
        bdata = bf.read()
    _, _, dcnt, bcnt, scnt, _, ccnt, _, foff, fdoff = struct.unpack("<4sHBBBBHIII", bdata[:24])
    pos = 24
    clips = {}
    for _ in range(ccnt):
        ilen = bdata[pos]; pos += 1
        cid = bdata[pos : pos + ilen].decode("ascii"); pos += ilen
        flags, _, fcnt, dms, fidx = struct.unpack("<BBHII", bdata[pos : pos + 12]); pos += 12
        clips[cid] = (fcnt, fidx)
    fcnt, fidx = clips[clip_id]
    fi = int(round(frame_idx * (fcnt - 1))) if isinstance(frame_idx, float) and 0.0 <= frame_idx <= 1.0 else int(frame_idx)
    fi = max(0, min(fcnt - 1, fi))
    f3d_off = foff + (fidx + fi) * 26
    pose_flags = bdata[f3d_off + 24]
    fd_stride = bcnt * 8 + scnt
    fd_off = fdoff + ((fidx + fi) * dcnt + DIR_INDEX[dir_name]) * fd_stride

    bone_mats: list[np.ndarray] = []
    bone_dirs: list[str] = []
    for bi in range(bcnt):
        xm, ym, rs15, sxp, bdi = struct.unpack_from("<3hBB", bdata, fd_off + bi * 8)
        x, y = xm * 0.0001, ym * 0.0001
        rot = rs15 * (math.pi / 32767.0)
        sx = sxp * 0.01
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
                m = np.array([[c * bsx, -s * bsy, bx], [s * bsx, c * bsy, by], [0.0, 0.0, 1.0]], dtype=np.float32)
                lst.append(np.linalg.inv(m))
            out[d] = lst
        return out

    inv_normal = inv_binds(actor_doc["bindBones2d"])
    inv_poses = {k: inv_binds(v) for k, v in actor_doc.get("poseBindBones2d", {}).items()}

    # Active slot map (base + hair + outfit + weapon_R)
    active_slots: dict[str, tuple[dict[str, Any], np.ndarray]] = {
        sn: (part, actor_tex) for sn, part in actor_doc["parts"].items()
    }
    for mid in (outfit_id, hair_id):
        if not mid or mid == "default":
            continue
        mrel = manifest["busts"][mid]["part"] if (use_bust and mid in manifest["busts"]) else manifest["modular"][mid]["part"]
        mdoc, mtex = load_part(mrel)
        for rs in mdoc.get("replacesSlots", []):
            active_slots.pop(rs, None)
        for sn, part in mdoc["parts"].items():
            active_slots[sn] = (part, mtex)

    if weapon_r_id and not use_bust:
        wdoc, wtex = load_part(manifest["weapons"][weapon_r_id]["part"])
        winv = inv_binds({d: [b] for d, b in wdoc["bindBones2d"].items()})
        active_slots["weapon_R"] = (wdoc["parts"]["weapon"], wtex)
    else:
        winv = None

    canvas = np.zeros((res_px, res_px, 4), dtype=np.uint8)

    def sample_tex(tex: np.ndarray, u: float, v: float) -> np.ndarray:
        th, tw, _ = tex.shape
        tx = max(0, min(tw - 1, int(u * tw)))
        ty = max(0, min(th - 1, int(v * th)))
        return tex[ty, tx]

    def raster_tri(p0: tuple[float, float, float, float], p1: tuple[float, float, float, float], p2: tuple[float, float, float, float], tex: np.ndarray) -> None:
        # Convert meter coords to pixel space
        def to_px(x: float, y: float) -> tuple[float, float]:
            return (x / span_m + 0.5) * res_px, (y / span_m + 0.5) * res_px
        x0, y0 = to_px(p0[0], p0[1]); x1, y1 = to_px(p1[0], p1[1]); x2, y2 = to_px(p2[0], p2[1])
        xmin = max(0, int(math.floor(min(x0, x1, x2))))
        xmax = min(res_px - 1, int(math.ceil(max(x0, x1, x2))))
        ymin = max(0, int(math.floor(min(y0, y1, y2))))
        ymax = min(res_px - 1, int(math.ceil(max(y0, y1, y2))))
        area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)
        if abs(area) < 1e-6:
            return
        inv_a = 1.0 / area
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
                    col = sample_tex(tex, u, v)
                    if col[3] >= 128:
                        canvas[py, px] = col

    for si in slot_order:
        sname = SLOTS[si]
        entry = active_slots.get(sname)
        if entry is None:
            continue
        part, tex = entry
        bidx = part["bone"]
        angle_dir = bone_dirs[bidx] if bidx < len(bone_dirs) else dir_name
        pover = part.get("poseOverrides", {})
        pose_key = None
        if (pose_flags & POSE_FLAG_PRONE) and angle_dir in pover.get("prone", {}):
            pose_key = "prone"
        elif (pose_flags & POSE_FLAG_LOTUS) and angle_dir in pover.get("lotus", {}):
            pose_key = "lotus"
        elif (pose_flags & POSE_FLAG_INVERTED) and angle_dir in pover.get("inverted", {}):
            pose_key = "inverted"

        angle_data = pover[pose_key][angle_dir] if pose_key else part["angles"].get(angle_dir)
        if angle_data is None:
            continue
        if sname == "weapon_R" and winv is not None:
            inv_table = {bi: winv[angle_dir][0] for bi in range(bcnt)}
        elif pose_key and pose_key in inv_poses:
            inv_table = inv_poses[pose_key][angle_dir]
        else:
            inv_table = inv_normal[angle_dir]

        if part["kind"] == "mesh" and "verts" in angle_data:
            tverts = []
            for bx, by, u, v in angle_data["verts"]:
                tverts.append([bx, by, u, v])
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
                if w_sum > 1e-6:
                    tverts[vi] = (px_sum / w_sum, py_sum / w_sum, u, v)
            tris = angle_data["tris"]
            for ti in range(0, len(tris), 3):
                raster_tri(tuple(tverts[tris[ti]]), tuple(tverts[tris[ti + 1]]), tuple(tverts[tris[ti + 2]]), tex)
        else:
            dm = bone_mats[bidx] @ inv_table[bidx]
            u0, v0, u1, v1 = angle_data["uv"]
            x0, y0, x1, y1 = angle_data["bindBounds"]
            pts = []
            for cx, cy, cu, cv in ((x0, y0, u0, v0), (x1, y0, u1, v0), (x1, y1, u1, v1), (x0, y1, u0, v1)):
                pts.append((float(dm[0, 0] * cx + dm[0, 1] * cy + dm[0, 2]), float(dm[1, 0] * cx + dm[1, 1] * cy + dm[1, 2]), cu, cv))
            raster_tri(pts[0], pts[1], pts[2], tex)
            raster_tri(pts[0], pts[2], pts[3], tex)

    # Apply 1px #1b1613 ink border identical to RIG2D_OUTLINE_FRAG
    out_td = np.ascontiguousarray(canvas[::-1]).copy()
    alpha = out_td[:, :, 3] >= 128
    pad = np.pad(alpha, 1, mode="constant", constant_values=False)
    edge = (~alpha) & (pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:])
    out_td[edge] = np.array([27, 22, 19, 255], dtype=np.uint8)
    return out_td


def build_contact_sheet(cells: list[tuple[str, np.ndarray, int]], out_path: str, cols: int = 6) -> None:
    from PIL import Image, ImageDraw
    cell_w, cell_h = 220, 240
    rows = (len(cells) + cols - 1) // cols
    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), (42, 46, 52, 255))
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
        draw.rectangle([ox + 2, oy + 2, ox + cell_w - 3, oy + cell_h - 3], outline=(90, 96, 108, 255))
        draw.text((ox + 8, oy + cell_h - 18), label[:32], fill=(240, 234, 218, 255))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    sheet.save(out_path)
    print(f"[Proof] Saved contact sheet: {out_path} ({sheet.width}x{sheet.height})")


def render_stage1_smoke_sheet(out_path: str) -> None:
    cells: list[tuple[str, np.ndarray, int]] = [
        ("ba026+ba007 S", render_rig2d_pose_image("vo_mon_nam_ba026", "idle_relaxed_01", "south", 0, "hair_ba007", "outfit_ba007"), 2),
        ("ba026+ba007 SE", render_rig2d_pose_image("vo_mon_nam_ba026", "idle_relaxed_01", "south-east", 0, "hair_ba007", "outfit_ba007"), 2),
        ("ba026+ba007 N", render_rig2d_pose_image("vo_mon_nam_ba026", "idle_relaxed_01", "north", 0, "hair_ba007", "outfit_ba007"), 2),
        ("dd001+da011 S", render_rig2d_pose_image("vo_mon_nu_dd001", "idle_relaxed_01", "south", 0, "hair_da001", "outfit_da011"), 2),
        ("dd001+da011 E", render_rig2d_pose_image("vo_mon_nu_dd001", "idle_relaxed_01", "east", 0, "hair_da001", "outfit_da011"), 2),
        ("dd001+da011 NW", render_rig2d_pose_image("vo_mon_nu_dd001", "idle_relaxed_01", "north-west", 0, "hair_da001", "outfit_da011"), 2),
        ("ba026+staff idle", render_rig2d_pose_image("vo_mon_nam_ba026", "combat_idle_staff", "south-east", 0, None, None, "wp4002a_staff"), 2),
        ("staff hoanh_tao", render_rig2d_pose_image("vo_mon_nam_ba026", "skill_vd_hoanh_tao", "south", 0.45, None, None, "wp4002a_staff"), 2),
        ("staff lac_tinh", render_rig2d_pose_image("vo_mon_nam_ba026", "skill_vd_lac_tinh", "south", 0.50, None, None, "wp4002a_staff"), 2),
        ("lotus drill", render_rig2d_pose_image("vo_mon_nam_ba026", "drill_noi_cong", "south-east", 0, "hair_ba007", "outfit_ba007"), 2),
        ("die prone", render_rig2d_pose_image("vo_mon_nu_dd001", "die", "east", 1.0, "hair_da001", "outfit_da011"), 2),
        ("boss idle S", render_rig2d_pose_image("boss_tam_ma_tong_su", "idle", "south", 0), 2),
        ("boss atk SE", render_rig2d_pose_image("boss_tam_ma_tong_su", "attack", "south-east", 0.45), 2),
        ("boss atk NE", render_rig2d_pose_image("boss_tam_ma_tong_su", "attack", "north-east", 0.45), 2),
        ("bust M 2x 208", render_rig2d_pose_image("vo_mon_nam_ba026", "idle_relaxed_07", "south", 0, "hair_ba007", None, None, True), 1),
        ("bust F+da011 2x", render_rig2d_pose_image("vo_mon_nu_dd001", "idle_relaxed_01", "south", 0, None, "outfit_da011", None, True), 1),
    ]
    build_contact_sheet(cells, out_path, cols=4)


def render_full_roster_sheet(out_path: str) -> None:
    cells: list[tuple[str, np.ndarray, int]] = []
    # 8-dir hero turnaround
    for d in DIRS_8:
        cells.append((f"heroM {d}", render_rig2d_pose_image("vo_mon_nam_ba026", "stance_sword_taiji", d, 0, "hair_ba018", "outfit_ba018", "wp2001a_sword"), 2))
    # Mobs + Boss + Staff + Saber + Dual Dagger + Flute + Lotus + Die
    cells.extend([
        ("boss atk S", render_rig2d_pose_image("boss_tam_ma_tong_su", "attack", "south", 0.45), 2),
        ("moc_nhan", render_rig2d_pose_image("mob_moc_nhan_za001", "hurt_colong_b1", "south-east", 0.4), 2),
        ("son_tac", render_rig2d_pose_image("mob_son_tac_bc003", "attack", "south-west", 0.4), 2),
        ("ba026+saber", render_rig2d_pose_image("vo_mon_nam_ba026", "combat_idle_saber", "south-east", 0, "hair_ba001", "outfit_ba001", "wp3001a_saber"), 2),
        ("dd001+flute", render_rig2d_pose_image("vo_mon_nu_dd001", "combat_idle_dual", "south", 0, "hair_db016", "outfit_db018", "wp_flute"), 2),
        ("dd001+dagger", render_rig2d_pose_image("vo_mon_nu_dd001", "combat_idle_dual", "south-east", 0, "hair_da002", "outfit_da011", "wp_dagger"), 2),
        ("lotus ba007", render_rig2d_pose_image("vo_mon_nam_ba026", "drill_noi_cong", "south-east", 0, "hair_ba007", "outfit_ba007"), 2),
        ("die prone", render_rig2d_pose_image("vo_mon_nu_dd001", "die", "east", 1.0, "hair_da004", "outfit_da004"), 2),
        ("npc hat bb018", render_rig2d_pose_image("npc_truong_thon_bb018", "idle", "south", 0), 2),
        ("npc beard+gourd", render_rig2d_pose_image("npc_cai_bang_bang_chu_ba014", "talk", "south-east", 0.3), 2),
        ("npc mask bc028", render_rig2d_pose_image("npc_ngu_doc_truong_lao_bc028", "idle", "south-west", 0), 2),
        ("npc petite ea002", render_rig2d_pose_image("npc_dao_hoa_co_nuong_ea002", "talk", "south", 0.3), 2),
        ("npc footless bd035", render_rig2d_pose_image("npc_cai_bang_de_tu_bd035", "idle", "east", 0), 2),
        ("outfit db016", render_rig2d_pose_image("vo_mon_nu_dd001", "idle_relaxed_01", "south", 0, "hair_db016", "outfit_db016"), 2),
        ("bust M 208px", render_rig2d_pose_image("vo_mon_nam_ba026", "idle_relaxed_07", "south", 0, "hair_ba018", "outfit_ba018", None, True), 1),
        ("bust F 208px", render_rig2d_pose_image("vo_mon_nu_dd001", "idle_relaxed_01", "south", 0, "hair_da001", "outfit_da001", None, True), 1),
    ])
    build_contact_sheet(cells, out_path, cols=6)


def run_parallel_blender(args: argparse.Namespace) -> None:
    t0 = time.time()
    blender_exe = args.blender or BLENDER_EXE_DEFAULT
    n_workers = max(1, args.parallel)
    script_abs = os.path.abspath(__file__)
    procs: list[subprocess.Popen[Any]] = []
    for wi in range(n_workers):
        cmd = [
            blender_exe, "-b", "--python", script_abs, "--",
            "--worker", str(wi), "--num-workers", str(n_workers),
        ]
        if args.stage1:
            cmd.append("--stage1")
        if args.only_id:
            cmd.extend(["--only-id", args.only_id])
        procs.append(subprocess.Popen(cmd))
    codes = [p.wait() for p in procs]
    if any(c != 0 for c in codes):
        raise RuntimeError(f"Blender worker failed with exit codes: {codes}")
    finalize_manifest(stage1_only=args.stage1)
    audit_rig2d_v3(stage1_only=args.stage1)
    if args.stage1 and args.smoke_sheet:
        render_stage1_smoke_sheet(args.smoke_sheet)
    if not args.stage1 and args.roster_sheet:
        render_full_roster_sheet(args.roster_sheet)
    print(f"[Parallel {n_workers}x] Full pipeline completed in {time.time() - t0:.1f}s")


def parse_cli() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    p = argparse.ArgumentParser(description="Co Long 3D -> Pure 2D Rig2D v3 Baker")
    p.add_argument("--stage1", action="store_true", help="Run 5-asset Stage 1 smoke bake")
    p.add_argument("--worker", type=int, default=0, help="Worker index (0-based)")
    p.add_argument("--num-workers", type=int, default=1, help="Total worker count")
    p.add_argument("--parallel", type=int, default=0, help="Launch N parallel Blender subprocesses from Python")
    p.add_argument("--blender", type=str, default=BLENDER_EXE_DEFAULT, help="Path to blender.exe")
    p.add_argument("--finalize-only", action="store_true", help="Merge manifest.json and run audit only")
    p.add_argument("--audit-only", action="store_true", help="Run audit only")
    p.add_argument("--smoke-sheet", type=str, default="", help="Output path for Stage 1 composite proof PNG")
    p.add_argument("--roster-sheet", type=str, default="", help="Output path for Full Roster proof PNG")
    p.add_argument("--only-id", type=str, default="", help="Comma-separated item IDs filter")
    return p.parse_args(argv)


if __name__ == "__main__":
    cli = parse_cli()
    if cli.audit_only:
        audit_rig2d_v3(stage1_only=cli.stage1)
        if cli.smoke_sheet:
            render_stage1_smoke_sheet(cli.smoke_sheet)
        if cli.roster_sheet:
            render_full_roster_sheet(cli.roster_sheet)
    elif cli.finalize_only:
        finalize_manifest(stage1_only=cli.stage1)
        audit_rig2d_v3(stage1_only=cli.stage1)
        if cli.smoke_sheet:
            render_stage1_smoke_sheet(cli.smoke_sheet)
        if cli.roster_sheet:
            render_full_roster_sheet(cli.roster_sheet)
    elif cli.parallel > 0:
        run_parallel_blender(cli)
    else:
        run_blender_bake(cli)
        if cli.num_workers == 1:
            finalize_manifest(stage1_only=cli.stage1)
            audit_rig2d_v3(stage1_only=cli.stage1)
            if cli.smoke_sheet:
                render_stage1_smoke_sheet(cli.smoke_sheet)
            if cli.roster_sheet:
                render_full_roster_sheet(cli.roster_sheet)
