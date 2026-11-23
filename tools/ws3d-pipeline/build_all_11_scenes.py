"""
Author all 11 clean-slate multi-tier Wandering Sword-grammar `scene3d.json` v2
manifests (`public/assets/ws3d/maps/<slug>/scene3d.json`) plus their canonical
gameplay anchor tables (`tools/ws3d-pipeline/world_11_anchors.json`).

Coordinate Contract:
  WS3D_PX_PER_METER_X = 46.0
  WS3D_PX_PER_METER_Z = 28.52
  zoneWidth  = round(worldWidthM * 46)
  zoneHeight = round(worldDepthM * 28.52)

All buildings carry `occluderGroupId` so hero movement behind roofs triggers
Bayer dither fade AND attaches grounded contact AO in `Ws3dKitLoader`.
Zero 3D cylinder trees, zero 3D rock boxes - all foliage & brook stones are crisp
2D pixel-art sprite cards (`foliage2d`) from `skins/jiangnan_starter/`.
"""

from __future__ import annotations

import json
import math
import random
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

REPO_ROOT = Path(__file__).resolve().parents[2]
MAPS_ROOT = REPO_ROOT / "public" / "assets" / "ws3d" / "maps"
ANCHORS_OUT = Path(__file__).resolve().parent / "world_11_anchors.json"

PX_PER_M_X = 46.0
PX_PER_M_Z = 28.52


def m_to_px(wx: float, wz: float) -> Dict[str, int]:
    return {"x": int(round(wx * PX_PER_M_X)), "y": int(round(wz * PX_PER_M_Z))}


class SceneBuilder:
    """Ergonomic builder guaranteeing strict `2.0.0-ws3d-scene` schema parity."""

    def __init__(
        self,
        zone_id: str,
        slug: str,
        world_w: float,
        world_d: float,
        biome: Dict[str, Any],
        water_surface_y: float = -0.25,
        ground_repeat_m: float = 5.5,
    ) -> None:
        self.zone_id = zone_id
        self.slug = slug
        self.world_w = float(world_w)
        self.world_d = float(world_d)
        self.biome = biome
        self.water_surface_y = water_surface_y
        self.ground_repeat_m = ground_repeat_m

        self.elevation_regions: List[Dict[str, Any]] = []
        self.surface_patches: List[Dict[str, Any]] = []
        self.stairs: List[Dict[str, Any]] = []
        self.streams: List[Dict[str, Any]] = []
        self.bridges: List[Dict[str, Any]] = []
        self.buildings: List[Dict[str, Any]] = []
        self.walls: List[Dict[str, Any]] = []
        self.props: List[Dict[str, Any]] = []
        self.fences: List[Dict[str, Any]] = []
        self.lanterns: List[Dict[str, Any]] = []
        self.foliage2d: List[Dict[str, Any]] = []
        self.light_beams: List[Dict[str, Any]] = []
        self.fog_sheets: List[Dict[str, Any]] = []

        self._counters: Dict[str, int] = {}
        self.anchors: Dict[str, Any] = {
            "zoneId": zone_id,
            "slug": slug,
            "worldWidthM": world_w,
            "worldDepthM": world_d,
            "zoneWidth": int(round(world_w * PX_PER_M_X)),
            "zoneHeight": int(round(world_d * PX_PER_M_Z)),
            "safeSpawn": None,
            "portals": [],
            "relayStations": [],
            "npcSpots": [],
            "enemySpawns": [],
            "resourceNodes": [],
        }

    def _nid(self, prefix: str) -> str:
        c = self._counters.get(prefix, 0) + 1
        self._counters[prefix] = c
        return f"{prefix}_{c:02d}"

    def add_tier(
        self,
        rid: str,
        min_x: float,
        max_x: float,
        min_z: float,
        max_z: float,
        elev: float,
        surface: str = "grass",
        walkable: bool = True,
    ) -> None:
        self.elevation_regions.append(
            {
                "id": rid,
                "minX": round(min_x, 2),
                "maxX": round(max_x, 2),
                "minZ": round(min_z, 2),
                "maxZ": round(max_z, 2),
                "elevationM": round(elev, 2),
                "surface": surface,
                "walkable": walkable,
            }
        )

    def add_patch(self, min_x: float, max_x: float, min_z: float, max_z: float, surface: str, pid: Optional[str] = None) -> None:
        self.surface_patches.append(
            {
                "id": pid or self._nid(f"patch_{surface}"),
                "minX": round(min_x, 2),
                "maxX": round(max_x, 2),
                "minZ": round(min_z, 2),
                "maxZ": round(max_z, 2),
                "surface": surface,
            }
        )

    def add_stair(
        self,
        sid: str,
        wx: float,
        wz: float,
        width_m: float,
        length_m: float,
        from_y: float,
        to_y: float,
        ascent_dir: str,
    ) -> None:
        self.stairs.append(
            {
                "id": sid,
                "wx": round(wx, 2),
                "wz": round(wz, 2),
                "widthM": round(width_m, 2),
                "lengthM": round(length_m, 2),
                "fromY": round(from_y, 2),
                "toY": round(to_y, 2),
                "ascentDir": ascent_dir,
            }
        )

    def add_stream(self, sid: str, points: List[Tuple[float, float, float]], bed_depth_m: float = 1.15) -> None:
        self.streams.append(
            {
                "id": sid,
                "points": [[round(x, 2), round(z, 2), round(hw, 2)] for x, z, hw in points],
                "bedDepthM": round(bed_depth_m, 2),
            }
        )

    def add_bridge(
        self,
        bid: str,
        model: str,
        wx: float,
        wz: float,
        rot_y: float = 0.0,
        span_w: float = 3.56,
        span_l: float = 6.4,
        arch_h: float = 0.22,
        wy: float = 0.0,
    ) -> None:
        self.bridges.append(
            {
                "id": bid,
                "model": model,
                "wx": round(wx, 2),
                "wy": round(wy, 2),
                "wz": round(wz, 2),
                "rotY": round(rot_y, 4),
                "scaleX": 1,
                "scaleY": 1,
                "scaleZ": 1,
                "spanWidthM": round(span_w, 2),
                "spanLengthM": round(span_l, 2),
                "archHeightM": round(arch_h, 2),
            }
        )

    def add_building(
        self,
        bid: str,
        model: str,
        wx: float,
        wz: float,
        rot_y: float = 0.0,
        emits_glow: Any = None,
        scale: float = 1.0,
    ) -> None:
        entry: Dict[str, Any] = {
            "id": bid,
            "model": model,
            "wx": round(wx, 2),
            "wy": 0,
            "wz": round(wz, 2),
            "rotY": round(rot_y, 4),
            "scaleX": round(scale, 3),
            "scaleY": round(scale, 3),
            "scaleZ": round(scale, 3),
            "occluderGroupId": f"occ_{bid}",
        }
        if emits_glow is not None:
            entry["emitsGlow"] = emits_glow
        self.buildings.append(entry)

    def add_wall(self, wx: float, wz: float, rot_y: float = 0.0, model: str = "courtyard_wall.glb") -> None:
        self.walls.append(
            {
                "id": self._nid("wall"),
                "model": model,
                "wx": round(wx, 2),
                "wy": 0,
                "wz": round(wz, 2),
                "rotY": round(rot_y, 4),
                "scaleX": 1,
                "scaleY": 1,
                "scaleZ": 1,
            }
        )

    def add_fence(self, wx: float, wz: float, rot_y: float = 0.0, model: str = "fence_wood.glb") -> None:
        self.fences.append(
            {
                "id": self._nid("fence"),
                "model": model,
                "wx": round(wx, 2),
                "wy": 0,
                "wz": round(wz, 2),
                "rotY": round(rot_y, 4),
                "scaleX": 1,
                "scaleY": 1,
                "scaleZ": 1,
            }
        )

    def add_prop(
        self,
        model: str,
        wx: float,
        wz: float,
        rot_y: float = 0.0,
        emits_glow: Any = None,
        pid: Optional[str] = None,
    ) -> None:
        entry: Dict[str, Any] = {
            "id": pid or self._nid("prop"),
            "model": model,
            "wx": round(wx, 2),
            "wy": 0,
            "wz": round(wz, 2),
            "rotY": round(rot_y, 4),
            "scaleX": 1,
            "scaleY": 1,
            "scaleZ": 1,
        }
        if emits_glow is not None:
            entry["emitsGlow"] = emits_glow
        self.props.append(entry)

    def add_lantern(self, wx: float, wz: float, rot_y: float = 0.0, color: str = "#ffb652") -> None:
        self.lanterns.append(
            {
                "id": self._nid("lamp"),
                "model": "village_lamp_post.glb",
                "wx": round(wx, 2),
                "wy": 0,
                "wz": round(wz, 2),
                "rotY": round(rot_y, 4),
                "scaleX": 1,
                "scaleY": 1,
                "scaleZ": 1,
                "emitsGlow": {"color": color, "intensity": 6.2, "radiusM": 13.5, "offsetY": 2.1},
            }
        )

    def add_foliage(
        self,
        sprite: str,
        wx: float,
        wz: float,
        w_m: float,
        h_m: float,
        sway: float = 0.06,
        cast_shadow: bool = True,
        occluder_id: Optional[str] = None,
    ) -> None:
        entry: Dict[str, Any] = {
            "id": self._nid("fol"),
            "sprite": sprite,
            "wx": round(wx, 2),
            "wy": 0,
            "wz": round(wz, 2),
            "widthM": round(w_m, 2),
            "heightM": round(h_m, 2),
            "sway": round(sway, 3),
            "castShadow": cast_shadow,
        }
        if occluder_id is not None:
            entry["occluderGroupId"] = occluder_id
        self.foliage2d.append(entry)

    def populate_hill_forest(
        self,
        min_x: float,
        max_x: float,
        min_z: float,
        max_z: float,
        sprites: List[str],
        step_x: float = 5.4,
        step_z: float = 4.6,
        size_range: Tuple[float, float] = (4.6, 6.2),
        seed: int = 101,
    ) -> None:
        """Crown non-walkable outer hills with rich layered 2D pixel trees."""
        rng = random.Random(seed)
        z = min_z + 1.8
        row = 0
        while z <= max_z - 1.4:
            x = min_x + 2.0 + (step_x * 0.45 if row % 2 else 0.0)
            while x <= max_x - 1.8:
                jx = x + rng.uniform(-1.3, 1.3)
                jz = z + rng.uniform(-1.0, 1.0)
                if min_x + 1.0 <= jx <= max_x - 1.0 and min_z + 1.0 <= jz <= max_z - 1.0:
                    sp = rng.choice(sprites)
                    h = rng.uniform(size_range[0], size_range[1])
                    w = h * (0.94 if "bamboo" not in sp else 0.86)
                    self.add_foliage(sp, jx, jz, w, h, sway=0.07 if "bamboo" in sp else 0.04, cast_shadow=True)
                x += step_x
            z += step_z
            row += 1

    def populate_stream_banks(
        self,
        stream_pts: List[Tuple[float, float, float]],
        bridge_exclusions: List[Tuple[float, float, float]],
        seed: int = 202,
    ) -> None:
        """Place crisp 2D reeds & mossy brook stones along stream edges clear of bridges."""
        rng = random.Random(seed)
        for i in range(len(stream_pts) - 1):
            ax, az, ahw = stream_pts[i]
            bx, bz, bhw = stream_pts[i + 1]
            seg_len = math.hypot(bx - ax, bz - az)
            if seg_len < 0.5:
                continue
            nx, nz = -(bz - az) / seg_len, (bx - ax) / seg_len
            steps = max(2, int(seg_len / 3.4))
            for k in range(steps):
                t = (k + 0.35 + rng.uniform(-0.15, 0.15)) / steps
                cx = ax + (bx - ax) * t
                cz = az + (bz - az) * t
                hw = ahw + (bhw - ahw) * t
                if any(math.hypot(cx - ex, cz - ez) < er for ex, ez, er in bridge_exclusions):
                    continue
                side = 1.0 if (k + i) % 2 == 0 else -1.0
                px = cx + nx * side * (hw * rng.uniform(0.76, 1.05))
                pz = cz + nz * side * (hw * rng.uniform(0.76, 1.05))
                if not (2.0 <= px <= self.world_w - 2.0 and 2.0 <= pz <= self.world_d - 2.0):
                    continue
                if rng.random() < 0.62:
                    s = rng.uniform(1.35, 1.95)
                    self.add_foliage("reeds_water.png", px, pz, s * 1.05, s, sway=0.14, cast_shadow=False)
                else:
                    s = rng.uniform(1.15, 1.70)
                    self.add_foliage("river_stone_2d.png", px, pz, s * 1.15, s * 0.85, sway=0.0, cast_shadow=False)

    def add_beam(self, wx: float, wz: float, wy: float = 0.0, w: float = 5.5, h: float = 16.0, rot_y: float = 0.2, tilt_z: float = -0.24) -> None:
        self.light_beams.append(
            {"wx": round(wx, 2), "wy": round(wy, 2), "wz": round(wz, 2), "widthM": w, "heightM": h, "rotY": rot_y, "tiltZ": tilt_z}
        )

    def add_fog(self, wx: float, wz: float, wy: float = 1.6, w: float = 22.0, d: float = 12.0, opacity: float = 0.14) -> None:
        self.fog_sheets.append(
            {"wx": round(wx, 2), "wy": round(wy, 2), "wz": round(wz, 2), "widthM": w, "depthM": d, "opacity": opacity}
        )

    # Gameplay anchor recording (verified by compile_ws3d_maps.py!)
    def set_safe_spawn(self, wx: float, wz: float) -> None:
        self.anchors["safeSpawn"] = {"wx": round(wx, 2), "wz": round(wz, 2), **m_to_px(wx, wz)}

    def add_portal(self, pid: str, target_zone_id: str, wx: float, wz: float, arrow_dir: str) -> None:
        self.anchors["portals"].append(
            {
                "id": pid,
                "targetZoneId": target_zone_id,
                "arrowDirection": arrow_dir,
                "wx": round(wx, 2),
                "wz": round(wz, 2),
                **m_to_px(wx, wz),
            }
        )

    def add_relay(self, rid: str, wx: float, wz: float) -> None:
        self.anchors["relayStations"].append({"id": rid, "wx": round(wx, 2), "wz": round(wz, 2), **m_to_px(wx, wz)})

    def add_npc(self, npc_id: str, wx: float, wz: float) -> None:
        self.anchors["npcSpots"].append({"npcId": npc_id, "wx": round(wx, 2), "wz": round(wz, 2), **m_to_px(wx, wz)})

    def add_enemy(
        self,
        spawn_id: str,
        wx: float,
        wz: float,
        waypoints: Optional[List[Tuple[float, float]]] = None,
        aggressive: bool = True,
        min_buffer_px: int = 230,
    ) -> None:
        wps = [{"wx": round(x, 2), "wz": round(z, 2), **m_to_px(x, z)} for x, z in (waypoints or [])]
        self.anchors["enemySpawns"].append(
            {
                "spawnId": spawn_id,
                "aggressive": aggressive,
                "minBufferPx": min_buffer_px,
                "wx": round(wx, 2),
                "wz": round(wz, 2),
                **m_to_px(wx, wz),
                "patrolWaypoints": wps,
            }
        )

    def add_resource(self, node_id: str, element: str, availability: str, wx: float, wz: float) -> None:
        self.anchors["resourceNodes"].append(
            {
                "nodeId": node_id,
                "element": element,
                "availability": availability,
                "wx": round(wx, 2),
                "wz": round(wz, 2),
                **m_to_px(wx, wz),
            }
        )

    def to_scene_dict(self) -> Dict[str, Any]:
        out: Dict[str, Any] = {
            "schemaVersion": "2.0.0-ws3d-scene",
            "zoneId": self.zone_id,
            "slug": self.slug,
            "kitId": "ws_modular",
            "skinTheme": "jiangnan_starter",
            "worldWidthM": self.world_w,
            "worldDepthM": self.world_d,
            "biome": self.biome,
            "groundRepeatM": self.ground_repeat_m,
            "waterSurfaceY": self.water_surface_y,
            "elevationRegions": self.elevation_regions,
            "surfacePatches": self.surface_patches,
            "stairs": self.stairs,
            "streams": self.streams,
            "bridges": self.bridges,
            "buildings": self.buildings,
            "walls": self.walls,
            "props": self.props,
            "fences": self.fences,
            "lanterns": self.lanterns,
            "foliage2d": self.foliage2d,
        }
        if self.light_beams:
            out["lightBeams"] = self.light_beams
        if self.fog_sheets:
            out["fogSheets"] = self.fog_sheets
        return out


