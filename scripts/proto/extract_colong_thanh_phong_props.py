#!/usr/bin/env python3
"""Extract, 18C-harmonize, pack, audit, and render Co Long village 3D props (tp_* prefix)."""

from __future__ import annotations

import argparse
import json
import os
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import extract_colong_foothill_props as base  # noqa: E402

KIT_DIR = base.KIT_DIR
MESH_DIR = base.MESH_DIR
TEX_DIR = base.TEX_DIR
MANIFEST_PATH = base.MANIFEST_PATH
DEFAULT_SHEET_OUT = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\scratch\thanh_phong_colong_contact_sheet.png"
)

STALE_TP_MESHES = ("tp_village_cottage_b.glb", "tp_village_inn.glb", "tp_wood_fence.glb")
STALE_TP_TEXTURES = (
    "tp_timber_house.png",
    "tp_inn_windows.png",
    "tp_inn_windows_emissive.png",
    "tp_fence_s.png",
)

TEXTURE_SPECS: Dict[str, base.TextureSpec] = {
    "tp_wood_wall.png": base.TextureSpec(
        out_name="tp_wood_wall.png",
        src_tex="wood_wall_01a-j_Albedo",
        size=128,
        max_colors=44,
        shadow_lift=24,
        sat_boost=1.08,
        color_tint=(1.04, 1.00, 0.94),
        emissive_src="wood_wall_01a-j_E",
        emissive_tint=(1.0, 0.80, 0.46),
        emissive_out="tp_wood_wall_emissive.png",
        emissive_threshold=22,
    ),
    "tp_wood_fence_mat.png": base.TextureSpec(
        out_name="tp_wood_fence_mat.png",
        src_tex="T_Wood_fence_BC",
        size=128,
        max_colors=40,
        shadow_lift=24,
        color_tint=(1.03, 1.00, 0.95),
    ),
    "tp_roof_hay.png": base.TextureSpec(
        out_name="tp_roof_hay.png",
        src_tex="roof_hay_S_01_Albedo",
        size=128,
        max_colors=44,
        shadow_lift=24,
        sat_boost=1.10,
        color_tint=(1.04, 1.01, 0.94),
    ),
    "tp_wood_planks.png": base.TextureSpec(
        out_name="tp_wood_planks.png",
        src_tex="wood_tiled_02_a",
        size=128,
        max_colors=40,
        shadow_lift=24,
        color_tint=(1.03, 1.00, 0.94),
    ),
    "tp_village_shed.png": base.TextureSpec(
        out_name="tp_village_shed.png",
        src_tex="03 Object_shed_B_Albedo",
        size=128,
        max_colors=44,
        shadow_lift=24,
        sat_boost=1.06,
        color_tint=(1.04, 1.01, 0.95),
    ),
    "tp_village_shed_roof.png": base.TextureSpec(
        out_name="tp_village_shed_roof.png",
        src_tex="03 Object_shed_roof_Albedo",
        size=128,
        max_colors=44,
        shadow_lift=24,
        sat_boost=1.08,
        color_tint=(1.03, 1.00, 0.95),
    ),
    "tp_stone_well.png": base.TextureSpec(
        out_name="tp_stone_well.png",
        src_tex="03 Object_well_01_Albedo",
        size=256,
        max_colors=44,
        shadow_lift=24,
        sat_boost=1.08,
        color_tint=(1.02, 1.01, 0.97),
    ),
    "tp_haystack.png": base.TextureSpec(
        out_name="tp_haystack.png",
        src_tex="hay_S_01_Albedo",
        size=128,
        max_colors=40,
        shadow_lift=24,
        sat_boost=1.12,
        color_tint=(1.06, 1.02, 0.90),
    ),
}

