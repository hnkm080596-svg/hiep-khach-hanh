#!/usr/bin/env python3
"""
Gia Hung Tran -- Compact ~92x38m Original Scene, 0.25m Heightfield, GLB-OBB MCS Bundle & Manifest Compiler.

Builds and synchronizes:
  1. public/assets/ws3d/original_zones/gia_hung/heightfield.json (0.25m grid)
  2. public/assets/ws3d/original_zones/gia_hung/scene.json (gh_* + core_song_ming props + splat.png)
  3. src/data/maps/town_gia_hung.bundle.json (4416x1760 MCS bundle w/ >=0.75m South clear, BFS + A* verified)
  4. src/data/maps/giaHungZoneManifest.ts (exact pxPerMeter parity + synced anchor coords)
"""

from __future__ import annotations

import hashlib
import json
import math
import re
import struct
import sys
from collections import deque
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

REPO_ROOT = Path(__file__).resolve().parents[2]
PROTO_DIR = REPO_ROOT / "scripts" / "proto"
if str(PROTO_DIR) not in sys.path:
    sys.path.insert(0, str(PROTO_DIR))

import gia_hung_spec as spec  # noqa: E402

ZONE_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "original_zones" / "gia_hung"
SCENE_JSON_PATH = ZONE_DIR / "scene.json"
HEIGHTFIELD_JSON_PATH = ZONE_DIR / "heightfield.json"
BUNDLE_JSON_PATH = REPO_ROOT / "src" / "data" / "maps" / "town_gia_hung.bundle.json"
MANIFEST_TS_PATH = REPO_ROOT / "src" / "data" / "maps" / "giaHungZoneManifest.ts"

ASSET_BASE_DIR = "assets/ws3d/original_kits/core_song_ming"

# Compact ~92x38m coastal inverted-T calibration preserving 4416x1760 parity AND all 6 cross-file fixed checks:
#   WORLD_25D_GROUND_Y_RATIO = 0.62 -> pxPerMeterZ = 46.0 * 0.62 = 28.52
ZONE_W = 4416
ZONE_H = 1760
PX_PER_M = spec.PX_PER_M
Y_RATIO = 0.62
PX_PER_M_Z = PX_PER_M * Y_RATIO
WORLD_SPAWN = (0.0, 0.0, 6.0)
SAFE_SPAWN_BX = 2208
SAFE_SPAWN_BY = 1204

PLAYABLE_BOUNDS = {
    "minX": spec.PLAYABLE_MIN_X,
    "maxX": spec.PLAYABLE_MAX_X,
    "minZ": spec.PLAYABLE_MIN_Z,
    "maxZ": spec.PLAYABLE_MAX_Z,
}

# Cross-file fixed coordinates verified by mcsBundleParityAndM1Lore.test.ts & E2E specs
CROSS_FILE_FIXED_CHECKS: List[Tuple[str, int, int]] = [
    ("starter_to_gia_hung_target", 211, 1201),
    ("road_to_gia_hung_target", 4291, 1212),
    ("wuxing_hearth_node", 2337, 1275),
    ("wuxing_escort_node", 1841, 1201),
    ("wuxing_rare_herb_node", 2490, 926),
    ("e2e_reload_east_corridor", 4120, 1204),
]


def _mesh_def(
    glb: str,
    category: str,
    *,
    is_foliage: bool = False,
    wind_sway: float = 0.0,
    sway_height_m: Optional[float] = None,
    double_side: bool = False,
    alpha_test: Optional[float] = None,
    season_kind: Optional[str] = None,
    cast_shadow: bool = True,
) -> Dict[str, Any]:
    d: Dict[str, Any] = {
        "glb": glb,
        "category": category,
        "isFoliage": is_foliage,
        "windSway": wind_sway,
        "castShadow": cast_shadow,
    }
    if double_side:
        d["doubleSide"] = True
    if alpha_test is not None:
        d["alphaTest"] = alpha_test
    if sway_height_m is not None:
        d["swayHeightM"] = sway_height_m
    if season_kind is not None:
        d["seasonFoliageKind"] = season_kind
    return d


REUSABLE_KIT_MESHES: Dict[str, Dict[str, Any]] = {
    # 34 original 18C Song-Ming Gia Hung assets (unified planters, straight corral fence, piers, terrace balustrade)
    "gh_city_gatehouse": _mesh_def("meshes/gh_city_gatehouse.glb", "building", double_side=True, alpha_test=0.5),
    "gh_merchant_guild_hall": _mesh_def("meshes/gh_merchant_guild_hall.glb", "building", double_side=True, alpha_test=0.5),
    "gh_breakthrough_pavilion": _mesh_def("meshes/gh_breakthrough_pavilion.glb", "building", double_side=True, alpha_test=0.5),
    "gh_lakeside_teahouse": _mesh_def("meshes/gh_lakeside_teahouse.glb", "building", double_side=True, alpha_test=0.5),
    "gh_relay_horse_stable": _mesh_def("meshes/gh_relay_horse_stable.glb", "building", double_side=True, alpha_test=0.5),
    # Slot key avoids 'dock'/'pier' tokens so Ws3dWalkableSurfaceIndex does not create a fake dock curb.
    "gh_ferry_pavilion": _mesh_def("meshes/gh_ferry_dock_pavilion.glb", "prop", double_side=True, alpha_test=0.5),
    "gh_artisan_workshop": _mesh_def("meshes/gh_artisan_workshop.glb", "building", double_side=True, alpha_test=0.5),
    "gh_beggar_alley_outpost": _mesh_def("meshes/gh_beggar_alley_outpost.glb", "building", double_side=True, alpha_test=0.5),
    "gh_shophouse_2f": _mesh_def("meshes/gh_shophouse_2f.glb", "building", double_side=True, alpha_test=0.5),
    "gh_shophouse_1f": _mesh_def("meshes/gh_shophouse_1f.glb", "building", double_side=True, alpha_test=0.5),
    "gh_shophouse_1f_awning": _mesh_def("meshes/gh_shophouse_1f_awning.glb", "building", double_side=True, alpha_test=0.5),
    "gh_courtyard_house_1f": _mesh_def("meshes/gh_courtyard_house_1f.glb", "building", double_side=True, alpha_test=0.5),
    "gh_shaolin_pavilion": _mesh_def("meshes/gh_shaolin_pavilion.glb", "building", double_side=True, alpha_test=0.5),
    "gh_market_stall_silk": _mesh_def("meshes/gh_market_stall_silk.glb", "prop", double_side=True, alpha_test=0.5),
    "gh_market_stall_tea": _mesh_def("meshes/gh_market_stall_tea.glb", "prop", double_side=True, alpha_test=0.5),
    "gh_market_stall_produce": _mesh_def("meshes/gh_market_stall_produce.glb", "prop", double_side=True, alpha_test=0.5),
    "gh_market_stall_noodle": _mesh_def("meshes/gh_market_stall_noodle.glb", "prop", double_side=True, alpha_test=0.5),
    "gh_market_stall_porcelain": _mesh_def("meshes/gh_market_stall_porcelain.glb", "prop", double_side=True, alpha_test=0.5),
    "gh_market_stall_herbs": _mesh_def("meshes/gh_market_stall_herbs.glb", "prop", double_side=True, alpha_test=0.5),
    "gh_lantern_pole": _mesh_def("meshes/gh_lantern_pole.glb", "prop", double_side=True, alpha_test=0.5),
    "gh_planter_willow": _mesh_def("meshes/gh_planter_willow.glb", "tree", is_foliage=True, wind_sway=0.30, sway_height_m=5.8, double_side=True, alpha_test=0.5, season_kind="deciduous_gold"),
    "gh_planter_peach": _mesh_def("meshes/gh_planter_peach.glb", "tree", is_foliage=True, wind_sway=0.28, sway_height_m=5.4, double_side=True, alpha_test=0.5, season_kind="blossom"),
    "gh_planter_pine": _mesh_def("meshes/gh_planter_pine.glb", "tree", is_foliage=True, wind_sway=0.22, sway_height_m=5.6, double_side=True, alpha_test=0.5, season_kind="evergreen"),
    "gh_sword_stele": _mesh_def("meshes/gh_sword_stele.glb", "prop", double_side=True, alpha_test=0.5),
    "gh_city_wall_segment": _mesh_def("meshes/gh_city_wall_segment.glb", "wall_fence"),
    "gh_courtyard_wall": _mesh_def("meshes/gh_courtyard_wall.glb", "wall_fence"),
    "gh_wall_corner_pier": _mesh_def("meshes/gh_wall_corner_pier.glb", "wall_fence"),
    "gh_corral_fence": _mesh_def("meshes/gh_corral_fence.glb", "wall_fence"),
    "gh_corral_post": _mesh_def("meshes/gh_corral_post.glb", "wall_fence"),
    "gh_escort_banner_post": _mesh_def("meshes/gh_escort_banner_post.glb", "prop", double_side=True, alpha_test=0.5),
    "gh_tea_table_set": _mesh_def("meshes/gh_tea_table_set.glb", "prop", double_side=True, alpha_test=0.5),
    "gh_umbrella_canopy": _mesh_def("meshes/gh_umbrella_canopy.glb", "prop", double_side=True, alpha_test=0.5),
    "gh_barrel_jars_cluster": _mesh_def("meshes/gh_barrel_jars_cluster.glb", "prop", double_side=True, alpha_test=0.5),
    "gh_stone_bench": _mesh_def("meshes/gh_stone_bench.glb", "prop"),
    "gh_drying_rack": _mesh_def("meshes/gh_drying_rack.glb", "prop", double_side=True, alpha_test=0.5),
    "gh_potted_greenery": _mesh_def("meshes/gh_potted_greenery.glb", "prop", is_foliage=True, wind_sway=0.06, sway_height_m=1.43, double_side=True, alpha_test=0.5, season_kind="evergreen"),
    "gh_mooring_bollard": _mesh_def("meshes/gh_mooring_bollard.glb", "prop", double_side=True, alpha_test=0.5),
    "gh_hitching_post": _mesh_def("meshes/gh_hitching_post.glb", "prop"),
    "gh_stone_balustrade": _mesh_def("meshes/gh_stone_balustrade.glb", "wall_fence"),
    "gh_terrace_balustrade": _mesh_def("meshes/gh_terrace_balustrade.glb", "wall_fence"),
    "gh_shop_banner_post": _mesh_def("meshes/gh_shop_banner_post.glb", "prop", double_side=True, alpha_test=0.5),
    # 17 reusable core_song_ming 18C boats, craft stations & aquatic lake flora (0 cm_*/dtd_* trees or tufts!)
    "cm_sampan_boat": _mesh_def("meshes/cm_sampan_boat.glb", "boat"),
    "cm_relay_stone_stele": _mesh_def("meshes/cm_relay_stone_stele.glb", "prop"),
    "cm_stone_lantern_post": _mesh_def("meshes/cm_stone_lantern_post.glb", "prop"),
    "cm_lotus_pad_and_bloom": _mesh_def("meshes/cm_lotus_pad_and_bloom.glb", "foliage", is_foliage=True, wind_sway=0.25, sway_height_m=0.8, double_side=True, alpha_test=0.5, season_kind="blossom", cast_shadow=False),
    "cm_herb_plot_bed": _mesh_def("meshes/cm_herb_plot_bed.glb", "prop", double_side=True, alpha_test=0.5),
    "cm_apothecary_herb_tray": _mesh_def("meshes/cm_apothecary_herb_tray.glb", "prop", double_side=True, alpha_test=0.5),
    "cm_wine_jars_and_herb_racks": _mesh_def("meshes/cm_wine_jars_and_herb_racks.glb", "prop", double_side=True, alpha_test=0.5),
    "cm_stone_go_table_and_meditation": _mesh_def("meshes/cm_stone_go_table_and_meditation.glb", "prop"),
    "cm_forge_tools_kit": _mesh_def("meshes/cm_forge_tools_kit.glb", "prop", double_side=True, alpha_test=0.5),
    "cm_fishing_corner_kit": _mesh_def("meshes/cm_fishing_corner_kit.glb", "prop", double_side=True, alpha_test=0.5),
    "cm_ground_pebble_moss": _mesh_def("meshes/cm_ground_pebble_moss.glb", "foliage", is_foliage=False, cast_shadow=False),
    "dtd_weapon_rack": _mesh_def("meshes/dtd_weapon_rack.glb", "prop"),
    "dtd_striking_post": _mesh_def("meshes/dtd_striking_post.glb", "prop"),
    "dtd_small_anvil_hearth": _mesh_def("meshes/dtd_small_anvil_hearth.glb", "prop"),
    "dtd_y_thuat_lo_dan": _mesh_def("meshes/dtd_y_thuat_lo_dan.glb", "prop"),
    "dtd_coastal_boulder_a": _mesh_def("meshes/dtd_coastal_boulder_a.glb", "rock"),
    "dtd_shore_reeds": _mesh_def("meshes/dtd_shore_reeds.glb", "foliage", is_foliage=True, wind_sway=0.45, sway_height_m=1.4, double_side=True, alpha_test=0.5, season_kind="grass", cast_shadow=False),
}


