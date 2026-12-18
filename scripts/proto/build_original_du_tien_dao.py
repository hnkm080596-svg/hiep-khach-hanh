#!/usr/bin/env python3
"""
Reproducible Gate 9 builder for Original Du Tien Dao (120x96m Two-Tier Rural WS Island).

Generates:
  1. public/assets/ws3d/original_zones/du_tien_dao/heightfield.json
  2. public/assets/ws3d/original_zones/du_tien_dao/scene.json
  3. src/data/maps/tieu_vien_gia_vien.bundle.json (synced MCS walkability bundle)
  4. src/data/maps/duTienDaoZoneManifest.ts (synced landmark & dock coordinates)

Reads canonical Gate 9 spec & assets:
  - scripts/proto/dtd_gate9_spec.py
  - public/assets/ws3d/original_zones/du_tien_dao/landscape.glb
  - public/assets/ws3d/original_kits/core_song_ming/meshes/*.glb

Coordinate convention (Blender Z-up -> glTF/Three.js Y-up):
  - Blender position (wx, -wz, wy) -> Three.js position [wx, wy, wz]
  - Blender Euler((0, 0, -rad))    -> Three.js quat [0, sin(-rad/2), 0, cos(-rad/2)]
  - Blender scale (sx, sy, sz)     -> Three.js scale [sx, sz, sy]
"""

from __future__ import annotations

import argparse
import hashlib
import heapq
import importlib.util
import json
import math
import random
import struct
from collections import deque
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

REPO_ROOT = Path(__file__).resolve().parents[2]
PUBLIC_WS3D = REPO_ROOT / "public" / "assets" / "ws3d"
KIT_DIR = PUBLIC_WS3D / "original_kits" / "core_song_ming"
ZONE_DIR = PUBLIC_WS3D / "original_zones" / "du_tien_dao"
BUNDLE_PATH = REPO_ROOT / "src" / "data" / "maps" / "tieu_vien_gia_vien.bundle.json"
MANIFEST_PATH = REPO_ROOT / "src" / "data" / "maps" / "duTienDaoZoneManifest.ts"
DEFAULT_SPEC_PATH = REPO_ROOT / "scripts" / "proto" / "dtd_gate9_spec.py"


class LandscapeGroundSampler:
    """Fast spatial-hashed vertical raycaster over landscape.glb terrain."""

    def __init__(self, landscape_glb: Path, bucket_size: float = 3.0) -> None:
        self.bucket_size = bucket_size
        self.total_tris = 0
        self.grid: Dict[
            Tuple[int, int],
            List[Tuple[Tuple[float, float, float], Tuple[float, float, float], Tuple[float, float, float]]],
        ] = {}
        data = landscape_glb.read_bytes()
        chunk_len, _ = struct.unpack("<II", data[12:20])
        gltf = json.loads(data[20 : 20 + chunk_len].decode("utf-8"))
        bin_data = data[20 + chunk_len + 8 :]
        for mesh in gltf.get("meshes", []):
            mesh_name = mesh.get("name", "")
            for prim in mesh.get("primitives", []):
                if "indices" not in prim:
                    continue
                idx_acc = gltf["accessors"][prim["indices"]]
                self.total_tris += idx_acc["count"] // 3
                if mesh_name not in ("Island_Terrain", "Island_Seabed"):
                    continue
                pos_acc = gltf["accessors"][prim["attributes"]["POSITION"]]
                pos_bv = gltf["bufferViews"][pos_acc["bufferView"]]
                pos_off = pos_bv.get("byteOffset", 0) + pos_acc.get("byteOffset", 0)
                stride = pos_bv.get("byteStride", 12)
                verts = [
                    struct.unpack_from("<fff", bin_data, pos_off + i * stride)
                    for i in range(pos_acc["count"])
                ]
                idx_bv = gltf["bufferViews"][idx_acc["bufferView"]]
                idx_off = idx_bv.get("byteOffset", 0) + idx_acc.get("byteOffset", 0)
                fmt = {5121: "B", 5123: "H", 5125: "I"}[idx_acc["componentType"]]
                sz = struct.calcsize(fmt)
                idxs = [
                    struct.unpack_from("<" + fmt, bin_data, idx_off + i * sz)[0]
                    for i in range(idx_acc["count"])
                ]
                for i in range(0, len(idxs), 3):
                    v0, v1, v2 = verts[idxs[i]], verts[idxs[i + 1]], verts[idxs[i + 2]]
                    bx0 = int(math.floor(min(v0[0], v1[0], v2[0]) / bucket_size))
                    bx1 = int(math.floor(max(v0[0], v1[0], v2[0]) / bucket_size))
                    bz0 = int(math.floor(min(v0[2], v1[2], v2[2]) / bucket_size))
                    bz1 = int(math.floor(max(v0[2], v1[2], v2[2]) / bucket_size))
                    tri = (v0, v1, v2)
                    for bx in range(bx0, bx1 + 1):
                        for bz in range(bz0, bz1 + 1):
                            self.grid.setdefault((bx, bz), []).append(tri)

    def sample_y(self, wx: float, wz: float, fallback: float) -> float:
        key = (int(math.floor(wx / self.bucket_size)), int(math.floor(wz / self.bucket_size)))
        tris = self.grid.get(key)
        if not tris:
            return fallback
        best_y: Optional[float] = None
        for (x0, y0, z0), (x1, y1, z1), (x2, y2, z2) in tris:
            denom = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2)
            if abs(denom) < 1e-9:
                continue
            a = ((z1 - z2) * (wx - x2) + (x2 - x1) * (wz - z2)) / denom
            b = ((z2 - z0) * (wx - x2) + (x0 - x2) * (wz - z2)) / denom
            c = 1.0 - a - b
            if a >= -1e-5 and b >= -1e-5 and c >= -1e-5:
                y = a * y0 + b * y1 + c * y2
                if best_y is None or y > best_y:
                    best_y = y
        return fallback if best_y is None else best_y

    def sample_normal(self, wx: float, wz: float, spec: Any, eps: float = 0.45) -> Tuple[float, float, float]:
        hx0 = self.sample_y(wx - eps, wz, spec.sample_height(wx - eps, wz))
        hx1 = self.sample_y(wx + eps, wz, spec.sample_height(wx + eps, wz))
        hz0 = self.sample_y(wx, wz - eps, spec.sample_height(wx, wz - eps))
        hz1 = self.sample_y(wx, wz + eps, spec.sample_height(wx, wz + eps))
        dydx = (hx1 - hx0) / (2.0 * eps)
        dydz = (hz1 - hz0) / (2.0 * eps)
        nx, ny, nz = -dydx, 1.0, -dydz
        inv = 1.0 / max(1e-6, math.sqrt(nx * nx + ny * ny + nz * nz))
        return (nx * inv, ny * inv, nz * inv)


def inspect_glb_bounds(glb_path: Path) -> Tuple[int, List[float], List[float]]:
    data = glb_path.read_bytes()
    chunk_len, _ = struct.unpack("<II", data[12:20])
    gltf = json.loads(data[20 : 20 + chunk_len].decode("utf-8"))
    acc = gltf.get("accessors", [])
    tris = 0
    mins = [1e9, 1e9, 1e9]
    maxs = [-1e9, -1e9, -1e9]
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            if "indices" in prim:
                tris += acc[prim["indices"]]["count"] // 3
            elif "POSITION" in prim.get("attributes", {}):
                tris += acc[prim["attributes"]["POSITION"]]["count"] // 3
            pos_idx = prim.get("attributes", {}).get("POSITION")
            if pos_idx is not None and "min" in acc[pos_idx] and "max" in acc[pos_idx]:
                for i in range(3):
                    mins[i] = min(mins[i], float(acc[pos_idx]["min"][i]))
                    maxs[i] = max(maxs[i], float(acc[pos_idx]["max"][i]))
    return tris, mins, maxs


def load_zone_spec(spec_path: Path) -> Any:
    if not spec_path.exists():
        raise FileNotFoundError(f"Missing Du Tien Dao spec: {spec_path}")
    module_spec = importlib.util.spec_from_file_location("dtd_zone_spec", spec_path)
    if module_spec is None or module_spec.loader is None:
        raise RuntimeError(f"Failed to load spec from {spec_path}")
    mod = importlib.util.module_from_spec(module_spec)
    module_spec.loader.exec_module(mod)
    return mod


def rot_deg_to_three_quat(rot_deg: float) -> List[float]:
    half = -math.radians(rot_deg) * 0.5
    return [0.0, round(math.sin(half), 5), 0.0, round(math.cos(half), 5)]


def slope_aligned_quat(nx: float, ny: float, nz: float, yaw_deg: float) -> List[float]:
    """Compose shortest-arc tilt from +Y to terrain normal (nx,ny,nz) over yaw around Y."""
    half = -math.radians(yaw_deg) * 0.5
    y2, w2 = math.sin(half), math.cos(half)
    tx, ty, tz, tw = nz, 0.0, -nx, 1.0 + max(0.05, ny)
    t_inv = 1.0 / max(1e-6, math.sqrt(tx * tx + ty * ty + tz * tz + tw * tw))
    x1, y1, z1, w1 = tx * t_inv, ty * t_inv, tz * t_inv, tw * t_inv
    qx = x1 * w2 - z1 * y2
    qy = w1 * y2 + y1 * w2
    qz = x1 * y2 + z1 * w2
    qw = w1 * w2 - y1 * y2
    return [round(qx, 4), round(qy, 4), round(qz, 4), round(qw, 4)]


def blender_scale_to_three(scale: Any) -> List[float]:
    if isinstance(scale, (int, float)):
        v = round(float(scale), 5)
        return [v, v, v]
    sx, sy, sz = float(scale[0]), float(scale[1]), float(scale[2])
    return [round(sx, 5), round(sz, 5), round(sy, 5)]


def build_mesh_catalog() -> Tuple[Dict[str, Dict[str, Any]], Dict[str, int], Dict[str, Tuple[List[float], List[float]]]]:
    """
    Scan original_kits/core_song_ming/meshes/*.glb and emit Gate 9 scene.meshes:
      - dtd_rural_cottage -> building
      - dtd_plank_crossing -> bridge (dead-flat walkable crossing, non-occluding)
      - dtd_cliff_* & coastal/limestone boulders -> rock
      - cm_stone_stair_steps -> stair (walkable, non-occluding)
      - dtd_waterfall_cascade -> water (isWaterfall: True)
      - Cutout foliage/flora with binary alphaTest=0.50 & strict windSway=0 on static props.
    """
    ground_flora_specs: Dict[str, Tuple[float, float, str, bool]] = {
        "dtd_grass_tuft": (0.52, 0.24, "grass", True),
        "dtd_wildflower_tuft": (0.50, 0.24, "grass", False),
        "dtd_azalea_shrub": (0.72, 0.22, "evergreen", False),
        "dtd_spring_rapeseed_patch": (0.74, 0.24, "grass", False),
        "dtd_tall_grass_plume": (1.04, 0.34, "grass", False),
        "dtd_fern_cluster": (0.48, 0.22, "evergreen", False),
        "dtd_shore_reeds": (2.04, 0.34, "grass", False),
        "dtd_clover_patch": (0.24, 0.0, "grass", False),
        "dtd_petal_ground": (0.20, 0.0, "grass", False),
        "cm_grass_tuft_a": (0.55, 0.28, "grass", False),
        "cm_wildflower_reed_a": (0.52, 0.24, "grass", False),
        "cm_wildflower_reed_b": (1.15, 0.30, "grass", False),
    }
    static_shoreline_sprites = {
        "dtd_shore_pebbles",
    }
    swaying_trees_and_vines: Dict[str, Tuple[float, float, str, bool, bool]] = {
        "dtd_tree_maple": (4.21, 0.30, "deciduous_crimson", False, True),
        "dtd_tree_ginkgo": (4.34, 0.30, "deciduous_gold", False, True),
        "dtd_tree_peach_blossom": (4.06, 0.30, "blossom", False, True),
        "cm_foliage_mulberry_tree": (3.81, 0.30, "deciduous_gold", False, True),
        "cm_foliage_bamboo_cluster": (5.2, 0.40, "evergreen", False, True),
        "cm_foliage_pine_ancient_a": (5.8, 0.28, "evergreen", False, True),
        "cm_foliage_pine_ancient_b": (5.4, 0.28, "evergreen", False, True),
        "cm_hanging_cliff_vines": (2.0, 0.34, "evergreen", True, False),
    }
    building_slots = {
        "dtd_rural_cottage",
        "cm_song_main_hall",
        "cm_song_wing_hall",
        "cm_hex_lakeside_pavilion",
        "cm_open_stone_forge",
        "cm_thatch_silkworm_shed",
        "cm_wooden_boat_dock",
    }
    cutout_static_props = {
        "cm_apothecary_herb_tray",
        "cm_bamboo_fence_vines",
        "cm_fishing_corner_kit",
        "cm_forge_tools_kit",
    }
    rock_slots = {
        "dtd_coastal_boulder_a",
        "dtd_coastal_boulder_b",
        "dtd_ore_vein_outcrop",
        "cm_sea_stack_rock",
        "cm_ground_pebble_moss",
    }
    ground_road_slots = {"cm_flagstone_courtyard", "cm_sand_pebble_cove_patch"}

    mesh_dir = KIT_DIR / "meshes"
    meshes: Dict[str, Dict[str, Any]] = {}
    tris_by_slot: Dict[str, int] = {}
    bounds_by_slot: Dict[str, Tuple[List[float], List[float]]] = {}

    for glb_path in sorted(mesh_dir.glob("*.glb"), key=lambda p: p.name):
        if glb_path.name == "dtd_landscape_island.glb":
            continue
        slot = glb_path.stem
        if slot in ("cm_cliff_limestone_block_a", "cm_cliff_limestone_block_b"):
            continue
        if slot.startswith("SM_"):
            raise ValueError(f"Forbidden legacy SM_ mesh slot: {slot}")
        glb_rel = f"meshes/{glb_path.name}"
        tris, bmin, bmax = inspect_glb_bounds(glb_path)
        tris_by_slot[slot] = tris
        bounds_by_slot[slot] = (bmin, bmax)

        if slot in ground_flora_specs:
            sway_h, sway_amp, season_kind, interactive = ground_flora_specs[slot]
            meshes[slot] = {
                "glb": glb_rel,
                "category": "foliage",
                "isFoliage": True,
                "isInteractiveGrass": interactive,
                "swayHeightM": sway_h,
                "windSway": sway_amp,
                "seasonFoliageKind": season_kind,
                "castShadow": False,
                "doubleSide": True,
                "alphaTest": 0.50,
            }
        elif slot in static_shoreline_sprites:
            meshes[slot] = {
                "glb": glb_rel,
                "category": "prop",
                "isFoliage": False,
                "isInteractiveGrass": False,
                "windSway": 0.0,
                "castShadow": False,
                "doubleSide": True,
                "alphaTest": 0.50,
            }
        elif slot in swaying_trees_and_vines:
            sway_h, sway_amp, season_kind, inv_h, cast_sh = swaying_trees_and_vines[slot]
            entry: Dict[str, Any] = {
                "glb": glb_rel,
                "category": "foliage",
                "isFoliage": True,
                "isInteractiveGrass": False,
                "swayHeightM": sway_h,
                "windSway": sway_amp,
                "seasonFoliageKind": season_kind,
                "castShadow": cast_sh,
                "doubleSide": True,
                "alphaTest": 0.50,
            }
            if inv_h:
                entry["invertWindHeight"] = True
            meshes[slot] = entry
        elif slot == "dtd_waterfall_cascade":
            meshes[slot] = {
                "glb": glb_rel,
                "category": "water",
                "isWaterfall": True,
                "isFoliage": False,
                "windSway": 0.0,
                "doubleSide": True,
                "castShadow": False,
            }
        elif slot == "cm_lotus_pad_and_bloom":
            meshes[slot] = {
                "glb": glb_rel,
                "category": "prop",
                "isFoliage": False,
                "windSway": 0.0,
                "castShadow": False,
                "doubleSide": True,
                "alphaTest": 0.50,
            }
        elif slot in cutout_static_props:
            meshes[slot] = {
                "glb": glb_rel,
                "category": "prop",
                "isFoliage": False,
                "windSway": 0.0,
                "castShadow": True,
                "doubleSide": True,
                "alphaTest": 0.50,
            }
        elif slot in ("dtd_plank_crossing", "cm_arched_timber_bridge"):
            meshes[slot] = {
                "glb": glb_rel,
                "category": "bridge",
                "isFoliage": False,
                "windSway": 0.0,
                "castShadow": True,
            }
        elif slot == "dtd_fishing_ledge":
            meshes[slot] = {
                "glb": glb_rel,
                "category": "dock",
                "isFoliage": False,
                "windSway": 0.0,
                "castShadow": True,
            }
        elif slot == "cm_stone_stair_steps":
            meshes[slot] = {
                "glb": glb_rel,
                "category": "stair",
                "isFoliage": False,
                "windSway": 0.0,
                "alphaTest": 0.0,
                "doubleSide": False,
                "castShadow": True,
            }
        elif slot in building_slots:
            meshes[slot] = {
                "glb": glb_rel,
                "category": "building",
                "isFoliage": False,
                "windSway": 0.0,
                "alphaTest": 0.0,
                "doubleSide": False,
                "castShadow": True,
            }
        elif slot in rock_slots or slot.startswith("dtd_cliff_"):
            meshes[slot] = {
                "glb": glb_rel,
                "category": "rock",
                "isFoliage": False,
                "windSway": 0.0,
                "alphaTest": 0.0,
                "doubleSide": False,
                "castShadow": True,
            }
        elif slot in ground_road_slots:
            meshes[slot] = {
                "glb": glb_rel,
                "category": "ground_road",
                "isFoliage": False,
                "windSway": 0.0,
                "alphaTest": 0.0,
                "doubleSide": False,
                "castShadow": False,
            }
        else:
            meshes[slot] = {
                "glb": glb_rel,
                "category": "prop",
                "isFoliage": False,
                "windSway": 0.0,
                "alphaTest": 0.0,
                "doubleSide": False,
                "castShadow": True,
            }

    return meshes, tris_by_slot, bounds_by_slot


