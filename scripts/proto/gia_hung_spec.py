# -*- coding: utf-8 -*-
"""
Canonical Layout Spec for Compact Coastal 18C Gia Hung Tran (town_gia_hung, ~92m x 38m land).

Design contract (Co To / Wandering Sword Inverted-T Coastal Market Town):
  - Compact 92m (West->East) x 38m land (North->South) waterfront town at 46.0 px/m:
      * WALL_WEST_X = -46.0m, WALL_EAST_X = +46.0m (92.0m West to East)
      * WALL_NORTH_Z = -24.0m, HARBOR_EDGE_Z = +14.0m (38.0m North wall to South seawall)
      * Playable X in [-46.5, +46.5]m, Playable Z in [-23.5, +24.0]m
      * Outer world envelope X in [-48.5, +48.5]m, Z in [-30.5, +30.0]m
  - Two-part coastal inverted-T (T) plan:
      * North Commercial & Residential Zone: 2 staggered semi-open rows (front Row 1 +
        offset Row 2 for layered tile roofs, 3 rotated corner houses, 2 open alleys/courtyards)
      * South Coastal Avenue + Open Waterfront Promenade: 1 single West->East avenue
        opening directly south onto the stone seawall, sparse weeping willows, 2 sea-view
        stone benches, and the Inverted-L Ferry Pier (zero southern buildings!)
      * Central Inverted-T Square: +1.20m North Scenic Terrace (Breakthrough_Pavilion
        as landmark shrine, 0 Breakthrough NPC) -> Grand Stairs -> Open Central Square ->
        Recessed Waterfront Landing Stairs -> Inverted-L Ferry Pier (-0.85m)
  - Pure Town Function (Convoy / Trade / Scenic Sightseeing):
      * ONLY 2 interactive NPCs: npc_gia_hung_merchant (West Guild) & npc_master_earth (East Escort)
      * 0 pedestrians, 9 Co To stalls (all 6 varieties) in 3 asymmetric clusters (0 facing north)
      * Distinct side/corner prop sets per house + automated Doorway Clear Zone Validator
"""

from __future__ import annotations

from collections import deque
import math
from typing import Any, Dict, List, Optional, Sequence, Tuple

# ==============================================================================
# WORLD DIMENSIONS & ELEVATION CONSTANTS (METERS)
# ==============================================================================
PX_PER_M = 46.0

WALL_WEST_X = -46.0
WALL_EAST_X = 46.0
WALL_NORTH_Z = -24.0
HARBOR_EDGE_Z = 14.0
SOUTH_SEAWALL_Z = HARBOR_EDGE_Z

WORLD_MIN_X = -48.5
WORLD_MAX_X = 48.5
WORLD_MIN_Z = -30.5
WORLD_MAX_Z = 25.0
WORLD_W = WORLD_MAX_X - WORLD_MIN_X  # 97.0m compact frame (<135m shadow span)
WORLD_D = WORLD_MAX_Z - WORLD_MIN_Z  # 55.5m outer envelope

PLAYABLE_MIN_X = -46.5
PLAYABLE_MAX_X = 46.5
PLAYABLE_MIN_Z = -23.5
PLAYABLE_MAX_Z = 23.0

MAIN_AVE_Z0 = 3.6
MAIN_AVE_Z1 = 10.2
MAIN_AVE_CENTER_Z = 0.5 * (MAIN_AVE_Z0 + MAIN_AVE_Z1)  # 6.9m
GATE_OPEN_Z0 = MAIN_AVE_Z0
GATE_OPEN_Z1 = MAIN_AVE_Z1

Y_TOWN = 0.0
Y_NORTH_TERRACE = 1.20
Y_PIER_DECK = -0.85
Y_SOUTH_LAKE = -1.60
Y_LAKEBED = -2.35

# North Scenic Terrace (Y = +1.20m, centered X=0.0, exact 4.0m balustrade bays)
NORTH_TERRACE_BOUNDS: Tuple[float, float, float, float] = (-9.20, 9.20, -22.10, -9.00)

# Pure-bluestone Grand Staircase (8.0m wide, 10 steps, Y = 0.0m -> +1.20m)
GRAND_STAIR_BOUNDS: Tuple[float, float, float, float] = (-4.0, 4.0, -9.00, -3.25)
GRAND_STAIR_STEPS = 10

# South Seawall & Lake (water ONLY South of Z = +14.0m)
SOUTH_LAKE_BOUNDS: Tuple[float, float, float, float] = (WORLD_MIN_X, WORLD_MAX_X, HARBOR_EDGE_Z, WORLD_MAX_Z)

# South Waterfront Landing Steps (recessed into seawall, 0.0m -> -0.85m, centered X=0.0)
LANDING_STAIR_BOUNDS: Tuple[float, float, float, float] = (-2.0, 2.0, 11.60, 14.20)
LANDING_STAIR_STEPS = 5

# Extended Open Timber Inverted-L Ferry Pier (Y = -0.85m)
PIER_STEM_BOUNDS: Tuple[float, float, float, float] = (-2.0, 2.0, 14.20, 21.20)
PIER_EAST_WING_BOUNDS: Tuple[float, float, float, float] = (2.0, 15.0, 17.40, 21.20)
FERRY_PIER_SEGMENTS: Tuple[Tuple[float, float, float, float], ...] = (
    PIER_STEM_BOUNDS,
    PIER_EAST_WING_BOUNDS,
)
FERRY_PIER_BOUNDS: Tuple[float, float, float, float] = (-2.0, 15.0, 14.20, 21.20)

# Grand Central Sightline Corridor (must remain 100% open & unobstructed)
SIGHTLINE_CORRIDOR: Tuple[float, float, float, float] = (-4.2, 4.2, -3.25, 10.30)
PIER_SIGHTLINE_CORRIDORS: Tuple[Tuple[float, float, float, float], ...] = (
    (-2.35, 2.35, 10.30, 11.60),
    (-2.00, 2.00, 11.60, 14.20),
)

# Canonical market vendor stand position behind each stall (opposite front face)
VENDOR_STAND_OFFSET_M = 1.10
VENDOR_STAND_PROBE_OFFSETS_M: Tuple[float, ...] = (1.00, 1.05, 1.10, 1.15, 1.25)

# Raised Square Bluestone Tree Planter footprint (for interior town trees)
URBAN_PLANTER_FOOTPRINT_M = 1.88

# Walkability grid & hero body radius
WALK_GRID_STEP_M = 0.25
HERO_BODY_RADIUS_M = 0.35
SOUTH_FACE_CLEAR_M = 0.78
MAX_STEP_DELTA_M = 0.45

# Doorway Clear Zone contract (forbidden to block in front of any house/shop entrance)
DOORWAY_CLEAR_FWD_M = 3.60
DOORWAY_CLEAR_HALF_LAT_M = 1.60

# Canonical in-game telephoto camera calibration
CAM_YAW_DEG = 0.0
CAM_ELEV_DEG = 20.6
CAM_VFOV_DEG = 23.09
CAM_DIST_M = 32.6
CAM_FOCUS_Y = 1.15
CAM_LOOK_Y = 1.20

# Pedestrian count strictly 0 (market vendors only)
TOWN_PEDESTRIAN_COUNT = 0


def clamp(val: float, lo: float, hi: float) -> float:
    return lo if val < lo else (hi if val > hi else val)


def in_box_2d(
    wx: float,
    wz: float,
    bounds: Tuple[float, float, float, float],
    pad: float = 0.0,
) -> bool:
    x0, x1, z0, z1 = bounds
    return (x0 - pad) <= wx <= (x1 + pad) and (z0 - pad) <= wz <= (z1 + pad)


def boxes_overlap_2d(
    a: Tuple[float, float, float, float],
    b: Tuple[float, float, float, float],
    eps: float = 1e-4,
) -> bool:
    ax0, ax1, az0, az1 = a
    bx0, bx1, bz0, bz1 = b
    return (ax0 + eps < bx1) and (ax1 - eps > bx0) and (az0 + eps < bz1) and (az1 - eps > bz0)


def aabb_from_center(wx: float, wz: float, sx: float, sz: float) -> Tuple[float, float, float, float]:
    hx = sx * 0.5
    hz = sz * 0.5
    return (wx - hx, wx + hx, wz - hz, wz + hz)


def rotate_box_dims(sx: float, sz: float, rot_deg: float) -> Tuple[float, float]:
    """Axis-aligned footprint span for 90-degree multiples or general yaw."""
    rad = math.radians(rot_deg)
    ca = abs(math.cos(rad))
    sa = abs(math.sin(rad))
    return (sx * ca + sz * sa, sx * sa + sz * ca)


def is_on_ferry_pier(wx: float, wz: float, pad: float = 0.0) -> bool:
    return any(in_box_2d(wx, wz, seg, pad=pad) for seg in FERRY_PIER_SEGMENTS)


# ==============================================================================
# ELEVATION, STAIR INTERPOLATION & WATER QUERIES
# ==============================================================================
def sample_grand_stair_y(wx: float, wz: float) -> Optional[float]:
    x0, x1, z_north, z_south = GRAND_STAIR_BOUNDS
    if x0 <= wx <= x1 and z_north <= wz <= z_south:
        t = clamp((z_south - wz) / (z_south - z_north), 0.0, 1.0)
        return Y_TOWN + (Y_NORTH_TERRACE - Y_TOWN) * t
    return None