# ============================================================================
# 1. GOLDEN SLICE: thanh_phong_thon (84 x 64m = 3864 x 1825px, Tier 0 Village)
# ============================================================================
def build_thanh_phong_thon() -> SceneBuilder:
    sb = SceneBuilder(
        zone_id="zone_starter_courtyard",
        slug="thanh_phong_thon",
        world_w=84,
        world_d=64,
        biome={
            "climate": "temperate",
            "weatherDefault": "clear",
            "windStrength": 0.45,
            "windAngleRad": 0.30,
            "dayNightBias": "balanced",
            "skyTintDay": "#cfe4f2",
            "skyTintDusk": "#d9825b",
            "skyTintNight": "#162138",
            "waterKind": "stream",
            "waterTintShallow": "#88e2d7",
            "waterTintDeep": "#0c5674",
            "wildlife": [
                {"kind": "bird", "count": 4},
                {"kind": "butterfly", "count": 5},
                {"kind": "fish-school", "count": 2},
                {"kind": "chicken", "count": 3},
                {"kind": "rooster", "count": 1},
            ],
        },
        water_surface_y=-0.24,
    )

    # Outer +3.6m grass-capped natural hills framing the valley (walkable=False)
    sb.add_tier("hill_north", 0, 84, 0, 9.5, 3.6, "grass", walkable=False)
    sb.add_tier("hill_west", 0, 8.5, 9.5, 56.0, 3.6, "grass", walkable=False)
    sb.add_tier("hill_east_n", 77.5, 84, 9.5, 25.0, 3.6, "grass", walkable=False)
    sb.add_tier("hill_east_s", 77.5, 84, 43.0, 56.5, 3.6, "grass", walkable=False)

    # Upper Martial Hall Terrace (+1.8m, walkable=True, flagstone courtyard, flush against north hill!)
    sb.add_tier("terrace_martial_north", 20.0, 64.0, 9.5, 24.5, 1.8, "flagstone", walkable=True)
    # Twin stone stairways ascending north from 0.0m plaza to +1.8m terrace (cleanly cuts cliff at z=24.5!)
    sb.add_stair("stair_martial_west", 34.0, 26.0, 3.6, 3.6, 0.0, 1.8, "north")
    sb.add_stair("stair_martial_east", 50.0, 26.0, 3.6, 3.6, 0.0, 1.8, "north")

    # Organic mountain brook winding gently across southern meadow
    brook = [
        (1.0, 49.0, 2.1),
        (13.0, 48.6, 2.2),
        (25.0, 49.3, 2.2),
        (42.0, 49.0, 2.3),
        (58.0, 48.5, 2.2),
        (71.0, 47.6, 2.1),
        (83.0, 47.2, 2.0),
    ]
    sb.add_stream("brook_thanh_phong", brook, bed_depth_m=1.18)

    # Twin bridges: iconic stone arch bridge on central south axis + rustic wooden west bridge
    sb.add_bridge("bridge_main_stone", "bridge_stone_arch.glb", 42.0, 49.0, 0.0, span_w=3.56, span_l=6.4, arch_h=0.22)
    sb.add_bridge("bridge_west_wood", "bridge_wood_rustic.glb", 20.0, 48.9, 0.0, span_w=3.26, span_l=5.6, arch_h=0.12)

    # Ground surface patches (flagstone central plaza, south road, rustic dirt lanes)
    sb.add_patch(30.0, 54.0, 28.0, 43.0, "flagstone", "plaza_center")
    sb.add_patch(39.0, 45.0, 43.0, 62.5, "flagstone", "road_south_gate")
    sb.add_patch(16.0, 30.5, 34.5, 43.5, "dirt", "lane_west_cottage")
    sb.add_patch(17.5, 40.5, 52.8, 56.2, "dirt", "lane_south_meadow")
    sb.add_patch(54.0, 75.0, 31.5, 40.0, "dirt", "trail_east_bandit")

    # Upper Terrace (+1.8m): Grand 2-story Martial Hall + courtyard walls + glowing lanterns
    sb.add_building("hall_martial_main", "hall_martial_2f.glb", 42.0, 16.2, 0.0, emits_glow={"color": "#ffb956", "intensity": 5.2, "radiusM": 14.0, "offsetY": 2.4})
    for wx_w in (24.0, 28.0, 56.0, 60.0):
        sb.add_wall(wx_w, 13.5, 0.0)
    sb.add_lantern(34.5, 22.8)
    sb.add_lantern(49.5, 22.8)

    # Central Plaza (0.0m): Rustic cottage, open-front shop pavilion, woodshed, well, cart, garden, signpost
    sb.add_building("cottage_west", "house_cottage_1f.glb", 22.0, 32.5, 0.0)
    sb.add_building("shop_east", "shop_pavilion.glb", 57.5, 31.8, 0.0)
    sb.add_building("shed_woodpile", "woodpile_shed.glb", 14.2, 28.8, 0.0)
    sb.add_prop("well_stone.glb", 35.8, 37.8, 0.0, pid="well_plaza")
    sb.add_prop("wooden_cart.glb", 49.0, 39.2, 0.35, pid="cart_plaza")
    sb.add_prop("carrot_garden_bed.glb", 14.5, 40.2, 0.0, pid="garden_west")
    sb.add_prop("signpost_wood.glb", 45.8, 43.4, -0.20, pid="signpost_bridge")
    sb.add_fence(13.2, 42.8, 0.0)
    sb.add_fence(16.0, 42.8, 0.0)
    sb.add_lantern(31.2, 34.0)
    sb.add_lantern(52.5, 34.5)

    # South Entrance Gate (0.0m) with open 3.8m center walkthrough!
    sb.add_building("gate_south", "village_gate_arch.glb", 42.0, 56.8, 0.0)
    sb.add_fence(36.2, 56.8, 0.0)
    sb.add_fence(47.8, 56.8, 0.0)
    sb.add_lantern(38.0, 54.6)
    sb.add_lantern(46.0, 54.6)

    # East Bandit Outpost (0.0m, wx=64..76, wz=28..40)
    sb.add_building("bandit_tent_main", "bandit_camp_tent.glb", 71.8, 29.8, -0.28)
    sb.add_prop(
        "campfire_stone.glb",
        68.5,
        34.2,
        0.0,
        emits_glow={"color": "#ff7a2e", "intensity": 5.8, "radiusM": 12.5, "offsetY": 0.7, "alwaysLit": True},
        pid="bandit_campfire",
    )
    sb.add_fence(67.2, 26.8, 0.0, "bandit_palisade.glb")
    sb.add_fence(70.5, 26.8, 0.0, "bandit_palisade.glb")
    sb.add_fence(75.5, 33.0, 1.5708, "bandit_palisade.glb")
    sb.add_fence(75.5, 36.4, 1.5708, "bandit_palisade.glb")

    # Crisp 2D Pixel-Art Trees & Flora (ZERO trees blocking central camera sightline x=36..48, z=36..58!)
    sb.populate_hill_forest(0, 84, 0, 9.2, ["tree_pine_a.png", "tree_pine_b.png", "tree_bamboo_a.png", "tree_bamboo_b.png"], 5.2, 4.2, (5.2, 6.6), seed=11)
    sb.populate_hill_forest(0, 8.2, 10.0, 55.0, ["tree_bamboo_a.png", "tree_bamboo_b.png", "tree_pine_a.png"], 4.4, 5.2, (4.8, 6.0), seed=12)
    sb.populate_hill_forest(77.8, 84, 10.0, 24.5, ["tree_pine_a.png", "tree_pine_b.png"], 4.2, 4.6, (5.0, 6.2), seed=13)
    sb.populate_hill_forest(77.8, 84, 43.5, 56.0, ["tree_bamboo_a.png", "tree_pine_b.png"], 4.2, 4.8, (4.8, 5.8), seed=14)
    # Scenic accent trees (blooming peach flanking Martial Hall & cottage; bamboo grove by west bridge)
    for sp, tx, tz, h in [
        ("tree_peach_a.png", 25.5, 18.2, 4.8),
        ("tree_peach_a.png", 58.5, 18.2, 4.8),
        ("tree_peach_a.png", 14.5, 35.0, 4.5),
        ("tree_bamboo_a.png", 26.8, 43.2, 5.4),
        ("tree_bamboo_b.png", 29.0, 44.2, 5.1),
        ("tree_pine_a.png", 62.5, 25.8, 5.3),
        ("tree_pine_b.png", 12.2, 55.2, 5.0),
        ("tree_bamboo_a.png", 68.0, 54.5, 5.2),
        ("tree_peach_a.png", 56.5, 55.2, 4.6),
    ]:
        sb.add_foliage(sp, tx, tz, h * 0.92, h, sway=0.06, cast_shadow=True, occluder_id=f"fol_occ_{int(tx)}_{int(tz)}")

    # Brook reeds & river stones (excluding bridge decks)
    sb.populate_stream_banks(brook, [(42.0, 49.0, 4.6), (20.0, 48.9, 4.2)], seed=105)
    # Meadow bushes & wildflowers
    for sp, bx, bz, s in [
        ("bush_cluster.png", 30.8, 27.6, 1.5),
        ("bush_cluster.png", 53.6, 27.6, 1.5),
        ("wildflowers.png", 32.5, 43.8, 1.3),
        ("wildflowers.png", 48.5, 43.5, 1.3),
        ("wildflowers.png", 24.0, 54.2, 1.4),
        ("bush_cluster.png", 34.0, 56.4, 1.6),
        ("bush_cluster.png", 50.2, 56.4, 1.6),
        ("wildflowers.png", 60.0, 40.5, 1.3),
    ]:
        sb.add_foliage(sp, bx, bz, s * 1.1, s * 0.9, sway=0.09, cast_shadow=False)

    sb.add_beam(38.0, 24.0, 1.8, 6.2, 18.0)
    sb.add_beam(46.0, 41.0, 0.0, 5.8, 16.0)
    sb.add_fog(42.0, 9.0, 3.8, 36.0, 10.0, 0.14)
    sb.add_fog(68.0, 49.0, 0.8, 18.0, 8.0, 0.10)

    # Gameplay Anchors (verified reachable & safe-buffered!)
    sb.set_safe_spawn(42.0, 38.8)
    sb.add_portal("portal_thanh_phong_to_gia_hung", "town_gia_hung", 42.0, 60.2, "south")
    sb.add_relay("relay_thanh_phong_nam_mon", 46.2, 53.8)
    # Training dummy on upper terrace + bandit spawns in east outpost (> 1000px from safe/relay/portal!)
    sb.add_enemy("spawn_thanh_phong_moc_nhan", 30.2, 20.4, [], aggressive=False, min_buffer_px=0)
    sb.add_enemy("spawn_thanh_phong_son_tac_west", 63.8, 34.8, [(62.0, 34.4), (65.4, 35.8)], aggressive=True, min_buffer_px=240)
    sb.add_enemy("spawn_thanh_phong_son_tac_east", 71.2, 36.8, [(69.6, 37.8), (72.6, 35.6)], aggressive=True, min_buffer_px=240)
    # 3 Unlimited Starter Wu Xing Resource Nodes
    sb.add_resource("node_starter_iron_unlimited", "metal", "unlimited", 54.5, 27.5)
    sb.add_resource("node_starter_bamboo_unlimited", "wood", "unlimited", 24.5, 42.4)
    sb.add_resource("node_starter_spring_unlimited", "water", "unlimited", 28.5, 54.2)
    return sb