PROP_SPECS: Tuple[base.PropSpec, ...] = (
    base.PropSpec(
        name="tp_village_cottage_a.glb",
        category="building",
        parts=(
            base.PartRef(
                "house_S_26",
                bundle="scene",
                mat_overrides=("tp_wood_wall.png", "tp_wood_fence_mat.png", "tp_roof_hay.png", "tp_wood_planks.png"),
            ),
        ),
        materials=("tp_wood_wall.png", "tp_wood_fence_mat.png", "tp_roof_hay.png", "tp_wood_planks.png"),
        scale=0.80,
        target_tris=1250,
    ),
    base.PropSpec(
        name="tp_village_shed.glb",
        category="building",
        parts=(
            base.PartRef(
                "03 Object_shed_01",
                bundle="scene",
                mat_overrides=("tp_village_shed.png", "tp_village_shed_roof.png"),
            ),
        ),
        materials=("tp_village_shed.png", "tp_village_shed_roof.png"),
        scale=0.86,
        target_tris=900,
        double_sided_materials=("tp_village_shed_roof.png",),
    ),
    base.PropSpec(
        name="tp_stone_well.glb",
        category="prop_or_flora",
        parts=(
            base.PartRef("03 Object_well_01_00", bundle="scene", mat_overrides=("tp_stone_well.png",)),
            base.PartRef("03 Object_well_01_01", bundle="scene", mat_overrides=("tp_stone_well.png",)),
            base.PartRef("03 Object_well_01_02", bundle="scene", mat_overrides=("tp_stone_well.png",)),
        ),
        materials=("tp_stone_well.png",),
        scale=1.28,
        target_tris=1350,
    ),
    base.PropSpec(
        name="tp_haystack.glb",
        category="prop_or_flora",
        parts=(
            base.PartRef("hay_S_03", bundle="scene", mat_overrides=("tp_haystack.png",)),
        ),
        materials=("tp_haystack.png",),
        scale=1.45,
        target_tris=332,
    ),
)


def _bind_base_specs() -> None:
    base.TEXTURE_SPECS = TEXTURE_SPECS
    base.PROP_SPECS = PROP_SPECS


def _run_stage1_village_extract(bundles_dir: Path, cache_dir: Path, force: bool = False) -> Dict[str, Any]:
    raw_manifest_path = cache_dir / "raw_manifest.json"
    if raw_manifest_path.exists() and not force:
        cached = json.loads(raw_manifest_path.read_text(encoding="utf-8"))
        wanted_m = {pr.mesh_name for ps in PROP_SPECS for pr in ps.parts}
        wanted_t = {ts.src_tex for ts in TEXTURE_SPECS.values()} | {
            ts.emissive_src for ts in TEXTURE_SPECS.values() if ts.emissive_src
        }
        have_m = {v["name"] for v in cached.get("meshes", {}).values()}
        have_t = set(cached.get("textures", {}).keys())
        if wanted_m <= have_m and wanted_t <= have_t:
            return cached

    base._ensure_unitypy_importable()
    import UnityPy

    raw_tex_dir = cache_dir / "textures"
    raw_mesh_dir = cache_dir / "meshes"
    raw_tex_dir.mkdir(parents=True, exist_ok=True)
    raw_mesh_dir.mkdir(parents=True, exist_ok=True)

    wanted_textures = {ts.src_tex for ts in TEXTURE_SPECS.values()} | {
        ts.emissive_src for ts in TEXTURE_SPECS.values() if ts.emissive_src
    }
    wanted_meshes = {pr.mesh_name for ps in PROP_SPECS for pr in ps.parts}

    extracted_textures: Dict[str, str] = {}
    extracted_meshes: Dict[str, Dict[str, Any]] = {}

    bpath = bundles_dir / "scene"
    if not bpath.exists():
        raise FileNotFoundError(f"Missing AssetBundle: {bpath}")
    print("[Stage1] Loading bundle scene...")
    env = UnityPy.load(str(bpath))

    for obj in env.objects:
        otype = obj.type.name
        if otype == "Texture2D":
            nm = obj.peek_name()
            if nm in wanted_textures and nm not in extracted_textures:
                t = base._safe_read(obj)
                if t is not None:
                    img = t.image.convert("RGBA")
                    out_p = raw_tex_dir / f"{nm}.png"
                    img.save(out_p)
                    extracted_textures[nm] = out_p.name
                    print(f"  [tex] {nm} {img.size}")
        elif otype == "Mesh":
            nm = obj.peek_name()
            if nm in wanted_meshes:
                m = base._safe_read(obj)
                if m is None:
                    continue
                tris = base._mesh_tri_count(m)
                slot_key = f"scene::{nm}::{tris}"
                if slot_key not in extracted_meshes:
                    obj_name = f"scene_{nm}_{tris}.obj"
                    (raw_mesh_dir / obj_name).write_text(base._export_obj_text(m), encoding="utf-8")
                    extracted_meshes[slot_key] = {
                        "obj": obj_name,
                        "bundle": "scene",
                        "name": nm,
                        "tris": tris,
                        "subs": len(getattr(m, "m_SubMeshes", [])),
                    }
                    print(f"  [mesh] {nm} tris={tris} subs={len(getattr(m, 'm_SubMeshes', []))}")

    missing_tex = sorted(wanted_textures - set(extracted_textures.keys()))
    if missing_tex:
        raise RuntimeError(f"Missing extracted textures: {missing_tex}")
    missing_meshes = sorted(wanted_meshes - {v["name"] for v in extracted_meshes.values()})
    if missing_meshes:
        raise RuntimeError(f"Missing extracted meshes: {missing_meshes}")

    manifest = {"textures": extracted_textures, "meshes": extracted_meshes, "prefabs": {}}
    raw_manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