def sample_landing_stair_y(wx: float, wz: float) -> Optional[float]:
    x0, x1, z_north, z_south = LANDING_STAIR_BOUNDS
    if x0 <= wx <= x1 and z_north <= wz <= z_south:
        t = clamp((wz - z_north) / (z_south - z_north), 0.0, 1.0)
        return Y_TOWN + (Y_PIER_DECK - Y_TOWN) * t
    return None


def is_water_at(wx: float, wz: float) -> bool:
    """Water exists strictly South of Z = +14.0m, excluding stair/L-pier solid decks."""
    if wz <= SOUTH_SEAWALL_Z:
        return False
    if in_box_2d(wx, wz, LANDING_STAIR_BOUNDS):
        return False
    if is_on_ferry_pier(wx, wz):
        return False
    return True


def sample_height(wx: float, wz: float) -> float:
    """Canonical elevation sampler across terrain, stairs, L-pier, and South lake."""
    gs = sample_grand_stair_y(wx, wz)
    if gs is not None:
        return gs
    ls = sample_landing_stair_y(wx, wz)
    if ls is not None:
        return ls
    if is_on_ferry_pier(wx, wz):
        return Y_PIER_DECK
    if wz > SOUTH_SEAWALL_Z:
        return Y_SOUTH_LAKE
    if in_box_2d(wx, wz, NORTH_TERRACE_BOUNDS):
        return Y_NORTH_TERRACE
    return Y_TOWN


# ==============================================================================
# PAVING ZONES (HARMONIOUS BLUESTONE INVERTED-T SPINE VS DARKER SLATE PROMENADE)
# ==============================================================================
PAVING_ZONES: Tuple[Dict[str, Any], ...] = (
    # Single Main East-West Bluestone Avenue bordering the South waterfront
    {"id": "ave_main_ew", "kind": "avenue", "bounds": (PLAYABLE_MIN_X, PLAYABLE_MAX_X, MAIN_AVE_Z0, MAIN_AVE_Z1), "y": Y_TOWN},
    # Central Inverted-T Plaza & Harbor Spine (North Terrace Stairs -> Central Square -> Waterfront Stairs)
    {"id": "ave_central_ns", "kind": "avenue", "bounds": (-6.5, 6.5, -9.0, HARBOR_EDGE_Z), "y": Y_TOWN},
    # Semi-open North Alleys piercing between Row 1 and Row 2 + West Relay Apron
    {"id": "ave_west_relay_apron", "kind": "avenue", "bounds": (-37.8, -34.8, -1.5, MAIN_AVE_Z0), "y": Y_TOWN},
    {"id": "ave_west_relay_alley", "kind": "avenue", "bounds": (-32.0, -28.6, -13.5, MAIN_AVE_Z0), "y": Y_TOWN},
    {"id": "ave_east_courtyard_alley", "kind": "avenue", "bounds": (24.1, 27.68, -13.7, MAIN_AVE_Z0), "y": Y_TOWN},
    # Darker slate courtyards, side aprons, and lakeside promenade
    {"id": "court_relay_yard", "kind": "courtyard", "bounds": (-35.8, -24.5, -15.5, -5.0), "y": Y_TOWN},
    {"id": "court_east_rear", "kind": "courtyard", "bounds": (13.0, 38.0, -18.0, -8.5), "y": Y_TOWN},
    {"id": "court_plaza_flank_w", "kind": "courtyard", "bounds": (-9.7, -6.5, -9.0, MAIN_AVE_Z0), "y": Y_TOWN},
    {"id": "court_plaza_flank_e", "kind": "courtyard", "bounds": (6.5, 9.7, -9.0, MAIN_AVE_Z0), "y": Y_TOWN},
    {"id": "court_promenade_w", "kind": "courtyard", "bounds": (-45.2, -6.5, MAIN_AVE_Z1, 13.6), "y": Y_TOWN},
    {"id": "court_promenade_e", "kind": "courtyard", "bounds": (6.5, 45.2, MAIN_AVE_Z1, 13.6), "y": Y_TOWN},
)


# ==============================================================================
# DOORWAY LOCAL ANCHORS (IN THREE.JS LOCAL SPACE; +Z IS FRONT FACADE AT rot_deg=0)
# Tuple of (door_lx, door_lz, fwd_lx, fwd_lz) per building slot.
# ==============================================================================
DOORWAY_LOCAL_SPANS: Dict[str, Tuple[Tuple[float, float, float, float], ...]] = {
    "gh_lakeside_teahouse": ((0.0, 3.30, 0.0, 1.0),),
    "gh_merchant_guild_hall": ((0.0, 3.40, 0.0, 1.0),),
    "gh_relay_horse_stable": ((3.10, 2.70, 0.0, 1.0),),
    "gh_shophouse_2f": ((-1.70, 2.70, 0.0, 1.0),),
    "gh_shophouse_1f": ((1.30, 2.50, 0.0, 1.0),),
    "gh_shophouse_1f_awning": ((0.0, 2.50, 0.0, 1.0),),
    "gh_courtyard_house_1f": ((-0.80, 2.50, 0.0, 1.0), (2.40, 2.50, 0.0, 1.0)),
    "gh_breakthrough_pavilion": ((0.0, 2.60, 0.0, 1.0),),
    "gh_ferry_dock_pavilion": ((0.0, 1.60, 0.0, 1.0), (0.0, -1.60, 0.0, -1.0)),
}


def compute_building_doorway_frames(b: Dict[str, Any]) -> List[Dict[str, float]]:
    """Returns all world doorway anchors and forward/lateral basis vectors for a building."""
    local_doors = DOORWAY_LOCAL_SPANS.get(b["slot"])
    if not local_doors:
        return []
    yaw = math.radians(float(b["rot_deg"]))
    ca, sa = math.cos(yaw), math.sin(yaw)
    frames: List[Dict[str, float]] = []
    for lx, lz, flx, flz in local_doors:
        fx = flx * ca + flz * sa
        fz = -flx * sa + flz * ca
        # Right-hand lateral perpendicular to forward (fwd x up -> lat)
        lat_x, lat_z = fz, -fx
        frames.append(
            {
                "door_wx": float(b["wx"]) + lx * ca + lz * sa,
                "door_wz": float(b["wz"]) - lx * sa + lz * ca,
                "fwd_x": fx,
                "fwd_z": fz,
                "lat_x": lat_x,
                "lat_z": lat_z,
                "wy": float(b["wy"]),
            }
        )
    return frames


def compute_building_doorway_frame(b: Dict[str, Any]) -> Optional[Dict[str, float]]:
    frames = compute_building_doorway_frames(b)
    return frames[0] if frames else None


