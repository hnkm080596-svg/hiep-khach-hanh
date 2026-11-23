"""Build and render structured orthogonal Thanh Phong Thon layout options (A, B, C)
in Blender 5.2 using exact Level B character parity, 2x BOX downsampling, and Pixel-HD quantization.
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from wuxia_pipeline.tpt_layouts import (  # noqa: E402
    LAYOUTS,
    YAW_CLINIC_SOUTH,
    YAW_FORGE_HEARTH_SOUTH,
    YAW_FORGE_SHED_SOUTH,
    YAW_MARTIAL_SOUTH,
    YAW_TAVERN_SOUTH,
)

IN_BLENDER = False
try:
    import bpy  # type: ignore[import-not-found]
    import bpy_extras.object_utils  # type: ignore[import-not-found]
    from mathutils import Euler, Matrix, Vector  # type: ignore[import-not-found]

    IN_BLENDER = True
except ImportError:
    bpy = None  # type: ignore[assignment]


EXTRACT_DIR = SCRIPT_DIR / "work" / "_scene016_extract"
SCENE016_MANIFEST = EXTRACT_DIR / "scene016_complete.json"
PROPS_DIR = Path(r"E:\tutienidle\art-output\asset-vault-pilot-20261118\vertical-slice-kit\props")
PACKS_DIR = SCRIPT_DIR.parent.parent / "art-source" / "wuxia-sprite-packs"
PREVIEWS_DIR = PACKS_DIR / "_previews"
HD_WORK_DIR = SCRIPT_DIR / "work" / "_thanh_phong_thon_hd"

TARGET_W = 2000
TARGET_H = 1280
ORTHO_SCALE_M = 46.094  # Exact 43.39 px/m parity (2000 / 46.094 == 128 / 2.95)
CAM_PITCH_DEG = 60.0
CAM_DIST_M = 80.0
PX_PER_M = TARGET_W / ORTHO_SCALE_M
COS60 = math.cos(math.radians(CAM_PITCH_DEG))


def px_to_world(px: float, py: float) -> tuple[float, float]:
    """Convert 2000x1280 Y-down pixel coordinates onto the Z=0 ground plane in meters."""
    return (px - TARGET_W * 0.5) / PX_PER_M, (TARGET_H * 0.5 - py) / (PX_PER_M * COS60)


def _srgb_lin(c: float, floor_val: float = 0.0) -> float:
    return max(floor_val, min(1.0, float(c))) ** 2.2


def _setup_parity_scene(raw_w: int, raw_h: int, samples: int) -> Any:
    """Configure Blender 5.2 EEVEE with identical sun, sky, AgX, and ortho 60 deg camera as characters."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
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
    scene.render.resolution_x = raw_w
    scene.render.resolution_y = raw_h
    scene.render.resolution_percentage = 100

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

    world = bpy.data.worlds.new("WuxiaMapWorld")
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

    cool_data = bpy.data.lights.new("CoolSkyFill", type="SUN")
    cool_data.energy = 0.68
    cool_data.color = (0.74, 0.86, 1.0)
    cool_data.use_shadow = False
    cool = bpy.data.objects.new("CoolSkyFill", cool_data)
    cool.rotation_euler = Euler((math.radians(52.0), math.radians(-10.0), math.radians(135.0)), "XYZ")
    scene.collection.objects.link(cool)

    rim_data = bpy.data.lights.new("WarmRimSun", type="SUN")
    rim_data.energy = 0.36
    rim_data.color = (1.0, 0.90, 0.72)
    rim_data.use_shadow = False
    rim = bpy.data.objects.new("WarmRimSun", rim_data)
    rim.rotation_euler = Euler((math.radians(56.0), 0.0, math.radians(-145.0)), "XYZ")
    scene.collection.objects.link(rim)

    cam_data = bpy.data.cameras.new("VillageOrthoCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = ORTHO_SCALE_M
    cam_data.clip_start = 0.2
    cam_data.clip_end = 250.0
    cam = bpy.data.objects.new("VillageOrthoCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    rot_x = math.radians(CAM_PITCH_DEG)
    cam.location = (0.0, -math.sin(rot_x) * CAM_DIST_M, math.cos(rot_x) * CAM_DIST_M)
    cam.rotation_euler = Euler((rot_x, 0.0, 0.0), "XYZ")
    return scene


def _load_image(abs_path: Path, cache: dict[str, Any]) -> Any:
    key = str(abs_path)
    if key in cache:
        return cache[key]
    if not abs_path.is_file():
        cache[key] = None
        return None
    img = bpy.data.images.load(key, check_existing=True)
    img.colorspace_settings.name = "sRGB"
    cache[key] = img
    return img


def _build_ground_and_water(weights_path: Path, img_cache: dict[str, Any]) -> list[Any]:
    """Build flat subdivided terrain plane textured via splatted dirt roads, gravel aprons, meadow, and brook."""
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=48, y_subdivisions=48, size=1.0, location=(0.0, 0.0, 0.0))
    gnd = bpy.context.active_object
    gnd.name = "VillageGround"
    gnd.scale = (56.0, 68.0, 1.0)
    bpy.ops.object.transform_apply(scale=True)

    mat = bpy.data.materials.new("M_VillageGround")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.93
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.06
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp_splat = nt.nodes.new("ShaderNodeMapping")
    mp_splat.inputs["Scale"].default_value = (1.0 / (TARGET_W / PX_PER_M), 1.0 / (TARGET_H / (PX_PER_M * COS60)), 1.0)
    mp_splat.inputs["Location"].default_value = (0.5, 0.5, 0.0)
    nt.links.new(tc.outputs["Object"], mp_splat.inputs["Vector"])

    tex_splat = nt.nodes.new("ShaderNodeTexImage")
    tex_splat.image = _load_image(weights_path, img_cache)
    tex_splat.extension = "EXTEND"
    nt.links.new(mp_splat.outputs["Vector"], tex_splat.inputs["Vector"])

    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(tex_splat.outputs["Color"], sep.inputs["Color"])

    def tiled_layer(rel_tex: str, tile_m: float, tint: tuple[float, float, float, float], sat: float = 1.0, val: float = 1.0, hue: float = 0.5) -> Any:
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (1.0 / tile_m, 1.0 / tile_m, 1.0)
        nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
        tx = nt.nodes.new("ShaderNodeTexImage")
        tx.image = _load_image(EXTRACT_DIR / rel_tex, img_cache)
        nt.links.new(mp.outputs["Vector"], tx.inputs["Vector"])
        hsv = nt.nodes.new("ShaderNodeHueSaturation")
        hsv.inputs["Hue"].default_value = hue
        hsv.inputs["Saturation"].default_value = sat
        hsv.inputs["Value"].default_value = val
        nt.links.new(tx.outputs["Color"], hsv.inputs["Color"])
        mul = nt.nodes.new("ShaderNodeMix")
        mul.data_type = "RGBA"
        mul.blend_type = "MULTIPLY"
        mul.inputs["Factor"].default_value = 1.0
        mul.inputs[7].default_value = tint
        nt.links.new(hsv.outputs["Color"], mul.inputs[6])
        return mul.outputs[2]

    grass_col = tiled_layer("textures_complete/layer_T_ground_beech_forest_leaves_02_BC_SM_obj.png", 4.8, (0.56, 0.88, 0.34, 1.0), 1.22, 1.65, 0.56)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 0.28
    noise.inputs["Detail"].default_value = 4.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (0.78, 0.84, 0.72, 1.0)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (1.08, 1.04, 0.92, 1.0)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    grass_mod = nt.nodes.new("ShaderNodeMix")
    grass_mod.data_type = "RGBA"
    grass_mod.blend_type = "MULTIPLY"
    grass_mod.inputs["Factor"].default_value = 1.0
    nt.links.new(grass_col, grass_mod.inputs[6])
    nt.links.new(ramp.outputs["Color"], grass_mod.inputs[7])

    dirt_col = tiled_layer("textures_complete/layer_L_016a_Diffuse.png", 4.2, (0.76, 0.70, 0.58, 1.0), 0.82, 0.84)
    stone_col = tiled_layer("textures_complete/layer_T_ground_beech_forest_stones_01a_BC_SM_obj.png", 3.6, (0.84, 0.80, 0.72, 1.0), 0.72, 0.92)
    water_col = tiled_layer("textures_complete/layer_L_016a_Diffuse.png", 3.0, (0.16, 0.42, 0.44, 1.0), 0.65, 0.72)

    m1 = nt.nodes.new("ShaderNodeMix")
    m1.data_type = "RGBA"
    nt.links.new(sep.outputs["Red"], m1.inputs["Factor"])
    nt.links.new(grass_mod.outputs[2], m1.inputs[6])
    nt.links.new(dirt_col, m1.inputs[7])

    m2 = nt.nodes.new("ShaderNodeMix")
    m2.data_type = "RGBA"
    nt.links.new(sep.outputs["Green"], m2.inputs["Factor"])
    nt.links.new(m1.outputs[2], m2.inputs[6])
    nt.links.new(stone_col, m2.inputs[7])

    m3 = nt.nodes.new("ShaderNodeMix")
    m3.data_type = "RGBA"
    nt.links.new(sep.outputs["Blue"], m3.inputs["Factor"])
    nt.links.new(m2.outputs[2], m3.inputs[6])
    nt.links.new(water_col, m3.inputs[7])

    nt.links.new(m3.outputs[2], bsdf.inputs["Base Color"])
    gnd.data.materials.append(mat)
    return [gnd]


def _build_scene016_material(mid: str, minfo: dict[str, Any], img_cache: dict[str, Any], style_tag: str = "default") -> Any:
    """Create EEVEE Principled BSDF material with optional foliage or timber hue re-tinting."""
    mat = bpy.data.materials.new(name=f"M_{style_tag}_{mid}")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.84
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.18
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    is_cutout = minfo["alphaMode"] == "cutout"
    tint_floor = 0.52 if not is_cutout else 0.0
    tr, tg, tb = [_srgb_lin(c, tint_floor) for c in minfo.get("tint", [1.0, 1.0, 1.0])]
    hue, sat, val = 0.50, 1.0, 1.0
    mult = [tr, tg, tb]
    ml = minfo["name"].lower()
    tl = minfo.get("albedoTex", "").lower()

    if style_tag == "green_tree":
        if "bark" in ml:
            val, mult = 0.42, [0.46, 0.37, 0.27]
        elif "leaf" in ml or "tree_l_05" in tl or "diffuse" in tl:
            hue, sat, val, mult = 0.65, 1.18, 1.12, [0.80, 1.02, 0.72]
    elif style_tag == "blossom_tree" and ("04a" in tl or "04b" in tl):
        val, mult = 1.04, [1.05, 0.94, 0.98]
    elif style_tag == "bamboo":
        val, mult = 1.10, [0.84, 1.04, 0.78]
    elif style_tag == "thatch_warm":
        if "roof_hay" in ml or "roof_hay" in tl:
            mult = [min(1.3, tr * 1.32), min(1.25, tg * 1.18), tb * 0.88]
        elif "wood" in ml or "wall" in ml:
            mult = [min(1.25, tr * 1.24), min(1.15, tg * 1.08), tb * 0.92]
    elif style_tag == "martial_wood":
        if "tile" in ml or "roof" in ml:
            mult = [tr * 0.88, tg * 0.94, min(1.15, tb * 1.08)]
        elif "wood" in ml:
            mult = [min(1.25, tr * 1.22), tg * 0.98, tb * 0.82]
    elif style_tag == "tavern_warm" and ("wood" in ml or "stairs" in ml):
        mult = [min(1.25, tr * 1.18), min(1.15, tg * 1.06), tb * 0.90]
    elif style_tag == "moss_stone":
        mult = [tr * 0.94, tg * 0.92, tb * 0.88]

    rel_tex = minfo.get("albedoTex", "")
    img = _load_image(EXTRACT_DIR / rel_tex, img_cache) if rel_tex else None
    if img is not None:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        sx, sy = minfo.get("uvScale", [1.0, 1.0])
        ox, oy = minfo.get("uvOffset", [0.0, 0.0])
        mp.inputs["Scale"].default_value = (sx if abs(sx) > 1e-4 else 1.0, sy if abs(sy) > 1e-4 else 1.0, 1.0)
        mp.inputs["Location"].default_value = (ox, oy, 0.0)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
        tx = nt.nodes.new("ShaderNodeTexImage")
        tx.image = img
        tx.interpolation = "Linear"
        nt.links.new(mp.outputs["Vector"], tx.inputs["Vector"])
        hsv = nt.nodes.new("ShaderNodeHueSaturation")
        hsv.inputs["Hue"].default_value = hue
        hsv.inputs["Saturation"].default_value = sat
        hsv.inputs["Value"].default_value = val
        nt.links.new(tx.outputs["Color"], hsv.inputs["Color"])
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.inputs[7].default_value = (mult[0], mult[1], mult[2], 1.0)
        nt.links.new(hsv.outputs["Color"], mix.inputs[6])
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        if is_cutout:
            gt = nt.nodes.new("ShaderNodeMath")
            gt.operation = "GREATER_THAN"
            gt.inputs[1].default_value = min(0.32, float(minfo.get("cutoff", 0.35)))
            nt.links.new(tx.outputs["Alpha"], gt.inputs[0])
            nt.links.new(gt.outputs["Value"], bsdf.inputs["Alpha"])
    else:
        bsdf.inputs["Base Color"].default_value = (0.04, 0.03, 0.03, 1.0) if "shadow" in ml else (0.38 * mult[0], 0.34 * mult[1], 0.28 * mult[2], 1.0)

    if hasattr(mat, "surface_render_method"):
        mat.surface_render_method = "DITHERED"
    mat.use_backface_culling = not bool(minfo.get("doubleSided", False))
    return mat


def _import_scene016_template(rel_obj: str, cache: dict[str, Any]) -> tuple[Any, list[int]]:
    if rel_obj in cache:
        return cache[rel_obj]
    abs_p = EXTRACT_DIR / rel_obj
    if not abs_p.is_file():
        cache[rel_obj] = (None, [])
        return cache[rel_obj]
    before = set(bpy.data.objects)
    bpy.ops.wm.obj_import(filepath=str(abs_p), forward_axis="Y", up_axis="Z")
    mesh_objs = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    if not mesh_objs:
        cache[rel_obj] = (None, [])
        return cache[rel_obj]
    if len(mesh_objs) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for o in mesh_objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = mesh_objs[0]
        bpy.ops.object.join()
        main_obj = bpy.context.view_layer.objects.active
    else:
        main_obj = mesh_objs[0]
    mesh_data = main_obj.data
    slot_sub_indices: list[int] = []
    for mat in mesh_data.materials:
        if mat is not None and mat.name.startswith("s_"):
            try:
                slot_sub_indices.append(int(mat.name.split(".")[0].split("_")[1]))
            except Exception:
                slot_sub_indices.append(0)
        else:
            slot_sub_indices.append(0)
    for poly in mesh_data.polygons:
        poly.use_smooth = True
    mesh_data.use_fake_user = True
    for o in list(bpy.data.objects):
        if o not in before:
            bpy.data.objects.remove(o, do_unlink=True)
    cache[rel_obj] = (mesh_data, slot_sub_indices)
    return cache[rel_obj]


def _spawn_scene016_assembly(
    prefix: str,
    indices: list[int],
    objs_meta: list[dict[str, Any]],
    mats_meta: dict[str, Any],
    mesh_cache: dict[str, Any],
    mat_cache: dict[tuple[str, str], Any],
    img_cache: dict[str, Any],
    target_px: tuple[float, float],
    yaw_deg: float = 0.0,
    scale: float = 1.0,
    z_offset: float = -0.02,
    style_tag: str = "default",
    cancel_single_rot_z: bool = False,
) -> list[Any]:
    valid_idxs = [i for i in indices if 0 <= i < len(objs_meta)]
    if not valid_idxs:
        return []
    mn = [min(objs_meta[i]["boundsMinBlender"][k] for i in valid_idxs) for k in range(3)]
    mx = [max(objs_meta[i]["boundsMaxBlender"][k] for i in valid_idxs) for k in range(3)]
    cx, cy, min_z = 0.5 * (mn[0] + mx[0]), 0.5 * (mn[1] + mx[1]), mn[2]
    tx, ty = px_to_world(target_px[0], target_px[1])
    eff_yaw = yaw_deg
    if cancel_single_rot_z and len(valid_idxs) == 1:
        orig_z = math.degrees(Matrix(objs_meta[valid_idxs[0]]["matrixBlender"]).to_euler("XYZ").z)
        eff_yaw = yaw_deg - orig_z
    m_place = (
        Matrix.Translation((tx, ty, z_offset))
        @ Euler((0.0, 0.0, math.radians(eff_yaw)), "XYZ").to_matrix().to_4x4()
        @ Matrix.Scale(scale, 4)
        @ Matrix.Translation((-cx, -cy, -min_z))
    )
    spawned: list[Any] = []
    for oi in valid_idxs:
        o_meta = objs_meta[oi]
        mesh_data, sub_indices = _import_scene016_template(o_meta["meshObj"], mesh_cache)
        if mesh_data is None:
            continue
        inst = bpy.data.objects.new(f"{prefix}_{oi}", mesh_data)
        bpy.context.scene.collection.objects.link(inst)
        inst.matrix_world = m_place @ Matrix(o_meta["matrixBlender"])
        mats = o_meta.get("materials", [])
        for slot_i, sub_i in enumerate(sub_indices):
            if slot_i < len(inst.material_slots):
                inst.material_slots[slot_i].link = "OBJECT"
                mid = mats[sub_i] if sub_i < len(mats) else (mats[-1] if mats else "")
                minfo = mats_meta.get(mid)
                if mid and minfo is not None:
                    ckey = (style_tag, mid)
                    if ckey not in mat_cache:
                        mat_cache[ckey] = _build_scene016_material(mid, minfo, img_cache, style_tag)
                    inst.material_slots[slot_i].material = mat_cache[ckey]
        spawned.append(inst)
    return spawned


def _spawn_vault_prop(
    slug: str,
    name: str,
    target_px: tuple[float, float],
    yaw_deg: float = 0.0,
    scale: float = 1.0,
    z_offset: float = -0.02,
    prop_cache: dict[str, list[Any]] | None = None,
) -> list[Any]:
    obj_path = PROPS_DIR / slug / f"{slug}.obj"
    if not obj_path.is_file():
        return []
    if prop_cache is not None and slug in prop_cache:
        created: list[Any] = []
        for t in prop_cache[slug]:
            dup = bpy.data.objects.new(f"{name}_{t.name[:14]}", t.data)
            dup.matrix_world = t.matrix_world.copy()
            bpy.context.scene.collection.objects.link(dup)
            created.append(dup)
    else:
        before = set(bpy.data.objects)
        bpy.ops.wm.obj_import(filepath=str(obj_path), forward_axis="Z", up_axis="Y")
        created = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
        for o in created:
            for poly in o.data.polygons:
                poly.use_smooth = True
            for mat in o.data.materials:
                if mat and mat.use_nodes:
                    bsdf = mat.node_tree.nodes.get("Principled BSDF")
                    if bsdf:
                        bsdf.inputs["Roughness"].default_value = 0.80
                        if "Specular IOR Level" in bsdf.inputs:
                            bsdf.inputs["Specular IOR Level"].default_value = 0.20
                    if hasattr(mat, "surface_render_method"):
                        mat.surface_render_method = "DITHERED"
        if prop_cache is not None:
            prop_cache[slug] = []
            for o in created:
                o.data.use_fake_user = True
                tmpl = bpy.data.objects.new(f"TMPL_{slug}_{o.name[:12]}", o.data)
                tmpl.matrix_world = o.matrix_world.copy()
                prop_cache[slug].append(tmpl)
    if not created:
        return []
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for o in created:
        for c in o.bound_box:
            wc = o.matrix_world @ Vector(c)
            for k in range(3):
                mn[k] = min(mn[k], wc[k])
                mx[k] = max(mx[k], wc[k])
    cx, cy, min_z = 0.5 * (mn.x + mx.x), 0.5 * (mn.y + mx.y), mn.z
    tx, ty = px_to_world(target_px[0], target_px[1])
    m_place = (
        Matrix.Translation((tx, ty, z_offset))
        @ Euler((0.0, 0.0, math.radians(yaw_deg)), "XYZ").to_matrix().to_4x4()
        @ Matrix.Scale(scale, 4)
        @ Matrix.Translation((-cx, -cy, -min_z))
    )
    for o in created:
        o.name = f"{name}_{o.name[:16]}"
        o.matrix_world = m_place @ o.matrix_world
    return created


def _make_textured_mat(name: str, tex_path: Path, img_cache: dict[str, Any], tint: tuple[float, float, float] = (1.0, 1.0, 1.0), uv_scale: tuple[float, float] = (1.0, 1.0)) -> Any:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.85
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.16
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    img = _load_image(tex_path, img_cache)
    if img is not None:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
        tx = nt.nodes.new("ShaderNodeTexImage")
        tx.image = img
        nt.links.new(mp.outputs["Vector"], tx.inputs["Vector"])
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.inputs[7].default_value = (tint[0], tint[1], tint[2], 1.0)
        nt.links.new(tx.outputs["Color"], mix.inputs[6])
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    return mat


def _build_rustic_timber_gate(gate_px: tuple[float, float], img_cache: dict[str, Any]) -> list[Any]:
    """Build low-profile orthogonal rustic timber Pailou gate centered at gate_px (0 deg)."""
    wood_mat = _make_textured_mat("M_GateLog", EXTRACT_DIR / "textures_complete" / "tex_0066_prop_logpile_01_d.png", img_cache, (0.90, 0.80, 0.68), (2.0, 2.0))
    beam_mat = _make_textured_mat("M_GateTimber", EXTRACT_DIR / "textures_complete" / "tex_0010_01_Building_wood_Entrance_01b_Albedo.png", img_cache, (1.02, 0.90, 0.76), (2.0, 1.0))
    tile_mat = _make_textured_mat("M_GateTile", EXTRACT_DIR / "textures_complete" / "tex_0065_chinese_tile_01_Albedo.png", img_cache, (0.92, 0.95, 1.02), (4.0, 1.0))
    gx, gy = px_to_world(gate_px[0], gate_px[1])
    gate_objs: list[Any] = []

    def add_box(name: str, loc: tuple[float, float, float], size: tuple[float, float, float], rot_x: float, mat: Any) -> None:
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=(rot_x, 0.0, 0.0))
        o = bpy.context.active_object
        o.name = name
        o.scale = size
        bpy.ops.object.transform_apply(scale=True)
        o.data.materials.append(mat)
        gate_objs.append(o)

    for side_tag, sx in (("West", -2.95), ("East", +2.95)):
        for fy in (-0.42, +0.42):
            bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.19, depth=2.75, location=(gx + sx, gy + fy, 1.32))
            o = bpy.context.active_object
            o.name = f"GatePost_{side_tag}_{fy:+.1f}"
            o.data.materials.append(wood_mat)
            gate_objs.append(o)
        add_box(f"GateBrace_{side_tag}", (gx + sx, gy, 0.92), (0.48, 1.15, 0.20), 0.0, beam_mat)
        add_box(f"GateCap_{side_tag}", (gx + sx, gy, 2.48), (0.58, 1.25, 0.20), 0.0, beam_mat)

    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.17, depth=7.10, location=(gx, gy, 2.62), rotation=(0.0, math.radians(90.0), 0.0))
    lintel = bpy.context.active_object
    lintel.name = "GateMainLintel"
    lintel.data.materials.append(wood_mat)
    gate_objs.append(lintel)
    add_box("GateSignPlaque", (gx, gy - 0.18, 2.84), (2.10, 0.14, 0.48), 0.0, beam_mat)
    add_box("GateRidgeBeam", (gx, gy, 3.36), (7.50, 0.22, 0.18), 0.0, wood_mat)
    add_box("GateRoofFront", (gx, gy - 0.56, 3.06), (7.75, 1.32, 0.12), math.radians(22.0), tile_mat)
    add_box("GateRoofBack", (gx, gy + 0.56, 3.06), (7.75, 1.32, 0.12), math.radians(-22.0), tile_mat)
    return gate_objs


