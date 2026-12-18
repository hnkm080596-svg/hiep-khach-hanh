#!/usr/bin/env python3
"""
Canonical 1:1 Spatial Layout Spec for `sect_vo_dang` (118 x 98 m).
Includes smooth Inverted-L ascending staircase -> Vong Van pavilion (+3.0m)
-> Upper Cliff Plateau (+4.8m) To Su Dien, plus East Chan Vo Kiem Dai (+46, +6).
"""

from __future__ import annotations

import math
import random
from typing import Any, Dict, List, Sequence, Tuple

from sect_zone_build_utils import (
    MESH_DIR,
    ZoneCoordMapper,
    make_playable_border_obstacles,
    make_world_poly_obs,
    obb_corners,
    read_glb_bbox,
    read_glb_world_bbox,
    rot_y_deg_to_quat,
)

ZONE_ID = "sect_vo_dang"
SLUG = "vo_dang"

WORLD_MIN_X = -59.0
WORLD_MAX_X = 59.0
WORLD_MIN_Z = -49.0
WORLD_MAX_Z = 49.0
WORLD_W = 118.0
WORLD_D = 98.0
ZONE_W_PX = 5428
ZONE_H_PX = 2795

SPAWN_WX = 0.0
SPAWN_WZ = 34.0
SAFE_SPAWN_PX = (2714, 2367)

MAPPER = ZoneCoordMapper(
    world_min_x=WORLD_MIN_X,
    world_max_x=WORLD_MAX_X,
    world_min_z=WORLD_MIN_Z,
    world_max_z=WORLD_MAX_Z,
    playable_min_x=-57.0,
    playable_max_x=57.0,
    playable_min_z=-46.5,
    playable_max_z=46.5,
    zone_w_px=ZONE_W_PX,
    zone_h_px=ZONE_H_PX,
    spawn_wx=SPAWN_WX,
    spawn_wz=SPAWN_WZ,
    safe_spawn_x=SAFE_SPAWN_PX[0],
    safe_spawn_y=SAFE_SPAWN_PX[1],
)
MAPPER.validate_margin()

WALL_X_W = -33.5
WALL_X_E = 33.5
WALL_Z_N = -12.0
WALL_Z_S = 38.0

PORTALS_WORLD = [
    {
        "id": "portal_vo_dang_to_foot",
        "wx": 0.0,
        "wz": 41.0,
        "radius": 96,
        "label": "portals.vo_dang_to_foot",
        "targetZoneId": "foot_vo_dang",
        "targetSpawn": {"x": 1564, "y": 214},  # (0, -21.5) on foot_vo_dang +3.0m summit landing
        "arrowDirection": "south",
        "portalVisualStyle": "pathway",
    }
]

NPCS_WORLD = [
    {
        "npcId": "npc_vo_dang_truong_mon",
        "nameKey": "npc.vo_dang_truong_mon.name",
        "role": "sect_envoy",
        "wx": 0.0,
        "wz": 2.0,
        "wy": 0.0,
        "interactRadiusPx": 110,
        "sectId": "vo_dang",
        "dialogKey": "npc.vo_dang_truong_mon.dialog",
    },
    {
        "npcId": "npc_vo_dang_truong_tam_phong",
        "nameKey": "npc.vo_dang_truong_tam_phong.name",
        "role": "sect_elder",
        "wx": 17.0,
        "wz": -32.0,
        "wy": 4.8,
        "interactRadiusPx": 110,
        "sectId": "vo_dang",
        "requiredSectId": "vo_dang",
        "dialogKey": "npc.vo_dang_truong_tam_phong.dialog",
    },
    {
        "npcId": "npc_vo_dang_du_lien_chau",
        "nameKey": "npc.vo_dang_du_lien_chau.name",
        "role": "sect_elder",
        "wx": 39.0,
        "wz": 11.0,
        "wy": 0.0,
        "interactRadiusPx": 110,
        "sectId": "vo_dang",
        "requiredSectId": "vo_dang",
        "dialogKey": "npc.vo_dang_du_lien_chau.dialog",
    },
    {
        "npcId": "npc_vo_dang_truong_tung_khe",
        "nameKey": "npc.vo_dang_truong_tung_khe.name",
        "role": "sect_elder",
        "wx": -15.0,
        "wz": 24.0,
        "wy": 0.0,
        "interactRadiusPx": 110,
        "sectId": "vo_dang",
        "dialogKey": "npc.vo_dang_truong_tung_khe.dialog",
    },
]

GATHER_NODES = [
    {"id": "node_vo_dang_cloud_herb_unlimited", "element": "earth", "pos": [-28.0, 0.0, 5.8]}
]

ARENA_CENTER_WORLD = (46.0, 6.0)
ARENA_CENTER_PX = MAPPER.w2core(*ARENA_CENTER_WORLD)


# ==============================================================================
# DISJOINT ELEVATION ZONES (ZERO DUPLICATE QUADS, 3D STEPPED INVERTED-L STAIRS)
# ==============================================================================
def stair_leg1_height(wz: float) -> float:
    """3 flights x 3.5m (+1.0m each) separated by 4.0m flat landings; Y=0 at Z=-12..-13."""
    if wz >= -13.0:
        return 0.0
    if wz >= -16.5:
        return 1.0 * (-13.0 - wz) / 3.5
    if wz >= -20.5:
        return 1.0
    if wz >= -24.0:
        return 1.0 + 1.0 * (-20.5 - wz) / 3.5
    if wz >= -28.0:
        return 2.0
    if wz >= -31.5:
        return 2.0 + 1.0 * (-28.0 - wz) / 3.5
    return 3.0


def stair_leg2_height(wx: float) -> float:
    """2 flights x 3.0m (+0.9m each) with 4.0m mid landing Y=3.9m; reaches Y=4.8m at X=+1.5..+5.5."""
    if wx <= -8.5:
        return 3.0
    if wx <= -5.5:
        return 3.0 + 0.9 * (wx - (-8.5)) / 3.0
    if wx <= -1.5:
        return 3.9
    if wx <= 1.5:
        return 3.9 + 0.9 * (wx - (-1.5)) / 3.0
    return 4.8


def stair_leg1_step_top_y(wz: float) -> float:
    """Stepped masonry retaining cheek top height matching 3x6 steps on Leg 1."""
    if wz >= -13.0:
        return 0.0
    for z_s, y_s in ((-13.0, 0.0), (-20.5, 1.0), (-28.0, 2.0)):
        if z_s - 3.5 <= wz < z_s:
            idx = min(5, max(0, int((z_s - wz) / (3.5 / 6.0))))
            return y_s + (idx + 1) * (1.0 / 6.0)
    return 1.0 if -20.5 <= wz < -16.5 else (2.0 if -28.0 <= wz < -24.0 else 3.0)


def stair_leg2_step_top_y(wx: float) -> float:
    """Stepped masonry retaining cheek top height matching 2x5 steps on Leg 2."""
    if wx <= -8.5:
        return 3.0
    for x_s, y_s in ((-8.5, 3.0), (-1.5, 3.9)):
        if x_s < wx <= x_s + 3.0:
            idx = min(4, max(0, int((wx - x_s) / (3.0 / 5.0))))
            return y_s + (idx + 1) * (0.9 / 5.0)
    return 3.9 if -5.5 < wx <= -1.5 else 4.8


def classify_region(wx: float, wz: float) -> str:
    # 1. Inverted-L first leg starting right at North gate (Z=-12.0): [-15.9..-11.1] x [-31.5..-12.0]
    if -15.9 <= wx <= -11.1 and -31.5 <= wz < -12.0:
        return "stair_leg1"
    # 2. L-bend landing [-15.9..-10.5] x [-36.5..-31.5] + Vong Van terrace [-24..-15.9] x [-38..-30] (Y = +3.0)
    if (-15.9 <= wx <= -10.5 and -36.5 <= wz < -31.5) or (-24.0 <= wx < -15.9 and -38.0 <= wz <= -30.0):
        return "terrace_vong_van"
    # 3. Inverted-L second leg: [-10.5..+5.5] x [-36.5..-31.5] (Y +3.0 -> +4.8)
    if -10.5 < wx < 5.5 and -36.5 <= wz <= -31.5:
        return "stair_leg2"
    # 4. Upper cliff plateau: [+5.5..+28.0] x [-44.5..-24.0] (Y = +4.8)
    if 5.5 <= wx <= 28.0 and -44.5 <= wz <= -24.0:
        return "plateau_upper"
    return "ground"


