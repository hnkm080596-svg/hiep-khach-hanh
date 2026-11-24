#!/usr/bin/env python3
"""
UV-Locked 100% Original HD-2D Pixel-Art Reskin Pipeline for All 66 Multi-Zone Delta Textures.

Reskins ONLY the 66 delta textures listed in scratch/delta_textures_manifest.json across all
10 remaining HKH zones (gia_hung, road_giang_nam, thieu_lam, vo_dang, cai_bang, lac_duong,
road_tay_nam, dao_hoa_dao, hac_thuy, ngu_doc) while keeping all 34 already-approved
proto_wutong textures 100% untouched byte-for-byte.
"""

from __future__ import annotations

import argparse
import glob
import hashlib
import json
import math
import os
import sys
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

# Import proven pixel-art compositors and chroma-key engine from Thanh Phong Thon pipeline
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import reskin_wutong_textures as base_rk


DEFAULT_REPO_ROOT = os.environ.get("CLOUD_REPO_ROOT", r"e:\HiepKhachHanh")
DEFAULT_KITS_DIR = os.environ.get(
    "WUTONG_RESKIN_KITS_DIR",
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872",
)
DEFAULT_DELTA_ORIG_DIR = os.path.join(DEFAULT_KITS_DIR, "scratch", "proto_delta_orig_backup")
DEFAULT_MANIFEST = os.path.join(DEFAULT_KITS_DIR, "scratch", "delta_textures_manifest.json")
DEFAULT_OUT_DIR = os.path.join(DEFAULT_REPO_ROOT, "public", "assets", "ws3d", "proto_wutong", "textures")
DEFAULT_MESHES_DIR = os.path.join(DEFAULT_REPO_ROOT, "public", "assets", "ws3d", "proto_wutong", "meshes")
DEFAULT_SLOT_REGISTRY = os.path.join(DEFAULT_REPO_ROOT, "public", "assets", "ws3d", "proto_wutong", "slot_registry.json")

REGIONAL_KIT_FILES = {
    "monastery": "song_monastery_city_trim_sheet_1795496341971.jpg",
    "wuxia_arch": "wuxia_architectural_trim_sheet_1795496341532.jpg",
    "tay_nam": "tay_nam_biome_trim_sheet_3x2_1795496373715.jpg",
}

# 10 tiny 64x64 ground/stone tiles upgraded cleanly to 128x128 for 4x sharper HD-2D terrain detail
UPGRADED_128_DELTA = {
    "T_DiBiao_JN.png",
    "T_DiBiao_JN2.png",
    "T_DiBiao_NJ1.png",
    "T_NJ_cao001.png",
    "T_NJ_lu001.png",
    "T_NJ_shan001.png",
    "T_Jzc_ground001.png",
    "T_Jzc_ground003.png",
    "T_Tsc_ground001.png",
    "T_Tsc_ground002.png",
}


class RegionalKits:
    """Loads all 5 base Jiangnan kits plus the 3 new regional HD-2D kits with divider-free crops."""

    def __init__(self, kits_dir: str) -> None:
        self.base = base_rk.SourceKits(kits_dir)
        self.mon = Image.open(os.path.join(kits_dir, REGIONAL_KIT_FILES["monastery"])).convert("RGB")
        self.wax = Image.open(os.path.join(kits_dir, REGIONAL_KIT_FILES["wuxia_arch"])).convert("RGB")
        self.tn = Image.open(os.path.join(kits_dir, REGIONAL_KIT_FILES["tay_nam"])).convert("RGB")

        # 1. Song Monastery & Grand City (1024x1024, 3x2 grid)
        self.mon_roof_ridge = base_rk.crop_panel(self.mon, (6, 4, 334, 40))
        self.mon_roof_gold = base_rk.crop_panel(self.mon, (6, 40, 334, 496))
        self.mon_wall_red = base_rk.crop_panel(self.mon, (382, 118, 628, 430))
        self.mon_wall_red_full = base_rk.crop_panel(self.mon, (346, 6, 674, 498))
        self.mon_gate_red = base_rk.crop_panel(self.mon, (688, 8, 1016, 498))
        self.mon_flagstone = base_rk.crop_panel(self.mon, (6, 514, 334, 888))
        self.mon_lotus_trim = base_rk.crop_panel(self.mon, (6, 892, 334, 1016))
        self.mon_granite = base_rk.crop_panel(self.mon, (346, 514, 674, 1016))
        self.mon_lattice = base_rk.crop_panel(self.mon, (688, 514, 1016, 756))
        self.mon_steps = base_rk.crop_panel(self.mon, (688, 760, 1016, 1016))

        # 2. Wudang, GaiBang & Towns (1024x1024, 3x2 grid, dividers 338..344, 679..685, 510..513)
        self.wudang_roof = base_rk.crop_panel(self.wax, (6, 6, 336, 506))
        self.wudang_marble = base_rk.crop_panel(self.wax, (346, 6, 676, 190))
        self.wudang_cloud_trim = base_rk.crop_panel(self.wax, (346, 196, 676, 300))
        self.wudang_marble_bot = base_rk.crop_panel(self.wax, (346, 306, 676, 506))
        self.canal_quay = base_rk.crop_panel(self.wax, (686, 6, 1016, 252))
        self.canal_cobble = base_rk.crop_panel(self.wax, (686, 260, 1016, 506))
        self.gaibang_earth = base_rk.crop_panel(self.wax, (6, 516, 336, 650))
        self.gaibang_cedar = base_rk.crop_panel(self.wax, (6, 668, 336, 836))
        self.gaibang_shingles = base_rk.crop_panel(self.wax, (6, 846, 336, 1016))
        self.hacthuy_door = base_rk.crop_panel(self.wax, (420, 588, 602, 818))
        self.hacthuy_facade = base_rk.crop_panel(self.wax, (346, 516, 676, 824))
        self.hacthuy_shutters = base_rk.crop_panel(self.wax, (346, 838, 676, 1016))
        self.hemp_canopy = base_rk.crop_panel(self.wax, (686, 516, 1016, 838))
        self.jade_pavers = base_rk.crop_panel(self.wax, (686, 844, 1016, 1016))

        # 3. Southwest Jungle & Five-Venom Sect (1024x1024, 3x2 grid)
        self.tn_fern_ground = base_rk.crop_panel(self.tn, (4, 4, 336, 506))
        self.tn_mud_trail = base_rk.crop_panel(self.tn, (344, 4, 678, 506))
        self.tn_cliff_violet = base_rk.crop_panel(self.tn, (686, 4, 1020, 506))
        self.tn_stilt_teak = base_rk.crop_panel(self.tn, (4, 516, 336, 1018))
        self.tn_tribal_trim = base_rk.crop_panel(self.tn, (4, 588, 336, 628))
        self.tn_bamboo_wall = base_rk.crop_panel(self.tn, (170, 636, 334, 868))
        self.tn_teak_planks = base_rk.crop_panel(self.tn, (4, 636, 146, 892))
        self.tn_bark_roof = base_rk.crop_panel(self.tn, (344, 516, 678, 862))
        self.tn_bamboo_rail = base_rk.crop_panel(self.tn, (344, 868, 678, 1018))

        # Extract 4 chroma-keyed Southwest jungle flora sprites from BR quadrant [686..1024, 514..1024]
        br = base_rk.crop_panel(self.tn, (686, 514, 1024, 1024))
        bw, bh = br.size
        mx, my = bw // 2, bh // 2
        self.jungle_banyan = base_rk.extract_magenta_sprite(br.crop((0, 0, mx + 6, my + 8)), False)
        self.jungle_banana = base_rk.extract_magenta_sprite(br.crop((mx - 4, 0, bw, my + 8)), False)
        self.jungle_spider_lily = base_rk.extract_magenta_sprite(br.crop((0, my - 6, mx + 6, bh)), True)
        self.jungle_fern_mush = base_rk.extract_magenta_sprite(br.crop((mx - 4, my - 6, bw, bh)), False)

        # Reusable opaque jungle canopy & bark tiles
        self.canopy_banyan = self.base._extract_canopy_tile(self.jungle_banyan, (0.12, 0.08, 0.88, 0.48))
        self.canopy_banana = self.base._extract_canopy_tile(self.jungle_banana, (0.14, 0.14, 0.86, 0.68))
        self.canopy_maple = base_rk.calibrate_rgb(
            self.base.canopy_oak, brightness=0.98, contrast=1.14, saturation=1.35, tint=(1.38, 0.68, 0.42)
        )
        self.canopy_ginkgo = base_rk.calibrate_rgb(
            self.base.canopy_oak, brightness=1.04, contrast=1.12, saturation=1.28, tint=(1.32, 0.94, 0.36)
        )
        self.canopy_plum = base_rk.calibrate_rgb(
            self.base.canopy_peach, brightness=0.90, contrast=1.14, saturation=1.28, tint=(1.22, 0.62, 0.66)
        )
        self.tall_conifer = base_rk.build_tall_conifer_sprite(self.base.tree_pine)


