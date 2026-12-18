#!/usr/bin/env python3
"""
Reusable Blender 5.2 bmesh/material/EEVEE helpers for Du Tien Dao V2 18C hero props.
Coordinates use Three.js convention (X east, Y up, Z south) converted via t3().
"""

from __future__ import annotations

import math
import pathlib
from typing import Iterable, List, Optional, Sequence, Tuple

import bmesh
import bpy
from mathutils import Matrix, Vector

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
DEFAULT_STAGE_ROOT = pathlib.Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\scratch\dtd_duong_thanh_v2"
)
DEFAULT_STAGE_TEX_DIR = DEFAULT_STAGE_ROOT / "textures"
DEFAULT_STAGE_MESH_DIR = DEFAULT_STAGE_ROOT / "meshes"
PUBLIC_KIT_DIR = REPO_ROOT / "public/assets/ws3d/original_kits/core_song_ming"


def t3(x: float, y_up: float, z_south: float) -> Vector:
    """Convert Three.js (X east, Y up, Z south) to Blender (X east, Y north, Z up)."""
    return Vector((float(x), -float(z_south), float(y_up)))


def uv_px(x0: float, y0: float, x1: float, y1: float, size: int = 512, pad_px: float = 0.75) -> Tuple[float, float, float, float]:
    """Convert top-left pixel rect [x0, y0, x1, y1] into Blender glTF UV rect [u0, v0, u1, v1]."""
    pad = pad_px / float(size)
    u0 = x0 / float(size) + pad
    u1 = x1 / float(size) - pad
    v0 = 1.0 - y1 / float(size) + pad
    v1 = 1.0 - y0 / float(size) - pad
    return (u0, v0, u1, v1)


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def create_v2_material(
    name: str,
    tex_path: pathlib.Path,
    *,
    alpha_clip: bool = False,
    double_sided: bool = False,
    roughness: float = 0.88,
    metallic: float = 0.0,
    specular: float = 0.14,
    emission_strength: float = 0.0,
) -> bpy.types.Material:
    """Create strict Closest-filtered pixel material packed into GLB."""
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = float(roughness)
    bsdf.inputs["Metallic"].default_value = min(0.18, max(0.0, float(metallic)))
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = float(specular)

    img = bpy.data.images.load(str(tex_path), check_existing=True)
    img.name = tex_path.stem
    if hasattr(img, "colorspace_settings"):
        img.colorspace_settings.name = "sRGB"
    if not img.packed_file:
        img.pack()

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = "Closest"
    tex.extension = "CLIP" if alpha_clip else "REPEAT"

    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha_clip:
        alpha_gate = nt.nodes.new("ShaderNodeMath")
        alpha_gate.operation = "GREATER_THAN"
        alpha_gate.inputs[1].default_value = 0.5
        nt.links.new(tex.outputs["Alpha"], alpha_gate.inputs[0])
        nt.links.new(alpha_gate.outputs[0], bsdf.inputs["Alpha"])

    if emission_strength > 0.0:
        if "Emission Color" in bsdf.inputs:
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = float(emission_strength)

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def _ensure_uv(bm: bmesh.types.BMesh):
    layer = bm.loops.layers.uv.get("UVMap")
    if layer is None:
        layer = bm.loops.layers.uv.new("UVMap")
    return layer


