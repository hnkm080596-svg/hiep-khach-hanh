"""Blender 5.2 Cel Anime HiDPI (256x256) renderer and WebGL-safe sheet packer
for Wave 1 mobs and boss:
  - bc003 -> mob_son_tac_bc003   (with wp3001a blade)
  - za001 -> mob_moc_nhan_za001  (warm carved cedar/pine wood shader, never grey steel)
  - bb025 -> boss_tam_ma_tong_su (with wp2013a sword)

Enforces Unified Cel Anime rules:
  - Camera: pitch=66 deg, ortho_scale=2.95, target_z=~1.1567 -> footPivot={x:0.5, y:0.8582}
  - Shader: wuxia_pipeline.cel_anime_shaders 'anime_char' preset (2-tone cel ramp, warm rim, Freestyle OFF)
  - Post: anime_char (1px darkened local-hue outline, Sobel > 190 interior lines x0.55,
    10% soft bloom, 1.06 color boost, clean binary alpha + transparent RGB bleed for LINEAR)
  - Packing: 8 directions x 7 poses (rest, never meditate), cellSize=256, displayScale=0.5,
    filterMode=LINEAR, WebGL-safe sheets <= 4096px, preserving manifest fps/frameCount.
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from wuxia_pipeline.constants import DIRECTION_YAW_DEG, DIRECTIONS_8, resolve_directions  # noqa: E402

BLENDER_EXE = Path(r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe")
WORK_DIR = SCRIPT_DIR / "work"
GLB_HD30_DIR = WORK_DIR / "glb" / "wave1_hd30"
STAGE_ROOT = REPO_ROOT / "art-source" / "wuxia-sprite-packs"
PUBLIC_ROOT = REPO_ROOT / "public" / "assets" / "sprites"
PREVIEWS_DIR = STAGE_ROOT / "_previews"

RES_PX = 256
CAM_PITCH_DEG = 66.0
ORTHO_SCALE = 2.95
# Solve target_z so v_foot = 0.5 + target_z * sin(66 deg) / 2.95 == 0.8582.
CAM_TARGET_Z = (0.8582 - 0.5) * ORTHO_SCALE / math.sin(math.radians(CAM_PITCH_DEG))

ACTION_SPEC: tuple[tuple[str, int, bool, int], ...] = (
    ("idle", 48, True, 8),
    ("walk", 24, True, 6),
    ("run", 20, True, 5),
    ("attack", 24, False, 6),
    ("hurt", 14, False, 7),
    ("die", 22, False, 6),
    ("rest", 24, True, 6),
)

PACK_SPECS: dict[str, dict[str, Any]] = {
    "bc003": {
        "pack_id": "mob_son_tac_bc003",
        "display_name": "Son Tac Luc Lam (bc003)",
        "weapon": "wp3001a",
        "raw_dir": WORK_DIR / "_raw_cel_bc003",
        "report": WORK_DIR / "bake-wave1-hd30-bc003-report.json",
    },
    "za001": {
        "pack_id": "mob_moc_nhan_za001",
        "display_name": "Moc Nhan (za001)",
        "weapon": None,
        "raw_dir": WORK_DIR / "_raw_cel_za001",
        "report": WORK_DIR / "bake-wave1-hd30-za001-report.json",
    },
    "bb025": {
        "pack_id": "boss_tam_ma_tong_su",
        "display_name": "Tam Ma Tong Su (bb025)",
        "weapon": "wp2013a",
        "raw_dir": WORK_DIR / "_raw_cel_bb025",
        "report": WORK_DIR / "bake-wave1-hd30-bb025-report.json",
    },
}


def _srgb_to_linear_rgb(r255: float, g255: float, b255: float) -> tuple[float, float, float]:
    """Convert 0..255 sRGB color triplet to scene-linear RGB for Blender shader stops."""
    out: list[float] = []
    for c in (r255 / 255.0, g255 / 255.0, b255 / 255.0):
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (out[0], out[1], out[2])


def _load_merged_pbr_index() -> dict[str, Any]:
    """Merge Wave 1 and M2 PBR indices and alias bb025 embedded 'skin' slot."""
    merged: dict[str, Any] = {}
    for idx_path in (
        WORK_DIR / "_pbr_maps" / "pbr-index.json",
        WORK_DIR / "_pbr_maps_m2" / "pbr-index.json",
    ):
        if idx_path.is_file():
            data = json.loads(idx_path.read_text(encoding="utf-8"))
            for code, mats in data.items():
                if isinstance(mats, dict) and mats:
                    merged[code] = dict(mats)
    if "bb025" in merged and "bb025_skin" in merged["bb025"] and "skin" not in merged["bb025"]:
        merged["bb025"]["skin"] = merged["bb025"]["bb025_skin"]
    return merged


def _load_merged_extras_index() -> dict[str, Any]:
    """Merge Wave 1 and M2 weapon extra OBJ/albedo indices."""
    merged: dict[str, Any] = {}
    for idx_path in (
        WORK_DIR / "_extracted_extras" / "extras-index.json",
        WORK_DIR / "_extracted_extras_m2" / "extras-index.json",
    ):
        if idx_path.is_file():
            data = json.loads(idx_path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                merged.update(data)
    return merged


def _load_pack_action_meta(code: str) -> tuple[str, dict[str, tuple[int, int, bool, int]]]:
    """Load displayName, frameCount, fps, loop from existing live manifest.json."""
    spec = PACK_SPECS[code]
    pack_id = spec["pack_id"]
    cols_by_act = {a: cols for a, _, _, cols in ACTION_SPEC}
    defaults = {a: (fc, 20, lp, cols) for a, fc, lp, cols in ACTION_SPEC}

    for root in (PUBLIC_ROOT, STAGE_ROOT):
        man_p = root / pack_id / "manifest.json"
        if man_p.is_file():
            man = json.loads(man_p.read_text(encoding="utf-8"))
            disp = str(spec["display_name"])
            out: dict[str, tuple[int, int, bool, int]] = {}
            acts = man.get("actions", {})
            for act, def_fc, def_lp, cols in ACTION_SPEC:
                a_obj = acts.get(act, {})
                out[act] = (
                    int(a_obj.get("frameCount", def_fc)),
                    int(a_obj.get("fps", 20)),
                    bool(a_obj.get("loop", def_lp)),
                    cols_by_act[act],
                )
            return disp, out

    return str(spec["display_name"]), defaults


def _convert_za001_wood_material(mat: Any) -> bool:
    """Rewire za001 Principled material into warm carved cedar/pine wood Cel Anime shader."""
    import bpy
    from wuxia_pipeline.cel_anime_shaders import _sock, upstream_albedo_tex

    if mat is None or not mat.use_nodes or mat.node_tree is None:
        return False
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None)
    if out is None:
        out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
    if bsdf is None or out is None:
        return False

    base_in = bsdf.inputs["Base Color"]
    linked_src = base_in.links[0].from_socket if base_in.is_linked else None
    alb_tex = upstream_albedo_tex(base_in)

    # Convert albedo to grayscale luminance so grey stone and UV dye swatches map cleanly to wood.
    bw = nt.nodes.new("ShaderNodeRGBToBW")
    if alb_tex is not None:
        nt.links.new(alb_tex.outputs["Color"], bw.inputs["Color"])
    elif linked_src is not None:
        nt.links.new(linked_src, bw.inputs["Color"])
    else:
        bw.inputs["Color"].default_value = tuple(base_in.default_value)

    wood_ramp = nt.nodes.new("ShaderNodeValToRGB")
    wood_ramp.color_ramp.interpolation = "LINEAR"
    w_els = wood_ramp.color_ramp.elements
    while len(w_els) > 1:
        w_els.remove(w_els[-1])

    mat_lower = mat.name.lower()
    if "cloht_c" in mat_lower or "cloth_c" in mat_lower:
        # Tattered cowl and cloth wraps: keep entirely in rich dark carved cedar.
        wood_stops = (
            (0.00, (56, 28, 17)),
            (0.20, (96, 50, 26)),
            (0.58, (128, 68, 36)),
            (1.00, (148, 82, 44)),
        )
    elif "cloht_b" in mat_lower or "cloth_b" in mat_lower:
        # Carved pine/honey-cedar limbs: keep rust flecks in warm honey-cedar so limbs never speckle black.
        wood_stops = (
            (0.00, (118, 70, 36)),
            (0.08, (158, 102, 54)),
            (0.22, (194, 140, 80)),
            (0.50, (222, 176, 110)),
            (0.85, (238, 200, 138)),
        )
    elif "head" in mat_lower:
        # Carved wooden mask face + hood edge: warm carved pine with clean dark cedar recesses.
        wood_stops = (
            (0.00, (74, 38, 21)),
            (0.05, (132, 76, 40)),
            (0.14, (176, 122, 68)),
            (0.35, (212, 162, 98)),
            (0.75, (236, 196, 134)),
        )
    else:
        # za001_cloht_A: dark cedar tunic/joints with carved golden-pine shoulder rings.
        wood_stops = (
            (0.00, (56, 28, 17)),
            (0.045, (108, 56, 29)),
            (0.12, (142, 82, 44)),
            (0.28, (186, 130, 72)),
            (0.55, (218, 172, 106)),
            (0.85, (236, 198, 136)),
        )

    w_els[0].position = wood_stops[0][0]
    w_els[0].color = (*_srgb_to_linear_rgb(*wood_stops[0][1]), 1.0)
    for pos, rgb255 in wood_stops[1:]:
        el = w_els.new(pos)
        el.color = (*_srgb_to_linear_rgb(*rgb255), 1.0)
    nt.links.new(bw.outputs["Val"], wood_ramp.inputs["Fac"])

    hs = nt.nodes.new("ShaderNodeHueSaturation")
    hs.inputs["Saturation"].default_value = 1.08
    hs.inputs["Value"].default_value = 1.12
    nt.links.new(wood_ramp.outputs["Color"], hs.inputs["Color"])

    # 2-tone Cel Anime light step + warm carved-wood rim.
    diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
    diff.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    s2r = nt.nodes.new("ShaderNodeShaderToRGB")
    nt.links.new(diff.outputs["BSDF"], s2r.inputs["Shader"])
    to_bw = nt.nodes.new("ShaderNodeRGBToBW")
    nt.links.new(s2r.outputs["Color"], to_bw.inputs["Color"])

    cel_ramp = nt.nodes.new("ShaderNodeValToRGB")
    cel_ramp.color_ramp.interpolation = "CONSTANT"
    c_els = cel_ramp.color_ramp.elements
    c_els[0].position = 0.00
    c_els[0].color = (0.64, 0.56, 0.78, 1.0)
    c_els[1].position = 0.32
    c_els[1].color = (1.05, 1.01, 0.96, 1.0)
    nt.links.new(to_bw.outputs["Val"], cel_ramp.inputs["Fac"])

    mul = nt.nodes.new("ShaderNodeMix")
    mul.data_type = "RGBA"
    mul.blend_type = "MULTIPLY"
    _sock(mul, "Factor_Float").default_value = 1.0
    nt.links.new(hs.outputs["Color"], _sock(mul, "A_Color"))
    nt.links.new(cel_ramp.outputs["Color"], _sock(mul, "B_Color"))
    final_col = _sock(mul, "Result_Color", outputs=True)

    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.5
    rim_ramp = nt.nodes.new("ShaderNodeValToRGB")
    rim_ramp.color_ramp.interpolation = "CONSTANT"
    rels = rim_ramp.color_ramp.elements
    rels[0].position = 0.0
    rels[0].color = (0.0, 0.0, 0.0, 1.0)
    rels[1].position = 0.70
    rels[1].color = (0.38, 0.28, 0.16, 1.0)
    nt.links.new(lw.outputs["Facing"], rim_ramp.inputs["Fac"])

    rim_lit = nt.nodes.new("ShaderNodeMix")
    rim_lit.data_type = "RGBA"
    rim_lit.blend_type = "MULTIPLY"
    _sock(rim_lit, "Factor_Float").default_value = 1.0
    nt.links.new(rim_ramp.outputs["Color"], _sock(rim_lit, "A_Color"))
    nt.links.new(cel_ramp.outputs["Color"], _sock(rim_lit, "B_Color"))

    add = nt.nodes.new("ShaderNodeMix")
    add.data_type = "RGBA"
    add.blend_type = "ADD"
    _sock(add, "Factor_Float").default_value = 1.0
    nt.links.new(final_col, _sock(add, "A_Color"))
    nt.links.new(_sock(rim_lit, "Result_Color", outputs=True), _sock(add, "B_Color"))
    final_col = _sock(add, "Result_Color", outputs=True)

    emis = nt.nodes.new("ShaderNodeEmission")
    emis.inputs["Strength"].default_value = 1.0
    nt.links.new(final_col, emis.inputs["Color"])

    alpha_in = bsdf.inputs["Alpha"]
    if alpha_in.is_linked or float(alpha_in.default_value) < 0.999:
        transp = nt.nodes.new("ShaderNodeBsdfTransparent")
        mix_sh = nt.nodes.new("ShaderNodeMixShader")
        if alpha_in.is_linked:
            nt.links.new(alpha_in.links[0].from_socket, mix_sh.inputs["Fac"])
        else:
            mix_sh.inputs["Fac"].default_value = float(alpha_in.default_value)
        nt.links.new(transp.outputs["BSDF"], mix_sh.inputs[1])
        nt.links.new(emis.outputs["Emission"], mix_sh.inputs[2])
        nt.links.new(mix_sh.outputs["Shader"], out.inputs["Surface"])
    else:
        nt.links.new(emis.outputs["Emission"], out.inputs["Surface"])
    return True


def _apply_cel_anime_materials(code: str, kept_objs: list[Any]) -> int:
    """Apply anime toon shader (or warm carved-wood cel shader for za001)."""
    from wuxia_pipeline.cel_anime_shaders import convert_all_cel_materials

    if code != "za001":
        return convert_all_cel_materials("anime_char", objects=kept_objs)

    seen: set[str] = set()
    converted = 0
    for obj in kept_objs:
        if obj.type != "MESH" or obj.hide_render:
            continue
        for slot in obj.material_slots:
            mat = slot.material
            if mat is None or mat.name in seen:
                continue
            seen.add(mat.name)
            if _convert_za001_wood_material(mat):
                converted += 1
    return converted


def _setup_cel_anime_scene(res_px: int, samples: int) -> Any:
    """Configure EEVEE scene with locked camera, Freestyle OFF, and normalized anime lights."""
    from render_modular_blender import setup_scene
    from wuxia_pipeline.cel_anime_shaders import setup_cel_color_management, setup_cel_lighting

    scene = setup_scene(
        res_px=res_px,
        samples=samples,
        ortho_scale=ORTHO_SCALE,
        cam_pitch_deg=CAM_PITCH_DEG,
        cam_target_z=CAM_TARGET_Z,
        cam_dist=20.0,
    )
    scene.render.fps = 24
    scene.eevee.use_shadows = True
    scene.eevee.shadow_resolution_scale = 1.0
    scene.eevee.use_raytracing = False
    scene.eevee.use_fast_gi = False
    scene.render.filter_size = 1.25
    scene.render.image_settings.compression = 15
    scene.render.use_freestyle = False
    scene.view_layers[0].use_freestyle = False
    setup_cel_color_management(scene)
    setup_cel_lighting(scene, disable_shadow_sun_keep_main=False)
    return scene


def _attach_and_thicken_weapon(
    code: str,
    action: str,
    kept: list[Any],
    extras_idx: dict[str, Any],
) -> None:
    """Attach fallback weapon for bc003/bb025 and widen ultra-thin blade cross-sections."""
    from render_wave1_characters_blender import (
        _ensure_weapon_attached_if_needed,
        _thicken_thin_weapon_meshes,
    )

    _ensure_weapon_attached_if_needed(code, action, kept, extras_idx)
    if action not in ("rest", "die"):
        if code == "bc003":
            _thicken_thin_weapon_meshes(kept, min_cross_factor=1.85, mid_cross_factor=1.22)
        else:
            _thicken_thin_weapon_meshes(kept, min_cross_factor=1.35, mid_cross_factor=1.15)


def _apply_mob_pose_framing(
    code: str,
    action: str,
    yaw_deg: float,
    roots: list[Any],
    k: int,
    n_frames: int,
) -> None:
    """Apply pose framing; keeps bb025 attack/die/rest centered cleanly within 256x256."""
    from render_wave1_characters_blender import _apply_code_and_pose_framing, _interp_curve

    if code != "bb025" or action not in ("attack", "die", "rest"):
        _apply_code_and_pose_framing(code, action, yaw_deg, roots, k, n_frames)
        return

    loc_x, loc_y = 0.0, 0.0
    if action == "attack":
        w = _interp_curve((0.0, 0.25, 0.50, 0.80, 1.0, 1.0, 0.70, 0.40, 0.15, 0.0), k, n_frames)
        # Keep east/west centered (0.0) and subtly balance south/north horizontal sweep.
        loc_x = -0.05 * math.cos(math.radians(yaw_deg)) * w
        loc_y = 0.24 * w
    elif action == "rest":
        loc_y = 0.72
    elif action == "die":
        t = min(1.0, (k / float(max(1, n_frames - 1))) * 1.15)
        loc_y = 0.85 * t

    for r in roots:
        r.scale = (1.0, 1.0, 1.0)
        r.location = (loc_x, loc_y, 0.0)


def render_code_blender(
    code: str,
    only_actions: set[str] | None = None,
    directions: tuple[str, ...] = DIRECTIONS_8,
    samples: int = 16,
    frame_indices: list[int] | None = None,
) -> None:
    """Render raw 256x256 Cel Anime RGBA frames inside Blender for one character/mob."""
    import bpy
    from mathutils import Euler
    from render_modular_blender import (
        _set_frame_at_index,
        apply_materials,
        find_action_range,
        import_clean_gltf,
    )

    spec = PACK_SPECS[code]
    raw_dir: Path = spec["raw_dir"]
    pbr_index = _load_merged_pbr_index()
    extras_idx = _load_merged_extras_index()
    _, action_meta = _load_pack_action_meta(code)

    actions_to_run = [
        (act, action_meta[act][0])
        for act, _, _, _ in ACTION_SPEC
        if not only_actions or act in only_actions
    ]

    t0_all = time.perf_counter()
    total_frames = 0
    for action, n_frames in actions_to_run:
        glb_path = GLB_HD30_DIR / f"{code}_{action}.glb"
        if not glb_path.is_file():
            raise FileNotFoundError(f"Missing HD30 GLB: {glb_path}")

        scene = _setup_cel_anime_scene(RES_PX, samples)
        roots, kept = import_clean_gltf(glb_path)
        apply_materials(kept, code, pbr_index)
        _attach_and_thicken_weapon(code, action, kept, extras_idx)
        n_conv = _apply_cel_anime_materials(code, kept)
        f0, f1 = find_action_range(kept, n_frames)

        indices = (
            [idx for idx in frame_indices if 0 <= idx < n_frames]
            if frame_indices is not None
            else list(range(n_frames))
        )
        t0_act = time.perf_counter()
        for dir_key in directions:
            yaw_deg = DIRECTION_YAW_DEG[dir_key]
            for r in roots:
                r.rotation_euler = Euler((0.0, 0.0, math.radians(yaw_deg)), "XYZ")
            out_dir = raw_dir / action / dir_key
            out_dir.mkdir(parents=True, exist_ok=True)
            if frame_indices is None:
                for old_p in out_dir.glob("f_*.png"):
                    old_p.unlink()
            for k in indices:
                _set_frame_at_index(scene, f0, f1, k, n_frames)
                _apply_mob_pose_framing(code, action, yaw_deg, roots, k, n_frames)
                bpy.context.view_layer.update()
                scene.render.filepath = str(out_dir / f"f_{k:02d}.png")
                bpy.ops.render.render(write_still=True)
                total_frames += 1

        dt = time.perf_counter() - t0_act
        print(
            f"[CEL {code.upper()}] action={action} mats={n_conv} "
            f"frames={len(indices)}x{len(directions)} elapsed={dt:.2f}s"
        )

    dt_all = time.perf_counter() - t0_all
    print(f"[BLENDER DONE] {code}: rendered={total_frames} frames in {dt_all:.2f}s")


def _postprocess_anime_char_frame(raw_png: Path, sobel_thresh: float = 190.0) -> Any:
    """Apply anime_char_post + border safety + RGB bleed for clean LINEAR filtering."""
    from PIL import Image

    from wuxia_pipeline.cel_anime_shaders import anime_char_post

    with Image.open(raw_png) as src_im:
        return anime_char_post(src_im, sobel_thresh=sobel_thresh, border_pad=2, bleed_alpha=True)


def pack_cel_anime_mob(code: str) -> None:
    """Post-process raw frames, pack WebGL-safe sheets, and publish stage + public packs."""
    from PIL import Image

    spec = PACK_SPECS[code]
    pack_id: str = spec["pack_id"]
    raw_dir: Path = spec["raw_dir"]
    display_name, action_meta = _load_pack_action_meta(code)

    stage_dir = STAGE_ROOT / pack_id
    public_dir = PUBLIC_ROOT / pack_id
    for target_root in (stage_dir, public_dir):
        sheets_dir = target_root / "sheets"
        sheets_dir.mkdir(parents=True, exist_ok=True)
        for old_png in sheets_dir.glob("*.png"):
            old_png.unlink()

    actions_manifest: dict[str, Any] = {}
    for action, _, _, _ in ACTION_SPEC:
        n_frames, fps, loop, cols = action_meta[action]
        rows = math.ceil(n_frames / cols)
        sheet_w = cols * RES_PX
        sheet_h = rows * RES_PX
        if sheet_w > 4096 or sheet_h > 4096:
            raise ValueError(f"Sheet exceeds WebGL 4096px bound: {pack_id}/{action} {sheet_w}x{sheet_h}")

        dirs_manifest: dict[str, Any] = {}
        sobel_thresh = 230.0 if code == "za001" else 190.0
        for dir_key in DIRECTIONS_8:
            sheet_im = Image.new("RGBA", (sheet_w, sheet_h), (0, 0, 0, 0))
            for k in range(n_frames):
                raw_p = raw_dir / action / dir_key / f"f_{k:02d}.png"
                if not raw_p.is_file():
                    raise FileNotFoundError(f"Missing raw Cel Anime frame: {raw_p}")
                frame_im = _postprocess_anime_char_frame(raw_p, sobel_thresh=sobel_thresh)
                gx = (k % cols) * RES_PX
                gy = (k // cols) * RES_PX
                sheet_im.paste(frame_im, (gx, gy))

            rel_path = f"sheets/{action}_{dir_key}_composite.png"
            stage_out = stage_dir / rel_path
            pub_out = public_dir / rel_path
            sheet_im.save(stage_out, optimize=True)
            shutil.copy2(stage_out, pub_out)
            dirs_manifest[dir_key] = {"composite": rel_path}

        actions_manifest[action] = {
            "fps": fps,
            "loop": loop,
            "frameCount": n_frames,
            "directions": dirs_manifest,
        }
        print(f"[PACK {pack_id}] {action:<7s} {n_frames:>2d}f @{fps:>2d}fps -> {sheet_w}x{sheet_h} (8 dirs)")

    manifest = {
        "schemaVersion": "1.0.0-wuxia-sprite",
        "packId": pack_id,
        "displayName": display_name,
        "characterCode": code,
        "cellSize": RES_PX,
        "displayScale": 0.5,
        "filterMode": "LINEAR",
        "footPivot": {"x": 0.5, "y": 0.8582},
        "defaultAction": "idle",
        "defaultDirection": "south-east",
        "actions": actions_manifest,
    }
    man_text = json.dumps(manifest, indent=2) + "\n"
    (stage_dir / "manifest.json").write_text(man_text, encoding="utf-8")
    (public_dir / "manifest.json").write_text(man_text, encoding="utf-8")
    print(f"[PUBLISHED] {pack_id} -> stage + public")


def _extract_sheet_frame(pack_dir: Path, manifest: dict[str, Any], action: str, dir_key: str, frame_idx: int) -> Any:
    from PIL import Image

    cell = int(manifest["cellSize"])
    act = manifest["actions"][action]
    sheet_p = pack_dir / act["directions"][dir_key]["composite"]
    with Image.open(sheet_p) as sh:
        sh_rgba = sh.convert("RGBA")
        cols = max(1, sh_rgba.width // cell)
        idx = max(0, min(int(act["frameCount"]) - 1, frame_idx))
        gx = (idx % cols) * cell
        gy = (idx // cols) * cell
        return sh_rgba.crop((gx, gy, gx + cell, gy + cell))


def build_contact_proof_sheet(out_path: Path | None = None) -> Path:
    """Compose wave1_cel_chars_2.png inspecting bc003, za001, and bb025 (idle + attack)."""
    from PIL import Image, ImageDraw, ImageFilter
    from wuxia_pipeline.level_b_core import load_font

    out_p = out_path or (PREVIEWS_DIR / "wave1_cel_chars_2.png")
    out_p.parent.mkdir(parents=True, exist_ok=True)

    # Columns: (action, direction, frame_idx, label)
    cols_spec: tuple[tuple[str, str, int, str], ...] = (
        ("idle", "south-east", 0, "idle SE"),
        ("idle", "south", 0, "idle S"),
        ("idle", "east", 0, "idle E"),
        ("idle", "north-west", 0, "idle NW"),
        ("attack", "south-east", 11, "attack SE (peak)"),
        ("attack", "east", 11, "attack E (peak)"),
        ("attack", "north-west", 11, "attack NW (peak)"),
        ("rest", "south", 8, "rest S"),
    )
    rows_spec: tuple[tuple[str, str], ...] = (
        ("bc003", "mob_son_tac_bc003 (wp3001a)"),
        ("za001", "mob_moc_nhan_za001 (Carved Wood)"),
        ("bb025", "boss_tam_ma_tong_su (bb025 + wp2013a)"),
    )

    cell = 256
    pad = 14
    head_h = 56
    row_lbl_h = 24
    col_lbl_h = 22
    w = pad + len(cols_spec) * (cell + pad)
    h = head_h + len(rows_spec) * (row_lbl_h + cell + col_lbl_h + pad) + pad

    board = Image.new("RGB", (w, h), (30, 33, 38))
    draw = ImageDraw.Draw(board)
    f_title = load_font(20)
    f_row = load_font(15)
    f_col = load_font(13)
    draw.text(
        (pad, 16),
        "WAVE 1 CEL ANIME - Mobs & Boss (256x256 HiDPI, displayScale 0.5, LINEAR)",
        fill=(244, 232, 206),
        font=f_title,
    )

    foot_y = int(round(cell * 0.8582))
    sh_path = REPO_ROOT / "public" / "assets" / "maps" / "thanh_phong_thon" / "actor_contact_shadow.png"
    shadow_im = Image.open(sh_path).convert("RGBA") if sh_path.is_file() else None

    for ri, (code, row_title) in enumerate(rows_spec):
        pack_id = PACK_SPECS[code]["pack_id"]
        pack_dir = PUBLIC_ROOT / pack_id
        manifest = json.loads((pack_dir / "manifest.json").read_text(encoding="utf-8"))
        ry = head_h + ri * (row_lbl_h + cell + col_lbl_h + pad)
        draw.text((pad, ry), row_title, fill=(240, 210, 148), font=f_row)
        cy = ry + row_lbl_h

        for ci, (act, dkey, fidx, ctitle) in enumerate(cols_spec):
            cx = pad + ci * (cell + pad)
            # Alternate warm meadow green and warm stone tile backgrounds to verify outline contrast.
            bg_col = (122, 152, 92) if ci % 2 == 0 else (162, 148, 126)
            tile = Image.new("RGBA", (cell, cell), (*bg_col, 255))
            if shadow_im is not None:
                tile.alpha_composite(shadow_im, (cell // 2 - shadow_im.width // 2, foot_y - shadow_im.height // 2))
            else:
                sh = Image.new("L", (cell, cell), 0)
                ImageDraw.Draw(sh).ellipse([cell // 2 - 36, foot_y - 10, cell // 2 + 36, foot_y + 10], fill=82)
                sh = sh.filter(ImageFilter.GaussianBlur(3))
                tile.paste(Image.new("RGB", (cell, cell), (44, 38, 66)), (0, 0), sh)

            frame_im = _extract_sheet_frame(pack_dir, manifest, act, dkey, fidx)
            tile.alpha_composite(frame_im, (0, 0))
            board.paste(tile.convert("RGB"), (cx, cy))
            draw.rectangle([cx - 1, cy - 1, cx + cell, cy + cell], outline=(76, 84, 96))
            draw.text((cx + 4, cy + cell + 4), f"{code} | {ctitle}", fill=(224, 218, 204), font=f_col)

    board.save(out_p, optimize=True)
    print(f"[PROOF SHEET] Saved {out_p} ({board.size[0]}x{board.size[1]})")
    return out_p


def verify_published_packs(codes: list[str]) -> None:
    """Verify manifest parity, file presence, non-empty frames, and <= 4096px WebGL bounds."""
    from PIL import Image

    for code in codes:
        pack_id = PACK_SPECS[code]["pack_id"]
        for label, root in (("stage", STAGE_ROOT), ("public", PUBLIC_ROOT)):
            pack_dir = root / pack_id
            man = json.loads((pack_dir / "manifest.json").read_text(encoding="utf-8"))
            assert man["schemaVersion"] == "1.0.0-wuxia-sprite", f"{pack_id}: bad schemaVersion"
            assert man["cellSize"] == 256, f"{pack_id}: cellSize != 256"
            assert man["displayScale"] == 0.5, f"{pack_id}: displayScale != 0.5"
            assert man["filterMode"] == "LINEAR", f"{pack_id}: filterMode != LINEAR"
            assert man["footPivot"] == {"x": 0.5, "y": 0.8582}, f"{pack_id}: bad footPivot"
            assert "meditate" not in man["actions"], f"{pack_id}: forbidden meditate pose"
            max_w = 0
            max_h = 0
            for act_name, _, _, cols in ACTION_SPEC:
                assert act_name in man["actions"], f"{pack_id}: missing {act_name}"
                act_def = man["actions"][act_name]
                fc = int(act_def["frameCount"])
                rows = math.ceil(fc / cols)
                exp_size = (cols * RES_PX, rows * RES_PX)
                max_w = max(max_w, exp_size[0])
                max_h = max(max_h, exp_size[1])
                assert exp_size[0] <= 4096 and exp_size[1] <= 4096, f"{pack_id}/{act_name}: {exp_size} > 4096"
                for dkey in DIRECTIONS_8:
                    rel = act_def["directions"][dkey]["composite"]
                    sp_p = pack_dir / rel
                    assert sp_p.is_file(), f"{label} {pack_id}: missing {sp_p}"
                    with Image.open(sp_p) as im:
                        assert im.size == exp_size, f"{label} {pack_id}/{rel}: {im.size} != {exp_size}"
                        arr = np.asarray(im.convert("RGBA"))
                    for k in range(fc):
                        gx = (k % cols) * RES_PX
                        gy = (k // cols) * RES_PX
                        alpha = arr[gy : gy + RES_PX, gx : gx + RES_PX, 3]
                        uniq = set(np.unique(alpha).tolist())
                        assert uniq == {0, 255}, f"{label} {pack_id}/{rel}#f{k}: alpha={sorted(uniq)}"
                        assert (
                            alpha[0, :].max() == 0
                            and alpha[-1, :].max() == 0
                            and alpha[:, 0].max() == 0
                            and alpha[:, -1].max() == 0
                        ), f"{label} {pack_id}/{rel}#f{k}: border clip"
            print(
                f"[VERIFY PASS] {label:<6s} {pack_id} "
                f"(56/56 sheets, max={max_w}x{max_h} <= 4096, manifest valid)"
            )


def _verify_raw_outputs_on_disk(code: str, actions: list[str], directions: tuple[str, ...]) -> None:
    """Confirm all expected raw PNGs exist and are readable (handles Blender 5.2 exit code 1)."""
    from PIL import Image

    spec = PACK_SPECS[code]
    raw_dir: Path = spec["raw_dir"]
    _, action_meta = _load_pack_action_meta(code)
    total = 0
    for act in actions:
        n_frames = action_meta[act][0]
        for dkey in directions:
            for k in range(n_frames):
                fp = raw_dir / act / dkey / f"f_{k:02d}.png"
                if not fp.is_file() or fp.stat().st_size == 0:
                    raise RuntimeError(f"Missing or empty raw frame after Blender render: {fp}")
                total += 1
    # Spot-check first and last file integrity with PIL.
    first_act = actions[0]
    first_p = raw_dir / first_act / directions[0] / "f_00.png"
    with Image.open(first_p) as test_im:
        if test_im.size != (RES_PX, RES_PX):
            raise RuntimeError(f"Unexpected frame resolution in {first_p}: {test_im.size}")
    print(f"[RAW CHECK OK] {code}: verified {total} PNGs on disk")


def orchestrate(codes: list[str], actions: list[str] | None, directions_spec: str, samples: int) -> None:
    """Run Blender 5.2 renders per code (tolerating Blender exit 1), postpack, and proof."""
    if not BLENDER_EXE.is_file():
        raise FileNotFoundError(f"Blender 5.2 executable not found: {BLENDER_EXE}")

    dirs = resolve_directions(directions_spec)
    acts = actions or [a for a, _, _, _ in ACTION_SPEC]

    for code in codes:
        cmd = [
            str(BLENDER_EXE),
            "-b",
            "-P",
            str(Path(__file__).resolve()),
            "--",
            "--render-only",
            "--codes",
            code,
            "--directions",
            directions_spec,
            "--samples",
            str(samples),
        ]
        if actions:
            cmd.extend(["--actions", ",".join(acts)])
        print(f"\n[LAUNCH BLENDER] {code} actions={','.join(acts)} ...")
        proc = subprocess.run(cmd, check=False)
        if proc.returncode not in (0, 1):
            raise RuntimeError(f"Blender failed unexpectedly ({proc.returncode}) on {code}")
        _verify_raw_outputs_on_disk(code, acts, dirs)

        pack_cel_anime_mob(code)

    verify_published_packs(codes)
    build_contact_proof_sheet()


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description="Cel Anime 256x256 renderer and packer for Wave 1 mobs and boss.")
    parser.add_argument("--codes", default="bc003,za001,bb025", help="Comma-separated codes: bc003,za001,bb025")
    parser.add_argument("--actions", default=None, help="Optional comma-separated actions")
    parser.add_argument("--directions", default="all", help="all, south-east, or comma-separated directions")
    parser.add_argument("--samples", type=int, default=16, help="EEVEE TAA render samples")
    parser.add_argument("--frame-indices", default=None, help="Optional comma-separated frame indices for smoke tests")
    parser.add_argument("--render-only", action="store_true", help="Run inside Blender to render raw RGBA frames")
    parser.add_argument("--postpack", action="store_true", help="Run post-process, pack, publish, and verify")
    parser.add_argument("--proof-only", action="store_true", help="Rebuild contact proof sheet from published packs")
    parser.add_argument("--orchestrate", action="store_true", help="Launch Blender 5.2, postpack, verify, and proof")
    args = parser.parse_args(argv)

    codes = [c.strip().lower() for c in args.codes.split(",") if c.strip()]
    for c in codes:
        if c not in PACK_SPECS:
            raise ValueError(f"Unsupported character code '{c}'. Expected one of {tuple(PACK_SPECS.keys())}")

    only_actions = (
        [a.strip().lower() for a in args.actions.split(",") if a.strip()]
        if args.actions
        else None
    )
    frame_indices = (
        [int(x.strip()) for x in args.frame_indices.split(",") if x.strip()]
        if args.frame_indices
        else None
    )

    if args.proof_only:
        build_contact_proof_sheet()
        return

    if args.postpack:
        for c in codes:
            pack_cel_anime_mob(c)
        verify_published_packs(codes)
        build_contact_proof_sheet()
        return

    if args.orchestrate:
        orchestrate(codes, only_actions, args.directions, args.samples)
        return

    # Direct execution inside Blender (-b -P render_cel_anime_mobs.py -- ...).
    dirs = resolve_directions(args.directions)
    act_set = set(only_actions) if only_actions else None
    for c in codes:
        render_code_blender(
            code=c,
            only_actions=act_set,
            directions=dirs,
            samples=args.samples,
            frame_indices=frame_indices,
        )
    print("CEL_ANIME_MOBS_RENDER_DONE")


if __name__ == "__main__":
    main()
