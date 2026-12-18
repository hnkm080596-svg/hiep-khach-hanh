#!/usr/bin/env python3
"""
Gia Hung Tran 18C Wandering Sword GLB Builder (Blender 5.2 Headless).

Run headless via Blender 5.2:
  blender -b --factory-startup -P e:/HiepKhachHanh/scripts/proto/build_gia_hung_gate3_assets.py

Outputs:
  1. 28 original Song-Ming architectural & lived-in prop GLBs in:
       public/assets/ws3d/original_kits/core_song_ming/meshes/gh_*.glb
  2. Unified bluestone + vertex-weathered + extended inverted-L pier terrain GLB:
       public/assets/ws3d/original_zones/gia_hung/landscape.glb
  3. Accurate manifest sync (preserving all 70 existing cm_*/dtd_* entries):
       public/assets/ws3d/original_kits/core_song_ming/kit_manifest.json
"""

from __future__ import annotations

import json
import math
import re
import struct
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import bpy
import bmesh
from mathutils import Euler, Vector

REPO_ROOT = Path(__file__).resolve().parents[2]
PROTO_DIR = REPO_ROOT / "scripts" / "proto"
if str(PROTO_DIR) not in sys.path:
    sys.path.insert(0, str(PROTO_DIR))

import gia_hung_spec as spec  # noqa: E402

KIT_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "original_kits" / "core_song_ming"
TEX_DIR = KIT_DIR / "textures"
MESH_DIR = KIT_DIR / "meshes"
KIT_MANIFEST_PATH = KIT_DIR / "kit_manifest.json"
ZONE_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "original_zones" / "gia_hung"
LANDSCAPE_GLB_PATH = ZONE_DIR / "landscape.glb"

PX_PER_M = 36.0
TILE_SCALE = 0.175  # Crisp 18C 256px Song slab & tile scale (0.175 * 256 = 44.8 TPM)
ROOF_UV = 0.175     # Continuous barrel-tile density (0.175 * 256 = 44.8 TPM, zero shimmer)
PROP_TEX_SIZE = 256.0
PROP_TARGET_TPM = 45.0

# Logical [0..1] UV cells inside 512x512 gh_walnut_timber_trim.png
UV_WALNUT_PILLAR = (0.0, 0.75, 0.5, 1.0)
UV_WALNUT_BEAM = (0.0, 0.50, 0.5, 0.75)
UV_WINDOW_PAPER = (0.5, 0.50, 0.75, 1.0)
UV_WINDOW_LATTICE = (0.75, 0.50, 1.0, 1.0)
UV_GATE_DOORS = (0.0, 0.25, 0.5, 0.50)
UV_PIER_PLANKS = (0.0, 0.0, 0.5, 0.25)
UV_BALUSTRADE = (0.5, 0.25, 1.0, 0.50)
UV_RED_LACQUER = (0.5, 0.0, 0.75, 0.25)
UV_BRONZE_TRIM = (0.75, 0.0, 1.0, 0.25)


def uv_cell_128(x0: float, y0: float, x1: float, y1: float) -> Tuple[float, float, float, float]:
    """Convert top-left 128x128 logical atlas coordinates into glTF/Blender UVs."""
    return (
        (x0 + 0.30) / 128.0,
        1.0 - (y1 - 0.30) / 128.0,
        (x1 - 0.30) / 128.0,
        1.0 - (y0 + 0.30) / 128.0,
    )


# Logical 128x128 UV regions for gh_market_props_atlas.png (512x512 RGBA)
UV_PROP_LANTERN = uv_cell_128(3, 1, 29, 31)
UV_PROP_BANNER_INDIGO = uv_cell_128(33, 1, 63, 31)
UV_PROP_BANNER_TEA = uv_cell_128(65, 1, 95, 31)
UV_PROP_FLAG_ESCORT = uv_cell_128(97, 1, 126, 31)
UV_PROP_AWNING_INDIGO = uv_cell_128(2, 34, 62, 62)
UV_PROP_AWNING_OCHRE = uv_cell_128(66, 34, 126, 62)
UV_PROP_WINE_JARS = uv_cell_128(1, 65, 31, 95)
UV_PROP_SILK_BOLTS = uv_cell_128(32, 64, 64, 96)
UV_PROP_CRATES = uv_cell_128(64, 64, 96, 96)
UV_PROP_HAY_BALE = uv_cell_128(96, 64, 128, 96)
UV_PROP_IRON_ANVIL = uv_cell_128(0, 96, 32, 128)
UV_PROP_FORGE_COALS = uv_cell_128(32, 96, 64, 128)
UV_PROP_BAMBOO = uv_cell_128(64, 96, 96, 128)
UV_PROP_JADE_STELE = uv_cell_128(96, 96, 128, 128)

# Co To market stall goods 2x2 RGBA atlas (256x256 gh_coto_stall_goods.png)
UV_COTO_PRODUCE = (0.012, 0.506, 0.488, 0.988)
UV_COTO_NOODLE = (0.512, 0.506, 0.988, 0.988)
UV_COTO_PORCELAIN = (0.012, 0.006, 0.488, 0.488)
UV_COTO_HERBS = (0.512, 0.006, 0.988, 0.488)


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
    # Keep Blender default Specular IOR Level (0.5) and IOR (1.5) so glTF exports
    # lean MeshStandardMaterial (0 KHR_materials_ior/specular bloat).

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = load_packed_image(tex_name)
    tex.interpolation = "Closest"
    tex.extension = "CLIP" if alpha_clip else "REPEAT"

    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha_clip:
        bsdf.inputs["Alpha"].default_value = 1.0
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        mat.surface_render_method = "DITHERED"

    # Dedicated night-only emissive texture so daytime windows keep dark warm-grey albedo!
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


class AssetMaterialBank:
    """Shared material slots for 18C Gia Hung GLBs."""

    def __init__(self) -> None:
        self.mats: List[bpy.types.Material] = []
        self.name_to_idx: Dict[str, int] = {}
        self.register("bluestone", make_pixel_material("mat_gh_bluestone", "gh_bluestone_avenue.png", roughness=0.88))
        self.register("courtyard", make_pixel_material("mat_gh_courtyard", "gh_courtyard_slate.png", roughness=0.90))
        self.register("seawall", make_pixel_material("mat_gh_seawall", "gh_seawall_stone.png", roughness=0.90))
        self.register("plaster", make_pixel_material("mat_gh_plaster", "gh_white_plaster_wall.png", roughness=0.92))
        self.register("roof", make_pixel_material("mat_gh_roof", "gh_charcoal_tiles.png", roughness=0.78))
        self.register("timber", make_pixel_material("mat_gh_timber", "gh_walnut_timber_trim.png", roughness=0.84))
        self.register("soil", make_pixel_material("mat_gh_soil", "gh_planter_soil.png", roughness=0.96))
        self.register(
            "window_glow",
            make_pixel_material(
                "mat_gh_window_glow",
                "gh_walnut_timber_trim.png",
                roughness=0.76,
                emissive_tex_name="gh_window_emissive.png",
                emissive_strength=0.95,
            ),
        )
        self.register(
            "props",
            make_pixel_material(
                "mat_gh_props_atlas",
                "gh_market_props_atlas.png",
                alpha_clip=True,
                double_sided=True,
                roughness=0.84,
            ),
        )
        self.register(
            "props_glow",
            make_pixel_material(
                "mat_gh_props_glow",
                "gh_market_props_atlas.png",
                alpha_clip=True,
                double_sided=True,
                roughness=0.68,
                emissive_tex_name="gh_props_emissive.png",
                emissive_strength=1.35,
            ),
        )
        self.register(
            "willow_tree",
            make_pixel_material(
                "mat_gh_willow_tree",
                "gh_planter_willow_tree.png",
                alpha_clip=True,
                double_sided=True,
                roughness=0.90,
            ),
        )
        self.register(
            "peach_tree",
            make_pixel_material(
                "mat_gh_peach_tree",
                "gh_planter_peach_tree.png",
                alpha_clip=True,
                double_sided=True,
                roughness=0.90,
            ),
        )
        self.register(
            "pine_tree",
            make_pixel_material(
                "mat_gh_pine_tree",
                "gh_planter_pine_tree.png",
                alpha_clip=True,
                double_sided=True,
                roughness=0.90,
            ),
        )
        self.register(
            "ginkgo_tree",
            make_pixel_material(
                "mat_gh_ginkgo_tree",
                "gh_planter_ginkgo_tree.png",
                alpha_clip=True,
                double_sided=True,
                roughness=0.90,
            ),
        )
        self.register(
            "bamboo_tree",
            make_pixel_material(
                "mat_gh_bamboo_tree",
                "gh_planter_bamboo_tree.png",
                alpha_clip=True,
                double_sided=True,
                roughness=0.90,
            ),
        )
        self.register(
            "potted_bonsai",
            make_pixel_material(
                "mat_gh_potted_bonsai",
                "gh_potted_bonsai.png",
                alpha_clip=True,
                double_sided=True,
                roughness=0.90,
            ),
        )
        self.register(
            "coto_goods",
            make_pixel_material(
                "mat_gh_coto_goods",
                "gh_coto_stall_goods.png",
                alpha_clip=True,
                double_sided=True,
                roughness=0.86,
            ),
        )

    def register(self, key: str, mat: bpy.types.Material) -> int:
        idx = len(self.mats)
        self.mats.append(mat)
        self.name_to_idx[key] = idx
        return idx

    def idx(self, key: str) -> int:
        return self.name_to_idx[key]


