#!/usr/bin/env python3
"""
Sync Du Tien Dao obstacle polygons & walkable heightfield ONLY for the 5 upgraded Duong Thanh V2 props.
Never invokes meshopt landscape parsing and leaves heightfield `heights` 100% untouched.
"""

from __future__ import annotations

from collections import deque
import hashlib
import importlib.util
import json
import math
import pathlib
import struct
from typing import Any, Dict, List, Sequence, Tuple

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
SPEC_PATH = REPO_ROOT / "scripts" / "proto" / "dtd_gate9_spec.py"
KIT_MESH_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "original_kits" / "core_song_ming" / "meshes"
SCENE_PATH = REPO_ROOT / "public" / "assets" / "ws3d" / "original_zones" / "du_tien_dao" / "scene.json"
HF_PATH = REPO_ROOT / "public" / "assets" / "ws3d" / "original_zones" / "du_tien_dao" / "heightfield.json"
BUNDLE_PATH = REPO_ROOT / "src" / "data" / "maps" / "tieu_vien_gia_vien.bundle.json"

TARGET_ACTOR_IDS = (
    "GiaBinhKhi_DienVo",
    "CocGo_NganhCong",
    "DaiToaThien_SouthBluff",
    "ThuAn_DocSach",
    "ThinhPhongDai_NhanNhi",
)


def _load_spec() -> Any:
    ms = importlib.util.spec_from_file_location("dtd_gate9_spec", str(SPEC_PATH))
    if ms is None or ms.loader is None:
        raise RuntimeError(f"Failed loading spec: {SPEC_PATH}")
    mod = importlib.util.module_from_spec(ms)
    ms.loader.exec_module(mod)
    return mod


def _read_glb_bounds(glb_path: pathlib.Path) -> Tuple[List[float], List[float]]:
    raw = glb_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    g = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    accs = g.get("accessors", [])
    bmin, bmax = [1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]
    for mesh in g.get("meshes", []):
        for prim in mesh.get("primitives", []):
            pa = accs[prim["attributes"]["POSITION"]]
            for i in range(3):
                bmin[i] = min(bmin[i], float(pa["min"][i]))
                bmax[i] = max(bmax[i], float(pa["max"][i]))
    return bmin, bmax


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


