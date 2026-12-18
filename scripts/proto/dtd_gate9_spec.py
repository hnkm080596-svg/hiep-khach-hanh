# -*- coding: utf-8 -*-
"""
Gate 9 Canonical Layout & Two-Tier Flat Height Spec for Du Tien Dao (120m x 96m).

Design principles:
  - Preserves 120x96m world bounds, 4416x2736 core space, safeSpawn (1.5, 4.0),
    and SW Boat Dock { x: 757, y: 1787 }.
  - Two dead-flat horizontal tiers stepping UP toward North (-Z):
      * Lower Tier (Y = 2.0m): West half and East half separated by a narrow N-S
        sea-level rocky waterfall cleft (Y = 0.0m) open to the South sea.
      * Upper Homestead Tier (Y = 3.8m): North terrace backed by a 10-14m
        stratified limestone mountain backdrop + waterfall cascade into the cleft.
  - Squared 90-degree vertical cliff/bank walls along outer perimeter & cleft banks.
  - Natural earthen ramps (3.1m wide, 2.0m -> 3.8m) connect Lower -> Upper cleanly.
  - Zero inner ponds, zero winding brooks, zero arched bridges, zero stone stairs.
  - One flat wooden plank crossing (dtd_plank_crossing, >= 3.2m wide, Y = 2.08m)
    centered on the E-W travel corridor.
  - Only ONE single rural house (dtd_rural_cottage) on the Upper homestead plateau;
    all 15 islandSpots use 100% open-air rustic props.

Coordinate system (Game / Three.js RH):
  +X = East, -Z = North (Mountain Backdrop), +Z = South (Sea/Camera), +Y = Up.
Blender Z-up conversion:
  (wx, wy, wz) -> (wx, -wz, wy)
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Sequence, Tuple

# ==============================================================================
# WORLD & CORE BOUNDS (120m x 96m island, 4416x2736 core projection)
# ==============================================================================
MIN_X = -60.0
MAX_X = 60.0
MIN_Z = -48.0
MAX_Z = 48.0
WORLD_W = MAX_X - MIN_X  # 120.0
WORLD_D = MAX_Z - MIN_Z  # 96.0

PLAYABLE_BOUNDS = {
    "minX": -48.0,
    "maxX": 51.0,
    "minZ": -36.0,
    "maxZ": 38.0,
}

ZONE_WIDTH_PX = 4416
ZONE_HEIGHT_PX = 2736
SAFE_SPAWN_X = 2208
SAFE_SPAWN_Y = 1368
PLAYABLE_CORE_MARGIN_PX = 64.0
WORLD_25D_GROUND_Y_RATIO = 0.62
REQUESTED_PX_PER_METER = 46.0

SPAWN_WX = 1.5
SPAWN_WZ = 4.0

# Canonical Gate 9 elevations (meters)
Y_SEA = 0.0
Y_LOWER_TIER = 2.0
Y_UPPER_TIER = 3.8
Y_PLANK_DECK = 2.06
Y_DOCK_DECK = 1.045

# Hero body collision inflation radius (meters) baked into continuous vector polygons
R_BODY_M = 0.30
COAST_PLATEAU_LIP_M = 0.32  # coast_margin = 0.62m cleanly up to the 90-deg cliff lip

# Cleft, plank crossing, fishing ledge, upper tier, and earthen ramps geometry
CLEFT_X = -6.5
CLEFT_NORTH_Z = -19.5
CLEFT_SOUTH_MOUTH_Z = 24.5

PLANK_WX = -6.5
PLANK_WZ = 8.0
PLANK_HALF_SPAN_M = 3.15
PLANK_HALF_WIDTH_M = 1.65  # 3.30m walkable width (>= 3.2m)

FISHING_LEDGE_SPEC: Tuple[str, float, float, float, float, float, float] = (
    # (id, wx, wy_base, wz, min_x, max_x, min_z, max_z, cast_tip_wx, cast_tip_wz) handled below
    "FishingLedge_WestBank",
    -8.75,
    2.00,
    20.5,
    1.05,  # half length X
    0.95,  # half width Z
    2.06,  # deck surface Y
)

UPPER_MIN_X = -3.0
UPPER_MAX_X = 27.0
UPPER_MIN_Z = -22.2
UPPER_MAX_Z = -6.5

# (id, wx, wz_south, wz_north, half_w) — smooth natural earthen ramps (2.0m -> 3.8m)
CANONICAL_RAMPS: Tuple[Tuple[str, float, float, float, float], ...] = (
    ("EarthenRamp_Main", 2.0, -4.25, -8.25, 1.55),
    ("EarthenRamp_East", 18.0, -4.25, -8.25, 1.55),
)

SW_BOAT_DOCK_SPEC: Tuple[float, float, float, float] = (-34.2, -0.05, 21.0, -32.0)
SW_SAMPAN_SPEC: Tuple[float, float, float, float] = (-40.8, -0.04, 25.5, -28.0)


def compute_coord_scale() -> Tuple[float, float]:
    """Exact mirror of createProtoCoordMapper in ws3dProtoSchema.ts."""
    avail_left = max(64.0, SAFE_SPAWN_X - PLAYABLE_CORE_MARGIN_PX)
    avail_right = max(64.0, ZONE_WIDTH_PX - PLAYABLE_CORE_MARGIN_PX - SAFE_SPAWN_X)
    avail_up = max(64.0, SAFE_SPAWN_Y - PLAYABLE_CORE_MARGIN_PX)
    avail_down = max(64.0, ZONE_HEIGHT_PX - PLAYABLE_CORE_MARGIN_PX - SAFE_SPAWN_Y)

    span_left = max(1.0, SPAWN_WX - PLAYABLE_BOUNDS["minX"])
    span_right = max(1.0, PLAYABLE_BOUNDS["maxX"] - SPAWN_WX)
    span_up = max(1.0, SPAWN_WZ - PLAYABLE_BOUNDS["minZ"])
    span_down = max(1.0, PLAYABLE_BOUNDS["maxZ"] - SPAWN_WZ)

    max_fit_x = min(
        avail_left / span_left,
        avail_right / span_right,
        avail_up / (span_up * WORLD_25D_GROUND_Y_RATIO),
        avail_down / (span_down * WORLD_25D_GROUND_Y_RATIO),
    )
    px_x = max(4.0, min(REQUESTED_PX_PER_METER, max_fit_x))
    return px_x, px_x * WORLD_25D_GROUND_Y_RATIO


def world_to_core_xy(wx: float, wz: float) -> Tuple[int, int]:
    px_x, px_z = compute_coord_scale()
    return (
        int(round(SAFE_SPAWN_X + (wx - SPAWN_WX) * px_x)),
        int(round(SAFE_SPAWN_Y + (wz - SPAWN_WZ) * px_z)),
    )


# ==============================================================================
# SMOOTH MATH PRIMITIVES
# ==============================================================================
def clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else (hi if v > hi else v)


def smoothstep(e0: float, e1: float, x: float) -> float:
    if abs(e1 - e0) < 1e-9:
        return 0.0 if x < e0 else 1.0
    t = clamp((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def dist_to_segment(x: float, z: float, x1: float, z1: float, x2: float, z2: float) -> float:
    dx, dz = x2 - x1, z2 - z1
    l2 = dx * dx + dz * dz
    if l2 < 1e-12:
        return math.hypot(x - x1, z - z1)
    t = clamp(((x - x1) * dx + (z - z1) * dz) / l2, 0.0, 1.0)
    return math.hypot(x - (x1 + t * dx), z - (z1 + t * dz))


def dist_to_polyline(x: float, z: float, pts: Sequence[Tuple[float, float]]) -> float:
    best = 1e9
    for i in range(len(pts) - 1):
        d = dist_to_segment(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1])
        if d < best:
            best = d
    return best


def box_sdf(x: float, z: float, x0: float, x1: float, z0: float, z1: float) -> float:
    """Signed distance to axis-aligned box (negative inside, positive outside)."""
    cx = 0.5 * (x0 + x1)
    cz = 0.5 * (z0 + z1)
    hx = 0.5 * (x1 - x0)
    hz = 0.5 * (z1 - z0)
    dx = abs(x - cx) - hx
    dz = abs(z - cz) - hz
    return math.hypot(max(dx, 0.0), max(dz, 0.0)) + min(max(dx, dz), 0.0)


# ==============================================================================
# ISLAND COASTLINE & N-S SEA-LEVEL WATERFALL CLEFT (ZERO INNER PONDS)
# ==============================================================================
def outer_coast_sdf(wx: float, wz: float) -> float:
    """
    Signed distance inside the outer 120x96m island perimeter.
    Positive = inland, 0 = sea shoreline, negative = open ocean.
    """
    cx, cz = 1.0, 0.5
    dx, dz = wx - cx, wz - cz
    ang = math.atan2(dz, dx)

    r_mod = (
        1.0
        + 0.045 * math.cos(2.0 * ang - 0.30)
        + 0.032 * math.sin(3.0 * ang + 0.55)
        + 0.020 * math.cos(5.0 * ang - 0.85)
    )
    rx = 48.0 * r_mod
    rz = 35.8 * r_mod
    norm_r = math.hypot(dx / rx, dz / rz)
    avg_r = math.hypot(rx * math.cos(ang), rz * math.sin(ang))
    d_in = (1.0 - norm_r) * avg_r

    # Sheltered SW boat cove + focused pier slip so shoreline wraps around dlx ~ +2.3
    d_boat_cove = math.hypot((wx + 37.0) / 8.5, (wz - 23.5) / 6.8)
    d_in -= 8.8 * math.exp(-d_boat_cove * d_boat_cove * 1.4)
    dlx, dlz = world_to_dock_local(wx, wz)
    if dlx < 6.0 and abs(dlz) < 7.0:
        u_x = math.exp(-((max(0.0, dlx - 1.25)) / 1.75) ** 2) * smoothstep(-7.5, -2.5, dlx)
        u_z = math.exp(-((dlz / 2.35) ** 2))
        d_in -= 6.4 * u_x * u_z

    # Gentle south fishing cove
    d_fish_cove = math.hypot((wx + 15.5) / 5.5, (wz - 29.8) / 4.8)
    d_in -= 4.2 * math.exp(-d_fish_cove * d_fish_cove * 1.5)

    # Wide open south sea mouth at the waterfall cleft exit
    d_mouth = math.hypot((wx - CLEFT_X) / 5.2, (wz - 31.5) / 5.2)
    d_in -= 7.2 * math.exp(-d_mouth * d_mouth * 1.35)

    return d_in


def cleft_half_width(wz: float) -> float:
    """Half-width of the sea-level rocky waterfall cleft as a function of Z."""
    base = 1.78
    # Slightly wider plunge pool near north waterfall cascade
    pool_extra = 0.72 * math.exp(-(((wz + 17.5) / 3.0) ** 2))
    # Subtle natural rock wobble outside the plank bridge corridor
    plank_calm = smoothstep(2.2, 4.2, abs(wz - PLANK_WZ))
    wobble = plank_calm * (0.14 * math.sin(wz * 0.42 + 0.4) + 0.08 * math.cos(wz * 0.85))
    # Flare gently into the open south sea mouth
    mouth_flare = 2.6 * smoothstep(21.5, 31.0, wz)
    return base + pool_extra + wobble + mouth_flare


def cleft_sdf(wx: float, wz: float) -> float:
    """
    Signed distance outside the N-S sea-level waterfall cleft.
    Negative = inside sea-level cleft water, 0 = cleft waterline, positive = land.
    """
    hw = cleft_half_width(wz)
    # Capsule / rounded north head around CLEFT_NORTH_Z = -19.5, extending open to South (+Z)
    dz_north = max(0.0, CLEFT_NORTH_Z - wz)
    dist_center = math.hypot(wx - CLEFT_X, dz_north)
    return dist_center - hw


def coast_sdf(wx: float, wz: float) -> float:
    """
    Combined island SDF (outer perimeter intersected with open-south waterfall cleft).
    Positive = dry land, 0 = sea shoreline, negative = open sea / sea-level cleft.
    """
    return min(outer_coast_sdf(wx, wz), cleft_sdf(wx, wz))


def water_sdf(wx: float, wz: float) -> float:
    """Compatibility helper: only surrounding sea & open waterfall cleft are water (0 inner ponds)."""
    return coast_sdf(wx, wz)


def get_island_shoreline_loop(outer_steps: int = 128, cleft_steps: int = 44) -> List[Tuple[float, float]]:
    """
    Closed shoreline polyline (wx, wz) tracing the outer coast and entering cleanly
    up the West bank of the N-S waterfall cleft, around the plunge pool, and back
    down the East bank so Island_SeaFoamRing hugs both coast and cleft seamlessly.
    """
    cx, cz = 1.0, 0.5

    def _find_mouth_z(side: float) -> float:
        lo, hi = 18.0, 34.0
        for _ in range(22):
            mid = 0.5 * (lo + hi)
            wx = CLEFT_X + side * cleft_half_width(mid)
            if outer_coast_sdf(wx, mid) > 0.0:
                lo = mid
            else:
                hi = mid
        return 0.5 * (lo + hi)

    z_west_mouth = _find_mouth_z(-1.0)
    z_east_mouth = _find_mouth_z(1.0)
    p_west_mouth = (CLEFT_X - cleft_half_width(z_west_mouth), z_west_mouth)
    p_east_mouth = (CLEFT_X + cleft_half_width(z_east_mouth), z_east_mouth)

    ang_west = math.atan2(p_west_mouth[1] - cz, p_west_mouth[0] - cx)
    ang_east = math.atan2(p_east_mouth[1] - cz, p_east_mouth[0] - cx)
    # Sweep clockwise from ang_east -> 0 -> -pi -> ang_west (negative angular direction)
    if ang_west <= ang_east:
        ang_west += 2.0 * math.pi
    sweep_span = 2.0 * math.pi - (ang_west - ang_east)

    def _ray_outer(ang: float) -> Tuple[float, float]:
        ca, sa = math.cos(ang), math.sin(ang)
        lo, hi = 18.0, 62.0
        for _ in range(20):
            mid = 0.5 * (lo + hi)
            if outer_coast_sdf(cx + ca * mid, cz + sa * mid) > 0.0:
                lo = mid
            else:
                hi = mid
        r = 0.5 * (lo + hi)
        return (cx + ca * r, cz + sa * r)

    pts: List[Tuple[float, float]] = []
    for i in range(outer_steps + 1):
        ang = ang_east - sweep_span * (i / float(outer_steps))
        pts.append(_ray_outer(ang))

    # Enter cleft up West shoreline (from West mouth up to North plunge pool)
    for i in range(1, cleft_steps + 1):
        wz = z_west_mouth + (CLEFT_NORTH_Z - z_west_mouth) * (i / float(cleft_steps))
        pts.append((CLEFT_X - cleft_half_width(wz), wz))

    # Semicircle around North waterfall plunge pool head
    head_hw = cleft_half_width(CLEFT_NORTH_Z)
    for i in range(1, 12):
        ang = math.pi - math.pi * (i / 12.0)
        pts.append((CLEFT_X + math.cos(ang) * head_hw, CLEFT_NORTH_Z - math.sin(ang) * head_hw))

    # Exit cleft down East shoreline back to East mouth
    for i in range(cleft_steps):
        wz = CLEFT_NORTH_Z + (z_east_mouth - CLEFT_NORTH_Z) * (i / float(cleft_steps))
        pts.append((CLEFT_X + cleft_half_width(wz), wz))

    return pts


# ==============================================================================
# SINGLE HOUSE, PLANK CROSSING, STAIRS, CLIFFS & 17 LANDMARKS
# ==============================================================================
HERMITAGE_HOUSES: Tuple[Dict[str, Any], ...] = (
    {
        "id": "RuralCottage_Homestead",
        "meshSlot": "dtd_rural_cottage",
        "wx": 6.5,
        "wz": -15.5,
        "rot_deg": 0.0,
        "scale": (1.0, 1.0, 1.0),
        "pad_rx": 4.8,
        "pad_rz": 3.6,
        # Blocked behind front porch; south yard & porch entrance stay walkable.
        "solid_core": (2.8, 10.2, -18.2, -13.3),
    },
)

ANVIL_FORGE_POS = (11.4, 6.8)
ANVIL_FORGE_ROT_DEG = -18.0
ANVIL_SOLID_CORE = ("LoRen_OpenForge", 10.9, 11.9, 6.3, 7.3)
ANVIL_HEARTH_RADIUS_M = 3.8

PLANK_CROSSING_SPEC: Tuple[str, float, float, float, float, float] = (
    "PlankCrossing_Main",
    PLANK_WX,
    PLANK_WZ,
    1.12,  # scale X (6.27m span anchored deeply into both flat banks)
    1.06,  # scale Z (3.39m walkable width)
    1.00,  # scale Y
)

HERB_PLOTS: Tuple[Dict[str, Any], ...] = tuple(
    {
        "id": f"plot_{row * 3 + col + 1}",
        "wx": 21.9 + (col - 1) * 3.1,
        "wz": 3.3 + (row - 0.5) * 2.5,
        "w": 2.45,
        "d": 1.95,
    }
    for row in range(2)
    for col in range(3)
)

KHINH_CONG_POSTS: Tuple[Tuple[float, float, float], ...] = (
    (16.8, 18.8, 0.72),
    (18.1, 19.6, 0.88),
    (19.5, 20.1, 1.04),
    (21.0, 20.2, 1.18),
    (22.4, 19.8, 1.10),
    (23.7, 19.1, 0.94),
    (24.9, 18.2, 0.78),
)

CANONICAL_LANDMARKS: Tuple[Dict[str, Any], ...] = (
    {"id": "boatDock", "kind": "boat_dock", "wx": -32.0, "wz": 19.6},
    {"id": "relay_tieu_vien_gia_vien", "kind": "relay", "wx": -25.8, "wz": 17.0},
    {"id": "drill_nganh_cong", "kind": "duong_thanh", "wx": 7.35, "wz": 1.90},
    {"id": "drill_noi_cong_rest", "kind": "duong_thanh", "wx": 3.5, "wz": 13.5},
    {"id": "art_cau_ca", "kind": "luc_nghe", "wx": -8.65, "wz": 20.5},
    {"id": "art_trong_duoc", "kind": "luc_nghe", "wx": 21.7, "wz": 6.5},
    {"id": "drill_doc_sach", "kind": "duong_thanh", "wx": 3.8, "wz": -10.0},
    {"id": "drill_dien_vo", "kind": "duong_thanh", "wx": SPAWN_WX, "wz": SPAWN_WZ},
    {"id": "art_cam_nghe", "kind": "luc_nghe", "wx": -11.85, "wz": 8.0},
    {"id": "art_ky_nghe", "kind": "luc_nghe", "wx": -16.15, "wz": 11.8},
    {"id": "drill_khinh_cong", "kind": "duong_thanh", "wx": 14.5, "wz": 16.5},
    {"id": "art_khai_khoang", "kind": "luc_nghe", "wx": 24.2, "wz": -2.6},
    {"id": "art_y_thuat", "kind": "luc_nghe", "wx": -0.2, "wz": -11.5},
    {"id": "art_doc_thuat", "kind": "luc_nghe", "wx": 11.5, "wz": -11.5},
    {"id": "art_tuu_nghe", "kind": "luc_nghe", "wx": 16.8, "wz": -11.2},
    {"id": "drill_nhan_nhi_cong", "kind": "duong_thanh", "wx": 22.2, "wz": -11.2},
    {"id": "art_cong_tuong", "kind": "luc_nghe", "wx": 9.5, "wz": 6.8},
)

# Clean crisp dirt footpaths connecting dock/relay/plank/ramps/cottage/15 spots
MEADOW_FOOTPATHS: Tuple[Tuple[Tuple[float, float], ...], ...] = (
    ((-32.0, 19.6), (-25.8, 17.0), (-20.0, 14.0), (-16.15, 11.8), (-11.85, 8.0), (-6.5, 8.0), (1.5, 4.0)),
    ((-25.8, 17.0), (-19.2, 19.2), (-13.0, 20.4), (-9.6, 20.5)),
    ((1.5, 4.0), (5.5, 5.4), (9.5, 6.8), (15.8, 6.6), (21.7, 6.5)),
    ((1.5, 4.0), (9.2, 1.8), (17.0, -0.5), (24.2, -2.6)),
    ((1.5, 4.0), (4.5, 2.95), (7.35, 1.90)),
    ((1.5, 4.0), (2.5, 8.8), (3.5, 13.5), (9.0, 15.2), (14.5, 16.5)),
    ((1.5, 4.0), (2.0, -1.5), (2.0, -6.5), (2.8, -9.2), (3.8, -10.0), (6.5, -12.4)),
    ((-0.2, -11.5), (3.8, -10.0), (11.5, -11.5), (16.8, -11.2), (22.2, -11.2)),
    ((15.8, 6.6), (15.4, 0.2), (17.2, -3.4), (18.0, -6.5), (17.5, -9.5), (16.8, -11.2)),
)


# ==============================================================================
# TWO-TIER DEAD-FLAT HEIGHTFIELD & CLIFF MASKING
# ==============================================================================
def sample_ramp_height(wx: float, wz: float) -> float | None:
    """Smooth natural earthen ramp connecting Lower (2.0m) -> Upper (3.8m)."""
    for _rid, rx, wz_s, wz_n, hw in CANONICAL_RAMPS:
        if abs(wx - rx) <= hw + 0.08 and (wz_n - 0.15) <= wz <= (wz_s + 0.15):
            u = clamp((wz_s - wz) / (wz_s - wz_n), 0.0, 1.0)
            return Y_LOWER_TIER + (Y_UPPER_TIER - Y_LOWER_TIER) * u
    return None


def sample_plank_deck_y(wx: float, wz: float) -> float | None:
    """Dead-flat walkable height across full [-9.65..-3.35] span of the wooden plank crossing."""
    if abs(wx - PLANK_WX) <= PLANK_HALF_SPAN_M and abs(wz - PLANK_WZ) <= PLANK_HALF_WIDTH_M + 0.10:
        return Y_PLANK_DECK
    return None


def sample_fishing_ledge_deck_y(wx: float, wz: float) -> float | None:
    """Dead-flat walkable wooden fishing ledge extending over West stream bank."""
    _fid, fx, _fy, fz, hx, hz, deck_y = FISHING_LEDGE_SPEC
    if abs(wx - fx) <= hx and abs(wz - fz) <= hz:
        return deck_y
    return None


def is_in_ramp_corridor(wx: float, wz: float, margin_x: float = 0.0) -> bool:
    for _rid, rx, wz_s, wz_n, hw in CANONICAL_RAMPS:
        if abs(wx - rx) <= (hw + margin_x) and (wz_n - 0.35) <= wz <= (wz_s + 0.35):
            return True
    return False


def upper_plateau_weight(wx: float, wz: float) -> float:
    """0.0 on lower tier, 1.0 on dead-flat upper homestead plateau."""
    d_box = box_sdf(wx, wz, UPPER_MIN_X, UPPER_MAX_X, UPPER_MIN_Z, UPPER_MAX_Z)
    return 1.0 - smoothstep(-0.15, 0.95, d_box)


def north_mountain_height(wx: float, wz: float) -> float:
    """10-14m stratified limestone mountain backdrop along the North ridge (z <= -22.5)."""
    ridge_t = smoothstep(-21.8, -28.5, wz)
    if ridge_t <= 0.0:
        return 0.0
    # Slight natural stepped terrace peaks while keeping cleft waterfall chute clear
    macro = 8.4 + 1.8 * math.sin(wx * 0.11 + 0.5) + 0.9 * math.cos(wx * 0.23 - 0.3)
    # Waterfall gorge notch at CLEFT_X so cascade pours smoothly down cliff face
    cleft_notch = 1.0 - 0.22 * math.exp(-(((wx - CLEFT_X) / 4.0) ** 2)) * smoothstep(-25.5, -20.5, wz)
    # Taper down at far E/W coast shoulders
    east_west_taper = smoothstep(44.0, 32.0, abs(wx))
    return ridge_t * macro * cleft_notch * east_west_taper


def world_to_dock_local(wx: float, wz: float) -> Tuple[float, float]:
    dock_cx, _dock_cy, dock_cz, dock_rot_deg = SW_BOAT_DOCK_SPEC
    rad = math.radians(dock_rot_deg)
    cos_a, sin_a = math.cos(rad), math.sin(rad)
    ddx, ddz = wx - dock_cx, wz - dock_cz
    return (ddx * cos_a + ddz * sin_a, -ddx * sin_a + ddz * cos_a)


def sample_plateau_top_height(wx: float, wz: float) -> float:
    """
    Top elevation on dry land right up to the squared 90-degree vertical rim (coast_sdf == 0):
      - Lower Tier: flat 2.00m all the way to vertical edge (smooth ramp ONLY down to SW BoatDock deck)
      - Upper Tier: flat 3.80m connected via two smooth earthen ramps at wx=2.0 and wx=18.0
      - North Mountain Backdrop: 10-14m cliff ridge behind z <= -21.8
    """
    ramp_h = sample_ramp_height(wx, wz)
    if ramp_h is not None and wz > -21.5:
        return ramp_h

    up_w = upper_plateau_weight(wx, wz)
    h = Y_LOWER_TIER + (Y_UPPER_TIER - Y_LOWER_TIER) * up_w
    h += north_mountain_height(wx, wz)

    dlx, dlz = world_to_dock_local(wx, wz)
    if 1.6 <= dlx <= 9.6 and abs(dlz) <= 4.4:
        ramp_t = smoothstep(3.65, 8.6, dlx)
        target_y = 0.92 * (1.0 - ramp_t) + Y_LOWER_TIER * ramp_t
        side_w = 1.0 - smoothstep(1.65, 4.4, abs(dlz))
        end_w = smoothstep(1.6, 2.35, dlx) * (1.0 - smoothstep(7.8, 9.6, dlx))
        w = side_w * end_w
        h = h * (1.0 - w) + target_y * w

    # Keep shore threshold cleanly below actual SW_BoatDock deck Y (-0.05 + 1.045 = 0.995m)
    if 1.6 <= dlx <= 3.70 and abs(dlz) <= 1.55:
        ux = smoothstep(1.6, 2.15, dlx) * (1.0 - smoothstep(3.35, 3.70, dlx))
        uz = 1.0 - smoothstep(1.15, 1.55, abs(dlz))
        uw = ux * uz
        h = h * (1.0 - uw) + min(h, 0.90) * uw

    return h


def sample_seabed_height(wx: float, wz: float) -> float:
    """Continuous submerged seabed outside vertical island & cleft walls (Y = -0.35..-1.45m)."""
    d_c = coast_sdf(wx, wz)
    if d_c >= 0.0:
        return -0.35
    sea_t = smoothstep(0.0, -5.0, d_c)
    return -0.35 - 1.10 * sea_t


def sample_height(wx: float, wz: float) -> float:
    """Canonical height query: top plateau on dry land (d_c >= 0), submerged seabed in water (d_c < 0)."""
    if coast_sdf(wx, wz) >= 0.0:
        return sample_plateau_top_height(wx, wz)
    return sample_seabed_height(wx, wz)


def is_cliff_wall_blocked(wx: float, wz: float) -> bool:
    """Block steep retaining cliff faces between tiers and North mountain backdrop."""
    if sample_ramp_height(wx, wz) is not None:
        return False
    if wz <= -21.6:
        return True
    # Retaining cliff perimeter around Upper plateau (leaving flat plateau, ramps & lower plateau walkable)
    d_up = box_sdf(wx, wz, UPPER_MIN_X, UPPER_MAX_X, UPPER_MIN_Z, UPPER_MAX_Z)
    if -0.45 <= d_up <= 1.25:
        return True
    return False


# ==============================================================================
# CLIFF BLOCKS, TREES & OUTER COASTAL BOULDERS (CLEAR SIGHTLINES FOR 20.6 DEG CAM)
# ==============================================================================
# (slot, id, wx, wz, rot_deg, scale_xyz)
NORTH_CLIFF_LAYOUT: Tuple[Tuple[str, str, float, float, float, Tuple[float, float, float]], ...] = (
    ("dtd_cliff_wall_large", "CliffBackdrop_CenterW", -13.5, -24.5, 4.0, (1.15, 1.05, 1.05)),
    ("dtd_cliff_wall_large", "CliffBackdrop_Waterfall", -6.5, -24.8, 0.0, (1.20, 1.10, 1.15)),
    ("dtd_cliff_wall_large", "CliffBackdrop_CenterE", 5.5, -24.8, -3.0, (1.30, 1.10, 1.10)),
    ("dtd_cliff_wall_large", "CliffBackdrop_East", 18.5, -24.6, -6.0, (1.25, 1.08, 1.05)),
    ("dtd_cliff_wall_mid", "CliffBackdrop_FarW", -24.5, -22.5, 12.0, (1.10, 1.05, 1.00)),
    ("dtd_cliff_wall_mid", "CliffBackdrop_FarE", 29.5, -21.5, -14.0, (1.10, 1.05, 1.00)),
    # Lower terrace retaining cliff blocks flanking Upper plateau edge (avoiding both stairs & waterfall plunge!)
    ("dtd_cliff_ledge_low", "RetainingCliff_SW", -1.35, -6.5, 0.0, (0.95, 0.90, 0.92)),
    ("dtd_cliff_ledge_low", "RetainingCliff_MidA", 6.1, -6.5, 2.0, (1.25, 0.90, 0.92)),
    ("dtd_cliff_ledge_low", "RetainingCliff_MidB", 10.6, -6.5, -1.0, (1.25, 0.90, 0.92)),
    ("dtd_cliff_ledge_low", "RetainingCliff_MidC", 14.4, -6.5, 1.0, (1.10, 0.90, 0.92)),
    ("dtd_cliff_ledge_low", "RetainingCliff_SE", 22.8, -6.5, 0.0, (1.35, 0.90, 0.92)),
    ("dtd_cliff_ledge_low", "RetainingCliff_SESide", 25.8, -6.5, 0.0, (0.95, 0.90, 0.92)),
    ("dtd_cliff_ledge_low", "RetainingCliff_WestA", -2.65, -11.2, 90.0, (1.30, 0.82, 0.92)),
    ("dtd_cliff_ledge_low", "RetainingCliff_WestB", -2.65, -16.8, 90.0, (1.30, 0.82, 0.92)),
    ("dtd_cliff_ledge_low", "RetainingCliff_EastA", 27.1, -11.5, -90.0, (1.35, 0.85, 0.92)),
    ("dtd_cliff_ledge_low", "RetainingCliff_EastB", 27.1, -17.5, -90.0, (1.35, 0.85, 0.92)),
)

ORE_VEIN_PROPS: Tuple[Tuple[str, str, float, float, float, Tuple[float, float, float]], ...] = (
    ("dtd_ore_vein_outcrop", "OreVein_KhaiKhoang_Rock", 24.5, -4.65, 8.0, (1.00, 1.00, 1.00)),
    ("dtd_coastal_boulder_a", "OreVein_KhaiKhoang_Boulder", 27.6, -4.65, -15.0, (0.55, 0.55, 0.55)),
    ("cm_forge_tools_kit", "OreVein_KhaiKhoang_Tools", 22.4, -4.35, 12.0, (0.95, 0.95, 0.95)),
    ("cm_stone_lantern_post", "OreVein_KhaiKhoang_Lantern", 21.0, -4.35, 10.0, (0.92, 0.92, 0.92)),
)

MAPLE_TREES: Tuple[Tuple[float, float, float], ...] = (
    (-19.5, -15.5, 1.02),
    (-28.5, -12.0, 1.05),
    (-34.0, -3.5, 1.08),
    (30.2, -12.0, 1.05),
    (34.5, -4.0, 1.02),
    (-31.5, 8.5, 0.98),
    (33.5, 14.5, 0.96),
)

GINKGO_TREES: Tuple[Tuple[float, float, float], ...] = (
    (-14.2, -18.5, 1.04),
    (-25.0, -17.5, 1.06),
    (14.0, -18.8, 1.06),
    (20.6, -15.6, 1.04),
    (35.0, 3.5, 1.00),
    (-35.5, 3.0, 1.00),
)

PEACH_BLOSSOM_TREES: Tuple[Tuple[float, float, float], ...] = (
    (-14.5, -8.5, 0.96),
    (-24.0, -4.5, 0.98),
    (-19.5, 2.0, 0.94),
    (14.2, -2.3, 0.94),
    (29.8, -1.5, 0.98),
    (-10.5, 16.5, 0.92),
    (28.5, 15.5, 0.94),
)

ANCIENT_PINES: Tuple[Tuple[float, float, float], ...] = (
    (-37.0, -13.2, 1.08),
    (-34.6, -17.8, 1.12),
    (-29.5, -6.5, 0.98),
    (21.0, -20.0, 1.12),
    (34.5, -16.5, 1.10),
    (38.0, -8.0, 1.04),
    (-40.0, 8.0, 1.00),
    (37.5, 9.5, 0.98),
)

BAMBOO_GROVES: Tuple[Tuple[float, float, float], ...] = (
    (-23.5, -11.5, 2.8),
    (-15.5, -14.0, 2.6),
    (12.8, -19.2, 2.6),
    (25.2, -14.8, 2.8),
    (32.8, -8.2, 2.8),
    (-29.5, 1.5, 2.6),
)

MULBERRY_SPOTS: Tuple[Tuple[float, float, float], ...] = (
    (29.8, 6.2, 0.88),
    (31.2, 11.2, 0.88),
    (28.8, 15.0, 0.85),
    (25.2, 15.5, 0.84),
)

OUTER_COASTAL_ROCKS: Tuple[Tuple[float, float, float, float, float, float], ...] = (
    (-49.2, 12.0, 1.55, 1.35, 1.20, 22.0),
    (-50.2, 3.0, 1.75, 1.45, 1.35, 74.0),
    (-48.0, -8.5, 1.65, 1.40, 1.30, 130.0),
    (-42.0, -20.5, 1.80, 1.50, 1.45, 45.0),
    (-32.8, 29.0, 1.20, 1.05, 0.85, 18.0),
    (-27.8, 32.2, 1.35, 1.15, 0.95, 112.0),
    (-20.2, 33.0, 1.30, 1.10, 0.90, 62.0),
    (-11.4, 31.0, 1.25, 1.05, 0.88, 154.0),
    (-2.0, 33.4, 1.25, 1.05, 0.88, 88.0),
    (6.8, 36.8, 1.45, 1.25, 1.02, 12.0),
    (18.0, 35.6, 1.40, 1.20, 1.05, 50.0),
    (30.4, 32.4, 1.55, 1.30, 1.18, 102.0),
    (40.6, 27.6, 1.60, 1.35, 1.25, 34.0),
    (50.8, 16.2, 1.70, 1.45, 1.30, 76.0),
    (54.2, 2.0, 1.85, 1.55, 1.40, 120.0),
    (49.4, -12.0, 1.75, 1.45, 1.35, 15.0),
    (40.5, -24.5, 1.80, 1.50, 1.45, 88.0),
)