class PixelMeshBuilder:
    """
    Constructs detailed Song-Ming 18C pixel-art meshes in Blender Z-up space.
    Convention:
      x -> East (+X)
      y -> North (+Y), Front facade faces -Y (glTF +Z = South)
      z -> Up (+Z, ground minZ == 0)
    """

    def __init__(self, bank: AssetMaterialBank) -> None:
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
            (-hx, -hy, z0),
            (+hx, -hy, z0),
            (+hx, +hy, z0),
            (-hx, +hy, z0),
            (-hx, -hy, z1),
            (+hx, -hy, z1),
            (+hx, +hy, z1),
            (-hx, +hy, z1),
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
            self._emit_quad(
                [xf[i] for i in idxs],
                [(0.0, 0.0), (u, 0.0), (u, v), (0.0, v)],
                mat_key,
            )

    def add_plaster_box(
        self,
        cx: float,
        cy: float,
        z0: float,
        sx: float,
        sy: float,
        sz: float,
        rot_z: float = 0.0,
    ) -> None:
        """Maps vertical wall height [0..1] (dado plinth, weathered plaster, timber lintel)."""
        hx, hy = sx * 0.5, sy * 0.5
        z1 = z0 + sz
        corners = [
            (-hx, -hy, z0),
            (+hx, -hy, z0),
            (+hx, +hy, z0),
            (-hx, +hy, z0),
            (-hx, -hy, z1),
            (+hx, -hy, z1),
            (+hx, +hy, z1),
            (-hx, +hy, z1),
        ]
        cr, sr = math.cos(rot_z), math.sin(rot_z)
        xf = [(cx + x * cr - y * sr, cy + x * sr + y * cr, z) for (x, y, z) in corners]

        for idxs, w_len in (((0, 1, 5, 4), sx), ((2, 3, 7, 6), sx), ((1, 2, 6, 5), sy), ((3, 0, 4, 7), sy)):
            u = max(0.35, w_len / 4.2)
            self._emit_quad([xf[i] for i in idxs], [(0.0, 0.0), (u, 0.0), (u, 1.0), (0.0, 1.0)], "plaster")
        for idxs, u_s, v_s in (((3, 2, 1, 0), sx, sy), ((4, 5, 6, 7), sx, sy)):
            self._emit_quad([xf[i] for i in idxs], [(0.0, 0.0), (u_s * TILE_SCALE, 0.0), (u_s * TILE_SCALE, v_s * TILE_SCALE), (0.0, v_s * TILE_SCALE)], "seawall")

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
        hx, hy = sx * 0.5, sy * 0.5
        z1 = z0 + sz
        u0, v0, u1, v1 = uv_rect
        du, dv = u1 - u0, v1 - v0
        corners = [
            (-hx, -hy, z0),
            (+hx, -hy, z0),
            (+hx, +hy, z0),
            (-hx, +hy, z0),
            (-hx, -hy, z1),
            (+hx, -hy, z1),
            (+hx, +hy, z1),
            (-hx, +hy, z1),
        ]
        cr, sr = math.cos(rot_z), math.sin(rot_z)
        xf = [(cx + x * cr - y * sr, cy + x * sr + y * cr, z) for (x, y, z) in corners]
        for idxs, w_len, h_len in (
            ((3, 2, 1, 0), sx, sy),
            ((4, 5, 6, 7), sx, sy),
            ((0, 1, 5, 4), sx, sz),
            ((2, 3, 7, 6), sx, sz),
            ((1, 2, 6, 5), sy, sz),
            ((3, 0, 4, 7), sy, sz),
        ):
            rw = min(du, max(0.02 * du, w_len * PROP_TARGET_TPM / PROP_TEX_SIZE))
            rh = min(dv, max(0.02 * dv, h_len * PROP_TARGET_TPM / PROP_TEX_SIZE))
            uc = 0.5 * (u0 + u1)
            vc = 0.5 * (v0 + v1)
            su0, sv0 = max(u0, uc - 0.5 * rw), max(v0, vc - 0.5 * rh)
            su1, sv1 = su0 + rw, sv0 + rh
            self._emit_quad([xf[i] for i in idxs], [(su0, sv0), (su1, sv0), (su1, sv1), (su0, sv1)], mat_key)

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
        hx, hy = sx * 0.5, sy * 0.5
        z1 = z0 + sz
        u0, v0, u1, v1 = uv_rect
        du, dv = u1 - u0, v1 - v0
        corners = [
            (-hx, -hy, z0),
            (+hx, -hy, z0),
            (+hx, +hy, z0),
            (-hx, +hy, z0),
            (-hx, -hy, z1),
            (+hx, -hy, z1),
            (+hx, +hy, z1),
            (-hx, +hy, z1),
        ]
        cr, sr = math.cos(rot_z), math.sin(rot_z)
        xf = [(cx + x * cr - y * sr, cy + x * sr + y * cr, z) for (x, y, z) in corners]
        for idxs, w_len, h_len in (
            ((3, 2, 1, 0), sx, sy),
            ((4, 5, 6, 7), sx, sy),
            ((0, 1, 5, 4), sx, sz),
            ((2, 3, 7, 6), sx, sz),
            ((1, 2, 6, 5), sy, sz),
            ((3, 0, 4, 7), sy, sz),
        ):
            rw = min(du, max(0.02 * du, w_len * PROP_TARGET_TPM / PROP_TEX_SIZE))
            rh = min(dv, max(0.02 * dv, h_len * PROP_TARGET_TPM / PROP_TEX_SIZE))
            self._emit_quad([xf[i] for i in idxs], [(u0, v0), (u0 + rw, v0), (u0 + rw, v0 + rh), (u0, v0 + rh)], mat_key)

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

    def add_window_with_trim(
        self,
        cx: float,
        cy: float,
        z0: float,
        width: float,
        height: float,
        facing: str = "front",
        with_hood: bool = True,
    ) -> None:
        """Dark warm-grey daytime lattice window + protruding sill + optional timber hood."""
        self.add_wall_panel(cx, cy, z0, width, height, "window_glow", UV_WINDOW_PAPER, facing)
        off = -0.07 if facing == "front" else (+0.07 if facing == "back" else 0.0)
        off_x = -0.07 if facing == "left" else (+0.07 if facing == "right" else 0.0)
        sx, sy = (width + 0.14, 0.14) if facing in ("front", "back") else (0.14, width + 0.14)
        self.add_trim_box(cx + off_x, cy + off, z0 - 0.07, sx, sy, 0.09, "timber", UV_WALNUT_BEAM)
        if with_hood:
            self.add_trim_box(cx + off_x * 1.4, cy + off * 1.4, z0 + height + 0.02, sx + 0.10, sy + 0.12, 0.10, "roof", (0.0, 0.5, 0.5, 1.0))

    def add_drum_pillar(
        self,
        cx: float,
        cy: float,
        z0: float,
        height: float,
        uv_rect: Tuple[float, float, float, float] = UV_WALNUT_PILLAR,
        radius: float = 0.15,
    ) -> None:
        """Carved stone drum plinth + roasted walnut pillar + dougong bracket block."""
        self.add_tiled_box(cx, cy, z0, radius * 2.5, radius * 2.5, 0.18, "seawall")
        self.add_trim_box(cx, cy, z0 + 0.18, radius * 1.85, radius * 1.85, max(0.2, height - 0.36), "timber", uv_rect)
        # Stepped dougong eave bracket corbel
        self.add_trim_box(cx, cy, z0 + height - 0.18, radius * 2.7, radius * 2.7, 0.18, "timber", UV_WALNUT_BEAM)
        self.add_trim_box(cx, cy, z0 + height - 0.05, radius * 3.4, radius * 3.4, 0.10, "timber", UV_WALNUT_BEAM)

    def add_signboard(
        self,
        cx: float,
        cy: float,
        z0: float,
        width: float = 1.65,
        height: float = 0.54,
        rot_z: float = 0.0,
    ) -> None:
        """Horizontal framed wooden shop plaque under front eaves (emblem only, ZERO text)."""
        self.add_trim_box(cx, cy, z0, width, 0.14, height, "timber", UV_WALNUT_BEAM, rot_z=rot_z)
        self.add_region_box(cx, cy - 0.03 * math.cos(rot_z), z0 + 0.06, width - 0.18, 0.10, height - 0.12, "timber", UV_BRONZE_TRIM, rot_z=rot_z)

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
    ) -> None:
        """Lathe ring for Song ceramic wine jars, pottery urns & lanterns."""
        u0, v0, u1, v1 = uv_rect
        du, dv = u1 - u0, v1 - v0
        rings: List[List[Tuple[float, float, float]]] = []
        for r, dz in radii:
            ring = []
            for i in range(segments):
                ang = 2.0 * math.pi * i / segments
                ring.append((cx + r * math.cos(ang), cy + r * math.sin(ang), z0 + dz))
            rings.append(ring)

        n_r = len(rings) - 1
        uc = 0.5 * (u0 + u1)
        vc = 0.5 * (v0 + v1)
        for ri in range(n_r):
            r_cur, dz_cur = radii[ri]
            r_nxt, dz_nxt = radii[ri + 1]
            avg_r = max(0.02, 0.5 * (r_cur + r_nxt))
            arc_w = 2.0 * math.pi * avg_r / segments
            seg_h = math.hypot(r_nxt - r_cur, dz_nxt - dz_cur)
            tu_span = min(du, max(0.02 * du, arc_w * PROP_TARGET_TPM / PROP_TEX_SIZE))
            tv_span = min(dv, max(0.02 * dv, seg_h * PROP_TARGET_TPM / PROP_TEX_SIZE))
            tv0 = max(v0, vc - 0.5 * tv_span)
            tv1 = tv0 + tv_span
            for i in range(segments):
                ni = (i + 1) % segments
                tu0 = max(u0, uc - 0.5 * tu_span)
                tu1 = tu0 + tu_span
                self._emit_quad([rings[ri][i], rings[ri][ni], rings[ri + 1][ni], rings[ri + 1][i]], [(tu0, tv0), (tu1, tv0), (tu1, tv1), (tu0, tv1)], mat_key)

    def add_pitched_roof(
        self,
        cx: float,
        cy: float,
        z_eave: float,
        span_x: float,
        span_y: float,
        rise: float,
        *,
        overhang: float = 0.78,
        overhang_x: Optional[float] = None,
        overhang_y: Optional[float] = None,
        eave_flare: float = 0.34,
        hip_pinch: float = 0.24,
        rot_z: float = 0.0,
        add_ribs: bool = False,
        rafters: bool = True,
        hip_roof: bool = True,
        gable_finials: bool = True,
    ) -> None:
        """
        Unified concave Jiangnan Song-Ming overhanging roof with:
          - Shared corner vertices across front/back/hip slopes (0.00m cracks)
          - Continuous world-proportional UVs (ROOF_UV -> ~45 TPM, 0 chevron skew, 0 V=0 resets)
          - Flush curved dark walnut fascia & soffit following upturned corner eaves
        """
        _ = add_ribs  # Explicitly removed wafer rib strips & dangling end-caps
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

        # Cumulative slope distances ensure monotonic V without mid-slope V=0 resets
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
                    self._emit_quad([tr(*p) for p in quad], uvs, "roof")

        # Left (-X, j=0) & Right (+X, j=4) slopes sharing EXACT grid_pt vertices (0.00m cracks)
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
                        uvs_q = [(uf0, v0), (ub0, v0), (ub1, v1), (uf1, v1)] if side > 0 else [(ub0, v0), (uf0, v0), (uf1, v1), (ub1, v1)]
                        self._emit_quad([tr(*p) for p in pts_q], uvs_q, "roof")
                    else:
                        pts_t = [pf0, pb0, pf1] if side > 0 else [pb0, pf0, pf1]
                        uvs_t = [(uf0, v0), (ub0, v0), (0.5 * (uf0 + ub0), v1)] if side > 0 else [(ub0, v0), (uf0, v0), (0.5 * (uf0 + ub0), v1)]
                        self._emit_tri([tr(*p) for p in pts_t], uvs_t, "roof")
        else:
            # Saddle roof gable end vertical fascia plates (seals coping ends on courtyard walls cleanly)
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
                            "roof",
                        )
                    else:
                        pts_gt = [pf0, pb0, pf1] if side > 0 else [pb0, pf0, pf1]
                        self._emit_tri([tr(*p) for p in pts_gt], [(0.0, 0.0), (w_bot, 0.0), (0.5 * w_bot, h_seg)], "roof")

        # Stepped ridge beam & optional upturned carved chiwen end finials
        z_top = z_bases[-1]
        ridge_len = ridge_x * 2.0 + (0.24 if hip_roof else 0.0)
        self.add_tiled_box(cx, cy, z_top - 0.03, ridge_len, 0.22, 0.22, "roof", uv_scale=ROOF_UV, rot_z=rot_z)
        if gable_finials:
            for end_s in (-1.0, 1.0):
                ex = cx + (end_s * (ridge_x + 0.05)) * cr
                ey = cy + (end_s * (ridge_x + 0.05)) * sr
                self.add_trim_box(ex, ey, z_top + 0.16, 0.24, 0.22, 0.34, "timber", UV_BRONZE_TRIM, rot_z=rot_z)

        # Flush curved dark walnut fascia + soffit perimeter following exact upturned eave curve!
        su0, sv0, su1, sv1 = UV_WALNUT_BEAM
        suc, svc = 0.5 * (su0 + su1), 0.5 * (sv0 + sv1)
        sdu, sdv = 0.10, 0.05
        fascia_uv = [(suc - sdu, svc - sdv), (suc + sdu, svc - sdv), (suc + sdu, svc + sdv), (suc - sdu, svc + sdv)]
        drop = 0.12
        eave_ring: List[Tuple[float, float, float]] = []
        for j in range(5):
            eave_ring.append(grid_pt(-1.0, j, 0))
        for j in range(4, -1, -1):
            eave_ring.append(grid_pt(+1.0, j, 0))
        n_ring = len(eave_ring)
        for k in range(n_ring):
            pa = eave_ring[k]
            pb = eave_ring[(k + 1) % n_ring]
            # Vertical fascia band right underneath tiled eave edge (0.00m gap!)
            self._emit_quad(
                [tr(pa[0], pa[1], pa[2] - drop), tr(pb[0], pb[1], pb[2] - drop), tr(*pb), tr(*pa)],
                fascia_uv,
                "timber",
            )
            # Dark soffit underside from lowered fascia edge cleanly to ridge center
            self._emit_tri(
                [tr(pb[0], pb[1], pb[2] - drop), tr(pa[0], pa[1], pa[2] - drop), tr(0.0, 0.0, z_eave - 0.02)],
                fascia_uv[:3],
                "timber",
            )

        if rafters and span_x >= 3.0:
            n_raf = max(3, int(round((span_x + ox) / 0.90)))
            for i in range(n_raf + 1):
                rx_pos = -0.5 * (span_x + ox * 1.1) + i * (span_x + ox * 1.1) / n_raf
                for sy in (-ry + 0.28, +ry - 0.28):
                    self.add_trim_box(
                        cx + rx_pos * cr - sy * sr,
                        cy + rx_pos * sr + sy * cr,
                        z_eave - 0.16,
                        0.12,
                        0.42,
                        0.12,
                        "timber",
                        UV_WALNUT_BEAM,
                        rot_z=rot_z,
                    )

    def add_octagonal_roof(
        self,
        cx: float,
        cy: float,
        z_eave: float,
        radius: float,
        rise: float,
    ) -> None:
        """Sweeping 8-sided Song pavilion roof tier with symmetric continuous radial UVs & curved soffit."""
        n = 8
        t_vals = (0.0, 0.34, 0.68, 1.0)
        r_tip = radius * 0.10
        r_vals = [radius * (1.0 - t) + r_tip * t for t in t_vals]
        z_vals = [z_eave + rise * (t ** 1.36) + 0.22 * ((1.0 - t) ** 1.6) for t in t_vals]
        slope_dist = [0.0]
        for i in range(1, len(t_vals)):
            slope_dist.append(slope_dist[-1] + math.hypot(r_vals[i - 1] - r_vals[i], z_vals[i] - z_vals[i - 1]))

        su0, sv0, su1, sv1 = UV_WALNUT_BEAM
        suc, svc = 0.5 * (su0 + su1), 0.5 * (sv0 + sv1)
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
                    "roof",
                )
            p_e0 = (cx + radius * c0, cy + radius * s0, z_vals[0])
            p_e1 = (cx + radius * c1, cy + radius * s1, z_vals[0])
            mx, my = cx + (radius * 0.96) * c0, cy + (radius * 0.96) * s0
            self.add_trim_box(mx, my, z_vals[0] - 0.04, 0.14, 0.14, 0.14, "timber", UV_BRONZE_TRIM, rot_z=a0)
            # Flush curved fascia + dark soffit triangle right below upturned eave
            self._emit_quad(
                [(p_e0[0], p_e0[1], p_e0[2] - 0.10), (p_e1[0], p_e1[1], p_e1[2] - 0.10), p_e1, p_e0],
                [(suc - 0.08, svc - 0.04), (suc + 0.08, svc - 0.04), (suc + 0.08, svc + 0.04), (suc - 0.08, svc + 0.04)],
                "timber",
            )
            self._emit_tri(
                [(p_e1[0], p_e1[1], p_e1[2] - 0.10), (p_e0[0], p_e0[1], p_e0[2] - 0.10), (cx, cy, z_eave)],
                [(suc - 0.08, svc - 0.04), (suc + 0.08, svc - 0.04), (suc, svc + 0.04)],
                "timber",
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
        raise ValueError(f"Invalid GLB header in {glb_path}: magic={magic:#x}, version={version}, total_len={total_len}, actual={len(raw)}")

    json_len, json_type = struct.unpack_from("<II", raw, 12)
    if json_type != 0x4E4F534A or 20 + json_len > total_len:
        raise ValueError(f"Invalid JSON chunk in {glb_path}")
    gltf: Dict[str, Any] = json.loads(raw[20 : 20 + json_len].decode("utf-8"))

    old_bin = b""
    bin_off = 20 + json_len
    if bin_off < total_len:
        if bin_off + 8 > total_len:
            raise ValueError(f"Truncated BIN chunk header in {glb_path}")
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
        if old_idx < 0 or old_idx >= len(old_bvs):
            raise ValueError(f"Out-of-range bufferView index {old_idx} in {glb_path}")
        bv = dict(old_bvs[old_idx])
        if int(bv.get("buffer", 0)) != 0:
            raise ValueError(f"Unsupported non-zero buffer index in {glb_path}: {bv}")
        old_off = int(bv.get("byteOffset", 0))
        byte_len = int(bv["byteLength"])
        if old_off < 0 or byte_len < 0 or old_off + byte_len > len(old_bin):
            raise ValueError(f"Out-of-bounds bufferView {old_idx} in {glb_path}: offset={old_off}, len={byte_len}, bin={len(old_bin)}")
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
            # glTF 2.0 requires buffer.byteLength >= 1 whenever bufferViews remain.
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
# 18C SONG-MING HERO BUILDINGS + SHOPHOUSES
# ==============================================================================
def build_city_gatehouse(bank: AssetMaterialBank) -> bpy.types.Object:
    """12.0 x 4.4 x 7.7m Solid-Flanked Song City Gatehouse w/ 7.0m span & wall-flush 4.2m wings."""
    b = PixelMeshBuilder(bank)
    # Full-height 4.20m dressed-stone wing bastions (|x| in [4.15..6.0]) joining city walls seamlessly
    b.add_tiled_box(-5.075, 0.0, 0.0, 1.85, 4.2, 3.60, "seawall")
    b.add_tiled_box(+5.075, 0.0, 0.0, 1.85, 4.2, 3.60, "seawall")
    for mx in (-5.58, -4.58, +4.58, +5.58):
        b.add_tiled_box(mx, -1.85, 3.60, 0.68, 0.38, 0.60, "seawall")
        b.add_tiled_box(mx, +1.85, 3.60, 0.68, 0.38, 0.60, "seawall")
    # Solid dressed-stone archway jamb piers (|x| in [3.50..4.15], full Y=-2.10..+2.10, Z=0..3.95)
    b.add_tiled_box(-3.825, 0.0, 0.0, 0.65, 4.2, 3.95, "seawall")
    b.add_tiled_box(+3.825, 0.0, 0.0, 0.65, 4.2, 3.95, "seawall")
    # Flanking red-lacquer archway columns tucked against solid stone jamb reveals (open center 6.8m!)
    for sx in (-3.44, +3.44):
        for sy in (-1.75, +1.75):
            b.add_tiled_box(sx, sy, 0.0, 0.56, 0.56, 0.42, "seawall")
            b.add_drum_pillar(sx, sy, 0.42, 3.53, UV_RED_LACQUER, radius=0.20)
        b.add_trim_box(sx, 0.0, 3.68, 0.44, 3.70, 0.28, "timber", UV_WALNUT_BEAM)
        b.add_region_box(sx - (0.12 if sx < 0 else -0.12), -1.15, 0.0, 0.20, 1.10, 3.10, "timber", UV_GATE_DOORS)
    # Overhead fortified stone arch lintel raised to z = 3.95m (clean sightline above hero)
    b.add_tiled_box(0.0, 0.0, 3.95, 8.30, 4.2, 0.85, "seawall")
    for mx in (-2.9, -1.75, -0.58, +0.58, +1.75, +2.9):
        b.add_tiled_box(mx, -1.82, 4.80, 0.78, 0.36, 0.50, "seawall")
        b.add_tiled_box(mx, +1.82, 4.80, 0.78, 0.36, 0.50, "seawall")
    b.add_plaster_box(0.0, 0.0, 4.80, 6.2, 2.8, 1.70)
    for px in (-3.2, -1.1, +1.1, +3.2):
        b.add_drum_pillar(px, -1.55, 4.80, 1.70, UV_RED_LACQUER, radius=0.13)
        b.add_drum_pillar(px, +1.55, 4.80, 1.70, UV_RED_LACQUER, radius=0.13)
    for wx in (-1.85, 0.0, +1.85):
        b.add_window_with_trim(wx, -1.42, 5.12, 1.05, 0.96, "front", with_hood=False)
        b.add_window_with_trim(wx, +1.42, 5.12, 1.05, 0.96, "back", with_hood=False)
    b.add_signboard(0.0, -2.14, 4.06, 1.85, 0.50)
    b.add_pitched_roof(0.0, 0.0, 6.46, 7.2, 3.6, 1.65, overhang=0.62, eave_flare=0.28)
    for side in (-1.0, 1.0):
        b.add_card(side * 3.05, -2.12, 2.95, 0.68, 0.76, "props_glow", UV_PROP_LANTERN)
        b.add_card(side * 3.05, +2.12, 2.95, 0.68, 0.76, "props_glow", UV_PROP_LANTERN)
    return b.finalize_object("gh_city_gatehouse")


def build_merchant_guild_hall(bank: AssetMaterialBank) -> bpy.types.Object:
    """10.6 x 6.8 x 7.8m Grand Jiangnan Merchant Guild Hall w/ double eaves & colonnade."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 10.6, 6.8, 0.64, "seawall")
    b.add_tiled_box(0.0, -3.65, 0.0, 4.8, 0.65, 0.40, "bluestone")
    b.add_tiled_box(0.0, -4.15, 0.0, 5.2, 0.60, 0.18, "bluestone")
    # Recessed colonnade core wall
    b.add_plaster_box(0.0, 0.45, 0.64, 9.2, 4.8, 2.95)
    for px in (-4.6, -2.2, +2.2, +4.6):
        b.add_drum_pillar(px, -2.95, 0.64, 2.95, UV_RED_LACQUER, radius=0.16)
    b.add_trim_box(0.0, -2.95, 3.38, 9.5, 0.26, 0.24, "timber", UV_WALNUT_BEAM)
    b.add_wall_panel(0.0, -1.97, 0.64, 2.2, 2.30, "timber", UV_GATE_DOORS, "front")
    for wx in (-3.3, -1.8, +1.8, +3.3):
        b.add_window_with_trim(wx, -1.97, 1.25, 1.15, 1.35, "front")
    for sy in (-0.5, +1.4):
        b.add_window_with_trim(-4.62, sy, 1.25, 1.20, 1.25, "left")
        b.add_window_with_trim(+4.62, sy, 1.25, 1.20, 1.25, "right")
    b.add_pitched_roof(0.0, -0.35, 3.55, 10.0, 6.1, 1.35, overhang=0.72, eave_flare=0.28)
    b.add_plaster_box(0.0, 0.45, 4.65, 7.6, 3.9, 1.65)
    for wx in (-2.3, 0.0, +2.3):
        b.add_window_with_trim(wx, -1.52, 4.95, 1.25, 1.05, "front", with_hood=False)
    b.add_pitched_roof(0.0, 0.45, 6.22, 8.6, 4.5, 1.85, overhang=0.76, eave_flare=0.36)
    b.add_signboard(0.0, -3.12, 2.80, 1.95, 0.56)
    b.add_card(-2.1, -3.20, 2.25, 0.70, 0.78, "props_glow", UV_PROP_LANTERN)
    b.add_card(+2.1, -3.20, 2.25, 0.70, 0.78, "props_glow", UV_PROP_LANTERN)
    b.add_card(-3.8, -3.15, 2.15, 0.88, 0.96, "props", UV_PROP_BANNER_INDIGO)
    return b.finalize_object("gh_merchant_guild_hall")


def build_breakthrough_pavilion(bank: AssetMaterialBank) -> bpy.types.Object:
    """5.2 x 5.2 x 3.62m Compact Double-Tier Octagonal Breakthrough Pavilion w/ bronze finial."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 5.2, 5.2, 0.24, "seawall")
    b.add_tiled_box(0.0, 0.0, 0.24, 4.5, 4.5, 0.22, "bluestone")
    b.add_tiled_box(0.0, 0.0, 0.0, 3.5, 3.5, 0.24, "seawall", rot_z=math.pi / 4.0)
    r_rail = 2.05
    for k in range(8):
        if k == 6:
            continue
        ang = 2.0 * math.pi * k / 8.0
        b.add_trim_box(r_rail * math.cos(ang), r_rail * math.sin(ang), 0.46, 1.48, 0.16, 0.54, "timber", UV_BALUSTRADE, rot_z=ang + math.pi * 0.5)
    r_col = 1.78
    for k in range(8):
        ang = 2.0 * math.pi * k / 8.0 + math.pi / 8.0
        b.add_drum_pillar(r_col * math.cos(ang), r_col * math.sin(ang), 0.46, 1.62, UV_RED_LACQUER, radius=0.12)
    b.add_trim_box(0.0, 0.0, 0.46, 1.08, 1.08, 0.58, "seawall", UV_BALUSTRADE)
    b.add_region_box(0.0, 0.0, 1.04, 0.66, 0.66, 0.84, "props", UV_PROP_JADE_STELE)
    b.add_octagonal_roof(0.0, 0.0, 1.98, 2.65, 0.72)
    b.add_octagonal_roof(0.0, 0.0, 2.64, 1.72, 0.76)
    b.add_trim_box(0.0, 0.0, 3.36, 0.26, 0.26, 0.26, "timber", UV_BRONZE_TRIM)
    return b.finalize_object("gh_breakthrough_pavilion")


def build_lakeside_teahouse(bank: AssetMaterialBank) -> bpy.types.Object:
    """10.6 x 6.6 x 7.6m 2F Jiangnan Waterfront Teahouse with lake-view veranda."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 10.6, 6.6, 0.44, "seawall")
    b.add_plaster_box(0.0, -0.25, 0.44, 9.6, 4.9, 2.65)
    for wx in (-3.2, -1.4, +1.4, +3.2):
        b.add_window_with_trim(wx, -2.72, 0.98, 1.15, 1.32, "front")
        b.add_window_with_trim(wx, +2.22, 0.98, 1.15, 1.32, "back")
    b.add_wall_panel(0.0, -2.73, 0.44, 1.65, 2.10, "timber", UV_WINDOW_LATTICE, "front")
    for px in (-4.6, -1.6, +1.6, +4.6):
        b.add_drum_pillar(px, -3.15, 0.44, 2.65, UV_WALNUT_PILLAR, radius=0.13)
    b.add_trim_box(0.0, -0.15, 3.04, 10.4, 6.6, 0.22, "timber", UV_PIER_PLANKS)
    b.add_trim_box(0.0, -3.32, 3.26, 10.2, 0.16, 0.74, "timber", UV_BALUSTRADE)
    b.add_trim_box(0.0, +3.02, 3.26, 10.2, 0.16, 0.74, "timber", UV_BALUSTRADE)
    b.add_plaster_box(0.0, 0.0, 3.26, 9.0, 4.4, 2.25)
    for wx in (-2.8, 0.0, +2.8):
        b.add_window_with_trim(wx, -2.22, 3.68, 1.45, 1.25, "front")
        b.add_window_with_trim(wx, +2.22, 3.68, 1.45, 1.25, "back")
    b.add_pitched_roof(0.0, 0.0, 5.45, 9.8, 5.2, 2.15, overhang=0.78, eave_flare=0.34)
    b.add_signboard(0.0, -3.28, 2.48, 1.75, 0.52)
    b.add_card(-3.8, -3.35, 2.10, 0.85, 0.92, "props", UV_PROP_BANNER_TEA)
    b.add_card(-1.5, -3.35, 2.20, 0.68, 0.78, "props_glow", UV_PROP_LANTERN)
    b.add_card(+1.5, -3.35, 2.20, 0.68, 0.78, "props_glow", UV_PROP_LANTERN)
    return b.finalize_object("gh_lakeside_teahouse")


def build_relay_horse_stable(bank: AssetMaterialBank) -> bpy.types.Object:
    """9.2 x 5.4 x 5.2m Courier Relay Station + Open Timber Horse Stalls."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 9.2, 5.4, 0.28, "courtyard")
    b.add_plaster_box(+2.1, 0.1, 0.28, 4.6, 4.7, 2.65)
    b.add_window_with_trim(+1.3, -2.27, 0.90, 1.15, 1.15, "front")
    b.add_wall_panel(+3.1, -2.27, 0.28, 1.15, 2.05, "timber", UV_GATE_DOORS, "front")
    for px in (-4.2, -2.2, -0.3):
        b.add_drum_pillar(px, -2.25, 0.28, 2.65, UV_WALNUT_PILLAR, radius=0.13)
        b.add_drum_pillar(px, +2.25, 0.28, 2.65, UV_WALNUT_PILLAR, radius=0.13)
    b.add_plaster_box(-2.25, +2.10, 0.28, 4.1, 0.36, 2.45)
    b.add_trim_box(-3.1, +0.9, 0.28, 1.25, 1.0, 0.88, "props", UV_PROP_HAY_BALE)
    b.add_trim_box(-1.3, +1.0, 0.28, 1.10, 0.9, 0.82, "props", UV_PROP_HAY_BALE)
    b.add_trim_box(-3.2, -1.0, 0.28, 1.15, 0.68, 0.50, "timber", UV_PIER_PLANKS)
    b.add_pitched_roof(0.0, 0.0, 2.90, 8.9, 4.9, 2.05, overhang=0.70, eave_flare=0.26)
    b.add_card(+4.1, -2.65, 2.00, 0.85, 0.88, "props", UV_PROP_FLAG_ESCORT)
    return b.finalize_object("gh_relay_horse_stable")


def build_ferry_dock_pavilion(bank: AssetMaterialBank) -> bpy.types.Object:
    """5.6 x 3.0 x 4.4m Song-Ming Arched Ferry Gate Pavilion straddling Landing Cheeks (+-2.35m)."""
    b = PixelMeshBuilder(bank)
    for px in (-2.60, +2.60):
        for py in (-1.25, +1.25):
            b.add_drum_pillar(px, py, 0.0, 2.83, UV_RED_LACQUER, radius=0.14)
    # Side carved walnut waist rails tucked cleanly inside column plinths (+-2.67m)
    for side in (-1.0, 1.0):
        b.add_trim_box(side * 2.67, 0.0, 0.0, 0.18, 2.40, 0.70, "timber", UV_BALUSTRADE)
        b.add_trim_box(side * 2.60, 0.0, 2.64, 0.20, 2.50, 0.18, "timber", UV_WALNUT_BEAM)

    # Song-Ming curved timber archway & spandrel brackets on BOTH North (+1.25) and South (-1.25) facades
    u0, v0, u1, v1 = UV_RED_LACQUER
    du, dv = u1 - u0, v1 - v0
    uc, vc = 0.5 * (u0 + u1), 0.5 * (v0 + v1)
    n_arch = 8
    half_arch_x = 2.47
    arch_thick_y = 0.18
    arch_depth_z = 0.16
    for py in (-1.25, +1.25):
        b.add_trim_box(0.0, py, 2.64, 5.20, 0.22, 0.18, "timber", UV_WALNUT_BEAM)
        for i in range(n_arch):
            t0 = -1.0 + 2.0 * i / n_arch
            t1 = -1.0 + 2.0 * (i + 1) / n_arch
            x0, x1 = t0 * half_arch_x, t1 * half_arch_x
            zb0 = 2.24 + 0.40 * (1.0 - t0 * t0)
            zb1 = 2.24 + 0.40 * (1.0 - t1 * t1)
            zt0, zt1 = zb0 + arch_depth_z, zb1 + arch_depth_z
            seg_len = math.hypot(x1 - x0, zb1 - zb0)
            rw = min(du, max(0.02 * du, seg_len * PROP_TARGET_TPM / PROP_TEX_SIZE))
            rh = min(dv, max(0.02 * dv, arch_depth_z * PROP_TARGET_TPM / PROP_TEX_SIZE))
            rt = min(dv, max(0.02 * dv, arch_thick_y * PROP_TARGET_TPM / PROP_TEX_SIZE))
            uv_side = [(uc - 0.5 * rw, vc - 0.5 * rh), (uc + 0.5 * rw, vc - 0.5 * rh), (uc + 0.5 * rw, vc + 0.5 * rh), (uc - 0.5 * rw, vc + 0.5 * rh)]
            uv_sof = [(uc - 0.5 * rw, vc - 0.5 * rt), (uc + 0.5 * rw, vc - 0.5 * rt), (uc + 0.5 * rw, vc + 0.5 * rt), (uc - 0.5 * rw, vc + 0.5 * rt)]
            yf, yb = py - 0.5 * arch_thick_y, py + 0.5 * arch_thick_y
            b._emit_quad([(x0, yf, zb0), (x1, yf, zb1), (x1, yf, zt1), (x0, yf, zt0)], uv_side, "timber")
            b._emit_quad([(x1, yb, zb1), (x0, yb, zb0), (x0, yb, zt0), (x1, yb, zt1)], uv_side, "timber")
            b._emit_quad([(x0, yb, zb0), (x1, yb, zb1), (x1, yf, zb1), (x0, yf, zb0)], uv_sof, "timber")
            b._emit_quad([(x0, yf, zt0), (x1, yf, zt1), (x1, yb, zt1), (x0, yb, zt0)], uv_sof, "timber")
        for sx in (-1.0, +1.0):
            b.add_trim_box(sx * 2.22, py, 2.32, 0.24, 0.14, 0.34, "timber", UV_WALNUT_PILLAR)
            b.add_trim_box(sx * 1.80, py, 2.46, 0.36, 0.14, 0.20, "timber", UV_BRONZE_TRIM)
        b.add_trim_box(0.0, py, 2.60, 0.42, 0.24, 0.22, "timber", UV_BRONZE_TRIM)

    b.add_pitched_roof(0.0, 0.0, 2.80, 5.6, 3.0, 1.45, overhang=0.56, eave_flare=0.28)
    b.add_card(-2.60, -1.40, 2.22, 0.62, 0.68, "props_glow", UV_PROP_LANTERN)
    b.add_card(+2.60, -1.40, 2.22, 0.62, 0.68, "props_glow", UV_PROP_LANTERN)
    return b.finalize_object("gh_ferry_dock_pavilion")


def build_artisan_workshop(bank: AssetMaterialBank) -> bpy.types.Object:
    """8.6 x 5.8 x 6.0m Artisan Craft / Forge Workshop w/ furnace chimney & awning."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 8.6, 5.8, 0.38, "seawall")
    b.add_plaster_box(-0.9, 0.4, 0.38, 6.5, 4.5, 2.85)
    b.add_window_with_trim(-2.1, -1.87, 0.95, 1.30, 1.20, "front")
    b.add_wall_panel(+0.7, -1.87, 0.38, 1.30, 2.10, "timber", UV_WINDOW_LATTICE, "front")
    b.add_tiled_box(+2.95, 0.75, 0.38, 2.0, 3.0, 2.75, "seawall")
    b.add_tiled_box(+2.18, -1.05, 0.38, 0.40, 0.70, 2.10, "seawall")
    b.add_tiled_box(+3.72, -1.05, 0.38, 0.40, 0.70, 2.10, "seawall")
    b.add_tiled_box(+2.95, -1.05, 1.45, 1.96, 0.70, 1.05, "seawall")
    b.add_tiled_box(+3.25, 1.05, 3.13, 0.86, 0.86, 2.35, "seawall")
    b.add_trim_box(+2.95, -1.02, 0.38, 1.18, 0.56, 0.38, "props_glow", UV_PROP_FORGE_COALS)
    b.add_trim_box(+2.95, -2.25, 0.38, 1.00, 0.65, 0.76, "props", UV_PROP_IRON_ANVIL)
    for px in (-3.8, +1.5):
        b.add_drum_pillar(px, -2.65, 0.38, 2.40, UV_WALNUT_PILLAR, radius=0.12)
    b.add_card(-1.1, -2.68, 1.90, 4.9, 1.20, "props", UV_PROP_AWNING_OCHRE, tilt_x=-0.92)
    b.add_trim_box(-3.1, -2.25, 0.38, 1.00, 0.82, 0.82, "props", UV_PROP_CRATES)
    b.add_pitched_roof(-0.25, 0.35, 3.20, 8.2, 4.8, 2.25, overhang=0.68, eave_flare=0.16)
    return b.finalize_object("gh_artisan_workshop")


def build_beggar_alley_outpost(bank: AssetMaterialBank) -> bpy.types.Object:
    """8.0 x 5.4 x 5.2m Back-Alley Tavern / Beggar Sect Outpost w/ Matouqiang gables."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 8.0, 5.4, 0.32, "courtyard")
    b.add_plaster_box(0.0, 0.30, 0.32, 7.2, 4.2, 2.70)
    for sx in (-3.75, +3.75):
        b.add_plaster_box(sx, 0.30, 0.32, 0.38, 4.6, 3.25)
        b.add_tiled_box(sx, 0.30, 3.57, 0.46, 4.8, 0.18, "roof")
        b.add_plaster_box(sx, 0.30, 3.75, 0.36, 3.0, 0.80)
        b.add_tiled_box(sx, 0.30, 4.55, 0.44, 3.2, 0.18, "roof")
    b.add_window_with_trim(-1.4, -1.82, 0.92, 1.20, 1.15, "front")
    b.add_wall_panel(+1.3, -1.82, 0.32, 1.35, 2.00, "timber", UV_WINDOW_LATTICE, "front")
    b.add_card(-0.7, -2.65, 1.85, 4.1, 1.15, "props", UV_PROP_AWNING_INDIGO, tilt_x=-0.92)
    b.add_card(+2.8, -2.38, 1.65, 0.84, 0.88, "props", UV_PROP_BANNER_TEA)
    b.add_card(-2.6, -2.30, 0.32, 0.96, 0.92, "props", UV_PROP_WINE_JARS)
    b.add_trim_box(+2.5, -2.30, 0.32, 0.85, 0.78, 0.58, "props", UV_PROP_BAMBOO)
    b.add_pitched_roof(0.0, 0.30, 3.00, 7.06, 4.4, 1.80, overhang_x=0.02, overhang_y=0.62, eave_flare=0.14, hip_roof=False, gable_finials=False)
    return b.finalize_object("gh_beggar_alley_outpost")


def build_shophouse_2f(bank: AssetMaterialBank) -> bpy.types.Object:
    """7.8 x 5.4 x 6.6m 2F Song-Ming Matouqiang Shophouse w/ recessed shopfront gallery."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 7.8, 5.4, 0.34, "seawall")
    # Recessed lower shopfront (front wall pushed back +0.55m behind colonnade!)
    b.add_plaster_box(0.0, 0.55, 0.34, 7.1, 4.1, 2.35)
    for px in (-3.3, -1.1, +1.1, +3.3):
        b.add_drum_pillar(px, -2.05, 0.34, 2.35, UV_WALNUT_PILLAR, radius=0.12)
    b.add_wall_panel(-1.7, -1.52, 0.34, 1.65, 2.00, "timber", UV_WINDOW_LATTICE, "front")
    b.add_window_with_trim(+1.6, -1.52, 0.88, 1.45, 1.30, "front", with_hood=False)
    # 2nd floor overhang story
    b.add_plaster_box(0.0, 0.25, 2.68, 7.2, 4.7, 1.95)
    for wx in (-1.9, 0.0, +1.9):
        b.add_window_with_trim(wx, -2.12, 3.05, 1.15, 1.10, "front")
        b.add_window_with_trim(wx, +2.62, 3.05, 1.15, 1.10, "back")
    b.add_signboard(0.0, -2.28, 2.25, 1.55, 0.46)
    b.add_card(0.0, -2.78, 1.85, 4.4, 1.15, "props", UV_PROP_AWNING_INDIGO, tilt_x=-0.92)
    b.add_card(+3.0, -2.25, 1.92, 0.66, 0.74, "props_glow", UV_PROP_LANTERN)
    b.add_trim_box(+2.55, -1.82, 0.34, 0.80, 0.64, 0.68, "props", UV_PROP_CRATES)
    # Stepped Matouqiang horse-head gables framing flush saddle roof (zero roof poke-through!)
    for sx, facing in ((-3.68, "left"), (+3.68, "right")):
        b.add_plaster_box(sx, 0.25, 0.34, 0.34, 5.1, 4.55)
        b.add_tiled_box(sx, 0.25, 4.89, 0.44, 5.3, 0.20, "roof")
        b.add_plaster_box(sx, 0.25, 5.09, 0.32, 3.2, 0.88)
        b.add_tiled_box(sx, 0.25, 5.97, 0.42, 3.4, 0.20, "roof")
        b.add_window_with_trim(sx + (-0.18 if facing == "left" else +0.18), 0.25, 3.05, 1.15, 1.10, facing, with_hood=False)
    b.add_pitched_roof(0.0, 0.25, 4.60, 6.96, 4.8, 1.78, overhang_x=0.02, overhang_y=0.66, eave_flare=0.16, hip_roof=False, gable_finials=False)
    return b.finalize_object("gh_shophouse_2f")


def build_shophouse_1f(bank: AssetMaterialBank) -> bpy.types.Object:
    """7.0 x 5.0 x 4.6m Single-story Jiangnan townhouse w/ Matouqiang gables."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 7.0, 5.0, 0.30, "seawall")
    b.add_plaster_box(0.0, 0.20, 0.30, 6.4, 4.1, 2.45)
    for sx in (-3.25, +3.25):
        b.add_plaster_box(sx, 0.20, 0.30, 0.32, 4.5, 2.95)
        b.add_tiled_box(sx, 0.20, 3.25, 0.42, 4.7, 0.18, "roof")
    b.add_window_with_trim(-1.5, -1.87, 0.85, 1.25, 1.15, "front")
    b.add_wall_panel(+1.3, -1.87, 0.30, 1.35, 1.98, "timber", UV_WINDOW_LATTICE, "front")
    b.add_card(-2.7, -2.12, 1.75, 0.64, 0.72, "props_glow", UV_PROP_LANTERN)
    b.add_pitched_roof(0.0, 0.20, 2.72, 6.14, 4.4, 1.60, overhang_x=0.02, overhang_y=0.62, eave_flare=0.14, hip_roof=False, gable_finials=False)
    return b.finalize_object("gh_shophouse_1f")


def build_shophouse_1f_awning(bank: AssetMaterialBank) -> bpy.types.Object:
    """7.0 x 5.0 x 4.6m 1F Song-Ming townhouse w/ sloped cloth awning & side window shelf."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 7.0, 5.0, 0.30, "seawall")
    b.add_plaster_box(0.0, 0.20, 0.30, 6.0, 3.9, 2.45)
    for sx in (-3.08, +3.08):
        b.add_plaster_box(sx, 0.20, 0.30, 0.32, 4.3, 2.95)
        b.add_tiled_box(sx, 0.20, 3.25, 0.42, 4.5, 0.18, "roof")
    # Center wooden entrance + flanking lattice windows (clear apron at x=0.0)
    b.add_wall_panel(0.0, -1.77, 0.30, 1.36, 1.98, "timber", UV_GATE_DOORS, "front")
    b.add_window_with_trim(-1.85, -1.77, 0.86, 1.10, 1.08, "front", with_hood=False)
    b.add_window_with_trim(+1.85, -1.77, 0.86, 1.10, 1.08, "front", with_hood=False)
    # Front veranda walnut posts + Song-Ming sloped cloth awning cleanly resting on front veranda beam
    for px in (-2.45, -1.05, +1.05, +2.45):
        b.add_drum_pillar(px, -2.28, 0.30, 1.78, UV_WALNUT_PILLAR, radius=0.105)
    b.add_trim_box(0.0, -2.28, 1.98, 5.10, 0.16, 0.14, "timber", UV_WALNUT_BEAM)
    b.add_card(0.0, -2.54, 1.76, 5.30, 0.99, "props", UV_PROP_AWNING_OCHRE, tilt_x=-0.92)
    b.add_signboard(0.0, -1.86, 2.38, 1.38, 0.34)
    b.add_card(-2.70, -2.24, 1.72, 0.62, 0.70, "props_glow", UV_PROP_LANTERN)
    # Side window + timber wall shelf tucked on right plinth edge (strictly inside 7.0x5.0 footprint)
    b.add_window_with_trim(+3.26, +0.20, 1.08, 1.15, 1.04, "right", with_hood=False)
    b.add_trim_box(+3.36, +0.20, 0.30, 0.26, 1.32, 0.62, "timber", UV_WALNUT_BEAM)
    b.add_trim_box(+3.37, +0.20, 0.90, 0.28, 1.38, 0.08, "timber", UV_PIER_PLANKS)
    b.add_pitched_roof(0.0, 0.20, 2.72, 5.84, 4.3, 1.60, overhang_x=0.02, overhang_y=0.62, eave_flare=0.14, hip_roof=False, gable_finials=False)
    return b.finalize_object("gh_shophouse_1f_awning")


def build_courtyard_house_1f(bank: AssetMaterialBank) -> bpy.types.Object:
    """7.0 x 5.0 x 4.6m 1F Jiangnan dwelling w/ recessed timber veranda & arched side courtyard gate."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 7.0, 5.0, 0.30, "seawall")
    # Left living hall pushed back to create a recessed wooden gallery veranda
    b.add_plaster_box(-0.90, 0.58, 0.30, 4.4, 3.4, 2.45)
    for sx in (-3.22, +1.42):
        b.add_plaster_box(sx, 0.38, 0.30, 0.30, 4.1, 2.95)
        b.add_tiled_box(sx, 0.38, 3.25, 0.40, 4.3, 0.18, "roof")
    # Recessed gallery columns + side waist balustrades leaving x=-0.80 doorway clear
    for px in (-2.95, -1.55, -0.05, +1.15):
        b.add_drum_pillar(px, -1.92, 0.30, 2.42, UV_WALNUT_PILLAR, radius=0.11)
    b.add_trim_box(-2.25, -1.92, 0.30, 1.18, 0.14, 0.68, "timber", UV_BALUSTRADE)
    b.add_trim_box(+0.55, -1.92, 0.30, 0.98, 0.14, 0.68, "timber", UV_BALUSTRADE)
    b.add_wall_panel(-0.80, -1.14, 0.30, 1.24, 1.98, "timber", UV_GATE_DOORS, "front")
    b.add_window_with_trim(-2.25, -1.14, 0.88, 0.98, 1.05, "front", with_hood=False)
    b.add_window_with_trim(+0.55, -1.14, 0.88, 0.98, 1.05, "front", with_hood=False)
    b.add_card(-1.55, -2.06, 1.82, 0.60, 0.68, "props_glow", UV_PROP_LANTERN)
    b.add_pitched_roof(-0.90, 0.25, 2.70, 4.34, 4.0, 1.62, overhang_x=0.02, overhang_y=0.60, eave_flare=0.14, hip_roof=False, gable_finials=False)
    # Right courtyard wing w/ enclosure walls & framed arched side portal (cong vom hong)
    b.add_plaster_box(+2.45, +2.05, 0.30, 1.95, 0.34, 2.10)
    b.add_tiled_box(+2.45, +2.05, 2.40, 2.05, 0.52, 0.18, "roof")
    b.add_plaster_box(+3.28, +0.18, 0.30, 0.34, 3.70, 2.10)
    b.add_tiled_box(+3.28, +0.18, 2.40, 0.52, 3.85, 0.18, "roof")
    # Front side-gate piers, arched header beam, gate doors & tile coping roof
    b.add_plaster_box(+1.76, -1.52, 0.30, 0.42, 0.40, 2.12)
    b.add_plaster_box(+3.10, -1.52, 0.30, 0.56, 0.40, 2.12)
    b.add_plaster_box(+2.40, -1.52, 1.98, 0.98, 0.40, 0.44)
    b.add_trim_box(+2.40, -1.68, 1.88, 0.96, 0.12, 0.24, "timber", UV_WALNUT_BEAM)
    b.add_wall_panel(+2.40, -1.42, 0.30, 0.94, 1.68, "timber", UV_GATE_DOORS, "front")
    b.add_tiled_box(+2.43, -1.52, 2.42, 2.08, 0.68, 0.22, "roof")
    b.add_cylinder_ring(+2.35, +0.55, 0.30, [(0.16, 0.0), (0.26, 0.22), (0.24, 0.44), (0.14, 0.56)], 8, "timber", UV_RED_LACQUER)
    b.add_trim_box(+2.72, +0.95, 0.30, 0.48, 0.44, 0.42, "props", UV_PROP_CRATES)
    return b.finalize_object("gh_courtyard_house_1f")


def build_shaolin_pavilion(bank: AssetMaterialBank) -> bpy.types.Object:
    """6.4 x 5.0 x 4.6m Courtyard Shaolin Envoy Hall w/ oxblood columns."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 6.4, 5.0, 0.46, "seawall")
    b.add_tiled_box(0.0, -2.75, 0.0, 3.0, 0.60, 0.24, "bluestone")
    b.add_plaster_box(0.0, 0.30, 0.46, 5.4, 3.7, 2.40)
    for px in (-2.75, -1.0, +1.0, +2.75):
        b.add_drum_pillar(px, -1.95, 0.46, 2.40, UV_RED_LACQUER, radius=0.13)
    b.add_wall_panel(0.0, -1.57, 0.46, 1.45, 2.00, "timber", UV_WINDOW_LATTICE, "front")
    for wx in (-1.8, +1.8):
        b.add_window_with_trim(wx, -1.57, 1.00, 1.05, 1.15, "front")
    b.add_signboard(0.0, -2.10, 2.45, 1.45, 0.45)
    b.add_pitched_roof(0.0, 0.20, 2.84, 6.0, 4.2, 1.65, overhang=0.68, eave_flare=0.30)
    return b.finalize_object("gh_shaolin_pavilion")


def build_market_stall(bank: AssetMaterialBank, variant: str) -> bpy.types.Object:
    """2.5 x 1.34 x 2.45m Timber Market Stall ('silk' indigo OR 'tea' ochre, front-sloped canopy)."""
    b = PixelMeshBuilder(bank)
    for px in (-1.12, +1.12):
        for py in (-0.54, +0.54):
            b.add_trim_box(px, py, 0.0, 0.13, 0.13, 2.15, "timber", UV_WALNUT_PILLAR)
    b.add_trim_box(0.0, -0.04, 0.0, 2.30, 0.96, 0.84, "timber", UV_PIER_PLANKS)
    if variant == "silk":
        b.add_card(0.0, -0.72, 1.78, 2.46, 1.32, "props", UV_PROP_AWNING_INDIGO, tilt_x=-1.30)
        b.add_trim_box(-0.52, -0.06, 0.84, 0.82, 0.66, 0.44, "props", UV_PROP_SILK_BOLTS)
        b.add_trim_box(+0.52, -0.06, 0.84, 0.82, 0.66, 0.42, "props", UV_PROP_CRATES)
        b.add_card(+1.08, -0.60, 1.32, 0.64, 0.68, "props", UV_PROP_BANNER_INDIGO)
        return b.finalize_object("gh_market_stall_silk")
    b.add_card(0.0, -0.72, 1.78, 2.46, 1.32, "props", UV_PROP_AWNING_OCHRE, tilt_x=-1.30)
    b.add_card(-0.52, -0.14, 0.84, 0.80, 0.76, "props", UV_PROP_WINE_JARS)
    b.add_trim_box(+0.52, -0.06, 0.84, 0.76, 0.64, 0.44, "props", UV_PROP_BAMBOO)
    b.add_card(+1.08, -0.60, 1.32, 0.64, 0.68, "props", UV_PROP_BANNER_TEA)
    return b.finalize_object("gh_market_stall_tea")


def build_market_stall_produce(bank: AssetMaterialBank) -> bpy.types.Object:
    """2.45 x 1.36 x 1.85m Co To low open-air slatted timber produce display table."""
    b = PixelMeshBuilder(bank)
    for lx in (-1.08, +1.08):
        for ly in (-0.46, +0.46):
            b.add_trim_box(lx, ly, 0.0, 0.12, 0.12, 0.76, "timber", UV_WALNUT_PILLAR)
    b.add_trim_box(0.0, 0.0, 0.68, 2.38, 1.04, 0.10, "timber", UV_PIER_PLANKS)
    b.add_trim_box(0.0, -0.48, 0.56, 2.38, 0.08, 0.18, "timber", UV_WALNUT_BEAM)
    b.add_trim_box(-0.62, 0.0, 0.0, 0.62, 0.52, 0.42, "props", UV_PROP_CRATES)
    b.add_trim_box(+0.62, 0.0, 0.0, 0.62, 0.52, 0.42, "props", UV_PROP_BAMBOO)
    b.add_card(0.0, -0.10, 0.76, 2.02, 1.24, "coto_goods", UV_COTO_PRODUCE, tilt_x=-0.16)
    return b.finalize_object("gh_market_stall_produce")


def build_market_stall_noodle(bank: AssetMaterialBank) -> bpy.types.Object:
    """2.5 x 1.34 x 2.45m Co To hot noodle & bamboo bun steamer stall w/ glowing lantern."""
    b = PixelMeshBuilder(bank)
    for px in (-1.12, +1.12):
        for py in (-0.54, +0.54):
            b.add_trim_box(px, py, 0.0, 0.13, 0.13, 2.15, "timber", UV_WALNUT_PILLAR)
    b.add_trim_box(0.0, -0.04, 0.0, 2.30, 0.96, 0.82, "timber", UV_PIER_PLANKS)
    b.add_card(0.0, -0.72, 1.78, 2.46, 1.32, "props", UV_PROP_AWNING_OCHRE, tilt_x=-1.30)
    b.add_card(-1.02, -0.58, 1.40, 0.56, 0.64, "props_glow", UV_PROP_LANTERN)
    b.add_card(+0.18, -0.16, 0.80, 1.96, 1.38, "coto_goods", UV_COTO_NOODLE, tilt_x=-0.10)
    return b.finalize_object("gh_market_stall_noodle")


def build_market_stall_porcelain(bank: AssetMaterialBank) -> bpy.types.Object:
    """2.5 x 1.34 x 2.45m Co To indigo-canopy Song porcelain vases & paper fans stall."""
    b = PixelMeshBuilder(bank)
    for px in (-1.12, +1.12):
        for py in (-0.54, +0.54):
            b.add_trim_box(px, py, 0.0, 0.13, 0.13, 2.15, "timber", UV_WALNUT_PILLAR)
    b.add_trim_box(0.0, -0.04, 0.0, 2.30, 0.96, 0.78, "timber", UV_PIER_PLANKS)
    b.add_card(0.0, -0.72, 1.78, 2.46, 1.32, "props", UV_PROP_AWNING_INDIGO, tilt_x=-1.30)
    b.add_card(+1.08, -0.60, 1.32, 0.64, 0.68, "props", UV_PROP_BANNER_INDIGO)
    b.add_card(-0.08, -0.10, 0.74, 2.02, 1.44, "coto_goods", UV_COTO_PORCELAIN, tilt_x=-0.12)
    return b.finalize_object("gh_market_stall_porcelain")


def build_market_stall_herbs(bank: AssetMaterialBank) -> bpy.types.Object:
    """2.45 x 1.36 x 2.10m Co To low open herb apothecary counter w/ rear drying crossbar."""
    b = PixelMeshBuilder(bank)
    for lx in (-1.08, +1.08):
        b.add_trim_box(lx, -0.44, 0.0, 0.12, 0.12, 0.76, "timber", UV_WALNUT_PILLAR)
        b.add_trim_box(lx, +0.46, 0.0, 0.12, 0.12, 1.98, "timber", UV_WALNUT_PILLAR)
    b.add_trim_box(0.0, +0.46, 1.90, 2.38, 0.12, 0.12, "timber", UV_WALNUT_BEAM)
    b.add_trim_box(0.0, -0.02, 0.68, 2.36, 0.98, 0.10, "timber", UV_PIER_PLANKS)
    b.add_trim_box(-0.58, 0.0, 0.0, 0.66, 0.50, 0.44, "props", UV_PROP_CRATES)
    b.add_trim_box(+0.58, 0.0, 0.0, 0.66, 0.50, 0.44, "props", UV_PROP_HAY_BALE)
    b.add_card(0.0, -0.06, 0.72, 1.98, 1.36, "coto_goods", UV_COTO_HERBS, tilt_x=-0.10)
    return b.finalize_object("gh_market_stall_herbs")


def build_lantern_pole(bank: AssetMaterialBank) -> bpy.types.Object:
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 0.60, 0.60, 0.34, "seawall")
    b.add_trim_box(0.0, 0.0, 0.34, 0.20, 0.20, 2.15, "timber", UV_WALNUT_PILLAR)
    b.add_trim_box(0.18, 0.0, 2.35, 0.56, 0.16, 0.16, "timber", UV_WALNUT_BEAM)
    b.add_card(0.36, 0.0, 1.58, 0.68, 0.76, "props_glow", UV_PROP_LANTERN, rot_z=0.0)
    b.add_card(0.36, 0.0, 1.58, 0.68, 0.76, "props_glow", UV_PROP_LANTERN, rot_z=math.pi * 0.5)
    return b.finalize_object("gh_lantern_pole")


def _emit_bluestone_planter_base(b: PixelMeshBuilder) -> None:
    """Low 1.84 x 1.84 x 0.13..0.16m bluestone curb + sculpted soil mound hugging sunken tree roots."""
    b.add_tiled_box(0.0, -0.81, 0.0, 1.84, 0.22, 0.13, "seawall")
    b.add_tiled_box(0.0, +0.81, 0.0, 1.84, 0.22, 0.13, "seawall")
    b.add_tiled_box(-0.81, 0.0, 0.0, 0.22, 1.40, 0.13, "seawall")
    b.add_tiled_box(+0.81, 0.0, 0.0, 0.22, 1.40, 0.13, "seawall")
    for cx in (-0.81, +0.81):
        for cy in (-0.81, +0.81):
            b.add_tiled_box(cx, cy, 0.0, 0.26, 0.26, 0.16, "bluestone")
    b.add_tiled_box(0.0, 0.0, 0.0, 1.44, 1.44, 0.11, "soil", uv_scale=0.36)
    b.add_tiled_box(0.0, 0.0, 0.11, 1.16, 1.16, 0.035, "soil", uv_scale=0.36)
    b.add_tiled_box(0.0, 0.0, 0.145, 0.68, 0.60, 0.035, "soil", uv_scale=0.36)
    b.add_tiled_box(0.0, 0.0, 0.18, 0.42, 0.36, 0.02, "soil", uv_scale=0.36)


def _emit_ws_single_tree_cutout(
    b: PixelMeshBuilder,
    width_m: float,
    tex_name: str,
    z_base: float,
    mat_key: str,
    *,
    nx: int = 4,
    nz: int = 4,
    anchor_origin_zero: bool = False,
) -> None:
    """
    Emit ONE single Wandering Sword front-facing planar cutout quad (facing -Y Blender / +Z Three.js
    toward camera), sized proportionally to the tight PNG aspect ratio with inset UVs (0.004..0.996)
    preventing RepeatWrapping edge bleed, zero X-crossing cards, and zero tilted cards.
    """
    pw, ph = _read_png_info(TEX_DIR / tex_name)[0]
    height_m = round(width_m * (float(ph) / max(1.0, float(pw))), 4)
    u_min, u_max = 0.004, 0.996
    v_min, v_max = 0.004, 0.996
    for ix in range(nx):
        fx0, fx1 = ix / nx, (ix + 1) / nx
        x0 = -0.5 * width_m + fx0 * width_m
        x1 = -0.5 * width_m + fx1 * width_m
        u0 = u_min + fx0 * (u_max - u_min)
        u1 = u_min + fx1 * (u_max - u_min)
        for iz in range(nz):
            fz0, fz1 = iz / nz, (iz + 1) / nz
            zz0 = z_base + fz0 * height_m
            zz1 = z_base + fz1 * height_m
            v0 = v_min + fz0 * (v_max - v_min)
            v1 = v_min + fz1 * (v_max - v_min)
            b._emit_quad(
                [(x0, 0.0, zz0), (x1, 0.0, zz0), (x1, 0.0, zz1), (x0, 0.0, zz1)],
                [(u0, v0), (u1, v0), (u1, v1), (u0, v1)],
                mat_key,
            )
    if anchor_origin_zero and z_base > 0.01:
        # Pure-transparent (alpha=0 corner UV) zero-height root anchor on z=0 plane so
        # ws3dProtoMeshBank keeps bb.min.y=0 and never sways/unroots potted trunk bases.
        b._emit_tri(
            [(0.0, 0.0, 0.0), (0.004, 0.0, 0.0), (0.0, 0.0, 0.004)],
            [(0.001, 0.001), (0.002, 0.001), (0.001, 0.002)],
            mat_key,
        )


def build_planter_willow(bank: AssetMaterialBank) -> bpy.types.Object:
    """Unified 1.84m low bluestone planter + native Wandering Sword weeping willow cutout sunk into soil."""
    b = PixelMeshBuilder(bank)
    _emit_bluestone_planter_base(b)
    _emit_ws_single_tree_cutout(b, 4.65, "gh_planter_willow_tree.png", 0.10, "willow_tree")
    return b.finalize_object("gh_planter_willow")


def build_planter_peach(bank: AssetMaterialBank) -> bpy.types.Object:
    """Unified 1.84m low bluestone planter + native Wandering Sword peach blossom cutout sunk into soil."""
    b = PixelMeshBuilder(bank)
    _emit_bluestone_planter_base(b)
    _emit_ws_single_tree_cutout(b, 4.50, "gh_planter_peach_tree.png", 0.10, "peach_tree")
    return b.finalize_object("gh_planter_peach")


def build_planter_pine(bank: AssetMaterialBank) -> bpy.types.Object:
    """Unified 1.84m low bluestone planter + native Wandering Sword ancient pine cutout sunk into soil."""
    b = PixelMeshBuilder(bank)
    _emit_bluestone_planter_base(b)
    _emit_ws_single_tree_cutout(b, 5.30, "gh_planter_pine_tree.png", 0.10, "pine_tree")
    return b.finalize_object("gh_planter_pine")


def build_planter_ginkgo(bank: AssetMaterialBank) -> bpy.types.Object:
    """Unified 1.84m low bluestone planter (1.88m corner posts) + golden ginkgo tree cutout."""
    b = PixelMeshBuilder(bank)
    _emit_bluestone_planter_base(b)
    _emit_ws_single_tree_cutout(b, 4.30, "gh_planter_ginkgo_tree.png", 0.10, "ginkgo_tree")
    return b.finalize_object("gh_planter_ginkgo")


def build_planter_bamboo(bank: AssetMaterialBank) -> bpy.types.Object:
    """Unified 1.84m low bluestone planter (1.88m corner posts) + Song-Ming bamboo cluster cutout."""
    b = PixelMeshBuilder(bank)
    _emit_bluestone_planter_base(b)
    _emit_ws_single_tree_cutout(b, 3.20, "gh_planter_bamboo_tree.png", 0.08, "bamboo_tree")
    return b.finalize_object("gh_planter_bamboo")


def build_sword_stele(bank: AssetMaterialBank) -> bpy.types.Object:
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 1.5, 1.1, 0.52, "seawall")
    b.add_tiled_box(0.0, 0.0, 0.52, 1.10, 0.52, 2.30, "bluestone")
    b.add_wall_panel(0.0, -0.27, 1.20, 0.90, 0.96, "props", UV_PROP_JADE_STELE, "front")
    b.add_wall_panel(0.0, +0.27, 1.20, 0.90, 0.96, "props", UV_PROP_JADE_STELE, "back")
    b.add_pitched_roof(0.0, 0.0, 2.80, 1.3, 0.8, 0.60, overhang=0.22, eave_flare=0.12, add_ribs=False, rafters=False)
    return b.finalize_object("gh_sword_stele")


def build_city_wall_segment(bank: AssetMaterialBank) -> bpy.types.Object:
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 12.0, 1.6, 0.55, "seawall")
    b.add_tiled_box(0.0, 0.0, 0.55, 12.0, 1.35, 3.05, "seawall")
    for cx in (-5.1, -3.4, -1.7, 0.0, 1.7, 3.4, 5.1):
        b.add_tiled_box(cx, -0.45, 3.60, 0.95, 0.36, 0.60, "seawall")
        b.add_tiled_box(cx, +0.45, 3.60, 0.95, 0.36, 0.60, "seawall")
    return b.finalize_object("gh_city_wall_segment")


def build_courtyard_wall(bank: AssetMaterialBank) -> bpy.types.Object:
    """8.0m modular courtyard wall w/ straight gable-less coping cap (0 mid-wall bronze finials)."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 8.0, 0.60, 0.35, "seawall")
    b.add_plaster_box(0.0, 0.0, 0.35, 8.0, 0.48, 1.72)
    b.add_pitched_roof(
        0.0,
        0.0,
        2.05,
        8.0,
        0.56,
        0.26,
        overhang_x=0.0,
        overhang_y=0.14,
        eave_flare=0.0,
        rafters=False,
        hip_roof=False,
        gable_finials=False,
    )
    return b.finalize_object("gh_courtyard_wall")


def build_wall_corner_pier(bank: AssetMaterialBank) -> bpy.types.Object:
    """0.68 x 0.68 x 2.48m square masonry corner/end pier eliminating courtyard & terrace joins."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 0.68, 0.68, 0.38, "seawall")
    b.add_plaster_box(0.0, 0.0, 0.38, 0.56, 0.56, 1.74)
    b.add_pitched_roof(
        0.0,
        0.0,
        2.10,
        0.64,
        0.64,
        0.26,
        overhang=0.10,
        eave_flare=0.02,
        hip_pinch=0.80,
        rafters=False,
        hip_roof=True,
        gable_finials=False,
    )
    return b.finalize_object("gh_wall_corner_pier")


def build_corral_fence(bank: AssetMaterialBank) -> bpy.types.Object:
    """2.00 x 0.24 x 1.05m straight vertical 0-deg Song dark walnut post-and-rail corral fence."""
    b = PixelMeshBuilder(bank)
    for px in (-0.88, +0.88):
        b.add_tiled_box(px, 0.0, 0.0, 0.24, 0.24, 0.16, "seawall")
        b.add_trim_box(px, 0.0, 0.16, 0.15, 0.15, 0.89, "timber", UV_WALNUT_PILLAR)
    # 100% level horizontal top & bottom rails
    b.add_trim_box(0.0, 0.0, 0.86, 2.00, 0.12, 0.11, "timber", UV_WALNUT_BEAM)
    b.add_trim_box(0.0, 0.0, 0.34, 2.00, 0.11, 0.10, "timber", UV_WALNUT_BEAM)
    # Vertical inner pickets
    for kx in (-0.44, 0.0, +0.44):
        b.add_trim_box(kx, 0.0, 0.12, 0.09, 0.08, 0.84, "timber", UV_WALNUT_PILLAR)
    return b.finalize_object("gh_corral_fence")


def build_corral_post(bank: AssetMaterialBank) -> bpy.types.Object:
    """0.36 x 0.36 x 1.15m Song corral corner & gate end pier joining straight fence runs cleanly."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 0.36, 0.36, 0.24, "seawall")
    b.add_trim_box(0.0, 0.0, 0.24, 0.24, 0.24, 0.82, "timber", UV_WALNUT_PILLAR)
    b.add_tiled_box(0.0, 0.0, 1.06, 0.28, 0.28, 0.09, "bluestone")
    return b.finalize_object("gh_corral_post")


def build_escort_banner_post(bank: AssetMaterialBank) -> bpy.types.Object:
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 0.90, 0.90, 0.40, "seawall")
    b.add_trim_box(0.0, 0.0, 0.40, 0.22, 0.22, 3.60, "timber", UV_WALNUT_PILLAR)
    b.add_trim_box(0.0, 0.0, 3.96, 0.22, 0.22, 0.22, "timber", UV_BRONZE_TRIM)
    b.add_card(+0.56, 0.0, 2.50, 1.10, 1.10, "props", UV_PROP_FLAG_ESCORT)
    return b.finalize_object("gh_escort_banner_post")


