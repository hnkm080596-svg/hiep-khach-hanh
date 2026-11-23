"""
Master generator, validator, and multi-angle visual proof renderer for
Hiep Khach Hanh's 100% original HD-2D 3D modular village kit:
`kit_jiangnan_village` (clean-slate authentic reskin of thanh_phong_thon).

Usage (from repo root):
  python tools/ws3d-pipeline/build_jiangnan_village_kit.py [--proof-dir <dir>]
"""

from __future__ import annotations

import argparse
import json
import math
import struct
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple

REPO_ROOT = Path(__file__).resolve().parents[2]
SCRIPT_DIR = Path(__file__).resolve().parent
KIT_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "kits" / "jiangnan_village"
DEFAULT_BLENDER_EXE = Path(r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe")
DEFAULT_PROOF_DIR = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\4ebfd4cb-ef92-4034-b3be-0fcdb15ee851\proofs"
)

HERO_MULTIANGLE_MODELS = [
    "lodge_north_3d",
    "cottage_west_3d",
    "cliff_ridge_organic",
    "bridge_wood_3d",
    "tree_pine_3d",
]

ALL_MODEL_NAMES = [
    "lodge_north_3d",
    "cottage_west_3d",
    "woodpile_shed_3d",
    "village_lamp_post_3d",
    "wooden_cart_3d",
    "carrot_garden_bed_3d",
    "bridge_wood_3d",
    "fence_wood_3d",
    "cliff_ridge_organic",
    "cliff_crag_tall",
    "stream_boulder_mossy",
    "tree_bamboo_3d",
    "tree_pine_3d",
    "tree_apple_3d",
]

GROUND_TILE_NAMES = [
    "ground_flagstone",
    "ground_dirt",
    "ground_grass",
    "ground_pebble",
]


# ---------------------------------------------------------------------------
# GLB Binary Inspector & Material Flag Normalizer (pure Python stdlib)
# ---------------------------------------------------------------------------
def inspect_and_normalize_glb(glb_path: Path) -> Dict[str, Any]:
    raw = glb_path.read_bytes()
    magic, version, _total_len = struct.unpack_from("<III", raw, 0)
    if magic != 0x46546C67 or version != 2:
        raise ValueError(f"Invalid GLB header in {glb_path}")

    json_len, json_type = struct.unpack_from("<II", raw, 12)
    assert json_type == 0x4E4F534A, f"Missing JSON chunk in {glb_path}"
    json_start = 20
    json_end = json_start + json_len
    gltf = json.loads(raw[json_start:json_end].decode("utf-8"))
    rest = raw[json_end:]

    modified = False
    has_foliage = False
    for mat in gltf.get("materials", []):
        mname = mat.get("name", "")
        if "foliage" in mname:
            has_foliage = True
            if mat.get("alphaMode") != "MASK":
                mat["alphaMode"] = "MASK"
                modified = True
            if abs(float(mat.get("alphaCutoff", 0.5)) - 0.5) > 1e-4:
                mat["alphaCutoff"] = 0.5
                modified = True
            if mat.get("doubleSided") is not True:
                mat["doubleSided"] = True
                modified = True
            pbr = mat.setdefault("pbrMetallicRoughness", {})
            pbr["roughnessFactor"] = 0.90
            pbr["metallicFactor"] = 0.0
        elif "opaque" in mname:
            if mat.get("alphaMode") not in (None, "OPAQUE"):
                mat["alphaMode"] = "OPAQUE"
                modified = True
            if mat.get("doubleSided") is True:
                mat["doubleSided"] = False
                modified = True
            pbr = mat.setdefault("pbrMetallicRoughness", {})
            pbr["roughnessFactor"] = 0.88
            pbr["metallicFactor"] = 0.0

    if modified:
        new_json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
        pad = (4 - (len(new_json_bytes) % 4)) % 4
        new_json_bytes += b" " * pad
        new_total = 12 + 8 + len(new_json_bytes) + len(rest)
        header = struct.pack("<IIIII", magic, version, new_total, len(new_json_bytes), 0x4E4F534A)
        glb_path.write_bytes(header + new_json_bytes + rest)

    accessors = gltf.get("accessors", [])
    min_xyz = [float("inf"), float("inf"), float("inf")]
    max_xyz = [float("-inf"), float("-inf"), float("-inf")]
    tri_count = 0

    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            pos_idx = prim.get("attributes", {}).get("POSITION")
            if pos_idx is not None:
                acc = accessors[pos_idx]
                amin, amax = acc.get("min"), acc.get("max")
                if amin and amax:
                    for k in range(3):
                        min_xyz[k] = min(min_xyz[k], float(amin[k]))
                        max_xyz[k] = max(max_xyz[k], float(amax[k]))
            ind_idx = prim.get("indices")
            if ind_idx is not None:
                tri_count += int(accessors[ind_idx]["count"]) // 3
            elif pos_idx is not None:
                tri_count += int(accessors[pos_idx]["count"]) // 3

    return {
        "widthM": round(max_xyz[0] - min_xyz[0], 3),
        "depthM": round(max_xyz[2] - min_xyz[2], 3),
        "heightM": round(max_xyz[1] - min_xyz[1], 3),
        "minX": round(min_xyz[0], 3),
        "maxX": round(max_xyz[0], 3),
        "minY": round(min_xyz[1], 3),
        "maxY": round(max_xyz[1], 3),
        "minZ": round(min_xyz[2], 3),
        "maxZ": round(max_xyz[2], 3),
        "triCount": tri_count,
        "hasFoliage": has_foliage,
        "fileSizeBytes": glb_path.stat().st_size,
        "materials": [m.get("name", "") for m in gltf.get("materials", [])],
        "meshNames": [m.get("name", "") for m in gltf.get("meshes", [])],
    }