def quat_from_rot_y(ry_rad: float) -> List[float]:
    return [0.0, round(math.sin(0.5 * ry_rad), 6), 0.0, round(math.cos(0.5 * ry_rad), 6)]


def world_to_bundle(wx: float, wz: float) -> Tuple[int, int]:
    bx = round(SAFE_SPAWN_BX + (wx - WORLD_SPAWN[0]) * PX_PER_M)
    by = round(SAFE_SPAWN_BY + (wz - WORLD_SPAWN[2]) * PX_PER_M_Z)
    return (bx, by)


def bundle_to_world(bx: float, by: float) -> Tuple[float, float]:
    wx = WORLD_SPAWN[0] + (bx - SAFE_SPAWN_BX) / PX_PER_M
    wz = WORLD_SPAWN[2] + (by - SAFE_SPAWN_BY) / PX_PER_M_Z
    return (wx, wz)


# ==============================================================================
# HEIGHTFIELD & COLLISION GRID (0.5m RESOLUTION)
# ==============================================================================
def sample_terrace_aware_height(wx: float, wz: float) -> float:
    """Matches landscape.glb surface heights exact to cm, using Y_LAKEBED underwater."""
    nx0, nx1, nz0, nz1 = spec.NORTH_TERRACE_BOUNDS
    sx0, sx1, sz0, sz1 = spec.GRAND_STAIR_BOUNDS
    lx0, lx1, lz0, lz1 = spec.LANDING_STAIR_BOUNDS

    if sx0 <= wx <= sx1 and sz0 <= wz <= sz1:
        t = (wz - sz0) / max(0.001, (sz1 - sz0))
        return round(spec.Y_NORTH_TERRACE * (1.0 - t) + spec.Y_TOWN * t, 3)

    if nx0 <= wx <= nx1 and nz0 <= wz <= nz1:
        return spec.Y_NORTH_TERRACE

    if lx0 <= wx <= lx1 and lz0 <= wz <= lz1:
        t = (wz - lz0) / max(0.001, (lz1 - lz0))
        return round(spec.Y_TOWN * (1.0 - t) + spec.Y_PIER_DECK * t, 3)

    if spec.is_on_ferry_pier(wx, wz):
        return spec.Y_PIER_DECK

    if wz > spec.SOUTH_SEAWALL_Z:
        return spec.Y_LAKEBED

    return spec.Y_TOWN


EXTRA_1F_COTTAGES: List[Tuple[str, float, float, float, float]] = []

# Tuple: (id, slot, wx, wy, wz, rot_y, scale, half_x, half_z)
EXTRA_STATIC_PROPS: List[Tuple[str, str, float, float, float, float, float, float, float]] = [
    ("Escort_Banner_HallN", "gh_escort_banner_post", 35.8, 0.0, 1.35, 0.0, 1.0, 0.55, 0.55),
    ("Escort_Banner_HallE", "gh_escort_banner_post", 22.3, 0.0, 1.25, 0.0, 1.0, 0.55, 0.55),
    ("Escort_Banner_GateE", "gh_escort_banner_post", 41.8, 0.0, 12.2, 0.0, 1.0, 0.55, 0.55),
    ("Shop_Banner_Teahouse_W", "gh_shop_banner_post", -26.0, 0.0, -12.40, 0.0, 1.0, 0.42, 0.42),
    ("Shop_Banner_Guild_E", "gh_shop_banner_post", -25.8, 0.0, 2.35, 0.0, 1.0, 0.42, 0.42),
    ("Shop_Banner_Awning_E", "gh_shop_banner_post", 33.6, 0.0, 1.15, 0.0, 1.0, 0.42, 0.42),
    ("Wine_Jars_Teahouse_W", "cm_wine_jars_and_herb_racks", -25.2, 0.0, -20.55, 0.0, 0.90, 0.90, 0.60),
    ("Herb_Tray_East_Rear", "cm_apothecary_herb_tray", 39.68, 0.0, -4.90, 0.0, 1.0, 0.75, 0.65),
    ("Weapon_Rack_Escort_N", "dtd_weapon_rack", 20.2, 0.0, -5.85, 0.0, 1.0, 0.85, 0.55),
    ("Go_Table_Terrace_E", "cm_stone_go_table_and_meditation", 5.8, spec.Y_NORTH_TERRACE, -12.0, 0.0, 1.0, 0.85, 0.85),
    ("Jars_NW_2_E", "gh_barrel_jars_cluster", -13.2, 0.0, -21.55, 0.2, 1.0, 0.70, 0.55),
    ("Umbrella_Market_W_Yard", "gh_umbrella_canopy", -11.4, 0.0, -18.8, 0.0, 1.0, 0.90, 0.90),
]

