#!/usr/bin/env python3
"""Blender headless batch FBX/GLB exporter (Unity-ready) and Cycles OptiX texture/lightmap baker.

Invoked inside Blender:
  blender -b asset.blend -P bpy_batch_export_and_bake.py -- \
    --mode fbx --out-dir /content/work/output
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import bpy


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Batch export Unity FBX/GLB or bake textures in headless Blender.")
    parser.add_argument("--mode", choices=["fbx", "glb", "bake_combined", "bake_ao_normal"], required=True)
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--bake-size", type=int, default=2048)
    parser.add_argument("--samples", type=int, default=64)
    parser.add_argument("--per-collection", action="store_true", help="Export each top-level collection separately.")
    return parser.parse_args(argv)


def enable_optix_for_bake() -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for backend in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = backend
            prefs.get_devices()
            gpus = [d for d in prefs.devices if d.type == backend]
            if gpus:
                for d in prefs.devices:
                    d.use = d.type == backend
                scene.cycles.device = "GPU"
                print(f"[Bake] Using {backend} GPU.")
                return
        except Exception:  # noqa: BLE001
            continue
    scene.cycles.device = "CPU"
    print("[Bake] Fallback to CPU.")


def export_unity_fbx(filepath: Path, use_selection: bool) -> None:
    bpy.ops.export_scene.fbx(
        filepath=str(filepath),
        use_selection=use_selection,
        apply_unit_scale=True,
        apply_scale_options="FBX_SCALE_ALL",
        axis_forward="-Z",
        axis_up="Y",
        bake_space_transform=True,
        use_mesh_modifiers=True,
        add_leaf_bones=False,
        path_mode="COPY",
        embed_textures=True,
    )
    print(f"[FBX] Exported {filepath}")


def export_glb(filepath: Path, use_selection: bool) -> None:
    bpy.ops.export_scene.gltf(
        filepath=str(filepath),
        export_format="GLB",
        use_selection=use_selection,
        export_apply=True,
        export_yup=True,
    )
    print(f"[GLB] Exported {filepath}")


def run_exports(mode: str, out_dir: Path, per_collection: bool) -> None:
    stem = Path(bpy.data.filepath).stem or "scene"
    ext = "fbx" if mode == "fbx" else "glb"

    if not per_collection:
        target = out_dir / f"{stem}.{ext}"
        if mode == "fbx":
            export_unity_fbx(target, use_selection=False)
        else:
            export_glb(target, use_selection=False)
        return

    for coll in bpy.context.scene.collection.children:
        bpy.ops.object.select_all(action="DESELECT")
        has_mesh = False
        for obj in coll.all_objects:
            if obj.type in {"MESH", "ARMATURE"}:
                obj.select_set(True)
                has_mesh = True
        if not has_mesh:
            continue
        safe_name = "".join(c if c.isalnum() or c in ("_", "-") else "_" for c in coll.name)
        target = out_dir / f"{safe_name}.{ext}"
        if mode == "fbx":
            export_unity_fbx(target, use_selection=True)
        else:
            export_glb(target, use_selection=True)


def bake_pass(obj: bpy.types.Object, pass_type: str, size: int, out_dir: Path) -> None:
    img_name = f"{obj.name}_{pass_type.lower()}"
    image = bpy.data.images.new(img_name, width=size, height=size, alpha=False)

    created_nodes: list[tuple[bpy.types.NodeTree, bpy.types.Node]] = []
    for slot in obj.material_slots:
        mat = slot.material
        if not mat or not mat.use_nodes:
            continue
        tree = mat.node_tree
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        tree.nodes.active = node
        created_nodes.append((tree, node))

    if not created_nodes:
        print(f"[Bake] Skipping {obj.name}: no node-based materials.")
        bpy.data.images.remove(image)
        return

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.bake(type=pass_type, margin=8)

    out_file = out_dir / f"{img_name}.png"
    image.filepath_raw = str(out_file)
    image.file_format = "PNG"
    image.save()
    print(f"[Bake] Saved {out_file}")

    for tree, node in created_nodes:
        tree.nodes.remove(node)
    bpy.data.images.remove(image)


def run_bakes(mode: str, out_dir: Path, size: int, samples: int) -> None:
    enable_optix_for_bake()
    bpy.context.scene.cycles.samples = samples
    passes = ["COMBINED"] if mode == "bake_combined" else ["AO", "NORMAL"]

    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and not o.hide_render]
    for obj in meshes:
        if not obj.data.uv_layers:
            print(f"[Bake] Skipping {obj.name}: no UV map found.")
            continue
        for p in passes:
            bake_pass(obj, p, size, out_dir)


def main() -> None:
    args = parse_args()
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    if args.mode in ("fbx", "glb"):
        run_exports(args.mode, out_dir, args.per_collection)
    else:
        run_bakes(args.mode, out_dir, args.bake_size, args.samples)


if __name__ == "__main__":
    main()