# ============================================================================
# 2. town_gia_hung (96 x 76m = 4416 x 2168px, Tier 0 Canal Trade Town)
# ============================================================================
def build_town_gia_hung() -> SceneBuilder:
    sb = SceneBuilder(
        zone_id="town_gia_hung",
        slug="town_gia_hung",
        world_w=96,
        world_d=76,
        biome={
            "climate": "temperate",
            "weatherDefault": "clear",
            "windStrength": 0.42,
            "windAngleRad": 0.24,
            "dayNightBias": "balanced",
            "skyTintDay": "#cfe6f4",
            "skyTintDusk": "#dd865c",
            "skyTintNight": "#152038",
            "waterKind": "canal",
            "waterTintShallow": "#7fd8cf",
            "waterTintDeep": "#0d4f6b",
            "wildlife": [
                {"kind": "bird", "count": 4},
                {"kind": "butterfly", "count": 4},
                {"kind": "fish-school", "count": 3},
                {"kind": "chicken", "count": 2},
                {"kind": "cat", "count": 2},
            ],
        },
        water_surface_y=-0.24,
    )

    # Outer natural hills framing north & south corners
    sb.add_tier("hill_n", 0, 96, 0, 9.5, 3.6, "grass", walkable=False)
    sb.add_tier("hill_nw", 0, 7.5, 9.5, 30.0, 3.6, "grass", walkable=False)
    sb.add_tier("hill_sw", 0, 7.5, 46.0, 76.0, 3.6, "grass", walkable=False)
    sb.add_tier("hill_ne", 88.5, 96, 9.5, 30.0, 3.6, "grass", walkable=False)
    sb.add_tier("hill_se", 88.5, 96, 46.0, 76.0, 3.6, "grass", walkable=False)

    # Upper Magistracy & Five-Element Guild Terrace (+1.8m, flush against north hill)
    sb.add_tier("terrace_guild_north", 16.0, 80.0, 9.5, 26.5, 1.8, "flagstone", walkable=True)
    sb.add_stair("stair_guild_w", 36.0, 28.0, 4.0, 3.6, 0.0, 1.8, "north")
    sb.add_stair("stair_guild_e", 60.0, 28.0, 4.0, 3.6, 0.0, 1.8, "north")

    # Bustling East-West Grand Canal
    canal = [(1.0, 49.0, 2.4), (24.0, 49.0, 2.5), (48.0, 49.5, 2.6), (72.0, 49.0, 2.5), (95.0, 49.0, 2.4)]
    sb.add_stream("canal_gia_hung", canal, bed_depth_m=1.25)
    sb.add_bridge("bridge_gh_west", "bridge_stone_arch.glb", 32.0, 49.2, 0.0, 3.56, 6.4, 0.22)
    sb.add_bridge("bridge_gh_east", "bridge_stone_arch.glb", 64.0, 49.2, 0.0, 3.56, 6.4, 0.22)

    # Town thoroughfares & market plazas
    sb.add_patch(8.0, 88.0, 34.0, 43.0, "flagstone", "main_east_west_ave")
    sb.add_patch(24.0, 72.0, 54.0, 68.0, "flagstone", "south_bazaar_plaza")
    sb.add_patch(29.0, 35.0, 42.0, 55.0, "flagstone", "bridge_approach_w")
    sb.add_patch(61.0, 67.0, 42.0, 55.0, "flagstone", "bridge_approach_e")

    # Upper Terrace (+1.8m) Buildings: Grand Guild Hall + flanking inns
    sb.add_building("gh_hall_main", "hall_martial_2f.glb", 48.0, 17.5, 0.0, emits_glow={"color": "#ffb956", "intensity": 5.0, "radiusM": 14.0, "offsetY": 2.4})
    sb.add_building("gh_inn_nw", "house_cottage_1f.glb", 24.5, 17.8, 0.0)
    sb.add_building("gh_inn_ne", "house_cottage_1f.glb", 71.5, 17.8, 0.0)
    sb.add_lantern(36.0, 24.8)
    sb.add_lantern(60.0, 24.8)

    # Mid Avenue (0.0m) West & East Gates + Canal-front Courtyard Walls
    sb.add_building("gh_gate_west", "village_gate_arch.glb", 14.0, 38.5, 1.5708)
    sb.add_building("gh_gate_east", "village_gate_arch.glb", 82.0, 38.5, 1.5708)
    sb.add_prop("well_stone.glb", 48.0, 38.5, 0.0, pid="gh_central_well")
    sb.add_prop("signpost_wood.glb", 42.0, 42.8, 0.0, pid="gh_signpost")
    sb.add_lantern(28.0, 43.8)
    sb.add_lantern(68.0, 43.8)

    # South Grand Bazaar (0.0m)
    sb.add_building("gh_shop_west", "shop_pavilion.glb", 22.0, 61.0, 0.0)
    sb.add_building("gh_shop_mid", "shop_pavilion.glb", 48.0, 66.5, 0.0)
    sb.add_building("gh_shop_east", "shop_pavilion.glb", 74.0, 61.0, 0.0)
    sb.add_building("gh_woodpile", "woodpile_shed.glb", 16.5, 55.5, 0.0)
    sb.add_prop("wooden_cart.glb", 38.5, 59.0, 0.4, pid="gh_cart_1")
    sb.add_prop("wooden_cart.glb", 58.0, 59.5, -0.35, pid="gh_cart_2")
    sb.add_prop("carrot_garden_bed.glb", 81.5, 56.5, 0.0, pid="gh_garden")
    sb.add_wall(40.0, 71.5, 0.0)
    sb.add_wall(44.0, 71.5, 0.0)
    sb.add_wall(52.0, 71.5, 0.0)
    sb.add_wall(56.0, 71.5, 0.0)
    sb.add_lantern(35.0, 55.0)
    sb.add_lantern(61.0, 55.0)

    # 2D Pixel Foliage
    sb.populate_hill_forest(0, 96, 0, 9.0, ["tree_pine_a.png", "tree_peach_a.png", "tree_bamboo_a.png"], 5.8, 4.2, (5.2, 6.5), seed=21)
    sb.populate_hill_forest(0, 7.0, 10.0, 29.0, ["tree_bamboo_a.png", "tree_bamboo_b.png"], 4.2, 4.8, (5.0, 6.0), seed=22)
    sb.populate_hill_forest(89.0, 96, 10.0, 29.0, ["tree_pine_a.png", "tree_peach_a.png"], 4.2, 4.8, (5.0, 6.0), seed=23)
    sb.populate_hill_forest(0, 7.0, 47.0, 75.0, ["tree_bamboo_b.png", "tree_pine_b.png"], 4.2, 5.2, (5.0, 6.0), seed=24)
    sb.populate_hill_forest(89.0, 96, 47.0, 75.0, ["tree_bamboo_a.png", "tree_pine_a.png"], 4.2, 5.2, (5.0, 6.0), seed=25)
    for sp, tx, tz, h in [
        ("tree_peach_a.png", 44.5, 43.2, 4.7),
        ("tree_peach_a.png", 52.5, 43.2, 4.7),
        ("tree_bamboo_a.png", 18.5, 31.0, 5.0),
        ("tree_bamboo_b.png", 77.5, 31.0, 5.0),
    ]:
        sb.add_foliage(sp, tx, tz, h * 0.9, h, sway=0.06, cast_shadow=True, occluder_id=f"gh_fol_{int(tx)}_{int(tz)}")
    sb.populate_stream_banks(canal, [(32.0, 49.2, 4.6), (64.0, 49.2, 4.6)], seed=205)

    sb.add_beam(48.0, 32.0, 1.8, 6.5, 18.0)
    sb.add_beam(32.0, 56.0, 0.0, 5.8, 16.0)
    sb.add_fog(48.0, 9.0, 3.8, 40.0, 10.0, 0.12)

    # Anchors
    sb.set_safe_spawn(48.0, 58.0)
    sb.add_portal("portal_gia_hung_to_thanh_phong", "zone_starter_courtyard", 10.2, 38.5, "west")
    sb.add_portal("portal_gia_hung_to_road_so_cap", "road_so_cap_giang_nam", 85.8, 38.5, "east")
    sb.add_relay("relay_town_gia_hung", 48.0, 55.2)

    # 9 Gia Hung NPCs
    sb.add_npc("npc_gia_hung_merchant", 22.0, 65.2)
    sb.add_npc("npc_gia_hung_breakthrough_gate", 48.0, 23.0)
    sb.add_npc("npc_gia_hung_thieu_lam_envoy", 70.0, 36.2)
    sb.add_npc("npc_gia_hung_beggar_outpost", 25.5, 36.2)
    sb.add_npc("npc_master_metal", 30.0, 22.8)
    sb.add_npc("npc_master_wood", 40.5, 22.8)
    sb.add_npc("npc_master_water", 55.5, 22.8)
    sb.add_npc("npc_master_fire", 65.5, 22.8)
    sb.add_npc("npc_master_earth", 74.0, 65.2)

    # 3 Gia Hung Wu Xing Nodes
    sb.add_resource("node_gia_hung_hearth_unlimited", "fire", "unlimited", 44.0, 63.0)
    sb.add_resource("node_gia_hung_escort_post_unlimited", "earth", "unlimited", 63.0, 63.5)
    sb.add_resource("node_gia_hung_rare_herb_contested", "water", "contested", 48.0, 53.6)
    return sb


