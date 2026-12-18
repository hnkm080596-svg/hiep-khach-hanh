#!/usr/bin/env python3
"""
Build Wave 6E Map 1: `vo_luong_son` (126m x 98m Yunnan Sword Lake & Jade Cliff sanctuary).
Generates landscape.glb (via Blender 5.2), splat.png, heightfield.json, scene.json,
scene3d.json, vo_luong_son.bundle.json, and src/data/maps/voLuongSonZoneManifest.ts.
"""

from __future__ import annotations

import json
import math
import random
import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import sect_zone_build_utils as utils

ZONE_ID = "vo_luong_son"
SLUG = "vo_luong_son"

WORLD_MIN_X = -63.0
WORLD_MAX_X = 63.0
WORLD_MIN_Z = -49.0
WORLD_MAX_Z = 49.0
WORLD_W = 126.0
WORLD_D = 98.0
ZONE_W_PX = 5796
ZONE_H_PX = 2795

SPAWN_WX = 0.0
SPAWN_WZ = 35.0
SAFE_SPAWN_PX = (2898, 2396)

MAPPER = utils.ZoneCoordMapper(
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
    spawn_wx=SPAWN_WX,
    spawn_wz=SPAWN_WZ,
    safe_spawn_x=SAFE_SPAWN_PX[0],
    safe_spawn_y=SAFE_SPAWN_PX[1],
)
MAPPER.validate_margin()

ZONE_DIR = utils.ORIGINAL_ZONES_ROOT / SLUG
MAPS_DIR = utils.MAPS_ROOT / ZONE_ID
LANDSCAPE_GLB = ZONE_DIR / "landscape.glb"
SPLAT_PNG = ZONE_DIR / "splat.png"
HEIGHTFIELD_JSON = ZONE_DIR / "heightfield.json"
SCENE_JSON = ZONE_DIR / "scene.json"
SCENE3D_JSON = MAPS_DIR / "scene3d.json"
BUNDLE_JSON = utils.DATA_MAPS_ROOT / f"{ZONE_ID}.bundle.json"
MANIFEST_TS = utils.DATA_MAPS_ROOT / "voLuongSonZoneManifest.ts"

WATER_Y = -0.35
BRIDGE_WX = 4.0
BRIDGE_WZ = 15.0
ALTAR_WX = 16.0
ALTAR_WZ = 0.0
GROTTO_PORTAL_WX = 24.0
GROTTO_PORTAL_WZ = -23.5

# Key walkable destinations in core coordinates (exported for Ky Ngo #7A / #8B)
KN07A_VO_LUONG_PX = MAPPER.w2core(16.0, 4.2)
KN08B_VO_LUONG_PX = MAPPER.w2core(-22.0, 22.0)

PORTALS_WORLD = [
    {
        "id": "portal_vo_luong_son_to_road_hiem_dia",
        "wx": 0.0,
        "wz": 40.5,
        "radius": 96,
        "label": "portals.vo_luong_son_to_road_hiem_dia",
        "targetZoneId": "road_hiem_dia_tay_nam",
        "targetSpawn": {"x": 2125, "y": 527},
        "arrowDirection": "south",
        "portalVisualStyle": "pathway",
    },
    {
        "id": "portal_vo_luong_son_to_dong_phu",
        "wx": GROTTO_PORTAL_WX,
        "wz": GROTTO_PORTAL_WZ,
        "radius": 96,
        "label": "portals.vo_luong_son_to_dong_phu",
        "targetZoneId": "dong_phu_vo_luong_son",
        "targetSpawn": {"x": 1932, "y": 1939},
        "arrowDirection": "north",
        "portalVisualStyle": "pathway",
        "requiredStoryFlag": "ky_ngo_7b_opened_cavern",
    },
]


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    if abs(edge1 - edge0) < 1e-6:
        return 1.0 if x >= edge1 else 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def is_on_bridge_deck(wx: float, wz: float) -> bool:
    return (BRIDGE_WX - 2.15) <= wx <= (BRIDGE_WX + 2.15) and (BRIDGE_WZ - 5.2) <= wz <= (BRIDGE_WZ + 5.2)


def lake_depth_weight(wx: float, wz: float) -> float:
    """Returns [0..1] basin weight for Kiem Ho (Sword Lake) + Eastern Mirror Creek."""
    # Main Sword Lake ellipse centered at (-11.0, -2.5), radii (22.0, 14.2)
    r_main = math.hypot((wx + 11.0) / 22.0, (wz + 2.5) / 14.2)
    w_main = 1.0 - _smoothstep(0.76, 1.06, r_main)
    # Mirror-creek arm flowing southeast beneath the stone bridge at (4.0, 15.0)
    creek_z = 15.0 + 1.2 * math.sin((wx - 4.0) * 0.14)
    in_creek_x = _smoothstep(-10.0, -3.0, wx) * (1.0 - _smoothstep(9.5, 13.5, wx))
    w_creek = (1.0 - _smoothstep(2.2, 4.2, abs(wz - creek_z))) * in_creek_x
    return max(w_main, w_creek)


