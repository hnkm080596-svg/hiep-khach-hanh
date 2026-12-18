"""Deterministic baker for the unified Song-Ming minimap frame and 14 illustrated zone minimaps.

Outputs:
  - public/assets/ui/wuxia-ui/controls/minimap-unified-frame.png (512x440 RGBA, zero magenta fringe)
  - public/assets/ws3d/minimaps/<zoneId>.webp (14 zones, 512px wide x proportional height)

Coordinate alignment strictly mirrors src/game/ws3d/ws3dProtoSchema.ts createProtoCoordMapper
and src/game/ws3d/ws3dGrassCarpet.ts (no CPU Y-flip on splat.png or heightfield.json).
"""

from __future__ import annotations

import json
import math
import os
import struct
import zlib
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_FRAME_SOURCE = (
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872"
    r"\minimap_unified_frame_1797208395483.jpg"
)
FRAME_SOURCE = Path(os.environ.get("MINIMAP_FRAME_SOURCE", DEFAULT_FRAME_SOURCE))
FRAME_OUTPUT = REPO_ROOT / "public/assets/ui/wuxia-ui/controls/minimap-unified-frame.png"
MINIMAP_OUTPUT_DIR = REPO_ROOT / "public/assets/ws3d/minimaps"

WORLD_25D_GROUND_Y_RATIO = 0.62
PLAYABLE_CORE_MARGIN_PX = 64.0

# Canonical 17 zones matching src/game/ws3d/ws3dProtoCatalog.ts and src/data/maps/*.bundle.json
ZONE_SPECS: list[tuple[str, str, str, str]] = [
    ("zone_starter_courtyard", "thanh_phong_thon.bundle.json", "public/assets/ws3d/original_zones/thanh_phong_thon", "village"),
    ("town_gia_hung", "town_gia_hung.bundle.json", "public/assets/ws3d/original_zones/gia_hung", "canal_town"),
    ("town_lac_duong", "town_lac_duong.bundle.json", "public/assets/ws3d/original_zones/town_lac_duong", "imperial_town"),
    ("town_hac_thuy", "town_hac_thuy.bundle.json", "public/assets/ws3d/proto_zones/hac_thuy", "twilight_town"),
    ("road_so_cap_giang_nam", "road_so_cap_giang_nam.bundle.json", "public/assets/ws3d/original_zones/road_so_cap_giang_nam", "road_river"),
    ("foot_thieu_lam", "foot_thieu_lam.bundle.json", "public/assets/ws3d/original_zones/foot_thieu_lam", "mountain_foot"),
    ("sect_tung_son_thieu_lam", "sect_tung_son_thieu_lam.bundle.json", "public/assets/ws3d/original_zones/thieu_lam", "temple_sect"),
    ("foot_vo_dang", "foot_vo_dang.bundle.json", "public/assets/ws3d/original_zones/foot_vo_dang", "mountain_foot"),
    ("sect_vo_dang", "sect_vo_dang.bundle.json", "public/assets/ws3d/original_zones/vo_dang", "taoist_sect"),
    ("tieu_vien_gia_vien", "tieu_vien_gia_vien.bundle.json", "public/assets/ws3d/original_zones/du_tien_dao", "island_sea"),
    ("road_hiem_dia_tay_nam", "road_hiem_dia_tay_nam.bundle.json", "public/assets/ws3d/proto_zones/road_tay_nam", "wilderness"),
    ("sect_cai_bang", "sect_cai_bang.bundle.json", "public/assets/ws3d/proto_zones/cai_bang", "river_sect"),
    ("sect_dao_hoa_dao", "sect_dao_hoa_dao.bundle.json", "public/assets/ws3d/proto_zones/dao_hoa_dao", "blossom_island"),
    ("sect_ngu_doc", "sect_ngu_doc.bundle.json", "public/assets/ws3d/proto_zones/ngu_doc", "poison_marsh"),
    ("vo_luong_son", "vo_luong_son.bundle.json", "public/assets/ws3d/original_zones/vo_luong_son", "jade_mountain"),
    ("dong_phu_vo_luong_son", "dong_phu_vo_luong_son.bundle.json", "public/assets/ws3d/original_zones/dong_phu_vo_luong_son", "jade_cavern"),
    ("dao_hiep_khach", "dao_hiep_khach.bundle.json", "public/assets/ws3d/original_zones/dao_hiep_khach", "island_sea"),
]


