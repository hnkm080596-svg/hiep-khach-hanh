#!/usr/bin/env python3
"""
Coordinate mapping, splat painting, heightfield, OBB vector obstacle,
A* walkability (12px/36px), bundle compiler, scene3d, and manifest helpers
shared by all Stage-4 Song-Ming Sect & Mountain Foot zone builders.
"""

from __future__ import annotations

import hashlib
import heapq
import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

PX_PER_METER = 46.0
GROUND_Y_RATIO = 0.62
PX_PER_METER_Z = PX_PER_METER * GROUND_Y_RATIO  # 28.52
PLAYABLE_CORE_MARGIN_PX = 64.0
R_BODY_M = 0.30
HEIGHTFIELD_CELL_M = 0.25


@dataclass(frozen=True)
class ZoneCoordMapper:
    world_min_x: float
    world_max_x: float
    world_min_z: float
    world_max_z: float
    playable_min_x: float
    playable_max_x: float
    playable_min_z: float
    playable_max_z: float
    zone_w_px: int
    zone_h_px: int
    spawn_wx: float
    spawn_wz: float
    safe_spawn_x: int
    safe_spawn_y: int

    def validate_margin(self) -> None:
        m = PLAYABLE_CORE_MARGIN_PX
        avail_l = self.safe_spawn_x - m
        avail_r = (self.zone_w_px - m) - self.safe_spawn_x
        avail_t = self.safe_spawn_y - m
        avail_b = (self.zone_h_px - m) - self.safe_spawn_y
        span_l = max(1e-4, self.spawn_wx - self.playable_min_x)
        span_r = max(1e-4, self.playable_max_x - self.spawn_wx)
        span_t = max(1e-4, self.spawn_wz - self.playable_min_z)
        span_b = max(1e-4, self.playable_max_z - self.spawn_wz)
        fit_x = min(avail_l / span_l, avail_r / span_r)
        fit_z = min(avail_t / span_t, avail_b / span_b)
        if fit_x < PX_PER_METER - 1e-6:
            raise ValueError(f"Playable X bounds shrink pxPerMeter below 46.0: fit_x={fit_x:.4f}")
        if fit_z < PX_PER_METER_Z - 1e-6:
            raise ValueError(f"Playable Z bounds shrink pxPerMeterZ below 28.52: fit_z={fit_z:.4f}")

    def w2cx(self, wx: float) -> float:
        return self.safe_spawn_x + (wx - self.spawn_wx) * PX_PER_METER

    def w2cy(self, wz: float) -> float:
        return self.safe_spawn_y + (wz - self.spawn_wz) * PX_PER_METER_Z

    def w2core(self, wx: float, wz: float) -> Tuple[int, int]:
        return (int(round(self.w2cx(wx))), int(round(self.w2cy(wz))))


def rot_y_deg_to_quat(deg: float) -> List[float]:
    half = math.radians(deg) * 0.5
    return [0.0, round(math.sin(half), 6), 0.0, round(math.cos(half), 6)]


def quat_to_rot_y_deg(quat: Sequence[float]) -> float:
    rad = 2.0 * math.atan2(float(quat[1]), float(quat[3]))
    return math.degrees(rad)


def rotate_threejs_xz(cx: float, cz: float, rot_y_deg: float, lx: float, lz: float) -> Tuple[float, float]:
    th = math.radians(rot_y_deg)
    c, s = math.cos(th), math.sin(th)
    return (cx + lx * c + lz * s, cz - lx * s + lz * c)


def point_in_poly_xy(px: float, py: float, pts: Sequence[Tuple[float, float]]) -> bool:
    inside = False
    n = len(pts)
    j = n - 1
    for i in range(n):
        xi, yi = pts[i]
        xj, yj = pts[j]
        if ((yi > py) != (yj > py)) and (px < (xj - xi) * (py - yi) / ((yj - yi) + 1e-18) + xi):
            inside = not inside
        j = i
    return inside


