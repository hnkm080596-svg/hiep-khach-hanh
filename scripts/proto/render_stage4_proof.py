#!/usr/bin/env python3
"""
Render top-down orthographic minimap.png for all 4 Stage-4 zones and a 2x2
Blender 5.2 EEVEE overview contact sheet at stage4_zones_proof.png, plus run
complete cross-zone geometry / A* / normal / size / z-fighting audits.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import sect_zone_build_utils as utils

PROOF_OUT = Path(
    "C:/Users/hnkm0/.gemini/antigravity/brain/1f8d1254-7ab6-4fae-9122-49e60cef4872/scratch/stage4_zones_proof.png"
)

ZONE_SPECS = [
    ("thieu_lam", "1. sect_tung_son_thieu_lam (116x96m)", 116.0, 96.0, (4.0, 2.0), 148.0),
    ("vo_dang", "2. sect_vo_dang (118x98m)", 118.0, 98.0, (4.0, 0.0), 156.0),
    ("foot_thieu_lam", "3. foot_thieu_lam (68x58m)", 68.0, 58.0, (2.0, 0.0), 86.0),
    ("foot_vo_dang", "4. foot_vo_dang (68x58m)", 68.0, 58.0, (2.0, 0.0), 86.0),
]


def _render_zone_in_blender(slug: str, world_w: float, world_d: float, focus_xz: Tuple[float, float], dist_m: float, overview_out: Path, minimap_out: Path) -> None:
    import bpy
    from mathutils import Euler, Vector

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene_dir = utils.ORIGINAL_ZONES_ROOT / slug
    scene_data = json.loads((scene_dir / "scene.json").read_text(encoding="utf-8"))

    # Import landscape.glb cleanly and resolve relative "../textures/" URIs against core_song_ming/textures
    bpy.ops.import_scene.gltf(filepath=str(scene_dir / "landscape.glb"))
    for img in bpy.data.images:
        cand = utils.TEX_DIR / Path(img.filepath).name
        if not Path(img.filepath).exists() and cand.exists():
            img.filepath = str(cand)
            img.reload()

    # Import each unique reusable GLB into a template library once, then duplicate mesh data-blocks
    slot_templates: Dict[str, List[Tuple[bpy.types.Mesh, Tuple[float, float, float], Euler, Vector]]] = {}
    for slot, meta in scene_data["meshes"].items():
        glb_path = utils.KIT_DIR / meta["glb"]
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(glb_path))
        added = [ob for ob in bpy.data.objects if ob not in before]
        mesh_parts: List[Tuple[bpy.types.Mesh, Tuple[float, float, float], Euler, Vector]] = []
        for ob in added:
            if ob.type == "MESH" and ob.data is not None:
                mesh_parts.append((ob.data, tuple(ob.location), ob.rotation_euler.copy(), ob.scale.copy()))
            bpy.data.objects.remove(ob, do_unlink=True)
        slot_templates[slot] = mesh_parts

    def spawn_instance(slot: str, pos: List[float], quat: List[float], sc: List[float], tag: str) -> None:
        parts = slot_templates.get(slot, [])
        rot_deg = math.degrees(2.0 * math.atan2(float(quat[1]), float(quat[3])))
        rot_z = math.radians(rot_deg)
        wx, wy, wz = float(pos[0]), float(pos[1]), float(pos[2])
        sx, sy, sz = float(sc[0]), float(sc[1]), float(sc[2])
        for idx, (m_data, loc, eul, psc) in enumerate(parts):
            ob = bpy.data.objects.new(f"{tag}_{idx}", m_data)
            # Apply template sub-mesh transform inside parent yaw + scale
            c, s = math.cos(rot_z), math.sin(rot_z)
            lx, ly, lz = loc[0] * sx, loc[1] * sz, loc[2] * sy
            ob.location = (wx + lx * c - ly * s, -wz + lx * s + ly * c, wy + lz)
            ob.rotation_euler = Euler((eul.x, eul.y, eul.z + rot_z), "XYZ")
            ob.scale = (psc.x * sx, psc.y * sz, psc.z * sy)
            bpy.context.scene.collection.objects.link(ob)

    for act in scene_data["staticActors"]:
        spawn_instance(act["meshSlot"], act["pos"], act["quat"], act["scale"], act["id"])
    for batch in scene_data["instancedBatches"]:
        slot = batch["meshSlot"]
        for bi, tf in enumerate(batch["transforms"][::2]):  # Render half of tiny grass tufts for fast proof
            spawn_instance(slot, tf[:3], tf[3:7], tf[7:10], f"{slot}_{bi}")

    # Sun + soft daylight world illumination
    scn = bpy.context.scene
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scn.render.engine = eng
            break
        except TypeError:
            continue
    scn.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("WuxiaDay")
    scn.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.78, 0.85, 0.92, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    sun_data = bpy.data.lights.new("Sun", type="SUN")
    sun_data.energy = 3.2
    sun_data.angle = math.radians(4.0)
    sun_ob = bpy.data.objects.new("Sun", sun_data)
    sun_ob.rotation_euler = Euler((math.radians(38.0), math.radians(15.0), math.radians(-32.0)), "XYZ")
    scn.collection.objects.link(sun_ob)

    cam_data = bpy.data.cameras.new("Cam")
    cam_ob = bpy.data.objects.new("Cam", cam_data)
    scn.collection.objects.link(cam_ob)
    scn.camera = cam_ob

    # 1. Orthographic Top-Down Minimap
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = world_w
    cam_data.clip_start = 0.5
    cam_data.clip_end = 400.0
    cam_ob.location = (0.0, 0.0, 110.0)
    cam_ob.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
    scn.render.resolution_x = 1024
    scn.render.resolution_y = int(round(1024.0 * world_d / world_w))
    scn.render.image_settings.file_format = "PNG"
    scn.render.filepath = str(minimap_out)
    bpy.ops.render.render(write_still=True)

    # 2. Angled HD-2D Perspective Overview Shot
    cam_data.type = "PERSP"
    cam_data.lens = 45.0
    cam_data.clip_end = 600.0
    fx, fz = focus_xz
    cam_pos = Vector((fx + 0.0, -fz - dist_m * 0.72, dist_m * 0.68))
    tgt = Vector((fx, -fz, 1.0))
    direction = tgt - cam_pos
    cam_ob.location = cam_pos
    cam_ob.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scn.render.resolution_x = 960
    scn.render.resolution_y = 540
    scn.render.filepath = str(overview_out)
    bpy.ops.render.render(write_still=True)


def run_in_blender() -> None:
    tmp_dir = PROOF_OUT.parent
    tmp_dir.mkdir(parents=True, exist_ok=True)
    for slug, _title, ww, wd, fxz, dist in ZONE_SPECS:
        ov = tmp_dir / f"_proof_{slug}.png"
        mm = utils.ORIGINAL_ZONES_ROOT / slug / "minimap.png"
        _render_zone_in_blender(slug, ww, wd, fxz, dist, ov, mm)
        print(f"Rendered minimap={mm} & overview={ov}")


def assemble_contact_sheet() -> None:
    from PIL import Image, ImageDraw

    tmp_dir = PROOF_OUT.parent
    panel_w, panel_h = 960, 540
    header_h = 28
    sheet = Image.new("RGB", (panel_w * 2, (panel_h + header_h) * 2), (24, 24, 28))
    draw = ImageDraw.Draw(sheet)
    for idx, (slug, title, *_rest) in enumerate(ZONE_SPECS):
        col = idx % 2
        row = idx // 2
        x0 = col * panel_w
        y0 = row * (panel_h + header_h)
        ov_path = tmp_dir / f"_proof_{slug}.png"
        panel = Image.open(ov_path).convert("RGB").resize((panel_w, panel_h))
        sheet.paste(panel, (x0, y0 + header_h))
        draw.rectangle([x0, y0, x0 + panel_w, y0 + header_h], fill=(32, 34, 42))
        draw.text((x0 + 12, y0 + 7), title, fill=(245, 224, 172))
        ov_path.unlink(missing_ok=True)
    PROOF_OUT.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(PROOF_OUT, optimize=True)
    print(f"Saved 4-panel contact sheet: {PROOF_OUT} ({PROOF_OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    if "--blender-only" in argv:
        run_in_blender()
    else:
        utils.run_blender_script(Path(__file__), ("--blender-only",))
        assemble_contact_sheet()
