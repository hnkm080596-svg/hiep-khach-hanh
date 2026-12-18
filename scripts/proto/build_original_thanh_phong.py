#!/usr/bin/env python3
"""
Build Map 1: `thanh_phong_thon` (`zone_starter_courtyard`, 94 x 68 m -> 4324 x 1939 px @ 46.0x28.52 px/m).
Generates:
  1. public/assets/ws3d/original_zones/thanh_phong_thon/{landscape.glb,scene.json,heightfield.json,splat.png}
  2. src/data/maps/thanh_phong_thon.bundle.json & src/data/maps/starterZoneManifest.ts
  3. public/assets/ws3d/maps/thanh_phong_thon/scene3d.json
"""

from __future__ import annotations

import json
import math
import random
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import sect_zone_build_utils as utils  # noqa: E402

ZONE_ID = "zone_starter_courtyard"
SLUG = "thanh_phong_thon"

WORLD_MIN_X = -47.0
WORLD_MAX_X = 47.0
WORLD_MIN_Z = -34.0
WORLD_MAX_Z = 34.0
WORLD_W = 94.0
WORLD_D = 68.0
ZONE_W_PX = 4324
ZONE_H_PX = 1939

SPAWN_WX = 0.0
SPAWN_WZ = 13.5
SAFE_SPAWN_PX = (2162, 1358)

MAPPER = utils.ZoneCoordMapper(
    world_min_x=WORLD_MIN_X,
    world_max_x=WORLD_MAX_X,
    world_min_z=WORLD_MIN_Z,
    world_max_z=WORLD_MAX_Z,
    playable_min_x=-41.0,
    playable_max_x=41.0,
    playable_min_z=-27.5,
    playable_max_z=28.5,
    zone_w_px=ZONE_W_PX,
    zone_h_px=ZONE_H_PX,
    spawn_wx=SPAWN_WX,
    spawn_wz=SPAWN_WZ,
    safe_spawn_x=SAFE_SPAWN_PX[0],
    safe_spawn_y=SAFE_SPAWN_PX[1],
)
MAPPER.validate_margin()

# Carved NE Lục Lâm 3D stepped staircase: centered at WX=+32.0, climbing WZ=-1.5 -> -13.5 (Y=0 -> +3.6m)
NE_STAIR_CX = 32.0
NE_STAIR_HALF_W = 2.1
NE_CURB_HALF_W = 2.65
NE_SUMMIT_HALF_W = 8.2  # ridge plateau spans [23.8 .. 40.2] at Z in [-26.5 .. -13.5]

NE_STAIR_SCHEDULE: Sequence[Tuple[str, float, float, float, float]] = (
    ("landing", -1.5, -2.5, 0.0, 0.0),
    ("flight", -2.5, -5.8, 0.0, 1.2),
    ("landing", -5.8, -7.2, 1.2, 1.2),
    ("flight", -7.2, -10.5, 1.2, 2.4),
    ("landing", -10.5, -11.7, 2.4, 2.4),
    ("flight", -11.7, -15.0, 2.4, 3.6),
)

# River & SE herbal spring pond geometry
WATER_SURFACE_Y = -0.22
# Centerline polyline: (wx, wz, half_water_width, bank_feather)
STREAM_POLY: Sequence[Tuple[float, float, float, float]] = (
    (-24.0, -10.0, 2.35, 1.45),  # NW waterfall plunge pool
    (-15.5, -2.5, 1.85, 1.25),
    (-7.2, 5.4, 1.85, 1.25),     # Waterwheel wheel race
    (0.0, 6.8, 2.00, 1.25),      # Central N-S stone bridge span
    (8.6, 6.8, 2.30, 1.35),
    (13.2, 7.2, 4.10, 1.45),     # SE Herbal Jade Spring Pond
    (18.5, 12.2, 2.05, 1.25),
    (21.4, 22.0, 1.95, 1.25),
    (22.5, 34.0, 1.95, 1.25),
)

# Rotated 90 deg so cm_flat_plank_bridge spans North-South along Z across (0.0, 6.8)
BRIDGE_WX = 0.0
BRIDGE_WY = -0.76
BRIDGE_WZ = 6.8
BRIDGE_SCALE = (1.24, 1.0, 0.98)
BRIDGE_DECK_HALF_Z = 4.18
BRIDGE_DECK_HALF_X = 1.48

# M10 occlusion proof coordinates behind (north of) solid Tạp Hóa cottage (-11.5, -5.2)
OCCLUSION_COTTAGE_WX = -11.5
OCCLUSION_COTTAGE_WZ = -5.2
M10_CLEAR_WX, M10_CLEAR_WZ = -16.5, -8.8
M10_OCCLUDED_WX, M10_OCCLUDED_WZ = -11.5, -9.0

# Dich Tram south courtyard anchors (NO stable building; compact horse/carriage/signpost)
DICH_TRAM_RELAY_WX, DICH_TRAM_RELAY_WZ = -1.2, 21.6
PORTAL_SOUTH_WX, PORTAL_SOUTH_WZ = 0.0, 25.5

# Village functional NPCs (world XZ inside safeRect [-27.5..+18.2, -11.5..+27.0])
NPC_SPECS = [
    {"npcId": "npc_truong_thon", "nameKey": "npc.thanh_phong_truong_thon.name", "role": "magistrate", "dialogKey": "npc.thanh_phong_truong_thon.dialog", "wx": 0.5, "wz": -4.6, "radius": 110},
    {"npcId": "npc_vo_su", "nameKey": "npc.thanh_phong_vo_su.name", "role": "breakthrough_gate", "dialogKey": "npc.thanh_phong_vo_su.dialog", "wx": -9.5, "wz": 12.5, "radius": 110},
    {"npcId": "npc_duoc_su", "nameKey": "npc.thanh_phong_duoc_su.name", "role": "profession_master", "professionElement": "water", "dialogKey": "npc.thanh_phong_duoc_su.dialog", "wx": 10.6, "wz": -0.6, "radius": 105},
    {"npcId": "npc_thuong_nhan", "nameKey": "npc.thanh_phong_thuong_nhan.name", "role": "merchant", "dialogKey": "npc.thanh_phong_thuong_nhan.dialog", "wx": -7.6, "wz": -1.4, "radius": 105},
    {"npcId": "npc_thien_co", "nameKey": "npc.thanh_phong_thien_co.name", "role": "beggar_intel", "dialogKey": "npc.thanh_phong_thien_co.dialog", "wx": 15.2, "wz": 1.4, "radius": 110},
    {"npcId": "npc_tieu_nhi", "nameKey": "npc.thanh_phong_tieu_nhi.name", "role": "merchant", "dialogKey": "npc.thanh_phong_tieu_nhi.dialog", "wx": 7.6, "wz": 19.8, "radius": 105},
]

# Gather nodes + scheduled encounter anchors
GATHER_SPECS = [
    ("node_starter_iron_unlimited", "metal", -18.8, 1.0),
    ("node_starter_bamboo_unlimited", "wood", -18.5, 19.6),
    ("node_starter_spring_unlimited", "water", 12.8, 2.2),
]
ENCOUNTER_RQ_COM_05 = (15.2, -2.5)

# Combat spawn anchors (Mộc Nhân inside safe court; 5 bandit camps strictly outside safeRect)
MOC_NHAN_POS = (-6.2, 14.8)
BANDIT_CAMPS = {
    "son_tac_west": {"pos": (24.6, 10.6), "patrol": [(23.9, 9.2), (24.6, 12.4)]},
    "son_tac_east": {"pos": (31.5, 6.2), "patrol": [(30.4, 7.2), (32.2, 4.6)]},
    "cung_thu_north": {"pos": (7.5, -21.0), "patrol": [(5.8, -21.0), (9.2, -21.0)]},
    "vo_tac_west": {"pos": (-31.5, -17.5), "patrol": [(-33.0, -17.5), (-30.0, -17.5)]},
    "tinh_anh_ridge": {"pos": (32.0, -19.5), "patrol": [(30.4, -19.5), (33.6, -19.5)]},
}


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / ((edge1 - edge0) or 1e-6)))
    return t * t * (3.0 - 2.0 * t)


def stream_profile(wx: float, wz: float) -> Tuple[float, float, float]:
    """Return (dist_to_center, half_water_width, bank_feather) along STREAM_POLY."""
    best_d = 1e9
    best_hw = 2.0
    best_fw = 1.3
    for (ax, az, ahw, afw), (bx, bz, bhw, bfw) in zip(STREAM_POLY[:-1], STREAM_POLY[1:]):
        dx, dz = bx - ax, bz - az
        l2 = dx * dx + dz * dz
        t = max(0.0, min(1.0, ((wx - ax) * dx + (wz - az) * dz) / max(1e-8, l2)))
        px, pz = ax + t * dx, az + t * dz
        d = math.hypot(wx - px, wz - pz)
        if d < best_d:
            best_d = d
            best_hw = ahw + (bhw - ahw) * t
            best_fw = afw + (bfw - afw) * t
    return best_d, best_hw, best_fw


def bridge_deck_y(wz: float) -> float:
    return 0.04


