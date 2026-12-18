#!/usr/bin/env python3
"""
Blender 5.2 headless script for Wave 1 Du Tien Dao 18C meshes & kit updates.

Executes inside Blender 5.2 (`blender -b --factory-startup -P ...`):
  1. Strips green moss caps from dtd_coastal_boulder_a.glb & dtd_coastal_boulder_b.glb.
  2. Splits cm_martial_training_props.glb into dtd_weapon_rack.glb & dtd_striking_post.glb.
  3. Builds 9 original Song-Ming 18C 3D props + 4 Spring flora GLBs using crisp Closest-sampled
     textures from public/assets/ws3d/original_kits/core_song_ming/textures/.
  4. Updates kit_manifest.json with accurate bounds, tris, dims_m, and textures.
"""

from __future__ import annotations

import json
import math
import pathlib
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
KIT_DIR = REPO_ROOT / "public/assets/ws3d/original_kits/core_song_ming"
MESH_DIR = KIT_DIR / "meshes"
TEX_DIR = KIT_DIR / "textures"
MANIFEST_PATH = KIT_DIR / "kit_manifest.json"


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def t3(x: float, y_up: float, z_south: float) -> Vector:
    """Convert Three.js (X east, Y up, Z south) to Blender (X east, Y north, Z up)."""
    return Vector((x, -z_south, y_up))


def uv_px(x0: float, y0: float, x1: float, y1: float, size: int = 256) -> tuple[float, float, float, float]:
    """Convert Pillow top-left pixel rect [x0, y0, x1, y1] to Blender UV rect [u0, v0, u1, v1]."""
    pad = 1.5 / size
    u0 = x0 / size + pad
    u1 = x1 / size - pad
    v0 = 1.0 - y1 / size + pad
    v1 = 1.0 - y0 / size - pad
    return (u0, v0, u1, v1)


def create_pixel_material(name: str, tex_filename: str, is_alpha_cutout: bool = False) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.92 if is_alpha_cutout else 0.88
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.08 if is_alpha_cutout else 0.18
    tex = nt.nodes.new("ShaderNodeTexImage")
    img = bpy.data.images.load(str(TEX_DIR / tex_filename), check_existing=True)
    img.name = pathlib.Path(tex_filename).stem
    tex.image = img
    tex.interpolation = "Closest"
    if is_alpha_cutout:
        mat.use_backface_culling = False
        tex.extension = "EXTEND"

    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if is_alpha_cutout:
        alpha_clip = nt.nodes.new("ShaderNodeMath")
        alpha_clip.operation = "GREATER_THAN"
        alpha_clip.inputs[1].default_value = 0.5
        nt.links.new(tex.outputs["Alpha"], alpha_clip.inputs[0])
        nt.links.new(alpha_clip.outputs[0], bsdf.inputs["Alpha"])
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
    uv_rect: tuple[float, float, float, float],
    px_per_m: float = 40.0,
    tex_size: int = 256,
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

    uv_scale = px_per_m / tex_size
    for loop, (pu, pv) in zip(face.loops, coords):
        if stretch_fill:
            tu = u0 + ((pu - min_u) / span_u) * du
            tv = v0 + ((pv - min_v) / span_v) * dv
        else:
            # Keep exact px_per_m scale while clamping safely inside tile margins
            su = (pu - mid_u) * uv_scale
            sv = (pv - mid_v) * uv_scale
            tu = uc + max(-0.48 * du, min(0.48 * du, su))
            tv = vc + max(-0.48 * dv, min(0.48 * dv, sv))
        loop[uv_layer].uv = (tu, tv)


def add_box(
    bm: bmesh.types.BMesh,
    center_t3: tuple[float, float, float],
    size_t3: tuple[float, float, float],
    uv_rect: tuple[float, float, float, float],
    rot_z_three_deg: float = 0.0,
    taper_top: float = 1.0,
    px_per_m: float = 40.0,
    stretch_top: bool = False,
) -> list[bmesh.types.BMFace]:
    uv_layer = _ensure_uv(bm)
    sx, sy_up, sz = size_t3
    hx, hz = sx * 0.5, sz * 0.5
    hy = sy_up * 0.5
    # Local Blender verts (Z is up, Y is -Z_three)
    local_verts = [
        (-hx, -hz, -hy),
        (hx, -hz, -hy),
        (hx, hz, -hy),
        (-hx, hz, -hy),
        (-hx * taper_top, -hz * taper_top, hy),
        (hx * taper_top, -hz * taper_top, hy),
        (hx * taper_top, hz * taper_top, hy),
        (-hx * taper_top, hz * taper_top, hy),
    ]
    rot = Matrix.Rotation(math.radians(rot_z_three_deg), 4, "Z")
    off = t3(*center_t3)
    verts = [bm.verts.new(off + (rot @ Vector(lv))) for lv in local_verts]
    face_idxs = [
        (0, 3, 2, 1),  # bottom
        (4, 5, 6, 7),  # top
        (0, 1, 5, 4),
        (1, 2, 6, 5),
        (2, 3, 7, 6),
        (3, 0, 4, 7),
    ]
    faces: list[bmesh.types.BMFace] = []
    for fi, idxs in enumerate(face_idxs):
        f = bm.faces.new([verts[i] for i in idxs])
        faces.append(f)
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for fi, f in enumerate(faces):
        _project_face_tile_world(
            f,
            uv_layer,
            uv_rect,
            px_per_m=px_per_m,
            stretch_fill=(stretch_top and fi == 1),
        )
    return faces


def add_cylinder(
    bm: bmesh.types.BMesh,
    base_center_t3: tuple[float, float, float],
    height: float,
    r_bottom: float,
    r_top: float,
    segments: int,
    uv_side: tuple[float, float, float, float],
    uv_cap: tuple[float, float, float, float] | None = None,
    px_per_m: float = 40.0,
    tilt_x_deg: float = 0.0,
    tilt_z_deg: float = 0.0,
    stretch_cap: bool = False,
) -> list[bmesh.types.BMFace]:
    uv_layer = _ensure_uv(bm)
    if uv_cap is None:
        uv_cap = uv_side
    rot = Matrix.Rotation(math.radians(tilt_z_deg), 4, "Z") @ Matrix.Rotation(math.radians(tilt_x_deg), 4, "X")
    off = t3(*base_center_t3)
    bot_v = []
    top_v = []
    for i in range(segments):
        ang = 2.0 * math.pi * i / segments
        ca, sa = math.cos(ang), math.sin(ang)
        bot_v.append(bm.verts.new(off + (rot @ Vector((r_bottom * ca, r_bottom * sa, 0.0)))))
        top_v.append(bm.verts.new(off + (rot @ Vector((r_top * ca, r_top * sa, height)))))

    side_faces: list[bmesh.types.BMFace] = []
    for i in range(segments):
        ni = (i + 1) % segments
        f = bm.faces.new([bot_v[i], bot_v[ni], top_v[ni], top_v[i]])
        side_faces.append(f)

    bot_cap = bm.faces.new(list(reversed(bot_v)))
    top_cap = bm.faces.new(top_v)
    all_faces = side_faces + [bot_cap, top_cap]
    bmesh.ops.recalc_face_normals(bm, faces=all_faces)

    # Cylindrical UVs scaled cleanly by circumference/height at px_per_m
    u0, v0, u1, v1 = uv_side
    du = max(1e-4, u1 - u0)
    dv = max(1e-4, v1 - v0)
    circ = 2.0 * math.pi * 0.5 * (r_bottom + r_top)
    u_span = min(du, max(0.04, circ * px_per_m / 256.0))
    v_span = min(dv, max(0.04, height * px_per_m / 256.0))
    for i, f in enumerate(side_faces):
        t0 = i / segments
        t1 = (i + 1) / segments
        su0 = u0 + t0 * u_span
        su1 = u0 + t1 * u_span
        sv0 = v0
        sv1 = v0 + v_span
        for loop, uv in zip(f.loops, [(su0, sv0), (su1, sv0), (su1, sv1), (su0, sv1)]):
            loop[uv_layer].uv = uv

    _project_face_tile_world(bot_cap, uv_layer, uv_cap, px_per_m=px_per_m)
    _project_face_tile_world(top_cap, uv_layer, uv_cap, px_per_m=px_per_m, stretch_fill=stretch_cap)
    return all_faces