# Stone lanterns reserved for courtyard approaches & promenade turns (asymmetric placement)
EXTRA_LANTERN_POSTS: List[Tuple[float, float]] = [
    (-31.5, 11.6),
    (27.8, 11.6),
    (-26.6, -6.60),
    (28.6, -5.50),
]


# ==============================================================================
# 3D-GLB FOOTPRINT INSPECTOR, VECTOR OBB OBSTACLES & 0.25m HEIGHTFIELD COMPILER
# ==============================================================================
_GLB_BOUNDS_CACHE: Dict[Tuple[str, Optional[float], bool], Tuple[float, float, float, float]] = {}


def inspect_glb_xz_bounds(
    glb_rel_path: str,
    max_y: Optional[float] = None,
    exclude_foliage_mats: bool = False,
) -> Tuple[float, float, float, float]:
    """Reads actual glTF POSITION buffer vertices in Three.js space -> (minX, maxX, minZ, maxZ)."""
    key = (glb_rel_path, max_y, exclude_foliage_mats)
    if key in _GLB_BOUNDS_CACHE:
        return _GLB_BOUNDS_CACHE[key]
    glb_path = REPO_ROOT / "public" / ASSET_BASE_DIR / glb_rel_path
    data = glb_path.read_bytes()
    clen, _ = struct.unpack("<II", data[12:20])
    gltf = json.loads(data[20 : 20 + clen].decode("utf-8"))
    bin_off = 20 + clen + 8
    bin_data = data[bin_off:] if bin_off <= len(data) else b""
    acc = gltf.get("accessors", [])
    bvs = gltf.get("bufferViews", [])
    mats = gltf.get("materials", [])
    min_x, max_x = 1e9, -1e9
    min_z, max_z = 1e9, -1e9
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            if exclude_foliage_mats:
                mat_idx = prim.get("material")
                mname = str(mats[mat_idx].get("name", "")).lower() if mat_idx is not None else ""
                if any(tok in mname for tok in ("canopy", "tree", "bonsai")):
                    continue
            pos_idx = prim.get("attributes", {}).get("POSITION")
            if pos_idx is None:
                continue
            a = acc[pos_idx]
            bv = bvs[a["bufferView"]]
            off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
            stride = bv.get("byteStride", 12)
            for k in range(int(a["count"])):
                x, y, z = struct.unpack_from("<fff", bin_data, off + k * stride)
                if max_y is not None and y > max_y:
                    continue
                if x < min_x:
                    min_x = x
                if x > max_x:
                    max_x = x
                if z < min_z:
                    min_z = z
                if z > max_z:
                    max_z = z
    if min_x > max_x:
        return (-0.5, 0.5, -0.5, 0.5)
    res = (round(min_x, 4), round(max_x, 4), round(min_z, 4), round(max_z, 4))
    _GLB_BOUNDS_CACHE[key] = res
    return res


def _yaw_from_quat_y(q: Sequence[float]) -> float:
    return 2.0 * math.atan2(float(q[1]), float(q[3]))


def _point_in_poly_xy(px: float, py: float, poly: Sequence[Tuple[float, float]]) -> bool:
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > py) != (yj > py)) and (px < (xj - xi) * (py - yi) / ((yj - yi) if abs(yj - yi) > 1e-9 else 1e-9) + xi):
            inside = not inside
        j = i
    return inside


