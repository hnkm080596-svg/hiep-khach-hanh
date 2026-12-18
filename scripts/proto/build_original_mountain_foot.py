#!/usr/bin/env python3
"""
Build Maps 3 & 4: `foot_thieu_lam` & `foot_vo_dang` (68 x 58 m, 3128 x 1654 px).
Generates original_zones/{foot_thieu_lam,foot_vo_dang}/*, maps/*, *.bundle.json,
and foot{ThieuLam,VoDang}ZoneManifest.ts.
"""

from __future__ import annotations

import json
import math
import random
import sys
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import sect_zone_build_utils as utils

WORLD_MIN_X = -34.0
WORLD_MAX_X = 34.0
WORLD_MIN_Z = -29.0
WORLD_MAX_Z = 29.0
WORLD_W = 68.0
WORLD_D = 58.0
ZONE_W_PX = 3128
ZONE_H_PX = 1654

SPAWN_WX = 0.0
SPAWN_WZ = 21.0
SAFE_SPAWN_PX = (1564, 1426)

MAPPER = utils.ZoneCoordMapper(
    world_min_x=WORLD_MIN_X,
    world_max_x=WORLD_MAX_X,
    world_min_z=WORLD_MIN_Z,
    world_max_z=WORLD_MAX_Z,
    playable_min_x=-32.2,
    playable_max_x=32.2,
    playable_min_z=-26.5,
    playable_max_z=26.5,
    zone_w_px=ZONE_W_PX,
    zone_h_px=ZONE_H_PX,
    spawn_wx=SPAWN_WX,
    spawn_wz=SPAWN_WZ,
    safe_spawn_x=SAFE_SPAWN_PX[0],
    safe_spawn_y=SAFE_SPAWN_PX[1],
)
MAPPER.validate_margin()

# Carved center-north mountain stair: 4.2m wide x 20.0m long = 84 m2 (-75% area vs old 8.4x40m=336m2).
STAIR_HALF_W = 2.1
CURB_HALF_W = 2.65
SUMMIT_HALF_W = 4.6

# Compact Dich Tram cluster directly SE of stair mouth (walkway (6.0, 2.0) -> (9.8, 0.6) preserved).
DICH_TRAM_NPC_WX = 8.0
DICH_TRAM_NPC_WZ = 1.0
DICH_TRAM_RELAY_WX = 9.8
DICH_TRAM_RELAY_WZ = 0.6

# Vo Dang SW crystal mountain stream + DTD-style flat wooden plank bridge geometry
STREAM_X_CENTER = -11.2
STREAM_AMP = 1.15
STREAM_Z_START = 3.2
STREAM_Z_END = 29.0
WATER_SURFACE_Y = -0.22
BRIDGE_WX = -11.2
BRIDGE_WY = -0.76
BRIDGE_WZ = 13.0
BRIDGE_SCALE = (1.26, 1.0, 0.98)
BRIDGE_DECK_HALF_X = 4.28
BRIDGE_DECK_HALF_Z = 1.48

# 4 Terraced Bandit Camp plateaus: (cx, cz, plateau_r, ramp_span, height_m)
CAMP_TERRACES: Sequence[Tuple[float, float, float, float, float]] = (
    (-20.2, -10.5, 5.4, 6.8, 1.15),  # NW Chieftain HQ (Tier-2)
    (21.2, -8.0, 5.4, 6.8, 1.15),    # NE Raided Supply (Tier-2)
    (-20.4, 13.5, 4.0, 3.2, 0.55),   # SW Watchpost/Arsenal (Tier-1 west of bridge)
    (20.5, 14.0, 5.4, 5.8, 0.55),    # SE Forest Bivouac (Tier-1)
)

CAMP_CLEARINGS: Sequence[Tuple[float, float, float]] = (
    (-20.2, -10.5, 5.8),
    (-19.8, 13.5, 5.0),
    (20.5, 14.0, 5.8),
    (21.2, -8.0, 5.8),
)

FOOT_VARIANTS: Dict[str, Dict[str, Any]] = {
    "foot_thieu_lam": {
        "slug": "foot_thieu_lam",
        "zone_id": "foot_thieu_lam",
        "manifest_file": "footThieuLamZoneManifest.ts",
        "id_const": "FOOT_THIEU_LAM_ZONE_ID",
        "adapted_const": "adaptedFootThieuLamBundle",
        "def_const": "FOOT_THIEU_LAM_ZONE_DEF",
        "ground_const": "FOOT_THIEU_LAM_ZONE_GROUND_MANIFEST",
        "name": "Chan Nui Thieu Lam",
        "subtitle": "Tung Son Son Mon - Dich Tram",
        "desc": "Songshan terraced foothills with ochre V-notch crags, Co Long stone archway, carved stone stairs ascending to Shaolin, compact Relay Post, and four fortified bandit camps.",
        "map_coords": (245, 165),
        "paving_tex": "tl_temple_flagstone.png",
        "turf_tex": "dtd_meadow_grass.png",
        "cliff_tex": "dtd_coastal_rock.png",
        "paifang_slot": None,
        "archway_slot": None,
        "balustrade_slot": "gh_stone_balustrade",
        "upper_zone_id": "sect_tung_son_thieu_lam",
        "upper_label": "portals.foot_thieu_lam_to_thieu_lam",
        "upper_target_spawn": {"x": 2576, "y": 2168},
        "south_label": "portals.foot_thieu_lam_to_road_so_cap",
        "south_target_spawn": {"x": 2903, "y": 997},
        "relay_id": "relay_tung_son_thieu_lam",
        "relay_label": "relay.stations.tung_son_thieu_lam",
        "tree_accent": "dtd_tree_maple",
        "has_stream": False,
        "skin_theme": "shaolin_foothill",
        "landscape_mesh_name": "FootThieuLam_Landscape",
        "seed": 20260403,
    },
    "foot_vo_dang": {
        "slug": "foot_vo_dang",
        "zone_id": "foot_vo_dang",
        "manifest_file": "footVoDangZoneManifest.ts",
        "id_const": "FOOT_VO_DANG_ZONE_ID",
        "adapted_const": "adaptedFootVoDangBundle",
        "def_const": "FOOT_VO_DANG_ZONE_DEF",
        "ground_const": "FOOT_VO_DANG_ZONE_GROUND_MANIFEST",
        "name": "Chan Nui Vo Dang",
        "subtitle": "Huyen Nhac Son Lo - Dich Tram",
        "desc": "Wudang terraced karst foothills with crystal SW mountain stream spanned by Co Long stone bridge, carved staircase to the Taoist peaks, compact Relay Post, and four bandit camps.",
        "map_coords": (405, 145),
        "paving_tex": "vd_courtyard_stone.png",
        "turf_tex": "dtd_meadow_grass.png",
        "cliff_tex": "dtd_limestone_cliff.png",
        "paifang_slot": None,
        "archway_slot": None,
        "balustrade_slot": "vd_marble_balustrade",
        "upper_zone_id": "sect_vo_dang",
        "upper_label": "portals.foot_vo_dang_to_vo_dang",
        "upper_target_spawn": {"x": 2714, "y": 2367},
        "south_label": "portals.foot_vo_dang_to_road_so_cap",
        "south_target_spawn": {"x": 2597, "y": 864},
        "relay_id": "relay_vo_dang_tu_tieu",
        "relay_label": "relay.stations.vo_dang_tu_tieu",
        "tree_accent": "dtd_tree_peach_blossom",
        "has_stream": True,
        "skin_theme": "wudang_foothill",
        "landscape_mesh_name": "FootVoDang_Landscape",
        "seed": 20260404,
    },
}

# ==============================================================================
# CARVED CENTER-NORTH 3D STEPPED STAIRCASE (4.2m x 20.0m, Y=0 -> +3.0m)
# ==============================================================================
STAIR_SCHEDULE: Sequence[Tuple[str, float, float, float, float]] = (
    ("landing", -6.0, -7.2, 0.0, 0.0),
    ("flight", -7.2, -10.8, 0.0, 1.0),
    ("landing", -10.8, -12.4, 1.0, 1.0),
    ("flight", -12.4, -16.0, 1.0, 2.0),
    ("landing", -16.0, -17.6, 2.0, 2.0),
    ("flight", -17.6, -21.2, 2.0, 3.0),
)


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / ((edge1 - edge0) or 1e-6)))
    return t * t * (3.0 - 2.0 * t)


def stream_cx(wz: float) -> float:
    return STREAM_X_CENTER + STREAM_AMP * math.sin((wz - BRIDGE_WZ) * 0.16)


def bridge_deck_y(wx: float) -> float:
    return 0.04


def mountain_south_z(wx: float) -> float:
    ax = abs(wx)
    if ax <= CURB_HALF_W:
        return -6.0
    if ax >= 11.5:
        return -23.5
    t = (ax - CURB_HALF_W) / (11.5 - CURB_HALF_W)
    return -6.0 - 17.5 * (t ** 1.28)