def height_for_region(reg: str, wx: float, wz: float) -> float:
    if reg == "stair_leg1":
        return stair_leg1_height(max(-31.5, min(-12.0, wz)))
    if reg == "terrace_vong_van":
        return 3.00
    if reg == "stair_leg2":
        return stair_leg2_height(max(-10.5, min(5.5, wx)))
    if reg == "plateau_upper":
        return 4.80
    return 0.0


def sample_landscape_mesh_y(wx: float, wz: float) -> float:
    """Landscape GLB ground height (stays 0.0 under vd_kiem_dai_platform to avoid Z-fighting)."""
    return height_for_region(classify_region(wx, wz), wx, wz)


def sample_height(wx: float, wz: float) -> float:
    """Runtime heightfield Y including smooth walk onto East Chan Vo Kiem Dai (+0.352m)."""
    y = sample_landscape_mesh_y(wx, wz)
    if y > 0.0:
        return y
    # Chan Vo Kiem Dai octagonal dais at (+46, +6)
    dx = wx - 46.0
    dz = wz - 6.0
    if abs(dx) <= 6.93 and abs(dz) <= 6.93 and (abs(dx) + abs(dz)) <= 9.80:
        return 0.352
    # West stair ramp (+38.35..+39.07, Z +4..+8)
    if 38.35 <= wx <= 39.07 and 4.0 <= wz <= 8.0:
        return 0.352 * (wx - 38.35) / 0.72
    # South stair ramp (X +44..+48, Z +12.93..+13.65)
    if 44.0 <= wx <= 48.0 and 12.93 <= wz <= 13.65:
        return 0.352 * (13.65 - wz) / 0.72
    return 0.0


def is_flagstone_surface(wx: float, wz: float) -> bool:
    reg = classify_region(wx, wz)
    if reg != "ground":
        return True
    # Inner sanctuary courtyard
    if -33.5 <= wx <= 33.5 and -12.0 <= wz <= 38.0:
        return True
    # South Nam Nham gate approach
    if -6.5 <= wx <= 6.5 and 38.0 <= wz <= 44.0:
        return True
    # East corridor -> Chan Vo Kiem Dai courtyard (+33.5..+55.0 x -2..+15)
    if 33.5 <= wx <= 55.0 and -2.5 <= wz <= 15.0:
        return True
    return False


def build_wall_actors() -> List[Dict[str, Any]]:
    actors: List[Dict[str, Any]] = []

    def add(aid: str, slot: str, wx: float, wy: float, wz: float, rot: float = 0.0, sx: float = 1.0) -> None:
        actors.append({
            "id": aid,
            "meshSlot": slot,
            "pos": [round(wx, 3), round(wy, 3), round(wz, 3)],
            "quat": rot_y_deg_to_quat(rot),
            "scale": [round(sx, 4), 1.0, 1.0],
        })

    # 4 Main Outer Corners + 2 Stair Passage Flanking Piers (at X=-16.5 and X=-10.5)
    for cid, cx, cz in (
        ("Corner_NW", WALL_X_W, WALL_Z_N),
        ("Corner_NE", WALL_X_E, WALL_Z_N),
        ("Corner_SW", WALL_X_W, WALL_Z_S),
        ("Corner_SE", WALL_X_E, WALL_Z_S),
    ):
        add(cid, "vd_dao_corner_pillar", cx, 0.0, cz, 0.0)
    add("Pier_StairPassage_W", "vd_dao_corner_pillar", -16.5, 0.0, WALL_Z_N, 0.0)
    add("Pier_StairPassage_E", "vd_dao_corner_pillar", -10.5, 0.0, WALL_Z_N, 0.0)

    # South Wall (Z = +38.0): Nam Nham gate at 0 ([-5..+5]), W [-33..-5]=28m, E [+5..+33]=28m
    add("Gate_NamNham", "vd_nam_nham_gate", 0.0, 0.0, WALL_Z_S, 0.0)
    for i, (slot, wx) in enumerate((
        ("vd_dao_wall_seg", -29.0),
        ("vd_dao_wall_seg", -21.0),
        ("vd_dao_wall_seg", -13.0),
        ("vd_dao_wall_short", -7.0),
        ("vd_dao_wall_short", 7.0),
        ("vd_dao_wall_seg", 13.0),
        ("vd_dao_wall_seg", 21.0),
        ("vd_dao_wall_seg", 29.0),
    )):
        add(f"Wall_S_{i}", slot, wx, 0.0, WALL_Z_S, 0.0)

    # North Wall (Z = -12.0): Left [-33..-17]=16m, Open stair [-16..-11], Right [-10..+33]=43m
    for i, (slot, wx, sx) in enumerate((
        ("vd_dao_wall_seg", -29.0, 1.0),
        ("vd_dao_wall_seg", -21.0, 1.0),
        ("vd_dao_wall_seg", -5.7, 1.075),
        ("vd_dao_wall_seg", 2.9, 1.075),
        ("vd_dao_wall_seg", 11.5, 1.075),
        ("vd_dao_wall_seg", 20.1, 1.075),
        ("vd_dao_wall_seg", 28.7, 1.075),
    )):
        add(f"Wall_N_{i}", slot, wx, 0.0, WALL_Z_N, 0.0, sx)

    # West Wall (X = -33.5, rot=90): Z [-11.5..+37.5] = 49.0m
    for i, (slot, wz, sx) in enumerate((
        ("vd_dao_wall_seg", -7.5, 1.0),
        ("vd_dao_wall_seg", 0.5, 1.0),
        ("vd_dao_wall_seg", 8.5, 1.0),
        ("vd_dao_wall_seg", 16.5, 1.0),
        ("vd_dao_wall_seg", 24.5, 1.0),
        ("vd_dao_wall_short", 30.5, 1.0),
        ("vd_dao_wall_short", 35.0, 1.25),
    )):
        add(f"Wall_W_{i}", slot, WALL_X_W, 0.0, wz, 90.0, sx)

    # East Wall (X = +33.5, rot=-90): Gate Arch at (+33.5, +6.0) [Z +3..+9]
    add("Gate_EastKiemDai", "vd_dao_gate_arch", WALL_X_E, 0.0, 6.0, -90.0)
    for i, (slot, wz, sx) in enumerate((
        ("vd_dao_wall_seg", -7.5, 1.0),
        ("vd_dao_wall_seg", -0.25, 0.8125),
        ("vd_dao_wall_seg", 13.0, 1.0),
        ("vd_dao_wall_seg", 21.0, 1.0),
        ("vd_dao_wall_seg", 29.0, 1.0),
        ("vd_dao_wall_short", 35.25, 1.125),
    )):
        add(f"Wall_E_{i}", slot, WALL_X_E, 0.0, wz, -90.0, sx)

    return actors


