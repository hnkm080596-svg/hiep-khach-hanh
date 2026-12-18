#!/usr/bin/env python3
"""
Automated Anti-Slop Pixel Art Linter for 18c-hd2d-environment-art-constitution.md.
Validates candidate HD-2D environment textures against raw WS originals across:
  - exact dimensions & RGB/RGBA mode + zero public/assets mutation guard
  - zero magenta fringe (#FF00FF), clean binary alpha & corner(0,0)==0 for RGBA cutouts
  - anti-mud daylight luminance check vs original WS asset
  - palette cleanliness / anti-photo-noise metric
  - wrapped 50% edge seamlessness & periodic grid/tartan stripe detector (terrain/cliff)
"""

from __future__ import annotations

from collections import deque
import argparse
import io
import json
import math
import struct
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

import numpy as np
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
PUBLIC_TEX_DIR = (REPO_ROOT / "public" / "assets" / "ws3d").resolve()
EXEMPT_SHADER_MASKS = {"T_Ground_1_M.png", "T_Cliff_Base_M.png"}
DEFAULT_DTD_KIT_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "original_kits" / "core_song_ming"
DEFAULT_DTD_ZONE_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "original_zones" / "du_tien_dao"
DEFAULT_GH_ZONE_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "original_zones" / "gia_hung"
DEFAULT_ZONES_ROOT = REPO_ROOT / "public" / "assets" / "ws3d" / "original_zones"
SECT_ZONE_SLUGS = ("thieu_lam", "foot_thieu_lam", "vo_dang", "foot_vo_dang")
SECT_EXPECTED_TL_GLBS: Tuple[str, ...] = (
    "tl_bell_drum_tower.glb",
    "tl_bep_trai_duong.glb",
    "tl_dai_hung_bao_dien.glb",
    "tl_dat_ma_dong_arch.glb",
    "tl_duong_vien_hall.glb",
    "tl_incense_burner.glb",
    "tl_moc_nhan_dummy.glb",
    "tl_paifang_arch.glb",
    "tl_son_mon_gate.glb",
    "tl_tang_kinh_cac.glb",
    "tl_tang_xa_wing.glb",
    "tl_temple_corner_pillar.glb",
    "tl_temple_gate_arch.glb",
    "tl_temple_wall_seg.glb",
    "tl_temple_wall_short.glb",
)
SECT_EXPECTED_VD_GLBS: Tuple[str, ...] = (
    "vd_bagua_censer.glb",
    "vd_chan_vo_dien.glb",
    "vd_dao_corner_pillar.glb",
    "vd_dao_gate_arch.glb",
    "vd_dao_tang_cac.glb",
    "vd_dao_wall_seg.glb",
    "vd_dao_wall_short.glb",
    "vd_duoc_lu_hall.glb",
    "vd_hiep_nghia_duong.glb",
    "vd_kiem_dai_platform.glb",
    "vd_marble_balustrade.glb",
    "vd_nam_nham_gate.glb",
    "vd_paifang_arch.glb",
    "vd_son_phong_wing.glb",
    "vd_taiji_courtyard_decal.glb",
    "vd_to_su_dien.glb",
    "vd_vong_van_pavilion.glb",
)
SECT_EXPECTED_CM_GLBS: Tuple[str, ...] = (
    "cm_camp_campfire.glb",
    "cm_camp_palisade.glb",
    "cm_camp_tent.glb",
    "cm_relay_carriage.glb",
    "cm_relay_horse.glb",
    "cm_relay_signpost.glb",
)
SECT_PASSAGE_REQS: Dict[str, Tuple[float, float]] = {
    "tl_son_mon_gate.glb": (3.40, 3.00),
    "tl_temple_gate_arch.glb": (3.00, 2.80),
    "tl_paifang_arch.glb": (4.60, 3.60),
    "vd_nam_nham_gate.glb": (3.40, 3.00),
    "vd_dao_gate_arch.glb": (3.00, 2.80),
    "vd_paifang_arch.glb": (4.60, 3.60),
}
DTD_LEGACY_EMBEDDED_EQ0_EXEMPT = {"terrain_olive_grass", "cliff_limestone"}
GH_TRANSPARENT_CUTOUT_PREFIXES = ("gh_planter_", "gh_potted_")
GH_SEAMLESS_OPAQUE_TEXTURES = {
    "gh_bluestone_avenue.png",
    "gh_charcoal_tiles.png",
    "gh_courtyard_slate.png",
    "gh_seawall_stone.png",
}
GH_TARTAN_EXEMPT_TEXTURES = {"gh_charcoal_tiles.png", "gh_courtyard_slate.png"}

# Canonical Sect Gate 3 HD-2D pixel-art kit texture specifications.
# Format: filename -> (expected_size, expected_mode, max_colors, seam_mode, alpha_mode)
SECT_KIT_TEXTURE_SPECS: Dict[str, Tuple[Tuple[int, int], str, int, str, str]] = {
    "tl_amber_glazed_tiles.png": ((256, 256), "RGB", 64, "xy", "opaque"),
    "tl_ochre_temple_wall.png": ((256, 256), "RGB", 64, "x", "opaque"),
    "tl_temple_flagstone.png": ((256, 256), "RGB", 64, "xy", "opaque"),
    "tl_crimson_hall_atlas.png": ((512, 512), "RGB", 64, "x_atlas4", "opaque"),
    "tl_mountain_dirt_grass.png": ((256, 256), "RGB", 64, "xy", "opaque"),
    "vd_emerald_glazed_tiles.png": ((256, 256), "RGB", 64, "xy", "opaque"),
    "vd_taoist_wall.png": ((256, 256), "RGB", 64, "x", "opaque"),
    "vd_courtyard_stone.png": ((256, 256), "RGB", 64, "xy", "opaque"),
    "vd_sanctuary_atlas.png": ((512, 512), "RGB", 64, "x_atlas4", "opaque"),
    "vd_taiji_medallion.png": ((512, 512), "RGBA", 64, "none", "taiji_cutout"),
    "cm_cloud_bank_layer.png": ((512, 256), "RGBA", 64, "x", "cloud_mist"),
    "cm_camp_relay_surface.png": ((256, 256), "RGB", 64, "none", "opaque"),
    "cm_camp_relay_cutouts.png": ((256, 128), "RGBA", 48, "none", "cutout"),
    "cm_camp_relay_emissive.png": ((256, 128), "RGB", 48, "none", "emissive"),
}

# Canonical Gate 9 Du Tien Dao HD-2D pixel-art texture specifications.
# Format: filename -> (expected_size, expected_mode, max_colors, seamless, cutout_mode)
# cutout_mode: "opaque" | "cutout"
DTD_TEXTURE_SPECS: Dict[str, Tuple[Tuple[int, int], str, int, bool, str]] = {
    "dtd_meadow_grass.png": ((128, 128), "RGB", 24, True, "opaque"),
    "dtd_meadow_earth.png": ((128, 128), "RGB", 24, True, "opaque"),
    "dtd_moss_clearing.png": ((128, 128), "RGB", 24, True, "opaque"),
    "dtd_coastal_rock.png": ((128, 128), "RGB", 24, True, "opaque"),
    "dtd_rural_cottage_atlas.png": ((512, 512), "RGB", 64, False, "opaque"),
    "dtd_limestone_cliff.png": ((256, 256), "RGB", 32, True, "opaque"),
    "dtd_plank_wood.png": ((256, 256), "RGB", 32, False, "opaque"),
    "dtd_anvil_props.png": ((256, 256), "RGB", 40, False, "opaque"),
    "dtd_deciduous_canopy.png": ((256, 256), "RGBA", 32, False, "cutout"),
    "dtd_blossom_canopy.png": ((256, 256), "RGBA", 32, False, "cutout"),
    "dtd_ws_grass_strips.png": ((128, 128), "RGBA", 24, False, "cutout"),
    "dtd_grass_tuft.png": ((128, 128), "RGBA", 24, False, "cutout"),
    "dtd_wildflower_tuft.png": ((128, 128), "RGBA", 24, False, "cutout"),
    "dtd_clover_patch.png": ((128, 128), "RGBA", 24, False, "cutout"),
    "dtd_fern_cluster.png": ((128, 128), "RGBA", 24, False, "cutout"),
    "dtd_petal_ground.png": ((128, 128), "RGBA", 24, False, "cutout"),
    "dtd_shore_pebbles.png": ((128, 128), "RGBA", 24, False, "cutout"),
    "dtd_shore_reeds.png": ((128, 128), "RGBA", 24, False, "cutout"),
    "dtd_moss_rock_sprite.png": ((128, 128), "RGBA", 24, False, "cutout"),
    "dtd_weapon_rack.png": ((512, 512), "RGB", 64, False, "opaque"),
    "dtd_weapon_rack_cutout.png": ((256, 256), "RGBA", 48, False, "cutout"),
    "dtd_striking_post.png": ((512, 512), "RGB", 64, False, "opaque"),
    "dtd_striking_post_cutout.png": ((128, 128), "RGBA", 48, False, "cutout"),
    "dtd_noi_cong_dais.png": ((512, 512), "RGB", 64, False, "opaque"),
    "dtd_doc_sach_desk.png": ((512, 512), "RGB", 64, False, "opaque"),
    "dtd_nhan_nhi_frame.png": ((512, 512), "RGB", 64, False, "opaque"),
    "dtd_nhan_nhi_cutout.png": ((256, 256), "RGBA", 48, False, "cutout"),
}


