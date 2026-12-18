#!/usr/bin/env python3
"""
Canonical 1:1 Spatial Layout Spec for `sect_tung_son_thieu_lam` (116 x 96 m).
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

ZONE_ID = "sect_tung_son_thieu_lam"
SLUG = "thieu_lam"

WORLD_MIN_X = -58.0
WORLD_MAX_X = 58.0
WORLD_MIN_Z = -48.0
WORLD_MAX_Z = 48.0
WORLD_W = 116.0
WORLD_D = 96.0
ZONE_W_PX = 5336
ZONE_H_PX = 2738

SPAWN_WX = -2.0
SPAWN_WZ = 28.0
SAFE_SPAWN_PX = (2576, 2168)

MAPPER = ZoneCoordMapper(
    world_min_x=WORLD_MIN_X,
    world_max_x=WORLD_MAX_X,
    world_min_z=WORLD_MIN_Z,
    world_max_z=WORLD_MAX_Z,
    playable_min_x=-56.0,
    playable_max_x=56.0,
    playable_min_z=-45.5,
    playable_max_z=45.5,
    zone_w_px=ZONE_W_PX,
    zone_h_px=ZONE_H_PX,
    spawn_wx=SPAWN_WX,
    spawn_wz=SPAWN_WZ,
    safe_spawn_x=SAFE_SPAWN_PX[0],
    safe_spawn_y=SAFE_SPAWN_PX[1],
)
MAPPER.validate_margin()

# Perimeter wall coordinates (0.000m corner/segment gaps)
WALL_X_W = -31.5
WALL_X_E = 27.5
WALL_Z_N = -18.0
WALL_Z_S = 32.0

PORTALS_WORLD = [
    {
        "id": "portal_thieu_lam_to_foot",
        "wx": -2.0,
        "wz": 35.0,
        "radius": 96,
        "label": "portals.thieu_lam_to_foot",
        "targetZoneId": "foot_thieu_lam",
        "targetSpawn": {"x": 1564, "y": 214},  # (0, -21.5) on foot_thieu_lam +3.0m summit landing
        "arrowDirection": "south",
        "portalVisualStyle": "pathway",
    }
]

NPCS_WORLD = [
    {
        "npcId": "npc_thieu_lam_huyen_tu",
        "nameKey": "npc.thieu_lam_huyen_tu.name",
        "role": "sect_envoy",
        "wx": -2.0,
        "wz": 18.2,
        "interactRadiusPx": 110,
        "sectId": "thieu_lam",
        "dialogKey": "npc.thieu_lam_huyen_tu.dialog",
    },
    {
        "npcId": "npc_thieu_lam_huyen_kho",
        "nameKey": "npc.thieu_lam_huyen_kho.name",
        "role": "sect_elder",
        "wx": -23.5,
        "wz": -6.5,
        "interactRadiusPx": 110,
        "sectId": "thieu_lam",
        "requiredSectId": "thieu_lam",
        "dialogKey": "npc.thieu_lam_huyen_kho.dialog",
    },
    {
        "npcId": "npc_thieu_lam_kho_tue",
        "nameKey": "npc.thieu_lam_kho_tue.name",
        "role": "sect_elder",
        "wx": -10.5,
        "wz": -6.5,
        "interactRadiusPx": 110,
        "sectId": "thieu_lam",
        "requiredSectId": "thieu_lam",
        "dialogKey": "npc.thieu_lam_kho_tue.dialog",
    },
    {
        "npcId": "npc_thieu_lam_tao_dia_tang",
        "nameKey": "npc.thieu_lam_tao_dia_tang.name",
        "role": "sect_elder",
        "wx": 6.0,
        "wz": -5.0,
        "interactRadiusPx": 110,
        "sectId": "thieu_lam",
        "requiredSectId": "thieu_lam",
        "dialogKey": "npc.thieu_lam_tao_dia_tang.dialog",
    },
    {
        "npcId": "npc_thieu_lam_huyen_tich",
        "nameKey": "npc.thieu_lam_huyen_tich.name",
        "role": "sect_elder",
        "wx": 19.0,
        "wz": -6.5,
        "interactRadiusPx": 110,
        "sectId": "thieu_lam",
        "dialogKey": "npc.thieu_lam_huyen_tich.dialog",
    },
]

GATHER_NODES = [
    {"id": "node_thieu_lam_ancient_ore_contested", "element": "metal", "pos": [-14.5, 0.0, -32.0]}
]

ARENA_CENTER_WORLD = (20.0, -32.0)  # Flat 16x16m stone arena [12..28] x [-40..-24]
ARENA_CENTER_PX = MAPPER.w2core(*ARENA_CENTER_WORLD)


def point_to_seg_dist(px: float, pz: float, ax: float, az: float, bx: float, bz: float) -> float:
    dx, dz = bx - ax, bz - az
    den = dx * dx + dz * dz
    if den <= 1e-9:
        return math.hypot(px - ax, pz - az)
    t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / den))
    return math.hypot(px - (ax + t * dx), pz - (az + t * dz))


def sample_height(wx: float, wz: float) -> float:
    return 0.0


def is_in_south_void(wx: float, wz: float) -> bool:
    if wz <= WALL_Z_S:
        return False
    # Preserve stone terrace from Gate_SonMon (-2, +32) to portal_thieu_lam_to_foot (-2, +35)
    if -6.8 <= wx <= 2.8 and wz <= 37.8:
        return False
    return True


def is_flagstone_surface(wx: float, wz: float) -> bool:
    # Inner monastery courtyard
    if -31.5 <= wx <= 27.5 and -18.0 <= wz <= 32.0:
        return True
    # South Son Mon approach terrace ONLY (surrounded by VoidBlack_South)
    if -6.8 <= wx <= 2.8 and 32.0 <= wz <= 37.8:
        return True
    # North Hau Son Y-fork stem (-4.2..+0.2 x -22.8..-18.0)
    if -4.2 <= wx <= 0.2 and -22.8 <= wz <= -18.0:
        return True
    # Left Y-branch Dat Ma Dong forecourt
    if -28.5 <= wx <= -19.5 and -38.0 <= wz <= -32.0:
        return True
    # Right Y-branch Thap Bat Dong Nhan Arena [12..28] x [-40..-24]
    if 12.0 <= wx <= 28.0 and -40.0 <= wz <= -24.0:
        return True
    # Enclosed East Wing U courtyard + Trai Duong (inside walls [27.5..53.5] x [-18..+22])
    if 27.5 <= wx <= 53.5 and -18.0 <= wz <= 22.0:
        return True
    # Y-fork smooth diagonal polygons inside [-19.5..+12.0] x [-35.5..-22.8]
    # Right branch runs straight from (-2.0..+2.8, -24.0) to center of Arena West edge (12.0, -34.0..-29.8)
    if -24.0 <= wz <= -22.8:
        t = (-22.8 - wz) / 1.2
        return (-4.2 - 2.6 * t) <= wx <= (0.2 + 2.6 * t)
    if -28.5 <= wz < -24.0:
        t = (-24.0 - wz) / 4.5
        in_left = (-6.8 - 7.7 * t) <= wx <= (-2.0 - 7.5 * t)
        in_right = (-2.0 + 6.3 * t) <= wx <= (2.8 + 9.2 * (4.5 / 5.8) * (t))
        return in_left or in_right
    if -32.0 <= wz < -28.5:
        t = (-28.5 - wz) / 3.5
        in_left = (-14.5 - 5.0 * t) <= wx <= (-9.5 - 5.3 * t)
        x_l = -2.0 + 14.0 * ((-24.0 - wz) / 10.0)
        x_r = 2.8 + 9.2 * ((-24.0 - wz) / 5.8) if wz >= -29.8 else 12.0
        in_right = x_l <= wx <= x_r
        return in_left or in_right
    if -35.5 <= wz < -32.0:
        t = (-32.0 - wz) / 3.5
        in_left = -19.5 <= wx <= (-14.8 - 4.7 * t)
        in_right = wz >= -34.0 and (-2.0 + 14.0 * ((-24.0 - wz) / 10.0)) <= wx <= 12.0
        return in_left or in_right
    return False


def build_wall_actors() -> List[Dict[str, Any]]:
    actors: List[Dict[str, Any]] = []

    def add(aid: str, slot: str, wx: float, wz: float, rot: float = 0.0, sx: float = 1.0) -> None:
        actors.append({
            "id": aid,
            "meshSlot": slot,
            "pos": [round(wx, 3), 0.0, round(wz, 3)],
            "quat": rot_y_deg_to_quat(rot),
            "scale": [round(sx, 4), 1.0, 1.0],
        })

    # 4 Main Courtyard Corners + 3 East Wing Enclosure Corners (incl. T-junction at (+27.5, +22.0))
    for cid, cx, cz in (
        ("Corner_NW", WALL_X_W, WALL_Z_N),
        ("Corner_NE", WALL_X_E, WALL_Z_N),
        ("Corner_SW", WALL_X_W, WALL_Z_S),
        ("Corner_SE", WALL_X_E, WALL_Z_S),
        ("Corner_EW_NE", 53.5, WALL_Z_N),
        ("Corner_EW_SE", 53.5, 22.0),
        ("Corner_EW_SW_Tee", WALL_X_E, 22.0),
    ):
        add(cid, "tl_temple_corner_pillar", cx, cz, 0.0)

    # South Wall (Z = +32.0): gate at -2 ([-7, +3]), W [-31..-7]=24m, E [+3..+27]=24m
    add("Gate_SonMon", "tl_son_mon_gate", -2.0, WALL_Z_S, 0.0)
    for i, wx in enumerate((-27.0, -19.0, -11.0, 7.0, 15.0, 23.0)):
        add(f"Wall_S_{i}", "tl_temple_wall_seg", wx, WALL_Z_S, 0.0)

    # North Wall (Z = -18.0): gate arch at -2 ([-5, +1]), W [-31..-5]=26m, E [+1..+27]=26m
    add("Gate_NorthRear", "tl_temple_gate_arch", -2.0, WALL_Z_N, 0.0)
    for i, (slot, wx, sx) in enumerate((
        ("tl_temple_wall_seg", -27.0, 1.0),
        ("tl_temple_wall_seg", -19.0, 1.0),
        ("tl_temple_wall_short", -12.5, 1.25),
        ("tl_temple_wall_short", -7.5, 1.25),
        ("tl_temple_wall_short", 3.5, 1.25),
        ("tl_temple_wall_short", 8.5, 1.25),
        ("tl_temple_wall_seg", 15.0, 1.0),
        ("tl_temple_wall_seg", 23.0, 1.0),
    )):
        add(f"Wall_N_{i}", slot, wx, WALL_Z_N, 0.0, sx)

    # West Wall (X = -31.5, rot=90): Z [-17.5..+31.5] = 49.0m
    for i, (slot, wz, sx) in enumerate((
        ("tl_temple_wall_seg", -13.5, 1.0),
        ("tl_temple_wall_seg", -5.5, 1.0),
        ("tl_temple_wall_seg", 2.5, 1.0),
        ("tl_temple_wall_seg", 10.5, 1.0),
        ("tl_temple_wall_seg", 18.5, 1.0),
        ("tl_temple_wall_short", 24.5, 1.0),
        ("tl_temple_wall_short", 29.0, 1.25),
    )):
        add(f"Wall_W_{i}", slot, WALL_X_W, wz, 90.0, sx)

    # East Wall (X = +27.5, rot=-90): Gate Arch at (+27.5, +6.0); split around Tee Pillar (21.5..22.5)
    add("Gate_EastWing", "tl_temple_gate_arch", WALL_X_E, 6.0, -90.0)
    for i, (slot, wz, sx) in enumerate((
        ("tl_temple_wall_seg", -13.5, 1.0),
        ("tl_temple_wall_seg", -5.5, 1.0),
        ("tl_temple_wall_short", 0.75, 1.125),
        ("tl_temple_wall_seg", 13.0, 1.0),
        ("tl_temple_wall_short", 19.25, 1.125),
        ("tl_temple_wall_short", 24.25, 0.875),
        ("tl_temple_wall_seg", 28.75, 0.6875),
    )):
        add(f"Wall_E_{i}", slot, WALL_X_E, wz, -90.0, sx)

    # East Wing North Wall (Z = -18.0, [28.0..53.0]) & South Wall (Z = +22.0, [28.0..53.0]) -- enclosed!
    for side_tag, wz in (("N", WALL_Z_N), ("S", 22.0)):
        for i, (wx, sx) in enumerate(((32.0, 1.0), (40.0, 1.0), (48.5, 1.125))):
            add(f"Wall_EW_{side_tag}_{i}", "tl_temple_wall_seg", wx, wz, 0.0, sx)

    # East Wing East Perimeter Wall (X = +53.5, rot=-90, [-17.5..+21.5])
    for i, (wz, sx) in enumerate(((-13.5, 1.0), (-5.5, 1.0), (2.5, 1.0), (10.5, 1.0), (18.0, 0.875))):
        add(f"Wall_EW_E_{i}", "tl_temple_wall_seg", 53.5, wz, -90.0, sx)

    return actors


def verify_wall_continuity(wall_actors: Sequence[Dict[str, Any]]) -> None:
    """Assert 0 wall gaps & 0 Z-fighting overlaps across main courtyard + enclosed East Wing."""
    span_len = {
        "tl_temple_corner_pillar": 1.0,
        "tl_temple_wall_seg": 8.0,
        "tl_temple_wall_short": 4.0,
        "tl_son_mon_gate": 10.0,
        "tl_temple_gate_arch": 6.0,
    }

    def check_segments(target_val: float, axis: str, expected_ranges: Sequence[Tuple[float, float]]) -> None:
        intervals: List[Tuple[float, float]] = []
        for a in wall_actors:
            slot = a["meshSlot"]
            if slot == "tl_temple_corner_pillar":
                continue
            wx, wz = float(a["pos"][0]), float(a["pos"][2])
            if abs((wz if axis == "x" else wx) - target_val) > 1e-3:
                continue
            c = wx if axis == "x" else wz
            half = 0.5 * span_len[slot] * float(a["scale"][0])
            intervals.append((c - half, c + half))
        intervals.sort()
        exp_intervals = sorted(expected_ranges)
        # Flatten expected spans; wall pieces inside each expected span must be flush & gapless
        idx = 0
        for s_exp, e_exp in exp_intervals:
            cur = s_exp
            while idx < len(intervals) and intervals[idx][0] < e_exp - 1e-3:
                s0, s1 = intervals[idx]
                if abs(s0 - cur) > 1e-3:
                    raise RuntimeError(f"Wall gap on {axis}@{target_val}: expected {cur:.3f}, got {s0:.3f}")
                cur = s1
                idx += 1
            if abs(cur - e_exp) > 1e-3:
                raise RuntimeError(f"Wall end gap on {axis}@{target_val}: expected {e_exp:.3f}, got {cur:.3f}")
        if idx != len(intervals):
            raise RuntimeError(f"Unexpected extra wall segments on {axis}@{target_val}: {intervals[idx:]}")

    check_segments(WALL_Z_S, "x", [(WALL_X_W + 0.5, WALL_X_E - 0.5)])
    check_segments(WALL_Z_N, "x", [(WALL_X_W + 0.5, WALL_X_E - 0.5), (WALL_X_E + 0.5, 53.0)])
    check_segments(22.0, "x", [(WALL_X_E + 0.5, 53.0)])
    check_segments(WALL_X_W, "z", [(WALL_Z_N + 0.5, WALL_Z_S - 0.5)])
    check_segments(WALL_X_E, "z", [(WALL_Z_N + 0.5, 21.5), (22.5, WALL_Z_S - 0.5)])
    check_segments(53.5, "z", [(WALL_Z_N + 0.5, 21.5)])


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

    # Inner Monastery Halls & Towers
    add("Hall_DaiHungBaoDien", "tl_dai_hung_bao_dien", -2.0, 0.0, 6.0, 0.0)
    add("Censer_DaiLuHuong", "tl_incense_burner", -2.0, 0.0, 16.0, 0.0)
    add("Tower_ChungLau", "tl_bell_drum_tower", -23.0, 0.0, 25.0, 0.0)
    add("Tower_CoLau", "tl_bell_drum_tower", 19.0, 0.0, 25.0, 0.0)

    # North Row (4 distinct non-overlapping halls leaving -2.0 avenue wide open)
    add("Hall_DatMaDuong", "tl_duong_vien_hall", -23.5, 0.0, -12.0, 0.0)
    add("Hall_LaHanDuong", "tl_duong_vien_hall", -10.5, 0.0, -12.0, 0.0)
    add("Pagoda_TangKinhCac", "tl_tang_kinh_cac", 6.0, 0.0, -11.5, 0.0)
    add("Hall_GioiLuatVien", "tl_duong_vien_hall", 19.0, 0.0, -12.0, 0.0)

    # Left & Right Moc Nhan Courts (>= 2.0m clearance around every dummy)
    for side_tag, xs, rx in (("W", (-22.5, -17.5), -26.5), ("E", (11.5, 16.5), 21.5)):
        idx = 0
        for mx in xs:
            for mz in (7.0, 13.0):
                idx += 1
                add(f"MocNhan_{side_tag}_{idx}", "tl_moc_nhan_dummy", mx, 0.0, mz, 0.0 if side_tag == "W" else 180.0)
        rack_rot = 90.0 if side_tag == "W" else -90.0
        rack_z = 10.0 if side_tag == "W" else 13.0
        add(f"WeaponRack_{side_tag}", "dtd_weapon_rack", rx, 0.0, rack_z, rack_rot)
    add("TrainingProps_W", "cm_martial_training_props", -26.5, 0.0, 15.0, 90.0)
    add("StrikingPost_E", "dtd_striking_post", 21.5, 0.0, 17.0, -90.0)
    add("StoneBench_Court_W", "gh_stone_bench", -12.0, 0.0, 21.0, 0.0)
    add("StoneBench_Court_E", "gh_stone_bench", 8.0, 0.0, 21.0, 0.0)

    # Hau Son Left: Dat Ma Dong + Limestone Cliff Backdrop + Contested Metal Ore
    add("DatMaDong_Arch", "tl_dat_ma_dong_arch", -24.0, 0.0, -37.0, 0.0)
    add("OreNode_HauSon_Metal", "dtd_ore_vein_outcrop", -14.5, 0.0, -34.5, 15.0)
    add("CliffWall_DatMa_NW", "dtd_cliff_wall_mid", -36.8, 0.0, -44.2, 12.0, 0.88, 0.92, 0.88)
    add("CliffWall_DatMa_N", "dtd_cliff_wall_mid", -24.0, 0.0, -45.6, -4.0, 1.05, 1.05, 0.95)
    add("CliffWall_DatMa_NE", "dtd_cliff_wall_mid", -12.5, 0.0, -44.6, -14.0, 0.92, 0.95, 0.90)
    add("CliffLedge_DatMa_W", "dtd_cliff_ledge_low", -33.5, 0.0, -37.2, 20.0, 0.82, 0.90, 0.82)
    add("CliffWall_DatMa_E", "dtd_coastal_boulder_a", -10.2, 0.0, -38.5, -18.0, 0.78, 0.92, 0.78)
    add("Boulder_HauSon_L0", "dtd_coastal_boulder_a", -9.5, 0.0, -21.8, 18.0, 0.76, 0.78, 0.76)
    add("Boulder_HauSon_R0", "dtd_coastal_boulder_b", 5.5, 0.0, -21.8, -16.0, 0.76, 0.76, 0.76)
    add("Boulder_HauSon_L1", "dtd_coastal_boulder_b", -20.2, 0.0, -27.2, 24.0, 0.74, 0.74, 0.74)
    add("Boulder_HauSon_R1", "dtd_coastal_boulder_a", 6.4, 0.0, -25.2, -22.0, 0.56, 0.70, 0.56)
    add("Ledge_DatMa_S", "dtd_cliff_ledge_low", -27.2, 0.0, -25.8, 12.0, 0.85, 0.85, 0.85)

    # Hau Son Central Divider Island (spaced cleanly inside divider polygon, 0 overlaps)
    add("ForkIsland_Censer", "tl_incense_burner", -2.0, 0.0, -26.0, 0.0)
    add("ForkIsland_Stele", "gh_sword_stele", -2.0, 0.0, -27.8, 0.0)
    add("ForkIsland_Ledge_S", "dtd_cliff_ledge_low", 2.8, 0.0, -28.6, -12.0, 0.70, 0.72, 0.70)
    add("ForkIsland_Cliff_Center", "dtd_cliff_wall_mid", -1.4, 0.0, -34.6, 2.0, 0.56, 0.78, 0.58)
    add("ForkIsland_Boulder_W", "dtd_coastal_boulder_a", -6.8, 0.0, -30.5, 18.0, 0.68, 0.82, 0.68)
    add("ForkIsland_Boulder_E", "dtd_coastal_boulder_b", 4.6, 0.0, -31.8, -18.0, 0.68, 0.82, 0.68)
    add("ForkIsland_Boulder_N", "dtd_coastal_boulder_a", -2.0, 0.0, -38.8, 12.0, 0.66, 0.72, 0.66)
    add("ForkIsland_Pine_Main", "cm_foliage_pine_ancient_a", -1.6, 0.0, -30.5, 12.0, 0.72, 0.78, 0.72)
    add("ForkIsland_Pine_E", "cm_foliage_pine_ancient_b", 4.6, 0.0, -35.8, -14.0, 0.78, 0.82, 0.78)
    add("ForkIsland_Bamboo_W", "cm_foliage_bamboo_cluster", -6.5, 0.0, -34.2, 18.0, 0.68, 0.76, 0.68)
    add("ForkIsland_Ginkgo_N", "dtd_tree_ginkgo", 2.4, 0.0, -39.4, -8.0, 0.82, 0.86, 0.82)

    # Hau Son Right: Thap Bat Dong Nhan Arena perimeter stones & lanterns (0 overlaps)
    for li, (lx, lz) in enumerate((
        (11.8, -23.6), (28.8, -23.4), (11.0, -40.6), (29.0, -40.6),
        (10.8, -28.0), (10.8, -34.6),
    )):
        add(f"ArenaLantern_{li}", "cm_stone_lantern_post", lx, 0.0, lz, 0.0)
    for aid_p, pslot, px, pz, prot, psx, psy, psz in (
        ("ArenaBorder_SW_Boulder", "dtd_coastal_boulder_a", 9.6, -24.8, 14.0, 0.44, 0.52, 0.44),
        ("ArenaBorder_S_LedgeW", "dtd_cliff_ledge_low", 15.6, -23.2, -5.0, 0.60, 0.38, 0.48),
        ("ArenaBorder_S_LedgeE", "dtd_cliff_ledge_low", 24.4, -23.2, 6.0, 0.60, 0.38, 0.48),
        ("ArenaBorder_SE_Boulder", "dtd_coastal_boulder_b", 30.8, -24.6, -20.0, 0.60, 0.60, 0.60),
        ("ArenaBorder_NW_Boulder", "dtd_coastal_boulder_b", 10.1, -37.8, 18.0, 0.62, 0.62, 0.62),
        ("ArenaBorder_N_Ledge", "dtd_cliff_ledge_low", 20.0, -42.0, 4.0, 0.78, 0.64, 0.68),
        ("ArenaBorder_E_Ledge", "dtd_cliff_ledge_low", 29.5, -32.0, -88.0, 0.68, 0.42, 0.52),
        ("ArenaBorder_NE_Boulder", "dtd_coastal_boulder_a", 30.2, -38.8, -14.0, 0.60, 0.60, 0.60),
    ):
        add(aid_p, pslot, px, 0.0, pz, prot, psx, psy, psz)

    # Enclosed East Wing: Inverted-U Tang Xa Courtyard + Bep Trai Duong (TangXa_EastArm shifted 2m W to X=49.5)
    add("TangXa_North", "tl_tang_xa_wing", 43.5, 0.0, -11.5, 0.0)
    add("TangXa_WestArm", "tl_tang_xa_wing", 33.0, 0.0, -4.5, 90.0)
    add("TangXa_EastArm", "tl_tang_xa_wing", 49.5, 0.0, 2.0, -90.0)
    add("Bep_TraiDuong", "tl_bep_trai_duong", 41.5, 0.0, 16.0, 180.0)
    add("TraiDuong_TeaTable", "gh_tea_table_set", 43.5, 0.0, 6.5, 0.0)
    add("TraiDuong_Bench_1", "gh_stone_bench", 38.5, 0.0, 2.0, 90.0)
    add("TraiDuong_Jars", "gh_barrel_jars_cluster", 36.2, 0.0, 14.5, 20.0)
    add("TraiDuong_WineHerb", "cm_wine_jars_and_herb_racks", 47.6, 0.0, 15.2, 0.0)
    add("TraiDuong_DryingRack", "gh_drying_rack", 46.8, 0.0, 10.5, 0.0)

    # Courtyard & Approach Stone Lanterns (SonMon lanterns on stone terrace inside VoidBlack_South)
    lantern_coords = [
        ("Lantern_SonMon_W", -5.8, 36.6),
        ("Lantern_SonMon_E", 1.8, 36.6),
        ("Lantern_Censer_W", -6.2, 16.0),
        ("Lantern_Censer_E", 2.2, 16.0),
        ("Lantern_Main_W", -10.5, 2.0),
        ("Lantern_Main_E", 6.5, 2.0),
        ("Lantern_NorthGate_W", -5.0, -21.2),
        ("Lantern_NorthGate_E", 1.0, -21.2),
        ("Lantern_EastGate_N", 29.8, 3.6),
        ("Lantern_EastGate_S", 29.8, 8.4),
        ("Lantern_DatMa_W", -26.8, -32.8),
        ("Lantern_DatMa_E", -21.2, -32.8),
    ]
    for lid, lx, lz in lantern_coords:
        add(lid, "cm_stone_lantern_post", lx, 0.0, lz, 0.0)

    # Dense Year-Round Outer Cliffs & Boulders (0 overlaps with walls/trees/lanterns, preserving North/East horizon specs)
    outer_cliffs = [
        ("CliffRim_N_0", "dtd_cliff_wall_mid", -48.5, -46.2, 8.0, 0.98),
        ("CliffRim_N_1", "dtd_cliff_wall_mid", -0.5, -47.2, -4.0, 0.92),
        ("CliffRim_N_ArenaW", "dtd_cliff_wall_mid", 12.5, -47.8, -2.0, 0.90),
        ("CliffRim_N_ArenaE", "dtd_cliff_wall_mid", 27.5, -47.6, 2.0, 0.90),
        ("CliffRim_N_ArenaNE", "dtd_coastal_boulder_a", 36.2, -46.5, -10.0, 0.88),
        ("CliffRim_N_2", "dtd_cliff_wall_mid", 44.5, -46.8, -8.0, 0.90),
        ("CliffRim_NE_RidgeMid", "dtd_cliff_wall_mid", 44.5, -34.2, -14.0, 0.82),
        ("CliffRim_NE_RidgeSeal", "dtd_coastal_boulder_b", 53.5, -34.5, -24.0, 0.82),
        ("CliffRim_NE_Ledge", "dtd_cliff_ledge_low", 36.2, -35.8, -18.0, 0.82),
        ("CliffRim_NE_Block", "dtd_coastal_boulder_a", 48.2, -27.5, -66.0, 0.82),
        ("CliffRim_NE_CornerSeal", "dtd_cliff_ledge_low", 56.6, -28.4, -84.0, 0.80),
        ("CliffRim_E_0", "dtd_cliff_ledge_low", 56.6, -23.5, -82.0, 0.88),
        ("CliffRim_E_NESeal", "dtd_coastal_boulder_b", 56.4, -15.5, -88.0, 0.84),
        ("CliffRim_E_MidN", "dtd_cliff_ledge_low", 56.6, -7.8, -86.0, 0.88),
        ("CliffRim_E_Edge2", "dtd_cliff_ledge_low", 56.2, -1.2, -88.0, 0.84),
        ("CliffRim_E_MidS", "dtd_cliff_ledge_low", 56.6, 5.8, -86.0, 0.88),
        ("CliffRim_E_1", "dtd_cliff_ledge_low", 56.4, 13.4, -90.0, 0.88),
        ("CliffRim_E_S2", "dtd_cliff_wall_mid", 57.2, 21.5, -90.0, 0.84),
        ("CliffRim_SE_0", "dtd_cliff_wall_mid", 46.2, 29.8, 4.0, 0.84),
        ("CliffRim_SE_1", "dtd_coastal_boulder_a", 35.5, 29.8, -18.0, 0.84),
        ("CliffRim_W_0", "dtd_coastal_boulder_a", -56.5, 11.5, 88.0, 0.90),
        ("CliffRim_W_1", "dtd_coastal_boulder_b", -56.2, 27.5, 72.0, 0.90),
        ("CliffRim_SW_0", "dtd_cliff_ledge_low", -44.2, 30.2, 12.0, 0.88),
        ("CliffRim_SW_1", "dtd_coastal_boulder_a", -38.8, 20.0, 18.0, 0.68),
        ("CliffRim_W_WallMid", "dtd_cliff_wall_mid", -48.5, 16.5, 16.0, 0.82),
        ("Boulder_WallW_0", "dtd_coastal_boulder_a", -35.8, -6.0, 20.0, 0.85),
        ("Boulder_WallW_1", "dtd_coastal_boulder_b", -36.0, 8.0, -32.0, 0.85),
        ("Boulder_WallW_2", "dtd_cliff_ledge_low", -42.5, -2.5, 42.0, 0.88),
        ("Boulder_SW_0", "dtd_coastal_boulder_a", -50.4, 25.6, 16.0, 0.74),
        ("Boulder_SW_1", "dtd_coastal_boulder_b", -35.2, 30.2, -16.0, 0.78),
        ("Boulder_SE_0", "dtd_coastal_boulder_b", 53.8, 28.5, -18.0, 0.80),
        ("Boulder_NE_0", "dtd_coastal_boulder_a", 43.2, -23.5, 24.0, 0.82),
    ]
    for cid, slot, cx, cz, rot, sc in outer_cliffs:
        add(cid, slot, cx, 0.0, cz, rot, sc, sc, sc)

    # Dense Year-Round Perimeter Trees (spaced clear of walls/cliffs, preserving N/E horizon counts)
    tree_spots = [
        ("Pine_SW_0", "cm_foliage_pine_ancient_a", -40.2, 26.8, 8.0, 0.66),
        ("Pine_SW_1", "cm_foliage_pine_ancient_b", -54.8, 21.5, -10.0, 0.80),
        ("Pine_SW_2", "cm_foliage_pine_ancient_a", -35.2, 24.4, -6.0, 0.66),
        ("Pine_SW_3", "cm_foliage_pine_ancient_b", -46.2, 24.4, 12.0, 0.70),
        ("Pine_W_Mid0", "cm_foliage_pine_ancient_a", -49.0, 7.8, 10.0, 0.88),
        ("Pine_W_Mid1", "cm_foliage_pine_ancient_b", -53.0, -10.5, -12.0, 0.88),
        ("Ginkgo_SW_0", "dtd_tree_ginkgo", -45.2, 21.4, 6.0, 0.88),
        ("Ginkgo_W_0", "dtd_tree_ginkgo", -40.5, 11.8, -8.0, 0.92),
        ("Ginkgo_W_1", "dtd_tree_ginkgo", -36.8, -9.2, 14.0, 0.92),
        ("Maple_W_0", "dtd_tree_maple", -36.5, 15.5, 10.0, 0.92),
        ("Maple_W_1", "dtd_tree_maple", -44.0, 5.5, -10.0, 0.94),
        ("Maple_W_2", "dtd_tree_maple", -52.5, 11.5, 12.0, 0.90),
        ("Peach_W_0", "dtd_tree_peach_blossom", -36.2, -1.5, 12.0, 0.92),
        ("Peach_SW_0", "dtd_tree_peach_blossom", -41.2, 23.0, -8.0, 0.86),
        ("Bamboo_W_0", "cm_foliage_bamboo_cluster", -35.8, -12.8, -10.0, 0.88),
        ("Bamboo_W_1", "cm_foliage_bamboo_cluster", -48.5, -6.5, 12.0, 0.86),
        ("Bamboo_SW_0", "cm_foliage_bamboo_cluster", -54.2, 3.5, -12.0, 0.84),
        ("Mulberry_SW_0", "cm_foliage_mulberry_tree", -51.2, 29.2, 10.0, 0.90),
        ("Mulberry_W_0", "cm_foliage_mulberry_tree", -40.2, 2.0, -10.0, 0.92),
        ("Pine_W_Edge0", "cm_foliage_pine_ancient_a", -55.5, -1.5, -14.0, 0.90),
        ("Pine_NW_Edge0", "cm_foliage_pine_ancient_a", -55.2, -36.5, 10.0, 1.00),
        ("Pine_NW_Edge1", "cm_foliage_pine_ancient_b", -55.2, -20.5, -10.0, 0.98),
        ("Ginkgo_NW_Rim", "dtd_tree_ginkgo", -42.8, -39.5, 10.0, 0.92),
        ("Bamboo_DatMa_W", "cm_foliage_bamboo_cluster", -34.8, -32.2, 16.0, 0.86),
        ("Bamboo_DatMa_E", "cm_foliage_bamboo_cluster", -15.5, -24.2, -14.0, 0.86),
        # North & NE forest (keeping z < -41, x in [10..36] >= 3 trees clear of cliffs!)
        ("Pine_ArenaRim_N2", "cm_foliage_pine_ancient_a", 14.5, -42.2, -6.0, 0.86),
        ("Ginkgo_ArenaRim_N", "dtd_tree_ginkgo", 24.0, -42.0, 8.0, 0.92),
        ("Maple_ArenaRim_N", "dtd_tree_maple", 30.2, -42.2, -10.0, 0.90),
        ("Bamboo_ArenaRim_N", "cm_foliage_bamboo_cluster", 34.8, -42.0, 6.0, 0.86),
        ("Pine_ArenaRim_E", "cm_foliage_pine_ancient_a", 34.2, -30.5, -16.0, 0.90),
        ("Maple_NE_0", "dtd_tree_maple", 35.0, -24.5, 12.0, 0.92),
        ("Ginkgo_NE_0", "dtd_tree_ginkgo", 41.8, -27.2, -8.0, 0.92),
        ("Peach_NE_0", "dtd_tree_peach_blossom", 50.8, -22.5, 14.0, 0.90),
        ("Bamboo_NE_0", "cm_foliage_bamboo_cluster", 40.5, -40.8, -8.0, 0.84),
        ("Pine_NE_1", "cm_foliage_pine_ancient_b", 53.5, -40.2, 8.0, 0.90),
        ("Mulberry_NE_0", "cm_foliage_mulberry_tree", 47.0, -41.0, -10.0, 0.92),
        # East rim strictly east of X=53.86 wall (keeping x > 54.5, z in [-26..18] >= 4 trees!)
        ("Pine_EastRim_N", "cm_foliage_pine_ancient_b", 56.0, -19.2, -8.0, 0.84),
        ("Maple_EastRim_0", "dtd_tree_maple", 55.9, -11.5, -8.0, 0.88),
        ("Ginkgo_EastWing", "dtd_tree_ginkgo", 55.9, -4.0, -10.0, 0.88),
        ("Peach_EastRim_Mid", "dtd_tree_peach_blossom", 55.9, 2.2, 8.0, 0.88),
        ("Ginkgo_EastRim_S", "dtd_tree_ginkgo", 55.9, 9.6, -8.0, 0.88),
        ("Bamboo_EastRim_0", "cm_foliage_bamboo_cluster", 58.2, 31.8, 8.0, 0.82),
        ("Pine_SE_0", "cm_foliage_pine_ancient_a", 31.8, 25.4, 10.0, 0.84),
        ("Pine_SE_1", "cm_foliage_pine_ancient_b", 40.8, 25.0, -8.0, 0.86),
        ("Maple_EastWing_S", "dtd_tree_maple", 50.2, 24.8, 12.0, 0.90),
        ("Peach_SE_0", "dtd_tree_peach_blossom", 36.2, 26.8, -6.0, 0.80),
    ]
    for tid, slot, tx, tz, rot, sc in tree_spots:
        add(tid, slot, tx, 0.0, tz, rot, sc, sc, sc)

    # Light pools
    point_lights = [
        {"id": f"Light_{lid}", "pos": [round(lx, 2), 1.6, round(lz, 2)], "color": "#ffbc62", "intensity": 4.8, "distance": 15.0}
        for lid, lx, lz in lantern_coords[:8]
    ]
    point_lights.append({"id": "Light_HauSon_Brazier", "pos": [-2.0, 1.8, 16.0], "color": "#ffad48", "intensity": 5.5, "distance": 18.0})
    point_lights.append({"id": "Light_Kitchen_Hearth", "pos": [40.2, 1.4, 14.2], "color": "#ff8d3b", "intensity": 5.0, "distance": 14.0})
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
        "vd_taiji_courtyard_decal",
        "vd_kiem_dai_platform",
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
        if slot in skip_slots:
            continue
        cx, _, cz = act["pos"]
        sx, _, sz = act["scale"]
        q = act["quat"]
        rot = math.degrees(2.0 * math.atan2(q[1], q[3]))
        if slot in ("tl_son_mon_gate", "vd_nam_nham_gate"):
            push_obb(cx, cz, rot, -5.2, -1.95, -2.0, 2.0)
            push_obb(cx, cz, rot, 1.95, 5.2, -2.0, 2.0)
            continue
        if slot in ("tl_temple_gate_arch", "vd_dao_gate_arch"):
            push_obb(cx, cz, rot, -3.15, -1.55, -0.60, 0.60)
            push_obb(cx, cz, rot, 1.55, 3.15, -0.60, 0.60)
            continue
        if slot == "tl_dat_ma_dong_arch":
            push_obb(cx, cz, rot, -4.65, -1.45, -2.95, 1.75)
            push_obb(cx, cz, rot, 1.45, 4.65, -2.95, 1.75)
            push_obb(cx, cz, rot, -2.15, 2.15, -3.35, -1.50)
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
        elif slot in ("tl_temple_wall_seg", "tl_temple_wall_short", "vd_dao_wall_seg", "vd_dao_wall_short"):
            push_obb(cx, cz, rot, mn[0] * sx - 0.16, mx[0] * sx + 0.16, -0.58 * sz, 0.58 * sz)
        else:
            pad = 0.16
            push_obb(cx, cz, rot, bmn[0] * sx - pad, bmx[0] * sx + pad, bmn[2] * sz - pad, bmx[2] * sz + pad)
    return polys


def build_instanced_batches(static_actors: Optional[Sequence[Dict[str, Any]]] = None) -> List[Dict[str, Any]]:
    rng = random.Random(20260401)
    actors_for_check = static_actors if static_actors is not None else build_static_actors()[0]
    solid_polys = _build_solid_actor_polys(
        actors_for_check,
        extra_boxes=(
            (27.60, 21.60, 56.50, 32.00),
            (53.40, -24.00, 56.50, 22.00),
            (45.50, -46.00, 56.50, -32.80),
            (46.80, -40.50, 56.50, -27.20),
            (11.50, -46.00, 36.50, -42.20),
            (-46.00, -46.00, -33.50, -41.50),
            (-34.00, -46.00, 5.00, -43.50),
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
    }

    def south_quat() -> List[float]:
        return rot_y_deg_to_quat(rng.uniform(-14.0, 14.0))

    def valid_tl_meadow(wx: float, wz: float) -> bool:
        if abs(wx) > 54.0 or wz < -43.4 or wz >= 31.2:
            return False
        if is_in_south_void(wx, wz) or is_flagstone_surface(wx, wz):
            return False
        if -50.5 <= wx <= -38.0 and -38.5 <= wz <= -13.5:
            return False
        if 11.5 <= wx <= 28.5 and -40.5 <= wz <= -23.5:
            return False
        if -6.5 <= wx <= 4.5 and -37.5 <= wz <= -27.5:
            return False
        if hits_solid(wx, wz):
            return False
        return True

    def try_push_shoulder(slot: str, wx: float, wz: float, q: List[float], sc: float) -> None:
        if not valid_tl_meadow(wx, wz):
            return
        batches[slot].append([round(wx, 2), 0.0, round(wz, 2), *q, sc, sc, sc])

    # Explicit perimeter & Hau Son Y-fork shoulder accents (zero sealed-pocket / solid-actor overlaps)
    shoulder_spots = [
        (-5.2, -23.5), (1.2, -23.5), (-6.8, -26.5), (3.0, -26.5),
        (-10.5, -24.8), (5.0, -25.8), (-16.2, -27.0), (8.2, -26.5),
        (10.8, -25.2), (10.8, -26.8), (10.6, -35.6), (10.8, -39.2),
        (14.5, -23.0), (20.0, -22.8), (25.5, -23.0), (29.2, -26.2),
        (29.4, -31.6), (29.2, -37.0), (16.5, -41.0), (24.0, -41.0),
        (-21.5, -29.0), (-27.0, -28.0), (-34.0, 4.0), (-34.5, 12.0),
        (-34.5, 24.0), (-34.5, -22.5), (-25.5, -22.2), (35.5, -26.5),
        (32.5, -22.5), (41.0, -22.5), (49.0, -22.0), (-42.0, 21.0), (-48.0, 14.0),
    ]
    for idx, (sx, sz) in enumerate(shoulder_spots):
        q = rot_y_deg_to_quat(rng.uniform(0.0, 360.0))
        try_push_shoulder("dtd_fern_cluster", sx, sz, q, 1.0)
        q2 = rot_y_deg_to_quat(rng.uniform(0.0, 360.0))
        try_push_shoulder("cm_ground_pebble_moss", sx + 0.6, sz + 0.4, q2, 0.9)
        try_push_shoulder("cm_wildflower_reed_b", sx - 0.5, sz - 0.3, south_quat(), 0.88)
        if idx % 2 == 0:
            try_push_shoulder("dtd_wildflower_tuft", sx + 0.35, sz - 0.25, south_quat(), 0.86)
        if idx % 3 == 0:
            try_push_shoulder("dtd_azalea_shrub", sx - 0.35, sz + 0.35, south_quat(), 0.84)
            try_push_shoulder("cm_wildflower_reed_a", sx + 0.15, sz + 0.45, south_quat(), 0.84)

    # Anchored outer monastery clusters: wall borders, cliff boulders, Hau Son rockery, and tree roots
    # (Leaves NW wilderness combat clearing & broad outer meadow grass clean and uncluttered!)
    wall_border_anchors = [
        (-33.4, -14.0), (-33.4, -2.0), (-33.4, 8.0), (-33.4, 18.0), (-33.4, 26.0),
        (-24.0, -20.2), (-14.0, -20.2), (6.0, -20.2), (18.0, -20.2),
        (30.0, -20.2), (40.0, -20.2), (48.0, -20.2),
    ]
    boulder_anchors = [
        (-9.5, -21.8), (5.5, -21.8), (-20.2, -27.2), (6.4, -25.2), (-27.2, -25.8),
        (9.6, -24.8), (15.6, -23.2), (24.4, -23.2), (30.8, -24.6),
        (-35.8, -6.0), (-36.0, 8.0), (-42.5, -2.5), (43.2, -23.5), (-35.2, 29.0),
    ]
    tree_anchors = [
        (-40.2, 26.8), (-35.2, 24.4), (-46.2, 24.4), (-49.0, 7.8), (-45.2, 21.4),
        (-40.5, 11.8), (-36.8, -9.2), (-36.5, 15.5), (-44.0, 5.5), (-36.2, -1.5),
        (-41.2, 23.0), (-35.8, -12.8), (-40.2, 2.0), (-34.8, -32.2), (-15.5, -24.2),
        (14.5, -40.8), (24.0, -40.8), (30.2, -40.8), (34.2, -30.5), (35.0, -24.5),
        (41.8, -27.2), (50.8, -22.5), (40.5, -39.5), (-51.2, 27.5),
    ]
    all_anchors = shoulder_spots + wall_border_anchors + boulder_anchors + tree_anchors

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
        rad = rng.uniform(1.00, 3.25)
        wx = ax + math.cos(ang) * rad
        wz = az + math.sin(ang) * rad
        if not valid_tl_meadow(wx, wz):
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
    """Build continuous OBB obstacles locking South Void, Hau Son fork island, outer pockets & tight Y<=2 buildings."""
    obs: List[Dict[str, Any]] = make_playable_border_obstacles(MAPPER)
    bbox_cache: Dict[str, Tuple[List[float], List[float]]] = {}
    base_bbox_cache: Dict[str, Tuple[List[float], List[float]]] = {}

    def add_obb_world(oid: str, cx: float, cz: float, rot: float, lx0: float, lx1: float, lz0: float, lz1: float) -> None:
        obs.append(make_world_poly_obs(oid, obb_corners(cx, cz, rot, lx0, lx1, lz0, lz1), MAPPER))

    # Hard-lock South Void (Z >= 31.5) & ALL 9 unreachable perimeter rock/wall pockets (0 isolated walkable islands)
    for oid, x0, z0, x1, z1 in (
        ("VoidBlock_S_W", -58.0, 31.5, -6.8, 48.0),
        ("VoidBlock_S_E", 2.8, 31.5, 58.0, 48.0),
        ("VoidBlock_S_C", -6.8, 37.8, 2.8, 48.0),
        ("RimSeal_SE", 27.60, 21.60, 56.50, 32.00),
        ("RimSeal_E_Strip", 53.60, -24.00, 56.50, 22.00),
        ("RimSeal_NE_Corner", 45.50, -46.00, 56.50, -32.80),
        ("RimSeal_NE_Pocket", 46.80, -40.50, 56.50, -27.20),
        ("RimSeal_N_ArenaLip", 11.50, -46.00, 36.50, -42.20),
        ("RimSeal_NW_Pocket", -46.00, -46.00, -33.50, -41.50),
        ("RimSeal_DatMa_N", -34.00, -46.00, 5.00, -43.50),
    ):
        obs.append(make_world_poly_obs(oid, ((x0, z0), (x1, z0), (x1, z1), (x0, z1)), MAPPER))

    # Hau Son Y-fork central divider island obstacle polygon forcing Left or Right branch detour
    obs.append(
        make_world_poly_obs(
            "HauSon_ForkDivider_Island",
            (
                (-2.0, -25.4),
                (-3.8, -26.6),
                (-7.8, -30.0),
                (-8.5, -38.0),
                (5.5, -38.0),
                (4.8, -30.0),
                (0.0, -26.6),
            ),
            MAPPER,
        )
    )

    non_blocking_decor = {
        "dtd_grass_tuft",
        "dtd_fern_cluster",
        "dtd_wildflower_tuft",
        "cm_wildflower_reed_a",
        "cm_wildflower_reed_b",
        "cm_ground_pebble_moss",
        "cm_hanging_cliff_vines",
        "dtd_azalea_shrub",
        "dtd_spring_rapeseed_patch",
    }

    # Gate wing colliders leaving center passage wide open!
    # Son Mon (-2, +32): wings at |lx| in [2.05..5.0], leaving [-1.90..+1.90] open
    for act in static_actors:
        slot = act["meshSlot"]
        aid = act["id"]
        cx, _, cz = act["pos"]
        sx, _, sz = act["scale"]
        q = act["quat"]
        rot = math.degrees(2.0 * math.atan2(q[1], q[3]))
        if slot in ("tl_son_mon_gate",):
            add_obb_world(f"{aid}_W", cx, cz, rot, -5.0, -2.05, -1.9, 1.9)
            add_obb_world(f"{aid}_E", cx, cz, rot, 2.05, 5.0, -1.9, 1.9)
            continue
        if slot == "tl_temple_gate_arch":
            add_obb_world(f"{aid}_W", cx, cz, rot, -3.0, -1.65, -0.45, 0.45)
            add_obb_world(f"{aid}_E", cx, cz, rot, 1.65, 3.0, -0.45, 0.45)
            continue
        if slot == "tl_dat_ma_dong_arch":
            # Left & right limestone cliffs + back cave wall, leaving forecourt z in [-1.5..+3.25] & cave mouth open!
            add_obb_world(f"{aid}_CliffW", cx, cz, rot, -4.5, -1.55, -2.8, 1.6)
            add_obb_world(f"{aid}_CliffE", cx, cz, rot, 1.55, 4.5, -2.8, 1.6)
            add_obb_world(f"{aid}_Back", cx, cz, rot, -2.0, 2.0, -3.2, -1.6)
            continue
        if slot in non_blocking_decor:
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
        elif slot in ("tl_temple_wall_seg", "tl_temple_wall_short"):
            add_obb_world(aid, cx, cz, rot, mn[0] * sx, mx[0] * sx, -0.42 * sz, 0.42 * sz)
        elif slot in (
            "tl_dai_hung_bao_dien",
            "tl_duong_vien_hall",
            "tl_tang_kinh_cac",
            "tl_tang_xa_wing",
            "tl_bep_trai_duong",
            "tl_bell_drum_tower",
        ):
            # Tight Y<=2.0m masonry/step footprint (shrinks Tower_ChungLau/CoLau -0.68m/side off roof overhang!)
            add_obb_world(aid, cx, cz, rot, bmn[0] * sx, bmx[0] * sx, bmn[2] * sz, bmx[2] * sz)
        else:
            add_obb_world(aid, cx, cz, rot, bmn[0] * sx, bmx[0] * sx, bmn[2] * sz, bmx[2] * sz)
    return obs
