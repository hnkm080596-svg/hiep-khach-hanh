#!/usr/bin/env python3
"""Generate all 42 canonical Wuxia Heart Method & Martial Skill manual icons (256x256 RGBA).

Extracts ultra-clean transparent RGBA cutouts from the 8 master scroll and codex
illustrations, applies selective painterly color grading by sect, tier, and Five
Nature (yin/rou/yang/gang/du), adds nature-tinted qi halos for higher tiers,
paints authentic vertical brush calligraphy onto open handscroll parchment,
stamps crisp calligraphic chops + miniature engraved weapon crests (zero giant
beige boxes, zero top-right badge collisions), validates parity against
portedXinfaDataset.json & wuxiaChrome.ts, and emits a 41-book contact sheet.
"""

from __future__ import annotations

import argparse
import collections
import json
import math
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SCROLLS_SHEET = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\manual_masters_scrolls_1796796998041.jpg"
)
DEFAULT_CODICES_SHEET = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\manual_masters_codices_1796797006784.jpg"
)
DEFAULT_CONTACT_SHEET = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\ui_polish_v2_proofs\04_41_books_contact_sheet.png"
)
DEFAULT_OUT_DIR = REPO_ROOT / "public" / "assets" / "ui" / "wuxia-ui" / "xinfa" / "books"
DEFAULT_FONT_PATH = REPO_ROOT / "public" / "assets" / "fonts" / "UTM-Ong-Do-Gia-Regular.ttf"
LABEL_FONT_PATH = REPO_ROOT / "public" / "assets" / "fonts" / "source-serif-4" / "bold.ttf"
DATASET_PATH = REPO_ROOT / "src" / "data" / "xinfa" / "portedXinfaDataset.json"
CHROME_TS_PATH = REPO_ROOT / "src" / "ui" / "wuxiaChrome.ts"

WORK_SIZE = 512
FINAL_SIZE = 256

# Master grid quadrants: (sheet_key, row, col, kind)
MASTER_QUADRANTS: dict[str, tuple[str, int, int, str]] = {
    "torn_folio": ("scrolls", 0, 0, "scroll"),
    "bamboo_slip": ("scrolls", 0, 1, "scroll"),
    "twin_roller": ("scrolls", 1, 0, "scroll"),
    "leather_jade": ("scrolls", 1, 1, "scroll"),
    "shaolin_sutra": ("codices", 0, 0, "codex"),
    "wudang_taiji": ("codices", 0, 1, "codex"),
    "jianghu_wave": ("codices", 1, 0, "codex"),
    "imperial_dragon": ("codices", 1, 1, "codex"),
}

# Five Nature luminous aura palettes (yin/rou/yang/gang/du)
NATURE_AURA_PALETTES: dict[str, tuple[tuple[int, int, int], tuple[int, int, int]]] = {
    "yin": ((96, 134, 246), (168, 138, 255)),
    "rou": ((72, 224, 198), (156, 250, 228)),
    "yang": ((255, 204, 88), (255, 152, 56)),
    "gang": ((248, 128, 54), (228, 72, 46)),
    "du": ((66, 222, 128), (138, 246, 168)),
}


@dataclass(frozen=True)
class ManualVisualSpec:
    scroll_id: str
    title: str
    category: str  # "heart_method" | "martial_skill"
    sect: str  # "none" | "thieu_lam" | "vo_dang"
    tier: int  # 1..5
    pianxiang: str  # "yin" | "rou" | "yang" | "gang" | "du"
    weapon: str  # "none" | "quyen" | "kiem" | "dao" | "con" | "amkhi" | "amluat" | "agile"
    master_kind: str
    hue_shift_deg: float
    sat_mult: float
    val_mult: float
    tint_rgb: tuple[int, int, int] | None
    tint_strength: float
    accent_hue_deg: float
    accent_sat_mult: float
    accent_val_mult: float
    aura_strength: float
    seal_char: str
    seal_style: str  # "ink_slate" | "cinnabar" | "jade" | "imperial_gold" | "violet_ink"
    seal_corner: str  # "br" | "parchment"


