"""
Blender 5.2 + Pillow pipeline for `public/assets/ws3d/kits/ws_modular/` (17 GLBs).

Usage:
  1. Export 17 GLBs + kit_manifest.json + raw EEVEE proof tiles (Blender 5.2):
     blender -b --factory-startup --python-exit-code 1 \
       -P tools/ws3d-pipeline/build_ws_modular_kit.py -- \
       --proof-dir <abs_proof_dir>
  2. Verify GLB binaries + assemble `ws_modular_17_proof.png` (system Python + Pillow):
     python tools/ws3d-pipeline/build_ws_modular_kit.py \
       --compose-proofs --proof-dir <abs_proof_dir>
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import struct
import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
KIT_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "kits" / "ws_modular"
SKIN_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "skins" / "jiangnan_starter"
CANONICAL_MAT_NAME = "ws3d_arch_trim"

if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))


def parse_args(argv: List[str]) -> argparse.Namespace:
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    parser = argparse.ArgumentParser(description="Build 17 modular WS3D GLB assets and proof sheets.")
    parser.add_argument("--proof-dir", type=str, default=str(REPO_ROOT / "tmp_proofs"))
    parser.add_argument("--compose-proofs", action="store_true")
    parser.add_argument("--skip-renders", action="store_true")
    return parser.parse_args(argv)


def inspect_glb_json(glb_path: Path) -> Dict[str, Any]:
    raw = glb_path.read_bytes()
    if len(raw) < 20 or raw[:4] != b"glTF":
        raise RuntimeError(f"Invalid GLB magic header: {glb_path}")
    version, total_len = struct.unpack_from("<II", raw, 4)
    if version != 2 or total_len != len(raw):
        raise RuntimeError(f"Corrupt GLB header version={version} len={total_len}/{len(raw)}: {glb_path}")
    chunk_len, chunk_type = struct.unpack_from("<II", raw, 12)
    if chunk_type != 0x4E4F534A:
        raise RuntimeError(f"Missing JSON chunk in GLB: {glb_path}")
    return json.loads(raw[20 : 20 + chunk_len].decode("utf-8"))


def run_blender_build(proof_dir: Path, skip_renders: bool) -> None:
    import bpy
    from mathutils import Vector
    from ws_modular_meshes import WS_MODULAR_BUILDERS

    KIT_DIR.mkdir(parents=True, exist_ok=True)
    tmp_dir = proof_dir / "_tmp_ws_modular"
    if not skip_renders:
        tmp_dir.mkdir(parents=True, exist_ok=True)

    albedo_path = SKIN_DIR / "arch_albedo.png"
    normal_path = SKIN_DIR / "arch_normal.png"
    emissive_path = SKIN_DIR / "arch_emissive.png"
    for req in (albedo_path, normal_path, emissive_path):
        if not req.exists():
            raise FileNotFoundError(f"Missing skin texture required for kit build: {req}")

    def clear_scene() -> None:
        bpy.ops.wm.read_factory_settings(use_empty=True)

    def build_arch_trim_material(emissive_strength: float = 0.0) -> bpy.types.Material:
        mat = bpy.data.materials.new(name=CANONICAL_MAT_NAME)
        mat.use_nodes = True
        nodes = mat.node_tree.nodes
        links = mat.node_tree.links
        nodes.clear()

        out_node = nodes.new("ShaderNodeOutputMaterial")
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Roughness"].default_value = 0.88
        bsdf.inputs["Metallic"].default_value = 0.02
        bsdf.inputs["Emission Strength"].default_value = emissive_strength

        tex_alb = nodes.new("ShaderNodeTexImage")
        tex_alb.image = bpy.data.images.load(str(albedo_path), check_existing=True)
        tex_alb.interpolation = "Closest"
        links.new(tex_alb.outputs["Color"], bsdf.inputs["Base Color"])

        tex_nrm = nodes.new("ShaderNodeTexImage")
        tex_nrm.image = bpy.data.images.load(str(normal_path), check_existing=True)
        tex_nrm.image.colorspace_settings.name = "Non-Color"
        tex_nrm.interpolation = "Closest"
        nrm_map = nodes.new("ShaderNodeNormalMap")
        nrm_map.inputs["Strength"].default_value = 0.42
        links.new(tex_nrm.outputs["Color"], nrm_map.inputs["Color"])
        links.new(nrm_map.outputs["Normal"], bsdf.inputs["Normal"])

        tex_emi = nodes.new("ShaderNodeTexImage")
        tex_emi.image = bpy.data.images.load(str(emissive_path), check_existing=True)
        tex_emi.interpolation = "Closest"
        links.new(tex_emi.outputs["Color"], bsdf.inputs["Emission Color"])

        links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])
        return mat

    def setup_studio(night: bool = False) -> Tuple[bpy.types.Object, bpy.types.Object]:
        scene = bpy.context.scene
        scene.render.engine = "BLENDER_EEVEE"
        scene.render.resolution_x = 360
        scene.render.resolution_y = 270
        scene.render.resolution_percentage = 100
        scene.render.image_settings.file_format = "PNG"
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.look = "None"
        scene.view_settings.exposure = -0.35 if night else 0.0

        world = bpy.data.worlds.new("StudioWorld")
        scene.world = world
        world.use_nodes = True
        bg = world.node_tree.nodes.get("Background")
        if bg is not None:
            if night:
                bg.inputs[0].default_value = (0.04, 0.06, 0.11, 1.0)
                bg.inputs[1].default_value = 0.45
            else:
                bg.inputs[0].default_value = (0.48, 0.56, 0.62, 1.0)
                bg.inputs[1].default_value = 0.72

        sun_data = bpy.data.lights.new("KeySun", type="SUN")
        sun_data.energy = 0.35 if night else 2.85
        sun_data.color = (0.55, 0.66, 0.92) if night else (1.0, 0.93, 0.80)
        sun_obj = bpy.data.objects.new("KeySun", sun_data)
        sun_obj.rotation_euler = (math.radians(52), math.radians(14), math.radians(-38))
        scene.collection.objects.link(sun_obj)

        fill_data = bpy.data.lights.new("FillSun", type="SUN")
        fill_data.energy = 0.16 if night else 0.72
        fill_data.color = (0.35, 0.45, 0.70) if night else (0.76, 0.85, 0.96)
        fill_obj = bpy.data.objects.new("FillSun", fill_data)
        fill_obj.rotation_euler = (math.radians(65), 0.0, math.radians(145))
        scene.collection.objects.link(fill_obj)

        cam_data = bpy.data.cameras.new("ProofCam")
        cam_data.lens = 42.0
        cam_obj = bpy.data.objects.new("ProofCam", cam_data)
        scene.collection.objects.link(cam_obj)
        scene.camera = cam_obj
        return cam_obj, sun_obj

    def point_camera_at(cam_obj: bpy.types.Object, eye: Vector, target: Vector) -> None:
        cam_obj.location = eye
        direction = (target - eye).normalized()
        cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    def measure_obj(obj: bpy.types.Object) -> Dict[str, Any]:
        mesh = obj.data
        verts = [obj.matrix_world @ v.co for v in mesh.vertices]
        xs = [v.x for v in verts]
        ys = [v.y for v in verts]
        zs = [v.z for v in verts]
        min_x, max_x = min(xs), max(xs)
        min_y, max_y = min(ys), max(ys)
        min_z, max_z = min(zs), max(zs)
        tri_count = sum(max(1, len(p.vertices) - 2) for p in mesh.polygons)
        return {
            "widthM": round(max_x - min_x, 3),
            "depthM": round(max_y - min_y, 3),
            "heightM": round(max_z - min_z, 3),
            "minY": round(min_z, 3),
            "maxY": round(max_z, 3),
            "triCount": int(tri_count),
            "centerBl": [0.5 * (min_x + max_x), 0.5 * (min_y + max_y), 0.5 * (min_z + max_z)],
            "radiusBl": max(0.6, 0.5 * math.sqrt((max_x - min_x) ** 2 + (max_y - min_y) ** 2 + (max_z - min_z) ** 2)),
        }

    def add_ground_plinth(radius: float, z_level: float = -0.02) -> bpy.types.Object:
        bpy.ops.mesh.primitive_plane_add(size=max(8.0, radius * 4.5), location=(0.0, 0.0, z_level))
        plane = bpy.context.active_object
        gmat = bpy.data.materials.new("GroundStageMat")
        gmat.use_nodes = True
        bsdf = gmat.node_tree.nodes.get("Principled BSDF")
        if bsdf is not None:
            bsdf.inputs["Base Color"].default_value = (0.28, 0.30, 0.21, 1.0)
            bsdf.inputs["Roughness"].default_value = 0.96
        plane.data.materials.append(gmat)
        return plane

    manifest_models: Dict[str, Any] = {}
    hero_multiangle = {"hall_martial_2f", "house_cottage_1f", "shop_pavilion", "village_gate_arch", "bridge_stone_arch"}
    night_emissive_models = {"hall_martial_2f", "campfire_stone"}

    for name, (category, builder_fn) in WS_MODULAR_BUILDERS.items():
        clear_scene()
        mat_trim = build_arch_trim_material(emissive_strength=0.45)
        builder = builder_fn()
        obj = builder.build_object(mat_trim)
        bpy.context.view_layer.update()

        bounds = measure_obj(obj)
        glb_file = f"{name}.glb"
        glb_path = KIT_DIR / glb_file

        # Verify grounding pivot invariant (non-bridges sit cleanly at y=0)
        if category != "bridge":
            if bounds["minY"] < -0.03 or bounds["minY"] > 0.06:
                raise RuntimeError(f"Model {name} has invalid minY={bounds['minY']} (expected ~0.0)")

        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.export_scene.gltf(
            filepath=str(glb_path),
            export_format="GLB",
            export_yup=True,
            export_materials="EXPORT",
            export_image_format="NONE",
            export_tangents=True,
            use_selection=True,
        )

        size_bytes = glb_path.stat().st_size
        manifest_models[name] = {
            "file": glb_file,
            "category": category,
            "widthM": bounds["widthM"],
            "depthM": bounds["depthM"],
            "heightM": bounds["heightM"],
            "minY": bounds["minY"],
            "maxY": bounds["maxY"],
            "triCount": bounds["triCount"],
            "bytes": size_bytes,
            "materialSlot": CANONICAL_MAT_NAME,
            "hasEmissive": bool(builder.has_emissive),
        }
        print(
            f"[GLB] {glb_file:24s} cat={category:8s} "
            f"{bounds['widthM']:5.2f}x{bounds['depthM']:5.2f}x{bounds['heightM']:5.2f}m "
            f"minY={bounds['minY']:+.2f} tris={bounds['triCount']:4d} bytes={size_bytes}"
        )

        if not skip_renders:
            cx, cy, cz = bounds["centerBl"]
            rad = bounds["radiusBl"]
            target = Vector((cx, cy, max(cz, bounds["maxY"] * 0.44)))
            cam_obj, _ = setup_studio(night=False)
            add_ground_plinth(rad, z_level=-0.02 if category != "bridge" else -1.62)

            # Standard 3/4 isometric proof render (front is -Y in Blender)
            dist = rad * 2.45 + 1.2
            eye_34 = target + Vector((dist * 0.56, -dist * 0.74, dist * 0.42))
            point_camera_at(cam_obj, eye_34, target)
            bpy.context.scene.render.filepath = str(tmp_dir / f"{name}_34.png")
            bpy.ops.render.render(write_still=True)

            if name in hero_multiangle:
                # Rear back-wall proof (+Y looking back toward -Y) to verify 4 solid walls!
                eye_back = target + Vector((-dist * 0.48, dist * 0.80, dist * 0.38))
                point_camera_at(cam_obj, eye_back, target)
                bpy.context.scene.render.filepath = str(tmp_dir / f"{name}_back.png")
                bpy.ops.render.render(write_still=True)

            if name in night_emissive_models:
                # Night emissive glow check
                clear_scene()
                mat_night = build_arch_trim_material(emissive_strength=2.8)
                obj_n = builder_fn().build_object(mat_night)
                bpy.context.view_layer.update()
                cam_n, _ = setup_studio(night=True)
                add_ground_plinth(rad, z_level=-0.02)
                point_camera_at(cam_n, eye_34, target)
                bpy.context.scene.render.filepath = str(tmp_dir / f"{name}_night.png")
                bpy.ops.render.render(write_still=True)

    manifest = {
        "schemaVersion": "2.0.0-ws3d-kit",
        "kitId": "ws_modular",
        "defaultSkinTheme": "jiangnan_starter",
        "materialSlot": CANONICAL_MAT_NAME,
        "texelDensityPxPerM": 32,
        "modelCount": len(manifest_models),
        "models": manifest_models,
    }
    manifest_path = KIT_DIR / "kit_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"[OK] Wrote {manifest_path} with {len(manifest_models)} modular GLBs.")


def compose_proofs_and_validate(proof_dir: Path) -> None:
    from PIL import Image, ImageDraw

    manifest_path = KIT_DIR / "kit_manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    models: Dict[str, Any] = manifest["models"]
    if len(models) != 17:
        raise RuntimeError(f"Expected 17 models in kit_manifest.json, got {len(models)}")

    for name, info in models.items():
        glb_path = KIT_DIR / info["file"]
        if not glb_path.exists():
            raise FileNotFoundError(f"Missing GLB: {glb_path}")
        gltf = inspect_glb_json(glb_path)
        mat_names = [m.get("name") for m in gltf.get("materials", [])]
        if CANONICAL_MAT_NAME not in mat_names:
            raise RuntimeError(f"GLB {name} missing canonical material slot '{CANONICAL_MAT_NAME}': {mat_names}")
        if gltf.get("images"):
            raise RuntimeError(f"GLB {name} unexpectedly embeds images ({len(gltf['images'])}); must use export_image_format='NONE'")
        if not gltf.get("meshes"):
            raise RuntimeError(f"GLB {name} has zero meshes")

    print(f"[OK] Validated all 17 GLB binaries (canonical '{CANONICAL_MAT_NAME}' slot, 0 embedded PNG bloat).")

    tmp_dir = proof_dir / "_tmp_ws_modular"
    if not tmp_dir.exists():
        print("[WARN] No raw render dir found; skipping contact sheet composition.")
        return

    tiles: List[Tuple[str, Path]] = []
    for name, info in models.items():
        p = tmp_dir / f"{name}_34.png"
        if p.exists():
            label = f"{name} ({info['widthM']:.1f}x{info['depthM']:.1f}x{info['heightM']:.1f}m | {info['triCount']}t)"
            tiles.append((label, p))
    for hero in ("hall_martial_2f", "house_cottage_1f", "shop_pavilion", "village_gate_arch", "bridge_stone_arch"):
        p = tmp_dir / f"{hero}_back.png"
        if p.exists():
            tiles.append((f"BACK: {hero} (4-wall solid check)", p))
    for night_m in ("hall_martial_2f", "campfire_stone"):
        p = tmp_dir / f"{night_m}_night.png"
        if p.exists():
            tiles.append((f"NIGHT EMISSIVE: {night_m}", p))

    cols = 4
    rows = math.ceil(len(tiles) / cols)
    tw, th = 360, 270
    pad, hdr, lbl_h = 10, 44, 22
    sheet_w = cols * (tw + pad) + pad
    sheet_h = hdr + rows * (th + lbl_h + pad) + pad
    sheet = Image.new("RGB", (sheet_w, sheet_h), (24, 27, 23))
    draw = ImageDraw.Draw(sheet)
    draw.text(
        (14, 14),
        "ws_modular (17 Original 3D GLBs | Single Material Slot: ws3d_arch_trim | 3/4 + Back-Wall + Night Emissive Proofs)",
        fill=(242, 235, 210),
    )

    for idx, (label, path) in enumerate(tiles):
        r, c = divmod(idx, cols)
        x = pad + c * (tw + pad)
        y = hdr + r * (th + lbl_h + pad)
        img = Image.open(path).convert("RGB").resize((tw, th), Image.Resampling.NEAREST)
        sheet.paste(img, (x, y))
        draw.rectangle([x, y + th, x + tw - 1, y + th + lbl_h - 1], fill=(35, 39, 34))
        draw.text((x + 6, y + th + 5), label[:52], fill=(232, 224, 200))

    proof_dir.mkdir(parents=True, exist_ok=True)
    out_path = proof_dir / "ws_modular_17_proof.png"
    sheet.save(out_path)
    shutil.rmtree(tmp_dir, ignore_errors=True)
    print(f"[OK] Saved 17-GLB proof plate: {out_path} ({sheet.size[0]}x{sheet.size[1]})")


def main() -> None:
    args = parse_args(sys.argv[1:])
    proof_dir = Path(args.proof_dir)
    if args.compose_proofs:
        compose_proofs_and_validate(proof_dir)
    else:
        run_blender_build(proof_dir, skip_renders=args.skip_renders)


if __name__ == "__main__":
    main()