def build_heightfield(
    spec: Any,
    ground: LandscapeGroundSampler,
    is_core_walkable_fn: Any,
    w2cx: Any,
    w2cy: Any,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """
    Build 0.25m-resolution walkable heightfield synced 1:1 with continuous vector obstacle polygons,
    plus flush bridge deck, smooth dock deck, and BFS pruning from safeSpawn.
    """
    min_x, max_x = float(spec.MIN_X), float(spec.MAX_X)
    min_z, max_z = float(spec.MIN_Z), float(spec.MAX_Z)
    cell = 0.25
    cols = int(round((max_x - min_x) / cell)) + 1
    rows = int(round((max_z - min_z) / cell)) + 1

    heights: List[float] = [0.0] * (cols * rows)
    walkable: List[int] = [0] * (cols * rows)

    dock_cx, dock_cy, dock_cz, dock_rot_deg = spec.SW_BOAT_DOCK_SPEC
    dock_rad = math.radians(dock_rot_deg)
    dock_cos, dock_sin = math.cos(dock_rad), math.sin(dock_rad)
    dock_deck_y = float(spec.Y_DOCK_DECK)

    for r in range(rows):
        wz = min_z + r * cell
        for c in range(cols):
            wx = min_x + c * cell
            idx = r * cols + c

            h_exact = ground.sample_y(wx, wz, spec.sample_height(wx, wz))
            plank_y = spec.sample_plank_deck_y(wx, wz)
            ledge_y = spec.sample_fishing_ledge_deck_y(wx, wz)
            ramp_y = spec.sample_ramp_height(wx, wz)
            if plank_y is not None:
                heights[idx] = round(plank_y, 3)
            elif ledge_y is not None:
                heights[idx] = round(ledge_y, 3)
            elif ramp_y is not None:
                heights[idx] = round(ramp_y, 3)
            else:
                ddx, ddz = wx - dock_cx, wz - dock_cz
                dlx = ddx * dock_cos + ddz * dock_sin
                dlz = -ddx * dock_sin + ddz * dock_cos
                if -3.48 <= dlx <= 3.55 and abs(dlz) <= 1.20:
                    heights[idx] = round(max(h_exact, dock_deck_y), 3)
                else:
                    heights[idx] = round(h_exact, 3)

            cx = w2cx(wx)
            cy = w2cy(wz)
            walkable[idx] = 1 if is_core_walkable_fn(cx, cy) else 0

    leaked_sea = 0
    for r in range(rows):
        wz = min_z + r * cell
        for c in range(cols):
            wx = min_x + c * cell
            idx = r * cols + c
            if walkable[idx] != 1:
                continue
            if spec.coast_sdf(wx, wz) <= 0.0:
                in_plank = spec.sample_plank_deck_y(wx, wz) is not None
                in_ledge = spec.sample_fishing_ledge_deck_y(wx, wz) is not None
                ddx, ddz = wx - dock_cx, wz - dock_cz
                dlx = ddx * dock_cos + ddz * dock_sin
                dlz = -ddx * dock_sin + ddz * dock_cos
                in_dock = -3.48 <= dlx <= 3.55 and abs(dlz) <= 1.20
                if not in_plank and not in_dock and not in_ledge:
                    leaked_sea += 1
    if leaked_sea > 0:
        raise RuntimeError(f"Heightfield sea/cleft walkability leak: {leaked_sea} cells!")

    def w2g(wx: float, wz: float) -> Tuple[int, int]:
        return (
            max(0, min(cols - 1, int(round((wx - min_x) / cell)))),
            max(0, min(rows - 1, int(round((wz - min_z) / cell)))),
        )

    sc, sr = w2g(spec.SPAWN_WX, spec.SPAWN_WZ)
    if walkable[sr * cols + sc] != 1:
        raise RuntimeError(f"Spawn cell ({sc},{sr}) at ({spec.SPAWN_WX},{spec.SPAWN_WZ}) is not walkable!")

    visited = {(sc, sr)}
    q: deque[Tuple[int, int]] = deque([(sc, sr)])
    while q:
        cc, rr = q.popleft()
        for dc, dr in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nc, nr = cc + dc, rr + dr
            if 0 <= nc < cols and 0 <= nr < rows and (nc, nr) not in visited:
                if walkable[nr * cols + nc] == 1:
                    visited.add((nc, nr))
                    q.append((nc, nr))

    pruned = 0
    for r in range(rows):
        for c in range(cols):
            idx = r * cols + c
            if walkable[idx] == 1 and (c, r) not in visited:
                walkable[idx] = 0
                pruned += 1

    px_x, px_z = spec.compute_coord_scale()
    landmark_report: List[Dict[str, Any]] = []
    lm_by_id: Dict[str, Dict[str, Any]] = {}
    for lm in spec.CANONICAL_LANDMARKS:
        lc, lr = w2g(lm["wx"], lm["wz"])
        if (lc, lr) not in visited:
            raise RuntimeError(
                f"Landmark {lm['id']} at ({lm['wx']},{lm['wz']}) cell ({lc},{lr}) NOT reachable from spawn!"
            )
        core_x = int(round(spec.SAFE_SPAWN_X + (lm["wx"] - spec.SPAWN_WX) * px_x))
        core_y = int(round(spec.SAFE_SPAWN_Y + (lm["wz"] - spec.SPAWN_WZ) * px_z))
        dist_px = round(math.hypot(core_x - spec.SAFE_SPAWN_X, core_y - spec.SAFE_SPAWN_Y), 1)
        rec = {
            "id": lm["id"],
            "kind": lm["kind"],
            "wx": lm["wx"],
            "wy": round(heights[lr * cols + lc], 3),
            "wz": lm["wz"],
            "coreX": core_x,
            "coreY": core_y,
            "distFromSpawnPx": dist_px,
        }
        landmark_report.append(rec)
        lm_by_id[lm["id"]] = rec

    cam_dist = lm_by_id["art_cam_nghe"]["distFromSpawnPx"]
    if not (95.0 < cam_dist <= 700.0):
        raise RuntimeError(f"art_cam_nghe distFromSpawnPx {cam_dist}px not in (95, 700]px!")
    if (lm_by_id["boatDock"]["coreX"], lm_by_id["boatDock"]["coreY"]) != (757, 1787):
        raise RuntimeError(
            f"SW boatDock drifted from (757, 1787): got ({lm_by_id['boatDock']['coreX']}, {lm_by_id['boatDock']['coreY']})"
        )

    hf_out = {
        "minX": min_x,
        "maxX": max_x,
        "minZ": min_z,
        "maxZ": max_z,
        "cols": cols,
        "rows": rows,
        "cellSizeM": cell,
        "heights": [round(h, 3) for h in heights],
        "walkable": walkable,
    }
    return hf_out, {
        "walkableCells": len(visited),
        "prunedStrayCells": pruned,
        "landmarks": landmark_report,
        "pxPerMeterX": px_x,
        "pxPerMeterZ": px_z,
    }


def build_static_actors(
    spec: Any,
    ground: LandscapeGroundSampler,
    bounds_by_slot: Dict[str, Tuple[List[float], List[float]]],
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """
    Place 1 rural cottage on Upper tier, 1 dead-flat wooden plank crossing,
    2 straight stone staircases, limestone mountain cliffs, waterfall cascade,
    SW dock + sampan, 15 open-air spot props, and sightline-clear trees/boulders.
    """
    actors: List[Dict[str, Any]] = []

    def gy_at(wx: float, wz: float) -> float:
        return ground.sample_y(wx, wz, spec.sample_height(wx, wz))

    def add_actor(
        mesh_slot: str,
        actor_id: str,
        wx: float,
        wy: float,
        wz: float,
        rot_deg: float = 0.0,
        blender_scale: Any = (1.0, 1.0, 1.0),
    ) -> None:
        actors.append(
            {
                "id": actor_id,
                "meshSlot": mesh_slot,
                "pos": [round(float(wx), 4), round(float(wy), 4), round(float(wz), 4)],
                "quat": rot_deg_to_three_quat(rot_deg),
                "scale": blender_scale_to_three(blender_scale),
            }
        )

    # 1. Single Rural Cottage on Upper homestead plateau (Y=3.8m)
    for h_spec in spec.HERMITAGE_HOUSES:
        hx, hz = float(h_spec["wx"]), float(h_spec["wz"])
        gy = gy_at(hx, hz)
        add_actor(h_spec["meshSlot"], h_spec["id"], hx, gy - 0.08, hz, h_spec["rot_deg"], h_spec["scale"])

    # 2. Single Dead-Flat Rustic Plank Crossing (top planks at Y_PLANK_DECK = 2.06m)
    plank_id, pwx, pwz, psx, psy_depth, psz_height = spec.PLANK_CROSSING_SPEC
    plank_wy = spec.Y_PLANK_DECK - 0.260 * psz_height
    add_actor("dtd_plank_crossing", plank_id, pwx, plank_wy, pwz, 0.0, (psx, psy_depth, psz_height))

    # 3. Natural earthen ramps replace stone stairs (zero StoneStairs_*!)
    _fid, flx, fly, flz, _flhx, _flhz, _fldy = spec.FISHING_LEDGE_SPEC
    add_actor("dtd_fishing_ledge", "FishingLedge_WestBank", flx, fly, flz, 0.0, (1.0, 1.0, 1.0))

    # 4. Limestone Mountain Backdrop & Terrace Retaining Cliffs
    for c_slot, cid, cwx, cwz, crot, (csx, csy_d, csz_h) in spec.NORTH_CLIFF_LAYOUT:
        if c_slot not in bounds_by_slot:
            continue
        if c_slot == "dtd_cliff_ledge_low":
            cy = spec.Y_LOWER_TIER - 0.16
        else:
            cy = spec.Y_LOWER_TIER - 0.35 if (cwx < -8.0 or cwx > 27.5) else (spec.Y_UPPER_TIER - 0.65)
        add_actor(c_slot, cid, cwx, cy, cwz, crot, (csx, csy_d, csz_h))

    # Hanging cliff vines on mountain backdrop & retaining ledges
    hanging_vines = (
        ("HangingVine_0", -11.5, 5.2, -22.2, 4.0, 1.05),
        ("HangingVine_1", -3.2, 6.0, -22.2, -5.0, 1.15),
        ("HangingVine_2", 9.8, 5.6, -22.2, 8.0, 1.10),
        ("HangingVine_3", 19.6, 5.4, -22.0, -8.0, 1.05),
        ("HangingVine_4", -1.6, 2.26, -6.15, 3.0, 0.78),
        ("HangingVine_5", 8.2, 2.20, -6.15, -4.0, 0.82),
        ("HangingVine_6", 13.6, 2.26, -6.15, 6.0, 0.78),
        ("HangingVine_7", 23.8, 2.22, -6.15, -6.0, 0.80),
    )
    for vid, vx, vy, vz, vrot, vsc in hanging_vines:
        if "cm_hanging_cliff_vines" in bounds_by_slot:
            add_actor("cm_hanging_cliff_vines", vid, vx, vy, vz, vrot, (vsc, vsc, vsc))

    # 5. Waterfall Cascade pouring down North cliff face into the sea-level cleft
    wf_scale_y = 1.24
    add_actor(
        "dtd_waterfall_cascade",
        "Waterfall_NorthCleft",
        spec.CLEFT_X,
        spec.Y_SEA - 0.10,
        -20.8,
        0.0,
        (0.95, 1.05, wf_scale_y),
    )

    # 6. Open-air Blacksmith Anvil & Hearth + Forge Tools (NO roof)
    ax, az = spec.ANVIL_FORGE_POS
    add_actor("dtd_small_anvil_hearth", "LoRen_SmallAnvilHearth", ax, gy_at(ax, az) - 0.04, az, spec.ANVIL_FORGE_ROT_DEG, (1.0, 1.0, 1.0))
    add_actor("cm_forge_tools_kit", "ForgeTools_AnvilSide", 13.45, gy_at(13.45, 6.4) - 0.02, 6.4, -12.0, (0.96, 0.96, 0.96))

    # 7. SW Boat Dock & Moored Sampan Boat (inside PLAYABLE_BOUNDS)
    dock_wx, dock_wy, dock_wz, dock_rot = spec.SW_BOAT_DOCK_SPEC
    samp_wx, samp_wy, samp_wz, samp_rot = spec.SW_SAMPAN_SPEC
    add_actor("cm_wooden_boat_dock", "SW_BoatDock", dock_wx, dock_wy, dock_wz, dock_rot, (1.0, 1.0, 1.0))
    add_actor("cm_sampan_boat", "SW_Sampan_Boat", samp_wx, samp_wy, samp_wz, samp_rot, (1.0, 1.0, 1.0))

    # 8. Open-Air 18C Props for all 15 Island Spots (distinct dedicated props per station)
    for hp in spec.HERB_PLOTS:
        add_actor("cm_herb_plot_bed", f"HerbBed_{hp['id']}", hp["wx"], gy_at(hp["wx"], hp["wz"]) - 0.04, hp["wz"], 0.0, (1.0, 1.0, 1.0))
    add_actor("cm_bamboo_fence_vines", "BambooFence_HerbW", 16.95, gy_at(16.95, 3.30) - 0.02, 3.30, 88.0, (1.0, 1.0, 1.0))
    add_actor("cm_bamboo_fence_vines", "BambooFence_HerbE", 26.75, gy_at(26.75, 3.30) - 0.02, 3.30, 90.0, (1.0, 1.0, 1.0))

    add_actor("dtd_weapon_rack", "GiaBinhKhi_DienVo", -0.8, gy_at(-0.8, 1.8) - 0.01, 1.8, 0.0, (1.0, 1.0, 1.0))
    add_actor("dtd_striking_post", "CocGo_NganhCong", 8.6, gy_at(8.6, 0.20) - 0.01, 0.20, 0.0, (1.0, 1.0, 1.0))
    add_actor("dtd_cam_dai_guqin", "CamBan_WaterfallEdge", -13.4, gy_at(-13.4, 7.1) - 0.01, 7.1, 0.0, (1.0, 1.0, 1.0))
    add_actor("dtd_ky_ban_table", "KyBan_WestMeadow", -18.0, gy_at(-18.0, 11.4) - 0.01, 11.4, 0.0, (1.0, 1.0, 1.0))
    add_actor("dtd_noi_cong_dais", "DaiToaThien_SouthBluff", 3.5, gy_at(3.5, 15.45) - 0.01, 15.45, 0.0, (1.0, 1.0, 1.0))
    add_actor("cm_fishing_corner_kit", "FishingKit_SWCove", -11.05, gy_at(-11.05, 22.15) - 0.02, 22.15, 22.0, (1.0, 1.0, 1.0))
    for slot, oid, ox, oz, orot, oscale in spec.ORE_VEIN_PROPS:
        sink = 0.14 if slot in ("dtd_coastal_boulder_a", "dtd_coastal_boulder_b") else 0.02
        add_actor(slot, oid, ox, max(-0.35, gy_at(ox, oz) - sink), oz, orot, oscale)
    add_actor("dtd_y_thuat_lo_dan", "LoDan_YThuat", -0.45, gy_at(-0.45, -13.10) - 0.01, -13.10, 0.0, (1.0, 1.0, 1.0))
    add_actor("dtd_doc_thuat_cauldron", "DocVac_DocThuat", 12.4, gy_at(12.4, -13.05) - 0.01, -13.05, 0.0, (1.0, 1.0, 1.0))
    add_actor("dtd_doc_sach_desk", "ThuAn_DocSach", 3.75, gy_at(3.75, -11.20) - 0.01, -11.20, 0.0, (1.0, 1.0, 1.0))
    add_actor("dtd_nhan_nhi_frame", "ThinhPhongDai_NhanNhi", 22.2, gy_at(22.2, -13.05) - 0.01, -13.05, 0.0, (1.0, 1.0, 1.0))
    add_actor("cm_wine_jars_and_herb_racks", "WineJars_TuuNghe", 18.2, gy_at(18.2, -12.8) - 0.03, -12.8, -14.0, (0.96, 0.96, 0.96))
    add_actor("cm_relay_stone_stele", "Relay_StoneStele", -27.2, gy_at(-27.2, 16.0) - 0.03, 16.0, 24.0, (1.0, 1.0, 1.0))

    lantern_spots = (
        (-0.2, -4.5, 0.0),
        (4.2, -4.5, 0.0),
        (2.0, -12.2, 0.0),
        (-2.95, 5.4, 8.0),
        (-10.05, 5.4, -8.0),
        (13.4, 8.4, -10.0),
        (-24.2, 15.8, 18.0),
    )
    for i, (lx, lz, lrot) in enumerate(lantern_spots):
        add_actor("cm_stone_lantern_post", f"GardenLantern_{i}", lx, gy_at(lx, lz) - 0.03, lz, lrot, (0.94, 0.94, 0.94))

    for idx, (kx, kz, kh) in enumerate(spec.KHINH_CONG_POSTS):
        add_actor("cm_mai_hoa_thung_post", f"KhinhCongStepping_{idx}", kx, 2.00, kz, idx * 42.0, (1.0, 1.0, kh))

    # 9. Sightline-Clear Trees & Bamboo (never block 20.6 deg camera over hero, cottage, stairs, or plank!)
    rng = random.Random(202609)
    min_tree_spacing_m = 4.90

    def is_sightline_or_structure_blocked(wx: float, wz: float) -> bool:
        if spec.coast_sdf(wx, wz) < 3.0:
            return True
        if spec.is_cliff_wall_blocked(wx, wz):
            return True
        if abs(wx - spec.PLANK_WX) < 5.5 and abs(wz - spec.PLANK_WZ) < 5.0:
            return True
        if abs(wx - spec.SPAWN_WX) < 6.0 and abs(wz - spec.SPAWN_WZ) < 6.0:
            return True
        # Keep South foreground clear for 20.6 deg camera sightlines
        if wz > 7.5 and -28.0 <= wx <= 27.0:
            return True
        for h_spec in spec.HERMITAGE_HOUSES:
            if abs(wx - h_spec["wx"]) < (h_spec["pad_rx"] + 1.2) and (h_spec["wz"] - 3.5) < wz < (h_spec["wz"] + 8.5):
                return True
        for _rid, rwx, wz_s, wz_n, _hw in spec.CANONICAL_RAMPS:
            if abs(wx - rwx) < 4.5 and (wz_n - 2.0) <= wz <= (wz_s + 2.0):
                return True
        for lm in spec.CANONICAL_LANDMARKS:
            if math.hypot(wx - lm["wx"], wz - lm["wz"]) < 4.2:
                return True
        return False

    tree_candidates: List[Tuple[str, str, float, float, float, float, float]] = []
    for idx, (mx, mz, msc) in enumerate(spec.MULBERRY_SPOTS):
        tree_candidates.append(("cm_foliage_mulberry_tree", f"Mulberry_{idx}", mx, mz, min(0.92, msc), 0.10, 9.0))
    for idx, (px, pz, psc) in enumerate(spec.PEACH_BLOSSOM_TREES):
        tree_candidates.append(("dtd_tree_peach_blossom", f"PeachBlossom_{idx}", px, pz, min(1.00, psc), 0.12, 9.0))
    for idx, (mx, mz, msc) in enumerate(spec.MAPLE_TREES):
        tree_candidates.append(("dtd_tree_maple", f"MapleTree_{idx}", mx, mz, min(1.02, msc), 0.12, 9.0))
    for idx, (gx, gz, gsc) in enumerate(spec.GINKGO_TREES):
        tree_candidates.append(("dtd_tree_ginkgo", f"GinkgoTree_{idx}", gx, gz, min(1.02, gsc), 0.12, 9.0))
    for idx, (px, pz, psc) in enumerate(spec.ANCIENT_PINES):
        slot = "cm_foliage_pine_ancient_a" if (idx % 2 == 0) else "cm_foliage_pine_ancient_b"
        tree_candidates.append((slot, f"AncientPine_{idx}", px, pz, min(1.02, psc), 0.10, 14.0))

    placed_trees: List[Tuple[str, float, float]] = []
    placed_peach_trees: List[Tuple[float, float]] = []
    placed_shade_trees: List[Tuple[float, float]] = []

    for slot, actor_id, tx, tz, tsc, sink, yaw_lim in tree_candidates:
        if is_sightline_or_structure_blocked(tx, tz):
            continue
        if any(math.hypot(tx - px, tz - pz) < min_tree_spacing_m for _, px, pz in placed_trees):
            continue
        rot_deg = rng.uniform(-yaw_lim, yaw_lim)
        add_actor(slot, actor_id, tx, gy_at(tx, tz) - sink, tz, rot_deg, (tsc, tsc, tsc))
        placed_trees.append((slot, tx, tz))
        if slot == "dtd_tree_peach_blossom":
            placed_peach_trees.append((tx, tz))
        else:
            placed_shade_trees.append((tx, tz))

    min_actual_tree_spacing = 999.0
    for i in range(len(placed_trees)):
        for j in range(i + 1, len(placed_trees)):
            d = math.hypot(placed_trees[i][1] - placed_trees[j][1], placed_trees[i][2] - placed_trees[j][2])
            if d < min_actual_tree_spacing:
                min_actual_tree_spacing = d

    placed_bamboo: List[Tuple[float, float]] = []
    for idx, (bx, bz, brad) in enumerate(spec.BAMBOO_GROVES):
        n_clumps = 2 if brad >= 2.7 else 1
        for k in range(n_clumps):
            ang = k * (2.0 * math.pi / max(1, n_clumps)) + idx * 0.7
            rad = brad * (0.28 + 0.25 * (k % 2))
            cx = bx + math.cos(ang) * rad
            cz = bz + math.sin(ang) * rad
            if is_sightline_or_structure_blocked(cx, cz):
                continue
            if any(math.hypot(cx - tx, cz - tz) < 3.4 for _, tx, tz in placed_trees):
                continue
            sc = rng.uniform(0.84, 1.04)
            add_actor("cm_foliage_bamboo_cluster", f"Bamboo_{idx}_{k}", cx, gy_at(cx, cz) - 0.08, cz, rng.uniform(-14, 14), (sc, sc, sc))
            placed_bamboo.append((cx, cz))

    # 10. Coastal & Cleft Boulders seated on Seabed (ZERO floating & ZERO mossy round pebbles!)
    for idx, (rx, rz, rsx, rsz, rsy, rrot) in enumerate(spec.OUTER_COASTAL_ROCKS):
        slot = "dtd_coastal_boulder_a" if (idx % 2 == 0) else "dtd_coastal_boulder_b"
        ry = min(-0.10, gy_at(rx, rz)) - 0.12
        add_actor(slot, f"CoastalRock_{idx}", rx, ry, rz, rrot, (rsx, rsz, rsy))

    cleft_boulders = (
        ("CleftPoolRock_W", -7.85, -18.3, 0.48, 0.48, 0.72, 14.0),
        ("CleftPoolRock_E", -5.15, -16.8, 0.45, 0.45, 0.68, -22.0),
        ("SeaMouthRock_W", -10.4, 30.8, 0.65, 0.60, 0.78, 25.0),
        ("SeaMouthRock_E", -2.8, 30.8, 0.62, 0.58, 0.76, -18.0),
    )
    for bid, bx, bz, sx, sz, sy, rot in cleft_boulders:
        add_actor("dtd_coastal_boulder_b", bid, bx, min(-0.10, gy_at(bx, bz)) - 0.12, bz, rot, (sx, sz, sy))

    tree_info = {
        "treeCount": len(placed_trees),
        "minTreeSpacingM": round(min_actual_tree_spacing, 2),
        "bambooCount": len(placed_bamboo),
        "peachTrees": placed_peach_trees,
        "shadeTrees": placed_shade_trees,
        "allTrees": [(tx, tz) for _, tx, tz in placed_trees],
    }
    return actors, tree_info


def build_instanced_microflora(
    spec: Any,
    ground: LandscapeGroundSampler,
    tree_info: Dict[str, Any],
    obstacles: Optional[Sequence[Dict[str, Any]]] = None,
    w2cx: Optional[Any] = None,
    w2cy: Optional[Any] = None,
    is_core_walkable: Optional[Any] = None,
) -> Tuple[List[Dict[str, Any]], Dict[str, int]]:
    """
    Airy, well-grounded HD-2D pixel flora & coastal shoreline sprites.
    Zero instances inside rural cottage, plank crossing, stairs, cliff faces,
    herb plots, boat dock, anvil core, wine jars, stele, boulders, footpaths, or open sea/cleft water.
    """
    dock_cx, _dy, dock_cz, dock_rot = spec.SW_BOAT_DOCK_SPEC
    dock_rad = math.radians(dock_rot)
    dock_cos, dock_sin = math.cos(dock_rad), math.sin(dock_rad)

    all_trees: List[Tuple[float, float]] = list(tree_info["allTrees"])
    all_shade_trees: List[Tuple[float, float]] = list(tree_info["shadeTrees"])
    peach_trees: List[Tuple[float, float]] = list(tree_info["peachTrees"])
    boulder_anchors: List[Tuple[float, float]] = [(rx, rz) for rx, rz, *_ in spec.OUTER_COASTAL_ROCKS]
    house_border_anchors: List[Tuple[float, float]] = [(float(h["wx"]), float(h["wz"])) for h in spec.HERMITAGE_HOUSES]

    non_water_buckets: Dict[Tuple[int, int], List[Tuple[float, float, float, float, Tuple[Tuple[float, float], ...]]]] = {}
    if obstacles and w2cx is not None and w2cy is not None:
        for ob in obstacles:
            oid = str(ob.get("id", ""))
            if oid.startswith(("sea_", "cleft_", "border_")):
                continue
            pts_t = tuple((float(p["x"]), float(p["y"])) for p in ob["points"])
            xs = [p[0] for p in pts_t]
            ys = [p[1] for p in pts_t]
            rec = (min(xs), min(ys), max(xs), max(ys), pts_t)
            for bx in range(int(rec[0] // 128), int(rec[2] // 128) + 1):
                for by in range(int(rec[1] // 128), int(rec[3] // 128) + 1):
                    non_water_buckets.setdefault((bx, by), []).append(rec)

    def in_non_water_obstacle(wx: float, wz: float) -> bool:
        if not non_water_buckets or w2cx is None or w2cy is None:
            return False
        cx, cy = w2cx(wx), w2cy(wz)
        for bx0, by0, bx1, by1, pts_t in non_water_buckets.get((int(cx // 128), int(cy // 128)), ()):
            if bx0 <= cx <= bx1 and by0 <= cy <= by1 and _point_in_poly_xy(cx, cy, pts_t):
                return True
        return False

    def in_structures_or_crossings(wx: float, wz: float, pad: float = 0.65) -> bool:
        if math.hypot(wx - spec.ANVIL_FORGE_POS[0], wz - spec.ANVIL_FORGE_POS[1]) < 1.85:
            return True
        for h_spec in spec.HERMITAGE_HOUSES:
            if abs(wx - h_spec["wx"]) < h_spec["pad_rx"] * 0.92 and abs(wz - h_spec["wz"]) < h_spec["pad_rz"] * 0.92:
                return True
        for hp in spec.HERB_PLOTS:
            if abs(wx - hp["wx"]) < hp["w"] * 0.66 and abs(wz - hp["wz"]) < hp["d"] * 0.66:
                return True
        if abs(wx - spec.PLANK_WX) <= (spec.PLANK_HALF_SPAN_M + pad) and abs(wz - spec.PLANK_WZ) <= (spec.PLANK_HALF_WIDTH_M + pad):
            return True
        if abs(wx - spec.FISHING_LEDGE_SPEC[1]) <= (spec.FISHING_LEDGE_SPEC[4] + 0.20) and abs(wz - spec.FISHING_LEDGE_SPEC[3]) <= (spec.FISHING_LEDGE_SPEC[5] + 0.20):
            return True
        if spec.is_in_ramp_corridor(wx, wz, margin_x=0.35):
            return True
        ddx, ddz = wx - dock_cx, wz - dock_cz
        dlx = ddx * dock_cos + ddz * dock_sin
        dlz = -ddx * dock_sin + ddz * dock_cos
        if -3.6 <= dlx <= 4.1 and abs(dlz) <= 1.75:
            return True
        for st_x, st_z, st_r in (
            (-0.8, 1.8, 1.15), (8.6, 0.20, 1.25), (-13.4, 7.1, 1.35), (-18.0, 11.4, 1.45),
            (3.5, 15.45, 1.35), (-0.45, -13.10, 1.35), (12.4, -13.05, 1.35), (3.75, -11.20, 1.55),
            (22.2, -13.05, 1.55), (24.5, -4.65, 1.65), (18.2, -12.8, 1.35), (-27.2, 16.0, 1.35), (-11.05, 22.15, 1.35),
        ):
            if math.hypot(wx - st_x, wz - st_z) < st_r:
                return True
        if in_non_water_obstacle(wx, wz):
            return True
        return False

    def is_blocked_meadow(wx: float, wz: float, min_path_dist: float = 0.75, min_spawn_dist: float = 2.2) -> bool:
        if spec.coast_sdf(wx, wz) < 0.75:
            return True
        if spec.is_cliff_wall_blocked(wx, wz):
            return True
        if math.hypot(wx - spec.SPAWN_WX, wz - spec.SPAWN_WZ) < min_spawn_dist:
            return True
        if in_structures_or_crossings(wx, wz):
            return True
        if is_core_walkable is not None and w2cx is not None and w2cy is not None:
            if not is_core_walkable(w2cx(wx), w2cy(wz)):
                return True
        for lm in spec.CANONICAL_LANDMARKS:
            if math.hypot(wx - lm["wx"], wz - lm["wz"]) < 1.6:
                return True
        if min_path_dist > 0.0:
            for poly in spec.MEADOW_FOOTPATHS:
                if spec.dist_to_polyline(wx, wz, poly) < min_path_dist:
                    return True
        return False

    rng = random.Random(92026)
    batches: Dict[str, List[List[float]]] = {
        "dtd_grass_tuft": [],
        "dtd_wildflower_tuft": [],
        "dtd_azalea_shrub": [],
        "dtd_spring_rapeseed_patch": [],
        "dtd_tall_grass_plume": [],
        "cm_wildflower_reed_a": [],
        "cm_wildflower_reed_b": [],
        "dtd_clover_patch": [],
        "dtd_fern_cluster": [],
        "dtd_petal_ground": [],
        "dtd_shore_pebbles": [],
        "dtd_shore_reeds": [],
    }
    static_batch_slots = {"dtd_shore_pebbles"}

    def push_upright(slot: str, wx: float, wy: float, wz: float, rot_deg: float, sc: float) -> None:
        qx, qy, qz, qw = rot_deg_to_three_quat(rot_deg)
        s = round(sc, 3)
        batches[slot].append([round(wx, 2), round(wy, 3), round(wz, 2), qx, qy, qz, qw, s, s, s])

    def push_ground_aligned(slot: str, wx: float, wy: float, wz: float, rot_deg: float, sc: float) -> None:
        nx, ny, nz = ground.sample_normal(wx, wz, spec)
        qx, qy, qz, qw = slope_aligned_quat(nx, ny, nz, rot_deg)
        s = round(sc, 3)
        batches[slot].append([round(wx, 2), round(wy, 3), round(wz, 2), qx, qy, qz, qw, s, s, s])

    # Scan coastal & cleft shoreline strip
    coast_shore_pts: List[Tuple[float, float, float]] = []
    cleft_shore_pts: List[Tuple[float, float, float]] = []
    gx_v = -54.0
    while gx_v <= 54.0:
        gz_v = -40.0
        while gz_v <= 36.0:
            dc = spec.coast_sdf(gx_v, gz_v)
            if 0.25 <= dc <= 2.90:
                if abs(gx_v - spec.CLEFT_X) <= 5.0 and -21.0 <= gz_v <= 26.0:
                    cleft_shore_pts.append((gx_v, gz_v, dc))
                else:
                    coast_shore_pts.append((gx_v, gz_v, dc))
            gz_v += 0.70
        gx_v += 0.70

    # 1. Shore Pebbles strictly inland from squared 90-deg cliff rim (dc >= 0.65)
    rng.shuffle(cleft_shore_pts)
    for wx0, wz0, dc in cleft_shore_pts:
        if len(batches["dtd_shore_pebbles"]) >= 280:
            break
        if not (0.72 <= dc <= 1.65):
            continue
        wx = wx0 + rng.uniform(-0.18, 0.18)
        wz = wz0 + rng.uniform(-0.18, 0.18)
        if spec.coast_sdf(wx, wz) < 0.65 or in_structures_or_crossings(wx, wz, pad=0.65):
            continue
        gy = ground.sample_y(wx, wz, spec.sample_height(wx, wz))
        if gy < 1.2:
            continue
        push_ground_aligned("dtd_shore_pebbles", wx, gy + 0.032, wz, rng.uniform(0.0, 360.0), rng.uniform(0.36, 0.60))

    rng.shuffle(coast_shore_pts)
    for wx0, wz0, dc in coast_shore_pts:
        if len(batches["dtd_shore_pebbles"]) >= 720:
            break
        if not (0.72 <= dc <= 2.50):
            continue
        wx = wx0 + rng.uniform(-0.22, 0.22)
        wz = wz0 + rng.uniform(-0.22, 0.22)
        if spec.coast_sdf(wx, wz) < 0.65 or in_structures_or_crossings(wx, wz, pad=0.55):
            continue
        gy = ground.sample_y(wx, wz, spec.sample_height(wx, wz))
        if gy < 1.2:
            continue
        push_ground_aligned("dtd_shore_pebbles", wx, gy + 0.032, wz, rng.uniform(0.0, 360.0), rng.uniform(0.38, 0.66))

    # 2. Clumped Shoreline Reeds along cleft banks & outer coves (dc >= 0.50)
    all_shore = cleft_shore_pts + coast_shore_pts
    rng.shuffle(all_shore)
    for wx0, wz0, dc in all_shore:
        if len(batches["dtd_shore_reeds"]) >= 240:
            break
        if not (0.50 <= dc <= 1.95):
            continue
        if (0.5 + 0.5 * math.sin(wx0 * 0.45 + wz0 * 0.38)) < 0.48:
            continue
        wx = wx0 + rng.uniform(-0.20, 0.20)
        wz = wz0 + rng.uniform(-0.20, 0.20)
        if spec.coast_sdf(wx, wz) < 0.45 or in_structures_or_crossings(wx, wz, pad=0.95):
            continue
        gy = ground.sample_y(wx, wz, spec.sample_height(wx, wz))
        if gy < 1.2:
            continue
        push_upright("dtd_shore_reeds", wx, gy - 0.04, wz, rng.uniform(0.0, 360.0), rng.uniform(0.36, 0.56))

    # 3. Activate cm_wildflower_reed_a (110) & cm_wildflower_reed_b (95) along cleft & cove banks (south-facing iris tufts)
    def south_yaw_deg() -> float:
        return rng.uniform(-14.0, 14.0)

    def min_path_dist_to(wx: float, wz: float) -> float:
        return min(spec.dist_to_polyline(wx, wz, poly) for poly in spec.MEADOW_FOOTPATHS)

    def sample_path_border_pt(min_d: float = 1.00, max_d: float = 2.35) -> Tuple[float, float]:
        poly = spec.MEADOW_FOOTPATHS[rng.randrange(len(spec.MEADOW_FOOTPATHS))]
        seg_i = rng.randrange(len(poly) - 1)
        ax, az = poly[seg_i]
        bx, bz = poly[seg_i + 1]
        t = rng.random()
        px, pz = ax + (bx - ax) * t, az + (bz - az) * t
        dx, dz = bx - ax, bz - az
        seg_len = max(1e-4, math.hypot(dx, dz))
        nx, nz = -dz / seg_len, dx / seg_len
        side = -1.0 if rng.random() < 0.5 else 1.0
        off = rng.uniform(min_d, max_d) * side
        jit = rng.uniform(-0.45, 0.45)
        return (px + nx * off + (dx / seg_len) * jit, pz + nz * off + (dz / seg_len) * jit)

    def sample_anchor_pt(anchors: Sequence[Tuple[float, float]], r_min: float, r_max: float) -> Tuple[float, float]:
        ax, az = anchors[rng.randrange(len(anchors))]
        ang = rng.uniform(0.0, 2.0 * math.pi)
        rad = rng.uniform(r_min, r_max)
        return (ax + math.cos(ang) * rad, az + math.sin(ang) * rad)

    rock_anchors: List[Tuple[float, float]] = list(boulder_anchors) + [
        (float(ox), float(oz)) for _s, _id, ox, oz, _r, _sc in spec.ORE_VEIN_PROPS
    ]
    cottage_box_anchors: List[Tuple[float, float]] = [
        (1.6, -15.5), (1.8, -12.6), (11.2, -15.5), (11.0, -12.6),
        (3.2, -19.2), (6.5, -19.4), (9.8, -19.2), (14.2, -12.8), (-1.2, -13.0),
    ]
    cliff_base_anchors: List[Tuple[float, float]] = [
        (-1.5, -4.6), (6.2, -4.8), (9.6, -4.8), (13.4, -4.8), (22.6, -4.8), (26.2, -4.8),
        (-3.6, -10.5), (-3.8, -16.0), (28.2, -11.2), (28.2, -16.8),
    ]
    station_edge_anchors: List[Tuple[float, float]] = [
        (-13.4, 7.1), (-18.0, 11.4), (3.5, 15.45), (-27.2, 16.0), (16.95, 3.3), (26.75, 3.3),
    ]

    rng.shuffle(all_shore)
    for wx0, wz0, dc in all_shore:
        if len(batches["cm_wildflower_reed_a"]) >= 110:
            break
        if not (0.80 <= dc <= 2.95):
            continue
        # Cluster 1-2 iris clumps near cleft/cove shorelines without cluttering open center meadow
        for _ in range(2):
            if len(batches["cm_wildflower_reed_a"]) >= 110:
                break
            wx = wx0 + rng.uniform(-0.55, 0.55)
            wz = wz0 + rng.uniform(-0.55, 0.55)
            if is_blocked_meadow(wx, wz, min_path_dist=0.85, min_spawn_dist=4.2):
                continue
            gy = ground.sample_y(wx, wz, spec.sample_height(wx, wz))
            if gy < 1.2:
                continue
            push_upright("cm_wildflower_reed_a", wx, gy - 0.02, wz, south_yaw_deg(), rng.uniform(0.76, 1.04))
    attempts = 0
    while len(batches["cm_wildflower_reed_a"]) < 110 and all_shore and attempts < 8000:
        attempts += 1
        wx0, wz0, dc = all_shore[rng.randrange(len(all_shore))]
        if not (0.80 <= dc <= 2.95):
            continue
        wx = wx0 + rng.uniform(-0.65, 0.65)
        wz = wz0 + rng.uniform(-0.65, 0.65)
        if is_blocked_meadow(wx, wz, min_path_dist=0.85, min_spawn_dist=4.2):
            continue
        gy = ground.sample_y(wx, wz, spec.sample_height(wx, wz))
        if gy < 1.2:
            continue
        push_upright("cm_wildflower_reed_a", wx, gy - 0.02, wz, south_yaw_deg(), rng.uniform(0.76, 1.04))

    rng.shuffle(all_shore)
    for wx0, wz0, dc in all_shore:
        if len(batches["cm_wildflower_reed_b"]) >= 95:
            break
        if not (0.85 <= dc <= 2.75):
            continue
        wx = wx0 + rng.uniform(-0.25, 0.25)
        wz = wz0 + rng.uniform(-0.25, 0.25)
        if is_blocked_meadow(wx, wz, min_path_dist=0.90, min_spawn_dist=3.6):
            continue
        gy = ground.sample_y(wx, wz, spec.sample_height(wx, wz))
        if gy < 1.2:
            continue
        push_upright("cm_wildflower_reed_b", wx, gy - 0.02, wz, south_yaw_deg(), rng.uniform(0.78, 1.04))
    attempts = 0
    while len(batches["cm_wildflower_reed_b"]) < 95 and all_shore and attempts < 8000:
        attempts += 1
        wx0, wz0, dc = all_shore[rng.randrange(len(all_shore))]
        if not (0.85 <= dc <= 2.95):
            continue
        wx = wx0 + rng.uniform(-0.45, 0.45)
        wz = wz0 + rng.uniform(-0.45, 0.45)
        if is_blocked_meadow(wx, wz, min_path_dist=0.90, min_spawn_dist=3.6):
            continue
        gy = ground.sample_y(wx, wz, spec.sample_height(wx, wz))
        if gy < 1.2:
            continue
        push_upright("cm_wildflower_reed_b", wx, gy - 0.02, wz, south_yaw_deg(), rng.uniform(0.78, 1.04))

    # 4. Trimmed WS Grass Strip Accents (240 in [180..280]) strictly along shoreline, rock & path borders
    # (Broad central meadow is covered seamlessly by the WS grass strip carpet!)
    attempts = 0
    while len(batches["dtd_grass_tuft"]) < 240 and attempts < 24000:
        attempts += 1
        pick = rng.random()
        if pick < 0.36 and all_shore:
            wx0, wz0, dc = all_shore[rng.randrange(len(all_shore))]
            if not (0.78 <= dc <= 2.80):
                continue
            wx = wx0 + rng.uniform(-0.35, 0.35)
            wz = wz0 + rng.uniform(-0.35, 0.35)
        elif pick < 0.64:
            wx, wz = sample_path_border_pt(0.92, 1.95)
        elif pick < 0.84:
            wx, wz = sample_anchor_pt(rock_anchors + cliff_base_anchors, 1.15, 3.60)
        else:
            wx, wz = sample_anchor_pt(all_trees, 0.95, 2.85)
        if is_blocked_meadow(wx, wz, min_path_dist=0.85, min_spawn_dist=4.4):
            continue
        gy = ground.sample_y(wx, wz, spec.sample_height(wx, wz))
        if gy < 1.2:
            continue
        push_upright("dtd_grass_tuft", wx, gy - 0.02, wz, south_yaw_deg(), rng.uniform(0.62, 0.92))

    # 5. Curated WS Wildflower Clusters (boulders, stream banks, path borders, cottage perimeter, tree roots)
    # Leaves broad open central meadow grass clean and uncluttered; every card faces South (+-14 deg)!
    def is_open_central_meadow(wx: float, wz: float) -> bool:
        if math.hypot(wx - spec.SPAWN_WX, wz - spec.SPAWN_WZ) < 5.0:
            return True
        if -4.2 <= wx <= 14.5 and -2.6 <= wz <= 12.8:
            # Allow tight perimeter accents only along footpath borders or retaining cliff base
            if min_path_dist_to(wx, wz) > 2.25 and wz > -3.5:
                return True
        return False

    attempts = 0
    while len(batches["dtd_wildflower_tuft"]) < 190 and attempts < 24000:
        attempts += 1
        pick = rng.random()
        if pick < 0.28:
            wx, wz = sample_path_border_pt(0.98, 2.25)
        elif pick < 0.48:
            wx, wz = sample_anchor_pt(cottage_box_anchors + cliff_base_anchors, 0.65, 2.80)
        elif pick < 0.70 and all_trees:
            wx, wz = sample_anchor_pt(all_trees, 1.05, 3.20)
        elif pick < 0.86:
            wx, wz = sample_anchor_pt(rock_anchors + station_edge_anchors, 1.10, 3.40)
        else:
            wx0, wz0, dc = all_shore[rng.randrange(len(all_shore))]
            if not (0.95 <= dc <= 2.95):
                continue
            wx, wz = wx0 + rng.uniform(-0.45, 0.45), wz0 + rng.uniform(-0.45, 0.45)
        if is_open_central_meadow(wx, wz):
            continue
        if is_blocked_meadow(wx, wz, min_path_dist=0.92, min_spawn_dist=4.8):
            continue
        gy = ground.sample_y(wx, wz, spec.sample_height(wx, wz))
        if gy < 1.2:
            continue
        push_upright("dtd_wildflower_tuft", wx, gy - 0.01, wz, south_yaw_deg(), rng.uniform(0.72, 1.02))

    attempts = 0
    while len(batches["dtd_azalea_shrub"]) < 96 and attempts < 18000:
        attempts += 1
        pick = rng.random()
        if pick < 0.34:
            wx, wz = sample_anchor_pt(cottage_box_anchors + cliff_base_anchors, 0.60, 2.75)
        elif pick < 0.68 and all_trees:
            wx, wz = sample_anchor_pt(all_trees, 1.20, 3.40)
        elif pick < 0.88:
            wx, wz = sample_anchor_pt(rock_anchors + station_edge_anchors, 1.35, 3.60)
        else:
            wx, wz = sample_path_border_pt(1.20, 2.45)
        if is_open_central_meadow(wx, wz):
            continue
        if is_blocked_meadow(wx, wz, min_path_dist=1.08, min_spawn_dist=5.0):
            continue
        gy = ground.sample_y(wx, wz, spec.sample_height(wx, wz))
        if gy < 1.2:
            continue
        push_upright("dtd_azalea_shrub", wx, gy - 0.02, wz, south_yaw_deg(), rng.uniform(0.72, 1.02))

    attempts = 0
    while len(batches["dtd_spring_rapeseed_patch"]) < 130 and attempts < 18000:
        attempts += 1
        pick = rng.random()
        if pick < 0.30:
            wx, wz = sample_anchor_pt(cottage_box_anchors + station_edge_anchors, 0.70, 2.95)
        elif pick < 0.58:
            wx, wz = sample_path_border_pt(1.05, 2.35)
        elif pick < 0.82 and all_trees:
            wx, wz = sample_anchor_pt(all_trees, 1.25, 3.45)
        else:
            wx, wz = sample_anchor_pt(rock_anchors + cliff_base_anchors, 1.25, 3.55)
        if is_open_central_meadow(wx, wz):
            continue
        if is_blocked_meadow(wx, wz, min_path_dist=1.00, min_spawn_dist=5.0):
            continue
        gy = ground.sample_y(wx, wz, spec.sample_height(wx, wz))
        if gy < 1.2:
            continue
        push_upright("dtd_spring_rapeseed_patch", wx, gy - 0.01, wz, south_yaw_deg(), rng.uniform(0.72, 1.00))

    attempts = 0
    while len(batches["dtd_tall_grass_plume"]) < 95 and attempts < 18000:
        attempts += 1
        pick = rng.random()
        if pick < 0.45 and all_shore:
            wx0, wz0, dc = all_shore[rng.randrange(len(all_shore))]
            if not (0.85 <= dc <= 2.95):
                continue
            wx, wz = wx0 + rng.uniform(-0.40, 0.40), wz0 + rng.uniform(-0.40, 0.40)
        elif pick < 0.78:
            wx, wz = sample_anchor_pt(rock_anchors + cliff_base_anchors, 1.20, 3.60)
        else:
            wx, wz = sample_anchor_pt(all_trees, 1.35, 3.40)
        if is_open_central_meadow(wx, wz):
            continue
        if is_blocked_meadow(wx, wz, min_path_dist=1.05, min_spawn_dist=5.0):
            continue
        gy = ground.sample_y(wx, wz, spec.sample_height(wx, wz))
        if gy < 1.2:
            continue
        push_upright("dtd_tall_grass_plume", wx, gy - 0.02, wz, south_yaw_deg(), rng.uniform(0.72, 1.04))

    # 6. Shade Clover Patches near trees & cliff borders (480)
    attempts = 0
    while len(batches["dtd_clover_patch"]) < 480 and attempts < 36000:
        attempts += 1
        if all_trees and rng.random() < 0.65:
            tx, tz = all_trees[rng.randrange(len(all_trees))]
            ang = rng.uniform(0.0, 2.0 * math.pi)
            rad = rng.uniform(0.90, 3.60)
            wx, wz = tx + math.cos(ang) * rad, tz + math.sin(ang) * rad
        else:
            wx = rng.uniform(-40.0, 40.0)
            wz = rng.uniform(-21.0, 25.0)
            if abs(wx - 2.0) < 11.0 and abs(wz - 4.0) < 9.0:
                continue
        if is_blocked_meadow(wx, wz, min_path_dist=0.65, min_spawn_dist=3.2):
            continue
        gy = ground.sample_y(wx, wz, spec.sample_height(wx, wz))
        if gy < 1.2:
            continue
        push_ground_aligned("dtd_clover_patch", wx, gy + 0.030, wz, rng.uniform(0.0, 360.0), rng.uniform(0.38, 0.60))

    # 7. Woodland Ferns near North trees & boulders (180)
    north_trees = [(tx, tz) for tx, tz in all_shade_trees if tz < 2.0] or all_shade_trees
    attempts = 0
    while len(batches["dtd_fern_cluster"]) < 180 and north_trees and attempts < 18000:
        attempts += 1
        tx, tz = north_trees[rng.randrange(len(north_trees))]
        ang = rng.uniform(0.0, 2.0 * math.pi)
        rad = rng.uniform(0.75, 3.00)
        wx, wz = tx + math.cos(ang) * rad, tz + math.sin(ang) * rad
        if is_blocked_meadow(wx, wz, min_path_dist=0.75, min_spawn_dist=2.8):
            continue
        gy = ground.sample_y(wx, wz, spec.sample_height(wx, wz))
        if gy < 1.2:
            continue
        push_upright("dtd_fern_cluster", wx, gy - 0.02, wz, rng.uniform(0.0, 360.0), rng.uniform(0.55, 0.82))

    # 8. Denser Spring Blossom Petal Drifts under peach blossom trees (140)
    attempts = 0
    while len(batches["dtd_petal_ground"]) < 140 and peach_trees and attempts < 14000:
        attempts += 1
        bx, bz = peach_trees[rng.randrange(len(peach_trees))]
        ang = rng.uniform(0.0, 2.0 * math.pi)
        rad = rng.uniform(0.45, 3.25)
        wx, wz = bx + math.cos(ang) * rad, bz + math.sin(ang) * rad
        if is_blocked_meadow(wx, wz, min_path_dist=0.25, min_spawn_dist=1.4):
            continue
        gy = ground.sample_y(wx, wz, spec.sample_height(wx, wz))
        if gy < 1.2:
            continue
        push_ground_aligned("dtd_petal_ground", wx, gy + 0.036, wz, rng.uniform(0.0, 360.0), rng.uniform(0.48, 0.78))

    breakdown = {slot: len(transforms) for slot, transforms in batches.items()}
    breakdown["total"] = sum(len(v) for v in batches.values())
    return (
        [
            {
                "meshSlot": slot,
                "source": "jh_ism" if slot in static_batch_slots else "foliage",
                "isFoliage": slot not in static_batch_slots,
                "transforms": transforms,
            }
            for slot, transforms in batches.items()
        ],
        breakdown,
    )


def build_point_lights(spec: Any, ground: LandscapeGroundSampler) -> List[Dict[str, Any]]:
    """Warm subtle night lighting: cottage porch, stairs, plank crossing, lanterns, dock & anvil fire."""
    def gy(wx: float, wz: float) -> float:
        return ground.sample_y(wx, wz, spec.sample_height(wx, wz))

    ax, az = spec.ANVIL_FORGE_POS
    return [
        {"id": "GardenLantern_Light_0", "pos": [-0.2, round(gy(-0.2, -4.5) + 1.6, 2), -4.5], "color": "#ffbc62", "intensity": 4.2, "distance": 14.0},
        {"id": "GardenLantern_Light_1", "pos": [4.2, round(gy(4.2, -4.5) + 1.6, 2), -4.5], "color": "#ffbc62", "intensity": 4.2, "distance": 14.0},
        {"id": "GardenLantern_Light_2", "pos": [2.4, round(gy(2.4, -12.2) + 1.6, 2), -12.2], "color": "#ffbc62", "intensity": 4.5, "distance": 15.0},
        {"id": "GardenLantern_Light_3", "pos": [-2.95, round(gy(-2.95, 5.4) + 1.6, 2), 5.4], "color": "#ffbc62", "intensity": 4.2, "distance": 14.0},
        {"id": "GardenLantern_Light_4", "pos": [-10.05, round(gy(-10.05, 5.4) + 1.6, 2), 5.4], "color": "#ffbc62", "intensity": 4.2, "distance": 14.0},
        {"id": "GardenLantern_Light_5", "pos": [13.4, round(gy(13.4, 8.4) + 1.6, 2), 8.4], "color": "#ffbc62", "intensity": 4.2, "distance": 14.0},
        {"id": "GardenLantern_Light_6", "pos": [-24.2, round(gy(-24.2, 15.8) + 1.6, 2), 15.8], "color": "#ffbc62", "intensity": 4.2, "distance": 14.0},
        {"id": "OreVein_KhaiKhoang_Light", "pos": [21.2, round(gy(21.2, -4.45) + 1.6, 2), -4.45], "color": "#ffbc62", "intensity": 4.0, "distance": 13.0},
        {"id": "Cottage_Porch_Light", "pos": [6.5, round(gy(6.5, -12.4) + 2.4, 2), -12.4], "color": "#ffc472", "intensity": 5.4, "distance": 18.0},
        {"id": "LoRen_Forge_Fire", "pos": [round(ax + 0.45, 2), round(gy(ax, az) + 0.85, 2), round(az + 0.15, 2)], "color": "#ff8a38", "intensity": 4.5, "distance": 12.0},
        {"id": "BoatDock_Lantern", "pos": [-32.8, 2.2, 20.2], "color": "#ffba60", "intensity": 4.8, "distance": 15.0},
    ]


def make_rect_obs(obs_id: str, x0: float, y0: float, x1: float, y1: float, provenance: str) -> Dict[str, Any]:
    rx0, ry0, rx1, ry1 = round(x0, 2), round(y0, 2), round(x1, 2), round(y1, 2)
    return {
        "id": obs_id,
        "points": [
            {"x": rx0, "y": ry0},
            {"x": rx1, "y": ry0},
            {"x": rx1, "y": ry1},
            {"x": rx0, "y": ry1},
        ],
        "provenance": provenance,
    }


def make_poly_obs(
    obs_id: str,
    world_pts: Sequence[Tuple[float, float]],
    w2cx: Any,
    w2cy: Any,
    zone_w: float,
    zone_h: float,
    provenance: str = "obstacle",
) -> Dict[str, Any]:
    return {
        "id": obs_id,
        "points": [
            {
                "x": round(max(0.0, min(zone_w, w2cx(wx))), 2),
                "y": round(max(0.0, min(zone_h, w2cy(wz))), 2),
            }
            for wx, wz in world_pts
        ],
        "provenance": provenance,
    }


def _rot_local_xz(cx: float, cz: float, rad: float, lx: float, lz: float) -> Tuple[float, float]:
    c, s = math.cos(rad), math.sin(rad)
    return (cx + lx * c - lz * s, cz + lx * s + lz * c)


def _quat_to_rad(quat: Sequence[float]) -> float:
    return -2.0 * math.atan2(float(quat[1]), float(quat[3]))


def _point_in_poly_xy(px: float, py: float, pts: Sequence[Tuple[float, float]]) -> bool:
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


def build_vector_obstacles(
    spec: Any,
    static_actors: Sequence[Dict[str, Any]],
    bounds_by_slot: Dict[str, Tuple[List[float], List[float]]],
) -> Tuple[List[Dict[str, Any]], Any, Any, Any]:
    """
    Build continuous floating-point Minkowski-inflated vector obstacle polygons (R_body=0.30m)
    so actorFoot={1,1} protects coastal rims, waterfall cleft, retaining cliffs, stair cheeks/newels,
    boat dock pilings/crates, cottage + entry stoop, grouped herb garden, and all 119+ solid actors.
    """
    px_m_x, px_m_z = spec.compute_coord_scale()
    zone_w, zone_h = float(spec.ZONE_WIDTH_PX), float(spec.ZONE_HEIGHT_PX)

    def w2cx(wx: float) -> float:
        return spec.SAFE_SPAWN_X + (wx - spec.SPAWN_WX) * px_m_x

    def w2cy(wz: float) -> float:
        return spec.SAFE_SPAWN_Y + (wz - spec.SPAWN_WZ) * px_m_z

    R = float(spec.R_BODY_M)
    border_margin = 24.0
    obstacles: List[Dict[str, Any]] = [
        make_rect_obs("border_top", 0.0, 0.0, zone_w, border_margin, "borderMargin"),
        make_rect_obs("border_bottom", 0.0, max(0.0, zone_h - border_margin), zone_w, zone_h, "borderMargin"),
        make_rect_obs("border_left", 0.0, 0.0, border_margin, zone_h, "borderMargin"),
        make_rect_obs("border_right", max(0.0, zone_w - border_margin), 0.0, zone_w, zone_h, "borderMargin"),
    ]

    def add_poly(obs_id: str, wpts: Sequence[Tuple[float, float]]) -> None:
        obstacles.append(make_poly_obs(obs_id, wpts, w2cx, w2cy, zone_w, zone_h, "obstacle"))

    def add_world_rect(obs_id: str, x0: float, z0: float, x1: float, z1: float) -> None:
        add_poly(obs_id, ((x0, z0), (x1, z0), (x1, z1), (x0, z1)))

    def add_obb(obs_id: str, cx: float, cz: float, rad: float, lx0: float, lx1: float, lz0: float, lz1: float, pad: float = R) -> None:
        corners = (
            _rot_local_xz(cx, cz, rad, lx0 - pad, lz0 - pad),
            _rot_local_xz(cx, cz, rad, lx1 + pad, lz0 - pad),
            _rot_local_xz(cx, cz, rad, lx1 + pad, lz1 + pad),
            _rot_local_xz(cx, cz, rad, lx0 - pad, lz1 + pad),
        )
        add_poly(obs_id, corners)

    def add_circle(obs_id: str, cx: float, cz: float, r: float, sides: int = 8) -> None:
        rc = r / math.cos(math.pi / sides)
        pts = [
            (cx + rc * math.cos(2.0 * math.pi * k / sides), cz + rc * math.sin(2.0 * math.pi * k / sides))
            for k in range(sides)
        ]
        add_poly(obs_id, pts)

    # 1. North mountain ridge & northern perimeter
    bnd_x0 = float(spec.MIN_X) - 1.0
    bnd_x1 = float(spec.MAX_X) + 1.0
    bnd_z0 = float(spec.MIN_Z) - 1.0
    bnd_z1 = float(spec.MAX_Z) + 1.0
    add_world_rect("sea_north_ridge", bnd_x0, bnd_z0, bnd_x1, -20.0)

    # 2. Continuous West & East outer coastlines (outer_coast_sdf == 1.95m, dock sea notch carved cleanly)
    island_cx, island_cz = 1.0, 0.5
    coast_margin = float(spec.COAST_PLATEAU_LIP_M) + R

    def ray_coast_r(ang: float) -> float:
        ca, sa = math.cos(ang), math.sin(ang)
        lo, hi = 12.0, 56.0
        for _ in range(26):
            mid = 0.5 * (lo + hi)
            if spec.outer_coast_sdf(island_cx + ca * mid, island_cz + sa * mid) > coast_margin:
                lo = mid
            else:
                hi = mid
        return 0.5 * (lo + hi)

    def find_z_ang(x_sign: float, target_z: float) -> float:
        lo, hi = (-1.45, -0.15) if x_sign > 0 else (-(math.pi - 0.15), -(math.pi - 1.45))
        wz_lo = island_cz + ray_coast_r(lo) * math.sin(lo)
        lo_below = wz_lo < target_z
        for _ in range(26):
            mid = 0.5 * (lo + hi)
            r = ray_coast_r(mid)
            wz = island_cz + r * math.sin(mid)
            if (wz < target_z) == lo_below:
                lo = mid
            else:
                hi = mid
        return 0.5 * (lo + hi)

    def find_cleft_mouth_z(side: float) -> float:
        lo, hi = 16.0, 32.0
        for _ in range(26):
            mid = 0.5 * (lo + hi)
            wx = spec.CLEFT_X + side * (spec.cleft_half_width(mid) + coast_margin)
            if spec.outer_coast_sdf(wx, mid) > coast_margin:
                lo = mid
            else:
                hi = mid
        return 0.5 * (lo + hi)

    dock_cx, _dock_cy, dock_cz, dock_rot_deg = spec.SW_BOAT_DOCK_SPEC
    dock_rad = math.radians(dock_rot_deg)

    def find_dock_intercept(target_dlz: float) -> Tuple[float, float]:
        lo, hi = -2.0, 3.4
        for _ in range(26):
            mid = 0.5 * (lo + hi)
            wx, wz = _rot_local_xz(dock_cx, dock_cz, dock_rad, mid, target_dlz)
            if spec.outer_coast_sdf(wx, wz) > coast_margin:
                hi = mid
            else:
                lo = mid
        return _rot_local_xz(dock_cx, dock_cz, dock_rad, 0.5 * (lo + hi), target_dlz)

    ang_nw = find_z_ang(-1.0, -20.0)
    ang_ne = find_z_ang(1.0, -20.0)
    zm_w = find_cleft_mouth_z(-1.0)
    zm_e = find_cleft_mouth_z(1.0)
    mouth_w = (spec.CLEFT_X - spec.cleft_half_width(zm_w) - coast_margin, zm_w)
    mouth_e = (spec.CLEFT_X + spec.cleft_half_width(zm_e) + coast_margin, zm_e)
    ang_mw = math.atan2(mouth_w[1] - island_cz, mouth_w[0] - island_cx)
    ang_me = math.atan2(mouth_e[1] - island_cz, mouth_e[0] - island_cx)

    west_steps = 76
    west_span = (ang_nw - (-math.pi)) + (math.pi - ang_mw)
    west_coast: List[Tuple[float, float]] = []
    p_dn = find_dock_intercept(-0.90)
    p_ds = find_dock_intercept(0.90)
    dock_sea_n = _rot_local_xz(dock_cx, dock_cz, dock_rad, -3.18, -0.90)
    dock_sea_s = _rot_local_xz(dock_cx, dock_cz, dock_rad, -3.18, 0.90)
    ang_dn = math.atan2(p_dn[1] - island_cz, p_dn[0] - island_cx)
    ang_ds = math.atan2(p_ds[1] - island_cz, p_ds[0] - island_cx)

    def _ccw_progress(ang: float) -> float:
        a = ang
        if a > ang_nw + 1e-4:
            a -= 2.0 * math.pi
        return ang_nw - a

    prog_dn = _ccw_progress(ang_dn)
    prog_ds = _ccw_progress(ang_ds)
    inserted_dock = False
    for i in range(west_steps + 1):
        prog = west_span * (i / float(west_steps))
        if prog_dn <= prog <= prog_ds:
            if not inserted_dock:
                west_coast.extend([p_dn, dock_sea_n, dock_sea_s, p_ds])
                inserted_dock = True
            continue
        ang = ang_nw - prog
        r = ray_coast_r(ang)
        west_coast.append((island_cx + r * math.cos(ang), island_cz + r * math.sin(ang)))
    if not inserted_dock:
        west_coast.extend([p_dn, dock_sea_n, dock_sea_s, p_ds])
    west_coast.extend([mouth_w, (mouth_w[0], bnd_z1), (bnd_x0, bnd_z1), (bnd_x0, -20.0)])
    add_poly("sea_coast_west", west_coast)

    east_steps = 72
    east_coast: List[Tuple[float, float]] = []
    for i in range(east_steps + 1):
        ang = ang_ne + (ang_me - ang_ne) * (i / float(east_steps))
        r = ray_coast_r(ang)
        east_coast.append((island_cx + r * math.cos(ang), island_cz + r * math.sin(ang)))
    east_coast.extend([mouth_e, (mouth_e[0], bnd_z1), (bnd_x1, bnd_z1), (bnd_x1, -20.0)])
    add_poly("sea_coast_east", east_coast)

    # 3. Waterfall Cleft North & South (zero exposed cliff-lip cells off PlankCrossing_Main N/S flanks)
    plank_sy = spec.PLANK_CROSSING_SPEC[4]
    pb_min, pb_max = bounds_by_slot["dtd_plank_crossing"]
    plank_z_n = spec.PLANK_WZ + pb_min[2] * plank_sy + R
    plank_z_s = spec.PLANK_WZ + pb_max[2] * plank_sy - R

    cn_right = []
    cn_left = []
    for i in range(32):
        wz = -20.0 + (plank_z_n - (-20.0)) * (i / 31.0)
        hw = spec.cleft_half_width(wz) + coast_margin
        cn_right.append((spec.CLEFT_X + hw, wz))
        cn_left.append((spec.CLEFT_X - hw, wz))
    add_poly("cleft_north", cn_right + list(reversed(cn_left)))

    cs_right = []
    cs_left = []
    min_zm = min(zm_w, zm_e) - 0.5
    _fid, flx, _fly, flz, fl_hx, fl_hz, _fldy = spec.FISHING_LEDGE_SPEC
    ledge_z0 = flz - fl_hz + R + 0.05  # ~19.90
    ledge_z1 = flz + fl_hz - R - 0.05  # ~21.10
    ledge_east_tip = flx + fl_hx - R - 0.02  # ~ -9.77

    z_samples = [plank_z_s + (bnd_z1 - plank_z_s) * (i / 31.0) for i in range(32)]
    z_samples = sorted(set(z_samples + [ledge_z0 - 0.14, ledge_z0, ledge_z1, ledge_z1 + 0.14]))
    for wz in z_samples:
        hw = spec.cleft_half_width(wz) + coast_margin
        rx = spec.CLEFT_X + hw
        lx = spec.CLEFT_X - hw
        if wz >= min_zm:
            rx = max(rx, mouth_e[0] + 1.5)
            lx = min(lx, mouth_w[0] - 1.5)
        if ledge_z0 <= wz <= ledge_z1:
            lx = max(lx, ledge_east_tip)
        cs_right.append((rx, wz))
        cs_left.append((lx, wz))
    add_poly("cleft_south", cs_right + list(reversed(cs_left)))

    # 4. Upper-Tier Continuous Retaining Cliffs flanking natural earthen ramps
    add_world_rect("cliff_west_wall", -3.90, -20.1, -1.53, -5.20)
    add_world_rect("cliff_sw_corner", -3.90, -7.78, 0.42, -5.20)
    add_world_rect("cliff_mid_wall", 3.58, -7.78, 16.42, -5.20)
    add_world_rect("cliff_east_front", 19.58, -7.78, 28.27, -5.20)
    add_world_rect("cliff_east_wall", 25.95, -20.1, 28.27, -5.20)
    add_world_rect("ore_vein_cliff_pocket", 20.6, -5.35, 25.2, -4.65)

    # 5. Solid structures, dock pilings/crates, per-plot herb beds & ALL solid actors (0 stair cheeks, 0 herb block!)
    tree_slots = {"dtd_tree_ginkgo", "dtd_tree_maple", "dtd_tree_peach_blossom", "cm_foliage_mulberry_tree"}

    for actor in static_actors:
        aid = str(actor["id"])
        slot = str(actor["meshSlot"])
        ax = float(actor["pos"][0])
        az = float(actor["pos"][2])
        sx = float(actor["scale"][0])
        sz = float(actor["scale"][2])
        rad = _quat_to_rad(actor["quat"])
        bmin, bmax = bounds_by_slot[slot]

        if slot in ("dtd_plank_crossing", "dtd_fishing_ledge", "dtd_cliff_ledge_low", "cm_hanging_cliff_vines"):
            continue
        if slot == "dtd_rural_cottage":
            add_world_rect(f"cottage_main_{aid}", 3.15 - R, -17.72 - R, 9.85 + R, -13.25 + R)
            add_world_rect(f"cottage_stoop_{aid}", 5.45 - R, -13.37, 7.55 + R, -12.64 + R)
            continue
        if slot == "cm_wooden_boat_dock":
            for pidx, (px0, px1) in enumerate(((-3.255, -2.945), (-0.155, 0.155), (2.945, 3.255))):
                add_obb(f"dock_piling_n_{pidx}", ax, az, rad, px0, px1, -1.187, -0.893, pad=R)
                add_obb(f"dock_piling_s_{pidx}", ax, az, rad, px0, px1, 0.893, 1.187, pad=R)
            add_obb("dock_cargo_crates", ax, az, rad, -3.255, -2.180, 0.357, 1.187, pad=R)
            add_obb("dock_shore_rail_n", ax, az, rad, 0.20, 3.55, -1.85, -0.90, pad=0.0)
            add_obb("dock_shore_rail_s", ax, az, rad, 0.20, 3.55, 0.90, 1.85, pad=0.0)
            continue
        if slot == "cm_mai_hoa_thung_post":
            add_circle(f"post_{aid}", ax, az, 0.21 * sx + R, sides=8)
            continue
        if slot == "cm_foliage_pine_ancient_a":
            tx, tz = _rot_local_xz(ax, az, rad, -0.25 * sx, 0.0)
            add_circle(f"trunk_{aid}", tx, tz, 0.30 * sx + R, sides=8)
            continue
        if slot == "cm_foliage_pine_ancient_b":
            tx, tz = _rot_local_xz(ax, az, rad, -0.71 * sx, 0.0)
            add_circle(f"trunk_{aid}", tx, tz, 0.30 * sx + R, sides=8)
            continue
        if slot in tree_slots:
            add_circle(f"trunk_{aid}", ax, az, 0.22 * sx + R, sides=8)
            continue
        if slot == "cm_foliage_bamboo_cluster":
            add_obb(f"bamboo_{aid}", ax, az, rad, -0.59 * sx, 0.59 * sx, -0.65 * sz, 0.65 * sz, pad=R)
            continue
        add_obb(f"actor_{aid}", ax, az, rad, bmin[0] * sx, bmax[0] * sx, bmin[2] * sz, bmax[2] * sz, pad=R)

    bucket_sz = 128
    poly_buckets: Dict[Tuple[int, int], List[Tuple[float, float, float, float, Tuple[Tuple[float, float], ...]]]] = {}
    for ob in obstacles:
        pts_t = tuple((float(p["x"]), float(p["y"])) for p in ob["points"])
        xs = [p[0] for p in pts_t]
        ys = [p[1] for p in pts_t]
        rec = (min(xs), min(ys), max(xs), max(ys), pts_t)
        for bx in range(int(rec[0] // bucket_sz), int(rec[2] // bucket_sz) + 1):
            for by in range(int(rec[1] // bucket_sz), int(rec[3] // bucket_sz) + 1):
                poly_buckets.setdefault((bx, by), []).append(rec)

    def is_core_blocked(cx: float, cy: float) -> bool:
        for ux, vy in ((cx, cy), (cx - 1.0, cy), (cx + 1.0, cy), (cx, cy - 1.0), (cx, cy + 1.0)):
            if ux < border_margin or ux > zone_w - border_margin or vy < border_margin or vy > zone_h - border_margin:
                return True
            for bx0, by0, bx1, by1, pts_t in poly_buckets.get((int(ux // bucket_sz), int(vy // bucket_sz)), ()):
                if bx0 <= ux <= bx1 and by0 <= vy <= by1 and _point_in_poly_xy(ux, vy, pts_t):
                    return True
        return False

    def is_core_walkable(cx: float, cy: float) -> bool:
        return not is_core_blocked(cx, cy)

    return obstacles, w2cx, w2cy, is_core_walkable


def sync_mcs_bundle(spec: Any, obstacles: List[Dict[str, Any]]) -> Dict[str, Any]:
    bundle = json.loads(BUNDLE_PATH.read_text(encoding="utf-8"))
    bundle["zoneWidth"] = spec.ZONE_WIDTH_PX
    bundle["zoneHeight"] = spec.ZONE_HEIGHT_PX
    bundle["projectionRef"] = "ws3d-original-du_tien_dao@v4-gate9-twotier"
    bundle["spawns"] = [
        {
            "id": "safe_spawn",
            "actorProfileId": "human",
            "projected": {"x": spec.SAFE_SPAWN_X, "y": spec.SAFE_SPAWN_Y},
        }
    ]

    px_m_x, px_m_z = spec.compute_coord_scale()
    zone_w, zone_h = float(spec.ZONE_WIDTH_PX), float(spec.ZONE_HEIGHT_PX)
    border_margin = 24.0

    bundle["worldGeometry"]["projectedWalkSurfaces"] = [
        make_rect_obs(
            "ws3d_du_tien_dao_playable_surface",
            border_margin,
            border_margin,
            zone_w - border_margin,
            zone_h - border_margin,
            "surface",
        )
    ]
    bundle["worldGeometry"]["projectedObstacles"] = obstacles
    bundle["worldGeometry"]["actorProfiles"] = [
        {"id": "human", "actorFoot": {"radiusX": 1, "radiusY": 1}, "plannerFoot": {"radiusX": 1, "radiusY": 1}}
    ]

    walk_payload = json.dumps(
        {
            "surfaces": bundle["worldGeometry"]["projectedWalkSurfaces"],
            "obstacles": obstacles,
            "actorProfiles": bundle["worldGeometry"]["actorProfiles"],
        },
        separators=(",", ":"),
        sort_keys=True,
    ).encode("utf-8")
    walk_hash = hashlib.sha256(walk_payload).hexdigest()

    bundle["publishRevision"] = f"ws3d-original-du_tien_dao-{walk_hash[:12]}"
    bundle["compileReport"] = {"ok": True, "errors": [], "warnings": [], "walkHash": walk_hash}
    BUNDLE_PATH.write_text(json.dumps(bundle, indent=2) + "\n", encoding="utf-8")
    return {
        "pxPerMeterX": round(px_m_x, 4),
        "pxPerMeterZ": round(px_m_z, 4),
        "obstacleCount": len(obstacles),
        "walkHash": walk_hash,
        "obstacles": obstacles,
    }


def verify_grid_astar_routes(spec: Any, scene: Dict[str, Any], hf_stats: Dict[str, Any], obstacles: List[Dict[str, Any]]) -> None:
    """
    Exact Python verifier mirroring WorldPathDetour.ts 12px Grid A*
    (GRID_CELL_PX=12, SEARCH_MARGIN_CELLS=36, MAX_EXPANSIONS=4800, padding=14)
    across all 17 landmarks, shrine anchor, and canonical E2E routes.
    """
    zone_w, zone_h = float(spec.ZONE_WIDTH_PX), float(spec.ZONE_HEIGHT_PX)
    bucket_sz = 128
    obs_buckets: Dict[Tuple[int, int], List[Tuple[float, float, float, float, Tuple[Tuple[float, float], ...]]]] = {}
    for ob in obstacles:
        if ob.get("provenance") == "borderMargin":
            continue
        pts_t = tuple((float(p["x"]), float(p["y"])) for p in ob["points"])
        xs = [p[0] for p in pts_t]
        ys = [p[1] for p in pts_t]
        rec = (min(xs), min(ys), max(xs), max(ys), pts_t)
        for bx in range(int(rec[0] // bucket_sz), int(rec[2] // bucket_sz) + 1):
            for by in range(int(rec[1] // bucket_sz), int(rec[3] // bucket_sz) + 1):
                obs_buckets.setdefault((bx, by), []).append(rec)

    def point_in_obs(u: float, v: float) -> bool:
        for x0, y0, x1, y1, pts_t in obs_buckets.get((int(u // bucket_sz), int(v // bucket_sz)), ()):
            if x0 <= u <= x1 and y0 <= v <= y1 and _point_in_poly_xy(u, v, pts_t):
                return True
        return False

    def is_blocked(x: float, y: float, pad: int = 14) -> bool:
        if x < 24.0 or x > zone_w - 24.0 or y < 24.0 or y > zone_h - 24.0:
            return True
        for ux, vy in ((x, y), (x - 1.0, y), (x + 1.0, y), (x, y - 1.0), (x, y + 1.0)):
            if point_in_obs(ux, vy):
                return True
        return False

    lm_core: Dict[str, Tuple[int, int]] = {
        lm["id"]: (int(lm["coreX"]), int(lm["coreY"])) for lm in hf_stats["landmarks"]
    }
    for lid, (cx, cy) in lm_core.items():
        if is_blocked(cx, cy, 14) or any(is_blocked(cx + dx, cy + dy, 14) for dx, dy in ((14, 0), (-14, 0), (0, 14), (0, -14))):
            raise RuntimeError(f"Landmark {lid} ({cx},{cy}) failed 14px clearance check!")

    shrine_wx, _, shrine_wz = scene["anchors"]["shrine"]
    sx, sy = spec.world_to_core_xy(shrine_wx, shrine_wz)
    if is_blocked(sx, sy, 14):
        raise RuntimeError(f"anchors.shrine ({sx},{sy}) is blocked!")

    grid_px = 12
    max_exp = 4800
    margin_cells = 36
    sq2 = math.sqrt(2.0)
    steps = (
        (1, 0, grid_px), (-1, 0, grid_px), (0, 1, grid_px), (0, -1, grid_px),
        (1, 1, grid_px * sq2), (1, -1, grid_px * sq2), (-1, 1, grid_px * sq2), (-1, -1, grid_px * sq2),
    )

    def run_astar(a_pt: Tuple[int, int], b_pt: Tuple[int, int], label: str, limit_exp: int = max_exp) -> int:
        ax, ay = a_pt
        bx, by = b_pt
        gx_goal = round((bx - ax) / grid_px)
        gy_goal = round((by - ay) / grid_px)
        min_gx, max_gx = min(0, gx_goal) - margin_cells, max(0, gx_goal) + margin_cells
        min_gy, max_gy = min(0, gy_goal) - margin_cells, max(0, gy_goal) + margin_cells
        goal_blk = is_blocked(bx, by, 14)
        cache: Dict[Tuple[int, int], bool] = {}

        def cell_pt(gx: int, gy: int) -> Tuple[int, int]:
            return (bx, by) if (gx == gx_goal and gy == gy_goal) else (round(ax + gx * grid_px), round(ay + gy * grid_px))

        def ok(gx: int, gy: int) -> bool:
            if gx < min_gx or gx > max_gx or gy < min_gy or gy > max_gy:
                return False
            k = (gx, gy)
            if k in cache:
                return cache[k]
            if k == (0, 0):
                val = True
            elif k == (gx_goal, gy_goal):
                val = not goal_blk
            else:
                px, py = cell_pt(gx, gy)
                val = not is_blocked(px, py, 14)
            cache[k] = val
            return val

        open_h: List[Tuple[float, Tuple[int, int]]] = [(math.hypot(bx - ax, by - ay), (0, 0))]
        g_sc: Dict[Tuple[int, int], float] = {(0, 0): 0.0}
        closed = set()
        exp = 0
        reached = False
        while open_h and exp < limit_exp:
            _, cur = heapq.heappop(open_h)
            if cur in closed:
                continue
            closed.add(cur)
            exp += 1
            if cur == (gx_goal, gy_goal):
                reached = True
                break
            cx, cy = cur
            cg = g_sc[cur]
            for dx, dy, cost in steps:
                nx, ny = cx + dx, cy + dy
                if not ok(nx, ny):
                    continue
                if dx != 0 and dy != 0 and (not ok(cx + dx, cy) or not ok(cx, cy + dy)):
                    continue
                if (nx, ny) in closed:
                    continue
                tg = cg + cost
                if (nx, ny) not in g_sc or tg < g_sc[(nx, ny)]:
                    g_sc[(nx, ny)] = tg
                    px, py = cell_pt(nx, ny)
                    heapq.heappush(open_h, (tg + math.hypot(bx - px, by - py), (nx, ny)))
        if not reached:
            raise RuntimeError(f"12px Grid A* route FAILED: {label} (exp={exp}/{limit_exp})")
        return exp

    sp = (int(spec.SAFE_SPAWN_X), int(spec.SAFE_SPAWN_Y))
    e2e_routes = [
        ("relay -> drill_noi_cong_rest", lm_core["relay_tieu_vien_gia_vien"], lm_core["drill_noi_cong_rest"]),
        ("safeSpawn -> art_cong_tuong", sp, lm_core["art_cong_tuong"]),
        ("relay -> art_cong_tuong", lm_core["relay_tieu_vien_gia_vien"], lm_core["art_cong_tuong"]),
        ("art_cong_tuong -> art_trong_duoc", lm_core["art_cong_tuong"], lm_core["art_trong_duoc"]),
        ("safeSpawn -> art_cam_nghe", sp, lm_core["art_cam_nghe"]),
        ("safeSpawn -> art_khai_khoang", sp, lm_core["art_khai_khoang"]),
        ("safeSpawn -> art_cau_ca", sp, lm_core["art_cau_ca"]),
        ("art_cam_nghe -> art_cong_tuong", lm_core["art_cam_nghe"], lm_core["art_cong_tuong"]),
    ]
    for label, p0, p1 in e2e_routes:
        exp = run_astar(p0, p1, label)
        print(f"  [12px A* PASS] {label:34s} exp={exp:4d}/{max_exp}")
    nodes = [("safeSpawn", sp)] + sorted(lm_core.items())
    lm_world = {lm["id"]: (float(lm["wx"]), float(lm["wz"])) for lm in hf_stats["landmarks"]}
    lm_world["safeSpawn"] = (float(spec.SPAWN_WX), float(spec.SPAWN_WZ))
    max_all_pairs_exp = 0
    max_local_pairs_exp = 0
    all_pairs_count = 0
    for n_a, p_a in nodes:
        wx_a, wz_a = lm_world[n_a]
        for n_b, p_b in nodes:
            if n_a == n_b:
                continue
            wx_b, wz_b = lm_world[n_b]
            crosses_south_cleft = (
                wz_a > 12.0
                and wz_b > 12.0
                and ((wx_a < spec.CLEFT_X - 1.5 and wx_b > spec.CLEFT_X + 1.5) or (wx_b < spec.CLEFT_X - 1.5 and wx_a > spec.CLEFT_X + 1.5))
            )
            dist_px = math.hypot(p_b[0] - p_a[0], p_b[1] - p_a[1])
            cap = max_exp if (n_a == "safeSpawn" or (dist_px <= 1250.0 and not crosses_south_cleft)) else 10000
            exp = run_astar(p_a, p_b, f"{n_a} -> {n_b}", cap)
            max_all_pairs_exp = max(max_all_pairs_exp, exp)
            if cap == max_exp:
                max_local_pairs_exp = max(max_local_pairs_exp, exp)
            all_pairs_count += 1
    print(f"  [12px A* ALL-PAIRS PASS] {all_pairs_count}/{all_pairs_count} routes | local<=1250px maxExp={max_local_pairs_exp}/{max_exp} | crossIsland maxExp={max_all_pairs_exp}/10000")

    # Also verify 36px Guiding Wind A* across ALL pairs (matching ws3dGuidingWindNav.ts: cellPx=36, pad=4, maxExp=8000)
    gw_cell = 36
    gw_cols = math.ceil(zone_w / gw_cell)
    gw_rows = math.ceil(zone_h / gw_cell)
    gw_cache: Dict[Tuple[int, int], bool] = {}

    def gw_blk(gx: int, gy: int) -> bool:
        if gx < 0 or gx >= gw_cols or gy < 0 or gy >= gw_rows:
            return True
        k = (gx, gy)
        if k not in gw_cache:
            cx, cy = (gx + 0.5) * gw_cell, (gy + 0.5) * gw_cell
            blk = (cx < 16.0 or cx > zone_w - 16.0 or cy < 16.0 or cy > zone_h - 16.0)
            if not blk:
                for ux, vy in ((cx, cy), (cx - 4.0, cy), (cx + 4.0, cy), (cx, cy - 4.0), (cx, cy + 4.0)):
                    if point_in_obs(ux, vy):
                        blk = True
                        break
            gw_cache[k] = blk
        return gw_cache[k]

    def gw_nearest(pt: Tuple[int, int]) -> Tuple[int, int]:
        gx0, gy0 = int(pt[0] // gw_cell), int(pt[1] // gw_cell)
        for rad in range(8):
            for dy in range(-rad, rad + 1):
                for dx in range(-rad, rad + 1):
                    if abs(dx) != rad and abs(dy) != rad:
                        continue
                    if not gw_blk(gx0 + dx, gy0 + dy):
                        return (gx0 + dx, gy0 + dy)
        raise RuntimeError(f"GuidingWind 36px failed to snap point {pt}")

    gw_max_exp = 0
    for n_a, p_a in nodes:
        sa = gw_nearest(p_a)
        for n_b, p_b in nodes:
            if n_a == n_b:
                continue
            sb = gw_nearest(p_b)
            gh: List[Tuple[float, Tuple[int, int]]] = [(math.hypot(sb[0] - sa[0], sb[1] - sa[1]), sa)]
            gg: Dict[Tuple[int, int], float] = {sa: 0.0}
            gcl = set()
            gexp = 0
            gok = False
            while gh and gexp < 8000:
                _, gcur = heapq.heappop(gh)
                if gcur in gcl:
                    continue
                gcl.add(gcur)
                gexp += 1
                if gcur == sb:
                    gok = True
                    break
                gx, gy = gcur
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                    nx, ny = gx + dx, gy + dy
                    if gw_blk(nx, ny):
                        continue
                    if dx != 0 and dy != 0 and (gw_blk(gx + dx, gy) or gw_blk(gx, gy + dy)):
                        continue
                    if (nx, ny) in gcl:
                        continue
                    ntg = gg[gcur] + (sq2 if (dx != 0 and dy != 0) else 1.0)
                    if (nx, ny) not in gg or ntg < gg[(nx, ny)]:
                        gg[(nx, ny)] = ntg
                        heapq.heappush(gh, (ntg + math.hypot(sb[0] - nx, sb[1] - ny), (nx, ny)))
            if not gok:
                raise RuntimeError(f"GuidingWind 36px route FAILED: {n_a} -> {n_b} (exp={gexp}/8000)")
            gw_max_exp = max(gw_max_exp, gexp)
    print(f"  [GuidingWind 36px ALL-PAIRS PASS] {all_pairs_count}/{all_pairs_count} routes | maxExp={gw_max_exp}/8000")


def sync_zone_manifest_ts(hf_stats: Dict[str, Any]) -> None:
    """Write src/data/maps/duTienDaoZoneManifest.ts cleanly synced to Gate 9 landmarks."""
    lm_by_id = {lm["id"]: lm for lm in hf_stats["landmarks"]}
    dock = lm_by_id["boatDock"]
    relay = lm_by_id["relay_tieu_vien_gia_vien"]
    px_m = round(float(hf_stats["pxPerMeterX"]), 4)

    spot_order = (
        ("drill_nganh_cong", "duong_thanh"),
        ("drill_noi_cong_rest", "duong_thanh"),
        ("art_cau_ca", "luc_nghe"),
        ("art_trong_duoc", "luc_nghe"),
        ("drill_doc_sach", "duong_thanh"),
        ("drill_dien_vo", "duong_thanh"),
        ("art_cam_nghe", "luc_nghe"),
        ("art_ky_nghe", "luc_nghe"),
        ("drill_khinh_cong", "duong_thanh"),
        ("art_khai_khoang", "luc_nghe"),
        ("art_y_thuat", "luc_nghe"),
        ("art_doc_thuat", "luc_nghe"),
        ("art_tuu_nghe", "luc_nghe"),
        ("drill_nhan_nhi_cong", "duong_thanh"),
        ("art_cong_tuong", "luc_nghe"),
    )
    spot_lines = [
        f"    {{ spotId: '{sid}', kind: '{kind}', position: {{ x: {lm_by_id[sid]['coreX']}, y: {lm_by_id[sid]['coreY']} }}, interactRadiusPx: 100 }},"
        for sid, kind in spot_order
    ]

    ts_src = (
        f"// Static Du Tien Dao (tieu_vien_gia_vien) manifest derived from original 120x96m Gate 9 WS3D bundle (4416x2736px).\n\n"
        f"import {{ adaptMcsCompiledBundle }} from '@/core/world/mcsBundleAdapter'\n"
        f"import type {{ WorldZoneDef, WorldZoneGroundManifestDef }} from '@/core/world/WorldMapContract'\n"
        f"import duTienDaoBundle from './tieu_vien_gia_vien.bundle.json'\n\n"
        f"export const DU_TIEN_DAO_ZONE_ID = 'tieu_vien_gia_vien'\n"
        f"export const DU_TIEN_DAO_BOAT_DOCK_POSITION = {{ x: {dock['coreX']}, y: {dock['coreY']} }} as const\n\n"
        f"const adaptedDuTienDaoBundle = adaptMcsCompiledBundle(duTienDaoBundle)\n\n"
        f"export const DU_TIEN_DAO_ZONE_DEF: WorldZoneDef = {{\n"
        f"  id: DU_TIEN_DAO_ZONE_ID,\n"
        f"  name: 'Du Tien Dao',\n"
        f"  subtitle: 'Dong Hai Tieu Vien - Duong Thanh Luc Nghe',\n"
        f"  description:\n"
        f"    'East Sea hermit sanctuary featuring martial drills, open-air Six Arts spots, and a direct sampan berth to the mainland jianghu.',\n"
        f"  isSafeZone: true,\n"
        f"  zoneTierIndex: 0,\n"
        f"  mapCoordinates: {{ x: 60, y: 240 }},\n"
        f"  width: adaptedDuTienDaoBundle.zoneWidth,\n"
        f"  height: adaptedDuTienDaoBundle.zoneHeight,\n"
        f"  pxPerMeter: {px_m},\n"
        f"  safeSpawn: adaptedDuTienDaoBundle.safeSpawn,\n"
        f"  defaultUnlocked: true,\n"
        f"  regionCategory: 'homestead',\n"
        f"  taxPunishExemptForEvilSect: false,\n"
        f"  colliders: [],\n"
        f"  portals: [],\n"
        f"  relayStations: [\n"
        f"    {{\n"
        f"      id: 'relay_tieu_vien_gia_vien',\n"
        f"      label: 'relay.stations.tieu_vien_gia_vien',\n"
        f"      position: {{ x: {relay['coreX']}, y: {relay['coreY']} }},\n"
        f"    }},\n"
        f"  ],\n"
        f"  npcPlacements: [],\n"
        f"  islandSpots: [\n"
        + "\n".join(spot_lines)
        + "\n  ],\n"
        f"}}\n\n"
        f"export const DU_TIEN_DAO_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {{\n"
        f"  zoneId: DU_TIEN_DAO_ZONE_ID,\n"
        f"  ...adaptedDuTienDaoBundle.groundManifestParts,\n"
        f"  terrainBaseUrl: '',\n"
        f"  terrainChunks: [],\n"
        f"}}\n"
    )
    MANIFEST_PATH.write_text(ts_src, encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Gate 9 Original Du Tien Dao WS3D scene, heightfield, bundle & manifest.")
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC_PATH)
    parser.add_argument("--skip-bundle", action="store_true")
    args = parser.parse_args()

    spec = load_zone_spec(args.spec)
    ZONE_DIR.mkdir(parents=True, exist_ok=True)
    landscape_glb = ZONE_DIR / "landscape.glb"
    splat_png = ZONE_DIR / "splat.png"
    if not landscape_glb.exists():
        raise FileNotFoundError(f"Missing landscape GLB: {landscape_glb}")
    if not splat_png.exists():
        raise FileNotFoundError(f"Missing splat map: {splat_png}")

    ground_sampler = LandscapeGroundSampler(landscape_glb)
    meshes, tris_by_slot, bounds_by_slot = build_mesh_catalog()
    static_actors, tree_info = build_static_actors(spec, ground_sampler, bounds_by_slot)
    obstacles, w2cx, w2cy, is_core_walkable = build_vector_obstacles(spec, static_actors, bounds_by_slot)
    instanced_batches, flora_stats = build_instanced_microflora(
        spec,
        ground_sampler,
        tree_info,
        obstacles=obstacles,
        w2cx=w2cx,
        w2cy=w2cy,
        is_core_walkable=is_core_walkable,
    )
    point_lights = build_point_lights(spec, ground_sampler)
    hf_out, hf_stats = build_heightfield(spec, ground_sampler, is_core_walkable, w2cx, w2cy)
    hf_path = ZONE_DIR / "heightfield.json"
    hf_path.write_text(json.dumps(hf_out, separators=(",", ":")), encoding="utf-8")

    assert len(meshes) >= 25, f"Expected >= 25 mesh slots, got {len(meshes)}"
    for required_slot in (
        "dtd_rural_cottage", "dtd_plank_crossing", "dtd_waterfall_cascade", "cm_sampan_boat",
        "dtd_fishing_ledge", "dtd_ore_vein_outcrop", "dtd_y_thuat_lo_dan", "dtd_doc_thuat_cauldron",
        "dtd_cam_dai_guqin", "dtd_ky_ban_table", "dtd_noi_cong_dais", "dtd_doc_sach_desk",
        "dtd_nhan_nhi_frame", "dtd_striking_post", "dtd_weapon_rack",
        "dtd_azalea_shrub", "dtd_spring_rapeseed_patch", "dtd_tall_grass_plume",
    ):
        assert required_slot in meshes, f"Missing required Gate 9 mesh slot: {required_slot}"
    for slot, mdef in meshes.items():
        assert (KIT_DIR / mdef["glb"]).exists(), f"Missing mesh GLB on disk for {slot}: {mdef['glb']}"
        assert not slot.startswith("SM_"), f"Forbidden legacy SM_ slot: {slot}"
    for actor in static_actors:
        assert actor["meshSlot"] in meshes, f"Unknown meshSlot {actor['meshSlot']}"
    for batch in instanced_batches:
        assert batch["meshSlot"] in meshes, f"Unknown instanced meshSlot {batch['meshSlot']}"
    assert any(a["meshSlot"] == "cm_sampan_boat" for a in static_actors), "Missing cm_sampan_boat!"
    assert tree_info["minTreeSpacingM"] >= 4.5, f"Min tree spacing {tree_info['minTreeSpacingM']}m < 4.5m!"

    spawn_y = round(ground_sampler.sample_y(spec.SPAWN_WX, spec.SPAWN_WZ, spec.sample_height(spec.SPAWN_WX, spec.SPAWN_WZ)), 3)
    ax, az = spec.ANVIL_FORGE_POS
    anvil_y = round(ground_sampler.sample_y(ax, az, spec.sample_height(ax, az)), 3)
    shrine_wx, shrine_wz = 6.5, -11.4
    shrine_y = round(ground_sampler.sample_y(shrine_wx, shrine_wz, spec.sample_height(shrine_wx, shrine_wz)), 3)

    scene_out = {
        "schemaVersion": "1.0.0-ws3d-wutong-proto",
        "sourceMap": "Original/DuTienDao/Gate9_TwoTierRuralIsland120x96",
        "assetBaseDir": "assets/ws3d/original_kits/core_song_ming",
        "enableFourSeasons": True,
        "smoothGroundFilter": False,
        "pixelWaterMode": False,
        "originOffsetM": [0.0, 0.0, 0.0],
        "boundsM": {
            "minX": spec.MIN_X,
            "maxX": spec.MAX_X,
            "minZ": spec.MIN_Z,
            "maxZ": spec.MAX_Z,
            "minY": -1.5,
            "maxY": 18.0,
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
        "meshes": meshes,
        "staticActors": static_actors,
        "instancedBatches": instanced_batches,
        "waterPlanes": [],
        "pointLights": point_lights,
        "hearthZones": [
            {
                "wx": round(ax + 0.45, 2),
                "wy": anvil_y,
                "wz": round(az + 0.15, 2),
                "radiusM": spec.ANVIL_HEARTH_RADIUS_M,
            }
        ],
        "anchors": {
            "spawn": [spec.SPAWN_WX, spawn_y, spec.SPAWN_WZ],
            "worldScalePxPerMeter": spec.REQUESTED_PX_PER_METER,
            "playableBoundsM": spec.PLAYABLE_BOUNDS,
            "shrine": [shrine_wx, shrine_y, shrine_wz],
            "npcs": [],
            "portals": [],
            "gatherNodes": [],
        },
    }

    scene_path = ZONE_DIR / "scene.json"
    scene_path.write_text(json.dumps(scene_out, separators=(",", ":")), encoding="utf-8")

    static_tris = sum(tris_by_slot.get(a["meshSlot"], 0) for a in static_actors)
    inst_counts = {b["meshSlot"]: len(b["transforms"]) for b in instanced_batches}
    inst_tris = sum(tris_by_slot.get(slot, 0) * count for slot, count in inst_counts.items())

    print("[build_original_du_tien_dao] Gate 9 120x96m Two-Tier Rural Island generated:")
    print(f"  Bounds               : [{spec.MIN_X},{spec.MAX_X}] x [{spec.MIN_Z},{spec.MAX_Z}] (playable {spec.PLAYABLE_BOUNDS})")
    print(f"  Kit meshes registered: {len(meshes)} (0 SM_ slots)")
    print(f"  Static actors placed : {len(static_actors)} ({static_tris:,} tris) | trees={tree_info['treeCount']} (minSpacing={tree_info['minTreeSpacingM']}m) | bamboo={tree_info['bambooCount']}")
    print(f"  Instanced flora      : {flora_stats['total']:,} cards across {len(instanced_batches)} batches ({flora_stats}) ({inst_tris:,} tris)")
    print(f"  Landscape tris       : {ground_sampler.total_tris:,} | Total tris: {ground_sampler.total_tris + static_tris + inst_tris:,}")
    print(f"  Walkable BFS cells   : {hf_stats['walkableCells']:,} (pruned {hf_stats['prunedStrayCells']})")
    print(f"  scene.json           : {scene_path.stat().st_size / 1024:.1f} KB | heightfield.json: {hf_path.stat().st_size / 1024:.1f} KB")
    for lm in hf_stats["landmarks"]:
        print(
            f"    {lm['id']:26s} world=({lm['wx']:6.1f}, {lm['wy']:4.2f}, {lm['wz']:5.1f}) -> "
            f"core=({lm['coreX']:4d}, {lm['coreY']:4d}) dist={lm['distFromSpawnPx']:6.1f}px"
        )

    if not args.skip_bundle:
        bstats = sync_mcs_bundle(spec, obstacles)
        verify_grid_astar_routes(spec, scene_out, hf_stats, bstats["obstacles"])
        sync_zone_manifest_ts(hf_stats)
        print(
            f"  [SYNC BUNDLE + MANIFEST] tieu_vien_gia_vien.bundle.json | "
            f"px/m=({bstats['pxPerMeterX']}, {bstats['pxPerMeterZ']}) | "
            f"obs={bstats['obstacleCount']} | hash={bstats['walkHash'][:12]}"
        )


if __name__ == "__main__":
    main()