# ---------------------------------------------------------------------------
# Stage 2: Blender 5.2 Model Builder, GLB Exporter & Multi-Angle Renderer
# ---------------------------------------------------------------------------
def run_blender_stage(kit_dir: Path, proof_dir: Path, skip_renders: bool = False) -> None:
    import bpy
    from mathutils import Vector

    if str(SCRIPT_DIR) not in sys.path:
        sys.path.insert(0, str(SCRIPT_DIR))
    from jiangnan_meshes import ALL_MODEL_BUILDERS

    def clear_scene() -> None:
        bpy.ops.wm.read_factory_settings(use_empty=True)

    def create_materials() -> Tuple[Any, Any, Any]:
        img_albedo = bpy.data.images.load(str(kit_dir / "atlas_albedo.png"))
        img_normal = bpy.data.images.load(str(kit_dir / "atlas_normal.png"))
        img_normal.colorspace_settings.name = "Non-Color"
        img_emissive = bpy.data.images.load(str(kit_dir / "atlas_emissive.png"))

        def make_mat(name: str, is_foliage: bool) -> Tuple[Any, Any]:
            mat = bpy.data.materials.new(name=name)
            mat.use_nodes = True
            nt = mat.node_tree
            nt.nodes.clear()

            out = nt.nodes.new("ShaderNodeOutputMaterial")
            bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
            bsdf.inputs["Roughness"].default_value = 0.90 if is_foliage else 0.88
            bsdf.inputs["Metallic"].default_value = 0.0
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.20

            tex_a = nt.nodes.new("ShaderNodeTexImage")
            tex_a.image = img_albedo
            tex_a.interpolation = "Closest"
            tex_a.extension = "CLIP"

            tex_n = nt.nodes.new("ShaderNodeTexImage")
            tex_n.image = img_normal
            tex_n.interpolation = "Closest"
            tex_n.extension = "CLIP"

            nrm_node = nt.nodes.new("ShaderNodeNormalMap")
            nrm_node.inputs["Strength"].default_value = 0.85

            nt.links.new(tex_a.outputs["Color"], bsdf.inputs["Base Color"])
            nt.links.new(tex_n.outputs["Color"], nrm_node.inputs["Color"])
            nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])

            if is_foliage:
                math_gt = nt.nodes.new("ShaderNodeMath")
                math_gt.operation = "GREATER_THAN"
                math_gt.inputs[1].default_value = 0.5
                nt.links.new(tex_a.outputs["Alpha"], math_gt.inputs[0])
                nt.links.new(math_gt.outputs["Value"], bsdf.inputs["Alpha"])
                mat.use_backface_culling = False
                if hasattr(mat, "blend_method"):
                    mat.blend_method = "CLIP"
                if hasattr(mat, "alpha_threshold"):
                    mat.alpha_threshold = 0.5
            else:
                tex_e = nt.nodes.new("ShaderNodeTexImage")
                tex_e.image = img_emissive
                tex_e.interpolation = "Closest"
                tex_e.extension = "CLIP"
                nt.links.new(tex_e.outputs["Color"], bsdf.inputs["Emission Color"])
                bsdf.inputs["Emission Strength"].default_value = 0.65
                mat.use_backface_culling = True

            nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
            return mat, bsdf

        mat_opaque, bsdf_opaque = make_mat("ws3d_jiangnan_opaque", is_foliage=False)
        mat_foliage, _ = make_mat("ws3d_jiangnan_foliage", is_foliage=True)
        return mat_opaque, mat_foliage, bsdf_opaque

    def setup_studio_render(scene: Any, night: bool = False) -> Tuple[Any, Any]:
        scene.render.engine = "BLENDER_EEVEE"
        scene.render.resolution_x = 560
        scene.render.resolution_y = 420
        scene.render.resolution_percentage = 100
        scene.render.image_settings.file_format = "PNG"
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.look = "None"
        scene.view_settings.exposure = -0.10 if not night else -0.30

        world = bpy.data.worlds.new("StudioWorld")
        scene.world = world
        world.use_nodes = True
        bg = world.node_tree.nodes.get("Background")
        if bg:
            if night:
                bg.inputs["Color"].default_value = (0.06, 0.09, 0.17, 1.0)
                bg.inputs["Strength"].default_value = 0.45
            else:
                bg.inputs["Color"].default_value = (0.56, 0.72, 0.86, 1.0)
                bg.inputs["Strength"].default_value = 0.65

        # Verbatim WS BP_JHEnvironment_JN warm golden #fff1a9 key sun at low 32deg elev + cool sapphire fill
        sun_data = bpy.data.lights.new("KeySun", type="SUN")
        sun_data.energy = 3.6 if not night else 0.55
        sun_data.color = (1.0, 0.945, 0.663) if not night else (0.56, 0.70, 0.96)
        sun_obj = bpy.data.objects.new("KeySun", sun_data)
        scene.collection.objects.link(sun_obj)
        sun_obj.rotation_euler = (math.radians(58.0), math.radians(10.0), math.radians(-35.0))

        fill_data = bpy.data.lights.new("BackFill", type="SUN")
        fill_data.energy = 1.20 if not night else 0.30
        fill_data.color = (0.48, 0.66, 1.0)
        fill_obj = bpy.data.objects.new("BackFill", fill_data)
        scene.collection.objects.link(fill_obj)
        fill_obj.rotation_euler = (math.radians(52.0), math.radians(-10.0), math.radians(146.0))

        cam_data = bpy.data.cameras.new("ProofCam")
        cam_data.lens = 58.0
        cam_obj = bpy.data.objects.new("ProofCam", cam_data)
        scene.collection.objects.link(cam_obj)
        scene.camera = cam_obj
        return cam_obj, sun_obj

    def point_camera_at(cam_obj: Any, eye: Vector, target: Vector) -> None:
        cam_obj.location = eye
        cam_obj.rotation_euler = (target - eye).to_track_quat("-Z", "Y").to_euler()

    def add_ground_disc(scene: Any, z_level: float, radius: float, color: Tuple[float, float, float]) -> Any:
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=radius, depth=0.06, location=(0.0, 0.0, z_level - 0.03))
        disc = bpy.context.active_object
        mat = bpy.data.materials.new("GroundRef")
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (*color, 1.0)
            bsdf.inputs["Roughness"].default_value = 0.95
        disc.data.materials.append(mat)
        return disc

    def render_model_views(name: str, objs: List[Any], cam_obj: Any, raw_dir: Path, angles: List[Tuple[str, float, float]]) -> None:
        corners = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
        bmin = Vector((min(c.x for c in corners), min(c.y for c in corners), min(c.z for c in corners)))
        bmax = Vector((max(c.x for c in corners), max(c.y for c in corners), max(c.z for c in corners)))
        center = 0.5 * (bmin + bmax)
        diag = max(1.0, (bmax - bmin).length)
        dist = diag * 1.46

        for tag, azim_deg, elev_deg in angles:
            az, el = math.radians(azim_deg), math.radians(elev_deg)
            horiz = dist * math.cos(el)
            eye = Vector((center.x + horiz * math.sin(az), center.y - horiz * math.cos(az), center.z + dist * math.sin(el)))
            point_camera_at(cam_obj, eye, center)
            bpy.context.scene.render.filepath = str(raw_dir / f"{name}_{tag}.png")
            bpy.ops.render.render(write_still=True)

    raw_dir = proof_dir / "raw_v2"
    if not skip_renders:
        raw_dir.mkdir(parents=True, exist_ok=True)

    meta_out: Dict[str, Dict[str, Any]] = {}

    for model_name in ALL_MODEL_NAMES:
        category, builder_fn = ALL_MODEL_BUILDERS[model_name]
        clear_scene()
        mat_opaque, mat_foliage, bsdf_opaque = create_materials()

        builder = builder_fn()
        objs = builder.build_objects(mat_opaque, mat_foliage, is_tree=(category == "tree"))

        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]

        glb_path = kit_dir / f"{model_name}.glb"
        bpy.ops.export_scene.gltf(
            filepath=str(glb_path),
            export_format="GLB",
            use_selection=True,
            export_yup=True,
            export_texcoords=True,
            export_normals=True,
            export_tangents=True,
            export_materials="EXPORT",
            export_image_format="NONE",
            export_animations=False,
        )
        meta_out[model_name] = {
            "category": category,
            "hasEmissive": builder.has_emissive,
            "hasFoliage": builder.has_foliage,
        }
        print(f"[BLENDER] Exported {glb_path.name} ({[o.name for o in objs]})")

        if not skip_renders:
            cam_obj, _ = setup_studio_render(bpy.context.scene, night=False)
            if model_name == "bridge_wood_3d":
                add_ground_disc(bpy.context.scene, -0.95, 6.5, (0.12, 0.36, 0.44))
            elif model_name == "stream_boulder_mossy":
                add_ground_disc(bpy.context.scene, 0.0, 4.5, (0.14, 0.36, 0.42))
            else:
                add_ground_disc(bpy.context.scene, 0.0, 9.5, (0.26, 0.35, 0.16))

            if model_name in HERO_MULTIANGLE_MODELS:
                angles = [("front", 0.0, 18.0), ("iso34", 36.0, 26.0), ("back", 174.0, 20.0)]
            else:
                angles = [("iso34", 34.0, 26.0)]
            render_model_views(model_name, objs, cam_obj, raw_dir, angles)

            if model_name in ("lodge_north_3d", "village_lamp_post_3d"):
                obj_set = set(objs)
                for o in list(bpy.context.scene.objects):
                    if o not in obj_set:
                        bpy.data.objects.remove(o, do_unlink=True)
                bsdf_opaque.inputs["Emission Strength"].default_value = 3.2
                cam_n, _ = setup_studio_render(bpy.context.scene, night=True)
                add_ground_disc(bpy.context.scene, 0.0, 9.5, (0.10, 0.14, 0.11))
                render_model_views(model_name, objs, cam_n, raw_dir, [("night", 28.0, 22.0)])

    (kit_dir / "_blender_meta.json").write_text(json.dumps(meta_out, indent=2), encoding="utf-8")


