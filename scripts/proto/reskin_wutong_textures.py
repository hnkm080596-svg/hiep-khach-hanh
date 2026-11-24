#!/usr/bin/env python3
"""
UV-Locked 100% Original HD-2D Pixel-Art Reskin Pipeline for All 34 Wutong Village Textures.

Reads UV coordinates directly from public/assets/ws3d/proto_wutong/meshes/*.glb and composites
5 bespoke HD-2D pixel-art source kits into all 34 Wutong texture slots with exact pixel sizes,
modes (RGB vs RGBA), UV island lock, zero magenta chroma-key fringe, and zero WS original pixels.
"""

from __future__ import annotations

import argparse
import glob
import json
import math
import os
import struct
from collections import deque
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter


DEFAULT_REPO_ROOT = os.environ.get("CLOUD_REPO_ROOT", r"e:\HiepKhachHanh")
DEFAULT_ORIG_DIR = os.environ.get(
    "WUTONG_ORIG_BACKUP_DIR",
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\scratch\proto_wutong_orig_backup",
)
DEFAULT_KITS_DIR = os.environ.get(
    "WUTONG_RESKIN_KITS_DIR",
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872",
)
DEFAULT_OUT_DIR = os.path.join(DEFAULT_REPO_ROOT, "public", "assets", "ws3d", "proto_wutong", "textures")
DEFAULT_MESHES_DIR = os.path.join(DEFAULT_REPO_ROOT, "public", "assets", "ws3d", "proto_wutong", "meshes")

KIT_FILES = {
    "village": "jiangnan_village_trim_sheet_1795486072109.jpg",
    "terrain": "jiangnan_terrain_trim_sheet_1795486074838.jpg",
    "trees": "jiangnan_wuxia_trees_sheet_1795486076819.jpg",
    "bamboo": "bamboo_flora_spritesheet_v3_1795486119158.jpg",
    "props": "jiangnan_village_prop_trim_sheet_v3_1795486130341.jpg",
}