def add_lathe(
    bm: bmesh.types.BMesh,
    base_center_t3: tuple[float, float, float],
    profile: list[tuple[float, float]],  # (radius, y_up)
    segments: int,
    uv_side: tuple[float, float, float, float],
    uv_top: tuple[float, float, float, float] | None = None,
    px_per_m: float = 40.0,
) -> list[bmesh.types.BMFace]:
    uv_layer = _ensure_uv(bm)
    if uv_top is None:
        uv_top = uv_side
    off = t3(*base_center_t3)
    rings: list[list[bmesh.types.BMVert]] = []
    for r, y in profile:
        if r <= 1e-4:
            rings.append([bm.verts.new(off + Vector((0.0, 0.0, y)))])
        else:
            ring = []
            for i in range(segments):
                ang = 2.0 * math.pi * i / segments
                ring.append(bm.verts.new(off + Vector((r * math.cos(ang), r * math.sin(ang), y))))
            rings.append(ring)

    faces: list[bmesh.types.BMFace] = []
    ring_heights: list[float] = [p[1] for p in profile]
    max_h = max(0.05, max(ring_heights) - min(ring_heights))
    u0, v0, u1, v1 = uv_side
    du = max(1e-4, u1 - u0)
    dv = max(1e-4, v1 - v0)

    for ri in range(len(rings) - 1):
        r0 = rings[ri]
        r1 = rings[ri + 1]
        y0n = (ring_heights[ri] - ring_heights[0]) / max_h
        y1n = (ring_heights[ri + 1] - ring_heights[0]) / max_h
        tv0 = v0 + y0n * min(dv, max(0.05, max_h * px_per_m / 256.0))
        tv1 = v0 + y1n * min(dv, max(0.05, max_h * px_per_m / 256.0))
        avg_r = 0.5 * (profile[ri][0] + profile[ri + 1][0])
        u_span = min(du, max(0.04, 2.0 * math.pi * avg_r * px_per_m / 256.0))
        if len(r0) == 1 and len(r1) > 1:
            for i in range(segments):
                ni = (i + 1) % segments
                f = bm.faces.new([r0[0], r1[ni], r1[i]])
                faces.append(f)
                for loop, uv in zip(f.loops, [(u0 + 0.5 * u_span, tv0), (u0 + (i + 1) / segments * u_span, tv1), (u0 + i / segments * u_span, tv1)]):
                    loop[uv_layer].uv = uv
        elif len(r1) == 1 and len(r0) > 1:
            for i in range(segments):
                ni = (i + 1) % segments
                f = bm.faces.new([r0[i], r0[ni], r1[0]])
                faces.append(f)
                for loop, uv in zip(f.loops, [(u0 + i / segments * u_span, tv0), (u0 + (i + 1) / segments * u_span, tv0), (u0 + 0.5 * u_span, tv1)]):
                    loop[uv_layer].uv = uv
        elif len(r0) > 1 and len(r1) > 1:
            for i in range(segments):
                ni = (i + 1) % segments
                f = bm.faces.new([r0[i], r0[ni], r1[ni], r1[i]])
                faces.append(f)
                su0 = u0 + (i / segments) * u_span
                su1 = u0 + ((i + 1) / segments) * u_span
                for loop, uv in zip(f.loops, [(su0, tv0), (su1, tv0), (su1, tv1), (su0, tv1)]):
                    loop[uv_layer].uv = uv

    # Cap bottom/top if open
    if len(rings[0]) > 1:
        f_bot = bm.faces.new(list(reversed(rings[0])))
        faces.append(f_bot)
        _project_face_tile_world(f_bot, uv_layer, uv_side, px_per_m=px_per_m)
    if len(rings[-1]) > 1:
        f_top = bm.faces.new(rings[-1])
        faces.append(f_top)
        _project_face_tile_world(f_top, uv_layer, uv_top, px_per_m=px_per_m)

    bmesh.ops.recalc_face_normals(bm, faces=faces)
    return faces


