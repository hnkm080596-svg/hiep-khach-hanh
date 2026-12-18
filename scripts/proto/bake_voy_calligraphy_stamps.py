#!/usr/bin/env python3
"""
Bake all 36 HD-2D Wuxia Calligraphy Stamp WebP flipbooks using UTM-Ong-Do-Gia-Regular.ttf:
  - 6 Origin Basic 1-word stamps (160x96, letter-by-letter seal-drop)
  - 23 Bespoke 2-word non-basic [1] Auto stamps (224x96, word-by-word seal-drop, styled by tier & sect)
  - 7 Elevated Climax / Detonation 2-word stamps (240x104, bold imperial gold-vermilion seal-drop)

12-frame (4x3 @ 16 FPS, 0.75s) seal-drop choreography:
  - f0..f1: Sweep the dark sumi-e dry-brush ink backdrop left-to-right (0 glyphs yet)
  - f2..f(2+N): Chain seal-drop ("tha an"): each letter (basic) or word (2-word) drops from above
    (~1.25x, dy=-10px) and slams down to locked 1.00x (0px shift on already-stamped glyphs) with
    sumi-e / tier-accented splatter dots around the foot of the newly-slammed glyph
  - ..f8: Calm steady hold at 1.00x scale (zero scale bounce, zero sheen flash)
  - f9..f11: Ordered 4x4 Bayer ink-mist dissolve drifting gently upward

Updates public/assets/hd2d/fx/fx-manifest.json and exports split zoomed 12-frame contact sheets.
"""

from __future__ import annotations

import json
import math
import os
import random
from dataclasses import dataclass
from pathlib import Path
from typing import Sequence

import numpy as np
from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = os.environ.get("CLOUD_REPO_ROOT") or str(Path(__file__).resolve().parents[2])
FX_DIR = os.path.join(REPO_ROOT, "public", "assets", "hd2d", "fx")
MANIFEST_PATH = os.path.join(FX_DIR, "fx-manifest.json")
FONT_PATH = os.path.join(REPO_ROOT, "public", "assets", "fonts", "UTM-Ong-Do-Gia-Regular.ttf")
ARTIFACT_DIR = os.environ.get("VOY_ARTIFACT_DIR") or os.path.join(REPO_ROOT, "test-results", "phase1-qa")

COLS = 4
ROWS = 3
FRAME_COUNT = 12
FPS = 16

LEGACY_SHEETS = (
    "voy_sword_cleave.webp",
    "voy_saber_cleave.webp",
    "voy_staff_cleave.webp",
    "voy_staff_whirl.webp",
    "voy_fist_strike.webp",
    "voy_fist_right.webp",
    "voy_palm_strike.webp",
    "voy_amkhi_3.webp",
    "voy_amkhi_5.webp",
    "voy_flute_channel.webp",
    "voy_stamp_tieu.webp",
)

BAYER_4X4 = (
    np.array(
        [
            [0, 8, 2, 10],
            [12, 4, 14, 6],
            [3, 11, 1, 9],
            [15, 7, 13, 5],
        ],
        dtype=np.float32,
    )
    + 0.5
) / 16.0


@dataclass(frozen=True)
class StylePalette:
    top_rgb: tuple[int, int, int]
    mid_rgb: tuple[int, int, int]
    bot_rgb: tuple[int, int, int]
    outline_rgb: tuple[int, int, int]
    shadow_rgb: tuple[int, int, int]
    smear_tint: tuple[int, int, int]
    rim_rgb: tuple[int, int, int]
    rim_alpha: tuple[int, int]
    accent_rgb: tuple[int, int, int]
    mote_rgb: tuple[int, int, int]
    stroke_width: int = 2
    is_climax: bool = False


PALETTES: dict[str, StylePalette] = {
    "basic": StylePalette(
        top_rgb=(250, 249, 244), mid_rgb=(241, 241, 239), bot_rgb=(232, 233, 234),
        outline_rgb=(8, 9, 13), shadow_rgb=(6, 7, 10), smear_tint=(0, 1, 5),
        rim_rgb=(104, 112, 128), rim_alpha=(96, 128), accent_rgb=(176, 184, 198), mote_rgb=(228, 232, 238),
    ),
    "vo_gh": StylePalette(
        top_rgb=(248, 249, 242), mid_rgb=(236, 242, 236), bot_rgb=(222, 232, 228),
        outline_rgb=(8, 10, 12), shadow_rgb=(6, 8, 10), smear_tint=(0, 3, 4),
        rim_rgb=(104, 126, 122), rim_alpha=(98, 132), accent_rgb=(176, 196, 190), mote_rgb=(224, 236, 230),
    ),
    "vo_tl": StylePalette(
        top_rgb=(250, 246, 234), mid_rgb=(242, 234, 214), bot_rgb=(232, 218, 192),
        outline_rgb=(12, 10, 8), shadow_rgb=(8, 7, 6), smear_tint=(4, 2, 0),
        rim_rgb=(138, 120, 92), rim_alpha=(102, 136), accent_rgb=(204, 184, 146), mote_rgb=(238, 224, 196),
    ),
    "vo_vd": StylePalette(
        top_rgb=(246, 249, 252), mid_rgb=(232, 240, 248), bot_rgb=(214, 228, 242),
        outline_rgb=(8, 10, 16), shadow_rgb=(6, 8, 12), smear_tint=(0, 2, 7),
        rim_rgb=(102, 128, 156), rim_alpha=(100, 134), accent_rgb=(174, 200, 226), mote_rgb=(220, 234, 246),
    ),
    "tuyet_venom": StylePalette(
        top_rgb=(246, 248, 198), mid_rgb=(196, 238, 148), bot_rgb=(128, 220, 118),
        outline_rgb=(8, 18, 10), shadow_rgb=(6, 12, 8), smear_tint=(0, 8, 2),
        rim_rgb=(98, 174, 106), rim_alpha=(112, 148), accent_rgb=(156, 228, 128), mote_rgb=(206, 244, 164),
    ),
    "tuyet_jade": StylePalette(
        top_rgb=(246, 247, 210), mid_rgb=(184, 236, 218), bot_rgb=(118, 218, 212),
        outline_rgb=(7, 16, 20), shadow_rgb=(5, 11, 14), smear_tint=(0, 6, 8),
        rim_rgb=(92, 168, 172), rim_alpha=(112, 148), accent_rgb=(146, 226, 218), mote_rgb=(198, 242, 236),
    ),
    "tuyet_tl": StylePalette(
        top_rgb=(250, 242, 196), mid_rgb=(244, 214, 124), bot_rgb=(232, 172, 64),
        outline_rgb=(16, 10, 6), shadow_rgb=(10, 7, 4), smear_tint=(8, 4, 0),
        rim_rgb=(182, 144, 68), rim_alpha=(116, 152), accent_rgb=(236, 198, 96), mote_rgb=(248, 224, 144),
    ),
    "tuyet_vd": StylePalette(
        top_rgb=(248, 245, 212), mid_rgb=(196, 228, 240), bot_rgb=(128, 202, 236),
        outline_rgb=(8, 12, 22), shadow_rgb=(6, 9, 16), smear_tint=(0, 4, 10),
        rim_rgb=(104, 152, 190), rim_alpha=(112, 148), accent_rgb=(186, 224, 246), mote_rgb=(218, 238, 250),
    ),
    "tran_imperial": StylePalette(
        top_rgb=(252, 240, 186), mid_rgb=(244, 188, 62), bot_rgb=(224, 104, 46),
        outline_rgb=(18, 7, 6), shadow_rgb=(12, 5, 4), smear_tint=(10, 2, 1),
        rim_rgb=(192, 72, 48), rim_alpha=(122, 162), accent_rgb=(242, 196, 84), mote_rgb=(248, 168, 86),
    ),
    "tran_vd_sword": StylePalette(
        top_rgb=(250, 246, 214), mid_rgb=(212, 226, 236), bot_rgb=(136, 206, 238),
        outline_rgb=(12, 10, 18), shadow_rgb=(8, 7, 14), smear_tint=(4, 4, 10),
        rim_rgb=(188, 76, 56), rim_alpha=(120, 158), accent_rgb=(240, 194, 96), mote_rgb=(236, 220, 166),
    ),
    "tran_vd_fist": StylePalette(
        top_rgb=(252, 242, 192), mid_rgb=(244, 200, 96), bot_rgb=(228, 134, 54),
        outline_rgb=(18, 9, 6), shadow_rgb=(12, 6, 4), smear_tint=(10, 4, 2),
        rim_rgb=(196, 82, 48), rim_alpha=(122, 162), accent_rgb=(246, 204, 98), mote_rgb=(248, 192, 108),
    ),
    "climax": StylePalette(
        top_rgb=(254, 244, 186), mid_rgb=(246, 174, 48), bot_rgb=(224, 66, 40),
        outline_rgb=(16, 5, 5), shadow_rgb=(10, 4, 4), smear_tint=(14, 2, 2),
        rim_rgb=(218, 74, 44), rim_alpha=(144, 188), accent_rgb=(250, 208, 88), mote_rgb=(252, 146, 72),
        stroke_width=3, is_climax=True,
    ),
    "climax_tl_staff": StylePalette(
        top_rgb=(254, 244, 196), mid_rgb=(246, 186, 58), bot_rgb=(214, 108, 32),
        outline_rgb=(18, 8, 4), shadow_rgb=(12, 6, 3), smear_tint=(14, 5, 1),
        rim_rgb=(232, 134, 44), rim_alpha=(146, 192), accent_rgb=(252, 216, 98), mote_rgb=(250, 178, 72),
        stroke_width=3, is_climax=True,
    ),
    "climax_vd_sword": StylePalette(
        top_rgb=(248, 250, 224), mid_rgb=(168, 228, 246), bot_rgb=(78, 172, 228),
        outline_rgb=(10, 12, 22), shadow_rgb=(7, 8, 16), smear_tint=(2, 6, 14),
        rim_rgb=(212, 82, 58), rim_alpha=(142, 186), accent_rgb=(194, 238, 252), mote_rgb=(138, 216, 246),
        stroke_width=3, is_climax=True,
    ),
    "climax_vd_fist": StylePalette(
        top_rgb=(252, 246, 204), mid_rgb=(234, 210, 128), bot_rgb=(212, 124, 52),
        outline_rgb=(16, 10, 8), shadow_rgb=(10, 6, 5), smear_tint=(10, 5, 2),
        rim_rgb=(214, 78, 48), rim_alpha=(144, 188), accent_rgb=(244, 216, 122), mote_rgb=(246, 186, 96),
        stroke_width=3, is_climax=True,
    ),
}