def _build_wooden_bridge(spec: dict[str, Any], img_cache: dict[str, Any]) -> list[Any]:
    """Build straight East-West arched plank footbridge + railings across brook."""
    plank_mat = _make_textured_mat("M_BridgePlank", EXTRACT_DIR / "textures_complete" / "tex_0025_boardwalk_01-04_Albedo.png", img_cache, (1.05, 0.95, 0.84), (1.5, 1.0))
    post_mat = _make_textured_mat("M_BridgePost", EXTRACT_DIR / "textures_complete" / "tex_0066_prop_logpile_01_d.png", img_cache, (0.90, 0.80, 0.68))
    bx, by = px_to_world(float(spec["cx"]), float(spec["cy"]))
    span_m = float(spec["span_m"])
    depth_m = float(spec["depth_m"])
    half_span = span_m * 0.5
    n_planks = max(9, int(round(span_m * 2.0)) | 1)
    bridge_objs: list[Any] = []

    def add_b(name: str, loc: tuple[float, float, float], size: tuple[float, float, float], rot_y: float, mat: Any) -> None:
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=(0.0, rot_y, 0.0))
        o = bpy.context.active_object
        o.name = name
        o.scale = size
        bpy.ops.object.transform_apply(scale=True)
        o.data.materials.append(mat)
        bridge_objs.append(o)

    arch_h = 0.28
    plank_w = (span_m / n_planks) * 0.96
    for i in range(n_planks):
        frac = (i - (n_planks - 1) * 0.5) / ((n_planks - 1) * 0.5)
        px = bx + frac * half_span
        pz = 0.06 + (1.0 - frac * frac) * arch_h
        pitch = -math.atan(-2.0 * frac * arch_h / half_span)
        add_b(f"BridgePlank_{i}", (px, by, pz), (plank_w, depth_m, 0.10), pitch, plank_mat)

    rail_y = depth_m * 0.45
    for sy in (-rail_y, +rail_y):
        add_b(f"BridgeRail_{sy:+.1f}", (bx, by + sy, 0.82), (span_m, 0.10, 0.10), 0.0, post_mat)
        for sx in (-half_span * 0.92, 0.0, +half_span * 0.92):
            pz = 0.42 + (0.22 if sx == 0.0 else 0.0)
            bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.09, depth=0.92, location=(bx + sx, by + sy, pz))
            po = bpy.context.active_object
            po.name = f"BridgePost_{sx:+.1f}_{sy:+.1f}"
            po.data.materials.append(post_mat)
            bridge_objs.append(po)
    return bridge_objs