def grotto_terrace_height(wx: float, wz: float) -> float:
    """Elevated +2.4m misty cliff ledge in NNE hosting the vine-concealed grotto arch."""
    if 17.0 <= wx <= 33.5 and -31.0 <= wz <= -18.5:
        return 2.4
    # Smooth stone stair ramp ascending North from (21..27, -7..-18.5)
    if 20.5 <= wx <= 27.5 and -18.5 <= wz <= -7.5:
        t = (-7.5 - wz) / 11.0
        return 2.4 * max(0.0, min(1.0, t))
    return 0.0


def sample_lower_ground_height(wx: float, wz: float) -> float:
    """Ground height excluding the +2.4m NNE grotto terrace/stair so adjacent quads stay flush at Y=0."""
    if is_on_bridge_deck(wx, wz):
        return 0.05
    w_lake = lake_depth_weight(wx, wz)
    if w_lake > 0.01:
        return -1.65 * w_lake
    rim = 0.0
    if wx <= 14.0 and wz <= -17.5:
        nw_t = _smoothstep(-17.5, -24.5, wz) * (1.0 - _smoothstep(6.0, 14.0, wx))
        rim = max(rim, 5.8 * nw_t)
    if wz < -34.0:
        rim = max(rim, 4.8 * _smoothstep(-34.0, -45.0, wz))
    if wx < -44.0:
        rim = max(rim, 3.6 * _smoothstep(-44.0, -58.0, wx))
    if wx > 44.0:
        rim = max(rim, 3.6 * _smoothstep(44.0, 58.0, wx))
    return rim


def sample_height(wx: float, wz: float) -> float:
    # 1. NNE grotto stair & terrace (+2.4m)
    gt_y = grotto_terrace_height(wx, wz)
    if gt_y > 0.001:
        return gt_y
    return sample_lower_ground_height(wx, wz)


def is_flagstone_surface(wx: float, wz: float) -> bool:
    # South pine gorge flagstone entry trail -> stone bridge -> lakeside Lac Thu promenade -> NNE grotto stair
    if abs(wx) <= 3.6 and 22.0 <= wz <= 43.0:
        return True
    if -1.5 <= wx <= 7.5 and 19.0 <= wz <= 25.5:
        return True
    if is_on_bridge_deck(wx, wz):
        return True
    # Central-East lakeside promenade & Lac Thu Altar rock dais
    if 10.0 <= wx <= 28.0 and -8.5 <= wz <= 10.5:
        return True
    if 2.0 <= wx <= 14.0 and 5.5 <= wz <= 11.5:
        return True
    # NNE grotto stair & upper cliff landing
    if 20.5 <= wx <= 27.5 and -26.5 <= wz <= -7.5:
        return True
    if 18.0 <= wx <= 31.0 and -26.5 <= wz <= -18.5:
        return True
    # SW lakeside pavilion plaza
    if -33.5 <= wx <= -22.5 and 14.0 <= wz <= 24.5:
        return True
    if -24.0 <= wx <= 2.5 and 21.5 <= wz <= 26.0:
        return True
    return False


