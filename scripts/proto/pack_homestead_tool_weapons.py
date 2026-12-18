#!/usr/bin/env python3
"""Export calibrated Pure-2D Rig2D source weapon GLBs for Homestead tools.

Reads ReadyLib source GLBs from:
  tools/wuxia-sprite-pipeline/work/_wuxia_ready_library/{colong,halac}/weapons/
Applies verified ha_Hand_R / ha_Hand_L orientation & proportional scale directly
into mesh vertex geometry (zero root node transforms), and writes:
  art-source/colong_3d_source/weapons/wp_*.glb

Can be executed either directly via `python` (spawns Blender 5.2 headless) or
inside Blender (`blender -b --factory-startup -P ...`).
"""

from __future__ import annotations

import math
import os
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
READY_ROOT = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work" / "_wuxia_ready_library"
OUT_WEAPONS_DIR = REPO_ROOT / "art-source" / "colong_3d_source" / "weapons"

TOOL_SPECS = (
    {"id": "wp_pickaxe", "src": "halac/weapons/wpt10020.glb", "eulerDeg": (0.0, 0.0, 0.0), "scale": 1.0},
    {"id": "wp_hammer", "src": "colong/weapons/wp7007.glb", "eulerDeg": (0.0, 0.0, 0.0), "scale": 1.0},
    {"id": "wp_blade_blank", "src": "halac/weapons/wpt10002.glb", "eulerDeg": (0.0, 0.0, 0.0), "scale": 1.0},
    {"id": "wp_furnace_fan", "src": "colong/weapons/wp7015.glb", "eulerDeg": (0.0, 0.0, 0.0), "scale": 1.0},
    {"id": "wp_alchemy_ladle", "src": "halac/weapons/wpt10090.glb", "eulerDeg": (135.0, 0.0, 0.0), "scale": 0.72},
    {"id": "wp_wine_gourd", "src": "colong/weapons/wp7023.glb", "eulerDeg": (0.0, 0.0, 0.0), "scale": 0.78},
    {"id": "wp_open_book", "src": "colong/weapons/wp7002.glb", "eulerDeg": (0.0, 0.0, 30.0), "scale": 0.80},
)


def _find_blender_exe() -> str:
    env_exe = os.environ.get("BLENDER_EXE", "").strip()
    if env_exe and Path(env_exe).is_file():
        return env_exe
    for cand in (
        r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe",
        r"C:\Program Files\Blender Foundation\Blender 5.1\blender.exe",
        r"C:\Program Files\Blender Foundation\Blender 4.4\blender.exe",
        "blender",
    ):
        if cand == "blender" or Path(cand).is_file():
            return cand
    return "blender"


def _run_inside_blender() -> int:
    import bpy  # type: ignore

    OUT_WEAPONS_DIR.mkdir(parents=True, exist_ok=True)
    for spec in TOOL_SPECS:
        wp_id = spec["id"]
        src_path = READY_ROOT / spec["src"]
        if not src_path.is_file():
            raise FileNotFoundError(f"Missing ReadyLib weapon GLB: {src_path}")

        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(src_path))
        roots = [o for o in bpy.data.objects if o.parent is None]

        pivot = bpy.data.objects.new(f"{wp_id}_pivot", None)
        bpy.context.scene.collection.objects.link(pivot)
        pivot.rotation_mode = "XYZ"
        pivot.rotation_euler = tuple(math.radians(a) for a in spec["eulerDeg"])
        s = float(spec["scale"])
        pivot.scale = (s, s, s)
        for r in roots:
            r.parent = pivot
        bpy.context.view_layer.update()

        meshes = [o for o in bpy.data.objects if o.type == "MESH"]
        if not meshes:
            raise RuntimeError(f"No mesh objects in {src_path}")

        for m in meshes:
            mw = m.matrix_world.copy()
            m.parent = None
            m.matrix_world = mw

        for o in list(bpy.data.objects):
            if o.type != "MESH":
                bpy.data.objects.remove(o, do_unlink=True)

        bpy.ops.object.select_all(action="DESELECT")
        for m in meshes:
            m.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        if len(meshes) > 1:
            bpy.ops.object.join()
        out_mesh = bpy.context.view_layer.objects.active
        out_mesh.name = wp_id
        out_mesh.select_set(True)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

        xs = [v.co.x for v in out_mesh.data.vertices]
        ys = [v.co.y for v in out_mesh.data.vertices]
        zs = [v.co.z for v in out_mesh.data.vertices]
        out_path = OUT_WEAPONS_DIR / f"{wp_id}.glb"
        bpy.ops.export_scene.gltf(
            filepath=str(out_path),
            export_format="GLB",
            use_selection=False,
            export_apply=True,
        )
        kb = out_path.stat().st_size / 1024.0
        print(
            f"[EXPORT] {wp_id:18s} <- {spec['src']:30s} | {kb:6.1f} KB | "
            f"x=[{min(xs):+.3f},{max(xs):+.3f}] y=[{min(ys):+.3f},{max(ys):+.3f}] z=[{min(zs):+.3f},{max(zs):+.3f}]"
        )
    return 0


def main() -> int:
    try:
        import bpy  # type: ignore  # noqa: F401
        return _run_inside_blender()
    except ImportError:
        blender_exe = _find_blender_exe()
        cmd = [blender_exe, "-b", "--factory-startup", "-P", str(Path(__file__).resolve())]
        return subprocess.call(cmd)


if __name__ == "__main__":
    raise SystemExit(main())
