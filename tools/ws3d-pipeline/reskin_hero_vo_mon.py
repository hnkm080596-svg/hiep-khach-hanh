"""Original Hiep Khach Hanh wandering swordsman reskin for vo_mon_nam_ba026.

Replaces Tran Vu's dark coat, blue chest, teal sash, hair crown, and broadsword with:
  - Warm ivory-cream hemp outer coat (#e6dfd0) + antique bronze trim (#c89e4b)
  - Deep slate-indigo vest, lapels, and trousers (#243548)
  - Crimson martial waist sash and wrist wraps (#9e2a2b)
  - Original 3D woven bamboo conical hat (Dau Lap) skinned to Bip001 Head
  - Original 3D slender cold-silver Jianghu longsword (Truong Kiem) skinned to Bip001 R Hand

Usage (Blender 5.2):
  "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" -b -P tools/ws3d-pipeline/reskin_hero_vo_mon.py -- --proof-out <path.png>
"""

from __future__ import annotations

import argparse
import math
import sys
import tempfile
from pathlib import Path
from typing import Any

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

REPO_ROOT = SCRIPT_DIR.parent.parent
OUT_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "actors"


def _hex_rgb(h: str) -> np.ndarray:
    h = h.lstrip("#")
    return np.array([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)], dtype=np.float32) / 255.0


IVORY_CREAM = _hex_rgb("#e6dfd0")
IVORY_SHADOW = _hex_rgb("#a89d86")
SLATE_INDIGO = _hex_rgb("#243548")
SLATE_LIGHT = _hex_rgb("#3e5874")
BRONZE_GOLD = _hex_rgb("#c89e4b")
CRIMSON_SASH = _hex_rgb("#9e2a2b")
CRIMSON_BRIGHT = _hex_rgb("#cc413f")
WARM_LEATHER = _hex_rgb("#5a3b26")
BOOT_DARK = _hex_rgb("#3f2a1d")


def _shade_palette(lum_norm: np.ndarray, dark_rgb: np.ndarray, light_rgb: np.ndarray) -> np.ndarray:
    t = np.clip(lum_norm, 0.0, 1.0)[..., None]
    return dark_rgb[None, None, :] * (1.0 - t) + light_rgb[None, None, :] * t