def build_landscape_glb_in_blender() -> None:
    Builder = utils.make_blender_landscape_builder([
        ("mat_vls_flagstone", "vd_courtyard_stone.png", 0.86),
        ("mat_vls_meadow", "dtd_meadow_grass.png", 0.94),
        ("mat_vls_jade_cliff", "vls_jade_cliff_albedo.png", 0.88),
        ("mat_vls_nosing", "gh_courtyard_slate.png", 0.82),
    ])
    b = Builder()
    bx = [-63.0, -44.0, -34.0, -22.0, -10.0, 1.85, 6.15, 10.0, 17.0, 20.5, 27.5, 33.5, 44.0, 63.0]
    bz = [-49.0, -34.0, -31.0, -24.0, -18.5, -12.0, -7.5, 2.0, 9.8, 20.2, 26.0, 38.0, 44.0, 49.0]

    for x0, x1 in zip(bx[:-1], bx[1:]):
        cx = 0.5 * (x0 + x1)
        for z0, z1 in zip(bz[:-1], bz[1:]):
            cz = 0.5 * (z0 + z1)
            # NNE grotto stone stairs ascending North (-7.5 -> -18.5, Y: 0.0 -> 2.4m)
            if 20.4 <= cx <= 27.6 and -18.6 <= cz <= -7.4:
                y0 = grotto_terrace_height(cx, z1)
                y1 = grotto_terrace_height(cx, z0)
                b.emit_stepped_stair_z(x0, x1, z1, z0, y0, y1, 6, mat_tread=0, mat_nosing=3, mat_riser=2)
                continue
            # Under the bridge deck, carve the creek bed cleanly below waterY
            if is_on_bridge_deck(cx, cz):
                b.emit_ground_quad(
                    x0, x1, z0, z1, lambda wx, wz: -1.65 * lake_depth_weight(wx, wz), 2, step_x=2.0, step_z=2.0
                )
                continue
            if 17.0 <= cx <= 33.5 and -31.0 <= cz <= -18.5:
                b.emit_ground_quad(x0, x1, z0, z1, lambda _x, _z: 2.4, 0, step_x=3.0, step_z=3.0)
                continue
            mat_i = 0 if is_flagstone_surface(cx, cz) else (2 if (cx <= 10.0 and cz <= -18.0) else 1)
            near_lake = (-36.0 <= cx <= 16.0) and (-19.0 <= cz <= 26.0)
            st = 2.0 if near_lake else 3.5
            b.emit_ground_quad(x0, x1, z0, z1, sample_lower_ground_height, mat_i, step_x=st, step_z=st)

    # Retaining jade-cliff walls sealing the +2.4m NNE grotto terrace (extended to -0.25m for 0 micro-seams)
    b.emit_vertical_wall((17.0, -18.5), (20.5, -18.5), lambda _x, _z: -0.25, lambda _x, _z: 2.4, 2)
    b.emit_vertical_wall((27.5, -18.5), (33.5, -18.5), lambda _x, _z: -0.25, lambda _x, _z: 2.4, 2)
    b.emit_vertical_wall((17.0, -31.0), (17.0, -18.5), lambda _x, _z: -0.25, lambda _x, _z: 2.4, 2)
    b.emit_vertical_wall((33.5, -18.5), (33.5, -31.0), lambda _x, _z: -0.25, lambda _x, _z: 2.4, 2)
    b.emit_vertical_wall((33.5, -31.0), (17.0, -31.0), lambda _x, _z: -0.25, lambda _x, _z: 2.4, 2)

    # Solid carved stone stair cheek stringers sealing BOTH stair flanks above every stepped riser (0 skybox cracks!)
    def stair_cheek_y(_x: float, z: float) -> float:
        return min(2.65, grotto_terrace_height(24.0, z) + 0.34)

    for cx0, cx1 in ((20.05, 20.55), (27.45, 27.95)):
        # Outer, inner, front, back faces & sloping stone coping cap
        b.emit_vertical_wall((cx0, -18.5), (cx0, -7.5), lambda _x, _z: -0.25, stair_cheek_y, 2)
        b.emit_vertical_wall((cx1, -7.5), (cx1, -18.5), lambda _x, _z: -0.25, stair_cheek_y, 2)
        b.emit_vertical_wall((cx0, -7.5), (cx1, -7.5), lambda _x, _z: -0.25, stair_cheek_y, 3)
        b.emit_vertical_wall((cx1, -18.5), (cx0, -18.5), lambda _x, _z: 2.38, stair_cheek_y, 3)
        b.emit_ground_quad(cx0, cx1, -18.5, -7.5, stair_cheek_y, 3, step_x=0.5, step_z=1.1)

    # Outer skirt cliff rim down to -2.6m
    for p0, p1 in (
        ((-63.0, 49.0), (63.0, 49.0)),
        ((63.0, 49.0), (63.0, -49.0)),
        ((63.0, -49.0), (-63.0, -49.0)),
        ((-63.0, -49.0), (-63.0, 49.0)),
    ):
        b.emit_vertical_wall(p0, p1, lambda _x, _z: -2.6, sample_height, 2)

    sz = b.finalize_and_export("VoLuongSon_Landscape", LANDSCAPE_GLB)
    print(f"Exported {LANDSCAPE_GLB} ({sz} bytes)")


def sample_splat_rgba(wx: float, wz: float) -> Tuple[int, int, int, int]:
    if is_flagstone_surface(wx, wz):
        return (24, 0, 232, 12)
    w_lake = lake_depth_weight(wx, wz)
    if w_lake > 0.08:
        a_val = int(min(220, 60 + w_lake * 160))
        return (36, 0, 0, a_val)
    n_lo = utils.fbm2d(wx * 0.20, wz * 0.20, seed=65011, octaves=3)
    if abs(wx) > 46.0 or wz < -24.0:
        return (110, 0, 0, int(80 + n_lo * 60))
    return (255, 0, 0, 4)


