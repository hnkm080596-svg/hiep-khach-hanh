"""Parameterized Blender 5.2 EEVEE renderer for Wuxia 3-layer Holdout modular passes,
catalogs, music emotes, and upper/lower blended walk_flute across up to 8 compass directions.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path
from typing import Any

import bpy
import bpy_extras.object_utils
from mathutils import Euler, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from wuxia_pipeline.constants import (  # noqa: E402
    CAM_DIST,
    CAM_PITCH_DEG,
    CAM_TARGET_Z,
    CAM_TARGET_Z_MUSIC,
    DIRECTION_YAW_DEG,
    MODULAR_PASSES,
    ORTHO_SCALE,
    RENDER_RES,
    load_pipeline_config,
    resolve_directions,
    unitypy_obj_to_gltf_xyz,
)


def aim_object_at(obj: Any, target_xyz: tuple[float, float, float]) -> None:
    vec = Vector(target_xyz) - obj.location
    obj.rotation_euler = vec.to_track_quat("-Z", "Y").to_euler()


def setup_scene(
    res_px: int = RENDER_RES,
    samples: int = 32,
    ortho_scale: float = ORTHO_SCALE,
    cam_pitch_deg: float = CAM_PITCH_DEG,
    cam_target_z: float = CAM_TARGET_Z,
    cam_dist: float = CAM_DIST,
) -> Any:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.fps = 24
    scene.eevee.taa_render_samples = samples
    scene.eevee.use_shadows = True
    scene.eevee.shadow_resolution_scale = 1.0
    scene.eevee.use_raytracing = True
    scene.eevee.use_fast_gi = True

    scene.render.film_transparent = True
    scene.render.filter_size = 1.0
    scene.render.use_freestyle = False
    scene.view_layers[0].use_freestyle = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"

    for vt in ("AgX", "Standard"):
        try:
            scene.view_settings.view_transform = vt
            break
        except Exception:
            pass
    for lk in ("AgX - Medium High Contrast", "AgX - Base Contrast", "None"):
        try:
            scene.view_settings.look = lk
            break
        except Exception:
            pass
    scene.view_settings.exposure = 0.12

    world = bpy.data.worlds.new("WuxiaWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.76, 0.82, 0.90, 1.0)
        bg.inputs["Strength"].default_value = 0.42

    sun_data = bpy.data.lights.new("KeyWarmSun", type="SUN")
    sun_data.energy = 3.6
    sun_data.color = (1.0, 0.94, 0.83)
    sun_data.angle = math.radians(4.0)
    sun = bpy.data.objects.new("KeyWarmSun", sun_data)
    sun.rotation_euler = Euler((math.radians(44.0), math.radians(10.0), math.radians(-38.0)), "XYZ")
    scene.collection.objects.link(sun)

    fill_data = bpy.data.lights.new("CoolFillArea", type="AREA")
    fill_data.shape = "RECTANGLE"
    fill_data.size = 6.0
    fill_data.size_y = 6.0
    fill_data.energy = 110.0
    fill_data.color = (0.74, 0.86, 1.0)
    fill = bpy.data.objects.new("CoolFillArea", fill_data)
    fill.location = Vector((4.5, -4.0, 2.8))
    aim_object_at(fill, (0.0, 0.0, 1.0))
    scene.collection.objects.link(fill)

    rim_data = bpy.data.lights.new("WarmRimArea", type="AREA")
    rim_data.shape = "RECTANGLE"
    rim_data.size = 4.0
    rim_data.size_y = 4.0
    rim_data.energy = 140.0
    rim_data.color = (1.0, 0.90, 0.72)
    rim = bpy.data.objects.new("WarmRimArea", rim_data)
    rim.location = Vector((-3.2, 4.2, 2.6))
    aim_object_at(rim, (0.0, 0.0, 1.1))
    scene.collection.objects.link(rim)

    bounce_data = bpy.data.lights.new("GroundBounce", type="AREA")
    bounce_data.shape = "RECTANGLE"
    bounce_data.size = 5.0
    bounce_data.size_y = 5.0
    bounce_data.energy = 35.0
    bounce_data.color = (0.95, 0.84, 0.68)
    bounce_data.use_shadow = False
    bounce = bpy.data.objects.new("GroundBounce", bounce_data)
    bounce.location = Vector((0.0, -1.5, -1.2))
    aim_object_at(bounce, (0.0, 0.0, 1.0))
    scene.collection.objects.link(bounce)

    cam_data = bpy.data.cameras.new("CharCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = ortho_scale
    cam_data.clip_start = 0.1
    cam_data.clip_end = 200.0
    cam = bpy.data.objects.new("CharCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    rot_x = math.radians(cam_pitch_deg)
    cam.location = (0.0, -math.sin(rot_x) * cam_dist, cam_target_z + math.cos(rot_x) * cam_dist)
    cam.rotation_euler = Euler((rot_x, 0.0, 0.0), "XYZ")

    scene.render.resolution_x = res_px
    scene.render.resolution_y = res_px
    scene.render.resolution_percentage = 100
    return scene


def import_clean_gltf(glb_path: Path) -> tuple[list[Any], list[Any]]:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    imported = [o for o in bpy.data.objects if o not in before]
    kept = []
    for o in imported:
        if o.parent is None and o.type == "MESH" and o.name.startswith("Icosphere"):
            bpy.data.objects.remove(o, do_unlink=True)
        else:
            kept.append(o)

    roots = [o for o in kept if o.parent is None]
    for r in roots:
        r.rotation_mode = "XYZ"
        r.scale = (1.0, 1.0, 1.0)

    for o in kept:
        if o.type != "MESH":
            continue
        ol = o.name.lower()
        if "_lod" in ol or ol.startswith("skip_") or any(k in ol for k in ("eyeshadow", "eye_shadow", "eyes_shadow")):
            o.hide_render = True
            o.hide_viewport = True
    return roots, kept


def load_image_cached(path_str: str, colorspace: str, image_cache: dict[tuple[str, str], Any]) -> Any:
    key = (path_str, colorspace)
    if key in image_cache:
        return image_cache[key]
    img = bpy.data.images.load(path_str, check_existing=True)
    img.colorspace_settings.name = colorspace
    image_cache[key] = img
    return img


def set_map_range_bounds(mr_node: Any, out_min: float, out_max: float) -> None:
    mr_node.data_type = "FLOAT"
    mr_node.clamp = True
    mr_node.inputs[1].default_value = 0.0
    mr_node.inputs[2].default_value = 1.0
    mr_node.inputs[3].default_value = out_min
    mr_node.inputs[4].default_value = out_max


def build_pbr_material(mat: Any, info: dict[str, Any], image_cache: dict[tuple[str, str], Any]) -> None:
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    role = info["role"]
    alpha_mode = info["alpha_mode"]

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_alb = nt.nodes.new("ShaderNodeTexImage")
    tex_alb.image = load_image_cached(info["albedo"], "sRGB", image_cache)
    tex_alb.interpolation = "Cubic"

    if role == "eye":
        nt.links.new(tex_alb.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        tex_ao = nt.nodes.new("ShaderNodeTexImage")
        tex_ao.image = load_image_cached(info["ao"], "Non-Color", image_cache)
        tex_ao.interpolation = "Cubic"

        ao_fac = 0.45 if role in ("skin", "face") else (0.25 if role == "mouth" else 0.55)
        mix_baked_ao = nt.nodes.new("ShaderNodeMix")
        mix_baked_ao.data_type = "RGBA"
        mix_baked_ao.blend_type = "MIX"
        mix_baked_ao.inputs[0].default_value = ao_fac
        mix_baked_ao.inputs[6].default_value = (1.0, 1.0, 1.0, 1.0)
        nt.links.new(tex_ao.outputs["Color"], mix_baked_ao.inputs[7])

        mul_baked = nt.nodes.new("ShaderNodeMix")
        mul_baked.data_type = "RGBA"
        mul_baked.blend_type = "MULTIPLY"
        mul_baked.inputs[0].default_value = 1.0
        nt.links.new(tex_alb.outputs["Color"], mul_baked.inputs[6])
        nt.links.new(mix_baked_ao.outputs[2], mul_baked.inputs[7])

        live_ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
        live_ao.samples = 16
        live_ao.only_local = True
        live_ao.inputs["Distance"].default_value = 0.24

        live_fac = 0.22 if role in ("skin", "face") else 0.35
        mix_live_ao = nt.nodes.new("ShaderNodeMix")
        mix_live_ao.data_type = "RGBA"
        mix_live_ao.blend_type = "MIX"
        mix_live_ao.inputs[0].default_value = live_fac
        mix_live_ao.inputs[6].default_value = (1.0, 1.0, 1.0, 1.0)
        nt.links.new(live_ao.outputs["AO"], mix_live_ao.inputs[7])

        mul_all = nt.nodes.new("ShaderNodeMix")
        mul_all.data_type = "RGBA"
        mul_all.blend_type = "MULTIPLY"
        mul_all.inputs[0].default_value = 1.0
        nt.links.new(mul_baked.outputs[2], mul_all.inputs[6])
        nt.links.new(mix_live_ao.outputs[2], mul_all.inputs[7])
        nt.links.new(mul_all.outputs[2], bsdf.inputs["Base Color"])

    tex_nrm = nt.nodes.new("ShaderNodeTexImage")
    tex_nrm.image = load_image_cached(info["normal"], "Non-Color", image_cache)
    tex_nrm.interpolation = "Cubic"

    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.space = "TANGENT"
    if role in ("skin", "face"):
        nrm_node.inputs["Strength"].default_value = 0.60
    elif role in ("eye", "mouth"):
        nrm_node.inputs["Strength"].default_value = 0.30
    else:
        nrm_node.inputs["Strength"].default_value = 1.0
    nt.links.new(tex_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])

    if role in ("skin", "face", "eye", "hair", "mouth"):
        bsdf.inputs["Metallic"].default_value = 0.0
    else:
        tex_met = nt.nodes.new("ShaderNodeTexImage")
        tex_met.image = load_image_cached(info["metallic"], "Non-Color", image_cache)
        tex_met.interpolation = "Cubic"
        nt.links.new(tex_met.outputs["Color"], bsdf.inputs["Metallic"])

    if role == "eye":
        bsdf.inputs["Roughness"].default_value = 0.08
        bsdf.inputs["Specular IOR Level"].default_value = 0.65
    else:
        tex_rgh = nt.nodes.new("ShaderNodeTexImage")
        tex_rgh.image = load_image_cached(info["roughness"], "Non-Color", image_cache)
        tex_rgh.interpolation = "Cubic"
        mr = nt.nodes.new("ShaderNodeMapRange")
        nt.links.new(tex_rgh.outputs["Color"], mr.inputs["Value"])

        if role in ("skin", "face"):
            set_map_range_bounds(mr, 0.56, 0.82)
            bsdf.inputs["Subsurface Weight"].default_value = 0.08
            bsdf.inputs["Subsurface Scale"].default_value = 0.015
            bsdf.inputs["Specular IOR Level"].default_value = 0.38
        elif role == "hair":
            set_map_range_bounds(mr, 0.42, 0.68)
            bsdf.inputs["Specular IOR Level"].default_value = 0.42
        else:
            set_map_range_bounds(mr, 0.32, 0.88)
            bsdf.inputs["Specular IOR Level"].default_value = 0.48
        nt.links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])

    if alpha_mode in ("CUTOUT", "BLEND"):
        if alpha_mode == "CUTOUT":
            gt = nt.nodes.new("ShaderNodeMath")
            gt.operation = "GREATER_THAN"
            gt.inputs[1].default_value = 0.42
            nt.links.new(tex_alb.outputs["Alpha"], gt.inputs[0])
            nt.links.new(gt.outputs["Value"], bsdf.inputs["Alpha"])
        else:
            nt.links.new(tex_alb.outputs["Alpha"], bsdf.inputs["Alpha"])
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "DITHERED"
        mat.use_backface_culling = False
    else:
        bsdf.inputs["Alpha"].default_value = 1.0
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "DITHERED"


def tune_embedded_gltf_material(mat: Any, obj_name: str) -> None:
    if not mat or not mat.use_nodes:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return
    tex_node = next((n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image is not None), None)
    onl = obj_name.lower()

    if "weapon" in onl or onl.startswith("wp"):
        bsdf.inputs["Metallic"].default_value = 0.55
        bsdf.inputs["Roughness"].default_value = 0.34
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.60
    elif "hair" in onl or "hat" in onl:
        bsdf.inputs["Metallic"].default_value = 0.0
        bsdf.inputs["Roughness"].default_value = 0.55
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.42
        if tex_node is not None and ("hair" in onl or "cutout" in mat.name.lower()):
            gt = nt.nodes.new("ShaderNodeMath")
            gt.operation = "GREATER_THAN"
            gt.inputs[1].default_value = 0.42
            nt.links.new(tex_node.outputs["Alpha"], gt.inputs[0])
            nt.links.new(gt.outputs["Value"], bsdf.inputs["Alpha"])
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "DITHERED"
        mat.use_backface_culling = False


def apply_materials(kept_objs: list[Any], code: str, pbr_index: dict[str, Any]) -> None:
    char_map = pbr_index.get(code, {})
    image_cache: dict[tuple[str, str], Any] = {}
    done_mats: dict[tuple[str, str], Any] = {}
    for o in kept_objs:
        if o.type != "MESH" or o.hide_render:
            continue
        is_alt_hair_b = "slot_hair_b_" in o.name.lower()
        is_hat_c = "slot_hat_c_" in o.name.lower()
        is_weapon = "slot_weapon_" in o.name.lower() or o.name.lower().startswith("wp")
        for slot in o.material_slots:
            mat = slot.material
            if not mat:
                continue
            canon = re.sub(r"\.\d{3}$", "", mat.name)
            key = (o.name[:12] if (is_alt_hair_b or is_hat_c or is_weapon) else "pbr", canon)
            if key not in done_mats:
                info = None if (is_alt_hair_b or is_hat_c or is_weapon) else (char_map.get(canon) or char_map.get(mat.name))
                m_copy = mat.copy()
                if info is not None:
                    build_pbr_material(m_copy, info, image_cache)
                else:
                    tune_embedded_gltf_material(m_copy, o.name)
                done_mats[key] = m_copy
            slot.material = done_mats[key]


def make_holdout_variant(src_mat: Any, solid_holdout: Any) -> Any:
    """Build cutout-respecting holdout shader for alpha textures; else reuse solid_holdout."""
    if not src_mat or not src_mat.use_nodes:
        return solid_holdout
    nt = src_mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None or not bsdf.inputs["Alpha"].is_linked:
        return solid_holdout
    tex_node = next((n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image is not None), None)
    if tex_node is None:
        return solid_holdout

    hm = bpy.data.materials.new("HoldoutCut_" + src_mat.name[:24])
    hm.use_nodes = True
    hnt = hm.node_tree
    hnt.nodes.clear()
    out = hnt.nodes.new("ShaderNodeOutputMaterial")
    mix = hnt.nodes.new("ShaderNodeMixShader")
    trans = hnt.nodes.new("ShaderNodeBsdfTransparent")
    hold = hnt.nodes.new("ShaderNodeHoldout")
    img_n = hnt.nodes.new("ShaderNodeTexImage")
    img_n.image = tex_node.image
    gt = hnt.nodes.new("ShaderNodeMath")
    gt.operation = "GREATER_THAN"
    gt.inputs[1].default_value = 0.42
    hnt.links.new(img_n.outputs["Alpha"], gt.inputs[0])
    hnt.links.new(gt.outputs["Value"], mix.inputs["Fac"])
    hnt.links.new(trans.outputs["BSDF"], mix.inputs[1])
    hnt.links.new(hold.outputs["Holdout"], mix.inputs[2])
    hnt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    if hasattr(hm, "surface_render_method"):
        hm.surface_render_method = "DITHERED"
    hm.use_backface_culling = False
    return hm


def find_action_range(kept_objs: list[Any], default_count: int) -> tuple[float, float]:
    for o in kept_objs:
        if o.animation_data and o.animation_data.action:
            f0, f1 = o.animation_data.action.frame_range
            return float(f0), float(f1)
    if bpy.data.actions:
        f0, f1 = bpy.data.actions[0].frame_range
        return float(f0), float(f1)
    return 0.0, float(max(0, default_count - 1))


def build_blender_obj_from_unitypy(obj_path: Path, albedo_path: Path | None, obj_name: str, is_weapon: bool) -> Any:
    """Build Blender mesh mapping UnityPy OBJ coords via unitypy_obj_to_gltf_xyz (det = +1)."""
    raw_verts = []
    raw_uvs = []
    tri_pos_faces = []
    tri_uv_faces = []

    for line in obj_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        if line.startswith("v "):
            _, x, y, z = line.split()[:4]
            raw_verts.append(unitypy_obj_to_gltf_xyz(float(x), float(y), float(z)))
        elif line.startswith("vt "):
            parts = line.split()
            raw_uvs.append((float(parts[1]), float(parts[2])))
        elif line.startswith("f "):
            toks = line.split()[1:]
            p_idxs, t_idxs = [], []
            for tok in toks:
                seg = tok.split("/")
                p_idxs.append(int(seg[0]) - 1)
                t_idxs.append(int(seg[1]) - 1 if len(seg) > 1 and seg[1] else -1)
            for i in range(1, len(p_idxs) - 1):
                tri_pos_faces.append((p_idxs[0], p_idxs[i], p_idxs[i + 1]))
                tri_uv_faces.append((t_idxs[0], t_idxs[i], t_idxs[i + 1]))

    mesh = bpy.data.meshes.new(obj_name + "_mesh")
    mesh.from_pydata(raw_verts, [], tri_pos_faces)
    if raw_uvs and tri_uv_faces:
        uv_layer = mesh.uv_layers.new(name="UVMap")
        for poly_idx, poly in enumerate(mesh.polygons):
            poly.use_smooth = True
            t_idx = tri_uv_faces[poly_idx]
            for corner_i, loop_idx in enumerate(poly.loop_indices):
                ti = t_idx[corner_i]
                if 0 <= ti < len(raw_uvs):
                    uv_layer.data[loop_idx].uv = raw_uvs[ti]
    else:
        for poly in mesh.polygons:
            poly.use_smooth = True
    mesh.update()

    mat = bpy.data.materials.new("Mat_" + obj_name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    if albedo_path is not None and albedo_path.is_file():
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = bpy.data.images.load(str(albedo_path), check_existing=True)
        tex_node.image.colorspace_settings.name = "sRGB"
        tex_node.interpolation = "Cubic"
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    if is_weapon:
        bsdf.inputs["Metallic"].default_value = 0.55
        bsdf.inputs["Roughness"].default_value = 0.34
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.60
    else:
        bsdf.inputs["Metallic"].default_value = 0.0
        bsdf.inputs["Roughness"].default_value = 0.72
    mat.use_backface_culling = False
    mesh.materials.append(mat)

    obj = bpy.data.objects.new(obj_name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _set_frame_at_index(scene: Any, f0: float, f1: float, k: int, n_frames: int) -> None:
    f_val = f0 + (f1 - f0) * k / (n_frames - 1) if (n_frames > 1 and f1 > f0) else (f0 + k)
    f_int = int(math.floor(f_val + 1e-5))
    sub = max(0.0, f_val - f_int)
    scene.frame_set(f_int, subframe=sub)
    bpy.context.view_layer.update()


def _attach_extra_to_socket(kept: list[Any], extras_idx: dict[str, Any], extra_key: str, socket_token: str, mesh_name: str, is_weapon: bool) -> None:
    if extra_key not in extras_idx:
        return
    empties = [o for o in kept if socket_token in o.name and o.type == "EMPTY"]
    leaf = next((o for o in empties if not any(c.parent == o for c in empties)), empties[-1] if empties else None)
    if leaf is None:
        return
    ex = extras_idx[extra_key]
    alb = Path(ex["albedo"]) if ex.get("albedo") else None
    obj = build_blender_obj_from_unitypy(Path(ex["obj"]), alb, mesh_name, is_weapon=is_weapon)
    obj.parent = leaf
    obj.location = (0.0, 0.0, 0.0)
    obj.rotation_euler = (0.0, 0.0, 0.0)
    obj.scale = (1.0, 1.0, 1.0)
    kept.append(obj)


def _setup_modular_action_scene(
    item: dict[str, Any],
    pbr_index: dict[str, Any],
    extras_idx: dict[str, Any],
    res_px: int,
    samples: int,
    cam_z: float,
) -> tuple[Any, list[Any], list[Any], dict[str, list[Any]], dict[Any, list[Any]], dict[Any, list[Any]]]:
    glb_p = Path(item["glb"])
    scene = setup_scene(res_px=res_px, samples=samples, cam_target_z=cam_z)
    roots, kept = import_clean_gltf(glb_p)
    apply_materials(kept, item.get("code", "ba026"), pbr_index)

    _attach_extra_to_socket(kept, extras_idx, "hat05", "SLOT_HAT_C_", "SLOT_HAT_C_hat05_mesh", is_weapon=False)
    _attach_extra_to_socket(kept, extras_idx, "wp3001a", "SLOT_WEAPON_B_", "SLOT_WEAPON_B_wp3001a_mesh", is_weapon=True)

    solid_holdout = bpy.data.materials.new("HoldoutSolid")
    solid_holdout.use_nodes = True
    hnt = solid_holdout.node_tree
    hnt.nodes.clear()
    out_h = hnt.nodes.new("ShaderNodeOutputMaterial")
    hold_n = hnt.nodes.new("ShaderNodeHoldout")
    hnt.links.new(hold_n.outputs["Holdout"], out_h.inputs["Surface"])

    slots: dict[str, list[Any]] = {
        "BODY": [],
        "HEAD": [],
        "HAIR_A": [],
        "HAIR_B": [],
        "HAT_C": [],
        "WEAPON_A": [],
        "WEAPON_B": [],
    }
    orig_mats: dict[Any, list[Any]] = {}
    holdout_mats: dict[Any, list[Any]] = {}
    for o in kept:
        if o.type != "MESH" or o.hide_render:
            continue
        on = o.name
        matched_slot = next((sk for sk in slots if ("SLOT_" + sk + "_") in on), None)
        if matched_slot is None:
            continue
        slots[matched_slot].append(o)
        orig_mats[o] = [s.material for s in o.material_slots]
        holdout_mats[o] = [make_holdout_variant(m, solid_holdout) for m in orig_mats[o]]

    return scene, roots, kept, slots, orig_mats, holdout_mats


def _render_slot_pass(scene: Any, slots: dict[str, list[Any]], orig_mats: dict[Any, list[Any]], holdout_mats: dict[Any, list[Any]], norm_set: set[str], hold_set: set[str], out_path: Path) -> None:
    for sk, objs in slots.items():
        use_norm = sk in norm_set
        use_hold = sk in hold_set
        vis = use_norm or use_hold
        for o in objs:
            o.hide_render = not vis
            if vis:
                mats_to_set = orig_mats[o] if use_norm else holdout_mats[o]
                for idx_m, m in enumerate(mats_to_set):
                    o.material_slots[idx_m].material = m
    scene.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)


def render_modular(
    report: dict[str, Any],
    pbr_index: dict[str, Any],
    extras_idx: dict[str, Any],
    raw_modular_dir: Path,
    directions: tuple[str, ...],
    only_passes: set[str] | None,
    only_actions: set[str] | None,
    res_px: int,
    samples: int,
    cam_z: float,
) -> None:
    pass_defs = [
        ("ref_mono", {"BODY", "HEAD", "HAIR_A", "WEAPON_A"}, set()),
        ("layer_body", {"BODY"}, set()),
        ("layer_head_hairA", {"HEAD", "HAIR_A"}, {"BODY"}),
        ("layer_head_hairB", {"HEAD", "HAIR_B"}, {"BODY"}),
        ("layer_head_hatC", {"HEAD", "HAIR_A", "HAT_C"}, {"BODY"}),
        ("layer_weaponA", {"WEAPON_A"}, {"BODY", "HEAD", "HAIR_A"}),
        ("layer_weaponB", {"WEAPON_B"}, {"BODY", "HEAD", "HAIR_A"}),
    ]
    if only_passes is not None:
        pass_defs = [p for p in pass_defs if p[0] in only_passes]

    for item in report.get("modular", []):
        if not item.get("ok"):
            continue
        action = item["action"]
        if only_actions is not None and action not in only_actions:
            continue
        n_frames = int(item["frameCount"])
        scene, roots, kept, slots, orig_mats, holdout_mats = _setup_modular_action_scene(
            item, pbr_index, extras_idx, res_px, samples, cam_z
        )
        f0, f1 = find_action_range(kept, n_frames)

        for dir_key in directions:
            yaw_deg = DIRECTION_YAW_DEG[dir_key]
            for r in roots:
                r.rotation_euler = Euler((0.0, 0.0, math.radians(yaw_deg)), "XYZ")
            for p_name, _, _ in pass_defs:
                (raw_modular_dir / action / dir_key / p_name).mkdir(parents=True, exist_ok=True)
            for k in range(n_frames):
                _set_frame_at_index(scene, f0, f1, k, n_frames)
                for p_name, norm_set, hold_set in pass_defs:
                    _render_slot_pass(
                        scene,
                        slots,
                        orig_mats,
                        holdout_mats,
                        norm_set,
                        hold_set,
                        raw_modular_dir / action / dir_key / p_name / f"f_{k:02d}.png",
                    )
            print(f"[MODULAR] rendered {action}/{dir_key}: {n_frames}x{len(pass_defs)} frames")


def render_poses(
    report: dict[str, Any],
    pbr_index: dict[str, Any],
    raw_poses_dir: Path,
    directions: tuple[str, ...],
    res_px: int,
    samples: int,
    cam_z: float,
) -> None:
    raw_poses_dir.mkdir(parents=True, exist_ok=True)
    for item in report.get("poses", []):
        if not item.get("ok"):
            continue
        code = item["code"]
        clip = item["clip"]
        scene = setup_scene(res_px=res_px, samples=samples, cam_target_z=cam_z)
        roots, kept = import_clean_gltf(Path(item["glb"]))
        apply_materials(kept, code, pbr_index)
        for dir_key in directions:
            for r in roots:
                r.rotation_euler = Euler((0.0, 0.0, math.radians(DIRECTION_YAW_DEG[dir_key])), "XYZ")
            scene.frame_set(0)
            bpy.context.view_layer.update()
            out_dir = raw_poses_dir / dir_key
            out_dir.mkdir(parents=True, exist_ok=True)
            out_p = out_dir / f"{code}_{clip}.png"
            scene.render.filepath = str(out_p)
            bpy.ops.render.render(write_still=True)
            print(f"[POSE] {dir_key}/{out_p.name}")


def render_clip_sequence(
    report: dict[str, Any],
    rep_key: str,
    pbr_index: dict[str, Any],
    extras_idx: dict[str, Any],
    raw_dir: Path,
    directions: tuple[str, ...],
    res_px: int,
    samples: int,
    cam_z: float,
    flute_socket: str,
    check_only: bool,
) -> None:
    flute_extra = extras_idx.get("wp7012")
    for item in report.get(rep_key, []):
        if not item.get("ok"):
            continue
        code = item["code"]
        clip = item.get("action") or item["clip"]
        n_frames = int(item["frameCount"])
        scene = setup_scene(res_px=res_px, samples=samples, cam_target_z=cam_z)
        roots, kept = import_clean_gltf(Path(item["glb"]))
        apply_materials(kept, code, pbr_index)

        if "flute" in clip and flute_socket != "NONE" and flute_extra is not None:
            _attach_extra_to_socket(kept, extras_idx, "wp7012", flute_socket, "SLOT_FLUTE_wp7012_mesh", is_weapon=False)

        f0, f1 = find_action_range(kept, n_frames)
        indices = [0, min(6, n_frames - 1)] if check_only else list(range(n_frames))
        for dir_key in directions:
            for r in roots:
                r.rotation_euler = Euler((0.0, 0.0, math.radians(DIRECTION_YAW_DEG[dir_key])), "XYZ")
            out_dir = raw_dir / f"{code}_{clip}" / dir_key
            out_dir.mkdir(parents=True, exist_ok=True)
            for k in indices:
                _set_frame_at_index(scene, f0, f1, k, n_frames)
                scene.render.filepath = str(out_dir / f"f_{k:02d}.png")
                bpy.ops.render.render(write_still=True)
            print(f"[{rep_key.upper()}] {code}_{clip}/{dir_key}: {len(indices)} frames")


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description="Blender EEVEE 8-dir & Holdout renderer for Wuxia sprites.")
    parser.add_argument("--config", type=Path, default=None)
    parser.add_argument("--work-dir", type=Path, default=None)
    parser.add_argument("--pbr-index", type=Path, default=None)
    parser.add_argument("--report", type=Path, default=None)
    parser.add_argument("--extras-index", type=Path, default=None)
    parser.add_argument("--mode", default="modular", choices=("modular", "poses", "music", "walk-flute"))
    parser.add_argument("--directions", default="south-east", help="'south-east', 'all', or comma list")
    parser.add_argument("--actions", default=None, help="Optional comma-separated action filter")
    parser.add_argument("--passes", default=None, help="Optional comma-separated pass filter")
    parser.add_argument("--res", type=int, default=RENDER_RES)
    parser.add_argument("--samples", type=int, default=32)
    parser.add_argument("--cam-z", type=float, default=None)
    parser.add_argument("--flute-socket", default="SLOT_FLUTE_R", choices=("SLOT_FLUTE_R", "SLOT_FLUTE_L", "NONE"))
    parser.add_argument("--check-only", action="store_true")
    args = parser.parse_args(argv)

    cfg = load_pipeline_config(args.config)
    work_dir = args.work_dir or Path(cfg["work_dir"])
    directions = resolve_directions(args.directions)
    only_actions = {s.strip() for s in args.actions.split(",") if s.strip()} if args.actions else None
    only_passes = {s.strip() for s in args.passes.split(",") if s.strip()} if args.passes else None
    for p_name in only_passes or set():
        if p_name not in MODULAR_PASSES:
            raise ValueError(f"Unknown pass '{p_name}'. Expected one of {MODULAR_PASSES}")

    pbr_path = args.pbr_index or (work_dir / "_pbr_maps" / "pbr-index.json")
    pbr_index = json.loads(pbr_path.read_text(encoding="utf-8")) if pbr_path.is_file() else {}

    extras_path = args.extras_index or (work_dir / "_extracted_extras" / "extras-index.json")
    extras_idx = json.loads(extras_path.read_text(encoding="utf-8")) if extras_path.is_file() else {}

    default_rep_names = {
        "modular": "bake-wuxia-modular-report.json",
        "poses": "bake-wuxia-report.json",
        "music": "bake-wuxia-music-report.json",
        "walk-flute": "bake-wuxia-walk-flute-report.json",
    }
    rep_path = args.report or (work_dir / default_rep_names[args.mode])
    if not rep_path.is_file() and args.mode == "modular":
        rep_path = work_dir / "bake-wuxia-report.json"
    report = json.loads(rep_path.read_text(encoding="utf-8"))

    cam_z = args.cam_z if args.cam_z is not None else (
        CAM_TARGET_Z_MUSIC if args.mode in ("music", "walk-flute") else CAM_TARGET_Z
    )

    if args.mode == "modular":
        render_modular(
            report, pbr_index, extras_idx, work_dir / "_raw_modular",
            directions, only_passes, only_actions, args.res, args.samples, cam_z,
        )
    elif args.mode == "poses":
        render_poses(report, pbr_index, work_dir / "_raw_poses", directions, args.res, args.samples, cam_z)
    elif args.mode == "music":
        render_clip_sequence(
            report, "music", pbr_index, extras_idx, work_dir / "_raw_music",
            directions, args.res, args.samples, cam_z, args.flute_socket, args.check_only,
        )
    elif args.mode == "walk-flute":
        render_clip_sequence(
            report, "walk_flute", pbr_index, extras_idx, work_dir / "_raw_walk_flute",
            directions, args.res, args.samples, cam_z, args.flute_socket, args.check_only,
        )

    print("ALL_WUXIA_BLENDER_RENDERED")


if __name__ == "__main__":
    main()
