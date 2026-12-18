#!/usr/bin/env python3
"""
Wave 6G: Build 100% original 18C HD-2D 3D map `dao_hiep_khach` (Dao Hiep Khach - Hero Island)
using Blender 5.2 headless.
126m x 98m (5796 x 2795 px @ 46.0 x 28.52 px/m), North-uphill 23.09 deg perspective,
3 vertical tiers:
  1. South Stormy Pier (Y = 0.0m, safeRect) with volcanic sea stacks, timber pier, black-sail Envoy junk, return boat portal to town_gia_hung
  2. Mid-Plateau Dien Lap Bat (Y = 2.4m, safeRect) with solid stairs, dark-slate Banquet Hall facade, Laba Cauldron, banquet tables, Envoy banners
  3. North Summit Dong Thach Bich Thai Huyen (Y = 4.8m, unsafe) with 100% obstacle-free circular combat terrace (R >= 12m around (0, -24.5))
     backed by towering 24-verse dhk_thai_huyen_wall.glb and stormy volcanic north_vista_parallax.png.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from sect_zone_build_utils import (
    DATA_MAPS_ROOT,
    MAPS_ROOT,
    MESH_DIR,
    ORIGINAL_ZONES_ROOT,
    PX_PER_METER,
    PX_PER_METER_Z,
    R_BODY_M,
    ZoneCoordMapper,
    audit_heightfield_bundle_parity,
    build_heightfield_and_audit,
    build_reusable_mesh_catalog,
    compile_mcs_bundle,
    fbm2d,
    make_blender_landscape_builder,
    make_playable_border_obstacles,
    make_rect_obs,
    make_world_poly_obs,
    obb_corners,
    read_glb_bbox,
    rot_y_deg_to_quat,
    rotate_threejs_xz,
    run_blender_script,
    verify_bundle_astar_routes,
    write_scene3d_json,
    write_zone_manifest_ts,
    write_zone_splat_png,
)

ZONE_ID = "dao_hiep_khach"
ZONE_DIR = ORIGINAL_ZONES_ROOT / ZONE_ID
LANDSCAPE_GLB = ZONE_DIR / "landscape.glb"
SPLAT_PNG = ZONE_DIR / "splat.png"
SCENE_JSON = ZONE_DIR / "scene.json"
HEIGHTFIELD_JSON = ZONE_DIR / "heightfield.json"
SCENE3D_JSON = MAPS_ROOT / ZONE_ID / "scene3d.json"
BUNDLE_JSON = DATA_MAPS_ROOT / f"{ZONE_ID}.bundle.json"
MANIFEST_TS = DATA_MAPS_ROOT / "daoHiepKhachZoneManifest.ts"

WORLD_MIN_X, WORLD_MAX_X = -63.0, 63.0
WORLD_MIN_Z, WORLD_MAX_Z = -49.0, 49.0
WORLD_W = WORLD_MAX_X - WORLD_MIN_X  # 126.0m
WORLD_D = WORLD_MAX_Z - WORLD_MIN_Z  # 98.0m
ZONE_W_PX = round(WORLD_W * PX_PER_METER)  # 5796 px
ZONE_H_PX = round(WORLD_D * PX_PER_METER_Z)  # 2795 px

WATER_Y = -0.55
Y_SEABED = -1.65
Y_PIER = 0.0
Y_BANQUET = 2.4
Y_SUMMIT = 4.8

# Core architectural rectangles (world meters)
# South Pier + Quay landing
PIER_X0, PIER_X1 = -5.5, 5.5
PIER_Z0, PIER_Z1 = 21.5, 38.5
QUAY_X0, QUAY_X1 = -16.0, 16.0
QUAY_Z0, QUAY_Z1 = 19.5, 25.0

# Stair 1: South Quay (Y=0.0) -> Mid-Plateau Dien Lap Bat (Y=2.4)
ST1_X0, ST1_X1 = -4.2, 4.2
ST1_Z_BOT, ST1_Z_TOP = 20.5, 13.5

# Mid-Plateau Dien Lap Bat courtyard (Y=2.4)
PLAT_X0, PLAT_X1 = -28.0, 28.0
PLAT_Z0, PLAT_Z1 = -3.5, 13.5

# Stair 2: Mid-Plateau (Y=2.4) -> North Summit (Y=4.8)
ST2_X0, ST2_X1 = -4.6, 4.6
ST2_Z_BOT, ST2_Z_TOP = -3.5, -11.5

# North Summit Dong Thach Bich Thai Huyen (Y=4.8)
SUMMIT_X0, SUMMIT_X1 = -30.0, 30.0
SUMMIT_Z0, SUMMIT_Z1 = -43.5, -11.5
ARENA_CX, ARENA_CZ = 0.0, -24.5
ARENA_CLEAR_R = 12.2

SAFE_SPAWN_W = (0.0, 32.5)
PORTAL_RETURN_W = (0.0, 36.2)
KN09C_WALL_SPOT_W = (0.0, -33.2)
KN09D_BOSS_SPOT_W = (0.0, -25.0)


def in_rect(wx: float, wz: float, x0: float, x1: float, z0: float, z1: float) -> bool:
    return x0 <= wx <= x1 and z0 <= wz <= z1


def terrain_y(wx: float, wz: float) -> float:
    # North Summit plateau (Y = 4.8)
    if in_rect(wx, wz, SUMMIT_X0, SUMMIT_X1, SUMMIT_Z0, SUMMIT_Z1):
        return Y_SUMMIT
    # Stair 2 ramp
    if in_rect(wx, wz, ST2_X0 - 0.8, ST2_X1 + 0.8, ST2_Z_TOP, ST2_Z_BOT):
        t = (ST2_Z_BOT - wz) / max(1e-5, ST2_Z_BOT - ST2_Z_TOP)
        return Y_BANQUET + (Y_SUMMIT - Y_BANQUET) * max(0.0, min(1.0, t))
    # Mid-Plateau Dien Lap Bat (Y = 2.4)
    if in_rect(wx, wz, PLAT_X0, PLAT_X1, PLAT_Z0, PLAT_Z1):
        return Y_BANQUET
    # Stair 1 ramp
    if in_rect(wx, wz, ST1_X0 - 0.8, ST1_X1 + 0.8, ST1_Z_TOP, ST1_Z_BOT):
        t = (ST1_Z_BOT - wz) / max(1e-5, ST1_Z_BOT - ST1_Z_TOP)
        return Y_PIER + (Y_BANQUET - Y_PIER) * max(0.0, min(1.0, t))
    # South Quay + Pier (Y = 0.0)
    if in_rect(wx, wz, QUAY_X0, QUAY_X1, QUAY_Z0, QUAY_Z1) or in_rect(wx, wz, PIER_X0, PIER_X1, PIER_Z0, PIER_Z1):
        return Y_PIER
    # Surrounding volcanic rock shoulders / seabed
    if -40.0 <= wx <= 40.0 and -45.5 <= wz <= 18.0:
        return Y_BANQUET - 0.6 if wz > -10.0 else Y_SUMMIT - 0.9
    return Y_SEABED


def is_walkable_surface(wx: float, wz: float) -> bool:
    if in_rect(wx, wz, PIER_X0 + 0.4, PIER_X1 - 0.4, PIER_Z0, PIER_Z1 - 0.5):
        return True
    if in_rect(wx, wz, QUAY_X0 + 1.0, QUAY_X1 - 1.0, QUAY_Z0 + 0.4, QUAY_Z1 - 0.6):
        return True
    if in_rect(wx, wz, ST1_X0 + 0.3, ST1_X1 - 0.3, ST1_Z_TOP - 0.5, ST1_Z_BOT + 0.5):
        return True
    if in_rect(wx, wz, PLAT_X0 + 2.5, PLAT_X1 - 2.5, PLAT_Z0 + 0.6, PLAT_Z1 - 0.6):
        return True
    if in_rect(wx, wz, ST2_X0 + 0.3, ST2_X1 - 0.3, ST2_Z_TOP - 0.5, ST2_Z_BOT + 0.5):
        return True
    if in_rect(wx, wz, SUMMIT_X0 + 4.0, SUMMIT_X1 - 4.0, SUMMIT_Z0 + 5.5, SUMMIT_Z1 - 0.6):
        return True
    return False


# ==============================================================================
# BLENDER 5.2 HEADLESS LANDSCAPE MESH BUILDER
# ==============================================================================
def build_landscape_in_blender() -> None:
    mat_specs = [
        ("Mat_BasaltFlagstone", "dhk_basalt_flagstone.png", 0.84),  # 0: banquet & summit pavers
        ("Mat_VolcanicBasalt", "dhk_volcanic_basalt.png", 0.92),  # 1: cliffs, shoulders, risers
        ("Mat_TimberDeck", "dhk_black_sail_cloth.png", 0.80),  # 2: timber pier landing accent
        ("Mat_SeabedDark", "dhk_volcanic_basalt.png", 0.96),  # 3: deep seabed under water
        ("Mat_StairTread", "dhk_basalt_flagstone.png", 0.80),  # 4: stair treads
        ("Mat_StairNosing", "vd_courtyard_stone.png", 0.72),  # 5: crisp light nosing highlight
    ]
    BuilderCls = make_blender_landscape_builder(mat_specs)
    b = BuilderCls()

    # Seabed floor across full 126x98m bounds
    b.emit_ground_quad(WORLD_MIN_X, WORLD_MAX_X, WORLD_MIN_Z, WORLD_MAX_Z, lambda _x, _z: Y_SEABED, 3, step_x=14.0, step_z=14.0)

    # Outer volcanic rock shoulders flanking Mid-Plateau & North Summit (visual coastal crag silhouette)
    b.emit_ground_quad(-40.0, PLAT_X0, PLAT_Z0, 17.5, lambda _x, _z: Y_BANQUET - 0.6, 1, step_x=6.0, step_z=6.0)
    b.emit_ground_quad(PLAT_X1, 40.0, PLAT_Z0, 17.5, lambda _x, _z: Y_BANQUET - 0.6, 1, step_x=6.0, step_z=6.0)
    b.emit_ground_quad(-40.0, SUMMIT_X0, -45.5, SUMMIT_Z1, lambda _x, _z: Y_SUMMIT - 0.9, 1, step_x=6.0, step_z=6.0)
    b.emit_ground_quad(SUMMIT_X1, 40.0, -45.5, SUMMIT_Z1, lambda _x, _z: Y_SUMMIT - 0.9, 1, step_x=6.0, step_z=6.0)

    # South Pier & Basalt Quay (Y = 0.0)
    b.emit_ground_quad(PIER_X0, PIER_X1, PIER_Z0, PIER_Z1, lambda _x, _z: Y_PIER, 0, step_x=2.75, step_z=3.0)
    b.emit_ground_quad(QUAY_X0, QUAY_X1, QUAY_Z0, QUAY_Z1, lambda _x, _z: Y_PIER, 0, step_x=4.0, step_z=2.75)
    # Quay & Pier seawall drops into seabed
    b.emit_vertical_wall((PIER_X0, PIER_Z1), (PIER_X1, PIER_Z1), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_PIER, 1)
    b.emit_vertical_wall((PIER_X0, PIER_Z0), (PIER_X0, PIER_Z1), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_PIER, 1)
    b.emit_vertical_wall((PIER_X1, PIER_Z1), (PIER_X1, PIER_Z0), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_PIER, 1)
    b.emit_vertical_wall((QUAY_X0, QUAY_Z1), (PIER_X0, QUAY_Z1), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_PIER, 1)
    b.emit_vertical_wall((PIER_X1, QUAY_Z1), (QUAY_X1, QUAY_Z1), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_PIER, 1)
    b.emit_vertical_wall((QUAY_X0, QUAY_Z0), (QUAY_X0, QUAY_Z1), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_PIER, 1)
    b.emit_vertical_wall((QUAY_X1, QUAY_Z1), (QUAY_X1, QUAY_Z0), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_PIER, 1)

    # Stair 1: 12 crisp carved basalt steps + SOLID crack-free cheek stringers!
    b.emit_stepped_stair_z(ST1_X0, ST1_X1, ST1_Z_BOT, ST1_Z_TOP, Y_PIER, Y_BANQUET, 12, 4, 5, 1)
    for sx0, sx1 in ((ST1_X0 - 0.85, ST1_X0), (ST1_X1, ST1_X1 + 0.85)):
        b.emit_ground_quad(sx0, sx1, ST1_Z_TOP, ST1_Z_BOT, lambda _x, z: Y_PIER + (Y_BANQUET - Y_PIER) * max(0.0, min(1.0, (ST1_Z_BOT - z) / (ST1_Z_BOT - ST1_Z_TOP))) + 0.28, 1, step_x=0.85, step_z=1.0)
        b.emit_vertical_wall((sx0, ST1_Z_BOT), (sx1, ST1_Z_BOT), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_PIER + 0.28, 1)
        b.emit_vertical_wall((sx0, ST1_Z_TOP), (sx0, ST1_Z_BOT), lambda _x, _z: Y_SEABED, lambda _x, z: Y_PIER + (Y_BANQUET - Y_PIER) * max(0.0, min(1.0, (ST1_Z_BOT - z) / (ST1_Z_BOT - ST1_Z_TOP))) + 0.28, 1, breaks_z=[ST1_Z_TOP + i * 0.5 for i in range(1, 14)])
        b.emit_vertical_wall((sx1, ST1_Z_BOT), (sx1, ST1_Z_TOP), lambda _x, _z: Y_SEABED, lambda _x, z: Y_PIER + (Y_BANQUET - Y_PIER) * max(0.0, min(1.0, (ST1_Z_BOT - z) / (ST1_Z_BOT - ST1_Z_TOP))) + 0.28, 1, breaks_z=[ST1_Z_TOP + i * 0.5 for i in range(1, 14)])

    # Mid-Plateau Dien Lap Bat (Y = 2.4)
    b.emit_ground_quad(PLAT_X0, PLAT_X1, PLAT_Z0, PLAT_Z1, lambda _x, _z: Y_BANQUET, 0, step_x=4.0, step_z=3.4)
    # South cliff face of Mid-Plateau flanking Stair 1 (sealed cleanly to seabed)
    b.emit_vertical_wall((PLAT_X0, PLAT_Z1), (ST1_X0 - 0.85, PLAT_Z1), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_BANQUET, 1)
    b.emit_vertical_wall((ST1_X1 + 0.85, PLAT_Z1), (PLAT_X1, PLAT_Z1), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_BANQUET, 1)
    b.emit_vertical_wall((PLAT_X0, PLAT_Z0), (PLAT_X0, PLAT_Z1), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_BANQUET, 1)
    b.emit_vertical_wall((PLAT_X1, PLAT_Z1), (PLAT_X1, PLAT_Z0), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_BANQUET, 1)

    # Stair 2: 12 wide carved basalt steps + SOLID crack-free cheek stringers!
    b.emit_stepped_stair_z(ST2_X0, ST2_X1, ST2_Z_BOT, ST2_Z_TOP, Y_BANQUET, Y_SUMMIT, 12, 4, 5, 1)
    for sx0, sx1 in ((ST2_X0 - 0.90, ST2_X0), (ST2_X1, ST2_X1 + 0.90)):
        b.emit_ground_quad(sx0, sx1, ST2_Z_TOP, ST2_Z_BOT, lambda _x, z: Y_BANQUET + (Y_SUMMIT - Y_BANQUET) * max(0.0, min(1.0, (ST2_Z_BOT - z) / (ST2_Z_BOT - ST2_Z_TOP))) + 0.30, 1, step_x=0.90, step_z=1.0)
        b.emit_vertical_wall((sx0, ST2_Z_BOT), (sx1, ST2_Z_BOT), lambda _x, _z: Y_BANQUET, lambda _x, _z: Y_BANQUET + 0.30, 1)
        b.emit_vertical_wall((sx0, ST2_Z_TOP), (sx0, ST2_Z_BOT), lambda _x, _z: Y_BANQUET, lambda _x, z: Y_BANQUET + (Y_SUMMIT - Y_BANQUET) * max(0.0, min(1.0, (ST2_Z_BOT - z) / (ST2_Z_BOT - ST2_Z_TOP))) + 0.30, 1, breaks_z=[ST2_Z_TOP + i * 0.5 for i in range(1, 16)])
        b.emit_vertical_wall((sx1, ST2_Z_BOT), (sx1, ST2_Z_TOP), lambda _x, _z: Y_BANQUET, lambda _x, z: Y_BANQUET + (Y_SUMMIT - Y_BANQUET) * max(0.0, min(1.0, (ST2_Z_BOT - z) / (ST2_Z_BOT - ST2_Z_TOP))) + 0.30, 1, breaks_z=[ST2_Z_TOP + i * 0.5 for i in range(1, 16)])

    # North Summit Dong Thach Bich Thai Huyen (Y = 4.8)
    b.emit_ground_quad(SUMMIT_X0, SUMMIT_X1, SUMMIT_Z0, SUMMIT_Z1, lambda _x, _z: Y_SUMMIT, 0, step_x=4.0, step_z=4.0)
    # South cliff face of North Summit flanking Stair 2 (sealed cleanly down to Banquet plateau)
    b.emit_vertical_wall((SUMMIT_X0, SUMMIT_Z1), (ST2_X0 - 0.90, SUMMIT_Z1), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_SUMMIT, 1)
    b.emit_vertical_wall((ST2_X1 + 0.90, SUMMIT_Z1), (SUMMIT_X1, SUMMIT_Z1), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_SUMMIT, 1)
    b.emit_vertical_wall((SUMMIT_X0, SUMMIT_Z0), (SUMMIT_X0, SUMMIT_Z1), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_SUMMIT, 1)
    b.emit_vertical_wall((SUMMIT_X1, SUMMIT_Z1), (SUMMIT_X1, SUMMIT_Z0), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_SUMMIT, 1)
    b.emit_vertical_wall((SUMMIT_X1, SUMMIT_Z0), (SUMMIT_X0, SUMMIT_Z0), lambda _x, _z: Y_SEABED, lambda _x, _z: Y_SUMMIT, 1)

    sz = b.finalize_and_export("DaoHiepKhach_Landscape", LANDSCAPE_GLB)
    print(f"Exported landscape.glb ({sz} bytes)")


# ==============================================================================
# SCENE PROPS, LANDMARKS, OBSTACLES & STRICT SUMMIT CLEARANCE VERIFICATION
# ==============================================================================
def build_scene_and_outputs() -> None:
    safe_x_px = int(round((SAFE_SPAWN_W[0] - WORLD_MIN_X) * PX_PER_METER))
    safe_y_px = int(round((SAFE_SPAWN_W[1] - WORLD_MIN_Z) * PX_PER_METER_Z))
    mapper = ZoneCoordMapper(
        world_min_x=WORLD_MIN_X,
        world_max_x=WORLD_MAX_X,
        world_min_z=WORLD_MIN_Z,
        world_max_z=WORLD_MAX_Z,
        playable_min_x=-58.0,
        playable_max_x=58.0,
        playable_min_z=-44.0,
        playable_max_z=44.0,
        zone_w_px=ZONE_W_PX,
        zone_h_px=ZONE_H_PX,
        spawn_wx=SAFE_SPAWN_W[0],
        spawn_wz=SAFE_SPAWN_W[1],
        safe_spawn_x=safe_x_px,
        safe_spawn_y=safe_y_px,
    )
    mapper.validate_margin()
    actors: List[Dict[str, Any]] = []
    obstacles: List[Dict[str, Any]] = []
    point_lights: List[Dict[str, Any]] = []
    used_slots: List[str] = []
    bbox_cache: Dict[str, Tuple[List[float], List[float]]] = {}

    def make_world_rect_obs(obs_id: str, wx0: float, wx1: float, wz0: float, wz1: float, prov: str = "cliff") -> Dict[str, Any]:
        return make_rect_obs(
            obs_id,
            max(0.0, mapper.w2cx(wx0)),
            max(0.0, mapper.w2cy(wz0)),
            min(float(ZONE_W_PX), mapper.w2cx(wx1)),
            min(float(ZONE_H_PX), mapper.w2cy(wz1)),
            prov,
        )

    def get_bbox(slot: str) -> Tuple[List[float], List[float]]:
        if slot not in bbox_cache:
            bbox_cache[slot] = read_glb_bbox(MESH_DIR / f"{slot}.glb")
        return bbox_cache[slot]

    def place(
        aid: str,
        slot: str,
        wx: float,
        wz: float,
        rot_deg: float = 0.0,
        sx: float = 1.0,
        sy: Optional[float] = None,
        sz: Optional[float] = None,
        y_override: Optional[float] = None,
        y_offset: float = 0.0,
        collide: bool = False,
        collide_shrink: float = 0.78,
        obs_pad_m: float = R_BODY_M,
    ) -> None:
        sy_v = sx if sy is None else sy
        sz_v = sx if sz is None else sz
        wy = (terrain_y(wx, wz) if y_override is None else y_override) + y_offset
        used_slots.append(slot)
        actors.append({
            "id": aid,
            "meshSlot": slot,
            "pos": [round(wx, 3), round(wy, 3), round(wz, 3)],
            "quat": rot_y_deg_to_quat(rot_deg),
            "scale": [round(sx, 3), round(sy_v, 3), round(sz_v, 3)],
        })
        if collide:
            bmin, bmax = get_bbox(slot)
            hx = max(0.30, 0.5 * (bmax[0] - bmin[0]) * sx * collide_shrink)
            hz = max(0.30, 0.5 * (bmax[2] - bmin[2]) * sz_v * collide_shrink)
            cx_local = 0.5 * (bmin[0] + bmax[0]) * sx
            cz_local = 0.5 * (bmin[2] + bmax[2]) * sz_v
            corners = obb_corners(
                wx,
                wz,
                rot_deg,
                cx_local - hx,
                cx_local + hx,
                cz_local - hz,
                cz_local + hz,
                pad=obs_pad_m,
            )
            obstacles.append(make_world_poly_obs(f"obs_{aid}", corners, mapper))

    def add_light(wx: float, wz: float, color: str, intensity: float, dist: float, dy: float = 2.2) -> None:
        point_lights.append({
            "id": f"DhkLight_{len(point_lights)}",
            "pos": [round(wx, 2), round(terrain_y(wx, wz) + dy, 2), round(wz, 2)],
            "color": color,
            "intensity": intensity,
            "distance": dist,
        })

    # ------------------------------------------------------------------
    # TIER 1: SOUTH STORMY BASALT PIER (safeRect, Y = 0.0)
    # ------------------------------------------------------------------
    # Timber pier deck segments running along South Pier
    for idx, pz in enumerate((25.5, 30.5, 35.5)):
        place(f"pier_dock_{idx}", "cm_wooden_boat_dock", 0.0, pz, rot_deg=90.0, sx=1.15, sy=0.72, sz=1.15, y_override=Y_PIER - 0.12)
    # Iconic black-sailed Song Envoy junk moored prominently beside the East pier edge!
    place("dhk_envoy_junk", "dhk_black_sail_boat", 10.2, 29.6, rot_deg=-34.0, sx=1.14, sy=1.14, sz=1.14, y_override=WATER_Y - 0.12)
    add_light(7.6, 29.8, "#ffbe68", 3.8, 16.0, dy=2.4)
    # Amber storm lanterns lining the pier & quay
    for idx, (lx, lz) in enumerate([(-4.6, 35.2), (4.6, 35.2), (-4.6, 27.6), (4.6, 27.6), (-6.8, 21.8), (6.8, 21.8)]):
        place(f"pier_lantern_{idx}", "cm_stone_lantern_post", lx, lz, rot_deg=0.0, sx=1.05, collide=True, collide_shrink=0.55)
        add_light(lx, lz, "#ffbe62", 3.8, 14.0, dy=2.1)
    # Jagged volcanic sea stacks rising from crashing dark-indigo waves
    sea_stacks = [
        (-22.0, 38.0, 12.0, 2.3), (-34.0, 31.0, 48.0, 2.8), (-16.5, 29.5, -24.0, 1.8),
        (25.0, 39.5, -35.0, 2.5), (36.0, 29.0, 22.0, 2.9), (22.5, 24.0, 62.0, 1.9),
        (-46.0, 16.0, 18.0, 3.1), (46.0, 14.0, -40.0, 3.0), (-45.0, -8.0, 74.0, 2.8), (45.0, -10.0, -64.0, 2.9),
    ]
    for idx, (rx, rz, rdeg, rsc) in enumerate(sea_stacks):
        place(f"sea_stack_{idx}", "cm_sea_stack_rock", rx, rz, rot_deg=rdeg, sx=rsc, sy=rsc * 1.12, sz=rsc, y_override=WATER_Y - 0.65)
    # Coastal boulders & pebbles framing South Quay
    for idx, (bx, bz, slot, sc) in enumerate([
        (-13.5, 22.8, "dtd_coastal_boulder_a", 1.3), (13.5, 22.5, "dtd_coastal_boulder_b", 1.35),
        (-10.5, 24.0, "dtd_shore_pebbles", 1.2), (10.5, 24.0, "dtd_shore_pebbles", 1.2),
        (-11.8, 20.6, "cm_ground_pebble_moss", 1.15), (11.8, 20.6, "cm_ground_pebble_moss", 1.15),
    ]):
        place(f"quay_rock_{idx}", slot, bx, bz, rot_deg=idx * 42.0, sx=sc, collide=(slot.startswith("dtd_coastal")))

    # Decorative carved stair trim framing Stair 1 & Stair 2
    place("stair1_accent", "cm_stone_stair_steps", 0.0, 17.0, rot_deg=0.0, sx=1.12, sy=0.08, sz=0.95, y_override=Y_PIER + 0.02)
    place("stair2_accent", "cm_stone_stair_steps", 0.0, -7.5, rot_deg=0.0, sx=1.18, sy=0.08, sz=0.95, y_override=Y_BANQUET + 0.02)

    # ------------------------------------------------------------------
    # TIER 2: MID-PLATEAU DIEN LAP BAT BANQUET COURTYARD (safeRect, Y = 2.4)
    # ------------------------------------------------------------------
    # Courtyard flagstone medallion accents
    for idx, (fx, fz) in enumerate([(0.0, 6.2), (-9.5, 7.0), (9.5, 7.0)]):
        place(f"banquet_flagstone_{idx}", "cm_flagstone_courtyard", fx, fz, rot_deg=0.0, sx=1.25, sy=0.10, sz=1.25, y_override=Y_BANQUET + 0.01)

    # Bespoke Dien Lap Bat dark-slate banquet hall facade (West-North wing, clear of central ascent!)
    place("dhk_banquet_hall", "dhk_banquet_hall_facade", -15.6, 1.4, rot_deg=14.0, sx=1.06, sy=1.06, sz=1.06, collide=True, collide_shrink=0.86)
    add_light(-13.8, 5.2, "#ffb85c", 5.2, 18.0, dy=2.8)
    # Matching austere East banquet gallery hall wing
    place("dhk_east_wing_hall", "cm_song_wing_hall", 16.4, 2.2, rot_deg=-16.0, sx=1.02, sy=1.02, sz=1.02, collide=True, collide_shrink=0.84)
    add_light(14.5, 5.6, "#ffb85c", 4.6, 16.0, dy=2.6)

    # Bespoke Heavy Iron-Bronze Laba Porridge Cauldron over glowing coals!
    place("dhk_laba_cauldron_main", "dhk_laba_cauldron", -4.8, 7.4, rot_deg=12.0, sx=1.16, sy=1.16, sz=1.16, collide=True, collide_shrink=0.72)
    place("dhk_cauldron_fire_fx", "cm_camp_campfire", -4.8, 7.4, rot_deg=0.0, sx=0.72, sy=0.65, sz=0.72, y_override=Y_BANQUET + 0.04)
    add_light(-4.8, 7.4, "#ff8b38", 5.8, 16.5, dy=1.6)

    # Stone banquet tables on East & West plaza flanks
    for idx, (tx, tz, rot) in enumerate([(8.2, 7.8, -8.0), (11.8, 9.6, 12.0), (-11.6, 9.6, -12.0)]):
        place(f"banquet_table_{idx}", "gh_tea_table_set", tx, tz, rot_deg=rot, sx=1.08, collide=True, collide_shrink=0.72)

    # Twin Obsidian-and-Gold Envoy Banners framing courtyard entry & North ascent gate!
    for idx, (bx, bz, rot) in enumerate([
        (-5.6, 12.0, 0.0), (5.6, 12.0, 0.0),
        (-6.2, -1.8, 0.0), (6.2, -1.8, 0.0),
    ]):
        place(f"dhk_envoy_banner_{idx}", "dhk_envoy_banner", bx, bz, rot_deg=rot, sx=1.04, collide=True, collide_shrink=0.52)

    # Tall & low bronze braziers illuminating the banquet plaza
    for idx, (bx, bz, slot) in enumerate([
        (-7.4, 12.2, "cl_brazier_tall"), (7.4, 12.2, "cl_brazier_tall"),
        (-7.6, 2.8, "cl_brazier_low"), (7.6, 2.8, "cl_brazier_low"),
        (-5.8, -11.6, "cl_brazier_tall"), (5.8, -11.6, "cl_brazier_tall"),
    ]):
        place(f"brazier_{idx}", slot, bx, bz, rot_deg=idx * 30.0, sx=1.08, collide=True, collide_shrink=0.60)
        add_light(bx, bz, "#ff9d44", 4.4, 15.0, dy=1.8)

    # Carved basalt balustrades lining Mid-Plateau cliff edges
    for idx, (bx, bz, rot) in enumerate([
        (-10.5, 13.0, 0.0), (-16.5, 13.0, 0.0), (-22.5, 13.0, 0.0),
        (10.5, 13.0, 0.0), (16.5, 13.0, 0.0), (22.5, 13.0, 0.0),
    ]):
        place(f"banquet_balustrade_{idx}", "gh_stone_balustrade", bx, bz, rot_deg=rot, sx=1.05, collide=True, collide_shrink=0.75)

    # Open flanking lantern pillars framing the top of Stair 2 (preserves 100% unobstructed South-to-North summit sightline!)
    place("summit_entry_pillar_w", "cm_stone_lantern_post", -6.4, -12.2, rot_deg=0.0, sx=1.15, collide=True, collide_shrink=0.55)
    place("summit_entry_pillar_e", "cm_stone_lantern_post", 6.4, -12.2, rot_deg=0.0, sx=1.15, collide=True, collide_shrink=0.55)

    # ------------------------------------------------------------------
    # TIER 3: NORTH SUMMIT DONG THACH BICH THAI HUYEN (unsafe, Y = 4.8)
    # 100% OBSTACLE-FREE CIRCULAR COMBAT TERRACE R >= 12m around (0, -24.5)
    # ------------------------------------------------------------------
    # Towering 24-verse Thai Huyen Stone Wall monument backing the North rim (Z = -39.2 -> front face at Z = -37.5, 13.0m from arena center!)
    place("dhk_thai_huyen_monument", "dhk_thai_huyen_wall", 0.0, -39.2, rot_deg=0.0, sx=1.08, sy=1.08, sz=1.08, collide=True, collide_shrink=0.82)
    # Dedicated warm golden-amber lights grazing the 24-verse golden-ink stone monument!
    add_light(0.0, -35.8, "#ffd074", 6.2, 20.0, dy=3.2)
    add_light(-5.5, -36.2, "#ffc45a", 4.6, 16.0, dy=2.6)
    add_light(5.5, -36.2, "#ffc45a", 4.6, 16.0, dy=2.6)

    # Flanking volcanic boulders, cliff ledges & weathered meditation plinths STRICTLY outside R > 15m!
    summit_rim_props = [
        ("summit_boulder_w1", "dtd_coastal_boulder_a", -19.2, -33.5, 28.0, 1.9, True),
        ("summit_boulder_e1", "dtd_coastal_boulder_b", 19.2, -33.5, -32.0, 1.9, True),
        ("summit_boulder_w2", "cm_sea_stack_rock", -23.5, -24.5, 18.0, 2.0, True),
        ("summit_boulder_e2", "cm_sea_stack_rock", 23.5, -24.5, -24.0, 2.0, True),
        ("summit_ledge_w", "dtd_cliff_ledge_low", -21.5, -14.8, 15.0, 1.6, True),
        ("summit_ledge_e", "dtd_cliff_ledge_low", 21.5, -14.8, -15.0, 1.6, True),
        ("summit_meditation_w", "cm_stone_go_table_and_meditation", -16.8, -22.5, 18.0, 1.05, True),
        ("summit_meditation_e", "cm_stone_go_table_and_meditation", 16.8, -22.5, -18.0, 1.05, True),
        ("summit_brazier_nw", "cl_brazier_tall", -14.5, -34.0, 0.0, 1.15, True),
        ("summit_brazier_ne", "cl_brazier_tall", 14.5, -34.0, 0.0, 1.15, True),
        ("summit_brazier_sw", "cl_brazier_low", -14.8, -15.6, 0.0, 1.12, True),
        ("summit_brazier_se", "cl_brazier_low", 14.8, -15.6, 0.0, 1.12, True),
    ]
    for aid, slot, wx, wz, rdeg, sc, col in summit_rim_props:
        place(aid, slot, wx, wz, rot_deg=rdeg, sx=sc, collide=col, collide_shrink=0.72)
        if "brazier" in slot:
            add_light(wx, wz, "#ffaa48", 4.6, 16.5, dy=1.8)

    # Wind-swept coastal ancient pines & hardy volcanic ferns/grass tufts along outer cliffs only
    pines = [
        (-25.0, 10.5, "cm_foliage_pine_ancient_a", 1.18), (25.0, 10.5, "cm_foliage_pine_ancient_b", 1.16),
        (-24.8, -1.8, "cm_foliage_pine_ancient_b", 1.12), (24.8, -1.8, "cm_foliage_pine_ancient_a", 1.14),
        (-24.5, -36.5, "cm_foliage_pine_ancient_a", 1.24), (24.5, -36.5, "cm_foliage_pine_ancient_b", 1.22),
        (-26.5, -17.5, "cm_foliage_pine_ancient_b", 1.15), (26.5, -17.5, "cm_foliage_pine_ancient_a", 1.15),
    ]
    for idx, (px, pz, slot, sc) in enumerate(pines):
        place(f"pine_{idx}", slot, px, pz, rot_deg=idx * 47.0, sx=sc, collide=True, collide_shrink=0.22)

    for idx, (vx, vz) in enumerate([(-11.0, 13.3), (11.0, 13.3), (-18.0, -11.3), (18.0, -11.3)]):
        place(f"cliff_vine_{idx}", "cm_hanging_cliff_vines", vx, vz, rot_deg=0.0, sx=1.15, y_offset=-0.35)

    for idx, (gx, gz, slot) in enumerate([
        (-19.0, 11.2, "dtd_fern_cluster"), (19.0, 11.2, "dtd_fern_cluster"),
        (-17.2, 6.2, "dtd_grass_tuft"), (17.2, 6.2, "dtd_grass_tuft"),
        (-19.5, -30.0, "dtd_fern_cluster"), (19.5, -30.0, "dtd_fern_cluster"),
        (-18.5, -18.5, "dtd_grass_tuft"), (18.5, -18.5, "dtd_grass_tuft"),
    ]):
        place(f"volcanic_flora_{idx}", slot, gx, gz, rot_deg=idx * 55.0, sx=1.1)

    # ------------------------------------------------------------------
    # WATER / CLIFF BOUNDARY COLLISION OBSTACLES
    # ------------------------------------------------------------------
    # Sea flanking South Pier (Left & Right)
    obstacles.append(make_world_rect_obs("obs_sea_pier_west", WORLD_MIN_X, PIER_X0 - 0.1, QUAY_Z1, WORLD_MAX_Z, "water"))
    obstacles.append(make_world_rect_obs("obs_sea_pier_east", PIER_X1 + 0.1, WORLD_MAX_X, QUAY_Z1, WORLD_MAX_Z, "water"))
    obstacles.append(make_world_rect_obs("obs_sea_pier_south", PIER_X0 - 1.0, PIER_X1 + 1.0, PIER_Z1 - 0.3, WORLD_MAX_Z, "water"))
    # Sea flanking South Quay & Stair 1
    obstacles.append(make_world_rect_obs("obs_sea_quay_west", WORLD_MIN_X, QUAY_X0 + 0.4, PLAT_Z1, QUAY_Z1 + 0.5, "water"))
    obstacles.append(make_world_rect_obs("obs_sea_quay_east", QUAY_X1 - 0.4, WORLD_MAX_X, PLAT_Z1, QUAY_Z1 + 0.5, "water"))
    obstacles.append(make_world_rect_obs("obs_cliff_st1_west", QUAY_X0, ST1_X0 - 0.25, ST1_Z_TOP, ST1_Z_BOT - 0.4, "cliff"))
    obstacles.append(make_world_rect_obs("obs_cliff_st1_east", ST1_X1 + 0.25, QUAY_X1, ST1_Z_TOP, ST1_Z_BOT - 0.4, "cliff"))
    # Cliff edges flanking Mid-Plateau & Stair 2
    obstacles.append(make_world_rect_obs("obs_cliff_plat_west", WORLD_MIN_X, PLAT_X0 + 1.8, PLAT_Z0, PLAT_Z1 + 0.5, "cliff"))
    obstacles.append(make_world_rect_obs("obs_cliff_plat_east", PLAT_X1 - 1.8, WORLD_MAX_X, PLAT_Z0, PLAT_Z1 + 0.5, "cliff"))
    obstacles.append(make_world_rect_obs("obs_cliff_st2_west", WORLD_MIN_X, ST2_X0 - 0.25, ST2_Z_TOP, ST2_Z_BOT, "cliff"))
    obstacles.append(make_world_rect_obs("obs_cliff_st2_east", ST2_X1 + 0.25, WORLD_MAX_X, ST2_Z_TOP, ST2_Z_BOT, "cliff"))
    # Cliff edges flanking North Summit
    obstacles.append(make_world_rect_obs("obs_cliff_summit_west", WORLD_MIN_X, SUMMIT_X0 + 3.2, WORLD_MIN_Z, SUMMIT_Z1, "cliff"))
    obstacles.append(make_world_rect_obs("obs_cliff_summit_east", SUMMIT_X1 - 3.2, WORLD_MAX_X, WORLD_MIN_Z, SUMMIT_Z1, "cliff"))
    obstacles.append(make_world_rect_obs("obs_cliff_summit_north", WORLD_MIN_X, WORLD_MAX_X, WORLD_MIN_Z, -37.2, "cliff"))
    obstacles.extend(make_playable_border_obstacles(mapper))

    # ------------------------------------------------------------------
    # STRICT ASSERTION: NORTH SUMMIT R >= 12m COMBAT TERRACE 100% CLEAR
    # ------------------------------------------------------------------
    for obs in obstacles:
        poly = obs.get("points", [])
        for pt in poly:
            ox = WORLD_MIN_X + (pt["x"] / PX_PER_METER)
            oz = WORLD_MIN_Z + (pt["y"] / PX_PER_METER_Z)
            dist = math.hypot(ox - ARENA_CX, oz - ARENA_CZ)
            if dist < ARENA_CLEAR_R:
                raise RuntimeError(
                    f"North Summit arena violation: {obs['id']} vertex ({ox:.2f}, {oz:.2f}) is only {dist:.2f}m from ({ARENA_CX}, {ARENA_CZ}) < {ARENA_CLEAR_R}m!"
                )

    # ------------------------------------------------------------------
    # SPLAT MAP (basalt rock, coastal flagstone, damp cliff moss, dark slate)
    # ------------------------------------------------------------------
    def splat_fn(wx: float, wz: float) -> Tuple[int, int, int, int]:
        n = fbm2d(wx * 0.16, wz * 0.16, seed=6799, octaves=3)
        if is_walkable_surface(wx, wz):
            # Flagstone terrace (blue channel = stone, red = earth/slate)
            stone = int(195 + 45 * n)
            earth = int(42 + 24 * (1.0 - n))
            return (earth, 18, stone, 255)
        # Coastal volcanic basalt crag
        return (int(160 + 55 * n), int(26 + 24 * n), int(70 + 30 * (1.0 - n)), 255)

    write_zone_splat_png(SPLAT_PNG, WORLD_MIN_X, WORLD_MAX_X, WORLD_MIN_Z, WORLD_MAX_Z, splat_fn)

    # ------------------------------------------------------------------
    # SCENE.JSON (18C ORIGINAL ZONE CONTRACT)
    # ------------------------------------------------------------------
    mesh_catalog = build_reusable_mesh_catalog(used_slots)
    if len(mesh_catalog) < 25:
        raise RuntimeError(f"Expected >= 25 non-SM_ mesh slots, got {len(mesh_catalog)}")

    fx_billboards = [
        {"id": "Fx_Cauldron_Ember", "fxId": "nature/campfire-flame", "pos": [-4.8, Y_BANQUET + 0.55, 7.4], "scaleM": 0.68, "opacity": 0.92},
        {"id": "Fx_Brazier_NW", "fxId": "nature/campfire-flame", "pos": [-14.5, Y_SUMMIT + 1.55, -34.0], "scaleM": 0.55, "opacity": 0.88},
        {"id": "Fx_Brazier_NE", "fxId": "nature/campfire-flame", "pos": [14.5, Y_SUMMIT + 1.55, -34.0], "scaleM": 0.55, "opacity": 0.88},
    ]

    scene_data: Dict[str, Any] = {
        "schemaVersion": "1.0.0-ws3d-wutong-proto",
        "sourceMap": "Original/DaoHiepKhach/Wave6G_126x98",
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
            "minY": -2.4,
            "maxY": 20.0,
        },
        "landscape": {
            "glb": "landscape.glb",
            "albedoTexture": "textures/dhk_volcanic_basalt.png",
            "splatTexture": "splat.png",
            "earthTexture": "textures/dhk_basalt_flagstone.png",
            "pebbleTexture": "textures/dhk_volcanic_basalt.png",
            "groundRepeatM": 7.0,
            "smoothGroundFilter": False,
            "enableFourSeasons": True,
            "pixelWaterMode": False,
            "heightfieldUrl": "heightfield.json",
            "preserveEmbeddedMaterials": True,
        },
        "meshes": mesh_catalog,
        "staticActors": actors,
        "instancedBatches": [],
        "waterPlanes": [
            {
                "id": "Water_EastSea_DHK",
                "center": [0.0, WATER_Y, 0.0],
                "size": [196.0, 168.0],
                "waterY": WATER_Y,
            }
        ],
        "pointLights": point_lights,
        "fxBillboards": fx_billboards,
        "hearthZones": [
            {"wx": -4.8, "wy": Y_BANQUET, "wz": 7.4, "radiusM": 4.2},
        ],
        "anchors": {
            "spawn": [SAFE_SPAWN_W[0], Y_PIER, SAFE_SPAWN_W[1]],
            "worldScalePxPerMeter": PX_PER_METER,
            "playableBoundsM": {
                "minX": -58.0,
                "maxX": 58.0,
                "minZ": -44.0,
                "maxZ": 44.0,
            },
            "shrine": [KN09C_WALL_SPOT_W[0], Y_SUMMIT, KN09C_WALL_SPOT_W[1]],
            "npcs": [],
            "portals": [
                {
                    "targetZoneId": "town_gia_hung",
                    "label": "portal_dao_hiep_khach_to_gia_hung",
                    "pos": [PORTAL_RETURN_W[0], Y_PIER, PORTAL_RETURN_W[1]],
                }
            ],
            "gatherNodes": [],
        },
    }
    SCENE_JSON.parent.mkdir(parents=True, exist_ok=True)
    SCENE_JSON.write_text(json.dumps(scene_data, indent=2), encoding="utf-8")

    # ------------------------------------------------------------------
    # HEIGHTFIELD, BUNDLE, A* VERIFICATION, SCENE3D & MANIFEST
    # ------------------------------------------------------------------
    hf_meta = build_heightfield_and_audit(
        HEIGHTFIELD_JSON,
        mapper,
        terrain_y,
        obstacles,
    )

    safe_px = mapper.w2core(*SAFE_SPAWN_W)
    portal_px = mapper.w2core(*PORTAL_RETURN_W)
    kn09c_px = mapper.w2core(*KN09C_WALL_SPOT_W)
    kn09d_px = mapper.w2core(*KN09D_BOSS_SPOT_W)

    walk_surfaces_px = [
        {
            "id": "walk_dao_hiep_khach_full",
            "surfaceKind": "stone",
            "provenance": "walkSurface",
            "points": [
                {"x": 0, "y": 0},
                {"x": ZONE_W_PX, "y": 0},
                {"x": ZONE_W_PX, "y": ZONE_H_PX},
                {"x": 0, "y": ZONE_H_PX},
            ],
        }
    ]
    bundle = compile_mcs_bundle(
        BUNDLE_JSON,
        ZONE_ID,
        mapper,
        walk_surfaces_px,
        obstacles,
        "wave6g-dao-hiep-khach-v1",
    )

    audit_heightfield_bundle_parity(HEIGHTFIELD_JSON, BUNDLE_JSON, mapper)

    astar_targets = [
        ("pier_landing", 0.0, 29.5),
        ("return_boat_portal", PORTAL_RETURN_W[0], PORTAL_RETURN_W[1]),
        ("stair1_mid", 0.0, 17.0),
        ("banquet_center", 0.0, 6.5),
        ("banquet_cauldron_side", -1.2, 7.4),
        ("banquet_east", 6.5, 5.0),
        ("stair2_mid", 0.0, -7.5),
        ("summit_center_9d", KN09D_BOSS_SPOT_W[0], KN09D_BOSS_SPOT_W[1]),
        ("summit_wall_9c", KN09C_WALL_SPOT_W[0], KN09C_WALL_SPOT_W[1]),
        ("summit_west_ring", -10.5, -24.5),
        ("summit_east_ring", 10.5, -24.5),
        ("summit_south_ring", 0.0, -14.5),
    ]
    astar_report = verify_bundle_astar_routes(bundle, mapper, astar_targets)

    half_w, half_d = WORLD_W * 0.5, WORLD_D * 0.5
    write_scene3d_json(
        out_path=SCENE3D_JSON,
        zone_id=ZONE_ID,
        slug=ZONE_ID,
        skin_theme="wudang_peak",
        world_w=WORLD_W,
        world_d=WORLD_D,
        biome={
            "climate": "coastal_storm",
            "weatherDefault": "overcast",
            "windStrength": 0.72,
            "windAngleRad": 0.42,
            "dayNightBias": "storm_basalt",
            "skyTintDay": "#a2b5c4",
            "skyTintDusk": "#b5745a",
            "skyTintNight": "#101a2a",
            "waterKind": "sea",
            "waterTintShallow": "#295264",
            "waterTintDeep": "#0a1c2b",
            "wildlife": [{"kind": "bird", "count": 4}],
        },
        elevation_regions=[
            {
                "id": "pier",
                "minX": round(PIER_X0 + half_w, 2),
                "maxX": round(PIER_X1 + half_w, 2),
                "minZ": round(PIER_Z0 + half_d, 2),
                "maxZ": round(PIER_Z1 + half_d, 2),
                "elevationM": Y_PIER,
                "surface": "flagstone",
                "walkable": True,
            },
            {
                "id": "banquet",
                "minX": round(PLAT_X0 + half_w, 2),
                "maxX": round(PLAT_X1 + half_w, 2),
                "minZ": round(PLAT_Z0 + half_d, 2),
                "maxZ": round(PLAT_Z1 + half_d, 2),
                "elevationM": Y_BANQUET,
                "surface": "flagstone",
                "walkable": True,
            },
            {
                "id": "summit",
                "minX": round(SUMMIT_X0 + half_w, 2),
                "maxX": round(SUMMIT_X1 + half_w, 2),
                "minZ": round(SUMMIT_Z0 + half_d, 2),
                "maxZ": round(SUMMIT_Z1 + half_d, 2),
                "elevationM": Y_SUMMIT,
                "surface": "flagstone",
                "walkable": True,
            },
        ],
        surface_patches=[],
        stairs=[
            {
                "id": "stair_pier_to_banquet",
                "wx": round(0.0 + half_w, 2),
                "wz": round(0.5 * (ST1_Z_TOP + ST1_Z_BOT) + half_d, 2),
                "widthM": round(ST1_X1 - ST1_X0, 2),
                "lengthM": round(ST1_Z_BOT - ST1_Z_TOP, 2),
                "fromY": Y_PIER,
                "toY": Y_BANQUET,
                "ascentDir": "north",
            },
            {
                "id": "stair_banquet_to_summit",
                "wx": round(0.0 + half_w, 2),
                "wz": round(0.5 * (ST2_Z_TOP + ST2_Z_BOT) + half_d, 2),
                "widthM": round(ST2_X1 - ST2_X0, 2),
                "lengthM": round(ST2_Z_BOT - ST2_Z_TOP, 2),
                "fromY": Y_BANQUET,
                "toY": Y_SUMMIT,
                "ascentDir": "north",
            },
        ],
        static_actors=actors,
        meshes_meta=mesh_catalog,
        light_beams=[],
        fog_sheets=[],
        point_lights=point_lights,
    )

    portals = [
        {
            "id": "portal_dao_hiep_khach_to_gia_hung",
            "zoneId": ZONE_ID,
            "x": portal_px[0],
            "y": portal_px[1],
            "radius": 110,
            "label": "portals.dao_hiep_khach_to_gia_hung",
            "targetZoneId": "town_gia_hung",
            "targetSpawn": {"x": 2208, "y": 1460},
            "arrowDirection": "south",
            "portalVisualStyle": "boat",
        }
    ]
    relay_stations: List[Dict[str, Any]] = []
    npc_placements: List[Dict[str, Any]] = []

    write_zone_manifest_ts(
        out_path=MANIFEST_TS,
        header_comment="Wave 6G original 18C HD-2D zone manifest: Dao Hiep Khach (126x98m volcanic martial island -> 5796x2795px).",
        bundle_filename=f"{ZONE_ID}.bundle.json",
        zone_id_const="DAO_HIEP_KHACH_ZONE_ID",
        adapted_const="adaptedDaoHiepKhachBundle",
        zone_def_const="DAO_HIEP_KHACH_ZONE_DEF",
        ground_manifest_const="DAO_HIEP_KHACH_GROUND_MANIFEST",
        zone_id=ZONE_ID,
        name="Dao Hiep Khach",
        subtitle="Hai Dao Co Tich - Huyen Thiet Lenh",
        description="Storm-ringed volcanic basalt island home to the austere Dien Lap Bat banquet plaza and the towering 24-verse cliff wall summit.",
        is_safe_zone=False,
        zone_tier_index=4,
        map_coords=(540, 385),
        region_category="wilderness",
        portals=portals,
        relay_stations=relay_stations,
        npc_placements=npc_placements,
        default_unlocked=False,
        unlock_story_flag="unlocked_dao_hiep_khach",
        tax_punish_exempt=True,
    )

    print(
        f"Built {ZONE_ID}: {len(mesh_catalog)} mesh slots, {len(actors)} actors, "
        f"safeSpawn={safe_px}, kn_09c={kn09c_px}, kn_09d={kn09d_px}, astar={astar_report}"
    )


def main() -> None:
    if "--blender" in sys.argv:
        build_landscape_in_blender()
        return
    run_blender_script(Path(__file__), ["--blender"])
    build_scene_and_outputs()


if __name__ == "__main__":
    main()