def build_static_actors() -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
    actors: List[Dict[str, Any]] = []
    lights: List[Dict[str, Any]] = []
    fx_billboards: List[Dict[str, Any]] = []

    def add(
        aid: str,
        slot: str,
        wx: float,
        wy: float | None,
        wz: float,
        rot_y_deg: float = 0.0,
        sx: float = 1.0,
        sy: float = 1.0,
        sz: float = 1.0,
    ) -> None:
        y = sample_height(wx, wz) if wy is None else wy
        actors.append({
            "id": aid,
            "meshSlot": slot,
            "pos": [round(wx, 3), round(y, 3), round(wz, 3)],
            "quat": utils.rot_y_deg_to_quat(rot_y_deg),
            "scale": [round(sx, 3), round(sy, 3), round(sz, 3)],
        })

    # 1. Centerpiece Northwest Vo Luong Ngoc Bich (Pale Celadon-Jade Sheer Cliff) + Multi-Tier Waterfall
    add("NgocBich_Wall_Center", "vls_jade_cliff_wall", -15.5, 0.2, -23.5, 4.0, 1.25, 1.22, 1.15)
    add("NgocBich_Wall_West", "vls_jade_cliff_wall", -31.5, 0.2, -20.5, 18.0, 1.18, 1.10, 1.12)
    add("NgocBich_Wall_East", "vls_jade_cliff_wall", 1.5, 0.2, -25.0, -10.0, 1.15, 1.06, 1.08)
    add("NgocBich_Cliff_FarW", "dtd_cliff_wall_large", -45.0, 0.0, -16.0, 26.0, 1.2, 1.35, 1.15)
    add("NgocBich_Cliff_MidNE", "dtd_cliff_wall_mid", 13.5, 0.0, -24.5, -14.0, 1.0, 1.25, 1.0)
    # Cascading twin-tier waterfall pouring down Vo Luong Ngoc Bich into Kiem Ho
    add("Waterfall_NgocBich_Lower", "dtd_waterfall_cascade", -15.5, WATER_Y - 0.02, -16.6, 0.0, 1.45, 1.15, 1.25)
    add("Waterfall_NgocBich_Upper", "dtd_waterfall_cascade", -15.5, 4.4, -20.0, 0.0, 1.25, 1.05, 1.15)

    # 2. Kiem Ho Flat Stone Bridge (wy=-0.78 plants piers in creek bed & keeps deck flush at Y~0.06m so Hero feet stand cleanly on top!) + Lakeside Hex Pavilion + Waterside Lac Thu Altar Dais
    add("Bridge_KiemHo_South", "cm_flat_stone_bridge", BRIDGE_WX, -0.78, BRIDGE_WZ, 90.0, 1.48, 1.0, 1.18)
    add("Altar_LacThu_KiemHo", "vls_lac_thu_altar", ALTAR_WX, 0.0, ALTAR_WZ, 0.0, 1.18, 1.12, 1.18)
    add("Pavilion_KiemHo_SW", "cm_hex_lakeside_pavilion", -28.0, 0.0, 19.0, 22.0, 1.05, 1.05, 1.05)
    add("GoTable_Pavilion_SW", "cm_stone_go_table_and_meditation", -21.5, 0.0, 17.5, 10.0, 1.0, 1.0, 1.0)
    add("Arch_SouthGorge_Entry", "cl_stone_archway", 0.0, 0.0, 31.5, 0.0, 1.15, 1.10, 1.15)

    # 3. North-Northeast Vine-Concealed Grotto Arch (Portal to Dong Phu Vo Luong Son)
    add("Grotto_CavernMouth_Arch", "vls_cavern_mouth_arch", GROTTO_PORTAL_WX, 2.4, -27.2, 0.0, 1.18, 1.12, 1.15)
    add("Grotto_Cliff_FlankW", "dtd_cliff_wall_large", 16.5, 2.4, -29.0, 14.0, 0.95, 1.15, 0.95)
    add("Grotto_Cliff_FlankE", "dtd_cliff_wall_large", 32.5, 2.4, -29.0, -16.0, 0.95, 1.15, 0.95)
    add("Grotto_Cliff_Crown", "vls_jade_cliff_wall", 24.0, 3.2, -33.5, 0.0, 1.05, 0.85, 0.90)
    # Hanging cliff vines draping organically across the concealed grotto fissure
    for i, vx in enumerate((21.6, 23.0, 24.4, 25.8, 26.8)):
        add(f"Grotto_Vines_{i}", "cm_hanging_cliff_vines", vx, 7.6, -25.4, 0.0, 1.05, 1.35, 1.05)

    # 4. Warm Song-Ming Stone Lanterns & Braziers illuminating gorge, bridge, altar, and grotto ledge
    lantern_spots = [
        ("Lantern_Entry_W", -4.6, 33.0),
        ("Lantern_Entry_E", 4.6, 33.0),
        ("Lantern_Bridge_SW", 1.2, 20.6),
        ("Lantern_Bridge_NE", 6.8, 9.2),
        ("Lantern_Altar_W", 12.2, -2.0),
        ("Lantern_Altar_E", 19.8, -2.0),
        ("Lantern_Pavilion", -23.5, 22.8),
        ("Lantern_Grotto_W", 19.8, -22.2),
        ("Lantern_Grotto_E", 28.2, -22.2),
    ]
    for lid, lx, lz in lantern_spots:
        ly = sample_height(lx, lz)
        add(lid, "cm_stone_lantern_post", lx, ly, lz, 0.0, 1.0, 1.0, 1.0)
        lights.append({
            "id": f"Light_{lid}",
            "pos": [round(lx, 2), round(ly + 2.1, 2), round(lz, 2)],
            "color": "#ffd28a",
            "intensity": 4.4,
            "distance": 15.0,
        })
    # Subtle celadon-jade glow accent on the Lac Thu altar & grotto fissure
    lights.append({"id": "Light_LacThu_Jade", "pos": [ALTAR_WX, 1.6, ALTAR_WZ], "color": "#88f0d4", "intensity": 3.8, "distance": 12.0})
    lights.append({"id": "Light_Grotto_Jade", "pos": [GROTTO_PORTAL_WX, 4.4, -25.8], "color": "#6ee7c8", "intensity": 4.6, "distance": 14.0})

    add("Brazier_Grotto_Entry", "cl_brazier_low", 20.6, 2.4, -19.8, 0.0, 1.0, 1.0, 1.0)
    fx_billboards.append({"id": "Fx_Brazier_Grotto_Entry", "fxId": "nature/campfire-flame", "pos": [20.6, 3.05, -19.8], "scaleM": 0.62, "opacity": 0.90})

    # 5. Ancient Gnarled Pines, Ginkgo, Peach Blossom, Bamboo Clusters & Mossy Stepping Boulders
    trees = [
        ("Pine_Entry_W1", "cm_foliage_pine_ancient_a", -12.0, 34.0, 15.0, 1.15),
        ("Pine_Entry_W2", "cm_foliage_pine_ancient_b", -18.5, 28.0, 62.0, 1.10),
        ("Pine_Entry_E1", "cm_foliage_pine_ancient_a", 12.5, 32.0, -28.0, 1.18),
        ("Pine_Entry_E2", "cm_foliage_pine_ancient_b", 21.0, 26.5, 110.0, 1.12),
        ("Pine_Shore_E1", "cm_foliage_pine_ancient_a", 32.5, 5.5, 40.0, 1.22),
        ("Pine_Shore_E2", "cm_foliage_pine_ancient_b", 36.0, -8.5, -55.0, 1.18),
        ("Pine_Shore_W1", "cm_foliage_pine_ancient_a", -39.0, 8.0, 24.0, 1.24),
        ("Pine_Shore_W2", "cm_foliage_pine_ancient_b", -37.5, -6.5, 84.0, 1.15),
        ("Pine_Cliff_NE", "cm_foliage_pine_ancient_a", 38.0, -22.0, -35.0, 1.22),
        ("Pine_Gorge_SW", "cm_foliage_pine_ancient_b", -42.0, 24.0, 12.0, 1.20),
        ("Ginkgo_Lakeside_E", "dtd_tree_ginkgo", 27.5, 12.5, 18.0, 1.08),
        ("Peach_Pavilion_SW", "dtd_tree_peach_blossom", -34.5, 15.0, -22.0, 1.06),
        ("Bamboo_Gorge_W", "cm_foliage_bamboo_cluster", -9.5, 26.5, 14.0, 1.10),
        ("Bamboo_Gorge_E", "cm_foliage_bamboo_cluster", 14.0, 22.0, -40.0, 1.12),
        ("Bamboo_Altar_NE", "cm_foliage_bamboo_cluster", 30.0, -2.5, 30.0, 1.15),
        ("Bamboo_Grotto_W", "cm_foliage_bamboo_cluster", 14.5, -14.5, 55.0, 1.10),
        ("Bamboo_Grotto_E", "cm_foliage_bamboo_cluster", 35.5, -15.5, -25.0, 1.12),
    ]
    for tid, slot, tx, tz, yaw, sc in trees:
        add(tid, slot, tx, None, tz, yaw, sc, sc, sc)

    # Natural lakeside boulders & mossy stepping stones framing Kiem Ho
    boulders = [
        ("Boulder_Lake_W1", "dtd_coastal_boulder_a", -35.0, 1.5, 18.0, 1.35),
        ("Boulder_Lake_W2", "dtd_coastal_boulder_b", -32.0, -12.0, -40.0, 1.25),
        ("Boulder_Lake_N1", "dtd_coastal_boulder_a", -24.0, -16.5, 12.0, 1.30),
        ("Boulder_Lake_N2", "dtd_coastal_boulder_b", -5.5, -17.5, 74.0, 1.28),
        ("Boulder_Lake_N3", "dtd_coastal_boulder_a", 7.5, -14.0, -28.0, 1.18),
        ("Boulder_Creek_S", "dtd_coastal_boulder_b", -6.5, 19.5, 42.0, 1.05),
        ("Boulder_East_Rim", "dtd_coastal_boulder_a", 39.5, 16.0, -15.0, 1.35),
        ("MossRock_Shore_1", "cm_ground_pebble_moss", 11.2, 5.2, 22.0, 1.15),
        ("MossRock_Shore_2", "cm_ground_pebble_moss", 10.6, -4.8, -36.0, 1.15),
        ("MossSprite_Shore_1", "dtd_moss_rock_sprite", 9.6, 1.2, 12.0, 1.10),
        ("Pebble_Shore_1", "dtd_shore_pebbles", -14.0, 12.2, 34.0, 1.25),
    ]
    for bid, slot, bx_w, bz_w, yaw, sc in boulders:
        add(bid, slot, bx_w, max(-0.25, sample_height(bx_w, bz_w)), bz_w, yaw, sc, sc, sc)

    return actors, lights, fx_billboards