def _ground_glb_referenced_min_y(glb_path: Path) -> None:
    """Shift GLB POSITION buffers so strictly referenced polygon minY == 0.0 (zero loose-vertex offset)."""
    raw = glb_path.read_bytes()
    j_len = struct.unpack_from("<I", raw, 12)[0]
    gltf = json.loads(raw[20 : 20 + j_len].decode("utf-8"))
    b_off = 20 + j_len
    b_len = struct.unpack_from("<I", raw, b_off)[0]
    bin_blob = bytearray(raw[b_off + 8 : b_off + 8 + b_len])

    min_y = float("inf")
    pos_accs: List[Tuple[int, int, int]] = []
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            attrs = prim.get("attributes", {})
            if "POSITION" not in attrs:
                continue
            acc_idx = int(attrs["POSITION"])
            acc = gltf["accessors"][acc_idx]
            bv = gltf["bufferViews"][int(acc["bufferView"])]
            pos_off = int(bv.get("byteOffset", 0)) + int(acc.get("byteOffset", 0))
            pos_cnt = int(acc["count"])
            pos_accs.append((acc_idx, pos_off, pos_cnt))

            if "indices" in prim:
                i_acc = gltf["accessors"][int(prim["indices"])]
                i_bv = gltf["bufferViews"][int(i_acc["bufferView"])]
                i_off = int(i_bv.get("byteOffset", 0)) + int(i_acc.get("byteOffset", 0))
                i_cnt = int(i_acc["count"])
                fmt = "<H" if int(i_acc["componentType"]) == 5123 else "<I"
                step = 2 if int(i_acc["componentType"]) == 5123 else 4
                used_vi = {struct.unpack_from(fmt, bin_blob, i_off + k * step)[0] for k in range(i_cnt)}
            else:
                used_vi = set(range(pos_cnt))

            for vi in used_vi:
                vy = struct.unpack_from("<f", bin_blob, pos_off + vi * 12 + 4)[0]
                if vy < min_y:
                    min_y = vy

    if abs(min_y) > 1e-4:
        for acc_idx, pos_off, pos_cnt in pos_accs:
            for vi in range(pos_cnt):
                off = pos_off + vi * 12 + 4
                vy = struct.unpack_from("<f", bin_blob, off)[0] - min_y
                struct.pack_into("<f", bin_blob, off, vy)
            acc = gltf["accessors"][acc_idx]
            if "min" in acc and len(acc["min"]) >= 2:
                acc["min"][1] = round(float(acc["min"][1]) - min_y, 6)
            if "max" in acc and len(acc["max"]) >= 2:
                acc["max"][1] = round(float(acc["max"][1]) - min_y, 6)

        jb = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
        jb += b" " * ((4 - (len(jb) % 4)) % 4)
        bb = bytes(bin_blob) + b"\x00" * ((4 - (len(bin_blob) % 4)) % 4)
        hdr = struct.pack("<3I", 0x46546C67, 2, 12 + 8 + len(jb) + 8 + len(bb))
        glb_path.write_bytes(hdr + struct.pack("<2I", len(jb), 0x4E4F534A) + jb + struct.pack("<2I", len(bb), 0x004E4942) + bb)