@dataclass(frozen=True)
class StampDef:
    fx_id: str
    sheet: str
    name: str
    word: str
    font_size: int
    tilt_deg: float
    seed: int
    palette_id: str = "basic"
    frame_w: int = 160
    frame_h: int = 96
    group: str = "basic"
    write_stages: tuple[str, ...] | None = None

    def resolved_stages(self) -> tuple[str, ...]:
        if self.write_stages:
            return self.write_stages
        if " " in self.word:
            parts = self.word.split()
            return tuple(" ".join(parts[: k + 1]) for k in range(len(parts)))
        return tuple(self.word[:k] for k in range(1, len(self.word) + 1))


STAMP_DEFS: tuple[StampDef, ...] = (
    # --- 6 Origin Basic 1-word stamps (160x96, letter-by-letter) ---
    StampDef("combat/voy-stamp-quyen", "voy_stamp_quyen.webp", "Overhead Vo Y Stamp - Quyen", "Quyền", 39, -1.1, 101, "basic", 160, 96, "basic"),
    StampDef("combat/voy-stamp-dao", "voy_stamp_dao.webp", "Overhead Vo Y Stamp - Dao", "Đao", 44, 1.0, 202, "basic", 160, 96, "basic"),
    StampDef("combat/voy-stamp-con", "voy_stamp_con.webp", "Overhead Vo Y Stamp - Con", "Côn", 45, -0.8, 303, "basic", 160, 96, "basic"),
    StampDef("combat/voy-stamp-kiem", "voy_stamp_kiem.webp", "Overhead Vo Y Stamp - Kiem", "Kiếm", 43, 1.2, 404, "basic", 160, 96, "basic"),
    StampDef("combat/voy-stamp-am", "voy_stamp_am.webp", "Overhead Vo Y Stamp - Am", "Ám", 42, -1.2, 505, "basic", 160, 96, "basic", write_stages=("Á", "Ám")),
    StampDef("combat/voy-stamp-cam", "voy_stamp_cam.webp", "Overhead Vo Y Stamp - Cam", "Cầm", 43, 0.8, 606, "basic", 160, 96, "basic"),

    # --- 8 Giang Ho Bespoke [1] Auto Stamps (224x96, word-by-word) ---
    StampDef("combat/voy-stamp-ngu-phong", "voy_stamp_ngu_phong.webp", "Overhead Vo Y Stamp - Ngu Phong", "Ngự Phong", 37, 1.1, 1101, "vo_gh", 224, 96, "bespoke_a"),
    StampDef("combat/voy-stamp-cuong-phong", "voy_stamp_cuong_phong.webp", "Overhead Vo Y Stamp - Cuong Phong", "Cuồng Phong", 35, -1.0, 1102, "vo_gh", 224, 96, "bespoke_a"),
    StampDef("combat/voy-stamp-truy-hon", "voy_stamp_truy_hon.webp", "Overhead Vo Y Stamp - Truy Hon", "Truy Hồn", 37, -1.2, 1103, "vo_gh", 224, 96, "bespoke_a"),
    StampDef("combat/voy-stamp-man-thien", "voy_stamp_man_thien.webp", "Overhead Vo Y Stamp - Man Thien", "Mãn Thiên", 37, 1.0, 1104, "tuyet_venom", 224, 96, "bespoke_a"),
    StampDef("combat/voy-stamp-bao-vu", "voy_stamp_bao_vu.webp", "Overhead Vo Y Stamp - Bao Vu", "Bạo Vũ", 39, -1.1, 1105, "tran_imperial", 224, 96, "bespoke_a"),
    StampDef("combat/voy-stamp-huyen-am", "voy_stamp_huyen_am.webp", "Overhead Vo Y Stamp - Huyen Am", "Huyền Âm", 37, 0.9, 1106, "vo_gh", 224, 96, "bespoke_a"),
    StampDef("combat/voy-stamp-that-luat", "voy_stamp_that_luat.webp", "Overhead Vo Y Stamp - That Luat", "Thất Luật", 37, -0.9, 1107, "tuyet_jade", 224, 96, "bespoke_a"),
    StampDef("combat/voy-stamp-bich-hai", "voy_stamp_bich_hai.webp", "Overhead Vo Y Stamp - Bich Hai", "Bích Hải", 39, 1.0, 1108, "tran_imperial", 224, 96, "bespoke_a"),

    # --- 9 Thieu Lam Bespoke [1] Auto Stamps (224x96, word-by-word) ---
    StampDef("combat/voy-stamp-phuc-ma", "voy_stamp_phuc_ma.webp", "Overhead Vo Y Stamp - Phuc Ma", "Phục Ma", 38, 1.1, 1201, "vo_tl", 224, 96, "bespoke_a"),
    StampDef("combat/voy-stamp-thien-truc", "voy_stamp_thien_truc.webp", "Overhead Vo Y Stamp - Thien Truc", "Thiên Trúc", 36, -1.0, 1202, "tuyet_tl", 224, 96, "bespoke_a"),
    StampDef("combat/voy-stamp-tam-gioi", "voy_stamp_tam_gioi.webp", "Overhead Vo Y Stamp - Tam Gioi", "Tam Giới", 38, 1.1, 1203, "tran_imperial", 224, 96, "bespoke_a"),
    StampDef("combat/voy-stamp-phuc-ho", "voy_stamp_phuc_ho.webp", "Overhead Vo Y Stamp - Phuc Ho", "Phục Hổ", 38, -1.1, 1204, "vo_tl", 224, 96, "bespoke_a"),
    StampDef("combat/voy-stamp-kim-cang", "voy_stamp_kim_cang.webp", "Overhead Vo Y Stamp - Kim Cang", "Kim Cang", 37, 0.9, 1205, "tuyet_tl", 224, 96, "bespoke_b"),
    StampDef("combat/voy-stamp-ban-nhuoc", "voy_stamp_ban_nhuoc.webp", "Overhead Vo Y Stamp - Ban Nhuoc", "Bàn Nhược", 36, -1.0, 1206, "tran_imperial", 224, 96, "bespoke_b"),
    StampDef("combat/voy-stamp-vi-da", "voy_stamp_vi_da.webp", "Overhead Vo Y Stamp - Vi Da", "Vi Đà", 40, 1.0, 1207, "vo_tl", 224, 96, "bespoke_b"),
    StampDef("combat/voy-stamp-phong-ma", "voy_stamp_phong_ma.webp", "Overhead Vo Y Stamp - Phong Ma", "Phong Ma", 37, -1.1, 1208, "tuyet_tl", 224, 96, "bespoke_b"),
    StampDef("combat/voy-stamp-thap-bat", "voy_stamp_thap_bat.webp", "Overhead Vo Y Stamp - Thap Bat", "Thập Bát", 38, 1.0, 1209, "tran_imperial", 224, 96, "bespoke_b"),

    # --- 6 Vo Dang Bespoke [1] Auto Stamps (224x96, word-by-word; Thai Cuc split Kiem vs Quyen) ---
    StampDef("combat/voy-stamp-than-mon", "voy_stamp_than_mon.webp", "Overhead Vo Y Stamp - Nhieu Nhu", "Nhiễu Nhu", 37, 1.2, 1301, "vo_vd", 224, 96, "bespoke_b"),
    StampDef("combat/voy-stamp-chan-vo", "voy_stamp_chan_vo.webp", "Overhead Vo Y Stamp - Chan Vo", "Chân Võ", 38, -1.0, 1302, "tuyet_vd", 224, 96, "bespoke_b"),
    StampDef("combat/voy-stamp-thai-cuc-kiem", "voy_stamp_thai_cuc_kiem.webp", "Overhead Vo Y Stamp - Thai Cuc Kiem", "Thái Cực", 39, 1.3, 1303, "tran_vd_sword", 224, 96, "bespoke_b"),
    StampDef("combat/voy-stamp-mien-chuong", "voy_stamp_mien_chuong.webp", "Overhead Vo Y Stamp - Mien Chuong", "Miên Chưởng", 34, -0.9, 1304, "vo_vd", 224, 96, "bespoke_b"),
    StampDef("combat/voy-stamp-bat-quai", "voy_stamp_bat_quai.webp", "Overhead Vo Y Stamp - Bat Quai", "Bát Quái", 38, 1.0, 1305, "tuyet_vd", 224, 96, "bespoke_b"),
    StampDef("combat/voy-stamp-thai-cuc-quyen", "voy_stamp_thai_cuc_quyen.webp", "Overhead Vo Y Stamp - Thai Cuc Quyen", "Thái Cực", 39, -1.1, 1306, "tran_vd_fist", 224, 96, "bespoke_b"),

    # --- 7 Elevated Climax / Detonation Stamps (240x104, vivid imperial gold-vermilion) ---
    StampDef("combat/voy-stamp-climax-ban-nhuoc", "voy_stamp_climax_ban_nhuoc.webp", "Overhead Vo Y Climax - Ban Nhuoc", "Bàn Nhược", 41, -1.2, 2101, "climax", 240, 104, "climax"),
    StampDef("combat/voy-stamp-climax-thai-cuc", "voy_stamp_climax_thai_cuc.webp", "Overhead Vo Y Climax - Thai Cuc", "Thái Cực", 43, 1.2, 2102, "climax", 240, 104, "climax"),
    StampDef("combat/voy-stamp-climax-trieu-sinh", "voy_stamp_climax_trieu_sinh.webp", "Overhead Vo Y Climax - Trieu Sinh", "Triều Sinh", 41, -1.0, 2103, "climax", 240, 104, "climax"),
    StampDef("combat/voy-stamp-climax-tinh-viem", "voy_stamp_climax_tinh_viem.webp", "Overhead Vo Y Climax - Tinh Viem", "Tịnh Viêm", 42, 1.1, 2104, "climax", 240, 104, "climax"),
    StampDef("combat/voy-stamp-climax-bac-dau", "voy_stamp_climax_bac_dau.webp", "Overhead Vo Y Climax - Bac Dau", "Bắc Đẩu", 43, -1.1, 2105, "climax", 240, 104, "climax"),
    StampDef("combat/voy-stamp-climax-luong-nghi", "voy_stamp_climax_luong_nghi.webp", "Overhead Vo Y Climax - Luong Nghi", "Lưỡng Nghi", 40, 1.0, 2106, "climax", 240, 104, "climax"),
    StampDef("combat/voy-stamp-climax-toai-mach", "voy_stamp_climax_toai_mach.webp", "Overhead Vo Y Climax - Toai Mach", "Toái Mạch", 41, -1.1, 2107, "climax", 240, 104, "climax"),
    StampDef("combat/voy-stamp-climax-phuc-ma-con", "voy_stamp_climax_phuc_ma_con.webp", "Overhead Vo Y Climax - Phuc Ma Con", "Phục Ma", 43, -1.1, 2108, "climax_tl_staff", 240, 104, "climax"),
    StampDef("combat/voy-stamp-climax-thai-cuc-kiem", "voy_stamp_climax_thai_cuc_kiem.webp", "Overhead Vo Y Climax - Thai Cuc Kiem", "Thái Cực", 43, 1.4, 2109, "climax_vd_sword", 240, 104, "climax"),
    StampDef("combat/voy-stamp-climax-thai-cuc-quyen", "voy_stamp_climax_thai_cuc_quyen.webp", "Overhead Vo Y Climax - Thai Cuc Quyen", "Thái Cực", 43, -1.3, 2110, "climax_vd_fist", 240, 104, "climax"),
)


