#!/usr/bin/env python3
"""
Step 2 Builder: 18C Textures, Jiangnan North Vista & Bespoke Blender Hero Assets
for Thanh Phong Thon (zone_starter_courtyard).

Builds:
  Textures (public/assets/ws3d/original_kits/core_song_ming/textures/):
    - tp_waterwheel.png (256x256 RGB, <= 48 colors, 2x2 quadrants)
    - tp_crop_bed.png (256x256 RGB, <= 48 colors, 2x2 quadrants)
  Vista (public/assets/ws3d/original_zones/thanh_phong_thon/):
    - north_vista_parallax.png (1024x256 RGBA, flood-filled white sky, 0 sky holes)
  Meshes (public/assets/ws3d/original_kits/core_song_ming/meshes/):
    - tp_waterwheel.glb
    - tp_crop_bed.glb
    - tp_wood_fence.glb
    - tp_village_inn.glb
"""

from __future__ import annotations

import argparse
import json
import math
import os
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
MASTERS_DIR = REPO_ROOT / "art-source" / "thanh_phong_18c_masters"
KIT_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "original_kits" / "core_song_ming"
TEX_DIR = KIT_DIR / "textures"
MESH_DIR = KIT_DIR / "meshes"
MANIFEST_PATH = KIT_DIR / "kit_manifest.json"
VISTA_OUT_PATH = REPO_ROOT / "public" / "assets" / "ws3d" / "original_zones" / "thanh_phong_thon" / "north_vista_parallax.png"
DEFAULT_SHEET_OUT = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\scratch\tp_18c_hero_sheet.png"
)
DEFAULT_BLENDER = Path(r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe")

# UV quadrants for 256x256 2x2 atlases (Blender space: V=1 top, V=0 bottom)
UV_QUAD_TL = (0.012, 0.512, 0.488, 0.988)
UV_QUAD_TR = (0.512, 0.512, 0.988, 0.988)
UV_QUAD_BL = (0.012, 0.012, 0.488, 0.488)
UV_QUAD_BR = (0.512, 0.012, 0.988, 0.488)
UV_HALF_TOP = (0.012, 0.512, 0.988, 0.988)

# UV regions inside existing kit atlases for tp_village_inn.glb
UV_DTD_ROOF = (0.008, 0.512, 0.492, 0.992)        # mossy dark blue-grey roof tiles
UV_DTD_STONE_BRICK = (0.008, 0.285, 0.492, 0.492) # mossy village stone base plinth
UV_DTD_DARK_PLANK = (0.508, 0.285, 0.742, 0.540)  # vertical dark weathered timber
UV_WALNUT_PILLAR = (0.008, 0.758, 0.492, 0.992)   # gh_walnut_timber_trim pillars
UV_WALNUT_BEAM = (0.008, 0.508, 0.492, 0.742)     # gh_walnut_timber_trim beams
UV_WINDOW_GLOW = (0.508, 0.508, 0.742, 0.992)     # matching gh_window_emissive
UV_DOOR_LATTICE = (0.758, 0.508, 0.992, 0.992)    # carved dark lattice inn entrance door
UV_PLANK_FLOOR = (0.008, 0.008, 0.492, 0.242)     # veranda floorboards
UV_BALUSTRADE = (0.508, 0.258, 0.992, 0.492)      # stone/wood balcony railing
UV_LANTERN_BODY = (3.0 / 128.0, 1.0 - 30.0 / 128.0, 29.0 / 128.0, 1.0 - 2.0 / 128.0)

HERO_SPECS: Dict[str, Dict[str, Any]] = {
    "tp_waterwheel.glb": {"category": "prop_or_flora", "reusable_12maps": True, "double_sided": ()},
    "tp_crop_bed.glb": {"category": "prop_or_flora", "reusable_12maps": True, "double_sided": ()},
    "tp_wood_fence.glb": {"category": "wall_fence", "reusable_12maps": True, "double_sided": ()},
    "tp_village_inn.glb": {"category": "building", "reusable_12maps": True, "double_sided": ("gh_market_props_atlas.png",)},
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


def _sanitize_rgb(arr: Any) -> Any:
    import numpy as np

    out = arr.astype(np.int32).copy()
    out = np.clip(out, 20, 244)
    mag = (out[:, :, 0] >= 225) & (out[:, :, 1] <= 35) & (out[:, :, 2] >= 225)
    out[mag, 1] = 52
    return out.astype(np.uint8)


def _snap_atlas_256(src_path: Path, out_path: Path, max_colors: int = 44) -> None:
    import numpy as np
    from PIL import Image

    im = Image.open(src_path).convert("RGB")
    small = im.resize((128, 128), Image.Resampling.BOX)
    q = small.quantize(colors=max_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
    big = q.resize((256, 256), Image.Resampling.NEAREST)
    arr = _sanitize_rgb(np.asarray(big, dtype=np.uint8))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(arr, "RGB").save(out_path, optimize=True)


def build_north_vista(src_path: Path, out_path: Path) -> None:
    import numpy as np
    from PIL import Image
    from scipy import ndimage

    src = np.asarray(Image.open(src_path).convert("RGB"), dtype=np.float32)
    h_raw, w_raw, _ = src.shape
    # Keep crop starting at y=110 (~30% clear white sky above highest peaks down to solid bottom)
    cropped = src[110:, :, :]
    h, w, _ = cropped.shape

    sm = ndimage.uniform_filter(cropped, size=(3, 3, 1))
    r, g, b = sm[:, :, 0], sm[:, :, 1], sm[:, :, 2]
    luma = 0.299 * r + 0.587 * g + 0.114 * b
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    # Bright pure white/very pale grey-blue sky connected to row 0 only (preserves valley mist below ridges)
    sky_cand = (luma >= 224.0) & (sat <= 26.0) & (np.minimum(np.minimum(r, g), b) >= 214.0)

    lbl, _ = ndimage.label(sky_cand)
    top_ids = np.unique(lbl[0, :])
    top_ids = top_ids[top_ids > 0]
    sky = np.isin(lbl, top_ids) if len(top_ids) > 0 else np.zeros((h, w), dtype=bool)

    # Remove tiny disconnected mountain specks near ridge silhouette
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
    pad_s = np.pad(sky, 1, mode="constant", constant_values=False)
    ridge_1 = (~sky) & (pad_s[:-2, 1:-1] | pad_s[2:, 1:-1] | pad_s[1:-1, :-2] | pad_s[1:-1, 2:])
    pad_r1 = np.pad(ridge_1, 1, mode="constant", constant_values=False)
    ridge_2 = (~sky) & (~ridge_1) & (pad_r1[:-2, 1:-1] | pad_r1[2:, 1:-1] | pad_r1[1:-1, :-2] | pad_r1[1:-1, 2:])

    out_rgb = cropped.copy()
    fringe_white = ridge_1 & (luma >= 200.0)
    out_rgb[fringe_white] = out_rgb[fringe_white] * 0.45 + np.array([142.0, 168.0, 154.0], dtype=np.float32) * 0.55
    alpha[ridge_1] = 152.0
    alpha[ridge_2] = 224.0

    # Dilate solid mountain color outward across transparent sky pixels to eliminate white halos on LANCZOS resize
    solid_fg = alpha >= 180.0
    rgb_d = out_rgb.copy()
    mask_d = solid_fg.copy()
    for _ in range(6):
        if np.all(mask_d):
            break
        acc = np.zeros_like(rgb_d)
        cnt = np.zeros((h, w), dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sy0, sy1 = max(0, -dy), h - max(0, dy)
            sx0, sx1 = max(0, -dx), w - max(0, dx)
            dy0, dy1 = max(0, dy), h - max(0, -dy)
            dx0, dx1 = max(0, dx), w - max(0, -dx)
            m = mask_d[sy0:sy1, sx0:sx1]
            acc[dy0:dy1, dx0:dx1][m] += rgb_d[sy0:sy1, sx0:sx1][m]
            cnt[dy0:dy1, dx0:dx1][m] += 1.0
        upd = (~mask_d) & (cnt > 0)
        if not np.any(upd):
            break
        rgb_d[upd] = acc[upd] / cnt[upd, None]
        mask_d[upd] = True

    w_out, h_out = 1024, 256
    rgb_out = np.asarray(
        Image.fromarray(np.clip(rgb_d, 0, 255).astype(np.uint8), "RGB").resize((w_out, h_out), Image.Resampling.LANCZOS),
        dtype=np.uint8,
    )
    alpha_u8 = np.asarray(
        Image.fromarray(np.clip(alpha, 0, 255).astype(np.uint8), "L").resize((w_out, h_out), Image.Resampling.LANCZOS),
        dtype=np.uint8,
    ).copy()
    alpha_u8[0, :] = 0
    alpha_u8[-1, :] = 255

    for thr, fill_a in ((24, 200), (12, 224), (8, 224)):
        a_lbl, _ = ndimage.label(alpha_u8 <= thr)
        a_top = np.unique(a_lbl[0, :])
        a_top = a_top[a_top > 0]
        bad_holes = (alpha_u8 <= thr) & (~np.isin(a_lbl, a_top))
        if np.any(bad_holes):
            alpha_u8[bad_holes] = np.maximum(alpha_u8[bad_holes], fill_a)

    rgb_clean = _sanitize_rgb(rgb_out)
    vis = alpha_u8 > 0
    rgb_f = rgb_clean.astype(np.float32).copy()
    filled = vis.copy()
    for _ in range(4):
        acc = np.zeros_like(rgb_f)
        cnt = np.zeros((h_out, w_out), dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sy0, sy1 = max(0, -dy), h_out - max(0, dy)
            sx0, sx1 = max(0, -dx), w_out - max(0, dx)
            dy0, dy1 = max(0, dy), h_out - max(0, -dy)
            dx0, dx1 = max(0, dx), w_out - max(0, -dx)
            m = filled[sy0:sy1, sx0:sx1]
            acc[dy0:dy1, dx0:dx1][m] += rgb_f[sy0:sy1, sx0:sx1][m]
            cnt[dy0:dy1, dx0:dx1][m] += 1.0
        upd = (~filled) & (cnt > 0)
        if not np.any(upd):
            break
        rgb_f[upd] = acc[upd] / cnt[upd, None]
        filled[upd] = True

    out_rgba = np.zeros((h_out, w_out, 4), dtype=np.uint8)
    out_rgba[filled, :3] = _sanitize_rgb(np.clip(rgb_f, 0, 255).astype(np.uint8))[filled]
    out_rgba[vis, :3] = rgb_clean[vis]
    out_rgba[:, :, 3] = alpha_u8
    out_rgba[0, :] = [0, 0, 0, 0]
    out_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(out_rgba, "RGBA").save(out_path, optimize=True)


def run_stage1_textures() -> None:
    _snap_atlas_256(MASTERS_DIR / "tp_master_waterwheel.jpg", TEX_DIR / "tp_waterwheel.png", max_colors=44)
    _snap_atlas_256(MASTERS_DIR / "tp_master_crop_bed.jpg", TEX_DIR / "tp_crop_bed.png", max_colors=44)
    build_north_vista(MASTERS_DIR / "tp_master_north_vista_parallax.jpg", VISTA_OUT_PATH)
    print(f"[Textures] Built tp_waterwheel.png, tp_crop_bed.png, and {VISTA_OUT_PATH}")


# ---------------------------------------------------------------------------
# Blender Worker Mode (builds 4 clean 18C meshes + externalizes textures)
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

        def tri(self, pts: Sequence[Tuple[float, float, float]], uvs: Sequence[Tuple[float, float]], mkey: str) -> None:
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
            target_tpm: float = 42.0,
            stretch: bool = False,
        ) -> None:
            hx, hy = sx * 0.5, sy * 0.5
            hz = sz * 0.5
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
            target_tpm: float = 36.0,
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

        for img in gltf.get("images", []):
            img.pop("bufferView", None)
            img.pop("mimeType", None)
            nm = str(img.get("name", ""))
            fname = nm if nm.endswith(".png") else f"{nm}.png"
            img["uri"] = f"../textures/{fname}"
        for mat in gltf.get("materials", []):
            mat.setdefault("pbrMetallicRoughness", {})["metallicFactor"] = 0.0
            if "lantern" in str(mat.get("name", "")):
                mat["doubleSided"] = True
            if "emissiveFactor" in mat:
                mat["emissiveFactor"] = [1.0, 0.80, 0.48]
                mat.setdefault("extensions", {})["KHR_materials_emissive_strength"] = {"emissiveStrength": 0.95}
        for tex_entry in gltf.get("textures", []):
            tex_entry["sampler"] = 0
        gltf["samplers"] = [{"magFilter": 9728, "minFilter": 9984, "wrapS": 10497, "wrapT": 10497}]

        jb = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
        jb += b" " * ((4 - (len(jb) % 4)) % 4)
        bb = new_bin + b"\x00" * ((4 - (len(new_bin) % 4)) % 4)
        hdr = struct.pack("<3I", 0x46546C67, 2, 12 + 8 + len(jb) + 8 + len(bb))
        dst_glb.parent.mkdir(parents=True, exist_ok=True)
        dst_glb.write_bytes(hdr + struct.pack("<2I", len(jb), 0x4E4F534A) + jb + struct.pack("<2I", len(bb), 0x004E4942) + bb)

    results: List[Dict[str, Any]] = []

    # 1. tp_waterwheel.glb (stream-bank mossy ashlar base + timber chute + 12-paddle wheel)
    clear()
    ww_mat = make_mat("mat_tp_waterwheel", "tp_waterwheel.png", roughness=0.86)
    mc = MeshCraft([("ww", ww_mat, 256)])
    # Mossy ashlar stone pier foundations (minZ=0.0) & sluice basin
    mc.tiled_box(0.0, -0.58, 0.0, 1.85, 0.55, 0.42, "ww", UV_QUAD_BL, target_tpm=44.0)
    mc.tiled_box(0.0, +0.58, 0.0, 1.85, 0.55, 0.42, "ww", UV_QUAD_BL, target_tpm=44.0)
    mc.tiled_box(-1.05, 0.0, 0.0, 0.65, 1.25, 0.24, "ww", UV_QUAD_BL, target_tpm=44.0)
    # A-frame timber stanchions flanking the wheel
    for sy in (-0.58, +0.58):
        mc.subrect_box(-0.46, sy, 0.42, 0.18, 0.18, 1.48, "ww", UV_QUAD_TL, rot_y=0.30, target_tpm=44.0)
        mc.subrect_box(+0.46, sy, 0.42, 0.18, 0.18, 1.48, "ww", UV_QUAD_TL, rot_y=-0.30, target_tpm=44.0)
        mc.subrect_box(0.0, sy, 1.62, 0.36, 0.22, 0.24, "ww", UV_QUAD_BR, target_tpm=44.0)
    # Axle & bronze bearing hubs
    mc.subrect_box(0.0, 0.0, 1.62, 0.24, 1.42, 0.24, "ww", UV_QUAD_BR, target_tpm=44.0)
    # Elevated wooden water trough sluice feeding top of wheel
    mc.tiled_box(-1.12, 0.0, 2.74, 1.55, 0.48, 0.16, "ww", UV_QUAD_TL, target_tpm=44.0)
    mc.subrect_box(-1.55, -0.18, 0.40, 0.14, 0.14, 2.38, "ww", UV_QUAD_TL, target_tpm=44.0)
    mc.subrect_box(-1.55, +0.18, 0.40, 0.14, 0.14, 2.38, "ww", UV_QUAD_TL, target_tpm=44.0)
    # 12-spoke double-rim wooden waterwheel (wheel center Z=1.74, radius R=1.40 -> min Z=0.34 clears ground cleanly!)
    wz_c, w_r = 1.74, 1.38
    n_sp = 12
    for k in range(n_sp):
        ang = 2.0 * math.pi * k / n_sp
        ca, sa = math.cos(ang), math.sin(ang)
        # Radial spoke bar
        mc.subrect_box(
            0.5 * w_r * ca, 0.0, wz_c + 0.5 * w_r * sa - 0.05,
            w_r, 0.10, 0.10, "ww", UV_QUAD_TL, rot_y=-ang, target_tpm=44.0
        )
        # Outer rim segment (twin rims at y=-0.34, +0.34)
        ang2 = 2.0 * math.pi * (k + 0.5) / n_sp
        seg_len = 2.0 * w_r * math.sin(math.pi / n_sp) * 1.06
        for ry in (-0.34, +0.34):
            mc.subrect_box(
                (w_r - 0.06) * math.cos(ang2), ry, wz_c + (w_r - 0.06) * math.sin(ang2) - 0.07,
                0.12, 0.10, seg_len, "ww", UV_QUAD_BR, rot_y=-ang2, target_tpm=44.0
            )
        # Wet paddle board across rim
        mc.subrect_box(
            (w_r + 0.04) * ca, 0.0, wz_c + (w_r + 0.04) * sa - 0.03,
            0.30, 0.72, 0.07, "ww", UV_QUAD_TR, rot_y=-ang, target_tpm=44.0
        )
    results.append(mc.export_glb("tp_waterwheel.glb"))

    # 2. tp_crop_bed.glb (3.6 x 0.40 x 2.3 m bamboo-wattle raised bed + cabbage & radish mounds)
    clear()
    cb_mat = make_mat("mat_tp_crop_bed", "tp_crop_bed.png", roughness=0.92)
    mc = MeshCraft([("cb", cb_mat, 256)])
    # Bamboo wattle perimeter border walls (3.6m x 2.3m, height 0.24m)
    mc.tiled_box(0.0, -1.08, 0.0, 3.60, 0.14, 0.24, "cb", UV_QUAD_BL, target_tpm=42.0)
    mc.tiled_box(0.0, +1.08, 0.0, 3.60, 0.14, 0.24, "cb", UV_QUAD_BL, target_tpm=42.0)
    mc.tiled_box(-1.73, 0.0, 0.0, 0.14, 2.04, 0.24, "cb", UV_QUAD_BL, target_tpm=42.0)
    mc.tiled_box(+1.73, 0.0, 0.0, 0.14, 2.04, 0.24, "cb", UV_QUAD_BL, target_tpm=42.0)
    # 6 corner & mid timber stakes
    for px in (-1.75, 0.0, +1.75):
        for py in (-1.08, +1.08):
            mc.subrect_box(px, py, 0.0, 0.12, 0.12, 0.34, "cb", UV_QUAD_BL, target_tpm=42.0)
    # Two raised earthen crop mounds inside bed
    # North row: lush Chinese cabbages + sprouts (top half of atlas)
    mc.tiled_box(0.0, +0.48, 0.04, 3.32, 0.86, 0.20, "cb", UV_HALF_TOP, target_tpm=32.0)
    # South row: turnip/radish rosettes + scallions (bottom-right quadrant)
    mc.tiled_box(0.0, -0.48, 0.04, 3.32, 0.86, 0.20, "cb", UV_QUAD_BR, target_tpm=42.0)
    # Raised vegetable rosette tufts mapped cleanly onto green cabbages & radishes
    uv_cabbage = (0.047, 0.836, 0.172, 0.961)
    uv_radish = (0.523, 0.344, 0.648, 0.469)
    for rx in (-1.20, -0.40, +0.40, +1.20):
        mc.subrect_box(rx, +0.48, 0.22, 0.44, 0.44, 0.14, "cb", uv_cabbage, stretch=True)
        mc.subrect_box(rx, -0.48, 0.22, 0.40, 0.40, 0.14, "cb", uv_radish, stretch=True)
    results.append(mc.export_glb("tp_crop_bed.glb"))

    # 3. tp_wood_fence.glb (2.4 x 0.96 x 0.24 m rustic Jiangnan cedar post & split-rail fence)
    clear()
    wf_mat = make_mat("mat_tp_wood_fence", "tp_waterwheel.png", roughness=0.88)
    mc = MeshCraft([("wf", wf_mat, 256)])
    for px in (-1.08, 0.0, +1.08):
        mc.subrect_box(px, 0.0, 0.0, 0.16, 0.16, 0.96, "wf", UV_QUAD_TL, target_tpm=44.0)
        mc.subrect_box(px, 0.0, 0.94, 0.20, 0.20, 0.06, "wf", UV_QUAD_BR, target_tpm=44.0)
    mc.subrect_box(0.0, 0.0, 0.34, 2.36, 0.09, 0.11, "wf", UV_QUAD_TL, target_tpm=44.0)
    mc.subrect_box(0.0, 0.0, 0.72, 2.36, 0.09, 0.11, "wf", UV_QUAD_TL, target_tpm=44.0)
    mc.subrect_box(-0.54, 0.0, 0.46, 0.96, 0.07, 0.08, "wf", UV_QUAD_TL, rot_y=0.32, target_tpm=44.0)
    mc.subrect_box(+0.54, 0.0, 0.46, 0.96, 0.07, 0.08, "wf", UV_QUAD_TL, rot_y=-0.32, target_tpm=44.0)
    results.append(mc.export_glb("tp_wood_fence.glb"))

    # 4. tp_village_inn.glb (8.2 x 5.4 x 5.6 m 2-floor Song-Ming rural inn, zero roof gaps, glowing windows)
    clear()
    m_dtd = make_mat("mat_inn_dtd", "dtd_rural_cottage_atlas.png", roughness=0.88)
    m_walnut = make_mat(
        "mat_inn_timber",
        "gh_walnut_timber_trim.png",
        roughness=0.84,
        emissive_tex="gh_window_emissive.png",
        emissive_strength=0.95,
    )
    m_plaster = make_mat("mat_inn_plaster", "gh_white_plaster_wall.png", roughness=0.90)
    m_lantern = make_mat(
        "mat_inn_lantern",
        "gh_market_props_atlas.png",
        alpha_clip=True,
        double_sided=True,
        roughness=0.72,
        emissive_tex="gh_props_emissive.png",
        emissive_strength=1.25,
    )
    mc = MeshCraft([
        ("dtd", m_dtd, 512),
        ("walnut", m_walnut, 256),
        ("plaster", m_plaster, 128),
        ("lantern", m_lantern, 256),
    ])

    # Stone masonry plinth & front veranda apron (Y <= 0 is south front!)
    mc.tiled_box(0.0, +0.20, 0.0, 7.60, 4.80, 0.34, "dtd", UV_DTD_STONE_BRICK, target_tpm=44.0)
    # Ground floor main rustic walls (z=0.34..2.84)
    mc.tiled_box(0.0, +0.55, 0.34, 7.20, 3.60, 2.50, "dtd", UV_DTD_DARK_PLANK, target_tpm=44.0)
    # Front veranda deck planks (south side y=-1.25..-2.15)
    mc.tiled_box(0.0, -1.70, 0.30, 7.40, 0.98, 0.08, "walnut", UV_PLANK_FLOOR, target_tpm=42.0)
    # Timber corner & veranda columns
    for px in (-3.50, -1.75, 0.0, +1.75, +3.50):
        mc.subrect_box(px, -2.06, 0.34, 0.22, 0.22, 2.48, "walnut", UV_WALNUT_PILLAR, target_tpm=44.0)
    for px in (-3.52, +3.52):
        mc.subrect_box(px, +2.26, 0.34, 0.24, 0.24, 2.52, "walnut", UV_WALNUT_PILLAR, target_tpm=44.0)
    # Veranda lintel beam & side balustrades
    mc.subrect_box(0.0, -2.06, 2.66, 7.40, 0.24, 0.24, "walnut", UV_WALNUT_BEAM, target_tpm=44.0)
    mc.subrect_box(-2.62, -2.06, 0.38, 1.56, 0.16, 0.72, "walnut", UV_BALUSTRADE, target_tpm=42.0)
    mc.subrect_box(+2.62, -2.06, 0.38, 1.56, 0.16, 0.72, "walnut", UV_BALUSTRADE, target_tpm=42.0)
    # Ground floor front door & flanking glowing lattice windows
    mc.subrect_box(0.0, -1.26, 0.36, 1.50, 0.10, 2.18, "walnut", UV_DOOR_LATTICE, stretch=True)
    for wx in (-2.45, +2.45):
        mc.subrect_box(wx, -1.26, 0.92, 1.24, 0.10, 1.38, "walnut", UV_WINDOW_GLOW, stretch=True)

    # Lower veranda sloped eaves roof (over front porch y=-2.45..-1.15)
    mc.tiled_box(0.0, -1.78, 2.84, 7.90, 1.38, 0.16, "dtd", UV_DTD_ROOF, target_tpm=44.0)

    # Upper 2nd story (z=2.84..4.64, stepped slightly narrower with warm white plaster + walnut framing + glowing windows)
    mc.tiled_box(0.0, +0.45, 2.84, 5.80, 3.20, 1.72, "plaster", (0.04, 0.04, 0.96, 0.96), target_tpm=28.0)
    for px in (-2.84, -1.00, +1.00, +2.84):
        mc.subrect_box(px, -1.16, 2.84, 0.20, 0.14, 1.72, "walnut", UV_WALNUT_PILLAR, target_tpm=44.0)
    mc.subrect_box(0.0, -1.16, 4.44, 5.92, 0.20, 0.20, "walnut", UV_WALNUT_BEAM, target_tpm=44.0)
    for wx in (-1.92, 0.0, +1.92):
        mc.subrect_box(wx, -1.18, 3.24, 1.04, 0.10, 1.06, "walnut", UV_WINDOW_GLOW, stretch=True)

    # Twin warm hanging lanterns beneath front veranda beam (cutout double-sided quads + emissive)
    lu0, lv0, lu1, lv1 = UV_LANTERN_BODY
    for lx in (-1.20, +1.20):
        ly = -2.06
        mc.quad([(lx - 0.24, ly - 0.04, 2.02), (lx + 0.24, ly - 0.04, 2.02), (lx + 0.24, ly - 0.04, 2.66), (lx - 0.24, ly - 0.04, 2.66)],
                [(lu0, lv0), (lu1, lv0), (lu1, lv1), (lu0, lv1)], "lantern")
        mc.quad([(lx, ly - 0.24, 2.02), (lx, ly + 0.24, 2.02), (lx, ly + 0.24, 2.66), (lx, ly - 0.24, 2.66)],
                [(lu0, lv0), (lu1, lv0), (lu1, lv1), (lu0, lv1)], "lantern")

    # Main upper pitched Song hip-gable tiled roof (z=4.56 -> ridge z=5.82, watertight shared vertices)
    rx, ry = 3.55, 2.15
    ridge_x = 2.65
    z_eave, rise = 4.54, 1.28
    # Build curved 3-step roof slopes (front -Y, back +Y, left -X hip, right +X hip) sharing corner verts
    ts = (0.0, 0.35, 0.70, 1.0)
    cs = (-1.0, -0.5, 0.0, 0.5, 1.0)
    y_m = [ry * (1.0 - t) for t in ts]
    x_e = [rx * (1.0 - t) + ridge_x * t for t in ts]
    z_b = [z_eave + rise * (t ** 1.32) + 0.20 * ((1.0 - t) ** 1.6) for t in ts]
    uv_scale_r = 44.0 / 512.0
    du_r = UV_DTD_ROOF[2] - UV_DTD_ROOF[0]
    dv_r = UV_DTD_ROOF[3] - UV_DTD_ROOF[1]

    def g_pt(sy: float, j: int, i: int) -> Tuple[float, float, float]:
        c = cs[j]
        z_flare = 0.20 * ((1.0 - ts[i]) ** 1.6) * (abs(c) ** 1.65)
        return (c * x_e[i], 0.45 + sy * y_m[i], z_eave + rise * (ts[i] ** 1.32) + z_flare)

    for sy in (-1.0, +1.0):
        for i in range(3):
            v0_r = UV_DTD_ROOF[1] + (i / 3.0) * dv_r
            v1_r = UV_DTD_ROOF[1] + ((i + 1) / 3.0) * dv_r
            for j in range(4):
                p00 = g_pt(sy, j, i)
                p10 = g_pt(sy, j + 1, i)
                p11 = g_pt(sy, j + 1, i + 1)
                p01 = g_pt(sy, j, i + 1)
                u0_r = UV_DTD_ROOF[0] + (j % 2) * (0.5 * du_r)
                u1_r = u0_r + 0.48 * du_r
                quad = [p00, p10, p11, p01] if sy < 0 else [p10, p00, p01, p11]
                mc.quad(quad, [(u0_r, v0_r), (u1_r, v0_r), (u1_r, v1_r), (u0_r, v1_r)], "dtd")

    for side, jc in ((-1.0, 0), (+1.0, 4)):
        for i in range(3):
            v0_r = UV_DTD_ROOF[1] + (i / 3.0) * dv_r
            v1_r = UV_DTD_ROOF[1] + ((i + 1) / 3.0) * dv_r
            pf0, pb0 = g_pt(-1.0, jc, i), g_pt(+1.0, jc, i)
            pf1, pb1 = g_pt(-1.0, jc, i + 1), g_pt(+1.0, jc, i + 1)
            u0_r, u1_r = UV_DTD_ROOF[0], UV_DTD_ROOF[2] - 0.04 * du_r
            if i < 2:
                pts = [pf0, pb0, pb1, pf1] if side > 0 else [pb0, pf0, pf1, pb1]
                mc.quad(pts, [(u0_r, v0_r), (u1_r, v0_r), (u1_r, v1_r), (u0_r, v1_r)], "dtd")
            else:
                pts = [pf0, pb0, pf1] if side > 0 else [pb0, pf0, pf1]
                mc.tri(pts, [(u0_r, v0_r), (u1_r, v0_r), (0.5 * (u0_r + u1_r), v1_r)], "dtd")

    # Ridge beam + dark walnut soffit cap so underside is 100% solid
    mc.tiled_box(0.0, 0.45, z_eave + rise - 0.05, ridge_x * 2.0 + 0.16, 0.24, 0.22, "dtd", UV_DTD_ROOF, target_tpm=44.0)
    mc.subrect_box(0.0, 0.45, z_eave - 0.06, rx * 1.92, ry * 1.92, 0.08, "walnut", UV_WALNUT_BEAM, target_tpm=44.0)

    results.append(mc.export_glb("tp_village_inn.glb"))

    out_info_json.write_text(json.dumps(results, indent=2), encoding="utf-8")


def update_kit_manifest(mesh_metrics: List[Dict[str, Any]]) -> None:
    from PIL import Image

    mf = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    old_tex = {t["name"]: t for t in mf.get("textures", [])}
    for fname in ("tp_waterwheel.png", "tp_crop_bed.png"):
        p = TEX_DIR / fname
        im = Image.open(p)
        old_tex[fname] = {
            "name": fname,
            "path": f"textures/{fname}",
            "dims_px": [im.width, im.height],
            "mode": im.mode,
            "category": "atlas",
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
    import extract_colong_foothill_props as colong_base
    import audit_hd2d_art_quality as audit

    run_stage1_textures()

    cache_dir = Path(args.cache_dir)
    cache_dir.mkdir(parents=True, exist_ok=True)
    res_json = cache_dir / "hero_build_res.json"
    blender_exe = resolve_blender_exe(args.blender)

    subprocess.run(
        [str(blender_exe), "-b", "--python-exit-code", "1", "-P", str(Path(__file__).resolve()), "--", "--blender-worker", str(res_json)],
        check=True,
    )
    built_results = json.loads(res_json.read_text(encoding="utf-8"))
    update_kit_manifest(built_results)

    # Audit North Vista + 4 new GLBs + 2 new textures
    v_rec, v_errs = audit._check_sect_vista_entry("thanh_phong_thon", VISTA_OUT_PATH)
    print(f"[Audit Vista] {v_rec['name']}: pass={v_rec['pass']} luma={v_rec.get('fgLuma')} fail={v_errs}")
    failures = len(v_errs)

    audits, mesh_fails = colong_base.audit_all_props(built_results)
    failures += mesh_fails

    tile_dir = cache_dir / "tiles"
    sheet_cfg = cache_dir / "render_sheet_cfg.json"
    render_glbs = [str(MESH_DIR / a["name"]) for a in audits]
    ds_map = {k: list(v["double_sided"]) for k, v in HERO_SPECS.items()}
    sheet_cfg.write_text(json.dumps({"tile_dir": str(tile_dir), "glb_paths": render_glbs, "double_sided_by_prop": ds_map}, indent=2), encoding="utf-8")
    subprocess.run(
        [str(blender_exe), "-b", "--python-exit-code", "1", "-P", str(Path(colong_base.__file__).resolve()), "--", "--render-sheet", str(sheet_cfg)],
        check=True,
    )
    colong_base.compose_contact_sheet(tile_dir, audits, Path(args.sheet_out))
    print(f"[Done] HeroAssets={len(audits)} Failures={failures}")
    return 1 if failures > 0 else 0


def main() -> int:
    argv = sys.argv[1:]
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    ap = argparse.ArgumentParser(description="Build 18C waterwheel, crop bed, wood fence, inn, and vista.")
    ap.add_argument("--blender-worker", type=str, default=None)
    ap.add_argument("--cache-dir", type=str, default=str(Path(tempfile.gettempdir()) / "hkh_tp_hero_cache"))
    ap.add_argument("--sheet-out", type=str, default=str(DEFAULT_SHEET_OUT))
    ap.add_argument("--blender", type=str, default=None)
    args = ap.parse_args(argv)
    if args.blender_worker:
        run_blender_hero_worker(Path(args.blender_worker))
        return 0
    return run_host(args)


if __name__ == "__main__":
    raise SystemExit(main())