def _externalize_tp_glb(raw_glb: Path, out_glb: Path, prop: base.PropSpec) -> None:
    base._externalize_and_compact_glb(raw_glb, out_glb, prop)
    _ground_referenced_min_y = _ground_glb_referenced_min_y
    _ground_referenced_min_y(out_glb)
    data = out_glb.read_bytes()
    j_len = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20 : 20 + j_len].decode("utf-8"))
    b_off = 20 + j_len
    b_len = struct.unpack_from("<I", data, b_off)[0]
    bin_blob = data[b_off + 8 : b_off + 8 + b_len]
    changed = False
    for mat in gltf.get("materials", []):
        if "emissiveFactor" in mat:
            mat["emissiveFactor"] = [1.0, 0.80, 0.46]
            mat.setdefault("extensions", {})["KHR_materials_emissive_strength"] = {"emissiveStrength": 0.92}
            changed = True
    if changed:
        jb = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
        jb += b" " * ((4 - (len(jb) % 4)) % 4)
        bb = bin_blob + b"\x00" * ((4 - (len(bin_blob) % 4)) % 4)
        hdr = struct.pack("<3I", 0x46546C67, 2, 12 + 8 + len(jb) + 8 + len(bb))
        out_glb.write_bytes(hdr + struct.pack("<2I", len(jb), 0x4E4F534A) + jb + struct.pack("<2I", len(bb), 0x004E4942) + bb)


def _cleanup_stale_files_and_manifest(mesh_metrics: List[Dict[str, Any]]) -> None:
    from PIL import Image

    for fname in STALE_TP_MESHES:
        p = MESH_DIR / fname
        if p.exists():
            p.unlink()
    for fname in STALE_TP_TEXTURES:
        p = TEX_DIR / fname
        if p.exists():
            p.unlink()

    mf = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    old_tex = {
        t["name"]: t
        for t in mf.get("textures", [])
        if t.get("name") not in STALE_TP_TEXTURES and (TEX_DIR / str(t.get("name", ""))).exists()
    }
    for ts in TEXTURE_SPECS.values():
        p = TEX_DIR / ts.out_name
        if p.exists():
            im = Image.open(p)
            old_tex[ts.out_name] = {
                "name": ts.out_name,
                "path": f"textures/{ts.out_name}",
                "dims_px": [im.width, im.height],
                "mode": im.mode,
                "category": "atlas",
                "file_kb": round(p.stat().st_size / 1024.0, 2),
                "reusable_12maps": True,
            }
        if ts.emissive_out:
            ep = TEX_DIR / ts.emissive_out
            if ep.exists():
                eim = Image.open(ep)
                old_tex[ts.emissive_out] = {
                    "name": ts.emissive_out,
                    "path": f"textures/{ts.emissive_out}",
                    "dims_px": [eim.width, eim.height],
                    "mode": eim.mode,
                    "category": "emissive",
                    "file_kb": round(ep.stat().st_size / 1024.0, 2),
                    "reusable_12maps": True,
                }

    old_meshes = {
        m["name"]: m
        for m in mf.get("meshes", [])
        if m.get("name") not in STALE_TP_MESHES and (MESH_DIR / str(m.get("name", ""))).exists()
    }
    for mm in mesh_metrics:
        old_meshes[mm["name"]] = {
            "name": mm["name"],
            "path": f"meshes/{mm['name']}",
            "category": mm["category"],
            "tris": mm["tris"],
            "dims_m": mm["dims_m"],
            "minY": 0,
            "file_kb": mm["file_kb"],
            "reusable_12maps": mm["reusable_12maps"],
        }

    mf["textures"] = sorted(old_tex.values(), key=lambda x: x["name"])
    mf["meshes"] = sorted(old_meshes.values(), key=lambda x: x["name"])
    mf["summary"] = {
        "texture_count": len(mf["textures"]),
        "mesh_count": len(mf["meshes"]),
        "total_tris": sum(int(m["tris"]) for m in mf["meshes"]),
        "total_kb": round(
            sum(float(t["file_kb"]) for t in mf["textures"]) + sum(float(m["file_kb"]) for m in mf["meshes"]),
            2,
        ),
    }
    MANIFEST_PATH.write_text(json.dumps(mf, indent=2) + "\n", encoding="utf-8")
    print(f"[Manifest] Updated {MANIFEST_PATH} (textures={mf['summary']['texture_count']}, meshes={mf['summary']['mesh_count']})")