def build_stone_balustrade(bank: AssetMaterialBank) -> bpy.types.Object:
    """4.0 x 0.44 x 0.92m Carved Song Jiangnan bluestone lattice balustrade."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 4.0, 0.40, 0.16, "seawall")
    b.add_tiled_box(0.0, 0.0, 0.70, 4.0, 0.36, 0.12, "bluestone")
    for px in (-1.86, -0.62, +0.62, +1.86):
        b.add_tiled_box(px, 0.0, 0.0, 0.24, 0.28, 0.88, "seawall")
        b.add_tiled_box(px, 0.0, 0.86, 0.28, 0.30, 0.10, "bluestone")
    for cx in (-1.24, 0.0, +1.24):
        b.add_region_box(cx, 0.0, 0.16, 1.02, 0.18, 0.54, "timber", UV_BALUSTRADE)
    return b.finalize_object("gh_stone_balustrade")


def build_terrace_balustrade(bank: AssetMaterialBank) -> bpy.types.Object:
    """0.62 x 5.75 x 2.22m Sloped carved bluestone terrace-stair balustrade w/ full-width corner pier."""
    b = PixelMeshBuilder(bank)
    # 5 stepped stone base blocks climbing from South (-2.875, z=0) to North (+2.875, z=1.20)
    n_seg = 5
    span = 5.75
    seg_y = span / n_seg
    dz_step = spec.Y_NORTH_TERRACE / n_seg
    for k in range(n_seg):
        cy = -0.5 * span + (k + 0.5) * seg_y
        z_base = k * dz_step
        b.add_tiled_box(0.0, cy, 0.0, 0.62, seg_y + 0.04, z_base + 0.22, "seawall")
        b.add_region_box(0.0, cy, z_base + 0.20, 0.22, seg_y - 0.12, 0.52, "timber", UV_BALUSTRADE)
        b.add_tiled_box(0.0, cy, z_base + 0.72, 0.34, seg_y + 0.08, 0.12, "bluestone")
    # 5 stepped newel posts (k=0..4) + full-width top corner pier (y=+2.60 -> Z=-10.275) joining Terrace_Rail_South flush
    for k in range(n_seg):
        py = -0.5 * span + k * seg_y
        pz = k * dz_step
        b.add_tiled_box(0.0, max(-2.72, py), 0.0, 0.30, 0.30, pz + 0.90, "seawall")
        b.add_tiled_box(0.0, max(-2.72, py), pz + 0.88, 0.34, 0.34, 0.10, "bluestone")
    b.add_tiled_box(0.0, 2.60, 0.0, 0.62, 0.56, 2.12, "seawall")
    b.add_tiled_box(0.0, 2.60, 1.90, 0.64, 0.40, 0.12, "bluestone")
    b.add_tiled_box(0.0, 2.60, 2.12, 0.64, 0.58, 0.10, "bluestone")
    return b.finalize_object("gh_terrace_balustrade")


def build_shop_banner_post(bank: AssetMaterialBank) -> bpy.types.Object:
    """0.90 x 0.44 x 3.25m Song tavern/shop pole with hanging cloth pennant."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(0.0, 0.0, 0.0, 0.42, 0.42, 0.28, "seawall")
    b.add_trim_box(-0.18, 0.0, 0.28, 0.12, 0.12, 2.95, "timber", UV_WALNUT_PILLAR)
    b.add_trim_box(+0.18, 0.0, 2.96, 0.84, 0.10, 0.10, "timber", UV_WALNUT_BEAM)
    b.add_card(+0.22, 0.0, 2.15, 0.72, 0.80, "props", UV_PROP_BANNER_TEA)
    return b.finalize_object("gh_shop_banner_post")