def write_zone_splat_png(
    out_path: Path,
    min_x: float,
    max_x: float,
    min_z: float,
    max_z: float,
    sample_rgba: Callable[[float, float], Tuple[int, int, int, int]],
    size: int = 512,
) -> None:
    """Write 512x512 RGBA splat.png with row 0 == min_z matching ws3dGrassCarpet.ts."""
    from PIL import Image

    img = Image.new("RGBA", (size, size))
    px = img.load()
    w = max_x - min_x
    d = max_z - min_z
    for py in range(size):
        wz = min_z + (py + 0.5) / size * d
        for ix in range(size):
            wx = min_x + (ix + 0.5) / size * w
            px[ix, py] = sample_rgba(wx, wz)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, optimize=True)


def make_rect_obs(obs_id: str, x0: float, y0: float, x1: float, y1: float, provenance: str) -> Dict[str, Any]:
    rx0, ry0, rx1, ry1 = round(x0, 2), round(y0, 2), round(x1, 2), round(y1, 2)
    return {
        "id": obs_id,
        "points": [{"x": rx0, "y": ry0}, {"x": rx1, "y": ry0}, {"x": rx1, "y": ry1}, {"x": rx0, "y": ry1}],
        "provenance": provenance,
    }


def make_playable_border_obstacles(mapper: ZoneCoordMapper) -> List[Dict[str, Any]]:
    """Build exact 4-side border polygons matching heightfield playable_min/max bounds (zero parity drift)."""
    w_px = float(mapper.zone_w_px)
    h_px = float(mapper.zone_h_px)
    lx = mapper.w2cx(mapper.playable_min_x) - 0.05
    rx = mapper.w2cx(mapper.playable_max_x) + 0.05
    ty = mapper.w2cy(mapper.playable_min_z) - 0.05
    by = mapper.w2cy(mapper.playable_max_z) + 0.05
    return [
        make_rect_obs("border_top", 0.0, 0.0, w_px, ty, "borderMargin"),
        make_rect_obs("border_bottom", 0.0, by, w_px, h_px, "borderMargin"),
        make_rect_obs("border_left", 0.0, 0.0, lx, h_px, "borderMargin"),
        make_rect_obs("border_right", rx, 0.0, w_px, h_px, "borderMargin"),
    ]


def audit_heightfield_bundle_parity(hf_path: Path, bundle_path: Path, mapper: ZoneCoordMapper) -> int:
    """Assert 0 walkable-cell disagreements between heightfield.json and compiled bundle obstacles."""
    hf = json.loads(hf_path.read_text(encoding="utf-8"))
    bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    obs = bundle["worldGeometry"]["projectedObstacles"]
    poly_cache = []
    for o in obs:
        pts = [(float(p["x"]), float(p["y"])) for p in o["points"]]
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        poly_cache.append((min(xs), max(xs), min(ys), max(ys), pts))
    cols, rows = int(hf["cols"]), int(hf["rows"])
    cs, ox, oz = float(hf["cellSizeM"]), float(hf["minX"]), float(hf["minZ"])
    walk = hf["walkable"]
    disagreements = 0
    for r in range(rows):
        py = mapper.w2cy(oz + r * cs)
        for c in range(cols):
            px = mapper.w2cx(ox + c * cs)
            hf_w = walk[r * cols + c] == 1
            if (
                px <= 1e-6
                or py <= 1e-6
                or px >= float(mapper.zone_w_px) - 1e-6
                or py >= float(mapper.zone_h_px) - 1e-6
            ):
                if hf_w:
                    disagreements += 1
                continue
            blocked = any(bx0 <= px <= bx1 and by0 <= py <= by1 and point_in_poly_xy(px, py, pts) for bx0, bx1, by0, by1, pts in poly_cache)
            if hf_w == blocked:
                disagreements += 1
    if disagreements > 0:
        raise RuntimeError(f"Heightfield vs Bundle parity failed for {bundle_path.name}: {disagreements} disagreements")
    return disagreements


def make_world_poly_obs(
    obs_id: str,
    pts_xz: Sequence[Tuple[float, float]],
    mapper: ZoneCoordMapper,
    provenance: str = "obstacle",
) -> Dict[str, Any]:
    return {
        "id": obs_id,
        "points": [
            {
                "x": round(max(0.0, min(float(mapper.zone_w_px), mapper.w2cx(wx))), 2),
                "y": round(max(0.0, min(float(mapper.zone_h_px), mapper.w2cy(wz))), 2),
            }
            for wx, wz in pts_xz
        ],
        "provenance": provenance,
    }


