#!/usr/bin/env python3
"""
Step 1 Builder: 18C Textures, North Parallax Vistas, and 5 Bespoke Signature Hero Assets
for Quan Dao So Cap (`road_so_cap_giang_nam`) and Lac Duong Thanh (`town_lac_duong`).

Generates:
  Textures (public/assets/ws3d/original_kits/core_song_ming/textures/):
    - ld_peony_foliage.png (256x256 RGBA, pixel-snapped cutout, 0 magenta, 0 semi-alpha)
  Vistas (1024x256 RGBA, sky flood-fill cutout, opaque base):
    - public/assets/ws3d/original_zones/road_so_cap_giang_nam/north_vista_parallax.png
    - public/assets/ws3d/original_zones/town_lac_duong/north_vista_parallax.png
  Meshes (public/assets/ws3d/original_kits/core_song_ming/meshes/):
    - rd_roadside_tea_canopy.glb
    - rd_imperial_milestone.glb
    - ld_imperial_yamen_hall.glb
    - ld_grand_paifang_arch.glb
    - ld_peony_planter.glb
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

REPO_ROOT = Path(__file__).resolve().parents[2]
BRAIN_ARTIFACTS_DIR = Path(r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872")
MASTERS_DIR = REPO_ROOT / "art-source" / "beta_maps_18c_masters"
KIT_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "original_kits" / "core_song_ming"
TEX_DIR = KIT_DIR / "textures"
MESH_DIR = KIT_DIR / "meshes"
MANIFEST_PATH = KIT_DIR / "kit_manifest.json"

VISTA_ROAD_OUT = REPO_ROOT / "public" / "assets" / "ws3d" / "original_zones" / "road_so_cap_giang_nam" / "north_vista_parallax.png"
VISTA_LAC_DUONG_OUT = REPO_ROOT / "public" / "assets" / "ws3d" / "original_zones" / "town_lac_duong" / "north_vista_parallax.png"
DEFAULT_SHEET_OUT = BRAIN_ARTIFACTS_DIR / "scratch" / "beta_18c_hero_sheet.png"
DEFAULT_BLENDER = Path(r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe")

MASTER_SOURCES = {
    "road_so_cap_north_vista.jpg": BRAIN_ARTIFACTS_DIR / "road_so_cap_north_vista_1797029027121.jpg",
    "lac_duong_north_vista.jpg": BRAIN_ARTIFACTS_DIR / "lac_duong_north_vista_1797029029660.jpg",
    "ld_peony_foliage_master.jpg": BRAIN_ARTIFACTS_DIR / "ld_peony_foliage_master_1797029023226.jpg",
}

# UV subrects inside existing core_song_ming textures (Blender space: V=1 top, V=0 bottom)
UV_WALNUT_PILLAR = (0.008, 0.758, 0.492, 0.992)
UV_WALNUT_BEAM = (0.008, 0.508, 0.492, 0.742)
UV_WINDOW_GLOW = (0.508, 0.508, 0.742, 0.992)
UV_DOOR_LATTICE = (0.758, 0.508, 0.992, 0.992)
UV_PLANK_FLOOR = (0.008, 0.008, 0.492, 0.242)
UV_BALUSTRADE = (0.508, 0.258, 0.992, 0.492)
UV_DTD_STONE_BRICK = (0.008, 0.285, 0.492, 0.492)
UV_DTD_DARK_PLANK = (0.508, 0.285, 0.742, 0.540)
UV_DTD_ROOF = (0.008, 0.512, 0.492, 0.992)
UV_CRIMSON_UPPER = (0.02, 0.52, 0.98, 0.98)
UV_CRIMSON_BASE = (0.02, 0.02, 0.98, 0.48)
UV_LANTERN_BODY = (3.0 / 128.0, 1.0 - 30.0 / 128.0, 29.0 / 128.0, 1.0 - 2.0 / 128.0)

HERO_SPECS: Dict[str, Dict[str, Any]] = {
    "rd_roadside_tea_canopy.glb": {"category": "building", "reusable_12maps": True, "double_sided": ("cl_camp_shed_cloth.png",)},
    "rd_imperial_milestone.glb": {"category": "prop", "reusable_12maps": True, "double_sided": ()},
    "ld_imperial_yamen_hall.glb": {"category": "building", "reusable_12maps": True, "double_sided": ("gh_market_props_atlas.png",)},
    "ld_grand_paifang_arch.glb": {"category": "building", "reusable_12maps": True, "double_sided": ()},
    "ld_peony_planter.glb": {"category": "prop_or_flora", "reusable_12maps": True, "double_sided": ("ld_peony_foliage.png",)},
}


def resolve_blender_exe(cli_arg: Optional[str] = None) -> Path:
    if cli_arg:
        return Path(cli_arg)
    if DEFAULT_BLENDER.exists():
        return DEFAULT_BLENDER
    which_bl = shutil.which("blender")
    if which_bl:
        return Path(which_bl)
    raise FileNotFoundError("Blender 5.2 not found")


def _sync_masters() -> None:
    MASTERS_DIR.mkdir(parents=True, exist_ok=True)
    for local_name, src in MASTER_SOURCES.items():
        dst = MASTERS_DIR / local_name
        if src.exists():
            shutil.copy2(src, dst)
        elif not dst.exists():
            raise FileNotFoundError(f"Missing master artwork: {src} or {dst}")


def _sanitize_rgb(arr: Any) -> Any:
    import numpy as np

    out = arr.astype(np.int32).copy()
    out = np.clip(out, 20, 244)
    mag = (out[:, :, 0] >= 225) & (out[:, :, 1] <= 35) & (out[:, :, 2] >= 225)
    out[mag, 1] = 52
    return out.astype(np.uint8)


def _dilate_opaque_rgb(rgb_arr: Any, fg_mask: Any, steps: int = 8) -> Any:
    import numpy as np

    h, w, _ = rgb_arr.shape
    out = rgb_arr.astype(np.float32).copy()
    known = fg_mask.copy()
    for _ in range(steps):
        if np.all(known):
            break
        acc = np.zeros_like(out)
        cnt = np.zeros((h, w), dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sy0, sy1 = max(0, -dy), h - max(0, dy)
            sx0, sx1 = max(0, -dx), w - max(0, dx)
            dy0, dy1 = max(0, dy), h - max(0, -dy)
            dx0, dx1 = max(0, dx), w - max(0, -dx)
            m = known[sy0:sy1, sx0:sx1]
            acc[dy0:dy1, dx0:dx1][m] += out[sy0:sy1, sx0:sx1][m]
            cnt[dy0:dy1, dx0:dx1][m] += 1.0
        upd = (~known) & (cnt > 0)
        if not np.any(upd):
            break
        out[upd] = acc[upd] / cnt[upd, None]
        known[upd] = True
    return np.clip(out, 0, 255).astype(np.uint8)


def build_peony_foliage_texture(src_path: Path, out_path: Path) -> None:
    """Pixel-snap 128->256 cutout sprite with solid #ff00ff background flood-fill removal."""
    import numpy as np
    from PIL import Image
    from scipy import ndimage

    raw = np.asarray(Image.open(src_path).convert("RGB"), dtype=np.float32)
    h, w, _ = raw.shape
    r, g, b = raw[:, :, 0], raw[:, :, 1], raw[:, :, 2]

    # Identify magenta chroma background connected to borders so zero enclosed interior pixels drop
    mag_cand = (r >= 175.0) & (b >= 175.0) & (g <= 95.0) & ((r + b - 2.0 * g) >= 190.0)
    lbl, _ = ndimage.label(mag_cand)
    border_ids = set(np.unique(lbl[0, :])) | set(np.unique(lbl[-1, :])) | set(np.unique(lbl[:, 0])) | set(np.unique(lbl[:, -1]))
    border_ids.discard(0)
    bg = np.isin(lbl, list(border_ids)) if border_ids else np.zeros((h, w), dtype=bool)

    # Despill immediate 1px boundary around peony silhouettes where magenta bleed occurred
    pad_bg = np.pad(bg, 1, mode="constant", constant_values=False)
    fringe = (~bg) & (pad_bg[:-2, 1:-1] | pad_bg[2:, 1:-1] | pad_bg[1:-1, :-2] | pad_bg[1:-1, 2:])
    rgb_clean = raw.copy()
    fringe_mag = fringe & (rgb_clean[:, :, 0] > 140.0) & (rgb_clean[:, :, 2] > 130.0) & (rgb_clean[:, :, 1] < 110.0)
    # Darken fringe magenta spill subtly toward olive stem tone
    rgb_clean[fringe_mag, 0] *= 0.45
    rgb_clean[fringe_mag, 2] *= 0.40
    rgb_clean[fringe_mag, 1] = np.clip(rgb_clean[fringe_mag, 1] * 0.85 + 24.0, 20.0, 200.0)

    # Quantize & snap at 128x128 resolution, then upscale 2x NEAREST -> crisp 256x256 2x2 texels
    bg_small = np.asarray(
        Image.fromarray(np.where(bg, 255, 0).astype(np.uint8), "L").resize((128, 128), Image.Resampling.BILINEAR),
        dtype=np.uint8,
    ) >= 128
    fg_small = ~bg_small
    dilated_small = _dilate_opaque_rgb(
        np.asarray(Image.fromarray(np.clip(rgb_clean, 0, 255).astype(np.uint8), "RGB").resize((128, 128), Image.Resampling.BOX), dtype=np.uint8),
        fg_small,
        steps=6,
    )
    q_small = np.asarray(
        Image.fromarray(dilated_small, "RGB").quantize(colors=40, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB"),
        dtype=np.uint8,
    ).copy()
    # Purge any remaining purplish/magenta hue on opaque foreground pixels
    rr, gg, bb = q_small[:, :, 0].astype(np.int32), q_small[:, :, 1].astype(np.int32), q_small[:, :, 2].astype(np.int32)
    purp = fg_small & (rr > 150) & (bb > 145) & (gg < 105)
    q_small[purp, 2] = np.minimum(q_small[purp, 2], 88)
    q_small = _sanitize_rgb(q_small)

    alpha_small = np.where(fg_small, 255, 0).astype(np.uint8)
    rgba_small = np.dstack([q_small, alpha_small])
    out_im = Image.fromarray(rgba_small, "RGBA").resize((256, 256), Image.Resampling.NEAREST)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_im.save(out_path, optimize=True)


def build_north_vista(src_path: Path, out_path: Path, crop_top_frac: float = 0.24) -> None:
    """Crop panoramic vista to 1024x256 RGBA, flood-filling flat ice-blue sky cleanly."""
    import numpy as np
    from PIL import Image
    from scipy import ndimage

    src = np.asarray(Image.open(src_path).convert("RGB"), dtype=np.float32)
    h_raw, w_raw, _ = src.shape
    y0 = int(round(h_raw * crop_top_frac))
    cropped = src[y0:, :, :]
    h, w, _ = cropped.shape

    sm = ndimage.uniform_filter(cropped, size=(3, 3, 1))
    r, g, b = sm[:, :, 0], sm[:, :, 1], sm[:, :, 2]
    luma = 0.299 * r + 0.587 * g + 0.114 * b
    # Ice-blue / pale studio sky connected to row 0: bright blue channel dominant & smooth gradient
    sky_cand = (
        (luma >= 204.0)
        & (b >= 216.0)
        & ((b - r) >= 4.0)
        & (np.minimum(np.minimum(r, g), b) >= 194.0)
    )

    lbl, _ = ndimage.label(sky_cand)
    top_ids = np.unique(lbl[0, :])
    top_ids = top_ids[top_ids > 0]
    sky = np.isin(lbl, top_ids) if len(top_ids) > 0 else np.zeros((h, w), dtype=bool)

    fg_lbl, nfg = ndimage.label(~sky)
    if nfg > 0:
        cnts = np.bincount(fg_lbl.ravel())
        tiny = np.where((cnts > 0) & (cnts <= 140))[0]
        tiny = tiny[tiny != 0]
        if len(tiny) > 0:
            sky = sky | np.isin(fg_lbl, tiny)

    s_lbl, _ = ndimage.label(sky)
    s_top = np.unique(s_lbl[0, :])
    s_top = s_top[s_top > 0]
    sky = np.isin(s_lbl, s_top) if len(s_top) > 0 else sky

    alpha = np.where(sky, 0.0, 255.0).astype(np.float32)
    out_rgb = _dilate_opaque_rgb(np.clip(cropped, 0, 255).astype(np.uint8), ~sky, steps=6)

    w_out, h_out = 1024, 256
    rgb_out = np.asarray(
        Image.fromarray(out_rgb, "RGB").resize((w_out, h_out), Image.Resampling.LANCZOS),
        dtype=np.uint8,
    )
    alpha_small = np.asarray(
        Image.fromarray(alpha.astype(np.uint8), "L").resize((w_out, h_out), Image.Resampling.BILINEAR),
        dtype=np.uint8,
    )
    # Snap strictly binary alpha (0 or 255) so semiAlphaPixels == 0 and no white rim halos remain
    alpha_u8 = np.where(alpha_small >= 148, 255, 0).astype(np.uint8)
    alpha_u8[0, :] = 0
    alpha_u8[-1, :] = 255

    # Seal any enclosed sky holes below mountain ridges
    a_lbl, _ = ndimage.label(alpha_u8 == 0)
    a_top = np.unique(a_lbl[0, :])
    a_top = a_top[a_top > 0]
    bad_holes = (alpha_u8 == 0) & (~np.isin(a_lbl, a_top))
    if np.any(bad_holes):
        alpha_u8[bad_holes] = 255

    rgb_clean = _sanitize_rgb(_dilate_opaque_rgb(rgb_out, alpha_u8 > 0, steps=6))
    out_rgba = np.zeros((h_out, w_out, 4), dtype=np.uint8)
    vis = alpha_u8 > 0
    out_rgba[vis, :3] = rgb_clean[vis]
    out_rgba[:, :, 3] = alpha_u8
    out_rgba[0, :] = [0, 0, 0, 0]
    out_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(out_rgba, "RGBA").save(out_path, optimize=True)


def run_stage1_textures() -> None:
    _sync_masters()
    build_peony_foliage_texture(MASTERS_DIR / "ld_peony_foliage_master.jpg", TEX_DIR / "ld_peony_foliage.png")
    build_north_vista(MASTERS_DIR / "road_so_cap_north_vista.jpg", VISTA_ROAD_OUT, crop_top_frac=0.22)
    build_north_vista(MASTERS_DIR / "lac_duong_north_vista.jpg", VISTA_LAC_DUONG_OUT, crop_top_frac=0.26)
    print(f"[Textures] Built ld_peony_foliage.png, {VISTA_ROAD_OUT}, and {VISTA_LAC_DUONG_OUT}")


# ---------------------------------------------------------------------------
# Blender Worker Mode (builds 5 clean 18C meshes + externalizes textures)
# ---------------------------------------------------------------------------

def run_blender_hero_worker(out_info_json: Path) -> None:
    import bpy
    import bmesh
    from mathutils import Vector

    def clear() -> None:
        bpy.ops.wm.read_factory_settings(use_empty=True)

    def make_mat(
        name: str,
        tex_name: str,
        *,
        alpha_clip: bool = False,
        double_sided: bool = False,
        roughness: float = 0.88,
        emissive_tex: Optional[str] = None,
        emissive_strength: float = 0.0,
    ) -> bpy.types.Material:
        m = bpy.data.materials.new(name=name)
        m.use_nodes = True
        m.use_backface_culling = not double_sided
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Roughness"].default_value = roughness
        tex = nt.nodes.new("ShaderNodeTexImage")
        img = bpy.data.images.load(str(TEX_DIR / tex_name), check_existing=True)
        img.name = Path(tex_name).stem
        tex.image = img
        tex.interpolation = "Closest"
        tex.extension = "CLIP" if alpha_clip else "REPEAT"
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha_clip:
            gate = nt.nodes.new("ShaderNodeMath")
            gate.operation = "GREATER_THAN"
            gate.inputs[1].default_value = 0.5
            nt.links.new(tex.outputs["Alpha"], gate.inputs[0])
            nt.links.new(gate.outputs[0], bsdf.inputs["Alpha"])
        if emissive_tex and emissive_strength > 0.0:
            etex = nt.nodes.new("ShaderNodeTexImage")
            eimg = bpy.data.images.load(str(TEX_DIR / emissive_tex), check_existing=True)
            eimg.name = Path(emissive_tex).stem
            etex.image = eimg
            etex.interpolation = "Closest"
            etex.extension = "CLIP" if alpha_clip else "REPEAT"
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = emissive_strength
            if "Emission Color" in bsdf.inputs:
                nt.links.new(etex.outputs["Color"], bsdf.inputs["Emission Color"])
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return m

    class MeshCraft:
        def __init__(self, mats: Sequence[Tuple[str, bpy.types.Material, int]]) -> None:
            self.bm = bmesh.new()
            self.uv = self.bm.loops.layers.uv.new("UVMap")
            self.mats = [m for _, m, _ in mats]
            self.key_idx = {k: i for i, (k, _, _) in enumerate(mats)}
            self.tex_sizes = {k: sz for k, _, sz in mats}

        def quad(self, pts: Sequence[Tuple[float, float, float]], uvs: Sequence[Tuple[float, float]], mkey: str) -> None:
            verts = [self.bm.verts.new(p) for p in pts]
            try:
                f = self.bm.faces.new(verts)
            except ValueError:
                return
            f.material_index = self.key_idx[mkey]
            f.smooth = False
            for loop, uv in zip(f.loops, uvs):
                loop[self.uv].uv = uv

        def tri(self, pts: Sequence[Tuple[float, float, float]], uvs: Sequence[Tuple[float, float, float]], mkey: str) -> None:
            verts = [self.bm.verts.new(p) for p in pts]
            try:
                f = self.bm.faces.new(verts)
            except ValueError:
                return
            f.material_index = self.key_idx[mkey]
            f.smooth = False
            for loop, uv in zip(f.loops, uvs):
                loop[self.uv].uv = uv

        def subrect_box(
            self,
            cx: float,
            cy: float,
            z0: float,
            sx: float,
            sy: float,
            sz: float,
            mkey: str,
            uv_rect: Tuple[float, float, float, float],
            *,
            rot_z: float = 0.0,
            rot_x: float = 0.0,
            rot_y: float = 0.0,
            target_tpm: float = 34.0,
            stretch: bool = False,
        ) -> None:
            hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
            cz = z0 + hz
            local = [
                (-hx, -hy, -hz), (+hx, -hy, -hz), (+hx, +hy, -hz), (-hx, +hy, -hz),
                (-hx, -hy, +hz), (+hx, -hy, +hz), (+hx, +hy, +hz), (-hx, +hy, +hz),
            ]
            from mathutils import Euler
            em = Euler((rot_x, rot_y, rot_z), "XYZ").to_matrix()
            xf = [tuple((em @ Vector(p)) + Vector((cx, cy, cz))) for p in local]
            u0, v0, u1, v1 = uv_rect
            du, dv = u1 - u0, v1 - v0
            uc, vc = 0.5 * (u0 + u1), 0.5 * (v0 + v1)
            ts = float(self.tex_sizes[mkey])
            for idxs, wl, hl in (
                ((3, 2, 1, 0), sx, sy),
                ((4, 5, 6, 7), sx, sy),
                ((0, 1, 5, 4), sx, sz),
                ((2, 3, 7, 6), sx, sz),
                ((1, 2, 6, 5), sy, sz),
                ((3, 0, 4, 7), sy, sz),
            ):
                if stretch:
                    su0, sv0, su1, sv1 = u0, v0, u1, v1
                else:
                    rw = min(du, max(0.03 * du, wl * target_tpm / ts))
                    rh = min(dv, max(0.03 * dv, hl * target_tpm / ts))
                    su0, sv0 = max(u0, uc - 0.5 * rw), max(v0, vc - 0.5 * rh)
                    su1, sv1 = su0 + rw, sv0 + rh
                self.quad([xf[i] for i in idxs], [(su0, sv0), (su1, sv0), (su1, sv1), (su0, sv1)], mkey)

        def tiled_box(
            self,
            cx: float,
            cy: float,
            z0: float,
            sx: float,
            sy: float,
            sz: float,
            mkey: str,
            uv_rect: Tuple[float, float, float, float],
            *,
            target_tpm: float = 32.0,
            rot_z: float = 0.0,
        ) -> None:
            hx, hy = sx * 0.5, sy * 0.5
            z1 = z0 + sz
            cr, sr = math.cos(rot_z), math.sin(rot_z)
            corners = [
                (-hx, -hy, z0), (+hx, -hy, z0), (+hx, +hy, z0), (-hx, +hy, z0),
                (-hx, -hy, z1), (+hx, -hy, z1), (+hx, +hy, z1), (-hx, +hy, z1),
            ]
            xf = [(cx + x * cr - y * sr, cy + x * sr + y * cr, z) for (x, y, z) in corners]
            u0, v0, u1, v1 = uv_rect
            du, dv = u1 - u0, v1 - v0
            ts = float(self.tex_sizes[mkey])
            uv_per_m = target_tpm / ts
            for idxs, wl, hl in (
                ((3, 2, 1, 0), sx, sy),
                ((4, 5, 6, 7), sx, sy),
                ((0, 1, 5, 4), sx, sz),
                ((2, 3, 7, 6), sx, sz),
                ((1, 2, 6, 5), sy, sz),
                ((3, 0, 4, 7), sy, sz),
            ):
                rw = wl * uv_per_m
                rh = hl * uv_per_m
                nx = max(1, int(math.ceil(rw / du)))
                ny = max(1, int(math.ceil(rh / dv)))
                seg_u = rw / nx
                seg_v = rh / ny
                p_bl, p_br, p_tr, p_tl = xf[idxs[0]], xf[idxs[1]], xf[idxs[2]], xf[idxs[3]]
                for ix in range(nx):
                    ax0, ax1 = ix / nx, (ix + 1) / nx
                    for iy in range(ny):
                        ay0, ay1 = iy / ny, (iy + 1) / ny
                        def interp(ax: float, ay: float) -> Tuple[float, float, float]:
                            bx = p_bl[0] * (1 - ax) + p_br[0] * ax
                            by = p_bl[1] * (1 - ax) + p_br[1] * ax
                            bz = p_bl[2] * (1 - ax) + p_br[2] * ax
                            tx = p_tl[0] * (1 - ax) + p_tr[0] * ax
                            ty = p_tl[1] * (1 - ax) + p_tr[1] * ax
                            tz = p_tl[2] * (1 - ax) + p_tr[2] * ax
                            return (bx * (1 - ay) + tx * ay, by * (1 - ay) + ty * ay, bz * (1 - ay) + tz * ay)
                        self.quad(
                            [interp(ax0, ay0), interp(ax1, ay0), interp(ax1, ay1), interp(ax0, ay1)],
                            [(u0, v0), (u0 + seg_u, v0), (u0 + seg_u, v0 + seg_v), (u0, v0 + seg_v)],
                            mkey,
                        )

        def pitched_roof(
            self,
            cx: float,
            cy: float,
            z_eave: float,
            half_x: float,
            half_y: float,
            ridge_hx: float,
            rise: float,
            mkey: str,
            uv_rect: Tuple[float, float, float, float],
            beam_key: str,
            beam_uv: Tuple[float, float, float, float],
            flare: float = 0.24,
        ) -> None:
            ts = (0.0, 0.35, 0.70, 1.0)
            cs = (-1.0, -0.5, 0.0, 0.5, 1.0)
            y_m = [half_y * (1.0 - t) for t in ts]
            x_e = [half_x * (1.0 - t) + ridge_hx * t for t in ts]
            du_r = uv_rect[2] - uv_rect[0]
            dv_r = uv_rect[3] - uv_rect[1]

            def pt(sy: float, j: int, i: int) -> Tuple[float, float, float]:
                c = cs[j]
                zf = flare * ((1.0 - ts[i]) ** 1.6) * (abs(c) ** 1.65)
                return (cx + c * x_e[i], cy + sy * y_m[i], z_eave + rise * (ts[i] ** 1.32) + zf)

            for sy in (-1.0, +1.0):
                for i in range(3):
                    v0_r = uv_rect[1] + (i / 3.0) * dv_r
                    v1_r = uv_rect[1] + ((i + 1) / 3.0) * dv_r
                    for j in range(4):
                        p00, p10, p11, p01 = pt(sy, j, i), pt(sy, j + 1, i), pt(sy, j + 1, i + 1), pt(sy, j, i + 1)
                        u0_r = uv_rect[0] + (j % 2) * (0.5 * du_r)
                        u1_r = u0_r + 0.48 * du_r
                        q = [p00, p10, p11, p01] if sy < 0 else [p10, p00, p01, p11]
                        self.quad(q, [(u0_r, v0_r), (u1_r, v0_r), (u1_r, v1_r), (u0_r, v1_r)], mkey)
            for side, jc in ((-1.0, 0), (+1.0, 4)):
                for i in range(3):
                    v0_r = uv_rect[1] + (i / 3.0) * dv_r
                    v1_r = uv_rect[1] + ((i + 1) / 3.0) * dv_r
                    pf0, pb0 = pt(-1.0, jc, i), pt(+1.0, jc, i)
                    pf1, pb1 = pt(-1.0, jc, i + 1), pt(+1.0, jc, i + 1)
                    u0_r, u1_r = uv_rect[0], uv_rect[2] - 0.04 * du_r
                    if i < 2:
                        pts = [pf0, pb0, pb1, pf1] if side > 0 else [pb0, pf0, pf1, pb1]
                        self.quad(pts, [(u0_r, v0_r), (u1_r, v0_r), (u1_r, v1_r), (u0_r, v1_r)], mkey)
                    else:
                        pts = [pf0, pb0, pf1] if side > 0 else [pb0, pf0, pf1]
                        self.tri(pts, [(u0_r, v0_r), (u1_r, v0_r), (0.5 * (u0_r + u1_r), v1_r)], mkey)
            self.tiled_box(cx, cy, z_eave + rise - 0.06, ridge_hx * 2.0 + 0.20, 0.26, 0.22, mkey, uv_rect, target_tpm=32.0)
            self.subrect_box(cx, cy, z_eave - 0.08, half_x * 1.90, half_y * 1.90, 0.08, beam_key, beam_uv, target_tpm=32.0)

        def export_glb(self, name: str) -> Dict[str, Any]:
            bmesh.ops.triangulate(self.bm, faces=self.bm.faces[:])
            xs = [v.co.x for v in self.bm.verts]
            ys = [v.co.y for v in self.bm.verts]
            zs = [v.co.z for v in self.bm.verts]
            cx = 0.5 * (min(xs) + max(xs))
            cy = 0.5 * (min(ys) + max(ys))
            mz = min(zs)
            for v in self.bm.verts:
                v.co.x -= cx
                v.co.y -= cy
                v.co.z -= mz

            mesh = bpy.data.meshes.new(name.replace(".glb", ""))
            self.bm.to_mesh(mesh)
            self.bm.free()
            for mat in self.mats:
                mesh.materials.append(mat)
            ob = bpy.data.objects.new(name.replace(".glb", ""), mesh)
            bpy.context.collection.objects.link(ob)

            bpy.ops.object.select_all(action="DESELECT")
            ob.select_set(True)
            bpy.context.view_layer.objects.active = ob

            out_path = MESH_DIR / name
            tmp_path = out_path.with_suffix(".raw.glb")
            bpy.ops.export_scene.gltf(
                filepath=str(tmp_path),
                use_selection=True,
                export_format="GLB",
                export_texcoords=True,
                export_normals=True,
                export_materials="EXPORT",
                export_yup=True,
                export_apply=True,
            )
            _externalize_glb(tmp_path, out_path, HERO_SPECS[name]["double_sided"])
            tmp_path.unlink(missing_ok=True)

            xs2 = [v.co.x for v in ob.data.vertices]
            ys2 = [v.co.y for v in ob.data.vertices]
            zs2 = [v.co.z for v in ob.data.vertices]
            return {
                "name": name,
                "category": HERO_SPECS[name]["category"],
                "reusable_12maps": HERO_SPECS[name]["reusable_12maps"],
                "tris": len(ob.data.polygons),
                "dims_m": [round(max(xs2) - min(xs2), 3), round(max(zs2) - min(zs2), 3), round(max(ys2) - min(ys2), 3)],
                "file_kb": round(out_path.stat().st_size / 1024.0, 2),
            }

    def _externalize_glb(src_glb: Path, dst_glb: Path, ds_names: Tuple[str, ...]) -> None:
        raw = src_glb.read_bytes()
        j_len = struct.unpack_from("<I", raw, 12)[0]
        gltf = json.loads(raw[20 : 20 + j_len].decode("utf-8"))
        b_off = 20 + j_len
        b_len = struct.unpack_from("<I", raw, b_off)[0]
        old_bin = raw[b_off + 8 : b_off + 8 + b_len]

        img_bvs = {img["bufferView"] for img in gltf.get("images", []) if "bufferView" in img}
        old_bvs = gltf.get("bufferViews", [])
        bv_remap: Dict[int, int] = {}
        kept_bvs: List[Dict[str, Any]] = []
        new_bin_parts: List[bytes] = []
        cursor = 0
        for idx, bv in enumerate(old_bvs):
            if idx in img_bvs:
                continue
            st = bv.get("byteOffset", 0)
            ln = bv["byteLength"]
            ch = old_bin[st : st + ln]
            pad = (4 - (len(ch) % 4)) % 4
            nbv = dict(bv)
            nbv["byteOffset"] = cursor
            nbv["byteLength"] = ln
            bv_remap[idx] = len(kept_bvs)
            kept_bvs.append(nbv)
            new_bin_parts.append(ch + b"\x00" * pad)
            cursor += ln + pad

        for acc in gltf.get("accessors", []):
            if "bufferView" in acc:
                acc["bufferView"] = bv_remap[acc["bufferView"]]
        gltf["bufferViews"] = kept_bvs
        new_bin = b"".join(new_bin_parts) or b"\x00\x00\x00\x00"
        gltf["buffers"] = [{"byteLength": len(new_bin)}]

        ds_stems = {Path(d).stem for d in ds_names}
        ds_img_idxs: set[int] = set()
        for ii, img in enumerate(gltf.get("images", [])):
            img.pop("bufferView", None)
            img.pop("mimeType", None)
            nm = str(img.get("name", ""))
            fname = nm if nm.endswith(".png") else f"{nm}.png"
            img["uri"] = f"../textures/{fname}"
            if Path(fname).stem in ds_stems:
                ds_img_idxs.add(ii)

        textures = gltf.get("textures", [])
        for mat in gltf.get("materials", []):
            mat.setdefault("pbrMetallicRoughness", {})["metallicFactor"] = 0.0
            bct = mat.get("pbrMetallicRoughness", {}).get("baseColorTexture")
            is_alpha_mat = False
            if bct is not None and bct["index"] < len(textures):
                if textures[bct["index"]].get("source") in ds_img_idxs:
                    is_alpha_mat = True
            if is_alpha_mat or mat.get("alphaMode") == "BLEND":
                mat["alphaMode"] = "MASK"
                mat["alphaCutoff"] = 0.5
                mat["doubleSided"] = True
            if "emissiveFactor" in mat:
                mat["emissiveFactor"] = [1.0, 0.80, 0.48]
                mat.setdefault("extensions", {})["KHR_materials_emissive_strength"] = {"emissiveStrength": 0.95}
        for tex_entry in textures:
            tex_entry["sampler"] = 0
        gltf["samplers"] = [{"magFilter": 9728, "minFilter": 9984, "wrapS": 10497, "wrapT": 10497}]

        jb = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
        jb += b" " * ((4 - (len(jb) % 4)) % 4)
        bb = new_bin + b"\x00" * ((4 - (len(new_bin) % 4)) % 4)
        hdr = struct.pack("<3I", 0x46546C67, 2, 12 + 8 + len(jb) + 8 + len(bb))
        dst_glb.parent.mkdir(parents=True, exist_ok=True)
        dst_glb.write_bytes(hdr + struct.pack("<2I", len(jb), 0x4E4F534A) + jb + struct.pack("<2I", len(bb), 0x004E4942) + bb)

    results: List[Dict[str, Any]] = []

    # 1. rd_roadside_tea_canopy.glb (4.6 x 3.4 x 3.2 m open Song-Ming roadside tea shelter)
    clear()
    m_dtd = make_mat("mat_rd_dtd", "dtd_rural_cottage_atlas.png", roughness=0.90)
    m_walnut = make_mat("mat_rd_walnut", "gh_walnut_timber_trim.png", roughness=0.84)
    m_cloth = make_mat("mat_rd_cloth", "cl_camp_shed_cloth.png", alpha_clip=True, double_sided=True, roughness=0.92)
    m_jars = make_mat("mat_rd_jars", "cl_wine_jars.png", roughness=0.80)
    mc = MeshCraft([("dtd", m_dtd, 512), ("walnut", m_walnut, 256), ("cloth", m_cloth, 256), ("jars", m_jars, 256)])
    # Flagstone base pad & low rear half-wall + wooden counter
    mc.tiled_box(0.0, 0.0, 0.0, 4.40, 3.00, 0.16, "dtd", UV_DTD_STONE_BRICK, target_tpm=36.0)
    mc.tiled_box(0.0, +0.92, 0.16, 4.00, 0.24, 1.05, "dtd", UV_DTD_DARK_PLANK, target_tpm=36.0)
    # 6 stout cedar posts (minZ=0.16..2.22)
    for px in (-2.02, 0.0, +2.02):
        mc.subrect_box(px, -1.28, 0.16, 0.18, 0.18, 2.08, "walnut", UV_WALNUT_PILLAR, target_tpm=36.0)
    for px in (-2.02, 0.0, +2.02):
        mc.subrect_box(px, +1.28, 0.16, 0.18, 0.18, 2.08, "walnut", UV_WALNUT_PILLAR, target_tpm=36.0)
    # Tie beams & eaves rafters
    mc.subrect_box(0.0, -1.28, 2.06, 4.20, 0.20, 0.20, "walnut", UV_WALNUT_BEAM, target_tpm=36.0)
    mc.subrect_box(0.0, +1.28, 2.06, 4.20, 0.20, 0.20, "walnut", UV_WALNUT_BEAM, target_tpm=36.0)
    # Wooden serving counter & bench shelf on west side + crockery jars
    mc.tiled_box(-0.75, +0.42, 0.16, 2.30, 0.66, 0.88, "walnut", UV_PLANK_FLOOR, target_tpm=34.0)
    mc.subrect_box(-0.75, +0.42, 1.04, 2.42, 0.78, 0.08, "walnut", UV_WALNUT_BEAM, target_tpm=34.0)
    for jx in (-1.35, -0.85, -0.35):
        mc.subrect_box(jx, +0.52, 1.12, 0.24, 0.24, 0.34, "jars", (0.15, 0.15, 0.85, 0.85), target_tpm=32.0)
    # Sloped canopy banner valance along front south beam
    mc.quad(
        [(-2.05, -1.42, 1.74), (+2.05, -1.42, 1.74), (+2.05, -1.36, 2.18), (-2.05, -1.36, 2.18)],
        [(0.04, 0.10), (0.96, 0.10), (0.96, 0.88), (0.04, 0.88)],
        "cloth",
    )
    # Pitched mossy slate hip-gable roof
    mc.pitched_roof(0.0, 0.0, 2.24, 2.42, 1.68, 1.72, 1.05, "dtd", UV_DTD_ROOF, "walnut", UV_WALNUT_BEAM, flare=0.18)
    results.append(mc.export_glb("rd_roadside_tea_canopy.glb"))

    # 2. rd_imperial_milestone.glb (1.3 x 2.3 x 0.9 m stone highway stele on stepped ashlar plinth)
    clear()
    m_stone = make_mat("mat_ms_stone", "vd_courtyard_stone.png", roughness=0.90)
    m_dtd_st = make_mat("mat_ms_plinth", "dtd_limestone_cliff.png", roughness=0.92)
    m_roof = make_mat("mat_ms_cap", "tl_amber_glazed_tiles.png", roughness=0.80)
    mc = MeshCraft([("stone", m_stone, 256), ("plinth", m_dtd_st, 256), ("cap", m_roof, 256)])
    # Two-step ashlar plinth
    mc.tiled_box(0.0, 0.0, 0.0, 1.28, 0.88, 0.26, "plinth", (0.04, 0.04, 0.96, 0.96), target_tpm=32.0)
    mc.tiled_box(0.0, 0.0, 0.26, 0.96, 0.64, 0.22, "stone", (0.04, 0.04, 0.96, 0.96), target_tpm=32.0)
    # Tall dressed highway milestone slab (minZ=0.48..2.02)
    mc.tiled_box(0.0, 0.0, 0.48, 0.68, 0.28, 1.54, "stone", (0.08, 0.08, 0.92, 0.92), target_tpm=32.0)
    # Decorative amber tile capstone
    mc.pitched_roof(0.0, 0.0, 2.02, 0.56, 0.34, 0.38, 0.30, "cap", (0.04, 0.04, 0.96, 0.96), "plinth", (0.04, 0.04, 0.96, 0.96), flare=0.06)
    results.append(mc.export_glb("rd_imperial_milestone.glb"))

    # 3. ld_imperial_yamen_hall.glb (14.2 x 9.6 x 9.2 m monumental Song-Ming Imperial Yamen Hall)
    clear()
    m_flag = make_mat("mat_yh_flag", "tl_temple_flagstone.png", roughness=0.90)
    m_ochre = make_mat("mat_yh_ochre", "tl_ochre_temple_wall.png", roughness=0.88)
    m_crim = make_mat("mat_yh_crimson", "tl_crimson_hall_atlas.png", roughness=0.84)
    m_amber = make_mat("mat_yh_amber", "tl_amber_glazed_tiles.png", roughness=0.78)
    m_walnut = make_mat("mat_yh_walnut", "gh_walnut_timber_trim.png", roughness=0.84, emissive_tex="gh_window_emissive.png", emissive_strength=0.95)
    m_lantern = make_mat("mat_yh_lantern", "gh_market_props_atlas.png", alpha_clip=True, double_sided=True, roughness=0.72, emissive_tex="gh_props_emissive.png", emissive_strength=1.25)
    mc = MeshCraft([
        ("flag", m_flag, 256), ("ochre", m_ochre, 256), ("crimson", m_crim, 512),
        ("amber", m_amber, 256), ("walnut", m_walnut, 256), ("lantern", m_lantern, 256),
    ])
    # Granite podium (14.2 x 9.4 x 0.65m) + broad front entrance steps on south (-Y)
    mc.tiled_box(0.0, 0.0, 0.0, 14.20, 9.20, 0.65, "flag", (0.04, 0.04, 0.96, 0.96), target_tpm=28.0)
    mc.tiled_box(0.0, -4.88, 0.0, 4.60, 0.62, 0.34, "flag", (0.04, 0.04, 0.96, 0.96), target_tpm=28.0)
    # Lower hall core (z=0.65..4.15) in imperial ochre & crimson
    mc.tiled_box(0.0, +0.45, 0.65, 11.80, 6.20, 3.50, "ochre", (0.04, 0.04, 0.96, 0.96), target_tpm=28.0)
    mc.tiled_box(0.0, +0.45, 0.65, 11.90, 6.30, 1.15, "crimson", UV_CRIMSON_BASE, target_tpm=28.0)
    # Veranda apron & 6 imperial crimson columns front/back
    for px in (-6.00, -3.60, -1.40, +1.40, +3.60, +6.00):
        mc.subrect_box(px, -3.72, 0.65, 0.34, 0.34, 3.35, "crimson", UV_CRIMSON_UPPER, target_tpm=30.0)
        mc.subrect_box(px, +4.10, 0.65, 0.34, 0.34, 3.35, "crimson", UV_CRIMSON_UPPER, target_tpm=30.0)
    mc.subrect_box(0.0, -3.72, 3.85, 12.60, 0.30, 0.28, "walnut", UV_WALNUT_BEAM, target_tpm=30.0)
    # Central ceremonial double doors & glowing palace lattice windows
    mc.subrect_box(0.0, -2.68, 0.68, 2.40, 0.14, 2.85, "walnut", UV_DOOR_LATTICE, stretch=True)
    for wx in (-4.40, -2.45, +2.45, +4.40):
        mc.subrect_box(wx, -2.68, 1.48, 1.35, 0.14, 1.55, "walnut", UV_WINDOW_GLOW, stretch=True)
    # Hanging palace lanterns beneath south veranda beam
    lu0, lv0, lu1, lv1 = UV_LANTERN_BODY
    for lx in (-2.05, +2.05):
        ly = -3.72
        mc.quad([(lx - 0.28, ly - 0.04, 2.95), (lx + 0.28, ly - 0.04, 2.95), (lx + 0.28, ly - 0.04, 3.72), (lx - 0.28, ly - 0.04, 3.72)],
                [(lu0, lv0), (lu1, lv0), (lu1, lv1), (lu0, lv1)], "lantern")
        mc.quad([(lx, ly - 0.28, 2.95), (lx, ly + 0.28, 2.95), (lx, ly + 0.28, 3.72), (lx, ly - 0.28, 3.72)],
                [(lu0, lv0), (lu1, lv0), (lu1, lv1), (lu0, lv1)], "lantern")
    # Lower veranda sloped golden-amber glazed apron roof + upper clerestory second tier
    mc.pitched_roof(0.0, +0.18, 4.15, 7.10, 4.70, 5.40, 1.45, "amber", (0.04, 0.04, 0.96, 0.96), "walnut", UV_WALNUT_BEAM, flare=0.34)
    mc.tiled_box(0.0, +0.25, 5.30, 8.80, 4.20, 1.75, "ochre", (0.04, 0.04, 0.96, 0.96), target_tpm=28.0)
    for wx in (-2.90, -1.00, +1.00, +2.90):
        mc.subrect_box(wx, -1.88, 5.65, 1.10, 0.12, 1.05, "walnut", UV_WINDOW_GLOW, stretch=True)
    # Grand upper imperial double-eave golden glazed roof (peak ~9.2m)
    mc.pitched_roof(0.0, +0.25, 7.05, 5.60, 3.10, 4.10, 2.05, "amber", (0.04, 0.04, 0.96, 0.96), "walnut", UV_WALNUT_BEAM, flare=0.40)
    results.append(mc.export_glb("ld_imperial_yamen_hall.glb"))

    # 4. ld_grand_paifang_arch.glb (11.6 x 7.2 x 2.2 m 3-bay Capital archway; central clear passage >= 6.0w x 4.6h m)
    clear()
    m_flag = make_mat("mat_pf_flag", "tl_temple_flagstone.png", roughness=0.90)
    m_crim = make_mat("mat_pf_crim", "tl_crimson_hall_atlas.png", roughness=0.84)
    m_amber = make_mat("mat_pf_amber", "tl_amber_glazed_tiles.png", roughness=0.78)
    m_walnut = make_mat("mat_pf_walnut", "gh_walnut_timber_trim.png", roughness=0.84)
    mc = MeshCraft([("flag", m_flag, 256), ("crimson", m_crim, 512), ("amber", m_amber, 256), ("walnut", m_walnut, 256)])
    # Four stone pillar plinths at X = -5.1, -3.45 (clear center [-3.05..+3.05] = 6.10m!) and +3.45, +5.1
    for px in (-5.10, -3.45, +3.45, +5.10):
        mc.subrect_box(px, 0.0, 0.0, 0.78, 0.88, 0.65, "flag", (0.04, 0.04, 0.96, 0.96), target_tpm=32.0)
        mc.subrect_box(px, 0.0, 0.65, 0.44, 0.44, 4.95 if abs(px) < 4.0 else 3.85, "crimson", UV_CRIMSON_UPPER, target_tpm=30.0)
    # High main lintel beams strictly above 4.75m (clear height >= 4.75m across entire center span!)
    mc.tiled_box(0.0, 0.0, 4.82, 7.60, 0.46, 0.44, "walnut", UV_WALNUT_BEAM, target_tpm=32.0)
    mc.tiled_box(0.0, 0.0, 5.26, 7.40, 0.50, 0.46, "crimson", UV_CRIMSON_BASE, target_tpm=30.0)
    # Decorative side bay beams (|x| in [3.45..5.10])
    for sx in (-4.28, +4.28):
        mc.tiled_box(sx, 0.0, 3.85, 2.00, 0.42, 0.38, "walnut", UV_WALNUT_BEAM, target_tpm=32.0)
        mc.pitched_roof(sx, 0.0, 4.24, 1.35, 1.05, 0.92, 0.82, "amber", (0.04, 0.04, 0.96, 0.96), "walnut", UV_WALNUT_BEAM, flare=0.16)
    # Central towering glazed amber crest roof (z=5.72..7.18)
    mc.pitched_roof(0.0, 0.0, 5.72, 4.40, 1.15, 3.20, 1.46, "amber", (0.04, 0.04, 0.96, 0.96), "walnut", UV_WALNUT_BEAM, flare=0.28)
    results.append(mc.export_glb("ld_grand_paifang_arch.glb"))

    # 5. ld_peony_planter.glb (3.2 x 1.45 x 1.88 m orthogonal carved limestone bed with Luoyang peony bushes)
    clear()
    m_stone = make_mat("mat_pp_stone", "vd_courtyard_stone.png", roughness=0.90)
    m_curb = make_mat("mat_pp_curb", "gh_seawall_stone.png", roughness=0.88)
    m_soil = make_mat("mat_pp_soil", "gh_planter_soil.png", roughness=0.96)
    m_peony = make_mat("mat_pp_peony", "ld_peony_foliage.png", alpha_clip=True, double_sided=True, roughness=0.90)
    mc = MeshCraft([("stone", m_stone, 256), ("curb", m_curb, 256), ("soil", m_soil, 128), ("peony", m_peony, 256)])
    # Carved limestone raised bed border (3.20 x 1.88 x 0.34m) + rich dark soil bed
    mc.tiled_box(0.0, -0.82, 0.0, 3.20, 0.24, 0.34, "curb", (0.04, 0.04, 0.96, 0.96), target_tpm=36.0)
    mc.tiled_box(0.0, +0.82, 0.0, 3.20, 0.24, 0.34, "curb", (0.04, 0.04, 0.96, 0.96), target_tpm=36.0)
    mc.tiled_box(-1.48, 0.0, 0.0, 0.24, 1.40, 0.34, "curb", (0.04, 0.04, 0.96, 0.96), target_tpm=36.0)
    mc.tiled_box(+1.48, 0.0, 0.0, 0.24, 1.40, 0.34, "curb", (0.04, 0.04, 0.96, 0.96), target_tpm=36.0)
    for cx in (-1.50, 0.0, +1.50):
        for cy in (-0.84, +0.84):
            mc.subrect_box(cx, cy, 0.0, 0.26, 0.26, 0.42, "stone", (0.04, 0.04, 0.96, 0.96), target_tpm=36.0)
    mc.tiled_box(0.0, 0.0, 0.0, 2.72, 1.40, 0.26, "soil", (0.04, 0.04, 0.96, 0.96), target_tpm=34.0)
    # 3 orthogonal star-crossed HD-2D Luoyang Peony bush sprites rooted cleanly into z=0.22..1.42
    for bx, sc_w, sc_h, yaw in ((-0.88, 1.24, 1.15, 0.15), (0.0, 1.38, 1.24, -0.10), (+0.88, 1.24, 1.15, 0.22)):
        for ang in (yaw, yaw + math.pi * 0.5):
            dx = 0.5 * sc_w * math.cos(ang)
            dy = 0.5 * sc_w * math.sin(ang)
            mc.quad(
                [(bx - dx, -dy, 0.20), (bx + dx, +dy, 0.20), (bx + dx, +dy, 0.20 + sc_h), (bx - dx, -dy, 0.20 + sc_h)],
                [(0.02, 0.02), (0.98, 0.02), (0.98, 0.98), (0.02, 0.98)],
                "peony",
            )
    results.append(mc.export_glb("ld_peony_planter.glb"))

    out_info_json.write_text(json.dumps(results, indent=2), encoding="utf-8")


def update_kit_manifest(mesh_metrics: List[Dict[str, Any]]) -> None:
    from PIL import Image

    mf = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    old_tex = {t["name"]: t for t in mf.get("textures", [])}
    fname = "ld_peony_foliage.png"
    p = TEX_DIR / fname
    im = Image.open(p)
    old_tex[fname] = {
        "name": fname,
        "path": f"textures/{fname}",
        "dims_px": [im.width, im.height],
        "mode": im.mode,
        "category": "foliage_cutout",
        "file_kb": round(p.stat().st_size / 1024.0, 2),
        "reusable_12maps": True,
    }

    old_meshes = {m["name"]: m for m in mf.get("meshes", [])}
    for mm in mesh_metrics:
        old_meshes[mm["name"]] = {
            "name": mm["name"],
            "path": f"meshes/{mm['name']}",
            "category": mm["category"],
            "tris": mm["tris"],
            "dims_m": mm["dims_m"],
            "minY": 0,
            "file_kb": mm["file_kb"],
            "reusable_12maps": mm["reusable_12maps"],
        }

    mf["textures"] = sorted(old_tex.values(), key=lambda x: x["name"])
    mf["meshes"] = sorted(old_meshes.values(), key=lambda x: x["name"])
    mf["summary"] = {
        "texture_count": len(mf["textures"]),
        "mesh_count": len(mf["meshes"]),
        "total_tris": sum(int(m["tris"]) for m in mf["meshes"]),
        "total_kb": round(
            sum(float(t["file_kb"]) for t in mf["textures"]) + sum(float(m["file_kb"]) for m in mf["meshes"]),
            2,
        ),
    }
    MANIFEST_PATH.write_text(json.dumps(mf, indent=2) + "\n", encoding="utf-8")
    print(f"[Manifest] Updated {MANIFEST_PATH} (textures={mf['summary']['texture_count']}, meshes={mf['summary']['mesh_count']})")


def run_host(args: argparse.Namespace) -> int:
    import numpy as np
    from PIL import Image
    import extract_colong_foothill_props as colong_base
    import audit_hd2d_art_quality as audit

    run_stage1_textures()

    cache_dir = Path(args.cache_dir)
    cache_dir.mkdir(parents=True, exist_ok=True)
    res_json = cache_dir / "beta_hero_res.json"
    blender_exe = resolve_blender_exe(args.blender)

    subprocess.run(
        [str(blender_exe), "-b", "--python-exit-code", "1", "-P", str(Path(__file__).resolve()), "--", "--blender-worker", str(res_json)],
        check=True,
    )
    built_results = json.loads(res_json.read_text(encoding="utf-8"))
    update_kit_manifest(built_results)

    failures = 0
    for slug, vp in (("road_so_cap_giang_nam", VISTA_ROAD_OUT), ("town_lac_duong", VISTA_LAC_DUONG_OUT)):
        v_rec, v_errs = audit._check_sect_vista_entry(slug, vp)
        print(f"[Audit Vista] {v_rec['name']}: pass={v_rec['pass']} luma={v_rec.get('fgLuma')} fail={v_errs}")
        failures += len(v_errs)

    peony_arr = np.asarray(Image.open(TEX_DIR / "ld_peony_foliage.png"))
    pstats = audit.compute_pixel_art_stats(peony_arr)
    print(f"[Audit Tex] ld_peony_foliage.png: {pstats}")
    if pstats["magentaPixels"] > 0 or pstats["semiAlphaPixels"] > 0 or pstats["eq0Fg"] < 0.50:
        print(f"[Audit Tex FAIL] ld_peony_foliage.png failed stats: {pstats}")
        failures += 1

    # Check TPM + externalization + grounding + paifang clear passage (6.0 x 4.6 m)
    audit.SECT_PASSAGE_REQS["ld_grand_paifang_arch.glb"] = (6.0, 4.6)
    for mm in built_results:
        gpath = MESH_DIR / mm["name"]
        grec = audit.audit_dtd_glb(gpath, min_tpm=12.0, max_tpm=65.0, min_eq0=0.45)
        ext_f = audit._check_sect_glb_external_and_ground(gpath)
        all_f = list(grec["failures"]) + ext_f
        print(f"[Audit GLB] {mm['name']:30s} tris={mm['tris']:5d} dims={mm['dims_m']} medTpm={grec['medianTpm']:.1f} fail={all_f}")
        failures += len(all_f)

    audits, mesh_fails = colong_base.audit_all_props(built_results)
    failures += mesh_fails

    tile_dir = cache_dir / "tiles"
    sheet_cfg = cache_dir / "render_sheet_cfg.json"
    render_glbs = [str(MESH_DIR / mm["name"]) for mm in built_results]
    ds_map = {k: list(v["double_sided"]) for k, v in HERO_SPECS.items()}
    sheet_cfg.write_text(json.dumps({"tile_dir": str(tile_dir), "glb_paths": render_glbs, "double_sided_by_prop": ds_map}, indent=2), encoding="utf-8")
    subprocess.run(
        [str(blender_exe), "-b", "--python-exit-code", "1", "-P", str(Path(colong_base.__file__).resolve()), "--", "--render-sheet", str(sheet_cfg)],
        check=True,
    )
    colong_base.compose_contact_sheet(tile_dir, audits, Path(args.sheet_out))
    print(f"[Done] Beta18cAssets={len(built_results)} Failures={failures} Sheet={args.sheet_out}")
    return 1 if failures > 0 else 0


def main() -> int:
    argv = sys.argv[1:]
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    ap = argparse.ArgumentParser(description="Build 18C North Vistas, Peony Foliage, and 5 Road/LacDuong Hero GLBs.")
    ap.add_argument("--blender-worker", type=str, default=None)
    ap.add_argument("--cache-dir", type=str, default=str(Path(tempfile.gettempdir()) / "hkh_beta_18c_cache"))
    ap.add_argument("--sheet-out", type=str, default=str(DEFAULT_SHEET_OUT))
    ap.add_argument("--blender", type=str, default=None)
    args = ap.parse_args(argv)
    if args.blender_worker:
        run_blender_hero_worker(Path(args.blender_worker))
        return 0
    return run_host(args)


if __name__ == "__main__":
    raise SystemExit(main())