def build_vector_obstacles_from_scene(scene: Dict[str, Any]) -> Tuple[List[Dict[str, Any]], List[Tuple[float, float, float, float, Tuple[Tuple[float, float], ...]]]]:
    """
    Derives exact GLB-measured rotated OBB projectedObstacles with >= 0.78m South-face clearance
    on all buildings, walls, gates, balustrades, corral fences, and planters.
    """
    obstacles: List[Dict[str, Any]] = [
        {"id": "border_top", "points": [{"x": 0.0, "y": 0.0}, {"x": float(ZONE_W), "y": 0.0}, {"x": float(ZONE_W), "y": 24.0}, {"x": 0.0, "y": 24.0}], "provenance": "borderMargin"},
        {"id": "border_bottom", "points": [{"x": 0.0, "y": float(ZONE_H - 24)}, {"x": float(ZONE_W), "y": float(ZONE_H - 24)}, {"x": float(ZONE_W), "y": float(ZONE_H)}, {"x": 0.0, "y": float(ZONE_H)}], "provenance": "borderMargin"},
        {"id": "border_left", "points": [{"x": 0.0, "y": 0.0}, {"x": 24.0, "y": 0.0}, {"x": 24.0, "y": float(ZONE_H)}, {"x": 0.0, "y": float(ZONE_H)}], "provenance": "borderMargin"},
        {"id": "border_right", "points": [{"x": float(ZONE_W - 24), "y": 0.0}, {"x": float(ZONE_W), "y": 0.0}, {"x": float(ZONE_W), "y": float(ZONE_H)}, {"x": float(ZONE_W - 24), "y": float(ZONE_H)}], "provenance": "borderMargin"},
    ]
    world_polys: List[Tuple[float, float, float, float, Tuple[Tuple[float, float], ...]]] = []

    def add_world_rect(obs_id: str, wx0: float, wx1: float, wz0: float, wz1: float, prov: str = "obstacle") -> None:
        if wx1 <= wx0 or wz1 <= wz0:
            return
        pts_w = ((wx0, wz0), (wx1, wz0), (wx1, wz1), (wx0, wz1))
        world_polys.append((wx0, wx1, wz0, wz1, pts_w))
        obstacles.append(
            {
                "id": obs_id,
                "points": [{"x": round(max(0.0, min(float(ZONE_W), SAFE_SPAWN_BX + (px - WORLD_SPAWN[0]) * PX_PER_M)), 2), "y": round(max(0.0, min(float(ZONE_H), SAFE_SPAWN_BY + (pz - WORLD_SPAWN[2]) * PX_PER_M_Z)), 2)} for px, pz in pts_w],
                "provenance": prov,
            }
        )

    def add_world_obb(obs_id: str, wx: float, wz: float, yaw_rad: float, sx: float, sz: float, lx0: float, lx1: float, lz0: float, lz1: float, south_clear: bool) -> None:
        ca, sa = math.cos(yaw_rad), math.sin(yaw_rad)
        rx0, rx1 = lx0 * sx, lx1 * sx
        rz0, rz1 = lz0 * sz, lz1 * sz
        # Axis-aligned fast path (0, +-90, 180 deg) ensures crisp exact directional clearance
        if abs(ca) < 1e-3 or abs(sa) < 1e-3:
            corners_w = [(wx + lx * ca + lz * sa, wz - lx * sa + lz * ca) for lx, lz in ((rx0, rz0), (rx1, rz0), (rx1, rz1), (rx0, rz1))]
            wxs = [p[0] for p in corners_w]
            wzs = [p[1] for p in corners_w]
            pad_s = spec.SOUTH_FACE_CLEAR_M if south_clear else spec.HERO_BODY_RADIUS_M
            add_world_rect(obs_id, min(wxs) - spec.HERO_BODY_RADIUS_M, max(wxs) + spec.HERO_BODY_RADIUS_M, min(wzs) - spec.HERO_BODY_RADIUS_M, max(wzs) + pad_s)
            return
        # Arbitrarily rotated OBB: inflate all 4 sides by HERO_BODY_RADIUS_M and extend South (+Z) edge
        r = spec.HERO_BODY_RADIUS_M
        corners_w = [
            (wx + lx * ca + lz * sa, wz - lx * sa + lz * ca)
            for lx, lz in ((rx0 - r, rz0 - r), (rx1 + r, rz0 - r), (rx1 + r, rz1 + r), (rx0 - r, rz1 + r))
        ]
        if south_clear:
            extra_s = spec.SOUTH_FACE_CLEAR_M - spec.HERO_BODY_RADIUS_M
            z_mid = sum(p[1] for p in corners_w) * 0.25
            corners_w = [(px, pz + (extra_s if pz >= z_mid else 0.0)) for px, pz in corners_w]
        wxs = [p[0] for p in corners_w]
        wzs = [p[1] for p in corners_w]
        world_polys.append((min(wxs), max(wxs), min(wzs), max(wzs), tuple(corners_w)))
        obstacles.append(
            {
                "id": obs_id,
                "points": [{"x": round(max(0.0, min(float(ZONE_W), SAFE_SPAWN_BX + (px - WORLD_SPAWN[0]) * PX_PER_M)), 2), "y": round(max(0.0, min(float(ZONE_H), SAFE_SPAWN_BY + (pz - WORLD_SPAWN[2]) * PX_PER_M_Z)), 2)} for px, pz in corners_w],
                "provenance": "obstacle",
            }
        )

    # Outer world envelope outside town walls (preserving open Gate_West / Gate_East throats up to PLAYABLE_MIN_X/MAX_X)
    add_world_rect("env_north_outside", spec.WORLD_MIN_X - 4.0, spec.WORLD_MAX_X + 4.0, spec.WORLD_MIN_Z - 4.0, spec.PLAYABLE_MIN_Z)
    add_world_rect("env_west_wall_north", spec.WORLD_MIN_X - 4.0, spec.WALL_WEST_X, spec.PLAYABLE_MIN_Z, spec.GATE_OPEN_Z0)
    add_world_rect("env_west_wall_south", spec.WORLD_MIN_X - 4.0, spec.WALL_WEST_X, spec.GATE_OPEN_Z1, spec.PLAYABLE_MAX_Z + 8.0)
    add_world_rect("env_west_gate_exit_cap", spec.WORLD_MIN_X - 4.0, spec.PLAYABLE_MIN_X - 0.05, spec.GATE_OPEN_Z0 - 0.5, spec.GATE_OPEN_Z1 + 0.5)
    add_world_rect("env_east_wall_north", spec.WALL_EAST_X, spec.WORLD_MAX_X + 4.0, spec.PLAYABLE_MIN_Z, spec.GATE_OPEN_Z0)
    add_world_rect("env_east_wall_south", spec.WALL_EAST_X, spec.WORLD_MAX_X + 4.0, spec.GATE_OPEN_Z1, spec.PLAYABLE_MAX_Z + 8.0)
    add_world_rect("env_east_gate_exit_cap", spec.PLAYABLE_MAX_X + 0.05, spec.WORLD_MAX_X + 4.0, spec.GATE_OPEN_Z0 - 0.5, spec.GATE_OPEN_Z1 + 0.5)

    # South Lake water walls carved neatly around Landing Stairs and L-Ferry Pier (0.30m deck edge safety)
    r_lip = 0.30
    lx0, lx1, lz0, lz1 = spec.LANDING_STAIR_BOUNDS
    sx0_p, sx1_p, sz0_p, sz1_p = spec.PIER_STEM_BOUNDS
    wx0_p, wx1_p, wz0_p, wz1_p = spec.PIER_EAST_WING_BOUNDS
    add_world_rect("lake_west_bank", spec.WORLD_MIN_X, sx0_p + r_lip, spec.SOUTH_SEAWALL_Z - 0.25, spec.WORLD_MAX_Z + 4.0)
    add_world_rect("lake_north_east_bay", sx1_p - r_lip, spec.WORLD_MAX_X, spec.SOUTH_SEAWALL_Z - 0.25, wz0_p + r_lip)
    add_world_rect("lake_east_of_wing", wx1_p - r_lip, spec.WORLD_MAX_X, wz0_p, spec.WORLD_MAX_Z + 4.0)
    add_world_rect("lake_south_of_pier", sx0_p, spec.WORLD_MAX_X, sz1_p - r_lip, spec.WORLD_MAX_Z + 4.0)
    # Recessed seawall landing cheek lips framing landing stairs (leaving center walkthrough cleanly open!)
    add_world_rect("seawall_cheek_w", lx0 - 0.35 - spec.HERO_BODY_RADIUS_M, lx0 + 0.15, lz0 - spec.HERO_BODY_RADIUS_M, lz1)
    add_world_rect("seawall_cheek_e", lx1 - 0.15, lx1 + 0.35 + spec.HERO_BODY_RADIUS_M, lz0 - spec.HERO_BODY_RADIUS_M, lz1)

    # North Terrace retaining walls (leaving Grand Staircase open!)
    nx0, nx1, nz0, nz1 = spec.NORTH_TERRACE_BOUNDS
    gsx0, gsx1, _, _ = spec.GRAND_STAIR_BOUNDS
    add_world_rect("terrace_rim_w", nx0 - 0.35, nx0 + 0.35, nz0 - 0.35, nz1 + spec.SOUTH_FACE_CLEAR_M)
    add_world_rect("terrace_rim_e", nx1 - 0.35, nx1 + 0.35, nz0 - 0.35, nz1 + spec.SOUTH_FACE_CLEAR_M)
    add_world_rect("terrace_rim_n", nx0 - 0.35, nx1 + 0.35, nz0 - 0.35, nz0 + spec.SOUTH_FACE_CLEAR_M)
    add_world_rect("terrace_rim_sl", nx0 - 0.35, gsx0, nz1 - 0.35, nz1 + spec.SOUTH_FACE_CLEAR_M)
    add_world_rect("terrace_rim_sr", gsx1, nx1 + 0.35, nz1 - 0.35, nz1 + spec.SOUTH_FACE_CLEAR_M)

    meshes_meta = scene["meshes"]
    south_clear_cats = {"building", "wall_fence", "tree"}

    # All static actors measured from real GLB vertices
    for actor in scene["staticActors"]:
        aid = actor["id"]
        slot = actor["meshSlot"]
        mdef = meshes_meta[slot]
        cat = mdef["category"]
        if cat == "foliage":
            continue
        wx, _, wz = actor["pos"]
        sx, _, sz = actor["scale"]
        yaw = _yaw_from_quat_y(actor["quat"])
        if slot == "gh_ferry_pavilion":
            # 4 corner pillars leave ferry walkthrough wide open
            for idx, box in enumerate(next(b for b in spec.BUILDING_PLACEMENTS if b["id"] == aid)["solid_boxes"]):
                add_world_rect(
                    f"{aid}_col{idx}",
                    box[0] - spec.HERO_BODY_RADIUS_M,
                    box[1] + spec.HERO_BODY_RADIUS_M,
                    box[2] - spec.HERO_BODY_RADIUS_M,
                    box[3] + spec.HERO_BODY_RADIUS_M,
                )
            continue
        if slot == "gh_city_gatehouse":
            # Flanking solid wing & jamb masonry walls leave central 6.8m archway cleanly walkable
            add_world_obb(f"{aid}_jamb_w", wx, wz, yaw, sx, sz, -6.00, -3.40, -2.12, 2.12, south_clear=True)
            add_world_obb(f"{aid}_jamb_e", wx, wz, yaw, sx, sz, 3.40, 6.00, -2.12, 2.12, south_clear=True)
            continue
        bmin_x, bmax_x, bmin_z, bmax_z = inspect_glb_xz_bounds(mdef["glb"])
        use_south = cat in south_clear_cats or slot in ("gh_sword_stele", "cm_relay_stone_stele")
        add_world_obb(f"actor_{aid}", wx, wz, yaw, sx, sz, bmin_x, bmax_x, bmin_z, bmax_z, south_clear=use_south)

    # All instanced solid props & unified planters (planters use curb stone base y <= 0.45m!)
    for batch in scene["instancedBatches"]:
        slot = batch["meshSlot"]
        mdef = meshes_meta[slot]
        cat = mdef["category"]
        if cat == "foliage":
            continue
        is_tree = cat == "tree"
        exclude_fol = is_tree or slot == "gh_potted_greenery"
        bmin_x, bmax_x, bmin_z, bmax_z = inspect_glb_xz_bounds(
            mdef["glb"],
            max_y=0.45 if is_tree else None,
            exclude_foliage_mats=exclude_fol,
        )
        use_south = is_tree or cat in south_clear_cats
        for idx, tf in enumerate(batch["transforms"]):
            wx, _, wz, qx, qy, qz, qw, sx, _, sz = tf
            yaw = _yaw_from_quat_y((qx, qy, qz, qw))
            add_world_obb(f"inst_{slot}_{idx}", wx, wz, yaw, sx, sz, bmin_x, bmax_x, bmin_z, bmax_z, south_clear=use_south)

    return obstacles, world_polys