def ridge_south_z(wx: float) -> float:
    """South toe Z of NE mountain plateau & flanking crags (X in [23..47])."""
    ax = abs(wx - NE_STAIR_CX)
    if ax <= NE_CURB_HALF_W:
        return -1.5
    if ax <= 10.2:
        t = (ax - NE_CURB_HALF_W) / (10.2 - NE_CURB_HALF_W)
        return -1.5 - 12.0 * (t ** 1.05)
    return -13.5


def ne_stair_y(wz: float) -> float:
    if wz >= -1.5:
        return 0.0
    if wz <= -15.0:
        return 3.6
    for _kind, z_hi, z_lo, y_lo, y_hi in NE_STAIR_SCHEDULE:
        if z_lo <= wz <= z_hi:
            if abs(y_hi - y_lo) < 1e-6:
                return y_lo
            t = max(0.0, min(1.0, (z_hi - wz) / (z_hi - z_lo)))
            return y_lo + (y_hi - y_lo) * t
    return 3.6


def ne_stair_step_top_y(wz: float) -> float:
    if wz >= -2.5:
        return 0.0
    for kind, z_hi, z_lo, y_lo, y_hi in NE_STAIR_SCHEDULE:
        if z_lo <= wz <= z_hi:
            if kind == "landing":
                return y_lo
            idx = min(4, max(0, int((z_hi - wz) / ((z_hi - z_lo) / 5.0))))
            return y_lo + (idx + 1) * ((y_hi - y_lo) / 5.0)
    return 3.6


def ne_ridge_flank_y(wx: float, wz: float) -> float:
    """Height on craggy slopes flanking the carved NE staircase (WX >= 18.0)."""
    if wx < 18.0:
        return 0.0
    # Smoothly rise from west grass border (18.0..23.8) up onto plateau (<= 0.233m per 0.25m cell)
    w_ramp = _smoothstep(18.0, 23.8, wx)
    z_ramp = _smoothstep(-8.8, -14.8, wz)
    plateau = 3.6 * w_ramp * z_ramp
    # Back cliff wall along extreme N edge (wz < -26.5)
    back_n = 2.6 * _smoothstep(-26.5, -32.0, wz) * _smoothstep(18.0, 23.8, wx)
    # Cheek shoulders right next to staircase (|wx - 32| in [2.60..8.5], wz in [-15.5..-1.6])
    dx = abs(wx - NE_STAIR_CX)
    if NE_CURB_HALF_W - 0.05 <= dx <= 8.5 and -15.5 <= wz <= -1.6:
        shoulder_t = _smoothstep(-1.6, -13.8, wz)
        inward_t = 1.0 - _smoothstep(3.8, 8.5, dx)
        cheek_h = 4.4 * shoulder_t * inward_t
        return round(max(plateau, cheek_h) + back_n, 4)
    return round(plateau + back_n, 4)


def north_west_perimeter_y(wx: float, wz: float) -> float:
    """Natural gently framed rocky hills behind playable rim (never affects walkable paths)."""
    h = 0.0
    if wz < -27.2:
        t = _smoothstep(-27.2, -33.5, wz)
        h = max(h, 4.8 * t)
    if wx < -40.8:
        t = _smoothstep(-40.8, -46.8, wx)
        h = max(h, 4.2 * t)
    if wx > 40.8:
        t = _smoothstep(40.8, 46.8, wx)
        h = max(h, 4.2 * t)
    if -29.5 < wx < -18.5 and -18.0 < wz < -11.8:
        # Subtle cliff ledge cradling NW waterfall origin (-24, -14.2), safely north of stream bank
        d_wf = math.hypot((wx + 24.0) * 0.85, (wz + 14.2) * 1.15)
        if d_wf < 4.2:
            wz_ramp = _smoothstep(-11.8, -14.8, wz)
            h = max(h, 2.4 * (1.0 - d_wf / 4.2) * wz_ramp)
    return round(h, 4)


def classify_region(wx: float, wz: float) -> str:
    if NE_STAIR_CX - NE_STAIR_HALF_W <= wx <= NE_STAIR_CX + NE_STAIR_HALF_W and -15.0 < wz <= -1.5:
        return "stair"
    if NE_STAIR_HALF_W < abs(wx - NE_STAIR_CX) <= NE_CURB_HALF_W and -15.0 < wz <= -1.5:
        return "stair_curb"
    if abs(wx - NE_STAIR_CX) <= NE_SUMMIT_HALF_W and -26.5 <= wz <= -15.0:
        return "ne_ridge"
    if wx >= 22.0 and wz < -10.5 and abs(wx - NE_STAIR_CX) > NE_CURB_HALF_W:
        return "ne_flank"
    return "ground"


def stream_bed_y(wx: float, wz: float, base_h: float) -> float:
    d, hw, fw = stream_profile(wx, wz)
    if d >= hw + fw:
        return base_h
    w = 1.0 - _smoothstep(max(0.4, hw * 0.45), hw + fw, d)
    depth = -0.92
    return round(base_h * (1.0 - w) + depth * w, 4)


def sample_terrain_mesh_height(wx: float, wz: float) -> float:
    reg = classify_region(wx, wz)
    if reg in ("stair", "stair_curb"):
        return ne_stair_y(wz)
    if reg == "ne_ridge":
        back_n = 2.6 * _smoothstep(-26.5, -32.0, wz) * _smoothstep(18.0, 23.8, wx)
        return round(3.6 + back_n, 4)
    if reg == "ne_flank":
        return max(ne_ridge_flank_y(wx, wz), north_west_perimeter_y(wx, wz))
    base_h = max(0.0, north_west_perimeter_y(wx, wz), ne_ridge_flank_y(wx, wz))
    # Gentle south edge slope outside playable border
    if wz > 28.5:
        base_h = base_h - 0.45 * _smoothstep(28.5, 34.0, wz)
    return round(stream_bed_y(wx, wz, base_h), 4)


def sample_height(wx: float, wz: float) -> float:
    if (
        BRIDGE_WX - BRIDGE_DECK_HALF_X <= wx <= BRIDGE_WX + BRIDGE_DECK_HALF_X
        and BRIDGE_WZ - BRIDGE_DECK_HALF_Z <= wz <= BRIDGE_WZ + BRIDGE_DECK_HALF_Z
    ):
        return round(max(bridge_deck_y(wz), stream_bed_y(wx, wz, 0.0)), 4)
    return sample_terrain_mesh_height(wx, wz)


def is_flagstone_surface(wx: float, wz: float) -> bool:
    reg = classify_region(wx, wz)
    return reg in ("stair", "stair_curb")


def _dist_seg(px: float, pz: float, ax: float, az: float, bx: float, bz: float) -> float:
    dx, dz = bx - ax, bz - az
    l2 = dx * dx + dz * dz
    if l2 <= 1e-8:
        return math.hypot(px - ax, pz - az)
    t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / l2))
    return math.hypot(px - (ax + t * dx), pz - (az + t * dz))


def is_packed_earth_clearing(wx: float, wz: float) -> float:
    best = 0.0
    # Village clearings (packed earth hubs, ZERO urban brick paving)
    clearings = (
        (0.0, -2.0, 5.8),       # Central Stone Well Village Square
        (-4.5, 14.5, 6.8),      # South Martial Court & SafeSpawn Plaza
        (10.2, 19.2, 5.6),      # Village Inn Front Courtyard
        (-11.5, -2.5, 5.2),     # Tạp Hóa front & back corridor
        (-22.5, 11.5, 6.2),     # West cottages & crop terrace
        (11.8, -1.5, 5.0),      # Dược Sư herbal yard
        (-5.5, 20.5, 4.4),      # Dịch Trạm south court
        (24.5, 11.2, 5.0),      # East bandit trailhead
        (31.5, 6.0, 4.4),       # East stairs approach
        (32.0, -19.5, 6.2),     # NE Lục Lâm plateau camp
        (8.0, -21.0, 4.8),      # North forest archery camp
        (-31.5, -17.5, 5.0),    # NW bamboo bandit camp
    )
    for cx, cz, rad in clearings:
        d = math.hypot(wx - cx, wz - cz)
        if d < rad:
            w = min(1.0, max(0.0, (1.0 - (d / rad) ** 2.2) * 1.15))
            if w > best:
                best = w

    # Connecting earth village lanes & outer forest trails
    trails = (
        ((0.0, 28.0), (0.0, 17.6), 1.65, 1.45),     # Open south entrance road -> village core
        ((0.0, 1.5), (0.0, 14.0), 1.65, 1.35),      # Central dirt lane leading across flat plank bridge
        ((0.0, 20.0), (-5.5, 19.5), 1.25, 1.25),    # South road -> Dịch Trạm
        ((0.0, 16.5), (9.5, 18.8), 1.30, 1.25),     # Spawn -> Inn apron
        ((-4.5, -1.5), (-11.5, -1.5), 1.20, 1.20),  # Well Square -> Tạp Hóa front
        ((-11.5, -9.0), (-18.0, -8.5), 1.15, 1.15), # Tạp Hóa rear M10 lane -> NW woods
        ((-12.5, 14.5), (-21.0, 14.5), 1.20, 1.20), # Martial Court -> West crop farmyard
        ((4.5, -1.5), (12.0, -1.5), 1.20, 1.20),    # Well Square -> Dược Sư yard
        ((14.5, 18.5), (24.5, 11.5), 1.25, 1.30),   # Inn East -> East bandit trailhead
        ((24.5, 11.5), (32.0, 5.5), 1.25, 1.30),    # East trail -> Stair foot
        ((32.0, 5.5), (32.0, -1.5), 1.35, 1.20),    # Approach to NE 3D stair mouth
        ((4.5, -4.5), (7.5, -19.5), 1.15, 1.25),    # Village North -> North archery glade
        ((-18.0, -8.5), (-30.5, -17.0), 1.15, 1.3), # NW trail -> NW bandit camp
    )
    for p0, p1, half_w, feather in trails:
        d = _dist_seg(wx, wz, p0[0], p0[1], p1[0], p1[1])
        if d < half_w + feather:
            w = 0.88 * (1.0 - max(0.0, (d - half_w) / feather))
            if w > best:
                best = w
    return best


