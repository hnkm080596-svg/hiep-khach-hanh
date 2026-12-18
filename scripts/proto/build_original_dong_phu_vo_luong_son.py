#!/usr/bin/env python3
"""
Build Wave 6E Map 2: `dong_phu_vo_luong_son` (84m x 92m Lang Hoan Phuc Dia & North Thach That Bac Minh).
Open-top cutaway subterranean jade cavern so overhead rock NEVER occludes the 23.09 deg camera.
Generates landscape.glb (via Blender 5.2), splat.png, heightfield.json, scene.json,
scene3d.json, dong_phu_vo_luong_son.bundle.json, and src/data/maps/dongPhuVoLuongSonZoneManifest.ts.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any, Dict, List, Sequence, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import sect_zone_build_utils as utils

ZONE_ID = "dong_phu_vo_luong_son"
SLUG = "dong_phu_vo_luong_son"

WORLD_MIN_X = -42.0
WORLD_MAX_X = 42.0
WORLD_MIN_Z = -46.0
WORLD_MAX_Z = 46.0
WORLD_W = 84.0
WORLD_D = 92.0
ZONE_W_PX = 3864
ZONE_H_PX = 2624

SPAWN_WX = 0.0
SPAWN_WZ = 22.0
SAFE_SPAWN_PX = (1932, 1939)

MAPPER = utils.ZoneCoordMapper(
    world_min_x=WORLD_MIN_X,
    world_max_x=WORLD_MAX_X,
    world_min_z=WORLD_MIN_Z,
    world_max_z=WORLD_MAX_Z,
    playable_min_x=-36.0,
    playable_max_x=36.0,
    playable_min_z=-40.0,
    playable_max_z=40.0,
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
MANIFEST_TS = utils.DATA_MAPS_ROOT / "dongPhuVoLuongSonZoneManifest.ts"

# Focal coordinates
STATUE_WX = 0.0
STATUE_WZ = 3.0
BO_DOAN_WX = 0.0
BO_DOAN_WZ = 7.2
BAC_MINH_CX = 0.0
BAC_MINH_CZ = -23.0
BAC_MINH_PILLAR_R = 7.0
BAC_MINH_CLEAR_R = 6.2
WATER_Y = -0.35

# Exported canonical core positions for Ky Ngo #7C / #8B / #8C
BO_DOAN_CORE_PX = MAPPER.w2core(BO_DOAN_WX, BO_DOAN_WZ)
BAC_MINH_CENTER_PX = MAPPER.w2core(BAC_MINH_CX, BAC_MINH_CZ)
KN08B_SANCTUARY_PX = MAPPER.w2core(-7.5, 11.0)
KN08C_CHAMBER_PX = MAPPER.w2core(0.0, -21.0)

PORTALS_WORLD = [
    {
        "id": "portal_dong_phu_to_vo_luong_son",
        "wx": 0.0,
        "wz": 27.0,
        "radius": 96,
        "label": "portals.dong_phu_to_vo_luong_son",
        "targetZoneId": "vo_luong_son",
        "targetSpawn": {"x": 4002, "y": 799},
        "arrowDirection": "south",
        "portalVisualStyle": "pathway",
    },
]


def is_in_alcove_pool(wx: float, wz: float) -> bool:
    """Twin shallow subterranean jade-crystal reflection pools tucked into far SW/SE alcoves."""
    in_sw = -18.5 <= wx <= -11.5 and 19.5 <= wz <= 25.5
    in_se = 11.5 <= wx <= 18.5 and 19.5 <= wz <= 25.5
    return in_sw or in_se


def is_in_cavern_interior(wx: float, wz: float) -> bool:
    """True inside Lang Hoan Phuc Dia sanctuary, connecting corridor, or North Thach That Bac Minh."""
    in_sanctuary = -21.0 <= wx <= 21.0 and -3.0 <= wz <= 31.5
    in_corridor = -6.0 <= wx <= 6.0 and -16.0 <= wz <= -2.0
    in_bac_minh = math.hypot(wx - BAC_MINH_CX, wz - BAC_MINH_CZ) <= 13.5
    return in_sanctuary or in_corridor or in_bac_minh


def sample_height(wx: float, wz: float) -> float:
    if is_in_alcove_pool(wx, wz):
        return -0.95
    return 0.0


def build_landscape_glb_in_blender() -> None:
    Builder = utils.make_blender_landscape_builder([
        ("mat_dp_jade_flagstone", "vls_cavern_jade_stone.png", 0.84),
        ("mat_dp_sanctuary_paving", "gh_courtyard_slate.png", 0.80),
        ("mat_dp_cliff_jade", "vls_jade_cliff_albedo.png", 0.88),
        ("mat_void_black", "", 1.0),
    ])
    b = Builder()
    bx = [-42.0, -22.0, -18.5, -11.5, -6.0, 6.0, 11.5, 18.5, 22.0, 42.0]
    bz = [-46.0, -37.0, -15.0, -3.0, 19.5, 25.5, 32.0, 46.0]

    for x0, x1 in zip(bx[:-1], bx[1:]):
        cx = 0.5 * (x0 + x1)
        for z0, z1 in zip(bz[:-1], bz[1:]):
            cz = 0.5 * (z0 + z1)
            # Outer cavern rock void outside the playable interior footprint
            if not is_in_cavern_interior(cx, cz) and abs(cx) > 21.5:
                b.emit_void_quad(x0, x1, z0, z1, -0.4, 3)
                continue
            if cz < -37.0 or cz > 32.0:
                b.emit_void_quad(x0, x1, z0, z1, -0.4, 3)
                continue
            if is_in_alcove_pool(cx, cz):
                b.emit_ground_quad(x0, x1, z0, z1, lambda _x, _z: -0.95, 0, step_x=2.5, step_z=2.5)
                continue
            mat_i = 1 if (-12.0 <= cx <= 12.0 and -34.0 <= cz <= 29.0) else 0
            b.emit_ground_quad(x0, x1, z0, z1, lambda _x, _z: 0.0, mat_i, step_x=3.0, step_z=3.0)

    # Recessed basin walls for the two shallow jade reflection pools
    for x_lo, x_hi in ((-18.5, -11.5), (11.5, 18.5)):
        b.emit_vertical_wall((x_lo, 19.5), (x_hi, 19.5), lambda _x, _z: -0.95, lambda _x, _z: 0.0, 2)
        b.emit_vertical_wall((x_hi, 19.5), (x_hi, 25.5), lambda _x, _z: -0.95, lambda _x, _z: 0.0, 2)
        b.emit_vertical_wall((x_hi, 25.5), (x_lo, 25.5), lambda _x, _z: -0.95, lambda _x, _z: 0.0, 2)
        b.emit_vertical_wall((x_lo, 25.5), (x_lo, 19.5), lambda _x, _z: -0.95, lambda _x, _z: 0.0, 2)

    sz = b.finalize_and_export("DongPhu_Landscape", LANDSCAPE_GLB)
    print(f"Exported {LANDSCAPE_GLB} ({sz} bytes)")


def sample_splat_rgba(wx: float, wz: float) -> Tuple[int, int, int, int]:
    """Pure stone/flagstone cavern floor (B=232, R=24, G=0) so ZERO meadow grass sprouts indoors!"""
    if is_in_alcove_pool(wx, wz):
        return (12, 0, 120, 200)
    return (24, 0, 232, 12)


def build_static_actors() -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
    actors: List[Dict[str, Any]] = []
    lights: List[Dict[str, Any]] = []
    fx_billboards: List[Dict[str, Any]] = []

    def add(
        aid: str,
        slot: str,
        wx: float,
        wy: float,
        wz: float,
        rot_y_deg: float = 0.0,
        sx: float = 1.0,
        sy: float = 1.0,
        sz: float = 1.0,
    ) -> None:
        actors.append({
            "id": aid,
            "meshSlot": slot,
            "pos": [round(wx, 3), round(wy, 3), round(wz, 3)],
            "quat": utils.rot_y_deg_to_quat(rot_y_deg),
            "scale": [round(sx, 3), round(sy, 3), round(sz, 3)],
        })

    # 1. Centerpiece Lang Hoan Phuc Dia Focal Landmarks (#7C Jade Maiden Statue + Crimson-Gold Bo Doan)
    # Exact actor ID "JadeMaiden_Statue_Main" is targeted by ws3dKyNgoRitualHelper lateral slide on 100/100 kneel!
    add("JadeMaiden_Statue_Main", "vls_jade_maiden_statue", STATUE_WX, 0.0, STATUE_WZ, 0.0, 1.16, 1.16, 1.16)
    add("BoDoan_Cushion_7C", "vls_bo_doan_cushion", BO_DOAN_WX, 0.0, BO_DOAN_WZ, 0.0, 1.10, 1.0, 1.10)
    add("Censer_Statue_W", "vd_bagua_censer", -3.4, 0.0, 4.4, 0.0, 0.95, 0.95, 0.95)
    add("Censer_Statue_E", "vd_bagua_censer", 3.4, 0.0, 4.4, 0.0, 0.95, 0.95, 0.95)
    add("Incense_Front_W", "tl_incense_burner", -4.8, 0.0, 11.2, 0.0, 0.92, 0.92, 0.92)
    add("Incense_Front_E", "tl_incense_burner", 4.8, 0.0, 11.2, 0.0, 0.92, 0.92, 0.92)
    # Warm celestial & emerald glow illuminating the white-celadon Jade Maiden Statue, Bo Doan, and East cutaway walls (alwaysLit inside cavern!)
    lights.append({"id": "Light_JadeStatue_Halo", "pos": [0.0, 3.8, 5.4], "color": "#e8fff8", "intensity": 8.2, "distance": 20.0, "alwaysLit": True, "dayIntensityScale": 1.0})
    lights.append({"id": "Light_BoDoan_Warm", "pos": [0.0, 2.4, 8.6], "color": "#ffdfa6", "intensity": 6.0, "distance": 16.0, "alwaysLit": True, "dayIntensityScale": 1.0})
    lights.append({"id": "Light_CavernEast_Jade1", "pos": [14.2, 4.2, 8.0], "color": "#64e8cc", "intensity": 7.5, "distance": 22.0, "alwaysLit": True, "dayIntensityScale": 1.0})
    lights.append({"id": "Light_CavernEast_Jade2", "pos": [11.5, 4.2, -13.0], "color": "#64e8cc", "intensity": 7.5, "distance": 22.0, "alwaysLit": True, "dayIntensityScale": 1.0})

    # 2. Entry South Rock Arch (Portal back to Vo Luong Son) & Connecting Passage Arch
    add("Entry_CavernMouth_South", "vls_cavern_mouth_arch", 0.0, 0.0, 29.8, 180.0, 1.12, 1.05, 1.08)
    add("Passage_NorthArch", "cl_stone_archway", 0.0, 0.0, -9.2, 0.0, 1.25, 1.12, 1.18)

    # 3. Flanking Tall Ancient Dark-Timber Lang Hoan Scroll Racks (East & West walls)
    for idx, bz in enumerate((15.2, 9.8, 4.4, -0.8)):
        add(f"Bookshelf_West_{idx}", "vls_lang_hoan_bookshelf", -15.2, 0.0, bz, 90.0, 1.05, 1.08, 1.05)
        add(f"Bookshelf_East_{idx}", "vls_lang_hoan_bookshelf", 15.2, 0.0, bz, -90.0, 1.05, 1.08, 1.05)
    # Scholarly study relics tucked along the sanctuary bays (keeping center lanes wide open)
    add("ScholarDesk_West", "dtd_doc_sach_desk", -10.8, 0.0, 14.0, 90.0, 1.0, 1.0, 1.0)
    add("GoTable_East", "dtd_ky_ban_table", 10.8, 0.0, 14.0, -90.0, 1.0, 1.0, 1.0)
    add("Guqin_East", "dtd_cam_dai_guqin", 10.8, 0.0, 6.2, -90.0, 1.0, 1.0, 1.0)
    add("LacThu_Relic_West", "vls_lac_thu_altar", -10.8, 0.0, 6.2, 0.0, 0.85, 0.85, 0.85)
    add("SwordStele_NW", "gh_sword_stele", -9.2, 0.0, -0.6, 18.0, 1.0, 1.0, 1.0)
    add("SwordStele_NE", "gh_sword_stele", 9.2, 0.0, -0.6, -18.0, 1.0, 1.0, 1.0)
    add("StoneBench_W", "gh_stone_bench", -9.5, 0.0, 18.2, 0.0, 1.0, 1.0, 1.0)
    add("StoneBench_E", "gh_stone_bench", 9.5, 0.0, 18.2, 0.0, 1.0, 1.0, 1.0)

    # 4. Warm Bronze Braziers & Lantern Stands (illuminating sanctuary + corridor + pools)
    brazier_spots = [
        ("Brazier_Entry_W", "cl_brazier_tall", -5.2, 23.8),
        ("Brazier_Entry_E", "cl_brazier_tall", 5.2, 23.8),
        ("Brazier_Hall_SW", "cl_brazier_low", -8.2, 11.8),
        ("Brazier_Hall_SE", "cl_brazier_low", 8.2, 11.8),
        ("Brazier_Hall_NW", "cl_brazier_tall", -6.4, 0.6),
        ("Brazier_Hall_NE", "cl_brazier_tall", 6.4, 0.6),
        ("Brazier_Pass_W", "cl_brazier_tall", -4.4, -8.5),
        ("Brazier_Pass_E", "cl_brazier_tall", 4.4, -8.5),
    ]
    for bid, slot, bx_w, bz_w in brazier_spots:
        add(bid, slot, bx_w, 0.0, bz_w, 0.0, 1.0, 1.0, 1.0)
        flame_y = 1.48 if "tall" in slot else 0.72
        fx_billboards.append({"id": f"Fx_{bid}", "fxId": "nature/campfire-flame", "pos": [round(bx_w, 2), flame_y, round(bz_w, 2)], "scaleM": 0.58, "opacity": 0.90})
        lights.append({"id": f"Light_{bid}", "pos": [round(bx_w, 2), round(flame_y + 0.55, 2), round(bz_w, 2)], "color": "#ffbc66", "intensity": 5.2, "distance": 15.0, "alwaysLit": True, "dayIntensityScale": 1.0})

    add("Lamp_Stand_W", "cl_lamp_stand_a", -12.6, 0.0, 17.5, 0.0, 1.0, 1.0, 1.0)
    add("Lamp_Stand_E", "cl_lamp_stand_a", 12.6, 0.0, 17.5, 0.0, 1.0, 1.0, 1.0)
    add("StoneLantern_PoolW", "cm_stone_lantern_post", -10.4, 0.0, 22.5, 0.0, 1.0, 1.0, 1.0)
    add("StoneLantern_PoolE", "cm_stone_lantern_post", 10.4, 0.0, 22.5, 0.0, 1.0, 1.0, 1.0)
    add("Balustrade_PoolW", "gh_stone_balustrade", -14.8, 0.0, 19.2, 0.0, 1.25, 1.0, 1.0)
    add("Balustrade_PoolE", "gh_stone_balustrade", 14.8, 0.0, 19.2, 0.0, 1.25, 1.0, 1.0)

    # 5. North Inner Wing — Thach That Bac Minh (Circular R=8.5m 64-Hexagram Floor + 8 Pillars at R=7.0m)
    add("BacMinh_RuneFloor_Main", "vls_bac_minh_rune_floor", BAC_MINH_CX, 0.0, BAC_MINH_CZ, 0.0, 1.0, 1.0, 1.0)
    # Sleek central jade scroll medallion pedestal (non-blocking walk-over so R <= 6.2m stays 100% obstacle-free!)
    add("BacMinh_CentralPedestal", "dtd_noi_cong_dais", BAC_MINH_CX, 0.02, BAC_MINH_CZ, 0.0, 0.95, 0.34, 0.95)
    lights.append({"id": "Light_BacMinh_Center", "pos": [BAC_MINH_CX, 3.8, BAC_MINH_CZ], "color": "#7ef2dc", "intensity": 6.8, "distance": 20.0, "alwaysLit": True, "dayIntensityScale": 1.0})

    # Exactly 8 carved dark-jade rune pillars cleanly positioned at radius R = 7.0m (angles 22.5 + k*45 deg)
    for k in range(8):
        deg = 22.5 + k * 45.0
        rad = math.radians(deg)
        px = BAC_MINH_CX + math.cos(rad) * BAC_MINH_PILLAR_R
        pz = BAC_MINH_CZ + math.sin(rad) * BAC_MINH_PILLAR_R
        add(f"BacMinh_Pillar_{k}", "vls_bac_minh_pillar", px, 0.0, pz, -deg, 1.0, 1.0, 1.0)
        if k in (0, 3, 5, 6):
            lights.append({
                "id": f"Light_BacMinh_Pillar_{k}",
                "pos": [round(px, 2), 4.4, round(pz, 2)],
                "color": "#64e8d2",
                "intensity": 4.4,
                "distance": 14.0,
                "alwaysLit": True,
                "dayIntensityScale": 1.0,
            })

    # 6. Open-Top Cutaway Subterranean Jade-Veined Cavern Perimeter Walls (ZERO South ceiling occlusion!)
    wall_placements = [
        # West Lang Hoan perimeter
        ("VaultWall_W1", -20.5, 22.0, 90.0, 1.15),
        ("VaultWall_W2", -20.5, 10.0, 90.0, 1.15),
        ("VaultWall_W3", -20.5, -1.5, 82.0, 1.15),
        # East Lang Hoan perimeter
        ("VaultWall_E1", 20.5, 22.0, -90.0, 1.15),
        ("VaultWall_E2", 20.5, 10.0, -90.0, 1.15),
        ("VaultWall_E3", 20.5, -1.5, -82.0, 1.15),
        # Corridor neck walls
        ("VaultWall_PassW", -11.5, -8.5, 58.0, 1.05),
        ("VaultWall_PassE", 11.5, -8.5, -58.0, 1.05),
        # Curved open-top cutaway amphitheater behind Thach That Bac Minh (far North/NW/NE)
        ("VaultWall_BM_W", -13.5, -21.0, 82.0, 1.15),
        ("VaultWall_BM_NW", -9.5, -32.2, 34.0, 1.15),
        ("VaultWall_BM_N", 0.0, -35.8, 0.0, 1.25),
        ("VaultWall_BM_NE", 9.5, -32.2, -34.0, 1.15),
        ("VaultWall_BM_E", 13.5, -21.0, -82.0, 1.15),
    ]
    for wid, wx, wz, rot_y, sc in wall_placements:
        add(wid, "vls_cavern_vault_walls", wx, 0.0, wz, rot_y, sc, 1.12, sc)

    # Secondary rocky cavern buttresses, jade ore veins, cliff vines & subterranean stone accents
    rock_accents = [
        ("Cliff_Cavern_NW", "vls_jade_cliff_wall", -15.5, -0.5, -33.5, 32.0, 0.72, 0.65, 0.72),
        ("Cliff_Cavern_NE", "vls_jade_cliff_wall", 15.5, -0.5, -33.5, -32.0, 0.72, 0.65, 0.72),
        ("CavernRock_Large_W", "dtd_cliff_wall_large", -22.5, 0.0, 29.5, 24.0, 1.0, 0.85, 1.0),
        ("CavernRock_Large_E", "dtd_cliff_wall_large", 22.5, 0.0, 29.5, -24.0, 1.0, 0.85, 1.0),
        ("CavernRock_Mid_SW", "dtd_cliff_wall_mid", -11.5, 0.0, 29.8, 10.0, 1.0, 0.78, 1.0),
        ("CavernRock_Mid_SE", "dtd_cliff_wall_mid", 11.5, 0.0, 29.8, -10.0, 1.0, 0.78, 1.0),
        ("Boulder_Cavern_1", "dtd_coastal_boulder_a", -16.2, 0.0, -2.8, 14.0, 1.15, 1.05, 1.15),
        ("Boulder_Cavern_2", "dtd_coastal_boulder_b", 16.2, 0.0, -2.8, -28.0, 1.15, 1.05, 1.15),
        ("JadeOre_Vein_W", "dtd_ore_vein_outcrop", -12.0, 0.0, -15.8, 22.0, 1.25, 1.25, 1.25),
        ("JadeOre_Vein_E", "dtd_ore_vein_outcrop", 12.0, 0.0, -15.8, -22.0, 1.25, 1.25, 1.25),
        ("CavernMoss_1", "cm_ground_pebble_moss", -7.5, 0.0, 22.2, 12.0, 1.15, 1.0, 1.15),
        ("CavernMoss_2", "dtd_moss_rock_sprite", 7.5, 0.0, 22.2, -18.0, 1.10, 1.0, 1.10),
        ("CavernVines_Arch_W", "cm_hanging_cliff_vines", -2.2, 4.8, 28.4, 0.0, 1.0, 1.15, 1.0),
        ("CavernVines_Arch_E", "cm_hanging_cliff_vines", 2.2, 4.8, 28.4, 0.0, 1.0, 1.15, 1.0),
    ]
    for rid, slot, rx, ry, rz, yaw, sx, sy, sz in rock_accents:
        add(rid, slot, rx, ry, rz, yaw, sx, sy, sz)

    return actors, lights, fx_billboards


def build_vector_obstacles(static_actors: Sequence[Dict[str, Any]]) -> List[Dict[str, Any]]:
    obs = utils.make_playable_border_obstacles(MAPPER)

    def add_rect(obs_id: str, x0: float, x1: float, z0: float, z1: float) -> None:
        obs.append(utils.make_world_poly_obs(obs_id, ((x0, z0), (x1, z0), (x1, z1), (x0, z1)), MAPPER))

    # Outer cavern perimeter walls enclosing Lang Hoan Phuc Dia & Thach That Bac Minh
    add_rect("CavernRim_West", -40.0, -18.2, -44.0, 44.0)
    add_rect("CavernRim_East", 18.2, 40.0, -44.0, 44.0)
    add_rect("CavernRim_North", -40.0, 40.0, -44.0, -33.2)
    add_rect("CavernRim_SouthW", -40.0, -3.5, 28.5, 44.0)
    add_rect("CavernRim_SouthE", 3.5, 40.0, 28.5, 44.0)
    add_rect("CavernRim_SouthEnd", -4.5, 4.5, 30.2, 44.0)

    # Corridor pinch walls separating Lang Hoan side wings from North Thach That Bac Minh
    add_rect("Corridor_Pinch_W", -20.0, -5.8, -14.2, -3.2)
    add_rect("Corridor_Pinch_E", 5.8, 20.0, -14.2, -3.2)
    # Outer circular bevel outside Thach That Bac Minh R > 10.5m
    add_rect("BacMinh_Outer_W", -20.0, -10.8, -34.0, -13.5)
    add_rect("BacMinh_Outer_E", 10.8, 20.0, -34.0, -13.5)

    # Alcove jade reflection pools (SW & SE)
    add_rect("Pool_Alcove_SW", -18.6, -11.4, 19.0, 26.0)
    add_rect("Pool_Alcove_SE", 11.4, 18.6, 19.0, 26.0)

    # Solid landmarks (NEVER block Bo Doan cushion, Bac Minh floor, central flush dais, or R <= 6.2m!)
    skip_slots = {
        "vls_bo_doan_cushion", "vls_bac_minh_rune_floor", "dtd_noi_cong_dais",
        "vls_cavern_mouth_arch", "cl_stone_archway", "vls_cavern_vault_walls",
        "vls_jade_cliff_wall", "cm_ground_pebble_moss", "dtd_moss_rock_sprite",
        "cm_hanging_cliff_vines",
    }
    for act in static_actors:
        slot = act["meshSlot"]
        if slot in skip_slots:
            continue
        cx, _, cz = act["pos"]
        if slot == "vls_jade_maiden_statue":
            add_rect(act["id"], cx - 1.65, cx + 1.65, cz - 1.55, cz + 1.55)
        elif slot == "vls_bac_minh_pillar":
            # Pillars sit at R = 7.0m; obstacle half-width 0.55m -> inner clearance 6.45m > 6.2m!
            add_rect(act["id"], cx - 0.55, cx + 0.55, cz - 0.55, cz + 0.55)
        elif slot == "vls_lang_hoan_bookshelf":
            add_rect(act["id"], cx - 0.9, cx + 0.9, cz - 2.1, cz + 2.1)
        elif slot in ("dtd_doc_sach_desk", "dtd_ky_ban_table", "dtd_cam_dai_guqin", "vls_lac_thu_altar"):
            add_rect(act["id"], cx - 1.1, cx + 1.1, cz - 1.1, cz + 1.1)
        elif slot in ("cl_brazier_low", "cl_brazier_tall", "cl_lamp_stand_a", "cm_stone_lantern_post", "vd_bagua_censer", "tl_incense_burner", "gh_sword_stele"):
            add_rect(act["id"], cx - 0.55, cx + 0.55, cz - 0.55, cz + 0.55)
        elif slot == "gh_stone_bench":
            add_rect(act["id"], cx - 1.0, cx + 1.0, cz - 0.5, cz + 0.5)
        elif slot in ("dtd_coastal_boulder_a", "dtd_coastal_boulder_b", "dtd_ore_vein_outcrop"):
            add_rect(act["id"], cx - 1.1, cx + 1.1, cz - 1.1, cz + 1.1)

    return obs


def assert_bac_minh_inner_arena_clear(hf_path: Path) -> None:
    """Strictly verify 100% of R <= 6.2m inside Thach That Bac Minh is obstacle-free walkable!"""
    hf = json.loads(hf_path.read_text(encoding="utf-8"))
    cols, rows = int(hf["cols"]), int(hf["rows"])
    min_x, max_x = float(hf["minX"]), float(hf["maxX"])
    min_z, max_z = float(hf["minZ"]), float(hf["maxZ"])
    walk = hf["walkable"]
    checked = 0
    blocked: List[Tuple[float, float]] = []
    for r in range(rows):
        wz = min_z + (r / float(rows - 1)) * (max_z - min_z)
        for c in range(cols):
            wx = min_x + (c / float(cols - 1)) * (max_x - min_x)
            if math.hypot(wx - BAC_MINH_CX, wz - BAC_MINH_CZ) <= BAC_MINH_CLEAR_R:
                checked += 1
                if walk[r * cols + c] == 0:
                    blocked.append((round(wx, 2), round(wz, 2)))
    if checked < 100 or blocked:
        raise RuntimeError(
            f"Thach That Bac Minh inner arena R<={BAC_MINH_CLEAR_R}m failed clearance: "
            f"checked={checked}, blocked={blocked[:10]}"
        )
    print(f"Verified Thach That Bac Minh inner arena R<={BAC_MINH_CLEAR_R}m: {checked}/{checked} cells 100% walkable!")


def compile_all_non_blender() -> None:
    static_actors, point_lights, fx_billboards = build_static_actors()
    all_slots = [a["meshSlot"] for a in static_actors]
    meshes_meta = utils.build_reusable_mesh_catalog(all_slots)
    if len(meshes_meta) < 25:
        raise RuntimeError(f"dong_phu_vo_luong_son requires >= 25 mesh slots, got {len(meshes_meta)}")

    scene_payload = {
        "schemaVersion": "1.0.0-ws3d-wutong-proto",
        "sourceMap": "Original/DongPhuVoLuongSon/Wave6E_84x92_CutawayCavern",
        "assetBaseDir": "assets/ws3d/original_kits/core_song_ming",
        "enableFourSeasons": False,
        "smoothGroundFilter": False,
        "pixelWaterMode": False,
        "originOffsetM": [0.0, 0.0, 0.0],
        "boundsM": {
            "minX": WORLD_MIN_X, "maxX": WORLD_MAX_X,
            "minZ": WORLD_MIN_Z, "maxZ": WORLD_MAX_Z,
            "minY": -1.5, "maxY": 16.0,
        },
        "landscape": {
            "glb": "landscape.glb",
            "albedoTexture": "textures/vls_cavern_jade_stone.png",
            "splatTexture": "splat.png",
            "earthTexture": "textures/gh_courtyard_slate.png",
            "pebbleTexture": "textures/vls_jade_cliff_albedo.png",
            "groundRepeatM": 7.0,
            "smoothGroundFilter": False,
            "enableFourSeasons": False,
            "pixelWaterMode": False,
            "heightfieldUrl": "heightfield.json",
            "preserveEmbeddedMaterials": True,
        },
        "meshes": meshes_meta,
        "staticActors": static_actors,
        "instancedBatches": [],
        "waterPlanes": [
            {"id": "Water_JadePool_SW", "center": [-15.0, WATER_Y, 22.5], "size": [7.2, 6.2], "waterY": WATER_Y},
            {"id": "Water_JadePool_SE", "center": [15.0, WATER_Y, 22.5], "size": [7.2, 6.2], "waterY": WATER_Y},
        ],
        "pointLights": point_lights,
        "fxBillboards": fx_billboards,
        "hearthZones": [
            {"wx": -8.2, "wy": 0.4, "wz": 11.8, "radiusM": 4.5},
            {"wx": 8.2, "wy": 0.4, "wz": 11.8, "radiusM": 4.5},
        ],
        "anchors": {
            "spawn": [SPAWN_WX, 0.0, SPAWN_WZ],
            "worldScalePxPerMeter": utils.PX_PER_METER,
            "playableBoundsM": {
                "minX": MAPPER.playable_min_x, "maxX": MAPPER.playable_max_x,
                "minZ": MAPPER.playable_min_z, "maxZ": MAPPER.playable_max_z,
            },
            "shrine": [BO_DOAN_WX, 0.0, BO_DOAN_WZ],
            "npcs": [],
            "portals": [
                {"targetZoneId": p["targetZoneId"], "label": p["id"], "pos": [p["wx"], 0.0, p["wz"]]}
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
    assert_bac_minh_inner_arena_clear(HEIGHTFIELD_JSON)

    px0, py0 = MAPPER.w2cx(MAPPER.playable_min_x), MAPPER.w2cy(MAPPER.playable_min_z)
    px1, py1 = MAPPER.w2cx(MAPPER.playable_max_x), MAPPER.w2cy(MAPPER.playable_max_z)
    walk_surfaces = [{
        "id": "dong_phu_walkable_surface",
        "points": [
            {"x": round(px0, 2), "y": round(py0, 2)},
            {"x": round(px1, 2), "y": round(py0, 2)},
            {"x": round(px1, 2), "y": round(py1, 2)},
            {"x": round(px0, 2), "y": round(py1, 2)},
        ],
        "provenance": "walkSurface",
    }]
    bundle = utils.compile_mcs_bundle(BUNDLE_JSON, ZONE_ID, MAPPER, walk_surfaces, obstacles, "2026.12.ws3d-wave6e.dong_phu")
    utils.audit_heightfield_bundle_parity(HEIGHTFIELD_JSON, BUNDLE_JSON, MAPPER)

    targets = [
        ("portal_south", 0.0, 27.0),
        ("bo_doan_kn07c", BO_DOAN_WX, BO_DOAN_WZ),
        ("kn08b_sanctuary", -7.5, 11.0),
        ("passage_mid", 0.0, -9.2),
        ("bac_minh_center", BAC_MINH_CX, BAC_MINH_CZ),
        ("bac_minh_n", 0.0, BAC_MINH_CZ - 5.5),
        ("bac_minh_s", 0.0, BAC_MINH_CZ + 5.5),
        ("bac_minh_w", -5.5, BAC_MINH_CZ),
        ("bac_minh_e", 5.5, BAC_MINH_CZ),
    ]
    astar = utils.verify_bundle_astar_routes(bundle, MAPPER, targets)

    half_w, half_d = WORLD_W * 0.5, WORLD_D * 0.5
    s3d_elev = [
        {"id": "cavern_floor", "minX": 0, "maxX": WORLD_W, "minZ": 0, "maxZ": WORLD_D, "elevationM": 0.0, "surface": "flagstone", "walkable": True},
    ]
    s3d_patches = [
        {"id": "lang_hoan_sanctuary", "minX": round(-18.0 + half_w, 2), "maxX": round(18.0 + half_w, 2), "minZ": round(-2.0 + half_d, 2), "maxZ": round(28.0 + half_d, 2), "surface": "flagstone"},
        {"id": "bac_minh_chamber", "minX": round(-9.0 + half_w, 2), "maxX": round(9.0 + half_w, 2), "minZ": round(-32.0 + half_d, 2), "maxZ": round(-14.0 + half_d, 2), "surface": "flagstone"},
    ]
    biome = {
        "climate": "subterranean_jade_cavern",
        "weatherDefault": "clear",
        "windStrength": 0.04,
        "windAngleRad": 0.0,
        "dayNightBias": "twilight",
        "skyTintDay": "#16282c",
        "skyTintDusk": "#122026",
        "skyTintNight": "#0a141a",
        "waterKind": "lake",
        "waterTintShallow": "#60e2d2",
        "waterTintDeep": "#0c3c44",
        "wildlife": [{"kind": "fireflies", "count": 8}],
    }
    utils.write_scene3d_json(
        SCENE3D_JSON, ZONE_ID, ZONE_ID, "wudang_peak", WORLD_W, WORLD_D,
        biome, s3d_elev, s3d_patches, [], static_actors, meshes_meta,
        [{"wx": round(0.0 + half_w, 2), "wy": 2.0, "wz": round(3.0 + half_d, 2), "widthM": 5.5, "heightM": 16.0, "rotY": 0.05, "tiltZ": -0.14}],
        [],
        point_lights,
    )

    portals_ts = [
        {
            "id": p["id"],
            "zoneId": ZONE_ID,
            "x": MAPPER.w2core(p["wx"], p["wz"])[0],
            "y": MAPPER.w2core(p["wx"], p["wz"])[1],
            "radius": p["radius"],
            "label": p["label"],
            "targetZoneId": p["targetZoneId"],
            "targetSpawn": p["targetSpawn"],
            "arrowDirection": p["arrowDirection"],
            "portalVisualStyle": p["portalVisualStyle"],
        }
        for p in PORTALS_WORLD
    ]

    utils.write_zone_manifest_ts(
        MANIFEST_TS,
        f"Static Dong Phu Vo Luong Son manifest ({int(WORLD_W)}x{int(WORLD_D)}m -> {ZONE_W_PX}x{ZONE_H_PX}px) derived from compiled WS 3D bundle.",
        f"{ZONE_ID}.bundle.json",
        "DONG_PHU_VO_LUONG_SON_ZONE_ID",
        ZONE_ID,
        "adaptedDongPhuVoLuongSonBundle",
        "DONG_PHU_VO_LUONG_SON_ZONE_DEF",
        "DONG_PHU_VO_LUONG_SON_ZONE_GROUND_MANIFEST",
        "Dong Phu Vo Luong Son",
        "Lang Hoan Phuc Dia - Thach That Bac Minh",
        "Subterranean cutaway jade cavern housing Lang Hoan Phuc Dia scroll library, the luminous Jade Maiden statue and crimson Bo Doan cushion, and the North Thach That Bac Minh 64-Hexagram chamber.",
        False,
        3,
        (205, 420),
        "wilderness",
        portals_ts,
        [],
        [],
        default_unlocked=False,
        unlock_story_flag="unlocked_vo_luong_son",
    )
    print(
        f"dong_phu_vo_luong_son OK: meshes={len(meshes_meta)}, actors={len(static_actors)}, "
        f"hf={hf_stats}, astar={astar}, bo_doan={BO_DOAN_CORE_PX}, bac_minh={BAC_MINH_CENTER_PX}, "
        f"kn08b={KN08B_SANCTUARY_PX}, kn08c={KN08C_CHAMBER_PX}"
    )


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    if "--blender-only" in argv:
        build_landscape_glb_in_blender()
    elif "--skip-blender" in argv:
        compile_all_non_blender()
    else:
        utils.run_blender_script(Path(__file__), ("--blender-only",))
        compile_all_non_blender()
