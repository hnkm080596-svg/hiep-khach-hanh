#!/usr/bin/env python3
"""
Stage and extract Du Tien Dao (Zone #12 / tieu_vien_gia_vien) from the read-only UE4.26 PAK.
By default (--publish OFF), all artifacts are written strictly into the scratch staging workspace
so zero unapproved bytes touch public/assets/ws3d/** before visual gate approval.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import shutil
import struct
import sys
from collections import deque
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import extract_wutong_lv25 as base
import extract_ws_zones as ez

DEFAULT_STAGE_DIR = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\scratch\du_tien_dao_stage"
)
PUBLIC_POOL_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "proto_wutong"
PUBLIC_ZONES_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "proto_zones"

DTD_ZONE_CFG: Dict[str, str] = {
    "zoneId": "tieu_vien_gia_vien",
    "slug": "du_tien_dao",
    "pMap": "DongHaiXianZong/YouXianDao/LV_YXD_P",
    "sMap": "DongHaiXianZong/YouXianDao/LV_YouXianCun_S",
    "biome": "jiangnan",
}

DTD_MANIFEST_SPEC: Dict[str, Any] = {
    "portals": [
        {
            "targetZoneId": "town_gia_hung",
            "label": "Ben Thuyen Gia Hung",
            "arrowDirection": "south",
        }
    ],
    "npcs": [],
    "gatherNodes": [],
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(65536)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def collect_pool_tex_hashes(tex_dir: Path) -> Dict[str, str]:
    if not tex_dir.exists():
        return {}
    return {p.name: sha256_file(p) for p in sorted(tex_dir.glob("*.png"))}


def read_glb_texture_refs(glb_path: Path) -> List[str]:
    if not glb_path.exists():
        return []
    raw = glb_path.read_bytes()
    if len(raw) < 20 or raw[:4] != b"glTF":
        return []
    jlen = struct.unpack_from("<I", raw, 12)[0]
    g = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    out: List[str] = []
    for im in g.get("images", []):
        uri = im.get("uri", "")
        if uri:
            out.append(Path(uri).name)
    return out


def compute_main_connected_walkable(walkable: np.ndarray, seed_rc: Tuple[int, int]) -> np.ndarray:
    rows, cols = walkable.shape
    sr, sc = seed_rc
    if not (0 <= sr < rows and 0 <= sc < cols) or not walkable[sr, sc]:
        ys, xs = np.nonzero(walkable)
        if len(ys) == 0:
            return walkable.copy()
        d2 = (ys - sr) ** 2 + (xs - sc) ** 2
        idx = int(np.argmin(d2))
        sr, sc = int(ys[idx]), int(xs[idx])

    visited = np.zeros_like(walkable, dtype=bool)
    q: deque[Tuple[int, int]] = deque([(sr, sc)])
    visited[sr, sc] = True
    while q:
        r, c = q.popleft()
        for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            nr, nc = r + dr, c + dc
            if 0 <= nr < rows and 0 <= nc < cols and walkable[nr, nc] and not visited[nr, nc]:
                visited[nr, nc] = True
                q.append((nr, nc))
    return visited


def find_actor_centroid(
    static_actors: Sequence[Dict[str, Any]],
    substrs: Sequence[str],
    fallback: Tuple[float, float],
) -> Tuple[float, float]:
    pts: List[Tuple[float, float]] = []
    lows = [s.lower() for s in substrs]
    for a in static_actors:
        ms = str(a.get("mesh", "")).lower()
        if any(sub in ms for sub in lows):
            pos = a.get("pos", [0.0, 0.0, 0.0])
            pts.append((float(pos[0]), float(pos[2])))
    if not pts:
        return fallback
    return (float(np.mean([p[0] for p in pts])), float(np.mean([p[1] for p in pts])))


def find_nearest_actor_xy(
    static_actors: Sequence[Dict[str, Any]],
    substrs: Sequence[str],
    ref_xy: Tuple[float, float],
    max_dist_m: Optional[float] = None,
) -> Optional[Tuple[float, float]]:
    lows = [s.lower() for s in substrs]
    best_pt: Optional[Tuple[float, float]] = None
    best_d = float("inf")
    for a in static_actors:
        ms = str(a.get("meshSlot") or a.get("mesh") or "").lower()
        if any(sub in ms for sub in lows):
            pos = a.get("pos", [0.0, 0.0, 0.0])
            px, pz = float(pos[0]), float(pos[2])
            d = math.hypot(px - ref_xy[0], pz - ref_xy[1])
            if max_dist_m is not None and d > max_dist_m:
                continue
            if d < best_d:
                best_d = d
                best_pt = (px, pz)
    return best_pt


def build_walkable_anchors(zone_dir: Path) -> Dict[str, Any]:
    hf = json.loads((zone_dir / "heightfield.json").read_text(encoding="utf-8"))
    sc = json.loads((zone_dir / "scene.json").read_text(encoding="utf-8"))

    cols = int(hf["cols"])
    rows = int(hf["rows"])
    cell_m = float(hf["cellSizeM"])
    min_x = float(hf["minX"])
    min_z = float(hf["minZ"])
    heights = np.array(hf["heights"], dtype=np.float32).reshape(rows, cols)
    walk_raw = np.array(hf["walkable"], dtype=np.uint8).reshape(rows, cols) > 0

    water_planes = sc.get("waterPlanes", [])
    water_y = float(water_planes[0]["center"][1]) if water_planes else -2.78

    spawn = sc["anchors"]["spawn"]
    sp_c = max(0, min(cols - 1, int(round((float(spawn[0]) - min_x) / cell_m))))
    sp_r = max(0, min(rows - 1, int(round((float(spawn[2]) - min_z) / cell_m))))

    # Restrict to the main connected dry island component above water level.
    dry_walk = walk_raw & (heights > (water_y + 0.12))
    main_comp = compute_main_connected_walkable(dry_walk, (sp_r, sp_c))

    pad_w = np.pad(main_comp, 1, mode="constant", constant_values=False)
    clear_mask = (
        main_comp
        & pad_w[:-2, :-2]
        & pad_w[:-2, 1:-1]
        & pad_w[:-2, 2:]
        & pad_w[1:-1, :-2]
        & pad_w[1:-1, 2:]
        & pad_w[2:, :-2]
        & pad_w[2:, 1:-1]
        & pad_w[2:, 2:]
    )
    if not np.any(clear_mask):
        clear_mask = main_comp

    c_rs, c_cs = np.nonzero(clear_mask)
    c_xs = min_x + c_cs * cell_m
    c_zs = min_z + c_rs * cell_m

    static_actors = sc.get("staticActors", [])
    sx, sz = float(spawn[0]), float(spawn[2])

    fangzi_xy = find_nearest_actor_xy(static_actors, ["fangzi"], (sx, sz)) or (sx + 6.0, sz + 2.0)
    shibei_xy = find_nearest_actor_xy(static_actors, ["shibei"], (sx, sz)) or (sx - 8.0, sz + 8.0)
    muqiao_xy = (
        find_nearest_actor_xy(static_actors, ["muban005", "muban006", "muban007", "muban011", "muqiao"], (sx, sz), max_dist_m=55.0)
        or (sx - 18.0, sz + 24.0)
    )
    muzhuang_xy = find_nearest_actor_xy(static_actors, ["muzhuang"], (sx, sz)) or (sx + 4.0, sz + 10.0)
    zhuozi_xy = find_nearest_actor_xy(static_actors, ["zhuozi"], (sx, sz)) or (fangzi_xy[0] - 4.0, fangzi_xy[1] - 4.0)
    jiutan_xy = find_nearest_actor_xy(static_actors, ["jiutanzi", "taoguan"], (sx, sz)) or (fangzi_xy[0] - 3.0, fangzi_xy[1] - 6.0)
    muchai_xy = find_nearest_actor_xy(static_actors, ["muchai"], (sx, sz)) or (fangzi_xy[0] + 10.0, fangzi_xy[1] - 5.0)
    gongzhuo_xy = find_nearest_actor_xy(static_actors, ["gongzhuo", "dashuigang"], (sx, sz)) or (fangzi_xy[0] + 2.0, fangzi_xy[1] - 12.0)

    # Coastal shoreline target: clear walkable point nearest lower heights (beach edge near pier/water).
    low_shore_mask = clear_mask & (heights < (water_y + 1.6))
    if np.any(low_shore_mask):
        l_rs, l_cs = np.nonzero(low_shore_mask)
        l_xs = min_x + l_cs * cell_m
        l_zs = min_z + l_rs * cell_m
        best_sh = int(np.argmin((l_xs - muqiao_xy[0]) ** 2 + (l_zs - muqiao_xy[1]) ** 2))
        shore_xy = (float(l_xs[best_sh]), float(l_zs[best_sh]))
    else:
        shore_xy = (muqiao_xy[0] + 3.0, muqiao_xy[1] + 4.0)

    specs = [
        ("spawn_home", 1, "core", "San Nha Du Tien Dao", (sx, sz), 0.0),
        ("boat_dock", 1, "core", "Ben Thuyen Ra Giang Ho", muqiao_xy, 4.0),
        ("drill_nganh_cong", 1, "duong_thanh", "Luyen Nganh Cong (Coc Go)", muzhuang_xy, 3.8),
        ("drill_noi_cong_rest", 1, "duong_thanh", "Dieu Tuc Noi Cong (Bia Da)", shibei_xy, 3.8),
        ("art_cau_ca", 1, "luc_nghe", "Cau Ca Ben Da", shore_xy, 3.8),
        ("art_trong_duoc", 3, "luc_nghe", "Vuon Trong Duoc Thao", (fangzi_xy[0] + 8.0, fangzi_xy[1] - 4.0), 3.8),
        ("drill_doc_sach", 3, "duong_thanh", "Ban Doc Bi Tich", zhuozi_xy, 3.6),
        ("art_cam_ky_tra", 3, "luc_nghe", "Dinh Tra Cam Ky", (fangzi_xy[0] - 9.0, fangzi_xy[1] + 5.0), 3.8),
        ("drill_khinh_cong", 6, "duong_thanh", "Duong Chay Khinh Cong", (sx + 10.0, sz + 14.0), 3.8),
        ("art_nuoi_tam", 6, "luc_nghe", "Goc Dau Nuoi Tam", (fangzi_xy[0] + 12.0, fangzi_xy[1] + 7.0), 3.8),
        ("art_y_doc_luyen_dan", 9, "luc_nghe", "Lo Luyen Dan & Y Thuat", gongzhuo_xy, 3.8),
        ("art_tuu_nghe", 9, "luc_nghe", "Ham Ruou Du Tien", jiutan_xy, 3.6),
        ("drill_nhan_nhi_cong", 12, "duong_thanh", "Goc Ngo Dao Nhan Nhi", (shibei_xy[0] - 6.0, shibei_xy[1] - 6.0), 3.8),
        ("art_cong_tuong", 12, "luc_nghe", "Xuong Cong Tuong & Che Tac", muchai_xy, 3.8),
    ]

    placed_pts: List[Tuple[float, float]] = []
    anchors_out: List[Dict[str, Any]] = []
    for aid, clv, cat, label, target_xy, min_sep in specs:
        tx, tz = target_xy
        d2 = (c_xs - tx) ** 2 + (c_zs - tz) ** 2
        order = np.argsort(d2)
        picked_idx: Optional[int] = None
        for sep_try in (min_sep, 3.2, 2.8, 0.0):
            for idx in order:
                cx_v, cz_v = float(c_xs[idx]), float(c_zs[idx])
                if all(math.hypot(cx_v - ox, cz_v - oz) >= sep_try for ox, oz in placed_pts):
                    picked_idx = int(idx)
                    break
            if picked_idx is not None:
                break
        assert picked_idx is not None, f"Unable to snap anchor {aid}"
        rr, cc = int(c_rs[picked_idx]), int(c_cs[picked_idx])
        wx = round(float(min_x + cc * cell_m), 3)
        wz = round(float(min_z + rr * cell_m), 3)
        wy = round(float(heights[rr, cc]), 3)
        assert walk_raw[rr, cc] and main_comp[rr, cc], f"Anchor {aid} landed on non-walkable cell ({rr},{cc})"
        placed_pts.append((wx, wz))
        anchors_out.append(
            {
                "id": aid,
                "clusterLevel": clv,
                "category": cat,
                "label": label,
                "pos": [wx, wy, wz],
                "gridCell": [cc, rr],
                "walkable": 1,
                "snapDistM": round(math.hypot(wx - tx, wz - tz), 2),
            }
        )

    return {
        "schemaVersion": "1.0.0-du-tien-dao-anchors",
        "zoneId": DTD_ZONE_CFG["zoneId"],
        "slug": DTD_ZONE_CFG["slug"],
        "grid": f"{cols}x{rows}@{cell_m}m",
        "totalWalkCells": int(walk_raw.sum()),
        "mainIslandWalkCells": int(main_comp.sum()),
        "walkablePct": round(100.0 * float(walk_raw.sum()) / float(cols * rows), 2),
        "waterY": round(water_y, 3),
        "anchors": anchors_out,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Stage & extract Du Tien Dao from read-only WS PAK.")
    parser.add_argument("--stage-dir", type=str, default=str(DEFAULT_STAGE_DIR))
    parser.add_argument("--publish", action="store_true", help="Publish outputs into public/assets/ws3d (OFF by default).")
    parser.add_argument("--anchors-only", action="store_true", help="Recompute du_tien_dao_anchors.json from already-staged zone data.")
    args = parser.parse_args()

    stage_dir = Path(args.stage_dir).resolve()
    stage_pool = stage_dir / "proto_wutong"
    stage_zones = stage_dir / "zones"
    delta_backup_dir = stage_dir / "du_tien_dao_delta_orig_backup"
    manifest_out = stage_dir / "delta_du_tien_dao_manifest.json"
    anchors_out = stage_dir / "du_tien_dao_anchors.json"

    if args.anchors_only:
        zone_dir = stage_zones / "du_tien_dao"
        assert (zone_dir / "heightfield.json").exists(), f"Missing staged heightfield: {zone_dir}"
        anchors_payload = build_walkable_anchors(zone_dir)
        anchors_out.write_text(json.dumps(anchors_payload, indent=2), encoding="utf-8")
        print(f"[ANCHORS OK] Re-snapped {len(anchors_payload['anchors'])}/14 walkable anchors in {anchors_out}")
        return

    protected_hashes_before = collect_pool_tex_hashes(PUBLIC_POOL_DIR / "textures")
    assert len(protected_hashes_before) == 100, (
        f"Expected 100 protected public textures in {PUBLIC_POOL_DIR / 'textures'}, found {len(protected_hashes_before)}"
    )

    if args.publish:
        raise RuntimeError("--publish is disabled until user explicitly approves the Du Tien Dao visual gate.")

    stage_dir.mkdir(parents=True, exist_ok=True)
    # Stage a fresh copy of public proto_wutong cleanly so delta detection is clean and public/ stays untouched.
    if stage_pool.exists():
        shutil.rmtree(stage_pool)
    shutil.copytree(PUBLIC_POOL_DIR, stage_pool)
    if (stage_zones / "du_tien_dao").exists():
        shutil.rmtree(stage_zones / "du_tien_dao")
    stage_zones.mkdir(parents=True, exist_ok=True)
    if delta_backup_dir.exists():
        shutil.rmtree(delta_backup_dir)
    delta_backup_dir.mkdir(parents=True, exist_ok=True)

    # Redirect both base and extract_ws_zones module globals to staged directories only.
    base.OUT_ROOT = stage_pool
    base.MESHES_DIR = stage_pool / "meshes"
    base.TEXTURES_DIR = stage_pool / "textures"
    ez.SHARED_ROOT = stage_pool
    ez.SHARED_MESHES = stage_pool / "meshes"
    ez.SHARED_TEXTURES = stage_pool / "textures"
    ez.ZONES_ROOT = stage_zones

    pak = base.PakReader(base.PAK_PATH)
    ext = ez.SharedPoolExtractor(pak, delta_backup_dir)
    jh_cat = ez.JhBlueprintCatalog(pak, ext)
    stats = ez.extract_single_zone(DTD_ZONE_CFG, pak, ext, jh_cat, DTD_MANIFEST_SPEC)

    zone_dir = stage_zones / "du_tien_dao"
    scene = json.loads((zone_dir / "scene.json").read_text(encoding="utf-8"))
    hf_size_kb = (zone_dir / "heightfield.json").stat().st_size / 1024.0
    ls_size_mb = (zone_dir / "landscape.glb").stat().st_size / (1024.0 * 1024.0)
    hf_meta = json.loads((zone_dir / "heightfield.json").read_text(encoding="utf-8"))
    walk_pct = 100.0 * float(sum(hf_meta["walkable"])) / float(hf_meta["cols"] * hf_meta["rows"])
    assert walk_pct >= 15.0, f"Walkable cell ratio too low: {walk_pct:.2f}%"
    assert hf_meta["cols"] <= 320 and hf_meta["rows"] <= 320, f"Grid too large: {hf_meta['cols']}x{hf_meta['rows']}"
    assert hf_size_kb < 900.0, f"heightfield.json exceeds 900 KB: {hf_size_kb:.1f} KB"
    assert ls_size_mb <= 5.0, f"landscape.glb exceeds 5 MB: {ls_size_mb:.2f} MB"

    # Discover every texture referenced by Du Tien Dao beyond the 100 protected public textures.
    used_tex_to_meshes: Dict[str, List[str]] = {}
    ls_tex = scene.get("landscape", {}).get("albedoTexture")
    if ls_tex:
        used_tex_to_meshes.setdefault(Path(ls_tex).name, []).append("__landscape__")
    for mslot, mi in scene.get("meshes", {}).items():
        glb_rel = mi.get("glb", "")
        if not glb_rel:
            continue
        for tname in read_glb_texture_refs(stage_pool / glb_rel):
            used_tex_to_meshes.setdefault(tname, []).append(mslot)

    protected_names = set(protected_hashes_before.keys())
    delta_files = sorted(fn for fn in used_tex_to_meshes if fn not in protected_names)
    assert len(delta_files) == 27, f"Expected 27 Du Tien Dao delta textures, got {len(delta_files)}: {delta_files}"

    delta_manifest: Dict[str, Any] = {}
    for fn in delta_files:
        src_tex = stage_pool / "textures" / fn
        assert src_tex.exists(), f"Missing extracted delta texture: {src_tex}"
        shutil.copy2(src_tex, delta_backup_dir / fn)
        im = Image.open(src_tex)
        delta_manifest[fn] = {
            "file": f"textures/{fn}",
            "width": im.width,
            "height": im.height,
            "mode": im.mode,
            "hasAlpha": im.mode in ("RGBA", "LA"),
            "cornerPixel": list(im.getpixel((0, 0))) if isinstance(im.getpixel((0, 0)), tuple) else [im.getpixel((0, 0))],
            "meshes": sorted(set(used_tex_to_meshes[fn])),
        }

    manifest_out.write_text(
        json.dumps({"zoneId": DTD_ZONE_CFG["zoneId"], "slug": "du_tien_dao", "count": len(delta_files), "textures": delta_manifest}, indent=2),
        encoding="utf-8",
    )

    anchors_payload = build_walkable_anchors(zone_dir)
    anchors_out.write_text(json.dumps(anchors_payload, indent=2), encoding="utf-8")

    # Verify zero untouched bytes changed in public/assets/ws3d/proto_wutong/textures.
    protected_hashes_after = collect_pool_tex_hashes(PUBLIC_POOL_DIR / "textures")
    assert protected_hashes_after == protected_hashes_before, "Protected public textures mutated unexpectedly!"

    print(
        f"[EXTRACT OK] du_tien_dao: grid={stats['grid']} | hf={hf_size_kb:.1f}KB | landscape={ls_size_mb:.2f}MB | "
        f"walk={walk_pct:.2f}% | delta={len(delta_files)} | anchors={len(anchors_payload['anchors'])}/14 walkable"
    )


if __name__ == "__main__":
    main()