def build_heightfield_and_verify(scene: Dict[str, Any]) -> Tuple[Dict[str, Any], List[Dict[str, Any]], List[Tuple[float, float, float, float, Tuple[Tuple[float, float], ...]]]]:
    cell_m = spec.WALK_GRID_STEP_M  # 0.25m high-resolution terrain + obstacle parity grid
    min_x, max_x = spec.WORLD_MIN_X, spec.WORLD_MAX_X
    min_z, max_z = spec.WORLD_MIN_Z, spec.WORLD_MAX_Z
    cols = int(round((max_x - min_x) / cell_m)) + 1
    rows = int(round((max_z - min_z) / cell_m)) + 1

    obstacles, world_polys = build_vector_obstacles_from_scene(scene)
    bucket_sz = 4.0
    buckets: Dict[Tuple[int, int], List[Tuple[float, float, float, float, Tuple[Tuple[float, float], ...]]]] = {}
    for rec in world_polys:
        bx0, bx1, bz0, bz1, _ = rec
        for gx in range(int(math.floor(bx0 / bucket_sz)), int(math.floor(bx1 / bucket_sz)) + 1):
            for gz in range(int(math.floor(bz0 / bucket_sz)), int(math.floor(bz1 / bucket_sz)) + 1):
                buckets.setdefault((gx, gz), []).append(rec)

    heights: List[float] = [0.0] * (cols * rows)
    raw_walk = bytearray(cols * rows)

    for r in range(rows):
        wz = min_z + r * cell_m
        for c in range(cols):
            wx = min_x + c * cell_m
            idx = r * cols + c
            heights[idx] = round(sample_terrace_aware_height(wx, wz), 3)

            if wx < spec.PLAYABLE_MIN_X or wx > spec.PLAYABLE_MAX_X or wz < spec.PLAYABLE_MIN_Z or wz > spec.PLAYABLE_MAX_Z:
                continue
            blocked = False
            for bx0, bx1, bz0, bz1, poly in buckets.get((int(math.floor(wx / bucket_sz)), int(math.floor(wz / bucket_sz))), ()):
                if bx0 <= wx <= bx1 and bz0 <= wz <= bz1 and _point_in_poly_xy(wx, wz, poly):
                    blocked = True
                    break
            if not blocked:
                raw_walk[idx] = 1

    sc = int(round((WORLD_SPAWN[0] - min_x) / cell_m))
    sr = int(round((WORLD_SPAWN[2] - min_z) / cell_m))
    if not raw_walk[sr * cols + sc]:
        raise RuntimeError("Spawn cell blocked in heightfield!")

    visited = bytearray(cols * rows)
    q: deque[Tuple[int, int]] = deque([(sc, sr)])
    visited[sr * cols + sc] = 1
    while q:
        cc, cr = q.popleft()
        cur_h = heights[cr * cols + cc]
        for dc, dr in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nc, nr = cc + dc, cr + dr
            if 0 <= nc < cols and 0 <= nr < rows:
                nidx = nr * cols + nc
                if raw_walk[nidx] and not visited[nidx]:
                    if abs(heights[nidx] - cur_h) <= spec.MAX_STEP_DELTA_M:
                        visited[nidx] = 1
                        q.append((nc, nr))

    raw_total = int(sum(raw_walk))
    vis_total = int(sum(visited))
    if vis_total != raw_total:
        raise RuntimeError(f"Disconnected heightfield pockets detected: {vis_total} reachable vs {raw_total} walkable")

    hf = {
        "minX": min_x,
        "maxX": max_x,
        "minZ": min_z,
        "maxZ": max_z,
        "cols": cols,
        "rows": rows,
        "cellSizeM": cell_m,
        "heights": heights,
        "walkable": [int(v) for v in visited],
    }

    def check_hf_walkable(label: str, wx: float, wz: float) -> None:
        cc = int(round((wx - min_x) / cell_m))
        cr = int(round((wz - min_z) / cell_m))
        if not (0 <= cc < cols and 0 <= cr < rows) or not visited[cr * cols + cc]:
            raise RuntimeError(f"Heightfield unreachable for {label} at world ({wx:.2f}, {wz:.2f})")

    for a in spec.GAMEPLAY_ANCHORS:
        check_hf_walkable(a["id"], a["wx"], a["wz"])
    check_hf_walkable("shrine", 0.0, -10.2)
    for hm in spec.HERO_MANNEQUIN_POSES:
        check_hf_walkable(hm["id"], hm["wx"], hm["wz"])
    for label, bx, by in CROSS_FILE_FIXED_CHECKS:
        wx, wz = bundle_to_world(bx, by)
        check_hf_walkable(label, wx, wz)

    stalls = [p for p in spec.PROP_PLACEMENTS if p["kind"] == "market_stall"]
    for st in stalls:
        for off in spec.VENDOR_STAND_PROBE_OFFSETS_M:
            vx, vz = spec.compute_stall_vendor_stand_pos(st, off)
            check_hf_walkable(f"vendor_stand_{st['id']}@{off:.2f}m", vx, vz)

    return hf, obstacles, world_polys


