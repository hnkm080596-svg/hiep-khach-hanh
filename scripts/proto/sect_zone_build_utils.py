#!/usr/bin/env python3
"""
Shared HD-2D zone geometry, Blender landscape, heightfield, splat, OBB collision,
A* walkability (12px/36px), bundle compiler, scene3d, and manifest helpers for
the 4 Stage-4 Song-Ming Sect & Mountain Foot zones.
"""

from __future__ import annotations

import json
import math
import re
import struct
import subprocess
from pathlib import Path
from typing import Any, Callable, Dict, Iterable, List, Optional, Sequence, Tuple

from sect_zone_bundle_utils import (
    GROUND_Y_RATIO,
    HEIGHTFIELD_CELL_M,
    PLAYABLE_CORE_MARGIN_PX,
    PX_PER_METER,
    PX_PER_METER_Z,
    R_BODY_M,
    ZoneCoordMapper,
    audit_heightfield_bundle_parity,
    build_heightfield_and_audit,
    compile_mcs_bundle,
    make_playable_border_obstacles,
    make_rect_obs,
    make_world_poly_obs,
    obb_corners,
    point_in_poly_xy,
    quat_to_rot_y_deg,
    rot_y_deg_to_quat,
    rotate_threejs_xz,
    verify_bundle_astar_routes,
    write_scene3d_json,
    write_zone_manifest_ts,
    write_zone_splat_png,
)

PROJECT_ROOT = Path(__file__).resolve().parents[2]
KIT_DIR = PROJECT_ROOT / "public/assets/ws3d/original_kits/core_song_ming"
TEX_DIR = KIT_DIR / "textures"
MESH_DIR = KIT_DIR / "meshes"
KIT_MANIFEST_PATH = KIT_DIR / "kit_manifest.json"
ORIGINAL_ZONES_ROOT = PROJECT_ROOT / "public/assets/ws3d/original_zones"
MAPS_ROOT = PROJECT_ROOT / "public/assets/ws3d/maps"
DATA_MAPS_ROOT = PROJECT_ROOT / "src/data/maps"

BLENDER_EXE = Path("C:/Program Files/Blender Foundation/Blender 5.2/blender.exe")
TILE_SCALE = 0.25

FORBIDDEN_SLOTS = ("gh_shaolin_pavilion", "cm_cliff_limestone_block_a", "cm_cliff_limestone_block_b")


# ==============================================================================
# GLB BOUNDS & BLENDER SUBPROCESS RUNNER
# ==============================================================================
def read_glb_bbox(glb_path: Path) -> Tuple[List[float], List[float]]:
    raw = glb_path.read_bytes()
    jlen, _ = struct.unpack_from("<II", raw, 12)
    g = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    mins = [1e9, 1e9, 1e9]
    maxs = [-1e9, -1e9, -1e9]
    for mesh in g.get("meshes", []):
        for prim in mesh.get("primitives", []):
            acc_idx = prim.get("attributes", {}).get("POSITION")
            if acc_idx is None:
                continue
            acc = g["accessors"][acc_idx]
            if "min" in acc and "max" in acc:
                for i in range(3):
                    mins[i] = min(mins[i], float(acc["min"][i]))
                    maxs[i] = max(maxs[i], float(acc["max"][i]))
    return mins, maxs


