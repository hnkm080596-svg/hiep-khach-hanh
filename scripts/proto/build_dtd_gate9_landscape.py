#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Gate 9 Blender 5.2 Builder: 240x192 Two-Tier Flat Terrain + 1024x1024 NEAREST Splat Map.
  - >= 240x192 terrain grid (`Island_Terrain`, 0.50m quads), dead-flat Y=2.0m lower tier & Y=3.8m upper tier
  - Open-south N-S sea-level waterfall cleft at Y=0.0m, ZERO Island_PondWater
  - Island_SeaSkirt + Island_SeaFoamRing extending cleanly up the waterfall cleft
  - Explicit upward face winding (+Z Blender / +Y glTF) without recalc_face_normals()
  - 1024x1024 RGBA splat.png: R=grass, G=crisp tight paths, B=0 everywhere, A=rocky shore/cliff apron

Run via:
  "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --python-exit-code 1 --python scripts/proto/build_dtd_gate9_landscape.py
"""

from __future__ import annotations

import json
import math
import struct
import sys
import zlib
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import dtd_gate9_spec as spec

KIT_TEX_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "original_kits" / "core_song_ming" / "textures"
ZONE_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "original_zones" / "du_tien_dao"

TILE_M_MEADOW = 7.0  # 128px / 7.0m = 18.29 t/m


def g2b(wx: float, wy: float, wz: float) -> Vector:
    """Three.js RH (wx East, wy Up, wz South) -> Blender Z-up (x East, y North, z Up)."""
    return Vector((float(wx), float(-wz), float(wy)))


def load_packed_image(filename: str) -> bpy.types.Image:
    path = KIT_TEX_DIR / filename
    if not path.exists():
        raise FileNotFoundError(f"Missing texture for landscape: {path}")
    img = bpy.data.images.load(str(path), check_existing=True)
    img.colorspace_settings.name = "sRGB"
    img.pack()
    return img


def make_landscape_mat(
    name: str,
    tex_filename: str,
    roughness: float = 0.94,
    tint: tuple[float, float, float] | None = None,
    alpha: float = 1.0,
    double_sided: bool = False,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.06
    if alpha < 0.999:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = load_packed_image(tex_filename)
    tex.interpolation = "Closest"
    tex.extension = "REPEAT"

    if tint is not None:
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.inputs[7].default_value = (*tint, 1.0)
        nt.links.new(tex.outputs["Color"], mix.inputs[6])
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    else:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def finalize_upward_mesh(
    name: str,
    bm: bmesh.types.BMesh,
    materials: list[bpy.types.Material],
) -> bpy.types.Object:
    """Triangulate and enforce 100% upward (+Z Blender / +Y glTF) normals WITHOUT recalc_face_normals()."""
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.faces.ensure_lookup_table()
    flipped = 0
    for f in bm.faces:
        f.normal_update()
        if f.normal.z <= 0.0:
            f.normal_flip()
            f.normal_update()
            flipped += 1
        f.smooth = False
    if flipped > 0:
        print(f"  [{name}] Corrected {flipped} non-upward faces -> +Z")
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for m in materials:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _snap_grid_axes() -> tuple[list[float], list[float]]:
    nx, nz = 240, 192
    wx_coords = [spec.MIN_X + (spec.WORLD_W * ix) / nx for ix in range(nx + 1)]
    wz_coords = [spec.MIN_Z + (spec.WORLD_D * iz) / nz for iz in range(nz + 1)]
    # Snap grid lines cleanly onto ramp & plank crossing bounds
    wx_snap = {101: -9.65, 113: -3.35, 121: 0.45, 127: 3.55, 153: 16.45, 159: 19.55}
    wz_snap = {80: -8.25, 87: -4.25}
    for ix, val in wx_snap.items():
        wx_coords[ix] = val
    for iz, val in wz_snap.items():
        wz_coords[iz] = val
    return wx_coords, wz_coords


def _bisect_coast_crossing(x0: float, z0: float, d0: float, x1: float, z1: float, d1: float) -> tuple[float, float]:
    lo_x, lo_z, lo_d = (x0, z0, d0) if d0 >= 0.0 else (x1, z1, d1)
    hi_x, hi_z, hi_d = (x1, z1, d1) if d0 >= 0.0 else (x0, z0, d0)
    # 5 bisection steps yield < 0.015m exact shoreline/cleft curve intersection
    t_lo, t_hi = 0.0, 1.0
    for _ in range(5):
        tm = 0.5 * (t_lo + t_hi)
        mx = lo_x + (hi_x - lo_x) * tm
        mz = lo_z + (hi_z - lo_z) * tm
        if spec.coast_sdf(mx, mz) >= 0.0:
            t_lo = tm
        else:
            t_hi = tm
    tm = max(0.015, min(0.985, 0.5 * (t_lo + t_hi)))
    return (lo_x + (hi_x - lo_x) * tm, lo_z + (hi_z - lo_z) * tm)


def build_clipped_island_meshes(
    mat_turf: bpy.types.Material,
    mat_shoal: bpy.types.Material,
    mat_cliff: bpy.types.Material,
) -> tuple[bpy.types.Object, bpy.types.Object, bpy.types.Object]:
    """
    Exact marching-squares boundary clipping at coast_sdf == 0:
      - Island_Terrain: crisp flat plateau right up to the squared shoreline & stream bank rim
      - Island_Seabed: continuous submerged floor (-0.35..-1.45m) outside cliff base + outer ocean skirt
      - Island_CliffRim: 90-degree vertical wall connecting plateau rim straight into seabed,
        with contiguous arcLength UVs (arcLength / 5.5, wy / 5.5) and outward horizontal normals.
    """
    wx_coords, wz_coords = _snap_grid_axes()
    nx, nz = len(wx_coords) - 1, len(wz_coords) - 1

    corner_d: list[list[float]] = []
    for iz in range(nz + 1):
        wz = wz_coords[iz]
        row = []
        for ix in range(nx + 1):
            d = spec.coast_sdf(wx_coords[ix], wz)
            if abs(d) < 1e-4:
                d = 1e-4 if d >= 0.0 else -1e-4
            row.append(d)
        corner_d.append(row)

    bm_dry = bmesh.new()
    uv_dry = bm_dry.loops.layers.uv.new("UVMap")
    bm_wet = bmesh.new()
    uv_wet = bm_wet.loops.layers.uv.new("UVMap")

    dry_corner_v: list[list[bmesh.types.BMVert | None]] = [[None] * (nx + 1) for _ in range(nz + 1)]
    wet_corner_v: list[list[bmesh.types.BMVert | None]] = [[None] * (nx + 1) for _ in range(nz + 1)]

    for iz in range(nz + 1):
        wz = wz_coords[iz]
        for ix in range(nx + 1):
            wx = wx_coords[ix]
            if corner_d[iz][ix] >= 0.0:
                wy = spec.sample_plateau_top_height(wx, wz)
                dry_corner_v[iz][ix] = bm_dry.verts.new(g2b(wx, wy, wz))
            else:
                wy = spec.sample_seabed_height(wx, wz)
                wet_corner_v[iz][ix] = bm_wet.verts.new(g2b(wx, wy, wz))

    # Cache exact boundary crossing points keyed by canonical grid edge id
    cross_info: dict[tuple, tuple[float, float, float, float, bmesh.types.BMVert, bmesh.types.BMVert]] = {}

    def get_crossing(e_key: tuple, ix0: int, iz0: int, ix1: int, iz1: int):
        cached = cross_info.get(e_key)
        if cached is not None:
            return cached
        ex, ez = _bisect_coast_crossing(
            wx_coords[ix0], wz_coords[iz0], corner_d[iz0][ix0],
            wx_coords[ix1], wz_coords[iz1], corner_d[iz1][ix1],
        )
        wy_top = spec.sample_plateau_top_height(ex, ez)
        wy_bot = spec.sample_seabed_height(ex, ez)
        vd = bm_dry.verts.new(g2b(ex, wy_top, ez))
        vw = bm_wet.verts.new(g2b(ex, wy_bot, ez))
        rec = (ex, ez, wy_top, wy_bot, vd, vw)
        cross_info[e_key] = rec
        return rec

    def _emit_poly(bm: bmesh.types.BMesh, uv_layer, verts: list[bmesh.types.BMVert], tile_m: float) -> None:
        if len(verts) < 3:
            return
        # Deduplicate sequential identical verts just in case
        clean = [verts[0]]
        for v in verts[1:]:
            if v != clean[-1]:
                clean.append(v)
        if len(clean) >= 3 and clean[-1] == clean[0]:
            clean.pop()
        if len(clean) < 3:
            return
        try:
            f = bm.faces.new(clean)
        except ValueError:
            return
        f.material_index = 0
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (co.x / tile_m, -co.y / tile_m)

    wall_segments: list[tuple[tuple, tuple]] = []

    for iz in range(nz):
        for ix in range(nx):
            d00 = corner_d[iz][ix]
            d10 = corner_d[iz][ix + 1]
            d11 = corner_d[iz + 1][ix + 1]
            d01 = corner_d[iz + 1][ix]

            if d00 >= 0.0 and d10 >= 0.0 and d11 >= 0.0 and d01 >= 0.0:
                _emit_poly(
                    bm_dry, uv_dry,
                    [dry_corner_v[iz][ix], dry_corner_v[iz + 1][ix], dry_corner_v[iz + 1][ix + 1], dry_corner_v[iz][ix + 1]],
                    TILE_M_MEADOW,
                )
                continue
            if d00 < 0.0 and d10 < 0.0 and d11 < 0.0 and d01 < 0.0:
                _emit_poly(
                    bm_wet, uv_wet,
                    [wet_corner_v[iz][ix], wet_corner_v[iz + 1][ix], wet_corner_v[iz + 1][ix + 1], wet_corner_v[iz][ix + 1]],
                    10.0,
                )
                continue

            # Mixed boundary cell: walk CCW quad perimeter (c00 -> c01 -> c11 -> c10 -> c00)
            corners = [(ix, iz), (ix, iz + 1), (ix + 1, iz + 1), (ix + 1, iz)]
            edge_keys = [
                ("V", ix, iz),       # c00 -> c01
                ("H", iz + 1, ix),   # c01 -> c11
                ("V", ix + 1, iz),   # c11 -> c10
                ("H", iz, ix),       # c10 -> c00
            ]
            dry_poly: list[bmesh.types.BMVert] = []
            wet_poly: list[bmesh.types.BMVert] = []
            cell_cross: list[tuple] = []

            for e_idx in range(4):
                ax, az = corners[e_idx]
                bx, bz = corners[(e_idx + 1) % 4]
                da, db = corner_d[az][ax], corner_d[bz][bx]
                if da >= 0.0:
                    dry_poly.append(dry_corner_v[az][ax])
                else:
                    wet_poly.append(wet_corner_v[az][ax])
                if (da >= 0.0) != (db >= 0.0):
                    ek = edge_keys[e_idx]
                    _ex, _ez, _yt, _yb, vd, vw = get_crossing(ek, ax, az, bx, bz)
                    dry_poly.append(vd)
                    wet_poly.append(vw)
                    cell_cross.append(ek)

            _emit_poly(bm_dry, uv_dry, dry_poly, TILE_M_MEADOW)
            _emit_poly(bm_wet, uv_wet, wet_poly, 10.0)
            if len(cell_cross) == 2:
                wall_segments.append((cell_cross[0], cell_cross[1]))
            elif len(cell_cross) == 4:
                wall_segments.append((cell_cross[0], cell_cross[1]))
                wall_segments.append((cell_cross[2], cell_cross[3]))

    # Extend Island_Seabed outer ocean border skirt smoothly to [-170..170] x [-140..140]
    outer_pts = [
        g2b(-170.0, -1.45, -140.0),
        g2b(170.0, -1.45, -140.0),
        g2b(170.0, -1.45, 140.0),
        g2b(-170.0, -1.45, 140.0),
    ]
    ov = [bm_wet.verts.new(p) for p in outer_pts]
    border_strips = [
        ([wet_corner_v[0][c] for c in range(nx + 1)], ov[0], ov[1]),
        ([wet_corner_v[r][nx] for r in range(nz + 1)], ov[1], ov[2]),
        ([wet_corner_v[nz][c] for c in range(nx, -1, -1)], ov[2], ov[3]),
        ([wet_corner_v[r][0] for r in range(nz, -1, -1)], ov[3], ov[0]),
    ]
    for strip, oa, ob in border_strips:
        n_s = len(strip) - 1
        step = 24
        idxs = list(range(0, n_s, step))
        if idxs[-1] != n_s:
            idxs.append(n_s)
        outer_row = [bm_wet.verts.new(oa.co.lerp(ob.co, idx / float(n_s))) for idx in idxs]
        for k in range(len(idxs) - 1):
            a0, a1 = strip[idxs[k]], strip[idxs[k + 1]]
            b0, b1 = outer_row[k], outer_row[k + 1]
            if a0 is None or a1 is None:
                continue
            try:
                f = bm_wet.faces.new((a0, a1, b1, b0))
                f.material_index = 0
                for loop in f.loops:
                    co = loop.vert.co
                    loop[uv_wet].uv = (co.x / 10.0, -co.y / 10.0)
            except ValueError:
                pass

    # Build continuous 90-degree Island_CliffRim with chained arc-length UVs & outward horizontal normals
    bm_cliff = bmesh.new()
    uv_cliff = bm_cliff.loops.layers.uv.new("UVMap")
    adj: dict[tuple, list[tuple]] = {}
    for a, b in wall_segments:
        adj.setdefault(a, []).append(b)
        adj.setdefault(b, []).append(a)

    visited_edges: set[tuple[tuple, tuple]] = set()
    ordered_chains: list[list[tuple]] = []
    for a, b in wall_segments:
        ek_pair = (a, b) if a <= b else (b, a)
        if ek_pair in visited_edges:
            continue
        chain = [a, b]
        visited_edges.add(ek_pair)
        # Walk forward along adj
        cur = b
        while True:
            nxt = None
            for cand in adj.get(cur, ()):
                pk = (cur, cand) if cur <= cand else (cand, cur)
                if pk not in visited_edges:
                    nxt = cand
                    visited_edges.add(pk)
                    break
            if nxt is None:
                break
            chain.append(nxt)
            cur = nxt
        ordered_chains.append(chain)

    tile_cliff = 5.5
    eps = 0.12
    for chain in ordered_chains:
        # Shared top/bot verts per chain key so cliff mesh stays smoothly connected
        vert_pairs: dict[tuple, tuple[bmesh.types.BMVert, bmesh.types.BMVert, float, float, float, float]] = {}
        arc_s = 0.0
        for idx, ek in enumerate(chain):
            ex, ez, yt, yb, _, _ = cross_info[ek]
            yb_sink = yb - 0.18
            yt_safe = max(yt, yb_sink + 0.04)
            if idx > 0:
                px_p, pz_p, *_ = cross_info[chain[idx - 1]]
                arc_s += math.hypot(ex - px_p, ez - pz_p)
            if ek not in vert_pairs:
                vt = bm_cliff.verts.new(g2b(ex, yt_safe, ez))
                vb = bm_cliff.verts.new(g2b(ex, yb_sink, ez))
                vert_pairs[ek] = (vt, vb, yt_safe, yb_sink, ex, ez)

        arc_curr = 0.0
        for idx in range(len(chain) - 1):
            ek0, ek1 = chain[idx], chain[idx + 1]
            vt0, vb0, yt0, yb0, x0, z0 = vert_pairs[ek0]
            vt1, vb1, yt1, yb1, x1, z1 = vert_pairs[ek1]
            seg_len = math.hypot(x1 - x0, z1 - z0)
            if seg_len < 1e-4:
                continue
            arc_next = arc_curr + seg_len
            try:
                f = bm_cliff.faces.new((vb0, vb1, vt1, vt0))
            except ValueError:
                arc_curr = arc_next
                continue
            f.material_index = 0
            f.smooth = False
            f.normal_update()
            mx, mz = 0.5 * (x0 + x1), 0.5 * (z0 + z1)
            gx = spec.coast_sdf(mx + eps, mz) - spec.coast_sdf(mx - eps, mz)
            gz = spec.coast_sdf(mx, mz + eps) - spec.coast_sdf(mx, mz - eps)
            # coast_sdf increases inland -> seaward outward is (-gx, +gz in Blender Y = -wz)
            outward_b = Vector((-gx, gz, 0.0))
            if outward_b.length > 1e-6 and f.normal.dot(outward_b) < 0.0:
                f.normal_flip()
                f.normal_update()
            # Map UVs deterministically by vertex identity
            u0, u1 = arc_curr / tile_cliff, arc_next / tile_cliff
            for loop in f.loops:
                v = loop.vert
                if v == vb0:
                    loop[uv_cliff].uv = (u0, yb0 / tile_cliff)
                elif v == vb1:
                    loop[uv_cliff].uv = (u1, yb1 / tile_cliff)
                elif v == vt1:
                    loop[uv_cliff].uv = (u1, yt1 / tile_cliff)
                else:
                    loop[uv_cliff].uv = (u0, yt0 / tile_cliff)
            arc_curr = arc_next

    bmesh.ops.triangulate(bm_cliff, faces=bm_cliff.faces[:])
    bm_cliff.faces.ensure_lookup_table()
    for f in bm_cliff.faces:
        f.smooth = False
    cliff_mesh = bpy.data.meshes.new("Island_CliffRim")
    bm_cliff.to_mesh(cliff_mesh)
    bm_cliff.free()
    cliff_mesh.materials.append(mat_cliff)
    cliff_obj = bpy.data.objects.new("Island_CliffRim", cliff_mesh)
    bpy.context.scene.collection.objects.link(cliff_obj)

    terrain_obj = finalize_upward_mesh("Island_Terrain", bm_dry, [mat_turf])
    seabed_obj = finalize_upward_mesh("Island_Seabed", bm_wet, [mat_shoal])
    return terrain_obj, seabed_obj, cliff_obj


def build_sea_skirt_mesh(mat_sea: bpy.types.Material) -> bpy.types.Object:
    """Continuous ocean plane at Y_SEA=0.0m extending seamlessly up the waterfall cleft."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    x0, x1 = -170.0, 170.0
    z0, z1 = -140.0, 140.0
    nx, nz = 12, 10
    rows = []
    for iz in range(nz + 1):
        wz = z0 + (z1 - z0) * iz / nz
        row = []
        for ix in range(nx + 1):
            wx = x0 + (x1 - x0) * ix / nx
            row.append(bm.verts.new(g2b(wx, spec.Y_SEA, wz)))
        rows.append(row)

    for iz in range(nz):
        for ix in range(nx):
            f = bm.faces.new((rows[iz][ix], rows[iz + 1][ix], rows[iz + 1][ix + 1], rows[iz][ix + 1]))
            f.material_index = 0
            for loop in f.loops:
                co = loop.vert.co
                loop[uv].uv = (co.x / 18.0, -co.y / 18.0)

    return finalize_upward_mesh("Island_SeaSkirt", bm, [mat_sea])