def finalize_and_export_bmesh(
    bm: bmesh.types.BMesh,
    obj_name: str,
    mat: bpy.types.Material,
    out_path: pathlib.Path,
    custom_normal_t3: tuple[float, float, float] | None = None,
) -> None:
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(obj_name)
    bm.to_mesh(mesh)
    bm.free()
    if custom_normal_t3 is not None and len(mesh.vertices) > 0:
        n_b = Vector((custom_normal_t3[0], -custom_normal_t3[2], custom_normal_t3[1])).normalized()
        mesh.normals_split_custom_set_from_vertices([tuple(n_b)] * len(mesh.vertices))

    obj = bpy.data.objects.new(obj_name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    for img in bpy.data.images:
        if not img.packed_file:
            img.pack()

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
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


def strip_boulder_moss_caps() -> None:
    for glb_name in ["dtd_coastal_boulder_a.glb", "dtd_coastal_boulder_b.glb"]:
        reset_scene()
        glb_path = MESH_DIR / glb_name
        bpy.ops.import_scene.gltf(filepath=str(glb_path))
        mesh_objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
        for obj in mesh_objs:
            mats = obj.data.materials
            rock_idx = next((i for i, m in enumerate(mats) if m and "Rock" in m.name), 0)
            moss_idxs = {i for i, m in enumerate(mats) if m and "Moss" in m.name}
            if moss_idxs:
                for poly in obj.data.polygons:
                    if poly.material_index in moss_idxs:
                        poly.material_index = rock_idx
                for idx in sorted(moss_idxs, reverse=True):
                    mats.pop(index=idx)
            # Ensure Closest texture interpolation & re-pack clean rock texture
            for m in mats:
                if m and m.use_nodes:
                    for n in m.node_tree.nodes:
                        if n.type == "TEX_IMAGE":
                            n.interpolation = "Closest"
                            if n.image and not n.image.packed_file:
                                n.image.pack()
        # Purge orphan moss images/materials
        for m in list(bpy.data.materials):
            if "Moss" in m.name and m.users == 0:
                bpy.data.materials.remove(m)
        for img in list(bpy.data.images):
            if "grass" in img.name.lower() or "moss" in img.name.lower():
                if img.users == 0:
                    bpy.data.images.remove(img)
        bpy.ops.object.select_all(action="SELECT")
        bpy.ops.export_scene.gltf(
            filepath=str(glb_path),
            export_format="GLB",
            use_selection=True,
            export_materials="EXPORT",
            export_texcoords=True,
            export_normals=True,
            export_yup=True,
            export_apply=True,
        )
        print(f"[strip_moss] Updated {glb_name}")


def split_martial_training_props() -> None:
    src_path = MESH_DIR / "cm_martial_training_props.glb"
    specs = [
        ("dtd_weapon_rack.glb", lambda cx: cx < -0.15),
        ("dtd_striking_post.glb", lambda cx: -0.15 <= cx <= 0.53),
    ]
    uv_wood = uv_px(0, 0, 128, 128, 256)
    uv_rope = uv_px(128, 0, 256, 64, 256)
    uv_iron = uv_px(0, 128, 128, 192, 256)
    uv_bronze = uv_px(128, 128, 256, 192, 256)
    uv_stone = uv_px(128, 192, 256, 256, 256)

    for out_name, keep_fn in specs:
        reset_scene()
        bpy.ops.import_scene.gltf(filepath=str(src_path))
        mesh_objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
        for o in mesh_objs:
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

        mat_18c = create_pixel_material("Mat_DtdMartialProps", "dtd_martial_props.png")
        for obj in mesh_objs:
            old_names = [(m.name if m else "").lower() for m in obj.data.materials]
            bm = bmesh.new()
            bm.from_mesh(obj.data)
            del_faces = [f for f in bm.faces if not keep_fn(f.calc_center_median().x)]
            bmesh.ops.delete(bm, geom=del_faces, context="FACES")
            unused_verts = [v for v in bm.verts if not v.link_faces]
            if unused_verts:
                bmesh.ops.delete(bm, geom=unused_verts, context="VERTS")
            uv_layer = _ensure_uv(bm)
            for f in bm.faces:
                slot_name = old_names[f.material_index] if f.material_index < len(old_names) else ""
                if "iron" in slot_name:
                    tile = uv_iron
                elif "bronze" in slot_name:
                    tile = uv_bronze
                elif "ceramic" in slot_name:
                    tile = uv_stone
                elif "atlas" in slot_name:
                    tile = uv_rope
                else:
                    tile = uv_wood
                f.material_index = 0
                _project_face_tile_world(f, uv_layer, tile, px_per_m=40.0)
            bm.to_mesh(obj.data)
            bm.free()
            obj.data.materials.clear()
            obj.data.materials.append(mat_18c)
            obj.data.update()

        all_co = [v.co for o in mesh_objs for v in o.data.vertices]
        if all_co:
            cx = 0.5 * (min(c.x for c in all_co) + max(c.x for c in all_co))
            cy = 0.5 * (min(c.y for c in all_co) + max(c.y for c in all_co))
            min_z = min(c.z for c in all_co)
            for o in mesh_objs:
                for v in o.data.vertices:
                    v.co.x -= cx
                    v.co.y -= cy
                    v.co.z -= min_z
                o.data.update()

        for m in list(bpy.data.materials):
            if m != mat_18c and m.users == 0:
                bpy.data.materials.remove(m)
        for img in list(bpy.data.images):
            if "dtd_martial_props" not in img.name and img.users == 0:
                bpy.data.images.remove(img)
        for img in bpy.data.images:
            if not img.packed_file:
                img.pack()

        bpy.ops.object.select_all(action="SELECT")
        bpy.ops.export_scene.gltf(
            filepath=str(MESH_DIR / out_name),
            export_format="GLB",
            use_selection=True,
            export_materials="EXPORT",
            export_texcoords=True,
            export_normals=True,
            export_yup=True,
            export_apply=True,
        )
        print(f"[split_training] Exported 18C {out_name}")


def build_fishing_ledge() -> None:
    reset_scene()
    mat = create_pixel_material("Mat_DtdFishingLedge", "dtd_plank_wood.png")
    bm = bmesh.new()
    uv_planks = uv_px(0, 0, 256, 176, 256)
    uv_posts = uv_px(0, 176, 160, 256, 256)
    uv_cap = uv_px(160, 176, 212, 256, 256)
    uv_stone = uv_px(212, 176, 256, 256, 256)

    # 7 crisp plank strips oriented N-S across the East-cantilevering jetty (top Y = +0.06m)
    # West edge anchored on bank at X=-1.05, open East casting edge at X=+1.05
    for idx in range(7):
        px = -0.90 + idx * 0.30
        add_box(bm, (px, 0.03, 0.0), (0.27, 0.06, 1.92), uv_planks, px_per_m=42.0)

    # Underlying stringers supporting cantilever
    for sz in [-0.72, 0.0, 0.72]:
        add_box(bm, (0.0, -0.07, sz), (2.06, 0.14, 0.16), uv_posts, px_per_m=40.0)

    # Low edge curbs along North & South edges (open at East casting tip +X!)
    for sz in [-0.88, 0.88]:
        add_box(bm, (-0.18, 0.09, sz), (1.72, 0.07, 0.12), uv_posts, px_per_m=40.0)

    # 4 corner timber pilings anchored deep into seabed (-2.55m up to mooring posts)
    piling_specs = [
        (-0.88, -0.82, 0.42),
        (-0.88, 0.82, 0.42),
        (0.72, -0.82, 0.34),
        (0.72, 0.82, 0.10),  # Low south-east bollard so fishing rod sweep clears easily
    ]
    for px, pz, top_h in piling_specs:
        add_cylinder(
            bm,
            (px, -2.55, pz),
            height=2.55 + top_h,
            r_bottom=0.11,
            r_top=0.10,
            segments=8,
            uv_side=uv_posts,
            uv_cap=uv_cap,
            px_per_m=38.0,
        )
    # Mooring rope ring stone anchor at shore entry (-0.98, 0.06, -0.60)
    add_box(bm, (-0.96, 0.14, -0.58), (0.28, 0.16, 0.28), uv_stone, px_per_m=42.0)

    finalize_and_export_bmesh(bm, "DtdFishingLedge", mat, MESH_DIR / "dtd_fishing_ledge.glb")


def add_craggy_rock_mass(
    bm: bmesh.types.BMesh,
    center_t3: tuple[float, float, float],
    radii_t3: tuple[float, float, float],
    uv_rect: tuple[float, float, float, float],
    seed: float = 0.0,
    rot_z_three_deg: float = 0.0,
    px_per_m: float = 38.0,
) -> list[bmesh.types.BMFace]:
    """Create a chiseled faceted Song-Ming slate/ore rock lobe seated on y_up >= center_y."""
    uv_layer = _ensure_uv(bm)
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=2, radius=1.0)
    rx, ry_up, rz = radii_t3
    rot = Matrix.Rotation(math.radians(rot_z_three_deg), 4, "Z")
    off = t3(*center_t3)

    vert_map: dict[int, bmesh.types.BMVert] = {}
    for v in tmp.verts:
        nx, ny, nz = v.co.x, v.co.y, v.co.z
        # Deterministic angular slate cleavage + stepped flat strata terraces
        ridge = 0.84 + 0.16 * math.cos(nx * 3.1 + seed) * math.sin(ny * 2.7 - seed * 0.6)
        cleave = 0.90 + 0.12 * math.sin(nz * 4.2 + nx * 2.3 + seed * 1.3)
        sx = nx * rx * ridge * cleave
        sy = ny * rz * ridge * cleave
        # Clamp underside slightly below y=0 and step top into chiseled slate shelves
        z_raw = max(-0.08, (nz + 0.72) * 0.58)
        if z_raw > 0.45:
            z_raw = 0.45 + (z_raw - 0.45) * 0.82
        sz = z_raw * ry_up * (0.88 + 0.14 * math.cos((nx - ny) * 2.5 + seed))
        vert_map[v.index] = bm.verts.new(off + (rot @ Vector((sx, sy, sz))))

    faces: list[bmesh.types.BMFace] = []
    for f in tmp.faces:
        nf = bm.faces.new([vert_map[v.index] for v in f.verts])
        faces.append(nf)
    tmp.free()
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        _project_face_tile_world(f, uv_layer, uv_rect, px_per_m=px_per_m)
    return faces