def obb_corners(
    cx: float,
    cz: float,
    rot_y_deg: float,
    lx0: float,
    lx1: float,
    lz0: float,
    lz1: float,
    pad: float = R_BODY_M,
) -> Tuple[Tuple[float, float], ...]:
    return (
        rotate_threejs_xz(cx, cz, rot_y_deg, lx0 - pad, lz0 - pad),
        rotate_threejs_xz(cx, cz, rot_y_deg, lx1 + pad, lz0 - pad),
        rotate_threejs_xz(cx, cz, rot_y_deg, lx1 + pad, lz1 + pad),
        rotate_threejs_xz(cx, cz, rot_y_deg, lx0 - pad, lz1 + pad),
    )


def build_heightfield_and_audit(
    out_path: Path,
    mapper: ZoneCoordMapper,
    height_fn: Callable[[float, float], float],
    obstacles: Sequence[Dict[str, Any]],
    extra_blocked_fn: Optional[Callable[[float, float], bool]] = None,
) -> Dict[str, Any]:
    min_x, max_x = mapper.world_min_x, mapper.world_max_x
    min_z, max_z = mapper.world_min_z, mapper.world_max_z
    cols = int(round((max_x - min_x) / HEIGHTFIELD_CELL_M)) + 1
    rows = int(round((max_z - min_z) / HEIGHTFIELD_CELL_M)) + 1

    poly_cache: List[Tuple[float, float, float, float, List[Tuple[float, float]]]] = []
    for obs in obstacles:
        pts = [(float(p["x"]), float(p["y"])) for p in obs["points"]]
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        poly_cache.append((min(xs), max(xs), min(ys), max(ys), pts))

    heights: List[float] = [0.0] * (cols * rows)
    walkable: List[int] = [0] * (cols * rows)
    for r in range(rows):
        wz = min_z + r * HEIGHTFIELD_CELL_M
        cy = mapper.w2cy(wz)
        for c in range(cols):
            wx = min_x + c * HEIGHTFIELD_CELL_M
            cx = mapper.w2cx(wx)
            idx = r * cols + c
            heights[idx] = round(float(height_fn(wx, wz)), 4)
            blocked = not (
                mapper.playable_min_x <= wx <= mapper.playable_max_x
                and mapper.playable_min_z <= wz <= mapper.playable_max_z
            )
            if not blocked and extra_blocked_fn is not None and extra_blocked_fn(wx, wz):
                blocked = True
            if not blocked:
                for bx0, bx1, by0, by1, pts in poly_cache:
                    if bx0 <= cx <= bx1 and by0 <= cy <= by1 and point_in_poly_xy(cx, cy, pts):
                        blocked = True
                        break
            walkable[idx] = 0 if blocked else 1

    # Verify max adjacent height delta across all walkable cells
    max_delta = 0.0
    worst_info = ""
    for r in range(rows):
        for c in range(cols):
            i0 = r * cols + c
            if walkable[i0] == 0:
                continue
            h0 = heights[i0]
            for nr, nc in ((r + 1, c), (r, c + 1)):
                if nr < rows and nc < cols:
                    i1 = nr * cols + nc
                    if walkable[i1] == 1:
                        d = abs(h0 - heights[i1])
                        if d > max_delta:
                            max_delta = d
                            wx0 = min_x + c * HEIGHTFIELD_CELL_M
                            wz0 = min_z + r * HEIGHTFIELD_CELL_M
                            wx1 = min_x + nc * HEIGHTFIELD_CELL_M
                            wz1 = min_z + nr * HEIGHTFIELD_CELL_M
                            worst_info = f"({wx0:.2f},{wz0:.2f})[{h0:.3f}]->({wx1:.2f},{wz1:.2f})[{heights[i1]:.3f}]"
    if max_delta > 0.25:
        raise RuntimeError(f"Walkable height delta {max_delta:.4f}m > 0.25m limit at {worst_info}")

    payload = {
        "minX": min_x,
        "maxX": max_x,
        "minZ": min_z,
        "maxZ": max_z,
        "cols": cols,
        "rows": rows,
        "cellSizeM": HEIGHTFIELD_CELL_M,
        "heights": heights,
        "walkable": walkable,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    return {"max_walk_delta_m": round(max_delta, 4), "walkable_cells": sum(walkable), "total_cells": cols * rows}


def compile_mcs_bundle(
    out_path: Path,
    scene_id: str,
    mapper: ZoneCoordMapper,
    walk_surfaces_px: Sequence[Dict[str, Any]],
    obstacles_px: Sequence[Dict[str, Any]],
    revision_tag: str,
) -> Dict[str, Any]:
    bundle = {
        "schemaVersion": "1.0.0-mcs",
        "sceneId": scene_id,
        "publishRevision": revision_tag,
        "zoneWidth": mapper.zone_w_px,
        "zoneHeight": mapper.zone_h_px,
        "projectionRef": f"ws3d:proto:46px:{scene_id}",
        "worldGeometry": {
            "projectedWalkSurfaces": list(walk_surfaces_px),
            "projectedObstacles": list(obstacles_px),
            "actorProfiles": [
                {
                    "id": "standard_hero",
                    "actorFoot": {"radiusX": 1, "radiusY": 1},
                    "plannerFoot": {"radiusX": 1.5, "radiusY": 1.5},
                }
            ],
        },
        "spawns": [
            {
                "id": "safe_spawn",
                "actorProfileId": "standard_hero",
                "projected": {"x": mapper.safe_spawn_x, "y": mapper.safe_spawn_y},
            }
        ],
    }
    walk_hash = hashlib.sha256(
        json.dumps(
            {
                "sceneId": scene_id,
                "zoneWidth": mapper.zone_w_px,
                "zoneHeight": mapper.zone_h_px,
                "worldGeometry": bundle["worldGeometry"],
                "spawns": bundle["spawns"],
            },
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")
    ).hexdigest()
    bundle["compileReport"] = {
        "ok": True,
        "errors": [],
        "warnings": [],
        "walkHash": walk_hash,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(bundle, indent=2) + "\n", encoding="utf-8")
    return bundle


def verify_bundle_astar_routes(
    bundle: Dict[str, Any],
    mapper: ZoneCoordMapper,
    targets_world: Sequence[Tuple[str, float, float]],
    grid_steps: Tuple[int, ...] = (12, 36),
) -> Dict[str, Any]:
    """Verify A* reachability on both 12px and 36px grids from safeSpawn to every target."""
    w = int(bundle["zoneWidth"])
    h = int(bundle["zoneHeight"])
    sx = int(bundle["spawns"][0]["projected"]["x"])
    sy = int(bundle["spawns"][0]["projected"]["y"])
    obs_list: List[Tuple[float, float, float, float, List[Tuple[float, float]]]] = []
    for obs in bundle["worldGeometry"]["projectedObstacles"]:
        pts = [(float(p["x"]), float(p["y"])) for p in obs["points"]]
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        obs_list.append((min(xs), max(xs), min(ys), max(ys), pts))

    def is_open_px(px: float, py: float, foot_r: float) -> bool:
        if px < foot_r or py < foot_r or px > w - foot_r or py > h - foot_r:
            return False
        probes = ((0.0, 0.0),) if foot_r <= 1.0 else (
            (0.0, 0.0), (foot_r, 0.0), (-foot_r, 0.0), (0.0, foot_r), (0.0, -foot_r),
        )
        for ox, oy in probes:
            qx, qy = px + ox, py + oy
            for x0, x1, y0, y1, pts in obs_list:
                if x0 <= qx <= x1 and y0 <= qy <= y1 and point_in_poly_xy(qx, qy, pts):
                    return False
        return True

    report: Dict[str, Any] = {}
    for step in grid_steps:
        cols = (w + step - 1) // step
        rows = (h + step - 1) // step
        foot_r = 1.5 if step >= 36 else 1.0
        free = [
            is_open_px(min(w - 1.0, c * step + step * 0.5), min(h - 1.0, r * step + step * 0.5), foot_r)
            for r in range(rows)
            for c in range(cols)
        ]

        def nearest_free(px: int, py: int) -> Tuple[int, int]:
            c0 = max(0, min(cols - 1, px // step))
            r0 = max(0, min(rows - 1, py // step))
            if free[r0 * cols + c0]:
                return (c0, r0)
            for rad in range(1, 5):
                for dr in range(-rad, rad + 1):
                    for dc in range(-rad, rad + 1):
                        nc, nr = c0 + dc, r0 + dr
                        if 0 <= nc < cols and 0 <= nr < rows and free[nr * cols + nc]:
                            return (nc, nr)
            raise RuntimeError(f"Blocked grid cell near px=({px},{py}) at step={step}")

        sc, sr = nearest_free(sx, sy)
        reached = {(sc, sr)}
        heap: List[Tuple[int, int, int]] = [(0, sc, sr)]
        while heap:
            dist, cc, cr = heapq.heappop(heap)
            for dc, dr in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nc, nr = cc + dc, cr + dr
                if 0 <= nc < cols and 0 <= nr < rows and free[nr * cols + nc] and (nc, nr) not in reached:
                    reached.add((nc, nr))
                    heapq.heappush(heap, (dist + 1, nc, nr))

        unreachable: List[str] = []
        for label, wx, wz in targets_world:
            tx, ty = mapper.w2core(wx, wz)
            if not is_open_px(float(tx), float(ty), 1.0):
                unreachable.append(f"{label}@({wx},{wz})[blocked]")
                continue
            tc, tr = nearest_free(tx, ty)
            if (tc, tr) not in reached:
                unreachable.append(f"{label}@({wx},{wz})[disconnected]")
        if unreachable:
            raise RuntimeError(f"A* step={step}px failed reachability: {unreachable}")
        report[f"step_{step}px"] = {"reachable_cells": len(reached), "verified_targets": len(targets_world)}
    return report


def write_scene3d_json(
    out_path: Path,
    zone_id: str,
    slug: str,
    skin_theme: str,
    world_w: float,
    world_d: float,
    biome: Dict[str, Any],
    elevation_regions: Sequence[Dict[str, Any]],
    surface_patches: Sequence[Dict[str, Any]],
    stairs: Sequence[Dict[str, Any]],
    static_actors: Sequence[Dict[str, Any]],
    meshes_meta: Dict[str, Dict[str, Any]],
    light_beams: Sequence[Dict[str, Any]],
    fog_sheets: Sequence[Dict[str, Any]],
    point_lights: Sequence[Dict[str, Any]],
) -> None:
    """Export valid 2.0.0-ws3d-scene scene3d.json shifted from center-origin to [0..worldW, 0..worldD]."""
    half_w, half_d = world_w * 0.5, world_d * 0.5
    light_map = {(round(float(l["pos"][0]), 2), round(float(l["pos"][2]), 2)): l for l in point_lights}
    buildings, walls, props, fences, lanterns = [], [], [], [], []
    for act in static_actors:
        slot = act["meshSlot"]
        cat = meshes_meta[slot]["category"]
        wx = round(float(act["pos"][0]) + half_w, 3)
        wy = round(float(act["pos"][1]), 3)
        wz = round(float(act["pos"][2]) + half_d, 3)
        rot_rad = round(math.radians(quat_to_rot_y_deg(act["quat"])), 4)
        sc = act["scale"]
        item: Dict[str, Any] = {
            "id": act["id"],
            "model": f"{slot}.glb",
            "wx": wx,
            "wy": wy,
            "wz": wz,
            "rotY": rot_rad,
            "scaleX": round(float(sc[0]), 4),
            "scaleY": round(float(sc[1]), 4),
            "scaleZ": round(float(sc[2]), 4),
        }
        if "lantern" in slot:
            item["emitsGlow"] = {"color": "#ffbc62", "intensity": 5.2, "radiusM": 14.0, "offsetY": 1.6}
            lanterns.append(item)
        elif cat == "building":
            if (round(float(act["pos"][0]), 2), round(float(act["pos"][2]), 2)) in light_map:
                item["emitsGlow"] = {"color": "#ffbd66", "intensity": 5.0, "radiusM": 15.0, "offsetY": 2.4}
            buildings.append(item)
        elif "balustrade" in slot or "corral" in slot:
            fences.append(item)
        elif cat in ("wall", "wall_fence"):
            walls.append(item)
        elif cat != "foliage":
            props.append(item)

    payload = {
        "schemaVersion": "2.0.0-ws3d-scene",
        "zoneId": zone_id,
        "slug": slug,
        "kitId": "ws_modular",
        "skinTheme": skin_theme,
        "worldWidthM": world_w,
        "worldDepthM": world_d,
        "biome": biome,
        "groundRepeatM": 5.5,
        "waterSurfaceY": -0.35,
        "elevationRegions": list(elevation_regions),
        "surfacePatches": list(surface_patches),
        "stairs": list(stairs),
        "streams": [],
        "bridges": [],
        "buildings": buildings,
        "walls": walls,
        "props": props,
        "fences": fences,
        "lanterns": lanterns,
        "foliage2d": [],
        "lightBeams": list(light_beams),
        "fogSheets": list(fog_sheets),
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def write_zone_manifest_ts(
    out_path: Path,
    header_comment: str,
    bundle_filename: str,
    zone_id_const: str,
    zone_id: str,
    adapted_const: str,
    zone_def_const: str,
    ground_manifest_const: str,
    name: str,
    subtitle: str,
    description: str,
    is_safe_zone: bool,
    zone_tier_index: int,
    map_coords: Tuple[int, int],
    region_category: str,
    portals: Sequence[Dict[str, Any]],
    relay_stations: Sequence[Dict[str, Any]],
    npc_placements: Sequence[Dict[str, Any]],
    *,
    default_unlocked: bool = False,
    unlock_story_flag: Optional[str] = None,
    tax_punish_exempt: bool = False,
    extra_lines: Sequence[str] = (),
) -> None:
    def fmt_obj(obj: Any, indent: int = 4) -> str:
        raw = json.dumps(obj, indent=2)
        lines = raw.splitlines()
        pad = " " * indent
        return "\n".join(pad + l if i > 0 else l for i, l in enumerate(lines))

    unlock_flag_lines = [f"  unlockStoryFlag: '{unlock_story_flag}',"] if unlock_story_flag else []
    lines = [
        f"// {header_comment}",
        "",
        "import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'",
        "import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'",
        f"import compiledBundle from './{bundle_filename}'",
        "",
        f"export const {zone_id_const} = '{zone_id}'",
        "",
        f"const {adapted_const} = adaptMcsCompiledBundle(compiledBundle)",
        "",
        f"export const {zone_def_const}: WorldZoneDef = {{",
        f"  id: {zone_id_const},",
        f"  name: '{name}',",
        f"  subtitle: '{subtitle}',",
        f"  description: '{description}',",
        f"  isSafeZone: {'true' if is_safe_zone else 'false'},",
        f"  zoneTierIndex: {zone_tier_index},",
        f"  mapCoordinates: {{ x: {map_coords[0]}, y: {map_coords[1]} }},",
        f"  width: {adapted_const}.zoneWidth,",
        f"  height: {adapted_const}.zoneHeight,",
        f"  pxPerMeter: {PX_PER_METER},",
        f"  safeSpawn: {adapted_const}.safeSpawn,",
        f"  defaultUnlocked: {'true' if default_unlocked else 'false'},",
        *unlock_flag_lines,
        f"  regionCategory: '{region_category}',",
        f"  taxPunishExemptForEvilSect: {'true' if tax_punish_exempt else 'false'},",
        "  colliders: [],",
        f"  portals: {fmt_obj(list(portals), 2)},",
        f"  relayStations: {fmt_obj(list(relay_stations), 2)},",
        f"  npcPlacements: {fmt_obj(list(npc_placements), 2)},",
        "}",
        "",
        *extra_lines,
        *(["", ] if extra_lines else []),
        f"export const {ground_manifest_const}: WorldZoneGroundManifestDef = {{",
        f"  zoneId: {zone_id_const},",
        f"  ...{adapted_const}.groundManifestParts,",
        "  terrainBaseUrl: '',",
        "  terrainChunks: [],",
        "}",
        "",
    ]
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(lines), encoding="utf-8")