def build_sea_foam_ring_mesh(mat_foam: bpy.types.Material) -> bpy.types.Object:
    """Surf foam ribbon tracing both outer coastline and N-S waterfall cleft shoreline."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    pts = spec.get_island_shoreline_loop(outer_steps=128, cleft_steps=44)
    n_seg = len(pts)
    in_verts = []
    out_verts = []
    eps = 0.14

    for i, (px, pz) in enumerate(pts):
        gx = spec.coast_sdf(px + eps, pz) - spec.coast_sdf(px - eps, pz)
        gz = spec.coast_sdf(px, pz + eps) - spec.coast_sdf(px, pz - eps)
        # coast_sdf increases inland -> seaward outward direction is (-gx, -gz)
        ox, oz = -gx, -gz
        olen = math.hypot(ox, oz)
        if olen < 1e-5:
            p_prev = pts[(i - 1) % n_seg]
            p_next = pts[(i + 1) % n_seg]
            tx, tz = p_next[0] - p_prev[0], p_next[1] - p_prev[1]
            ox, oz = tz, -tx
            olen = max(1e-5, math.hypot(ox, oz))
        ox /= olen
        oz /= olen

        in_cleft = abs(px - spec.CLEFT_X) < 4.5 and pz < 23.0
        if in_cleft:
            w_in = 0.03
            w_out = 0.56 + 0.10 * math.sin(pz * 0.9)
        else:
            w_in = 0.04
            w_out = 1.25 + 0.25 * math.sin(i * 0.45)

        p_in = g2b(px - ox * w_in, spec.Y_SEA + 0.045, pz - oz * w_in)
        p_out = g2b(px + ox * w_out, spec.Y_SEA + 0.030, pz + oz * w_out)
        in_verts.append(bm.verts.new(p_in))
        out_verts.append(bm.verts.new(p_out))

    for i in range(n_seg):
        jn = (i + 1) % n_seg
        f = bm.faces.new((in_verts[i], out_verts[i], out_verts[jn], in_verts[jn]))
        f.material_index = 0
        u0 = (i / float(n_seg)) * 42.0
        u1 = ((i + 1) / float(n_seg)) * 42.0
        for loop, uv_pt in zip(f.loops, [(u0, 0.0), (u0, 1.0), (u1, 1.0), (u1, 0.0)]):
            loop[uv].uv = uv_pt

    return finalize_upward_mesh("Island_SeaFoamRing", bm, [mat_foam])


# ==============================================================================
# 1024x1024 RGBA NEAREST SPLAT MAP (VECTORIZED NUMPY)
# ==============================================================================
def _value_noise_2d(gx: np.ndarray, gz: np.ndarray, seed: int) -> np.ndarray:
    ix = np.floor(gx).astype(np.int64)
    iz = np.floor(gz).astype(np.int64)
    fx = gx - ix
    fz = gz - iz
    ux = fx * fx * (3.0 - 2.0 * fx)
    uz = fz * fz * (3.0 - 2.0 * fz)

    def h(x: np.ndarray, z: np.ndarray) -> np.ndarray:
        n = (x * 374761393 + z * 668265263 + seed * 1442695041) & 0xFFFFFFFF
        n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
        n = n ^ (n >> 16)
        return (n & 0xFFFFFF).astype(np.float32) / float(0x1000000)

    return (h(ix, iz) * (1.0 - ux) + h(ix + 1, iz) * ux) * (1.0 - uz) + (
        h(ix, iz + 1) * (1.0 - ux) + h(ix + 1, iz + 1) * ux
    ) * uz


def _np_smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _vec_outer_coast_sdf(wx: np.ndarray, wz: np.ndarray) -> np.ndarray:
    cx, cz = 1.0, 0.5
    dx, dz = wx - cx, wz - cz
    ang = np.arctan2(dz, dx)
    r_mod = (
        1.0
        + 0.045 * np.cos(2.0 * ang - 0.30)
        + 0.032 * np.sin(3.0 * ang + 0.55)
        + 0.020 * np.cos(5.0 * ang - 0.85)
    )
    rx = 48.0 * r_mod
    rz = 35.8 * r_mod
    norm_r = np.hypot(dx / rx, dz / rz)
    avg_r = np.hypot(rx * np.cos(ang), rz * np.sin(ang))
    d_in = (1.0 - norm_r) * avg_r

    d_boat = np.hypot((wx + 37.0) / 8.5, (wz - 23.5) / 6.8)
    d_in -= 8.8 * np.exp(-d_boat * d_boat * 1.4)

    dock_cx, _dock_cy, dock_cz, dock_rot = spec.SW_BOAT_DOCK_SPEC
    rad = math.radians(dock_rot)
    ca, sa = math.cos(rad), math.sin(rad)
    ddx = wx - dock_cx
    ddz = wz - dock_cz
    dlx = ddx * ca + ddz * sa
    dlz = -ddx * sa + ddz * ca
    mask_dock = (dlx < 6.0) & (np.abs(dlz) < 7.0)
    if np.any(mask_dock):
        u_x = np.exp(-((np.maximum(0.0, dlx - 1.25)) / 1.75) ** 2) * _np_smoothstep(-7.5, -2.5, dlx)
        u_z = np.exp(-((dlz / 2.35) ** 2))
        d_in -= np.where(mask_dock, 6.4 * u_x * u_z, 0.0)

    d_fish = np.hypot((wx + 15.5) / 5.5, (wz - 29.8) / 4.8)
    d_in -= 4.2 * np.exp(-d_fish * d_fish * 1.5)

    d_mouth = np.hypot((wx - spec.CLEFT_X) / 5.2, (wz - 31.5) / 5.2)
    d_in -= 7.2 * np.exp(-d_mouth * d_mouth * 1.35)
    return d_in


def _vec_cleft_sdf(wx: np.ndarray, wz: np.ndarray) -> np.ndarray:
    base = 1.78
    pool_extra = 0.72 * np.exp(-(((wz + 17.5) / 3.0) ** 2))
    plank_calm = _np_smoothstep(2.2, 4.2, np.abs(wz - spec.PLANK_WZ))
    wobble = plank_calm * (0.14 * np.sin(wz * 0.42 + 0.4) + 0.08 * np.cos(wz * 0.85))
    mouth_flare = 2.6 * _np_smoothstep(21.5, 31.0, wz)
    hw = base + pool_extra + wobble + mouth_flare
    dz_north = np.maximum(0.0, spec.CLEFT_NORTH_Z - wz)
    return np.hypot(wx - spec.CLEFT_X, dz_north) - hw


def _vec_box_sdf(wx: np.ndarray, wz: np.ndarray, x0: float, x1: float, z0: float, z1: float) -> np.ndarray:
    cx, cz = 0.5 * (x0 + x1), 0.5 * (z0 + z1)
    hx, hz = 0.5 * (x1 - x0), 0.5 * (z1 - z0)
    dx = np.abs(wx - cx) - hx
    dz = np.abs(wz - cz) - hz
    return np.hypot(np.maximum(dx, 0.0), np.maximum(dz, 0.0)) + np.minimum(np.maximum(dx, dz), 0.0)


def generate_splat_png(out_path: Path, size: int = 1024) -> None:
    """
    Generate crisp 1024x1024 RGBA splat.png aligned to boundsM=[-60..60] x [-48..48]:
      - R = Olive meadow grass (dtd_meadow_grass.png)
      - G = Crisp tight-transition dirt paths connecting dock/relay/plank/stairs/cottage/15 spots
      - B = Strictly 0 everywhere (ZERO dappled Bayer speckles!)
      - A = Rocky shore / waterfall cleft / cliff apron (dtd_coastal_rock.png); dry floor = 4/255
    """
    xs = spec.MIN_X + (np.arange(size, dtype=np.float32) + 0.5) / size * spec.WORLD_W
    zs = spec.MIN_Z + (np.arange(size, dtype=np.float32) + 0.5) / size * spec.WORLD_D
    wx_grid, wz_grid = np.meshgrid(xs, zs)

    outer_coast = _vec_outer_coast_sdf(wx_grid, wz_grid)
    cleft_arr = _vec_cleft_sdf(wx_grid, wz_grid)
    coast_arr = np.minimum(outer_coast, cleft_arr)

    # Subdivided smooth footpaths
    def catmull_rom_subdiv(pts: tuple, subs: int = 8) -> list[tuple[float, float]]:
        if len(pts) < 3:
            return list(pts)
        ext = [pts[0]] + list(pts) + [pts[-1]]
        out: list[tuple[float, float]] = []
        for i in range(1, len(ext) - 2):
            p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
            for s in range(subs):
                t = s / float(subs)
                t2, t3 = t * t, t * t * t
                x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
                z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
                out.append((x, z))
        out.append(pts[-1])
        return out

    path_dist = np.full((size, size), 999.0, dtype=np.float32)
    for raw_poly in spec.MEADOW_FOOTPATHS:
        poly = catmull_rom_subdiv(raw_poly, subs=8)
        for i in range(len(poly) - 1):
            x1, z1 = poly[i]
            x2, z2 = poly[i + 1]
            dx, dz = x2 - x1, z2 - z1
            l2 = max(1e-8, dx * dx + dz * dz)
            t = np.clip(((wx_grid - x1) * dx + (wz_grid - z1) * dz) / l2, 0.0, 1.0)
            path_dist = np.minimum(path_dist, np.hypot(wx_grid - (x1 + t * dx), wz_grid - (z1 + t * dz)))

    fbm_hi = (
        0.62 * _value_noise_2d(wx_grid * 0.55, wz_grid * 0.55, 404)
        + 0.38 * _value_noise_2d(wx_grid * 1.40, wz_grid * 1.40, 505)
    )
    inland_mask = _np_smoothstep(0.05, 0.45, coast_arr)

    # Tight crisp path edge (core 0.72m -> crisp fade to 1.02m)
    jitter_p = path_dist + (fbm_hi - 0.5) * 0.24
    g_trails = (1.0 - _np_smoothstep(0.72, 1.04, jitter_p)) * 0.94

    # Compact earth pads at spawn, anvil, cottage porch yard, herb beds & open-air spots
    d_spawn = np.hypot(wx_grid - spec.SPAWN_WX, wz_grid - spec.SPAWN_WZ)
    g_spawn = (1.0 - _np_smoothstep(1.35, 1.85, d_spawn + (fbm_hi - 0.5) * 0.24)) * 0.88

    d_anvil = np.hypot(wx_grid - spec.ANVIL_FORGE_POS[0], wz_grid - spec.ANVIL_FORGE_POS[1])
    g_anvil = (1.0 - _np_smoothstep(1.25, 1.75, d_anvil + (fbm_hi - 0.5) * 0.22)) * 0.90

    d_porch = _vec_box_sdf(wx_grid, wz_grid, 3.2, 9.8, -13.6, -11.4)
    g_porch = (1.0 - _np_smoothstep(0.15, 0.55, d_porch + (fbm_hi - 0.5) * 0.18)) * 0.90

    g_spots = np.zeros_like(g_trails)
    for lm in spec.CANONICAL_LANDMARKS:
        if lm["id"] == "boatDock":
            continue
        dl = np.hypot(wx_grid - lm["wx"], wz_grid - lm["wz"])
        g_spots = np.maximum(g_spots, (1.0 - _np_smoothstep(0.85, 1.25, dl + (fbm_hi - 0.5) * 0.18)) * 0.84)

    d_herb = _vec_box_sdf(wx_grid, wz_grid, 17.3, 26.5, 0.8, 6.0)
    g_herb = (1.0 - _np_smoothstep(0.20, 0.65, d_herb + (fbm_hi - 0.5) * 0.20)) * 0.85

    # Natural earthen ramps climbing cleanly between retaining cliffs (zero stone stairs!)
    ramp_mask = np.zeros((size, size), dtype=bool)
    for _rid, rx, wz_s, wz_n, hw in spec.CANONICAL_RAMPS:
        ramp_mask |= (np.abs(wx_grid - rx) <= hw + 0.12) & (wz_grid >= wz_n - 0.35) & (wz_grid <= wz_s + 0.35)

    plank_approach_mask = (np.abs(wx_grid - spec.PLANK_WX) <= spec.PLANK_HALF_SPAN_M + 1.6) & (
        np.abs(wz_grid - spec.PLANK_WZ) <= spec.PLANK_HALF_WIDTH_M + 0.35
    )

    g_ramps = np.where(ramp_mask, 0.92, 0.0)
    g_chan = np.maximum.reduce([g_trails, g_spawn, g_anvil, g_porch, g_spots, g_herb, g_ramps]) * inland_mask

    # B = strictly 0 everywhere on open grass (zero Bayer speckles!)
    b_chan = np.zeros((size, size), dtype=np.float32)

    # A = crisp narrow 0.25..0.45m rocky rim lip on vertical coast/cleft, plus tier cliffs & north ridge
    coast_rock = 1.0 - _np_smoothstep(-0.02, 0.36, outer_coast + (fbm_hi - 0.5) * 0.14)
    cleft_rock = 1.0 - _np_smoothstep(-0.02, 0.36, cleft_arr + (fbm_hi - 0.5) * 0.12)
    north_cliff_rock = _np_smoothstep(-20.4, -22.6, wz_grid)
    upper_box = _vec_box_sdf(wx_grid, wz_grid, spec.UPPER_MIN_X, spec.UPPER_MAX_X, spec.UPPER_MIN_Z, spec.UPPER_MAX_Z)
    retaining_rock = np.where(ramp_mask, 0.0, 1.0 - _np_smoothstep(0.35, 1.35, np.abs(upper_box) + (fbm_hi - 0.5) * 0.22))
    plunge_rock = 1.0 - _np_smoothstep(2.4, 4.6, np.hypot(wx_grid - spec.CLEFT_X, wz_grid - spec.CLEFT_NORTH_Z))

    a_raw = np.maximum.reduce([coast_rock, cleft_rock, north_cliff_rock, retaining_rock, plunge_rock])
    a_chan = np.clip(np.maximum(4.0 / 255.0, a_raw), 4.0 / 255.0, 1.0)
    # Keep dirt path crisp on earthen ramps & plank approaches
    keep_path = ramp_mask | (plank_approach_mask & (cleft_arr > 0.20))
    g_chan *= np.where(keep_path, 1.0, 1.0 - np.clip(a_raw * 0.85, 0.0, 1.0))

    r_chan = np.clip(1.0 - g_chan, 0.06, 1.0)

    rgba = np.zeros((size, size, 4), dtype=np.float32)
    rgba[..., 0] = r_chan
    rgba[..., 1] = g_chan
    rgba[..., 2] = b_chan
    rgba[..., 3] = a_chan

    u8 = np.clip(np.rint(rgba * 255.0), 0, 255).astype(np.uint8)
    raw_rows = b"".join(b"\x00" + u8[y].tobytes() for y in range(size))

    def _png_chunk(tag: bytes, payload: bytes) -> bytes:
        crc = zlib.crc32(tag + payload) & 0xFFFFFFFF
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png_bytes = (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", ihdr)
        + _png_chunk(b"IDAT", zlib.compress(raw_rows, level=6))
        + _png_chunk(b"IEND", b"")
    )
    out_path.write_bytes(png_bytes)
    print(f"[Gate 9 Splat] Generated {out_path.name}: {size}x{size} RGBA, B_max={int(u8[...,2].max())}, {out_path.stat().st_size / 1024:.1f} KB")


def inspect_glb(glb_path: Path) -> dict:
    raw = glb_path.read_bytes()
    magic, _ver, _len = struct.unpack("<4sII", raw[:12])
    assert magic == b"glTF", f"Invalid GLB: {glb_path}"
    chunk_len, _ = struct.unpack("<II", raw[12:20])
    gltf = json.loads(raw[20 : 20 + chunk_len].decode("utf-8"))
    bin_data = raw[20 + chunk_len + 8 :]
    acc = gltf.get("accessors", [])
    bvs = gltf.get("bufferViews", [])
    tris = 0
    meshes_info = {}
    normal_stats = {}
    for m in gltf.get("meshes", []):
        mname = m.get("name", "?")
        mt = 0
        for pi, p in enumerate(m.get("primitives", [])):
            if "indices" in p:
                mt += acc[p["indices"]]["count"] // 3
            if "NORMAL" in p.get("attributes", {}):
                n_acc = acc[p["attributes"]["NORMAL"]]
                bv = bvs[n_acc["bufferView"]]
                off = bv.get("byteOffset", 0) + n_acc.get("byteOffset", 0)
                stride = bv.get("byteStride", 12)
                cnt = n_acc["count"]
                nys = [struct.unpack_from("<fff", bin_data, off + i * stride)[1] for i in range(cnt)]
                ny_min, ny_mean = min(nys), sum(nys) / len(nys)
                normal_stats[f"{mname}:prim{pi}"] = {"minY": round(ny_min, 4), "meanY": round(ny_mean, 4)}
                if mname == "Island_CliffRim":
                    max_abs_ny = max(abs(v) for v in nys)
                    assert max_abs_ny <= 0.20, f"Non-vertical Island_CliffRim normal: max_abs_ny={max_abs_ny}"
                else:
                    assert ny_min > 0.0, f"Non-upward normal in {mname}:prim{pi}! minY={ny_min}"
        meshes_info[mname] = mt
        tris += mt
    assert "Island_PondWater" not in meshes_info, "Forbidden Island_PondWater present!"
    assert "Island_Terrain" in meshes_info and "Island_Seabed" in meshes_info and "Island_CliffRim" in meshes_info
    assert "Island_SeaSkirt" in meshes_info and "Island_SeaFoamRing" in meshes_info
    return {"file": glb_path.name, "tris": tris, "kb": round(len(raw) / 1024.0, 1), "meshes": meshes_info, "normalsY": normal_stats}


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ZONE_DIR.mkdir(parents=True, exist_ok=True)

    mat_turf = make_landscape_mat("mat_turf", "dtd_meadow_grass.png", roughness=0.95)
    mat_shoal = make_landscape_mat("mat_shoal_bed", "dtd_coastal_rock.png", roughness=0.92, tint=(0.40, 0.72, 0.68))
    mat_cliff_rim = make_landscape_mat("mat_cliff_rim", "dtd_limestone_cliff.png", roughness=0.92)
    mat_sea = make_landscape_mat("mat_sea_water", "water_foam_cascade.png", roughness=0.14, tint=(0.14, 0.44, 0.44), alpha=0.84, double_sided=True)
    mat_foam = make_landscape_mat("mat_sea_foam", "water_foam_cascade.png", roughness=0.25, tint=(0.86, 0.96, 0.96), alpha=0.70, double_sided=True)

    terrain_obj, seabed_obj, cliff_obj = build_clipped_island_meshes(mat_turf, mat_shoal, mat_cliff_rim)
    objs = [
        terrain_obj,
        seabed_obj,
        cliff_obj,
        build_sea_skirt_mesh(mat_sea),
        build_sea_foam_ring_mesh(mat_foam),
    ]

    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

    glb_out = ZONE_DIR / "landscape.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(glb_out),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
    stats = inspect_glb(glb_out)
    print(f"[Gate 9 Landscape] Exported {glb_out.name}: {json.dumps(stats)}")
    assert glb_out.stat().st_size < 5 * 1024 * 1024, "Landscape GLB >= 5 MB!"

    generate_splat_png(ZONE_DIR / "splat.png", size=1024)


if __name__ == "__main__":
    main()