def _project_face_tile_world(
    face: bmesh.types.BMFace,
    uv_layer,
    uv_rect: Tuple[float, float, float, float],
    *,
    px_per_m: float = 46.0,
    tex_size: int = 512,
    stretch_fill: bool = False,
) -> None:
    u0, v0, u1, v1 = uv_rect
    du = max(1e-4, u1 - u0)
    dv = max(1e-4, v1 - v0)
    uc = 0.5 * (u0 + u1)
    vc = 0.5 * (v0 + v1)

    n = face.normal
    if n.length < 1e-6:
        n = Vector((0.0, 0.0, 1.0))
    ref = Vector((0.0, 1.0, 0.0)) if abs(n.z) > 0.85 else Vector((0.0, 0.0, 1.0))
    ax_u = ref.cross(n).normalized()
    ax_v = n.cross(ax_u).normalized()

    coords = [(v.co.dot(ax_u), v.co.dot(ax_v)) for v in face.verts]
    us = [c[0] for c in coords]
    vs = [c[1] for c in coords]
    min_u, max_u = min(us), max(us)
    min_v, max_v = min(vs), max(vs)
    span_u = max(1e-4, max_u - min_u)
    span_v = max(1e-4, max_v - min_v)
    mid_u = 0.5 * (min_u + max_u)
    mid_v = 0.5 * (min_v + max_v)

    uv_scale = px_per_m / float(tex_size)
    for loop, (pu, pv) in zip(face.loops, coords):
        if stretch_fill:
            tu = u0 + ((pu - min_u) / span_u) * du
            tv = v0 + ((pv - min_v) / span_v) * dv
        else:
            su = (pu - mid_u) * uv_scale
            sv = (pv - mid_v) * uv_scale
            tu = uc + max(-0.485 * du, min(0.485 * du, su))
            tv = vc + max(-0.485 * dv, min(0.485 * dv, sv))
        loop[uv_layer].uv = (tu, tv)


def _rot_matrix_t3(rot_x_deg: float = 0.0, rot_y_deg: float = 0.0, rot_z_deg: float = 0.0) -> Matrix:
    # Three.js Euler mapping -> Blender coordinates (X=X, Y_bl=-Z_t3, Z_bl=Y_t3)
    return (
        Matrix.Rotation(math.radians(rot_y_deg), 4, "Z")
        @ Matrix.Rotation(math.radians(-rot_z_deg), 4, "Y")
        @ Matrix.Rotation(math.radians(rot_x_deg), 4, "X")
    )


def add_box(
    bm: bmesh.types.BMesh,
    mat_idx: int,
    center_t3: Tuple[float, float, float],
    size_t3: Tuple[float, float, float],
    uv_rect: Tuple[float, float, float, float],
    *,
    uv_top: Optional[Tuple[float, float, float, float]] = None,
    uv_side: Optional[Tuple[float, float, float, float]] = None,
    rot_x_deg: float = 0.0,
    rot_y_deg: float = 0.0,
    rot_z_deg: float = 0.0,
    taper_x: float = 1.0,
    taper_z: float = 1.0,
    px_per_m: float = 46.0,
    tex_size: int = 512,
    stretch_top: bool = False,
    stretch_sides: bool = False,
) -> List[bmesh.types.BMFace]:
    uv_layer = _ensure_uv(bm)
    sx, sy_up, sz = size_t3
    hx, hz, hy = sx * 0.5, sz * 0.5, sy_up * 0.5
    local_verts = [
        (-hx, -hz, -hy),
        (hx, -hz, -hy),
        (hx, hz, -hy),
        (-hx, hz, -hy),
        (-hx * taper_x, -hz * taper_z, hy),
        (hx * taper_x, -hz * taper_z, hy),
        (hx * taper_x, hz * taper_z, hy),
        (-hx * taper_x, hz * taper_z, hy),
    ]
    rot = _rot_matrix_t3(rot_x_deg, rot_y_deg, rot_z_deg)
    off = t3(*center_t3)
    verts = [bm.verts.new(off + (rot @ Vector(lv))) for lv in local_verts]
    face_idxs = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    faces: List[bmesh.types.BMFace] = []
    for idxs in face_idxs:
        f = bm.faces.new([verts[i] for i in idxs])
        f.material_index = mat_idx
        faces.append(f)
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for fi, f in enumerate(faces):
        rect = uv_top if (fi in (0, 1) and uv_top is not None) else (uv_side if (fi >= 2 and uv_side is not None) else uv_rect)
        do_stretch = (stretch_top and fi == 1) or (stretch_sides and fi >= 2)
        _project_face_tile_world(f, uv_layer, rect, px_per_m=px_per_m, tex_size=tex_size, stretch_fill=do_stretch)
    return faces


