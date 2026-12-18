#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Gate 2 Blender 5.2 Builder for Original Gia Hung Tran (town_gia_hung).

Constructs 100% original Song-Ming Jiangnan geometry & procedural PBR materials:
  - 168m x 96m two-tier terrain (0.0m main town, +1.6m North terrace, -1.6m South lake)
  - Strict Hard Water Rule: water ONLY South of Z=+30.0m behind 90-deg seawall, 0 arch bridges
  - 9.0m wide pure-bluestone Grand Staircase + 5.0m recessed South waterfront landing steps
  - Perimeter city walls, Shaolin courtyard walls, Forge courtyard walls, Beggar alley wall
  - All 8 original gh_* Song-Ming hero buildings + modular 2-story stepped-gable shophouses
  - Stylized Song-Ming trees (willows, peach blossoms, ancient pines, maples) & market stalls
  - 1.8m Hero Scale Mannequins & Top-Down Overlay Anchors
  - Runs layout overlap + sightline + 0.5m BFS walkability audit -> gate2_layout_audit.json
  - Saves gia_hung_gate2_layout.blend + renders all 6 Gate 2 verification PNGs

Run headless via:
  "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup --python-exit-code 1 --python scripts/proto/build_gia_hung_gate2_layout.py
"""

from __future__ import annotations

import json
import math
import struct
import sys
import tempfile
import zlib
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import gia_hung_spec as spec

OUTPUT_DIR = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\gia_hung_blender_gate2"
)

# ==============================================================================
# PURE-PYTHON BITMAP FONT + TARGA/PNG COMPOSITING (ZERO PIL DEPENDENCY)
# ==============================================================================
FONT_5X7: Dict[str, Tuple[str, ...]] = {
    "A": ("01110", "10001", "10001", "11111", "10001", "10001", "10001"),
    "B": ("11110", "10001", "10001", "11110", "10001", "10001", "11110"),
    "C": ("01110", "10001", "10000", "10000", "10000", "10001", "01110"),
    "D": ("11100", "10010", "10001", "10001", "10001", "10010", "11100"),
    "E": ("11111", "10000", "10000", "11110", "10000", "10000", "11111"),
    "F": ("11111", "10000", "10000", "11110", "10000", "10000", "10000"),
    "G": ("01110", "10001", "10000", "10111", "10001", "10001", "01110"),
    "H": ("10001", "10001", "10001", "11111", "10001", "10001", "10001"),
    "I": ("01110", "00100", "00100", "00100", "00100", "00100", "01110"),
    "J": ("00111", "00010", "00010", "00010", "10010", "10010", "01100"),
    "K": ("10001", "10010", "10100", "11000", "10100", "10010", "10001"),
    "L": ("10000", "10000", "10000", "10000", "10000", "10000", "11111"),
    "M": ("10001", "11011", "10101", "10101", "10001", "10001", "10001"),
    "N": ("10001", "11001", "10101", "10011", "10001", "10001", "10001"),
    "O": ("01110", "10001", "10001", "10001", "10001", "10001", "01110"),
    "P": ("11110", "10001", "10001", "11110", "10000", "10000", "10000"),
    "Q": ("01110", "10001", "10001", "10001", "10101", "10010", "01101"),
    "R": ("11110", "10001", "10001", "11110", "10100", "10010", "10001"),
    "S": ("01111", "10000", "10000", "01110", "00001", "00001", "11110"),
    "T": ("11111", "00100", "00100", "00100", "00100", "00100", "00100"),
    "U": ("10001", "10001", "10001", "10001", "10001", "10001", "01110"),
    "V": ("10001", "10001", "10001", "10001", "10001", "01010", "00100"),
    "W": ("10001", "10001", "10001", "10101", "10101", "11011", "10001"),
    "X": ("10001", "10001", "01010", "00100", "01010", "10001", "10001"),
    "Y": ("10001", "10001", "01010", "00100", "00100", "00100", "00100"),
    "Z": ("11111", "00001", "00010", "00100", "01000", "10000", "11111"),
    "0": ("01110", "10001", "10011", "10101", "11001", "10001", "01110"),
    "1": ("00100", "01100", "00100", "00100", "00100", "00100", "01110"),
    "2": ("01110", "10001", "00001", "00110", "01000", "10000", "11111"),
    "3": ("11110", "00001", "00001", "01110", "00001", "00001", "11110"),
    "4": ("00010", "00110", "01010", "10010", "11111", "00010", "00010"),
    "5": ("11111", "10000", "11110", "00001", "00001", "10001", "01110"),
    "6": ("01110", "10000", "10000", "11110", "10001", "10001", "01110"),
    "7": ("11111", "00001", "00010", "00100", "01000", "01000", "01000"),
    "8": ("01110", "10001", "10001", "01110", "10001", "10001", "01110"),
    "9": ("01110", "10001", "10001", "01111", "00001", "00001", "01110"),
    "_": ("00000", "00000", "00000", "00000", "00000", "00000", "11111"),
    "-": ("00000", "00000", "00000", "11111", "00000", "00000", "00000"),
    "+": ("00000", "00100", "00100", "11111", "00100", "00100", "00000"),
    ":": ("00000", "01100", "01100", "00000", "01100", "01100", "00000"),
    "/": ("00001", "00010", "00010", "00100", "01000", "01000", "10000"),
    "(": ("00010", "00100", "01000", "01000", "01000", "00100", "00010"),
    ")": ("01000", "00100", "00010", "00010", "00010", "00100", "01000"),
    "&": ("01100", "10010", "10100", "01000", "10101", "10010", "01101"),
    ".": ("00000", "00000", "00000", "00000", "00000", "01100", "01100"),
    " ": ("00000", "00000", "00000", "00000", "00000", "00000", "00000"),
}


def read_tga_rgba(path: Path) -> np.ndarray:
    raw = path.read_bytes()
    id_len = raw[0]
    w_px, h_px, bpp = struct.unpack_from("<HHB", raw, 12)
    desc = raw[17]
    assert bpp == 32, f"Expected 32-bit TGA, got {bpp}"
    offset = 18 + id_len
    px = np.frombuffer(raw, dtype=np.uint8, count=w_px * h_px * 4, offset=offset).reshape(h_px, w_px, 4)
    rgba = np.ascontiguousarray(px[:, :, [2, 1, 0, 3]])
    if (desc & 0x20) == 0:
        rgba = np.ascontiguousarray(rgba[::-1])
    return rgba


def write_png_rgba(path: Path, rgba_td: np.ndarray) -> None:
    h, w, c = rgba_td.shape
    assert c == 4
    u8 = np.ascontiguousarray(rgba_td, dtype=np.uint8)
    raw_rows = b"".join(b"\x00" + u8[y].tobytes() for y in range(h))

    def _chunk(tag: bytes, payload: bytes) -> bytes:
        crc = zlib.crc32(tag + payload) & 0xFFFFFFFF
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    png_bytes = (
        b"\x89PNG\r\n\x1a\n"
        + _chunk(b"IHDR", ihdr)
        + _chunk(b"IDAT", zlib.compress(raw_rows, level=6))
        + _chunk(b"IEND", b"")
    )
    path.write_bytes(png_bytes)


def draw_rect(canvas: np.ndarray, x0: int, y0: int, x1: int, y1: int, color: Tuple[int, int, int, int]) -> None:
    h, w, _ = canvas.shape
    cx0, cy0 = max(0, x0), max(0, y0)
    cx1, cy1 = min(w, x1), min(h, y1)
    if cx1 > cx0 and cy1 > cy0:
        canvas[cy0:cy1, cx0:cx1] = color


def draw_text_5x7(
    canvas: np.ndarray,
    x: int,
    y: int,
    text: str,
    color: Tuple[int, int, int, int] = (242, 245, 248, 255),
    scale: int = 2,
) -> None:
    h, w, _ = canvas.shape
    cursor_x = x
    for ch in text.upper():
        glyph = FONT_5X7.get(ch, FONT_5X7[" "])
        for ry, row in enumerate(glyph):
            for rx, bit in enumerate(row):
                if bit == "1":
                    px0 = cursor_x + rx * scale
                    py0 = y + ry * scale
                    draw_rect(canvas, px0, py0, min(w, px0 + scale), min(h, py0 + scale), color)
        cursor_x += 6 * scale


def g2b(wx: float, wy: float, wz: float) -> Vector:
    """Three.js RH (wx East, wy Up, wz South) -> Blender Z-up (x East, y North, z Up)."""
    return Vector((float(wx), float(-wz), float(wy)))


# ==============================================================================
# PROCEDURAL SONG-MING PBR MATERIALS (100% ORIGINAL, ZERO EXTERNAL FILES)
# ==============================================================================
class MaterialLibrary:
    def __init__(self) -> None:
        self.materials: List[bpy.types.Material] = []
        self.index_by_name: Dict[str, int] = {}

    def add(self, mat: bpy.types.Material) -> int:
        idx = len(self.materials)
        self.materials.append(mat)
        self.index_by_name[mat.name] = idx
        return idx

    def idx(self, name: str) -> int:
        return self.index_by_name[name]


def _new_mat(name: str) -> Tuple[bpy.types.Material, bpy.types.NodeTree, bpy.types.Node, bpy.types.Node]:
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat, nt, bsdf, out


def _make_solid_pbr(
    name: str,
    color: Tuple[float, float, float],
    roughness: float = 0.85,
    metallic: float = 0.0,
    specular: float = 0.18,
    noise_scale: float = 8.0,
    noise_var: float = 0.04,
    bump_strength: float = 0.04,
    emission_color: Optional[Tuple[float, float, float]] = None,
    emission_strength: float = 0.0,
    alpha: float = 1.0,
) -> bpy.types.Material:
    mat, nt, bsdf, _ = _new_mat(name)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    if alpha < 0.999:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
    if emission_color is not None and emission_strength > 0.0:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emission_color, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
        return mat

    if noise_var > 0.001:
        tex_coord = nt.nodes.new("ShaderNodeTexCoord")
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = noise_scale
        noise.inputs["Detail"].default_value = 4.0
        nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])

        c1 = tuple(max(0.0, c * (1.0 - noise_var)) for c in color)
        c2 = tuple(min(1.0, c * (1.0 + noise_var)) for c in color)
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.inputs[6].default_value = (*c1, 1.0)
        mix.inputs[7].default_value = (*c2, 1.0)
        nt.links.new(noise.outputs["Fac"], mix.inputs["Factor"])
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])

        if bump_strength > 0.001:
            bump = nt.nodes.new("ShaderNodeBump")
            bump.inputs["Strength"].default_value = bump_strength
            bump.inputs["Distance"].default_value = 0.02
            nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
            nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    else:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    return mat


def _make_stone_course_pbr(
    name: str,
    color_a: Tuple[float, float, float],
    color_b: Tuple[float, float, float],
    mortar: Tuple[float, float, float],
    scale: float = 1.6,
    brick_width: float = 0.90,
    row_height: float = 0.42,
    mortar_size: float = 0.025,
    roughness: float = 0.84,
    bump_strength: float = 0.14,
) -> bpy.types.Material:
    mat, nt, bsdf, _ = _new_mat(name)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.12

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    # Tri-planar-like projection combining X+Y into U and Z+Y into V so both floors and walls get crisp ashlar seams
    add_u = nt.nodes.new("ShaderNodeMath")
    add_u.operation = "ADD"
    add_v = nt.nodes.new("ShaderNodeMath")
    add_v.operation = "ADD"
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["X"], add_u.inputs[0])
    nt.links.new(sep.outputs["Y"], add_u.inputs[1])
    nt.links.new(sep.outputs["Z"], add_v.inputs[0])
    nt.links.new(sep.outputs["Y"], add_v.inputs[1])
    nt.links.new(add_u.outputs["Value"], comb.inputs["X"])
    nt.links.new(add_v.outputs["Value"], comb.inputs["Y"])

    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.inputs["Scale"].default_value = scale
    brick.inputs["Mortar Size"].default_value = mortar_size
    brick.inputs["Mortar Smooth"].default_value = 0.15
    brick.inputs["Bias"].default_value = 0.0
    brick.inputs["Brick Width"].default_value = brick_width
    brick.inputs["Row Height"].default_value = row_height
    brick.inputs["Color1"].default_value = (*color_a, 1.0)
    brick.inputs["Color2"].default_value = (*color_b, 1.0)
    brick.inputs["Mortar"].default_value = (*mortar, 1.0)
    nt.links.new(comb.outputs["Vector"], brick.inputs["Vector"])
    nt.links.new(brick.outputs["Color"], bsdf.inputs["Base Color"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.03
    nt.links.new(brick.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def _make_water_pbr(name: str) -> bpy.types.Material:
    mat, nt, bsdf, _ = _new_mat(name)
    mat.use_backface_culling = False
    bsdf.inputs["Base Color"].default_value = (0.12, 0.56, 0.58, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.08
    bsdf.inputs["Alpha"].default_value = 0.78
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.65
    if hasattr(mat, "surface_render_method"):
        mat.surface_render_method = "BLENDED"

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 1.8
    noise.inputs["Detail"].default_value = 3.5
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.09
    bump.inputs["Distance"].default_value = 0.04
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def build_material_library() -> MaterialLibrary:
    lib = MaterialLibrary()
    lib.add(_make_stone_course_pbr("mat_bluestone_paver", (0.31, 0.43, 0.54), (0.38, 0.50, 0.61), (0.17, 0.24, 0.31), scale=1.2, brick_width=0.95, row_height=0.55, roughness=0.82))
    lib.add(_make_stone_course_pbr("mat_courtyard_stone", (0.54, 0.53, 0.47), (0.60, 0.58, 0.52), (0.37, 0.36, 0.32), scale=1.0, brick_width=1.1, row_height=0.75, roughness=0.88, bump_strength=0.08))
    lib.add(_make_stone_course_pbr("mat_alley_stone", (0.25, 0.27, 0.30), (0.30, 0.32, 0.35), (0.15, 0.16, 0.18), scale=1.35, brick_width=0.75, row_height=0.50, roughness=0.90))
    lib.add(_make_stone_course_pbr("mat_terrace_bluestone", (0.38, 0.50, 0.62), (0.45, 0.57, 0.68), (0.20, 0.27, 0.35), scale=1.25, brick_width=0.90, row_height=0.50, roughness=0.80))
    lib.add(_make_stone_course_pbr("mat_ashlar_wall", (0.39, 0.43, 0.47), (0.46, 0.50, 0.54), (0.21, 0.24, 0.27), scale=1.4, brick_width=0.95, row_height=0.40, roughness=0.86, bump_strength=0.16))
    lib.add(_make_solid_pbr("mat_stone_carved", (0.65, 0.67, 0.68), roughness=0.78, noise_scale=6.0, noise_var=0.05, bump_strength=0.05))
    lib.add(_make_solid_pbr("mat_plaster_ivory", (0.87, 0.82, 0.72), roughness=0.87, noise_scale=4.0, noise_var=0.04, bump_strength=0.04))
    lib.add(_make_solid_pbr("mat_plaster_weathered", (0.50, 0.48, 0.44), roughness=0.92, noise_scale=3.2, noise_var=0.12, bump_strength=0.09))
    lib.add(_make_solid_pbr("mat_roof_charcoal", (0.10, 0.12, 0.15), roughness=0.56, specular=0.30, noise_scale=12.0, noise_var=0.07, bump_strength=0.08))
    lib.add(_make_solid_pbr("mat_roof_patched", (0.18, 0.19, 0.21), roughness=0.72, specular=0.18, noise_scale=7.0, noise_var=0.15, bump_strength=0.10))
    lib.add(_make_solid_pbr("mat_walnut_timber", (0.22, 0.12, 0.07), roughness=0.72, noise_scale=9.0, noise_var=0.08, bump_strength=0.06))
    lib.add(_make_solid_pbr("mat_pine_timber", (0.38, 0.23, 0.13), roughness=0.78, noise_scale=8.0, noise_var=0.08, bump_strength=0.06))
    lib.add(_make_solid_pbr("mat_bamboo_canopy", (0.64, 0.51, 0.28), roughness=0.85, noise_scale=14.0, noise_var=0.10, bump_strength=0.09))
    lib.add(_make_solid_pbr("mat_hay_straw", (0.72, 0.58, 0.25), roughness=0.93, noise_scale=18.0, noise_var=0.14, bump_strength=0.12))
    lib.add(_make_water_pbr("mat_water_lake"))
    lib.add(_make_solid_pbr("mat_lakebed", (0.09, 0.25, 0.26), roughness=0.95, noise_scale=2.0, noise_var=0.10, bump_strength=0.04))
    lib.add(_make_solid_pbr("mat_outer_grass", (0.28, 0.38, 0.19), roughness=0.93, noise_scale=2.5, noise_var=0.12, bump_strength=0.07))
    lib.add(_make_solid_pbr("mat_lantern_glow", (0.86, 0.18, 0.05), roughness=0.45, emission_color=(1.0, 0.28, 0.05), emission_strength=3.0))
    lib.add(_make_solid_pbr("mat_window_glow", (0.94, 0.68, 0.28), roughness=0.45, emission_color=(1.0, 0.62, 0.22), emission_strength=1.7))
    lib.add(_make_solid_pbr("mat_forge_ember", (0.95, 0.28, 0.04), roughness=0.40, emission_color=(1.0, 0.34, 0.04), emission_strength=5.0))
    lib.add(_make_solid_pbr("mat_banner_indigo", (0.14, 0.22, 0.40), roughness=0.88, noise_scale=8.0, noise_var=0.06))
    lib.add(_make_solid_pbr("mat_banner_ochre", (0.68, 0.52, 0.26), roughness=0.88, noise_scale=8.0, noise_var=0.06))
    lib.add(_make_solid_pbr("mat_banner_gold", (0.86, 0.76, 0.46), roughness=0.75, noise_var=0.03))
    lib.add(_make_solid_pbr("mat_copper_metal", (0.56, 0.44, 0.20), roughness=0.36, metallic=0.78, noise_var=0.05))
    lib.add(_make_solid_pbr("mat_iron_dark", (0.16, 0.18, 0.20), roughness=0.44, metallic=0.82, noise_var=0.05))
    lib.add(_make_solid_pbr("mat_foliage_willow", (0.26, 0.46, 0.19), roughness=0.86, noise_scale=5.0, noise_var=0.14, bump_strength=0.08))
    lib.add(_make_solid_pbr("mat_foliage_pine", (0.13, 0.29, 0.17), roughness=0.86, noise_scale=5.0, noise_var=0.12, bump_strength=0.08))
    lib.add(_make_solid_pbr("mat_foliage_peach", (0.88, 0.50, 0.58), roughness=0.82, noise_scale=6.0, noise_var=0.10, bump_strength=0.06))
    lib.add(_make_solid_pbr("mat_foliage_maple", (0.72, 0.25, 0.13), roughness=0.84, noise_scale=5.0, noise_var=0.12, bump_strength=0.07))
    lib.add(_make_solid_pbr("mat_ceramic_jar", (0.45, 0.26, 0.16), roughness=0.52, specular=0.35, noise_var=0.06))
    lib.add(_make_solid_pbr("mat_hero_cyan", (0.18, 0.62, 0.78), roughness=0.65, noise_var=0.03))
    lib.add(_make_solid_pbr("mat_hero_cloak", (0.11, 0.14, 0.21), roughness=0.78, noise_var=0.03))
    lib.add(_make_solid_pbr("mat_hero_skin", (0.82, 0.65, 0.50), roughness=0.72, noise_var=0.02))
    lib.add(_make_solid_pbr("mat_hero_hair", (0.09, 0.08, 0.08), roughness=0.65, noise_var=0.02))
    lib.add(_make_solid_pbr("mat_anchor_spawn", (0.10, 0.90, 1.00), emission_color=(0.10, 0.90, 1.00), emission_strength=2.2, alpha=0.82))
    lib.add(_make_solid_pbr("mat_anchor_portal", (0.62, 0.28, 1.00), emission_color=(0.62, 0.28, 1.00), emission_strength=2.2, alpha=0.82))
    lib.add(_make_solid_pbr("mat_anchor_relay", (1.00, 0.76, 0.12), emission_color=(1.00, 0.76, 0.12), emission_strength=2.2, alpha=0.82))
    lib.add(_make_solid_pbr("mat_anchor_npc", (0.16, 0.88, 0.45), emission_color=(0.16, 0.88, 0.45), emission_strength=2.0, alpha=0.82))
    lib.add(_make_solid_pbr("mat_anchor_node", (1.00, 0.42, 0.18), emission_color=(1.00, 0.42, 0.18), emission_strength=2.0, alpha=0.82))
    return lib


# ==============================================================================
# BMESH GEOMETRY PRIMITIVES (LOCAL BLENDER COORDS: +X EAST, -Y FRONT, +Z UP)
# ==============================================================================
class BmHelper:
    def __init__(self, mat_lib: MaterialLibrary) -> None:
        self.bm = bmesh.new()
        self.lib = mat_lib

    def m(self, name: str) -> int:
        return self.lib.idx(name)

    def _emit_faces(self, faces: List[bmesh.types.BMFace], mat_idx: int) -> None:
        for f in faces:
            f.material_index = mat_idx
            f.smooth = False
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)

    def box(
        self,
        center: Tuple[float, float, float],
        size: Tuple[float, float, float],
        mat_name: str,
        rot_z_deg: float = 0.0,
        taper_top: Tuple[float, float] = (1.0, 1.0),
    ) -> None:
        cx, cy, cz = center
        hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
        tx, ty = taper_top
        raw = [
            (-hx, -hy, -hz),
            (hx, -hy, -hz),
            (hx, hy, -hz),
            (-hx, hy, -hz),
            (-hx * tx, -hy * ty, hz),
            (hx * tx, -hy * ty, hz),
            (hx * tx, hy * ty, hz),
            (-hx * tx, hy * ty, hz),
        ]
        rot = Matrix.Rotation(math.radians(rot_z_deg), 3, "Z")
        off = Vector((cx, cy, cz))
        vs = [self.bm.verts.new(off + (rot @ Vector(p))) for p in raw]
        quads = [
            (0, 3, 2, 1),
            (4, 5, 6, 7),
            (0, 1, 5, 4),
            (1, 2, 6, 5),
            (2, 3, 7, 6),
            (3, 0, 4, 7),
        ]
        faces = [self.bm.faces.new([vs[i] for i in q]) for q in quads]
        self._emit_faces(faces, self.m(mat_name))

    def box_bounds(
        self,
        x0: float,
        x1: float,
        y0: float,
        y1: float,
        z0: float,
        z1: float,
        mat_name: str,
    ) -> None:
        self.box(
            ((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5),
            (x1 - x0, y1 - y0, z1 - z0),
            mat_name,
        )

    def cyl(
        self,
        base_center: Tuple[float, float, float],
        r_bot: float,
        r_top: float,
        height: float,
        mat_name: str,
        segs: int = 10,
        rot_x_deg: float = 0.0,
        rot_z_deg: float = 0.0,
    ) -> None:
        rot = Matrix.Rotation(math.radians(rot_z_deg), 3, "Z") @ Matrix.Rotation(math.radians(rot_x_deg), 3, "X")
        off = Vector(base_center)
        bot_v, top_v = [], []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            ca, sa = math.cos(a), math.sin(a)
            bot_v.append(self.bm.verts.new(off + (rot @ Vector((r_bot * ca, r_bot * sa, 0.0)))))
            top_v.append(self.bm.verts.new(off + (rot @ Vector((r_top * ca, r_top * sa, height)))))
        faces: List[bmesh.types.BMFace] = []
        for i in range(segs):
            ni = (i + 1) % segs
            faces.append(self.bm.faces.new([bot_v[i], bot_v[ni], top_v[ni], top_v[i]]))
        faces.append(self.bm.faces.new(list(reversed(bot_v))))
        faces.append(self.bm.faces.new(top_v))
        self._emit_faces(faces, self.m(mat_name))

    def sphere_blob(
        self,
        center: Tuple[float, float, float],
        radii: Tuple[float, float, float],
        mat_name: str,
        subdivs: int = 2,
    ) -> None:
        mat_scale = Matrix.Diagonal((radii[0], radii[1], radii[2], 1.0))
        mat_trans = Matrix.Translation(Vector(center))
        res = bmesh.ops.create_icosphere(self.bm, subdivisions=subdivs, radius=1.0, matrix=mat_trans @ mat_scale)
        faces = list({f for v in res["verts"] for f in v.link_faces})
        self._emit_faces(faces, self.m(mat_name))

    def curved_gable_roof(
        self,
        center_xy: Tuple[float, float],
        span_x: float,
        depth_y: float,
        z_eave: float,
        z_ridge: float,
        mat_roof: str = "mat_roof_charcoal",
        mat_timber: str = "mat_walnut_timber",
        overhang_x: float = 0.55,
        overhang_y: float = 0.65,
        eave_curl: float = 0.24,
        thickness: float = 0.16,
        ridge_axis: str = "X",
        tilt_front_only: bool = False,
    ) -> None:
        """Song-Ming curved concave pitched roof with upturned corners & ridge spine."""
        cx, cy = center_xy
        hw = span_x * 0.5 + overhang_x
        hd = depth_y * 0.5 + overhang_y

        def make_slope_mesh(pts_grid: List[List[Vector]], mat_name: str) -> None:
            nrows = len(pts_grid)
            ncols = len(pts_grid[0])
            top_v = [[self.bm.verts.new(p) for p in row] for row in pts_grid]
            bot_v = [[self.bm.verts.new(p - Vector((0.0, 0.0, thickness))) for p in row] for row in pts_grid]
            faces: List[bmesh.types.BMFace] = []
            for r in range(nrows - 1):
                for c in range(ncols - 1):
                    faces.append(self.bm.faces.new([top_v[r][c], top_v[r][c + 1], top_v[r + 1][c + 1], top_v[r + 1][c]]))
                    faces.append(self.bm.faces.new([bot_v[r][c], bot_v[r + 1][c], bot_v[r + 1][c + 1], bot_v[r][c + 1]]))
            for c in range(ncols - 1):
                faces.append(self.bm.faces.new([bot_v[0][c], bot_v[0][c + 1], top_v[0][c + 1], top_v[0][c]]))
                faces.append(self.bm.faces.new([top_v[-1][c], top_v[-1][c + 1], bot_v[-1][c + 1], bot_v[-1][c]]))
            for r in range(nrows - 1):
                faces.append(self.bm.faces.new([top_v[r][0], bot_v[r][0], bot_v[r + 1][0], top_v[r + 1][0]]))
                faces.append(self.bm.faces.new([bot_v[r][-1], top_v[r][-1], top_v[r + 1][-1], bot_v[r + 1][-1]]))
            self._emit_faces(faces, self.m(mat_name))

        nx, ny = 6, 4
        if tilt_front_only:
            # Lean-to awning sloping forward toward -Y
            grid: List[List[Vector]] = []
            for iy in range(ny + 1):
                vy = iy / float(ny)  # 0 at ridge (+hd back), 1 at eave (-hd front)
                y_pos = cy + hd * (1.0 - 2.0 * vy)
                # Concave juzhe sag
                z_base = z_ridge * (1.0 - vy) + z_eave * vy - 0.14 * math.sin(math.pi * vy)
                row = []
                for ix in range(nx + 1):
                    ux = (ix / float(nx)) * 2.0 - 1.0
                    x_pos = cx + ux * hw
                    corner_lift = eave_curl * (ux * ux) * (vy * vy)
                    row.append(Vector((x_pos, y_pos, z_base + corner_lift)))
                grid.append(row)
            make_slope_mesh(grid, mat_roof)
            return

        if ridge_axis == "X":
            # Ridge runs East-West (X), front slope faces -Y, back slope faces +Y
            for side in (-1.0, 1.0):
                grid = []
                for iy in range(ny + 1):
                    vy = iy / float(ny)  # 0 at ridge (y=cy), 1 at outer eave (y=cy+side*hd)
                    y_pos = cy + side * hd * vy
                    z_base = z_ridge * (1.0 - vy) + z_eave * vy - 0.16 * math.sin(math.pi * vy)
                    row = []
                    for ix in range(nx + 1):
                        ux = (ix / float(nx)) * 2.0 - 1.0
                        x_pos = cx + ux * hw
                        corner_lift = eave_curl * (ux * ux) * (vy * vy)
                        row.append(Vector((x_pos, y_pos, z_base + corner_lift)))
                    grid.append(row)
                make_slope_mesh(grid, mat_roof)
            # Ridge cap & upturned end finials
            self.box((cx, cy, z_ridge + 0.04), (hw * 2.04, 0.24, 0.22), mat_roof)
            for sx in (-1.0, 1.0):
                self.box((cx + sx * hw, cy, z_ridge + 0.18), (0.28, 0.28, 0.26), mat_roof)
            # Subtle tile ribs along front & back slopes
            rib_count = max(5, int(round(hw * 2.0 / 0.55)))
            for i in range(rib_count + 1):
                rx = cx - hw + (2.0 * hw * i / rib_count)
                for side in (-1.0, 1.0):
                    p0 = Vector((rx, cy, z_ridge + 0.02))
                    p1 = Vector((rx, cy + side * hd, z_eave + eave_curl * ((rx - cx) / max(0.1, hw)) ** 2 + 0.02))
                    mid = (p0 + p1) * 0.5
                    ang = math.degrees(math.atan2(p1.z - p0.z, abs(p1.y - p0.y)))
                    slope_len = (p1 - p0).length
                    rot_x = -ang if side < 0 else ang
                    # Add thin tile rib
                    self._add_oriented_bar(mid, (0.07, slope_len, 0.07), (rot_x, 0.0, 0.0), mat_roof)
            # Dark timber under-eave fascia purlin
            for side in (-1.0, 1.0):
                self.box((cx, cy + side * (depth_y * 0.5 + 0.15), z_eave - 0.08), (span_x + 0.3, 0.18, 0.18), mat_timber)
        else:
            # Ridge runs North-South (Y)
            for side in (-1.0, 1.0):
                grid = []
                for ix in range(ny + 1):
                    vx = ix / float(ny)
                    x_pos = cx + side * hw * vx
                    z_base = z_ridge * (1.0 - vx) + z_eave * vx - 0.16 * math.sin(math.pi * vx)
                    row = []
                    for iy in range(nx + 1):
                        uy = (iy / float(nx)) * 2.0 - 1.0
                        y_pos = cy + uy * hd
                        corner_lift = eave_curl * (uy * uy) * (vx * vx)
                        row.append(Vector((x_pos, y_pos, z_base + corner_lift)))
                    grid.append(row)
                make_slope_mesh(grid, mat_roof)
            self.box((cx, cy, z_ridge + 0.04), (0.24, hd * 2.04, 0.22), mat_roof)

    def _add_oriented_bar(
        self,
        center: Tuple[float, float, float] | Vector,
        size: Tuple[float, float, float],
        euler_deg: Tuple[float, float, float],
        mat_name: str,
    ) -> None:
        hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
        raw = [
            (-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
            (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz),
        ]
        rot = (
            Matrix.Rotation(math.radians(euler_deg[2]), 3, "Z")
            @ Matrix.Rotation(math.radians(euler_deg[1]), 3, "Y")
            @ Matrix.Rotation(math.radians(euler_deg[0]), 3, "X")
        )
        off = Vector(center)
        vs = [self.bm.verts.new(off + (rot @ Vector(p))) for p in raw]
        quads = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        self._emit_faces([self.bm.faces.new([vs[i] for i in q]) for q in quads], self.m(mat_name))

    def octagonal_curved_roof(
        self,
        center_xy: Tuple[float, float],
        radius: float,
        z_eave: float,
        z_peak: float,
        mat_roof: str = "mat_roof_charcoal",
        eave_curl: float = 0.28,
        thickness: float = 0.14,
        with_finial: bool = True,
    ) -> None:
        cx, cy = center_xy
        rings_t = [0.0, 0.30, 0.65, 0.88, 1.0]  # 0=peak, 1=outer eave
        top_rings: List[List[bmesh.types.BMVert]] = []
        bot_rings: List[List[bmesh.types.BMVert]] = []
        for rt in rings_t:
            r = radius * rt
            # Concave pagoda sweep with corner curl
            z = z_peak * (1.0 - rt) + z_eave * rt - 0.32 * math.sin(math.pi * rt) + eave_curl * (rt ** 3)
            if rt < 1e-4:
                vt = [self.bm.verts.new((cx, cy, z))]
                vb = [self.bm.verts.new((cx, cy, z - thickness))]
            else:
                vt, vb = [], []
                for k in range(8):
                    a = math.radians(22.5 + k * 45.0)
                    vt.append(self.bm.verts.new((cx + r * math.cos(a), cy + r * math.sin(a), z)))
                    vb.append(self.bm.verts.new((cx + r * math.cos(a), cy + r * math.sin(a), z - thickness)))
            top_rings.append(vt)
            bot_rings.append(vb)

        faces: List[bmesh.types.BMFace] = []
        # Peak triangles
        for k in range(8):
            nk = (k + 1) % 8
            faces.append(self.bm.faces.new([top_rings[0][0], top_rings[1][k], top_rings[1][nk]]))
            faces.append(self.bm.faces.new([bot_rings[0][0], bot_rings[1][nk], bot_rings[1][k]]))
        # Ring quads
        for ri in range(1, len(rings_t) - 1):
            for k in range(8):
                nk = (k + 1) % 8
                faces.append(self.bm.faces.new([top_rings[ri][k], top_rings[ri + 1][k], top_rings[ri + 1][nk], top_rings[ri][nk]]))
                faces.append(self.bm.faces.new([bot_rings[ri][k], bot_rings[ri][nk], bot_rings[ri + 1][nk], bot_rings[ri + 1][k]]))
        # Outer rim edge
        for k in range(8):
            nk = (k + 1) % 8
            faces.append(self.bm.faces.new([bot_rings[-1][k], bot_rings[-1][nk], top_rings[-1][nk], top_rings[-1][k]]))
        self._emit_faces(faces, self.m(mat_roof))

        if with_finial:
            self.cyl((cx, cy, z_peak - 0.05), 0.28, 0.18, 0.25, mat_roof, segs=8)
            self.cyl((cx, cy, z_peak + 0.18), 0.13, 0.03, 0.55, "mat_copper_metal", segs=8)

    def stepped_matouqiang_gable(
        self,
        x_center: float,
        y_center: float,
        depth_y: float,
        wall_thick: float,
        z_base: float,
        z_eave: float,
        z_peak: float,
        mat_wall: str = "mat_plaster_ivory",
        mat_cap: str = "mat_roof_charcoal",
        steps: int = 3,
    ) -> None:
        """Stepped Jiangnan horse-head firewall gable (matouqiang) with stone dado base."""
        stone_h = min(0.42, max(0.24, (z_eave - z_base) * 0.10))
        self.box((x_center, y_center, z_base + stone_h * 0.5), (wall_thick + 0.04, depth_y + 0.04, stone_h), "mat_ashlar_wall")
        self.box((x_center, y_center, (z_base + stone_h + z_eave) * 0.5), (wall_thick, depth_y, z_eave - (z_base + stone_h)), mat_wall)
        for s in range(steps):
            frac = 1.0 - (s / float(steps)) * 0.52
            tier_d = depth_y * frac
            z0 = z_eave + (z_peak - z_eave) * (s / float(steps))
            z1 = z_eave + (z_peak - z_eave) * ((s + 1) / float(steps))
            self.box((x_center, y_center, (z0 + z1) * 0.5), (wall_thick, tier_d, z1 - z0), mat_wall)
            self.box((x_center, y_center, z1 + 0.06), (wall_thick + 0.16, tier_d + 0.18, 0.12), mat_cap)

    def lantern(self, pos: Tuple[float, float, float], scale: float = 1.0) -> None:
        x, y, z = pos
        self.cyl((x, y, z + 0.24 * scale), 0.025 * scale, 0.025 * scale, 0.22 * scale, "mat_walnut_timber", segs=6)
        self.cyl((x, y, z - 0.16 * scale), 0.12 * scale, 0.12 * scale, 0.06 * scale, "mat_walnut_timber", segs=8)
        self.sphere_blob((x, y, z + 0.03 * scale), (0.17 * scale, 0.17 * scale, 0.20 * scale), "mat_lantern_glow", subdivs=1)
        self.cyl((x, y, z + 0.20 * scale), 0.13 * scale, 0.08 * scale, 0.07 * scale, "mat_walnut_timber", segs=8)

    def lattice_window(
        self,
        center: Tuple[float, float, float],
        w: float,
        h: float,
        facing_axis: str = "-Y",
    ) -> None:
        cx, cy, cz = center
        if facing_axis in ("-Y", "+Y"):
            self.box((cx, cy, cz), (w, 0.08, h), "mat_walnut_timber")
            self.box((cx, cy - 0.02 if facing_axis == "-Y" else cy + 0.02, cz), (w - 0.14, 0.05, h - 0.14), "mat_window_glow")
            for frac in (-0.25, 0.25):
                self.box((cx + w * frac, cy - 0.04 if facing_axis == "-Y" else cy + 0.04, cz), (0.05, 0.04, h - 0.10), "mat_walnut_timber")
            self.box((cx, cy - 0.04 if facing_axis == "-Y" else cy + 0.04, cz), (w - 0.10, 0.04, 0.05), "mat_walnut_timber")
        else:
            self.box((cx, cy, cz), (0.08, w, h), "mat_walnut_timber")
            x_face = cx - 0.02 if facing_axis == "-X" else cx + 0.02
            x_bar = cx - 0.04 if facing_axis == "-X" else cx + 0.04
            self.box((x_face, cy, cz), (0.05, w - 0.14, h - 0.14), "mat_window_glow")
            for frac in (-0.25, 0.25):
                self.box((x_bar, cy + w * frac, cz), (0.04, 0.05, h - 0.10), "mat_walnut_timber")
            self.box((x_bar, cy, cz), (0.04, w - 0.10, 0.05), "mat_walnut_timber")

    def hanging_banner(
        self,
        top_pos: Tuple[float, float, float],
        w: float = 0.72,
        h: float = 1.65,
        mat_cloth: str = "mat_banner_indigo",
        tattered: bool = False,
    ) -> None:
        x, y, z = top_pos
        # Horizontal banner pole protruding south (-Y)
        self.cyl((x, y + 0.35, z), 0.035, 0.035, 0.85, "mat_walnut_timber", segs=6, rot_x_deg=90.0)
        self.box((x, y - 0.05, z - h * 0.5), (w, 0.04, h), mat_cloth)
        # Pure geometric Song emblem circle (coin/seal - zero messy text!)
        self.box((x, y - 0.06, z - h * 0.42), (w * 0.48, 0.05, w * 0.48), "mat_banner_gold")
        self.box((x, y - 0.065, z - h * 0.42), (w * 0.18, 0.06, w * 0.18), mat_cloth)
        if tattered:
            self.box((x - w * 0.25, y - 0.05, z - h - 0.12), (w * 0.32, 0.04, 0.25), mat_cloth)
            self.box((x + w * 0.20, y - 0.05, z - h - 0.18), (w * 0.36, 0.04, 0.36), mat_cloth)

    def sampan(self, center: Tuple[float, float, float], rot_z_deg: float = 0.0) -> None:
        """Curved Jiangnan wooden sampan with arched woven-bamboo canopy (5.2m x 1.6m)."""
        cx, cy, cz = center
        rot = Matrix.Rotation(math.radians(rot_z_deg), 3, "Z")
        off = Vector((cx, cy, cz))

        def pt(lx: float, ly: float, lz: float) -> Vector:
            return off + (rot @ Vector((lx, ly, lz)))

        # Hull loft along X (-2.6 .. +2.6m)
        stations = [
            (-2.60, 0.12, 0.08, 0.46),
            (-1.80, 0.52, 0.34, 0.36),
            (-0.90, 0.78, 0.52, 0.30),
            (0.00, 0.80, 0.54, 0.28),
            (0.90, 0.78, 0.52, 0.30),
            (1.80, 0.52, 0.34, 0.36),
            (2.60, 0.14, 0.08, 0.50),
        ]
        rings: List[List[bmesh.types.BMVert]] = []
        for lx, hw, bw, rz in stations:
            # 4 hull cross-section points: port gunwale, port bilge, stbd bilge, stbd gunwale
            z_bot = rz - 0.34
            ring = [
                self.bm.verts.new(pt(lx, -hw, rz)),
                self.bm.verts.new(pt(lx, -bw, z_bot)),
                self.bm.verts.new(pt(lx, bw, z_bot)),
                self.bm.verts.new(pt(lx, hw, rz)),
            ]
            rings.append(ring)

        hull_faces: List[bmesh.types.BMFace] = []
        for i in range(len(rings) - 1):
            r0, r1 = rings[i], rings[i + 1]
            for k in range(3):
                hull_faces.append(self.bm.faces.new([r0[k], r1[k], r1[k + 1], r0[k + 1]]))
            # Deck plank lid inside hull
            hull_faces.append(self.bm.faces.new([r0[0], r0[3], r1[3], r1[0]]))
        hull_faces.append(self.bm.faces.new(rings[0]))
        hull_faces.append(self.bm.faces.new(list(reversed(rings[-1]))))
        self._emit_faces(hull_faces, self.m("mat_pine_timber"))

        # Arched bamboo canopy centered on mid-hull (-0.95 .. +0.95)
        nx_c = 5
        ny_c = 7
        c_top: List[List[bmesh.types.BMVert]] = []
        c_bot: List[List[bmesh.types.BMVert]] = []
        for ix in range(nx_c + 1):
            lx = -0.95 + 1.90 * (ix / float(nx_c))
            row_t, row_b = [], []
            for iy in range(ny_c + 1):
                ang = math.pi * (iy / float(ny_c))
                ly = -0.76 * math.cos(ang)
                lz = 0.28 + 0.96 * math.sin(ang)
                row_t.append(self.bm.verts.new(pt(lx, ly, lz + 0.05)))
                row_b.append(self.bm.verts.new(pt(lx, ly, lz)))
            c_top.append(row_t)
            c_bot.append(row_b)
        can_faces: List[bmesh.types.BMFace] = []
        for ix in range(nx_c):
            for iy in range(ny_c):
                can_faces.append(self.bm.faces.new([c_top[ix][iy], c_top[ix + 1][iy], c_top[ix + 1][iy + 1], c_top[ix][iy + 1]]))
                can_faces.append(self.bm.faces.new([c_bot[ix][iy], c_bot[ix][iy + 1], c_bot[ix + 1][iy + 1], c_bot[ix + 1][iy]]))
        for iy in range(ny_c):
            can_faces.append(self.bm.faces.new([c_bot[0][iy], c_top[0][iy], c_top[0][iy + 1], c_bot[0][iy + 1]]))
            can_faces.append(self.bm.faces.new([c_top[-1][iy], c_bot[-1][iy], c_bot[-1][iy + 1], c_top[-1][iy + 1]]))
        self._emit_faces(can_faces, self.m("mat_bamboo_canopy"))


# ==============================================================================
# ALL 8 ORIGINAL HERO BUILDINGS + SUPPORTING ARCHITECTURAL MODELS
# ==============================================================================
def create_mesh_from_helper(name: str, helper: BmHelper) -> bpy.types.Mesh:
    bmesh.ops.triangulate(helper.bm, faces=helper.bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    helper.bm.to_mesh(mesh)
    helper.bm.free()
    for m in helper.lib.materials:
        mesh.materials.append(m)
    return mesh


def build_gh_city_gatehouse(lib: MaterialLibrary) -> bpy.types.Mesh:
    """Song-Ming City Gatehouse (14.0m wide x 6.6m deep x 9.8m tall, 6.4m clear arch tunnel)."""
    b = BmHelper(lib)
    # Stone bastion piers flanking the 6.4m wide central arch tunnel (X in [-3.2, +3.2])
    b.box_bounds(-7.0, -3.2, -3.3, 3.3, 0.0, 5.2, "mat_ashlar_wall")
    b.box_bounds(3.2, 7.0, -3.3, 3.3, 0.0, 5.2, "mat_ashlar_wall")
    # Vaulted arch bridge deck above Z = 4.2m + faceted arch voussoirs
    b.box_bounds(-3.2, 3.2, -3.3, 3.3, 4.3, 5.2, "mat_ashlar_wall")
    n_arch = 10
    for k in range(n_arch):
        a0 = math.pi * (k / float(n_arch))
        a1 = math.pi * ((k + 1) / float(n_arch))
        am = 0.5 * (a0 + a1)
        x0, z0 = -3.2 * math.cos(a0), 2.2 + 2.1 * math.sin(a0)
        x1, z1 = -3.2 * math.cos(a1), 2.2 + 2.1 * math.sin(a1)
        mx, mz = 0.5 * (x0 + x1), 0.5 * (z0 + z1)
        seg_w = math.hypot(x1 - x0, z1 - z0) + 0.14
        ang = math.degrees(math.atan2(z1 - z0, x1 - x0))
        b._add_oriented_bar((mx, 0.0, mz + 0.18), (seg_w, 6.65, 0.42), (0.0, -ang, 0.0), "mat_stone_carved")
        # Fill spandrels cleanly up to Z = 4.35
        if mz + 0.25 < 4.35:
            b.box((mx, 0.0, (mz + 0.25 + 4.35) * 0.5), (abs(x1 - x0) + 0.18, 6.55, 4.35 - (mz + 0.25)), "mat_ashlar_wall")

    # Open heavy studded timber gate leaves swung wide inside arch cheeks (leaving 5.6m clear)
    for sx in (-1.0, 1.0):
        b.box((sx * 3.05, 0.0, 1.85), (0.22, 2.8, 3.7), "mat_walnut_timber")
        for r_z in (0.7, 1.6, 2.5, 3.3):
            for r_y in (-0.9, -0.3, 0.3, 0.9):
                b.box((sx * 2.93, r_y, r_z), (0.06, 0.12, 0.12), "mat_copper_metal")
    # Blank carved lintel plaques on front (-Y) and back (+Y)
    for sy in (-1.0, 1.0):
        b.box((0.0, sy * 3.32, 4.72), (2.8, 0.14, 0.72), "mat_stone_carved")

    # Crenellated battlements (merlons) atop stone bastion at Z = 5.2..6.15m
    for sy in (-3.05, 3.05):
        for mx in (-6.2, -4.4, -2.6, -0.8, 1.0, 2.8, 4.6, 6.3):
            b.box((mx, sy, 5.65), (1.05, 0.45, 0.92), "mat_ashlar_wall")
            b.box((mx, sy, 6.14), (1.14, 0.52, 0.10), "mat_stone_carved")

    # Upper timber watchtower (7.4m x 4.2m, Z = 5.2..7.6m)
    b.box((0.0, 0.0, 6.2), (6.8, 3.6, 2.0), "mat_plaster_ivory")
    for px in (-3.4, -1.1, 1.1, 3.4):
        for py in (-1.9, 1.9):
            b.cyl((px, py, 5.2), 0.14, 0.13, 2.4, "mat_walnut_timber", segs=8)
    for sy in (-1.95, 1.95):
        b.box((0.0, sy, 5.65), (6.9, 0.14, 0.85), "mat_walnut_timber")
    for wx in (-2.2, 0.0, 2.2):
        b.lattice_window((wx, -1.82, 6.5), 1.25, 1.05, "-Y")
        b.lattice_window((wx, 1.82, 6.5), 1.25, 1.05, "+Y")
    b.curved_gable_roof((0.0, 0.0), 7.6, 4.4, z_eave=7.55, z_ridge=9.65, overhang_x=0.75, overhang_y=0.75, eave_curl=0.28)
    # 4 glowing red lanterns under watchtower eaves
    for lx in (-3.6, 3.6):
        for ly in (-2.25, 2.25):
            b.lantern((lx, ly, 7.15), scale=1.0)
    return create_mesh_from_helper("gh_city_gatehouse", b)


def build_gh_merchant_guild_hall(lib: MaterialLibrary) -> bpy.types.Mesh:
    """Grand 2-Story Merchant Guild Hall (13.5m wide x 8.2m deep x 8.6m tall)."""
    b = BmHelper(lib)
    # Bluestone raised plinth & 3-step front entrance stairs (-Y) supporting full firewall footprint
    b.box_bounds(-6.68, 6.68, -3.5, 4.5, 0.0, 0.45, "mat_stone_carved")
    for step in range(3):
        z1 = 0.15 * (step + 1)
        b.box_bounds(-3.0, 3.0, -4.1 + step * 0.22, -3.5, 0.0, z1, "mat_terrace_bluestone")

    # Main 2-story whitewashed plaster body & stepped horse-head gables (matouqiang)
    b.box_bounds(-6.25, 6.25, -2.3, 3.8, 0.45, 6.0, "mat_plaster_ivory")
    for sx in (-6.42, 6.42):
        b.stepped_matouqiang_gable(sx, 0.75, 7.4, 0.36, 0.45, 6.28, 8.92, steps=3)

    # Ground-floor open timber portico (-Y front: Y in [-3.5, -2.3])
    for px in (-6.1, -3.6, -1.6, 1.6, 3.6, 6.1):
        b.cyl((px, -3.4, 0.45), 0.15, 0.14, 3.05, "mat_walnut_timber", segs=8)
    b.box((0.0, -3.4, 3.35), (12.6, 0.24, 0.24), "mat_walnut_timber")
    # Dark double entrance doorway + glowing flanking windows
    b.box((0.0, -2.32, 1.75), (2.4, 0.12, 2.45), "mat_walnut_timber")
    b.box((0.0, -2.36, 1.75), (2.1, 0.08, 2.25), "mat_pine_timber")
    for wx in (-4.85, -2.55, 2.55, 4.85):
        b.lattice_window((wx, -2.32, 1.95), 1.45, 1.35, "-Y")

    # Flanking silk/tea display counters & neat timber crates inside portico wings
    for sx in (-4.9, 4.9):
        b.box((sx, -2.9, 0.88), (2.1, 0.85, 0.82), "mat_pine_timber")
        b.box((sx - 0.5, -2.9, 1.38), (0.65, 0.45, 0.22), "mat_banner_indigo")
        b.box((sx + 0.4, -2.9, 1.38), (0.55, 0.45, 0.22), "mat_ceramic_jar")

    # Lower portico tiled eave awning
    b.curved_gable_roof((0.0, -3.05), 12.48, 1.9, z_eave=3.20, z_ridge=4.15, overhang_x=0.0, overhang_y=0.45, eave_curl=0.14, tilt_front_only=True)

    # Upper 2nd-story recessed timber veranda & glowing lattice screens
    b.box((0.0, -2.42, 4.95), (9.4, 0.18, 1.75), "mat_walnut_timber")
    for wx in (-3.2, -1.1, 1.1, 3.2):
        b.lattice_window((wx, -2.48, 5.05), 1.55, 1.25, "-Y")
    b.box((0.0, -2.75, 4.18), (9.4, 0.12, 0.72), "mat_walnut_timber")

    # Main Song-Ming curved charcoal-tile upper roof tucked cleanly inside stepped firewalls
    b.curved_gable_roof((0.0, 0.75), 12.46, 6.0, z_eave=5.92, z_ridge=8.38, overhang_x=0.0, overhang_y=0.55, eave_curl=0.16)

    # 4 hanging red lanterns & 2 indigo coin-emblem banners
    for lx in (-5.6, -2.1, 2.1, 5.6):
        b.lantern((lx, -3.65, 2.90), scale=1.05)
    b.hanging_banner((-5.7, -3.45, 4.90), w=0.78, h=1.80, mat_cloth="mat_banner_indigo")
    b.hanging_banner((5.7, -3.45, 4.90), w=0.78, h=1.80, mat_cloth="mat_banner_indigo")
    return create_mesh_from_helper("gh_merchant_guild_hall", b)


def build_gh_breakthrough_pavilion(lib: MaterialLibrary) -> bpy.types.Mesh:
    """Octagonal 2-Tier Breakthrough Martial Pavilion (7.2m dais, 6.6m pavilion, 7.0m tall)."""
    b = BmHelper(lib)
    # Octagonal cut-stone plinth (R=3.55m, height 0.55m)
    b.cyl((0.0, 0.0, 0.0), 3.60, 3.55, 0.55, "mat_stone_carved", segs=8, rot_z_deg=22.5)
    # Front 3-step South access stairs (-Y)
    for step in range(3):
        b.box_bounds(-1.35, 1.35, -3.85 + step * 0.26, -3.1, 0.0, 0.18 * (step + 1), "mat_terrace_bluestone")

    # 8 dark walnut columns + carved railings between non-front bays
    col_r = 2.75
    col_pts = []
    for k in range(8):
        a = math.radians(22.5 + k * 45.0)
        cx, cy = col_r * math.cos(a), col_r * math.sin(a)
        col_pts.append((cx, cy))
        b.cyl((cx, cy, 0.55), 0.15, 0.14, 2.85, "mat_walnut_timber", segs=8)
        b.cyl((cx, cy, 0.52), 0.22, 0.20, 0.16, "mat_stone_carved", segs=8)

    for k in range(8):
        nk = (k + 1) % 8
        p0, p1 = col_pts[k], col_pts[nk]
        mid_y = 0.5 * (p0[1] + p1[1])
        # Leave South front bay open for entrance stairs!
        if mid_y < -2.2 and abs(p0[0] + p1[0]) < 1.2:
            continue
        mid = (0.5 * (p0[0] + p1[0]), mid_y, 0.96)
        ang = math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0]))
        span = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
        b._add_oriented_bar(mid, (span, 0.12, 0.68), (0.0, 0.0, ang), "mat_walnut_timber")

    # Lower octagonal flared charcoal roof skirt + upper lantern story + spire roof
    b.octagonal_curved_roof((0.0, 0.0), 3.85, z_eave=3.20, z_peak=4.45, eave_curl=0.30, with_finial=False)
    b.cyl((0.0, 0.0, 4.05), 1.85, 1.85, 0.95, "mat_walnut_timber", segs=8, rot_z_deg=22.5)
    b.octagonal_curved_roof((0.0, 0.0), 2.55, z_eave=4.85, z_peak=6.55, eave_curl=0.28, with_finial=True)
    # 4 corner lanterns hanging from lower eaves
    for k in (1, 3, 5, 7):
        a = math.radians(22.5 + k * 45.0)
        b.lantern((3.35 * math.cos(a), 3.35 * math.sin(a), 2.95), scale=0.88)
    return create_mesh_from_helper("gh_breakthrough_pavilion", b)


def build_gh_lakeside_teahouse(lib: MaterialLibrary) -> bpy.types.Mesh:
    """2-Story Lakeside Tea House (12.5m wide x 7.5m deep x 8.2m tall) with cantilevered veranda."""
    b = BmHelper(lib)
    # Bluestone plinth & 3-step entrance stairs supporting full firewall footprint
    b.box_bounds(-6.24, 6.24, -3.5, 4.1, 0.0, 0.42, "mat_stone_carved")
    for step in range(3):
        b.box_bounds(-2.2, 2.2, -3.95 + step * 0.22, -3.45, 0.0, 0.14 * (step + 1), "mat_terrace_bluestone")

    # Whitewashed plaster side wings + stepped horse-head gables
    b.box_bounds(-5.88, 5.88, -2.75, 3.5, 0.42, 5.95, "mat_plaster_ivory")
    for sx in (-6.06, 6.06):
        b.stepped_matouqiang_gable(sx, 0.35, 7.4, 0.36, 0.42, 6.25, 8.62, steps=3)

    # Central dark-walnut open timber bay (X in [-3.3, +3.3])
    for px in (-3.3, -1.2, 1.2, 3.3):
        b.cyl((px, -3.15, 0.42), 0.14, 0.13, 5.55, "mat_walnut_timber", segs=8)
    b.box((0.0, -2.78, 1.75), (2.2, 0.14, 2.45), "mat_walnut_timber")
    b.box((0.0, -2.84, 1.75), (1.9, 0.08, 2.20), "mat_pine_timber")
    for wx in (-2.25, 2.25):
        b.lattice_window((wx, -2.78, 1.90), 1.55, 1.35, "-Y")
    # Plaster wing lattice windows
    for wx in (-4.65, 4.65):
        b.lattice_window((wx, -2.78, 1.95), 1.35, 1.35, "-Y")
        b.lattice_window((wx, -2.78, 4.85), 1.35, 1.35, "-Y")

    # Cantilevered 2nd-story walnut veranda balcony facing South promenade & South Lake
    b.box((0.0, -3.35, 3.25), (6.9, 1.25, 0.18), "mat_walnut_timber")
    b.box((0.0, -3.92, 3.72), (6.9, 0.12, 0.84), "mat_walnut_timber")
    for sx in (-3.4, 3.4):
        b.box((sx, -3.35, 3.72), (0.12, 1.25, 0.84), "mat_walnut_timber")
    for wx in (-2.15, 0.0, 2.15):
        b.lattice_window((wx, -2.80, 4.80), 1.65, 1.45, "-Y")

    # Main Song-Ming curved charcoal roof tucked cleanly inside stepped firewalls
    b.curved_gable_roof((0.0, 0.25), 11.74, 6.0, z_eave=5.88, z_ridge=8.10, overhang_x=0.0, overhang_y=0.55, eave_curl=0.16)
    # 4 hanging red lanterns, 2 indigo teapot banners, and earthen tea jars beside steps
    for lx in (-3.1, 3.1):
        b.lantern((lx, -3.45, 2.85), scale=0.95)
        b.lantern((lx, -3.45, 5.45), scale=0.95)
    b.hanging_banner((-4.1, -3.05, 5.20), w=0.72, h=1.70, mat_cloth="mat_banner_indigo")
    b.hanging_banner((4.1, -3.05, 5.20), w=0.72, h=1.70, mat_cloth="mat_banner_indigo")
    for jx, jy in ((-5.4, -3.3), (-4.7, -3.35), (4.8, -3.35)):
        b.cyl((jx, jy, 0.42), 0.24, 0.20, 0.56, "mat_ceramic_jar", segs=10)
    return create_mesh_from_helper("gh_lakeside_teahouse", b)


def build_gh_relay_horse_stable(lib: MaterialLibrary) -> bpy.types.Mesh:
    """Open-Front Relay Timber Horse Stable (10.5m wide x 6.2m deep x 5.4m tall)."""
    b = BmHelper(lib)
    # Compacted stone-curbed base pad
    b.box_bounds(-5.2, 5.2, -3.0, 3.0, 0.0, 0.16, "mat_courtyard_stone")
    # Back & side plaster/plank wainscoting walls
    b.box_bounds(-5.0, 5.0, 2.6, 2.9, 0.16, 2.95, "mat_plaster_ivory")
    b.box_bounds(-5.0, 5.0, 0.6, 2.6, 0.16, 1.35, "mat_pine_timber")
    for sx in (-4.9, 4.9):
        b.box_bounds(sx - 0.14, sx + 0.14, -2.5, 2.8, 0.16, 2.75, "mat_pine_timber")
    # Open-front heavy pine posts & tie beams
    for px in (-4.9, -1.65, 1.65, 4.9):
        for py in (-2.55, 2.65):
            b.cyl((px, py, 0.16), 0.13, 0.12, 2.85, "mat_walnut_timber", segs=8)
    b.box((0.0, -2.55, 2.92), (10.0, 0.22, 0.22), "mat_walnut_timber")
    b.box((0.0, 2.65, 2.92), (10.0, 0.22, 0.22), "mat_walnut_timber")
    # Pitched roof
    b.curved_gable_roof((0.0, 0.1), 10.2, 5.6, z_eave=2.88, z_ridge=5.25, overhang_x=0.50, overhang_y=0.60, eave_curl=0.18)
    # Interior hay mounds, feeding trough, and front hitching rail
    b.sphere_blob((-3.2, 0.8, 0.65), (1.1, 0.9, 0.65), "mat_hay_straw", subdivs=2)
    b.sphere_blob((3.1, 1.1, 0.58), (0.95, 0.85, 0.58), "mat_hay_straw", subdivs=2)
    b.box((0.0, 1.4, 0.45), (2.4, 0.65, 0.55), "mat_pine_timber")
    # Side hitching rail & water trough
    b.box((-3.3, -2.85, 0.95), (2.6, 0.10, 0.10), "mat_pine_timber")
    b.cyl((-4.4, -2.85, 0.16), 0.08, 0.08, 0.92, "mat_walnut_timber", segs=6)
    b.cyl((-2.2, -2.85, 0.16), 0.08, 0.08, 0.92, "mat_walnut_timber", segs=6)
    b.box((3.2, -2.85, 0.42), (1.8, 0.62, 0.48), "mat_stone_carved")
    b.lantern((-4.6, -2.75, 2.65), scale=0.88)
    return create_mesh_from_helper("gh_relay_horse_stable", b)


def build_gh_ferry_dock_pavilion(lib: MaterialLibrary, include_water_stage: bool = False) -> bpy.types.Mesh:
    """
    Waterfront Timber Ferry Dock & Waiting Pavilion (8.5m x 11.5m deck at local Z=0).
    In town scene: origin sits at pier center (wx=8.5, wy=-0.85, wz=36.55).
    In isolated studio turnaround: includes compact water slab + stone landing steps + 2 moored sampans.
    """
    b = BmHelper(lib)
    # Dark-timber pier deck (8.5m wide x 11.5m long) with flush planks from Y=-5.75 to +5.75
    n_planks = 24
    for i in range(n_planks):
        py = -5.75 + (11.5 * (i + 0.5) / n_planks)
        b.box((0.0, py, -0.06), (8.4, 0.44, 0.12), "mat_pine_timber")
    for sx in (-4.1, 0.0, 4.1):
        b.box((sx, 0.0, -0.18), (0.28, 11.5, 0.22), "mat_walnut_timber")
    # Heavy timber pilings descending 2.0m into lakebed; keep NW stair entry corner flush below deck
    for px in (-4.05, 4.05):
        for py in (-5.2, -2.6, 0.0, 2.6, 5.2):
            top_above = 0.0 if (px < 0.0 and py > 4.0) else 0.38
            b.cyl((px, py, -2.0), 0.17, 0.16, 2.0 + top_above, "mat_walnut_timber", segs=8)

    # Open 4-post tiled waiting pavilion (4.2m x 4.2m x 3.8m) on East edge of pier
    pav_cx, pav_cy = 2.10, 3.15
    for dx in (-1.85, 1.85):
        for dy in (-1.85, 1.85):
            b.cyl((pav_cx + dx, pav_cy + dy, 0.0), 0.14, 0.13, 2.55, "mat_walnut_timber", segs=8)
            b.cyl((pav_cx + dx, pav_cy + dy, 0.0), 0.22, 0.20, 0.18, "mat_stone_carved", segs=8)
    # Waiting benches on East & North pavilion edges (West & South stay open to pier!)
    b.box((pav_cx + 1.65, pav_cy, 0.45), (0.48, 3.4, 0.42), "mat_pine_timber")
    b.box((pav_cx, pav_cy + 1.65, 0.45), (3.4, 0.48, 0.42), "mat_pine_timber")
    b.curved_gable_roof((pav_cx, pav_cy), 4.1, 4.1, z_eave=2.45, z_ridge=3.75, overhang_x=0.45, overhang_y=0.45, eave_curl=0.24)

    # Tall timber lantern post near SE pier edge
    b.cyl((3.85, 0.65, 0.0), 0.12, 0.10, 3.45, "mat_walnut_timber", segs=8)
    b.box((3.50, 0.65, 3.35), (0.85, 0.12, 0.12), "mat_walnut_timber")
    b.lantern((3.18, 0.65, 3.05), scale=0.95)

    if include_water_stage:
        # Studio stage compact quay step + water + 2 moored sampans matching spec
        b.box((-1.8, 6.3, -0.02), (5.0, 1.2, 1.65), "mat_ashlar_wall")
        b.box((1.6, 0.2, -0.78), (11.8, 12.2, 0.12), "mat_water_lake")
        b.sampan((5.4, 2.3, -0.75), rot_z_deg=84.0)
        b.sampan((5.6, -0.1, -0.75), rot_z_deg=95.0)

    return create_mesh_from_helper("gh_ferry_dock_pavilion" if not include_water_stage else "gh_ferry_dock_studio", b)


def build_gh_artisan_workshop(lib: MaterialLibrary) -> bpy.types.Mesh:
    """Open-Front Jiangnan Craft Workshop (10.0m wide x 6.8m deep x 6.6m tall)."""
    b = BmHelper(lib)
    # Stone plinth supporting full firewall footprint
    b.box_bounds(-5.00, 5.00, -3.3, 3.9, 0.0, 0.28, "mat_stone_carved")
    # Main whitewashed workshop body + stepped horse-head gables
    b.box_bounds(-4.65, 4.65, -0.5, 3.2, 0.28, 3.65, "mat_plaster_ivory")
    for sx in (-4.82, 4.82):
        b.stepped_matouqiang_gable(sx, 1.35, 5.0, 0.34, 0.28, 3.92, 6.45, steps=3)
    b.curved_gable_roof((0.0, 1.35), 9.30, 3.8, z_eave=3.62, z_ridge=5.96, overhang_x=0.0, overhang_y=0.50, eave_curl=0.14)

    # Open-front timber work awning (-Y front: Y in [-3.1, -0.5])
    for px in (-4.6, -0.4, 4.6):
        b.cyl((px, -2.95, 0.28), 0.13, 0.12, 2.45, "mat_walnut_timber", segs=8)
    b.box((0.0, -2.95, 2.65), (9.4, 0.18, 0.18), "mat_walnut_timber")
    b.curved_gable_roof((0.0, -1.85), 9.30, 2.6, z_eave=2.45, z_ridge=3.55, overhang_x=0.0, overhang_y=0.35, eave_curl=0.12, tilt_front_only=True)

    # Left bay: Stone Blacksmith / Alchemy Hearth + Glowing Ember + Anvil + Quench Barrel
    b.box((-2.6, -1.35, 0.92), (1.8, 1.25, 1.25), "mat_ashlar_wall")
    b.box((-2.6, -1.55, 0.95), (0.95, 0.72, 0.55), "mat_forge_ember")
    b.cyl((-2.5, -2.55, 0.28), 0.28, 0.26, 0.55, "mat_pine_timber", segs=8)
    b.box((-2.5, -2.55, 0.95), (0.58, 0.26, 0.26), "mat_iron_dark")
    b.cyl((-1.3, -2.45, 0.28), 0.32, 0.30, 0.65, "mat_pine_timber", segs=10)

    # Right bay: Herb / Silk Drying Table + Indigo Cloth Awning + Crates
    b.box((2.4, -1.95, 0.72), (2.4, 1.15, 0.85), "mat_pine_timber")
    b.box((2.4, -1.95, 1.20), (2.1, 0.90, 0.10), "mat_foliage_willow")
    b.box((2.4, -3.15, 2.30), (2.8, 0.95, 0.08), "mat_banner_indigo")
    b.lattice_window((2.3, -0.52, 2.25), 1.45, 1.10, "-Y")
    b.lantern((-4.3, -3.15, 2.25), scale=0.88)
    return create_mesh_from_helper("gh_artisan_workshop", b)


def build_gh_beggar_alley_outpost(lib: MaterialLibrary) -> bpy.types.Mesh:
    """Beggar Outpost Side-Alley Corner (9.0m wide x 6.2m deep x 5.6m tall)."""
    b = BmHelper(lib)
    # Weathered dark alley stone floor pad
    b.box_bounds(-4.4, 4.4, -2.9, 3.0, 0.0, 0.14, "mat_alley_stone")
    # L-shaped weathered grey-plaster walls (North back + East side) with chipped tile coping
    b.box_bounds(-4.3, 4.3, 1.9, 2.75, 0.14, 3.85, "mat_plaster_weathered")
    b.box_bounds(3.35, 4.3, -2.6, 2.75, 0.14, 3.85, "mat_plaster_weathered")
    b.box_bounds(-4.35, 4.35, 1.85, 2.85, 3.85, 4.02, "mat_roof_patched")
    b.box_bounds(3.3, 4.38, -2.65, 2.85, 3.85, 4.02, "mat_roof_patched")
    # Main corner pitched roof with missing/patched tiles look
    b.curved_gable_roof((0.3, 1.9), 7.8, 2.4, z_eave=3.95, z_ridge=5.45, mat_roof="mat_roof_patched", overhang_x=0.35, overhang_y=0.40, eave_curl=0.10)

    # Patched crooked timber lean-to awning over dark alley doorway
    b.box((0.2, 1.88, 1.15), (1.35, 0.10, 2.05), "mat_walnut_timber")
    for px in (-2.5, 2.8):
        b.cyl((px, -0.8, 0.14), 0.11, 0.10, 2.35, "mat_pine_timber", segs=7)
    b.box((0.15, -0.8, 2.42), (5.5, 0.14, 0.14), "mat_pine_timber")
    b.curved_gable_roof((0.15, 0.55), 5.6, 2.9, z_eave=2.35, z_ridge=3.20, mat_roof="mat_roof_patched", overhang_x=0.25, overhang_y=0.30, eave_curl=0.05, tilt_front_only=True)

    # Woven bamboo baskets, clay wine jugs, gourd lantern & tattered indigo gourd banner
    for bx, by, r in ((-3.0, -0.2, 0.34), (-2.1, -0.6, 0.28), (-2.9, 0.7, 0.32)):
        b.cyl((bx, by, 0.14), r * 0.78, r, 0.58, "mat_bamboo_canopy", segs=10)
    b.cyl((2.6, -0.4, 0.14), 0.24, 0.18, 0.55, "mat_ceramic_jar", segs=10)
    # Glowing gourd lantern
    b.sphere_blob((1.65, -0.95, 1.98), (0.16, 0.16, 0.16), "mat_lantern_glow", subdivs=1)
    b.sphere_blob((1.65, -0.95, 2.22), (0.11, 0.11, 0.12), "mat_lantern_glow", subdivs=1)
    b.hanging_banner((3.85, -2.55, 3.35), w=0.72, h=1.50, mat_cloth="mat_banner_indigo", tattered=True)
    return create_mesh_from_helper("gh_beggar_alley_outpost", b)


def build_gh_shaolin_pavilion(lib: MaterialLibrary) -> bpy.types.Mesh:
    """Song-Ming Tranquil Courtyard Pavilion (7.0m wide x 5.5m deep x 4.8m tall)."""
    b = BmHelper(lib)
    b.box_bounds(-3.4, 3.4, -2.6, 2.6, 0.0, 0.42, "mat_stone_carved")
    b.box_bounds(-1.1, 1.1, -2.9, -2.5, 0.0, 0.24, "mat_terrace_bluestone")
    b.box_bounds(-2.9, 2.9, -1.2, 2.2, 0.42, 2.85, "mat_plaster_ivory")
    for px in (-3.0, -1.0, 1.0, 3.0):
        b.cyl((px, -2.2, 0.42), 0.12, 0.11, 2.45, "mat_walnut_timber", segs=8)
    b.box((0.0, -1.22, 1.55), (1.35, 0.12, 2.15), "mat_walnut_timber")
    b.lattice_window((-1.95, -1.22, 1.65), 1.05, 1.05, "-Y")
    b.lattice_window((1.95, -1.22, 1.65), 1.05, 1.05, "-Y")
    b.curved_gable_roof((0.0, 0.1), 6.8, 5.2, z_eave=2.82, z_ridge=4.75, overhang_x=0.50, overhang_y=0.55, eave_curl=0.22)
    return create_mesh_from_helper("gh_shaolin_pavilion", b)


def build_gh_shophouse_2f(lib: MaterialLibrary) -> bpy.types.Mesh:
    """Modular 2-Story Jiangnan Stepped-Gable Shophouse (9.5m wide x 6.5m deep x 7.0m tall)."""
    b = BmHelper(lib)
    # Stone plinth supporting full firewall footprint
    b.box_bounds(-4.76, 4.76, -3.15, 3.65, 0.0, 0.34, "mat_stone_carved")
    b.box_bounds(-4.42, 4.42, -1.8, 3.0, 0.34, 4.80, "mat_plaster_ivory")
    for sx in (-4.58, 4.58):
        b.stepped_matouqiang_gable(sx, 0.6, 6.0, 0.34, 0.34, 5.05, 7.22, steps=3)
        # Architectural walnut beam trim & upper clerestory lattice windows on gable ends
        side = "-X" if sx < 0.0 else "+X"
        b.box((sx + (-0.18 if sx < 0.0 else 0.18), 0.6, 2.68), (0.06, 5.9, 0.14), "mat_walnut_timber")
        b.lattice_window((sx + (-0.18 if sx < 0.0 else 0.18), 0.6, 3.90), 1.30, 1.05, side)
    # Front timber shop portico (-Y)
    for px in (-4.3, -1.4, 1.4, 4.3):
        b.cyl((px, -2.95, 0.34), 0.12, 0.11, 2.40, "mat_walnut_timber", segs=8)
    b.box((0.0, -2.95, 2.68), (8.8, 0.18, 0.18), "mat_walnut_timber")
    b.curved_gable_roof((0.0, -2.4), 8.80, 1.6, z_eave=2.55, z_ridge=3.25, overhang_x=0.0, overhang_y=0.35, eave_curl=0.12, tilt_front_only=True)
    b.box((0.0, -1.82, 1.45), (1.7, 0.10, 2.15), "mat_walnut_timber")
    for wx in (-2.9, 2.9):
        b.lattice_window((wx, -1.82, 1.65), 1.35, 1.25, "-Y")
        b.lattice_window((wx, -1.82, 3.95), 1.25, 1.15, "-Y")
    b.lattice_window((0.0, -1.82, 3.95), 1.55, 1.15, "-Y")
    b.curved_gable_roof((0.0, 0.6), 8.80, 4.8, z_eave=4.72, z_ridge=6.76, overhang_x=0.0, overhang_y=0.50, eave_curl=0.14)
    b.lantern((-3.8, -3.15, 2.28), scale=0.85)
    b.lantern((3.8, -3.15, 2.28), scale=0.85)
    b.hanging_banner((-4.1, -3.10, 4.25), w=0.65, h=1.45, mat_cloth="mat_banner_indigo")
    return create_mesh_from_helper("gh_shophouse_2f", b)


# ==============================================================================
# TERRAIN, SEAWALL, STAIRS, WALLS, PROPS, TREES, HERO MANNEQUINS & OVERLAYS
# ==============================================================================
def build_terrain_and_water(lib: MaterialLibrary) -> List[bpy.types.Object]:
    objs: List[bpy.types.Object] = []

    # 1. Main Town Ground + Outer Meadow Apron (Y = 0.0m, North of Z = +30.0m, notched at Landing Steps)
    b_g = BmHelper(lib)
    lx0, lx1, lzn, lzs = spec.LANDING_STAIR_BOUNDS
    notch_x0, notch_x1 = lx0 - 0.35, lx1 + 0.35
    # Main town stone substrate [-84..+84] x [-44..+30], cut cleanly around Landing Stair notch
    b_g.box_bounds(-84.0, 84.0, -lzn, 44.0, -0.35, 0.0, "mat_courtyard_stone")
    b_g.box_bounds(-84.0, notch_x0, -30.0, -lzn, -0.35, 0.0, "mat_courtyard_stone")
    b_g.box_bounds(notch_x1, 84.0, -30.0, -lzn, -0.35, 0.0, "mat_courtyard_stone")
    # Outer green meadow apron around West, East, North walls
    b_g.box_bounds(-120.0, -84.0, -30.0, 72.0, -0.35, 0.0, "mat_outer_grass")
    b_g.box_bounds(84.0, 120.0, -30.0, 72.0, -0.35, 0.0, "mat_outer_grass")
    b_g.box_bounds(-84.0, 84.0, 44.0, 72.0, -0.35, 0.0, "mat_outer_grass")
    # Paving zones (flush raised crisp bluestone vs quieter courtyard pads, notched around landing steps)
    for pz in spec.PAVING_ZONES:
        x0, x1, z0, z1 = pz["bounds"]
        mat_name = (
            "mat_bluestone_paver"
            if pz["kind"] == "avenue"
            else ("mat_alley_stone" if pz["kind"] == "alley" else "mat_courtyard_stone")
        )
        top_z = 0.014 if pz["kind"] == "avenue" else 0.008
        if pz["id"] == "ave_waterfront":
            b_g.box_bounds(x0, x1, -lzn, -z0, -0.02, top_z, mat_name)
            b_g.box_bounds(x0, notch_x0, -z1, -lzn, -0.02, top_z, mat_name)
            b_g.box_bounds(notch_x1, x1, -z1, -lzn, -0.02, top_z, mat_name)
        else:
            b_g.box_bounds(x0, x1, -z1, -z0, -0.02, top_z, mat_name)
    mesh_g = create_mesh_from_helper("Main_Town_Terrain", b_g)
    obj_g = bpy.data.objects.new("Main_Town_Terrain", mesh_g)
    bpy.context.scene.collection.objects.link(obj_g)
    objs.append(obj_g)

    # 2. North Breakthrough Terrace (Y = +1.60m, crisp 90-degree vertical cut-stone walls)
    b_nt = BmHelper(lib)
    nx0, nx1, nz0, nz1 = spec.NORTH_TERRACE_BOUNDS
    b_nt.box_bounds(nx0, nx1, -nz1, -nz0, 0.0, spec.Y_NORTH_TERRACE - 0.04, "mat_ashlar_wall")
    b_nt.box_bounds(nx0, nx1, -nz1, -nz0, spec.Y_NORTH_TERRACE - 0.04, spec.Y_NORTH_TERRACE, "mat_terrace_bluestone")
    mesh_nt = create_mesh_from_helper("North_Breakthrough_Terrace", b_nt)
    obj_nt = bpy.data.objects.new("North_Breakthrough_Terrace", mesh_nt)
    bpy.context.scene.collection.objects.link(obj_nt)
    objs.append(obj_nt)

    # 3. Pure-Bluestone Grand Staircase (9.0m wide, 10 solid cut-bluestone steps, 0 dirt)
    b_gs = BmHelper(lib)
    sx0, sx1, sz_n, sz_s = spec.GRAND_STAIR_BOUNDS
    run_z = sz_s - sz_n
    step_d = run_z / spec.GRAND_STAIR_STEPS
    step_h = spec.Y_NORTH_TERRACE / spec.GRAND_STAIR_STEPS
    for k in range(spec.GRAND_STAIR_STEPS):
        # k=0 at South bottom (sz_s), k=9 at North top (sz_n)
        st_z_s = sz_s - k * step_d
        st_z_n = sz_s - (k + 1) * step_d
        top_y = (k + 1) * step_h
        b_gs.box_bounds(sx0, sx1, -st_z_s, -st_z_n, 0.0, top_y, "mat_terrace_bluestone")
    mesh_gs = create_mesh_from_helper("Grand_Bluestone_Staircase", b_gs)
    obj_gs = bpy.data.objects.new("Grand_Bluestone_Staircase", mesh_gs)
    bpy.context.scene.collection.objects.link(obj_gs)
    objs.append(obj_gs)

    # 4. Crisp 90-Degree South Seawall (Z = +30.0m) + Recessed Waterfront Landing Steps
    b_sw = BmHelper(lib)
    # West & East solid 90-degree seawall wings descending from Y=0.0m to lakebed Y=-2.35m
    b_sw.box_bounds(-120.0, notch_x0, -30.3, -29.6, spec.Y_LAKEBED, 0.0, "mat_ashlar_wall")
    b_sw.box_bounds(notch_x1, 120.0, -30.3, -29.6, spec.Y_LAKEBED, 0.0, "mat_ashlar_wall")
    # Recessed Landing Steps (5 cut-bluestone risers stepping +0.014m promenade -> -0.85m pier)
    l_step_d = (lzs - lzn) / spec.LANDING_STAIR_STEPS
    l_step_h = abs(spec.Y_PIER_DECK) / spec.LANDING_STAIR_STEPS
    for k in range(spec.LANDING_STAIR_STEPS):
        tz_n = lzn + k * l_step_d
        tz_s = lzn + (k + 1) * l_step_d
        top_y = 0.014 if k == 0 else -k * l_step_h
        b_sw.box_bounds(lx0, lx1, -tz_s, -tz_n, spec.Y_LAKEBED, top_y, "mat_terrace_bluestone")
    # Vertical side cheek walls descending to lakebed (kerb cap comes from WALL_SEGMENTS)
    b_sw.box_bounds(notch_x0, lx0, -lzs, -lzn, spec.Y_LAKEBED, 0.0, "mat_stone_carved")
    b_sw.box_bounds(lx1, notch_x1, -lzs, -lzn, spec.Y_LAKEBED, 0.0, "mat_stone_carved")
    mesh_sw = create_mesh_from_helper("South_Seawall_90deg", b_sw)
    obj_sw = bpy.data.objects.new("South_Seawall_90deg", mesh_sw)
    bpy.context.scene.collection.objects.link(obj_sw)
    objs.append(obj_sw)

    # 5. South Lakebed + South_Lake_Water (ONLY South of Z = +30.0m, Y = -1.60m)
    b_bed = BmHelper(lib)
    b_bed.box_bounds(-120.0, 120.0, -76.0, -30.0, spec.Y_LAKEBED - 0.3, spec.Y_LAKEBED, "mat_lakebed")
    mesh_bed = create_mesh_from_helper("South_Lakebed", b_bed)
    obj_bed = bpy.data.objects.new("South_Lakebed", mesh_bed)
    bpy.context.scene.collection.objects.link(obj_bed)
    objs.append(obj_bed)

    b_w = BmHelper(lib)
    v0 = b_w.bm.verts.new(g2b(-120.0, spec.Y_SOUTH_LAKE, 30.0))
    v1 = b_w.bm.verts.new(g2b(120.0, spec.Y_SOUTH_LAKE, 30.0))
    v2 = b_w.bm.verts.new(g2b(120.0, spec.Y_SOUTH_LAKE, 76.0))
    v3 = b_w.bm.verts.new(g2b(-120.0, spec.Y_SOUTH_LAKE, 76.0))
    f_w = b_w.bm.faces.new([v0, v3, v2, v1])
    f_w.material_index = lib.idx("mat_water_lake")
    f_w.normal_update()
    if f_w.normal.z < 0.0:
        f_w.normal_flip()
    mesh_w = create_mesh_from_helper("South_Lake_Water", b_w)
    obj_w = bpy.data.objects.new("South_Lake_Water", mesh_w)
    bpy.context.scene.collection.objects.link(obj_w)
    objs.append(obj_w)

    return objs


def build_walls_and_balustrades(lib: MaterialLibrary) -> bpy.types.Object:
    b = BmHelper(lib)
    for w in spec.WALL_SEGMENTS:
        x0, x1, z0, z1 = w["bounds"]
        y_base = w["y"]
        h = w["h"]
        style = w["style"]
        y0_b, y1_b = -z1, -z0
        if style == "city_wall":
            b.box_bounds(x0, x1, y0_b, y1_b, y_base, y_base + h - 0.75, "mat_ashlar_wall")
            # Crenellated merlons along top
            span_x = x1 - x0
            span_y = y1_b - y0_b
            if span_x >= span_y:
                n_m = max(2, int(span_x / 2.2))
                for k in range(n_m):
                    mx = x0 + (k + 0.5) * (span_x / n_m)
                    b.box((mx, (y0_b + y1_b) * 0.5, y_base + h - 0.35), (1.15, span_y, 0.72), "mat_ashlar_wall")
                    b.box((mx, (y0_b + y1_b) * 0.5, y_base + h + 0.04), (1.25, span_y + 0.10, 0.10), "mat_stone_carved")
            else:
                n_m = max(2, int(span_y / 2.2))
                for k in range(n_m):
                    my = y0_b + (k + 0.5) * (span_y / n_m)
                    b.box(((x0 + x1) * 0.5, my, y_base + h - 0.35), (span_x, 1.15, 0.72), "mat_ashlar_wall")
                    b.box(((x0 + x1) * 0.5, my, y_base + h + 0.04), (span_x + 0.10, 1.25, 0.10), "mat_stone_carved")
        elif style == "seawall_kerb":
            b.box_bounds(x0, x1, y0_b, y1_b, y_base, y_base + h, "mat_stone_carved")
        elif style == "terrace_rail":
            # Bottom plinth + top rail + spaced carved stone balusters & newel posts
            b.box_bounds(x0, x1, y0_b, y1_b, y_base, y_base + 0.22, "mat_stone_carved")
            b.box_bounds(x0, x1, y0_b, y1_b, y_base + h - 0.14, y_base + h, "mat_stone_carved")
            span_x, span_y = x1 - x0, y1_b - y0_b
            length = max(span_x, span_y)
            n_posts = max(2, int(length / 2.6))
            for k in range(n_posts + 1):
                t = k / float(n_posts)
                px = x0 + 0.25 + (span_x - 0.50) * t if span_x >= span_y else (x0 + x1) * 0.5
                py = (y0_b + y1_b) * 0.5 if span_x >= span_y else y0_b + 0.25 + (span_y - 0.50) * t
                b.box((px, py, y_base + h * 0.52), (0.36, 0.36, h * 0.96), "mat_stone_carved")
        elif style == "stair_balustrade":
            # Stepped bluestone balustrade following Grand Stair slope
            sx0, sx1, sz_n, sz_s = spec.GRAND_STAIR_BOUNDS
            n_st = spec.GRAND_STAIR_STEPS
            step_d = (sz_s - sz_n) / n_st
            step_h = spec.Y_NORTH_TERRACE / n_st
            cx = (x0 + x1) * 0.5
            for k in range(n_st):
                st_zn = sz_s - (k + 1) * step_d
                st_zs = sz_s - k * step_d
                top_y = (k + 1) * step_h + 0.85
                b.box_bounds(x0, x1, -st_zs, -st_zn, 0.0, top_y, "mat_stone_carved")
            # Bottom & top square stone newel pillars
            b.box((cx, -sz_s + 0.25, 0.55), (0.86, 0.86, 1.15), "mat_stone_carved")
            b.box((cx, -sz_n - 0.25, spec.Y_NORTH_TERRACE + 0.48), (0.86, 0.86, 1.05), "mat_stone_carved")
        elif style in ("courtyard_wall", "alley_wall"):
            mat_w = "mat_plaster_weathered" if style == "alley_wall" else "mat_plaster_ivory"
            mat_c = "mat_roof_patched" if style == "alley_wall" else "mat_roof_charcoal"
            b.box_bounds(x0, x1, y0_b, y1_b, y_base, y_base + 0.35, "mat_ashlar_wall")
            b.box_bounds(x0, x1, y0_b, y1_b, y_base + 0.35, y_base + h - 0.20, mat_w)
            b.box_bounds(x0 - 0.08, x1 + 0.08, y0_b - 0.08, y1_b + 0.08, y_base + h - 0.20, y_base + h, mat_c)
        elif style == "timber_fence":
            b.box_bounds(x0, x1, y0_b, y1_b, y_base + 0.38, y_base + 0.48, "mat_pine_timber")
            b.box_bounds(x0, x1, y0_b, y1_b, y_base + 0.82, y_base + 0.92, "mat_pine_timber")
            span_x, span_y = x1 - x0, y1_b - y0_b
            n_p = max(2, int(max(span_x, span_y) / 1.8))
            for k in range(n_p + 1):
                t = k / float(n_p)
                px = x0 + span_x * t if span_x >= span_y else (x0 + x1) * 0.5
                py = (y0_b + y1_b) * 0.5 if span_x >= span_y else y0_b + span_y * t
                b.cyl((px, py, y_base), 0.08, 0.07, h, "mat_walnut_timber", segs=6)

    mesh = create_mesh_from_helper("Walls_And_Balustrades", b)
    obj = bpy.data.objects.new("Walls_And_Balustrades", mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_props_and_sampans(lib: MaterialLibrary) -> List[bpy.types.Object]:
    objs: List[bpy.types.Object] = []

    b_p = BmHelper(lib)
    for p in spec.PROP_PLACEMENTS:
        pos = g2b(p["wx"], p["wy"], p["wz"])
        kind = p["kind"]
        if kind == "market_stall":
            rot = Matrix.Rotation(math.radians(p["rot_deg"]), 3, "Z")
            mat_aw = "mat_banner_indigo" if p.get("color_variant") == "indigo" else "mat_banner_ochre"
            # Local stall frame (+X width 2.6, +Y depth 1.6)
            for lx in (-1.15, 1.15):
                for ly in (-0.65, 0.65):
                    pt = pos + (rot @ Vector((lx, ly, 0.0)))
                    b_p.cyl(tuple(pt), 0.06, 0.055, 2.25 if ly < 0 else 2.55, "mat_pine_timber", segs=6)
            c_tbl = pos + (rot @ Vector((0.0, 0.0, 0.45)))
            b_p.box(tuple(c_tbl), (2.4, 1.35, 0.78), "mat_pine_timber", rot_z_deg=p["rot_deg"])
            # Colorful goods on table
            for gx, mat_g in ((-0.65, "mat_banner_indigo"), (0.0, "mat_banner_gold"), (0.65, "mat_ceramic_jar")):
                cg = pos + (rot @ Vector((gx, 0.0, 1.02)))
                b_p.box(tuple(cg), (0.48, 0.52, 0.34), mat_g, rot_z_deg=p["rot_deg"])
            # Sloped awning canopy
            c_aw = pos + (rot @ Vector((0.0, 0.0, 2.40)))
            b_p.box(tuple(c_aw), (2.65, 1.75, 0.08), mat_aw, rot_z_deg=p["rot_deg"])
        elif kind in ("sword_stele", "relay_stele"):
            # Blank carved Song-Ming stone stele (zero messy text!)
            b_p.box((pos.x, pos.y, pos.z + 0.22), (1.55, 1.15, 0.44), "mat_ashlar_wall")
            b_p.box((pos.x, pos.y, pos.z + 1.75), (1.05, 0.42, 2.65), "mat_stone_carved")
            b_p.box((pos.x, pos.y, pos.z + 3.22), (1.25, 0.56, 0.34), "mat_stone_carved")
            if kind == "sword_stele":
                # Subtle carved vertical sword silhouette relief on front & back
                b_p.box((pos.x, pos.y - 0.22, pos.z + 1.85), (0.14, 0.05, 1.55), "mat_ashlar_wall")
                b_p.box((pos.x, pos.y - 0.22, pos.z + 1.42), (0.48, 0.05, 0.12), "mat_ashlar_wall")
        elif kind == "earth_rockery":
            b_p.box((pos.x, pos.y, pos.z + 0.16), (2.2, 1.6, 0.32), "mat_stone_carved")
            b_p.sphere_blob((pos.x - 0.35, pos.y + 0.1, pos.z + 0.95), (0.65, 0.55, 0.85), "mat_ashlar_wall", subdivs=2)
            b_p.sphere_blob((pos.x + 0.45, pos.y - 0.15, pos.z + 0.72), (0.50, 0.45, 0.55), "mat_stone_carved", subdivs=2)
        elif kind == "stone_lantern":
            b_p.box((pos.x, pos.y, pos.z + 0.14), (0.66, 0.66, 0.28), "mat_stone_carved")
            b_p.cyl((pos.x, pos.y, pos.z + 0.28), 0.16, 0.14, 1.15, "mat_stone_carved", segs=6)
            b_p.box((pos.x, pos.y, pos.z + 1.62), (0.42, 0.42, 0.38), "mat_lantern_glow")
            b_p.box((pos.x, pos.y, pos.z + 1.94), (0.72, 0.72, 0.24), "mat_stone_carved", taper_top=(0.35, 0.35))
        elif kind == "herb_bed":
            b_p.box((pos.x, pos.y, pos.z + 0.18), (2.5, 1.7, 0.36), "mat_pine_timber")
            b_p.box((pos.x, pos.y, pos.z + 0.42), (2.2, 1.4, 0.22), "mat_foliage_willow")
            for hx in (-0.6, 0.0, 0.6):
                b_p.sphere_blob((pos.x + hx, pos.y, pos.z + 0.66), (0.38, 0.34, 0.28), "mat_foliage_peach", subdivs=1)
        elif kind == "crate_cluster":
            b_p.box((pos.x - 0.35, pos.y - 0.25, pos.z + 0.40), (0.78, 0.78, 0.80), "mat_pine_timber")
            b_p.box((pos.x + 0.42, pos.y + 0.20, pos.z + 0.34), (0.68, 0.68, 0.68), "mat_pine_timber")
            b_p.cyl((pos.x + 0.32, pos.y - 0.45, pos.z), 0.26, 0.24, 0.72, "mat_ceramic_jar", segs=10)
            b_p.box((pos.x - 0.25, pos.y + 0.38, pos.z + 0.56), (0.64, 0.64, 0.58), "mat_pine_timber")

    mesh_p = create_mesh_from_helper("Town_Props", b_p)
    obj_p = bpy.data.objects.new("Town_Props", mesh_p)
    bpy.context.scene.collection.objects.link(obj_p)
    objs.append(obj_p)

    # Moored Wooden Sampans
    b_s = BmHelper(lib)
    for sp in spec.SAMPAN_PLACEMENTS:
        pos = g2b(sp["wx"], sp["wy"], sp["wz"])
        b_s.sampan(tuple(pos), rot_z_deg=sp["rot_deg"])
    mesh_s = create_mesh_from_helper("Moored_Sampans", b_s)
    obj_s = bpy.data.objects.new("Moored_Sampans", mesh_s)
    bpy.context.scene.collection.objects.link(obj_s)
    objs.append(obj_s)

    return objs


def build_trees(lib: MaterialLibrary) -> bpy.types.Object:
    b = BmHelper(lib)
    for t in spec.TREE_PLACEMENTS:
        pos = g2b(t["wx"], t["wy"], t["wz"])
        sc = float(t["scale"])
        kind = t["kind"]
        # Tapered dark trunk
        b.cyl((pos.x, pos.y, pos.z), 0.26 * sc, 0.14 * sc, 2.55 * sc, "mat_walnut_timber", segs=7)
        if kind == "willow":
            # Layered weeping willow canopy + tapered cascading frond clusters nested cleanly inside crown
            for ox, oy, oz, r in ((0.0, 0.0, 3.85, 1.82), (-0.85, 0.35, 3.45, 1.45), (0.85, -0.25, 3.55, 1.45), (0.0, -0.75, 3.35, 1.32)):
                b.sphere_blob((pos.x + ox * sc, pos.y + oy * sc, pos.z + oz * sc), (r * sc, r * sc, r * 0.78 * sc), "mat_foliage_willow", subdivs=2)
            for k in range(12):
                a = 2.0 * math.pi * k / 12.0
                r_ring = (1.35 + (k % 2) * 0.25) * sc
                fx, fy = pos.x + math.cos(a) * r_ring, pos.y + math.sin(a) * r_ring
                b.sphere_blob((fx, fy, pos.z + 2.55 * sc), (0.42 * sc, 0.42 * sc, 0.95 * sc), "mat_foliage_willow", subdivs=1)
        elif kind == "peach":
            for ox, oy, oz, r in ((0.0, 0.0, 3.4, 1.55), (-0.9, -0.3, 3.0, 1.25), (0.9, 0.4, 3.1, 1.25), (0.1, 0.75, 3.6, 1.15)):
                b.sphere_blob((pos.x + ox * sc, pos.y + oy * sc, pos.z + oz * sc), (r * sc, r * sc, r * 0.72 * sc), "mat_foliage_peach", subdivs=2)
        elif kind == "pine":
            # Layered horizontal pine bough pads
            b.cyl((pos.x, pos.y, pos.z + 2.4 * sc), 0.14 * sc, 0.08 * sc, 2.3 * sc, "mat_walnut_timber", segs=6)
            for ox, oy, oz, rx, rz in (
                (0.0, 0.0, 4.7, 1.95, 0.58),
                (-0.9, -0.4, 3.8, 1.55, 0.50),
                (0.95, 0.35, 3.4, 1.45, 0.48),
                (0.0, 0.0, 5.4, 1.25, 0.48),
            ):
                b.sphere_blob((pos.x + ox * sc, pos.y + oy * sc, pos.z + oz * sc), (rx * sc, rx * 0.92 * sc, rz * sc), "mat_foliage_pine", subdivs=2)
        else:  # maple
            for ox, oy, oz, r in ((0.0, 0.0, 3.6, 1.70), (-0.95, 0.3, 3.1, 1.30), (0.95, -0.3, 3.2, 1.30)):
                b.sphere_blob((pos.x + ox * sc, pos.y + oy * sc, pos.z + oz * sc), (r * sc, r * sc, r * 0.78 * sc), "mat_foliage_maple", subdivs=2)

    mesh = create_mesh_from_helper("SongMing_Trees", b)
    obj = bpy.data.objects.new("SongMing_Trees", mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_hero_mannequins(lib: MaterialLibrary) -> List[bpy.types.Object]:
    """Build 1.80m Hero Scale Mannequins (cyan robe + dark cloak + faceless head)."""
    b = BmHelper(lib)
    # Boots & legs (Z = 0.0 .. 0.78)
    b.cyl((-0.14, 0.0, 0.0), 0.09, 0.08, 0.78, "mat_hero_cloak", segs=8)
    b.cyl((0.14, 0.0, 0.0), 0.09, 0.08, 0.78, "mat_hero_cloak", segs=8)
    # Flowing martial robe skirt & torso (Z = 0.30 .. 1.42)
    b.cyl((0.0, 0.0, 0.28), 0.30, 0.22, 0.56, "mat_hero_cyan", segs=10)
    b.box((0.0, 0.0, 1.12), (0.48, 0.26, 0.62), "mat_hero_cyan", taper_top=(1.12, 1.0))
    # Dark indigo martial cloak & shoulders
    b.box((0.0, 0.08, 1.02), (0.52, 0.14, 0.84), "mat_hero_cloak")
    # Arms
    b.cyl((-0.31, 0.0, 0.82), 0.075, 0.07, 0.56, "mat_hero_cyan", segs=8)
    b.cyl((0.31, 0.0, 0.82), 0.075, 0.07, 0.56, "mat_hero_cyan", segs=8)
    # Faceless head + topknot hair (total height = 1.80m)
    b.sphere_blob((0.0, 0.0, 1.56), (0.14, 0.15, 0.17), "mat_hero_skin", subdivs=2)
    b.sphere_blob((0.0, 0.04, 1.62), (0.145, 0.145, 0.14), "mat_hero_hair", subdivs=1)
    b.cyl((0.0, 0.03, 1.70), 0.06, 0.05, 0.10, "mat_hero_hair", segs=8)
    mesh = create_mesh_from_helper("Hero_Scale_Mannequin_1m8", b)

    objs: List[bpy.types.Object] = []
    for hm in spec.HERO_MANNEQUIN_POSES:
        obj = bpy.data.objects.new(hm["id"], mesh)
        obj.location = g2b(hm["wx"], hm["wy"], hm["wz"])
        obj.rotation_euler = (0.0, 0.0, math.radians(hm["yaw_deg"]))
        bpy.context.scene.collection.objects.link(obj)
        objs.append(obj)
    return objs


def build_anchor_overlay_collection(lib: MaterialLibrary) -> bpy.types.Collection:
    """Translucent colored ring markers shown ONLY in 02_topdown_orthographic_blueprint.png."""
    col = bpy.data.collections.new("Overlay_Anchors")
    bpy.context.scene.collection.children.link(col)

    b = BmHelper(lib)
    kind_to_mat = {
        "spawn": "mat_anchor_spawn",
        "portal": "mat_anchor_portal",
        "relay": "mat_anchor_relay",
        "harbor": "mat_anchor_relay",
        "npc": "mat_anchor_npc",
        "node": "mat_anchor_node",
    }

    for a in spec.GAMEPLAY_ANCHORS:
        z_offset = 10.4 if a["kind"] == "portal" else 0.25
        pos = g2b(a["wx"], a["wy"] + z_offset, a["wz"])
        mat_name = kind_to_mat.get(a["kind"], "mat_anchor_npc")
        r_outer = 2.6 if a["kind"] in ("spawn", "portal", "harbor") else 1.85
        r_inner = r_outer * 0.65
        segs = 24
        v_in, v_out = [], []
        for k in range(segs):
            ang = 2.0 * math.pi * k / segs
            ca, sa = math.cos(ang), math.sin(ang)
            v_in.append(b.bm.verts.new((pos.x + r_inner * ca, pos.y + r_inner * sa, pos.z)))
            v_out.append(b.bm.verts.new((pos.x + r_outer * ca, pos.y + r_outer * sa, pos.z)))
        faces = []
        for k in range(segs):
            nk = (k + 1) % segs
            faces.append(b.bm.faces.new([v_in[k], v_out[k], v_out[nk], v_in[nk]]))
        b._emit_faces(faces, lib.idx(mat_name))
        # Center beacon dot
        b.cyl((pos.x, pos.y, pos.z - 0.05), r_inner * 0.38, r_inner * 0.38, 0.15, mat_name, segs=12)

    mesh = create_mesh_from_helper("Overlay_Anchor_Rings", b)
    obj = bpy.data.objects.new("Overlay_Anchor_Rings", mesh)
    col.objects.link(obj)
    return col


# ==============================================================================
# LIGHTING & CAMERAS (EXACT WS3D TELEPHOTO + BIRD'S-EYE + ORTHOGRAPHIC)
# ==============================================================================
def setup_town_lighting_and_render(scene: bpy.types.Scene) -> Tuple[bpy.types.Object, bpy.types.Object]:
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 24
    scene.eevee.use_shadows = True
    scene.eevee.shadow_resolution_scale = 1.0
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.05

    # Daylight Jiangnan sky background
    world = bpy.data.worlds.new("GiaHung_DayWorld")
    scene.world = world
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 0.68
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.76, 0.84, 0.91, 1.0)
    ramp.color_ramp.elements[1].position = 0.55
    ramp.color_ramp.elements[1].color = (0.42, 0.64, 0.88, 1.0)
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Warm directional Sun Light casting crisp architectural shadows
    sun_d = bpy.data.lights.new("Town_Sun_Key", type="SUN")
    sun_d.color = (1.0, 0.92, 0.78)
    sun_d.energy = 3.9
    sun_d.angle = math.radians(1.4)
    sun_d.use_shadow = True
    sun_obj = bpy.data.objects.new("Town_Sun_Key", sun_d)
    scene.collection.objects.link(sun_obj)
    sun_dir = Vector((-0.52, -0.45, -0.72)).normalized()
    sun_obj.rotation_euler = sun_dir.to_track_quat("-Z", "Y").to_euler()

    # Cool sky opposite bounce light (shadow-free fill)
    fill_d = bpy.data.lights.new("Town_Sky_Fill", type="SUN")
    fill_d.color = (0.72, 0.85, 1.0)
    fill_d.energy = 0.62
    fill_d.use_shadow = False
    fill_obj = bpy.data.objects.new("Town_Sky_Fill", fill_d)
    scene.collection.objects.link(fill_obj)
    fill_dir = Vector((0.55, 0.45, -0.70)).normalized()
    fill_obj.rotation_euler = fill_dir.to_track_quat("-Z", "Y").to_euler()

    return sun_obj, fill_obj


def make_telephoto_camera_obj(name: str) -> bpy.types.Object:
    cam_d = bpy.data.cameras.new(name)
    cam_d.type = "PERSP"
    cam_d.lens_unit = "FOV"
    cam_d.sensor_fit = "VERTICAL"
    cam_d.angle = math.radians(spec.CAM_VFOV_DEG)
    cam_d.clip_start = 0.2
    cam_d.clip_end = 450.0
    cam_o = bpy.data.objects.new(name, cam_d)
    bpy.context.scene.collection.objects.link(cam_o)
    return cam_o


def aim_telephoto_camera(
    cam_o: bpy.types.Object,
    tx: float,
    ty: float,
    tz: float,
    yaw_deg: float = spec.CAM_YAW_DEG,
    elev_deg: float = spec.CAM_ELEV_DEG,
    dist_m: float = spec.CAM_DIST_M,
    vfov_deg: float = spec.CAM_VFOV_DEG,
) -> None:
    elev = math.radians(elev_deg)
    yaw = math.radians(yaw_deg)
    horiz = dist_m * math.cos(elev)
    cam_three = (
        tx + math.sin(yaw) * horiz,
        ty + spec.CAM_FOCUS_Y + dist_m * math.sin(elev),
        tz + math.cos(yaw) * horiz,
    )
    look_three = (tx, ty + spec.CAM_LOOK_Y, tz)
    cam_b = g2b(*cam_three)
    look_b = g2b(*look_three)
    cam_o.data.type = "PERSP"
    cam_o.data.lens_unit = "FOV"
    cam_o.data.sensor_fit = "VERTICAL"
    cam_o.data.angle = math.radians(vfov_deg)
    cam_o.location = cam_b
    direction = (look_b - cam_b).normalized()
    cam_o.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def render_to_file(scene: bpy.types.Scene, cam_o: bpy.types.Object, out_path: Path, res_x: int, res_y: int, fmt: str = "PNG") -> None:
    scene.camera = cam_o
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = fmt
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)


# ==============================================================================
# ISOLATED STUDIO RENDER FOR ALL 8 HERO BUILDINGS (06_hero_8_buildings_3d_turnaround.png)
# ==============================================================================
def render_hero_8_turnaround(
    lib: MaterialLibrary,
    hero_meshes: Dict[str, bpy.types.Mesh],
    out_path: Path,
) -> None:
    studio_scene = bpy.data.scenes.new("Hero_8_Studio")
    bpy.context.window.scene = studio_scene
    studio_scene.render.engine = "BLENDER_EEVEE"
    studio_scene.eevee.taa_render_samples = 24
    studio_scene.eevee.use_shadows = True
    studio_scene.view_settings.view_transform = "AgX"
    studio_scene.view_settings.look = "None"
    studio_scene.view_settings.exposure = 0.08

    # Neutral light-slate studio sky backdrop
    w = bpy.data.worlds.new("Studio_World")
    studio_scene.world = w
    nt = w.node_tree
    bg = nt.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.64, 0.68, 0.73, 1.0)
    bg.inputs["Strength"].default_value = 0.95

    # Neutral light-slate cyclorama floor disc
    mat_stage, s_nt, s_bsdf, _ = _new_mat("mat_studio_floor")
    s_bsdf.inputs["Base Color"].default_value = (0.58, 0.62, 0.67, 1.0)
    s_bsdf.inputs["Roughness"].default_value = 0.92
    b_floor = BmHelper(lib)
    b_floor.cyl((0.0, 0.0, -0.10), 22.0, 22.0, 0.10, "mat_courtyard_stone", segs=32)
    mesh_floor = bpy.data.meshes.new("Studio_Floor")
    b_floor.bm.to_mesh(mesh_floor)
    b_floor.bm.free()
    mesh_floor.materials.append(mat_stage)
    obj_floor = bpy.data.objects.new("Studio_Floor", mesh_floor)
    studio_scene.collection.objects.link(obj_floor)

    # 3-point studio lighting (warm key + cool fill + soft rim -> zero dark silhouettes)
    def add_sun(name: str, color: Tuple[float, float, float], energy: float, direction: Vector, shadow: bool) -> None:
        ld = bpy.data.lights.new(name, type="SUN")
        ld.color = color
        ld.energy = energy
        ld.use_shadow = shadow
        ld.angle = math.radians(3.0)
        lo = bpy.data.objects.new(name, ld)
        studio_scene.collection.objects.link(lo)
        lo.rotation_euler = direction.normalized().to_track_quat("-Z", "Y").to_euler()

    add_sun("Studio_Key", (1.0, 0.96, 0.88), 3.0, Vector((-0.55, -0.50, -0.68)), True)
    add_sun("Studio_Fill", (0.80, 0.88, 1.0), 1.15, Vector((0.65, 0.35, -0.60)), False)
    add_sun("Studio_Rim", (1.0, 0.98, 0.92), 0.70, Vector((0.20, 0.85, -0.45)), False)

    cam_d = bpy.data.cameras.new("Studio_Cam")
    cam_d.type = "PERSP"
    cam_d.lens_unit = "FOV"
    cam_d.sensor_fit = "VERTICAL"
    vfov_deg = spec.CAM_VFOV_DEG
    cam_d.angle = math.radians(vfov_deg)
    cam_d.clip_start = 0.2
    cam_d.clip_end = 200.0
    cam_o = bpy.data.objects.new("Studio_Cam", cam_d)
    studio_scene.collection.objects.link(cam_o)
    studio_scene.camera = cam_o

    ordered_slots = (
        "gh_city_gatehouse",
        "gh_merchant_guild_hall",
        "gh_breakthrough_pavilion",
        "gh_lakeside_teahouse",
        "gh_relay_horse_stable",
        "gh_ferry_dock_pavilion",
        "gh_artisan_workshop",
        "gh_beggar_alley_outpost",
    )

    cell_w, cell_h = 400, 450
    aspect = cell_w / float(cell_h)
    tan_v = math.tan(math.radians(vfov_deg * 0.5))
    tan_h = tan_v * aspect
    elev = math.radians(spec.CAM_ELEV_DEG)
    yaw = math.radians(24.0)  # Slight 3/4 front-south angle showing facade & stepped gables

    sheet = np.full((900, 1600, 4), [228, 232, 238, 255], dtype=np.uint8)
    with tempfile.TemporaryDirectory() as tmpdir:
        for idx, slot in enumerate(ordered_slots):
            mesh = hero_meshes[slot]
            obj = bpy.data.objects.new(f"Studio_{slot}", mesh)
            studio_scene.collection.objects.link(obj)
            # Hide stage floor for ferry dock (which carries its own water slab)
            obj_floor.hide_render = slot == "gh_ferry_dock_pavilion"

            # Exact corner-by-corner perspective distance framing with 20.6 deg front-south camera
            xs = [v[0] for v in obj.bound_box]
            ys = [v[1] for v in obj.bound_box]
            zs = [v[2] for v in obj.bound_box]
            cx = 0.5 * (min(xs) + max(xs))
            cy = 0.5 * (min(ys) + max(ys))
            cz = 0.5 * (min(zs) + max(zs))

            view_dir = Vector((-math.sin(yaw) * math.cos(elev), math.cos(yaw) * math.cos(elev), -math.sin(elev))).normalized()
            cam_right = Vector((math.cos(yaw), math.sin(yaw), 0.0)).normalized()
            cam_up = cam_right.cross(view_dir).normalized()

            margin = 0.87
            dist = 4.0
            for bx in (min(xs), max(xs)):
                for by in (min(ys), max(ys)):
                    for bz in (min(zs), max(zs)):
                        dvec = Vector((bx - cx, by - cy, bz - cz))
                        u_c = abs(dvec.dot(cam_right))
                        v_c = abs(dvec.dot(cam_up))
                        # Negative dot(view_dir) means closer to camera along -view_dir
                        fwd_closer = -dvec.dot(view_dir)
                        dist = max(dist, u_c / (margin * tan_h) + fwd_closer, v_c / (margin * tan_v) + fwd_closer)
            cam_o.location = Vector((cx, cy, cz)) - view_dir * dist
            cam_o.rotation_euler = view_dir.to_track_quat("-Z", "Y").to_euler()

            tga_path = Path(tmpdir) / f"{slot}.tga"
            render_to_file(studio_scene, cam_o, tga_path, cell_w, cell_h, fmt="TARGA_RAW")
            tile = read_tga_rgba(tga_path)

            row, col = idx // 4, idx % 4
            ox, oy = col * cell_w, row * cell_h
            sheet[oy : oy + cell_h, ox : ox + cell_w] = tile
            # Clean bottom label bar
            draw_rect(sheet, ox, oy + cell_h - 32, ox + cell_w, oy + cell_h, (30, 36, 44, 255))
            draw_text_5x7(sheet, ox + 12, oy + cell_h - 23, f"{idx + 1}. {slot}", (240, 224, 178, 255), scale=2)
            # Clean subtle border
            draw_rect(sheet, ox, oy, ox + cell_w, oy + 2, (92, 102, 114, 255))
            draw_rect(sheet, ox, oy, ox + 2, oy + cell_h, (92, 102, 114, 255))

            bpy.data.objects.remove(obj, do_unlink=True)

    write_png_rgba(out_path, sheet)
    bpy.data.scenes.remove(studio_scene)


# ==============================================================================
# MAIN BUILDER & VERIFICATION RUNNER
# ==============================================================================
def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    main_scene = bpy.context.scene
    main_scene.name = "GiaHung_Gate2_Town"

    lib = build_material_library()

    # 1. Build Terrain Tiers, Seawall, Pure-Bluestone Stairs & South Lake
    build_terrain_and_water(lib)
    build_walls_and_balustrades(lib)

    # 2. Build Reusable Meshes for All 8 Hero Buildings + Shophouses + Shaolin Pavilion
    meshes: Dict[str, bpy.types.Mesh] = {
        "gh_city_gatehouse": build_gh_city_gatehouse(lib),
        "gh_merchant_guild_hall": build_gh_merchant_guild_hall(lib),
        "gh_breakthrough_pavilion": build_gh_breakthrough_pavilion(lib),
        "gh_lakeside_teahouse": build_gh_lakeside_teahouse(lib),
        "gh_relay_horse_stable": build_gh_relay_horse_stable(lib),
        "gh_ferry_dock_pavilion": build_gh_ferry_dock_pavilion(lib, include_water_stage=False),
        "gh_artisan_workshop": build_gh_artisan_workshop(lib),
        "gh_beggar_alley_outpost": build_gh_beggar_alley_outpost(lib),
        "gh_shaolin_pavilion": build_gh_shaolin_pavilion(lib),
        "gh_shophouse_2f": build_gh_shophouse_2f(lib),
    }
    studio_ferry_mesh = build_gh_ferry_dock_pavilion(lib, include_water_stage=True)

    # Place all town buildings cleanly at spec coordinates
    for b in spec.BUILDING_PLACEMENTS:
        obj = bpy.data.objects.new(b["id"], meshes[b["slot"]])
        obj.location = g2b(b["wx"], b["wy"], b["wz"])
        obj.rotation_euler = (0.0, 0.0, math.radians(b["rot_deg"]))
        main_scene.collection.objects.link(obj)

    # 3. Build Props, Moored Sampans, Trees, Hero Mannequins & Top-Down Overlay Anchors
    build_props_and_sampans(lib)
    build_trees(lib)
    hero_objs = build_hero_mannequins(lib)
    overlay_col = build_anchor_overlay_collection(lib)

    # 4. Run Automated Overlap, Sightline & BFS Walkability Audit
    audit = spec.run_layout_audit()
    audit_path = OUTPUT_DIR / "gate2_layout_audit.json"
    audit_path.write_text(json.dumps(audit, indent=2), encoding="utf-8")
    print(f"[Gate 2 Audit] overlap_count={audit['overlap_count']} unreachable={audit['unreachable_anchors']} central_water={audit['central_water_count']} arch_bridge={audit['arch_bridge_count']}")
    assert audit["overlap_count"] == 0, f"Overlaps detected: {audit['overlaps']}"
    assert audit["unreachable_anchors"] == [], f"Unreachable anchors: {audit['unreachable_anchors']}"
    assert audit["central_water_count"] == 0, "Forbidden interior water detected!"
    assert audit["arch_bridge_count"] == 0, "Forbidden arch bridge detected!"
    assert audit["sightline_intruders"] == [], f"Sightline intruders: {audit['sightline_intruders']}"

    # 5. Configure Lighting & Camera
    setup_town_lighting_and_render(main_scene)
    cam_main = make_telephoto_camera_obj("Main_Render_Cam")

    # Hide anchor overlay rings for all non-blueprint renders
    overlay_col.hide_render = True
    overlay_col.hide_viewport = True

    # --- Render 1: 01_overview_birdseye_168x96.png (1600x900) ---
    for ho in hero_objs:
        ho.hide_render = False
    cam_main.data.type = "PERSP"
    cam_main.data.lens_unit = "FOV"
    cam_main.data.sensor_fit = "VERTICAL"
    cam_main.data.angle = math.radians(33.5)
    cam_main.location = g2b(0.0, 82.0, 128.0)
    dir_01 = (g2b(0.0, 0.0, -3.5) - cam_main.location).normalized()
    cam_main.rotation_euler = dir_01.to_track_quat("-Z", "Y").to_euler()
    render_to_file(main_scene, cam_main, OUTPUT_DIR / "01_overview_birdseye_168x96.png", 1600, 900)

    # --- Render 2: 02_topdown_orthographic_blueprint.png (1600x900) ---
    overlay_col.hide_render = False
    cam_main.data.type = "ORTHO"
    cam_main.data.sensor_fit = "HORIZONTAL"
    cam_main.data.ortho_scale = 178.0
    cam_main.location = g2b(0.0, 90.0, 0.0)
    cam_main.rotation_euler = (0.0, 0.0, 0.0)
    render_to_file(main_scene, cam_main, OUTPUT_DIR / "02_topdown_orthographic_blueprint.png", 1600, 900)
    overlay_col.hide_render = True

    # --- Render 3: 03_ingame_cam_central_plaza_breakthrough.png (1600x900) ---
    aim_telephoto_camera(cam_main, -3.0, 0.0, 4.0)
    render_to_file(main_scene, cam_main, OUTPUT_DIR / "03_ingame_cam_central_plaza_breakthrough.png", 1600, 900)

    # --- Render 4: 04_ingame_cam_south_harbor_teahouse.png (1600x900) ---
    aim_telephoto_camera(cam_main, 14.0, 0.0, 27.0)
    render_to_file(main_scene, cam_main, OUTPUT_DIR / "04_ingame_cam_south_harbor_teahouse.png", 1600, 900)

    # --- Render 5: 05_ingame_cam_west_and_east_wings.png (1600x900 2x2 stitch) ---
    wing_shots = (
        ("TL: WEST GATE & AVENUE", -70.0, 0.0, 9.0),
        ("TR: WEST RELAY & WORKSHOP", -50.5, 0.0, -7.5),
        ("BL: EAST SHAOLIN & BEGGAR ALLEY", 53.5, 0.0, -15.5),
        ("BR: EAST GATE & ARTISAN YARDS", 68.5, 0.0, 9.0),
    )
    sheet_05 = np.zeros((900, 1600, 4), dtype=np.uint8)
    with tempfile.TemporaryDirectory() as tmpdir:
        for idx, (label, tx, ty, tz) in enumerate(wing_shots):
            aim_telephoto_camera(cam_main, tx, ty, tz)
            tga_p = Path(tmpdir) / f"wing_{idx}.tga"
            render_to_file(main_scene, cam_main, tga_p, 800, 450, fmt="TARGA_RAW")
            tile = read_tga_rgba(tga_p)
            r, c = idx // 2, idx % 2
            ox, oy = c * 800, r * 450
            sheet_05[oy : oy + 450, ox : ox + 800] = tile
            draw_rect(sheet_05, ox + 10, oy + 10, ox + 14 + len(label) * 12, oy + 36, (20, 26, 34, 225))
            draw_text_5x7(sheet_05, ox + 16, oy + 16, label, (240, 226, 178, 255), scale=2)
            draw_rect(sheet_05, ox, oy, ox + 800, oy + 2, (34, 42, 52, 255))
            draw_rect(sheet_05, ox, oy, ox + 2, oy + 450, (34, 42, 52, 255))
    write_png_rgba(OUTPUT_DIR / "05_ingame_cam_west_and_east_wings.png", sheet_05)

    # Restore central hero camera before saving .blend
    aim_telephoto_camera(cam_main, -3.0, 0.0, 4.0)
    blend_path = OUTPUT_DIR / "gia_hung_gate2_layout.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
    blend_bak = blend_path.with_suffix(".blend1")
    if blend_bak.exists():
        blend_bak.unlink()

    # --- Render 6: 06_hero_8_buildings_3d_turnaround.png (1600x900 4x2 isolated studio) ---
    studio_meshes = dict(meshes)
    studio_meshes["gh_ferry_dock_pavilion"] = studio_ferry_mesh
    render_hero_8_turnaround(lib, studio_meshes, OUTPUT_DIR / "06_hero_8_buildings_3d_turnaround.png")

    print(f"[Gate 2 Complete] Saved blend, audit JSON, and 6 PNGs into {OUTPUT_DIR}")


if __name__ == "__main__":
    main()