def _rasterize_text_masks(
    text: str,
    font: ImageFont.FreeTypeFont,
    pad_w: int,
    pad_h: int,
    orig_x: int,
    orig_y: int,
    stroke_width: int,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    fill_mask = Image.new("L", (pad_w, pad_h), 0)
    ImageDraw.Draw(fill_mask).text((orig_x, orig_y), text, font=font, anchor="ls", fill=255)

    outline_mask = Image.new("L", (pad_w, pad_h), 0)
    ImageDraw.Draw(outline_mask).text(
        (orig_x, orig_y),
        text,
        font=font,
        anchor="ls",
        fill=255,
        stroke_width=stroke_width,
        stroke_fill=255,
    )

    fill_np = np.array(fill_mask, dtype=np.uint8)
    out_np = np.array(outline_mask, dtype=np.uint8)
    shadow_np = np.zeros_like(out_np)
    shadow_np[1:, 1:] = out_np[:-1, :-1]
    return fill_np, out_np, shadow_np


def _rotate_mask(mask_bool: np.ndarray, tilt_deg: float, pad_w: int, pad_h: int, threshold: int = 96) -> np.ndarray:
    if abs(tilt_deg) <= 0.05:
        return mask_bool.copy()
    m_img = Image.fromarray((mask_bool.astype(np.uint8) * 255), mode="L")
    rot = m_img.rotate(
        tilt_deg,
        resample=Image.Resampling.BILINEAR,
        expand=False,
        center=(pad_w // 2, pad_h // 2),
    )
    return np.array(rot, dtype=np.uint8) >= threshold


def _eval_3stop_gradient(row_t: np.ndarray, pal: StylePalette) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    t0 = np.clip(row_t * 2.0, 0.0, 1.0)
    t1 = np.clip((row_t - 0.5) * 2.0, 0.0, 1.0)
    hi_mask = row_t < 0.5
    out_channels: list[np.ndarray] = []
    for c in range(3):
        c_top = float(pal.top_rgb[c])
        c_mid = float(pal.mid_rgb[c])
        c_bot = float(pal.bot_rgb[c])
        val = np.where(hi_mask, c_top + (c_mid - c_top) * t0, c_mid + (c_bot - c_mid) * t1)
        out_channels.append(np.clip(np.round(val), 0, 255).astype(np.uint8)[:, None])
    return out_channels[0], out_channels[1], out_channels[2]


def _rasterize_full_word_canvas(
    word: str,
    font: ImageFont.FreeTypeFont,
    pal: StylePalette,
    pad_w: int,
    pad_h: int,
    orig_x: int,
    orig_y: int,
    y0_grad: int,
    y1_grad: int,
    tilt_deg: float,
) -> tuple[Image.Image, np.ndarray]:
    fill_np, out_np, shadow_np = _rasterize_text_masks(word, font, pad_w, pad_h, orig_x, orig_y, pal.stroke_width)

    rgba = np.zeros((pad_h, pad_w, 4), dtype=np.uint8)
    rgba[shadow_np >= 90] = (*pal.shadow_rgb, 232)
    rgba[out_np >= 72] = (*pal.outline_rgb, 255)

    # Vertical 3-stop calligraphy pigment gradient locked to full word's vertical range (< 0.96 luma avoids HDR blowout).
    fill_on = fill_np >= 96
    row_t = np.clip((np.arange(pad_h, dtype=np.float32) - y0_grad) / max(1, y1_grad - y0_grad), 0.0, 1.0)
    grad_r, grad_g, grad_b = _eval_3stop_gradient(row_t, pal)
    rgba[fill_on, 0] = np.broadcast_to(grad_r, fill_on.shape)[fill_on]
    rgba[fill_on, 1] = np.broadcast_to(grad_g, fill_on.shape)[fill_on]
    rgba[fill_on, 2] = np.broadcast_to(grad_b, fill_on.shape)[fill_on]
    rgba[fill_on, 3] = 255

    img = Image.fromarray(rgba, mode="RGBA")
    if abs(tilt_deg) > 0.05:
        img = img.rotate(
            tilt_deg,
            resample=Image.Resampling.BICUBIC,
            expand=False,
            center=(pad_w // 2, pad_h // 2),
        )
        arr = np.array(img, dtype=np.uint8)
        arr[arr[:, :, 3] < 76] = 0
        arr[(arr[:, :, 3] >= 76) & (arr[:, :, 3] < 210), 3] = 225
        arr[arr[:, :, 3] >= 210, 3] = 255
        img = Image.fromarray(arr, mode="RGBA")
    return img, fill_on


def _fit_font_size(word: str, initial_size: int, pal: StylePalette, frame_w: int, frame_h: int) -> int:
    max_w = frame_w - 30
    max_h = frame_h - 28
    pad_w, pad_h = max(420, frame_w * 2), max(190, frame_h * 2)
    orig_x, orig_y = 60, pad_h // 2 + 18
    size = initial_size
    while size >= 24:
        font = ImageFont.truetype(FONT_PATH, size)
        _, out_np, _ = _rasterize_text_masks(word, font, pad_w, pad_h, orig_x, orig_y, pal.stroke_width)
        ys, xs = np.nonzero(out_np >= 72)
        if len(xs) > 0:
            w = int(xs.max() - xs.min()) + 6
            h = int(ys.max() - ys.min()) + 6
            if w <= max_w and h <= max_h:
                return size
        size -= 1
    return max(22, size)


def render_word_prefixes(
    word: str,
    font_size: int,
    tilt_deg: float,
    pal: StylePalette,
    frame_w: int,
    frame_h: int,
    stages: Sequence[str] | None = None,
) -> list[Image.Image]:
    """
    Rasterize and rotate the full word ONCE, then reveal progressive writing stages via
    strictly monotonic rotated glyph masks cropped to full_bbox.
    Guarantees 0 lost glyph pixels, 0 lost alpha pixels, and 0 bit-level jitter on written words.
    """
    fitted_size = _fit_font_size(word, font_size, pal, frame_w, frame_h)
    pad_w, pad_h = max(440, frame_w * 2), max(200, frame_h * 2)
    orig_x, orig_y = 64, pad_h // 2 + 18
    font = ImageFont.truetype(FONT_PATH, fitted_size)
    resolved_stages = tuple(stages) if stages else tuple(word[:k] for k in range(1, len(word) + 1))

    full_fill = Image.new("L", (pad_w, pad_h), 0)
    ImageDraw.Draw(full_fill).text((orig_x, orig_y), word, font=font, anchor="ls", fill=255)
    ys, _ = np.nonzero(np.array(full_fill, dtype=np.uint8) >= 96)
    if len(ys) == 0:
        raise RuntimeError(f"Empty fill pixels for {word!r}")
    y0_grad, y1_grad = int(ys.min()), max(int(ys.min()) + 1, int(ys.max()))

    full_img, full_fill_bool = _rasterize_full_word_canvas(
        word, font, pal, pad_w, pad_h, orig_x, orig_y, y0_grad, y1_grad, tilt_deg
    )
    full_bbox = full_img.getbbox()
    if not full_bbox:
        raise RuntimeError(f"Empty glyph bbox for {word!r}")

    full_np = np.array(full_img, dtype=np.uint8)
    full_vis = full_np[:, :, 3] > 0

    prefixes: list[Image.Image] = []
    cum_mask = np.zeros((pad_h, pad_w), dtype=bool)
    for stage_idx, stage_txt in enumerate(resolved_stages):
        if stage_idx == len(resolved_stages) - 1:
            cum_mask = full_vis.copy()
        else:
            p_fill, p_out, p_shadow = _rasterize_text_masks(
                stage_txt, font, pad_w, pad_h, orig_x, orig_y, pal.stroke_width
            )
            p_fill_bool = p_fill >= 96
            p_cov_bool = (p_out >= 72) | (p_shadow >= 90) | p_fill_bool
            rest_fill_bool = full_fill_bool & ~p_fill_bool

            rot_cov = _rotate_mask(p_cov_bool, tilt_deg, pad_w, pad_h, threshold=72)
            rot_rest_fill = _rotate_mask(rest_fill_bool, tilt_deg, pad_w, pad_h, threshold=96)
            stage_mask = rot_cov & ~rot_rest_fill & full_vis
            cum_mask = cum_mask | stage_mask

        stage_rgba = np.zeros_like(full_np)
        stage_rgba[cum_mask] = full_np[cum_mask]
        prefixes.append(Image.fromarray(stage_rgba, mode="RGBA").crop(full_bbox))

    # Hard stationarity + monotonic growth assertions across stages.
    prev_arr: np.ndarray | None = None
    prev_px = 0
    for idx, p_img in enumerate(prefixes):
        arr = np.array(p_img, dtype=np.uint8)
        bright_px = int(np.sum((arr[:, :, 3] >= 240) & (np.max(arr[:, :, :3], axis=-1) >= 120)))
        if bright_px <= prev_px:
            raise RuntimeError(f"Stage {resolved_stages[idx]!r} did not grow glyph pixels ({bright_px} <= {prev_px})")
        if prev_arr is not None:
            prev_vis = prev_arr[:, :, 3] > 0
            lost_alpha = int(np.sum(prev_vis & (arr[:, :, 3] == 0)))
            changed_vis = int(np.sum(prev_vis & np.any(prev_arr != arr, axis=-1)))
            if lost_alpha != 0 or changed_vis != 0:
                raise RuntimeError(
                    f"Stage {resolved_stages[idx - 1]!r}->{resolved_stages[idx]!r} jittered: "
                    f"lost_alpha={lost_alpha}, changed_vis={changed_vis}"
                )
        prev_arr = arr
        prev_px = bright_px
    return prefixes


def build_ink_smear(smear_w: int, smear_h: int, seed: int, pal: StylePalette, frame_w: int, frame_h: int) -> Image.Image:
    """
    Synthesize an organic calligraphic horizontal dry-brush ink swipe matching tag-vo.png DNA:
    slight diagonal brush sweep, undulating scalloped top/bottom bristles, feathered tips, and ink flecks.
    """
    rng = random.Random(seed)
    max_w = frame_w - 14
    max_h = frame_h - 32
    w = max(96, min(max_w, smear_w))
    h = max(44, min(max_h, smear_h))
    arr = np.zeros((h, w, 4), dtype=np.uint8)

    cy = (h - 1) * 0.5
    cx = (w - 1) * 0.5
    tilt_px = -2.2 if (seed % 2 == 1) else 2.2
    tr, tg, tb = pal.smear_tint

    col_half_h = np.zeros(w, dtype=np.float32)
    col_shift_y = np.zeros(w, dtype=np.float32)
    ph1, ph2 = rng.uniform(0, math.tau), rng.uniform(0, math.tau)
    for x in range(w):
        nx_signed = (x - cx) / max(1.0, w * 0.5)
        nx = abs(nx_signed)
        belly = max(0.32, 1.0 - 0.56 * (nx**1.65))
        wave = 0.08 * math.sin(nx_signed * 4.5 + ph1) + 0.05 * math.cos(nx_signed * 9.0 + ph2)
        col_half_h[x] = (h * (0.47 if pal.is_climax else 0.45)) * max(0.24, belly + wave)
        col_shift_y[x] = nx_signed * tilt_px + 1.2 * math.sin(nx_signed * 3.1 + ph1)

    for y in range(h):
        band_jitter = rng.uniform(0.70, 1.08)
        left_bristle_ext = rng.randint(0, 8)
        right_bristle_ext = rng.randint(0, 8)
        row_skip = rng.random()

        for x in range(w):
            nx = abs(x - cx) / max(1.0, w * 0.5)
            local_cy = cy + col_shift_y[x]
            ny = abs(y - local_cy) / max(3.0, col_half_h[x])
            if ny > 1.08:
                continue
            if ny > 0.78 and row_skip < 0.26:
                continue

            tip_limit = 0.94 - 0.10 * ny
            if x < cx and nx > tip_limit - left_bristle_ext / max(20.0, w * 0.5):
                if ny > 0.55 or rng.random() < 0.56:
                    continue
            if x >= cx and nx > tip_limit - right_bristle_ext / max(20.0, w * 0.5):
                if ny > 0.55 or rng.random() < 0.56:
                    continue

            if nx > 0.62:
                gap_prob = (nx - 0.62) * 1.30 + max(0.0, ny - 0.30) * 0.68
                if rng.random() < gap_prob * 0.46:
                    continue

            core_strength = max(0.0, 1.0 - (ny**1.8)) * (1.0 - 0.45 * (nx**2.1)) * band_jitter
            if core_strength < 0.24:
                continue

            if core_strength > 0.66:
                tone = rng.randint(10, 16)
                arr[y, x] = (min(255, tone + tr), min(255, tone + tg), min(255, tone + tb), 255)
            elif core_strength > 0.42:
                tone = rng.randint(18, 26)
                arr[y, x] = (min(255, tone + tr), min(255, tone + tg), min(255, tone + tb), 246)
            else:
                tone = rng.randint(26, 38)
                arr[y, x] = (min(255, tone + tr), min(255, tone + tg), min(255, tone + tb), 216)

    splatters = [
        (rng.randint(2, 6), rng.randint(h - 10, h - 5), 2),
        (max(1, min(w - 4, rng.randint(w - 8, w - 3))), rng.randint(3, 8), 2),
        (rng.randint(9, 17), rng.randint(3, 6), 1),
        (max(1, min(w - 3, rng.randint(w - 17, w - 9))), rng.randint(h - 7, h - 4), 1),
    ]
    for sx, sy, sz in splatters:
        if 0 <= sx < w - sz and 0 <= sy < h - sz:
            arr[sy : sy + sz, sx : sx + sz] = (14 + tr, 15 + tg, 20 + tb, 234)

    # Restrained 1px outer dry-brush tier-tinted feather for silhouette contrast on both day & night stone.
    solid = arr[:, :, 3] >= 210
    dilated = solid.copy()
    dilated[1:, :] |= solid[:-1, :]
    dilated[:-1, :] |= solid[1:, :]
    dilated[:, 1:] |= solid[:, :-1]
    dilated[:, :-1] |= solid[:, 1:]
    rim_candidates = dilated & (arr[:, :, 3] == 0)
    rim_ys, rim_xs = np.nonzero(rim_candidates)
    rim_prob = 0.88 if pal.is_climax else 0.72
    rr, rg, rb = pal.rim_rgb
    ra_lo, ra_hi = pal.rim_alpha
    for ry, rx in zip(rim_ys.tolist(), rim_xs.tolist()):
        if 1 <= rx < w - 1 and 1 <= ry < h - 1 and rng.random() < rim_prob:
            arr[ry, rx] = (rr, rg, rb, rng.randint(ra_lo, ra_hi))

    # Subtle imperial gold-leaf / cinnabar seal flecks inside climax smears (non-blooming).
    if pal.is_climax:
        ar, ag, ab = pal.accent_rgb
        for _ in range(10):
            fx = rng.randint(10, w - 11)
            fy = rng.randint(6, h - 7)
            if arr[fy, fx, 3] >= 210:
                arr[fy, fx] = (ar, ag, ab, rng.randint(155, 205))

    return Image.fromarray(arr, mode="RGBA")


def sweep_ink_smear(smear_base: Image.Image, progress: float, seed: int, frame_idx: int) -> Image.Image:
    if progress >= 0.999:
        return smear_base.copy()

    arr = np.array(smear_base, dtype=np.uint8)
    h, w, _ = arr.shape
    front_x = progress * w
    half_h = max(1.0, (h - 1) * 0.5)
    lead_zone = 9.0

    for y in range(h):
        vy = (y - half_h) / half_h
        slant_x = -vy * 3.8
        belly_lead = 3.0 * max(0.0, 1.0 - vy * vy)
        row_rng = random.Random(seed * 97 + y * 29 + frame_idx * 13)
        hair_ext = row_rng.uniform(4.0, 9.0) if row_rng.random() < 0.28 else row_rng.uniform(-2.5, 3.8)
        row_cut = front_x + slant_x + belly_lead + hair_ext

        cut_int = int(math.floor(row_cut))
        if cut_int < 0:
            arr[y, :] = 0
            continue
        if cut_int + 1 < w:
            arr[y, cut_int + 1 :] = 0

        zone_start = max(0, int(math.floor(row_cut - lead_zone)))
        zone_end = min(w - 1, cut_int)
        for x in range(zone_start, zone_end + 1):
            if arr[y, x, 3] == 0:
                continue
            taper = max(0.0, min(1.0, (row_cut - x) / lead_zone))
            if taper < 0.72 and row_rng.random() > (0.32 + 0.68 * taper):
                arr[y, x] = 0
            elif taper < 0.65:
                arr[y, x, 3] = max(168, int(round(arr[y, x, 3] * (0.72 + 0.28 * taper))))

    base_alpha = np.array(smear_base, dtype=np.uint8)[:, :, 3]
    tip_rng = random.Random(seed * 131 + frame_idx * 41)
    tip_x_base = int(round(front_x))
    droplets = (
        (tip_x_base + tip_rng.randint(4, 8), max(4, int(h * 0.32) + tip_rng.randint(-2, 2)), 2),
        (tip_x_base + tip_rng.randint(5, 10), min(h - 6, int(h * 0.64) + tip_rng.randint(-2, 2)), 1),
        (tip_x_base + tip_rng.randint(2, 6), min(h - 6, int(h * 0.74)), 1),
    )
    for dx, dy, sz in droplets:
        if 2 <= dx < w - sz - 1 and 2 <= dy < h - sz - 1:
            if np.all(base_alpha[dy : dy + sz, dx : dx + sz] > 0):
                arr[dy : dy + sz, dx : dx + sz] = (14, 16, 22, 226)

    return Image.fromarray(arr, mode="RGBA")


def apply_bayer_dissolve(img: Image.Image, keep_prob: float, phase: int = 0) -> Image.Image:
    if keep_prob >= 0.999:
        return img
    arr = np.array(img, dtype=np.uint8)
    h, w, _ = arr.shape
    tile = np.tile(np.roll(BAYER_4X4, shift=phase, axis=1), (math.ceil(h / 4), math.ceil(w / 4)))[:h, :w]
    alpha_norm = arr[:, :, 3].astype(np.float32) / 255.0
    local_keep = np.clip(keep_prob * (0.65 + 0.55 * alpha_norm), 0.0, 1.0)
    arr[tile > local_keep] = 0
    return Image.fromarray(arr, mode="RGBA")


def draw_ambient_ink_motes(
    canvas: Image.Image, frame_idx: int, smear_w: int, smear_h: int, seed: int, pal: StylePalette
) -> None:
    if frame_idx not in (5, 6, 7, 8, 9, 10):
        return
    if not pal.is_climax and frame_idx == 5:
        return
    frame_w, frame_h = canvas.size
    cx, cy = frame_w // 2, frame_h // 2
    rng = random.Random(seed + 77)
    overlay = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)

    half_w = smear_w // 2
    half_h = smear_h // 2
    rise = max(0, (frame_idx - (5 if pal.is_climax else 6)) * 2)
    alpha_mul = 1.0 if frame_idx <= 8 else (0.75 if frame_idx == 9 else 0.45)
    mote_offsets = (
        (-half_w // 2 - 4, -half_h - 1),
        (5, -half_h - 3),
        (half_w // 2 + 2, -half_h),
        (-half_w // 4, -half_h - 4),
    )
    mote_count = 4 if pal.is_climax else (2 if frame_idx == 6 else 3)
    mr, mg, mb = pal.mote_rgb
    for i in range(mote_count):
        ox, oy = mote_offsets[i]
        mx = cx + ox + (i - 1) * rng.randint(1, 2)
        my = max(3, cy + oy - rise)
        if 2 <= mx < frame_w - 3 and 2 <= my < frame_h - 3:
            a_dark = int(round(195 * alpha_mul))
            a_pale = int(round(195 * alpha_mul))
            d.rectangle([mx, my, mx + 1, my + 1], fill=(16, 14, 20, a_dark))
            d.point((mx, my), fill=(mr, mg, mb, a_pale))

    canvas.alpha_composite(overlay)


def scale_global_alpha(img: Image.Image, alpha_mul: float) -> Image.Image:
    if alpha_mul >= 0.999:
        return img
    arr = np.array(img, dtype=np.uint8)
    arr[:, :, 3] = np.clip(np.round(arr[:, :, 3].astype(np.float32) * alpha_mul), 0, 255).astype(np.uint8)
    return Image.fromarray(arr, mode="RGBA")


def extract_individual_letters(prefixes: Sequence[Image.Image]) -> list[tuple[Image.Image, tuple[int, int, int, int]]]:
    letters: list[tuple[Image.Image, tuple[int, int, int, int]]] = []
    prev_vis: np.ndarray | None = None
    for idx, p_img in enumerate(prefixes):
        arr = np.array(p_img, dtype=np.uint8)
        vis = arr[:, :, 3] > 0
        delta_mask = vis if prev_vis is None else (vis & ~prev_vis)
        delta_arr = np.zeros_like(arr)
        delta_arr[delta_mask] = arr[delta_mask]
        delta_img = Image.fromarray(delta_arr, mode="RGBA")
        bbox = delta_img.getbbox()
        if not bbox:
            raise RuntimeError(f"Empty isolated glyph bbox at stage {idx}")
        letters.append((delta_img.crop(bbox), bbox))
        prev_vis = vis
    return letters


def scale_dropping_letter(letter_img: Image.Image, scale: float = 1.25) -> Image.Image:
    nw = max(2, int(round(letter_img.width * scale)))
    nh = max(2, int(round(letter_img.height * scale)))
    scaled = letter_img.resize((nw, nh), resample=Image.Resampling.BICUBIC)
    arr = np.array(scaled, dtype=np.uint8)
    arr[arr[:, :, 3] < 80] = 0
    arr[(arr[:, :, 3] >= 80) & (arr[:, :, 3] < 205), 3] = 220
    arr[arr[:, :, 3] >= 205, 3] = 255
    return Image.fromarray(arr, mode="RGBA")


def draw_seal_slam_splatter(
    canvas: Image.Image,
    letter_box_canvas: tuple[int, int, int, int],
    seed: int,
    stage_idx: int,
    pal: StylePalette,
) -> None:
    frame_w, frame_h = canvas.size
    lx0, _ly0, lx1, ly1 = letter_box_canvas
    rng = random.Random(seed * 31 + stage_idx * 17 + 7)
    overlay = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)

    mid_x = (lx0 + lx1) // 2
    foot_y = min(frame_h - 5, ly1 - 1)
    ar, ag, ab = pal.accent_rgb
    rr, rg, rb = pal.rim_rgb
    droplets = [
        (lx0 - rng.randint(3, 5), foot_y + rng.randint(-1, 2), 2, (12, 14, 20, 240)),
        (lx1 + rng.randint(1, 3), foot_y + rng.randint(-1, 2), 2, (12, 14, 20, 240)),
        (lx0 - rng.randint(1, 3), foot_y - rng.randint(3, 5), 1, (16, 18, 26, 220)),
        (lx1 + rng.randint(1, 3), foot_y - rng.randint(3, 5), 1, (16, 18, 26, 220)),
        (mid_x + rng.randint(-3, 3), foot_y + rng.randint(2, 4), 1, (14, 16, 22, 225)),
        (lx0 - rng.randint(4, 6), foot_y - rng.randint(1, 3), 1, (ar, ag, ab, 205)),
        (lx1 + rng.randint(3, 5), foot_y - rng.randint(1, 3), 1, (ar, ag, ab, 205)),
    ]
    if pal.is_climax:
        droplets.extend(
            [
                (lx0 - rng.randint(5, 8), foot_y + rng.randint(-3, 1), 2, (rr, rg, rb, 225)),
                (lx1 + rng.randint(3, 6), foot_y + rng.randint(-3, 1), 2, (rr, rg, rb, 225)),
                (mid_x + rng.randint(-8, 8), foot_y + rng.randint(2, 5), 2, (ar, ag, ab, 215)),
            ]
        )
    for dx, dy, sz, col in droplets:
        if 2 <= dx <= frame_w - 2 - sz and 2 <= dy <= frame_h - 2 - sz:
            d.rectangle([dx, dy, dx + sz - 1, dy + sz - 1], fill=col)

    canvas.alpha_composite(overlay)


def build_stamp_sheet(defn: StampDef) -> tuple[np.ndarray, list[Image.Image]]:
    pal = PALETTES[defn.palette_id]
    frame_w, frame_h = defn.frame_w, defn.frame_h
    cx, cy = frame_w // 2, frame_h // 2

    stages = defn.resolved_stages()
    prefixes = render_word_prefixes(defn.word, defn.font_size, defn.tilt_deg, pal, frame_w, frame_h, stages)
    letters = extract_individual_letters(prefixes)
    word_full = prefixes[-1]
    smear_base = build_ink_smear(
        word_full.width + (44 if pal.is_climax else 36),
        max(46, word_full.height + (16 if pal.is_climax else 12)),
        defn.seed,
        pal,
        frame_w,
        frame_h,
    )

    stage_len = len(stages)
    if 2 + stage_len > 8:
        raise RuntimeError(f"Word {defn.word!r} has too many stages ({stage_len}) for 12-frame seal-drop")

    timeline: list[tuple[float, int, int | None, int | None, int, float, float, float]] = [
        (0.52, 0, None, None, 0, 1.00, 1.00, 1.00),
        (1.00, 0, None, None, 0, 1.00, 1.00, 1.00),
    ]
    for f_idx in range(2, 9):
        step = f_idx - 2
        if step < stage_len:
            locked = step
            dropping = step
            slammed = (step - 1) if step >= 1 else None
            timeline.append((1.00, locked, dropping, slammed, 0, 1.00, 1.00, 1.00))
        elif step == stage_len:
            timeline.append((1.00, stage_len, None, stage_len - 1, 0, 1.00, 1.00, 1.00))
        else:
            timeline.append((1.00, stage_len, None, None, 0, 1.00, 1.00, 1.00))

    timeline.extend(
        [
            (1.00, stage_len, None, None, 0, 0.96, 0.78, 0.94),
            (1.00, stage_len, None, None, -2, 0.76, 0.44, 0.58),
            (1.00, stage_len, None, None, -4, 0.42, 0.18, 0.24),
        ]
    )
    assert len(timeline) == FRAME_COUNT

    frames: list[Image.Image] = []
    sheet = Image.new("RGBA", (frame_w * COLS, frame_h * ROWS), (0, 0, 0, 0))

    sx_base = cx - smear_base.width // 2
    sy_base = cy - smear_base.height // 2
    wx_base = cx - word_full.width // 2
    wy_base = cy - word_full.height // 2

    prefix_glyph_coords: list[tuple[np.ndarray, np.ndarray]] = []
    for p_img in prefixes:
        p_arr = np.array(p_img, dtype=np.uint8)
        iy, ix = np.nonzero((p_arr[:, :, 3] >= 240) & (np.max(p_arr[:, :, :3], axis=-1) >= 120))
        prefix_glyph_coords.append((iy + wy_base, ix + wx_base))

    for f_idx, (smear_sweep, locked_count, dropping_idx, slammed_idx, dy, alpha_mul, smear_keep, word_keep) in enumerate(timeline):
        frame = Image.new("RGBA", (frame_w, frame_h), (0, 0, 0, 0))

        smear = sweep_ink_smear(smear_base, smear_sweep, defn.seed, f_idx)
        smear = apply_bayer_dissolve(smear, smear_keep, phase=f_idx)
        sy = sy_base + dy
        if sx_base < 2 or sy < 2 or sx_base + smear.width > frame_w - 2 or sy + smear.height > frame_h - 2:
            raise RuntimeError(
                f"{defn.word} smear f{f_idx} exceeds safe canvas bounds: "
                f"box=({sx_base},{sy},{sx_base + smear.width},{sy + smear.height}) in {frame_w}x{frame_h}"
            )
        frame.alpha_composite(smear, (sx_base, sy))

        if slammed_idx is not None:
            _, (bx0, by0, bx1, by1) = letters[slammed_idx]
            draw_seal_slam_splatter(
                frame,
                (wx_base + bx0, wy_base + by0, wx_base + bx1, wy_base + by1),
                defn.seed,
                slammed_idx,
                pal,
            )

        if locked_count > 0:
            word_cur = prefixes[locked_count - 1]
            word_cur = apply_bayer_dissolve(word_cur, word_keep, phase=f_idx + 2)
            wy = wy_base + dy
            if wx_base < 2 or wy < 2 or wx_base + word_cur.width > frame_w - 2 or wy + word_cur.height > frame_h - 2:
                raise RuntimeError(
                    f"{defn.word} word f{f_idx} exceeds safe canvas bounds: "
                    f"box=({wx_base},{wy},{wx_base + word_cur.width},{wy + word_cur.height}) in {frame_w}x{frame_h}"
                )
            frame.alpha_composite(word_cur, (wx_base, wy))

        if dropping_idx is not None:
            glyph_img, (bx0, by0, bx1, by1) = letters[dropping_idx]
            drop_scale = 1.28 if pal.is_climax else 1.25
            drop_img = scale_dropping_letter(glyph_img, scale=drop_scale)
            cx_letter = wx_base + (bx0 + bx1) * 0.5
            cy_letter = wy_base + (by0 + by1) * 0.5
            drop_x = int(round(cx_letter - drop_img.width * 0.5))
            drop_y = int(round(cy_letter - drop_img.height * 0.5 - 10))
            drop_x = max(2, min(frame_w - 2 - drop_img.width, drop_x))
            drop_y = max(2, min(frame_h - 2 - drop_img.height, drop_y))
            frame.alpha_composite(drop_img, (drop_x, drop_y))

        draw_ambient_ink_motes(frame, f_idx, smear_base.width, smear_base.height, defn.seed, pal)

        if alpha_mul < 0.999:
            frame = scale_global_alpha(frame, alpha_mul)

        f_arr = np.array(frame, dtype=np.uint8)
        border_max = max(
            int(f_arr[0, :, 3].max()),
            int(f_arr[-1, :, 3].max()),
            int(f_arr[:, 0, 3].max()),
            int(f_arr[:, -1, 3].max()),
        )
        if border_max != 0:
            raise RuntimeError(f"{defn.word} f{f_idx} has non-zero border alpha={border_max}")

        if locked_count > 0 and f_idx <= 8:
            iy, ix = prefix_glyph_coords[locked_count - 1]
            missing = int(np.sum(f_arr[iy, ix, 3] < 220))
            if missing != 0:
                raise RuntimeError(f"{defn.word} f{f_idx} lost {missing} locked glyph pixels!")

        frames.append(frame)
        c, r = f_idx % COLS, f_idx // COLS
        sheet.paste(frame, (c * frame_w, r * frame_h))

    out_path = os.path.join(FX_DIR, defn.sheet)
    sheet.save(out_path, format="WEBP", lossless=True, method=6)
    byte_size = os.path.getsize(out_path)
    print(
        f"[BAKED] {defn.sheet:36s} {frame_w}x{frame_h} ({defn.palette_id:14s}) "
        f"{word_full.width}x{word_full.height} ({len(stages)} stages), {byte_size} bytes"
    )
    return np.array(sheet, dtype=np.uint8), frames


def update_fx_manifest(entries: list[dict[str, object]]) -> None:
    with open(MANIFEST_PATH, "r", encoding="utf-8") as fh:
        manifest = json.load(fh)

    kept = [e for e in manifest["effects"] if not str(e.get("id", "")).startswith("combat/voy-")]
    kept.extend(entries)
    manifest["effects"] = kept
    manifest["count"] = len(kept)

    with open(MANIFEST_PATH, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(manifest, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    print(f"[MANIFEST] Updated fx-manifest.json: count={manifest['count']}")


def remove_legacy_sheets() -> None:
    removed = 0
    for name in LEGACY_SHEETS:
        p = os.path.join(FX_DIR, name)
        if os.path.exists(p):
            os.remove(p)
            removed += 1
    print(f"[CLEANUP] Removed {removed} legacy voy_*.webp sheets")


def load_ui_font(size: int):
    for p in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arial.ttf",
    ):
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def build_contact_sheet(
    rows: Sequence[tuple[StampDef, list[Image.Image]]],
    out_path: str,
    sample_frames: Sequence[int] = (0, 2, 3, 4, 6, 10),
) -> None:
    """Export crisp readable day+night contact strips for visual QA inspection."""
    if not rows:
        return
    os.makedirs(ARTIFACT_DIR, exist_ok=True)
    cell_w = max(defn.frame_w for defn, _ in rows)
    cell_h = max(defn.frame_h for defn, _ in rows)
    hdr_h = 24
    strip_h = cell_h * 2
    row_h = hdr_h + strip_h
    cols = len(sample_frames)
    sheet = Image.new("RGB", (cell_w * cols, len(rows) * row_h), (18, 20, 26))
    draw = ImageDraw.Draw(sheet)
    font = load_ui_font(12)

    bg_light = (212, 206, 192)
    bg_dark = (22, 26, 36)

    for r_idx, (defn, frames) in enumerate(rows):
        y0 = r_idx * row_h
        draw.rectangle([0, y0, cell_w * cols - 1, y0 + hdr_h - 1], fill=(28, 32, 42))
        draw.text(
            (8, y0 + 4),
            f"{defn.word} ({defn.fx_id}) | {defn.palette_id} | {defn.frame_w}x{defn.frame_h} 12f@16fps",
            font=font,
            fill=(242, 224, 172),
        )
        ox = (cell_w - defn.frame_w) // 2
        oy = (cell_h - defn.frame_h) // 2
        for c_idx, f_idx in enumerate(sample_frames):
            x0 = c_idx * cell_w
            frame = frames[f_idx]
            top_cell = Image.new("RGBA", (cell_w, cell_h), bg_light + (255,))
            top_cell.alpha_composite(frame, (ox, oy))
            bot_cell = Image.new("RGBA", (cell_w, cell_h), bg_dark + (255,))
            bot_cell.alpha_composite(frame, (ox, oy))
            sheet.paste(top_cell.convert("RGB"), (x0, y0 + hdr_h))
            sheet.paste(bot_cell.convert("RGB"), (x0, y0 + hdr_h + cell_h))
            draw.line([(x0, y0 + hdr_h), (x0, y0 + row_h - 1)], fill=(65, 72, 88), width=1)
            draw.text((x0 + 4, y0 + hdr_h + 2), f"f{f_idx}", font=font, fill=(45, 45, 55))

    sheet.save(out_path)
    print(f"[CONTACT SHEET] Saved {out_path} ({sheet.width}x{sheet.height})")


def main() -> None:
    os.makedirs(FX_DIR, exist_ok=True)
    remove_legacy_sheets()

    manifest_entries: list[dict[str, object]] = []
    grouped_rows: dict[str, list[tuple[StampDef, list[Image.Image]]]] = {
        "basic": [],
        "bespoke_a": [],
        "bespoke_b": [],
        "climax": [],
    }

    for defn in STAMP_DEFS:
        _, frames = build_stamp_sheet(defn)
        sheet_path = os.path.join(FX_DIR, defn.sheet)
        manifest_entries.append(
            {
                "id": defn.fx_id,
                "name": defn.name,
                "category": "combat",
                "sheet": defn.sheet,
                "frameWidth": defn.frame_w,
                "frameHeight": defn.frame_h,
                "frameCount": FRAME_COUNT,
                "cols": COLS,
                "rows": ROWS,
                "imageWidth": defn.frame_w * COLS,
                "imageHeight": defn.frame_h * ROWS,
                "fps": FPS,
                "loop": False,
                "pivot": [defn.frame_w // 2, defn.frame_h // 2],
                "bytes": os.path.getsize(sheet_path),
                "mitAttribution": "HiepKhachHanh UTM-Ong-Do-Gia Calligraphy Stamp",
            }
        )
        grouped_rows[defn.group].append((defn, frames))

    update_fx_manifest(manifest_entries)
    build_contact_sheet(grouped_rows["basic"], os.path.join(ARTIFACT_DIR, "voy_stamp_contact_sheet_basic.png"))
    build_contact_sheet(grouped_rows["bespoke_a"], os.path.join(ARTIFACT_DIR, "voy_stamp_contact_sheet_23_a.png"))
    build_contact_sheet(grouped_rows["bespoke_b"], os.path.join(ARTIFACT_DIR, "voy_stamp_contact_sheet_23_b.png"))
    build_contact_sheet(grouped_rows["climax"], os.path.join(ARTIFACT_DIR, "voy_stamp_contact_sheet_climax.png"))
    build_contact_sheet(grouped_rows["climax"], os.path.join(ARTIFACT_DIR, "voy_stamp_contact_sheet.png"))


if __name__ == "__main__":
    main()
