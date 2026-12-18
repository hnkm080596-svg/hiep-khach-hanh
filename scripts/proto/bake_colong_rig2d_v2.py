"""Offline Blender 5.2 Co Long 3D -> Pure 2D 4-Dir 104px Rigged Pilot Baker (v2).

Generates Wandering Sword calibrated 104x104 (3.84m = 27.08 tx/m, 6.0 deg elev,
4 cardinal dirs, 10 FPS stepped keyframes) atlases and clip payloads under:
  public/assets/ws3d/rig2d/

Usage:
  "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --python scripts/proto/bake_colong_rig2d_v2.py
"""

from __future__ import annotations

import json
import math
import os
import re
import struct
import sys
import tempfile
import time
import zlib
from collections import defaultdict
from typing import Any

import numpy as np

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
REPO_ASSETS_WS3D = os.path.join(REPO_ROOT, "public", "assets", "ws3d")
PBR_MAPS_ROOT = os.path.join(REPO_ROOT, "tools", "wuxia-sprite-pipeline", "work", "_pbr_maps")
OUT_DIR = os.path.join(REPO_ASSETS_WS3D, "rig2d")
CLIPS_OUT_DIR = os.path.join(OUT_DIR, "clips")

SCHEMA_VERSION = "2.0.0-colong-rig2d"
SPAN_M = 3.84
RES_PX = 104
RENDER_SCALE = 3
RENDER_PX = RES_PX * RENDER_SCALE  # 312x312 crisp integer supersample
CAM_CENTER_Y = 1.02
CAM_ELEV_DEG = 6.0
CAM_ELEV_RAD = math.radians(CAM_ELEV_DEG)
CAM_DIST = 6.0
STEPPED_FPS = 10
ALPHA_THRESHOLD = 0.42
SCALE_MIN = 0.45
SCALE_MAX = 1.18
TILE_PAD_PX = 2

CARDINAL_DIRS: list[str] = ["south", "west", "east", "north"]
DIR_YAW_RAD: dict[str, float] = {
    "south": 0.0,
    "west": -math.pi * 0.5,
    "east": math.pi * 0.5,
    "north": math.pi,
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
]
BONE_INDEX = {name: idx for idx, name in enumerate(BONES)}
BONE_PARENTS: list[int] = [
    -1, 0, 1, 2, 3,
    1, 5, 6,
    1, 8, 9,
    0, 11, 12,
    0, 14, 15,
    0, 0,
]

BASE_SLOTS: list[str] = [
    "hair_back",    # 0  (mesh)
    "skirt_back",   # 1  (mesh)
    "thigh_L",      # 2  (rigid)
    "calf_L",       # 3  (rigid)
    "foot_L",       # 4  (rigid)
    "thigh_R",      # 5  (rigid)
    "calf_R",       # 6  (rigid)
    "foot_R",       # 7  (rigid)
    "pelvis",       # 8  (rigid)
    "torso_skirt",  # 9  (mesh)
    "torso",        # 10 (rigid)
    "upperarm_L",   # 11 (rigid)
    "forearm_L",    # 12 (rigid)
    "hand_L",       # 13 (rigid)
    "upperarm_R",   # 14 (rigid)
    "forearm_R",    # 15 (rigid)
    "hand_R",       # 16 (rigid)
    "head",         # 17 (rigid, includes preserved neck skin)
    "hair_front",   # 18 (rigid)
]

SLOT_PRIMARY_BONE: dict[str, int] = {
    "hair_back": BONE_INDEX["hair_back_1"],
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
        BONE_INDEX["torso"],
    ],
}

CUTOUT_MAT_RE = re.compile(r"hair|cutout|beard|bread|eyebrow|eyeblow|clotha|cloht_c|cloth_c", re.I)

ACTOR_SPECS: list[dict[str, Any]] = [
    {
        "actorId": "vo_mon_nam_ba026",
        "glbRel": os.path.join("actors", "vo_mon_nam_ba026.glb"),
        "meshName": "vo_mon_nam_ba026_mesh",
        "pbrSubdir": "ba026",
        "heightM": 1.88,
        "clips": [
            {"id": "idle", "pack": os.path.join("actors", "anims", "hero_anim_weapon_locomotion.glb"), "clip": "idle_relaxed_01"},
            {"id": "walk", "pack": os.path.join("actors", "anims", "hero_anim_weapon_locomotion.glb"), "clip": "walk_relaxed"},
            {"id": "run", "pack": os.path.join("actors", "anims", "hero_anim_weapon_locomotion.glb"), "clip": "run_relaxed"},
        ],
    },
    {
        "actorId": "vo_mon_nu_dd001",
        "glbRel": os.path.join("actors", "vo_mon_nu_dd001.glb"),
        "meshName": "vo_mon_nu_dd001_mesh",
        "pbrSubdir": "dd001",
        "heightM": 1.86,
        "clips": [
            {"id": "idle", "pack": os.path.join("actors", "anims", "hero_anim_weapon_locomotion.glb"), "clip": "idle_relaxed_01"},
            {"id": "walk", "pack": os.path.join("actors", "anims", "hero_anim_weapon_locomotion.glb"), "clip": "walk_relaxed"},
            {"id": "run", "pack": os.path.join("actors", "anims", "hero_anim_weapon_locomotion.glb"), "clip": "run_relaxed"},
        ],
    },
]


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


def read_png_rgba(path: str) -> np.ndarray:
    """Decode RGBA PNG (filter=0 rows written by write_png_rgba) to (H, W, 4) uint8."""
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


