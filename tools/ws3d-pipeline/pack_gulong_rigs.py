"""Blender 5.2 Co Long 3D Cel-Anime Rig Packer & Proof Sheet Generator.

Packs 5 Co Long skeletal characters from wave1_hd30 / wave1 into unified
multi-animation GLB files in public/assets/ws3d/actors/ with:
  - 1 unified rigged SkinnedMesh + 1 Skeleton
  - ALL 7 cleanly named animation clips: idle, walk, run, attack, hurt, die, rest
  - Weighted per-part smart decimation (<= 6,500 tris hero/boss, <= 4,500 tris mobs)
  - 512x512 compact embedded albedo textures (<= 3.0 MB per GLB)
  - Normalized Y-up, facing +Z (front toward camera), feet grounded at y = 0.0,
    standing height ~1.85m (boss_tam_ma_tong_su ~2.25m)
  - Manifest public/assets/ws3d/actors/manifest.json (schemaVersion 1.0.0-ws3d-actors)

Usage (Blender 5.2):
  "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" -b -P tools/ws3d-pipeline/pack_gulong_rigs.py -- --proof-out <path.png>
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import struct
import sys
import tempfile
from pathlib import Path
from typing import Any

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from reskin_hero_vo_mon import apply_hero_reskin_geometry, reskin_ba026_albedo_pixels

REPO_ROOT = Path(__file__).resolve().parents[2]
SPRITE_WORK_DIR = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work"
OUT_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "actors"

ACTIONS: tuple[str, ...] = ("idle", "walk", "run", "attack", "hurt", "die", "rest")
LOOPING_ACTIONS: frozenset[str] = frozenset({"idle", "walk", "run", "rest"})
FPS = 24

# Target durations (seconds) for wave1 low-frame clips (dd001) so playback speed matches wave1_hd30.
DD001_TARGET_SEC: dict[str, float] = {
    "idle": 1.60,
    "walk": 0.85,
    "run": 0.68,
    "attack": 0.88,
    "hurt": 0.50,
    "die": 0.85,
    "rest": 1.05,
}

# Per-pack specifications.
PACK_SPECS: tuple[dict[str, Any], ...] = (
    {
        "packId": "vo_mon_nam_ba026",
        "code": "ba026",
        "glbFolder": "wave1_hd30",
        "file": "vo_mon_nam_ba026.glb",
        "targetHeightM": 1.85,
        "maxTris": 6500,
        "targetTris": 5850,
        "outlineThickness": 0.010,
        "attachWeapon": None,
        "stretchDurations": None,
        "woodRemap": False,
        "heroReskin": False,
    },
    {
        "packId": "vo_mon_nu_dd001",
        "code": "dd001",
        "glbFolder": "wave1",
        "file": "vo_mon_nu_dd001.glb",
        "targetHeightM": 1.82,
        "maxTris": 6500,
        "targetTris": 6100,
        "outlineThickness": 0.010,
        "attachWeapon": None,
        "stretchDurations": DD001_TARGET_SEC,
        "woodRemap": False,
    },
    {
        "packId": "mob_moc_nhan_za001",
        "code": "za001",
        "glbFolder": "wave1_hd30",
        "file": "mob_moc_nhan_za001.glb",
        "targetHeightM": 1.85,
        "maxTris": 4500,
        "targetTris": 4050,
        "outlineThickness": 0.010,
        "attachWeapon": None,
        "stretchDurations": None,
        "woodRemap": True,
    },
    {
        "packId": "mob_son_tac_bc003",
        "code": "bc003",
        "glbFolder": "wave1_hd30",
        "file": "mob_son_tac_bc003.glb",
        "targetHeightM": 1.85,
        "maxTris": 4500,
        "targetTris": 4100,
        "outlineThickness": 0.010,
        "attachWeapon": "wp3001a",
        "stretchDurations": None,
        "woodRemap": False,
    },
    {
        "packId": "boss_tam_ma_tong_su",
        "code": "bb025",
        "glbFolder": "wave1_hd30",
        "file": "boss_tam_ma_tong_su.glb",
        "targetHeightM": 2.25,
        "maxTris": 6500,
        "targetTris": 5850,
        "outlineThickness": 0.012,
        "attachWeapon": "wp2013a",
        "stretchDurations": None,
        "woodRemap": False,
    },
)


def load_merged_pbr_index() -> dict[str, dict[str, Any]]:
    merged: dict[str, dict[str, Any]] = {}
    for rel in ("_pbr_maps/pbr-index.json", "_pbr_maps_m2/pbr-index.json"):
        p = SPRITE_WORK_DIR / rel
        if not p.is_file():
            continue
        data = json.loads(p.read_text(encoding="utf-8"))
        for code, mats in data.items():
            if isinstance(mats, dict) and mats:
                merged[code] = dict(mats)
    if "bb025" in merged and "bb025_skin" in merged["bb025"] and "skin" not in merged["bb025"]:
        merged["bb025"]["skin"] = merged["bb025"]["bb025_skin"]
    return merged


def load_merged_extras_index() -> dict[str, Any]:
    merged: dict[str, Any] = {}
    for rel in ("_extracted_extras/extras-index.json", "_extracted_extras_m2/extras-index.json"):
        p = SPRITE_WORK_DIR / rel
        if p.is_file():
            data = json.loads(p.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                merged.update(data)
    return merged


def should_drop_mesh(obj: bpy.types.Object) -> bool:
    name_l = obj.name.lower()
    if obj.parent is None and name_l.startswith("icosphere"):
        return True
    drop_tokens = (
        "_lod",
        "eyeshadow",
        "eye_shadow",
        "eyes_shadow",
        "hair_transparent",
        "hair_transpant",
        "beard_transparent",
        "beard_transpant",
        "oralcavity",
        "tongue",
        "tooth",
    )
    if name_l.startswith("skip_"):
        return True
    return any(tok in name_l for tok in drop_tokens)


def is_weapon_object(obj: bpy.types.Object) -> bool:
    nl = obj.name.lower()
    return "slot_weapon_" in nl or nl.startswith("wp")


def classify_mesh_role(obj: bpy.types.Object) -> str:
    nl = obj.name.lower()
    if is_weapon_object(obj):
        return "weapon"
    if "eyebrow" in nl or "eyeblow" in nl:
        return "eyebrow"
    if "eye" in nl:
        return "eye"
    if "headdress" in nl or "hat" in nl:
        return "hat"
    if "head" in nl:
        return "head"
    if "hair" in nl or "beard" in nl or "bread" in nl:
        return "hair"
    return "body"


def unitypy_obj_to_gltf_xyz(ox: float, oy: float, oz: float) -> tuple[float, float, float]:
    return (-float(ox), float(oz), float(oy))


def build_weapon_obj(obj_path: Path, albedo_path: Path | None, obj_name: str) -> bpy.types.Object:
    raw_verts: list[tuple[float, float, float]] = []
    raw_uvs: list[tuple[float, float]] = []
    tri_pos: list[tuple[int, int, int]] = []
    tri_uv: list[tuple[int, int, int]] = []

    for line in obj_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        if line.startswith("v "):
            _, x, y, z = line.split()[:4]
            raw_verts.append(unitypy_obj_to_gltf_xyz(float(x), float(y), float(z)))
        elif line.startswith("vt "):
            parts = line.split()
            raw_uvs.append((float(parts[1]), float(parts[2])))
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

    mesh = bpy.data.meshes.new(obj_name + "_mesh")
    mesh.from_pydata(raw_verts, [], tri_pos)
    if raw_uvs and tri_uv:
        uv_layer = mesh.uv_layers.new(name="UVMap")
        for poly_idx, poly in enumerate(mesh.polygons):
            poly.use_smooth = True
            t_idx = tri_uv[poly_idx]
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
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = bpy.data.images.load(str(albedo_path), check_existing=True)
        tex_n.image.colorspace_settings.name = "sRGB"
        nt.links.new(tex_n.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = 0.35
    bsdf.inputs["Roughness"].default_value = 0.45
    mesh.materials.append(mat)

    obj = bpy.data.objects.new(obj_name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def attach_extra_weapon_if_needed(
    code: str,
    weapon_key: str | None,
    extras_idx: dict[str, Any],
) -> bpy.types.Object | None:
    if not weapon_key or weapon_key not in extras_idx:
        return None
    empties = [o for o in bpy.data.objects if "SLOT_WEAPON_A_SOCKET" in o.name and o.type == "EMPTY"]
    leaf = next((o for o in empties if not any(c.parent == o for c in empties)), empties[-1] if empties else None)
    if leaf is None:
        print(f"  [WARN] {code}: no SLOT_WEAPON_A_SOCKET found for {weapon_key}")
        return None
    ex = extras_idx[weapon_key]
    alb = Path(ex["albedo"]) if ex.get("albedo") else None
    wp_obj = build_weapon_obj(Path(ex["obj"]), alb, f"SLOT_WEAPON_A_{weapon_key}")
    wp_obj.parent = leaf
    wp_obj.location = (0.0, 0.0, 0.0)
    wp_obj.rotation_euler = (0.0, 0.0, 0.0)
    wp_obj.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()
    return wp_obj


def bake_rigid_weapon_to_armature(wp_obj: bpy.types.Object, arm: bpy.types.Object) -> None:
    """Convert bone/empty-parented weapon into a SkinnedMesh weighted 1.0 to Bip001 R Hand."""
    hand_bone = next(
        (b.name for b in arm.data.bones if b.name == "Bip001 R Hand"),
        next((b.name for b in arm.data.bones if "r hand" in b.name.lower()), None),
    )
    if hand_bone is None:
        print(f"  [WARN] Could not find R Hand bone on {arm.name} for {wp_obj.name}")
        return

    # Switch armature to REST pose to capture exact bind-pose world transform of the weapon.
    prev_pos = arm.data.pose_position
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()

    # Keep world matrix at REST pose, then bake into mesh vertices relative to world origin (where skinned body meshes live).
    wp_world = wp_obj.matrix_world.copy()
    arm.data.pose_position = prev_pos
    bpy.context.view_layer.update()

    wp_obj.parent = None
    wp_obj.matrix_world = Matrix.Identity(4)
    wp_obj.data.transform(wp_world)
    wp_obj.data.update()

    # Assign 1.0 skinning weight to R Hand bone.
    wp_obj.vertex_groups.clear()
    vg = wp_obj.vertex_groups.new(name=hand_bone)
    all_v = [v.index for v in wp_obj.data.vertices]
    if all_v:
        vg.add(all_v, 1.0, "REPLACE")

    # Ensure bone is marked deform so glTF skin exports it cleanly.
    arm.data.bones[hand_bone].use_deform = True

    for mod in list(wp_obj.modifiers):
        wp_obj.modifiers.remove(mod)
    amod = wp_obj.modifiers.new(name="Armature", type="ARMATURE")
    amod.object = arm
    amod.use_vertex_groups = True


def count_tris(mesh: bpy.types.Mesh) -> int:
    return sum(max(0, len(p.vertices) - 2) for p in mesh.polygons)


def apply_decimate_to_budget(obj: bpy.types.Object, target_tris: int, preserve_uv: bool = True) -> int:
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)

    cur = count_tris(obj.data)
    if cur <= target_tris:
        return cur

    # Never WELD rigged meshes (merging close sleeves/hair/torso verts corrupts bone weights).
    ratio = max(0.05, min(0.98, target_tris / float(max(1, cur))))
    dec = obj.modifiers.new(name="DecimateSmart", type="DECIMATE")
    dec.decimate_type = "COLLAPSE"
    dec.ratio = ratio
    dec.use_collapse_triangulate = True
    dec.delimit = {"UV", "MATERIAL"} if preserve_uv else {"MATERIAL"}
    bpy.ops.object.modifier_move_to_index(modifier=dec.name, index=0)
    bpy.ops.object.modifier_apply(modifier=dec.name)

    after = count_tris(obj.data)
    if after > int(target_tris * 1.15) and preserve_uv:
        ratio2 = max(0.06, min(0.95, target_tris / float(max(1, after))))
        dec2 = obj.modifiers.new(name="DecimatePass2", type="DECIMATE")
        dec2.decimate_type = "COLLAPSE"
        dec2.ratio = ratio2
        dec2.use_collapse_triangulate = True
        dec2.delimit = {"MATERIAL"}
        bpy.ops.object.modifier_move_to_index(modifier=dec2.name, index=0)
        bpy.ops.object.modifier_apply(modifier=dec2.name)
        after = count_tris(obj.data)
    obj.data.validate(verbose=False)
    return after


def allocate_part_budgets(meshes: list[bpy.types.Object], total_target: int) -> dict[bpy.types.Object, int]:
    """Allocate per-part triangle budgets prioritizing face, eyes, silhouette cloth, and weapon."""
    role_priority_share: dict[str, float] = {
        "eye": 0.035,
        "eyebrow": 0.025,
        "head": 0.175,
        "hair": 0.195,
        "hat": 0.060,
        "weapon": 0.085,
        "body": 0.425,
    }
    by_role: dict[str, list[bpy.types.Object]] = {}
    for m in meshes:
        by_role.setdefault(classify_mesh_role(m), []).append(m)

    # Compute raw budgets capped by each part's actual triangle count so surplus redistributes to high-poly parts.
    raw_tris = {m: count_tris(m.data) for m in meshes}
    present_roles = list(by_role.keys())
    weight_sum = sum(role_priority_share.get(r, 0.1) for r in present_roles)
    budgets: dict[bpy.types.Object, int] = {}

    for role, objs in by_role.items():
        role_budget = int(total_target * (role_priority_share.get(role, 0.1) / max(1e-6, weight_sum)))
        role_raw_sum = sum(raw_tris[o] for o in objs)
        for o in objs:
            frac = raw_tris[o] / float(max(1, role_raw_sum))
            budgets[o] = max(48, int(role_budget * frac))

    # Redistribute unused budget from parts that already have fewer tris than allocated.
    for _ in range(3):
        surplus = 0
        needy: list[bpy.types.Object] = []
        for m in meshes:
            if budgets[m] > raw_tris[m]:
                surplus += budgets[m] - raw_tris[m]
                budgets[m] = raw_tris[m]
            elif raw_tris[m] > budgets[m]:
                needy.append(m)
        if surplus <= 0 or not needy:
            break
        need_sum = sum(raw_tris[m] - budgets[m] for m in needy)
        for m in needy:
            add = int(surplus * ((raw_tris[m] - budgets[m]) / float(max(1, need_sum))))
            budgets[m] = min(raw_tris[m], budgets[m] + add)
    return budgets


def remap_za001_wood_pixels(pixels_rgba: np.ndarray, mat_name: str) -> np.ndarray:
    """Apply warm carved cedar/pine wood luminance ramp (matching render_cel_anime_mobs.py) in sRGB space."""
    mat_l = mat_name.lower()
    if "cloht_c" in mat_l or "cloth_c" in mat_l:
        stops = (
            (0.00, (56, 28, 17)),
            (0.20, (96, 50, 26)),
            (0.58, (128, 68, 36)),
            (1.00, (148, 82, 44)),
        )
    elif "cloht_b" in mat_l or "cloth_b" in mat_l:
        stops = (
            (0.00, (118, 70, 36)),
            (0.08, (158, 102, 54)),
            (0.22, (194, 140, 80)),
            (0.50, (222, 176, 110)),
            (0.85, (238, 200, 138)),
        )
    elif "head" in mat_l:
        stops = (
            (0.00, (74, 38, 21)),
            (0.05, (132, 76, 40)),
            (0.14, (176, 122, 68)),
            (0.35, (212, 162, 98)),
            (0.75, (236, 196, 134)),
        )
    else:
        stops = (
            (0.00, (56, 28, 17)),
            (0.045, (108, 56, 29)),
            (0.12, (142, 82, 44)),
            (0.28, (186, 130, 72)),
            (0.55, (218, 172, 106)),
            (0.85, (236, 198, 136)),
        )

    rgb = np.clip(pixels_rgba[..., :3], 0.0, 1.0)
    # sRGB luminance approximation
    lum = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    xs = np.array([s[0] for s in stops], dtype=np.float32)
    out = np.empty_like(pixels_rgba)
    for ch in range(3):
        ys = np.array([s[1][ch] / 255.0 for s in stops], dtype=np.float32)
        out[..., ch] = np.interp(lum, xs, ys)
    # Mild cel warmth boost
    out[..., :3] = np.clip(out[..., :3] * 1.06, 0.0, 1.0)
    out[..., 3] = pixels_rgba[..., 3]
    return out


def optimize_materials_and_textures(
    unified_obj: bpy.types.Object,
    code: str,
    pbr_index: dict[str, dict[str, Any]],
    wood_remap: bool,
    hero_reskin: bool,
    tmp_dir: Path,
) -> None:
    """Rebuild clean cel-ready Principled materials with resized <=512x512 sRGB albedo textures."""
    char_pbr = pbr_index.get(code, {})
    processed_mats: dict[str, bpy.types.Material] = {}

    for slot in unified_obj.material_slots:
        mat = slot.material
        if mat is None:
            continue
        canon = re.sub(r"\.\d{3}$", "", mat.name)
        if canon in processed_mats:
            slot.material = processed_mats[canon]
            continue

        if canon.startswith("hkh_"):
            processed_mats[canon] = mat
            continue

        pbr_info = char_pbr.get(canon) or char_pbr.get(mat.name)
        mat_l = canon.lower()

        # Determine alpha cutout flag
        alpha_mode = (pbr_info or {}).get("alpha_mode", "OPAQUE")
        is_cutout = alpha_mode in ("CUTOUT", "BLEND") or any(
            tok in mat_l for tok in ("hair", "cutout", "beard", "bread", "eyebrow", "eyeblow", "cloht_c", "cloth_c")
        )
        is_weapon = "wp" in mat_l or "weapon" in mat_l
        is_small = any(tok in mat_l for tok in ("eye", "eyebrow", "eyeblow", "mouth"))
        target_dim = 256 if is_small else 512

        # Find source image: prefer pbr_index albedo if present, else existing material's TEX_IMAGE
        src_img: bpy.types.Image | None = None
        if pbr_info and pbr_info.get("albedo") and Path(pbr_info["albedo"]).is_file():
            src_img = bpy.data.images.load(str(pbr_info["albedo"]), check_existing=False)
        elif mat.node_tree:
            for node in mat.node_tree.nodes:
                if node.type == "TEX_IMAGE" and node.image is not None:
                    src_img = node.image
                    break

        new_img: bpy.types.Image | None = None
        if src_img is not None:
            w, h = src_img.size[0], src_img.size[1]
            if w > 0 and h > 0:
                img_copy = src_img.copy()
                if w > target_dim or h > target_dim:
                    scale = target_dim / float(max(w, h))
                    nw = max(32, int(round(w * scale)))
                    nh = max(32, int(round(h * scale)))
                    img_copy.scale(nw, nh)
                else:
                    nw, nh = w, h

                buf = np.empty(nw * nh * 4, dtype=np.float32)
                img_copy.pixels.foreach_get(buf)
                bpy.data.images.remove(img_copy)

                px = buf.reshape((nh, nw, 4))
                if wood_remap:
                    px = remap_za001_wood_pixels(px, canon)
                if hero_reskin:
                    px = reskin_ba026_albedo_pixels(px, canon)
                if not is_cutout:
                    px[..., 3] = 1.0
                src_max = float(px[..., :3].max())

                out_img = bpy.data.images.new(name=f"{code}_{canon}_out", width=nw, height=nh, alpha=is_cutout)
                out_img.colorspace_settings.name = "sRGB"
                out_img.pixels.foreach_set(np.ascontiguousarray(px.reshape(-1), dtype=np.float32))
                out_img.update()
                out_img.pack()

                ext = "png" if is_cutout else "jpg"
                out_tex = tmp_dir / f"{code}_{re.sub(r'[^a-zA-Z0-9_]', '_', canon)}.{ext}"
                out_img.filepath_raw = str(out_tex)
                out_img.file_format = "PNG" if is_cutout else "JPEG"
                if not is_cutout:
                    bpy.context.scene.render.image_settings.quality = 85
                out_img.save()
                bpy.data.images.remove(out_img)

                new_img = bpy.data.images.load(str(out_tex), check_existing=False)
                new_img.colorspace_settings.name = "sRGB"
                chk = np.empty(nw * nh * 4, dtype=np.float32)
                new_img.pixels.foreach_get(chk)
                if src_max > 0.05 and float(chk.reshape(-1, 4)[:, :3].max()) < 0.02:
                    raise RuntimeError(f"Saved texture {out_tex.name} lost RGB data (src_max={src_max:.3f})!")
                new_img.pack()

        # Rebuild clean Principled BSDF node tree (albedo + optional cutout alpha only)
        clean_mat = bpy.data.materials.new(name=canon)
        nt = clean_mat.node_tree
        nt.nodes.clear()

        out_n = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(bsdf.outputs["BSDF"], out_n.inputs["Surface"])

        bsdf.inputs["Metallic"].default_value = 0.35 if is_weapon else 0.0
        bsdf.inputs["Roughness"].default_value = 0.42 if is_weapon else 0.82

        if new_img is not None:
            tex_n = nt.nodes.new("ShaderNodeTexImage")
            tex_n.image = new_img
            nt.links.new(tex_n.outputs["Color"], bsdf.inputs["Base Color"])
            if is_cutout:
                gt = nt.nodes.new("ShaderNodeMath")
                gt.operation = "GREATER_THAN"
                gt.inputs[1].default_value = 0.42
                nt.links.new(tex_n.outputs["Alpha"], gt.inputs[0])
                nt.links.new(gt.outputs["Value"], bsdf.inputs["Alpha"])

        if is_cutout:
            clean_mat.use_backface_culling = False
            if hasattr(clean_mat, "blend_method"):
                clean_mat.blend_method = "CLIP"
            if hasattr(clean_mat, "alpha_threshold"):
                clean_mat.alpha_threshold = 0.42
            if hasattr(clean_mat, "surface_render_method"):
                clean_mat.surface_render_method = "DITHERED"
        else:
            clean_mat.use_backface_culling = True
            if hasattr(clean_mat, "blend_method"):
                clean_mat.blend_method = "OPAQUE"

        processed_mats[canon] = clean_mat
        slot.material = clean_mat


def get_action_slot_for_armature(arm: bpy.types.Object) -> tuple[bpy.types.Action | None, Any]:
    if not arm.animation_data or not arm.animation_data.action:
        return None, None
    act = arm.animation_data.action
    slot = getattr(arm.animation_data, "action_slot", None)
    if slot is None and hasattr(act, "slots") and len(act.slots) > 0:
        slot = act.slots[0]
    return act, slot


def _collect_action_fcurves(act: bpy.types.Action, slot: Any) -> list[Any]:
    fcurves: list[Any] = []
    if hasattr(act, "layers") and act.layers:
        for layer in act.layers:
            for strip in layer.strips:
                if slot is not None:
                    cb = strip.channelbag(slot)
                    if cb:
                        fcurves.extend(cb.fcurves)
    elif hasattr(act, "fcurves"):
        fcurves.extend(act.fcurves)
    return fcurves


def stretch_action_duration(act: bpy.types.Action, slot: Any, target_sec: float) -> tuple[float, float, float]:
    """Scale action keyframe timestamps so clip plays smoothly at target_sec at 24 FPS on integer end frames."""
    f0, f1 = float(act.frame_range[0]), float(act.frame_range[1])
    src_span = max(1.0, f1 - f0)
    target_span = float(max(4, int(round(target_sec * FPS))))
    scale_x = target_span / src_span

    for fc in _collect_action_fcurves(act, slot):
        for kp in fc.keyframe_points:
            kp.co.x = (kp.co.x - f0) * scale_x
            kp.handle_left.x = (kp.handle_left.x - f0) * scale_x
            kp.handle_right.x = (kp.handle_right.x - f0) * scale_x
            kp.interpolation = "LINEAR"
        fc.update()
    return 0.0, target_span, max(1.0, float(round(scale_x)))


def close_looping_action(
    act: bpy.types.Action,
    slot: Any,
    act_name: str,
    f0: float,
    f1: float,
    step_frames: float,
) -> tuple[float, float]:
    """Ensure seamless 0-seam loop wrap and zero horizontal root drift on cyclic animations."""
    if act_name not in LOOPING_ACTIONS:
        return f0, f1

    fcurves = _collect_action_fcurves(act, slot)
    if not fcurves:
        return f0, f1

    f_close = float(int(round(f1 + max(1.0, step_frames))))

    # Zero out root object horizontal XY offset on rest (and subtle XY drift on cyclic locomotion)
    for fc in fcurves:
        if fc.data_path == "location" and fc.array_index in (0, 1):
            if act_name == "rest":
                for kp in fc.keyframe_points:
                    kp.co.y = 0.0
                    kp.handle_left.y = 0.0
                    kp.handle_right.y = 0.0
            elif len(fc.keyframe_points) >= 2:
                v0 = fc.keyframe_points[0].co.y
                v1 = fc.keyframe_points[-1].co.y
                drift = v1 - v0
                if abs(drift) > 1e-4:
                    span = max(1e-5, f1 - f0)
                    for kp in fc.keyframe_points:
                        t = (kp.co.x - f0) / span
                        kp.co.y -= drift * t

    # Group quaternion channels by data_path so closing keyframe aligns quaternion hemisphere sign
    quat_groups: dict[str, dict[int, Any]] = {}
    other_fcs: list[Any] = []
    for fc in fcurves:
        if fc.data_path.endswith("rotation_quaternion"):
            quat_groups.setdefault(fc.data_path, {})[fc.array_index] = fc
        else:
            other_fcs.append(fc)

    for fc in other_fcs:
        if len(fc.keyframe_points) < 2:
            continue
        v_start = float(fc.evaluate(f0))
        kp_new = fc.keyframe_points.insert(f_close, v_start, options={"FAST"})
        kp_new.interpolation = "LINEAR"
        fc.update()

    for _dp, comps in quat_groups.items():
        if len(comps) != 4:
            for fc in comps.values():
                if len(fc.keyframe_points) >= 2:
                    kp_new = fc.keyframe_points.insert(f_close, float(fc.evaluate(f0)), options={"FAST"})
                    kp_new.interpolation = "LINEAR"
                    fc.update()
            continue
        q_start = [float(comps[i].evaluate(f0)) for i in range(4)]
        q_prev = [float(comps[i].evaluate(f1)) for i in range(4)]
        dot = sum(q_start[i] * q_prev[i] for i in range(4))
        sign = -1.0 if dot < 0.0 else 1.0
        for i in range(4):
            fc = comps[i]
            if len(fc.keyframe_points) < 2:
                continue
            kp_new = fc.keyframe_points.insert(f_close, q_start[i] * sign, options={"FAST"})
            kp_new.interpolation = "LINEAR"
            fc.update()

    return f0, f_close


def measure_body_bbox_at_idle(
    unified_obj: bpy.types.Object,
    arm: bpy.types.Object,
    idle_action: bpy.types.Action,
    idle_slot: Any,
) -> tuple[Vector, Vector]:
    """Measure character standing bounds (excluding weapon material slots so sword never skews feet/height)."""
    arm.animation_data.action = idle_action
    if idle_slot is not None and hasattr(arm.animation_data, "action_slot"):
        arm.animation_data.action_slot = idle_slot
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()

    weapon_mat_indices = {
        idx
        for idx, sl in enumerate(unified_obj.material_slots)
        if sl.material and any(k in sl.material.name.lower() for k in ("wp", "weapon", "truong_kiem", "bamboo_hat"))
    }

    dg = bpy.context.evaluated_depsgraph_get()
    eo = unified_obj.evaluated_get(dg)
    me = eo.to_mesh()

    body_vert_indices: set[int] = set()
    for poly in me.polygons:
        if poly.material_index not in weapon_mat_indices:
            for vi in poly.vertices:
                body_vert_indices.add(vi)
    if not body_vert_indices:
        body_vert_indices = set(range(len(me.vertices)))

    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for vi in body_vert_indices:
        co = eo.matrix_world @ me.vertices[vi].co
        mins.x = min(mins.x, co.x)
        mins.y = min(mins.y, co.y)
        mins.z = min(mins.z, co.z)
        maxs.x = max(maxs.x, co.x)
        maxs.y = max(maxs.y, co.y)
        maxs.z = max(maxs.z, co.z)

    eo.to_mesh_clear()
    arm.animation_data.action = None
    return mins, maxs


def inspect_glb_binary(glb_path: Path) -> dict[str, Any]:
    """Read glTF 2.0 JSON chunk from a .glb file to verify animations, tris, images, and materials."""
    with glb_path.open("rb") as f:
        magic, _ver, total_len = struct.unpack("<4sII", f.read(12))
        if magic != b"glTF":
            raise ValueError(f"Invalid GLB magic in {glb_path}")
        chunk_len, _chunk_type = struct.unpack("<II", f.read(8))
        gltf = json.loads(f.read(chunk_len).decode("utf-8"))

    anim_info: dict[str, float] = {}
    for anim in gltf.get("animations", []):
        max_t = 0.0
        for sampler in anim.get("samplers", []):
            acc = gltf["accessors"][sampler["input"]]
            if "max" in acc and acc["max"]:
                max_t = max(max_t, float(acc["max"][0]))
        anim_info[anim.get("name", "")] = round(max_t, 3)

    tri_count = 0
    mesh_count = len(gltf.get("meshes", []))
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            if "indices" in prim:
                tri_count += int(gltf["accessors"][prim["indices"]]["count"]) // 3
            else:
                pos_idx = prim.get("attributes", {}).get("POSITION")
                if pos_idx is not None:
                    tri_count += int(gltf["accessors"][pos_idx]["count"]) // 3

    mat_modes = [(m.get("name"), m.get("alphaMode", "OPAQUE"), m.get("doubleSided", False)) for m in gltf.get("materials", [])]
    images = [(img.get("mimeType"), img.get("bufferView")) for img in gltf.get("images", [])]
    return {
        "bytes": total_len,
        "mb": round(total_len / (1024.0 * 1024.0), 3),
        "meshCount": mesh_count,
        "skinCount": len(gltf.get("skins", [])),
        "triCount": tri_count,
        "clips": anim_info,
        "materials": mat_modes,
        "imagesCount": len(images),
        "imageMimes": sorted({m[0] or "unknown" for m in images}),
    }


def verify_reimported_glb(glb_path: Path) -> dict[str, Any]:
    """Re-import exported GLB into a clean scene to check facing (-Y Blender = +Z glTF), ground, and height."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith("Icosphere")]
    # Activate idle clip if available
    idle_act = bpy.data.actions.get("idle")
    if arm and arm.animation_data and idle_act:
        arm.animation_data.action = idle_act
        if hasattr(idle_act, "slots") and len(idle_act.slots) > 0:
            arm.animation_data.action_slot = idle_act.slots[0]
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()

    dg = bpy.context.evaluated_depsgraph_get()
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for m in meshes:
        weapon_slots = {
            i
            for i, sl in enumerate(m.material_slots)
            if sl.material and any(k in sl.material.name.lower() for k in ("wp", "weapon", "truong_kiem"))
        }
        eo = m.evaluated_get(dg)
        me = eo.to_mesh()
        vset = {vi for p in me.polygons if p.material_index not in weapon_slots for vi in p.vertices}
        if not vset:
            vset = set(range(len(me.vertices)))
        for vi in vset:
            co = eo.matrix_world @ me.vertices[vi].co
            mins.x = min(mins.x, co.x)
            mins.y = min(mins.y, co.y)
            mins.z = min(mins.z, co.z)
            maxs.x = max(maxs.x, co.x)
            maxs.y = max(maxs.y, co.y)
            maxs.z = max(maxs.z, co.z)
        eo.to_mesh_clear()

    facing_ok = True
    toe_diff_y = 0.0
    if arm:
        pb = arm.pose.bones
        foot = next((b for b in pb if "l foot" in b.name.lower() or "foot_l" in b.name.lower()), None)
        toe = next((b for b in pb if "l toe" in b.name.lower() or "toe_l" in b.name.lower()), None)
        if foot and toe:
            fp = arm.matrix_world @ foot.head
            tp = arm.matrix_world @ toe.head
            toe_diff_y = tp.y - fp.y
            # In Blender Z-up, -Y corresponds to glTF +Z (front toward camera).
            facing_ok = toe_diff_y < 0.0

    radius_m = round(0.5 * max(0.4, 0.5 * ((maxs.x - mins.x) + (maxs.y - mins.y))), 3)
    return {
        "minZ": round(mins.z, 4),
        "maxZ": round(maxs.z, 4),
        "heightM": round(maxs.z - mins.z, 3),
        "radiusM": radius_m,
        "facingPlusZ": facing_ok,
        "blenderToeDiffY": round(toe_diff_y, 4),
    }


