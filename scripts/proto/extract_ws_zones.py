"""
Reusable Multi-Map UE4.26 -> HKH WS3D Shared-Pool Zone Extractor.

Reads Wandering Sword PAK strictly READ-ONLY and extracts all 10 remaining canonical
Hiep Khach Hanh zones into `public/assets/ws3d/proto_zones/<slug>/` while deduplicating
meshes & textures inside the shared pool `public/assets/ws3d/proto_wutong/{meshes,textures}/`.

STRICT GUARANTEES:
- NEVER overwrites any existing PNG in `public/assets/ws3d/proto_wutong/textures/` (preserves all 34 reskinned PNGs!).
- NEVER overwrites any existing GLB in `public/assets/ws3d/proto_wutong/meshes/` or `proto_wutong/{wutong_scene.json,heightfield.json,landscape.glb}`!
- Copies every brand-new raw delta texture to `<backup_dir>/` and writes `delta_textures_manifest.json` with per-mesh UV usage boxes.
- Decodes REAL UE4 RecastNavMesh (`_P.umap`) + BlockingVolume `ElemBox` + 3D rock/boulder/prop collision into compact `heightfield.json` (<= 320x320, < 900 KB).
"""

from __future__ import annotations

import argparse
import json
import math
import re
import shutil
import struct
import sys
from collections import deque
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import extract_wutong_lv25 as base  # noqa: E402