def read_glb_world_bbox(glb_path: Path, max_y: Optional[float] = None) -> Tuple[List[float], List[float]]:
    """Read true node-transformed world-space vertex AABB of a GLB (optionally filtered to y <= max_y)."""
    raw = glb_path.read_bytes()
    off = 12
    g = None
    bc = b""
    while off < len(raw):
        clen, ctype = struct.unpack_from("<II", raw, off)
        off += 8
        chunk = raw[off : off + clen]
        off += clen
        if ctype == 0x4E4F534A:
            g = json.loads(chunk.decode("utf-8"))
        elif ctype == 0x004E4942:
            bc = chunk
    if not g:
        return read_glb_bbox(glb_path)
    nodes = g.get("nodes", [])

    def nmat(node: Dict[str, Any]) -> List[float]:
        if "matrix" in node:
            return [float(x) for x in node["matrix"]]
        t = node.get("translation", [0.0, 0.0, 0.0])
        r = node.get("rotation", [0.0, 0.0, 0.0, 1.0])
        s = node.get("scale", [1.0, 1.0, 1.0])
        qx, qy, qz, qw = r
        xx, yy, zz = qx * qx, qy * qy, qz * qz
        xy, xz, yz = qx * qy, qx * qz, qy * qz
        wx, wy, wz = qw * qx, qw * qy, qw * qz
        return [
            (1.0 - 2.0 * (yy + zz)) * s[0], 2.0 * (xy + wz) * s[0], 2.0 * (xz - wy) * s[0], 0.0,
            2.0 * (xy - wz) * s[1], (1.0 - 2.0 * (xx + zz)) * s[1], 2.0 * (yz + wx) * s[1], 0.0,
            2.0 * (xz + wy) * s[2], 2.0 * (yz - wx) * s[2], (1.0 - 2.0 * (xx + yy)) * s[2], 0.0,
            float(t[0]), float(t[1]), float(t[2]), 1.0,
        ]

    def mmul(a: List[float], b: List[float]) -> List[float]:
        return [sum(a[k * 4 + row] * b[col * 4 + k] for k in range(4)) for col in range(4) for row in range(4)]

    ident = [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0]
    wm: Dict[int, List[float]] = {}

    def walk(idx: int, pm: List[float]) -> None:
        m = mmul(pm, nmat(nodes[idx]))
        wm[idx] = m
        for ch in nodes[idx].get("children", []):
            walk(ch, m)

    for sc in g.get("scenes", [{}]):
        for rn in sc.get("nodes", []):
            walk(rn, ident)

    mins = [1e9, 1e9, 1e9]
    maxs = [-1e9, -1e9, -1e9]
    any_pt = False
    for ni, node in enumerate(nodes):
        if "mesh" not in node:
            continue
        m = wm.get(ni, ident)
        for prim in g["meshes"][node["mesh"]].get("primitives", []):
            acc_idx = prim.get("attributes", {}).get("POSITION")
            if acc_idx is None:
                continue
            acc = g["accessors"][acc_idx]
            bv = g["bufferViews"][acc["bufferView"]]
            stride = bv.get("byteStride", 12)
            base_off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            for i in range(acc["count"]):
                lx, ly, lz = struct.unpack_from("<fff", bc, base_off + i * stride)
                wx = m[0] * lx + m[4] * ly + m[8] * lz + m[12]
                wy = m[1] * lx + m[5] * ly + m[9] * lz + m[13]
                wz = m[2] * lx + m[6] * ly + m[10] * lz + m[14]
                if max_y is not None and wy > max_y:
                    continue
                any_pt = True
                if wx < mins[0]: mins[0] = wx
                if wy < mins[1]: mins[1] = wy
                if wz < mins[2]: mins[2] = wz
                if wx > maxs[0]: maxs[0] = wx
                if wy > maxs[1]: maxs[1] = wy
                if wz > maxs[2]: maxs[2] = wz
    if not any_pt:
        return read_glb_world_bbox(glb_path, None) if max_y is not None else read_glb_bbox(glb_path)
    return mins, maxs


def run_blender_script(script_path: Path, args: Sequence[str] = ()) -> None:
    if not BLENDER_EXE.exists():
        raise FileNotFoundError(f"Missing Blender executable: {BLENDER_EXE}")
    cmd = [
        str(BLENDER_EXE),
        "-b",
        "--factory-startup",
        "--python-exit-code",
        "1",
        "--python",
        str(script_path),
        "--",
        *args,
    ]
    res = subprocess.run(cmd, cwd=str(PROJECT_ROOT), capture_output=True, text=True, check=False)
    if res.returncode != 0:
        raise RuntimeError(f"Blender failed ({res.returncode}):\n{res.stdout}\n{res.stderr}")
    for line in res.stdout.splitlines():
        if "Exported " in line or "landscape.glb" in line:
            print(line)


# ==============================================================================
# REUSABLE CORE_SONG_MING MESH CATALOG
# ==============================================================================
FOLIAGE_META: Dict[str, Tuple[float, float, str, bool]] = {
    "cm_foliage_pine_ancient_a": (0.28, 5.80, "evergreen", True),
    "cm_foliage_pine_ancient_b": (0.28, 5.40, "evergreen", True),
    "cm_foliage_bamboo_cluster": (0.40, 5.20, "evergreen", True),
    "cm_foliage_mulberry_tree": (0.30, 3.81, "deciduous_gold", True),
    "dtd_tree_ginkgo": (0.30, 4.34, "deciduous_gold", True),
    "dtd_tree_maple": (0.30, 4.21, "deciduous_crimson", True),
    "dtd_tree_peach_blossom": (0.30, 4.06, "blossom", True),
    "cm_hanging_cliff_vines": (0.34, 2.00, "evergreen", False),
    "dtd_azalea_shrub": (0.22, 0.72, "evergreen", False),
    "dtd_fern_cluster": (0.22, 0.48, "evergreen", False),
    "dtd_grass_tuft": (0.24, 0.52, "grass", False),
    "dtd_wildflower_tuft": (0.24, 0.50, "grass", False),
    "dtd_spring_rapeseed_patch": (0.24, 0.74, "grass", False),
    "dtd_tall_grass_plume": (0.34, 1.04, "grass", False),
    "cm_grass_tuft_a": (0.28, 0.55, "grass", False),
    "cm_wildflower_reed_a": (0.24, 0.52, "grass", False),
    "cm_wildflower_reed_b": (0.30, 1.15, "grass", False),
    "dtd_shore_reeds": (0.34, 2.04, "grass", False),
    "dtd_clover_patch": (0.0, 0.24, "grass", False),
    "dtd_petal_ground": (0.0, 0.20, "grass", False),
    "gh_planter_pine": (0.22, 5.20, "evergreen", True),
    "gh_planter_peach": (0.22, 4.03, "blossom", True),
    "gh_planter_willow": (0.26, 4.46, "deciduous_gold", True),
    "gh_planter_ginkgo": (0.22, 4.70, "deciduous_gold", True),
    "gh_planter_bamboo": (0.26, 4.65, "evergreen", True),
    "ld_peony_planter": (0.16, 1.35, "blossom", True),
}

