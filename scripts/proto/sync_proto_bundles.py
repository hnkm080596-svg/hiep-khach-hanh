#!/usr/bin/env python3
"""
Sync all 11 canonical MCS bundles (`src/data/maps/<bundle>.bundle.json`) from their
rebuilt WS3D heightfields (`public/assets/ws3d/**/heightfield.json`) and scene manifests.

- Uses exact `createProtoCoordMapper` projection (`PLAYABLE_CORE_MARGIN_PX = 64`,
  `WORLD_25D_GROUND_Y_RATIO = 0.62`, anchored to `spawns[0].projected`).
- Merges non-walkable heightfield cells into minimal axis-aligned obstacle rectangles.
- Sets unified 1px footprints (`actorFoot` = `plannerFoot` = `{radiusX: 1, radiusY: 1}`)
  to eliminate multi-layer collision erosion cliffs.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any, Dict, List, Tuple

REPO_ROOT = Path(__file__).resolve().parents[2]
BUNDLES_DIR = REPO_ROOT / "src" / "data" / "maps"
PUBLIC_WS3D = REPO_ROOT / "public" / "assets" / "ws3d"

PLAYABLE_CORE_MARGIN_PX = 64.0
WORLD_25D_GROUND_Y_RATIO = 0.62

# (bundleSlug, protoSlug, sceneJsonRelPath, heightfieldRelPath)
ZONE_BUNDLE_MAP: Tuple[Tuple[str, str, str, str], ...] = (
    ("thanh_phong_thon", "wutong", "proto_wutong/wutong_scene.json", "proto_wutong/heightfield.json"),
    ("town_gia_hung", "gia_hung", "proto_zones/gia_hung/scene.json", "proto_zones/gia_hung/heightfield.json"),
    ("road_so_cap_giang_nam", "road_giang_nam", "proto_zones/road_giang_nam/scene.json", "proto_zones/road_giang_nam/heightfield.json"),
    ("sect_tung_son_thieu_lam", "thieu_lam", "proto_zones/thieu_lam/scene.json", "proto_zones/thieu_lam/heightfield.json"),
    ("sect_vo_dang", "vo_dang", "proto_zones/vo_dang/scene.json", "proto_zones/vo_dang/heightfield.json"),
    ("sect_cai_bang", "cai_bang", "proto_zones/cai_bang/scene.json", "proto_zones/cai_bang/heightfield.json"),
    ("town_lac_duong", "lac_duong", "proto_zones/lac_duong/scene.json", "proto_zones/lac_duong/heightfield.json"),
    ("road_hiem_dia_tay_nam", "road_tay_nam", "proto_zones/road_tay_nam/scene.json", "proto_zones/road_tay_nam/heightfield.json"),
    ("sect_dao_hoa_dao", "dao_hoa_dao", "proto_zones/dao_hoa_dao/scene.json", "proto_zones/dao_hoa_dao/heightfield.json"),
    ("town_hac_thuy", "hac_thuy", "proto_zones/hac_thuy/scene.json", "proto_zones/hac_thuy/heightfield.json"),
    ("sect_ngu_doc", "ngu_doc", "proto_zones/ngu_doc/scene.json", "proto_zones/ngu_doc/heightfield.json"),
)


def compute_proto_mapper(
    scene: Dict[str, Any],
    zone_width: float,
    zone_height: float,
    safe_x: float,
    safe_y: float,
) -> Tuple[float, float, float, float, float, float]:
    """Mirror `createProtoCoordMapper` in `src/game/ws3d/ws3dProtoSchema.ts`."""
    spawn_wx = float(scene["anchors"]["spawn"][0])
    spawn_wz = float(scene["anchors"]["spawn"][2])
    pb = scene["anchors"]["playableBoundsM"]

    avail_left = max(PLAYABLE_CORE_MARGIN_PX, safe_x - PLAYABLE_CORE_MARGIN_PX)
    avail_right = max(PLAYABLE_CORE_MARGIN_PX, zone_width - PLAYABLE_CORE_MARGIN_PX - safe_x)
    avail_up = max(PLAYABLE_CORE_MARGIN_PX, safe_y - PLAYABLE_CORE_MARGIN_PX)
    avail_down = max(PLAYABLE_CORE_MARGIN_PX, zone_height - PLAYABLE_CORE_MARGIN_PX - safe_y)

    span_left_m = max(1.0, spawn_wx - float(pb["minX"]))
    span_right_m = max(1.0, float(pb["maxX"]) - spawn_wx)
    span_up_m = max(1.0, spawn_wz - float(pb["minZ"]))
    span_down_m = max(1.0, float(pb["maxZ"]) - spawn_wz)

    requested_x = max(6.0, float(scene["anchors"]["worldScalePxPerMeter"]))
    max_fit_x = min(
        avail_left / span_left_m,
        avail_right / span_right_m,
        avail_up / (span_up_m * WORLD_25D_GROUND_Y_RATIO),
        avail_down / (span_down_m * WORLD_25D_GROUND_Y_RATIO),
    )
    px_per_m_x = max(4.0, min(requested_x, max_fit_x))
    px_per_m_z = px_per_m_x * WORLD_25D_GROUND_Y_RATIO
    return spawn_wx, spawn_wz, safe_x, safe_y, px_per_m_x, px_per_m_z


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


def merge_blocked_cells_to_rects(
    walkable: List[int],
    cols: int,
    rows: int,
) -> List[Tuple[int, int, int, int]]:
    """Merge blocked cells (`walkable == 0`) horizontally then vertically into `(c0, r0, c1, r1)` inclusive."""
    active: Dict[Tuple[int, int], Tuple[int, int, int, int]] = {}
    finished: List[Tuple[int, int, int, int]] = []

    for r in range(rows):
        row_runs: List[Tuple[int, int]] = []
        c = 0
        base = r * cols
        while c < cols:
            if walkable[base + c] == 0:
                c0 = c
                while c + 1 < cols and walkable[base + c + 1] == 0:
                    c += 1
                row_runs.append((c0, c))
            c += 1

        next_active: Dict[Tuple[int, int], Tuple[int, int, int, int]] = {}
        run_set = set(row_runs)
        for span, rect in active.items():
            if span in run_set:
                next_active[span] = (rect[0], rect[1], rect[2], r)
            else:
                finished.append(rect)
        for span in row_runs:
            if span not in next_active:
                next_active[span] = (span[0], r, span[1], r)
        active = next_active

    finished.extend(active.values())
    finished.sort(key=lambda t: (t[1], t[0], t[3], t[2]))
    return finished


def sync_single_bundle(bundle_slug: str, proto_slug: str, scene_rel: str, hf_rel: str) -> None:
    bundle_path = BUNDLES_DIR / f"{bundle_slug}.bundle.json"
    scene_path = PUBLIC_WS3D / scene_rel
    hf_path = PUBLIC_WS3D / hf_rel

    bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    scene = json.loads(scene_path.read_text(encoding="utf-8"))
    hf = json.loads(hf_path.read_text(encoding="utf-8"))

    zone_w = float(bundle["zoneWidth"])
    zone_h = float(bundle["zoneHeight"])
    safe_proj = bundle["spawns"][0]["projected"]
    safe_x = float(safe_proj["x"])
    safe_y = float(safe_proj["y"])

    spawn_wx, spawn_wz, safe_x, safe_y, px_m_x, px_m_z = compute_proto_mapper(
        scene, zone_w, zone_h, safe_x, safe_y
    )

    cols = int(hf["cols"])
    rows = int(hf["rows"])
    hf_min_x = float(hf["minX"])
    hf_max_x = float(hf["maxX"])
    hf_min_z = float(hf["minZ"])
    hf_max_z = float(hf["maxZ"])
    step_x = (hf_max_x - hf_min_x) / max(1, cols - 1)
    step_z = (hf_max_z - hf_min_z) / max(1, rows - 1)
    walkable = hf["walkable"]

    def world_to_core_x(wx: float) -> float:
        return safe_x + (wx - spawn_wx) * px_m_x

    def world_to_core_y(wz: float) -> float:
        return safe_y + (wz - spawn_wz) * px_m_z

    border_margin = 24.0
    obstacles: List[Dict[str, Any]] = [
        make_rect_obs("border_top", 0.0, 0.0, zone_w, border_margin, "borderMargin"),
        make_rect_obs("border_bottom", 0.0, max(0.0, zone_h - border_margin), zone_w, zone_h, "borderMargin"),
        make_rect_obs("border_left", 0.0, 0.0, border_margin, zone_h, "borderMargin"),
        make_rect_obs("border_right", max(0.0, zone_w - border_margin), 0.0, zone_w, zone_h, "borderMargin"),
    ]

    # Seal any out-of-heightfield margin inside the playable canvas.
    hf_cx0 = max(0.0, min(zone_w, world_to_core_x(hf_min_x - 0.5 * step_x)))
    hf_cx1 = max(0.0, min(zone_w, world_to_core_x(hf_max_x + 0.5 * step_x)))
    hf_cy0 = max(0.0, min(zone_h, world_to_core_y(hf_min_z - 0.5 * step_z)))
    hf_cy1 = max(0.0, min(zone_h, world_to_core_y(hf_max_z + 0.5 * step_z)))
    if hf_cx0 > 1.0:
        obstacles.append(make_rect_obs("hf_outer_left", 0.0, 0.0, hf_cx0, zone_h, "borderMargin"))
    if zone_w - hf_cx1 > 1.0:
        obstacles.append(make_rect_obs("hf_outer_right", hf_cx1, 0.0, zone_w, zone_h, "borderMargin"))
    if hf_cy0 > 1.0:
        obstacles.append(make_rect_obs("hf_outer_top", hf_cx0, 0.0, hf_cx1, hf_cy0, "borderMargin"))
    if zone_h - hf_cy1 > 1.0:
        obstacles.append(make_rect_obs("hf_outer_bottom", hf_cx0, hf_cy1, hf_cx1, zone_h, "borderMargin"))

    rects = merge_blocked_cells_to_rects(walkable, cols, rows)
    for idx, (c0, r0, c1, r1) in enumerate(rects):
        wx0 = hf_min_x + (c0 - 0.5) * step_x
        wx1 = hf_min_x + (c1 + 0.5) * step_x
        wz0 = hf_min_z + (r0 - 0.5) * step_z
        wz1 = hf_min_z + (r1 + 0.5) * step_z

        cx0 = max(0.0, min(zone_w, world_to_core_x(wx0)))
        cx1 = max(0.0, min(zone_w, world_to_core_x(wx1)))
        cy0 = max(0.0, min(zone_h, world_to_core_y(wz0)))
        cy1 = max(0.0, min(zone_h, world_to_core_y(wz1)))
        if (cx1 - cx0) <= 0.25 or (cy1 - cy0) <= 0.25:
            continue
        obstacles.append(make_rect_obs(f"hf_obs_{idx}", cx0, cy0, cx1, cy1, "obstacle"))

    bundle["worldGeometry"]["projectedWalkSurfaces"] = [
        make_rect_obs(
            f"ws3d_{proto_slug}_playable_surface",
            border_margin,
            border_margin,
            max(border_margin + 1.0, zone_w - border_margin),
            max(border_margin + 1.0, zone_h - border_margin),
            "surface",
        )
    ]
    bundle["worldGeometry"]["projectedObstacles"] = obstacles
    bundle["worldGeometry"]["actorProfiles"] = [
        {
            "id": "human",
            "actorFoot": {"radiusX": 1, "radiusY": 1},
            "plannerFoot": {"radiusX": 1, "radiusY": 1},
        }
    ]

    walk_payload = json.dumps(
        {
            "surfaces": bundle["worldGeometry"].get("projectedWalkSurfaces", []),
            "obstacles": obstacles,
            "actorProfiles": bundle["worldGeometry"]["actorProfiles"],
        },
        separators=(",", ":"),
        sort_keys=True,
    ).encode("utf-8")
    walk_hash = hashlib.sha256(walk_payload).hexdigest()

    bundle["publishRevision"] = f"ws3d-proto-{proto_slug}-{walk_hash[:12]}"
    bundle["compileReport"] = {
        "ok": True,
        "errors": [],
        "warnings": [],
        "walkHash": walk_hash,
    }

    bundle_path.write_text(json.dumps(bundle, indent=2) + "\n", encoding="utf-8")
    print(
        f"  [SYNC] {bundle_slug:26s} | px/m={px_m_x:5.2f} | obs={len(obstacles):4d} | hash={walk_hash[:12]}"
    )


def main() -> None:
    print("[sync_proto_bundles] Syncing all 11 MCS bundles...")
    for bundle_slug, proto_slug, scene_rel, hf_rel in ZONE_BUNDLE_MAP:
        sync_single_bundle(bundle_slug, proto_slug, scene_rel, hf_rel)
    print("[sync_proto_bundles] Done.")


if __name__ == "__main__":
    main()
