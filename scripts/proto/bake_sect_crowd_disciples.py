"""Bake Stage 3b looping Rig2D v4 sprite sheets for sect training disciples.

Targets:
  - crowd_thieu_lam_de_tu (source: npc_thieu_lam_la_han_bd060.glb, drill_weapon_quyen)
  - crowd_vo_dang_de_tu   (source: npc_vo_dang_dai_hiep_bb033.glb, skill_vd_di_hoa_taunt)

Usage (from repo root):
  python scripts/proto/bake_sect_crowd_disciples.py --parallel 2 --proof-sheet <path.png>
  python scripts/proto/bake_sect_crowd_disciples.py --audit-only --proof-sheet <path.png>
"""

from __future__ import annotations

import argparse
from collections import defaultdict
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from typing import Any

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import numpy as np  # noqa: E402

import bake_colong_rig2d_v4 as v4  # noqa: E402
from rig2d_pixel_hygiene import simplify_material_albedo  # noqa: E402

BLENDER_EXE = r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
DEFAULT_PROOF_PATH = (
    r"C:\Users\hnkm0\.gemini\antigravity\brain"
    r"\1f8d1254-7ab6-4fae-9122-49e60cef4872\scratch\stage3b_disciple_sheets_proof.png"
)
MANIFEST_PATH = os.path.join(v4.OUT_DIR, "manifest.json")
MANIFEST_MAX_BYTES = 15 * 1024

CROWD_SPECS: dict[str, dict[str, Any]] = {
    "crowd_thieu_lam_de_tu": {
        "source_actor_id": "npc_thieu_lam_la_han_bd060",
        "actor_glb": "npc_thieu_lam_la_han_bd060.glb",
        "heightM": 1.825,
        "idle_frames": v4.NPC_CLIP_FRAMES,
        "idle_fps": v4.NPC_STEPPED_FPS,
        "drill_pack": "hero_anim_du_tien_dao.glb",
        "drill_clip": "drill_weapon_quyen",
        "drill_frames": 20,
        "drill_fps": v4.STEPPED_FPS,
        "drill_u0": 0.0,
        "drill_u1": 1.0,
        "drill_pingpong": False,
        "drape_sleeves": False,
        "title": "Shaolin Disciple (crowd_thieu_lam_de_tu)",
    },
    "crowd_vo_dang_de_tu": {
        "source_actor_id": "npc_vo_dang_dai_hiep_bb033",
        "actor_glb": "npc_vo_dang_dai_hiep_bb033.glb",
        "heightM": 1.846,
        "idle_frames": v4.NPC_CLIP_FRAMES,
        "idle_fps": v4.NPC_STEPPED_FPS,
        "drill_pack": "hero_anim_vo_dang_quyen.glb",
        "drill_clip": "skill_vd_di_hoa_taunt",
        "drill_frames": 24,
        "drill_fps": v4.STEPPED_FPS,
        "drill_u0": 0.18,
        "drill_u1": 0.52,
        "drill_pingpong": True,
        "drape_sleeves": True,
        "title": "Wudang Disciple (crowd_vo_dang_de_tu)",
    },
}