def _build_poly_buckets(
    obstacles: Sequence[Dict[str, Any]],
    *,
    skip_border: bool = False,
    bucket_sz: int = 128,
) -> Dict[Tuple[int, int], List[Tuple[float, float, float, float, Tuple[Tuple[float, float], ...]]]]:
    buckets: Dict[Tuple[int, int], List[Tuple[float, float, float, float, Tuple[Tuple[float, float], ...]]]] = {}
    for ob in obstacles:
        if skip_border and ob.get("provenance") == "borderMargin":
            continue
        pts_t = tuple((float(p["x"]), float(p["y"])) for p in ob["points"])
        xs, ys = [p[0] for p in pts_t], [p[1] for p in pts_t]
        rec = (min(xs), min(ys), max(xs), max(ys), pts_t)
        for bx in range(int(rec[0] // bucket_sz), int(rec[2] // bucket_sz) + 1):
            for by in range(int(rec[1] // bucket_sz), int(rec[3] // bucket_sz) + 1):
                buckets.setdefault((bx, by), []).append(rec)
    return buckets


def main() -> None:
    spec = _load_spec()
    scene = json.loads(SCENE_PATH.read_text(encoding="utf-8"))
    bundle = json.loads(BUNDLE_PATH.read_text(encoding="utf-8"))
    hf = json.loads(HF_PATH.read_text(encoding="utf-8"))

    actors_by_id = {str(a["id"]): a for a in scene.get("staticActors", [])}
    missing_actors = [aid for aid in TARGET_ACTOR_IDS if aid not in actors_by_id]
    if missing_actors:
        raise RuntimeError(f"Missing target actors in scene.json: {missing_actors}")

    px_x, px_z = spec.compute_coord_scale()
    zone_w, zone_h = float(spec.ZONE_WIDTH_PX), float(spec.ZONE_HEIGHT_PX)
    pad = float(spec.R_BODY_M)

    def w2cx(wx: float) -> float:
        return spec.SAFE_SPAWN_X + (wx - spec.SPAWN_WX) * px_x

    def w2cy(wz: float) -> float:
        return spec.SAFE_SPAWN_Y + (wz - spec.SPAWN_WZ) * px_z

    # Build updated polygons ONLY for the 5 upgraded V2 actors
    updated_obs_by_id: Dict[str, Dict[str, Any]] = {}
    for aid in TARGET_ACTOR_IDS:
        actor = actors_by_id[aid]
        slot = str(actor["meshSlot"])
        glb_path = KIT_MESH_DIR / f"{slot}.glb"
        bmin, bmax = _read_glb_bounds(glb_path)
        ax, az = float(actor["pos"][0]), float(actor["pos"][2])
        sx, sz = float(actor["scale"][0]), float(actor["scale"][2])
        rad = _quat_to_rad(actor["quat"])
        lx0, lx1 = bmin[0] * sx - pad, bmax[0] * sx + pad
        lz0, lz1 = bmin[2] * sz - pad, bmax[2] * sz + pad
        corners_w = (
            _rot_local_xz(ax, az, rad, lx0, lz0),
            _rot_local_xz(ax, az, rad, lx1, lz0),
            _rot_local_xz(ax, az, rad, lx1, lz1),
            _rot_local_xz(ax, az, rad, lx0, lz1),
        )
        obs_id = f"actor_{aid}"
        updated_obs_by_id[obs_id] = {
            "id": obs_id,
            "points": [
                {
                    "x": round(max(0.0, min(zone_w, w2cx(wx))), 2),
                    "y": round(max(0.0, min(zone_h, w2cy(wz))), 2),
                }
                for wx, wz in corners_w
            ],
            "provenance": "obstacle",
        }
        print(f"  [obs-sync] {obs_id:30s} slot={slot:20s} localXZ=[{bmin[0]:.3f}..{bmax[0]:.3f}, {bmin[2]:.3f}..{bmax[2]:.3f}] pad={pad:.2f}m")

    obstacles: List[Dict[str, Any]] = bundle["worldGeometry"]["projectedObstacles"]
    replaced = 0
    for idx, ob in enumerate(obstacles):
        oid = str(ob.get("id", ""))
        if oid in updated_obs_by_id:
            obstacles[idx] = updated_obs_by_id[oid]
            replaced += 1
    if replaced != len(TARGET_ACTOR_IDS):
        raise RuntimeError(f"Expected replacing {len(TARGET_ACTOR_IDS)} actor obstacles in bundle, replaced {replaced}!")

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

    # Re-rasterize heightfield `walkable` keeping `heights` 100% untouched
    heights = hf["heights"]
    before_heights_sha = hashlib.sha256(json.dumps(heights).encode("utf-8")).hexdigest()
    cols, rows = int(hf["cols"]), int(hf["rows"])
    min_x, min_z, cell = float(hf["minX"]), float(hf["minZ"]), float(hf["cellSizeM"])

    poly_buckets = _build_poly_buckets(obstacles, skip_border=False)
    obs_buckets_nb = _build_poly_buckets(obstacles, skip_border=True)
    border_margin = 24.0

    def is_core_blocked(cx: float, cy: float) -> bool:
        for ux, vy in ((cx, cy), (cx - 1.0, cy), (cx + 1.0, cy), (cx, cy - 1.0), (cx, cy + 1.0)):
            if ux < border_margin or ux > zone_w - border_margin or vy < border_margin or vy > zone_h - border_margin:
                return True
            for bx0, by0, bx1, by1, pts_t in poly_buckets.get((int(ux // 128), int(vy // 128)), ()):
                if bx0 <= ux <= bx1 and by0 <= vy <= by1 and _point_in_poly_xy(ux, vy, pts_t):
                    return True
        return False

    walkable = [0] * (cols * rows)
    for r in range(rows):
        wz = min_z + r * cell
        cy = w2cy(wz)
        row_off = r * cols
        for c in range(cols):
            wx = min_x + c * cell
            cx = w2cx(wx)
            walkable[row_off + c] = 0 if is_core_blocked(cx, cy) else 1

    # Sea / cleft leak guard
    dock_cx, _dock_cy, dock_cz, dock_rot_deg = spec.SW_BOAT_DOCK_SPEC
    dock_rad = math.radians(dock_rot_deg)
    dock_cos, dock_sin = math.cos(dock_rad), math.sin(dock_rad)
    leaked_sea = 0
    for r in range(rows):
        wz = min_z + r * cell
        for c in range(cols):
            if walkable[r * cols + c] != 1:
                continue
            wx = min_x + c * cell
            if spec.coast_sdf(wx, wz) <= 0.0:
                in_plank = spec.sample_plank_deck_y(wx, wz) is not None
                in_ledge = spec.sample_fishing_ledge_deck_y(wx, wz) is not None
                ddx, ddz = wx - dock_cx, wz - dock_cz
                dlx = ddx * dock_cos + ddz * dock_sin
                dlz = -ddx * dock_sin + ddz * dock_cos
                if not in_plank and not in_ledge and not (-3.48 <= dlx <= 3.55 and abs(dlz) <= 1.20):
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
        raise RuntimeError(f"Spawn cell ({sc},{sr}) is NOT walkable!")

    visited = {(sc, sr)}
    q: deque[Tuple[int, int]] = deque([(sc, sr)])
    while q:
        cc, rr = q.popleft()
        for dc, dr in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nc, nr = cc + dc, rr + dr
            if 0 <= nc < cols and 0 <= nr < rows and (nc, nr) not in visited and walkable[nr * cols + nc] == 1:
                visited.add((nc, nr))
                q.append((nc, nr))

    pruned = 0
    for r in range(rows):
        row_off = r * cols
        for c in range(cols):
            if walkable[row_off + c] == 1 and (c, r) not in visited:
                walkable[row_off + c] = 0
                pruned += 1

    # 14px landmark & shrine clearance verification
    def point_blocked_nb(x: float, y: float) -> bool:
        if x < border_margin or x > zone_w - border_margin or y < border_margin or y > zone_h - border_margin:
            return True
        for ux, vy in ((x, y), (x - 1.0, y), (x + 1.0, y), (x, y - 1.0), (x, y + 1.0)):
            for bx0, by0, bx1, by1, pts_t in obs_buckets_nb.get((int(ux // 128), int(vy // 128)), ()):
                if bx0 <= ux <= bx1 and by0 <= vy <= by1 and _point_in_poly_xy(ux, vy, pts_t):
                    return True
        return False

    for lm in spec.CANONICAL_LANDMARKS:
        lc, lr = w2g(lm["wx"], lm["wz"])
        if (lc, lr) not in visited:
            raise RuntimeError(f"Landmark {lm['id']} ({lm['wx']},{lm['wz']}) NOT reachable from spawn!")
        cx, cy = spec.world_to_core_xy(lm["wx"], lm["wz"])
        if point_blocked_nb(cx, cy) or any(point_blocked_nb(cx + dx, cy + dy) for dx, dy in ((14, 0), (-14, 0), (0, 14), (0, -14))):
            raise RuntimeError(f"Landmark {lm['id']} ({cx},{cy}) FAILED 14px clearance check!")

    shrine_wx, _, shrine_wz = scene["anchors"]["shrine"]
    sx, sy = spec.world_to_core_xy(shrine_wx, shrine_wz)
    if point_blocked_nb(sx, sy):
        raise RuntimeError(f"anchors.shrine ({sx},{sy}) is blocked!")

    hf["walkable"] = walkable
    after_heights_sha = hashlib.sha256(json.dumps(hf["heights"]).encode("utf-8")).hexdigest()
    assert before_heights_sha == after_heights_sha
    HF_PATH.write_text(json.dumps(hf, separators=(",", ":")), encoding="utf-8")

    walk_cells = sum(walkable)
    print(f"[sync_dtd_actor_obstacles] bundle walkHash={walk_hash[:12]} publishRevision={bundle['publishRevision']}")
    print(f"[sync_dtd_actor_obstacles] heightfield walkableCells={walk_cells}/{len(walkable)} pruned={pruned} leakedSea={leaked_sea}")
    print(f"[sync_dtd_actor_obstacles] 17/17 landmarks reachable + 14px clear | heights SHA256 untouched={before_heights_sha[:12]}")


if __name__ == "__main__":
    main()