# ==============================================================================
# LIVED-IN TOWN CLUTTER GLBs (18C SONG-MING MARKET PROPS)
# ==============================================================================
def build_tea_table_set(bank: AssetMaterialBank) -> bpy.types.Object:
    """1.70 x 1.45 x 0.85m Song square walnut tea table, 2 benches, ceramic teapot & cups."""
    b = PixelMeshBuilder(bank)
    # Table legs + tabletop
    for lx in (-0.34, +0.34):
        for ly in (-0.34, +0.34):
            b.add_trim_box(lx, ly, 0.0, 0.09, 0.09, 0.68, "timber", UV_WALNUT_PILLAR)
    b.add_trim_box(0.0, 0.0, 0.68, 0.90, 0.90, 0.07, "timber", UV_WALNUT_BEAM)
    # 2 side wooden benches
    for by in (-0.64, +0.64):
        b.add_trim_box(0.0, by, 0.42, 0.86, 0.26, 0.06, "timber", UV_PIER_PLANKS)
        b.add_trim_box(-0.34, by, 0.0, 0.08, 0.22, 0.42, "timber", UV_WALNUT_PILLAR)
        b.add_trim_box(+0.34, by, 0.0, 0.08, 0.22, 0.42, "timber", UV_WALNUT_PILLAR)
    # Small glazed stoneware teapot on table center (opaque oxblood glaze, 0 alpha holes!)
    b.add_cylinder_ring(0.0, 0.0, 0.75, [(0.06, 0.0), (0.10, 0.06), (0.09, 0.12), (0.04, 0.16), (0.01, 0.18)], 8, "timber", UV_RED_LACQUER)
    return b.finalize_object("gh_tea_table_set")


