#!/usr/bin/env python3
"""
Build Map 2: `road_so_cap_giang_nam` (`road_so_cap_giang_nam`, 104 x 68 m -> 4784 x 1939 px @ 46.0x28.52 px/m).
Generates:
  1. public/assets/ws3d/original_zones/road_so_cap_giang_nam/{landscape.glb,scene.json,heightfield.json,splat.png}
  2. src/data/maps/road_so_cap_giang_nam.bundle.json & src/data/maps/roadSoCapZoneManifest.ts
  3. public/assets/ws3d/maps/road_so_cap_giang_nam/scene3d.json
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

ZONE_ID = "road_so_cap_giang_nam"
SLUG = "road_so_cap_giang_nam"

WORLD_MIN_X = -52.0
WORLD_MAX_X = 52.0
WORLD_MIN_Z = -34.0
WORLD_MAX_Z = 34.0
WORLD_W = 104.0
WORLD_D = 68.0
ZONE_W_PX = 4784
ZONE_H_PX = 1939

# Spawn on safe open western Imperial Highway (center (0,0) -> (2392, 970))
SPAWN_WX = -18.0
SPAWN_WZ = 4.0
SAFE_SPAWN_PX = (1564, 1083)

MAPPER = utils.ZoneCoordMapper(
    world_min_x=WORLD_MIN_X,
    world_max_x=WORLD_MAX_X,
    world_min_z=WORLD_MIN_Z,
    world_max_z=WORLD_MAX_Z,
    playable_min_x=-46.0,
    playable_max_x=46.0,
    playable_min_z=-28.0,
    playable_max_z=28.0,
    zone_w_px=ZONE_W_PX,
    zone_h_px=ZONE_H_PX,
    spawn_wx=SPAWN_WX,
    spawn_wz=SPAWN_WZ,
    safe_spawn_x=SAFE_SPAWN_PX[0],
    safe_spawn_y=SAFE_SPAWN_PX[1],
)
MAPPER.validate_margin()

WATER_SURFACE_Y = -0.22
# Winding Jade Valley river NNE -> SSW: (wx, wz, half_water_width, bank_feather)
STREAM_POLY: Sequence[Tuple[float, float, float, float]] = (
    (-5.5, -29.5, 2.25, 1.35),
    (-2.8, -18.0, 2.25, 1.35),
    (0.4, -4.0, 2.20, 1.35),
    (1.5, 4.0, 2.30, 1.35),     # Spanned cleanly by E-W highway stone bridge
    (4.2, 16.0, 2.30, 1.35),
    (8.0, 34.0, 2.40, 1.40),
)

# East-West cm_flat_plank_bridge crossing river at (1.5, 4.0)
BRIDGE_WX = 1.5
BRIDGE_WY = -0.76
BRIDGE_WZ = 4.0
BRIDGE_SCALE = (1.44, 1.0, 1.06)
BRIDGE_DECK_HALF_X = 4.85
BRIDGE_DECK_HALF_Z = 1.60

# Portals (exact canonical IDs & targetZones)
PORTALS_WORLD = [
    ("portal_road_to_gia_hung", -43.0, 4.0, "west", "town_gia_hung", {"x": 4291, "y": 1212}, "portals.road_to_gia_hung"),
    ("portal_road_to_vo_dang", -22.0, -24.5, "north", "foot_vo_dang", {"x": 1564, "y": 1426}, "portals.road_so_cap_to_vo_dang"),
    ("portal_road_to_thieu_lam", 18.0, -24.5, "north", "foot_thieu_lam", {"x": 1564, "y": 1426}, "portals.road_so_cap_to_thieu_lam"),
    ("portal_road_to_cai_bang", -10.0, 24.5, "south", "sect_cai_bang", {"x": 2195, "y": 1898}, "portals.road_so_cap_to_cai_bang"),
    ("portal_road_to_lac_duong", 43.0, 4.0, "east", "town_lac_duong", {"x": 598, "y": 1198}, "portals.road_to_lac_duong"),
]

# Compact SE Co Long Dich Tram + Timber Clearing + Scheduled Stele
RELAY_POS = (22.5, 13.5)
WOOD_NODE_POS = (-26.0, 17.0)
RQ_COM_02_POS = (-19.5, -1.5)
CONVOY_WAYPOINTS_W = [(-38.0, 4.0), (-12.0, 4.0), (14.0, 4.0), (39.5, 4.0)]

# 5 Fortified Co Long Bandit Ambush Spawns matching wave1Mobs.ts IDs
BANDIT_CAMPS = {
    "spawn_road_so_cap_vanguard": {"pos": (-29.5, -11.5), "patrol": [(-31.0, -11.0), (-28.0, -12.0)]},
    "spawn_bandit_ambush_2": {"pos": (6.0, -15.5), "patrol": [(4.5, -14.8), (7.5, -16.2)]},
    "spawn_bandit_ambush_3": {"pos": (31.0, -14.5), "patrol": [(29.5, -14.0), (32.5, -15.0)]},
    "spawn_bandit_ambush_1": {"pos": (21.5, -3.5), "patrol": [(20.0, -3.0), (23.0, -4.0)]},
    "spawn_road_so_cap_assassin": {"pos": (34.0, 17.5), "patrol": [(32.5, 17.0), (35.5, 18.0)]},
}


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / ((edge1 - edge0) or 1e-6)))
    return t * t * (3.0 - 2.0 * t)


def _dist_seg(px: float, pz: float, ax: float, az: float, bx: float, bz: float) -> float:
    dx, dz = bx - ax, bz - az
    l2 = dx * dx + dz * dz
    if l2 <= 1e-8:
        return math.hypot(px - ax, pz - az)
    t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / l2))
    return math.hypot(px - (ax + t * dx), pz - (az + t * dz))


def stream_profile(wx: float, wz: float) -> Tuple[float, float, float]:
    best_d, best_hw, best_fw = 1e9, 2.2, 1.35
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


def bridge_deck_y(wx: float) -> float:
    return 0.04


def perimeter_hill_y(wx: float, wz: float) -> float:
    """Gentle rolling outer valley foothills along extreme borders (keeps north mountain vista open & framed)."""
    h = 0.0
    if wz < -28.0:
        h = max(h, 1.15 * _smoothstep(-28.0, -33.5, wz))
    if wz > 28.5:
        h = max(h, 1.45 * _smoothstep(28.5, 33.8, wz))
    if wx < -46.2:
        h = max(h, 2.1 * _smoothstep(-46.2, -51.8, wx))
    if wx > 46.2:
        h = max(h, 2.1 * _smoothstep(46.2, 51.8, wx))
    # Subtle NE & NW rolling knolls well inside gentle slope budget (rise 0.9m over 11m span -> <= 0.03m/step)
    for kx, kz, rad, pk in ((-35.0, -22.5, 11.0, 0.95), (36.5, -22.0, 11.5, 1.05)):
        d = math.hypot(wx - kx, wz - kz)
        if d < rad:
            h = max(h, pk * (1.0 - _smoothstep(2.0, rad, d)))
    return round(h, 4)


def stream_bed_y(wx: float, wz: float, base_h: float) -> float:
    if wz < -31.5:
        return base_h
    d, hw, fw = stream_profile(wx, wz)
    if d >= hw + fw:
        return base_h
    w = 1.0 - _smoothstep(max(0.45, hw * 0.48), hw + fw, d)
    if wz < -27.5:
        w *= 1.0 - _smoothstep(-27.5, -31.5, wz)
    depth = -0.96
    return round(base_h * (1.0 - w) + depth * w, 4)


def sample_terrain_mesh_height(wx: float, wz: float) -> float:
    base_h = perimeter_hill_y(wx, wz)
    return round(stream_bed_y(wx, wz, base_h), 4)


def sample_height(wx: float, wz: float) -> float:
    if (
        BRIDGE_WX - BRIDGE_DECK_HALF_X <= wx <= BRIDGE_WX + BRIDGE_DECK_HALF_X
        and BRIDGE_WZ - BRIDGE_DECK_HALF_Z <= wz <= BRIDGE_WZ + BRIDGE_DECK_HALF_Z
    ):
        return round(max(bridge_deck_y(wx), stream_bed_y(wx, wz, 0.0)), 4)
    return sample_terrain_mesh_height(wx, wz)


def is_flagstone_surface(wx: float, wz: float) -> bool:
    return False


def is_packed_earth_weight(wx: float, wz: float) -> float:
    best = 0.0
    # Main E-W Imperial Highway + N/S Fork Roads
    roads = (
        ((-50.0, 4.0), (50.0, 4.0), 2.15, 1.50),     # Main W->E Imperial Highway (across stone bridge)
        ((-20.0, 4.0), (-22.0, -27.5), 1.65, 1.35),  # NW Fork -> Foot Vo Dang
        ((14.0, 4.0), (18.0, -27.5), 1.65, 1.35),    # NE Fork -> Foot Thieu Lam
        ((-12.0, 4.0), (-10.0, 27.5), 1.65, 1.35),   # South Fork -> Cai Bang
        ((16.0, 4.0), (22.5, 13.5), 1.50, 1.25),     # Highway -> SE Dich Tram
        ((-15.0, 4.0), (-26.0, 17.0), 1.35, 1.25),   # Highway -> SW Timber Clearing
        ((16.0, -8.0), (31.0, -14.5), 1.20, 1.25),   # Trail -> NE Bandit HQ
        ((-22.0, -8.0), (-29.5, -11.5), 1.20, 1.25), # Trail -> NW Vanguard Camp
        ((24.5, 14.0), (34.0, 17.5), 1.15, 1.25),    # SE Trail -> Assassin Glade
    )
    for p0, p1, half_w, feather in roads:
        d = _dist_seg(wx, wz, p0[0], p0[1], p1[0], p1[1])
        if d < half_w + feather:
            w = 0.94 * (1.0 - max(0.0, (d - half_w) / feather))
            if w > best:
                best = w

    # Clearings for Relay, Wood Node & 5 Bandit Camps
    clearings = (
        (-14.0, -3.5, 6.2),   # Roadside Tea Rest
        (22.5, 14.0, 5.4),    # SE Dich Tram plaza
        (-26.0, 17.0, 5.2),   # SW Timber clearing
        (-29.5, -11.5, 5.6),  # NW Bandit Vanguard camp
        (6.0, -15.5, 5.2),    # North Archery camp
        (31.0, -14.5, 6.8),   # NE Bandit HQ stronghold
        (21.5, -3.5, 5.2),    # Central-East Ambusher camp
        (34.0, 17.5, 5.2),    # SE Assassin ambush glade
    )
    for cx, cz, rad in clearings:
        d = math.hypot(wx - cx, wz - cz)
        if d < rad:
            w = min(1.0, max(0.0, (1.0 - (d / rad) ** 2.2) * 1.15))
            if w > best:
                best = w
    return best


def sample_splat_rgba(wx: float, wz: float) -> Tuple[int, int, int, int]:
    if is_flagstone_surface(wx, wz):
        return (24, 0, 232, 12)
    d_st, hw, fw = stream_profile(wx, wz)
    if d_st < hw + fw + 0.65:
        pebble_w = 1.0 - _smoothstep(max(0.45, hw * 0.65), hw + fw + 0.65, d_st)
        a_val = int(max(40, min(232, round(40 + pebble_w * 192))))
        g_val = int(max(0, min(75, round((1.0 - pebble_w) * 68))))
        return (max(0, 255 - g_val - a_val), g_val, 0, a_val)
    if perimeter_hill_y(wx, wz) > 0.72:
        n_lo = utils.fbm2d(wx * 0.24, wz * 0.24, seed=202641, octaves=3)
        m = (n_lo - 0.5) * 1.2
        g_val = int(max(24, min(88, 52 + m * 26)))
        a_val = int(max(50, min(140, 92 + m * 30)))
        return (116, g_val, 0, a_val)
    earth_w = is_packed_earth_weight(wx, wz)
    if earth_w > 0.04:
        n_e = utils.fbm2d(wx * 0.30, wz * 0.30, seed=4189, octaves=3)
        raw_w = min(1.0, max(0.0, earth_w + (n_e - 0.5) * 0.14))
        g_val = int(max(0, min(255, round(raw_w * 255))))
        return (255 - g_val, g_val, 0, 12)
    return (255, 0, 0, 4)


def build_landscape_glb_in_blender() -> None:
    zone_dir = utils.ORIGINAL_ZONES_ROOT / SLUG
    out_glb = zone_dir / "landscape.glb"

    Builder = utils.make_blender_landscape_builder([
        ("mat_turf_foothill", "dtd_meadow_grass.png", 0.94),
        ("mat_cliff_rock", "dtd_coastal_rock.png", 0.92),
        ("mat_void_black", "", 1.0),
    ])
    b = Builder()

    bx = [
        -52.0, -46.0, -38.0, -30.0, -22.0, -14.0, -6.8, -3.55,
        1.5, 6.55, 9.8, 16.0, 23.0, 31.0, 39.0, 46.0, 52.0,
    ]
    bz = [
        -34.0, -28.0, -22.0, -16.0, -10.0, -4.0, 1.5, 4.0, 6.5,
        12.0, 18.0, 23.5, 28.0, 34.0,
    ]

    for x0, x1 in zip(bx[:-1], bx[1:]):
        cx = 0.5 * (x0 + x1)
        for z0, z1 in zip(bz[:-1], bz[1:]):
            cz = 0.5 * (z0 + z1)
            if stream_profile(cx, cz)[0] < stream_profile(cx, cz)[1] + 0.6 or perimeter_hill_y(cx, cz) > 1.35:
                mat_i = 1
            else:
                mat_i = 0
            near_river = stream_profile(cx, cz)[0] < 5.5
            step = 1.6 if near_river else 3.2
            b.emit_ground_quad(x0, x1, z0, z1, sample_terrain_mesh_height, mat_i, step_x=step, step_z=step)

    for p0, p1, brk in (
        ((-52.0, 34.0), (52.0, 34.0), bx),
        ((52.0, 34.0), (52.0, -34.0), bz),
        ((52.0, -34.0), (-52.0, -34.0), bx),
        ((-52.0, -34.0), (-52.0, 34.0), bz),
    ):
        b.emit_vertical_wall(
            p0, p1, lambda _x, _z: -2.2,
            lambda x, z: sample_terrain_mesh_height(max(-51.9, min(51.9, x)), max(-33.9, min(33.9, z))),
            2,
            breaks_x=brk if abs(p0[1] - p1[1]) < 1e-4 else (),
            breaks_z=brk if abs(p0[0] - p1[0]) < 1e-4 else (),
        )

    sz = b.finalize_and_export("RoadSoCapGiangNam_Landscape", out_glb)
    print(f"Exported {out_glb} ({sz} bytes)")


def _fx_anchor_spec(slot: str) -> Optional[Tuple[str, float, float, bool]]:
    # ZERO wilderness lanterns: only natural campfires, torches, and brazier fires
    return {
        "cl_campfire_logs": ("fire/campfire-flame", 0.14, 0.56, False),
        "cl_roast_pig_fire": ("fire/campfire-flame", 0.12, 0.52, False),
        "cl_brazier_low": ("fire/brazier-flame", 0.64, 0.42, False),
        "cl_brazier_tall": ("fire/brazier-flame", 1.98, 0.45, False),
        "cl_camp_torch": ("fire/torch-flame", 1.56, 0.34, False),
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

    # 1. Highway DTD-Style Flat Plank Bridge spanning Jade Valley River
    add("Bridge_Highway_River", "cm_flat_plank_bridge", BRIDGE_WX, BRIDGE_WY, BRIDGE_WZ, 0.0, *BRIDGE_SCALE)

    # 2. Roadside Tea-Rest Crossroads (North-west of bridge, signature 18C models)
    add("TeaCanopy_Crossroads", "rd_roadside_tea_canopy", -14.0, None, -5.6, 0.0)
    add("Milestone_Imperial_Road", "rd_imperial_milestone", -9.4, None, 0.4, 0.0)
    add("Stele_RQ_COM_02", "cm_relay_stone_stele", -19.5, None, -3.4, 14.0)
    add("TeaTable_Crossroads_W", "gh_tea_table_set", -16.4, None, -1.8, 0.0)
    add("TeaTable_Crossroads_E", "gh_tea_table_set", -11.6, None, -1.8, 90.0)
    add("WineJars_Crossroads", "cl_wine_jars", -17.4, None, -4.6, -15.0)
    add("Hitching_Crossroads", "cl_hitching_post", -9.2, None, -4.2, 0.0)
    add("Trough_Crossroads", "cl_horse_trough", -7.4, None, -3.2, 18.0)
    tea_brz_y = add("Brazier_TeaCrossroads", "cl_brazier_tall", -14.0, None, -1.0, 0.0)
    hearth_zones.append({"wx": -14.0, "wy": tea_brz_y, "wz": -1.0, "radiusM": 4.4})
    point_lights.append({
        "id": "Light_Tea_Crossroads",
        "pos": [-14.0, round(tea_brz_y + 2.1, 2), -1.0],
        "color": "#ff9e4a",
        "intensity": 6.4,
        "distance": 16.0,
        "dayIntensityScale": 0.25,
    })

    # 3. Four Portal Trailhead Markers (clear of roads!)
    add("Signpost_West_GiaHung", "cl_road_signpost", -40.5, None, 0.2, 18.0)
    add("Signpost_NW_VoDang", "cl_road_signpost", -18.5, None, -21.0, -24.0)
    add("Signpost_NE_ThieuLam", "cl_road_signpost", 21.5, None, -21.0, 22.0)
    add("Signpost_South_CaiBang", "cl_road_signpost", -6.5, None, 21.5, -14.0)
    add("Signpost_East_LacDuong", "cl_road_signpost", 40.5, None, 0.2, -16.0)

    # 4. Compact Co Long Dich Tram SE Trailhead (22.5, 13.5 -> Zero stable building!)
    add("Relay_Carriage_Road", "cl_relay_carriage", 25.8, None, 16.2, -16.0)
    add("Relay_Horse_Road", "cl_relay_horse", 20.0, None, 16.0, 28.0)
    add("Relay_Trough_Road", "cl_horse_trough", 20.4, None, 18.4, 0.0)
    add("Relay_Signpost_Road", "cl_road_signpost", 18.8, None, 11.8, -12.0)
    add("Relay_Hitching_Road", "cl_hitching_post", 20.5, None, 10.6, 15.0)
    rel_fire_y = add("Relay_Campfire_Road", "cl_campfire_logs", 24.4, None, 11.2, 0.0)
    hearth_zones.append({"wx": 24.4, "wy": rel_fire_y, "wz": 11.2, "radiusM": 4.2})
    point_lights.append({
        "id": "Light_Relay_Post",
        "pos": [24.4, round(rel_fire_y + 0.9, 2), 11.2],
        "color": "#ff8c3a",
        "intensity": 5.8,
        "distance": 15.0,
        "dayIntensityScale": 0.35,
    })

    # 5. SW Timber / Bamboo Harvest Clearing (-26.0, 17.0)
    add("Timber_Logpile_1", "cl_logpile", -29.2, None, 18.8, 18.0)
    add("Timber_Logpile_2", "cl_logpile", -24.5, None, 20.4, -22.0)
    add("Timber_Crates", "cl_crate_cluster", -29.0, None, 15.2, 8.0)
    add("Timber_Wheelbarrow", "cl_loot_cart", -23.0, None, 14.2, -32.0)

    # 6. Five Fortified Bandit Ambush Camps (campfires + torches ONLY, 0 lanterns)
    # Camp A: NW Vanguard (-29.5, -11.5)
    add("CampVanguard_Tent", "cl_camp_tent_a", -33.2, None, -15.0, 0.0)
    add("CampVanguard_Pal_0", "cl_camp_palisade_a", -26.2, None, -15.5, -12.0)
    add("CampVanguard_Pal_1", "cl_camp_palisade_b", -36.4, None, -10.8, 0.0)
    add("CampVanguard_Weapon", "cl_weapon_rack_a", -28.0, None, -8.5, 16.0)
    va_fire_y = add("CampVanguard_Fire", "cl_campfire_logs", -31.8, None, -9.2, 0.0)
    add("CampVanguard_Torch", "cl_camp_torch", -26.2, None, -12.5, 0.0)
    hearth_zones.append({"wx": -31.8, "wy": va_fire_y, "wz": -9.2, "radiusM": 4.0})
    point_lights.append({"id": "Light_Camp_Vanguard", "pos": [-31.8, round(va_fire_y + 0.9, 2), -9.2], "color": "#ff8c3a", "intensity": 5.4, "distance": 14.0, "dayIntensityScale": 0.35})

    # Camp B: North Archery Glade (6.0, -15.5)
    add("CampArcher_Tent", "cl_camp_tent_b", 9.6, None, -19.2, 0.0)
    add("CampArcher_Target_0", "cl_archery_target", 3.4, None, -19.0, 20.0)
    add("CampArcher_Target_1", "cl_archery_target", 6.2, None, -19.6, 5.0)
    add("CampArcher_Rack", "cl_weapon_rack_b", 12.8, None, -15.4, -45.0)
    ar_fire_y = add("CampArcher_Fire", "cl_campfire_logs", 9.2, None, -12.6, 0.0)
    add("CampArcher_Torch", "cl_camp_torch", 3.6, None, -13.2, 0.0)
    hearth_zones.append({"wx": 9.2, "wy": ar_fire_y, "wz": -12.6, "radiusM": 4.0})
    point_lights.append({"id": "Light_Camp_Archer", "pos": [9.2, round(ar_fire_y + 0.9, 2), -12.6], "color": "#ff8c3a", "intensity": 5.4, "distance": 14.0, "dayIntensityScale": 0.35})

    # Camp C: NE Elite Bandit Stronghold (31.0, -14.5)
    add("CampHQ_Tent", "cl_camp_tent_hq", 35.6, None, -18.5, 0.0)
    add("CampHQ_Banner", "cl_camp_banner", 27.6, None, -18.2, 16.0)
    add("CampHQ_Pal_0", "cl_camp_palisade_a", 27.2, None, -11.5, 22.0)
    add("CampHQ_Pal_1", "cl_camp_palisade_b", 35.4, None, -11.4, -26.0)
    add("CampHQ_Sacks", "cl_sacks", 38.6, None, -15.0, 12.0)
    add("CampHQ_Rack", "cl_weapon_rack_a", 28.0, None, -15.4, 70.0)
    hq_fire_y = add("CampHQ_RoastFire", "cl_roast_pig_fire", 31.2, None, -18.4, 8.0)
    add("CampHQ_Torch_W", "cl_camp_torch", 26.8, None, -14.2, 0.0)
    add("CampHQ_Torch_E", "cl_camp_torch", 36.4, None, -12.8, 0.0)
    hearth_zones.append({"wx": 31.2, "wy": hq_fire_y, "wz": -18.4, "radiusM": 4.5})
    point_lights.append({"id": "Light_Camp_HQ", "pos": [31.2, round(hq_fire_y + 1.0, 2), -18.4], "color": "#ff8832", "intensity": 6.2, "distance": 16.0, "dayIntensityScale": 0.4})

    # Camp D: Central-East Ambusher Shed (21.5, -3.5)
    add("CampEast_Shed", "cl_camp_shed", 24.8, None, -6.5, 0.0)
    add("CampEast_Cart", "cl_loot_cart", 18.6, None, -6.2, 28.0)
    add("CampEast_Barrels", "cl_barrel", 27.4, None, -4.4, 0.0)
    e1_fire_y = add("CampEast_Fire", "cl_campfire_logs", 24.4, None, -0.6, 0.0)
    add("CampEast_Torch", "cl_camp_torch", 18.8, None, -1.8, 0.0)
    hearth_zones.append({"wx": 24.4, "wy": e1_fire_y, "wz": -0.6, "radiusM": 4.0})
    point_lights.append({"id": "Light_Camp_East1", "pos": [24.4, round(e1_fire_y + 0.9, 2), -0.6], "color": "#ff8c3a", "intensity": 5.4, "distance": 14.0, "dayIntensityScale": 0.35})

    # Camp E: SE Assassin Clearing (34.0, 17.5)
    add("CampSE_Tent", "cl_camp_tent_a", 38.0, None, 20.8, 0.0)
    add("CampSE_Cage", "cl_camp_cage", 31.2, None, 20.6, 15.0)
    add("CampSE_Barrier", "cl_camp_log_barrier", 38.6, None, 16.0, -78.0)
    se_fire_y = add("CampSE_Fire", "cl_campfire_logs", 36.6, None, 14.4, 0.0)
    add("CampSE_Torch", "cl_camp_torch", 31.2, None, 15.6, 0.0)
    hearth_zones.append({"wx": 36.6, "wy": se_fire_y, "wz": 14.4, "radiusM": 4.0})
    point_lights.append({"id": "Light_Camp_SE", "pos": [36.6, round(se_fire_y + 0.9, 2), 14.4], "color": "#ff8c3a", "intensity": 5.4, "distance": 14.0, "dayIntensityScale": 0.35})

    # 7. Perimeter Valley Cliff Framing (strictly at corners / outer N & E/W rims)
    cliff_specs = (
        ("Cliff_NW_Rim_0", "dtd_cliff_wall_large", -42.0, -29.5, 12.0, 0.95),
        ("Cliff_NW_Rim_1", "dtd_cliff_wall_mid", -31.0, -29.2, -10.0, 0.90),
        ("Cliff_N_Mid_0", "dtd_cliff_ledge_low", -13.5, -28.6, 8.0, 0.95),
        ("Cliff_N_Mid_1", "dtd_cliff_ledge_low", 6.5, -28.8, -12.0, 0.95),
        ("Cliff_NE_Rim_0", "dtd_cliff_wall_large", 32.0, -29.5, -14.0, 0.95),
        ("Cliff_NE_Rim_1", "dtd_cliff_wall_mid", 44.5, -27.5, -28.0, 0.92),
        ("Cliff_W_Rim_N", "dtd_cliff_wall_mid", -48.2, -13.0, 74.0, 0.90),
        ("Cliff_W_Rim_S", "dtd_cliff_wall_mid", -48.2, 16.0, 84.0, 0.90),
        ("Cliff_E_Rim_N", "dtd_cliff_wall_mid", 48.2, -12.0, -76.0, 0.90),
        ("Cliff_E_Rim_S", "dtd_cliff_wall_mid", 48.2, 16.5, -82.0, 0.90),
        ("Boulder_River_NW", "dtd_coastal_boulder_a", -7.5, -20.5, 16.0, 0.72),
        ("Boulder_River_SE", "dtd_coastal_boulder_b", 9.6, 17.0, -22.0, 0.76),
    )
    for cid, cslot, cx, cz, crot, csc in cliff_specs:
        add(cid, cslot, cx, None, cz, crot, csc, csc, csc)

    # 8. Signature Perimeter & Woodland Specimen Trees
    tree_specs = (
        ("Tree_Tea_Ginkgo", "dtd_tree_ginkgo", -18.2, -8.8, 0.0, 1.05),
        ("Tree_Crossroads_Maple", "dtd_tree_maple", -8.4, -7.8, 0.0, 1.02),
        ("Tree_Highway_W_Peach", "dtd_tree_peach_blossom", -33.6, 9.2, 0.0, 0.98),
        ("Tree_Timber_Bamboo_0", "cm_foliage_bamboo_cluster", -31.8, 21.8, 12.0, 1.08),
        ("Tree_Timber_Bamboo_1", "cm_foliage_bamboo_cluster", -20.2, 22.8, -18.0, 1.05),
        ("Tree_CaiBang_Bamboo", "cm_foliage_bamboo_cluster", -14.8, 24.0, 22.0, 1.04),
        ("Tree_VoDang_Pine_W", "cm_foliage_pine_ancient_a", -26.8, -21.5, 15.0, 1.04),
        ("Tree_ThieuLam_Pine_E", "cm_foliage_pine_ancient_b", 23.2, -22.5, -14.0, 1.04),
        ("Tree_River_Maple_E", "dtd_tree_maple", 10.6, 7.6, 0.0, 1.05),
        ("Tree_East_Ginkgo", "dtd_tree_ginkgo", 35.8, -2.6, 0.0, 1.04),
        ("Tree_SE_Peach", "dtd_tree_peach_blossom", 29.2, 24.0, 0.0, 1.02),
    )
    for tid, tslot, tx, tz, trot, tsc in tree_specs:
        add(tid, tslot, tx, None, tz, trot, tsc, tsc, tsc)

    # North mountain-pass screening treeline along outer rim (WZ=-28.5..-30.5, skipping road openings [-25..-19] and [15..21])
    north_rim_trees = (
        ("NorthRim_Pine_0", "cm_foliage_pine_ancient_a", -44.5, -29.8, 12.0, 1.12),
        ("NorthRim_Pine_1", "cm_foliage_pine_ancient_b", -36.5, -29.2, -18.0, 1.08),
        ("NorthRim_Pine_2", "dtd_tree_ginkgo", -28.5, -29.0, 0.0, 1.06),
        ("NorthRim_Pine_3", "cm_foliage_pine_ancient_a", -16.2, -29.4, 24.0, 1.10),
        ("NorthRim_Maple_4", "dtd_tree_maple", -10.5, -29.6, 0.0, 1.05),
        ("NorthRim_Pine_5", "cm_foliage_pine_ancient_b", -1.5, -29.8, -14.0, 1.08),
        ("NorthRim_Pine_6", "cm_foliage_pine_ancient_a", 4.5, -29.5, 18.0, 1.10),
        ("NorthRim_Ginkgo_7", "dtd_tree_ginkgo", 11.8, -29.2, 0.0, 1.06),
        ("NorthRim_Pine_8", "cm_foliage_pine_ancient_b", 23.8, -29.4, -22.0, 1.10),
        ("NorthRim_Maple_9", "dtd_tree_maple", 29.5, -29.8, 0.0, 1.06),
        ("NorthRim_Pine_10", "cm_foliage_pine_ancient_a", 38.5, -29.2, 14.0, 1.12),
        ("NorthRim_Cliff_Ledge_NW", "dtd_cliff_ledge_low", -16.0, -30.5, 6.0, 1.05),
        ("NorthRim_Cliff_Ledge_N", "dtd_cliff_ledge_low", 1.5, -30.6, -8.0, 1.05),
        ("NorthRim_Cliff_Ledge_NE", "dtd_cliff_ledge_low", 24.2, -30.4, 12.0, 1.05),
    )
    for tid, tslot, tx, tz, trot, tsc in north_rim_trees:
        add(tid, tslot, tx, None, tz, trot, tsc, tsc, tsc)

    return actors, point_lights, fx_billboards, hearth_zones


def build_instanced_batches(seed: int, static_actors: Sequence[Dict[str, Any]]) -> List[Dict[str, Any]]:
    rng = random.Random(seed)
    batches: Dict[str, List[List[float]]] = {}
    placed_pts: List[Tuple[float, float]] = [(a["pos"][0], a["pos"][2]) for a in static_actors]

    # Protect every portal, highway road, camp interior, and encounter spot from instanced trees/shrub clutter
    protected: List[Tuple[float, float, float]] = [
        (SPAWN_WX, SPAWN_WZ, 4.5),
        (BRIDGE_WX, BRIDGE_WZ, 6.2),
        (RELAY_POS[0], RELAY_POS[1], 5.0),
        (WOOD_NODE_POS[0], WOOD_NODE_POS[1], 4.6),
        (RQ_COM_02_POS[0], RQ_COM_02_POS[1], 3.8),
        (-14.0, -3.5, 5.5),
    ]
    for _, px, pz, _, _, _, _ in PORTALS_WORLD:
        protected.append((px, pz, 4.8))
    for cdata in BANDIT_CAMPS.values():
        protected.append((cdata["pos"][0], cdata["pos"][1], 5.5))

    def is_clear(wx: float, wz: float, min_sep: float, allow_on_road: bool = False) -> bool:
        if not (-45.5 <= wx <= 45.5 and -27.5 <= wz <= 27.5):
            return False
        d_st, hw, fw = stream_profile(wx, wz)
        if d_st < hw + 0.55:
            return False
        if not allow_on_road and is_packed_earth_weight(wx, wz) > 0.35:
            return False
        if is_flagstone_surface(wx, wz):
            return False
        for px, pz, rad in protected:
            if math.hypot(wx - px, wz - pz) < rad:
                return False
        for qx, qz in placed_pts:
            if math.hypot(wx - qx, wz - qz) < min_sep:
                return False
        return True

    def try_add(slot: str, wx: float, wz: float, min_sep: float, sc_lo: float, sc_hi: float, allow_on_road: bool = False) -> bool:
        if not is_clear(wx, wz, min_sep, allow_on_road):
            return False
        wy = round(sample_height(wx, wz), 3)
        sc = round(rng.uniform(sc_lo, sc_hi), 3)
        rot = 0.0 if slot.startswith(("dtd_tree_", "dtd_azalea_")) else rng.uniform(0.0, 360.0)
        q = utils.rot_y_deg_to_quat(rot)
        batches.setdefault(slot, []).append([round(wx, 3), wy, round(wz, 3), q[0], q[1], q[2], q[3], sc, sc, sc])
        placed_pts.append((wx, wz))
        return True

    # Scenic woodland clusters along hills and river shoulders (never blocking roads!)
    woodland_anchors = (
        (-42.0, -18.0, 2.0, 6.5), (-38.0, 21.0, 2.0, 6.0), (-14.0, -18.5, 1.8, 5.0),
        (10.0, -23.0, 1.8, 5.2), (40.0, -18.0, 2.0, 6.5), (41.0, 22.0, 2.0, 6.0),
        (-34.0, -2.0, 1.8, 4.2), (12.0, 20.0, 2.0, 5.2), (-2.0, 18.0, 1.8, 4.8),
    )
    tree_palette = (
        ("cm_foliage_pine_ancient_a", 0.28),
        ("cm_foliage_pine_ancient_b", 0.24),
        ("dtd_tree_maple", 0.18),
        ("dtd_tree_ginkgo", 0.16),
        ("dtd_tree_peach_blossom", 0.14),
    )
    for _ in range(360):
        ax, az, r0, r1 = woodland_anchors[rng.randrange(len(woodland_anchors))]
        ang = rng.uniform(0.0, math.tau)
        rad = rng.uniform(r0, r1)
        wx, wz = ax + math.cos(ang) * rad, az + math.sin(ang) * rad
        p = rng.random()
        acc = 0.0
        sl = tree_palette[-1][0]
        for cand, wt in tree_palette:
            acc += wt
            if p <= acc:
                sl = cand
                break
        try_add(sl, wx, wz, 3.2, 0.85, 1.12)

    shrub_anchors = (
        *woodland_anchors,
        (-16.0, 10.5, 1.4, 3.8), (11.0, -6.0, 1.4, 4.0), (27.0, 7.0, 1.4, 4.2),
        (-4.5, -10.0, 1.2, 3.2), (8.5, 13.5, 1.2, 3.2),
    )
    for _ in range(280):
        ax, az, r0, r1 = shrub_anchors[rng.randrange(len(shrub_anchors))]
        ang = rng.uniform(0.0, math.tau)
        rad = rng.uniform(r0, r1)
        wx, wz = ax + math.cos(ang) * rad, az + math.sin(ang) * rad
        sl = ("dtd_fern_cluster", "dtd_azalea_shrub", "dtd_wildflower_tuft", "dtd_spring_rapeseed_patch", "dtd_grass_tuft")[rng.randrange(5)]
        try_add(sl, wx, wz, 1.15, 0.72, 1.04)

    # Riverbank reeds along water edge
    for rz in range(-28, 29, 3):
        for side in (-1.0, 1.0):
            # Find river center near z=rz
            rcx = -2.8 + (rz + 18.0) * 0.22
            if -2.0 <= rz <= 9.0:
                continue
            try_add("dtd_shore_reeds", rcx + side * rng.uniform(2.3, 3.1), float(rz) + rng.uniform(-0.8, 0.8), 1.0, 0.72, 0.96, allow_on_road=True)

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

    def add_stream_arm(oid: str, a: Tuple[float, float, float, float], b: Tuple[float, float, float, float]) -> None:
        ax, az, ahw, _ = a
        bx, bz, bhw, _ = b
        dx, dz = bx - ax, bz - az
        seg_l = max(1e-6, math.hypot(dx, dz))
        nx, nz = -dz / seg_l, dx / seg_l
        r0 = max(1.0, ahw - 0.15)
        r1 = max(1.0, bhw - 0.15)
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

    # Split river collision cleanly north & south of the highway bridge deck (BRIDGE_WZ=4.0, halfZ=1.15)
    for idx, (pa, pb) in enumerate((
        (STREAM_POLY[0], STREAM_POLY[1]),
        (STREAM_POLY[1], STREAM_POLY[2]),
        (STREAM_POLY[2], (1.05, BRIDGE_WZ - BRIDGE_DECK_HALF_Z - 0.35, 2.25, 1.0)),
    )):
        add_stream_arm(f"RiverArm_N_{idx}", pa, pb)

    for idx, (pa, pb) in enumerate((
        ((2.15, BRIDGE_WZ + BRIDGE_DECK_HALF_Z + 0.35, 2.25, 1.0), STREAM_POLY[4]),
        (STREAM_POLY[4], STREAM_POLY[5]),
    )):
        add_stream_arm(f"RiverArm_S_{idx}", pa, pb)

    # E-W Bridge north & south guard rails keep heroes cleanly centered over the flat plank deck
    obs.append(utils.make_world_poly_obs(
        "BridgeRail_N",
        ((BRIDGE_WX - 4.9, BRIDGE_WZ - 2.15), (BRIDGE_WX + 4.9, BRIDGE_WZ - 2.15), (BRIDGE_WX + 4.9, BRIDGE_WZ - BRIDGE_DECK_HALF_Z), (BRIDGE_WX - 4.9, BRIDGE_WZ - BRIDGE_DECK_HALF_Z)),
        MAPPER,
    ))
    obs.append(utils.make_world_poly_obs(
        "BridgeRail_S",
        ((BRIDGE_WX - 4.9, BRIDGE_WZ + BRIDGE_DECK_HALF_Z), (BRIDGE_WX + 4.9, BRIDGE_WZ + BRIDGE_DECK_HALF_Z), (BRIDGE_WX + 4.9, BRIDGE_WZ + 2.15), (BRIDGE_WX - 4.9, BRIDGE_WZ + 2.15)),
        MAPPER,
    ))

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
            bbox_cache[slot] = utils.read_glb_world_bbox(glb, max_y=2.2) or utils.read_glb_bbox(glb)
        mn, mx = bbox_cache[slot]
        if slot.startswith(("cm_foliage_", "dtd_tree_")):
            add_obb(aid, cx, cz, rot, -0.45, 0.45, -0.45, 0.45)
        else:
            add_obb(aid, cx, cz, rot, mn[0] * sx, mx[0] * sx, mn[2] * sz, mx[2] * sz)
    return obs


def compile_zone_non_blender() -> None:
    zone_dir = utils.ORIGINAL_ZONES_ROOT / SLUG
    maps_dir = utils.MAPS_ROOT / SLUG

    static_actors, point_lights, fx_billboards, hearth_zones = build_static_actors()
    batches = build_instanced_batches(20260402, static_actors)
    all_slots = [a["meshSlot"] for a in static_actors] + [b["meshSlot"] for b in batches]
    meshes_meta = utils.build_reusable_mesh_catalog(all_slots)
    if len(meshes_meta) < 25:
        raise RuntimeError(f"{SLUG}: expected >= 25 mesh slots, got {len(meshes_meta)}")

    water_planes = [
        {"id": "Water_River_N", "center": [-2.0, WATER_SURFACE_Y, -16.0], "size": [22.0, 36.0], "waterY": WATER_SURFACE_Y, "useDepthMap": True},
        {"id": "Water_River_S", "center": [4.5, WATER_SURFACE_Y, 18.0], "size": [22.0, 34.0], "waterY": WATER_SURFACE_Y, "useDepthMap": True},
    ]

    hq_wx, hq_wz = BANDIT_CAMPS["spawn_bandit_ambush_3"]["pos"]
    hq_wy = round(sample_height(hq_wx, hq_wz), 3)

    scene_payload = {
        "schemaVersion": "1.0.0-ws3d-wutong-proto",
        "sourceMap": "Original/road_so_cap_giang_nam/Gate5_ImperialRoad104x68_JiangnanValley",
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
            "shrine": [RELAY_POS[0], round(sample_height(*RELAY_POS), 3), RELAY_POS[1]],
            "npcs": [],
            "portals": [
                {"targetZoneId": tzone, "label": tzone, "pos": [px, round(sample_height(px, pz), 3), pz]}
                for _, px, pz, _, tzone, _, _ in PORTALS_WORLD
            ],
            "gatherNodes": [
                {"id": "node_road_timber_unlimited", "element": "wood", "pos": [WOOD_NODE_POS[0], round(sample_height(*WOOD_NODE_POS), 3), WOOD_NODE_POS[1]]},
            ],
            "banditZone": {
                "center": [hq_wx, hq_wy, hq_wz],
                "radiusM": 10.5,
                "gatePos": [30.8, round(sample_height(30.8, -11.5), 3), -11.5],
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
    )

    px0, py0 = MAPPER.w2cx(MAPPER.playable_min_x), MAPPER.w2cy(MAPPER.playable_min_z)
    px1, py1 = MAPPER.w2cx(MAPPER.playable_max_x), MAPPER.w2cy(MAPPER.playable_max_z)
    walk_surfaces = [{
        "id": "road_so_cap_walkable_surface",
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
        ("bridge_mid", BRIDGE_WX, BRIDGE_WZ),
        ("relay_road_so_cap", RELAY_POS[0], RELAY_POS[1]),
        ("node_wood", WOOD_NODE_POS[0], WOOD_NODE_POS[1]),
        ("rq_com_02", RQ_COM_02_POS[0], RQ_COM_02_POS[1]),
        ("tea_crossroads", -14.0, -2.0),
        ("hq_gate", 30.8, -11.5),
    ]
    for pid, px, pz, _, _, _, _ in PORTALS_WORLD:
        targets.append((pid, px, pz))
    for wi, (cwx, cwz) in enumerate(CONVOY_WAYPOINTS_W):
        targets.append((f"convoy_{wi}", cwx, cwz))
    for cname, cdata in BANDIT_CAMPS.items():
        targets.append((cname, cdata["pos"][0], cdata["pos"][1]))
        for pi, pt in enumerate(cdata["patrol"]):
            targets.append((f"{cname}_p{pi}", pt[0], pt[1]))

    astar = utils.verify_bundle_astar_routes(bundle, MAPPER, targets)

    half_w, half_d = WORLD_W * 0.5, WORLD_D * 0.5
    s3d_elev = [
        {"id": "valley_floor", "minX": 0, "maxX": WORLD_W, "minZ": 0, "maxZ": WORLD_D, "elevationM": 0.0, "surface": "grass", "walkable": True},
    ]
    s3d_patches = [
        {"id": "tea_crossroads_pad", "minX": round(-18.0 + half_w, 2), "maxX": round(-10.0 + half_w, 2), "minZ": round(-6.5 + half_d, 2), "maxZ": round(-0.5 + half_d, 2), "surface": "dirt"},
    ]
    biome = {
        "climate": "jiangnan",
        "weatherDefault": "falling-leaves",
        "windStrength": 0.52,
        "windAngleRad": 0.35,
        "dayNightBias": "balanced",
        "skyTintDay": "#d8e3dc",
        "skyTintDusk": "#df8452",
        "skyTintNight": "#182236",
        "waterKind": "river",
        "waterTintShallow": "#7bd8cc",
        "waterTintDeep": "#0e546d",
        "wildlife": [{"kind": "bird", "count": 4}, {"kind": "deer", "count": 2}, {"kind": "squirrel", "count": 3}, {"kind": "butterfly", "count": 3}],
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
        [],
        static_actors,
        meshes_meta,
        [],
        [],
        point_lights,
    )

    portals_ts = [
        {
            "id": pid,
            "zoneId": ZONE_ID,
            "x": MAPPER.w2core(px, pz)[0],
            "y": MAPPER.w2core(px, pz)[1],
            "radius": 96,
            "label": plabel,
            "targetZoneId": tzone,
            "targetSpawn": tspawn,
            "arrowDirection": adir,
            "portalVisualStyle": "pathway",
        }
        for pid, px, pz, adir, tzone, tspawn, plabel in PORTALS_WORLD
    ]
    relays_ts = [{
        "id": "relay_road_so_cap",
        "label": "relay.stations.road_so_cap",
        "position": {"x": MAPPER.w2core(*RELAY_POS)[0], "y": MAPPER.w2core(*RELAY_POS)[1]},
    }]

    utils.write_zone_manifest_ts(
        utils.DATA_MAPS_ROOT / "roadSoCapZoneManifest.ts",
        f"Static Quan Dao So Cap manifest ({int(WORLD_W)}x{int(WORLD_D)}m -> {ZONE_W_PX}x{ZONE_H_PX}px @ 46.0x28.52 px/m).",
        f"{SLUG}.bundle.json",
        "ROAD_SO_CAP_ZONE_ID",
        ZONE_ID,
        "adaptedRoadBundle",
        "ROAD_SO_CAP_ZONE_DEF",
        "ROAD_SO_CAP_GROUND_MANIFEST",
        "Quan Dao So Cap",
        "Giang Nam -> Trung Nguyen - Tien Thien",
        "Novice 0-PvP imperial valley highway with jade river stone bridge, roadside tea crossroads, Dich Tram, and 5 Co Long ambush camps.",
        False,
        1,
        (240, 210),
        "convoy_road",
        portals_ts,
        relays_ts,
        [],
        default_unlocked=False,
        tax_punish_exempt=False,
    )

    coord_summary = {
        "safeSpawn": MAPPER.w2core(SPAWN_WX, SPAWN_WZ),
        "portals": {pid: MAPPER.w2core(px, pz) for pid, px, pz, _, _, _, _ in PORTALS_WORLD},
        "incomingSpawns": {
            "fromGiaHung": MAPPER.w2core(-39.5, 4.0),
            "fromVoDang": MAPPER.w2core(-22.0, -19.5),
            "fromThieuLam": MAPPER.w2core(18.0, -19.5),
            "fromCaiBang": MAPPER.w2core(-10.0, 19.5),
            "fromLacDuong": MAPPER.w2core(39.5, 4.0),
        },
        "stagingE2E": {
            "nearThieuLamPortal": MAPPER.w2core(18.0, -19.5),
            "nearVoDangPortal": MAPPER.w2core(-22.0, -19.5),
            "nearCaiBangPortal": MAPPER.w2core(-10.0, 19.5),
            "nearLacDuongPortal": MAPPER.w2core(39.2, 4.0),
            "nearRelay": MAPPER.w2core(RELAY_POS[0] - 3.6, RELAY_POS[1]),
            "westHighwayPoint": MAPPER.w2core(-30.0, 4.0),
        },
        "relay": MAPPER.w2core(*RELAY_POS),
        "woodNode": MAPPER.w2core(*WOOD_NODE_POS),
        "rqCom02": MAPPER.w2core(*RQ_COM_02_POS),
        "convoyWaypoints": [MAPPER.w2core(wx, wz) for wx, wz in CONVOY_WAYPOINTS_W],
        "banditCamps": {
            k: {"pos": MAPPER.w2core(*v["pos"]), "patrol": [MAPPER.w2core(*pt) for pt in v["patrol"]]}
            for k, v in BANDIT_CAMPS.items()
        },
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