def reskin_ba026_albedo_pixels(pixels_rgba: np.ndarray, canon_mat_name: str) -> np.ndarray:
    """Remap ba026_clotha and ba026_clothb pixels (Blender bottom-up NHxNWx4 float32) to original HKH palette."""
    mat_l = canon_mat_name.lower()
    if "clotha" not in mat_l and "clothb" not in mat_l:
        return pixels_rgba

    # Blender image pixels are stored bottom-up (row 0 = image bottom, row H-1 = image top).
    # Flip vertically to standard top-down UV image coords (v_top in [0..1]) for exact region mapping.
    arr = pixels_rgba[::-1].copy()
    h, w, _ = arr.shape
    rgb = np.clip(arr[..., :3], 0.0, 1.0)
    lum = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]

    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    xs = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    out = rgb.copy()

    if "clotha" in mat_l:
        # 1. Outer coat & wide sleeves (bottom half: y >= 0.55): warm ivory-cream hemp robe + antique bronze seams
        coat_mask = ys >= 0.55
        # Normalize dark charcoal folds [0.04..0.28] smoothly into rich ivory cloth folds
        coat_t = np.clip((lum - 0.04) / 0.22, 0.0, 1.0)
        ivory_coat = _shade_palette(coat_t, IVORY_SHADOW, IVORY_CREAM)
        # Stitch lines & bright border trims (lum > 0.24 inside coat) become antique bronze-gold
        trim_mask = coat_mask & (lum > 0.23) & (lum < 0.75)
        ivory_coat = np.where(trim_mask[..., None], _shade_palette(coat_t, BRONZE_GOLD * 0.72, BRONZE_GOLD * 1.12), ivory_coat)
        # Subtle woven hemp micro-grain
        weave = 0.96 + 0.04 * np.sin(xs * 220.0) * np.cos(ys * 220.0)
        out = np.where(coat_mask[..., None], np.clip(ivory_coat * weave[..., None], 0.0, 1.0), out)

        # 2. Upper-right inner vest & lapels (x >= 0.43, y < 0.55): deep slate-indigo vest + bronze trim
        vest_mask = (xs >= 0.43) & (ys < 0.55)
        is_blue_or_teal = (rgb[..., 2] > rgb[..., 0] * 1.15) | (rgb[..., 1] > rgb[..., 0] * 1.15)
        vest_cloth = vest_mask & is_blue_or_teal
        vest_t = np.clip((lum - 0.03) / 0.28, 0.0, 1.0)
        out = np.where(vest_cloth[..., None], _shade_palette(vest_t, SLATE_INDIGO * 0.72, SLATE_LIGHT), out)

        # Dark brown rope/trim band across vest waist -> antique bronze-gold
        rope_mask = vest_mask & (ys >= 0.27) & (ys <= 0.34) & (rgb[..., 0] > rgb[..., 2] * 1.15)
        out = np.where(rope_mask[..., None], _shade_palette(vest_t, BRONZE_GOLD * 0.65, BRONZE_GOLD * 1.15), out)

        # Green jade gem on chest clasp (x in 0.50..0.60, y in 0.28..0.38) -> crimson ruby/lacquer seal
        gem_mask = (xs >= 0.50) & (xs <= 0.60) & (ys >= 0.28) & (ys <= 0.38) & (rgb[..., 1] > rgb[..., 0] * 1.15)
        out = np.where(gem_mask[..., None], _shade_palette(np.clip(lum * 1.5, 0.0, 1.0), CRIMSON_SASH * 0.8, CRIMSON_BRIGHT), out)

        # 3. Upper-left teal ribbons & wrist wraps (x in 0.10..0.44, y < 0.55): crimson martial wraps
        wrap_mask = (xs >= 0.10) & (xs < 0.44) & (ys < 0.55) & is_blue_or_teal
        wrap_t = np.clip((lum - 0.04) / 0.30, 0.0, 1.0)
        out = np.where(wrap_mask[..., None], _shade_palette(wrap_t, CRIMSON_SASH * 0.72, CRIMSON_BRIGHT), out)

        # Fingerless gloves (top center x=0.39..0.56, y<0.18 and x=0.68..0.84, y<0.24) -> crimson-trimmed warm leather
        glove_mask = (((xs >= 0.39) & (xs <= 0.56) & (ys < 0.18)) | ((xs >= 0.68) & (xs <= 0.84) & (ys < 0.24))) & (lum < 0.32)
        glove_t = np.clip(lum / 0.24, 0.0, 1.0)
        out = np.where(glove_mask[..., None], _shade_palette(glove_t, CRIMSON_SASH * 0.62, CRIMSON_SASH * 1.05), out)

        # Waist leather guard (x=0.19..0.45, y=0.16..0.55): warm oiled leather + bronze hardware
        belt_mask = (xs >= 0.19) & (xs <= 0.45) & (ys >= 0.16) & (ys <= 0.55) & (~wrap_mask)
        metal_belt = belt_mask & (lum > 0.38)
        leather_belt = belt_mask & (lum <= 0.38)
        out = np.where(metal_belt[..., None], _shade_palette(np.clip((lum - 0.35) / 0.5, 0, 1), BRONZE_GOLD * 0.75, BRONZE_GOLD * 1.18), out)
        out = np.where(leather_belt[..., None], _shade_palette(np.clip(lum / 0.36, 0, 1), WARM_LEATHER * 0.68, WARM_LEATHER * 1.25), out)

    elif "clothb" in mat_l:
        # 1. Hanging front sash banner (top-right teal x >= 0.85, y <= 0.44): bold crimson martial sash + gold tassels
        sash_banner = (xs >= 0.84) & (ys <= 0.44)
        sash_t = np.clip((lum - 0.10) / 0.45, 0.0, 1.0)
        is_tassel = sash_banner & (lum > 0.65)
        out = np.where(sash_banner[..., None], _shade_palette(sash_t, CRIMSON_SASH * 0.72, CRIMSON_BRIGHT), out)
        out = np.where(is_tassel[..., None], BRONZE_GOLD * 1.12, out)

        # 2. Inner trousers (top-left x < 0.73, y < 0.38) & mid-right inner lining (x in 0.50..0.74, y in 0.38..0.85): deep slate-indigo
        trouser_mask = ((xs < 0.73) & (ys < 0.38)) | ((xs >= 0.50) & (xs <= 0.74) & (ys >= 0.38) & (ys <= 0.85))
        blue_strip = (xs >= 0.34) & (xs <= 0.42) & (ys >= 0.15) & (ys <= 0.38) & (rgb[..., 2] > rgb[..., 0] * 1.2)
        trouser_only = trouser_mask & (~blue_strip)
        tr_t = np.clip((lum - 0.02) / 0.18, 0.0, 1.0)
        out = np.where(trouser_only[..., None], _shade_palette(tr_t, SLATE_INDIGO * 0.72, SLATE_LIGHT * 0.96), out)
        out = np.where(blue_strip[..., None], _shade_palette(np.clip(lum / 0.4, 0, 1), CRIMSON_SASH * 0.78, CRIMSON_BRIGHT), out)

        # 3. Inner waist wrap (x < 0.50, y in 0.38..0.52): warm ivory-cream hemp
        waist_ivory = (xs < 0.50) & (ys >= 0.38) & (ys < 0.52)
        w_t = np.clip((lum - 0.18) / 0.45, 0.0, 1.0)
        out = np.where(waist_ivory[..., None], _shade_palette(w_t, IVORY_SHADOW * 0.95, IVORY_CREAM * 1.04), out)

        # 4. Waist belt trim (x < 0.50, y in 0.51..0.60, blue): crimson sash band
        belt_blue = (xs < 0.50) & (ys >= 0.51) & (ys <= 0.60) & (rgb[..., 2] > rgb[..., 0] * 1.1)
        out = np.where(belt_blue[..., None], _shade_palette(np.clip(lum / 0.38, 0, 1), CRIMSON_SASH * 0.76, CRIMSON_BRIGHT), out)

        # 5. Boots (x < 0.50, y in 0.60..0.88): dark chestnut travelling boots + dark soles (y >= 0.88)
        boot_mask = (xs < 0.50) & (ys >= 0.60) & (ys <= 0.88)
        b_t = np.clip((lum - 0.05) / 0.30, 0.0, 1.0)
        out = np.where(boot_mask[..., None], _shade_palette(b_t, BOOT_DARK, WARM_LEATHER * 1.15), out)
        sole_mask = (xs >= 0.38) & (xs <= 0.72) & (ys >= 0.88)
        out = np.where(sole_mask[..., None], BOOT_DARK * 0.75, out)

        # 6. Top-right grey buckle & metallic strips (x in 0.74..0.85, y < 0.88): antique bronze-gold trim
        buckle_mask = (xs >= 0.73) & (xs < 0.86) & (ys < 0.88) & (lum > 0.16)
        out = np.where(buckle_mask[..., None], _shade_palette(np.clip(lum / 0.65, 0, 1), BRONZE_GOLD * 0.62, BRONZE_GOLD * 1.15), out)

    arr[..., :3] = np.clip(out, 0.0, 1.0)
    return arr[::-1]