ROCK_SLOTS = {
    "cm_sea_stack_rock",
    "cm_ground_pebble_moss", "dtd_cliff_wall_mid", "dtd_cliff_wall_large",
    "dtd_cliff_ledge_low", "dtd_coastal_boulder_a", "dtd_coastal_boulder_b",
    "dtd_ore_vein_outcrop", "vls_jade_cliff_wall", "dhk_thai_huyen_wall",
}

PROP_ALPHA_DOUBLE_SLOTS = {
    "cm_apothecary_herb_tray", "cm_bamboo_fence_vines", "cm_lotus_pad_and_bloom",
    "cm_relay_signpost", "cm_camp_campfire",
    "gh_potted_greenery", "vd_taiji_courtyard_decal",
    "dtd_moss_rock_sprite", "dtd_shore_pebbles",
    "cl_camp_banner", "cl_road_signpost", "cl_weapon_rack_a", "cl_weapon_rack_b",
    "dhk_envoy_banner", "dhk_laba_cauldron",
}

BOAT_SLOTS = {
    "dhk_black_sail_boat",
}

BRIDGE_SLOTS = {
    "cl_stone_bridge", "cm_arched_timber_bridge", "dtd_plank_crossing",
    "cm_flat_stone_bridge", "cm_flat_plank_bridge",
}

WALL_SLOTS = {
    "tl_temple_wall_seg", "tl_temple_wall_short", "tl_temple_corner_pillar",
    "vd_dao_wall_seg", "vd_dao_wall_short", "vd_dao_corner_pillar",
    "vd_marble_balustrade", "vd_stair_balustrade", "vd_stair_balustrade_5",
    "gh_stone_balustrade", "gh_corral_fence", "gh_corral_post", "gh_courtyard_wall",
    "cm_camp_palisade", "cm_bamboo_fence_vines",
    "cl_camp_palisade_a", "cl_camp_palisade_b", "cl_camp_log_barrier", "cl_camp_cage",
    "tp_wood_fence", "vls_cavern_vault_walls", "vls_bac_minh_pillar",
}

BUILDING_SLOTS = {
    "tl_dai_hung_bao_dien", "tl_tang_kinh_cac", "tl_duong_vien_hall", "tl_bell_drum_tower",
    "tl_son_mon_gate", "tl_temple_gate_arch", "tl_tang_xa_wing", "tl_bep_trai_duong",
    "tl_dat_ma_dong_arch", "tl_paifang_arch",
    "vd_chan_vo_dien", "vd_to_su_dien", "vd_son_phong_wing", "vd_dao_tang_cac",
    "vd_duoc_lu_hall", "vd_hiep_nghia_duong", "vd_vong_van_pavilion", "vd_kiem_dai_platform",
    "vd_nam_nham_gate", "vd_dao_gate_arch", "vd_paifang_arch",
    "gh_relay_horse_stable", "gh_courtyard_house_1f", "gh_shophouse_1f", "gh_shophouse_1f_awning",
    "dtd_rural_cottage", "cm_thatch_silkworm_shed", "cm_open_stone_forge",
    "cm_song_wing_hall", "cm_hex_lakeside_pavilion", "cm_camp_tent",
    "cl_camp_tent_hq", "cl_camp_tent_a", "cl_camp_tent_b", "cl_camp_shed", "cl_stone_archway",
    "tp_village_cottage_a", "tp_village_inn", "tp_village_shed",
    "rd_roadside_tea_canopy", "ld_imperial_yamen_hall", "ld_grand_paifang_arch",
    "vls_cavern_mouth_arch", "vls_lang_hoan_bookshelf", "vls_jade_maiden_statue",
    "dhk_banquet_hall_facade",
}