# ============================================================================
# 3. road_so_cap_giang_nam (104 x 68m = 4784 x 1939px, Tier 1 Novice Convoy Hub)
# ============================================================================
def build_road_so_cap_giang_nam() -> SceneBuilder:
    sb = SceneBuilder(
        zone_id="road_so_cap_giang_nam",
        slug="road_so_cap_giang_nam",
        world_w=104,
        world_d=68,
        biome={
            "climate": "temperate",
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
            "wildlife": [
                {"kind": "bird", "count": 4},
                {"kind": "deer", "count": 2},
                {"kind": "squirrel", "count": 3},
                {"kind": "butterfly", "count": 3},
            ],
        },
        water_surface_y=-0.26,
    )

    # Scenic framing ridges (leaving open highway corridors N, S, W, E!)
    sb.add_tier("hill_nw", 0, 18.0, 0, 26.0, 3.6, "grass", walkable=False)
    sb.add_tier("hill_ne", 66.0, 104, 0, 14.0, 3.6, "grass", walkable=False)
    sb.add_tier("hill_sw", 0, 36.0, 52.0, 68.0, 3.6, "grass", walkable=False)
    sb.add_tier("hill_se", 68.0, 104, 52.0, 68.0, 3.6, "grass", walkable=False)

    # Raised +1.8m Lookout Terrace (west-north scenic ridge overlooking highway!)
    sb.add_tier("terrace_lookout", 28.0, 46.0, 16.0, 27.5, 1.8, "dirt", walkable=True)
    sb.add_stair("stair_lookout_s", 37.0, 29.0, 3.6, 3.6, 0.0, 1.8, "north")

    # North-South Jiangnan River crossing highway near x=56
    river = [(58.0, 1.0, 2.3), (57.0, 18.0, 2.4), (55.5, 36.0, 2.5), (56.5, 52.0, 2.4), (58.0, 67.0, 2.3)]
    sb.add_stream("river_jiangnan_road", river, bed_depth_m=1.22)
    # Two East-West bridges (`rotY=1.5708` spans along X!)
    sb.add_bridge("bridge_convoy_main", "bridge_stone_arch.glb", 55.5, 36.0, 1.5708, 3.56, 6.4, 0.22)
    sb.add_bridge("bridge_north_trail", "bridge_wood_rustic.glb", 57.0, 19.5, 1.5708, 3.26, 5.6, 0.12)

    # Crossroads highway dirt/flagstone network
    sb.add_patch(6.0, 98.0, 33.0, 39.0, "dirt", "main_ew_highway")
    sb.add_patch(20.0, 26.0, 9.0, 35.0, "dirt", "branch_thieu_lam")
    sb.add_patch(48.0, 54.0, 8.0, 35.0, "dirt", "branch_vo_dang")
    sb.add_patch(45.0, 51.0, 37.0, 62.0, "dirt", "branch_cai_bang")

    # Roadside Post-Station Pavilion + Lookout Watch Shed + Outlaw Ambush Camps
    sb.add_building("road_tea_pavilion", "shop_pavilion.glb", 26.0, 42.8, 0.0)
    sb.add_building("road_lookout_shed", "woodpile_shed.glb", 37.0, 20.5, 0.0)
    sb.add_prop("wooden_cart.glb", 32.5, 42.2, 0.25, pid="road_cart")
    sb.add_prop("signpost_wood.glb", 44.5, 32.5, 0.0, pid="road_sign_cross")
    sb.add_lantern(22.5, 39.8)
    sb.add_lantern(50.5, 33.0)
    sb.add_lantern(60.5, 33.0)

    # East Bandit Ambush Clearing (well east of river & west safe hub!)
    sb.add_building("road_bandit_tent_n", "bandit_camp_tent.glb", 78.5, 22.5, -0.35)
    sb.add_building("road_bandit_tent_s", "bandit_camp_tent.glb", 82.0, 45.5, 0.45)
    sb.add_prop("campfire_stone.glb", 75.5, 26.8, 0.0, emits_glow={"color": "#ff7a2e", "intensity": 5.6, "radiusM": 12.0, "offsetY": 0.7, "alwaysLit": True}, pid="road_camp_fire")
    sb.add_fence(76.0, 19.2, 0.0, "bandit_palisade.glb")
    sb.add_fence(79.5, 19.2, 0.0, "bandit_palisade.glb")
    sb.add_fence(86.0, 44.5, 1.5708, "bandit_palisade.glb")

    # 2D Pixel Forests
    sb.populate_hill_forest(0, 17.5, 0, 25.0, ["tree_pine_a.png", "tree_pine_b.png", "tree_bamboo_a.png"], 5.2, 4.8, (5.2, 6.4), seed=31)
    sb.populate_hill_forest(66.5, 104, 0, 13.5, ["tree_pine_a.png", "tree_pine_b.png"], 5.5, 4.4, (5.2, 6.5), seed=32)
    sb.populate_hill_forest(0, 35.5, 52.5, 68.0, ["tree_bamboo_a.png", "tree_bamboo_b.png", "tree_peach_a.png"], 5.4, 4.8, (5.0, 6.2), seed=33)
    sb.populate_hill_forest(68.5, 104, 52.5, 68.0, ["tree_pine_a.png", "tree_bamboo_a.png"], 5.4, 4.8, (5.0, 6.2), seed=34)
    sb.populate_stream_banks(river, [(55.5, 36.0, 4.8), (57.0, 19.5, 4.4)], seed=305)
    for sp, bx, bz, s in [
        ("wildflowers.png", 18.0, 32.0, 1.4),
        ("bush_cluster.png", 44.0, 42.0, 1.6),
        ("wildflowers.png", 64.5, 32.0, 1.4),
        ("bush_cluster.png", 68.0, 43.0, 1.6),
    ]:
        sb.add_foliage(sp, bx, bz, s * 1.1, s * 0.9, sway=0.09, cast_shadow=False)

    sb.add_beam(36.0, 34.0, 0.0, 6.5, 18.0)
    sb.add_beam(72.0, 36.0, 0.0, 6.0, 17.0)
    sb.add_fog(56.0, 12.0, 1.8, 22.0, 12.0, 0.14)

    # Anchors (5 Bidirectional Portals linking Gia Hung, 3 Sects, and Lac Duong!)
    sb.set_safe_spawn(20.0, 36.0)
    sb.add_portal("portal_road_to_gia_hung", "town_gia_hung", 8.5, 36.0, "west")
    sb.add_portal("portal_road_to_thieu_lam", "sect_tung_son_thieu_lam", 23.0, 10.5, "north")
    sb.add_portal("portal_road_to_vo_dang", "sect_vo_dang", 51.0, 9.5, "north")
    sb.add_portal("portal_road_to_cai_bang", "sect_cai_bang", 48.0, 61.5, "south")
    sb.add_portal("portal_road_to_lac_duong", "town_lac_duong", 95.5, 36.0, "east")
    sb.add_relay("relay_road_so_cap", 26.0, 36.0)

    # 3 Bandit Ambush Spawns (east of river, well outside all portal/relay buffers!)
    sb.add_enemy("spawn_bandit_ambush_1", 70.0, 26.0, [(67.5, 25.0), (72.5, 27.5)], aggressive=True, min_buffer_px=240)
    sb.add_enemy("spawn_bandit_ambush_2", 74.0, 38.5, [(71.0, 37.5), (77.0, 39.5)], aggressive=True, min_buffer_px=240)
    sb.add_enemy("spawn_bandit_ambush_3", 77.5, 46.5, [(75.0, 45.5), (79.5, 47.5)], aggressive=True, min_buffer_px=240)
    # Road Timber Resource Node
    sb.add_resource("node_road_timber_unlimited", "wood", "unlimited", 39.5, 45.5)
    return sb


# ============================================================================
# 4. sect_tung_son_thieu_lam (100 x 76m = 4600 x 2168px, Tier 1 3-Tier Abbey)
# ============================================================================
def build_sect_tung_son_thieu_lam() -> SceneBuilder:
    sb = SceneBuilder(
        zone_id="sect_tung_son_thieu_lam",
        slug="sect_tung_son_thieu_lam",
        world_w=100,
        world_d=76,
        biome={
            "climate": "mountain",
            "weatherDefault": "falling-leaves",
            "windStrength": 0.48,
            "windAngleRad": 0.25,
            "dayNightBias": "balanced",
            "skyTintDay": "#d8e4ec",
            "skyTintDusk": "#d68052",
            "skyTintNight": "#141e33",
            "waterKind": "stream",
            "waterTintShallow": "#80d8d4",
            "waterTintDeep": "#124c68",
            "wildlife": [
                {"kind": "crane", "count": 3},
                {"kind": "bird", "count": 4},
                {"kind": "squirrel", "count": 2},
            ],
        },
        water_surface_y=-0.25,
    )

    # Outer Songshan peaks (+6.2m, walkable=False)
    sb.add_tier("peak_north", 0, 100, 0, 9.5, 6.2, "grass", walkable=False)
    sb.add_tier("peak_west", 0, 12.0, 9.5, 66.0, 6.2, "grass", walkable=False)
    sb.add_tier("peak_east", 88.0, 100, 9.5, 66.0, 6.2, "grass", walkable=False)

    # 3-Tier Ascending Mountain Abbey: 0.0m -> +2.2m -> +4.4m (nested flush with ZERO trenches!)
    sb.add_tier("tier1_arhat_court", 14.0, 86.0, 9.5, 47.0, 2.2, "flagstone", walkable=True)
    sb.add_tier("tier2_mahavira", 20.0, 80.0, 9.5, 25.0, 4.4, "flagstone", walkable=True)
    # Grand staircases
    sb.add_stair("stair_sl_lower", 50.0, 48.8, 5.2, 4.2, 0.0, 2.2, "north")
    sb.add_stair("stair_sl_upper_w", 38.0, 26.6, 3.8, 3.8, 2.2, 4.4, "north")
    sb.add_stair("stair_sl_upper_e", 62.0, 26.6, 3.8, 3.8, 2.2, 4.4, "north")

    # Mountain Spring Brook at foot of stairs
    brook = [(12.0, 56.5, 2.2), (32.0, 56.2, 2.3), (50.0, 56.5, 2.4), (68.0, 56.2, 2.3), (88.0, 56.5, 2.2)]
    sb.add_stream("brook_songshan", brook, bed_depth_m=1.18)
    sb.add_bridge("bridge_sl_gate", "bridge_stone_arch.glb", 50.0, 56.5, 0.0, 3.56, 6.4, 0.22)

    sb.add_patch(45.0, 55.0, 50.0, 71.0, "flagstone", "sl_south_approach")
    sb.add_patch(24.0, 76.0, 60.5, 67.5, "dirt", "sl_outer_walk")

    # Tier 2 (+4.4m): Grand Mahavira Hall + courtyard walls
    sb.add_building("sl_mahavira_hall", "hall_martial_2f.glb", 50.0, 16.5, 0.0, emits_glow={"color": "#ffc058", "intensity": 5.4, "radiusM": 15.0, "offsetY": 2.6})
    for wx_w in (26.0, 30.0, 70.0, 74.0):
        sb.add_wall(wx_w, 14.0, 0.0)
    sb.add_lantern(42.0, 22.8)
    sb.add_lantern(58.0, 22.8)

    # Tier 1 (+2.2m): Flanking Monk Halls + Arhat Courtyard Well + Lanterns
    sb.add_building("sl_monk_west", "house_cottage_1f.glb", 23.5, 36.5, 0.0)
    sb.add_building("sl_monk_east", "house_cottage_1f.glb", 76.5, 36.5, 0.0)
    sb.add_prop("well_stone.glb", 32.0, 42.5, 0.0, pid="sl_well")
    sb.add_lantern(44.0, 44.5)
    sb.add_lantern(56.0, 44.5)

    # Tier 0 (0.0m): Grand Mountain Gate
    sb.add_building("sl_mountain_gate", "village_gate_arch.glb", 50.0, 64.2, 0.0)
    sb.add_wall(44.0, 64.2, 0.0)
    sb.add_wall(56.0, 64.2, 0.0)
    sb.add_lantern(46.0, 61.5)
    sb.add_lantern(54.0, 61.5)

    # Ancient Mountain Pines on +6.2m Peaks
    sb.populate_hill_forest(0, 100, 0, 9.0, ["tree_pine_a.png", "tree_pine_b.png"], 5.2, 4.0, (5.5, 7.0), seed=41)
    sb.populate_hill_forest(0, 11.5, 10.0, 65.0, ["tree_pine_a.png", "tree_pine_b.png"], 4.6, 5.2, (5.2, 6.6), seed=42)
    sb.populate_hill_forest(88.5, 100, 10.0, 65.0, ["tree_pine_a.png", "tree_pine_b.png"], 4.6, 5.2, (5.2, 6.6), seed=43)
    for sp, tx, tz, h in [
        ("tree_pine_a.png", 34.5, 17.5, 5.4),
        ("tree_pine_b.png", 65.5, 17.5, 5.4),
        ("tree_pine_a.png", 20.0, 62.5, 5.2),
        ("tree_pine_b.png", 80.0, 62.5, 5.2),
    ]:
        sb.add_foliage(sp, tx, tz, h * 0.9, h, sway=0.04, cast_shadow=True, occluder_id=f"sl_fol_{int(tx)}_{int(tz)}")
    sb.populate_stream_banks(brook, [(50.0, 56.5, 4.8)], seed=405)

    sb.add_beam(50.0, 20.0, 4.4, 7.0, 20.0)
    sb.add_beam(50.0, 38.0, 2.2, 6.2, 18.0)
    sb.add_fog(50.0, 10.0, 6.4, 42.0, 12.0, 0.16)
    sb.add_fog(22.0, 48.0, 2.4, 18.0, 10.0, 0.12)

    # Anchors
    sb.set_safe_spawn(50.0, 40.0)
    sb.add_portal("portal_thieu_lam_to_road_so_cap", "road_so_cap_giang_nam", 50.0, 68.5, "south")
    sb.add_relay("relay_tung_son_thieu_lam", 55.2, 61.5)
    sb.add_npc("npc_thieu_lam_huyen_tu", 50.0, 22.8)
    sb.add_npc("npc_thieu_lam_huyen_kho", 43.0, 36.5)
    sb.add_npc("npc_thieu_lam_kho_tue", 57.0, 36.5)
    sb.add_npc("npc_thieu_lam_huyen_tich", 32.5, 36.5)
    sb.add_npc("npc_thieu_lam_tao_dia_tang", 67.5, 36.5)
    sb.add_resource("node_thieu_lam_ancient_ore_contested", "metal", "contested", 78.5, 43.0)
    return sb