# ---------------------------------------------------------------------------
# Helpers for Architectural Scrolls, Tribal Totems & Silk Banners
# ---------------------------------------------------------------------------
def paint_song_ink_scroll(canvas: Image.Image, box: Tuple[int, int, int, int], seed: int = 91) -> None:
    """Paint an original Song-dynasty misty mountain & lotus hanging scroll (zero WS calligraphy)."""
    x0, y0, x1, y1 = box
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xn, yn = xx / max(1, w), yy / max(1, h)

    # Warm aged xuan-paper parchment base
    arr = np.zeros((h, w, 3), dtype=np.float32)
    arr[:, :] = (168.0, 152.0, 122.0)
    arr += rng.normal(0.0, 4.0, size=(h, w, 1))

    # Ink-wash mountain silhouette layers
    r1 = 0.42 + 0.10 * np.sin(xn * 5.2 + 0.5)
    r2 = 0.66 + 0.08 * np.cos(xn * 6.8 - 0.8)
    m1 = np.clip((yn - r1) * 9.0, 0.0, 1.0)[:, :, None]
    m2 = np.clip((yn - r2) * 10.0, 0.0, 1.0)[:, :, None]
    ink1 = np.array([112.0, 106.0, 92.0])[None, None, :]
    ink2 = np.array([68.0, 62.0, 52.0])[None, None, :]
    arr = arr * (1.0 - 0.55 * m1) + ink1 * (0.55 * m1)
    arr = arr * (1.0 - 0.72 * m2) + ink2 * (0.72 * m2)

    patch = Image.fromarray(np.clip(arr, 24, 210).astype(np.uint8), mode="RGB")
    d = ImageDraw.Draw(patch)
    # Silk brocade top/bottom scroll rollers & thin dark border
    d.rectangle([0, 0, w - 1, h - 1], outline=(48, 36, 26), width=2)
    if h >= 32:
        d.rectangle([2, 2, w - 3, min(12, h // 8)], fill=(84, 58, 38))
        d.rectangle([2, max(h - 13, h - h // 8), w - 3, h - 3], fill=(84, 58, 38))
    # Tiny vermilion seal stamp in corner
    if w >= 40 and h >= 40:
        d.rectangle([w - 14, int(h * 0.22), w - 6, int(h * 0.22) + 8], fill=(148, 42, 34))
    canvas.paste(patch, (x0, y0))


def paint_tribal_totem_panel(
    canvas: Image.Image,
    box: Tuple[int, int, int, int],
    base_col: Tuple[int, int, int] = (78, 66, 46),
    hi_col: Tuple[int, int, int] = (142, 120, 74),
    seed: int = 33,
) -> None:
    """Paint an original carved Miao geometric bronze/stone spiral medallion (zero WS pixels)."""
    x0, y0, x1, y1 = box
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    rng = np.random.default_rng(seed)
    arr = np.zeros((h, w, 3), dtype=np.float32)
    arr[:, :] = base_col
    arr += rng.normal(0.0, 5.5, size=(h, w, 1))
    patch = Image.fromarray(np.clip(arr, 18, 200).astype(np.uint8), mode="RGB")
    d = ImageDraw.Draw(patch)
    dark = (max(12, base_col[0] - 36), max(12, base_col[1] - 32), max(12, base_col[2] - 24))
    d.rectangle([0, 0, w - 1, h - 1], outline=dark, width=3)
    d.rectangle([6, 6, w - 7, h - 7], outline=hi_col, width=2)
    cx, cy = w // 2, h // 2
    rad = max(8, min(w, h) // 2 - 14)
    for frac in (1.0, 0.72, 0.44, 0.22):
        r = max(3, int(rad * frac))
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=hi_col if frac > 0.3 else dark, width=2)
    # 8 radiating tribal spokes
    for k in range(8):
        ang = k * math.pi / 4.0
        px = cx + int(math.cos(ang) * rad)
        py = cy + int(math.sin(ang) * rad)
        d.line([(cx, cy), (px, py)], fill=dark, width=2)
        d.line([(cx + 1, cy), (px + 1, py)], fill=hi_col, width=1)
    canvas.paste(patch, (x0, y0))


def paint_miao_violet_banner(canvas: Image.Image, box: Tuple[int, int, int, int], trim_patch: Image.Image) -> None:
    """Paint an original Five-Venom / Ngu Doc deep indigo-violet ceremonial silk banner w/ silver trim."""
    x0, y0, x1, y1 = box
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    rng = np.random.default_rng(909)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    # Rich subtle vertical silk fold shading in deep plum-indigo
    fold = 0.84 + 0.16 * np.sin(xx * 0.14)
    grad = 0.86 + 0.14 * (1.0 - yy / max(1, h))
    base = np.array([76.0, 48.0, 102.0])[None, None, :]
    arr = base * (fold * grad)[:, :, None] + rng.normal(0.0, 3.0, size=(h, w, 1))
    patch = Image.fromarray(np.clip(arr, 20, 165).astype(np.uint8), mode="RGB")
    # Silver-indigo tribal border bands top & bottom
    th = max(12, min(28, h // 12))
    base_rk.paste_fit(patch, trim_patch, (0, 6, w, 6 + th))
    base_rk.paste_fit(patch, trim_patch, (0, h - 6 - th, w, h - 6))
    d = ImageDraw.Draw(patch)
    d.rectangle([2, 2, w - 3, h - 3], outline=(146, 138, 174), width=2)
    # Centered silver geometric lotus-diamond crest
    cx, cy = w // 2, h // 2
    r = max(16, min(w, h) // 3)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(168, 160, 198), width=3)
    d.polygon([(cx, cy - r + 8), (cx + r - 8, cy), (cx, cy + r - 8), (cx - r + 8, cy)], outline=(186, 176, 214), width=2)
    d.ellipse([cx - r // 3, cy - r // 3, cx + r // 3, cy + r // 3], outline=(156, 148, 188), width=2)
    canvas.paste(patch, (x0, y0))


# ---------------------------------------------------------------------------
# Group 1: ALL 6 Architecture Atlases (2048x2048 RGB)
# ---------------------------------------------------------------------------
def build_t_shaolin001(rk: RegionalKits, out_dir: str) -> None:
    cv = Image.new("RGB", (2048, 2048), (34, 28, 24))
    draw = ImageDraw.Draw(cv)

    roof_gold = base_rk.calibrate_rgb(rk.mon_roof_gold, brightness=0.92, contrast=1.08, saturation=0.92)
    roof_slate = base_rk.calibrate_rgb(rk.base.roof_barrel, brightness=0.94, contrast=1.08)
    roof_ridge = base_rk.calibrate_rgb(rk.mon_roof_ridge, brightness=0.92, contrast=1.08)
    wall_red = base_rk.calibrate_rgb(rk.mon_wall_red, brightness=0.88, contrast=1.06, saturation=0.92)
    gate_red = base_rk.calibrate_rgb(rk.mon_gate_red, brightness=0.94, contrast=1.08)
    flagstone = base_rk.calibrate_rgb(rk.mon_flagstone, brightness=0.88, contrast=1.06, saturation=0.88)
    lotus = base_rk.calibrate_rgb(rk.mon_lotus_trim, brightness=0.90, contrast=1.08)
    granite = base_rk.calibrate_rgb(rk.mon_granite, brightness=0.90, contrast=1.08)
    lattice = base_rk.calibrate_rgb(rk.mon_lattice, brightness=0.88, contrast=1.08)
    steps = base_rk.calibrate_rgb(rk.mon_steps, brightness=0.90, contrast=1.08)
    wood_dark = base_rk.calibrate_rgb(rk.base.wood_planks_dark, brightness=0.88, contrast=1.10)
    plaster = base_rk.calibrate_rgb(rk.base.plaster_inner, brightness=0.76, contrast=1.05, saturation=0.78)

    # Top row [0..2048, 0..512]
    # Col 0 [0..512]: vermilion upper wall + lotus stone frieze + crimson beam + green-bronze & gold barrel tiles
    base_rk.paste_tiled(cv, wall_red, (0, 0, 512, 108), 256, 108)
    base_rk.paste_tiled(cv, lotus, (0, 108, 512, 188), 256, 80)
    base_rk.paste_tiled(cv, wood_dark, (0, 188, 512, 240), 128, 52)
    base_rk.paste_tiled(cv, wall_red, (0, 240, 512, 292), 256, 52)
    base_rk.paste_tiled(cv, roof_slate, (0, 292, 512, 480), 256, 188)

    # Col 1 [512..1024]: vermilion temple wall + granite plinth + slate-gold roof
    base_rk.paste_tiled(cv, wall_red, (512, 0, 1024, 212), 256, 212)
    base_rk.paste_tiled(cv, granite, (512, 212, 1024, 344), 256, 132)
    base_rk.paste_tiled(cv, roof_slate, (512, 344, 1024, 480), 256, 136)

    # Col 2 [1024..1536]: granite fortress blocks + sandstone courtyard blocks
    base_rk.paste_tiled(cv, granite, (1024, 0, 1536, 232), 256, 116)
    base_rk.paste_tiled(cv, roof_ridge, (1024, 232, 1536, 272), 256, 40)
    base_rk.paste_tiled(cv, flagstone, (1024, 272, 1536, 480), 256, 208)

    # Col 3 [1536..2048]: glazed gold/indigo cornice + vermilion brick wall + pale stone plinth
    base_rk.paste_tiled(cv, granite, (1536, 0, 2048, 104), 256, 104)
    base_rk.paste_tiled(cv, roof_ridge, (1536, 104, 2048, 160), 256, 56)
    base_rk.paste_tiled(cv, wall_red, (1536, 160, 2048, 392), 256, 232)
    base_rk.paste_tiled(cv, flagstone, (1536, 392, 2048, 480), 256, 88)

    # Row 2 [0..1024, 480..1024]: painted temple mural wall + dark wood cornice + roof + mossy granite courtyard
    paint_song_ink_scroll(cv, (0, 480, 512, 668), seed=401)
    base_rk.paste_tiled(cv, wall_red, (0, 668, 512, 744), 256, 76)
    base_rk.paste_tiled(cv, roof_gold, (0, 744, 512, 980), 256, 236)
    base_rk.paste_tiled(cv, granite, (512, 480, 1024, 1024), 256, 256)

    # Fill unused right/middle area with clean Shaolin granite/roof/plaster so 0 WS pixels exist
    base_rk.paste_tiled(cv, granite, (1024, 480, 2048, 1536), 256, 256)
    base_rk.paste_tiled(cv, flagstone, (0, 1024, 1024, 1536), 256, 256)
    base_rk.paste_tiled(cv, steps, (1024, 1536, 2048, 2048), 256, 256)

    # Bottom-left detail block [0..960, 1520..2048]: Shaolin doors, windows, crests, plaques, scroll
    draw.rectangle([0, 1520, 960, 2048], fill=(30, 24, 20))
    # Carved round emblem crests replacing Fo / Chan [0..74, 1600..1727]
    base_rk.draw_wuxia_plaque(cv, (0, 1600, 74, 1664), "THIEN", bg_color=(142, 134, 118), border_color=(72, 64, 54), text_color=(48, 40, 32), stone_mode=True)
    base_rk.draw_wuxia_plaque(cv, (0, 1664, 74, 1728), "PHAP", bg_color=(136, 128, 114), border_color=(72, 64, 54), text_color=(48, 40, 32), stone_mode=True)
    # Stone dragon/lotus ornament [0..300, 1534..1600]
    base_rk.paste_tiled(cv, lotus, (0, 1534, 300, 1600), 150, 66)
    # Heavy crimson studded temple gate + dark monastery lattice windows [76..300, 1600..2048]
    base_rk.paste_fit(cv, gate_red, (76, 1600, 196, 1840))
    base_rk.paste_fit(cv, lattice, (198, 1600, 300, 1768))
    base_rk.paste_fit(cv, gate_red, (4, 1732, 74, 1996))
    base_rk.paste_fit(cv, wood_dark, (76, 1844, 210, 2048))
    # Granite masonry block [304..508, 1536..1786]
    base_rk.paste_tiled(cv, granite, (304, 1536, 508, 1786), 102, 125)

    # Replace ALL 11 Shaolin Chinese temple plaques [216..512, 1790..2048]!
    plaques = [
        ((286, 1790, 386, 1838), "THIEN"),
        ((388, 1790, 508, 1838), "THIEU LAM"),
        ((286, 1840, 386, 1888), "BO DE"),
        ((388, 1840, 508, 1888), "DAI HUNG"),
        ((216, 1890, 314, 1938), "GIOI LUAT"),
        ((316, 1890, 412, 1938), "CO LAU"),
        ((414, 1890, 508, 1938), "CHUNG LAU"),
        ((316, 1940, 412, 1988), "LA HAN"),
        ((414, 1940, 508, 1988), "TANG KINH"),
        ((316, 1990, 412, 2044), "PHUONG"),
        ((414, 1990, 508, 2044), "TUNG KINH"),
    ]
    for pbox, plabel in plaques:
        base_rk.draw_wuxia_plaque(cv, pbox, plabel, bg_color=(42, 24, 18), border_color=(204, 158, 62), text_color=(232, 186, 76))

    # Original misty mountain & lotus scroll replacing Buddhist painting & calligraphy [530..844, 1536..1960]
    paint_song_ink_scroll(cv, (530, 1536, 686, 1760), seed=409)
    paint_song_ink_scroll(cv, (688, 1536, 840, 1836), seed=411)
    base_rk.paste_fit(cv, wall_red, (530, 1764, 686, 1980))

    cv.save(os.path.join(out_dir, "T_shaolin001.png"))


def build_t_gaibang001(rk: RegionalKits, out_dir: str) -> None:
    cv = Image.new("RGB", (2048, 2048), (38, 33, 28))

    earth = base_rk.calibrate_rgb(rk.gaibang_earth, brightness=0.88, contrast=1.08, saturation=0.88)
    cedar = base_rk.calibrate_rgb(rk.gaibang_cedar, brightness=0.90, contrast=1.10)
    shingles = base_rk.calibrate_rgb(rk.gaibang_shingles, brightness=0.92, contrast=1.10)
    hemp = base_rk.calibrate_rgb(rk.hemp_canopy, brightness=0.88, contrast=1.08)
    thatch = base_rk.calibrate_rgb(rk.base.thatch_reed, brightness=0.86, contrast=1.10, saturation=0.90)
    plaster = base_rk.calibrate_rgb(rk.base.plaster_inner, brightness=0.72, contrast=1.06, saturation=0.72)
    stone = base_rk.calibrate_rgb(rk.base.stone_plinth, brightness=0.88, contrast=1.08)
    wood_dark = base_rk.calibrate_rgb(rk.base.wood_planks_dark, brightness=0.86, contrast=1.10)
    floor_h = base_rk.calibrate_rgb(rk.gaibang_cedar.rotate(90, expand=True), brightness=0.84, contrast=1.10)

    # Top row [0..2048, 0..1024]
    base_rk.paste_tiled(cv, stone, (0, 0, 512, 240), 256, 120)
    base_rk.paste_tiled(cv, wood_dark, (0, 240, 512, 310), 128, 70)
    base_rk.paste_tiled(cv, shingles, (0, 310, 512, 496), 256, 186)
    base_rk.paste_tiled(cv, thatch, (0, 496, 512, 1024), 256, 264, flip_alt_x=True)

    base_rk.paste_tiled(cv, thatch, (512, 0, 1024, 240), 256, 240, flip_alt_x=True)
    base_rk.paste_tiled(cv, wood_dark, (512, 240, 1024, 304), 128, 64)
    base_rk.paste_tiled(cv, cedar, (512, 304, 1024, 412), 256, 108)
    base_rk.paste_tiled(cv, base_rk.apply_plaster_eave_weathering(plaster), (512, 412, 1024, 680), 256, 268)

    base_rk.paste_tiled(cv, hemp, (1024, 0, 1536, 512), 256, 256)
    base_rk.paste_tiled(cv, cedar, (1536, 0, 2048, 512), 256, 256)

    # Fill mid/right unused area cleanly
    base_rk.paste_tiled(cv, earth, (1024, 512, 2048, 2048), 256, 256)
    base_rk.paste_tiled(cv, wood_dark, (0, 1024, 1024, 1480), 256, 256)

    # Bottom-left details [0..1024, 1480..2048]
    # Replace Tan Cheng Chinese plaque [0..160, 1480..1572] with Cai Bang plaque!
    base_rk.draw_wuxia_plaque(cv, (4, 1488, 156, 1566), "CAI BANG")
    # Dark weathered rustic shanty doors, windows & thatch trims [0..480, 1572..2048]
    base_rk.paint_cottage_door_leaf(cv, (152, 1654, 232, 1814), center_on_right=True, seed=501)
    base_rk.paint_rustic_lattice_window(cv, (8, 1576, 148, 1744), cols=3, rows=3, frame_px=4, seed=502)
    base_rk.paint_rustic_inn_door_panel(cv, (240, 1576, 306, 1720), seed=503)
    # Recessed dark window frames [240..308, 1724..1932]
    d = ImageDraw.Draw(cv)
    for wy in (1728, 1832):
        d.rectangle([242, wy, 306, wy + 92], fill=(24, 19, 16), outline=(74, 52, 36), width=5)
    base_rk.paste_tiled(cv, thatch, (316, 1576, 464, 1960), 148, 192)
    base_rk.paste_tiled(cv, stone, (316, 1960, 464, 2048), 148, 88)
    # Bottom-mid floorboards [512..1024, 1536..2048]
    base_rk.paste_tiled(cv, floor_h, (512, 1536, 1024, 2048), 256, 128)

    cv.save(os.path.join(out_dir, "T_gaibang001.png"))


def build_t_nanjiang001(rk: RegionalKits, out_dir: str) -> None:
    cv = Image.new("RGB", (2048, 2048), (32, 26, 22))

    bark_roof = base_rk.calibrate_rgb(rk.tn_bark_roof, brightness=0.90, contrast=1.10)
    teak = base_rk.calibrate_rgb(rk.tn_teak_planks, brightness=0.90, contrast=1.10)
    bamboo_w = base_rk.calibrate_rgb(rk.tn_bamboo_wall, brightness=0.90, contrast=1.08)
    bamboo_r = base_rk.calibrate_rgb(rk.tn_bamboo_rail, brightness=0.92, contrast=1.08)
    tribal = base_rk.calibrate_rgb(rk.tn_tribal_trim, brightness=0.96, contrast=1.10)
    thatch_warm = base_rk.calibrate_rgb(rk.base.thatch_reed, brightness=0.84, contrast=1.10, tint=(1.04, 0.90, 0.78))
    cliff_v = base_rk.calibrate_rgb(rk.tn_cliff_violet, brightness=0.86, contrast=1.10)
    moss = base_rk.calibrate_rgb(rk.tn_fern_ground, brightness=0.78, contrast=1.08, saturation=0.82)
    plaster = base_rk.calibrate_rgb(rk.base.plaster_inner, brightness=0.72, contrast=1.06, saturation=0.72)
    stone = base_rk.calibrate_rgb(rk.base.stone_plinth, brightness=0.86, contrast=1.08)

    # Top-left & mid-left [0..1024, 0..1024]
    base_rk.paste_tiled(cv, bark_roof, (0, 0, 512, 512), 256, 256)
    base_rk.paste_tiled(cv, thatch_warm, (0, 512, 512, 1024), 256, 256, flip_alt_x=True)

    base_rk.paste_tiled(cv, bark_roof, (512, 0, 1024, 240), 256, 240)
    base_rk.paste_tiled(cv, tribal, (512, 240, 1024, 288), 256, 48)
    base_rk.paste_tiled(cv, bamboo_w, (512, 288, 1024, 512), 170, 224)
    base_rk.paste_tiled(cv, bamboo_r, (512, 512, 1024, 1024), 256, 128)

    # Top-right [1024..2048, 0..1536]
    base_rk.paste_tiled(cv, thatch_warm, (1024, 0, 1536, 512), 256, 256)
    base_rk.paste_tiled(cv, bamboo_r, (1024, 512, 1536, 720), 256, 104)
    base_rk.paste_tiled(cv, teak, (1024, 720, 1536, 1040), 140, 160)
    base_rk.paste_tiled(cv, base_rk.apply_plaster_eave_weathering(plaster), (1024, 1040, 1536, 1340), 256, 150)

    base_rk.paste_tiled(cv, teak, (1536, 0, 2048, 512), 160, 256)
    base_rk.paste_tiled(cv, bamboo_w, (1536, 512, 2048, 920), 170, 204)
    base_rk.paste_tiled(cv, base_rk.calibrate_rgb(teak, tint=(1.12, 0.92, 0.84)), (1536, 920, 2048, 1536), 170, 204)

    # Bottom-left stilt details [0..768, 1024..2048]
    base_rk.paste_tiled(cv, bark_roof, (0, 1024, 512, 1240), 256, 216)
    base_rk.paste_tiled(cv, cliff_v, (0, 1240, 320, 1520), 160, 140)
    base_rk.paste_tiled(cv, bamboo_w, (320, 1240, 544, 1560), 112, 160)
    base_rk.paste_tiled(cv, moss, (320, 1560, 560, 1740), 120, 120)
    base_rk.paint_cottage_door_leaf(cv, (16, 1540, 156, 1740), center_on_right=True, seed=601)
    base_rk.paint_rustic_lattice_window(cv, (164, 1540, 312, 1700), cols=3, rows=3, frame_px=4, seed=602)
    # Clean Miao sect plaque replacing Wu Guan [180..316, 1708..1764]
    base_rk.draw_wuxia_plaque(cv, (176, 1706, 316, 1762), "SON TRAI", bg_color=(36, 26, 24), border_color=(168, 144, 86), text_color=(212, 184, 102))
    base_rk.paste_tiled(cv, bamboo_r, (560, 1536, 768, 1760), 104, 112)
    base_rk.paste_tiled(cv, stone, (0, 1768, 768, 2048), 256, 140)

    # Bottom-right floorboards & dark bark roof [768..2048, 1536..2048]
    teak_h = teak.rotate(90, expand=True)
    base_rk.paste_tiled(cv, teak_h, (768, 1536, 1536, 2048), 256, 128)
    base_rk.paste_tiled(cv, bark_roof, (1536, 1536, 2048, 2048), 256, 256)

    cv.save(os.path.join(out_dir, "T_nanjiang001.png"))


def build_t_wuxianjiao001(rk: RegionalKits, out_dir: str) -> None:
    cv = Image.new("RGB", (2048, 2048), (30, 24, 28))

    bark_roof = base_rk.calibrate_rgb(rk.tn_bark_roof, brightness=0.88, contrast=1.10)
    teak = base_rk.calibrate_rgb(rk.tn_teak_planks, brightness=0.88, contrast=1.10)
    bamboo_w = base_rk.calibrate_rgb(rk.tn_bamboo_wall, brightness=0.88, contrast=1.08)
    bamboo_r = base_rk.calibrate_rgb(rk.tn_bamboo_rail, brightness=0.90, contrast=1.08)
    tribal = base_rk.calibrate_rgb(rk.tn_tribal_trim, brightness=1.02, contrast=1.12)
    thatch_warm = base_rk.calibrate_rgb(rk.base.thatch_reed, brightness=0.86, contrast=1.10, tint=(1.04, 0.88, 0.76))
    cliff_v = base_rk.calibrate_rgb(rk.tn_cliff_violet, brightness=0.86, contrast=1.10)
    moss = base_rk.calibrate_rgb(rk.tn_fern_ground, brightness=0.78, contrast=1.08, saturation=0.82)
    stone = base_rk.calibrate_rgb(rk.mon_granite, brightness=0.84, contrast=1.10, tint=(0.98, 0.90, 0.94))

    # Top half [0..2048, 0..1024] - Miao stilt architecture
    base_rk.paste_tiled(cv, bark_roof, (0, 0, 512, 512), 256, 256)
    base_rk.paste_tiled(cv, teak, (0, 512, 512, 1024), 170, 256)

    base_rk.paste_tiled(cv, bark_roof, (512, 0, 1024, 240), 256, 240)
    base_rk.paste_tiled(cv, tribal, (512, 240, 1024, 300), 256, 60)
    base_rk.paste_tiled(cv, bamboo_w, (512, 300, 1024, 512), 170, 212)
    base_rk.paste_tiled(cv, bamboo_r, (512, 512, 1024, 1024), 256, 128)

    base_rk.paste_tiled(cv, thatch_warm, (1024, 0, 1536, 560), 256, 280)
    base_rk.paste_tiled(cv, tribal, (1024, 560, 1536, 624), 256, 64)
    base_rk.paste_tiled(cv, stone, (1024, 624, 1536, 760), 256, 136)
    base_rk.paste_tiled(cv, base_rk.calibrate_rgb(thatch_warm, brightness=0.95), (1024, 760, 1536, 1024), 256, 132)

    base_rk.paste_tiled(cv, teak, (1536, 0, 2048, 520), 170, 260)
    base_rk.paste_tiled(cv, tribal, (1536, 520, 2048, 584), 256, 64)
    base_rk.paste_tiled(cv, bamboo_w, (1536, 584, 2048, 1024), 170, 220)

    # Middle unused buffer [0..2048, 1024..1520]
    base_rk.paste_tiled(cv, cliff_v, (0, 1024, 2048, 1520), 256, 256)

    # Bottom ceremonial row [0..2048, 1520..2048]
    base_rk.paint_cottage_door_leaf(cv, (16, 1536, 148, 1680), center_on_right=True, seed=701)
    base_rk.paint_rustic_lattice_window(cv, (156, 1536, 268, 1680), cols=3, rows=3, frame_px=4, seed=702)
    base_rk.paste_tiled(cv, moss, (276, 1536, 540, 1690), 132, 154)
    # Replace Wu Shen Dian Chinese plaque [16..156, 1690..1762] with Ngu Doc plaque!
    base_rk.draw_wuxia_plaque(cv, (16, 1690, 156, 1762), "NGU DOC", bg_color=(42, 26, 52), border_color=(172, 160, 198), text_color=(220, 206, 238))
    base_rk.paste_tiled(cv, stone, (0, 1766, 592, 2048), 198, 141)

    # Carved stone pillar & tribal reliefs [596..1536, 1536..2048]
    base_rk.paste_tiled(cv, cliff_v, (596, 1536, 840, 1760), 122, 112)
    paint_tribal_totem_panel(cv, (596, 1764, 856, 2044), base_col=(82, 70, 48), hi_col=(154, 134, 82), seed=710)
    base_rk.paste_tiled(cv, tribal, (864, 1536, 1044, 1900), 180, 52)
    paint_tribal_totem_panel(cv, (1052, 1536, 1292, 1810), base_col=(74, 68, 52), hi_col=(142, 128, 86), seed=711)
    paint_tribal_totem_panel(cv, (1296, 1536, 1532, 1776), base_col=(68, 64, 48), hi_col=(136, 122, 78), seed=712)
    paint_tribal_totem_panel(cv, (1288, 1780, 1532, 2044), base_col=(78, 66, 46), hi_col=(148, 128, 78), seed=713)
    base_rk.paste_tiled(cv, moss, (1052, 1816, 1284, 2044), 116, 114)

    # Iconic Five-Venom / Ngu Doc purple-silver ceremonial silk banner [1536..1824, 1536..2048]!
    paint_miao_violet_banner(cv, (1536, 1536, 1824, 2048), tribal)
    base_rk.paste_tiled(cv, cliff_v, (1824, 1536, 2048, 2048), 224, 256)

    cv.save(os.path.join(out_dir, "T_wuxianjiao001.png"))


def build_t_minjian_001(rk: RegionalKits, out_dir: str) -> None:
    cv = Image.new("RGB", (2048, 2048), (36, 32, 28))
    d = ImageDraw.Draw(cv)

    marble = base_rk.calibrate_rgb(rk.wudang_marble, brightness=0.86, contrast=1.06)
    cloud = base_rk.calibrate_rgb(rk.wudang_cloud_trim, brightness=0.88, contrast=1.08)
    w_roof = base_rk.calibrate_rgb(rk.wudang_roof, brightness=0.92, contrast=1.08)
    quay = base_rk.calibrate_rgb(rk.canal_quay, brightness=0.90, contrast=1.08)
    cobble = base_rk.calibrate_rgb(rk.canal_cobble, brightness=0.90, contrast=1.08)
    wood_d = base_rk.calibrate_rgb(rk.base.wood_planks_dark, brightness=0.88, contrast=1.10)
    wood_l = base_rk.calibrate_rgb(rk.base.wood_planks_light, brightness=0.88, contrast=1.08)
    plaster = base_rk.calibrate_rgb(rk.base.plaster_inner, brightness=0.76, contrast=1.05, saturation=0.76)
    crimson = base_rk.calibrate_rgb(rk.base.cloth_crimson, brightness=0.94, saturation=0.90, tint=(1.08, 0.86, 0.96))
    steps = base_rk.calibrate_rgb(rk.mon_steps, brightness=0.88, contrast=1.08)

    # Top row [0..2048, 0..720]: marble walls, cloud relief replacing Wen Xin Jian Ge, dark beams, silk curtain, steps!
    base_rk.paste_tiled(cv, cobble, (0, 0, 512, 240), 256, 120)
    base_rk.paste_tiled(cv, w_roof, (0, 240, 512, 420), 256, 180)
    # Soft rose-burgundy pavilion drapery [40..512, 420..620]
    base_rk.paste_tiled(cv, crimson, (40, 420, 512, 620), 118, 200)

    base_rk.paste_tiled(cv, base_rk.apply_plaster_eave_weathering(plaster), (512, 0, 1536, 210), 256, 210)
    # Replace carved stone plaque Wen Xin Jian Ge [1024..1536, 210..312] with clean Taoist cloud-scroll marble!
    base_rk.paste_tiled(cv, wood_d, (512, 210, 1024, 420), 128, 210)
    base_rk.paste_tiled(cv, cloud, (1024, 210, 1536, 312), 256, 102)
    base_rk.paste_tiled(cv, marble, (1024, 312, 1536, 520), 256, 208)
    base_rk.paste_tiled(cv, base_rk.apply_plaster_eave_weathering(plaster), (512, 420, 1024, 620), 256, 200)
    base_rk.paste_tiled(cv, wood_l, (1024, 520, 1536, 620), 128, 100)

    # Top-right [1536..2048, 0..720]: carved medallion + stone steps (SM_mjsz_taijie001) + cedar planks (SM_mjsz_muban002)!
    paint_tribal_totem_panel(cv, (1536, 0, 1840, 240), base_col=(142, 138, 124), hi_col=(188, 182, 166), seed=801)
    base_rk.paste_tiled(cv, steps, (1840, 0, 2048, 260), 104, 130)
    base_rk.paste_tiled(cv, wood_l, (1536, 260, 2048, 520), 128, 130)
    base_rk.paste_tiled(cv, quay, (1536, 520, 2048, 720), 256, 200)

    # Middle/right fill [0..2048, 720..1480] + [600..2048, 1480..2048]
    base_rk.paste_tiled(cv, quay, (0, 720, 2048, 1480), 256, 256)
    base_rk.paste_tiled(cv, wood_d.rotate(90, expand=True), (600, 1480, 1536, 2048), 256, 128)
    base_rk.paste_tiled(cv, cobble, (1536, 1480, 2048, 2048), 256, 256)

    # Bottom-left town details [0..600, 1480..2048]: railings, stone arch, dark wood doors, clean HKH plaques!
    base_rk.paste_tiled(cv, marble, (0, 1480, 160, 1640), 80, 80)  # SM_mjsz_shizhuzi001 & weilan001
    base_rk.paste_tiled(cv, wood_l, (0, 1640, 160, 1740), 80, 100)  # SM_mjsz_muzhuzi001 & weilan002
    base_rk.paste_tiled(cv, quay, (130, 1536, 260, 1620), 65, 84)   # SM_mjsz_huapen001
    base_rk.paste_tiled(cv, marble, (130, 1620, 324, 1890), 97, 90)
    d.pieslice([160, 1638, 294, 1772], 180, 360, fill=(38, 32, 28), outline=(120, 116, 106), width=4)
    base_rk.paint_cottage_door_leaf(cv, (324, 1580, 520, 1730), center_on_right=True, seed=804)
    base_rk.paint_rustic_lattice_window(cv, (4, 1740, 128, 1920), cols=3, rows=4, frame_px=4, seed=805)

    # Replace ALL 5 Ming Jian / Mo Xie / Gan Jiang Chinese plaques [324..536, 1730..2010]!
    base_rk.draw_wuxia_plaque(cv, (382, 1732, 514, 1784), "GIA HUNG")
    base_rk.draw_wuxia_plaque(cv, (324, 1896, 428, 1948), "KIEM CAC")
    base_rk.draw_wuxia_plaque(cv, (430, 1896, 534, 1948), "VO QUAN")
    base_rk.draw_wuxia_plaque(cv, (324, 1952, 428, 2004), "THIEN CO")
    base_rk.draw_wuxia_plaque(cv, (430, 1952, 534, 2004), "KHACH")

    # Clean Song landscape scroll & silk cushion [0..320, 1890..2048]
    paint_song_ink_scroll(cv, (60, 1900, 192, 2044), seed=808)
    base_rk.paste_fit(cv, crimson, (196, 1936, 320, 2044))

    cv.save(os.path.join(out_dir, "T_minjian_001.png"))


def build_t_damoshuzhong001(rk: RegionalKits, out_dir: str) -> None:
    cv = Image.new("RGB", (2048, 2048), (44, 38, 30))
    d = ImageDraw.Draw(cv)

    earth = base_rk.calibrate_rgb(rk.gaibang_earth, brightness=0.90, contrast=1.08, saturation=0.86)
    hemp = base_rk.calibrate_rgb(rk.hemp_canopy, brightness=0.88, contrast=1.08)
    granite = base_rk.calibrate_rgb(rk.mon_granite, brightness=0.88, contrast=1.08, tint=(1.04, 0.98, 0.88))
    flagstone = base_rk.calibrate_rgb(rk.mon_flagstone, brightness=0.88, contrast=1.06)
    door_ht = base_rk.calibrate_rgb(rk.hacthuy_door, brightness=0.92, contrast=1.10)
    shutter_ht = base_rk.calibrate_rgb(rk.hacthuy_shutters, brightness=0.92, contrast=1.08)
    wood_d = base_rk.calibrate_rgb(rk.base.wood_planks_dark, brightness=0.88, contrast=1.10)
    crimson = base_rk.calibrate_rgb(rk.base.cloth_crimson, brightness=0.88, contrast=1.08)

    # Top-left border-town fort details [0..820, 0..640]
    base_rk.paste_tiled(cv, granite, (0, 0, 820, 256), 205, 128)
    # Arched iron-bound border gate [54..216, 26..176]
    d.pieslice([52, 24, 218, 190], 180, 360, fill=(44, 30, 22), outline=(108, 96, 78), width=5)
    base_rk.paste_fit(cv, door_ht, (68, 72, 202, 176))
    base_rk.paste_tiled(cv, flagstone, (0, 178, 216, 354), 108, 88)
    base_rk.paste_tiled(cv, earth, (256, 178, 520, 384), 264, 206)
    base_rk.paste_tiled(cv, shutter_ht, (0, 354, 256, 512), 128, 158)
    base_rk.paste_tiled(cv, wood_d, (520, 256, 820, 512), 150, 128)
    base_rk.paste_tiled(cv, hemp, (0, 512, 820, 640), 205, 128)

    # Replace ALL 6 Chinese border-town plaques (Cheng Jia Bao, Tian Shui, etc.)!
    for pbox, label in [
        ((256, 404, 364, 444), "HAC THUY"),
        ((256, 448, 364, 488), "BIEN QUAN"),
        ((256, 492, 364, 532), "TRAM"),
        ((368, 492, 464, 532), "VO QUAN"),
        ((516, 448, 624, 492), "QUAN PHU"),
        ((4, 492, 108, 536), "KHACH"),
    ]:
        base_rk.draw_wuxia_plaque(cv, pbox, label)

    # Main sandstone/rammed-earth/woven-mat grid across remaining canvas [820..2048, 0..1536] & bottom
    base_rk.paste_tiled(cv, wood_d, (820, 0, 2048, 512), 256, 256)
    base_rk.paste_tiled(cv, earth, (0, 640, 2048, 1536), 256, 256)
    base_rk.paste_tiled(cv, hemp, (512, 512, 1536, 1536), 256, 256)
    base_rk.paste_tiled(cv, flagstone, (1536, 512, 2048, 1536), 256, 256)
    base_rk.paste_tiled(cv, granite, (0, 1536, 384, 2048), 192, 256)
    base_rk.paste_tiled(cv, crimson, (384, 1536, 640, 2048), 128, 256)
    base_rk.paste_tiled(cv, earth, (640, 1536, 2048, 2048), 256, 256)

    cv.save(os.path.join(out_dir, "T_damoshuzhong001.png"))


# ---------------------------------------------------------------------------
# Group 2: ALL 20 Ground/Road/Wall-Side Delta Textures + T_Water_D + Cliffs (7)
# ---------------------------------------------------------------------------
def build_feathered_delta_road_128(
    orig_path: str,
    out_path: str,
    surface_128: Image.Image,
    rim_grass_128: Image.Image,
) -> None:
    """
    Build a 128x128 RGBA soft-feathered 4x4 bitmask autotile road overlay from any WS
    T_Road_Masked_* texture using our proven per-cell organic wavy 7-level alpha feathering!
    """
    orig = Image.open(orig_path).convert("RGBA")
    orig_a_64 = np.asarray(orig.split()[3].resize((64, 64), Image.Resampling.BILINEAR), dtype=np.uint8)
    surf_arr = np.asarray(surface_128.convert("RGB"), dtype=np.uint8)
    alpha_128, rim_blend = base_rk._build_feathered_autotile_mask_128(orig_a_64, surf_arr)
    grass_arr = np.asarray(rim_grass_128.convert("RGB"), dtype=np.float32)
    road_rgb = surf_arr.astype(np.float32) * (1.0 - rim_blend[:, :, None]) + grass_arr * rim_blend[:, :, None]
    out_rgba = np.dstack([np.clip(road_rgb, 0, 255).astype(np.uint8), alpha_128])
    Image.fromarray(out_rgba, mode="RGBA").save(out_path)


def build_seamless_tile_from_patch(
    patch: Image.Image,
    size: Tuple[int, int],
    brightness: float = 0.90,
    contrast: float = 1.08,
    saturation: float = 0.90,
    tint: Tuple[float, float, float] = (1.0, 1.0, 1.0),
) -> Image.Image:
    t = base_rk.make_seamless_tile(patch, size, blend_frac=0.24, sharpen=1.16)
    return base_rk.calibrate_rgb(t, brightness=brightness, contrast=contrast, saturation=saturation, tint=tint)


def build_cliff_side_256(
    rock_main: Image.Image,
    lip_top: Image.Image,
    timbers: Optional[Image.Image],
    lower_terrace: Image.Image,
    dark_bg: Tuple[int, int, int],
    out_path: str,
    rgba_mode: bool = False,
) -> None:
    """Compose a UV-locked 256x256 modular cliff/quay side texture for JHCliff_* / BP_Wall_*."""
    cv = Image.new("RGB", (256, 256), dark_bg)
    base_rk.paste_tiled(cv, rock_main, (0, 0, 192, 160), 96, 80, flip_alt_x=True)
    # Top grass/stone corner [192..256, 0..32]
    base_rk.paste_tiled(cv, lip_top, (192, 0, 256, 32), 32, 32)
    if timbers is not None:
        base_rk.paste_tiled(cv, timbers, (0, 128, 96, 256), 96, 32)
        base_rk.paste_tiled(cv, base_rk.calibrate_rgb(timbers, brightness=0.64), (96, 160, 224, 214), 64, 27)
        base_rk.paste_tiled(cv, lower_terrace, (96, 212, 256, 256), 48, 44)
        base_rk.paste_tiled(cv, base_rk.calibrate_rgb(rock_main, brightness=0.68), (192, 32, 256, 212), 64, 64)
    else:
        # Modular stone wall/quay layout (e.g. T_Jzc_ground004, T_Tsc_ground003, T_Cliff_Side_Cao4_NJ)
        base_rk.paste_tiled(cv, rock_main, (96, 128, 192, 164), 96, 36)
        base_rk.paste_tiled(cv, base_rk.calibrate_rgb(rock_main, brightness=0.72), (0, 196, 192, 220), 64, 24)

    # Organic overhanging moss/grass lip along Y=0..30 of main face [0..192]
    lip_img = base_rk.tile_fill(lip_top, 192, 32, 96, 32)
    lip_arr = np.asarray(lip_img, dtype=np.float32)
    base_arr = np.asarray(cv.crop((0, 0, 192, 32)), dtype=np.float32)
    yy = np.arange(32)[:, None]
    xx = np.arange(192)[None, :]
    wave = 14.0 + 4.5 * np.sin(xx * 0.29) + 2.5 * np.cos(xx * 0.63)
    a = np.clip((wave - yy) / 5.5, 0.0, 1.0)[:, :, None]
    comp = (lip_arr * a + base_arr * (1.0 - a)).astype(np.uint8)
    cv.paste(Image.fromarray(comp, mode="RGB"), (0, 0))

    if rgba_mode:
        rgba = cv.convert("RGBA")
        rgba.putalpha(Image.new("L", (256, 256), 255))
        rgba.save(out_path)
    else:
        cv.save(out_path)


def build_ground_cliff_and_water(rk: RegionalKits, orig_dir: str, out_dir: str) -> None:
    # 1. Seamless 128x128 Biome Grass / Ground / Stone Tiles
    g_jn = build_seamless_tile_from_patch(rk.base.grass_meadow, (128, 128), 0.88, 1.08, 0.92, (0.90, 1.04, 0.88))
    g_jn.save(os.path.join(out_dir, "T_DiBiao_JN.png"))

    g_jn2 = build_seamless_tile_from_patch(rk.base.grass_meadow.rotate(90), (128, 128), 0.90, 1.06, 0.84, (1.04, 0.98, 0.82))
    g_jn2.save(os.path.join(out_dir, "T_DiBiao_JN2.png"))

    g_nj1 = build_seamless_tile_from_patch(rk.base.dirt_road, (128, 128), 0.86, 1.12, 0.68, (1.02, 0.96, 0.84))
    g_nj1.save(os.path.join(out_dir, "T_DiBiao_NJ1.png"))

    g_nj_cao = build_seamless_tile_from_patch(rk.tn_fern_ground, (128, 128), 0.78, 1.08, 0.74, (0.88, 0.98, 0.84))
    g_nj_cao.save(os.path.join(out_dir, "T_NJ_cao001.png"))

    g_nj_lu = build_seamless_tile_from_patch(rk.tn_mud_trail, (128, 128), 0.86, 1.10, 0.82, (0.98, 0.94, 0.88))
    g_nj_lu.save(os.path.join(out_dir, "T_NJ_lu001.png"))

    g_nj_shan = build_seamless_tile_from_patch(rk.tn_cliff_violet, (128, 128), 0.86, 1.10, 0.76, (0.94, 0.96, 1.00))
    g_nj_shan.save(os.path.join(out_dir, "T_NJ_shan001.png"))

    # City & town ground slabs (128x128 preserving RGBA/RGB mode)
    jzc1_rgb = build_seamless_tile_from_patch(rk.mon_granite, (128, 128), 0.84, 1.08, 0.80)
    jzc1_rgba = jzc1_rgb.convert("RGBA")
    jzc1_rgba.putalpha(Image.new("L", (128, 128), 255))
    jzc1_rgba.save(os.path.join(out_dir, "T_Jzc_ground001.png"))

    jzc3_rgb = build_seamless_tile_from_patch(rk.canal_cobble, (128, 128), 0.90, 1.08, 0.82, (1.04, 1.00, 0.92))
    jzc3_rgba = jzc3_rgb.convert("RGBA")
    jzc3_rgba.putalpha(Image.new("L", (128, 128), 255))
    jzc3_rgba.save(os.path.join(out_dir, "T_Jzc_ground003.png"))

    tsc1 = build_seamless_tile_from_patch(rk.mon_flagstone, (128, 128), 0.82, 1.05, 0.76, (1.02, 0.96, 0.84))
    tsc1.save(os.path.join(out_dir, "T_Tsc_ground001.png"))

    tsc2_rgb = build_seamless_tile_from_patch(rk.mon_flagstone.rotate(90), (128, 128), 0.86, 1.08, 0.82, (1.02, 0.98, 0.86))
    tsc2_rgba = tsc2_rgb.convert("RGBA")
    tsc2_rgba.putalpha(Image.new("L", (128, 128), 255))
    tsc2_rgba.save(os.path.join(out_dir, "T_Tsc_ground002.png"))

    # 2. ALL 5 Masked 4x4 Soft-Feathered Autotile Roads (128x128 RGBA)
    build_feathered_delta_road_128(
        os.path.join(orig_dir, "T_Road_Masked_Lu1_NJ.png"),
        os.path.join(out_dir, "T_Road_Masked_Lu1_NJ.png"),
        g_nj_lu,
        g_nj_cao,
    )
    # Suzhou/Gia Hung canal flagstones tiled at 64x64 scale so 2-3 crisp pavers fit inside every 32px road cell
    sz_paver64 = build_seamless_tile_from_patch(rk.mon_flagstone, (64, 64), 0.84, 1.08, 0.76, (1.00, 0.96, 0.86))
    sz_flag = base_rk.tile_fill(sz_paver64, 128, 128, 64, 64)
    build_feathered_delta_road_128(
        os.path.join(orig_dir, "T_Road_Masked_Lu_SZ.png"),
        os.path.join(out_dir, "T_Road_Masked_Lu_SZ.png"),
        sz_flag,
        g_jn,
    )
    sz_cobble = build_seamless_tile_from_patch(rk.canal_cobble, (128, 128), 0.88, 1.10, 0.82, (1.02, 0.98, 0.88))
    build_feathered_delta_road_128(
        os.path.join(orig_dir, "T_Road_Masked_Lu_SZ1.png"),
        os.path.join(out_dir, "T_Road_Masked_Lu_SZ1.png"),
        sz_cobble,
        g_jn,
    )
    wg_stone = build_seamless_tile_from_patch(rk.mon_granite, (128, 128), 0.88, 1.10, 0.80, (1.02, 0.98, 0.90))
    build_feathered_delta_road_128(
        os.path.join(orig_dir, "T_Road_Masked_Wall_Ground.png"),
        os.path.join(out_dir, "T_Road_Masked_Wall_Ground.png"),
        wg_stone,
        g_jn2,
    )
    wg2_stone = build_seamless_tile_from_patch(rk.canal_cobble.rotate(90), (128, 128), 0.86, 1.10, 0.82, (1.00, 0.98, 0.90))
    build_feathered_delta_road_128(
        os.path.join(orig_dir, "T_Road_Masked_Wall_Ground2.png"),
        os.path.join(out_dir, "T_Road_Masked_Wall_Ground2.png"),
        wg2_stone,
        g_jn2,
    )

    # 3. Modular 256x256 Cliff Sides & Canal/Fortress Walls
    cliff_v = base_rk.calibrate_rgb(rk.tn_cliff_violet, brightness=0.84, contrast=1.10)
    granite_c = base_rk.calibrate_rgb(rk.mon_granite, brightness=0.86, contrast=1.10)
    quay_c = base_rk.calibrate_rgb(rk.canal_quay, brightness=0.88, contrast=1.08)
    timbers = base_rk.calibrate_rgb(rk.base.cliff_timbers, brightness=0.90, contrast=1.10)

    build_cliff_side_256(cliff_v, g_nj_cao, None, g_nj_cao, (44, 46, 36), os.path.join(out_dir, "T_Cliff_Side_Cao4_NJ.png"))
    build_cliff_side_256(granite_c, g_jn2, timbers, g_jn2, (48, 46, 34), os.path.join(out_dir, "T_Cliff_Side_Cao_JN2.png"))
    build_cliff_side_256(granite_c, g_jn2, timbers, g_jn2, (48, 46, 34), os.path.join(out_dir, "T_Cliff_Base_D1.png"), rgba_mode=True)
    build_cliff_side_256(cliff_v, g_nj_cao, None, g_nj_cao, (42, 44, 32), os.path.join(out_dir, "T_NJ_ground001.png"))
    build_cliff_side_256(
        base_rk.calibrate_rgb(rk.tn_mud_trail, brightness=0.76, contrast=1.12),
        g_nj_cao,
        None,
        g_nj_cao,
        (34, 26, 18),
        os.path.join(out_dir, "T_NJ_ground004.png"),
    )

    # Fortress wall masonry (T_Jzc_ground004) & Gia Hung canal quay (T_Tsc_ground003) -- exact [0..192, 0..160] masonry!
    cv_jzc = Image.new("RGB", (256, 256), (62, 60, 56))
    base_rk.paste_tiled(cv_jzc, granite_c, (0, 0, 192, 132), 96, 66, flip_alt_x=True)
    base_rk.paste_tiled(cv_jzc, granite_c, (96, 128, 192, 164), 96, 36)
    cv_jzc.save(os.path.join(out_dir, "T_Jzc_ground004.png"))

    cv_tsc = Image.new("RGB", (256, 256), (76, 68, 58))
    warm_quay = base_rk.calibrate_rgb(rk.mon_flagstone, brightness=0.78, contrast=1.10, saturation=0.80)
    base_rk.paste_tiled(cv_tsc, Image.blend(quay_c.resize((96, 80)), warm_quay.resize((96, 80)), 0.52), (0, 0, 192, 132), 96, 66)
    base_rk.paste_tiled(cv_tsc, warm_quay, (96, 128, 192, 164), 96, 36)
    base_rk.paste_tiled(cv_tsc, warm_quay, (192, 0, 256, 36), 64, 36)
    cv_tsc.save(os.path.join(out_dir, "T_Tsc_ground003.png"))

    # 4. Large 2048x2048 Southwest Gorge Boulder Atlases (T_XuanyaNew005_nanjiang, 006, _nanjiang001)
    # 100% original HD-2D violet-veined slate + earthy umber cliff rock + emerald moss caps, macro-AO locked!
    v_tile = base_rk.make_seamless_tile(rk.tn_cliff_violet, (256, 256), blend_frac=0.22, sharpen=1.16)
    e_tile = base_rk.make_seamless_tile(
        base_rk.calibrate_rgb(rk.base.cliff_limestone, brightness=0.82, saturation=0.94, tint=(1.08, 0.88, 0.72)),
        (256, 256),
        blend_frac=0.22,
        sharpen=1.16,
    )
    m_tile = base_rk.make_seamless_tile(rk.tn_fern_ground, (128, 128), blend_frac=0.24, sharpen=1.16)
    m_tile = base_rk.calibrate_rgb(m_tile, brightness=0.80, contrast=1.12, saturation=0.82)

    for fname, seed, v_mix, gain in [
        ("T_XuanyaNew005_nanjiang.png", 505, 0.48, 0.90),
        ("T_XuanyaNew006_nanjiang.png", 606, 0.56, 0.86),
        ("T_Xuanya_nanjiang001.png", 707, 0.40, 0.94),
    ]:
        orig = Image.open(os.path.join(orig_dir, fname)).convert("RGB")
        w, h = orig.size
        macro_rgb = np.asarray(orig.filter(ImageFilter.GaussianBlur(radius=22)), dtype=np.float32)
        macro_luma = (0.299 * macro_rgb[:, :, 0] + 0.587 * macro_rgb[:, :, 1] + 0.114 * macro_rgb[:, :, 2]) / 255.0
        mean_l = max(0.14, float(macro_luma.mean()))
        ao_env = np.clip((macro_luma / mean_l) ** 0.70, 0.42, 1.32)[:, :, None]
        green_ex = (macro_rgb[:, :, 1] - 0.52 * macro_rgb[:, :, 0] - 0.48 * macro_rgb[:, :, 2]) / 255.0
        moss_prob = np.clip((green_ex - 0.02) * 8.5, 0.0, 0.88)[:, :, None]

        rng = np.random.default_rng(seed)
        ra = np.asarray(base_rk.tile_fill(e_tile, w, h, 320, 320, flip_alt_x=True), dtype=np.float32)
        rb = np.asarray(base_rk.tile_fill(v_tile.rotate(90), w, h, 288, 288, flip_alt_x=True), dtype=np.float32)
        rb = np.roll(np.roll(rb, int(rng.integers(40, 200)), axis=0), int(rng.integers(40, 200)), axis=1)
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        blend_f = 0.5 + 0.5 * np.sin(xx * 0.007 + yy * 0.005 + seed) * np.cos(yy * 0.009 - xx * 0.003)
        w_v = np.clip(v_mix + (blend_f - 0.5) * 0.36, 0.15, 0.85)[:, :, None]
        rock = ra * (1.0 - w_v) + rb * w_v

        moss_cv = np.asarray(base_rk.tile_fill(m_tile, w, h, 128, 128, flip_alt_x=True), dtype=np.float32)
        eff_m = np.clip(moss_prob * np.clip(moss_cv[:, :, 1:2] / 110.0, 0.55, 1.25), 0.0, 0.90)
        comp = (rock * (1.0 - eff_m) + moss_cv * eff_m) * ao_env * gain
        comp = (comp - 58.0) * 1.12 + 58.0
        out_im = Image.fromarray(np.clip(comp, 14, 224).astype(np.uint8), mode="RGB")
        ImageEnhance.Sharpness(out_im).enhance(1.16).save(os.path.join(out_dir, fname))

    # 5. T_Water_D.png (256x256 RGBA) - Seamless multi-octave wispy Song-dynasty stream/waterfall mist foam
    w, h = 256, 256
    rng_w = np.random.default_rng(20260425)
    # Periodic multi-octave blurred noise (Fourier-safe seamless tile, zero diagonal sine dots!)
    foam_acc = np.zeros((h, w), dtype=np.float32)
    for freq, amp in ((8, 0.45), (16, 0.32), (32, 0.16), (64, 0.07)):
        grid = rng_w.uniform(0.0, 1.0, size=(freq, freq)).astype(np.float32)
        # Periodic tile 3x3 before smooth bicubic resize so wrap edges are 100% seamless!
        tiled = np.tile(grid, (3, 3))
        up = np.asarray(
            Image.fromarray((tiled * 255.0).astype(np.uint8), mode="L").resize((w * 3, h * 3), Image.Resampling.BICUBIC),
            dtype=np.float32,
        ) / 255.0
        foam_acc += up[h : h * 2, w : w * 2] * amp
    # Domain-warp subtly along flow direction for organic silky waterfall/stream streaks
    shift_x = ((foam_acc - 0.5) * 26.0).astype(np.int32)
    yy_i, xx_i = np.mgrid[0:h, 0:w]
    warped = foam_acc[yy_i, (xx_i + shift_x) % w]
    foam = np.clip((warped - 0.34) * 2.1, 0.0, 1.0)
    r_ch = np.clip(176.0 + foam * 58.0, 152, 238).astype(np.uint8)
    g_ch = np.clip(198.0 + foam * 46.0, 174, 246).astype(np.uint8)
    b_ch = np.clip(204.0 + foam * 42.0, 180, 248).astype(np.uint8)
    a_ch = np.clip(12.0 + (foam ** 1.5) * 140.0, 8, 172).astype(np.uint8)
    Image.fromarray(np.dstack([r_ch, g_ch, b_ch, a_ch]), mode="RGBA").save(os.path.join(out_dir, "T_Water_D.png"))


# ---------------------------------------------------------------------------
# Group 3: ALL 34 Foliage / Tree / Shrub / Jungle-Flora Delta Textures
# ---------------------------------------------------------------------------
def build_banana_palm_sprite(banana_rgba: Image.Image, bark_tile: Image.Image) -> Image.Image:
    """Compose a tall tropical banana/fan palm with slender segmented trunk + lush banana crown."""
    w, h = 256, 256
    cv = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    # Slender trunk in lower half
    trunk = bark_tile.resize((26, 118), Image.Resampling.LANCZOS).convert("RGBA")
    d = ImageDraw.Draw(trunk)
    d.rectangle([0, 0, 25, 117], outline=(32, 22, 16), width=2)
    cv.alpha_composite(trunk, (w // 2 - 13, h - 118))
    crown = banana_rgba.resize((210, 175), Image.Resampling.LANCZOS)
    cv.alpha_composite(crown, (w // 2 - 105, 8))
    bb = cv.getbbox()
    return cv.crop(bb) if bb else cv


def build_rgb_silhouette_from_orig_or_uv(
    orig_path: str,
    out_path: str,
    uv_prims: Sequence[Tuple[str, np.ndarray, np.ndarray]],
    hero_sprite: Image.Image,
    canopy_tile: Image.Image,
    bark_tile: Image.Image,
    bg_color: Tuple[int, int, int],
) -> None:
    """
    Wrapper around build_rgb_silhouette_tree that falls back cleanly to original non-bg bbox
    if uv_prims is empty, and guarantees 0 magenta pixels & 0 original WS pixels!
    """
    if uv_prims:
        base_rk.build_rgb_silhouette_tree(orig_path, out_path, uv_prims, hero_sprite, canopy_tile, bark_tile, bg_color)
        return
    orig = Image.open(orig_path).convert("RGB")
    w, h = orig.size
    ao = np.asarray(orig, dtype=np.int16)
    c0 = ao[0, 0]
    mask = np.abs(ao - c0[None, None, :]).sum(axis=2) > 20
    ys, xs = np.where(mask)
    x0, y0, x1, y1 = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1) if len(xs) else (0, 0, w, h)
    cv = Image.new("RGBA", (w, h), (*bg_color, 255))
    base_rk.place_rgba_in_box(cv, hero_sprite, (x0, y0, x1, y1), keep_aspect=False)
    cv.convert("RGB").save(out_path)


def build_all_delta_foliage(
    rk: RegionalKits,
    uv_by_tex: Dict[str, List[Tuple[str, np.ndarray, np.ndarray]]],
    orig_dir: str,
    out_dir: str,
) -> None:
    bk = rk.base
    fl_grass, fl_foxtail, fl_yellow, fl_white, fl_fern, fl_dead = bk.floras[:6]

    # Species variations from our 8 bespoke chroma-keyed tree/jungle sprites
    ginkgo_gold = base_rk.tint_rgba_sprite(bk.tree_wutong, 1.04, 1.12, 1.28, (1.32, 0.94, 0.36))
    ginkgo_tall = base_rk.tint_rgba_sprite(rk.tall_conifer, 1.04, 1.12, 1.32, (1.36, 0.92, 0.34))
    maple_red = base_rk.tint_rgba_sprite(bk.tree_wutong, 0.98, 1.14, 1.32, (1.38, 0.68, 0.42))
    maple_small = base_rk.tint_rgba_sprite(bk.tree_wutong, 1.00, 1.16, 1.35, (1.42, 0.62, 0.38))
    plum_crimson = base_rk.tint_rgba_sprite(bk.tree_peach, 0.92, 1.14, 1.24, (1.22, 0.66, 0.68))
    peach_orchid = base_rk.tint_rgba_sprite(bk.tree_peach, 0.98, 1.08, 1.16, (1.06, 0.86, 1.08))
    locust_white = base_rk.tint_rgba_sprite(bk.tree_wutong, 1.06, 1.08, 0.78, (1.02, 1.06, 0.96))
    poplar_spring = base_rk.tint_rgba_sprite(rk.tall_conifer, 1.04, 1.08, 1.06, (1.06, 1.12, 0.82))
    cypress_deep = base_rk.tint_rgba_sprite(rk.tall_conifer, 0.88, 1.10, 0.92, (0.86, 1.00, 0.86))
    willow_deep = base_rk.tint_rgba_sprite(bk.tree_willow, 0.84, 1.12, 1.04, (0.84, 1.04, 0.80))
    banana_palm = build_banana_palm_sprite(rk.jungle_banana, bk.bark_pine)
    banyan_lush = base_rk.tint_rgba_sprite(rk.jungle_banyan, 0.96, 1.08, 0.98)

    # Helper to compute exact tight bbox from original RGBA alpha or GLB UV prims
    def get_target_box(fn: str, default_box: Tuple[int, int, int, int]) -> Tuple[int, int, int, int]:
        im = Image.open(os.path.join(orig_dir, fn))
        w, h = im.size
        prims = uv_by_tex.get(fn, [])
        if prims:
            m = base_rk.rasterize_uv_mask(prims, w, h, dilate_px=1)
            ys, xs = np.where(m)
            if len(xs) > 10:
                return (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
        if im.mode == "RGBA":
            bb = im.getbbox()
            if bb:
                return bb
        return default_box

    # ----- A. 9 RGBA CUTOUTS (corner alpha === 0, 0 magenta fringe) -----

    # 1. T_dashu.png (256x256 RGBA)
    c = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    base_rk.place_rgba_in_box(c, bk.tree_wutong, get_target_box("T_dashu.png", (18, 28, 240, 232)), keep_aspect=False)
    base_rk.place_rgba_in_box(c, fl_grass, (22, 212, 62, 234), keep_aspect=True)
    c.save(os.path.join(out_dir, "T_dashu.png"))

    # 2. T_jn_zhuzi003.png (512x512 RGBA) - lush multi-stalk bamboo grove
    c = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    bx0, by0, bx1, by1 = get_target_box("T_jn_zhuzi003.png", (156, 152, 356, 368))
    bw = max(40, bx1 - bx0)
    for idx, frac in enumerate((0.0, 0.22, 0.45, 0.68)):
        sp = bk.bamboos[2 + (idx % 3)]
        if idx % 2 == 1:
            sp = sp.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        sx0 = bx0 + int(bw * frac)
        sx1 = min(bx1, sx0 + int(bw * 0.40))
        base_rk.place_rgba_in_box(c, sp, (sx0, by0 + (idx % 2) * 14, sx1, by1), keep_aspect=False)
    c.save(os.path.join(out_dir, "T_jn_zhuzi003.png"))

    # 3-5. T_songbaiA001, B001, C001 (512x512 RGBA) - 3 distinct Shaolin/Wudang mountain pines
    for fn, flip, tint_t in [
        ("T_songbaiA001.png", False, (0.94, 1.02, 0.92)),
        ("T_songbaiB001.png", True, (0.96, 1.00, 0.90)),
        ("T_songbaiC001.png", False, (0.88, 1.04, 0.94)),
    ]:
        c = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
        sp = bk.tree_pine.transpose(Image.Transpose.FLIP_LEFT_RIGHT) if flip else bk.tree_pine
        sp = base_rk.tint_rgba_sprite(sp, 0.96, 1.08, 0.96, tint_t)
        base_rk.place_rgba_in_box(c, sp, get_target_box(fn, (96, 112, 420, 396)), keep_aspect=False)
        c.save(os.path.join(out_dir, fn))

    # 6. T_sz_kushu2.png (256x256 RGBA) - sprawling dead shrub
    c = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    base_rk.place_rgba_in_box(c, base_rk.tint_rgba_sprite(fl_dead, 0.92, 1.10, 0.95), get_target_box("T_sz_kushu2.png", (42, 62, 214, 210)), keep_aspect=False)
    c.save(os.path.join(out_dir, "T_sz_kushu2.png"))

    # 7. T_sz_kushu3.png (256x256 RGBA) - 3 gnarled dead trunks side-by-side
    c = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    kx0, ky0, kx1, ky1 = get_target_box("T_sz_kushu3.png", (28, 70, 228, 216))
    kw = max(30, kx1 - kx0)
    for ti in range(3):
        sp = fl_dead.transpose(Image.Transpose.FLIP_LEFT_RIGHT) if (ti % 2 == 1) else fl_dead
        tx0 = kx0 + int(kw * ti / 3.0)
        tx1 = kx0 + int(kw * (ti + 1) / 3.0)
        base_rk.place_rgba_in_box(c, base_rk.tint_rgba_sprite(sp, 0.90, 1.12), (tx0, ky0 + (ti == 1) * 14, tx1, ky1), keep_aspect=False)
    c.save(os.path.join(out_dir, "T_sz_kushu3.png"))

    # 8. T_xuanyashu001.png (128x128 RGBA) - cliffside overhanging bonsai oak
    c = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    bonsai = bk.tree_wutong.rotate(-16, resample=Image.Resampling.BICUBIC, expand=True)
    bb = bonsai.getbbox()
    if bb:
        bonsai = bonsai.crop(bb)
    base_rk.place_rgba_in_box(c, bonsai, get_target_box("T_xuanyashu001.png", (4, 4, 124, 124)), keep_aspect=False)
    c.save(os.path.join(out_dir, "T_xuanyashu001.png"))

    # 9. T_sz_fengguncao1.png (256x256 RGBA) - dry golden tumbleweed/autumn bush
    c = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    tumble = base_rk.tint_rgba_sprite(fl_dead, 1.08, 1.12, 1.24, (1.22, 0.96, 0.56))
    base_rk.place_rgba_in_box(c, tumble, get_target_box("T_sz_fengguncao1.png", (52, 68, 204, 214)), keep_aspect=False)
    c.save(os.path.join(out_dir, "T_sz_fengguncao1.png"))

    # ----- B. 23 RGB SILHOUETTE-TRIMMED TREES & PLANTS (0 bg spikes, 0 magenta!) -----
    rgb_tree_specs = [
        ("T_DM_Yingxing001.png", ginkgo_tall, rk.canopy_ginkgo, bk.bark_oak, (108, 108, 102)),
        ("T_JN_Guyingxin.png", ginkgo_gold, rk.canopy_ginkgo, bk.bark_oak, (58, 58, 56)),
        ("T_Dataoshu001.png", bk.tree_peach, bk.canopy_peach, bk.bark_pine, (82, 82, 80)),
        ("T_JN_TaoHua001.png", peach_orchid, bk.canopy_peach, bk.bark_pine, (64, 62, 64)),
        ("T_JN_TaoHua002.png", plum_crimson, rk.canopy_plum, bk.bark_pine, (64, 60, 62)),
        ("T_JN_Lameihong.png", plum_crimson, rk.canopy_plum, bk.bark_pine, (62, 60, 60)),
        ("T_Fengshu001.png", maple_red, rk.canopy_maple, bk.bark_oak, (12, 12, 12)),
        ("T_JN_Xiaofengshu.png", maple_small, rk.canopy_maple, bk.bark_oak, (64, 60, 58)),
        ("T_hongyechun.png", maple_small, rk.canopy_maple, bk.bark_oak, (62, 60, 60)),
        ("T_NJ_Bajiao001.png", banana_palm, rk.canopy_banana, bk.bark_pine, (62, 62, 60)),
        ("T_NJ_Bajiao002.png", banana_palm.transpose(Image.Transpose.FLIP_LEFT_RIGHT), rk.canopy_banana, bk.bark_pine, (62, 62, 60)),
        ("T_NJ_Guibeizhu001.png", rk.jungle_banana, rk.canopy_banana, bk.bark_willow, (60, 62, 60)),
        ("T_NJ_Gurongshu001.png", banyan_lush, rk.canopy_banyan, bk.bark_oak, (12, 14, 12)),
        ("T_NJ_HuaiHuashu001.png", locust_white, bk.canopy_oak, bk.bark_oak, (12, 14, 12)),
        ("T_NJ_SanweiKui001.png", banana_palm, rk.canopy_banana, bk.bark_willow, (62, 62, 60)),
        ("T_NJ_SanweiKui002.png", rk.jungle_banana.transpose(Image.Transpose.FLIP_LEFT_RIGHT), rk.canopy_banana, bk.bark_willow, (62, 62, 60)),
        ("T_NJ_Zhoulv001.png", banana_palm, rk.canopy_banana, bk.bark_willow, (62, 62, 60)),
        ("T_dayerong.png", banyan_lush, rk.canopy_banyan, bk.bark_oak, (62, 62, 60)),
        ("T_jn_liushu002.png", willow_deep, bk.canopy_willow, bk.bark_willow, (12, 14, 12)),
        ("T_qiushu.png", poplar_spring, bk.canopy_oak, bk.bark_willow, (62, 62, 62)),
        ("T_yuanbai001.png", cypress_deep, bk.canopy_pine, bk.bark_pine, (92, 92, 90)),
        ("T_yuanbai002.png", cypress_deep.transpose(Image.Transpose.FLIP_LEFT_RIGHT), bk.canopy_pine, bk.bark_pine, (92, 92, 90)),
        ("T_JN_Famushanshu003.png", base_rk.tint_rgba_sprite(fl_dead, 0.86, 1.12), bk.bark_pine, bk.bark_pine, (76, 76, 76)),
    ]
    for fn, sp, c_tile, b_tile, bg_col in rgb_tree_specs:
        build_rgb_silhouette_from_orig_or_uv(
            os.path.join(orig_dir, fn),
            os.path.join(out_dir, fn),
            uv_by_tex.get(fn, []),
            sp,
            c_tile,
            b_tile,
            bg_col,
        )

    # ----- C. 2 BLACK-BG RGB FLORA SHEETS (T_JNHC, T_NJ_Yvlingzhiwu001) -----
    # T_JNHC.png (Jiangnan flowers, shrubs, lotus)
    base_rk.build_rgb_flora_sheet(
        os.path.join(orig_dir, "T_JNHC.png"),
        os.path.join(out_dir, "T_JNHC.png"),
        uv_by_tex.get("T_JNHC.png", []),
        bk.floras,
        bk.canopy_oak,
        kind_override="mixed",
    )

    # T_NJ_Yvlingzhiwu001.png (Southwest jungle spider-lilies, mushrooms, tropical ferns!)
    jungle_floras = [
        rk.jungle_fern_mush,
        rk.jungle_banana,
        rk.jungle_spider_lily,
        base_rk.tint_rgba_sprite(rk.jungle_spider_lily, 1.02, 1.14, 1.16, (1.16, 0.92, 0.82)),
        fl_fern,
        fl_dead,
    ]
    base_rk.build_rgb_flora_sheet(
        os.path.join(orig_dir, "T_NJ_Yvlingzhiwu001.png"),
        os.path.join(out_dir, "T_NJ_Yvlingzhiwu001.png"),
        uv_by_tex.get("T_NJ_Yvlingzhiwu001.png", []),
        jungle_floras,
        rk.canopy_banyan,
        kind_override="mixed",
    )

    # Final strict zero-magenta safety clamp across all 34 generated delta foliage PNGs
    all_fol_fns = [
        "T_dashu.png", "T_jn_zhuzi003.png", "T_songbaiA001.png", "T_songbaiB001.png", "T_songbaiC001.png",
        "T_sz_kushu2.png", "T_sz_kushu3.png", "T_xuanyashu001.png", "T_sz_fengguncao1.png",
        "T_JNHC.png", "T_NJ_Yvlingzhiwu001.png",
    ] + [spec[0] for spec in rgb_tree_specs]
    for fn in all_fol_fns:
        fp = os.path.join(out_dir, fn)
        im = Image.open(fp)
        arr = np.asarray(im).copy()
        r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
        vis = (arr[:, :, 3] > 0) if im.mode == "RGBA" else np.ones((im.height, im.width), dtype=bool)
        mag = vis & (r > 156) & (b > 156) & (g < 104)
        if np.any(mag):
            arr[:, :, 2] = np.where(
                mag,
                np.minimum(b, np.clip(g.astype(np.int16) + 38, 0, 152)).astype(np.uint8),
                b,
            )
            Image.fromarray(arr, mode=im.mode).save(fp)


# ---------------------------------------------------------------------------
# Strict Audit + Before/After Contact Sheet + Protected-34 Integrity Check
# ---------------------------------------------------------------------------
def hash_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        h.update(f.read())
    return h.hexdigest()


def audit_delta_66(
    delta_files: Sequence[str],
    orig_dir: str,
    out_dir: str,
    protected_hashes_before: Dict[str, str],
) -> Dict[str, object]:
    rgba_cutouts = {
        "T_dashu.png",
        "T_jn_zhuzi003.png",
        "T_songbaiA001.png",
        "T_songbaiB001.png",
        "T_songbaiC001.png",
        "T_sz_kushu2.png",
        "T_sz_kushu3.png",
        "T_xuanyashu001.png",
        "T_sz_fengguncao1.png",
    }

    replaced = 0
    total_magenta = 0
    corner_errors: List[str] = []
    mode_errors: List[str] = []
    unchanged: List[str] = []
    protected_breaches: List[str] = []

    # 1. Verify ALL 34 protected proto_wutong textures remained 100% byte-identical!
    for pfn, old_hash in sorted(protected_hashes_before.items()):
        cur_hash = hash_file(os.path.join(out_dir, pfn))
        if cur_hash != old_hash:
            protected_breaches.append(pfn)

    # 2. Verify ALL 66 delta textures
    for fn in sorted(delta_files):
        op = os.path.join(orig_dir, fn)
        np_ = os.path.join(out_dir, fn)
        if not os.path.exists(np_):
            mode_errors.append(f"MISSING {fn}")
            continue
        im_o = Image.open(op)
        im_n = Image.open(np_)
        exp_sz = (128, 128) if fn in UPGRADED_128_DELTA else im_o.size
        if im_n.size != exp_sz or im_o.mode != im_n.mode:
            mode_errors.append(f"MISMATCH {fn}: exp=({exp_sz},{im_o.mode}) got=({im_n.size},{im_n.mode})")
        im_o_cmp = im_o.resize(im_n.size, Image.Resampling.NEAREST) if im_o.size != im_n.size else im_o
        ao = np.asarray(im_o_cmp, dtype=np.int16)
        an = np.asarray(im_n, dtype=np.int16)
        mad = float(np.abs(ao - an).mean())
        c0 = ao[0, 0, :3]
        fg = np.abs(ao[:, :, :3] - c0[None, None, :]).sum(axis=2) > 15
        if im_o.mode == "RGBA":
            fg |= ao[:, :, 3] > 0
        fg_mad = float(np.abs(ao[fg] - an[fg]).mean()) if np.any(fg) else mad
        if mad < 4.0 and fg_mad < 18.0:
            unchanged.append(f"{fn}(mad={mad:.2f},fg={fg_mad:.2f})")
        else:
            replaced += 1

        r, g, b = an[:, :, 0], an[:, :, 1], an[:, :, 2]
        if im_n.mode == "RGBA":
            vis = an[:, :, 3] > 0
            mag = int((vis & (r > 160) & (b > 160) & (g < 100)).sum())
            if fn in rgba_cutouts:
                corners = [int(an[0, 0, 3]), int(an[0, -1, 3]), int(an[-1, 0, 3]), int(an[-1, -1, 3])]
                if any(c != 0 for c in corners):
                    corner_errors.append(f"{fn}: corners={corners}")
        else:
            mag = int(((r > 160) & (b > 160) & (g < 100)).sum())
        total_magenta += mag

    # 3. Also audit magenta pixels across ALL 100 textures in out_dir
    all100_magenta = 0
    all100_count = 0
    for p in sorted(glob.glob(os.path.join(out_dir, "*.png"))):
        all100_count += 1
        im = Image.open(p)
        an = np.asarray(im, dtype=np.int16)
        r, g, b = an[:, :, 0], an[:, :, 1], an[:, :, 2]
        if im.mode == "RGBA":
            all100_magenta += int(((an[:, :, 3] > 0) & (r > 160) & (b > 160) & (g < 100)).sum())
        else:
            all100_magenta += int(((r > 160) & (b > 160) & (g < 100)).sum())

    return {
        "delta_total": len(delta_files),
        "delta_replaced": replaced,
        "all_textures_count": all100_count,
        "delta_magenta_pixels": total_magenta,
        "all100_magenta_pixels": all100_magenta,
        "protected_34_intact": len(protected_hashes_before) - len(protected_breaches),
        "protected_breaches": protected_breaches,
        "corner_errors": corner_errors,
        "mode_errors": mode_errors,
        "unchanged": unchanged,
    }


def render_delta_contact_sheet(orig_dir: str, out_dir: str, out_path: str) -> None:
    """Render comprehensive Before vs After contact sheet across all 10 new map families."""
    pairs = [
        ("Shaolin Monastery (T_shaolin001 top)", "T_shaolin001.png", (0, 0, 1024, 512)),
        ("Shaolin Plaques & Gates (T_shaolin001 bot)", "T_shaolin001.png", (0, 1520, 860, 2048)),
        ("Gai Bang Sect (T_gaibang001 top)", "T_gaibang001.png", (0, 0, 1024, 512)),
        ("Ngu Doc Stilt Houses (T_nanjiang001 top)", "T_nanjiang001.png", (0, 0, 1024, 1024)),
        ("Five-Venom Totems/Banner (T_wuxianjiao001 bot)", "T_wuxianjiao001.png", (0, 1520, 1840, 2048)),
        ("Gia Hung / Town (T_minjian_001 bot)", "T_minjian_001.png", (0, 1480, 600, 2048)),
        ("Hac Thuy Border Town (T_damoshuzhong001 top)", "T_damoshuzhong001.png", (0, 0, 820, 640)),
        ("Stream Foam Overlay (T_Water_D RGBA)", "T_Water_D.png", None),
        ("Jungle Gorge Cliff (T_Cliff_Side_Cao4_NJ)", "T_Cliff_Side_Cao4_NJ.png", None),
        ("Southwest Boulders (T_XuanyaNew005 crop)", "T_XuanyaNew005_nanjiang.png", (0, 0, 1024, 1024)),
        ("Jungle Trail Autotile (T_Road_Masked_Lu1_NJ)", "T_Road_Masked_Lu1_NJ.png", None),
        ("Suzhou Flagstone Road (T_Road_Masked_Lu_SZ)", "T_Road_Masked_Lu_SZ.png", None),
        ("Shaolin Pine (T_songbaiA001 RGBA)", "T_songbaiA001.png", None),
        ("Ancient Banyan (T_NJ_Gurongshu001 RGB)", "T_NJ_Gurongshu001.png", None),
        ("Grand Peach Tree (T_Dataoshu001 RGB)", "T_Dataoshu001.png", None),
        ("Jungle Flora & Orchids (T_NJ_Yvlingzhiwu001)", "T_NJ_Yvlingzhiwu001.png", None),
    ]

    cols = 2
    pair_w = 560
    thumb = 264
    row_h = thumb + 34
    rows = (len(pairs) + cols - 1) // cols
    cv = Image.new("RGB", (cols * pair_w + 16, rows * row_h + 44), (24, 24, 30))
    draw = ImageDraw.Draw(cv)
    draw.text((16, 12), "ALL 10 MAPS DELTA RESKIN (66/66) -- BEFORE (LEFT) vs AFTER (RIGHT)", fill=(250, 232, 165))

    def prep(path: str, cbox: Optional[Tuple[int, int, int, int]]) -> Image.Image:
        im = Image.open(path)
        if cbox:
            im = im.crop(cbox)
        bg = Image.new("RGB", (thumb, thumb), (52, 54, 66))
        if im.mode == "RGBA":
            bd = ImageDraw.Draw(bg)
            for yy in range(0, thumb, 16):
                for xx in range(0, thumb, 16):
                    if ((xx // 16) + (yy // 16)) % 2 == 0:
                        bd.rectangle([xx, yy, xx + 15, yy + 15], fill=(82, 84, 98))
            rs = Image.Resampling.NEAREST if im.width <= 128 else Image.Resampling.LANCZOS
            r_im = im.resize((thumb, thumb), rs)
            bg.paste(r_im, (0, 0), r_im.split()[3])
            return bg
        rs = Image.Resampling.NEAREST if im.width <= 128 else Image.Resampling.LANCZOS
        return im.convert("RGB").resize((thumb, thumb), rs)

    for idx, (label, fn, cbox) in enumerate(pairs):
        r, c = divmod(idx, cols)
        x0 = 12 + c * pair_w
        y0 = 40 + r * row_h
        draw.text((x0 + 4, y0 + 2), label, fill=(225, 230, 240))
        t_o = prep(os.path.join(orig_dir, fn), cbox)
        t_n = prep(os.path.join(out_dir, fn), cbox)
        cv.paste(t_o, (x0 + 4, y0 + 20))
        cv.paste(t_n, (x0 + 12 + thumb, y0 + 20))
        draw.rectangle([x0 + 4, y0 + 20, x0 + 4 + thumb - 1, y0 + 20 + thumb - 1], outline=(160, 70, 70))
        draw.rectangle([x0 + 12 + thumb, y0 + 20, x0 + 12 + thumb * 2 - 1, y0 + 20 + thumb - 1], outline=(70, 185, 110))

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    cv.save(out_path)


def update_slot_registry(registry_path: str, delta_files: Sequence[str], out_dir: str) -> int:
    with open(registry_path, "r", encoding="utf-8") as f:
        reg = json.load(f)
    tex_dict = reg.get("textures", {})
    updated = 0
    for fn in delta_files:
        key = os.path.splitext(fn)[0]
        if key in tex_dict:
            tex_dict[key]["replaceStatus"] = "original_reskin_v1"
            im = Image.open(os.path.join(out_dir, fn))
            if "width" in tex_dict[key]:
                tex_dict[key]["width"] = im.width
            if "height" in tex_dict[key]:
                tex_dict[key]["height"] = im.height
            updated += 1
    with open(registry_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(reg, f, indent=2, ensure_ascii=False)
        f.write("\n")
    return updated


def main() -> None:
    parser = argparse.ArgumentParser(description="UV-locked HD-2D reskin for all 66 multi-zone delta textures.")
    parser.add_argument("--manifest", default=DEFAULT_MANIFEST)
    parser.add_argument("--orig-dir", default=DEFAULT_DELTA_ORIG_DIR)
    parser.add_argument("--kits-dir", default=DEFAULT_KITS_DIR)
    parser.add_argument("--out-dir", default=DEFAULT_OUT_DIR)
    parser.add_argument("--meshes-dir", default=DEFAULT_MESHES_DIR)
    parser.add_argument("--slot-registry", default=DEFAULT_SLOT_REGISTRY)
    parser.add_argument("--contact-sheet", default="")
    parser.add_argument("--update-registry", action="store_true")
    args = parser.parse_args()

    mf = json.load(open(args.manifest, "r", encoding="utf-8"))
    delta_files = sorted(
        os.path.basename(info.get("file", name + ".png")) for name, info in mf["textures"].items()
    )
    delta_set = set(delta_files)

    # Snapshot SHA-256 of ALL 34 already-approved proto_wutong textures so we prove 0 accidental overwrites!
    protected_hashes: Dict[str, str] = {}
    for p in sorted(glob.glob(os.path.join(args.out_dir, "*.png"))):
        bn = os.path.basename(p)
        if bn not in delta_set:
            protected_hashes[bn] = hash_file(p)
    print(f"Protected existing textures locked: {len(protected_hashes)} | Delta targets: {len(delta_files)}")

    print("Loading 5 base Jiangnan kits + 3 new regional HD-2D kits...")
    rk = RegionalKits(args.kits_dir)

    print("Reading GLB UV geometry from shared meshes pool...")
    uv_by_tex = base_rk.load_glb_uvs_by_texture(args.meshes_dir)
    print(f"  Loaded UV geometry across {len(uv_by_tex)} textures.")

    print("Building Group 1: All 6 Regional Architecture Atlases (Shaolin, GaiBang, Nanjiang, WuXianJiao, MinJian, DaMo)...")
    build_t_shaolin001(rk, args.out_dir)
    build_t_gaibang001(rk, args.out_dir)
    build_t_nanjiang001(rk, args.out_dir)
    build_t_wuxianjiao001(rk, args.out_dir)
    build_t_minjian_001(rk, args.out_dir)
    build_t_damoshuzhong001(rk, args.out_dir)

    print("Building Group 2: All 26 Ground, Feathered 4x4 Roads, Cliff Walls, Boulders & Stream Foam...")
    build_ground_cliff_and_water(rk, args.orig_dir, args.out_dir)

    print("Building Group 3: All 34 Foliage, Pines, Banyans, Banana Palms, Maples, Orchids & Flora...")
    build_all_delta_foliage(rk, uv_by_tex, args.orig_dir, args.out_dir)

    print("Running strict 100-texture audit + protected-34 SHA-256 check...")
    report = audit_delta_66(delta_files, args.orig_dir, args.out_dir, protected_hashes)
    print(json.dumps(report, indent=2))

    if args.contact_sheet:
        print(f"Rendering Before vs After delta contact sheet -> {args.contact_sheet}")
        render_delta_contact_sheet(args.orig_dir, args.out_dir, args.contact_sheet)

    if (
        report["delta_replaced"] != 66
        or report["all100_magenta_pixels"] != 0
        or report["protected_breaches"]
        or report["corner_errors"]
        or report["mode_errors"]
    ):
        raise SystemExit("DELTA AUDIT FAILED: inspect report above!")

    if args.update_registry:
        cnt = update_slot_registry(args.slot_registry, delta_files, args.out_dir)
        print(f"Updated slot_registry.json: {cnt}/66 delta textures -> original_reskin_v1 (100/100 total).")

    print("SUCCESS: All 66/66 delta textures reskinned, 34/34 Wutong textures byte-identical, 0 magenta pixels!")


if __name__ == "__main__":
    main()