def pack_single_character(
    spec: dict[str, Any],
    pbr_index: dict[str, dict[str, Any]],
    extras_idx: dict[str, Any],
    tmp_dir: Path,
) -> dict[str, Any]:
    pack_id: str = spec["packId"]
    code: str = spec["code"]
    folder: str = spec["glbFolder"]
    out_glb = OUT_DIR / spec["file"]
    glb_dir = SPRITE_WORK_DIR / "glb" / folder
    stretch_map: dict[str, float] | None = spec["stretchDurations"]

    print(f"\n=== Packing {pack_id} ({code} from {folder}) ===")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS

    # 1. Import idle as base rig + mesh
    idle_path = glb_dir / f"{code}_idle.glb"
    if not idle_path.is_file():
        raise FileNotFoundError(f"Missing idle GLB: {idle_path}")
    bpy.ops.import_scene.gltf(filepath=str(idle_path))

    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if arm is None:
        raise RuntimeError(f"No Armature found in {idle_path}")

    # Attach external weapon (bc003 -> wp3001a, bb025 -> wp2013a) while socket hierarchy is intact
    if spec["attachWeapon"]:
        attach_extra_weapon_if_needed(code, spec["attachWeapon"], extras_idx)
    if spec.get("heroReskin"):
        apply_hero_reskin_geometry(arm, tmp_dir)

    # 2. Capture idle action & remove unwanted meshes
    idle_act, idle_slot = get_action_slot_for_armature(arm)
    if idle_act is None:
        raise RuntimeError(f"No idle action on {arm.name}")
    idle_act.name = "idle"
    idle_act.use_fake_user = True

    collected_actions: list[tuple[str, bpy.types.Action, Any, float, float]] = []
    if stretch_map and "idle" in stretch_map:
        f0, f1, step_f = stretch_action_duration(idle_act, idle_slot, stretch_map["idle"])
    else:
        f0, f1, step_f = float(idle_act.frame_range[0]), float(idle_act.frame_range[1]), 1.0
    f0, f1 = close_looping_action(idle_act, idle_slot, "idle", f0, f1, step_f)
    collected_actions.append(("idle", idle_act, idle_slot, f0, f1))

    # Drop junk meshes (Icosphere, _LOD, SKIP_, eyeshadow, hair_transparent, oralcavity/tongue/tooth)
    for o in list(bpy.data.objects):
        if o.type == "MESH" and should_drop_mesh(o):
            bpy.data.objects.remove(o, do_unlink=True)

    # Bake rigid weapon(s) to Bip001 R Hand so they become part of the 1 unified SkinnedMesh
    kept_meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    for m in kept_meshes:
        has_arm_mod = any(mod.type == "ARMATURE" for mod in m.modifiers)
        if is_weapon_object(m) and not has_arm_mod:
            bake_rigid_weapon_to_armature(m, arm)

    # Unparent all kept meshes cleanly (keeping world transform at REST) & remove unnecessary helper empties
    prev_pose = arm.data.pose_position
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()

    # Record base armature's world transform at rest, detach from any old root empty
    arm_world = arm.matrix_world.copy()
    arm.parent = None
    arm.matrix_world = arm_world

    for m in kept_meshes:
        mw = m.matrix_world.copy()
        m.parent = None
        m.matrix_world = mw
        # Make sure Armature modifier targets `arm`
        arm_mods = [mod for mod in m.modifiers if mod.type == "ARMATURE"]
        if not arm_mods:
            amod = m.modifiers.new(name="Armature", type="ARMATURE")
            amod.object = arm
        else:
            for am in arm_mods:
                am.object = arm

    # Delete all non-mesh, non-armature clutter empties (Magica colliders, sockets, old roots)
    for o in list(bpy.data.objects):
        if o != arm and o not in kept_meshes:
            bpy.data.objects.remove(o, do_unlink=True)

    # 3. Smart per-part decimation BEFORE joining
    raw_total = sum(count_tris(m.data) for m in kept_meshes)
    budgets = allocate_part_budgets(kept_meshes, int(spec["targetTris"]))
    for m in kept_meshes:
        before = count_tris(m.data)
        after = apply_decimate_to_budget(m, budgets[m], preserve_uv=True)
        print(f"  part {m.name:40s} [{classify_mesh_role(m):7s}]: {before:6d} -> {after:5d} (budget {budgets[m]})")

    # 4. Join all kept meshes into 1 unified SkinnedMesh
    bpy.ops.object.select_all(action="DESELECT")
    for m in kept_meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = kept_meshes[0]
    if len(kept_meshes) > 1:
        bpy.ops.object.join()
    unified = bpy.context.view_layer.objects.active
    unified.name = f"{pack_id}_mesh"
    unified.data.name = f"{pack_id}_geo"

    # Keep only 1 clean Armature modifier on unified mesh
    for mod in list(unified.modifiers):
        unified.modifiers.remove(mod)
    amod = unified.modifiers.new(name="Armature", type="ARMATURE")
    amod.object = arm
    amod.use_vertex_groups = True

    # Final safety decimation pass if joined tris still exceed maxTris
    joined_tris = count_tris(unified.data)
    if joined_tris > int(spec["maxTris"]):
        joined_tris = apply_decimate_to_budget(unified, int(spec["maxTris"]) - 120, preserve_uv=False)
    print(f"  unified mesh tris: {raw_total} -> {joined_tris} (limit {spec['maxTris']})")

    # Validate unified geometry cleanly before export
    unified.data.validate(verbose=False)

    # Limit vertex bone weights to 4 per vertex and normalize (WebGL / Three.js SkinnedMesh best practice)
    bpy.ops.object.select_all(action="DESELECT")
    unified.select_set(True)
    bpy.context.view_layer.objects.active = unified
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)

    # Restore pose mode
    arm.data.pose_position = prev_pose
    bpy.context.view_layer.update()

    # 5. Optimize materials & resize textures to <= 512x512 (plus za001 wood remap / hero reskin)
    optimize_materials_and_textures(unified, code, pbr_index, bool(spec["woodRemap"]), bool(spec.get("heroReskin")), tmp_dir)

    # 6. Import the remaining 6 actions onto the same Armature
    for act_name in ACTIONS[1:]:
        act_path = glb_dir / f"{code}_{act_name}.glb"
        if not act_path.is_file():
            raise FileNotFoundError(f"Missing action GLB: {act_path}")
        before_objs = set(bpy.data.objects)
        before_acts = set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=str(act_path))
        new_objs = [o for o in bpy.data.objects if o not in before_objs]
        new_arm = next((o for o in new_objs if o.type == "ARMATURE"), None)
        if new_arm is None:
            raise RuntimeError(f"No Armature in {act_path}")

        new_act, new_slot = get_action_slot_for_armature(new_arm)
        if new_act is None:
            # Fallback to any newly added action
            added_acts = [a for a in bpy.data.actions if a not in before_acts]
            new_act = added_acts[0] if added_acts else None
            new_slot = new_act.slots[0] if (new_act and hasattr(new_act, "slots") and len(new_act.slots) > 0) else None
        if new_act is None:
            raise RuntimeError(f"No action found in {act_path}")

        new_act.name = act_name
        new_act.use_fake_user = True
        if stretch_map and act_name in stretch_map:
            af0, af1, astep = stretch_action_duration(new_act, new_slot, stretch_map[act_name])
        else:
            af0, af1, astep = float(new_act.frame_range[0]), float(new_act.frame_range[1]), 1.0
        af0, af1 = close_looping_action(new_act, new_slot, act_name, af0, af1, astep)
        collected_actions.append((act_name, new_act, new_slot, af0, af1))

        # Remove all temporary objects from this action import
        for o in new_objs:
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)

    # 7. Measure body bounds at idle frame 0 and wrap under normalized ActorRoot
    if not arm.animation_data:
        arm.animation_data_create()
    mins, maxs = measure_body_bbox_at_idle(unified, arm, idle_act, idle_slot)
    raw_height = max(0.1, maxs.z - mins.z)
    scale_f = float(spec["targetHeightM"]) / raw_height
    offset_z = -mins.z * scale_f
    print(f"  raw bbox Z=[{mins.z:.4f}, {maxs.z:.4f}] H={raw_height:.4f} -> scale={scale_f:.4f}, offsetZ={offset_z:.4f}")

    # Create clean normalized ActorRoot (faces -Y in Blender = +Z in glTF/Three.js, feet at Y=0.0)
    actor_root = bpy.data.objects.new("ActorRoot", None)
    bpy.context.scene.collection.objects.link(actor_root)
    actor_root.rotation_mode = "XYZ"
    actor_root.rotation_euler = Euler((0.0, 0.0, math.pi), "XYZ")
    actor_root.scale = (scale_f, scale_f, scale_f)
    actor_root.location = (0.0, 0.0, offset_z)

    # Parent unified mesh to Armature (glTF best practice) preserving rest-pose world alignment
    prev_pose_p = arm.data.pose_position
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    u_world = unified.matrix_world.copy()
    arm_inv = arm.matrix_world.inverted()
    unified.parent = arm
    unified.matrix_parent_inverse = arm_inv
    unified.matrix_world = u_world
    arm.parent = actor_root
    arm.data.pose_position = prev_pose_p
    bpy.context.view_layer.update()

    # 8. Bind all 7 collected actions as clean named NLA tracks on the single Armature
    for trk in list(arm.animation_data.nla_tracks):
        arm.animation_data.nla_tracks.remove(trk)
    arm.animation_data.action = None

    for act_name, act_obj, act_slot, af0, af1 in collected_actions:
        trk = arm.animation_data.nla_tracks.new()
        trk.name = act_name
        strip = trk.strips.new(act_name, int(round(af0)), act_obj)
        if act_slot is not None and hasattr(strip, "action_slot"):
            strip.action_slot = act_slot
        strip.action_frame_start = af0
        strip.action_frame_end = max(af0 + 1.0, af1)
        strip.frame_start = af0
        strip.frame_end = max(af0 + 1.0, af1)
        trk.mute = False

    # Purge any unused orphan datablocks before export
    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)

    # 9. Export compact GLB
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb),
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=82,
        export_skins=True,
        export_all_influences=False,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_merge_animation="NLA_TRACK",
        export_anim_single_armature=True,
        export_optimize_animation_size=True,
        export_reset_pose_bones=True,
        export_bake_animation=False,
    )

    # 10. Validate exported GLB binary + re-import geometry/facing check
    info = inspect_glb_binary(out_glb)
    reimp = verify_reimported_glb(out_glb)
    print(
        f"  [OK] {spec['file']}: {info['mb']} MB | tris={info['triCount']} | meshes={info['meshCount']} "
        f"| skins={info['skinCount']} | imgs={info['imagesCount']}({','.join(info['imageMimes'])}) "
        f"| H={reimp['heightM']}m minZ={reimp['minZ']}m facing+Z={reimp['facingPlusZ']}"
    )
    print(f"  clips: {info['clips']}")
    print(f"  mats : {info['materials']}")

    # Strict contract assertions
    missing_clips = [a for a in ACTIONS if a not in info["clips"]]
    if missing_clips:
        raise RuntimeError(f"{pack_id}: missing clips {missing_clips} (got {list(info['clips'].keys())})")
    if "meditate" in info["clips"]:
        raise RuntimeError(f"{pack_id}: forbidden clip 'meditate' present!")
    if info["triCount"] > int(spec["maxTris"]):
        raise RuntimeError(f"{pack_id}: triCount {info['triCount']} exceeds max {spec['maxTris']}")
    if info["mb"] > 3.0:
        raise RuntimeError(f"{pack_id}: file size {info['mb']} MB exceeds 3.0 MB limit")
    if not reimp["facingPlusZ"]:
        raise RuntimeError(f"{pack_id}: character does not face +Z in glTF (toeDiffY={reimp['blenderToeDiffY']})")

    return {
        "packId": pack_id,
        "file": spec["file"],
        "heightM": reimp["heightM"],
        "radiusM": reimp["radiusM"],
        "triCount": info["triCount"],
        "clips": list(ACTIONS),
        "outlineThickness": spec["outlineThickness"],
        "sizeBytes": info["bytes"],
        "sizeMb": info["mb"],
        "clipDurationsSec": info["clips"],
    }