def _render_single_layout(layout: dict[str, Any], weights_path: Path, raw_w: int, raw_h: int, samples: int) -> None:
    """Build layout in Blender 5.2 and render ground_raw + occluders_raw into its work folder."""
    manifest = json.loads(SCENE016_MANIFEST.read_text(encoding="utf-8"))
    objs_meta = manifest["objects"]
    mats_meta = manifest["materials"]
    showcases = manifest["houseShowcases"]

    scene = _setup_parity_scene(raw_w, raw_h, samples)
    img_cache: dict[str, Any] = {}
    mesh_cache: dict[str, Any] = {}
    mat_cache: dict[tuple[str, str], Any] = {}
    prop_cache: dict[str, list[Any]] = {}

    ground_objs = _build_ground_and_water(weights_path, img_cache)
    occluder_objs: list[Any] = []

    mx, my, ms = layout["martial"]
    cx, cy, cs = layout["clinic"]
    fsx, fsy, fss = layout["forge_shed"]
    fhx, fhy, fhs = layout["forge_hearth"]
    tx, ty, ts = layout["tavern"]

    occluder_objs += _spawn_scene016_assembly("MartialHall", showcases[3]["objectIndices"], objs_meta, mats_meta, mesh_cache, mat_cache, img_cache, (mx, my), YAW_MARTIAL_SOUTH, ms, -0.04, "martial_wood")
    occluder_objs += _spawn_scene016_assembly("Clinic", showcases[0]["objectIndices"], objs_meta, mats_meta, mesh_cache, mat_cache, img_cache, (cx, cy), YAW_CLINIC_SOUTH, cs, -0.04, "thatch_warm")
    occluder_objs += _spawn_scene016_assembly("ForgeShed", [415], objs_meta, mats_meta, mesh_cache, mat_cache, img_cache, (fsx, fsy), YAW_FORGE_SHED_SOUTH, fss, -0.02, "thatch_warm")
    occluder_objs += _spawn_scene016_assembly("ForgeChimney", [838], objs_meta, mats_meta, mesh_cache, mat_cache, img_cache, (fhx, fhy), YAW_FORGE_HEARTH_SOUTH, fhs, -0.02)
    occluder_objs += _spawn_scene016_assembly("Tavern", showcases[4]["objectIndices"], objs_meta, mats_meta, mesh_cache, mat_cache, img_cache, (tx, ty), YAW_TAVERN_SOUTH, ts, -0.04, "tavern_warm")

    sx, sy = layout["stall"]
    occluder_objs += _spawn_vault_prop("03_object_street_stall_02d", "MarketStall", (sx, sy), 0.0, 1.08, -0.02, prop_cache)
    occluder_objs += _build_rustic_timber_gate(layout["gate_px"], img_cache)

    for tag, fx, fy, yaw in layout["fences"]:
        occluder_objs += _spawn_vault_prop("pf_wall_logs_04_5", tag, (fx, fy), yaw, 0.98, -0.02, prop_cache)

    csx, csy, csyaw, css = layout["clinic_shelf"]
    occluder_objs += _spawn_scene016_assembly("ClinicShelf", [323], objs_meta, mats_meta, mesh_cache, mat_cache, img_cache, (csx, csy), csyaw, css, -0.02)
    for slug, name, ppx, yaw, sc in layout["props"]:
        occluder_objs += _spawn_vault_prop(slug, name, ppx, yaw, sc, -0.02, prop_cache)

    occluder_objs += _spawn_scene016_assembly("EastDeck", [1011], objs_meta, mats_meta, mesh_cache, mat_cache, img_cache, layout["deck_px"], 0.0, 0.88, -0.02, cancel_single_rot_z=True)
    occluder_objs += _build_wooden_bridge(layout["bridge"], img_cache)

    for oi, rx, ry, yaw, sc in layout["stepstones"]:
        ground_objs += _spawn_scene016_assembly("StepStone", [oi], objs_meta, mats_meta, mesh_cache, mat_cache, img_cache, (rx, ry), yaw, sc, -0.05, "moss_stone", cancel_single_rot_z=True)
    for oi, rx, ry, sc in layout["creek_rocks"]:
        ground_objs += _spawn_scene016_assembly("CreekRock", [oi], objs_meta, mats_meta, mesh_cache, mat_cache, img_cache, (rx, ry), 0.0, sc, -0.14, "moss_stone")
    for oi, bx, by, sc in layout["bamboo"]:
        occluder_objs += _spawn_scene016_assembly("Bamboo", [oi], objs_meta, mats_meta, mesh_cache, mat_cache, img_cache, (bx, by), 20.0, sc, -0.05, "bamboo")
    for oi, tx_p, ty_p, sc in layout["green_trees"]:
        occluder_objs += _spawn_scene016_assembly("VillageTree", [oi], objs_meta, mats_meta, mesh_cache, mat_cache, img_cache, (tx_p, ty_p), 0.0, sc, -0.05, "green_tree")
    for oi, bx, by, sc in layout["blossoms"]:
        occluder_objs += _spawn_scene016_assembly("BlossomTree", [oi], objs_meta, mats_meta, mesh_cache, mat_cache, img_cache, (bx, by), 0.0, sc, -0.05, "blossom_tree")

    out_dir = HD_WORK_DIR / f"layout_{layout['id']}"
    out_dir.mkdir(parents=True, exist_ok=True)
    for o in occluder_objs:
        o.visible_camera = False
    for g in ground_objs:
        g.is_holdout = False
        g.visible_camera = True
    scene.render.film_transparent = False
    scene.render.filepath = str(out_dir / "ground_raw.png")
    bpy.ops.render.render(write_still=True)

    for o in occluder_objs:
        o.visible_camera = True
    for g in ground_objs:
        g.is_holdout = True
    scene.render.film_transparent = True
    scene.render.filepath = str(out_dir / "occluders_raw.png")
    bpy.ops.render.render(write_still=True)
    print(f"BLENDER_LAYOUT_{layout['id']}_DONE")