def is_steep_cliff_blocked(wx: float, wz: float) -> bool:
    # Strictly inside RidgeCliff_W & FlankShoulder_W/E polygons so heightfield/bundle parity stays 0
    if 18.85 <= wx <= 23.90 and -27.45 <= wz <= -12.55:
        return True
    if wx >= 21.55 and -14.45 <= wz <= -3.25 and abs(wx - NE_STAIR_CX) > NE_CURB_HALF_W:
        if ne_ridge_flank_y(wx, wz) > 0.65:
            return True
    return False


def build_landscape_glb_in_blender() -> None:
    zone_dir = utils.ORIGINAL_ZONES_ROOT / SLUG
    out_glb = zone_dir / "landscape.glb"

    Builder = utils.make_blender_landscape_builder([
        ("mat_paving_flagstone", "gh_courtyard_slate.png", 0.88),
        ("mat_turf_foothill", "dtd_meadow_grass.png", 0.94),
        ("mat_cliff_rock", "dtd_coastal_rock.png", 0.92),
        ("mat_paving_nosing_slate", "gh_bluestone_avenue.png", 0.84),
        ("mat_void_black", "", 1.0),
    ])
    b = Builder()

    bx = [
        -47.0, -41.0, -34.0, -26.5, -19.0, -12.5, -6.5, -4.5,
        -1.6, 1.6, 4.5, 9.0, 15.5, 22.0, 26.8, 29.35, 29.9,
        34.1, 34.65, 37.5, 41.0, 47.0,
    ]
    bz = [
        -34.0, -27.5, -23.0, -18.5, -15.0, -11.7, -10.5, -7.2,
        -5.8, -2.5, -1.5, 2.4, 6.8, 11.4, 17.6, 23.0, 28.5, 34.0,
    ]

    curb_z_breaks = sorted({
        -15.0, -1.5,
        *[round(z_lo, 5) for _, _, z_lo, _, _ in NE_STAIR_SCHEDULE],
        *[round(z_hi - (i / 5.0) * (z_hi - z_lo), 5) for k, z_hi, z_lo, _, _ in NE_STAIR_SCHEDULE if k == "flight" for i in range(1, 5)],
    })

    for x0, x1 in zip(bx[:-1], bx[1:]):
        cx = 0.5 * (x0 + x1)
        is_cheek_adj = NE_CURB_HALF_W - 1e-4 <= abs(cx - NE_STAIR_CX) <= 5.2
        for z0, z1 in zip(bz[:-1], bz[1:]):
            cz = 0.5 * (z0 + z1)
            reg = classify_region(cx, cz)
            if reg in ("stair", "stair_curb"):
                continue

            if is_flagstone_surface(cx, cz):
                mat_i = 0
            elif stream_profile(cx, cz)[0] < stream_profile(cx, cz)[1] + 0.5:
                mat_i = 2
            elif north_west_perimeter_y(cx, cz) > 1.35 or (reg == "ne_flank" and ne_ridge_flank_y(cx, cz) > 0.9):
                mat_i = 2
            else:
                mat_i = 1

            if reg == "ne_ridge":
                step = 2.6
            elif reg == "ne_flank" or (cx >= 22.0 and cz <= -1.0):
                step = 1.6
            elif stream_profile(cx, cz)[0] < 6.0:
                step = 1.5
            else:
                step = 3.2

            b.emit_ground_quad(
                x0, x1, z0, z1, sample_terrain_mesh_height, mat_i, step_x=step, step_z=step,
                breaks_z=curb_z_breaks if is_cheek_adj else (),
            )

    # Carved NE 4.2m x 13.5m 3D stepped staircase + cheek curbs (Y=0 -> +3.6m)
    sx0, sx1 = NE_STAIR_CX - NE_STAIR_HALF_W, NE_STAIR_CX + NE_STAIR_HALF_W
    cx0_l, cx1_r = NE_STAIR_CX - NE_CURB_HALF_W, NE_STAIR_CX + NE_CURB_HALF_W
    for kind, z_hi, z_lo, y_lo, y_hi in NE_STAIR_SCHEDULE:
        if kind == "flight":
            b.emit_stepped_stair_z(sx0, sx1, z_hi, z_lo, y_lo, y_hi, 5, mat_tread=0, mat_nosing=3, mat_riser=2)
            for cxa, cxb in ((cx0_l, sx0), (sx1, cx1_r)):
                b.emit_stepped_stair_z(cxa, cxb, z_hi, z_lo, y_lo, y_hi, 5, mat_tread=0, mat_nosing=3, mat_riser=2)
        else:
            b.emit_ground_quad(cx0_l, cx1_r, z_lo, z_hi, lambda _x, _z, y0=y_lo: y0, 0, step_x=1.4, step_z=1.2)

    # Vertical rocky stair cheek retaining walls along |wx - 32| = 2.65
    b.emit_vertical_wall(
        (cx0_l, -15.0), (cx0_l, -1.5),
        lambda _x, z: ne_stair_step_top_y(z),
        lambda x, z: max(ne_stair_step_top_y(z), ne_ridge_flank_y(x - 0.1, z)),
        2, breaks_z=curb_z_breaks, midpoint_bot=True,
    )
    b.emit_vertical_wall(
        (cx1_r, -1.5), (cx1_r, -15.0),
        lambda _x, z: ne_stair_step_top_y(z),
        lambda x, z: max(ne_stair_step_top_y(z), ne_ridge_flank_y(x + 0.1, z)),
        2, breaks_z=curb_z_breaks, midpoint_bot=True,
    )

    # Closed VoidBlack outer skirt framing E/W/S edges cleanly
    for (p0, p1, brk) in (
        ((-47.0, 34.0), (47.0, 34.0), bx),
        ((47.0, 34.0), (47.0, -34.0), bz),
        ((47.0, -34.0), (-47.0, -34.0), bx),
        ((-47.0, -34.0), (-47.0, 34.0), bz),
    ):
        b.emit_vertical_wall(
            p0, p1, lambda _x, _z: -2.2,
            lambda x, z: sample_terrain_mesh_height(max(-46.9, min(46.9, x)), max(-33.9, min(33.9, z))),
            4,
            breaks_x=brk if abs(p0[1] - p1[1]) < 1e-4 else (),
            breaks_z=brk if abs(p0[0] - p1[0]) < 1e-4 else (),
        )

    sz = b.finalize_and_export("ThanhPhongThon_Landscape", out_glb)
    print(f"Exported {out_glb} ({sz} bytes)")


def sample_splat_rgba(wx: float, wz: float) -> Tuple[int, int, int, int]:
    if is_flagstone_surface(wx, wz):
        return (24, 0, 232, 12)
    d_st, hw, fw = stream_profile(wx, wz)
    if d_st < hw + fw + 0.6:
        pebble_w = 1.0 - _smoothstep(max(0.4, hw * 0.65), hw + fw + 0.6, d_st)
        a_val = int(max(36, min(228, round(36 + pebble_w * 192))))
        g_val = int(max(0, min(80, round((1.0 - pebble_w) * 70))))
        r_val = max(0, 255 - g_val - a_val)
        return (r_val, g_val, 0, a_val)
    if north_west_perimeter_y(wx, wz) > 1.2 or (wx >= 22.0 and wz < -10.5 and abs(wx - NE_STAIR_CX) > NE_CURB_HALF_W):
        n_lo = utils.fbm2d(wx * 0.25, wz * 0.25, seed=202633, octaves=3)
        m = (n_lo - 0.5) * 1.2
        g_val = int(max(28, min(92, 54 + m * 28)))
        a_val = int(max(55, min(145, 96 + m * 32)))
        return (112, g_val, 0, a_val)
    earth_w = is_packed_earth_clearing(wx, wz)
    if earth_w > 0.05:
        n_e = utils.fbm2d(wx * 0.31, wz * 0.31, seed=4182, octaves=3)
        raw_w = min(1.0, max(0.0, earth_w + (n_e - 0.5) * 0.14))
        if raw_w >= 0.72:
            g_val = int(min(255, max(215, 215 + ((raw_w - 0.72) / 0.28) * 40)))
        else:
            g_val = int(max(0, min(214, (raw_w / 0.72) * 214)))
        return (255 - g_val, g_val, 0, 12)
    return (255, 0, 0, 4)


