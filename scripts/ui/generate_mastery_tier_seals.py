#!/usr/bin/env python3
"""Generate two distinct 6-tier Wuxia mastery seal sets (12 PNGs, 256x256 RGBA).

Set A (Tam Phap / Xinfa): circular ink-and-gold lacquer medallions (`xinfa-tier-0..5.png`)
matching the painterly visual language of `wuxia-seals/`.
Set B (Vo Hoc / Martial): sleek jewel-crafted luminous dark-jade and gold calligraphic
diamond nodes (`vohoc-tier-0..5.png`) with delicate chamfered rim filigree,
sharp cardinal tips, and martial aura escalation.

Also emits a dark-jade (#151916) multi-scale contact sheet for visual QA.
"""

from __future__ import annotations

import collections
import math
import unicodedata
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

REPO_ROOT = Path(__file__).resolve().parents[2]
FONT_PATH = REPO_ROOT / "public/assets/fonts/UTM-Ong-Do-Gia-Regular.ttf"
LABEL_FONT_PATH = REPO_ROOT / "public/assets/fonts/source-serif-4/bold.ttf"
OUT_DIR = REPO_ROOT / "public/assets/ui/wuxia-ui/icons/mastery-tiers"
PREVIEW_PATH = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\ui_polish_v2_proofs\05_vohoc_tier_seals_v2.png"
)

FINAL_SIZE = 256
SUPERSAMPLE = 2
CANVAS_SIZE = FINAL_SIZE * SUPERSAMPLE
CENTER = (CANVAS_SIZE - 1) * 0.5


@dataclass(frozen=True)
class XinfaTierSpec:
    tier: int
    filename: str
    glyph: str
    subtitle: str
    disc_radius: float
    ring_inner: float
    disc_center_rgb: tuple[float, float, float]
    disc_edge_rgb: tuple[float, float, float]
    disc_alpha: float
    ring_lit_rgb: tuple[float, float, float]
    ring_mid_rgb: tuple[float, float, float]
    ring_dark_rgb: tuple[float, float, float]
    glyph_top: tuple[int, int, int]
    glyph_mid: tuple[int, int, int]
    glyph_bot: tuple[int, int, int]
    outline_only: bool
    song_notches: bool
    double_ring: bool
    filigree_segments: int
    vermilion_mode: str  # "none", "dot", "crest"
    inner_glow_rgb: tuple[int, int, int] | None
    inner_glow_strength: float
    outer_aura_rgb: tuple[int, int, int] | None
    outer_aura_strength: float
    pearl_jade_shimmer: bool
    glyph_glow_rgb: tuple[int, int, int] | None
    glyph_glow_strength: float


@dataclass(frozen=True)
class VohocTierSpec:
    tier: int
    filename: str
    glyph: str
    subtitle: str
    diag_span: float
    tip_clamp: float
    bevel_width: float
    spear_tips: float
    double_razor: bool
    core_center_rgb: tuple[float, float, float]
    core_edge_rgb: tuple[float, float, float]
    outer_lit_rgb: tuple[float, float, float]
    outer_mid_rgb: tuple[float, float, float]
    outer_dark_rgb: tuple[float, float, float]
    inner_lit_rgb: tuple[float, float, float]
    inner_mid_rgb: tuple[float, float, float]
    inner_dark_rgb: tuple[float, float, float]
    glyph_top: tuple[int, int, int]
    glyph_mid: tuple[int, int, int]
    glyph_bot: tuple[int, int, int]
    vermilion_mode: str  # "none", "dot", "crest"
    ember_aura: bool
    sword_halo: bool
    light_flare: bool
    glyph_glow_rgb: tuple[int, int, int] | None
    glyph_glow_strength: float


XINFA_SPECS: tuple[XinfaTierSpec, ...] = (
    XinfaTierSpec(
        tier=0,
        filename="xinfa-tier-0.png",
        glyph="Tâm",
        subtitle="Tier 0 - Unlearned",
        disc_radius=216.0,
        ring_inner=200.0,
        disc_center_rgb=(38.0, 41.0, 47.0),
        disc_edge_rgb=(24.0, 26.0, 31.0),
        disc_alpha=244.0,
        ring_lit_rgb=(150.0, 160.0, 174.0),
        ring_mid_rgb=(104.0, 113.0, 125.0),
        ring_dark_rgb=(56.0, 61.0, 69.0),
        glyph_top=(198, 208, 222),
        glyph_mid=(162, 172, 186),
        glyph_bot=(124, 134, 148),
        outline_only=True,
        song_notches=False,
        double_ring=False,
        filigree_segments=0,
        vermilion_mode="none",
        inner_glow_rgb=None,
        inner_glow_strength=0.0,
        outer_aura_rgb=None,
        outer_aura_strength=0.0,
        pearl_jade_shimmer=False,
        glyph_glow_rgb=None,
        glyph_glow_strength=0.0,
    ),
    XinfaTierSpec(
        tier=1,
        filename="xinfa-tier-1.png",
        glyph="Sơ",
        subtitle="So Khuy Mon Kinh",
        disc_radius=216.0,
        ring_inner=199.0,
        disc_center_rgb=(36.0, 32.0, 26.0),
        disc_edge_rgb=(20.0, 18.0, 14.0),
        disc_alpha=255.0,
        ring_lit_rgb=(218.0, 180.0, 114.0),
        ring_mid_rgb=(156.0, 120.0, 66.0),
        ring_dark_rgb=(84.0, 62.0, 32.0),
        glyph_top=(244, 218, 164),
        glyph_mid=(214, 174, 108),
        glyph_bot=(172, 130, 66),
        outline_only=False,
        song_notches=False,
        double_ring=False,
        filigree_segments=0,
        vermilion_mode="none",
        inner_glow_rgb=None,
        inner_glow_strength=0.0,
        outer_aura_rgb=None,
        outer_aura_strength=0.0,
        pearl_jade_shimmer=False,
        glyph_glow_rgb=None,
        glyph_glow_strength=0.0,
    ),
    XinfaTierSpec(
        tier=2,
        filename="xinfa-tier-2.png",
        glyph="Nhập",
        subtitle="Dang Duong Nhap That",
        disc_radius=216.0,
        ring_inner=194.0,
        disc_center_rgb=(29.0, 25.0, 19.0),
        disc_edge_rgb=(14.0, 12.0, 9.0),
        disc_alpha=255.0,
        ring_lit_rgb=(244.0, 206.0, 122.0),
        ring_mid_rgb=(190.0, 144.0, 66.0),
        ring_dark_rgb=(96.0, 68.0, 28.0),
        glyph_top=(250, 230, 172),
        glyph_mid=(230, 188, 100),
        glyph_bot=(190, 140, 54),
        outline_only=False,
        song_notches=True,
        double_ring=False,
        filigree_segments=0,
        vermilion_mode="none",
        inner_glow_rgb=(194, 142, 56),
        inner_glow_strength=0.14,
        outer_aura_rgb=None,
        outer_aura_strength=0.0,
        pearl_jade_shimmer=False,
        glyph_glow_rgb=(214, 158, 62),
        glyph_glow_strength=0.18,
    ),
    XinfaTierSpec(
        tier=3,
        filename="xinfa-tier-3.png",
        glyph="Thuần",
        subtitle="Lo Hoa Thuan Thanh",
        disc_radius=216.0,
        ring_inner=188.0,
        disc_center_rgb=(26.0, 22.0, 16.0),
        disc_edge_rgb=(12.0, 10.0, 7.0),
        disc_alpha=255.0,
        ring_lit_rgb=(254.0, 226.0, 142.0),
        ring_mid_rgb=(216.0, 164.0, 70.0),
        ring_dark_rgb=(112.0, 76.0, 24.0),
        glyph_top=(255, 242, 192),
        glyph_mid=(242, 200, 106),
        glyph_bot=(206, 146, 48),
        outline_only=False,
        song_notches=False,
        double_ring=True,
        filigree_segments=0,
        vermilion_mode="dot",
        inner_glow_rgb=(234, 170, 64),
        inner_glow_strength=0.22,
        outer_aura_rgb=(220, 156, 48),
        outer_aura_strength=0.12,
        pearl_jade_shimmer=False,
        glyph_glow_rgb=(248, 186, 72),
        glyph_glow_strength=0.32,
    ),
    XinfaTierSpec(
        tier=4,
        filename="xinfa-tier-4.png",
        glyph="Cực",
        subtitle="Dang Phong Tao Cuc",
        disc_radius=210.0,
        ring_inner=178.0,
        disc_center_rgb=(24.0, 20.0, 14.0),
        disc_edge_rgb=(11.0, 9.0, 6.0),
        disc_alpha=255.0,
        ring_lit_rgb=(255.0, 240.0, 172.0),
        ring_mid_rgb=(234.0, 182.0, 76.0),
        ring_dark_rgb=(128.0, 86.0, 24.0),
        glyph_top=(255, 248, 214),
        glyph_mid=(248, 216, 126),
        glyph_bot=(218, 160, 56),
        outline_only=False,
        song_notches=False,
        double_ring=True,
        filigree_segments=8,
        vermilion_mode="dot",
        inner_glow_rgb=(248, 176, 58),
        inner_glow_strength=0.34,
        outer_aura_rgb=(246, 170, 52),
        outer_aura_strength=0.46,
        pearl_jade_shimmer=False,
        glyph_glow_rgb=(255, 198, 84),
        glyph_glow_strength=0.46,
    ),
    XinfaTierSpec(
        tier=5,
        filename="xinfa-tier-5.png",
        glyph="Đạo",
        subtitle="Dao - Imperial Apex",
        disc_radius=206.0,
        ring_inner=174.0,
        disc_center_rgb=(20.0, 19.0, 14.0),
        disc_edge_rgb=(9.0, 9.0, 7.0),
        disc_alpha=255.0,
        ring_lit_rgb=(255.0, 246.0, 194.0),
        ring_mid_rgb=(244.0, 194.0, 82.0),
        ring_dark_rgb=(142.0, 96.0, 24.0),
        glyph_top=(255, 253, 230),
        glyph_mid=(255, 226, 134),
        glyph_bot=(232, 174, 56),
        outline_only=False,
        song_notches=False,
        double_ring=True,
        filigree_segments=12,
        vermilion_mode="crest",
        inner_glow_rgb=(255, 206, 88),
        inner_glow_strength=0.42,
        outer_aura_rgb=(255, 202, 82),
        outer_aura_strength=0.68,
        pearl_jade_shimmer=True,
        glyph_glow_rgb=(255, 218, 108),
        glyph_glow_strength=0.58,
    ),
)