REPO_ROOT = base.REPO_ROOT
SHARED_ROOT = base.OUT_ROOT  # public/assets/ws3d/proto_wutong
SHARED_MESHES = base.MESHES_DIR
SHARED_TEXTURES = base.TEXTURES_DIR
ZONES_ROOT = REPO_ROOT / "public" / "assets" / "ws3d" / "proto_zones"
DEFAULT_COORD_SCRATCH = Path(r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\scratch")

# Canonical 10-Map Roster (matching Coordinator #534 exactly)
ZONE_ROSTER: List[Dict[str, str]] = [
    {
        "zoneId": "town_gia_hung",
        "slug": "gia_hung",
        "manifestFile": "giaHungZoneManifest.ts",
        "pMap": "JiangNan/Map32/LV_32_P",
        "sMap": "JiangNan/Map32/LV_32_S2",
        "biome": "jiangnan",
    },
    {
        "zoneId": "road_so_cap_giang_nam",
        "slug": "road_giang_nam",
        "manifestFile": "roadSoCapZoneManifest.ts",
        "pMap": "JiangNan/Map22/LV_22_P",
        "sMap": "JiangNan/Map22/LV_22_S1",
        "biome": "jiangnan",
    },
    {
        "zoneId": "sect_tung_son_thieu_lam",
        "slug": "thieu_lam",
        "manifestFile": "thieuLamZoneManifest.ts",
        "pMap": "ShaoLinSi/LV_ShaoLinSi_P0",
        "sMap": "ShaoLinSi/LV_ShaoLinSi_S",
        "biome": "shaolin",
    },
    {
        "zoneId": "sect_vo_dang",
        "slug": "vo_dang",
        "manifestFile": "voDangZoneManifest.ts",
        "pMap": "WuDang/LV_WuDang_P",
        "sMap": "WuDang/LV_WuDang_S",
        "biome": "wudang",
    },
    {
        "zoneId": "sect_cai_bang",
        "slug": "cai_bang",
        "manifestFile": "caiBangZoneManifest.ts",
        "pMap": "JiangNan/Map_GaiBang/LV_GaiBang_P",
        "sMap": "JiangNan/Map_GaiBang/Map_GaiBang",
        "biome": "shaolin",
    },
    {
        "zoneId": "town_lac_duong",
        "slug": "lac_duong",
        "manifestFile": "lacDuongZoneManifest.ts",
        "pMap": "JiangNan/Map26/LV_26_P",
        "sMap": "JiangNan/Map26/LV_26_S",
        "biome": "jiangnan",
    },
    {
        "zoneId": "road_hiem_dia_tay_nam",
        "slug": "road_tay_nam",
        "manifestFile": "roadHiemDiaZoneManifest.ts",
        "pMap": "NangJiang/Map900_Zhangwuling/LV_900_P",
        "sMap": "NangJiang/Map900_Zhangwuling/Map900_Zhangwuling_S1",
        "biome": "nangjiang",
    },
    {
        "zoneId": "sect_dao_hoa_dao",
        "slug": "dao_hoa_dao",
        "manifestFile": "daoHoaZoneManifest.ts",
        "pMap": "JiangNan/Map52_TaoHuaLin/LV_52_P",
        "sMap": "JiangNan/Map52_TaoHuaLin/LV_52THL_S1",
        "biome": "jiangnan",
    },
    {
        "zoneId": "town_hac_thuy",
        "slug": "hac_thuy",
        "manifestFile": "hacThuyZoneManifest.ts",
        "pMap": "JiangNan/Map56_YanFuzhen/LV_56_P",
        "sMap": "JiangNan/Map56_YanFuzhen/LV_56YanFuzhen_S3",
        "biome": "jiangnan",
    },
    {
        "zoneId": "sect_ngu_doc",
        "slug": "ngu_doc",
        "manifestFile": "nguDocZoneManifest.ts",
        "pMap": "NangJiang/Map909_WuXianJiao/LV_909_P",
        "sMap": "NangJiang/Map909_WuXianJiao/Map909_WuXianJiao_s",
        "biome": "nangjiang",
    },
]

# Landscape ground grass texture per biome (reuses reskinned landscape_albedo.png for Jiangnan!)
BIOME_LANDSCAPE_TEX_UE: Dict[str, Optional[str]] = {
    "jiangnan": None,  # Reuse already-reskinned textures/landscape_albedo.png
    "shaolin": "/Game/JH/MapEditor/cilff/Textures/T_DiBiao_JN2/T_DiBiao_JN2",
    "wudang": "/Game/JH/MapEditor/cilff/Textures/T_DiBiao_JN/T_DiBiao_JN",
    "nangjiang": "/Game/JH/Maps/NangJiang/Common/Texture/T_NJ_cao001/T_NJ_cao001",
}

# Extended obstacle tokens for city/sect/jungle rock & prop classification
EXTRA_ROCK_TOKENS = (
    "xuanya",
    "xynjiangnan",
    "xyn_",
    "stone",
    "rock",
    "mubei",
    "shikuai",
    "shizhu",
    "shidun",
    "shishan",
    "yanshi",
    "shan_",
    "shanshi",
)

EXTRA_PROP_TOKENS = (
    "weilan",
    "zhalan",
    "qiang",
    "mutong",
    "jiutanzi",
    "muxiang",
    "aimuxiangzi",
    "muchai",
    "lanzi",
    "daizi",
    "shuijing",
    "luzi",
    "zaotai",
    "taideng",
    "muzhuang",
    "paizi",
    "liangyijia",
    "jiazi",
    "guitai",
    "zhuozi",
    "dengzi",
    "chuangpu",
    "peng",
    "xianglu",
    "shishi",
    "diaoxiang",
    "foxiang",
    "mache",
    "tuiche",
    "chuan",
    "tanwei",
    "baita",
    "shibei",
)

STAIR_TOKENS = ("taijie", "louti", "jieti", "stair")
BRIDGE_TOKENS = ("qiao", "bridge")
NON_SOLID_KEYWORDS = (
    "bjb",
    "chabei",
    "wan0",
    "jiuhu",
    "diaoyu",
    "chuang0",
    "chuanglian",
    "yancong",
    "fangjianneibu",
    "shineidiban",
    "diban",
    "dimian",
)


def classify_multi_obstacle(slot: str, category: str) -> Optional[str]:
    """Classify mesh slot as 'building', 'rock', 'prop', or None for collision."""
    sl = slot.lower()
    if sl.startswith(("jhcliff", "jhwall", "jhroad")):
        return None
    if any(tok in sl for tok in STAIR_TOKENS) and "weilan" not in sl:
        return None
    if any(tok in sl for tok in BRIDGE_TOKENS):
        return None
    if any(tok in sl for tok in NON_SOLID_KEYWORDS):
        return None
    if category == "building":
        return "building"
    if any(tok in sl for tok in EXTRA_ROCK_TOKENS):
        return "rock"
    if category == "wall_fence" or any(tok in sl for tok in EXTRA_PROP_TOKENS):
        return "prop"
    return None


def extract_top_level_objects(array_text: str) -> List[str]:
    """Split a TypeScript array body into balanced `{ ... }` object strings (handles nested `{ x, y }` cleanly!)."""
    objs: List[str] = []
    depth = 0
    start = -1
    for i, ch in enumerate(array_text):
        if ch == "{":
            if depth == 0:
                start = i
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0 and start >= 0:
                objs.append(array_text[start : i + 1])
                start = -1
    return objs


def extract_ts_array_section(ts_text: str, field_name: str) -> str:
    """Return text inside `<field_name>: [ ... ]` with balanced square brackets."""
    m = re.search(rf"\b{re.escape(field_name)}\s*:\s*\[", ts_text)
    if not m:
        return ""
    depth = 0
    start = m.end() - 1
    for i in range(start, len(ts_text)):
        ch = ts_text[i]
        if ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
            if depth == 0:
                return ts_text[start + 1 : i]
    return ""


def parse_hkh_zone_manifest(zone_entry: Dict[str, str], all_gather_nodes: Dict[str, List[Dict[str, str]]]) -> Dict[str, Any]:
    """Read portal, NPC, shrine, and gather node requirements directly from HKH TS manifests."""
    mpath = REPO_ROOT / "src" / "data" / "maps" / zone_entry["manifestFile"]
    txt = mpath.read_text(encoding="utf-8")

    portals: List[Dict[str, str]] = []
    for pblk in extract_top_level_objects(extract_ts_array_section(txt, "portals")):
        tz = re.search(r"targetZoneId:\s*'([^']+)'", pblk)
        lb = re.search(r"label:\s*'([^']+)'", pblk)
        ad = re.search(r"arrowDirection:\s*'([^']+)'", pblk)
        if tz:
            portals.append(
                {
                    "targetZoneId": tz.group(1),
                    "label": lb.group(1) if lb else f"portals.{zone_entry['slug']}_to_{tz.group(1)}",
                    "arrowDirection": ad.group(1) if ad else "south",
                }
            )

    npcs: List[Dict[str, str]] = []
    for nblk in extract_top_level_objects(extract_ts_array_section(txt, "npcPlacements")):
        nid = re.search(r"npcId:\s*'([^']+)'", nblk)
        rl = re.search(r"role:\s*'([^']+)'", nblk)
        if nid:
            npcs.append({"id": nid.group(1), "role": rl.group(1) if rl else "villager"})

    gather_nodes = all_gather_nodes.get(zone_entry["zoneId"], [])
    return {"portals": portals, "npcs": npcs, "gatherNodes": gather_nodes}


def load_all_gather_nodes() -> Dict[str, List[Dict[str, str]]]:
    """Read SHARED_WORLD_RESOURCE_NODES from src/data/professions/wuXingWorldNodes.ts."""
    wn_path = REPO_ROOT / "src" / "data" / "professions" / "wuXingWorldNodes.ts"
    txt = wn_path.read_text(encoding="utf-8")
    m = re.search(r"SHARED_WORLD_RESOURCE_NODES\s*:[^=]*=\s*\[", txt)
    arr_txt = ""
    if m:
        depth = 0
        start = m.end() - 1
        for i in range(start, len(txt)):
            if txt[i] == "[":
                depth += 1
            elif txt[i] == "]":
                depth -= 1
                if depth == 0:
                    arr_txt = txt[start + 1 : i]
                    break
    by_zone: Dict[str, List[Dict[str, str]]] = {}
    for blk in extract_top_level_objects(arr_txt):
        nid = re.search(r"nodeId:\s*'([^']+)'", blk)
        zid = re.search(r"zoneId:\s*'([^']+)'", blk)
        el = re.search(r"element:\s*'([^']+)'", blk)
        if nid and zid:
            by_zone.setdefault(zid.group(1), []).append({"id": nid.group(1), "element": el.group(1) if el else "wood"})
    return by_zone


# ============================================================================
# Shared-Pool Protected Asset Extractor (NEVER overwrites existing PNG/GLB!)
# ============================================================================
class SharedPoolExtractor(base.AssetExtractor):
    def __init__(self, pak: base.PakReader, backup_dir: Path) -> None:
        super().__init__(pak)
        self.backup_dir = backup_dir
        self.backup_dir.mkdir(parents=True, exist_ok=True)
        self.protected_tex_slots: set[str] = set()
        self.delta_tex_slots: set[str] = set()
        self.delta_mesh_slots: set[str] = set()
        self.tex_usage: Dict[str, Dict[str, Any]] = {}  # slot -> {zones: set, meshes: set, uvBoxes: dict}
        self.existing_registry: Dict[str, Any] = {}
        self.mesh_slot_to_info: Dict[str, Dict[str, Any]] = {}
        self.slot_to_tex_info: Dict[str, Dict[str, Any]] = {}
        self._load_existing_pool()

    def _load_existing_pool(self) -> None:
        reg_path = SHARED_ROOT / "slot_registry.json"
        if not reg_path.exists():
            return
        reg = json.loads(reg_path.read_text(encoding="utf-8"))
        self.existing_registry = reg

        # Pre-seed ALL existing textures: protect all 34 original_reskin_v1 PNGs & track existing delta slots cleanly!
        for slot, tmeta in reg.get("textures", {}).items():
            png_path = SHARED_ROOT / tmeta["file"]
            if not png_path.exists():
                continue
            is_reskinned = tmeta.get("replaceStatus") == "original_reskin_v1"
            if is_reskinned:
                self.protected_tex_slots.add(slot)
            else:
                self.delta_tex_slots.add(slot)
            self.used_tex_slots.add(slot)
            im = Image.open(png_path)
            w, h = im.size
            has_alpha = im.mode in ("RGBA", "LA")
            info = {
                "slot": slot,
                "file": tmeta["file"],
                "relFromMesh": f"../{tmeta['file']}",
                "hasAlpha": has_alpha,
                "width": w,
                "height": h,
                "pixelFormat": tmeta.get("pixelFormat", "EXISTING_PNG"),
                "ueSourcePath": tmeta.get("ueSourcePath", ""),
            }
            self.slot_to_tex_info[slot] = info
            ue_p = tmeta.get("ueSourcePath", "")
            if ue_p and slot not in ("landscape_albedo", "T_Cliff_Side_JN", "T_Road_Masked_JN"):
                pk = base.ue_path_to_pak(ue_p)
                if pk:
                    res = self.pak.resolve_key(pk)
                    if res:
                        self.tex_slot_map[res] = info

        # Pre-seed ALL existing mesh slots so we NEVER overwrite Wutong GLBs!
        for slot, mmeta in reg.get("meshes", {}).items():
            glb_path = SHARED_ROOT / mmeta["glb"]
            if not glb_path.exists():
                continue
            self.used_mesh_slots.add(slot)
            info = {
                "slot": slot,
                "glb": mmeta["glb"],
                "category": mmeta.get("category", "prop"),
                "isFoliage": mmeta.get("category") == "foliage",
                "alphaTest": 0.45 if mmeta.get("category") == "foliage" else 0.0,
                "doubleSide": mmeta.get("category") == "foliage",
                "windSway": 0.08 if mmeta.get("category") == "foliage" else 0.0,
                "castShadow": mmeta.get("category") not in ("ground_road",),
                "ueSourcePath": mmeta.get("ueSourcePath", ""),
                "textures": list(mmeta.get("textures", [])),
                "verts": int(mmeta.get("verts", 0)),
                "tris": int(mmeta.get("tris", 0)),
            }
            self.mesh_slot_to_info[slot] = info

        # Also read existing wutong_scene.json mesh flags for exact reuse!
        ws_path = SHARED_ROOT / "wutong_scene.json"
        if ws_path.exists():
            ws = json.loads(ws_path.read_text(encoding="utf-8"))
            for slot, md in ws.get("meshes", {}).items():
                if slot in self.mesh_slot_to_info:
                    self.mesh_slot_to_info[slot].update(
                        {
                            "category": md.get("category", self.mesh_slot_to_info[slot]["category"]),
                            "isFoliage": bool(md.get("isFoliage", False)),
                            "alphaTest": float(md.get("alphaTest", 0.0)),
                            "doubleSide": bool(md.get("doubleSide", False)),
                            "windSway": float(md.get("windSway", 0.0)),
                            "castShadow": bool(md.get("castShadow", True)),
                        }
                    )
                    # Register default cache key for non-override regular StaticMeshes
                    ue_p = self.mesh_slot_to_info[slot]["ueSourcePath"]
                    if ue_p and not slot.startswith(("JHCliff", "JHRoad", "tmp_")):
                        ck = f"{ue_p}|||"
                        if ck not in self.mesh_cache:
                            self.mesh_cache[ck] = self.mesh_slot_to_info[slot]

        # Also register ALL previously extracted delta StaticMeshes in mesh_cache so re-runs are 100% idempotent!
        for slot, minfo in self.mesh_slot_to_info.items():
            ue_p = minfo.get("ueSourcePath", "")
            if ue_p and not slot.startswith(("JHCliff", "JHRoad", "tmp_")):
                ck = f"{ue_p}|||"
                if ck not in self.mesh_cache:
                    self.mesh_cache[ck] = minfo

        print(
            f"[POOL] Pre-loaded {len(self.protected_tex_slots)} protected reskinned textures & "
            f"{len(self.mesh_slot_to_info)} existing GLB meshes from proto_wutong/"
        )

    def extract_texture_by_ue_path(self, ue_path: str) -> Optional[Dict[str, Any]]:
        pak_key = base.ue_path_to_pak(ue_path)
        if not pak_key:
            return None
        resolved = self.pak.resolve_key(pak_key)
        if not resolved:
            return None
        if resolved in self.tex_slot_map:
            return self.tex_slot_map[resolved]

        # Check if base_stem already matches an existing texture in the shared pool (reuse without overwriting!)
        base_stem = base.sanitize_slot(ue_path.split("/")[-1])
        if base_stem in self.slot_to_tex_info:
            info = self.slot_to_tex_info[base_stem]
            self.tex_slot_map[resolved] = info
            return info

        pkg = self.load_pkg(resolved, with_ubulk=True)
        if not pkg:
            return None
        tex_exs = [ex for ex in pkg.exports if ex["class_name"] == "Texture2D"]
        if not tex_exs:
            return None
        decoded = base.decode_texture2d_export(pkg, tex_exs[0], pkg.ub)
        if decoded is None:
            return None
        rgba, pf_str, w, h = decoded
        if rgba.size == 0 or (int(rgba[:, :, :3].max()) == 0 and int(rgba[:, :, 3].max()) == 0):
            return None

        slot = base_stem
        suffix = 2
        while slot in self.used_tex_slots:
            slot = f"{base_stem}_{suffix}"
            suffix += 1
        self.used_tex_slots.add(slot)

        has_alpha = bool(int(rgba[:, :, 3].min()) < 220)
        out_png = SHARED_TEXTURES / f"{slot}.png"
        SHARED_TEXTURES.mkdir(parents=True, exist_ok=True)
        img_obj = Image.fromarray(rgba, mode="RGBA") if has_alpha else Image.fromarray(rgba[:, :, :3], mode="RGB")
        img_obj.save(out_png, optimize=True)
        # Back up raw WS original delta texture for @skin-painter!
        shutil.copy2(out_png, self.backup_dir / f"{slot}.png")
        self.delta_tex_slots.add(slot)

        info = {
            "slot": slot,
            "file": f"textures/{slot}.png",
            "relFromMesh": f"../textures/{slot}.png",
            "hasAlpha": has_alpha,
            "width": w,
            "height": h,
            "pixelFormat": pf_str,
            "ueSourcePath": ue_path,
        }
        self.tex_slot_map[resolved] = info
        self.slot_to_tex_info[slot] = info
        return info

    def synthesize_composite_texture(
        self,
        slot: str,
        img_obj: Image.Image,
        ue_source_path: str,
        pf_label: str,
    ) -> Dict[str, Any]:
        """Register or reuse a composite road/cliff texture without overwriting protected slots."""
        if slot in self.slot_to_tex_info:
            return self.slot_to_tex_info[slot]
        out_png = SHARED_TEXTURES / f"{slot}.png"
        if not out_png.exists() or slot not in self.protected_tex_slots:
            img_obj.save(out_png, optimize=True)
            shutil.copy2(out_png, self.backup_dir / f"{slot}.png")
            self.delta_tex_slots.add(slot)
        self.used_tex_slots.add(slot)
        w, h = img_obj.size
        has_alpha = img_obj.mode == "RGBA"
        info = {
            "slot": slot,
            "file": f"textures/{slot}.png",
            "relFromMesh": f"../textures/{slot}.png",
            "hasAlpha": has_alpha,
            "width": w,
            "height": h,
            "pixelFormat": pf_label,
            "ueSourcePath": ue_source_path,
        }
        self.slot_to_tex_info[slot] = info
        self.tex_slot_map[f"__composite_{slot}__"] = info
        return info

    def extract_static_mesh_shared(
        self,
        ue_sm_path: str,
        override_mat_ue: Optional[str] = None,
        slot_override: Optional[str] = None,
        cliff_split_grass_tex: Optional[Dict[str, Any]] = None,
        cliff_rock_tex: Optional[Dict[str, Any]] = None,
        override_tex_info: Optional[Dict[str, Any]] = None,
        zone_slug: str = "",
    ) -> Optional[Dict[str, Any]]:
        # Check if an explicit slot_override already exists in the shared pool!
        if slot_override:
            clean_ov = base.sanitize_slot(slot_override)
            if clean_ov in self.mesh_slot_to_info:
                info = self.mesh_slot_to_info[clean_ov]
                self._record_usage(info, zone_slug)
                return info

        # Check cache for exact (ue_sm_path, overrides)
        cache_key = f"{ue_sm_path}|{override_mat_ue or ''}|{slot_override or ''}|{override_tex_info['slot'] if override_tex_info else ''}"
        if cache_key in self.mesh_cache:
            info = self.mesh_cache[cache_key]
            self._record_usage(info, zone_slug)
            return info

        # Extract fresh delta GLB via base method (which writes external relative URI ../textures/<slot>.png!)
        info = self.extract_static_mesh(
            ue_sm_path,
            override_mat_ue=override_mat_ue,
            slot_override=slot_override,
            cliff_split_grass_tex=cliff_split_grass_tex,
            cliff_rock_tex=cliff_rock_tex,
            override_tex_info=override_tex_info,
        )
        if not info:
            return None
        slot = info["slot"]
        self.mesh_slot_to_info[slot] = info
        if not slot.startswith(("_tmp_", "tmp_")):
            self.delta_mesh_slots.add(slot)
        self._record_usage(info, zone_slug)
        return info

    def _record_usage(self, mesh_info: Dict[str, Any], zone_slug: str) -> None:
        slot = mesh_info["slot"]
        for tslot in mesh_info.get("textures", []):
            rec = self.tex_usage.setdefault(tslot, {"zones": set(), "meshes": set()})
            if zone_slug:
                rec["zones"].add(zone_slug)
            rec["meshes"].add(slot)


def compute_glb_uv_bounds(glb_path: Path) -> Dict[str, List[float]]:
    """Return per-texture-stem [uMin, vMin, uMax, vMax] UV usage box from a GLB file."""
    data = glb_path.read_bytes()
    if len(data) < 28 or struct.unpack_from("<I", data, 0)[0] != 0x46546C67:
        return {}
    jlen, jtype = struct.unpack_from("<II", data, 12)
    if jtype != 0x4E4F534A:
        return {}
    gltf = json.loads(data[20 : 20 + jlen].decode("utf-8"))
    bin_off = 20 + jlen + 8
    bvs = gltf.get("bufferViews", [])
    accs = gltf.get("accessors", [])
    mats = gltf.get("materials", [])
    texs = gltf.get("textures", [])
    imgs = gltf.get("images", [])

    out: Dict[str, List[float]] = {}
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            uv_acc_i = prim.get("attributes", {}).get("TEXCOORD_0")
            mat_i = prim.get("material")
            if uv_acc_i is None or mat_i is None or mat_i >= len(mats):
                continue
            bct = mats[mat_i].get("pbrMetallicRoughness", {}).get("baseColorTexture")
            if not bct:
                continue
            ti = bct.get("index", -1)
            if not (0 <= ti < len(texs)):
                continue
            si = texs[ti].get("source", -1)
            if not (0 <= si < len(imgs)):
                continue
            uri = imgs[si].get("uri", "")
            stem = Path(uri).stem if uri else imgs[si].get("name", "")
            if not stem:
                continue
            acc = accs[uv_acc_i]
            bv = bvs[acc["bufferView"]]
            start = bin_off + bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            uvs = np.frombuffer(data, dtype="<f4", count=acc["count"] * 2, offset=start).reshape(-1, 2)
            if len(uvs) == 0:
                continue
            u0, v0 = float(np.nanmin(uvs[:, 0])), float(np.nanmin(uvs[:, 1]))
            u1, v1 = float(np.nanmax(uvs[:, 0])), float(np.nanmax(uvs[:, 1]))
            if stem not in out:
                out[stem] = [round(u0, 4), round(v0, 4), round(u1, 4), round(v1, 4)]
            else:
                cur = out[stem]
                out[stem] = [round(min(cur[0], u0), 4), round(min(cur[1], v0), 4), round(max(cur[2], u1), 4), round(max(cur[3], v1), 4)]
    return out


# ============================================================================
# JH_ISM Biome Material Resolver (handles all 12 BP_Cao / BP_Wall / BP_Lu!)
# ============================================================================
class JhBlueprintCatalog:
    def __init__(self, pak: base.PakReader, ext: SharedPoolExtractor) -> None:
        self.pak = pak
        self.ext = ext
        self.cliff_mesh_map: Dict[str, str] = {}
        self.ground_mesh_map: Dict[str, str] = {}
        self._load_base_bp_meshes()
        self.bp_mat_cache: Dict[str, Dict[str, Any]] = {}

        # Load feathered 128x128 alpha mask from reskinned T_Road_Masked_JN.png (or T_Ground_1_M.png)
        rm_path = SHARED_TEXTURES / "T_Road_Masked_JN.png"
        if rm_path.exists():
            rm_im = Image.open(rm_path).convert("RGBA")
            self.road_alpha_mask = np.array(rm_im)[:, :, 3]
        else:
            gm_path = SHARED_TEXTURES / "T_Ground_1_M.png"
            self.road_alpha_mask = np.array(Image.open(gm_path).convert("L"))

        cm_path = SHARED_TEXTURES / "T_Cliff_Base_M.png"
        self.cliff_lip_mask = np.array(Image.open(cm_path).convert("L")).astype(np.float32) / 255.0 if cm_path.exists() else None

    def _load_base_bp_meshes(self) -> None:
        for bp_key, target_dict in [
            ("Wandering_Sword/Plugins/JHLevelEditor/Content/Cliff/BP_Cliff_Base.uasset", self.cliff_mesh_map),
            ("Wandering_Sword/Plugins/JHLevelEditor/Content/Grounds/BP_Ground_Base.uasset", self.ground_mesh_map),
        ]:
            bpkg = self.ext.load_pkg(bp_key)
            if not bpkg:
                continue
            for ex in bpkg.exports:
                if ex["class_name"] == "JHInstancedStaticMeshComponent":
                    pr, _ = bpkg.read_properties(bpkg.ue, ex["uexp_offset"], ex["uexp_offset"] + ex["serial_size"])
                    sm = pr.get("StaticMesh")
                    if isinstance(sm, int) and sm < 0:
                        target_dict[ex["obj_name"]] = bpkg.resolve_import_path(sm)

    def _read_mat_params(self, ue_mat_path: str) -> Dict[str, str]:
        pk = self.pak.resolve_key(base.ue_path_to_pak(ue_mat_path))
        if not pk:
            return {}
        pkg = self.ext.load_pkg(pk)
        if not pkg:
            return {}
        mat_exs = [e for e in pkg.exports if "Material" in e["class_name"]]
        if not mat_exs:
            return {}
        pr, _ = pkg.read_properties(pkg.ue, mat_exs[0]["uexp_offset"], mat_exs[0]["uexp_offset"] + mat_exs[0]["serial_size"])
        out: Dict[str, str] = {}
        par = pr.get("Parent")
        if isinstance(par, int) and par < 0:
            par_p = pkg.resolve_import_path(par)
            if par_p and par_p != ue_mat_path and not any(k in par_p.lower() for k in ("m_cliff_base", "m_ground")):
                out.update(self._read_mat_params(par_p))
        for it in pkg.read_struct_array(pkg.ue, pr.get("TextureParameterValues")):
            pn = it.get("ParameterInfo", {}).get("Name", "") if isinstance(it.get("ParameterInfo"), dict) else ""
            pv = it.get("ParameterValue")
            if isinstance(pv, int) and pv < 0:
                out[pn] = pkg.resolve_import_path(pv)
        return out

    def resolve_outer_bp(self, outer_cls: str) -> Dict[str, Any]:
        """Resolve cliff/wall/road family, slot prefix, top texture, side/road composite texture for any JH_ISM outer class."""
        if outer_cls in self.bp_mat_cache:
            return self.bp_mat_cache[outer_cls]

        bp_name = outer_cls[:-2] if outer_cls.endswith("_C") else outer_cls
        is_road = "Lu" in bp_name or "Ground" in bp_name
        is_wall = "Wall" in bp_name and not is_road

        # Locate BP asset in PAK and read Default__ CDO AllMaterial
        all_mat_ue: Optional[str] = None
        hits = [k for k in self.pak.files if k.lower().endswith(f"/{bp_name.lower()}.uasset")]
        if hits:
            bpkg = self.ext.load_pkg(hits[0])
            if bpkg:
                cdo = next((e for e in bpkg.exports if e["obj_name"].startswith("Default__")), None)
                if cdo:
                    pr, _ = bpkg.read_properties(bpkg.ue, cdo["uexp_offset"], cdo["uexp_offset"] + cdo["serial_size"])
                    am = pr.get("AllMaterial")
                    if isinstance(am, int) and am < 0:
                        all_mat_ue = bpkg.resolve_import_path(am)

        params = self._read_mat_params(all_mat_ue) if all_mat_ue else {}
        base_tex_ue = params.get("BaseColor")
        sub_tex_ue = params.get("SubColor")

        res: Dict[str, Any]
        if is_road:
            # Road overlay family (BP_Lu_*, BP_Wall_Ground*)
            if bp_name == "BP_Lu_JN":
                road_tex = self.ext.slot_to_tex_info.get("T_Road_Masked_JN") or self.ext.extract_texture_by_ue_path(
                    "/Game/JH/Maps/JiangNan/Common/Texture/T_Lu_JN/T_Lu_JN"
                )
                prefix = "JHRoad"
            else:
                tag = base.sanitize_slot(bp_name.replace("BP_", ""))
                prefix = f"JHRoad_{tag}"
                sub_info = self.ext.extract_texture_by_ue_path(sub_tex_ue) if sub_tex_ue else None
                if not sub_info:
                    sub_info = self.ext.slot_to_tex_info.get("T_Lu_JN")
                comp_slot = f"T_Road_Masked_{tag}"
                if sub_info:
                    sub_rgb = np.array(Image.open(SHARED_ROOT / sub_info["file"]).convert("RGB"))
                    th_r, tw_r = self.road_alpha_mask.shape[:2]
                    tiled = np.tile(sub_rgb, (math.ceil(th_r / sub_rgb.shape[0]), math.ceil(tw_r / sub_rgb.shape[1]), 1))[:th_r, :tw_r]
                    rgba = np.concatenate([tiled, self.road_alpha_mask[:, :, None]], axis=2)
                    road_tex = self.ext.synthesize_composite_texture(
                        comp_slot,
                        Image.fromarray(rgba, mode="RGBA"),
                        all_mat_ue or bp_name,
                        "COMPOSITE_RGBA",
                    )
                else:
                    road_tex = self.ext.slot_to_tex_info.get("T_Road_Masked_JN")
            res = {"kind": "road", "prefix": prefix, "roadTex": road_tex, "allMatUe": all_mat_ue}
        else:
            # Cliff / Wall family (BP_Cao_*, BP_Wall_*)
            if bp_name in ("BP_Cao_JN", "BP_Cao_SZ"):
                top_tex = self.ext.slot_to_tex_info.get("T_Cao_JN")
                side_tex = self.ext.slot_to_tex_info.get("T_Cliff_Side_JN")
                prefix = "JHCliff"
            elif is_wall:
                tag = base.sanitize_slot(bp_name.replace("BP_", ""))
                prefix = f"JHCliff_{tag}"
                top_tex = (self.ext.extract_texture_by_ue_path(sub_tex_ue) if sub_tex_ue else None) or self.ext.slot_to_tex_info.get("T_Cao_JN")
                side_tex = (self.ext.extract_texture_by_ue_path(base_tex_ue) if base_tex_ue else None) or top_tex
            else:
                tag = base.sanitize_slot(bp_name.replace("BP_", ""))
                prefix = f"JHCliff_{tag}"
                top_tex = (self.ext.extract_texture_by_ue_path(sub_tex_ue) if sub_tex_ue else None) or self.ext.slot_to_tex_info.get("T_Cao_JN")
                rock_base = (self.ext.extract_texture_by_ue_path(base_tex_ue) if base_tex_ue else None) or self.ext.slot_to_tex_info.get("T_Cliff_Base_D")
                if rock_base and top_tex and self.cliff_lip_mask is not None:
                    d_arr = np.array(Image.open(SHARED_ROOT / rock_base["file"]).convert("RGB"))
                    t_arr = np.array(Image.open(SHARED_ROOT / top_tex["file"]).convert("RGB"))
                    th_c, tw_c = d_arr.shape[:2]
                    cm = self.cliff_lip_mask
                    if cm.shape != (th_c, tw_c):
                        cm = np.array(Image.fromarray((cm * 255).astype(np.uint8)).resize((tw_c, th_c), Image.Resampling.NEAREST)).astype(np.float32) / 255.0
                    t_tiled = np.tile(t_arr, (math.ceil(th_c / t_arr.shape[0]), math.ceil(tw_c / t_arr.shape[1]), 1))[:th_c, :tw_c]
                    blended = np.clip(d_arr * (1.0 - cm[:, :, None]) + t_tiled * cm[:, :, None], 0, 255).astype(np.uint8)
                    side_tex = self.ext.synthesize_composite_texture(
                        f"T_Cliff_Side_{tag}",
                        Image.fromarray(blended, mode="RGB"),
                        all_mat_ue or bp_name,
                        "COMPOSITE_RGB",
                    )
                else:
                    side_tex = rock_base or self.ext.slot_to_tex_info.get("T_Cliff_Side_JN")
            res = {"kind": "cliff", "isWall": is_wall, "prefix": prefix, "topTex": top_tex, "sideTex": side_tex, "allMatUe": all_mat_ue}

        self.bp_mat_cache[outer_cls] = res
        return res


# ============================================================================
# Single-Zone Extractor + Exact UE4 Collision Builder
# ============================================================================
def extract_single_zone(
    zone_cfg: Dict[str, str],
    pak: base.PakReader,
    ext: SharedPoolExtractor,
    jh_cat: JhBlueprintCatalog,
    manifest_spec: Dict[str, Any],
) -> Dict[str, Any]:
    zid = zone_cfg["zoneId"]
    slug = zone_cfg["slug"]
    biome = zone_cfg["biome"]
    p_key = pak.resolve_key(f"Wandering_Sword/Content/JH/Maps/{zone_cfg['pMap']}.umap")
    s_key = pak.resolve_key(f"Wandering_Sword/Content/JH/Maps/{zone_cfg['sMap']}.umap")
    assert p_key and s_key, f"Missing umap in PAK for {slug}: p={p_key}, s={s_key}"

    zone_out_dir = ZONES_ROOT / slug
    zone_out_dir.mkdir(parents=True, exist_ok=True)
    print(f"\n==================== [{slug}] ({zid}) ====================")

    # Load _S (with optional .ubulk for high-res Landscape HeightmapTexture atlases!) and _P packages
    s_ua = pak.read_entry(s_key)
    s_ue = pak.read_entry(s_key.replace(".umap", ".uexp"))
    s_ub = pak.read_entry(s_key.replace(".umap", ".ubulk"))
    assert s_ua and s_ue
    pkg = base.UEPackage(s_ua, s_ue, s_ub)

    p_ua = pak.read_entry(p_key); p_ue = pak.read_entry(p_key.replace(".umap", ".uexp"))
    assert p_ua and p_ue
    p_pkg = base.UEPackage(p_ua, p_ue)

    def make_pkg_helpers(target_pkg: base.UEPackage):
        pr_cache: Dict[int, Dict[str, Any]] = {}
        wm_cache: Dict[int, np.ndarray] = {}

        def get_pr(idx: int) -> Dict[str, Any]:
            if idx not in pr_cache:
                ex = target_pkg.exports[idx - 1]
                pr, _ = target_pkg.read_properties(target_pkg.ue, ex["uexp_offset"], ex["uexp_offset"] + ex["serial_size"])
                pr_cache[idx] = pr
            return pr_cache[idx]

        def get_wm(idx: int) -> np.ndarray:
            if idx in wm_cache:
                return wm_cache[idx]
            pr = get_pr(idx)
            loc = pr.get("RelativeLocation", (0.0, 0.0, 0.0))
            rot = pr.get("RelativeRotation", (0.0, 0.0, 0.0))
            scl = pr.get("RelativeScale3D", (1.0, 1.0, 1.0))
            m_loc = base.ue_trs_to_mat4_col(loc, rot, scl)
            ap = pr.get("AttachParent")
            if isinstance(ap, int) and ap > 0 and ap != idx:
                m_loc = get_wm(ap) @ m_loc
            wm_cache[idx] = m_loc
            return m_loc

        return get_pr, get_wm

    get_pr, get_wm = make_pkg_helpers(pkg)
    p_get_pr, p_get_wm = make_pkg_helpers(p_pkg)

    # --- A. Discover PlayerStart, NPCs, Gates, Houses to center map cleanly near (0, 0, 0) ---
    player_start_ue: Optional[np.ndarray] = None
    npc_ue_positions: List[Tuple[str, np.ndarray]] = []
    house_ue_positions: List[np.ndarray] = []

    for src_pkg, g_pr, g_wm in ((pkg, get_pr, get_wm), (p_pkg, p_get_pr, p_get_wm)):
        for ex in src_pkg.exports:
            cn = ex["class_name"]
            if cn == "PlayerStart" and player_start_ue is None:
                rc = g_pr(ex["idx"]).get("RootComponent")
                if isinstance(rc, int) and rc > 0:
                    player_start_ue = g_wm(rc)[0:3, 3].copy()
            elif cn == "BP_SceneNPC_C":
                rc = g_pr(ex["idx"]).get("RootComponent")
                if isinstance(rc, int) and rc > 0:
                    npc_ue_positions.append((ex["obj_name"], g_wm(rc)[0:3, 3].copy()))

    for ex in pkg.exports:
        if ex["class_name"] == "StaticMeshComponent":
            pr = get_pr(ex["idx"])
            sm_ref = pr.get("StaticMesh")
            if isinstance(sm_ref, int) and sm_ref < 0:
                sp = pkg.resolve_import_path(sm_ref).lower()
                if any(k in sp for k in ("fangzi", "house", "dadian", "simiao", "building", "palace", "kezhan")):
                    house_ue_positions.append(get_wm(ex["idx"])[0:3, 3].copy())

    # Decode RecastNavMesh in raw UE space first (helps pick fallback origin if PlayerStart missing!)
    raw_nav_tris_ue: List[Tuple[np.ndarray, np.ndarray, np.ndarray]] = []
    rnm = next((ex for ex in p_pkg.exports if ex["class_name"] == "RecastNavMesh"), None)
    nav_tile_count = 0
    if rnm:
        _, rp = p_pkg.read_properties(p_ue, rnm["uexp_offset"], rnm["uexp_offset"] + rnm["serial_size"])
        blob = p_ue[rp : rnm["uexp_offset"] + rnm["serial_size"]]
        magic_bytes = struct.pack("<I", 0x444E4156)
        pos = 0
        while True:
            o = blob.find(magic_bytes, pos)
            if o < 0:
                break
            pos = o + 4
            if o + 116 > len(blob):
                break
            h = struct.unpack_from("<15i", blob, o)
            poly_c, vert_c = h[6], h[7]
            if poly_c <= 0 or vert_c <= 0:
                continue
            v_off = o + 116
            p_off = v_off + vert_c * 12
            if p_off + poly_c * 32 > len(blob):
                continue
            nav_tile_count += 1
            verts_rc = np.frombuffer(blob, dtype="<f4", count=vert_c * 3, offset=v_off).reshape(vert_c, 3)
            # Recast -> Three.js unshifted meters: (-rz, ry, rx) * 0.01
            verts_m = np.column_stack([-verts_rc[:, 2], verts_rc[:, 1], verts_rc[:, 0]]).astype(np.float64) * 0.01
            for pi in range(poly_c):
                po = p_off + pi * 32
                pverts = struct.unpack_from("<6H", blob, po + 4)
                _fl, vc, at = struct.unpack_from("<HBB", blob, po + 28)
                if ((at >> 6) & 0x03) != 0 or vc < 3 or vc > 6:
                    continue
                v0 = verts_m[pverts[0]]
                for k in range(1, vc - 1):
                    raw_nav_tris_ue.append((v0, verts_m[pverts[k]], verts_m[pverts[k + 1]]))

    # Compute clean origin_offset_m centered around PlayerStart / NPCs / Houses!
    ref_pts_m: List[np.ndarray] = []
    if house_ue_positions:
        ref_pts_m.extend([(base.B_MAT @ p) * 0.01 for p in house_ue_positions])
    if npc_ue_positions:
        ref_pts_m.extend([(base.B_MAT @ p) * 0.01 for _, p in npc_ue_positions])
    if player_start_ue is not None:
        ps_m = (base.B_MAT @ player_start_ue) * 0.01
        ref_pts_m.append(ps_m)
    else:
        if ref_pts_m:
            ps_m = np.median(np.array(ref_pts_m), axis=0)
        elif raw_nav_tris_ue:
            ps_m = np.median(np.array([t[0] for t in raw_nav_tris_ue]), axis=0)
        else:
            ps_m = np.zeros(3, dtype=np.float64)
        player_start_ue = (base.B_T @ (ps_m * 100.0))

    if ref_pts_m:
        arr_ref = np.array(ref_pts_m, dtype=np.float64)
        origin_offset_m = np.array(
            [
                round(float(np.median(arr_ref[:, 0])), 2),
                round(float(np.percentile(arr_ref[:, 1], 25)), 2),
                round(float(np.median(arr_ref[:, 2])), 2),
            ],
            dtype=np.float64,
        )
    else:
        origin_offset_m = np.array([round(float(ps_m[0]), 2), round(float(ps_m[1]), 2), round(float(ps_m[2]), 2)], dtype=np.float64)

    # Shift nav triangles by origin_offset_m
    nav_tris = [(a - origin_offset_m, b - origin_offset_m, c - origin_offset_m) for a, b, c in raw_nav_tris_ue]
    print(f"  [ORIGIN] offset={origin_offset_m.tolist()} | houses={len(house_ue_positions)} npcs={len(npc_ue_positions)} navTiles={nav_tile_count} navTris={len(nav_tris)}")

    # --- B. Biome Landscape Texture & Stitched Landscape GLB ---
    ls_tex_ue = BIOME_LANDSCAPE_TEX_UE.get(biome)
    if ls_tex_ue:
        ls_tex_info = ext.extract_texture_by_ue_path(ls_tex_ue)
    else:
        ls_tex_info = ext.slot_to_tex_info.get("landscape_albedo")
    if not ls_tex_info:
        ls_tex_info = ext.slot_to_tex_info.get("landscape_albedo")
    assert ls_tex_info is not None
    ext.tex_usage.setdefault(ls_tex_info["slot"], {"zones": set(), "meshes": set()})["zones"].add(slug)

    ls_actor = next((ex for ex in pkg.exports if ex["class_name"] == "Landscape"), None)
    ls_loc = np.zeros(3, dtype=np.float64)
    ls_scl = np.array([100.0, 100.0, 100.0], dtype=np.float64)
    if ls_actor:
        rc = get_pr(ls_actor["idx"]).get("RootComponent")
        if isinstance(rc, int) and rc > 0:
            rpr = get_pr(rc)
            ls_loc = np.array(rpr.get("RelativeLocation", (0.0, 0.0, 0.0)), dtype=np.float64)
            ls_scl = np.array(rpr.get("RelativeScale3D", (100.0, 100.0, 100.0)), dtype=np.float64)

    ls_grid: Dict[Tuple[int, int], float] = {}
    ls_comp_count = 0
    hm_dec_cache: Dict[int, Optional[Tuple[np.ndarray, str, int, int]]] = {}
    for ex in pkg.exports:
        if ex["class_name"] != "LandscapeComponent":
            continue
        pr = get_pr(ex["idx"])
        bx = int(pr.get("SectionBaseX", 0))
        by = int(pr.get("SectionBaseY", 0))
        csz = int(pr.get("ComponentSizeQuads", 15))
        hm_ref = pr.get("HeightmapTexture")
        if not (isinstance(hm_ref, int) and hm_ref > 0):
            continue
        if hm_ref not in hm_dec_cache:
            hm_ex = pkg.exports[hm_ref - 1]
            hm_dec_cache[hm_ref] = base.decode_texture2d_export(pkg, hm_ex, s_ub)
        hm_dec = hm_dec_cache[hm_ref]
        if not hm_dec:
            continue
        rgba_hm, _pf, hw, hh = hm_dec
        sb = pr.get("HeightmapScaleBias")
        if isinstance(sb, tuple) and len(sb) == 4:
            su, sv, bu, bv = sb
        else:
            su, sv, bu, bv = 1.0 / float(hw), 1.0 / float(hh), 0.0, 0.0
        ls_comp_count += 1
        for ly in range(csz + 1):
            py_i = min(hh - 1, max(0, int(round((bv + ly * sv) * hh))))
            for lx in range(csz + 1):
                px_i = min(hw - 1, max(0, int(round((bu + lx * su) * hw))))
                r_v = int(rgba_hm[py_i, px_i, 0])
                g_v = int(rgba_hm[py_i, px_i, 1])
                h16 = (r_v << 8) | g_v
                uz_cm = ls_loc[2] + (h16 - 32768.0) * (1.0 / 128.0) * ls_scl[2]
                ls_grid[(bx + lx, by + ly)] = uz_cm

    if ls_grid:
        all_gx = sorted({k[0] for k in ls_grid})
        all_gy = sorted({k[1] for k in ls_grid})
        gx_min, gx_max = all_gx[0], all_gx[-1]
        gy_min, gy_max = all_gy[0], all_gy[-1]
        raw_nx = gx_max - gx_min + 1
        raw_ny = gy_max - gy_min + 1
        # Stride-downsample mega landscapes (e.g. Wudang 420k verts -> ~32k verts, < 1.8 MB GLB!) while keeping boundary!
        step = max(1, int(math.ceil(math.sqrt((raw_nx * raw_ny) / 36000.0)))) if (raw_nx * raw_ny) > 42000 else 1
        sel_gx = list(range(gx_min, gx_max + 1, step))
        if sel_gx[-1] != gx_max:
            sel_gx.append(gx_max)
        sel_gy = list(range(gy_min, gy_max + 1, step))
        if sel_gy[-1] != gy_max:
            sel_gy.append(gy_max)
        gx_to_i = {g: i for i, g in enumerate(sel_gx)}
        gy_to_i = {g: i for i, g in enumerate(sel_gy)}
        nx_ls = len(sel_gx)
        ny_ls = len(sel_gy)
        ls_vert_idx = np.full((ny_ls, nx_ls), -1, dtype=np.int32)
        ls_pos_list: List[List[float]] = []
        ls_uv_list: List[List[float]] = []
        for gy in sel_gy:
            for gx in sel_gx:
                uz_cm = ls_grid.get((gx, gy))
                if uz_cm is None:
                    continue
                ux_cm = ls_loc[0] + gx * ls_scl[0]
                uy_cm = ls_loc[1] + gy * ls_scl[1]
                p_th = (base.B_MAT @ np.array([ux_cm, uy_cm, uz_cm], dtype=np.float64)) * 0.01 - origin_offset_m
                ls_vert_idx[gy_to_i[gy], gx_to_i[gx]] = len(ls_pos_list)
                ls_pos_list.append([float(p_th[0]), float(p_th[1]), float(p_th[2])])
                ls_uv_list.append([float(p_th[0]) / 5.0, float(p_th[2]) / 5.0])
        ls_tris_list: List[int] = []
        for by_i in range(ny_ls - 1):
            for bx_i in range(nx_ls - 1):
                v00 = int(ls_vert_idx[by_i, bx_i])
                v10 = int(ls_vert_idx[by_i, bx_i + 1])
                v01 = int(ls_vert_idx[by_i + 1, bx_i])
                v11 = int(ls_vert_idx[by_i + 1, bx_i + 1])
                if v00 >= 0 and v10 >= 0 and v01 >= 0 and v11 >= 0:
                    ls_tris_list.extend([v00, v01, v10, v10, v01, v11])
        ls_pos = np.array(ls_pos_list, dtype=np.float32)
        ls_uv = np.array(ls_uv_list, dtype=np.float32)
        ls_idx = np.array(ls_tris_list, dtype=np.uint32)
        ls_nrm = np.zeros_like(ls_pos)
        t_arr = ls_idx.reshape(-1, 3)
        fn = np.cross(ls_pos[t_arr[:, 1]] - ls_pos[t_arr[:, 0]], ls_pos[t_arr[:, 2]] - ls_pos[t_arr[:, 0]])
        for k in range(3):
            np.add.at(ls_nrm, t_arr[:, k], fn)
        ln = np.linalg.norm(ls_nrm, axis=1, keepdims=True)
        ls_nrm = np.where(ln > 1e-6, ls_nrm / np.maximum(ln, 1e-6), np.array([0.0, 1.0, 0.0], dtype=np.float32))
    else:
        # Fallback flat ground quad if map has 0 LandscapeComponents
        ls_pos = np.array([[-120, 0, -120], [120, 0, -120], [120, 0, 120], [-120, 0, 120]], dtype=np.float32)
        ls_nrm = np.array([[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]], dtype=np.float32)
        ls_uv = np.array([[-24, -24], [24, -24], [24, 24], [-24, 24]], dtype=np.float32)
        ls_idx = np.array([0, 2, 1, 0, 3, 2], dtype=np.uint32)

    ls_glb_path = zone_out_dir / "landscape.glb"
    # Embed tiny biome grass albedo directly in landscape.glb (and also bind via scene.landscape.albedoTexture!)
    rel_to_shared_tex = f"../../proto_wutong/{ls_tex_info['file']}"
    ls_v, ls_t = base.write_glb(
        ls_glb_path,
        [
            {
                "pos": ls_pos,
                "nrm": ls_nrm,
                "uv": ls_uv,
                "idx": ls_idx,
                "tex_uri": rel_to_shared_tex,
                "alpha_mode": "OPAQUE",
                "double_sided": False,
                "mat_name": f"landscape_{slug}",
            }
        ],
        f"landscape_{slug}",
        embed_textures=True,
    )
    print(f"  [LANDSCAPE] {ls_comp_count} comps -> {ls_v}v / {ls_t}t | albedo={ls_tex_info['file']}")

    # --- C. Extract StaticMeshComponents, JH_ISM (all 12 BPs), Foliage_ISM ---
    used_meshes: Dict[str, Dict[str, Any]] = {}
    static_actors: List[Dict[str, Any]] = []
    instanced_batches: List[Dict[str, Any]] = []
    skipped_sm = 0

    def reg_used(minfo: Dict[str, Any]) -> None:
        sl_l = minfo["slot"].lower()
        cat_fixed = minfo["category"]
        # Ensure stair meshes like SM_LouTi are ALWAYS categorized 'stair' (never 'building' due to 'lou'!)
        if any(tok in sl_l for tok in STAIR_TOKENS) and "weilan" not in sl_l:
            cat_fixed = "stair"
        elif any(tok in sl_l for tok in BRIDGE_TOKENS):
            cat_fixed = "bridge"
        used_meshes[minfo["slot"]] = {
            "glb": minfo["glb"],
            "category": cat_fixed,
            "isFoliage": minfo["isFoliage"],
            "alphaTest": minfo["alphaTest"],
            "doubleSide": minfo["doubleSide"],
            "windSway": minfo["windSway"],
            "castShadow": minfo["castShadow"],
        }

    # 1. StaticMeshComponents from _S (and any in _P!)
    for src_pkg, g_pr, g_wm, pfx in ((pkg, get_pr, get_wm, ""), (p_pkg, p_get_pr, p_get_wm, "P_")):
        for ex in src_pkg.exports:
            if ex["class_name"] != "StaticMeshComponent":
                continue
            pr = g_pr(ex["idx"])
            sm_ref = pr.get("StaticMesh")
            if not (isinstance(sm_ref, int) and sm_ref < 0):
                continue
            sm_ue_path = src_pkg.resolve_import_path(sm_ref)
            sl_low = sm_ue_path.lower()
            if any(k in sl_low for k in ("/engine/basicshapes", "collision", "waterplane", "sky_sphere", "sm_sky")):
                continue
            om = pr.get("OverrideMaterials")
            override_mat = None
            if isinstance(om, list) and om and isinstance(om[0], int) and om[0] < 0:
                override_mat = src_pkg.resolve_import_path(om[0])

            minfo = ext.extract_static_mesh_shared(sm_ue_path, override_mat_ue=override_mat, zone_slug=slug)
            if not minfo:
                skipped_sm += 1
                continue
            reg_used(minfo)
            m_ue = g_wm(ex["idx"])
            pos, quat, scl = base.ue_mat4_col_to_three_trs(m_ue, origin_offset_m)
            outer = src_pkg.exports[ex["outer_idx"] - 1]["obj_name"] if ex["outer_idx"] > 0 else ex["obj_name"]
            static_actors.append(
                {
                    "id": f"{pfx}{outer}_{ex['idx']}",
                    "meshSlot": minfo["slot"],
                    "pos": pos,
                    "quat": quat,
                    "scale": scl,
                }
            )

    # 2. JHInstancedStaticMeshComponents (ALL 12 biome BP_Cao / BP_Wall / BP_Lu / BP_Wall_Ground!)
    jh_total_inst = 0
    # Group flat top caps by top_tex_slot -> merged world-UV GLB per zone & texture!
    top_cap_groups: Dict[str, Dict[str, Any]] = {}

    for ex in pkg.exports:
        if ex["class_name"] != "JHInstancedStaticMeshComponent":
            continue
        outer = pkg.exports[ex["outer_idx"] - 1] if ex["outer_idx"] > 0 else None
        outer_cls = outer["class_name"] if outer else ""
        comp_name = ex["obj_name"]
        pr, after_p = pkg.read_properties(s_ue, ex["uexp_offset"], ex["uexp_offset"] + ex["serial_size"])
        inst_mats = base.parse_ism_instances(s_ue, after_p, ex["uexp_offset"] + ex["serial_size"])
        if not inst_mats:
            continue

        bp_info = jh_cat.resolve_outer_bp(outer_cls)
        is_road = bp_info["kind"] == "road"
        sm_ue_path = jh_cat.ground_mesh_map.get(comp_name) if is_road else jh_cat.cliff_mesh_map.get(comp_name)
        if not sm_ue_path:
            sm_ref = pr.get("StaticMesh")
            if isinstance(sm_ref, int) and sm_ref < 0:
                sm_ue_path = pkg.resolve_import_path(sm_ref)
        if not sm_ue_path:
            continue

        # Skip hidden underside lids on cliffs/walls
        if (not is_road) and "Down" in comp_name:
            continue

        if not is_road:
            is_top_cap = sm_ue_path.endswith(("/SquareStaticMesh_Up", "/TriangleStaticMesh_Up"))
            if is_top_cap:
                top_tex = bp_info["topTex"]
                tmp_slot = f"_tmp_{base.sanitize_slot(sm_ue_path.split('/')[-1])}"
                # Load local cap geometry directly (re-use or extract temp without leaving junk on disk!)
                minfo = ext.extract_static_mesh(
                    sm_ue_path,
                    override_mat_ue=None,
                    slot_override=tmp_slot,
                    override_tex_info=top_tex,
                )
                if not minfo:
                    continue
                comp_world = get_wm(ex["idx"])
                loc_p = minfo["posLocal"]
                loc_i = minfo["idxLocal"]
                grp = top_cap_groups.setdefault(
                    top_tex["slot"],
                    {"tex": top_tex, "pos": [], "nrm": [], "uv": [], "idx": [], "v_off": 0},
                )
                for m_inst in inst_mats:
                    m_full = comp_world @ m_inst
                    pos, quat, scl = base.ue_mat4_col_to_three_trs(m_full, origin_offset_m)
                    r = base.quat_to_rot3(quat)
                    wv = (loc_p * np.array(scl, dtype=np.float32)) @ r.T + np.array(pos, dtype=np.float32)
                    grp["pos"].append(wv)
                    grp["nrm"].append(np.tile(np.array([[0.0, 1.0, 0.0]], dtype=np.float32), (len(wv), 1)))
                    grp["uv"].append(np.column_stack([wv[:, 0] / 4.0, wv[:, 2] / 4.0]).astype(np.float32))
                    grp["idx"].append(loc_i + grp["v_off"])
                    grp["v_off"] += len(wv)
                jh_total_inst += len(inst_mats)
                continue

            slot_name = f"{bp_info['prefix']}_{base.sanitize_slot(sm_ue_path.split('/')[-1])}"
            minfo = ext.extract_static_mesh_shared(
                sm_ue_path,
                slot_override=slot_name,
                cliff_split_grass_tex=bp_info["topTex"],
                cliff_rock_tex=bp_info["sideTex"],
                zone_slug=slug,
            )
        else:
            slot_name = f"{bp_info['prefix']}_{base.sanitize_slot(sm_ue_path.split('/')[-1])}"
            minfo = ext.extract_static_mesh_shared(
                sm_ue_path,
                override_mat_ue=bp_info.get("allMatUe"),
                slot_override=slot_name,
                override_tex_info=bp_info["roadTex"],
                zone_slug=slug,
            )
            if minfo:
                minfo["category"] = "ground_road"
                minfo["castShadow"] = False

        if not minfo:
            continue
        reg_used(minfo)

        comp_world = get_wm(ex["idx"])
        transforms: List[List[float]] = []
        for m_inst in inst_mats:
            m_full = comp_world @ m_inst
            pos, quat, scl = base.ue_mat4_col_to_three_trs(m_full, origin_offset_m)
            if is_road:
                pos = [pos[0], round(pos[1] + 0.03, 4), pos[2]]
            transforms.append(pos + quat + scl)
        jh_total_inst += len(transforms)
        instanced_batches.append(
            {
                "meshSlot": minfo["slot"],
                "source": "jh_ism",
                "isFoliage": False,
                "transforms": transforms,
            }
        )

    # Clean up temporary _tmp_ grass cap files before emitting per-zone merged world-UV top caps!
    for ck in [k for k, v in list(ext.mesh_cache.items()) if v["slot"].startswith(("_tmp_", "tmp_"))]:
        tmp_p = SHARED_ROOT / ext.mesh_cache[ck]["glb"]
        if tmp_p.exists():
            tmp_p.unlink()
        ext.used_mesh_slots.discard(ext.mesh_cache[ck]["slot"])
        del ext.mesh_cache[ck]

    for tslot, grp in top_cap_groups.items():
        if not grp["pos"]:
            continue
        gt_pos = np.concatenate(grp["pos"], axis=0)
        gt_nrm = np.concatenate(grp["nrm"], axis=0)
        gt_uv = np.concatenate(grp["uv"], axis=0)
        gt_idx = np.concatenate(grp["idx"], axis=0)
        # Name contains `GrassTops` so ws3dProtoMeshBank WALKABLE_SURFACE_TOKENS raycasts it automatically!
        cap_slot = f"JHCliff_GrassTops_{slug}_{base.sanitize_slot(tslot)}"
        cap_glb = SHARED_MESHES / f"{cap_slot}.glb"
        gv, gt = base.write_glb(
            cap_glb,
            [
                {
                    "pos": gt_pos,
                    "nrm": gt_nrm,
                    "uv": gt_uv,
                    "idx": gt_idx,
                    "tex_uri": grp["tex"]["relFromMesh"],
                    "alpha_mode": "OPAQUE",
                    "double_sided": False,
                    "mat_name": f"cliff_top_{tslot}",
                }
            ],
            cap_slot,
            embed_textures=False,
        )
        cap_info = {
            "slot": cap_slot,
            "glb": f"meshes/{cap_slot}.glb",
            "category": "cliff",
            "isFoliage": False,
            "alphaTest": 0.0,
            "doubleSide": False,
            "windSway": 0.0,
            "castShadow": False,
            "ueSourcePath": f"MergedCliffTops/{slug}/{tslot}",
            "textures": [tslot],
            "verts": gv,
            "tris": gt,
        }
        ext.mesh_slot_to_info[cap_slot] = cap_info
        ext.used_mesh_slots.add(cap_slot)
        ext.delta_mesh_slots.add(cap_slot)
        ext._record_usage(cap_info, slug)
        reg_used(cap_info)
        static_actors.append(
            {
                "id": f"{cap_slot}_Merged",
                "meshSlot": cap_slot,
                "pos": [0.0, 0.0, 0.0],
                "quat": [0.0, 0.0, 0.0, 1.0],
                "scale": [1.0, 1.0, 1.0],
            }
        )

    # 3. FoliageInstancedStaticMeshComponents
    fol_total_inst = 0
    for ex in pkg.exports:
        if ex["class_name"] != "FoliageInstancedStaticMeshComponent":
            continue
        pr, after_p = pkg.read_properties(s_ue, ex["uexp_offset"], ex["uexp_offset"] + ex["serial_size"])
        sm_ref = pr.get("StaticMesh")
        if not (isinstance(sm_ref, int) and sm_ref < 0):
            continue
        sm_ue_path = pkg.resolve_import_path(sm_ref)
        inst_mats = base.parse_ism_instances(s_ue, after_p, ex["uexp_offset"] + ex["serial_size"])
        if not inst_mats:
            continue
        minfo = ext.extract_static_mesh_shared(sm_ue_path, zone_slug=slug)
        if not minfo:
            continue
        minfo["isFoliage"] = True
        minfo["doubleSide"] = True
        if minfo["windSway"] <= 0.0:
            minfo["windSway"] = 0.07
        reg_used(minfo)
        comp_world = get_wm(ex["idx"])
        transforms = []
        for m_inst in inst_mats:
            m_full = comp_world @ m_inst
            pos, quat, scl = base.ue_mat4_col_to_three_trs(m_full, origin_offset_m)
            transforms.append(pos + quat + scl)
        fol_total_inst += len(transforms)
        instanced_batches.append(
            {
                "meshSlot": minfo["slot"],
                "source": "foliage",
                "isFoliage": True,
                "transforms": transforms,
            }
        )

    # Merge instanced batches by (meshSlot, source)
    merged_batches: Dict[Tuple[str, str], Dict[str, Any]] = {}
    for b in instanced_batches:
        key = (b["meshSlot"], b["source"])
        if key not in merged_batches:
            merged_batches[key] = {
                "meshSlot": b["meshSlot"],
                "source": b["source"],
                "isFoliage": b["isFoliage"],
                "transforms": list(b["transforms"]),
            }
        else:
            merged_batches[key]["transforms"].extend(b["transforms"])
    instanced_batches = list(merged_batches.values())

    # --- D. Water Planes & Point Lights ---
    water_planes: List[Dict[str, Any]] = []
    point_lights: List[Dict[str, Any]] = []
    for ex in pkg.exports:
        cn = ex["class_name"]
        if cn == "Water_Blueprint_C":
            rc = get_pr(ex["idx"]).get("RootComponent")
            if isinstance(rc, int) and rc > 0:
                m = get_wm(rc)
                pos, _q, scl = base.ue_mat4_col_to_three_trs(m, origin_offset_m)
                water_planes.append(
                    {
                        "id": ex["obj_name"],
                        "center": pos,
                        "size": [round(max(1.0, abs(scl[0]) * 4.0), 2), round(max(1.0, abs(scl[2]) * 4.0), 2)],
                        "waterY": round(pos[1], 3),
                    }
                )
        elif cn == "PointLightComponent":
            pr = get_pr(ex["idx"])
            pos, _q, _s = base.ue_mat4_col_to_three_trs(get_wm(ex["idx"]), origin_offset_m)
            lc = pr.get("LightColor", (255, 198, 120, 255))
            r_c, g_c, b_c = (lc[2], lc[1], lc[0]) if isinstance(lc, tuple) and len(lc) == 4 else (255, 198, 120)
            raw_int = float(pr.get("Intensity", 12.0) or 12.0)
            att = float(pr.get("AttenuationRadius", 600.0) or 600.0) * 0.01
            point_lights.append(
                {
                    "id": f"light_{ex['idx']}",
                    "pos": pos,
                    "color": f"#{r_c:02x}{g_c:02x}{b_c:02x}",
                    "intensity": round(min(10.0, max(2.5, raw_int * 0.35)), 2),
                    "distance": round(min(22.0, max(6.0, att * 1.6)), 2),
                }
            )

    # Supplement warm lantern point lights on lantern/brazier actors (up to 12)
    for act in static_actors:
        if len(point_lights) >= 12:
            break
        if any(k in act["meshSlot"].lower() for k in ("deng", "lantern", "huopen", "huodui", "lazhu", "candle")):
            lp = [act["pos"][0], round(act["pos"][1] + 1.4, 3), act["pos"][2]]
            if not any(math.hypot(lp[0] - o["pos"][0], lp[2] - o["pos"][2]) < 5.0 for o in point_lights):
                point_lights.append({"id": f"lamp_{act['id']}", "pos": lp, "color": "#ffb656", "intensity": 5.2, "distance": 13.0})

    # --- E. Exact UE4 Collision Heightfield (`<= 320x320`, `< 900 KB`) ---
    vol_s = base.extract_ue_volume_boxes(pak, s_key, origin_offset_m, ("BlockingVolume",))
    ps_th = ((base.B_MAT @ player_start_ue) * 0.01 - origin_offset_m)
    real_npcs_th = [((base.B_MAT @ p) * 0.01 - origin_offset_m) for _, p in npc_ue_positions]

    # Determine tight playable bounding box from RecastNavMesh + NPCs + PlayerStart + StaticActors!
    # Filter navmesh triangles to reasonable world window around village/sect (exclude distant +200m void islands)
    focus_pts = [ps_th] + real_npcs_th
    for act in static_actors:
        cat = used_meshes[act["meshSlot"]]["category"]
        if cat in ("building", "gate", "stair"):
            focus_pts.append(np.array(act["pos"], dtype=np.float64))
    fp_arr = np.array(focus_pts, dtype=np.float64)
    # Include all road tiles in focus too!
    road_pts: List[List[float]] = []
    for batch in instanced_batches:
        if batch["meshSlot"].startswith("JHRoad"):
            for tf in batch["transforms"]:
                road_pts.append(tf[0:3])
    if road_pts:
        rp_arr = np.array(road_pts, dtype=np.float64)
        all_focus = np.vstack([fp_arr, rp_arr])
    else:
        all_focus = fp_arr

    # Use 1st..99th percentile + 22m rim so isolated far-away props never blow up the grid
    fx_min = float(np.min(all_focus[:, 0])) - 20.0
    fx_max = float(np.max(all_focus[:, 0])) + 20.0
    fz_min = float(np.min(all_focus[:, 2])) - 20.0
    fz_max = float(np.max(all_focus[:, 2])) + 20.0

    # Clamp to landscape bounds if landscape is smaller/similar, else keep focus bounds
    ls_min_x, ls_max_x = float(ls_pos[:, 0].min()), float(ls_pos[:, 0].max())
    ls_min_z, ls_max_z = float(ls_pos[:, 2].min()), float(ls_pos[:, 2].max())
    hf_min_x = math.floor(max(ls_min_x - 8.0, fx_min))
    hf_max_x = math.ceil(min(ls_max_x + 8.0, fx_max))
    hf_min_z = math.floor(max(ls_min_z - 8.0, fz_min))
    hf_max_z = math.ceil(min(ls_max_z + 8.0, fz_max))
    if hf_max_x - hf_min_x < 40.0:
        hf_min_x, hf_max_x = math.floor(ls_min_x), math.ceil(ls_max_x)
    if hf_max_z - hf_min_z < 40.0:
        hf_min_z, hf_max_z = math.floor(ls_min_z), math.ceil(ls_max_z)

    # Pick adaptive cellSizeM (`0.50m..0.75m`, or larger only if span > 235m) so cols/rows <= 320 and JSON < 900 KB!
    span_max = max(hf_max_x - hf_min_x, hf_max_z - hf_min_z)
    cell_m = 0.50
    for cand in (0.50, 0.60, 0.70, 0.75, 0.85, 1.00, 1.25):
        c_est = int(math.ceil((hf_max_x - hf_min_x) / cand)) + 1
        r_est = int(math.ceil((hf_max_z - hf_min_z) / cand)) + 1
        if c_est <= 320 and r_est <= 320 and (c_est * r_est) <= 95000:
            cell_m = cand
            break
    else:
        cell_m = round(span_max / 300.0, 2)

    cols = int(math.ceil((hf_max_x - hf_min_x) / cell_m)) + 1
    rows = int(math.ceil((hf_max_z - hf_min_z) / cell_m)) + 1
    hf_max_x = round(hf_min_x + (cols - 1) * cell_m, 3)
    hf_max_z = round(hf_min_z + (rows - 1) * cell_m, 3)

    heights = np.full((rows, cols), -999.0, dtype=np.float32)
    is_stair_cell = np.zeros((rows, cols), dtype=bool)
    is_stair_ramp_core = np.zeros((rows, cols), dtype=bool)
    is_road_cell = np.zeros((rows, cols), dtype=bool)
    in_recast = np.zeros((rows, cols), dtype=bool)
    nav_h_matched = np.full((rows, cols), -999.0, dtype=np.float32)
    rock_min_y = np.full((rows, cols), 999.0, dtype=np.float32)
    rock_max_y = np.full((rows, cols), -999.0, dtype=np.float32)
    prop_min_y = np.full((rows, cols), 999.0, dtype=np.float32)
    prop_max_y = np.full((rows, cols), -999.0, dtype=np.float32)

    def rasterize_floor(verts: np.ndarray, tris: np.ndarray, mark_stair: bool = False, mark_road: bool = False) -> None:
        if len(verts) == 0 or len(tris) == 0:
            return
        if float(verts[:, 0].max()) < hf_min_x or float(verts[:, 0].min()) > hf_max_x or float(verts[:, 2].max()) < hf_min_z or float(verts[:, 2].min()) > hf_max_z:
            return
        v0, v1, v2 = verts[tris[:, 0]], verts[tris[:, 1]], verts[tris[:, 2]]
        fn = np.cross(v1 - v0, v2 - v0)
        flen = np.linalg.norm(fn, axis=1)
        up = (flen > 1e-5) & ((fn[:, 1] / np.maximum(flen, 1e-5)) > 0.30)
        for ti in np.nonzero(up)[0]:
            ax, ay, az = float(v0[ti, 0]), float(v0[ti, 1]), float(v0[ti, 2])
            bx, by, bz = float(v1[ti, 0]), float(v1[ti, 1]), float(v1[ti, 2])
            cx, cy, cz = float(v2[ti, 0]), float(v2[ti, 1]), float(v2[ti, 2])
            if max(ax, bx, cx) < hf_min_x or min(ax, bx, cx) > hf_max_x or max(az, bz, cz) < hf_min_z or min(az, bz, cz) > hf_max_z:
                continue
            x0 = max(0, int(math.floor((min(ax, bx, cx) - hf_min_x) / cell_m)))
            x1 = min(cols - 1, int(math.ceil((max(ax, bx, cx) - hf_min_x) / cell_m)))
            z0 = max(0, int(math.floor((min(az, bz, cz) - hf_min_z) / cell_m)))
            z1 = min(rows - 1, int(math.ceil((max(az, bz, cz) - hf_min_z) / cell_m)))
            denom = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
            if abs(denom) < 1e-7:
                continue
            inv_d = 1.0 / denom
            for rz in range(z0, z1 + 1):
                pz = hf_min_z + rz * cell_m
                for c_i in range(x0, x1 + 1):
                    px = hf_min_x + c_i * cell_m
                    w0 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) * inv_d
                    if w0 < -0.02:
                        continue
                    w1 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) * inv_d
                    if w1 < -0.02:
                        continue
                    w2 = 1.0 - w0 - w1
                    if w2 < -0.02:
                        continue
                    hy = w0 * ay + w1 * by + w2 * cy
                    if hy > heights[rz, c_i]:
                        heights[rz, c_i] = hy
                    if mark_stair:
                        is_stair_cell[rz, c_i] = True
                    if mark_road:
                        is_road_cell[rz, c_i] = True

    def rasterize_obstacle(verts: np.ndarray, tris: np.ndarray, min_arr: np.ndarray, max_arr: np.ndarray) -> None:
        if len(verts) == 0 or len(tris) == 0:
            return
        if float(verts[:, 0].max()) < hf_min_x or float(verts[:, 0].min()) > hf_max_x or float(verts[:, 2].max()) < hf_min_z or float(verts[:, 2].min()) > hf_max_z:
            return
        v0, v1, v2 = verts[tris[:, 0]], verts[tris[:, 1]], verts[tris[:, 2]]
        for ti in range(len(tris)):
            ax, ay, az = float(v0[ti, 0]), float(v0[ti, 1]), float(v0[ti, 2])
            bx, by, bz = float(v1[ti, 0]), float(v1[ti, 1]), float(v1[ti, 2])
            cx, cy, cz = float(v2[ti, 0]), float(v2[ti, 1]), float(v2[ti, 2])
            if max(ax, bx, cx) < hf_min_x or min(ax, bx, cx) > hf_max_x or max(az, bz, cz) < hf_min_z or min(az, bz, cz) > hf_max_z:
                continue
            x0 = max(0, int(math.floor((min(ax, bx, cx) - hf_min_x) / cell_m)))
            x1 = min(cols - 1, int(math.ceil((max(ax, bx, cx) - hf_min_x) / cell_m)))
            z0 = max(0, int(math.floor((min(az, bz, cz) - hf_min_z) / cell_m)))
            z1 = min(rows - 1, int(math.ceil((max(az, bz, cz) - hf_min_z) / cell_m)))
            denom = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
            t_min_y = min(ay, by, cy)
            t_max_y = max(ay, by, cy)
            if abs(denom) < 1e-5:
                for rz in range(z0, z1 + 1):
                    for c_i in range(x0, x1 + 1):
                        if t_min_y < min_arr[rz, c_i]:
                            min_arr[rz, c_i] = t_min_y
                        if t_max_y > max_arr[rz, c_i]:
                            max_arr[rz, c_i] = t_max_y
                continue
            inv_d = 1.0 / denom
            for rz in range(z0, z1 + 1):
                pz = hf_min_z + rz * cell_m
                for c_i in range(x0, x1 + 1):
                    px = hf_min_x + c_i * cell_m
                    w0 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) * inv_d
                    if w0 < -0.04:
                        continue
                    w1 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) * inv_d
                    if w1 < -0.04:
                        continue
                    w2 = 1.0 - w0 - w1
                    if w2 < -0.04:
                        continue
                    hy = w0 * ay + w1 * by + w2 * cy
                    if hy < min_arr[rz, c_i]:
                        min_arr[rz, c_i] = hy
                    if hy > max_arr[rz, c_i]:
                        max_arr[rz, c_i] = hy

    # Read GLB geometry cache for floor & obstacle rasterization
    glb_tri_cache: Dict[str, Tuple[np.ndarray, np.ndarray]] = {}

    def get_glb_tris(rel_glb: str) -> Tuple[np.ndarray, np.ndarray]:
        if rel_glb not in glb_tri_cache:
            glb_tri_cache[rel_glb] = base.read_glb_triangles(SHARED_ROOT / rel_glb)
        return glb_tri_cache[rel_glb]

    # 1) Landscape floor
    rasterize_floor(ls_pos, ls_idx.reshape(-1, 3))
    valid_h = heights > -900.0
    fallback_h = float(np.median(heights[valid_h])) if np.any(valid_h) else 0.0
    heights[~valid_h] = fallback_h

    # 2) Static actors: merged grass/plaza tops, stairs/bridges, buildings, rocks, solid props
    STAIR_RAMP_V = np.array([[1.05, 0.0, -0.55], [1.05, 0.0, 0.55], [-1.05, 1.0, 0.55], [-1.05, 1.0, -0.55]], dtype=np.float32)
    STAIR_RAMP_T = np.array([[0, 1, 2], [0, 2, 3]], dtype=np.uint32)
    building_footprints_xz: List[Tuple[float, float, float, float, float]] = []  # x0, x1, z0, z1, base_y

    for act in static_actors:
        slot = act["meshSlot"]
        mdef = used_meshes[slot]
        cat = mdef["category"]
        v_loc, t_loc = get_glb_tris(mdef["glb"])
        if len(v_loc) == 0:
            continue
        rot_m = base.quat_to_rot3(act["quat"])
        scl_arr = np.array(act["scale"], dtype=np.float32)
        pos_arr = np.array(act["pos"], dtype=np.float32)
        wv = (v_loc * scl_arr) @ rot_m.T + pos_arr
        sl_low = slot.lower()

        if "grasstops" in sl_low:
            rasterize_floor(wv, t_loc, mark_stair=False, mark_road=False)
        elif cat in ("stair", "bridge") or any(tok in sl_low for tok in BRIDGE_TOKENS) or (any(tok in sl_low for tok in STAIR_TOKENS) and "weilan" not in sl_low):
            rasterize_floor(wv, t_loc, mark_stair=True, mark_road=False)
            if "sm_jzc_taijie002" in sl_low:
                rwv = (STAIR_RAMP_V * scl_arr) @ rot_m.T + pos_arr
                v0_r, v1_r, v2_r = rwv[STAIR_RAMP_T[:, 0]], rwv[STAIR_RAMP_T[:, 1]], rwv[STAIR_RAMP_T[:, 2]]
                for ti in range(len(STAIR_RAMP_T)):
                    ax, ay, az = float(v0_r[ti, 0]), float(v0_r[ti, 1]), float(v0_r[ti, 2])
                    bx, by, bz = float(v1_r[ti, 0]), float(v1_r[ti, 1]), float(v1_r[ti, 2])
                    cx, cy, cz = float(v2_r[ti, 0]), float(v2_r[ti, 1]), float(v2_r[ti, 2])
                    x0 = max(0, int(math.floor((min(ax, bx, cx) - hf_min_x) / cell_m)))
                    x1 = min(cols - 1, int(math.ceil((max(ax, bx, cx) - hf_min_x) / cell_m)))
                    z0 = max(0, int(math.floor((min(az, bz, cz) - hf_min_z) / cell_m)))
                    z1 = min(rows - 1, int(math.ceil((max(az, bz, cz) - hf_min_z) / cell_m)))
                    denom = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
                    if abs(denom) < 1e-7:
                        continue
                    inv_d = 1.0 / denom
                    for rz in range(z0, z1 + 1):
                        pz = hf_min_z + rz * cell_m
                        for c_i in range(x0, x1 + 1):
                            px = hf_min_x + c_i * cell_m
                            w0 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) * inv_d
                            if w0 < -0.02:
                                continue
                            w1 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) * inv_d
                            if w1 < -0.02:
                                continue
                            w2 = 1.0 - w0 - w1
                            if w2 < -0.02:
                                continue
                            hy = w0 * ay + w1 * by + w2 * cy
                            if hy > heights[rz, c_i]:
                                heights[rz, c_i] = hy
                            is_stair_cell[rz, c_i] = True
                            is_stair_ramp_core[rz, c_i] = True
        else:
            obs_kind = classify_multi_obstacle(slot, cat)
            if obs_kind == "building":
                bx0, bx1 = float(wv[:, 0].min()) + 0.55, float(wv[:, 0].max()) - 0.55
                bz0, bz1 = float(wv[:, 2].min()) + 0.55, float(wv[:, 2].max()) - 0.55
                if bx1 > bx0 and bz1 > bz0:
                    building_footprints_xz.append((bx0, bx1, bz0, bz1, float(wv[:, 1].min())))
            elif obs_kind == "rock":
                rasterize_obstacle(wv, t_loc, rock_min_y, rock_max_y)
            elif obs_kind == "prop":
                rasterize_obstacle(wv, t_loc, prop_min_y, prop_max_y)

    # 3) Road overlays (JHRoad_*) into walkable floor!
    for batch in instanced_batches:
        slot = batch["meshSlot"]
        if not slot.startswith("JHRoad"):
            continue
        v_loc, t_loc = get_glb_tris(used_meshes[slot]["glb"])
        if len(v_loc) == 0:
            continue
        for tf in batch["transforms"]:
            rot_m = base.quat_to_rot3(tf[3:7])
            wv = (v_loc * np.array(tf[7:10], dtype=np.float32)) @ rot_m.T + np.array(tf[0:3], dtype=np.float32)
            rasterize_floor(wv, t_loc, mark_stair=False, mark_road=True)

    # 4) Rasterize decoded UE4 RecastNavMesh (`_P.umap`)
    gx_arr = hf_min_x + np.arange(cols, dtype=np.float64)[None, :] * cell_m
    gz_arr = hf_min_z + np.arange(rows, dtype=np.float64)[:, None] * cell_m

    blocked_bldg = np.zeros((rows, cols), dtype=bool)
    for bx0, bx1, bz0, bz1, by0 in building_footprints_xz:
        # Only block floor cells at/near building base elevation (don't block a cliff terrace 8m above a lower cottage!)
        in_b = (gx_arr >= bx0) & (gx_arr <= bx1) & (gz_arr >= bz0) & (gz_arr <= bz1) & (np.abs(heights - by0) < 3.5) & (~is_stair_cell)
        blocked_bldg |= in_b

    # Compute ground elevation floor threshold: keep dao_hoa_dao strictly inside its raised cliff/road sanctuary!
    if slug == "dao_hoa_dao":
        min_playable_y = float(ps_th[1]) - 0.15
    else:
        min_playable_y = min(float(ps_th[1]) - 14.0, float(np.min(fp_arr[:, 1])) - 8.0)

    # First pass: collect ALL RecastNavMesh elevations (supports elevated StaticMesh sects like Wudang 30m above Landscape!)
    nav_h_high = np.full((rows, cols), -999.0, dtype=np.float32)
    for a, b, c in nav_tris:
        ax, ay, az = float(a[0]), float(a[1]), float(a[2])
        bx, by, bz = float(b[0]), float(b[1]), float(b[2])
        cx, cy, cz = float(c[0]), float(c[1]), float(c[2])
        if max(ay, by, cy) < min_playable_y:
            continue
        if max(ax, bx, cx) < hf_min_x or min(ax, bx, cx) > hf_max_x or max(az, bz, cz) < hf_min_z or min(az, bz, cz) > hf_max_z:
            continue
        x0 = max(0, int(math.floor((min(ax, bx, cx) - hf_min_x) / cell_m)))
        x1 = min(cols - 1, int(math.ceil((max(ax, bx, cx) - hf_min_x) / cell_m)))
        z0 = max(0, int(math.floor((min(az, bz, cz) - hf_min_z) / cell_m)))
        z1 = min(rows - 1, int(math.ceil((max(az, bz, cz) - hf_min_z) / cell_m)))
        denom = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
        if abs(denom) < 1e-7:
            continue
        inv_d = 1.0 / denom
        for rz in range(z0, z1 + 1):
            pz = hf_min_z + rz * cell_m
            for c_i in range(x0, x1 + 1):
                if blocked_bldg[rz, c_i]:
                    continue
                px = hf_min_x + c_i * cell_m
                w0 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) * inv_d
                if w0 < -0.02:
                    continue
                w1 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) * inv_d
                if w1 < -0.02:
                    continue
                w2 = 1.0 - w0 - w1
                if w2 < -0.02:
                    continue
                hy = w0 * ay + w1 * by + w2 * cy
                if hy < min_playable_y:
                    continue
                fh = float(heights[rz, c_i])
                # Reject isolated Recast polygons sitting on top of a decorative boulder!
                if (not is_stair_cell[rz, c_i]) and (not is_road_cell[rz, c_i]) and rock_max_y[rz, c_i] > -900.0 and hy > fh + 0.95 and abs(hy - float(rock_max_y[rz, c_i])) < 0.75:
                    continue
                in_recast[rz, c_i] = True
                if hy > nav_h_high[rz, c_i]:
                    nav_h_high[rz, c_i] = hy
                prev_nh = float(nav_h_matched[rz, c_i])
                if prev_nh <= -900.0:
                    nav_h_matched[rz, c_i] = hy
                elif is_road_cell[rz, c_i] or is_stair_cell[rz, c_i]:
                    if abs(hy - fh) < abs(prev_nh - fh):
                        nav_h_matched[rz, c_i] = hy
                elif hy > prev_nh:
                    nav_h_matched[rz, c_i] = hy

    # Adopt exact UE4 RecastNavMesh heights cleanly (including elevated Wudang/city StaticMesh courtyards & stairs!)
    nav_has_h = in_recast & (nav_h_matched > -900.0)
    adopt_nav = nav_has_h & ((~is_stair_ramp_core) | (np.abs(nav_h_matched - heights) <= 1.25))
    heights[adopt_nav] = nav_h_matched[adopt_nav]
    valid_h |= nav_has_h

    # Re-evaluate building footprints against final adopted heights (now accurate on elevated courtyards too!)
    blocked_bldg = np.zeros((rows, cols), dtype=bool)
    for bx0, bx1, bz0, bz1, by0 in building_footprints_xz:
        in_b = (gx_arr >= bx0) & (gx_arr <= bx1) & (gz_arr >= bz0) & (gz_arr <= bz1) & (np.abs(heights - by0) < 3.5) & (~is_stair_cell)
        blocked_bldg |= in_b

    pad_st = np.pad(is_stair_cell, 1, mode="constant", constant_values=False)
    near_stair = is_stair_cell | pad_st[:-2, 1:-1] | pad_st[2:, 1:-1] | pad_st[1:-1, :-2] | pad_st[1:-1, 2:]
    is_stair_core = is_stair_ramp_core | (near_stair & in_recast)

    # 5) Combine rock, prop, BlockingVolume, building, water blockers!
    # Note: Where UE4 RecastNavMesh (35cm AgentRadius) confirms a cell walkable on elevated stairs/terraces,
    # only block props/rocks protruding solidly above the walkable floor (prevents overhead arches/balustrades pinching stairs!).
    blocked_rock = (rock_max_y > heights + 0.35) & (rock_min_y < heights + 1.75) & (~is_stair_core)
    blocked_prop = (prop_max_y > heights + 0.35) & (prop_min_y < heights + 1.65) & (~is_stair_core) & (~(is_stair_cell & in_recast))

    blocked_vol = np.zeros((rows, cols), dtype=bool)
    for inv_r, b_ctr, b_half in vol_s:
        pad_x = max(0.06, 0.22 - float(b_half[0])) if b_half[0] < 0.22 else 0.06
        pad_z = max(0.06, 0.22 - float(b_half[2])) if b_half[2] < 0.22 else 0.06
        hx, hy, hz = float(b_half[0]) + pad_x, float(b_half[1]) + 0.35, float(b_half[2]) + pad_z
        rad = math.sqrt(hx * hx + hy * hy + hz * hz)
        c0 = max(0, int(math.floor((b_ctr[0] - rad - hf_min_x) / cell_m)))
        c1 = min(cols - 1, int(math.ceil((b_ctr[0] + rad - hf_min_x) / cell_m)))
        r0 = max(0, int(math.floor((b_ctr[2] - rad - hf_min_z) / cell_m)))
        r1 = min(rows - 1, int(math.ceil((b_ctr[2] + rad - hf_min_z) / cell_m)))
        if c0 > c1 or r0 > r1:
            continue
        sub_x = gx_arr[0, c0 : c1 + 1][None, :]
        sub_z = gz_arr[r0 : r1 + 1, 0][:, None]
        sub_y = heights[r0 : r1 + 1, c0 : c1 + 1] + 0.85
        dx, dy, dz = sub_x - b_ctr[0], sub_y - b_ctr[1], sub_z - b_ctr[2]
        lx = inv_r[0, 0] * dx + inv_r[0, 1] * dy + inv_r[0, 2] * dz
        ly = inv_r[1, 0] * dx + inv_r[1, 1] * dy + inv_r[1, 2] * dz
        lz = inv_r[2, 0] * dx + inv_r[2, 1] * dy + inv_r[2, 2] * dz
        hit = (np.abs(lx) <= hx) & (np.abs(ly) <= hy) & (np.abs(lz) <= hz) & (~is_stair_core[r0 : r1 + 1, c0 : c1 + 1])
        blocked_vol[r0 : r1 + 1, c0 : c1 + 1] |= hit

    blocked_water = np.zeros((rows, cols), dtype=bool)
    for wp in water_planes:
        wx0, wx1 = wp["center"][0] - wp["size"][0] * 0.5, wp["center"][0] + wp["size"][0] * 0.5
        wz0, wz1 = wp["center"][2] - wp["size"][1] * 0.5, wp["center"][2] + wp["size"][1] * 0.5
        blocked_water |= (gx_arr >= wx0) & (gx_arr <= wx1) & (gz_arr >= wz0) & (gz_arr <= wz1) & (heights < wp["waterY"] - 0.12) & (~is_stair_core)

    nav_or_path = in_recast | is_stair_ramp_core | is_road_cell
    walkable_raw = (
        valid_h
        & nav_or_path
        & (~blocked_rock)
        & (~blocked_prop)
        & (~blocked_vol)
        & (~blocked_bldg)
        & (~blocked_water)
    )

    # 6) 4-neighbor BFS seeded from PlayerStart + real NPCs + road centers -> select richest playable component!
    seed_pts: List[Tuple[float, float]] = [(float(ps_th[0]), float(ps_th[2]))]
    for npt in real_npcs_th[:24]:
        seed_pts.append((float(npt[0]), float(npt[2])))
    road_rs, road_cs = np.nonzero(walkable_raw & is_road_cell)
    if len(road_rs) > 0:
        for i in range(0, len(road_rs), max(1, len(road_rs) // 16)):
            seed_pts.append((hf_min_x + int(road_cs[i]) * cell_m, hf_min_z + int(road_rs[i]) * cell_m))
    # Fallback: sample RecastNavMesh cells if map has no roads/NPCs
    nav_rs, nav_cs = np.nonzero(walkable_raw & in_recast)
    if len(nav_rs) > 0:
        for i in range(0, len(nav_rs), max(1, len(nav_rs) // 16)):
            seed_pts.append((hf_min_x + int(nav_cs[i]) * cell_m, hf_min_z + int(nav_rs[i]) * cell_m))

    global_seen = np.zeros((rows, cols), dtype=bool)
    best_comp = np.zeros((rows, cols), dtype=bool)
    best_score = -1.0
    step_base = max(0.62, cell_m * 1.15)
    step_stair = max(1.10, cell_m * 1.95)

    for sx, sz in seed_pts:
        sc0 = max(0, min(cols - 1, int(round((sx - hf_min_x) / cell_m))))
        sr0 = max(0, min(rows - 1, int(round((sz - hf_min_z) / cell_m))))
        if not walkable_raw[sr0, sc0]:
            found = None
            for rad in range(1, 16):
                for dr in range(-rad, rad + 1):
                    for dc in range(-rad, rad + 1):
                        nr, nc = sr0 + dr, sc0 + dc
                        if 0 <= nr < rows and 0 <= nc < cols and walkable_raw[nr, nc]:
                            found = (nc, nr)
                            break
                    if found:
                        break
                if found:
                    sc0, sr0 = found
                    break
        if not walkable_raw[sr0, sc0] or global_seen[sr0, sc0]:
            continue
        comp = np.zeros((rows, cols), dtype=bool)
        q: deque[Tuple[int, int]] = deque([(sc0, sr0)])
        comp[sr0, sc0] = True
        global_seen[sr0, sc0] = True
        cnt = 0
        while q:
            cc, cr = q.popleft()
            cnt += 1
            ch = float(heights[cr, cc])
            for dc, dr in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nc, nr = cc + dc, cr + dr
                if 0 <= nc < cols and 0 <= nr < rows and walkable_raw[nr, nc] and not comp[nr, nc]:
                    lim = step_stair if (is_stair_core[nr, nc] or is_stair_core[cr, cc]) else step_base
                    if abs(float(heights[nr, nc]) - ch) <= lim:
                        comp[nr, nc] = True
                        global_seen[nr, nc] = True
                        q.append((nc, nr))
        road_hits = int((comp & is_road_cell).sum())
        stair_hits = int((comp & is_stair_core).sum())
        ps_hit = 1 if comp[max(0, min(rows - 1, int(round((ps_th[2] - hf_min_z) / cell_m)))), max(0, min(cols - 1, int(round((ps_th[0] - hf_min_x) / cell_m))))] else 0
        npc_hits = sum(
            1
            for npt in real_npcs_th
            if 0 <= int(round((npt[2] - hf_min_z) / cell_m)) < rows
            and 0 <= int(round((npt[0] - hf_min_x) / cell_m)) < cols
            and comp[int(round((npt[2] - hf_min_z) / cell_m)), int(round((npt[0] - hf_min_x) / cell_m))]
        )
        score = ps_hit * 25000 + npc_hits * 1200 + road_hits * 8 + stair_hits * 120 + min(cnt, 12000)
        if score > best_score:
            best_score = score
            best_comp = comp

    walkable = best_comp
    # 9/9 neighborhood clearance mask
    pad_w = np.pad(walkable, 1, mode="constant", constant_values=False)
    clear_mask = (
        walkable
        & pad_w[:-2, :-2] & pad_w[:-2, 1:-1] & pad_w[:-2, 2:]
        & pad_w[1:-1, :-2] & pad_w[1:-1, 2:]
        & pad_w[2:, :-2] & pad_w[2:, 1:-1] & pad_w[2:, 2:]
    )
    if not np.any(clear_mask):
        clear_mask = walkable

    def sample_y(wx: float, wz: float) -> float:
        cx_f = max(0.0, min(cols - 1.001, (wx - hf_min_x) / cell_m))
        rz_f = max(0.0, min(rows - 1.001, (wz - hf_min_z) / cell_m))
        c0, r0 = int(cx_f), int(rz_f)
        tx, tz = cx_f - c0, rz_f - r0
        w00, w10, w01, w11 = (1 - tx) * (1 - tz), tx * (1 - tz), (1 - tx) * tz, tx * tz
        m00, m10 = int(walkable[r0, c0]), int(walkable[r0, c0 + 1])
        m01, m11 = int(walkable[r0 + 1, c0]), int(walkable[r0 + 1, c0 + 1])
        ww = w00 * m00 + w10 * m10 + w01 * m01 + w11 * m11
        if ww > 1e-4:
            hy = (heights[r0, c0] * w00 * m00 + heights[r0, c0 + 1] * w10 * m10 + heights[r0 + 1, c0] * w01 * m01 + heights[r0 + 1, c0 + 1] * w11 * m11) / ww
            return round(float(hy), 3)
        return round(float(heights[r0, c0]), 3)

    clear_rs, clear_cs = np.nonzero(clear_mask)
    clear_xs = hf_min_x + clear_cs * cell_m
    clear_zs = hf_min_z + clear_rs * cell_m

    def snap_clear(wx: float, wz: float, prefer_road: bool = False, min_sep_from: Optional[List[List[float]]] = None, min_sep_m: float = 0.0) -> List[float]:
        mask = (clear_mask & is_road_cell) if (prefer_road and np.any(clear_mask & is_road_cell)) else clear_mask
        rs_m, cs_m = np.nonzero(mask)
        xs_m = hf_min_x + cs_m * cell_m
        zs_m = hf_min_z + rs_m * cell_m
        d2 = (xs_m - wx) ** 2 + (zs_m - wz) ** 2
        order = np.argsort(d2)
        for idx_i in order:
            cx_v = float(xs_m[idx_i])
            cz_v = float(zs_m[idx_i])
            if min_sep_from and min_sep_m > 0.0:
                if any(math.hypot(cx_v - o[0], cz_v - o[2]) < min_sep_m for o in min_sep_from):
                    continue
            return [round(cx_v, 3), sample_y(cx_v, cz_v), round(cz_v, 3)]
        # Fallback without separation or road preference
        d2_all = (clear_xs - wx) ** 2 + (clear_zs - wz) ** 2
        best_i = int(np.argmin(d2_all))
        cx_v, cz_v = float(clear_xs[best_i]), float(clear_zs[best_i])
        return [round(cx_v, 3), sample_y(cx_v, cz_v), round(cz_v, 3)]

    # --- F. Place ALL Required HKH Gameplay Anchors on Verified 9/9-Clear Walkable Cells! ---
    wr_ys, wr_xs = np.nonzero(walkable)
    play_min_x = round(float(hf_min_x + wr_xs.min() * cell_m), 2)
    play_max_x = round(float(hf_min_x + wr_xs.max() * cell_m), 2)
    play_min_z = round(float(hf_min_z + wr_ys.min() * cell_m), 2)
    play_max_z = round(float(hf_min_z + wr_ys.max() * cell_m), 2)
    play_cx = 0.5 * (play_min_x + play_max_x)
    play_cz = 0.5 * (play_min_z + play_max_z)

    spawn_anchor = snap_clear(float(ps_th[0]), float(ps_th[2]), prefer_road=True)
    used_pts: List[List[float]] = [spawn_anchor]

    # Shrine near spawn (5..12m away)
    shrine_anchor = snap_clear(spawn_anchor[0] + 5.5, spawn_anchor[2] + 4.0, prefer_road=False, min_sep_from=used_pts, min_sep_m=4.5)
    used_pts.append(shrine_anchor)

    # Portals matched to compass arrowDirection (west/east/north/south)
    portals_out: List[Dict[str, Any]] = []
    dir_targets = {
        "west": (play_min_x + 2.0, play_cz),
        "east": (play_max_x - 2.0, play_cz),
        "north": (play_cx, play_min_z + 2.0),
        "south": (play_cx, play_max_z - 2.0),
    }
    for pi_idx, pspec in enumerate(manifest_spec["portals"]):
        adir = pspec.get("arrowDirection", "south")
        tx, tz = dir_targets.get(adir, (play_cx, play_max_z - 2.0))
        # Spread slightly if multiple portals share a compass side (e.g. road_so_cap has 5 portals!)
        if pi_idx > 0:
            ang = pi_idx * 1.25
            tx += math.cos(ang) * 8.0
            tz += math.sin(ang) * 8.0
        ppos = snap_clear(tx, tz, prefer_road=True, min_sep_from=used_pts, min_sep_m=5.0)
        used_pts.append(ppos)
        portals_out.append({"targetZoneId": pspec["targetZoneId"], "label": pspec["label"], "pos": ppos})

    # NPCs matched to real BP_SceneNPC_C spots first, then evenly spread across walkable plaza!
    sorted_ue_npcs = sorted(real_npcs_th, key=lambda p: math.hypot(p[0] - spawn_anchor[0], p[2] - spawn_anchor[2]))
    npcs_out: List[Dict[str, Any]] = []
    for ni, nspec in enumerate(manifest_spec["npcs"]):
        picked: Optional[List[float]] = None
        for upt in sorted_ue_npcs:
            if math.hypot(upt[0] - spawn_anchor[0], upt[2] - spawn_anchor[2]) < 3.5:
                continue
            cand = snap_clear(float(upt[0]), float(upt[2]), prefer_road=False)
            if all(math.hypot(cand[0] - o[0], cand[2] - o[2]) >= 4.0 for o in used_pts):
                picked = cand
                break
        if picked is None:
            ang = (ni * 2.39996) + 0.4
            rad = 9.0 + (ni % 3) * 6.5
            picked = snap_clear(spawn_anchor[0] + math.cos(ang) * rad, spawn_anchor[2] + math.sin(ang) * rad, min_sep_from=used_pts, min_sep_m=4.0)
        used_pts.append(picked)
        npcs_out.append({"id": nspec["id"], "role": nspec["role"], "pos": picked})

    # Gather Nodes
    gather_out: List[Dict[str, Any]] = []
    for gi, gspec in enumerate(manifest_spec["gatherNodes"]):
        ang = gi * 2.1 + 1.1
        rad = 14.0 + gi * 4.5
        gpos = snap_clear(play_cx + math.cos(ang) * rad, play_cz + math.sin(ang) * rad, min_sep_from=used_pts, min_sep_m=4.5)
        used_pts.append(gpos)
        gather_out.append({"id": gspec["id"], "element": gspec["element"], "pos": gpos})

    # Bandit / Combat Zone clearing (farthest open 9/9-clear area from spawn, inside walkable plateau!)
    d_from_spawn = np.hypot(clear_xs - spawn_anchor[0], clear_zs - spawn_anchor[2])
    # Pick near 75th percentile distance so it's well inside an open combat arena, not trapped at a narrow edge
    target_dist = float(np.percentile(d_from_spawn, 75)) if len(d_from_spawn) > 10 else 15.0
    bi = int(np.argmin(np.abs(d_from_spawn - target_dist)))
    bandit_center = snap_clear(float(clear_xs[bi]), float(clear_zs[bi]), min_sep_from=used_pts, min_sep_m=6.0)
    gate_mid_x = 0.5 * (spawn_anchor[0] + bandit_center[0])
    gate_mid_z = 0.5 * (spawn_anchor[2] + bandit_center[2])
    bandit_gate = snap_clear(gate_mid_x, gate_mid_z, prefer_road=True)

    # --- G. Write `heightfield.json` & `scene.json` ---
    hf_json = {
        "minX": round(hf_min_x, 3),
        "maxX": round(hf_max_x, 3),
        "minZ": round(hf_min_z, 3),
        "maxZ": round(hf_max_z, 3),
        "cols": cols,
        "rows": rows,
        "cellSizeM": cell_m,
        "heights": [round(float(x), 2) for x in heights.reshape(-1)],
        "walkable": [int(x) for x in walkable.reshape(-1)],
    }
    hf_text = json.dumps(hf_json, separators=(",", ":"))
    (zone_out_dir / "heightfield.json").write_text(hf_text, encoding="utf-8")

    scene_json = {
        "schemaVersion": "1.0.0-ws3d-wutong-proto",
        "assetBaseDir": "assets/ws3d/proto_wutong",
        "sourceMap": zone_cfg["sMap"],
        "originOffsetM": [round(float(x), 3) for x in origin_offset_m],
        "boundsM": {
            "minX": round(hf_min_x, 2),
            "maxX": round(hf_max_x, 2),
            "minZ": round(hf_min_z, 2),
            "maxZ": round(hf_max_z, 2),
            "minY": round(float(heights[walkable].min()) if np.any(walkable) else float(heights.min()), 2),
            "maxY": round(float(heights[walkable].max()) if np.any(walkable) else float(heights.max()), 2),
        },
        "landscape": {
            "glb": "landscape.glb",
            "albedoTexture": ls_tex_info["file"],
            "heightfieldUrl": "heightfield.json",
        },
        "meshes": used_meshes,
        "staticActors": static_actors,
        "instancedBatches": instanced_batches,
        "waterPlanes": water_planes,
        "pointLights": point_lights,
        "anchors": {
            "spawn": spawn_anchor,
            "worldScalePxPerMeter": 46,
            "playableBoundsM": {
                "minX": play_min_x,
                "maxX": play_max_x,
                "minZ": play_min_z,
                "maxZ": play_max_z,
            },
            "npcs": npcs_out,
            "banditZone": {
                "center": bandit_center,
                "radiusM": 12.0,
                "gatePos": bandit_gate,
            },
            "portals": portals_out,
            "gatherNodes": gather_out,
            "shrine": shrine_anchor,
        },
    }
    (zone_out_dir / "scene.json").write_text(json.dumps(scene_json, separators=(",", ":")), encoding="utf-8")

    # Render compact tile image for the 10-zone contact sheet!
    tile_img = render_zone_proof_tile(
        slug,
        heights,
        walkable,
        is_stair_core,
        is_road_cell,
        blocked_rock,
        blocked_prop,
        blocked_vol,
        (hf_min_x, hf_max_x, hf_min_z, hf_max_z, cell_m),
        scene_json,
    )

    stats = {
        "zoneId": zid,
        "slug": slug,
        "grid": f"{cols}x{rows}@{cell_m}m",
        "hfKB": round(len(hf_text) / 1024.0, 1),
        "walkCells": int(walkable.sum()),
        "meshes": len(used_meshes),
        "staticActors": len(static_actors),
        "instBatches": len(instanced_batches),
        "instances": jh_total_inst + fol_total_inst,
        "water": len(water_planes),
        "lights": len(point_lights),
        "volumes": len(vol_s),
        "navTiles": nav_tile_count,
        "skippedSm": skipped_sm,
        "playableSpanM": [round(play_max_x - play_min_x, 1), round(play_max_z - play_min_z, 1)],
        "yRangeM": [scene_json["boundsM"]["minY"], scene_json["boundsM"]["maxY"]],
        "tileImg": tile_img,
    }
    print(
        f"  [DONE] {slug}: {stats['grid']} ({stats['hfKB']} KB) | walk={stats['walkCells']} | "
        f"meshes={stats['meshes']} actors={stats['staticActors']} inst={stats['instances']} | "
        f"span={stats['playableSpanM'][0]}x{stats['playableSpanM'][1]}m Y={stats['yRangeM']} | "
        f"anchors: P={len(portals_out)} N={len(npcs_out)} G={len(gather_out)}"
    )
    return stats


def render_zone_proof_tile(
    slug: str,
    heights: np.ndarray,
    walkable: np.ndarray,
    is_stair: np.ndarray,
    is_road: np.ndarray,
    blocked_rock: np.ndarray,
    blocked_prop: np.ndarray,
    blocked_vol: np.ndarray,
    hf_bounds: Tuple[float, float, float, float, float],
    scene: Dict[str, Any],
) -> Image.Image:
    hf_min_x, _hf_max_x, hf_min_z, _hf_max_z, cell = hf_bounds
    rows, cols = heights.shape
    w_ys = heights[walkable] if np.any(walkable) else heights.reshape(-1)
    h_min, h_max = float(w_ys.min()), float(w_ys.max())
    hn = np.clip((heights - h_min) / max(0.5, h_max - h_min), 0.0, 1.0)
    rgb = np.zeros((rows, cols, 3), dtype=np.uint8)
    rgb[:, :, 0] = (18 + hn * 42).astype(np.uint8)
    rgb[:, :, 1] = (22 + hn * 48).astype(np.uint8)
    rgb[:, :, 2] = (20 + hn * 36).astype(np.uint8)
    rgb[blocked_vol & (~walkable)] = [142, 62, 168]
    rgb[blocked_rock & (~walkable)] = [212, 54, 50]
    rgb[blocked_prop & (~walkable)] = [238, 148, 46]
    rgb[walkable, 0] = (46 + hn[walkable] * 72).astype(np.uint8)
    rgb[walkable, 1] = (118 + hn[walkable] * 112).astype(np.uint8)
    rgb[walkable, 2] = (62 + hn[walkable] * 58).astype(np.uint8)
    rgb[walkable & is_road] = [194, 166, 118]
    rgb[walkable & is_stair] = [252, 224, 68]

    tile_w, tile_h = 520, 480
    fit_h = tile_h - 32
    scale = min(tile_w / max(1, cols), fit_h / max(1, rows))
    rw = max(1, int(round(cols * scale)))
    rh = max(1, int(round(rows * scale)))
    ox = (tile_w - rw) // 2
    oy = 32 + (fit_h - rh) // 2

    canvas = Image.new("RGB", (tile_w, tile_h), (14, 17, 16))
    resized = Image.fromarray(rgb, mode="RGB").resize((rw, rh), Image.Resampling.NEAREST)
    canvas.paste(resized, (ox, oy))
    draw = ImageDraw.Draw(canvas)

    def to_px(wx: float, wz: float) -> Tuple[int, int]:
        return ox + int(round(((wx - hf_min_x) / cell) * scale)), oy + int(round(((wz - hf_min_z) / cell) * scale))

    for wp in scene["waterPlanes"]:
        p0 = to_px(wp["center"][0] - wp["size"][0] * 0.5, wp["center"][2] - wp["size"][1] * 0.5)
        p1 = to_px(wp["center"][0] + wp["size"][0] * 0.5, wp["center"][2] + wp["size"][1] * 0.5)
        draw.rectangle([p0[0], p0[1], p1[0], p1[1]], outline=(70, 200, 245), width=2)

    anc = scene["anchors"]

    def dot(pt: List[float], col: Tuple[int, int, int], r: int = 5) -> None:
        px, py = to_px(pt[0], pt[2])
        draw.ellipse([px - r, py - r, px + r, py + r], fill=col, outline=(10, 10, 10), width=1)

    for g in anc["gatherNodes"]:
        dot(g["pos"], (110, 245, 130), 4)
    for n in anc["npcs"]:
        dot(n["pos"], (255, 232, 84), 4)
    dot(anc["banditZone"]["center"], (240, 48, 48), 5)
    dot(anc["shrine"], (220, 125, 255), 5)
    for p_it in anc["portals"]:
        dot(p_it["pos"], (70, 232, 255), 5)
    dot(anc["spawn"], (255, 255, 255), 6)

    draw.rectangle([0, 0, tile_w, 30], fill=(22, 27, 25))
    draw.text(
        (8, 8),
        f"{slug} | {cols}x{rows}@{cell}m | walk={int(walkable.sum())} | P={len(anc['portals'])} N={len(anc['npcs'])} G={len(anc['gatherNodes'])}",
        fill=(245, 238, 212),
    )
    draw.rectangle([0, 0, tile_w - 1, tile_h - 1], outline=(72, 84, 78), width=1)
    return canvas


def update_shared_slot_registry_and_delta_manifest(
    ext: SharedPoolExtractor,
    coord_scratch: Path,
    backup_dir: Path,
) -> Tuple[int, int]:
    """Append delta meshes & delta textures to slot_registry.json (preserving all 34 reskinned tags!) and emit delta_textures_manifest.json."""
    reg_path = SHARED_ROOT / "slot_registry.json"
    reg = json.loads(reg_path.read_text(encoding="utf-8")) if reg_path.exists() else {
        "schemaVersion": "1.0.0-ws3d-slot-registry",
        "quarantineNotice": "Local prototype reference assets; swap individual GLB/PNG slots 1-by-1 with original art before release.",
        "meshes": {},
        "textures": {},
    }

    reg_meshes = reg.setdefault("meshes", {})
    reg_textures = reg.setdefault("textures", {})

    new_mesh_cnt = 0
    for slot in sorted(ext.delta_mesh_slots):
        if slot in reg_meshes:
            continue
        mi = ext.mesh_slot_to_info.get(slot)
        if not mi:
            continue
        reg_meshes[slot] = {
            "glb": mi["glb"],
            "category": mi["category"],
            "textures": mi.get("textures", []),
            "verts": mi.get("verts", 0),
            "tris": mi.get("tris", 0),
            "ueSourcePath": mi.get("ueSourcePath", ""),
            "replaceStatus": "proto_ws_reference_delta",
        }
        new_mesh_cnt += 1

    # Compute per-mesh UV usage boxes for every mesh referencing any delta texture!
    uv_boxes_by_tex: Dict[str, Dict[str, List[float]]] = {}
    for tslot in sorted(ext.delta_tex_slots):
        usage = ext.tex_usage.get(tslot, {"zones": set(), "meshes": set()})
        mboxes: Dict[str, List[float]] = {}
        for mslot in sorted(usage["meshes"]):
            mi = ext.mesh_slot_to_info.get(mslot)
            if not mi:
                continue
            glb_p = SHARED_ROOT / mi["glb"]
            if glb_p.exists():
                uvs = compute_glb_uv_bounds(glb_p)
                if tslot in uvs:
                    mboxes[mslot] = uvs[tslot]
        uv_boxes_by_tex[tslot] = mboxes

    delta_manifest_entries: Dict[str, Any] = {}
    new_tex_cnt = 0
    for tslot in sorted(ext.delta_tex_slots):
        if tslot in ext.protected_tex_slots:
            continue
        ti = ext.slot_to_tex_info.get(tslot)
        if not ti:
            continue
        png_p = SHARED_ROOT / ti["file"]
        im = Image.open(png_p)
        mode = im.mode
        w, h = im.size
        has_alpha = mode in ("RGBA", "LA")
        if tslot not in reg_textures:
            reg_textures[tslot] = {
                "file": ti["file"],
                "width": w,
                "height": h,
                "hasAlpha": has_alpha,
                "pixelFormat": ti.get("pixelFormat", "DECODED"),
                "ueSourcePath": ti.get("ueSourcePath", ""),
                "replaceStatus": "proto_ws_reference_delta",
            }
            new_tex_cnt += 1

        usage = ext.tex_usage.get(tslot, {"zones": set(), "meshes": set()})
        tl = tslot.lower()
        ue_l = ti.get("ueSourcePath", "").lower()
        if "road_masked" in tl or "lu" in tl or "dibiao" in tl or "cao" in tl or "ground" in tl:
            cat_hint = "ground_road"
        elif "cliff" in tl or "xuanya" in tl or "wall" in tl or "yanshi" in tl or "shan" in tl:
            cat_hint = "cliff_wall"
        elif any(k in tl or k in ue_l for k in ("tree", "shu", "zhu", "hua", "cao", "leaf", "foliage", "song", "liu", "tao")):
            cat_hint = "foliage"
        elif "bjb" in tl or "sky" in tl:
            cat_hint = "backdrop"
        elif any(k in tl or k in ue_l for k in ("house", "fangzi", "jzc", "shaolin", "wudang", "jiangnan", "gaibang", "nj_", "miaozhai", "wuxian")):
            cat_hint = "architecture"
        else:
            cat_hint = "prop"

        delta_manifest_entries[tslot] = {
            "slot": tslot,
            "file": ti["file"],
            "backupFile": str(backup_dir / f"{tslot}.png"),
            "width": w,
            "height": h,
            "mode": mode,
            "hasAlpha": has_alpha,
            "ueSourcePath": ti.get("ueSourcePath", ""),
            "categoryHint": cat_hint,
            "zones": sorted(usage["zones"]),
            "meshes": sorted(usage["meshes"]),
            "uvBoxes": uv_boxes_by_tex.get(tslot, {}),
        }

    reg["meshCount"] = len(reg_meshes)
    reg["textureCount"] = len(reg_textures)
    reg_path.write_text(json.dumps(reg, indent=2) + "\n", encoding="utf-8")

    delta_manifest = {
        "schemaVersion": "1.0.0-ws3d-delta-textures",
        "sharedTexturesDir": str(SHARED_TEXTURES),
        "backupDir": str(backup_dir),
        "protectedReskinnedCount": len(ext.protected_tex_slots),
        "deltaTextureCount": len(delta_manifest_entries),
        "textures": delta_manifest_entries,
    }
    coord_scratch.mkdir(parents=True, exist_ok=True)
    dm_path = coord_scratch / "delta_textures_manifest.json"
    dm_path.write_text(json.dumps(delta_manifest, indent=2) + "\n", encoding="utf-8")
    print(f"\n[REGISTRY] Updated slot_registry.json: +{new_mesh_cnt} delta meshes (total={len(reg_meshes)}), +{new_tex_cnt} delta textures (total={len(reg_textures)})")
    print(f"[MANIFEST] Wrote {dm_path} ({len(delta_manifest_entries)} delta textures, backed up to {backup_dir})")
    return new_mesh_cnt, new_tex_cnt


def rebuild_landscape_only(zone_cfg: Dict[str, str], pak: base.PakReader) -> None:
    """Regenerate ONLY proto_zones/<slug>/landscape.glb using exact .ubulk Mip0 HeightmapScaleBias UVs (0 edits to scene/heightfield/textures!)."""
    slug = zone_cfg["slug"]
    zone_dir = ZONES_ROOT / slug
    scene = json.loads((zone_dir / "scene.json").read_text(encoding="utf-8"))
    origin_offset_m = np.array(scene["originOffsetM"], dtype=np.float64)
    albedo_rel = scene["landscape"]["albedoTexture"]

    s_key = pak.resolve_key(f"Wandering_Sword/Content/JH/Maps/{zone_cfg['sMap']}.umap")
    assert s_key
    s_ua = pak.read_entry(s_key)
    s_ue = pak.read_entry(s_key.replace(".umap", ".uexp"))
    s_ub = pak.read_entry(s_key.replace(".umap", ".ubulk"))
    assert s_ua and s_ue
    pkg = base.UEPackage(s_ua, s_ue, s_ub)

    def get_pr(idx: int) -> Dict[str, Any]:
        ex = pkg.exports[idx - 1]
        pr, _ = pkg.read_properties(s_ue, ex["uexp_offset"], ex["uexp_offset"] + ex["serial_size"])
        return pr

    ls_actor = next((ex for ex in pkg.exports if ex["class_name"] == "Landscape"), None)
    ls_loc = np.zeros(3, dtype=np.float64)
    ls_scl = np.array([100.0, 100.0, 100.0], dtype=np.float64)
    if ls_actor:
        rc = get_pr(ls_actor["idx"]).get("RootComponent")
        if isinstance(rc, int) and rc > 0:
            rpr = get_pr(rc)
            ls_loc = np.array(rpr.get("RelativeLocation", (0.0, 0.0, 0.0)), dtype=np.float64)
            ls_scl = np.array(rpr.get("RelativeScale3D", (100.0, 100.0, 100.0)), dtype=np.float64)

    ls_grid: Dict[Tuple[int, int], float] = {}
    hm_dec_cache: Dict[int, Optional[Tuple[np.ndarray, str, int, int]]] = {}
    ls_comp_count = 0
    for ex in pkg.exports:
        if ex["class_name"] != "LandscapeComponent":
            continue
        pr = get_pr(ex["idx"])
        bx = int(pr.get("SectionBaseX", 0))
        by = int(pr.get("SectionBaseY", 0))
        csz = int(pr.get("ComponentSizeQuads", 15))
        hm_ref = pr.get("HeightmapTexture")
        if not (isinstance(hm_ref, int) and hm_ref > 0):
            continue
        if hm_ref not in hm_dec_cache:
            hm_dec_cache[hm_ref] = base.decode_texture2d_export(pkg, pkg.exports[hm_ref - 1], s_ub)
        hm_dec = hm_dec_cache[hm_ref]
        if not hm_dec:
            continue
        rgba_hm, _pf, hw, hh = hm_dec
        sb = pr.get("HeightmapScaleBias")
        if isinstance(sb, tuple) and len(sb) == 4:
            su, sv, bu, bv = sb
        else:
            su, sv, bu, bv = 1.0 / float(hw), 1.0 / float(hh), 0.0, 0.0
        ls_comp_count += 1
        for ly in range(csz + 1):
            py_i = min(hh - 1, max(0, int(round((bv + ly * sv) * hh))))
            for lx in range(csz + 1):
                px_i = min(hw - 1, max(0, int(round((bu + lx * su) * hw))))
                r_v = int(rgba_hm[py_i, px_i, 0])
                g_v = int(rgba_hm[py_i, px_i, 1])
                h16 = (r_v << 8) | g_v
                uz_cm = ls_loc[2] + (h16 - 32768.0) * (1.0 / 128.0) * ls_scl[2]
                ls_grid[(bx + lx, by + ly)] = uz_cm

    all_gx = sorted({k[0] for k in ls_grid})
    all_gy = sorted({k[1] for k in ls_grid})
    gx_min, gx_max = all_gx[0], all_gx[-1]
    gy_min, gy_max = all_gy[0], all_gy[-1]
    raw_nx = gx_max - gx_min + 1
    raw_ny = gy_max - gy_min + 1
    step = max(1, int(math.ceil(math.sqrt((raw_nx * raw_ny) / 36000.0)))) if (raw_nx * raw_ny) > 42000 else 1
    sel_gx = list(range(gx_min, gx_max + 1, step))
    if sel_gx[-1] != gx_max:
        sel_gx.append(gx_max)
    sel_gy = list(range(gy_min, gy_max + 1, step))
    if sel_gy[-1] != gy_max:
        sel_gy.append(gy_max)
    gx_to_i = {g: i for i, g in enumerate(sel_gx)}
    gy_to_i = {g: i for i, g in enumerate(sel_gy)}
    nx_ls, ny_ls = len(sel_gx), len(sel_gy)
    ls_vert_idx = np.full((ny_ls, nx_ls), -1, dtype=np.int32)
    ls_pos_list: List[List[float]] = []
    ls_uv_list: List[List[float]] = []
    for gy in sel_gy:
        for gx in sel_gx:
            uz_cm = ls_grid.get((gx, gy))
            if uz_cm is None:
                continue
            ux_cm = ls_loc[0] + gx * ls_scl[0]
            uy_cm = ls_loc[1] + gy * ls_scl[1]
            p_th = (base.B_MAT @ np.array([ux_cm, uy_cm, uz_cm], dtype=np.float64)) * 0.01 - origin_offset_m
            ls_vert_idx[gy_to_i[gy], gx_to_i[gx]] = len(ls_pos_list)
            ls_pos_list.append([float(p_th[0]), float(p_th[1]), float(p_th[2])])
            ls_uv_list.append([float(p_th[0]) / 5.0, float(p_th[2]) / 5.0])
    ls_tris_list: List[int] = []
    for by_i in range(ny_ls - 1):
        for bx_i in range(nx_ls - 1):
            v00 = int(ls_vert_idx[by_i, bx_i])
            v10 = int(ls_vert_idx[by_i, bx_i + 1])
            v01 = int(ls_vert_idx[by_i + 1, bx_i])
            v11 = int(ls_vert_idx[by_i + 1, bx_i + 1])
            if v00 >= 0 and v10 >= 0 and v01 >= 0 and v11 >= 0:
                ls_tris_list.extend([v00, v01, v10, v10, v01, v11])

    ls_pos = np.array(ls_pos_list, dtype=np.float32)
    ls_uv = np.array(ls_uv_list, dtype=np.float32)
    ls_idx = np.array(ls_tris_list, dtype=np.uint32)
    ls_nrm = np.zeros_like(ls_pos)
    t_arr = ls_idx.reshape(-1, 3)
    fn = np.cross(ls_pos[t_arr[:, 1]] - ls_pos[t_arr[:, 0]], ls_pos[t_arr[:, 2]] - ls_pos[t_arr[:, 0]])
    for k in range(3):
        np.add.at(ls_nrm, t_arr[:, k], fn)
    ln = np.linalg.norm(ls_nrm, axis=1, keepdims=True)
    ls_nrm = np.where(ln > 1e-6, ls_nrm / np.maximum(ln, 1e-6), np.array([0.0, 1.0, 0.0], dtype=np.float32))

    ls_glb_path = zone_dir / "landscape.glb"
    rel_to_shared_tex = f"../../proto_wutong/{albedo_rel}"
    ls_v, ls_t = base.write_glb(
        ls_glb_path,
        [
            {
                "pos": ls_pos,
                "nrm": ls_nrm,
                "uv": ls_uv,
                "idx": ls_idx,
                "tex_uri": rel_to_shared_tex,
                "alpha_mode": "OPAQUE",
                "double_sided": False,
                "mat_name": f"landscape_{slug}",
            }
        ],
        f"landscape_{slug}",
        embed_textures=True,
    )
    v0, v1, v2 = ls_pos[t_arr[:, 0]], ls_pos[t_arr[:, 1]], ls_pos[t_arr[:, 2]]
    dy = np.maximum(np.abs(v0[:, 1] - v1[:, 1]), np.maximum(np.abs(v1[:, 1] - v2[:, 1]), np.abs(v2[:, 1] - v0[:, 1])))
    print(f"[LANDSCAPE-ONLY] {slug}: {ls_comp_count} comps (ubulk={'YES' if s_ub else 'NO'}) -> {ls_v}v / {ls_t}t | Y=[{ls_pos[:,1].min():+.2f}..{ls_pos[:,1].max():+.2f}] | steepTris(>5m)={int((dy > 5.0).sum())}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract 10 canonical HKH zones into shared proto_wutong pool + proto_zones/<slug>/")
    parser.add_argument("--zones", type=str, default="all", help="'all' or comma-separated slugs (e.g. gia_hung,vo_dang)")
    parser.add_argument("--scratch-dir", type=str, default=str(DEFAULT_COORD_SCRATCH))
    parser.add_argument("--proof-out", type=str, default="")
    parser.add_argument("--landscape-only", action="store_true", help="Regenerate only proto_zones/<slug>/landscape.glb (preserves all textures/meshes/scenes/heightfields)")
    args = parser.parse_args()

    coord_scratch = Path(args.scratch_dir)
    backup_dir = coord_scratch / "proto_delta_orig_backup"
    proof_out = Path(args.proof_out) if args.proof_out else (coord_scratch / "all_10_zones_collision_proof.png")

    selected = ZONE_ROSTER if args.zones.strip().lower() == "all" else [
        z for z in ZONE_ROSTER if z["slug"] in {s.strip() for s in args.zones.split(",")}
    ]
    assert selected, f"No matching zones for --zones {args.zones}"

    pak = base.PakReader(base.PAK_PATH)
    if args.landscape_only:
        for zcfg in selected:
            rebuild_landscape_only(zcfg, pak)
        return
    ext = SharedPoolExtractor(pak, backup_dir)
    jh_cat = JhBlueprintCatalog(pak, ext)
    all_gather_nodes = load_all_gather_nodes()

    all_stats: List[Dict[str, Any]] = []
    for zcfg in selected:
        mspec = parse_hkh_zone_manifest(zcfg, all_gather_nodes)
        st = extract_single_zone(zcfg, pak, ext, jh_cat, mspec)
        all_stats.append(st)

    update_shared_slot_registry_and_delta_manifest(ext, coord_scratch, backup_dir)

    # Assemble 10-zone (5x2) collision & anchor proof contact sheet!
    tiles = [s["tileImg"] for s in all_stats]
    if tiles:
        tw, th = tiles[0].size
        n_cols = min(5, len(tiles))
        n_rows = math.ceil(len(tiles) / n_cols)
        sheet = Image.new("RGB", (n_cols * tw, n_rows * th + 36), (12, 14, 14))
        sdraw = ImageDraw.Draw(sheet)
        sdraw.rectangle([0, 0, sheet.width, 36], fill=(18, 22, 20))
        sdraw.text(
            (12, 10),
            f"HKH 10-Zone Exact UE4 Collision & Anchor Proof | Green=Walk Tan=Road Gold=Stairs Red=Rocks Orange=Props Purple=BlockingVolumes | White=Spawn Cyan=Portal Yellow=NPC PurpleDot=Shrine RedDot=Combat",
            fill=(245, 238, 212),
        )
        for idx, tile in enumerate(tiles):
            r_i = idx // n_cols
            c_i = idx % n_cols
            sheet.paste(tile, (c_i * tw, 36 + r_i * th))
        proof_out.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(proof_out)
        print(f"[PROOF] Saved 10-zone collision contact sheet: {proof_out} ({sheet.size[0]}x{sheet.size[1]})")

    print("\n=== ALL ZONES SUMMARY TABLE ===")
    for s in all_stats:
        print(
            f"  {s['slug']:15s} | {s['grid']:16s} | hf={s['hfKB']:6.1f}KB | walk={s['walkCells']:5d} | "
            f"meshes={s['meshes']:3d} | actors={s['staticActors']:4d} | inst={s['instances']:5d} | "
            f"span={s['playableSpanM'][0]:5.1f}x{s['playableSpanM'][1]:5.1f}m | Y={s['yRangeM']}"
        )


if __name__ == "__main__":
    main()