# ==============================================================================
# ALL BUILDINGS (NORTH 2 STAGGERED ROWS + 3 CORNER HOUSES + GATES + PAVILIONS)
# ==============================================================================
# Rotations: rot_deg = Three.js +Y CCW / Blender +Z CCW; rot_deg=0 faces South (+Z).
BUILDING_PLACEMENTS: Tuple[Dict[str, Any], ...] = (
    # West & East Gatehouses aligned to WALL_WEST_X=-46.0 and WALL_EAST_X=+46.0 (open arch Z in [3.6..10.2])
    {
        "id": "Gate_West",
        "slot": "gh_city_gatehouse",
        "category": "hero",
        "wx": WALL_WEST_X,
        "wy": Y_TOWN,
        "wz": MAIN_AVE_CENTER_Z,
        "rot_deg": 90.0,
        "local_size": (12.0, 4.6, 8.6),
        "solid_boxes": (
            (WALL_WEST_X - 2.3, WALL_WEST_X + 2.3, MAIN_AVE_CENTER_Z - 6.0, GATE_OPEN_Z0 - 0.1),
            (WALL_WEST_X - 2.3, WALL_WEST_X + 2.3, GATE_OPEN_Z1 + 0.1, MAIN_AVE_CENTER_Z + 6.0),
        ),
    },
    {
        "id": "Gate_East",
        "slot": "gh_city_gatehouse",
        "category": "hero",
        "wx": WALL_EAST_X,
        "wy": Y_TOWN,
        "wz": MAIN_AVE_CENTER_Z,
        "rot_deg": -90.0,
        "local_size": (12.0, 4.6, 8.6),
        "solid_boxes": (
            (WALL_EAST_X - 2.3, WALL_EAST_X + 2.3, MAIN_AVE_CENTER_Z - 6.0, GATE_OPEN_Z0 - 0.1),
            (WALL_EAST_X - 2.3, WALL_EAST_X + 2.3, GATE_OPEN_Z1 + 0.1, MAIN_AVE_CENTER_Z + 6.0),
        ),
    },
    # ---- CENTRAL INVERTED-T LANDMARKS ----
    {
        "id": "Breakthrough_Pavilion",
        "slot": "gh_breakthrough_pavilion",
        "category": "hero",
        "wx": 0.0,
        "wy": Y_NORTH_TERRACE,
        "wz": -15.55,
        "rot_deg": 0.0,
        "local_size": (5.2, 5.2, 3.62),
        "solid_boxes": (
            aabb_from_center(0.0, -15.55, 4.6, 4.6),
        ),
    },
    {
        "id": "Ferry_Dock_Pavilion",
        "slot": "gh_ferry_dock_pavilion",
        "category": "hero",
        "wx": 0.0,
        "wy": Y_TOWN,
        "wz": 12.0,
        "rot_deg": 0.0,
        "local_size": (5.6, 3.0, 4.2),
        "solid_boxes": (
            (-2.775, -2.425, 10.575, 13.425),
            (2.425, 2.775, 10.575, 13.425),
        ),
    },
    # ---- WEST WING ROW 1 (staggered South-North "tho-thut" facing sea avenue) ----
    {
        "id": "Relay_Horse_Stable",
        "slot": "gh_relay_horse_stable",
        "category": "hero",
        "wx": -39.5,
        "wy": Y_TOWN,
        "wz": -3.8,
        "rot_deg": 0.0,
        "local_size": (9.2, 5.4, 5.2),
        "solid_boxes": (
            aabb_from_center(-39.5, -3.8, 9.2, 5.4),
        ),
    },
    {
        "id": "Merchant_Guild_Hall",
        "slot": "gh_merchant_guild_hall",
        "category": "hero",
        "wx": -22.9,
        "wy": Y_TOWN,
        "wz": -2.8,
        "rot_deg": 0.0,
        "local_size": (10.6, 6.8, 7.8),
        "solid_boxes": (
            (-28.2, -17.6, -6.2, 1.65),
        ),
    },
    {
        "id": "Townhouse_W_Corner",
        "slot": "gh_shophouse_1f_awning",
        "category": "supporting",
        "wx": -11.4,
        "wy": Y_TOWN,
        "wz": -4.2,
        "rot_deg": 0.0,
        "local_size": (7.0, 5.0, 4.6),
        "solid_boxes": (
            aabb_from_center(-11.4, -4.2, 7.0, 5.0),
        ),
    },
    # ---- WEST WING ROW 2 (semi-open courtyard + staggered rooflines) ----
    {
        "id": "Townhouse_NW_1",
        "slot": "gh_courtyard_house_1f",
        "category": "supporting",
        "wx": -40.5,
        "wy": Y_TOWN,
        "wz": -15.6,
        "rot_deg": 0.0,
        "local_size": (7.0, 5.0, 4.6),
        "solid_boxes": (
            aabb_from_center(-40.5, -15.6, 7.0, 5.0),
        ),
    },
    {
        "id": "Lakeside_Teahouse",
        "slot": "gh_lakeside_teahouse",
        "category": "hero",
        "wx": -29.5,
        "wy": Y_TOWN,
        "wz": -16.2,
        "rot_deg": 0.0,
        "local_size": (10.6, 6.6, 7.6),
        "solid_boxes": (
            aabb_from_center(-29.5, -16.2, 10.6, 6.6),
        ),
    },
    {
        "id": "Townhouse_NW_2",
        "slot": "gh_shophouse_1f",
        "category": "supporting",
        "wx": -17.5,
        "wy": Y_TOWN,
        "wz": -15.2,
        "rot_deg": 0.0,
        "local_size": (7.0, 5.0, 4.6),
        "solid_boxes": (
            aabb_from_center(-17.5, -15.2, 7.0, 5.0),
        ),
    },
    # ---- EAST WING ROW 1 (corner house + Tieu Cuc + diverse staggered shophouses) ----
    {
        "id": "Townhouse_E_Corner",
        "slot": "gh_shophouse_1f",
        "category": "supporting",
        "wx": 11.4,
        "wy": Y_TOWN,
        "wz": -4.2,
        "rot_deg": 0.0,
        "local_size": (7.0, 5.0, 4.6),
        "solid_boxes": (
            aabb_from_center(11.4, -4.2, 7.0, 5.0),
        ),
    },
    {
        "id": "Escort_Bureau_Hall",
        "slot": "gh_shophouse_2f",
        "category": "hero",
        "wx": 20.2,
        "wy": Y_TOWN,
        "wz": -2.2,
        "rot_deg": 0.0,
        "local_size": (7.8, 5.4, 6.6),
        "solid_boxes": (
            (16.3, 24.1, -4.9, 0.5),
        ),
    },
    {
        "id": "Townhouse_E_Awning",
        "slot": "gh_shophouse_1f_awning",
        "category": "supporting",
        "wx": 31.18,
        "wy": Y_TOWN,
        "wz": -2.2,
        "rot_deg": 0.0,
        "local_size": (7.0, 5.0, 4.6),
        "solid_boxes": (
            aabb_from_center(31.18, -2.2, 7.0, 5.0),
        ),
    },
    {
        "id": "Townhouse_E_Courtyard",
        "slot": "gh_courtyard_house_1f",
        "category": "supporting",
        "wx": 39.68,
        "wy": Y_TOWN,
        "wz": -1.8,
        "rot_deg": 0.0,
        "local_size": (7.0, 5.0, 4.6),
        "solid_boxes": (
            aabb_from_center(39.68, -1.8, 7.0, 5.0),
        ),
    },
    # ---- EAST WING ROW 2 (staggered rooflines + corner house framing courtyard) ----
    {
        "id": "Townhouse_NE_1",
        "slot": "gh_shophouse_1f_awning",
        "category": "supporting",
        "wx": 16.8,
        "wy": Y_TOWN,
        "wz": -15.4,
        "rot_deg": 0.0,
        "local_size": (7.0, 5.0, 4.6),
        "solid_boxes": (
            aabb_from_center(16.8, -15.4, 7.0, 5.0),
        ),
    },
    {
        "id": "Townhouse_NE_2",
        "slot": "gh_shophouse_2f",
        "category": "shophouse",
        "wx": 27.6,
        "wy": Y_TOWN,
        "wz": -16.4,
        "rot_deg": 0.0,
        "local_size": (7.8, 5.4, 6.6),
        "solid_boxes": (
            aabb_from_center(27.6, -16.4, 7.8, 5.4),
        ),
    },
    {
        "id": "Townhouse_NE_Corner",
        "slot": "gh_courtyard_house_1f",
        "category": "supporting",
        "wx": 39.2,
        "wy": Y_TOWN,
        "wz": -14.8,
        "rot_deg": 0.0,
        "local_size": (7.0, 5.0, 4.6),
        "solid_boxes": (
            aabb_from_center(39.2, -14.8, 7.0, 5.0),
        ),
    },
)

# Moored wooden sampans floating cleanly alongside the Inverted-L Pier East Wing
SAMPAN_PLACEMENTS: Tuple[Dict[str, Any], ...] = (
    {
        "id": "Sampan_South_1",
        "wx": 10.2,
        "wy": Y_SOUTH_LAKE,
        "wz": 15.6,
        "rot_deg": 4.0,
        "size": (5.2, 1.6, 1.45),
        "solid_box": (7.5, 12.9, 14.6, 16.6),
    },
    {
        "id": "Sampan_South_2",
        "wx": 9.8,
        "wy": Y_SOUTH_LAKE,
        "wz": 22.8,
        "rot_deg": -5.0,
        "size": (5.2, 1.6, 1.45),
        "solid_box": (7.1, 12.5, 21.8, 23.8),
    },
)