VOHOC_SPECS: tuple[VohocTierSpec, ...] = (
    VohocTierSpec(
        tier=0,
        filename="vohoc-tier-0.png",
        glyph="Chiêu",
        subtitle="Tier 0 - Unlearned",
        diag_span=244.0,
        tip_clamp=230.0,
        bevel_width=11.5,
        spear_tips=0.0,
        double_razor=False,
        core_center_rgb=(22.0, 36.0, 31.0),
        core_edge_rgb=(10.0, 17.0, 15.0),
        outer_lit_rgb=(176.0, 196.0, 190.0),
        outer_mid_rgb=(104.0, 122.0, 118.0),
        outer_dark_rgb=(46.0, 58.0, 54.0),
        inner_lit_rgb=(146.0, 168.0, 162.0),
        inner_mid_rgb=(84.0, 100.0, 96.0),
        inner_dark_rgb=(38.0, 48.0, 45.0),
        glyph_top=(222, 234, 230),
        glyph_mid=(180, 196, 190),
        glyph_bot=(132, 148, 142),
        vermilion_mode="none",
        ember_aura=False,
        sword_halo=False,
        light_flare=False,
        glyph_glow_rgb=None,
        glyph_glow_strength=0.0,
    ),
    VohocTierSpec(
        tier=1,
        filename="vohoc-tier-1.png",
        glyph="Sơ",
        subtitle="So Luyen Chieu Thuc",
        diag_span=244.0,
        tip_clamp=230.0,
        bevel_width=12.0,
        spear_tips=0.0,
        double_razor=False,
        core_center_rgb=(19.0, 46.0, 36.0),
        core_edge_rgb=(8.0, 20.0, 16.0),
        outer_lit_rgb=(234.0, 200.0, 134.0),
        outer_mid_rgb=(166.0, 132.0, 78.0),
        outer_dark_rgb=(76.0, 56.0, 30.0),
        inner_lit_rgb=(208.0, 176.0, 114.0),
        inner_mid_rgb=(142.0, 112.0, 64.0),
        inner_dark_rgb=(64.0, 48.0, 24.0),
        glyph_top=(254, 244, 210),
        glyph_mid=(236, 202, 136),
        glyph_bot=(192, 150, 76),
        vermilion_mode="none",
        ember_aura=False,
        sword_halo=False,
        light_flare=False,
        glyph_glow_rgb=(186, 174, 96),
        glyph_glow_strength=0.12,
    ),
    VohocTierSpec(
        tier=2,
        filename="vohoc-tier-2.png",
        glyph="Thủ",
        subtitle="Tam Thu Tuong Ung",
        diag_span=242.0,
        tip_clamp=224.0,
        bevel_width=12.5,
        spear_tips=11.0,
        double_razor=False,
        core_center_rgb=(18.0, 52.0, 38.0),
        core_edge_rgb=(8.0, 22.0, 16.0),
        outer_lit_rgb=(252.0, 224.0, 144.0),
        outer_mid_rgb=(198.0, 152.0, 66.0),
        outer_dark_rgb=(92.0, 66.0, 24.0),
        inner_lit_rgb=(238.0, 204.0, 122.0),
        inner_mid_rgb=(176.0, 134.0, 56.0),
        inner_dark_rgb=(80.0, 56.0, 20.0),
        glyph_top=(255, 242, 188),
        glyph_mid=(240, 198, 106),
        glyph_bot=(198, 146, 50),
        vermilion_mode="none",
        ember_aura=False,
        sword_halo=False,
        light_flare=False,
        glyph_glow_rgb=(220, 180, 76),
        glyph_glow_strength=0.20,
    ),
    VohocTierSpec(
        tier=3,
        filename="vohoc-tier-3.png",
        glyph="Thần",
        subtitle="Xuat Than Nhap Hoa",
        diag_span=242.0,
        tip_clamp=224.0,
        bevel_width=13.5,
        spear_tips=12.0,
        double_razor=True,
        core_center_rgb=(16.0, 60.0, 46.0),
        core_edge_rgb=(7.0, 25.0, 20.0),
        outer_lit_rgb=(244.0, 252.0, 248.0),
        outer_mid_rgb=(178.0, 206.0, 194.0),
        outer_dark_rgb=(76.0, 100.0, 92.0),
        inner_lit_rgb=(255.0, 232.0, 148.0),
        inner_mid_rgb=(218.0, 166.0, 60.0),
        inner_dark_rgb=(108.0, 74.0, 22.0),
        glyph_top=(255, 248, 208),
        glyph_mid=(246, 212, 120),
        glyph_bot=(210, 154, 54),
        vermilion_mode="dot",
        ember_aura=False,
        sword_halo=False,
        light_flare=False,
        glyph_glow_rgb=(188, 232, 178),
        glyph_glow_strength=0.28,
    ),
    VohocTierSpec(
        tier=4,
        filename="vohoc-tier-4.png",
        glyph="Quy",
        subtitle="Phan Phac Quy Chan",
        diag_span=240.0,
        tip_clamp=222.0,
        bevel_width=14.0,
        spear_tips=13.0,
        double_razor=True,
        core_center_rgb=(20.0, 62.0, 46.0),
        core_edge_rgb=(8.0, 24.0, 18.0),
        outer_lit_rgb=(255.0, 240.0, 166.0),
        outer_mid_rgb=(234.0, 176.0, 62.0),
        outer_dark_rgb=(116.0, 74.0, 20.0),
        inner_lit_rgb=(255.0, 228.0, 142.0),
        inner_mid_rgb=(216.0, 154.0, 48.0),
        inner_dark_rgb=(98.0, 62.0, 16.0),
        glyph_top=(255, 250, 218),
        glyph_mid=(252, 222, 128),
        glyph_bot=(222, 160, 52),
        vermilion_mode="dot",
        ember_aura=True,
        sword_halo=False,
        light_flare=False,
        glyph_glow_rgb=(252, 198, 82),
        glyph_glow_strength=0.40,
    ),
    VohocTierSpec(
        tier=5,
        filename="vohoc-tier-5.png",
        glyph="Vô",
        subtitle="Vo Chieu Thang Huu Chieu",
        diag_span=240.0,
        tip_clamp=222.0,
        bevel_width=14.5,
        spear_tips=14.5,
        double_razor=True,
        core_center_rgb=(24.0, 68.0, 50.0),
        core_edge_rgb=(8.0, 26.0, 19.0),
        outer_lit_rgb=(255.0, 252.0, 220.0),
        outer_mid_rgb=(248.0, 202.0, 82.0),
        outer_dark_rgb=(138.0, 92.0, 22.0),
        inner_lit_rgb=(238.0, 252.0, 244.0),
        inner_mid_rgb=(248.0, 216.0, 118.0),
        inner_dark_rgb=(144.0, 104.0, 28.0),
        glyph_top=(255, 254, 238),
        glyph_mid=(255, 234, 144),
        glyph_bot=(236, 178, 56),
        vermilion_mode="crest",
        ember_aura=False,
        sword_halo=True,
        light_flare=True,
        glyph_glow_rgb=(255, 224, 112),
        glyph_glow_strength=0.52,
    ),
)


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / max(1e-6, edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def make_grid() -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    yy, xx = np.mgrid[0:CANVAS_SIZE, 0:CANVAS_SIZE].astype(np.float32)
    dx = xx - CENTER
    dy = yy - CENTER
    rr = np.hypot(dx, dy)
    theta = np.arctan2(dy, dx)
    return xx, yy, dx, dy, rr, theta


def make_angular_noise(theta: np.ndarray, num_bins: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    vals = rng.normal(0.0, 1.0, num_bins).astype(np.float32)
    vals_wrapped = np.concatenate([vals, vals[:1]])
    angles = np.linspace(-math.pi, math.pi, num_bins + 1, dtype=np.float32)
    return np.interp(theta.ravel(), angles, vals_wrapped).reshape(theta.shape)


def chamfered_diamond_sdf(
    dx_abs: np.ndarray,
    dy_abs: np.ndarray,
    diag_span: float,
    tip_clamp: float,
) -> tuple[np.ndarray, np.ndarray]:
    """Return signed distance and dominant facet ID for a chamfered octagonal diamond.

    Facet IDs: 0 = diagonal (45 deg), 1 = horizontal E/W tip face, 2 = vertical N/S tip face.
    """
    d_diag = (dx_abs + dy_abs - diag_span) * 0.70710678
    d_x = dx_abs - tip_clamp
    d_y = dy_abs - tip_clamp
    sdf = np.maximum(d_diag, np.maximum(d_x, d_y))
    facet = np.zeros_like(sdf, dtype=np.int32)
    facet = np.where((d_x >= d_diag) & (d_x >= d_y), 1, facet)
    facet = np.where((d_y >= d_diag) & (d_y > d_x), 2, facet)
    return sdf, facet


def spear_tip_finials_sdf(
    dx_abs: np.ndarray,
    dy_abs: np.ndarray,
    tip_clamp: float,
    protrusion: float,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Return SDF and left/right ridge orientation for N/S/E/W pointed spearhead tips."""
    if protrusion <= 0.0:
        inf_arr = np.full_like(dx_abs, 1e4)
        return inf_arr, np.zeros_like(dx_abs, dtype=bool), np.zeros_like(dx_abs)

    half_base = 13.0
    tip_end = tip_clamp + protrusion
    base_start = tip_clamp - 10.0
    slope = half_base / max(1.0, tip_end - base_start)
    inv_norm = 1.0 / math.hypot(1.0, slope)

    d_ew_slanted = (slope * (dx_abs - base_start) + dy_abs - half_base) * inv_norm
    d_ew = np.maximum(d_ew_slanted, base_start - dx_abs)

    d_ns_slanted = (slope * (dy_abs - base_start) + dx_abs - half_base) * inv_norm
    d_ns = np.maximum(d_ns_slanted, base_start - dy_abs)

    sdf = np.minimum(d_ew, d_ns)
    is_ew = d_ew <= d_ns
    return sdf, is_ew, np.where(is_ew, dx_abs - base_start, dy_abs - base_start)


def fill_pinhole_voids(mask_u8: np.ndarray, max_area: int = 24) -> np.ndarray:
    """Fill tiny enclosed background cavities (TTF self-intersection pinholes) while preserving real letter counters."""
    binary = mask_u8 >= 128
    h, w = binary.shape
    padded = np.pad(binary, 1, mode="constant", constant_values=False)
    bg = ~padded
    visited = np.zeros_like(bg, dtype=bool)
    queue = collections.deque([(0, 0)])
    visited[0, 0] = True
    while queue:
        cy, cx = queue.popleft()
        if cy > 0 and bg[cy - 1, cx] and not visited[cy - 1, cx]:
            visited[cy - 1, cx] = True
            queue.append((cy - 1, cx))
        if cy + 1 < h + 2 and bg[cy + 1, cx] and not visited[cy + 1, cx]:
            visited[cy + 1, cx] = True
            queue.append((cy + 1, cx))
        if cx > 0 and bg[cy, cx - 1] and not visited[cy, cx - 1]:
            visited[cy, cx - 1] = True
            queue.append((cy, cx - 1))
        if cx + 1 < w + 2 and bg[cy, cx + 1] and not visited[cy, cx + 1]:
            visited[cy, cx + 1] = True
            queue.append((cy, cx + 1))

    holes = (bg & ~visited)[1:-1, 1:-1]
    if not np.any(holes):
        return mask_u8

    out = mask_u8.copy()
    ys, xs = np.where(holes)
    seen = np.zeros_like(holes, dtype=bool)
    for sy, sx in zip(ys.tolist(), xs.tolist()):
        if seen[sy, sx]:
            continue
        comp = [(sy, sx)]
        seen[sy, sx] = True
        idx = 0
        while idx < len(comp):
            cy, cx = comp[idx]
            idx += 1
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < h and 0 <= nx < w and holes[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    comp.append((ny, nx))
        if len(comp) <= max_area:
            for cy, cx in comp:
                out[cy, cx] = 255
    return out


def smooth_circular_dilate(mask_u8: np.ndarray, radius: float) -> np.ndarray:
    """Isotropic sub-pixel circular dilation without FreeType stroke-cusp holes."""
    if radius <= 0.0:
        return mask_u8
    src = mask_u8.astype(np.float32) / 255.0
    r_ceil = int(math.ceil(radius)) + 1
    pad = np.pad(src, r_ceil, mode="constant", constant_values=0.0)
    h, w = src.shape
    acc = np.zeros_like(src, dtype=np.float32)
    for dy in range(-r_ceil, r_ceil + 1):
        for dx in range(-r_ceil, r_ceil + 1):
            d = math.hypot(dx, dy)
            if d > radius + 1.0:
                continue
            weight = max(0.0, min(1.0, radius + 1.0 - d))
            sl = pad[r_ceil + dy : r_ceil + dy + h, r_ceil + dx : r_ceil + dx + w]
            acc = np.maximum(acc, sl * weight)
    return np.clip(np.round(acc * 255.0), 0, 255).astype(np.uint8)


def compute_local_edt(mask_bool: np.ndarray, max_radius: int = 8, pad_value: bool = False) -> np.ndarray:
    """Compute exact Euclidean distance to nearest False pixel within max_radius."""
    h, w = mask_bool.shape
    pad = np.pad(mask_bool, max_radius, mode="constant", constant_values=pad_value)
    dist = np.full((h, w), float(max_radius + 1), dtype=np.float32)
    dist[~mask_bool] = 0.0
    for dy in range(-max_radius, max_radius + 1):
        for dx in range(-max_radius, max_radius + 1):
            d = math.hypot(dx, dy)
            if d > max_radius + 0.5:
                continue
            shifted_false = ~pad[max_radius + dy : max_radius + dy + h, max_radius + dx : max_radius + dx + w]
            dist = np.where(shifted_false & (d < dist), d, dist)
    return dist


def build_sdf_outline_band(full_mask: Image.Image) -> Image.Image:
    """Build a silky calligraphic outline contour via sub-pixel Euclidean signed distance."""
    arr = np.asarray(full_mask, dtype=np.float32) / 255.0
    inside = arr >= 0.5
    d_in = compute_local_edt(inside, max_radius=8, pad_value=False)
    d_out = compute_local_edt(~inside, max_radius=6, pad_value=True)
    # Blend sub-pixel alpha crossing into the integer grid EDT to eliminate stair-stepping
    sdf = np.where(inside, -d_in, d_out) + (0.5 - arr) * 0.85

    outer_edge = 1.0 - smoothstep(0.35, 1.85, sdf)
    inner_edge = smoothstep(-4.4, -2.5, sdf)
    band = np.clip(outer_edge * inner_edge, 0.0, 1.0)
    band_img = Image.fromarray(np.clip(np.round(band * 255.0), 0, 255).astype(np.uint8), mode="L")
    return band_img.filter(ImageFilter.GaussianBlur(radius=0.55))


def render_calligraphy_mask(
    text: str,
    max_w: int,
    max_h: int,
    max_scale: float,
    outline_only: bool,
    clearance_fn: callable,  # type: ignore[valid-type]
    min_clearance: float,
) -> tuple[Image.Image, Image.Image | None, tuple[int, int, int, int]]:
    """Render supersampled calligraphy alpha mask with pixel-exact SDF clearance and zero pinholes."""
    norm_text = unicodedata.normalize("NFC", text)
    font = ImageFont.truetype(str(FONT_PATH), size=300)

    scratch_w, scratch_h = 1400, 900
    scratch = Image.new("L", (scratch_w, scratch_h), 0)
    draw = ImageDraw.Draw(scratch)
    draw.text((220, 200), norm_text, font=font, fill=255)
    bbox = scratch.getbbox()
    if bbox is None:
        raise RuntimeError(f"Failed to render glyph {norm_text!r}")

    cropped_arr = np.asarray(scratch.crop(bbox), dtype=np.uint8)
    cropped_arr = fill_pinhole_voids(cropped_arr, max_area=20)
    cropped = Image.fromarray(cropped_arr, mode="L")
    cw, ch = cropped.size

    scale = min(max_w / cw, max_h / ch, max_scale)
    new_w = max(1, int(round(cw * scale)))
    new_h = max(1, int(round(ch * scale)))

    # Subtle optical vertical centering using ink center of mass (helps descenders like 'p' in Nhap)
    arr_c = cropped_arr.astype(np.float32)
    yy_c = np.arange(ch, dtype=np.float32)[:, None]
    mass = float(arr_c.sum())
    ink_cy = float((arr_c * yy_c).sum() / max(1.0, mass))
    optical_shift = int(round((ch * 0.5 - ink_cy) * scale * 0.28))

    # Selective isotropic SDF stroke compensation so wide 5-char words keep bold 48px legibility
    if outline_only:
        bold_r_final = 0.35
    else:
        bold_r_final = float(np.clip(1.65 - (scale - 0.55) * 1.4, 0.75, 1.55))

    def place_and_measure(cur_scale: float) -> tuple[Image.Image, tuple[int, int, int, int], float]:
        nw = max(1, int(round(cw * cur_scale)))
        nh = max(1, int(round(ch * cur_scale)))
        oshift = int(round((ch * 0.5 - ink_cy) * cur_scale * 0.28))
        # Apply gentle pre-downscale bolding in source space scaled proportionally
        pre_r = bold_r_final / max(0.35, cur_scale)
        pre_r = float(np.clip(pre_r, 0.35, 1.35))
        bold_src = Image.fromarray(smooth_circular_dilate(cropped_arr, pre_r), mode="L")
        hi = bold_src.resize((nw, nh), Image.Resampling.LANCZOS)
        hi_arr = fill_pinhole_voids(np.asarray(hi, dtype=np.uint8), max_area=24)
        hi = Image.fromarray(hi_arr, mode="L")

        ox = (CANVAS_SIZE - nw) // 2
        oy = (CANVAS_SIZE - nh) // 2 + oshift
        full = Image.new("L", (CANVAS_SIZE, CANVAS_SIZE), 0)
        full.paste(hi, (ox, oy))
        full_arr = np.asarray(full, dtype=np.uint8)
        ink_pts = full_arr > 24
        if not np.any(ink_pts):
            return full, (ox, oy, ox + nw, oy + nh), 999.0
        clr = float(clearance_fn(ink_pts).min())
        return full, (ox, oy, ox + nw, oy + nh), clr

    full_mask, g_bbox, actual_clearance = place_and_measure(scale)
    while actual_clearance < min_clearance and scale > 0.30:
        scale *= 0.96
        full_mask, g_bbox, actual_clearance = place_and_measure(scale)

    outline_band = build_sdf_outline_band(full_mask) if outline_only else None
    return full_mask, outline_band, g_bbox


def paint_glyph_layers(
    base: Image.Image,
    glyph_mask: Image.Image,
    outline_band: Image.Image | None,
    bbox: tuple[int, int, int, int],
    top_rgb: tuple[int, int, int],
    mid_rgb: tuple[int, int, int],
    bot_rgb: tuple[int, int, int],
    glow_rgb: tuple[int, int, int] | None,
    glow_strength: float,
    outline_only: bool,
) -> None:
    """Composite glyph halo, drop shadow, metallic gradient fill, and crisp edge bevel."""
    if glow_rgb is not None and glow_strength > 0.0:
        blur1 = glyph_mask.filter(ImageFilter.GaussianBlur(radius=14.0))
        b_arr = np.asarray(blur1, dtype=np.float32)
        glow_layer = np.zeros((CANVAS_SIZE, CANVAS_SIZE, 4), dtype=np.uint8)
        glow_layer[:, :, 0] = glow_rgb[0]
        glow_layer[:, :, 1] = glow_rgb[1]
        glow_layer[:, :, 2] = glow_rgb[2]
        glow_layer[:, :, 3] = np.clip(np.round(b_arr * glow_strength), 0, 255).astype(np.uint8)
        base.alpha_composite(Image.fromarray(glow_layer, mode="RGBA"))

    # Grounded dark ink drop shadow
    sh_src = outline_band if (outline_only and outline_band is not None) else glyph_mask
    sh_mask = Image.new("L", (CANVAS_SIZE, CANVAS_SIZE), 0)
    sh_mask.paste(sh_src, (2, 7))
    sh_blur = sh_mask.filter(ImageFilter.GaussianBlur(radius=5.5))
    sh_arr = np.asarray(sh_blur, dtype=np.float32) / 255.0
    sh_layer = np.zeros((CANVAS_SIZE, CANVAS_SIZE, 4), dtype=np.uint8)
    sh_layer[:, :, :3] = (5, 4, 2)
    sh_layer[:, :, 3] = np.clip(np.round(sh_arr * 215.0), 0, 255).astype(np.uint8)
    base.alpha_composite(Image.fromarray(sh_layer, mode="RGBA"))

    _, y0, _, y1 = bbox
    h = max(1.0, float(y1 - y0))
    yy = np.arange(CANVAS_SIZE, dtype=np.float32)[:, None]
    t = np.clip((yy - float(y0)) / h, 0.0, 1.0)

    top = np.array(top_rgb, dtype=np.float32)
    mid = np.array(mid_rgb, dtype=np.float32)
    bot = np.array(bot_rgb, dtype=np.float32)
    u = np.clip(t / 0.48, 0.0, 1.0)
    l = np.clip((t - 0.48) / 0.52, 0.0, 1.0)
    row_rgb = np.where(
        t < 0.48,
        top[None, :] * (1.0 - u) + mid[None, :] * u,
        mid[None, :] * (1.0 - l) + bot[None, :] * l,
    )
    rgb = np.broadcast_to(row_rgb[:, None, :], (CANVAS_SIZE, CANVAS_SIZE, 3)).copy()

    if outline_only and outline_band is not None:
        # Clean matte charcoal interior recess + sharp silver-slate calligraphic outline
        full_arr = np.asarray(glyph_mask, dtype=np.float32) / 255.0
        rim_arr = np.asarray(outline_band, dtype=np.float32) / 255.0
        fill_rgba = np.zeros((CANVAS_SIZE, CANVAS_SIZE, 4), dtype=np.uint8)
        fill_rgba[:, :, :3] = (46, 51, 59)
        fill_rgba[:, :, 3] = np.clip(np.round(full_arr * 86.0), 0, 255).astype(np.uint8)
        base.alpha_composite(Image.fromarray(fill_rgba, mode="RGBA"))

        rim_rgba = np.concatenate([rgb, (rim_arr * 250.0)[:, :, None]], axis=2)
        base.alpha_composite(Image.fromarray(np.clip(np.round(rim_rgba), 0, 255).astype(np.uint8), mode="RGBA"))
        return

    # Subtle top-edge specular catchlight on calligraphy strokes
    shifted_down = Image.new("L", (CANVAS_SIZE, CANVAS_SIZE), 0)
    shifted_down.paste(glyph_mask, (1, 3))
    m_arr = np.asarray(glyph_mask, dtype=np.float32) / 255.0
    sd_arr = np.asarray(shifted_down, dtype=np.float32) / 255.0
    top_bevel = np.clip(m_arr - sd_arr, 0.0, 1.0)
    rgb = rgb + top_bevel[:, :, None] * np.array([28.0, 24.0, 14.0], dtype=np.float32)

    alpha = np.clip(m_arr * 255.0, 0.0, 255.0)[:, :, None]
    rgba = np.concatenate([rgb, alpha], axis=2)
    base.alpha_composite(Image.fromarray(np.clip(np.round(rgba), 0, 255).astype(np.uint8), mode="RGBA"))


def draw_vermilion_accent(
    canvas: Image.Image,
    cx: float,
    cy: float,
    mode: str,
    tilt_deg: float = -6.0,
) -> float:
    """Draw a glossy vermilion lacquer dot or carved cinnabar chop crest; returns outer radius."""
    if mode == "none":
        return 0.0

    yy, xx = np.mgrid[0:CANVAS_SIZE, 0:CANVAS_SIZE].astype(np.float32)
    if mode == "dot":
        rr = np.hypot(xx - cx, yy - cy)
        r_dot = 13.0
        a = 1.0 - smoothstep(r_dot - 1.5, r_dot + 1.0, rr)
        hl = np.exp(-(((xx - (cx - 3.2)) ** 2 + (yy - (cy - 3.4)) ** 2) / 22.0))
        rim_dark = smoothstep(r_dot * 0.52, r_dot, rr) * 0.34
        rgb = np.zeros((CANVAS_SIZE, CANVAS_SIZE, 3), dtype=np.float32)
        rgb[:, :, 0] = 222.0 * (1.0 - rim_dark) + hl * 34.0
        rgb[:, :, 1] = 48.0 * (1.0 - rim_dark) + hl * 44.0
        rgb[:, :, 2] = 24.0 * (1.0 - rim_dark) + hl * 26.0

        glow_a = np.exp(-(rr ** 2) / 360.0) * 0.34
        glow = np.zeros((CANVAS_SIZE, CANVAS_SIZE, 4), dtype=np.uint8)
        glow[:, :, :3] = (232, 64, 28)
        glow[:, :, 3] = np.clip(np.round(glow_a * 255.0), 0, 255).astype(np.uint8)
        canvas.alpha_composite(Image.fromarray(glow, mode="RGBA"))

        dot_rgba = np.concatenate([rgb, (a * 252.0)[:, :, None]], axis=2)
        canvas.alpha_composite(Image.fromarray(np.clip(np.round(dot_rgba), 0, 255).astype(np.uint8), mode="RGBA"))
        return r_dot + 4.0

    # Miniature carved cinnabar chop crest (Tier 5): crisp 29x29px stamp at 512px
    rad = math.radians(tilt_deg)
    ca, sa = math.cos(rad), math.sin(rad)
    lx = (xx - cx) * ca + (yy - cy) * sa
    ly = -(xx - cx) * sa + (yy - cy) * ca
    half = 14.5
    corner_r = 3.0
    qx = np.maximum(np.abs(lx) - (half - corner_r), 0.0)
    qy = np.maximum(np.abs(ly) - (half - corner_r), 0.0)
    sdf = np.hypot(qx, qy) - corner_r
    alpha = 1.0 - smoothstep(-1.0, 1.0, sdf)

    glow_a = np.exp(-np.maximum(sdf, 0.0) ** 2 / 58.0) * 0.42
    glow = np.zeros((CANVAS_SIZE, CANVAS_SIZE, 4), dtype=np.uint8)
    glow[:, :, :3] = (238, 66, 30)
    glow[:, :, 3] = np.clip(np.round(glow_a * 255.0), 0, 255).astype(np.uint8)
    canvas.alpha_composite(Image.fromarray(glow, mode="RGBA"))

    # Crisp traditional seal-script frame and symmetric chop mark
    frame_box = np.maximum(np.abs(lx), np.abs(ly))
    outer_border = 1.0 - smoothstep(0.0, 1.3, np.abs(frame_box - 10.6))
    v_center = (1.0 - smoothstep(0.0, 1.3, np.abs(lx))) * (np.abs(ly) < 7.6)
    h_top = (1.0 - smoothstep(0.0, 1.25, np.abs(ly + 4.6))) * (np.abs(lx) < 6.8)
    h_mid = (1.0 - smoothstep(0.0, 1.25, np.abs(ly))) * (np.abs(lx) < 5.0)
    h_bot = (1.0 - smoothstep(0.0, 1.25, np.abs(ly - 4.6))) * (np.abs(lx) < 6.8)
    v_sides = (1.0 - smoothstep(0.0, 1.2, np.abs(np.abs(lx) - 6.0))) * (np.abs(ly) < 4.6)
    carve = np.clip(
        np.maximum.reduce([outer_border, v_center, h_top, h_mid, h_bot, v_sides]),
        0.0,
        1.0,
    )

    cinnabar = np.array([214.0, 38.0, 20.0], dtype=np.float32)
    inlay = np.array([255.0, 232.0, 178.0], dtype=np.float32)
    shade = np.clip(1.04 - 0.22 * smoothstep(-3.8, 0.0, sdf), 0.76, 1.06)
    rgb = cinnabar[None, None, :] * shade[:, :, None] * (1.0 - carve[:, :, None] * 0.86) + inlay[None, None, :] * (
        carve[:, :, None] * 0.86
    )
    rgba = np.concatenate([rgb, (alpha * 255.0)[:, :, None]], axis=2)
    canvas.alpha_composite(Image.fromarray(np.clip(np.round(rgba), 0, 255).astype(np.uint8), mode="RGBA"))
    return half * 1.42 + 4.0


def build_xinfa_seal(spec: XinfaTierSpec) -> tuple[Image.Image, np.ndarray]:
    """Render one strictly circular ink-and-gold lacquer medallion for Tam Phap."""
    xx, yy, dx, dy, rr, theta = make_grid()
    rng = np.random.default_rng(7100 + spec.tier)

    canvas = Image.new("RGBA", (CANVAS_SIZE, CANVAS_SIZE), (0, 0, 0, 0))

    # 1. Luminous outer radial aura halo fading smoothly to 0 well before border (r=248)
    if spec.outer_aura_rgb is not None and spec.outer_aura_strength > 0.0:
        r_start = spec.disc_radius - 6.0
        r_end = 248.0
        falloff = (1.0 - smoothstep(r_start, r_end, rr)) ** 1.65
        aura_strength = falloff * spec.outer_aura_strength
        if spec.tier >= 5:
            rays = 0.82 + 0.18 * np.cos(theta * 12.0 + 0.4)
            aura_strength = aura_strength * rays

        aura_rgba = np.zeros((CANVAS_SIZE, CANVAS_SIZE, 4), dtype=np.float32)
        aura_rgba[:, :, :3] = np.array(spec.outer_aura_rgb, dtype=np.float32)
        if spec.pearl_jade_shimmer:
            # Dual subtle pearlescent-jade radiance balanced across opposite arcs
            jade_mix = (0.5 + 0.5 * np.cos(theta * 2.0 + 0.9)) * 0.24
            jade_rgb = np.array([182.0, 244.0, 222.0], dtype=np.float32)
            aura_rgba[:, :, :3] = (
                aura_rgba[:, :, :3] * (1.0 - jade_mix[:, :, None]) + jade_rgb[None, None, :] * jade_mix[:, :, None]
            )
        aura_rgba[:, :, 3] = np.clip(aura_strength * 255.0, 0.0, 255.0)
        canvas.alpha_composite(Image.fromarray(np.round(aura_rgba).astype(np.uint8), mode="RGBA"))

    # 2. Strictly circular sumi-e silhouette (gentle painterly circumference variation, zero protruding tabs)
    ang_wobble = make_angular_noise(theta, 32, 2100 + spec.tier)
    wobble_amp = 0.60 if spec.tier <= 2 else 0.30
    r_eff = rr + ang_wobble * wobble_amp
    disc_alpha_mask = 1.0 - smoothstep(spec.disc_radius - 1.3, spec.disc_radius + 1.3, r_eff)

    # 3. Hand-rubbed dark ink-lacquer interior texture
    t_rad = np.clip(rr / max(1.0, spec.ring_inner), 0.0, 1.0) ** 1.35
    c_rgb = np.array(spec.disc_center_rgb, dtype=np.float32)
    e_rgb = np.array(spec.disc_edge_rgb, dtype=np.float32)
    lathe = np.sin(rr * 0.32 + ang_wobble * 0.4) * 1.15
    grain = rng.normal(0.0, 1.25, (CANVAS_SIZE, CANVAS_SIZE)).astype(np.float32)
    sheen = np.clip(-dx * 0.018 - dy * 0.022, -4.0, 6.0)
    core_rgb = (
        c_rgb[None, None, :] * (1.0 - t_rad[:, :, None])
        + e_rgb[None, None, :] * t_rad[:, :, None]
        + (lathe + grain + sheen)[:, :, None]
    )

    if spec.inner_glow_rgb is not None and spec.inner_glow_strength > 0.0:
        inner_rim = np.exp(-((rr - (spec.ring_inner - 10.0)) ** 2) / 1450.0)
        inner_g = np.array(spec.inner_glow_rgb, dtype=np.float32)
        core_rgb = core_rgb + inner_g[None, None, :] * (inner_rim[:, :, None] * spec.inner_glow_strength)

    # 4. Painterly brushed-gold / brushed-lacquer circular rings matching wuxia-seals/
    light_dir = 0.5 + 0.5 * np.cos(theta + math.pi * 0.72)
    arc_streak_a = make_angular_noise(theta, 28, 3100 + spec.tier)
    arc_streak_b = make_angular_noise(theta + 0.5, 44, 3200 + spec.tier)
    arc_streak_c = make_angular_noise(theta - 0.3, 64, 3300 + spec.tier)
    band_wave = 0.5 + 0.5 * np.sin((rr - spec.ring_inner) * 0.85 + arc_streak_a * 1.35)
    fine_bristle = 0.5 + 0.5 * np.sin((rr - spec.ring_inner) * 2.1 + arc_streak_c * 1.6)
    tangential_brush = arc_streak_a * band_wave + arc_streak_b * (1.0 - band_wave) + (fine_bristle - 0.5) * 0.45

    def ring_band(r0: float, r1: float, feather: float = 1.25) -> np.ndarray:
        return smoothstep(r0 - feather, r0 + feather, rr) * (1.0 - smoothstep(r1 - feather, r1 + feather, rr))

    ring_lit = np.array(spec.ring_lit_rgb, dtype=np.float32)
    ring_mid = np.array(spec.ring_mid_rgb, dtype=np.float32)
    ring_dark = np.array(spec.ring_dark_rgb, dtype=np.float32)

    def shaded_metal(t_light: np.ndarray, streak: np.ndarray) -> np.ndarray:
        tl = np.clip(t_light + streak * 0.13, 0.0, 1.0)
        hi = np.clip((tl - 0.50) / 0.50, 0.0, 1.0)
        lo = np.clip(tl / 0.50, 0.0, 1.0)
        return np.where(
            tl[:, :, None] >= 0.50,
            ring_mid[None, None, :] * (1.0 - hi[:, :, None]) + ring_lit[None, None, :] * hi[:, :, None],
            ring_dark[None, None, :] * (1.0 - lo[:, :, None]) + ring_mid[None, None, :] * lo[:, :, None],
        )

    metal_rgb = shaded_metal(light_dir, tangential_brush)
    bevel_profile = np.sin(
        np.clip((rr - spec.ring_inner) / max(1.0, spec.disc_radius - spec.ring_inner), 0.0, 1.0) * math.pi
    )
    metal_rgb = metal_rgb * (0.85 + 0.28 * bevel_profile[:, :, None])

    ring_mask = np.zeros_like(rr)
    if spec.filigree_segments > 0:
        outer_crown = ring_band(spec.disc_radius - 10.5, spec.disc_radius, 1.2)
        inner_hair = ring_band(spec.ring_inner, spec.ring_inner + 5.5, 1.1)
        track_mid = 0.5 * (spec.ring_inner + 5.5 + spec.disc_radius - 10.5)

        seg_angle = (2.0 * math.pi) / float(spec.filigree_segments)
        a_local = ((theta + math.pi) % seg_angle) / seg_angle - 0.5
        in_arc = np.abs(a_local) < 0.36
        rail_a = ring_band(track_mid - 4.2, track_mid - 1.2, 1.0) * in_arc
        rail_b = ring_band(track_mid + 1.2, track_mid + 4.2, 1.0) * in_arc
        boss_dist = np.hypot(rr - track_mid, a_local * seg_angle * track_mid)
        boss = 1.0 - smoothstep(4.2, 6.4, boss_dist)
        ring_mask = np.clip(np.maximum.reduce([outer_crown, inner_hair, rail_a, rail_b, boss]), 0.0, 1.0)
    elif spec.double_ring:
        outer_r = ring_band(spec.disc_radius - 11.5, spec.disc_radius, 1.2)
        inner_r = ring_band(spec.ring_inner, spec.ring_inner + 6.5, 1.1)
        ring_mask = np.clip(np.maximum(outer_r, inner_r), 0.0, 1.0)
    else:
        outer_r = ring_band(spec.ring_inner, spec.disc_radius, 1.3)
        # Painterly concentric sumi-e hairline texture inside the ring collar
        inner_hair_track = ring_band(spec.ring_inner + 2.0, spec.disc_radius - 2.5, 1.0)
        hair_mod = 1.0 - inner_hair_track * np.clip(0.24 * (1.0 - fine_bristle), 0.0, 0.28)
        ring_mask = np.clip(outer_r * hair_mod, 0.0, 1.0)

        if spec.song_notches:
            # Inlaid Song corner notch brackets at 45/135/225/315 deg strictly inside the circular collar
            a_corner = (theta % (math.pi * 0.5)) - math.pi * 0.25
            arc_mm = np.abs(a_corner) * rr
            track_mid = 0.5 * (spec.ring_inner + spec.disc_radius)
            # Crisp dark-lacquer corner notch channel + raised central Song clasp bar
            channel_slot = (
                ring_band(track_mid - 3.8, track_mid + 3.8, 0.9)
                * (1.0 - smoothstep(18.0, 21.0, arc_mm))
                * smoothstep(5.5, 8.0, arc_mm)
            )
            clasp_bar = ring_band(spec.ring_inner + 2.0, spec.disc_radius - 2.0, 0.9) * (
                1.0 - smoothstep(2.8, 4.4, arc_mm)
            )
            ring_mask = np.clip(ring_mask * (1.0 - channel_slot * 0.88) + clasp_bar * 0.95, 0.0, 1.0)

    # Subtle pearl-jade iridescent shimmer highlight on Tier 5 (balanced dual specular highlight)
    if spec.pearl_jade_shimmer:
        jade_band = ring_band(spec.ring_inner + 2.5, spec.ring_inner + 8.5, 1.2)
        jade_lobe = np.clip(0.30 + 0.70 * np.cos(theta * 2.0 + 0.9) ** 2, 0.15, 1.0)
        jade_col = np.array([196.0, 246.0, 228.0], dtype=np.float32)
        jade_weight = jade_band * jade_lobe * 0.56
        metal_rgb = metal_rgb * (1.0 - jade_weight[:, :, None]) + jade_col[None, None, :] * jade_weight[:, :, None]
        ring_mask = np.clip(np.maximum(ring_mask, jade_band * 0.82), 0.0, 1.0)

    disc_rgb = core_rgb * (1.0 - ring_mask[:, :, None]) + metal_rgb * ring_mask[:, :, None]
    disc_rgba = np.concatenate([disc_rgb, (disc_alpha_mask * spec.disc_alpha)[:, :, None]], axis=2)
    canvas.alpha_composite(Image.fromarray(np.clip(np.round(disc_rgba), 0, 255).astype(np.uint8), mode="RGBA"))

    # 5. Vermilion lacquer dot or carved miniature seal crest (upper-right pocket)
    v_center: tuple[float, float] | None = None
    v_safe_r = 0.0
    if spec.vermilion_mode != "none":
        v_r = spec.ring_inner - (28.0 if spec.vermilion_mode == "crest" else 25.0)
        v_ang = -math.pi * 0.25
        vx = CENTER + v_r * math.cos(v_ang)
        vy = CENTER + v_r * math.sin(v_ang)
        v_safe_r = draw_vermilion_accent(canvas, vx, vy, spec.vermilion_mode, tilt_deg=-7.0)
        v_center = (vx, vy)

    # 6. Supersampled calligraphic glyph with strict radial + vermilion clearance
    def circle_clearance(ink_pts: np.ndarray) -> np.ndarray:
        clr = (spec.ring_inner - 15.0) - rr[ink_pts]
        if v_center is not None:
            v_dist = np.hypot(xx[ink_pts] - v_center[0], yy[ink_pts] - v_center[1]) - (v_safe_r + 8.0)
            clr = np.minimum(clr, v_dist)
        return clr

    glyph_mask, outline_band, g_bbox = render_calligraphy_mask(
        spec.glyph,
        max_w=326,
        max_h=202,
        max_scale=0.88,
        outline_only=spec.outline_only,
        clearance_fn=circle_clearance,
        min_clearance=0.0,
    )
    paint_glyph_layers(
        canvas,
        glyph_mask,
        outline_band,
        g_bbox,
        spec.glyph_top,
        spec.glyph_mid,
        spec.glyph_bot,
        spec.glyph_glow_rgb,
        spec.glyph_glow_strength,
        spec.outline_only,
    )

    out_img = canvas.resize((FINAL_SIZE, FINAL_SIZE), Image.Resampling.LANCZOS)
    return out_img, np.asarray(glyph_mask)


def build_vohoc_seal(spec: VohocTierSpec) -> tuple[Image.Image, np.ndarray]:
    """Render one angular chamfered octagonal-diamond martial crest for Vo Hoc."""
    xx, yy, dx, dy, rr, theta = make_grid()
    dx_abs = np.abs(dx)
    dy_abs = np.abs(dy)
    rng = np.random.default_rng(8200 + spec.tier)

    canvas = Image.new("RGBA", (CANVAS_SIZE, CANVAS_SIZE), (0, 0, 0, 0))

    d_oct, facet = chamfered_diamond_sdf(dx_abs, dy_abs, spec.diag_span, spec.tip_clamp)
    d_spear, spear_is_ew, spear_progress = spear_tip_finials_sdf(dx_abs, dy_abs, spec.tip_clamp, spec.spear_tips)
    d_outer = np.minimum(d_oct, d_spear)
    d_inner = d_oct + spec.bevel_width

    # Smooth circular outer fade by r=249 -> zero square-box clipping around spear tips
    radial_bound = 1.0 - smoothstep(234.0, 249.0, rr)

    # 1. Outer aura layers (Tier 4 warm golden-jade auric ember halo, Tier 5 radiant sword-intent halo)
    if spec.ember_aura:
        ember_falloff = np.exp(-np.maximum(d_outer, 0.0) ** 2 / 340.0) * (1.0 - smoothstep(6.0, 32.0, d_outer))
        ember_fluct = 0.84 + 0.16 * make_angular_noise(theta, 96, 8400)
        ember_a = ember_falloff * ember_fluct * radial_bound * 0.62
        ember_rgb = np.zeros((CANVAS_SIZE, CANVAS_SIZE, 3), dtype=np.float32)
        t_em = np.clip(np.maximum(d_outer, 0.0) / 30.0, 0.0, 1.0)
        ember_rgb[:, :, 0] = 255.0 * (1.0 - t_em) + 218.0 * t_em
        ember_rgb[:, :, 1] = 216.0 * (1.0 - t_em) + 132.0 * t_em
        ember_rgb[:, :, 2] = 104.0 * (1.0 - t_em) + 46.0 * t_em

        spark_mask = np.zeros_like(rr)
        for _ in range(18):
            ang = rng.uniform(0.0, 2.0 * math.pi)
            dist = rng.uniform(184.0, 218.0)
            sx = CENTER + dist * math.cos(ang)
            sy = CENTER + dist * math.sin(ang)
            if math.hypot(sx - CENTER, sy - CENTER) < 228.0:
                sr = np.hypot(xx - sx, yy - sy)
                sz = rng.uniform(1.6, 2.8)
                spark_mask = np.maximum(spark_mask, np.exp(-(sr ** 2) / (sz * sz)))
        spark_mask *= (d_outer > 2.0) * radial_bound
        ember_a = np.clip(ember_a + spark_mask * 0.85, 0.0, 1.0)
        ember_rgb = ember_rgb * (1.0 - spark_mask[:, :, None] * 0.45) + np.array([255.0, 242.0, 176.0]) * (
            spark_mask[:, :, None] * 0.45
        )

        em_rgba = np.concatenate([ember_rgb, (ember_a * 255.0)[:, :, None]], axis=2)
        canvas.alpha_composite(Image.fromarray(np.clip(np.round(em_rgba), 0, 255).astype(np.uint8), mode="RGBA"))

    if spec.sword_halo:
        bloom = np.exp(-np.maximum(d_outer, 0.0) ** 2 / 560.0) * (1.0 - smoothstep(8.0, 36.0, d_outer))
        beam_v = np.exp(-(dx_abs ** 2) / (5.2 ** 2)) * (1.0 - smoothstep(196.0, 245.0, dy_abs))
        beam_h = np.exp(-(dy_abs ** 2) / (5.2 ** 2)) * (1.0 - smoothstep(196.0, 245.0, dx_abs))
        beam_peak = np.maximum(beam_v, beam_h)
        halo_a = np.clip(bloom * 0.64 + beam_peak * 0.78, 0.0, 1.0) * radial_bound
        halo_rgb = np.array([255.0, 224.0, 126.0], dtype=np.float32)[None, None, :]
        halo_core = beam_peak[:, :, None] * np.array([255.0, 250.0, 220.0], dtype=np.float32)
        rgb_h = halo_rgb * (1.0 - 0.55 * beam_peak[:, :, None]) + halo_core * 0.55
        ha_rgba = np.concatenate([rgb_h, (halo_a * 255.0)[:, :, None]], axis=2)
        canvas.alpha_composite(Image.fromarray(np.clip(np.round(ha_rgba), 0, 255).astype(np.uint8), mode="RGBA"))

    # 2. Faceted 3D metallic bevel & forged core plate
    outer_mask = 1.0 - smoothstep(-1.2, 1.2, d_outer)

    nx = np.where(facet == 1, np.sign(dx), np.where(facet == 0, np.sign(dx) * 0.7071, 0.0))
    ny = np.where(facet == 2, np.sign(dy), np.where(facet == 0, np.sign(dy) * 0.7071, 0.0))

    in_spear = (d_spear < d_oct) & (spec.spear_tips > 0.0)
    if np.any(in_spear):
        ew_ny = np.where(dy >= 0.0, 0.75, -0.75)
        ew_nx = np.sign(dx) * 0.66
        ns_nx = np.where(dx >= 0.0, 0.75, -0.75)
        ns_ny = np.sign(dy) * 0.66
        nx = np.where(in_spear, np.where(spear_is_ew, ew_nx, ns_nx), nx)
        ny = np.where(in_spear, np.where(spear_is_ew, ew_ny, ns_ny), ny)

    ndotl = nx * (-0.65) + ny * (-0.76)
    light_t = np.clip(0.5 + 0.5 * ndotl, 0.0, 1.0)

    diag_streak1 = rng.normal(0.0, 1.0, CANVAS_SIZE * 2).astype(np.float32)
    idx1 = np.clip(((dx - dy) + CANVAS_SIZE).astype(np.int32), 0, CANVAS_SIZE * 2 - 1)
    idx2 = np.clip(((dx + dy) + CANVAS_SIZE).astype(np.int32), 0, CANVAS_SIZE * 2 - 1)
    steel_grain = (diag_streak1[idx1] * 0.55 + diag_streak1[idx2] * 0.45) * 0.06
    micro_grain = rng.normal(0.0, 1.25, (CANVAS_SIZE, CANVAS_SIZE)).astype(np.float32)

    bevel_t = np.clip((-d_oct) / max(1.0, spec.bevel_width), 0.0, 1.0)
    ridge_peak = 1.0 - np.abs(bevel_t * 2.0 - 1.0)
    bevel_shade = np.clip(light_t * 0.74 + ridge_peak * 0.28 + steel_grain, 0.0, 1.0)

    def eval_metal_ramp(
        t_val: np.ndarray,
        c_lit: tuple[float, float, float],
        c_mid: tuple[float, float, float],
        c_dark: tuple[float, float, float],
    ) -> np.ndarray:
        lit = np.array(c_lit, dtype=np.float32)
        mid = np.array(c_mid, dtype=np.float32)
        dark = np.array(c_dark, dtype=np.float32)
        hi = np.clip((t_val - 0.5) * 2.0, 0.0, 1.0)[:, :, None]
        lo = np.clip(t_val * 2.0, 0.0, 1.0)[:, :, None]
        return np.where(
            t_val[:, :, None] >= 0.5,
            mid[None, None, :] * (1.0 - hi) + lit[None, None, :] * hi,
            dark[None, None, :] * (1.0 - lo) + mid[None, None, :] * lo,
        )

    outer_bevel_rgb = eval_metal_ramp(bevel_shade, spec.outer_lit_rgb, spec.outer_mid_rgb, spec.outer_dark_rgb)
    inner_bevel_rgb = eval_metal_ramp(bevel_shade, spec.inner_lit_rgb, spec.inner_mid_rgb, spec.inner_dark_rgb)

    if spec.double_razor:
        split_d = -spec.bevel_width * 0.46
        groove = np.exp(-((d_oct - split_d) ** 2) / 3.8)
        use_inner = smoothstep(split_d + 1.5, split_d - 1.5, d_oct)
        frame_rgb = outer_bevel_rgb * (1.0 - use_inner[:, :, None]) + inner_bevel_rgb * use_inner[:, :, None]
        frame_rgb = frame_rgb * (1.0 - groove[:, :, None] * 0.76)
        if spec.tier == 4:
            frame_rgb = frame_rgb + groove[:, :, None] * np.array([218.0, 128.0, 32.0], dtype=np.float32) * 0.48
    else:
        split_d = -spec.bevel_width * 0.68
        use_inner = smoothstep(split_d + 2.0, split_d - 2.0, d_oct)
        frame_rgb = outer_bevel_rgb * (1.0 - use_inner[:, :, None]) + inner_bevel_rgb * use_inner[:, :, None]

    if spec.spear_tips > 0.0:
        spine_ew = np.exp(-(dy_abs ** 2) / 3.2) * spear_is_ew * (spear_progress > 0.0)
        spine_ns = np.exp(-(dx_abs ** 2) / 3.2) * (~spear_is_ew) * (spear_progress > 0.0)
        spine = np.maximum(spine_ew, spine_ns) * in_spear
        frame_rgb = frame_rgb + spine[:, :, None] * 38.0

    t_core = np.clip(1.0 + d_inner / 185.0, 0.0, 1.0) ** 1.30
    cc_rgb = np.array(spec.core_center_rgb, dtype=np.float32)
    ce_rgb = np.array(spec.core_edge_rgb, dtype=np.float32)
    # Jewel cabochon diagonal specular facet sheen across dark-jade interior
    cabochon_sweep = np.exp(-((dx + dy + 54.0) ** 2) / (118.0 ** 2)) * 0.24
    jade_sheen = cabochon_sweep * (1.0 + 0.35 * (spec.tier / 5.0))
    core_rgb = (
        cc_rgb[None, None, :] * (1.0 - t_core[:, :, None])
        + ce_rgb[None, None, :] * t_core[:, :, None]
        + (steel_grain * 14.0 + micro_grain * 0.85)[:, :, None]
        + jade_sheen[:, :, None] * np.array([62.0, 118.0, 94.0], dtype=np.float32)
    )

    if spec.ember_aura:
        ember_inner = np.exp(-(np.maximum(-d_inner, 0.0) ** 2) / 280.0)
        core_rgb = core_rgb + ember_inner[:, :, None] * np.array([46.0, 78.0, 48.0], dtype=np.float32)
    elif spec.sword_halo:
        gold_inner = np.exp(-(np.maximum(-d_inner, 0.0) ** 2) / 360.0)
        core_rgb = core_rgb + gold_inner[:, :, None] * np.array([72.0, 76.0, 28.0], dtype=np.float32)

    # Delicate inner chamfered filigree inlay track inside the dark-jade cabochon
    filigree_offset = -9.5 if spec.tier >= 1 else -7.5
    filigree_line = np.exp(-((d_inner - filigree_offset) ** 2) / 2.2) * (d_inner < -2.0)
    filigree_alpha = 0.38 if spec.tier == 0 else (0.58 if spec.tier == 1 else 0.78)
    filigree_col = np.array(spec.inner_lit_rgb, dtype=np.float32)
    core_rgb = core_rgb * (1.0 - filigree_line[:, :, None] * filigree_alpha) + filigree_col[None, None, :] * (
        filigree_line[:, :, None] * filigree_alpha
    )
    if spec.tier >= 2:
        # Four delicate corner jewel studs on the inner filigree frame
        stud_d = np.minimum(
            np.hypot(dx_abs - 98.0, dy_abs - 98.0),
            np.minimum(np.hypot(dx_abs, dy_abs - 178.0), np.hypot(dx_abs - 178.0, dy_abs)),
        )
        stud_mask = (1.0 - smoothstep(2.4, 4.2, stud_d)) * (d_inner < -4.0)
        core_rgb = core_rgb * (1.0 - stud_mask[:, :, None] * 0.85) + np.array(spec.outer_lit_rgb, dtype=np.float32) * (
            stud_mask[:, :, None] * 0.85
        )

    inner_lip_shadow = np.exp(-(np.maximum(-d_inner, 0.0) ** 2) / 22.0) * (d_inner < 0.0)
    core_rgb = core_rgb * (1.0 - inner_lip_shadow[:, :, None] * 0.55)

    is_core = 1.0 - smoothstep(-1.4, 1.4, d_inner)
    crest_rgb = frame_rgb * (1.0 - is_core[:, :, None]) + core_rgb * is_core[:, :, None]
    crest_rgba = np.concatenate([crest_rgb, (outer_mask * 255.0)[:, :, None]], axis=2)
    canvas.alpha_composite(Image.fromarray(np.clip(np.round(crest_rgba), 0, 255).astype(np.uint8), mode="RGBA"))

    # 3. Vermilion martial dot or carved seal crest inside upper-right diamond quadrant
    v_center: tuple[float, float] | None = None
    v_safe_r = 0.0
    if spec.vermilion_mode != "none":
        offset = 76.0
        vx, vy = CENTER + offset, CENTER - offset
        v_safe_r = draw_vermilion_accent(canvas, vx, vy, spec.vermilion_mode, tilt_deg=-7.0)
        v_center = (vx, vy)

    # 4. Supersampled martial calligraphy with pixel-exact SDF diamond + vermilion clearance
    def diamond_clearance(ink_pts: np.ndarray) -> np.ndarray:
        clr = (-d_inner[ink_pts]) - 13.5
        if v_center is not None:
            v_dist = np.hypot(xx[ink_pts] - v_center[0], yy[ink_pts] - v_center[1]) - (v_safe_r + 7.0)
            clr = np.minimum(clr, v_dist)
        return clr

    glyph_mask, _, g_bbox = render_calligraphy_mask(
        spec.glyph,
        max_w=342,
        max_h=196,
        max_scale=0.92,
        outline_only=False,
        clearance_fn=diamond_clearance,
        min_clearance=0.0,
    )
    paint_glyph_layers(
        canvas,
        glyph_mask,
        None,
        g_bbox,
        spec.glyph_top,
        spec.glyph_mid,
        spec.glyph_bot,
        spec.glyph_glow_rgb,
        spec.glyph_glow_strength,
        outline_only=False,
    )

    # 5. Subtle warm-gold diamond bevel light flare on Tier 5 (symmetric chamfer glints)
    if spec.light_flare:
        flare_positions = (
            (CENTER - 117.0, CENTER - 117.0, 14.0, 0.72),
            (CENTER + 117.0, CENTER + 117.0, 12.0, 0.52),
        )
        flare_layer = np.zeros((CANVAS_SIZE, CANVAS_SIZE, 4), dtype=np.float32)
        for fx, fy, fsize, falpha in flare_positions:
            lx = xx - fx
            ly = yy - fy
            fr = np.hypot(lx, ly)
            # 45-deg soft golden glint star aligned with the diamond chamfer
            u = (lx + ly) * 0.70710678
            v = (lx - ly) * 0.70710678
            glint_u = np.exp(-((v / 2.2) ** 2)) * np.exp(-np.abs(u) / fsize)
            glint_v = np.exp(-((u / 2.2) ** 2)) * np.exp(-np.abs(v) / fsize)
            core_glint = np.exp(-(fr ** 2) / 36.0)
            soft_bloom = np.exp(-(fr ** 2) / 220.0) * 0.36
            inten = np.clip((core_glint + soft_bloom + 0.65 * np.maximum(glint_u, glint_v)) * falpha, 0.0, 1.0)
            flare_layer[:, :, :3] = np.maximum(
                flare_layer[:, :, :3],
                inten[:, :, None] * np.array([255.0, 240.0, 186.0], dtype=np.float32),
            )
            flare_layer[:, :, 3] = np.maximum(flare_layer[:, :, 3], inten * 255.0 * radial_bound)
        canvas.alpha_composite(Image.fromarray(np.clip(np.round(flare_layer), 0, 255).astype(np.uint8), mode="RGBA"))

    out_img = canvas.resize((FINAL_SIZE, FINAL_SIZE), Image.Resampling.LANCZOS)
    return out_img, np.asarray(glyph_mask)


def count_small_pinholes(mask_u8: np.ndarray, max_area: int = 40) -> list[int]:
    """Return list of enclosed hole areas <= max_area inside the rendered glyph mask."""
    binary = mask_u8 >= 128
    h, w = binary.shape
    padded = np.pad(binary, 1, mode="constant", constant_values=False)
    bg = ~padded
    visited = np.zeros_like(bg, dtype=bool)
    queue = collections.deque([(0, 0)])
    visited[0, 0] = True
    while queue:
        cy, cx = queue.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h + 2 and 0 <= nx < w + 2 and bg[ny, nx] and not visited[ny, nx]:
                visited[ny, nx] = True
                queue.append((ny, nx))
    holes = (bg & ~visited)[1:-1, 1:-1]
    if not np.any(holes):
        return []
    ys, xs = np.where(holes)
    seen = np.zeros_like(holes, dtype=bool)
    bad: list[int] = []
    for sy, sx in zip(ys.tolist(), xs.tolist()):
        if seen[sy, sx]:
            continue
        comp = [(sy, sx)]
        seen[sy, sx] = True
        idx = 0
        while idx < len(comp):
            cy, cx = comp[idx]
            idx += 1
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < h and 0 <= nx < w and holes[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    comp.append((ny, nx))
        if len(comp) <= max_area:
            bad.append(len(comp))
    return bad


def audit_png(path: Path, glyph_mask_hi: np.ndarray) -> dict[str, object]:
    """Verify 256x256 RGBA, transparent corners/edges, zero glyph clipping, and zero stroke pinholes."""
    img = Image.open(path)
    arr = np.asarray(img)
    assert img.size == (FINAL_SIZE, FINAL_SIZE), f"{path.name}: expected 256x256, got {img.size}"
    assert img.mode == "RGBA", f"{path.name}: expected RGBA, got {img.mode}"

    alpha = arr[:, :, 3]
    corners = (
        int(alpha[0, 0]),
        int(alpha[0, FINAL_SIZE - 1]),
        int(alpha[FINAL_SIZE - 1, 0]),
        int(alpha[FINAL_SIZE - 1, FINAL_SIZE - 1]),
    )
    assert corners == (0, 0, 0, 0), f"{path.name}: corner alpha not zero: {corners}"

    perimeter_max = int(
        max(
            alpha[0, :].max(),
            alpha[FINAL_SIZE - 1, :].max(),
            alpha[:, 0].max(),
            alpha[:, FINAL_SIZE - 1].max(),
        )
    )
    assert perimeter_max == 0, f"{path.name}: non-zero alpha on outer 1px border (max={perimeter_max})"

    border2_max = int(
        max(
            alpha[1, :].max(),
            alpha[FINAL_SIZE - 2, :].max(),
            alpha[:, 1].max(),
            alpha[:, FINAL_SIZE - 2].max(),
        )
    )
    assert border2_max <= 4, f"{path.name}: aura touches 2px edge (max={border2_max})"

    assert glyph_mask_hi[0, :].max() == 0 and glyph_mask_hi[-1, :].max() == 0
    assert glyph_mask_hi[:, 0].max() == 0 and glyph_mask_hi[:, -1].max() == 0

    pinholes = count_small_pinholes(glyph_mask_hi, max_area=40)
    assert not pinholes, f"{path.name}: interior stroke pinholes detected: {pinholes}"

    return {
        "name": path.name,
        "size_kb": round(path.stat().st_size / 1024.0, 1),
        "corner_0_0": int(alpha[0, 0]),
        "perimeter_max_alpha": perimeter_max,
        "border2_max_alpha": border2_max,
        "max_alpha": int(alpha.max()),
        "pinholes": len(pinholes),
    }


def render_contact_sheet(
    xinfa_paths: list[tuple[XinfaTierSpec, Path]],
    vohoc_paths: list[tuple[VohocTierSpec, Path]],
) -> None:
    """Render a dark-jade (#151916) comparison contact sheet with large 256px and 56px/32px meridian strips."""
    cols = 6
    rows = 2
    cell_w = 276
    cell_h = 316
    pad_outer = 24
    header_h = 54
    strip_h = 160
    sheet_w = pad_outer * 2 + cols * cell_w
    sheet_h = pad_outer * 2 + header_h + rows * cell_h + strip_h

    sheet = Image.new("RGBA", (sheet_w, sheet_h), (21, 25, 22, 255))
    draw = ImageDraw.Draw(sheet)

    title_font = ImageFont.truetype(str(LABEL_FONT_PATH), 20) if LABEL_FONT_PATH.exists() else ImageFont.load_default()
    label_font = ImageFont.truetype(str(LABEL_FONT_PATH), 14) if LABEL_FONT_PATH.exists() else ImageFont.load_default()
    sub_font = ImageFont.truetype(str(LABEL_FONT_PATH), 12) if LABEL_FONT_PATH.exists() else ImageFont.load_default()

    draw.text(
        (pad_outer, 20),
        "Vo Hoc Mastery Seals v2 (Sleek Dark-Jade & Gold Diamonds) + Tam Phap Seals (256x256 RGBA)",
        font=title_font,
        fill=(238, 214, 158, 255),
    )

    divider_col = (54, 62, 56, 255)
    y_grid_top = pad_outer + header_h
    for c in range(cols + 1):
        x = pad_outer + c * cell_w
        draw.line([(x, y_grid_top), (x, y_grid_top + rows * cell_h)], fill=divider_col, width=1)
    for r in range(rows + 1):
        y = y_grid_top + r * cell_h
        draw.line([(pad_outer, y), (pad_outer + cols * cell_w, y)], fill=divider_col, width=1)

    for r_idx, row_items in enumerate((vohoc_paths, xinfa_paths)):
        for c_idx, (spec, png_path) in enumerate(row_items):
            cell_x = pad_outer + c_idx * cell_w
            cell_y = y_grid_top + r_idx * cell_h
            icon = Image.open(png_path).convert("RGBA")
            sheet.alpha_composite(icon, (cell_x + (cell_w - FINAL_SIZE) // 2, cell_y + 10))
            label = f"{spec.filename} ({spec.glyph})"
            draw.text((cell_x + 14, cell_y + 272), label, font=label_font, fill=(235, 224, 198, 255))
            draw.text((cell_x + 14, cell_y + 292), spec.subtitle, font=sub_font, fill=(158, 172, 162, 255))

    # Scale verification strip: 56px active seals + 32px connected golden meridian track
    sy = y_grid_top + rows * cell_h + 18
    draw.rounded_rectangle(
        (pad_outer, sy, sheet_w - pad_outer, sy + strip_h - 24),
        radius=8,
        fill=(16, 20, 17, 255),
        outline=(140, 114, 62, 255),
        width=1,
    )
    draw.text(
        (pad_outer + 16, sy + 10),
        "Live Scale Proof: 56px Active Crests (left) & 32px Golden Meridian Track (right)",
        font=label_font,
        fill=(238, 214, 158, 255),
    )

    for idx, (_, png_path) in enumerate(vohoc_paths):
        icon = Image.open(png_path).convert("RGBA").resize((56, 56), Image.Resampling.LANCZOS)
        sheet.alpha_composite(icon, (pad_outer + 24 + idx * 78, sy + 48))

    track_x0 = pad_outer + 560
    track_y = sy + 76
    step_x = 150
    draw.line([(track_x0 + 16, track_y), (track_x0 + 16 + 5 * step_x, track_y)], fill=(196, 158, 74, 210), width=3)
    draw.line([(track_x0 + 16, track_y - 1), (track_x0 + 16 + 3 * step_x, track_y - 1)], fill=(255, 228, 138, 235), width=2)
    for idx, (_, png_path) in enumerate(vohoc_paths):
        icon32 = Image.open(png_path).convert("RGBA").resize((32, 32), Image.Resampling.LANCZOS)
        sheet.alpha_composite(icon32, (track_x0 + idx * step_x, track_y - 16))

    PREVIEW_PATH.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(PREVIEW_PATH, format="PNG", optimize=True)
    print(f"[preview] {PREVIEW_PATH} ({sheet_w}x{sheet_h})")


def main() -> None:
    if not FONT_PATH.exists():
        raise FileNotFoundError(f"Missing required calligraphy font: {FONT_PATH}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    xinfa_results: list[tuple[XinfaTierSpec, Path]] = []
    vohoc_results: list[tuple[VohocTierSpec, Path]] = []

    for spec in XINFA_SPECS:
        img, gmask = build_xinfa_seal(spec)
        out_path = OUT_DIR / spec.filename
        img.save(out_path, format="PNG", optimize=True)
        audit = audit_png(out_path, gmask)
        print(f"[audit] {audit}")
        xinfa_results.append((spec, out_path))

    for spec in VOHOC_SPECS:
        img, gmask = build_vohoc_seal(spec)
        out_path = OUT_DIR / spec.filename
        img.save(out_path, format="PNG", optimize=True)
        audit = audit_png(out_path, gmask)
        print(f"[audit] {audit}")
        vohoc_results.append((spec, out_path))

    render_contact_sheet(xinfa_results, vohoc_results)


if __name__ == "__main__":
    main()