def build_ore_vein_outcrop() -> None:
    reset_scene()
    mat = create_pixel_material("Mat_DtdOreVein", "dtd_ore_vein_rock.png")
    bm = bmesh.new()
    uv_slate = uv_px(0, 0, 128, 128, 256)
    uv_ore = uv_px(128, 0, 256, 128, 256)
    uv_basket = uv_px(0, 128, 128, 192, 256)
    uv_nuggets = uv_px(0, 192, 128, 256, 256)
    uv_iron = uv_px(128, 128, 256, 192, 256)
    uv_handle = uv_px(128, 192, 256, 256, 256)

    # Craggy faceted dark-slate mountain vein mass (organic limestone/slate silhouette, 0 boxy cubes)
    add_craggy_rock_mass(bm, (0.04, 0.0, -0.20), (1.35, 1.48, 0.96), uv_slate, seed=1.1, rot_z_three_deg=8, px_per_m=36.0)
    add_craggy_rock_mass(bm, (0.34, 0.65, -0.26), (0.88, 1.32, 0.72), uv_slate, seed=2.4, rot_z_three_deg=-14, px_per_m=36.0)
    add_craggy_rock_mass(bm, (-0.56, 0.0, -0.04), (0.82, 1.12, 0.68), uv_ore, seed=3.7, rot_z_three_deg=18, px_per_m=42.0)

    # Exposed gold/copper/iron mineral veins embedded along South/SW face
    add_craggy_rock_mass(bm, (0.30, 0.14, 0.34), (0.76, 0.96, 0.56), uv_ore, seed=4.5, rot_z_three_deg=-16, px_per_m=44.0)
    add_craggy_rock_mass(bm, (-0.14, 0.0, 0.52), (0.58, 0.62, 0.44), uv_ore, seed=5.9, rot_z_three_deg=10, px_per_m=44.0)
    add_craggy_rock_mass(bm, (0.76, 0.0, 0.42), (0.56, 0.68, 0.46), uv_ore, seed=6.8, rot_z_three_deg=-22, px_per_m=42.0)

    # Base fractured slate talus apron grounding the rock mass cleanly
    add_craggy_rock_mass(bm, (-0.88, 0.0, 0.52), (0.48, 0.36, 0.38), uv_slate, seed=7.2, rot_z_three_deg=24, px_per_m=38.0)
    add_craggy_rock_mass(bm, (1.02, 0.0, 0.24), (0.46, 0.42, 0.42), uv_slate, seed=8.6, rot_z_three_deg=-28, px_per_m=38.0)

    # Woven bamboo ore basket on South-West base (X=-0.62, Z=+0.74) filled with ore chunks
    add_lathe(
        bm,
        (-0.62, 0.0, 0.74),
        [(0.22, 0.0), (0.30, 0.24), (0.32, 0.36), (0.28, 0.36), (0.24, 0.22), (0.0, 0.22)],
        10,
        uv_basket,
        uv_nuggets,
        px_per_m=42.0,
    )
    add_craggy_rock_mass(bm, (-0.62, 0.20, 0.74), (0.22, 0.16, 0.22), uv_nuggets, seed=9.1, px_per_m=44.0)

    # Pickaxe leaning INWARD against the South-East rock shoulder (head fused at exact shaft tip)
    pick_base_t3 = (0.76, 0.0, 0.88)
    pick_h = 1.06
    pick_tilt_x = -12.0
    pick_tilt_z = -10.0
    add_cylinder(
        bm,
        pick_base_t3,
        height=pick_h,
        r_bottom=0.026,
        r_top=0.024,
        segments=6,
        uv_side=uv_handle,
        tilt_x_deg=pick_tilt_x,
        tilt_z_deg=pick_tilt_z,
        px_per_m=40.0,
    )
    pick_rot = Matrix.Rotation(math.radians(pick_tilt_z), 4, "Z") @ Matrix.Rotation(math.radians(pick_tilt_x), 4, "X")
    pick_tip_b = t3(*pick_base_t3) + (pick_rot @ Vector((0.0, 0.0, pick_h - 0.04)))
    uv_layer = _ensure_uv(bm)
    # Build tapered curved iron pickhead aligned strictly in pick_rot frame centered on pick_tip_b
    blade_pts = [
        (-0.27, -0.028, -0.024), (-0.27, 0.028, -0.024), (-0.27, 0.028, 0.006), (-0.27, -0.028, 0.006),
        (-0.08, -0.042, -0.030), (-0.08, 0.042, -0.030), (-0.08, 0.042, 0.040), (-0.08, -0.042, 0.040),
        (0.08, -0.042, -0.030), (0.08, 0.042, -0.030), (0.08, 0.042, 0.040), (0.08, -0.042, 0.040),
        (0.27, -0.024, -0.026), (0.27, 0.024, -0.026), (0.27, 0.024, 0.004), (0.27, -0.024, 0.004),
    ]
    bverts = [bm.verts.new(pick_tip_b + (pick_rot @ Vector(pt))) for pt in blade_pts]
    head_faces = []
    for ring0, ring1 in [(0, 4), (4, 8), (8, 12)]:
        for k in range(4):
            nk = (k + 1) % 4
            head_faces.append(bm.faces.new([bverts[ring0 + k], bverts[ring0 + nk], bverts[ring1 + nk], bverts[ring1 + k]]))
    head_faces.append(bm.faces.new([bverts[3], bverts[2], bverts[1], bverts[0]]))
    head_faces.append(bm.faces.new([bverts[12], bverts[13], bverts[14], bverts[15]]))
    bmesh.ops.recalc_face_normals(bm, faces=head_faces)
    for f in head_faces:
        _project_face_tile_world(f, uv_layer, uv_iron, px_per_m=44.0)

    finalize_and_export_bmesh(bm, "DtdOreVeinOutcrop", mat, MESH_DIR / "dtd_ore_vein_outcrop.glb")


def build_y_thuat_lo_dan() -> None:
    reset_scene()
    mat = create_pixel_material("Mat_DtdYThuatLoDan", "dtd_y_thuat_lo_dan.png")
    bm = bmesh.new()
    uv_bronze = uv_px(0, 0, 128, 128, 256)
    uv_brick = uv_px(128, 0, 256, 64, 256)
    uv_ember = uv_px(128, 64, 192, 128, 256)
    uv_decoction = uv_px(192, 64, 256, 128, 256)
    uv_basket = uv_px(0, 128, 128, 192, 256)
    uv_herbs = uv_px(0, 192, 128, 256, 256)
    uv_jar = uv_px(128, 128, 192, 192, 256)
    uv_teapot = uv_px(192, 128, 256, 192, 256)
    uv_wood = uv_px(128, 192, 256, 256, 256)

    # Low stone/brick hearth base + glowing orange charcoal embers beneath cauldron
    add_cylinder(bm, (-0.18, 0.0, -0.05), 0.14, 0.48, 0.44, 8, uv_brick, uv_brick, px_per_m=40.0)
    add_cylinder(bm, (-0.18, 0.13, -0.05), 0.05, 0.28, 0.24, 8, uv_ember, uv_ember, px_per_m=42.0)

    # Tripod legs of Warm Bronze 3-legged Alchemy Cauldron (Lo Dan)
    for ang_deg in [30, 150, 270]:
        rad = math.radians(ang_deg)
        lx = -0.18 + 0.30 * math.cos(rad)
        lz = -0.05 + 0.30 * math.sin(rad)
        add_cylinder(bm, (lx, 0.14, lz), 0.26, 0.055, 0.048, 8, uv_bronze, uv_bronze, px_per_m=40.0)

    # Main bronze Lo Dan belly + stepped rim + perforated domed lid + gourd finial
    add_lathe(
        bm,
        (-0.18, 0.34, -0.05),
        [
            (0.0, 0.0),
            (0.26, 0.02),
            (0.40, 0.16),
            (0.42, 0.32),
            (0.32, 0.46),
            (0.37, 0.52),
            (0.34, 0.56),
            (0.24, 0.68),
            (0.10, 0.74),
            (0.07, 0.80),
            (0.10, 0.86),
            (0.0, 0.92),
        ],
        14,
        uv_bronze,
        uv_bronze,
        px_per_m=40.0,
    )
    # Two upturned ear handles on cauldron
    for sx in [-0.41, 0.05]:
        add_box(bm, (sx, 0.74, -0.05), (0.09, 0.20, 0.08), uv_bronze, px_per_m=42.0)

    # Low pine apothecary side stand at +X (0.58, 0, -0.04) with simmering teapot & medicine jars
    add_box(bm, (0.58, 0.36, -0.04), (0.76, 0.07, 0.66), uv_wood, px_per_m=40.0)
    for lx in [0.26, 0.90]:
        for lz in [-0.30, 0.22]:
            add_box(bm, (lx, 0.16, lz), (0.07, 0.32, 0.07), uv_wood, px_per_m=40.0)

    # Simmering clay medicine pot on stand (0.44, 0.39, 0.08)
    add_lathe(
        bm,
        (0.44, 0.39, 0.08),
        [(0.0, 0.0), (0.14, 0.02), (0.17, 0.12), (0.12, 0.22), (0.15, 0.24), (0.0, 0.25)],
        10,
        uv_teapot,
        uv_decoction,
        px_per_m=44.0,
    )
    add_box(bm, (0.28, 0.52, 0.08), (0.12, 0.05, 0.05), uv_teapot, rot_z_three_deg=15, px_per_m=44.0)

    # Two warm celadon medicine jars with crimson labels
    for jx, jz, jh in [(0.74, -0.18, 0.26), (0.78, 0.12, 0.20)]:
        add_lathe(
            bm,
            (jx, 0.39, jz),
            [(0.0, 0.0), (0.09, 0.01), (0.11, jh * 0.55), (0.08, jh * 0.88), (0.09, jh), (0.0, jh)],
            10,
            uv_jar,
            uv_wood,
            px_per_m=46.0,
        )

    # Woven bamboo herb basket overflowing with bright green medicinal leaves & crimson goji berries on ground (+0.48, 0, +0.42)
    add_lathe(
        bm,
        (0.48, 0.0, 0.42),
        [(0.18, 0.0), (0.26, 0.14), (0.28, 0.22), (0.24, 0.22), (0.18, 0.10), (0.0, 0.10)],
        10,
        uv_basket,
        uv_herbs,
        px_per_m=44.0,
    )
    add_box(bm, (0.48, 0.20, 0.42), (0.32, 0.12, 0.32), uv_herbs, rot_z_three_deg=22, taper_top=0.62, px_per_m=44.0)

    finalize_and_export_bmesh(bm, "DtdYThuatLoDan", mat, MESH_DIR / "dtd_y_thuat_lo_dan.glb")