def add_cylinder(
    bm: bmesh.types.BMesh,
    mat_idx: int,
    base_t3: Tuple[float, float, float],
    height: float,
    r_bot: float,
    r_top: float,
    segments: int,
    uv_side: Tuple[float, float, float, float],
    *,
    uv_cap: Optional[Tuple[float, float, float, float]] = None,
    rot_x_deg: float = 0.0,
    rot_y_deg: float = 0.0,
    rot_z_deg: float = 0.0,
    spin_deg: float = 0.0,
    px_per_m: float = 46.0,
    tex_size: int = 512,
    stretch_cap: bool = False,
    stretch_v: bool = False,
    v_center: bool = False,
    radial_cap: bool = False,
    per_face_side_uv: bool = False,
    cap_bottom: bool = True,
    cap_top: bool = True,
) -> List[bmesh.types.BMFace]:
    uv_layer = _ensure_uv(bm)
    if uv_cap is None:
        uv_cap = uv_side
    rot = _rot_matrix_t3(rot_x_deg, rot_y_deg, rot_z_deg)
    off = t3(*base_t3)
    spin = math.radians(spin_deg)
    bot_v: List[bmesh.types.BMVert] = []
    top_v: List[bmesh.types.BMVert] = []
    for i in range(segments):
        ang = spin + 2.0 * math.pi * i / segments
        ca, sa = math.cos(ang), math.sin(ang)
        bot_v.append(bm.verts.new(off + (rot @ Vector((r_bot * ca, r_bot * sa, 0.0)))))
        top_v.append(bm.verts.new(off + (rot @ Vector((r_top * ca, r_top * sa, height)))))

    side_faces: List[bmesh.types.BMFace] = []
    for i in range(segments):
        ni = (i + 1) % segments
        f = bm.faces.new([bot_v[i], bot_v[ni], top_v[ni], top_v[i]])
        f.material_index = mat_idx
        f.smooth = (not per_face_side_uv) and (segments >= 6)
        side_faces.append(f)

    caps: List[bmesh.types.BMFace] = []
    if cap_bottom:
        f_bot = bm.faces.new(list(reversed(bot_v)))
        f_bot.material_index = mat_idx
        caps.append(f_bot)
    if cap_top:
        f_top = bm.faces.new(top_v)
        f_top.material_index = mat_idx
        caps.append(f_top)

    all_faces = side_faces + caps
    bmesh.ops.recalc_face_normals(bm, faces=all_faces)

    if per_face_side_uv:
        for f in side_faces:
            _project_face_tile_world(f, uv_layer, uv_side, px_per_m=px_per_m, tex_size=tex_size)
    else:
        u0, v0, u1, v1 = uv_side
        du = max(1e-4, u1 - u0)
        dv = max(1e-4, v1 - v0)
        circ = 2.0 * math.pi * 0.5 * (r_bot + r_top)
        u_need = circ * px_per_m / float(tex_size)
        v_need = min(dv, max(0.015, height * px_per_m / float(tex_size)))
        if stretch_v:
            tv0, tv1 = v0, v1
        elif v_center:
            vc = 0.5 * (v0 + v1)
            tv0 = vc - 0.5 * v_need
            tv1 = vc + 0.5 * v_need
        else:
            tv0 = v0
            tv1 = v0 + v_need
        u_span = min(du, max(0.015, u_need))
        for i, f in enumerate(side_faces):
            t0 = i / segments
            t1 = (i + 1) / segments
            if u_need > du * 1.05:
                # Ping-pong smoothly across tile width so large cylinders maintain exact px_per_m
                su0 = u0 + abs(((t0 * u_need / du) % 2.0) - 1.0) * du
                su1 = u0 + abs(((t1 * u_need / du) % 2.0) - 1.0) * du
            else:
                su0 = u0 + t0 * u_span
                su1 = u0 + t1 * u_span
            for loop, uv in zip(f.loops, [(su0, tv0), (su1, tv0), (su1, tv1), (su0, tv1)]):
                loop[uv_layer].uv = uv

    for fi, f in enumerate(caps):
        if radial_cap and (not cap_bottom or fi == 1):
            cu0, cv0, cu1, cv1 = uv_cap
            cuc = 0.5 * (cu0 + cu1)
            cvc = 0.5 * (cv0 + cv1)
            crx = 0.44 * (cu1 - cu0)
            cry = 0.44 * (cv1 - cv0)
            rr = max(1e-4, r_top)
            for loop in f.loops:
                local_p = rot.inverted() @ (loop.vert.co - off)
                loop[uv_layer].uv = (cuc + (local_p.x / rr) * crx, cvc + (local_p.y / rr) * cry)
        else:
            _project_face_tile_world(
                f, uv_layer, uv_cap, px_per_m=px_per_m, tex_size=tex_size,
                stretch_fill=(stretch_cap and (not cap_bottom or fi == 1)),
            )
    return all_faces