def build_reusable_mesh_catalog(slots: Iterable[str]) -> Dict[str, Dict[str, Any]]:
    catalog: Dict[str, Dict[str, Any]] = {}
    for slot in sorted(set(slots)):
        if slot.startswith("SM_") or any(bad in slot for bad in FORBIDDEN_SLOTS):
            raise ValueError(f"Forbidden mesh slot requested: {slot}")
        glb_rel = f"meshes/{slot}.glb"
        if not (MESH_DIR / f"{slot}.glb").exists():
            raise FileNotFoundError(f"Missing kit GLB for slot {slot}: {MESH_DIR / f'{slot}.glb'}")
        if slot in FOLIAGE_META:
            sway, h_m, skind, cast_sh = FOLIAGE_META[slot]
            entry: Dict[str, Any] = {
                "glb": glb_rel,
                "category": "foliage",
                "isFoliage": True,
                "isInteractiveGrass": slot == "dtd_grass_tuft",
                "swayHeightM": h_m,
                "windSway": sway,
                "seasonFoliageKind": skind,
                "castShadow": cast_sh,
                "doubleSide": True,
                "alphaTest": 0.5,
            }
            if slot == "cm_hanging_cliff_vines":
                entry["invertWindHeight"] = True
            catalog[slot] = entry
        elif slot in ROCK_SLOTS:
            catalog[slot] = {
                "glb": glb_rel, "category": "rock", "isFoliage": False,
                "windSway": 0.0, "alphaTest": 0.0, "doubleSide": False, "castShadow": True,
            }
        elif slot in BRIDGE_SLOTS:
            catalog[slot] = {
                "glb": glb_rel, "category": "bridge", "isFoliage": False,
                "windSway": 0.0, "alphaTest": 0.0, "doubleSide": False, "castShadow": True,
            }
        elif slot in BUILDING_SLOTS:
            is_cloth_shed = slot in ("cl_camp_shed", "rd_roadside_tea_canopy")
            catalog[slot] = {
                "glb": glb_rel, "category": "building", "isFoliage": False,
                "windSway": 0.0, "alphaTest": 0.5 if is_cloth_shed else 0.0,
                "doubleSide": is_cloth_shed or slot == "tp_village_shed", "castShadow": True,
            }
        elif slot in WALL_SLOTS:
            catalog[slot] = {
                "glb": glb_rel, "category": "wall_fence", "isFoliage": False,
                "windSway": 0.0, "alphaTest": 0.0, "doubleSide": False, "castShadow": True,
            }
        elif slot in BOAT_SLOTS:
            catalog[slot] = {
                "glb": glb_rel, "category": "prop", "isFoliage": False,
                "windSway": 0.0, "alphaTest": 0.0, "doubleSide": True, "castShadow": True,
            }
        elif slot in PROP_ALPHA_DOUBLE_SLOTS:
            no_shadow_alpha = slot in {"vd_taiji_courtyard_decal", "dtd_shore_pebbles"}
            catalog[slot] = {
                "glb": glb_rel, "category": "prop", "isFoliage": False,
                "windSway": 0.0, "alphaTest": 0.5, "doubleSide": slot != "vd_taiji_courtyard_decal",
                "castShadow": not no_shadow_alpha,
            }
        else:
            no_shadow_prop = slot in {"vls_bac_minh_rune_floor", "vls_bo_doan_cushion"}
            catalog[slot] = {
                "glb": glb_rel, "category": "prop", "isFoliage": False,
                "windSway": 0.0, "alphaTest": 0.0,
                "doubleSide": slot in {"cl_brazier_low", "cl_brazier_tall"},
                "castShadow": not no_shadow_prop,
            }
    return catalog