def compute_fg_luma(arr: np.ndarray, has_alpha: bool, ignore_near_black: bool) -> float:
    rgb = arr[:, :, :3].astype(np.float32)
    luma = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    if has_alpha:
        mask = arr[:, :, 3] > 16
    elif ignore_near_black:
        mask = arr[:, :, :3].max(axis=2) > 16
    else:
        mask = np.ones((arr.shape[0], arr.shape[1]), dtype=bool)
    vals = luma[mask] if np.any(mask) else luma.reshape(-1)
    return float(vals.mean())


def estimate_palette_colors(arr: np.ndarray, has_alpha: bool) -> int:
    # Sample up to 256x256 evenly to count distinct quantized 5-bit-per-channel colors cleanly.
    step_y = max(1, arr.shape[0] // 256)
    step_x = max(1, arr.shape[1] // 256)
    sub = arr[::step_y, ::step_x]
    if has_alpha:
        sub_rgb = sub[sub[:, :, 3] > 16][:, :3]
    else:
        sub_rgb = sub[:, :, :3].reshape(-1, 3)
    if len(sub_rgb) == 0:
        return 0
    q = (sub_rgb >> 3).astype(np.uint32)
    packed = (q[:, 0] << 10) | (q[:, 1] << 5) | q[:, 2]
    return int(np.unique(packed).size)


def check_seamless_and_tartan(arr: np.ndarray) -> Dict[str, float]:
    rgb = arr[:, :, :3].astype(np.float32)
    h, w, _ = rgb.shape
    # Compare edge jump (last col -> col 0, last row -> row 0) vs interior neighbor step.
    dx_in = float(np.abs(rgb[:, 1:, :] - rgb[:, :-1, :]).mean())
    dy_in = float(np.abs(rgb[1:, :, :] - rgb[:-1, :, :]).mean())
    dx_edge = float(np.abs(rgb[:, 0, :] - rgb[:, -1, :]).mean())
    dy_edge = float(np.abs(rgb[0, :, :] - rgb[-1, :, :]).mean())
    edge_ratio = max(dx_edge / max(1.0, dx_in), dy_edge / max(1.0, dy_in))

    # Detect repeating tartan stripes along row/col mean luminance projections via FFT peaks.
    luma = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    row_prof = luma.mean(axis=1) - luma.mean()
    col_prof = luma.mean(axis=0) - luma.mean()
    std_l = max(1.0, float(luma.std()))
    # Band-energy ratio in periodic medium frequencies (2..32 cycles/texture) normalized by texture std.
    def _band_strength(prof: np.ndarray) -> float:
        spec = np.abs(np.fft.rfft(prof)) / max(1, len(prof))
        hi = min(len(spec), 36)
        if hi <= 2:
            return 0.0
        peak = float(spec[2:hi].max())
        return peak / std_l

    tartan_strength = max(_band_strength(row_prof), _band_strength(col_prof))
    return {
        "edgeSeamRatio": round(edge_ratio, 3),
        "tartanBandStrength": round(tartan_strength, 3),
    }


def audit_texture(candidate: Path, orig: Path, kind: str, allow_public: bool = False) -> Dict[str, Any]:
    cand_resolved = candidate.resolve()
    if not allow_public and PUBLIC_TEX_DIR in cand_resolved.parents:
        raise RuntimeError(f"Refusing to audit target inside protected public/assets/ws3d/: {cand_resolved}")

    im_o = Image.open(orig)
    im_c = Image.open(candidate)
    arr_o = np.asarray(im_o)
    arr_c = np.asarray(im_c)

    if candidate.name in EXEMPT_SHADER_MASKS or orig.name in EXEMPT_SHADER_MASKS:
        exact_match = im_o.size == im_c.size and im_o.mode == im_c.mode and np.array_equal(arr_c, arr_o)
        return {
            "pass": bool(exact_match),
            "exemptShaderMask": True,
            "kind": kind,
            "candidate": str(candidate),
            "size": list(im_c.size),
            "mode": im_c.mode,
            "failures": [] if exact_match else ["shader_mask_mutated"],
            "warnings": [],
        }

    failures: List[str] = []
    warnings: List[str] = []

    if im_o.size != im_c.size:
        failures.append(f"size_mismatch:{im_c.size}!={im_o.size}")
    if im_o.mode != im_c.mode:
        failures.append(f"mode_mismatch:{im_c.mode}!={im_o.mode}")

    has_alpha = im_c.mode == "RGBA"
    orig_has_alpha = im_o.mode == "RGBA"
    r, g, b = arr_c[:, :, 0], arr_c[:, :, 1], arr_c[:, :, 2]
    vis = (arr_c[:, :, 3] > 0) if has_alpha else np.ones((im_c.height, im_c.width), dtype=bool)
    magenta_px = int(np.sum(vis & (r > 160) & (b > 160) & (g < 100)))
    if magenta_px > 0:
        failures.append(f"magenta_fringe_pixels:{magenta_px}")

    binary_alpha_ratio = 1.0
    alpha_mode = "rgb"
    if has_alpha:
        a = arr_c[:, :, 3]
        binary_alpha_ratio = float(np.mean((a <= 8) | (a >= 247)))
        corner_alpha = int(a[0, 0])
        orig_corner_alpha = int(arr_o[0, 0, 3]) if orig_has_alpha else 0
        orig_bin_ratio = float(np.mean((arr_o[:, :, 3] <= 8) | (arr_o[:, :, 3] >= 247))) if orig_has_alpha else 1.0
        is_orig_splat_alpha = orig_has_alpha and (orig_corner_alpha != 0 or orig_bin_ratio < 0.985)
        if is_orig_splat_alpha:
            alpha_mode = "orig_splat_alpha_preserved"
            if arr_c.shape[:2] == arr_o.shape[:2]:
                max_a_diff = int(np.max(np.abs(a.astype(np.int16) - arr_o[:, :, 3].astype(np.int16))))
                if max_a_diff > 2:
                    failures.append(f"splat_alpha_modified:max_diff={max_a_diff}")
        else:
            alpha_mode = "binary_cutout"
            if corner_alpha != 0:
                failures.append(f"corner_alpha_nonzero:{corner_alpha}")
            if binary_alpha_ratio < 0.992:
                failures.append(f"semi_transparent_edge_halo:{binary_alpha_ratio:.4f}<0.992")

    ignore_black = kind in ("tree", "foliage", "prop")
    orig_luma = compute_fg_luma(arr_o, im_o.mode == "RGBA", ignore_black)
    cand_luma = compute_fg_luma(arr_c, has_alpha, ignore_black)
    luma_ratio = cand_luma / max(12.0, orig_luma)
    min_luma_ratio = 0.62 if kind in ("cliff", "prop", "arch") else 0.70
    if luma_ratio < min_luma_ratio or cand_luma < 36.0:
        failures.append(f"mud_darkness:cand_luma={cand_luma:.1f},orig_luma={orig_luma:.1f},ratio={luma_ratio:.2f}")
    elif luma_ratio > 1.55:
        warnings.append(f"overbright_shift:ratio={luma_ratio:.2f}")

    # Contrast collapse guard: flat monochrome smears fail.
    fg_std = float(arr_c[:, :, :3].astype(np.float32).std())
    if fg_std < 8.0:
        failures.append(f"low_contrast_flat:std={fg_std:.2f}")

    palette_5bit = estimate_palette_colors(arr_c, has_alpha)
    if kind in ("tree", "terrain") and palette_5bit > 420:
        warnings.append(f"high_color_entropy_noisy_ai:colors_5bit={palette_5bit}")

    seam_metrics: Dict[str, float] = {}
    if kind in ("terrain", "cliff"):
        seam_metrics = check_seamless_and_tartan(arr_c)
        if seam_metrics["edgeSeamRatio"] > 2.35:
            failures.append(f"hard_tile_seam_edge:ratio={seam_metrics['edgeSeamRatio']}")
        if seam_metrics["tartanBandStrength"] > 0.36:
            failures.append(f"tartan_grid_stripes:strength={seam_metrics['tartanBandStrength']}")

    return {
        "pass": len(failures) == 0,
        "kind": kind,
        "candidate": str(candidate),
        "size": list(im_c.size),
        "mode": im_c.mode,
        "magentaPixels": magenta_px,
        "origLuma": round(orig_luma, 2),
        "candLuma": round(cand_luma, 2),
        "lumaRatio": round(luma_ratio, 3),
        "fgStd": round(fg_std, 2),
        "colors5Bit": palette_5bit,
        "alphaMode": alpha_mode,
        "binaryAlphaRatio": round(binary_alpha_ratio, 4),
        **seam_metrics,
        "failures": failures,
        "warnings": warnings,
    }


def compute_pixel_art_stats(arr: np.ndarray) -> Dict[str, Any]:
    """Compute foreground eq0 (adjacent exact-color identity), semi-alpha %, and exact colors."""
    has_alpha = arr.ndim == 3 and arr.shape[2] == 4
    rgb = arr[:, :, :3]
    dx0 = np.all(rgb[:, 1:, :] == rgb[:, :-1, :], axis=2)
    dy0 = np.all(rgb[1:, :, :] == rgb[:-1, :, :], axis=2)
    eq0_all = 0.5 * (float(dx0.mean()) + float(dy0.mean()))
    if has_alpha:
        alpha = arr[:, :, 3]
        semi_px = int(np.sum((alpha > 0) & (alpha < 255)))
        semi_pct = 100.0 * semi_px / max(1, int(alpha.size))
        vis = alpha > 0
        vis_x = (alpha[:, 1:] > 0) & (alpha[:, :-1] > 0)
        vis_y = (alpha[1:, :] > 0) & (alpha[:-1, :] > 0)
        parts: List[float] = []
        if np.any(vis_x):
            parts.append(float(dx0[vis_x].mean()))
        if np.any(vis_y):
            parts.append(float(dy0[vis_y].mean()))
        eq0_fg = sum(parts) / len(parts) if parts else 0.0
        vis_rgb = rgb[vis]
        corner_alpha = int(alpha[0, 0])
    else:
        semi_px = 0
        semi_pct = 0.0
        vis = np.ones((arr.shape[0], arr.shape[1]), dtype=bool)
        eq0_fg = eq0_all
        vis_rgb = rgb.reshape(-1, 3)
        corner_alpha = 255

    if len(vis_rgb) > 0:
        packed = (
            (vis_rgb[:, 0].astype(np.uint32) << 16)
            | (vis_rgb[:, 1].astype(np.uint32) << 8)
            | vis_rgb[:, 2].astype(np.uint32)
        )
        unique_colors = int(np.unique(packed).size)
        pure_black_px = int(np.sum(packed == 0))
    else:
        unique_colors = 0
        pure_black_px = 0

    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    magenta_px = int(np.sum(vis & (r > 160) & (b > 160) & (g < 100)))
    return {
        "eq0Fg": round(eq0_fg, 4),
        "eq0All": round(eq0_all, 4),
        "semiAlphaPixels": semi_px,
        "semiAlphaPct": round(semi_pct, 4),
        "uniqueColors": unique_colors,
        "pureBlackPixels": pure_black_px,
        "magentaPixels": magenta_px,
        "cornerAlpha": corner_alpha,
        "fgLuma": round(compute_fg_luma(arr, has_alpha, False), 2),
    }


def _read_glb_accessor(gltf: Dict[str, Any], bin_data: bytes, acc_idx: int) -> np.ndarray:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    cnt = int(acc["count"])
    ctype = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}[acc["componentType"]]
    ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
    elem_size = struct.calcsize(ctype) * ncomp
    stride = bv.get("byteStride", elem_size)
    if stride == elem_size:
        dt = np.dtype("<" + ctype)
        raw = np.frombuffer(bin_data, dtype=dt, count=cnt * ncomp, offset=off).astype(np.float64)
        return raw if ncomp == 1 else raw.reshape(cnt, ncomp)
    out = np.empty((cnt, ncomp), dtype=np.float64)
    fmt = "<" + (ctype * ncomp)
    for i in range(cnt):
        out[i] = struct.unpack_from(fmt, bin_data, off + i * stride)
    return out[:, 0] if ncomp == 1 else out


def _node_local_matrix(node: Dict[str, Any]) -> np.ndarray:
    if "matrix" in node:
        return np.array(node["matrix"], dtype=np.float64).reshape(4, 4).T
    t = node.get("translation", [0.0, 0.0, 0.0])
    r = node.get("rotation", [0.0, 0.0, 0.0, 1.0])
    s = node.get("scale", [1.0, 1.0, 1.0])
    x, y, z, w = float(r[0]), float(r[1]), float(r[2]), float(r[3])
    rot = np.array(
        [
            [1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y - z * w), 2.0 * (x * z + y * w), 0.0],
            [2.0 * (x * y + z * w), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z - x * w), 0.0],
            [2.0 * (x * z - y * w), 2.0 * (y * z + x * w), 1.0 - 2.0 * (x * x + y * y), 0.0],
            [0.0, 0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )
    mat = np.eye(4, dtype=np.float64)
    mat[:3, :3] = rot[:3, :3] * np.array([float(s[0]), float(s[1]), float(s[2])], dtype=np.float64)
    mat[:3, 3] = np.array([float(t[0]), float(t[1]), float(t[2])], dtype=np.float64)
    return mat


def _build_mesh_world_matrices(gltf: Dict[str, Any]) -> Dict[int, List[np.ndarray]]:
    nodes = gltf.get("nodes", [])
    if not nodes:
        return {}
    has_parent = set()
    for n in nodes:
        for ch in n.get("children", []):
            has_parent.add(ch)
    roots = [i for i in range(len(nodes)) if i not in has_parent]
    mesh_mats: Dict[int, List[np.ndarray]] = {}

    def _visit(idx: int, parent_m: np.ndarray) -> None:
        cur_m = parent_m @ _node_local_matrix(nodes[idx])
        if "mesh" in nodes[idx]:
            mesh_mats.setdefault(int(nodes[idx]["mesh"]), []).append(cur_m)
        for ch in nodes[idx].get("children", []):
            _visit(int(ch), cur_m)

    for root in roots:
        _visit(root, np.eye(4, dtype=np.float64))
    return mesh_mats


def audit_dtd_glb(
    glb_path: Path,
    min_tpm: float = 12.0,
    max_tpm: float = 65.0,
    min_eq0: float = 0.50,
    semi_alpha_exempt: Optional[Set[str]] = None,
) -> Dict[str, Any]:
    """Audit a single dtd_*.glb for median TPM (12-65 t/m) and embedded PNG cleanliness."""
    data = glb_path.read_bytes()
    if len(data) < 28 or data[:4] != b"glTF":
        return {"name": glb_path.name, "pass": False, "failures": ["invalid_glb_header"]}
    clen, _ = struct.unpack("<II", data[12:20])
    gltf = json.loads(data[20 : 20 + clen].decode("utf-8"))
    bin_off = 20 + clen + 8
    bin_data = data[bin_off:] if bin_off <= len(data) else b""

    failures: List[str] = []
    img_sizes: Dict[int, Tuple[int, int]] = {}
    embedded_reports: List[Dict[str, Any]] = []
    for idx, img in enumerate(gltf.get("images", [])):
        iname = str(img.get("name", f"img_{idx}"))
        pil_im: Optional[Image.Image] = None
        if "bufferView" in img:
            bv = gltf["bufferViews"][img["bufferView"]]
            raw = bin_data[bv.get("byteOffset", 0) : bv.get("byteOffset", 0) + bv["byteLength"]]
            pil_im = Image.open(io.BytesIO(raw))
        elif "uri" in img and not str(img["uri"]).startswith("data:"):
            ext_p = (glb_path.parent / img["uri"]).resolve()
            if ext_p.exists():
                pil_im = Image.open(ext_p)
        if pil_im is None:
            continue
        img_sizes[idx] = pil_im.size
        arr = np.asarray(pil_im)
        pstats = compute_pixel_art_stats(arr)
        embedded_reports.append(
            {
                "index": idx,
                "name": iname,
                "size": list(pil_im.size),
                "mode": pil_im.mode,
                "eq0Fg": pstats["eq0Fg"],
                "semiAlphaPct": pstats["semiAlphaPct"],
            }
        )
        exempt_semi = semi_alpha_exempt is not None and (
            iname in semi_alpha_exempt or Path(str(img.get("uri", ""))).name in semi_alpha_exempt
        )
        if pstats["semiAlphaPixels"] > 0 and not exempt_semi:
            failures.append(f"embedded_semi_alpha:{iname}={pstats['semiAlphaPct']}%")
        if iname not in DTD_LEGACY_EMBEDDED_EQ0_EXEMPT and pstats["eq0Fg"] < min_eq0:
            failures.append(f"embedded_low_eq0:{iname}={pstats['eq0Fg']}<{min_eq0}")

    mesh_mats = _build_mesh_world_matrices(gltf)
    tpms: List[float] = []
    tri_areas: List[float] = []
    foliage_tpms: List[float] = []
    total_tris = 0
    mats_meta = gltf.get("materials", [])

    for m_idx, mesh in enumerate(gltf.get("meshes", [])):
        transforms = mesh_mats.get(m_idx, [np.eye(4, dtype=np.float64)])
        for prim in mesh.get("primitives", []):
            attrs = prim.get("attributes", {})
            if "POSITION" not in attrs:
                continue
            pos_local = _read_glb_accessor(gltf, bin_data, attrs["POSITION"])
            if "indices" in prim:
                idxs = _read_glb_accessor(gltf, bin_data, prim["indices"]).astype(np.int64)
            else:
                idxs = np.arange(len(pos_local), dtype=np.int64)
            prim_tris = len(idxs) // 3
            total_tris += prim_tris * len(transforms)
            if "TEXCOORD_0" not in attrs or prim_tris == 0:
                continue
            uv = _read_glb_accessor(gltf, bin_data, attrs["TEXCOORD_0"])
            tw, th = 512, 512
            mi = prim.get("material")
            mat_name = ""
            if mi is not None:
                mat_name = str(mats_meta[mi].get("name", "")).lower()
                bct = mats_meta[mi].get("pbrMetallicRoughness", {}).get("baseColorTexture")
                if bct is not None:
                    src = gltf["textures"][bct["index"]].get("source")
                    if src in img_sizes:
                        tw, th = img_sizes[src]
            is_foliage_prim = any(tok in mat_name for tok in ("tree", "bonsai", "canopy"))

            i0 = idxs[0 : prim_tris * 3 : 3]
            i1 = idxs[1 : prim_tris * 3 : 3]
            i2 = idxs[2 : prim_tris * 3 : 3]
            du1 = (uv[i1, 0] - uv[i0, 0]) * tw
            dv1 = (uv[i1, 1] - uv[i0, 1]) * th
            du2 = (uv[i2, 0] - uv[i0, 0]) * tw
            dv2 = (uv[i2, 1] - uv[i0, 1]) * th
            auv = 0.5 * np.abs(du1 * dv2 - du2 * dv1)

            ones = np.ones((len(pos_local), 1), dtype=np.float64)
            pos_h = np.hstack([pos_local, ones])
            for mat4 in transforms:
                pw = (pos_h @ mat4.T)[:, :3]
                e1 = pw[i1] - pw[i0]
                e2 = pw[i2] - pw[i0]
                a3 = 0.5 * np.linalg.norm(np.cross(e1, e2), axis=1)
                valid = (a3 > 1e-8) & (auv > 1e-8)
                if np.any(valid):
                    prim_tpms = np.sqrt(auv[valid] / a3[valid]).tolist()
                    tpms.extend(prim_tpms)
                    tri_areas.extend(a3[valid].tolist())
                    if is_foliage_prim:
                        foliage_tpms.extend(prim_tpms)

    if not tpms:
        failures.append("no_textured_triangles")
        median_tpm = 0.0
        p90_tpm = 0.0
        area_weighted_tpm = 0.0
    else:
        tpm_arr = np.array(tpms, dtype=np.float64)
        area_arr = np.array(tri_areas, dtype=np.float64)
        median_tpm = float(np.median(tpm_arr))
        p90_tpm = float(np.percentile(tpm_arr, 90))
        area_weighted_tpm = float(np.sum(tpm_arr * area_arr) / max(1e-8, float(np.sum(area_arr))))
        if median_tpm < min_tpm or median_tpm > max_tpm:
            failures.append(f"median_tpm_out_of_range:{median_tpm:.1f} not in [{min_tpm},{max_tpm}]")
        if foliage_tpms:
            fol_med = float(np.median(np.array(foliage_tpms, dtype=np.float64)))
            if fol_med < min_tpm or fol_med > max_tpm:
                failures.append(f"foliage_tpm_out_of_range:{fol_med:.1f} not in [{min_tpm},{max_tpm}]")

    return {
        "name": glb_path.name,
        "pass": len(failures) == 0,
        "bytes": glb_path.stat().st_size,
        "tris": total_tris,
        "medianTpm": round(median_tpm, 2),
        "areaWeightedTpm": round(area_weighted_tpm, 2),
        "p90Tpm": round(p90_tpm, 2),
        "embeddedImages": embedded_reports,
        "failures": failures,
    }


def audit_landscape_normals(landscape_glb: Path) -> Dict[str, Any]:
    """Verify landscape.glb has upward normals on terrain/water/seabed and vertical outward normals on Island_CliffRim, size < 5 MB."""
    if not landscape_glb.exists():
        return {"name": landscape_glb.name, "pass": False, "failures": ["missing_landscape_glb"]}
    data = landscape_glb.read_bytes()
    clen, _ = struct.unpack("<II", data[12:20])
    gltf = json.loads(data[20 : 20 + clen].decode("utf-8"))
    bin_data = data[20 + clen + 8 :]
    failures: List[str] = []
    min_ny: Optional[float] = None
    total_tris = 0
    for mesh in gltf.get("meshes", []):
        mname = mesh.get("name", "")
        is_cliff_rim = mname == "Island_CliffRim"
        for prim in mesh.get("primitives", []):
            attrs = prim.get("attributes", {})
            if "indices" in prim:
                total_tris += int(gltf["accessors"][prim["indices"]]["count"]) // 3
            if "NORMAL" not in attrs:
                continue
            nrms = _read_glb_accessor(gltf, bin_data, attrs["NORMAL"])
            if is_cliff_rim:
                max_abs_ny = float(np.max(np.abs(nrms[:, 1])))
                if max_abs_ny > 0.20:
                    failures.append(f"non_vertical_cliff_rim:max_abs_y={max_abs_ny:.4f}")
            else:
                ny = float(np.min(nrms[:, 1]))
                min_ny = ny if min_ny is None else min(min_ny, ny)
    if min_ny is None:
        failures.append("missing_normal_attribute")
    elif min_ny <= 0.0:
        failures.append(f"non_upward_normal:min_y={min_ny:.4f}")
    size_bytes = landscape_glb.stat().st_size
    if size_bytes >= 5 * 1024 * 1024:
        failures.append(f"oversized_landscape:{size_bytes}>=5MB")
    return {
        "name": landscape_glb.name,
        "pass": len(failures) == 0,
        "bytes": size_bytes,
        "tris": total_tris,
        "minNormalY": round(min_ny, 5) if min_ny is not None else None,
        "failures": failures,
    }


def audit_dtd_gate(
    kit_dir: Path,
    zone_dir: Path,
    textures_only: bool = False,
    min_eq0: float = 0.50,
    min_tpm: float = 12.0,
    max_tpm: float = 65.0,
) -> Dict[str, Any]:
    """Run Gate 7 Du Tien Dao HD-2D pixel-art & texel-density gate."""
    tex_dir = kit_dir / "textures"
    mesh_dir = kit_dir / "meshes"
    tex_reports: List[Dict[str, Any]] = []
    all_failures: List[str] = []

    seen_names = set()
    ordered_names = list(DTD_TEXTURE_SPECS.keys())
    if tex_dir.exists():
        for extra in sorted(p.name for p in tex_dir.glob("dtd_*.png")):
            if extra not in DTD_TEXTURE_SPECS:
                ordered_names.append(extra)

    for fname in ordered_names:
        seen_names.add(fname)
        fpath = tex_dir / fname
        spec = DTD_TEXTURE_SPECS.get(fname)
        if not fpath.exists():
            rec = {"name": fname, "pass": False, "failures": ["missing_file"]}
            tex_reports.append(rec)
            all_failures.append(f"tex:{fname}:missing_file")
            continue

        im = Image.open(fpath)
        arr = np.asarray(im)
        pstats = compute_pixel_art_stats(arr)
        failures: List[str] = []

        if spec is not None:
            exp_size, exp_mode, max_colors, is_seamless, cutout_mode = spec
            if im.size != exp_size:
                failures.append(f"size_mismatch:{im.size}!={exp_size}")
            if im.mode != exp_mode:
                failures.append(f"mode_mismatch:{im.mode}!={exp_mode}")
            if pstats["uniqueColors"] > max_colors:
                failures.append(f"too_many_colors:{pstats['uniqueColors']}>{max_colors}")
        else:
            is_seamless = False
            cutout_mode = "cutout" if im.mode == "RGBA" else "opaque"

        if pstats["eq0Fg"] < min_eq0:
            failures.append(f"low_eq0:{pstats['eq0Fg']}<{min_eq0}")
        if pstats["semiAlphaPixels"] > 0:
            failures.append(f"semi_alpha_nonzero:{pstats['semiAlphaPct']}%({pstats['semiAlphaPixels']}px)")
        if pstats["magentaPixels"] > 0:
            failures.append(f"magenta_fringe:{pstats['magentaPixels']}px")
        if pstats["pureBlackPixels"] > 0:
            failures.append(f"pure_black_outline:{pstats['pureBlackPixels']}px")

        if cutout_mode == "cutout":
            if im.mode != "RGBA":
                failures.append("expected_rgba_cutout")
            elif pstats["cornerAlpha"] != 0:
                failures.append(f"corner_alpha_nonzero:{pstats['cornerAlpha']}")
        elif cutout_mode == "arch_q4" and im.mode == "RGBA":
            a = arr[:, :, 3]
            hh, hw = a.shape[0] // 2, a.shape[1] // 2
            if int(a[:hh, :hw].min()) < 255 or int(a[:hh, hw:].min()) < 255 or int(a[hh:, :hw].min()) < 255:
                failures.append("arch_q1_q3_not_fully_opaque")
            q4 = a[hh:, hw:]
            if not (np.any(q4 == 0) and np.any(q4 == 255)):
                failures.append("arch_q4_missing_binary_cutout")

        seam_metrics: Dict[str, float] = {}
        if is_seamless:
            # Evaluate toroidal wrap on art-pixel lattice if image uses exact 2x2 pixel blocks
            # so intra-block zero steps do not halve interior dx/dy and falsely double edgeSeamRatio.
            is_2x2 = (
                arr.shape[0] % 2 == 0
                and arr.shape[1] % 2 == 0
                and np.array_equal(arr[0::2, 0::2, :3], arr[0::2, 1::2, :3])
                and np.array_equal(arr[0::2, 0::2, :3], arr[1::2, 0::2, :3])
                and np.array_equal(arr[0::2, 0::2, :3], arr[1::2, 1::2, :3])
            )
            seam_arr = arr[0::2, 0::2] if is_2x2 else arr
            seam_metrics = check_seamless_and_tartan(seam_arr)
            if seam_metrics["edgeSeamRatio"] > 2.35:
                failures.append(f"hard_tile_seam:{seam_metrics['edgeSeamRatio']}")
            if seam_metrics["tartanBandStrength"] > 0.36:
                failures.append(f"tartan_grid_stripes:{seam_metrics['tartanBandStrength']}")

        rec = {
            "name": fname,
            "pass": len(failures) == 0,
            "size": list(im.size),
            "mode": im.mode,
            **pstats,
            **seam_metrics,
            "failures": failures,
        }
        tex_reports.append(rec)
        for fl in failures:
            all_failures.append(f"tex:{fname}:{fl}")

    glb_reports: List[Dict[str, Any]] = []
    landscape_report: Optional[Dict[str, Any]] = None
    if not textures_only:
        glbs = sorted(mesh_dir.glob("dtd_*.glb"), key=lambda p: p.name) if mesh_dir.exists() else []
        if not glbs:
            all_failures.append("glb:no_dtd_glbs_found")
        for gpath in glbs:
            grec = audit_dtd_glb(gpath, min_tpm=min_tpm, max_tpm=max_tpm, min_eq0=min_eq0)
            glb_reports.append(grec)
            for fl in grec["failures"]:
                all_failures.append(f"glb:{gpath.name}:{fl}")
        landscape_report = audit_landscape_normals(zone_dir / "landscape.glb")
        for fl in landscape_report["failures"]:
            all_failures.append(f"landscape:{fl}")

    return {
        "pass": len(all_failures) == 0,
        "mode": "dtd_gate_textures_only" if textures_only else "dtd_gate_full",
        "thresholds": {"minEq0": min_eq0, "semiAlphaPct": 0.0, "minTpm": min_tpm, "maxTpm": max_tpm},
        "textures": tex_reports,
        "glbs": glb_reports,
        "landscape": landscape_report,
        "failureCount": len(all_failures),
        "failures": all_failures,
    }


def _check_gh_tex_entry(fpath: Path, min_eq0: float) -> Tuple[Dict[str, Any], List[str]]:
    im = Image.open(fpath)
    arr = np.asarray(im)
    pstats = compute_pixel_art_stats(arr)
    failures: List[str] = []
    if pstats["uniqueColors"] > 64:
        failures.append(f"too_many_colors:{pstats['uniqueColors']}>64")
    if pstats["eq0Fg"] < min_eq0:
        failures.append(f"low_eq0:{pstats['eq0Fg']}<{min_eq0}")
    if pstats["semiAlphaPixels"] > 0:
        failures.append(f"semi_alpha_nonzero:{pstats['semiAlphaPct']}%({pstats['semiAlphaPixels']}px)")
    if pstats["magentaPixels"] > 0:
        failures.append(f"magenta_fringe:{pstats['magentaPixels']}px")
    if pstats["pureBlackPixels"] > 0 and not fpath.name.endswith("_emissive.png"):
        failures.append(f"pure_black_outline:{pstats['pureBlackPixels']}px")
    if im.mode == "RGBA" and any(fpath.name.startswith(p) for p in GH_TRANSPARENT_CUTOUT_PREFIXES) and pstats["cornerAlpha"] != 0:
        failures.append(f"corner_alpha_nonzero:{pstats['cornerAlpha']}")
    if fpath.name in ("gh_planter_willow_tree.png", "gh_planter_peach_tree.png", "gh_planter_pine_tree.png", "gh_planter_ginkgo_tree.png", "gh_potted_bonsai.png") and im.mode == "RGBA":
        vis_y, _ = np.nonzero(arr[:, :, 3] > 0)
        if len(vis_y) > 0:
            y0, y1 = int(vis_y.min()), int(vis_y.max())
            h, w = arr.shape[:2]
            trunk_half_w = w * 0.05 if fpath.name == "gh_planter_willow_tree.png" else w * 0.09
            ctrunk = (arr[:, :, 3] > 0) & (np.arange(h)[:, None] >= y0 + int(0.75 * (y1 - y0))) & (np.abs(np.arange(w)[None, :] - w * 0.5) <= trunk_half_w)
            if np.any(ctrunk):
                trgb = arr[ctrunk][:, :3].astype(np.float32) / 255.0
                tluma = 0.2126 * trgb[:, 0] + 0.7152 * trgb[:, 1] + 0.0722 * trgb[:, 2]
                tgr = np.clip((trgb[:, 1] - np.maximum(trgb[:, 0], trgb[:, 2]) * 0.82) / np.maximum(tluma, 0.03), 0.0, 1.0)
                tps = np.minimum(trgb[:, 0], trgb[:, 2] * 1.15) - trgb[:, 1] * 0.78
                leak_leaf = float(np.mean(tgr >= 0.12))
                leak_petal = float(np.mean((tps >= 0.07) & (tluma >= 0.12)))
                if leak_leaf > 0.12 or leak_petal > 0.12:
                    failures.append(f"trunk_season_mask_leak:leaf={leak_leaf:.2f},petal={leak_petal:.2f}")
    seam_metrics: Dict[str, float] = {}
    if fpath.name in GH_SEAMLESS_OPAQUE_TEXTURES:
        is_2x2 = (
            arr.shape[0] % 2 == 0 and arr.shape[1] % 2 == 0
            and np.array_equal(arr[0::2, 0::2, :3], arr[0::2, 1::2, :3])
            and np.array_equal(arr[0::2, 0::2, :3], arr[1::2, 0::2, :3])
            and np.array_equal(arr[0::2, 0::2, :3], arr[1::2, 1::2, :3])
        )
        seam_arr = arr[0::2, 0::2] if is_2x2 else arr
        seam_metrics = check_seamless_and_tartan(seam_arr)
        if seam_metrics["edgeSeamRatio"] > 2.35:
            failures.append(f"hard_tile_seam:{seam_metrics['edgeSeamRatio']}")
        if fpath.name not in GH_TARTAN_EXEMPT_TEXTURES and seam_metrics["tartanBandStrength"] > 0.36:
            failures.append(f"tartan_grid_stripes:{seam_metrics['tartanBandStrength']}")
    rec = {"name": fpath.name, "pass": len(failures) == 0, "size": list(im.size), "mode": im.mode, **pstats, **seam_metrics, "failures": failures}
    return rec, failures


def audit_gh_gate(
    kit_dir: Path,
    zone_dir: Path,
    textures_only: bool = False,
    min_eq0: float = 0.50,
    min_tpm: float = 12.0,
    max_tpm: float = 65.0,
) -> Dict[str, Any]:
    """Run Gia Hung Gate 3 HD-2D pixel-art, 12-65 TPM, externalized GLB, and backdrop gate."""
    tex_dir = kit_dir / "textures"
    mesh_dir = kit_dir / "meshes"
    tex_reports: List[Dict[str, Any]] = []
    all_failures: List[str] = []

    tex_files = sorted(tex_dir.glob("gh_*.png"), key=lambda p: p.name) if tex_dir.exists() else []
    if not tex_files:
        all_failures.append("tex:no_gh_textures_found")
    for fpath in tex_files:
        rec, failures = _check_gh_tex_entry(fpath, min_eq0=min_eq0)
        tex_reports.append(rec)
        for fl in failures:
            all_failures.append(f"tex:{fpath.name}:{fl}")

    glb_reports: List[Dict[str, Any]] = []
    landscape_report: Optional[Dict[str, Any]] = None
    if not textures_only:
        glbs = sorted(mesh_dir.glob("gh_*.glb"), key=lambda p: p.name) if mesh_dir.exists() else []
        if len(glbs) < 34:
            all_failures.append(f"glb:expected_at_least_34_gh_glbs_got_{len(glbs)}")
        total_glb_bytes = sum(g.stat().st_size for g in glbs)
        if total_glb_bytes >= 1200 * 1024:
            all_failures.append(f"glb:total_bytes_exceeds_1200kb:{total_glb_bytes}")
        for gpath in glbs:
            grec = audit_dtd_glb(gpath, min_tpm=min_tpm, max_tpm=max_tpm, min_eq0=min_eq0)
            glb_reports.append(grec)
            for fl in grec["failures"]:
                all_failures.append(f"glb:{gpath.name}:{fl}")
        landscape_report = audit_landscape_normals(zone_dir / "landscape.glb")
        if int(landscape_report.get("bytes", 0)) >= 300 * 1024:
            landscape_report["failures"].append(f"oversized_gh_landscape:{landscape_report.get('bytes')}>=300KB")
            landscape_report["pass"] = False
        for fl in landscape_report["failures"]:
            all_failures.append(f"landscape:{fl}")
        vista_path = zone_dir / "north_vista_parallax.png"
        if not vista_path.exists():
            all_failures.append("backdrop:missing_north_vista_parallax.png")
        else:
            vim = Image.open(vista_path)
            varr = np.asarray(vim)
            if vim.mode != "RGBA" or int(varr[0, 0, 3]) != 0 or int(varr[-1, varr.shape[1] // 2, 3]) < 200:
                all_failures.append("backdrop:invalid_north_vista_parallax_alpha")

    return {
        "pass": len(all_failures) == 0,
        "mode": "gh_gate_textures_only" if textures_only else "gh_gate_full",
        "thresholds": {"minEq0": min_eq0, "semiAlphaPct": 0.0, "minTpm": min_tpm, "maxTpm": max_tpm},
        "textures": tex_reports,
        "glbs": glb_reports,
        "landscape": landscape_report,
        "failureCount": len(all_failures),
        "failures": all_failures,
    }


def _check_x_edge_seam(arr: np.ndarray) -> float:
    """Compute horizontal X-wrap edge seam jump relative to interior column steps."""
    rgb = arr[:, :, :3].astype(np.float32)
    dx_in = float(np.abs(rgb[:, 1:, :] - rgb[:, :-1, :]).mean())
    dx_edge = float(np.abs(rgb[:, 0, :] - rgb[:, -1, :]).mean())
    return round(dx_edge / max(1.0, dx_in), 3)


def _connected_from_mask_seeds(mask: np.ndarray, seeds: List[Tuple[int, int]]) -> np.ndarray:
    """Pure-Python/NumPy 4-connected BFS reachability inside boolean mask."""
    h, w = mask.shape
    vis = np.zeros((h, w), dtype=bool)
    q: deque[Tuple[int, int]] = deque()
    for sy, sx in seeds:
        if 0 <= sy < h and 0 <= sx < w and mask[sy, sx] and not vis[sy, sx]:
            vis[sy, sx] = True
            q.append((sy, sx))
    while q:
        cy, cx = q.popleft()
        if cy > 0 and mask[cy - 1, cx] and not vis[cy - 1, cx]:
            vis[cy - 1, cx] = True
            q.append((cy - 1, cx))
        if cy + 1 < h and mask[cy + 1, cx] and not vis[cy + 1, cx]:
            vis[cy + 1, cx] = True
            q.append((cy + 1, cx))
        if cx > 0 and mask[cy, cx - 1] and not vis[cy, cx - 1]:
            vis[cy, cx - 1] = True
            q.append((cy, cx - 1))
        if cx + 1 < w and mask[cy, cx + 1] and not vis[cy, cx + 1]:
            vis[cy, cx + 1] = True
            q.append((cy, cx + 1))
    return vis


def _check_n_px_rgb_bleed(arr: np.ndarray, fg: np.ndarray, radius_px: int = 4) -> bool:
    """Verify at least radius_px rings outside fg hold non-black sanitized RGB bleed."""
    cur = fg.copy()
    for _ in range(radius_px):
        pad = np.pad(cur, 1, mode="constant", constant_values=False)
        dil = (
            pad[:-2, 1:-1]
            | pad[2:, 1:-1]
            | pad[1:-1, :-2]
            | pad[1:-1, 2:]
            | pad[:-2, :-2]
            | pad[:-2, 2:]
            | pad[2:, :-2]
            | pad[2:, 2:]
        )
        ring = dil & (~cur)
        if np.any(ring) and int(arr[:, :, :3][ring].max(axis=1).min()) < 18:
            return False
        cur = cur | ring
    return True


def _check_sect_kit_tex_entry(
    fpath: Path,
    spec: Tuple[Tuple[int, int], str, int, str, str],
    min_eq0: float,
) -> Tuple[Dict[str, Any], List[str]]:
    exp_size, exp_mode, max_colors, seam_mode, alpha_mode = spec
    if not fpath.exists():
        return {"name": fpath.name, "pass": False, "failures": ["missing_file"]}, ["missing_file"]

    im = Image.open(fpath)
    arr = np.asarray(im)
    pstats = compute_pixel_art_stats(arr)
    failures: List[str] = []

    if im.size != exp_size:
        failures.append(f"size_mismatch:{im.size}!={exp_size}")
    if im.mode != exp_mode:
        failures.append(f"mode_mismatch:{im.mode}!={exp_mode}")
    if pstats["uniqueColors"] > max_colors:
        failures.append(f"too_many_colors:{pstats['uniqueColors']}>{max_colors}")
    if pstats["magentaPixels"] > 0:
        failures.append(f"magenta_fringe:{pstats['magentaPixels']}px")
    if pstats["pureBlackPixels"] > 0 and alpha_mode != "emissive":
        failures.append(f"pure_black_outline:{pstats['pureBlackPixels']}px")
    if pstats["eq0Fg"] < min_eq0:
        failures.append(f"low_eq0:{pstats['eq0Fg']}<{min_eq0}")

    # Clean sanitized RGB bounds on visible pixels (18..248 keeps away from 0 and clipped white).
    vis = (arr[:, :, 3] > 0) if im.mode == "RGBA" else np.ones(arr.shape[:2], dtype=bool)
    if alpha_mode != "emissive" and np.any(vis):
        vrgb = arr[:, :, :3][vis]
        if int(vrgb.min()) < 18 or int(vrgb.max()) > 248:
            failures.append(f"rgb_bounds_unsanitized:[{int(vrgb.min())},{int(vrgb.max())}]")

    if alpha_mode == "cutout":
        if pstats["semiAlphaPixels"] > 0:
            failures.append(f"semi_alpha_nonzero:{pstats['semiAlphaPct']}%({pstats['semiAlphaPixels']}px)")
        if pstats["cornerAlpha"] != 0:
            failures.append(f"corner_alpha_nonzero:{pstats['cornerAlpha']}")
        if im.mode == "RGBA" and not _check_n_px_rgb_bleed(arr, arr[:, :, 3] == 255, radius_px=4):
            failures.append("missing_4px_rgb_bleed")
    elif alpha_mode == "emissive":
        pass
    elif alpha_mode == "taiji_cutout":
        if pstats["semiAlphaPixels"] > 0:
            failures.append(f"semi_alpha_nonzero:{pstats['semiAlphaPct']}%({pstats['semiAlphaPixels']}px)")
        if pstats["cornerAlpha"] != 0:
            failures.append(f"corner_alpha_nonzero:{pstats['cornerAlpha']}")
        if im.mode == "RGBA" and arr.shape[:2] == (512, 512):
            a = arr[:, :, 3]
            if int(a[185:335, 185:335].min()) < 255:
                failures.append(f"taiji_center_fish_transparent:min_a={int(a[185:335, 185:335].min())}")
            bg = a == 0
            border_seeds = (
                [(0, x) for x in range(512)]
                + [(511, x) for x in range(512)]
                + [(y, 0) for y in range(512)]
                + [(y, 511) for y in range(512)]
            )
            ext_bg = _connected_from_mask_seeds(bg, border_seeds)
            enclosed_holes = int(np.sum(bg & (~ext_bg)))
            if enclosed_holes > 0:
                failures.append(f"taiji_enclosed_transparent_holes:{enclosed_holes}px")
            if not _check_n_px_rgb_bleed(arr, a == 255, radius_px=4):
                failures.append("missing_4px_rgb_bleed")
    elif alpha_mode == "cloud_mist":
        if pstats["cornerAlpha"] != 0:
            failures.append(f"corner_alpha_nonzero:{pstats['cornerAlpha']}")
        if pstats["fgLuma"] < 120.0:
            failures.append(f"cloud_too_dark:luma={pstats['fgLuma']}")
        if im.mode == "RGBA":
            a = arr[:, :, 3]
            if int(a[0, 0]) != 0 or int(a[0, -1]) != 0 or int(a[-1, 0]) != 0 or int(a[-1, -1]) != 0:
                failures.append("cloud_corners_not_transparent")
            if int(a[0, :].max()) != 0 or int(a[-1, :].max()) != 0:
                failures.append("cloud_top_or_bottom_border_opaque")
            if float(np.mean(a == 0)) < 0.30 or float(np.mean(a == 255)) < 0.20:
                failures.append("cloud_alpha_coverage_invalid")
            if not np.any((a > 0) & (a < 255)):
                failures.append("cloud_missing_stepped_mist_rim")
            alpha_x_diff = float(np.abs(a[:, 0].astype(np.float32) - a[:, -1].astype(np.float32)).mean())
            if alpha_x_diff > 12.0:
                failures.append(f"cloud_alpha_x_seam:{alpha_x_diff:.2f}")
            if not _check_n_px_rgb_bleed(arr, a > 0, radius_px=4):
                failures.append("missing_4px_rgb_bleed")
    else:
        if pstats["fgLuma"] < 36.0:
            failures.append(f"mud_darkness:luma={pstats['fgLuma']}")

    is_2x2 = (
        arr.shape[0] % 2 == 0
        and arr.shape[1] % 2 == 0
        and np.array_equal(arr[0::2, 0::2, :3], arr[0::2, 1::2, :3])
        and np.array_equal(arr[0::2, 0::2, :3], arr[1::2, 0::2, :3])
        and np.array_equal(arr[0::2, 0::2, :3], arr[1::2, 1::2, :3])
    )
    seam_arr = arr[0::2, 0::2] if is_2x2 else arr
    seam_metrics: Dict[str, float] = {}
    if seam_mode == "xy":
        seam_metrics = check_seamless_and_tartan(seam_arr)
        if seam_metrics["edgeSeamRatio"] > 2.35:
            failures.append(f"hard_tile_seam:{seam_metrics['edgeSeamRatio']}")
        if seam_metrics["tartanBandStrength"] > 0.36:
            failures.append(f"tartan_grid_stripes:{seam_metrics['tartanBandStrength']}")
    elif seam_mode in ("x", "x_atlas4"):
        x_ratio = _check_x_edge_seam(seam_arr)
        seam_metrics = {"xEdgeSeamRatio": x_ratio}
        if x_ratio > 2.35:
            failures.append(f"hard_x_tile_seam:{x_ratio}")
        if seam_mode == "x_atlas4" and arr.shape[0] == 512:
            for band_idx in range(4):
                band = arr[band_idx * 128 : (band_idx + 1) * 128, :, :3].astype(np.float32)
                if float(band.std()) < 8.0:
                    failures.append(f"flat_atlas_band_{band_idx}")

    rec = {
        "name": fpath.name,
        "pass": len(failures) == 0,
        "size": list(im.size),
        "mode": im.mode,
        **pstats,
        **seam_metrics,
        "failures": failures,
    }
    return rec, failures


def _check_sect_vista_entry(zone_slug: str, vista_path: Path) -> Tuple[Dict[str, Any], List[str]]:
    name = f"{zone_slug}/north_vista_parallax.png"
    if not vista_path.exists():
        return {"name": name, "pass": False, "failures": ["missing_file"]}, ["missing_file"]
    im = Image.open(vista_path)
    arr = np.asarray(im)
    pstats = compute_pixel_art_stats(arr)
    failures: List[str] = []
    if im.size != (1024, 256):
        failures.append(f"size_mismatch:{im.size}!=(1024, 256)")
    if im.mode != "RGBA":
        failures.append(f"mode_mismatch:{im.mode}!=RGBA")
    if pstats["magentaPixels"] > 0:
        failures.append(f"magenta_fringe:{pstats['magentaPixels']}px")
    if pstats["pureBlackPixels"] > 0:
        failures.append(f"pure_black_outline:{pstats['pureBlackPixels']}px")
    if pstats["fgLuma"] < 60.0:
        failures.append(f"vista_too_dark:luma={pstats['fgLuma']}")
    if im.mode == "RGBA":
        a = arr[:, :, 3]
        if pstats["cornerAlpha"] != 0 or int(a[0, :].max()) != 0:
            failures.append("vista_top_sky_not_transparent")
        sky_frac = float(np.mean(a <= 8))
        if sky_frac < 0.08 or sky_frac > 0.70:
            failures.append(f"vista_sky_fraction_out_of_range:{sky_frac:.3f}")
        if int(a[-1, arr.shape[1] // 2]) < 200 or float(np.mean(a[-1, :] >= 200)) < 0.85:
            failures.append("vista_bottom_horizon_not_opaque")
        sky_low = a <= 8
        top_seeds = [(0, x) for x in range(arr.shape[1])]
        conn_sky = _connected_from_mask_seeds(sky_low, top_seeds)
        enclosed_sky = int(np.sum(sky_low & (~conn_sky)))
        if enclosed_sky > 0:
            failures.append(f"vista_enclosed_transparent_holes:{enclosed_sky}px")
        h_top = int(arr.shape[0] * 0.28)
        top_rgb = arr[:h_top, :, :3].astype(np.int32)
        top_a = a[:h_top, :]
        top_luma = 0.299 * top_rgb[:, :, 0] + 0.587 * top_rgb[:, :, 1] + 0.114 * top_rgb[:, :, 2]
        unkeyed_sky_shelf = float(
            np.mean((top_a > 200) & (top_luma >= 206.0) & ((top_rgb[:, :, 2] - top_rgb[:, :, 0]) >= 20) & (top_rgb[:, :, 2] >= 218))
        )
        if unkeyed_sky_shelf > 0.015:
            failures.append(f"vista_unkeyed_upper_sky_shelf:{unkeyed_sky_shelf:.3f}")
        vis = a > 0
        if np.any(vis):
            vrgb = arr[:, :, :3][vis]
            if int(vrgb.min()) < 18 or int(vrgb.max()) > 248:
                failures.append(f"rgb_bounds_unsanitized:[{int(vrgb.min())},{int(vrgb.max())}]")
    rec = {"name": name, "pass": len(failures) == 0, "size": list(im.size), "mode": im.mode, **pstats, "failures": failures}
    return rec, failures


def _check_sect_glb_external_and_ground(glb_path: Path) -> List[str]:
    """Verify 0 embedded images, valid ../textures/*.png URIs, <4MB size, and abs(min_y)<0.02."""
    failures: List[str] = []
    size_bytes = glb_path.stat().st_size
    if size_bytes >= 4 * 1024 * 1024:
        failures.append(f"oversized_glb:{size_bytes}>=4MB")
    data = glb_path.read_bytes()
    if len(data) < 28 or data[:4] != b"glTF":
        return failures + ["invalid_glb_header"]
    clen, _ = struct.unpack("<II", data[12:20])
    gltf = json.loads(data[20 : 20 + clen].decode("utf-8"))
    bin_off = 20 + clen + 8
    bin_data = data[bin_off:] if bin_off <= len(data) else b""

    images = gltf.get("images", [])
    if not images:
        failures.append("no_images_referenced")
    for idx, img in enumerate(images):
        if "bufferView" in img:
            failures.append(f"embedded_image_bytes:img_{idx}")
        uri = str(img.get("uri", ""))
        if not uri.startswith("../textures/"):
            failures.append(f"non_external_uri:{uri or f'img_{idx}'}")
        else:
            tex_path = (glb_path.parent / uri).resolve()
            if not tex_path.exists():
                failures.append(f"missing_external_texture:{uri}")

    for mat in gltf.get("materials", []):
        if mat.get("alphaMode") == "BLEND":
            failures.append(f"blend_alpha_mode:{mat.get('name', 'mat')}")

    mesh_mats = _build_mesh_world_matrices(gltf)
    min_y = float("inf")
    all_tris: List[Tuple[np.ndarray, np.ndarray, np.ndarray]] = []
    for m_idx, mesh in enumerate(gltf.get("meshes", [])):
        transforms = mesh_mats.get(m_idx, [np.eye(4, dtype=np.float64)])
        for prim in mesh.get("primitives", []):
            attrs = prim.get("attributes", {})
            if "POSITION" not in attrs:
                continue
            pos_local = _read_glb_accessor(gltf, bin_data, attrs["POSITION"])
            idxs = (
                _read_glb_accessor(gltf, bin_data, prim["indices"]).astype(np.int64)
                if "indices" in prim
                else np.arange(len(pos_local), dtype=np.int64)
            )
            ones = np.ones((len(pos_local), 1), dtype=np.float64)
            pos_h = np.hstack([pos_local, ones])
            for mat4 in transforms:
                pw = (pos_h @ mat4.T)[:, :3]
                if len(pw) > 0:
                    min_y = min(min_y, float(np.min(pw[:, 1])))
                    if glb_path.name in SECT_PASSAGE_REQS:
                        for t in range(0, len(idxs) - 2, 3):
                            all_tris.append((pw[idxs[t]], pw[idxs[t + 1]], pw[idxs[t + 2]]))
    if not math.isfinite(min_y) or abs(min_y) >= 0.02:
        failures.append(f"bad_grounding_min_y:{round(min_y, 4) if math.isfinite(min_y) else None}")

    passage_req = SECT_PASSAGE_REQS.get(glb_path.name)
    if passage_req is not None:
        req_w, req_h = passage_req
        half_w = req_w * 0.5
        xs_ray = np.linspace(-half_w + 0.02, half_w - 0.02, 25)
        ys_ray = np.linspace(0.05, req_h - 0.02, 21)
        blocked_rays = 0
        for rx in xs_ray:
            for ry in ys_ray:
                for a, b_pt, c in all_tris:
                    ax, ay = float(a[0]), float(a[1])
                    bx, by = float(b_pt[0]), float(b_pt[1])
                    cx_p, cy_p = float(c[0]), float(c[1])
                    if abs((bx - ax) * (cy_p - ay) - (by - ay) * (cx_p - ax)) <= 1e-7:
                        continue
                    d0 = (bx - ax) * (ry - ay) - (by - ay) * (rx - ax)
                    d1 = (cx_p - bx) * (ry - by) - (cy_p - by) * (rx - bx)
                    d2 = (ax - cx_p) * (ry - cy_p) - (ay - cy_p) * (rx - cx_p)
                    if (d0 >= -1e-6 and d1 >= -1e-6 and d2 >= -1e-6) or (d0 <= 1e-6 and d1 <= 1e-6 and d2 <= 1e-6):
                        blocked_rays += 1
                        break
        if blocked_rays > 0:
            failures.append(f"blocked_passage_rays:{blocked_rays}")
    return failures


def audit_sect_gate(
    kit_dir: Path,
    zones_root: Path,
    textures_only: bool = False,
    kits_only: bool = False,
    min_eq0: float = 0.50,
    min_tpm: float = 12.0,
    max_tpm: float = 65.0,
) -> Dict[str, Any]:
    """Run Sect Gate 3 HD-2D texture audit (and tl_/vd_ GLBs + 4 zone landscapes when full)."""
    tex_dir = kit_dir / "textures"
    mesh_dir = kit_dir / "meshes"
    tex_reports: List[Dict[str, Any]] = []
    all_failures: List[str] = []

    for fname, spec in SECT_KIT_TEXTURE_SPECS.items():
        fpath = tex_dir / fname
        rec, failures = _check_sect_kit_tex_entry(fpath, spec, min_eq0=min_eq0)
        tex_reports.append(rec)
        for fl in failures:
            all_failures.append(f"tex:{fname}:{fl}")

    for zone_slug in SECT_ZONE_SLUGS:
        vpath = zones_root / zone_slug / "north_vista_parallax.png"
        rec, failures = _check_sect_vista_entry(zone_slug, vpath)
        tex_reports.append(rec)
        for fl in failures:
            all_failures.append(f"vista:{zone_slug}:{fl}")

    glb_reports: List[Dict[str, Any]] = []
    landscape_reports: List[Dict[str, Any]] = []
    if not textures_only:
        expected_names = list(SECT_EXPECTED_TL_GLBS) + list(SECT_EXPECTED_VD_GLBS) + list(SECT_EXPECTED_CM_GLBS)
        for exp_name in expected_names:
            exp_path = mesh_dir / exp_name
            if not exp_path.exists():
                glb_reports.append({"name": exp_name, "pass": False, "tris": 0, "medianTpm": 0.0, "p90Tpm": 0.0, "failures": ["missing_glb"]})
                all_failures.append(f"glb:{exp_name}:missing_glb")

        tl_glbs = sorted(mesh_dir.glob("tl_*.glb"), key=lambda p: p.name) if mesh_dir.exists() else []
        vd_glbs = sorted(mesh_dir.glob("vd_*.glb"), key=lambda p: p.name) if mesh_dir.exists() else []
        cm_glbs = [mesh_dir / n for n in SECT_EXPECTED_CM_GLBS if (mesh_dir / n).exists()]
        for gpath in tl_glbs + vd_glbs + cm_glbs:
            grec = audit_dtd_glb(
                gpath,
                min_tpm=min_tpm,
                max_tpm=max_tpm,
                min_eq0=min_eq0,
                semi_alpha_exempt={"cm_cloud_bank_layer.png"},
            )
            ext_failures = _check_sect_glb_external_and_ground(gpath)
            if ext_failures:
                grec["failures"] = list(grec["failures"]) + ext_failures
                grec["pass"] = False
            glb_reports.append(grec)
            for fl in grec["failures"]:
                all_failures.append(f"glb:{gpath.name}:{fl}")
        if not kits_only:
            for zone_slug in SECT_ZONE_SLUGS:
                lrec = audit_landscape_normals(zones_root / zone_slug / "landscape.glb")
                lrec["name"] = f"{zone_slug}/landscape.glb"
                landscape_reports.append(lrec)
                for fl in lrec["failures"]:
                    all_failures.append(f"landscape:{zone_slug}:{fl}")

    mode = "sect_gate_textures_only" if textures_only else ("sect_gate_kits_only" if kits_only else "sect_gate_full")
    return {
        "pass": len(all_failures) == 0,
        "mode": mode,
        "thresholds": {"minEq0": min_eq0, "minTpm": min_tpm, "maxTpm": max_tpm},
        "textures": tex_reports,
        "glbs": glb_reports,
        "landscape": None,
        "landscapes": landscape_reports,
        "failureCount": len(all_failures),
        "failures": all_failures,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Anti-Slop Pixel Art Linter for 18c-hd2d-environment-art-constitution.md")
    parser.add_argument("--candidate", help="Path to redrawn staged texture PNG")
    parser.add_argument("--orig", help="Path to raw Wandering Sword original PNG")
    parser.add_argument("--kind", choices=["terrain", "cliff", "tree", "foliage", "arch", "prop"])
    parser.add_argument("--allow-public", action="store_true")
    parser.add_argument("--dtd-gate", action="store_true", help="Run Gate 7 Du Tien Dao pixel-art + TPM gate")
    parser.add_argument("--gh-gate", action="store_true", help="Run Gia Hung Gate 3 pixel-art + 12-65 TPM + backdrop gate")
    parser.add_argument("--sect-tex-gate", action="store_true", help="Run Sect Gate 3 15-texture HD-2D audit")
    parser.add_argument("--sect-kit-gate", action="store_true", help="Run Sect Gate 3 textures + all 32 tl_/vd_ GLBs (pre-Stage 4)")
    parser.add_argument("--sect-gate", action="store_true", help="Run Sect Gate 3 textures + tl_/vd_ GLBs + 4 zone landscapes")
    parser.add_argument("--textures-only", action="store_true", help="With --dtd-gate/--gh-gate/--sect-gate, validate PNGs only")
    parser.add_argument("--min-eq0", type=float, default=0.50, help="Minimum foreground eq0 threshold for gate runs")
    parser.add_argument("--kit-dir", type=Path, default=DEFAULT_DTD_KIT_DIR)
    parser.add_argument("--zone-dir", type=Path, default=None)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()

    run_sect_gate = args.sect_gate or args.sect_tex_gate or args.sect_kit_gate
    run_gh_gate = args.gh_gate or (not args.dtd_gate and not run_sect_gate and not args.candidate and not args.orig)
    if args.dtd_gate or run_gh_gate or run_sect_gate:
        if run_sect_gate:
            zones_root = args.zone_dir if args.zone_dir is not None else DEFAULT_ZONES_ROOT
            sect_textures_only = args.textures_only or (args.sect_tex_gate and not args.sect_gate and not args.sect_kit_gate)
            sect_kits_only = args.sect_kit_gate and not args.sect_gate
            report = audit_sect_gate(
                kit_dir=args.kit_dir,
                zones_root=zones_root,
                textures_only=sect_textures_only,
                kits_only=sect_kits_only,
                min_eq0=args.min_eq0,
            )
            title = "Sect Gate 3"
        else:
            zone_dir = args.zone_dir if args.zone_dir is not None else (DEFAULT_GH_ZONE_DIR if run_gh_gate else DEFAULT_DTD_ZONE_DIR)
            gate_fn = audit_gh_gate if run_gh_gate else audit_dtd_gate
            report = gate_fn(
                kit_dir=args.kit_dir,
                zone_dir=zone_dir,
                textures_only=args.textures_only,
                min_eq0=args.min_eq0,
            )
            title = "Gia Hung Gate 3" if run_gh_gate else "DTD Gate"
        if args.json:
            print(json.dumps(report, indent=2))
        else:
            print(f"=== {title} ({report['mode']}) ===")
            for t in report["textures"]:
                st = "PASS" if t["pass"] else "FAIL"
                if "eq0Fg" in t:
                    print(
                        f"  [{st}] {t['name']:36s} {t['size'][0]:4d}x{t['size'][1]:<3d} {t['mode']:4s} "
                        f"colors={t['uniqueColors']:5d} eq0={t['eq0Fg']:.3f} semi={t['semiAlphaPct']:.2f}% "
                        f"luma={t['fgLuma']:5.1f} fail={t['failures']}"
                    )
                else:
                    print(f"  [{st}] {t['name']:36s} fail={t['failures']}")
            if report["glbs"]:
                print("--- GLBs (median TPM target: 12-65 t/m) ---")
                for g in report["glbs"]:
                    st = "PASS" if g["pass"] else "FAIL"
                    print(
                        f"  [{st}] {g['name']:30s} tris={g['tris']:5d} median_tpm={g['medianTpm']:6.1f} "
                        f"p90={g['p90Tpm']:6.1f} fail={g['failures']}"
                    )
            if report["landscape"] is not None:
                lr = report["landscape"]
                st = "PASS" if lr["pass"] else "FAIL"
                print(
                    f"  [{st}] {lr['name']:30s} tris={lr.get('tris', 0):5d} "
                    f"min_ny={lr.get('minNormalY')} fail={lr['failures']}"
                )
            for lr in report.get("landscapes", []):
                st = "PASS" if lr["pass"] else "FAIL"
                print(
                    f"  [{st}] {lr['name']:30s} tris={lr.get('tris', 0):5d} "
                    f"min_ny={lr.get('minNormalY')} fail={lr['failures']}"
                )
            overall = "PASS" if report["pass"] else "FAIL"
            print(f"RESULT: [{overall}] failures={report['failureCount']}")
        if not report["pass"]:
            sys.exit(1)
        return

    if not args.candidate or not args.orig or not args.kind:
        parser.error("--candidate, --orig, and --kind are required unless --dtd-gate is set")

    report = audit_texture(Path(args.candidate), Path(args.orig), args.kind, allow_public=args.allow_public)
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        status = "PASS" if report["pass"] else "FAIL"
        print(f"[{status}] {Path(args.candidate).name} ({args.kind}) luma={report['candLuma']}/{report['origLuma']} failures={report['failures']}")
    if not report["pass"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
