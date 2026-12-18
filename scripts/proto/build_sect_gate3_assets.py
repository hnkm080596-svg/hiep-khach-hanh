#!/usr/bin/env python3
"""
Stage 3a: Shaolin (tl_*) & Wudang (vd_*) HD-2D Architectural GLB Kit Builder (Blender 5.2).

Run headless via Blender 5.2:
  "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --python scripts/proto/build_sect_gate3_assets.py

Outputs:
  1. 15 Shaolin GLBs (tl_*.glb) + 17 Wudang GLBs (vd_*.glb) inside:
       public/assets/ws3d/original_kits/core_song_ming/meshes/
  2. Updated kit_manifest.json (preserving all existing cm_*/dtd_*/gh_* entries).
  3. Isometric Blender proof contact sheet labeled via Pillow ONLY on proof image:
       C:/Users/hnkm0/.gemini/antigravity/brain/1f8d1254-7ab6-4fae-9122-49e60cef4872/scratch/stage3a_glb_kits_proof.png
"""

from __future__ import annotations

import json
import math
import re
import shutil
import struct
import subprocess
import sys
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

import bmesh
import bpy
from mathutils import Euler, Vector

REPO_ROOT = Path(__file__).resolve().parents[2]
KIT_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "original_kits" / "core_song_ming"
TEX_DIR = KIT_DIR / "textures"
MESH_DIR = KIT_DIR / "meshes"
KIT_MANIFEST_PATH = KIT_DIR / "kit_manifest.json"
PROOF_IMAGE_PATH = Path(
    "C:/Users/hnkm0/.gemini/antigravity/brain/1f8d1254-7ab6-4fae-9122-49e60cef4872/scratch/stage3a_glb_kits_proof.png"
)

TILE_SCALE = 0.175      # 0.175 * 256 = 44.8 texels/m on 256x256 seamless surfaces
ROOF_UV = 0.175         # 44.8 texels/m along roof slope & span
TARGET_TPM = 44.8       # Canonical 18C pixel density target

# Shaolin 512x512 atlas (tl_crimson_hall_atlas.png) UV rects in Blender space (V=1 top, V=0 bottom)
TL_UV_CRIMSON_FULL = (0.003, 0.754, 0.997, 0.996)      # Band 0: beams + brackets + center pillar
TL_UV_CRIMSON_EAVE = (0.004, 0.878, 0.996, 0.996)      # Band 0 upper: lintel + simple brackets
TL_UV_CRIMSON_BEAM = (0.040, 0.756, 0.450, 0.870)      # Band 0 lower-left: horizontal crimson beam + gold cap
TL_UV_CRIMSON_PILLAR = (0.486, 0.756, 0.537, 0.870)    # Band 0 center: shaded crimson cylinder pillar
TL_UV_LATTICE_8BAYS = (0.003, 0.504, 0.997, 0.746)     # Band 1: 8 crimson lattice sanctuary doors
TL_UV_LATTICE_2BAYS = (0.125, 0.504, 0.375, 0.746)     # Band 1 bays 1-2: twin octagonal medallion doors
TL_UV_LATTICE_1BAY = (0.004, 0.504, 0.123, 0.746)      # Band 1 bay 0: single lattice window/door
TL_UV_DOUGONG_FRIEZE = (0.003, 0.254, 0.997, 0.496)    # Band 2: ornate crimson & turquoise dougong frieze
TL_UV_GRANITE_PLINTH = (0.003, 0.004, 0.997, 0.246)    # Band 3: carved stone coping + ashlar plinth
TL_UV_GRANITE_ASHLAR = (0.003, 0.004, 0.997, 0.185)    # Band 3 lower: ashlar stone masonry courses

# Wudang 512x512 atlas (vd_sanctuary_atlas.png) UV rects in Blender space (V=1 top, V=0 bottom)
VD_UV_TIMBER_FULL = (0.003, 0.754, 0.997, 0.996)       # Band 0: dark vermilion timber framing
VD_UV_VERMILION_BEAM = (0.040, 0.936, 0.210, 0.976)    # Band 0 top: clean dark vermilion lintel beam
VD_UV_VERMILION_PILLAR = (0.247, 0.816, 0.265, 0.928)  # Band 0: clean shaded dark vermilion cylindrical pillar
VD_UV_VERMILION_PANEL = (0.285, 0.756, 0.475, 0.934)   # Band 0: dark vermilion timber wainscot
VD_UV_LATTICE_4BAYS = (0.003, 0.504, 0.997, 0.746)     # Band 1: 4 Taoist sanctuary doors
VD_UV_LATTICE_BAGUA = (0.004, 0.504, 0.246, 0.746)     # Band 1 bay 0: octagonal Bagua double door
VD_UV_LATTICE_RECT = (0.254, 0.504, 0.496, 0.746)      # Band 1 bay 1: rectangular Taoist lattice door
VD_UV_MARBLE_BALUSTRADE = (0.003, 0.254, 0.997, 0.496) # Band 2: carved white marble cloud-scroll balustrade
VD_UV_MARBLE_CORNICE = (0.004, 0.435, 0.996, 0.494)    # Band 2 top: continuous carved white marble cloud-scroll frieze
VD_UV_MARBLE_POST = (0.232, 0.260, 0.270, 0.490)       # Band 2: carved white marble newel post
VD_UV_MARBLE_BLOCK = (0.026, 0.356, 0.216, 0.428)      # Band 2 panel: pure white marble block without railing posts
VD_UV_DOUGONG_FRIEZE = (0.003, 0.004, 0.997, 0.246)    # Band 3: ornate teal-slate & gold Taoist dougong frieze

# Auxiliary 256x256 clean pixel-art sub-rects (Blender space)
UV_WALNUT_PILLAR = (0.006, 0.756, 0.494, 0.994)
UV_WALNUT_BEAM = (0.006, 0.506, 0.494, 0.744)
UV_PIER_PLANKS = (0.006, 0.006, 0.494, 0.244)
UV_BALUSTRADE_STONE = (0.506, 0.256, 0.994, 0.494)
UV_RED_LACQUER = (0.506, 0.006, 0.744, 0.244)
UV_BRONZE_TRIM = (0.756, 0.006, 0.994, 0.244)

UV_MARTIAL_WALNUT = (0.008, 0.508, 0.492, 0.992)
UV_MARTIAL_OAK = (0.508, 0.520, 0.992, 0.742)
UV_MARTIAL_TAN = (0.508, 0.265, 0.992, 0.375)
UV_MARTIAL_HARDWOOD = (0.508, 0.258, 0.992, 0.492)
UV_MARTIAL_CEDAR = (0.508, 0.548, 0.992, 0.608)

UV_PLANK_DECK = (0.008, 0.260, 0.992, 0.992)
UV_PLANK_BARREL = (0.008, 0.008, 0.620, 0.242)
UV_PLANK_ENDGRAIN = (0.642, 0.008, 0.820, 0.242)

UV_ANVIL_IRON = (0.008, 0.758, 0.492, 0.992)
UV_ANVIL_IRON_DARK = (0.016, 0.508, 0.484, 0.742)
UV_ANVIL_LOG_END = (0.508, 0.508, 0.992, 0.742)
UV_ANVIL_COALS = (0.008, 0.008, 0.492, 0.492)
UV_ANVIL_WOOD = (0.508, 0.008, 0.844, 0.492)

UV_ALCH_BRONZE = (0.008, 0.508, 0.492, 0.992)
UV_ALCH_WOOD = (0.508, 0.758, 0.992, 0.992)
UV_ALCH_COALS = (0.508, 0.508, 0.742, 0.742)
UV_ALCH_GOLD = (0.835, 0.585, 0.915, 0.665)
UV_ALCH_HERBS = (0.008, 0.008, 0.492, 0.242)


def uv_cell_128(x0: float, y0: float, x1: float, y1: float) -> Tuple[float, float, float, float]:
    """Convert top-left 128x128 coordinates of gh_market_props_atlas into Blender UVs."""
    return (
        (x0 + 0.30) / 128.0,
        1.0 - (y1 - 0.30) / 128.0,
        (x1 - 0.30) / 128.0,
        1.0 - (y0 + 0.30) / 128.0,
    )


UV_PROP_LANTERN = uv_cell_128(3, 1, 29, 31)
UV_PROP_WINE_JARS = uv_cell_128(1, 65, 31, 95)
UV_PROP_CRATES = uv_cell_128(64, 64, 96, 96)
UV_PROP_FIREWOOD = uv_cell_128(64, 96, 96, 128)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load_packed_image(tex_name: str, colorspace: str = "sRGB") -> bpy.types.Image:
    if tex_name in bpy.data.images:
        img = bpy.data.images[tex_name]
    else:
        path = TEX_DIR / tex_name
        if not path.exists():
            raise FileNotFoundError(f"Missing texture: {path}")
        img = bpy.data.images.load(str(path), check_existing=True)
        img.name = tex_name
    img.colorspace_settings.name = colorspace
    img.pack()
    return img