def _fx_anchor_spec(slot: str) -> Optional[Tuple[str, float, float, bool]]:
    return {
        "cl_campfire_logs": ("fire/campfire-flame", 0.14, 0.56, False),
        "cl_roast_pig_fire": ("fire/campfire-flame", 0.12, 0.52, False),
        "cl_brazier_low": ("fire/brazier-flame", 0.64, 0.42, False),
        "cl_brazier_tall": ("fire/brazier-flame", 1.98, 0.45, False),
        "cl_camp_torch": ("fire/torch-flame", 1.56, 0.34, False),
        "cl_lamp_stand_a": ("fire/lantern-flame", 1.24, 0.28, True),
        "cl_lamp_overhang": ("fire/lantern-flame", 2.15, 0.28, True),
    }.get(slot)


def build_static_actors() -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
    actors: List[Dict[str, Any]] = []
    point_lights: List[Dict[str, Any]] = []
    fx_billboards: List[Dict[str, Any]] = []
    hearth_zones: List[Dict[str, Any]] = []
    phase_idx = 0

    def ground_y(wx: float, wz: float) -> float:
        return round(sample_height(wx, wz), 3)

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

    # 1. Stream Bridge, Waterwheel & NW Cliff Waterfall
    add("Bridge_Village_Center", "cm_flat_plank_bridge", BRIDGE_WX, BRIDGE_WY, BRIDGE_WZ, 90.0, *BRIDGE_SCALE)
    add("Waterwheel_Stream_NW", "tp_waterwheel", -6.8, -0.04, 3.3, 0.0, 1.05, 1.05, 1.05)
    add("Waterfall_NW_Origin", "dtd_waterfall_cascade", -24.0, -0.35, -11.4, -22.0, 1.0, 1.0, 1.0)
    add("Cliff_NW_Spring_W", "dtd_cliff_wall_mid", -26.0, None, -13.2, 6.0, 0.56, 0.90, 0.56)
    add("Cliff_NW_Spring_E", "dtd_cliff_wall_mid", -21.8, None, -13.4, -8.0, 0.56, 0.90, 0.56)

    # 2. Open South Entrance (NO gatehouse) + Compact Co Long Dich Tram + Warm Entrance Lamp
    add("Signpost_South_Road", "cl_road_signpost", 2.8, None, 23.6, -16.0)
    add("Relay_Carriage", "cl_relay_carriage", -8.4, None, 20.8, 10.0)
    add("Relay_Horse", "cl_relay_horse", -3.8, None, 22.0, -25.0)
    add("Relay_Trough", "cl_horse_trough", -6.0, None, 23.8, 0.0)
    add("Relay_HitchingPost", "cl_hitching_post", -3.4, None, 19.6, 0.0)
    add("Lamp_South_InnSquare", "cl_lamp_stand_a", 3.6, None, 21.6, 0.0)
    for fi, fpos in enumerate(((-9.8, 25.8), (-6.8, 25.8), (5.8, 25.8), (8.8, 25.8))):
        add(f"Fence_SouthEntrance_{fi}", "tp_wood_fence", fpos[0], None, fpos[1], 0.0)

    # 3. Quan Tro Thanh Phong (SE Court, yaw=0 front-facing) + Tea Tables + Hearth #1 Cooking Fire + Night Lanterns
    add("Building_Village_Inn", "tp_village_inn", 11.4, None, 16.2, 0.0)
    add("Inn_TeaTable_W", "gh_tea_table_set", 6.2, None, 18.0, 0.0)
    add("Inn_TeaTable_E", "gh_tea_table_set", 14.8, None, 21.8, 0.0)
    add("Inn_WineJars", "cl_wine_jars", 17.2, None, 18.8, -12.0)
    add("Inn_Brazier_Hearth", "cl_brazier_low", 5.2, None, 16.0, 0.0)
    add("Lamp_Inn_Front", "cl_lamp_overhang", 5.4, None, 20.6, 0.0)
    hearth_zones.append({"wx": 5.2, "wy": 0.0, "wz": 16.0, "radiusM": 4.2})
    point_lights.append({
        "id": "Light_Village_Inn",
        "pos": [9.8, 2.2, 18.5],
        "color": "#ffbc62",
        "intensity": 5.6,
        "distance": 16.0,
        "dayIntensityScale": 0.0,
    })

    # 4. Sân Luyện Võ Tân Thủ (SW Court, clear space around Mộc Nhân (-6.2, 14.8) & Võ Sư (-9.5, 12.5))
    add("Martial_WeaponRack", "dtd_weapon_rack", -12.2, None, 14.6, 15.0)
    add("Martial_StrikingPost", "dtd_striking_post", -11.4, None, 16.8, 0.0)
    add("Martial_Banner", "gh_escort_banner_post", -4.0, None, 12.2, -10.0)

    # 5. Quảng Trường Giếng Đá & Nhà Trưởng Thôn (North Central Plaza)
    add("Well_Village_Square", "tp_stone_well", -2.5, None, -1.6, 18.0)
    add("Building_Headman_Hall", "gh_courtyard_house_1f", 0.5, None, -9.2, 0.0)
    add("Lamp_Headman_Plaza", "cm_stone_lantern_post", 3.4, None, -4.6, 0.0)
    add("Bench_Well_Plaza", "gh_stone_bench", -4.2, None, -4.8, 0.0)
    point_lights.append({
        "id": "Light_Headman_Square",
        "pos": [0.5, 2.3, -5.8],
        "color": "#ffbc62",
        "intensity": 5.4,
        "distance": 15.0,
        "dayIntensityScale": 0.0,
    })

    # 6. Tạp Hóa Thôn (M10 occlusion cottage at (-11.5, -5.2); keep (-11.5, -8.8) & (-17.0, -9.2) clear walkable!)
    add("Building_TapHoa_Cottage", "tp_village_cottage_a", OCCLUSION_COTTAGE_WX, None, OCCLUSION_COTTAGE_WZ, 0.0)
    add("TapHoa_Sacks", "cl_sacks", -7.2, None, -5.4, -22.0)
    add("TapHoa_Crates", "cl_crate_cluster", -15.6, None, -5.0, 14.0)
    add("TapHoa_Wine", "gh_barrel_jars_cluster", -7.2, None, -3.2, 0.0)
    add("Ore_Starter_Iron", "dtd_ore_vein_outcrop", -20.8, None, -0.2, 12.0, 0.84, 0.84, 0.84)

    # 7. Thon Xom & Ruong Rau Phia Tay (Cottages, Crop Beds, Silkworm Shed, Haystacks & Cedar Fences)
    add("Building_West_Cottage", "dtd_rural_cottage", -25.8, None, 8.6, 0.0)
    add("Building_West_SilkwormShed", "cm_thatch_silkworm_shed", -27.0, None, -0.5, 0.0)
    add("CropBed_West_N", "tp_crop_bed", -19.2, None, 11.4, 0.0)
    add("CropBed_West_Mid", "tp_crop_bed", -29.2, None, 15.2, 0.0)
    add("CropBed_West_S", "tp_crop_bed", -19.2, None, 15.8, 0.0)
    add("Haystack_West_1", "tp_haystack", -31.4, None, 11.4, 24.0)
    add("Haystack_West_2", "tp_haystack", -29.8, None, 4.4, -18.0)
    add("Fence_Farm_0", "tp_wood_fence", -22.2, None, 9.4, 0.0)
    add("Fence_Farm_1", "tp_wood_fence", -16.2, None, 10.6, 90.0)
    add("Fence_Farm_2", "tp_wood_fence", -22.0, None, 18.2, 0.0)

    # 8. Lan Duoc Su, Vuon Thao Duoc & Goc Thien Co (East Core beside Jade Spring Pond)
    add("Building_DuocSu_Shed", "tp_village_shed", 11.8, None, -4.4, 0.0)
    add("HerbBed_DuocSu_1", "cm_herb_plot_bed", 8.8, None, -2.8, 0.0)
    add("HerbBed_DuocSu_2", "cm_herb_plot_bed", 16.0, None, -4.6, 0.0)
    add("HerbTray_DuocSu", "cm_apothecary_herb_tray", 8.4, None, -0.2, 12.0)
    add("Cauldron_DuocSu", "dtd_y_thuat_lo_dan", 15.0, None, -1.6, 0.0)
    add("Pavilion_ThienCo", "cm_hex_lakeside_pavilion", 19.2, None, 1.4, 0.0)
    point_lights.append({
        "id": "Light_DuocSu_Yard",
        "pos": [12.0, 2.2, -3.5],
        "color": "#ffbc62",
        "intensity": 4.8,
        "distance": 13.0,
        "dayIntensityScale": 0.0,
    })

    # 9. NE Carved 3D Stair Balustrades & Tightly Flanking Blocking Boulders (WUTONG-BUG-05)
    for fi, (kind, z_hi, z_lo, y_lo, _y_hi) in enumerate(NE_STAIR_SCHEDULE):
        zc = round(0.5 * (z_hi + z_lo), 3)
        span = z_hi - z_lo
        for side_tag, sx_pos in (("W", NE_STAIR_CX - 2.38), ("E", NE_STAIR_CX + 2.38)):
            if kind == "flight":
                add(f"StairBal_NE_{fi}_{side_tag}", "vd_stair_balustrade_5", sx_pos, y_lo, zc, 90.0, round(span / 3.5, 4), 1.0, 1.0)
            elif z_hi < -1.6:
                add(f"LandBal_NE_{fi}_{side_tag}", "gh_stone_balustrade", sx_pos, y_lo, zc, 90.0, round(span / 4.0, 4), 1.0, 1.0)

    # Tightly flanking stair cheek boulders (kept clear of [29.9..34.1] stair tread, covering +-3.2 flanks at 28.8/35.2)
    add("Boulder_Stair_WLower", "dtd_coastal_boulder_a", 27.6, None, -5.0, 12.0, 0.62, 0.72, 0.62)
    add("Boulder_Stair_ELower", "dtd_coastal_boulder_b", 36.4, None, -5.0, -14.0, 0.62, 0.72, 0.62)
    add("Boulder_Stair_WUpper", "dtd_coastal_boulder_b", 27.6, None, -10.5, 10.0, 0.62, 0.72, 0.62)
    add("Boulder_Stair_EUpper", "dtd_coastal_boulder_a", 36.4, None, -10.5, -10.0, 0.62, 0.72, 0.62)

    # 10. Five Outer Luc Lam Bandit Camps (0 lanterns in forest -- campfires + torches ONLY!)
    # A) East Trailhead Camp (24.6, 10.6) -> Hearth #2
    add("Camp_East_Pal_0", "cl_camp_palisade_a", 25.8, None, 15.2, -32.0)
    add("Camp_East_Pal_1", "cl_camp_palisade_b", 31.2, None, 13.6, -82.0)
    add("Camp_East_Loot", "cl_loot_cart", 28.2, None, 10.2, 42.0)
    add("Camp_East_Sacks", "cl_sacks", 21.8, None, 13.6, 15.0)
    e_fire_y = add("Camp_East_Fire", "cl_campfire_logs", 22.4, None, 11.8, 12.0)
    add("Camp_East_Torch", "cl_camp_torch", 28.0, None, 7.6, 0.0)
    hearth_zones.append({"wx": 22.4, "wy": e_fire_y, "wz": 11.8, "radiusM": 4.2})
    point_lights.append({
        "id": "Light_Camp_East",
        "pos": [22.4, round(e_fire_y + 0.9, 2), 11.8],
        "color": "#ff8c3a",
        "intensity": 5.8,
        "distance": 15.0,
        "alwaysLit": True,
        "dayIntensityScale": 0.34,
    })

    # B) NE Bandit Ridge Plateau ((32.0, -19.5), Y=+3.6m) -> Hearth #3
    add("Camp_Ridge_HQ", "cl_camp_tent_hq", 35.8, None, -23.0, 0.0)
    add("Camp_Ridge_Cage", "cl_camp_cage", 26.8, None, -17.2, 22.0)
    add("Camp_Ridge_Banner", "cl_camp_banner", 28.4, None, -23.2, -16.0)
    add("Camp_Ridge_Weapons", "cl_weapon_rack_a", 36.4, None, -17.8, -82.0)
    add("Camp_Ridge_Pal_W", "cl_camp_palisade_a", 25.2, None, -22.2, 12.0)
    add("Camp_Ridge_Pal_E", "cl_camp_palisade_b", 39.8, None, -19.2, 92.0)
    r_fire_y = add("Camp_Ridge_RoastPig", "cl_roast_pig_fire", 29.8, None, -17.2, 15.0)
    add("Camp_Ridge_Torch", "cl_camp_torch", 29.8, None, -15.2, 0.0)
    hearth_zones.append({"wx": 29.8, "wy": r_fire_y, "wz": -17.2, "radiusM": 4.5})
    point_lights.append({
        "id": "Light_Camp_Ridge",
        "pos": [29.8, round(r_fire_y + 0.9, 2), -17.2],
        "color": "#ff8c3a",
        "intensity": 6.0,
        "distance": 16.0,
        "alwaysLit": True,
        "dayIntensityScale": 0.34,
    })

    # C) North Forest Archery Glade (7.5, -21.0) -> Hearth #4
    add("Camp_North_Tent", "cl_camp_tent_a", 12.6, None, -23.2, 0.0)
    add("Camp_North_Target", "cl_archery_target", 4.2, None, -22.6, 24.0)
    add("Camp_North_LogBarrier", "cl_camp_log_barrier", 2.6, None, -19.2, 72.0)
    n_fire_y = add("Camp_North_Fire", "cl_campfire_logs", 10.2, None, -19.6, -14.0)
    add("Camp_North_Barrels", "cl_barrel", 15.2, None, -20.6, 0.0)
    hearth_zones.append({"wx": 10.2, "wy": n_fire_y, "wz": -19.6, "radiusM": 4.2})
    point_lights.append({
        "id": "Light_Camp_North",
        "pos": [10.2, round(n_fire_y + 0.9, 2), -19.6],
        "color": "#ff8c3a",
        "intensity": 5.8,
        "distance": 15.0,
        "alwaysLit": True,
        "dayIntensityScale": 0.34,
    })

    # D) NW Bamboo Woods Bandit Outpost (-31.5, -17.5)
    add("Camp_NW_Tent", "cl_camp_tent_b", -36.2, None, -19.8, 0.0)
    add("Camp_NW_LogBarrier", "cl_camp_log_barrier", -28.0, None, -14.8, -28.0)
    add("Camp_NW_Weapons", "cl_weapon_rack_b", -34.8, None, -14.8, 80.0)
    add("Camp_NW_Torch", "cl_camp_torch", -28.2, None, -19.5, 0.0)
    add("Camp_NW_Crates", "cl_crate_cluster", -32.2, None, -21.2, 18.0)

    # 11. Perimeter Cliffs + Boulders Framing Map Edges Cleanly (pushed onto rim so play zone stays open)
    cliffs = [
        ("Cliff_North_W3", "dtd_cliff_wall_large", -38.5, None, -30.5, 6.0, 0.92),
        ("Cliff_North_W2", "dtd_cliff_wall_mid", -15.5, None, -30.2, -8.0, 0.90),
        ("Cliff_North_Mid", "dtd_cliff_wall_large", -2.5, None, -30.4, 4.0, 0.92),
        ("Cliff_North_E1", "dtd_cliff_wall_mid", 18.5, None, -30.2, -6.0, 0.90),
        ("Cliff_North_E2", "dtd_cliff_wall_large", 32.0, None, -30.8, 4.0, 0.92),
        ("Cliff_North_E3", "dtd_cliff_wall_large", 43.2, None, -25.0, -30.0, 0.88),
        ("Cliff_West_Mid", "dtd_cliff_wall_large", -43.2, None, -4.0, 84.0, 0.88),
        ("Cliff_West_S", "dtd_cliff_wall_mid", -42.8, None, 18.0, 96.0, 0.88),
        ("Cliff_East_Mid", "dtd_cliff_wall_mid", 43.2, None, 8.0, -88.0, 0.88),
        ("Boulder_Stream_SE", "dtd_coastal_boulder_a", 16.4, None, 11.2, 18.0, 0.80),
        ("Boulder_Stream_Mid", "dtd_coastal_boulder_b", -9.8, None, 7.6, -24.0, 0.72),
    ]
    for cid, slot, cx, cy, cz, rot, sc in cliffs:
        add(cid, slot, cx, cy, cz, rot, sc, sc, sc)

    # 12. 4-Season Trees & Bamboo Groves (mix deciduous peach/ginkgo/maple/mulberry + pine/bamboo)
    trees = [
        # Village core trees (clear of building doors & paths)
        ("Peach_Inn_W", "dtd_tree_peach_blossom", 3.6, None, 15.6, 12.0, 0.94),
        ("Peach_Well_W", "dtd_tree_peach_blossom", -6.4, None, -4.8, -16.0, 0.92),
        ("Ginkgo_Headman_E", "dtd_tree_ginkgo", 6.2, None, -8.4, 20.0, 0.96),
        ("Mulberry_WestFarm", "cm_foliage_mulberry_tree", -22.2, None, 3.8, 10.0, 0.94),
        ("Maple_Spring_E", "dtd_tree_maple", 17.6, None, -2.6, -12.0, 0.96),
        ("Peach_ThienCo_S", "dtd_tree_peach_blossom", 23.6, None, 4.4, 14.0, 0.92),
        # Bamboo groves near West node, South Entrance, NW Woods
        ("Bamboo_WestNode_0", "cm_foliage_bamboo_cluster", -22.8, None, 21.8, 14.0, 0.94),
        ("Bamboo_WestNode_1", "cm_foliage_bamboo_cluster", -15.6, None, 22.8, -18.0, 0.90),
        ("Bamboo_SouthEnt_W", "cm_foliage_bamboo_cluster", -11.4, None, 26.8, 10.0, 0.92),
        ("Bamboo_SouthEnt_E", "cm_foliage_bamboo_cluster", 11.4, None, 26.8, -12.0, 0.92),
        ("Bamboo_NW_0", "cm_foliage_bamboo_cluster", -35.8, None, -7.2, 16.0, 0.96),
        ("Bamboo_NW_1", "cm_foliage_bamboo_cluster", -24.0, None, -22.8, -14.0, 0.96),
        ("Pine_NW_Ridge", "cm_foliage_pine_ancient_a", -41.2, None, -24.6, 18.0, 1.00),
        ("Pine_North_0", "cm_foliage_pine_ancient_b", -9.2, None, -24.2, -16.0, 0.98),
        ("Pine_North_1", "cm_foliage_pine_ancient_a", 18.6, None, -24.8, 12.0, 0.98),
        ("Maple_East_Ridge", "dtd_tree_maple", 38.8, None, -12.2, -14.0, 0.96),
        ("Ginkgo_East_Camp", "dtd_tree_ginkgo", 34.8, None, 16.5, 22.0, 0.96),
        ("Pine_SE_Corner", "cm_foliage_pine_ancient_b", 38.6, None, 25.0, -10.0, 1.00),
        ("Pine_SW_Corner", "cm_foliage_pine_ancient_a", -37.2, None, 25.2, 14.0, 1.00),
    ]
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