def median_cut_palette(pts: np.ndarray, max_colors: int) -> np.ndarray:
    """Pure-NumPy median-cut palette quantizer returning (K, 3) float32 centroids."""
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


def write_compact_json(path: str, obj: Any) -> int:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    text = json.dumps(obj, separators=(",", ":"), ensure_ascii=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    return len(text.encode("utf-8"))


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


def downsample_tile_to_104(rgba_hi: np.ndarray) -> np.ndarray:
    """Clean 3x3 integer block downsample from 312x312 -> 104x104 with binary alpha & median color."""
    out = np.zeros((RES_PX, RES_PX, 4), dtype=np.uint8)
    s = RENDER_SCALE
    for py in range(RES_PX):
        y0, y1 = py * s, (py + 1) * s
        for px in range(RES_PX):
            x0, x1 = px * s, (px + 1) * s
            blk = rgba_hi[y0:y1, x0:x1]
            mask = blk[:, :, 3] >= 128
            cnt = int(mask.sum())
            if cnt < 4:
                continue
            pts = blk[mask][:, :3].astype(np.float32)
            med = np.median(pts, axis=0)
            d2 = np.sum((pts - med) ** 2, axis=1)
            chosen = pts[int(np.argmin(d2))]
            out[py, px, 0] = int(round(chosen[0]))
            out[py, px, 1] = int(round(chosen[1]))
            out[py, px, 2] = int(round(chosen[2]))
            out[py, px, 3] = 255
    # Fill isolated 1px interior pinholes (3+ opaque 4-neighbors)
    a = out[:, :, 3] > 0
    padded = np.pad(a, 1, mode="constant", constant_values=False)
    n4 = (
        padded[:-2, 1:-1].astype(np.int32)
        + padded[2:, 1:-1].astype(np.int32)
        + padded[1:-1, :-2].astype(np.int32)
        + padded[1:-1, 2:].astype(np.int32)
    )
    holes = (~a) & (n4 >= 3)
    ys, xs = np.nonzero(holes)
    for y, x in zip(ys, xs):
        cols = []
        for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
            ny, nx = y + dy, x + dx
            if 0 <= ny < RES_PX and 0 <= nx < RES_PX and out[ny, nx, 3] == 255:
                cols.append(out[ny, nx, :3])
        if cols:
            c = np.mean(cols, axis=0)
            out[y, x, :3] = np.clip(np.round(c), 0, 255).astype(np.uint8)
            out[y, x, 3] = 255

    # Remove tiny disconnected <3px orphan specks when main body has >= 12px
    vis_mask = out[:, :, 3] == 255
    total_vis = int(vis_mask.sum())
    if total_vis >= 12:
        visited = np.zeros((RES_PX, RES_PX), dtype=bool)
        for sy, sx in zip(*np.nonzero(vis_mask)):
            if visited[sy, sx]:
                continue
            comp: list[tuple[int, int]] = []
            stack = [(int(sy), int(sx))]
            visited[sy, sx] = True
            while stack:
                cy, cx = stack.pop()
                comp.append((cy, cx))
                for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < RES_PX and 0 <= nx < RES_PX and vis_mask[ny, nx] and not visited[ny, nx]:
                        visited[ny, nx] = True
                        stack.append((ny, nx))
            if len(comp) < 3:
                for cy, cx in comp:
                    out[cy, cx] = 0
    return out


def apply_shadow_lift_srgb(rgb: np.ndarray) -> np.ndarray:
    """Hue-preserving shadow lift so dark indigo/charcoal robes survive applyWanderingSwordGrading."""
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
    # Strip any accidental magenta fringe cleanly
    mag = (out[:, 0] > 160) & (out[:, 2] > 160) & (out[:, 1] < 100)
    if np.any(mag):
        out[mag, 1] = np.maximum(out[mag, 1], np.minimum(out[mag, 0], out[mag, 2]) * 0.72)
    return np.clip(np.round(out), 24, 255).astype(np.uint8)


def quantize_actor_tiles_and_selout(
    part_crops: dict[str, dict[str, tuple[np.ndarray, int, int, int, int]]],
) -> dict[str, dict[str, tuple[np.ndarray, int, int, int, int]]]:
    """Quantize base colors to <=32 clean colors, add 1px same-hue interior sel-out (<=14 shades), total 32-48 colors."""
    all_fg: list[np.ndarray] = []
    for dmap in part_crops.values():
        for crop, *_ in dmap.values():
            vis = crop[crop[:, :, 3] == 255][:, :3]
            if len(vis) > 0:
                all_fg.append(apply_shadow_lift_srgb(vis))
    if not all_fg:
        return part_crops

    stacked = np.vstack(all_fg)
    base_pal = median_cut_palette(stacked, 32)

    snapped_tiles: dict[str, dict[str, tuple[np.ndarray, int, int, int, int]]] = defaultdict(dict)
    selout_samples: list[np.ndarray] = []
    boundary_masks: dict[tuple[str, str], np.ndarray] = {}

    for sname, dmap in part_crops.items():
        for ds, (crop, px0, py0, px1, py1) in dmap.items():
            nc = crop.copy()
            alpha = nc[:, :, 3] == 255
            ys, xs = np.nonzero(alpha)
            if len(xs) > 0:
                lifted = apply_shadow_lift_srgb(nc[ys, xs, :3]).astype(np.float32)
                d2 = np.sum((lifted[:, None, :] - base_pal[None, :, :]) ** 2, axis=2)
                idx = np.argmin(d2, axis=1)
                nc[ys, xs, :3] = np.clip(np.round(base_pal[idx]), 24, 255).astype(np.uint8)

            pad_a = np.pad(alpha, 1, mode="constant", constant_values=False)
            n4 = (
                pad_a[:-2, 1:-1].astype(np.int32)
                + pad_a[2:, 1:-1].astype(np.int32)
                + pad_a[1:-1, :-2].astype(np.int32)
                + pad_a[1:-1, 2:].astype(np.int32)
            )
            has_empty_nb = (
                (~pad_a[:-2, 1:-1]) | (~pad_a[2:, 1:-1]) | (~pad_a[1:-1, :-2]) | (~pad_a[1:-1, 2:])
            )
            # Only apply interior sel-out on pixels backed by >=2 opaque neighbors so 1px tips stay clean
            bmask = alpha & has_empty_nb & (n4 >= 2)
            boundary_masks[(sname, ds)] = bmask
            if np.any(bmask):
                bcols = nc[bmask][:, :3].astype(np.float32)
                dark = np.clip(np.round(bcols * 0.74), 28.0, 230.0)
                selout_samples.append(dark)
            snapped_tiles[sname][ds] = (nc, px0, py0, px1, py1)

    if selout_samples:
        sel_pal = median_cut_palette(np.vstack(selout_samples), 14)
        for sname, dmap in snapped_tiles.items():
            for ds, (nc, px0, py0, px1, py1) in dmap.items():
                bmask = boundary_masks.get((sname, ds))
                if bmask is None or not np.any(bmask):
                    continue
                bys, bxs = np.nonzero(bmask)
                dark = np.clip(nc[bys, bxs, :3].astype(np.float32) * 0.74, 28.0, 230.0)
                d2 = np.sum((dark[:, None, :] - sel_pal[None, :, :]) ** 2, axis=2)
                idx = np.argmin(d2, axis=1)
                nc[bys, bxs, :3] = np.clip(np.round(sel_pal[idx]), 24, 255).astype(np.uint8)

    unique_cols: set[tuple[int, int, int]] = set()
    for dmap in snapped_tiles.values():
        for nc, *_ in dmap.values():
            vis = nc[nc[:, :, 3] == 255][:, :3]
            for r, g, b in vis:
                unique_cols.add((int(r), int(g), int(b)))
    if len(unique_cols) > 48:
        fpal = median_cut_palette(np.array(sorted(unique_cols), dtype=np.float32), 44)
        for dmap in snapped_tiles.values():
            for nc, *_ in dmap.values():
                ys, xs = np.nonzero(nc[:, :, 3] == 255)
                if len(xs) == 0:
                    continue
                pts = nc[ys, xs, :3].astype(np.float32)
                d2 = np.sum((pts[:, None, :] - fpal[None, :, :]) ** 2, axis=2)
                nc[ys, xs, :3] = np.clip(np.round(fpal[np.argmin(d2, axis=1)]), 24, 255).astype(np.uint8)
    return snapped_tiles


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
    for w_cand in [128, 256, 512, 1024]:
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
    sx = math.sin(ang)
    cz = math.cos(ang)
    if abs(sx) >= abs(cz) - 1e-6:
        return "east" if sx >= 0.0 else "west"
    return "south" if cz >= 0.0 else "north"


def run_blender_bake() -> None:
    import bmesh
    import bpy
    import mathutils

    t0 = time.time()
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(CLIPS_OUT_DIR, exist_ok=True)

    cos_e = math.cos(CAM_ELEV_RAD)
    sin_e = math.sin(CAM_ELEV_RAD)
    cam_right = mathutils.Vector((1.0, 0.0, 0.0))
    cam_up = mathutils.Vector((0.0, sin_e, cos_e))
    cam_to_eye = mathutils.Vector((0.0, -cos_e, sin_e))

    def project_pt(p: mathutils.Vector, target: mathutils.Vector) -> tuple[float, float, float]:
        d = p - target
        return float(d.dot(cam_right)), float(d.dot(cam_up)), float(d.dot(cam_to_eye))

    def clear_scene() -> None:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        scene.render.engine = "BLENDER_EEVEE"
        scene.render.resolution_x = RENDER_PX
        scene.render.resolution_y = RENDER_PX
        scene.render.resolution_percentage = 100
        scene.render.film_transparent = True
        scene.render.filter_size = 0.01
        scene.render.image_settings.file_format = "PNG"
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

    def create_ortho_camera(target: mathutils.Vector) -> Any:
        cam_data = bpy.data.cameras.new("Rig2dV2Cam")
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = SPAN_M
        cam_data.clip_start = 0.1
        cam_data.clip_end = 30.0
        cam_obj = bpy.data.objects.new("Rig2dV2Cam", cam_data)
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

        # Flat ambient + mild top-front soft hemisphere wrap (keeps 0.88..1.06 range across all 4 dirs)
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

    tmp_dir = tempfile.mkdtemp(prefix="colong_rig2d_v2_")
    tmp_render_path = os.path.join(tmp_dir, "frame.png")

    def render_104() -> np.ndarray:
        scene = bpy.context.scene
        scene.render.filepath = tmp_render_path
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(tmp_render_path, check_existing=False)
        px = np.empty(len(img.pixels), dtype=np.float32)
        img.pixels.foreach_get(px)
        w, h = img.size[0], img.size[1]
        bpy.data.images.remove(img)
        arr = px.reshape((h, w, 4))
        rgba_hi = np.clip(np.round(arr * 255.0), 0, 255).astype(np.uint8)
        return downsample_tile_to_104(rgba_hi)

    def crop_tile_104(rgba: np.ndarray) -> tuple[np.ndarray, int, int, int, int] | None:
        ys, xs = np.nonzero(rgba[:, :, 3] > 0)
        if len(xs) == 0:
            return None
        px0 = max(0, int(xs.min()) - 1)
        px1 = min(RES_PX, int(xs.max()) + 2)
        py0 = max(0, int(ys.min()) - 1)
        py1 = min(RES_PX, int(ys.max()) + 2)
        return np.ascontiguousarray(rgba[py0:py1, px0:px1, :]), px0, py0, px1, py1

    def px_box_to_bind_bounds(px0: int, py0: int, px1: int, py1: int) -> list[float]:
        return [
            q4((px0 / RES_PX - 0.5) * SPAN_M),
            q4((py0 / RES_PX - 0.5) * SPAN_M),
            q4((px1 / RES_PX - 0.5) * SPAN_M),
            q4((py1 / RES_PX - 0.5) * SPAN_M),
        ]

    def normalize_bone_key(name: str) -> str:
        return name.strip().lower().replace("_", " ")

    def map_raw_bone_to_canonical(raw_name: str) -> int:
        low = normalize_bone_key(raw_name)
        if any(k in low for k in ["bone061", "bone067", "head", "hairacc", "moustache"]):
            if "cloth head b" in low or "cloth head tb" in low:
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

        # Sleeves (dd001 cloth_cloth_LH / cloth_cloth_RH hang from forearm area, avoiding backward upperarm wing swing in run)
        if "cloth cloth lh" in low or "cloth arm l" in low:
            return BONE_INDEX["forearm_L"]
        if "cloth cloth rh" in low or "cloth arm r" in low:
            return BONE_INDEX["forearm_R"]
        if "sleeve l" in low or "l forearm" in low or "l foretwist" in low or "box arm l 003" in low:
            return BONE_INDEX["forearm_L"]
        if "sleeve r" in low or "r forearm" in low or "r foretwist" in low or "box arm r 003" in low:
            return BONE_INDEX["forearm_R"]
        if "l upperarm" in low or "l uparm" in low or "box arm l 02" in low or "box arm l 004" in low:
            return BONE_INDEX["upperarm_L"]
        if "r upperarm" in low or "r uparm" in low or "box arm r 02" in low or "box arm r 004" in low:
            return BONE_INDEX["upperarm_R"]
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

        if "cloth cloak" in low or "cloth spine2" in low:
            return BONE_INDEX["torso"]

        if any(k in low for k in ["skirt", "cloth cloth", "cloth coat", "cloth scarf", "ribbon"]):
            if any(k in low for k in [" r", "fr", "br", "rb"]) and not any(k in low for k in [" l", "fl", "bl", "lb"]):
                return BONE_INDEX["skirt_R"]
            return BONE_INDEX["skirt_L"]

        if any(k in low for k in ["spine2", "spine1", "neck", "clavicle", "cloth chest"]):
            return BONE_INDEX["torso"]
        if "pelvis" in low or "spine" in low or low == "bip001":
            return BONE_INDEX["pelvis"]
        return BONE_INDEX["torso"]

    def split_mesh_into_slots(src_mesh_obj: Any, arm_obj: Any) -> dict[str, Any]:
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
                    cw[map_raw_bone_to_canonical(rn)] += g.weight
            s = sum(cw.values())
            if s > 1e-6:
                v_canon.append({k: w / s for k, w in cw.items()})
            else:
                v_canon.append({BONE_INDEX["torso"]: 1.0})
            v_raw_names.append(rw)

        def is_preserved_neck_vert(vi: int) -> bool:
            nw = sum(w for rn, w in v_raw_names[vi] if normalize_bone_key(rn) in ("bip001 neck", "bip001 head"))
            if nw > 0.05:
                return True
            p = v_world[vi]
            return p.z >= neck_pos.z - 0.08 and math.hypot(p.x - neck_pos.x, p.y - neck_pos.y) <= 0.115

        mat_names = [(m.name.lower() if m else "") for m in me.materials]

        def mat_cat(mi: int) -> str:
            mn = mat_names[mi] if 0 <= mi < len(mat_names) else ""
            if any(k in mn for k in ["hair", "headdress", "accessories"]):
                return "hair"
            if any(k in mn for k in ["head", "face", "eye", "eyebrow", "mouth"]):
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
            for vi in verts:
                for bidx, w in v_canon[vi].items():
                    pw[bidx] += w
                for rn, w in v_raw_names[vi]:
                    rlow = rn.lower()
                    if w > 0.15 and ("cloth_cloth_lh" not in rlow and "cloth_cloth_rh" not in rlow):
                        if any(k in rlow for k in ["skirt", "cloth_cloth", "cloth_coat", "cloth_scarf", "ribbon"]):
                            has_skirt_raw = True
            dom_bone = max(pw.items(), key=lambda kv: kv[1])[0]

            if cat == "face":
                slot_polys["head"].add(pi)
                continue
            if cat == "skin" and all(is_preserved_neck_vert(vi) for vi in verts):
                slot_polys["head"].add(pi)
                continue
            if cat == "hair":
                hb_w = pw.get(BONE_INDEX["hair_back_1"], 0.0) + pw.get(BONE_INDEX["hair_back_2"], 0.0) + pw.get(BONE_INDEX["torso"], 0.0)
                total_w = sum(pw.values()) or 1.0
                if (hb_w / total_w) >= 0.30 or (cpos.y > 0.03 and cpos.z < 1.66):
                    slot_polys["hair_back"].add(pi)
                else:
                    slot_polys["hair_front"].add(pi)
                continue

            mn = mat_names[poly.material_index] if poly.material_index < len(mat_names) else ""
            if dom_bone in (BONE_INDEX["skirt_L"], BONE_INDEX["skirt_R"]) or (
                has_skirt_raw and cpos.z < pel_z + 0.10
            ) or (
                "clotha" in mn and cpos.z < pel_z + 0.04 and dom_bone in (BONE_INDEX["pelvis"], BONE_INDEX["torso"], BONE_INDEX["thigh_L"], BONE_INDEX["thigh_R"])
            ):
                if cpos.y <= 0.03:
                    slot_polys["torso_skirt"].add(pi)
                if cpos.y >= -0.03:
                    slot_polys["skirt_back"].add(pi)
                continue

            bone_to_slot = {
                BONE_INDEX["pelvis"]: "pelvis",
                BONE_INDEX["torso"]: "torso",
                BONE_INDEX["head"]: "torso",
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
                return cat == "hair"
            if sname == "head":
                return cat in ("face", "skin")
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

            if sname not in ("torso_skirt", "skirt_back", "hair_front", "hair_back"):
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
    ) -> dict[str, Any]:
        u0, v0, u1, v1 = uv_rect
        min_x = (px0 / RES_PX - 0.5) * SPAN_M
        min_y = (py0 / RES_PX - 0.5) * SPAN_M
        max_x = (px1 / RES_PX - 0.5) * SPAN_M
        max_y = (py1 / RES_PX - 0.5) * SPAN_M
        h, w, _ = rgba_crop.shape
        nx, ny = (3 if w < 22 else 4), (4 if h >= 16 else 3)
        alpha = rgba_crop[:, :, 3] > 0
        active_cells = []
        for iy in range(ny):
            cy0, cy1 = int(math.floor(iy * h / ny)), max(int(math.floor(iy * h / ny)) + 1, int(math.ceil((iy + 1) * h / ny)))
            for ix in range(nx):
                cx0, cx1 = int(math.floor(ix * w / nx)), max(int(math.floor(ix * w / nx)) + 1, int(math.ceil((ix + 1) * w / nx)))
                if bool(alpha[cy0:cy1, cx0:cx1].any()):
                    active_cells.append((ix, iy))
        if not active_cells:
            active_cells = [(ix, iy) for iy in range(ny) for ix in range(nx)]

        rot_z = mathutils.Matrix.Rotation(actor_yaw, 4, "Z")
        allowed = set(MESH_ALLOWED_BONES[slot_name])
        fallback_bone = SLOT_PRIMARY_BONE[slot_name]
        src_pts, src_ws = [], []
        v_world, v_canon = part_info["v_world"], part_info["v_canon"]
        for vi in part_info["vert_indices"]:
            x2, y2, _ = project_pt(rot_z @ v_world[vi], cam_target)
            filt = {b: w for b, w in v_canon[vi].items() if b in allowed and w > 1e-4}
            s = sum(filt.values())
            filt = {b: w / s for b, w in filt.items()} if s > 1e-6 else {fallback_bone: 1.0}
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
                for b, w in src_ws[int(idx)].items():
                    acc[b] += w * rbf
            items = sorted(acc.items(), key=lambda kv: -kv[1])[:4]
            items = [(b, w) for b, w in items if w >= 0.02 * items[0][1]]
            s = sum(w for _, w in items) or 1.0
            normed = [[b, q4(w / s)] for b, w in items]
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
        def __init__(self, arm_obj: Any, use_live_pose_bind: bool = False):
            self.arm = arm_obj
            if use_live_pose_bind:
                self.rest_world_mats = {pb.name: (arm_obj.matrix_world @ pb.matrix).copy() for pb in arm_obj.pose.bones}
            else:
                self.rest_world_mats = {b.name: (arm_obj.matrix_world @ b.matrix_local).copy() for b in arm_obj.data.bones}
            self.spine2_fwd_local = self._local_vec("Bip001 Spine2", mathutils.Vector((0.0, -1.0, 0.0)))
            self.head_fwd_local = self._local_vec("Bip001 Head", mathutils.Vector((0.0, -1.0, 0.0)))
            self.pelvis_fwd_local = self._local_vec("Bip001 Pelvis", mathutils.Vector((0.0, -1.0, 0.0)))
            self.head_up_local = self._local_vec("Bip001 Head", mathutils.Vector((0.0, 0.0, 1.0)))
            self.rest_pelvis_world = self._bone_pos_rest("Bip001 Pelvis")
            self.rest_bone_len3d: list[float] = [0.25] * len(BONES)
            self.bind_bones_2d: dict[str, list[list[float]]] = {}
            self.bind_len_2d: dict[str, list[float]] = {}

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

            pairs = [
                (pel, sp1), (sp1, neck), (head, head_top), (hb1_p0, hb1_p1), (hb2_p0, hb2_p1),
                (lua, lfa), (lfa, lha), (lha, lha_tip),
                (rua, rfa), (rfa, rha), (rha, rha_tip),
                (lth, lca), (lca, lfo), (lfo, ltoe),
                (rth, rca), (rca, rfo), (rfo, rtoe),
                (sk_l_p0, sk_l_p1), (sk_r_p0, sk_r_p1),
            ]
            return {
                "pairs": [(xf(a), xf(b)) for a, b in pairs],
                "pelvis": xf(pel),
                "head": xf(head),
                "sp2_fwd": sp2_fwd,
                "head_fwd": head_fwd,
                "pel_fwd": pel_fwd,
            }

        def compute_bind_bones_2d(self) -> None:
            rest0 = self.sample_3d_joints()
            for bi, (a, b) in enumerate(rest0["pairs"]):
                self.rest_bone_len3d[bi] = max(0.05, float((b - a).length))
            for dname in CARDINAL_DIRS:
                rot_z = mathutils.Matrix.Rotation(DIR_YAW_RAD[dname], 4, "Z")
                j = self.sample_3d_joints(rot_z)
                pel = j["pelvis"]
                target = mathutils.Vector((pel.x, pel.y, CAM_CENTER_Y))
                b_list, l_list = [], []
                for bi, (p0, p1) in enumerate(j["pairs"]):
                    x0, y0, _ = project_pt(p0, target)
                    x1, y1, _ = project_pt(p1, target)
                    dx, dy = x1 - x0, y1 - y0
                    l2d = math.hypot(dx, dy)
                    brot = math.atan2(dy, dx) if l2d > 1e-4 else (math.pi * 0.5)
                    b_list.append([q4(x0), q4(y0), q4(brot), 1.0, 1.0])
                    l_list.append(max(l2d, 0.35 * self.rest_bone_len3d[bi]))
                self.bind_bones_2d[dname] = b_list
                self.bind_len_2d[dname] = l_list

        def compute_frame_data(
            self,
            t_sec: float,
            dname: str,
            slots_list: list[str],
            ref_pelvis_world: mathutils.Vector,
        ) -> dict[str, Any]:
            rot_z = mathutils.Matrix.Rotation(DIR_YAW_RAD[dname], 4, "Z")
            j = self.sample_3d_joints(rot_z)
            ref_rot = rot_z @ ref_pelvis_world
            # Keep fixed CAM_CENTER_Y height so feet stay grounded at Z=0 during walk/idle/run
            target = mathutils.Vector((ref_rot.x, ref_rot.y, CAM_CENTER_Y))

            torso_dir = dir_from_world_fwd(j["sp2_fwd"].x, j["sp2_fwd"].y, dname)
            head_dir = dir_from_world_fwd(j["head_fwd"].x, j["head_fwd"].y, torso_dir)

            bone_pose: list[list[Any]] = []
            for bi, (p0, p1) in enumerate(j["pairs"]):
                x0, y0, _ = project_pt(p0, target)
                x1, y1, _ = project_pt(p1, target)
                dx, dy = x1 - x0, y1 - y0
                l2d = math.hypot(dx, dy)
                if bi in (BONE_INDEX["head"], BONE_INDEX["hair_back_1"], BONE_INDEX["hair_back_2"]):
                    bucket = head_dir
                else:
                    bucket = torso_dir
                bind_entry = self.bind_bones_2d[bucket][bi]
                bind_len = self.bind_len_2d[bucket][bi]
                rot = math.atan2(dy, dx) if l2d > 1e-4 else bind_entry[2]
                sx = clamp(l2d / max(bind_len, 0.05), SCALE_MIN, SCALE_MAX)
                bone_pose.append([q4(x0), q4(y0), q4(rot), q4(sx), 1.0, bucket])

            sp2_fwd_n = j["sp2_fwd"].normalized() if j["sp2_fwd"].length > 1e-4 else mathutils.Vector((0.0, -1.0, 0.0))
            head_fwd_n = j["head_fwd"].normalized() if j["head_fwd"].length > 1e-4 else sp2_fwd_n
            pel_fwd_n = j["pel_fwd"].normalized() if j["pel_fwd"].length > 1e-4 else sp2_fwd_n
            slot_tie = {s: idx for idx, s in enumerate(slots_list)}
            depth_items: list[tuple[float, int, int]] = []
            for sidx, sname in enumerate(slots_list):
                bi = SLOT_PRIMARY_BONE[sname]
                p0, p1 = j["pairs"][bi]
                mid = p0.lerp(p1, 0.5)
                if sname == "hair_back":
                    mid = j["head"] - head_fwd_n * 0.12 - mathutils.Vector((0.0, 0.0, 0.04))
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
                _, _, depth = project_pt(mid, target)
                depth_items.append((depth, slot_tie[sname], sidx))
            depth_items.sort(key=lambda item: (round(item[0], 4), item[1]))
            return {
                "t": q4(t_sec),
                "pelvisOffset": [0.0, 0.0],
                "bonePose": bone_pose,
                "slotOrder": [item[2] for item in depth_items],
            }

    def bind_action(arm_obj: Any, act: Any) -> None:
        for pb in arm_obj.pose.bones:
            pb.matrix_basis.identity()
        if not arm_obj.animation_data:
            arm_obj.animation_data_create()
        arm_obj.animation_data.action = act
        if hasattr(arm_obj.animation_data, "action_slot") and len(act.slots) > 0:
            arm_obj.animation_data.action_slot = act.slots[0]

    def reset_rest(arm_obj: Any) -> None:
        if arm_obj.animation_data:
            arm_obj.animation_data.action = None
        for pb in arm_obj.pose.bones:
            pb.matrix_basis.identity()
        bpy.context.view_layer.update()

    manifest_actors: dict[str, Any] = {}

    for spec in ACTOR_SPECS:
        aid = spec["actorId"]
        print(f"\n=== Baking Rig2D v2 (104px, 6.0deg, 4-dir, 10fps): {aid} ===")
        clear_scene()
        bpy.ops.import_scene.gltf(filepath=os.path.join(REPO_ASSETS_WS3D, spec["glbRel"]))
        remove_junk_objects()

        tt = bpy.data.objects.new("TurntableRoot", None)
        bpy.context.scene.collection.objects.link(tt)
        tt.rotation_mode = "XYZ"
        actor_root_raw = bpy.data.objects["ActorRoot"]
        actor_root_raw.parent = tt
        actor_root_raw.matrix_parent_inverse.identity()

        arm = bpy.data.objects["Bip001"]
        mesh_obj = bpy.data.objects[spec["meshName"]]
        builtin_wp = bpy.data.objects.get("hero_weapon_sword")
        if builtin_wp:
            bpy.data.objects.remove(builtin_wp, do_unlink=True)
        for mat in mesh_obj.data.materials:
            convert_material_flat_ambient(mat, spec["pbrSubdir"])

        actions_map: dict[str, Any] = {a.name: a for a in bpy.data.actions}
        old_objs = set(bpy.data.objects)
        old_acts = set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=os.path.join(REPO_ASSETS_WS3D, "actors", "anims", "hero_anim_weapon_locomotion.glb"))
        for a in bpy.data.actions:
            if a not in old_acts:
                actions_map[a.name] = a
        for o in list(bpy.data.objects):
            if o not in old_objs:
                bpy.data.objects.remove(o, do_unlink=True)
        remove_junk_objects()

        # Use natural arms-down idle_relaxed_01 frame 0 as bind pose so shoulders/sleeves/skirts have ~0 distortion
        def set_natural_bind_pose() -> None:
            bind_action(arm, actions_map["idle_relaxed_01"])
            bpy.context.scene.frame_set(0)
            bpy.context.view_layer.update()

        set_natural_bind_pose()
        sampler = RigSampler(arm, use_live_pose_bind=True)
        sampler.compute_bind_bones_2d()
        cam = create_ortho_camera(mathutils.Vector((sampler.rest_pelvis_world.x, sampler.rest_pelvis_world.y, CAM_CENTER_Y)))
        part_objs = split_mesh_into_slots(mesh_obj, arm)

        for o in bpy.data.objects:
            if o.type == "MESH":
                o.hide_render = True

        part_crops: dict[str, dict[str, tuple[np.ndarray, int, int, int, int]]] = defaultdict(dict)
        for sname, pinfo in part_objs.items():
            pobj = pinfo["obj"]
            pobj.hide_render = False
            for dname in CARDINAL_DIRS:
                tt.rotation_euler = (0.0, 0.0, DIR_YAW_RAD[dname])
                bpy.context.view_layer.update()
                pel = arm.matrix_world @ arm.pose.bones["Bip001 Pelvis"].head
                set_camera_target(cam, mathutils.Vector((pel.x, pel.y, CAM_CENTER_Y)))
                cropped = crop_tile_104(render_104())
                if cropped is not None:
                    part_crops[sname][dname] = cropped
            pobj.hide_render = True
        tt.rotation_euler = (0.0, 0.0, 0.0)
        bpy.context.view_layer.update()

        part_crops = quantize_actor_tiles_and_selout(part_crops)

        tiles = []
        for sname, dmap in part_crops.items():
            for dname, (crop_arr, *_) in dmap.items():
                tiles.append({"key": f"{sname}_{dname}", "rgba": crop_arr, "w": crop_arr.shape[1], "h": crop_arr.shape[0]})

        atlas_rgba, aw, ah, places = pack_tiles_pow2(tiles)
        atlas_fname = f"{aid}_parts.png"
        atlas_path = os.path.join(OUT_DIR, atlas_fname)
        write_png_rgba(atlas_path, atlas_rgba)

        parts_meta: dict[str, Any] = {}
        for sname, pinfo in part_objs.items():
            if not part_crops.get(sname):
                continue
            is_mesh = sname in DEFORMABLE_SLOTS
            angles_out: dict[str, Any] = {}
            for dname in CARDINAL_DIRS:
                crop_entry = part_crops[sname].get(dname)
                used_d = dname
                if crop_entry is None:
                    for cand in CARDINAL_DIRS:
                        if cand in part_crops[sname]:
                            crop_entry = part_crops[sname][cand]
                            used_d = cand
                            break
                if crop_entry is None:
                    continue
                crop_arr, px0, py0, px1, py1 = crop_entry
                ax0, ay0, ax1, ay1 = places[f"{sname}_{used_d}"]
                uv_rect = (ax0 / aw, ay0 / ah, ax1 / aw, ay1 / ah)
                if is_mesh:
                    yaw = DIR_YAW_RAD[used_d]
                    pel = mathutils.Matrix.Rotation(yaw, 4, "Z") @ sampler.rest_pelvis_world
                    angles_out[dname] = build_weighted_mesh_2d(
                        sname, crop_arr, px0, py0, px1, py1, uv_rect, pinfo, yaw, mathutils.Vector((pel.x, pel.y, CAM_CENTER_Y))
                    )
                else:
                    angles_out[dname] = {
                        "uv": [q4(uv_rect[0]), q4(uv_rect[1]), q4(uv_rect[2]), q4(uv_rect[3])],
                        "bindBounds": px_box_to_bind_bounds(px0, py0, px1, py1),
                    }
            parts_meta[sname] = {
                "bone": SLOT_PRIMARY_BONE[sname],
                "kind": "mesh" if is_mesh else "rigid",
                "angles": angles_out,
            }

        clips_meta: dict[str, Any] = {}
        tt.rotation_euler = (0.0, 0.0, 0.0)
        bpy.context.view_layer.update()
        ref_pelvis_world = sampler.rest_pelvis_world.copy()

        for cspec in spec["clips"]:
            cid = cspec["id"]
            pack_abs = os.path.join(REPO_ASSETS_WS3D, cspec["pack"])
            dur = glb_clip_duration_sec(pack_abs, cspec["clip"])
            act = actions_map[cspec["clip"]]
            bind_action(arm, act)
            f_start, f_end = float(act.frame_range[0]), float(act.frame_range[1])
            n_frames = max(4, int(round(dur * STEPPED_FPS)))
            stepped_dur = q4(n_frames / STEPPED_FPS)

            dirs_data: dict[str, list[dict[str, Any]]] = {d: [] for d in CARDINAL_DIRS}
            for fi in range(n_frames):
                frac = fi / n_frames
                t_sec = fi / STEPPED_FPS
                bl_frame = f_start + frac * (f_end - f_start)
                i_fr = int(math.floor(bl_frame))
                bpy.context.scene.frame_set(i_fr, subframe=bl_frame - i_fr)
                bpy.context.view_layer.update()
                for dname in CARDINAL_DIRS:
                    dirs_data[dname].append(
                        sampler.compute_frame_data(t_sec, dname, BASE_SLOTS, ref_pelvis_world)
                    )

            clip_doc = {
                "schemaVersion": SCHEMA_VERSION,
                "id": cid,
                "actor": aid,
                "fps": STEPPED_FPS,
                "duration": stepped_dur,
                "loop": True,
                "frameCount": n_frames,
                "dirs": dirs_data,
            }
            clip_fname = f"{aid}_{cid}.rig2d.json"
            cbytes = write_compact_json(os.path.join(CLIPS_OUT_DIR, clip_fname), clip_doc)
            clips_meta[cid] = {
                "file": f"clips/{clip_fname}",
                "fps": STEPPED_FPS,
                "duration": stepped_dur,
                "loop": True,
                "frameCount": n_frames,
                "bytes": cbytes,
            }
            print(f"  -> {clip_fname}: {n_frames}f @ {STEPPED_FPS}fps ({cbytes // 1024}KB)")

        manifest_actors[aid] = {
            "heightM": spec["heightM"],
            "bones": BONES,
            "boneParents": BONE_PARENTS,
            "slots": BASE_SLOTS,
            "atlas": {
                "image": atlas_fname,
                "width": aw,
                "height": ah,
                "bytes": os.path.getsize(atlas_path),
            },
            "bindBones2d": sampler.bind_bones_2d,
            "parts": parts_meta,
            "clips": clips_meta,
        }
        print(f"  -> {atlas_fname}: {aw}x{ah} ({os.path.getsize(atlas_path) // 1024}KB)")

    manifest = {
        "schemaVersion": SCHEMA_VERSION,
        "spanM": SPAN_M,
        "resPx": RES_PX,
        "camCenterY": CAM_CENTER_Y,
        "camElevDeg": CAM_ELEV_DEG,
        "steppedFps": STEPPED_FPS,
        "dirs": CARDINAL_DIRS,
        "actors": manifest_actors,
    }
    mbytes = write_compact_json(os.path.join(OUT_DIR, "manifest.json"), manifest)
    try:
        if os.path.exists(tmp_render_path):
            os.remove(tmp_render_path)
        os.rmdir(tmp_dir)
    except OSError:
        pass
    print(f"\nRig2D v2 bake complete in {time.time() - t0:.1f}s | manifest.json ({mbytes // 1024}KB)")