def verify_wall_continuity(wall_actors: Sequence[Dict[str, Any]]) -> None:
    span_len = {
        "vd_dao_wall_seg": 8.0,
        "vd_dao_wall_short": 4.0,
        "vd_nam_nham_gate": 10.0,
        "vd_dao_gate_arch": 6.0,
    }

    def check_line(target_val: float, axis: str, segments: Sequence[Tuple[float, float]]) -> None:
        intervals: List[Tuple[float, float]] = []
        for a in wall_actors:
            slot = a["meshSlot"]
            if slot not in span_len:
                continue
            wx, wz = float(a["pos"][0]), float(a["pos"][2])
            if abs((wz if axis == "x" else wx) - target_val) > 1e-3:
                continue
            c = wx if axis == "x" else wz
            half = 0.5 * span_len[slot] * float(a["scale"][0])
            intervals.append((c - half, c + half))
        intervals.sort()
        covered = intervals[:]
        for seg_start, seg_end in segments:
            cur = seg_start
            for s0, s1 in [x for x in covered if x[1] > seg_start - 1e-3 and x[0] < seg_end + 1e-3]:
                if abs(s0 - cur) > 1e-3:
                    raise RuntimeError(f"Wall gap on {axis}@{target_val}: expected {cur:.3f}, got {s0:.3f}")
                cur = s1
            if abs(cur - seg_end) > 1e-3:
                raise RuntimeError(f"Wall end gap on {axis}@{target_val}: expected {seg_end:.3f}, got {cur:.3f}")

    check_line(WALL_Z_S, "x", [(WALL_X_W + 0.5, WALL_X_E - 0.5)])
    check_line(WALL_Z_N, "x", [(WALL_X_W + 0.5, -17.0), (-10.0, WALL_X_E - 0.5)])
    check_line(WALL_X_W, "z", [(WALL_Z_N + 0.5, WALL_Z_S - 0.5)])
    check_line(WALL_X_E, "z", [(WALL_Z_N + 0.5, WALL_Z_S - 0.5)])