def _build_solid_actor_polys(static_actors: Sequence[Dict[str, Any]]) -> List[Tuple[float, float, float, float, Tuple[Tuple[float, float], ...]]]:
    bbox_cache: Dict[str, Tuple[List[float], List[float]]] = {}
    polys: List[Tuple[float, float, float, float, Tuple[Tuple[float, float], ...]]] = []

    def push_obb(cx: float, cz: float, rot: float, lx0: float, lx1: float, lz0: float, lz1: float) -> None:
        corners = tuple(utils.obb_corners(cx, cz, rot, lx0, lx1, lz0, lz1))
        xs = [p[0] for p in corners]
        zs = [p[1] for p in corners]
        polys.append((min(xs), min(zs), max(xs), max(zs), corners))

    for act in static_actors:
        slot = act["meshSlot"]
        if slot in ("cm_ground_pebble_moss", "cm_hanging_cliff_vines", "cl_stone_bridge", "dtd_waterfall_cascade"):
            continue
        cx, _, cz = act["pos"]
        sx, _, sz = act["scale"]
        rot = math.degrees(2.0 * math.atan2(act["quat"][1], act["quat"][3]))
        if slot not in bbox_cache:
            glb = utils.MESH_DIR / f"{slot}.glb"
            bbox_cache[slot] = utils.read_glb_world_bbox(glb, max_y=2.0) or utils.read_glb_bbox(glb)
        mn, mx = bbox_cache[slot]
        if slot.startswith(("cm_foliage_", "dtd_tree_")):
            push_obb(cx, cz, rot, -0.62, 0.62, -0.62, 0.62)
        else:
            pad = 0.22
            push_obb(cx, cz, rot, mn[0] * sx - pad, mx[0] * sx + pad, mn[2] * sz - pad, mx[2] * sz + pad)
    return polys