# ==============================================================================
# SCENE.JSON COMPOSITION (MIXED GH_* + CORE_SONG_MING + SPLAT + HIGH CLUTTER)
# ==============================================================================
def build_scene_json() -> Dict[str, Any]:
    static_actors: List[Dict[str, Any]] = []
    batch_buckets: Dict[str, List[List[float]]] = {}

    def add_static(aid: str, slot: str, wx: float, wy: float, wz: float, rot_y: float = 0.0, scale: Optional[List[float]] = None) -> None:
        static_actors.append(
            {
                "id": aid,
                "meshSlot": slot,
                "pos": [round(wx, 3), round(wy, 3), round(wz, 3)],
                "quat": quat_from_rot_y(rot_y),
                "scale": scale if scale is not None else [1.0, 1.0, 1.0],
            }
        )

    def add_batch(slot: str, wx: float, wy: float, wz: float, rot_y: float = 0.0, scale: float = 1.0) -> None:
        q = quat_from_rot_y(rot_y)
        sc = round(float(scale), 4)
        batch_buckets.setdefault(slot, []).append(
            [round(wx, 3), round(wy, 3), round(wz, 3), q[0], q[1], q[2], q[3], sc, sc, sc]
        )

    # 1. Hero & shophouse buildings
    for b in spec.BUILDING_PLACEMENTS:
        slot = "gh_ferry_pavilion" if b["slot"] == "gh_ferry_dock_pavilion" else b["slot"]
        add_static(b["id"], slot, b["wx"], b["wy"], b["wz"], math.radians(b["rot_deg"]))

    for cid, wx, wy, wz, deg in EXTRA_1F_COTTAGES:
        add_static(cid, "gh_shophouse_1f", wx, wy, wz, math.radians(deg))

    # 2. Walls, corner piers, corral fences & carved bluestone balustrades (0.0cm seams & harmonious caps)
    courtyard_wall_pier_spans: Dict[str, Tuple[Tuple[float, float], Tuple[float, float]]] = {}
    pier_plaster_half_m = 0.28
    pier_tuck_m = 0.025  # Wall ends tuck 2.5cm inside pier plaster -> 0.0cm daylight slit, 0 exterior Z-fighting

    corral_w_bounds = next(w for w in spec.WALL_SEGMENTS if w["id"] == "Corral_Fence_W")["bounds"]
    corral_s_bounds = next(w for w in spec.WALL_SEGMENTS if w["id"] == "Corral_Fence_S")["bounds"]
    corral_cx = round(0.5 * (float(corral_w_bounds[0]) + float(corral_w_bounds[1])), 4)
    corral_cz = round(0.5 * (float(corral_s_bounds[2]) + float(corral_s_bounds[3])), 4)
    corral_n_z = float(corral_w_bounds[2])
    corral_e_x = float(corral_s_bounds[1])

    for w in spec.WALL_SEGMENTS:
        style = w["style"]
        if style == "seawall_kerb":
            continue
        x0, x1, z0, z1 = w["bounds"]
        wy = w["y"]
        h = w["h"]
        if style == "stair_balustrade":
            add_static(w["id"], "gh_terrace_balustrade", 0.5 * (x0 + x1), wy, 0.5 * (z0 + z1), 0.0, [1.0, 1.0, 1.0])
            continue
        if style == "terrace_pier":
            # Scale plaster shaft (base 0.56m) +2.5cm so BOTH seawall plinth and bluestone handrail tuck 1.25cm flush inside pier
            sx_pier = round(((x1 - x0) + 0.025) / 0.56, 4)
            sz_pier = round(((z1 - z0) + 0.025) / 0.56, 4)
            sy_pier = round((h + 0.03) / 2.55, 4)
            add_static(w["id"], "gh_wall_corner_pier", 0.5 * (x0 + x1), wy, 0.5 * (z0 + z1), 0.0, [sx_pier, sy_pier, sz_pier])
            continue

        sx = x1 - x0
        sz = z1 - z0
        is_horiz = sx >= sz
        length = sx if is_horiz else sz
        thick = sz if is_horiz else sx
        mid_x = 0.5 * (x0 + x1)
        mid_z = 0.5 * (z0 + z1)
        rot_y = 0.0 if is_horiz else math.pi * 0.5

        if style == "city_wall":
            slot, base_len, base_th, base_h = "gh_city_wall_segment", 12.0, 1.6, 4.2
        elif style == "timber_fence":
            slot, base_len, base_th, base_h = "gh_corral_fence", 2.0, 0.24, 1.05
            # Extend corral corner ends into Corral_Post_Corner to seal rail + plinth gaps (<= 0.015m)
            if w["id"] == "Corral_Fence_W":
                z1_ext = corral_cz - 0.09
                length = z1_ext - z0
                mid_z = 0.5 * (z0 + z1_ext)
            elif w["id"] == "Corral_Fence_S":
                x0_ext = corral_cx + 0.09
                length = x1 - x0_ext
                mid_x = 0.5 * (x0_ext + x1)
        elif style == "terrace_rail":
            slot, base_len, base_th, base_h = "gh_stone_balustrade", 4.0, 0.44, 0.90
        else:
            slot, base_len, base_th, base_h = "gh_courtyard_wall", 8.0, 0.6, 2.50
            pier_span = courtyard_wall_pier_spans.get(w["id"])
            if pier_span is not None:
                (p0x, p0z), (p1x, p1z) = pier_span
                end_offset = pier_plaster_half_m - pier_tuck_m
                mid_x = 0.5 * (p0x + p1x)
                mid_z = 0.5 * (p0z + p1z)
                if is_horiz:
                    length = abs(p1x - p0x) - 2.0 * end_offset
                else:
                    length = abs(p1z - p0z) - 2.0 * end_offset

        n_bays = max(1, int(round(length / base_len))) if style == "timber_fence" else max(1, int(math.ceil(length / base_len)))
        bay_len = length / n_bays
        for i in range(n_bays):
            t_mid = -0.5 * length + (i + 0.5) * bay_len
            cx = (mid_x + t_mid) if is_horiz else mid_x
            cz = mid_z if is_horiz else (mid_z + t_mid)
            if style == "terrace_rail":
                sc_vec = [1.0, 1.0, 1.0]
            elif style == "timber_fence":
                sc_vec = [round(bay_len / base_len, 4), 1.0, 1.0]
            else:
                sc_vec = [round(bay_len / base_len, 4), round(h / base_h, 4), round(max(0.65, thick / base_th), 4)]
            add_static(f"{w['id']}_{i+1}", slot, cx, wy, cz, rot_y, sc_vec)

    for pid, px, pz in (
        ("Corral_Post_Corner", corral_cx, corral_cz),
        ("Corral_Post_N", corral_cx, corral_n_z),
        ("Corral_Post_E", corral_e_x, corral_cz),
    ):
        add_static(pid, "gh_corral_post", px, 0.0, pz, 0.0, [1.0, 1.0, 1.0])

    # 3. Collidable market stalls, benches, umbrellas, tea tables, jars, bollards, lanterns
    prop_slot_map = {
        "umbrella_canopy": "gh_umbrella_canopy",
        "tea_table": "gh_tea_table_set",
        "stone_bench": "gh_stone_bench",
        "barrel_jars": "gh_barrel_jars_cluster",
        "drying_rack": "gh_drying_rack",
        "hitching_post": "gh_hitching_post",
        "mooring_bollard": "gh_mooring_bollard",
        "potted_greenery": "gh_potted_greenery",
    }
    stall_slot_map = {
        "silk": "gh_market_stall_silk",
        "tea": "gh_market_stall_tea",
        "produce": "gh_market_stall_produce",
        "noodle": "gh_market_stall_noodle",
        "porcelain": "gh_market_stall_porcelain",
        "herbs": "gh_market_stall_herbs",
    }
    for p in spec.PROP_PLACEMENTS:
        kind = p["kind"]
        wx, wy, wz = p["wx"], p["wy"], p["wz"]
        rot = math.radians(p.get("rot_deg", 0.0))
        if kind == "market_stall":
            variant = str(p.get("stall_variant", "silk" if p.get("color_variant") == "indigo" else "tea"))
            slot = stall_slot_map.get(variant, "gh_market_stall_silk")
            add_static(p["id"], slot, wx, wy, wz, rot)
        elif kind == "sword_stele":
            add_static(p["id"], "gh_sword_stele", wx, wy, wz, rot)
        elif kind == "relay_stele":
            add_static(p["id"], "cm_relay_stone_stele", wx, wy, wz, rot)
        elif kind in ("street_lantern", "stone_lantern"):
            add_batch("gh_lantern_pole", wx, wy, wz, rot, 1.0)
        elif kind == "courtyard_lantern":
            add_batch("cm_stone_lantern_post", wx, wy, wz, rot, 1.0)
        elif kind == "earth_rockery":
            add_static(p["id"], "dtd_coastal_boulder_a", wx, wy, wz, rot, [1.05, 1.05, 1.05])
        elif kind == "herb_bed":
            add_static(p["id"], "cm_herb_plot_bed", wx, wy, wz, rot)
        elif kind == "crate_cluster":
            add_static(p["id"], "cm_wine_jars_and_herb_racks", wx, wy, wz, rot, [0.95, 0.95, 0.95])
        elif kind in prop_slot_map:
            add_batch(prop_slot_map[kind], wx, wy, wz, rot, 1.0)

    for pid, slot, wx, wy, wz, ry, sc, _, _ in EXTRA_STATIC_PROPS:
        add_static(pid, slot, wx, wy, wz, ry, [sc, sc, sc])

    for lx, lz in EXTRA_LANTERN_POSTS:
        add_batch("cm_stone_lantern_post", lx, 0.0, lz, 0.0, 1.0)

    # 4. Moored Wooden Sampans hugging the Inverted-L Pier East Wing
    for sp in spec.SAMPAN_PLACEMENTS:
        add_static(sp["id"], "cm_sampan_boat", sp["wx"], sp["wy"], sp["wz"], math.radians(sp["rot_deg"]))

    # 5. Bespoke 3-species unified planter-tree GLBs (0 loose planters, 0 corner grass tufts, 0 Ext_* trees!)
    tree_slot_map = {
        "willow": "gh_planter_willow",
        "peach": "gh_planter_peach",
        "pine": "gh_planter_pine",
    }
    for t in spec.TREE_PLACEMENTS:
        slot = tree_slot_map[t["kind"]]
        wx, wy, wz = float(t["wx"]), float(t["wy"]), float(t["wz"])
        add_batch(slot, wx, wy, wz, 0.0, float(t.get("scale", 1.0)))

    # 6. South Lake aquatic lotus clusters & shoreline reeds hugging seawall & L-pier cove
    lotus_spots = [
        (-28.0, 18.5), (-18.5, 21.2), (-9.2, 17.8), (-6.5, 23.5),
        (18.5, 22.4), (24.0, 18.2), (33.5, 21.6), (41.0, 17.4),
        (-38.0, 19.8), (4.0, 23.2),
    ]
    for idx, (lx, lz) in enumerate(lotus_spots):
        add_batch("cm_lotus_pad_and_bloom", lx, spec.Y_SOUTH_LAKE + 0.01, lz, idx * 0.85, 1.0)

    reed_spots = [
        (-41.0, 14.7), (-30.0, 14.7), (-19.0, 14.7), (-8.5, 14.7),
        (5.3, 14.7), (18.5, 14.7), (29.5, 14.7), (41.0, 14.7),
    ]
    for idx, (rx, rz) in enumerate(reed_spots):
        add_batch("dtd_shore_reeds", rx, spec.Y_SOUTH_LAKE - 0.08, rz, idx * 0.65, 1.0)

    instanced_batches = [
        {
            "meshSlot": slot,
            "source": "foliage" if REUSABLE_KIT_MESHES[slot]["isFoliage"] else "jh_ism",
            "isFoliage": bool(REUSABLE_KIT_MESHES[slot]["isFoliage"]),
            "transforms": tfs,
        }
        for slot, tfs in sorted(batch_buckets.items())
    ]

    # Warm district lantern point lights (splash golden amber pools onto stairs, stalls, pier & gates!)
    point_lights = [
        {"id": "pl_plaza_nw", "pos": [-5.35, 2.1, -2.50], "color": "#ff9e38", "intensity": 9.0, "distance": 18.0},
        {"id": "pl_plaza_ne", "pos": [5.35, 2.1, -2.50], "color": "#ff9e38", "intensity": 9.0, "distance": 18.0},
        {"id": "pl_terrace_top", "pos": [-5.6, 3.2, -10.8], "color": "#ffa442", "intensity": 8.6, "distance": 18.0},
        {"id": "pl_avenue_w", "pos": [-33.30, 2.1, -1.80], "color": "#ffaa4a", "intensity": 7.6, "distance": 20.0},
        {"id": "pl_avenue_e", "pos": [23.90, 2.1, 2.75], "color": "#ffaa4a", "intensity": 7.6, "distance": 20.0},
        {"id": "pl_ferry_pier", "pos": [5.5, 1.3, 17.85], "color": "#ff9e42", "intensity": 8.4, "distance": 22.0},
        {"id": "pl_gate_west", "pos": [-42.5, 2.4, 11.05], "color": "#ffaa4e", "intensity": 7.5, "distance": 20.0},
        {"id": "pl_gate_east", "pos": [42.9, 2.4, 11.05], "color": "#ffaa4e", "intensity": 7.5, "distance": 20.0},
    ]

    npc_role_map = {
        "npc_gia_hung_merchant": "merchant",
        "npc_master_earth": "profession_master",
    }
    npcs = [
        {"id": a["id"], "role": npc_role_map.get(a["id"], "npc"), "pos": [a["wx"], a["wy"], a["wz"]]}
        for a in spec.GAMEPLAY_ANCHORS
        if a["kind"] == "npc"
    ]
    portal_meta = {
        "portal_gia_hung_to_thanh_phong": ("zone_starter_courtyard", "Thanh Phong Thon"),
        "portal_gia_hung_to_road_so_cap": ("road_so_cap_giang_nam", "Quan Dao So Cap"),
    }
    portals = [
        {
            "targetZoneId": portal_meta[a["id"]][0],
            "label": portal_meta[a["id"]][1],
            "pos": [a["wx"], a["wy"], a["wz"]],
        }
        for a in spec.GAMEPLAY_ANCHORS
        if a["kind"] == "portal"
    ]
    node_elem_map = {
        "node_gia_hung_escort_post_unlimited": "earth",
        "node_gia_hung_hearth_unlimited": "fire",
        "node_gia_hung_rare_herb_contested": "water",
    }
    gather_nodes = [
        {"id": a["id"], "element": node_elem_map.get(a["id"], "earth"), "pos": [a["wx"], a["wy"], a["wz"]]}
        for a in spec.GAMEPLAY_ANCHORS
        if a["kind"] == "node"
    ]

    used_slots = {a["meshSlot"] for a in static_actors} | {b["meshSlot"] for b in instanced_batches}
    active_meshes = {k: v for k, v in REUSABLE_KIT_MESHES.items() if k in used_slots}

    return {
        "schemaVersion": "1.0.0-ws3d-wutong-proto",
        "sourceMap": "JiangNan/Original/GiaHung18C",
        "assetBaseDir": ASSET_BASE_DIR,
        "enableFourSeasons": True,
        "smoothGroundFilter": False,
        "pixelWaterMode": False,
        "originOffsetM": [0.0, 0.0, 0.0],
        "boundsM": {
            "minX": spec.WORLD_MIN_X,
            "maxX": spec.WORLD_MAX_X,
            "minY": spec.Y_LAKEBED,
            "maxY": 16.0,
            "minZ": spec.WORLD_MIN_Z,
            "maxZ": spec.WORLD_MAX_Z,
        },
        "landscape": {
            "glb": "landscape.glb",
            "albedoTexture": "textures/terrain_olive_grass.png",
            "splatTexture": "splat.png",
            "earthTexture": "textures/gh_planter_soil.png",
            "pebbleTexture": "textures/gh_seawall_stone.png",
            "groundRepeatM": 5.5,
            "smoothGroundFilter": False,
            "enableFourSeasons": True,
            "pixelWaterMode": False,
            "heightfieldUrl": "heightfield.json",
            "preserveEmbeddedMaterials": True,
        },
        "meshes": active_meshes,
        "staticActors": static_actors,
        "instancedBatches": instanced_batches,
        "waterPlanes": [
            {
                "id": "water_south_lake",
                "center": [0.0, spec.Y_SOUTH_LAKE, 0.5 * (spec.HARBOR_EDGE_Z + spec.WORLD_MAX_Z)],
                "size": [spec.WORLD_W, spec.WORLD_MAX_Z - spec.HARBOR_EDGE_Z],
                "waterY": spec.Y_SOUTH_LAKE,
                "useDepthMap": True,
            }
        ],
        "pointLights": point_lights,
        "hearthZones": [
            {"wx": 2.804, "wy": 0.6, "wz": 8.489, "radiusM": 3.5},
        ],
        "anchors": {
            "spawn": list(WORLD_SPAWN),
            "worldScalePxPerMeter": PX_PER_M,
            "playableBoundsM": PLAYABLE_BOUNDS,
            "shrine": [0.0, spec.Y_NORTH_TERRACE, -10.2],
            "npcs": npcs,
            "portals": portals,
            "gatherNodes": gather_nodes,
        },
    }