def _make_packed_image(name: str, px_rgba_topdown: np.ndarray, tmp_dir: Path) -> bpy.types.Image:
    """Create a crisp JPEG-backed sRGB Blender image from a top-down HxWx4 float32 array."""
    h, w, _ = px_rgba_topdown.shape
    px_bl = np.ascontiguousarray(px_rgba_topdown[::-1].reshape(-1), dtype=np.float32)
    img = bpy.data.images.new(name=f"{name}_tmp", width=w, height=h, alpha=False)
    img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(px_bl)
    img.update()
    img.pack()
    out_p = tmp_dir / f"{name}.jpg"
    img.filepath_raw = str(out_p)
    img.file_format = "JPEG"
    bpy.context.scene.render.image_settings.quality = 88
    img.save()
    bpy.data.images.remove(img)
    loaded = bpy.data.images.load(str(out_p), check_existing=False)
    loaded.colorspace_settings.name = "sRGB"
    loaded.pack()
    return loaded


def _generate_bamboo_hat_texture(tmp_dir: Path) -> bpy.types.Image:
    """Procedural 512x512 woven bamboo Dau Lap texture (radial ribs, concentric weave, crimson band, dark rim)."""
    size = 512
    u = np.linspace(0.0, 1.0, size, dtype=np.float32)[None, :]  # circumference angle
    v = np.linspace(0.0, 1.0, size, dtype=np.float32)[:, None]  # 0 = apex, 1 = outer rim + underside

    # Base warm tan woven bamboo (#c8a165 -> #9d7540)
    bamboo_lit = _hex_rgb("#cfa86b")
    bamboo_mid = _hex_rgb("#a87f47")
    bamboo_dark = _hex_rgb("#6e4d28")
    rim_dark = _hex_rgb("#352215")
    crown_bronze = _hex_rgb("#b98c3e")

    # Woven bamboo basketry grid: concentric rings + radial split-bamboo ribs
    concentric = 0.5 + 0.5 * np.sin(v * 2.0 * math.pi * 24.0)
    radial = 0.5 + 0.5 * np.sin(u * 2.0 * math.pi * 32.0 + np.floor(v * 24.0) * 0.9)
    weave = 0.55 * concentric + 0.45 * radial
    # Major bamboo structural ribs (16 spokes)
    spokes = np.power(0.5 + 0.5 * np.cos(u * 2.0 * math.pi * 16.0), 6.0)

    col = _shade_palette(weave, bamboo_dark, bamboo_lit)
    col = col * (1.0 - 0.24 * spokes[..., None]) + bamboo_mid[None, None, :] * (0.14 * spokes[..., None])
    # Subtle warm darkening from apex toward outer brim
    col *= (1.06 - 0.14 * v)[..., None]

    # Top woven apex cap (v < 0.10): dark espresso bamboo knot + bronze stud
    col = np.where((v < 0.08)[..., None], _shade_palette(weave, rim_dark, crown_bronze), col)

    # Bold crimson silk hatband wrapping mid-upper cone (v in 0.20 .. 0.33)
    band_mask = (v >= 0.20) & (v <= 0.33)
    band_fold = 0.5 + 0.5 * np.sin(v * 90.0 + np.sin(u * 12.0) * 0.6)
    col = np.where(band_mask[..., None], _shade_palette(band_fold, CRIMSON_SASH * 0.78, CRIMSON_BRIGHT), col)
    # Thin antique bronze trim edging the crimson hatband
    band_trim = ((v >= 0.19) & (v < 0.205)) | ((v > 0.325) & (v <= 0.342))
    col = np.where(band_trim[..., None], BRONZE_GOLD, col)

    # Dark bound espresso woven rim (v in 0.76 .. 0.85)
    rim_mask = (v >= 0.76) & (v <= 0.85)
    rim_lashing = 0.5 + 0.5 * np.sin(u * 2.0 * math.pi * 48.0)
    col = np.where(rim_mask[..., None], _shade_palette(rim_lashing, rim_dark * 0.85, bamboo_dark), col)

    # Shaded underside of conical brim (v > 0.85)
    under_mask = v > 0.85
    col = np.where(under_mask[..., None], _shade_palette(weave, rim_dark * 0.9, bamboo_dark * 0.92), col)

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(col, 0.0, 1.0)
    return _make_packed_image("hkh_bamboo_hat", rgba, tmp_dir)