def add_lathe(
    bm: bmesh.types.BMesh,
    mat_idx: int,
    base_t3: Tuple[float, float, float],
    profile: Sequence[Tuple[float, float]],
    segments: int,
    uv_side: Tuple[float, float, float, float],
    *,
    uv_top: Optional[Tuple[float, float, float, float]] = None,
    px_per_m: float = 46.0,
    tex_size: int = 512,
    stretch_v: bool = False,
    v_center: bool = False,
    radial_top: bool = False,
    spin_deg: float = 0.0,
) -> List[bmesh.types.BMFace]:
    uv_layer = _ensure_uv(bm)
    if uv_top is None:
        uv_top = uv_side
    off = t3(*base_t3)
    spin = math.radians(spin_deg)
    rings: List[List[bmesh.types.BMVert]] = []
    for r, y in profile:
        if r <= 1e-4:
            rings.append([bm.verts.new(off + Vector((0.0, 0.0, y)))])
        else:
            rings.append([
                bm.verts.new(off + Vector((r * math.cos(spin + 2.0 * math.pi * i / segments), r * math.sin(spin + 2.0 * math.pi * i / segments), y)))
                for i in range(segments)
            ])

    faces: List[bmesh.types.BMFace] = []
    ring_heights = [p[1] for p in profile]
    max_h = max(0.02, max(ring_heights) - min(ring_heights))
    u0, v0, u1, v1 = uv_side
    du = max(1e-4, u1 - u0)
    dv = max(1e-4, v1 - v0)
    v_need = min(dv, max(0.02, max_h * px_per_m / float(tex_size)))
    if stretch_v:
        v_base, v_eff = v0, dv
    elif v_center:
        v_base, v_eff = 0.5 * (v0 + v1) - 0.5 * v_need, v_need
    else:
        v_base, v_eff = v0, v_need

    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        y0n = (ring_heights[ri] - ring_heights[0]) / max_h
        y1n = (ring_heights[ri + 1] - ring_heights[0]) / max_h
        tv0 = v_base + y0n * v_eff
        tv1 = v_base + y1n * v_eff
        avg_r = 0.5 * (profile[ri][0] + profile[ri + 1][0])
        u_span = min(du, max(0.02, 2.0 * math.pi * avg_r * px_per_m / float(tex_size)))
        if len(r0) == 1 and len(r1) > 1:
            for i in range(segments):
                ni = (i + 1) % segments
                f = bm.faces.new([r0[0], r1[ni], r1[i]])
                f.material_index = mat_idx
                f.smooth = True
                faces.append(f)
                for loop, uv in zip(f.loops, [(u0 + 0.5 * u_span, tv0), (u0 + (i + 1) / segments * u_span, tv1), (u0 + i / segments * u_span, tv1)]):
                    loop[uv_layer].uv = uv
        elif len(r1) == 1 and len(r0) > 1:
            for i in range(segments):
                ni = (i + 1) % segments
                f = bm.faces.new([r0[i], r0[ni], r1[0]])
                f.material_index = mat_idx
                f.smooth = True
                faces.append(f)
                for loop, uv in zip(f.loops, [(u0 + i / segments * u_span, tv0), (u0 + (i + 1) / segments * u_span, tv0), (u0 + 0.5 * u_span, tv1)]):
                    loop[uv_layer].uv = uv
        elif len(r0) > 1 and len(r1) > 1:
            for i in range(segments):
                ni = (i + 1) % segments
                f = bm.faces.new([r0[i], r0[ni], r1[ni], r1[i]])
                f.material_index = mat_idx
                f.smooth = True
                faces.append(f)
                su0 = u0 + (i / segments) * u_span
                su1 = u0 + ((i + 1) / segments) * u_span
                for loop, uv in zip(f.loops, [(su0, tv0), (su1, tv0), (su1, tv1), (su0, tv1)]):
                    loop[uv_layer].uv = uv

    if len(rings[0]) > 1:
        f_bot = bm.faces.new(list(reversed(rings[0])))
        f_bot.material_index = mat_idx
        faces.append(f_bot)
        _project_face_tile_world(f_bot, uv_layer, uv_side, px_per_m=px_per_m, tex_size=tex_size)
    if len(rings[-1]) > 1:
        f_top = bm.faces.new(rings[-1])
        f_top.material_index = mat_idx
        faces.append(f_top)
        if radial_top and profile[-1][0] > 1e-4:
            tu0, tv0, tu1, tv1 = uv_top
            tuc, tvc = 0.5 * (tu0 + tu1), 0.5 * (tv0 + tv1)
            rx, ry = 0.44 * (tu1 - tu0), 0.44 * (tv1 - tv0)
            rr = profile[-1][0]
            for loop in f_top.loops:
                lp = loop.vert.co - off
                loop[uv_layer].uv = (tuc + (lp.x / rr) * rx, tvc + (lp.y / rr) * ry)
        else:
            _project_face_tile_world(f_top, uv_layer, uv_top, px_per_m=px_per_m, tex_size=tex_size)

    bmesh.ops.recalc_face_normals(bm, faces=faces)
    return faces