def build_doc_thuat_cauldron() -> None:
    reset_scene()
    mat = create_pixel_material("Mat_DtdDocThuatCauldron", "dtd_doc_thuat_cauldron.png")
    bm = bmesh.new()
    uv_iron = uv_px(0, 0, 128, 128, 256)
    uv_brew = uv_px(128, 0, 256, 64, 256)
    uv_coals = uv_px(128, 64, 256, 128, 256)
    uv_gourd = uv_px(0, 128, 128, 192, 256)
    uv_jar_dark = uv_px(0, 192, 128, 256, 256)
    uv_herbs = uv_px(128, 128, 192, 192, 256)
    uv_mortar = uv_px(192, 128, 256, 192, 256)
    uv_wood = uv_px(128, 192, 256, 256, 256)

    # Dark basalt plinth + cold eerie violet-cyan ember bed
    add_cylinder(bm, (-0.18, 0.0, -0.04), 0.12, 0.54, 0.50, 8, uv_mortar, uv_coals, px_per_m=40.0)
    add_cylinder(bm, (-0.18, 0.12, -0.04), 0.04, 0.34, 0.30, 8, uv_coals, uv_coals, px_per_m=42.0)

    # 4 heavy iron squat claw legs supporting broad open Doc Vac (Toxin Cauldron)
    for ang_deg in [45, 135, 225, 315]:
        rad = math.radians(ang_deg)
        lx = -0.18 + 0.36 * math.cos(rad)
        lz = -0.04 + 0.36 * math.sin(rad)
        add_box(bm, (lx, 0.22, lz), (0.12, 0.22, 0.12), uv_iron, rot_z_three_deg=ang_deg, px_per_m=40.0)

    # Open-mouthed dark basalt/iron cauldron brimming with bright green-violet brew!
    add_lathe(
        bm,
        (-0.18, 0.24, -0.04),
        [
            (0.0, 0.0),
            (0.32, 0.02),
            (0.46, 0.20),
            (0.48, 0.38),
            (0.42, 0.54),
            (0.49, 0.62),
            (0.45, 0.64),
            (0.38, 0.52),
            (0.0, 0.52),
        ],
        14,
        uv_iron,
        uv_brew,
        px_per_m=40.0,
    )
    # Visible bubbling emerald-violet toxin pool inside cauldron mouth (stretch_cap so bubbles read clearly!)
    add_cylinder(bm, (-0.18, 0.72, -0.04), 0.07, 0.37, 0.39, 12, uv_brew, uv_brew, px_per_m=44.0, stretch_cap=True)
    # Raised toxic bubble domes inside pool
    for bx, bz, br in [(-0.26, -0.10, 0.06), (-0.06, 0.04, 0.05), (-0.22, 0.12, 0.04)]:
        add_cylinder(bm, (bx, 0.78, bz), 0.05, br, br * 0.4, 8, uv_brew, uv_brew, px_per_m=46.0)

    # Charred dark wood toxin rack on right (+0.58, 0, -0.04)
    add_box(bm, (0.58, 0.38, -0.04), (0.76, 0.07, 0.64), uv_wood, px_per_m=40.0)
    for lx in [0.26, 0.90]:
        for lz in [-0.30, 0.22]:
            add_box(bm, (lx, 0.17, lz), (0.07, 0.34, 0.07), uv_wood, px_per_m=40.0)

    # Crimson-sealed toxin gourds & black jars on rack
    add_lathe(
        bm,
        (0.44, 0.41, -0.14),
        [(0.0, 0.0), (0.11, 0.02), (0.12, 0.14), (0.06, 0.22), (0.09, 0.30), (0.04, 0.38), (0.0, 0.40)],
        10,
        uv_gourd,
        uv_gourd,
        px_per_m=46.0,
    )
    add_lathe(
        bm,
        (0.74, 0.41, 0.08),
        [(0.0, 0.0), (0.10, 0.01), (0.12, 0.18), (0.09, 0.28), (0.0, 0.29)],
        10,
        uv_jar_dark,
        uv_jar_dark,
        px_per_m=46.0,
    )
    # Stained mortar & pestle + dark violet poisonous blooms
    add_lathe(
        bm,
        (0.50, 0.41, 0.14),
        [(0.08, 0.0), (0.13, 0.12), (0.14, 0.16), (0.10, 0.16), (0.0, 0.06)],
        10,
        uv_mortar,
        uv_mortar,
        px_per_m=44.0,
    )
    add_box(bm, (0.48, 0.09, 0.42), (0.34, 0.18, 0.30), uv_herbs, rot_z_three_deg=-15, taper_top=0.68, px_per_m=44.0)

    finalize_and_export_bmesh(bm, "DtdDocThuatCauldron", mat, MESH_DIR / "dtd_doc_thuat_cauldron.glb")


def build_cam_dai_guqin() -> None:
    reset_scene()
    mat = create_pixel_material("Mat_DtdCamDaiGuqin", "dtd_cam_dai_guqin.png")
    bm = bmesh.new()
    uv_rosewood = uv_px(0, 0, 128, 128, 256)
    uv_guqin = uv_px(128, 0, 256, 128, 256)
    uv_rattan = uv_px(0, 128, 128, 224, 256)
    uv_tassel = uv_px(0, 224, 128, 256, 256)
    uv_bronze = uv_px(128, 128, 256, 192, 256)
    uv_ash = uv_px(128, 192, 256, 256, 256)

    # Rosewood Zither Table (Cam An) at origin, top surface Y = 0.78m
    add_box(bm, (0.0, 0.75, 0.0), (1.68, 0.06, 0.64), uv_rosewood, px_per_m=40.0)
    # Apron rails
    add_box(bm, (0.0, 0.68, 0.25), (1.50, 0.09, 0.05), uv_rosewood, px_per_m=40.0)
    add_box(bm, (0.0, 0.68, -0.25), (1.50, 0.09, 0.05), uv_rosewood, px_per_m=40.0)
    # Four Ming horse-hoof legs
    for lx in [-0.74, 0.74]:
        for lz in [-0.24, 0.24]:
            add_box(bm, (lx, 0.36, lz), (0.08, 0.72, 0.08), uv_rosewood, px_per_m=40.0)
        # Side end stretchers
        add_box(bm, (lx, 0.18, 0.0), (0.05, 0.05, 0.48), uv_rosewood, px_per_m=40.0)

    # 3D 7-String Co Cam (Guqin) resting on tabletop Y = 0.78..0.85m
    add_box(bm, (-0.10, 0.815, 0.03), (1.28, 0.07, 0.22), uv_guqin, taper_top=0.88, px_per_m=44.0, stretch_top=True)
    # Raised jade bridge & dragon-gum tail nut + 7 raised 3D gold-silk string ribs!
    add_box(bm, (-0.64, 0.86, 0.03), (0.04, 0.025, 0.18), uv_guqin, px_per_m=42.0)
    add_box(bm, (0.44, 0.855, 0.03), (0.03, 0.02, 0.16), uv_guqin, px_per_m=42.0)
    for si in range(7):
        sz = -0.045 + si * 0.025
        add_box(bm, (-0.10, 0.875, sz), (1.06, 0.012, 0.012), uv_bronze, px_per_m=40.0)
    # Decorative crimson tassel hanging slightly off West table edge
    add_box(bm, (-0.76, 0.74, 0.03), (0.06, 0.18, 0.05), uv_tassel, px_per_m=42.0)

    # Tripod bronze incense burner at East corner (+0.68, 0.78, -0.15)
    add_lathe(
        bm,
        (0.68, 0.78, -0.15),
        [(0.0, 0.0), (0.05, 0.02), (0.08, 0.08), (0.06, 0.14), (0.08, 0.16), (0.0, 0.14)],
        8,
        uv_bronze,
        uv_ash,
        px_per_m=44.0,
    )

    # Matching Rosewood Stool strictly NORTH (-Z = -0.68) of table, seat top Y = 0.48m!
    sx_c, sz_c = 0.0, -0.68
    add_box(bm, (sx_c, 0.45, sz_c), (0.46, 0.06, 0.38), uv_rattan, px_per_m=44.0)
    for lx in [sx_c - 0.18, sx_c + 0.18]:
        for lz in [sz_c - 0.14, sz_c + 0.14]:
            add_box(bm, (lx, 0.21, lz), (0.06, 0.42, 0.06), uv_rosewood, px_per_m=40.0)
    add_box(bm, (sx_c, 0.14, sz_c - 0.14), (0.36, 0.04, 0.04), uv_rosewood, px_per_m=40.0)
    add_box(bm, (sx_c, 0.14, sz_c + 0.14), (0.36, 0.04, 0.04), uv_rosewood, px_per_m=40.0)

    finalize_and_export_bmesh(bm, "DtdCamDaiGuqin", mat, MESH_DIR / "dtd_cam_dai_guqin.glb")