def build_instanced_batches(seed: int, static_actors: Sequence[Dict[str, Any]]) -> List[Dict[str, Any]]:
    rng = random.Random(seed)
    solid_polys = _build_solid_actor_polys(static_actors)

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
        "dtd_shore_reeds": [],
        "cm_lotus_pad_and_bloom": [],
    }
    used: List[Tuple[float, float]] = []

    def try_add(slot: str, wx: float, wz: float, min_sep: float, sc_lo: float, sc_hi: float) -> bool:
        if abs(wx) > 39.0 or wz < -26.0 or wz > 27.0:
            return False
        if slot in ("dtd_shore_reeds", "cm_lotus_pad_and_bloom"):
            # Aquatic border / pond lotus only near stream/pond water
            d_st, hw, _fw = stream_profile(wx, wz)
            if slot == "cm_lotus_pad_and_bloom":
                if not (d_st < hw - 0.55 and 10.2 <= wx <= 16.0 and 4.2 <= wz <= 10.2):
                    return False
                gy = WATER_SURFACE_Y + 0.02
            else:
                if not (hw - 0.15 <= d_st <= hw + 1.15) or abs(wx) < 2.2:
                    return False
                gy = sample_height(wx, wz)
        else:
            if classify_region(wx, wz) != "ground" or is_flagstone_surface(wx, wz):
                return False
            d_st, hw, _ = stream_profile(wx, wz)
            if d_st < hw + 0.9:
                return False
            if is_packed_earth_clearing(wx, wz) > 0.20:
                return False
            gy = sample_height(wx, wz)
            if gy > 1.2 or gy < -0.05:
                return False
            if hits_solid(wx, wz):
                return False

        for ux, uz in used:
            if (wx - ux) ** 2 + (wz - uz) ** 2 < min_sep * min_sep:
                return False
        q = utils.rot_y_deg_to_quat(rng.uniform(-16.0, 16.0))
        sc = rng.uniform(sc_lo, sc_hi)
        batches[slot].append([round(wx, 2), round(gy, 2), round(wz, 2), *q, round(sc, 3), round(sc, 3), round(sc, 3)])
        used.append((wx, wz))
        return True

    def scatter_ring(anchors: Sequence[Tuple[float, float, float, float]], slots: Sequence[Tuple[str, float]], target: int, min_sep: float, sc_lo: float, sc_hi: float) -> None:
        placed = 0
        for _ in range(target * 26):
            if placed >= target:
                break
            ax, az, r_min, r_max = anchors[rng.randrange(len(anchors))]
            th = rng.uniform(0.0, math.tau)
            rr = rng.uniform(r_min, r_max)
            wx, wz = ax + math.cos(th) * rr, az + math.sin(th) * rr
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

    # Woodland skirts & roadside meadows (clustered naturally, zero uniform carpet clutter)
    forest_anchors = (
        (-37.2, 25.2, 1.5, 4.5), (38.6, 25.0, 1.5, 4.5), (-35.8, -7.2, 1.5, 4.2),
        (-24.0, -22.8, 1.5, 4.2), (-9.2, -24.2, 1.5, 4.2), (16.8, -24.6, 1.5, 4.2),
        (-22.2, 3.8, 1.6, 3.4), (6.2, -8.4, 1.6, 3.4), (17.6, -2.6, 1.6, 3.6),
    )
    meadow_anchors = (
        (-6.0, 23.0, 1.2, 3.2), (6.0, 23.0, 1.2, 3.2), (-25.0, 21.0, 1.5, 4.0),
        (19.0, 19.0, 1.5, 3.8), (-15.0, 3.0, 1.2, 3.0), (26.0, 2.0, 1.5, 4.0),
    )
    pond_anchors = ((13.2, 7.2, 0.5, 4.6), (-15.5, -2.5, 1.0, 3.0), (-7.2, 5.4, 1.0, 2.8))

    scatter_ring(forest_anchors, (("dtd_fern_cluster", 0.55), ("dtd_azalea_shrub", 0.45)), 68, 1.25, 0.72, 1.02)
    scatter_ring(meadow_anchors, (("dtd_wildflower_tuft", 0.45), ("dtd_spring_rapeseed_patch", 0.35), ("dtd_grass_tuft", 0.20)), 72, 1.15, 0.74, 1.02)
    scatter_ring(pond_anchors, (("dtd_shore_reeds", 1.0),), 26, 1.05, 0.72, 0.96)
    scatter_ring(((13.2, 7.2, 0.5, 3.4),), (("cm_lotus_pad_and_bloom", 1.0),), 10, 1.20, 0.85, 1.10)

    return [
        {"meshSlot": slot, "source": "foliage", "isFoliage": True, "transforms": xf}
        for slot, xf in batches.items()
        if xf
    ]