def audit_rig2d_v2() -> None:
    mpath = os.path.join(OUT_DIR, "manifest.json")
    with open(mpath, "r", encoding="utf-8") as f:
        manifest = json.load(f)
    assert manifest["schemaVersion"] == SCHEMA_VERSION
    assert manifest["resPx"] == RES_PX
    assert manifest["spanM"] == SPAN_M
    assert manifest["camElevDeg"] == CAM_ELEV_DEG
    assert manifest["steppedFps"] == STEPPED_FPS
    assert manifest["dirs"] == CARDINAL_DIRS

    for aid, actor in manifest["actors"].items():
        arr = read_png_rgba(os.path.join(OUT_DIR, actor["atlas"]["image"]))
        a = arr[:, :, 3]
        assert np.all((a == 0) | (a == 255)), f"{aid} non-binary alpha"
        vis = arr[a == 255][:, :3]
        assert not np.any((vis[:, 0] > 160) & (vis[:, 2] > 160) & (vis[:, 1] < 100)), f"{aid} magenta pixel"
        assert not np.any((vis[:, 0] == 0) & (vis[:, 1] == 0) & (vis[:, 2] == 0)), f"{aid} pure black pixel"
        ucols = len({tuple(int(x) for x in px) for px in vis})
        assert 32 <= ucols <= 48, f"{aid} palette count {ucols} outside [32, 48]"
        for cid, cmeta in actor["clips"].items():
            assert cmeta["fps"] == STEPPED_FPS
            cpath = os.path.join(OUT_DIR, cmeta["file"])
            with open(cpath, "r", encoding="utf-8") as cf:
                cdoc = json.load(cf)
            assert set(cdoc["dirs"].keys()) == set(CARDINAL_DIRS)
            for d in CARDINAL_DIRS:
                assert len(cdoc["dirs"][d]) == cmeta["frameCount"]
        print(f"[AUDIT PASS] {aid}: {arr.shape[1]}x{arr.shape[0]}, palette={ucols} colors, binaryAlpha=100%, 0 magenta, 0 black")


if __name__ == "__main__":
    if "--audit-only" not in sys.argv:
        run_blender_bake()
    audit_rig2d_v2()