def build_ky_ban_table() -> None:
    reset_scene()
    mat = create_pixel_material("Mat_DtdKyBanTable", "dtd_ky_ban_table.png")
    bm = bmesh.new()
    uv_stone = uv_px(0, 0, 128, 128, 256)
    uv_board = uv_px(128, 0, 256, 128, 256)
    uv_bowl_b = uv_px(0, 128, 64, 192, 256)
    uv_bowl_w = uv_px(64, 128, 128, 192, 256)
    uv_stool_top = uv_px(128, 128, 256, 256, 256)

    # Fluted Carved Stone Pedestal & Go Table Top (Y = 0.68m) — ZERO meditation dais!
    add_box(bm, (0.0, 0.05, 0.0), (0.64, 0.10, 0.64), uv_stone, taper_top=0.88, px_per_m=40.0)
    add_cylinder(bm, (0.0, 0.10, 0.0), 0.50, 0.22, 0.26, 8, uv_stone, uv_stone, px_per_m=40.0)
    add_box(bm, (0.0, 0.64, 0.0), (0.94, 0.08, 0.94), uv_stone, px_per_m=40.0)
    # Warm golden-kaya 15x15 Go board slab centered atop stone table (Y = 0.68..0.72m)
    add_box(bm, (0.0, 0.70, 0.0), (0.64, 0.04, 0.64), uv_board, px_per_m=42.0, stretch_top=True)

    # Black & White Go Stone Bowls placed cleanly on North/South table corners
    add_lathe(
        bm,
        (-0.34, 0.68, -0.34),
        [(0.0, 0.0), (0.07, 0.01), (0.10, 0.06), (0.08, 0.10), (0.0, 0.09)],
        10,
        uv_bowl_b,
        uv_bowl_b,
        px_per_m=44.0,
    )
    add_lathe(
        bm,
        (0.34, 0.68, 0.34),
        [(0.0, 0.0), (0.07, 0.01), (0.10, 0.06), (0.08, 0.10), (0.0, 0.09)],
        10,
        uv_bowl_w,
        uv_bowl_w,
        px_per_m=44.0,
    )

    # Two carved Stone Drum Stools at West (-0.76, 0, 0) & East (+0.76, 0, 0), top Y = 0.51m
    for sx in [-0.76, 0.76]:
        add_lathe(
            bm,
            (sx, 0.0, 0.0),
            [(0.18, 0.0), (0.23, 0.24), (0.22, 0.45), (0.20, 0.51), (0.0, 0.51)],
            10,
            uv_stone,
            uv_stool_top,
            px_per_m=40.0,
        )

    finalize_and_export_bmesh(bm, "DtdKyBanTable", mat, MESH_DIR / "dtd_ky_ban_table.glb")


def build_noi_cong_dais() -> None:
    reset_scene()
    mat = create_pixel_material("Mat_DtdNoiCongDais", "dtd_noi_cong_dais.png")
    bm = bmesh.new()
    uv_stone = uv_px(0, 0, 128, 128, 256)
    uv_cushion = uv_px(128, 0, 256, 128, 256)
    uv_bronze = uv_px(0, 128, 128, 192, 256)
    uv_ash = uv_px(0, 192, 128, 256, 256)
    uv_lantern = uv_px(128, 128, 256, 256, 256)

    # Stepped octagonal Song bluestone Meditation Dais (0.18m high) — ZERO Go table!
    add_cylinder(bm, (0.0, 0.0, 0.0), 0.10, 0.96, 0.92, 8, uv_stone, uv_stone, px_per_m=38.0)
    add_cylinder(bm, (0.0, 0.10, 0.0), 0.08, 0.84, 0.82, 8, uv_stone, uv_stone, px_per_m=38.0)

    # Centered Golden Woven Bo Doan Meditation Cushion (top Y = 0.27m)
    add_cylinder(bm, (0.0, 0.18, 0.0), 0.08, 0.37, 0.35, 12, uv_cushion, uv_cushion, px_per_m=44.0, stretch_cap=True)
    add_cylinder(bm, (0.0, 0.26, 0.0), 0.02, 0.35, 0.28, 12, uv_cushion, uv_cushion, px_per_m=44.0, stretch_cap=True)

    # Standing Tripod Bronze Incense Burner on North-East edge (+0.58, 0.18, -0.44)
    add_cylinder(bm, (0.58, 0.18, -0.44), 0.18, 0.15, 0.13, 8, uv_stone, uv_stone, px_per_m=40.0)
    add_lathe(
        bm,
        (0.58, 0.36, -0.44),
        [(0.0, 0.0), (0.09, 0.03), (0.14, 0.11), (0.11, 0.18), (0.15, 0.21), (0.0, 0.19)],
        10,
        uv_bronze,
        uv_ash,
        px_per_m=44.0,
    )

    # Low stone garden lamp at North-West edge (-0.58, 0.18, -0.44)
    add_box(bm, (-0.58, 0.30, -0.44), (0.24, 0.24, 0.24), uv_stone, px_per_m=40.0)
    add_box(bm, (-0.58, 0.50, -0.44), (0.18, 0.18, 0.18), uv_lantern, px_per_m=44.0)
    add_box(bm, (-0.58, 0.63, -0.44), (0.28, 0.08, 0.28), uv_stone, taper_top=0.45, px_per_m=40.0)

    finalize_and_export_bmesh(bm, "DtdNoiCongDais", mat, MESH_DIR / "dtd_noi_cong_dais.glb")


def build_doc_sach_desk() -> None:
    reset_scene()
    mat = create_pixel_material("Mat_DtdDocSachDesk", "dtd_doc_sach_desk.png")
    bm = bmesh.new()
    uv_wood = uv_px(0, 0, 128, 128, 256)
    uv_pages = uv_px(128, 0, 192, 128, 256)
    uv_cover = uv_px(192, 0, 256, 128, 256)
    uv_scrolls = uv_px(0, 128, 128, 228, 256)
    uv_parchment = uv_px(0, 228, 128, 256, 256)
    uv_pot = uv_px(128, 128, 192, 256, 256)
    uv_ink = uv_px(192, 128, 256, 192, 256)
    uv_lamp = uv_px(192, 192, 256, 256, 256)

    # Low Scholar's Study Desk (Thu An) centered at (0,0,0), top Y = 0.68m
    add_box(bm, (0.0, 0.65, 0.0), (1.38, 0.06, 0.62), uv_wood, px_per_m=40.0)
    add_box(bm, (0.0, 0.59, 0.24), (1.22, 0.08, 0.05), uv_wood, px_per_m=40.0)
    for lx in [-0.60, 0.60]:
        for lz in [-0.23, 0.23]:
            add_box(bm, (lx, 0.31, lz), (0.07, 0.62, 0.07), uv_wood, px_per_m=40.0)
        add_box(bm, (lx, 0.16, 0.0), (0.05, 0.05, 0.44), uv_wood, px_per_m=40.0)

    # Open Wuxia Manual on tabletop + stacked bound books + celadon brush pot + brass oil lamp
    add_box(bm, (-0.06, 0.70, 0.04), (0.42, 0.04, 0.30), uv_pages, rot_z_three_deg=-5, px_per_m=48.0, stretch_top=True)
    add_box(bm, (-0.48, 0.72, -0.06), (0.24, 0.08, 0.18), uv_cover, rot_z_three_deg=8, px_per_m=46.0)
    add_box(bm, (-0.48, 0.79, -0.06), (0.22, 0.05, 0.16), uv_cover, rot_z_three_deg=-6, px_per_m=46.0)
    add_cylinder(bm, (0.36, 0.68, -0.14), 0.16, 0.055, 0.06, 8, uv_pot, uv_pot, px_per_m=44.0)
    add_box(bm, (0.22, 0.695, 0.06), (0.14, 0.03, 0.10), uv_ink, px_per_m=44.0)
    add_cylinder(bm, (0.52, 0.68, 0.12), 0.16, 0.06, 0.04, 8, uv_lamp, uv_lamp, px_per_m=46.0)

    # Wooden Stool strictly NORTH (-Z = -0.64) of desk, seat top Y = 0.44m
    sx_c, sz_c = 0.0, -0.64
    add_box(bm, (sx_c, 0.41, sz_c), (0.44, 0.06, 0.36), uv_wood, px_per_m=40.0)
    for lx in [sx_c - 0.17, sx_c + 0.17]:
        for lz in [sz_c - 0.13, sz_c + 0.13]:
            add_box(bm, (lx, 0.19, lz), (0.06, 0.38, 0.06), uv_wood, px_per_m=40.0)

    # Rustic Wooden Scroll Rack tucked beside desk (+1.02, 0, -0.45) — keeps north stool approach open
    rx, rz = 1.02, -0.45
    for lx in [rx - 0.28, rx + 0.28]:
        for lz in [rz - 0.15, rz + 0.15]:
            add_box(bm, (lx, 0.64, lz), (0.06, 1.28, 0.06), uv_wood, px_per_m=40.0)
    for sy in [0.22, 0.60, 0.98]:
        add_box(bm, (rx, sy, rz), (0.60, 0.04, 0.34), uv_wood, px_per_m=40.0)
    # Rolled silk scrolls on shelves
    for sy_base, ox, col_uv in [(0.24, -0.14, uv_scrolls), (0.24, 0.08, uv_parchment), (0.62, -0.08, uv_scrolls), (1.00, 0.02, uv_cover)]:
        add_cylinder(bm, (rx + ox, sy_base + 0.05, rz - 0.12), 0.24, 0.045, 0.045, 8, col_uv, uv_parchment, tilt_x_deg=90, px_per_m=44.0)

    finalize_and_export_bmesh(bm, "DtdDocSachDesk", mat, MESH_DIR / "dtd_doc_sach_desk.glb")