def build_umbrella_canopy(bank: AssetMaterialBank) -> bpy.types.Object:
    """2.1m octagonal market bamboo parasol over rustic crate & wine-jar stall."""
    b = PixelMeshBuilder(bank)
    b.add_trim_box(0.0, 0.0, 0.0, 0.12, 0.12, 2.55, "timber", UV_WALNUT_PILLAR)
    # Octagonal pitched oiled-cloth umbrella canopy (z=2.05..2.68)
    n = 8
    r_outer = 1.05
    r_top = 0.08
    z0, z1 = 2.02, 2.68
    u0, v0, u1, v1 = UV_PROP_AWNING_OCHRE
    du, dv = u1 - u0, v1 - v0
    uc = 0.5 * (u0 + u1)
    edge_bot = 2.0 * r_outer * math.sin(math.pi / n)
    edge_top = 2.0 * r_top * math.sin(math.pi / n)
    slope_len = math.hypot(r_outer - r_top, z1 - z0)
    uw_bot = min(du, edge_bot * PROP_TARGET_TPM / PROP_TEX_SIZE)
    uw_top = min(du, max(0.02 * du, edge_top * PROP_TARGET_TPM / PROP_TEX_SIZE))
    vh_span = min(dv, slope_len * PROP_TARGET_TPM / PROP_TEX_SIZE)
    for k in range(n):
        a0 = 2.0 * math.pi * k / n
        a1 = 2.0 * math.pi * (k + 1) / n
        p0 = (r_outer * math.cos(a0), r_outer * math.sin(a0), z0)
        p1 = (r_outer * math.cos(a1), r_outer * math.sin(a1), z0)
        pt1 = (r_top * math.cos(a1), r_top * math.sin(a1), z1)
        pt0 = (r_top * math.cos(a0), r_top * math.sin(a0), z1)
        b._emit_quad(
            [p0, p1, pt1, pt0],
            [(uc - 0.5 * uw_bot, v0), (uc + 0.5 * uw_bot, v0), (uc + 0.5 * uw_top, v0 + vh_span), (uc - 0.5 * uw_top, v0 + vh_span)],
            "props",
        )
    # Small rustic table & market crates underneath (opaque glazed ceramic jar!)
    b.add_trim_box(0.0, 0.35, 0.0, 1.35, 0.70, 0.70, "timber", UV_PIER_PLANKS)
    b.add_trim_box(-0.32, 0.35, 0.70, 0.52, 0.45, 0.36, "props", UV_PROP_CRATES)
    b.add_cylinder_ring(+0.32, 0.35, 0.70, [(0.12, 0.0), (0.18, 0.14), (0.14, 0.28), (0.09, 0.34)], 8, "timber", UV_RED_LACQUER)
    return b.finalize_object("gh_umbrella_canopy")


def build_barrel_jars_cluster(bank: AssetMaterialBank) -> bpy.types.Object:
    """1.35 x 1.05 x 0.95m group of 3D ceramic wine/pickle jars, timber crate & barrel."""
    b = PixelMeshBuilder(bank)
    b.add_trim_box(-0.34, -0.10, 0.0, 0.58, 0.52, 0.52, "props", UV_PROP_CRATES)
    # 2 sculpted potbellied Song wine vats (opaque ceramic/bronze lathe, 0 alpha holes!)
    b.add_cylinder_ring(+0.28, -0.14, 0.0, [(0.18, 0.0), (0.28, 0.24), (0.26, 0.48), (0.14, 0.62), (0.16, 0.68)], 8, "timber", UV_RED_LACQUER)
    b.add_cylinder_ring(+0.18, +0.30, 0.0, [(0.14, 0.0), (0.22, 0.18), (0.20, 0.38), (0.11, 0.48)], 8, "timber", UV_BRONZE_TRIM)
    b.add_cylinder_ring(-0.28, +0.32, 0.0, [(0.19, 0.0), (0.24, 0.28), (0.24, 0.56), (0.19, 0.78)], 8, "timber", UV_WALNUT_PILLAR)
    return b.finalize_object("gh_barrel_jars_cluster")


def build_stone_bench(bank: AssetMaterialBank) -> bpy.types.Object:
    """1.85 x 0.55 x 0.48m carved Jiangnan bluestone street & plaza bench."""
    b = PixelMeshBuilder(bank)
    b.add_tiled_box(-0.68, 0.0, 0.0, 0.28, 0.46, 0.36, "seawall")
    b.add_tiled_box(+0.68, 0.0, 0.0, 0.28, 0.46, 0.36, "seawall")
    b.add_tiled_box(0.0, 0.0, 0.36, 1.85, 0.54, 0.12, "bluestone")
    return b.finalize_object("gh_stone_bench")


def build_drying_rack(bank: AssetMaterialBank) -> bpy.types.Object:
    """1.80 x 0.70 x 1.75m bamboo A-frame drying rack w/ dyed cloth & herb/bamboo bundles."""
    b = PixelMeshBuilder(bank)
    for sx in (-0.82, +0.82):
        b.add_trim_box(sx, -0.22, 0.0, 0.10, 0.10, 1.65, "timber", UV_WALNUT_PILLAR)
        b.add_trim_box(sx, +0.22, 0.0, 0.10, 0.10, 1.65, "timber", UV_WALNUT_PILLAR)
        b.add_trim_box(sx, 0.0, 0.55, 0.09, 0.48, 0.08, "timber", UV_WALNUT_BEAM)
    b.add_trim_box(0.0, 0.0, 1.56, 1.82, 0.10, 0.10, "timber", UV_WALNUT_BEAM)
    # Draped indigo cloth panel & herb/bamboo bundles
    b.add_card(-0.36, -0.06, 0.62, 0.68, 0.96, "props", UV_PROP_BANNER_INDIGO)
    b.add_card(+0.38, -0.06, 0.66, 0.64, 0.90, "props", UV_PROP_BANNER_TEA)
    b.add_trim_box(0.0, 0.0, 0.0, 1.15, 0.48, 0.32, "props", UV_PROP_BAMBOO)
    return b.finalize_object("gh_drying_rack")


