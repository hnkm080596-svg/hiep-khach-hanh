#!/usr/bin/env python3
"""
UV-locked Song-Ming HD-2D reskin and audit for the 27 delta textures of Du Tien Dao.
Operates strictly against the staged directory by default and verifies SHA-256 immutability
across all 100 protected textures in public/assets/ws3d/proto_wutong/textures.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import shutil
import sys
from collections import deque
from pathlib import Path
from typing import Dict, List, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import reskin_delta_66_textures as rd66
import reskin_wutong_textures as rw

DEFAULT_STAGE_DIR = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\scratch\du_tien_dao_stage"
)
DEFAULT_KITS_DIR = Path(r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872")
PUBLIC_POOL_TEX_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "proto_wutong" / "textures"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(65536)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def snapshot_hashes(folder: Path) -> Dict[str, str]:
    if not folder.exists():
        return {}
    return {p.name: sha256_file(p) for p in sorted(folder.glob("*.png"))}


def zero_magenta_clamp(im: Image.Image) -> Image.Image:
    arr = np.asarray(im).copy()
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    vis = (arr[:, :, 3] > 0) if im.mode == "RGBA" else np.ones((im.height, im.width), dtype=bool)
    mag = vis & (r > 154) & (b > 154) & (g < 106)
    if np.any(mag):
        arr[:, :, 2] = np.where(
            mag,
            np.minimum(b, np.clip(g.astype(np.int16) + 38, 0, 150)).astype(np.uint8),
            b,
        )
        return Image.fromarray(arr, mode=im.mode)
    return im


def build_cottage_atlas_jiangnan003(bk: rw.SourceKits, rk: rd66.RegionalKits, out_dir: Path, tmp_dir: Path) -> None:
    tmp_dir.mkdir(parents=True, exist_ok=True)
    rw.build_t_jiangnan001(bk, str(tmp_dir))
    cv = Image.open(tmp_dir / "T_jiangnan001.png").convert("RGB")

    # Replace upper-right / courtyard flagstones with darker coastal mossy slate so yard tone stays grounded.
    cobble_dark = rw.calibrate_rgb(bk.well_masonry, brightness=0.84, contrast=1.10, saturation=0.90)
    rw.paste_tiled(cv, cobble_dark, (0, 512, 256, 1024), tile_w=128, tile_h=128)

    # Replace pale linen strip [1240..1830, 1330..1536] with warm weathered hemp sailcloth (eliminates stark white card artifact).
    hemp_cloth = rw.calibrate_rgb(rk.hemp_canopy, brightness=0.78, contrast=1.08, saturation=0.88, tint=(0.98, 0.94, 0.84))
    rw.paste_tiled(cv, hemp_cloth, (1240, 1330, 1830, 1528), tile_w=120, tile_h=198)

    # Coastal hermitage plaques tailored to Du Tien Dao.
    rw.draw_wuxia_plaque(cv, (1758, 166, 1824, 192), "DU TIEN")
    rw.draw_wuxia_plaque(cv, (1824, 384, 1952, 432), "DU TIEN DAO")
    rw.draw_wuxia_plaque(cv, (1824, 464, 1920, 512), "TRA QUAN")
    rw.draw_wuxia_plaque(cv, (1840, 516, 1972, 566), "BEN THUYEN")
    rw.draw_wuxia_plaque(cv, (1536, 1024, 1664, 1072), "DUOC VIEN")
    rw.draw_wuxia_plaque(cv, (1024, 1234, 1118, 1284), "VO QUAN")
    rw.draw_wuxia_plaque(cv, (1024, 1286, 1118, 1336), "DAO THU")

    cv.save(out_dir / "T_jiangnan003.png")


def build_pier_prop_atlases(bk: rw.SourceKits, rk: rd66.RegionalKits, out_dir: Path, tmp_dir: Path) -> None:
    tmp_dir.mkdir(parents=True, exist_ok=True)
    rw.build_t_item_all001(bk, str(tmp_dir))
    base_props = Image.open(tmp_dir / "T_Item_ALL001.png").convert("RGB")

    for fname, bright, warm_tint, shift_x in [
        ("T_Item_ALL005.png", 0.91, (1.02, 0.98, 0.92), 0),
        ("T_Item_ALL006.png", 0.86, (0.96, 0.98, 0.94), 64),
    ]:
        cv = base_props.copy()
        pier_planks = rw.calibrate_rgb(rk.tn_teak_planks.rotate(90, expand=True), brightness=bright, contrast=1.10, tint=warm_tint)
        post_wood = rw.calibrate_rgb(bk.wood_planks_dark, brightness=bright * 0.95, contrast=1.12, tint=warm_tint)
        # Customize pier boardwalk & wooden piling regions [1536..2048, 512..1050].
        rw.paste_tiled(cv, pier_planks, (1760, 610, 2048, 1048), tile_w=144, tile_h=110)
        rw.paste_tiled(cv, post_wood, (1536, 512, 1780, 1048), tile_w=122, tile_h=134)
        if shift_x:
            sub = cv.crop((1760, 610, 2048, 1048))
            arr = np.roll(np.asarray(sub), shift_x, axis=1)
            cv.paste(Image.fromarray(arr, mode="RGB"), (1760, 610))
        cv.save(out_dir / fname)


def build_macro_ao_atlas(
    orig_path: Path,
    out_path: Path,
    uv_prims: Sequence[Tuple[str, np.ndarray, np.ndarray]],
    material_canvas: Image.Image,
    moss_tile: Image.Image,
    blur_radius: int = 20,
    moss_gain: float = 1.0,
) -> Image.Image:
    orig = Image.open(orig_path).convert("RGB")
    w, h = orig.size
    orig_arr = np.asarray(orig, dtype=np.int16)
    non_black = orig_arr.max(axis=2) > 12
    uv_mask = rw.rasterize_uv_mask(uv_prims, w, h, dilate_px=3) if uv_prims else np.zeros((h, w), dtype=bool)
    fg_mask = non_black | uv_mask

    macro_rgb = np.asarray(orig.filter(ImageFilter.GaussianBlur(radius=blur_radius)), dtype=np.float32)
    macro_luma = (0.299 * macro_rgb[:, :, 0] + 0.587 * macro_rgb[:, :, 1] + 0.114 * macro_rgb[:, :, 2]) / 255.0
    fg_vals = macro_luma[fg_mask]
    mean_l = max(0.14, float(fg_vals.mean())) if len(fg_vals) else 0.40
    ao_env = np.clip((macro_luma / mean_l) ** 0.72, 0.48, 1.28)[:, :, None]

    green_excess = (macro_rgb[:, :, 1] - 0.55 * macro_rgb[:, :, 0] - 0.45 * macro_rgb[:, :, 2]) / 255.0
    moss_prob = np.clip((green_excess - 0.02) * 8.0 * moss_gain, 0.0, 0.85)[:, :, None]

    mat_arr = np.asarray(material_canvas.resize((w, h), Image.Resampling.LANCZOS), dtype=np.float32)
    moss_arr = np.asarray(rw.tile_fill(moss_tile, w, h, 128, 128, flip_alt_x=True), dtype=np.float32)
    comp = (mat_arr * (1.0 - moss_prob) + moss_arr * moss_prob) * ao_env
    comp = (comp - 64.0) * 1.10 + 64.0
    fg_rgb = np.clip(comp, 18, 228).astype(np.uint8)

    bled = rw.dilate_rgb_bleed(fg_rgb, fg_mask, iterations=5)
    outer = np.asarray(
        Image.fromarray(np.where(fg_mask, 255, 0).astype(np.uint8), mode="L").filter(ImageFilter.MaxFilter(size=7))
    ) > 127
    final = np.where(outer[:, :, None], bled, 0).astype(np.uint8)
    out_im = zero_magenta_clamp(Image.fromarray(final, mode="RGB"))
    out_im.save(out_path)
    return out_im


def build_stele_stone_and_props(
    bk: rw.SourceKits,
    rk: rd66.RegionalKits,
    uv_by_tex: Dict[str, List[Tuple[str, np.ndarray, np.ndarray]]],
    orig_dir: Path,
    out_dir: Path,
) -> None:
    granite = rw.calibrate_rgb(rk.mon_granite, brightness=0.90, contrast=1.10, saturation=0.88)
    limestone = rw.calibrate_rgb(bk.cliff_limestone, brightness=0.84, contrast=1.10, saturation=0.90)
    slate = rw.calibrate_rgb(bk.cliff_slate, brightness=0.86, contrast=1.10, saturation=0.92)
    moss = rw.calibrate_rgb(bk.grass_meadow, brightness=0.82, contrast=1.10, saturation=0.96)

    # 1. T_HD_Shibei001_BasColor.png (2048x2048 RGB) - sculpted stone turtle & stele (0 Chinese characters).
    limestone_smooth = rw.make_seamless_tile(limestone, (256, 256), blend_frac=0.38, sharpen=1.10)
    slate_smooth = rw.make_seamless_tile(slate, (256, 256), blend_frac=0.38, sharpen=1.08)
    stele_mat = rw.tile_fill(
        Image.blend(limestone_smooth, slate_smooth.rotate(90), 0.35),
        2048,
        2048,
        256,
        256,
        flip_alt_x=True,
    )
    stele_im = build_macro_ao_atlas(
        orig_dir / "T_HD_Shibei001_BasColor.png",
        out_dir / "T_HD_Shibei001_BasColor.png",
        uv_by_tex.get("T_HD_Shibei001_BasColor.png", []),
        stele_mat,
        moss,
        blur_radius=22,
        moss_gain=1.1,
    )
    # Engrave clean HKH stone tablet face over tablet island [145..430, 505..625].
    rw.draw_wuxia_plaque(
        stele_im,
        (145, 505, 430, 625),
        "DU TIEN",
        bg_color=(116, 118, 108),
        border_color=(62, 64, 56),
        text_color=(48, 50, 42),
        stone_mode=True,
    )
    stele_im.save(out_dir / "T_HD_Shibei001_BasColor.png")

    # 2. T_HD_Daojv001_BaseColor.png (stepping stones) & T_HD_Zhuzi001_BaseColor.png (stone pillar).
    daojv_mat = rw.tile_fill(Image.blend(limestone.resize((256, 256)), slate.resize((256, 256)), 0.40), 2048, 2048, 256, 256, flip_alt_x=True)
    build_macro_ao_atlas(
        orig_dir / "T_HD_Daojv001_BaseColor.png",
        out_dir / "T_HD_Daojv001_BaseColor.png",
        uv_by_tex.get("T_HD_Daojv001_BaseColor.png", []),
        daojv_mat,
        moss,
        blur_radius=18,
    )
    zhuzi_mat = rw.tile_fill(granite, 2048, 2048, 256, 256, flip_alt_x=True)
    build_macro_ao_atlas(
        orig_dir / "T_HD_Zhuzi001_BaseColor.png",
        out_dir / "T_HD_Zhuzi001_BaseColor.png",
        uv_by_tex.get("T_HD_Zhuzi001_BaseColor.png", []),
        zhuzi_mat,
        moss,
        blur_radius=16,
    )

    # 3. T_Wujian_BaseColor.png (vats, planters, driftwood, jars, stones, stone medallion).
    wujian_mat = Image.new("RGB", (2048, 2048), (64, 58, 50))
    rw.paste_tiled(wujian_mat, rw.tile_fill(limestone, 256, 256, 128, 128), (0, 0, 2048, 2048), 256, 256)
    vat_stone = rw.calibrate_rgb(bk.well_masonry, brightness=0.88, contrast=1.10, tint=(0.92, 0.98, 0.96))
    driftwood = rw.calibrate_rgb(rk.tn_stilt_teak, brightness=0.86, contrast=1.12)
    crate = rw.calibrate_rgb(bk.crate_planks, brightness=0.90, contrast=1.08)
    rw.paste_tiled(wujian_mat, crate, (0, 0, 520, 520), 130, 130)
    rw.paste_tiled(wujian_mat, vat_stone, (0, 520, 520, 840), 130, 160)
    rw.paste_fit(wujian_mat, bk.wine_jar_1, (0, 820, 120, 1020))
    rw.paste_fit(wujian_mat, bk.wine_jar_2, (120, 820, 240, 1020))
    rw.paste_tiled(wujian_mat, driftwood, (0, 1040, 1040, 2048), 260, 256)
    rw.paste_tiled(wujian_mat, granite, (1360, 0, 2048, 520), 172, 130)
    build_macro_ao_atlas(
        orig_dir / "T_Wujian_BaseColor.png",
        out_dir / "T_Wujian_BaseColor.png",
        uv_by_tex.get("T_Wujian_BaseColor.png", []),
        wujian_mat,
        moss,
        blur_radius=18,
    )


def build_island_cliffs(bk: rw.SourceKits, orig_dir: Path, out_dir: Path) -> None:
    def crop_inner(im: Image.Image, frac: float = 0.10) -> Image.Image:
        dx = max(1, int(im.width * frac))
        dy = max(1, int(im.height * frac))
        return im.crop((dx, dy, im.width - dx, im.height - dy))

    limestone_tile = rw.make_seamless_tile(crop_inner(bk.cliff_limestone), (256, 256), blend_frac=0.40, sharpen=1.14)
    slate_tile = rw.make_seamless_tile(crop_inner(bk.cliff_slate), (256, 256), blend_frac=0.40, sharpen=1.12)
    moss_tile = rw.calibrate_rgb(
        rw.make_seamless_tile(crop_inner(bk.grass_meadow), (128, 128), blend_frac=0.36, sharpen=1.16),
        brightness=0.90,
        contrast=1.10,
        saturation=1.02,
    )
    # Mirror-symmetrize tiles (2x2 mirrored macro tile) so repeating 2048x2048 rock never shows grid seams.
    def make_mirror_2x2(tile: Image.Image) -> Image.Image:
        tw, th = tile.size
        m = Image.new("RGB", (tw * 2, th * 2))
        m.paste(tile, (0, 0))
        m.paste(tile.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (tw, 0))
        m.paste(tile.transpose(Image.Transpose.FLIP_TOP_BOTTOM), (0, th))
        m.paste(tile.transpose(Image.Transpose.ROTATE_180), (tw, th))
        return m

    lime_m = make_mirror_2x2(limestone_tile)
    slate_m = make_mirror_2x2(slate_tile.rotate(90))
    specs = [
        ("T_XuanyaNew003.png", 403, 0.42, 0.96),
        ("T_XuanyaNew004.png", 404, 0.52, 0.92),
        ("T_XuanyaNew005.png", 405, 0.34, 0.98),
        ("T_XuanyaNew006.png", 406, 0.28, 1.02),
        ("T_Xuanya_jiangnan002.png", 407, 0.46, 0.94),
    ]
    for fn, seed, slate_mix, base_gain in specs:
        orig = Image.open(orig_dir / fn).convert("RGB")
        w, h = orig.size
        macro_rgb = np.asarray(orig.filter(ImageFilter.GaussianBlur(radius=22)), dtype=np.float32)
        macro_luma = (0.299 * macro_rgb[:, :, 0] + 0.587 * macro_rgb[:, :, 1] + 0.114 * macro_rgb[:, :, 2]) / 255.0
        mean_l = max(0.15, float(macro_luma.mean()))
        ao_env = np.clip((macro_luma / mean_l) ** 0.72, 0.50, 1.32)[:, :, None]
        green_excess = (macro_rgb[:, :, 1] - 0.55 * macro_rgb[:, :, 0] - 0.45 * macro_rgb[:, :, 2]) / 255.0
        moss_prob = np.clip((green_excess - 0.025) * 9.0, 0.0, 0.90)[:, :, None]

        rng = np.random.default_rng(seed)
        rock_a = np.asarray(rw.tile_fill(lime_m, w, h, 512, 512, flip_alt_x=False), dtype=np.float32)
        rock_b = np.asarray(rw.tile_fill(slate_m, w, h, 480, 480, flip_alt_x=False), dtype=np.float32)
        rock_c = np.asarray(rw.tile_fill(lime_m.transpose(Image.Transpose.ROTATE_180), w, h, 384, 384, flip_alt_x=False), dtype=np.float32)
        rock_b = np.roll(np.roll(rock_b, int(rng.integers(40, 210)), axis=0), int(rng.integers(40, 210)), axis=1)
        rock_c = np.roll(np.roll(rock_c, int(rng.integers(30, 190)), axis=0), int(rng.integers(30, 190)), axis=1)

        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        f1 = 0.5 + 0.5 * np.sin(xx * 0.007 + yy * 0.004 + seed) * np.cos(yy * 0.009 - xx * 0.003)
        f2 = 0.5 + 0.5 * np.cos(xx * 0.011 - yy * 0.008 + seed * 1.7)
        rock_lime = rock_a * (0.55 + 0.35 * f2)[:, :, None] + rock_c * (0.45 - 0.35 * f2)[:, :, None]
        w_slate = np.clip(slate_mix + (f1 - 0.5) * 0.42, 0.12, 0.86)[:, :, None]
        rock_orig = rock_lime * (1.0 - w_slate) + rock_b * w_slate

        moss_canvas = np.asarray(rw.tile_fill(moss_tile, w, h, 128, 128, flip_alt_x=True), dtype=np.float32)
        moss_tuft = np.clip(moss_canvas[:, :, 1:2] / 120.0, 0.55, 1.25)
        eff_moss = np.clip(moss_prob * moss_tuft, 0.0, 0.92)

        comp = (rock_orig * (1.0 - eff_moss) + moss_canvas * eff_moss) * ao_env * base_gain
        comp = (comp - 68.0) * 1.12 + 68.0
        out_im = Image.fromarray(np.clip(comp, 14, 232).astype(np.uint8), mode="RGB")
        out_im = zero_magenta_clamp(ImageEnhance.Sharpness(out_im).enhance(1.18))
        out_im.save(out_dir / fn)


def build_coastal_palm_sprite(
    rk: rd66.RegionalKits,
    bk: rw.SourceKits,
    flip_crown: bool = False,
    lean_deg: float = 4.0,
    tall_trunk: bool = True,
) -> Image.Image:
    cv = Image.new("RGBA", (220, 260), (0, 0, 0, 0))
    trunk_h = 165 if tall_trunk else 108
    trunk_w = 22 if tall_trunk else 30
    clean_bark = rw.calibrate_rgb(rk.tn_stilt_teak, brightness=0.86, contrast=1.14, saturation=0.72, tint=(0.98, 0.92, 0.84))
    trunk = rw.tile_fill(clean_bark, trunk_w, trunk_h, 24, 32, flip_alt_x=False).convert("RGBA")
    t_arr = np.asarray(trunk).copy()
    t_arr[:, 0, :3] = [34, 26, 20]
    t_arr[:, -1, :3] = [34, 26, 20]
    trunk = Image.fromarray(t_arr, mode="RGBA").rotate(lean_deg, resample=Image.Resampling.BICUBIC, expand=True)
    rw.place_rgba_in_box(cv, trunk, (84, 248 - trunk_h, 136, 250), keep_aspect=True)

    crown = rk.jungle_banana.transpose(Image.Transpose.FLIP_LEFT_RIGHT) if flip_crown else rk.jungle_banana
    crown = rw.tint_rgba_sprite(crown, brightness=0.98, contrast=1.08, saturation=1.04, tint=(0.94, 1.04, 0.90))
    crown_top = rw.tint_rgba_sprite(crown.transpose(Image.Transpose.FLIP_LEFT_RIGHT), brightness=1.04, contrast=1.06)
    crown_y1 = 158 if tall_trunk else 172
    rw.place_rgba_in_box(cv, crown, (26, 26, 194, crown_y1), keep_aspect=False)
    rw.place_rgba_in_box(cv, crown_top, (42, 10, 178, crown_y1 - 24), keep_aspect=False)
    bb = cv.getbbox()
    return cv.crop(bb) if bb else cv


def find_sprite_bboxes(fg_mask: np.ndarray, min_area: int = 24) -> List[Tuple[int, int, int, int]]:
    h, w = fg_mask.shape
    visited = np.zeros_like(fg_mask, dtype=bool)
    boxes: List[Tuple[int, int, int, int]] = []
    ys, xs = np.nonzero(fg_mask)
    for y0, x0 in zip(ys.tolist(), xs.tolist()):
        if visited[y0, x0]:
            continue
        q: deque[Tuple[int, int]] = deque([(y0, x0)])
        visited[y0, x0] = True
        min_x = max_x = x0
        min_y = max_y = y0
        area = 0
        while q:
            cy, cx = q.popleft()
            area += 1
            if cx < min_x:
                min_x = cx
            if cx > max_x:
                max_x = cx
            if cy < min_y:
                min_y = cy
            if cy > max_y:
                max_y = cy
            for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
                ny, nx = cy + dy, cx + dx
                if 0 <= ny < h and 0 <= nx < w and fg_mask[ny, nx] and not visited[ny, nx]:
                    visited[ny, nx] = True
                    q.append((ny, nx))
        if area >= min_area:
            boxes.append((min_x, min_y, max_x + 1, max_y + 1))
    return boxes


def build_palms_and_coastal_flora(
    bk: rw.SourceKits,
    rk: rd66.RegionalKits,
    uv_by_tex: Dict[str, List[Tuple[str, np.ndarray, np.ndarray]]],
    orig_dir: Path,
    out_dir: Path,
) -> None:
    palm_tall_a = build_coastal_palm_sprite(rk, bk, flip_crown=False, lean_deg=5.0, tall_trunk=True)
    palm_tall_b = build_coastal_palm_sprite(rk, bk, flip_crown=True, lean_deg=-6.0, tall_trunk=True)
    palm_fan = build_coastal_palm_sprite(rk, bk, flip_crown=False, lean_deg=1.5, tall_trunk=False)

    # 1. 2 RGBA Coconut Palm Cutouts (512x512 RGBA, corner alpha === 0).
    for fn, sp, def_box in [
        ("T_HD_Yeshu006.png", palm_tall_a, (165, 88, 345, 438)),
        ("T_HD_Yeshu007.png", palm_tall_b, (205, 118, 385, 435)),
    ]:
        orig = Image.open(orig_dir / fn).convert("RGBA")
        bb = orig.getbbox() or def_box
        c = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
        rw.place_rgba_in_box(c, sp, bb, keep_aspect=False)
        c = zero_magenta_clamp(c)
        c.save(out_dir / fn)

    # 2. 7 RGB Palm Silhouettes (256x256 RGB).
    palm_bark = rw.calibrate_rgb(rk.tn_stilt_teak, brightness=0.86, contrast=1.14, saturation=0.72, tint=(0.98, 0.92, 0.84))
    rgb_palm_specs = [
        ("T_HD_Yeshu001.png", palm_tall_a, rk.canopy_banana, palm_bark, (32, 33, 32)),
        ("T_HD_Yeshu002.png", palm_tall_b, rk.canopy_banana, palm_bark, (32, 33, 32)),
        ("T_HD_Yeshu003.png", rw.tint_rgba_sprite(palm_tall_a, 0.94, 1.08, 0.96, (0.92, 1.02, 0.90)), rk.canopy_banana, palm_bark, (32, 33, 32)),
        ("T_HD_Yeshu004.png", rw.tint_rgba_sprite(palm_tall_b, 0.96, 1.06, 0.92), rk.canopy_banana, palm_bark, (32, 33, 32)),
        ("T_HD_Yeshu005.png", rw.tint_rgba_sprite(palm_tall_a, 1.02, 1.06, 0.98), rk.canopy_banana, palm_bark, (32, 33, 32)),
        ("T_HD_Zonglv001.png", palm_fan, rk.canopy_banyan, palm_bark, (32, 33, 32)),
        ("T_HD_Zonglv002.png", palm_fan.transpose(Image.Transpose.FLIP_LEFT_RIGHT), rk.canopy_banyan, palm_bark, (32, 33, 32)),
    ]
    for fn, sp, c_tile, b_tile, bg_col in rgb_palm_specs:
        rd66.build_rgb_silhouette_from_orig_or_uv(
            str(orig_dir / fn),
            str(out_dir / fn),
            uv_by_tex.get(fn, []),
            sp,
            c_tile,
            b_tile,
            bg_col,
        )
        im_fix = zero_magenta_clamp(Image.open(out_dir / fn))
        im_fix.save(out_dir / fn)

    # 3. 6 RGB Coastal Foliage & Flower Sheets (512x512 RGB).
    fl_grass, fl_foxtail, fl_yellow, fl_white, fl_fern, _fl_dead = bk.floras[:6]
    coastal_fronds = [
        rk.jungle_banana,
        rk.jungle_fern_mush,
        rw.tint_rgba_sprite(rk.jungle_banana, 0.96, 1.08, 0.94, (0.92, 1.04, 0.88)),
        fl_fern,
    ]
    coastal_florals = [
        fl_grass,
        fl_fern,
        fl_white,
        fl_yellow,
        rk.jungle_spider_lily,
        rk.jungle_fern_mush,
        fl_foxtail,
        rw.tint_rgba_sprite(fl_white, 0.98, 1.20, 1.15, (0.96, 0.90, 1.12)),
    ]

    for fn in [
        "T_HD_DSYezi001.png",
        "T_HD_DSYezi002.png",
        "T_HD_DSYezi003.png",
        "T_HD_Huacao001.png",
        "T_HD_Huacao002.png",
        "T_HD_Huacao003.png",
    ]:
        orig = Image.open(orig_dir / fn).convert("RGB")
        w, h = orig.size
        orig_arr = np.asarray(orig, dtype=np.int16)
        bg_px = np.median(
            np.vstack([orig_arr[0, :, :], orig_arr[-1, :, :], orig_arr[:, 0, :], orig_arr[:, -1, :]]),
            axis=0,
        )
        fg_orig = np.abs(orig_arr - bg_px).max(axis=2) > 16
        uv_prims = uv_by_tex.get(fn, [])
        if "DSYezi" in fn:
            active_mask = fg_orig
        else:
            uv_mask = rw.rasterize_uv_mask(uv_prims, w, h, dilate_px=2) if uv_prims else np.zeros((h, w), dtype=bool)
            active_mask = fg_orig | uv_mask

        base_tile = rw.tile_fill(rk.canopy_banana, w, h, 64, 64, flip_alt_x=True)
        canvas = base_tile.convert("RGBA")
        boxes = [b for b in find_sprite_bboxes(fg_orig, min_area=24) if (b[2] - b[0]) * (b[3] - b[1]) < int(w * h * 0.50)]
        pool = coastal_fronds if "DSYezi" in fn else coastal_florals
        for idx, box in enumerate(boxes):
            sp = pool[idx % len(pool)]
            if idx % 2 == 1:
                sp = sp.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            rw.place_rgba_in_box(canvas, sp, box, keep_aspect=False)

        for uidx, (gname, uvs, _tris) in enumerate(uv_prims):
            ux0 = max(0, int(math.floor(float(uvs[:, 0].min()) * w)))
            uy0 = max(0, int(math.floor(float(uvs[:, 1].min()) * h)))
            ux1 = min(w, int(math.ceil(float(uvs[:, 0].max()) * w)))
            uy1 = min(h, int(math.ceil(float(uvs[:, 1].max()) * h)))
            if ux1 - ux0 < 6 or uy1 - uy0 < 6:
                continue
            if (ux1 - ux0) * (uy1 - uy0) > int(w * h * 0.50):
                continue
            sp = pool[(uidx + len(gname)) % len(pool)]
            rw.place_rgba_in_box(canvas, sp, (ux0, uy0, ux1, uy1), keep_aspect=False)

        fg_rgb = np.asarray(canvas.convert("RGB"), dtype=np.uint8)
        bled = rw.dilate_rgb_bleed(fg_rgb, active_mask, iterations=4)
        outer = np.asarray(
            Image.fromarray(np.where(active_mask, 255, 0).astype(np.uint8), mode="L").filter(ImageFilter.MaxFilter(size=7))
        ) > 127
        bg_out = np.zeros_like(bled)
        bg_out[:, :] = (20, 24, 20)
        final = np.where(outer[:, :, None], bled, bg_out).astype(np.uint8)
        out_im = zero_magenta_clamp(Image.fromarray(final, mode="RGB"))
        out_im.save(out_dir / fn)


def audit_du_tien_dao(
    delta_files: Sequence[str],
    orig_dir: Path,
    out_dir: Path,
    protected_hashes_before: Dict[str, str],
) -> Dict[str, object]:
    rgba_cutouts = {"T_HD_Yeshu006.png", "T_HD_Yeshu007.png"}
    replaced = 0
    total_magenta = 0
    mode_errors: List[str] = []
    corner_errors: List[str] = []
    unchanged: List[str] = []

    for fn in delta_files:
        op = orig_dir / fn
        np_p = out_dir / fn
        if not np_p.exists() or not op.exists():
            unchanged.append(fn)
            continue
        im_o = Image.open(op)
        im_n = Image.open(np_p)
        if im_o.size != im_n.size or im_o.mode != im_n.mode:
            mode_errors.append(f"{fn}: {im_o.size} {im_o.mode} -> {im_n.size} {im_n.mode}")
        if sha256_file(op) != sha256_file(np_p):
            replaced += 1
        else:
            unchanged.append(fn)

        arr = np.asarray(im_n)
        vis = (arr[:, :, 3] > 0) if im_n.mode == "RGBA" else np.ones((im_n.height, im_n.width), dtype=bool)
        mag = int(np.sum(vis & (arr[:, :, 0] > 160) & (arr[:, :, 2] > 160) & (arr[:, :, 1] < 100)))
        total_magenta += mag
        if fn in rgba_cutouts and im_n.getpixel((0, 0))[3] != 0:
            corner_errors.append(f"{fn} corner={im_n.getpixel((0, 0))}")

    protected_hashes_after = snapshot_hashes(PUBLIC_POOL_TEX_DIR)
    protected_breaches = [
        fn for fn, h0 in protected_hashes_before.items() if protected_hashes_after.get(fn) != h0
    ]

    return {
        "total": len(delta_files),
        "replaced": replaced,
        "unchanged": unchanged,
        "total_magenta_pixels": total_magenta,
        "mode_errors": mode_errors,
        "corner_errors": corner_errors,
        "protected_count": len(protected_hashes_before),
        "protected_breaches": protected_breaches,
    }


def render_27_contact_sheet(delta_files: Sequence[str], orig_dir: Path, out_dir: Path, out_path: Path) -> None:
    cols = 3
    pair_w = 480
    thumb = 216
    row_h = thumb + 34
    rows = (len(delta_files) + cols - 1) // cols
    cv = Image.new("RGB", (cols * pair_w + 24, rows * row_h + 52), (20, 22, 26))
    draw = ImageDraw.Draw(cv)
    draw.text((16, 14), f"DU TIEN DAO 27/27 DELTA TEXTURE RESKIN -- BEFORE (LEFT) vs AFTER (RIGHT)", fill=(246, 225, 152))

    def prep(path: Path) -> Image.Image:
        im = Image.open(path)
        bg = Image.new("RGB", (thumb, thumb), (46, 48, 56))
        if im.mode == "RGBA":
            bd = ImageDraw.Draw(bg)
            for yy in range(0, thumb, 16):
                for xx in range(0, thumb, 16):
                    if ((xx // 16) + (yy // 16)) % 2 == 0:
                        bd.rectangle([xx, yy, xx + 15, yy + 15], fill=(74, 76, 86))
            r_im = im.resize((thumb, thumb), Image.Resampling.LANCZOS)
            bg.paste(r_im, (0, 0), r_im.split()[3])
            return bg
        return im.convert("RGB").resize((thumb, thumb), Image.Resampling.LANCZOS)

    for idx, fn in enumerate(delta_files):
        r, c = divmod(idx, cols)
        x0 = 12 + c * pair_w
        y0 = 44 + r * row_h
        draw.text((x0 + 4, y0 + 2), f"{idx + 1:02d}. {fn[:-4]}", fill=(225, 232, 240))
        cv.paste(prep(orig_dir / fn), (x0 + 4, y0 + 20))
        cv.paste(prep(out_dir / fn), (x0 + 14 + thumb, y0 + 20))
        draw.rectangle([x0 + 4, y0 + 20, x0 + 4 + thumb - 1, y0 + 20 + thumb - 1], outline=(170, 68, 68))
        draw.rectangle([x0 + 14 + thumb, y0 + 20, x0 + 14 + thumb * 2 - 1, y0 + 20 + thumb - 1], outline=(68, 185, 112))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    cv.save(out_path)


def main() -> None:
    parser = argparse.ArgumentParser(description="UV-locked HD-2D reskin for 27 Du Tien Dao delta textures.")
    parser.add_argument("--stage-dir", type=str, default=str(DEFAULT_STAGE_DIR))
    parser.add_argument("--kits-dir", type=str, default=str(DEFAULT_KITS_DIR))
    parser.add_argument("--contact-sheet", type=str, default="")
    args = parser.parse_args()

    stage_dir = Path(args.stage_dir).resolve()
    manifest_path = stage_dir / "delta_du_tien_dao_manifest.json"
    orig_dir = stage_dir / "du_tien_dao_delta_orig_backup"
    out_dir = stage_dir / "proto_wutong" / "textures"
    meshes_dir = stage_dir / "proto_wutong" / "meshes"
    tmp_dir = stage_dir / "_tmp_base_build"

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    delta_files = sorted(manifest["textures"].keys())
    assert len(delta_files) == 27, f"Expected 27 delta files in manifest, got {len(delta_files)}"

    protected_before = snapshot_hashes(PUBLIC_POOL_TEX_DIR)
    assert len(protected_before) == 100

    rk = rd66.RegionalKits(str(Path(args.kits_dir)))
    bk = rk.base
    uv_by_tex = rw.load_glb_uvs_by_texture(str(meshes_dir))

    build_cottage_atlas_jiangnan003(bk, rk, out_dir, tmp_dir)
    build_pier_prop_atlases(bk, rk, out_dir, tmp_dir)
    build_stele_stone_and_props(bk, rk, uv_by_tex, orig_dir, out_dir)
    build_island_cliffs(bk, orig_dir, out_dir)
    build_palms_and_coastal_flora(bk, rk, uv_by_tex, orig_dir, out_dir)

    if tmp_dir.exists():
        shutil.rmtree(tmp_dir)

    audit = audit_du_tien_dao(delta_files, orig_dir, out_dir, protected_before)
    print(json.dumps(audit, indent=2))
    assert audit["replaced"] == 27, f"Expected 27 replaced textures, got {audit['replaced']} (unchanged={audit['unchanged']})"
    assert audit["total_magenta_pixels"] == 0, f"Detected {audit['total_magenta_pixels']} magenta pixels!"
    assert not audit["mode_errors"], f"Mode/size mismatches: {audit['mode_errors']}"
    assert not audit["corner_errors"], f"Corner alpha errors: {audit['corner_errors']}"
    assert not audit["protected_breaches"], f"Protected public textures modified: {audit['protected_breaches']}"

    if args.contact_sheet:
        render_27_contact_sheet(delta_files, orig_dir, out_dir, Path(args.contact_sheet))
        print(f"[SHEET] Wrote {args.contact_sheet}")


if __name__ == "__main__":
    main()