def add_swept_prism(
    bm: bmesh.types.BMesh,
    mat_idx: int,
    spine_t3: Sequence[Tuple[float, float, float]],
    cross_2d: Sequence[Tuple[float, float]],
    uv_rect: Tuple[float, float, float, float],
    *,
    width_scales: Optional[Sequence[float]] = None,
    up_hint: Vector = Vector((0.0, 0.0, 1.0)),
    px_per_m: float = 46.0,
    tex_size: int = 512,
    cap_ends: bool = True,
    continuous_x_uv: bool = False,
) -> List[bmesh.types.BMFace]:
    """Sweep a 2D closed profile (right, up) along 3D spine points in Three.js space."""
    uv_layer = _ensure_uv(bm)
    pts = [t3(*p) for p in spine_t3]
    n_pts = len(pts)
    n_prof = len(cross_2d)
    rings: List[List[bmesh.types.BMVert]] = []
    for si, pt in enumerate(pts):
        if si == 0:
            tan = (pts[1] - pts[0]).normalized()
        elif si == n_pts - 1:
            tan = (pts[-1] - pts[-2]).normalized()
        else:
            tan = (pts[si + 1] - pts[si - 1]).normalized()
        alt = Vector((0.0, 0.0, 1.0)) if abs(tan.dot(up_hint)) > 0.92 else up_hint
        right = tan.cross(alt).normalized()
        local_up = right.cross(tan).normalized()
        sc = width_scales[si] if width_scales is not None else 1.0
        ring = [bm.verts.new(pt + right * (rx * sc) + local_up * (ry * sc)) for rx, ry in cross_2d]
        rings.append(ring)

    faces: List[bmesh.types.BMFace] = []
    side_quads: List[Tuple[bmesh.types.BMFace, int, int]] = []
    for si in range(n_pts - 1):
        r0, r1 = rings[si], rings[si + 1]
        for pi in range(n_prof):
            npi = (pi + 1) % n_prof
            f = bm.faces.new([r0[pi], r0[npi], r1[npi], r1[pi]])
            f.material_index = mat_idx
            faces.append(f)
            side_quads.append((f, si, pi))
    cap_faces: List[bmesh.types.BMFace] = []
    if cap_ends:
        f0 = bm.faces.new(list(reversed(rings[0])))
        f1 = bm.faces.new(rings[-1])
        f0.material_index = mat_idx
        f1.material_index = mat_idx
        faces.extend([f0, f1])
        cap_faces.extend([f0, f1])

    bmesh.ops.recalc_face_normals(bm, faces=faces)
    if continuous_x_uv:
        u0, v0, u1, v1 = uv_rect
        du, dv = max(1e-4, u1 - u0), max(1e-4, v1 - v0)
        uv_scale = px_per_m / float(tex_size)
        min_x = min(v.co.x for r in rings for v in r)
        max_x = max(v.co.x for r in rings for v in r)
        span_x = max(0.05, max_x - min_x)
        u_total = du * 0.88
        u_start = 0.5 * (u0 + u1) - 0.5 * u_total
        rx_vals = [abs(rx) for rx, _ in cross_2d]
        max_depth = max(0.05, max(rx_vals) if rx_vals else 0.3)
        v_span = dv * 0.42
        vc = 0.5 * (v0 + v1)
        for f, _si, _pi in side_quads:
            for loop in f.loops:
                co = loop.vert.co
                tu = u_start + ((co.x - min_x) / span_x) * u_total
                tv = vc + ((abs(co.y) / max_depth) - 0.5) * v_span
                loop[uv_layer].uv = (max(u0, min(u1, tu)), max(v0, min(v1, tv)))
        for f in cap_faces:
            _project_face_tile_world(f, uv_layer, uv_rect, px_per_m=px_per_m, tex_size=tex_size)
    else:
        for f in faces:
            _project_face_tile_world(f, uv_layer, uv_rect, px_per_m=px_per_m, tex_size=tex_size)
    return faces


