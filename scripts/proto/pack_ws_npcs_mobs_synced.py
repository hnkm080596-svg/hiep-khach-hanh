#!/usr/bin/env python3
"""Standalone Song-Ming HD-2D NPC & Mob Costume Redesign + Zero-Eye Faceless Packer.

Reads directly from Wandering_Sword-WindowsNoEditor.pak (via extract_wutong_lv25.py),
applies original Hiep Khach Hanh Song-Ming costumes + zero-eye faceless head redraws
(wuxia_npc_redraw_engine.py) across all 81 curated actors (42 NPCs/Crowds + 39 Mobs/Bosses),
packs lossless PNG atlases into public/assets/ws3d/rig2d/atlases/sheets/, updates all 81
Rig2D v4 .sheet.json descriptors in public/assets/ws3d/rig2d/sheets/, and emits 5x zoomed
before/after QA inspection sheets.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import struct
import sys
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = Path(os.environ.get("CLOUD_REPO_ROOT", str(SCRIPT_DIR.parents[1])))
sys.path.insert(0, str(SCRIPT_DIR))

from extract_wutong_lv25 import PAK_PATH, PakReader, UEPackage, decode_texture2d_export
from wuxia_npc_costume_blueprints import COSTUME_BLUEPRINTS, CURATED_ACTORS
from wuxia_npc_redraw_engine import redraw_actor_frame, sanitize_binary_alpha

RIG2D_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "rig2d"
SHEETS_DIR = RIG2D_DIR / "sheets"
ATLAS_DIR = RIG2D_DIR / "atlases" / "sheets"

# Exact texel density parity with hero_mortal_auth.sheet.json (34px = 1.55m -> 21.9355 px/m)
HERO_REF_HEIGHT_PX = 34
HERO_REF_HEIGHT_M = 1.55
PX_PER_M = HERO_REF_HEIGHT_PX / HERO_REF_HEIGHT_M
RIG2D_RES_PX = 176
RIG2D_SPAN_M = round(RIG2D_RES_PX / PX_PER_M, 4)  # 8.0235
RIG2D_DIRS_8 = [
    "south", "south-east", "east", "north-east",
    "north", "north-west", "west", "south-west",
]
MAX_ATLAS_DIM = 4096

BLACKLIST_TEX_SUBSTRS = (
    "beici", "beiren", "chanfu", "furen", "dairen", "sharen", "duibo", "dianxue",
    "zhaimianju", "chuangong", "bang", "zicai", "lxzicai", "lxzc", "pa",
    "liusha", "duanbi", "ketou", "movewith", "songyi",
)

ORDINARY_CITIZEN_IDS = {
    "npc_tap_hoa_bb001", "npc_tieu_nhi_bc022", "npc_truong_thon_bb018",
    "npc_nghe_moc_lao_nong_bd076", "npc_nghe_hoa_tuu_quan_ec001",
    "npc_nghe_thuy_dai_phu_bb003", "npc_nghe_kim_tho_ren_bc002",
    "npc_cai_bang_de_tu_bd035",
}


class PakExtractor:
    def __init__(self, pak_path: str):
        self.pak = PakReader(pak_path)
        self.tex_cache: dict[str, tuple[np.ndarray, int, int]] = {}
        self.sprite_cache: dict[str, dict[str, Any] | None] = {}

    def game_path_to_pak(self, gp: str) -> str | None:
        if not gp or not gp.startswith("/Game/"):
            return None
        parts = gp[len("/Game/"):].split("/")
        for cand in (
            "Wandering_Sword/Content/" + "/".join(parts) + ".uasset",
            "Wandering_Sword/Content/" + "/".join(parts[:-1]) + ".uasset",
        ):
            r = self.pak.resolve_key(cand)
            if r:
                return r
        return None

    @staticmethod
    def parse_struct_elem(pkg: UEPackage, buf: bytes, pos: int, end: int):
        props: dict[str, Any] = {}
        while pos < end:
            name, pos = pkg.read_fname(buf, pos)
            if name == "None":
                return props, pos
            ptype, pos = pkg.read_fname(buf, pos)
            size, _ = struct.unpack_from("<ii", buf, pos)
            pos += 8
            if ptype == "StructProperty":
                _, pos = pkg.read_fname(buf, pos)
                pos += 16
            elif ptype == "ArrayProperty":
                _, pos = pkg.read_fname(buf, pos)
            elif ptype in ("ByteProperty", "EnumProperty"):
                _, pos = pkg.read_fname(buf, pos)
            elif ptype == "BoolProperty":
                bval = buf[pos]
                pos += 1
                has_guid = buf[pos]
                pos += 1
                if has_guid:
                    pos += 16
                props[name] = bool(bval)
                continue
            has_guid = buf[pos]
            pos += 1
            if has_guid:
                pos += 16
            if ptype == "IntProperty":
                props[name] = struct.unpack_from("<i", buf, pos)[0]
            elif ptype == "FloatProperty":
                props[name] = struct.unpack_from("<f", buf, pos)[0]
            elif ptype == "ObjectProperty":
                idx = struct.unpack_from("<i", buf, pos)[0]
                props[name] = pkg.resolve_import_path(idx) if idx < 0 else pkg.resolve_name(idx)
            pos += size
        return props, pos

    def parse_props(self, pkg: UEPackage, buf: bytes, pos: int, end: int):
        props: dict[str, Any] = {}
        while pos < end:
            name, pos = pkg.read_fname(buf, pos)
            if name == "None":
                break
            ptype, pos = pkg.read_fname(buf, pos)
            size, _ = struct.unpack_from("<ii", buf, pos)
            pos += 8
            extra: dict[str, Any] = {}
            if ptype == "StructProperty":
                sname, pos = pkg.read_fname(buf, pos)
                pos += 16
                extra["struct"] = sname
            elif ptype == "ArrayProperty":
                inner, pos = pkg.read_fname(buf, pos)
                extra["inner"] = inner
            elif ptype in ("ByteProperty", "EnumProperty"):
                ename, pos = pkg.read_fname(buf, pos)
                extra["enum"] = ename
            elif ptype == "BoolProperty":
                bval = buf[pos]
                pos += 1
                has_guid = buf[pos]
                pos += 1
                if has_guid:
                    pos += 16
                props[name] = bool(bval)
                continue
            has_guid = buf[pos]
            pos += 1
            if has_guid:
                pos += 16
            val_end = pos + size
            if ptype == "FloatProperty":
                props[name] = struct.unpack_from("<f", buf, pos)[0]
            elif ptype == "IntProperty":
                props[name] = struct.unpack_from("<i", buf, pos)[0]
            elif ptype == "ObjectProperty":
                idx = struct.unpack_from("<i", buf, pos)[0]
                props[name] = pkg.resolve_import_path(idx) if idx < 0 else pkg.resolve_name(idx)
            elif ptype == "StructProperty":
                sn = extra["struct"]
                if sn == "Vector2D":
                    props[name] = struct.unpack_from("<ff", buf, pos)
                elif sn == "Vector":
                    props[name] = struct.unpack_from("<fff", buf, pos)
                else:
                    props[name] = self.parse_props(pkg, buf, pos, val_end)
            elif ptype == "ArrayProperty":
                cnt = struct.unpack_from("<i", buf, pos)[0]
                p2 = pos + 4
                if extra["inner"] == "StructProperty":
                    _, p2 = pkg.read_fname(buf, p2)
                    _, p2 = pkg.read_fname(buf, p2)
                    _, _ = struct.unpack_from("<ii", buf, p2)
                    p2 += 8
                    sname, p2 = pkg.read_fname(buf, p2)
                    p2 += 16
                    if buf[p2]:
                        p2 += 16
                    p2 += 1
                    items = []
                    if sname == "Vector4":
                        for _ in range(cnt):
                            items.append(struct.unpack_from("<ffff", buf, p2))
                            p2 += 16
                    else:
                        for _ in range(cnt):
                            item, p2 = self.parse_struct_elem(pkg, buf, p2, val_end)
                            items.append(item)
                    props[name] = items
            pos = val_end
        return props

    def load_tex(self, tkey: str):
        if tkey in self.tex_cache:
            return self.tex_cache[tkey]
        ua = self.pak.read_entry(tkey)
        ue = self.pak.read_entry(tkey[:-7] + ".uexp")
        ub = self.pak.read_entry(tkey[:-7] + ".ubulk")
        if not ua or not ue:
            return None
        pkg = UEPackage(ua, ue, ub)
        ex = next((e for e in pkg.exports if e["class_name"] == "Texture2D"), None)
        if not ex:
            return None
        res = decode_texture2d_export(pkg, ex, ub)
        if not res:
            return None
        rgba, _fmt, tw, th = res
        self.tex_cache[tkey] = (rgba, tw, th)
        return self.tex_cache[tkey]

    def load_sprite(self, sref: str):
        if sref in self.sprite_cache:
            return self.sprite_cache[sref]
        skey = self.game_path_to_pak(sref)
        if not skey:
            self.sprite_cache[sref] = None
            return None
        ua = self.pak.read_entry(skey)
        ue = self.pak.read_entry(skey[:-7] + ".uexp")
        if not ua or not ue:
            self.sprite_cache[sref] = None
            return None
        pkg = UEPackage(ua, ue)
        ex = next((e for e in pkg.exports if e["class_name"] == "PaperSprite"), None)
        if not ex:
            self.sprite_cache[sref] = None
            return None
        props = self.parse_props(pkg, pkg.ue, ex["uexp_offset"], ex["uexp_offset"] + ex["serial_size"])
        tref = props.get("BakedSourceTexture")
        tkey = self.game_path_to_pak(tref) if isinstance(tref, str) else None
        if not tkey:
            self.sprite_cache[sref] = None
            return None
        td = self.load_tex(tkey)
        if not td:
            self.sprite_cache[sref] = None
            return None
        rgba, tw, th = td
        tex_name = tkey.split("/")[-1][:-7]

        brd = props.get("BakedRenderData")
        if isinstance(brd, list) and len(brd) >= 3:
            xs_pos = [v[0] for v in brd]
            ys_pos = [v[1] for v in brd]
            us = [v[2] for v in brd]
            vs = [v[3] for v in brd]
            u0 = max(0, min(tw - 1, int(round(min(us) * tw))))
            u1 = max(u0 + 1, min(tw, int(round(max(us) * tw))))
            v0 = max(0, min(th - 1, int(round(min(vs) * th))))
            v1 = max(v0 + 1, min(th, int(round(max(vs) * th))))
            sub = rgba[v0:v1, u0:u1]
            ox = int(round(min(xs_pos)))
            oy = int(round(-max(ys_pos)))
            ys_nz, xs_nz = np.nonzero(sub[:, :, 3] >= 128)
            if len(xs_nz) > 0:
                tx0, tx1 = int(xs_nz.min()), int(xs_nz.max()) + 1
                ty0, ty1 = int(ys_nz.min()), int(ys_nz.max()) + 1
                crop = sub[ty0:ty1, tx0:tx1].copy()
                ox += tx0
                oy += ty0
            else:
                ys_nz2, xs_nz2 = np.nonzero(sub[:, :, 3] > 8)
                if len(xs_nz2) > 0:
                    tx0, tx1 = int(xs_nz2.min()), int(xs_nz2.max()) + 1
                    ty0, ty1 = int(ys_nz2.min()), int(ys_nz2.max()) + 1
                    crop = sub[ty0:ty1, tx0:tx1].copy()
                    ox += tx0
                    oy += ty0
                else:
                    self.sprite_cache[sref] = None
                    return None
        else:
            uv = props.get("BakedSourceUV", (0.0, 0.0))
            dim = props.get("BakedSourceDimension", (float(tw), float(th)))
            u0, v0 = int(round(uv[0])), int(round(uv[1]))
            u1, v1 = min(tw, u0 + int(round(dim[0]))), min(th, v0 + int(round(dim[1])))
            sub = rgba[v0:v1, u0:u1]
            ys_nz, xs_nz = np.nonzero(sub[:, :, 3] >= 128)
            if len(xs_nz) == 0:
                self.sprite_cache[sref] = None
                return None
            tx0, tx1 = int(xs_nz.min()), int(xs_nz.max()) + 1
            ty0, ty1 = int(ys_nz.min()), int(ys_nz.max()) + 1
            crop = sub[ty0:ty1, tx0:tx1].copy()
            ox = tx0 - (u1 - u0) // 2
            oy = ty0 - (v1 - v0) // 2

        info = {"crop": crop, "w": int(crop.shape[1]), "h": int(crop.shape[0]), "ox": int(ox), "oy": int(oy), "tex": tex_name}
        self.sprite_cache[sref] = info
        return info

    def read_flipbook(self, pfb_key: str):
        ua = self.pak.read_entry(pfb_key)
        ue = self.pak.read_entry(pfb_key[:-7] + ".uexp")
        if not ua or not ue:
            return None
        pkg = UEPackage(ua, ue)
        ex = next((e for e in pkg.exports if e["class_name"] == "PaperFlipbook"), None)
        if not ex:
            return None
        props = self.parse_props(pkg, pkg.ue, ex["uexp_offset"], ex["uexp_offset"] + ex["serial_size"])
        fps = float(props.get("FramesPerSecond", 8.0) or 8.0)
        if fps <= 0.1 or fps > 60:
            fps = 8.0
        kfs = props.get("KeyFrames", [])
        frames = []
        tex_set = set()
        for kf in kfs:
            sref = kf.get("Sprite")
            frun = max(1, min(12, int(kf.get("FrameRun", 1) or 1)))
            if not isinstance(sref, str):
                continue
            sp = self.load_sprite(sref)
            if not sp:
                continue
            tex_set.add(sp["tex"])
            for _ in range(frun):
                frames.append(sp)
        if not frames:
            return None
        return {
            "fb": pfb_key.split("/")[-1][:-7],
            "fps": round(fps, 2),
            "frames": frames,
            "tex": sorted(tex_set)[0] if tex_set else "",
        }


def is_blacklisted_tex(tex_lower: str) -> bool:
    for kw in BLACKLIST_TEX_SUBSTRS:
        if kw == "pa":
            if tex_lower == "pa":
                return True
        elif kw in tex_lower:
            return True
    return False


def is_lying_corpse_fb(fb: dict[str, Any], idle_h: int = 34) -> bool:
    last = fb["frames"][-1]
    w, h = last["w"], last["h"]
    max_flat_h = max(24, int(round(idle_h * 0.65)))
    if w > h * 1.65 and h <= max_flat_h:
        return True
    if len(fb["frames"]) >= 2 and w > h * 1.35 and h <= max(26, int(round(idle_h * 0.72))):
        return True
    return False


def is_upright_hurt_fb(fb: dict[str, Any], idle_h: int = 34) -> bool:
    first = fb["frames"][0]
    last = fb["frames"][-1]
    if is_lying_corpse_fb(fb, idle_h):
        return False
    return first["h"] >= 19 and first["w"] <= first["h"] * 1.55 and last["h"] >= 18


def select_actor_clips(extractor: PakExtractor, actor_cfg: dict[str, Any]) -> dict[str, dict[str, dict[str, Any]]]:
    ap = actor_cfg["pak_actor"]
    is_combat = actor_cfg["combat_capable"]
    prefix = f"Wandering_Sword/Content/JH/Characters/{ap}/"
    pfb_keys = sorted(k for k in extractor.pak.files if k.startswith(prefix) and k.endswith(".uasset") and "/PFB_" in k)

    allowed_codes = {
        "I", "R", "QR", "FI", "FR",
        "A", "A1", "A2", "A3", "A4", "SA", "Fist1", "Fist2", "Fist3", "Sword",
        "QT1", "QT2", "QT3", "QT5", "QT6", "QT7", "QT10", "QT11", "QT20", "QT21",
        "QT39", "QT42", "QT48", "QT57", "QT66", "QT74", "QT76", "QT90", "QT95",
    }

    raw_by_code: dict[str, dict[str, dict[str, Any]]] = defaultdict(dict)
    raw_alt1_by_code: dict[str, dict[str, dict[str, Any]]] = defaultdict(dict)

    for k in pfb_keys:
        fn = k.split("/")[-1][:-7]
        m = re.search(r"_([A-Za-z0-9]+)_([UDLR])(1?)$", fn)
        if not m:
            continue
        code, dlab, suf = m.group(1), m.group(2), m.group(3)
        if code not in allowed_codes:
            continue
        fb = extractor.read_flipbook(k)
        if not fb:
            continue
        if suf == "":
            raw_by_code[code][dlab] = fb
        else:
            raw_alt1_by_code[code][dlab] = fb

    selected: dict[str, dict[str, dict[str, Any]]] = {}

    if raw_by_code.get("I"):
        selected["idle"] = raw_by_code["I"]
    elif raw_by_code.get("FI"):
        selected["idle"] = raw_by_code["FI"]

    idle_h = 34
    if "idle" in selected:
        hs = [f["h"] for fb in selected["idle"].values() for f in fb["frames"]]
        if hs:
            idle_h = max(24, int(round(sum(hs) / len(hs))))

    if raw_by_code.get("R"):
        selected["walk"] = raw_by_code["R"]
    elif raw_by_code.get("FR"):
        selected["walk"] = raw_by_code["FR"]

    if raw_by_code.get("QR"):
        selected["run"] = raw_by_code["QR"]
    elif raw_by_code.get("FR") and raw_by_code.get("R"):
        selected["run"] = raw_by_code["FR"]

    if is_combat:
        if raw_by_code.get("FI") and raw_by_code.get("I"):
            selected["combat_idle"] = raw_by_code["FI"]
        atk_candidates = []
        for c in ("A", "A1", "A2", "A3", "A4", "SA", "Fist1", "Fist2", "Fist3", "Sword"):
            if raw_by_code.get(c):
                atk_candidates.append(raw_by_code[c])
        if len(atk_candidates) < 2 and raw_alt1_by_code.get("A1"):
            atk_candidates.append(raw_alt1_by_code["A1"])
        if len(atk_candidates) < 3 and raw_by_code.get("QT66"):
            q66 = {d: fb for d, fb in raw_by_code["QT66"].items() if "taiji" in fb["tex"].lower()}
            if q66:
                atk_candidates.append(q66)
        for nm, dm in zip(("attack", "attack_2", "attack_3"), atk_candidates[:3]):
            selected[nm] = dm

    def pick_qt_dirs(code_list, tex_regex=None, reject_regex=None, max_frames=24, prefer_multi=False, geom_fn=None):
        best = None
        best_score = -1.0
        for code in code_list:
            dmap = raw_by_code.get(code)
            if not dmap:
                continue
            valid_dirs = {}
            for dlab, fb in dmap.items():
                tl = fb["tex"].lower()
                if is_blacklisted_tex(tl):
                    continue
                if reject_regex and re.search(reject_regex, tl):
                    continue
                if len(fb["frames"]) > max_frames:
                    continue
                tex_ok = (tex_regex is None) or bool(re.search(tex_regex, tl))
                geom_ok = (geom_fn is None) or bool(geom_fn(fb))
                if tex_ok and geom_ok:
                    valid_dirs[dlab] = fb
            if not valid_dirs:
                continue
            avg_f = sum(len(v["frames"]) for v in valid_dirs.values()) / len(valid_dirs)
            sc = len(valid_dirs) * 10 + (avg_f * 2.5 if prefer_multi else 0)
            if sc > best_score:
                best_score = sc
                best = valid_dirs
        return best

    rest_dirs = pick_qt_dirs(
        ["QT3", "QT48", "QT39", "QT21"],
        tex_regex=r"(dazuo|dauo|dz$|cezuo|^zuo$)",
        reject_regex=r"(hurt|dead|daodi|chuan|bantang)",
    )
    if rest_dirs:
        selected["rest"] = rest_dirs

    talk_dirs = pick_qt_dirs(
        ["QT2", "QT74", "QT95", "QT42", "QT76"],
        tex_regex=r"(give|shenshou|zhangce|duancai|saodiseng|chuidi)",
        reject_regex=r"(ss$|hurt|dead)",
        max_frames=16,
    )
    if talk_dirs:
        selected["talk"] = talk_dirs

    bow_dirs = pick_qt_dirs(["QT20"], tex_regex=r"(baoquan|xingli|lzxl)", max_frames=12)
    if bow_dirs:
        selected["emote_bow"] = bow_dirs

    if is_combat or raw_by_code.get("QT5") or raw_by_code.get("QT10") or raw_by_code.get("QT6"):
        die_dirs = pick_qt_dirs(
            ["QT6", "QT5", "QT57", "QT10", "QT7", "QT1"],
            tex_regex=r"(dead|death|daodi|falldown|shiti|wmst|sw$|tang|jifei)",
            reject_regex=r"(bang|zicai|lxzc|beici|chanfu)",
            prefer_multi=True,
            geom_fn=lambda fb: is_lying_corpse_fb(fb, idle_h) or len(fb["frames"]) >= 3,
        )
        if not die_dirs:
            die_dirs = pick_qt_dirs(
                ["QT6", "QT10", "QT5", "QT7"],
                tex_regex=None,
                reject_regex=r"(bang|zicai|lxzc|beici|chanfu|jump|qinggong)",
                max_frames=12,
                prefer_multi=True,
                geom_fn=lambda fb: is_lying_corpse_fb(fb, idle_h),
            )
        if die_dirs:
            selected["die"] = die_dirs

    if is_combat:
        hurt_dirs = pick_qt_dirs(
            ["QT1", "QT11", "QT90", "QT2", "QT5", "QT10"],
            tex_regex=r"(hurt|shoushang|fushang|shouji|xuruo|yfrss|tmjass|qt1$|dead|death|yttdead|tfgd)",
            reject_regex=r"(bang|zicai|lxzc|beici|chanfu|jump|qinggong)",
            max_frames=12,
            geom_fn=lambda fb: is_upright_hurt_fb(fb, idle_h),
        )
        if not hurt_dirs and raw_by_code.get("QT1"):
            cand = {}
            for dlab, fb in raw_by_code["QT1"].items():
                tl = fb["tex"].lower()
                if not is_blacklisted_tex(tl) and len(fb["frames"]) <= 12 and is_upright_hurt_fb(fb, idle_h):
                    cand[dlab] = fb
            if cand:
                hurt_dirs = cand
        if hurt_dirs and "die" in selected:
            die_fbs = {v["fb"] for v in selected["die"].values()}
            hurt_dirs = {d: v for d, v in hurt_dirs.items() if v["fb"] not in die_fbs}
        if not hurt_dirs and "die" in selected:
            derived_hurt = {}
            for dlab, fb in selected["die"].items():
                if len(fb["frames"]) >= 2:
                    f0 = fb["frames"][0]
                    if f0["h"] >= 19 and f0["w"] <= f0["h"] * 1.55:
                        derived_hurt[dlab] = {
                            "fb": fb["fb"] + "#recoil0",
                            "fps": max(6.0, float(fb.get("fps", 8.0))),
                            "tex": fb["tex"],
                            "frames": [dict(f0)],
                        }
            if derived_hurt:
                hurt_dirs = derived_hurt
        if hurt_dirs:
            selected["hurt"] = hurt_dirs

    for cname, dmap in list(selected.items()):
        assert "meditate" not in cname.lower(), f"Forbidden clip name: {cname}"
        if "L" in dmap and "R" not in dmap:
            src_fb = dmap["L"]
            mirrored = []
            for sp in src_fb["frames"]:
                mcrop = np.ascontiguousarray(sp["crop"][:, ::-1, :])
                mox = -(sp["ox"] + sp["w"])
                mirrored.append({"crop": mcrop, "w": sp["w"], "h": sp["h"], "ox": mox, "oy": sp["oy"], "tex": sp["tex"]})
            dmap["R"] = {"fb": src_fb["fb"] + "_mirrorR", "fps": src_fb["fps"], "frames": mirrored, "tex": src_fb["tex"]}
        elif "R" in dmap and "L" not in dmap:
            src_fb = dmap["R"]
            mirrored = []
            for sp in src_fb["frames"]:
                mcrop = np.ascontiguousarray(sp["crop"][:, ::-1, :])
                mox = -(sp["ox"] + sp["w"])
                mirrored.append({"crop": mcrop, "w": sp["w"], "h": sp["h"], "ox": mox, "oy": sp["oy"], "tex": sp["tex"]})
            dmap["L"] = {"fb": src_fb["fb"] + "_mirrorL", "fps": src_fb["fps"], "frames": mirrored, "tex": src_fb["tex"]}

    return selected


def fix_clip_pivots(frames: list[dict[str, Any]], clip_name: str):
    bottoms = sorted(f["oy"] + f["h"] for f in frames)
    med_bot = bottoms[len(bottoms) // 2]
    centers = sorted(f["ox"] + f["w"] * 0.5 for f in frames)
    med_cx = centers[len(centers) // 2]

    dy_fix = 0
    dx_fix = 0
    if med_bot < -4 or med_bot > 5:
        dy_fix = 1 - med_bot
    if clip_name in ("idle", "walk", "run", "combat_idle", "rest", "talk", "emote_bow", "hurt", "die"):
        max_w = max(f["w"] for f in frames)
        if abs(med_cx) > max(8, max_w * 0.35):
            dx_fix = -int(round(med_cx))

    fixed = []
    for f in frames:
        nf = dict(f)
        nf["ox"] = f["ox"] + dx_fix
        nf["oy"] = f["oy"] + dy_fix
        fixed.append(nf)
    return fixed


def expand_dirs_to_8(avail_dirs: list[str]) -> list[str]:
    s = set(avail_dirs)
    if {"D", "L", "R", "U"} <= s:
        return ["D", "R", "R", "R", "U", "L", "L", "L"]
    if {"D", "L", "R"} <= s:
        return ["D", "R", "R", "R", "R", "L", "L", "L"]
    if {"L", "R"} <= s:
        return ["R", "R", "R", "R", "L", "L", "L", "L"]
    d0 = avail_dirs[0]
    return [d0] * 8


def pack_paginated_atlases(items: list[tuple[str, np.ndarray]], max_dim: int = MAX_ATLAS_DIM, pad: int = 2):
    ordered = sorted(items, key=lambda kv: (-kv[1].shape[0], -kv[1].shape[1], kv[0]))
    pages = []
    rect_map: dict[str, list[int]] = {}
    cur_placements = []
    cx, cy, row_h, used_w = pad, pad, 0, pad

    def flush_page():
        nonlocal cur_placements, cx, cy, row_h, used_w
        if not cur_placements:
            return
        pw = min(max_dim, max(16, used_w))
        ph = min(max_dim, max(16, cy + row_h + pad))
        arr = np.zeros((ph, pw, 4), dtype=np.uint8)
        pidx = len(pages)
        for key, im_arr, px, py, w, h in cur_placements:
            arr[py:py + h, px:px + w] = im_arr
            rect_map[key] = [pidx, px, py, w, h]
        pages.append((arr, pw, ph))
        cur_placements = []
        cx, cy, row_h, used_w = pad, pad, 0, pad

    for key, im_arr in ordered:
        h, w = im_arr.shape[:2]
        assert w + pad * 2 <= max_dim and h + pad * 2 <= max_dim
        if cx + w + pad > max_dim and cx > pad:
            cx = pad
            cy += row_h + pad
            row_h = 0
        if cy + h + pad > max_dim:
            flush_page()
        cur_placements.append((key, im_arr, cx, cy, w, h))
        cx += w + pad
        row_h = max(row_h, h)
        used_w = max(used_w, cx)

    flush_page()
    return pages, rect_map


def compute_outfit_divergence(orig: np.ndarray, redrawn: np.ndarray) -> float:
    """Measure % of overlapping opaque pixels whose RGB shifted by >= 28 (L1)."""
    h = min(orig.shape[0], redrawn.shape[0])
    w = min(orig.shape[1], redrawn.shape[1])
    o = orig[-h:, :w]
    n = redrawn[-h:, :w]
    mask = (o[:, :, 3] >= 128) & (n[:, :, 3] >= 128)
    tot = int(mask.sum())
    if tot == 0:
        return 0.0
    diff = np.abs(o[:, :, :3].astype(np.int16) - n[:, :, :3].astype(np.int16)).sum(axis=2)
    changed = int(((diff >= 28) & mask).sum())
    return (changed / float(tot)) * 100.0


def build_qa_sheets(qa_dir: Path, qa_samples: list[dict[str, Any]]) -> None:
    qa_dir.mkdir(parents=True, exist_ok=True)
    npcs = [s for s in qa_samples if s["category"] == "npc"]
    mobs = [s for s in qa_samples if s["category"] in ("mob", "boss") and s["subcat"] not in ("beast", "beast_boss")]

    # Two 5x zoomed pages for all 42 NPCs (Orig D | New D | New R | New U)
    for page_idx, chunk in enumerate([npcs[:21], npcs[21:]]):
        cols = 3
        cw, ch = 560, 260
        rows = (len(chunk) + cols - 1) // cols
        canvas = Image.new("RGBA", (cols * cw, rows * ch + 42), (24, 21, 18, 255))
        dr = ImageDraw.Draw(canvas)
        dr.text(
            (12, 10),
            f"REDESIGNED ORIGINAL HKH NPCs PAGE {page_idx + 1}/2 (Orig WS D | New HKH D | New HKH R | New HKH U)",
            fill=(255, 232, 168, 255),
        )
        for i, s in enumerate(chunk):
            gidx = page_idx * 21 + i + 1
            r, c = divmod(i, cols)
            x0, y0 = c * cw, 42 + r * ch
            dr.rectangle([x0 + 1, y0 + 1, x0 + cw - 2, y0 + ch - 2], fill=(40, 36, 32, 255), outline=(82, 72, 62, 255))
            ims = [("OrigD", s["orig_d"]), ("NewD", s["new_d"])]
            if s.get("new_r") is not None:
                ims.append(("NewR", s["new_r"]))
            if s.get("new_u") is not None:
                ims.append(("NewU", s["new_u"]))
            sc = 5
            while sc > 2 and (max(im.height for _, im in ims) * sc > ch - 46 or sum(im.width * sc + 10 for _, im in ims) > cw - 16):
                sc -= 1
            cx = x0 + 10
            gy = y0 + ch - 22
            for lbl, im in ims:
                up = im.resize((im.width * sc, im.height * sc), Image.NEAREST)
                canvas.paste(up, (cx, gy - up.height), up)
                tcol = (165, 195, 225, 255) if lbl == "OrigD" else (155, 238, 170, 255)
                dr.text((cx, gy + 2), lbl, fill=tcol)
                cx += up.width + 10
            dr.text(
                (x0 + 6, y0 + 4),
                f"{gidx:02d}. {s['sheetId']} (diff {s['divPct']:.0f}%)",
                fill=(248, 228, 188, 255),
            )
        out_p = qa_dir / f"redesigned_npcs_p{page_idx + 1}.png"
        canvas.save(out_p, optimize=True)
        print(f"  QA Sheet saved: {out_p} ({canvas.size})")

    # 4x zoomed page for all 28 non-beast Mobs & Bosses (Orig D | New D | New R)
    cols = 4
    cw, ch = 460, 250
    rows = (len(mobs) + cols - 1) // cols
    canvas = Image.new("RGBA", (cols * cw, rows * ch + 42), (24, 21, 18, 255))
    dr = ImageDraw.Draw(canvas)
    dr.text(
        (12, 10),
        f"REDESIGNED ORIGINAL HKH MOBS & BOSSES ({len(mobs)} Humanoids/Constructs | Orig D | New D | New R)",
        fill=(255, 220, 155, 255),
    )
    for i, s in enumerate(mobs):
        r, c = divmod(i, cols)
        x0, y0 = c * cw, 42 + r * ch
        dr.rectangle([x0 + 1, y0 + 1, x0 + cw - 2, y0 + ch - 2], fill=(40, 36, 32, 255), outline=(82, 72, 62, 255))
        ims = [("OrigD", s["orig_d"]), ("NewD", s["new_d"])]
        if s.get("new_r") is not None:
            ims.append(("NewR", s["new_r"]))
        sc = 4
        while sc > 1 and (max(im.height for _, im in ims) * sc > ch - 46 or sum(im.width * sc + 8 for _, im in ims) > cw - 16):
            sc -= 1
        cx = x0 + 8
        gy = y0 + ch - 20
        for lbl, im in ims:
            up = im.resize((im.width * sc, im.height * sc), Image.NEAREST)
            canvas.paste(up, (cx, gy - up.height), up)
            dr.text((cx, gy + 2), lbl, fill=(195, 190, 175, 255))
            cx += up.width + 8
        dr.text(
            (x0 + 6, y0 + 4),
            f"{i + 1:02d}. {s['sheetId']} (diff {s['divPct']:.0f}%)",
            fill=(248, 226, 184, 255),
        )
    out_m = qa_dir / "redesigned_mobs_bosses.png"
    canvas.save(out_m, optimize=True)
    print(f"  QA Sheet saved: {out_m} ({canvas.size})")


def main() -> None:
    parser = argparse.ArgumentParser(description="Pack original Song-Ming redesigned faceless NPC & Mob Rig2D atlases.")
    parser.add_argument("--qa-dir", type=str, default="", help="Optional output directory for 5x QA contact sheets.")
    parser.add_argument("--dry-run", action="store_true", help="Run redraw + QA without writing into public/assets/.")
    args = parser.parse_args()

    t0 = time.time()
    print(f"Loading PAK: {PAK_PATH}")
    extractor = PakExtractor(PAK_PATH)

    pools: dict[str, dict[str, Any]] = {
        "npcs": {"dedup": {}, "sync_items": []},
        "mobs": {"dedup": {}, "sync_items": []},
    }
    actors_out: list[dict[str, Any]] = []
    qa_samples: list[dict[str, Any]] = []
    divergence_by_npc: dict[str, float] = {}

    for idx, cfg in enumerate(CURATED_ACTORS):
        sid = cfg["sheet_id"]
        cat = cfg["category"]
        pool_key = "npcs" if cat == "npc" else "mobs"
        pool = pools[pool_key]

        raw_clips = select_actor_clips(extractor, cfg)
        assert "idle" in raw_clips, f"Actor {sid} missing idle clip!"

        idle_d0 = raw_clips["idle"].get("D") or next(iter(raw_clips["idle"].values()))
        standing_h_px = max(f["h"] for f in idle_d0["frames"])
        height_m = round(standing_h_px / PX_PER_M, 4)

        sample_orig_d = None
        sample_new_d = None
        sample_new_r = None
        sample_new_u = None
        sample_div = 0.0

        clips_meta: dict[str, Any] = {}
        for cname, dmap in raw_clips.items():
            assert "meditate" not in cname.lower(), f"Forbidden clip name {cname}"
            dirs_meta: dict[str, Any] = {}
            for dlab, fb in sorted(dmap.items()):
                fixed_frames = fix_clip_pivots(fb["frames"], cname)
                processed_frames = []
                for f_i, f in enumerate(fixed_frames):
                    orig_clean = sanitize_binary_alpha(f["crop"])
                    sync_arr, new_ox, new_oy = redraw_actor_frame(orig_clean, sid, dlab, int(f["ox"]), int(f["oy"]))

                    # Verify 100% binary alpha
                    uniq_a = set(int(v) for v in np.unique(sync_arr[:, :, 3]))
                    assert uniq_a <= {0, 255}, f"Non-binary alpha on {sid}.{cname}.{dlab}[{f_i}]: {uniq_a}"

                    if cname == "idle" and f_i == 0:
                        if dlab == "D" or (sample_orig_d is None and dlab in ("R", "L")):
                            sample_orig_d = Image.fromarray(orig_clean, "RGBA")
                            sample_new_d = Image.fromarray(sync_arr, "RGBA")
                            sample_div = compute_outfit_divergence(orig_clean, sync_arr)
                        if dlab == "R":
                            sample_new_r = Image.fromarray(sync_arr, "RGBA")
                        if dlab == "U":
                            sample_new_u = Image.fromarray(sync_arr, "RGBA")

                    sig = struct.pack("<HH", sync_arr.shape[1], sync_arr.shape[0]) + sync_arr.tobytes()
                    fid = pool["dedup"].get(sig)
                    if fid is None:
                        fid = f"{pool_key[0]}{len(pool['sync_items'])}"
                        pool["dedup"][sig] = fid
                        pool["sync_items"].append((fid, sync_arr))

                    pw, ph = int(sync_arr.shape[1]), int(sync_arr.shape[0])
                    processed_frames.append({
                        "fid": fid,
                        "w": pw,
                        "h": ph,
                        "ox": new_ox,
                        "oy": new_oy,
                        "wM": round(pw / PX_PER_M, 4),
                        "hM": round(ph / PX_PER_M, 4),
                        "anchorX": round((-new_ox) / float(pw), 4),
                        "anchorY": round((new_oy + ph) / float(ph), 4),
                    })

                dirs_meta[dlab] = {
                    "fps": fb["fps"],
                    "frameCount": len(processed_frames),
                    "loop": cname not in ("attack", "attack_2", "attack_3", "hurt", "die", "emote_bow"),
                    "frames": processed_frames,
                }
            clips_meta[cname] = {
                "dirs": dirs_meta,
                "compass8Map": expand_dirs_to_8(sorted(dirs_meta.keys())),
            }

        if cat == "npc":
            divergence_by_npc[sid] = sample_div
        qa_samples.append({
            "sheetId": sid,
            "category": cat,
            "subcat": cfg["subcat"],
            "orig_d": sample_orig_d,
            "new_d": sample_new_d,
            "new_r": sample_new_r,
            "new_u": sample_new_u,
            "divPct": sample_div,
        })
        actors_out.append({
            "sheetId": sid,
            "category": cat,
            "pool": pool_key,
            "heightM": height_m,
            "clips": clips_meta,
        })

        if (idx + 1) % 20 == 0 or idx + 1 == len(CURATED_ACTORS):
            print(f"  Redrawn {idx + 1}/{len(CURATED_ACTORS)} actors ({time.time() - t0:.1f}s)...")

    # Pack master PNG atlases (strictly <= 4096 x 4096, 1 page per pool!)
    all_rects: dict[str, list[int]] = {}
    atlas_info: dict[str, list[dict[str, Any]]] = {}

    for pool_key in ("npcs", "mobs"):
        pages, rects = pack_paginated_atlases(pools[pool_key]["sync_items"], max_dim=MAX_ATLAS_DIM, pad=2)
        assert len(pages) == 1, f"{pool_key} overflowed to {len(pages)} pages!"
        all_rects.update(rects)
        atlas_info[pool_key] = []
        for pidx, (arr, pw, ph) in enumerate(pages):
            assert pw <= MAX_ATLAS_DIM and ph <= MAX_ATLAS_DIM
            uniq_a = set(int(v) for v in np.unique(arr[:, :, 3]))
            assert uniq_a <= {0, 255}, f"Non-binary alpha in packed {pool_key} atlas!"
            rel_img = f"atlases/sheets/atlas_{pool_key}_synced_p{pidx}.png"
            out_path = RIG2D_DIR / rel_img
            im = Image.fromarray(arr, "RGBA")
            if not args.dry_run:
                ATLAS_DIR.mkdir(parents=True, exist_ok=True)
                im.save(out_path, optimize=True)
                n_bytes = out_path.stat().st_size
            else:
                n_bytes = 0
            atlas_info[pool_key].append({
                "image": rel_img,
                "width": pw,
                "height": ph,
                "bytes": n_bytes,
            })
            print(f"  Packed {rel_img}: {pw}x{ph} ({n_bytes:,} bytes, {len(pools[pool_key]['sync_items'])} unique frames)")

    # Write all 81 Rig2D v4 .sheet.json descriptors
    if not args.dry_run:
        SHEETS_DIR.mkdir(parents=True, exist_ok=True)
        for a in actors_out:
            pool_key = a["pool"]
            pages_list = atlas_info[pool_key]
            rig_clips: dict[str, Any] = {}
            frames3d: list[list[list[int]]] = []
            frames_dir: list[list[float]] = []
            abs_idx = 0

            for cname, cdata in a["clips"].items():
                c8 = cdata["compass8Map"]
                dmap = cdata["dirs"]
                max_fc = max(d["frameCount"] for d in dmap.values())
                ref_d = dmap[c8[0]]
                fps = ref_d["fps"]
                dur_ms = int(round((max_fc / fps) * 1000))
                rig_clips[cname] = {
                    "fps": fps,
                    "loop": ref_d["loop"],
                    "durationMs": dur_ms,
                    "frameCount": max_fc,
                    "firstFrameIdx": abs_idx,
                }
                h_mm = int(round(a["heightM"] * 1000))
                for fi in range(max_fc):
                    frames3d.append([
                        [0, 0, 0],
                        [260, int(h_mm * 0.56), 0],
                        [-260, int(h_mm * 0.56), 0],
                        [-320, int(h_mm * 0.52), 180],
                    ])
                    for dir_slot in range(8):
                        dlab = c8[dir_slot]
                        dm = dmap[dlab]
                        fe = dm["frames"][fi % dm["frameCount"]]
                        pidx, px, py, rw, rh = all_rects[fe["fid"]]
                        pg = pages_list[pidx]
                        pw, ph = pg["width"], pg["height"]
                        u0 = round(px / float(pw), 6)
                        u1 = round((px + rw) / float(pw), 6)
                        v0 = round(1.0 - (py + rh) / float(ph), 6)
                        v1 = round(1.0 - py / float(ph), 6)
                        frames_dir.append([
                            pidx, u0, v0, u1, v1,
                            fe["wM"], fe["hM"], fe["anchorX"], fe["anchorY"],
                        ])
                    abs_idx += 1

            # Runtime contract aliases (0 extra atlas bytes!)
            if a["sheetId"] in ("crowd_thieu_lam_de_tu", "crowd_vo_dang_de_tu") and "drill_martial" not in rig_clips:
                src_key = "attack" if "attack" in rig_clips else "idle"
                src_c = rig_clips[src_key]
                eff_fps = max(4.0, round(src_c["fps"] * 0.75, 2))
                rig_clips["drill_martial"] = {
                    "fps": eff_fps,
                    "loop": True,
                    "durationMs": int(round((src_c["frameCount"] / eff_fps) * 1000)),
                    "frameCount": src_c["frameCount"],
                    "firstFrameIdx": src_c["firstFrameIdx"],
                }

            if a["category"] == "npc" and "talk" not in rig_clips:
                src_key = "emote_bow" if "emote_bow" in rig_clips else "idle"
                src_c = rig_clips[src_key]
                rig_clips["talk"] = {
                    "fps": src_c["fps"],
                    "loop": True,
                    "durationMs": src_c["durationMs"],
                    "frameCount": src_c["frameCount"],
                    "firstFrameIdx": src_c["firstFrameIdx"],
                }

            # Verify Gia Hung quality gate for ordinary citizen walk clips
            if a["sheetId"] in ORDINARY_CITIZEN_IDS:
                wc = rig_clips["walk"]
                assert wc["fps"] == 10.0 and wc["frameCount"] == 6 and wc["loop"] is True, (
                    f"Ordinary citizen walk mismatch on {a['sheetId']}: {wc}"
                )

            body_cy = round(a["heightM"] * 0.55, 3)
            sheet_def = {
                "schemaVersion": "4.0.0-colong-rig2d",
                "id": a["sheetId"],
                "kind": "sheet",
                "heightM": a["heightM"],
                "resPx": RIG2D_RES_PX,
                "spanM": RIG2D_SPAN_M,
                "camCenterY": body_cy,
                "bodyCenterY": body_cy,
                "camElevDeg": 6.0,
                "dirs": RIG2D_DIRS_8,
                "pages": pages_list,
                "clips": rig_clips,
                "frames3d": frames3d,
                "framesDir": frames_dir,
            }
            (SHEETS_DIR / f"{a['sheetId']}.sheet.json").write_text(
                json.dumps(sheet_def, separators=(",", ":")), encoding="utf-8"
            )
        print(f"  Updated all {len(actors_out)} Rig2D .sheet.json files in {SHEETS_DIR}")

    if args.qa_dir:
        build_qa_sheets(Path(args.qa_dir), qa_samples)

    # Summary divergence audit across all 42 NPCs
    min_sid = min(divergence_by_npc, key=divergence_by_npc.get)
    avg_div = sum(divergence_by_npc.values()) / max(1, len(divergence_by_npc))
    print(f"\n=== REDESIGN & FACELESS PACK COMPLETE ({time.time() - t0:.1f}s) ===")
    print(f"NPCs redesigned: {len(divergence_by_npc)} | Avg pixel divergence vs WS: {avg_div:.1f}% | Min: {min_sid} ({divergence_by_npc[min_sid]:.1f}%)")
    low_div = [(k, v) for k, v in sorted(divergence_by_npc.items(), key=lambda kv: kv[1]) if v < 55.0]
    if low_div:
        print("  Low-divergence NPCs (<55%):", low_div)


if __name__ == "__main__":
    main()