# ============================================================================
# 5. sect_vo_dang (104 x 78m = 4784 x 2225px, Tier 1 4-Tier Cloud Peaks)
# ============================================================================
def build_sect_vo_dang() -> SceneBuilder:
    sb = SceneBuilder(
        zone_id="sect_vo_dang",
        slug="sect_vo_dang",
        world_w=104,
        world_d=78,
        biome={
            "climate": "alpine",
            "weatherDefault": "mist",
            "windStrength": 0.50,
            "windAngleRad": 0.22,
            "dayNightBias": "balanced",
            "skyTintDay": "#c6dff0",
            "skyTintDusk": "#ce8468",
            "skyTintNight": "#131f38",
            "waterKind": "stream",
            "waterTintShallow": "#8ae5e0",
            "waterTintDeep": "#125a7a",
            "wildlife": [
                {"kind": "crane", "count": 4},
                {"kind": "bird", "count": 3},
                {"kind": "butterfly", "count": 2},
            ],
        },
        water_surface_y=-0.25,
    )

    # Cloud-wreathed outer alpine peaks (+7.6m, walkable=False)
    sb.add_tier("wd_peak_n", 0, 104, 0, 8.5, 7.6, "grass", walkable=False)
    sb.add_tier("wd_peak_w", 0, 12.0, 8.5, 68.0, 7.6, "grass", walkable=False)
    sb.add_tier("wd_peak_e", 92.0, 104, 8.5, 68.0, 7.6, "grass", walkable=False)

    # 4-Tier Ascending Cloud Steps: 0.0 -> +2.0 -> +4.0 -> +6.0m (nested flush with ZERO trenches!)
    sb.add_tier("wd_tier1_sword", 14.0, 90.0, 8.5, 54.0, 2.0, "flagstone", walkable=True)
    sb.add_tier("wd_tier2_taiji", 18.0, 86.0, 8.5, 38.0, 4.0, "flagstone", walkable=True)
    sb.add_tier("wd_tier3_summit", 26.0, 78.0, 8.5, 22.0, 6.0, "flagstone", walkable=True)

    sb.add_stair("stair_wd_0_to_1", 52.0, 55.6, 5.0, 4.0, 0.0, 2.0, "north")
    sb.add_stair("stair_wd_1_to_2_w", 38.0, 39.6, 3.8, 3.8, 2.0, 4.0, "north")
    sb.add_stair("stair_wd_1_to_2_e", 66.0, 39.6, 3.8, 3.8, 2.0, 4.0, "north")
    sb.add_stair("stair_wd_2_to_3", 52.0, 23.6, 4.8, 3.8, 4.0, 6.0, "north")

    # Jade Cloud Stream at base (0.0m)
    brook = [(12.0, 62.0, 2.2), (32.0, 61.5, 2.3), (52.0, 62.0, 2.4), (72.0, 61.5, 2.3), (92.0, 62.0, 2.2)]
    sb.add_stream("brook_wudang", brook, bed_depth_m=1.18)
    sb.add_bridge("bridge_wd_entry", "bridge_stone_arch.glb", 52.0, 62.0, 0.0, 3.56, 6.4, 0.22)
    sb.add_patch(47.0, 57.0, 57.0, 73.0, "flagstone", "wd_trailhead")

    # Tier 3 (+6.0m): Purple Cloud Golden Hall
    sb.add_building("wd_purple_hall", "hall_martial_2f.glb", 52.0, 14.8, 0.0, emits_glow={"color": "#ffe296", "intensity": 5.4, "radiusM": 15.0, "offsetY": 2.6})
    sb.add_lantern(44.5, 20.5, color="#ffe296")
    sb.add_lantern(59.5, 20.5, color="#ffe296")

    # Tier 2 (+4.0m): Flanking Daoist Study Halls
    sb.add_building("wd_study_west", "house_cottage_1f.glb", 26.5, 31.0, 0.0)
    sb.add_building("wd_study_east", "house_cottage_1f.glb", 77.5, 31.0, 0.0)
    sb.add_lantern(44.5, 36.2, color="#ffe296")
    sb.add_lantern(59.5, 36.2, color="#ffe296")

    # Tier 1 (+2.0m): Sword-Testing Pavilion & Well
    sb.add_building("wd_pavilion_west", "shop_pavilion.glb", 24.0, 47.0, 0.0)
    sb.add_prop("well_stone.glb", 78.0, 47.5, 0.0, pid="wd_well")
    sb.add_lantern(46.0, 52.2)
    sb.add_lantern(58.0, 52.2)

    # Tier 0 (0.0m): Mountain Gate
    sb.add_building("wd_gate_south", "village_gate_arch.glb", 52.0, 68.5, 0.0)

    # Alpine Pine Forests on +7.6m Peaks + Cloud Fog Sheets!
    sb.populate_hill_forest(0, 104, 0, 8.2, ["tree_pine_a.png", "tree_pine_b.png"], 5.2, 3.8, (5.5, 7.2), seed=51)
    sb.populate_hill_forest(0, 11.5, 9.0, 67.0, ["tree_pine_a.png", "tree_pine_b.png"], 4.6, 5.2, (5.2, 6.8), seed=52)
    sb.populate_hill_forest(92.5, 104, 9.0, 67.0, ["tree_pine_a.png", "tree_pine_b.png"], 4.6, 5.2, (5.2, 6.8), seed=53)
    for sp, tx, tz, h in [
        ("tree_pine_a.png", 35.0, 15.5, 5.6),
        ("tree_pine_b.png", 69.0, 15.5, 5.6),
        ("tree_peach_a.png", 36.0, 47.5, 4.6),
        ("tree_peach_a.png", 68.0, 47.5, 4.6),
    ]:
        sb.add_foliage(sp, tx, tz, h * 0.9, h, sway=0.04, cast_shadow=True, occluder_id=f"wd_fol_{int(tx)}_{int(tz)}")
    sb.populate_stream_banks(brook, [(52.0, 62.0, 4.8)], seed=505)

    sb.add_beam(52.0, 18.0, 6.0, 7.2, 22.0)
    sb.add_beam(52.0, 34.0, 4.0, 6.4, 20.0)
    sb.add_fog(52.0, 9.5, 7.8, 46.0, 14.0, 0.18)
    sb.add_fog(26.0, 40.0, 4.2, 24.0, 12.0, 0.14)
    sb.add_fog(78.0, 40.0, 4.2, 24.0, 12.0, 0.14)

    # Anchors
    sb.set_safe_spawn(52.0, 48.0)
    sb.add_portal("portal_vo_dang_to_road_so_cap", "road_so_cap_giang_nam", 52.0, 72.5, "south")
    sb.add_relay("relay_vo_dang_tu_tieu", 57.5, 66.5)
    sb.add_npc("npc_vo_dang_truong_mon", 52.0, 20.2)
    sb.add_npc("npc_vo_dang_truong_tam_phong", 45.5, 20.2)
    sb.add_npc("npc_vo_dang_du_lien_chau", 44.0, 32.5)
    sb.add_npc("npc_vo_dang_truong_tung_khe", 60.0, 32.5)
    sb.add_resource("node_vo_dang_cloud_herb_unlimited", "wood", "unlimited", 72.0, 49.5)
    return sb


# ============================================================================
# 6. sect_cai_bang (94 x 72m = 4324 x 2053px, Tier 1 Riverside Beggar Sanctuary)
# ============================================================================
def build_sect_cai_bang() -> SceneBuilder:
    sb = SceneBuilder(
        zone_id="sect_cai_bang",
        slug="sect_cai_bang",
        world_w=94,
        world_d=72,
        biome={
            "climate": "temperate",
            "weatherDefault": "clear",
            "windStrength": 0.45,
            "windAngleRad": 0.34,
            "dayNightBias": "warm",
            "skyTintDay": "#dce2d4",
            "skyTintDusk": "#e2834e",
            "skyTintNight": "#192030",
            "waterKind": "river",
            "waterTintShallow": "#76cfc2",
            "waterTintDeep": "#124c5c",
            "wildlife": [
                {"kind": "bird", "count": 4},
                {"kind": "chicken", "count": 3},
                {"kind": "cat", "count": 2},
                {"kind": "fireflies", "count": 4},
            ],
        },
        water_surface_y=-0.25,
    )

    sb.add_tier("cb_hill_n", 0, 94, 0, 9.5, 3.6, "grass", walkable=False)
    sb.add_tier("cb_hill_w", 0, 8.5, 9.5, 62.0, 3.6, "grass", walkable=False)
    sb.add_tier("cb_hill_e", 85.5, 94, 9.5, 62.0, 3.6, "grass", walkable=False)

    # Raised +1.8m Dragon-Subduing Assembly Terrace (flush against north hill)
    sb.add_tier("cb_terrace_north", 20.0, 74.0, 9.5, 26.5, 1.8, "flagstone", walkable=True)
    sb.add_stair("stair_cb_center", 47.0, 28.0, 4.6, 3.6, 0.0, 1.8, "north")

    # Rustic Jiangnan River Bend
    river = [(8.5, 49.5, 2.3), (28.0, 50.5, 2.4), (47.0, 49.5, 2.5), (66.0, 50.5, 2.4), (85.5, 49.5, 2.3)]
    sb.add_stream("river_cai_bang", river, bed_depth_m=1.18)
    sb.add_bridge("bridge_cb_west", "bridge_wood_rustic.glb", 32.0, 50.2, 0.0, 3.26, 5.6, 0.12)
    sb.add_bridge("bridge_cb_east", "bridge_wood_rustic.glb", 62.0, 50.2, 0.0, 3.26, 5.6, 0.12)

    sb.add_patch(20.0, 74.0, 30.0, 45.0, "dirt", "cb_camp_ground")
    sb.add_patch(28.0, 66.0, 54.0, 66.0, "dirt", "cb_south_road")

    # Upper Terrace (+1.8m): Hero's Hall + Elder Lodge
    sb.add_building("cb_hall_main", "hall_martial_2f.glb", 47.0, 17.0, 0.0, emits_glow={"color": "#ffaa44", "intensity": 5.2, "radiusM": 14.0, "offsetY": 2.4})
    sb.add_building("cb_elder_west", "house_cottage_1f.glb", 26.5, 17.8, 0.0)
    sb.add_lantern(40.0, 24.5)
    sb.add_lantern(54.0, 24.5)

    # Camp Courtyard (0.0m): Bonfires, Beggar Tents, Communal Kitchen/Well/Garden
    sb.add_building("cb_tent_w", "bandit_camp_tent.glb", 21.0, 35.0, 0.28)
    sb.add_building("cb_tent_e", "bandit_camp_tent.glb", 73.0, 35.0, -0.28)
    sb.add_building("cb_shed", "woodpile_shed.glb", 72.0, 42.5, 0.0)
    sb.add_prop("campfire_stone.glb", 36.5, 37.5, 0.0, emits_glow={"color": "#ff782c", "intensity": 5.8, "radiusM": 13.0, "offsetY": 0.7, "alwaysLit": True}, pid="cb_fire_w")
    sb.add_prop("campfire_stone.glb", 57.5, 37.5, 0.0, emits_glow={"color": "#ff782c", "intensity": 5.8, "radiusM": 13.0, "offsetY": 0.7, "alwaysLit": True}, pid="cb_fire_e")
    sb.add_prop("well_stone.glb", 21.0, 42.5, 0.0, pid="cb_well")
    sb.add_prop("carrot_garden_bed.glb", 19.0, 58.5, 0.0, pid="cb_garden")
    sb.add_prop("wooden_cart.glb", 74.5, 58.0, -0.4, pid="cb_cart")
    sb.add_building("cb_gate_south", "village_gate_arch.glb", 47.0, 61.5, 0.0)

    # 2D Pixel Bamboo & Pine Forests
    sb.populate_hill_forest(0, 94, 0, 9.0, ["tree_bamboo_a.png", "tree_bamboo_b.png", "tree_pine_a.png"], 5.2, 4.2, (5.2, 6.5), seed=61)
    sb.populate_hill_forest(0, 8.2, 10.0, 61.0, ["tree_bamboo_a.png", "tree_bamboo_b.png"], 4.2, 5.0, (5.0, 6.2), seed=62)
    sb.populate_hill_forest(85.8, 94, 10.0, 61.0, ["tree_bamboo_a.png", "tree_pine_b.png"], 4.2, 5.0, (5.0, 6.2), seed=63)
    sb.populate_stream_banks(river, [(32.0, 50.2, 4.4), (62.0, 50.2, 4.4)], seed=605)

    sb.add_beam(47.0, 32.0, 1.8, 6.2, 18.0)
    sb.add_fog(47.0, 10.0, 3.8, 36.0, 10.0, 0.12)

    # Anchors
    sb.set_safe_spawn(47.0, 39.5)
    sb.add_portal("portal_cai_bang_to_road_so_cap", "road_so_cap_giang_nam", 47.0, 65.8, "south")
    sb.add_relay("relay_cai_bang_temple", 52.5, 58.8)
    sb.add_npc("npc_cai_bang_kieu_phong", 47.0, 23.0)
    sb.add_npc("npc_cai_bang_hong_that_cong", 55.5, 23.0)
    sb.add_npc("npc_cai_bang_lo_huu_cuoc", 38.5, 23.0)
    sb.add_npc("npc_cai_bang_truong_lao_tinh_y", 33.5, 34.5)
    sb.add_npc("npc_cai_bang_truong_lao_o_y", 60.5, 34.5)
    sb.add_resource("node_cai_bang_hearth_unlimited", "fire", "unlimited", 47.0, 44.5)
    return sb