def build_vector_obstacles(static_actors: Sequence[Dict[str, Any]]) -> List[Dict[str, Any]]:
    obs: List[Dict[str, Any]] = utils.make_playable_border_obstacles(MAPPER)
    bbox_cache: Dict[str, Tuple[List[float], List[float]]] = {}

    def add_obb(oid: str, cx: float, cz: float, rot: float, lx0: float, lx1: float, lz0: float, lz1: float) -> None:
        obs.append(utils.make_world_poly_obs(oid, utils.obb_corners(cx, cz, rot, lx0, lx1, lz0, lz1), MAPPER))

    # Carved NE 3D stair cheek walls + craggy flank walls + ridge edge bumpers + west ridge cliff
    for oid, x0, z0, x1, z1 in (
        ("StairCheek_W", NE_STAIR_CX - 3.65, -15.0, NE_STAIR_CX - NE_STAIR_HALF_W, -1.6),
        ("StairCheek_E", NE_STAIR_CX + NE_STAIR_HALF_W, -15.0, NE_STAIR_CX + 3.65, -1.6),
        ("FlankShoulder_W", 21.5, -14.5, NE_STAIR_CX - NE_STAIR_HALF_W, -3.2),
        ("FlankShoulder_E", NE_STAIR_CX + NE_STAIR_HALF_W, -14.5, 41.2, -3.2),
        ("RidgeEdge_S_W", 21.5, -16.0, NE_STAIR_CX - NE_STAIR_HALF_W, -12.5),
        ("RidgeEdge_S_E", NE_STAIR_CX + NE_STAIR_HALF_W, -16.0, 41.2, -12.5),
        ("RidgeCliff_W", 18.8, -27.5, 23.95, -12.45),
    ):
        obs.append(utils.make_world_poly_obs(oid, ((x0, z0), (x1, z0), (x1, z1), (x0, z1)), MAPPER))

    # Block submerged jade stream & pond channels cleanly using perpendicular channel normals
    def add_stream_arm(oid: str, a: Tuple[float, float, float, float], b: Tuple[float, float, float, float]) -> None:
        ax, az, ahw, _ = a
        bx, bz, bhw, _ = b
        dx, dz = bx - ax, bz - az
        seg_l = max(1e-6, math.hypot(dx, dz))
        nx, nz = -dz / seg_l, dx / seg_l
        r0 = max(0.8, ahw - 0.08)
        r1 = max(0.8, bhw - 0.08)
        obs.append(utils.make_world_poly_obs(
            oid,
            (
                (ax - nx * r0, az - nz * r0),
                (bx - nx * r1, bz - nz * r1),
                (bx + nx * r1, bz + nz * r1),
                (ax + nx * r0, az + nz * r0),
            ),
            MAPPER,
        ))

    obs.append(utils.make_world_poly_obs(
        "Pond_NW_Waterfall",
        tuple((-24.0 + math.cos(i * math.tau / 8.0) * 2.45, -10.0 + math.sin(i * math.tau / 8.0) * 2.45) for i in range(8)),
        MAPPER,
    ))
    for idx, (pa, pb) in enumerate((
        (STREAM_POLY[0], STREAM_POLY[1]),
        (STREAM_POLY[1], STREAM_POLY[2]),
        (STREAM_POLY[2], (-1.45, 6.8, 1.95, 1.0)),
    )):
        add_stream_arm(f"StreamArm_W_{idx}", pa, pb)
    for idx, (pa, pb) in enumerate((
        ((1.45, 6.8, 2.00, 1.0), STREAM_POLY[4]),
        (STREAM_POLY[4], STREAM_POLY[5]),
        (STREAM_POLY[5], STREAM_POLY[6]),
        (STREAM_POLY[6], STREAM_POLY[7]),
        (STREAM_POLY[7], STREAM_POLY[8]),
    )):
        if idx == 1:
            obs.append(utils.make_world_poly_obs("Pond_SE_Herbal", ((9.0, 3.6), (16.8, 3.6), (17.2, 10.8), (8.8, 10.8)), MAPPER))
        else:
            add_stream_arm(f"StreamArm_E_{idx}", pa, pb)

    # Central N-S Bridge side rails keep player cleanly centered on flat wooden plank deck
    obs.append(utils.make_world_poly_obs("BridgeRail_W", ((-2.10, BRIDGE_WZ - 4.15), (-BRIDGE_DECK_HALF_X, BRIDGE_WZ - 4.15), (-BRIDGE_DECK_HALF_X, BRIDGE_WZ + 4.15), (-2.10, BRIDGE_WZ + 4.15)), MAPPER))
    obs.append(utils.make_world_poly_obs("BridgeRail_E", ((BRIDGE_DECK_HALF_X, BRIDGE_WZ - 4.15), (2.10, BRIDGE_WZ - 4.15), (2.10, BRIDGE_WZ + 4.15), (BRIDGE_DECK_HALF_X, BRIDGE_WZ + 4.15)), MAPPER))

    # Static actor OBBs
    for act in static_actors:
        slot = act["meshSlot"]
        aid = act["id"]
        if slot in ("cl_stone_bridge", "cm_flat_plank_bridge"):
            continue
        cx, _, cz = act["pos"]
        sx, _, sz = act["scale"]
        rot = math.degrees(2.0 * math.atan2(act["quat"][1], act["quat"][3]))
        if slot not in bbox_cache:
            glb = utils.MESH_DIR / f"{slot}.glb"
            bbox_cache[slot] = utils.read_glb_world_bbox(glb, max_y=2.0) or utils.read_glb_bbox(glb)
        mn, mx = bbox_cache[slot]
        if slot.startswith(("cm_foliage_", "dtd_tree_")):
            add_obb(aid, cx, cz, rot, -0.45, 0.45, -0.45, 0.45)
        elif slot == "tp_village_shed":
            add_obb(aid, cx, cz, rot, -1.55 * sx, 1.55 * sx, -1.45 * sz, 1.45 * sz)
        elif slot == "tp_waterwheel":
            add_obb(aid, cx, cz, rot, mn[0] * sx, mx[0] * sx, mn[2] * sz, mx[2] * sz)
        else:
            add_obb(aid, cx, cz, rot, mn[0] * sx, mx[0] * sx, mn[2] * sz, mx[2] * sz)
    return obs