def build_instanced_batches(static_actors: Sequence[Dict[str, Any]]) -> List[Dict[str, Any]]:
    rng = random.Random(650701)
    batches: Dict[str, List[List[float]]] = {
        "cm_lotus_pad_and_bloom": [],
        "dtd_shore_reeds": [],
        "dtd_azalea_shrub": [],
        "dtd_fern_cluster": [],
        "dtd_grass_tuft": [],
        "dtd_wildflower_tuft": [],
        "cm_foliage_pine_ancient_a": [],
        "cm_foliage_pine_ancient_b": [],
    }

    def push(slot: str, wx: float, wy: float, wz: float, yaw: float, sc: float) -> None:
        q = utils.rot_y_deg_to_quat(yaw)
        batches[slot].append([
            round(wx, 3), round(wy, 3), round(wz, 3),
            q[0], q[1], q[2], q[3],
            round(sc, 3), round(sc, 3), round(sc, 3),
        ])

    # Lotus pads floating peacefully on Kiem Ho mirror surface
    for wx, wz in [
        (-22.0, 3.0), (-18.5, 6.5), (-14.0, 8.0), (-8.5, 6.2), (-2.0, 4.5),
        (2.5, 0.5), (-4.0, -7.0), (-12.5, -8.5), (-20.0, -5.0), (-25.5, -1.5),
    ]:
        if lake_depth_weight(wx, wz) > 0.35:
            push("cm_lotus_pad_and_bloom", wx, WATER_Y + 0.04, wz, rng.uniform(0, 360), rng.uniform(0.95, 1.35))

    # Shore reeds ringing Kiem Ho waterline
    for i in range(28):
        ang = (i / 28.0) * math.tau
        wx = -11.0 + math.cos(ang) * 21.5
        wz = -2.5 + math.sin(ang) * 13.8
        if is_flagstone_surface(wx, wz) or is_on_bridge_deck(wx, wz) or wz < -14.5:
            continue
        push("dtd_shore_reeds", wx, max(WATER_Y + 0.02, sample_height(wx, wz)), wz, rng.uniform(0, 360), rng.uniform(0.85, 1.18))

    # Perimeter misty Yunnan pine forest framing outer gorge walls
    for wx, wz in [
        (-52, 34), (-46, 38), (-54, 18), (-50, -4), (-52, -24),
        (50, 34), (46, 38), (52, 16), (48, -4), (50, -24), (44, -34),
        (-36, 38), (-24, 40), (24, 38), (36, 36),
    ]:
        slot = "cm_foliage_pine_ancient_a" if rng.random() < 0.5 else "cm_foliage_pine_ancient_b"
        push(slot, wx, sample_height(wx, wz), wz, rng.uniform(0, 360), rng.uniform(1.12, 1.42))

    # Ground cover ferns, azaleas, wildflowers, grass tufts strictly off flagstones & off lake
    for _ in range(150):
        wx = rng.uniform(-50.0, 50.0)
        wz = rng.uniform(-30.0, 40.0)
        if is_flagstone_surface(wx, wz) or lake_depth_weight(wx, wz) > 0.05:
            continue
        if sample_height(wx, wz) > 2.6:
            continue
        if any(math.hypot(a["pos"][0] - wx, a["pos"][2] - wz) < 2.2 for a in static_actors):
            continue
        r = rng.random()
        if r < 0.22:
            push("dtd_azalea_shrub", wx, sample_height(wx, wz), wz, rng.uniform(0, 360), rng.uniform(0.8, 1.15))
        elif r < 0.48:
            push("dtd_fern_cluster", wx, sample_height(wx, wz), wz, rng.uniform(0, 360), rng.uniform(0.85, 1.2))
        elif r < 0.72:
            push("dtd_wildflower_tuft", wx, sample_height(wx, wz), wz, rng.uniform(0, 360), rng.uniform(0.85, 1.15))
        else:
            push("dtd_grass_tuft", wx, sample_height(wx, wz), wz, rng.uniform(0, 360), rng.uniform(0.85, 1.18))

    return [
        {
            "meshSlot": slot,
            "source": "foliage",
            "isFoliage": True,
            "transforms": xfs,
        }
        for slot, xfs in batches.items()
        if xfs
    ]