def _generate_longsword_texture(tmp_dir: Path) -> bpy.types.Image:
    """Procedural 256x256 texture for slender cold-silver Jianghu Truong Kiem longsword."""
    size = 256
    u = np.linspace(0.0, 1.0, size, dtype=np.float32)[None, :]
    v = np.linspace(0.0, 1.0, size, dtype=np.float32)[:, None]
    # UV v-bands:
    #   0.00..0.48 -> cold-silver double-edged blade (gleaming ridge + cool steel edge)
    #   0.48..0.68 -> iron & antique-bronze cloud crossguard & pommel
    #   0.68..0.88 -> crimson diamond-wrapped silk grip
    #   0.88..1.00 -> jade ring & crimson pommel tassel
    col = np.zeros((size, size, 3), dtype=np.float32)

    steel_edge = _hex_rgb("#eef5fc")
    steel_mid = _hex_rgb("#b8cadb")
    steel_fuller = _hex_rgb("#6d8299")
    iron_dark = _hex_rgb("#353230")
    jade_ring = _hex_rgb("#49b58e")

    # Blade: bright center spine + cool fuller sheen
    blade_grad = np.abs(u - 0.5) * 2.0
    blade_col = np.where(
        (blade_grad < 0.22)[..., None],
        _shade_palette(blade_grad / 0.22, steel_fuller, steel_mid),
        _shade_palette((blade_grad - 0.22) / 0.78, steel_mid, steel_edge),
    )
    # Subtle lengthwise sheen
    blade_col = blade_col * (0.94 + 0.08 * np.sin(v * 25.0))[..., None]
    col = np.where((v < 0.48)[..., None], blade_col, col)

    # Guard & pommel: dark wrought iron with antique bronze inlay
    scroll = 0.5 + 0.5 * np.sin(u * 24.0) * np.cos(v * 30.0)
    guard_col = _shade_palette(scroll, iron_dark, BRONZE_GOLD * 1.08)
    col = np.where(((v >= 0.48) & (v < 0.68))[..., None], guard_col, col)

    # Crimson diamond-wrapped silk hilt
    wrap = 0.5 + 0.5 * np.sin((u * 12.0 + v * 48.0)) * np.sin((u * 12.0 - v * 48.0))
    grip_col = _shade_palette(wrap, CRIMSON_SASH * 0.68, CRIMSON_BRIGHT * 1.05)
    col = np.where(((v >= 0.68) & (v < 0.88))[..., None], grip_col, col)

    # Jade pommel ring + crimson tassel
    tassel_col = np.where((u < 0.45)[..., None], jade_ring, CRIMSON_BRIGHT)
    col = np.where((v >= 0.88)[..., None], tassel_col, col)

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(col, 0.0, 1.0)
    return _make_packed_image("hkh_truong_kiem", rgba, tmp_dir)