def compile_zone_non_blender() -> None:
    zone_dir = utils.ORIGINAL_ZONES_ROOT / SLUG
    maps_dir = utils.MAPS_ROOT / SLUG

    static_actors, point_lights, fx_billboards, hearth_zones = build_static_actors()
    batches = build_instanced_batches(20260401, static_actors)
    all_slots = [a["meshSlot"] for a in static_actors] + [b["meshSlot"] for b in batches]
    meshes_meta = utils.build_reusable_mesh_catalog(all_slots)
    if "dtd_waterfall_cascade" in meshes_meta:
        meshes_meta["dtd_waterfall_cascade"] = {
            "glb": "meshes/dtd_waterfall_cascade.glb",
            "category": "water",
            "isWaterfall": True,
            "isFoliage": False,
            "windSway": 0.0,
        }
    if len(meshes_meta) < 25:
        raise RuntimeError(f"{SLUG}: expected >= 25 mesh slots, got {len(meshes_meta)}")

    water_planes = [
        {"id": "Water_Stream_West", "center": [-12.0, WATER_SURFACE_Y, 1.5], "size": [30.0, 26.0], "waterY": WATER_SURFACE_Y, "useDepthMap": True},
        {"id": "Water_Pond_SE", "center": [12.5, WATER_SURFACE_Y, 12.0], "size": [26.0, 28.0], "waterY": WATER_SURFACE_Y, "useDepthMap": True},
    ]

    anchors_npcs = [
        {"id": n["npcId"], "role": n["role"], "pos": [n["wx"], round(sample_height(n["wx"], n["wz"]), 3), n["wz"]]}
        for n in NPC_SPECS
    ]
    anchors_gather = [
        {"id": gid, "element": elem, "pos": [wx, round(sample_height(wx, wz), 3), wz]}
        for gid, elem, wx, wz in GATHER_SPECS
    ]
    p_south_y = round(sample_height(PORTAL_SOUTH_WX, PORTAL_SOUTH_WZ), 3)
    bandit_cx, bandit_cz = BANDIT_CAMPS["tinh_anh_ridge"]["pos"]

    scene_payload = {
        "schemaVersion": "1.0.0-ws3d-wutong-proto",
        "sourceMap": "Original/thanh_phong_thon/Gate4_StarterVillage94x68_JiangnanValley",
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
            "albedoTexture": "textures/dtd_meadow_grass.png",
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
            "npcs": anchors_npcs,
            "portals": [
                {"targetZoneId": "town_gia_hung", "label": "Gia Hung Tran", "pos": [PORTAL_SOUTH_WX, p_south_y, PORTAL_SOUTH_WZ]},
            ],
            "gatherNodes": anchors_gather,
            "banditZone": {
                "center": [bandit_cx, 3.6, bandit_cz],
                "radiusM": 8.5,
                "gatePos": [NE_STAIR_CX, 0.0, -1.5],
            },
        },
    }
    (zone_dir / "scene.json").write_text(json.dumps(scene_payload, indent=2) + "\n", encoding="utf-8")

    utils.write_zone_splat_png(zone_dir / "splat.png", WORLD_MIN_X, WORLD_MAX_X, WORLD_MIN_Z, WORLD_MAX_Z, sample_splat_rgba)

    obstacles = build_vector_obstacles(static_actors)
    hf_stats = utils.build_heightfield_and_audit(
        zone_dir / "heightfield.json",
        MAPPER,
        sample_height,
        obstacles,
        extra_blocked_fn=is_steep_cliff_blocked,
    )

    px0, py0 = MAPPER.w2cx(MAPPER.playable_min_x), MAPPER.w2cy(MAPPER.playable_min_z)
    px1, py1 = MAPPER.w2cx(MAPPER.playable_max_x), MAPPER.w2cy(MAPPER.playable_max_z)
    walk_surfaces = [{
        "id": "thanh_phong_walkable_surface",
        "points": [{"x": round(px0, 2), "y": round(py0, 2)}, {"x": round(px1, 2), "y": round(py0, 2)}, {"x": round(px1, 2), "y": round(py1, 2)}, {"x": round(px0, 2), "y": round(py1, 2)}],
        "provenance": "walkSurface",
    }]
    bundle = utils.compile_mcs_bundle(
        utils.DATA_MAPS_ROOT / f"{SLUG}.bundle.json",
        SLUG,
        MAPPER,
        walk_surfaces,
        obstacles,
        f"2026.12.ws3d-stage5.{SLUG}",
    )
    utils.audit_heightfield_bundle_parity(zone_dir / "heightfield.json", utils.DATA_MAPS_ROOT / f"{SLUG}.bundle.json", MAPPER)

    targets: List[Tuple[str, float, float]] = [
        ("portal_south_gia_hung", PORTAL_SOUTH_WX, PORTAL_SOUTH_WZ),
        ("bridge_mid", BRIDGE_WX, BRIDGE_WZ),
        ("relay_station", DICH_TRAM_RELAY_WX, DICH_TRAM_RELAY_WZ),
        ("moc_nhan", MOC_NHAN_POS[0], MOC_NHAN_POS[1]),
        ("m10_clear", M10_CLEAR_WX, M10_CLEAR_WZ),
        ("m10_occluded", M10_OCCLUDED_WX, M10_OCCLUDED_WZ),
        ("rq_com_05", ENCOUNTER_RQ_COM_05[0], ENCOUNTER_RQ_COM_05[1]),
        ("stair_foot", NE_STAIR_CX, -1.5),
        ("stair_mid", NE_STAIR_CX, -6.5),
        ("stair_top", NE_STAIR_CX, -15.5),
    ]
    for n in NPC_SPECS:
        targets.append((n["npcId"], n["wx"], n["wz"]))
    for gid, _, gwx, gwz in GATHER_SPECS:
        targets.append((gid, gwx, gwz))
    for cname, cdata in BANDIT_CAMPS.items():
        targets.append((cname, cdata["pos"][0], cdata["pos"][1]))
        for pi, pt in enumerate(cdata["patrol"]):
            targets.append((f"{cname}_p{pi}", pt[0], pt[1]))

    astar = utils.verify_bundle_astar_routes(bundle, MAPPER, targets)

    half_w, half_d = WORLD_W * 0.5, WORLD_D * 0.5
    s3d_elev = [
        {"id": "flat_village", "minX": 0, "maxX": WORLD_W, "minZ": 0, "maxZ": WORLD_D, "elevationM": 0.0, "surface": "grass", "walkable": True},
        {"id": "ne_ridge_3m6", "minX": round(NE_STAIR_CX - NE_SUMMIT_HALF_W + half_w, 2), "maxX": round(NE_STAIR_CX + NE_SUMMIT_HALF_W + half_w, 2), "minZ": round(-26.5 + half_d, 2), "maxZ": round(-15.0 + half_d, 2), "elevationM": 3.6, "surface": "dirt", "walkable": True},
    ]
    s3d_patches = [
        {"id": "well_plaza", "minX": round(-4.5 + half_w, 2), "maxX": round(4.5 + half_w, 2), "minZ": round(-6.5 + half_d, 2), "maxZ": round(2.4 + half_d, 2), "surface": "dirt"},
        {"id": "martial_court", "minX": round(-12.5 + half_w, 2), "maxX": round(3.0 + half_w, 2), "minZ": round(11.4 + half_d, 2), "maxZ": round(17.6 + half_d, 2), "surface": "dirt"},
    ]
    s3d_stairs = [
        {"id": "ne_bandit_stair", "wx": round(NE_STAIR_CX + half_w, 2), "wz": round(-8.25 + half_d, 2), "widthM": 4.2, "lengthM": 13.5, "fromY": 0.0, "toY": 3.6, "ascentDir": "north"},
    ]
    biome = {
        "climate": "jiangnan",
        "weatherDefault": "clear",
        "windStrength": 0.42,
        "windAngleRad": 0.32,
        "dayNightBias": "balanced",
        "skyTintDay": "#cfe4f2",
        "skyTintDusk": "#d9825b",
        "skyTintNight": "#162138",
        "waterKind": "stream",
        "waterTintShallow": "#84ddd2",
        "waterTintDeep": "#0d506b",
        "wildlife": [{"kind": "bird", "count": 3}, {"kind": "butterfly", "count": 4}, {"kind": "fireflies", "count": 4}, {"kind": "chicken", "count": 3}],
    }
    utils.write_scene3d_json(
        maps_dir / "scene3d.json",
        ZONE_ID,
        SLUG,
        "jiangnan_starter",
        WORLD_W,
        WORLD_D,
        biome,
        s3d_elev,
        s3d_patches,
        s3d_stairs,
        static_actors,
        meshes_meta,
        [],
        [],
        point_lights,
    )

    portals_ts = [{
        "id": "portal_thanh_phong_to_gia_hung",
        "zoneId": ZONE_ID,
        "x": MAPPER.w2core(PORTAL_SOUTH_WX, PORTAL_SOUTH_WZ)[0],
        "y": MAPPER.w2core(PORTAL_SOUTH_WX, PORTAL_SOUTH_WZ)[1],
        "radius": 96,
        "label": "portals.thanh_phong_to_gia_hung",
        "targetZoneId": "town_gia_hung",
        "targetSpawn": {"x": 211, "y": 1201},
        "arrowDirection": "south",
        "portalVisualStyle": "pathway",
    }]
    relays_ts = [{
        "id": "relay_thanh_phong_nam_mon",
        "label": "relay.stations.thanh_phong_nam_mon",
        "position": {"x": MAPPER.w2core(DICH_TRAM_RELAY_WX, DICH_TRAM_RELAY_WZ)[0], "y": MAPPER.w2core(DICH_TRAM_RELAY_WX, DICH_TRAM_RELAY_WZ)[1]},
    }]
    npcs_ts = []
    for n in NPC_SPECS:
        item: Dict[str, Any] = {
            "npcId": n["npcId"],
            "nameKey": n["nameKey"],
            "role": n["role"],
            "position": {"x": MAPPER.w2core(n["wx"], n["wz"])[0], "y": MAPPER.w2core(n["wx"], n["wz"])[1]},
            "interactRadiusPx": n["radius"],
            "dialogKey": n["dialogKey"],
        }
        if "professionElement" in n:
            item["professionElement"] = n["professionElement"]
        npcs_ts.append(item)

    utils.write_zone_manifest_ts(
        utils.DATA_MAPS_ROOT / "starterZoneManifest.ts",
        f"Static M1 Thanh Phong Thon zone manifest ({int(WORLD_W)}x{int(WORLD_D)}m -> {ZONE_W_PX}x{ZONE_H_PX}px @ 46.0x28.52 px/m).",
        f"{SLUG}.bundle.json",
        "STARTER_ZONE_ID",
        ZONE_ID,
        "adaptedStarterBundle",
        "STARTER_ZONE_DEF",
        "STARTER_ZONE_GROUND_MANIFEST",
        "Thanh Phong Thon",
        "Hau Thien Khoi Diem",
        "Rural Jiangnan mountain village with emerald stream, stone bridge, waterwheel, crop beds, and NE Luc Lam bandit ridge.",
        True,
        0,
        (0, 0),
        "town",
        portals_ts,
        relays_ts,
        npcs_ts,
        default_unlocked=True,
        tax_punish_exempt=False,
        extra_lines=["export const STARTER_TO_GIA_HUNG_PORTAL = STARTER_ZONE_DEF.portals[0]!"],
    )

    # Print exact pixel coordinate summary for downstream TypeScript updates (Step 5 & 6)
    coord_summary = {
        "safeSpawn": MAPPER.w2core(SPAWN_WX, SPAWN_WZ),
        "portalSouth": MAPPER.w2core(PORTAL_SOUTH_WX, PORTAL_SOUTH_WZ),
        "relay": MAPPER.w2core(DICH_TRAM_RELAY_WX, DICH_TRAM_RELAY_WZ),
        "safeRectMin": MAPPER.w2core(-27.5, -11.5),
        "safeRectMax": MAPPER.w2core(18.2, 27.0),
        "mocNhan": MAPPER.w2core(*MOC_NHAN_POS),
        "gatherNodes": {gid: MAPPER.w2core(gwx, gwz) for gid, _, gwx, gwz in GATHER_SPECS},
        "rqCom05": MAPPER.w2core(*ENCOUNTER_RQ_COM_05),
        "m10Clear": MAPPER.w2core(M10_CLEAR_WX, M10_CLEAR_WZ),
        "m10Occluded": MAPPER.w2core(M10_OCCLUDED_WX, M10_OCCLUDED_WZ),
        "banditCamps": {k: {"pos": MAPPER.w2core(*v["pos"]), "patrol": [MAPPER.w2core(*pt) for pt in v["patrol"]]} for k, v in BANDIT_CAMPS.items()},
        "stairApproach": MAPPER.w2core(NE_STAIR_CX, 2.0),
        "stairTop": MAPPER.w2core(NE_STAIR_CX, -15.5),
    }
    print(f"{SLUG} OK: meshes={len(meshes_meta)}, actors={len(static_actors)}, fx={len(fx_billboards)}, hearths={len(hearth_zones)}, hf={hf_stats}, astar={astar}")
    print("COORDS_JSON:", json.dumps(coord_summary))


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    if "--blender-only" in argv:
        build_landscape_glb_in_blender()
    elif "--skip-blender" in argv:
        compile_zone_non_blender()
    else:
        utils.run_blender_script(Path(__file__), ("--blender-only",))
        compile_zone_non_blender()