def build_nhan_nhi_frame() -> None:
    reset_scene()
    mat = create_pixel_material("Mat_DtdNhanNhiFrame", "dtd_nhan_nhi_frame.png")
    bm = bmesh.new()
    uv_wood = uv_px(0, 0, 128, 64, 256)
    uv_shingle = uv_px(0, 64, 128, 128, 256)
    uv_bamboo = uv_px(128, 0, 256, 128, 256)
    uv_bronze = uv_px(0, 128, 128, 192, 256)
    uv_tassel = uv_px(0, 192, 128, 256, 256)
    uv_stone = uv_px(128, 128, 256, 192, 256)
    uv_ash = uv_px(192, 192, 256, 256, 256)

    # Stepped stone post plinths flanking open Tori wind-chime frame
    for px in [-0.95, 0.95]:
        add_box(bm, (px, 0.14, 0.0), (0.36, 0.28, 0.36), uv_stone, taper_top=0.84, px_per_m=40.0)
        add_cylinder(bm, (px, 0.28, 0.0), 1.98, 0.09, 0.08, 8, uv_bamboo, uv_wood, px_per_m=40.0)

    # Timber lower & upper crossbeams + pitched shingle roof beam cap
    add_box(bm, (0.0, 2.02, 0.0), (2.26, 0.12, 0.16), uv_wood, px_per_m=40.0)
    add_box(bm, (0.0, 2.26, 0.0), (2.38, 0.14, 0.18), uv_wood, px_per_m=40.0)
    add_box(bm, (0.0, 2.40, 0.0), (2.52, 0.16, 0.42), uv_shingle, taper_top=0.68, px_per_m=40.0)

    # 3 Suspended Bronze Wind Chimes (Khanh Dong) hanging by crimson silk cords
    for cx, bell_y in [(-0.52, 1.56), (0.0, 1.62), (0.52, 1.56)]:
        # Upper silk cord attaching bell strictly to upper beam
        add_cylinder(bm, (cx, bell_y + 0.18, 0.0), 2.02 - (bell_y + 0.18), 0.016, 0.016, 6, uv_tassel, uv_tassel, px_per_m=42.0)
        # Flared bronze chime dome
        add_lathe(
            bm,
            (cx, bell_y, 0.0),
            [(0.11, 0.0), (0.08, 0.10), (0.07, 0.20), (0.03, 0.24), (0.0, 0.24)],
            10,
            uv_bronze,
            uv_bronze,
            px_per_m=46.0,
        )
        # Hanging crimson silk wind-catcher ribbon below bell
        add_box(bm, (cx, bell_y - 0.14, 0.0), (0.05, 0.24, 0.025), uv_tassel, px_per_m=44.0)

    # Tall carved stone incense pedestal on right (+0.78, 0, +0.32)
    add_box(bm, (0.78, 0.44, 0.32), (0.34, 0.88, 0.34), uv_stone, taper_top=0.86, px_per_m=40.0)
    add_lathe(bm, (0.78, 0.88, 0.32), [(0.0, 0.0), (0.10, 0.04), (0.11, 0.12), (0.0, 0.12)], 8, uv_bronze, uv_ash, px_per_m=44.0)

    # Flat listening meditation stone at South front (0.0, 0, +0.44), top Y = 0.14m
    add_cylinder(bm, (0.0, 0.0, 0.44), 0.14, 0.40, 0.36, 10, uv_stone, uv_stone, px_per_m=40.0)

    finalize_and_export_bmesh(bm, "DtdNhanNhiFrame", mat, MESH_DIR / "dtd_nhan_nhi_frame.glb")


def build_spring_flora_card(
    mesh_name: str,
    tex_name: str,
    width_m: float,
    height_m: float,
) -> None:
    reset_scene()
    mat = create_pixel_material(f"Mat_{mesh_name}", tex_name, is_alpha_cutout=True)
    bm = bmesh.new()
    uv_layer = _ensure_uv(bm)

    # 3 crossed cards at 0, 60, 120 deg sampling distinct 64x64 quadrants (no overlap bleeding)
    quads = [
        uv_px(0, 0, 64, 64, 128),
        uv_px(64, 0, 128, 64, 128),
        uv_px(0, 64, 64, 128, 128),
    ]
    hw = width_m * 0.5
    for idx, (u0, v0, u1, v1) in enumerate(quads):
        ang = math.radians(idx * 60.0 + 18.0)
        ca, sa = math.cos(ang), math.sin(ang)
        # Slight outward lean on bottom vs top for fuller 3D silhouette from high camera
        p0 = Vector((-hw * ca, -hw * sa, 0.0))
        p1 = Vector((hw * ca, hw * sa, 0.0))
        p2 = Vector((hw * ca, hw * sa, height_m))
        p3 = Vector((-hw * ca, -hw * sa, height_m))
        verts = [bm.verts.new(p) for p in (p0, p1, p2, p3)]
        f = bm.faces.new(verts)
        for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
            loop[uv_layer].uv = uv

    finalize_and_export_bmesh(bm, mesh_name, mat, MESH_DIR / f"{mesh_name}.glb")


def build_ws_south_flora_card(
    mesh_name: str,
    tex_name: str,
    uv_box_px: tuple[int, int, int, int],
    width_m: float,
    height_m: float,
    normal_t3: tuple[float, float, float],
    curve_z_m: float = 0.014,
    tex_size: int = 128,
) -> None:
    """Build a flat south-facing WS-style planar flora card grounded at minY=0.0 with upward-tilted normals."""
    reset_scene()
    mat = create_pixel_material(f"Mat_{mesh_name}", tex_name, is_alpha_cutout=True)
    bm = bmesh.new()
    uv_layer = _ensure_uv(bm)

    x0_px, y0_px, x1_px, y1_px = uv_box_px
    u0 = x0_px / tex_size
    u1 = x1_px / tex_size
    v_bot = 1.0 - y1_px / tex_size
    v_top = 1.0 - y0_px / tex_size
    v_mid = 0.5 * (v_bot + v_top)

    hw = width_m * 0.5
    hm = height_m * 0.5
    b0 = bm.verts.new(t3(-hw, 0.0, 0.0))
    b1 = bm.verts.new(t3(hw, 0.0, 0.0))
    m0 = bm.verts.new(t3(-hw, hm, curve_z_m))
    m1 = bm.verts.new(t3(hw, hm, curve_z_m))
    t0 = bm.verts.new(t3(-hw, height_m, 0.0))
    t1 = bm.verts.new(t3(hw, height_m, 0.0))

    f_bot = bm.faces.new((b0, b1, m1, m0))
    for loop, uv in zip(f_bot.loops, [(u0, v_bot), (u1, v_bot), (u1, v_mid), (u0, v_mid)]):
        loop[uv_layer].uv = uv

    f_top = bm.faces.new((m0, m1, t1, t0))
    for loop, uv in zip(f_top.loops, [(u0, v_mid), (u1, v_mid), (u1, v_top), (u0, v_top)]):
        loop[uv_layer].uv = uv

    finalize_and_export_bmesh(
        bm,
        mesh_name,
        mat,
        MESH_DIR / f"{mesh_name}.glb",
        custom_normal_t3=normal_t3,
    )