def _create_simple_pbr_mat(name: str, img: bpy.types.Image, metallic: float = 0.0, roughness: float = 0.78) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nt.nodes.clear()
    out_n = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tex_n = nt.nodes.new("ShaderNodeTexImage")
    tex_n.image = img
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    nt.links.new(tex_n.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out_n.inputs["Surface"])
    mat.use_backface_culling = True
    return mat


def create_bamboo_hat_mesh(arm: bpy.types.Object, tmp_dir: Path) -> bpy.types.Object:
    """Model a sleek slightly back-tilted woven bamboo Dau Lap conical hat skinned 1.0 to Bip001 Head."""
    mesh = bpy.data.meshes.new("hkh_bamboo_hat_mesh")
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    # Profile points (radius, z_local, uv_v_topdown) from apex -> brim -> outer rim -> inner underside -> head cap
    # Graceful flared wuxia cone (diameter 0.66m, crown height 0.21m), seated cleanly above forehead/eyes.
    profile: list[tuple[float, float, float]] = [
        (0.008, 0.215, 0.02),
        (0.055, 0.190, 0.14),
        (0.115, 0.152, 0.27),
        (0.195, 0.102, 0.48),
        (0.275, 0.052, 0.68),
        (0.330, 0.015, 0.78),
        (0.334, 0.002, 0.82),
        (0.322, -0.006, 0.85),
        (0.230, 0.038, 0.90),
        (0.130, 0.095, 0.95),
        (0.092, 0.052, 0.98),
    ]
    segs = 24
    rings: list[list[Any]] = []
    for rad, z, _vt in profile:
        ring = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            ring.append(bm.verts.new((rad * math.cos(ang), rad * math.sin(ang), z)))
        rings.append(ring)

    # Cap apex
    apex_v = bm.verts.new((0.0, 0.0, 0.220))
    for s in range(segs):
        s_next = (s + 1) % segs
        f = bm.faces.new((apex_v, rings[0][s], rings[0][s_next]))
        f.smooth = True
        u0, u1 = s / segs, (s + 1) / segs
        f.loops[0][uv_layer].uv = (0.5 * (u0 + u1), 1.0)
        f.loops[1][uv_layer].uv = (u0, 1.0 - profile[0][2])
        f.loops[2][uv_layer].uv = (u1, 1.0 - profile[0][2])

    for r_idx in range(len(rings) - 1):
        v0 = 1.0 - profile[r_idx][2]
        v1 = 1.0 - profile[r_idx + 1][2]
        for s in range(segs):
            s_next = (s + 1) % segs
            u0, u1 = s / segs, (s + 1) / segs
            f = bm.faces.new((rings[r_idx][s], rings[r_idx + 1][s], rings[r_idx + 1][s_next], rings[r_idx][s_next]))
            f.smooth = True
            f.loops[0][uv_layer].uv = (u0, v0)
            f.loops[1][uv_layer].uv = (u0, v1)
            f.loops[2][uv_layer].uv = (u1, v1)
            f.loops[3][uv_layer].uv = (u1, v0)

    # Add two fluttering crimson silk hatband ribbons trailing down the rear-left (-Y in raw ba026 space!)
    for side_idx, x_off in enumerate((-0.075, -0.045)):
        ribbon_pts = [
            (x_off, -0.105, 0.145),
            (x_off - 0.015, -0.165, 0.085),
            (x_off - 0.025, -0.225, 0.005),
            (x_off - 0.032, -0.275, -0.075 - side_idx * 0.035),
        ]
        hw = 0.014
        r_prev = None
        for p_idx, (rx, ry, rz) in enumerate(ribbon_pts):
            va = bm.verts.new((rx - hw, ry, rz))
            vb = bm.verts.new((rx + hw, ry, rz))
            if r_prev is not None:
                f = bm.faces.new((r_prev[0], va, vb, r_prev[1]))
                f.smooth = True
                for lp in f.loops:
                    lp[uv_layer].uv = (0.5, 1.0 - 0.26)  # samples crimson silk band!
            r_prev = (va, vb)

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()

    # Position snugly on top of ba026 head in REST pose:
    # Face faces +Y, eyes at Z=1.68..1.70, head top at Z=1.825.
    # Seated at Z=1.735 with +13 deg back tilt so crown wraps snugly around head while front brim stays clear above eyes!
    hat_xform = Matrix.Translation(Vector((0.0, -0.008, 1.735))) @ Euler((math.radians(13.0), 0.0, 0.0), "XYZ").to_matrix().to_4x4()
    mesh.transform(hat_xform)
    mesh.update()

    img = _generate_bamboo_hat_texture(tmp_dir)
    mat = _create_simple_pbr_mat("hkh_bamboo_hat", img, metallic=0.0, roughness=0.82)
    mat.use_backface_culling = False
    mesh.materials.append(mat)

    obj = bpy.data.objects.new("HKH_BAMBOO_HAT", mesh)
    bpy.context.scene.collection.objects.link(obj)

    head_bone = next((b.name for b in arm.data.bones if b.name == "Bip001 Head"), "Bip001 Head")
    arm.data.bones[head_bone].use_deform = True
    vg = obj.vertex_groups.new(name=head_bone)
    vg.add([v.index for v in mesh.vertices], 1.0, "REPLACE")
    amod = obj.modifiers.new(name="Armature", type="ARMATURE")
    amod.object = arm
    amod.use_vertex_groups = True
    return obj


