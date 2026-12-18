#!/usr/bin/env python3
"""
Build Map 3: `town_lac_duong` (`town_lac_duong`, 104 x 80 m -> 4784 x 2282 px @ 46.0x28.52 px/m).
Generates:
  1. public/assets/ws3d/original_zones/town_lac_duong/{landscape.glb,scene.json,heightfield.json,splat.png}
  2. src/data/maps/town_lac_duong.bundle.json & src/data/maps/lacDuongZoneManifest.ts
  3. public/assets/ws3d/maps/town_lac_duong/scene3d.json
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

ZONE_ID = "town_lac_duong"
SLUG = "town_lac_duong"

WORLD_MIN_X = -52.0
WORLD_MAX_X = 52.0
WORLD_MIN_Z = -40.0
WORLD_MAX_Z = 40.0
WORLD_W = 104.0
WORLD_D = 80.0
ZONE_W_PX = 4784
ZONE_H_PX = 2282

# Center (0,0) -> (2392, 1141); Spawn (0, 2.5) -> (2392, 1212)
SPAWN_WX = 0.0
SPAWN_WZ = 2.5
SAFE_SPAWN_PX = (2392, 1212)

MAPPER = utils.ZoneCoordMapper(
    world_min_x=WORLD_MIN_X,
    world_max_x=WORLD_MAX_X,
    world_min_z=WORLD_MIN_Z,
    world_max_z=WORLD_MAX_Z,
    playable_min_x=-46.0,
    playable_max_x=46.0,
    playable_min_z=-33.0,
    playable_max_z=33.0,
    zone_w_px=ZONE_W_PX,
    zone_h_px=ZONE_H_PX,
    spawn_wx=SPAWN_WX,
    spawn_wz=SPAWN_WZ,
    safe_spawn_x=SAFE_SPAWN_PX[0],
    safe_spawn_y=SAFE_SPAWN_PX[1],
)
MAPPER.validate_margin()

# Elevated North Imperial Yamen Terrace (+1.8m for wz <= -13.5) & 3 Carved 3D Stairways (-7.5 -> -13.5)
TERRACE_EDGE_Z = -13.5
TERRACE_Y = 1.8
STAIR_Z_START = -7.5
STAIR_Z_END = -13.5
STAIR_SPECS: Sequence[Tuple[str, float, float, float]] = (
    ("West", -23.0, 2.5, 3.1),
    ("Center", 0.0, 4.5, 5.1),
    ("East", 23.0, 2.5, 3.1),
)
STAIR_SCHEDULE: Sequence[Tuple[str, float, float, float, float]] = (
    ("landing", -7.5, -8.3, 0.0, 0.0),
    ("flight", -8.3, -10.5, 0.0, 0.9),
    ("landing", -10.5, -11.3, 0.9, 0.9),
    ("flight", -11.3, -13.5, 0.9, 1.8),
)

# Imperial Garden Canal running East-West at wz=13.0, x in [-38..+38], spanned by 3 N-S stone bridges
WATER_SURFACE_Y = -0.22
CANAL_CENTER_Z = 13.0
CANAL_HALF_W = 2.15
CANAL_FEATHER = 0.75
CANAL_MIN_X = -38.0
CANAL_MAX_X = 38.0

BRIDGE_XS = (-24.0, 0.0, 24.0)
BRIDGE_WY = -0.78
BRIDGE_WZ = CANAL_CENTER_Z
BRIDGE_SCALE = (1.06, 1.0, 1.04)
BRIDGE_DECK_HALF_Z = 3.55
BRIDGE_DECK_HALF_X = 1.50

# Two City Gate Portals (West & East City Gates along Grand Avenue wz=2.0)
PORTAL_WEST_WX, PORTAL_WEST_WZ = -43.5, 2.0
PORTAL_EAST_WX, PORTAL_EAST_WZ = 43.5, 2.0

# Open Cobblestone Plaza Relay (MAP10-BUG-02 zero roof occlusion)
RELAY_POS = (34.5, 4.8)

# Two Contested Capital Resource Nodes
METAL_NODE_POS = (-38.0, 28.0)
EARTH_NODE_POS = (38.0, 28.0)

# Exact 10 Canonical Functional NPCs (same IDs, roles, nameKeys, dialogKeys, professions)
NPC_SPECS = [
    {"npcId": "npc_lac_duong_magistrate", "nameKey": "npc.lac_duong_magistrate.name", "role": "magistrate", "dialogKey": "npc.lac_duong_magistrate.dialog", "wx": 0.0, "wz": -17.4, "radius": 110},
    {"npcId": "npc_lac_duong_merchant", "nameKey": "npc.lac_duong_merchant.name", "role": "merchant", "dialogKey": "npc.lac_duong_merchant.dialog", "wx": -34.5, "wz": -2.2, "radius": 110},
    {"npcId": "npc_lac_duong_breakthrough_gate", "nameKey": "npc.lac_duong_breakthrough_gate.name", "role": "breakthrough_gate", "dialogKey": "npc.lac_duong_breakthrough_gate.dialog", "wx": -23.0, "wz": -17.4, "radius": 120},
    {"npcId": "npc_lac_duong_beggar_intel", "nameKey": "npc.lac_duong_beggar_intel.name", "role": "beggar_intel", "dialogKey": "npc.lac_duong_beggar_intel.dialog", "wx": 23.5, "wz": -17.4, "radius": 110},
    {"npcId": "npc_lac_duong_escort", "nameKey": "npc.lac_duong_escort.name", "role": "profession_master", "professionElement": "earth", "dialogKey": "npc.lac_duong_escort.dialog", "wx": 34.5, "wz": -2.2, "radius": 110},
    {"npcId": "npc_lac_duong_master_metal", "nameKey": "npc.master_metal.name", "role": "profession_master", "professionElement": "metal", "dialogKey": "npc.master_metal.dialog", "wx": -32.0, "wz": 27.4, "radius": 100},
    {"npcId": "npc_lac_duong_master_wood", "nameKey": "npc.master_wood.name", "role": "profession_master", "professionElement": "wood", "dialogKey": "npc.master_wood.dialog", "wx": -16.0, "wz": 27.6, "radius": 100},
    {"npcId": "npc_lac_duong_master_water", "nameKey": "npc.master_water.name", "role": "profession_master", "professionElement": "water", "dialogKey": "npc.master_water.dialog", "wx": 0.0, "wz": 27.8, "radius": 100},
    {"npcId": "npc_lac_duong_master_fire", "nameKey": "npc.master_fire.name", "role": "profession_master", "professionElement": "fire", "dialogKey": "npc.master_fire.dialog", "wx": 16.0, "wz": 27.6, "radius": 100},
    {"npcId": "npc_lac_duong_master_earth", "nameKey": "npc.master_earth.name", "role": "profession_master", "professionElement": "earth", "dialogKey": "npc.master_earth.dialog", "wx": 32.0, "wz": 27.6, "radius": 100},
]


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / ((edge1 - edge0) or 1e-6)))
    return t * t * (3.0 - 2.0 * t)


def stair_for_wx(wx: float) -> Optional[Tuple[str, float, float, float]]:
    for label, cx, hw, cw in STAIR_SPECS:
        if cx - cw <= wx <= cx + cw:
            return (label, cx, hw, cw)
    return None


def classify_region(wx: float, wz: float) -> str:
    st = stair_for_wx(wx)
    if st is not None and STAIR_Z_END < wz <= STAIR_Z_START:
        _, cx, hw, _ = st
        return "stair" if abs(wx - cx) <= hw else "stair_curb"
    if wz <= TERRACE_EDGE_Z:
        return "terrace"
    return "ground"


def stair_y(wz: float) -> float:
    if wz >= STAIR_Z_START:
        return 0.0
    if wz <= STAIR_Z_END:
        return TERRACE_Y
    for _kind, z_hi, z_lo, y_lo, y_hi in STAIR_SCHEDULE:
        if z_lo <= wz <= z_hi:
            if abs(y_hi - y_lo) < 1e-6:
                return y_lo
            t = max(0.0, min(1.0, (z_hi - wz) / (z_hi - z_lo)))
            return y_lo + (y_hi - y_lo) * t
    return TERRACE_Y


def stair_step_top_y(wz: float) -> float:
    if wz >= -8.3:
        return 0.0
    if wz <= STAIR_Z_END:
        return TERRACE_Y
    for kind, z_hi, z_lo, y_lo, y_hi in STAIR_SCHEDULE:
        if z_lo <= wz <= z_hi:
            if kind == "landing":
                return y_lo
            idx = min(4, max(0, int((z_hi - wz) / ((z_hi - z_lo) / 5.0))))
            return y_lo + (idx + 1) * ((y_hi - y_lo) / 5.0)
    return TERRACE_Y


def canal_dist(wx: float, wz: float) -> float:
    clamped_x = max(CANAL_MIN_X, min(CANAL_MAX_X, wx))
    return math.hypot(wx - clamped_x, wz - CANAL_CENTER_Z)


def canal_bed_y(wx: float, wz: float, base_h: float) -> float:
    d = canal_dist(wx, wz)
    if d >= CANAL_HALF_W + CANAL_FEATHER:
        return base_h
    w = 1.0 - _smoothstep(max(0.5, CANAL_HALF_W * 0.55), CANAL_HALF_W + CANAL_FEATHER, d)
    return round(base_h * (1.0 - w) + (-0.95) * w, 4)


def bridge_deck_y(wz: float) -> float:
    return 0.04


def on_any_bridge(wx: float, wz: float) -> Optional[float]:
    if BRIDGE_WZ - BRIDGE_DECK_HALF_Z <= wz <= BRIDGE_WZ + BRIDGE_DECK_HALF_Z:
        for bx in BRIDGE_XS:
            if bx - BRIDGE_DECK_HALF_X <= wx <= bx + BRIDGE_DECK_HALF_X:
                return bx
    return None


def sample_terrain_mesh_height(wx: float, wz: float) -> float:
    reg = classify_region(wx, wz)
    if reg in ("stair", "stair_curb"):
        return stair_y(wz)
    if reg == "terrace":
        return TERRACE_Y
    return round(canal_bed_y(wx, wz, 0.0), 4)


def sample_height(wx: float, wz: float) -> float:
    if on_any_bridge(wx, wz) is not None:
        return round(max(bridge_deck_y(wz), canal_bed_y(wx, wz, 0.0)), 4)
    return sample_terrain_mesh_height(wx, wz)


def is_grand_avenue(wx: float, wz: float) -> bool:
    """Crisp bluestone avenue reserved strictly for Main E-W Grand Avenue and major N-S junctions."""
    # Main E-W Grand Avenue (West Gate <-> East Gate)
    if -48.0 <= wx <= 48.0 and -0.5 <= wz <= 4.8:
        return True
    # Central N-S Axis Ceremonial Avenue (Yamen terrace approach <-> Stairs <-> Central Canal Bridge)
    if -4.5 <= wx <= 4.5 and -21.0 <= wz <= 10.6:
        return True
    # West & East Terrace Stair Junction Spurs
    if (-25.5 <= wx <= -20.5 or 20.5 <= wx <= 25.5) and -8.3 <= wz <= -0.5:
        return True
    # West & East Canal Bridge Junction Spurs
    if (-25.8 <= wx <= -22.2 or 22.2 <= wx <= 25.8) and 4.8 <= wz <= 10.6:
        return True
    return False


def is_town_courtyard(wx: float, wz: float) -> bool:
    """Uniform slate town terrace & general plaza floor (North Terrace, shop aprons, Craft Quarter)."""
    if wz <= TERRACE_EDGE_Z:
        return -46.0 <= wx <= 46.0 and wz >= -33.0 and not is_grand_avenue(wx, wz)
    if TERRACE_EDGE_Z < wz <= 31.2 and -42.0 <= wx <= 42.0:
        return not is_grand_avenue(wx, wz)
    return False


def is_stone_paving(wx: float, wz: float) -> bool:
    reg = classify_region(wx, wz)
    if reg in ("stair", "stair_curb"):
        return True
    return is_grand_avenue(wx, wz) or is_town_courtyard(wx, wz)


def sample_splat_rgba(wx: float, wz: float) -> Tuple[int, int, int, int]:
    d_can = canal_dist(wx, wz)
    if d_can < CANAL_HALF_W + CANAL_FEATHER + 0.4:
        peb_w = 1.0 - _smoothstep(max(0.5, CANAL_HALF_W * 0.65), CANAL_HALF_W + CANAL_FEATHER + 0.4, d_can)
        a_val = int(max(48, min(228, round(48 + peb_w * 180))))
        r_val = max(0, 255 - a_val)
        return (r_val, 0, 0, a_val)
    if is_stone_paving(wx, wz):
        return (20, 0, 234, 12)
    # Pure Song-Ming garden turf meadow outside stone paving (G=0 prevents Bayer dirt speckling)
    return (255, 0, 0, 8)


def build_landscape_glb_in_blender() -> None:
    zone_dir = utils.ORIGINAL_ZONES_ROOT / SLUG
    out_glb = zone_dir / "landscape.glb"

    Builder = utils.make_blender_landscape_builder([
        ("mat_paving_avenue_bluestone", "gh_bluestone_avenue.png", 0.86),
        ("mat_paving_courtyard_slate", "gh_courtyard_slate.png", 0.88),
        ("mat_turf_garden", "dtd_meadow_grass.png", 0.94),
        ("mat_cliff_canal_masonry", "gh_seawall_stone.png", 0.90),
        ("mat_void_black", "", 1.0),
    ])
    b = Builder()

    bx = [
        -52.0, -46.0, -42.0, -34.0, -26.1, -25.8, -25.5, -22.2, -20.5, -19.9,
        -12.0, -5.1, -4.5, 0.0, 4.5, 5.1, 12.0,
        19.9, 20.5, 22.2, 25.5, 25.8, 26.1, 34.0, 42.0, 46.0, 52.0,
    ]
    bz = [
        -40.0, -33.0, -24.0, -21.0, -18.0, -13.5, -11.3, -10.5, -8.3, -7.5,
        -0.5, 4.8, 10.6, 13.0, 15.4, 17.2, 23.0, 31.2, 40.0,
    ]

    stair_z_breaks = sorted({
        STAIR_Z_END, STAIR_Z_START,
        *[round(z_lo, 5) for _, _, z_lo, _, _ in STAIR_SCHEDULE],
        *[round(z_hi - (i / 5.0) * (z_hi - z_lo), 5) for k, z_hi, z_lo, _, _ in STAIR_SCHEDULE if k == "flight" for i in range(1, 5)],
    })

    for x0, x1 in zip(bx[:-1], bx[1:]):
        cx = 0.5 * (x0 + x1)
        for z0, z1 in zip(bz[:-1], bz[1:]):
            cz = 0.5 * (z0 + z1)
            reg = classify_region(cx, cz)
            if reg in ("stair", "stair_curb"):
                continue

            if reg == "terrace":
                if is_grand_avenue(cx, cz):
                    mat_i = 0
                elif is_town_courtyard(cx, cz):
                    mat_i = 1
                else:
                    mat_i = 2
            elif canal_dist(cx, cz) < CANAL_HALF_W + CANAL_FEATHER:
                mat_i = 3
            elif is_grand_avenue(cx, cz):
                mat_i = 0
            elif is_town_courtyard(cx, cz):
                mat_i = 1
            else:
                mat_i = 2

            step = 1.6 if canal_dist(cx, cz) < 4.8 else 3.2
            b.emit_ground_quad(
                x0, x1, z0, z1, sample_terrain_mesh_height, mat_i,
                step_x=step, step_z=step,
            )

    # 3 Carved 3D North Terrace Stepped Stone Stairways (Y=0 -> +1.8m)
    for _, cx, hw, cw in STAIR_SPECS:
        sx0, sx1 = cx - hw, cx + hw
        cx0_l, cx1_r = cx - cw, cx + cw
        for kind, z_hi, z_lo, y_lo, y_hi in STAIR_SCHEDULE:
            if kind == "flight":
                b.emit_stepped_stair_z(sx0, sx1, z_hi, z_lo, y_lo, y_hi, 5, mat_tread=0, mat_nosing=1, mat_riser=3)
                for cxa, cxb in ((cx0_l, sx0), (sx1, cx1_r)):
                    b.emit_stepped_stair_z(cxa, cxb, z_hi, z_lo, y_lo, y_hi, 5, mat_tread=1, mat_nosing=1, mat_riser=3)
            else:
                b.emit_ground_quad(cx0_l, cx1_r, z_lo, z_hi, lambda _x, _z, y0=y_lo: y0, 0, step_x=1.5, step_z=1.2)
        # Stair cheek side walls cleanly enclosing the stairs inside [STAIR_Z_END..STAIR_Z_START]
        for wall_x in (cx0_l, cx1_r):
            p_start, p_end = ((wall_x, STAIR_Z_END), (wall_x, STAIR_Z_START)) if wall_x < cx else ((wall_x, STAIR_Z_START), (wall_x, STAIR_Z_END))
            b.emit_vertical_wall(
                p_start, p_end,
                lambda _x, _z: 0.0,
                lambda _x, z: stair_step_top_y(z),
                3, breaks_z=stair_z_breaks, midpoint_top=True,
            )

    # Terrace Masonry Retaining Wall along Z = -13.5 outside the 3 stair openings
    for x0, x1 in ((-52.0, -26.1), (-19.9, -5.1), (5.1, 19.9), (26.1, 52.0)):
        b.emit_vertical_wall(
            (x0, TERRACE_EDGE_Z), (x1, TERRACE_EDGE_Z),
            lambda _x, _z: 0.0,
            lambda _x, _z: TERRACE_Y,
            3, breaks_x=bx,
        )

    # VoidBlack outer skirt framing E/W/N/S perimeter cleanly
    for p0, p1, brk in (
        ((-52.0, 40.0), (52.0, 40.0), bx),
        ((52.0, 40.0), (52.0, -40.0), bz),
        ((52.0, -40.0), (-52.0, -40.0), bx),
        ((-52.0, -40.0), (-52.0, 40.0), bz),
    ):
        b.emit_vertical_wall(
            p0, p1, lambda _x, _z: -2.2,
            lambda x, z: sample_terrain_mesh_height(max(-51.9, min(51.9, x)), max(-39.9, min(39.9, z))),
            4,
            breaks_x=brk if abs(p0[1] - p1[1]) < 1e-4 else (),
            breaks_z=brk if abs(p0[0] - p1[0]) < 1e-4 else (),
        )

    sz = b.finalize_and_export("LacDuongThanh_Landscape", out_glb)
    print(f"Exported {out_glb} ({sz} bytes)")


def _fx_anchor_spec(slot: str) -> Optional[Tuple[str, float, float, bool]]:
    return {
        "cl_campfire_logs": ("fire/campfire-flame", 0.14, 0.56, False),
        "cl_brazier_low": ("fire/brazier-flame", 0.64, 0.42, False),
        "cl_brazier_tall": ("fire/brazier-flame", 1.98, 0.45, False),
        "gh_lantern_pole": ("fire/lantern-flame", 2.08, 0.30, True),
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

    # 1. Fortified Imperial City Walls & West / East Gatehouses
    add("Gate_West_LacDuong", "gh_city_gatehouse", -48.0, 0.0, 2.0, 90.0)
    add("Gate_East_LacDuong", "gh_city_gatehouse", 48.0, 0.0, 2.0, -90.0)
    for wx in (-40.0, -28.0, -16.0, -4.0, 8.0, 20.0, 32.0, 42.0):
        add(f"CityWall_N_{int(wx)}", "gh_city_wall_segment", wx, TERRACE_Y, -34.2, 0.0)
    # Low carved stone parapet along South rim keeps 5 Five-Element Craft Masters unobscured by south wall height
    for sbx in range(-44, 46, 4):
        add(f"SouthParapet_{sbx}", "gh_stone_balustrade", float(sbx), 0.0, 34.2, 0.0)
    for wz in (-26.0, -14.0, 14.0, 26.0):
        add(f"CityWall_W_{int(wz)}", "gh_city_wall_segment", -47.2, ground_y(-47.2, wz), wz, 90.0)
        add(f"CityWall_E_{int(wz)}", "gh_city_wall_segment", 47.2, ground_y(47.2, wz), wz, 90.0)
    for tag, px, pz in (("NW", -47.2, -34.2), ("NE", 47.2, -34.2), ("SW", -47.2, 34.2), ("SE", 47.2, 34.2)):
        add(f"CityCorner_{tag}", "gh_wall_corner_pier", px, ground_y(px, pz), pz, 0.0)

    # 2. North Imperial Terrace (+1.8m): Yamen Hall, Breakthrough Pavilion, Beggar Intel Outpost & Flanking Wing Halls
    add("Yamen_Imperial_Hall", "ld_imperial_yamen_hall", 0.0, TERRACE_Y, -25.2, 0.0)
    add("Breakthrough_Pavilion", "gh_breakthrough_pavilion", -23.0, TERRACE_Y, -23.5, 0.0)
    add("SwordStele_Terrace", "gh_sword_stele", -18.2, TERRACE_Y, -21.2, 12.0)
    add("Beggar_Outpost_East", "gh_beggar_alley_outpost", 23.5, TERRACE_Y, -23.5, 0.0)
    add("ImperialWing_West", "cm_song_wing_hall", -36.5, TERRACE_Y, -24.5, 0.0)
    add("ImperialWing_East", "cm_song_wing_hall", 36.5, TERRACE_Y, -24.5, 0.0)
    add("BellDrum_Terrace_W", "tl_bell_drum_tower", -11.5, TERRACE_Y, -26.5, 0.0)
    add("BellDrum_Terrace_E", "tl_bell_drum_tower", 11.5, TERRACE_Y, -26.5, 0.0)

    # Orthogonal Peony Planters & Deciduous Planters framing Terrace Court
    add("Peony_Terrace_W", "ld_peony_planter", -6.8, TERRACE_Y, -16.4, 0.0)
    add("Peony_Terrace_E", "ld_peony_planter", 6.8, TERRACE_Y, -16.4, 0.0)
    add("Planter_Terrace_Ginkgo_W", "gh_planter_ginkgo", -14.2, TERRACE_Y, -17.2, 0.0)
    add("Planter_Terrace_Ginkgo_E", "gh_planter_ginkgo", 14.2, TERRACE_Y, -17.2, 0.0)

    # Terrace Balustrades + 3 Carved Stone Stairway Cheek Balustrades
    for idx, (bx0, bx1) in enumerate(((-44.0, -28.0), (-18.0, -7.0), (7.0, 18.0), (28.0, 44.0))):
        mx = 0.5 * (bx0 + bx1)
        steps = max(1, int(round((bx1 - bx0) / 4.2)))
        for bi in range(steps):
            xp = bx0 + (bi + 0.5) * ((bx1 - bx0) / steps)
            add(f"TerraceBal_{idx}_{bi}", "vd_marble_balustrade", xp, TERRACE_Y, TERRACE_EDGE_Z + 0.35, 0.0)
            if bi == steps // 2:
                add(f"TerraceLamp_{idx}", "gh_lantern_pole", mx, TERRACE_Y, TERRACE_EDGE_Z - 1.2, 0.0)

    for label, cx, _hw, cw in STAIR_SPECS:
        for fi, (kind, z_hi, z_lo, y_lo, _y_hi) in enumerate(STAIR_SCHEDULE):
            zc = round(0.5 * (z_hi + z_lo), 3)
            span = z_hi - z_lo
            for side_tag, sx_pos in (("W", cx - cw + 0.25), ("E", cx + cw - 0.25)):
                if kind == "flight":
                    add(f"StairBal_{label}_{fi}_{side_tag}", "vd_stair_balustrade_5", sx_pos, y_lo, zc, 90.0, round(span / 3.5, 4), 1.0, 1.0)
                elif z_hi < -7.6:
                    add(f"LandBal_{label}_{fi}_{side_tag}", "gh_stone_balustrade", sx_pos, y_lo, zc, 90.0, round(span / 4.0, 4), 1.0, 1.0)

    point_lights.append({"id": "Light_Imperial_Yamen", "pos": [0.0, 4.4, -18.5], "color": "#ffbc62", "intensity": 6.4, "distance": 20.0, "dayIntensityScale": 0.0})

    # 3. Main Imperial Avenue: Twin Paifang Arches, Mercantile Halls, Open Relay Plaza & Planters
    add("Paifang_Avenue_West", "ld_grand_paifang_arch", -18.0, 0.0, 2.0, 90.0)
    add("Paifang_Avenue_East", "ld_grand_paifang_arch", 18.0, 0.0, 2.0, 90.0)

    add("Guild_Merchant_Hall", "gh_merchant_guild_hall", -34.5, 0.0, -8.2, 0.0)
    add("Shop_North_Courtyard", "gh_courtyard_house_1f", -12.5, 0.0, -8.2, 0.0)
    add("Shop_North_Brocade", "gh_shophouse_2f", 12.5, 0.0, -8.2, 0.0)
    add("Hall_Escort_North", "gh_lakeside_teahouse", 34.5, 0.0, -8.2, 0.0)
    add("Banner_Escort_Avenue", "gh_escort_banner_post", 28.4, 0.0, -2.5, 0.0)

    # Open Cobblestone Relay Plaza at (34.5, 4.8) — ZERO roof occlusion!
    add("Relay_Carriage_LD", "cl_relay_carriage", 37.8, 0.0, 7.6, -24.0)
    add("Relay_Horse_LD", "cl_relay_horse", 33.4, 0.0, 7.8, 18.0)
    add("Relay_Signpost_LD", "cl_road_signpost", 31.6, 0.0, 6.2, -12.0)
    add("Relay_Trough_LD", "cl_horse_trough", 30.8, 0.0, 9.0, 0.0)

    # Avenue Lanterns (symmetric in inter-building & bridge gaps) + Orthogonal Peony & Deciduous Planters
    for lx in (-41.5, -27.2, -18.2, -6.5, 6.5, 18.2, 27.2):
        add(f"Lamp_Avenue_N_{int(round(lx * 10))}", "gh_lantern_pole", lx, 0.0, -4.0, 0.0)
    for lx in (-41.5, -27.2, -18.2, -3.5, 3.5, 18.2, 27.2):
        add(f"Lamp_Avenue_S_{int(round(lx * 10))}", "gh_lantern_pole", lx, 0.0, 6.2, 180.0)
    add("Peony_Ave_W", "ld_peony_planter", -9.5, 0.0, -2.2, 0.0)
    add("Peony_Ave_E", "ld_peony_planter", 9.5, 0.0, -2.2, 0.0)
    add("Planter_Ave_Peach_W", "gh_planter_peach", -41.5, 0.0, -1.8, 0.0)
    add("Planter_Ave_Willow_W", "gh_planter_willow", -41.5, 0.0, 7.2, 0.0)
    point_lights.append({"id": "Light_Central_Avenue", "pos": [0.0, 2.8, 2.0], "color": "#ffbc62", "intensity": 6.2, "distance": 20.0, "dayIntensityScale": 0.0})
    point_lights.append({"id": "Light_West_Merchant", "pos": [-34.5, 2.6, -2.5], "color": "#ffbc62", "intensity": 5.4, "distance": 16.0, "dayIntensityScale": 0.0})
    point_lights.append({"id": "Light_East_Escort", "pos": [34.5, 2.6, 2.5], "color": "#ffbc62", "intensity": 5.4, "distance": 16.0, "dayIntensityScale": 0.0})

    # 4. Grand Canal Bridges & Balustrades (WZ=13.0) + 6 North Canal Market Stalls (WZ=7.6, rot=180 facing North)
    for b_idx, bx in enumerate(BRIDGE_XS):
        add(f"Bridge_Canal_{b_idx}", "cm_flat_stone_bridge", bx, BRIDGE_WY, BRIDGE_WZ, 90.0, *BRIDGE_SCALE)

    # North & South canal stone balustrades cleanly skipping bridges
    for rx0, rx1 in ((-36.0, -26.5), (-21.0, -2.5), (2.5, 21.0), (26.5, 36.0)):
        seg_n = max(1, int(round((rx1 - rx0) / 4.2)))
        for si in range(seg_n):
            rxp = rx0 + (si + 0.5) * ((rx1 - rx0) / seg_n)
            add(f"CanalRail_N_{int(rx0)}_{si}", "gh_stone_balustrade", rxp, 0.0, CANAL_CENTER_Z - 2.6, 0.0)
            add(f"CanalRail_S_{int(rx0)}_{si}", "gh_stone_balustrade", rxp, 0.0, CANAL_CENTER_Z + 2.6, 180.0)

    stalls = (
        ("Stall_LD_Silk", "gh_market_stall_silk", -31.5),
        ("Stall_LD_Tea", "gh_market_stall_tea", -15.5),
        ("Stall_LD_Porcelain", "gh_market_stall_porcelain", -7.5),
        ("Stall_LD_Herbs", "gh_market_stall_herbs", 7.5),
        ("Stall_LD_Noodle", "gh_market_stall_noodle", 15.5),
        ("Stall_LD_Produce", "gh_market_stall_produce", 29.0),
    )
    for sid, sslot, sx in stalls:
        add(sid, sslot, sx, 0.0, 7.4, 180.0)

    # 5. South Five-Element Craft Quarter (Workshops at Z~22 facing South -> 5 Masters at Z~27.6 in bright open plaza!)
    # Metal Forging Court (-32, 22 -> Master -32, 27.4)
    add("Craft_Metal_Forge", "cm_open_stone_forge", -32.0, 0.0, 21.8, 0.0)
    m_hearth_y = add("Craft_Metal_Anvil", "dtd_small_anvil_hearth", -28.4, 0.0, 25.2, -18.0)
    add("Craft_Metal_Ore", "dtd_ore_vein_outcrop", -40.2, 0.0, 26.8, 16.0, 0.90, 0.90, 0.90)
    add("Craft_Metal_Tools", "cm_forge_tools_kit", -35.6, 0.0, 24.4, 0.0)
    hearth_zones.append({"wx": -28.4, "wy": m_hearth_y, "wz": 25.2, "radiusM": 4.2})

    # Wood & Silk Carpentry (-16, 22 -> Master -16, 27.6)
    add("Craft_Wood_Workshop", "gh_artisan_workshop", -16.0, 0.0, 22.0, 0.0)
    add("Craft_Wood_Logs", "cl_logpile", -10.4, 0.0, 25.4, 12.0)
    add("Planter_Craft_Pine", "gh_planter_pine", -21.2, 0.0, 29.8, 0.0)

    # Water Apothecary & Winery (0, 22 -> Master 0, 27.8)
    add("Craft_Water_Hall", "cm_song_main_hall", 0.0, 0.0, 22.0, 0.0)
    add("Craft_Water_Tray", "cm_apothecary_herb_tray", -5.6, 0.0, 26.2, 0.0)
    add("Craft_Water_Wine", "cm_wine_jars_and_herb_racks", 5.6, 0.0, 26.2, 0.0)
    add("Planter_Craft_Bamboo", "gh_planter_bamboo", -9.0, 0.0, 29.8, 0.0)

    # Fire Alchemy Pavilion (+16, 21.8 -> Master +16, 27.6)
    add("Craft_Fire_Shop", "gh_shophouse_1f_awning", 16.0, 0.0, 21.8, 0.0)
    add("Craft_Fire_Alchemy", "dtd_y_thuat_lo_dan", 20.4, 0.0, 25.8, 0.0)
    f_brz_y = add("Craft_Fire_Brazier", "cl_brazier_tall", 11.8, 0.0, 25.8, 0.0)
    hearth_zones.append({"wx": 11.8, "wy": f_brz_y, "wz": 25.8, "radiusM": 4.2})

    # Earth Escort Depot (+32, 21.8 -> Master +32, 27.6)
    add("Craft_Earth_Depot", "gh_shophouse_1f", 32.0, 0.0, 21.8, 0.0)
    add("Craft_Earth_Crates", "cl_crate_cluster", 40.5, 0.0, 26.6, 0.0)
    add("Craft_Earth_Sacks", "cl_sacks", 28.2, 0.0, 25.6, 12.0)
    add("Lamp_Craft_W", "gh_lantern_pole", -24.0, 0.0, 26.5, 0.0)
    add("Lamp_Craft_Mid", "gh_lantern_pole", -7.2, 0.0, 28.5, 0.0)
    add("Lamp_Craft_E", "gh_lantern_pole", 24.0, 0.0, 26.5, 0.0)
    point_lights.append({"id": "Light_South_Craft", "pos": [0.0, 2.6, 27.2], "color": "#ffbc62", "intensity": 5.8, "distance": 24.0, "dayIntensityScale": 0.0})

    # 6. Deciduous Specimen Trees in Palace Garden Corners (supports 4 seasons + wind sway)
    for tid, tslot, tx, tz in (
        ("Garden_Ginkgo_NW", "dtd_tree_ginkgo", -41.5, -18.0),
        ("Garden_Maple_NE", "dtd_tree_maple", 41.5, -18.0),
        ("Garden_Peach_SW", "dtd_tree_peach_blossom", -41.5, 16.5),
        ("Garden_Ginkgo_SE", "dtd_tree_ginkgo", 41.5, 16.5),
        ("Garden_Maple_MidW", "dtd_tree_maple", -39.5, 7.5),
        ("Garden_Peach_MidE", "dtd_tree_peach_blossom", 42.6, -3.2),
    ):
        add(tid, tslot, tx, ground_y(tx, tz), tz, 0.0, 1.04, 1.04, 1.04)

    return actors, point_lights, fx_billboards, hearth_zones


def build_instanced_batches(seed: int, static_actors: Sequence[Dict[str, Any]]) -> List[Dict[str, Any]]:
    rng = random.Random(seed)
    batches: Dict[str, List[List[float]]] = {}
    placed_pts: List[Tuple[float, float]] = [(a["pos"][0], a["pos"][2]) for a in static_actors]

    protected: List[Tuple[float, float, float]] = [
        (SPAWN_WX, SPAWN_WZ, 5.0),
        (PORTAL_WEST_WX, PORTAL_WEST_WZ, 5.0),
        (PORTAL_EAST_WX, PORTAL_EAST_WZ, 5.0),
        (RELAY_POS[0], RELAY_POS[1], 4.8),
        (METAL_NODE_POS[0], METAL_NODE_POS[1], 4.0),
        (EARTH_NODE_POS[0], EARTH_NODE_POS[1], 4.0),
    ]
    for n in NPC_SPECS:
        protected.append((n["wx"], n["wz"], 3.5))
    for bx in BRIDGE_XS:
        protected.append((bx, BRIDGE_WZ, 4.8))

    def is_clear(wx: float, wz: float, min_sep: float) -> bool:
        if not (-44.0 <= wx <= 44.0 and -31.5 <= wz <= 31.5):
            return False
        if is_stone_paving(wx, wz):
            return False
        if abs(wz - 2.0) <= 6.5:
            return False
        if canal_dist(wx, wz) < CANAL_HALF_W + 1.0:
            return False
        for _, cx, _, cw in STAIR_SPECS:
            if abs(wx - cx) <= cw + 1.5 and -16.0 <= wz <= -6.0:
                return False
        if abs(wz - TERRACE_EDGE_Z) <= 1.8:
            return False
        for px, pz, rad in protected:
            if math.hypot(wx - px, wz - pz) < rad:
                return False
        for qx, qz in placed_pts:
            if math.hypot(wx - qx, wz - qz) < min_sep:
                return False
        return True

    def try_add(slot: str, wx: float, wz: float, min_sep: float, sc_lo: float, sc_hi: float) -> bool:
        if not is_clear(wx, wz, min_sep):
            return False
        wy = round(sample_height(wx, wz), 3)
        sc = round(rng.uniform(sc_lo, sc_hi), 3)
        rot = 0.0 if slot.startswith(("dtd_tree_", "dtd_azalea_")) else rng.uniform(0.0, 360.0)
        q = utils.rot_y_deg_to_quat(rot)
        batches.setdefault(slot, []).append([round(wx, 3), wy, round(wz, 3), q[0], q[1], q[2], q[3], sc, sc, sc])
        placed_pts.append((wx, wz))
        return True

    # Garden courtyard flowers, shrubs & lotus blooms in canal
    garden_anchors = (
        (-41.5, -22.0, 1.5, 4.5), (41.5, -22.0, 1.5, 4.5),
        (-41.5, 11.5, 1.2, 3.2), (41.5, 12.5, 1.2, 3.2),
        (-28.0, -30.5, 1.2, 3.5), (28.0, -30.5, 1.2, 3.5),
        (-38.0, 30.0, 1.2, 3.2), (38.0, 30.0, 1.2, 3.2),
    )
    for _ in range(180):
        ax, az, r0, r1 = garden_anchors[rng.randrange(len(garden_anchors))]
        ang = rng.uniform(0.0, math.tau)
        rad = rng.uniform(r0, r1)
        wx, wz = ax + math.cos(ang) * rad, az + math.sin(ang) * rad
        sl = ("dtd_azalea_shrub", "dtd_fern_cluster", "dtd_wildflower_tuft")[rng.randrange(3)]
        try_add(sl, wx, wz, 1.3, 0.72, 0.98)

    # Lotus pads floating nicely along Grand Canal basins (outside bridges!)
    lotus_xs = (-33.0, -30.0, -17.0, -12.0, -7.0, 7.0, 12.0, 17.0, 30.0, 33.0)
    for lx in lotus_xs:
        wz = CANAL_CENTER_Z + rng.uniform(-0.9, 0.9)
        q = utils.rot_y_deg_to_quat(rng.uniform(0.0, 360.0))
        batches.setdefault("cm_lotus_pad_and_bloom", []).append([round(lx, 3), round(WATER_SURFACE_Y + 0.02, 3), round(wz, 3), q[0], q[1], q[2], q[3], 0.92, 0.92, 0.92])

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

    # Terrace Masonry Retaining Walls (blocking Y=0 -> +1.8m drop everywhere outside the 3 stairways!)
    for idx, (x0, x1) in enumerate(((-46.2, -26.0), (-20.0, -5.0), (5.0, 20.0), (26.0, 46.2))):
        obs.append(utils.make_world_poly_obs(
            f"TerraceRetain_{idx}",
            ((x0, TERRACE_EDGE_Z - 0.55), (x1, TERRACE_EDGE_Z - 0.55), (x1, TERRACE_EDGE_Z + 0.55), (x0, TERRACE_EDGE_Z + 0.55)),
            MAPPER,
        ))

    # Canal water basins split cleanly around the 3 bridges
    for idx, (cx0, cx1) in enumerate(((-38.0, -25.4), (-22.6, -1.4), (1.4, 22.6), (25.4, 38.0))):
        obs.append(utils.make_world_poly_obs(
            f"CanalBasin_{idx}",
            ((cx0, CANAL_CENTER_Z - CANAL_HALF_W), (cx1, CANAL_CENTER_Z - CANAL_HALF_W), (cx1, CANAL_CENTER_Z + CANAL_HALF_W), (cx0, CANAL_CENTER_Z + CANAL_HALF_W)),
            MAPPER,
        ))

    # Side rails on each of the 3 stone canal bridges
    for b_idx, bx in enumerate(BRIDGE_XS):
        obs.append(utils.make_world_poly_obs(
            f"BridgeRail_W_{b_idx}",
            ((bx - 1.85, BRIDGE_WZ - BRIDGE_DECK_HALF_Z), (bx - BRIDGE_DECK_HALF_X, BRIDGE_WZ - BRIDGE_DECK_HALF_Z), (bx - BRIDGE_DECK_HALF_X, BRIDGE_WZ + BRIDGE_DECK_HALF_Z), (bx - 1.85, BRIDGE_WZ + BRIDGE_DECK_HALF_Z)),
            MAPPER,
        ))
        obs.append(utils.make_world_poly_obs(
            f"BridgeRail_E_{b_idx}",
            ((bx + BRIDGE_DECK_HALF_X, BRIDGE_WZ - BRIDGE_DECK_HALF_Z), (bx + 1.85, BRIDGE_WZ - BRIDGE_DECK_HALF_Z), (bx + 1.85, BRIDGE_WZ + BRIDGE_DECK_HALF_Z), (bx + BRIDGE_DECK_HALF_X, BRIDGE_WZ + BRIDGE_DECK_HALF_Z)),
            MAPPER,
        ))

    for act in static_actors:
        slot = act["meshSlot"]
        aid = act["id"]
        if slot in ("cl_stone_bridge", "cm_flat_stone_bridge"):
            continue
        cx, _, cz = act["pos"]
        sx, _, sz = act["scale"]
        rot = math.degrees(2.0 * math.atan2(act["quat"][1], act["quat"][3]))

        # Two Paifang Arches: collide ONLY on side pillars so Grand Avenue center [+-3.0m] walks freely under the arch!
        if slot == "ld_grand_paifang_arch":
            add_obb(f"{aid}_PillarL", cx, cz, rot, -5.5, -3.1, -0.55, 0.55)
            add_obb(f"{aid}_PillarR", cx, cz, rot, 3.1, 5.5, -0.55, 0.55)
            continue

        # City Gates sit outside playable border with arched passages; keep central passage open!
        if slot == "gh_city_gatehouse":
            add_obb(f"{aid}_PierL", cx, cz, rot, -6.0, -2.5, -2.5, 2.5)
            add_obb(f"{aid}_PierR", cx, cz, rot, 2.5, 6.0, -2.5, 2.5)
            continue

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
    batches = build_instanced_batches(20260403, static_actors)
    all_slots = [a["meshSlot"] for a in static_actors] + [b["meshSlot"] for b in batches]
    meshes_meta = utils.build_reusable_mesh_catalog(all_slots)
    if len(meshes_meta) < 25:
        raise RuntimeError(f"{SLUG}: expected >= 25 mesh slots, got {len(meshes_meta)}")

    water_planes = [
        {"id": "Water_Imperial_Canal", "center": [0.0, WATER_SURFACE_Y, CANAL_CENTER_Z], "size": [77.5, 5.2], "waterY": WATER_SURFACE_Y, "useDepthMap": True},
    ]

    anchors_npcs = [
        {"id": n["npcId"], "role": n["role"], "pos": [n["wx"], round(sample_height(n["wx"], n["wz"]), 3), n["wz"]]}
        for n in NPC_SPECS
    ]

    scene_payload = {
        "schemaVersion": "1.0.0-ws3d-wutong-proto",
        "sourceMap": "Original/town_lac_duong/Gate5_ImperialCapital104x80_SongMing",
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
            "pebbleTexture": "textures/gh_seawall_stone.png",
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
            "shrine": [RELAY_POS[0], 0.0, RELAY_POS[1]],
            "npcs": anchors_npcs,
            "portals": [
                {"targetZoneId": "road_so_cap_giang_nam", "label": "Quan Dao So Cap", "pos": [PORTAL_WEST_WX, 0.0, PORTAL_WEST_WZ]},
                {"targetZoneId": "road_hiem_dia_tay_nam", "label": "Quan Dao Hiem Dia Tay Nam", "pos": [PORTAL_EAST_WX, 0.0, PORTAL_EAST_WZ]},
            ],
            "gatherNodes": [
                {"id": "node_lac_duong_black_iron_contested", "element": "metal", "pos": [METAL_NODE_POS[0], 0.0, METAL_NODE_POS[1]]},
                {"id": "node_lac_duong_earth_depot_contested", "element": "earth", "pos": [EARTH_NODE_POS[0], 0.0, EARTH_NODE_POS[1]]},
            ],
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
        "id": "lac_duong_walkable_surface",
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
        ("portal_west", PORTAL_WEST_WX, PORTAL_WEST_WZ),
        ("portal_east", PORTAL_EAST_WX, PORTAL_EAST_WZ),
        ("relay", RELAY_POS[0], RELAY_POS[1]),
        ("node_metal", METAL_NODE_POS[0], METAL_NODE_POS[1]),
        ("node_earth", EARTH_NODE_POS[0], EARTH_NODE_POS[1]),
    ]
    for bx in BRIDGE_XS:
        targets.append((f"bridge_{int(bx)}", bx, BRIDGE_WZ))
    for label, cx, _, _ in STAIR_SPECS:
        targets.append((f"stair_foot_{label}", cx, -6.5))
        targets.append((f"stair_top_{label}", cx, -15.5))
    for n in NPC_SPECS:
        targets.append((n["npcId"], n["wx"], n["wz"]))

    astar = utils.verify_bundle_astar_routes(bundle, MAPPER, targets)

    half_w, half_d = WORLD_W * 0.5, WORLD_D * 0.5
    s3d_elev = [
        {"id": "capital_avenue", "minX": 0, "maxX": WORLD_W, "minZ": 0, "maxZ": WORLD_D, "elevationM": 0.0, "surface": "flagstone", "walkable": True},
        {"id": "north_yamen_terrace", "minX": 6.0, "maxX": WORLD_W - 6.0, "minZ": 7.0, "maxZ": round(TERRACE_EDGE_Z + half_d, 2), "elevationM": TERRACE_Y, "surface": "flagstone", "walkable": True},
    ]
    s3d_stairs = [
        {"id": f"terrace_stair_{lbl}", "wx": round(cx + half_w, 2), "wz": round(-10.5 + half_d, 2), "widthM": round(hw * 2.0, 2), "lengthM": 6.0, "fromY": 0.0, "toY": TERRACE_Y, "ascentDir": "north"}
        for lbl, cx, hw, _ in STAIR_SPECS
    ]
    biome = {
        "climate": "central_plains",
        "weatherDefault": "clear",
        "windStrength": 0.38,
        "windAngleRad": 0.2,
        "dayNightBias": "balanced",
        "skyTintDay": "#d4e6f4",
        "skyTintDusk": "#e08456",
        "skyTintNight": "#151e34",
        "waterKind": "canal",
        "waterTintShallow": "#7ad6cc",
        "waterTintDeep": "#0e4b68",
        "wildlife": [{"kind": "bird", "count": 5}, {"kind": "butterfly", "count": 3}, {"kind": "fish-school", "count": 3}, {"kind": "cat", "count": 2}],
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
        [],
        s3d_stairs,
        static_actors,
        meshes_meta,
        [],
        [],
        point_lights,
    )

    portals_ts = [
        {
            "id": "portal_lac_duong_to_road_so_cap",
            "zoneId": ZONE_ID,
            "x": MAPPER.w2core(PORTAL_WEST_WX, PORTAL_WEST_WZ)[0],
            "y": MAPPER.w2core(PORTAL_WEST_WX, PORTAL_WEST_WZ)[1],
            "radius": 96,
            "label": "portals.lac_duong_to_road_so_cap",
            "targetZoneId": "road_so_cap_giang_nam",
            "targetSpawn": {"x": 4209, "y": 1083},
            "arrowDirection": "west",
            "portalVisualStyle": "pathway",
        },
        {
            "id": "portal_lac_duong_to_road_hiem_dia",
            "zoneId": ZONE_ID,
            "x": MAPPER.w2core(PORTAL_EAST_WX, PORTAL_EAST_WZ)[0],
            "y": MAPPER.w2core(PORTAL_EAST_WX, PORTAL_EAST_WZ)[1],
            "radius": 96,
            "label": "portals.lac_duong_to_road_hiem_dia",
            "targetZoneId": "road_hiem_dia_tay_nam",
            "targetSpawn": {"x": 208, "y": 1613},
            "arrowDirection": "east",
            "portalVisualStyle": "pathway",
        },
    ]
    relays_ts = [{
        "id": "relay_town_lac_duong",
        "label": "relay.stations.town_lac_duong",
        "position": {"x": MAPPER.w2core(*RELAY_POS)[0], "y": MAPPER.w2core(*RELAY_POS)[1]},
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
        utils.DATA_MAPS_ROOT / "lacDuongZoneManifest.ts",
        f"Static Lac Duong Capital manifest ({int(WORLD_W)}x{int(WORLD_D)}m -> {ZONE_W_PX}x{ZONE_H_PX}px @ 46.0x28.52 px/m).",
        f"{SLUG}.bundle.json",
        "LAC_DUONG_TOWN_ID",
        ZONE_ID,
        "adaptedLacDuongBundle",
        "LAC_DUONG_TOWN_DEF",
        "LAC_DUONG_GROUND_MANIFEST",
        "Lac Duong Thanh",
        "Trung Nguyen Kinh Do - Tong Su",
        "Grand Song-Ming Central Plains imperial capital featuring glazed Yamen Terrace, twin Paifang arches, open Relay Plaza, and Five-Element Canal Craft Quarter.",
        True,
        2,
        (360, 160),
        "town",
        portals_ts,
        relays_ts,
        npcs_ts,
        default_unlocked=False,
        tax_punish_exempt=False,
    )

    coord_summary = {
        "safeSpawn": MAPPER.w2core(SPAWN_WX, SPAWN_WZ),
        "portalWest": MAPPER.w2core(PORTAL_WEST_WX, PORTAL_WEST_WZ),
        "portalEast": MAPPER.w2core(PORTAL_EAST_WX, PORTAL_EAST_WZ),
        "incomingFromRoadSoCap": MAPPER.w2core(-39.0, 2.0),
        "incomingFromHiemDia": MAPPER.w2core(39.0, 2.0),
        "relay": MAPPER.w2core(*RELAY_POS),
        "stagingE2E": {
            "nearRelay": MAPPER.w2core(RELAY_POS[0] - 4.0, RELAY_POS[1]),
            "nearEastPortal": MAPPER.w2core(39.0, 2.0),
        },
        "metalNode": MAPPER.w2core(*METAL_NODE_POS),
        "earthNode": MAPPER.w2core(*EARTH_NODE_POS),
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