# ============================================================================
# 7. town_lac_duong (104 x 80m = 4784 x 2282px, Tier 2 Imperial Capital)
# ============================================================================
def build_town_lac_duong() -> SceneBuilder:
    sb = SceneBuilder(
        zone_id="town_lac_duong",
        slug="town_lac_duong",
        world_w=104,
        world_d=80,
        biome={
            "climate": "temperate",
            "weatherDefault": "clear",
            "windStrength": 0.38,
            "windAngleRad": 0.20,
            "dayNightBias": "balanced",
            "skyTintDay": "#d4e6f4",
            "skyTintDusk": "#e08456",
            "skyTintNight": "#151e34",
            "waterKind": "canal",
            "waterTintShallow": "#7ad6cc",
            "waterTintDeep": "#0e4b68",
            "wildlife": [
                {"kind": "bird", "count": 5},
                {"kind": "butterfly", "count": 3},
                {"kind": "fish-school", "count": 3},
                {"kind": "cat", "count": 2},
            ],
        },
        water_surface_y=-0.25,
    )

    sb.add_tier("ld_hill_n", 0, 104, 0, 8.5, 5.2, "grass", walkable=False)
    sb.add_tier("ld_hill_nw", 0, 7.5, 8.5, 40.0, 4.0, "grass", walkable=False)
    sb.add_tier("ld_hill_ne", 96.5, 104, 8.5, 40.0, 4.0, "grass", walkable=False)

    # 3-Tier Imperial Capital: 0.0m Bazaar/Canal -> +2.0m Guild Promenade -> +3.8m Imperial Yamen (nested flush!)
    sb.add_tier("ld_tier1_guild", 14.0, 90.0, 8.5, 41.5, 2.0, "flagstone", walkable=True)
    sb.add_tier("ld_tier2_yamen", 28.0, 76.0, 8.5, 21.5, 3.8, "flagstone", walkable=True)
    sb.add_stair("stair_ld_1w", 36.0, 43.2, 4.2, 3.8, 0.0, 2.0, "north")
    sb.add_stair("stair_ld_1e", 68.0, 43.2, 4.2, 3.8, 0.0, 2.0, "north")
    sb.add_stair("stair_ld_2c", 52.0, 23.0, 5.0, 3.6, 2.0, 3.8, "north")

    # Grand Imperial Canal spanned by 3 Stone Arch Bridges
    canal = [(1.0, 58.0, 2.5), (34.0, 58.0, 2.6), (52.0, 58.0, 2.6), (70.0, 58.0, 2.6), (103.0, 58.0, 2.5)]
    sb.add_stream("canal_lac_duong", canal, bed_depth_m=1.28)
    sb.add_bridge("bridge_ld_w", "bridge_stone_arch.glb", 26.0, 58.0, 0.0, 3.56, 6.4, 0.22)
    sb.add_bridge("bridge_ld_c", "bridge_stone_arch.glb", 52.0, 58.0, 0.0, 3.56, 6.4, 0.22)
    sb.add_bridge("bridge_ld_e", "bridge_stone_arch.glb", 78.0, 58.0, 0.0, 3.56, 6.4, 0.22)

    sb.add_patch(8.0, 96.0, 45.0, 53.5, "flagstone", "ld_grand_boulevard")
    sb.add_patch(16.0, 88.0, 63.0, 74.0, "flagstone", "ld_south_market")

    # Tier 2 (+3.8m): Imperial Yamen
    sb.add_building("ld_yamen_hall", "hall_martial_2f.glb", 52.0, 14.8, 0.0, emits_glow={"color": "#ffc45e", "intensity": 5.5, "radiusM": 15.0, "offsetY": 2.6})
    for wx_w in (34.0, 38.0, 66.0, 70.0):
        sb.add_wall(wx_w, 13.0, 0.0)
    sb.add_lantern(44.5, 19.8)
    sb.add_lantern(59.5, 19.8)

    # Tier 1 (+2.0m): Guild Mansions & Courtyard
    sb.add_building("ld_guild_w", "house_cottage_1f.glb", 23.0, 31.5, 0.0)
    sb.add_building("ld_guild_e", "house_cottage_1f.glb", 81.0, 31.5, 0.0)
    sb.add_lantern(36.0, 39.8)
    sb.add_lantern(68.0, 39.8)

    # Tier 0 (0.0m): West & East Imperial Gates + South Market Pavilions
    sb.add_building("ld_gate_west", "village_gate_arch.glb", 14.5, 49.0, 1.5708)
    sb.add_building("ld_gate_east", "village_gate_arch.glb", 89.5, 49.0, 1.5708)
    sb.add_building("ld_shop_w", "shop_pavilion.glb", 26.0, 69.5, 0.0)
    sb.add_building("ld_shop_c", "shop_pavilion.glb", 52.0, 71.0, 0.0)
    sb.add_building("ld_shop_e", "shop_pavilion.glb", 78.0, 69.5, 0.0)
    sb.add_prop("well_stone.glb", 40.0, 66.0, 0.0, pid="ld_well")
    sb.add_prop("wooden_cart.glb", 64.0, 66.5, -0.35, pid="ld_cart")
    sb.add_lantern(46.0, 52.5)
    sb.add_lantern(58.0, 52.5)

    # 2D Pixel Trees
    sb.populate_hill_forest(0, 104, 0, 8.2, ["tree_pine_a.png", "tree_pine_b.png", "tree_peach_a.png"], 5.6, 3.8, (5.4, 6.8), seed=71)
    sb.populate_hill_forest(0, 7.2, 9.0, 39.0, ["tree_bamboo_a.png", "tree_pine_a.png"], 4.2, 5.0, (5.0, 6.2), seed=72)
    sb.populate_hill_forest(96.8, 104, 9.0, 39.0, ["tree_bamboo_b.png", "tree_pine_b.png"], 4.2, 5.0, (5.0, 6.2), seed=73)
    sb.populate_stream_banks(canal, [(26.0, 58.0, 4.6), (52.0, 58.0, 4.6), (78.0, 58.0, 4.6)], seed=705)

    sb.add_beam(52.0, 20.0, 3.8, 7.0, 20.0)
    sb.add_beam(52.0, 48.0, 0.0, 6.4, 18.0)
    sb.add_fog(52.0, 8.5, 5.4, 46.0, 12.0, 0.13)

    # Anchors
    sb.set_safe_spawn(52.0, 49.5)
    sb.add_portal("portal_lac_duong_to_road_so_cap", "road_so_cap_giang_nam", 10.5, 49.0, "west")
    sb.add_portal("portal_lac_duong_to_road_hiem_dia", "road_hiem_dia_tay_nam", 93.5, 49.0, "east")
    sb.add_relay("relay_town_lac_duong", 57.5, 49.5)

    # 10 Lac Duong NPCs
    sb.add_npc("npc_lac_duong_magistrate", 52.0, 19.6)
    sb.add_npc("npc_lac_duong_merchant", 26.0, 65.5)
    sb.add_npc("npc_lac_duong_breakthrough_gate", 52.0, 28.5)
    sb.add_npc("npc_lac_duong_beggar_intel", 39.0, 49.5)
    sb.add_npc("npc_lac_duong_escort", 78.0, 65.5)
    sb.add_npc("npc_lac_duong_master_metal", 33.0, 33.5)
    sb.add_npc("npc_lac_duong_master_wood", 43.0, 33.5)
    sb.add_npc("npc_lac_duong_master_water", 52.0, 33.5)
    sb.add_npc("npc_lac_duong_master_fire", 61.0, 33.5)
    sb.add_npc("npc_lac_duong_master_earth", 71.0, 33.5)

    sb.add_resource("node_lac_duong_black_iron_contested", "metal", "contested", 86.0, 37.5)
    sb.add_resource("node_lac_duong_earth_depot_unlimited", "earth", "unlimited", 68.5, 73.5)
    return sb


# ============================================================================
# 8. road_hiem_dia_tay_nam (108 x 70m = 4968 x 1996px, Tier 2 PvP Convoy Pass)
# ============================================================================
def build_road_hiem_dia_tay_nam() -> SceneBuilder:
    sb = SceneBuilder(
        zone_id="road_hiem_dia_tay_nam",
        slug="road_hiem_dia_tay_nam",
        world_w=108,
        world_d=70,
        biome={
            "climate": "highland",
            "weatherDefault": "rain",
            "windStrength": 0.62,
            "windAngleRad": 0.40,
            "dayNightBias": "twilight",
            "skyTintDay": "#9cb4c2",
            "skyTintDusk": "#b86b52",
            "skyTintNight": "#121a2a",
            "waterKind": "river",
            "waterTintShallow": "#66b8b2",
            "waterTintDeep": "#0c3c52",
            "wildlife": [
                {"kind": "bird", "count": 3},
                {"kind": "deer", "count": 2},
                {"kind": "bat", "count": 2},
            ],
        },
        water_surface_y=-0.26,
    )

    # Steep Canyon Walls (+4.2m, walkable=False)
    sb.add_tier("hd_canyon_n", 0, 108, 0, 10.0, 4.2, "grass", walkable=False)
    sb.add_tier("hd_canyon_sw", 0, 42.0, 54.0, 70.0, 4.2, "grass", walkable=False)
    sb.add_tier("hd_canyon_se", 66.0, 108, 54.0, 70.0, 4.2, "grass", walkable=False)

    # Central +2.2m Ambush Ridge flush against north canyon cliff!
    sb.add_tier("hd_ridge_center", 42.0, 66.0, 10.0, 27.5, 2.2, "dirt", walkable=True)
    sb.add_stair("stair_hd_ridge_w", 40.5, 21.5, 3.6, 3.8, 0.0, 2.2, "east")
    sb.add_stair("stair_hd_ridge_e", 67.5, 21.5, 3.6, 3.8, 0.0, 2.2, "west")

    # Twin Mountain Gorge Streams crossed by Bridges
    stream_w = [(32.0, 10.0, 2.2), (31.5, 37.0, 2.4), (33.0, 55.0, 2.2)]
    stream_e = [(76.0, 10.0, 2.2), (76.5, 37.0, 2.4), (75.0, 55.0, 2.2)]
    sb.add_stream("gorge_west", stream_w, bed_depth_m=1.25)
    sb.add_stream("gorge_east", stream_e, bed_depth_m=1.25)
    sb.add_bridge("bridge_hd_west", "bridge_stone_arch.glb", 31.5, 37.0, 1.5708, 3.56, 6.4, 0.22)
    sb.add_bridge("bridge_hd_east", "bridge_wood_rustic.glb", 76.5, 37.0, 1.5708, 3.26, 5.6, 0.12)

    sb.add_patch(6.0, 102.0, 34.0, 40.5, "dirt", "hd_convoy_road")
    sb.add_patch(50.0, 58.0, 39.0, 65.0, "dirt", "hd_south_dao_hoa_trail")

    # West Garrison Outpost + Ridge Outlaw Stronghold
    sb.add_building("hd_gate_west", "village_gate_arch.glb", 14.5, 37.0, 1.5708)
    sb.add_building("hd_garrison_shed", "shop_pavilion.glb", 21.5, 27.5, 0.0)
    sb.add_prop("campfire_stone.glb", 22.0, 43.5, 0.0, emits_glow={"color": "#ff7a2e", "intensity": 5.8, "radiusM": 13.0, "offsetY": 0.7, "alwaysLit": True}, pid="hd_garrison_fire")
    sb.add_building("hd_bandit_ridge_tent", "bandit_camp_tent.glb", 54.0, 17.5, 0.0)
    sb.add_prop("campfire_stone.glb", 54.0, 22.5, 0.0, emits_glow={"color": "#ff6a22", "intensity": 5.8, "radiusM": 13.0, "offsetY": 0.7, "alwaysLit": True}, pid="hd_ridge_fire")
    sb.add_building("hd_bandit_east_tent", "bandit_camp_tent.glb", 88.5, 24.5, -0.3)
    sb.add_fence(86.0, 21.0, 0.0, "bandit_palisade.glb")
    sb.add_fence(89.5, 21.0, 0.0, "bandit_palisade.glb")
    sb.add_lantern(18.0, 33.5)
    sb.add_lantern(37.5, 33.5)
    sb.add_lantern(70.5, 33.5)

    # Forests & River Reeds
    sb.populate_hill_forest(0, 108, 0, 9.6, ["tree_pine_a.png", "tree_pine_b.png"], 5.4, 4.2, (5.4, 6.8), seed=81)
    sb.populate_hill_forest(0, 41.5, 54.5, 70.0, ["tree_pine_a.png", "tree_bamboo_a.png"], 5.4, 4.8, (5.2, 6.4), seed=82)
    sb.populate_hill_forest(66.5, 108, 54.5, 70.0, ["tree_pine_b.png", "tree_bamboo_b.png"], 5.4, 4.8, (5.2, 6.4), seed=83)
    sb.populate_stream_banks(stream_w, [(31.5, 37.0, 4.8)], seed=805)
    sb.populate_stream_banks(stream_e, [(76.5, 37.0, 4.4)], seed=806)

    sb.add_beam(54.0, 34.0, 2.2, 6.8, 20.0)
    sb.add_fog(32.0, 24.0, 1.8, 20.0, 12.0, 0.16)
    sb.add_fog(76.0, 24.0, 1.8, 20.0, 12.0, 0.16)

    # Anchors (3 Bidirectional Portals: Lac Duong, Dao Hoa Dao, Hac Thuy)
    sb.set_safe_spawn(19.5, 37.0)
    sb.add_portal("portal_road_hiem_dia_to_lac_duong", "town_lac_duong", 9.0, 37.0, "west")
    sb.add_portal("portal_road_hiem_dia_to_dao_hoa", "sect_dao_hoa_dao", 54.0, 62.5, "south")
    sb.add_portal("portal_road_hiem_dia_to_hac_thuy", "town_hac_thuy", 99.0, 37.0, "east")
    sb.add_relay("relay_road_hiem_dia_tay_nam", 24.0, 37.0)

    sb.add_npc("npc_road_hiem_dia_garrison_warden", 21.5, 32.0)
    sb.add_npc("npc_road_hiem_dia_convoy_scout", 25.5, 42.5)
    sb.add_npc("npc_road_hiem_dia_hermit_apothecary", 46.5, 46.0)

    # 3 Outlaw Ambush Spawns (central valley, ridge & east pass - well outside all safe buffers!)
    sb.add_enemy("spawn_road_hiem_dia_bandit_1", 52.0, 36.5, [(48.5, 36.0), (55.5, 37.5)], aggressive=True, min_buffer_px=240)
    sb.add_enemy("spawn_road_hiem_dia_bandit_2", 62.5, 44.0, [(59.5, 43.0), (65.0, 45.0)], aggressive=True, min_buffer_px=240)
    sb.add_enemy("spawn_road_hiem_dia_bandit_elite", 85.0, 31.0, [(83.0, 30.0), (87.5, 32.5)], aggressive=True, min_buffer_px=240)

    sb.add_resource("node_road_hiem_dia_wood_unlimited", "wood", "unlimited", 44.5, 31.5)
    sb.add_resource("node_road_hiem_dia_metal_contested", "metal", "contested", 62.0, 21.5)
    return sb