MANUAL_SPECS: tuple[ManualVisualSpec, ...] = (
    # --- 15 Heart Methods (Tam Phap Noi Cong) ---
    ManualVisualSpec(
        scroll_id="co_ban_noi_cong",
        title="Co Ban Noi Cong",
        category="heart_method",
        sect="none",
        tier=1,
        pianxiang="yang",
        weapon="none",
        master_kind="torn_folio",
        hue_shift_deg=0.0,
        sat_mult=0.90,
        val_mult=1.02,
        tint_rgb=(226, 212, 184),
        tint_strength=0.14,
        accent_hue_deg=0.0,
        accent_sat_mult=0.90,
        accent_val_mult=0.95,
        aura_strength=0.0,
        seal_char="Cơ",
        seal_style="ink_slate",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="thieu_lam_thien_tong_van_thu",
        title="Thien Tong Van Thu",
        category="heart_method",
        sect="thieu_lam",
        tier=2,
        pianxiang="gang",
        weapon="none",
        master_kind="shaolin_sutra",
        hue_shift_deg=10.0,
        sat_mult=0.96,
        val_mult=1.02,
        tint_rgb=(218, 142, 46),
        tint_strength=0.22,
        accent_hue_deg=4.0,
        accent_sat_mult=0.98,
        accent_val_mult=1.02,
        aura_strength=0.0,
        seal_char="Tông",
        seal_style="cinnabar",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="thieu_lam_kim_chung_trao",
        title="Kim Chung Trao",
        category="heart_method",
        sect="thieu_lam",
        tier=3,
        pianxiang="gang",
        weapon="none",
        master_kind="leather_jade",
        hue_shift_deg=-4.0,
        sat_mult=0.88,
        val_mult=0.76,
        tint_rgb=(114, 62, 28),
        tint_strength=0.40,
        accent_hue_deg=8.0,
        accent_sat_mult=1.35,
        accent_val_mult=1.08,
        aura_strength=0.28,
        seal_char="Kim",
        seal_style="cinnabar",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="thieu_lam_cuu_duong_cong",
        title="Thieu Lam Cuu Duong",
        category="heart_method",
        sect="thieu_lam",
        tier=4,
        pianxiang="yang",
        weapon="none",
        master_kind="shaolin_sutra",
        hue_shift_deg=-12.0,
        sat_mult=1.32,
        val_mult=1.06,
        tint_rgb=(248, 86, 26),
        tint_strength=0.34,
        accent_hue_deg=6.0,
        accent_sat_mult=1.20,
        accent_val_mult=1.08,
        aura_strength=0.48,
        seal_char="Cửu",
        seal_style="imperial_gold",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="thieu_lam_dich_can_kinh",
        title="Dich Can Kinh",
        category="heart_method",
        sect="thieu_lam",
        tier=5,
        pianxiang="gang",
        weapon="none",
        master_kind="imperial_dragon",
        hue_shift_deg=0.0,
        sat_mult=0.30,
        val_mult=0.72,
        tint_rgb=(22, 20, 18),
        tint_strength=0.75,
        accent_hue_deg=4.0,
        accent_sat_mult=1.28,
        accent_val_mult=1.12,
        aura_strength=0.64,
        seal_char="Dịch",
        seal_style="imperial_gold",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="vo_dang_noi_dan_tam_phap",
        title="Thieu Duong Noi Dan",
        category="heart_method",
        sect="vo_dang",
        tier=2,
        pianxiang="rou",
        weapon="none",
        master_kind="twin_roller",
        hue_shift_deg=8.0,
        sat_mult=1.10,
        val_mult=1.04,
        tint_rgb=(78, 178, 136),
        tint_strength=0.34,
        accent_hue_deg=0.0,
        accent_sat_mult=1.00,
        accent_val_mult=1.02,
        aura_strength=0.0,
        seal_char="Đan",
        seal_style="jade",
        seal_corner="parchment",
    ),
    ManualVisualSpec(
        scroll_id="vo_dang_cuu_duong_cong",
        title="Vo Dang Cuu Duong",
        category="heart_method",
        sect="vo_dang",
        tier=3,
        pianxiang="yang",
        weapon="none",
        master_kind="wudang_taiji",
        hue_shift_deg=28.0,
        sat_mult=1.38,
        val_mult=0.90,
        tint_rgb=(44, 102, 184),
        tint_strength=0.46,
        accent_hue_deg=-94.0,
        accent_sat_mult=1.36,
        accent_val_mult=1.08,
        aura_strength=0.32,
        seal_char="Chân",
        seal_style="imperial_gold",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="vo_dang_thai_cuc_than_cong",
        title="Thai Cuc Than Cong",
        category="heart_method",
        sect="vo_dang",
        tier=4,
        pianxiang="rou",
        weapon="none",
        master_kind="wudang_taiji",
        hue_shift_deg=-18.0,
        sat_mult=1.24,
        val_mult=0.98,
        tint_rgb=(64, 168, 152),
        tint_strength=0.44,
        accent_hue_deg=0.0,
        accent_sat_mult=0.95,
        accent_val_mult=1.06,
        aura_strength=0.46,
        seal_char="Thái",
        seal_style="jade",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="vo_dang_thuan_duong_vo_cuc",
        title="Thuan Duong Vo Cuc",
        category="heart_method",
        sect="vo_dang",
        tier=5,
        pianxiang="yang",
        weapon="none",
        master_kind="imperial_dragon",
        hue_shift_deg=182.0,
        sat_mult=1.42,
        val_mult=1.55,
        tint_rgb=(46, 98, 218),
        tint_strength=0.78,
        accent_hue_deg=2.0,
        accent_sat_mult=1.18,
        accent_val_mult=1.10,
        aura_strength=0.64,
        seal_char="Thuần",
        seal_style="imperial_gold",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="giang_ho_thai_huyen_than_cong",
        title="Thai Huyen Kinh",
        category="heart_method",
        sect="none",
        tier=5,
        pianxiang="gang",
        weapon="none",
        master_kind="imperial_dragon",
        hue_shift_deg=175.0,
        sat_mult=0.18,
        val_mult=1.38,
        tint_rgb=(142, 152, 168),
        tint_strength=0.72,
        accent_hue_deg=0.0,
        accent_sat_mult=0.30,
        accent_val_mult=1.08,
        aura_strength=0.60,
        seal_char="Huyền",
        seal_style="ink_slate",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="giang_ho_bac_minh_than_cong",
        title="Bac Minh Than Cong",
        category="heart_method",
        sect="none",
        tier=5,
        pianxiang="yin",
        weapon="none",
        master_kind="jianghu_wave",
        hue_shift_deg=0.0,
        sat_mult=0.16,
        val_mult=0.66,
        tint_rgb=(28, 36, 52),
        tint_strength=0.74,
        accent_hue_deg=0.0,
        accent_sat_mult=0.22,
        accent_val_mult=1.22,
        aura_strength=0.64,
        seal_char="Minh",
        seal_style="cinnabar",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="giang_ho_van_doc_chan_kinh",
        title="Van Doc Chan Kinh",
        category="heart_method",
        sect="none",
        tier=3,
        pianxiang="du",
        weapon="none",
        master_kind="jianghu_wave",
        hue_shift_deg=108.0,
        sat_mult=1.38,
        val_mult=0.98,
        tint_rgb=(152, 38, 132),
        tint_strength=0.54,
        accent_hue_deg=110.0,
        accent_sat_mult=1.38,
        accent_val_mult=1.08,
        aura_strength=0.34,
        seal_char="Độc",
        seal_style="violet_ink",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="giang_ho_huyen_am_tam_phap",
        title="Huyen Am Tam Phap",
        category="heart_method",
        sect="none",
        tier=3,
        pianxiang="yin",
        weapon="none",
        master_kind="twin_roller",
        hue_shift_deg=76.0,
        sat_mult=1.30,
        val_mult=0.78,
        tint_rgb=(46, 36, 128),
        tint_strength=0.64,
        accent_hue_deg=0.0,
        accent_sat_mult=0.88,
        accent_val_mult=0.98,
        aura_strength=0.32,
        seal_char="Âm",
        seal_style="violet_ink",
        seal_corner="parchment",
    ),
    ManualVisualSpec(
        scroll_id="giang_ho_thien_nhan_quyet",
        title="Thien Nhan Quyet",
        category="heart_method",
        sect="none",
        tier=3,
        pianxiang="rou",
        weapon="none",
        master_kind="bamboo_slip",
        hue_shift_deg=48.0,
        sat_mult=0.78,
        val_mult=0.90,
        tint_rgb=(76, 136, 86),
        tint_strength=0.46,
        accent_hue_deg=142.0,
        accent_sat_mult=0.95,
        accent_val_mult=0.96,
        aura_strength=0.28,
        seal_char="Nhận",
        seal_style="jade",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="giang_ho_than_chieu_cong",
        title="Than Chieu Kinh",
        category="heart_method",
        sect="none",
        tier=4,
        pianxiang="yang",
        weapon="none",
        master_kind="leather_jade",
        hue_shift_deg=-18.0,
        sat_mult=1.34,
        val_mult=1.02,
        tint_rgb=(192, 54, 34),
        tint_strength=0.46,
        accent_hue_deg=-84.0,
        accent_sat_mult=0.45,
        accent_val_mult=1.12,
        aura_strength=0.48,
        seal_char="Chiếu",
        seal_style="cinnabar",
        seal_corner="br",
    ),
    # --- 10 Thieu Lam Bi Kip Vo Hoc (Martial Skill Manuals) ---
    ManualVisualSpec(
        scroll_id="bk_tl_phuc_ma_dao",
        title="Phuc Ma Dao Phap",
        category="martial_skill",
        sect="thieu_lam",
        tier=2,
        pianxiang="gang",
        weapon="dao",
        master_kind="bamboo_slip",
        hue_shift_deg=-16.0,
        sat_mult=1.22,
        val_mult=0.90,
        tint_rgb=(176, 82, 36),
        tint_strength=0.42,
        accent_hue_deg=8.0,
        accent_sat_mult=1.18,
        accent_val_mult=0.95,
        aura_strength=0.0,
        seal_char="Đao",
        seal_style="cinnabar",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="bk_tl_thien_truc_tuyet_dao",
        title="Thien Truc Tuyet Dao",
        category="martial_skill",
        sect="thieu_lam",
        tier=3,
        pianxiang="yang",
        weapon="dao",
        master_kind="shaolin_sutra",
        hue_shift_deg=-22.0,
        sat_mult=1.28,
        val_mult=0.92,
        tint_rgb=(188, 38, 38),
        tint_strength=0.44,
        accent_hue_deg=-10.0,
        accent_sat_mult=1.10,
        accent_val_mult=0.96,
        aura_strength=0.28,
        seal_char="Trúc",
        seal_style="cinnabar",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="bk_tl_tam_gioi_quy_thien",
        title="Tam Gioi Quy Thien",
        category="martial_skill",
        sect="thieu_lam",
        tier=5,
        pianxiang="yang",
        weapon="dao",
        master_kind="imperial_dragon",
        hue_shift_deg=-24.0,
        sat_mult=1.45,
        val_mult=1.60,
        tint_rgb=(214, 38, 28),
        tint_strength=0.80,
        accent_hue_deg=0.0,
        accent_sat_mult=1.20,
        accent_val_mult=1.10,
        aura_strength=0.64,
        seal_char="Quy",
        seal_style="cinnabar",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="bk_tl_la_han_quyen",
        title="La Han Phuc Ho",
        category="martial_skill",
        sect="thieu_lam",
        tier=2,
        pianxiang="gang",
        weapon="quyen",
        master_kind="torn_folio",
        hue_shift_deg=-14.0,
        sat_mult=1.36,
        val_mult=0.94,
        tint_rgb=(218, 134, 58),
        tint_strength=0.48,
        accent_hue_deg=-10.0,
        accent_sat_mult=1.30,
        accent_val_mult=0.92,
        aura_strength=0.0,
        seal_char="Hổ",
        seal_style="cinnabar",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="bk_tl_dai_luc_kim_cang_chuong",
        title="Dai Luc Kim Cang",
        category="martial_skill",
        sect="thieu_lam",
        tier=3,
        pianxiang="gang",
        weapon="quyen",
        master_kind="leather_jade",
        hue_shift_deg=24.0,
        sat_mult=1.34,
        val_mult=1.10,
        tint_rgb=(236, 174, 48),
        tint_strength=0.46,
        accent_hue_deg=12.0,
        accent_sat_mult=1.28,
        accent_val_mult=1.10,
        aura_strength=0.32,
        seal_char="Cang",
        seal_style="imperial_gold",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="bk_tl_ban_nhuoc_chuong",
        title="Ban Nhuoc Chuong",
        category="martial_skill",
        sect="thieu_lam",
        tier=5,
        pianxiang="yang",
        weapon="quyen",
        master_kind="twin_roller",
        hue_shift_deg=-138.0,
        sat_mult=1.34,
        val_mult=0.98,
        tint_rgb=(196, 48, 24),
        tint_strength=0.64,
        accent_hue_deg=-6.0,
        accent_sat_mult=1.18,
        accent_val_mult=1.08,
        aura_strength=0.64,
        seal_char="Bàn",
        seal_style="cinnabar",
        seal_corner="parchment",
    ),
    ManualVisualSpec(
        scroll_id="bk_tl_vi_da_con",
        title="Vi Da Tao Duong",
        category="martial_skill",
        sect="thieu_lam",
        tier=2,
        pianxiang="gang",
        weapon="con",
        master_kind="bamboo_slip",
        hue_shift_deg=-8.0,
        sat_mult=0.46,
        val_mult=0.72,
        tint_rgb=(98, 74, 52),
        tint_strength=0.48,
        accent_hue_deg=24.0,
        accent_sat_mult=0.92,
        accent_val_mult=0.90,
        aura_strength=0.0,
        seal_char="Đà",
        seal_style="ink_slate",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="bk_tl_phong_ma_truong",
        title="Phong Ma Toan Truong",
        category="martial_skill",
        sect="thieu_lam",
        tier=3,
        pianxiang="gang",
        weapon="con",
        master_kind="jianghu_wave",
        hue_shift_deg=170.0,
        sat_mult=1.24,
        val_mult=0.94,
        tint_rgb=(172, 68, 36),
        tint_strength=0.52,
        accent_hue_deg=-14.0,
        accent_sat_mult=1.22,
        accent_val_mult=1.06,
        aura_strength=0.30,
        seal_char="Ma",
        seal_style="cinnabar",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="bk_tl_phuc_ma_thap_bat_con",
        title="Phuc Ma Thap Bat Con",
        category="martial_skill",
        sect="thieu_lam",
        tier=5,
        pianxiang="gang",
        weapon="con",
        master_kind="shaolin_sutra",
        hue_shift_deg=-26.0,
        sat_mult=1.18,
        val_mult=0.80,
        tint_rgb=(122, 26, 22),
        tint_strength=0.54,
        accent_hue_deg=-4.0,
        accent_sat_mult=1.26,
        accent_val_mult=1.06,
        aura_strength=0.62,
        seal_char="Côn",
        seal_style="imperial_gold",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="bk_tl_nhat_vi_do_giang",
        title="Nhat Vi Do Giang",
        category="martial_skill",
        sect="thieu_lam",
        tier=3,
        pianxiang="gang",
        weapon="agile",
        master_kind="twin_roller",
        hue_shift_deg=-104.0,
        sat_mult=1.24,
        val_mult=1.08,
        tint_rgb=(234, 174, 52),
        tint_strength=0.58,
        accent_hue_deg=0.0,
        accent_sat_mult=1.06,
        accent_val_mult=1.06,
        aura_strength=0.30,
        seal_char="Vĩ",
        seal_style="imperial_gold",
        seal_corner="parchment",
    ),
    # --- 7 Vo Dang Bi Kip Vo Hoc (Martial Skill Manuals) ---
    ManualVisualSpec(
        scroll_id="bk_vd_than_mon_thap_tam_kiem",
        title="Nhieu Nhu Chi Kiem",
        category="martial_skill",
        sect="vo_dang",
        tier=2,
        pianxiang="rou",
        weapon="kiem",
        master_kind="bamboo_slip",
        hue_shift_deg=155.0,
        sat_mult=0.86,
        val_mult=0.96,
        tint_rgb=(88, 152, 186),
        tint_strength=0.50,
        accent_hue_deg=182.0,
        accent_sat_mult=1.08,
        accent_val_mult=1.04,
        aura_strength=0.0,
        seal_char="Kiếm",
        seal_style="jade",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="bk_vd_chan_vo_that_tiet_kiem",
        title="Chan Vo That Tiet Kiem",
        category="martial_skill",
        sect="vo_dang",
        tier=4,
        pianxiang="yang",
        weapon="kiem",
        master_kind="jianghu_wave",
        hue_shift_deg=20.0,
        sat_mult=1.34,
        val_mult=1.14,
        tint_rgb=(36, 108, 214),
        tint_strength=0.56,
        accent_hue_deg=0.0,
        accent_sat_mult=1.32,
        accent_val_mult=1.12,
        aura_strength=0.48,
        seal_char="Võ",
        seal_style="imperial_gold",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="bk_vd_thai_cuc_kiem",
        title="Thai Cuc Kiem Phap",
        category="martial_skill",
        sect="vo_dang",
        tier=5,
        pianxiang="rou",
        weapon="kiem",
        master_kind="wudang_taiji",
        hue_shift_deg=14.0,
        sat_mult=0.64,
        val_mult=1.22,
        tint_rgb=(218, 240, 248),
        tint_strength=0.42,
        accent_hue_deg=0.0,
        accent_sat_mult=0.55,
        accent_val_mult=1.14,
        aura_strength=0.64,
        seal_char="Cực",
        seal_style="imperial_gold",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="bk_vd_mien_chuong",
        title="Vo Dang Mien Chuong",
        category="martial_skill",
        sect="vo_dang",
        tier=2,
        pianxiang="rou",
        weapon="quyen",
        master_kind="torn_folio",
        hue_shift_deg=168.0,
        sat_mult=0.76,
        val_mult=1.02,
        tint_rgb=(156, 198, 210),
        tint_strength=0.46,
        accent_hue_deg=176.0,
        accent_sat_mult=0.92,
        accent_val_mult=1.04,
        aura_strength=0.0,
        seal_char="Miên",
        seal_style="jade",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="bk_vd_bat_quai_du_than_chuong",
        title="Bat Quai Du Than",
        category="martial_skill",
        sect="vo_dang",
        tier=3,
        pianxiang="yang",
        weapon="quyen",
        master_kind="leather_jade",
        hue_shift_deg=194.0,
        sat_mult=1.12,
        val_mult=0.90,
        tint_rgb=(54, 82, 156),
        tint_strength=0.52,
        accent_hue_deg=-70.0,
        accent_sat_mult=1.18,
        accent_val_mult=1.08,
        aura_strength=0.30,
        seal_char="Quái",
        seal_style="imperial_gold",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="bk_vd_thai_cuc_quyen",
        title="Thai Cuc Quyen",
        category="martial_skill",
        sect="vo_dang",
        tier=5,
        pianxiang="rou",
        weapon="quyen",
        master_kind="wudang_taiji",
        hue_shift_deg=-18.0,
        sat_mult=1.24,
        val_mult=0.72,
        tint_rgb=(20, 74, 72),
        tint_strength=0.58,
        accent_hue_deg=0.0,
        accent_sat_mult=1.05,
        accent_val_mult=1.10,
        aura_strength=0.64,
        seal_char="Quyền",
        seal_style="jade",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="bk_vd_the_van_tung",
        title="The Van Tung",
        category="martial_skill",
        sect="vo_dang",
        tier=3,
        pianxiang="rou",
        weapon="agile",
        master_kind="twin_roller",
        hue_shift_deg=42.0,
        sat_mult=1.22,
        val_mult=1.12,
        tint_rgb=(118, 204, 248),
        tint_strength=0.54,
        accent_hue_deg=0.0,
        accent_sat_mult=0.80,
        accent_val_mult=1.08,
        aura_strength=0.32,
        seal_char="Vân",
        seal_style="jade",
        seal_corner="parchment",
    ),
    # --- 10 Giang Ho Bi Kip Vo Hoc (Martial Skill Manuals) ---
    ManualVisualSpec(
        scroll_id="giang_ho_ngu_phong_kiem_quyet",
        title="Ngu Phong Kiem Quyet",
        category="martial_skill",
        sect="none",
        tier=2,
        pianxiang="rou",
        weapon="kiem",
        master_kind="jianghu_wave",
        hue_shift_deg=-34.0,
        sat_mult=1.18,
        val_mult=1.02,
        tint_rgb=(42, 148, 96),
        tint_strength=0.46,
        accent_hue_deg=-6.0,
        accent_sat_mult=1.08,
        accent_val_mult=1.02,
        aura_strength=0.0,
        seal_char="Phong",
        seal_style="jade",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="giang_ho_cuong_phong_dao_phap",
        title="Cuong Phong Dao Phap",
        category="martial_skill",
        sect="none",
        tier=2,
        pianxiang="gang",
        weapon="dao",
        master_kind="leather_jade",
        hue_shift_deg=180.0,
        sat_mult=0.25,
        val_mult=0.82,
        tint_rgb=(76, 82, 92),
        tint_strength=0.52,
        accent_hue_deg=0.0,
        accent_sat_mult=0.48,
        accent_val_mult=0.92,
        aura_strength=0.0,
        seal_char="Cuồng",
        seal_style="ink_slate",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="giang_ho_huyen_am_tieu_phap",
        title="Huyen Am Tieu Phap",
        category="martial_skill",
        sect="none",
        tier=2,
        pianxiang="yin",
        weapon="amluat",
        master_kind="bamboo_slip",
        hue_shift_deg=188.0,
        sat_mult=1.05,
        val_mult=0.78,
        tint_rgb=(48, 66, 134),
        tint_strength=0.58,
        accent_hue_deg=210.0,
        accent_sat_mult=1.10,
        accent_val_mult=0.96,
        aura_strength=0.0,
        seal_char="Tiêu",
        seal_style="violet_ink",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="giang_ho_truy_hon_doc_tieu",
        title="Truy Hon Doc Tieu",
        category="martial_skill",
        sect="none",
        tier=2,
        pianxiang="du",
        weapon="amkhi",
        master_kind="torn_folio",
        hue_shift_deg=62.0,
        sat_mult=0.72,
        val_mult=0.80,
        tint_rgb=(98, 128, 78),
        tint_strength=0.48,
        accent_hue_deg=76.0,
        accent_sat_mult=0.85,
        accent_val_mult=0.84,
        aura_strength=0.0,
        seal_char="Truy",
        seal_style="jade",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="giang_ho_man_thien_hoa_vu",
        title="Man Thien Hoa Vu",
        category="martial_skill",
        sect="none",
        tier=3,
        pianxiang="du",
        weapon="amkhi",
        master_kind="twin_roller",
        hue_shift_deg=124.0,
        sat_mult=1.32,
        val_mult=1.00,
        tint_rgb=(196, 56, 146),
        tint_strength=0.60,
        accent_hue_deg=0.0,
        accent_sat_mult=0.96,
        accent_val_mult=1.06,
        aura_strength=0.34,
        seal_char="Hoa",
        seal_style="violet_ink",
        seal_corner="parchment",
    ),
    ManualVisualSpec(
        scroll_id="giang_ho_bao_vu_le_hoa_cham",
        title="Bao Vu Le Hoa Cham",
        category="martial_skill",
        sect="none",
        tier=5,
        pianxiang="du",
        weapon="amkhi",
        master_kind="imperial_dragon",
        hue_shift_deg=96.0,
        sat_mult=1.36,
        val_mult=1.48,
        tint_rgb=(36, 168, 92),
        tint_strength=0.76,
        accent_hue_deg=0.0,
        accent_sat_mult=1.16,
        accent_val_mult=1.10,
        aura_strength=0.66,
        seal_char="Lê",
        seal_style="jade",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="giang_ho_that_luat_doan_hon_tieu",
        title="That Luat Doan Hon",
        category="martial_skill",
        sect="none",
        tier=3,
        pianxiang="yin",
        weapon="amluat",
        master_kind="jianghu_wave",
        hue_shift_deg=56.0,
        sat_mult=1.22,
        val_mult=0.80,
        tint_rgb=(42, 34, 118),
        tint_strength=0.58,
        accent_hue_deg=160.0,
        accent_sat_mult=0.82,
        accent_val_mult=1.06,
        aura_strength=0.34,
        seal_char="Luật",
        seal_style="violet_ink",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="giang_ho_bich_hai_trieu_sinh_khuc",
        title="Bich Hai Trieu Sinh",
        category="martial_skill",
        sect="none",
        tier=5,
        pianxiang="yin",
        weapon="amluat",
        master_kind="twin_roller",
        hue_shift_deg=34.0,
        sat_mult=1.38,
        val_mult=0.92,
        tint_rgb=(20, 74, 174),
        tint_strength=0.62,
        accent_hue_deg=0.0,
        accent_sat_mult=1.12,
        accent_val_mult=1.08,
        aura_strength=0.62,
        seal_char="Bích",
        seal_style="imperial_gold",
        seal_corner="parchment",
    ),
    ManualVisualSpec(
        scroll_id="giang_ho_kim_nhan_cong",
        title="Kim Nhan Cong",
        category="martial_skill",
        sect="none",
        tier=2,
        pianxiang="rou",
        weapon="agile",
        master_kind="bamboo_slip",
        hue_shift_deg=10.0,
        sat_mult=1.24,
        val_mult=1.08,
        tint_rgb=(228, 180, 62),
        tint_strength=0.34,
        accent_hue_deg=12.0,
        accent_sat_mult=1.18,
        accent_val_mult=1.06,
        aura_strength=0.0,
        seal_char="Nhạn",
        seal_style="imperial_gold",
        seal_corner="br",
    ),
    ManualVisualSpec(
        scroll_id="giang_ho_lang_ba_vi_bo",
        title="Lang Ba Vi Bo",
        category="martial_skill",
        sect="none",
        tier=5,
        pianxiang="rou",
        weapon="agile",
        master_kind="twin_roller",
        hue_shift_deg=-10.0,
        sat_mult=1.40,
        val_mult=1.12,
        tint_rgb=(36, 232, 188),
        tint_strength=0.58,
        accent_hue_deg=-10.0,
        accent_sat_mult=1.18,
        accent_val_mult=1.10,
        aura_strength=0.66,
        seal_char="Lăng",
        seal_style="jade",
        seal_corner="parchment",
    ),
)