def build_potted_greenery(bank: AssetMaterialBank) -> bpy.types.Object:
    """0.72 x 0.72m Song stoneware urn planter with native Wandering Sword bonsai cutout rooted in soil."""
    b = PixelMeshBuilder(bank)
    b.add_cylinder_ring(0.0, 0.0, 0.0, [(0.22, 0.0), (0.34, 0.24), (0.32, 0.48), (0.28, 0.54)], 8, "timber", UV_BRONZE_TRIM)
    b.add_tiled_box(0.0, 0.0, 0.48, 0.44, 0.44, 0.06, "soil", uv_scale=0.36)
    b.add_tiled_box(0.0, 0.0, 0.54, 0.30, 0.30, 0.02, "soil", uv_scale=0.36)
    _emit_ws_single_tree_cutout(
        b,
        1.32,
        "gh_potted_bonsai.png",
        0.44,
        "potted_bonsai",
        nx=2,
        nz=2,
        anchor_origin_zero=True,
    )
    return b.finalize_object("gh_potted_greenery")


def build_mooring_bollard(bank: AssetMaterialBank) -> bpy.types.Object:
    """0.42 x 0.42 x 0.92m sturdy dock timber mooring post w/ bronze cap & rope base."""
    b = PixelMeshBuilder(bank)
    b.add_trim_box(0.0, 0.0, 0.0, 0.38, 0.38, 0.16, "props", UV_PROP_HAY_BALE)
    b.add_trim_box(0.0, 0.0, 0.16, 0.24, 0.24, 0.68, "timber", UV_WALNUT_PILLAR)
    b.add_trim_box(0.0, 0.0, 0.78, 0.28, 0.28, 0.14, "timber", UV_BRONZE_TRIM)
    return b.finalize_object("gh_mooring_bollard")


def build_hitching_post(bank: AssetMaterialBank) -> bpy.types.Object:
    """1.80 x 0.72 x 1.05m horse hitching rail w/ stone post bases & wooden trough."""
    b = PixelMeshBuilder(bank)
    for sx in (-0.78, +0.78):
        b.add_tiled_box(sx, -0.14, 0.0, 0.28, 0.28, 0.22, "seawall")
        b.add_trim_box(sx, -0.14, 0.22, 0.16, 0.16, 0.82, "timber", UV_WALNUT_PILLAR)
    b.add_trim_box(0.0, -0.14, 0.92, 1.80, 0.14, 0.12, "timber", UV_WALNUT_BEAM)
    b.add_trim_box(0.0, +0.18, 0.0, 1.25, 0.44, 0.36, "timber", UV_PIER_PLANKS)
    return b.finalize_object("gh_hitching_post")


# ==============================================================================
# UNIFIED BLUESTONE + VERTEX-WEATHERED LANDSCAPE.GLB + EXTENDED INVERTED-L PIER
# ==============================================================================
def _compute_ground_weathering_color(wx: float, wz: float) -> Tuple[int, int, int, int]:
    """
    Computes crisp lived-in vertex color (0..255) for town paving:
      - Main road corridors (E-W Avenue & Central N-S Avenue) stay warm sunlit clear
      - Dark damp moss patina hugs building walls, courtyards, seawall, and planters
    """
    h1 = math.sin(wx * 0.41 + wz * 0.37) * 0.5 + math.cos(wx * 0.93 - wz * 0.79) * 0.5
    on_main_road = (spec.MAIN_AVE_Z0 <= wz <= spec.MAIN_AVE_Z1) or (-6.5 <= wx <= 6.5 and -9.0 <= wz <= spec.HARBOR_EDGE_Z)
    tone = (0.99 + 0.03 * h1) if on_main_road else (0.92 + 0.04 * h1)

    # Measure minimum distance to building footprints, walls, seawall, and planters
    min_d = 9.0
    for b in spec.BUILDING_PLACEMENTS:
        for (x0, x1, z0, z1) in b["solid_boxes"]:
            dx = max(x0 - wx, 0.0, wx - x1)
            dz = max(z0 - wz, 0.0, wz - z1)
            min_d = min(min_d, math.hypot(dx, dz))
    for w in spec.WALL_SEGMENTS:
        x0, x1, z0, z1 = w["bounds"]
        dx = max(x0 - wx, 0.0, wx - x1)
        dz = max(z0 - wz, 0.0, wz - z1)
        min_d = min(min_d, math.hypot(dx, dz))
    min_d = min(min_d, abs(spec.SOUTH_SEAWALL_Z - wz))
    for t in spec.TREE_PLACEMENTS:
        if not t["id"].startswith("Ext_"):
            min_d = min(min_d, max(0.0, math.hypot(wx - float(t["wx"]), wz - float(t["wz"])) - 0.92))

    # Wall/planter footing grime & olive-moss undertone (lighter on main road traffic corridors)
    grime_scale = 0.08 if on_main_road else 0.22
    grime = max(0.0, min(1.0, (1.15 - min_d) / 1.15))
    r = tone * (1.0 - grime * grime_scale)
    g = tone * (1.0 - grime * (grime_scale * 0.6))
    b = tone * (1.0 - grime * grime_scale)
    return (
        max(140, min(255, int(round(r * 255.0)))),
        max(145, min(255, int(round(g * 255.0)))),
        max(135, min(255, int(round(b * 255.0)))),
        255,
    )