def _render_proof_row(
    packed_entries: list[dict[str, Any]],
    row_out: Path,
    yaw_deg: float,
    clip_prefix: str,
    frame_idx: int,
) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 16
    scene.eevee.use_shadows = True
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 480
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"

    for vt in ("AgX", "Standard"):
        try:
            scene.view_settings.view_transform = vt
            break
        except Exception:
            pass
    scene.view_settings.exposure = 0.15

    world = bpy.data.worlds.new("ProofWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.68, 0.73, 0.78, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    # Studio ground plane at exact Z=0.0 so grounded feet are directly verifiable
    bpy.ops.mesh.primitive_plane_add(size=32.0, location=(0.0, 0.0, 0.0))
    ground = bpy.context.active_object
    gmat = bpy.data.materials.new("GroundPlane")
    gbsdf = next(n for n in gmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    gbsdf.inputs["Base Color"].default_value = (0.52, 0.56, 0.58, 1.0)
    gbsdf.inputs["Roughness"].default_value = 0.92
    ground.data.materials.append(gmat)

    sun_d = bpy.data.lights.new("KeySun", type="SUN")
    sun_d.energy = 3.4
    sun_d.color = (1.0, 0.97, 0.91)
    sun = bpy.data.objects.new("KeySun", sun_d)
    sun.rotation_euler = Euler((math.radians(46), math.radians(8), math.radians(-28)), "XYZ")
    scene.collection.objects.link(sun)

    fill_d = bpy.data.lights.new("FillArea", type="AREA")
    fill_d.energy = 260.0
    fill_d.size = 10.0
    fill_d.color = (0.85, 0.92, 1.0)
    fill = bpy.data.objects.new("FillArea", fill_d)
    fill.location = Vector((4.5, -8.5, 4.2))
    fill.rotation_euler = (Vector((0, 0, 1)) - fill.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(fill)

    spacing = 2.05
    start_x = -spacing * (len(packed_entries) - 1) * 0.5
    for idx, entry in enumerate(packed_entries):
        glb_path = OUT_DIR / entry["file"]
        x_pos = start_x + idx * spacing
        before = set(bpy.data.objects)
        before_acts = set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=str(glb_path))
        added = [o for o in bpy.data.objects if o not in before]
        added_acts = [a for a in bpy.data.actions if a not in before_acts]
        # Remove bone-shape helper Icosphere from viewport render
        for o in list(added):
            if o.type == "MESH" and o.name.startswith("Icosphere"):
                bpy.data.objects.remove(o, do_unlink=True)
                added.remove(o)
        roots = [o for o in added if o.parent is None]
        for r in roots:
            r.location.x += x_pos
            if yaw_deg != 0.0:
                r.rotation_mode = "XYZ"
                r.rotation_euler.z += math.radians(yaw_deg)
        arm = next((o for o in added if o.type == "ARMATURE"), None)
        if arm and arm.animation_data:
            chosen = next((a for a in added_acts if a.name.startswith(clip_prefix)), None)
            if chosen:
                arm.animation_data.action = chosen
                if hasattr(chosen, "slots") and len(chosen.slots) > 0:
                    arm.animation_data.action_slot = chosen.slots[0]

    scene.frame_set(frame_idx)
    bpy.context.view_layer.update()

    cam_d = bpy.data.cameras.new("ProofCam")
    cam_d.type = "ORTHO"
    cam_d.ortho_scale = 11.2
    cam = bpy.data.objects.new("ProofCam", cam_d)
    cam.location = Vector((0.0, -14.0, 2.55))
    cam.rotation_euler = (Vector((0.0, 0.0, 1.08)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam)
    scene.camera = cam

    scene.render.filepath = str(row_out)
    bpy.ops.render.render(write_still=True)


def render_proof_sheet(packed_entries: list[dict[str, Any]], proof_path: Path) -> None:
    """Render clean 2-row studio proof sheet: Top = Front Idle (+Z), Bottom = 3/4 Side Pose."""
    print(f"\n=== Rendering 5-character proof sheet -> {proof_path} ===")
    proof_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="ws3d_proof_") as tmp:
        tmp_p = Path(tmp)
        row_front = tmp_p / "front.png"
        row_side = tmp_p / "side.png"
        _render_proof_row(packed_entries, row_front, yaw_deg=0.0, clip_prefix="idle", frame_idx=0)
        _render_proof_row(packed_entries, row_side, yaw_deg=68.0, clip_prefix="idle", frame_idx=10)

        im_f = bpy.data.images.load(str(row_front), check_existing=False)
        im_s = bpy.data.images.load(str(row_side), check_existing=False)
        w, h = im_f.size[0], im_f.size[1]
        arr_f = np.empty(w * h * 4, dtype=np.float32)
        arr_s = np.empty(w * h * 4, dtype=np.float32)
        im_f.pixels.foreach_get(arr_f)
        im_s.pixels.foreach_get(arr_s)
        # Blender pixel origin is bottom-left: stack side row on bottom, front row on top
        divider = np.full((6, w, 4), [0.15, 0.17, 0.20, 1.0], dtype=np.float32)
        stacked = np.concatenate([arr_s.reshape((h, w, 4)), divider, arr_f.reshape((h, w, 4))], axis=0)
        total_h = stacked.shape[0]
        out_im = bpy.data.images.new("ProofSheet", width=w, height=total_h, alpha=True)
        out_im.pixels.foreach_set(stacked.reshape(-1))
        out_im.update()
        out_im.filepath_raw = str(proof_path)
        out_im.file_format = "PNG"
        out_im.save()
    print(f"  [OK] Proof sheet saved: {proof_path} ({proof_path.stat().st_size} bytes)")


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Pack 5 Co Long skeletal GLB rigs for WS3D cel-anime renderer.")
    parser.add_argument("--only", default=None, help="Optional comma-separated packId or code filter")
    parser.add_argument("--proof-out", type=Path, default=None, help="Optional proof sheet PNG output path")
    parser.add_argument("--skip-proof", action="store_true")
    args = parser.parse_args(argv)

    pbr_index = load_merged_pbr_index()
    extras_idx = load_merged_extras_index()

    filter_set = {s.strip().lower() for s in args.only.split(",") if s.strip()} if args.only else None
    specs = [
        s for s in PACK_SPECS if not filter_set or s["packId"].lower() in filter_set or s["code"].lower() in filter_set
    ]

    packed: list[dict[str, Any]] = []
    with tempfile.TemporaryDirectory(prefix="ws3d_rig_pack_") as tmp:
        tmp_dir = Path(tmp)
        for spec in specs:
            packed.append(pack_single_character(spec, pbr_index, extras_idx, tmp_dir))

    # Emit manifest.json when all 5 packs are built (or merge into existing manifest)
    manifest_path = OUT_DIR / "manifest.json"
    packs_map: dict[str, Any] = {}
    if manifest_path.is_file() and filter_set:
        existing = json.loads(manifest_path.read_text(encoding="utf-8"))
        if isinstance(existing.get("packs"), dict):
            packs_map.update(existing["packs"])

    for entry in packed:
        packs_map[entry["packId"]] = {
            "file": entry["file"],
            "heightM": entry["heightM"],
            "radiusM": entry["radiusM"],
            "triCount": entry["triCount"],
            "clips": entry["clips"],
            "outlineThickness": entry["outlineThickness"],
        }

    manifest = {
        "schemaVersion": "1.0.0-ws3d-actors",
        "packs": packs_map,
    }
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"\n=== Wrote manifest: {manifest_path} ({len(packs_map)} packs) ===")

    if not args.skip_proof and args.proof_out is not None and len(packed) > 0:
        render_proof_sheet(packed, args.proof_out)


if __name__ == "__main__":
    main()
