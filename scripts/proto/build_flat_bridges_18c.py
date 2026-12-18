#!/usr/bin/env python3
"""
Builds 2 clean, dead-flat DTD-style bridge GLBs for core_song_ming:
  - cm_flat_stone_bridge.glb (for town_lac_duong stone canal bridges)
  - cm_flat_plank_bridge.glb (for road_so_cap_giang_nam, thanh_phong_thon, foot_vo_dang)

Design contract:
  - Minimal dead-flat Du Tien Dao profile: zero tall posts, zero ropes, zero ornate arch.
  - Local bounds: X in [-3.40, +3.40], Y in [0.00, 0.90/0.86], Z in [-1.65, +1.65].
    When placed at BRIDGE_WY = -0.78 / -0.76, walking deck sits flush at world Y = +0.04m
    (dry above -0.22m water) while piers/abutments submerge solidly below waterline.
  - 100% externalized PNG textures in ../textures/, 0 BLEND materials, 12-65 t/m median TPM.
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

REPO_ROOT = Path(__file__).resolve().parents[2]
BRAIN_ARTIFACTS_DIR = Path(r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872")
KIT_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "original_kits" / "core_song_ming"
TEX_DIR = KIT_DIR / "textures"
MESH_DIR = KIT_DIR / "meshes"
MANIFEST_PATH = KIT_DIR / "kit_manifest.json"
DEFAULT_SHEET_OUT = BRAIN_ARTIFACTS_DIR / "scratch" / "beta_flat_bridges_sheet.png"
DEFAULT_BLENDER = Path(r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe")

# Upper 8-plank strip inside dtd_plank_wood.png (256x256, Blender V=1 top)
UV_PLANK_BAND = (0.02, 0.34, 0.98, 0.98)
UV_SINGLE_PLANK_A = (0.02, 0.76, 0.98, 0.86)
UV_SINGLE_PLANK_B = (0.02, 0.64, 0.98, 0.74)
UV_SINGLE_PLANK_C = (0.02, 0.52, 0.98, 0.62)
UV_SINGLE_PLANK_D = (0.02, 0.39, 0.98, 0.49)
UV_WALNUT_TIMBER = (0.02, 0.52, 0.48, 0.74)

BRIDGE_SPECS: Dict[str, Dict[str, Any]] = {
    "cm_flat_stone_bridge.glb": {"category": "bridge", "reusable_12maps": True},
    "cm_flat_plank_bridge.glb": {"category": "bridge", "reusable_12maps": True},
}


def resolve_blender_exe(cli_arg: Optional[str] = None) -> Path:
    if cli_arg:
        return Path(cli_arg)
    if DEFAULT_BLENDER.exists():
        return DEFAULT_BLENDER
    which_bl = shutil.which("blender")
    if which_bl:
        return Path(which_bl)
    raise FileNotFoundError("Blender 5.2 executable not found")


def run_blender_bridge_worker(out_info_json: Path) -> None:
    import bpy
    import bmesh

    def clear() -> None:
        bpy.ops.wm.read_factory_settings(use_empty=True)

    def make_mat(name: str, tex_name: str, roughness: float = 0.88) -> bpy.types.Material:
        m = bpy.data.materials.new(name=name)
        m.use_nodes = True
        m.use_backface_culling = True
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Roughness"].default_value = roughness
        tex = nt.nodes.new("ShaderNodeTexImage")
        img = bpy.data.images.load(str(TEX_DIR / tex_name), check_existing=True)
        img.name = Path(tex_name).stem
        tex.image = img
        tex.interpolation = "Closest"
        tex.extension = "REPEAT"
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return m

    def _externalize_glb(src_glb: Path, dst_glb: Path) -> None:
        raw = src_glb.read_bytes()
        j_len = struct.unpack_from("<I", raw, 12)[0]
        gltf = json.loads(raw[20 : 20 + j_len].decode("utf-8"))
        b_off = 20 + j_len
        b_len = struct.unpack_from("<I", raw, b_off)[0]
        old_bin = raw[b_off + 8 : b_off + 8 + b_len]

        img_bvs = {img["bufferView"] for img in gltf.get("images", []) if "bufferView" in img}
        old_bvs = gltf.get("bufferViews", [])
        bv_remap: Dict[int, int] = {}
        kept_bvs: List[Dict[str, Any]] = []
        new_bin_parts: List[bytes] = []
        cursor = 0
        for idx, bv in enumerate(old_bvs):
            if idx in img_bvs:
                continue
            st = bv.get("byteOffset", 0)
            ln = bv["byteLength"]
            ch = old_bin[st : st + ln]
            pad = (4 - (len(ch) % 4)) % 4
            nbv = dict(bv)
            nbv["byteOffset"] = cursor
            nbv["byteLength"] = ln
            bv_remap[idx] = len(kept_bvs)
            kept_bvs.append(nbv)
            new_bin_parts.append(ch + b"\x00" * pad)
            cursor += ln + pad

        for acc in gltf.get("accessors", []):
            if "bufferView" in acc:
                acc["bufferView"] = bv_remap[acc["bufferView"]]
        gltf["bufferViews"] = kept_bvs
        new_bin = b"".join(new_bin_parts) or b"\x00\x00\x00\x00"
        gltf["buffers"] = [{"byteLength": len(new_bin)}]

        for img in gltf.get("images", []):
            img.pop("bufferView", None)
            img.pop("mimeType", None)
            nm = str(img.get("name", ""))
            fname = nm if nm.endswith(".png") else f"{nm}.png"
            img["uri"] = f"../textures/{fname}"

        for mat in gltf.get("materials", []):
            mat.setdefault("pbrMetallicRoughness", {})["metallicFactor"] = 0.0
            if mat.get("alphaMode") == "BLEND":
                mat["alphaMode"] = "OPAQUE"
        for tex_entry in gltf.get("textures", []):
            tex_entry["sampler"] = 0
        gltf["samplers"] = [{"magFilter": 9728, "minFilter": 9984, "wrapS": 10497, "wrapT": 10497}]

        jb = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
        jb += b" " * ((4 - (len(jb) % 4)) % 4)
        bb = new_bin + b"\x00" * ((4 - (len(new_bin) % 4)) % 4)
        hdr = struct.pack("<3I", 0x46546C67, 2, 12 + 8 + len(jb) + 8 + len(bb))
        dst_glb.parent.mkdir(parents=True, exist_ok=True)
        dst_glb.write_bytes(hdr + struct.pack("<2I", len(jb), 0x4E4F534A) + jb + struct.pack("<2I", len(bb), 0x004E4942) + bb)

    class BridgeBuilder:
        def __init__(self, mats: Sequence[Tuple[str, bpy.types.Material, int]]) -> None:
            self.bm = bmesh.new()
            self.uv = self.bm.loops.layers.uv.new("UVMap")
            self.mats = [m for _, m, _ in mats]
            self.key_idx = {k: i for i, (k, _, _) in enumerate(mats)}
            self.tex_sizes = {k: sz for k, _, sz in mats}

        def quad(self, pts: Sequence[Tuple[float, float, float]], uvs: Sequence[Tuple[float, float]], mkey: str) -> None:
            verts = [self.bm.verts.new(p) for p in pts]
            try:
                f = self.bm.faces.new(verts)
            except ValueError:
                return
            f.material_index = self.key_idx[mkey]
            f.smooth = False
            for loop, uv in zip(f.loops, uvs):
                loop[self.uv].uv = uv

        def tiled_box(
            self,
            cx: float,
            cy: float,
            z0: float,
            sx: float,
            sy: float,
            sz: float,
            mkey: str,
            uv_rect: Tuple[float, float, float, float],
            *,
            target_tpm: float = 40.0,
            swap_top_uv: bool = False,
        ) -> None:
            """Builds an axis-aligned box with uniform world-scale pixel-art UV density."""
            hx, hy = sx * 0.5, sy * 0.5
            z1 = z0 + sz
            c = [
                (cx - hx, cy - hy, z0), (cx + hx, cy - hy, z0),
                (cx + hx, cy + hy, z0), (cx - hx, cy + hy, z0),
                (cx - hx, cy - hy, z1), (cx + hx, cy - hy, z1),
                (cx + hx, cy + hy, z1), (cx - hx, cy + hy, z1),
            ]
            u0, v0, u1, v1 = uv_rect
            du, dv = u1 - u0, v1 - v0
            uv_per_m = target_tpm / float(self.tex_sizes[mkey])
            for idx, wl, hl, is_top in (
                ((3, 2, 1, 0), sx, sy, True),
                ((4, 5, 6, 7), sx, sy, True),
                ((0, 1, 5, 4), sx, sz, False),
                ((2, 3, 7, 6), sx, sz, False),
                ((1, 2, 6, 5), sy, sz, False),
                ((3, 0, 4, 7), sy, sz, False),
            ):
                if is_top and swap_top_uv:
                    rw = hl * uv_per_m
                    rh = wl * uv_per_m
                else:
                    rw = wl * uv_per_m
                    rh = hl * uv_per_m
                nx = max(1, int(math.ceil(rw / du)))
                ny = max(1, int(math.ceil(rh / dv)))
                seg_u = min(du, rw / nx)
                seg_v = min(dv, rh / ny)
                p_bl, p_br, p_tr, p_tl = c[idx[0]], c[idx[1]], c[idx[2]], c[idx[3]]
                for ix in range(nx):
                    ax0, ax1 = ix / nx, (ix + 1) / nx
                    for iy in range(ny):
                        ay0, ay1 = iy / ny, (iy + 1) / ny

                        def lerp(ax: float, ay: float) -> Tuple[float, float, float]:
                            bx = p_bl[0] * (1 - ax) + p_br[0] * ax
                            by = p_bl[1] * (1 - ax) + p_br[1] * ax
                            bz = p_bl[2] * (1 - ax) + p_br[2] * ax
                            tx = p_tl[0] * (1 - ax) + p_tr[0] * ax
                            ty = p_tl[1] * (1 - ax) + p_tr[1] * ax
                            tz = p_tl[2] * (1 - ax) + p_tr[2] * ax
                            return (bx * (1 - ay) + tx * ay, by * (1 - ay) + ty * ay, bz * (1 - ay) + tz * ay)

                        if is_top and swap_top_uv:
                            uvs = [(u0, v0), (u0, v0 + seg_v), (u0 + seg_u, v0 + seg_v), (u0 + seg_u, v0)]
                        else:
                            uvs = [(u0, v0), (u0 + seg_u, v0), (u0 + seg_u, v0 + seg_v), (u0, v0 + seg_v)]
                        self.quad([lerp(ax0, ay0), lerp(ax1, ay0), lerp(ax1, ay1), lerp(ax0, ay1)], uvs, mkey)

        def export_glb(self, name: str) -> Dict[str, Any]:
            bmesh.ops.triangulate(self.bm, faces=self.bm.faces[:])
            xs = [v.co.x for v in self.bm.verts]
            ys = [v.co.y for v in self.bm.verts]
            zs = [v.co.z for v in self.bm.verts]
            cx = 0.5 * (min(xs) + max(xs))
            cy = 0.5 * (min(ys) + max(ys))
            mz = min(zs)
            for v in self.bm.verts:
                v.co.x -= cx
                v.co.y -= cy
                v.co.z -= mz

            mesh = bpy.data.meshes.new(name.replace(".glb", ""))
            self.bm.to_mesh(mesh)
            self.bm.free()
            for mat in self.mats:
                mesh.materials.append(mat)
            ob = bpy.data.objects.new(name.replace(".glb", ""), mesh)
            bpy.context.collection.objects.link(ob)

            bpy.ops.object.select_all(action="DESELECT")
            ob.select_set(True)
            bpy.context.view_layer.objects.active = ob

            out_path = MESH_DIR / name
            tmp_path = out_path.with_suffix(".raw.glb")
            bpy.ops.export_scene.gltf(
                filepath=str(tmp_path),
                use_selection=True,
                export_format="GLB",
                export_texcoords=True,
                export_normals=True,
                export_materials="EXPORT",
                export_yup=True,
                export_apply=True,
            )
            _externalize_glb(tmp_path, out_path)
            tmp_path.unlink(missing_ok=True)

            xs2 = [v.co.x for v in ob.data.vertices]
            ys2 = [v.co.y for v in ob.data.vertices]
            zs2 = [v.co.z for v in ob.data.vertices]
            return {
                "name": name,
                "category": BRIDGE_SPECS[name]["category"],
                "reusable_12maps": BRIDGE_SPECS[name]["reusable_12maps"],
                "tris": len(ob.data.polygons),
                "dims_m": [round(max(xs2) - min(xs2), 3), round(max(zs2) - min(zs2), 3), round(max(ys2) - min(ys2), 3)],
                "file_kb": round(out_path.stat().st_size / 1024.0, 2),
            }

    results: List[Dict[str, Any]] = []

    # 1. cm_flat_stone_bridge.glb (6.80 x 3.30 x 0.90 m simple DTD-style flat stone slab crossing)
    clear()
    m_seawall = make_mat("mat_fsb_seawall", "gh_seawall_stone.png", roughness=0.90)
    m_flag = make_mat("mat_fsb_flag", "tl_temple_flagstone.png", roughness=0.88)
    bb = BridgeBuilder([("seawall", m_seawall, 256), ("flag", m_flag, 256)])
    # Bank abutments & recessed sleeper piers (Blender z=0.00..0.60 -> underwater base up to beam soffit)
    for ax in (-3.12, +3.12):
        bb.tiled_box(ax, 0.0, 0.00, 0.56, 3.20, 0.72, "seawall", (0.04, 0.04, 0.96, 0.96), target_tpm=40.0)
    for px in (-1.20, +1.20):
        bb.tiled_box(px, 0.0, 0.00, 0.54, 2.98, 0.60, "seawall", (0.04, 0.04, 0.96, 0.96), target_tpm=40.0)
    # Twin longitudinal stone lintel beams
    for ly in (-1.18, +1.18):
        bb.tiled_box(0.0, ly, 0.56, 6.24, 0.44, 0.16, "seawall", (0.04, 0.04, 0.96, 0.96), target_tpm=42.0)
    # 9 dead-flat transverse dressed stone slabs (total X [-3.40..+3.40], Y=top 0.82)
    slab_count = 9
    slab_pitch = 6.80 / slab_count
    slab_w = slab_pitch - 0.016
    for i in range(slab_count):
        sx = -3.40 + (i + 0.5) * slab_pitch
        bb.tiled_box(sx, 0.0, 0.71, slab_w, 3.28, 0.11, "flag", (0.02, 0.02, 0.98, 0.98), target_tpm=42.0)
    # Low cut-stone wheel kerbs (only 8 cm high: z=0.82..0.90, zero occlusion)
    for ky in (-1.53, +1.53):
        bb.tiled_box(0.0, ky, 0.82, 6.78, 0.24, 0.08, "seawall", (0.04, 0.04, 0.96, 0.96), target_tpm=42.0)
    results.append(bb.export_glb("cm_flat_stone_bridge.glb"))

    # 2. cm_flat_plank_bridge.glb (6.80 x 3.30 x 0.86 m DTD-style flat wooden plank crossing)
    clear()
    m_plank = make_mat("mat_fpb_plank", "dtd_plank_wood.png", roughness=0.90)
    m_walnut = make_mat("mat_fpb_walnut", "gh_walnut_timber_trim.png", roughness=0.86)
    m_sill = make_mat("mat_fpb_sill", "gh_seawall_stone.png", roughness=0.92)
    bb = BridgeBuilder([("plank", m_plank, 256), ("walnut", m_walnut, 256), ("sill", m_sill, 256)])
    # Low bank stone sills & 4 submerged timber pilings (z=0.00..0.58)
    for sx in (-3.18, +3.18):
        bb.tiled_box(sx, 0.0, 0.00, 0.44, 3.16, 0.68, "sill", (0.04, 0.04, 0.96, 0.96), target_tpm=40.0)
    for px in (-1.28, +1.28):
        for py in (-1.12, +1.12):
            bb.tiled_box(px, py, 0.00, 0.30, 0.30, 0.62, "walnut", UV_WALNUT_TIMBER, target_tpm=42.0)
    # Twin longitudinal hewn timber stringers
    for sy in (-1.12, +1.12):
        bb.tiled_box(0.0, sy, 0.56, 6.44, 0.26, 0.14, "walnut", UV_WALNUT_TIMBER, target_tpm=42.0)
    # 14 side-by-side transverse wooden planks (subtle 4mm height & width variety like DTD)
    plank_rects = (UV_SINGLE_PLANK_A, UV_SINGLE_PLANK_B, UV_SINGLE_PLANK_C, UV_SINGLE_PLANK_D)
    n_planks = 14
    pitch = 6.80 / n_planks
    for i in range(n_planks):
        px = -3.40 + (i + 0.5) * pitch
        pw = pitch - (0.022 if i % 2 == 0 else 0.016)
        plen = 3.22 + (0.06 if (i % 3 == 0) else (-0.04 if (i % 3 == 1) else 0.0))
        dz = 0.006 if (i % 4 == 1) else (-0.004 if (i % 4 == 3) else 0.0)
        bb.tiled_box(
            px,
            0.0,
            0.70 + dz,
            pw,
            plen,
            0.10,
            "plank",
            plank_rects[i % len(plank_rects)],
            target_tpm=42.0,
            swap_top_uv=True,
        )
    # Low longitudinal wooden edge kerbs (6 cm high: z=0.80..0.86, zero posts/ropes)
    for ky in (-1.52, +1.52):
        bb.tiled_box(0.0, ky, 0.80, 6.72, 0.16, 0.06, "walnut", UV_WALNUT_TIMBER, target_tpm=42.0)
    results.append(bb.export_glb("cm_flat_plank_bridge.glb"))

    out_info_json.write_text(json.dumps(results, indent=2), encoding="utf-8")


def update_kit_manifest(mesh_metrics: List[Dict[str, Any]]) -> None:
    mf = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    old_meshes = {m["name"]: m for m in mf.get("meshes", [])}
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
    mf["meshes"] = sorted(old_meshes.values(), key=lambda x: x["name"])
    mf["summary"] = {
        "texture_count": len(mf.get("textures", [])),
        "mesh_count": len(mf["meshes"]),
        "total_tris": sum(int(m["tris"]) for m in mf["meshes"]),
        "total_kb": round(
            sum(float(t["file_kb"]) for t in mf.get("textures", [])) + sum(float(m["file_kb"]) for m in mf["meshes"]),
            2,
        ),
    }
    MANIFEST_PATH.write_text(json.dumps(mf, indent=2) + "\n", encoding="utf-8")
    print(f"[Manifest] Updated {MANIFEST_PATH} (meshes={mf['summary']['mesh_count']})")


def run_host(args: argparse.Namespace) -> int:
    import audit_hd2d_art_quality as audit
    import extract_colong_foothill_props as colong_base

    cache_dir = Path(args.cache_dir)
    cache_dir.mkdir(parents=True, exist_ok=True)
    res_json = cache_dir / "flat_bridges_res.json"
    blender_exe = resolve_blender_exe(args.blender)

    subprocess.run(
        [str(blender_exe), "-b", "--python-exit-code", "1", "-P", str(Path(__file__).resolve()), "--", "--blender-worker", str(res_json)],
        check=True,
    )
    built = json.loads(res_json.read_text(encoding="utf-8"))
    update_kit_manifest(built)

    failures = 0
    for mm in built:
        gpath = MESH_DIR / mm["name"]
        grec = audit.audit_dtd_glb(gpath, min_tpm=12.0, max_tpm=65.0, min_eq0=0.45)
        ext_f = audit._check_sect_glb_external_and_ground(gpath)
        all_f = list(grec["failures"]) + ext_f
        print(f"[Audit GLB] {mm['name']:30s} tris={mm['tris']:5d} dims={mm['dims_m']} medTpm={grec['medianTpm']:.1f} fail={all_f}")
        failures += len(all_f)

    audits, mesh_fails = colong_base.audit_all_props(built)
    failures += mesh_fails

    tile_dir = cache_dir / "tiles"
    sheet_cfg = cache_dir / "render_sheet_cfg.json"
    render_glbs = [str(MESH_DIR / mm["name"]) for mm in built]
    sheet_cfg.write_text(json.dumps({"tile_dir": str(tile_dir), "glb_paths": render_glbs, "double_sided_by_prop": {}}, indent=2), encoding="utf-8")
    subprocess.run(
        [str(blender_exe), "-b", "--python-exit-code", "1", "-P", str(Path(colong_base.__file__).resolve()), "--", "--render-sheet", str(sheet_cfg)],
        check=True,
    )
    colong_base.compose_contact_sheet(tile_dir, audits, Path(args.sheet_out))
    print(f"[Done] FlatBridges={len(built)} Failures={failures} Sheet={args.sheet_out}")
    return 1 if failures > 0 else 0


def main() -> int:
    argv = sys.argv[1:]
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    ap = argparse.ArgumentParser(description="Build cm_flat_stone_bridge.glb & cm_flat_plank_bridge.glb.")
    ap.add_argument("--blender-worker", type=str, default=None)
    ap.add_argument("--cache-dir", type=str, default=str(Path(tempfile.gettempdir()) / "hkh_flat_bridges_cache"))
    ap.add_argument("--sheet-out", type=str, default=str(DEFAULT_SHEET_OUT))
    ap.add_argument("--blender", type=str, default=None)
    args = ap.parse_args(argv)
    if args.blender_worker:
        run_blender_bridge_worker(Path(args.blender_worker))
        return 0
    return run_host(args)


if __name__ == "__main__":
    raise SystemExit(main())