def build_landscape_glb() -> None:
    clear_scene()
    m_bluestone = make_pixel_material("mat_paving_bluestone", "gh_bluestone_avenue.png", roughness=0.88)
    m_courtyard = make_pixel_material("mat_paving_courtyard", "gh_courtyard_slate.png", roughness=0.90)
    m_cliff = make_pixel_material("mat_cliff_seawall", "gh_seawall_stone.png", roughness=0.90)
    m_pier = make_pixel_material("mat_paving_pier_cedar", "gh_walnut_timber_trim.png", roughness=0.84)
    m_turf = make_pixel_material("mat_turf_apron", "terrain_olive_grass.png", roughness=0.92)
    m_seabed = make_pixel_material("mat_shoal_seabed", "dtd_shore_pebbles.png", roughness=0.94)

    mats = [m_bluestone, m_courtyard, m_cliff, m_pier, m_turf, m_seabed]
    bm_ground = bmesh.new()
    uv_ground = bm_ground.loops.layers.uv.new("UVMap")
    bm_cliff = bmesh.new()
    uv_cliff = bm_cliff.loops.layers.uv.new("UVMap")

    # Store world (wx, wz) and flags per ground quad directly so colors align 1:1
    ground_face_flags: List[Tuple[bool, bool]] = []

    def emit_ground_quad(
        wx0: float,
        wx1: float,
        wz0: float,
        wz1: float,
        wy: float,
        mat_idx: int,
        uvs: Optional[List[Tuple[float, float]]] = None,
        is_town: bool = True,
        is_gutter: bool = False,
    ) -> None:
        pts = [(wx0, -wz1, wy), (wx1, -wz1, wy), (wx1, -wz0, wy), (wx0, -wz0, wy)]
        verts = [bm_ground.verts.new(p) for p in pts]
        try:
            f = bm_ground.faces.new(verts)
        except ValueError:
            return
        f.material_index = mat_idx
        f.smooth = False
        if uvs is None:
            uvs = [
                (wx0 * TILE_SCALE, wz1 * TILE_SCALE),
                (wx1 * TILE_SCALE, wz1 * TILE_SCALE),
                (wx1 * TILE_SCALE, wz0 * TILE_SCALE),
                (wx0 * TILE_SCALE, wz0 * TILE_SCALE),
            ]
        for loop, uv in zip(f.loops, uvs):
            loop[uv_ground].uv = uv
        ground_face_flags.append((is_town, is_gutter))

    def emit_vertical_wall(
        p0: Tuple[float, float],
        p1: Tuple[float, float],
        y_bot: float,
        y_top: float,
        mat_idx: int,
        breaks_x: Optional[Sequence[float]] = None,
        breaks_z: Optional[Sequence[float]] = None,
    ) -> None:
        x0, z0 = p0
        x1, z1 = p1
        pts_2d: List[Tuple[float, float]]
        if breaks_x is not None and abs(z0 - z1) < 1e-6 and abs(x1 - x0) > 1e-6:
            lo, hi = (x0, x1) if x0 < x1 else (x1, x0)
            mids = [bx for bx in breaks_x if lo + 1e-5 < bx < hi - 1e-5]
            seq_x = [x0, *mids, x1] if x1 > x0 else [x0, *reversed(mids), x1]
            pts_2d = [(sx, z0) for sx in seq_x]
        elif breaks_z is not None and abs(x0 - x1) < 1e-6 and abs(z1 - z0) > 1e-6:
            lo, hi = (z0, z1) if z0 < z1 else (z1, z0)
            mids = [bz for bz in breaks_z if lo + 1e-5 < bz < hi - 1e-5]
            seq_z = [z0, *mids, z1] if z1 > z0 else [z0, *reversed(mids), z1]
            pts_2d = [(x0, sz) for sz in seq_z]
        else:
            pts_2d = [p0, p1]

        acc_len = 0.0
        v0, v1 = 0.0, (y_top - y_bot) * TILE_SCALE
        for k in range(len(pts_2d) - 1):
            ax, az = pts_2d[k]
            bx, bz = pts_2d[k + 1]
            seg_len = math.hypot(bx - ax, bz - az)
            if seg_len <= 1e-6:
                continue
            pts = [(ax, -az, y_bot), (bx, -bz, y_bot), (bx, -bz, y_top), (ax, -az, y_top)]
            verts = [bm_cliff.verts.new(p) for p in pts]
            try:
                f = bm_cliff.faces.new(verts)
            except ValueError:
                acc_len += seg_len
                continue
            f.material_index = mat_idx
            f.smooth = False
            u0 = acc_len * TILE_SCALE
            u1 = (acc_len + seg_len) * TILE_SCALE
            for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                loop[uv_cliff].uv = uv
            acc_len += seg_len

    # 3. 3-Layer Co To street edge transition: (1) inner stone runner + (2) recessed gutter + (3) raised curb
    nx0, nx1, nz0, nz1 = spec.NORTH_TERRACE_BOUNDS
    sx0, sx1, sz0, sz1 = spec.GRAND_STAIR_BOUNDS
    lx0, lx1, lz0, lz1 = spec.LANDING_STAIR_BOUNDS
    avenue_rects = [p["bounds"] for p in spec.PAVING_ZONES if p["kind"] == "avenue"]

    ave_z0 = round(spec.MAIN_AVE_Z0, 4)
    ave_z1 = round(spec.MAIN_AVE_Z1, 4)
    z_n_curb_out = round(ave_z0 - 0.42, 4)
    z_n_gut_in = round(ave_z0 - 0.18, 4)
    z_n_run_in = round(ave_z0 + 0.22, 4)
    z_s_run_in = round(ave_z1 - 0.22, 4)
    z_s_gut_out = round(ave_z1 + 0.18, 4)
    z_s_curb_out = round(ave_z1 + 0.42, 4)

    x_w_curb_out = -6.92
    x_w_gut_out = -6.68
    x_w_gut_in = -6.50
    x_w_run_in = -6.28
    x_e_run_in = 6.28
    x_e_gut_in = 6.50
    x_e_gut_out = 6.68
    x_e_curb_out = 6.92
    x_span_w0 = round(spec.WALL_WEST_X + 0.4, 4)
    x_span_e1 = round(spec.WALL_EAST_X - 0.4, 4)

    ew_n_spans = ((x_span_w0, -37.8), (-34.8, -32.0), (-28.6, x_w_curb_out), (x_e_curb_out, 24.1), (27.68, x_span_e1))
    ew_s_spans = ((x_span_w0, x_w_curb_out), (x_e_curb_out, x_span_e1))
    ns_spans = ((-9.0, z_n_curb_out), (z_s_curb_out, 13.60))

    # Mitered L-corner street bands: continuous runner (+0.010), gutter (-0.028), curb (+0.028) around all 4 plaza corners.
    ew_n_run_spans = ((x_span_w0, -37.8), (-34.8, -32.0), (-28.6, x_w_run_in), (x_e_run_in, 24.1), (27.68, x_span_e1))
    ew_n_gut_spans = ((x_span_w0, -37.8), (-34.8, -32.0), (-28.6, x_w_gut_in), (x_e_gut_in, 24.1), (27.68, x_span_e1))
    ew_n_curb_spans = ((x_span_w0, -37.8), (-34.8, -32.0), (-28.6, x_w_gut_out), (x_e_gut_out, 24.1), (27.68, x_span_e1))
    ew_s_run_spans = ((x_span_w0, x_w_run_in), (x_e_run_in, x_span_e1))
    ew_s_gut_spans = ((x_span_w0, x_w_gut_in), (x_e_gut_in, x_span_e1))
    ew_s_curb_spans = ((x_span_w0, x_w_gut_out), (x_e_gut_out, x_span_e1))
    ns_run_spans = ((-9.0, ave_z0), (ave_z1, 13.60))
    ns_gut_spans = ((-9.0, z_n_gut_in), (z_s_gut_out, 13.60))
    ns_curb_spans = ns_spans

    runner_rects = [
        *((a0, a1, ave_z0, z_n_run_in) for (a0, a1) in ew_n_run_spans),
        *((a0, a1, z_s_run_in, ave_z1) for (a0, a1) in ew_s_run_spans),
        *((x_w_gut_in, x_w_run_in, z0, z1) for (z0, z1) in ns_run_spans),
        *((x_e_run_in, x_e_gut_in, z0, z1) for (z0, z1) in ns_run_spans),
    ]
    gutter_rects = [
        *((a0, a1, z_n_gut_in, ave_z0) for (a0, a1) in ew_n_gut_spans),
        *((a0, a1, ave_z1, z_s_gut_out) for (a0, a1) in ew_s_gut_spans),
        *((x_w_gut_out, x_w_gut_in, z0, z1) for (z0, z1) in ns_gut_spans),
        *((x_e_gut_in, x_e_gut_out, z0, z1) for (z0, z1) in ns_gut_spans),
    ]
    curb_rects = [
        *((a0, a1, z_n_curb_out, z_n_gut_in) for (a0, a1) in ew_n_curb_spans),
        *((a0, a1, z_s_gut_out, z_s_curb_out) for (a0, a1) in ew_s_curb_spans),
        *((x_w_curb_out, x_w_gut_out, z0, z1) for (z0, z1) in ns_curb_spans),
        *((x_e_gut_out, x_e_curb_out, z0, z1) for (z0, z1) in ns_curb_spans),
    ]

    xs_base = {
        spec.WALL_WEST_X, x_span_w0, -45.2, -37.8, -35.8, -34.8, -32.0, -28.6, -24.5,
        -9.7, -9.2, x_w_curb_out, x_w_gut_out, x_w_gut_in, x_w_run_in,
        -4.0, -2.35, -2.0, 2.0, 2.35, 4.0,
        x_e_run_in, x_e_gut_in, x_e_gut_out, x_e_curb_out, 9.2, 9.7,
        13.0, 24.1, 27.68, 38.0, 45.2, x_span_e1, spec.WALL_EAST_X,
    }
    grand_step0_z = round(sz0 + (sz1 - sz0) / spec.GRAND_STAIR_STEPS, 6)
    zs_base = {
        spec.WALL_NORTH_Z, -22.1, -18.0, -15.5, -13.7, -13.5, -9.0, -8.5, grand_step0_z, -5.0, -3.25,
        z_n_curb_out, z_n_gut_in, ave_z0, z_n_run_in,
        z_s_run_in, ave_z1, z_s_gut_out, z_s_curb_out,
        11.60, 13.60, spec.SOUTH_SEAWALL_Z,
    }
    def subdivide_breaks(vals: set[float], max_step: float = 2.6) -> List[float]:
        s = sorted(vals)
        out = [s[0]]
        for nxt in s[1:]:
            prev = out[-1]
            span = nxt - prev
            if span > max_step:
                n_sub = int(math.ceil(span / max_step))
                for k in range(1, n_sub):
                    out.append(prev + span * k / n_sub)
            out.append(nxt)
        return out

    xs = subdivide_breaks(xs_base, 2.6)
    zs = subdivide_breaks(zs_base, 2.6)

    # 1. Outer grass skirt framing North behind Wall_North and West/East outside walls (subdivided along xs/zs)
    outer_xs = [spec.WORLD_MIN_X, *xs, spec.WORLD_MAX_X]
    for ix_o in range(len(outer_xs) - 1):
        emit_ground_quad(outer_xs[ix_o], outer_xs[ix_o + 1], spec.WORLD_MIN_Z, spec.WALL_NORTH_Z, 0.0, 4, is_town=False)
    for iz_o in range(len(zs) - 1):
        za, zb = zs[iz_o], zs[iz_o + 1]
        if zb <= spec.GATE_OPEN_Z0 + 1e-5 or za >= spec.GATE_OPEN_Z1 - 1e-5:
            emit_ground_quad(spec.WORLD_MIN_X, spec.WALL_WEST_X, za, zb, 0.0, 4, is_town=False)
            emit_ground_quad(spec.WALL_EAST_X, spec.WORLD_MAX_X, za, zb, 0.0, 4, is_town=False)
    # West & East Gatehouse open threshold bluestone aprons flush to [WORLD_MIN_X, WORLD_MAX_X] (matching zs breaks)
    gate_zs = [z for z in zs if ave_z0 - 1e-5 <= z <= ave_z1 + 1e-5]
    for iz in range(len(gate_zs) - 1):
        emit_ground_quad(spec.WORLD_MIN_X, spec.WALL_WEST_X, gate_zs[iz], gate_zs[iz + 1], spec.Y_TOWN, 0, is_town=True)
        emit_ground_quad(spec.WALL_EAST_X, spec.WORLD_MAX_X, gate_zs[iz], gate_zs[iz + 1], spec.Y_TOWN, 0, is_town=True)

    # Layer 1 (0.22m inner pale runner +0.010m) + Layer 2 (0.18m recessed gutter -0.028m) + Layer 3 (0.24m raised curb +0.028m)
    y_run, y_gut, y_curb = spec.Y_TOWN + 0.010, spec.Y_TOWN - 0.028, spec.Y_TOWN + 0.028

    for ix in range(len(xs) - 1):
        ax0, ax1 = xs[ix], xs[ix + 1]
        cx = 0.5 * (ax0 + ax1)
        for iz in range(len(zs) - 1):
            az0, az1 = zs[iz], zs[iz + 1]
            cz = 0.5 * (az0 + az1)
            if (lx0 - 0.35 - 1e-4 <= cx <= lx1 + 0.35 + 1e-4) and lz0 - 1e-4 <= cz <= lz1 + 1e-4:
                continue
            if nx0 - 1e-4 <= cx <= nx1 + 1e-4 and nz0 - 1e-4 <= cz <= nz1 + 1e-4:
                emit_ground_quad(ax0, ax1, az0, az1, spec.Y_NORTH_TERRACE, 0, is_town=True)
                continue
            if sx0 - 1e-4 <= cx <= sx1 + 1e-4 and sz0 - 1e-4 <= cz <= sz1 + 1e-4:
                continue
            if any(rx0 - 1e-4 <= cx <= rx1 + 1e-4 and rz0 - 1e-4 <= cz <= rz1 + 1e-4 for (rx0, rx1, rz0, rz1) in runner_rects):
                emit_ground_quad(ax0, ax1, az0, az1, y_run, 0, is_town=True)
                continue
            if any(gx0 - 1e-4 <= cx <= gx1 + 1e-4 and gz0 - 1e-4 <= cz <= gz1 + 1e-4 for (gx0, gx1, gz0, gz1) in gutter_rects):
                emit_ground_quad(ax0, ax1, az0, az1, y_gut, 1, is_town=True, is_gutter=True)
                continue
            if any(kx0 - 1e-4 <= cx <= kx1 + 1e-4 and kz0 - 1e-4 <= cz <= kz1 + 1e-4 for (kx0, kx1, kz0, kz1) in curb_rects):
                emit_ground_quad(ax0, ax1, az0, az1, y_curb, 2, is_town=True)
                continue
            in_ave = any(bx0 - 1e-4 <= cx <= bx1 + 1e-4 and bz0 - 1e-4 <= cz <= bz1 + 1e-4 for (bx0, bx1, bz0, bz1) in avenue_rects)
            emit_ground_quad(ax0, ax1, az0, az1, spec.Y_TOWN, 0 if in_ave else 1, is_town=True)

    # Subdivided vertical walls for continuous L-turned 3-tier street transitions (0 T-junctions, 0 corner gaps, 0 inverted/buried faces)
    for cz0, cz1 in ((-9.0, z_n_run_in), (z_s_run_in, 13.60)):
        emit_vertical_wall((x_w_run_in, cz1), (x_w_run_in, cz0), spec.Y_TOWN, y_run, 2, breaks_z=zs)
        emit_vertical_wall((x_e_run_in, cz0), (x_e_run_in, cz1), spec.Y_TOWN, y_run, 2, breaks_z=zs)
    for cz0, cz1 in ns_run_spans:
        emit_vertical_wall((x_w_gut_in, cz0), (x_w_gut_in, cz1), y_gut, y_run, 2, breaks_z=zs)
        emit_vertical_wall((x_e_gut_in, cz1), (x_e_gut_in, cz0), y_gut, y_run, 2, breaks_z=zs)
    for cz0, cz1 in ns_gut_spans:
        emit_vertical_wall((x_w_gut_out, cz1), (x_w_gut_out, cz0), y_gut, y_curb, 2, breaks_z=zs)
        emit_vertical_wall((x_e_gut_out, cz0), (x_e_gut_out, cz1), y_gut, y_curb, 2, breaks_z=zs)
    for cz0, cz1 in ns_curb_spans:
        emit_vertical_wall((x_w_curb_out, cz0), (x_w_curb_out, cz1), spec.Y_TOWN, y_curb, 2, breaks_z=zs)
        emit_vertical_wall((x_e_curb_out, cz1), (x_e_curb_out, cz0), spec.Y_TOWN, y_curb, 2, breaks_z=zs)
    # Visible gutter end-caps ONLY at North Terrace foot (Z=-9.0) & South Seawall Kerb foot (Z=13.60)
    emit_vertical_wall((x_w_gut_out, -9.0), (x_w_gut_in, -9.0), y_gut, spec.Y_TOWN, 2)
    emit_vertical_wall((x_e_gut_in, -9.0), (x_e_gut_out, -9.0), y_gut, spec.Y_TOWN, 2)
    emit_vertical_wall((x_w_gut_in, 13.60), (x_w_gut_out, 13.60), y_gut, spec.Y_TOWN, 2)
    emit_vertical_wall((x_e_gut_out, 13.60), (x_e_gut_in, 13.60), y_gut, spec.Y_TOWN, 2)

    for cx0, cx1 in ew_n_run_spans:
        emit_vertical_wall((cx0, z_n_run_in), (cx1, z_n_run_in), spec.Y_TOWN, y_run, 2, breaks_x=xs)
    for cx0, cx1 in ew_n_gut_spans:
        emit_vertical_wall((cx1, ave_z0), (cx0, ave_z0), y_gut, y_run, 2, breaks_x=xs)
    for cx0, cx1 in ew_n_curb_spans:
        emit_vertical_wall((cx0, z_n_gut_in), (cx1, z_n_gut_in), y_gut, y_curb, 2, breaks_x=xs)
    for cx0, cx1 in ew_n_spans:
        emit_vertical_wall((cx1, z_n_curb_out), (cx0, z_n_curb_out), spec.Y_TOWN, y_curb, 2, breaks_x=xs)
    # True open end-caps on North E-W spans (gate margins & alley/apron mouths only; corner L-turns stay flush!)
    for cx_cap in (x_span_w0, -34.8, -28.6, 27.68):
        emit_vertical_wall((cx_cap, ave_z0), (cx_cap, z_n_run_in), spec.Y_TOWN, y_run, 2)
        emit_vertical_wall((cx_cap, ave_z0), (cx_cap, z_n_gut_in), y_gut, spec.Y_TOWN, 2)
        emit_vertical_wall((cx_cap, z_n_curb_out), (cx_cap, z_n_gut_in), spec.Y_TOWN, y_curb, 2)
    for cx_cap in (-37.8, -32.0, 24.1, x_span_e1):
        emit_vertical_wall((cx_cap, z_n_run_in), (cx_cap, ave_z0), spec.Y_TOWN, y_run, 2)
        emit_vertical_wall((cx_cap, z_n_gut_in), (cx_cap, ave_z0), y_gut, spec.Y_TOWN, 2)
        emit_vertical_wall((cx_cap, z_n_gut_in), (cx_cap, z_n_curb_out), spec.Y_TOWN, y_curb, 2)

    for cx0, cx1 in ew_s_run_spans:
        emit_vertical_wall((cx1, z_s_run_in), (cx0, z_s_run_in), spec.Y_TOWN, y_run, 2, breaks_x=xs)
    for cx0, cx1 in ew_s_gut_spans:
        emit_vertical_wall((cx0, ave_z1), (cx1, ave_z1), y_gut, y_run, 2, breaks_x=xs)
    for cx0, cx1 in ew_s_curb_spans:
        emit_vertical_wall((cx1, z_s_gut_out), (cx0, z_s_gut_out), y_gut, y_curb, 2, breaks_x=xs)
    for cx0, cx1 in ew_s_spans:
        emit_vertical_wall((cx0, z_s_curb_out), (cx1, z_s_curb_out), spec.Y_TOWN, y_curb, 2, breaks_x=xs)
    for cx_cap in (x_span_w0,):
        emit_vertical_wall((cx_cap, z_s_run_in), (cx_cap, ave_z1), spec.Y_TOWN, y_run, 2)
        emit_vertical_wall((cx_cap, z_s_gut_out), (cx_cap, ave_z1), y_gut, spec.Y_TOWN, 2)
        emit_vertical_wall((cx_cap, z_s_gut_out), (cx_cap, z_s_curb_out), spec.Y_TOWN, y_curb, 2)
    for cx_cap in (x_span_e1,):
        emit_vertical_wall((cx_cap, ave_z1), (cx_cap, z_s_run_in), spec.Y_TOWN, y_run, 2)
        emit_vertical_wall((cx_cap, ave_z1), (cx_cap, z_s_gut_out), y_gut, spec.Y_TOWN, 2)
        emit_vertical_wall((cx_cap, z_s_curb_out), (cx_cap, z_s_gut_out), spec.Y_TOWN, y_curb, 2)

    # Sub-surface mat_paving_courtyard backing strips (Y = Y_TOWN - 0.032, 0.85m wide, non-overlapping)
    # sealing every trench centerline and North Terrace retaining wall foot against sub-pixel bleed.
    y_back = spec.Y_TOWN - 0.032
    backing_strips = (
        # North Terrace retaining wall feet (0.85m centered on nz0=-22.10, nx0=-9.20, nx1=+9.20, nz1=-9.00)
        (-9.625, 9.625, -22.525, -21.675),
        (-9.625, -8.775, -21.675, -8.575),
        (8.775, 9.625, -21.675, -8.575),
        (-8.775, -4.00, -9.425, -8.575),
        (4.00, 8.775, -9.425, -8.575),
        # West & East N-S trench centerlines (X = -6.59 +- 0.425 and +6.59 +- 0.425)
        (-7.015, -6.165, -8.575, 3.935),
        (-7.015, -6.165, 9.865, 13.95),
        (6.165, 7.015, -8.575, 3.935),
        (6.165, 7.015, 9.865, 13.95),
        # North E-W trench centerlines (Z = 3.51 +- 0.425 = [3.085, 3.935])
        (-45.75, -37.70, 3.085, 3.935),
        (-34.90, -31.90, 3.085, 3.935),
        (-28.70, -7.015, 3.085, 3.935),
        (7.015, 24.20, 3.085, 3.935),
        (27.58, 45.75, 3.085, 3.935),
        # South E-W trench centerlines (Z = 10.29 +- 0.425 = [9.865, 10.715])
        (-45.75, -7.015, 9.865, 10.715),
        (7.015, 45.75, 9.865, 10.715),
    )
    back_xs_all = sorted({v for r in backing_strips for v in (r[0], r[1])})
    back_zs_all = sorted({v for r in backing_strips for v in (r[2], r[3])})
    for bx0, bx1, bz0, bz1 in backing_strips:
        bxs = [bx0, *[x for x in back_xs_all if bx0 + 1e-5 < x < bx1 - 1e-5], bx1]
        bzs = [bz0, *[z for z in back_zs_all if bz0 + 1e-5 < z < bz1 - 1e-5], bz1]
        for ix_b in range(len(bxs) - 1):
            for iz_b in range(len(bzs) - 1):
                emit_ground_quad(bxs[ix_b], bxs[ix_b + 1], bzs[iz_b], bzs[iz_b + 1], y_back, 1, is_town=True, is_gutter=True)

    # 3. 90-degree Vertical Cut-Stone Retaining Walls around North Terrace (subdivided on xs/zs)
    emit_vertical_wall((nx1, nz0), (nx0, nz0), spec.Y_TOWN, spec.Y_NORTH_TERRACE, 2, breaks_x=xs)
    emit_vertical_wall((nx0, nz0), (nx0, nz1), spec.Y_TOWN, spec.Y_NORTH_TERRACE, 2, breaks_z=zs)
    emit_vertical_wall((nx1, nz1), (nx1, nz0), spec.Y_TOWN, spec.Y_NORTH_TERRACE, 2, breaks_z=zs)
    emit_vertical_wall((nx0, nz1), (sx0, nz1), spec.Y_TOWN, spec.Y_NORTH_TERRACE, 2, breaks_x=xs)
    emit_vertical_wall((sx1, nz1), (nx1, nz1), spec.Y_TOWN, spec.Y_NORTH_TERRACE, 2, breaks_x=xs)

    # 4. Pure Bluestone Grand Staircase (10 steps, 0.0 -> +1.20m, subdivided along xs/zs)
    n_grand = spec.GRAND_STAIR_STEPS
    step_dz = (sz1 - sz0) / n_grand
    step_dy = (spec.Y_NORTH_TERRACE - spec.Y_TOWN) / n_grand
    grand_xs = [sx0, *[x for x in xs if sx0 + 1e-5 < x < sx1 - 1e-5], sx1]
    for i in range(n_grand):
        z_hi = sz0 + i * step_dz
        z_lo = sz0 + (i + 1) * step_dz
        y_top = spec.Y_NORTH_TERRACE - i * step_dy
        y_bot = spec.Y_NORTH_TERRACE - (i + 1) * step_dy
        grand_zs = [z_hi, *[z for z in zs if z_hi + 1e-5 < z < z_lo - 1e-5], z_lo]
        for ix_g in range(len(grand_xs) - 1):
            for iz_g in range(len(grand_zs) - 1):
                emit_ground_quad(grand_xs[ix_g], grand_xs[ix_g + 1], grand_zs[iz_g], grand_zs[iz_g + 1], y_top, 0, is_town=True)
        emit_vertical_wall((sx0, z_lo), (sx1, z_lo), y_bot, y_top, 2, breaks_x=xs)
    grand_flank_zs = sorted({*zs, sz0 + step_dz})
    emit_vertical_wall((sx0, sz0), (sx0, sz1), spec.Y_TOWN, spec.Y_NORTH_TERRACE, 2, breaks_z=grand_flank_zs)
    emit_vertical_wall((sx1, sz1), (sx1, sz0), spec.Y_TOWN, spec.Y_NORTH_TERRACE, 2, breaks_z=grand_flank_zs)

    # 5. Recessed 5-Step South Waterfront Landing Stairs (0.0 -> -0.85m, subdivided along xs/zs)
    n_land = spec.LANDING_STAIR_STEPS
    ldz = (lz1 - lz0) / n_land
    ldy = (spec.Y_TOWN - spec.Y_PIER_DECK) / n_land
    land_xs = [lx0, *[x for x in xs if lx0 + 1e-5 < x < lx1 - 1e-5], lx1]
    land_flank_zs = sorted({*zs, *(round(lz0 + k * ldz, 6) for k in range(1, n_land)), lz1})
    for i in range(n_land):
        z_hi = lz0 + i * ldz
        z_lo = lz0 + (i + 1) * ldz
        y_top = spec.Y_TOWN - i * ldy
        y_bot = spec.Y_TOWN - (i + 1) * ldy
        for ix_l in range(len(land_xs) - 1):
            emit_ground_quad(land_xs[ix_l], land_xs[ix_l + 1], z_hi, z_lo, y_top, 0, is_town=True)
        emit_vertical_wall((lx0, z_lo), (lx1, z_lo), y_bot, y_top, 2, breaks_x=xs)
    emit_vertical_wall((lx0, lz1), (lx0, lz0), spec.Y_PIER_DECK, spec.Y_TOWN, 2, breaks_z=land_flank_zs)
    emit_vertical_wall((lx1, lz0), (lx1, lz1), spec.Y_PIER_DECK, spec.Y_TOWN, 2, breaks_z=land_flank_zs)

    # 6. EXTENDED OPEN TIMBER INVERTED-L PIER (Stem + East Wing over South Sea + heavy pilings!)
    u0, v0, u1, v1 = UV_PIER_PLANKS
    px0, px1, pz0, pz1 = spec.PIER_STEM_BOUNDS
    wx0, wx1, wz0, wz1 = spec.PIER_EAST_WING_BOUNDS
    pier_xs = [px0, 0.0, px1, 4.0, 6.0, 8.0, 10.0, 12.0, 14.0, wx1]
    pier_zs = [pz0, 15.8, wz0, 19.3, pz1]
    for seg_x0, seg_x1, seg_z0, seg_z1 in spec.FERRY_PIER_SEGMENTS:
        sx_list = [seg_x0, *[x for x in pier_xs if seg_x0 + 1e-4 < x < seg_x1 - 1e-4], seg_x1]
        sz_list = [seg_z0, *[z for z in pier_zs if seg_z0 + 1e-4 < z < seg_z1 - 1e-4], seg_z1]
        for ix_p in range(len(sx_list) - 1):
            for iz_p in range(len(sz_list) - 1):
                emit_ground_quad(
                    sx_list[ix_p], sx_list[ix_p + 1], sz_list[iz_p], sz_list[iz_p + 1],
                    spec.Y_PIER_DECK, 3, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], is_town=False,
                )

    # Pier perimeter timber fascia & corner/edge pilings descending to lakebed
    pier_outer_edges = [
        ((px0, pz0), (px0, pz1)),   # stem West edge
        ((px0, pz1), (wx1, pz1)),   # continuous South edge across stem + wing!
        ((wx1, pz1), (wx1, wz0)),   # East wing tip edge
        ((wx1, wz0), (px1, wz0)),   # East wing inner North edge
        ((px1, wz0), (px1, pz0)),   # stem inner East edge
    ]
    for p0, p1 in pier_outer_edges:
        emit_vertical_wall(p0, p1, spec.Y_PIER_DECK - 0.28, spec.Y_PIER_DECK, 2, breaks_x=pier_xs, breaks_z=pier_zs)

    piling_pts = [
        (px0 + 0.35, pz0 + 0.8), (px1 - 0.35, pz0 + 0.8),
        (px0 + 0.35, wz0 + 0.2), (px1 - 0.35, wz0 + 0.2),
        (px0 + 0.35, pz1 - 0.4), (px1 - 0.20, pz1 - 0.4),
        (5.20, wz0 + 0.35), (5.20, wz1 - 0.35),
        (8.40, wz0 + 0.35), (8.40, wz1 - 0.35),
        (11.60, wz0 + 0.35), (11.60, wz1 - 0.35),
        (wx1 - 0.35, wz0 + 0.35), (wx1 - 0.35, wz1 - 0.35),
    ]
    for px, pz in piling_pts:
        w_p = 0.20
        emit_vertical_wall((px - w_p, pz + w_p), (px + w_p, pz + w_p), spec.Y_LAKEBED - 0.1, spec.Y_PIER_DECK - 0.05, 2)
        emit_vertical_wall((px + w_p, pz + w_p), (px + w_p, pz - w_p), spec.Y_LAKEBED - 0.1, spec.Y_PIER_DECK - 0.05, 2)
        emit_vertical_wall((px + w_p, pz - w_p), (px - w_p, pz - w_p), spec.Y_LAKEBED - 0.1, spec.Y_PIER_DECK - 0.05, 2)
        emit_vertical_wall((px - w_p, pz - w_p), (px - w_p, pz + w_p), spec.Y_LAKEBED - 0.1, spec.Y_PIER_DECK - 0.05, 2)

    # 7. 90-degree Vertical South Seawall (Z=14.0 across full WORLD_MIN_X..WORLD_MAX_X) + Dressed Stone Kerb Coping (+0.22m)
    emit_vertical_wall((spec.WORLD_MIN_X, spec.SOUTH_SEAWALL_Z), (lx0, spec.SOUTH_SEAWALL_Z), spec.Y_LAKEBED, spec.Y_TOWN, 2, breaks_x=xs)
    emit_vertical_wall((lx1, spec.SOUTH_SEAWALL_Z), (spec.WORLD_MAX_X, spec.SOUTH_SEAWALL_Z), spec.Y_LAKEBED, spec.Y_TOWN, 2, breaks_x=xs)
    emit_vertical_wall((lx0, lz1), (lx1, lz1), spec.Y_LAKEBED, spec.Y_PIER_DECK, 2, breaks_x=xs)
    kerb_zs = sorted({*zs, 14.05, lz1})
    cheek_zs = sorted({*kerb_zs, *land_flank_zs})
    # Dressed South Seawall Kerb Copings (+0.22m, flush step down onto +0.20m Landing Cheeks at X=+/-2.35)
    for kx0, kx1, kz0, kz1, kh in (
        (spec.WALL_WEST_X, lx0 - 0.35, 13.60, 14.05, 0.22),
        (lx1 + 0.35, spec.WALL_EAST_X, 13.60, 14.05, 0.22),
    ):
        kx_splits = [kx0, *[x for x in xs if kx0 + 1e-5 < x < kx1 - 1e-5], kx1]
        kz_splits = [kz0, *[z for z in kerb_zs if kz0 + 1e-5 < z < kz1 - 1e-5], kz1]
        for ix_k in range(len(kx_splits) - 1):
            for iz_k in range(len(kz_splits) - 1):
                emit_ground_quad(kx_splits[ix_k], kx_splits[ix_k + 1], kz_splits[iz_k], kz_splits[iz_k + 1], spec.Y_TOWN + kh, 2, is_town=True)
        emit_vertical_wall((kx0, kz1), (kx1, kz1), spec.Y_TOWN, spec.Y_TOWN + kh, 2, breaks_x=xs)
        emit_vertical_wall((kx1, kz0), (kx0, kz0), spec.Y_TOWN, spec.Y_TOWN + kh, 2, breaks_x=xs)
        if kx0 < 0.0:
            emit_vertical_wall((kx0, kz0), (kx0, kz1), spec.Y_TOWN, spec.Y_TOWN + kh, 2, breaks_z=kerb_zs)
            emit_vertical_wall((kx1, kz1), (kx1, kz0), spec.Y_TOWN + 0.20, spec.Y_TOWN + kh, 2, breaks_z=kerb_zs)
        else:
            emit_vertical_wall((kx0, kz0), (kx0, kz1), spec.Y_TOWN + 0.20, spec.Y_TOWN + kh, 2, breaks_z=kerb_zs)
            emit_vertical_wall((kx1, kz1), (kx1, kz0), spec.Y_TOWN, spec.Y_TOWN + kh, 2, breaks_z=kerb_zs)

    def emit_ground_tri(
        xz_pts: List[Tuple[float, float]],
        wy: float,
        mat_idx: int,
        is_town: bool = True,
        is_gutter: bool = False,
    ) -> None:
        verts = [bm_ground.verts.new((wx, -wz, wy)) for wx, wz in xz_pts]
        try:
            f = bm_ground.faces.new(verts)
        except ValueError:
            return
        f.material_index = mat_idx
        f.smooth = False
        for loop, (wx, wz) in zip(f.loops, xz_pts):
            loop[uv_ground].uv = (wx * TILE_SCALE, wz * TILE_SCALE)
        ground_face_flags.append((is_town, is_gutter))

    # South Landing Stair Stone Cheeks (+0.20m, skipping buried [13.60, 14.05] interface against Seawall Kerbs)
    for kx0, kx1, kz0, kz1, kh in (
        (lx0 - 0.35, lx0, lz0, lz1, 0.20),
        (lx1, lx1 + 0.35, lz0, lz1, 0.20),
    ):
        outer_z_splits = [kz0, *[z for z in kerb_zs if kz0 + 1e-5 < z < kz1 - 1e-5], kz1]
        for iz_o in range(len(outer_z_splits) - 1):
            za, zb = outer_z_splits[iz_o], outer_z_splits[iz_o + 1]
            inner_z = [za, *[z for z in cheek_zs if za + 1e-5 < z < zb - 1e-5], zb]
            if len(inner_z) == 2:
                emit_ground_quad(kx0, kx1, za, zb, spec.Y_TOWN + kh, 2, is_town=True)
            elif kx0 < 0.0:
                o0, o1 = (kx0, za), (kx0, zb)
                in_pts = [(kx1, z) for z in inner_z]
                emit_ground_tri([o0, o1, in_pts[0]], spec.Y_TOWN + kh, 2, is_town=True)
                for k_i in range(len(in_pts) - 1):
                    emit_ground_tri([o1, in_pts[k_i + 1], in_pts[k_i]], spec.Y_TOWN + kh, 2, is_town=True)
            else:
                o0, o1 = (kx1, za), (kx1, zb)
                in_pts = [(kx0, z) for z in inner_z]
                emit_ground_tri([in_pts[0], o1, o0], spec.Y_TOWN + kh, 2, is_town=True)
                for k_i in range(len(in_pts) - 1):
                    emit_ground_tri([o1, in_pts[k_i], in_pts[k_i + 1]], spec.Y_TOWN + kh, 2, is_town=True)
        emit_vertical_wall((kx0, kz1), (kx1, kz1), spec.Y_TOWN, spec.Y_TOWN + kh, 2, breaks_x=xs)
        emit_vertical_wall((kx1, kz0), (kx0, kz0), spec.Y_TOWN, spec.Y_TOWN + kh, 2, breaks_x=xs)
        if kx0 < 0.0:
            emit_vertical_wall((kx0, kz0), (kx0, 13.60), spec.Y_TOWN, spec.Y_TOWN + kh, 2, breaks_z=kerb_zs)
            emit_vertical_wall((kx0, 14.05), (kx0, kz1), spec.Y_TOWN, spec.Y_TOWN + kh, 2, breaks_z=kerb_zs)
            emit_vertical_wall((kx1, kz1), (kx1, kz0), spec.Y_TOWN, spec.Y_TOWN + kh, 2, breaks_z=cheek_zs)
        else:
            emit_vertical_wall((kx0, kz0), (kx0, kz1), spec.Y_TOWN, spec.Y_TOWN + kh, 2, breaks_z=cheek_zs)
            emit_vertical_wall((kx1, 13.60), (kx1, kz0), spec.Y_TOWN, spec.Y_TOWN + kh, 2, breaks_z=kerb_zs)
            emit_vertical_wall((kx1, kz1), (kx1, 14.05), spec.Y_TOWN, spec.Y_TOWN + kh, 2, breaks_z=kerb_zs)

    # 8. South Lake Seabed (subdivided along outer_xs & lz1=14.20 so Z=14.0/14.2 matches seawall & stair recess cleanly)
    for ix_s in range(len(outer_xs) - 1):
        sx_a, sx_b = outer_xs[ix_s], outer_xs[ix_s + 1]
        scx = 0.5 * (sx_a + sx_b)
        if not (lx0 - 1e-4 <= scx <= lx1 + 1e-4):
            emit_ground_quad(sx_a, sx_b, spec.SOUTH_SEAWALL_Z, lz1, spec.Y_LAKEBED, 5, is_town=False)
        emit_ground_quad(sx_a, sx_b, lz1, spec.WORLD_MAX_Z, spec.Y_LAKEBED, 5, is_town=False)

    # Bake subtle ambient wall-footing grime, damp recessed gutter & traffic wear into ground vertex colors
    col_layer = bm_ground.loops.layers.color.new("Color")
    bm_ground.faces.ensure_lookup_table()
    for f, (is_town, is_gutter) in zip(bm_ground.faces, ground_face_flags):
        for loop in f.loops:
            if not is_town:
                loop[col_layer] = (1.0, 1.0, 1.0, 1.0)
            elif is_gutter:
                loop[col_layer] = (142.0 / 255.0, 150.0 / 255.0, 136.0 / 255.0, 1.0)
            else:
                co = loop.vert.co
                # Convert Blender (x, y_north=-z, z_up) back to world (wx, wz)
                r, g, b, a = _compute_ground_weathering_color(co.x, -co.y)
                loop[col_layer] = (r / 255.0, g / 255.0, b / 255.0, a / 255.0)

    used_ground = sorted({f.material_index for f in bm_ground.faces})
    remap_ground = {old: new for new, old in enumerate(used_ground)}
    for f in bm_ground.faces:
        f.material_index = remap_ground[f.material_index]
    bmesh.ops.remove_doubles(bm_ground, verts=bm_ground.verts[:], dist=1e-5)
    mesh_ground = bpy.data.meshes.new("GiaHung_Landscape")
    bm_ground.to_mesh(mesh_ground)
    bm_ground.free()
    if len(mesh_ground.color_attributes) > 0:
        mesh_ground.color_attributes.active_color_index = 0
    for m in [mats[i] for i in used_ground]:
        mesh_ground.materials.append(m)
    obj_ground = bpy.data.objects.new("GiaHung_Landscape", mesh_ground)
    bpy.context.scene.collection.objects.link(obj_ground)

    used_cliff = sorted({f.material_index for f in bm_cliff.faces})
    remap_cliff = {old: new for new, old in enumerate(used_cliff)}
    for f in bm_cliff.faces:
        f.material_index = remap_cliff[f.material_index]
    mesh_cliff = bpy.data.meshes.new("Island_CliffRim")
    bm_cliff.to_mesh(mesh_cliff)
    bm_cliff.free()
    for m in [mats[i] for i in used_cliff]:
        mesh_cliff.materials.append(m)
    obj_cliff = bpy.data.objects.new("Island_CliffRim", mesh_cliff)
    bpy.context.scene.collection.objects.link(obj_cliff)

    ZONE_DIR.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    obj_ground.select_set(True)
    obj_cliff.select_set(True)
    bpy.context.view_layer.objects.active = obj_ground
    bpy.ops.export_scene.gltf(
        filepath=str(LANDSCAPE_GLB_PATH),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
        export_vertex_color="ACTIVE",
        export_materials="EXPORT",
        export_image_format="AUTO",
    )
    externalize_glb_textures(LANDSCAPE_GLB_PATH, TEX_DIR)
    print(f"Exported landscape.glb ({round(LANDSCAPE_GLB_PATH.stat().st_size / 1024.0, 2)} KB)")