def build_static_actors() -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    actors = build_wall_actors()
    verify_wall_continuity(actors)

    def add(aid: str, slot: str, wx: float, wy: float, wz: float, rot: float = 0.0, sx: float = 1.0, sy: float = 1.0, sz: float = 1.0) -> None:
        actors.append({
            "id": aid,
            "meshSlot": slot,
            "pos": [round(wx, 3), round(wy, 3), round(wz, 3)],
            "quat": rot_y_deg_to_quat(rot),
            "scale": [round(sx, 3), round(sy, 3), round(sz, 3)],
        })

    # Inner Sanctuary Buildings
    add("Hall_ChanVoDien", "vd_chan_vo_dien", 0.0, 0.0, -4.0, 0.0)
    add("Pavilion_DaoTangCac", "vd_dao_tang_cac", 21.5, 0.0, -4.0, 0.0)
    add("Hall_DuocLuDanPhong", "vd_duoc_lu_hall", -24.5, 0.0, -2.5, 0.0)
    add("Hall_HiepNghiaDuong", "vd_hiep_nghia_duong", -19.5, 0.0, 29.0, 0.0)
    add("Wing_SonPhong_W", "vd_son_phong_wing", -27.0, 0.0, 16.5, 90.0)
    add("Wing_SonPhong_E", "vd_son_phong_wing", 27.0, 0.0, 16.5, -90.0)

    # Central Taiji Courtyard (0.004m clearance above 0.000m flat stone -> 0 Z-fighting!)
    add("Inlay_TaijiCourtyard", "vd_taiji_courtyard_decal", 0.0, 0.004, 17.0, 0.0)
    add("Censer_Courtyard_Bagua", "vd_bagua_censer", 0.0, 0.0, 6.5, 0.0)

    # Alchemy & Herb Garden West of Courtyard (doorway [-26.1..-22.9] & (-21.5,5.5) clear)
    add("Furnace_DuocLu_LoDan", "dtd_y_thuat_lo_dan", -20.6, 0.0, 2.4, 0.0)
    add("HerbBed_VD_1", "cm_herb_plot_bed", -28.4, 0.0, 2.4, 0.0)
    add("HerbBed_VD_2", "cm_herb_plot_bed", -24.5, 0.0, 5.6, 0.0)
    add("HerbBed_VD_3", "cm_herb_plot_bed", -28.4, 0.0, 7.6, 0.0)
    add("HerbTray_DuocLu", "cm_apothecary_herb_tray", -28.4, 0.0, 4.8, 10.0)
    add("HerbJars_DuocLu", "cm_wine_jars_and_herb_racks", -30.6, 0.0, 1.2, 90.0)

    # East Chan Vo Kiem Dai Open Arena
    add("Platform_ChanVoKiemDai", "vd_kiem_dai_platform", 46.0, 0.0, 6.0, 0.0)
    add("WeaponRack_KiemDai", "dtd_weapon_rack", 36.2, 0.0, 12.2, 45.0)

    # Vong Van Tra Dinh (+3.0m Overlook) & Upper Plateau To Su Dien (+4.8m Summit)
    add("Pavilion_VongVanTraDinh", "vd_vong_van_pavilion", -20.0, 3.0, -34.0, 0.0)
    add("Hall_ToSuDien", "vd_to_su_dien", 17.0, 4.8, -38.5, 0.0)
    add("Censer_ToSu_Bagua", "vd_bagua_censer", 17.0, 4.8, -28.0, 0.0)
    add("Guqin_VongVan_Deck", "dtd_cam_dai_guqin", -13.2, 3.0, -35.0, 0.0)
    add("GoTable_UpperPlateau", "cm_stone_go_table_and_meditation", 9.5, 4.8, -28.0, 0.0)
    add("BookDesk_DaoTang", "dtd_doc_sach_desk", 25.4, 0.0, 1.5, 0.0)
    add("NoiCongDais_CourtW", "dtd_noi_cong_dais", -12.0, 0.0, 16.5, 0.0)
    add("StoneBench_CourtW", "gh_stone_bench", -12.0, 0.0, 22.0, 90.0)
    add("StoneBench_CourtE", "gh_stone_bench", 12.0, 0.0, 22.0, -90.0)

    # Marble Balustrades framing Vong Van Overlook (+3.0m) & Upper Plateau (+4.8m)
    balustrades = [
        ("Bal_VV_N", -20.0, 3.0, -37.8, 0.0, 1.9),
        ("Bal_VV_S", -20.0, 3.0, -30.2, 0.0, 1.9),
        ("Bal_VV_W", -23.8, 3.0, -34.0, 90.0, 1.9),
        ("Bal_Bend_N", -13.2, 3.0, -36.3, 0.0, 1.35),
        # Upper Plateau South Rim [5.5..27.9] at Z=-24.25 (5 x 4.48m seamless spans)
        ("Bal_Top_S0", 7.85, 4.8, -24.25, 0.0, 1.065),
        ("Bal_Top_S1", 12.22, 4.8, -24.25, 0.0, 1.12),
        ("Bal_Top_S2", 16.70, 4.8, -24.25, 0.0, 1.12),
        ("Bal_Top_S3", 21.18, 4.8, -24.25, 0.0, 1.12),
        ("Bal_Top_S4", 25.66, 4.8, -24.25, 0.0, 1.12),
        # Upper Plateau East Rim X=+27.75 [-44.4..-24.25] (5 x 4.03m seamless spans)
        ("Bal_Top_E0", 27.75, 4.8, -26.265, 90.0, 1.0075),
        ("Bal_Top_E1", 27.75, 4.8, -30.295, 90.0, 1.0075),
        ("Bal_Top_E2", 27.75, 4.8, -34.325, 90.0, 1.0075),
        ("Bal_Top_E3", 27.75, 4.8, -38.355, 90.0, 1.0075),
        ("Bal_Top_E4", 27.75, 4.8, -42.385, 90.0, 1.0075),
        # Upper Plateau North Wings flanking Hall_ToSuDien at Z=-44.25: X=[5.50..11.46] & [22.54..27.90]
        ("Bal_Top_N0", 7.00, 4.8, -44.25, 0.0, 0.75),
        ("Bal_Top_N1", 9.98, 4.8, -44.25, 0.0, 0.74),
        ("Bal_Top_N2", 23.88, 4.8, -44.25, 0.0, 0.67),
        ("Bal_Top_N3", 26.56, 4.8, -44.25, 0.0, 0.67),
        ("Bal_Top_Corner_NW", 5.74, 4.8, -44.25, 0.0, 0.14),
        ("Bal_Top_Corner_NE", 27.75, 4.8, -44.25, 0.0, 0.14),
    ]
    for bid, bx, by, bz, brot, bsx in balustrades:
        add(bid, "vd_marble_balustrade", bx, by, bz, brot, bsx, 1.0, 1.0)

    # Stepped White Marble Stair Balustrades & Landing Balconies (4cm clear inside cliff walls)
    leg1_stair_bals = [
        ("StairBal_L1_F1_W", -15.65, 0.0, -14.75),
        ("StairBal_L1_F1_E", -11.35, 0.0, -14.75),
        ("StairBal_L1_F2_W", -15.65, 1.0, -22.25),
        ("StairBal_L1_F2_E", -11.35, 1.0, -22.25),
        ("StairBal_L1_F3_W", -15.65, 2.0, -29.75),
        ("StairBal_L1_F3_E", -11.35, 2.0, -29.75),
    ]
    for bid, bx, by, bz in leg1_stair_bals:
        add(bid, "vd_stair_balustrade", bx, by, bz, 90.0, 1.0, 1.0, 1.0)

    for bid, bx, by, bz, bsx in (
        ("FlatBal_L1_Land1_W", -15.65, 1.0, -18.50, 1.00),
        ("FlatBal_L1_Land1_E", -11.35, 1.0, -18.50, 1.00),
        ("FlatBal_L1_Land2_W", -15.65, 2.0, -26.00, 1.00),
        ("FlatBal_L1_Land2_E", -11.35, 2.0, -26.00, 1.00),
    ):
        add(bid, "vd_marble_balustrade", bx, by, bz, 90.0, bsx, 1.0, 1.0)

    # Leg 2 South Parapet (Z=-31.75, 4cm inside -31.50 wall) & North Parapet (Z=-36.25, 4cm inside -36.50 wall)
    sx_l2 = round(3.0 / 3.5, 4)
    for bid, bx, by, bz in (
        ("StairBal_L2_F2A_S", -7.0, 3.0, -31.75),
        ("StairBal_L2_F2A_N", -7.0, 3.0, -36.25),
        ("StairBal_L2_F2B_S", 0.0, 3.9, -31.75),
        ("StairBal_L2_F2B_N", 0.0, 3.9, -36.25),
    ):
        add(bid, "vd_stair_balustrade_5", bx, by, bz, 0.0, sx_l2, 0.9, 1.0)

    for bid, bx, by, bz, bsx in (
        ("FlatBal_L2_Apron_S", -9.50, 3.0, -31.75, 0.50),
        ("FlatBal_L2_Apron_N", -9.50, 3.0, -36.25, 0.50),
        ("FlatBal_L2_Mid_S", -3.50, 3.9, -31.75, 1.00),
        ("FlatBal_L2_Mid_N", -3.50, 3.9, -36.25, 1.00),
        ("FlatBal_L2_Top_S", 3.50, 4.8, -31.75, 1.00),
        ("FlatBal_L2_Top_N", 3.50, 4.8, -36.25, 1.00),
    ):
        add(bid, "vd_marble_balustrade", bx, by, bz, 0.0, bsx, 0.92, 1.0)

    # Close West cliff dropoff edges of Upper Plateau (X=+5.74, SW=[-31.50..-24.15] & NW=[-44.50..-36.50])
    add("Bal_Top_W0", "vd_marble_balustrade", 5.74, 4.8, -29.825, 90.0, 0.8375, 1.0, 1.0)
    add("Bal_Top_W1", "vd_marble_balustrade", 5.74, 4.8, -26.15, 90.0, 1.00, 1.0, 1.0)
    add("Bal_Top_W2", "vd_marble_balustrade", 5.74, 4.8, -38.50, 90.0, 1.00, 1.0, 1.0)
    add("Bal_Top_W3", "vd_marble_balustrade", 5.74, 4.8, -42.50, 90.0, 1.00, 1.0, 1.0)

    # Lanterns along Courtyard, Stair Landings, Plateau & Kiem Dai
    lanterns = [
        ("Lantern_NamNham_W", -5.2, 0.0, 41.2),
        ("Lantern_NamNham_E", 5.2, 0.0, 41.2),
        ("Lantern_Taiji_NW", -6.0, 0.0, 11.5),
        ("Lantern_Taiji_NE", 6.0, 0.0, 11.5),
        ("Lantern_Taiji_SW", -6.0, 0.0, 22.5),
        ("Lantern_Taiji_SE", 6.0, 0.0, 22.5),
        ("Lantern_StairEntry_W", -16.2, 0.0, -10.8),
        ("Lantern_StairEntry_E", -10.8, 0.0, -10.8),
        ("Lantern_Leg1_L1_W", -15.18, 1.0, -18.5),
        ("Lantern_Leg1_L1_E", -11.82, 1.0, -18.5),
        ("Lantern_Leg1_L2_W", -15.18, 2.0, -26.0),
        ("Lantern_Leg1_L2_E", -11.82, 2.0, -26.0),
        ("Lantern_VongVan_Bend", -10.8, 3.0, -32.35),
        ("Lantern_Leg2_Mid_S", -3.5, 3.9, -32.22),
        ("Lantern_Leg2_Mid_N", -3.5, 3.9, -35.78),
        ("Lantern_ToSu_W", 10.5, 4.8, -34.0),
        ("Lantern_ToSu_E", 23.5, 4.8, -34.0),
        ("Lantern_KiemDai_Approach", 36.2, 0.0, 3.6),
    ]
    for lid, lx, ly, lz in lanterns:
        lrot = 90.0 if lid.startswith(("Lantern_Leg1_L1_", "Lantern_Leg1_L2_")) else 0.0
        add(lid, "cm_stone_lantern_post", lx, ly, lz, lrot)

    # Tiered Wandering-Sword Cliff Rockery inside Stair Nook ([-10.5..+5.0] x [-31.0..-12.8]), flanks & outer rim
    cliffs = [
        ("Cliff_Summit_N0", "dtd_cliff_wall_mid", 10.2, 0.0, -47.2, 3.0, 1.05, 1.05, 0.72),
        ("Cliff_Summit_N1", "dtd_cliff_wall_mid", 22.6, 0.0, -47.2, -3.0, 1.05, 1.05, 0.72),
        ("Cliff_Summit_E", "dtd_cliff_ledge_low", 31.0, 0.0, -34.0, -86.0, 1.12, 1.18, 1.12),
        ("Cliff_VongVan_W", "dtd_cliff_ledge_low", -26.5, 0.0, -34.5, 85.0, 1.10, 1.15, 1.10),
        ("Cliff_KiemDai_NE", "dtd_coastal_boulder_a", 55.2, 0.0, -12.0, -78.0, 1.05, 1.12, 1.05),
        ("Cliff_KiemDai_SE", "dtd_coastal_boulder_b", 55.2, 0.0, 22.0, -95.0, 1.05, 1.12, 1.05),
        ("Boulder_KiemDai_E", "dtd_coastal_boulder_a", 56.2, 0.0, 6.0, 12.0, 0.85, 0.85, 0.85),
        # Inside 324 m2 Stair Nook & South Upper Retaining Cliff Base (compact dark mossy boulders & ledges)
        ("Nook_Cliff_NE", "dtd_cliff_ledge_low", 1.2, 0.0, -26.4, -16.0, 0.72, 0.80, 0.72),
        ("Nook_Ledge_NW", "dtd_cliff_ledge_low", -7.8, 0.0, -27.4, 24.0, 0.68, 0.76, 0.68),
        ("Nook_Boulder_Center", "dtd_coastal_boulder_a", -2.8, 0.0, -22.2, -14.0, 0.62, 0.72, 0.62),
        ("Nook_Ledge_E", "dtd_cliff_ledge_low", 1.8, 0.0, -21.2, -28.0, 0.72, 0.76, 0.72),
        ("Nook_Boulder_SW", "dtd_coastal_boulder_a", -8.0, 0.0, -16.2, 18.0, 0.64, 0.70, 0.64),
        ("Nook_Boulder_Mid", "dtd_coastal_boulder_b", -1.6, 0.0, -17.4, -22.0, 0.64, 0.70, 0.64),
        ("Nook_Boulder_NBase", "dtd_coastal_boulder_b", -3.6, 0.0, -30.1, 8.0, 0.62, 0.76, 0.62),
        ("Nook_Boulder_EBase", "dtd_coastal_boulder_b", 4.35, 0.0, -26.5, 76.0, 0.44, 0.56, 0.44),
        ("Nook_Boulder_WBase", "dtd_coastal_boulder_b", -10.0, 0.0, -24.2, 86.0, 0.46, 0.58, 0.46),
        # Stair flanks West of Leg 1 & North of East Courtyard + Outer perimeter cliffs
        ("NookW_Cliff_0", "dtd_coastal_boulder_a", -19.5, 0.0, -24.5, 18.0, 0.92, 0.96, 0.92),
        ("NookW_Ledge_0", "dtd_cliff_ledge_low", -25.8, 0.0, -18.2, 12.0, 0.92, 0.92, 0.92),
        ("Cliff_NorthCourt_E", "dtd_coastal_boulder_b", 10.2, 0.0, -17.6, 12.0, 0.88, 0.94, 0.88),
        ("Ledge_NorthCourt_E", "dtd_cliff_ledge_low", 21.4, 0.0, -18.0, -14.0, 0.88, 0.90, 0.88),
        ("UpperBase_Boulder_SW", "dtd_coastal_boulder_a", 7.5, 0.0, -22.3, 18.0, 0.60, 0.76, 0.60),
        ("UpperBase_Ledge_S", "dtd_cliff_ledge_low", 15.5, 0.0, -22.0, -10.0, 0.74, 0.88, 0.74),
        ("UpperBase_Ledge_SE", "dtd_cliff_ledge_low", 24.4, 0.0, -22.2, -16.0, 0.84, 0.86, 0.84),
        ("Cliff_E_NE", "dtd_cliff_wall_mid", 46.5, 0.0, -35.5, -24.0, 1.1, 1.1, 1.0),
        ("Cliff_S_W0", "dtd_coastal_boulder_a", -44.0, 0.0, 42.5, 22.0, 1.05, 1.10, 1.05),
        ("Cliff_S_E0", "dtd_coastal_boulder_b", 42.0, 0.0, 42.5, -22.0, 1.05, 1.10, 1.05),
        ("Boulder_WallW_0", "dtd_coastal_boulder_a", -37.2, 0.0, 6.0, 16.0, 0.82, 0.82, 0.82),
    ]
    for cid, slot, cx, cy, cz, rot, sx, sy, sz in cliffs:
        add(cid, slot, cx, cy, cz, rot, sx, sy, sz)

    # Year-Round Courtyard, Stair Nook & Outer Wudang Trees (ZERO inside West clearing [-52..-39 x -33..+19])
    trees = [
        ("Pine_South_W0", "cm_foliage_pine_ancient_a", -16.0, 0.0, 44.5, 14.0, 1.02),
        ("Pine_South_E0", "cm_foliage_pine_ancient_b", 16.0, 0.0, 44.5, -14.0, 1.02),
        ("Pine_South_W1", "cm_foliage_pine_ancient_b", -29.5, 0.0, 43.0, -16.0, 1.04),
        ("Pine_South_E1", "cm_foliage_pine_ancient_a", 29.5, 0.0, 43.0, 16.0, 1.04),
        ("Maple_S_W0", "dtd_tree_maple", -22.5, 0.0, 42.0, 10.0, 0.98),
        ("Peach_S_E0", "dtd_tree_peach_blossom", 22.5, 0.0, 42.0, -12.0, 0.98),
        ("Ginkgo_South_W", "dtd_tree_ginkgo", -9.5, 0.0, 42.5, 8.0, 0.98),
        ("Ginkgo_South_E", "dtd_tree_ginkgo", 9.5, 0.0, 42.5, -8.0, 0.98),
        ("Peach_Courtyard_W", "gh_planter_peach", -21.5, 0.0, 9.5, 0.0, 1.0),
        ("Peach_Courtyard_E", "gh_planter_peach", 21.5, 0.0, 9.5, 0.0, 1.0),
        ("Bamboo_DuocLu_N", "gh_planter_bamboo", -30.0, 0.0, -8.5, 0.0, 1.0),
        ("Bamboo_DaoTang_N", "gh_planter_bamboo", 29.5, 0.0, -8.5, 0.0, 1.0),
        # Inside Stair Nook & flanking slopes (clear of rocks & balustrades, keeping stairs unobstructed)
        ("Nook_Pine_NW", "cm_foliage_pine_ancient_a", -7.2, 0.0, -22.2, 14.0, 0.44),
        ("Nook_Pine_NE", "cm_foliage_pine_ancient_b", 3.6, 0.0, -16.8, -18.0, 0.74),
        ("Nook_Maple_NE", "dtd_tree_maple", 3.4, 0.0, -24.5, 12.0, 0.78),
        ("Nook_Peach_Mid", "dtd_tree_peach_blossom", -4.4, 0.0, -14.6, 12.0, 0.72),
        ("Nook_Ginkgo_E", "dtd_tree_ginkgo", 0.8, 0.0, -14.2, -10.0, 0.88),
        ("Nook_Bamboo_SW", "cm_foliage_bamboo_cluster", -7.8, 0.0, -19.2, 20.0, 0.54),
        ("Nook_Bamboo_NE", "cm_foliage_bamboo_cluster", 3.2, 0.0, -29.8, -14.0, 0.54),
        ("Nook_Pine_LeanN", "cm_foliage_pine_ancient_b", 0.4, 0.0, -29.8, 162.0, 0.52),
        ("Nook_Bamboo_NWBase", "cm_foliage_bamboo_cluster", -4.4, 0.0, -25.2, 18.0, 0.44),
        ("UpperBase_Bamboo_S", "cm_foliage_bamboo_cluster", 11.5, 0.0, -21.8, 14.0, 0.66),
        ("UpperBase_Pine_LeanS", "cm_foliage_pine_ancient_b", 19.6, 0.0, -22.1, -18.0, 0.80),
        ("Peach_FlankW_0", "dtd_tree_peach_blossom", -20.5, 0.0, -16.5, 15.0, 0.96),
        ("Bamboo_FlankW_0", "cm_foliage_bamboo_cluster", -30.2, 0.0, -15.5, -12.0, 0.82),
        ("Ginkgo_FlankW_0", "dtd_tree_ginkgo", -33.5, 0.0, -28.0, 18.0, 0.96),
        ("Pine_NorthCourt_E", "cm_foliage_pine_ancient_a", 16.2, 0.0, -16.2, 8.0, 0.96),
        ("Maple_NorthCourt_E", "dtd_tree_maple", 26.5, 0.0, -17.5, -18.0, 0.98),
        ("Peach_NorthCourt_E", "dtd_tree_peach_blossom", 30.8, 0.0, -21.0, 14.0, 0.96),
        ("Pine_VongVan_SW", "cm_foliage_pine_ancient_a", -29.5, 0.0, -24.0, 20.0, 1.04),
        ("Pine_Top_NW", "cm_foliage_pine_ancient_b", -4.5, 0.0, -42.0, -10.0, 1.05),
        ("Ginkgo_Top_W", "gh_planter_ginkgo", 8.5, 4.8, -40.5, 0.0, 1.0),
        ("Ginkgo_Top_E", "gh_planter_ginkgo", 25.0, 4.8, -40.5, 0.0, 1.0),
        # Outer East & West wall forests
        ("Pine_KiemDai_N", "cm_foliage_pine_ancient_a", 46.0, 0.0, -14.5, 8.0, 1.05),
        ("Pine_E_NE", "cm_foliage_pine_ancient_a", 42.2, 0.0, -21.5, -14.0, 1.02),
        ("Ginkgo_E_NE", "dtd_tree_ginkgo", 50.5, 0.0, -26.5, 12.0, 1.02),
        ("Bamboo_E_NE", "cm_foliage_bamboo_cluster", 36.8, 0.0, -28.0, -16.0, 0.94),
        ("Mulberry_E_NE", "cm_foliage_mulberry_tree", 54.8, 0.0, -42.5, 10.0, 1.0),
        ("Maple_KiemDai_S", "dtd_tree_maple", 44.5, 0.0, 22.0, -15.0, 1.0),
        ("Ginkgo_SE_0", "dtd_tree_ginkgo", 37.0, 0.0, 29.0, 14.0, 1.0),
        ("Pine_SE_1", "cm_foliage_pine_ancient_b", 52.0, 0.0, 34.0, -16.0, 1.04),
        ("Pine_WallW_0", "cm_foliage_pine_ancient_a", -37.5, 0.0, -4.0, 14.0, 1.02),
        ("Ginkgo_WallW_1", "dtd_tree_ginkgo", -36.5, 0.0, 16.0, -10.0, 0.98),
        ("Maple_WallW_2", "dtd_tree_maple", -36.5, 0.0, 30.0, 18.0, 1.0),
        ("Pine_OuterW_RimN", "cm_foliage_pine_ancient_a", -56.5, 0.0, -32.0, 12.0, 1.05),
        ("Pine_OuterW_RimS", "cm_foliage_pine_ancient_b", -56.0, 0.0, 32.0, -12.0, 1.05),
    ]
    for tid, slot, tx, ty, tz, rot, sc in trees:
        add(tid, slot, tx, ty, tz, rot, sc, sc, sc)

    point_lights = [
        {"id": f"Light_{lid}", "pos": [round(lx, 2), round(ly + 1.6, 2), round(lz, 2)], "color": "#ffbc62", "intensity": 4.8, "distance": 15.0}
        for lid, lx, ly, lz in lanterns[:9]
    ]
    point_lights.append({"id": "Light_ToSuDien_Terrace", "pos": [17.0, 6.6, -32.0], "color": "#ffe2a8", "intensity": 5.4, "distance": 18.0})
    return actors, point_lights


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
    extra_boxes: Sequence[Tuple[float, float, float, float]] = (),
) -> List[Tuple[float, float, float, float, Tuple[Tuple[float, float], ...]]]:
    bbox_cache: Dict[str, Tuple[List[float], List[float]]] = {}
    base_bbox_cache: Dict[str, Tuple[List[float], List[float]]] = {}
    polys: List[Tuple[float, float, float, float, Tuple[Tuple[float, float], ...]]] = []
    skip_slots = {
        "vd_taiji_courtyard_decal",
        "vd_kiem_dai_platform",
        "dtd_grass_tuft",
        "dtd_fern_cluster",
        "dtd_wildflower_tuft",
        "cm_wildflower_reed_a",
        "cm_wildflower_reed_b",
        "cm_ground_pebble_moss",
        "cm_hanging_cliff_vines",
        "dtd_azalea_shrub",
        "dtd_spring_rapeseed_patch",
        "dtd_moss_rock_sprite",
    }

    def push_obb(cx: float, cz: float, rot: float, lx0: float, lx1: float, lz0: float, lz1: float) -> None:
        corners = tuple(obb_corners(cx, cz, rot, lx0, lx1, lz0, lz1))
        xs = [p[0] for p in corners]
        zs = [p[1] for p in corners]
        polys.append((min(xs), min(zs), max(xs), max(zs), corners))

    for x0, z0, x1, z1 in extra_boxes:
        corners = ((x0, z0), (x1, z0), (x1, z1), (x0, z1))
        polys.append((x0, z0, x1, z1, corners))

    for act in static_actors:
        slot = act["meshSlot"]
        aid = act["id"]
        if slot in skip_slots:
            continue
        cx, _, cz = act["pos"]
        sx, _, sz = act["scale"]
        q = act["quat"]
        rot = math.degrees(2.0 * math.atan2(q[1], q[3]))
        if slot == "vd_nam_nham_gate":
            push_obb(cx, cz, rot, -5.2, -1.95, -2.0, 2.0)
            push_obb(cx, cz, rot, 1.95, 5.2, -2.0, 2.0)
            continue
        if slot == "vd_dao_gate_arch":
            push_obb(cx, cz, rot, -3.15, -1.55, -0.60, 0.60)
            push_obb(cx, cz, rot, 1.55, 3.15, -0.60, 0.60)
            continue
        if slot not in bbox_cache:
            bbox_cache[slot] = read_glb_world_bbox(MESH_DIR / f"{slot}.glb")
        if slot not in base_bbox_cache:
            base_bbox_cache[slot] = read_glb_world_bbox(MESH_DIR / f"{slot}.glb", max_y=2.0)
        mn, mx = bbox_cache[slot]
        bmn, bmx = base_bbox_cache[slot]
        if slot.startswith("gh_planter_"):
            push_obb(cx, cz, rot, -1.08, 1.08, -1.08, 1.08)
        elif slot.startswith(("cm_foliage_", "dtd_tree_")):
            push_obb(cx, cz, rot, -0.62, 0.62, -0.62, 0.62)
        elif slot in ("vd_dao_wall_seg", "vd_dao_wall_short"):
            push_obb(cx, cz, rot, mn[0] * sx - 0.16, mx[0] * sx + 0.16, -0.58 * sz, 0.58 * sz)
        elif slot == "vd_vong_van_pavilion":
            push_obb(cx, cz, rot, -2.4, 2.4, -2.4, 2.4)
        elif aid.startswith(("Nook_", "UpperBase_")):
            push_obb(
                cx, cz, rot,
                bmn[0] * sx * 0.88 - 0.14, bmx[0] * sx * 0.88 + 0.14,
                bmn[2] * sz * 0.88 - 0.14, bmx[2] * sz * 0.88 + 0.14,
            )
        else:
            pad = 0.16
            push_obb(cx, cz, rot, bmn[0] * sx - pad, bmx[0] * sx + pad, bmn[2] * sz - pad, bmx[2] * sz + pad)
    return polys