def add_cutout_card(
    bm: bmesh.types.BMesh,
    mat_idx: int,
    corners_t3: Tuple[Tuple[float, float, float], Tuple[float, float, float], Tuple[float, float, float], Tuple[float, float, float]],
    uv_px_rect: Tuple[float, float, float, float],
    *,
    tex_size: int = 256,
    flip_u: bool = False,
) -> bmesh.types.BMFace:
    """Create 1 double-sided quad [BL, BR, TR, TL] mapped cleanly to pixel rect."""
    uv_layer = _ensure_uv(bm)
    u0, v0, u1, v1 = uv_px(*uv_px_rect, size=tex_size, pad_px=0.25)
    if flip_u:
        u0, u1 = u1, u0
    verts = [bm.verts.new(t3(*p)) for p in corners_t3]
    f = bm.faces.new(verts)
    f.material_index = mat_idx
    for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
        loop[uv_layer].uv = uv
    return f


def export_glb_canonical(
    bm: bmesh.types.BMesh,
    obj_name: str,
    materials: Sequence[bpy.types.Material],
    out_path: pathlib.Path,
) -> Tuple[Tuple[float, float, float], Tuple[float, float, float], int]:
    """Enforce ground minY == 0.000, identity root transform, pack images, and export GLB."""
    if len(bm.verts) > 0:
        min_z = min(v.co.z for v in bm.verts)
        if abs(min_z) > 1e-6:
            for v in bm.verts:
                v.co.z -= min_z

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    tri_count = len(bm.faces)

    # Compute exact Three.js bounds from Blender vertices
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.z for v in bm.verts]
    zs = [-v.co.y for v in bm.verts]
    bmin = (min(xs), min(ys), min(zs))
    bmax = (max(xs), max(ys), max(zs))

    mesh = bpy.data.meshes.new(obj_name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(obj_name, mesh)
    obj.location = (0.0, 0.0, 0.0)
    obj.rotation_euler = (0.0, 0.0, 0.0)
    obj.scale = (1.0, 1.0, 1.0)
    bpy.context.scene.collection.objects.link(obj)
    for m in materials:
        obj.data.materials.append(m)

    for img in bpy.data.images:
        if not img.packed_file:
            img.pack()

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
        export_yup=True,
        export_apply=True,
    )
    return bmin, bmax, tri_count