def _flood_from_seeds(cand: np.ndarray, seeds: list[tuple[int, int]]) -> np.ndarray:
    h, w = cand.shape
    vis = np.zeros((h, w), dtype=bool)
    dq: collections.deque[tuple[int, int]] = collections.deque()
    for y, x in seeds:
        if 0 <= y < h and 0 <= x < w and cand[y, x] and not vis[y, x]:
            vis[y, x] = True
            dq.append((y, x))
    while dq:
        cy, cx = dq.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and cand[ny, nx] and not vis[ny, nx]:
                vis[ny, nx] = True
                dq.append((ny, nx))
    return vis


def extract_master_cutout(quad_rgb: np.ndarray, kind: str) -> Image.Image:
    """Extract ultra-clean transparent RGBA cutout with border floodfill and matte despill."""
    h, w, _ = quad_rgb.shape
    mn = quad_rgb.min(axis=2)
    mx = quad_rgb.max(axis=2)
    sat = mx - mn
    lum = quad_rgb.mean(axis=2)

    border_seeds: list[tuple[int, int]] = []
    for x in range(w):
        border_seeds.append((0, x))
        border_seeds.append((h - 1, x))
    for y in range(h):
        border_seeds.append((y, 0))
        border_seeds.append((y, w - 1))

    if kind == "scroll":
        bg_white = (mn >= 224.0) & (sat <= 20.0)
        bg = _flood_from_seeds(bg_white, border_seeds)
        dil = np.asarray(Image.fromarray((bg.astype(np.uint8) * 255), "L").filter(ImageFilter.MaxFilter(5)), dtype=np.uint8) > 0
        bg |= dil & (mn >= 188.0) & (sat <= 12.0)
    else:
        # 1. Outer white studio canvas (stops safely outside white pearl/silver highlights)
        bg_white = (mn >= 228.0) & (sat <= 16.0)
        bg = _flood_from_seeds(bg_white, border_seeds)
        # 2. Flood neutral grey drop shadow (sat <= 10.5 preserves pearl sat=14+ and cream tassel)
        bg = _flood_from_seeds(bg | ((mn >= 148.0) & (sat <= 10.5)), border_seeds)
        # 3. Clear enclosed neutral gaps strictly inside tassel-to-spine pocket (never touching cover at x >= 112+...)
        yy_q, xx_q = np.mgrid[0:h, 0:w]
        max_pocket_x = 96.0 + (yy_q - 250.0) * 0.68
        in_pocket_roi = (yy_q >= 246) & (yy_q <= 428) & (xx_q >= 72) & (xx_q <= max_pocket_x)
        # Exclude wudang_taiji pearl interior (y=288..314, x=78..103) from seed generation
        in_pearl_roi = (yy_q >= 288) & (yy_q <= 314) & (xx_q >= 78) & (xx_q <= 103)
        pocket_seeds_mask = in_pocket_roi & (~in_pearl_roi) & (mn >= 200.0) & (sat <= 10.0) & (~bg)
        ys_p, xs_p = np.where(pocket_seeds_mask)
        if len(ys_p) > 0:
            gap_zone = in_pocket_roi & (~in_pearl_roi) & (mn >= 148.0) & (sat <= 11.5)
            bg |= _flood_from_seeds(gap_zone, list(zip(ys_p.tolist(), xs_p.tolist())))

    fg_solid = ~bg
    fg_img = Image.fromarray((fg_solid.astype(np.uint8) * 255), mode="L")
    eroded1 = np.asarray(fg_img.filter(ImageFilter.MinFilter(3)), dtype=np.uint8) > 0

    # Spread solid interior colors outward 3 passes to despill edge AA pixels
    spread = np.where(eroded1[:, :, None], quad_rgb, 0.0)
    mask_s = eroded1.astype(np.float32)
    for _ in range(3):
        s_img = Image.fromarray(np.clip(spread, 0, 255).astype(np.uint8), "RGB").filter(ImageFilter.GaussianBlur(1.1))
        m_img = Image.fromarray(np.clip(mask_s * 255.0, 0, 255).astype(np.uint8), "L").filter(
            ImageFilter.GaussianBlur(1.1)
        )
        m_arr = np.maximum(np.asarray(m_img, dtype=np.float32) / 255.0, 1e-4)
        spread = np.where(
            eroded1[:, :, None],
            quad_rgb,
            np.clip(np.asarray(s_img, dtype=np.float32) / m_arr[:, :, None], 0, 255),
        )
        mask_s = np.where(eroded1, 1.0, np.clip(m_arr * 2.0, 0, 1))

    # Feather ONLY outer fg_rim pixels; strip bright neutral studio-shadow stipple cleanly
    bg_ref = 248.0 if kind == "scroll" else 232.0
    fg_lum = np.clip(spread.mean(axis=2), 10.0, 195.0)
    est_alpha = np.clip((bg_ref - lum) / np.maximum(bg_ref - fg_lum, 24.0), 0.12, 1.0)
    fg_rim = fg_solid & (~eroded1)
    # Remove any 1px outer studio-shadow fringe (bright & low-sat) clinging outside dark ink contour
    is_outer_shadow_stipple = fg_rim & (lum > 168.0) & (sat < 18.0)
    rim_rgb = np.where(
        (lum > 175.0)[:, :, None] & (spread.mean(axis=2) < 165.0)[:, :, None],
        spread,
        quad_rgb * 0.40 + spread * 0.60,
    )
    alpha = np.where(eroded1, 1.0, np.where(fg_rim & (~is_outer_shadow_stipple), est_alpha, 0.0))
    alpha = np.where(alpha < 0.12, 0.0, alpha)

    out_rgb = np.where(eroded1[:, :, None], quad_rgb, rim_rgb)
    rgba = np.dstack([out_rgb, alpha * 255.0])
    rgba_u8 = np.clip(np.round(rgba), 0, 255).astype(np.uint8)
    rgba_u8[rgba_u8[:, :, 3] == 0, :3] = 0
    return Image.fromarray(rgba_u8, mode="RGBA")