def build_instanced_batches(static_actors: Sequence[Dict[str, Any]] | None = None) -> List[Dict[str, Any]]:
    rng = random.Random(20260402)
    actors_for_check = static_actors if static_actors is not None else build_static_actors()[0]
    solid_polys = _build_solid_actor_polys(
        actors_for_check,
        extra_boxes=(
            (5.30, -46.80, 28.45, -44.85),
            (-16.20, -31.50, -15.20, -12.00),
            (-11.80, -31.50, -10.80, -12.00),
            (-10.50, -36.90, 5.60, -35.95),
            (-10.50, -32.20, 5.60, -31.15),
            (5.00, -44.80, 6.00, -23.70),
            (5.30, -24.65, 28.40, -23.65),
            (27.45, -44.80, 28.45, -23.65),
        ),
    )

    def hits_solid(wx: float, wz: float) -> bool:
        for x0, z0, x1, z1, pts in solid_polys:
            if x0 <= wx <= x1 and z0 <= wz <= z1 and _point_in_poly_xz(wx, wz, pts):
                return True
        return False

    batches: Dict[str, List[List[float]]] = {
        "dtd_fern_cluster": [],
        "cm_wildflower_reed_a": [],
        "cm_wildflower_reed_b": [],
        "cm_ground_pebble_moss": [],
        "dtd_azalea_shrub": [],
        "dtd_grass_tuft": [],
        "dtd_wildflower_tuft": [],
        "dtd_moss_rock_sprite": [],
    }

    def south_quat() -> List[float]:
        return rot_y_deg_to_quat(rng.uniform(-14.0, 14.0))

    def valid_vd_meadow(wx: float, wz: float) -> bool:
        if abs(wx) > 54.0 or wz < -44.8 or wz > 44.5:
            return False
        if classify_region(wx, wz) != "ground" or is_flagstone_surface(wx, wz):
            return False
        if 38.0 <= wx <= 54.0 and -3.0 <= wz <= 15.0:
            return False
        if -52.5 <= wx <= -38.5 and -33.5 <= wz <= 18.5:
            return False
        if -9.5 <= wx <= 9.5 and 36.5 <= wz <= 44.5:
            return False
        if hits_solid(wx, wz):
            return False
        return True

    def resolve_nook_pt(px: float, pz: float) -> Tuple[float, float] | None:
        if valid_vd_meadow(px, pz):
            return (px, pz)
        for rad in (0.55, 0.95, 1.35):
            for k in range(8):
                ang = (2.0 * math.pi * k) / 8.0
                cx, cz = px + math.cos(ang) * rad, pz + math.sin(ang) * rad
                if valid_vd_meadow(cx, cz):
                    return (cx, cz)
        return None

    # Curated Wandering-Sword flora accents inside the 324 m2 Stair Nook & flanking slopes
    # (Nudge cleanly onto mossy gaps between boulders/ledges/trees; never clip inside rocks!)
    nook_spots = [
        (-9.6, -13.6), (-6.2, -13.8), (-2.2, -13.8), (1.8, -15.4), (3.8, -14.2),
        (-9.6, -18.6), (-5.8, -19.2), (-0.4, -19.6), (3.8, -19.2), (3.8, -22.2),
        (-9.4, -22.4), (-9.6, -26.8), (-5.8, -25.8), (-1.2, -25.6), (-0.8, -29.8), (4.0, -27.0),
        (-6.0, -29.8), (-3.2, -29.8), (1.4, -30.2), (-3.8, -20.0), (0.8, -24.2),
        (10.5, -15.0), (22.0, -15.5), (-19.5, -14.5), (-25.5, -22.5), (14.5, -21.0), (27.5, -21.0),
        (11.8, -22.2), (17.5, -22.2), (22.6, -22.2),
    ]
    for idx, (nx, nz) in enumerate(nook_spots):
        candidates = [
            ("dtd_fern_cluster", nx, nz, rot_y_deg_to_quat(rng.uniform(0.0, 360.0)), 0.96),
            ("cm_ground_pebble_moss", nx + 0.55, nz + 0.45, rot_y_deg_to_quat(rng.uniform(0.0, 360.0)), 0.88),
            ("cm_wildflower_reed_b", nx - 0.55, nz - 0.35, south_quat(), 0.86),
            ("dtd_grass_tuft", nx + 0.25, nz - 0.50, south_quat(), 0.84),
        ]
        if idx % 2 == 0:
            candidates.append(("dtd_azalea_shrub", nx - 0.35, nz + 0.50, south_quat(), 0.86))
            candidates.append(("dtd_wildflower_tuft", nx + 0.45, nz + 0.10, south_quat(), 0.88))
        if idx % 3 == 0:
            candidates.append(("cm_wildflower_reed_a", nx - 0.15, nz + 0.30, south_quat(), 0.85))
        if idx % 4 == 0:
            candidates.append(("dtd_moss_rock_sprite", nx - 0.20, nz - 0.20, rot_y_deg_to_quat(rng.uniform(0.0, 360.0)), 0.85))
        for slot, cx, cz, q, sc in candidates:
            resolved = resolve_nook_pt(cx, cz)
            if resolved is not None:
                rx, rz = resolved
                batches[slot].append([round(rx, 2), 0.0, round(rz, 2), *q, sc, sc, sc])

    # Anchored outer Wudang clusters: sanctuary wall borders, outer boulders, and tree roots
    # (Leaves broad West wilderness clearing & open lawn corridors clean and uncluttered!)
    wall_border_anchors = [
        (-35.2, -8.0), (-35.2, 0.0), (-35.2, 12.0), (-35.2, 24.0), (-35.2, 34.0),
        (-28.0, 39.8), (-18.0, 39.8), (-11.5, 39.8), (11.5, 39.8), (18.0, 39.8), (28.0, 39.8),
        (35.2, 22.0), (35.2, 32.0), (35.2, -5.0),
    ]
    boulder_anchors = [
        (-19.5, -24.5), (-25.8, -18.2), (10.2, -17.6), (21.4, -18.0),
        (7.5, -20.5), (15.5, -20.0), (24.4, -20.2), (46.5, -35.5),
        (-44.0, 42.5), (42.0, 42.5), (-37.2, 6.0), (52.5, -12.0), (52.5, 22.0),
    ]
    outer_tree_anchors = [
        (-16.0, 44.2), (16.0, 44.2), (-29.5, 43.0), (29.5, 43.0),
        (-22.5, 42.0), (22.5, 42.0), (-9.5, 42.5), (9.5, 42.5),
        (-20.5, -16.5), (-30.2, -15.5), (-33.5, -28.0), (16.2, -16.2),
        (26.5, -17.5), (30.8, -21.0), (-29.5, -24.0), (-4.5, -42.0),
        (46.0, -14.5), (42.2, -21.5), (50.5, -26.5), (36.8, -28.0),
        (44.5, 22.0), (37.0, 29.0), (52.0, 34.0), (-37.5, -4.0), (-36.5, 16.0), (-36.5, 30.0),
    ]
    all_anchors = wall_border_anchors + boulder_anchors + outer_tree_anchors

    caps = {
        "dtd_fern_cluster": 95,
        "cm_wildflower_reed_a": 48,
        "cm_wildflower_reed_b": 60,
        "cm_ground_pebble_moss": 60,
        "dtd_grass_tuft": 95,
        "dtd_azalea_shrub": 56,
        "dtd_wildflower_tuft": 64,
    }
    south_slots = {
        "dtd_grass_tuft",
        "dtd_azalea_shrub",
        "dtd_wildflower_tuft",
        "cm_wildflower_reed_a",
        "cm_wildflower_reed_b",
    }

    attempts = 0
    while attempts < 4800 and any(len(batches[s]) < c for s, c in caps.items()):
        attempts += 1
        ax, az = all_anchors[rng.randrange(len(all_anchors))]
        ang = rng.uniform(0.0, 2.0 * math.pi)
        rad = rng.uniform(1.05, 3.25)
        wx = ax + math.cos(ang) * rad
        wz = az + math.sin(ang) * rad
        if not valid_vd_meadow(wx, wz):
            continue
        r = rng.random()
        slot = (
            "dtd_fern_cluster"
            if r < 0.24
            else (
                "cm_wildflower_reed_b"
                if r < 0.38
                else (
                    "cm_ground_pebble_moss"
                    if r < 0.50
                    else (
                        "dtd_grass_tuft"
                        if r < 0.66
                        else ("dtd_wildflower_tuft" if r < 0.80 else ("dtd_azalea_shrub" if r < 0.91 else "cm_wildflower_reed_a"))
                    )
                )
            )
        )
        if len(batches[slot]) >= caps[slot]:
            continue
        q = south_quat() if slot in south_slots else rot_y_deg_to_quat(rng.uniform(0.0, 360.0))
        sc = rng.uniform(0.72, 1.04)
        batches[slot].append([round(wx, 2), 0.0, round(wz, 2), *q, round(sc, 3), round(sc, 3), round(sc, 3)])

    return [
        {"meshSlot": slot, "source": "foliage", "isFoliage": slot != "cm_ground_pebble_moss", "transforms": xf}
        for slot, xf in batches.items()
        if xf
    ]