def stair_y(wz: float) -> float:
    if wz >= -6.0:
        return 0.0
    if wz <= -21.2:
        return 3.0
    for _kind, z_hi, z_lo, y_lo, y_hi in STAIR_SCHEDULE:
        if z_lo <= wz <= z_hi:
            if abs(y_hi - y_lo) < 1e-6:
                return y_lo
            t = max(0.0, min(1.0, (z_hi - wz) / (z_hi - z_lo)))
            return y_lo + (y_hi - y_lo) * t
    return 3.0


def stair_step_top_y(wz: float) -> float:
    if wz >= -7.2:
        return 0.0
    for kind, z_hi, z_lo, y_lo, y_hi in STAIR_SCHEDULE:
        if z_lo <= wz <= z_hi:
            if kind == "landing":
                return y_lo
            idx = min(4, max(0, int((z_hi - wz) / ((z_hi - z_lo) / 5.0))))
            return y_lo + (idx + 1) * ((y_hi - y_lo) / 5.0)
    return 3.0


def flank_y(wx: float, wz: float) -> float:
    sz = mountain_south_z(wx)
    if wz >= sz:
        return 0.0
    span = max(1.0, sz - (-29.0))
    tz = max(0.0, min(1.0, (sz - wz) / span))
    # Dramatic V-notch craggy shoulders (peaks ~5.4..6.4m) framing central summit cut
    shoulder = 1.0 + 0.35 * _smoothstep(4.6, 18.0, abs(wx))
    inner_boost = max(0.0, 1.0 - abs(wx) / 14.0) * 1.4
    return round(4.8 * shoulder * (tz ** 0.78) + inner_boost * math.sqrt(tz), 4)


def terrace_y(wx: float, wz: float) -> float:
    best = 0.0
    for cx, cz, rad, ramp, h in CAMP_TERRACES:
        d = math.hypot(wx - cx, wz - cz)
        if d <= rad:
            if h > best:
                best = h
        elif d < rad + ramp:
            u = (d - rad) / ramp
            val = h * 0.5 * (1.0 + math.cos(math.pi * u))
            if val > best:
                best = val
    return best


def stream_bed_y(wx: float, wz: float, base_h: float) -> float:
    if wz < STREAM_Z_START or wz > STREAM_Z_END:
        return base_h
    head_w = _smoothstep(STREAM_Z_START, STREAM_Z_START + 2.8, wz)
    d = abs(wx - stream_cx(wz))
    if d >= 3.6:
        return base_h
    chan_w = 1.0 - _smoothstep(1.35, 3.6, d)
    depth = -0.92
    w = head_w * chan_w
    return round(base_h * (1.0 - w) + depth * w, 4)


def classify_foot_region(wx: float, wz: float) -> str:
    if -SUMMIT_HALF_W <= wx <= SUMMIT_HALF_W and wz <= -21.2:
        return "summit_landing"
    if -STAIR_HALF_W <= wx <= STAIR_HALF_W and -21.2 < wz <= -6.0:
        return "stair"
    if STAIR_HALF_W < abs(wx) <= CURB_HALF_W and -21.2 < wz <= -6.0:
        return "stair_curb"
    if wz < mountain_south_z(wx):
        return "mountain_flank"
    return "ground"


def _valley_height(wx: float, wz: float, has_stream: bool, include_bridge: bool) -> float:
    base = terrace_y(wx, wz)
    if wz > 25.4:
        base = base - 0.36 * _smoothstep(25.4, 29.0, wz)
    if has_stream:
        on_bridge_x = BRIDGE_WX - BRIDGE_DECK_HALF_X <= wx <= BRIDGE_WX + BRIDGE_DECK_HALF_X
        on_bridge_z = BRIDGE_WZ - BRIDGE_DECK_HALF_Z <= wz <= BRIDGE_WZ + BRIDGE_DECK_HALF_Z
        if include_bridge and on_bridge_x and on_bridge_z:
            # Blend smoothly at bridge abutments while rising over the arched wood deck
            b_y = bridge_deck_y(wx)
            g_y = stream_bed_y(wx, wz, base)
            return round(max(b_y, g_y), 4)
        return round(stream_bed_y(wx, wz, base), 4)
    return round(base, 4)


def sample_terrain_mesh_height(wx: float, wz: float, variant_id: str = "foot_thieu_lam") -> float:
    reg = classify_foot_region(wx, wz)
    if reg == "summit_landing":
        return 3.0
    if reg in ("stair", "stair_curb"):
        return stair_y(wz)
    if reg == "mountain_flank":
        return max(flank_y(wx, wz), terrace_y(wx, wz))
    has_stream = FOOT_VARIANTS[variant_id]["has_stream"]
    return _valley_height(wx, wz, has_stream=has_stream, include_bridge=False)


def sample_height(wx: float, wz: float, variant_id: str = "foot_thieu_lam") -> float:
    reg = classify_foot_region(wx, wz)
    if reg == "summit_landing":
        return 3.0
    if reg in ("stair", "stair_curb"):
        return stair_y(wz)
    if reg == "mountain_flank":
        return max(flank_y(wx, wz), terrace_y(wx, wz))
    has_stream = FOOT_VARIANTS[variant_id]["has_stream"]
    return _valley_height(wx, wz, has_stream=has_stream, include_bridge=True)


def is_flagstone_surface(wx: float, wz: float, _variant_id: str = "foot_thieu_lam") -> bool:
    reg = classify_foot_region(wx, wz)
    return reg in ("stair", "stair_curb", "summit_landing")


def _dist_seg(px: float, pz: float, ax: float, az: float, bx: float, bz: float) -> float:
    dx, dz = bx - ax, bz - az
    len2 = dx * dx + dz * dz
    if len2 <= 1e-8:
        return math.hypot(px - ax, pz - az)
    t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / len2))
    return math.hypot(px - (ax + t * dx), pz - (az + t * dz))


def is_packed_earth_clearing(wx: float, wz: float) -> float:
    best = 0.0
    # Dich Tram pad SE of stair mouth
    if 4.4 <= wx <= 13.6 and -5.0 <= wz <= 2.6:
        dx = max(0.0, abs(wx - 8.8) - 3.4)
        dz = max(0.0, abs(wz - (-1.2)) - 2.6)
        dist = math.hypot(dx, dz)
        if dist < 1.8:
            best = max(best, max(0.0, 1.0 - dist / 1.8))
    # 4 Bandit Camp clearings
    for cx, cz, rad in CAMP_CLEARINGS:
        d = math.hypot(wx - cx, wz - cz)
        if d < rad:
            w = min(1.0, max(0.0, (1.0 - (d / rad) ** 2.2) * 1.15))
            if w > best:
                best = w
    # Central road strip + winding trails to all 4 camp terraces (SW trail crosses flat plank bridge)
    trails = (
        ((0.0, 29.0), (0.0, -6.0), 1.85, 1.55),
        ((0.0, 1.0), (-9.0, -4.0), 1.15, 1.3),
        ((-9.0, -4.0), (-17.5, -8.5), 1.15, 1.3),
        ((0.0, 1.0), (10.5, -3.5), 1.15, 1.3),
        ((10.5, -3.5), (18.2, -6.5), 1.15, 1.3),
        ((0.0, 13.0), (-6.8, 13.0), 1.15, 1.2),
        ((-15.0, 13.0), (-18.5, 13.2), 1.15, 1.2),
        ((0.0, 13.5), (10.5, 14.0), 1.15, 1.3),
        ((10.5, 14.0), (18.0, 13.5), 1.15, 1.3),
    )
    for p0, p1, half_w, feather in trails:
        d = _dist_seg(wx, wz, p0[0], p0[1], p1[0], p1[1])
        if d < half_w + feather:
            w = 0.88 * (1.0 - max(0.0, (d - half_w) / feather))
            if w > best:
                best = w
    return best


def is_steep_cliff_blocked(_wx: float, _wz: float) -> bool:
    return False