def build_ws_petal_ground_quad() -> None:
    """Rebuild dtd_petal_ground.glb as a flat ground quad (nrmY=1.0, minY=0.0) with tight 18C petal UVs."""
    reset_scene()
    mat = create_pixel_material("Mat_dtd_petal_ground", "dtd_petal_ground.png", is_alpha_cutout=True)
    bm = bmesh.new()
    uv_layer = _ensure_uv(bm)

    # Tight bbox [8, 10, 120, 118] on 128x128 -> glTF UVs [0.0625..0.9375, 0.0781..0.9219] onto 2.15m x 2.08m
    u0 = 8 / 128.0
    u1 = 120 / 128.0
    v_top = 1.0 - 10 / 128.0
    v_bot = 1.0 - 118 / 128.0
    hw = 2.15 * 0.5
    hd = 2.08 * 0.5

    sw = bm.verts.new(t3(-hw, 0.0, hd))
    se = bm.verts.new(t3(hw, 0.0, hd))
    ne = bm.verts.new(t3(hw, 0.0, -hd))
    nw = bm.verts.new(t3(-hw, 0.0, -hd))

    f = bm.faces.new((sw, se, ne, nw))
    for loop, uv in zip(f.loops, [(u0, v_bot), (u1, v_bot), (u1, v_top), (u0, v_top)]):
        loop[uv_layer].uv = uv

    finalize_and_export_bmesh(
        bm,
        "dtd_petal_ground",
        mat,
        MESH_DIR / "dtd_petal_ground.glb",
        custom_normal_t3=(0.0, 1.0, 0.0),
    )


def build_ws_flora_18c_meshes() -> None:
    """Rebuild the 6 approved 18C WS-style flora GLBs with flat south-facing cards / ground quad."""
    specs = (
        ("dtd_grass_tuft", "dtd_grass_tuft.png", (34, 106, 92, 128), 1.38, 0.52, (0.0, 0.96, 0.28), 0.014),
        ("dtd_wildflower_tuft", "dtd_wildflower_tuft.png", (2, 42, 60, 62), 1.38, 0.50, (0.0, 0.72, 0.69), 0.014),
        ("dtd_spring_rapeseed_patch", "dtd_spring_rapeseed_patch.png", (4, 30, 58, 62), 1.32, 0.74, (0.0, 0.72, 0.69), 0.018),
        ("dtd_azalea_shrub", "dtd_azalea_shrub.png", (4, 30, 58, 62), 1.32, 0.72, (0.0, 0.72, 0.69), 0.018),
        ("cm_wildflower_reed_a", "flora_wildflower.png", (32, 96, 96, 124), 1.20, 0.52, (0.0, 0.72, 0.69), 0.014),
    )
    for mesh_name, tex_name, uv_box, w_m, h_m, nrm, curve_z in specs:
        build_ws_south_flora_card(mesh_name, tex_name, uv_box, w_m, h_m, nrm, curve_z_m=curve_z)
        print(f"[ws_flora_18c] Built {mesh_name}.glb ({w_m:.2f}x{h_m:.2f}m, uv={uv_box})")
    build_ws_petal_ground_quad()
    print("[ws_flora_18c] Built dtd_petal_ground.glb (2.15x2.08m, uv=(8, 10, 120, 118))")


def update_kit_manifest() -> None:
    if not MANIFEST_PATH.exists():
        return
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    tex_by_name = {t["name"]: t for t in manifest.get("textures", []) if isinstance(t, dict) and "name" in t}
    mesh_by_name = {m["name"]: m for m in manifest.get("meshes", []) if isinstance(m, dict) and "name" in m}

    import struct
    for p in sorted(TEX_DIR.glob("*.png")):
        # Minimal PNG IHDR read (avoid PIL dependency in Blender python)
        hdr = p.read_bytes()[:32]
        w, h = struct.unpack_from(">II", hdr, 16)
        ctype = hdr[25]
        mode = "RGBA" if ctype == 6 else "RGB"
        tex_by_name[p.name] = {
            "name": p.name,
            "path": f"textures/{p.name}",
            "dims_px": [w, h],
            "mode": mode,
            "category": "flora" if p.name.startswith(("dtd_azalea", "dtd_spring_", "dtd_tall_grass", "dtd_wildflower", "dtd_ws_grass", "flora_")) else "atlas",
            "file_kb": round(p.stat().st_size / 1024.0, 2),
            "reusable_12maps": True,
        }

    for p in sorted(MESH_DIR.glob("*.glb")):
        raw = p.read_bytes()
        jlen = struct.unpack_from("<I", raw, 12)[0]
        g = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
        accs = g.get("accessors", [])
        mins, maxs = [1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]
        tris = 0
        for mesh in g.get("meshes", []):
            for prim in mesh.get("primitives", []):
                pa = accs[prim["attributes"]["POSITION"]]
                for i in range(3):
                    mins[i] = min(mins[i], pa["min"][i])
                    maxs[i] = max(maxs[i], pa["max"][i])
                idx_acc = prim.get("indices")
                if idx_acc is not None:
                    tris += accs[idx_acc]["count"] // 3
                else:
                    tris += pa["count"] // 3
        dims = [round(maxs[i] - mins[i], 3) for i in range(3)]
        existing = mesh_by_name.get(p.name, {})
        mesh_by_name[p.name] = {
            "name": p.name,
            "path": f"meshes/{p.name}",
            "category": existing.get("category", "prop_or_flora"),
            "tris": tris,
            "dims_m": dims,
            "minY": round(mins[1], 3),
            "file_kb": round(p.stat().st_size / 1024.0, 2),
            "reusable_12maps": True,
        }

    manifest["textures"] = sorted(tex_by_name.values(), key=lambda x: x["name"])
    manifest["meshes"] = sorted(mesh_by_name.values(), key=lambda x: x["name"])
    if isinstance(manifest.get("summary"), dict):
        manifest["summary"]["texturesCount"] = len(manifest["textures"])
        manifest["summary"]["meshesCount"] = len(manifest["meshes"])
        manifest["summary"]["totalTris"] = sum(int(m.get("tris", 0)) for m in manifest["meshes"])
        manifest["summary"]["totalMeshKB"] = round(sum(float(m.get("file_kb", 0.0)) for m in manifest["meshes"]), 2)
        manifest["summary"]["totalTextureKB"] = round(sum(float(t.get("file_kb", 0.0)) for t in manifest["textures"]), 2)
        manifest["summary"]["reusableMeshesCount"] = sum(1 for m in manifest["meshes"] if m.get("reusable_12maps"))
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"[kit_manifest] Updated textures={len(manifest['textures'])}, meshes={len(manifest['meshes'])}")


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    if "--ws-flora-18c" in argv:
        build_ws_flora_18c_meshes()
        update_kit_manifest()
        print("[build_dtd_wave1_meshes] Built 18C WS flora GLBs cleanly.")
        return
    run_legacy_props = "--legacy-wave1-props" in argv
    strip_boulder_moss_caps()
    if run_legacy_props:
        split_martial_training_props()
    build_fishing_ledge()
    build_ore_vein_outcrop()
    build_y_thuat_lo_dan()
    build_doc_thuat_cauldron()
    build_cam_dai_guqin()
    build_ky_ban_table()
    if run_legacy_props:
        build_noi_cong_dais()
        build_doc_sach_desk()
        build_nhan_nhi_frame()
    build_ws_flora_18c_meshes()
    build_spring_flora_card("dtd_tall_grass_plume", "dtd_tall_grass_plume.png", 1.24, 1.04)
    update_kit_manifest()
    print("[build_dtd_wave1_meshes] Built Wave 1 GLBs cleanly (legacy_props=%s)." % run_legacy_props)


if __name__ == "__main__":
    main()