def bake_unified_minimap_frame() -> None:
    """Chroma-key, defringe, proportion-tune, and save the unified Song-Ming minimap frame."""
    if not FRAME_SOURCE.exists():
        raise FileNotFoundError(f"Missing approved minimap frame source: {FRAME_SOURCE}")

    src_rgb = np.array(Image.open(FRAME_SOURCE).convert("RGB"), dtype=np.float32)
    # 1. Compute magenta chroma score: magenta has high R and B with very low G.
    r, g, b = src_rgb[:, :, 0], src_rgb[:, :, 1], src_rgb[:, :, 2]
    mag_score = np.minimum(r, b) - g

    # Solid frame vs transparent chroma key.
    # Source JPG has 2-3px antialiased fringe around y=25..27, y=153..155, y=869..871, y=997..999.
    alpha = np.clip((42.0 - mag_score) / 24.0, 0.0, 1.0)
    # Hard-clear pure magenta regions (outer margin & center map window)
    alpha[mag_score > 38.0] = 0.0

    # Color decontamination (despill) for any border pixels with residual magenta spill:
    # Neutralize excess R & B above G on edge pixels so zero pink/purple tint remains.
    spill = np.maximum(0.0, np.minimum(r, b) - g)
    edge_mask = (alpha > 0.0) & (spill > 6.0)
    clean_rgb = src_rgb.copy()
    if np.any(edge_mask):
        # Gold borders have R > G > B; magenta spill raises B toward R and drops G.
        # Pull B down toward warm bronze-gold/charcoal shadow and clamp excess R.
        clean_rgb[:, :, 2] = np.where(
            edge_mask,
            np.minimum(b, np.maximum(0.0, g * 0.88 - spill * 0.35)),
            b,
        )
        clean_rgb[:, :, 0] = np.where(
            edge_mask,
            np.minimum(r, g * 1.18 + 18.0),
            r,
        )
        # Boost slightly darkened fringe pixels that were blended with dark charcoal/gold
        clean_rgb[:, :, 1] = np.where(edge_mask & (alpha < 0.85), np.minimum(255.0, g * 1.06), g)

    rgba_full = np.dstack([
        np.clip(clean_rgb, 0, 255).astype(np.uint8),
        np.clip(alpha * 255.0, 0, 255).astype(np.uint8),
    ])

    # Crop tightly around the solid non-transparent frame
    ys, xs = np.where(rgba_full[:, :, 3] > 24)
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    cropped = rgba_full[y0:y1, x0:x1]
    ch, cw = cropped.shape[:2]

    # Locate inner transparent window bounds by scanning outward from center (mid_x, mid_y)
    mid_x = cw // 2
    mid_y = ch // 2
    inner_col_a = cropped[:, mid_x, 3]
    inner_row_a = cropped[mid_y, :, 3]
    win_top = mid_y
    while win_top > 0 and inner_col_a[win_top - 1] < 128:
        win_top -= 1
    win_bot = mid_y
    while win_bot < ch and inner_col_a[win_bot] < 128:
        win_bot += 1
    win_left = mid_x
    while win_left > 0 and inner_row_a[win_left - 1] < 128:
        win_left -= 1
    win_right = mid_x
    while win_right < cw and inner_row_a[win_right] < 128:
        win_right += 1

    # Proportion-tune cleanly without distorting the 60x61 brass corner ornaments:
    # - Extend flat charcoal interior of top header band by +18px (below ornaments, above gold divider)
    # - Keep straight middle side-rails at 470px so inner map window is ~1.87:1 landscape (optimal across 14 zones: 1.62:1..2.51:1)
    # - Extend flat charcoal interior of bottom utility band by +18px (below gold divider, above ornaments)
    top_upper = cropped[0:86]
    top_pad = cropped[86:104]  # pure smooth charcoal-jade below ornaments
    top_lower = cropped[86:win_top]
    top_band = np.concatenate([top_upper, top_pad, top_lower], axis=0)

    mid_h = win_bot - win_top
    mid_target_h = 470
    mid_start = win_top + max(0, (mid_h - mid_target_h) // 2)
    mid_band = cropped[mid_start : mid_start + mid_target_h].copy()
    # Guarantee crystal-clear alpha=0 across inner map window
    mid_band[:, win_left:win_right, :] = 0

    bot_raw = cropped[win_bot:]
    bot_h = bot_raw.shape[0]
    bot_split = max(24, bot_h - 86)
    bot_upper = bot_raw[0:bot_split]
    bot_pad = bot_raw[max(12, bot_split - 18) : bot_split]
    bot_lower = bot_raw[bot_split:]
    bot_band = np.concatenate([bot_upper, bot_pad, bot_lower], axis=0)

    composed = np.concatenate([top_band, mid_band, bot_band], axis=0)

    # Final safety pass: eliminate any pixel with magenta signature anywhere in alpha > 0
    cr = composed[:, :, 0].astype(np.int16)
    cg = composed[:, :, 1].astype(np.int16)
    cb = composed[:, :, 2].astype(np.int16)
    ca = composed[:, :, 3]
    stray_mag = (ca > 0) & (np.minimum(cr, cb) - cg > 18)
    if np.any(stray_mag):
        composed[stray_mag, 3] = 0

    # Resize cleanly to 512px wide x proportional height (512 x 440)
    out_w = 512
    out_h = round(out_w * composed.shape[0] / composed.shape[1])
    img_out = Image.fromarray(composed, mode="RGBA").resize((out_w, out_h), Image.Resampling.LANCZOS)

    # Post-resize strict zero-magenta assertion
    out_arr = np.array(img_out)
    or_c = out_arr[:, :, 0].astype(np.int16)
    og_c = out_arr[:, :, 1].astype(np.int16)
    ob_c = out_arr[:, :, 2].astype(np.int16)
    oa_c = out_arr[:, :, 3]
    # Zero out semi-transparent specks with alpha < 12
    out_arr[oa_c < 12] = 0
    mag_rem = int(np.sum((out_arr[:, :, 3] > 0) & (or_c > og_c + 22) & (ob_c > og_c + 22)))
    if mag_rem > 0:
        raise RuntimeError(f"Unified minimap frame still has {mag_rem} magenta fringe pixels!")

    img_final = Image.fromarray(out_arr, mode="RGBA")
    FRAME_OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    img_final.save(FRAME_OUTPUT, optimize=True)

    # Print exact normalized CSS inset metrics so Vue CSS aligns pixel-perfectly
    top_pct = top_band.shape[0] / composed.shape[0] * 100.0
    bot_pct = bot_band.shape[0] / composed.shape[0] * 100.0
    left_pct = win_left / composed.shape[1] * 100.0
    right_pct = (composed.shape[1] - win_right) / composed.shape[1] * 100.0
    print(
        f"[FRAME] Saved {FRAME_OUTPUT.relative_to(REPO_ROOT)} ({out_w}x{out_h}, "
        f"{FRAME_OUTPUT.stat().st_size // 1024} KB) | "
        f"top={top_pct:.2f}% bot={bot_pct:.2f}% left={left_pct:.2f}% right={right_pct:.2f}% | "
        f"magenta_fringe={mag_rem}"
    )


def create_proto_coord_mapper(scene: dict[str, Any], zone_w: float, zone_h: float, safe_x: float, safe_y: float) -> dict[str, float]:
    """Exact Python mirror of createProtoCoordMapper in src/game/ws3d/ws3dProtoSchema.ts."""
    spawn_wx = float(scene["anchors"]["spawn"][0])
    spawn_wz = float(scene["anchors"]["spawn"][2])
    pb = scene["anchors"]["playableBoundsM"]

    avail_left = max(64.0, safe_x - PLAYABLE_CORE_MARGIN_PX)
    avail_right = max(64.0, zone_w - PLAYABLE_CORE_MARGIN_PX - safe_x)
    avail_up = max(64.0, safe_y - PLAYABLE_CORE_MARGIN_PX)
    avail_down = max(64.0, zone_h - PLAYABLE_CORE_MARGIN_PX - safe_y)

    span_left = max(1.0, spawn_wx - float(pb["minX"]))
    span_right = max(1.0, float(pb["maxX"]) - spawn_wx)
    span_up = max(1.0, spawn_wz - float(pb["minZ"]))
    span_down = max(1.0, float(pb["maxZ"]) - spawn_wz)

    requested_x = max(6.0, float(scene["anchors"]["worldScalePxPerMeter"]))
    max_fit_x = min(
        avail_left / span_left,
        avail_right / span_right,
        avail_up / (span_up * WORLD_25D_GROUND_Y_RATIO),
        avail_down / (span_down * WORLD_25D_GROUND_Y_RATIO),
    )
    px_per_m_x = max(4.0, min(requested_x, max_fit_x))
    px_per_m_z = px_per_m_x * WORLD_25D_GROUND_Y_RATIO
    return {
        "spawn_wx": spawn_wx,
        "spawn_wz": spawn_wz,
        "safe_x": safe_x,
        "safe_y": safe_y,
        "px_per_m_x": px_per_m_x,
        "px_per_m_z": px_per_m_z,
        "zone_w": zone_w,
        "zone_h": zone_h,
    }


_GLB_BBOX_CACHE: dict[Path, tuple[tuple[float, float, float], tuple[float, float, float]] | None] = {}


def read_glb_local_bbox(glb_path: Path) -> tuple[tuple[float, float, float], tuple[float, float, float]] | None:
    """Read local-space AABB from GLB JSON chunk accessors with node scale/translation support."""
    if glb_path in _GLB_BBOX_CACHE:
        return _GLB_BBOX_CACHE[glb_path]
    if not glb_path.exists():
        _GLB_BBOX_CACHE[glb_path] = None
        return None
    try:
        with open(glb_path, "rb") as fh:
            header = fh.read(12)
            if len(header) < 12:
                _GLB_BBOX_CACHE[glb_path] = None
                return None
            clen, _ = struct.unpack("<II", fh.read(8))
            meta = json.loads(fh.read(clen).decode("utf-8"))
        mn = [1e9, 1e9, 1e9]
        mx = [-1e9, -1e9, -1e9]
        meshes = meta.get("meshes", [])
        accessors = meta.get("accessors", [])
        found = False
        for mesh in meshes:
            for prim in mesh.get("primitives", []):
                pos_idx = prim.get("attributes", {}).get("POSITION")
                if pos_idx is None or pos_idx >= len(accessors):
                    continue
                acc = accessors[pos_idx]
                if "min" in acc and "max" in acc:
                    found = True
                    for k in range(3):
                        mn[k] = min(mn[k], float(acc["min"][k]))
                        mx[k] = max(mx[k], float(acc["max"][k]))
        res = ((mn[0], mn[1], mn[2]), (mx[0], mx[1], mx[2])) if found else None
    except Exception:
        res = None
    _GLB_BBOX_CACHE[glb_path] = res
    return res


def resolve_mesh_glb_path(glb_rel: str, scene_dir: Path, shared_dir: Path) -> Path:
    if glb_rel.startswith("assets/"):
        return REPO_ROOT / "public" / glb_rel
    p = shared_dir / glb_rel
    if p.exists():
        return p
    return scene_dir / glb_rel


def quat_rotate_xz(qx: float, qy: float, qz: float, qw: float, lx: float, lz: float) -> tuple[float, float]:
    """Rotate local (lx, 0, lz) by quaternion (qx, qy, qz, qw) and project to world (dx, dz)."""
    # Standard quaternion vector rotation v' = v + 2*q_xyz x (q_xyz x v + w*v)
    tx = 2.0 * (qy * lz - qz * 0.0)
    ty = 2.0 * (qz * lx - qx * lz)
    tz = 2.0 * (qx * 0.0 - qy * lx)
    rx = lx + qw * tx + (qy * tz - qz * ty)
    rz = lz + qw * tz + (qx * ty - qy * tx)
    return rx, rz


def sample_grid_bilinear(
    grid: np.ndarray,
    wx: np.ndarray,
    wz: np.ndarray,
    min_x: float,
    max_x: float,
    min_z: float,
    max_z: float,
) -> np.ndarray:
    """Bilinear sample 2D grid where row 0 = minZ and col 0 = minX (NO Y-flip)."""
    rows, cols = grid.shape[:2]
    u = np.clip((wx - min_x) / max(1e-4, max_x - min_x), 0.0, 1.0) * (cols - 1)
    v = np.clip((wz - min_z) / max(1e-4, max_z - min_z), 0.0, 1.0) * (rows - 1)
    x0 = np.floor(u).astype(np.int32)
    z0 = np.floor(v).astype(np.int32)
    x1 = np.minimum(cols - 1, x0 + 1)
    z1 = np.minimum(rows - 1, z0 + 1)
    fx = (u - x0).astype(np.float32)
    fz = (v - z0).astype(np.float32)
    if grid.ndim == 3:
        fx = fx[:, :, None]
        fz = fz[:, :, None]
    v00 = grid[z0, x0]
    v10 = grid[z0, x1]
    v01 = grid[z1, x0]
    v11 = grid[z1, x1]
    return (v00 * (1.0 - fx) + v10 * fx) * (1.0 - fz) + (v01 * (1.0 - fx) + v11 * fx) * fz


def detect_embedded_sea_y(scene_dir: Path) -> float | None:
    """Detect embedded sea/water Y level inside landscape.glb (e.g. Du Tien Dao Island_SeaSkirt)."""
    land_glb = scene_dir / "landscape.glb"
    if not land_glb.exists():
        return None
    try:
        with open(land_glb, "rb") as fh:
            fh.read(12)
            clen, _ = struct.unpack("<II", fh.read(8))
            meta = json.loads(fh.read(clen).decode("utf-8"))
        for m in meta.get("meshes", []):
            name = m.get("name", "").lower()
            if "seaskirt" in name or "pondwater" in name or "seawater" in name:
                acc = meta["accessors"][m["primitives"][0]["attributes"]["POSITION"]]
                return float(acc["max"][1])
    except Exception:
        return None
    return None


def bake_zone_minimap(zone_id: str, bundle_file: str, scene_rel_dir: str, style_tag: str) -> None:
    """Render an antique Song-Ming ink-paper-stone-water illustrated minimap for one zone."""
    bundle = json.loads((REPO_ROOT / "src/data/maps" / bundle_file).read_text(encoding="utf-8"))
    scene_dir = REPO_ROOT / scene_rel_dir
    scene = json.loads((scene_dir / "scene.json").read_text(encoding="utf-8"))
    hf = json.loads((scene_dir / "heightfield.json").read_text(encoding="utf-8"))

    zone_w = float(bundle["zoneWidth"])
    zone_h = float(bundle["zoneHeight"])
    primary_spawn = next((s for s in bundle["spawns"] if s["id"] == "safe_spawn"), bundle["spawns"][0])
    safe_x = float(round(primary_spawn["projected"]["x"]))
    safe_y = float(round(primary_spawn["projected"]["y"]))
    mapper = create_proto_coord_mapper(scene, zone_w, zone_h, safe_x, safe_y)

    out_w = 512
    out_h = max(160, round(out_w * zone_h / zone_w))

    # Build exact core -> world XZ grid for every pixel center
    xs = (np.arange(out_w, dtype=np.float32) + 0.5) / out_w * zone_w
    ys = (np.arange(out_h, dtype=np.float32) + 0.5) / out_h * zone_h
    cx_grid, cy_grid = np.meshgrid(xs, ys)
    wx_grid = mapper["spawn_wx"] + (cx_grid - mapper["safe_x"]) / mapper["px_per_m_x"]
    wz_grid = mapper["spawn_wz"] + (cy_grid - mapper["safe_y"]) / mapper["px_per_m_z"]

    # Heightfield sampling (row 0 = minZ)
    hf_rows = int(hf["rows"])
    hf_cols = int(hf["cols"])
    hf_heights = np.array(hf["heights"], dtype=np.float32).reshape((hf_rows, hf_cols))
    hf_walk = np.array(hf["walkable"], dtype=np.float32).reshape((hf_rows, hf_cols))
    hf_min_x, hf_max_x = float(hf["minX"]), float(hf["maxX"])
    hf_min_z, hf_max_z = float(hf["minZ"]), float(hf["maxZ"])

    in_hf = (wx_grid >= hf_min_x) & (wx_grid <= hf_max_x) & (wz_grid >= hf_min_z) & (wz_grid <= hf_max_z)
    h_map = sample_grid_bilinear(hf_heights, wx_grid, wz_grid, hf_min_x, hf_max_x, hf_min_z, hf_max_z)
    w_map = sample_grid_bilinear(hf_walk, wx_grid, wz_grid, hf_min_x, hf_max_x, hf_min_z, hf_max_z)
    w_map = np.where(in_hf, w_map, 0.0)

    # Also rasterize bundle walkableSurfaces as soft verification mask for proto zones
    bundle_walk_img = Image.new("L", (out_w, out_h), 0)
    bw_draw = ImageDraw.Draw(bundle_walk_img)
    for surf in bundle.get("worldGeometry", {}).get("projectedWalkSurfaces", []):
        pts = [(pt["x"] / zone_w * out_w, pt["y"] / zone_h * out_h) for pt in surf.get("points", [])]
        if len(pts) >= 3:
            bw_draw.polygon(pts, fill=255)
    bundle_walk = np.array(bundle_walk_img, dtype=np.float32) / 255.0

    # Warm antique Song-Ming parchment-jade-ink palette
    c_grass = np.array([140.0, 149.0, 114.0], dtype=np.float32)      # aged sage-olive parchment
    c_meadow = np.array([155.0, 161.0, 124.0], dtype=np.float32)     # sunlit warm grass
    c_dirt = np.array([196.0, 174.0, 134.0], dtype=np.float32)       # clear ochre road / courtyard
    c_stone = np.array([208.0, 196.0, 168.0], dtype=np.float32)      # pale Song-Ming flagstone
    c_shore = np.array([178.0, 168.0, 141.0], dtype=np.float32)      # coastal sand/pebble bank
    c_cliff = np.array([66.0, 74.0, 67.0], dtype=np.float32)         # deep ink-charcoal mountain slope
    c_cliff_dark = np.array([44.0, 50.0, 46.0], dtype=np.float32)    # deep mountain rim
    c_water_sh = np.array([112.0, 149.0, 152.0], dtype=np.float32)   # antique cerulean-celadon shallow
    c_water_dp = np.array([66.0, 102.0, 114.0], dtype=np.float32)    # muted cerulean-ink deep water
    if style_tag == "poison_marsh":
        c_water_sh = np.array([92.0, 132.0, 116.0], dtype=np.float32)
        c_water_dp = np.array([50.0, 82.0, 72.0], dtype=np.float32)
        c_grass = np.array([116.0, 129.0, 104.0], dtype=np.float32)
    elif style_tag == "twilight_town":
        c_grass = np.array([124.0, 132.0, 110.0], dtype=np.float32)
        c_dirt = np.array([176.0, 162.0, 136.0], dtype=np.float32)
    elif style_tag == "blossom_island":
        c_grass = np.array([144.0, 154.0, 120.0], dtype=np.float32)
        c_water_sh = np.array([106.0, 154.0, 162.0], dtype=np.float32)
        c_water_dp = np.array([62.0, 108.0, 124.0], dtype=np.float32)
    elif style_tag == "jade_mountain":
        c_grass = np.array([124.0, 148.0, 124.0], dtype=np.float32)
        c_cliff = np.array([92.0, 118.0, 112.0], dtype=np.float32)
        c_water_sh = np.array([108.0, 178.0, 174.0], dtype=np.float32)
        c_water_dp = np.array([54.0, 118.0, 128.0], dtype=np.float32)
    elif style_tag == "jade_cavern":
        c_stone = np.array([138.0, 156.0, 152.0], dtype=np.float32)
        c_cliff = np.array([42.0, 56.0, 58.0], dtype=np.float32)
        c_cliff_dark = np.array([26.0, 36.0, 38.0], dtype=np.float32)
        c_water_sh = np.array([92.0, 186.0, 172.0], dtype=np.float32)
        c_water_dp = np.array([38.0, 108.0, 108.0], dtype=np.float32)

    # Start with terrain base from splat.png (9 original zones) or heightfield+walkable (5 proto zones)
    splat_path = scene_dir / "splat.png"
    bm = scene["boundsM"]
    b_min_x, b_max_x = float(bm["minX"]), float(bm["maxX"])
    b_min_z, b_max_z = float(bm["minZ"]), float(bm["maxZ"])

    if splat_path.exists():
        # CRITICAL: Do NOT Y-flip splat.png on CPU (row 0 = boundsM.minZ North)
        splat_arr = np.array(Image.open(splat_path).convert("RGBA"), dtype=np.float32) / 255.0
        sp = sample_grid_bilinear(splat_arr, wx_grid, wz_grid, b_min_x, b_max_x, b_min_z, b_max_z)
        sp_r, sp_g, sp_b, sp_a = sp[:, :, 0], sp[:, :, 1], sp[:, :, 2], sp[:, :, 3]
        # Blend R (grass), G (dirt/road), B (flagstone), A (rocky bank/shore)
        rgb = np.broadcast_to(c_grass, (out_h, out_w, 3)).copy()
        # Subtle warm sunlit meadow modulation
        rgb = rgb * (1.0 - np.clip(sp_r * 0.35, 0.0, 0.35))[:, :, None] + c_meadow * np.clip(sp_r * 0.35, 0.0, 0.35)[:, :, None]
        # Dirt / ochre roads (G)
        g_w = np.clip(sp_g * 1.15, 0.0, 1.0)[:, :, None]
        rgb = rgb * (1.0 - g_w) + c_dirt * g_w
        # Stone flagstones / plazas (B)
        b_w = np.clip(sp_b * 1.15, 0.0, 1.0)[:, :, None]
        rgb = rgb * (1.0 - b_w) + c_stone * b_w
        # Rocky bank / shoreline (A)
        a_w = np.clip((sp_a - 0.25) * 0.85, 0.0, 0.72)[:, :, None]
        rgb = rgb * (1.0 - a_w) + c_shore * a_w
    else:
        # Proto zones without splat.png: bright warm sage-parchment on playable land, ochre interior, ink slopes outside
        walk_blend = np.clip(np.maximum(bundle_walk, w_map * 0.9), 0.0, 1.0)
        rgb = c_cliff * (1.0 - walk_blend[:, :, None]) + c_meadow * walk_blend[:, :, None]
        # Warm clear parchment-ochre on walkable paths & town courtyards
        path_tint = (bundle_walk > 0.5).astype(np.float32) * 0.42
        rgb = rgb * (1.0 - path_tint[:, :, None]) + c_dirt * path_tint[:, :, None]

    # Water detection: waterPlanes[] + embedded Island_SeaSkirt (Du Tien Dao)
    water_mask = np.zeros((out_h, out_w), dtype=bool)
    water_depth = np.zeros((out_h, out_w), dtype=np.float32)

    embedded_sea_y = detect_embedded_sea_y(scene_dir)
    if embedded_sea_y is not None:
        is_sea = (~in_hf) | (h_map <= embedded_sea_y + 0.14) | ((w_map < 0.15) & (h_map <= embedded_sea_y + 0.42))
        water_mask |= is_sea
        water_depth = np.maximum(water_depth, np.clip((embedded_sea_y + 0.25 - h_map) / 1.5, 0.0, 1.0) * is_sea)

    for wp in scene.get("waterPlanes", []):
        wcx, _, wcz = float(wp["center"][0]), float(wp["center"][1]), float(wp["center"][2])
        wsx, wsz = float(wp["size"][0]), float(wp["size"][1])
        wy = float(wp["waterY"])
        in_wp = (
            (wx_grid >= wcx - wsx * 0.5) & (wx_grid <= wcx + wsx * 0.5)
            & (wz_grid >= wcz - wsz * 0.5) & (wz_grid <= wcz + wsz * 0.5)
        )
        # Strict physical water surface test: riverbed sits below waterY (avoids dry riverbank rectangles)
        submerged = in_wp & (h_map <= wy + 0.04)
        water_mask |= submerged
        water_depth = np.maximum(water_depth, np.clip((wy + 0.12 - h_map) / 1.2, 0.0, 1.0) * submerged)

    # Darken unwalkable cliffs / steep mountains (not water)
    # Directional NW hillshade from heightfield gradient
    dy, dx = np.gradient(h_map)
    slope = np.hypot(dx, dy)
    # Light from NW (-dx - dy)
    shade = np.clip((-dx * 0.7 - dy * 0.7) * 0.9, -0.22, 0.22)
    rgb = rgb * (1.0 + shade[:, :, None] * (~water_mask)[:, :, None])

    # Unwalkable cliff shading + subtle ink hatching (keep proto bundle_walk bright and legible!)
    walk_eff = np.maximum(w_map, bundle_walk)
    cliff_strength = np.clip((1.0 - walk_eff) * 0.74, 0.0, 0.74)
    cliff_strength = np.where(water_mask, 0.0, cliff_strength)
    # Ink diagonal brush hatch on cliffs
    hatch = (((np.arange(out_h)[:, None] + np.arange(out_w)[None, :]) % 5) == 0).astype(np.float32) * 0.14
    cliff_col = c_cliff * (1.0 - hatch[:, :, None]) + c_cliff_dark * hatch[:, :, None]
    # Add steep slope shading even on walkable hillsides
    steep_shade = np.clip((slope - 0.16) * 1.4, 0.0, 0.40) * (~water_mask)
    blend_cliff = np.clip(cliff_strength + steep_shade * 0.42, 0.0, 0.82)[:, :, None]
    rgb = rgb * (1.0 - blend_cliff) + cliff_col * blend_cliff

    # Topographic ink contour lines on dry land
    h_valid = h_map[~water_mask]
    if h_valid.size > 0:
        h_span = float(np.percentile(h_valid, 95) - np.percentile(h_valid, 5))
        step_m = 2.4 if h_span > 12.0 else (1.4 if h_span > 5.0 else 0.9)
        contour_phase = np.abs(((h_map / step_m) + 0.5) % 1.0 - 0.5)
        contour_mask = (~water_mask) & (slope > 0.03) & (contour_phase < 0.055)
        ink_sepia = np.array([62.0, 54.0, 40.0], dtype=np.float32)
        c_alpha = np.where(contour_mask, 0.22, 0.0)[:, :, None]
        rgb = rgb * (1.0 - c_alpha) + ink_sepia * c_alpha

    # Paint antique cerulean-ink water with shore ripple contours
    if np.any(water_mask):
        # Distance-from-shore ripples using iterative morphological dilation of land into water
        land_mask = ~water_mask
        land_img = Image.fromarray((land_mask.astype(np.uint8) * 255), mode="L")
        d1 = np.array(land_img.filter(ImageFilter.MaxFilter(3))) > 128
        d2 = np.array(land_img.filter(ImageFilter.MaxFilter(5))) > 128
        d4 = np.array(land_img.filter(ImageFilter.MaxFilter(9))) > 128
        d5 = np.array(land_img.filter(ImageFilter.MaxFilter(11))) > 128
        d8 = np.array(land_img.filter(ImageFilter.MaxFilter(17))) > 128
        d9 = np.array(land_img.filter(ImageFilter.MaxFilter(19))) > 128

        shallow_factor = np.where(d4, 0.20, np.where(d8, 0.55, 0.88))
        depth_t = np.clip(np.maximum(water_depth, shallow_factor), 0.0, 1.0)[:, :, None]
        w_col = c_water_sh * (1.0 - depth_t) + c_water_dp * depth_t

        # Delicate shore ink edge + twin antique water ripples
        shore_line = water_mask & d1
        ripple1 = water_mask & d5 & (~d4)
        ripple2 = water_mask & d9 & (~d8)
        w_col = np.where(ripple1[:, :, None], w_col * 0.76 + np.array([186.0, 208.0, 202.0]) * 0.24, w_col)
        w_col = np.where(ripple2[:, :, None], w_col * 0.86 + np.array([176.0, 198.0, 194.0]) * 0.14, w_col)
        w_col = np.where(shore_line[:, :, None], np.array([54.0, 66.0, 62.0], dtype=np.float32), w_col)
        rgb = np.where(water_mask[:, :, None], w_col, rgb)

    # Subtle shoreline / walkable edge ink accent on dry side of cliff boundaries
    walk_bin = Image.fromarray((((w_map > 0.45) | (bundle_walk > 0.5)).astype(np.uint8) * 255), mode="L")
    walk_eroded = np.array(walk_bin.filter(ImageFilter.MinFilter(3))) > 128
    walk_edge = ((w_map > 0.45) | (bundle_walk > 0.5)) & (~walk_eroded) & (~water_mask)
    rgb = np.where(walk_edge[:, :, None], rgb * 0.78 + np.array([56.0, 50.0, 38.0]) * 0.22, rgb)

    # Deterministic warm parchment rice-paper texture grain (CRC32 seed immune to PYTHONHASHSEED)
    rng = np.random.default_rng(zlib.crc32(zone_id.encode("utf-8")) & 0xFFFFFFFF)
    grain = rng.normal(0.0, 3.2, size=(out_h, out_w, 1)).astype(np.float32)
    # Soft mottled paper wash (low-freq 2D smooth wash)
    wash_small = rng.uniform(-7.0, 7.0, size=(max(8, out_h // 16), max(8, out_w // 16))).astype(np.float32)
    wash = np.array(Image.fromarray(wash_small).resize((out_w, out_h), Image.Resampling.BILINEAR))[:, :, None]
    rgb = np.clip(rgb + grain + wash, 0, 255).astype(np.uint8)

    base_img = Image.fromarray(rgb, mode="RGB").convert("RGBA")

    # 2x supersampled architectural & foliage overlay for razor-crisp antique ink footprints
    ss = 2
    ov_w, ov_h = out_w * ss, out_h * ss
    overlay = Image.new("RGBA", (ov_w, ov_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    shared_dir = REPO_ROOT / "public" / scene.get("assetBaseDir", "assets/ws3d/proto_wutong")
    meshes = scene.get("meshes", {})

    def world_to_ov(wx: float, wz: float) -> tuple[float, float]:
        cx = mapper["safe_x"] + (wx - mapper["spawn_wx"]) * mapper["px_per_m_x"]
        cy = mapper["safe_y"] + (wz - mapper["spawn_wz"]) * mapper["px_per_m_z"]
        return (cx / zone_w * ov_w, cy / zone_h * ov_h)

    def actor_obb_poly(
        pos: list[float],
        quat: list[float],
        scale: list[float],
        bbox: tuple[tuple[float, float, float], tuple[float, float, float]],
        pad_scale: float = 1.0,
    ) -> tuple[list[tuple[float, float]], float, float]:
        mn, mx = bbox
        sx, _, sz = float(scale[0]), float(scale[1]), float(scale[2])
        cx_l = (mn[0] + mx[0]) * 0.5
        cz_l = (mn[2] + mx[2]) * 0.5
        hx = max(0.35, (mx[0] - mn[0]) * 0.5 * abs(sx) * pad_scale)
        hz = max(0.35, (mx[2] - mn[2]) * 0.5 * abs(sz) * pad_scale)
        corners_l = [
            (cx_l * sx - hx, cz_l * sz - hz),
            (cx_l * sx + hx, cz_l * sz - hz),
            (cx_l * sx + hx, cz_l * sz + hz),
            (cx_l * sx - hx, cz_l * sz + hz),
        ]
        qx, qy, qz, qw = float(quat[0]), float(quat[1]), float(quat[2]), float(quat[3])
        px_w, pz_w = float(pos[0]), float(pos[2])
        poly: list[tuple[float, float]] = []
        for lx, lz in corners_l:
            rx, rz = quat_rotate_xz(qx, qy, qz, qw, lx, lz)
            poly.append(world_to_ov(px_w + rx, pz_w + rz))
        return poly, hx * 2.0, hz * 2.0

    # Gather all drawables by category from staticActors + instancedBatches
    categorized: dict[str, list[tuple[str, list[float], list[float], list[float], tuple[tuple[float, float, float], tuple[float, float, float]]]]] = {
        "ground_road": [],
        "stair": [],
        "cliff": [],
        "rock": [],
        "dock": [],
        "bridge": [],
        "boat": [],
        "wall": [],
        "gate": [],
        "tree": [],
        "building": [],
    }

    def classify_and_add(slot: str, pos: list[float], quat: list[float], scale: list[float]) -> None:
        mdef = meshes.get(slot)
        if not mdef:
            return
        cat = str(mdef.get("category", ""))
        lower_slot = slot.lower()
        glb_path = resolve_mesh_glb_path(str(mdef["glb"]), scene_dir, shared_dir)
        bbox = read_glb_local_bbox(glb_path)
        if bbox is None:
            return
        span_x = (bbox[1][0] - bbox[0][0]) * abs(float(scale[0]))
        span_z = (bbox[1][2] - bbox[0][2]) * abs(float(scale[2]))
        span_max = max(span_x, span_z)

        if cat == "ground_road":
            categorized["ground_road"].append((slot, pos, quat, scale, bbox))
        elif cat == "stair":
            categorized["stair"].append((slot, pos, quat, scale, bbox))
        elif cat == "cliff":
            categorized["cliff"].append((slot, pos, quat, scale, bbox))
        elif cat == "rock" and span_max >= 1.5:
            categorized["rock"].append((slot, pos, quat, scale, bbox))
        elif cat == "dock" or "boat_dock" in lower_slot or "pier" in lower_slot:
            categorized["dock"].append((slot, pos, quat, scale, bbox))
        elif cat == "bridge" or "bridge" in lower_slot:
            categorized["bridge"].append((slot, pos, quat, scale, bbox))
        elif cat == "boat" or ("sampan" in lower_slot and cat != "dock"):
            categorized["boat"].append((slot, pos, quat, scale, bbox))
        elif cat in ("wall", "wall_fence"):
            categorized["wall"].append((slot, pos, quat, scale, bbox))
        elif cat == "gate":
            categorized["gate"].append((slot, pos, quat, scale, bbox))
        elif cat == "building":
            categorized["building"].append((slot, pos, quat, scale, bbox))
        elif cat in ("foliage", "tree"):
            # Keep genuine trees / bamboo / large shrubs, exclude tiny ground grass tufts
            if mdef.get("isInteractiveGrass"):
                return
            if any(k in lower_slot for k in ("grass", "tuft", "flower", "fern", "weed", "lotus", "reed", "lily")):
                return
            if span_max >= 1.35:
                categorized["tree"].append((slot, pos, quat, scale, bbox))

    for act in scene.get("staticActors", []):
        classify_and_add(act["meshSlot"], act["pos"], act["quat"], act["scale"])

    for batch in scene.get("instancedBatches", []):
        slot = batch["meshSlot"]
        mdef = meshes.get(slot)
        if not mdef or mdef.get("isInteractiveGrass"):
            continue
        for t in batch.get("transforms", []):
            classify_and_add(slot, [t[0], t[1], t[2]], [t[3], t[4], t[5], t[6]], [t[7], t[8], t[9]])

    # 1. Ground roads & stairs
    for slot, pos, quat, scale, bbox in categorized["ground_road"]:
        poly, _, _ = actor_obb_poly(pos, quat, scale, bbox)
        draw.polygon(poly, fill=(214, 198, 162, 195), outline=(146, 130, 102, 115))
    for slot, pos, quat, scale, bbox in categorized["stair"]:
        poly, _, _ = actor_obb_poly(pos, quat, scale, bbox)
        draw.polygon(poly, fill=(218, 206, 178, 225), outline=(92, 80, 62, 180))

    # 2. Skip rigid rectangular rock/cliff OBBs — heightfield hillshade, contours, and coastline ink render cliffs organically.

    # 3. Docks & bridges (warm timber decks with plank ticks)
    for slot, pos, quat, scale, bbox in categorized["dock"] + categorized["bridge"]:
        poly, sw, sd = actor_obb_poly(pos, quat, scale, bbox)
        shadow = [(x + 2, y + 2) for x, y in poly]
        draw.polygon(shadow, fill=(28, 32, 30, 80))
        draw.polygon(poly, fill=(176, 132, 82, 240), outline=(64, 42, 24, 235))
        # Subtle timber plank lines across the long axis
        p0, p1, p2, p3 = poly
        for k in (0.25, 0.5, 0.75):
            if sw >= sd:
                a = (p0[0] + (p1[0] - p0[0]) * k, p0[1] + (p1[1] - p0[1]) * k)
                b = (p3[0] + (p2[0] - p3[0]) * k, p3[1] + (p2[1] - p3[1]) * k)
            else:
                a = (p0[0] + (p3[0] - p0[0]) * k, p0[1] + (p3[1] - p0[1]) * k)
                b = (p1[0] + (p2[0] - p1[0]) * k, p1[1] + (p2[1] - p1[1]) * k)
            draw.line([a, b], fill=(96, 66, 38, 170), width=1)

    # 4. Boats
    for slot, pos, quat, scale, bbox in categorized["boat"]:
        poly, _, _ = actor_obb_poly(pos, quat, scale, bbox, pad_scale=0.9)
        draw.polygon(poly, fill=(144, 100, 58, 235), outline=(48, 30, 18, 230))

    # 5. Walls & fences
    for slot, pos, quat, scale, bbox in categorized["wall"]:
        poly, _, _ = actor_obb_poly(pos, quat, scale, bbox)
        draw.polygon(poly, fill=(116, 112, 98, 225), outline=(44, 40, 34, 220))

    # 6. Trees & bamboo canopies (spatially thinned on dense proto forests so paths stay crystal-clear!)
    tree_list = categorized["tree"]
    dense_forest = len(tree_list) > 220
    occupied_tree_cells: set[tuple[int, int]] = set()
    drawn_trees = 0
    for slot, pos, quat, scale, bbox in tree_list:
        lower_slot = slot.lower()
        sx, sy, sz = abs(float(scale[0])), abs(float(scale[1])), abs(float(scale[2]))
        height_m = (bbox[1][1] - bbox[0][1]) * sy
        if dense_forest:
            if height_m < 2.2:
                continue
            cell = (int(math.floor(float(pos[0]) / 3.4)), int(math.floor(float(pos[2]) / 3.4)))
            if cell in occupied_tree_cells:
                continue
            occupied_tree_cells.add(cell)
        rad_m = max(0.85, min(2.8, max(bbox[1][0] - bbox[0][0], bbox[1][2] - bbox[0][2]) * 0.34 * max(sx, sz)))
        ox, oy = world_to_ov(float(pos[0]), float(pos[2]))
        rx_px = max(2.2, rad_m * mapper["px_per_m_x"] / zone_w * ov_w)
        ry_px = max(2.0, rad_m * mapper["px_per_m_z"] / zone_h * ov_h)
        is_blossom = style_tag == "blossom_island" or any(k in lower_slot for k in ("peach", "blossom", "sakura", "tao"))
        is_maple = any(k in lower_slot for k in ("maple", "autumn", "crimson", "hong"))
        if is_blossom:
            fill_c, rim_c = (196, 146, 152, 138), (128, 84, 92, 165)
        elif is_maple:
            fill_c, rim_c = (176, 104, 72, 150), (108, 58, 38, 172)
        else:
            fill_c, rim_c = (78, 108, 72, 142), (46, 68, 44, 168)
        draw.ellipse((ox - rx_px, oy - ry_px, ox + rx_px, oy + ry_px), fill=fill_c, outline=rim_c)
        drawn_trees += 1

    # 7. Song-Ming buildings & gates (terracotta / slate roofs with dark ink outlines & ridge lines)
    for slot, pos, quat, scale, bbox in categorized["building"] + categorized["gate"]:
        lower_slot = slot.lower()
        poly, sw, sd = actor_obb_poly(pos, quat, scale, bbox, pad_scale=0.95)
        # Soft offset shadow
        shadow = [(x + 3, y + 3) for x, y in poly]
        draw.polygon(shadow, fill=(26, 22, 18, 95))

        is_temple = style_tag in ("temple_sect", "taoist_sect") or any(
            k in lower_slot for k in ("temple", "hall", "palace", "pavilion", "pagoda", "shrine", "gate")
        )
        is_slate = style_tag in ("canal_town", "imperial_town", "twilight_town") and not is_temple
        if is_temple:
            fill_c = (156, 86, 60, 245)       # warm terracotta-cinnabar temple roof
            ridge_c = (212, 154, 106, 220)
        elif is_slate:
            fill_c = (94, 106, 114, 242)      # Song-Ming dark blue-grey tile roof
            ridge_c = (162, 170, 172, 210)
        else:
            fill_c = (166, 110, 74, 242)      # warm clay-timber Song roof
            ridge_c = (218, 178, 134, 215)

        draw.polygon(poly, fill=fill_c, outline=(36, 26, 20, 248))
        # Draw classic Song-Ming roof ridge line along the longer axis
        p0, p1, p2, p3 = poly
        if sw >= sd:
            r0 = ((p0[0] + p3[0]) * 0.5, (p0[1] + p3[1]) * 0.5)
            r1 = ((p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5)
        else:
            r0 = ((p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5)
            r1 = ((p3[0] + p2[0]) * 0.5, (p3[1] + p2[1]) * 0.5)
        draw.line([r0, r1], fill=ridge_c, width=2)

    overlay_ds = overlay.resize((out_w, out_h), Image.Resampling.LANCZOS)
    final_rgba = Image.alpha_composite(base_img, overlay_ds)

    # Subtle antique scroll edge vignette (warm ink darkening at outer 6% borders)
    arr_out = np.array(final_rgba.convert("RGB"), dtype=np.float32)
    u_n = np.linspace(-1.0, 1.0, out_w, dtype=np.float32)[None, :]
    v_n = np.linspace(-1.0, 1.0, out_h, dtype=np.float32)[:, None]
    edge_d = np.maximum(np.abs(u_n), np.abs(v_n))
    vig = 1.0 - np.clip((edge_d - 0.84) / 0.16, 0.0, 1.0) ** 1.6 * 0.24
    arr_out = np.clip(arr_out * vig[:, :, None], 0, 255).astype(np.uint8)

    MINIMAP_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = MINIMAP_OUTPUT_DIR / f"{zone_id}.webp"
    Image.fromarray(arr_out, mode="RGB").save(out_path, format="WEBP", quality=92, method=6)

    water_pct = float(np.mean(water_mask) * 100.0)
    print(
        f"[MAP] {zone_id:26s} -> {out_path.name:30s} ({out_w}x{out_h}, "
        f"{out_path.stat().st_size // 1024:2d} KB) | water={water_pct:4.1f}% "
        f"bld={len(categorized['building']):2d} brg={len(categorized['bridge']):2d} "
        f"tree={len(categorized['tree']):3d}"
    )


def main() -> None:
    if FRAME_SOURCE.exists() or not FRAME_OUTPUT.exists():
        bake_unified_minimap_frame()
    for zone_id, bundle_file, scene_rel_dir, style_tag in ZONE_SPECS:
        bake_zone_minimap(zone_id, bundle_file, scene_rel_dir, style_tag)
    print(f"[DONE] Baked unified frame + {len(ZONE_SPECS)} illustrated zone minimaps.")


if __name__ == "__main__":
    main()