def build_landscape_glb_in_blender(variant_id: str) -> None:
    cfg = FOOT_VARIANTS[variant_id]
    zone_dir = utils.ORIGINAL_ZONES_ROOT / cfg["slug"]
    out_glb = zone_dir / "landscape.glb"

    Builder = utils.make_blender_landscape_builder([
        ("mat_paving_flagstone", cfg["paving_tex"], 0.88),
        ("mat_turf_foothill", cfg["turf_tex"], 0.94),
        ("mat_cliff_rock", cfg["cliff_tex"], 0.92),
        ("mat_paving_nosing_slate", "gh_courtyard_slate.png", 0.84),
    ])
    b = Builder()
    bx = [
        -34.0, -26.5, -20.2, -16.0, -14.2, -11.2, -8.2, -6.4,
        -4.6, -3.4, -2.65, -2.1, 2.1, 2.65, 3.4, 4.6, 8.5, 13.5, 20.5, 27.0, 34.0,
    ]
    bz = [
        -29.0, -26.0, -23.5, -21.2, -17.6, -12.4, -7.2, -6.0,
        -2.5, 3.2, 8.0, 11.8, 14.2, 19.5, 25.4, 29.0,
    ]

    curb_z_breaks = sorted({
        -21.2, -6.0,
        *[round(z_lo, 5) for _, _, z_lo, _, _ in STAIR_SCHEDULE],
        *[round(z_hi - (i / 5.0) * (z_hi - z_lo), 5) for k, z_hi, z_lo, _, _ in STAIR_SCHEDULE if k == "flight" for i in range(1, 5)],
    })

    for x0, x1 in zip(bx[:-1], bx[1:]):
        cx = 0.5 * (x0 + x1)
        is_cheek_adj = CURB_HALF_W - 1e-4 <= abs(cx) <= 3.5
        for z0, z1 in zip(bz[:-1], bz[1:]):
            cz = 0.5 * (z0 + z1)
            reg = classify_foot_region(cx, cz)
            if reg in ("stair", "stair_curb"):
                continue
            if -STAIR_HALF_W <= cx <= STAIR_HALF_W and -21.2 <= cz <= -6.0:
                continue
            if STAIR_HALF_W < abs(cx) <= CURB_HALF_W and -21.2 <= cz <= -6.0:
                continue

            if is_flagstone_surface(cx, cz, variant_id):
                mat_i = 0
            elif reg == "mountain_flank" and flank_y(cx, cz) > 1.25:
                mat_i = 2
            elif cfg["has_stream"] and cz >= 3.2 and abs(cx - stream_cx(cz)) < 2.2:
                mat_i = 2
            else:
                mat_i = 1

            if reg == "summit_landing":
                step = 2.0
            elif reg == "mountain_flank" or (abs(cx) <= 12.0 and z0 < -5.5):
                step = 1.6
            elif cfg["has_stream"] and -16.5 <= cx <= -6.2 and z1 >= 3.0:
                step = 1.25
            elif any(abs(cx - tcx) < rad + 4.5 and abs(cz - tcz) < rad + 4.5 for tcx, tcz, rad, _, _ in CAMP_TERRACES):
                step = 2.0
            else:
                step = 3.2

            y_fn = (
                (lambda _wx, _wz: 3.0)
                if reg == "summit_landing"
                else (lambda wx, wz: sample_terrain_mesh_height(wx, wz, variant_id))
            )
            b.emit_ground_quad(
                x0, x1, z0, z1, y_fn, mat_i, step_x=step, step_z=step,
                breaks_z=curb_z_breaks if is_cheek_adj else (),
            )

    # Carved 4.2m x 20.0m 3D stepped staircase + cheek curbs
    for kind, z_hi, z_lo, y_lo, y_hi in STAIR_SCHEDULE:
        if kind == "flight":
            b.emit_stepped_stair_z(-STAIR_HALF_W, STAIR_HALF_W, z_hi, z_lo, y_lo, y_hi, 5, mat_tread=0, mat_nosing=3, mat_riser=2)
            for cx0, cx1 in ((-CURB_HALF_W, -STAIR_HALF_W), (STAIR_HALF_W, CURB_HALF_W)):
                b.emit_stepped_stair_z(cx0, cx1, z_hi, z_lo, y_lo, y_hi, 5, mat_tread=0, mat_nosing=3, mat_riser=2)
        else:
            b.emit_ground_quad(-CURB_HALF_W, CURB_HALF_W, z_lo, z_hi, lambda _x, _z, y0=y_lo: y0, 0, step_x=1.4, step_z=1.2)

    # Carved V-notch mountain rock walls flanking cut notch (|X|=2.65 along Z in [-21.2..-6.0])
    b.emit_vertical_wall(
        (-CURB_HALF_W, -21.2), (-CURB_HALF_W, -6.0),
        lambda _x, z: stair_step_top_y(z),
        lambda x, z: max(stair_step_top_y(z), flank_y(x, z)),
        2, breaks_z=curb_z_breaks, midpoint_bot=True,
    )
    b.emit_vertical_wall(
        (CURB_HALF_W, -6.0), (CURB_HALF_W, -21.2),
        lambda _x, z: stair_step_top_y(z),
        lambda x, z: max(stair_step_top_y(z), flank_y(x, z)),
        2, breaks_z=curb_z_breaks, midpoint_bot=True,
    )

    # Summit landing cheek walls against higher V-notch cliff ridges
    b.emit_vertical_wall((-SUMMIT_HALF_W, -29.0), (-SUMMIT_HALF_W, -21.2), lambda _x, _z: 3.0, lambda x, z: max(3.0, flank_y(x, z)), 2, breaks_z=bz)
    b.emit_vertical_wall((SUMMIT_HALF_W, -21.2), (SUMMIT_HALF_W, -29.0), lambda _x, _z: 3.0, lambda x, z: max(3.0, flank_y(x, z)), 2, breaks_z=bz)
    b.emit_vertical_wall((-SUMMIT_HALF_W, -21.2), (-CURB_HALF_W, -21.2), lambda _x, _z: 3.0, lambda x, z: max(3.0, flank_y(x, z)), 2, breaks_x=bx)
    b.emit_vertical_wall((CURB_HALF_W, -21.2), (SUMMIT_HALF_W, -21.2), lambda _x, _z: 3.0, lambda x, z: max(3.0, flank_y(x, z)), 2, breaks_x=bx)

    # World outer skirt down to -2.2m
    skirt = (
        ((-34.0, 29.0), (34.0, 29.0), bx),
        ((34.0, 29.0), (34.0, -29.0), bz),
        ((34.0, -29.0), (-34.0, -29.0), bx),
        ((-34.0, -29.0), (-34.0, 29.0), bz),
    )
    for p0, p1, brk in skirt:
        b.emit_vertical_wall(
            p0, p1, lambda _x, _z: -2.2,
            lambda x, z: sample_terrain_mesh_height(max(-33.9, min(33.9, x)), max(-28.9, min(28.9, z)), variant_id),
            2,
            breaks_x=brk if abs(p0[1] - p1[1]) < 1e-4 else (),
            breaks_z=brk if abs(p0[0] - p1[0]) < 1e-4 else (),
        )

    sz = b.finalize_and_export(cfg["landscape_mesh_name"], out_glb)
    print(f"Exported {out_glb} ({sz} bytes)")


def sample_splat_rgba(wx: float, wz: float, variant_id: str) -> Tuple[int, int, int, int]:
    if is_flagstone_surface(wx, wz, variant_id):
        return (24, 0, 232, 12)
    if FOOT_VARIANTS[variant_id]["has_stream"] and wz >= STREAM_Z_START - 0.5:
        d_st = abs(wx - stream_cx(max(STREAM_Z_START, wz)))
        if d_st < 3.4:
            # Pebble gravel bed & mossy shoreline banks (A channel)
            pebble_w = 1.0 - _smoothstep(1.2, 3.4, d_st)
            a_val = int(max(40, min(228, round(40 + pebble_w * 188))))
            g_val = int(max(0, min(90, round((1.0 - pebble_w) * 75))))
            r_val = max(0, 255 - g_val - a_val)
            return (r_val, g_val, 0, a_val)
    if wz < mountain_south_z(wx) or abs(wx) > 31.2:
        n_lo = utils.fbm2d(wx * 0.25, wz * 0.25, seed=202633, octaves=3)
        m = (n_lo - 0.5) * 1.3
        g_val = int(max(30, min(92, 56 + m * 28)))
        a_val = int(max(55, min(145, 96 + m * 32)))
        return (110, g_val, 0, a_val)
    earth_w = is_packed_earth_clearing(wx, wz)
    if earth_w > 0.05:
        n_e = utils.fbm2d(wx * 0.31, wz * 0.31, seed=4182, octaves=3)
        raw_w = min(1.0, max(0.0, earth_w + (n_e - 0.5) * 0.14))
        if raw_w >= 0.72:
            g_val = int(min(255, max(215, 215 + ((raw_w - 0.72) / 0.28) * 40)))
        else:
            g_val = int(max(0, min(214, (raw_w / 0.72) * 214)))
        return (255 - g_val, g_val, 0, 14)
    return (255, 0, 0, 4)


def _fx_anchor_spec(slot: str) -> Optional[Tuple[str, float, float, bool]]:
    """Return (fxId, y_offset, scaleM, nightOnly) for Co Long flame-bearing props."""
    return {
        "cl_campfire_logs": ("fire/campfire-flame", 0.14, 0.56, False),
        "cl_roast_pig_fire": ("fire/campfire-flame", 0.12, 0.52, False),
        "cl_brazier_low": ("fire/brazier-flame", 0.64, 0.42, False),
        "cl_brazier_tall": ("fire/brazier-flame", 1.98, 0.45, False),
        "cl_camp_torch": ("fire/torch-flame", 1.56, 0.34, False),
        "cl_lamp_stand_a": ("fire/lantern-flame", 1.24, 0.28, True),
        "cl_lamp_road_s": ("fire/lantern-flame", 0.62, 0.28, True),
        "cl_lamp_overhang": ("fire/lantern-flame", 2.15, 0.28, True),
    }.get(slot)