# ==============================================================================
# PERIMETER WALLS, SEAWALL KERB, TERRACE BALUSTRADES & RELAY CORRAL FENCE
# ==============================================================================
WALL_SEGMENTS: Tuple[Dict[str, Any], ...] = (
    # Outer City Perimeter Walls (North Z=-24.0, West X=-46.0, East X=+46.0)
    {"id": "Wall_North", "style": "city_wall", "bounds": (WALL_WEST_X - 0.8, WALL_EAST_X + 0.8, WALL_NORTH_Z - 0.8, WALL_NORTH_Z + 0.8), "y": Y_TOWN, "h": 4.2},
    {"id": "Wall_West_N", "style": "city_wall", "bounds": (WALL_WEST_X - 0.8, WALL_WEST_X + 0.8, WALL_NORTH_Z + 0.8, MAIN_AVE_CENTER_Z - 6.0), "y": Y_TOWN, "h": 4.2},
    {"id": "Wall_West_S", "style": "city_wall", "bounds": (WALL_WEST_X - 0.8, WALL_WEST_X + 0.8, MAIN_AVE_CENTER_Z + 6.0, HARBOR_EDGE_Z), "y": Y_TOWN, "h": 4.2},
    {"id": "Wall_East_N", "style": "city_wall", "bounds": (WALL_EAST_X - 0.8, WALL_EAST_X + 0.8, WALL_NORTH_Z + 0.8, MAIN_AVE_CENTER_Z - 6.0), "y": Y_TOWN, "h": 4.2},
    {"id": "Wall_East_S", "style": "city_wall", "bounds": (WALL_EAST_X - 0.8, WALL_EAST_X + 0.8, MAIN_AVE_CENTER_Z + 6.0, HARBOR_EDGE_Z), "y": Y_TOWN, "h": 4.2},
    # South Seawall Low Stone Kerb + Recessed Landing Stair Cheeks (open X in [-2.0, +2.0])
    {"id": "Seawall_Kerb_West", "style": "seawall_kerb", "bounds": (WALL_WEST_X + 0.8, -2.35, 13.60, 14.05), "y": Y_TOWN, "h": 0.24},
    {"id": "Seawall_Kerb_East", "style": "seawall_kerb", "bounds": (2.35, WALL_EAST_X - 0.8, 13.60, 14.05), "y": Y_TOWN, "h": 0.24},
    {"id": "Landing_Cheek_West", "style": "seawall_kerb", "bounds": (-2.35, -2.00, 11.60, 14.20), "y": Y_TOWN, "h": 0.22},
    {"id": "Landing_Cheek_East", "style": "seawall_kerb", "bounds": (2.00, 2.35, 11.60, 14.20), "y": Y_TOWN, "h": 0.22},
    # North Terrace Carved Bluestone Balustrade Railings (exact 4.0m integer bay lengths)
    {"id": "Terrace_Rail_West", "style": "terrace_rail", "bounds": (-9.20, -8.65, -21.55, -9.55), "y": Y_NORTH_TERRACE, "h": 0.90},
    {"id": "Terrace_Rail_East", "style": "terrace_rail", "bounds": (8.65, 9.20, -21.55, -9.55), "y": Y_NORTH_TERRACE, "h": 0.90},
    {"id": "Terrace_Rail_South_L", "style": "terrace_rail", "bounds": (-8.65, -4.65, -9.55, -9.00), "y": Y_NORTH_TERRACE, "h": 0.90},
    {"id": "Terrace_Rail_South_R", "style": "terrace_rail", "bounds": (4.65, 8.65, -9.55, -9.00), "y": Y_NORTH_TERRACE, "h": 0.90},
    {"id": "Terrace_Rail_North_L", "style": "terrace_rail", "bounds": (-8.65, -4.65, -22.10, -21.55), "y": Y_NORTH_TERRACE, "h": 0.90},
    {"id": "Terrace_Rail_North_C", "style": "terrace_rail", "bounds": (-4.00, 4.00, -22.10, -21.55), "y": Y_NORTH_TERRACE, "h": 0.90},
    {"id": "Terrace_Rail_North_R", "style": "terrace_rail", "bounds": (4.65, 8.65, -22.10, -21.55), "y": Y_NORTH_TERRACE, "h": 0.90},
    {"id": "Terrace_Pier_SW", "style": "terrace_pier", "bounds": (-9.20, -8.65, -9.55, -9.00), "y": Y_NORTH_TERRACE, "h": 1.00},
    {"id": "Terrace_Pier_SE", "style": "terrace_pier", "bounds": (8.65, 9.20, -9.55, -9.00), "y": Y_NORTH_TERRACE, "h": 1.00},
    {"id": "Terrace_Pier_NW", "style": "terrace_pier", "bounds": (-9.20, -8.65, -22.10, -21.55), "y": Y_NORTH_TERRACE, "h": 1.00},
    {"id": "Terrace_Pier_NL", "style": "terrace_pier", "bounds": (-4.65, -4.00, -22.10, -21.55), "y": Y_NORTH_TERRACE, "h": 1.00},
    {"id": "Terrace_Pier_NR", "style": "terrace_pier", "bounds": (4.00, 4.65, -22.10, -21.55), "y": Y_NORTH_TERRACE, "h": 1.00},
    {"id": "Terrace_Pier_NE", "style": "terrace_pier", "bounds": (8.65, 9.20, -22.10, -21.55), "y": Y_NORTH_TERRACE, "h": 1.00},
    # Grand Staircase Flanking Stepped Carved Bluestone Balustrades
    {"id": "Stair_Balustrade_L", "style": "stair_balustrade", "bounds": (-4.62, -4.00, -9.00, -3.25), "y": Y_TOWN, "h": 2.35},
    {"id": "Stair_Balustrade_R", "style": "stair_balustrade", "bounds": (4.00, 4.62, -9.00, -3.25), "y": Y_TOWN, "h": 2.35},
    # West Relay Horse Corral Straight Timber Fence (beside West Gate, flush at corner post)
    {"id": "Corral_Fence_W", "style": "timber_fence", "bounds": (-43.0, -42.6, -0.60, 2.30), "y": Y_TOWN, "h": 1.05},
    {"id": "Corral_Fence_S", "style": "timber_fence", "bounds": (-42.6, -39.2, 2.30, 2.70), "y": Y_TOWN, "h": 1.05},
)