def create_jianghu_longsword_mesh(arm: bpy.types.Object, wp_world_mat: Matrix, tmp_dir: Path) -> bpy.types.Object:
    """Model a slender gleaming cold-silver Jianghu Truong Kiem longsword skinned 1.0 to Bip001 R Hand."""
    mesh = bpy.data.meshes.new("hkh_truong_kiem_mesh")
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    def add_ring_loft(
        sections: list[tuple[float, list[tuple[float, float]]]],
        uv_v0: float,
        uv_v1: float,
        cap_start: bool = True,
        cap_end: bool = True,
    ) -> None:
        rings = []
        for y_pos, pts_xz in sections:
            rings.append([bm.verts.new((px, y_pos, pz)) for px, pz in pts_xz])
        n = len(rings[0])
        for i in range(len(rings) - 1):
            va = 1.0 - (uv_v0 + (uv_v1 - uv_v0) * (i / max(1, len(rings) - 1)))
            vb = 1.0 - (uv_v0 + (uv_v1 - uv_v0) * ((i + 1) / max(1, len(rings) - 1)))
            for s in range(n):
                sn = (s + 1) % n
                u0, u1 = s / n, (s + 1) / n
                f = bm.faces.new((rings[i][s], rings[i + 1][s], rings[i + 1][sn], rings[i][sn]))
                f.smooth = False
                f.loops[0][uv_layer].uv = (u0, va)
                f.loops[1][uv_layer].uv = (u0, vb)
                f.loops[2][uv_layer].uv = (u1, vb)
                f.loops[3][uv_layer].uv = (u1, va)
        if cap_start and len(rings[0]) >= 3:
            fc = bm.faces.new(list(reversed(rings[0])))
            for lp in fc.loops:
                lp[uv_layer].uv = (0.5, 1.0 - uv_v0)
        if cap_end and len(rings[-1]) >= 3:
            fc = bm.faces.new(rings[-1])
            for lp in fc.loops:
                lp[uv_layer].uv = (0.5, 1.0 - uv_v1)

    def diamond_xz(hx: float, hz: float) -> list[tuple[float, float]]:
        return [(0.0, hz), (hx, 0.0), (0.0, -hz), (-hx, 0.0)]

    def oct_xz(hx: float, hz: float) -> list[tuple[float, float]]:
        out = []
        for k in range(8):
            a = k * math.pi / 4.0
            out.append((hx * math.cos(a), hz * math.sin(a)))
        return out

    # 1. Slender gleaming diamond-section cold-silver blade (y = +0.095 -> +1.07)
    blade_sections = [
        (0.095, diamond_xz(0.011, 0.030)),
        (0.350, diamond_xz(0.010, 0.026)),
        (0.720, diamond_xz(0.0085, 0.022)),
        (0.950, diamond_xz(0.0065, 0.016)),
        (1.065, diamond_xz(0.0015, 0.002)),
    ]
    add_ring_loft(blade_sections, 0.04, 0.44)

    # 2. Ornate iron-and-bronze cloud crossguard (y = +0.068 -> +0.105, flared along Z)
    guard_sections = [
        (0.068, oct_xz(0.018, 0.045)),
        (0.082, oct_xz(0.020, 0.086)),
        (0.095, oct_xz(0.018, 0.074)),
        (0.108, oct_xz(0.014, 0.038)),
    ]
    add_ring_loft(guard_sections, 0.50, 0.65)

    # 3. Crimson silk-wrapped oval grip (y = -0.145 -> +0.072)
    grip_sections = [
        (-0.145, oct_xz(0.014, 0.019)),
        (-0.070, oct_xz(0.015, 0.021)),
        (0.000, oct_xz(0.016, 0.022)),
        (0.070, oct_xz(0.015, 0.021)),
    ]
    add_ring_loft(grip_sections, 0.70, 0.86)

    # 4. Antique bronze pommel cap (y = -0.185 -> -0.142)
    pommel_sections = [
        (-0.185, oct_xz(0.010, 0.014)),
        (-0.168, oct_xz(0.021, 0.026)),
        (-0.142, oct_xz(0.016, 0.021)),
    ]
    add_ring_loft(pommel_sections, 0.50, 0.65)

    # 5. Jade pommel ring + fluttering crimson tassel trailing behind grip (y = -0.185 -> -0.34)
    tassel_sections = [
        (-0.185, oct_xz(0.007, 0.007)),
        (-0.215, oct_xz(0.011, 0.011)),
        (-0.265, oct_xz(0.014, 0.014)),
        (-0.335, oct_xz(0.005, 0.005)),
    ]
    add_ring_loft(tassel_sections, 0.89, 0.99)

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()

    # Transform local weapon coords into exact REST-pose hand grip matrix
    mesh.transform(wp_world_mat)
    mesh.update()

    img = _generate_longsword_texture(tmp_dir)
    mat = _create_simple_pbr_mat("hkh_truong_kiem", img, metallic=0.45, roughness=0.35)
    mesh.materials.append(mat)

    obj = bpy.data.objects.new("SLOT_WEAPON_A_hkh_truong_kiem", mesh)
    bpy.context.scene.collection.objects.link(obj)

    hand_bone = next((b.name for b in arm.data.bones if b.name == "Bip001 R Hand"), "Bip001 R Hand")
    arm.data.bones[hand_bone].use_deform = True
    vg = obj.vertex_groups.new(name=hand_bone)
    vg.add([v.index for v in mesh.vertices], 1.0, "REPLACE")
    amod = obj.modifiers.new(name="Armature", type="ARMATURE")
    amod.object = arm
    amod.use_vertex_groups = True
    return obj