# ==============================================================================
# MCS BUNDLE COMPILER + A* ROUTE VERIFICATION (12px & 36px GUIDING WIND)
# ==============================================================================
def compile_mcs_bundle(projected_obstacles: List[Dict[str, Any]]) -> Dict[str, Any]:
    walk_hash = hashlib.sha256(json.dumps(projected_obstacles, sort_keys=True).encode("utf-8")).hexdigest()
    return {
        "schemaVersion": "1.0.0-mcs",
        "sceneId": "town_gia_hung",
        "publishRevision": f"ws3d-orig-gia_hung-{walk_hash[:12]}",
        "zoneWidth": ZONE_W,
        "zoneHeight": ZONE_H,
        "projectionRef": "ws3d-orig-gia_hung@v5-glb-obb",
        "worldGeometry": {
            "tiers": [{"id": "t0", "elevationUnits": 0}],
            "projectionScale": 1,
            "tierOffsets": {"t0": {"x": 0, "y": 0}},
            "projectedWalkSurfaces": [
                {
                    "id": "ws3d_gia_hung_playable_surface",
                    "points": [
                        {"x": 24.0, "y": 24.0},
                        {"x": float(ZONE_W - 24), "y": 24.0},
                        {"x": float(ZONE_W - 24), "y": float(ZONE_H - 24)},
                        {"x": 24.0, "y": float(ZONE_H - 24)},
                    ],
                    "provenance": "surface",
                }
            ],
            "projectedObstacles": projected_obstacles,
            "actorProfiles": [
                {
                    "id": "human",
                    "actorFoot": {"radiusX": 1, "radiusY": 1},
                    "plannerFoot": {"radiusX": 1, "radiusY": 1},
                }
            ],
        },
        "spawns": [
            {"id": "safe_spawn", "actorProfileId": "human", "projected": {"x": SAFE_SPAWN_BX, "y": SAFE_SPAWN_BY}}
        ],
        "compileReport": {"ok": True, "errors": [], "warnings": [], "walkHash": walk_hash},
    }