# ==============================================================================
# PROPS: 9 CO TO STALLS (7 SOUTH WATERFRONT FACING NORTH + 2 SQUARE),
# 10 LANTERNS (CENTER-BALANCED STAIR PAIR), CLEAN CORRIDORS & COASTAL BENCHES
# ==============================================================================
PROP_PLACEMENTS: Tuple[Dict[str, Any], ...] = (
    # ---- 9 Co To Market Stalls across ALL 6 varieties ----
    # South Waterfront Promenade West (rot=180 -> facing North onto Main Avenue, clear of curb 10.62 & Seawall_Kerb 13.25)
    {"id": "Stall_W_Produce", "kind": "market_stall", "stall_variant": "produce", "wx": -24.10, "wy": Y_TOWN, "wz": 11.36, "rot_deg": 180.0, "size": (2.38, 1.04, 1.8)},
    {"id": "Stall_W_Silk", "kind": "market_stall", "stall_variant": "silk", "wx": -15.65, "wy": Y_TOWN, "wz": 11.38, "rot_deg": 180.0, "size": (2.63, 1.24, 2.5)},
    {"id": "Stall_W_Tea", "kind": "market_stall", "stall_variant": "tea", "wx": -9.35, "wy": Y_TOWN, "wz": 11.38, "rot_deg": 180.0, "size": (2.63, 1.24, 2.5)},
    # Central Square Flanks (symmetrically centered relative to GRAND_STAIR_BOUNDS)
    {"id": "Stall_Sq_W_Noodle", "kind": "market_stall", "stall_variant": "noodle", "wx": -8.15, "wy": Y_TOWN, "wz": 1.0, "rot_deg": 90.0, "size": (2.63, 1.24, 2.5)},
    {"id": "Stall_Sq_E_Porcelain", "kind": "market_stall", "stall_variant": "porcelain", "wx": 8.15, "wy": Y_TOWN, "wz": 1.0, "rot_deg": -90.0, "size": (2.63, 1.24, 2.5)},
    # South Waterfront Promenade East (rot=180 -> facing North onto Main Avenue, asymmetric clusters)
    {"id": "Stall_Sq_E_Herbs", "kind": "market_stall", "stall_variant": "herbs", "wx": 8.95, "wy": Y_TOWN, "wz": 11.36, "rot_deg": 180.0, "size": (2.38, 1.04, 2.0)},
    {"id": "Stall_E_Tea", "kind": "market_stall", "stall_variant": "tea", "wx": 12.75, "wy": Y_TOWN, "wz": 11.38, "rot_deg": 180.0, "size": (2.63, 1.24, 2.5)},
    {"id": "Stall_E_Produce", "kind": "market_stall", "stall_variant": "produce", "wx": 20.35, "wy": Y_TOWN, "wz": 11.36, "rot_deg": 180.0, "size": (2.38, 1.04, 1.8)},
    {"id": "Stall_E_Silk", "kind": "market_stall", "stall_variant": "silk", "wx": 30.85, "wy": Y_TOWN, "wz": 11.38, "rot_deg": 180.0, "size": (2.63, 1.24, 2.5)},

    # ---- 10 Street Lanterns (clear of curbs, balustrades, trees & pavilions; center-balanced stair pair) ----
    {"id": "Lantern_W_Gate", "kind": "street_lantern", "wx": -42.5, "wy": Y_TOWN, "wz": 11.05, "rot_deg": 90.0, "size": (0.7, 0.7, 2.5)},
    {"id": "Lantern_Teahouse_E", "kind": "street_lantern", "wx": -33.30, "wy": Y_TOWN, "wz": -1.80, "rot_deg": 0.0, "size": (0.7, 0.7, 2.5)},
    {"id": "Lantern_Guild_W", "kind": "street_lantern", "wx": -28.35, "wy": Y_TOWN, "wz": 2.75, "rot_deg": 180.0, "size": (0.7, 0.7, 2.5)},
    {"id": "Lantern_Plaza_SW", "kind": "street_lantern", "wx": -12.5, "wy": Y_TOWN, "wz": 11.05, "rot_deg": 180.0, "size": (0.7, 0.7, 2.5)},
    {"id": "Lantern_Terrace_W", "kind": "street_lantern", "wx": -5.35, "wy": Y_TOWN, "wz": -2.50, "rot_deg": 180.0, "size": (0.7, 0.7, 2.5)},
    {"id": "Lantern_Plaza_NE", "kind": "street_lantern", "wx": 5.35, "wy": Y_TOWN, "wz": -2.50, "rot_deg": 0.0, "size": (0.7, 0.7, 2.5)},
    {"id": "Lantern_Escort_E", "kind": "street_lantern", "wx": 23.90, "wy": Y_TOWN, "wz": 2.75, "rot_deg": 180.0, "size": (0.7, 0.7, 2.5)},
    {"id": "Lantern_Awning_S", "kind": "street_lantern", "wx": 33.8, "wy": Y_TOWN, "wz": 11.05, "rot_deg": 90.0, "size": (0.7, 0.7, 2.5)},
    {"id": "Lantern_E_Gate", "kind": "street_lantern", "wx": 42.9, "wy": Y_TOWN, "wz": 11.05, "rot_deg": 180.0, "size": (0.7, 0.7, 2.5)},
    {"id": "Lantern_Alley_NE", "kind": "street_lantern", "wx": 22.0, "wy": Y_TOWN, "wz": -14.2, "rot_deg": -90.0, "size": (0.7, 0.7, 2.5)},

    # ---- South Seaside Promenade (open, clean: 2 sea-view benches) ----
    {"id": "Bench_Sea_W", "kind": "stone_bench", "wx": -28.0, "wy": Y_TOWN, "wz": 12.6, "rot_deg": 0.0, "size": (1.9, 0.6, 0.5)},
    {"id": "Bench_Sea_E", "kind": "stone_bench", "wx": 24.5, "wy": Y_TOWN, "wz": 12.6, "rot_deg": 0.0, "size": (1.9, 0.6, 0.5)},

    # ---- North Scenic Terrace Benches & Stone Lantern (Y = +1.20m) ----
    {"id": "Bench_Terrace_W", "kind": "stone_bench", "wx": -6.8, "wy": Y_NORTH_TERRACE, "wz": -15.5, "rot_deg": 90.0, "size": (1.9, 0.6, 0.5)},
    {"id": "Bench_Terrace_E", "kind": "stone_bench", "wx": 6.8, "wy": Y_NORTH_TERRACE, "wz": -15.5, "rot_deg": 90.0, "size": (1.9, 0.6, 0.5)},
    {"id": "StoneLantern_Terrace", "kind": "courtyard_lantern", "wx": -5.6, "wy": Y_NORTH_TERRACE, "wz": -10.8, "rot_deg": 0.0, "size": (0.7, 0.7, 2.2)},

    # ---- Distinct Side-Flank / Corner-Wall Props per Building (0 blocking doors, eaves, or back corridors!) ----
    # Merchant_Guild_Hall north wall flush tea table (leaves West Back Corridor unobstructed)
    {"id": "TeaTable_Teahouse_E", "kind": "tea_table", "wx": -25.6, "wy": Y_TOWN, "wz": -7.08, "rot_deg": 0.0, "size": (1.7, 1.5, 0.9)},
    # Merchant_Guild_Hall north-rear jars & ornamental potted greenery flush against north wall
    {"id": "Jars_Guild_W", "kind": "barrel_jars", "wx": -20.8, "wy": Y_TOWN, "wz": -6.88, "rot_deg": 0.0, "size": (1.4, 1.1, 1.0)},
    {"id": "Pot_Guild_L", "kind": "potted_greenery", "wx": -18.5, "wy": Y_TOWN, "wz": -6.65, "rot_deg": 0.0, "size": (0.8, 0.8, 1.1)},
    {"id": "Pot_Guild_R", "kind": "potted_greenery", "wx": -27.2, "wy": Y_TOWN, "wz": 2.35, "rot_deg": 0.0, "size": (0.8, 0.8, 1.1)},
    # Townhouse_W_Corner (rot=0, door South): North rear drying rack + potted greenery flush on north wall
    {"id": "DryingRack_W_Corner", "kind": "drying_rack", "wx": -11.4, "wy": Y_TOWN, "wz": -7.65, "rot_deg": 0.0, "size": (1.9, 0.8, 1.8)},
    {"id": "Pot_W_Corner", "kind": "potted_greenery", "wx": -13.2, "wy": Y_TOWN, "wz": -7.65, "rot_deg": 0.0, "size": (0.8, 0.8, 1.1)},
    # Townhouse_NW_1 rear courtyard bench (completely clear of BOTH main door & side arched gate)
    {"id": "Bench_NW_1", "kind": "stone_bench", "wx": -40.5, "wy": Y_TOWN, "wz": -19.55, "rot_deg": 0.0, "size": (1.9, 0.6, 0.5)},
    # Relay_Horse_Stable corral hitching post, north wall jars & stele beside West Gate
    {"id": "Hitch_Relay_W", "kind": "hitching_post", "wx": -41.2, "wy": Y_TOWN, "wz": 1.0, "rot_deg": 0.0, "size": (1.8, 0.8, 1.1)},
    {"id": "Jars_Relay_W", "kind": "barrel_jars", "wx": -42.2, "wy": Y_TOWN, "wz": -7.55, "rot_deg": 0.0, "size": (1.4, 1.1, 1.0)},
    {"id": "Stele_Relay_Monument", "kind": "relay_stele", "wx": -33.4, "wy": Y_TOWN, "wz": 1.8, "rot_deg": 0.0, "size": (1.6, 1.4, 3.2)},
    # Townhouse_NW_2 North wall drying rack & Row 2 courtyard jars
    {"id": "DryingRack_NW_2", "kind": "drying_rack", "wx": -15.4, "wy": Y_TOWN, "wz": -18.65, "rot_deg": 0.0, "size": (1.9, 0.8, 1.8)},
    {"id": "Jars_NW_2", "kind": "barrel_jars", "wx": -10.7, "wy": Y_TOWN, "wz": -21.55, "rot_deg": 0.0, "size": (1.4, 1.1, 1.0)},
    # Townhouse_E_Corner (rot=0, door South): North rear stone bench flush on wall + Rare Herb Bed in NE garden
    {"id": "Bench_E_Corner", "kind": "stone_bench", "wx": 11.4, "wy": Y_TOWN, "wz": -7.65, "rot_deg": 0.0, "size": (1.9, 0.6, 0.5)},
    {"id": "Herb_Patch_East", "kind": "herb_bed", "wx": 15.2, "wy": Y_TOWN, "wz": -21.2, "rot_deg": 0.0, "size": (2.4, 1.8, 0.9)},
    # Escort_Bureau_Hall (door X=+18.5): West front corner bonsai outside Doorway Clear Zone
    {"id": "Pot_Escort_R", "kind": "potted_greenery", "wx": 16.1, "wy": Y_TOWN, "wz": 1.25, "rot_deg": 0.0, "size": (0.8, 0.8, 1.1)},
    # Townhouse_E_Awning / Courtyard East Wing: wall-flush rear tea table, pot & NE rear herb bed
    {"id": "TeaTable_E_Awning", "kind": "tea_table", "wx": 31.18, "wy": Y_TOWN, "wz": -5.68, "rot_deg": 90.0, "size": (1.7, 1.5, 0.9)},
    {"id": "Pot_E_Courtyard", "kind": "potted_greenery", "wx": 42.68, "wy": Y_TOWN, "wz": -5.05, "rot_deg": 0.0, "size": (0.8, 0.8, 1.1)},
    {"id": "HerbBed_E_Courtyard", "kind": "herb_bed", "wx": 39.68, "wy": Y_TOWN, "wz": -20.6, "rot_deg": 0.0, "size": (2.4, 1.8, 0.9)},
    # Townhouse_NE_1 / NE_2: courtyard drying rack, East flank tea table & East front corner bonsai
    {"id": "DryingRack_NE_1", "kind": "drying_rack", "wx": 22.0, "wy": Y_TOWN, "wz": -17.8, "rot_deg": 0.0, "size": (1.9, 0.8, 1.8)},
    {"id": "Jars_NE_1", "kind": "barrel_jars", "wx": 19.5, "wy": Y_TOWN, "wz": -19.2, "rot_deg": 0.0, "size": (1.4, 1.1, 1.0)},
    {"id": "TeaTable_NE_2", "kind": "tea_table", "wx": 32.55, "wy": Y_TOWN, "wz": -18.0, "rot_deg": 0.0, "size": (1.7, 1.5, 0.9)},
    {"id": "Pot_NE_2", "kind": "potted_greenery", "wx": 30.6, "wy": Y_TOWN, "wz": -12.8, "rot_deg": 0.0, "size": (0.8, 0.8, 1.1)},
    # Townhouse_NE_Corner (rot=0, door South): East flank stone bench clear of footprint
    {"id": "Bench_NE_Corner", "kind": "stone_bench", "wx": 44.2, "wy": Y_TOWN, "wz": -14.8, "rot_deg": 90.0, "size": (1.9, 0.6, 0.5)},

    # ---- Ferry L-Pier Bollards & Stone Lanterns (Y = -0.85m) ----
    {"id": "Bollard_Stem_SW", "kind": "mooring_bollard", "wx": -1.55, "wy": Y_PIER_DECK, "wz": 20.7, "rot_deg": 0.0, "size": (0.45, 0.45, 0.95)},
    {"id": "Bollard_Wing_TipN", "kind": "mooring_bollard", "wx": 14.5, "wy": Y_PIER_DECK, "wz": 17.85, "rot_deg": 0.0, "size": (0.45, 0.45, 0.95)},
    {"id": "Bollard_Wing_TipS", "kind": "mooring_bollard", "wx": 14.5, "wy": Y_PIER_DECK, "wz": 20.75, "rot_deg": 0.0, "size": (0.45, 0.45, 0.95)},
    {"id": "Lantern_Pier_Mid", "kind": "courtyard_lantern", "wx": -1.55, "wy": Y_PIER_DECK, "wz": 17.5, "rot_deg": 0.0, "size": (0.7, 0.7, 2.2)},
    {"id": "Lantern_Pier_East", "kind": "courtyard_lantern", "wx": 5.5, "wy": Y_PIER_DECK, "wz": 17.85, "rot_deg": 0.0, "size": (0.7, 0.7, 2.2)},
)