# ---------------------------------------------------------------------------
# Minimal 3x5 / 5x7 crisp pixel-art bitmap font (pure ASCII uppercase)
# ---------------------------------------------------------------------------
PIXEL_FONT_5X7: Dict[str, List[str]] = {
    "A": [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    "B": ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
    "C": [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
    "D": ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
    "E": ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
    "F": ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
    "G": [".####", "#....", "#....", "#.###", "#...#", "#...#", ".####"],
    "H": ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    "I": [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
    "K": ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
    "L": ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
    "M": ["#...#", "##.##", "#.#.#", "#...#", "#...#", "#...#", "#...#"],
    "N": ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
    "O": [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    "P": ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
    "Q": [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
    "R": ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
    "S": [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
    "T": ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
    "U": ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    "V": ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
    "W": ["#...#", "#...#", "#...#", "#...#", "#.#.#", "##.##", "#...#"],
    "Y": ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
    " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
}


def draw_wuxia_plaque(
    canvas: Image.Image,
    box: Tuple[int, int, int, int],
    text: str,
    bg_color: Tuple[int, int, int] = (34, 24, 18),
    border_color: Tuple[int, int, int] = (196, 152, 62),
    text_color: Tuple[int, int, int] = (228, 184, 78),
    stone_mode: bool = False,
) -> None:
    """Paint an original dark-walnut/gold or carved-granite neutral Wuxia plaque."""
    x0, y0, x1, y1 = box
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    rng = np.random.default_rng((x0 * 73856093) ^ (y0 * 19349663) ^ len(text))

    # Subtle wood grain or stone texture background
    arr = np.zeros((h, w, 3), dtype=np.float32)
    arr[:, :] = bg_color
    if stone_mode:
        noise = rng.normal(0.0, 7.0, size=(h, w, 1))
        arr += noise
    else:
        row_grain = rng.normal(0.0, 5.5, size=(h, 1, 1))
        fine = rng.normal(0.0, 2.5, size=(h, w, 1))
        arr += row_grain + fine
    arr = np.clip(arr, 0, 255).astype(np.uint8)
    patch = Image.fromarray(arr, mode="RGB")
    draw = ImageDraw.Draw(patch)

    # Outer dark outline + double gold/stone corner fretwork frame
    draw.rectangle([0, 0, w - 1, h - 1], outline=(24, 16, 12))
    if w >= 12 and h >= 12:
        inset = 2 if min(w, h) < 28 else 3
        draw.rectangle([inset, inset, w - 1 - inset, h - 1 - inset], outline=border_color)
        c = max(3, min(7, min(w, h) // 5))
        # Traditional corner key-fret accents
        for cx, cy, dx, dy in [
            (inset, inset, 1, 1),
            (w - 1 - inset, inset, -1, 1),
            (inset, h - 1 - inset, 1, -1),
            (w - 1 - inset, h - 1 - inset, -1, -1),
        ]:
            draw.line([(cx + dx * c, cy), (cx + dx * c, cy + dy * c), (cx, cy + dy * c)], fill=border_color)

    # Crisp centered pixel lettering or ornamental diamond bar if narrow
    label = text.upper().strip()
    if label and w >= 24 and h >= 14:
        glyphs = [PIXEL_FONT_5X7.get(ch, PIXEL_FONT_5X7[" "]) for ch in label]
        total_units_w = len(glyphs) * 6 - 1
        avail_w = max(1, w - 14)
        avail_h = max(1, h - 12)
        scale = max(1, min(avail_w // max(1, total_units_w), avail_h // 7))
        if total_units_w * scale <= avail_w and 7 * scale <= avail_h:
            tw = total_units_w * scale
            th = 7 * scale
            sx = (w - tw) // 2
            sy = (h - th) // 2
            shadow = (max(0, bg_color[0] - 18), max(0, bg_color[1] - 14), max(0, bg_color[2] - 12))
            for gi, g in enumerate(glyphs):
                gx = sx + gi * 6 * scale
                for ry, row in enumerate(g):
                    for rx, ch in enumerate(row):
                        if ch == "#":
                            px = gx + rx * scale
                            py = sy + ry * scale
                            draw.rectangle([px + 1, py + 1, px + scale, py + scale], fill=shadow)
                            draw.rectangle([px, py, px + scale - 1, py + scale - 1], fill=text_color)
        else:
            # Clean geometric traditional medallion ornament when too compact for text
            cy = h // 2
            draw.line([(8, cy), (w - 9, cy)], fill=border_color)
            cx = w // 2
            r = max(2, min(5, h // 4))
            draw.polygon([(cx, cy - r), (cx + r, cy), (cx, cy + r), (cx - r, cy)], fill=text_color)
    elif w >= 10 and h >= 10:
        cx, cy = w // 2, h // 2
        r = max(2, min(6, min(w, h) // 4))
        draw.polygon([(cx, cy - r), (cx + r, cy), (cx, cy + r), (cx - r, cy)], outline=border_color, fill=text_color)

    canvas.paste(patch, (x0, y0))


# ---------------------------------------------------------------------------
# Image & Tile Utilities
# ---------------------------------------------------------------------------
def crop_panel(img: Image.Image, box: Tuple[int, int, int, int]) -> Image.Image:
    return img.crop(box).copy()


def tile_fill(
    patch: Image.Image,
    target_w: int,
    target_h: int,
    tile_w: Optional[int] = None,
    tile_h: Optional[int] = None,
    resample: int = Image.Resampling.LANCZOS,
    flip_alt_x: bool = False,
) -> Image.Image:
    """Tile a bespoke source patch cleanly into target_w x target_h."""
    tw = max(1, tile_w or patch.width)
    th = max(1, tile_h or patch.height)
    base = patch.resize((tw, th), resample)
    out = Image.new(patch.mode, (target_w, target_h))
    flipped = base.transpose(Image.Transpose.FLIP_LEFT_RIGHT) if flip_alt_x else base
    iy = 0
    for y in range(0, target_h, th):
        ix = 0
        for x in range(0, target_w, tw):
            src = flipped if (flip_alt_x and (ix % 2 == 1)) else base
            out.paste(src, (x, y))
            ix += 1
        iy += 1
    return out


def make_seamless_tile(
    patch: Image.Image,
    size: Tuple[int, int],
    blend_frac: float = 0.22,
    sharpen: float = 1.15,
) -> Image.Image:
    """Create a periodic seamlessly tileable pixel-art texture with zero grid seams."""
    w, h = size
    # Work at 2x resolution for clean seamless blending, then downsample cleanly
    work_w, work_h = max(w * 2, 128), max(h * 2, 128)
    src = patch.convert("RGB").resize((work_w, work_h), Image.Resampling.LANCZOS)
    a = np.asarray(src, dtype=np.float32)

    # Periodic cross-fade using half-shifted copy weighted by raised-cosine window
    yy = np.linspace(0.0, 1.0, work_h, endpoint=False)
    xx = np.linspace(0.0, 1.0, work_w, endpoint=False)

    def edge_weight(coords: np.ndarray, frac: float) -> np.ndarray:
        dist_edge = np.minimum(coords, 1.0 - coords)
        t = np.clip(dist_edge / max(1e-4, frac), 0.0, 1.0)
        return 0.5 - 0.5 * np.cos(math.pi * t)

    wx = edge_weight(xx, blend_frac)[None, :, None]
    wy = edge_weight(yy, blend_frac)[:, None, None]

    # Horizontal seam heal
    rolled_x = np.roll(a, work_w // 2, axis=1)
    blended_x = a * wx + rolled_x * (1.0 - wx)
    # Vertical seam heal
    rolled_y = np.roll(blended_x, work_h // 2, axis=0)
    blended = blended_x * wy + rolled_y * (1.0 - wy)

    res = Image.fromarray(np.clip(blended, 0, 255).astype(np.uint8), mode="RGB")
    res = res.resize((w, h), Image.Resampling.BOX if w <= 64 else Image.Resampling.LANCZOS)
    if sharpen > 1.0:
        res = ImageEnhance.Sharpness(res).enhance(sharpen)
    return res


def calibrate_rgb(
    img: Image.Image,
    brightness: float = 1.0,
    contrast: float = 1.0,
    saturation: float = 1.0,
    tint: Tuple[float, float, float] = (1.0, 1.0, 1.0),
) -> Image.Image:
    out = img.convert("RGB")
    if brightness != 1.0:
        out = ImageEnhance.Brightness(out).enhance(brightness)
    if contrast != 1.0:
        out = ImageEnhance.Contrast(out).enhance(contrast)
    if saturation != 1.0:
        out = ImageEnhance.Color(out).enhance(saturation)
    if tint != (1.0, 1.0, 1.0):
        arr = np.asarray(out, dtype=np.float32)
        arr[:, :, 0] *= tint[0]
        arr[:, :, 1] *= tint[1]
        arr[:, :, 2] *= tint[2]
        out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    return out


def paste_fit(
    canvas: Image.Image,
    patch: Image.Image,
    box: Tuple[int, int, int, int],
    resample: int = Image.Resampling.LANCZOS,
) -> None:
    x0, y0, x1, y1 = box
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    resized = patch.resize((w, h), resample)
    if resized.mode == "RGBA" and canvas.mode == "RGBA":
        canvas.alpha_composite(resized, (x0, y0))
    elif resized.mode == "RGBA":
        canvas.paste(resized.convert("RGB"), (x0, y0), resized.split()[3])
    else:
        canvas.paste(resized.convert(canvas.mode), (x0, y0))


def paste_tiled(
    canvas: Image.Image,
    patch: Image.Image,
    box: Tuple[int, int, int, int],
    tile_w: Optional[int] = None,
    tile_h: Optional[int] = None,
    flip_alt_x: bool = False,
) -> None:
    x0, y0, x1, y1 = box
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    tiled = tile_fill(patch, w, h, tile_w=tile_w, tile_h=tile_h, flip_alt_x=flip_alt_x)
    canvas.paste(tiled.convert(canvas.mode), (x0, y0))


# ---------------------------------------------------------------------------
# Ultra-Clean #FF00FF Chroma-Key + De-Spill Extractor
# ---------------------------------------------------------------------------
def extract_magenta_sprite(
    img: Image.Image,
    protect_pink_blossoms: bool = False,
    tight_crop: bool = True,
) -> Image.Image:
    """
    Remove JPEG-compressed #FF00FF chroma-key background with zero pink/magenta fringe.
    Uses border flood-fill + enclosed sky-pocket removal + edge despill.
    """
    rgb = np.asarray(img.convert("RGB"), dtype=np.int16)
    h, w, _ = rgb.shape
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    m_score = np.minimum(r, b) - g

    # Definite magenta background pixels (broad enough to catch JPEG ringing on #FF00FF)
    is_bg_cand = (r > 125) & (b > 125) & (m_score > 36) & (np.abs(r - b) < 70)
    if protect_pink_blossoms:
        # Peach blossoms are warm pink: R significantly exceeds B and G is moderate
        blossom_guard = (r - b > 26) & (g > 72)
        is_bg_cand = is_bg_cand & (~blossom_guard)

    bg_mask = np.zeros((h, w), dtype=bool)
    q: deque[Tuple[int, int]] = deque()
    for x in range(w):
        if is_bg_cand[0, x]:
            bg_mask[0, x] = True
            q.append((0, x))
        if is_bg_cand[h - 1, x]:
            bg_mask[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if is_bg_cand[y, 0] and not bg_mask[y, 0]:
            bg_mask[y, 0] = True
            q.append((y, 0))
        if is_bg_cand[y, w - 1] and not bg_mask[y, w - 1]:
            bg_mask[y, w - 1] = True
            q.append((y, w - 1))

    # 4-connected exterior flood fill
    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not bg_mask[ny, nx] and is_bg_cand[ny, nx]:
                bg_mask[ny, nx] = True
                q.append((ny, nx))

    # Also remove enclosed pure-magenta holes between branches/leaves
    inner_magenta = (r > 175) & (b > 175) & (g < 105) & (np.abs(r - b) < 55)
    bg_mask |= inner_magenta

    # 1-pixel fringe cleanup around any background pixel
    dilated_bg = bg_mask.copy()
    dilated_bg[1:, :] |= bg_mask[:-1, :]
    dilated_bg[:-1, :] |= bg_mask[1:, :]
    dilated_bg[:, 1:] |= bg_mask[:, :-1]
    dilated_bg[:, :-1] |= bg_mask[:, 1:]

    ring = dilated_bg & (~bg_mask)
    fringe_kill = ring & (m_score > 22) & (b > 95) & (r > 95)
    if protect_pink_blossoms:
        fringe_kill &= ~(r - b > 30)
    bg_mask |= fringe_kill

    # Second 1-pixel ring despill: remove remaining purple tint on dark pixel-art outlines
    dilated2 = bg_mask.copy()
    dilated2[1:, :] |= bg_mask[:-1, :]
    dilated2[:-1, :] |= bg_mask[1:, :]
    dilated2[:, 1:] |= bg_mask[:, :-1]
    dilated2[:, :-1] |= bg_mask[:, 1:]
    outline_ring = dilated2 & (~bg_mask)

    out_rgb = rgb.copy()
    # Any pixel in outline_ring or anywhere with residual pure magenta spike gets despilled
    residual_mag = (m_score > 30) & (b > 120) & (r > 120) & (np.abs(r - b) < 42)
    if protect_pink_blossoms:
        residual_mag &= (g < 85)
    despill_mask = (outline_ring & (m_score > 8)) | residual_mag
    if np.any(despill_mask):
        # Pull magenta outline pixels toward crisp dark warm charcoal outline (#2C1C1B)
        mr = out_rgb[:, :, 0]
        mg = out_rgb[:, :, 1]
        mb = out_rgb[:, :, 2]
        spill = np.maximum(0, np.minimum(mr, mb) - mg)
        mr = np.where(despill_mask, np.clip(mr - (spill * 85) // 100, 28, 255), mr)
        mb = np.where(despill_mask, np.clip(mb - (spill * 95) // 100, 24, 255), mb)
        out_rgb[:, :, 0] = mr
        out_rgb[:, :, 2] = mb

    # Final hard safety sweep: kill any remaining pixel that looks strongly magenta
    hard_mag = (~bg_mask) & (out_rgb[:, :, 0] > 155) & (out_rgb[:, :, 2] > 155) & (out_rgb[:, :, 1] < 105)
    if protect_pink_blossoms:
        # Clamp B down cleanly on bright pink pixels instead of punching holes
        out_rgb[:, :, 2] = np.where(hard_mag, np.minimum(out_rgb[:, :, 2], out_rgb[:, :, 1] + 45), out_rgb[:, :, 2])
    else:
        bg_mask |= hard_mag

    alpha = np.where(bg_mask, 0, 255).astype(np.uint8)
    out_rgb[bg_mask] = 0
    rgba = np.dstack([np.clip(out_rgb, 0, 255).astype(np.uint8), alpha])
    res = Image.fromarray(rgba, mode="RGBA")
    if tight_crop:
        bb = res.getbbox()
        if bb:
            res = res.crop(bb)
    return res


def split_horizontal_sprites(sheet_rgba: Image.Image, min_width: int = 12) -> List[Image.Image]:
    """Split a horizontal row of chroma-keyed sprites into individual tight-cropped sprites."""
    arr = np.asarray(sheet_rgba)
    col_any = (arr[:, :, 3] > 0).any(axis=0)
    sprites: List[Image.Image] = []
    in_run = False
    start = 0
    for x, val in enumerate(col_any):
        if val and not in_run:
            start = x
            in_run = True
        elif not val and in_run:
            if x - start >= min_width:
                sub = sheet_rgba.crop((start, 0, x, sheet_rgba.height))
                bb = sub.getbbox()
                if bb:
                    sprites.append(sub.crop(bb))
            in_run = False
    if in_run and len(col_any) - start >= min_width:
        sub = sheet_rgba.crop((start, 0, len(col_any), sheet_rgba.height))
        bb = sub.getbbox()
        if bb:
            sprites.append(sub.crop(bb))
    return sprites


# ---------------------------------------------------------------------------
# GLB UV Triangle Rasterizer (Exact UV-Lock for Silhouette Foliage & Atlases)
# ---------------------------------------------------------------------------
def load_glb_uvs_by_texture(meshes_dir: str) -> Dict[str, List[Tuple[str, np.ndarray, np.ndarray]]]:
    """Read TEXCOORD_0 and triangle indices from all GLBs grouped by texture basename."""
    by_tex: Dict[str, List[Tuple[str, np.ndarray, np.ndarray]]] = {}
    for gp in sorted(glob.glob(os.path.join(meshes_dir, "*.glb"))):
        gname = os.path.splitext(os.path.basename(gp))[0]
        with open(gp, "rb") as f:
            f.read(12)
            clen, _ = struct.unpack("<II", f.read(8))
            j = json.loads(f.read(clen).decode("utf-8"))
            blen, _ = struct.unpack("<II", f.read(8))
            bin_data = f.read(blen)

        def get_acc(idx: int) -> np.ndarray:
            acc = j["accessors"][idx]
            bv = j["bufferViews"][acc["bufferView"]]
            off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            cm = {5120: "i1", 5121: "u1", 5122: "i2", 5123: "u2", 5125: "u4", 5126: "f4"}
            tc = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
            dt = np.dtype("<" + cm[acc["componentType"]])
            cnt = acc["count"]
            stride = bv.get("byteStride", dt.itemsize * tc)
            if stride == dt.itemsize * tc:
                a = np.frombuffer(bin_data, dtype=dt, count=cnt * tc, offset=off)
                return a.reshape((cnt, tc)) if tc > 1 else a
            o = np.zeros((cnt, tc), dtype=dt)
            for i in range(cnt):
                o[i] = np.frombuffer(bin_data, dtype=dt, count=tc, offset=off + i * stride)
            return o

        imgs = j.get("images", [])
        texs = j.get("textures", [])
        mats = j.get("materials", [])
        for mesh in j.get("meshes", []):
            for prim in mesh.get("primitives", []):
                mi = prim.get("material")
                uri = None
                if mi is not None and mi < len(mats):
                    ti = mats[mi].get("pbrMetallicRoughness", {}).get("baseColorTexture", {}).get("index")
                    if ti is not None and ti < len(texs):
                        si = texs[ti].get("source")
                        if si is not None and si < len(imgs):
                            u = imgs[si].get("uri")
                            if u:
                                uri = os.path.basename(u)
                attrs = prim.get("attributes", {})
                if not uri or "TEXCOORD_0" not in attrs:
                    continue
                uvs = get_acc(attrs["TEXCOORD_0"]).astype(np.float32)
                tris = (
                    get_acc(prim["indices"]).reshape(-1, 3)
                    if "indices" in prim
                    else np.arange(len(uvs)).reshape(-1, 3)
                )
                by_tex.setdefault(uri, []).append((gname, uvs, tris))
    return by_tex


def rasterize_uv_mask(
    prims: Sequence[Tuple[str, np.ndarray, np.ndarray]],
    width: int,
    height: int,
    dilate_px: int = 0,
) -> np.ndarray:
    """Rasterize all GLB UV triangles into a boolean coverage mask."""
    mask_im = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(mask_im)
    for _, uvs, tris in prims:
        for tri in tris:
            pts = [(float(uvs[vi, 0]) * width, float(uvs[vi, 1]) * height) for vi in tri]
            draw.polygon(pts, fill=255)
    if dilate_px > 0:
        mask_im = mask_im.filter(ImageFilter.MaxFilter(size=dilate_px * 2 + 1))
    return np.asarray(mask_im) > 127


def dilate_rgb_bleed(rgb: np.ndarray, valid_mask: np.ndarray, iterations: int = 5) -> np.ndarray:
    """Bleed foreground RGB outward into adjacent pixels to eliminate dark/bg edge halos."""
    out = rgb.copy()
    mask = valid_mask.copy()
    for _ in range(iterations):
        # Average valid 4-neighbors into newly uncovered ring
        acc = np.zeros_like(out, dtype=np.int32)
        cnt = np.zeros(mask.shape, dtype=np.int32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sm = np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
            sr = np.roll(np.roll(out, dy, axis=0), dx, axis=1)
            if dy == 1:
                sm[0, :] = False
            elif dy == -1:
                sm[-1, :] = False
            if dx == 1:
                sm[:, 0] = False
            elif dx == -1:
                sm[:, -1] = False
            acc += sr * sm[:, :, None]
            cnt += sm.astype(np.int32)
        grow = (~mask) & (cnt > 0)
        if not np.any(grow):
            break
        out[grow] = (acc[grow] // cnt[grow, None]).astype(np.uint8)
        mask |= grow
    return out


# ---------------------------------------------------------------------------
# Source Kit Loader (Exact Divider-Free Crops)
# ---------------------------------------------------------------------------
class SourceKits:
    def __init__(self, kits_dir: str) -> None:
        self.village = Image.open(os.path.join(kits_dir, KIT_FILES["village"])).convert("RGB")
        self.terrain = Image.open(os.path.join(kits_dir, KIT_FILES["terrain"])).convert("RGB")
        self.trees = Image.open(os.path.join(kits_dir, KIT_FILES["trees"])).convert("RGB")
        self.bamboo_sheet = Image.open(os.path.join(kits_dir, KIT_FILES["bamboo"])).convert("RGB")
        self.props = Image.open(os.path.join(kits_dir, KIT_FILES["props"])).convert("RGB")

        # 1. Village Architecture Trim Sheet (1024x1024, dark dividers at cols 509..514, rows 338..342 & 678..683)
        self.roof_ridge = crop_panel(self.village, (5, 4, 508, 38))
        self.roof_barrel = crop_panel(self.village, (5, 38, 508, 328))
        self.roof_full = crop_panel(self.village, (5, 4, 508, 328))
        self.thatch_reed = crop_panel(self.village, (516, 6, 1018, 326))
        self.plaster_framed = crop_panel(self.village, (6, 344, 507, 676))
        self.plaster_beam_top = crop_panel(self.village, (6, 344, 507, 368))
        self.plaster_inner = crop_panel(self.village, (108, 376, 404, 626))
        self.plaster_base_moss = crop_panel(self.village, (36, 636, 476, 674))
        self.stone_plinth = crop_panel(self.village, (516, 344, 1018, 676))
        self.door_double = crop_panel(self.village, (8, 686, 256, 1018))
        self.door_left_leaf = crop_panel(self.village, (22, 704, 130, 1010))
        self.door_right_leaf = crop_panel(self.village, (136, 704, 244, 1010))
        self.window_double = crop_panel(self.village, (274, 688, 496, 844))
        self.window_pane_single = crop_panel(self.village, (288, 702, 382, 822))
        self.window_awning_full = crop_panel(self.village, (284, 856, 500, 1012))
        self.window_awning_slats = crop_panel(self.village, (292, 868, 496, 920))
        self.wood_planks_light = crop_panel(self.village, (516, 686, 638, 1018))
        self.wood_planks_dark = crop_panel(self.village, (644, 686, 762, 1018))
        self.bamboo_fence = crop_panel(self.village, (770, 690, 1016, 846))
        self.picket_fence = crop_panel(self.village, (768, 856, 1016, 1016))

        # 2. Terrain Trim Sheet (1024x1024, 2x2 grid)
        self.grass_meadow = crop_panel(self.terrain, (4, 4, 508, 508))
        self.dirt_road = crop_panel(self.terrain, (516, 4, 1020, 508))
        self.cliff_limestone = crop_panel(self.terrain, (4, 516, 508, 1020))
        self.cliff_moss_lip = crop_panel(self.terrain, (516, 516, 1020, 676))
        self.cliff_slate = crop_panel(self.terrain, (516, 624, 1020, 892))
        self.cliff_timbers = crop_panel(self.terrain, (516, 898, 1020, 1020))
        self.cliff_composite_br = crop_panel(self.terrain, (516, 516, 1020, 1020))

        # 3. Village Props Trim Sheet (1024x1024, 3x2 grid)
        self.barrel_staves = crop_panel(self.props, (8, 8, 378, 506))
        self.crate_planks = crop_panel(self.props, (390, 8, 704, 248))
        self.firewood_logs = crop_panel(self.props, (390, 256, 704, 376))
        self.firewood_ends = crop_panel(self.props, (390, 384, 704, 506))
        self.granite_stairs = crop_panel(self.props, (754, 10, 978, 246))
        self.granite_stairs_full = crop_panel(self.props, (716, 8, 1016, 248))
        self.well_masonry = crop_panel(self.props, (716, 256, 1016, 506))
        self.cloth_indigo = crop_panel(self.props, (8, 518, 94, 1014))
        self.cloth_crimson = crop_panel(self.props, (100, 518, 186, 1014))
        self.cloth_ochre = crop_panel(self.props, (194, 518, 280, 1014))
        self.cloth_linen = crop_panel(self.props, (288, 518, 376, 1014))
        self.basket_jujube = crop_panel(self.props, (392, 518, 544, 666))
        self.basket_chili = crop_panel(self.props, (552, 518, 704, 666))
        self.basket_herbs = crop_panel(self.props, (392, 670, 544, 818))
        self.basket_grain = crop_panel(self.props, (552, 670, 704, 818))
        self.wine_jar_1 = crop_panel(self.props, (390, 822, 544, 1014))
        self.wine_jar_2 = crop_panel(self.props, (550, 822, 704, 1014))
        self.stall_awning = crop_panel(self.props, (716, 518, 1016, 666))
        self.lattice_railing = crop_panel(self.props, (716, 676, 1016, 816))
        self.lantern_panels = crop_panel(self.props, (716, 824, 1016, 1014))
        self.lantern_single = crop_panel(self.props, (722, 830, 858, 1008))

        # 4. Chroma-keyed Trees (4 bespoke species, zero magenta fringe)
        self.tree_wutong = extract_magenta_sprite(crop_panel(self.trees, (0, 0, 512, 512)), False)
        self.tree_peach = extract_magenta_sprite(crop_panel(self.trees, (512, 0, 1024, 512)), True)
        self.tree_willow = extract_magenta_sprite(crop_panel(self.trees, (0, 512, 512, 1024)), False)
        self.tree_pine = extract_magenta_sprite(crop_panel(self.trees, (512, 512, 1024, 1024)), False)

        # 5. Chroma-keyed Bamboo (5 stalks) and Ground Flora (6 tufts)
        top_row = extract_magenta_sprite(crop_panel(self.bamboo_sheet, (0, 0, 1024, 680)), False, tight_crop=False)
        bot_row = extract_magenta_sprite(crop_panel(self.bamboo_sheet, (0, 680, 1024, 1024)), False, tight_crop=False)
        self.bamboos = split_horizontal_sprites(top_row, min_width=25)
        self.floras = split_horizontal_sprites(bot_row, min_width=25)
        if len(self.bamboos) < 5 or len(self.floras) < 6:
            raise RuntimeError(
                f"Expected 5 bamboos & 6 floras, got {len(self.bamboos)} & {len(self.floras)}"
            )

        # Build reusable seamless canopy-cluster & bark fill textures from our bespoke trees
        self.canopy_oak = self._extract_canopy_tile(self.tree_wutong, (0.20, 0.14, 0.80, 0.56))
        self.canopy_peach = self._extract_canopy_tile(self.tree_peach, (0.22, 0.08, 0.78, 0.42))
        self.canopy_willow = self._extract_canopy_tile(self.tree_willow, (0.14, 0.12, 0.84, 0.62))
        self.canopy_pine = self._extract_canopy_tile(self.tree_pine, (0.26, 0.06, 0.78, 0.36))
        self.bark_oak = self._extract_canopy_tile(self.tree_wutong, (0.43, 0.66, 0.57, 0.90))
        self.bark_pine = self._extract_canopy_tile(self.tree_pine, (0.48, 0.58, 0.65, 0.88))
        self.bark_willow = self._extract_canopy_tile(self.tree_willow, (0.34, 0.68, 0.50, 0.92))

    @staticmethod
    def _extract_canopy_tile(sprite_rgba: Image.Image, frac_box: Tuple[float, float, float, float]) -> Image.Image:
        """Build a solid opaque pixel-art foliage/bark swatch from opaque regions of a bespoke tree."""
        sw, sh = sprite_rgba.size
        x0, y0 = int(sw * frac_box[0]), int(sh * frac_box[1])
        x1, y1 = max(x0 + 8, int(sw * frac_box[2])), max(y0 + 8, int(sh * frac_box[3]))
        sub = sprite_rgba.crop((x0, y0, x1, y1))
        arr = np.asarray(sub)
        rgb = arr[:, :, :3].copy()
        valid = arr[:, :, 3] > 128
        if not np.all(valid):
            rgb = dilate_rgb_bleed(rgb, valid, iterations=24)
        return make_seamless_tile(Image.fromarray(rgb, mode="RGB"), (128, 128), blend_frac=0.25, sharpen=1.1)


# ---------------------------------------------------------------------------
# Group A: Ground & Roads (7 textures -- 128x128 HD-2D feathered 4x4 autotile)
# ---------------------------------------------------------------------------
def _build_rustic_path_tile_128(kits: SourceKits, grass_128: Image.Image) -> Image.Image:
    """
    Craft an original 128x128 rustic Jiangnan mountain village dirt-and-pebble path tile
    that repeats cleanly at 32px cell boundaries (zero grid cuts across the 4x4 autotile)
    while offering organic worn rounded pebbles, warm umber earth clods, and mossy flecks.
    """
    # Build a 128x128 seamless organic path surface, then harmonize only the 4px boundary of each 32px cell
    # with a mean-matched 32px-periodic strip so ALL 16 autotile cells stitch invisibly with ZERO 32px grid!
    macro128 = make_seamless_tile(kits.dirt_road, (128, 128), blend_frac=0.24, sharpen=1.18)
    base32 = make_seamless_tile(kits.dirt_road, (32, 32), blend_frac=0.28, sharpen=1.12)
    base_tile = tile_fill(base32, 128, 128, 32, 32)
    stone128 = make_seamless_tile(kits.stone_plinth, (128, 128), blend_frac=0.24, sharpen=1.12)
    grass_arr = np.asarray(grass_128, dtype=np.float32)

    yy, xx = np.mgrid[0:128, 0:128].astype(np.float32)
    cx = np.minimum(xx % 32.0, 32.0 - (xx % 32.0))
    cy = np.minimum(yy % 32.0, 32.0 - (yy % 32.0))
    # Smoothly transition from 32px-periodic edge (at 0..4px) to pure organic 128x128 interior
    interior_w = np.clip(np.minimum(cx, cy) / 4.5, 0.0, 1.0)[:, :, None]

    b_arr = np.asarray(base_tile, dtype=np.float32)
    m_arr = np.asarray(macro128, dtype=np.float32)
    # Match base32 channel means to macro128 so zero subtle brightness squares appear
    b_arr = b_arr + (m_arr.mean(axis=(0, 1), keepdims=True) - b_arr.mean(axis=(0, 1), keepdims=True))
    s_arr = np.asarray(stone128, dtype=np.float32)

    earth = b_arr * (1.0 - interior_w) + m_arr * interior_w

    # Desaturate & shift toward rustic warm mountain loam (NEVER loud flat orange clay!)
    earth_im = calibrate_rgb(
        Image.fromarray(np.clip(earth, 0, 255).astype(np.uint8), mode="RGB"),
        brightness=0.79,
        contrast=1.12,
        saturation=0.66,
        tint=(0.98, 0.95, 0.84),
    )
    e_arr = np.asarray(earth_im, dtype=np.float32)

    # Hand-sculpt organic worn rounded stepping pebbles & packed-earth clods with warm umber crevices
    rng = np.random.default_rng(20260415)
    # Mix subtle 18% weathered stone texture for earthy grit
    e_arr = e_arr * 0.84 + s_arr * 0.16

    # Scatter subtle organic worn rounded pebbles & olive-moss micro-flecks inside each 32x32 cell
    pebble_canvas = Image.fromarray(np.clip(e_arr, 0, 255).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(pebble_canvas)
    for row in range(4):
        for col in range(4):
            ox, oy = col * 32, row * 32
            # 6-8 tiny irregular rounded worn pebbles / earth clods per 32x32 cell (avoiding 2px border)
            for _ in range(7):
                px = int(ox + rng.integers(3, 27))
                py = int(oy + rng.integers(3, 27))
                rx = int(rng.integers(1, 4))
                ry = int(rng.integers(1, 3))
                # Warm weathered stone/clod tones harmonized with rustic loam
                tone = int(rng.integers(0, 3))
                if tone == 0:
                    fill_c = (138, 114, 78)   # warm dry tan pebble
                    hi_c = (154, 130, 92)
                elif tone == 1:
                    fill_c = (116, 98, 72)    # muted river-stone grey-brown
                    hi_c = (134, 114, 86)
                else:
                    fill_c = (102, 82, 54)    # packed umber earth clod
                    hi_c = (118, 96, 66)
                crevice_c = (74, 58, 38)
                draw.ellipse([px - rx, py - ry + 1, px + rx, py + ry + 1], fill=crevice_c)
                draw.ellipse([px - rx, py - ry, px + rx, py + ry], fill=fill_c)
                draw.point((px, max(oy, py - ry)), fill=hi_c)

            # 3-4 tiny olive-moss crevice flecks per cell so road melts visually into village grass
            for _ in range(4):
                mx = int(ox + rng.integers(2, 29))
                my = int(oy + rng.integers(2, 29))
                draw.point((mx, my), fill=(84, 88, 48))
                if rng.random() < 0.5:
                    draw.point((min(127, mx + 1), my), fill=(74, 80, 42))

    p_arr = np.asarray(pebble_canvas, dtype=np.float32)
    # Very gentle fine pixel-art soil grain + subtle olive tie-in (6%)
    grain = rng.normal(0.0, 3.2, size=(128, 128, 1))
    p_arr = p_arr * 0.94 + grass_arr * 0.06 + grain
    return Image.fromarray(np.clip(p_arr, 24, 195).astype(np.uint8), mode="RGB")


def _build_feathered_autotile_mask_128(
    orig_mask_64: np.ndarray,
    path_rgb_128: np.ndarray,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Build a 128x128 soft-feathered 4x4 bitmask autotile alpha mask (32x32 per sub-tile).
    Preserves exact open/connected topology of all 16 sub-tiles while carving organic wavy
    dirt-to-grass contours with a 5-7px alpha ramp (255 -> 195 -> 130 -> 65 -> 20 -> 0)
    plus scattered grass-tuft/pebble edge dapples and zero cross-cell bleed!
    Returns (alpha_128_u8, edge_grass_blend_128_f32).
    """
    alpha_full = np.zeros((128, 128), dtype=np.uint8)
    rim_blend_full = np.zeros((128, 128), dtype=np.float32)
    path_luma = (
        0.299 * path_rgb_128[:, :, 0]
        + 0.587 * path_rgb_128[:, :, 1]
        + 0.114 * path_rgb_128[:, :, 2]
    ) / 255.0

    yy, xx = np.mgrid[0:32, 0:32].astype(np.float32)
    rng = np.random.default_rng(20260422)

    for r in range(4):
        for c in range(4):
            orig_cell = orig_mask_64[r * 16 : (r + 1) * 16, c * 16 : (c + 1) * 16].astype(np.float32) / 255.0
            cell_fill = float(orig_cell.mean())

            # Cell (3,3) is completely empty (0%)
            if cell_fill < 0.02:
                continue
            # Cell (0,0) is 100% solid interior road tile (all 4 edges & corners connected)
            if cell_fill > 0.995:
                alpha_full[r * 32 : (r + 1) * 32, c * 32 : (c + 1) * 32] = 255
                continue

            # Detect which of the 4 cardinal edges of THIS cell are connected vs open-to-grass
            # Check central half (4:12) so corner notches do not falsely trigger open-edge carving!
            conn_n = float(orig_cell[0:2, 4:12].mean()) > 0.78
            conn_s = float(orig_cell[14:16, 4:12].mean()) > 0.78
            conn_w = float(orig_cell[4:12, 0:2].mean()) > 0.78
            conn_e = float(orig_cell[4:12, 14:16].mean()) > 0.78

            # Upscale ONLY this isolated 16x16 cell to 32x32 (zero bleed from neighboring cells!)
            cell_im = Image.fromarray((orig_cell * 255.0).astype(np.uint8), mode="L")
            up = np.asarray(cell_im.resize((32, 32), Image.Resampling.BILINEAR), dtype=np.float32) / 255.0
            # Pad with own edge values before smoothing so open borders stay open & connected borders stay solid
            pad = np.pad(up, 5, mode="edge")
            smooth_pad = np.asarray(
                Image.fromarray((pad * 255.0).astype(np.uint8), mode="L").filter(ImageFilter.GaussianBlur(radius=3.0)),
                dtype=np.float32,
            ) / 255.0
            base_cov = smooth_pad[5:37, 5:37]

            # Build rich organic wavy dirt-edge contour + pebble/grass-tuft breakup inside this 32x32 cell
            phase = r * 2.3 + c * 1.7
            wave = (
                0.15 * np.sin(xx * 0.36 + phase)
                + 0.14 * np.cos(yy * 0.34 - phase * 1.3)
                + 0.08 * np.sin((xx - yy) * 0.48 + phase * 0.9)
            )
            sub_luma = path_luma[r * 32 : (r + 1) * 32, c * 32 : (c + 1) * 32]
            pebble_nudge = (sub_luma - 0.42) * 0.32
            tuft_dapple = rng.normal(0.0, 0.085, size=(32, 32))

            # Protect ONLY truly connected border spans (where original border > 0.80) so adjacent road tiles
            # stitch with ZERO cracks while open corners & open edges wave & feather deeply!
            conn_lock = np.zeros((32, 32), dtype=np.float32)
            if conn_n:
                top_mask = np.clip((up[0, :] - 0.65) / 0.25, 0.0, 1.0)[None, :]
                conn_lock = np.maximum(conn_lock, np.clip(1.0 - yy / 3.5, 0.0, 1.0) * top_mask)
            if conn_s:
                bot_mask = np.clip((up[31, :] - 0.65) / 0.25, 0.0, 1.0)[None, :]
                conn_lock = np.maximum(conn_lock, np.clip(1.0 - (31.0 - yy) / 3.5, 0.0, 1.0) * bot_mask)
            if conn_w:
                lft_mask = np.clip((up[:, 0] - 0.65) / 0.25, 0.0, 1.0)[:, None]
                conn_lock = np.maximum(conn_lock, np.clip(1.0 - xx / 3.5, 0.0, 1.0) * lft_mask)
            if conn_e:
                rgt_mask = np.clip((up[:, 31] - 0.65) / 0.25, 0.0, 1.0)[:, None]
                conn_lock = np.maximum(conn_lock, np.clip(1.0 - (31.0 - xx) / 3.5, 0.0, 1.0) * rgt_mask)

            # Deeply carve open edges inward (7-9px organic wavy inset) so NO stiff square silhouette survives!
            open_carve = np.zeros((32, 32), dtype=np.float32)
            if not conn_n:
                open_carve = np.maximum(open_carve, np.clip((8.2 - yy) / 8.2, 0.0, 1.0) * 0.72)
            if not conn_s:
                open_carve = np.maximum(open_carve, np.clip((8.2 - (31.0 - yy)) / 8.2, 0.0, 1.0) * 0.72)
            if not conn_w:
                open_carve = np.maximum(open_carve, np.clip((8.2 - xx) / 8.2, 0.0, 1.0) * 0.72)
            if not conn_e:
                open_carve = np.maximum(open_carve, np.clip((8.2 - (31.0 - xx)) / 8.2, 0.0, 1.0) * 0.72)

            # Also gently round open inner-corner notches (NW/NE/SW/SE where original corner < 0.75)
            corner_checks = [
                (float(orig_cell[0:3, 0:3].mean()) < 0.78, np.hypot(xx, yy)),
                (float(orig_cell[0:3, 13:16].mean()) < 0.78, np.hypot(31.0 - xx, yy)),
                (float(orig_cell[13:16, 0:3].mean()) < 0.78, np.hypot(xx, 31.0 - yy)),
                (float(orig_cell[13:16, 13:16].mean()) < 0.78, np.hypot(31.0 - xx, 31.0 - yy)),
            ]
            for is_open_corner, cdist in corner_checks:
                if is_open_corner:
                    open_carve = np.maximum(open_carve, np.clip((9.5 - cdist) / 9.5, 0.0, 1.0) * 0.78)

            # Combine smooth coverage + organic wave/pebble/tuft breakup - open_carve
            field = base_cov - open_carve * (1.0 - conn_lock) + (wave + pebble_nudge + tuft_dapple) * (1.0 - conn_lock)

            # Rich 6-8px feathered alpha gradient (255 -> 215 -> 165 -> 115 -> 68 -> 26 -> 0)
            a_f = np.clip((field - 0.18) / 0.68, 0.0, 1.0)
            a_f = np.maximum(a_f, conn_lock)
            levels = np.array([0.0, 26.0, 68.0, 118.0, 172.0, 220.0, 255.0], dtype=np.float32)
            idx = np.clip(np.round(a_f * (len(levels) - 1)).astype(np.int32), 0, len(levels) - 1)
            a_u8 = levels[idx].astype(np.uint8)

            # Open borders strictly reach 0 at outer 1-2px so quads NEVER expose hard geometric cut lines
            if not conn_n:
                a_u8[0, :] = 0
                a_u8[1, :] = np.minimum(a_u8[1, :], 32)
            if not conn_s:
                a_u8[31, :] = 0
                a_u8[30, :] = np.minimum(a_u8[30, :], 32)
            if not conn_w:
                a_u8[:, 0] = 0
                a_u8[:, 1] = np.minimum(a_u8[:, 1], 32)
            if not conn_e:
                a_u8[:, 31] = 0
                a_u8[:, 30] = np.minimum(a_u8[:, 30], 32)

            # Subtle organic mossy dirt specks scattered just outside main wavy edge
            edge_halo = (a_f > 0.06) & (a_f < 0.24) & (rng.random((32, 32)) < 0.20)
            a_u8 = np.where(edge_halo & (a_u8 == 0), 46, a_u8).astype(np.uint8)
            if not conn_n:
                a_u8[0, :] = 0
            if not conn_s:
                a_u8[31, :] = 0
            if not conn_w:
                a_u8[:, 0] = 0
            if not conn_e:
                a_u8[:, 31] = 0

            # Outer 4-6px rim blend factor toward mossy olive-earth (T_Cao_JN)
            rim = np.clip((0.96 - a_f) * 0.78, 0.0, 0.62) * (1.0 - conn_lock)

            alpha_full[r * 32 : (r + 1) * 32, c * 32 : (c + 1) * 32] = a_u8
            rim_blend_full[r * 32 : (r + 1) * 32, c * 32 : (c + 1) * 32] = rim

    return alpha_full, rim_blend_full


def build_ground_and_roads(kits: SourceKits, orig_dir: str, out_dir: str) -> None:
    # 1. T_Cao_JN.png (128x128 RGB) - crisp seamless olive-sage Jiangnan meadow grass w/ fine micro-tufts & soil specks
    cao = make_seamless_tile(kits.grass_meadow, (128, 128), blend_frac=0.24, sharpen=1.18)
    cao = calibrate_rgb(cao, brightness=0.90, contrast=1.07, saturation=0.90, tint=(0.98, 1.01, 0.88))
    # Subtle warm earth micro-speckles so meadow grass harmonizes organically with feathered dirt paths
    rng_g = np.random.default_rng(20260409)
    cao_arr = np.asarray(cao, dtype=np.float32)
    speck_mask = rng_g.random((128, 128)) < 0.035
    soil_col = np.array([104.0, 84.0, 52.0])[None, None, :]
    cao_arr = np.where(speck_mask[:, :, None], cao_arr * 0.55 + soil_col * 0.45, cao_arr)
    cao = Image.fromarray(np.clip(cao_arr, 20, 190).astype(np.uint8), mode="RGB")
    cao.save(os.path.join(out_dir, "T_Cao_JN.png"))

    # 2. landscape_albedo.png (128x128 RGB) - matching cohesive meadow grass with phase shift
    land_src = kits.grass_meadow.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    land = make_seamless_tile(land_src, (128, 128), blend_frac=0.24, sharpen=1.16)
    land = calibrate_rgb(land, brightness=0.89, contrast=1.06, saturation=0.90, tint=(0.98, 1.01, 0.88))
    l_arr = np.asarray(land, dtype=np.float32)
    speck_l = rng_g.random((128, 128)) < 0.035
    l_arr = np.where(speck_l[:, :, None], l_arr * 0.55 + soil_col * 0.45, l_arr)
    land = Image.fromarray(np.clip(l_arr, 20, 190).astype(np.uint8), mode="RGB")
    land.save(os.path.join(out_dir, "landscape_albedo.png"))

    # 3. T_Cliff_Grass_D.png (128x128 RGB) - deeper moss-olive cliff top grass
    cliff_grass = make_seamless_tile(kits.grass_meadow.rotate(90), (128, 128), blend_frac=0.24, sharpen=1.18)
    cliff_grass = calibrate_rgb(cliff_grass, brightness=0.80, contrast=1.12, saturation=0.90, tint=(0.94, 0.98, 0.85))
    cliff_grass.save(os.path.join(out_dir, "T_Cliff_Grass_D.png"))

    # 4. T_Lu_JN.png (128x128 RGB) - textured rustic Jiangnan mountain path (loam + worn rounded pebbles + moss flecks)
    lu = _build_rustic_path_tile_128(kits, cao)
    lu.save(os.path.join(out_dir, "T_Lu_JN.png"))

    # 5. T_Ground_1_M.png (128x128 RGB) - organic soft-feathered 4x4 bitmask autotile alpha mask
    orig_m_64 = np.asarray(Image.open(os.path.join(orig_dir, "T_Ground_1_M.png")).convert("L"), dtype=np.uint8)
    lu_arr = np.asarray(lu, dtype=np.uint8)
    alpha_128, rim_blend = _build_feathered_autotile_mask_128(orig_m_64, lu_arr)
    Image.fromarray(np.dstack([alpha_128, alpha_128, alpha_128]), mode="RGB").save(
        os.path.join(out_dir, "T_Ground_1_M.png")
    )

    # 6. T_Road_Masked_JN.png (128x128 RGBA) - rustic village path RGB with olive-earth rim tint + feathered 4x4 alpha
    cao_rgb = np.asarray(cao, dtype=np.float32)
    # Tint outer 3-5px rim gently toward mossy olive-earth (T_Cao_JN) so road melts seamlessly into meadow grass
    road_rgb = lu_arr.astype(np.float32) * (1.0 - rim_blend[:, :, None]) + cao_rgb * rim_blend[:, :, None]
    road_rgba = np.dstack([np.clip(road_rgb, 0, 255).astype(np.uint8), alpha_128])
    Image.fromarray(road_rgba, mode="RGBA").save(os.path.join(out_dir, "T_Road_Masked_JN.png"))

    # 7. T_Ground_Base_D.png (64x64 RGBA) - muted mossy gravel stone base with semi-transparent alpha [93..151]
    base_stone = make_seamless_tile(kits.stone_plinth, (64, 64), blend_frac=0.24, sharpen=1.12)
    base_dirt = make_seamless_tile(kits.dirt_road, (64, 64), blend_frac=0.24, sharpen=1.05)
    b_arr = np.asarray(base_stone, dtype=np.float32) * 0.58 + np.asarray(base_dirt, dtype=np.float32) * 0.42
    b_rgb = calibrate_rgb(Image.fromarray(b_arr.astype(np.uint8)), brightness=0.82, contrast=1.06, saturation=0.68)
    b_luma = np.asarray(b_rgb.convert("L"), dtype=np.float32) / 255.0
    b_alpha = np.clip(95.0 + b_luma * 54.0, 93, 151).astype(np.uint8)
    Image.fromarray(np.dstack([np.asarray(b_rgb), b_alpha]), mode="RGBA").save(
        os.path.join(out_dir, "T_Ground_Base_D.png")
    )


# ---------------------------------------------------------------------------
# Group B: Cliffs & Rocks (6 textures)
# ---------------------------------------------------------------------------
def build_cliffs_and_rocks(kits: SourceKits, orig_dir: str, out_dir: str) -> None:
    # Prepare rich Jiangnan cliff swatches (warm limestone + slate + moss lip + timbers)
    rock_limestone = calibrate_rgb(kits.cliff_limestone, brightness=0.78, contrast=1.12, saturation=0.92)
    rock_slate = calibrate_rgb(kits.cliff_slate, brightness=0.82, contrast=1.10, saturation=0.94)
    moss_lip = calibrate_rgb(kits.cliff_moss_lip, brightness=0.86, contrast=1.08, saturation=0.92)
    timbers = calibrate_rgb(kits.cliff_timbers, brightness=0.92, contrast=1.10, saturation=0.96)
    grass_top = calibrate_rgb(make_seamless_tile(kits.grass_meadow, (64, 64)), brightness=0.84, contrast=1.08)

    # 8. T_Cliff_Base_D.png (256x256 RGB) & 10. T_Cliff_Side_JN.png (256x256 RGB)
    # Exact UV layout verified from 56 JHCliff_* GLBs:
    #   [0..192, 0..128]   : main cliff wall (top 26px overhanging moss lip, below: stratified slate/limestone)
    #   [96..192, 128..160]: lower cliff rock strip (used by bottom exterior/triangle bands)
    #   [0..96, 128..256]  : horizontal dark-timber retaining beams
    #   [96..224, 160..256]: dark undercut ledge + mossy grass terrace
    #   [192..256, 0..256] : top grass corner [192..256, 0..26] + deep cliff shadow rock
    def compose_cliff_256(with_grass_overhang: bool) -> Image.Image:
        cv = Image.new("RGB", (256, 256), (48, 46, 36))
        # Main rock face [0..192, 0..160]
        paste_tiled(cv, rock_slate, (0, 0, 192, 160), tile_w=96, tile_h=80, flip_alt_x=True)
        # Blend subtle stratified limestone character into upper cliff
        lime_strip = tile_fill(rock_limestone, 192, 128, tile_w=96, tile_h=96)
        rock_crop = cv.crop((0, 0, 192, 128))
        cv.paste(Image.blend(rock_crop, lime_strip, 0.42), (0, 0))

        # Far-right shadow cliff & upper grass corner
        paste_tiled(cv, calibrate_rgb(rock_slate, brightness=0.68), (192, 26, 256, 224), tile_w=64, tile_h=64)
        paste_tiled(cv, grass_top, (192, 0, 256, 30), tile_w=32, tile_h=30)
        paste_tiled(cv, grass_top, (192, 220, 256, 256), tile_w=32, tile_h=36)

        # Horizontal weathered timber retaining beams [0..96, 128..256]
        paste_tiled(cv, timbers, (0, 128, 96, 256), tile_w=96, tile_h=32)

        # Lower right dark shadow beam ledge [96..224, 160..212] + mossy terrace [96..256, 212..256]
        paste_tiled(cv, calibrate_rgb(timbers, brightness=0.62, contrast=1.15), (96, 160, 224, 214), tile_w=64, tile_h=27)
        paste_tiled(cv, grass_top, (96, 212, 256, 256), tile_w=48, tile_h=44)

        if with_grass_overhang:
            # Crisp overhanging mossy grass lip along the top of the cliff wall [0..192, 0..28]
            lip_img = tile_fill(moss_lip, 192, 34, tile_w=96, tile_h=34)
            # Soft jagged moss fringe transition into rock at Y=16..34
            lip_arr = np.asarray(lip_img, dtype=np.float32)
            base_arr = np.asarray(cv.crop((0, 0, 192, 34)), dtype=np.float32)
            yy = np.arange(34)[:, None]
            xx = np.arange(192)[None, :]
            wave = 16.0 + 5.0 * np.sin(xx * 0.27) + 3.0 * np.cos(xx * 0.61)
            alpha = np.clip((wave - yy) / 6.0, 0.0, 1.0)[:, :, None]
            comp = (lip_arr * alpha + base_arr * (1.0 - alpha)).astype(np.uint8)
            cv.paste(Image.fromarray(comp, mode="RGB"), (0, 0))
        return cv

    cliff_base_d = compose_cliff_256(with_grass_overhang=True)
    cliff_side_jn = compose_cliff_256(with_grass_overhang=True)
    cliff_base_d.save(os.path.join(out_dir, "T_Cliff_Base_D.png"))
    cliff_side_jn.save(os.path.join(out_dir, "T_Cliff_Side_JN.png"))

    # 9. T_Cliff_Base_M.png (256x256 RGB) - cleanly regenerated overhanging moss mask
    m_arr = np.zeros((256, 256), dtype=np.uint8)
    xx = np.arange(256)
    # Recreate horizontal moss-lip bands & corner highlight procedurally (0 WS pixels)
    for band_y, x_start, x_end, amp in [
        (0, 190, 224, 24),
        (98, 0, 100, 12),
        (132, 0, 190, 8),
        (178, 0, 100, 6),
        (178, 150, 256, 6),
        (214, 96, 224, 22),
    ]:
        for x in range(x_start, x_end):
            depth = int(max(3, amp * (0.65 + 0.35 * math.sin(x * 0.25 + band_y))))
            y_hi = min(256, band_y + depth)
            m_arr[band_y:y_hi, x] = 255
    Image.fromarray(np.dstack([m_arr, m_arr, m_arr]), mode="RGB").save(
        os.path.join(out_dir, "T_Cliff_Base_M.png")
    )

    # 11-13. Large 2048x2048 Cliff/Boulder Atlases:
    #   T_XuanyaNew001.png, T_XuanyaNew002.png, T_Xuanya_jiangnan001.png
    # Strategy: 100% original HD-2D stratified limestone + dark slate + moss tufts,
    # modulated ONLY by heavily blurred (sigma=22px) macro lighting/AO envelope and
    # blurred moss-top probability map so 3D boulder volume & top-moss stay UV-locked
    # while ZERO original WS rock pixels survive!
    limestone_tile = make_seamless_tile(kits.cliff_limestone, (256, 256), blend_frac=0.22, sharpen=1.18)
    slate_tile = make_seamless_tile(kits.cliff_slate, (256, 256), blend_frac=0.22, sharpen=1.15)
    moss_tile = make_seamless_tile(kits.grass_meadow, (128, 128), blend_frac=0.24, sharpen=1.18)
    moss_tile = calibrate_rgb(moss_tile, brightness=0.88, contrast=1.12, saturation=1.05)

    for fname, seed, slate_mix, base_gain in [
        ("T_XuanyaNew001.png", 101, 0.42, 0.92),
        ("T_XuanyaNew002.png", 202, 0.55, 0.88),
        ("T_Xuanya_jiangnan001.png", 303, 0.30, 1.00),
    ]:
        orig = Image.open(os.path.join(orig_dir, fname)).convert("RGB")
        w, h = orig.size

        # Extract ONLY ultra-low-frequency macro AO & macro moss placement (radius=22px destroys all detail)
        macro_rgb = np.asarray(orig.filter(ImageFilter.GaussianBlur(radius=22)), dtype=np.float32)
        macro_luma = (0.299 * macro_rgb[:, :, 0] + 0.587 * macro_rgb[:, :, 1] + 0.114 * macro_rgb[:, :, 2]) / 255.0
        # Normalize AO envelope around 1.0 with sculpted dark crevices [0.42 .. 1.32]
        mean_l = max(0.15, float(macro_luma.mean()))
        ao_env = np.clip((macro_luma / mean_l) ** 0.72, 0.42, 1.32)[:, :, None]

        # Macro moss map (where original rock cap is distinctly green-olive)
        green_excess = (macro_rgb[:, :, 1] - 0.55 * macro_rgb[:, :, 0] - 0.45 * macro_rgb[:, :, 2]) / 255.0
        moss_prob = np.clip((green_excess - 0.025) * 9.0, 0.0, 0.90)[:, :, None]

        # Build 100% original HD-2D rock canvas with multi-scale non-repeating layers (no horizontal striping)
        rng = np.random.default_rng(seed)
        rock_a = np.asarray(tile_fill(limestone_tile, w, h, 320, 320, flip_alt_x=True), dtype=np.float32)
        rock_b = np.asarray(
            tile_fill(slate_tile.rotate(90), w, h, 288, 288, flip_alt_x=True),
            dtype=np.float32,
        )
        rock_c = np.asarray(
            tile_fill(limestone_tile.rotate(180), w, h, 224, 224, flip_alt_x=True),
            dtype=np.float32,
        )
        rock_b = np.roll(np.roll(rock_b, int(rng.integers(50, 210)), axis=0), int(rng.integers(50, 210)), axis=1)
        rock_c = np.roll(np.roll(rock_c, int(rng.integers(30, 190)), axis=0), int(rng.integers(30, 190)), axis=1)

        # Smooth multi-frequency spatial blend between stratified limestone, rotated limestone, and dark slate
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        f1 = 0.5 + 0.5 * np.sin(xx * 0.007 + yy * 0.004 + seed) * np.cos(yy * 0.009 - xx * 0.003)
        f2 = 0.5 + 0.5 * np.cos(xx * 0.011 - yy * 0.008 + seed * 1.7)
        rock_lime = rock_a * (0.55 + 0.35 * f2)[:, :, None] + rock_c * (0.45 - 0.35 * f2)[:, :, None]
        w_slate = np.clip(slate_mix + (f1 - 0.5) * 0.42, 0.12, 0.86)[:, :, None]
        rock_orig = rock_lime * (1.0 - w_slate) + rock_b * w_slate

        # Add bespoke moss patches on upper rock surfaces
        moss_canvas = np.asarray(tile_fill(moss_tile, w, h, 128, 128, flip_alt_x=True), dtype=np.float32)
        # Modulate moss edge with moss pixel-art brightness for organic pixel tufts
        moss_tuft = np.clip((moss_canvas[:, :, 1:2] / 120.0), 0.55, 1.25)
        eff_moss = np.clip(moss_prob * moss_tuft, 0.0, 0.92)

        comp = rock_orig * (1.0 - eff_moss) + moss_canvas * eff_moss
        # Apply macro AO volume & earthy Jiangnan calibration
        comp = comp * ao_env * base_gain
        # Crisp subtle 4-bit-ish pixel-art contrast punch (never muddy)
        comp = (comp - 68.0) * 1.12 + 68.0
        out_im = Image.fromarray(np.clip(comp, 14, 232).astype(np.uint8), mode="RGB")
        out_im = ImageEnhance.Sharpness(out_im).enhance(1.18)
        out_im.save(os.path.join(out_dir, fname))


# ---------------------------------------------------------------------------
# Group C1: T_jiangnan001.png (2048x2048 RGB) - ALL Wutong Village Houses!
# ---------------------------------------------------------------------------
def paint_rustic_lattice_window(
    canvas: Image.Image,
    box: Tuple[int, int, int, int],
    cols: int = 3,
    rows: int = 3,
    frame_px: int = 3,
    seed: int = 11,
) -> None:
    """Paint a weathered Song-dynasty dark-chestnut lattice window over dim smoky interior."""
    x0, y0, x1, y1 = box
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    rng = np.random.default_rng(seed)

    # Dim smoky muted taupe-brown interior/rice-paper backing (NEVER bright cream-white!)
    yy = np.linspace(0.0, 1.0, h)[:, None]
    xx = np.linspace(0.0, 1.0, w)[None, :]
    # Subtle top eave shadow + soft vignette toward frame edges
    eave_shade = 0.72 + 0.28 * np.clip(yy * 1.4, 0.0, 1.0)
    edge_dist = np.minimum(np.minimum(xx, 1.0 - xx), np.minimum(yy, 1.0 - yy))
    vignette = 0.80 + 0.20 * np.clip(edge_dist * 4.5, 0.0, 1.0)
    shade = eave_shade * vignette

    base_col = np.array([94.0, 84.0, 70.0])[None, None, :]  # calm muted taupe #5E5446
    arr = base_col * shade[:, :, None] + rng.normal(0.0, 3.0, size=(h, w, 1))
    patch = Image.fromarray(np.clip(arr, 28, 128).astype(np.uint8), mode="RGB")
    d = ImageDraw.Draw(patch)

    wood_out = (34, 24, 17)      # #221811 deep chestnut outline
    wood_mid = (66, 48, 34)      # #423022 weathered chestnut stile
    wood_hi = (88, 65, 46)       # #58412E subtle bevel highlight
    mullion = (46, 33, 24)       # #2E2118 dark lattice bar
    mullion_hi = (74, 54, 38)    # #4A3626 lattice edge catchlight

    # Inner Song-dynasty geometric wooden lattice mullions
    ix0, iy0 = frame_px, frame_px
    ix1, iy1 = max(ix0 + 1, w - frame_px - 1), max(iy0 + 1, h - frame_px - 1)
    for c in range(1, cols):
        mx = ix0 + int(round((ix1 - ix0) * c / cols))
        d.line([(mx, iy0), (mx, iy1)], fill=mullion, width=2)
        d.line([(mx - 1, iy0), (mx - 1, iy1)], fill=mullion_hi, width=1)
    for r in range(1, rows):
        my = iy0 + int(round((iy1 - iy0) * r / rows))
        d.line([(ix0, my), (ix1, my)], fill=mullion, width=2)
        d.line([(ix0, my - 1), (ix1, my - 1)], fill=mullion_hi, width=1)
    # Traditional inner stepped corner fret inset if pane is large enough
    if (ix1 - ix0) >= 18 and (iy1 - iy0) >= 18:
        d.rectangle([ix0 + 3, iy0 + 3, ix1 - 3, iy1 - 3], outline=mullion)

    # Outer weathered dark-walnut wooden frame
    for i in range(frame_px):
        col = wood_out if i == 0 else (wood_hi if i == 1 else wood_mid)
        d.rectangle([i, i, w - 1 - i, h - 1 - i], outline=col)
    if frame_px >= 2:
        d.rectangle([frame_px, frame_px, w - 1 - frame_px, h - 1 - frame_px], outline=wood_out)

    canvas.paste(patch, (x0, y0))


def paint_rustic_inn_door_panel(
    canvas: Image.Image,
    box: Tuple[int, int, int, int],
    seed: int = 23,
    with_knocker: bool = False,
    knocker_right: bool = True,
) -> None:
    """
    Paint an authentic rustic Song-dynasty Jiangnan Inn wooden door panel:
    Upper 58% = dark weathered wooden lattice over dim smoky taupe interior (#564D40).
    Middle = solid dark-chestnut horizontal lock rail.
    Lower 42% = solid dark carved wooden kick-panel with recessed bevel.
    """
    x0, y0, x1, y1 = box
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    rng = np.random.default_rng(seed)

    split_y = int(round(h * 0.57))
    rail_h = max(3, min(5, h // 14))

    # Start with weathered dark-chestnut wooden base
    arr = np.zeros((h, w, 3), dtype=np.float32)
    arr[:, :] = (64.0, 46.0, 33.0)
    col_grain = rng.normal(0.0, 4.5, size=(1, w, 1))
    fine = rng.normal(0.0, 2.5, size=(h, w, 1))
    arr += col_grain + fine
    patch = Image.fromarray(np.clip(arr, 24, 115).astype(np.uint8), mode="RGB")

    # Upper 58%: dark lattice over smoky muted taupe-brown backing
    paint_rustic_lattice_window(
        patch,
        (2, 2, w - 2, max(8, split_y)),
        cols=3,
        rows=4,
        frame_px=2,
        seed=seed + 101,
    )

    d = ImageDraw.Draw(patch)
    wood_dark = (32, 22, 16)
    wood_mid = (62, 44, 31)
    wood_hi = (86, 63, 44)
    panel_face = (70, 50, 35)
    panel_shadow = (38, 26, 18)

    # Middle solid horizontal lock rail
    d.rectangle([1, split_y, w - 2, split_y + rail_h], fill=wood_mid)
    d.line([(1, split_y), (w - 2, split_y)], fill=wood_hi)
    d.line([(1, split_y + rail_h), (w - 2, split_y + rail_h)], fill=wood_dark)

    # Lower 42%: solid dark carved wooden kick-panel with recessed beveled molding
    ky0 = split_y + rail_h + 2
    ky1 = h - 4
    kx0, kx1 = 4, w - 5
    if ky1 > ky0 + 6 and kx1 > kx0 + 4:
        d.rectangle([kx0, ky0, kx1, ky1], fill=panel_face, outline=wood_dark)
        d.line([(kx0 + 1, ky0 + 1), (kx1 - 1, ky0 + 1)], fill=panel_shadow)
        d.line([(kx0 + 1, ky0 + 1), (kx0 + 1, ky1 - 1)], fill=panel_shadow)
        d.line([(kx0 + 1, ky1 - 1), (kx1 - 1, ky1 - 1)], fill=wood_hi)
        d.line([(kx1 - 1, ky0 + 1), (kx1 - 1, ky1 - 1)], fill=wood_hi)
        if ky1 - ky0 >= 12 and kx1 - kx0 >= 10:
            d.rectangle([kx0 + 3, ky0 + 3, kx1 - 3, ky1 - 3], outline=panel_shadow)

    # Outer crisp door stile frame
    d.rectangle([0, 0, w - 1, h - 1], outline=wood_dark)
    d.rectangle([1, 1, w - 2, h - 2], outline=wood_mid)
    # Subtle dark dampness along bottom doorstep edge
    d.rectangle([1, h - 3, w - 2, h - 2], fill=panel_shadow)

    if with_knocker and w >= 16 and h >= 32:
        kx = (w - 6) if knocker_right else 5
        ky = split_y + rail_h // 2
        d.rectangle([kx - 1, ky - 1, kx + 1, ky + 1], fill=(42, 34, 28))
        d.ellipse([kx - 2, ky, kx + 2, ky + 4], outline=(124, 100, 64))

    canvas.paste(patch, (x0, y0))


def paint_bamboo_rollup_blind(
    canvas: Image.Image,
    box: Tuple[int, int, int, int],
    seed: int = 37,
) -> None:
    """Paint a flat horizontal woven bamboo roll-up blind (manh truc) with 2 dark vertical tie cords."""
    x0, y0, x1, y1 = box
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    rng = np.random.default_rng(seed)

    arr = np.zeros((h, w, 3), dtype=np.float32)
    slat_palette = [
        (126.0, 102.0, 72.0),  # #7E6648 warm weathered bamboo
        (108.0, 86.0, 60.0),   # #6C563C mid reed
        (136.0, 112.0, 78.0),  # #88704E sun-bleached slat
        (92.0, 72.0, 50.0),    # #5C4832 darker aged reed
    ]
    for y in range(h):
        if y % 3 == 2:
            # Crisp 1px horizontal shadow groove between woven bamboo reeds
            arr[y, :] = (66.0, 50.0, 34.0)
        else:
            base = slat_palette[(y // 3) % len(slat_palette)]
            arr[y, :] = base
            # Subtle organic horizontal grain variation along each reed
            arr[y, :] += rng.normal(0.0, 4.5, size=(w, 1))
    # Subtle top shadow under roof eave and rolled bamboo dowel shadow near bottom
    yy = np.linspace(0.0, 1.0, h)[:, None]
    eave_fade = 0.78 + 0.22 * np.clip(yy * 4.0, 0.0, 1.0)
    arr *= eave_fade[:, :, None]

    patch = Image.fromarray(np.clip(arr, 24, 165).astype(np.uint8), mode="RGB")
    d = ImageDraw.Draw(patch)

    # Outer subtle vertical woven binding trim
    d.line([(0, 0), (0, h - 1)], fill=(48, 36, 24))
    d.line([(w - 1, 0), (w - 1, h - 1)], fill=(48, 36, 24))

    # 2 subtle vertical dark braided tie-cords
    cord_l = max(4, int(round(w * 0.25)))
    cord_r = min(w - 5, int(round(w * 0.75)))
    for cx in (cord_l, cord_r):
        d.line([(cx, 0), (cx, h - 1)], fill=(44, 32, 22))
        d.line([(cx + 1, 0), (cx + 1, h - 1)], fill=(72, 54, 38))

    # Thicker horizontal rolled bamboo rod at bottom band (Y ~ 48..56 of 64px blind)
    roll_y = min(h - 6, int(round(h * 0.76)))
    d.rectangle([0, roll_y, w - 1, roll_y + 4], fill=(96, 74, 48))
    d.line([(0, roll_y), (w - 1, roll_y)], fill=(134, 108, 74))
    d.line([(0, roll_y + 4), (w - 1, roll_y + 4)], fill=(44, 32, 22))

    canvas.paste(patch, (x0, y0))


def paint_cottage_door_leaf(
    canvas: Image.Image,
    box: Tuple[int, int, int, int],
    center_on_right: bool = True,
    seed: int = 53,
) -> None:
    """
    Paint ONE crisp weathered dark-chestnut village plank door leaf designed to mirror
    seamlessly into a symmetrical double door (outer hinge side + 3 oak planks + upper/lower
    horizontal crossbars with wrought-iron stud pins + one understated bronze ring knocker).
    """
    x0, y0, x1, y1 = box
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    rng = np.random.default_rng(seed)

    # Weathered dark-chestnut base planks (3 vertical planks across inner width)
    arr = np.zeros((h, w, 3), dtype=np.float32)
    plank_tones = [(86.0, 62.0, 44.0), (76.0, 54.0, 38.0), (82.0, 58.0, 41.0)]
    inner_x0, inner_x1 = 3, max(4, w - 3)
    inner_w = max(1, inner_x1 - inner_x0)
    for x in range(w):
        if x < inner_x0 or x >= inner_x1:
            arr[:, x] = (68.0, 48.0, 34.0)
        else:
            pidx = min(2, int((x - inner_x0) * 3 / inner_w))
            arr[:, x] = plank_tones[pidx]
    # Vertical wood grain & subtle bottom damp darkening
    arr += rng.normal(0.0, 3.8, size=(1, w, 1)) + rng.normal(0.0, 2.2, size=(h, w, 1))
    yy = np.linspace(0.0, 1.0, h)[:, None]
    damp = 1.0 - 0.18 * np.clip((yy - 0.72) / 0.28, 0.0, 1.0)
    top_sh = 0.86 + 0.14 * np.clip(yy * 5.0, 0.0, 1.0)
    arr *= (damp * top_sh)[:, :, None]

    patch = Image.fromarray(np.clip(arr, 20, 130).astype(np.uint8), mode="RGB")
    d = ImageDraw.Draw(patch)

    outline = (30, 20, 14)
    stile_mid = (66, 47, 33)
    stile_hi = (90, 66, 46)
    groove = (38, 26, 18)
    iron_dark = (38, 36, 36)
    iron_hi = (74, 70, 66)

    # Recessed 1px vertical plank seams between the 3 oak planks
    for k in (1, 2):
        sx = inner_x0 + int(round(inner_w * k / 3.0))
        d.line([(sx, 3), (sx, h - 4)], fill=groove)
        if sx + 1 < inner_x1:
            d.line([(sx + 1, 3), (sx + 1, h - 4)], fill=(96, 70, 50))

    # Clean 3px outer wooden frame (top, bottom, hinge stile, center meeting stile)
    d.rectangle([0, 0, w - 1, h - 1], outline=outline)
    d.rectangle([1, 1, w - 2, h - 2], outline=stile_mid)
    d.rectangle([2, 2, w - 3, h - 3], outline=stile_hi)
    d.rectangle([3, 3, w - 4, h - 4], outline=groove)

    # Upper & lower horizontal timber crossbars with tiny wrought-iron stud pins
    bar_h = max(4, min(6, h // 13))
    bar_ys = [int(round(h * 0.16)), int(round(h * 0.76))]
    for by in bar_ys:
        d.rectangle([2, by, w - 3, by + bar_h], fill=(64, 45, 31))
        d.line([(2, by), (w - 3, by)], fill=stile_hi)
        d.line([(2, by + bar_h), (w - 3, by + bar_h)], fill=outline)
        # 3 small wrought-iron stud pins across each crossbar
        for frac in (0.24, 0.50, 0.76):
            px = max(4, min(w - 5, int(round(w * frac))))
            py = by + bar_h // 2
            d.rectangle([px, py - 1, px + 1, py], fill=iron_dark)
            d.point((px, py - 1), fill=iron_hi)

        # Small forged iron hinge strap on outer hinge edge
        if center_on_right:
            d.rectangle([1, by + 1, min(w - 4, 6), by + bar_h - 1], fill=iron_dark)
            d.line([(1, by + 1), (min(w - 4, 5), by + 1)], fill=iron_hi)
        else:
            d.rectangle([max(3, w - 7), by + 1, w - 2, by + bar_h - 1], fill=iron_dark)
            d.line([(max(3, w - 6), by + 1), (w - 2, by + 1)], fill=iron_hi)

    # ONE small understated dark-bronze ring knocker near inner center meeting edge
    ky = int(round(h * 0.49))
    kx = (w - 7) if center_on_right else 6
    # Iron escutcheon boss
    d.rectangle([kx - 1, ky - 2, kx + 1, ky], fill=iron_dark)
    d.point((kx, ky - 1), fill=(116, 94, 58))
    # Compact 5x5 dark-bronze ring
    d.ellipse([kx - 2, ky, kx + 2, ky + 4], outline=(126, 102, 64))
    d.point((kx, ky + 4), fill=(92, 72, 44))

    # Crisp dark center meeting seam line on the mirrored inner edge
    seam_x = (w - 1) if center_on_right else 0
    d.line([(seam_x, 0), (seam_x, h - 1)], fill=(24, 16, 11))

    canvas.paste(patch, (x0, y0))


def paint_curved_arch_lintel(
    canvas: Image.Image,
    box: Tuple[int, int, int, int],
    seed: int = 71,
) -> None:
    """
    Paint a true pixel-curved arched dark-walnut door lintel matching SM_xsc_meng001/002's
    curved Red UV arch (peaking smoothly at center x=1713, y=266, curving down to y=288 at ends).
    """
    x0, y0, x1, y1 = box
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    rng = np.random.default_rng(seed)

    # Dark recessed stone/timber backing behind the arch curve
    arr = np.zeros((h, w, 3), dtype=np.float32)
    arr[:, :] = (36.0, 27.0, 21.0)
    arr += rng.normal(0.0, 2.5, size=(h, w, 1))

    # Arch centerline: smooth raised-cosine arch matching exact Red UV arch [1663..1763, 266..288]
    cx = (w - 1) * 0.5
    half_w = max(1.0, w * 0.48)
    thick_half = 5.6  # ~11px thick carved walnut arch beam
    for x in range(w):
        nx = abs(x - cx) / half_w
        # Smooth arch curve: top-center near y=5, curving gently down to y=17 at ends
        if nx <= 1.0:
            arch_cy = 5.8 + 11.4 * (0.5 - 0.5 * math.cos(math.pi * min(1.0, nx)))
        else:
            arch_cy = 17.2
        for y in range(h):
            dy = y - arch_cy
            if abs(dy) <= thick_half:
                # Normalized position across beam thickness: -1 = top ridge, +1 = bottom shadow
                t = dy / thick_half
                grain = float(rng.normal(0.0, 3.0))
                if t < -0.68:
                    # Dark top outline
                    col = np.array([34.0, 23.0, 16.0])
                elif t < -0.32:
                    # Carved upper walnut ridge highlight
                    col = np.array([108.0, 79.0, 54.0]) + grain
                elif t < 0.48:
                    # Warm dark-walnut arch beam face following curve
                    col = np.array([82.0, 58.0, 40.0]) - t * 14.0 + grain
                elif t < 0.78:
                    # Shaded lower bevel
                    col = np.array([54.0, 38.0, 26.0]) + grain
                else:
                    # Crisp dark underside shadow
                    col = np.array([28.0, 19.0, 13.0])
                # Subtle decorative carved keystone notches near center
                if abs(x - cx) < 3.5 and -0.4 < t < 0.5:
                    col += 8.0
                elif abs(abs(x - cx) - 4.0) < 0.8:
                    col -= 16.0
                arr[y, x] = col

    canvas.paste(Image.fromarray(np.clip(arr, 16, 140).astype(np.uint8), mode="RGB"), (x0, y0))


def apply_plaster_eave_weathering(
    plaster_patch: Image.Image,
    eave_shadow_frac: float = 0.24,
    bottom_damp_frac: float = 0.16,
) -> Image.Image:
    """Apply soft eave AO shadow gradient at top & warm damp weathering at bottom of lime plaster."""
    arr = np.asarray(plaster_patch.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape
    yy = np.linspace(0.0, 1.0, h)[:, None]
    eave = 0.74 + 0.26 * np.clip(yy / max(0.01, eave_shadow_frac), 0.0, 1.0)
    damp = 1.0 - 0.14 * np.clip((yy - (1.0 - bottom_damp_frac)) / max(0.01, bottom_damp_frac), 0.0, 1.0)
    out = arr * (eave * damp)[:, :, None]
    return Image.fromarray(np.clip(out, 24, 210).astype(np.uint8), mode="RGB")


def build_t_jiangnan001(kits: SourceKits, out_dir: str) -> None:
    cv = Image.new("RGB", (2048, 2048), (38, 32, 27))

    # Calibrated architectural trim materials (warm, rustic, weathered Song-dynasty Jiangnan palette)
    roof_ridge = calibrate_rgb(kits.roof_ridge, brightness=0.95, contrast=1.08)
    roof_barrel = calibrate_rgb(kits.roof_barrel, brightness=0.94, contrast=1.10)
    thatch = calibrate_rgb(kits.thatch_reed, brightness=0.94, contrast=1.08, saturation=0.96)
    # Toned weathered lime-ivory plaster (~15% darker, warmer #B0A892 -> #98907B, never stark white!)
    plaster_in = calibrate_rgb(kits.plaster_inner, brightness=0.74, contrast=1.05, saturation=0.76, tint=(1.00, 0.98, 0.90))
    plaster_beam = calibrate_rgb(kits.plaster_beam_top, brightness=0.90, contrast=1.08)
    plaster_moss = calibrate_rgb(kits.plaster_base_moss, brightness=0.86, contrast=1.08)
    stone = calibrate_rgb(kits.stone_plinth, brightness=0.90, contrast=1.08, saturation=0.90)
    wood_dark = calibrate_rgb(kits.wood_planks_dark, brightness=0.90, contrast=1.10)
    wood_light = calibrate_rgb(kits.wood_planks_light, brightness=0.90, contrast=1.08)
    door_full = calibrate_rgb(kits.door_double, brightness=0.92, contrast=1.10)
    door_leaf = calibrate_rgb(kits.door_left_leaf, brightness=0.92, contrast=1.10)
    granite = calibrate_rgb(kits.granite_stairs, brightness=0.90, contrast=1.08)
    well_stone = calibrate_rgb(kits.well_masonry, brightness=0.92, contrast=1.08)
    crate = calibrate_rgb(kits.crate_planks, brightness=0.90, contrast=1.08)
    hemp_awning = calibrate_rgb(kits.stall_awning, brightness=0.92, contrast=1.06)
    linen = calibrate_rgb(kits.cloth_linen, brightness=0.90, contrast=1.06)
    bamboo_f = calibrate_rgb(kits.bamboo_fence, brightness=0.92, contrast=1.08)

    # =====================================================================
    # QUADRANT 1 (TOP-LEFT): X=0..512, Y=0..512 -- PRIMARY HOUSE WALLS & ROOFS!
    # Used by SM_xsc_fangzi001, 002, 003, 007 (front walls, plinths, roofs!)
    # =====================================================================
    # [0..512, 0..128] Upper stone masonry wall
    paste_tiled(cv, stone, (0, 0, 512, 128), tile_w=256, tile_h=128)
    # [0..512, 128..256] PRIMARY HOUSE FRONT WALL: timber beam + weathered lime plaster + mossy stone plinth!
    paste_tiled(cv, plaster_beam, (0, 128, 512, 140), tile_w=256, tile_h=12)
    wall_strip = tile_fill(plaster_in, 512, 76, tile_w=256, tile_h=76, flip_alt_x=True)
    wall_strip = apply_plaster_eave_weathering(wall_strip, eave_shadow_frac=0.28, bottom_damp_frac=0.20)
    cv.paste(wall_strip, (0, 140))
    # Subtle warm timber corner posts & moss skirting along wall bottom
    draw = ImageDraw.Draw(cv)
    for px in (0, 126, 254, 382, 504):
        paste_fit(cv, wood_dark, (px, 134, min(512, px + 8), 224))
    paste_tiled(cv, plaster_moss, (0, 212, 512, 224), tile_w=256, tile_h=12)
    paste_tiled(cv, stone, (0, 224, 512, 256), tile_w=128, tile_h=32)

    # [0..512, 256..320] Dark chestnut eave fascia & underside beams
    paste_tiled(cv, wood_dark, (0, 256, 512, 320), tile_w=128, tile_h=64)

    # [0..512, 320..512] PRIMARY HOUSE ROOF: dark slate ridge cap + curved mossy barrel roof tiles!
    paste_tiled(cv, roof_ridge, (0, 320, 512, 378), tile_w=256, tile_h=58)
    draw.line([(0, 377), (512, 377)], fill=(26, 24, 26), width=2)
    paste_tiled(cv, roof_barrel, (0, 378, 512, 512), tile_w=256, tile_h=134)

    # =====================================================================
    # QUADRANT 2 (TOP-MID-LEFT): X=512..1024, Y=0..512 -- THATCH ROOFS & TIMBER WALLS!
    # Used by SM_xsc_caopeng002, 003, 004
    # =====================================================================
    paste_tiled(cv, thatch, (512, 0, 1024, 236), tile_w=256, tile_h=236, flip_alt_x=True)
    # Horizontal lashed timber fascia beam [512..1024, 236..256]
    paste_tiled(cv, crate, (512, 236, 1024, 256), tile_w=128, tile_h=20)
    # Vertical weathered chestnut & cedar plank walls [512..1024, 256..512]
    paste_tiled(cv, wood_dark, (512, 256, 1024, 376), tile_w=128, tile_h=120)
    paste_tiled(cv, wood_light, (512, 376, 1024, 492), tile_w=128, tile_h=116)
    paste_tiled(cv, plaster_beam, (512, 492, 1024, 512), tile_w=128, tile_h=20)

    # =====================================================================
    # QUADRANT 3 (TOP-MID-RIGHT): X=1024..1536, Y=0..512 -- TIMBER & PLASTER WALLS!
    # =====================================================================
    paste_tiled(cv, plaster_beam, (1024, 0, 1536, 20), tile_w=256, tile_h=20)
    paste_tiled(cv, roof_ridge, (1024, 20, 1536, 64), tile_w=256, tile_h=44)
    paste_tiled(cv, wood_dark, (1024, 64, 1536, 170), tile_w=128, tile_h=106)
    paste_tiled(cv, wood_light, (1024, 170, 1536, 266), tile_w=128, tile_h=96)
    plaster_mid = tile_fill(plaster_in, 512, 210, tile_w=256, tile_h=210, flip_alt_x=True)
    cv.paste(apply_plaster_eave_weathering(plaster_mid, eave_shadow_frac=0.22, bottom_damp_frac=0.16), (1024, 266))
    paste_tiled(cv, stone, (1024, 476, 1536, 512), tile_w=128, tile_h=36)

    # =====================================================================
    # QUADRANT 4 (TOP-RIGHT): X=1536..2048, Y=0..580 -- DOORS, WINDOWS, BLINDS, GATES, STAIRS, PLAQUES!
    # =====================================================================
    # [1536..1568, 0..64] top wood & lattice trim (caopeng002/003)
    paste_fit(cv, wood_light, (1536, 0, 1568, 32))
    paste_fit(cv, bamboo_f, (1536, 32, 1568, 64))
    # [1568..1760, 0..128] mossy cobble path & yard patch
    paste_tiled(cv, well_stone, (1568, 0, 1760, 128), tile_w=96, tile_h=64)
    # [1760..1952, 0..128] small dark carved wood transom & granite ridge finials
    paint_rustic_lattice_window(cv, (1760, 0, 1790, 62), cols=2, rows=4, frame_px=2, seed=105)
    paste_fit(cv, door_leaf, (1792, 0, 1826, 42))
    paste_tiled(cv, granite, (1824, 24, 1952, 128), tile_w=64, tile_h=64)
    # [1952..2048, 0..128] woven hemp awning cloth
    paste_fit(cv, hemp_awning, (1952, 0, 2048, 128))

    # [1536..1632, 128..448] slate eave trim, walnut timber post (fangzi corner pillars!), vertical roof tiles
    paste_tiled(cv, roof_ridge, (1536, 128, 1632, 192), tile_w=96, tile_h=64)
    paste_tiled(cv, wood_dark, (1536, 192, 1632, 256), tile_w=96, tile_h=64)
    paste_tiled(cv, roof_barrel, (1536, 256, 1632, 434), tile_w=96, tile_h=89)
    paste_tiled(cv, plaster_beam, (1536, 434, 1632, 464), tile_w=96, tile_h=30)
    paste_tiled(cv, wood_dark, (1536, 464, 1600, 512), tile_w=64, tile_h=48)
    # Neutral crest emblem replacing pawn-shop "dang" sign [1600..1632, 464..512]
    draw_wuxia_plaque(cv, (1600, 464, 1632, 512), "", bg_color=(158, 146, 122), border_color=(82, 48, 30), text_color=(128, 38, 30))

    # [1632..1663, 128..193] COTTAGE WINDOW LATTICE GRILLE (SM_xsc_chuang001/003 uses [1636..1661, 160..192]!)
    # Rustic dark weathered chestnut grid over dim smoky dark-taupe interior (NO bright cream glow!)
    paint_rustic_lattice_window(cv, (1633, 128, 1663, 160), cols=3, rows=3, frame_px=2, seed=201)
    paint_rustic_lattice_window(cv, (1633, 160, 1663, 193), cols=3, rows=3, frame_px=2, seed=202)

    # [1663..1695, 128..193] 2F INN TALL WOODEN DOOR (SM_xsc_fangzi007 & SM_xsc_meng002 exact Cyan UV box!)
    # Upper 58% fine dark wood mullions over dim smoky taupe, Lower 42% solid dark carved wood kick-panel!
    paint_rustic_inn_door_panel(cv, (1663, 128, 1695, 193), seed=210, with_knocker=False)

    # [1695..1731, 128..193] ROLL-UP BAMBOO WINDOW BLIND (SM_xsc_fangzi007 & SM_xsc_chuanglian001 exact Cyan UV!)
    # Flat horizontal woven bamboo slats (manh truc) with 2 dark vertical tie cords!
    paint_bamboo_rollup_blind(cv, (1695, 128, 1731, 193), seed=220)

    # [1632..1664, 192..384] vertical dark chestnut trim pillar (fangzi & caopeng004!)
    paste_tiled(cv, wood_dark, (1632, 192, 1664, 384), tile_w=32, tile_h=96)

    # [1664..1716, 192..266] RECESSED WINDOW CASING & SILL (SM_xsc_chuang001/003 exact Yellow UV box!)
    # Y=192..242: mitered dark weathered chestnut frame around deep charcoal interior (#181412)
    paste_fit(cv, wood_dark, (1664, 192, 1716, 244))
    draw.rectangle([1664, 192, 1715, 243], outline=(34, 22, 15), width=1)
    draw.rectangle([1666, 194, 1713, 241], outline=(84, 58, 38), width=2)
    draw.rectangle([1669, 197, 1710, 238], outline=(48, 33, 22), width=1)
    draw.rectangle([1670, 198, 1709, 237], fill=(24, 20, 18), outline=(36, 25, 18))
    # Y=244..266: dark weathered stone/wood lower window sill (ZERO bogus glowing white window!)
    draw.rectangle([1664, 244, 1716, 266], fill=(42, 33, 26))
    draw.rectangle([1666, 245, 1714, 250], fill=(74, 58, 44))
    draw.rectangle([1666, 251, 1714, 263], fill=(52, 42, 34), outline=(30, 22, 16))
    draw.rectangle([1670, 253, 1706, 260], fill=(32, 25, 20))

    # [1717..1743, 193..265] COTTAGE FRONT DOUBLE DOOR LEAF (SM_xsc_meng001/002 exact Red UV box, centerU=1742!)
    # Clean weathered dark-chestnut 3-plank door leaf engineered to mirror symmetrically at X=1742!
    paint_cottage_door_leaf(cv, (1716, 192, 1743, 266), center_on_right=True, seed=240)
    # Matching weathered chestnut wood strip [1743..1756, 192..266] for chuanglian002 side-edge UV safety
    paste_fit(cv, wood_dark, (1743, 192, 1756, 266))

    # [1756..1812, 192..266] DOORWAY JAMBS & CARVED ENTRY RECESS (SM_xsc_meng001/002 + fangzi001/002/003/007!)
    draw.rectangle([1756, 192, 1812, 266], fill=(26, 19, 15))
    paste_fit(cv, wood_dark, (1756, 192, 1765, 266))
    paste_fit(cv, wood_dark, (1793, 192, 1812, 276))
    paste_fit(cv, wood_light, (1765, 192, 1793, 200))
    paste_fit(cv, granite, (1764, 250, 1794, 266))

    # [1662..1764, 266..294] CURVED ARCHED DOOR LINTEL (SM_xsc_meng001/002 exact Red curved arch UV!)
    paint_curved_arch_lintel(cv, (1662, 266, 1764, 294), seed=250)
    # [1662..1764, 294..314] Horizontal dark walnut threshold & lower lintel trim (Red bottom bar Y=302..310!)
    paste_fit(cv, wood_dark, (1662, 294, 1764, 314))
    draw.rectangle([1662, 300, 1763, 311], fill=(64, 46, 32), outline=(32, 22, 15))
    draw.line([(1663, 301), (1762, 301)], fill=(90, 66, 46))

    # [1662..1760, 314..336] dark timber lintel trim
    paste_fit(cv, wood_dark, (1662, 314, 1760, 336))

    # [1822..1954, 128..264] WEATHERED HORIZONTAL TIMBER GATE PLANKS (SM_Shanzhai_meng001!)
    paste_tiled(cv, crate, (1822, 128, 1954, 264), tile_w=132, tile_h=45)
    for gy in (151, 174, 197, 220, 243):
        draw.line([(1822, gy), (1954, gy)], fill=(28, 20, 14), width=2)
    paste_tiled(cv, wood_dark, (1822, 264, 1954, 314), tile_w=132, tile_h=50)

    # [1954..2048, 126..288] 2ND-FLOOR TIMBER POST + RUSTIC DARK-WOOD LATTICE SHUTTERS (SM_xsc_fangzi001/007!)
    # Exact UV box X=[2008..2045], Y=[128..173] -- calm dark-walnut shutters over dim smoky taupe (NO bright white!)
    paste_fit(cv, wood_dark, (1954, 126, 1994, 288))
    paint_rustic_lattice_window(cv, (1995, 126, 2046, 175), cols=4, rows=4, frame_px=4, seed=261)
    paint_rustic_lattice_window(cv, (1995, 177, 2046, 226), cols=4, rows=4, frame_px=4, seed=262)
    paste_fit(cv, crate, (1994, 228, 2048, 288))
    paste_tiled(cv, stone, (1980, 292, 2048, 326), tile_w=68, tile_h=34)

    # [1862..2048, 326..384] Horizontal wood siding (SM_Item_fangjianneibu uses [1888..1940, 368..372])
    paste_tiled(cv, crate, (1862, 326, 2048, 384), tile_w=186, tile_h=58)

    # [1632..1824, 384..512] GRANITE STONE STAIR BLOCKS (SM_jzc_taijie002 uses [1687..1784, 384..504]!)
    paste_tiled(cv, granite, (1632, 384, 1824, 512), tile_w=96, tile_h=64)
    for sy in (400, 416, 432, 448, 464, 478, 496):
        draw.line([(1632, sy), (1824, sy)], fill=(54, 50, 44), width=1)

    # ALL ORIGINAL CHINESE PLAQUES IN TOP-RIGHT REPLACED WITH CLEAN WUXIA PLAQUES!
    draw_wuxia_plaque(cv, (1758, 166, 1824, 192), "VO QUAN")
    draw_wuxia_plaque(cv, (1758, 286, 1824, 314), "KHACH")
    draw_wuxia_plaque(cv, (1662, 336, 1760, 384), "Y QUAN")
    draw_wuxia_plaque(cv, (1762, 336, 1860, 384), "THANH")
    draw_wuxia_plaque(cv, (1824, 384, 1952, 432), "NGO DONG")
    draw_wuxia_plaque(cv, (1824, 464, 1920, 512), "TRA QUAN")
    draw_wuxia_plaque(
        cv,
        (1922, 444, 2048, 512),
        "SON MON",
        bg_color=(122, 120, 110),
        border_color=(72, 70, 62),
        text_color=(52, 50, 44),
        stone_mode=True,
    )
    paste_tiled(cv, granite, (1954, 384, 2048, 444), tile_w=94, tile_h=60)
    draw_wuxia_plaque(cv, (1840, 516, 1972, 566), "GIANG NAM")
    paste_tiled(cv, well_stone, (1632, 512, 1838, 574), tile_w=103, tile_h=62)

    # =====================================================================
    # LOWER THREE ROWS (Y=512..2048): 100% Replaced With Bespoke Trim Materials!
    # =====================================================================
    paste_tiled(cv, granite, (0, 512, 256, 1024), tile_w=128, tile_h=128)
    paste_tiled(cv, stone, (256, 512, 512, 640), tile_w=128, tile_h=64)
    paste_fit(cv, door_full, (348, 640, 446, 956))
    paste_tiled(cv, stone, (256, 640, 348, 956), tile_w=92, tile_h=92)
    paste_tiled(cv, wood_dark, (446, 640, 512, 1024), tile_w=66, tile_h=128)
    paste_tiled(cv, wood_light, (256, 956, 446, 1024), tile_w=95, tile_h=68)

    paste_tiled(cv, plaster_beam, (512, 512, 1024, 580), tile_w=256, tile_h=68)
    paste_tiled(cv, roof_barrel, (512, 580, 1024, 736), tile_w=256, tile_h=156)
    paste_tiled(cv, stone, (512, 736, 1024, 1024), tile_w=256, tile_h=144)

    plaster_r2 = tile_fill(plaster_in, 512, 244, tile_w=256, tile_h=244, flip_alt_x=True)
    cv.paste(apply_plaster_eave_weathering(plaster_r2, eave_shadow_frac=0.20, bottom_damp_frac=0.14), (1024, 512))
    paste_tiled(cv, plaster_beam, (1024, 756, 1536, 772), tile_w=256, tile_h=16)
    paste_tiled(cv, stone, (1024, 772, 1536, 1024), tile_w=256, tile_h=126)

    paste_tiled(cv, well_stone, (1632, 574, 2048, 768), tile_w=128, tile_h=97)
    paste_tiled(cv, stone, (1664, 768, 2048, 1312), tile_w=192, tile_h=136)
    draw.pieslice([1724, 1126, 1860, 1262], 180, 360, fill=(44, 38, 34), outline=(112, 108, 96), width=5)
    paste_fit(cv, bamboo_f, (1736, 1152, 1848, 1200))
    draw_wuxia_plaque(cv, (1536, 1024, 1664, 1072), "SON TRANG")
    draw_wuxia_plaque(cv, (1536, 1120, 1664, 1168), "THUONG")
    draw_wuxia_plaque(cv, (1536, 1168, 1664, 1216), "BINH KHI")
    paste_tiled(cv, wood_dark, (1536, 574, 1632, 1024), tile_w=96, tile_h=112)

    paste_tiled(cv, wood_light, (384, 1024, 1024, 1280), tile_w=128, tile_h=256)
    paste_tiled(cv, thatch, (256, 1280, 512, 1440), tile_w=256, tile_h=160)
    paste_tiled(cv, stone, (512, 1280, 1024, 1536), tile_w=256, tile_h=128)

    paste_tiled(cv, plaster_beam, (1024, 1024, 1536, 1076), tile_w=256, tile_h=52)
    paste_tiled(cv, roof_barrel, (1024, 1076, 1536, 1228), tile_w=256, tile_h=152)
    draw_wuxia_plaque(cv, (1024, 1234, 1118, 1284), "Y QUAN")
    draw_wuxia_plaque(cv, (1024, 1286, 1118, 1336), "DUOC")
    draw_wuxia_plaque(cv, (1120, 1234, 1168, 1336), "")
    draw_wuxia_plaque(cv, (1170, 1234, 1218, 1336), "")
    paste_tiled(cv, linen, (1260, 1340, 1820, 1516), tile_w=96, tile_h=176)

    paste_tiled(cv, stone, (110, 1536, 384, 1572), tile_w=128, tile_h=36)
    paste_fit(cv, granite, (384, 1536, 512, 1664))
    plaster_int1 = tile_fill(plaster_in, 512, 196, tile_w=256, tile_h=196, flip_alt_x=True)
    cv.paste(apply_plaster_eave_weathering(plaster_int1, eave_shadow_frac=0.18, bottom_damp_frac=0.12), (0, 1664))
    paste_tiled(cv, wood_dark, (0, 1860, 512, 1922), tile_w=128, tile_h=62)
    plaster_int2 = tile_fill(plaster_in, 512, 126, tile_w=256, tile_h=126, flip_alt_x=True)
    cv.paste(apply_plaster_eave_weathering(plaster_int2, eave_shadow_frac=0.22, bottom_damp_frac=0.14), (0, 1922))

    floor_planks = calibrate_rgb(kits.wood_planks_dark.rotate(90, expand=True), brightness=0.84, contrast=1.10)
    paste_tiled(cv, floor_planks, (512, 1536, 1024, 2048), tile_w=256, tile_h=128)
    paste_tiled(cv, well_stone, (1024, 1536, 1536, 2048), tile_w=128, tile_h=128)

    paste_tiled(cv, wood_light, (1536, 1556, 1776, 1920), tile_w=120, tile_h=182)
    paste_tiled(cv, plaster_in, (1536, 1920, 1808, 2048), tile_w=136, tile_h=128)
    paste_tiled(cv, roof_barrel, (1888, 1920, 2048, 2048), tile_w=160, tile_h=128)
    paste_fit(cv, door_leaf, (1828, 1940, 1884, 2048))

    cv.save(os.path.join(out_dir, "T_jiangnan001.png"))


# ---------------------------------------------------------------------------
# Group C2: T_Item_ALL001.png (2048x2048 RGB) - ALL Village Props + 2F Inn Door/Lanterns
# ---------------------------------------------------------------------------
def build_t_item_all001(kits: SourceKits, out_dir: str) -> None:
    cv = Image.new("RGB", (2048, 2048), (34, 30, 26))
    draw = ImageDraw.Draw(cv)

    barrel = calibrate_rgb(kits.barrel_staves, brightness=0.96, contrast=1.08)
    crate = calibrate_rgb(kits.crate_planks, brightness=0.94, contrast=1.08)
    logs = calibrate_rgb(kits.firewood_logs, brightness=0.96, contrast=1.08)
    log_ends = calibrate_rgb(kits.firewood_ends, brightness=0.96, contrast=1.08)
    granite = calibrate_rgb(kits.granite_stairs, brightness=0.94, contrast=1.08)
    well = calibrate_rgb(kits.well_masonry, brightness=0.94, contrast=1.08)
    indigo = calibrate_rgb(kits.cloth_indigo, brightness=0.96, contrast=1.06)
    crimson = calibrate_rgb(kits.cloth_crimson, brightness=0.96, contrast=1.06)
    ochre = calibrate_rgb(kits.cloth_ochre, brightness=0.96, contrast=1.06)
    linen = calibrate_rgb(kits.cloth_linen, brightness=0.95, contrast=1.06)
    b_jujube = calibrate_rgb(kits.basket_jujube, brightness=0.98, contrast=1.08)
    b_chili = calibrate_rgb(kits.basket_chili, brightness=0.98, contrast=1.08)
    b_herbs = calibrate_rgb(kits.basket_herbs, brightness=0.98, contrast=1.08)
    b_grain = calibrate_rgb(kits.basket_grain, brightness=0.98, contrast=1.08)
    jar1 = calibrate_rgb(kits.wine_jar_1, brightness=0.98, contrast=1.08)
    jar2 = calibrate_rgb(kits.wine_jar_2, brightness=0.98, contrast=1.08)
    awning = calibrate_rgb(kits.stall_awning, brightness=0.96, contrast=1.06)
    railing = calibrate_rgb(kits.lattice_railing, brightness=0.96, contrast=1.08)
    lantern = calibrate_rgb(kits.lantern_single, brightness=1.04, contrast=1.10)
    wood_dark = calibrate_rgb(kits.wood_planks_dark, brightness=0.94, contrast=1.08)
    wood_light = calibrate_rgb(kits.wood_planks_light, brightness=0.94, contrast=1.08)
    door_full = calibrate_rgb(kits.door_double, brightness=0.98, contrast=1.10)
    win_dbl = calibrate_rgb(kits.window_double, brightness=0.98, contrast=1.08)
    bamboo_f = calibrate_rgb(kits.bamboo_fence, brightness=0.96, contrast=1.08)
    picket_f = calibrate_rgb(kits.picket_fence, brightness=0.96, contrast=1.08)
    thatch = calibrate_rgb(kits.thatch_reed, brightness=0.94, contrast=1.06)
    stone = calibrate_rgb(kits.stone_plinth, brightness=0.92, contrast=1.08)
    limestone = calibrate_rgb(kits.cliff_limestone, brightness=0.88, contrast=1.10)
    grass = calibrate_rgb(kits.grass_meadow, brightness=0.88, contrast=1.08)
    bark = calibrate_rgb(
        Image.blend(
            kits.wood_planks_dark.resize((128, 128), Image.Resampling.LANCZOS),
            kits.firewood_logs.rotate(90, expand=True).resize((128, 128), Image.Resampling.LANCZOS),
            0.45,
        ),
        brightness=0.88,
        contrast=1.14,
    )

    # First tile clean neutral original base panels across the 4x4 grid (so 0 WS pixels exist anywhere)
    paste_tiled(cv, wood_dark, (0, 0, 512, 512), tile_w=128, tile_h=128)
    paste_tiled(cv, crate, (512, 0, 1024, 512), tile_w=128, tile_h=128)
    paste_tiled(cv, wood_light, (1024, 0, 1536, 512), tile_w=128, tile_h=128)
    paste_tiled(cv, crate, (1536, 0, 2048, 1024), tile_w=256, tile_h=128)
    paste_tiled(cv, grass, (0, 512, 256, 1024), tile_w=128, tile_h=128)
    paste_tiled(cv, bark, (256, 512, 1024, 1024), tile_w=128, tile_h=128)
    paste_tiled(cv, stone, (1024, 512, 1536, 1024), tile_w=128, tile_h=128)
    paste_tiled(cv, limestone, (0, 1024, 512, 1536), tile_w=256, tile_h=256)
    paste_tiled(cv, crimson, (512, 1024, 1024, 1536), tile_w=128, tile_h=256)
    paste_tiled(cv, wood_light, (1024, 1024, 1536, 2048), tile_w=128, tile_h=256)
    paste_tiled(cv, thatch, (1536, 1024, 2048, 1536), tile_w=256, tile_h=256)
    paste_tiled(cv, granite, (1536, 1536, 2048, 2048), tile_w=256, tile_h=256)
    paste_tiled(cv, wood_dark, (0, 1536, 1024, 2048), tile_w=256, tile_h=256)

    # =====================================================================
    # UV-LOCKED TOP-LEFT BLOCK [0..512, 0..512]: Barrels, Firewood, Stele, Stones, Plaques
    # =====================================================================
    paste_tiled(cv, wood_dark, (0, 0, 256, 128), tile_w=128, tile_h=128)
    paste_tiled(cv, thatch, (256, 24, 326, 160), tile_w=70, tile_h=68)
    paste_tiled(cv, well, (356, 0, 480, 192), tile_w=124, tile_h=96)
    paste_tiled(cv, granite, (256, 160, 356, 256), tile_w=100, tile_h=96)

    # Clean plaques replacing "Zhi Zhou Fu", "Li Fu", "Dang Pu"
    draw_wuxia_plaque(cv, (0, 130, 126, 174), "QUAN PHU")
    draw_wuxia_plaque(cv, (128, 130, 224, 174), "LY GIA")
    draw_wuxia_plaque(cv, (0, 176, 68, 204), "TIEM")

    # SM_Item_mutong001 / 002 (BARRELS!) X=[70..201], Y=[177..217]
    # Left 2 round barrel lids [70..146, 177..217] + barrel staves [146..204, 177..217]
    draw.rectangle([68, 174, 208, 220], fill=(32, 26, 22))
    for lx in (72, 110):
        # Round oak barrel lid with iron rim
        lid = barrel.crop((40, 140, 220, 320)).resize((34, 34), Image.Resampling.LANCZOS)
        mask = Image.new("L", (34, 34), 0)
        ImageDraw.Draw(mask).ellipse([1, 1, 32, 32], fill=255)
        cv.paste(lid, (lx, 179), mask)
        draw.ellipse([lx + 1, 180, lx + 32, 211], outline=(56, 52, 50), width=2)
    paste_fit(cv, barrel, (148, 176, 204, 218))

    # Pottery jars row [0..230, 218..264]
    for jx in range(4, 216, 42):
        paste_fit(cv, jar1 if (jx // 42) % 2 == 0 else jar2, (jx, 218, jx + 38, 262))

    # SM_mubei001 (mossy village stone mound / stele!) X=[239..352], Y=[255..364]
    paste_fit(cv, limestone, (238, 254, 354, 366))

    # SM_Item_stone007 X=[455..478], Y=[210..235] + cobblestone cluster [354..486, 192..324]
    paste_tiled(cv, well, (354, 192, 486, 324), tile_w=66, tile_h=66)

    # SM_Item_muchai001 / 002 (FIREWOOD BUNDLES!) X=[183..266], Y=[337..388]
    paste_fit(cv, logs, (182, 336, 238, 370))
    paste_fit(cv, log_ends, (236, 336, 268, 390))

    # Replace stone statue & "Dang / Wu" tiles [0..512, 320..512] with clean original stone & wood
    paste_tiled(cv, granite, (0, 268, 178, 512), tile_w=89, tile_h=122)
    paste_fit(cv, barrel, (176, 392, 240, 456))
    paste_tiled(cv, crate, (240, 392, 384, 512), tile_w=72, tile_h=60)
    draw_wuxia_plaque(cv, (240, 444, 304, 512), "TRA", bg_color=(172, 168, 154), border_color=(72, 68, 60), text_color=(46, 42, 36), stone_mode=True)
    draw_wuxia_plaque(cv, (306, 444, 372, 512), "VO", bg_color=(172, 168, 154), border_color=(72, 68, 60), text_color=(46, 42, 36), stone_mode=True)
    paste_tiled(cv, wood_dark, (374, 392, 512, 512), tile_w=69, tile_h=120)

    # =====================================================================
    # UV-LOCKED TOP-MID BLOCK [512..1024, 0..512]: Crates, Well, Baskets, Wine Jars, Cloth Racks, Awnings, Tables, Fences!
    # =====================================================================
    # Weapon rack steel & wood [512..736, 0..136]
    paste_tiled(cv, wood_dark, (512, 0, 736, 136), tile_w=112, tile_h=136)
    # Stone courtyard medallion replacing Yin-Yang [736..896, 0..160]
    paste_fit(cv, granite, (736, 0, 896, 160))
    # Stone trim strip [736..952, 160..192]
    paste_tiled(cv, well, (736, 160, 952, 192), tile_w=72, tile_h=32)

    # SM_Item_jiutanzi001..007 (WINE JARS w/ CRIMSON CLOTH SEALS!) X=[896..1024], Y=[0..192]
    paste_fit(cv, jar1, (896, 20, 930, 54))   # jiutanzi007
    paste_fit(cv, jar2, (952, 0, 988, 40))    # jiutanzi002
    paste_fit(cv, jar1, (988, 0, 1024, 40))   # jiutanzi001
    paste_fit(cv, jar2, (988, 38, 1024, 70))  # jiutanzi006
    paste_fit(cv, jar1, (988, 116, 1024, 158))  # jiutanzi005
    paste_fit(cv, jar2, (954, 152, 990, 192))   # jiutanzi004
    paste_fit(cv, jar1, (988, 158, 1024, 192))  # jiutanzi003

    # SM_Item_zhalan003 / 005 (WOOD & BAMBOO FENCES!) X=[897..948], Y=[106..156]
    paste_fit(cv, picket_f, (896, 104, 950, 158))

    # SM_Item_aimuxiangzi001 / muxiang001 / muxiang002 (NAILED PINE CRATES!) X=[513..639], Y=[136..276]
    paste_tiled(cv, crate, (512, 136, 640, 276), tile_w=64, tile_h=64)

    # Hearth fire glow [676..736, 138..194] (SM_Item_luzi001 / zaotai001 fire)
    draw.rectangle([676, 138, 736, 194], fill=(42, 22, 14))
    draw.ellipse([682, 144, 730, 190], fill=(214, 96, 26))
    draw.ellipse([692, 154, 720, 184], fill=(248, 186, 62))

    # SM_Item_shuijing001 (MOSSY STONE WELL!) X=[513..620], Y=[277..403]
    paste_tiled(cv, well, (512, 276, 622, 344), tile_w=55, tile_h=68)
    # Well opening circle + stone rim [512..566, 344..404]
    paste_fit(cv, granite, (512, 344, 566, 404))
    draw.ellipse([518, 352, 560, 394], fill=(26, 42, 54), outline=(92, 94, 84), width=3)
    paste_fit(cv, wood_dark, (566, 344, 622, 404))

    # SM_Item_muzhuang001/002/003 (TRAINING POST & ARCHERY TARGET!) X=[654..736], Y=[254..440]
    paste_fit(cv, wood_light, (640, 254, 736, 344))
    # Straw archery target [642..710, 344..414]
    draw.rectangle([642, 344, 712, 416], fill=(46, 36, 26))
    draw.ellipse([646, 348, 706, 408], fill=(196, 168, 112), outline=(74, 54, 34), width=3)
    draw.ellipse([656, 358, 696, 398], fill=(158, 44, 38), outline=(196, 168, 112), width=3)
    draw.ellipse([668, 370, 684, 386], fill=(218, 174, 62))
    paste_fit(cv, wood_dark, (710, 344, 736, 440))

    # SM_Item_daizi001 / 003 (HEMP GRAIN SACKS!) X=[831..862], Y=[191..304]
    paste_fit(cv, linen, (830, 190, 864, 228))
    paste_fit(cv, linen, (830, 228, 864, 266))
    paste_fit(cv, linen, (830, 264, 864, 306))
    paste_fit(cv, b_grain, (830, 308, 864, 344))

    # SM_Item_zhuozi003/004, dengzi001, liangyijia005/006 timber boards X=[864..1024], Y=[192..352]
    paste_tiled(cv, crate, (864, 192, 1024, 352), tile_w=160, tile_h=80)

    # SM_Item_peng003/008/010 & liangyijia005/006 (STALL AWNINGS & DYED CLOTH RACKS!)
    # [736..800, 352..464] decorative carved wood & lattice panel
    paste_fit(cv, railing, (736, 352, 800, 464))
    # [800..896, 352..464] Striped hemp market awning!
    paste_fit(cv, awning, (800, 352, 896, 464))
    # [896..992, 352..464] Crimson dyed hanging banner cloth!
    paste_fit(cv, crimson, (896, 352, 992, 464))
    # [992..1024, 352..512] Stone plinth pillar
    paste_tiled(cv, well, (992, 352, 1024, 512), tile_w=32, tile_h=64)
    # [800..992, 464..512] 5 vertical dyed cloth strips (crimson, ochre, linen, indigo, sage)!
    sage_cloth = calibrate_rgb(kits.cloth_linen, brightness=0.88, saturation=1.15, tint=(0.82, 1.06, 0.72))
    paste_fit(cv, crimson, (800, 464, 838, 512))
    paste_fit(cv, ochre, (838, 464, 876, 512))
    paste_fit(cv, linen, (876, 464, 914, 512))
    paste_fit(cv, indigo, (914, 464, 952, 512))
    paste_fit(cv, sage_cloth, (952, 464, 992, 512))

    # SM_Item_lanzi001/002/003/006 (BAMBOO GRAIN/HERB/CHILI BASKETS!)
    paste_fit(cv, b_chili, (512, 404, 544, 436))   # lanzi001
    paste_fit(cv, b_herbs, (512, 436, 544, 468))   # lanzi002
    paste_fit(cv, b_grain, (540, 420, 572, 452))   # lanzi003
    paste_fit(cv, b_jujube, (766, 474, 800, 512))  # lanzi006
    paste_fit(cv, b_grain, (736, 444, 770, 476))

    # SM_Item_jiazi003 (wooden shelf) [514..586, 474..512] + wood barrel [640..704, 440..512]
    paste_fit(cv, crate, (512, 474, 638, 512))
    paste_fit(cv, barrel, (640, 442, 704, 512))
    # SM_Item_chabei001 (porcelain teacup) [736..756, 494..512]
    draw.rectangle([736, 494, 756, 512], fill=(226, 232, 238))
    draw.rectangle([738, 498, 754, 504], fill=(64, 92, 148))

    # =====================================================================
    # UV-LOCKED TOP-RIGHT BLOCK [1024..1536, 0..512]: 2F INN DOOR, COUNTER, BED, LANTERNS, BOWL!
    # =====================================================================
    # SM_Item_chuangpu001 (INDIGO DYED BEDDING + WOOD FRAME!) X=[1026..1148], Y=[0..190]
    paste_fit(cv, indigo, (1024, 0, 1148, 160))
    paste_fit(cv, wood_dark, (1094, 0, 1150, 96))

    # SM_Item_wan001 (BLUE-AND-WHITE PORCELAIN BOWL!) X=[1103..1149], Y=[162..192]
    draw.rectangle([1102, 160, 1150, 192], fill=(228, 234, 240))
    draw.ellipse([1105, 164, 1147, 188], fill=(214, 224, 236), outline=(56, 86, 146), width=3)

    # SM_Sn_meng001 + SM_Item_guitai001/002 (2F INN FRONT CARVED DOOR & COUNTER!) X=[1150..1400], Y=[0..192]
    # Zero bright cream tiles! Exact SM_Sn_meng001 door leaf is X=[1312..1338], Y=[1..73] (centerU=1338)!
    paste_fit(cv, door_full, (1152, 0, 1272, 128))
    paste_tiled(cv, wood_dark, (1272, 0, 1396, 128), tile_w=64, tile_h=64)
    paint_rustic_inn_door_panel(cv, (1311, 0, 1340, 74), seed=305, with_knocker=True, knocker_right=True)
    # Door jambs & lintel wood for SM_Sn_meng001 [1352..1396, 6..74]
    paste_fit(cv, wood_dark, (1340, 0, 1396, 76))
    draw.rectangle([1352, 6, 1360, 74], fill=(64, 46, 32), outline=(30, 20, 14))
    draw.rectangle([1388, 6, 1396, 74], fill=(64, 46, 32), outline=(30, 20, 14))
    paint_rustic_lattice_window(cv, (1274, 76, 1336, 126), cols=3, rows=2, frame_px=3, seed=308)
    paint_rustic_lattice_window(cv, (1338, 76, 1394, 126), cols=3, rows=2, frame_px=3, seed=309)
    paste_fit(cv, wood_dark, (1396, 0, 1536, 192))
    # Porcelain vases [1152..1268, 128..192]
    for vx in (1154, 1192, 1230):
        draw.rectangle([vx, 128, vx + 36, 192], fill=(32, 26, 22))
        draw.ellipse([vx + 4, 138, vx + 32, 188], fill=(208, 214, 222), outline=(52, 78, 138), width=3)
        draw.rectangle([vx + 11, 130, vx + 25, 144], fill=(208, 214, 222), outline=(52, 78, 138), width=2)

    # SM_Item_taideng002 + Sn_meng001 WARM RUSTIC AMBER PAPER-WOOD LANTERNS! X=[1268..1396], Y=[128..192]
    draw.rectangle([1268, 128, 1396, 192], fill=(34, 22, 16))
    warm_lantern = calibrate_rgb(lantern, brightness=0.86, contrast=1.08, saturation=1.18, tint=(1.06, 0.88, 0.62))
    paste_fit(cv, warm_lantern, (1274, 138, 1308, 188))
    paste_fit(cv, warm_lantern, (1314, 150, 1340, 190))  # SM_Item_taideng002 exact rect [1318..1338, 154..192]!
    paste_fit(cv, warm_lantern, (1344, 132, 1382, 186))

    # Below lanterns [1024..1536, 192..512]: SM_Sn_meng001 threshold [1062..1114, 194..242] + warm wood/fabrics
    paste_fit(cv, calibrate_rgb(awning, brightness=0.82, saturation=0.88), (1024, 192, 1148, 260))
    paste_fit(cv, ochre, (1264, 192, 1352, 312))
    paste_fit(cv, railing, (1352, 192, 1536, 312))
    paste_fit(cv, crimson, (1024, 320, 1180, 512))
    paste_fit(cv, crate, (1280, 420, 1536, 512))

    # =====================================================================
    # UV-LOCKED MIDDLE & LOWER PROPS:
    # - SM_Item_yjdashu001/002 (tree trunk) X=[262..503], Y=[776..1008]
    # - SM_Item_loutiweilan001 (stair handrail) X=[1408..1534], Y=[928..948]
    # - SM_Item_diaoyu001/002 (fishing rod, basket, carp) X=[130..1508], Y=[1065..1728]
    # - SM_ltem_jiuhu001 (wine flagon) X=[1152..1184], Y=[1824..1856]
    # - Clean neutral plaques replacing Wei Yuan Escort, Ti Ju Si, Lin Hai Xi, calligraphy scroll!
    # =====================================================================
    paste_tiled(cv, bark, (256, 768, 512, 1024), tile_w=128, tile_h=128)
    paste_fit(cv, railing, (1404, 920, 1536, 956))  # SM_Item_loutiweilan001
    paste_fit(cv, bamboo_f, (1474, 1060, 1514, 1100))  # SM_Item_diaoyu002 creel/bobber
    # Fishing carp icons for SM_Item_diaoyu001 [126..228, 1620..1732]
    draw.rectangle([124, 1618, 230, 1734], fill=(32, 30, 28))
    for fy in (1630, 1664, 1698):
        draw.ellipse([136, fy, 176, fy + 20], fill=(198, 92, 46), outline=(56, 32, 20), width=2)
        draw.polygon([(174, fy + 10), (190, fy + 2), (190, fy + 18)], fill=(182, 74, 38))
        draw.ellipse([142, fy + 6, 148, fy + 12], fill=(240, 232, 210))
    # SM_ltem_jiuhu001 wine flagon [1150..1186, 1822..1858]
    paste_fit(cv, jar1, (1150, 1822, 1186, 1858))

    # Replace remaining Chinese plaques & calligraphy scroll in lower half
    draw_wuxia_plaque(cv, (1024, 1024, 1148, 1076), "TIEU CUC")
    paste_fit(cv, linen, (1024, 1440, 1152, 1856))  # clean linen scroll replacing Zen calligraphy
    paste_tiled(cv, bamboo_f, (1280, 1792, 1536, 1968), tile_w=128, tile_h=88)
    draw_wuxia_plaque(cv, (1536, 1996, 1664, 2048), "THUONG")
    draw_wuxia_plaque(cv, (1666, 1996, 1794, 2048), "BACH HOA")

    cv.save(os.path.join(out_dir, "T_Item_ALL001.png"))


# ---------------------------------------------------------------------------
# Group D: All 17 Foliage / Trees / Bamboo / Ground Flora Textures
# ---------------------------------------------------------------------------
def build_tall_conifer_sprite(pine_rgba: Image.Image) -> Image.Image:
    """Compose a tall conical Jiangnan cedar/fir tree from our bespoke pine foliage tiers."""
    w, h = 256, 420
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    pw, ph = pine_rgba.size
    # Trunk strip from pine base
    trunk = pine_rgba.crop((int(pw * 0.44), int(ph * 0.68), int(pw * 0.68), ph))
    trunk = trunk.resize((44, 90), Image.Resampling.LANCZOS)
    canvas.alpha_composite(trunk, (w // 2 - 22, h - 88))

    # Extract crisp green pine foliage pad cluster from top of pine
    pad = pine_rgba.crop((int(pw * 0.16), 0, int(pw * 0.88), int(ph * 0.36)))
    # Stack 8 progressively narrower conical tiers from bottom to spire top
    tiers = [
        (210, 74, 286),
        (196, 70, 246),
        (178, 66, 208),
        (156, 62, 170),
        (132, 58, 134),
        (106, 54, 98),
        (78, 48, 62),
        (50, 44, 26),
        (28, 34, 4),
    ]
    for i, (tw, th, ty) in enumerate(tiers):
        layer = pad.transpose(Image.Transpose.FLIP_LEFT_RIGHT) if (i % 2 == 1) else pad
        layer = layer.resize((tw, th), Image.Resampling.LANCZOS)
        # Slightly darken lower tiers for lush 3D conical depth
        shade = 0.82 + 0.025 * i
        arr = np.asarray(layer, dtype=np.float32)
        arr[:, :, :3] = np.clip(arr[:, :, :3] * shade, 0, 255)
        layer = Image.fromarray(arr.astype(np.uint8), mode="RGBA")
        canvas.alpha_composite(layer, (w // 2 - tw // 2, ty))

    bb = canvas.getbbox()
    return canvas.crop(bb) if bb else canvas


def tint_rgba_sprite(
    sprite: Image.Image,
    brightness: float = 1.0,
    contrast: float = 1.0,
    saturation: float = 1.0,
    tint: Tuple[float, float, float] = (1.0, 1.0, 1.0),
) -> Image.Image:
    rgb = calibrate_rgb(sprite.convert("RGB"), brightness, contrast, saturation, tint)
    a = sprite.split()[3]
    out = rgb.convert("RGBA")
    out.putalpha(a)
    return out


def place_rgba_in_box(
    canvas: Image.Image,
    sprite: Image.Image,
    box: Tuple[int, int, int, int],
    keep_aspect: bool = False,
    anchor_bottom: bool = True,
) -> None:
    """Place a chroma-keyed RGBA sprite cleanly inside target box with crisp hard alpha."""
    x0, y0, x1, y1 = box
    bw, bh = max(1, x1 - x0), max(1, y1 - y0)
    if keep_aspect:
        scale = min(bw / max(1, sprite.width), bh / max(1, sprite.height))
        nw = max(1, int(round(sprite.width * scale)))
        nh = max(1, int(round(sprite.height * scale)))
        ox = x0 + (bw - nw) // 2
        oy = (y1 - nh) if anchor_bottom else (y0 + (bh - nh) // 2)
    else:
        nw, nh = bw, bh
        ox, oy = x0, y0
    resized = sprite.resize((nw, nh), Image.Resampling.LANCZOS)
    # Snap alpha cleanly for crisp pixel-art alphaTest=0.45 with zero fringe + clamp any resize magenta
    arr = np.asarray(resized).copy()
    arr[:, :, 3] = np.where(arr[:, :, 3] >= 120, 255, 0).astype(np.uint8)
    vis = arr[:, :, 3] > 0
    mag = vis & (arr[:, :, 0] > 155) & (arr[:, :, 2] > 155) & (arr[:, :, 1] < 105)
    if np.any(mag):
        arr[:, :, 2] = np.where(mag, np.minimum(arr[:, :, 2], np.clip(arr[:, :, 1].astype(np.int16) + 42, 0, 154)).astype(np.uint8), arr[:, :, 2])
    arr[~vis, :3] = 0
    canvas.alpha_composite(Image.fromarray(arr, mode="RGBA"), (ox, oy))


def build_rgb_silhouette_tree(
    orig_path: str,
    out_path: str,
    uv_prims: Sequence[Tuple[str, np.ndarray, np.ndarray]],
    hero_sprite: Image.Image,
    canopy_tile: Image.Image,
    bark_tile: Image.Image,
    bg_color: Tuple[int, int, int],
) -> None:
    """
    Reskin an RGB (non-alpha) silhouette-trimmed 2.5D tree mesh:
      1. Rasterize the exact GLB UV triangle silhouette.
      2. Classify trunk vs canopy structurally (0 original RGB pixels survive!).
      3. Fill 100% of silhouette with bespoke canopy & bark pixel-art tiles, then
         composite the bespoke hero tree sprite centered on the exact trunk/canopy bbox.
      4. Dilate 4px outward bleed so zero background color ever shows on any triangle.
    """
    orig = Image.open(orig_path).convert("RGB")
    w, h = orig.size
    orig_arr = np.asarray(orig, dtype=np.int16)

    # Exact GLB mesh UV silhouette mask
    uv_mask = rasterize_uv_mask(uv_prims, w, h, dilate_px=2) if uv_prims else np.ones((h, w), dtype=bool)
    ys, xs = np.where(uv_mask)
    if len(xs) == 0:
        x0, y0, x1, y1 = 0, 0, w, h
    else:
        x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1

    # Structural trunk-vs-canopy hint ONLY from narrow central lower trunk spine (never wide foliage overhangs!)
    r, g, b = orig_arr[:, :, 0], orig_arr[:, :, 1], orig_arr[:, :, 2]
    yy = np.arange(h)[:, None]
    xx = np.arange(w)[None, :]
    y_norm = (yy - y0) / max(1.0, float(y1 - y0))
    cx = (x0 + x1) * 0.5
    near_center = np.abs(xx - cx) < (x1 - x0) * 0.16
    is_woody = (r > g + 10) & (r > b + 12) & (g < 85) & (r < 125)
    trunk_mask = uv_mask & near_center & ((y_norm > 0.72) | ((y_norm > 0.56) & is_woody))

    # Base fill: 100% bespoke canopy tile + bespoke bark tile inside silhouette
    can_arr = np.asarray(tile_fill(canopy_tile, w, h, 96, 96, flip_alt_x=True), dtype=np.uint8)
    brk_arr = np.asarray(tile_fill(bark_tile, w, h, 64, 64, flip_alt_x=True), dtype=np.uint8)
    fill_rgb = np.where(trunk_mask[:, :, None], brk_arr, can_arr)

    # Composite bespoke hero tree centered cleanly onto the exact UV bounding box
    hero_canvas = Image.fromarray(fill_rgb, mode="RGB").convert("RGBA")
    hero_fit = hero_sprite.resize((max(1, x1 - x0), max(1, y1 - y0)), Image.Resampling.LANCZOS)
    h_arr = np.asarray(hero_fit).copy()
    h_arr[:, :, 3] = np.where(h_arr[:, :, 3] >= 120, 255, 0).astype(np.uint8)
    hero_canvas.alpha_composite(Image.fromarray(h_arr, mode="RGBA"), (x0, y0))
    fg_rgb = np.asarray(hero_canvas.convert("RGB"), dtype=np.uint8).copy()

    # Clamp any pink-blossom magenta spike after resize/tinting
    mag = (fg_rgb[:, :, 0] > 155) & (fg_rgb[:, :, 2] > 155) & (fg_rgb[:, :, 1] < 105)
    if np.any(mag):
        fg_rgb[:, :, 2] = np.where(
            mag,
            np.minimum(fg_rgb[:, :, 2], np.clip(fg_rgb[:, :, 1].astype(np.int16) + 42, 0, 154)).astype(np.uint8),
            fg_rgb[:, :, 2],
        )

    # Dilate 4px outward bleed around exact UV mask, fill outside with clean neutral bg_color
    bled = dilate_rgb_bleed(fg_rgb, uv_mask, iterations=5)
    outer_mask = rasterize_uv_mask(uv_prims, w, h, dilate_px=5) if uv_prims else uv_mask
    bg_arr = np.zeros_like(bled)
    bg_arr[:, :] = bg_color
    final = np.where(outer_mask[:, :, None], bled, bg_arr)
    Image.fromarray(final, mode="RGB").save(out_path)


def build_rgb_flora_sheet(
    orig_path: str,
    out_path: str,
    uv_prims: Sequence[Tuple[str, np.ndarray, np.ndarray]],
    flora_sprites: Sequence[Image.Image],
    canopy_tile: Image.Image,
    kind_override: str = "mixed",
) -> None:
    """
    Reskin a black-background RGB flora sprite sheet (T_HC512, T_NJ_Huacao001, T_NJ_Yvlingzhiwu005, T_dmzb).
    Every connected sprite cluster AND every used GLB UV island is replaced 100% with bespoke
    HD-2D flora sprites + seamless foliage fill inside exact silhouette triangles (0 WS pixels, 0 black spikes!).
    """
    orig = Image.open(orig_path).convert("RGB")
    w, h = orig.size
    orig_arr = np.asarray(orig, dtype=np.int16)

    # Find all non-black sprite regions in original sheet so unused clusters are ALSO 100% replaced
    non_black = (orig_arr.max(axis=2) > 16)
    uv_mask = rasterize_uv_mask(uv_prims, w, h, dilate_px=2) if uv_prims else np.zeros((h, w), dtype=bool)
    active_mask = non_black | uv_mask

    # Prepare bespoke foliage base tiles for different flora color families
    fl_grass, fl_foxtail, fl_yellow, fl_white, fl_fern, fl_dead = flora_sprites[:6]
    # Also create warm lavender/crimson/golden wildflower variants from our bespoke wildflowers!
    fl_lavender = tint_rgba_sprite(fl_white, brightness=0.96, saturation=1.28, tint=(0.94, 0.86, 1.15))
    fl_rose = tint_rgba_sprite(fl_white, brightness=0.96, saturation=1.25, tint=(1.15, 0.82, 0.88))
    fl_autumn = tint_rgba_sprite(fl_grass, brightness=0.98, saturation=1.12, tint=(1.16, 0.94, 0.64))

    # Build a rich 100% original foliage texture canvas underneath active silhouette pixels
    base_tile = tile_fill(canopy_tile, w, h, 64, 64, flip_alt_x=True)
    if kind_override == "autumn":
        base_tile = calibrate_rgb(base_tile, brightness=0.96, saturation=1.08, tint=(1.18, 0.92, 0.58))
    elif kind_override == "vines":
        base_tile = calibrate_rgb(base_tile, brightness=0.95, contrast=1.10, tint=(0.92, 1.06, 0.86))
    canvas_rgb = np.asarray(base_tile, dtype=np.uint8)
    canvas = Image.fromarray(canvas_rgb, mode="RGB").convert("RGBA")

    # Helper to pick matching bespoke flora sprite by mesh name or region color hint
    def pick_sprite(name: str, box: Tuple[int, int, int, int]) -> Image.Image:
        low = name.lower()
        if kind_override == "autumn":
            return fl_dead if ((box[0] + box[1]) % 3 == 0) else fl_autumn
        if kind_override == "vines":
            return fl_fern if ((box[0] // 40) % 2 == 0) else fl_white
        if "gouweicao" in low or "changzacao" in low:
            return fl_foxtail
        if "yanshicao" in low or "grass" in low or "zacao" in low:
            return fl_grass
        if "tree_" in low or "huacong" in low:
            return fl_fern
        if "jialianqiao" in low or "flower_11" in low or "flower_15" in low:
            return fl_yellow
        if "zhizihua" in low or "zezhenzhu" in low or "flower_12" in low:
            return fl_white
        if "zihuadiding" in low or "tianyeshuisu" in low or "flower_13" in low:
            return fl_lavender
        if "shisuan" in low or "tianma" in low:
            return fl_rose
        # Generic cluster picker by hash
        idx = (box[0] // 24 + box[1] // 24) % 6
        return [fl_grass, fl_yellow, fl_white, fl_fern, fl_foxtail, fl_lavender][idx]

    # First replace every grid cell across the active regions with clean bespoke sprites
    cell = 48
    for gy in range(0, h, cell):
        for gx in range(0, w, cell):
            sub_m = active_mask[gy : min(h, gy + cell), gx : min(w, gx + cell)]
            if sub_m.mean() > 0.08:
                sp = pick_sprite("generic", (gx, gy, gx + cell, gy + cell))
                place_rgba_in_box(canvas, sp, (gx, gy, min(w, gx + cell), min(h, gy + cell)), keep_aspect=False)

    # Next, explicitly stamp EVERY used GLB mesh's exact UV bounding box with its matched bespoke flora!
    for gname, uvs, tris in uv_prims:
        x0 = max(0, int(math.floor(float(uvs[:, 0].min()) * w)))
        y0 = max(0, int(math.floor(float(uvs[:, 1].min()) * h)))
        x1 = min(w, int(math.ceil(float(uvs[:, 0].max()) * w)))
        y1 = min(h, int(math.ceil(float(uvs[:, 1].max()) * h)))
        if x1 - x0 < 4 or y1 - y0 < 4:
            continue
        sp = pick_sprite(gname, (x0, y0, x1, y1))
        place_rgba_in_box(canvas, sp, (x0, y0, x1, y1), keep_aspect=False)

    fg_rgb = np.asarray(canvas.convert("RGB"), dtype=np.uint8)
    # Dilate 3px outward bleed around active silhouette so zero black spikes appear inside UV triangles
    bled = dilate_rgb_bleed(fg_rgb, active_mask, iterations=4)
    # Dilate mask by 3px for clean black exterior
    mask_im = Image.fromarray(np.where(active_mask, 255, 0).astype(np.uint8), mode="L")
    outer_mask = np.asarray(mask_im.filter(ImageFilter.MaxFilter(size=7))) > 127
    final = np.where(outer_mask[:, :, None], bled, 0).astype(np.uint8)
    Image.fromarray(final, mode="RGB").save(out_path)


def build_all_17_foliage(
    kits: SourceKits,
    uv_by_tex: Dict[str, List[Tuple[str, np.ndarray, np.ndarray]]],
    orig_dir: str,
    out_dir: str,
) -> None:
    tall_conifer = build_tall_conifer_sprite(kits.tree_pine)
    fl_grass, fl_foxtail, fl_yellow, fl_white, fl_fern, fl_dead = kits.floras[:6]

    # ----- 7 RGBA CUTOUT FOLIAGE TEXTURES (corner alpha === 0, 0 magenta fringe) -----

    # 16. T_dashu222.png (256x256 RGBA) - wide ancient Wutong oak [U=0.07..0.91, V=0.31..0.90]
    c = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    wutong_broad = tint_rgba_sprite(kits.tree_wutong, brightness=0.96, contrast=1.06, saturation=0.96)
    place_rgba_in_box(c, wutong_broad, (16, 74, 236, 232), keep_aspect=False)
    place_rgba_in_box(c, fl_grass, (16, 214, 52, 234), keep_aspect=True)
    place_rgba_in_box(c, fl_grass, (194, 214, 232, 234), keep_aspect=True)
    c.save(os.path.join(out_dir, "T_dashu222.png"))

    # 17. T_dashu333.png (512x512 RGBA) - tall emerald Wutong oak [U=0.27..0.73, V=0.16..0.75]
    c = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    wutong_emerald = tint_rgba_sprite(kits.tree_wutong, brightness=0.94, contrast=1.08, tint=(0.90, 1.05, 0.90))
    place_rgba_in_box(c, wutong_emerald, (132, 78, 380, 386), keep_aspect=False)
    c.save(os.path.join(out_dir, "T_dashu333.png"))

    # 18. T_taoshu111.png (256x256 RGBA) - blooming Peach Blossom [U=0.16..0.86, V=0.23..0.89]
    c = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    peach_lush = tint_rgba_sprite(kits.tree_peach, brightness=0.98, contrast=1.06, saturation=1.05)
    place_rgba_in_box(c, peach_lush, (38, 56, 222, 228), keep_aspect=False)
    place_rgba_in_box(c, fl_grass, (104, 214, 134, 230), keep_aspect=True)
    c.save(os.path.join(out_dir, "T_taoshu111.png"))

    # 19. T_ShangShu2.png (512x512 RGBA) - tall conical Jiangnan cedar/fir [U=0.34..0.66, V=0.14..0.87]
    c = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    place_rgba_in_box(c, tall_conifer, (170, 68, 342, 446), keep_aspect=False)
    c.save(os.path.join(out_dir, "T_ShangShu2.png"))

    # 20. T_sz_kushu1.png (256x256 RGBA) - gnarled bare autumn tree [U=0.21..0.78, V=0.26..0.74]
    c = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    dead_tree = tint_rgba_sprite(fl_dead, brightness=0.92, contrast=1.10, tint=(1.02, 0.94, 0.86))
    place_rgba_in_box(c, dead_tree, (52, 64, 204, 192), keep_aspect=False)
    c.save(os.path.join(out_dir, "T_sz_kushu1.png"))

    # 21. T_jn_zhuzi001.png (512x512 RGBA) - 8 exact bamboo stalks (SM_zhuzi001..008, base Y=358!)
    c = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    b0, b1, b2, b3, b4 = kits.bamboos[:5]
    # Exact UV boxes from SM_zhuzi001..SM_zhuzi008:
    bamboo_slots = [
        (b0, (48, 324, 66, 360)),
        (b0.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (65, 332, 80, 360)),
        (b1, (78, 298, 98, 360)),
        (b1.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (118, 300, 156, 360)),
        (b2, (164, 210, 216, 360)),
        (b3, (224, 168, 298, 360)),
        (b3.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (298, 158, 370, 360)),
        (b4, (380, 122, 472, 360)),
    ]
    for b_sp, b_box in bamboo_slots:
        place_rgba_in_box(c, b_sp, b_box, keep_aspect=False)
    c.save(os.path.join(out_dir, "T_jn_zhuzi001.png"))

    # 22. T_jn_zhuzi005.png (512x512 RGBA) - lush bamboo grove clump (SM_zhuzi011 X=[188..324], Y=[144..358])
    c = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    place_rgba_in_box(c, b3, (186, 158, 250, 360), keep_aspect=False)
    place_rgba_in_box(c, b4, (224, 140, 296, 360), keep_aspect=False)
    place_rgba_in_box(c, b4.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (256, 148, 326, 360), keep_aspect=False)
    place_rgba_in_box(c, b2, (206, 186, 268, 360), keep_aspect=False)
    c.save(os.path.join(out_dir, "T_jn_zhuzi005.png"))

    # ----- 10 RGB SILHOUETTE-TRIMMED FOLIAGE TEXTURES (0 WS pixels, 0 bg polygon spikes!) -----

    # 23. T_JN_TaoHua003.png (256x256 RGB) - deep crimson-pink plum blossom
    peach_crimson = tint_rgba_sprite(kits.tree_peach, brightness=0.92, contrast=1.12, saturation=1.18, tint=(1.12, 0.78, 0.80))
    can_crimson = calibrate_rgb(kits.canopy_peach, brightness=0.88, contrast=1.12, saturation=1.20, tint=(1.14, 0.72, 0.76))
    build_rgb_silhouette_tree(
        os.path.join(orig_dir, "T_JN_TaoHua003.png"),
        os.path.join(out_dir, "T_JN_TaoHua003.png"),
        uv_by_tex.get("T_JN_TaoHua003.png", []),
        peach_crimson,
        can_crimson,
        kits.bark_pine,
        (58, 56, 58),
    )

    # 24. T_luohansong.png (256x256 RGB) - gnarled mountain pine
    build_rgb_silhouette_tree(
        os.path.join(orig_dir, "T_luohansong.png"),
        os.path.join(out_dir, "T_luohansong.png"),
        uv_by_tex.get("T_luohansong.png", []),
        kits.tree_pine,
        kits.canopy_pine,
        kits.bark_pine,
        (56, 56, 56),
    )

    # 25. T_jn_liushu001.png (512x512 RGB) - leaning weeping willow
    build_rgb_silhouette_tree(
        os.path.join(orig_dir, "T_jn_liushu001.png"),
        os.path.join(out_dir, "T_jn_liushu001.png"),
        uv_by_tex.get("T_jn_liushu001.png", []),
        kits.tree_willow,
        kits.canopy_willow,
        kits.bark_willow,
        (86, 86, 86),
    )

    # 26. T_jn_liushu003.png (512x512 RGB) - upright weeping willow (mirrored variation)
    build_rgb_silhouette_tree(
        os.path.join(orig_dir, "T_jn_liushu003.png"),
        os.path.join(out_dir, "T_jn_liushu003.png"),
        uv_by_tex.get("T_jn_liushu003.png", []),
        kits.tree_willow.transpose(Image.Transpose.FLIP_LEFT_RIGHT),
        kits.canopy_willow,
        kits.bark_willow,
        (86, 86, 86),
    )

    # 27. T_JN_Famushanshu001.png (512x512 RGB) - tall forest fir
    fir_deep = tint_rgba_sprite(tall_conifer, brightness=0.92, contrast=1.10, tint=(0.90, 1.02, 0.92))
    build_rgb_silhouette_tree(
        os.path.join(orig_dir, "T_JN_Famushanshu001.png"),
        os.path.join(out_dir, "T_JN_Famushanshu001.png"),
        uv_by_tex.get("T_JN_Famushanshu001.png", []),
        fir_deep,
        calibrate_rgb(kits.canopy_pine, brightness=0.88),
        kits.bark_pine,
        (16, 24, 18),
    )

    # 28. T_JN_Xiaoyinxin.png (256x256 RGB) - golden autumn ginkgo tree
    ginkgo = tint_rgba_sprite(kits.tree_wutong, brightness=1.04, contrast=1.10, saturation=1.22, tint=(1.28, 0.94, 0.42))
    can_ginkgo = calibrate_rgb(kits.canopy_oak, brightness=1.04, contrast=1.10, saturation=1.25, tint=(1.30, 0.92, 0.40))
    build_rgb_silhouette_tree(
        os.path.join(orig_dir, "T_JN_Xiaoyinxin.png"),
        os.path.join(out_dir, "T_JN_Xiaoyinxin.png"),
        uv_by_tex.get("T_JN_Xiaoyinxin.png", []),
        ginkgo,
        can_ginkgo,
        kits.bark_oak,
        (60, 60, 60),
    )

    # 29-32. Black-bg Ground Flora / Flowers / Vines / Autumn Grass Sheets
    build_rgb_flora_sheet(
        os.path.join(orig_dir, "T_HC512.png"),
        os.path.join(out_dir, "T_HC512.png"),
        uv_by_tex.get("T_HC512.png", []),
        kits.floras,
        kits.canopy_oak,
        kind_override="mixed",
    )
    build_rgb_flora_sheet(
        os.path.join(orig_dir, "T_NJ_Huacao001.png"),
        os.path.join(out_dir, "T_NJ_Huacao001.png"),
        uv_by_tex.get("T_NJ_Huacao001.png", []),
        kits.floras,
        kits.canopy_oak,
        kind_override="mixed",
    )
    build_rgb_flora_sheet(
        os.path.join(orig_dir, "T_NJ_Yvlingzhiwu005.png"),
        os.path.join(out_dir, "T_NJ_Yvlingzhiwu005.png"),
        uv_by_tex.get("T_NJ_Yvlingzhiwu005.png", []),
        kits.floras,
        kits.canopy_willow,
        kind_override="vines",
    )
    build_rgb_flora_sheet(
        os.path.join(orig_dir, "T_dmzb.png"),
        os.path.join(out_dir, "T_dmzb.png"),
        uv_by_tex.get("T_dmzb.png", []),
        kits.floras,
        kits.canopy_oak,
        kind_override="autumn",
    )


# ---------------------------------------------------------------------------
# Group E: Sky / Horizon Song-Dynasty Mountain Backdrops (2 textures)
# ---------------------------------------------------------------------------
def build_horizon_backdrops(kits: SourceKits, out_dir: str) -> None:
    # 33. T_Bjb1.png (512x512 RGB) - Misty Song-dynasty ink-wash Jiangnan distant mountain peaks
    w, h = 512, 512
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xn = xx / w
    yn = yy / h

    # Base bespoke slate cliff ridge texture shifted to misty celadon-indigo Song ink-wash palette
    ridge_tex = np.asarray(
        tile_fill(make_seamless_tile(kits.cliff_slate, (256, 256), sharpen=1.05), w, h, 256, 256, flip_alt_x=True),
        dtype=np.float32,
    )
    luma = (0.299 * ridge_tex[:, :, 0] + 0.587 * ridge_tex[:, :, 1] + 0.114 * ridge_tex[:, :, 2]) / 255.0

    # Procedural multi-ridge mountain silhouette contours (misty indigo-jade peaks fading into valley clouds)
    r1 = 0.24 + 0.14 * np.sin(xn * 2.0 * math.pi * 1.2 + 0.6) + 0.06 * np.sin(xn * 2.0 * math.pi * 3.1)
    r2 = 0.48 + 0.12 * np.cos(xn * 2.0 * math.pi * 1.6 - 0.5) + 0.05 * np.sin(xn * 2.0 * math.pi * 4.2)
    r3 = 0.72 + 0.10 * np.sin(xn * 2.0 * math.pi * 2.1 + 1.4)

    # Ink-wash celadon-blue mist colors matching skyTintDay #cfe4f2
    sky_mist = np.array([156.0, 178.0, 174.0])
    far_peak = np.array([96.0, 122.0, 118.0])
    mid_peak = np.array([68.0, 94.0, 88.0])
    near_peak = np.array([48.0, 72.0, 64.0])

    # Layer ink-wash mountain ranges with soft misty valley fog between ridges
    t1 = np.clip((yn - r1) * 7.0, 0.0, 1.0)[:, :, None]
    t2 = np.clip((yn - r2) * 7.5, 0.0, 1.0)[:, :, None]
    t3 = np.clip((yn - r3) * 8.0, 0.0, 1.0)[:, :, None]

    col = sky_mist[None, None, :] * (1.0 - t1) + far_peak[None, None, :] * t1
    # Soft misty cloud band above mid ridge
    mist_band = np.exp(-((yn - (r2 - 0.06)) / 0.07) ** 2)[:, :, None] * 0.42
    col = col * (1.0 - mist_band) + sky_mist[None, None, :] * mist_band
    col = col * (1.0 - t2) + mid_peak[None, None, :] * t2
    col = col * (1.0 - t3) + near_peak[None, None, :] * t3

    # Subtle rock brush-stroke shading from our bespoke cliff texture
    stroke = (0.78 + 0.46 * luma)[:, :, None]
    bjb1 = np.clip(col * stroke, 24, 215).astype(np.uint8)
    Image.fromarray(bjb1, mode="RGB").save(os.path.join(out_dir, "T_Bjb1.png"))

    # 34. T_Bjb2.png (1024x1024 RGB) - Misty Song-dynasty forested mountain foothills (SM_Bjb2 uses V=0.019..0.655)
    # Paint staggered overlapping organic canopy trees (zero grid seams!) from ridge crest down to misty valley
    w2, h2 = 1024, 1024
    hill_cv = Image.new("RGBA", (w2, h2), (56, 68, 48, 255))
    rng = np.random.default_rng(77123)
    # Base mossy valley slope gradient
    yy2, xx2 = np.mgrid[0:h2, 0:w2].astype(np.float32)
    yn2 = yy2 / h2
    base_top = np.array([76.0, 96.0, 82.0])
    base_mid = np.array([52.0, 68.0, 44.0])
    base_bot = np.array([58.0, 68.0, 48.0])
    grad = np.where(
        (yn2 < 0.62)[:, :, None],
        base_top[None, None, :] * (1.0 - yn2[:, :, None] / 0.62) + base_mid[None, None, :] * (yn2[:, :, None] / 0.62),
        base_bot[None, None, :],
    )
    hill_cv = Image.fromarray(np.clip(grad, 0, 255).astype(np.uint8), mode="RGB").convert("RGBA")

    # Stamp layered canopy crowns (wutong, pine, willow) from distant ridge top down to foreground edge (Y=0..690)
    crown_oak = kits.tree_wutong.crop((0, 0, kits.tree_wutong.width, int(kits.tree_wutong.height * 0.72)))
    crown_pine = kits.tree_pine.crop((0, 0, kits.tree_pine.width, int(kits.tree_pine.height * 0.68)))
    crown_willow = kits.tree_willow.crop((0, 0, kits.tree_willow.width, int(kits.tree_willow.height * 0.75)))
    crowns = [crown_oak, crown_pine, crown_willow]

    for row_idx in range(14):
        frac = row_idx / 13.0  # 0=top ridge, 1=lower slope (Y ~ 660)
        cy = int(28 + frac * 620)
        sz = int(105 + frac * 95)
        n_trees = int(16 - frac * 4)
        for ti in range(n_trees):
            cx = int(((ti + (0.5 if row_idx % 2 else 0.0)) / n_trees) * w2 + rng.integers(-28, 28))
            sp = crowns[int(rng.integers(0, len(crowns)))]
            if rng.random() < 0.5:
                sp = sp.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            # Atmospheric distance tint: cooler/mistier at ridge top, deeper olive-emerald lower down
            br = 0.72 + 0.16 * frac + float(rng.uniform(-0.06, 0.06))
            sat = 0.62 + 0.24 * frac
            t_col = (0.82 + 0.12 * frac, 0.96, 0.96 - 0.14 * frac)
            tinted = tint_rgba_sprite(sp, brightness=br, contrast=1.06, saturation=sat, tint=t_col)
            tw = max(48, int(sz * float(rng.uniform(0.88, 1.18))))
            th = max(40, int(tw * tinted.height / max(1, tinted.width)))
            resized = tinted.resize((tw, th), Image.Resampling.LANCZOS)
            # Wrap seamlessly horizontally across X edges
            for ox in (cx - tw // 2, cx - tw // 2 - w2, cx - tw // 2 + w2):
                if ox + tw > 0 and ox < w2:
                    hill_cv.alpha_composite(resized, (ox, max(0, cy - th // 2)))

    forest = np.asarray(hill_cv.convert("RGB"), dtype=np.float32)
    # Soft Song-dynasty ridge mist near top & calm valley floor fade below V=0.64
    crest_haze = np.clip((0.22 - yn2) * 2.1, 0.0, 0.42)[:, :, None]
    haze_col = np.array([112.0, 134.0, 126.0])[None, None, :]
    forest = forest * (1.0 - crest_haze) + haze_col * crest_haze

    valley_fade = np.clip((yn2 - 0.63) * 7.5, 0.0, 1.0)[:, :, None]
    valley_col = np.array([58.0, 68.0, 48.0])[None, None, :]
    bjb2 = np.clip(forest * (1.0 - valley_fade) + valley_col * valley_fade, 18, 212).astype(np.uint8)
    Image.fromarray(bjb2, mode="RGB").save(os.path.join(out_dir, "T_Bjb2.png"))


# ---------------------------------------------------------------------------
# Verification Audit & Before/After Contact Sheet
# ---------------------------------------------------------------------------
def audit_outputs(orig_dir: str, out_dir: str) -> Dict[str, object]:
    orig_files = sorted(os.path.basename(p) for p in glob.glob(os.path.join(orig_dir, "*.png")))
    rgba_foliage = {
        "T_dashu222.png",
        "T_dashu333.png",
        "T_taoshu111.png",
        "T_ShangShu2.png",
        "T_sz_kushu1.png",
        "T_jn_zhuzi001.png",
        "T_jn_zhuzi005.png",
    }
    tile_ground = {"T_Cao_JN.png", "T_Lu_JN.png", "landscape_albedo.png", "T_Cliff_Grass_D.png"}
    upgraded_128 = {
        "T_Cao_JN.png",
        "T_Lu_JN.png",
        "T_Road_Masked_JN.png",
        "T_Ground_1_M.png",
        "landscape_albedo.png",
        "T_Cliff_Grass_D.png",
    }

    replaced = 0
    total_magenta = 0
    corner_errors: List[str] = []
    mode_errors: List[str] = []
    unchanged: List[str] = []
    seam_scores: Dict[str, float] = {}

    for fn in orig_files:
        op = os.path.join(orig_dir, fn)
        np_ = os.path.join(out_dir, fn)
        if not os.path.exists(np_):
            mode_errors.append(f"MISSING {fn}")
            continue
        im_o = Image.open(op)
        im_n = Image.open(np_)
        expected_size = (128, 128) if fn in upgraded_128 else im_o.size
        if im_n.size != expected_size or im_o.mode != im_n.mode:
            mode_errors.append(f"MISMATCH {fn}: expected=({expected_size},{im_o.mode}) new=({im_n.size},{im_n.mode})")
        im_o_cmp = im_o.resize(im_n.size, Image.Resampling.NEAREST) if im_o.size != im_n.size else im_o
        ao = np.asarray(im_o_cmp, dtype=np.int16)
        an = np.asarray(im_n, dtype=np.int16)
        mad = float(np.abs(ao - an).mean())
        # For sparse tree cards (mostly uniform bg), also compute active non-bg foreground MAD
        c0 = ao[0, 0, :3]
        fg_mask = np.abs(ao[:, :, :3] - c0[None, None, :]).sum(axis=2) > 15
        if im_o.mode == "RGBA":
            fg_mask |= ao[:, :, 3] > 0
        fg_mad = float(np.abs(ao[fg_mask] - an[fg_mask]).mean()) if np.any(fg_mask) else mad
        if mad < 4.0 and fg_mad < 18.0:
            unchanged.append(f"{fn}(mad={mad:.2f},fg={fg_mad:.2f})")
        else:
            replaced += 1

        # Check magenta fringe on all textures
        r, g, b = an[:, :, 0], an[:, :, 1], an[:, :, 2]
        if im_n.mode == "RGBA":
            vis = an[:, :, 3] > 0
            mag = int((vis & (r > 160) & (b > 160) & (g < 100)).sum())
            if fn in rgba_foliage:
                corners = [int(an[0, 0, 3]), int(an[0, -1, 3]), int(an[-1, 0, 3]), int(an[-1, -1, 3])]
                if any(c != 0 for c in corners):
                    corner_errors.append(f"{fn}: corners={corners}")
        else:
            mag = int(((r > 160) & (b > 160) & (g < 100)).sum())
        total_magenta += mag

        if fn in tile_ground:
            h_diff = float(np.abs(an[:, 0, :].astype(float) - an[:, -1, :].astype(float)).mean())
            v_diff = float(np.abs(an[0, :, :].astype(float) - an[-1, :, :].astype(float)).mean())
            seam_scores[fn] = round((h_diff + v_diff) * 0.5, 2)

    return {
        "total": len(orig_files),
        "replaced": replaced,
        "magenta_pixels": total_magenta,
        "corner_errors": corner_errors,
        "mode_errors": mode_errors,
        "unchanged": unchanged,
        "seam_scores": seam_scores,
    }


def render_before_after_contact_sheet(orig_dir: str, out_dir: str, contact_path: str) -> None:
    """Render side-by-side Before vs After visual proof sheet covering all 5 texture families."""
    pairs = [
        ("Houses Facade (T_jiangnan001 top-left)", "T_jiangnan001.png", (0, 0, 1024, 512)),
        ("Houses Doors/Windows (T_jiangnan001 top-right)", "T_jiangnan001.png", (1536, 0, 2048, 560)),
        ("Props & Inn Door (T_Item_ALL001 top)", "T_Item_ALL001.png", (0, 0, 1408, 512)),
        ("Cliffs & Timbers (T_Cliff_Side_JN)", "T_Cliff_Side_JN.png", None),
        ("Rock Boulders (T_XuanyaNew001 crop)", "T_XuanyaNew001.png", (0, 0, 1024, 1024)),
        ("Ground Grass & Road (T_Cao / T_Road)", "T_Road_Masked_JN.png", None),
        ("Wutong Oak (T_dashu222 RGBA)", "T_dashu222.png", None),
        ("Peach Blossom (T_taoshu111 RGBA)", "T_taoshu111.png", None),
        ("Weeping Willow (T_jn_liushu001 RGB)", "T_jn_liushu001.png", None),
        ("Mountain Pine (T_luohansong RGB)", "T_luohansong.png", None),
        ("Bamboo Stalks (T_jn_zhuzi001 RGBA)", "T_jn_zhuzi001.png", None),
        ("Wildflowers & Grass (T_HC512 RGB)", "T_HC512.png", None),
        ("Mountain Backdrop (T_Bjb1)", "T_Bjb1.png", None),
        ("Foothill Forest (T_Bjb2)", "T_Bjb2.png", None),
    ]

    cols = 2
    pair_w = 560
    thumb = 264
    row_h = thumb + 34
    rows = (len(pairs) + cols - 1) // cols
    canvas = Image.new("RGB", (cols * pair_w + 16, rows * row_h + 44), (24, 24, 30))
    draw = ImageDraw.Draw(canvas)
    draw.text((16, 12), "WUTONG VILLAGE 34/34 TEXTURE RESKIN -- BEFORE (LEFT) vs AFTER (RIGHT)", fill=(250, 232, 165))

    def prep_thumb(path: str, crop_box: Optional[Tuple[int, int, int, int]]) -> Image.Image:
        im = Image.open(path)
        if crop_box:
            im = im.crop(crop_box)
        bg = Image.new("RGB", (thumb, thumb), (52, 54, 66))
        if im.mode == "RGBA":
            bd = ImageDraw.Draw(bg)
            for yy in range(0, thumb, 16):
                for xx in range(0, thumb, 16):
                    if ((xx // 16) + (yy // 16)) % 2 == 0:
                        bd.rectangle([xx, yy, xx + 15, yy + 15], fill=(82, 84, 98))
            rs = Image.Resampling.NEAREST if im.width <= 64 else Image.Resampling.LANCZOS
            resized = im.resize((thumb, thumb), rs)
            bg.paste(resized, (0, 0), resized.split()[3])
            return bg
        rs = Image.Resampling.NEAREST if im.width <= 64 else Image.Resampling.LANCZOS
        return im.convert("RGB").resize((thumb, thumb), rs)

    for idx, (label, fn, cbox) in enumerate(pairs):
        r, c = divmod(idx, cols)
        x0 = 12 + c * pair_w
        y0 = 40 + r * row_h
        draw.text((x0 + 4, y0 + 2), f"{label}", fill=(225, 230, 240))
        t_orig = prep_thumb(os.path.join(orig_dir, fn), cbox)
        t_new = prep_thumb(os.path.join(out_dir, fn), cbox)
        canvas.paste(t_orig, (x0 + 4, y0 + 20))
        canvas.paste(t_new, (x0 + 12 + thumb, y0 + 20))
        draw.rectangle([x0 + 4, y0 + 20, x0 + 4 + thumb - 1, y0 + 20 + thumb - 1], outline=(160, 70, 70))
        draw.rectangle([x0 + 12 + thumb, y0 + 20, x0 + 12 + thumb * 2 - 1, y0 + 20 + thumb - 1], outline=(70, 185, 110))

    os.makedirs(os.path.dirname(contact_path), exist_ok=True)
    canvas.save(contact_path)


def main() -> None:
    parser = argparse.ArgumentParser(description="UV-locked 100% original HD-2D reskin for all 34 Wutong textures.")
    parser.add_argument("--orig-dir", default=DEFAULT_ORIG_DIR)
    parser.add_argument("--kits-dir", default=DEFAULT_KITS_DIR)
    parser.add_argument("--out-dir", default=DEFAULT_OUT_DIR)
    parser.add_argument("--meshes-dir", default=DEFAULT_MESHES_DIR)
    parser.add_argument("--contact-sheet", default="")
    parser.add_argument("--only-ground", action="store_true", help="Regenerate only Group A ground/road textures.")
    args = parser.parse_args()

    os.makedirs(args.out_dir, exist_ok=True)
    print("Loading 5 bespoke HD-2D source kits...")
    kits = SourceKits(args.kits_dir)
    print(f"  Chroma-keyed sprites ready: 4 trees, {len(kits.bamboos)} bamboos, {len(kits.floras)} ground floras.")

    print("Building Group A: Ground & Roads (7 textures, 128x128 feathered autotile)...")
    build_ground_and_roads(kits, args.orig_dir, args.out_dir)

    if not args.only_ground:
        print("Reading GLB UV geometry from meshes...")
        uv_by_tex = load_glb_uvs_by_texture(args.meshes_dir)
        print(f"  Loaded UV geometry for {len(uv_by_tex)} textures.")

        print("Building Group B: Cliffs & Rocks (6 textures)...")
        build_cliffs_and_rocks(kits, args.orig_dir, args.out_dir)

        print("Building Group C1: Houses & Facades (T_jiangnan001.png)...")
        build_t_jiangnan001(kits, args.out_dir)

        print("Building Group C2: Village Props & 2F Inn Door (T_Item_ALL001.png)...")
        build_t_item_all001(kits, args.out_dir)

        print("Building Group D: All 17 Foliage / Trees / Bamboo / Ground Flora...")
        build_all_17_foliage(kits, uv_by_tex, args.orig_dir, args.out_dir)

        print("Building Group E: Horizon Song-Dynasty Mountain Backdrops (2 textures)...")
        build_horizon_backdrops(kits, args.out_dir)

    print("Running automated quality & pixel-mode audit...")
    report = audit_outputs(args.orig_dir, args.out_dir)
    print(json.dumps(report, indent=2))

    if args.contact_sheet:
        print(f"Rendering before/after contact sheet -> {args.contact_sheet}")
        render_before_after_contact_sheet(args.orig_dir, args.out_dir, args.contact_sheet)

    if report["replaced"] != 34 or report["magenta_pixels"] != 0 or report["corner_errors"] or report["mode_errors"]:
        raise SystemExit("AUDIT FAILED: inspect report above!")
    print("SUCCESS: 34/34 Wutong textures cleanly reskinned and audited!")


if __name__ == "__main__":
    main()