def run_blender_bake_for_actor(actor_id: str) -> None:
    """Execute inside Blender 5.2 to bake one looping disciple sheet."""
    import bmesh
    import bpy
    import mathutils

    spec = CROWD_SPECS[actor_id]
    t0 = time.time()
    tmp_dir = tempfile.mkdtemp(prefix=f"crowd_disciple_{actor_id}_")
    tmp_render_path = os.path.join(tmp_dir, "frame.tga")

    orig_img_buf_cache: dict[str, np.ndarray] = {}
    processed_img_cache: dict[tuple[Any, ...], Any] = {}
    rig_root_snapshots: list[Any] = []
    sin_e = math.sin(v4.CAM_ELEV_RAD)
    cos_e = math.cos(v4.CAM_ELEV_RAD)

    def clear_scene(res_px: int) -> None:
        rig_root_snapshots.clear()
        orig_img_buf_cache.clear()
        processed_img_cache.clear()
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        render_px = res_px * v4.RENDER_SCALE
        scene.render.engine = "BLENDER_EEVEE"
        scene.render.resolution_x = render_px
        scene.render.resolution_y = render_px
        scene.render.resolution_percentage = 100
        scene.render.film_transparent = True
        scene.render.filter_size = 1.0
        scene.render.image_settings.file_format = "TARGA_RAW"
        scene.render.image_settings.color_mode = "RGBA"
        scene.render.image_settings.color_depth = "8"
        scene.render.use_persistent_data = True
        if hasattr(scene, "eevee"):
            scene.eevee.taa_render_samples = 4
            for attr in ("use_shadows", "use_raytracing", "use_volumetric_shadows", "use_taa_reprojection"):
                if hasattr(scene.eevee, attr):
                    setattr(scene.eevee, attr, False)
            if hasattr(scene.eevee, "volumetric_samples"):
                scene.eevee.volumetric_samples = 1
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.look = "None"
        scene.view_settings.exposure = 0.0
        scene.view_settings.gamma = 1.0
        if scene.world is None:
            scene.world = bpy.data.worlds.new("World")

    def set_camera_target(cam_obj: Any, target: mathutils.Vector) -> None:
        cam_obj.location = mathutils.Vector((
            target.x,
            target.y - cos_e * v4.CAM_DIST,
            target.z + sin_e * v4.CAM_DIST,
        ))
        cam_obj.rotation_mode = "XYZ"
        cam_obj.rotation_euler = (math.pi * 0.5 - v4.CAM_ELEV_RAD, 0.0, 0.0)

    def create_ortho_camera(target: mathutils.Vector, span_m: float) -> Any:
        cam_data = bpy.data.cameras.new("Rig2dV4Cam")
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = span_m
        cam_data.clip_start = 0.1
        cam_data.clip_end = 40.0
        cam_obj = bpy.data.objects.new("Rig2dV4Cam", cam_data)
        bpy.context.scene.collection.objects.link(cam_obj)
        bpy.context.scene.camera = cam_obj
        set_camera_target(cam_obj, target)
        return cam_obj

    def remove_junk_objects() -> None:
        for obj in list(bpy.data.objects):
            low = obj.name.lower()
            if (
                low == "icosphere"
                or low.startswith("icosphere.")
                or low.endswith(("_outline", "_xray"))
                or low in ("camera", "cube", "light")
            ):
                bpy.data.objects.remove(obj, do_unlink=True)

    def is_eye_suppress_mat(mat_name: str, src_id: str) -> bool:
        if src_id.startswith("mob_moc_nhan"):
            return False
        if re.search(r"mask|patch|blindfold|goggle|beard|bread|hat|helm", mat_name, re.I):
            return False
        return bool(v4.EYE_SUPPRESS_RE.search(mat_name))

    def suppress_eye_submeshes_and_seal_sockets(mesh_obj: Any, src_id: str) -> None:
        if not mesh_obj or mesh_obj.type != "MESH" or src_id.startswith("mob_moc_nhan"):
            return
        mats = list(mesh_obj.data.materials)
        eye_mat_idxs = {mi for mi, m in enumerate(mats) if m and is_eye_suppress_mat(m.name, src_id)}
        if not eye_mat_idxs:
            return

        bm = bmesh.new()
        bm.from_mesh(mesh_obj.data)
        bm.verts.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        uv_layer = bm.loops.layers.uv.active

        face_mat_idxs = {
            mi for mi, m in enumerate(mats)
            if m and mi not in eye_mat_idxs
            and bool(v4.FACE_MAT_RE.search(m.name))
            and not re.search(r"mask|beard|bread|hat|helm|headdress|headband|headwear|hair|accessories", m.name, re.I)
        }
        eye_faces = [f for f in bm.faces if f.material_index in eye_mat_idxs]
        eye_coords = [v.co.copy() for f in eye_faces for v in f.verts]
        if eye_faces:
            bmesh.ops.delete(bm, geom=eye_faces, context="FACES")

        bm.verts.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        bm.faces.ensure_lookup_table()

        face_zs = [
            float((mesh_obj.matrix_world @ v.co).z)
            for f in bm.faces if (not face_mat_idxs or f.material_index in face_mat_idxs)
            for v in f.verts
        ]
        neck_cut_z = (
            min(face_zs) + 0.16 * (max(face_zs) - min(face_zs))
            if face_zs else -999.0
        )

        visited_e: set[Any] = set()
        loops_to_fill: list[list[Any]] = []
        for e in bm.edges:
            if not e.is_boundary or e in visited_e:
                continue
            loop_e = [e]
            v_start = e.verts[0]
            cur_e = e
            cur_v = e.verts[1]
            visited_e.add(e)
            closed = False
            while len(loop_e) <= 32:
                if cur_v == v_start:
                    closed = True
                    break
                nxt = [ne for ne in cur_v.link_edges if ne.is_boundary and ne != cur_e and ne not in visited_e]
                if not nxt:
                    break
                cur_e = nxt[0]
                visited_e.add(cur_e)
                loop_e.append(cur_e)
                cur_v = cur_e.other_vert(cur_v)
            if not closed or len(loop_e) < 3 or len(loop_e) > 28:
                continue
            adj_mats = {lf.material_index for le in loop_e for lf in le.link_faces}
            if face_mat_idxs and not (adj_mats & face_mat_idxs):
                continue
            lverts = list({v for le in loop_e for v in le.verts})
            pts_w = [mesh_obj.matrix_world @ v.co for v in lverts]
            xs = [p.x for p in pts_w]
            ys = [p.y for p in pts_w]
            zs = [p.z for p in pts_w]
            diam = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs))
            near_eye = any((v.co - ec).length < 0.045 for v in lverts for ec in eye_coords)
            if near_eye or (diam < 0.09 and min(zs) > neck_cut_z):
                loops_to_fill.append(loop_e)

        new_faces_all: list[Any] = []
        for loop_e in loops_to_fill:
            vert_uvs: dict[Any, list[mathutils.Vector]] = defaultdict(list)
            adj_mat_cands: list[int] = []
            for le in loop_e:
                for lf in le.link_faces:
                    adj_mat_cands.append(lf.material_index)
                    if uv_layer is not None:
                        for lp in lf.loops:
                            if lp.vert in le.verts:
                                vert_uvs[lp.vert].append(lp[uv_layer].uv.copy())
            res = bmesh.ops.holes_fill(bm, edges=loop_e, sides=len(loop_e))
            nfaces = res.get("faces", [])
            if not nfaces:
                continue
            target_mi = next(
                (mi for mi in adj_mat_cands if mi in face_mat_idxs),
                adj_mat_cands[0] if adj_mat_cands else 0,
            )
            flat_uvs = [uv for uvs in vert_uvs.values() for uv in uvs]
            avg_all_uv = (
                sum(flat_uvs, mathutils.Vector((0.0, 0.0))) / len(flat_uvs)
                if flat_uvs else mathutils.Vector((0.5, 0.5))
            )
            for nf in nfaces:
                nf.material_index = target_mi
                if uv_layer is not None:
                    for lp in nf.loops:
                        vuvs = vert_uvs.get(lp.vert)
                        if vuvs:
                            lp[uv_layer].uv = sum(vuvs, mathutils.Vector((0.0, 0.0))) / len(vuvs)
                        else:
                            lp[uv_layer].uv = avg_all_uv.copy()
                new_faces_all.append(nf)

        if new_faces_all:
            bmesh.ops.recalc_face_normals(bm, faces=new_faces_all)
        bm.normal_update()
        bm.to_mesh(mesh_obj.data)
        bm.free()
        mesh_obj.data.update()
        if len(mesh_obj.data.polygons) == 0:
            mesh_obj.hide_render = True

    def convert_material_cel_v4(mat: Any, src_id: str) -> None:
        if not mat or not mat.node_tree:
            return
        nt = mat.node_tree
        if is_eye_suppress_mat(mat.name, src_id):
            nt.nodes.clear()
            out_n = nt.nodes.new("ShaderNodeOutputMaterial")
            tr_n = nt.nodes.new("ShaderNodeBsdfTransparent")
            nt.links.new(tr_n.outputs["BSDF"], out_n.inputs["Surface"])
            if hasattr(mat, "blend_method"):
                mat.blend_method = "CLIP"
            return

        orig_nodes = nt.nodes
        tex_img = None
        base_rgba = (1.0, 1.0, 1.0, 1.0)
        had_alpha = False
        bsdf = next((n for n in orig_nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf:
            bc_in = bsdf.inputs.get("Base Color")
            if bc_in:
                if bc_in.is_linked and bc_in.links[0].from_node.type == "TEX_IMAGE":
                    tex_img = bc_in.links[0].from_node.image
                elif not bc_in.is_linked:
                    base_rgba = tuple(bc_in.default_value)
            al_in = bsdf.inputs.get("Alpha")
            if al_in and al_in.is_linked:
                had_alpha = True
        if tex_img is None:
            for n in orig_nodes:
                if n.type == "TEX_IMAGE" and n.image:
                    tex_img = n.image
                    break

        is_cutout = bool(
            had_alpha
            or v4.CUTOUT_MAT_RE.search(mat.name)
            or getattr(mat, "blend_method", "OPAQUE") != "OPAQUE"
        )
        is_mask_or_beard = bool(re.search(
            r"mask|beard|bread|hat|helm|headdress|headband|headwear|hair|accessories", mat.name, re.I
        ))
        is_face = bool(v4.FACE_MAT_RE.search(mat.name)) and not is_mask_or_beard
        is_hair = bool(re.search(r"hair|head|bangs|tassel|tuft|brow|beard|bread", mat.name, re.I)) and not is_face
        is_skin = (
            (not is_face)
            and (not is_mask_or_beard)
            and bool(re.search(r"(?:^|_)skin(?:_|\d|$)", mat.name, re.I))
            and not bool(re.search(r"cloth|robe|coat|armor|metal|leather|belt", mat.name, re.I))
        )

        if tex_img is not None and tex_img.size[0] > 0 and tex_img.size[1] > 0:
            tex_img.colorspace_settings.name = "sRGB"
            orig_name = tex_img.name
            if orig_name not in orig_img_buf_cache:
                raw_px = np.empty(len(tex_img.pixels), dtype=np.float32)
                tex_img.pixels.foreach_get(raw_px)
                orig_img_buf_cache[orig_name] = raw_px.reshape(int(tex_img.size[1]), int(tex_img.size[0]), 4)
            cache_key = (orig_name, is_cutout, is_face, is_skin, src_id)
            if cache_key in processed_img_cache:
                tex_img = processed_img_cache[cache_key]
            else:
                clean_arr = simplify_material_albedo(
                    orig_img_buf_cache[orig_name],
                    is_cutout=is_cutout,
                    is_face=is_face,
                    is_skin=is_skin,
                    actor_id=src_id,
                )
                work_img = tex_img.copy() if any(k[0] == orig_name for k in processed_img_cache) else tex_img
                work_img.colorspace_settings.name = "sRGB"
                work_img.pixels.foreach_set(np.ascontiguousarray(clean_arr, dtype=np.float32).ravel())
                work_img.update()
                processed_img_cache[cache_key] = work_img
                tex_img = work_img

        mat.use_backface_culling = False
        nt.nodes.clear()
        out_node = nt.nodes.new("ShaderNodeOutputMaterial")
        geom = nt.nodes.new("ShaderNodeNewGeometry")

        if tex_img is not None:
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = tex_img
            tex.interpolation = "Linear"
            base_col = tex.outputs["Color"]
            alpha_sock = tex.outputs["Alpha"]
        else:
            rgb = nt.nodes.new("ShaderNodeRGB")
            rgb.outputs[0].default_value = base_rgba
            base_col = rgb.outputs[0]
            alpha_sock = None

        floor_v = nt.nodes.new("ShaderNodeVectorMath")
        floor_v.operation = "MAXIMUM"
        floor_v.inputs[1].default_value = (0.014, 0.012, 0.016)
        nt.links.new(base_col, floor_v.inputs[0])

        hs = nt.nodes.new("ShaderNodeHueSaturation")
        hs.inputs["Saturation"].default_value = 1.02 if is_face else 1.03
        hs.inputs["Value"].default_value = 1.00
        nt.links.new(floor_v.outputs["Vector"], hs.inputs["Color"])

        dot_n = nt.nodes.new("ShaderNodeVectorMath")
        dot_n.operation = "DOT_PRODUCT"
        key_dir = mathutils.Vector((-0.36, -0.58, 0.73)).normalized()
        dot_n.inputs[1].default_value = (key_dir.x, key_dir.y, key_dir.z)
        nt.links.new(geom.outputs["Normal"], dot_n.inputs[0])

        map_r = nt.nodes.new("ShaderNodeMapRange")
        map_r.inputs["From Min"].default_value = -1.0
        map_r.inputs["From Max"].default_value = 1.0
        map_r.inputs["To Min"].default_value = 0.0
        map_r.inputs["To Max"].default_value = 1.0
        nt.links.new(dot_n.outputs["Value"], map_r.inputs["Value"])

        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.interpolation = "CONSTANT"
        els = ramp.color_ramp.elements
        while len(els) > 1:
            els.remove(els[-1])
        if is_face:
            els[0].position = 0.0
            els[0].color = (0.78, 0.76, 0.80, 1.0)
            e1 = els.new(0.42)
            e1.color = (0.95, 0.94, 0.94, 1.0)
            e2 = els.new(0.68)
            e2.color = (1.05, 1.03, 1.01, 1.0)
        else:
            els[0].position = 0.0
            els[0].color = (0.62, 0.62, 0.68, 1.0)
            e1 = els.new(0.47)
            e1.color = (0.90, 0.90, 0.91, 1.0)
            e2 = els.new(0.68)
            e2.color = (1.03, 1.02, 1.00, 1.0)
        nt.links.new(map_r.outputs["Result"], ramp.inputs["Fac"])

        mul = nt.nodes.new("ShaderNodeMix")
        mul.data_type = "RGBA"
        mul.blend_type = "MULTIPLY"
        mul.inputs[0].default_value = 1.0
        nt.links.new(hs.outputs["Color"], mul.inputs[6])
        nt.links.new(ramp.outputs["Color"], mul.inputs[7])
        final_col = mul.outputs[2]

        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Strength"].default_value = 1.0
        nt.links.new(final_col, em.inputs["Color"])

        if is_cutout and alpha_sock is not None:
            gt = nt.nodes.new("ShaderNodeMath")
            gt.operation = "GREATER_THAN"
            gt.inputs[1].default_value = v4.ALPHA_THRESHOLD_HAIR if is_hair else v4.ALPHA_THRESHOLD
            nt.links.new(alpha_sock, gt.inputs[0])
            transp = nt.nodes.new("ShaderNodeBsdfTransparent")
            mix = nt.nodes.new("ShaderNodeMixShader")
            nt.links.new(gt.outputs["Value"], mix.inputs["Fac"])
            nt.links.new(transp.outputs["BSDF"], mix.inputs[1])
            nt.links.new(em.outputs["Emission"], mix.inputs[2])
            nt.links.new(mix.outputs["Shader"], out_node.inputs["Surface"])
        else:
            nt.links.new(em.outputs["Emission"], out_node.inputs["Surface"])

    def snapshot_rig_roots(arm_obj: Any) -> None:
        rig_root_snapshots.clear()
        for obj in (arm_obj, arm_obj.parent):
            if obj is not None:
                rig_root_snapshots.append((
                    obj,
                    obj.location.copy(),
                    obj.rotation_mode,
                    obj.rotation_euler.copy(),
                    obj.rotation_quaternion.copy(),
                    obj.scale.copy(),
                ))

    def bind_action(arm_obj: Any, act: Any) -> None:
        for obj, loc, rmode, reul, rquat, sc in rig_root_snapshots:
            obj.location = loc.copy()
            obj.rotation_mode = rmode
            obj.rotation_euler = reul.copy()
            obj.rotation_quaternion = rquat.copy()
            obj.scale = sc.copy()
        for pb in arm_obj.pose.bones:
            pb.matrix_basis.identity()
        if not arm_obj.animation_data:
            arm_obj.animation_data_create()
        arm_obj.animation_data.action = act
        if hasattr(arm_obj.animation_data, "action_slot") and len(act.slots) > 0:
            arm_slot = next((s for s in act.slots if s.name_display == arm_obj.name), None)
            if arm_slot is None:
                arm_slot = next(
                    (
                        s for s in act.slots
                        if s.name_display.startswith("Bip001")
                        or getattr(s, "target_id_type", "") == "OBJECT"
                    ),
                    act.slots[0],
                )
            arm_obj.animation_data.action_slot = arm_slot

    def drape_taoist_sleeves(arm_obj: Any) -> None:
        """Gently drape wide Taoist sleeves toward world -Z under gravity.

        Co Long sleeve chains (Bip001 cloth_cloth_LH / RH) progress along
        bone-local -X. When hero martial clips raise the upper arm without
        custom sleeve curves, gradually blending -X toward world -Z replaces
        stiff horizontal extensions with natural silk catenary drape.
        """
        arm_w = arm_obj.matrix_world
        arm_w_inv = arm_w.inverted()
        world_down = mathutils.Vector((0.0, 0.0, -1.0))
        weights = (0.92, 0.95, 0.97, 0.98, 0.99, 0.99, 0.99)
        for prefix in ("Bip001 cloth_cloth_LH", "Bip001 cloth_cloth_RH"):
            names = [prefix] + [f"{prefix}{idx:02d}" for idx in range(2, 8)]
            for idx, bname in enumerate(names):
                pb = arm_obj.pose.bones.get(bname)
                if pb is None:
                    continue
                bpy.context.view_layer.update()
                mat_w = arm_w @ pb.matrix
                cur_dir = (mat_w.to_3x3() @ mathutils.Vector((-1.0, 0.0, 0.0))).normalized()
                # Skip only when already pointing almost straight down.
                if cur_dir.z < -0.94:
                    continue
                w = weights[min(idx, len(weights) - 1)]
                target = cur_dir.lerp(world_down, w).normalized()
                rot_w = cur_dir.rotation_difference(target)
                new_mat_w = rot_w.to_matrix().to_4x4() @ mat_w.to_3x3().to_4x4()
                new_mat_w.translation = mat_w.translation
                pb.matrix = arm_w_inv @ new_mat_w

    def render_tile(res_px: int) -> np.ndarray:
        scene = bpy.context.scene
        scene.render.filepath = tmp_render_path
        bpy.ops.render.render(write_still=True)
        rgba_hi = v4.read_targa_raw_rgba_bottom_up(tmp_render_path)
        return v4.downsample_tile_vectorized(rgba_hi, res_px, is_weapon=False, is_hair=False, is_whole_body=True)

    def crop_tile(rgba: np.ndarray, res_px: int, margin_px: int = 1) -> tuple[np.ndarray, int, int, int, int] | None:
        ys, xs = np.nonzero(rgba[:, :, 3] > 0)
        if len(xs) == 0:
            return None
        px0 = max(0, int(xs.min()) - margin_px)
        px1 = min(res_px, int(xs.max()) + 1 + margin_px)
        py0 = max(0, int(ys.min()) - margin_px)
        py1 = min(res_px, int(ys.max()) + 1 + margin_px)
        return np.ascontiguousarray(rgba[py0:py1, px0:px1, :]), px0, py0, px1, py1

    def live_pos(arm_obj: Any, bname: str) -> mathutils.Vector | None:
        pb = arm_obj.pose.bones.get(bname)
        return (arm_obj.matrix_world @ pb.matrix).translation.copy() if pb is not None else None

    def to_mm(vx: float, vy: float, vz: float) -> list[int]:
        return [
            int(v4.clamp(round(vx * 1000.0), -32767, 32767)),
            int(v4.clamp(round(vy * 1000.0), -32767, 32767)),
            int(v4.clamp(round(vz * 1000.0), -32767, 32767)),
        ]

    try:
        clear_scene(v4.RES_PX)
        actor_glb_abs = v4.src_ws3d_path("actors", spec["actor_glb"])
        bpy.ops.import_scene.gltf(filepath=actor_glb_abs)
        remove_junk_objects()

        tt = bpy.data.objects.new("TurntableRoot", None)
        bpy.context.scene.collection.objects.link(tt)
        tt.rotation_mode = "XYZ"

        arm = bpy.data.objects.get("Bip001") or next(o for o in bpy.data.objects if o.type == "ARMATURE")
        actor_root = bpy.data.objects.get("ActorRoot") or arm.parent or arm
        actor_root.parent = tt
        actor_root.matrix_parent_inverse.identity()

        src_id = spec["source_actor_id"]
        for o in bpy.data.objects:
            if o.type == "MESH":
                o.hide_render = False
                suppress_eye_submeshes_and_seal_sockets(o, src_id)
                for mat in o.data.materials:
                    convert_material_cel_v4(mat, src_id)

        npc_idle_act = bpy.data.actions.get("idle")
        if npc_idle_act is None:
            raise RuntimeError(f"Missing native 'idle' action in {actor_glb_abs}")

        old_objs = set(bpy.data.objects)
        old_acts = set(bpy.data.actions)
        drill_pack_abs = v4.src_ws3d_path("actors", "anims", spec["drill_pack"])
        bpy.ops.import_scene.gltf(filepath=drill_pack_abs)
        drill_act = None
        for a in list(bpy.data.actions):
            if a not in old_acts and (a.name == spec["drill_clip"] or a.name.startswith(spec["drill_clip"] + ".")):
                drill_act = a
                break
        if drill_act is None:
            drill_act = bpy.data.actions.get(spec["drill_clip"])
        if drill_act is None:
            raise RuntimeError(f"Missing drill clip {spec['drill_clip']!r} in {drill_pack_abs}")
        for o in list(bpy.data.objects):
            if o not in old_objs:
                bpy.data.objects.remove(o, do_unlink=True)
        remove_junk_objects()

        snapshot_rig_roots(arm)

        # Compute standing rest_pelvis_world on native idle frame 0 (before sampling clips).
        bind_action(arm, npc_idle_act)
        bpy.context.scene.frame_set(0)
        bpy.context.view_layer.update()
        rest_pelvis_world = live_pos(arm, "Bip001 Pelvis") or mathutils.Vector((0.0, 0.0, 0.976))
        cam = create_ortho_camera(
            mathutils.Vector((rest_pelvis_world.x, rest_pelvis_world.y, v4.CAM_CENTER_Y)),
            v4.SPAN_M,
        )

        clip_specs = [
            {
                "id": "idle",
                "act": npc_idle_act,
                "fps": spec["idle_fps"],
                "n_frames": spec["idle_frames"],
                "u0": 0.0,
                "u1": 1.0,
                "pingpong": False,
                "loop": True,
                "apply_drape": False,
            },
            {
                "id": "drill_martial",
                "act": drill_act,
                "fps": spec["drill_fps"],
                "n_frames": spec["drill_frames"],
                "u0": float(spec.get("drill_u0", 0.0)),
                "u1": float(spec.get("drill_u1", 1.0)),
                "pingpong": bool(spec.get("drill_pingpong", False)),
                "loop": True,
                "apply_drape": bool(spec["drape_sleeves"]),
            },
        ]

        clips_meta: dict[str, dict[str, Any]] = {}
        frames_3d: list[list[list[int]]] = []
        raw_dir_entries: list[tuple[str, int, int, int, int] | None] = []
        tiles: list[dict[str, Any]] = []

        for cspec in clip_specs:
            cid = cspec["id"]
            act = cspec["act"]
            n_frames = int(cspec["n_frames"])
            clip_fps = int(cspec["fps"])
            stepped_dur_ms = int(round((n_frames / clip_fps) * 1000))
            bind_action(arm, act)
            f_start, f_end = float(act.frame_range[0]), float(act.frame_range[1])
            first_idx = len(frames_3d)
            clip_base_xy: mathutils.Vector | None = None

            for fi in range(n_frames):
                # Reset turntable to canonical south orientation before sampling frames3d.
                tt.rotation_euler = (0.0, 0.0, 0.0)
                frac = fi / float(n_frames)
                u0 = float(cspec["u0"])
                u1 = float(cspec["u1"])
                if cspec["pingpong"]:
                    # Cosine ease ping-pong creates soft Taiji turn apexes and seamless loop wrap.
                    t_u = 0.5 * (1.0 - math.cos(2.0 * math.pi * frac))
                else:
                    t_u = frac
                u_norm = u0 + t_u * (u1 - u0)
                bl_frame = f_start + u_norm * (f_end - f_start)
                i_fr = int(math.floor(bl_frame))
                bpy.context.scene.frame_set(i_fr, subframe=bl_frame - i_fr)
                bpy.context.view_layer.update()
                if cspec["apply_drape"]:
                    drape_taoist_sleeves(arm)
                    bpy.context.view_layer.update()

                pel = live_pos(arm, "Bip001 Pelvis") or rest_pelvis_world.copy()
                if clip_base_xy is None:
                    clip_base_xy = mathutils.Vector((pel.x, pel.y, 0.0))

                lfa = live_pos(arm, "Bip001 L Forearm") or pel
                lha = live_pos(arm, "Bip001 L Hand") or lfa
                rfa = live_pos(arm, "Bip001 R Forearm") or pel
                rha = live_pos(arm, "Bip001 R Hand") or rfa
                rtip = live_pos(arm, "Bip001 R Finger2") or (
                    rha + (rha - rfa).normalized() * 0.12 if (rha - rfa).length > 1e-4 else rha
                )

                pel_norm = mathutils.Vector((pel.x - clip_base_xy.x, pel.y - clip_base_xy.y, pel.z))
                hl = lha - clip_base_xy
                hr = rha - clip_base_xy
                tip = rtip - clip_base_xy

                frames_3d.append([
                    to_mm(pel_norm.x, max(0.0, pel_norm.z - rest_pelvis_world.z), -pel_norm.y),
                    to_mm(hl.x, hl.z, -hl.y),
                    to_mm(hr.x, hr.z, -hr.y),
                    to_mm(tip.x, tip.z, -tip.y),
                ])

                dz = max(0.0, float(pel.z - rest_pelvis_world.z))
                for dname in v4.DIRS_8:
                    tt.rotation_euler = (0.0, 0.0, v4.DIR_YAW_RAD[dname])
                    bpy.context.view_layer.update()
                    pel_d = live_pos(arm, "Bip001 Pelvis") or pel
                    set_camera_target(cam, mathutils.Vector((pel_d.x, pel_d.y, v4.CAM_CENTER_Y + dz)))
                    rendered = render_tile(v4.RES_PX)
                    cropped = crop_tile(rendered, v4.RES_PX, margin_px=1)
                    if cropped is None:
                        raw_dir_entries.append(None)
                        continue
                    arr, px0, py0, px1, py1 = cropped
                    tkey = f"{cid}_{fi}_{dname}"
                    tiles.append({"key": tkey, "rgba": arr, "w": arr.shape[1], "h": arr.shape[0]})
                    raw_dir_entries.append((tkey, px0, py0, px1, py1))

            tt.rotation_euler = (0.0, 0.0, 0.0)
            clips_meta[cid] = {
                "fps": clip_fps,
                "loop": bool(cspec["loop"]),
                "durationMs": stepped_dur_ms,
                "frameCount": n_frames,
                "firstFrameIdx": first_idx,
            }

        v4.quantize_tiles_v4(tiles, max_colors=v4.MAX_PALETTE_COLORS - 1, preserve_outline_ink=False)
        for t in tiles:
            t["rgba"] = v4.apply_outer_ink_outline_1px(t["rgba"])

        pages_imgs, places = v4.pack_tiles_pages_pow2(
            tiles, pad=v4.TILE_PAD_PX, max_dim=v4.MAX_ATLAS_PAGE_PX
        )
        pages_meta: list[dict[str, Any]] = []
        total_png_b = 0
        for pidx, (atlas_rgba, aw, ah) in enumerate(pages_imgs):
            img_rel = f"atlases/sheets/{actor_id}_p{pidx}.png"
            img_abs = os.path.join(v4.OUT_DIR, img_rel)
            v4.write_png_rgba(img_abs, atlas_rgba)
            b = os.path.getsize(img_abs)
            total_png_b += b
            pages_meta.append({"image": img_rel, "width": aw, "height": ah, "bytes": b})

        frames_dir_out: list[list[float | int]] = []
        for entry in raw_dir_entries:
            if entry is None:
                frames_dir_out.append([0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.5, 0.0])
                continue
            tkey, px0, py0, px1, py1 = entry
            pidx, ax0, ay0, ax1, ay1 = places[tkey]
            aw, ah = pages_meta[pidx]["width"], pages_meta[pidx]["height"]
            x0 = (px0 / v4.RES_PX - 0.5) * v4.SPAN_M
            x1 = (px1 / v4.RES_PX - 0.5) * v4.SPAN_M
            y0 = v4.CAM_CENTER_Y + (py0 / v4.RES_PX - 0.5) * v4.SPAN_M
            y1 = v4.CAM_CENTER_Y + (py1 / v4.RES_PX - 0.5) * v4.SPAN_M
            wm = max(1e-4, x1 - x0)
            hm = max(1e-4, y1 - y0)
            anchor_x = -x0 / wm
            anchor_y = -y0 / hm
            su0, sv0, su1, sv1 = v4.tile_uv_rect_q6(ax0, ay0, ax1, ay1, aw, ah)
            frames_dir_out.append([
                pidx,
                su0,
                sv0,
                su1,
                sv1,
                v4.q4(wm),
                v4.q4(hm),
                v4.q4(anchor_x),
                v4.q4(anchor_y),
            ])

        sheet_doc: dict[str, Any] = {
            "schemaVersion": v4.SCHEMA_VERSION,
            "id": actor_id,
            "kind": "sheet",
            "heightM": spec["heightM"],
            "resPx": v4.RES_PX,
            "spanM": v4.SPAN_M,
            "camCenterY": v4.CAM_CENTER_Y,
            "camElevDeg": v4.CAM_ELEV_DEG,
            "dirs": v4.DIRS_8,
            "pages": pages_meta,
            "clips": clips_meta,
            "frames3d": frames_3d,
            "framesDir": frames_dir_out,
        }
        sheet_abs = os.path.join(v4.SHEETS_DIR, f"{actor_id}.sheet.json")
        jbytes = v4.write_compact_json(sheet_abs, sheet_doc)
        print(
            f"[CROWD SHEET] {actor_id}: {len(clips_meta)} clips, {len(frames_3d)}f, "
            f"{len(pages_meta)}p ({total_png_b // 1024}KB PNG, {jbytes // 1024}KB JSON) "
            f"in {time.time() - t0:.1f}s"
        )
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def update_manifest() -> int:
    """Safely insert or update ONLY the two Stage 3b crowd sheet actors in manifest.json."""
    with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
        manifest = json.load(f)
    actors = manifest.get("actors")
    if not isinstance(actors, dict):
        raise RuntimeError("manifest.json missing actors dict")

    for actor_id, spec in CROWD_SPECS.items():
        actors[actor_id] = {
            "kind": "sheet",
            "sheet": f"sheets/{actor_id}.sheet.json",
            "heightM": spec["heightM"],
        }

    byte_len = v4.write_compact_json(MANIFEST_PATH, manifest)
    if byte_len >= MANIFEST_MAX_BYTES:
        raise RuntimeError(f"manifest.json byte size {byte_len} exceeds < {MANIFEST_MAX_BYTES} budget")
    print(f"[MANIFEST] Updated {MANIFEST_PATH} ({byte_len} bytes / {MANIFEST_MAX_BYTES} limit, actors={len(actors)})")
    return byte_len


def audit_crowd_sheets() -> None:
    """Validate sheet metadata, 180-deg flip guard, manifest size, and pixel hygiene."""
    from audit_rig2d_pixel_hygiene import _audit_tile_metrics

    m_bytes = os.path.getsize(MANIFEST_PATH)
    assert m_bytes < MANIFEST_MAX_BYTES, f"manifest.json too large: {m_bytes} >= {MANIFEST_MAX_BYTES}"
    with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
        manifest = json.load(f)
    actors = manifest["actors"]
    assert len([k for k in actors if k.startswith("npc_")]) == 34, "NPC count altered!"
    assert sum(1 for v in actors.values() if v.get("kind") == "sheet") >= 39, "Expected >=39 sheets"

    for actor_id, spec in CROWD_SPECS.items():
        assert actors.get(actor_id) == {
            "kind": "sheet",
            "sheet": f"sheets/{actor_id}.sheet.json",
            "heightM": spec["heightM"],
        }, f"Bad manifest entry for {actor_id}"

        sheet_abs = os.path.join(v4.SHEETS_DIR, f"{actor_id}.sheet.json")
        with open(sheet_abs, "r", encoding="utf-8") as f:
            doc = json.load(f)

        assert doc["schemaVersion"] == v4.SCHEMA_VERSION
        assert doc["id"] == actor_id
        assert doc["kind"] == "sheet"
        assert doc["resPx"] == 176
        assert doc["dirs"] == v4.DIRS_8
        assert len(doc["framesDir"]) == len(doc["frames3d"]) * 8

        idle = doc["clips"]["idle"]
        drill = doc["clips"]["drill_martial"]
        assert idle["fps"] == spec["idle_fps"] and idle["loop"] is True and idle["frameCount"] == spec["idle_frames"]
        assert drill["fps"] == spec["drill_fps"] and drill["loop"] is True and drill["frameCount"] == spec["drill_frames"]

        f0 = doc["frames3d"][idle["firstFrameIdx"]]
        hl_x, hr_x = f0[1][0], f0[2][0]
        assert hl_x > 0 and hr_x < 0, f"{actor_id} failed 180-deg flip guard: hL[0]={hl_x}, hR[0]={hr_x}"
        for fi_idle in range(idle["frameCount"]):
            fr_idle = doc["frames3d"][idle["firstFrameIdx"] + fi_idle]
            assert fr_idle[1][0] > 0 > fr_idle[2][0], (
                f"{actor_id} idle f{fi_idle} hand spread corrupted: hL={fr_idle[1]}, hR={fr_idle[2]}"
            )
            assert abs(fr_idle[0][0]) <= 12 and abs(fr_idle[0][2]) <= 12, (
                f"{actor_id} idle f{fi_idle} unexpected pel XZ drift: {fr_idle[0]}"
            )
            assert abs(fr_idle[1][2] - f0[1][2]) < 80 and abs(fr_idle[2][2] - f0[2][2]) < 80, (
                f"{actor_id} idle f{fi_idle} turntable Z bleed suspected: f0={f0}, f={fr_idle}"
            )

        pages_td: list[np.ndarray] = []
        for p in doc["pages"]:
            assert p["width"] <= 2048 and p["height"] <= 2048, f"Page too big: {p}"
            img_td = v4.read_png_rgba_top_down(os.path.join(v4.OUT_DIR, p["image"]))
            assert img_td.shape[:2] == (p["height"], p["width"])
            alpha = img_td[:, :, 3]
            assert int(np.logical_and(alpha > 0, alpha < 255).sum()) == 0, f"{actor_id} semi-transparent pixels"
            nz_trans = int((img_td[alpha == 0].sum(axis=1) > 0).sum())
            assert nz_trans == 0, f"{actor_id} transNZ={nz_trans}"
            uniq_rgb = int(np.unique(img_td[alpha > 0, :3].reshape(-1, 3), axis=0).shape[0])
            assert uniq_rgb <= 64, f"{actor_id} page palette {uniq_rgb} > 64"
            pure_blk = int(((alpha > 0) & (img_td[:, :, 0] == 0) & (img_td[:, :, 1] == 0) & (img_td[:, :, 2] == 0)).sum())
            assert pure_blk == 0, f"{actor_id} pure black pixels={pure_blk}"
            pages_td.append(img_td)

        # Hygiene audit across all baked tiles via packed page UVs
        worst = {"islands": 0, "holes": 0, "int_ink": 0, "spikes": 0, "uv_err": 0.0}
        for di, dvec in enumerate(doc["framesDir"]):
            pidx, u0, v0, u1, v1, wm, hm, ax, ay = dvec
            if wm <= 0.001 or hm <= 0.001:
                continue
            pg = pages_td[pidx]
            ah, aw = pg.shape[:2]
            x0 = int(round(u0 * aw))
            x1 = int(round(u1 * aw))
            by0 = int(round(v0 * ah))
            by1 = int(round(v1 * ah))
            ty0 = ah - by1
            ty1 = ah - by0
            tile_td = np.ascontiguousarray(pg[ty0:ty1, x0:x1, :])
            tile_bu = np.ascontiguousarray(tile_td[::-1])
            m = _audit_tile_metrics(tile_bu, is_sheet_tile=True, is_weapon=False)
            worst["islands"] += m["detachedIslands"]
            worst["holes"] += m["interiorHoles"]
            worst["int_ink"] += m["interiorInkDots"]
            worst["spikes"] += m["straySpikes"]
            pw = max(1, x1 - x0)
            ph = max(1, by1 - by0)
            uv_err = abs((wm / hm) - (pw / ph)) / max(1e-6, pw / ph)
            worst["uv_err"] = max(worst["uv_err"], uv_err)

        assert worst["islands"] == 0, f"{actor_id} detached islands={worst['islands']}"
        assert worst["holes"] == 0, f"{actor_id} enclosed holes={worst['holes']}"
        assert worst["int_ink"] == 0, f"{actor_id} interior ink={worst['int_ink']}"
        assert worst["spikes"] == 0, f"{actor_id} stray spikes={worst['spikes']}"
        assert worst["uv_err"] <= 0.012, f"{actor_id} uv aspect err={worst['uv_err']:.5f}"

        print(
            f"[AUDIT OK] {actor_id}: pages={[p['image'] + ':' + str(p['width']) + 'x' + str(p['height']) for p in doc['pages']]}, "
            f"idle_f0 hL[0]={hl_x} hR[0]={hr_x}, clips=idle({idle['frameCount']}f@{idle['fps']}fps)+"
            f"drill_martial({drill['frameCount']}f@{drill['fps']}fps), "
            f"hygiene={worst}"
        )


def _extract_tile_td(doc: dict[str, Any], pages_td: list[np.ndarray], frame_idx: int, dir_name: str) -> tuple[np.ndarray, float, float]:
    dir_idx = v4.DIRS_8.index(dir_name)
    dvec = doc["framesDir"][frame_idx * 8 + dir_idx]
    pidx, u0, v0, u1, v1, wm, hm, ax, ay = dvec
    pg = pages_td[pidx]
    ah, aw = pg.shape[:2]
    x0 = int(round(u0 * aw))
    x1 = int(round(u1 * aw))
    by0 = int(round(v0 * ah))
    by1 = int(round(v1 * ah))
    tile_td = np.ascontiguousarray(pg[ah - by1 : ah - by0, x0:x1, :])
    return tile_td, float(ax), float(ay)


def build_proof_contact_sheet(proof_path: str) -> None:
    """Slice idle + drill_martial across South, East, North-East from packed sheets."""
    from PIL import Image, ImageDraw

    scale = 4
    sample_dirs = ("south", "east", "north-east")
    drill_sample_offsets = (0, 3, 6, 9, 12, 15, 18, 21)

    # First pass: determine max cell geometry with ground-anchor alignment
    panels: list[dict[str, Any]] = []
    max_above_px = 0
    max_below_px = 0
    max_left_px = 0
    max_right_px = 0

    for actor_id, spec in CROWD_SPECS.items():
        with open(os.path.join(v4.SHEETS_DIR, f"{actor_id}.sheet.json"), "r", encoding="utf-8") as f:
            doc = json.load(f)
        pages_td = [v4.read_png_rgba_top_down(os.path.join(v4.OUT_DIR, p["image"])) for p in doc["pages"]]
        idle_clip = doc["clips"]["idle"]
        drill_clip = doc["clips"]["drill_martial"]
        f0 = doc["frames3d"][idle_clip["firstFrameIdx"]]

        frame_picks: list[tuple[str, int]] = [
            ("idle f0", idle_clip["firstFrameIdx"]),
            ("idle f4", idle_clip["firstFrameIdx"] + 4),
        ]
        for off in drill_sample_offsets:
            if off < drill_clip["frameCount"]:
                frame_picks.append((f"drill f{off}", drill_clip["firstFrameIdx"] + off))

        rows: list[tuple[str, list[tuple[str, np.ndarray, float, float]]]] = []
        for dname in sample_dirs:
            row_items = []
            for label, abs_fi in frame_picks:
                tile_td, ax, ay = _extract_tile_td(doc, pages_td, abs_fi, dname)
                th, tw = tile_td.shape[:2]
                # ay in top-down quad: anchorY is measured from quad bottom upward (y0 = -anchorY*hm)
                foot_y = th * (1.0 - ay)
                foot_x = tw * ax
                max_above_px = max(max_above_px, int(math.ceil(foot_y)))
                max_below_px = max(max_below_px, int(math.ceil(th - foot_y)))
                max_left_px = max(max_left_px, int(math.ceil(foot_x)))
                max_right_px = max(max_right_px, int(math.ceil(tw - foot_x)))
                row_items.append((label, tile_td, ax, ay))
            rows.append((dname, row_items))

        panels.append({
            "actor_id": actor_id,
            "title": (
                f"{spec['title']} | pages={len(doc['pages'])} "
                f"({doc['pages'][0]['width']}x{doc['pages'][0]['height']}) | "
                f"idle_f0 hL[0]={f0[1][0]} > 0 > hR[0]={f0[2][0]}"
            ),
            "rows": rows,
        })

    pad_x = 12
    pad_top = 18
    pad_bot = 8
    tile_w = (max_left_px + max_right_px) * scale
    tile_h = (max_above_px + max_below_px) * scale
    cell_w = max(140, tile_w + pad_x)
    cell_h = tile_h + pad_top + pad_bot
    label_col_w = 130
    header_h = 38
    panel_gap = 20
    n_cols = max(len(r[1]) for p in panels for r in p["rows"])
    total_rows = sum(len(p["rows"]) for p in panels)

    canvas_w = label_col_w + n_cols * cell_w + 24
    canvas_h = len(panels) * header_h + total_rows * cell_h + (len(panels) - 1) * panel_gap + 24
    canvas = Image.new("RGBA", (canvas_w, canvas_h), (28, 32, 38, 255))
    draw = ImageDraw.Draw(canvas)

    cur_y = 12
    for pi, panel in enumerate(panels):
        draw.rectangle([10, cur_y, canvas_w - 10, cur_y + header_h - 6], fill=(40, 48, 58, 255))
        draw.text((18, cur_y + 10), panel["title"], fill=(246, 224, 150, 255))
        cur_y += header_h

        for dname, row_items in panel["rows"]:
            draw.text((16, cur_y + cell_h // 2 - 6), f"dir: {dname}", fill=(195, 220, 240, 255))
            ground_y = cur_y + pad_top + max_above_px * scale
            draw.line([(label_col_w, ground_y), (canvas_w - 14, ground_y)], fill=(62, 74, 88, 255), width=1)

            for ci, (flabel, tile_td, ax, ay) in enumerate(row_items):
                cx = label_col_w + ci * cell_w
                draw.rectangle([cx, cur_y, cx + cell_w - 4, cur_y + cell_h - 4], outline=(48, 54, 64, 255))
                draw.text((cx + 6, cur_y + 3), flabel, fill=(210, 218, 228, 255))

                th, tw = tile_td.shape[:2]
                foot_x = tw * ax
                foot_y = th * (1.0 - ay)
                ox = cx + (cell_w - 4) // 2 - int(round(foot_x * scale))
                oy = ground_y - int(round(foot_y * scale))
                im_scaled = Image.fromarray(tile_td, "RGBA").resize((tw * scale, th * scale), Image.NEAREST)
                canvas.alpha_composite(im_scaled, dest=(ox, oy))

            cur_y += cell_h
        cur_y += panel_gap

    os.makedirs(os.path.dirname(proof_path), exist_ok=True)
    canvas.save(proof_path)
    print(f"[PROOF] Wrote {proof_path} ({canvas_w}x{canvas_h})")


def main() -> None:
    parser = argparse.ArgumentParser(description="Bake Stage 3b looping martial disciple Rig2D sheets.")
    parser.add_argument("--worker-id", default="", help="Internal Blender worker target actor ID")
    parser.add_argument("--parallel", type=int, default=2, help="Number of concurrent Blender processes")
    parser.add_argument("--audit-only", action="store_true", help="Skip baking; audit sheets + build proof")
    parser.add_argument("--proof-sheet", default=DEFAULT_PROOF_PATH, help="Output proof contact sheet PNG path")
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    args = parser.parse_args(argv)

    if args.worker_id:
        run_blender_bake_for_actor(args.worker_id)
        return

    if not args.audit_only:
        actor_ids = list(CROWD_SPECS.keys())
        max_jobs = max(1, min(args.parallel, len(actor_ids)))
        t0 = time.time()
        procs: list[tuple[str, subprocess.Popen[Any]]] = []
        queue = list(actor_ids)
        while queue or procs:
            while queue and len(procs) < max_jobs:
                aid = queue.pop(0)
                cmd = [
                    BLENDER_EXE,
                    "-b",
                    "--factory-startup",
                    "-P",
                    os.path.abspath(__file__),
                    "--",
                    "--worker-id",
                    aid,
                ]
                print(f"[LAUNCH] Blender worker for {aid}")
                procs.append((aid, subprocess.Popen(cmd)))
            still_running: list[tuple[str, subprocess.Popen[Any]]] = []
            for aid, proc in procs:
                rc = proc.poll()
                if rc is None:
                    still_running.append((aid, proc))
                elif rc != 0:
                    for _, other in still_running:
                        other.terminate()
                    raise RuntimeError(f"Blender worker failed for {aid} with exit code {rc}")
            procs = still_running
            if procs:
                time.sleep(0.5)
        print(f"[BAKE COMPLETE] All {len(actor_ids)} disciple sheets baked in {time.time() - t0:.1f}s")
        update_manifest()

    audit_crowd_sheets()
    build_proof_contact_sheet(args.proof_sheet)


if __name__ == "__main__":
    main()