def _read_png_info(png_path: Path) -> Tuple[List[int], str]:
    import struct

    hdr = png_path.read_bytes()[:32]
    w, h = struct.unpack(">II", hdr[16:24])
    color_type = hdr[25]
    mode = "RGBA" if color_type == 6 else "RGB"
    return [int(w), int(h)], mode


def sync_kit_manifest(new_mesh_records: List[Dict[str, Any]], *, full_gh_rebuild: bool = True) -> None:
    """Updates core_song_ming/kit_manifest.json while preserving ALL existing non-gh entries."""
    data = json.loads(KIT_MANIFEST_PATH.read_text(encoding="utf-8"))
    existing_textures = [t for t in data.get("textures", []) if not str(t.get("name", "")).startswith("gh_")]
    replaced_names = {r["name"] for r in new_mesh_records}
    if full_gh_rebuild:
        existing_meshes = [m for m in data.get("meshes", []) if not str(m.get("name", "")).startswith("gh_")]
    else:
        existing_meshes = [m for m in data.get("meshes", []) if m.get("name") not in replaced_names]

    gh_tex_records: List[Dict[str, Any]] = []
    for p in sorted(TEX_DIR.glob("gh_*.png")):
        dims, mode = _read_png_info(p)
        cat = (
            "foliage"
            if ("canopy" in p.name or p.name.endswith("_tree.png") or "bonsai" in p.name)
            else ("atlas" if "atlas" in p.name or "trim" in p.name or "emissive" in p.name else "surface")
        )
        gh_tex_records.append(
            {
                "name": p.name,
                "path": f"textures/{p.name}",
                "dims_px": dims,
                "mode": mode,
                "category": cat,
                "file_kb": round(p.stat().st_size / 1024.0, 2),
                "reusable_12maps": True,
            }
        )

    merged_textures = sorted(existing_textures + gh_tex_records, key=lambda r: r["name"])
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


def build_all_kit_glbs(only_names: Optional[set] = None) -> List[Dict[str, Any]]:
    for obsolete in ("gh_weeping_willow.glb", "gh_tree_planter_box.glb", "gh_stair_balustrade.glb"):
        (MESH_DIR / obsolete).unlink(missing_ok=True)
    builders = [
        ("gh_city_gatehouse.glb", "building", build_city_gatehouse),
        ("gh_merchant_guild_hall.glb", "building", build_merchant_guild_hall),
        ("gh_breakthrough_pavilion.glb", "building", build_breakthrough_pavilion),
        ("gh_lakeside_teahouse.glb", "building", build_lakeside_teahouse),
        ("gh_relay_horse_stable.glb", "building", build_relay_horse_stable),
        ("gh_ferry_dock_pavilion.glb", "prop_or_flora", build_ferry_dock_pavilion),
        ("gh_artisan_workshop.glb", "building", build_artisan_workshop),
        ("gh_beggar_alley_outpost.glb", "building", build_beggar_alley_outpost),
        ("gh_shophouse_2f.glb", "building", build_shophouse_2f),
        ("gh_shophouse_1f.glb", "building", build_shophouse_1f),
        ("gh_shophouse_1f_awning.glb", "building", build_shophouse_1f_awning),
        ("gh_courtyard_house_1f.glb", "building", build_courtyard_house_1f),
        ("gh_shaolin_pavilion.glb", "building", build_shaolin_pavilion),
        ("gh_market_stall_silk.glb", "prop_or_flora", lambda bank: build_market_stall(bank, "silk")),
        ("gh_market_stall_tea.glb", "prop_or_flora", lambda bank: build_market_stall(bank, "tea")),
        ("gh_market_stall_produce.glb", "prop_or_flora", build_market_stall_produce),
        ("gh_market_stall_noodle.glb", "prop_or_flora", build_market_stall_noodle),
        ("gh_market_stall_porcelain.glb", "prop_or_flora", build_market_stall_porcelain),
        ("gh_market_stall_herbs.glb", "prop_or_flora", build_market_stall_herbs),
        ("gh_lantern_pole.glb", "prop_or_flora", build_lantern_pole),
        ("gh_planter_willow.glb", "prop_or_flora", build_planter_willow),
        ("gh_planter_peach.glb", "prop_or_flora", build_planter_peach),
        ("gh_planter_pine.glb", "prop_or_flora", build_planter_pine),
        ("gh_planter_ginkgo.glb", "prop_or_flora", build_planter_ginkgo),
        ("gh_planter_bamboo.glb", "prop_or_flora", build_planter_bamboo),
        ("gh_sword_stele.glb", "prop_or_flora", build_sword_stele),
        ("gh_city_wall_segment.glb", "wall_fence", build_city_wall_segment),
        ("gh_courtyard_wall.glb", "wall_fence", build_courtyard_wall),
        ("gh_wall_corner_pier.glb", "wall_fence", build_wall_corner_pier),
        ("gh_corral_fence.glb", "wall_fence", build_corral_fence),
        ("gh_corral_post.glb", "wall_fence", build_corral_post),
        ("gh_escort_banner_post.glb", "prop_or_flora", build_escort_banner_post),
        ("gh_tea_table_set.glb", "prop_or_flora", build_tea_table_set),
        ("gh_umbrella_canopy.glb", "prop_or_flora", build_umbrella_canopy),
        ("gh_barrel_jars_cluster.glb", "prop_or_flora", build_barrel_jars_cluster),
        ("gh_stone_bench.glb", "prop_or_flora", build_stone_bench),
        ("gh_drying_rack.glb", "prop_or_flora", build_drying_rack),
        ("gh_potted_greenery.glb", "prop_or_flora", build_potted_greenery),
        ("gh_mooring_bollard.glb", "prop_or_flora", build_mooring_bollard),
        ("gh_hitching_post.glb", "prop_or_flora", build_hitching_post),
        ("gh_stone_balustrade.glb", "wall_fence", build_stone_balustrade),
        ("gh_terrace_balustrade.glb", "wall_fence", build_terrace_balustrade),
        ("gh_shop_banner_post.glb", "prop_or_flora", build_shop_banner_post),
    ]
    records: List[Dict[str, Any]] = []
    for fname, cat, fn in builders:
        stem = fname.replace(".glb", "")
        if only_names is not None and fname not in only_names and stem not in only_names:
            continue
        clear_scene()
        bank = AssetMaterialBank()
        obj = fn(bank)
        out_path = MESH_DIR / fname
        info = export_obj_to_glb(obj, out_path)
        print(f"Exported {fname}: {info}")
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
    return records


def main() -> None:
    import sys

    only_names: Optional[set] = None
    only_landscape = False
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1 :]
        if "--only-landscape" in args:
            only_landscape = True
        if "--only" in args:
            idx = args.index("--only")
            if idx + 1 < len(args):
                only_names = {s.strip() for s in args[idx + 1].split(",") if s.strip()}
    if only_landscape:
        build_landscape_glb()
        return
    records = build_all_kit_glbs(only_names)
    if only_names is None:
        build_landscape_glb()
    sync_kit_manifest(records, full_gh_rebuild=(only_names is None))


if __name__ == "__main__":
    main()