def build_vector_obstacles(static_actors: Sequence[Dict[str, Any]]) -> List[Dict[str, Any]]:
    obs: List[Dict[str, Any]] = make_playable_border_obstacles(MAPPER)
    bbox_cache: Dict[str, Tuple[List[float], List[float]]] = {}
    base_bbox_cache: Dict[str, Tuple[List[float], List[float]]] = {}

    def add_obb_world(oid: str, cx: float, cz: float, rot: float, lx0: float, lx1: float, lz0: float, lz1: float) -> None:
        obs.append(make_world_poly_obs(oid, obb_corners(cx, cz, rot, lx0, lx1, lz0, lz1), MAPPER))

    # Drop-off cliff edge blockers (>= 0.95m thick, 0.30m inset inside elevated stair/deck rims)
    cliff_block_rects = [
        # Side walls of Leg1 (clear ~3.40m X=[-15.20..-11.80] stair corridor)
        ("DropWall_Leg1_W", -16.20, -31.50, -15.20, -12.00),
        ("DropWall_Leg1_E", -11.80, -31.50, -10.80, -12.00),
        # Seal inaccessible rocky Stair Nook pocket & behind North summit balustrade
        ("StairNook_Seal", -11.20, -31.60, -4.20, -25.40),
        ("RimSeal_Top_N", 5.30, -46.80, 28.45, -44.85),
        # Vong Van terrace dropoffs (+3.0m) + inner L-bend step
        ("DropWall_VV_SouthEdge", -24.45, -30.50, -15.65, -29.55),
        ("DropWall_VV_WestEdge", -24.45, -38.35, -23.40, -29.65),
        ("DropWall_VV_NorthEdge", -24.45, -38.45, -15.70, -37.40),
        ("DropWall_VV_StepNW", -16.45, -38.45, -15.50, -36.15),
        ("DropWall_Bend_North", -16.20, -36.90, -10.50, -35.95),
        ("DropWall_Bend_SE_Lip", -11.80, -32.20, -10.40, -31.20),
        # Second Leg North & South sheer drops (clear ~3.75m corridor [-35.95..-32.20])
        ("DropWall_Leg2_N", -10.50, -36.90, 5.60, -35.95),
        ("DropWall_Leg2_S", -10.50, -32.20, 5.60, -31.15),
        # Upper Plateau perimeter cliff drops (leave West entrance X=5.5, Z in [-35.95..-32.20] open!)
        ("DropWall_Top_W_N", 5.00, -44.80, 6.00, -35.95),
        ("DropWall_Top_W_S", 5.05, -32.20, 6.05, -23.70),
        ("DropWall_Top_S", 5.30, -24.65, 28.40, -23.65),
        ("DropWall_Top_E", 27.45, -44.80, 28.45, -23.65),
        ("DropWall_Top_N", 5.30, -44.95, 28.40, -43.95),
    ]
    for oid, x0, z0, x1, z1 in cliff_block_rects:
        obs.append(make_world_poly_obs(oid, ((x0, z0), (x1, z0), (x1, z1), (x0, z1)), MAPPER))

    # Block Kiem Dai (+46, +6) octagonal perimeter rim EXCEPT West stair (Z +4.2..+7.8) & South stair (X +44.2..+47.8)
    kd_cx, kd_cz = 46.0, 6.0
    n_seg = 48
    for i in range(n_seg):
        ang = 2.0 * math.pi * i / n_seg
        ang2 = 2.0 * math.pi * (i + 1) / n_seg
        mx = kd_cx + 7.25 * math.cos(0.5 * (ang + ang2))
        mz = kd_cz + 7.25 * math.sin(0.5 * (ang + ang2))
        # Clamp octagonal profile distance
        def oct_pt(a: float, r: float) -> Tuple[float, float]:
            ca, sa = math.cos(a), math.sin(a)
            scale = 1.0 / max(abs(ca), abs(sa), (abs(ca) + abs(sa)) / math.sqrt(2.0))
            return (kd_cx + r * scale * ca, kd_cz + r * scale * sa)
        p_mid = oct_pt(0.5 * (ang + ang2), 7.05)
        if p_mid[0] < kd_cx - 6.5 and 4.05 <= p_mid[1] <= 7.95:
            continue  # West stair opening
        if p_mid[1] > kd_cz + 6.5 and 44.05 <= p_mid[0] <= 47.95:
            continue  # South stair opening
        p0, p1 = oct_pt(ang, 6.72), oct_pt(ang2, 6.72)
        p2, p3 = oct_pt(ang2, 7.38), oct_pt(ang, 7.38)
        obs.append(make_world_poly_obs(f"KiemDai_Rim_{i}", (p0, p1, p2, p3), MAPPER))

    # Block Kiem Dai octagon rim EXCEPT West stair (Z +4..+8) & South stair (X +44..+48)
    # Using small curb rails on the 2 NW/NE/SE diagonal & top edges keeps stairs effortless
    for act in static_actors:
        slot = act["meshSlot"]
        aid = act["id"]
        cx, _, cz = act["pos"]
        sx, _, sz = act["scale"]
        q = act["quat"]
        rot = math.degrees(2.0 * math.atan2(q[1], q[3]))

        # Taiji courtyard inlay & Kiem Dai platform are FLAT WALKABLE FLOORS; skip elevated vines & low decor!
        if slot in (
            "vd_taiji_courtyard_decal",
            "vd_kiem_dai_platform",
            "dtd_grass_tuft",
            "dtd_fern_cluster",
            "dtd_wildflower_tuft",
            "cm_wildflower_reed_a",
            "cm_wildflower_reed_b",
            "cm_ground_pebble_moss",
            "cm_hanging_cliff_vines",
            "dtd_azalea_shrub",
            "dtd_spring_rapeseed_patch",
        ):
            continue
        if slot == "vd_nam_nham_gate":
            add_obb_world(f"{aid}_W", cx, cz, rot, -5.0, -2.05, -1.9, 1.9)
            add_obb_world(f"{aid}_E", cx, cz, rot, 2.05, 5.0, -1.9, 1.9)
            continue
        if slot == "vd_dao_gate_arch":
            add_obb_world(f"{aid}_W", cx, cz, rot, -3.0, -1.65, -0.45, 0.45)
            add_obb_world(f"{aid}_E", cx, cz, rot, 1.65, 3.0, -0.45, 0.45)
            continue
        if slot not in bbox_cache:
            bbox_cache[slot] = read_glb_world_bbox(MESH_DIR / f"{slot}.glb")
        if slot not in base_bbox_cache:
            base_bbox_cache[slot] = read_glb_world_bbox(MESH_DIR / f"{slot}.glb", max_y=2.0)
        mn, mx = bbox_cache[slot]
        bmn, bmx = base_bbox_cache[slot]
        if slot.startswith("gh_planter_"):
            add_obb_world(aid, cx, cz, rot, -0.94, 0.94, -0.94, 0.94)
        elif slot.startswith(("cm_foliage_", "dtd_tree_")):
            add_obb_world(aid, cx, cz, rot, -0.45, 0.45, -0.45, 0.45)
        elif slot in ("vd_dao_wall_seg", "vd_dao_wall_short"):
            add_obb_world(aid, cx, cz, rot, mn[0] * sx, mx[0] * sx, -0.42 * sz, 0.42 * sz)
        elif slot in ("vd_chan_vo_dien", "vd_to_su_dien", "vd_dao_tang_cac", "vd_duoc_lu_hall", "vd_hiep_nghia_duong", "vd_son_phong_wing"):
            add_obb_world(aid, cx, cz, rot, bmn[0] * sx, bmx[0] * sx, bmn[2] * sz, bmx[2] * sz)
        elif slot == "vd_vong_van_pavilion":
            add_obb_world(f"{aid}_Table", cx, cz, rot, -0.60, 0.60, -0.60, 0.60)
            for k in range(8):
                ang = 2.0 * math.pi * k / 8.0 + math.pi / 8.0
                px_l = 2.04 * math.cos(ang)
                pz_l = 2.04 * math.sin(ang)
                add_obb_world(f"{aid}_Col_{k}", cx, cz, rot, px_l - 0.15, px_l + 0.15, pz_l - 0.15, pz_l + 0.15)
        elif aid.startswith(("Nook_", "UpperBase_")) and not slot.startswith(("cm_foliage_", "dtd_tree_")):
            add_obb_world(aid, cx, cz, rot, bmn[0] * sx * 0.78, bmx[0] * sx * 0.78, bmn[2] * sz * 0.78, bmx[2] * sz * 0.78)
        else:
            add_obb_world(aid, cx, cz, rot, bmn[0] * sx, bmx[0] * sx, bmn[2] * sz, bmx[2] * sz)
    return obs