# Sparse Coastal Willows + Terrace Peach Blossoms + Courtyard Pines (>= 4m apart, 0 doorway intrusion)
TREE_PLACEMENTS: Tuple[Dict[str, Any], ...] = (
    # South Waterfront Sparse Weeping Willows (4 planters along seawall leaving sea vistas wide open)
    {"id": "Willow_WF_W1", "kind": "willow", "wx": -37.5, "wy": Y_TOWN, "wz": 12.4, "scale": 1.00},
    {"id": "Willow_WF_W2", "kind": "willow", "wx": -19.8, "wy": Y_TOWN, "wz": 12.4, "scale": 0.98},
    {"id": "Willow_WF_E1", "kind": "willow", "wx": 16.55, "wy": Y_TOWN, "wz": 12.4, "scale": 1.00},
    {"id": "Willow_WF_E2", "kind": "willow", "wx": 35.0, "wy": Y_TOWN, "wz": 12.4, "scale": 0.98},
    # North Scenic Terrace & Plaza Flank Peach Blossoms (Row 2 flank courtyards, 0 corridor block)
    {"id": "Peach_NT_NW", "kind": "peach", "wx": -6.4, "wy": Y_NORTH_TERRACE, "wz": -18.8, "scale": 0.96},
    {"id": "Peach_NT_NE", "kind": "peach", "wx": 6.4, "wy": Y_NORTH_TERRACE, "wz": -18.8, "scale": 0.96},
    {"id": "Peach_Plaza_NW", "kind": "peach", "wx": -11.5, "wy": Y_TOWN, "wz": -14.5, "scale": 0.98},
    {"id": "Peach_Plaza_NE", "kind": "peach", "wx": 11.25, "wy": Y_TOWN, "wz": -14.5, "scale": 0.90},
    # Row 2 Courtyard & North Wall Ancient Pines (flush against North Wall, 0 pockets & 0 corridor intrusion)
    {"id": "Pine_NW_Wall", "kind": "pine", "wx": -42.2, "wy": Y_TOWN, "wz": -21.4, "scale": 1.02},
    {"id": "Pine_W_Gate", "kind": "pine", "wx": -36.80, "wy": Y_TOWN, "wz": -21.4, "scale": 0.98},
    {"id": "Pine_Relay_Yard", "kind": "pine", "wx": -17.8, "wy": Y_TOWN, "wz": -21.4, "scale": 0.96},
    {"id": "Pine_NE_Alley", "kind": "pine", "wx": 22.0, "wy": Y_TOWN, "wz": -21.4, "scale": 0.98},
    {"id": "Pine_NE_Wall", "kind": "pine", "wx": 34.5, "wy": Y_TOWN, "wz": -21.4, "scale": 1.02},
)


# ==============================================================================
# PURE TOWN GAMEPLAY ANCHORS (2 NPCs + PORTALS + RELAY + HARBOR + 3 GATHER NODES)
# ==============================================================================
GAMEPLAY_ANCHORS: Tuple[Dict[str, Any], ...] = (
    {"id": "spawn", "kind": "spawn", "wx": 0.0, "wy": Y_TOWN, "wz": 6.0},
    {"id": "portal_gia_hung_to_thanh_phong", "kind": "portal", "wx": -45.2, "wy": Y_TOWN, "wz": 6.9},
    {"id": "portal_gia_hung_to_road_so_cap", "kind": "portal", "wx": 45.2, "wy": Y_TOWN, "wz": 6.9},
    {"id": "relay_town_gia_hung", "kind": "relay", "wx": -36.4, "wy": Y_TOWN, "wz": 3.0},
    {"id": "ferry_harbor_gia_hung", "kind": "harbor", "wx": 10.5, "wy": Y_PIER_DECK, "wz": 19.3},
    {"id": "npc_gia_hung_merchant", "kind": "npc", "wx": -21.1, "wy": Y_TOWN, "wz": 2.5},
    {"id": "npc_master_earth", "kind": "npc", "wx": 21.6, "wy": Y_TOWN, "wz": 2.2},
    {"id": "node_gia_hung_escort_post_unlimited", "kind": "node", "wx": -7.978, "wy": Y_TOWN, "wz": 5.895},
    {"id": "node_gia_hung_hearth_unlimited", "kind": "node", "wx": 2.804, "wy": Y_TOWN, "wz": 8.489},
    {"id": "node_gia_hung_rare_herb_contested", "kind": "node", "wx": 6.130, "wy": Y_TOWN, "wz": -3.748},
)

HERO_MANNEQUIN_POSES: Tuple[Dict[str, Any], ...] = (
    {"id": "Hero_CentralPlaza", "wx": 0.0, "wy": Y_TOWN, "wz": 4.2, "yaw_deg": 180.0},
    {"id": "Hero_Waterfront", "wx": 0.0, "wy": Y_PIER_DECK, "wz": 19.3, "yaw_deg": 35.0},
    {"id": "Hero_WestAvenue", "wx": -34.0, "wy": Y_TOWN, "wz": 6.9, "yaw_deg": -90.0},
    {"id": "Hero_EastAvenue", "wx": 34.0, "wy": Y_TOWN, "wz": 6.9, "yaw_deg": 90.0},
)


# ==============================================================================
# SOLID COLLIDER REGISTRY, DOORWAY CLEAR ZONE VALIDATOR & 0.25m BFS AUDIT
# ==============================================================================
def collect_solid_colliders() -> List[Dict[str, Any]]:
    solids: List[Dict[str, Any]] = []
    for b in BUILDING_PLACEMENTS:
        for idx, box in enumerate(b["solid_boxes"]):
            solids.append(
                {
                    "id": f"{b['id']}#{idx}",
                    "owner_id": b["id"],
                    "kind": "building",
                    "bounds": box,
                    "y": b["wy"],
                }
            )
    for s in SAMPAN_PLACEMENTS:
        solids.append(
            {
                "id": s["id"],
                "owner_id": s["id"],
                "kind": "boat",
                "bounds": s["solid_box"],
                "y": s["wy"],
            }
        )
    for w in WALL_SEGMENTS:
        solids.append(
            {
                "id": w["id"],
                "owner_id": w["id"],
                "kind": w["style"],
                "bounds": w["bounds"],
                "y": w["y"],
            }
        )
    for p in PROP_PLACEMENTS:
        sx, sz, _sy = p["size"]
        rsx, rsz = rotate_box_dims(sx, sz, p["rot_deg"])
        solids.append(
            {
                "id": p["id"],
                "owner_id": p["id"],
                "kind": p["kind"],
                "bounds": aabb_from_center(p["wx"], p["wz"], rsx, rsz),
                "y": p["wy"],
            }
        )
    for t in TREE_PLACEMENTS:
        span = URBAN_PLANTER_FOOTPRINT_M
        solids.append(
            {
                "id": t["id"],
                "owner_id": t["id"],
                "kind": f"tree_{t['kind']}",
                "bounds": aabb_from_center(t["wx"], t["wz"], span, span),
                "y": t["wy"],
            }
        )
    return solids


def compute_stall_vendor_stand_pos(
    stall: Dict[str, Any],
    offset_m: float = VENDOR_STAND_OFFSET_M,
) -> Tuple[float, float]:
    """Computes vendor standing point behind a market stall (opposite its front facing)."""
    yaw = math.radians(float(stall["rot_deg"]))
    bx = -math.sin(yaw)
    bz = -math.cos(yaw)
    return (round(float(stall["wx"]) + bx * offset_m, 4), round(float(stall["wz"]) + bz * offset_m, 4))


def validate_doorway_clear_zones(
    solids: Sequence[Dict[str, Any]],
    *,
    fwd_clear_m: float = DOORWAY_CLEAR_FWD_M,
    half_lat_m: float = DOORWAY_CLEAR_HALF_LAT_M,
) -> List[Dict[str, Any]]:
    """
    Doorway Clear Zone Validator:
    Forwards from every building entrance (fwd in [0.05, fwd_clear_m], |lat| <= half_lat_m),
    forbids ANY prop, market stall, tree, lantern, wall, or other building from obstructing it.
    """
    intruders: List[Dict[str, Any]] = []
    for b in BUILDING_PLACEMENTS:
        for door_idx, frame in enumerate(compute_building_doorway_frames(b)):
            dwx, dwz = frame["door_wx"], frame["door_wz"]
            fx, fz = frame["fwd_x"], frame["fwd_z"]
            lx, lz = frame["lat_x"], frame["lat_z"]
            eff_fwd_m = fwd_clear_m
            if b["id"] == "Ferry_Dock_Pavilion" and fz > 0.5:
                # Harbor overlook stops cleanly at the seawall kerb edge (Z=13.60)
                eff_fwd_m = min(fwd_clear_m, max(0.05, 13.55 - dwz))
            for s in solids:
                if s.get("owner_id") == b["id"]:
                    continue
                if abs(float(s["y"]) - frame["wy"]) > 0.4:
                    continue
                bx0, bx1, bz0, bz1 = s["bounds"]
                hit = False
                for fi in range(17):
                    f_val = 0.05 + (eff_fwd_m - 0.05) * (fi / 16.0)
                    for li in range(13):
                        l_val = -half_lat_m + 2.0 * half_lat_m * (li / 12.0)
                        px = dwx + f_val * fx + l_val * lx
                        pz = dwz + f_val * fz + l_val * lz
                        if bx0 + 1e-4 < px < bx1 - 1e-4 and bz0 + 1e-4 < pz < bz1 - 1e-4:
                            hit = True
                            break
                    if hit:
                        break
                if not hit:
                    for ix in range(5):
                        px = bx0 + (bx1 - bx0) * (ix / 4.0)
                        for iz in range(5):
                            pz = bz0 + (bz1 - bz0) * (iz / 4.0)
                            dx, dz = px - dwx, pz - dwz
                            fwd = dx * fx + dz * fz
                            lat = dx * lx + dz * lz
                            if 0.05 < fwd < eff_fwd_m - 1e-4 and abs(lat) < half_lat_m - 1e-4:
                                hit = True
                                break
                        if hit:
                            break
                if hit:
                    intruders.append(
                        {
                            "building": f"{b['id']}#door{door_idx}",
                            "door": [round(dwx, 2), round(dwz, 2)],
                            "intruder": s["id"],
                            "intruder_kind": s["kind"],
                            "intruder_bounds": s["bounds"],
                        }
                    )
    return intruders