def apply_hero_reskin_geometry(arm: bpy.types.Object, tmp_dir: Path) -> None:
    """Replace Tran Vu's hair crown & broadsword with original bamboo hat & cold-silver longsword."""
    prev_pose = arm.data.pose_position
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()

    # Capture original weapon world transform before removing Tran Vu's wp2001 broadsword
    wp_world = Matrix.Identity(4)
    for o in list(bpy.data.objects):
        if o.type != "MESH":
            continue
        nl = o.name.lower()
        if "slot_weapon_" in nl or nl.startswith("wp"):
            wp_world = o.matrix_world.copy()
            bpy.data.objects.remove(o, do_unlink=True)
        elif "headdress" in nl:
            # Remove Tran Vu's ornate hair crown so our conical bamboo hat sits cleanly
            bpy.data.objects.remove(o, do_unlink=True)

    create_bamboo_hat_mesh(arm, tmp_dir)
    create_jianghu_longsword_mesh(arm, wp_world, tmp_dir)

    arm.data.pose_position = prev_pose
    bpy.context.view_layer.update()


def render_hero_reskin_proof(glb_path: Path, proof_path: Path) -> None:
    """Render Front (-16 deg pitch), 3/4 Side, Back, and Attack views of the reskinned HKH hero."""
    print(f"\n=== Rendering Hero Reskin Proof -> {proof_path} ===")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 16
    scene.eevee.use_shadows = True
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 640
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"

    for vt in ("AgX", "Standard"):
        try:
            scene.view_settings.view_transform = vt
            break
        except Exception:
            pass
    scene.view_settings.exposure = 0.18

    world = bpy.data.worlds.new("HeroProofWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.58, 0.62, 0.66, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    # Warm earthy flagstone-toned ground plane at exact Z=0.0
    bpy.ops.mesh.primitive_plane_add(size=24.0, location=(0.0, 0.0, 0.0))
    ground = bpy.context.active_object
    gmat = bpy.data.materials.new("GroundEarth")
    gbsdf = next(n for n in gmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    gbsdf.inputs["Base Color"].default_value = (0.44, 0.40, 0.32, 1.0)
    gbsdf.inputs["Roughness"].default_value = 0.9
    ground.data.materials.append(gmat)

    # Warm WS-inspired low golden sun + cool fill
    sun_d = bpy.data.lights.new("KeySun", type="SUN")
    sun_d.energy = 3.5
    sun_d.color = (1.0, 0.945, 0.66)
    sun = bpy.data.objects.new("KeySun", sun_d)
    sun.rotation_euler = Euler((math.radians(56), math.radians(8), math.radians(-35)), "XYZ")
    scene.collection.objects.link(sun)

    fill_d = bpy.data.lights.new("FillArea", type="AREA")
    fill_d.energy = 240.0
    fill_d.size = 9.0
    fill_d.color = (0.78, 0.88, 1.0)
    fill = bpy.data.objects.new("FillArea", fill_d)
    fill.location = Vector((-4.5, -7.5, 4.0))
    fill.rotation_euler = (Vector((0, 0, 1)) - fill.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(fill)

    # 4 views left-to-right: Front Idle (0 deg), 3/4 Front-Right (45 deg), Back (180 deg), Action Slash (35 deg)
    poses = [
        (-2.55, 0.0, "idle", 0),
        (-0.85, 48.0, "idle", 12),
        (0.85, 180.0, "idle", 0),
        (2.55, -38.0, "attack", 9),
    ]
    for x_pos, yaw_deg, clip_name, _f in poses:
        before = set(bpy.data.objects)
        before_acts = set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=str(glb_path))
        added = [o for o in bpy.data.objects if o not in before]
        added_acts = [a for a in bpy.data.actions if a not in before_acts]
        for o in list(added):
            if o.type == "MESH" and o.name.startswith("Icosphere"):
                bpy.data.objects.remove(o, do_unlink=True)
                added.remove(o)
        for r in [o for o in added if o.parent is None]:
            r.location.x += x_pos
            r.rotation_mode = "XYZ"
            r.rotation_euler.z += math.radians(yaw_deg)
        arm = next((o for o in added if o.type == "ARMATURE"), None)
        if arm and arm.animation_data:
            act = next((a for a in added_acts if a.name.startswith(clip_name)), None)
            if act:
                arm.animation_data.action = act
                if hasattr(act, "slots") and len(act.slots) > 0:
                    arm.animation_data.action_slot = act.slots[0]

    scene.frame_set(9)
    bpy.context.view_layer.update()

    # Camera pitched at exact Wandering Sword -16 deg elevation so face visibility under bamboo hat is verified!
    cam_d = bpy.data.cameras.new("HeroProofCam")
    cam_d.type = "ORTHO"
    cam_d.ortho_scale = 7.4
    cam = bpy.data.objects.new("HeroProofCam", cam_d)
    pitch_rad = math.radians(16.0)
    dist = 14.0
    cam.location = Vector((0.0, -dist * math.cos(pitch_rad), 1.05 + dist * math.sin(pitch_rad)))
    cam.rotation_euler = (Vector((0.0, 0.0, 1.05)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam)
    scene.camera = cam

    proof_path.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(proof_path)
    bpy.ops.render.render(write_still=True)
    print(f"  [OK] Hero reskin proof saved: {proof_path} ({proof_path.stat().st_size} bytes)")


def main() -> None:
    import pack_gulong_rigs

    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Reskin and pack vo_mon_nam_ba026 with bamboo hat and longsword.")
    parser.add_argument("--proof-out", type=Path, default=None)
    args = parser.parse_args(argv)

    pbr_index = pack_gulong_rigs.load_merged_pbr_index()
    extras_idx = pack_gulong_rigs.load_merged_extras_index()
    hero_spec = next(s for s in pack_gulong_rigs.PACK_SPECS if s["packId"] == "vo_mon_nam_ba026")

    with tempfile.TemporaryDirectory(prefix="ws3d_hero_reskin_") as tmp:
        entry = pack_gulong_rigs.pack_single_character(hero_spec, pbr_index, extras_idx, Path(tmp))

    # Merge updated hero metrics into manifest.json
    manifest_path = OUT_DIR / "manifest.json"
    import json

    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.is_file() else {"schemaVersion": "1.0.0-ws3d-actors", "packs": {}}
    manifest["packs"]["vo_mon_nam_ba026"] = {
        "file": entry["file"],
        "heightM": entry["heightM"],
        "radiusM": entry["radiusM"],
        "triCount": entry["triCount"],
        "clips": entry["clips"],
        "outlineThickness": entry["outlineThickness"],
    }
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    if args.proof_out is not None:
        render_hero_reskin_proof(OUT_DIR / entry["file"], args.proof_out)


if __name__ == "__main__":
    main()