# ============================================================================
# 9. sect_dao_hoa_dao (96 x 76m = 4416 x 2168px, Tier 2 Peach Blossom Island)
# ============================================================================
def build_sect_dao_hoa_dao() -> SceneBuilder:
    sb = SceneBuilder(
        zone_id="sect_dao_hoa_dao",
        slug="sect_dao_hoa_dao",
        world_w=96,
        world_d=76,
        biome={
            "climate": "coastal",
            "weatherDefault": "cherry-blossoms",
            "windStrength": 0.46,
            "windAngleRad": 0.28,
            "dayNightBias": "balanced",
            "skyTintDay": "#d8ecfa",
            "skyTintDusk": "#e88b76",
            "skyTintNight": "#15233e",
            "waterKind": "sea",
            "waterTintShallow": "#72e6dc",
            "waterTintDeep": "#0e5a7e",
            "wildlife": [
                {"kind": "butterfly", "count": 7},
                {"kind": "bird", "count": 4},
                {"kind": "crane", "count": 2},
                {"kind": "fish-school", "count": 3},
            ],
        },
        water_surface_y=-0.22,
    )

    sb.add_tier("dh_hill_n", 0, 96, 0, 9.5, 3.6, "grass", walkable=False)
    sb.add_tier("dh_hill_w", 0, 9.5, 9.5, 66.0, 3.6, "grass", walkable=False)
    sb.add_tier("dh_hill_e", 86.5, 96, 9.5, 66.0, 3.6, "grass", walkable=False)

    # Raised +1.8m Bich Hai Palace Terrace (flush against north hill)
    sb.add_tier("dh_terrace_palace", 20.0, 76.0, 9.5, 29.0, 1.8, "flagstone", walkable=True)
    sb.add_stair("stair_dh_w", 36.0, 30.5, 3.8, 3.6, 0.0, 1.8, "north")
    sb.add_stair("stair_dh_e", 60.0, 30.5, 3.8, 3.6, 0.0, 1.8, "north")

    # Turquoise Coastal Lagoon Channel
    lagoon = [(9.5, 52.5, 2.4), (28.0, 53.5, 2.5), (48.0, 52.5, 2.6), (68.0, 53.5, 2.5), (86.5, 52.5, 2.4)]
    sb.add_stream("lagoon_dao_hoa", lagoon, bed_depth_m=1.24)
    sb.add_bridge("bridge_dh_w", "bridge_stone_arch.glb", 34.0, 53.2, 0.0, 3.56, 6.4, 0.22)
    sb.add_bridge("bridge_dh_e", "bridge_stone_arch.glb", 62.0, 53.2, 0.0, 3.56, 6.4, 0.22)

    sb.add_patch(28.0, 68.0, 34.0, 47.0, "flagstone", "dh_garden_plaza")
    sb.add_patch(30.0, 66.0, 57.5, 69.0, "flagstone", "dh_ferry_promenade")

    # Upper Terrace (+1.8m): Bich Hai Palace + Flanking Music Studios
    sb.add_building("dh_palace_main", "hall_martial_2f.glb", 48.0, 18.0, 0.0, emits_glow={"color": "#ffcf82", "intensity": 5.2, "radiusM": 15.0, "offsetY": 2.4})
    sb.add_building("dh_studio_w", "house_cottage_1f.glb", 26.5, 19.2, 0.0)
    sb.add_building("dh_studio_e", "house_cottage_1f.glb", 69.5, 19.2, 0.0)
    sb.add_lantern(40.0, 26.8)
    sb.add_lantern(56.0, 26.8)

    # Lower Garden (0.0m): Alchemy Pavilion, Jade Well, Ferry Gate
    sb.add_building("dh_alchemy_pav", "shop_pavilion.glb", 22.0, 40.0, 0.0)
    sb.add_prop("well_stone.glb", 74.0, 41.0, 0.0, pid="dh_well")
    sb.add_building("dh_ferry_gate", "village_gate_arch.glb", 48.0, 63.2, 0.0)
    sb.add_lantern(44.0, 60.5)
    sb.add_lantern(52.0, 60.5)

    # Lush Blooming Peach Blossom Groves!
    sb.populate_hill_forest(0, 96, 0, 9.0, ["tree_peach_a.png", "tree_peach_a.png", "tree_bamboo_a.png"], 5.0, 4.0, (5.2, 6.4), seed=91)
    sb.populate_hill_forest(0, 9.0, 10.0, 65.0, ["tree_peach_a.png", "tree_bamboo_b.png"], 4.4, 5.0, (5.0, 6.2), seed=92)
    sb.populate_hill_forest(87.0, 96, 10.0, 65.0, ["tree_peach_a.png", "tree_bamboo_a.png"], 4.4, 5.0, (5.0, 6.2), seed=93)
    for sp, tx, tz, h in [
        ("tree_peach_a.png", 38.0, 40.5, 4.9),
        ("tree_peach_a.png", 58.0, 40.5, 4.9),
        ("tree_peach_a.png", 20.0, 62.0, 4.8),
        ("tree_peach_a.png", 76.0, 62.0, 4.8),
        ("wildflowers.png", 44.0, 46.5, 1.5),
        ("wildflowers.png", 52.0, 46.5, 1.5),
    ]:
        sb.add_foliage(sp, tx, tz, h * 0.92, h, sway=0.07, cast_shadow=("tree_" in sp), occluder_id=(f"dh_fol_{int(tx)}_{int(tz)}" if "tree_" in sp else None))
    sb.populate_stream_banks(lagoon, [(34.0, 53.2, 4.6), (62.0, 53.2, 4.6)], seed=905)

    sb.add_beam(48.0, 24.0, 1.8, 6.6, 18.0)
    sb.add_fog(48.0, 9.5, 3.8, 40.0, 10.0, 0.14)

    # Anchors
    sb.set_safe_spawn(48.0, 43.0)
    sb.add_portal("portal_dao_hoa_to_road_hiem_dia", "road_hiem_dia_tay_nam", 48.0, 67.5, "south")
    sb.add_relay("relay_dao_hoa_bich_hai", 53.5, 60.5)
    sb.add_npc("npc_dao_hoa_hoang_duoc_su", 48.0, 24.2)
    sb.add_npc("npc_dao_hoa_hoang_dung", 42.5, 25.0)
    sb.add_npc("npc_dao_hoa_khuc_linh_phong", 32.0, 24.5)
    sb.add_npc("npc_dao_hoa_luc_thua_phong", 64.0, 24.5)
    sb.add_resource("node_dao_hoa_jade_lotus_contested", "water", "contested", 48.0, 48.2)
    return sb