def verify_bundle_routes(bundle: Dict[str, Any]) -> None:
    polys: List[Tuple[float, float, float, float, Tuple[Tuple[float, float], ...]]] = []
    for obs in bundle["worldGeometry"]["projectedObstacles"]:
        pts = tuple((float(p["x"]), float(p["y"])) for p in obs["points"])
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        polys.append((min(xs), max(xs), min(ys), max(ys), pts))

    def is_blocked(px: float, py: float) -> bool:
        for x0, x1, y0, y1, pts in polys:
            if x0 <= px <= x1 and y0 <= py <= y1 and _point_in_poly_xy(px, py, pts):
                return True
        return False

    targets: List[Tuple[str, int, int]] = []
    for a in spec.GAMEPLAY_ANCHORS:
        bx, by = world_to_bundle(a["wx"], a["wz"])
        targets.append((a["id"], bx, by))
    for label, bx, by in CROSS_FILE_FIXED_CHECKS:
        targets.append((label, bx, by))
    for st in spec.PROP_PLACEMENTS:
        if st["kind"] == "market_stall":
            vx, vz = spec.compute_stall_vendor_stand_pos(st, spec.VENDOR_STAND_OFFSET_M)
            bx, by = world_to_bundle(vx, vz)
            targets.append((f"vendor_stand_{st['id']}", bx, by))

    for name, bx, by in targets:
        if is_blocked(bx, by):
            raise RuntimeError(f"Bundle point blocked for {name}: ({bx}, {by})")

    for cell_px in (12, 36):
        gcols = int(math.ceil(ZONE_W / cell_px))
        grows = int(math.ceil(ZONE_H / cell_px))
        blocked_grid = bytearray(gcols * grows)
        for gr in range(grows):
            cy = gr * cell_px + cell_px * 0.5
            for gc in range(gcols):
                cx = gc * cell_px + cell_px * 0.5
                if is_blocked(cx, cy):
                    blocked_grid[gr * gcols + gc] = 1

        def nearest_open(px: float, py: float) -> Tuple[int, int]:
            sc = max(0, min(gcols - 1, int(px // cell_px)))
            sr = max(0, min(grows - 1, int(py // cell_px)))
            if not blocked_grid[sr * gcols + sc]:
                return (sc, sr)
            for rad in range(1, 4):
                for dr in range(-rad, rad + 1):
                    for dc in range(-rad, rad + 1):
                        nc, nr = sc + dc, sr + dr
                        if 0 <= nc < gcols and 0 <= nr < grows and not blocked_grid[nr * gcols + nc]:
                            return (nc, nr)
            raise RuntimeError(f"No open {cell_px}px cell near ({px}, {py})")

        start = nearest_open(SAFE_SPAWN_BX, SAFE_SPAWN_BY)
        vis = bytearray(gcols * grows)
        dq = deque([start])
        vis[start[1] * gcols + start[0]] = 1
        while dq:
            cc, cr = dq.popleft()
            for dc, dr in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)):
                nc, nr = cc + dc, cr + dr
                if 0 <= nc < gcols and 0 <= nr < grows and not blocked_grid[nr * gcols + nc] and not vis[nr * gcols + nc]:
                    vis[nr * gcols + nc] = 1
                    dq.append((nc, nr))

        for name, bx, by in targets:
            if name == "spawn" or name.startswith("vendor_stand_"):
                sc = max(0, min(gcols - 1, int(bx // cell_px)))
                sr = max(0, min(grows - 1, int(by // cell_px)))
                if blocked_grid[sr * gcols + sc]:
                    raise RuntimeError(f"Exact {cell_px}px grid cell blocked without snapping for {name} ({bx}, {by})")
            tc, tr = nearest_open(bx, by)
            if not vis[tr * gcols + tc]:
                raise RuntimeError(f"Unreachable {cell_px}px A* route to {name} ({bx}, {by})")
        print(f"Verified {len(targets)} anchors on {cell_px}px grid A* from safeSpawn ({SAFE_SPAWN_BX}, {SAFE_SPAWN_BY})")


def sync_zone_manifest_ts() -> None:
    src = MANIFEST_TS_PATH.read_text(encoding="utf-8")

    src, _ = re.subn(
        r"(Static M3 Gia Hung Town manifest \()[^)]+(\))",
        rf"\g<1>{spec.WORLD_W:g}x{spec.WORLD_D:g}m coastal inverted-T -> {ZONE_W}x{ZONE_H}px\g<2>",
        src,
        count=1,
    )
    src, n_ppm = re.subn(r"pxPerMeter:\s*[0-9.]+,", f"pxPerMeter: {PX_PER_M},", src, count=1)
    if n_ppm != 1:
        raise RuntimeError("Failed to update pxPerMeter in giaHungZoneManifest.ts")

    anchor_by_id = {a["id"]: world_to_bundle(a["wx"], a["wz"]) for a in spec.GAMEPLAY_ANCHORS}

    for pid in ("portal_gia_hung_to_thanh_phong", "portal_gia_hung_to_road_so_cap"):
        bx, by = anchor_by_id[pid]
        pat = re.compile(
            rf"(id:\s*'{re.escape(pid)}',\s*\r?\n\s*zoneId:\s*GIA_HUNG_TOWN_ID,\s*\r?\n\s*x:\s*)\d+(,\s*\r?\n\s*y:\s*)\d+",
            re.MULTILINE,
        )
        src, n = pat.subn(rf"\g<1>{bx}\g<2>{by}", src, count=1)
        if n != 1:
            raise RuntimeError(f"Failed to sync portal {pid} in giaHungZoneManifest.ts")

    rx, ry = anchor_by_id["relay_town_gia_hung"]
    src, n_rel = re.subn(
        r"(id:\s*'relay_town_gia_hung',\s*\r?\n[^\n]*\r?\n\s*position:\s*\{\s*x:\s*)\d+(,\s*y:\s*)\d+(\s*\})",
        rf"\g<1>{rx}\g<2>{ry}\g<3>",
        src,
        count=1,
    )
    if n_rel != 1:
        raise RuntimeError("Failed to sync relay_town_gia_hung in giaHungZoneManifest.ts")

    npc_ids = [
        "npc_gia_hung_merchant",
        "npc_master_earth",
    ]
    for nid in npc_ids:
        nx, ny = anchor_by_id[nid]
        pat = re.compile(
            rf"(npcId:\s*'{re.escape(nid)}',[\s\S]*?position:\s*\{{[\s\r\n]*x:\s*)\d+(,\s*y:\s*)\d+([\s\r\n]*\}})",
            re.MULTILINE,
        )
        src, n = pat.subn(rf"\g<1>{nx}\g<2>{ny}\g<3>", src, count=1)
        if n != 1:
            raise RuntimeError(f"Failed to sync NPC {nid} in giaHungZoneManifest.ts")

    MANIFEST_TS_PATH.write_text(src, encoding="utf-8")
    print(f"Synced {MANIFEST_TS_PATH} (pxPerMeter={PX_PER_M}, 2 portals, 1 relay, {len(npc_ids)} NPCs)")


def verify_scene_geometry_and_doorways(scene: Dict[str, Any]) -> None:
    """Validates ALL scene staticActors + instancedBatches against real GLB bounds & doorway clear zones."""
    meshes_meta = scene["meshes"]

    def world_aabb(pos: Sequence[float], quat: Sequence[float], scale: Sequence[float], bminx: float, bmaxx: float, bminz: float, bmaxz: float) -> Tuple[float, float, float, float]:
        yaw = _yaw_from_quat_y(quat)
        ca, sa = math.cos(yaw), math.sin(yaw)
        xs = [pos[0] + lx * ca + lz * sa for lx in (bminx * scale[0], bmaxx * scale[0]) for lz in (bminz * scale[2], bmaxz * scale[2])]
        zs = [pos[2] - lx * sa + lz * ca for lx in (bminx * scale[0], bmaxx * scale[0]) for lz in (bminz * scale[2], bmaxz * scale[2])]
        return (min(xs), max(xs), min(zs), max(zs))

    solids_g: List[Dict[str, Any]] = []
    solids_f: List[Dict[str, Any]] = []
    for a in scene["staticActors"]:
        slot = a["meshSlot"]
        mdef = meshes_meta[slot]
        if mdef["category"] == "foliage":
            continue
        bx0, bx1, bz0, bz1 = inspect_glb_xz_bounds(mdef["glb"], max_y=2.6)
        fx0, fx1, fz0, fz1 = inspect_glb_xz_bounds(mdef["glb"])
        solids_g.append({"id": a["id"], "owner_id": a["id"], "slot": slot, "kind": mdef["category"], "bounds": world_aabb(a["pos"], a["quat"], a["scale"], bx0, bx1, bz0, bz1), "y": a["pos"][1]})
        solids_f.append({"id": a["id"], "owner_id": a["id"], "slot": slot, "kind": mdef["category"], "bounds": world_aabb(a["pos"], a["quat"], a["scale"], fx0, fx1, fz0, fz1), "y": a["pos"][1]})
    for b in scene["instancedBatches"]:
        slot = b["meshSlot"]
        mdef = meshes_meta[slot]
        if mdef["category"] == "foliage":
            continue
        is_tree = mdef["category"] == "tree"
        bx0, bx1, bz0, bz1 = inspect_glb_xz_bounds(mdef["glb"], max_y=0.45 if is_tree else None, exclude_foliage_mats=is_tree or slot == "gh_potted_greenery")
        for idx, tf in enumerate(b["transforms"]):
            box = world_aabb(tf[:3], tf[3:7], tf[7:10], bx0, bx1, bz0, bz1)
            rec = {"id": f"{slot}#{idx}", "owner_id": f"{slot}#{idx}", "slot": slot, "kind": mdef["category"], "bounds": box, "y": tf[1]}
            solids_g.append(rec)
            solids_f.append(rec)

    overlaps: List[str] = []
    for i in range(len(solids_g)):
        a = solids_g[i]
        af = solids_f[i]
        for j in range(i + 1, len(solids_g)):
            b = solids_g[j]
            bf = solids_f[j]
            if abs(float(a["y"]) - float(b["y"])) > 0.4:
                continue
            if a["kind"] == "wall_fence" and b["kind"] == "wall_fence":
                continue
            if (a["slot"] == "gh_city_gatehouse" and b["kind"] == "wall_fence") or (b["slot"] == "gh_city_gatehouse" and a["kind"] == "wall_fence"):
                continue
            if spec.boxes_overlap_2d(a["bounds"], b["bounds"], eps=1e-3):
                overlaps.append(f"GROUND:{a['id']} ({a['slot']}) <-> {b['id']} ({b['slot']})")
            elif a["kind"] != "wall_fence" and b["kind"] != "wall_fence" and spec.boxes_overlap_2d(af["bounds"], bf["bounds"], eps=1e-3):
                overlaps.append(f"EAVE:{a['id']} ({a['slot']}) <-> {b['id']} ({b['slot']})")
    if overlaps:
        raise RuntimeError(f"Scene GLB overlaps detected: {overlaps}")

    intruders = spec.validate_doorway_clear_zones(solids_g)
    if intruders:
        raise RuntimeError(f"Scene doorway clear-zone intrusions detected: {intruders}")


def main() -> None:
    ZONE_DIR.mkdir(parents=True, exist_ok=True)
    scene = build_scene_json()
    verify_scene_geometry_and_doorways(scene)
    SCENE_JSON_PATH.write_text(json.dumps(scene, indent=2) + "\n", encoding="utf-8")
    total_batch_inst = sum(len(b["transforms"]) for b in scene["instancedBatches"])
    print(
        f"Wrote {SCENE_JSON_PATH} (meshes={len(scene['meshes'])}, "
        f"static={len(scene['staticActors'])}, instanced={total_batch_inst}, "
        f"lights={len(scene['pointLights'])}, splat={scene['landscape'].get('splatTexture')})"
    )

    hf, obstacles, _ = build_heightfield_and_verify(scene)
    HEIGHTFIELD_JSON_PATH.write_text(json.dumps(hf, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {HEIGHTFIELD_JSON_PATH} ({hf['cols']}x{hf['rows']}, {round(HEIGHTFIELD_JSON_PATH.stat().st_size/1024, 1)} KB)")

    bundle = compile_mcs_bundle(obstacles)
    verify_bundle_routes(bundle)
    BUNDLE_JSON_PATH.write_text(json.dumps(bundle, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {BUNDLE_JSON_PATH} (obs={len(bundle['worldGeometry']['projectedObstacles'])}, {round(BUNDLE_JSON_PATH.stat().st_size/1024, 1)} KB)")

    sync_zone_manifest_ts()


if __name__ == "__main__":
    main()