# ---------------------------------------------------------------------------
# Proof Plate Compositor (Pillow in System Python)
# ---------------------------------------------------------------------------
def build_proof_plates(kit_dir: Path, proof_dir: Path, manifest: Dict[str, Any]) -> Tuple[Path, Path]:
    from PIL import Image, ImageDraw, ImageFont

    raw_dir = proof_dir / "raw_v2"
    font_sm = ImageFont.load_default()

    # 1. Hero 5x3 Multi-Angle Proof Plate (Front | 3/4 Isometric | Rear Back-Wall)
    tile_w, tile_h = 560, 420
    header_h = 34
    pad = 8
    cols = [("front", "FRONT (+Z)"), ("iso34", "3/4 ISOMETRIC"), ("back", "REAR / BACK-WALL (-Z)")]
    plate_w = pad + len(cols) * (tile_w + pad)
    plate_h = 52 + len(HERO_MULTIANGLE_MODELS) * (tile_h + header_h + pad) + pad
    plate = Image.new("RGB", (plate_w, plate_h), (22, 26, 30))
    draw = ImageDraw.Draw(plate)
    draw.text(
        (16, 14),
        "kit_jiangnan_village (HD-2D v2 Authentic Village Reskin) -- Multi-Angle 3D Solid Proof (Front | 3/4 | Rear) -- Organic Cliffs & Timber Lodges",
        fill=(242, 224, 174),
        font=font_sm,
    )
    for row_i, mname in enumerate(HERO_MULTIANGLE_MODELS):
        info = manifest["models"][mname]
        y0 = 52 + row_i * (tile_h + header_h + pad)
        for col_i, (tag, col_title) in enumerate(cols):
            x0 = pad + col_i * (tile_w + pad)
            draw.rectangle([x0, y0, x0 + tile_w, y0 + header_h], fill=(36, 42, 52))
            label = (
                f"{mname} | {col_title} | "
                f"{info['widthM']:.2f}m W x {info['depthM']:.2f}m D x {info['heightM']:.2f}m H "
                f"(minY={info['minY']:.2f}m, {info['triCount']} tris)"
            )
            draw.text((x0 + 10, y0 + 10), label, fill=(235, 240, 248), font=font_sm)
            img_p = raw_dir / f"{mname}_{tag}.png"
            if img_p.exists():
                plate.paste(Image.open(img_p).convert("RGB").resize((tile_w, tile_h), Image.Resampling.NEAREST), (x0, y0 + header_h))

    hero_plate_path = proof_dir / "jiangnan_hd2d_v2_multiangle_proof.png"
    plate.save(hero_plate_path, optimize=True)

    # 2. Complete 14-Asset Catalog + 2 Night Emissive Proofs + 4 Seamless Ground Tiles (5 cols x 4 rows = 20 cells)
    ct_w, ct_h = 400, 300
    ch = 28
    items: List[Tuple[str, Path | None, str]] = [
        (
            m,
            raw_dir / f"{m}_iso34.png",
            f"{m} ({manifest['models'][m]['widthM']:.1f}x{manifest['models'][m]['depthM']:.1f}x{manifest['models'][m]['heightM']:.1f}m | {manifest['models'][m]['triCount']}t)",
        )
        for m in ALL_MODEL_NAMES
    ]
    items.append(("lodge_night", raw_dir / "lodge_north_3d_night.png", "lodge_north_3d -- NIGHT EMISSIVE GLOW"))
    items.append(("lamp_night", raw_dir / "village_lamp_post_3d_night.png", "village_lamp_post_3d -- NIGHT EMISSIVE GLOW"))
    for gname in GROUND_TILE_NAMES:
        items.append((gname, kit_dir / f"{gname}.png", f"{gname}.png (256px seamless 32px/m)"))

    n_cols = 5
    n_rows = math.ceil(len(items) / n_cols)
    cat_w = pad + n_cols * (ct_w + pad)
    cat_h = 46 + n_rows * (ct_h + ch + pad) + pad
    cat = Image.new("RGB", (cat_w, cat_h), (20, 24, 28))
    cdraw = ImageDraw.Draw(cat)
    cdraw.text(
        (16, 14),
        "kit_jiangnan_village (HD-2D v2) -- Complete 14-Asset 3D Catalog + Night Emissive Proofs + 4 Seamless HD-2D Ground Tiles",
        fill=(242, 224, 174),
        font=font_sm,
    )
    for idx, (_key, img_p, title) in enumerate(items):
        r, c = idx // n_cols, idx % n_cols
        x0 = pad + c * (ct_w + pad)
        y0 = 46 + r * (ct_h + ch + pad)
        cdraw.rectangle([x0, y0, x0 + ct_w, y0 + ch], fill=(36, 42, 52))
        cdraw.text((x0 + 8, y0 + 8), title, fill=(235, 240, 248), font=font_sm)
        if img_p and img_p.exists():
            im = Image.open(img_p).convert("RGB")
            if img_p.name.startswith("ground_"):
                # Tile ground texture 2x1 so seamless repeat is visually proven!
                tiled = Image.new("RGB", (512, 384))
                for ty in range(0, 384, 256):
                    for tx in range(0, 512, 256):
                        tiled.paste(im, (tx, ty))
                im = tiled.resize((ct_w, ct_h), Image.Resampling.NEAREST)
            else:
                im = im.resize((ct_w, ct_h), Image.Resampling.LANCZOS)
            cat.paste(im, (x0, y0 + ch))

    catalog_plate_path = proof_dir / "jiangnan_hd2d_v2_catalog_proof.png"
    cat.save(catalog_plate_path, optimize=True)
    return hero_plate_path, catalog_plate_path