def is_cell_walkable(wx: float, wz: float, solids: Sequence[Dict[str, Any]]) -> bool:
    if not (PLAYABLE_MIN_X <= wx <= PLAYABLE_MAX_X and PLAYABLE_MIN_Z <= wz <= PLAYABLE_MAX_Z):
        return False
    # Clamp exterior edges outside city walls except inside the open West/East Gatehouse corridors
    if (wx < WALL_WEST_X or wx > WALL_EAST_X) and not (GATE_OPEN_Z0 <= wz <= GATE_OPEN_Z1):
        return False
    if is_water_at(wx, wz):
        return False

    # Prevent stepping directly off North Terrace cliff rim except at Grand Staircase
    nx0, nx1, nz0, nz1 = NORTH_TERRACE_BOUNDS
    sx0, sx1, sz0, sz1 = GRAND_STAIR_BOUNDS
    in_stair = (sx0 <= wx <= sx1) and (sz0 <= wz <= sz1)
    if not in_stair:
        if (nx0 - HERO_BODY_RADIUS_M <= wx <= nx1 + HERO_BODY_RADIUS_M) and (
            nz0 - HERO_BODY_RADIUS_M <= wz <= nz1 + HERO_BODY_RADIUS_M
        ):
            on_inner_terrace = (
                (nx0 + HERO_BODY_RADIUS_M <= wx <= nx1 - HERO_BODY_RADIUS_M)
                and (nz0 + HERO_BODY_RADIUS_M <= wz <= nz1 - HERO_BODY_RADIUS_M)
            )
            near_stair_mouth = (sx0 <= wx <= sx1) and abs(wz - nz1) <= 0.6
            if not on_inner_terrace and not near_stair_mouth:
                return False

    # Enforce seawall edge & L-pier deck lip clearance smoothly across L-elbow
    if wz > SOUTH_SEAWALL_Z - HERO_BODY_RADIUS_M:
        on_landing = in_box_2d(wx, wz, LANDING_STAIR_BOUNDS, pad=0.0)
        if not on_landing:
            if not is_on_ferry_pier(wx, wz):
                return False
            for dx in (-HERO_BODY_RADIUS_M, 0.0, HERO_BODY_RADIUS_M):
                for dz in (-HERO_BODY_RADIUS_M, 0.0, HERO_BODY_RADIUS_M):
                    if dx == 0.0 and dz == 0.0:
                        continue
                    px, pz = wx + dx, wz + dz
                    if pz > SOUTH_SEAWALL_Z and not is_on_ferry_pier(px, pz) and not in_box_2d(px, pz, LANDING_STAIR_BOUNDS):
                        return False

    for s in solids:
        bx0, bx1, bz0, bz1 = s["bounds"]
        south_pad = (
            SOUTH_FACE_CLEAR_M
            if s["kind"] in ("building", "city_wall", "courtyard_wall", "alley_wall", "terrace_rail", "terrace_pier", "stair_balustrade")
            or str(s["kind"]).startswith("tree_")
            else HERO_BODY_RADIUS_M
        )
        if (bx0 - HERO_BODY_RADIUS_M) <= wx <= (bx1 + HERO_BODY_RADIUS_M) and (bz0 - HERO_BODY_RADIUS_M) <= wz <= (bz1 + south_pad):
            return False
    return True