def build_static_actors(
    cfg: Dict[str, Any],
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
    vid = cfg["zone_id"]
    actors: List[Dict[str, Any]] = []
    point_lights: List[Dict[str, Any]] = []
    fx_billboards: List[Dict[str, Any]] = []
    hearth_zones: List[Dict[str, Any]] = []
    phase_idx = 0

    def ground_y(wx: float, wz: float) -> float:
        return round(sample_height(wx, wz, vid), 3)

    def add(
        aid: str,
        slot: str,
        wx: float,
        wy: Optional[float],
        wz: float,
        rot: float = 0.0,
        sx: float = 1.0,
        sy: float = 1.0,
        sz: float = 1.0,
    ) -> float:
        nonlocal phase_idx
        y_val = ground_y(wx, wz) if wy is None else round(wy, 3)
        actors.append({
            "id": aid,
            "meshSlot": slot,
            "pos": [round(wx, 3), y_val, round(wz, 3)],
            "quat": utils.rot_y_deg_to_quat(rot),
            "scale": [round(sx, 3), round(sy, 3), round(sz, 3)],
        })
        fx_spec = _fx_anchor_spec(slot)
        if fx_spec is not None:
            fx_id, y_off, fx_scale, night_only = fx_spec
            fx_billboards.append({
                "id": f"Fx_{aid}",
                "fxId": fx_id,
                "pos": [round(wx, 3), round(y_val + y_off * sy, 3), round(wz, 3)],
                "scaleM": fx_scale,
                "nightOnly": night_only,
                "blending": "normal",
                "opacity": 0.94,
                "phaseOffset": round((phase_idx * 0.47) % 3.2, 2),
            })
            phase_idx += 1
        return y_val

    # Distinct flat wooden crossing for foot_vo_dang (no gates/archways on mountain foot maps)
    if cfg["has_stream"]:
        add(
            "Bridge_VoDang_Stream",
            "cm_flat_plank_bridge",
            BRIDGE_WX,
            BRIDGE_WY,
            BRIDGE_WZ,
            0.0,
            BRIDGE_SCALE[0],
            BRIDGE_SCALE[1],
            BRIDGE_SCALE[2],
        )

    # Balustrades along carved stair (|X|=2.38) & upper summit landing (+3.0m)
    add("Bal_Summit_W", cfg["balustrade_slot"], -4.34, 3.0, -24.5, 90.0, 1.45)
    add("Bal_Summit_E", cfg["balustrade_slot"], 4.34, 3.0, -24.5, 90.0, 1.45)
    add("Bal_Summit_SW", cfg["balustrade_slot"], -3.44, 3.0, -21.35, 0.0, 0.36)
    add("Bal_Summit_SE", cfg["balustrade_slot"], 3.44, 3.0, -21.35, 0.0, 0.36)

    for fi, (kind, z_hi, z_lo, y_lo, _y_hi) in enumerate(STAIR_SCHEDULE):
        zc = round(0.5 * (z_hi + z_lo), 3)
        span = z_hi - z_lo
        for side_tag, sx_pos in (("W", -2.38), ("E", 2.38)):
            if kind == "flight":
                add(f"StairBal_F{fi}_{side_tag}", "vd_stair_balustrade_5", sx_pos, y_lo, zc, 90.0, round(span / 3.5, 4), 1.0, 1.0)
            else:
                if z_hi >= -6.1:
                    continue
                add(f"LandBal_L{fi}_{side_tag}", cfg["balustrade_slot"], sx_pos, y_lo, zc, 90.0, round(span / 4.0, 4), 1.0, 1.0)

    # Compact Co Long Dich Tram SE of stair mouth (walkway (6.0, 2.0) -> (9.8, 0.6) open)
    add("Relay_Carriage", "cl_relay_carriage", 9.8, None, -3.4, 18.0)
    add("Relay_Horse", "cl_relay_horse", 6.5, None, -1.5, -35.0)
    add("Relay_Trough", "cl_horse_trough", 5.2, None, -3.5, 12.0)
    add("Relay_HitchingPost", "cl_hitching_post", 3.4, None, -1.8, 0.0)
    add("Relay_Signpost", "cl_road_signpost", 12.2, None, -0.6, -20.0)

    # 4 Distinct Co Long Bandit Camps on terraced coves (preserve open clearings at walkable targets)
    # 1) NW Chieftain HQ ((-20.2, -10.5), Y=+1.15m, clearing walkable (-17.5, -8.5))
    add("Camp_NW_Shed", "cl_camp_shed", -23.0, None, -12.8, 0.0)
    add("Camp_NW_HQ", "cl_camp_tent_hq", -24.4, None, -8.8, 0.0)
    add("Camp_NW_Banner", "cl_camp_banner", -20.8, None, -13.4, 18.0)
    nw_fire_y = add("Camp_NW_Campfire", "cl_campfire_logs", -20.0, None, -10.4, 12.0)
    add("Camp_NW_BrazierTall", "cl_brazier_tall", -16.8, None, -12.2, 0.0)
    add("Camp_NW_WeaponsA", "cl_weapon_rack_a", -18.8, None, -11.8, 12.0)
    add("Camp_NW_Pal_0", "cl_camp_palisade_a", -27.6, None, -5.8, 12.0)
    add("Camp_NW_Pal_1", "cl_camp_palisade_b", -19.2, None, -14.2, 8.0)
    add("Camp_NW_Wine", "cl_wine_jars", -18.4, None, -12.8, -22.0)
    hearth_zones.append({"wx": -20.0, "wy": nw_fire_y, "wz": -10.4, "radiusM": 4.2})
    point_lights.append({
        "id": "Light_Camp_NW",
        "pos": [-20.0, round(nw_fire_y + 0.9, 2), -10.4],
        "color": "#ff8c3a",
        "intensity": 5.8,
        "distance": 15.0,
        "alwaysLit": True,
        "dayIntensityScale": 0.34,
    })

    # 2) NE Raided Supply ((21.2, -8.0), Y=+1.15m, clearing walkable (18.2, -6.5))
    add("Camp_NE_Shed", "cl_camp_shed", 23.6, None, -10.4, 0.0)
    add("Camp_NE_SpikesA", "cl_camp_tent_a", 24.2, None, -5.8, 0.0)
    add("Camp_NE_LootCart", "cl_loot_cart", 18.8, None, -5.4, 24.0)
    add("Camp_NE_Crates", "cl_crate_cluster", 18.6, None, -10.6, 15.0)
    add("Camp_NE_Sacks", "cl_sacks", 21.0, None, -10.4, -24.0)
    add("Camp_NE_Barrel", "cl_barrel", 26.2, None, -9.8, 0.0)
    add("Camp_NE_Wine", "cl_wine_jars", 26.4, None, -8.2, 15.0)
    ne_fire_y = add("Camp_NE_BrazierLow", "cl_brazier_low", 21.0, None, -7.8, 0.0)
    add("Camp_NE_LogBarrier", "cl_camp_log_barrier", 19.0, None, -13.0, 0.0)
    add("Camp_NE_Torch", "cl_camp_torch", 17.0, None, -7.2, -15.0)
    hearth_zones.append({"wx": 21.0, "wy": ne_fire_y, "wz": -7.8, "radiusM": 4.2})
    point_lights.append({
        "id": "Light_Camp_NE",
        "pos": [21.0, round(ne_fire_y + 1.0, 2), -7.8],
        "color": "#ff8c3a",
        "intensity": 5.8,
        "distance": 15.0,
        "alwaysLit": True,
        "dayIntensityScale": 0.34,
    })

    # 3) SW Watchpost / Arsenal ((-19.8, 13.5), Y=+0.55m, clearing walkable (-17.0, 12.5))
    add("Camp_SW_SpikesB", "cl_camp_tent_b", -23.0, None, 16.4, 0.0)
    add("Camp_SW_Cage", "cl_camp_cage", -22.0, None, 10.4, 18.0)
    add("Camp_SW_WeaponsA", "cl_weapon_rack_a", -22.2, None, 13.8, 10.0)
    add("Camp_SW_WeaponsB", "cl_weapon_rack_b", -19.2, None, 16.8, -162.0)
    add("Camp_SW_Target", "cl_archery_target", -16.8, None, 16.2, -135.0)
    sw_fire_y = add("Camp_SW_Campfire", "cl_campfire_logs", -19.6, None, 13.6, 28.0)
    add("Camp_SW_Torch_0", "cl_camp_torch", -16.2, None, 10.8, 10.0)
    add("Camp_SW_Torch_1", "cl_camp_torch", -20.4, None, 17.8, -25.0)
    add("Camp_SW_Pal", "cl_camp_palisade_a", -25.8, None, 12.6, 78.0)
    add("Camp_SW_Banner", "cl_camp_banner", -17.6, None, 9.8, 42.0)
    hearth_zones.append({"wx": -19.6, "wy": sw_fire_y, "wz": 13.6, "radiusM": 4.2})
    point_lights.append({
        "id": "Light_Camp_SW",
        "pos": [-19.6, round(sw_fire_y + 0.9, 2), 13.6],
        "color": "#ff8c3a",
        "intensity": 5.8,
        "distance": 15.0,
        "alwaysLit": True,
        "dayIntensityScale": 0.34,
    })

    # 4) SE Forest Bivouac ((20.5, 14.0), Y=+0.55m, clearing walkable (17.5, 13.0))
    se_fire_y = add("Camp_SE_RoastPig", "cl_roast_pig_fire", 20.6, None, 13.8, -32.0)
    add("Camp_SE_Shed", "cl_camp_shed", 23.6, None, 16.0, 0.0)
    add("Camp_SE_Logpile", "cl_logpile", 23.0, None, 12.2, 24.0)
    add("Camp_SE_Sacks", "cl_sacks", 18.0, None, 16.4, 15.0)
    add("Camp_SE_Barrel", "cl_barrel", 25.8, None, 16.4, -12.0)
    add("Camp_SE_Wine", "cl_wine_jars", 20.2, None, 16.6, 20.0)
    add("Camp_SE_LogBarrier", "cl_camp_log_barrier", 26.2, None, 13.4, -90.0)
    add("Camp_SE_Torch", "cl_camp_torch", 17.8, None, 10.6, -15.0)
    hearth_zones.append({"wx": 20.6, "wy": se_fire_y, "wz": 13.8, "radiusM": 4.2})
    point_lights.append({
        "id": "Light_Camp_SE",
        "pos": [20.6, round(se_fire_y + 0.9, 2), 13.8],
        "color": "#ff8c3a",
        "intensity": 5.8,
        "distance": 15.0,
        "alwaysLit": True,
        "dayIntensityScale": 0.34,
    })

    # Northern Border Ridge + V-Notch Mountain Spur Boulders (zone-themed)
    cliffs = [
        ("Cliff_North_W2", "dtd_cliff_wall_mid", -30.5, flank_y(-30.5, -26.5) - 0.15, -26.5, -6.0, 1.08),
        ("Cliff_North_W0", "dtd_cliff_wall_mid", -25.8, flank_y(-25.8, -26.8) - 0.15, -26.8, 8.0, 1.06),
        ("Cliff_North_MidW", "dtd_cliff_wall_mid", -20.8, flank_y(-20.8, -26.2) - 0.15, -26.2, -12.0, 1.05),
        ("Cliff_North_W1", "dtd_cliff_ledge_low", -16.2, flank_y(-16.2, -25.8) - 0.15, -25.8, 14.0, 1.06),
        ("Cliff_Spur_NW", "dtd_cliff_wall_mid", -11.4, flank_y(-11.4, -19.6) - 0.15, -19.6, 22.0, 0.96),
        ("Cliff_Spur_WShoulder", "dtd_coastal_boulder_a", -7.2, flank_y(-7.2, -12.0) - 0.15, -12.0, 34.0, 0.84),
        ("Cliff_Spur_WToe", "dtd_cliff_ledge_low", -7.4, None, -6.8, 28.0, 0.78),
        ("Cliff_Spur_NE", "dtd_cliff_wall_mid", 11.4, flank_y(11.4, -19.6) - 0.15, -19.6, -22.0, 0.96),
        ("Cliff_Spur_EShoulder", "dtd_coastal_boulder_b", 7.2, flank_y(7.2, -12.0) - 0.15, -12.0, -34.0, 0.84),
        ("Cliff_North_E0", "dtd_cliff_ledge_low", 16.2, flank_y(16.2, -25.8) - 0.15, -25.8, -14.0, 1.06),
        ("Cliff_North_MidE", "dtd_cliff_wall_mid", 20.8, flank_y(20.8, -26.2) - 0.15, -26.2, 12.0, 1.05),
        ("Cliff_North_E1", "dtd_cliff_wall_mid", 25.8, flank_y(25.8, -26.8) - 0.15, -26.8, -8.0, 1.06),
        ("Cliff_North_E2", "dtd_cliff_wall_mid", 30.5, flank_y(30.5, -26.5) - 0.15, -26.5, 6.0, 1.08),
        ("Boulder_Camp_NW", "dtd_coastal_boulder_a", -29.2, None, -16.5, 16.0, 0.85),
        ("Boulder_Camp_SW", "dtd_coastal_boulder_b", -29.5, None, 22.2, -22.0, 0.88),
        ("Boulder_Camp_SE", "dtd_coastal_boulder_a", 29.2, None, 22.4, 20.0, 0.88),
        ("Boulder_Camp_NE", "dtd_coastal_boulder_b", 29.5, None, -16.8, -18.0, 0.85),
        ("PebbleMoss_Stair_W", "cm_ground_pebble_moss", -6.2, None, -3.5, 22.0, 1.0),
    ]
    if cfg["has_stream"]:
        cliffs.extend([
            ("Boulder_Stream_Spring", "dtd_coastal_boulder_b", -12.0, None, 2.2, -18.0, 0.90),
            ("Boulder_Stream_SE", "dtd_coastal_boulder_a", -8.0, None, 21.8, 28.0, 0.72),
            ("PebbleMoss_Stream_W", "cm_ground_pebble_moss", -14.6, None, 8.8, 12.0, 1.0),
        ])
    for cid, slot, cx, cy, cz, rot, sc in cliffs:
        add(cid, slot, cx, cy, cz, rot, sc, sc, sc)

    # Outer Perimeter, Mountain-Flank & Zone-Identity Trees
    accent = cfg["tree_accent"]
    trees = [
        ("Pine_Spur_W", "cm_foliage_pine_ancient_a", -21.5, None, -20.0, 12.0, 0.92),
        ("Pine_Spur_E", "cm_foliage_pine_ancient_b", 21.5, None, -19.5, -12.0, 0.92),
        ("Ginkgo_Spur_W", "dtd_tree_ginkgo", -12.4, None, -7.8, 18.0, 0.92),
        ("Ginkgo_Spur_E", "dtd_tree_ginkgo", 13.8, None, -8.6, -18.0, 0.92),
        ("Pine_WestRim_N", "cm_foliage_pine_ancient_a", -31.8, None, -21.2, 14.0, 0.96),
        ("Pine_WestRim_Mid", "cm_foliage_pine_ancient_b", -32.0, None, 2.0, -10.0, 0.98),
        ("Accent_WestRim_S", accent, -30.5, None, 25.8, 16.0, 0.96),
        ("Bamboo_South_W", "cm_foliage_bamboo_cluster", -7.2 if cfg["has_stream"] else -9.2, None, 25.2, 12.0, 0.90),
        ("Bamboo_South_E", "cm_foliage_bamboo_cluster", 9.5, None, 25.2, -12.0, 0.90),
        ("Accent_EastRim_S", accent, 30.8, None, 25.6, -14.0, 0.96),
        ("Pine_EastRim_Mid", "cm_foliage_pine_ancient_a", 32.0, None, 2.2, 14.0, 0.98),
        ("Pine_EastRim_N", "cm_foliage_pine_ancient_b", 31.8, None, -21.4, -14.0, 0.96),
        ("Ginkgo_Mid_W", "dtd_tree_ginkgo", -10.4, None, 1.2, 8.0, 0.94),
        ("Accent_Relay_E", accent, 14.8, None, -4.6, -16.0, 0.94),
    ]
    if cfg["has_stream"]:
        trees.extend([
            ("Bamboo_Stream_Spring", "cm_foliage_bamboo_cluster", -16.8, None, 3.8, 22.0, 0.92),
            ("Peach_Stream_W", "dtd_tree_peach_blossom", -17.0, None, 17.6, -18.0, 0.94),
            ("Bamboo_Stream_E", "cm_foliage_bamboo_cluster", -7.4, None, 18.8, 10.0, 0.88),
        ])
    for tid, slot, tx, ty, tz, rot, sc in trees:
        add(tid, slot, tx, ty, tz, rot, sc, sc, sc)

    return actors, point_lights, fx_billboards, hearth_zones


def _point_in_poly_xz(wx: float, wz: float, pts: Sequence[Tuple[float, float]]) -> bool:
    inside = False
    n = len(pts)
    j = n - 1
    for i in range(n):
        xi, zi = pts[i]
        xj, zj = pts[j]
        if ((zi > wz) != (zj > wz)) and (wx < (xj - xi) * (wz - zi) / ((zj - zi) or 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def _build_solid_actor_polys(
    static_actors: Sequence[Dict[str, Any]],
    cfg: Optional[Dict[str, Any]],
) -> List[Tuple[float, float, float, float, Tuple[Tuple[float, float], ...]]]:
    bbox_cache: Dict[str, Tuple[List[float], List[float]]] = {}
    polys: List[Tuple[float, float, float, float, Tuple[Tuple[float, float], ...]]] = []
    paifang_slot = cfg["paifang_slot"] if cfg else ""
    archway_slot = cfg.get("archway_slot") if cfg else None

    def push_obb(cx: float, cz: float, rot: float, lx0: float, lx1: float, lz0: float, lz1: float) -> None:
        corners = tuple(utils.obb_corners(cx, cz, rot, lx0, lx1, lz0, lz1))
        xs = [p[0] for p in corners]
        zs = [p[1] for p in corners]
        polys.append((min(xs), min(zs), max(xs), max(zs), corners))

    for x0, z0, x1, z1 in (
        (-33.5, -28.5, -11.5, -21.2),
        (11.5, -28.5, 33.5, -21.2),
        (-11.5, -28.5, -4.45, -14.5),
        (4.45, -28.5, 11.5, -14.5),
        (-5.2, -21.4, -2.65, -6.3),
        (2.65, -21.4, 5.2, -6.3),
        (-9.2, -15.0, -2.65, -6.3),
        (2.65, -15.0, 9.2, -6.3),
    ):
        polys.append((x0, z0, x1, z1, ((x0, z0), (x1, z0), (x1, z1), (x0, z1))))

    for act in static_actors:
        slot = act["meshSlot"]
        if slot in ("cm_ground_pebble_moss", "cm_hanging_cliff_vines", "cl_stone_bridge"):
            continue
        cx, _, cz = act["pos"]
        sx, _, sz = act["scale"]
        q = act["quat"]
        rot = math.degrees(2.0 * math.atan2(q[1], q[3]))
        if paifang_slot and slot == paifang_slot:
            push_obb(cx, cz, rot, -4.8, -2.35, -0.65, 0.65)
            push_obb(cx, cz, rot, 2.35, 4.8, -0.65, 0.65)
            continue
        if archway_slot and slot == archway_slot:
            push_obb(cx, cz, rot, -3.55 * sx / 1.28, -2.15, -0.65, 0.65)
            push_obb(cx, cz, rot, 2.15, 3.55 * sx / 1.28, -0.65, 0.65)
            continue
        if slot not in bbox_cache:
            glb = utils.MESH_DIR / f"{slot}.glb"
            bbox_cache[slot] = utils.read_glb_world_bbox(glb, max_y=2.0) or utils.read_glb_bbox(glb)
        mn, mx = bbox_cache[slot]
        if slot.startswith(("cm_foliage_", "dtd_tree_")):
            push_obb(cx, cz, rot, -0.62, 0.62, -0.62, 0.62)
        else:
            pad = 0.16
            push_obb(cx, cz, rot, mn[0] * sx - pad, mx[0] * sx + pad, mn[2] * sz - pad, mx[2] * sz + pad)
    return polys


def build_instanced_batches(
    seed: int,
    static_actors: Optional[Sequence[Dict[str, Any]]] = None,
    cfg: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    vid = cfg["zone_id"] if cfg else "foot_thieu_lam"
    has_stream = bool(cfg.get("has_stream")) if cfg else False
    rng = random.Random(seed)
    solid_polys = _build_solid_actor_polys(static_actors, cfg) if static_actors else []

    def hits_solid(wx: float, wz: float) -> bool:
        for x0, z0, x1, z1, pts in solid_polys:
            if x0 <= wx <= x1 and z0 <= wz <= z1 and _point_in_poly_xz(wx, wz, pts):
                return True
        return False

    batches: Dict[str, List[List[float]]] = {
        "dtd_grass_tuft": [],
        "dtd_fern_cluster": [],
        "dtd_wildflower_tuft": [],
        "dtd_azalea_shrub": [],
        "dtd_spring_rapeseed_patch": [],
        "dtd_tall_grass_plume": [],
        "cm_wildflower_reed_a": [],
    }
    used: List[Tuple[float, float]] = []

    def try_add(slot: str, wx: float, wz: float, min_sep: float, sc_lo: float, sc_hi: float) -> bool:
        if abs(wx) > 31.8 or wz < -24.5 or wz > 25.0:
            return False
        if classify_foot_region(wx, wz) != "ground" or is_flagstone_surface(wx, wz, vid) or wz < mountain_south_z(wx):
            return False
        gy = sample_height(wx, wz, vid)
        if gy > 1.85 or gy < -0.08:
            return False
        if has_stream and wz >= STREAM_Z_START - 0.5:
            if abs(wx - stream_cx(wz)) < 2.6:
                return False
            if BRIDGE_WX - BRIDGE_DECK_HALF_X - 0.5 <= wx <= BRIDGE_WX + BRIDGE_DECK_HALF_X + 0.5 and abs(wz - BRIDGE_WZ) <= BRIDGE_DECK_HALF_Z + 0.6:
                return False
        if is_packed_earth_clearing(wx, wz) > 0.20:
            return False
        if abs(wx) <= 3.6 and -8.0 <= wz <= 26.0:
            return False
        if hits_solid(wx, wz):
            return False
        for ux, uz in used:
            if (wx - ux) ** 2 + (wz - uz) ** 2 < min_sep * min_sep:
                return False
        q = utils.rot_y_deg_to_quat(rng.uniform(-14.0, 14.0))
        sc = rng.uniform(sc_lo, sc_hi)
        batches[slot].append([round(wx, 2), round(gy, 2), round(wz, 2), *q, round(sc, 3), round(sc, 3), round(sc, 3)])
        used.append((wx, wz))
        return True

    def scatter_ring(
        anchors: Sequence[Tuple[float, float, float, float]],
        slots: Sequence[Tuple[str, float]],
        target: int,
        min_sep: float,
        sc_lo: float,
        sc_hi: float,
    ) -> None:
        placed = 0
        for _ in range(target * 24):
            if placed >= target:
                break
            ax, az, r_min, r_max = anchors[rng.randrange(len(anchors))]
            th = rng.uniform(0.0, math.tau)
            rr = rng.uniform(r_min, r_max)
            wx = ax + math.cos(th) * rr
            wz = az + math.sin(th) * rr
            pick = rng.random()
            acc = 0.0
            slot = slots[-1][0]
            for cand, wt in slots:
                acc += wt
                if pick <= acc:
                    slot = cand
                    break
            if try_add(slot, wx, wz, min_sep, sc_lo, sc_hi):
                placed += 1

    boulder_tree_skirts: List[Tuple[float, float, float, float]] = [
        (-29.2, -16.5, 2.0, 4.2),
        (-29.5, 22.2, 2.0, 4.2),
        (29.2, 22.4, 2.0, 4.2),
        (29.5, -16.8, 2.0, 4.2),
        (-7.4, -6.8, 1.5, 3.2),
        (-6.2, -3.5, 1.2, 2.8),
        (7.2, -6.8, 1.5, 3.2),
        (-12.4, -7.8, 1.4, 3.3),
        (13.8, -8.6, 1.4, 3.3),
        (-10.4, 1.2, 1.4, 3.2),
        (14.8, -4.6, 1.4, 3.2),
        (-32.0, 2.0, 1.6, 3.8),
        (32.0, 2.2, 1.6, 3.8),
        (-30.5, 24.0, 1.5, 3.4),
        (30.8, 24.0, 1.5, 3.4),
    ]
    if has_stream:
        boulder_tree_skirts.extend([
            (-14.6, 6.2, 0.8, 2.2),
            (-7.8, 6.8, 0.8, 2.2),
            (-14.8, 18.2, 0.8, 2.4),
            (-7.8, 19.6, 0.8, 2.4),
        ])
    camp_rims_and_paths: Sequence[Tuple[float, float, float, float]] = (
        (-20.2, -10.5, 5.8, 8.2),
        (-19.8, 13.5, 5.2, 7.6),
        (20.5, 14.0, 5.8, 8.2),
        (21.2, -8.0, 5.8, 8.2),
        (13.2, -1.3, 1.1, 2.6),
        (-4.2, 20.0, 0.85, 2.2),
        (4.2, 20.0, 0.85, 2.2),
    )

    scatter_ring(
        boulder_tree_skirts,
        (("dtd_fern_cluster", 0.34), ("dtd_azalea_shrub", 0.34), ("dtd_tall_grass_plume", 0.32)),
        target=84,
        min_sep=1.20,
        sc_lo=0.72,
        sc_hi=1.00,
    )
    scatter_ring(
        camp_rims_and_paths,
        (("dtd_wildflower_tuft", 0.42), ("dtd_spring_rapeseed_patch", 0.30), ("cm_wildflower_reed_a", 0.28)),
        target=78,
        min_sep=1.10,
        sc_lo=0.76,
        sc_hi=1.02,
    )
    scatter_ring(
        (*boulder_tree_skirts, *camp_rims_and_paths),
        (("dtd_grass_tuft", 1.0),),
        target=72,
        min_sep=1.05,
        sc_lo=0.78,
        sc_hi=1.04,
    )

    return [
        {"meshSlot": slot, "source": "foliage", "isFoliage": True, "transforms": xf}
        for slot, xf in batches.items()
        if xf
    ]


def build_vector_obstacles(static_actors: Sequence[Dict[str, Any]], cfg: Dict[str, Any]) -> List[Dict[str, Any]]:
    obs: List[Dict[str, Any]] = utils.make_playable_border_obstacles(MAPPER)
    bbox_cache: Dict[str, Tuple[List[float], List[float]]] = {}

    def add_obb_world(oid: str, cx: float, cz: float, rot: float, lx0: float, lx1: float, lz0: float, lz1: float) -> None:
        obs.append(utils.make_world_poly_obs(oid, utils.obb_corners(cx, cz, rot, lx0, lx1, lz0, lz1), MAPPER))

    cliff_rects = [
        ("NorthRidge_W", -33.5, -28.5, -11.5, -21.2),
        ("NorthRidge_E", 11.5, -28.5, 33.5, -21.2),
        ("MountainSpur_W", -11.5, -28.5, -4.45, -14.5),
        ("MountainSpur_E", 4.45, -28.5, 11.5, -14.5),
        ("MountainSpur_WCheek", -5.2, -21.4, -2.65, -6.3),
        ("MountainSpur_ECheek", 2.65, -21.4, 5.2, -6.3),
        ("MountainSpur_WLower", -9.2, -15.0, -2.65, -6.3),
        ("MountainSpur_ELower", 2.65, -15.0, 9.2, -6.3),
        ("StairCheek_W", -3.10, -21.2, -2.10, -6.0),
        ("StairCheek_E", 2.10, -21.2, 3.10, -6.0),
        ("SummitRim_W", -5.45, -28.5, -4.45, -21.0),
        ("SummitRim_E", 4.45, -28.5, 5.45, -21.0),
        ("SummitRim_SW", -5.45, -21.95, -2.10, -20.95),
        ("SummitRim_SE", 2.10, -21.95, 5.45, -20.95),
    ]
    for oid, x0, z0, x1, z1 in cliff_rects:
        obs.append(utils.make_world_poly_obs(oid, ((x0, z0), (x1, z0), (x1, z1), (x0, z1)), MAPPER))

    # Block Vo Dang submerged mountain stream outside cm_flat_plank_bridge span + bridge side parapets
    if cfg["has_stream"]:
        for idx, (za, zb) in enumerate((
            (4.2, 6.6), (6.4, 8.8), (8.6, 11.50),
            (14.50, 17.5), (17.3, 20.5), (20.3, 23.5), (23.3, 26.5),
        )):
            cx0 = stream_cx(za)
            cx1 = stream_cx(zb)
            half_s = 1.95
            poly = ((cx0 - half_s, za), (cx0 + half_s, za), (cx1 + half_s, zb), (cx1 - half_s, zb))
            obs.append(utils.make_world_poly_obs(f"StreamChannel_{idx}", poly, MAPPER))
        # Bridge side parapet handrails keep players on the flat plank deck across [-15.2 .. -7.2]
        obs.append(utils.make_world_poly_obs("BridgeRail_N", ((-15.2, 10.85), (-7.2, 10.85), (-7.2, 11.52), (-15.2, 11.52)), MAPPER))
        obs.append(utils.make_world_poly_obs("BridgeRail_S", ((-15.2, 14.48), (-7.2, 14.48), (-7.2, 15.15), (-15.2, 15.15)), MAPPER))

    archway_slot = cfg.get("archway_slot")
    for act in static_actors:
        slot = act["meshSlot"]
        aid = act["id"]
        if slot in ("cl_stone_bridge", "cm_flat_plank_bridge"):
            continue
        cx, _, cz = act["pos"]
        sx, _, sz = act["scale"]
        q = act["quat"]
        rot = math.degrees(2.0 * math.atan2(q[1], q[3]))
        if slot == cfg["paifang_slot"]:
            add_obb_world(f"{aid}_PierW", cx, cz, rot, -4.6, -2.5, -0.5, 0.5)
            add_obb_world(f"{aid}_PierE", cx, cz, rot, 2.5, 4.6, -0.5, 0.5)
            continue
        if archway_slot and slot == archway_slot:
            add_obb_world(f"{aid}_PierW", cx, cz, rot, -3.55, -2.15, -0.55, 0.55)
            add_obb_world(f"{aid}_PierE", cx, cz, rot, 2.15, 3.55, -0.55, 0.55)
            continue
        if slot not in bbox_cache:
            glb = utils.MESH_DIR / f"{slot}.glb"
            b = utils.read_glb_world_bbox(glb, max_y=2.0) or utils.read_glb_bbox(glb)
            bbox_cache[slot] = b
        mn, mx = bbox_cache[slot]
        if slot.startswith(("cm_foliage_", "dtd_tree_")):
            add_obb_world(aid, cx, cz, rot, -0.45, 0.45, -0.45, 0.45)
        else:
            add_obb_world(aid, cx, cz, rot, mn[0] * sx, mx[0] * sx, mn[2] * sz, mx[2] * sz)
    return obs


def compile_zone_non_blender(variant_id: str) -> None:
    cfg = FOOT_VARIANTS[variant_id]
    slug = cfg["slug"]
    zone_id = cfg["zone_id"]
    zone_dir = utils.ORIGINAL_ZONES_ROOT / slug
    maps_dir = utils.MAPS_ROOT / slug

    static_actors, point_lights, fx_billboards, hearth_zones = build_static_actors(cfg)
    batches = build_instanced_batches(cfg["seed"], static_actors, cfg)
    all_slots = [a["meshSlot"] for a in static_actors] + [b["meshSlot"] for b in batches]
    meshes_meta = utils.build_reusable_mesh_catalog(all_slots)
    if len(meshes_meta) < 25:
        raise RuntimeError(f"{slug}: expected >= 25 mesh slots, got {len(meshes_meta)}")

    water_planes: List[Dict[str, Any]] = []
    if cfg["has_stream"]:
        water_planes.append({
            "id": "Water_VoDang_SW_Stream",
            "center": [STREAM_X_CENTER, WATER_SURFACE_Y, 16.0],
            "size": [7.8, 25.0],
            "waterY": WATER_SURFACE_Y,
            "useDepthMap": True,
        })

    scene_payload = {
        "schemaVersion": "1.0.0-ws3d-wutong-proto",
        "sourceMap": f"Original/{slug}/Gate4_MountainFoot68x58_TerracedGorge",
        "assetBaseDir": "assets/ws3d/original_kits/core_song_ming",
        "enableFourSeasons": True,
        "smoothGroundFilter": False,
        "pixelWaterMode": False,
        "originOffsetM": [0.0, 0.0, 0.0],
        "boundsM": {
            "minX": WORLD_MIN_X,
            "maxX": WORLD_MAX_X,
            "minZ": WORLD_MIN_Z,
            "maxZ": WORLD_MAX_Z,
            "minY": -2.2,
            "maxY": 16.0,
        },
        "landscape": {
            "glb": "landscape.glb",
            "albedoTexture": f"textures/{cfg['turf_tex']}",
            "splatTexture": "splat.png",
            "earthTexture": "textures/dtd_meadow_earth.png",
            "pebbleTexture": "textures/dtd_coastal_rock.png",
            "groundRepeatM": 7.0,
            "smoothGroundFilter": False,
            "enableFourSeasons": True,
            "pixelWaterMode": False,
            "heightfieldUrl": "heightfield.json",
            "preserveEmbeddedMaterials": True,
        },
        "meshes": meshes_meta,
        "staticActors": static_actors,
        "instancedBatches": batches,
        "waterPlanes": water_planes,
        "pointLights": point_lights,
        "fxBillboards": fx_billboards,
        "hearthZones": hearth_zones,
        "anchors": {
            "spawn": [SPAWN_WX, 0.0, SPAWN_WZ],
            "worldScalePxPerMeter": utils.PX_PER_METER,
            "playableBoundsM": {
                "minX": MAPPER.playable_min_x,
                "maxX": MAPPER.playable_max_x,
                "minZ": MAPPER.playable_min_z,
                "maxZ": MAPPER.playable_max_z,
            },
            "shrine": [DICH_TRAM_RELAY_WX, 0.0, DICH_TRAM_RELAY_WZ],
            "npcs": [
                {
                    "id": "npc_tram_dich",
                    "role": "relay_station",
                    "pos": [DICH_TRAM_NPC_WX, 0.0, DICH_TRAM_NPC_WZ],
                }
            ],
            "portals": [
                {"targetZoneId": "road_so_cap_giang_nam", "label": "Quan Dao So Cap", "pos": [0.0, 0.0, 25.0]},
                {"targetZoneId": cfg["upper_zone_id"], "label": cfg["name"], "pos": [0.0, 3.0, -25.0]},
            ],
            "gatherNodes": [],
        },
    }
    (zone_dir / "scene.json").write_text(json.dumps(scene_payload, indent=2) + "\n", encoding="utf-8")

    utils.write_zone_splat_png(
        zone_dir / "splat.png",
        WORLD_MIN_X,
        WORLD_MAX_X,
        WORLD_MIN_Z,
        WORLD_MAX_Z,
        lambda wx, wz: sample_splat_rgba(wx, wz, variant_id),
    )

    obstacles = build_vector_obstacles(static_actors, cfg)
    hf_stats = utils.build_heightfield_and_audit(
        zone_dir / "heightfield.json",
        MAPPER,
        lambda wx, wz: sample_height(wx, wz, variant_id),
        obstacles,
        extra_blocked_fn=is_steep_cliff_blocked,
    )

    px0, py0 = MAPPER.w2cx(MAPPER.playable_min_x), MAPPER.w2cy(MAPPER.playable_min_z)
    px1, py1 = MAPPER.w2cx(MAPPER.playable_max_x), MAPPER.w2cy(MAPPER.playable_max_z)
    walk_surfaces = [
        {
            "id": f"{slug}_walkable_surface",
            "points": [{"x": round(px0, 2), "y": round(py0, 2)}, {"x": round(px1, 2), "y": round(py0, 2)}, {"x": round(px1, 2), "y": round(py1, 2)}, {"x": round(px0, 2), "y": round(py1, 2)}],
            "provenance": "walkSurface",
        }
    ]
    bundle = utils.compile_mcs_bundle(
        utils.DATA_MAPS_ROOT / f"{zone_id}.bundle.json",
        zone_id,
        MAPPER,
        walk_surfaces,
        obstacles,
        f"2026.12.ws3d-stage4.{slug}",
    )
    utils.audit_heightfield_bundle_parity(zone_dir / "heightfield.json", utils.DATA_MAPS_ROOT / f"{zone_id}.bundle.json", MAPPER)

    targets = [
        ("portal_south_road", 0.0, 25.0),
        ("approach_mid", 0.0, 14.5),
        ("stair_mouth", 0.0, -6.0),
        ("stair_landing_1", 0.0, -11.6),
        ("stair_landing_2", 0.0, -16.8),
        ("summit_spawn", 0.0, -21.5),
        ("portal_north_sect", 0.0, -25.0),
        ("relay_approach", 6.0, 2.0),
        ("relay_npc", DICH_TRAM_NPC_WX, DICH_TRAM_NPC_WZ),
        ("relay_station", DICH_TRAM_RELAY_WX, DICH_TRAM_RELAY_WZ),
        ("camp_nw_clearing", -17.5, -8.5),
        ("camp_sw_clearing", -17.0, 12.5),
        ("camp_se_clearing", 17.5, 13.0),
        ("camp_ne_clearing", 18.2, -6.5),
    ]
    if cfg["has_stream"]:
        targets.append(("vodang_bridge_mid", BRIDGE_WX, BRIDGE_WZ))
    astar = utils.verify_bundle_astar_routes(bundle, MAPPER, targets)

    half_w, half_d = WORLD_W * 0.5, WORLD_D * 0.5
    s3d_elev = [
        {"id": "flat_foothill", "minX": 0, "maxX": WORLD_W, "minZ": 0, "maxZ": WORLD_D, "elevationM": 0.0, "surface": "grass", "walkable": True},
        {"id": "summit_landing_3m", "minX": round(-SUMMIT_HALF_W + half_w, 2), "maxX": round(SUMMIT_HALF_W + half_w, 2), "minZ": 0.0, "maxZ": round(-21.2 + half_d, 2), "elevationM": 3.0, "surface": "flagstone", "walkable": True},
    ]
    s3d_patches = [
        {"id": "stair_mouth_pad", "minX": round(-3.4 + half_w, 2), "maxX": round(3.4 + half_w, 2), "minZ": round(-6.0 + half_d, 2), "maxZ": round(-2.5 + half_d, 2), "surface": "dirt"},
        {"id": "dich_tram_pad", "minX": round(4.4 + half_w, 2), "maxX": round(13.6 + half_w, 2), "minZ": round(-5.0 + half_d, 2), "maxZ": round(2.6 + half_d, 2), "surface": "dirt"},
    ]
    s3d_stairs = [
        {"id": "main_mountain_stair", "wx": half_w, "wz": round(-16.0 + half_d, 2), "widthM": 4.2, "lengthM": 20.0, "fromY": 0.0, "toY": 3.0, "ascentDir": "north"},
    ]
    biome = {
        "climate": "mountain",
        "weatherDefault": "mist" if cfg["has_stream"] else "clear",
        "windStrength": 0.48,
        "windAngleRad": 0.30,
        "dayNightBias": "crisp_mist",
        "skyTintDay": "#cfe4f2",
        "skyTintDusk": "#ce8468" if cfg["has_stream"] else "#d9825b",
        "skyTintNight": "#162138",
        "waterKind": "stream",
        "waterTintShallow": "#88e2d7",
        "waterTintDeep": "#0a4e6b",
        "wildlife": [{"kind": "bird", "count": 4}, {"kind": "butterfly", "count": 3}],
    }
    utils.write_scene3d_json(
        maps_dir / "scene3d.json",
        zone_id,
        slug,
        cfg["skin_theme"],
        WORLD_W,
        WORLD_D,
        biome,
        s3d_elev,
        s3d_patches,
        s3d_stairs,
        static_actors,
        meshes_meta,
        [{"wx": half_w, "wy": 2.4, "wz": round(8.0 + half_d, 2), "widthM": 6.0, "heightM": 18.0, "rotY": 0.15, "tiltZ": -0.22}],
        [{"wx": half_w, "wy": 4.8, "wz": round(-22.0 + half_d, 2), "widthM": 24.0, "depthM": 10.0, "opacity": 0.14}],
        point_lights,
    )

    portals_ts = [
        {
            "id": f"portal_{slug}_to_road_so_cap",
            "zoneId": zone_id,
            "x": MAPPER.w2core(0.0, 25.0)[0],
            "y": MAPPER.w2core(0.0, 25.0)[1],
            "radius": 96,
            "label": cfg["south_label"],
            "targetZoneId": "road_so_cap_giang_nam",
            "targetSpawn": cfg["south_target_spawn"],
            "arrowDirection": "south",
            "portalVisualStyle": "pathway",
        },
        {
            "id": f"portal_{slug}_to_{'thieu_lam' if slug == 'foot_thieu_lam' else 'vo_dang'}",
            "zoneId": zone_id,
            "x": MAPPER.w2core(0.0, -25.0)[0],
            "y": MAPPER.w2core(0.0, -25.0)[1],
            "radius": 84,
            "label": cfg["upper_label"],
            "targetZoneId": cfg["upper_zone_id"],
            "targetSpawn": cfg["upper_target_spawn"],
            "arrowDirection": "north",
            "portalVisualStyle": "pathway",
        },
    ]
    relays_ts = [
        {
            "id": cfg["relay_id"],
            "label": cfg["relay_label"],
            "position": {"x": MAPPER.w2core(DICH_TRAM_RELAY_WX, DICH_TRAM_RELAY_WZ)[0], "y": MAPPER.w2core(DICH_TRAM_RELAY_WX, DICH_TRAM_RELAY_WZ)[1]},
        }
    ]
    npcs_ts = [
        {
            "npcId": "npc_tram_dich",
            "role": "relay_station",
            "nameKey": "npc.tram_dich.name",
            "dialogKey": "npc.tram_dich.dialog",
            "position": {"x": MAPPER.w2core(DICH_TRAM_NPC_WX, DICH_TRAM_NPC_WZ)[0], "y": MAPPER.w2core(DICH_TRAM_NPC_WX, DICH_TRAM_NPC_WZ)[1]},
            "interactRadiusPx": 110,
        }
    ]
    utils.write_zone_manifest_ts(
        utils.DATA_MAPS_ROOT / cfg["manifest_file"],
        f"Static {cfg['name']} mountain-foot manifest ({int(WORLD_W)}x{int(WORLD_D)}m -> {ZONE_W_PX}x{ZONE_H_PX}px) derived from compiled WS 3D bundle.",
        f"{zone_id}.bundle.json",
        cfg["id_const"],
        zone_id,
        cfg["adapted_const"],
        cfg["def_const"],
        cfg["ground_const"],
        cfg["name"],
        cfg["subtitle"],
        cfg["desc"],
        True,
        1,
        cfg["map_coords"],
        "wilderness",
        portals_ts,
        relays_ts,
        npcs_ts,
    )
    print(f"{slug} OK: meshes={len(meshes_meta)}, actors={len(static_actors)}, fx={len(fx_billboards)}, hearths={len(hearth_zones)}, hf={hf_stats}, astar={astar}")


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    if "--blender-only" in argv:
        for vid in FOOT_VARIANTS:
            build_landscape_glb_in_blender(vid)
    elif "--skip-blender" in argv:
        for vid in FOOT_VARIANTS:
            compile_zone_non_blender(vid)
    else:
        utils.run_blender_script(Path(__file__), ("--blender-only",))
        for vid in FOOT_VARIANTS:
            compile_zone_non_blender(vid)