def make_pixel_material(
    mat_name: str,
    tex_name: str,
    *,
    alpha_clip: bool = False,
    double_sided: bool = False,
    roughness: float = 0.88,
    emissive_tex_name: Optional[str] = None,
    emissive_strength: float = 0.0,
) -> bpy.types.Material:
    if mat_name in bpy.data.materials:
        return bpy.data.materials[mat_name]
    mat = bpy.data.materials.new(name=mat_name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = load_packed_image(tex_name)
    tex.interpolation = "Closest"
    tex.extension = "CLIP" if alpha_clip else "REPEAT"

    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha_clip:
        bsdf.inputs["Alpha"].default_value = 1.0
        alpha_gate = nt.nodes.new("ShaderNodeMath")
        alpha_gate.operation = "GREATER_THAN"
        alpha_gate.inputs[1].default_value = 0.5
        nt.links.new(tex.outputs["Alpha"], alpha_gate.inputs[0])
        nt.links.new(alpha_gate.outputs[0], bsdf.inputs["Alpha"])

    if emissive_tex_name is not None and emissive_strength > 0.0:
        em_tex = nt.nodes.new("ShaderNodeTexImage")
        em_tex.image = load_packed_image(emissive_tex_name)
        em_tex.interpolation = "Closest"
        em_tex.extension = "CLIP" if alpha_clip else "REPEAT"
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emissive_strength
        if "Emission Color" in bsdf.inputs:
            nt.links.new(em_tex.outputs["Color"], bsdf.inputs["Emission Color"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


class SectMaterialBank:
    """Shared crisp pixel-art material slots for Shaolin and Wudang 18C GLB kits."""

    TEX_SIZES: Dict[str, int] = {
        "tl_roof": 256,
        "tl_wall": 256,
        "tl_stone": 256,
        "tl_atlas": 512,
        "tl_ground": 256,
        "tl_cliff": 256,
        "vd_roof": 256,
        "vd_wall": 256,
        "vd_stone": 256,
        "vd_atlas": 512,
        "vd_taiji": 512,
        "wood": 256,
        "martial": 256,
        "anvil": 256,
        "alchemy": 256,
        "walnut": 256,
        "seawall": 256,
        "props": 256,
        "props_glow": 256,
    }

    def __init__(self) -> None:
        self.mats: List[bpy.types.Material] = []
        self.name_to_idx: Dict[str, int] = {}
        self.register("tl_roof", make_pixel_material("mat_tl_amber_tiles", "tl_amber_glazed_tiles.png", roughness=0.78))
        self.register("tl_wall", make_pixel_material("mat_tl_ochre_wall", "tl_ochre_temple_wall.png", roughness=0.90))
        self.register("tl_stone", make_pixel_material("mat_tl_flagstone", "tl_temple_flagstone.png", roughness=0.88))
        self.register("tl_atlas", make_pixel_material("mat_tl_crimson_atlas", "tl_crimson_hall_atlas.png", roughness=0.84))
        self.register("tl_ground", make_pixel_material("mat_tl_mountain_dirt", "tl_mountain_dirt_grass.png", roughness=0.94))
        self.register("tl_cliff", make_pixel_material("mat_tl_limestone_cliff", "dtd_limestone_cliff.png", roughness=0.92))

        self.register("vd_roof", make_pixel_material("mat_vd_emerald_tiles", "vd_emerald_glazed_tiles.png", roughness=0.78))
        self.register("vd_wall", make_pixel_material("mat_vd_taoist_wall", "vd_taoist_wall.png", roughness=0.90))
        self.register("vd_stone", make_pixel_material("mat_vd_courtyard_stone", "vd_courtyard_stone.png", roughness=0.88))
        self.register("vd_atlas", make_pixel_material("mat_vd_sanctuary_atlas", "vd_sanctuary_atlas.png", roughness=0.84))
        self.register(
            "vd_taiji",
            make_pixel_material("mat_vd_taiji_medallion", "vd_taiji_medallion.png", alpha_clip=True, roughness=0.86),
        )

        self.register("wood", make_pixel_material("mat_sect_plank_wood", "dtd_plank_wood.png", roughness=0.86))
        self.register("martial", make_pixel_material("mat_sect_martial_props", "dtd_martial_props.png", roughness=0.86))
        self.register("anvil", make_pixel_material("mat_sect_anvil_props", "dtd_anvil_props.png", roughness=0.82))
        self.register("alchemy", make_pixel_material("mat_sect_alchemy_props", "dtd_y_thuat_lo_dan.png", roughness=0.84))
        self.register("walnut", make_pixel_material("mat_sect_walnut_trim", "gh_walnut_timber_trim.png", roughness=0.84))
        self.register("seawall", make_pixel_material("mat_sect_dark_stone", "gh_seawall_stone.png", roughness=0.90))
        self.register("soil", make_pixel_material("mat_cm_planter_soil", "gh_planter_soil.png", roughness=0.96))
        self.register("cm_surface", make_pixel_material("mat_cm_camp_relay_surface", "cm_camp_relay_surface.png", roughness=0.88))
        self.register(
            "cm_cutout",
            make_pixel_material(
                "mat_cm_camp_relay_cutout",
                "cm_camp_relay_cutouts.png",
                alpha_clip=True,
                double_sided=True,
                roughness=0.84,
            ),
        )
        self.register(
            "cm_flame_glow",
            make_pixel_material(
                "mat_cm_camp_flame_glow",
                "cm_camp_relay_cutouts.png",
                alpha_clip=True,
                double_sided=True,
                roughness=0.68,
                emissive_tex_name="cm_camp_relay_emissive.png",
                emissive_strength=1.65,
            ),
        )
        self.register(
            "props",
            make_pixel_material("mat_sect_props_atlas", "gh_market_props_atlas.png", alpha_clip=True, double_sided=True, roughness=0.84),
        )
        self.register(
            "props_glow",
            make_pixel_material(
                "mat_sect_props_glow",
                "gh_market_props_atlas.png",
                alpha_clip=True,
                double_sided=True,
                roughness=0.70,
                emissive_tex_name="gh_props_emissive.png",
                emissive_strength=1.30,
            ),
        )

    def register(self, key: str, mat: bpy.types.Material) -> int:
        idx = len(self.mats)
        self.mats.append(mat)
        self.name_to_idx[key] = idx
        return idx

    def idx(self, key: str) -> int:
        return self.name_to_idx[key]

    def tex_size(self, key: str) -> int:
        return self.TEX_SIZES.get(key, 256)


class SectMeshBuilder:
    """
    Constructs detailed Song-Ming Shaolin & Wudang 18C pixel-art meshes in Blender Z-up space.
    Convention:
      x -> East (+X)
      y -> North (+Y), Front facade faces -Y (glTF +Z = South toward camera)
      z -> Up (+Z, ground minZ == 0.000)
    """

    def __init__(self, bank: SectMaterialBank) -> None:
        self.bank = bank
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")

    def _emit_quad(
        self,
        pts: Sequence[Tuple[float, float, float]],
        uvs: Sequence[Tuple[float, float]],
        mat_key: str,
    ) -> None:
        verts = [self.bm.verts.new(p) for p in pts]
        try:
            face = self.bm.faces.new(verts)
        except ValueError:
            return
        face.material_index = self.bank.idx(mat_key)
        face.smooth = False
        for loop, uv in zip(face.loops, uvs):
            loop[self.uv_layer].uv = uv

    def _emit_tri(
        self,
        pts: Sequence[Tuple[float, float, float]],
        uvs: Sequence[Tuple[float, float]],
        mat_key: str,
    ) -> None:
        verts = [self.bm.verts.new(p) for p in pts]
        try:
            face = self.bm.faces.new(verts)
        except ValueError:
            return
        face.material_index = self.bank.idx(mat_key)
        face.smooth = False
        for loop, uv in zip(face.loops, uvs):
            loop[self.uv_layer].uv = uv

    def add_tiled_box(
        self,
        cx: float,
        cy: float,
        z0: float,
        sx: float,
        sy: float,
        sz: float,
        mat_key: str,
        uv_scale: float = TILE_SCALE,
        rot_z: float = 0.0,
    ) -> None:
        hx, hy = sx * 0.5, sy * 0.5
        z1 = z0 + sz
        corners = [
            (-hx, -hy, z0), (+hx, -hy, z0), (+hx, +hy, z0), (-hx, +hy, z0),
            (-hx, -hy, z1), (+hx, -hy, z1), (+hx, +hy, z1), (-hx, +hy, z1),
        ]
        if abs(rot_z) > 1e-6:
            cr, sr = math.cos(rot_z), math.sin(rot_z)
            xf = [(cx + x * cr - y * sr, cy + x * sr + y * cr, z) for (x, y, z) in corners]
        else:
            xf = [(cx + x, cy + y, z) for (x, y, z) in corners]

        face_defs = [
            ((3, 2, 1, 0), sx, sy),
            ((4, 5, 6, 7), sx, sy),
            ((0, 1, 5, 4), sx, sz),
            ((2, 3, 7, 6), sx, sz),
            ((1, 2, 6, 5), sy, sz),
            ((3, 0, 4, 7), sy, sz),
        ]
        for idxs, w_len, h_len in face_defs:
            u = w_len * uv_scale
            v = h_len * uv_scale
            self._emit_quad([xf[i] for i in idxs], [(0.0, 0.0), (u, 0.0), (u, v), (0.0, v)], mat_key)

    def add_wall_band_box(
        self,
        cx: float,
        cy: float,
        z0: float,
        sx: float,
        sy: float,
        sz: float,
        wall_mat_key: str,
        cap_mat_key: str,
        *,
        v_bot: float = 0.004,
        v_top: float = 0.996,
        u_per_m: float = 0.145,
        rot_z: float = 0.0,
    ) -> None:
        """Maps X-seamless vertical wall texture cleanly bottom->top across vertical faces."""
        hx, hy = sx * 0.5, sy * 0.5
        z1 = z0 + sz
        corners = [
            (-hx, -hy, z0), (+hx, -hy, z0), (+hx, +hy, z0), (-hx, +hy, z0),
            (-hx, -hy, z1), (+hx, -hy, z1), (+hx, +hy, z1), (-hx, +hy, z1),
        ]
        cr, sr = math.cos(rot_z), math.sin(rot_z)
        xf = [(cx + x * cr - y * sr, cy + x * sr + y * cr, z) for (x, y, z) in corners]

        for idxs, w_len in (((0, 1, 5, 4), sx), ((2, 3, 7, 6), sx), ((1, 2, 6, 5), sy), ((3, 0, 4, 7), sy)):
            u = max(0.35, w_len * u_per_m)
            self._emit_quad(
                [xf[i] for i in idxs],
                [(0.0, v_bot), (u, v_bot), (u, v_top), (0.0, v_top)],
                wall_mat_key,
            )
        for idxs, u_s, v_s in (((3, 2, 1, 0), sx, sy), ((4, 5, 6, 7), sx, sy)):
            self._emit_quad(
                [xf[i] for i in idxs],
                [(0.0, 0.0), (u_s * TILE_SCALE, 0.0), (u_s * TILE_SCALE, v_s * TILE_SCALE), (0.0, v_s * TILE_SCALE)],
                cap_mat_key,
            )

    def add_trim_box(
        self,
        cx: float,
        cy: float,
        z0: float,
        sx: float,
        sy: float,
        sz: float,
        mat_key: str,
        uv_rect: Tuple[float, float, float, float],
        rot_z: float = 0.0,
    ) -> None:
        """Crop sub-atlas region at TARGET_TPM centered on uv_rect so proportions never squash."""
        hx, hy = sx * 0.5, sy * 0.5
        z1 = z0 + sz
        u0, v0, u1, v1 = uv_rect
        du, dv = u1 - u0, v1 - v0
        tsize = float(self.bank.tex_size(mat_key))
        corners = [
            (-hx, -hy, z0), (+hx, -hy, z0), (+hx, +hy, z0), (-hx, +hy, z0),
            (-hx, -hy, z1), (+hx, -hy, z1), (+hx, +hy, z1), (-hx, +hy, z1),
        ]
        cr, sr = math.cos(rot_z), math.sin(rot_z)
        xf = [(cx + x * cr - y * sr, cy + x * sr + y * cr, z) for (x, y, z) in corners]
        uc = 0.5 * (u0 + u1)
        vc = 0.5 * (v0 + v1)
        for idxs, w_len, h_len in (
            ((3, 2, 1, 0), sx, sy),
            ((4, 5, 6, 7), sx, sy),
            ((0, 1, 5, 4), sx, sz),
            ((2, 3, 7, 6), sx, sz),
            ((1, 2, 6, 5), sy, sz),
            ((3, 0, 4, 7), sy, sz),
        ):
            rw = min(du, max(0.02 * du, w_len * TARGET_TPM / tsize))
            rh = min(dv, max(0.02 * dv, h_len * TARGET_TPM / tsize))
            su0, sv0 = max(u0, uc - 0.5 * rw), max(v0, vc - 0.5 * rh)
            su1, sv1 = su0 + rw, sv0 + rh
            self._emit_quad([xf[i] for i in idxs], [(su0, sv0), (su1, sv0), (su1, sv1), (su0, sv1)], mat_key)

    def add_band_box(
        self,
        cx: float,
        cy: float,
        z0: float,
        sx: float,
        sy: float,
        sz: float,
        side_mat_key: str,
        side_uv: Tuple[float, float, float, float],
        cap_mat_key: str,
        *,
        u_per_m: float = 0.145,
        rot_z: float = 0.0,
        cap_uv: Optional[Tuple[float, float, float, float]] = None,
    ) -> None:
        """Maps an X-seamless atlas band or tiled sub-rect cleanly across vertical faces."""
        hx, hy = sx * 0.5, sy * 0.5
        z1 = z0 + sz
        u0, v0, u1, v1 = side_uv
        du = max(1e-4, u1 - u0)
        corners = [
            (-hx, -hy, z0), (+hx, -hy, z0), (+hx, +hy, z0), (-hx, +hy, z0),
            (-hx, -hy, z1), (+hx, -hy, z1), (+hx, +hy, z1), (-hx, +hy, z1),
        ]
        cr, sr = math.cos(rot_z), math.sin(rot_z)
        xf = [(cx + x * cr - y * sr, cy + x * sr + y * cr, z) for (x, y, z) in corners]

        for idxs, w_len in (((0, 1, 5, 4), sx), ((2, 3, 7, 6), sx), ((1, 2, 6, 5), sy), ((3, 0, 4, 7), sy)):
            u_span = max(0.06, w_len * u_per_m)
            if du >= 0.90:
                self._emit_quad(
                    [xf[i] for i in idxs],
                    [(0.0, v0), (max(0.20, u_span), v0), (max(0.20, u_span), v1), (0.0, v1)],
                    side_mat_key,
                )
            else:
                # Tile cleanly inside [u0, u1] so sub-rects never bleed across neighbor atlas cells
                p_bl, p_br, p_tr, p_tl = xf[idxs[0]], xf[idxs[1]], xf[idxs[2]], xf[idxs[3]]
                n_rep = max(1, int(math.ceil(u_span / du)))
                seg_u = u_span / float(n_rep)
                for k in range(n_rep):
                    t0 = k / float(n_rep)
                    t1 = (k + 1) / float(n_rep)
                    qa = (p_bl[0] + (p_br[0] - p_bl[0]) * t0, p_bl[1] + (p_br[1] - p_bl[1]) * t0, p_bl[2])
                    qb = (p_bl[0] + (p_br[0] - p_bl[0]) * t1, p_bl[1] + (p_br[1] - p_bl[1]) * t1, p_bl[2])
                    qc = (p_tl[0] + (p_tr[0] - p_tl[0]) * t1, p_tl[1] + (p_tr[1] - p_tl[1]) * t1, p_tl[2])
                    qd = (p_tl[0] + (p_tr[0] - p_tl[0]) * t0, p_tl[1] + (p_tr[1] - p_tl[1]) * t0, p_tl[2])
                    self._emit_quad(
                        [qa, qb, qc, qd],
                        [(u0, v0), (u0 + seg_u, v0), (u0 + seg_u, v1), (u0, v1)],
                        side_mat_key,
                    )
        for idxs, u_s, v_s in (((3, 2, 1, 0), sx, sy), ((4, 5, 6, 7), sx, sy)):
            if cap_uv is None:
                self._emit_quad(
                    [xf[i] for i in idxs],
                    [(0.0, 0.0), (u_s * TILE_SCALE, 0.0), (u_s * TILE_SCALE, v_s * TILE_SCALE), (0.0, v_s * TILE_SCALE)],
                    cap_mat_key,
                )
            else:
                cu0, cv0, cu1, cv1 = cap_uv
                cdu, cdv = max(1e-4, cu1 - cu0), max(1e-4, cv1 - cv0)
                cap_tsize = float(self.bank.tex_size(cap_mat_key))
                uv_per_m = TARGET_TPM / cap_tsize
                u_span_cap = max(0.02 * cdu, u_s * uv_per_m)
                v_span_cap = min(cdv, max(0.02 * cdv, v_s * uv_per_m))
                vc = 0.5 * (cv0 + cv1)
                sv0 = max(cv0, vc - 0.5 * v_span_cap)
                sv1 = sv0 + v_span_cap
                p_bl, p_br, p_tr, p_tl = xf[idxs[0]], xf[idxs[1]], xf[idxs[2]], xf[idxs[3]]
                n_rep = max(1, int(math.ceil(u_span_cap / cdu)))
                seg_u = u_span_cap / float(n_rep)
                for k in range(n_rep):
                    t0 = k / float(n_rep)
                    t1 = (k + 1) / float(n_rep)
                    qa = (p_bl[0] + (p_br[0] - p_bl[0]) * t0, p_bl[1] + (p_br[1] - p_bl[1]) * t0, p_bl[2])
                    qb = (p_bl[0] + (p_br[0] - p_bl[0]) * t1, p_bl[1] + (p_br[1] - p_bl[1]) * t1, p_bl[2])
                    qc = (p_tl[0] + (p_tr[0] - p_tl[0]) * t1, p_tl[1] + (p_tr[1] - p_tl[1]) * t1, p_tl[2])
                    qd = (p_tl[0] + (p_tr[0] - p_tl[0]) * t0, p_tl[1] + (p_tr[1] - p_tl[1]) * t0, p_tl[2])
                    self._emit_quad(
                        [qa, qb, qc, qd],
                        [(cu0, sv0), (cu0 + seg_u, sv0), (cu0 + seg_u, sv1), (cu0, sv1)],
                        cap_mat_key,
                    )

    def add_octagonal_band(
        self,
        cx: float,
        cy: float,
        z0: float,
        radius: float,
        height: float,
        side_mat_key: str,
        side_uv: Tuple[float, float, float, float],
        cap_mat_key: str,
        *,
        u_per_m: float = 0.145,
        rot_offset: float = math.pi / 8.0,
    ) -> None:
        """True 8-sided octagonal prism with band/sub-rect UVs and flat stone/wood caps."""
        n = 8
        z1 = z0 + height
        u0, v0, u1, v1 = side_uv
        du = max(1e-4, u1 - u0)
        ring_bot = [
            (cx + radius * math.cos(2.0 * math.pi * k / n + rot_offset), cy + radius * math.sin(2.0 * math.pi * k / n + rot_offset), z0)
            for k in range(n)
        ]
        ring_top = [(p[0], p[1], z1) for p in ring_bot]
        edge_len = 2.0 * radius * math.sin(math.pi / n)
        u_span = min(du, max(0.05, edge_len * u_per_m)) if du < 0.90 else max(0.15, edge_len * u_per_m)
        su0 = 0.0 if du >= 0.90 else u0
        su1 = u_span if du >= 0.90 else (u0 + u_span)

        for k in range(n):
            nk = (k + 1) % n
            self._emit_quad(
                [ring_bot[k], ring_bot[nk], ring_top[nk], ring_top[k]],
                [(su0, v0), (su1, v0), (su1, v1), (su0, v1)],
                side_mat_key,
            )
            p0, p1 = ring_top[k], ring_top[nk]
            self._emit_tri(
                [(cx, cy, z1), p0, p1],
                [(cx * TILE_SCALE, cy * TILE_SCALE), (p0[0] * TILE_SCALE, p0[1] * TILE_SCALE), (p1[0] * TILE_SCALE, p1[1] * TILE_SCALE)],
                cap_mat_key,
            )
            b0, b1 = ring_bot[k], ring_bot[nk]
            self._emit_tri(
                [(cx, cy, z0), b1, b0],
                [(cx * TILE_SCALE, cy * TILE_SCALE), (b1[0] * TILE_SCALE, b1[1] * TILE_SCALE), (b0[0] * TILE_SCALE, b0[1] * TILE_SCALE)],
                cap_mat_key,
            )

    def add_region_box(
        self,
        cx: float,
        cy: float,
        z0: float,
        sx: float,
        sy: float,
        sz: float,
        mat_key: str,
        uv_rect: Tuple[float, float, float, float],
        rot_z: float = 0.0,
    ) -> None:
        """Maps full uv_rect cleanly across each face without repeating across band boundaries."""
        hx, hy = sx * 0.5, sy * 0.5
        z1 = z0 + sz
        u0, v0, u1, v1 = uv_rect
        corners = [
            (-hx, -hy, z0), (+hx, -hy, z0), (+hx, +hy, z0), (-hx, +hy, z0),
            (-hx, -hy, z1), (+hx, -hy, z1), (+hx, +hy, z1), (-hx, +hy, z1),
        ]
        cr, sr = math.cos(rot_z), math.sin(rot_z)
        xf = [(cx + x * cr - y * sr, cy + x * sr + y * cr, z) for (x, y, z) in corners]
        for idxs in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (3, 0, 4, 7)):
            self._emit_quad([xf[i] for i in idxs], [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], mat_key)

    def add_wall_panel(
        self,
        cx: float,
        cy: float,
        z0: float,
        width: float,
        height: float,
        mat_key: str,
        uv_rect: Tuple[float, float, float, float],
        facing: str = "front",
    ) -> None:
        hw = width * 0.5
        z1 = z0 + height
        u0, v0, u1, v1 = uv_rect
        if facing == "front":
            pts = [(cx - hw, cy, z0), (cx + hw, cy, z0), (cx + hw, cy, z1), (cx - hw, cy, z1)]
        elif facing == "back":
            pts = [(cx + hw, cy, z0), (cx - hw, cy, z0), (cx - hw, cy, z1), (cx + hw, cy, z1)]
        elif facing == "right":
            pts = [(cx, cy - hw, z0), (cx, cy + hw, z0), (cx, cy + hw, z1), (cx, cy - hw, z1)]
        else:
            pts = [(cx, cy + hw, z0), (cx, cy - hw, z0), (cx, cy - hw, z1), (cx, cy + hw, z1)]
        self._emit_quad(pts, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], mat_key)

    def add_framed_lattice(
        self,
        cx: float,
        cy: float,
        z0: float,
        width: float,
        height: float,
        atlas_mat: str,
        lattice_uv: Tuple[float, float, float, float],
        beam_uv: Tuple[float, float, float, float],
        facing: str = "front",
        with_sill: bool = True,
    ) -> None:
        self.add_wall_panel(cx, cy, z0, width, height, atlas_mat, lattice_uv, facing)
        if with_sill:
            off_y = -0.06 if facing == "front" else (+0.06 if facing == "back" else 0.0)
            off_x = -0.06 if facing == "left" else (+0.06 if facing == "right" else 0.0)
            sx, sy = (width + 0.14, 0.12) if facing in ("front", "back") else (0.12, width + 0.14)
            self.add_trim_box(cx + off_x, cy + off_y, z0 - 0.07, sx, sy, 0.09, atlas_mat, beam_uv)
            self.add_trim_box(cx + off_x, cy + off_y, z0 + height, sx, sy, 0.09, atlas_mat, beam_uv)

    def add_temple_pillar(
        self,
        cx: float,
        cy: float,
        z0: float,
        height: float,
        stone_mat: str,
        atlas_mat: str,
        pillar_uv: Tuple[float, float, float, float],
        beam_uv: Tuple[float, float, float, float],
        *,
        radius: float = 0.16,
        stone_base_uv: Optional[Tuple[float, float, float, float]] = None,
    ) -> None:
        """Carved drum plinth + lacquered cylindrical/square pillar + stepped dougong cap."""
        base_h = min(0.20, height * 0.12)
        if stone_base_uv is not None:
            self.add_trim_box(cx, cy, z0, radius * 2.6, radius * 2.6, base_h, stone_mat, stone_base_uv)
        else:
            self.add_tiled_box(cx, cy, z0, radius * 2.6, radius * 2.6, base_h, stone_mat)
        self.add_trim_box(
            cx,
            cy,
            z0 + base_h,
            radius * 1.9,
            radius * 1.9,
            max(0.20, height - base_h - 0.18),
            atlas_mat,
            pillar_uv,
        )
        self.add_trim_box(cx, cy, z0 + height - 0.18, radius * 2.7, radius * 2.7, 0.12, atlas_mat, beam_uv)
        self.add_trim_box(cx, cy, z0 + height - 0.06, radius * 3.3, radius * 3.3, 0.08, atlas_mat, beam_uv)

    def add_signboard(
        self,
        cx: float,
        cy: float,
        z0: float,
        width: float,
        height: float,
        atlas_mat: str,
        beam_uv: Tuple[float, float, float, float],
        *,
        rot_z: float = 0.0,
    ) -> None:
        self.add_trim_box(cx, cy, z0, width, 0.14, height, atlas_mat, beam_uv, rot_z=rot_z)
        self.add_trim_box(
            cx,
            cy - 0.03 * math.cos(rot_z),
            z0 + 0.06,
            width - 0.18,
            0.10,
            height - 0.12,
            "walnut",
            UV_BRONZE_TRIM,
            rot_z=rot_z,
        )

    def add_card(
        self,
        cx: float,
        cy: float,
        z0: float,
        width: float,
        height: float,
        mat_key: str,
        uv_rect: Tuple[float, float, float, float],
        rot_z: float = 0.0,
        tilt_x: float = 0.0,
    ) -> None:
        hw = width * 0.5
        u0, v0, u1, v1 = uv_rect
        pts_local = [
            Vector((-hw, 0.0, 0.0)),
            Vector((+hw, 0.0, 0.0)),
            Vector((+hw, 0.0, height)),
            Vector((-hw, 0.0, height)),
        ]
        rot = Euler((tilt_x, 0.0, rot_z), "XYZ").to_matrix()
        pts = [(cx + (rot @ p).x, cy + (rot @ p).y, z0 + (rot @ p).z) for p in pts_local]
        self._emit_quad(pts, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], mat_key)

    def add_cylinder_ring(
        self,
        cx: float,
        cy: float,
        z0: float,
        radii: Sequence[Tuple[float, float]],
        segments: int,
        mat_key: str,
        uv_rect: Tuple[float, float, float, float],
        *,
        cap_bottom: bool = False,
        cap_top: bool = False,
    ) -> None:
        u0, v0, u1, v1 = uv_rect
        du, dv = u1 - u0, v1 - v0
        tsize = float(self.bank.tex_size(mat_key))
        rings: List[List[Tuple[float, float, float]]] = []
        for r, dz in radii:
            ring = []
            for i in range(segments):
                ang = 2.0 * math.pi * i / segments
                ring.append((cx + r * math.cos(ang), cy + r * math.sin(ang), z0 + dz))
            rings.append(ring)

        uc = 0.5 * (u0 + u1)
        vc = 0.5 * (v0 + v1)
        for ri in range(len(rings) - 1):
            r_cur, dz_cur = radii[ri]
            r_nxt, dz_nxt = radii[ri + 1]
            avg_r = max(0.02, 0.5 * (r_cur + r_nxt))
            arc_w = 2.0 * math.pi * avg_r / segments
            seg_h = math.hypot(r_nxt - r_cur, dz_nxt - dz_cur)
            tu_span = min(du, max(0.004 * du, arc_w * TARGET_TPM / tsize))
            tv_span = min(dv, max(0.004 * dv, seg_h * TARGET_TPM / tsize))
            tv0 = max(v0, vc - 0.5 * tv_span)
            tv1 = tv0 + tv_span
            for i in range(segments):
                ni = (i + 1) % segments
                tu0 = max(u0, uc - 0.5 * tu_span)
                tu1 = tu0 + tu_span
                self._emit_quad(
                    [rings[ri][i], rings[ri][ni], rings[ri + 1][ni], rings[ri + 1][i]],
                    [(tu0, tv0), (tu1, tv0), (tu1, tv1), (tu0, tv1)],
                    mat_key,
                )

        if cap_bottom and radii[0][0] > 1e-4:
            r0, dz0 = radii[0]
            center = (cx, cy, z0 + dz0)
            for i in range(segments):
                ni = (i + 1) % segments
                self._emit_tri(
                    [center, rings[0][ni], rings[0][i]],
                    [(uc, vc), (u0, v0), (u1, v0)],
                    mat_key,
                )
        if cap_top and radii[-1][0] > 1e-4:
            r1, dz1 = radii[-1]
            center = (cx, cy, z0 + dz1)
            for i in range(segments):
                ni = (i + 1) % segments
                self._emit_tri(
                    [center, rings[-1][i], rings[-1][ni]],
                    [(uc, vc), (u0, v0), (u1, v0)],
                    mat_key,
                )

    def add_oriented_cylinder(
        self,
        p0: Tuple[float, float, float],
        p1: Tuple[float, float, float],
        r0: float,
        r1: float,
        segments: int,
        mat_key: str,
        uv_rect: Tuple[float, float, float, float],
        *,
        cap_ends: bool = True,
    ) -> None:
        v0_vec = Vector(p0)
        v1_vec = Vector(p1)
        axis = v1_vec - v0_vec
        length = axis.length
        if length < 1e-5:
            return
        z_dir = axis.normalized()
        up_ref = Vector((0.0, 0.0, 1.0)) if abs(z_dir.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        x_dir = up_ref.cross(z_dir).normalized()
        y_dir = z_dir.cross(x_dir).normalized()

        ring0: List[Tuple[float, float, float]] = []
        ring1: List[Tuple[float, float, float]] = []
        for i in range(segments):
            ang = 2.0 * math.pi * i / segments
            ca, sa = math.cos(ang), math.sin(ang)
            off = x_dir * ca + y_dir * sa
            q0 = v0_vec + off * r0
            q1 = v1_vec + off * r1
            ring0.append((q0.x, q0.y, q0.z))
            ring1.append((q1.x, q1.y, q1.z))

        u0, v0, u1, v1 = uv_rect
        du, dv = u1 - u0, v1 - v0
        uc, vc = 0.5 * (u0 + u1), 0.5 * (v0 + v1)
        tsize = float(self.bank.tex_size(mat_key))
        avg_r = 0.5 * (r0 + r1)
        arc_w = 2.0 * math.pi * avg_r / segments
        tu_span = min(du, max(0.004 * du, arc_w * TARGET_TPM / tsize))
        tv_span = min(dv, max(0.004 * dv, length * TARGET_TPM / tsize))
        su0, sv0 = max(u0, uc - 0.5 * tu_span), max(v0, vc - 0.5 * tv_span)
        su1, sv1 = su0 + tu_span, sv0 + tv_span

        for i in range(segments):
            ni = (i + 1) % segments
            self._emit_quad(
                [ring0[i], ring0[ni], ring1[ni], ring1[i]],
                [(su0, sv0), (su1, sv0), (su1, sv1), (su0, sv1)],
                mat_key,
            )
        if cap_ends:
            for i in range(segments):
                ni = (i + 1) % segments
                self._emit_tri([p0, ring0[ni], ring0[i]], [(uc, vc), (su0, sv0), (su1, sv0)], mat_key)
                self._emit_tri([p1, ring1[i], ring1[ni]], [(uc, vc), (su0, sv0), (su1, sv0)], mat_key)

    def add_stairs(
        self,
        cx: float,
        y_front: float,
        y_back: float,
        z0: float,
        z1: float,
        width: float,
        steps: int,
        step_mat: str,
        cheek_mat: str,
        *,
        cheek_uv: Optional[Tuple[float, float, float, float]] = None,
        cheek_w: float = 0.28,
    ) -> None:
        """Walkable solid stone steps climbing from y_front (z0) to y_back (z1) with side cheek walls."""
        dy = (y_back - y_front) / steps
        dz = (z1 - z0) / steps
        inner_w = max(0.8, width - 2.0 * cheek_w)
        for k in range(steps):
            sy0 = y_front + k * dy
            sy1 = y_back
            top_z = z0 + (k + 1) * dz
            step_len = sy1 - sy0
            self.add_tiled_box(cx, sy0 + 0.5 * step_len, z0 + k * dz, inner_w, step_len, dz, step_mat)
            # Stepped stone balustrade cheeks flanking left/right
            for side in (-1.0, 1.0):
                ch_x = cx + side * (0.5 * inner_w + 0.5 * cheek_w)
                ch_y = sy0 + 0.5 * dy
                ch_h = (k + 1) * dz + 0.24
                if cheek_uv is not None:
                    self.add_trim_box(ch_x, ch_y, z0, cheek_w, dy + 0.02, ch_h, cheek_mat, cheek_uv)
                else:
                    self.add_tiled_box(ch_x, ch_y, z0, cheek_w, dy + 0.02, ch_h, cheek_mat)

    def add_pitched_roof(
        self,
        cx: float,
        cy: float,
        z_eave: float,
        span_x: float,
        span_y: float,
        rise: float,
        *,
        roof_mat: str,
        fascia_mat: str,
        fascia_uv: Tuple[float, float, float, float],
        overhang: float = 0.78,
        overhang_x: Optional[float] = None,
        overhang_y: Optional[float] = None,
        eave_flare: float = 0.36,
        hip_pinch: float = 0.24,
        rot_z: float = 0.0,
        rafters: bool = True,
        hip_roof: bool = True,
        gable_finials: bool = True,
        finial_kind: str = "chiwen",
        gourd_center_finial: bool = False,
    ) -> None:
        """
        Concave Song-Ming roof with shared corner vertices, continuous barrel-tile UVs,
        flush curved fascia & soffit, rafters, and sculpted chiwen / gourd finials.
        """
        ox = overhang_x if overhang_x is not None else overhang
        oy = overhang_y if overhang_y is not None else overhang
        rx = span_x * 0.5 + ox
        ry = span_y * 0.5 + oy
        ridge_x = rx if not hip_roof else max(min(0.15, span_x * 0.25), span_x * (0.5 - hip_pinch * 0.35))
        cr, sr = math.cos(rot_z), math.sin(rot_z)

        def tr(x: float, y: float, z: float) -> Tuple[float, float, float]:
            return (cx + x * cr - y * sr, cy + x * sr + y * cr, z)

        t_vals = (0.0, 0.25, 0.50, 0.75, 1.0)
        c_vals = (-1.0, -0.5, 0.0, 0.5, 1.0)
        y_mags = [ry * (1.0 - t) for t in t_vals]
        x_edges = [rx if not hip_roof else (rx * (1.0 - t) + ridge_x * t) for t in t_vals]
        z_bases = [z_eave + rise * (t ** 1.38) for t in t_vals]
        flare_ts = [eave_flare * ((1.0 - t) ** 1.65) for t in t_vals]

        slope_dist = [0.0]
        hip_dist = [0.0]
        for i in range(1, len(t_vals)):
            dy = y_mags[i - 1] - y_mags[i]
            dz_c = z_bases[i] - z_bases[i - 1]
            slope_dist.append(slope_dist[-1] + math.hypot(dy, dz_c))
            dx_h = x_edges[i - 1] - x_edges[i]
            dz_h = (z_bases[i] + flare_ts[i]) - (z_bases[i - 1] + flare_ts[i - 1])
            hip_dist.append(hip_dist[-1] + math.sqrt(dx_h * dx_h + dy * dy + dz_h * dz_h))

        def grid_pt(sign_y: float, j: int, i: int) -> Tuple[float, float, float]:
            c = c_vals[j]
            x = c * x_edges[i]
            y = sign_y * y_mags[i]
            z = z_bases[i] + flare_ts[i] * (abs(c) ** 1.65)
            return (x, y, z)

        for sign_y in (-1.0, +1.0):
            for i in range(4):
                v0 = slope_dist[i] * ROOF_UV
                v1 = slope_dist[i + 1] * ROOF_UV
                for j in range(4):
                    p00 = grid_pt(sign_y, j, i)
                    p10 = grid_pt(sign_y, j + 1, i)
                    p11 = grid_pt(sign_y, j + 1, i + 1)
                    p01 = grid_pt(sign_y, j, i + 1)
                    u00 = (p00[0] + rx) * ROOF_UV
                    u10 = (p10[0] + rx) * ROOF_UV
                    u11 = (p11[0] + rx) * ROOF_UV
                    u01 = (p01[0] + rx) * ROOF_UV
                    if sign_y < 0.0:
                        quad = [p00, p10, p11, p01]
                        uvs = [(u00, v0), (u10, v0), (u11, v1), (u01, v1)]
                    else:
                        quad = [p10, p00, p01, p11]
                        uvs = [(u10, v0), (u00, v0), (u01, v1), (u11, v1)]
                    self._emit_quad([tr(*p) for p in quad], uvs, roof_mat)

        if hip_roof:
            for side, j_col in ((-1.0, 0), (+1.0, 4)):
                for i in range(4):
                    v0 = hip_dist[i] * ROOF_UV
                    v1 = hip_dist[i + 1] * ROOF_UV
                    pf0 = grid_pt(-1.0, j_col, i)
                    pb0 = grid_pt(+1.0, j_col, i)
                    pf1 = grid_pt(-1.0, j_col, i + 1)
                    pb1 = grid_pt(+1.0, j_col, i + 1)
                    uf0 = (pf0[1] + ry) * ROOF_UV
                    ub0 = (pb0[1] + ry) * ROOF_UV
                    uf1 = (pf1[1] + ry) * ROOF_UV
                    ub1 = (pb1[1] + ry) * ROOF_UV
                    if i < 3:
                        pts_q = [pf0, pb0, pb1, pf1] if side > 0 else [pb0, pf0, pf1, pb1]
                        uvs_q = (
                            [(uf0, v0), (ub0, v0), (ub1, v1), (uf1, v1)]
                            if side > 0
                            else [(ub0, v0), (uf0, v0), (uf1, v1), (ub1, v1)]
                        )
                        self._emit_quad([tr(*p) for p in pts_q], uvs_q, roof_mat)
                    else:
                        pts_t = [pf0, pb0, pf1] if side > 0 else [pb0, pf0, pf1]
                        uvs_t = (
                            [(uf0, v0), (ub0, v0), (0.5 * (uf0 + ub0), v1)]
                            if side > 0
                            else [(ub0, v0), (uf0, v0), (0.5 * (uf0 + ub0), v1)]
                        )
                        self._emit_tri([tr(*p) for p in pts_t], uvs_t, roof_mat)
        else:
            for side, j_col in ((-1.0, 0), (+1.0, 4)):
                for i in range(4):
                    pf0 = grid_pt(-1.0, j_col, i)
                    pb0 = grid_pt(+1.0, j_col, i)
                    pf1 = grid_pt(-1.0, j_col, i + 1)
                    pb1 = grid_pt(+1.0, j_col, i + 1)
                    w_bot = math.hypot(pb0[0] - pf0[0], pb0[1] - pf0[1]) * ROOF_UV
                    w_top = math.hypot(pb1[0] - pf1[0], pb1[1] - pf1[1]) * ROOF_UV
                    h_seg = max(0.02, abs(pf1[2] - pf0[2])) * ROOF_UV
                    if i < 3:
                        pts_g = [pf0, pb0, pb1, pf1] if side > 0 else [pb0, pf0, pf1, pb1]
                        self._emit_quad(
                            [tr(*p) for p in pts_g],
                            [(0.0, 0.0), (w_bot, 0.0), (w_bot - 0.5 * (w_bot - w_top), h_seg), (0.5 * (w_bot - w_top), h_seg)],
                            roof_mat,
                        )
                    else:
                        pts_gt = [pf0, pb0, pf1] if side > 0 else [pb0, pf0, pf1]
                        self._emit_tri([tr(*p) for p in pts_gt], [(0.0, 0.0), (w_bot, 0.0), (0.5 * w_bot, h_seg)], roof_mat)

        z_top = z_bases[-1]
        ridge_len = ridge_x * 2.0 + (0.28 if hip_roof else 0.0)
        self.add_tiled_box(cx, cy, z_top - 0.03, ridge_len, 0.24, 0.24, roof_mat, uv_scale=ROOF_UV, rot_z=rot_z)
        if gable_finials:
            for end_s in (-1.0, 1.0):
                ex = cx + (end_s * (ridge_x + 0.06)) * cr
                ey = cy + (end_s * (ridge_x + 0.06)) * sr
                if finial_kind == "chiwen":
                    self.add_trim_box(ex, ey, z_top + 0.16, 0.28, 0.22, 0.30, "walnut", UV_BRONZE_TRIM, rot_z=rot_z)
                    self.add_trim_box(
                        ex + end_s * 0.08 * cr,
                        ey + end_s * 0.08 * sr,
                        z_top + 0.44,
                        0.18,
                        0.16,
                        0.20,
                        "alchemy",
                        UV_ALCH_GOLD,
                        rot_z=rot_z,
                    )
                else:
                    self.add_trim_box(ex, ey, z_top + 0.16, 0.24, 0.22, 0.28, "walnut", UV_BRONZE_TRIM, rot_z=rot_z)
        if gourd_center_finial:
            self.add_cylinder_ring(
                cx,
                cy,
                z_top + 0.18,
                [(0.22, 0.0), (0.16, 0.10), (0.20, 0.22), (0.09, 0.34), (0.15, 0.46), (0.04, 0.62), (0.01, 0.72)],
                8,
                "alchemy",
                UV_ALCH_GOLD,
            )

        su0, sv0, su1, sv1 = fascia_uv
        suc, svc = 0.5 * (su0 + su1), 0.5 * (sv0 + sv1)
        sdu, sdv = min(0.08, 0.40 * (su1 - su0)), min(0.04, 0.40 * (sv1 - sv0))
        fascia_quad_uv = [(suc - sdu, svc - sdv), (suc + sdu, svc - sdv), (suc + sdu, svc + sdv), (suc - sdu, svc + sdv)]
        drop = 0.12
        eave_ring: List[Tuple[float, float, float]] = []
        for j in range(5):
            eave_ring.append(grid_pt(-1.0, j, 0))
        for j in range(4, -1, -1):
            eave_ring.append(grid_pt(+1.0, j, 0))
        n_ring = len(eave_ring)
        for k in range(n_ring):
            if not hip_roof and ox <= 0.01 and k in (4, 9):
                continue
            pa = eave_ring[k]
            pb = eave_ring[(k + 1) % n_ring]
            self._emit_quad(
                [tr(pa[0], pa[1], pa[2] - drop), tr(pb[0], pb[1], pb[2] - drop), tr(*pb), tr(*pa)],
                fascia_quad_uv,
                fascia_mat,
            )
            self._emit_tri(
                [tr(pb[0], pb[1], pb[2] - drop), tr(pa[0], pa[1], pa[2] - drop), tr(0.0, 0.0, z_eave - 0.02)],
                fascia_quad_uv[:3],
                fascia_mat,
            )

        if rafters and span_x >= 3.0:
            n_raf = max(3, int(round((span_x + ox) / 0.95)))
            for i in range(n_raf + 1):
                rx_pos = -0.5 * (span_x + ox * 1.08) + i * (span_x + ox * 1.08) / n_raf
                for sy in (-ry + 0.28, +ry - 0.28):
                    self.add_trim_box(
                        cx + rx_pos * cr - sy * sr,
                        cy + rx_pos * sr + sy * cr,
                        z_eave - 0.16,
                        0.12,
                        0.40,
                        0.12,
                        fascia_mat,
                        fascia_uv,
                        rot_z=rot_z,
                    )

    def add_octagonal_roof(
        self,
        cx: float,
        cy: float,
        z_eave: float,
        radius: float,
        rise: float,
        *,
        roof_mat: str,
        fascia_mat: str,
        fascia_uv: Tuple[float, float, float, float],
        with_finial: bool = False,
    ) -> None:
        n = 8
        t_vals = (0.0, 0.34, 0.68, 1.0)
        r_tip = radius * 0.10
        r_vals = [radius * (1.0 - t) + r_tip * t for t in t_vals]
        z_vals = [z_eave + rise * (t ** 1.36) + 0.24 * ((1.0 - t) ** 1.6) for t in t_vals]
        slope_dist = [0.0]
        for i in range(1, len(t_vals)):
            slope_dist.append(slope_dist[-1] + math.hypot(r_vals[i - 1] - r_vals[i], z_vals[i] - z_vals[i - 1]))

        su0, sv0, su1, sv1 = fascia_uv
        suc, svc = 0.5 * (su0 + su1), 0.5 * (sv0 + sv1)
        sdu, sdv = min(0.08, 0.40 * (su1 - su0)), min(0.04, 0.40 * (sv1 - sv0))
        half_edge_eave = radius * math.sin(math.pi / n)
        u_mid = half_edge_eave * ROOF_UV

        for k in range(n):
            a0 = 2.0 * math.pi * (k - 0.5) / n
            a1 = 2.0 * math.pi * (k + 0.5) / n
            c0, s0 = math.cos(a0), math.sin(a0)
            c1, s1 = math.cos(a1), math.sin(a1)
            for i in range(3):
                r0, z0_i, v0 = r_vals[i], z_vals[i], slope_dist[i] * ROOF_UV
                r1, z1_i, v1 = r_vals[i + 1], z_vals[i + 1], slope_dist[i + 1] * ROOF_UV
                p0 = (cx + r0 * c0, cy + r0 * s0, z0_i)
                p1 = (cx + r0 * c1, cy + r0 * s1, z0_i)
                pm1 = (cx + r1 * c1, cy + r1 * s1, z1_i)
                pm0 = (cx + r1 * c0, cy + r1 * s0, z1_i)
                hw0 = r0 * math.sin(math.pi / n) * ROOF_UV
                hw1 = r1 * math.sin(math.pi / n) * ROOF_UV
                self._emit_quad(
                    [p0, p1, pm1, pm0],
                    [(u_mid - hw0, v0), (u_mid + hw0, v0), (u_mid + hw1, v1), (u_mid - hw1, v1)],
                    roof_mat,
                )
            p_e0 = (cx + radius * c0, cy + radius * s0, z_vals[0])
            p_e1 = (cx + radius * c1, cy + radius * s1, z_vals[0])
            mx, my = cx + (radius * 0.96) * c0, cy + (radius * 0.96) * s0
            self.add_trim_box(mx, my, z_vals[0] - 0.04, 0.14, 0.14, 0.16, "walnut", UV_BRONZE_TRIM, rot_z=a0)
            self._emit_quad(
                [(p_e0[0], p_e0[1], p_e0[2] - 0.10), (p_e1[0], p_e1[1], p_e1[2] - 0.10), p_e1, p_e0],
                [(suc - sdu, svc - sdv), (suc + sdu, svc - sdv), (suc + sdu, svc + sdv), (suc - sdu, svc + sdv)],
                fascia_mat,
            )
            self._emit_tri(
                [(p_e1[0], p_e1[1], p_e1[2] - 0.10), (p_e0[0], p_e0[1], p_e0[2] - 0.10), (cx, cy, z_eave)],
                [(suc - sdu, svc - sdv), (suc + sdu, svc - sdv), (suc, svc + sdv)],
                fascia_mat,
            )
        if with_finial:
            z_peak = z_vals[-1]
            self.add_cylinder_ring(
                cx,
                cy,
                z_peak - 0.05,
                [(0.24, 0.0), (0.16, 0.12), (0.20, 0.26), (0.09, 0.40), (0.15, 0.54), (0.04, 0.72), (0.01, 0.84)],
                8,
                "alchemy",
                UV_ALCH_GOLD,
            )

    def finalize_object(self, name: str) -> bpy.types.Object:
        used = sorted({f.material_index for f in self.bm.faces})
        remap = {old: new for new, old in enumerate(used)}
        for f in self.bm.faces:
            f.material_index = remap[f.material_index]
        mesh = bpy.data.meshes.new(name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for mat in [self.bank.mats[i] for i in used]:
            mesh.materials.append(mat)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        return obj


def _assert_no_unexpected_buffer_views(obj: Any, path: str = "") -> None:
    if isinstance(obj, dict):
        for k, v in obj.items():
            cur = f"{path}.{k}" if path else k
            if k == "bufferView":
                if not re.fullmatch(
                    r"accessors\[\d+\](?:\.sparse\.(?:indices|values))?\.bufferView",
                    cur,
                ):
                    raise ValueError(f"Unexpected non-image bufferView reference at {cur}")
            else:
                _assert_no_unexpected_buffer_views(v, cur)
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            _assert_no_unexpected_buffer_views(item, f"{path}[{idx}]")


def externalize_glb_textures(glb_path: Path, tex_dir: Path) -> None:
    """Strip embedded image bytes from a GLB, point images[*].uri to ../textures/<name>.png, and compact BIN."""
    raw = glb_path.read_bytes()
    if len(raw) < 20:
        raise ValueError(f"Invalid GLB (too small): {glb_path}")
    magic, version, total_len = struct.unpack_from("<III", raw, 0)
    if magic != 0x46546C67 or version != 2 or total_len != len(raw):
        raise ValueError(f"Invalid GLB header in {glb_path}")

    json_len, json_type = struct.unpack_from("<II", raw, 12)
    if json_type != 0x4E4F534A or 20 + json_len > total_len:
        raise ValueError(f"Invalid JSON chunk in {glb_path}")
    gltf: Dict[str, Any] = json.loads(raw[20 : 20 + json_len].decode("utf-8"))

    old_bin = b""
    bin_off = 20 + json_len
    if bin_off < total_len:
        bin_len, bin_type = struct.unpack_from("<II", raw, bin_off)
        if bin_type != 0x004E4942 or bin_off + 8 + bin_len != total_len:
            raise ValueError(f"Invalid BIN chunk in {glb_path}")
        old_bin = raw[bin_off + 8 : bin_off + 8 + bin_len]

    for img in gltf.get("images", []):
        raw_name = str(img.get("name", "")).strip()
        if not raw_name and isinstance(img.get("uri"), str):
            raw_name = Path(img["uri"]).name
        base_name = re.sub(r"\.\d{3}$", "", raw_name)
        fname = base_name if base_name.endswith(".png") else f"{base_name}.png"
        if not base_name or not (tex_dir / fname).exists():
            raise FileNotFoundError(
                f"External texture missing for {glb_path.name}: raw_name={raw_name!r}, expected={tex_dir / fname}"
            )
        img.pop("bufferView", None)
        img.pop("mimeType", None)
        img["uri"] = f"../textures/{fname}"

    _assert_no_unexpected_buffer_views(gltf)

    used_bv_indices = set()
    for acc in gltf.get("accessors", []):
        if "bufferView" in acc:
            used_bv_indices.add(int(acc["bufferView"]))
        sparse = acc.get("sparse")
        if isinstance(sparse, dict):
            sp_idx = sparse.get("indices")
            if isinstance(sp_idx, dict) and "bufferView" in sp_idx:
                used_bv_indices.add(int(sp_idx["bufferView"]))
            sp_val = sparse.get("values")
            if isinstance(sp_val, dict) and "bufferView" in sp_val:
                used_bv_indices.add(int(sp_val["bufferView"]))

    old_bvs = gltf.get("bufferViews", [])
    retained_old = sorted(used_bv_indices)
    bv_remap = {old_idx: new_idx for new_idx, old_idx in enumerate(retained_old)}

    new_bvs: List[Dict[str, Any]] = []
    new_bin = bytearray()
    for old_idx in retained_old:
        bv = dict(old_bvs[old_idx])
        old_off = int(bv.get("byteOffset", 0))
        byte_len = int(bv["byteLength"])
        while len(new_bin) % 4 != 0:
            new_bin.append(0)
        new_off = len(new_bin)
        new_bin.extend(old_bin[old_off : old_off + byte_len])
        bv["buffer"] = 0
        bv["byteOffset"] = new_off
        new_bvs.append(bv)

    for acc in gltf.get("accessors", []):
        if "bufferView" in acc:
            acc["bufferView"] = bv_remap[int(acc["bufferView"])]
        sparse = acc.get("sparse")
        if isinstance(sparse, dict):
            sp_idx = sparse.get("indices")
            if isinstance(sp_idx, dict) and "bufferView" in sp_idx:
                sp_idx["bufferView"] = bv_remap[int(sp_idx["bufferView"])]
            sp_val = sparse.get("values")
            if isinstance(sp_val, dict) and "bufferView" in sp_val:
                sp_val["bufferView"] = bv_remap[int(sp_val["bufferView"])]

    while len(new_bin) % 4 != 0:
        new_bin.append(0)

    if len(new_bvs) > 0:
        if len(new_bin) == 0:
            new_bin.extend(b"\x00\x00\x00\x00")
        gltf["bufferViews"] = new_bvs
        gltf["buffers"] = [{"byteLength": len(new_bin)}]
    else:
        gltf.pop("bufferViews", None)
        gltf.pop("buffers", None)

    json_bytes = bytearray(json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
    while len(json_bytes) % 4 != 0:
        json_bytes.extend(b" ")

    chunks = bytearray()
    chunks.extend(struct.pack("<II", len(json_bytes), 0x4E4F534A))
    chunks.extend(json_bytes)
    if len(new_bin) > 0:
        chunks.extend(struct.pack("<II", len(new_bin), 0x004E4942))
        chunks.extend(new_bin)

    header = struct.pack("<III", 0x46546C67, 2, 12 + len(chunks))
    tmp_path = glb_path.with_name(f"{glb_path.name}.tmp")
    tmp_path.write_bytes(header + chunks)
    tmp_path.replace(glb_path)


def export_obj_to_glb(obj: bpy.types.Object, out_path: Path) -> Dict[str, Any]:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )
    externalize_glb_textures(out_path, TEX_DIR)

    mesh = obj.data
    bm_tmp = bmesh.new()
    bm_tmp.from_mesh(mesh)
    bmesh.ops.triangulate(bm_tmp, faces=bm_tmp.faces)
    tris = len(bm_tmp.faces)
    xs = [v.co.x for v in bm_tmp.verts]
    ys = [v.co.y for v in bm_tmp.verts]
    zs = [v.co.z for v in bm_tmp.verts]
    bm_tmp.free()

    dims_m = [
        round(max(xs) - min(xs), 3) if xs else 0.0,
        round(max(zs) - min(zs), 3) if zs else 0.0,
        round(max(ys) - min(ys), 3) if ys else 0.0,
    ]
    min_y = round(min(zs), 3) if zs else 0.0
    file_kb = round(out_path.stat().st_size / 1024.0, 2)
    return {"tris": tris, "dims_m": dims_m, "minY": min_y, "file_kb": file_kb}


# ==============================================================================
# SHAOLIN GLB ARCHITECTURAL KIT (15 GLBs: tl_*)
# ==============================================================================
def build_tl_dai_hung_bao_dien(bank: SectMaterialBank) -> bpy.types.Object:
    """~14.0 x 10.0 x 8.4m Grand 2-tier Shaolin Main Hall on stone plinth."""
    b = SectMeshBuilder(bank)
    # Granite stone terrace plinth (14.0 x 8.4m shifted +0.6m north, front stairs to Y=-4.95)
    b.add_band_box(0.0, 0.55, 0.0, 14.0, 8.4, 0.88, "tl_atlas", TL_UV_GRANITE_PLINTH, "tl_stone")
    b.add_stairs(0.0, -4.90, -3.65, 0.0, 0.88, 4.4, 5, "tl_stone", "tl_atlas", cheek_uv=TL_UV_GRANITE_ASHLAR)

    # Lower hall core (11.2 x 6.0m) with ochre plaster, crimson doors & windows
    b.add_wall_band_box(0.0, 0.70, 0.88, 11.2, 6.0, 2.95, "tl_wall", "tl_stone", v_bot=0.18, v_top=0.98)
    b.add_framed_lattice(0.0, -2.32, 0.88, 3.2, 2.35, "tl_atlas", TL_UV_LATTICE_2BAYS, TL_UV_CRIMSON_BEAM, "front", with_sill=False)
    for wx in (-3.6, -2.4, +2.4, +3.6):
        b.add_framed_lattice(wx, -2.32, 1.38, 1.05, 1.40, "tl_atlas", TL_UV_LATTICE_1BAY, TL_UV_CRIMSON_BEAM, "front")
    for sy in (-0.6, +1.6):
        b.add_framed_lattice(-5.62, sy, 1.38, 1.15, 1.30, "tl_atlas", TL_UV_LATTICE_1BAY, TL_UV_CRIMSON_BEAM, "left")
        b.add_framed_lattice(+5.62, sy, 1.38, 1.15, 1.30, "tl_atlas", TL_UV_LATTICE_1BAY, TL_UV_CRIMSON_BEAM, "right")

    # Open front colonnade veranda (6 heavy lacquered crimson columns) + side/back perimeter pillars
    for px in (-6.2, -3.8, -1.6, +1.6, +3.8, +6.2):
        b.add_temple_pillar(px, -3.35, 0.88, 2.82, "tl_stone", "tl_atlas", TL_UV_CRIMSON_PILLAR, TL_UV_CRIMSON_BEAM, radius=0.17)
    for px in (-6.2, +6.2):
        for py in (-1.2, +1.2, +3.6):
            b.add_temple_pillar(px, py, 0.88, 2.82, "tl_stone", "tl_atlas", TL_UV_CRIMSON_PILLAR, TL_UV_CRIMSON_BEAM, radius=0.16)
    b.add_trim_box(0.0, -3.35, 3.38, 12.6, 0.28, 0.26, "tl_atlas", TL_UV_CRIMSON_BEAM)
    # Ornate Band 2 crimson-turquoise dougong bracket frieze under lower eave
    b.add_band_box(0.0, 0.20, 3.60, 12.6, 7.1, 0.42, "tl_atlas", TL_UV_DOUGONG_FRIEZE, "tl_stone")
    b.add_pitched_roof(
        0.0,
        0.20,
        3.98,
        12.8,
        7.3,
        1.22,
        roof_mat="tl_roof",
        fascia_mat="tl_atlas",
        fascia_uv=TL_UV_CRIMSON_BEAM,
        overhang=0.82,
        eave_flare=0.38,
        gable_finials=False,
    )

    # Upper clerestory tier + grand sweeping 2nd roof
    b.add_band_box(0.0, 0.65, 5.10, 9.0, 4.3, 0.26, "tl_atlas", TL_UV_CRIMSON_BEAM, "tl_stone")
    b.add_wall_band_box(0.0, 0.65, 5.36, 8.8, 4.1, 1.24, "tl_wall", "tl_stone", v_bot=0.18, v_top=0.98)
    for wx in (-2.6, 0.0, +2.6):
        b.add_framed_lattice(wx, -1.42, 5.56, 1.32, 0.88, "tl_atlas", TL_UV_LATTICE_1BAY, TL_UV_CRIMSON_BEAM, "front")
    b.add_band_box(0.0, 0.65, 6.42, 9.1, 4.4, 0.40, "tl_atlas", TL_UV_DOUGONG_FRIEZE, "tl_stone")
    b.add_pitched_roof(
        0.0,
        0.65,
        6.78,
        9.2,
        4.6,
        1.90,
        roof_mat="tl_roof",
        fascia_mat="tl_atlas",
        fascia_uv=TL_UV_CRIMSON_BEAM,
        overhang=0.84,
        eave_flare=0.46,
        finial_kind="chiwen",
        gourd_center_finial=True,
    )

    b.add_signboard(0.0, -3.50, 2.86, 2.10, 0.60, "tl_atlas", TL_UV_CRIMSON_BEAM)
    b.add_card(-2.15, -3.52, 2.28, 0.72, 0.80, "props_glow", UV_PROP_LANTERN)
    b.add_card(+2.15, -3.52, 2.28, 0.72, 0.80, "props_glow", UV_PROP_LANTERN)
    return b.finalize_object("tl_dai_hung_bao_dien")


def build_tl_tang_kinh_cac(bank: SectMaterialBank) -> bpy.types.Object:
    """~9.0 x 9.0 x 11.4m Iconic 3-story Shaolin Scripture Pagoda Tower."""
    b = SectMeshBuilder(bank)
    # Granite square terrace + front stairs
    b.add_band_box(0.0, 0.25, 0.0, 8.8, 8.0, 0.72, "tl_atlas", TL_UV_GRANITE_PLINTH, "tl_stone")
    b.add_stairs(0.0, -4.45, -3.55, 0.0, 0.72, 3.0, 4, "tl_stone", "tl_atlas", cheek_uv=TL_UV_GRANITE_ASHLAR)

    # Story 1 (Z = 0.72..3.42)
    b.add_wall_band_box(0.0, 0.25, 0.72, 7.0, 6.8, 2.65, "tl_wall", "tl_stone", v_bot=0.18, v_top=0.98)
    for px in (-3.65, -1.35, +1.35, +3.65):
        b.add_temple_pillar(px, -3.28, 0.72, 2.55, "tl_stone", "tl_atlas", TL_UV_CRIMSON_PILLAR, TL_UV_CRIMSON_BEAM, radius=0.15)
        b.add_temple_pillar(px, +3.78, 0.72, 2.55, "tl_stone", "tl_atlas", TL_UV_CRIMSON_PILLAR, TL_UV_CRIMSON_BEAM, radius=0.15)
    b.add_framed_lattice(0.0, -3.17, 0.72, 2.2, 2.15, "tl_atlas", TL_UV_LATTICE_2BAYS, TL_UV_CRIMSON_BEAM, "front", with_sill=False)
    for wx in (-2.4, +2.4):
        b.add_framed_lattice(wx, -3.17, 1.25, 0.95, 1.25, "tl_atlas", TL_UV_LATTICE_1BAY, TL_UV_CRIMSON_BEAM, "front")
    for sy in (-1.2, +1.5):
        b.add_framed_lattice(-3.52, sy, 1.25, 1.05, 1.25, "tl_atlas", TL_UV_LATTICE_1BAY, TL_UV_CRIMSON_BEAM, "left")
        b.add_framed_lattice(+3.52, sy, 1.25, 1.05, 1.25, "tl_atlas", TL_UV_LATTICE_1BAY, TL_UV_CRIMSON_BEAM, "right")
    b.add_band_box(0.0, 0.25, 3.16, 7.6, 7.3, 0.36, "tl_atlas", TL_UV_DOUGONG_FRIEZE, "tl_stone")
    # Story 1 roof (ridge kept cleanly inside Story 2 walls below Z=4.35)
    b.add_pitched_roof(
        0.0,
        0.25,
        3.48,
        7.8,
        7.4,
        0.84,
        roof_mat="tl_roof",
        fascia_mat="tl_atlas",
        fascia_uv=TL_UV_CRIMSON_BEAM,
        overhang=0.72,
        eave_flare=0.36,
        hip_pinch=0.80,
        gable_finials=False,
    )

    # Story 2 with wrap-around balcony gallery (Z = 4.35..6.80)
    b.add_trim_box(0.0, 0.25, 4.35, 6.6, 6.4, 0.22, "tl_atlas", TL_UV_CRIMSON_BEAM)
    # Articulated crimson balcony rails & corner/mid posts
    for side in (-1.0, 1.0):
        b.add_trim_box(0.0, 0.25 + side * 3.10, 4.57, 6.4, 0.12, 0.28, "tl_atlas", TL_UV_CRIMSON_BEAM)
        b.add_trim_box(0.0, 0.25 + side * 3.10, 5.14, 6.4, 0.14, 0.10, "tl_atlas", TL_UV_CRIMSON_BEAM)
        b.add_trim_box(side * 3.20, 0.25, 4.57, 0.12, 6.2, 0.28, "tl_atlas", TL_UV_CRIMSON_BEAM)
        b.add_trim_box(side * 3.20, 0.25, 5.14, 0.14, 6.2, 0.10, "tl_atlas", TL_UV_CRIMSON_BEAM)
        for p_pos in (-3.18, -1.60, 0.0, +1.60, +3.18):
            b.add_trim_box(p_pos, 0.25 + side * 3.10, 4.57, 0.16, 0.16, 0.72, "tl_atlas", TL_UV_CRIMSON_PILLAR)
        for p_pos in (-1.55, 0.0, +1.55):
            b.add_trim_box(side * 3.20, 0.25 + p_pos, 4.57, 0.16, 0.16, 0.72, "tl_atlas", TL_UV_CRIMSON_PILLAR)
    b.add_wall_band_box(0.0, 0.25, 4.57, 5.4, 5.2, 2.05, "tl_wall", "tl_stone", v_bot=0.18, v_top=0.98)
    for wx in (-1.5, 0.0, +1.5):
        b.add_framed_lattice(wx, -2.37, 4.92, 0.96, 1.22, "tl_atlas", TL_UV_LATTICE_1BAY, TL_UV_CRIMSON_BEAM, "front")
        b.add_framed_lattice(wx, +2.87, 4.92, 0.96, 1.22, "tl_atlas", TL_UV_LATTICE_1BAY, TL_UV_CRIMSON_BEAM, "back")
    b.add_band_box(0.0, 0.25, 6.45, 5.9, 5.7, 0.34, "tl_atlas", TL_UV_DOUGONG_FRIEZE, "tl_stone")
    b.add_pitched_roof(
        0.0,
        0.25,
        6.75,
        6.1,
        5.9,
        1.10,
        roof_mat="tl_roof",
        fascia_mat="tl_atlas",
        fascia_uv=TL_UV_CRIMSON_BEAM,
        overhang=0.66,
        eave_flare=0.36,
        hip_pinch=0.80,
        gable_finials=False,
    )

    # Story 3 octagonal pagoda pavilion cleanly inside 2.95m octagonal roof overhang
    b.add_octagonal_band(0.0, 0.25, 7.72, 2.45, 0.24, "tl_atlas", TL_UV_CRIMSON_BEAM, "tl_stone")
    b.add_octagonal_band(0.0, 0.25, 7.96, 2.02, 1.48, "tl_wall", (0.0, 0.22, 1.0, 0.96), "tl_stone")
    for k in range(8):
        ang = 2.0 * math.pi * k / 8.0 + math.pi / 8.0
        b.add_temple_pillar(
            2.12 * math.cos(ang),
            0.25 + 2.12 * math.sin(ang),
            7.96,
            1.48,
            "tl_stone",
            "tl_atlas",
            TL_UV_CRIMSON_PILLAR,
            TL_UV_CRIMSON_BEAM,
            radius=0.11,
        )
    r_flat_3 = 2.02 * math.cos(math.pi / 8.0)
    b.add_framed_lattice(0.0, 0.25 - r_flat_3 - 0.02, 8.15, 1.25, 1.02, "tl_atlas", TL_UV_LATTICE_2BAYS, TL_UV_CRIMSON_BEAM, "front")
    b.add_framed_lattice(0.0, 0.25 + r_flat_3 + 0.02, 8.15, 1.25, 1.02, "tl_atlas", TL_UV_LATTICE_2BAYS, TL_UV_CRIMSON_BEAM, "back")
    b.add_octagonal_roof(
        0.0,
        0.25,
        9.42,
        2.95,
        1.58,
        roof_mat="tl_roof",
        fascia_mat="tl_atlas",
        fascia_uv=TL_UV_CRIMSON_BEAM,
        with_finial=True,
    )
    b.add_signboard(0.0, -3.38, 2.75, 1.75, 0.50, "tl_atlas", TL_UV_CRIMSON_BEAM)
    return b.finalize_object("tl_tang_kinh_cac")


def build_tl_duong_vien_hall(bank: SectMaterialBank) -> bpy.types.Object:
    """~9.0 x 6.5 x 5.8m Shaolin Monastery Hall (Dat Ma / La Han / Gioi Luat)."""
    b = SectMeshBuilder(bank)
    b.add_band_box(0.0, 0.45, 0.0, 9.0, 5.5, 0.56, "tl_atlas", TL_UV_GRANITE_PLINTH, "tl_stone")
    b.add_stairs(0.0, -3.20, -2.25, 0.0, 0.56, 3.2, 3, "tl_stone", "tl_atlas", cheek_uv=TL_UV_GRANITE_ASHLAR)

    # Recessed hall core behind covered front porch
    b.add_wall_band_box(0.0, 0.72, 0.56, 8.0, 4.1, 2.65, "tl_wall", "tl_stone", v_bot=0.18, v_top=0.98)
    for px in (-3.95, -1.35, +1.35, +3.95):
        b.add_temple_pillar(px, -2.05, 0.56, 2.62, "tl_stone", "tl_atlas", TL_UV_CRIMSON_PILLAR, TL_UV_CRIMSON_BEAM, radius=0.14)
    b.add_trim_box(0.0, -2.05, 3.00, 8.2, 0.22, 0.22, "tl_atlas", TL_UV_CRIMSON_BEAM)
    b.add_framed_lattice(0.0, -1.35, 0.56, 2.25, 2.15, "tl_atlas", TL_UV_LATTICE_2BAYS, TL_UV_CRIMSON_BEAM, "front", with_sill=False)
    for wx in (-2.6, +2.6):
        b.add_framed_lattice(wx, -1.35, 1.05, 1.10, 1.25, "tl_atlas", TL_UV_LATTICE_1BAY, TL_UV_CRIMSON_BEAM, "front")
    b.add_framed_lattice(-4.02, 0.72, 1.05, 1.20, 1.20, "tl_atlas", TL_UV_LATTICE_1BAY, TL_UV_CRIMSON_BEAM, "left")
    b.add_framed_lattice(+4.02, 0.72, 1.05, 1.20, 1.20, "tl_atlas", TL_UV_LATTICE_1BAY, TL_UV_CRIMSON_BEAM, "right")

    b.add_band_box(0.0, 0.35, 3.02, 8.4, 5.1, 0.34, "tl_atlas", TL_UV_DOUGONG_FRIEZE, "tl_stone")
    b.add_pitched_roof(
        0.0,
        0.35,
        3.32,
        8.6,
        5.3,
        1.92,
        roof_mat="tl_roof",
        fascia_mat="tl_atlas",
        fascia_uv=TL_UV_CRIMSON_BEAM,
        overhang=0.72,
        eave_flare=0.34,
        finial_kind="chiwen",
    )
    b.add_signboard(0.0, -2.18, 2.52, 1.70, 0.48, "tl_atlas", TL_UV_CRIMSON_BEAM)
    b.add_card(-1.95, -2.20, 2.05, 0.64, 0.74, "props_glow", UV_PROP_LANTERN)
    b.add_card(+1.95, -2.20, 2.05, 0.64, 0.74, "props_glow", UV_PROP_LANTERN)
    return b.finalize_object("tl_duong_vien_hall")


def build_tl_bell_drum_tower(bank: SectMaterialBank) -> bpy.types.Object:
    """~5.5 x 5.5 x 7.8m 2-story Shaolin Bell/Drum Tower with open upper chamber."""
    b = SectMeshBuilder(bank)
    b.add_band_box(0.0, 0.0, 0.0, 5.4, 5.4, 0.56, "tl_atlas", TL_UV_GRANITE_PLINTH, "tl_stone")
    b.add_wall_band_box(0.0, 0.0, 0.56, 4.6, 4.6, 2.15, "tl_wall", "tl_stone", v_bot=0.18, v_top=0.98)
    b.add_framed_lattice(0.0, -2.32, 0.56, 1.55, 1.85, "tl_atlas", TL_UV_LATTICE_2BAYS, TL_UV_CRIMSON_BEAM, "front", with_sill=False)
    for px in (-2.32, +2.32):
        for py in (-2.32, +2.32):
            b.add_temple_pillar(px, py, 0.56, 2.15, "tl_stone", "tl_atlas", TL_UV_CRIMSON_PILLAR, TL_UV_CRIMSON_BEAM, radius=0.13)
    b.add_pitched_roof(
        0.0,
        0.0,
        2.68,
        5.0,
        5.0,
        0.72,
        roof_mat="tl_roof",
        fascia_mat="tl_atlas",
        fascia_uv=TL_UV_CRIMSON_BEAM,
        overhang=0.58,
        eave_flare=0.28,
        hip_pinch=0.82,
        gable_finials=False,
    )

    # Open upper bell/drum chamber (pillars pulled cleanly inside 2.95m octagonal eave overhang)
    b.add_trim_box(0.0, 0.0, 3.48, 3.8, 3.8, 0.22, "tl_atlas", TL_UV_CRIMSON_BEAM)
    for px in (-1.52, +1.52):
        for py in (-1.52, +1.52):
            b.add_temple_pillar(px, py, 3.70, 1.95, "tl_stone", "tl_atlas", TL_UV_CRIMSON_PILLAR, TL_UV_CRIMSON_BEAM, radius=0.12)
    # Open lower balustrade + intermediate railing posts so bronze bell & temple drum are clearly visible
    for side in (-1.0, 1.0):
        b.add_trim_box(0.0, side * 1.62, 3.70, 3.04, 0.12, 0.20, "tl_atlas", TL_UV_CRIMSON_BEAM)
        b.add_trim_box(0.0, side * 1.62, 4.10, 3.04, 0.14, 0.08, "tl_atlas", TL_UV_CRIMSON_BEAM)
        b.add_trim_box(side * 1.62, 0.0, 3.70, 0.12, 3.04, 0.20, "tl_atlas", TL_UV_CRIMSON_BEAM)
        b.add_trim_box(side * 1.62, 0.0, 4.10, 0.14, 3.04, 0.08, "tl_atlas", TL_UV_CRIMSON_BEAM)
        for pos in (-0.75, 0.0, +0.75):
            b.add_trim_box(pos, side * 1.62, 3.70, 0.10, 0.10, 0.48, "tl_atlas", TL_UV_CRIMSON_PILLAR)
            b.add_trim_box(side * 1.62, pos, 3.70, 0.10, 0.10, 0.48, "tl_atlas", TL_UV_CRIMSON_PILLAR)

    # Large hanging bronze temple bell (left-center) + lacquered temple drum cradle (front-right)
    b.add_trim_box(-0.25, 0.0, 5.38, 2.9, 0.18, 0.18, "tl_atlas", TL_UV_CRIMSON_BEAM)
    b.add_cylinder_ring(
        -0.35,
        0.0,
        4.04,
        [(0.58, 0.0), (0.54, 0.24), (0.48, 0.62), (0.40, 0.96), (0.20, 1.12), (0.12, 1.28)],
        10,
        "walnut",
        UV_BRONZE_TRIM,
        cap_top=True,
    )
    b.add_cylinder_ring(-0.35, 0.0, 4.08, [(0.59, 0.0), (0.59, 0.10)], 10, "alchemy", UV_ALCH_GOLD)
    # Lacquered red temple drum & stand on right side of upper chamber
    b.add_trim_box(+0.78, -0.42, 3.70, 0.68, 0.56, 0.24, "tl_atlas", TL_UV_CRIMSON_BEAM)
    b.add_oriented_cylinder((+0.52, -0.42, 4.24), (+1.04, -0.42, 4.24), 0.28, 0.28, 10, "walnut", UV_RED_LACQUER)
    b.add_oriented_cylinder((+0.50, -0.42, 4.24), (+0.52, -0.42, 4.24), 0.24, 0.24, 10, "martial", UV_MARTIAL_TAN)
    b.add_oriented_cylinder((+1.04, -0.42, 4.24), (+1.06, -0.42, 4.24), 0.24, 0.24, 10, "martial", UV_MARTIAL_TAN)

    b.add_octagonal_roof(
        0.0,
        0.0,
        5.62,
        2.95,
        1.52,
        roof_mat="tl_roof",
        fascia_mat="tl_atlas",
        fascia_uv=TL_UV_CRIMSON_BEAM,
        with_finial=True,
    )
    return b.finalize_object("tl_bell_drum_tower")


def build_tl_son_mon_gate(bank: SectMaterialBank) -> bpy.types.Object:
    """~10.0 x 4.5 x 6.2m Shaolin Son Mon Gatehouse (OPEN central passage 3.80m W x 3.20m H)."""
    b = SectMeshBuilder(bank)
    # Flanking gatehouse wings (|X| in [2.05..5.0]) leaving central X in [-1.90..+1.90] 100% CLEAR!
    for side in (-1.0, 1.0):
        wx = side * 3.525
        b.add_band_box(wx, 0.0, 0.0, 2.95, 3.80, 0.56, "tl_atlas", TL_UV_GRANITE_PLINTH, "tl_stone")
        b.add_wall_band_box(wx, 0.0, 0.56, 2.75, 3.30, 2.74, "tl_wall", "tl_stone", v_bot=0.18, v_top=0.98)
        b.add_framed_lattice(wx, -1.67, 1.12, 1.25, 1.35, "tl_atlas", TL_UV_LATTICE_1BAY, TL_UV_CRIMSON_BEAM, "front")
        b.add_framed_lattice(wx, +1.67, 1.12, 1.25, 1.35, "tl_atlas", TL_UV_LATTICE_1BAY, TL_UV_CRIMSON_BEAM, "back")

    # Inner portal stone plinths & crimson jamb pillars at |X| = 2.02 (inner clear span = 3.80m!)
    for sx in (-2.04, +2.04):
        for sy in (-1.82, +1.82):
            b.add_temple_pillar(sx, sy, 0.0, 3.28, "tl_stone", "tl_atlas", TL_UV_CRIMSON_PILLAR, TL_UV_CRIMSON_BEAM, radius=0.14)
        # Open crimson sanctuary door panels folded flush against inner passage jambs
        in_x = sx - (0.14 if sx < 0 else -0.14)
        b.add_region_box(in_x, -1.05, 0.04, 0.12, 1.15, 2.85, "tl_atlas", TL_UV_LATTICE_2BAYS)
    for sx in (-4.82, +4.82):
        for sy in (-1.82, +1.82):
            b.add_temple_pillar(sx, sy, 0.56, 2.72, "tl_stone", "tl_atlas", TL_UV_CRIMSON_PILLAR, TL_UV_CRIMSON_BEAM, radius=0.14)

    # Overhead lintel & Band 2 dougong frieze strictly above Z = 3.20m (clear height = 3.20m!)
    b.add_trim_box(0.0, 0.0, 3.22, 9.8, 3.80, 0.32, "tl_atlas", TL_UV_CRIMSON_BEAM)
    b.add_band_box(0.0, 0.0, 3.54, 9.8, 3.90, 0.40, "tl_atlas", TL_UV_DOUGONG_FRIEZE, "tl_stone")
    b.add_pitched_roof(
        0.0,
        0.0,
        3.90,
        9.6,
        4.1,
        1.95,
        roof_mat="tl_roof",
        fascia_mat="tl_atlas",
        fascia_uv=TL_UV_CRIMSON_BEAM,
        overhang=0.72,
        eave_flare=0.38,
        finial_kind="chiwen",
    )
    b.add_signboard(0.0, -2.00, 3.36, 2.05, 0.56, "tl_atlas", TL_UV_CRIMSON_BEAM)
    b.add_card(-2.45, -2.02, 2.40, 0.68, 0.78, "props_glow", UV_PROP_LANTERN)
    b.add_card(+2.45, -2.02, 2.40, 0.68, 0.78, "props_glow", UV_PROP_LANTERN)
    return b.finalize_object("tl_son_mon_gate")


def _emit_tl_wall_span(b: SectMeshBuilder, length_x: float) -> None:
    b.add_band_box(0.0, 0.0, 0.0, length_x, 0.72, 0.56, "tl_atlas", TL_UV_GRANITE_PLINTH, "tl_stone")
    b.add_wall_band_box(0.0, 0.0, 0.56, length_x, 0.56, 2.12, "tl_wall", "tl_stone", v_bot=0.18, v_top=0.98)
    b.add_pitched_roof(
        0.0,
        0.0,
        2.66,
        length_x,
        0.64,
        0.38,
        roof_mat="tl_roof",
        fascia_mat="tl_atlas",
        fascia_uv=TL_UV_CRIMSON_BEAM,
        overhang_x=0.0,
        overhang_y=0.18,
        eave_flare=0.0,
        rafters=False,
        hip_roof=False,
        gable_finials=False,
    )


def build_tl_temple_wall_seg(bank: SectMaterialBank) -> bpy.types.Object:
    """8.0m x 0.72m x 3.04m Shaolin ochre plaster wall segment (0 overhang_x gaps!)."""
    b = SectMeshBuilder(bank)
    _emit_tl_wall_span(b, 8.0)
    return b.finalize_object("tl_temple_wall_seg")


def build_tl_temple_wall_short(bank: SectMaterialBank) -> bpy.types.Object:
    """4.0m x 0.72m x 3.04m Shaolin short ochre plaster wall segment."""
    b = SectMeshBuilder(bank)
    _emit_tl_wall_span(b, 4.0)
    return b.finalize_object("tl_temple_wall_short")


def build_tl_temple_corner_pillar(bank: SectMaterialBank) -> bpy.types.Object:
    """1.0 x 1.0 x 3.35m Shaolin masonry wall corner pillar."""
    b = SectMeshBuilder(bank)
    b.add_band_box(0.0, 0.0, 0.0, 1.00, 1.00, 0.62, "tl_atlas", TL_UV_GRANITE_PLINTH, "tl_stone")
    b.add_wall_band_box(0.0, 0.0, 0.62, 0.84, 0.84, 2.26, "tl_wall", "tl_stone", v_bot=0.18, v_top=0.98)
    b.add_pitched_roof(
        0.0,
        0.0,
        2.86,
        0.88,
        0.88,
        0.44,
        roof_mat="tl_roof",
        fascia_mat="tl_atlas",
        fascia_uv=TL_UV_CRIMSON_BEAM,
        overhang=0.10,
        eave_flare=0.04,
        hip_pinch=0.82,
        rafters=False,
        hip_roof=True,
        gable_finials=False,
    )
    b.add_trim_box(0.0, 0.0, 3.28, 0.22, 0.22, 0.16, "walnut", UV_BRONZE_TRIM)
    return b.finalize_object("tl_temple_corner_pillar")


def build_tl_temple_gate_arch(bank: SectMaterialBank) -> bpy.types.Object:
    """6.0m span wall-matching Shaolin Gate Arch (OPEN 3.20m W x 2.92m H passage)."""
    b = SectMeshBuilder(bank)
    # Left & right wall wings flush at X = +/-3.000 matching tl_temple_wall_seg cross-section
    for side in (-1.0, 1.0):
        wx = side * 2.34
        b.add_band_box(wx, 0.0, 0.0, 1.32, 0.72, 0.56, "tl_atlas", TL_UV_GRANITE_PLINTH, "tl_stone")
        b.add_wall_band_box(wx, 0.0, 0.56, 1.32, 0.56, 2.12, "tl_wall", "tl_stone", v_bot=0.18, v_top=0.98)
        b.add_pitched_roof(
            wx,
            0.0,
            2.66,
            1.32,
            0.64,
            0.38,
            roof_mat="tl_roof",
            fascia_mat="tl_atlas",
            fascia_uv=TL_UV_CRIMSON_BEAM,
            overhang_x=0.0,
            overhang_y=0.18,
            eave_flare=0.0,
            rafters=False,
            hip_roof=False,
            gable_finials=False,
        )
        # Inner crimson portal jamb pillars at X = +/-1.72 (inner clear span = 3.20m!)
        b.add_temple_pillar(side * 1.72, -0.34, 0.0, 2.98, "tl_stone", "tl_atlas", TL_UV_CRIMSON_PILLAR, TL_UV_CRIMSON_BEAM, radius=0.12)
        b.add_temple_pillar(side * 1.72, +0.34, 0.0, 2.98, "tl_stone", "tl_atlas", TL_UV_CRIMSON_PILLAR, TL_UV_CRIMSON_BEAM, radius=0.12)

    # Overhead architrave strictly above Z = 2.92m
    b.add_trim_box(0.0, 0.0, 2.94, 3.70, 0.88, 0.28, "tl_atlas", TL_UV_CRIMSON_BEAM)
    b.add_band_box(0.0, 0.0, 3.22, 3.70, 0.96, 0.30, "tl_atlas", TL_UV_DOUGONG_FRIEZE, "tl_stone")
    b.add_pitched_roof(
        0.0,
        0.0,
        3.50,
        3.90,
        1.55,
        0.95,
        roof_mat="tl_roof",
        fascia_mat="tl_atlas",
        fascia_uv=TL_UV_CRIMSON_BEAM,
        overhang=0.48,
        eave_flare=0.26,
        finial_kind="chiwen",
    )
    return b.finalize_object("tl_temple_gate_arch")


def build_tl_tang_xa_wing(bank: SectMaterialBank) -> bpy.types.Object:
    """~12.0 x 5.5 x 5.4m Long Shaolin Dormitory Wing assembling cleanly into U courtyard."""
    b = SectMeshBuilder(bank)
    b.add_band_box(0.0, 0.0, 0.0, 12.0, 5.5, 0.48, "tl_atlas", TL_UV_GRANITE_PLINTH, "tl_stone")
    b.add_wall_band_box(0.0, 0.65, 0.48, 11.4, 3.8, 2.55, "tl_wall", "tl_stone", v_bot=0.18, v_top=0.98)
    for px in (-5.5, -2.75, 0.0, +2.75, +5.5):
        b.add_temple_pillar(px, -2.28, 0.48, 2.52, "tl_stone", "tl_atlas", TL_UV_CRIMSON_PILLAR, TL_UV_CRIMSON_BEAM, radius=0.13)
    b.add_trim_box(0.0, -2.28, 2.86, 11.4, 0.20, 0.20, "tl_atlas", TL_UV_CRIMSON_BEAM)
    for dx in (-2.75, +2.75):
        b.add_framed_lattice(dx, -1.27, 0.48, 1.55, 2.05, "tl_atlas", TL_UV_LATTICE_2BAYS, TL_UV_CRIMSON_BEAM, "front", with_sill=False)
    for wx in (-4.4, -1.1, +1.1, +4.4):
        b.add_framed_lattice(wx, -1.27, 0.98, 1.10, 1.15, "tl_atlas", TL_UV_LATTICE_1BAY, TL_UV_CRIMSON_BEAM, "front")
    b.add_pitched_roof(
        0.0,
        0.10,
        3.00,
        11.6,
        4.8,
        1.92,
        roof_mat="tl_roof",
        fascia_mat="tl_atlas",
        fascia_uv=TL_UV_CRIMSON_BEAM,
        overhang=0.64,
        eave_flare=0.26,
        finial_kind="chiwen",
    )
    return b.finalize_object("tl_tang_xa_wing")


def build_tl_bep_trai_duong(bank: SectMaterialBank) -> bpy.types.Object:
    """~9.0 x 6.5 x 5.6m Shaolin Kitchen & Refectory Hall w/ hearth chimney, cauldron, table & firewood."""
    b = SectMeshBuilder(bank)
    b.add_band_box(0.0, 0.0, 0.0, 9.0, 6.5, 0.44, "tl_atlas", TL_UV_GRANITE_PLINTH, "tl_stone")

    # Main enclosed refectory hall on West side (X in [-4.2..+1.6], Y in [-0.4..+3.0])
    b.add_wall_band_box(-1.30, 1.30, 0.44, 5.8, 3.4, 2.84, "tl_wall", "tl_stone", v_bot=0.18, v_top=0.98)
    b.add_framed_lattice(-2.60, -0.42, 0.96, 1.15, 1.15, "tl_atlas", TL_UV_LATTICE_1BAY, TL_UV_CRIMSON_BEAM, "front")
    b.add_framed_lattice(-0.30, -0.42, 0.44, 1.45, 2.02, "tl_atlas", TL_UV_LATTICE_2BAYS, TL_UV_CRIMSON_BEAM, "front", with_sill=False)
    for px in (-4.1, -1.3, +1.4, +4.2):
        b.add_temple_pillar(px, -2.85, 0.44, 2.24, "tl_stone", "tl_atlas", TL_UV_CRIMSON_PILLAR, TL_UV_CRIMSON_BEAM, radius=0.12)
    b.add_trim_box(0.0, -2.85, 2.50, 8.6, 0.18, 0.18, "tl_atlas", TL_UV_CRIMSON_BEAM)

    # Open kitchen lean-to porch bay on East (stone hearth, chimney, iron cauldron, chopping table, firewood)
    # Stone hearth base & glowing firebox positioned prominently on East porch
    b.add_tiled_box(+2.95, +0.15, 0.44, 1.95, 1.85, 0.88, "seawall")
    b.add_tiled_box(+2.95, -0.88, 0.44, 0.98, 0.34, 0.50, "anvil", uv_scale=0.175)
    b.add_trim_box(+2.95, -0.82, 0.48, 0.74, 0.24, 0.42, "anvil", UV_ANVIL_COALS)
    # Stone masonry stove chimney rising cleanly above main roof slope (no wall dentil bleed!)
    b.add_tiled_box(+3.35, +1.55, 0.44, 0.94, 0.94, 4.78, "seawall")
    b.add_tiled_box(+3.35, +1.55, 5.22, 1.10, 1.10, 0.16, "tl_stone")
    b.add_trim_box(+3.35, +1.55, 5.38, 0.66, 0.66, 0.08, "anvil", UV_ANVIL_IRON_DARK)
    # Seasoned dark cast-iron cauldron seated on stone hearth
    b.add_cylinder_ring(
        +2.85,
        -0.05,
        1.14,
        [(0.38, 0.0), (0.62, 0.22), (0.66, 0.46), (0.54, 0.60), (0.60, 0.66)],
        10,
        "anvil",
        UV_ANVIL_IRON_DARK,
    )
    b.add_cylinder_ring(+2.85, -0.05, 1.76, [(0.54, 0.0), (0.30, 0.08), (0.04, 0.14)], 10, "walnut", UV_BRONZE_TRIM, cap_top=True)

    # Wooden chopping table with round wood block on open front porch
    for lx in (-2.6, -1.0):
        for ly in (-2.2, -1.4):
            b.add_trim_box(lx, ly, 0.44, 0.12, 0.12, 0.72, "wood", UV_PLANK_BARREL)
    b.add_trim_box(-1.8, -1.8, 1.16, 1.95, 0.95, 0.10, "wood", UV_PLANK_DECK)
    b.add_cylinder_ring(-1.35, -1.8, 1.26, [(0.26, 0.0), (0.26, 0.14)], 8, "anvil", UV_ANVIL_LOG_END, cap_top=True)

    # Stacked firewood cordwood near hearth
    for row in range(3):
        for k in range(4 - row):
            fx = +1.05 + (k + 0.5 * row) * 0.22
            fz = 0.54 + row * 0.19
            b.add_oriented_cylinder((fx, -1.85, fz), (fx, -1.05, fz), 0.10, 0.10, 6, "anvil", UV_ANVIL_LOG_END)

    # Main roof (raised clear of lean-to porch) + solid-soffit lower front veranda lean-to roof
    b.add_pitched_roof(
        -0.15,
        1.30,
        3.26,
        8.0,
        3.5,
        1.78,
        roof_mat="tl_roof",
        fascia_mat="tl_atlas",
        fascia_uv=TL_UV_CRIMSON_BEAM,
        overhang_x=0.66,
        overhang_y=0.45,
        eave_flare=0.28,
        finial_kind="chiwen",
    )
    # Sloped lean-to kitchen porch roof with proper crimson fascia, underside soffit & side gables
    p_f0, p_f1 = (-4.32, -3.14, 2.58), (+4.32, -3.14, 2.58)
    p_b1, p_b0 = (+4.32, -0.42, 3.08), (-4.32, -0.42, 3.08)
    slope_l = math.hypot(2.72, 0.50) * ROOF_UV
    b._emit_quad([p_f0, p_f1, p_b1, p_b0], [(0.0, 0.0), (8.64 * ROOF_UV, 0.0), (8.64 * ROOF_UV, slope_l), (0.0, slope_l)], "tl_roof")
    c_u0, c_v0, c_u1, c_v1 = 0.10, 0.78, 0.36, 0.85
    b._emit_quad([(p_f0[0], p_f0[1], p_f0[2] - 0.10), (p_f1[0], p_f1[1], p_f1[2] - 0.10), p_f1, p_f0], [(c_u0, c_v0), (c_u1, c_v0), (c_u1, c_v1), (c_u0, c_v1)], "tl_atlas")
    b._emit_quad([p_b0, p_b1, (p_b1[0], p_b1[1], p_b1[2] - 0.10), (p_b0[0], p_b0[1], p_b0[2] - 0.10)], [(c_u0, c_v0), (c_u1, c_v0), (c_u1, c_v1), (c_u0, c_v1)], "tl_atlas")
    b._emit_quad([(p_b0[0], p_b0[1], p_b0[2] - 0.10), (p_b1[0], p_b1[1], p_b1[2] - 0.10), (p_f1[0], p_f1[1], p_f1[2] - 0.10), (p_f0[0], p_f0[1], p_f0[2] - 0.10)], [(c_u0, c_v0), (c_u1, c_v0), (c_u1, c_v1), (c_u0, c_v1)], "tl_atlas")
    b._emit_quad([(p_b0[0], p_b0[1], p_b0[2] - 0.10), (p_f0[0], p_f0[1], p_f0[2] - 0.10), p_f0, p_b0], [(c_u0, c_v0), (c_u1, c_v0), (c_u1, c_v1), (c_u0, c_v1)], "tl_atlas")
    b._emit_quad([(p_f1[0], p_f1[1], p_f1[2] - 0.10), (p_b1[0], p_b1[1], p_b1[2] - 0.10), p_b1, p_f1], [(c_u0, c_v0), (c_u1, c_v0), (c_u1, c_v1), (c_u0, c_v1)], "tl_atlas")
    return b.finalize_object("tl_bep_trai_duong")


def build_tl_dat_ma_dong_arch(bank: SectMaterialBank) -> bpy.types.Object:
    """~9.0 x 6.5 x 6.5m Songshan Limestone Cliff Arch + Bodhidharma Cave + Meditation Dais."""
    b = SectMeshBuilder(bank)
    # Walkable stone forecourt floor (9.0 x 6.5m)
    b.add_tiled_box(0.0, 0.0, 0.0, 9.0, 6.5, 0.14, "tl_stone")

    def add_crag_slope(cx: float, cy: float, z0: float, wx: float, wy: float, wz: float, top_sx: float = 0.74, top_sy: float = 0.74) -> None:
        hx0, hy0 = wx * 0.5, wy * 0.5
        hx1, hy1 = hx0 * top_sx, hy0 * top_sy
        z1 = z0 + wz
        bot = [(cx - hx0, cy - hy0, z0), (cx + hx0, cy - hy0, z0), (cx + hx0, cy + hy0, z0), (cx - hx0, cy + hy0, z0)]
        top = [(cx - hx1, cy - hy1, z1), (cx + hx1, cy - hy1, z1), (cx + hx1, cy + hy1, z1), (cx - hx1, cy + hy1, z1)]
        b._emit_quad([bot[3], bot[2], bot[1], bot[0]], [(0.0, 0.0), (wx * TILE_SCALE, 0.0), (wx * TILE_SCALE, wy * TILE_SCALE), (0.0, wy * TILE_SCALE)], "tl_cliff")
        b._emit_quad([top[0], top[1], top[2], top[3]], [(0.0, 0.0), (wx * top_sx * TILE_SCALE, 0.0), (wx * top_sx * TILE_SCALE, wy * top_sy * TILE_SCALE), (0.0, wy * top_sy * TILE_SCALE)], "tl_cliff")
        for idx0, idx1, span in ((0, 1, wx), (1, 2, wy), (2, 3, wx), (3, 0, wy)):
            b._emit_quad(
                [bot[idx0], bot[idx1], top[idx1], top[idx0]],
                [(0.0, 0.0), (span * TILE_SCALE, 0.0), (span * TILE_SCALE, wz * TILE_SCALE), (0.0, wz * TILE_SCALE)],
                "tl_cliff",
            )

    # Rugged tapered Songshan limestone cliff mass framing open cave mouth (|X| < 1.55, Y = -0.35..+2.5)
    add_crag_slope(-3.05, +1.05, 0.14, 2.90, 4.10, 3.80, 0.84, 0.86)
    add_crag_slope(-2.85, +1.35, 3.94, 2.15, 3.00, 1.35, 0.72, 0.76)
    add_crag_slope(-2.15, +0.25, 0.14, 1.40, 2.25, 2.95, 0.88, 0.88)
    add_crag_slope(-3.82, -0.58, 0.14, 1.15, 1.30, 1.65, 0.70, 0.72)

    add_crag_slope(+3.05, +1.05, 0.14, 2.90, 4.10, 3.80, 0.84, 0.86)
    add_crag_slope(+2.85, +1.35, 3.94, 2.15, 3.00, 1.35, 0.72, 0.76)
    add_crag_slope(+2.15, +0.25, 0.14, 1.40, 2.25, 2.95, 0.88, 0.88)
    add_crag_slope(+3.82, -0.58, 0.14, 1.15, 1.30, 1.65, 0.70, 0.72)

    # Stepped natural rock arch lintels & crag peaks above cave mouth (Z >= 2.75m)
    b.add_tiled_box(-1.25, +0.10, 2.65, 1.10, 1.25, 0.55, "tl_cliff")
    b.add_tiled_box(+1.25, +0.10, 2.65, 1.10, 1.25, 0.55, "tl_cliff")
    add_crag_slope(0.0, +0.95, 3.05, 3.70, 3.80, 1.45, 0.88, 0.88)
    add_crag_slope(0.0, +1.40, 4.50, 3.60, 2.60, 1.35, 0.74, 0.74)
    add_crag_slope(-0.35, +1.55, 5.85, 1.95, 1.55, 0.65, 0.60, 0.60)
    # Recessed dark back wall at Y = +2.55 sealing cave mouth cleanly
    b.add_tiled_box(0.0, +2.75, 0.14, 3.40, 0.80, 3.00, "seawall")

    # Flat stone meditation dais at cave mouth threshold
    b.add_cylinder_ring(0.0, -0.45, 0.14, [(1.12, 0.0), (1.06, 0.22)], 8, "tl_stone", (0.0, 0.0, 0.6, 0.6), cap_top=True)

    # Grounded carved stone temple lantern (zero air gap! Stone firebox posts + warm stone-ember core)
    b.add_tiled_box(-2.75, -1.95, 0.14, 0.74, 0.74, 0.24, "tl_stone")
    b.add_tiled_box(-2.75, -1.95, 0.38, 0.34, 0.34, 0.82, "tl_stone")
    b.add_tiled_box(-2.75, -1.95, 1.20, 0.62, 0.62, 0.12, "tl_stone")
    # Warm stone firebox core + 4 carved stone corner struts connecting directly to z=1.84 roof
    b.add_trim_box(-2.75, -1.95, 1.32, 0.32, 0.32, 0.44, "alchemy", UV_ALCH_GOLD)
    for lx in (-0.17, +0.17):
        for ly in (-0.17, +0.17):
            b.add_tiled_box(-2.75 + lx, -1.95 + ly, 1.32, 0.10, 0.10, 0.52, "tl_stone")
    b.add_tiled_box(-2.75, -1.95, 1.76, 0.58, 0.58, 0.10, "tl_stone")
    b.add_octagonal_roof(-2.75, -1.95, 1.84, 0.56, 0.36, roof_mat="tl_roof", fascia_mat="tl_atlas", fascia_uv=TL_UV_CRIMSON_BEAM, with_finial=True)

    # Open recessed cliffside stone incense shrine niche on front-right (mini bronze censer inside)
    b.add_band_box(+2.75, -1.85, 0.14, 1.12, 0.88, 0.68, "tl_atlas", TL_UV_GRANITE_PLINTH, "tl_stone")
    b.add_wall_band_box(+2.75, -1.52, 0.82, 0.96, 0.20, 0.90, "tl_wall", "tl_stone", v_bot=0.22, v_top=0.82)
    b.add_wall_band_box(+2.35, -1.85, 0.82, 0.16, 0.72, 0.90, "tl_wall", "tl_stone", v_bot=0.22, v_top=0.82)
    b.add_wall_band_box(+3.15, -1.85, 0.82, 0.16, 0.72, 0.90, "tl_wall", "tl_stone", v_bot=0.22, v_top=0.82)
    b.add_cylinder_ring(+2.75, -1.90, 0.82, [(0.11, 0.0), (0.16, 0.12), (0.14, 0.22)], 8, "walnut", UV_BRONZE_TRIM, cap_top=True)
    b.add_pitched_roof(
        +2.75,
        -1.85,
        1.70,
        1.00,
        0.82,
        0.42,
        roof_mat="tl_roof",
        fascia_mat="tl_atlas",
        fascia_uv=TL_UV_CRIMSON_BEAM,
        overhang=0.16,
        eave_flare=0.06,
        rafters=False,
        gable_finials=False,
    )
    return b.finalize_object("tl_dat_ma_dong_arch")


def build_tl_moc_nhan_dummy(bank: SectMaterialBank) -> bpy.types.Object:
    """~0.90 x 0.90 x 1.75m Iconic Shaolin Wooden Dummy (Moc Nhan Thung)."""
    b = SectMeshBuilder(bank)
    # Non-overlapping weighted cross-timber mortised floor base (0 Z-fighting!)
    b.add_trim_box(0.0, 0.0, 0.0, 0.90, 0.18, 0.12, "walnut", UV_WALNUT_PILLAR)
    for sy_side in (-0.27, +0.27):
        b.add_trim_box(0.0, sy_side, 0.0, 0.18, 0.36, 0.12, "walnut", UV_WALNUT_PILLAR)
    for sx in (-0.36, +0.36):
        b.add_trim_box(sx, 0.0, 0.12, 0.12, 0.14, 0.10, "walnut", UV_WALNUT_PILLAR)
    for sy in (-0.36, +0.36):
        b.add_trim_box(0.0, sy, 0.12, 0.14, 0.12, 0.10, "walnut", UV_WALNUT_PILLAR)

    # Central warm golden hardwood trunk (uniform tone without light horizontal seam, top below grain disc)
    b.add_cylinder_ring(
        0.0,
        0.0,
        0.12,
        [(0.145, 0.0), (0.145, 1.54), (0.115, 1.62)],
        10,
        "martial",
        UV_MARTIAL_TAN,
        cap_top=False,
    )
    # Wood-ring top grain disc cap cleanly seated on z=1.74..1.76 (0 coplanar overlap)
    b.add_cylinder_ring(0.0, 0.0, 1.74, [(0.115, 0.0), (0.095, 0.02)], 10, "anvil", UV_ANVIL_LOG_END, cap_top=True)
    # Darker hardwood binding collar rings
    b.add_cylinder_ring(0.0, 0.0, 0.56, [(0.155, 0.0), (0.155, 0.07)], 10, "walnut", UV_WALNUT_PILLAR)
    b.add_cylinder_ring(0.0, 0.0, 1.40, [(0.155, 0.0), (0.155, 0.07)], 10, "walnut", UV_WALNUT_PILLAR)

    # 3 tapered peg arms projecting forward toward -Y
    b.add_oriented_cylinder((-0.07, -0.05, 1.32), (-0.26, -0.44, 1.34), 0.044, 0.028, 8, "martial", UV_MARTIAL_TAN)
    b.add_oriented_cylinder((+0.07, -0.05, 1.24), (+0.26, -0.44, 1.26), 0.044, 0.028, 8, "martial", UV_MARTIAL_TAN)
    b.add_oriented_cylinder((0.0, -0.05, 1.02), (0.0, -0.46, 1.00), 0.044, 0.028, 8, "martial", UV_MARTIAL_TAN)

    # 1 bent kick leg projecting forward cleanly above front base peg block
    b.add_oriented_cylinder((0.0, -0.08, 0.74), (0.0, -0.28, 0.58), 0.050, 0.044, 8, "martial", UV_MARTIAL_TAN)
    b.add_oriented_cylinder((0.0, -0.27, 0.58), (0.0, -0.42, 0.30), 0.044, 0.036, 8, "martial", UV_MARTIAL_TAN)
    return b.finalize_object("tl_moc_nhan_dummy")


def build_tl_incense_burner(bank: SectMaterialBank) -> bpy.types.Object:
    """~1.50 x 1.50 x 1.80m Large Shaolin bronze tripod censer on carved stone pedestal."""
    b = SectMeshBuilder(bank)
    b.add_band_box(0.0, 0.0, 0.0, 1.50, 1.50, 0.52, "tl_atlas", TL_UV_GRANITE_PLINTH, "tl_stone")
    b.add_tiled_box(0.0, 0.0, 0.52, 1.18, 1.18, 0.08, "tl_stone")
    # 3 sculpted bronze tripod legs
    for k in range(3):
        ang = 2.0 * math.pi * k / 3.0 - math.pi * 0.5
        lx, ly = 0.36 * math.cos(ang), 0.36 * math.sin(ang)
        b.add_oriented_cylinder((lx, ly, 0.60), (lx * 0.82, ly * 0.82, 0.92), 0.09, 0.075, 8, "walnut", UV_BRONZE_TRIM)
    # Patinated bronze cauldron bowl
    b.add_cylinder_ring(
        0.0,
        0.0,
        0.84,
        [(0.28, 0.0), (0.48, 0.16), (0.50, 0.36), (0.42, 0.46), (0.48, 0.52)],
        10,
        "walnut",
        UV_BRONZE_TRIM,
        cap_bottom=True,
        cap_top=True,
    )
    # Sculpted curved bronze loop ear handles
    for side in (-1.0, 1.0):
        b.add_oriented_cylinder((side * 0.44, 0.0, 1.16), (side * 0.56, 0.0, 1.32), 0.05, 0.045, 6, "walnut", UV_BRONZE_TRIM)
        b.add_oriented_cylinder((side * 0.56, 0.0, 1.32), (side * 0.48, 0.0, 1.48), 0.045, 0.04, 6, "walnut", UV_BRONZE_TRIM)
    # Stepped patinated bronze pagoda dome lid + gold apex orb
    b.add_cylinder_ring(
        0.0,
        0.0,
        1.36,
        [(0.40, 0.0), (0.36, 0.12), (0.26, 0.24), (0.12, 0.34)],
        10,
        "walnut",
        UV_BRONZE_TRIM,
        cap_top=True,
    )
    b.add_cylinder_ring(0.0, 0.0, 1.68, [(0.08, 0.0), (0.09, 0.06), (0.02, 0.12)], 8, "alchemy", UV_ALCH_GOLD)
    return b.finalize_object("tl_incense_burner")


def build_tl_paifang_arch(bank: SectMaterialBank) -> bpy.types.Object:
    """~9.0m W x 6.2m H Shaolin 3-bay Pailou (CLEAR central span 4.86m x 3.80m H)."""
    b = SectMeshBuilder(bank)
    for px, h_col in ((-4.22, 3.82), (-2.72, 4.68), (+2.72, 4.68), (+4.22, 3.82)):
        b.add_band_box(px, 0.0, 0.0, 0.58, 0.86, 0.78, "tl_atlas", TL_UV_GRANITE_PLINTH, "tl_stone")
        b.add_trim_box(px, 0.0, 0.78, 0.34, 0.34, h_col - 0.78, "tl_atlas", TL_UV_CRIMSON_PILLAR)
        b.add_trim_box(px, 0.0, h_col - 0.22, 0.44, 0.44, 0.22, "tl_atlas", TL_UV_CRIMSON_BEAM)

    # Central bay lintels at Z >= 3.80m (clear height = 3.80m >= 3.6m!)
    b.add_trim_box(0.0, 0.0, 3.80, 5.60, 0.32, 0.22, "tl_atlas", TL_UV_CRIMSON_BEAM)
    b.add_trim_box(0.0, 0.0, 4.46, 5.60, 0.34, 0.24, "tl_atlas", TL_UV_CRIMSON_BEAM)
    b.add_signboard(0.0, 0.0, 4.00, 2.35, 0.46, "tl_atlas", TL_UV_CRIMSON_BEAM)
    b.add_band_box(0.0, 0.0, 4.66, 5.50, 0.54, 0.26, "tl_atlas", TL_UV_DOUGONG_FRIEZE, "tl_stone")

    for side in (-1.0, 1.0):
        sx = side * 3.47
        b.add_trim_box(sx, 0.0, 3.24, 1.65, 0.28, 0.22, "tl_atlas", TL_UV_CRIMSON_BEAM)
        b.add_trim_box(sx, 0.0, 3.62, 1.65, 0.32, 0.20, "tl_atlas", TL_UV_CRIMSON_BEAM)
        b.add_pitched_roof(
            sx,
            0.0,
            3.80,
            1.75,
            0.95,
            0.80,
            roof_mat="tl_roof",
            fascia_mat="tl_atlas",
            fascia_uv=TL_UV_CRIMSON_BEAM,
            overhang=0.40,
            eave_flare=0.24,
            rafters=False,
            finial_kind="chiwen",
        )

    b.add_pitched_roof(
        0.0,
        0.0,
        4.86,
        5.50,
        1.15,
        1.04,
        roof_mat="tl_roof",
        fascia_mat="tl_atlas",
        fascia_uv=TL_UV_CRIMSON_BEAM,
        overhang=0.56,
        eave_flare=0.34,
        rafters=False,
        finial_kind="chiwen",
    )
    return b.finalize_object("tl_paifang_arch")


# ==============================================================================
# WUDANG GLB ARCHITECTURAL KIT (17 GLBs: vd_*)
# ==============================================================================
def build_vd_chan_vo_dien(bank: SectMaterialBank) -> bpy.types.Object:
    """~14.0 x 10.0 x 8.6m Grand Chan Vo Dien Taoist Palace on white marble terrace."""
    b = SectMeshBuilder(bank)
    # Carved white marble terrace plinth (ashlar panels + cloud-scroll cornice) + grand front stairs
    b.add_band_box(0.0, 0.55, 0.0, 14.0, 8.4, 0.76, "vd_atlas", VD_UV_MARBLE_BLOCK, "vd_stone")
    b.add_band_box(0.0, 0.55, 0.76, 14.08, 8.48, 0.18, "vd_atlas", VD_UV_MARBLE_CORNICE, "vd_stone")
    b.add_stairs(0.0, -4.90, -3.65, 0.0, 0.94, 4.4, 5, "vd_stone", "vd_atlas", cheek_uv=VD_UV_MARBLE_POST)
    # Front carved white marble balustrade wings flanking the grand stairs (with corner newel posts)
    for side in (-1.0, 1.0):
        b.add_band_box(side * 4.55, -3.55, 0.94, 4.5, 0.20, 0.74, "vd_atlas", VD_UV_MARBLE_BALUSTRADE, "vd_stone")
        for n_x in (side * 2.30, side * 6.80):
            b.add_trim_box(n_x, -3.55, 0.94, 0.24, 0.26, 0.84, "vd_atlas", VD_UV_MARBLE_POST)

    # Lower palace core (11.2 x 6.0m, ivory plaster & vermilion timber resting cleanly on marble terrace)
    b.add_wall_band_box(0.0, 0.70, 0.94, 11.2, 6.0, 3.05, "vd_wall", "vd_stone", v_bot=0.258, v_top=0.996)
    b.add_framed_lattice(0.0, -2.32, 0.94, 3.3, 2.40, "vd_atlas", VD_UV_LATTICE_BAGUA, VD_UV_VERMILION_BEAM, "front", with_sill=False)
    for wx in (-3.6, -2.35, +2.35, +3.6):
        b.add_framed_lattice(wx, -2.32, 1.44, 1.10, 1.40, "vd_atlas", VD_UV_LATTICE_RECT, VD_UV_VERMILION_BEAM, "front")
    for sy in (-0.6, +1.6):
        b.add_framed_lattice(-5.62, sy, 1.44, 1.15, 1.35, "vd_atlas", VD_UV_LATTICE_RECT, VD_UV_VERMILION_BEAM, "left")
        b.add_framed_lattice(+5.62, sy, 1.44, 1.15, 1.35, "vd_atlas", VD_UV_LATTICE_RECT, VD_UV_VERMILION_BEAM, "right")

    # Dark vermilion veranda pillars on carved white marble drum bases
    for px in (-6.2, -3.8, -1.65, +1.65, +3.8, +6.2):
        b.add_temple_pillar(
            px, -3.25, 0.94, 2.86, "vd_atlas", "vd_atlas", VD_UV_VERMILION_PILLAR, VD_UV_VERMILION_BEAM,
            radius=0.17, stone_base_uv=VD_UV_MARBLE_POST,
        )
    b.add_trim_box(0.0, -3.25, 3.48, 12.6, 0.28, 0.26, "vd_atlas", VD_UV_VERMILION_BEAM)
    b.add_band_box(0.0, 0.20, 3.70, 12.6, 7.1, 0.42, "vd_atlas", VD_UV_DOUGONG_FRIEZE, "vd_stone")
    b.add_pitched_roof(
        0.0,
        0.20,
        4.08,
        12.8,
        7.3,
        1.24,
        roof_mat="vd_roof",
        fascia_mat="vd_atlas",
        fascia_uv=VD_UV_VERMILION_BEAM,
        overhang=0.82,
        eave_flare=0.40,
        gable_finials=False,
    )

    # Upper clerestory & sweeping teal-slate crown roof
    b.add_band_box(0.0, 0.65, 5.20, 9.0, 4.3, 0.26, "vd_atlas", VD_UV_VERMILION_BEAM, "vd_stone")
    b.add_wall_band_box(0.0, 0.65, 5.46, 8.8, 4.1, 1.24, "vd_wall", "vd_stone", v_bot=0.25, v_top=0.996)
    for wx in (-2.6, 0.0, +2.6):
        b.add_framed_lattice(wx, -1.42, 5.66, 1.32, 0.88, "vd_atlas", VD_UV_LATTICE_BAGUA, VD_UV_VERMILION_BEAM, "front")
    b.add_band_box(0.0, 0.65, 6.52, 9.1, 4.4, 0.40, "vd_atlas", VD_UV_DOUGONG_FRIEZE, "vd_stone")
    b.add_pitched_roof(
        0.0,
        0.65,
        6.88,
        9.2,
        4.6,
        1.92,
        roof_mat="vd_roof",
        fascia_mat="vd_atlas",
        fascia_uv=VD_UV_VERMILION_BEAM,
        overhang=0.84,
        eave_flare=0.48,
        finial_kind="chiwen",
        gourd_center_finial=True,
    )
    b.add_signboard(0.0, -3.40, 2.94, 2.10, 0.60, "vd_atlas", VD_UV_VERMILION_BEAM)
    b.add_card(-2.15, -3.42, 2.34, 0.72, 0.80, "props_glow", UV_PROP_LANTERN)
    b.add_card(+2.15, -3.42, 2.34, 0.72, 0.80, "props_glow", UV_PROP_LANTERN)
    return b.finalize_object("vd_chan_vo_dien")


def build_vd_to_su_dien(bank: SectMaterialBank) -> bpy.types.Object:
    """~11.0 x 8.0 x 6.9m Elevated To Su Dien Sanctuary with golden gourd finial."""
    b = SectMeshBuilder(bank)
    b.add_band_box(0.0, 0.45, 0.0, 11.0, 6.8, 0.68, "vd_atlas", VD_UV_MARBLE_BLOCK, "vd_stone")
    b.add_band_box(0.0, 0.45, 0.68, 11.08, 6.88, 0.16, "vd_atlas", VD_UV_MARBLE_CORNICE, "vd_stone")
    b.add_stairs(0.0, -4.00, -2.95, 0.0, 0.84, 3.6, 4, "vd_stone", "vd_atlas", cheek_uv=VD_UV_MARBLE_POST)
    for side in (-1.0, 1.0):
        b.add_band_box(side * 3.65, -2.85, 0.84, 3.3, 0.20, 0.78, "vd_atlas", VD_UV_MARBLE_BALUSTRADE, "vd_stone")
        for n_x in (side * 1.98, side * 5.30):
            b.add_trim_box(n_x, -2.85, 0.84, 0.22, 0.24, 0.88, "vd_atlas", VD_UV_MARBLE_POST)

    b.add_wall_band_box(0.0, 0.75, 0.84, 9.6, 5.0, 2.75, "vd_wall", "vd_stone", v_bot=0.258, v_top=0.996)
    for px in (-4.7, -1.75, +1.75, +4.7):
        b.add_temple_pillar(
            px, -2.65, 0.84, 2.72, "vd_atlas", "vd_atlas", VD_UV_VERMILION_PILLAR, VD_UV_VERMILION_BEAM,
            radius=0.15, stone_base_uv=VD_UV_MARBLE_POST,
        )
    b.add_framed_lattice(0.0, -1.77, 0.84, 2.50, 2.25, "vd_atlas", VD_UV_LATTICE_BAGUA, VD_UV_VERMILION_BEAM, "front", with_sill=False)
    for wx in (-3.2, +3.2):
        b.add_framed_lattice(wx, -1.77, 1.35, 1.25, 1.30, "vd_atlas", VD_UV_LATTICE_RECT, VD_UV_VERMILION_BEAM, "front")
    b.add_band_box(0.0, 0.40, 3.42, 10.0, 5.8, 0.38, "vd_atlas", VD_UV_DOUGONG_FRIEZE, "vd_stone")
    b.add_pitched_roof(
        0.0,
        0.40,
        3.78,
        10.2,
        6.0,
        2.25,
        roof_mat="vd_roof",
        fascia_mat="vd_atlas",
        fascia_uv=VD_UV_VERMILION_BEAM,
        overhang=0.82,
        eave_flare=0.42,
        finial_kind="chiwen",
        gourd_center_finial=True,
    )
    b.add_signboard(0.0, -2.80, 2.72, 1.88, 0.54, "vd_atlas", VD_UV_VERMILION_BEAM)
    return b.finalize_object("vd_to_su_dien")


def build_vd_son_phong_wing(bank: SectMaterialBank) -> bpy.types.Object:
    """~10.0 x 5.5 x 5.2m Wudang Disciple Dormitory Wing with open front veranda."""
    b = SectMeshBuilder(bank)
    b.add_band_box(0.0, 0.0, 0.0, 10.0, 5.5, 0.36, "vd_atlas", VD_UV_MARBLE_BLOCK, "vd_stone")
    b.add_band_box(0.0, 0.0, 0.36, 10.06, 5.56, 0.12, "vd_atlas", VD_UV_MARBLE_CORNICE, "vd_stone")
    b.add_wall_band_box(0.0, 0.65, 0.48, 9.4, 3.8, 2.50, "vd_wall", "vd_stone", v_bot=0.258, v_top=0.996)
    for px in (-4.55, -2.28, 0.0, +2.28, +4.55):
        b.add_temple_pillar(
            px, -2.25, 0.48, 2.48, "vd_atlas", "vd_atlas", VD_UV_VERMILION_PILLAR, VD_UV_VERMILION_BEAM,
            radius=0.13, stone_base_uv=VD_UV_MARBLE_POST,
        )
    # Outer waist veranda railings leaving center bays open for disciple entrance
    for side in (-1.0, 1.0):
        b.add_trim_box(side * 3.42, -2.25, 0.48, 2.15, 0.14, 0.66, "vd_atlas", VD_UV_VERMILION_PANEL)
    b.add_trim_box(0.0, -2.25, 2.82, 9.4, 0.20, 0.18, "vd_atlas", VD_UV_VERMILION_BEAM)
    for dx in (-1.15, +1.15):
        b.add_framed_lattice(dx, -1.27, 0.48, 1.45, 2.00, "vd_atlas", VD_UV_LATTICE_RECT, VD_UV_VERMILION_BEAM, "front", with_sill=False)
    for wx in (-3.35, +3.35):
        b.add_framed_lattice(wx, -1.27, 0.96, 1.25, 1.15, "vd_atlas", VD_UV_LATTICE_BAGUA, VD_UV_VERMILION_BEAM, "front")
    b.add_pitched_roof(
        0.0,
        0.10,
        2.96,
        9.6,
        4.8,
        1.88,
        roof_mat="vd_roof",
        fascia_mat="vd_atlas",
        fascia_uv=VD_UV_VERMILION_BEAM,
        overhang=0.66,
        eave_flare=0.28,
        finial_kind="chiwen",
    )
    return b.finalize_object("vd_son_phong_wing")


def build_vd_dao_tang_cac(bank: SectMaterialBank) -> bpy.types.Object:
    """~8.5 x 6.5 x 7.8m 2-story Wudang Scripture Pavilion with wrap-around upper balcony."""
    b = SectMeshBuilder(bank)
    b.add_band_box(0.0, 0.35, 0.0, 8.5, 5.8, 0.46, "vd_atlas", VD_UV_MARBLE_BLOCK, "vd_stone")
    b.add_band_box(0.0, 0.35, 0.46, 8.58, 5.88, 0.14, "vd_atlas", VD_UV_MARBLE_CORNICE, "vd_stone")
    b.add_stairs(0.0, -3.25, -2.45, 0.0, 0.60, 2.8, 3, "vd_stone", "vd_atlas", cheek_uv=VD_UV_MARBLE_POST)

    # Ground story (Z = 0.60..3.15)
    b.add_wall_band_box(0.0, 0.35, 0.60, 7.2, 4.8, 2.52, "vd_wall", "vd_stone", v_bot=0.258, v_top=0.996)
    for px in (-3.75, -1.35, +1.35, +3.75):
        b.add_temple_pillar(
            px, -2.25, 0.60, 2.50, "vd_atlas", "vd_atlas", VD_UV_VERMILION_PILLAR, VD_UV_VERMILION_BEAM,
            radius=0.14, stone_base_uv=VD_UV_MARBLE_POST,
        )
        b.add_temple_pillar(
            px, +2.85, 0.60, 2.50, "vd_atlas", "vd_atlas", VD_UV_VERMILION_PILLAR, VD_UV_VERMILION_BEAM,
            radius=0.14, stone_base_uv=VD_UV_MARBLE_POST,
        )
    b.add_framed_lattice(0.0, -2.07, 0.60, 2.20, 2.10, "vd_atlas", VD_UV_LATTICE_BAGUA, VD_UV_VERMILION_BEAM, "front", with_sill=False)
    for wx in (-2.5, +2.5):
        b.add_framed_lattice(wx, -2.07, 1.08, 1.05, 1.22, "vd_atlas", VD_UV_LATTICE_RECT, VD_UV_VERMILION_BEAM, "front")
    b.add_band_box(0.0, 0.35, 2.94, 7.7, 5.2, 0.32, "vd_atlas", VD_UV_DOUGONG_FRIEZE, "vd_stone")
    # Pinched lower roof ridge stays strictly inside Story 2 walls and below Z=4.10m (0 penetration!)
    b.add_pitched_roof(
        0.0,
        0.35,
        3.16,
        7.8,
        5.3,
        0.74,
        roof_mat="vd_roof",
        fascia_mat="vd_atlas",
        fascia_uv=VD_UV_VERMILION_BEAM,
        overhang=0.70,
        eave_flare=0.34,
        hip_pinch=0.80,
        gable_finials=False,
    )

    # Wrap-around upper balcony + corner/mid marble newel posts + 2nd floor sanctuary
    b.add_band_box(0.0, 0.35, 4.08, 6.6, 4.7, 0.22, "vd_atlas", VD_UV_MARBLE_CORNICE, "vd_stone")
    for side in (-1.0, 1.0):
        b.add_band_box(0.0, 0.35 + side * 2.25, 4.30, 6.3, 0.16, 0.72, "vd_atlas", VD_UV_MARBLE_BALUSTRADE, "vd_stone")
        b.add_band_box(side * 3.18, 0.35, 4.30, 0.16, 4.4, 0.72, "vd_atlas", VD_UV_MARBLE_BALUSTRADE, "vd_stone")
        for nx in (-3.18, -1.06, +1.06, +3.18):
            b.add_trim_box(nx, 0.35 + side * 2.25, 4.30, 0.22, 0.24, 0.80, "vd_atlas", VD_UV_MARBLE_POST)
        b.add_trim_box(side * 3.18, 0.35, 4.30, 0.24, 0.22, 0.80, "vd_atlas", VD_UV_MARBLE_POST)
    b.add_wall_band_box(0.0, 0.35, 4.30, 5.2, 3.4, 1.65, "vd_wall", "vd_stone", v_bot=0.258, v_top=0.996)
    for wx in (-1.5, 0.0, +1.5):
        b.add_framed_lattice(wx, -1.37, 4.58, 1.15, 1.10, "vd_atlas", VD_UV_LATTICE_BAGUA, VD_UV_VERMILION_BEAM, "front")
        b.add_framed_lattice(wx, +2.07, 4.58, 1.15, 1.10, "vd_atlas", VD_UV_LATTICE_RECT, VD_UV_VERMILION_BEAM, "back")
    b.add_band_box(0.0, 0.35, 5.76, 5.6, 3.8, 0.30, "vd_atlas", VD_UV_DOUGONG_FRIEZE, "vd_stone")
    b.add_pitched_roof(
        0.0,
        0.35,
        6.04,
        5.8,
        4.0,
        1.65,
        roof_mat="vd_roof",
        fascia_mat="vd_atlas",
        fascia_uv=VD_UV_VERMILION_BEAM,
        overhang=0.72,
        eave_flare=0.38,
        finial_kind="chiwen",
        gourd_center_finial=True,
    )
    b.add_signboard(0.0, -2.38, 2.55, 1.68, 0.46, "vd_atlas", VD_UV_VERMILION_BEAM)
    return b.finalize_object("vd_dao_tang_cac")


def build_vd_duoc_lu_hall(bank: SectMaterialBank) -> bpy.types.Object:
    """~8.0 x 6.0 x 5.4m Wudang Duoc Lu Dan Phong Alchemy Hall w/ open pill-refining veranda."""
    b = SectMeshBuilder(bank)
    b.add_band_box(0.0, 0.0, 0.0, 8.0, 6.0, 0.32, "vd_atlas", VD_UV_MARBLE_BLOCK, "vd_stone")
    b.add_band_box(0.0, 0.0, 0.32, 8.06, 6.06, 0.12, "vd_atlas", VD_UV_MARBLE_CORNICE, "vd_stone")
    b.add_wall_band_box(-0.75, 0.95, 0.44, 6.1, 3.7, 2.82, "vd_wall", "vd_stone", v_bot=0.258, v_top=0.996)
    b.add_framed_lattice(-1.85, -0.92, 0.96, 1.15, 1.15, "vd_atlas", VD_UV_LATTICE_RECT, VD_UV_VERMILION_BEAM, "front")
    b.add_framed_lattice(+0.35, -0.92, 0.44, 1.45, 2.02, "vd_atlas", VD_UV_LATTICE_BAGUA, VD_UV_VERMILION_BEAM, "front", with_sill=False)

    # Open pill-refining veranda along front & East wing
    for px in (-3.65, -1.25, +1.15, +3.75):
        b.add_temple_pillar(
            px, -2.65, 0.44, 2.22, "vd_atlas", "vd_atlas", VD_UV_VERMILION_PILLAR, VD_UV_VERMILION_BEAM,
            radius=0.12, stone_base_uv=VD_UV_MARBLE_POST,
        )
    b.add_trim_box(0.0, -2.65, 2.50, 7.6, 0.18, 0.18, "vd_atlas", VD_UV_VERMILION_BEAM)

    # Open alchemy pill-refining patinated bronze Dan Lu furnace on East terrace
    b.add_tiled_box(+2.85, -1.20, 0.44, 1.25, 1.25, 0.28, "vd_stone")
    b.add_cylinder_ring(
        +2.85,
        -1.20,
        0.72,
        [(0.44, 0.0), (0.54, 0.28), (0.50, 0.62), (0.34, 0.84), (0.42, 0.94)],
        8,
        "walnut",
        UV_BRONZE_TRIM,
        cap_top=True,
    )
    b.add_cylinder_ring(+2.85, -1.20, 1.10, [(0.55, 0.0), (0.55, 0.08)], 8, "alchemy", UV_ALCH_GOLD)
    b.add_trim_box(+2.85, -1.72, 0.72, 0.42, 0.16, 0.30, "alchemy", UV_ALCH_COALS)
    b.add_cylinder_ring(+2.85, -1.20, 1.66, [(0.34, 0.0), (0.18, 0.18), (0.04, 0.30)], 8, "alchemy", UV_ALCH_GOLD)

    # Apothecary herb preparation bench & herb trays + glazed stoneware jar on front-left veranda
    for lx in (-2.6, -1.1):
        for ly in (-2.05, -1.40):
            b.add_trim_box(lx, ly, 0.44, 0.11, 0.11, 0.68, "alchemy", UV_ALCH_WOOD)
    b.add_trim_box(-1.85, -1.72, 1.12, 1.75, 0.82, 0.09, "alchemy", UV_ALCH_WOOD)
    b.add_trim_box(-2.15, -1.72, 1.21, 0.64, 0.56, 0.12, "alchemy", UV_ALCH_HERBS)
    b.add_cylinder_ring(-1.35, -1.72, 1.21, [(0.11, 0.0), (0.16, 0.14), (0.10, 0.28)], 8, "walnut", UV_RED_LACQUER, cap_top=True)

    b.add_pitched_roof(
        -0.25,
        0.95,
        3.24,
        7.3,
        3.7,
        1.78,
        roof_mat="vd_roof",
        fascia_mat="vd_atlas",
        fascia_uv=VD_UV_VERMILION_BEAM,
        overhang_x=0.66,
        overhang_y=0.45,
        eave_flare=0.28,
        finial_kind="chiwen",
    )
    # Open veranda lean-to canopy roof with dark vermilion fascia, underside soffit & side gables
    p_f0, p_f1 = (-3.92, -2.90, 2.58), (+3.92, -2.90, 2.58)
    p_b1, p_b0 = (+3.92, -0.88, 3.00), (-3.92, -0.88, 3.00)
    sl = math.hypot(2.02, 0.42) * ROOF_UV
    b._emit_quad([p_f0, p_f1, p_b1, p_b0], [(0.0, 0.0), (7.84 * ROOF_UV, 0.0), (7.84 * ROOF_UV, sl), (0.0, sl)], "vd_roof")
    v_u0, v_v0, v_u1, v_v1 = VD_UV_VERMILION_BEAM
    b._emit_quad([(p_f0[0], p_f0[1], p_f0[2] - 0.10), (p_f1[0], p_f1[1], p_f1[2] - 0.10), p_f1, p_f0], [(v_u0, v_v0), (v_u1, v_v0), (v_u1, v_v1), (v_u0, v_v1)], "vd_atlas")
    b._emit_quad([p_b0, p_b1, (p_b1[0], p_b1[1], p_b1[2] - 0.10), (p_b0[0], p_b0[1], p_b0[2] - 0.10)], [(v_u0, v_v0), (v_u1, v_v0), (v_u1, v_v1), (v_u0, v_v1)], "vd_atlas")
    b._emit_quad([(p_b0[0], p_b0[1], p_b0[2] - 0.10), (p_b1[0], p_b1[1], p_b1[2] - 0.10), (p_f1[0], p_f1[1], p_f1[2] - 0.10), (p_f0[0], p_f0[1], p_f0[2] - 0.10)], [(v_u0, v_v0), (v_u1, v_v0), (v_u1, v_v1), (v_u0, v_v1)], "vd_atlas")
    b._emit_quad([(p_b0[0], p_b0[1], p_b0[2] - 0.10), (p_f0[0], p_f0[1], p_f0[2] - 0.10), p_f0, p_b0], [(v_u0, v_v0), (v_u1, v_v0), (v_u1, v_v1), (v_u0, v_v1)], "vd_atlas")
    b._emit_quad([(p_f1[0], p_f1[1], p_f1[2] - 0.10), (p_b1[0], p_b1[1], p_b1[2] - 0.10), p_b1, p_f1], [(v_u0, v_v0), (v_u1, v_v0), (v_u1, v_v1), (v_u0, v_v1)], "vd_atlas")
    return b.finalize_object("vd_duoc_lu_hall")


def build_vd_hiep_nghia_duong(bank: SectMaterialBank) -> bpy.types.Object:
    """~8.5 x 6.0 x 5.5m Wudang Hiep Nghia Duong Taoist Reception Hall."""
    b = SectMeshBuilder(bank)
    b.add_band_box(0.0, 0.40, 0.0, 8.5, 5.2, 0.42, "vd_atlas", VD_UV_MARBLE_BLOCK, "vd_stone")
    b.add_band_box(0.0, 0.40, 0.42, 8.56, 5.26, 0.14, "vd_atlas", VD_UV_MARBLE_CORNICE, "vd_stone")
    b.add_stairs(0.0, -2.95, -2.05, 0.0, 0.56, 3.0, 3, "vd_stone", "vd_atlas", cheek_uv=VD_UV_MARBLE_POST)

    b.add_wall_band_box(0.0, 0.65, 0.56, 7.6, 4.0, 2.62, "vd_wall", "vd_stone", v_bot=0.258, v_top=0.996)
    for px in (-3.75, -1.25, +1.25, +3.75):
        b.add_temple_pillar(
            px, -1.95, 0.56, 2.60, "vd_atlas", "vd_atlas", VD_UV_VERMILION_PILLAR, VD_UV_VERMILION_BEAM,
            radius=0.13, stone_base_uv=VD_UV_MARBLE_POST,
        )
    b.add_trim_box(0.0, -1.95, 2.98, 7.7, 0.20, 0.20, "vd_atlas", VD_UV_VERMILION_BEAM)
    b.add_framed_lattice(0.0, -1.37, 0.56, 2.15, 2.10, "vd_atlas", VD_UV_LATTICE_BAGUA, VD_UV_VERMILION_BEAM, "front", with_sill=False)
    for wx in (-2.45, +2.45):
        b.add_framed_lattice(wx, -1.37, 1.04, 1.10, 1.20, "vd_atlas", VD_UV_LATTICE_RECT, VD_UV_VERMILION_BEAM, "front")
    b.add_band_box(0.0, 0.30, 3.00, 8.0, 4.8, 0.32, "vd_atlas", VD_UV_DOUGONG_FRIEZE, "vd_stone")
    b.add_pitched_roof(
        0.0,
        0.30,
        3.30,
        8.2,
        5.0,
        1.88,
        roof_mat="vd_roof",
        fascia_mat="vd_atlas",
        fascia_uv=VD_UV_VERMILION_BEAM,
        overhang=0.72,
        eave_flare=0.36,
        finial_kind="chiwen",
    )
    b.add_signboard(0.0, -2.08, 2.48, 1.65, 0.46, "vd_atlas", VD_UV_VERMILION_BEAM)
    return b.finalize_object("vd_hiep_nghia_duong")


def build_vd_vong_van_pavilion(bank: SectMaterialBank) -> bpy.types.Object:
    """~5.2 x 5.2 x 5.8m Octagonal Vong Van Tra Dinh double-eave open cliffside tea pavilion."""
    b = SectMeshBuilder(bank)
    # True 8-sided white marble terrace plinth (block body + carved cloud-scroll cornice top)
    b.add_octagonal_band(0.0, 0.0, 0.0, 2.62, 0.30, "vd_atlas", VD_UV_MARBLE_BLOCK, "vd_stone", rot_offset=math.pi / 8.0)
    b.add_octagonal_band(0.0, 0.0, 0.30, 2.64, 0.12, "vd_atlas", VD_UV_MARBLE_CORNICE, "vd_stone", rot_offset=math.pi / 8.0)

    # 8 slender dark vermilion columns (open sightlines through pavilion!)
    r_col = 2.02
    for k in range(8):
        ang = 2.0 * math.pi * k / 8.0 + math.pi / 8.0
        b.add_temple_pillar(
            r_col * math.cos(ang),
            r_col * math.sin(ang),
            0.42,
            2.38,
            "vd_atlas",
            "vd_atlas",
            VD_UV_VERMILION_PILLAR,
            VD_UV_VERMILION_BEAM,
            radius=0.11,
            stone_base_uv=VD_UV_MARBLE_POST,
        )
    # Low white marble bench rails only on 4 diagonal edges (clean carved marble block + cornice!)
    for k in (1, 3, 5, 7):
        ang = 2.0 * math.pi * k / 8.0
        b.add_band_box(
            1.88 * math.cos(ang),
            1.88 * math.sin(ang),
            0.42,
            1.28,
            0.22,
            0.48,
            "vd_atlas",
            VD_UV_MARBLE_CORNICE,
            "vd_stone",
            rot_z=ang + math.pi * 0.5,
        )
    # Small central stone tea table & teapot inside open pavilion
    b.add_cylinder_ring(0.0, 0.0, 0.42, [(0.24, 0.0), (0.18, 0.34), (0.44, 0.44), (0.44, 0.52)], 8, "vd_atlas", VD_UV_MARBLE_POST, cap_top=True)
    b.add_cylinder_ring(0.0, 0.0, 0.94, [(0.08, 0.0), (0.11, 0.08), (0.09, 0.16), (0.04, 0.20)], 8, "walnut", UV_BRONZE_TRIM, cap_top=True)

    # Double-eave octagonal teal-slate roofs + true 8-sided octagonal upper clerestory drum + golden gourd finial
    b.add_octagonal_roof(0.0, 0.0, 2.78, 2.75, 0.88, roof_mat="vd_roof", fascia_mat="vd_atlas", fascia_uv=VD_UV_VERMILION_BEAM)
    b.add_octagonal_band(0.0, 0.0, 3.55, 1.38, 0.56, "vd_atlas", VD_UV_DOUGONG_FRIEZE, "vd_stone", rot_offset=math.pi / 8.0)
    b.add_octagonal_roof(0.0, 0.0, 4.08, 1.78, 1.15, roof_mat="vd_roof", fascia_mat="vd_atlas", fascia_uv=VD_UV_VERMILION_BEAM, with_finial=True)
    return b.finalize_object("vd_vong_van_pavilion")


def build_vd_kiem_dai_platform(bank: SectMaterialBank) -> bpy.types.Object:
    """~15.0 x 15.0 x 0.36m Flat octagonal carved white-stone platform w/ inlaid Taiji medallion & walkable steps."""
    b = SectMeshBuilder(bank)
    n = 8
    r_outer = 7.50
    z_stone_top = 0.346  # 6mm clearance under inlaid Taiji quad prevents z-fighting while staying flat walkable

    ring_bot: List[Tuple[float, float, float]] = []
    ring_top: List[Tuple[float, float, float]] = []
    for k in range(n):
        ang = 2.0 * math.pi * (k + 0.5) / n
        x, y = r_outer * math.cos(ang), r_outer * math.sin(ang)
        ring_bot.append((x, y, 0.0))
        ring_top.append((x, y, z_stone_top))

    # Tiled carved white marble cloud-scroll border rim along all 8 sides (no balustrade posts!)
    _, v0_m, _, v1_m = VD_UV_MARBLE_CORNICE
    edge_len = 2.0 * r_outer * math.sin(math.pi / n)
    u_edge = edge_len * 0.25
    for k in range(n):
        nk = (k + 1) % n
        b._emit_quad(
            [ring_bot[k], ring_bot[nk], ring_top[nk], ring_top[k]],
            [(0.0, v0_m), (u_edge, v0_m), (u_edge, v1_m), (0.0, v1_m)],
            "vd_atlas",
        )
    for k in range(n):
        nk = (k + 1) % n
        p0, p1 = ring_top[k], ring_top[nk]
        b._emit_tri(
            [(0.0, 0.0, z_stone_top), p0, p1],
            [(0.0, 0.0), (p0[0] * TILE_SCALE, p0[1] * TILE_SCALE), (p1[0] * TILE_SCALE, p1[1] * TILE_SCALE)],
            "vd_stone",
        )
        b0, b1 = ring_bot[k], ring_bot[nk]
        b._emit_tri(
            [(0.0, 0.0, 0.0), b1, b0],
            [(0.0, 0.0), (b1[0] * TILE_SCALE, b1[1] * TILE_SCALE), (b0[0] * TILE_SCALE, b0[1] * TILE_SCALE)],
            "vd_stone",
        )

    half_taiji = 4.40
    z_med = 0.352
    b._emit_quad(
        [(-half_taiji, -half_taiji, z_med), (+half_taiji, -half_taiji, z_med), (+half_taiji, +half_taiji, z_med), (-half_taiji, +half_taiji, z_med)],
        [(0.004, 0.004), (0.996, 0.004), (0.996, 0.996), (0.004, 0.996)],
        "vd_taiji",
    )

    # Flush 2-step approach stairs + carved marble cheek curbs strictly outside flat_edge_r
    flat_edge_r = r_outer * math.cos(math.pi / n) + 0.002
    # South main approach stair
    b.add_tiled_box(0.0, -flat_edge_r - 0.36, 0.0, 4.0, 0.72, 0.172, "vd_stone")
    b.add_tiled_box(0.0, -flat_edge_r - 0.18, 0.174, 4.0, 0.36, 0.170, "vd_stone")
    for side in (-1.0, 1.0):
        b.add_band_box(side * 2.12, -flat_edge_r - 0.36, 0.0, 0.24, 0.72, 0.24, "vd_atlas", VD_UV_MARBLE_BLOCK, "vd_atlas", cap_uv=VD_UV_MARBLE_BLOCK)
    # West courtyard approach stair
    b.add_tiled_box(-flat_edge_r - 0.36, 0.0, 0.0, 0.72, 4.0, 0.172, "vd_stone")
    b.add_tiled_box(-flat_edge_r - 0.18, 0.0, 0.174, 0.36, 4.0, 0.170, "vd_stone")
    for side in (-1.0, 1.0):
        b.add_band_box(-flat_edge_r - 0.36, side * 2.12, 0.0, 0.72, 0.24, 0.24, "vd_atlas", VD_UV_MARBLE_BLOCK, "vd_atlas", cap_uv=VD_UV_MARBLE_BLOCK)

    return b.finalize_object("vd_kiem_dai_platform")


def build_vd_taiji_courtyard_decal(bank: SectMaterialBank) -> bpy.types.Object:
    """8.8 x 8.8 x 0.03m Flat carved Taiji Bagua courtyard inlay matching exact medallion octagon."""
    b = SectMeshBuilder(bank)
    # Match exact opaque octagon radius of vd_taiji_medallion.png (3.231 / cos(pi/8) = 3.497m) so zero edge overhangs
    half = 4.40
    r_oct = 3.50
    n = 8
    pts_top = [(r_oct * math.cos(2 * math.pi * (k + 0.5) / n), r_oct * math.sin(2 * math.pi * (k + 0.5) / n), 0.022) for k in range(n)]
    pts_bot = [(p[0], p[1], 0.0) for p in pts_top]
    for k in range(n):
        nk = (k + 1) % n
        b._emit_quad([pts_bot[k], pts_bot[nk], pts_top[nk], pts_top[k]], [(0.0, 0.0), (0.3, 0.0), (0.3, 0.05), (0.0, 0.05)], "vd_stone")
        b._emit_tri([(0.0, 0.0, 0.022), pts_top[k], pts_top[nk]], [(0.0, 0.0), (pts_top[k][0] * TILE_SCALE, pts_top[k][1] * TILE_SCALE), (pts_top[nk][0] * TILE_SCALE, pts_top[nk][1] * TILE_SCALE)], "vd_stone")
        b._emit_tri([(0.0, 0.0, 0.0), pts_bot[nk], pts_bot[k]], [(0.0, 0.0), (pts_bot[nk][0] * TILE_SCALE, pts_bot[nk][1] * TILE_SCALE), (pts_bot[k][0] * TILE_SCALE, pts_bot[k][1] * TILE_SCALE)], "vd_stone")
    b._emit_quad(
        [(-half, -half, 0.028), (+half, -half, 0.028), (+half, +half, 0.028), (-half, +half, 0.028)],
        [(0.004, 0.004), (0.996, 0.004), (0.996, 0.996), (0.004, 0.996)],
        "vd_taiji",
    )
    return b.finalize_object("vd_taiji_courtyard_decal")


def build_vd_nam_nham_gate(bank: SectMaterialBank) -> bpy.types.Object:
    """~10.0 x 4.5 x 6.4m Wudang Nam Nham Son Mon Gatehouse (OPEN 3.80m W x 3.20m H passage)."""
    b = SectMeshBuilder(bank)
    for side in (-1.0, 1.0):
        wx = side * 3.525
        b.add_band_box(wx, 0.0, 0.0, 2.95, 3.80, 0.44, "vd_atlas", VD_UV_MARBLE_BLOCK, "vd_stone")
        b.add_band_box(wx, 0.0, 0.44, 3.00, 3.86, 0.14, "vd_atlas", VD_UV_MARBLE_CORNICE, "vd_stone")
        b.add_wall_band_box(wx, 0.0, 0.58, 2.75, 3.30, 2.72, "vd_wall", "vd_stone", v_bot=0.258, v_top=0.996)
        b.add_framed_lattice(wx, -1.67, 1.12, 1.25, 1.35, "vd_atlas", VD_UV_LATTICE_BAGUA, VD_UV_VERMILION_BEAM, "front")
        b.add_framed_lattice(wx, +1.67, 1.12, 1.25, 1.35, "vd_atlas", VD_UV_LATTICE_BAGUA, VD_UV_VERMILION_BEAM, "back")

    for sx in (-2.04, +2.04):
        for sy in (-1.82, +1.82):
            b.add_temple_pillar(
                sx, sy, 0.0, 3.30, "vd_atlas", "vd_atlas", VD_UV_VERMILION_PILLAR, VD_UV_VERMILION_BEAM,
                radius=0.14, stone_base_uv=VD_UV_MARBLE_POST,
            )
        in_x = sx - (0.14 if sx < 0 else -0.14)
        b.add_region_box(in_x, -1.05, 0.04, 0.12, 1.15, 2.85, "vd_atlas", VD_UV_LATTICE_RECT)
    for sx in (-4.82, +4.82):
        for sy in (-1.82, +1.82):
            b.add_temple_pillar(
                sx, sy, 0.58, 2.72, "vd_atlas", "vd_atlas", VD_UV_VERMILION_PILLAR, VD_UV_VERMILION_BEAM,
                radius=0.14, stone_base_uv=VD_UV_MARBLE_POST,
            )

    b.add_trim_box(0.0, 0.0, 3.24, 9.8, 3.80, 0.32, "vd_atlas", VD_UV_VERMILION_BEAM)
    b.add_band_box(0.0, 0.0, 3.56, 9.8, 3.90, 0.40, "vd_atlas", VD_UV_DOUGONG_FRIEZE, "vd_stone")
    b.add_pitched_roof(
        0.0,
        0.0,
        3.92,
        9.6,
        4.1,
        1.98,
        roof_mat="vd_roof",
        fascia_mat="vd_atlas",
        fascia_uv=VD_UV_VERMILION_BEAM,
        overhang=0.72,
        eave_flare=0.40,
        finial_kind="chiwen",
        gourd_center_finial=True,
    )
    b.add_signboard(0.0, -2.00, 3.38, 2.05, 0.56, "vd_atlas", VD_UV_VERMILION_BEAM)
    b.add_card(-2.45, -2.02, 2.40, 0.68, 0.78, "props_glow", UV_PROP_LANTERN)
    b.add_card(+2.45, -2.02, 2.40, 0.68, 0.78, "props_glow", UV_PROP_LANTERN)
    return b.finalize_object("vd_nam_nham_gate")


def _emit_vd_wall_span(b: SectMeshBuilder, length_x: float) -> None:
    b.add_wall_band_box(0.0, 0.0, 0.0, length_x, 0.72, 0.62, "vd_wall", "vd_stone", v_bot=0.004, v_top=0.246, u_per_m=0.25)
    b.add_wall_band_box(0.0, 0.0, 0.62, length_x, 0.56, 2.06, "vd_wall", "vd_stone", v_bot=0.258, v_top=0.996, u_per_m=0.25)
    b.add_pitched_roof(
        0.0,
        0.0,
        2.66,
        length_x,
        0.64,
        0.38,
        roof_mat="vd_roof",
        fascia_mat="vd_atlas",
        fascia_uv=VD_UV_VERMILION_BEAM,
        overhang_x=0.0,
        overhang_y=0.18,
        eave_flare=0.0,
        rafters=False,
        hip_roof=False,
        gable_finials=False,
    )


def build_vd_dao_wall_seg(bank: SectMaterialBank) -> bpy.types.Object:
    """8.0m x 0.72m x 3.04m Wudang ivory plaster over dark ashlar wall segment."""
    b = SectMeshBuilder(bank)
    _emit_vd_wall_span(b, 8.0)
    return b.finalize_object("vd_dao_wall_seg")


def build_vd_dao_wall_short(bank: SectMaterialBank) -> bpy.types.Object:
    """4.0m x 0.72m x 3.04m Wudang short wall segment."""
    b = SectMeshBuilder(bank)
    _emit_vd_wall_span(b, 4.0)
    return b.finalize_object("vd_dao_wall_short")


def build_vd_dao_corner_pillar(bank: SectMaterialBank) -> bpy.types.Object:
    """1.0 x 1.0 x 3.35m Wudang masonry corner pillar."""
    b = SectMeshBuilder(bank)
    b.add_wall_band_box(0.0, 0.0, 0.0, 1.00, 1.00, 0.64, "vd_wall", "vd_stone", v_bot=0.004, v_top=0.246)
    b.add_wall_band_box(0.0, 0.0, 0.64, 0.84, 0.84, 2.24, "vd_wall", "vd_stone", v_bot=0.258, v_top=0.996)
    b.add_pitched_roof(
        0.0,
        0.0,
        2.86,
        0.88,
        0.88,
        0.44,
        roof_mat="vd_roof",
        fascia_mat="vd_atlas",
        fascia_uv=VD_UV_VERMILION_BEAM,
        overhang=0.10,
        eave_flare=0.04,
        hip_pinch=0.82,
        rafters=False,
        hip_roof=True,
        gable_finials=False,
    )
    b.add_trim_box(0.0, 0.0, 3.28, 0.22, 0.22, 0.16, "alchemy", UV_ALCH_GOLD)
    return b.finalize_object("vd_dao_corner_pillar")


def build_vd_dao_gate_arch(bank: SectMaterialBank) -> bpy.types.Object:
    """6.0m span wall-matching Wudang Gate Arch (OPEN 3.20m W x 2.92m H passage)."""
    b = SectMeshBuilder(bank)
    for side in (-1.0, 1.0):
        wx = side * 2.34
        b.add_wall_band_box(wx, 0.0, 0.0, 1.32, 0.72, 0.62, "vd_wall", "vd_stone", v_bot=0.004, v_top=0.246)
        b.add_wall_band_box(wx, 0.0, 0.62, 1.32, 0.56, 2.06, "vd_wall", "vd_stone", v_bot=0.258, v_top=0.996)
        b.add_pitched_roof(
            wx,
            0.0,
            2.66,
            1.32,
            0.64,
            0.38,
            roof_mat="vd_roof",
            fascia_mat="vd_atlas",
            fascia_uv=VD_UV_VERMILION_BEAM,
            overhang_x=0.0,
            overhang_y=0.18,
            eave_flare=0.0,
            rafters=False,
            hip_roof=False,
            gable_finials=False,
        )
        b.add_temple_pillar(
            side * 1.72, -0.34, 0.0, 2.98, "vd_atlas", "vd_atlas", VD_UV_VERMILION_PILLAR, VD_UV_VERMILION_BEAM,
            radius=0.12, stone_base_uv=VD_UV_MARBLE_POST,
        )
        b.add_temple_pillar(
            side * 1.72, +0.34, 0.0, 2.98, "vd_atlas", "vd_atlas", VD_UV_VERMILION_PILLAR, VD_UV_VERMILION_BEAM,
            radius=0.12, stone_base_uv=VD_UV_MARBLE_POST,
        )

    b.add_trim_box(0.0, 0.0, 2.94, 3.70, 0.88, 0.28, "vd_atlas", VD_UV_VERMILION_BEAM)
    b.add_band_box(0.0, 0.0, 3.22, 3.70, 0.96, 0.30, "vd_atlas", VD_UV_DOUGONG_FRIEZE, "vd_stone")
    b.add_pitched_roof(
        0.0,
        0.0,
        3.50,
        3.90,
        1.55,
        0.96,
        roof_mat="vd_roof",
        fascia_mat="vd_atlas",
        fascia_uv=VD_UV_VERMILION_BEAM,
        overhang=0.48,
        eave_flare=0.26,
        finial_kind="chiwen",
        gourd_center_finial=True,
    )
    return b.finalize_object("vd_dao_gate_arch")


def build_vd_marble_balustrade(bank: SectMaterialBank) -> bpy.types.Object:
    """4.0m long x 1.06m tall Carved White Marble Balustrade segment with cloud-scroll posts."""
    b = SectMeshBuilder(bank)
    # Pure carved white marble plinth, segmented handrails between posts, cloud-scroll newel posts & panels
    b.add_band_box(0.0, 0.0, 0.0, 4.00, 0.42, 0.16, "vd_atlas", VD_UV_MARBLE_BLOCK, "vd_atlas", cap_uv=VD_UV_MARBLE_BLOCK)
    # 4 carved white marble cloud-scroll newel posts (X = -1.87, -0.62, +0.62, +1.87; total span = 4.000m)
    for px in (-1.87, -0.62, +0.62, +1.87):
        b.add_trim_box(px, 0.0, 0.16, 0.26, 0.30, 0.80, "vd_atlas", VD_UV_MARBLE_POST)
        b.add_trim_box(px, 0.0, 0.96, 0.26, 0.32, 0.10, "vd_atlas", VD_UV_MARBLE_BLOCK)
    # 3 carved white marble balustrade inset panels + segmented top handrail spans (0 overlap inside posts!)
    for cx in (-1.245, 0.0, +1.245):
        b.add_band_box(cx, 0.0, 0.16, 0.99, 0.18, 0.66, "vd_atlas", VD_UV_MARBLE_BALUSTRADE, "vd_atlas", u_per_m=0.25, cap_uv=VD_UV_MARBLE_BLOCK)
        b.add_band_box(cx, 0.0, 0.82, 0.99, 0.30, 0.12, "vd_atlas", VD_UV_MARBLE_CORNICE, "vd_atlas", cap_uv=VD_UV_MARBLE_BLOCK)
    return b.finalize_object("vd_marble_balustrade")


def build_vd_stair_balustrade(bank: SectMaterialBank) -> bpy.types.Object:
    """3.50m x 0.42m x +1.00m stepped white marble stair balustrade (6 steps, 0 Z-fighting)."""
    b = SectMeshBuilder(bank)
    n_steps = 6
    step_w = 3.50 / n_steps
    step_h = 1.00 / n_steps
    for i in range(n_steps):
        cx = -1.75 + (i + 0.5) * step_w
        z_bot = 0.0 if i == 0 else i * step_h
        z_top = (i + 1) * step_h + 0.16
        b.add_band_box(cx, 0.0, z_bot, step_w, 0.42, z_top - z_bot, "vd_atlas", VD_UV_MARBLE_BLOCK, "vd_atlas", cap_uv=VD_UV_MARBLE_BLOCK)

    # 4 cloud-scroll newel posts seated strictly inside distinct step plinth tops (0 overlap w/ bays)
    posts = [
        (-1.63, 0.16 + 1 * step_h),
        (-0.46, 0.16 + 3 * step_h),
        (+0.70, 0.16 + 5 * step_h),
        (+1.63, 0.16 + 6 * step_h),
    ]
    for px, pz in posts:
        b.add_trim_box(px, 0.0, pz, 0.24, 0.30, 0.78, "vd_atlas", VD_UV_MARBLE_POST)
        b.add_trim_box(px, 0.0, pz + 0.78, 0.26, 0.32, 0.10, "vd_atlas", VD_UV_MARBLE_BLOCK)

    # Stepped carved marble panels & cornice rails spanning strictly between post faces
    bays = [
        (-1.51, -1.045, 0.16 + 1 * step_h),
        (-1.045, -0.58, 0.16 + 2 * step_h),
        (-0.34, +0.12, 0.16 + 3 * step_h),
        (+0.12, +0.58, 0.16 + 4 * step_h),
        (+0.82, +1.165, 0.16 + 5 * step_h),
        (+1.165, +1.51, 0.16 + 6 * step_h),
    ]
    for x0, x1, pz in bays:
        span = x1 - x0
        cx = 0.5 * (x0 + x1)
        b.add_band_box(cx, 0.0, pz, span, 0.18, 0.62, "vd_atlas", VD_UV_MARBLE_BALUSTRADE, "vd_atlas", u_per_m=0.25, cap_uv=VD_UV_MARBLE_BLOCK)
        b.add_band_box(cx, 0.0, pz + 0.62, span, 0.30, 0.12, "vd_atlas", VD_UV_MARBLE_CORNICE, "vd_atlas", cap_uv=VD_UV_MARBLE_BLOCK)
    return b.finalize_object("vd_stair_balustrade")


def build_vd_stair_balustrade_5(bank: SectMaterialBank) -> bpy.types.Object:
    """3.50m x 0.42m x +1.00m stepped white marble stair balustrade (5 steps matching 5-step flights)."""
    b = SectMeshBuilder(bank)
    n_steps = 5
    step_w = 3.50 / n_steps
    step_h = 1.00 / n_steps
    for i in range(n_steps):
        cx = -1.75 + (i + 0.5) * step_w
        z_bot = 0.0 if i == 0 else i * step_h
        z_top = (i + 1) * step_h + 0.16
        b.add_band_box(cx, 0.0, z_bot, step_w, 0.42, z_top - z_bot, "vd_atlas", VD_UV_MARBLE_BLOCK, "vd_atlas", cap_uv=VD_UV_MARBLE_BLOCK)

    posts = [
        (-1.63, 0.16 + 1 * step_h),
        (-0.47, 0.16 + 2 * step_h),
        (+0.47, 0.16 + 4 * step_h),
        (+1.63, 0.16 + 5 * step_h),
    ]
    for px, pz in posts:
        b.add_trim_box(px, 0.0, pz, 0.24, 0.30, 0.78, "vd_atlas", VD_UV_MARBLE_POST)
        b.add_trim_box(px, 0.0, pz + 0.78, 0.26, 0.32, 0.10, "vd_atlas", VD_UV_MARBLE_BLOCK)

    bays = [
        (-1.51, -1.05, 0.16 + 1 * step_h),
        (-1.05, -0.59, 0.16 + 2 * step_h),
        (-0.35, +0.35, 0.16 + 3 * step_h),
        (+0.59, +1.05, 0.16 + 4 * step_h),
        (+1.05, +1.51, 0.16 + 5 * step_h),
    ]
    for x0, x1, pz in bays:
        span = x1 - x0
        cx = 0.5 * (x0 + x1)
        b.add_band_box(cx, 0.0, pz, span, 0.18, 0.62, "vd_atlas", VD_UV_MARBLE_BALUSTRADE, "vd_atlas", u_per_m=0.25, cap_uv=VD_UV_MARBLE_BLOCK)
        b.add_band_box(cx, 0.0, pz + 0.62, span, 0.30, 0.12, "vd_atlas", VD_UV_MARBLE_CORNICE, "vd_atlas", cap_uv=VD_UV_MARBLE_BLOCK)
    return b.finalize_object("vd_stair_balustrade_5")


def build_vd_bagua_censer(bank: SectMaterialBank) -> bpy.types.Object:
    """~1.50 x 1.50 x 1.80m Wudang Bronze Bagua Tripod Censer on true 8-sided octagonal white marble base."""
    b = SectMeshBuilder(bank)
    # True 8-sided carved white marble octagonal pedestal (r=0.76m -> 1.52m diameter)
    b.add_octagonal_band(0.0, 0.0, 0.0, 0.76, 0.36, "vd_atlas", VD_UV_MARBLE_BLOCK, "vd_stone", rot_offset=math.pi / 8.0)
    b.add_octagonal_band(0.0, 0.0, 0.36, 0.78, 0.12, "vd_atlas", VD_UV_MARBLE_CORNICE, "vd_stone", rot_offset=math.pi / 8.0)
    b.add_octagonal_band(0.0, 0.0, 0.48, 0.60, 0.08, "vd_atlas", VD_UV_MARBLE_BLOCK, "vd_stone", rot_offset=math.pi / 8.0)
    # 3 curved patinated bronze tripod legs
    for k in range(3):
        ang = 2.0 * math.pi * k / 3.0 - math.pi * 0.5
        lx, ly = 0.36 * math.cos(ang), 0.36 * math.sin(ang)
        b.add_oriented_cylinder((lx, ly, 0.56), (lx * 0.80, ly * 0.80, 0.90), 0.09, 0.075, 8, "walnut", UV_BRONZE_TRIM)
    # Octagonal bronze Bagua cauldron body
    b.add_cylinder_ring(
        0.0,
        0.0,
        0.82,
        [(0.28, 0.0), (0.48, 0.16), (0.50, 0.38), (0.42, 0.48), (0.48, 0.54)],
        8,
        "walnut",
        UV_BRONZE_TRIM,
        cap_bottom=True,
        cap_top=True,
    )
    for side in (-1.0, 1.0):
        b.add_oriented_cylinder((side * 0.44, 0.0, 1.14), (side * 0.56, 0.0, 1.30), 0.045, 0.04, 6, "walnut", UV_BRONZE_TRIM)
        b.add_oriented_cylinder((side * 0.56, 0.0, 1.30), (side * 0.48, 0.0, 1.46), 0.04, 0.036, 6, "walnut", UV_BRONZE_TRIM)
    # Stepped octagonal bronze lid + golden Taiji gourd finial
    b.add_cylinder_ring(
        0.0,
        0.0,
        1.36,
        [(0.40, 0.0), (0.34, 0.12), (0.22, 0.24), (0.12, 0.32)],
        8,
        "walnut",
        UV_BRONZE_TRIM,
        cap_top=True,
    )
    b.add_cylinder_ring(0.0, 0.0, 1.66, [(0.08, 0.0), (0.10, 0.07), (0.04, 0.12), (0.02, 0.16)], 8, "alchemy", UV_ALCH_GOLD)
    return b.finalize_object("vd_bagua_censer")


def build_vd_paifang_arch(bank: SectMaterialBank) -> bpy.types.Object:
    """~9.0m W x 6.4m H Limestone & Teal Wudang 3-bay Pailou (CLEAR span 4.86m x 3.88m H)."""
    b = SectMeshBuilder(bank)
    for px, h_col in ((-4.22, 3.86), (-2.72, 4.72), (+2.72, 4.72), (+4.22, 3.86)):
        b.add_band_box(px, 0.0, 0.0, 0.58, 0.86, 0.84, "vd_atlas", VD_UV_MARBLE_POST, "vd_stone")
        b.add_trim_box(px, 0.0, 0.84, 0.34, 0.34, h_col - 0.84, "vd_atlas", VD_UV_VERMILION_PILLAR)
        b.add_trim_box(px, 0.0, h_col - 0.22, 0.44, 0.44, 0.22, "vd_atlas", VD_UV_VERMILION_BEAM)

    # Central carved white limestone lintel beam (Z >= 3.88m, zero balustrade posts!)
    b.add_band_box(0.0, 0.0, 3.88, 5.60, 0.32, 0.26, "vd_atlas", VD_UV_MARBLE_CORNICE, "vd_stone")
    b.add_trim_box(0.0, 0.0, 4.50, 5.60, 0.34, 0.24, "vd_atlas", VD_UV_VERMILION_BEAM)
    b.add_signboard(0.0, 0.0, 4.12, 2.38, 0.44, "vd_atlas", VD_UV_VERMILION_BEAM)
    b.add_band_box(0.0, 0.0, 4.72, 5.50, 0.54, 0.26, "vd_atlas", VD_UV_DOUGONG_FRIEZE, "vd_stone")

    for side in (-1.0, 1.0):
        sx = side * 3.47
        b.add_trim_box(sx, 0.0, 3.30, 1.65, 0.28, 0.22, "vd_atlas", VD_UV_VERMILION_BEAM)
        b.add_trim_box(sx, 0.0, 3.66, 1.65, 0.32, 0.20, "vd_atlas", VD_UV_VERMILION_BEAM)
        b.add_pitched_roof(
            sx,
            0.0,
            3.84,
            1.75,
            0.95,
            0.80,
            roof_mat="vd_roof",
            fascia_mat="vd_atlas",
            fascia_uv=VD_UV_VERMILION_BEAM,
            overhang=0.40,
            eave_flare=0.26,
            rafters=False,
            finial_kind="chiwen",
        )

    b.add_pitched_roof(
        0.0,
        0.0,
        4.90,
        5.50,
        1.15,
        1.04,
        roof_mat="vd_roof",
        fascia_mat="vd_atlas",
        fascia_uv=VD_UV_VERMILION_BEAM,
        overhang=0.56,
        eave_flare=0.36,
        rafters=False,
        finial_kind="chiwen",
        gourd_center_finial=True,
    )
    return b.finalize_object("vd_paifang_arch")


# =============================================================================
# Core Song-Ming Compact Relay & Foothill Bandit Camp Props (cm_relay_* / cm_camp_*)
# =============================================================================

CM_UV_HEMP = uv_cell_128(2, 2, 62, 62)
CM_UV_COAT = uv_cell_128(65, 1, 127, 31)
CM_UV_MANE = uv_cell_128(65, 33, 127, 47)
CM_UV_SADDLE = uv_cell_128(65, 49, 127, 63)
CM_UV_LOG_BARK = uv_cell_128(1, 65, 63, 103)
CM_UV_HEWN = uv_cell_128(1, 105, 63, 115)
CM_UV_ROPE = uv_cell_128(1, 117, 63, 127)
CM_UV_LACQ = uv_cell_128(65, 65, 127, 91)
CM_UV_CHARRED = uv_cell_128(65, 93, 127, 111)
CM_UV_IRON = uv_cell_128(65, 113, 127, 127)
CM_UV_BANNER = (11.2 / 128.0, 1.0 - 61.8 / 64.0, 52.8 / 128.0, 1.0 - 2.2 / 64.0)
CM_UV_FLAME = (69.2 / 128.0, 1.0 - 61.8 / 64.0, 122.8 / 128.0, 1.0 - 2.2 / 64.0)


def _add_tilted_beam(
    b: SectMeshBuilder,
    p0: Tuple[float, float, float],
    p1: Tuple[float, float, float],
    hx: float,
    hy: float,
    mat_key: str,
    uv_rect: Tuple[float, float, float, float],
) -> None:
    """Emit an oriented rectangular prism along segment p0 -> p1 with 45 TPM UVs."""
    dx, dy, dz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
    length = max(1e-4, math.sqrt(dx * dx + dy * dy + dz * dz))
    ux, uy, uz = dx / length, dy / length, dz / length
    # Pick stable up vector
    ref = (0.0, 0.0, 1.0) if abs(uz) < 0.92 else (0.0, 1.0, 0.0)
    # rx = u x ref
    rx = uy * ref[2] - uz * ref[1]
    ry = uz * ref[0] - ux * ref[2]
    rz = ux * ref[1] - uy * ref[0]
    rn = max(1e-4, math.sqrt(rx * rx + ry * ry + rz * rz))
    rx, ry, rz = rx / rn, ry / rn, rz / rn
    # tx = rx x u
    tx = ry * uz - rz * uy
    ty = rz * ux - rx * uz
    tz = rx * uy - ry * ux
    ring0 = [
        (p0[0] - rx * hx - tx * hy, p0[1] - ry * hx - ty * hy, p0[2] - rz * hx - tz * hy),
        (p0[0] + rx * hx - tx * hy, p0[1] + ry * hx - ty * hy, p0[2] + rz * hx - tz * hy),
        (p0[0] + rx * hx + tx * hy, p0[1] + ry * hx + ty * hy, p0[2] + rz * hx + tz * hy),
        (p0[0] - rx * hx + tx * hy, p0[1] - ry * hx + ty * hy, p0[2] - rz * hx + tz * hy),
    ]
    ring1 = [
        (p1[0] - rx * hx - tx * hy, p1[1] - ry * hx - ty * hy, p1[2] - rz * hx - tz * hy),
        (p1[0] + rx * hx - tx * hy, p1[1] + ry * hx - ty * hy, p1[2] + rz * hx - tz * hy),
        (p1[0] + rx * hx + tx * hy, p1[1] + ry * hx + ty * hy, p1[2] + rz * hx + tz * hy),
        (p1[0] - rx * hx + tx * hy, p1[1] - ry * hx + ty * hy, p1[2] - rz * hx + tz * hy),
    ]
    u0, v0, u1, v1 = uv_rect
    du, dv = u1 - u0, v1 - v0
    tsize = float(b.bank.tex_size(mat_key))
    uc, vc = 0.5 * (u0 + u1), 0.5 * (v0 + v1)
    rv = min(dv, max(0.02 * dv, length * TARGET_TPM / tsize))
    ru_x = min(du, max(0.02 * du, (2.0 * hx) * TARGET_TPM / tsize))
    ru_y = min(du, max(0.02 * du, (2.0 * hy) * TARGET_TPM / tsize))
    sv0, sv1 = vc - 0.5 * rv, vc + 0.5 * rv
    for k, w_ru in ((0, ru_x), (1, ru_y), (2, ru_x), (3, ru_y)):
        nk = (k + 1) % 4
        su0, su1 = uc - 0.5 * w_ru, uc + 0.5 * w_ru
        b._emit_quad([ring0[k], ring0[nk], ring1[nk], ring1[k]], [(su0, sv0), (su1, sv0), (su1, sv1), (su0, sv1)], mat_key)
    su0, su1 = uc - 0.5 * ru_x, uc + 0.5 * ru_x
    cv0, cv1 = vc - 0.5 * min(dv, max(0.02 * dv, 2.0 * hy * TARGET_TPM / tsize)), vc + 0.5 * min(dv, max(0.02 * dv, 2.0 * hy * TARGET_TPM / tsize))
    b._emit_quad([ring0[3], ring0[2], ring0[1], ring0[0]], [(su0, cv0), (su1, cv0), (su1, cv1), (su0, cv1)], mat_key)
    b._emit_quad([ring1[0], ring1[1], ring1[2], ring1[3]], [(su0, cv0), (su1, cv0), (su1, cv1), (su0, cv1)], mat_key)


def build_cm_relay_horse(bank: SectMaterialBank) -> bpy.types.Object:
    """Song-Ming post-relay chestnut horse hitched to a compact tie post (~1.1x2.1x1.64m)."""
    b = SectMeshBuilder(bank)
    # Grounded hitching wooden post in front-left (-Y/+X side), horse standing south (-Y facing)
    b.add_tiled_box(-0.34, -0.78, 0.0, 0.24, 0.24, 0.08, "seawall")
    b.add_tiled_box(-0.34, -0.78, 0.08, 0.14, 0.14, 0.96, "walnut")
    b.add_trim_box(-0.34, -0.78, 0.94, 0.18, 0.18, 0.08, "cm_surface", CM_UV_IRON)
    # 4 legs grounded cleanly at Z=0 + hooves
    for lx in (-0.19, +0.19):
        for ly in (-0.42, +0.44):
            b.add_trim_box(lx, ly, 0.0, 0.13, 0.13, 0.11, "cm_surface", CM_UV_MANE)
            b.add_trim_box(lx, ly, 0.11, 0.11, 0.11, 0.65, "cm_surface", CM_UV_COAT)
    # Barrel torso + chest + haunch
    b.add_trim_box(0.0, 0.02, 0.72, 0.52, 1.24, 0.48, "cm_surface", CM_UV_COAT)
    b.add_trim_box(0.0, -0.44, 0.78, 0.48, 0.36, 0.44, "cm_surface", CM_UV_COAT)
    # Courier crimson/gold leather saddle + twin dispatch saddlebags
    b.add_trim_box(0.0, 0.02, 1.16, 0.56, 0.48, 0.12, "cm_surface", CM_UV_SADDLE)
    b.add_trim_box(0.0, 0.20, 1.24, 0.48, 0.12, 0.10, "cm_surface", CM_UV_SADDLE)
    for sx in (-0.28, +0.28):
        b.add_trim_box(sx, 0.14, 0.88, 0.14, 0.34, 0.28, "cm_surface", CM_UV_SADDLE)
    # Arched neck, head, muzzle, ears, crest mane
    _add_tilted_beam(b, (0.0, -0.42, 1.02), (0.0, -0.76, 1.48), 0.15, 0.18, "cm_surface", CM_UV_COAT)
    _add_tilted_beam(b, (0.0, -0.30, 1.14), (0.0, -0.66, 1.56), 0.06, 0.10, "cm_surface", CM_UV_MANE)
    _add_tilted_beam(b, (0.0, -0.74, 1.48), (0.0, -1.04, 1.28), 0.12, 0.14, "cm_surface", CM_UV_COAT)
    for ex in (-0.09, +0.09):
        b.add_trim_box(ex, -0.74, 1.54, 0.05, 0.05, 0.12, "cm_surface", CM_UV_COAT)
    # Flowing dark mane crest & tail
    _add_tilted_beam(b, (0.0, 0.60, 1.12), (0.0, 0.86, 0.48), 0.07, 0.08, "cm_surface", CM_UV_MANE)
    # Bridle strap + hitching rope connecting muzzle to hitch post ring
    b.add_trim_box(0.0, -0.92, 1.32, 0.26, 0.06, 0.06, "cm_surface", CM_UV_SADDLE)
    _add_tilted_beam(b, (-0.12, -0.96, 1.30), (-0.34, -0.78, 0.90), 0.025, 0.025, "cm_surface", CM_UV_ROPE)
    return b.finalize_object("cm_relay_horse")


def _emit_wooden_wheel(
    b: SectMeshBuilder, cx: float, cy: float, cz: float, radius: float, width: float
) -> None:
    """Emit grounded octagonal wooden spoked wheel aligned in Y-Z plane (rolls along Y)."""
    n_seg = 10
    ir = radius * 0.78
    for i in range(n_seg):
        a0 = (2.0 * math.pi * i) / n_seg
        a1 = (2.0 * math.pi * (i + 1)) / n_seg
        am = 0.5 * (a0 + a1)
        p0 = (cx, cy + math.cos(a0) * radius * 0.90, cz + math.sin(a0) * radius * 0.90)
        p1 = (cx, cy + math.cos(a1) * radius * 0.90, cz + math.sin(a1) * radius * 0.90)
        _add_tilted_beam(b, p0, p1, width * 0.5, 0.075, "cm_surface", CM_UV_IRON)
        if i % 2 == 0:
            ps = (cx, cy + math.cos(am) * ir, cz + math.sin(am) * ir)
            _add_tilted_beam(b, (cx, cy, cz), ps, width * 0.32, 0.032, "walnut", (0.05, 0.05, 0.95, 0.95))
    b.add_trim_box(cx, cy, cz - 0.11, width * 1.45, 0.22, 0.22, "cm_surface", CM_UV_IRON)


def build_cm_relay_carriage(bank: SectMaterialBank) -> bpy.types.Object:
    """Compact Song-Ming Wuxia covered courier horse carriage (~1.8x2.8x2.15m)."""
    b = SectMeshBuilder(bank)
    w_r = 0.44
    # Twin rear wheels grounded cleanly at Z=0
    _emit_wooden_wheel(b, -0.80, +0.26, w_r + 0.012, w_r, 0.10)
    _emit_wooden_wheel(b, +0.80, +0.26, w_r + 0.012, w_r, 0.10)
    # Axle & chassis floorboards
    b.add_tiled_box(0.0, +0.26, w_r - 0.05, 1.72, 0.12, 0.12, "walnut")
    b.add_tiled_box(0.0, +0.24, w_r + 0.08, 1.38, 1.88, 0.12, "wood")
    # Forward twin pulling shafts sloping lightly down to resting brace
    for sx in (-0.42, +0.42):
        _add_tilted_beam(b, (sx, -0.62, w_r + 0.10), (sx, -1.55, 0.36), 0.055, 0.055, "walnut", (0.05, 0.05, 0.95, 0.95))
    b.add_tiled_box(0.0, -1.48, 0.32, 0.96, 0.08, 0.08, "walnut")
    # Resting front prop-leg so unhitched shafts stay off mud cleanly at Z=0
    b.add_tiled_box(0.0, -1.25, 0.0, 0.10, 0.10, 0.38, "walnut")
    # Lacquered vermilion/gold lower cabin walls + rear luggage chest
    z_bed = w_r + 0.20
    b.add_trim_box(-0.66, +0.34, z_bed, 0.09, 1.56, 0.56, "cm_surface", CM_UV_LACQ)
    b.add_trim_box(+0.66, +0.34, z_bed, 0.09, 1.56, 0.56, "cm_surface", CM_UV_LACQ)
    b.add_trim_box(0.0, +1.08, z_bed, 1.38, 0.09, 0.56, "cm_surface", CM_UV_LACQ)
    b.add_trim_box(0.0, -0.44, z_bed, 1.36, 0.09, 0.38, "cm_surface", CM_UV_LACQ)
    # Coachman driver seat plank
    b.add_tiled_box(0.0, -0.62, z_bed + 0.22, 1.24, 0.36, 0.09, "wood")
    # Corner timber uprights supporting arched hemp canopy top
    for px in (-0.64, +0.64):
        for py in (-0.38, +0.34, +1.06):
            b.add_tiled_box(px, py, z_bed + 0.56, 0.09, 0.09, 0.62, "walnut")
    # Arched Song-Ming hemp burlap canopy roof (pitched sides + crown cap)
    z_eave = z_bed + 1.12
    z_peak = z_bed + 1.48
    u0, v0, u1, v1 = CM_UV_HEMP
    c_uv = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    # Left & Right sloped roof planes
    b._emit_quad([(-0.74, -0.46, z_eave), (-0.74, +1.14, z_eave), (-0.30, +1.14, z_peak - 0.08), (-0.30, -0.46, z_peak - 0.08)], c_uv, "cm_surface")
    b._emit_quad([(+0.74, +1.14, z_eave), (+0.74, -0.46, z_eave), (+0.30, -0.46, z_peak - 0.08), (+0.30, +1.14, z_peak - 0.08)], c_uv, "cm_surface")
    b._emit_quad([(-0.30, -0.46, z_peak - 0.08), (-0.30, +1.14, z_peak - 0.08), (+0.30, +1.14, z_peak - 0.08), (+0.30, -0.46, z_peak - 0.08)], c_uv, "cm_surface")
    # Undersides & gable end tympanum
    b._emit_quad([(-0.30, -0.46, z_peak - 0.08), (-0.30, +1.14, z_peak - 0.08), (-0.74, +1.14, z_eave), (-0.74, -0.46, z_eave)], c_uv, "cm_surface")
    b._emit_quad([(+0.30, +1.14, z_peak - 0.08), (+0.30, -0.46, z_peak - 0.08), (+0.74, -0.46, z_eave), (+0.74, +1.14, z_eave)], c_uv, "cm_surface")
    b.add_trim_box(0.0, +0.34, z_eave - 0.04, 1.38, 1.56, 0.08, "walnut", (0.05, 0.05, 0.95, 0.95))
    # Rear luggage box strapped to tailboard
    b.add_tiled_box(0.0, +1.28, z_bed + 0.06, 0.86, 0.34, 0.42, "walnut")
    return b.finalize_object("cm_relay_carriage")


def build_cm_relay_signpost(bank: SectMaterialBank) -> bpy.types.Object:
    """Song-Ming Dich Tram post with carved wooden sign board + hanging swallowtail pennant."""
    b = SectMeshBuilder(bank)
    # Bevelled stone anchor plinth grounded at Z=0
    b.add_tiled_box(0.0, 0.0, 0.0, 0.62, 0.62, 0.18, "seawall")
    b.add_tiled_box(0.0, 0.0, 0.18, 0.42, 0.42, 0.14, "seawall")
    # Main walnut vertical post + top rain-cap finial
    b.add_tiled_box(0.0, 0.0, 0.32, 0.18, 0.18, 2.22, "walnut")
    b.add_tiled_box(0.0, 0.0, 2.52, 0.30, 0.30, 0.10, "walnut")
    # Horizontal cross-arm extending East (+X) + carved signboard plaque
    b.add_tiled_box(+0.42, 0.0, 2.26, 0.96, 0.11, 0.11, "walnut")
    _add_tilted_beam(b, (+0.04, 0.0, 1.88), (+0.48, 0.0, 2.28), 0.045, 0.045, "walnut", (0.05, 0.05, 0.95, 0.95))
    b.add_tiled_box(0.0, -0.13, 1.48, 0.56, 0.06, 0.32, "wood")
    # Alpha-clipped double-sided crimson & gold Dich Tram pennant hanging from cross-arm
    u0, v0, u1, v1 = CM_UV_BANNER
    b._emit_quad(
        [(+0.24, 0.0, 1.02), (+0.86, 0.0, 1.02), (+0.86, 0.0, 2.24), (+0.24, 0.0, 2.24)],
        [(u0, v0), (u1, v0), (u1, v1), (u0, v1)],
        "cm_cutout",
    )
    return b.finalize_object("cm_relay_signpost")


def build_cm_camp_tent(bank: SectMaterialBank) -> bpy.types.Object:
    """Rough Luc Lam bandit hemp canvas encampment tent (~2.8x2.4x2.25m, open South entry)."""
    b = SectMeshBuilder(bank)
    # 4 corner anchor stones + vertical timber corner posts
    for sx in (-1.28, +1.28):
        for sy in (-1.08, +1.08):
            b.add_tiled_box(sx, sy, 0.0, 0.30, 0.30, 0.16, "seawall")
            b.add_tiled_box(sx, sy, 0.16, 0.12, 0.12, 0.92, "walnut")
    # Front & rear A-frame ridge uprights + ridge beam
    for sy in (-1.08, +1.08):
        b.add_tiled_box(0.0, sy, 0.0, 0.14, 0.14, 2.18, "walnut")
    b.add_tiled_box(0.0, 0.0, 2.12, 0.14, 2.48, 0.14, "walnut")
    # Taut hemp canvas sloped roof panels (left & right slopes)
    u0, v0, u1, v1 = CM_UV_HEMP
    c_uv = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    z_e, z_p = 1.02, 2.20
    b._emit_quad([(-1.38, -1.18, z_e), (-1.38, +1.18, z_e), (0.0, +1.18, z_p), (0.0, -1.18, z_p)], c_uv, "cm_surface")
    b._emit_quad([(0.0, -1.18, z_p), (0.0, +1.18, z_p), (-1.38, +1.18, z_e), (-1.38, -1.18, z_e)], c_uv, "cm_surface")
    b._emit_quad([(+1.38, +1.18, z_e), (+1.38, -1.18, z_e), (0.0, -1.18, z_p), (0.0, +1.18, z_p)], c_uv, "cm_surface")
    b._emit_quad([(0.0, +1.18, z_p), (0.0, -1.18, z_p), (+1.38, -1.18, z_e), (+1.38, +1.18, z_e)], c_uv, "cm_surface")
    # Sloped side canvas skirts (west & east walls anchored to ground)
    b._emit_quad([(-1.34, -1.12, 0.0), (-1.34, +1.12, 0.0), (-1.38, +1.18, z_e), (-1.38, -1.18, z_e)], c_uv, "cm_surface")
    b._emit_quad([(-1.38, -1.18, z_e), (-1.38, +1.18, z_e), (-1.34, +1.12, 0.0), (-1.34, -1.12, 0.0)], c_uv, "cm_surface")
    b._emit_quad([(+1.34, +1.12, 0.0), (+1.34, -1.12, 0.0), (+1.38, -1.18, z_e), (+1.38, +1.18, z_e)], c_uv, "cm_surface")
    b._emit_quad([(+1.38, +1.18, z_e), (+1.38, -1.18, z_e), (+1.34, -1.12, 0.0), (+1.34, +1.12, 0.0)], c_uv, "cm_surface")
    # Back canvas wall (+Y North side closed cleanly)
    b._emit_quad([(+1.34, +1.12, 0.0), (-1.34, +1.12, 0.0), (-1.38, +1.12, z_e), (+1.38, +1.12, z_e)], c_uv, "cm_surface")
    b._emit_tri(
        [(+1.38, +1.12, z_e), (-1.38, +1.12, z_e), (0.0, +1.12, z_p)],
        [(u0, v0), (u1, v0), (0.5 * (u0 + u1), v1)],
        "cm_surface",
    )
    # Interior supply crate & bedroll pallet (gives rich readable camp silhouette!)
    b.add_tiled_box(-0.56, +0.38, 0.0, 0.66, 0.56, 0.48, "wood")
    b.add_tiled_box(+0.48, +0.34, 0.0, 0.72, 1.18, 0.16, "walnut")
    return b.finalize_object("cm_camp_tent")


def _emit_spike_tip(
    b: SectMeshBuilder, cx: float, cy: float, z_base: float, hr: float, tip_h: float
) -> None:
    u0, v0, u1, v1 = CM_UV_HEWN
    um = 0.5 * (u0 + u1)
    apex = (cx, cy, z_base + tip_h)
    pts = [(cx - hr, cy - hr, z_base), (cx + hr, cy - hr, z_base), (cx + hr, cy + hr, z_base), (cx - hr, cy + hr, z_base)]
    for k in range(4):
        b._emit_tri([pts[k], pts[(k + 1) % 4], apex], [(u0, v0), (u1, v0), (um, v1)], "cm_surface")


def build_cm_camp_palisade(bank: SectMaterialBank) -> bpy.types.Object:
    """Sharpened wooden log palisade fence segment (~3.2x0.55x1.88m)."""
    b = SectMeshBuilder(bank)
    heights = [1.34, 1.56, 1.44, 1.64, 1.48, 1.58, 1.40, 1.54, 1.36]
    xs = [-1.44 + i * 0.36 for i in range(9)]
    # Horizontal timber rails & rope lashing bands
    for rz in (0.42, 1.06):
        b.add_tiled_box(0.0, -0.15, rz, 3.24, 0.09, 0.13, "walnut")
        b.add_tiled_box(0.0, +0.15, rz, 3.24, 0.09, 0.13, "walnut")
    for x, h in zip(xs, heights):
        b.add_trim_box(x, 0.0, 0.0, 0.25, 0.25, h, "cm_surface", CM_UV_LOG_BARK)
        _emit_spike_tip(b, x, 0.0, h, 0.125, 0.28)
        b.add_trim_box(x, 0.0, 0.39, 0.29, 0.35, 0.16, "cm_surface", CM_UV_ROPE)
        b.add_trim_box(x, 0.0, 1.03, 0.29, 0.35, 0.16, "cm_surface", CM_UV_ROPE)
    return b.finalize_object("cm_camp_palisade")


def build_cm_camp_campfire(bank: SectMaterialBank) -> bpy.types.Object:
    """Stone-ring camp hearth with charred crossed firewood & glowing crossed flame sprites (~1.42x1.42x1.12m)."""
    b = SectMeshBuilder(bank)
    # Dark ash & cinder mound bed inside ring
    b.add_tiled_box(0.0, 0.0, 0.0, 0.92, 0.92, 0.09, "soil")
    # 8-stone perimeter hearth ring grounded at Z=0
    n_stones = 8
    for i in range(n_stones):
        ang = (2.0 * math.pi * i) / n_stones + 0.18
        rx = math.cos(ang) * 0.56
        ry = math.sin(ang) * 0.56
        sw = 0.28 + (i % 2) * 0.05
        sh = 0.18 + (i % 3) * 0.03
        b.add_tiled_box(rx, ry, 0.0, sw, 0.26, sh, "seawall", rot_z=ang)
    # 4 crisscrossed charred firewood logs inclined toward flame center
    for i in range(4):
        ang = (2.0 * math.pi * i) / 4.0 + 0.40
        p0 = (math.cos(ang) * 0.44, math.sin(ang) * 0.44, 0.07)
        p1 = (-math.cos(ang) * 0.14, -math.sin(ang) * 0.14, 0.28)
        _add_tilted_beam(b, p0, p1, 0.065, 0.065, "cm_surface", CM_UV_CHARRED)
    # Crossed double-sided emissive flame cards rising warmly from hearth
    u0, v0, u1, v1 = CM_UV_FLAME
    r_f = 0.46
    for ang in (0.35, 0.35 + math.pi * 0.5):
        cx, sy = math.cos(ang) * r_f, math.sin(ang) * r_f
        b._emit_quad([(-cx, -sy, 0.12), (cx, sy, 0.12), (cx, sy, 1.12), (-cx, -sy, 1.12)], [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], "cm_flame_glow")
    return b.finalize_object("cm_camp_campfire")


# ==============================================================================
# AUTOMATED GEOMETRY / GATE PASSAGE AUDIT & CONTACT SHEET RENDERING
# ==============================================================================
PASSAGE_CLEARANCE_CHECKS: Dict[str, Tuple[float, float]] = {
    "tl_son_mon_gate.glb": (3.40, 3.00),
    "tl_temple_gate_arch.glb": (3.00, 2.80),
    "tl_paifang_arch.glb": (4.60, 3.60),
    "vd_nam_nham_gate.glb": (3.40, 3.00),
    "vd_dao_gate_arch.glb": (3.00, 2.80),
    "vd_paifang_arch.glb": (4.60, 3.60),
}


def inspect_exported_glb(glb_path: Path, passage_req: Optional[Tuple[float, float]] = None) -> Dict[str, Any]:
    raw = glb_path.read_bytes()
    json_len, _ = struct.unpack_from("<II", raw, 12)
    gltf = json.loads(raw[20 : 20 + json_len].decode("utf-8"))
    bin_off = 20 + json_len + 8
    bin_data = raw[bin_off:] if bin_off <= len(raw) else b""

    images = gltf.get("images", [])
    embedded_count = sum(1 for im in images if "bufferView" in im)
    uris = [str(im.get("uri", "")) for im in images]
    missing_tex = [u for u in uris if not (glb_path.parent / u).resolve().exists()]

    xs: List[float] = []
    ys: List[float] = []
    zs: List[float] = []
    all_verts: List[Tuple[float, float, float]] = []
    all_tris: List[Tuple[Tuple[float, float, float], Tuple[float, float, float], Tuple[float, float, float]]] = []

    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            attrs = prim.get("attributes", {})
            if "POSITION" not in attrs:
                continue
            acc = gltf["accessors"][attrs["POSITION"]]
            bv = gltf["bufferViews"][acc["bufferView"]]
            off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            stride = bv.get("byteStride", 12)
            pts: List[Tuple[float, float, float]] = []
            for i in range(int(acc["count"])):
                px, py, pz = struct.unpack_from("<fff", bin_data, off + i * stride)
                pts.append((px, py, pz))
                xs.append(px)
                ys.append(py)
                zs.append(pz)
                all_verts.append((px, py, pz))
            if "indices" in prim:
                iacc = gltf["accessors"][prim["indices"]]
                ibv = gltf["bufferViews"][iacc["bufferView"]]
                ioff = ibv.get("byteOffset", 0) + iacc.get("byteOffset", 0)
                icnt = int(iacc["count"])
                ifmt = {5121: "<B", 5123: "<H", 5125: "<I"}[iacc["componentType"]]
                istep = struct.calcsize(ifmt)
                idxs = [struct.unpack_from(ifmt, bin_data, ioff + k * istep)[0] for k in range(icnt)]
            else:
                idxs = list(range(len(pts)))
            for t in range(0, len(idxs) - 2, 3):
                all_tris.append((pts[idxs[t]], pts[idxs[t + 1]], pts[idxs[t + 2]]))

    min_y_gltf = round(min(ys), 4) if ys else 0.0
    dims_gltf = [
        round(max(xs) - min(xs), 3) if xs else 0.0,
        round(max(ys) - min(ys), 3) if ys else 0.0,
        round(max(zs) - min(zs), 3) if zs else 0.0,
    ]

    passage_clear = None
    if passage_req is not None:
        req_w, req_h = passage_req
        half_w = req_w * 0.5
        blocking = 0
        # 1) Dense Z-raycast across the required passage box (catches full-span horizontal beams too!)
        y_lo, y_hi = 0.05, req_h - 0.02
        for ix in range(25):
            rx = (-half_w + 0.02) + (2.0 * half_w - 0.04) * ix / 24.0
            for iy in range(21):
                ry = y_lo + (y_hi - y_lo) * iy / 20.0
                for a, b_pt, c in all_tris:
                    ax, ay = a[0], a[1]
                    bx, by = b_pt[0], b_pt[1]
                    cx_p, cy_p = c[0], c[1]
                    if abs((bx - ax) * (cy_p - ay) - (by - ay) * (cx_p - ax)) <= 1e-7:
                        continue
                    d0 = (bx - ax) * (ry - ay) - (by - ay) * (rx - ax)
                    d1 = (cx_p - bx) * (ry - by) - (cy_p - by) * (rx - bx)
                    d2 = (ax - cx_p) * (ry - cy_p) - (ay - cy_p) * (rx - cx_p)
                    if (d0 >= -1e-6 and d1 >= -1e-6 and d2 >= -1e-6) or (d0 <= 1e-6 and d1 <= 1e-6 and d2 <= 1e-6):
                        blocking += 1
                        break
        # 2) Sample barycentric points across triangles to measure true minimum clear width & height
        min_half_w = 999.0
        min_lintel_h = 999.0
        for a, b_pt, c in all_tris:
            for u_w in (0.0, 0.25, 0.5, 0.75, 1.0):
                for v_w in (0.0, 0.25, 0.5, 0.75, 1.0):
                    if u_w + v_w > 1.0001:
                        continue
                    w0 = 1.0 - u_w - v_w
                    px = w0 * a[0] + u_w * b_pt[0] + v_w * c[0]
                    py = w0 * a[1] + u_w * b_pt[1] + v_w * c[1]
                    if 0.05 < py < req_h - 0.02 and abs(px) > 0.05:
                        min_half_w = min(min_half_w, abs(px))
                    if abs(px) < half_w - 0.05 and py > 0.30:
                        min_lintel_h = min(min_lintel_h, py)
        clear_w = round(2.0 * min_half_w, 3) if min_half_w < 900.0 else 0.0
        clear_h = round(min_lintel_h, 3) if min_lintel_h < 900.0 else 0.0
        passage_clear = {"clear_w_m": clear_w, "clear_h_m": clear_h, "blocking_tris": blocking}

    return {
        "bytes": glb_path.stat().st_size,
        "embedded_images": embedded_count,
        "uris": uris,
        "missing_textures": missing_tex,
        "gltf_dims_whd": dims_gltf,
        "gltf_min_y": min_y_gltf,
        "passage": passage_clear,
    }


def _read_png_info(png_path: Path) -> Tuple[List[int], str]:
    hdr = png_path.read_bytes()[:32]
    w, h = struct.unpack(">II", hdr[16:24])
    color_type = hdr[25]
    mode = "RGBA" if color_type == 6 else "RGB"
    return [int(w), int(h)], mode


def sync_kit_manifest(new_mesh_records: List[Dict[str, Any]]) -> None:
    """Update core_song_ming/kit_manifest.json while preserving ALL existing cm_*/dtd_*/gh_* entries."""
    data = json.loads(KIT_MANIFEST_PATH.read_text(encoding="utf-8"))
    sect_tex_names = {
        "tl_amber_glazed_tiles.png",
        "tl_ochre_temple_wall.png",
        "tl_temple_flagstone.png",
        "tl_crimson_hall_atlas.png",
        "tl_mountain_dirt_grass.png",
        "vd_emerald_glazed_tiles.png",
        "vd_taoist_wall.png",
        "vd_courtyard_stone.png",
        "vd_sanctuary_atlas.png",
        "vd_taiji_medallion.png",
        "cm_cloud_bank_layer.png",
        "cm_camp_relay_surface.png",
        "cm_camp_relay_cutouts.png",
        "cm_camp_relay_emissive.png",
    }
    existing_textures = [t for t in data.get("textures", []) if str(t.get("name", "")) not in sect_tex_names]
    replaced_names = {r["name"] for r in new_mesh_records}
    if len(replaced_names) >= 20:
        existing_meshes = [
            m
            for m in data.get("meshes", [])
            if not (
                str(m.get("name", "")).startswith("tl_")
                or str(m.get("name", "")).startswith("vd_")
                or m.get("name") in replaced_names
            )
        ]
    else:
        existing_meshes = [m for m in data.get("meshes", []) if m.get("name") not in replaced_names]

    sect_tex_records: List[Dict[str, Any]] = []
    for tname in sorted(sect_tex_names):
        p = TEX_DIR / tname
        if not p.exists():
            continue
        dims, mode = _read_png_info(p)
        cat = "atlas" if ("atlas" in tname or "medallion" in tname or "cloud" in tname) else "surface"
        sect_tex_records.append(
            {
                "name": tname,
                "path": f"textures/{tname}",
                "dims_px": dims,
                "mode": mode,
                "category": cat,
                "file_kb": round(p.stat().st_size / 1024.0, 2),
                "reusable_12maps": True,
            }
        )

    merged_textures = sorted(existing_textures + sect_tex_records, key=lambda r: r["name"])
    merged_meshes = sorted(existing_meshes + new_mesh_records, key=lambda r: r["name"])

    data["textures"] = merged_textures
    data["meshes"] = merged_meshes
    data["summary"] = {
        "texturesCount": len(merged_textures),
        "meshesCount": len(merged_meshes),
        "totalTris": sum(int(m.get("tris", 0)) for m in merged_meshes),
        "totalMeshKB": round(sum(float(m.get("file_kb", 0.0)) for m in merged_meshes), 2),
        "totalTextureKB": round(sum(float(t.get("file_kb", 0.0)) for t in merged_textures), 2),
        "reusableMeshesCount": sum(1 for m in merged_meshes if m.get("reusable_12maps", True)),
    }
    KIT_MANIFEST_PATH.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print(f"Synced kit_manifest.json: textures={len(merged_textures)}, meshes={len(merged_meshes)}")


def render_proof_contact_sheet(
    builders: Sequence[Tuple[str, str, Callable[[SectMaterialBank], bpy.types.Object]]],
    out_path: Path,
) -> None:
    """Render an isometric/3-4 proof sheet of ALL tl_* and vd_* GLBs in Blender EEVEE."""
    tmp_dir = out_path.parent / "_stage3a_cells"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    cell_w, cell_h = 360, 270
    labels: List[str] = []

    for fname, _cat, fn in builders:
        clear_scene()
        bank = SectMaterialBank()
        obj = fn(bank)

        # Compute world bounding box & center for crisp framing
        verts_w = [obj.matrix_world @ v.co for v in obj.data.vertices]
        xs = [v.x for v in verts_w]
        ys = [v.y for v in verts_w]
        zs = [v.z for v in verts_w]
        cx = 0.5 * (min(xs) + max(xs))
        cy = 0.5 * (min(ys) + max(ys))
        cz = 0.5 * (min(zs) + max(zs))
        span = max(max(xs) - min(xs), max(ys) - min(ys), (max(zs) - min(zs)) * 1.45, 1.4)

        # Configure soft neutral studio world + warm key sun + fill bounce
        scene = bpy.context.scene
        scene.render.engine = "BLENDER_EEVEE"
        scene.render.resolution_x = cell_w
        scene.render.resolution_y = cell_h
        scene.render.resolution_percentage = 100
        scene.render.image_settings.file_format = "PNG"
        scene.view_settings.view_transform = "Standard"

        world = bpy.data.worlds.new("ProofWorld")
        scene.world = world
        world.use_nodes = True
        bg = world.node_tree.nodes.get("Background")
        if bg is not None:
            bg.inputs[0].default_value = (0.20, 0.24, 0.28, 1.0)
            bg.inputs[1].default_value = 1.05

        sun_data = bpy.data.lights.new(name="KeySun", type="SUN")
        sun_data.energy = 2.6
        sun_data.color = (1.0, 0.96, 0.88)
        sun_obj = bpy.data.objects.new("KeySun", sun_data)
        sun_obj.rotation_euler = Euler((math.radians(48.0), math.radians(15.0), math.radians(-32.0)), "XYZ")
        scene.collection.objects.link(sun_obj)

        fill_data = bpy.data.lights.new(name="FillSun", type="SUN")
        fill_data.energy = 1.15
        fill_data.color = (0.78, 0.88, 1.0)
        fill_obj = bpy.data.objects.new("FillSun", fill_data)
        fill_obj.rotation_euler = Euler((math.radians(58.0), 0.0, math.radians(135.0)), "XYZ")
        scene.collection.objects.link(fill_obj)

        # Isometric 3/4 view looking from South-East toward -Y front facade (+X,+Z visible)
        cam_data = bpy.data.cameras.new("ProofCam")
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = span * 1.24
        cam_data.clip_start = 0.1
        cam_data.clip_end = 200.0
        cam_obj = bpy.data.objects.new("ProofCam", cam_data)
        dist = max(22.0, span * 2.5)
        yaw = math.radians(24.0)
        pitch = math.radians(24.0)
        cam_pos = Vector((
            cx + dist * math.sin(yaw) * math.cos(pitch),
            cy - dist * math.cos(yaw) * math.cos(pitch),
            cz + dist * math.sin(pitch),
        ))
        cam_obj.location = cam_pos
        direction = Vector((cx, cy, cz)) - cam_pos
        cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(cam_obj)
        scene.camera = cam_obj

        label = fname[:-4]
        cell_path = tmp_dir / f"{label}.png"
        scene.render.filepath = str(cell_path)
        bpy.ops.render.render(write_still=True)
        labels.append(label)

    py_exe = shutil.which("python") or "python"
    stitch_code = (
        "import json, sys\n"
        "from pathlib import Path\n"
        "from PIL import Image, ImageDraw\n"
        "tmp_dir = Path(sys.argv[1])\n"
        "out_path = Path(sys.argv[2])\n"
        "labels = json.loads(sys.argv[3])\n"
        "cell_w, cell_h, hdr_h, cols = 360, 270, 26, 4\n"
        "rows = (len(labels) + cols - 1) // cols\n"
        "sheet = Image.new('RGB', (cols * cell_w, rows * (cell_h + hdr_h)), (28, 32, 38))\n"
        "draw = ImageDraw.Draw(sheet)\n"
        "for idx, label in enumerate(labels):\n"
        "    r, c = idx // cols, idx % cols\n"
        "    ox, oy = c * cell_w, r * (cell_h + hdr_h)\n"
        "    img = Image.open(tmp_dir / (label + '.png')).convert('RGB')\n"
        "    sheet.paste(img, (ox, oy + hdr_h))\n"
        "    bar_col = (118, 42, 34) if label.startswith('tl_') else (36, 76, 92)\n"
        "    draw.rectangle([ox, oy, ox + cell_w - 1, oy + hdr_h - 1], fill=bar_col)\n"
        "    draw.rectangle([ox, oy, ox + cell_w - 1, oy + cell_h + hdr_h - 1], outline=(82, 90, 102), width=1)\n"
        "    draw.text((ox + 8, oy + 7), label, fill=(246, 240, 224))\n"
        "out_path.parent.mkdir(parents=True, exist_ok=True)\n"
        "sheet.save(out_path, format='PNG')\n"
        "print(f'Wrote proof contact sheet: {out_path} ({sheet.width}x{sheet.height}, {len(labels)} GLBs)')\n"
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([py_exe, "-c", stitch_code, str(tmp_dir), str(out_path), json.dumps(labels)], check=True)


def get_sect_builders() -> List[Tuple[str, str, Callable[[SectMaterialBank], bpy.types.Object]]]:
    return [
        # Shaolin kit (15 GLBs)
        ("tl_dai_hung_bao_dien.glb", "building", build_tl_dai_hung_bao_dien),
        ("tl_tang_kinh_cac.glb", "building", build_tl_tang_kinh_cac),
        ("tl_duong_vien_hall.glb", "building", build_tl_duong_vien_hall),
        ("tl_bell_drum_tower.glb", "building", build_tl_bell_drum_tower),
        ("tl_son_mon_gate.glb", "building", build_tl_son_mon_gate),
        ("tl_temple_wall_seg.glb", "wall_fence", build_tl_temple_wall_seg),
        ("tl_temple_wall_short.glb", "wall_fence", build_tl_temple_wall_short),
        ("tl_temple_corner_pillar.glb", "wall_fence", build_tl_temple_corner_pillar),
        ("tl_temple_gate_arch.glb", "building", build_tl_temple_gate_arch),
        ("tl_tang_xa_wing.glb", "building", build_tl_tang_xa_wing),
        ("tl_bep_trai_duong.glb", "building", build_tl_bep_trai_duong),
        ("tl_dat_ma_dong_arch.glb", "building", build_tl_dat_ma_dong_arch),
        ("tl_moc_nhan_dummy.glb", "prop_or_flora", build_tl_moc_nhan_dummy),
        ("tl_incense_burner.glb", "prop_or_flora", build_tl_incense_burner),
        ("tl_paifang_arch.glb", "building", build_tl_paifang_arch),
        # Wudang kit (17 GLBs)
        ("vd_chan_vo_dien.glb", "building", build_vd_chan_vo_dien),
        ("vd_to_su_dien.glb", "building", build_vd_to_su_dien),
        ("vd_son_phong_wing.glb", "building", build_vd_son_phong_wing),
        ("vd_dao_tang_cac.glb", "building", build_vd_dao_tang_cac),
        ("vd_duoc_lu_hall.glb", "building", build_vd_duoc_lu_hall),
        ("vd_hiep_nghia_duong.glb", "building", build_vd_hiep_nghia_duong),
        ("vd_vong_van_pavilion.glb", "building", build_vd_vong_van_pavilion),
        ("vd_kiem_dai_platform.glb", "building", build_vd_kiem_dai_platform),
        ("vd_taiji_courtyard_decal.glb", "prop_or_flora", build_vd_taiji_courtyard_decal),
        ("vd_nam_nham_gate.glb", "building", build_vd_nam_nham_gate),
        ("vd_dao_wall_seg.glb", "wall_fence", build_vd_dao_wall_seg),
        ("vd_dao_wall_short.glb", "wall_fence", build_vd_dao_wall_short),
        ("vd_dao_corner_pillar.glb", "wall_fence", build_vd_dao_corner_pillar),
        ("vd_dao_gate_arch.glb", "building", build_vd_dao_gate_arch),
        ("vd_marble_balustrade.glb", "wall_fence", build_vd_marble_balustrade),
        ("vd_stair_balustrade.glb", "wall_fence", build_vd_stair_balustrade),
        ("vd_stair_balustrade_5.glb", "wall_fence", build_vd_stair_balustrade_5),
        ("vd_bagua_censer.glb", "prop_or_flora", build_vd_bagua_censer),
        ("vd_paifang_arch.glb", "building", build_vd_paifang_arch),
        # Compact Dich Tram & Foothill Bandit Camp props (core_song_ming)
        ("cm_relay_horse.glb", "prop_or_flora", build_cm_relay_horse),
        ("cm_relay_carriage.glb", "prop_or_flora", build_cm_relay_carriage),
        ("cm_relay_signpost.glb", "prop_or_flora", build_cm_relay_signpost),
        ("cm_camp_tent.glb", "building", build_cm_camp_tent),
        ("cm_camp_palisade.glb", "wall_fence", build_cm_camp_palisade),
        ("cm_camp_campfire.glb", "prop_or_flora", build_cm_camp_campfire),
    ]


def main() -> None:
    import sys

    only_names: Optional[set] = None
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1 :]
        if "--only" in args:
            idx = args.index("--only")
            if idx + 1 < len(args):
                only_names = {s.strip() for s in args[idx + 1].split(",") if s.strip()}

    builders = get_sect_builders()
    records: List[Dict[str, Any]] = []
    audit_rows: List[Dict[str, Any]] = []

    for fname, cat, fn in builders:
        stem = fname.replace(".glb", "")
        if only_names is not None and fname not in only_names and stem not in only_names:
            continue
        clear_scene()
        bank = SectMaterialBank()
        obj = fn(bank)
        out_path = MESH_DIR / fname
        info = export_obj_to_glb(obj, out_path)
        insp = inspect_exported_glb(out_path, PASSAGE_CLEARANCE_CHECKS.get(fname))
        row = {"name": fname, **info, **insp}
        audit_rows.append(row)
        print(
            f"Exported {fname:30s} bytes={insp['bytes']:6d} tris={info['tris']:4d} "
            f"dims={insp['gltf_dims_whd']} minY={insp['gltf_min_y']} passage={insp['passage']}"
        )

        if insp["embedded_images"] != 0:
            raise RuntimeError(f"{fname} has embedded images: {insp['embedded_images']}")
        if insp["missing_textures"]:
            raise RuntimeError(f"{fname} references missing textures: {insp['missing_textures']}")
        if insp["bytes"] >= 4 * 1024 * 1024:
            raise RuntimeError(f"{fname} exceeds 4 MB: {insp['bytes']}")
        if abs(insp["gltf_min_y"]) >= 0.02:
            raise RuntimeError(f"{fname} grounding minY out of range: {insp['gltf_min_y']}")
        if insp["passage"] is not None:
            req_w, req_h = PASSAGE_CLEARANCE_CHECKS[fname]
            if insp["passage"]["blocking_tris"] != 0:
                raise RuntimeError(f"{fname} has blocking triangles in passage: {insp['passage']}")
            if insp["passage"]["clear_w_m"] < req_w or insp["passage"]["clear_h_m"] < req_h:
                raise RuntimeError(
                    f"{fname} passage {insp['passage']} < required ({req_w}, {req_h})"
                )

        records.append(
            {
                "name": fname,
                "path": f"meshes/{fname}",
                "category": cat,
                "tris": info["tris"],
                "dims_m": info["dims_m"],
                "minY": info["minY"],
                "file_kb": info["file_kb"],
                "reusable_12maps": True,
            }
        )

    sync_kit_manifest(records)
    if only_names is None:
        render_proof_contact_sheet(builders, PROOF_IMAGE_PATH)


if __name__ == "__main__":
    main()