def build_vector_obstacles(static_actors: Sequence[Dict[str, Any]]) -> List[Dict[str, Any]]:
    obs = utils.make_playable_border_obstacles(MAPPER)

    def add_rect(obs_id: str, x0: float, x1: float, z0: float, z1: float) -> None:
        obs.append(utils.make_world_poly_obs(obs_id, ((x0, z0), (x1, z0), (x1, z1), (x0, z1)), MAPPER))

    # Kiem Ho main lake basin obstacle covering full submerged basin (leaves bridge deck and East promenade 100% open!)
    lake_pts = tuple(
        (-11.0 + math.cos(i * math.tau / 20.0) * 22.8, -2.5 + math.sin(i * math.tau / 20.0) * 14.8)
        for i in range(20)
    )
    obs.append(utils.make_world_poly_obs("Lake_KiemHo_Main", lake_pts, MAPPER))
    # Creek banks sealing tightly against the stone bridge side parapets (X=2.0..6.0 stays 100% open!)
    add_rect("Creek_West_Of_Bridge", -10.0, 2.0, 10.4, 20.2)
    add_rect("Creek_East_Of_Bridge", 6.0, 13.8, 10.4, 20.2)
    # Steep NW Jade Cliff shelf + outer mountain rim (unwalkable above waterfall & cliff drops)
    add_rect("Cliff_NW_NgocBich", -60.0, 16.5, -46.0, -16.2)
    add_rect("NorthRim_Full", -60.0, 60.0, -46.0, -26.0)
    add_rect("WestRim_Outer", -60.0, -43.5, -46.0, 46.0)
    add_rect("EastRim_Outer", 43.5, 60.0, -46.0, 46.0)
    # Retaining wall flanks sealing EVERY drop-off around the +2.4m NNE grotto terrace & stair
    add_rect("Grotto_Ledge_WestEdge", 15.8, 17.8, -26.5, -17.6)
    add_rect("Grotto_Ledge_SouthW", 16.0, 21.0, -19.2, -17.6)
    add_rect("Grotto_Ledge_SouthE", 27.0, 34.5, -19.2, -17.6)
    add_rect("Grotto_Ledge_EastEdge", 32.8, 44.0, -26.5, -17.6)
    add_rect("Grotto_Stair_FlankW", 19.6, 21.0, -18.5, -7.2)
    add_rect("Grotto_Stair_FlankE", 27.0, 28.4, -18.5, -7.2)

    # Solid landmark actors (Altar, Pavilion, Lanterns, Boulders, Trees)
    skip_slots = {
        "cm_flat_stone_bridge", "dtd_waterfall_cascade", "cm_hanging_cliff_vines",
        "vls_cavern_mouth_arch", "cl_stone_archway", "cm_ground_pebble_moss",
        "dtd_moss_rock_sprite", "dtd_shore_pebbles", "vls_jade_cliff_wall",
    }
    for act in static_actors:
        slot = act["meshSlot"]
        if slot in skip_slots:
            continue
        cx, _, cz = act["pos"]
        sx, _, sz = act["scale"]
        if slot == "vls_lac_thu_altar":
            add_rect(act["id"], cx - 1.35, cx + 1.35, cz - 1.35, cz + 1.35)
        elif slot == "cm_hex_lakeside_pavilion":
            add_rect(act["id"], cx - 2.3, cx + 2.3, cz - 2.3, cz + 2.3)
        elif slot.startswith("cm_foliage_") or slot.startswith("dtd_tree_"):
            add_rect(act["id"], cx - 0.75, cx + 0.75, cz - 0.75, cz + 0.75)
        elif slot in ("dtd_coastal_boulder_a", "dtd_coastal_boulder_b", "dtd_cliff_wall_large", "dtd_cliff_wall_mid"):
            r = 1.6 * max(sx, sz) if "cliff" in slot else 1.15 * max(sx, sz)
            add_rect(act["id"], cx - r, cx + r, cz - r, cz + r)
        elif slot in ("cm_stone_lantern_post", "cl_brazier_low", "cm_stone_go_table_and_meditation"):
            r = 0.55 if "lantern" in slot or "brazier" in slot else 1.0
            add_rect(act["id"], cx - r, cx + r, cz - r, cz + r)
    return obs