# ---------------------------------------------------------------------------
# Stage 1: Main Orchestrator (System Python)
# ---------------------------------------------------------------------------
def main() -> None:
    argv = sys.argv[1:]
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]

    parser = argparse.ArgumentParser(description="Build kit_jiangnan_village HD-2D 3D modular village kit.")
    parser.add_argument("--blender-stage", action="store_true")
    parser.add_argument("--blender-exe", type=Path, default=DEFAULT_BLENDER_EXE)
    parser.add_argument("--kit-dir", type=Path, default=KIT_DIR)
    parser.add_argument("--proof-dir", type=Path, default=DEFAULT_PROOF_DIR)
    parser.add_argument("--skip-renders", action="store_true")
    args = parser.parse_args(argv)

    if args.blender_stage:
        run_blender_stage(args.kit_dir, args.proof_dir, skip_renders=args.skip_renders)
        return

    # 0. Remove obsolete old .glb files (e.g. urban canal_bank_wall, boxy cliffs, old building names)
    args.kit_dir.mkdir(parents=True, exist_ok=True)
    expected_glbs = {f"{name}.glb" for name in ALL_MODEL_NAMES}
    for old_glb in args.kit_dir.glob("*.glb"):
        if old_glb.name not in expected_glbs:
            old_glb.unlink()
            print(f"[CLEANUP] Deleted obsolete GLB: {old_glb.name}")

    # 1. Generate 2048x2048 painterly HD-2D atlases + 4 seamless 256x256 ground tiles
    if str(SCRIPT_DIR) not in sys.path:
        sys.path.insert(0, str(SCRIPT_DIR))
    from jiangnan_atlas import generate_jiangnan_atlases

    print("[STAGE 1] Generating painterly 2048x2048 HD-2D atlases & 4 seamless ground tiles...")
    atlas_paths = generate_jiangnan_atlases(args.kit_dir)
    for k, p in atlas_paths.items():
        print(f"  - {k:18s}: {p.name} ({p.stat().st_size:,} bytes)")

    # 2. Launch Blender 5.2 to sculpt, export all 14 GLBs, and render proof angles
    if not args.blender_exe.exists():
        raise FileNotFoundError(f"Blender executable not found: {args.blender_exe}")

    cmd = [
        str(args.blender_exe),
        "--background",
        "--python-exit-code",
        "1",
        "--python",
        str(Path(__file__).resolve()),
        "--",
        "--blender-stage",
        "--kit-dir",
        str(args.kit_dir),
        "--proof-dir",
        str(args.proof_dir),
    ]
    if args.skip_renders:
        cmd.append("--skip-renders")

    print(f"[STAGE 2] Launching Blender 5.2...")
    proc = subprocess.run(cmd, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"Blender stage exited with code {proc.returncode}")

    # 3. Inspect every GLB binary directly & emit kit_manifest.json
    meta_path = args.kit_dir / "_blender_meta.json"
    blender_meta = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
    if meta_path.exists():
        meta_path.unlink()

    models_manifest: Dict[str, Any] = {}
    print("\n[STAGE 3] Validating exported GLB binaries & writing kit_manifest.json:")
    for model_name in ALL_MODEL_NAMES:
        glb_path = args.kit_dir / f"{model_name}.glb"
        if not glb_path.exists():
            raise FileNotFoundError(f"Expected GLB missing: {glb_path}")
        stats = inspect_and_normalize_glb(glb_path)
        bm = blender_meta.get(model_name, {})
        models_manifest[model_name] = {
            "file": glb_path.name,
            "url": f"/assets/ws3d/kits/jiangnan_village/{glb_path.name}",
            "category": bm.get("category", "prop"),
            "hasFoliage": stats["hasFoliage"],
            "hasEmissive": bool(bm.get("hasEmissive", False)),
            "widthM": stats["widthM"],
            "depthM": stats["depthM"],
            "heightM": stats["heightM"],
            "minX": stats["minX"],
            "maxX": stats["maxX"],
            "minY": stats["minY"],
            "maxY": stats["maxY"],
            "minZ": stats["minZ"],
            "maxZ": stats["maxZ"],
            "triCount": stats["triCount"],
            "fileSizeBytes": stats["fileSizeBytes"],
            "materials": stats["materials"],
            "meshNames": stats["meshNames"],
        }
        print(
            f"  - {model_name:22s}: "
            f"{stats['widthM']:5.2f}m W x {stats['depthM']:5.2f}m D x {stats['heightM']:5.2f}m H | "
            f"Y=[{stats['minY']:5.2f}..{stats['maxY']:5.2f}] | "
            f"{stats['triCount']:5d} tris | {stats['fileSizeBytes']:7,d} B | meshes={stats['meshNames']}"
        )

    manifest = {
        "schemaVersion": "1.0.0-ws3d-kit",
        "kitId": "jiangnan_village",
        "texelDensityPxPerMeter": 32,
        "coordinateConvention": "gltf-yup-front-plus-z-bottom-center-pivot",
        "atlases": {
            "albedo": "/assets/ws3d/kits/jiangnan_village/atlas_albedo.png",
            "normal": "/assets/ws3d/kits/jiangnan_village/atlas_normal.png",
            "emissive": "/assets/ws3d/kits/jiangnan_village/atlas_emissive.png",
        },
        "groundTiles": {
            "flagstone": "/assets/ws3d/kits/jiangnan_village/ground_flagstone.png",
            "dirt": "/assets/ws3d/kits/jiangnan_village/ground_dirt.png",
            "grass": "/assets/ws3d/kits/jiangnan_village/ground_grass.png",
            "pebble": "/assets/ws3d/kits/jiangnan_village/ground_pebble.png",
        },
        "materials": {
            "opaque": "ws3d_jiangnan_opaque",
            "foliage": "ws3d_jiangnan_foliage",
        },
        "models": models_manifest,
    }
    manifest_path = args.kit_dir / "kit_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"\nWrote manifest: {manifest_path}")

    if not args.skip_renders:
        hero_plate, catalog_plate = build_proof_plates(args.kit_dir, args.proof_dir, manifest)
        print(f"Hero multi-angle proof plate: {hero_plate}")
        print(f"Complete 14-asset catalog plate: {catalog_plate}")


if __name__ == "__main__":
    main()