# ==============================================================================
# BLENDER Z-FIGHTING-FREE LANDSCAPE MESH & GLB EXTERNALIZER
# ==============================================================================
def externalize_glb_textures_for_zone(
    glb_path: Path,
    tex_dir: Path,
    uri_prefix: str = "../textures",
) -> None:
    raw = glb_path.read_bytes()
    magic, version, total_len = struct.unpack_from("<III", raw, 0)
    if magic != 0x46546C67 or version != 2 or total_len != len(raw):
        raise ValueError(f"Invalid GLB header in {glb_path}")
    json_len, json_type = struct.unpack_from("<II", raw, 12)
    if json_type != 0x4E4F534A or 20 + json_len > total_len:
        raise ValueError(f"Invalid JSON chunk in {glb_path}")
    gltf: Dict[str, Any] = json.loads(raw[20 : 20 + json_len].decode("utf-8"))

    old_bin = b""
    bin_off = 20 + json_len
    if bin_off < total_len:
        bin_len, bin_type = struct.unpack_from("<II", raw, bin_off)
        if bin_type != 0x004E4942 or bin_off + 8 + bin_len != total_len:
            raise ValueError(f"Invalid BIN chunk in {glb_path}")
        old_bin = raw[bin_off + 8 : bin_off + 8 + bin_len]

    for img in gltf.get("images", []):
        raw_name = str(img.get("name", "")).strip() or Path(str(img.get("uri", ""))).name
        base_name = re.sub(r"\.\d{3}$", "", raw_name)
        fname = base_name if base_name.endswith(".png") else f"{base_name}.png"
        if not base_name or not (tex_dir / fname).exists():
            raise FileNotFoundError(f"Missing texture for {glb_path.name}: {tex_dir / fname}")
        img.pop("bufferView", None)
        img.pop("mimeType", None)
        img["uri"] = f"{uri_prefix}/{fname}"

    used_bv = set()
    for acc in gltf.get("accessors", []):
        if "bufferView" in acc:
            used_bv.add(int(acc["bufferView"]))
        sp = acc.get("sparse")
        if isinstance(sp, dict):
            for k in ("indices", "values"):
                if isinstance(sp.get(k), dict) and "bufferView" in sp[k]:
                    used_bv.add(int(sp[k]["bufferView"]))

    old_bvs = gltf.get("bufferViews", [])
    retained = sorted(used_bv)
    bv_remap = {old_i: new_i for new_i, old_i in enumerate(retained)}
    new_bvs: List[Dict[str, Any]] = []
    new_bin = bytearray()
    for old_i in retained:
        bv = dict(old_bvs[old_i])
        old_off = int(bv.get("byteOffset", 0))
        blen = int(bv["byteLength"])
        while len(new_bin) % 4 != 0:
            new_bin.append(0)
        new_off = len(new_bin)
        new_bin.extend(old_bin[old_off : old_off + blen])
        bv["buffer"] = 0
        bv["byteOffset"] = new_off
        new_bvs.append(bv)

    for acc in gltf.get("accessors", []):
        if "bufferView" in acc:
            acc["bufferView"] = bv_remap[int(acc["bufferView"])]
        sp = acc.get("sparse")
        if isinstance(sp, dict):
            for k in ("indices", "values"):
                if isinstance(sp.get(k), dict) and "bufferView" in sp[k]:
                    sp[k]["bufferView"] = bv_remap[int(sp[k]["bufferView"])]

    while len(new_bin) % 4 != 0:
        new_bin.append(0)
    if new_bvs:
        if not new_bin:
            new_bin.extend(b"\x00\x00\x00\x00")
        gltf["bufferViews"] = new_bvs
        gltf["buffers"] = [{"byteLength": len(new_bin)}]
    else:
        gltf.pop("bufferViews", None)
        gltf.pop("buffers", None)

    json_bytes = bytearray(json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
    while len(json_bytes) % 4 != 0:
        json_bytes.extend(b" ")
    chunks = bytearray()
    chunks.extend(struct.pack("<II", len(json_bytes), 0x4E4F534A))
    chunks.extend(json_bytes)
    if new_bin:
        chunks.extend(struct.pack("<II", len(new_bin), 0x004E4942))
        chunks.extend(new_bin)
    header = struct.pack("<III", 0x46546C67, 2, 12 + len(chunks))
    tmp = glb_path.with_name(f"{glb_path.name}.tmp")
    tmp.write_bytes(header + chunks)
    tmp.replace(glb_path)


def make_blender_landscape_builder(mat_specs: Sequence[Tuple[str, str, float]]):
    """Instantiate inside Blender runtime (`import bpy, bmesh`)."""
    import bpy
    import bmesh

    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats: List[bpy.types.Material] = []
    for mat_name, tex_name, rough in mat_specs:
        mat = bpy.data.materials.new(name=mat_name)
        mat.use_nodes = True
        mat.use_backface_culling = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Roughness"].default_value = rough
        if tex_name:
            tex = nt.nodes.new("ShaderNodeTexImage")
            img_p = TEX_DIR / tex_name
            img = bpy.data.images.load(str(img_p), check_existing=True)
            img.name = img_p.stem
            tex.image = img
            tex.interpolation = "Closest"
            tex.extension = "REPEAT"
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        else:
            bsdf.inputs["Base Color"].default_value = (0.0, 0.0, 0.0, 1.0)
            for spec_inp in ("Specular IOR Level", "Specular"):
                if spec_inp in bsdf.inputs:
                    bsdf.inputs[spec_inp].default_value = 0.0
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        mats.append(mat)

    class LandscapeBmeshBuilder:
        def __init__(self) -> None:
            self.bm_ground = bmesh.new()
            self.uv_ground = self.bm_ground.loops.layers.uv.new("UVMap")
            self.col_ground = self.bm_ground.loops.layers.color.new("Color")
            self.bm_cliff = bmesh.new()
            self.uv_cliff = self.bm_cliff.loops.layers.uv.new("UVMap")
            self.bm_void = bmesh.new()
            self.uv_void = self.bm_void.loops.layers.uv.new("UVMap")

        def emit_ground_quad(
            self,
            x0: float,
            x1: float,
            z0: float,
            z1: float,
            y_fn: Callable[[float, float], float],
            mat_idx: int,
            color_fn: Optional[Callable[[float, float], Tuple[float, float, float, float]]] = None,
            step_x: float = 4.0,
            step_z: float = 4.0,
            breaks_x: Sequence[float] = (),
            breaks_z: Sequence[float] = (),
        ) -> None:
            xs = sorted({round(x0, 5), round(x1, 5), *[round(bx, 5) for bx in breaks_x if x0 + 1e-4 < bx < x1 - 1e-4]})
            zs = sorted({round(z0, 5), round(z1, 5), *[round(bz, 5) for bz in breaks_z if z0 + 1e-4 < bz < z1 - 1e-4]})
            full_xs = [xs[0]]
            for a, b in zip(xs[:-1], xs[1:]):
                n = max(1, int(math.ceil((b - a) / step_x)))
                for i in range(1, n + 1):
                    full_xs.append(a + (b - a) * (i / n))
            full_zs = [zs[0]]
            for a, b in zip(zs[:-1], zs[1:]):
                n = max(1, int(math.ceil((b - a) / step_z)))
                for i in range(1, n + 1):
                    full_zs.append(a + (b - a) * (i / n))

            for ix in range(len(full_xs) - 1):
                xa, xb = full_xs[ix], full_xs[ix + 1]
                for iz in range(len(full_zs) - 1):
                    za, zb = full_zs[iz], full_zs[iz + 1]
                    pts_xz = [(xa, zb), (xb, zb), (xb, za), (xa, za)]
                    pts = [(wx, -wz, y_fn(wx, wz)) for wx, wz in pts_xz]
                    verts = [self.bm_ground.verts.new(p) for p in pts]
                    try:
                        f = self.bm_ground.faces.new(verts)
                    except ValueError:
                        continue
                    f.material_index = mat_idx
                    f.smooth = False
                    for loop, (wx, wz) in zip(f.loops, pts_xz):
                        loop[self.uv_ground].uv = (wx * TILE_SCALE, wz * TILE_SCALE)
                        if color_fn is not None:
                            loop[self.col_ground] = color_fn(wx, wz)
                        else:
                            loop[self.col_ground] = (1.0, 1.0, 1.0, 1.0)

        def emit_ground_quad_pts(
            self,
            pts_xz: Sequence[Tuple[float, float]],
            y: float,
            mat_idx: int,
        ) -> None:
            """Emit a crisp flat world-XZ convex polygon/quad facing +Y up in Three.js."""
            if len(pts_xz) < 3:
                return
            pts_list = list(pts_xz)
            area2 = 0.0
            for i in range(len(pts_list)):
                x0, z0 = pts_list[i]
                x1, z1 = pts_list[(i + 1) % len(pts_list)]
                area2 += x0 * (-z1) - x1 * (-z0)
            if area2 < 0.0:
                pts_list.reverse()
            pts = [(wx, -wz, y) for wx, wz in pts_list]
            verts = [self.bm_ground.verts.new(p) for p in pts]
            try:
                f = self.bm_ground.faces.new(verts)
            except ValueError:
                return
            f.material_index = mat_idx
            f.smooth = False
            for loop, (wx, wz) in zip(f.loops, pts_list):
                loop[self.uv_ground].uv = (wx * TILE_SCALE, wz * TILE_SCALE)
                loop[self.col_ground] = (1.0, 1.0, 1.0, 1.0)

        def emit_vertical_wall(
            self,
            p0: Tuple[float, float],
            p1: Tuple[float, float],
            y_bot_fn: Callable[[float, float], float],
            y_top_fn: Callable[[float, float], float],
            mat_idx: int,
            breaks_x: Sequence[float] = (),
            breaks_z: Sequence[float] = (),
            midpoint_bot: bool = False,
            midpoint_top: bool = False,
        ) -> None:
            x0, z0 = p0
            x1, z1 = p1
            if abs(z0 - z1) < 1e-6 and abs(x1 - x0) > 1e-6:
                lo, hi = min(x0, x1), max(x0, x1)
                mids = [bx for bx in sorted(set(breaks_x)) if lo + 1e-4 < bx < hi - 1e-4]
                seq = [x0, *mids, x1] if x1 > x0 else [x0, *reversed(mids), x1]
                pts_2d = [(sx, z0) for sx in seq]
            elif abs(x0 - x1) < 1e-6 and abs(z1 - z0) > 1e-6:
                lo, hi = min(z0, z1), max(z0, z1)
                mids = [bz for bz in sorted(set(breaks_z)) if lo + 1e-4 < bz < hi - 1e-4]
                seq = [z0, *mids, z1] if z1 > z0 else [z0, *reversed(mids), z1]
                pts_2d = [(x0, sz) for sz in seq]
            else:
                pts_2d = [p0, p1]

            acc_u = 0.0
            for (ax, az), (bx, bz) in zip(pts_2d[:-1], pts_2d[1:]):
                seg_len = math.hypot(bx - ax, bz - az)
                if seg_len <= 1e-5:
                    continue
                mx, mz = 0.5 * (ax + bx), 0.5 * (az + bz)
                if midpoint_bot:
                    yb_mid = y_bot_fn(mx, mz)
                    ya0, yb0 = yb_mid, yb_mid
                else:
                    ya0, yb0 = y_bot_fn(ax, az), y_bot_fn(bx, bz)
                if midpoint_top:
                    yt_mid = y_top_fn(mx, mz)
                    ya1, yb1 = yt_mid, yt_mid
                else:
                    ya1, yb1 = y_top_fn(ax, az), y_top_fn(bx, bz)
                if max(ya1 - ya0, yb1 - yb0) <= 1e-4:
                    acc_u += seg_len
                    continue
                pts = [(ax, -az, ya0), (bx, -bz, yb0), (bx, -bz, yb1), (ax, -az, ya1)]
                verts = [self.bm_cliff.verts.new(p) for p in pts]
                try:
                    f = self.bm_cliff.faces.new(verts)
                except ValueError:
                    acc_u += seg_len
                    continue
                f.material_index = mat_idx
                f.smooth = False
                u0, u1 = acc_u * TILE_SCALE, (acc_u + seg_len) * TILE_SCALE
                uvs = [(u0, ya0 * TILE_SCALE), (u1, yb0 * TILE_SCALE), (u1, yb1 * TILE_SCALE), (u0, ya1 * TILE_SCALE)]
                for loop, uv in zip(f.loops, uvs):
                    loop[self.uv_cliff].uv = uv
                acc_u += seg_len

        def emit_void_quad(
            self,
            x0: float,
            x1: float,
            z0: float,
            z1: float,
            y: float,
            mat_idx: int,
        ) -> None:
            pts_xz = [(x0, z1), (x1, z1), (x1, z0), (x0, z0)]
            verts = [self.bm_void.verts.new((wx, -wz, y)) for wx, wz in pts_xz]
            try:
                f = self.bm_void.faces.new(verts)
            except ValueError:
                return
            f.material_index = mat_idx
            f.smooth = False
            for loop, (wx, wz) in zip(f.loops, pts_xz):
                loop[self.uv_void].uv = (wx * TILE_SCALE, wz * TILE_SCALE)

        def emit_stepped_stair_z(
            self,
            x0: float,
            x1: float,
            z_start: float,
            z_end: float,
            y_start: float,
            y_end: float,
            n_steps: int,
            mat_tread: int,
            mat_nosing: int,
            mat_riser: int,
            nose_depth: float = 0.10,
        ) -> None:
            """Emit crisp 3D stepped stone stairs ascending North (z_end < z_start)."""
            for i in range(n_steps):
                t0 = i / n_steps
                t1 = (i + 1) / n_steps
                zf = z_start + (z_end - z_start) * t0
                zb = z_start + (z_end - z_start) * t1
                yl = y_start + (y_end - y_start) * t0
                yh = y_start + (y_end - y_start) * t1
                self.emit_vertical_wall((x0, zf), (x1, zf), lambda _x, _z, y0=yl: y0, lambda _x, _z, y1=yh: y1, mat_riser)
                nd = min(nose_depth, 0.35 * abs(zb - zf))
                zn = zf - nd if zb < zf else zf + nd
                z_na, z_nb = min(zn, zf), max(zn, zf)
                z_ta, z_tb = min(zb, zn), max(zb, zn)
                self.emit_ground_quad(x0, x1, z_na, z_nb, lambda _x, _z, y1=yh: y1, mat_nosing, step_x=1.5, step_z=0.5)
                self.emit_ground_quad(x0, x1, z_ta, z_tb, lambda _x, _z, y1=yh: y1, mat_tread, step_x=1.5, step_z=1.0)

        def emit_stepped_stair_x(
            self,
            x_start: float,
            x_end: float,
            z0: float,
            z1: float,
            y_start: float,
            y_end: float,
            n_steps: int,
            mat_tread: int,
            mat_nosing: int,
            mat_riser: int,
            nose_depth: float = 0.10,
        ) -> None:
            """Emit crisp 3D stepped stone stairs ascending East (x_start < x_end)."""
            for i in range(n_steps):
                t0 = i / n_steps
                t1 = (i + 1) / n_steps
                xf = x_start + (x_end - x_start) * t0
                xb = x_start + (x_end - x_start) * t1
                yl = y_start + (y_end - y_start) * t0
                yh = y_start + (y_end - y_start) * t1
                self.emit_vertical_wall((xf, z0), (xf, z1), lambda _x, _z, y0=yl: y0, lambda _x, _z, y1=yh: y1, mat_riser)
                nd = min(nose_depth, 0.35 * abs(xb - xf))
                xn = xf + nd if xb > xf else xf - nd
                x_na, x_nb = min(xf, xn), max(xf, xn)
                x_ta, x_tb = min(xn, xb), max(xn, xb)
                self.emit_ground_quad(x_na, x_nb, z0, z1, lambda _x, _z, y1=yh: y1, mat_nosing, step_x=0.5, step_z=1.5)
                self.emit_ground_quad(x_ta, x_tb, z0, z1, lambda _x, _z, y1=yh: y1, mat_tread, step_x=1.0, step_z=1.5)

        def finalize_and_export(self, ground_mesh_name: str, out_glb_path: Path) -> int:
            used_g = sorted({f.material_index for f in self.bm_ground.faces})
            remap_g = {o: n for n, o in enumerate(used_g)}
            for f in self.bm_ground.faces:
                f.material_index = remap_g[f.material_index]
            bmesh.ops.remove_doubles(self.bm_ground, verts=self.bm_ground.verts[:], dist=1e-5)
            m_g = bpy.data.meshes.new(ground_mesh_name)
            self.bm_ground.to_mesh(m_g)
            self.bm_ground.free()
            if len(m_g.color_attributes) > 0:
                m_g.color_attributes.active_color_index = 0
            for idx in used_g:
                m_g.materials.append(mats[idx])
            obj_g = bpy.data.objects.new(ground_mesh_name, m_g)
            bpy.context.scene.collection.objects.link(obj_g)

            objs = [obj_g]
            if len(self.bm_cliff.faces) > 0:
                used_c = sorted({f.material_index for f in self.bm_cliff.faces})
                remap_c = {o: n for n, o in enumerate(used_c)}
                for f in self.bm_cliff.faces:
                    f.material_index = remap_c[f.material_index]
                m_c = bpy.data.meshes.new("Island_CliffRim")
                self.bm_cliff.to_mesh(m_c)
                self.bm_cliff.free()
                for idx in used_c:
                    m_c.materials.append(mats[idx])
                obj_c = bpy.data.objects.new("Island_CliffRim", m_c)
                bpy.context.scene.collection.objects.link(obj_c)
                objs.append(obj_c)
            else:
                self.bm_cliff.free()

            if len(self.bm_void.faces) > 0:
                used_v = sorted({f.material_index for f in self.bm_void.faces})
                remap_v = {o: n for n, o in enumerate(used_v)}
                for f in self.bm_void.faces:
                    f.material_index = remap_v[f.material_index]
                m_v = bpy.data.meshes.new("VoidBlack_South")
                self.bm_void.to_mesh(m_v)
                self.bm_void.free()
                for idx in used_v:
                    m_v.materials.append(mats[idx])
                obj_v = bpy.data.objects.new("VoidBlack_South", m_v)
                bpy.context.scene.collection.objects.link(obj_v)
                objs.append(obj_v)
            else:
                self.bm_void.free()

            out_glb_path.parent.mkdir(parents=True, exist_ok=True)
            bpy.ops.object.select_all(action="DESELECT")
            for ob in objs:
                ob.select_set(True)
            bpy.context.view_layer.objects.active = obj_g
            bpy.ops.export_scene.gltf(
                filepath=str(out_glb_path),
                export_format="GLB",
                use_selection=True,
                export_apply=True,
                export_yup=True,
                export_normals=True,
                export_texcoords=True,
                export_vertex_color="ACTIVE",
                export_materials="EXPORT",
                export_image_format="AUTO",
            )
            externalize_glb_textures_for_zone(out_glb_path, TEX_DIR)
            sz = out_glb_path.stat().st_size
            if sz >= 300 * 1024:
                raise RuntimeError(f"{out_glb_path} exceeded 300 KB cap: {sz} bytes")
            return sz

    return LandscapeBmeshBuilder


def fbm2d(wx: float, wz: float, seed: int = 1337, octaves: int = 3) -> float:
    """Deterministic [0..1] 2D value-noise fBM for organic splat dirt/pebble shoulders."""
    def h2(ix: int, iz: int, s: int) -> float:
        n = (ix * 374761393 + iz * 668265263 + s * 1442695041) & 0xFFFFFFFF
        n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
        return ((n ^ (n >> 16)) & 0xFFFFFF) / float(0xFFFFFF)

    total = 0.0
    amp = 0.5
    norm = 0.0
    freq = 1.0
    for o in range(octaves):
        x = wx * freq
        z = wz * freq
        ix = math.floor(x)
        iz = math.floor(z)
        fx = x - ix
        fz = z - iz
        ux = fx * fx * (3.0 - 2.0 * fx)
        uz = fz * fz * (3.0 - 2.0 * fz)
        v00 = h2(ix, iz, seed + o * 97)
        v10 = h2(ix + 1, iz, seed + o * 97)
        v01 = h2(ix, iz + 1, seed + o * 97)
        v11 = h2(ix + 1, iz + 1, seed + o * 97)
        nx0 = v00 + (v10 - v00) * ux
        nx1 = v01 + (v11 - v01) * ux
        total += amp * (nx0 + (nx1 - nx0) * uz)
        norm += amp
        amp *= 0.5
        freq *= 2.07
    return total / max(norm, 1e-6)


__all__ = [
    "BLENDER_EXE",
    "DATA_MAPS_ROOT",
    "FOLIAGE_META",
    "FORBIDDEN_SLOTS",
    "GROUND_Y_RATIO",
    "HEIGHTFIELD_CELL_M",
    "KIT_DIR",
    "KIT_MANIFEST_PATH",
    "MAPS_ROOT",
    "MESH_DIR",
    "ORIGINAL_ZONES_ROOT",
    "PLAYABLE_CORE_MARGIN_PX",
    "PROJECT_ROOT",
    "PX_PER_METER",
    "PX_PER_METER_Z",
    "R_BODY_M",
    "TEX_DIR",
    "TILE_SCALE",
    "ZoneCoordMapper",
    "audit_heightfield_bundle_parity",
    "build_heightfield_and_audit",
    "build_reusable_mesh_catalog",
    "compile_mcs_bundle",
    "externalize_glb_textures_for_zone",
    "fbm2d",
    "make_blender_landscape_builder",
    "make_playable_border_obstacles",
    "make_rect_obs",
    "make_world_poly_obs",
    "obb_corners",
    "point_in_poly_xy",
    "quat_to_rot_y_deg",
    "read_glb_bbox",
    "rot_y_deg_to_quat",
    "rotate_threejs_xz",
    "run_blender_script",
    "verify_bundle_astar_routes",
    "write_scene3d_json",
    "write_zone_manifest_ts",
    "write_zone_splat_png",
]