def load_master_cutouts(scrolls_path: Path, codices_path: Path) -> dict[str, Image.Image]:
    """Slice and normalize all 8 master cutouts onto centered 512x512 RGBA canvases."""
    if not scrolls_path.exists():
        raise FileNotFoundError(f"Missing scrolls master sheet: {scrolls_path}")
    if not codices_path.exists():
        raise FileNotFoundError(f"Missing codices master sheet: {codices_path}")

    sheets = {
        "scrolls": np.asarray(Image.open(scrolls_path).convert("RGB"), dtype=np.float32),
        "codices": np.asarray(Image.open(codices_path).convert("RGB"), dtype=np.float32),
    }

    cutouts: dict[str, Image.Image] = {}
    for master_key, (sheet_key, row, col, kind) in MASTER_QUADRANTS.items():
        arr = sheets[sheet_key]
        qh, qw = arr.shape[0] // 2, arr.shape[1] // 2
        quad = arr[row * qh : (row + 1) * qh, col * qw : (col + 1) * qw]
        raw_cut = extract_master_cutout(quad, kind)
        bbox = raw_cut.getbbox()
        if bbox is None:
            raise RuntimeError(f"Empty cutout extracted for {master_key}")
        cropped = raw_cut.crop(bbox)
        target_span = 428.0
        sc = min(target_span / float(cropped.width), target_span / float(cropped.height))
        nw = max(1, int(round(cropped.width * sc)))
        nh = max(1, int(round(cropped.height * sc)))
        resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (WORK_SIZE, WORK_SIZE), (0, 0, 0, 0))
        canvas.alpha_composite(resized, ((WORK_SIZE - nw) // 2, (WORK_SIZE - nh) // 2))
        cutouts[master_key] = canvas
    return cutouts


def _rgb_to_hsv_np(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    r, g, b = rgb[:, :, 0] / 255.0, rgb[:, :, 1] / 255.0, rgb[:, :, 2] / 255.0
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    df = mx - mn
    h = np.zeros_like(mx)
    nz = df > 1e-6
    mr = nz & (mx == r)
    mg = nz & (mx == g) & (~mr)
    mb = nz & (~mr) & (~mg)
    h[mr] = ((g[mr] - b[mr]) / df[mr]) % 6.0
    h[mg] = ((b[mg] - r[mg]) / df[mg]) + 2.0
    h[mb] = ((r[mb] - g[mb]) / df[mb]) + 4.0
    h = h / 6.0
    s = np.where(mx > 1e-6, df / np.maximum(mx, 1e-6), 0.0)
    return h, s, mx


def _hsv_to_rgb_np(h: np.ndarray, s: np.ndarray, v: np.ndarray) -> np.ndarray:
    h6 = (h % 1.0) * 6.0
    i = np.floor(h6).astype(np.int32)
    f = h6 - i
    p = v * (1.0 - s)
    q = v * (1.0 - f * s)
    t = v * (1.0 - (1.0 - f) * s)
    i_mod = i % 6
    r = np.choose(i_mod, [v, q, p, p, t, v])
    g = np.choose(i_mod, [t, v, v, q, p, p])
    b = np.choose(i_mod, [p, p, t, v, v, q])
    return np.stack([r, g, b], axis=2) * 255.0


def _apply_selective_color_grade(base_img: Image.Image, spec: ManualVisualSpec) -> Image.Image:
    """Apply painterly HSV hue-shift and regional tint while keeping pages and dark ink natural."""
    arr = np.asarray(base_img, dtype=np.float32)
    rgb = arr[:, :, :3]
    alpha = arr[:, :, 3]
    h, s, v = _rgb_to_hsv_np(rgb)

    yy, xx = np.mgrid[0:WORK_SIZE, 0:WORK_SIZE].astype(np.float32)
    nx = xx / float(WORK_SIZE)
    ny = yy / float(WORK_SIZE)

    ink_keep = np.clip((v - 0.10) / 0.14, 0.0, 1.0)
    is_accent_w = np.zeros_like(v, dtype=np.float32)
    if spec.master_kind in ("shaolin_sutra", "wudang_taiji", "jianghu_wave", "imperial_dragon"):
        # Cream page block sits strictly along lower-right edge (warm tan hue, never cool silver/teal cover)
        is_page_zone = (nx + ny > 1.24) & (nx > 0.48) & (ny > 0.50) & (h >= 0.05) & (h <= 0.14) & (s >= 0.12) & (s <= 0.42) & (v > 0.40)
        protect_paper = np.where(is_page_zone, 0.06, 1.0)
        # Hanging tassel sits strictly left of spine boundary (x < 92 + (y - 255) * 0.72)
        tassel_bound_x = 92.0 + (yy - 255.0) * 0.72
        is_tassel = (yy >= 242.0) & (xx <= tassel_bound_x)
        if spec.master_kind == "imperial_dragon":
            is_gold_dragon = (s > 0.22) & (h >= 0.06) & (h <= 0.18) & (v > 0.28)
            is_accent = is_tassel | is_gold_dragon
            is_accent_w = is_accent.astype(np.float32)
        elif spec.master_kind == "wudang_taiji":
            # Smooth continuous silver-emboss weight avoids hard diagonal sheen lines on cover
            silver_w = np.clip((0.14 - s) / 0.10, 0.0, 1.0) * np.clip((v - 0.50) / 0.16, 0.0, 1.0) * (~is_page_zone)
            is_accent = is_tassel | (silver_w > 0.5)
            is_accent_w = np.maximum(is_tassel.astype(np.float32), silver_w)
        else:
            is_gold_or_silver = (s > 0.36) & (h > 0.08) & (h < 0.18) & (v > 0.50)
            is_accent = is_tassel | (is_gold_or_silver if spec.master_kind != "shaolin_sutra" else is_tassel)
            is_accent_w = is_accent.astype(np.float32)
    elif spec.master_kind == "twin_roller":
        fg_alpha = alpha > 128.0
        parch_cand = fg_alpha & (h >= 0.04) & (h <= 0.18) & (s <= 0.48) & (v >= 0.34)
        parch_seed = _flood_from_seeds(parch_cand, [(255, 260), (240, 260), (270, 250)])
        parch_dil = np.asarray(
            Image.fromarray((parch_seed.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(3)),
            dtype=np.uint8,
        ) > 0
        is_center_parch = parch_dil & fg_alpha
        protect_paper = np.where(is_center_parch, 0.0, 1.0)
        knob_d = np.minimum(
            np.minimum(np.hypot(xx - 286.0, yy - 76.0), np.hypot(xx - 66.0, yy - 336.0)),
            np.minimum(np.hypot(xx - 450.0, yy - 141.0), np.hypot(xx - 250.0, yy - 428.0)),
        )
        knob_cand = fg_alpha & (~is_center_parch) & (knob_d <= 30.0) & (
            ((h >= 0.19) & (h <= 0.37) & (s <= 0.38) & (v >= 0.34))
            | ((s <= 0.16) & (v >= 0.62))
        )
        knob_mask = _flood_from_seeds(
            knob_cand,
            [(74, 286), (334, 68), (140, 448), (428, 250)],
        )
        knob_dil = np.asarray(
            Image.fromarray((knob_mask.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(3)),
            dtype=np.uint8,
        ) > 0
        is_jade_knobs = knob_dil & fg_alpha & (~is_center_parch) & (knob_d <= 31.0)
        # Keep bronze roller collars warm gold/silver without turning neon green
        is_gold_collar = (~is_center_parch) & (~is_jade_knobs) & (h >= 0.05) & (h <= 0.17) & (s >= 0.22)
        is_accent = is_jade_knobs | is_gold_collar
    elif spec.master_kind == "leather_jade":
        protect_paper = np.ones_like(v)
        is_accent = (h >= 0.20) & (h <= 0.48) & (v > 0.38)
    elif spec.master_kind == "bamboo_slip":
        protect_paper = np.ones_like(v)
        is_accent = (h < 0.055) | (h > 0.90)
    else:
        protect_paper = np.clip(1.0 - (v - 0.76) * 1.4, 0.35, 1.0)
        is_accent = np.zeros_like(v, dtype=bool)
        is_accent_w = np.zeros_like(v, dtype=np.float32)

    if spec.master_kind not in ("shaolin_sutra", "wudang_taiji", "jianghu_wave", "imperial_dragon"):
        is_accent_w = is_accent.astype(np.float32)

    hue_delta = (spec.accent_hue_deg * is_accent_w + spec.hue_shift_deg * (1.0 - is_accent_w)) / 360.0
    sat_factor = spec.accent_sat_mult * is_accent_w + spec.sat_mult * (1.0 - is_accent_w)
    val_factor = spec.accent_val_mult * is_accent_w + spec.val_mult * (1.0 - is_accent_w)

    h_new = (h + hue_delta * protect_paper) % 1.0
    s_new = np.clip(s * (1.0 + (sat_factor - 1.0) * protect_paper), 0.0, 1.0)
    v_new = np.clip(v * (1.0 + (val_factor - 1.0) * protect_paper), 0.0, 1.0)
    graded = _hsv_to_rgb_np(h_new, s_new, v_new)

    if spec.tint_rgb is not None and spec.tint_strength > 0.0:
        tint = np.array(spec.tint_rgb, dtype=np.float32)[None, None, :]
        lum_norm = np.clip(v_new, 0.0, 1.0)[:, :, None]
        if spec.master_kind == "imperial_dragon" and spec.val_mult > 1.05:
            # Lift dark cloth weave so vibrant crimson/sapphire/emerald/silver T5 tomes read boldly
            tinted = np.clip(graded * 0.42 + tint * np.maximum(lum_norm * 1.15, 0.34), 0.0, 255.0)
        else:
            tinted = np.clip(graded * (0.45 + 0.75 * (tint / 255.0)) + tint * 0.16 * lum_norm, 0.0, 255.0)
        blend_w = spec.tint_strength * ink_keep * protect_paper * (1.0 - is_accent_w)
        graded = graded * (1.0 - blend_w[:, :, None]) + tinted * blend_w[:, :, None]

    # Subtle authentic Xuan paper wash on twin_roller open parchment (keeps rollers distinct too)
    if spec.master_kind == "twin_roller" and spec.tint_rgb is not None:
        parch_tint = np.array(spec.tint_rgb, dtype=np.float32)[None, None, :]
        is_open_parch = (protect_paper < 0.1) & (alpha > 10.0)
        w_wash = np.where(is_open_parch, 0.16, 0.0)[:, :, None]
        graded = graded * (1.0 - w_wash) + parch_tint * w_wash

    out = np.dstack([graded, alpha])
    out = np.clip(np.round(out), 0, 255).astype(np.uint8)
    out[out[:, :, 3] == 0, :3] = 0
    return Image.fromarray(out, mode="RGBA")


def _paint_twin_roller_parchment_ink(canvas: Image.Image, spec: ManualVisualSpec) -> None:
    """Paint delicate organic Wuxia brush calligraphy columns onto the open scroll of twin_roller manuals."""
    if spec.master_kind != "twin_roller":
        return
    ink_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ink_layer)
    rng = np.random.default_rng(abs(hash(spec.scroll_id)) % (2**31))
    # Gentle tapered ink brush glyphs arranged in 2 classical columns aligned with the scroll perspective
    for col_idx, (bx, by) in enumerate(((266, 184), (222, 212))):
        steps = 5 if col_idx == 0 else 4
        for s_i in range(steps):
            cx = bx - s_i * 11
            cy = by + s_i * 14
            # Small expressive brush character clusters (2-3 crisp intersecting strokes)
            dx1 = int(rng.integers(7, 13))
            dy1 = int(rng.integers(5, 9))
            d.line([(cx - dx1 // 2, cy), (cx + dx1 // 2, cy + dy1 // 2)], fill=(44, 34, 24, 150), width=3)
            d.line([(cx, cy - 3), (cx - 3, cy + 7)], fill=(48, 38, 26, 138), width=2)
            if rng.random() > 0.35:
                d.line([(cx - 4, cy + 4), (cx + 6, cy + 6)], fill=(68, 54, 38, 108), width=2)
    ink_soft = ink_layer.filter(ImageFilter.GaussianBlur(0.4))
    canvas.alpha_composite(ink_soft)


def _compute_outer_shadow_and_aura(base_img: Image.Image, spec: ManualVisualSpec) -> Image.Image:
    """Build grounded drop shadow and Five-Nature qi aura halo strictly inside canvas margin."""
    canvas = Image.new("RGBA", (WORK_SIZE, WORK_SIZE), (0, 0, 0, 0))
    alpha_mask = base_img.split()[3]

    yy, xx = np.mgrid[0:WORK_SIZE, 0:WORK_SIZE].astype(np.float32)
    rr = np.hypot(xx - 255.5, yy - 255.5)
    t_edge = np.clip((rr - 216.0) / 36.0, 0.0, 1.0)
    radial_fade = 1.0 - t_edge * t_edge * (3.0 - 2.0 * t_edge)

    sh_alpha = Image.new("L", (WORK_SIZE, WORK_SIZE), 0)
    sh_alpha.paste(alpha_mask, (4, 10))
    sh_blur = np.asarray(sh_alpha.filter(ImageFilter.GaussianBlur(10.0)), dtype=np.float32) / 255.0
    sh_layer = np.zeros((WORK_SIZE, WORK_SIZE, 4), dtype=np.uint8)
    sh_layer[:, :, :3] = (6, 5, 4)
    sh_layer[:, :, 3] = np.clip(np.round(sh_blur * radial_fade * 145.0), 0, 255).astype(np.uint8)
    canvas.alpha_composite(Image.fromarray(sh_layer, mode="RGBA"))

    if spec.aura_strength > 0.0:
        c_primary, c_secondary = NATURE_AURA_PALETTES[spec.pianxiang]
        blur_wide = np.asarray(alpha_mask.filter(ImageFilter.GaussianBlur(22.0)), dtype=np.float32) / 255.0
        blur_tight = np.asarray(alpha_mask.filter(ImageFilter.GaussianBlur(8.0)), dtype=np.float32) / 255.0
        theta = np.arctan2(yy - 255.5, xx - 255.5)
        mix_wave = (0.5 + 0.5 * np.cos(theta * 2.0 - 0.7))[:, :, None]
        aura_rgb = (
            np.array(c_primary, dtype=np.float32)[None, None, :] * (1.0 - mix_wave)
            + np.array(c_secondary, dtype=np.float32)[None, None, :] * mix_wave
        )
        inten = np.clip((blur_wide * 0.78 + blur_tight * 0.42) * spec.aura_strength * radial_fade, 0.0, 0.92)

        if spec.tier >= 5:
            rng = np.random.default_rng(abs(hash(spec.scroll_id)) % (2**31))
            fg_arr = np.asarray(alpha_mask, dtype=np.float32) / 255.0
            sparks = np.zeros_like(rr)
            for _ in range(16):
                ang = rng.uniform(0.0, 2.0 * math.pi)
                rad = rng.uniform(145.0, 224.0)
                sx, sy = 255.5 + rad * math.cos(ang), 255.5 + rad * math.sin(ang)
                sr = np.hypot(xx - sx, yy - sy)
                sz = rng.uniform(1.8, 3.6)
                sparks = np.maximum(sparks, np.exp(-(sr * sr) / (sz * sz)))
            sparks *= (1.0 - fg_arr) * radial_fade
            inten = np.clip(inten + sparks * 0.75, 0.0, 0.96)
            aura_rgb = aura_rgb * (1.0 - sparks[:, :, None] * 0.5) + np.array([255.0, 248.0, 218.0]) * (
                sparks[:, :, None] * 0.5
            )

        aura_rgba = np.dstack([aura_rgb, inten * 255.0])
        canvas.alpha_composite(Image.fromarray(np.clip(np.round(aura_rgba), 0, 255).astype(np.uint8), mode="RGBA"))

    return canvas


def _draw_weapon_corner_sigil(draw: ImageDraw.ImageDraw, cx: int, cy: int, weapon: str, col: tuple[int, int, int]) -> None:
    """Draw a tiny minimalist weapon crest beside the chop (sharp crane wing for agile, crisp arms)."""
    c_fill = (*col, 200)
    c_hi = (*col, 240)
    if weapon == "kiem":
        draw.line([(cx - 10, cy + 10), (cx + 10, cy - 10)], fill=c_hi, width=3)
        draw.line([(cx - 5, cy + 1), (cx + 1, cy + 7)], fill=c_hi, width=2)
    elif weapon == "dao":
        draw.arc((cx - 11, cy - 11, cx + 13, cy + 13), 295, 55, fill=c_hi, width=3)
        draw.line([(cx - 5, cy + 7), (cx - 1, cy + 11)], fill=c_hi, width=2)
    elif weapon == "con":
        draw.line([(cx - 10, cy + 10), (cx + 10, cy - 10)], fill=c_hi, width=3)
        draw.ellipse((cx + 6, cy - 11, cx + 11, cy - 6), fill=c_hi)
    elif weapon == "quyen":
        draw.polygon([(cx - 7, cy - 5), (cx + 7, cy - 5), (cx + 8, cy + 3), (cx + 3, cy + 7), (cx - 6, cy + 7)], fill=c_fill, outline=c_hi)
        draw.line([(cx - 4, cy - 1), (cx + 5, cy - 1)], fill=(22, 18, 14, 210), width=2)
    elif weapon == "amkhi":
        draw.polygon([(cx, cy - 10), (cx + 3, cy), (cx, cy + 10), (cx - 3, cy)], fill=c_hi)
        draw.polygon([(cx - 10, cy), (cx, cy - 3), (cx + 10, cy), (cx, cy + 3)], fill=c_hi)
    elif weapon == "amluat":
        draw.line([(cx - 10, cy + 10), (cx + 10, cy - 10)], fill=c_hi, width=4)
        for t in (-0.3, 0.05, 0.4):
            hx = int(cx + t * 14)
            hy = int(cy - t * 14)
            draw.ellipse((hx - 1, hy - 1, hx + 1, hy + 1), fill=(18, 22, 26, 230))
    elif weapon == "agile":
        # Stylized flying crane wing / swift feather silhouette (avoids wireless-arc look)
        draw.polygon(
            [(cx - 11, cy + 4), (cx - 2, cy - 8), (cx + 10, cy - 7), (cx + 2, cy - 1), (cx + 8, cy + 2), (cx - 3, cy + 6)],
            fill=c_fill,
            outline=c_hi,
        )


def _draw_calligraphic_chop(canvas: Image.Image, spec: ManualVisualSpec, font_path: Path) -> None:
    """Stamp one small refined Wuxia calligraphic chop (and optional weapon diamond plaque) cleanly at br/parchment."""
    text = unicodedata.normalize("NFC", spec.seal_char)
    palette_map = {
        "ink_slate": ((40, 46, 52), (108, 122, 134), (232, 234, 228)),
        "cinnabar": ((176, 34, 24), (118, 20, 14), (252, 234, 198)),
        "jade": ((26, 94, 72), (168, 220, 188), (238, 252, 240)),
        "imperial_gold": ((166, 36, 24), (244, 202, 98), (255, 244, 198)),
        "violet_ink": ((72, 38, 102), (180, 146, 218), (244, 232, 254)),
    }
    fill_rgb, rim_rgb, glyph_rgb = palette_map[spec.seal_style]

    is_parch_ink = spec.seal_corner == "parchment"
    stamp_h = 54 if is_parch_ink else 56
    stamp_w = 56 if len(text) <= 3 else (66 if len(text) <= 4 else 74)
    stamp = Image.new("RGBA", (stamp_w, stamp_h), (0, 0, 0, 0))
    sd = ImageDraw.Draw(stamp)
    if is_parch_ink:
        ink_col = (166, 34, 24) if spec.seal_style in ("cinnabar", "imperial_gold") else (28, 96, 74) if spec.seal_style == "jade" else (58, 36, 92)
        sd.rounded_rectangle((3, 3, stamp_w - 4, stamp_h - 4), radius=6, fill=(*ink_col, 216), outline=(*ink_col, 240), width=2)
        sd.rounded_rectangle((7, 7, stamp_w - 8, stamp_h - 8), radius=4, outline=(252, 238, 206, 135), width=1)
        active_glyph_rgb = (252, 242, 216)
    else:
        sd.rounded_rectangle((3, 5, stamp_w - 1, stamp_h - 1), radius=8, fill=(8, 6, 4, 138))
        sd.rounded_rectangle((1, 1, stamp_w - 4, stamp_h - 4), radius=8, fill=(*fill_rgb, 246), outline=(*rim_rgb, 246), width=2)
        sd.rounded_rectangle((5, 5, stamp_w - 8, stamp_h - 8), radius=5, outline=(*rim_rgb, 145), width=1)
        active_glyph_rgb = glyph_rgb

    font_sz = 34 if len(text) <= 3 else (30 if len(text) <= 4 else 27)
    chosen_patch: Image.Image | None = None
    for sz in range(font_sz, 9, -1):
        font = ImageFont.truetype(str(font_path), sz)
        pad = 18
        bbox = font.getbbox(text, stroke_width=1)
        tw, th = max(4, bbox[2] - bbox[0]), max(4, bbox[3] - bbox[1])
        tmp = Image.new("RGBA", (tw + pad * 2, th + pad * 2), (0, 0, 0, 0))
        td = ImageDraw.Draw(tmp)
        td.text(
            (pad - bbox[0], pad - bbox[1]),
            text,
            font=font,
            fill=(*active_glyph_rgb, 255),
            stroke_width=1,
            stroke_fill=(*active_glyph_rgb, 185),
        )
        rb = tmp.getbbox()
        if rb is None:
            continue
        patch = tmp.crop(rb)
        if patch.width <= stamp_w - 14 and patch.height <= stamp_h - 14:
            chosen_patch = patch
            break
    if chosen_patch is None:
        raise RuntimeError(f"Failed to fit chop glyph {text!r} for {spec.scroll_id}")

    gx = (stamp_w - 2 - chosen_patch.width) // 2
    gy = (stamp_h - 2 - chosen_patch.height) // 2
    stamp.alpha_composite(chosen_patch, (gx, gy))

    if is_parch_ink:
        rot_stamp = stamp.rotate(-38.0, resample=Image.Resampling.BICUBIC, expand=True)
        sx, sy = 256 - rot_stamp.width // 2 + 22, 256 - rot_stamp.height // 2 + 12
        canvas.alpha_composite(rot_stamp, (sx, sy))
        sig_x, sig_y = 204, 294
    else:
        sx, sy = 420 - stamp_w, 368
        canvas.alpha_composite(stamp, (sx, sy))
        sig_x, sig_y = sx - 16, sy + 28

    if spec.weapon != "none":
        sig_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        sig_draw = ImageDraw.Draw(sig_layer)
        # Refined octagonal/diamond bronze-lacquer corner plaque instead of plain dark disc
        r_plaque = 15
        pts = [
            (sig_x, sig_y - r_plaque),
            (sig_x + r_plaque, sig_y),
            (sig_x, sig_y + r_plaque),
            (sig_x - r_plaque, sig_y),
        ]
        if is_parch_ink:
            # Stamp delicate translucent ink weapon seal directly onto parchment
            sig_draw.polygon(pts, fill=(32, 26, 20, 175), outline=(*rim_rgb, 220))
        else:
            sig_draw.polygon(pts, fill=(18, 22, 20, 228), outline=(*rim_rgb, 230))
        _draw_weapon_corner_sigil(sig_draw, sig_x, sig_y, spec.weapon, rim_rgb)
        canvas.alpha_composite(sig_layer)


def render_manual_icon(
    spec: ManualVisualSpec,
    cutouts: dict[str, Image.Image],
    font_path: Path,
) -> Image.Image:
    """Render one 256x256 RGBA bespoke Wuxia manual icon."""
    base_master = cutouts[spec.master_kind]
    graded = _apply_selective_color_grade(base_master, spec)
    canvas = _compute_outer_shadow_and_aura(graded, spec)
    canvas.alpha_composite(graded)
    _paint_twin_roller_parchment_ink(canvas, spec)
    _draw_calligraphic_chop(canvas, spec, font_path)
    return canvas.resize((FINAL_SIZE, FINAL_SIZE), Image.Resampling.LANCZOS)


def build_contact_sheet(images: list[tuple[ManualVisualSpec, Image.Image]], out_path: Path) -> None:
    """Build a dark #151916 contact sheet showing all 41 manuals + 64px dark & parchment strips."""
    cols = 7
    rows = 6
    cell_w, cell_h = 224, 246
    strip_h = 330
    pad = 20
    header_h = 46
    sheet_w = pad * 2 + cols * cell_w
    sheet_h = pad * 2 + header_h + rows * cell_h + strip_h

    sheet = Image.new("RGBA", (sheet_w, sheet_h), (21, 25, 22, 255))
    draw = ImageDraw.Draw(sheet)

    title_font = ImageFont.truetype(str(LABEL_FONT_PATH), 20) if LABEL_FONT_PATH.exists() else ImageFont.load_default()
    label_font = ImageFont.truetype(str(LABEL_FONT_PATH), 11) if LABEL_FONT_PATH.exists() else ImageFont.load_default()
    sub_font = ImageFont.truetype(str(LABEL_FONT_PATH), 10) if LABEL_FONT_PATH.exists() else ImageFont.load_default()

    draw.text(
        (pad, 16),
        "All 41 Canonical Wuxia Manuals (256x256 RGBA -> 192px Preview + 64px Dark & Parchment Strips)",
        font=title_font,
        fill=(238, 214, 158, 255),
    )

    y0 = pad + header_h
    for idx, (spec, img) in enumerate(images):
        r, c = divmod(idx, cols)
        ox = pad + c * cell_w
        oy = y0 + r * cell_h
        draw.rounded_rectangle(
            (ox + 4, oy + 4, ox + cell_w - 4, oy + cell_h - 4),
            radius=6,
            fill=(26, 31, 28, 255),
            outline=(58, 66, 60, 255),
            width=1,
        )
        prev = img.resize((192, 192), Image.Resampling.LANCZOS)
        sheet.alpha_composite(prev, (ox + (cell_w - 192) // 2, oy + 10))
        short_id = spec.scroll_id if len(spec.scroll_id) <= 28 else f"{spec.scroll_id[:26]}.."
        draw.text((ox + 10, oy + 206), f"{idx + 1}. {short_id}", font=label_font, fill=(235, 222, 192, 255))
        meta = f"T{spec.tier} | {spec.pianxiang} | {spec.master_kind}"
        draw.text((ox + 10, oy + 222), meta, font=sub_font, fill=(148, 174, 158, 255))

    sy = y0 + rows * cell_h + 14
    draw.rounded_rectangle(
        (pad, sy, sheet_w - pad, sy + strip_h - 24),
        radius=8,
        fill=(16, 20, 17, 255),
        outline=(132, 108, 60, 255),
        width=1,
    )
    draw.text(
        (pad + 14, sy + 10),
        "64px SlotView Thumbnail Legibility Proof (Top 2 rows: Dark #1d231e | Bottom row: Parchment #f4e7ce samples):",
        font=label_font,
        fill=(238, 214, 158, 255),
    )
    strip_cols = 21
    for idx, (_, img) in enumerate(images):
        sr, sc = divmod(idx, strip_cols)
        px = pad + 18 + sc * 72
        py = sy + 36 + sr * 76
        draw.rounded_rectangle((px - 2, py - 2, px + 66, py + 66), radius=5, fill=(29, 35, 30, 255), outline=(120, 98, 54, 255))
        im64 = img.resize((64, 64), Image.Resampling.LANCZOS)
        sheet.alpha_composite(im64, (px, py))

    # Parchment strip across representative master kinds + wudang_taiji & twin_roller
    parch_indices = [0, 3, 5, 6, 7, 8, 9, 11, 13, 16, 18, 19, 24, 26, 29, 30, 35, 36, 38, 40]
    py_parch = sy + 36 + 2 * 78
    for p_i, idx in enumerate(parch_indices):
        px = pad + 18 + p_i * 74
        draw.rounded_rectangle((px - 2, py_parch - 2, px + 66, py_parch + 66), radius=5, fill=(244, 231, 206, 255), outline=(154, 114, 51, 255))
        im64 = images[idx][1].resize((64, 64), Image.Resampling.LANCZOS)
        sheet.alpha_composite(im64, (px, py_parch))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(out_path, format="PNG", optimize=True)


def verify_outputs(images: list[tuple[ManualVisualSpec, Image.Image]]) -> None:
    """Assert canonical TS/JSON parity, 256x256 RGBA, transparent corners, and visual distinctness."""
    if CHROME_TS_PATH.exists():
        chrome_txt = CHROME_TS_PATH.read_text(encoding="utf-8")
        m_ids = re.search(r"CANONICAL_XINFA_BOOK_SCROLL_IDS.*?new Set\(\[(.*?)\]\)", chrome_txt, re.S)
        if m_ids:
            chrome_ids = set(re.findall(r"'([^']+)'", m_ids.group(1)))
            spec_ids = {s.scroll_id for s in MANUAL_SPECS}
            if chrome_ids != spec_ids:
                raise AssertionError(f"Canonical ID mismatch vs wuxiaChrome.ts: {chrome_ids ^ spec_ids}")

    if DATASET_PATH.exists():
        ds = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
        ds_map = {h["id"]: h for h in ds["heartMethods"]}
        for sp in MANUAL_SPECS:
            h = ds_map.get(sp.scroll_id)
            if h is None:
                raise AssertionError(f"Missing {sp.scroll_id} in portedXinfaDataset.json")
            ds_cat = h.get("manualCategory", "heart_method")
            ds_sect = (h.get("sectId") or "none").replace("sect_", "")
            ds_tier = h["tier"]
            ds_px = h["primaryPianxiang"]
            sks = h.get("skills", [])
            ds_wpn = "none" if not sks else ("agile" if sks[0].get("slotType") == "agile" else sks[0].get("weaponType", "none"))
            if (sp.category, sp.sect, sp.tier, sp.pianxiang, sp.weapon) != (ds_cat, ds_sect, ds_tier, ds_px, ds_wpn):
                raise AssertionError(
                    f"Metadata mismatch on {sp.scroll_id}: spec={(sp.category, sp.sect, sp.tier, sp.pianxiang, sp.weapon)} vs dataset={(ds_cat, ds_sect, ds_tier, ds_px, ds_wpn)}"
                )

    vecs = []
    for spec, img in images:
        if img.size != (FINAL_SIZE, FINAL_SIZE) or img.mode != "RGBA":
            raise AssertionError(f"{spec.scroll_id}: invalid size/mode {img.size} {img.mode}")
        arr = np.asarray(img, dtype=np.float32)
        corners = [arr[:4, :4, 3], arr[:4, -4:, 3], arr[-4:, :4, 3], arr[-4:, -4:, 3]]
        max_corner_alpha = max(float(c.max()) for c in corners)
        if max_corner_alpha > 4.0:
            raise AssertionError(f"{spec.scroll_id}: outer corner not transparent (max alpha={max_corner_alpha})")
        small = np.asarray(img.resize((48, 48), Image.Resampling.BILINEAR), dtype=np.float32)
        premul = small[:, :, :3] * (small[:, :, 3:4] / 255.0)
        vecs.append((spec.scroll_id, premul))

    min_dist = 9999.0
    closest_pair = ("", "")
    for i in range(len(vecs)):
        for j in range(i + 1, len(vecs)):
            d = float(np.sqrt(np.mean((vecs[i][1] - vecs[j][1]) ** 2)))
            if d < min_dist:
                min_dist = d
                closest_pair = (vecs[i][0], vecs[j][0])
    print(
        f"Verified {len(images)}/{len(MANUAL_SPECS)} manuals (256x256 RGBA, transparent corners, dataset parity OK). "
        f"Min pairwise 48x48 premul RGB RMS diff: {min_dist:.2f} ({closest_pair[0]} vs {closest_pair[1]})"
    )
    if min_dist < 10.0:
        raise AssertionError(f"Closest manual pair too similar ({min_dist:.2f} < 10.0): {closest_pair}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate all 41 bespoke Wuxia manual icons (256x256 RGBA).")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument("--font", type=Path, default=DEFAULT_FONT_PATH)
    parser.add_argument("--scrolls-sheet", type=Path, default=DEFAULT_SCROLLS_SHEET)
    parser.add_argument("--codices-sheet", type=Path, default=DEFAULT_CODICES_SHEET)
    parser.add_argument("--contact-sheet", type=Path, default=DEFAULT_CONTACT_SHEET)
    parser.add_argument("--only", type=str, default=None, help="Render only this scroll_id while verifying all on disk.")
    args = parser.parse_args()

    if not args.font.exists():
        raise FileNotFoundError(f"Font not found: {args.font}")

    cutouts = load_master_cutouts(args.scrolls_sheet, args.codices_sheet)
    args.out_dir.mkdir(parents=True, exist_ok=True)

    rendered: list[tuple[ManualVisualSpec, Image.Image]] = []
    for spec in MANUAL_SPECS:
        out_file = args.out_dir / f"{spec.scroll_id}.png"
        if args.only and spec.scroll_id != args.only and out_file.exists():
            rendered.append((spec, Image.open(out_file).convert("RGBA")))
            continue
        img = render_manual_icon(spec, cutouts, args.font)
        img.save(out_file, "PNG", optimize=True)
        rendered.append((spec, img))

    verify_outputs(rendered)
    if args.contact_sheet is not None and not args.only:
        build_contact_sheet(rendered, args.contact_sheet)
        print(f"Saved contact sheet: {args.contact_sheet}")


if __name__ == "__main__":
    main()