def render_eevee_proof_sheet(
    glb_entries: Sequence[Tuple[pathlib.Path, str]],
    out_png: pathlib.Path,
) -> None:
    """Render 2x-upscaled 5-prop Blender EEVEE proof sheet (20.6 deg South + 45 deg 3/4 view)."""
    import numpy as np
    import tempfile

    raw_sz = 160
    cell_sz = raw_sz * 2
    cols = len(glb_entries)
    sheet = np.zeros((2 * cell_sz, cols * cell_sz, 4), dtype=np.float32)
    sheet[:, :, :3] = 0.12
    sheet[:, :, 3] = 1.0

    with tempfile.TemporaryDirectory() as tmp_dir_s:
        tmp_dir = pathlib.Path(tmp_dir_s)
        for ci, (glb_path, _label) in enumerate(glb_entries):
            for ri, (yaw_deg, pitch_deg) in enumerate(((0.0, 20.6), (45.0, 26.0))):
                reset_scene()
                bpy.ops.import_scene.gltf(filepath=str(glb_path))
                objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
                bpts: List[Vector] = []
                for o in objs:
                    for corner in o.bound_box:
                        bpts.append(o.matrix_world @ Vector(corner))
                bmin = Vector((min(p.x for p in bpts), min(p.y for p in bpts), min(p.z for p in bpts)))
                bmax = Vector((max(p.x for p in bpts), max(p.y for p in bpts), max(p.z for p in bpts)))
                ctr = 0.5 * (bmin + bmax)
                rad = max(0.45, 0.5 * (bmax - bmin).length)
                max_span = max(bmax.x - bmin.x, bmax.y - bmin.y, bmax.z - bmin.z)

                bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=max(1.2, rad * 1.4), depth=0.04, location=(ctr.x, ctr.y, -0.02))
                floor = bpy.context.active_object
                fmat = bpy.data.materials.new("ProofFloor")
                fmat.use_nodes = True
                fmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.15, 0.17, 0.15, 1.0)
                fmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.95
                floor.data.materials.append(fmat)

                world = bpy.data.worlds.new("ProofWorld")
                bpy.context.scene.world = world
                world.use_nodes = True
                bg = world.node_tree.nodes["Background"]
                bg.inputs["Color"].default_value = (0.64, 0.70, 0.76, 1.0)
                bg.inputs["Strength"].default_value = 0.95

                bpy.ops.object.light_add(type="SUN", location=(3.0, -4.0, 5.0))
                sun = bpy.context.active_object
                sun.data.energy = 2.8
                sun.rotation_euler = (math.radians(48.0), 0.0, math.radians(24.0))

                dist = max(rad * 3.55, max_span * 2.25)
                yr = math.radians(yaw_deg)
                pr = math.radians(pitch_deg)
                cam_pos = ctr + Vector((math.sin(yr) * math.cos(pr), -math.cos(yr) * math.cos(pr), math.sin(pr))) * dist
                bpy.ops.object.camera_add(location=cam_pos)
                cam = bpy.context.active_object
                cam.data.lens = 68.0
                direction = (ctr - cam.location).normalized()
                cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
                bpy.context.scene.camera = cam

                scene = bpy.context.scene
                scene.render.engine = "BLENDER_EEVEE"
                scene.render.resolution_x = raw_sz
                scene.render.resolution_y = raw_sz
                scene.view_settings.view_transform = "Standard"
                render_p = tmp_dir / f"c{ci}_r{ri}.png"
                scene.render.filepath = str(render_p)
                bpy.ops.render.render(write_still=True)

                im = bpy.data.images.load(str(render_p))
                arr = np.asarray(im.pixels[:], dtype=np.float32).reshape(raw_sz, raw_sz, 4)
                up2 = np.repeat(np.repeat(arr, 2, axis=0), 2, axis=1)
                # Row 0 (20.6 deg South) at top of output PNG -> high Blender Y indices
                y0 = cell_sz if ri == 0 else 0
                x0 = ci * cell_sz
                sheet[y0 : y0 + cell_sz, x0 : x0 + cell_sz] = up2

    sheet[cell_sz - 1 : cell_sz + 1, :, :3] = 0.35
    for ci in range(1, cols):
        sheet[:, ci * cell_sz - 1 : ci * cell_sz + 1, :3] = 0.35

    out_png.parent.mkdir(parents=True, exist_ok=True)
    reset_scene()
    out_im = bpy.data.images.new("ProofSheet", width=cols * cell_sz, height=2 * cell_sz, alpha=False)
    out_im.pixels.foreach_set(sheet.ravel())
    out_im.filepath_raw = str(out_png)
    out_im.file_format = "PNG"
    out_im.save()