def main() -> None:
    if IN_BLENDER:
        argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
        p = argparse.ArgumentParser()
        p.add_argument("--layouts", required=True)
        p.add_argument("--raw-w", type=int, default=4000)
        p.add_argument("--raw-h", type=int, default=2560)
        p.add_argument("--samples", type=int, default=16)
        args = p.parse_args(argv)
        for lid in [s.strip().upper() for s in args.layouts.split(",") if s.strip()]:
            wpath = HD_WORK_DIR / f"layout_{lid}" / "terrain_weights.png"
            _render_single_layout(LAYOUTS[lid], wpath, args.raw_w, args.raw_h, args.samples)
        return

    from wuxia_pipeline.constants import load_pipeline_config
    from wuxia_pipeline.pixel_hd_map import (
        build_layout_terrain_weight_map,
        build_layouts_compare_strip,
        composite_grounded_sprites,
        process_pixel_hd_passes,
    )

    parser = argparse.ArgumentParser(description="Build & Pixel-HD post-process Thanh Phong Thon options A, B, C.")
    parser.add_argument("--config", type=Path, default=None)
    parser.add_argument("--layout", default="all", help="A, B, C, comma list, or 'all'")
    parser.add_argument("--postprocess-only", action="store_true")
    parser.add_argument("--samples", type=int, default=16)
    args = parser.parse_args()

    cfg = load_pipeline_config(args.config)
    layout_ids = ["A", "B", "C"] if args.layout.lower() == "all" else [s.strip().upper() for s in args.layout.split(",") if s.strip()]

    for lid in layout_ids:
        wdir = HD_WORK_DIR / f"layout_{lid}"
        wdir.mkdir(parents=True, exist_ok=True)
        build_layout_terrain_weight_map(LAYOUTS[lid]["terrain"], wdir / "terrain_weights.png", TARGET_W, TARGET_H)

    if not args.postprocess_only:
        subprocess.run(
            [
                cfg["blender_exe"], "--background", "--python", str(Path(__file__).resolve()), "--",
                "--layouts", ",".join(layout_ids), "--raw-w", str(TARGET_W * 2), "--raw-h", str(TARGET_H * 2),
                "--samples", str(args.samples),
            ],
            check=True,
        )

    compare_items: list[tuple[str, Path, int]] = []
    for lid in layout_ids:
        spec = LAYOUTS[lid]
        wdir = HD_WORK_DIR / f"layout_{lid}"
        clean_tmp = wdir / "clean_tmp.png"
        out_path = PREVIEWS_DIR / spec["out_name"]
        clean_im = process_pixel_hd_passes(wdir / "ground_raw.png", wdir / "occluders_raw.png", clean_tmp, TARGET_W, TARGET_H)
        composite_grounded_sprites(clean_im, PACKS_DIR, out_path, placements=spec["chars"])
        compare_items.append((spec["title"], out_path, int(spec.get("detail_cx", 1000))))
        print(f"SAVED LAYOUT {lid} -> {out_path}")

    if len(compare_items) == 3:
        cmp_path = PREVIEWS_DIR / "map_tpt_layouts_ABC_compare.png"
        build_layouts_compare_strip(compare_items, cmp_path)
        print(f"SAVED COMPARE -> {cmp_path}")


if __name__ == "__main__":
    main()