# ============================================================================
# 10. town_hac_thuy (96 x 76m = 4416 x 2168px, Tier 3 Blackwater Frontier Town)
# ============================================================================
def build_town_hac_thuy() -> SceneBuilder:
    sb = SceneBuilder(
        zone_id="town_hac_thuy",
        slug="town_hac_thuy",
        world_w=96,
        world_d=76,
        biome={
            "climate": "marsh",
            "weatherDefault": "mist",
            "windStrength": 0.44,
            "windAngleRad": 0.32,
            "dayNightBias": "twilight",
            "skyTintDay": "#98aeb8",
            "skyTintDusk": "#b26952",
            "skyTintNight": "#101828",
            "waterKind": "canal",
            "waterTintShallow": "#449080",
            "waterTintDeep": "#0a2a30",
            "wildlife": [
                {"kind": "bat", "count": 4},
                {"kind": "fireflies", "count": 6},
                {"kind": "frog", "count": 3},
                {"kind": "cat", "count": 2},
            ],
        },
        water_surface_y=-0.25,
    )

    sb.add_tier("ht_hill_n", 0, 96, 0, 9.5, 4.0, "grass", walkable=False)
    sb.add_tier("ht_hill_nw", 0, 7.5, 9.5, 30.0, 4.0, "grass", walkable=False)
    sb.add_tier("ht_hill_sw", 0, 7.5, 46.0, 76.0, 4.0, "grass", walkable=False)
    sb.add_tier("ht_hill_ne", 88.5, 96, 9.5, 30.0, 4.0, "grass", walkable=False)
    sb.add_tier("ht_hill_se", 88.5, 96, 46.0, 76.0, 4.0, "grass", walkable=False)

    # Raised +2.0m Blackwater Garrison & Yamen Terrace (flush against north hill)
    sb.add_tier("ht_terrace_north", 18.0, 78.0, 9.5, 27.5, 2.0, "flagstone", walkable=True)
    sb.add_stair("stair_ht_w", 36.0, 29.1, 3.8, 3.8, 0.0, 2.0, "north")
    sb.add_stair("stair_ht_e", 60.0, 29.1, 3.8, 3.8, 0.0, 2.0, "north")

    # Dark Jade Blackwater Canal
    canal = [(1.0, 49.0, 2.4), (32.0, 49.5, 2.5), (64.0, 49.5, 2.5), (95.0, 49.0, 2.4)]
    sb.add_stream("canal_hac_thuy", canal, bed_depth_m=1.28)
    sb.add_bridge("bridge_ht_w", "bridge_stone_arch.glb", 32.0, 49.5, 0.0, 3.56, 6.4, 0.22)
    sb.add_bridge("bridge_ht_e", "bridge_wood_rustic.glb", 64.0, 49.5, 0.0, 3.26, 5.6, 0.12)

    sb.add_patch(8.0, 88.0, 34.0, 43.0, "flagstone", "ht_main_road")
    sb.add_patch(20.0, 76.0, 54.0, 68.0, "dirt", "ht_black_market")

    # Tier 1 (+2.0m): Blackwater Garrison Hall
    sb.add_building("ht_yamen_hall", "hall_martial_2f.glb", 48.0, 18.0, 0.0, emits_glow={"color": "#ff9e44", "intensity": 5.6, "radiusM": 15.0, "offsetY": 2.4})
    sb.add_building("ht_smithy_w", "house_cottage_1f.glb", 25.5, 19.0, 0.0)
    sb.add_building("ht_apothecary_e", "house_cottage_1f.glb", 70.5, 19.0, 0.0)
    sb.add_lantern(36.0, 25.8, color="#ff9e44")
    sb.add_lantern(60.0, 25.8, color="#ff9e44")

    # Tier 0 (0.0m): Fortified Gates, Black Market Stalls & Braziers
    sb.add_building("ht_gate_west", "village_gate_arch.glb", 14.0, 38.5, 1.5708)
    sb.add_building("ht_gate_east", "village_gate_arch.glb", 82.0, 38.5, 1.5708)
    sb.add_building("ht_market_w", "shop_pavilion.glb", 24.0, 61.5, 0.0)
    sb.add_building("ht_market_e", "shop_pavilion.glb", 72.0, 61.5, 0.0)
    sb.add_building("ht_tavern_s", "house_cottage_1f.glb", 48.0, 67.5, 0.0)
    sb.add_prop("campfire_stone.glb", 40.0, 58.0, 0.0, emits_glow={"color": "#ff7828", "intensity": 5.8, "radiusM": 13.0, "offsetY": 0.7, "alwaysLit": True}, pid="ht_brazier_w")
    sb.add_prop("campfire_stone.glb", 56.0, 58.0, 0.0, emits_glow={"color": "#ff7828", "intensity": 5.8, "radiusM": 13.0, "offsetY": 0.7, "alwaysLit": True}, pid="ht_brazier_e")
    sb.add_fence(15.0, 66.5, 0.0, "bandit_palisade.glb")
    sb.add_fence(81.0, 66.5, 0.0, "bandit_palisade.glb")
    sb.add_lantern(28.0, 43.5, color="#ff9e44")
    sb.add_lantern(68.0, 43.5, color="#ff9e44")

    # 2D Pixel Forests + Swamp Reeds
    sb.populate_hill_forest(0, 96, 0, 9.0, ["tree_pine_a.png", "tree_pine_b.png", "tree_bamboo_a.png"], 5.4, 4.2, (5.2, 6.6), seed=101)
    sb.populate_hill_forest(0, 7.2, 10.0, 29.0, ["tree_bamboo_a.png", "tree_pine_b.png"], 4.2, 5.0, (5.0, 6.2), seed=102)
    sb.populate_hill_forest(88.8, 96, 10.0, 29.0, ["tree_bamboo_b.png", "tree_pine_a.png"], 4.2, 5.0, (5.0, 6.2), seed=103)
    sb.populate_hill_forest(0, 7.2, 47.0, 75.0, ["tree_pine_a.png", "tree_bamboo_a.png"], 4.2, 5.2, (5.0, 6.2), seed=104)
    sb.populate_hill_forest(88.8, 96, 47.0, 75.0, ["tree_pine_b.png", "tree_bamboo_b.png"], 4.2, 5.2, (5.0, 6.2), seed=105)
    sb.populate_stream_banks(canal, [(32.0, 49.5, 4.6), (64.0, 49.5, 4.4)], seed=1005)

    sb.add_beam(48.0, 32.0, 2.0, 6.4, 18.0)
    sb.add_fog(48.0, 49.5, 1.2, 42.0, 10.0, 0.18)
    sb.add_fog(48.0, 10.0, 4.2, 40.0, 10.0, 0.16)

    # Anchors
    sb.set_safe_spawn(48.0, 58.0)
    sb.add_portal("portal_hac_thuy_to_road_hiem_dia", "road_hiem_dia_tay_nam", 10.2, 38.5, "west")
    sb.add_portal("portal_hac_thuy_to_ngu_doc", "sect_ngu_doc", 85.8, 38.5, "east")
    sb.add_relay("relay_town_hac_thuy", 48.0, 54.8)

    # 9 Hac Thuy NPCs
    sb.add_npc("npc_hac_thuy_magistrate", 48.0, 24.0)
    sb.add_npc("npc_hac_thuy_black_market_merchant", 24.0, 65.5)
    sb.add_npc("npc_hac_thuy_smithy", 25.5, 24.2)
    sb.add_npc("npc_hac_thuy_apothecary", 70.5, 24.2)
    sb.add_npc("npc_hac_thuy_tavern", 48.0, 62.5)
    sb.add_npc("npc_hac_thuy_convoy_master", 72.0, 65.5)
    sb.add_npc("npc_hac_thuy_innkeeper", 38.0, 37.5)
    sb.add_npc("npc_hac_thuy_breakthrough_gate", 58.0, 37.5)
    sb.add_npc("npc_hac_thuy_beggar_intel", 24.5, 38.5)

    sb.add_resource("node_hac_thuy_water_unlimited", "water", "unlimited", 48.0, 44.0)
    sb.add_resource("node_hac_thuy_metal_contested", "metal", "contested", 76.0, 34.5)
    return sb


# ============================================================================
# 11. sect_ngu_doc (98 x 76m = 4508 x 2168px, Tier 3 Five-Venoms Mire & Altar)
# ============================================================================
def build_sect_ngu_doc() -> SceneBuilder:
    sb = SceneBuilder(
        zone_id="sect_ngu_doc",
        slug="sect_ngu_doc",
        world_w=98,
        world_d=76,
        biome={
            "climate": "rainforest_marsh",
            "weatherDefault": "spores",
            "windStrength": 0.42,
            "windAngleRad": 0.25,
            "dayNightBias": "twilight",
            "skyTintDay": "#84aa9c",
            "skyTintDusk": "#8e6274",
            "skyTintNight": "#0e1a22",
            "waterKind": "poison_marsh",
            "waterTintShallow": "#64d88c",
            "waterTintDeep": "#143d2c",
            "wildlife": [
                {"kind": "fireflies", "count": 8},
                {"kind": "frog", "count": 5},
                {"kind": "bat", "count": 4},
            ],
        },
        water_surface_y=-0.24,
    )

    sb.add_tier("nd_ridge_n", 0, 98, 0, 9.5, 5.4, "grass", walkable=False)
    sb.add_tier("nd_ridge_w", 0, 11.0, 9.5, 66.0, 5.4, "grass", walkable=False)
    sb.add_tier("nd_ridge_e", 87.0, 98, 9.5, 66.0, 5.4, "grass", walkable=False)

    # 3-Tier Venom Sanctuary: 0.0m Marsh -> +1.8m Cauldron Court -> +3.8m Grand Altar (nested flush!)
    sb.add_tier("nd_tier1_cauldron", 16.0, 82.0, 9.5, 42.5, 1.8, "flagstone", walkable=True)
    sb.add_tier("nd_tier2_altar", 24.0, 74.0, 9.5, 23.5, 3.8, "flagstone", walkable=True)
    sb.add_stair("stair_nd_1w", 37.0, 44.0, 3.8, 3.6, 0.0, 1.8, "north")
    sb.add_stair("stair_nd_1e", 61.0, 44.0, 3.8, 3.6, 0.0, 1.8, "north")
    sb.add_stair("stair_nd_2c", 49.0, 25.0, 4.6, 3.8, 1.8, 3.8, "north")

    # Glowing Poison Marsh Waterway
    marsh = [(11.0, 52.0, 2.5), (30.0, 53.0, 2.6), (49.0, 52.0, 2.7), (68.0, 53.0, 2.6), (87.0, 52.0, 2.5)]
    sb.add_stream("marsh_ngu_doc", marsh, bed_depth_m=1.22)
    sb.add_bridge("bridge_nd_w", "bridge_wood_rustic.glb", 36.0, 52.6, 0.0, 3.26, 5.6, 0.12)
    sb.add_bridge("bridge_nd_e", "bridge_wood_rustic.glb", 62.0, 52.6, 0.0, 3.26, 5.6, 0.12)

    sb.add_patch(30.0, 68.0, 57.0, 69.0, "dirt", "nd_marsh_entry")

    # Tier 2 (+3.8m): Five-Venoms Grand Altar Hall
    sb.add_building("nd_altar_hall", "hall_martial_2f.glb", 49.0, 16.0, 0.0, emits_glow={"color": "#7dff9a", "intensity": 5.4, "radiusM": 15.0, "offsetY": 2.4})
    sb.add_lantern(41.5, 21.8, color="#7dff9a")
    sb.add_lantern(56.5, 21.8, color="#7dff9a")

    # Tier 1 (+1.8m): Venom Alchemy Huts & Ritual Fires
    sb.add_building("nd_hut_w", "bandit_camp_tent.glb", 23.0, 33.5, 0.30)
    sb.add_building("nd_hut_e", "bandit_camp_tent.glb", 75.0, 33.5, -0.30)
    sb.add_prop("campfire_stone.glb", 35.0, 34.5, 0.0, emits_glow={"color": "#7dff9a", "intensity": 5.6, "radiusM": 12.5, "offsetY": 0.7, "alwaysLit": True}, pid="nd_cauldron_w")
    sb.add_prop("campfire_stone.glb", 63.0, 34.5, 0.0, emits_glow={"color": "#7dff9a", "intensity": 5.6, "radiusM": 12.5, "offsetY": 0.7, "alwaysLit": True}, pid="nd_cauldron_e")
    sb.add_prop("well_stone.glb", 49.0, 36.5, 0.0, pid="nd_venom_well")

    # Tier 0 (0.0m): Marsh Entry Gate
    sb.add_building("nd_entry_gate", "village_gate_arch.glb", 49.0, 62.5, 0.0)
    sb.add_fence(43.2, 62.5, 0.0, "bandit_palisade.glb")
    sb.add_fence(54.8, 62.5, 0.0, "bandit_palisade.glb")

    # Dense Rainforest Bamboo & Pine Canopy + Marsh Reeds
    sb.populate_hill_forest(0, 98, 0, 9.0, ["tree_bamboo_a.png", "tree_bamboo_b.png", "tree_pine_a.png"], 4.8, 4.0, (5.4, 7.0), seed=111)
    sb.populate_hill_forest(0, 10.5, 10.0, 65.0, ["tree_bamboo_a.png", "tree_bamboo_b.png"], 4.2, 4.8, (5.2, 6.6), seed=112)
    sb.populate_hill_forest(87.5, 98, 10.0, 65.0, ["tree_bamboo_a.png", "tree_bamboo_b.png"], 4.2, 4.8, (5.2, 6.6), seed=113)
    sb.populate_stream_banks(marsh, [(36.0, 52.6, 4.4), (62.0, 52.6, 4.4)], seed=1105)

    sb.add_beam(49.0, 22.0, 3.8, 6.6, 20.0)
    sb.add_fog(49.0, 52.0, 1.0, 48.0, 12.0, 0.22)
    sb.add_fog(49.0, 10.0, 5.4, 42.0, 12.0, 0.18)

    # Anchors
    sb.set_safe_spawn(49.0, 40.5)
    sb.add_portal("portal_ngu_doc_to_hac_thuy", "town_hac_thuy", 49.0, 67.2, "south")
    sb.add_relay("relay_ngu_doc_tan_tien", 54.5, 59.8)
    sb.add_npc("npc_ngu_doc_lam_phuong_hoang", 49.0, 21.5)
    sb.add_npc("npc_ngu_doc_ha_thiet_thu", 42.5, 31.5)
    sb.add_npc("npc_ngu_doc_bach_mo", 55.5, 31.5)
    sb.add_npc("npc_ngu_doc_huyet_xa", 49.0, 32.0)
    sb.add_resource("node_ngu_doc_venom_herb_contested", "wood", "contested", 76.0, 40.0)
    return sb


ALL_ZONE_BUILDERS = [
    build_thanh_phong_thon,
    build_town_gia_hung,
    build_road_so_cap_giang_nam,
    build_sect_tung_son_thieu_lam,
    build_sect_vo_dang,
    build_sect_cai_bang,
    build_town_lac_duong,
    build_road_hiem_dia_tay_nam,
    build_sect_dao_hoa_dao,
    build_town_hac_thuy,
    build_sect_ngu_doc,
]


def main() -> None:
    all_anchors: Dict[str, Any] = {}
    for fn in ALL_ZONE_BUILDERS:
        sb = fn()
        scene_dict = sb.to_scene_dict()
        out_dir = MAPS_ROOT / sb.slug
        out_dir.mkdir(parents=True, exist_ok=True)
        out_file = out_dir / "scene3d.json"
        out_file.write_text(json.dumps(scene_dict, indent=2) + "\n", encoding="utf-8")
        all_anchors[sb.slug] = sb.anchors
        print(
            f"[SCENE3D] {sb.slug:26s} {int(sb.world_w):3d}x{int(sb.world_d):2d}m "
            f"({sb.anchors['zoneWidth']}x{sb.anchors['zoneHeight']}px) "
            f"tiers={len(sb.elevation_regions)} stairs={len(sb.stairs)} bridges={len(sb.bridges)} "
            f"bldgs={len(sb.buildings)} fol2d={len(sb.foliage2d)}"
        )

    ANCHORS_OUT.write_text(json.dumps(all_anchors, indent=2) + "\n", encoding="utf-8")
    print(f"[OK] Generated all {len(ALL_ZONE_BUILDERS)} v2 scene3d.json manifests + {ANCHORS_OUT.name}.")


if __name__ == "__main__":
    main()
