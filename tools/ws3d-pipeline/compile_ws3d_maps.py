"""
Compile ALL 11 clean-slate multi-tier `public/assets/ws3d/maps/<slug>/scene3d.json`
manifests into validated `1.0.0-mcs` bundles (`src/data/maps/<slug>.bundle.json`),
run exhaustive 5-point `actorFoot` BFS walkability/reachability/clearance checks,
verify bidirectional 11-zone portal graph connectivity, and render a visual proof
sheet (`all_11_maps_layout_proof.png`).

Usage:
  python tools/ws3d-pipeline/compile_ws3d_maps.py \
    --proof-dir <abs_proof_dir>
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from collections import deque
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
MAPS_SRC_ROOT = REPO_ROOT / "public" / "assets" / "ws3d" / "maps"
BUNDLES_OUT_ROOT = REPO_ROOT / "src" / "data" / "maps"
KIT_MANIFEST_PATH = REPO_ROOT / "public" / "assets" / "ws3d" / "kits" / "ws_modular" / "kit_manifest.json"
SKINS_ROOT = REPO_ROOT / "public" / "assets" / "ws3d" / "skins"
ANCHORS_PATH = SCRIPT_DIR / "world_11_anchors.json"

PX_PER_M_X = 46.0
PX_PER_M_Z = 28.52
ACTOR_FOOT_RX = 12.0
ACTOR_FOOT_RY = 6.0
PLANNER_FOOT_RX = 18.0
PLANNER_FOOT_RY = 10.0

VALID_SURFACES = {"grass", "flagstone", "dirt", "pebble"}
VALID_ASCENT = {"north", "south", "east", "west"}
VALID_WILDLIFE = {
    "bird", "butterfly", "fish-school", "frog", "bat", "fireflies",
    "chicken", "chicken_1", "chicken_2", "rooster", "crane", "cat", "squirrel", "deer",
}

# Tight ground-floor footprint boxes (halfW, halfD in meters) inset cleanly from roof eaves
MODEL_GROUND_FOOTPRINTS: Dict[str, Tuple[float, float]] = {
    "hall_martial_2f.glb": (4.65, 2.75),
    "house_cottage_1f.glb": (3.65, 2.25),
    "shop_pavilion.glb": (2.75, 1.85),
    "woodpile_shed.glb": (2.15, 1.15),
    "bandit_camp_tent.glb": (1.65, 1.50),
    "courtyard_wall.glb": (1.98, 0.24),
    "fence_wood.glb": (1.28, 0.14),
    "bandit_palisade.glb": (1.48, 0.22),
    "well_stone.glb": (0.85, 0.85),
    "wooden_cart.glb": (0.88, 0.64),
    "carrot_garden_bed.glb": (1.68, 0.98),
    "campfire_stone.glb": (0.62, 0.62),
    "signpost_wood.glb": (0.28, 0.22),
    "village_lamp_post.glb": (0.22, 0.22),
}


def wxz_to_px(wx: float, wz: float) -> Tuple[float, float]:
    return (round(wx * PX_PER_M_X, 2), round(wz * PX_PER_M_Z, 2))


def make_rect_m(min_x: float, max_x: float, min_z: float, max_z: float) -> List[Tuple[float, float]]:
    return [(min_x, min_z), (max_x, min_z), (max_x, max_z), (min_x, max_z)]


def make_oriented_rect_m(cx: float, cz: float, hx: float, hz: float, rot_y: float) -> List[Tuple[float, float]]:
    # Three.js Y rotation: x' = x*cos(r) + z*sin(r), z' = -x*sin(r) + z*cos(r)
    c, s = math.cos(rot_y), math.sin(rot_y)
    corners = [(-hx, -hz), (hx, -hz), (hx, hz), (-hx, hz)]
    return [(cx + lx * c + lz * s, cz - lx * s + lz * c) for lx, lz in corners]


def poly_m_to_mcs_prim(pid: str, pts_m: Sequence[Tuple[float, float]], provenance: str, zw: int, zh: int) -> Dict[str, Any]:
    pts_px = []
    for wx, wz in pts_m:
        px = max(0.0, min(float(zw), round(wx * PX_PER_M_X, 1)))
        py = max(0.0, min(float(zh), round(wz * PX_PER_M_Z, 1)))
        pts_px.append({"x": px, "y": py})
    return {"id": pid, "points": pts_px, "provenance": provenance}


def point_in_poly(px: float, py: float, poly: Sequence[Tuple[float, float]]) -> bool:
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > py) != (yj > py)) and (px < (xj - xi) * (py - yi) / (yj - yi + 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def poly_bbox(poly: Sequence[Tuple[float, float]]) -> Tuple[float, float, float, float]:
    xs = [p[0] for p in poly]
    ys = [p[1] for p in poly]
    return min(xs), min(ys), max(xs), max(ys)


def slice_interval(start: float, end: float, cutouts: Sequence[Tuple[float, float]]) -> List[Tuple[float, float]]:
    intervals = [(start, end)]
    for c0, c1 in cutouts:
        nxt: List[Tuple[float, float]] = []
        for a, b in intervals:
            if c1 <= a or c0 >= b:
                nxt.append((a, b))
                continue
            if c0 > a + 0.15:
                nxt.append((a, c0))
            if c1 < b - 0.15:
                nxt.append((c1, b))
        intervals = nxt
    return intervals


def get_tier_elevation(regions: Sequence[Dict[str, Any]], wx: float, wz: float) -> float:
    best = 0.0
    for r in regions:
        if r["minX"] <= wx <= r["maxX"] and r["minZ"] <= wz <= r["maxZ"] and r["elevationM"] > best:
            best = float(r["elevationM"])
    return best


def compute_cliff_segments(scene: Dict[str, Any]) -> List[Dict[str, float]]:
    """Exact Python mirror of Ws3dElevationField.computeCliffSegments()."""
    regions = scene["elevationRegions"]
    stairs = scene["stairs"]
    segs: List[Dict[str, float]] = []

    def add_horiz(reg: Dict[str, Any], z_edge: float, nx: float, nz: float) -> None:
        cutouts = []
        for s in stairs:
            is_ns = s["ascentDir"] in ("north", "south")
            span_z = s["lengthM"] if is_ns else s["widthM"]
            span_x = s["widthM"] if is_ns else s["lengthM"]
            if abs(s["wz"] - z_edge) <= span_z * 0.65:
                cutouts.append((s["wx"] - span_x * 0.50, s["wx"] + span_x * 0.50))
        for x0, x1 in slice_interval(reg["minX"], reg["maxX"], cutouts):
            mid_x = 0.5 * (x0 + x1)
            out_y = get_tier_elevation(regions, mid_x, z_edge + nz * 0.45)
            if reg["elevationM"] - out_y > 0.25:
                segs.append({"x0": x0, "z0": z_edge, "x1": x1, "z1": z_edge, "nx": nx, "nz": nz, "topY": reg["elevationM"], "botY": out_y})

    def add_vert(reg: Dict[str, Any], x_edge: float, nx: float, nz: float) -> None:
        cutouts = []
        for s in stairs:
            is_ns = s["ascentDir"] in ("north", "south")
            span_x = s["widthM"] if is_ns else s["lengthM"]
            span_z = s["lengthM"] if is_ns else s["widthM"]
            if abs(s["wx"] - x_edge) <= span_x * 0.65:
                cutouts.append((s["wz"] - span_z * 0.50, s["wz"] + span_z * 0.50))
        for z0, z1 in slice_interval(reg["minZ"], reg["maxZ"], cutouts):
            mid_z = 0.5 * (z0 + z1)
            out_y = get_tier_elevation(regions, x_edge + nx * 0.45, mid_z)
            if reg["elevationM"] - out_y > 0.25:
                segs.append({"x0": x_edge, "z0": z0, "x1": x_edge, "z1": z1, "nx": nx, "nz": nz, "topY": reg["elevationM"], "botY": out_y})

    for reg in regions:
        if reg["elevationM"] <= 0.25:
            continue
        add_horiz(reg, reg["maxZ"], 0.0, 1.0)
        add_horiz(reg, reg["minZ"], 0.0, -1.0)
        add_vert(reg, reg["minX"], -1.0, 0.0)
        add_vert(reg, reg["maxX"], 1.0, 0.0)
    return segs


def point_inside_bridge_deck(bridge: Dict[str, Any], wx: float, wz: float, margin_w: float = 0.0, margin_l: float = 0.25) -> bool:
    dx = wx - bridge["wx"]
    dz = wz - bridge["wz"]
    c = math.cos(-bridge["rotY"])
    s = math.sin(-bridge["rotY"])
    lx = dx * c + dz * s
    lz = -dx * s + dz * c
    return abs(lx) <= bridge["spanWidthM"] * 0.5 + margin_w and abs(lz) <= bridge["spanLengthM"] * 0.5 + margin_l


def validate_scene_schema(scene: Dict[str, Any], kit_models: Dict[str, Any]) -> None:
    assert scene.get("schemaVersion") == "2.0.0-ws3d-scene", f"Bad schemaVersion: {scene.get('schemaVersion')}"
    skin_dir = SKINS_ROOT / scene["skinTheme"]
    if not skin_dir.exists():
        raise FileNotFoundError(f"Missing skinTheme dir: {skin_dir}")
    for reg in scene["elevationRegions"]:
        assert reg["surface"] in VALID_SURFACES, f"Bad surface: {reg['surface']}"
        assert reg["maxX"] > reg["minX"] and reg["maxZ"] > reg["minZ"]
    for patch in scene["surfacePatches"]:
        assert patch["surface"] in VALID_SURFACES
    for st in scene["stairs"]:
        assert st["ascentDir"] in VALID_ASCENT
    for w in scene["biome"].get("wildlife", []):
        assert w["kind"] in VALID_WILDLIFE, f"Invalid wildlife kind: {w['kind']}"
    for cat in ("buildings", "bridges", "walls", "props", "fences", "lanterns"):
        for item in scene[cat]:
            m_stem = item["model"].replace(".glb", "")
            if m_stem not in kit_models:
                raise KeyError(f"Scene {scene['slug']} references unknown GLB: {item['model']}")
    for fol in scene["foliage2d"]:
        if not (skin_dir / fol["sprite"]).exists():
            raise FileNotFoundError(f"Scene {scene['slug']} references missing 2D sprite: {fol['sprite']}")


def compile_single_zone(
    scene: Dict[str, Any],
    anchors: Dict[str, Any],
    kit_models: Dict[str, Any],
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    validate_scene_schema(scene, kit_models)
    slug = scene["slug"]
    ww, wd = float(scene["worldWidthM"]), float(scene["worldDepthM"])
    zw = int(round(ww * PX_PER_M_X))
    zh = int(round(wd * PX_PER_M_Z))

    # 1. Playable Walk Surface (full inner map minus 1.6m perimeter margin)
    walk_surfaces = [
        poly_m_to_mcs_prim(f"walk_{slug}_main", make_rect_m(1.6, ww - 1.6, 1.6, wd - 1.6), "walkSurface", zw, zh)
    ]

    obstacles: List[Dict[str, Any]] = []

    # 2. Border Margin Obstacles (filtered by mcsBundleAdapter.ts via provenance === 'borderMargin')
    bm = 0.5
    obstacles.append(poly_m_to_mcs_prim("border_top", make_rect_m(0.0, ww, 0.0, bm), "borderMargin", zw, zh))
    obstacles.append(poly_m_to_mcs_prim("border_bottom", make_rect_m(0.0, ww, wd - bm, wd), "borderMargin", zw, zh))
    obstacles.append(poly_m_to_mcs_prim("border_left", make_rect_m(0.0, bm, 0.0, wd), "borderMargin", zw, zh))
    obstacles.append(poly_m_to_mcs_prim("border_right", make_rect_m(ww - bm, ww, 0.0, wd), "borderMargin", zw, zh))

    # 3. Non-walkable elevated outer hills/ridges (`walkable: false`)
    for reg in scene["elevationRegions"]:
        if not reg.get("walkable", True):
            obstacles.append(
                poly_m_to_mcs_prim(
                    f"obs_hill_{reg['id']}",
                    make_rect_m(reg["minX"], reg["maxX"], reg["minZ"], reg["maxZ"]),
                    "cliff_hill",
                    zw,
                    zh,
                )
            )

    # 4. Vertical cliff-edge retaining wall strips (cut cleanly around stairs!)
    cliff_segs = compute_cliff_segments(scene)
    for idx, seg in enumerate(cliff_segs):
        x0, z0, x1, z1 = seg["x0"], seg["z0"], seg["x1"], seg["z1"]
        seg_len = math.hypot(x1 - x0, z1 - z0)
        if seg_len < 0.25:
            continue
        thick = 0.36
        if abs(z0 - z1) < 1e-3:
            pts = make_rect_m(min(x0, x1), max(x0, x1), z0 - thick, z0 + thick)
        else:
            pts = make_rect_m(x0 - thick, x0 + thick, min(z0, z1), max(z0, z1))
        obstacles.append(poly_m_to_mcs_prim(f"obs_cliff_{idx:02d}", pts, "cliff_edge", zw, zh))

    # 5. Staircase flanking stone cheek walls (keep stair ramp center 100% clear!)
    for st in scene["stairs"]:
        is_ns = st["ascentDir"] in ("north", "south")
        hw = st["widthM"] * 0.5
        hl = st["lengthM"] * 0.5
        cheek_w = 0.22
        for side_i, side in enumerate((-1, 1)):
            if is_ns:
                cx = st["wx"] + side * (hw + cheek_w + 0.14)
                pts = make_rect_m(cx - cheek_w, cx + cheek_w, st["wz"] - hl, st["wz"] + hl)
            else:
                cz = st["wz"] + side * (hw + cheek_w + 0.14)
                pts = make_rect_m(st["wx"] - hl, st["wx"] + hl, cz - cheek_w, cz + cheek_w)
            obstacles.append(poly_m_to_mcs_prim(f"obs_stair_{st['id']}_{side_i}", pts, "stair_cheek", zw, zh))

    # 6. Stream water obstacles carved cleanly outside every bridge opening!
    bridges = scene["bridges"]
    for s_idx, stream in enumerate(scene["streams"]):
        pts = stream["points"]
        seg_counter = 0
        for i in range(len(pts) - 1):
            ax, az, ahw = pts[i]
            bx, bz, bhw = pts[i + 1]
            seg_len = math.hypot(bx - ax, bz - az)
            if seg_len < 0.2:
                continue
            dx, dz = (bx - ax) / seg_len, (bz - az) / seg_len
            nx, nz = -dz, dx
            steps = max(2, int(math.ceil(seg_len / 1.4)))
            dt = 1.0 / steps
            for k in range(steps):
                t0, t1 = k * dt, (k + 1) * dt
                tm = 0.5 * (t0 + t1)
                mx = ax + (bx - ax) * tm
                mz = az + (bz - az) * tm
                # Skip water slice if covered by a bridge deck!
                if any(point_inside_bridge_deck(br, mx, mz, margin_w=0.18, margin_l=0.45) for br in bridges):
                    continue
                p0x, p0z = ax + (bx - ax) * t0, az + (bz - az) * t0
                p1x, p1z = ax + (bx - ax) * t1, az + (bz - az) * t1
                hw0 = (ahw + (bhw - ahw) * t0) * 0.84
                hw1 = (ahw + (bhw - ahw) * t1) * 0.84
                quad = [
                    (p0x - nx * hw0, p0z - nz * hw0),
                    (p1x - nx * hw1, p1z - nz * hw1),
                    (p1x + nx * hw1, p1z + nz * hw1),
                    (p0x + nx * hw0, p0z + nz * hw0),
                ]
                obstacles.append(poly_m_to_mcs_prim(f"obs_water_{s_idx}_{seg_counter:03d}", quad, "stream_water", zw, zh))
                seg_counter += 1

    # 7. Bridge side parapet railings (keep players cleanly inside bridge deck!)
    for br in bridges:
        c, s = math.cos(br["rotY"]), math.sin(br["rotY"])
        rail_off = br["spanWidthM"] * 0.5 + 0.18
        hl = br["spanLengthM"] * 0.48
        for side_i, side in enumerate((-1, 1)):
            lx = side * rail_off
            cx = br["wx"] + lx * c
            cz = br["wz"] - lx * s
            pts = make_oriented_rect_m(cx, cz, 0.16, hl, br["rotY"])
            obstacles.append(poly_m_to_mcs_prim(f"obs_brail_{br['id']}_{side_i}", pts, "bridge_rail", zw, zh))

    # 8. 3D Modular Buildings, Gates, Walls, Fences, Props, Lanterns
    for cat, prov in [
        ("buildings", "building"),
        ("walls", "wall"),
        ("fences", "fence"),
        ("props", "prop"),
        ("lanterns", "prop"),
    ]:
        for item in scene[cat]:
            model = item["model"]
            wx, wz = float(item["wx"]), float(item["wz"])
            rot_y = float(item.get("rotY", 0.0))
            sx = float(item.get("scaleX", 1.0))
            sz = float(item.get("scaleZ", 1.0))
            if model == "village_gate_arch.glb":
                # SPECIAL RULE: Open >= 3.5m center walkthrough! Block ONLY left & right piers!
                c, s = math.cos(rot_y), math.sin(rot_y)
                for p_i, side in enumerate((-1, 1)):
                    lx = side * 2.18 * sx
                    px_c = wx + lx * c
                    pz_c = wz - lx * s
                    pts = make_oriented_rect_m(px_c, pz_c, 0.36 * sx, 0.48 * sz, rot_y)
                    obstacles.append(poly_m_to_mcs_prim(f"obs_{item['id']}_pier{p_i}", pts, "gate_pier", zw, zh))
                continue
            hw, hd = MODEL_GROUND_FOOTPRINTS.get(model, (0.6, 0.6))
            pts = make_oriented_rect_m(wx, wz, hw * sx, hd * sz, rot_y)
            obstacles.append(poly_m_to_mcs_prim(f"obs_{item['id']}", pts, prov, zw, zh))

    # Assemble 1.0.0-mcs bundle matching `mcsBundleAdapter.ts`
    safe = anchors["safeSpawn"]
    walk_hash = hashlib.sha256(json.dumps({"w": walk_surfaces, "o": obstacles}, sort_keys=True).encode("utf-8")).hexdigest()
    bundle: Dict[str, Any] = {
        "schemaVersion": "1.0.0-mcs",
        "sceneId": slug,
        "publishRevision": f"ws3d-v2-{walk_hash[:12]}",
        "zoneWidth": zw,
        "zoneHeight": zh,
        "projectionRef": "ws3d-multitier-v2@v1",
        "worldGeometry": {
            "tiers": [{"id": "t0", "elevationUnits": 0}],
            "projectionScale": 1,
            "tierOffsets": {"t0": {"x": 0, "y": 0}},
            "projectedWalkSurfaces": walk_surfaces,
            "projectedObstacles": obstacles,
            "actorProfiles": [
                {
                    "id": "human",
                    "actorFoot": {"radiusX": ACTOR_FOOT_RX, "radiusY": ACTOR_FOOT_RY},
                    "plannerFoot": {"radiusX": PLANNER_FOOT_RX, "radiusY": PLANNER_FOOT_RY},
                }
            ],
        },
        "spawns": [
            {
                "id": "safe_spawn",
                "actorProfileId": "human",
                "projected": {"x": safe["x"], "y": safe["y"]},
            }
        ],
        "compileReport": {
            "ok": True,
            "errors": [],
            "warnings": [],
            "walkHash": walk_hash,
        },
    }

    # --- AUTOMATED 5-POINT FOOTPRINT & FINE-GRID BFS VERIFICATION ---
    walk_polys = [[(p["x"], p["y"]) for p in prim["points"]] for prim in walk_surfaces]
    active_obs = [
        ([(p["x"], p["y"]) for p in prim["points"]], poly_bbox([(p["x"], p["y"]) for p in prim["points"]]), prim["id"])
        for prim in obstacles
        if prim["provenance"] != "borderMargin"
    ]

    def is_single_pt_walkable(px: float, py: float) -> bool:
        if px < 0 or py < 0 or px > zw or py > zh:
            return False
        for poly, (bx0, by0, bx1, by1), _ in active_obs:
            if bx0 <= px <= bx1 and by0 <= py <= by1 and point_in_poly(px, py, poly):
                return False
        for wp in walk_polys:
            if point_in_poly(px, py, wp):
                return True
        return False

    def is_point_blocked(px: float, py: float) -> bool:
        samples = [
            (px, py),
            (px - ACTOR_FOOT_RX, py),
            (px + ACTOR_FOOT_RX, py),
            (px, py - ACTOR_FOOT_RY),
            (px, py + ACTOR_FOOT_RY),
        ]
        for sx_p, sy_p in samples:
            if not is_single_pt_walkable(sx_p, sy_p):
                return True
        return False

    # Build 0.75m BFS walkability grid starting at safe_spawn
    step_m = 0.75
    gw = int(math.ceil(ww / step_m))
    gh = int(math.ceil(wd / step_m))
    walkable_grid = [[False] * gw for _ in range(gh)]
    for gy in range(gh):
        wz = (gy + 0.5) * step_m
        py = wz * PX_PER_M_Z
        for gx in range(gw):
            wx = (gx + 0.5) * step_m
            px = wx * PX_PER_M_X
            if not is_point_blocked(px, py):
                walkable_grid[gy][gx] = True

    def nearest_open_cell(wx: float, wz: float) -> Optional[Tuple[int, int]]:
        cx = max(0, min(gw - 1, int(wx / step_m)))
        cy = max(0, min(gh - 1, int(wz / step_m)))
        if walkable_grid[cy][cx]:
            return (cx, cy)
        for rad in (1, 2):
            for dy in range(-rad, rad + 1):
                for dx in range(-rad, rad + 1):
                    nx, ny = cx + dx, cy + dy
                    if 0 <= nx < gw and 0 <= ny < gh and walkable_grid[ny][nx]:
                        return (nx, ny)
        return None

    errors: List[str] = []
    if is_point_blocked(safe["x"], safe["y"]):
        errors.append(f"safe_spawn ({safe['wx']},{safe['wz']}) -> ({safe['x']},{safe['y']}) is BLOCKED")

    start_cell = nearest_open_cell(safe["wx"], safe["wz"])
    visited = [[False] * gw for _ in range(gh)]
    reachable_cells = 0
    if start_cell is None:
        errors.append(f"safe_spawn has no open BFS grid cell")
    else:
        q: deque[Tuple[int, int]] = deque([start_cell])
        visited[start_cell[1]][start_cell[0]] = True
        while q:
            cx, cy = q.popleft()
            reachable_cells += 1
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = cx + dx, cy + dy
                if 0 <= nx < gw and 0 <= ny < gh and walkable_grid[ny][nx] and not visited[ny][nx]:
                    visited[ny][nx] = True
                    q.append((nx, ny))

    def check_anchor(label: str, pt: Dict[str, Any]) -> None:
        if is_point_blocked(pt["x"], pt["y"]):
            errors.append(f"{label} ({pt['wx']},{pt['wz']}) -> ({pt['x']},{pt['y']}) is BLOCKED")
            return
        cell = nearest_open_cell(pt["wx"], pt["wz"])
        if cell is None or not visited[cell[1]][cell[0]]:
            errors.append(f"{label} ({pt['wx']},{pt['wz']}) -> ({pt['x']},{pt['y']}) is UNREACHABLE via BFS from safe_spawn!")

    for p in anchors["portals"]:
        check_anchor(f"portal:{p['id']}", p)
    for r in anchors["relayStations"]:
        check_anchor(f"relay:{r['id']}", r)
    for n in anchors["npcSpots"]:
        check_anchor(f"npc:{n['npcId']}", n)
    for rn in anchors["resourceNodes"]:
        check_anchor(f"node:{rn['nodeId']}", rn)

    protected = [
        ("safeSpawn", safe),
        *[(r["id"], r) for r in anchors["relayStations"]],
        *[(p["id"], p) for p in anchors["portals"]],
    ]
    for sp in anchors["enemySpawns"]:
        check_anchor(f"enemy:{sp['spawnId']}", sp)
        pts_to_check = [sp] + sp.get("patrolWaypoints", [])
        for wi, wp in enumerate(sp.get("patrolWaypoints", [])):
            check_anchor(f"enemy_wp:{sp['spawnId']}[{wi}]", wp)
        if sp.get("aggressive", True):
            buf = sp.get("minBufferPx", 230)
            for pt in pts_to_check:
                for p_lbl, p_anc in protected:
                    dist = math.hypot(pt["x"] - p_anc["x"], pt["y"] - p_anc["y"])
                    if dist <= buf:
                        errors.append(
                            f"enemy:{sp['spawnId']} ({pt['x']},{pt['y']}) too close ({dist:.0f}px <= {buf}px) to {p_lbl}"
                        )

    report = {
        "slug": slug,
        "zoneId": scene["zoneId"],
        "zoneWidth": zw,
        "zoneHeight": zh,
        "obstacleCount": len(obstacles),
        "reachableCells": reachable_cells,
        "errors": errors,
        "grid": (gw, gh, step_m, visited),
    }
    return bundle, report


def render_11_map_proof_sheet(
    scenes_and_reports: List[Tuple[Dict[str, Any], Dict[str, Any], Dict[str, Any]]],
    out_path: Path,
) -> None:
    from PIL import Image, ImageDraw

    cols = 4
    rows = math.ceil(len(scenes_and_reports) / cols)
    cw, ch = 380, 265
    pad, hdr, lbl_h = 10, 44, 24
    sheet = Image.new("RGB", (cols * (cw + pad) + pad, hdr + rows * (ch + lbl_h + pad) + pad), (20, 24, 22))
    draw = ImageDraw.Draw(sheet)
    draw.text(
        (14, 14),
        "11-Map Multi-Tier WS3D Layout & BFS Walkability Proof (Green=BFS Reachable | Blue=Water | Gold=Bridge | Cream=Stair | Red=Enemy | Cyan=Portal)",
        fill=(242, 236, 212),
    )

    for idx, (scene, anchors, rep) in enumerate(scenes_and_reports):
        r, c = divmod(idx, cols)
        ox = pad + c * (cw + pad)
        oy = hdr + r * (ch + lbl_h + pad)
        ww, wd = float(scene["worldWidthM"]), float(scene["worldDepthM"])
        sx = (cw - 8) / ww
        sz = (ch - 8) / wd
        scale = min(sx, sz)
        dx0 = ox + (cw - ww * scale) * 0.5
        dy0 = oy + (ch - wd * scale) * 0.5

        def to_img(wx: float, wz: float) -> Tuple[float, float]:
            return (dx0 + wx * scale, dy0 + wz * scale)

        draw.rectangle([ox, oy, ox + cw - 1, oy + ch - 1], fill=(32, 38, 30), outline=(70, 78, 66))

        # 1. Elevation regions
        for reg in sorted(scene["elevationRegions"], key=lambda x: x["elevationM"]):
            p0 = to_img(reg["minX"], reg["minZ"])
            p1 = to_img(reg["maxX"], reg["maxZ"])
            if not reg["walkable"]:
                col = (54, 62, 48)
            else:
                e = reg["elevationM"]
                col = (94, 90, 74) if e < 3.0 else ((114, 108, 88) if e < 5.0 else (136, 130, 112))
            draw.rectangle([p0[0], p0[1], p1[0], p1[1]], fill=col, outline=(42, 44, 38))

        # 2. BFS Reachable Walkable Overlay (soft green dots)
        gw, gh, step_m, visited = rep["grid"]
        for gy in range(0, gh, 1):
            for gx in range(0, gw, 1):
                if visited[gy][gx]:
                    ix, iy = to_img((gx + 0.5) * step_m, (gy + 0.5) * step_m)
                    draw.rectangle([ix - 1, iy - 1, ix + 1, iy + 1], fill=(74, 128, 72))

        # 3. Streams
        for st in scene["streams"]:
            pts = st["points"]
            for i in range(len(pts) - 1):
                a, b = pts[i], pts[i + 1]
                pa, pb = to_img(a[0], a[1]), to_img(b[0], b[1])
                w_px = max(3, int((a[2] + b[2]) * scale))
                w_col = (56, 178, 122) if scene["biome"]["waterKind"] == "poison_marsh" else (46, 146, 178)
                draw.line([pa, pb], fill=w_col, width=w_px)

        # 4. Stairs (cream rectangles)
        for st in scene["stairs"]:
            is_ns = st["ascentDir"] in ("north", "south")
            hw = (st["widthM"] if is_ns else st["lengthM"]) * 0.5
            hd = (st["lengthM"] if is_ns else st["widthM"]) * 0.5
            p0 = to_img(st["wx"] - hw, st["wz"] - hd)
            p1 = to_img(st["wx"] + hw, st["wz"] + hd)
            draw.rectangle([p0[0], p0[1], p1[0], p1[1]], fill=(232, 218, 176), outline=(120, 104, 70))

        # 5. Bridges (warm gold)
        for br in scene["bridges"]:
            pts = make_oriented_rect_m(br["wx"], br["wz"], br["spanWidthM"] * 0.5, br["spanLengthM"] * 0.5, br["rotY"])
            draw.polygon([to_img(x, z) for x, z in pts], fill=(224, 184, 92), outline=(110, 78, 32))

        # 6. Buildings (warm terracotta)
        for b in scene["buildings"]:
            if b["model"] == "village_gate_arch.glb":
                pts = make_oriented_rect_m(b["wx"], b["wz"], 2.6, 0.7, b.get("rotY", 0.0))
                draw.polygon([to_img(x, z) for x, z in pts], fill=(214, 136, 72), outline=(60, 32, 16))
            else:
                hw, hd = MODEL_GROUND_FOOTPRINTS.get(b["model"], (2.5, 2.0))
                pts = make_oriented_rect_m(b["wx"], b["wz"], hw, hd, b.get("rotY", 0.0))
                draw.polygon([to_img(x, z) for x, z in pts], fill=(166, 86, 62), outline=(56, 28, 22))

        # 7. Gameplay anchor dots
        def dot(pt: Dict[str, Any], col: Tuple[int, int, int], rad: int = 4) -> None:
            ix, iy = to_img(pt["wx"], pt["wz"])
            draw.ellipse([ix - rad, iy - rad, ix + rad, iy + rad], fill=col, outline=(18, 18, 18))

        for rn in anchors["resourceNodes"]:
            dot(rn, (124, 240, 128), 3)
        for npc in anchors["npcSpots"]:
            dot(npc, (250, 232, 92), 3)
        for sp in anchors["enemySpawns"]:
            dot(sp, (238, 66, 66), 4)
        for rl in anchors["relayStations"]:
            dot(rl, (220, 132, 255), 4)
        for prt in anchors["portals"]:
            dot(prt, (72, 228, 255), 5)
        dot(anchors["safeSpawn"], (255, 255, 255), 5)

        # Label bar
        status = "OK" if not rep["errors"] else f"ERR({len(rep['errors'])})"
        draw.rectangle([ox, oy + ch, ox + cw - 1, oy + ch + lbl_h - 1], fill=(34, 40, 34))
        lbl = f"{scene['slug']} ({int(ww)}x{int(wd)}m) [{status} | P:{len(anchors['portals'])} N:{len(anchors['npcSpots'])} E:{len(anchors['enemySpawns'])}]"
        draw.text((ox + 6, oy + ch + 5), lbl[:54], fill=(234, 230, 206) if not rep["errors"] else (255, 110, 110))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    print(f"[OK] Saved 11-map layout & BFS proof sheet: {out_path} ({sheet.size[0]}x{sheet.size[1]})")


def verify_portal_graph(all_anchors: Dict[str, Any]) -> None:
    by_zone = {a["zoneId"]: a for a in all_anchors.values()}
    adj: Dict[str, set[str]] = {zid: set() for zid in by_zone}
    for zid, a in by_zone.items():
        for p in a["portals"]:
            tgt = p["targetZoneId"]
            if tgt not in by_zone:
                raise RuntimeError(f"Portal {p['id']} in {zid} targets unknown zone {tgt}!")
            adj[zid].add(tgt)
    # Bidirectional check
    for u, nbrs in adj.items():
        for v in nbrs:
            if u not in adj[v]:
                raise RuntimeError(f"Asymmetric portal edge: {u} -> {v} has no return portal!")
    # Full graph connectivity BFS from zone_starter_courtyard
    seen = {"zone_starter_courtyard"}
    q = deque(["zone_starter_courtyard"])
    while q:
        cur = q.popleft()
        for nxt in adj[cur]:
            if nxt not in seen:
                seen.add(nxt)
                q.append(nxt)
    if len(seen) != 11:
        missing = set(by_zone.keys()) - seen
        raise RuntimeError(f"Portal graph disconnected! Unreachable zones: {missing}")
    print(f"[OK] Verified 11-zone portal graph: 100% bidirectional & all 11/11 zones reachable from zone_starter_courtyard.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Compile and verify all 11 WS3D multi-tier maps.")
    parser.add_argument("--proof-dir", type=str, default=str(REPO_ROOT / "tmp_proofs"))
    args = parser.parse_args()

    kit_manifest = json.loads(KIT_MANIFEST_PATH.read_text(encoding="utf-8"))
    kit_models = kit_manifest["models"]
    all_anchors: Dict[str, Any] = json.loads(ANCHORS_PATH.read_text(encoding="utf-8"))
    if len(all_anchors) != 11:
        raise RuntimeError(f"Expected 11 zones in {ANCHORS_PATH}, got {len(all_anchors)}")

    verify_portal_graph(all_anchors)

    scenes_and_reports: List[Tuple[Dict[str, Any], Dict[str, Any], Dict[str, Any]]] = []
    total_errors = 0
    for slug, anchors in all_anchors.items():
        scene_path = MAPS_SRC_ROOT / slug / "scene3d.json"
        scene = json.loads(scene_path.read_text(encoding="utf-8"))
        bundle, rep = compile_single_zone(scene, anchors, kit_models)
        scenes_and_reports.append((scene, anchors, rep))
        if rep["errors"]:
            total_errors += len(rep["errors"])
            print(f"[FAIL] {slug}: {len(rep['errors'])} error(s):")
            for e in rep["errors"]:
                print(f"   - {e}")
        else:
            out_bundle = BUNDLES_OUT_ROOT / f"{slug}.bundle.json"
            out_bundle.write_text(json.dumps(bundle, indent=2) + "\n", encoding="utf-8")
            print(
                f"[BUNDLE] {slug:26s} {rep['zoneWidth']:4d}x{rep['zoneHeight']:4d}px "
                f"obs={rep['obstacleCount']:3d} bfs_cells={rep['reachableCells']:5d} "
                f"P={len(anchors['portals'])} R={len(anchors['relayStations'])} "
                f"NPC={len(anchors['npcSpots']):2d} E={len(anchors['enemySpawns'])} RN={len(anchors['resourceNodes'])} -> PASS"
            )

    render_11_map_proof_sheet(scenes_and_reports, Path(args.proof_dir) / "all_11_maps_layout_proof.png")
    if total_errors > 0:
        raise SystemExit(f"Compilation failed with {total_errors} walkability/clearance error(s)!")
    print("[OK] Compiled & BFS-verified ALL 11 clean-slate map bundles with ZERO errors!")


if __name__ == "__main__":
    main()