def compile_all_non_blender() -> None:
    static_actors, point_lights, fx_billboards = build_static_actors()
    batches = build_instanced_batches(static_actors)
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
        raise RuntimeError(f"vo_luong_son requires >= 25 mesh slots, got {len(meshes_meta)}")

    scene_payload = {
        "schemaVersion": "1.0.0-ws3d-wutong-proto",
        "sourceMap": "Original/VoLuongSon/Wave6E_126x98",
        "assetBaseDir": "assets/ws3d/original_kits/core_song_ming",
        "enableFourSeasons": True,
        "smoothGroundFilter": False,
        "pixelWaterMode": False,
        "originOffsetM": [0.0, 0.0, 0.0],
        "boundsM": {
            "minX": WORLD_MIN_X, "maxX": WORLD_MAX_X,
            "minZ": WORLD_MIN_Z, "maxZ": WORLD_MAX_Z,
            "minY": -2.6, "maxY": 22.0,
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
        "waterPlanes": [
            {
                "id": "Water_KiemHo",
                "center": [-8.0, WATER_Y, 1.5],
                "size": [54.0, 42.0],
                "waterY": WATER_Y,
            }
        ],
        "pointLights": point_lights,
        "fxBillboards": fx_billboards,
        "hearthZones": [{"wx": 20.6, "wy": 2.4, "wz": -19.8, "radiusM": 4.0}],
        "anchors": {
            "spawn": [SPAWN_WX, 0.0, SPAWN_WZ],
            "worldScalePxPerMeter": utils.PX_PER_METER,
            "playableBoundsM": {
                "minX": MAPPER.playable_min_x, "maxX": MAPPER.playable_max_x,
                "minZ": MAPPER.playable_min_z, "maxZ": MAPPER.playable_max_z,
            },
            "shrine": [ALTAR_WX, 0.0, 4.2],
            "npcs": [],
            "portals": [
                {"targetZoneId": p["targetZoneId"], "label": p["id"], "pos": [p["wx"], sample_height(p["wx"], p["wz"]), p["wz"]]}
                for p in PORTALS_WORLD
            ],
            "gatherNodes": [],
        },
    }
    SCENE_JSON.parent.mkdir(parents=True, exist_ok=True)
    SCENE_JSON.write_text(json.dumps(scene_payload, indent=2) + "\n", encoding="utf-8")

    utils.write_zone_splat_png(SPLAT_PNG, WORLD_MIN_X, WORLD_MAX_X, WORLD_MIN_Z, WORLD_MAX_Z, sample_splat_rgba)

    obstacles = build_vector_obstacles(static_actors)
    hf_stats = utils.build_heightfield_and_audit(HEIGHTFIELD_JSON, MAPPER, sample_height, obstacles)

    px0, py0 = MAPPER.w2cx(MAPPER.playable_min_x), MAPPER.w2cy(MAPPER.playable_min_z)
    px1, py1 = MAPPER.w2cx(MAPPER.playable_max_x), MAPPER.w2cy(MAPPER.playable_max_z)
    walk_surfaces = [{
        "id": "vo_luong_son_walkable_surface",
        "points": [
            {"x": round(px0, 2), "y": round(py0, 2)},
            {"x": round(px1, 2), "y": round(py0, 2)},
            {"x": round(px1, 2), "y": round(py1, 2)},
            {"x": round(px0, 2), "y": round(py1, 2)},
        ],
        "provenance": "walkSurface",
    }]
    bundle = utils.compile_mcs_bundle(BUNDLE_JSON, ZONE_ID, MAPPER, walk_surfaces, obstacles, "2026.12.ws3d-wave6e.vo_luong_son")
    utils.audit_heightfield_bundle_parity(HEIGHTFIELD_JSON, BUNDLE_JSON, MAPPER)

    targets = [
        ("portal_south", 0.0, 40.5),
        ("bridge_center", BRIDGE_WX, BRIDGE_WZ),
        ("altar_front_kn07a", 16.0, 4.2),
        ("kn08b_sw_clearing", -22.0, 22.0),
        ("grotto_stair_mid", 24.0, -13.0),
        ("grotto_portal", GROTTO_PORTAL_WX, GROTTO_PORTAL_WZ),
    ]
    astar = utils.verify_bundle_astar_routes(bundle, MAPPER, targets)

    half_w, half_d = WORLD_W * 0.5, WORLD_D * 0.5
    s3d_elev = [
        {"id": "flat_valley", "minX": 0, "maxX": WORLD_W, "minZ": 0, "maxZ": WORLD_D, "elevationM": 0.0, "surface": "grass", "walkable": True},
        {"id": "grotto_ledge_24m", "minX": round(17.0 + half_w, 2), "maxX": round(33.5 + half_w, 2), "minZ": round(-31.0 + half_d, 2), "maxZ": round(-18.5 + half_d, 2), "elevationM": 2.4, "surface": "flagstone", "walkable": True},
    ]
    s3d_patches = [
        {"id": "lakeside_promenade", "minX": round(10.0 + half_w, 2), "maxX": round(28.0 + half_w, 2), "minZ": round(-8.5 + half_d, 2), "maxZ": round(10.5 + half_d, 2), "surface": "flagstone"},
    ]
    s3d_stairs = [
        {"id": "grotto_stair_n", "wx": round(24.0 + half_w, 2), "wz": round(-13.0 + half_d, 2), "widthM": 7.0, "lengthM": 11.0, "fromY": 0.0, "toY": 2.4, "ascentDir": "north"},
    ]
    biome = {
        "climate": "misty_peak",
        "weatherDefault": "mist",
        "windStrength": 0.48,
        "windAngleRad": 0.30,
        "dayNightBias": "crisp_mist",
        "skyTintDay": "#cde8ec",
        "skyTintDusk": "#d68b6c",
        "skyTintNight": "#142238",
        "waterKind": "lake",
        "waterTintShallow": "#7de6dc",
        "waterTintDeep": "#0d4e66",
        "wildlife": [{"kind": "crane", "count": 4}, {"kind": "bird", "count": 4}, {"kind": "butterfly", "count": 4}],
    }
    utils.write_scene3d_json(
        SCENE3D_JSON, ZONE_ID, ZONE_ID, "wudang_peak", WORLD_W, WORLD_D,
        biome, s3d_elev, s3d_patches, s3d_stairs, static_actors, meshes_meta,
        [{"wx": round(-12.0 + half_w, 2), "wy": 2.0, "wz": round(-4.0 + half_d, 2), "widthM": 8.0, "heightM": 20.0, "rotY": 0.14, "tiltZ": -0.22}],
        [{"wx": round(-14.0 + half_w, 2), "wy": 1.2, "wz": round(-12.0 + half_d, 2), "widthM": 30.0, "depthM": 14.0, "opacity": 0.16}],
        point_lights,
    )

    portals_ts = []
    for p in PORTALS_WORLD:
        px_c, py_c = MAPPER.w2core(p["wx"], p["wz"])
        item: Dict[str, Any] = {
            "id": p["id"],
            "zoneId": ZONE_ID,
            "x": px_c,
            "y": py_c,
            "radius": p["radius"],
            "label": p["label"],
            "targetZoneId": p["targetZoneId"],
            "targetSpawn": p["targetSpawn"],
            "arrowDirection": p["arrowDirection"],
            "portalVisualStyle": p["portalVisualStyle"],
        }
        if "requiredStoryFlag" in p:
            item["requiredStoryFlag"] = p["requiredStoryFlag"]
        portals_ts.append(item)

    utils.write_zone_manifest_ts(
        MANIFEST_TS,
        f"Static Vo Luong Son manifest ({int(WORLD_W)}x{int(WORLD_D)}m -> {ZONE_W_PX}x{ZONE_H_PX}px) derived from compiled WS 3D bundle.",
        f"{ZONE_ID}.bundle.json",
        "VO_LUONG_SON_ZONE_ID",
        ZONE_ID,
        "adaptedVoLuongSonBundle",
        "VO_LUONG_SON_ZONE_DEF",
        "VO_LUONG_SON_ZONE_GROUND_MANIFEST",
        "Vo Luong Son",
        "Kiem Ho - Vo Luong Ngoc Bich",
        "Hidden Yunnan jade-cliff gorge featuring mirror Kiem Ho lake, cascading jade waterfall, ancient pines, Lac Thu waterside altar, and vine-veiled cavern mouth.",
        True,
        2,
        (260, 455),
        "wilderness",
        portals_ts,
        [],
        [],
        default_unlocked=False,
        unlock_story_flag="unlocked_vo_luong_son",
    )
    print(f"vo_luong_son OK: meshes={len(meshes_meta)}, actors={len(static_actors)}, hf={hf_stats}, astar={astar}, kn07a={KN07A_VO_LUONG_PX}, kn08b={KN08B_VO_LUONG_PX}")


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    if "--blender-only" in argv:
        build_landscape_glb_in_blender()
    elif "--skip-blender" in argv:
        compile_all_non_blender()
    else:
        utils.run_blender_script(Path(__file__), ("--blender-only",))
        compile_all_non_blender()