def run_host(args: argparse.Namespace) -> int:
    _bind_base_specs()
    cache_dir = Path(args.cache_dir)
    cache_dir.mkdir(parents=True, exist_ok=True)
    bundles_dir = base.resolve_bundles_dir()
    blender_exe = base.resolve_blender_exe(args.blender)

    raw_manifest = _run_stage1_village_extract(bundles_dir, cache_dir, force=args.force_extract)
    base.run_stage2_textures(cache_dir)

    raw_glb_dir = cache_dir / "raw_glb"
    job_json = cache_dir / "blender_build_job.json"
    res_json = cache_dir / "blender_build_res.json"
    job_props = []
    for ps in PROP_SPECS:
        resolved_parts = []
        for pr in ps.parts:
            resolved_parts.extend(base._resolve_part_obj(pr, raw_manifest))
        job_props.append({
            "name": ps.name,
            "category": ps.category,
            "parts": resolved_parts,
            "scale": ps.scale,
            "rot_euler_deg": list(ps.rot_euler_deg),
            "target_tris": ps.target_tris,
            "reusable_12maps": ps.reusable_12maps,
        })
    job_json.write_text(json.dumps({
        "raw_mesh_dir": str(cache_dir / "meshes"),
        "raw_glb_dir": str(raw_glb_dir),
        "tex_dir": str(TEX_DIR),
        "result_json": str(res_json),
        "props": job_props,
    }, indent=2), encoding="utf-8")

    subprocess.run(
        [str(blender_exe), "-b", "--python-exit-code", "1", "-P", str(Path(__file__).resolve()), "--", "--blender-worker", str(job_json)],
        check=True,
    )

    built_results = json.loads(res_json.read_text(encoding="utf-8"))
    spec_by_name = {ps.name: ps for ps in PROP_SPECS}
    for mm in built_results:
        _externalize_tp_glb(raw_glb_dir / mm["name"], MESH_DIR / mm["name"], spec_by_name[mm["name"]])
        mm["file_kb"] = round((MESH_DIR / mm["name"]).stat().st_size / 1024.0, 2)

    _cleanup_stale_files_and_manifest(built_results)
    audits, failures = base.audit_all_props(built_results)

    tile_dir = cache_dir / "tiles"
    sheet_cfg = cache_dir / "render_sheet_cfg.json"
    render_glbs = [str(MESH_DIR / a["name"]) for a in audits]
    ds_map = {ps.name: list(ps.double_sided_materials) for ps in PROP_SPECS}
    sheet_cfg.write_text(json.dumps({"tile_dir": str(tile_dir), "glb_paths": render_glbs, "double_sided_by_prop": ds_map}, indent=2), encoding="utf-8")
    subprocess.run(
        [str(blender_exe), "-b", "--python-exit-code", "1", "-P", str(Path(__file__).resolve()), "--", "--render-sheet", str(sheet_cfg)],
        check=True,
    )
    base.compose_contact_sheet(tile_dir, audits, Path(args.sheet_out))
    print(f"[Done] Extracted={len(audits)} Failures={failures}")
    return 1 if failures > 0 else 0


def main() -> int:
    _bind_base_specs()
    argv = sys.argv[1:]
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    ap = argparse.ArgumentParser(description="Extract and harmonize Co Long village 3D props.")
    ap.add_argument("--blender-worker", type=str, default=None)
    ap.add_argument("--render-sheet", type=str, default=None)
    ap.add_argument("--cache-dir", type=str, default=str(Path(tempfile.gettempdir()) / "hkh_tp_colong_cache"))
    ap.add_argument("--sheet-out", type=str, default=str(DEFAULT_SHEET_OUT))
    ap.add_argument("--blender", type=str, default=None)
    ap.add_argument("--force-extract", action="store_true")
    args = ap.parse_args(argv)
    if args.blender_worker:
        base.run_blender_build_worker(Path(args.blender_worker))
        return 0
    if args.render_sheet:
        base.run_blender_render_sheet_worker(Path(args.render_sheet))
        return 0
    return run_host(args)


if __name__ == "__main__":
    raise SystemExit(main())
