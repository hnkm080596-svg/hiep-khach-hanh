"""Reusable full-scene tiled Unified Cel Anime renderer & publisher (Scene10 default).

Uses wuxia_pipeline.cel_anime_shaders for Panel-C-locked Cel Anime materials
and warm-brown solid-geometry Freestyle linework while preserving existing
living-layers.json / manifest.json / bundle.json layout coordinates 100%.

Usage (CLI launches Blender 5.2 then composes tiles/water/layers):
  python tools/wuxia-sprite-pipeline/render_fullscene_cel_anime.py
  python tools/wuxia-sprite-pipeline/render_fullscene_cel_anime.py --only compose
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np

PIPELINE_DIR = Path(__file__).resolve().parent
WORKSPACE_ROOT = PIPELINE_DIR.parent.parent
if str(PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(PIPELINE_DIR))

DEFAULT_EXTRACT_DIR = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\cdaa1dd3-beb4-4f3b-825c-f1f93f8d5c97\scratch\_scene10_full"
)
DEFAULT_STAGE_DIR = PIPELINE_DIR / "work" / "_cel_scene10_stage"
DEFAULT_PUBLIC_DIR = WORKSPACE_ROOT / "public" / "assets" / "maps" / "thanh_phong_thon"
BLENDER_EXE = Path(r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe")

# Scene10 locked camera & tile grid constants (0.00px drift against MCS bundle).
SCENE10_CFG = {
    "fullW": 5400,
    "fullH": 3600,
    "nx": 3,
    "ny": 2,
    "tw": 1800,
    "th": 1800,
    "tilePad": 32,
    "pxPerM": 43.39,
    "elevDeg": 24.0,
    "yawDeg": 15.0,
    "target": [277.5, 224.0, 10.0],
    "distM": 180.0,
    "waterBandY": [1416, 2180],
    "waterFps": 6,
}

SOLID_LAYER_PREFIXES = ("hut", "shed", "fence", "props_cart", "lamp", "rock", "cliff")

IN_BLENDER = False
try:
    import bpy  # type: ignore[import-not-found]
    from mathutils import Euler, Matrix, Vector  # type: ignore[import-not-found]

    IN_BLENDER = True
except ImportError:
    bpy = None  # type: ignore[assignment]


def _is_solid_layer_id(lid: str) -> bool:
    return any(lid == p or lid.startswith(p + "_") for p in SOLID_LAYER_PREFIXES)


def _aim_object_at(obj: Any, target: tuple[float, float, float]) -> None:
    direction = Vector(target) - obj.location
    rot_quat = direction.to_track_quat("-Z", "Y")
    obj.rotation_euler = rot_quat.to_euler()


def _proj_pt_cam(
    wpt: tuple[float, float, float],
    tgt: Any,
    cr: Any,
    cu: Any,
    full_w: int,
    full_h: int,
    px_per_m: float,
) -> tuple[float, float]:
    d = Vector(wpt) - tgt
    return full_w * 0.5 + float(d.dot(cr)) * px_per_m, full_h * 0.5 - float(d.dot(cu)) * px_per_m


def _set_vis(objs: list[Any], *, visible_cam: bool, holdout: bool, hidden: bool = False) -> None:
    for o in objs:
        o.hide_render = hidden
        o.visible_camera = visible_cam
        o.is_holdout = holdout


def _load_img(path: str | Path, cs: str, cache: dict[str, Any]) -> Any:
    k = f"{path}|{cs}"
    if k not in cache:
        im = bpy.data.images.load(str(path), check_existing=True)
        try:
            im.colorspace_settings.name = cs
        except Exception:
            pass
        cache[k] = im
    return cache[k]


def _make_native_mat(mid: str, minfo: dict[str, Any], extract_dir: Path, img_cache: dict[str, Any]) -> tuple[Any, bool]:
    """Build Principled BSDF base material and return (material, is_cutout)."""
    mat = bpy.data.materials.new(f"CelBase_{mid}")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.86
    mname_lo = minfo.get("name", "").lower()
    rel = minfo.get("albedoTex", "")
    tex_path = (extract_dir / rel) if rel else None

    if "foam" in mname_lo or "fulid_alpha" in mname_lo:
        if tex_path and tex_path.is_file():
            ti = nt.nodes.new("ShaderNodeTexImage")
            ti.image = _load_img(tex_path, "sRGB", img_cache)
            bsdf.inputs["Base Color"].default_value = (0.78, 0.94, 0.96, 1.0)
            if "foam" in mname_lo:
                lum = nt.nodes.new("ShaderNodeRGBToBW")
                nt.links.new(ti.outputs["Color"], lum.inputs["Color"])
                nt.links.new(lum.outputs["Val"], bsdf.inputs["Alpha"])
            else:
                nt.links.new(ti.outputs["Alpha"], bsdf.inputs["Alpha"])
            if hasattr(mat, "surface_render_method"):
                mat.surface_render_method = "DITHERED"
            mat.use_backface_culling = False
        return mat, True

    is_cutout = False
    if tex_path and tex_path.is_file():
        ti = nt.nodes.new("ShaderNodeTexImage")
        ti.image = _load_img(tex_path, "sRGB", img_cache)
        ti.interpolation = "Linear"
        us = minfo.get("uvScale", [1.0, 1.0])
        uo = minfo.get("uvOffset", [0.0, 0.0])
        if us != [1.0, 1.0] or uo != [0.0, 0.0]:
            tc = nt.nodes.new("ShaderNodeTexCoord")
            mp = nt.nodes.new("ShaderNodeMapping")
            mp.inputs["Location"].default_value = (uo[0], uo[1], 0.0)
            mp.inputs["Scale"].default_value = (
                us[0] if abs(us[0]) > 1e-4 else 1.0,
                us[1] if abs(us[1]) > 1e-4 else 1.0,
                1.0,
            )
            nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
            nt.links.new(mp.outputs["Vector"], ti.inputs["Vector"])

        tint = minfo.get("tint", [1.0, 1.0, 1.0])
        if tint != [1.0, 1.0, 1.0]:
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            mix.inputs[7].default_value = (tint[0], tint[1], tint[2], 1.0)
            nt.links.new(ti.outputs["Color"], mix.inputs[6])
            nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        else:
            nt.links.new(ti.outputs["Color"], bsdf.inputs["Base Color"])

        is_solid = any(
            tok in mname_lo
            for tok in (
                "cliff",
                "rock",
                "bark",
                "stump",
                "trunk",
                "03 object",
                "02 furniture",
                "03 furniture",
                "wood_",
                "chinese_",
                "boardwalk",
                "fence",
                "logpile",
            )
        )
        is_cutout = (not is_solid) and (minfo.get("alphaMode") == "cutout")
        if is_cutout:
            nt.links.new(ti.outputs["Alpha"], bsdf.inputs["Alpha"])
            if hasattr(mat, "surface_render_method"):
                mat.surface_render_method = "DITHERED"
            if "Alpha Threshold" in bsdf.inputs:
                bsdf.inputs["Alpha Threshold"].default_value = float(minfo.get("cutoff", 0.35))
            mat.use_backface_culling = False
        else:
            mat.use_backface_culling = not bool(minfo.get("doubleSided", False))
    else:
        if mname_lo == "00_shadows":
            bsdf.inputs["Base Color"].default_value = (0.14, 0.12, 0.10, 1.0)
        else:
            tint = minfo.get("tint", [0.65, 0.60, 0.54])
            bsdf.inputs["Base Color"].default_value = (tint[0], tint[1], tint[2], 1.0)
    return mat, is_cutout


def _build_terrain_base(ter_meta: dict[str, Any], extract_dir: Path, img_cache: dict[str, Any]) -> Any:
    """Import terrain mesh with Cel-harmonized mossy forest floor & warm sandstone path."""
    before = set(bpy.data.objects)
    bpy.ops.wm.obj_import(filepath=str(extract_dir / ter_meta["obj"]), forward_axis="Y", up_axis="Z")
    ter_obj = [o for o in bpy.data.objects if o not in before and o.type == "MESH"][0]
    ter_obj.name = "CelScene_Terrain"
    for p in ter_obj.data.polygons:
        p.use_smooth = True

    t_mat = bpy.data.materials.new("M_CelTerrainBase")
    t_mat.use_nodes = True
    nt = t_mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # Smooth noisy dark dead-leaf speckles on T0/T2 toward soft spring moss/meadow while brightening T4 path.
    meadow_mix: dict[int, tuple[float, tuple[float, float, float]]] = {
        0: (0.62, (0.14, 0.24, 0.08)),
        2: (0.45, (0.16, 0.26, 0.09)),
    }
    layer_tints: dict[int, tuple[float, float, float]] = {
        4: (1.24, 1.16, 1.00),   # T4 courtyard dirt trail -> clean warm sunlit sandstone
    }

    tc = nt.nodes.new("ShaderNodeTexCoord")
    repeats = ter_meta["layerTileRepeats"]
    diff_outs: list[Any] = []
    for li, rel in enumerate(ter_meta["diffuseLayers"]):
        rep = float(repeats[li])
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (rep, rep, 1.0)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
        nd = nt.nodes.new("ShaderNodeTexImage")
        nd.image = _load_img(extract_dir / rel, "sRGB", img_cache)
        nd.interpolation = "Linear"
        nt.links.new(mp.outputs["Vector"], nd.inputs["Vector"])
        cur_out = nd.outputs["Color"]
        if li in meadow_mix:
            fac, mcol = meadow_mix[li]
            m_n = nt.nodes.new("ShaderNodeMix")
            m_n.data_type = "RGBA"
            m_n.blend_type = "MIX"
            m_n.inputs["Factor"].default_value = fac
            nt.links.new(cur_out, m_n.inputs[6])
            m_n.inputs[7].default_value = (*mcol, 1.0)
            cur_out = m_n.outputs[2]
        if li in layer_tints:
            tint_n = nt.nodes.new("ShaderNodeMix")
            tint_n.data_type = "RGBA"
            tint_n.blend_type = "MULTIPLY"
            tint_n.inputs["Factor"].default_value = 1.0
            tint_n.inputs[7].default_value = (*layer_tints[li], 1.0)
            nt.links.new(cur_out, tint_n.inputs[6])
            cur_out = tint_n.outputs[2]
        diff_outs.append(cur_out)

    splats = ter_meta["splatMasks"]
    cur = diff_outs[0]
    for li in range(1, len(diff_outs)):
        lk = f"L{li}"
        if lk not in splats:
            continue
        mn = nt.nodes.new("ShaderNodeTexImage")
        mn.image = _load_img(extract_dir / splats[lk], "Non-Color", img_cache)
        mn.interpolation = "Linear"
        mn.extension = "EXTEND"
        nt.links.new(tc.outputs["UV"], mn.inputs["Vector"])
        mx = nt.nodes.new("ShaderNodeMix")
        mx.data_type = "RGBA"
        nt.links.new(mn.outputs["Color"], mx.inputs["Factor"])
        nt.links.new(cur, mx.inputs[6])
        nt.links.new(diff_outs[li], mx.inputs[7])
        cur = mx.outputs[2]

    nt.links.new(cur, bsdf.inputs["Base Color"])
    ter_obj.data.materials.clear()
    ter_obj.data.materials.append(t_mat)
    return ter_obj


def _import_obj_mesh(obj_path: Path, cache: dict[str, Any]) -> tuple[Any, list[int]] | tuple[None, list[int]]:
    k = str(obj_path)
    if k in cache:
        return cache[k]
    if not obj_path.is_file():
        cache[k] = (None, [])
        return cache[k]
    before = set(bpy.data.objects)
    bpy.ops.wm.obj_import(filepath=k, forward_axis="Y", up_axis="Z")
    mos = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    if not mos:
        cache[k] = (None, [])
        return cache[k]
    if len(mos) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for o in mos:
            o.select_set(True)
        bpy.context.view_layer.objects.active = mos[0]
        bpy.ops.object.join()
        main_o = bpy.context.view_layer.objects.active
    else:
        main_o = mos[0]
    md = main_o.data
    subs: list[int] = []
    for m in md.materials:
        if m is not None and m.name.startswith("s_"):
            try:
                subs.append(int(m.name.split(".")[0].split("_")[1]))
            except Exception:
                subs.append(0)
        else:
            subs.append(0)
    for p in md.polygons:
        p.use_smooth = True
    md.use_fake_user = True
    for o in list(bpy.data.objects):
        if o not in before:
            bpy.data.objects.remove(o, do_unlink=True)
    cache[k] = (md, subs)
    return cache[k]


def _bucket_scene10_id(om: dict[str, Any], state: dict[str, Any]) -> str:
    """Assign Scene10 object metadata deterministically to exact living-layers bucket ID."""
    pref_lo = om["prefab"].lower()
    b0, b1 = om["boundsMinBlender"], om["boundsMaxBlender"]
    ox = 0.5 * (float(b0[0]) + float(b1[0]))
    oy = 0.5 * (float(b0[1]) + float(b1[1]))

    if pref_lo == "01 building_/01 building_wood_house_01":
        return "hut_west"
    if pref_lo == "01 building_/01 building_wood_house_01a":
        return "hut_north"
    if any(k in pref_lo for k in ("cabinet_16c", "medicine_shelf_01", "medicine_shelf_02", "blacksmith_09b")):
        return "hut_west"
    if any(k in pref_lo for k in ("shelf_01b", "bed_02a", "wine_shelf_02b", "street stall_01b", "medicine_11", "vat_01a")):
        return "hut_north"
    if any(
        k in pref_lo
        for k in ("pf_shed_02", "pf_logpile_01", "prefab_trunks", "tree_stump_03", "wood_fence_type_02_b_post")
    ):
        return "shed_sw_woodpile"
    if "pf_fence_02_double (1)" in pref_lo or "pf_fence_02_double (2)" in pref_lo:
        return "fence_east_trail"
    if "pf_fence_02" in pref_lo:
        return "fence_south_west" if ox < 266.0 else "fence_south_east"
    if "boardwalk_fence_01 (2)" in pref_lo:
        return "fence_south_east"
    if "boardwalk_fence_01" in pref_lo:
        return "fence_garden_north"
    if "carts_02" in pref_lo or "blacksmith_08d" in pref_lo:
        return "props_cart_west"
    if any(k in pref_lo for k in ("carts_01", "vase_02e", "vat_01", "goods_03")):
        return "props_cart_east"
    if "carrot" in pref_lo:
        return "props_garden_carrots"
    if "lamp_03c" in pref_lo:
        state["lamp"] += 1
        return f"lamp_{state['lamp']:02d}"
    if "rock_granite" in pref_lo:
        state["rock"] += 1
        return f"rock_granite_{state['rock']:02d}"
    if "reddeliciousapple" in pref_lo:
        state["apple"] += 1
        return f"tree_apple_{state['apple']:02d}"
    if "bamboo" in pref_lo:
        for bc in state["bamboos"]:
            if math.hypot(ox - bc["wx"], oy - bc["wy"]) < 1.6:
                return bc["lid"]
        lid = f"bamboo_{len(state['bamboos']) + 1:02d}"
        state["bamboos"].append({"wx": ox, "wy": oy, "lid": lid})
        return lid
    if "cliff" in pref_lo:
        state["cliff"] += 1
        return f"cliff_{state['cliff']:02d}"
    for bu in state["bushes"]:
        if math.hypot(ox - bu["wx"], oy - bu["wy"]) < 4.5:
            return bu["lid"]
    lid = f"bush_{len(state['bushes']) + 1:02d}"
    state["bushes"].append({"wx": ox, "wy": oy, "lid": lid})
    return lid


def _assign_slots(obj_mats: dict[Any, list[Any]]) -> None:
    for obj, mats in obj_mats.items():
        for si, m in enumerate(mats):
            if si < len(obj.material_slots) and m is not None:
                obj.material_slots[si].material = m


def render_blender(
    extract_dir: Path,
    stage_dir: Path,
    pub_dir: Path,
    samples: int,
    *,
    floor_only: bool = False,
) -> None:
    from wuxia_pipeline.cel_anime_shaders import (
        build_cel_water_material,
        convert_material_cel,
        make_holdout_material,
        make_white_emission_material,
        setup_cel_color_management,
        setup_cel_freestyle,
        setup_cel_lighting,
    )

    t_start = time.perf_counter()
    cfg = SCENE10_CFG
    full_w, full_h = cfg["fullW"], cfg["fullH"]
    nx, ny, tw, th, pad = cfg["nx"], cfg["ny"], cfg["tw"], cfg["th"], cfg["tilePad"]
    px_per_m = cfg["pxPerM"]
    wy0, wy1 = cfg["waterBandY"]
    wh_band = wy1 - wy0

    living = json.loads((pub_dir / "living-layers.json").read_text(encoding="utf-8"))
    living_by_id = {d["id"]: d for d in living["depthLayers"]}

    raw_dir = stage_dir / "_raw"
    tiles_dir = raw_dir / "tiles"
    water_dir = raw_dir / "water"
    layers_dir = raw_dir / "layers"
    lines_sil_dir = raw_dir / "layers_sil"
    lines_cre_dir = raw_dir / "layers_crease"
    for d in (raw_dir, tiles_dir, water_dir, layers_dir, lines_sil_dir, lines_cre_dir):
        d.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = samples
    scene.eevee.use_shadows = True
    scene.eevee.shadow_resolution_scale = 1.0
    scene.eevee.use_raytracing = False
    scene.eevee.use_fast_gi = False
    scene.render.resolution_percentage = 100
    scene.render.filter_size = 1.0
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.compression = 15

    world = bpy.data.worlds.new("CelSceneWorld")
    scene.world = world
    world.use_nodes = True
    bg_node = world.node_tree.nodes.get("Background")
    if bg_node:
        bg_node.inputs["Color"].default_value = (0.76, 0.85, 0.95, 1.0)
        bg_node.inputs["Strength"].default_value = 0.65

    sun_d = bpy.data.lights.new("WarmCelSun", type="SUN")
    sun_d.energy = 3.65
    sun_d.angle = math.radians(2.0)
    sun = bpy.data.objects.new("WarmCelSun", sun_d)
    sun.rotation_euler = Euler((math.radians(52.0), math.radians(8.0), math.radians(-36.0)), "XYZ")
    scene.collection.objects.link(sun)

    fill_d = bpy.data.lights.new("CoolCelFill", type="SUN")
    fill_d.energy = 1.05
    fill_d.use_shadow = False
    fill = bpy.data.objects.new("CoolCelFill", fill_d)
    fill.rotation_euler = Euler((math.radians(50.0), math.radians(-10.0), math.radians(135.0)), "XYZ")
    scene.collection.objects.link(fill)

    data = json.loads((extract_dir / "scene10_complete.json").read_text(encoding="utf-8"))
    img_cache: dict[str, Any] = {}
    mesh_cache: dict[str, Any] = {}
    base_mat_cache: dict[str, tuple[Any, bool]] = {}
    mats = data["materials"]

    def get_base_mat(mid: str) -> tuple[Any, bool]:
        if mid not in base_mat_cache:
            base_mat_cache[mid] = _make_native_mat(mid, mats[mid], extract_dir, img_cache)
        return base_mat_cache[mid]

    ter_obj = _build_terrain_base(data["terrain"], extract_dir, img_cache)
    water_mat, mp_a, mp_b, mix_n = build_cel_water_material()

    cam_d = bpy.data.cameras.new("CelSceneCam")
    cam_d.type = "ORTHO"
    cam_d.sensor_fit = "HORIZONTAL"
    cam_d.clip_start = 0.2
    cam_d.clip_end = 700.0
    cam = bpy.data.objects.new("CelSceneCam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    elev = math.radians(cfg["elevDeg"])
    yaw = math.radians(cfg["yawDeg"])
    dir_to_cam = Vector((math.cos(elev) * math.sin(yaw), -math.cos(elev) * math.cos(yaw), math.sin(elev)))
    tgt_vec = Vector(cfg["target"])
    base_loc = tgt_vec + dir_to_cam * cfg["distM"]
    cam.location = base_loc
    _aim_object_at(cam, tuple(cfg["target"]))
    bpy.context.view_layer.update()

    R = cam.matrix_world.to_3x3()
    cam_right = (R @ Vector((1.0, 0.0, 0.0))).normalized()
    cam_up = (R @ Vector((0.0, 1.0, 0.0))).normalized()

    bg_terrain_only = [ter_obj]
    water_objs: list[Any] = []
    waterfall_objs: list[Any] = []
    floor_arch_objs: list[Any] = []
    layer_buckets: dict[str, list[Any]] = {}
    solid_freestyle_objs: list[Any] = []

    bstate = {"lamp": 0, "rock": 0, "apple": 0, "cliff": 0, "bamboos": [], "bushes": []}
    for oi, om in enumerate(data["objects"]):
        md, subs = _import_obj_mesh(extract_dir / om["meshObj"], mesh_cache)
        if md is None:
            continue
        inst = bpy.data.objects.new(f"S10_{oi}", md)
        scene.collection.objects.link(inst)
        inst.matrix_world = Matrix(om["matrixBlender"])
        pl = om["path"].lower()
        mids = om["materials"]

        if om["isWater"]:
            water_objs.append(inst)
            for si in range(len(inst.material_slots)):
                inst.material_slots[si].link = "OBJECT"
                inst.material_slots[si].material = water_mat
            continue

        inst_has_cutout = False
        for si, sub_i in enumerate(subs):
            if si < len(inst.material_slots):
                mid = mids[sub_i] if sub_i < len(mids) else (mids[-1] if mids else "")
                if mid in mats:
                    bm, is_cut = get_base_mat(mid)
                    inst.material_slots[si].link = "OBJECT"
                    inst.material_slots[si].material = bm
                    if is_cut:
                        inst_has_cutout = True

        if "alpha_waterfall" in pl:
            waterfall_objs.append(inst)
            continue
        if "boardwalk_02" in pl or "wood_stairs_01" in pl or "wood_ground_01" in pl:
            floor_arch_objs.append(inst)
            continue

        lid = _bucket_scene10_id(om, bstate)
        layer_buckets.setdefault(lid, []).append(inst)
        if _is_solid_layer_id(lid) and not inst_has_cutout:
            solid_freestyle_objs.append(inst)

    all_depth_objs = [o for objs in layer_buckets.values() for o in objs]
    bg_all_floor = bg_terrain_only + water_objs + waterfall_objs + floor_arch_objs

    # Build Freestyle collections (solid floor bridges vs solid depth architecture/rocks ONLY).
    floor_arch_coll = bpy.data.collections.new("CelFloorArchLined")
    scene.collection.children.link(floor_arch_coll)
    for o in floor_arch_objs:
        floor_arch_coll.objects.link(o)

    depth_solid_coll = bpy.data.collections.new("CelDepthArchLined")
    scene.collection.children.link(depth_solid_coll)
    for o in solid_freestyle_objs:
        depth_solid_coll.objects.link(o)

    # Snapshot base materials & convert into cached Cel Anime / Holdout / White materials.
    orig_terrain = {o: [s.material for s in o.material_slots] for o in bg_terrain_only}
    orig_floor_arch = {o: [s.material for s in o.material_slots] for o in floor_arch_objs}
    orig_waterfall = {o: [s.material for s in o.material_slots] for o in waterfall_objs}
    orig_depth = {o: [s.material for s in o.material_slots] for o in all_depth_objs}

    cel_cache: dict[tuple[str, str], Any] = {}
    hold_cache: dict[str, Any] = {}
    white_cache: dict[str, Any] = {}

    def map_cel(src_map: dict[Any, list[Any]], mode: str) -> dict[Any, list[Any]]:
        out_m: dict[Any, list[Any]] = {}
        for o, ms in src_map.items():
            res = []
            for m in ms:
                if m is None:
                    res.append(None)
                    continue
                k = (m.name, mode)
                if k not in cel_cache:
                    cel_cache[k] = convert_material_cel(m, mode)
                res.append(cel_cache[k])
            out_m[o] = res
        return out_m

    def map_special(src_map: dict[Any, list[Any]], fn: Any, cache: dict[str, Any]) -> dict[Any, list[Any]]:
        return {o: [fn(m, cache) for m in ms] for o, ms in src_map.items()}

    cel_terrain = map_cel(orig_terrain, "anime_ground")
    cel_floor_arch = map_cel(orig_floor_arch, "anime_env")
    cel_waterfall = map_cel(orig_waterfall, "anime_env")
    cel_depth_solid = map_cel({o: orig_depth[o] for lid, objs in layer_buckets.items() if _is_solid_layer_id(lid) for o in objs}, "anime_env")
    cel_depth_fol = map_cel({o: orig_depth[o] for lid, objs in layer_buckets.items() if not _is_solid_layer_id(lid) for o in objs}, "anime_tree_auto")

    hold_terrain = map_special(orig_terrain, make_holdout_material, hold_cache)
    hold_arch = map_special(orig_floor_arch, make_holdout_material, hold_cache)
    hold_waterfall = map_special(orig_waterfall, make_holdout_material, hold_cache)
    hold_water = {wo: [make_holdout_material(None, hold_cache) for _ in wo.material_slots] for wo in water_objs}

    white_terrain = map_special(orig_terrain, make_white_emission_material, white_cache)
    white_arch = map_special(orig_floor_arch, make_white_emission_material, white_cache)
    white_depth = map_special(orig_depth, make_white_emission_material, white_cache)
    white_waterfall = map_special(orig_waterfall, make_white_emission_material, white_cache)
    white_water = {wo: [make_white_emission_material(None, white_cache) for _ in wo.material_slots] for wo in water_objs}

    setup_cel_color_management(scene)
    setup_cel_lighting(scene)

    def _set_cam_rect(x0: float, y0: float, rw: int, rh: int) -> None:
        scene.render.resolution_x = rw
        scene.render.resolution_y = rh
        cam_d.ortho_scale = rw / px_per_m
        tcx = x0 + rw * 0.5
        tcy = y0 + rh * 0.5
        du_m = (tcx - full_w * 0.5) / px_per_m
        dv_m = (full_h * 0.5 - tcy) / px_per_m
        cam.location = base_loc + cam_right * du_m + cam_up * dv_m

    # 1. Floor tiles color (6 tiles of 1864x1864 with 32px apron, Freestyle OFF).
    _assign_slots(cel_terrain)
    _assign_slots(cel_floor_arch)
    _assign_slots(cel_waterfall)
    _set_vis(bg_all_floor, visible_cam=True, holdout=False)
    _set_vis(all_depth_objs, visible_cam=False, holdout=False)
    scene.render.use_freestyle = False
    scene.render.film_transparent = False
    scene.render.image_settings.color_mode = "RGB"
    scene.eevee.taa_render_samples = samples

    rw_t, rh_t = tw + 2 * pad, th + 2 * pad
    for iy in range(ny):
        for ix in range(nx):
            _set_cam_rect(ix * tw - pad, iy * th - pad, rw_t, rh_t)
            scene.render.filepath = str(tiles_dir / f"floor_color_{iy}_{ix}.png")
            bpy.ops.render.render(write_still=True)

    if floor_only:
        print(f"[CEL SCENE10 FLOOR-ONLY DONE] {time.perf_counter() - t_start:.1f}s")
        return

    # 2. Animated water mask & 8 Cel stream frames (3 horizontal tiles covering waterBandY).
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = "RGBA"
    scene.eevee.taa_render_samples = 2
    _assign_slots(hold_terrain)
    _assign_slots(hold_arch)
    _assign_slots(hold_waterfall)
    for wo in water_objs:
        for si in range(len(wo.material_slots)):
            wo.material_slots[si].material = white_cache["__solid__"] if "__solid__" in white_cache else make_white_emission_material(None, white_cache)
    _set_vis(bg_terrain_only + floor_arch_objs + waterfall_objs, visible_cam=True, holdout=True)
    _set_vis(water_objs, visible_cam=True, holdout=False)
    _set_vis(all_depth_objs, visible_cam=False, holdout=False)
    rh_w = wh_band + 2 * pad
    for ix in range(nx):
        _set_cam_rect(ix * tw - pad, wy0 - pad, rw_t, rh_w)
        scene.render.filepath = str(water_dir / f"water_mask_c{ix}.png")
        bpy.ops.render.render(write_still=True)

    # Restore floor & water cel materials for water ripple pass (8 frames).
    _assign_slots(cel_terrain)
    _assign_slots(cel_floor_arch)
    _assign_slots(cel_waterfall)
    for wo in water_objs:
        for si in range(len(wo.material_slots)):
            wo.material_slots[si].material = water_mat
    _set_vis(bg_all_floor, visible_cam=True, holdout=False)
    scene.render.film_transparent = False
    scene.render.image_settings.color_mode = "RGB"
    scene.eevee.taa_render_samples = max(6, samples // 2)
    for k in range(8):
        p1 = k / 8.0
        p2 = ((k + 4) % 8) / 8.0
        blend_w = 1.0 - abs(2.0 * p1 - 1.0)
        mp_a.inputs["Location"].default_value = (p1 * 1.4, p1 * 0.7, 0.0)
        mp_b.inputs["Location"].default_value = (p2 * 1.4 + 2.3, p2 * 0.7 + 3.7, 0.0)
        mix_n.inputs[0].default_value = blend_w
        for ix in range(nx):
            _set_cam_rect(ix * tw - pad, wy0 - pad, rw_t, rh_w)
            scene.render.filepath = str(water_dir / f"water_f{k:02d}_c{ix}.png")
            bpy.ops.render.render(write_still=True)

    # 3. All 166 depthLayers RGBA color at exact living-layers.json { x, y, width, height }.
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.use_freestyle = False
    scene.eevee.taa_render_samples = max(8, min(samples, 12))
    _assign_slots(hold_terrain)
    _assign_slots(hold_arch)
    _assign_slots(hold_waterfall)
    _assign_slots(hold_water)
    _assign_slots(cel_depth_solid)
    _assign_slots(cel_depth_fol)
    _set_vis(bg_all_floor, visible_cam=True, holdout=True)

    for dl in living["depthLayers"]:
        lid = dl["id"]
        objs = layer_buckets.get(lid, [])
        if not objs:
            continue
        _set_vis(all_depth_objs, visible_cam=False, holdout=False, hidden=True)
        _set_vis(objs, visible_cam=True, holdout=False, hidden=False)
        _set_cam_rect(float(dl["x"]), float(dl["y"]), int(dl["width"]), int(dl["height"]))
        scene.render.filepath = str(layers_dir / f"{lid}.png")
        bpy.ops.render.render(write_still=True)

    # 4. Crisp white-background Freestyle line passes (bridge floors + solid depthLayers ONLY; foliage OFF!).
    if bg_node:
        bg_node.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        bg_node.inputs["Strength"].default_value = 1.0
    scene.render.film_transparent = False
    scene.render.image_settings.color_mode = "RGB"
    scene.eevee.taa_render_samples = 4

    _assign_slots(white_terrain)
    _assign_slots(white_arch)
    _assign_slots(white_waterfall)
    _assign_slots(white_water)
    _assign_slots(white_depth)

    # 4a. Floor bridge & deck lines (EnvSil + EnvCrease 144 deg on FloorArchLined).
    _set_vis(bg_all_floor, visible_cam=True, holdout=False, hidden=False)
    _set_vis(all_depth_objs, visible_cam=False, holdout=False, hidden=True)

    setup_cel_freestyle(scene, sil=True, crease=False, thickness=1.6, px_scale=1.0, crease_deg=144.0, coll=floor_arch_coll)
    for iy in range(ny):
        for ix in range(nx):
            _set_cam_rect(ix * tw - pad, iy * th - pad, rw_t, rh_t)
            scene.render.filepath = str(tiles_dir / f"floor_sil_{iy}_{ix}.png")
            bpy.ops.render.render(write_still=True)

    setup_cel_freestyle(scene, sil=False, crease=True, thickness=0.9, px_scale=1.0, crease_deg=144.0, coll=floor_arch_coll)
    for iy in range(ny):
        for ix in range(nx):
            _set_cam_rect(ix * tw - pad, iy * th - pad, rw_t, rh_t)
            scene.render.filepath = str(tiles_dir / f"floor_crease_{iy}_{ix}.png")
            bpy.ops.render.render(write_still=True)

    # 4b. Solid architecture/cliff/rock depthLayer lines (EnvSil + EnvCrease 144 deg).
    solid_layers = [dl for dl in living["depthLayers"] if _is_solid_layer_id(dl["id"])]
    setup_cel_freestyle(scene, sil=True, crease=False, thickness=1.5, px_scale=1.0, crease_deg=144.0, coll=depth_solid_coll)
    for dl in solid_layers:
        lid = dl["id"]
        objs = layer_buckets.get(lid, [])
        if not objs:
            continue
        _set_vis(all_depth_objs, visible_cam=False, holdout=False, hidden=True)
        _set_vis(objs, visible_cam=True, holdout=False, hidden=False)
        _set_cam_rect(float(dl["x"]), float(dl["y"]), int(dl["width"]), int(dl["height"]))
        scene.render.filepath = str(lines_sil_dir / f"{lid}.png")
        bpy.ops.render.render(write_still=True)

    setup_cel_freestyle(scene, sil=False, crease=True, thickness=0.85, px_scale=1.0, crease_deg=144.0, coll=depth_solid_coll)
    for dl in solid_layers:
        lid = dl["id"]
        objs = layer_buckets.get(lid, [])
        if not objs:
            continue
        _set_vis(all_depth_objs, visible_cam=False, holdout=False, hidden=True)
        _set_vis(objs, visible_cam=True, holdout=False, hidden=False)
        _set_cam_rect(float(dl["x"]), float(dl["y"]), int(dl["width"]), int(dl["height"]))
        scene.render.filepath = str(lines_cre_dir / f"{lid}.png")
        bpy.ops.render.render(write_still=True)

    lamp_lights_px: list[list[float]] = []
    for lt in data.get("lights", []):
        if "lamp_03c" in lt["path"].lower() or "wood_house" in lt["path"].lower():
            px, py = _proj_pt_cam(tuple(lt["posBlender"]), tgt_vec, cam_right, cam_up, full_w, full_h, px_per_m)
            if 0.0 <= px <= full_w and 0.0 <= py <= full_h:
                lamp_lights_px.append([round(px, 1), round(py, 1)])

    meta = {"lampLightsPx": lamp_lights_px}
    (raw_dir / "_cel_meta.json").write_text(json.dumps(meta, indent=2), encoding="ascii")
    print(f"[CEL SCENE10 RENDER DONE] {time.perf_counter() - t_start:.1f}s | lights={len(lamp_lights_px)}")


# ---------------- Post-Process, Seam Proof & Publish ----------------

def _kuwahara(arr_rgb: np.ndarray, r: int = 3) -> np.ndarray:
    from scipy.ndimage import uniform_filter

    a = arr_rgb.astype(np.float32)
    lum = a @ np.array([0.299, 0.587, 0.114], np.float32)
    k = r + 1
    mean_c = uniform_filter(a, size=(k, k, 1), mode="reflect")
    mean_l = uniform_filter(lum, size=k, mode="reflect")
    var_l = uniform_filter(lum * lum, size=k, mode="reflect") - mean_l * mean_l
    off = k // 2
    shifts = ((-off, -off), (-off, off), (off, -off), (off, off))
    vars_ = np.stack([np.roll(var_l, s, axis=(0, 1)) for s in shifts])
    means = np.stack([np.roll(mean_c, s, axis=(0, 1)) for s in shifts])
    best = np.argmin(vars_, axis=0)
    out = np.take_along_axis(means, best[None, ..., None].repeat(3, axis=-1), axis=0)[0]
    return np.clip(out, 0.0, 255.0).astype(np.float32)


def _rgb_bleed_pad_rgba(arr_rgba: np.ndarray) -> np.ndarray:
    from scipy import ndimage

    fg = arr_rgba[:, :, 3] > 0
    if not fg.any() or fg.all():
        return arr_rgba
    _, idx = ndimage.distance_transform_edt(~fg, return_indices=True)
    bg = ~fg
    out = arr_rgba.copy()
    for ch in range(3):
        out[bg, ch] = out[idx[0][bg], idx[1][bg], ch]
    return out


def _stitch_grid(
    arr_grid: list[list[np.ndarray]], full_w: int, full_h: int, nx: int, ny: int, pad: int
) -> tuple[np.ndarray, float, float]:
    tw = full_w // nx
    th = full_h // ny
    max_diff = 0.0
    means: list[float] = []
    for iy in range(ny):
        for ix in range(nx - 1):
            s_a = arr_grid[iy][ix][pad : pad + th, pad + tw - 8 : pad + tw + 8]
            s_b = arr_grid[iy][ix + 1][pad : pad + th, pad - 8 : pad + 8]
            d = np.abs(s_a - s_b)
            max_diff = max(max_diff, float(d.max()))
            means.append(float(d.mean()))
    for iy in range(ny - 1):
        for ix in range(nx):
            s_a = arr_grid[iy][ix][pad + th - 8 : pad + th + 8, pad : pad + tw]
            s_b = arr_grid[iy + 1][ix][pad - 8 : pad + 8, pad : pad + tw]
            d = np.abs(s_a - s_b)
            max_diff = max(max_diff, float(d.max()))
            means.append(float(d.mean()))
    mean_diff = float(np.mean(means)) if means else 0.0

    ch = arr_grid[0][0].shape[2]
    acc = np.zeros((full_h, full_w, ch), dtype=np.float32)
    wacc = np.zeros((full_h, full_w, 1), dtype=np.float32)
    feather = min(16, pad)
    for iy in range(ny):
        for ix in range(nx):
            sub_y0 = pad - (feather if iy > 0 else 0)
            sub_y1 = pad + th + (feather if iy < ny - 1 else 0)
            sub_x0 = pad - (feather if ix > 0 else 0)
            sub_x1 = pad + tw + (feather if ix < nx - 1 else 0)
            dst_y0 = iy * th - (feather if iy > 0 else 0)
            dst_y1 = (iy + 1) * th + (feather if iy < ny - 1 else 0)
            dst_x0 = ix * tw - (feather if ix > 0 else 0)
            dst_x1 = (ix + 1) * tw + (feather if ix < nx - 1 else 0)

            patch = arr_grid[iy][ix][sub_y0:sub_y1, sub_x0:sub_x1]
            ph, pw = patch.shape[:2]
            wy = np.ones(ph, dtype=np.float32)
            wx = np.ones(pw, dtype=np.float32)
            if iy > 0:
                wy[: 2 * feather] = np.linspace(0.0, 1.0, 2 * feather, endpoint=False, dtype=np.float32)
            if iy < ny - 1:
                wy[-2 * feather :] = np.linspace(1.0, 0.0, 2 * feather, endpoint=False, dtype=np.float32)
            if ix > 0:
                wx[: 2 * feather] = np.linspace(0.0, 1.0, 2 * feather, endpoint=False, dtype=np.float32)
            if ix < nx - 1:
                wx[-2 * feather :] = np.linspace(1.0, 0.0, 2 * feather, endpoint=False, dtype=np.float32)
            wt = (wy[:, None] * wx[None, :])[:, :, None]
            acc[dst_y0:dst_y1, dst_x0:dst_x1] += patch * wt
            wacc[dst_y0:dst_y1, dst_x0:dst_x1] += wt

    return acc / np.maximum(wacc, 1e-6), mean_diff, max_diff


def _add_world_meadow_variation(full_rgb: np.ndarray) -> np.ndarray:
    """Apply seamless world-space painterly Ghibli moss/meadow pools and crisp sparse grass tufts."""
    from PIL import Image, ImageDraw
    from scipy.ndimage import gaussian_filter

    h, w, _ = full_rgb.shape
    arr = full_rgb.copy()
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    green_dom = g - np.maximum(r, b)
    lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255.0

    # Select green mossy meadow zones while leaving dirt trails, rocks, and bridges clean.
    grass_mask = np.clip((green_dom - 3.0) / 14.0, 0.0, 1.0) * np.clip((lum - 0.16) / 0.14, 0.0, 1.0)
    if grass_mask.max() < 0.05:
        return arr

    # Compute smooth world pools at 0.25x scale so 5400x3600 filtering is fast and seam-free.
    sw, sh = w // 4, h // 4
    rng = np.random.default_rng(101)
    p_lg = gaussian_filter(rng.normal(0.0, 1.0, (sh, sw)).astype(np.float32), sigma=9.0)
    p_lg /= p_lg.std() + 1e-6
    p_sm = gaussian_filter(rng.normal(0.0, 1.0, (sh, sw)).astype(np.float32), sigma=2.8)
    p_sm /= p_sm.std() + 1e-6
    pool_sm = np.tanh((p_lg * 0.7 + p_sm * 0.3) * 1.1)
    pool_full = np.asarray(Image.fromarray(pool_sm, mode="F").resize((w, h), Image.Resampling.BICUBIC), np.float32)

    sun_shift = (pool_full * grass_mask)[..., None] * np.array([7.0, 9.0, -3.5], np.float32)
    arr = np.clip(arr + sun_shift, 0.0, 255.0)

    # Sparse small hand-drawn grass-blade V-tufts across open mossy zones.
    tuft_im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    td = ImageDraw.Draw(tuft_im)
    step = 26
    for gy in range(14, h - 14, step):
        for gx in range(14, w - 14, step):
            jx = int(gx + rng.integers(-9, 10))
            jy = int(gy + rng.integers(-9, 10))
            gm = float(grass_mask[jy, jx])
            if gm < 0.55 or rng.random() > 0.45:
                continue
            pr, pg, pb = arr[jy, jx]
            is_dark = rng.random() < 0.58
            mul = 0.78 if is_dark else 1.14
            col = (
                int(np.clip(pr * mul, 0, 255)),
                int(np.clip(pg * (mul + (0.04 if not is_dark else -0.02)), 0, 255)),
                int(np.clip(pb * mul, 0, 255)),
                int(84.0 * gm),
            )
            bh = float(rng.uniform(3.5, 6.0))
            for ang in (-0.42, 0.05, 0.44):
                if rng.random() < 0.25:
                    continue
                td.line([(jx, jy), (jx + ang * bh * 1.35, jy - bh)], fill=col, width=1)

    t_arr = np.asarray(tuft_im, np.float32)
    ta = (t_arr[..., 3] / 255.0)[..., None] * grass_mask[..., None]
    return np.clip(arr * (1.0 - ta) + t_arr[..., :3] * ta, 0.0, 255.0)


def _smooth_foliage_edge_polish(arr_rgba: np.ndarray) -> np.ndarray:
    """Polish alpha-card foliage with soft darkened-green edge shading (zero black pixel ring)."""
    from PIL import Image, ImageFilter

    out = arr_rgba.astype(np.float32)
    a01 = out[..., 3] / 255.0
    mask = a01 > 0.35
    if not mask.any():
        return arr_rgba
    a_u8 = np.clip(out[..., 3], 0, 255).astype(np.uint8)
    inner = np.asarray(Image.fromarray(a_u8).filter(ImageFilter.MinFilter(3)), np.uint8) > 90
    inner_edge = mask & ~inner
    # Gently darken existing anti-aliased leaf edges toward deep sage/olive rather than black.
    out[inner_edge, 0] *= 0.74
    out[inner_edge, 1] *= 0.80
    out[inner_edge, 2] *= 0.74
    return _rgb_bleed_pad_rgba(np.clip(np.round(out), 0, 255).astype(np.uint8))


def _make_cel_shadow_96x60(dst: Path) -> None:
    from PIL import Image

    w, h = 96, 60
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = (xx - (w - 1) * 0.5) / (w * 0.44)
    ny = (yy - (h - 1) * 0.5) / (h * 0.42)
    r2 = nx * nx + ny * ny
    alpha = np.clip(1.0 - r2, 0.0, 1.0) ** 1.75 * 172.0
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, 0] = 44
    rgba[:, :, 1] = 38
    rgba[:, :, 2] = 66
    rgba[:, :, 3] = np.clip(np.round(alpha), 0, 255).astype(np.uint8)
    Image.fromarray(rgba, mode="RGBA").save(dst, optimize=True)


def compose_and_publish(stage_dir: Path, pub_dir: Path) -> None:
    from PIL import Image
    from scipy import ndimage

    t0 = time.perf_counter()
    cfg = SCENE10_CFG
    full_w, full_h = cfg["fullW"], cfg["fullH"]
    nx, ny, tw, th, pad = cfg["nx"], cfg["ny"], cfg["tw"], cfg["th"], cfg["tilePad"]
    wy0, wy1 = cfg["waterBandY"]
    wh_band = wy1 - wy0

    raw_dir = stage_dir / "_raw"
    tiles_dir = raw_dir / "tiles"
    water_dir = raw_dir / "water"
    layers_dir = raw_dir / "layers"
    lines_sil_dir = raw_dir / "layers_sil"
    lines_cre_dir = raw_dir / "layers_crease"

    living = json.loads((pub_dir / "living-layers.json").read_text(encoding="utf-8"))
    meta = json.loads((raw_dir / "_cel_meta.json").read_text(encoding="utf-8"))

    (pub_dir / "tiles").mkdir(parents=True, exist_ok=True)
    (pub_dir / "water").mkdir(parents=True, exist_ok=True)
    (pub_dir / "layers").mkdir(parents=True, exist_ok=True)

    # 1. Floor tiles: Kuwahara r=3 INSIDE 32px apron + thin warm-brown bridge lines -> stitch -> slice 1800x1800.
    sil_col = np.array((44.0, 28.0, 27.0), dtype=np.float32)
    cre_col = np.array((61.0, 43.0, 42.0), dtype=np.float32)

    proc_grid: list[list[np.ndarray]] = []
    for iy in range(ny):
        row_list: list[np.ndarray] = []
        for ix in range(nx):
            with Image.open(tiles_dir / f"floor_color_{iy}_{ix}.png").convert("RGB") as c_im:
                c_arr = _kuwahara(np.asarray(c_im, dtype=np.float32), r=3)
            with Image.open(tiles_dir / f"floor_sil_{iy}_{ix}.png").convert("L") as s_im:
                s_m = np.clip(1.0 - np.asarray(s_im, dtype=np.float32) / 255.0, 0.0, 1.0)
            with Image.open(tiles_dir / f"floor_crease_{iy}_{ix}.png").convert("L") as cr_im:
                cr_m = np.clip(1.0 - np.asarray(cr_im, dtype=np.float32) / 255.0, 0.0, 1.0)

            ca = (cr_m * 0.22)[..., None]
            c_arr = c_arr * (1.0 - ca) + cre_col * ca
            sa = (s_m * 0.55)[..., None]
            c_arr = c_arr * (1.0 - sa) + sil_col * sa
            row_list.append(c_arr)
        proc_grid.append(row_list)

    stitched_floor, seam_mean, seam_max = _stitch_grid(proc_grid, full_w, full_h, nx, ny, pad)
    print(f"[SEAM CHECK floor_padded] overlap mean_diff={seam_mean:.4f} LSB, max_diff={seam_max:.2f} LSB")
    assert seam_mean <= 2.0, f"Floor seam mean_diff {seam_mean:.4f} > 2.0 LSB!"

    stitched_floor = _add_world_meadow_variation(stitched_floor)
    floor_u8 = np.clip(np.round(stitched_floor), 0, 255).astype(np.uint8)
    floor_full_im = Image.fromarray(floor_u8, mode="RGB")

    saved_tiles: list[list[np.ndarray]] = []
    for iy in range(ny):
        trow: list[np.ndarray] = []
        for ix in range(nx):
            x0, y0 = ix * tw, iy * th
            tile_im = floor_full_im.crop((x0, y0, x0 + tw, y0 + th))
            assert tile_im.size == (tw, th) and max(tile_im.size) <= 2048
            out_p = pub_dir / "tiles" / f"floor_r{iy}_c{ix}.png"
            tile_im.save(out_p, optimize=True)
            trow.append(np.asarray(tile_im, dtype=np.float32))
        saved_tiles.append(trow)

    # Verify adjacent pixel continuity right along saved 1800x1800 tile boundaries.
    edge_diffs = []
    for iy in range(ny):
        for ix in range(nx - 1):
            edge_diffs.append(float(np.abs(saved_tiles[iy][ix][:, -1] - saved_tiles[iy][ix + 1][:, 0]).mean()))
    for iy in range(ny - 1):
        for ix in range(nx):
            edge_diffs.append(float(np.abs(saved_tiles[iy][ix][-1, :] - saved_tiles[iy + 1][ix][0, :]).mean()))
    saved_seam_mean = float(np.mean(edge_diffs))
    print(f"[SEAM CHECK saved_tiles] boundary mean_diff={saved_seam_mean:.4f} LSB")

    # 2. Animated Cel Anime turquoise stream frames matching living-layers.json -> waterLoop.
    w_cfg = living["waterLoop"]
    wx0, wy_w0, ww, wh = int(w_cfg["x"]), int(w_cfg["y"]), int(w_cfg["width"]), int(w_cfg["height"])
    target_w_size = Image.open(pub_dir / "water" / "water_f00.png").size
    w_masks = [[np.asarray(Image.open(water_dir / f"water_mask_c{ix}.png").convert("RGBA"), dtype=np.float32) for ix in range(nx)]]
    wm_full, w_mask_seam, _ = _stitch_grid(w_masks, full_w, wh_band, nx, 1, pad)
    print(f"[SEAM CHECK water_mask] overlap mean_diff={w_mask_seam:.4f} LSB")
    rel_y0 = wy_w0 - wy0
    wm_crop = wm_full[rel_y0 : rel_y0 + wh, wx0 : wx0 + ww, 3] >= 120.0
    wm_crop = ndimage.binary_opening(
        ndimage.binary_closing(wm_crop, structure=np.ones((3, 3), dtype=bool)),
        structure=np.ones((3, 3), dtype=bool),
    )

    water_frame0_world: Image.Image | None = None
    water_seams: list[float] = []
    for k in range(8):
        w_grid = [
            [
                _kuwahara(np.asarray(Image.open(water_dir / f"water_f{k:02d}_c{ix}.png").convert("RGB"), dtype=np.float32), r=2)
                for ix in range(nx)
            ]
        ]
        w_band_arr, ws_mean, _ = _stitch_grid(w_grid, full_w, wh_band, nx, 1, pad)
        water_seams.append(ws_mean)
        w_crop = np.clip(np.round(w_band_arr[rel_y0 : rel_y0 + wh, wx0 : wx0 + ww]), 0, 255).astype(np.uint8)
        alpha_u8 = np.where(wm_crop, 240, 0).astype(np.uint8)
        w_rgba = _rgb_bleed_pad_rgba(np.dstack([w_crop, alpha_u8]))
        w_world = Image.fromarray(w_rgba, mode="RGBA")
        if k == 0:
            water_frame0_world = w_world
        # Premultiplied resize to exact WebGL <=2048px target size matching living-layers.json.
        f_w = w_rgba.astype(np.float32)
        a_w = f_w[..., 3:4] / 255.0
        pm_w = np.dstack([f_w[..., :3] * a_w, f_w[..., 3:4]])
        rz = [
            np.asarray(Image.fromarray(pm_w[..., c], mode="F").resize(target_w_size, Image.Resampling.LANCZOS), np.float32)
            for c in range(4)
        ]
        a_out = np.clip(rz[3], 0.0, 255.0)
        denom = np.maximum(a_out / 255.0, 1e-4)
        rgb_out = np.stack([np.clip(rz[c] / denom, 0.0, 255.0) for c in range(3)], axis=-1)
        out_arr = np.dstack([np.rint(rgb_out), np.rint(a_out)]).clip(0, 255).astype(np.uint8)
        out_arr = _rgb_bleed_pad_rgba(out_arr)
        Image.fromarray(out_arr, mode="RGBA").save(pub_dir / "water" / f"water_f{k:02d}.png", optimize=True)
    print(f"[SEAM CHECK water] max frame mean_diff={max(water_seams):.4f} LSB | size={target_w_size}")

    # 3. All 166 depthLayers: preserve exact (x, y, width, height) & polish by solid vs foliage category.
    comp_full = floor_full_im.convert("RGBA")
    if water_frame0_world is not None:
        comp_full.alpha_composite(water_frame0_world, (wx0, wy_w0))

    max_edge = 0
    for dl in living["depthLayers"]:
        lid = dl["id"]
        ew, eh = int(dl["width"]), int(dl["height"])
        raw_p = layers_dir / f"{lid}.png"
        assert raw_p.is_file(), f"Missing rendered depthLayer {raw_p}"
        with Image.open(raw_p).convert("RGBA") as im:
            assert im.size == (ew, eh), f"{lid}: size {im.size} != expected {(ew, eh)}"
            arr = np.asarray(im, dtype=np.uint8)

        if _is_solid_layer_id(lid):
            sil_p = lines_sil_dir / f"{lid}.png"
            cre_p = lines_cre_dir / f"{lid}.png"
            if sil_p.is_file() and cre_p.is_file():
                s_m = np.clip(1.0 - np.asarray(Image.open(sil_p).convert("L"), np.float32) / 255.0, 0.0, 1.0)
                c_m = np.clip(1.0 - np.asarray(Image.open(cre_p).convert("L"), np.float32) / 255.0, 0.0, 1.0)
                a01 = arr[..., 3].astype(np.float32) / 255.0
                # Allow 1px dilated silhouette stroke cleanly on outer rim without spilling out of bbox.
                a_u8 = arr[..., 3]
                from PIL import ImageFilter

                dil_mask = np.asarray(Image.fromarray(a_u8).filter(ImageFilter.MaxFilter(3)), np.float32) / 255.0
                rgb_f = arr[..., :3].astype(np.float32)
                ca = (c_m * 0.22 * a01)[..., None]
                rgb_f = rgb_f * (1.0 - ca) + cre_col * ca
                sa = (s_m * 0.55 * dil_mask)[..., None]
                rgb_f = rgb_f * (1.0 - sa) + sil_col * sa
                out_a = np.maximum(a01, s_m * 0.55 * dil_mask)
                arr = _rgb_bleed_pad_rgba(
                    np.dstack([np.clip(np.round(rgb_f), 0, 255), np.clip(np.round(out_a * 255.0), 0, 255)]).astype(np.uint8)
                )
            else:
                arr = _rgb_bleed_pad_rgba(arr)
        else:
            arr = _smooth_foliage_edge_polish(arr)

        out_im = Image.fromarray(arr, mode="RGBA")
        assert out_im.size == (ew, eh) and max(ew, eh) <= 2048
        assert (arr[..., 3] > 0).any(), f"Empty alpha on {lid}"
        max_edge = max(max_edge, ew, eh)
        out_im.save(pub_dir / "layers" / f"{lid}.png", optimize=True)
        comp_full.alpha_composite(out_im, (int(dl["x"]), int(dl["y"])))

    # 4. Emissive lantern glow (exact world box from living-layers.json, subtle ADD warmth).
    eg = living["emissiveGlow"]
    gx0, gy0, gw_w, gh_w = int(eg["x"]), int(eg["y"]), int(eg["width"]), int(eg["height"])
    glow_size = Image.open(pub_dir / "layers" / "emissive_glow.png").size
    gw_sm, gh_sm = gw_w // 2, gh_w // 2
    yy, xx = np.mgrid[0:gh_sm, 0:gw_sm].astype(np.float32)
    glow_sm = np.zeros((gh_sm, gw_sm, 3), dtype=np.float32)
    for lx, ly in meta.get("lampLightsPx", []):
        rlx = (float(lx) - gx0) * 0.5
        rly = (float(ly) - gy0) * 0.5
        halo = np.exp(-((xx - rlx) ** 2 + (yy - rly) ** 2) / (2.0 * 16.0 * 16.0))
        glow_sm[:, :, 0] += halo * 44.0
        glow_sm[:, :, 1] += halo * 26.0
        glow_sm[:, :, 2] += halo * 7.0
    g_im = Image.fromarray(np.clip(np.round(glow_sm), 0, 255).astype(np.uint8), mode="RGB")
    if g_im.size != glow_size:
        g_im = g_im.resize(glow_size, Image.Resampling.BILINEAR)
    g_im.save(pub_dir / "layers" / "emissive_glow.png", optimize=True)

    # 5. Cool-violet contact shadow (96x60) & crisp overview.png (1500x1000).
    _make_cel_shadow_96x60(pub_dir / "actor_contact_shadow.png")
    ov_rgb = comp_full.convert("RGB")
    ov_rgb.resize((1500, 1000), Image.Resampling.LANCZOS).save(pub_dir / "overview.png", optimize=True)

    # Emit 1:1 plaza + bridge + bamboo crop in stage_dir for visual audit.
    ov_rgb.crop((1900, 1200, 3500, 2266)).save(stage_dir / "cel_plaza_zoom_check.png", optimize=True)

    # 6. Verify WebGL limit & exact PNG dimensions against living-layers.json.
    for dl in living["depthLayers"]:
        p = pub_dir / "layers" / f"{dl['id']}.png"
        with Image.open(p) as im:
            assert im.size == (dl["width"], dl["height"]) and max(im.size) <= 2048
    for t in living["terrainTiles"]:
        p = pub_dir / "tiles" / f"floor_{t['id']}.png"
        with Image.open(p) as im:
            assert im.size == (t["width"], t["height"]) and max(im.size) <= 2048
    for wf in living["waterLoop"]["frameUrls"]:
        p = pub_dir / "water" / Path(wf).name
        with Image.open(p) as im:
            assert max(im.size) <= 2048 and im.mode == "RGBA"

    print(
        f"[CEL PUBLISH DONE] {time.perf_counter() - t0:.1f}s | layers={len(living['depthLayers'])} "
        f"max_edge={max_edge}px seam_pad={seam_mean:.4f} seam_saved={saved_seam_mean:.4f} -> {pub_dir}"
    )


def main() -> None:
    if IN_BLENDER:
        argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
        ap = argparse.ArgumentParser()
        ap.add_argument("--extract-dir", type=Path, default=DEFAULT_EXTRACT_DIR)
        ap.add_argument("--stage-dir", type=Path, default=DEFAULT_STAGE_DIR)
        ap.add_argument("--pub-dir", type=Path, default=DEFAULT_PUBLIC_DIR)
        ap.add_argument("--samples", type=int, default=16)
        ap.add_argument("--floor-only", action="store_true")
        args = ap.parse_args(argv)
        render_blender(args.extract_dir, args.stage_dir, args.pub_dir, args.samples, floor_only=args.floor_only)
        return

    ap = argparse.ArgumentParser()
    ap.add_argument("--extract-dir", type=Path, default=DEFAULT_EXTRACT_DIR)
    ap.add_argument("--stage-dir", type=Path, default=DEFAULT_STAGE_DIR)
    ap.add_argument("--pub-dir", type=Path, default=DEFAULT_PUBLIC_DIR)
    ap.add_argument("--only", choices=("all", "render", "floor", "compose"), default="all")
    ap.add_argument("--samples", type=int, default=16)
    args = ap.parse_args()

    args.stage_dir.mkdir(parents=True, exist_ok=True)
    if args.only in ("all", "render", "floor"):
        blender_args = [
            str(BLENDER_EXE),
            "--background",
            "--python",
            str(Path(__file__).resolve()),
            "--",
            "--extract-dir",
            str(args.extract_dir),
            "--stage-dir",
            str(args.stage_dir),
            "--pub-dir",
            str(args.pub_dir),
            "--samples",
            str(args.samples),
        ]
        if args.only == "floor":
            blender_args.append("--floor-only")
        res = subprocess.run(blender_args, check=False)
        # Blender 5.2 may exit 1 on shutdown ID user decrement; check Sentinel JSON + floor tile.
        meta_ok = (args.stage_dir / "_raw" / "_cel_meta.json").is_file()
        last_tile = (args.stage_dir / "_raw" / "tiles" / "floor_color_1_2.png").is_file()
        if not (meta_ok and last_tile):
            raise RuntimeError(f"Blender render failed before completing outputs (rc={res.returncode})")
        print(f"[BLENDER FINISHED] rc={res.returncode} (outputs verified on disk)")

    if args.only in ("all", "floor", "compose"):
        compose_and_publish(args.stage_dir, args.pub_dir)


if __name__ == "__main__":
    main()