def run_layout_audit() -> Dict[str, Any]:
    solids = collect_solid_colliders()

    # 1. Non-overlapping AABB check across all solids + pavilion interior exclusion + minimum pairwise tree spacing
    overlaps: List[Dict[str, Any]] = []
    for i in range(len(solids)):
        a = solids[i]
        for j in range(i + 1, len(solids)):
            b = solids[j]
            if boxes_overlap_2d(a["bounds"], b["bounds"], eps=1e-3):
                overlaps.append({"a": a["id"], "b": b["id"], "a_bounds": a["bounds"], "b_bounds": b["bounds"]})

    # Forbid any non-pavilion prop/lantern/tree inside Ferry_Dock_Pavilion interior span (exempt Landing_Cheek_*)
    ferry_b = next(b for b in BUILDING_PLACEMENTS if b["id"] == "Ferry_Dock_Pavilion")
    ferry_span = aabb_from_center(float(ferry_b["wx"]), float(ferry_b["wz"]), 5.45, 2.85)
    for s in solids:
        if s.get("owner_id") == "Ferry_Dock_Pavilion" or str(s["id"]).startswith("Landing_Cheek_"):
            continue
        if boxes_overlap_2d(s["bounds"], ferry_span, eps=1e-3):
            overlaps.append({"a": "Ferry_Dock_Pavilion#interior", "b": s["id"], "a_bounds": ferry_span, "b_bounds": s["bounds"]})

    for i in range(len(TREE_PLACEMENTS)):
        ti = TREE_PLACEMENTS[i]
        for j in range(i + 1, len(TREE_PLACEMENTS)):
            tj = TREE_PLACEMENTS[j]
            dist = math.hypot(float(ti["wx"]) - float(tj["wx"]), float(ti["wz"]) - float(tj["wz"]))
            if dist < 4.0:
                overlaps.append({"a": ti["id"], "b": tj["id"], "tree_dist_m": round(dist, 3)})

    # 2. Grand Central Sightline & Pier Landing Sightline check
    sightline_intruders: List[str] = []
    for s in solids:
        if boxes_overlap_2d(s["bounds"], SIGHTLINE_CORRIDOR, eps=1e-3) or any(
            boxes_overlap_2d(s["bounds"], corr, eps=1e-3) for corr in PIER_SIGHTLINE_CORRIDORS
        ):
            sightline_intruders.append(s["id"])

    # 3. Doorway Clear Zone Validator
    doorway_intruders = validate_doorway_clear_zones(solids)

    # 4. Stall orientation check (South promenade stalls face north/180 deg into avenue; North/square stalls never face north)
    bad_stall_orientations: List[str] = []
    for p in PROP_PLACEMENTS:
        if p["kind"] != "market_stall":
            continue
        is_north_facing = abs(((float(p["rot_deg"]) % 360.0) - 180.0)) < 1.0
        if float(p["wz"]) > MAIN_AVE_Z1:
            if not is_north_facing:
                bad_stall_orientations.append(f"{p['id']}@south_must_face_north")
        elif is_north_facing:
            bad_stall_orientations.append(f"{p['id']}@north_must_not_face_north")

    # 5. 0.25m Walkability Grid + 4-way BFS from spawn (vertex-aligned to heightfield.json)
    nx = int(round(WORLD_W / WALK_GRID_STEP_M)) + 1
    nz = int(round(WORLD_D / WALK_GRID_STEP_M)) + 1

    def cell_center(ix: int, iz: int) -> Tuple[float, float]:
        return (
            WORLD_MIN_X + ix * WALK_GRID_STEP_M,
            WORLD_MIN_Z + iz * WALK_GRID_STEP_M,
        )

    def world_to_cell(wx: float, wz: float) -> Tuple[int, int]:
        ix = int(clamp(round((wx - WORLD_MIN_X) / WALK_GRID_STEP_M), 0, nx - 1))
        iz = int(clamp(round((wz - WORLD_MIN_Z) / WALK_GRID_STEP_M), 0, nz - 1))
        return ix, iz

    walkable = [[False] * nx for _ in range(nz)]
    heights = [[0.0] * nx for _ in range(nz)]
    walkable_count = 0
    for iz in range(nz):
        for ix in range(nx):
            wx, wz = cell_center(ix, iz)
            heights[iz][ix] = sample_height(wx, wz)
            ok = is_cell_walkable(wx, wz, solids)
            walkable[iz][ix] = ok
            if ok:
                walkable_count += 1

    spawn_anchor = next(a for a in GAMEPLAY_ANCHORS if a["id"] == "spawn")
    sx, sz = world_to_cell(spawn_anchor["wx"], spawn_anchor["wz"])
    visited = [[False] * nx for _ in range(nz)]
    reachable_count = 0
    if walkable[sz][sx]:
        q: deque[Tuple[int, int]] = deque([(sx, sz)])
        visited[sz][sx] = True
        while q:
            cx, cz = q.popleft()
            reachable_count += 1
            cy = heights[cz][cx]
            for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx_i, nz_i = cx + dx, cz + dz
                if 0 <= nx_i < nx and 0 <= nz_i < nz and not visited[nz_i][nx_i] and walkable[nz_i][nx_i]:
                    if abs(heights[nz_i][nx_i] - cy) <= MAX_STEP_DELTA_M:
                        visited[nz_i][nx_i] = True
                        q.append((nx_i, nz_i))

    # 6. Anchor reachability & clearance measurement
    anchor_results: List[Dict[str, Any]] = []
    unreachable_anchors: List[str] = []
    for a in GAMEPLAY_ANCHORS:
        ax, az = world_to_cell(a["wx"], a["wz"])
        is_walk = walkable[az][ax]
        is_reach = visited[az][ax]
        min_clear = 999.0
        for s in solids:
            bx0, bx1, bz0, bz1 = s["bounds"]
            dx = max(bx0 - a["wx"], 0.0, a["wx"] - bx1)
            dz = max(bz0 - a["wz"], 0.0, a["wz"] - bz1)
            min_clear = min(min_clear, math.hypot(dx, dz))
        if not is_reach:
            unreachable_anchors.append(a["id"])
        anchor_results.append(
            {
                "id": a["id"],
                "kind": a["kind"],
                "pos": [a["wx"], a["wy"], a["wz"]],
                "sampled_y": round(sample_height(a["wx"], a["wz"]), 3),
                "walkable": is_walk,
                "reachable": is_reach,
                "min_clearance_m": round(min_clear, 3),
            }
        )

    # 7. Water, Bridge & Hero Mannequin Hard Rule checks
    interior_water_cells = 0
    for iz in range(nz):
        for ix in range(nx):
            wx, wz = cell_center(ix, iz)
            if wz < SOUTH_SEAWALL_Z and is_water_at(wx, wz):
                interior_water_cells += 1

    bridge_ids = [
        obj["id"]
        for obj in (*BUILDING_PLACEMENTS, *WALL_SEGMENTS, *PROP_PLACEMENTS)
        if "bridge" in obj["id"].lower() or "bridge" in obj.get("slot", obj.get("kind", "")).lower()
    ]
    for hm in HERO_MANNEQUIN_POSES:
        hx, hz = world_to_cell(hm["wx"], hm["wz"])
        if not visited[hz][hx]:
            unreachable_anchors.append(hm["id"])

    stalls = [p for p in PROP_PLACEMENTS if p["kind"] == "market_stall"]
    vendor_stands: List[Dict[str, Any]] = []
    blocked_vendor_stands: List[str] = []
    for st in stalls:
        vx, vz = compute_stall_vendor_stand_pos(st, VENDOR_STAND_OFFSET_M)
        all_ok = True
        for off in VENDOR_STAND_PROBE_OFFSETS_M:
            px, pz = compute_stall_vendor_stand_pos(st, off)
            cx, cz = world_to_cell(px, pz)
            if not (walkable[cz][cx] and visited[cz][cx]):
                all_ok = False
                break
        if not all_ok:
            blocked_vendor_stands.append(st["id"])
        vendor_stands.append(
            {
                "id": st["id"],
                "vendor_stand_pos": [vx, vz],
                "walkable_all_offsets": all_ok,
            }
        )

    # 8. Continuous >= 2.0m unobstructed corridor check for West/East Back Corridors & 2 Avenue Entry Alleys
    def max_contiguous_walk_span_z(ix: int, z_lo: float, z_hi: float) -> Tuple[float, Optional[Tuple[float, float]]]:
        iz0 = max(0, int(math.ceil((z_lo - WORLD_MIN_Z) / WALK_GRID_STEP_M)))
        iz1 = min(nz - 1, int(math.floor((z_hi - WORLD_MIN_Z) / WALK_GRID_STEP_M)))
        best_len, best_span = 0.0, None
        run_start: Optional[int] = None
        for iz in range(iz0, iz1 + 1):
            if visited[iz][ix]:
                if run_start is None:
                    run_start = iz
            else:
                if run_start is not None:
                    span_len = (iz - 1 - run_start) * WALK_GRID_STEP_M
                    if span_len > best_len:
                        best_len = span_len
                        best_span = (WORLD_MIN_Z + run_start * WALK_GRID_STEP_M, WORLD_MIN_Z + (iz - 1) * WALK_GRID_STEP_M)
                    run_start = None
        if run_start is not None:
            span_len = (iz1 - run_start) * WALK_GRID_STEP_M
            if span_len > best_len:
                best_len = span_len
                best_span = (WORLD_MIN_Z + run_start * WALK_GRID_STEP_M, WORLD_MIN_Z + iz1 * WALK_GRID_STEP_M)
        return best_len, best_span

    def max_contiguous_walk_span_x(iz: int, x_lo: float, x_hi: float) -> float:
        ix0 = max(0, int(math.ceil((x_lo - WORLD_MIN_X) / WALK_GRID_STEP_M)))
        ix1 = min(nx - 1, int(math.floor((x_hi - WORLD_MIN_X) / WALK_GRID_STEP_M)))
        best_len, run_start = 0.0, None
        for ix in range(ix0, ix1 + 1):
            if visited[iz][ix]:
                if run_start is None:
                    run_start = ix
            else:
                if run_start is not None:
                    best_len = max(best_len, (ix - 1 - run_start) * WALK_GRID_STEP_M)
                    run_start = None
        if run_start is not None:
            best_len = max(best_len, (ix1 - run_start) * WALK_GRID_STEP_M)
        return best_len

    corridor_failures: List[str] = []
    for label, x_lo, x_hi, z_lo, z_hi in (
        ("west_back_corridor", -43.0, -10.5, -12.5, -6.5),
        ("east_back_corridor", 10.0, 42.5, -12.5, -5.8),
    ):
        ix0 = int(round((x_lo - WORLD_MIN_X) / WALK_GRID_STEP_M))
        ix1 = int(round((x_hi - WORLD_MIN_X) / WALK_GRID_STEP_M))
        prev_span: Optional[Tuple[float, float]] = None
        for ix in range(ix0, ix1 + 1):
            wx = WORLD_MIN_X + ix * WALK_GRID_STEP_M
            span_m, span_rng = max_contiguous_walk_span_z(ix, z_lo, z_hi)
            if span_m < 2.0 or span_rng is None:
                corridor_failures.append(f"{label}@x={wx:.2f}:width={span_m:.2f}m<2.0m")
                break
            if prev_span is not None:
                overlap_m = min(prev_span[1], span_rng[1]) - max(prev_span[0], span_rng[0])
                if overlap_m < 1.25:
                    corridor_failures.append(f"{label}@x={wx:.2f}:step_overlap={overlap_m:.2f}m<1.25m")
                    break
            prev_span = span_rng

    for label, z_lo, z_hi, x_lo, x_hi in (
        ("west_alley_entry", -10.25, 6.0, -32.2, -28.4),
        ("east_alley_entry", -9.25, 6.0, 24.0, 27.8),
    ):
        iz0 = int(round((z_lo - WORLD_MIN_Z) / WALK_GRID_STEP_M))
        iz1 = int(round((z_hi - WORLD_MIN_Z) / WALK_GRID_STEP_M))
        for iz in range(iz0, iz1 + 1):
            wz = WORLD_MIN_Z + iz * WALK_GRID_STEP_M
            span_m = max_contiguous_walk_span_x(iz, x_lo, x_hi)
            if span_m < 2.0:
                corridor_failures.append(f"{label}@z={wz:.2f}:width={span_m:.2f}m<2.0m")
                break

    hero_building_slots = sorted({b["slot"] for b in BUILDING_PLACEMENTS if b["category"] == "hero"})
    return {
        "zone_id": "town_gia_hung",
        "px_per_m": PX_PER_M,
        "world_bounds_m": {"minX": WORLD_MIN_X, "maxX": WORLD_MAX_X, "minZ": WORLD_MIN_Z, "maxZ": WORLD_MAX_Z},
        "playable_bounds_m": {"minX": PLAYABLE_MIN_X, "maxX": PLAYABLE_MAX_X, "minZ": PLAYABLE_MIN_Z, "maxZ": PLAYABLE_MAX_Z},
        "elevations_m": {
            "main_town": Y_TOWN,
            "north_terrace": Y_NORTH_TERRACE,
            "pier_deck": Y_PIER_DECK,
            "south_lake": Y_SOUTH_LAKE,
        },
        "hero_building_slots": hero_building_slots,
        "hero_building_slot_count": len(hero_building_slots),
        "building_instance_count": len(BUILDING_PLACEMENTS),
        "stall_count": len(stalls),
        "stall_varieties": len({s["stall_variant"] for s in stalls}),
        "north_facing_stalls": bad_stall_orientations,
        "corridor_failures": corridor_failures,
        "vendor_stand_count": len(vendor_stands),
        "blocked_vendor_stands": blocked_vendor_stands,
        "vendor_stands": vendor_stands,
        "pedestrian_count": TOWN_PEDESTRIAN_COUNT,
        "npc_count": sum(1 for a in GAMEPLAY_ANCHORS if a["kind"] == "npc"),
        "solid_collider_count": len(solids),
        "overlap_count": len(overlaps),
        "overlaps": overlaps,
        "sightline_corridor": list(SIGHTLINE_CORRIDOR),
        "sightline_intruders": sightline_intruders,
        "doorway_intruder_count": len(doorway_intruders),
        "doorway_intruders": doorway_intruders,
        "central_water_count": interior_water_cells,
        "arch_bridge_count": len(bridge_ids),
        "grid_resolution_m": WALK_GRID_STEP_M,
        "bfs_walkable_cells": walkable_count,
        "bfs_reachable_cells": reachable_count,
        "anchor_count": len(anchor_results),
        "unreachable_anchors": unreachable_anchors,
        "anchors": anchor_results,
    }


if __name__ == "__main__":
    import json

    report = run_layout_audit()
    print(json.dumps({k: v for k, v in report.items() if k not in ("anchors", "vendor_stands")}, indent=2))
    print(f"Anchors verified: {report['anchor_count']}, unreachable: {report['unreachable_anchors']}")
    print(f"Vendor stands verified: {report['vendor_stand_count']}, blocked: {report['blocked_vendor_stands']}")
    if (
        report["overlap_count"] > 0
        or report["doorway_intruder_count"] > 0
        or report["sightline_intruders"]
        or report["north_facing_stalls"]
        or report["corridor_failures"]
        or report["unreachable_anchors"]
        or report["blocked_vendor_stands"]
    ):
        raise SystemExit(1)
    if report["bfs_walkable_cells"] != report["bfs_reachable_cells"]:
        raise SystemExit(f"Disconnected pockets detected: {report['bfs_walkable_cells']} walkable vs {report['bfs_reachable_cells']} reachable")
