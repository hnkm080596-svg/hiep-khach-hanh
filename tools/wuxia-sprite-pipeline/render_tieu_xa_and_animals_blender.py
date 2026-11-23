"""Blender 5.2 EEVEE renderer for:
1) Animated Convoy Cart (Tieu Xa) from intact ed_n01 (wooden_cart_03 + cargo box + 2 upright flag_LOD01)
   with separated rotating spoked wheels, suspension bounce, and waving flags across 8 directions (512px -> 256px).
2) Animal species audit renders for be0104 & be0107 (HD + 256px Level B reference).
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from render_modular_blender import (  # noqa: E402
    build_pbr_material,
    import_clean_gltf,
    setup_scene,
)
from wuxia_pipeline.constants import (  # noqa: E402
    CAM_PITCH_DEG,
    CAM_TARGET_Z,
    DIRECTION_YAW_DEG,
    ORTHO_SCALE,
    load_pipeline_config,
    resolve_directions,
    unitypy_obj_to_gltf_xyz,
)

TIEU_XA_ORTHO_SCALE = ORTHO_SCALE * 2.0  # 5.90m keeps exact 43.39 px/m Level B texel density at 256px
TIEU_XA_CAM_Z = 1.35
TIEU_XA_RAW_RES = 512

BE0104_GLB = Path(
    r"E:\tutienidle\art-output\asset-vault-pilot-20261118\runs\unity-runtime-001\out\be0104\model.glb"
)
BE0107_GLB = Path(
    r"E:\tutienidle\art-output\asset-vault-pilot-20261118\runs\unity-runtime-001\out\be0107\model.glb"
)


def _parse_obj_arrays(obj_path: Path) -> tuple[list[tuple[float, float, float]], list[tuple[float, float]], list[tuple[int, int, int]], list[tuple[int, int, int]]]:
    verts: list[tuple[float, float, float]] = []
    uvs: list[tuple[float, float]] = []
    tri_pos: list[tuple[int, int, int]] = []
    tri_uv: list[tuple[int, int, int]] = []
    for line in obj_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        if line.startswith("v "):
            _, x, y, z = line.split()[:4]
            verts.append(unitypy_obj_to_gltf_xyz(float(x), float(y), float(z)))
        elif line.startswith("vt "):
            parts = line.split()
            uvs.append((float(parts[1]), float(parts[2])))
        elif line.startswith("f "):
            toks = line.split()[1:]
            p_idxs: list[int] = []
            t_idxs: list[int] = []
            for tok in toks:
                seg = tok.split("/")
                p_idxs.append(int(seg[0]) - 1)
                t_idxs.append(int(seg[1]) - 1 if len(seg) > 1 and seg[1] else -1)
            for i in range(1, len(p_idxs) - 1):
                tri_pos.append((p_idxs[0], p_idxs[i], p_idxs[i + 1]))
                tri_uv.append((t_idxs[0], t_idxs[i], t_idxs[i + 1]))
    return verts, uvs, tri_pos, tri_uv


def _create_mesh_object(
    name: str,
    verts: list[tuple[float, float, float]],
    uvs: list[tuple[float, float]],
    tri_pos: list[tuple[int, int, int]],
    tri_uv: list[tuple[int, int, int]],
    mat: Any,
    recalc_normals: bool = False,
) -> Any:
    # Remap to compact vertex subset referenced by tri_pos
    used_map: dict[int, int] = {}
    compact_verts: list[tuple[float, float, float]] = []
    compact_tris: list[tuple[int, int, int]] = []
    for a, b, c in tri_pos:
        mapped = []
        for idx in (a, b, c):
            if idx not in used_map:
                used_map[idx] = len(compact_verts)
                compact_verts.append(verts[idx])
            mapped.append(used_map[idx])
        compact_tris.append((mapped[0], mapped[1], mapped[2]))

    mesh = bpy.data.meshes.new(name + "_mesh")
    mesh.from_pydata(compact_verts, [], compact_tris)
    if uvs and tri_uv:
        uv_layer = mesh.uv_layers.new(name="UVMap")
        for poly_idx, poly in enumerate(mesh.polygons):
            poly.use_smooth = True
            t_idx = tri_uv[poly_idx]
            for corner_i, loop_idx in enumerate(poly.loop_indices):
                ti = t_idx[corner_i]
                if 0 <= ti < len(uvs):
                    uv_layer.data[loop_idx].uv = uvs[ti]
    else:
        for poly in mesh.polygons:
            poly.use_smooth = True

    if recalc_normals:
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()

    mesh.update()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _partition_cart_and_wheels(
    obj_path: Path,
) -> tuple[
    list[tuple[float, float, float]],
    list[tuple[float, float]],
    dict[str, tuple[list[tuple[int, int, int]], list[tuple[int, int, int]]]],
    dict[str, tuple[float, float, float]],
]:
    """Separate wooden_cart_03 into body, wheel_left (+Y), and wheel_right (-Y) by welded parts."""
    verts, uvs, tri_pos, tri_uv = _parse_obj_arrays(obj_path)
    V = np.array(verts, dtype=np.float64)

    vkey = [tuple(np.round(v, 3)) for v in V]
    k2id: dict[tuple[float, float, float], int] = {}
    vid_to_k: list[int] = []
    for k in vkey:
        if k not in k2id:
            k2id[k] = len(k2id)
        vid_to_k.append(k2id[k])

    parent = list(range(len(k2id)))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for a, b, c in tri_pos:
        ra = find(vid_to_k[a])
        for v in (b, c):
            rv = find(vid_to_k[v])
            if rv != ra:
                parent[rv] = ra

    comps: dict[int, list[int]] = defaultdict(list)
    for vi, k in enumerate(vid_to_k):
        comps[find(k)].append(vi)

    part_by_comp: dict[int, str] = {}
    wheel_verts: dict[str, list[int]] = {"wheel_left": [], "wheel_right": []}

    for cid, idxs in comps.items():
        sub = V[idxs]
        mn, mx = sub.min(axis=0), sub.max(axis=0)
        ct = (mn + mx) / 2.0
        if abs(ct[0] - 0.048) < 0.25 and abs(ct[2] + 0.19) < 0.25:
            if ct[1] > 0.85:
                part_by_comp[cid] = "wheel_left"
                wheel_verts["wheel_left"].extend(idxs)
                continue
            if ct[1] < -0.85:
                part_by_comp[cid] = "wheel_right"
                wheel_verts["wheel_right"].extend(idxs)
                continue
        part_by_comp[cid] = "cart_body"

    if not wheel_verts["wheel_left"] or not wheel_verts["wheel_right"]:
        raise RuntimeError("Failed to locate left and right wheel components on wooden_cart_03")

    pivots: dict[str, tuple[float, float, float]] = {}
    for wkey in ("wheel_left", "wheel_right"):
        sub = V[wheel_verts[wkey]]
        ct = (sub.min(axis=0) + sub.max(axis=0)) / 2.0
        pivots[wkey] = (float(ct[0]), float(ct[1]), float(ct[2]))

    buckets: dict[str, tuple[list[tuple[int, int, int]], list[tuple[int, int, int]]]] = {
        "cart_body": ([], []),
        "wheel_left": ([], []),
        "wheel_right": ([], []),
    }
    for fp, fu in zip(tri_pos, tri_uv):
        tag = part_by_comp[find(vid_to_k[fp[0]])]
        buckets[tag][0].append(fp)
        buckets[tag][1].append(fu)

    return verts, uvs, buckets, pivots


def _build_flag_material(info: dict[str, Any], image_cache: dict[tuple[str, str], Any]) -> Any:
    mat = bpy.data.materials.new("Mat_TieuXaFlag")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_alb = nt.nodes.new("ShaderNodeTexImage")
    tex_alb.image = bpy.data.images.load(info["albedo"], check_existing=True)
    tex_alb.image.colorspace_settings.name = "sRGB"
    tex_alb.interpolation = "Cubic"
    nt.links.new(tex_alb.outputs["Color"], bsdf.inputs["Base Color"])

    tex_nrm = nt.nodes.new("ShaderNodeTexImage")
    tex_nrm.image = bpy.data.images.load(info["normal"], check_existing=True)
    tex_nrm.image.colorspace_settings.name = "Non-Color"
    tex_nrm.interpolation = "Cubic"
    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.space = "TANGENT"
    nt.links.new(tex_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])

    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.72
    if info.get("alpha_mode") == "CUTOUT":
        gt = nt.nodes.new("ShaderNodeMath")
        gt.operation = "GREATER_THAN"
        gt.inputs[1].default_value = 0.42
        nt.links.new(tex_alb.outputs["Alpha"], gt.inputs[0])
        nt.links.new(gt.outputs["Value"], bsdf.inputs["Alpha"])
    mat.use_backface_culling = False
    return mat


def render_tieu_xa(
    work_dir: Path,
    directions: tuple[str, ...],
    samples: int,
) -> None:
    idx_path = work_dir / "_tieu_xa" / "tieu-xa-index.json"
    tidx = json.loads(idx_path.read_text(encoding="utf-8"))

    scene = setup_scene(
        res_px=TIEU_XA_RAW_RES,
        samples=samples,
        ortho_scale=TIEU_XA_ORTHO_SCALE,
        cam_pitch_deg=CAM_PITCH_DEG,
        cam_target_z=TIEU_XA_CAM_Z,
    )

    image_cache: dict[tuple[str, str], Any] = {}
    mat_cart = bpy.data.materials.new("Mat_CartBody")
    build_pbr_material(mat_cart, tidx["materials"]["cart_body"], image_cache)
    mat_box = bpy.data.materials.new("Mat_CartBox")
    build_pbr_material(mat_box, tidx["materials"]["cart_box"], image_cache)
    mat_flag = _build_flag_material(tidx["materials"]["flag"], image_cache)

    verts, uvs, buckets, pivots = _partition_cart_and_wheels(Path(tidx["meshes"]["wooden_cart_03"]))

    # Root rotated +90 deg Z so pulling shafts (+X) point +Y (North), centered at (0,0), grounded Z=0.
    root = bpy.data.objects.new("TieuXaRoot", None)
    root.rotation_mode = "XYZ"
    scene.collection.objects.link(root)

    # Offset rig to center cart horizontally and rest wheel bottoms (Z=-0.920) at world Z=0.0
    cart_offset = bpy.data.objects.new("CartChassisPivot", None)
    cart_offset.parent = root
    cart_offset.rotation_mode = "XYZ"
    base_chassis_loc = Vector((-0.90, 0.0, 0.920))
    cart_offset.location = base_chassis_loc
    scene.collection.objects.link(cart_offset)

    body_obj = _create_mesh_object(
        "CartBody",
        verts,
        uvs,
        buckets["cart_body"][0],
        buckets["cart_body"][1],
        mat_cart,
    )
    body_obj.parent = cart_offset

    # Cargo box seated flush inside cart bed
    b_verts, b_uvs, b_tris, b_tuvs = _parse_obj_arrays(Path(tidx["meshes"]["wooden_cart_03_box"]))
    box_obj = _create_mesh_object("CartBox", b_verts, b_uvs, b_tris, b_tuvs, mat_box)
    box_obj.parent = cart_offset
    box_obj.location = (-0.12, 0.0, 0.62)

    # Wheels parented directly to root (wheel hubs remain on ground Z=0 while chassis bobs!)
    wheels: dict[str, Any] = {}
    for wkey in ("wheel_left", "wheel_right"):
        px, py, pz = pivots[wkey]
        centered_verts = [(vx - px, vy - py, vz - pz) for vx, vy, vz in verts]
        w_obj = _create_mesh_object(
            wkey,
            centered_verts,
            uvs,
            buckets[wkey][0],
            buckets[wkey][1],
            mat_cart,
        )
        w_obj.parent = root
        w_obj.rotation_mode = "XYZ"
        # Place wheel at chassis local + base_chassis_loc (which stays fixed at ground height)
        w_obj.location = (px + base_chassis_loc.x, py + base_chassis_loc.y, pz + base_chassis_loc.z)
        wheels[wkey] = w_obj

    # Mount 2 upright Tieu Cuc escort flags at the rear corners of the cart
    f_verts, f_uvs, f_tris, f_tuvs = _parse_obj_arrays(Path(tidx["meshes"]["flag_LOD01"]))
    flags: list[tuple[Any, tuple[float, float, float], float]] = []
    flag_configs = [
        ("FlagLeft", (-0.86, 0.72, 0.42), 0.0),
        ("FlagRight", (-0.86, -0.72, 0.42), math.pi * 0.65),
    ]
    for fname, floc, phase_off in flag_configs:
        f_obj = _create_mesh_object(fname, f_verts, f_uvs, f_tris, f_tuvs, mat_flag)
        f_obj.parent = cart_offset
        f_obj.rotation_mode = "XYZ"
        f_obj.location = floc
        f_obj.scale = (1.22, 1.22, 1.22)
        flags.append((f_obj, (math.radians(-10.0), 0.0, math.radians(180.0)), phase_off))

    n_frames = 6
    raw_root = work_dir / "_raw_tieu_xa"

    for action in ("idle", "walk"):
        for dir_key in directions:
            yaw_deg = DIRECTION_YAW_DEG[dir_key]
            # +90 deg converts cart +X forward into +Y (North), then apply standard compass yaw.
            root.rotation_euler = Euler((0.0, 0.0, math.radians(yaw_deg + 90.0)), "XYZ")

            out_dir = raw_root / action / dir_key
            out_dir.mkdir(parents=True, exist_ok=True)

            for k in range(n_frames):
                frac = k / float(n_frames)
                if action == "walk":
                    # Wheel spins seamlessly 360 deg over 6 frames; 2 gentle bounce cycles per rev
                    wheel_ang = frac * 2.0 * math.pi
                    bob_z = 0.028 * math.sin(4.0 * math.pi * frac)
                    yaw_flutter_amp = math.radians(10.0)
                    tilt_flutter_amp = math.radians(3.0)
                else:
                    wheel_ang = 0.0
                    bob_z = 0.0
                    yaw_flutter_amp = math.radians(6.5)
                    tilt_flutter_amp = math.radians(1.5)

                cart_offset.location = (base_chassis_loc.x, base_chassis_loc.y, base_chassis_loc.z + bob_z)
                for w_obj in wheels.values():
                    w_obj.rotation_euler = Euler((0.0, wheel_ang, 0.0), "XYZ")

                for f_obj, (rx0, ry0, rz0), phase_off in flags:
                    ang = 2.0 * math.pi * frac + phase_off
                    f_obj.rotation_euler = Euler(
                        (
                            rx0 + tilt_flutter_amp * math.cos(ang),
                            ry0 - abs(tilt_flutter_amp * math.sin(ang)),
                            rz0 + yaw_flutter_amp * math.sin(ang),
                        ),
                        "XYZ",
                    )

                bpy.context.view_layer.update()
                scene.render.filepath = str(out_dir / f"f_{k:02d}.png")
                bpy.ops.render.render(write_still=True)

            print(f"[TIEU_XA] rendered {action}/{dir_key}: {n_frames} frames")


def render_animal_audit(work_dir: Path, samples: int) -> None:
    out_dir = work_dir / "_raw_animals"
    out_dir.mkdir(parents=True, exist_ok=True)

    for code, glb_path in (("be0104", BE0104_GLB), ("be0107", BE0107_GLB)):
        if not glb_path.is_file():
            raise FileNotFoundError(f"Missing animal GLB: {glb_path}")

        for preset_name, res_px, ortho_s, cam_z in (
            ("hd", 512, 2.20, 0.62),
            ("levelb", 256, ORTHO_SCALE, CAM_TARGET_Z),
        ):
            scene = setup_scene(
                res_px=res_px,
                samples=samples,
                ortho_scale=ortho_s,
                cam_pitch_deg=CAM_PITCH_DEG,
                cam_target_z=cam_z,
            )
            roots, kept = import_clean_gltf(glb_path)
            upright_tex_path = out_dir / f"{code}_Base_Color.png"
            upright_img = None
            if upright_tex_path.is_file():
                upright_img = bpy.data.images.load(str(upright_tex_path), check_existing=True)
                upright_img.colorspace_settings.name = "sRGB"

            for o in kept:
                if o.type != "MESH":
                    continue
                for slot in o.material_slots:
                    m = slot.material
                    if m and m.use_nodes:
                        if upright_img is not None:
                            for n in m.node_tree.nodes:
                                if n.type == "TEX_IMAGE":
                                    n.image = upright_img
                        bsdf = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
                        if bsdf:
                            bsdf.inputs["Metallic"].default_value = 0.0
                            bsdf.inputs["Roughness"].default_value = 0.78

            for dir_key in ("south-east", "west"):
                yaw_deg = DIRECTION_YAW_DEG[dir_key]
                for r in roots:
                    r.rotation_euler = Euler((0.0, 0.0, math.radians(yaw_deg)), "XYZ")
                bpy.context.view_layer.update()
                out_p = out_dir / f"{code}_{preset_name}_{dir_key}.png"
                scene.render.filepath = str(out_p)
                bpy.ops.render.render(write_still=True)
                print(f"[ANIMAL_AUDIT] {out_p.name}")


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description="Render Tieu Xa cart and animal audit previews.")
    parser.add_argument("--config", type=Path, default=None)
    parser.add_argument("--work-dir", type=Path, default=None)
    parser.add_argument("--directions", default="all")
    parser.add_argument("--samples", type=int, default=24)
    parser.add_argument("--skip-tieu-xa", action="store_true")
    parser.add_argument("--skip-animals", action="store_true")
    args = parser.parse_args(argv)

    cfg = load_pipeline_config(args.config)
    work_dir = args.work_dir or Path(cfg["work_dir"])
    directions = resolve_directions(args.directions)

    if not args.skip_tieu_xa:
        render_tieu_xa(work_dir, directions, args.samples)
    if not args.skip_animals:
        render_animal_audit(work_dir, args.samples)

    print("TIEU_XA_AND_ANIMALS_RENDERED_OK")


if __name__ == "__main__":
    main()
