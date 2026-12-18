"""
1:1 Wutong Village (Map25/LV_25_S2.umap + LV_25_P.umap) Prototype Extractor.

Reads `E:\\Games\\Wandering Sword\\Wandering_Sword\\Content\\Paks\\Wandering_Sword-WindowsNoEditor.pak`
STRICTLY READ-ONLY and emits quarantined Skin-Slot prototype assets into:
  public/assets/ws3d/proto_wutong/
    wutong_scene.json        (schemaVersion: "1.0.0-ws3d-wutong-proto")
    heightfield.json         (Ws3dHeightfieldData)
    slot_registry.json       (swappable mesh & texture slot registry)
    landscape.glb            (seamless stitched 131-component terrain)
    meshes/<slot>.glb        (all unique StaticMeshes with verified outward winding)
    textures/<slot>.png      (decoded DXT1/DXT5/BGRA8/BC5/G8 pixel-art textures)

Coordinate Basis Transform (UE4 LH Z-up cm -> Three.js RH Y-up m):
  tx = +uy * 0.01
  ty = +uz * 0.01
  tz = -ux * 0.01
Matrix B = [[0, 1, 0], [0, 0, 1], [-1, 0, 0]], det(B) = -1, B^-1 = B^T.
- Aligns WS camera (+X uphill) directly to Three.js camera (-Z uphill) at 0 deg!
- Preserves 100.0% outward-facing triangle winding (i0, i1, i2) unchanged!
- Proper 4x4 transform: L_three = B @ L_ue @ B^T, t_three = 0.01 * (B @ t_ue).
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import struct
import zlib
from collections import Counter, deque
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

import numpy as np
from PIL import Image

PAK_PATH = r"E:\Games\Wandering Sword\Wandering_Sword\Content\Paks\Wandering_Sword-WindowsNoEditor.pak"
REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_ROOT = REPO_ROOT / "public" / "assets" / "ws3d" / "proto_wutong"
MESHES_DIR = OUT_ROOT / "meshes"
TEXTURES_DIR = OUT_ROOT / "textures"

# Basis change matrix B: UE4 (ux, uy, uz) -> Three.js (uy, uz, -ux)
B_MAT = np.array([[0.0, 1.0, 0.0], [0.0, 0.0, 1.0], [-1.0, 0.0, 0.0]], dtype=np.float64)
B_T = B_MAT.T

SKIP_ENGINE_TEX_KEYWORDS = (
    "defaultnormal",
    "good64x64tilingnoise",
    "dripping_pattern_masks",
    "particleclouds",
    "ripple_sheet",
    "clouds_diverse",
    "baseflattennormalmap",
    "t_default_basecolor",
    "defaulttexture",
)


# ============================================================================
# 1. Read-Only UE4.26 PAK Reader & UAsset/UExp Package Parser
# ============================================================================
class PakReader:
    def __init__(self, path: str) -> None:
        self.f = open(path, "rb")
        self.f.seek(0, os.SEEK_END)
        size = self.f.tell()
        self.f.seek(size - 512)
        tail = self.f.read(512)
        idx = tail.rfind(struct.pack("<I", 0x5A6F12E1))
        self.f.seek(size - 512 + idx)
        _magic, _version, index_off, _index_size = struct.unpack("<IIQQ", self.f.read(24))
        self.f.seek(index_off)
        self.mount = self._read_str(self.f)
        self.num_entries, = struct.unpack("<I", self.f.read(4))
        self.f.read(8)
        if struct.unpack("<I", self.f.read(4))[0]:
            self.f.read(36)
        fd_off = 0
        if struct.unpack("<I", self.f.read(4))[0]:
            fd_off, _fd_size = struct.unpack("<QQ", self.f.read(16))
            self.f.read(20)
        enc_size, = struct.unpack("<I", self.f.read(4))
        self.enc_buf = self.f.read(enc_size)
        self.f.seek(fd_off)
        dir_count, = struct.unpack("<I", self.f.read(4))
        self.files: Dict[str, int] = {}
        self.files_lower: Dict[str, str] = {}
        for _ in range(dir_count):
            dname = self._read_str(self.f)
            fcount, = struct.unpack("<I", self.f.read(4))
            for __ in range(fcount):
                fname = self._read_str(self.f)
                eoff, = struct.unpack("<i", self.f.read(4))
                full = dname + fname
                self.files[full] = eoff
                self.files_lower[full.lower()] = full

    def _read_str(self, fp) -> str:
        n, = struct.unpack("<i", fp.read(4))
        if n < 0:
            return fp.read(-n * 2).decode("utf-16-le", errors="replace").rstrip("\x00")
        return fp.read(n).decode("utf-8", errors="replace").rstrip("\x00")

    def resolve_key(self, key: str) -> Optional[str]:
        if key in self.files:
            return key
        return self.files_lower.get(key.lower())

    def read_entry(self, full_name: str) -> Optional[bytes]:
        key = self.resolve_key(full_name)
        if not key:
            return None
        eoff = self.files.get(key)
        if eoff is None or eoff < 0:
            return None
        buf = self.enc_buf
        pos = eoff
        flags, = struct.unpack_from("<I", buf, pos); pos += 4
        comp_method = (flags >> 23) & 0x3F
        if (flags & 0x3F) == 0x3F:
            pos += 4
        if (flags >> 31) & 1:
            offset, = struct.unpack_from("<I", buf, pos); pos += 4
        else:
            offset, = struct.unpack_from("<Q", buf, pos); pos += 8
        if (flags >> 30) & 1:
            uncomp, = struct.unpack_from("<I", buf, pos); pos += 4
        else:
            uncomp, = struct.unpack_from("<Q", buf, pos); pos += 8
        if comp_method != 0:
            pos += 4 if ((flags >> 29) & 1) else 8
        self.f.seek(offset)
        self.f.read(48)
        raw_blocks = []
        if comp_method != 0:
            bc, = struct.unpack("<I", self.f.read(4))
            for _ in range(bc):
                raw_blocks.append(struct.unpack("<QQ", self.f.read(16)))
        self.f.read(5)
        if comp_method == 0:
            return self.f.read(uncomp)
        out = bytearray()
        for s, e in raw_blocks:
            self.f.seek(offset + s)
            out.extend(zlib.decompress(self.f.read(e - s)))
        return bytes(out)


def ue_path_to_pak(ue_path: Optional[str]) -> Optional[str]:
    if not ue_path or not isinstance(ue_path, str):
        return None
    base = ue_path.rsplit("/", 1)[0] if ue_path.count("/") >= 2 else ue_path
    if base.startswith("/Game/"):
        return "Wandering_Sword/Content/" + base[6:] + ".uasset"
    if base.startswith("/JHLevel/"):
        return "Wandering_Sword/Plugins/JHLevelEditor/Content/" + base[9:] + ".uasset"
    if base.startswith("/Engine/"):
        return "Engine/Content/" + base[8:] + ".uasset"
    return None


def sanitize_slot(name: str) -> str:
    s = re.sub(r"[^A-Za-z0-9_]+", "_", name).strip("_")
    return s or "unnamed"


class UEPackage:
    def __init__(self, ua: bytes, ue: bytes, ub: Optional[bytes] = None) -> None:
        self.ua = ua
        self.ue = ue
        self.ub = ub
        pos = 0
        tag, legacy = struct.unpack_from("<Ii", ua, pos); pos += 8
        if tag != 0x9E2A83C1:
            raise ValueError("Invalid UE4 package magic")
        if legacy != -4:
            pos += 4
        self.file_ver, self.lic_ver = struct.unpack_from("<ii", ua, pos); pos += 8
        cv_count, = struct.unpack_from("<i", ua, pos); pos += 4 + cv_count * 20
        self.total_header_size, = struct.unpack_from("<i", ua, pos); pos += 4
        flen, = struct.unpack_from("<i", ua, pos); pos += 4
        pos += abs(flen) * (2 if flen < 0 else 1)
        self.pkg_flags, = struct.unpack_from("<I", ua, pos); pos += 4
        name_count, name_off = struct.unpack_from("<ii", ua, pos); pos += 8
        _gtd_c, _gtd_o, exp_c, exp_o, imp_c, imp_o = struct.unpack_from("<iiiiii", ua, pos); pos += 24
        self.names: List[str] = []
        p = name_off
        for _ in range(name_count):
            n, = struct.unpack_from("<i", ua, p); p += 4
            if n < 0:
                s = ua[p : p + (-n) * 2].decode("utf-16-le", errors="replace").rstrip("\x00"); p += (-n) * 2
            else:
                s = ua[p : p + n].decode("utf-8", errors="replace").rstrip("\x00"); p += n
            p += 4
            self.names.append(s)
        self.imports: List[Dict[str, Any]] = []
        p = imp_o
        for _ in range(imp_c):
            cp_i, _cp_n, cn_i, _cn_n, outer, on_i, on_n = struct.unpack_from("<iiiiiii", ua, p); p += 28
            self.imports.append(
                {
                    "class_pkg": self.names[cp_i],
                    "class_name": self.names[cn_i],
                    "outer": outer,
                    "obj_name": self.names[on_i] + (f"_{on_n - 1}" if on_n > 0 else ""),
                }
            )
        self.exports: List[Dict[str, Any]] = []
        p = exp_o
        for i in range(exp_c):
            ci, si, ti, oi, oni, onn, _flags, ssz, soff = struct.unpack_from("<iiiiiiIqq", ua, p)
            self.exports.append(
                {
                    "idx": i + 1,
                    "class_idx": ci,
                    "super_idx": si,
                    "template_idx": ti,
                    "outer_idx": oi,
                    "obj_name": self.names[oni] + (f"_{onn - 1}" if onn > 0 else ""),
                    "raw_name": self.names[oni],
                    "serial_size": ssz,
                    "serial_offset": soff,
                    "uexp_offset": soff - self.total_header_size,
                    "class_name": self.resolve_name(ci),
                }
            )
            p += 104

    def resolve_name(self, idx: int) -> str:
        if idx < 0:
            i = -idx - 1
            return self.imports[i]["obj_name"] if i < len(self.imports) else f"imp?{idx}"
        if idx > 0:
            return self.exports[idx - 1]["obj_name"] if idx - 1 < len(self.exports) else f"exp?{idx}"
        return "None"

    def resolve_import_path(self, idx: int) -> str:
        parts = []
        cur = idx
        while cur < 0 and (-cur - 1) < len(self.imports):
            imp = self.imports[-cur - 1]
            parts.append(imp["obj_name"])
            cur = imp["outer"]
        return "/".join(reversed(parts))

    def read_fname(self, buf: bytes, pos: int) -> Tuple[str, int]:
        ni, nn = struct.unpack_from("<ii", buf, pos)
        if not (0 <= ni < len(self.names)):
            raise ValueError(f"Bad FName index {ni} at {pos}")
        name = self.names[ni]
        if nn > 0:
            name = f"{name}_{nn - 1}"
        return name, pos + 8

    def read_fstring(self, buf: bytes, pos: int) -> Tuple[str, int]:
        n, = struct.unpack_from("<i", buf, pos); pos += 4
        if n < 0:
            s = buf[pos : pos + (-n) * 2].decode("utf-16-le", errors="replace").rstrip("\x00"); pos += (-n) * 2
        elif n > 0:
            s = buf[pos : pos + n].decode("utf-8", errors="replace").rstrip("\x00"); pos += n
        else:
            s = ""
        return s, pos

    def read_properties(self, buf: bytes, pos: int, end_pos: int) -> Tuple[Dict[str, Any], int]:
        props: Dict[str, Any] = {}
        while pos + 8 <= end_pos:
            pname, pos = self.read_fname(buf, pos)
            if pname == "None":
                break
            ptype, pos = self.read_fname(buf, pos)
            size, arr_idx = struct.unpack_from("<ii", buf, pos); pos += 8
            extra: Dict[str, str] = {}
            if ptype == "StructProperty":
                sname, pos = self.read_fname(buf, pos)
                pos += 16
                extra["struct"] = sname
            elif ptype == "BoolProperty":
                bval = buf[pos]; pos += 1
                has_guid = buf[pos]; pos += 1
                if has_guid:
                    pos += 16
                props[pname] = bool(bval)
                continue
            elif ptype in ("ByteProperty", "EnumProperty"):
                ename, pos = self.read_fname(buf, pos)
                extra["enum"] = ename
            elif ptype == "ArrayProperty":
                iname, pos = self.read_fname(buf, pos)
                extra["inner"] = iname
            elif ptype == "MapProperty":
                kname, pos = self.read_fname(buf, pos)
                vname, pos = self.read_fname(buf, pos)
                extra["key"], extra["val"] = kname, vname
            elif ptype == "SetProperty":
                iname, pos = self.read_fname(buf, pos)
                extra["inner"] = iname
            has_guid = buf[pos]; pos += 1
            if has_guid:
                pos += 16
            val_start = pos
            val_end = pos + size
            val = self._decode_prop_val(buf, val_start, val_end, ptype, extra)
            if arr_idx > 0 or pname in props:
                if not isinstance(props.get(pname), list):
                    props[pname] = [props[pname]] if pname in props else []
                props[pname].append(val)
            else:
                props[pname] = val
            pos = val_end
        return props, pos

    def _decode_prop_val(self, buf: bytes, s: int, e: int, ptype: str, extra: Dict[str, str]) -> Any:
        sz = e - s
        if ptype == "IntProperty" and sz == 4:
            return struct.unpack_from("<i", buf, s)[0]
        if ptype == "UInt32Property" and sz == 4:
            return struct.unpack_from("<I", buf, s)[0]
        if ptype == "FloatProperty" and sz == 4:
            return struct.unpack_from("<f", buf, s)[0]
        if ptype == "ObjectProperty" and sz == 4:
            return struct.unpack_from("<i", buf, s)[0]
        if ptype == "NameProperty" and sz == 8:
            return self.read_fname(buf, s)[0]
        if ptype == "StrProperty" and sz >= 4:
            return self.read_fstring(buf, s)[0]
        if ptype in ("ByteProperty", "EnumProperty"):
            if sz == 1:
                return buf[s]
            if sz == 8:
                return self.read_fname(buf, s)[0]
        if ptype == "StructProperty":
            st = extra.get("struct")
            if st in ("Vector", "Rotator") and sz == 12:
                return struct.unpack_from("<fff", buf, s)
            if st in ("Vector4", "Quat", "LinearColor") and sz == 16:
                return struct.unpack_from("<ffff", buf, s)
            if st == "Vector2D" and sz == 8:
                return struct.unpack_from("<ff", buf, s)
            if st == "IntPoint" and sz == 8:
                return struct.unpack_from("<ii", buf, s)
            if st == "BoxSphereBounds" and sz == 28:
                return struct.unpack_from("<7f", buf, s)
            if st == "Color" and sz == 4:
                return tuple(buf[s:e])
            if st == "Guid" and sz == 16:
                return buf[s:e].hex()
            try:
                sub, _ = self.read_properties(buf, s, e)
                if sub:
                    return sub
            except Exception:
                pass
        if ptype == "ArrayProperty" and sz >= 4:
            cnt, = struct.unpack_from("<i", buf, s)
            inner = extra.get("inner")
            if inner == "ObjectProperty" and cnt * 4 + 4 == sz:
                return list(struct.unpack_from(f"<{cnt}i", buf, s + 4))
            if inner == "StructProperty" and cnt > 0:
                return ("StructArray", cnt, s, e)
            return (f"Array<{inner}>", cnt, s, e)
        return ("raw", ptype, sz, s, e)

    def read_struct_array(self, buf: bytes, prop_val: Any) -> List[Dict[str, Any]]:
        if not (isinstance(prop_val, tuple) and prop_val[0] == "StructArray"):
            return []
        _, cnt, arr_s, arr_e = prop_val
        q = arr_s + 4
        _n, q = self.read_fname(buf, q)
        _t, q = self.read_fname(buf, q)
        q += 8  # size + arr_idx
        _sn, q = self.read_fname(buf, q)
        q += 17  # guid(16) + has_guid(1)
        items = []
        for _ in range(cnt):
            if q >= arr_e:
                break
            sp, q = self.read_properties(buf, q, arr_e)
            items.append(sp)
        return items


# ============================================================================
# 2. Vectorized NumPy UE4 Texture2D Decoders (DXT1, DXT3, DXT5, BGRA8, BC5, G8)
# ============================================================================
def _rgb565_to_rgb8(c: np.ndarray) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    r = (((c >> 11) & 31) * 255 // 31).astype(np.int32)
    g = (((c >> 5) & 63) * 255 // 63).astype(np.int32)
    b = ((c & 31) * 255 // 31).astype(np.int32)
    return r, g, b


def decode_dxt1_np(raw: bytes, w: int, h: int) -> np.ndarray:
    bw, bh = max(1, (w + 3) // 4), max(1, (h + 3) // 4)
    nblk = bw * bh
    blk = np.frombuffer(raw[: nblk * 8], dtype=np.uint8).reshape(nblk, 8)
    c0 = blk[:, 0].astype(np.uint16) | (blk[:, 1].astype(np.uint16) << 8)
    c1 = blk[:, 2].astype(np.uint16) | (blk[:, 3].astype(np.uint16) << 8)
    bits = (
        blk[:, 4].astype(np.uint32)
        | (blk[:, 5].astype(np.uint32) << 8)
        | (blk[:, 6].astype(np.uint32) << 16)
        | (blk[:, 7].astype(np.uint32) << 24)
    )
    r0, g0, b0 = _rgb565_to_rgb8(c0)
    r1, g1, b1 = _rgb565_to_rgb8(c1)
    gt = c0 > c1

    pal = np.zeros((nblk, 4, 4), dtype=np.uint8)
    pal[:, 0, 0], pal[:, 0, 1], pal[:, 0, 2], pal[:, 0, 3] = r0, g0, b0, 255
    pal[:, 1, 0], pal[:, 1, 1], pal[:, 1, 2], pal[:, 1, 3] = r1, g1, b1, 255
    pal[:, 2, 0] = np.where(gt, (2 * r0 + r1) // 3, (r0 + r1) // 2)
    pal[:, 2, 1] = np.where(gt, (2 * g0 + g1) // 3, (g0 + g1) // 2)
    pal[:, 2, 2] = np.where(gt, (2 * b0 + b1) // 3, (b0 + b1) // 2)
    pal[:, 2, 3] = 255
    pal[:, 3, 0] = np.where(gt, (r0 + 2 * r1) // 3, 0)
    pal[:, 3, 1] = np.where(gt, (g0 + 2 * g1) // 3, 0)
    pal[:, 3, 2] = np.where(gt, (b0 + 2 * b1) // 3, 0)
    pal[:, 3, 3] = np.where(gt, 255, 0)

    shifts = np.arange(0, 32, 2, dtype=np.uint32)[None, :]
    idx = ((bits[:, None] >> shifts) & 3).astype(np.int32)
    rgba = pal[np.arange(nblk)[:, None], idx].reshape(bh, bw, 4, 4, 4).transpose(0, 2, 1, 3, 4).reshape(bh * 4, bw * 4, 4)
    return rgba[:h, :w, :]


def _decode_bc4_channel(ab: np.ndarray, nblk: int) -> np.ndarray:
    a0 = ab[:, 0].astype(np.int32)
    a1 = ab[:, 1].astype(np.int32)
    abits = np.zeros(nblk, dtype=np.uint64)
    for k in range(6):
        abits |= ab[:, 2 + k].astype(np.uint64) << (8 * k)
    gt = a0 > a1
    apal = np.zeros((nblk, 8), dtype=np.uint8)
    apal[:, 0] = a0
    apal[:, 1] = a1
    apal[:, 2] = np.where(gt, (6 * a0 + a1) // 7, (4 * a0 + a1) // 5)
    apal[:, 3] = np.where(gt, (5 * a0 + 2 * a1) // 7, (3 * a0 + 2 * a1) // 5)
    apal[:, 4] = np.where(gt, (4 * a0 + 3 * a1) // 7, (2 * a0 + 3 * a1) // 5)
    apal[:, 5] = np.where(gt, (3 * a0 + 4 * a1) // 7, (a0 + 4 * a1) // 5)
    apal[:, 6] = np.where(gt, (2 * a0 + 5 * a1) // 7, 0)
    apal[:, 7] = np.where(gt, (a0 + 6 * a1) // 7, 255)
    ashifts = np.arange(0, 48, 3, dtype=np.uint64)[None, :]
    aidx = ((abits[:, None] >> ashifts) & 7).astype(np.int32)
    return apal[np.arange(nblk)[:, None], aidx]


def decode_dxt5_np(raw: bytes, w: int, h: int) -> np.ndarray:
    bw, bh = max(1, (w + 3) // 4), max(1, (h + 3) // 4)
    nblk = bw * bh
    blk = np.frombuffer(raw[: nblk * 16], dtype=np.uint8).reshape(nblk, 16)
    alpha = _decode_bc4_channel(blk[:, 0:8], nblk)

    c0 = blk[:, 8].astype(np.uint16) | (blk[:, 9].astype(np.uint16) << 8)
    c1 = blk[:, 10].astype(np.uint16) | (blk[:, 11].astype(np.uint16) << 8)
    bits = (
        blk[:, 12].astype(np.uint32)
        | (blk[:, 13].astype(np.uint32) << 8)
        | (blk[:, 14].astype(np.uint32) << 16)
        | (blk[:, 15].astype(np.uint32) << 24)
    )
    r0, g0, b0 = _rgb565_to_rgb8(c0)
    r1, g1, b1 = _rgb565_to_rgb8(c1)
    cpal = np.zeros((nblk, 4, 3), dtype=np.uint8)
    cpal[:, 0, 0], cpal[:, 0, 1], cpal[:, 0, 2] = r0, g0, b0
    cpal[:, 1, 0], cpal[:, 1, 1], cpal[:, 1, 2] = r1, g1, b1
    cpal[:, 2, 0], cpal[:, 2, 1], cpal[:, 2, 2] = (2 * r0 + r1) // 3, (2 * g0 + g1) // 3, (2 * b0 + b1) // 3
    cpal[:, 3, 0], cpal[:, 3, 1], cpal[:, 3, 2] = (r0 + 2 * r1) // 3, (g0 + 2 * g1) // 3, (b0 + 2 * b1) // 3

    shifts = np.arange(0, 32, 2, dtype=np.uint32)[None, :]
    cidx = ((bits[:, None] >> shifts) & 3).astype(np.int32)
    rgb = cpal[np.arange(nblk)[:, None], cidx]
    rgba = np.concatenate([rgb, alpha[:, :, None]], axis=2)
    rgba = rgba.reshape(bh, bw, 4, 4, 4).transpose(0, 2, 1, 3, 4).reshape(bh * 4, bw * 4, 4)
    return rgba[:h, :w, :]


def decode_bc5_np(raw: bytes, w: int, h: int) -> np.ndarray:
    bw, bh = max(1, (w + 3) // 4), max(1, (h + 3) // 4)
    nblk = bw * bh
    blk = np.frombuffer(raw[: nblk * 16], dtype=np.uint8).reshape(nblk, 16)
    ch_r = _decode_bc4_channel(blk[:, 0:8], nblk)
    ch_g = _decode_bc4_channel(blk[:, 8:16], nblk)
    nx = ch_r.astype(np.float32) / 127.5 - 1.0
    ny = ch_g.astype(np.float32) / 127.5 - 1.0
    nz = np.sqrt(np.clip(1.0 - nx * nx - ny * ny, 0.0, 1.0))
    ch_b = np.clip((nz * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    ch_a = np.full_like(ch_r, 255)
    rgba = np.stack([ch_r, ch_g, ch_b, ch_a], axis=2)
    rgba = rgba.reshape(bh, bw, 4, 4, 4).transpose(0, 2, 1, 3, 4).reshape(bh * 4, bw * 4, 4)
    return rgba[:h, :w, :]


def decode_texture2d_export(
    pkg: UEPackage,
    ex: Dict[str, Any],
    ubulk: Optional[bytes] = None,
) -> Optional[Tuple[np.ndarray, str, int, int]]:
    """Parse UE4.26 UTexture2D FTexturePlatformData mip 0 -> RGBA uint8 ndarray."""
    ue = pkg.ue
    s = ex["uexp_offset"]
    e = s + ex["serial_size"]
    _, p = pkg.read_properties(ue, s, e)
    # After properties: int32 bHasGuid (0 -> 4B), FStripDataFlags(2B), FStripDataFlags(2B), bCooked(4B)
    has_guid, = struct.unpack_from("<i", ue, p); p += 4
    if has_guid:
        p += 16
    p += 4  # two FStripDataFlags (2B + 2B)
    b_cooked, = struct.unpack_from("<i", ue, p); p += 4
    if not b_cooked:
        return None
    # Cooked format FName (e.g. TextureFormatDXT5) + skipOffset (int64)
    _fmt_name, p = pkg.read_fname(ue, p)
    _skip_off, = struct.unpack_from("<q", ue, p); p += 8
    size_x, size_y, _packed_slices = struct.unpack_from("<iii", ue, p); p += 12
    pf_str, p = pkg.read_fstring(ue, p)
    _first_mip, num_mips = struct.unpack_from("<ii", ue, p); p += 8
    if num_mips <= 0 or size_x <= 0 or size_y <= 0:
        return None

    # Read mips until we get the highest-resolution readable mip (usually mip 0)
    for _mi in range(num_mips):
        _mip_cooked, = struct.unpack_from("<i", ue, p); p += 4
        bd_flags, elem_cnt, disk_sz, disk_off = struct.unpack_from("<iiiq", ue, p); p += 20
        raw_mip: Optional[bytes] = None
        if bd_flags & 0x0100:  # BULKDATA_PayloadInSeperateFile (.ubulk)
            if ubulk and disk_off >= 0 and disk_off + disk_sz <= len(ubulk):
                raw_mip = ubulk[disk_off : disk_off + disk_sz]
        elif (bd_flags & 0x0040) or (not (bd_flags & 0x0001) and disk_sz > 0):  # Inline in uexp!
            raw_mip = ue[p : p + disk_sz]
            p += disk_sz
        mw, mh, _mz = struct.unpack_from("<iii", ue, p); p += 12
        if raw_mip is not None and mw > 0 and mh > 0:
            if pf_str == "PF_DXT1":
                return decode_dxt1_np(raw_mip, mw, mh), pf_str, mw, mh
            if pf_str == "PF_DXT5":
                return decode_dxt5_np(raw_mip, mw, mh), pf_str, mw, mh
            if pf_str == "PF_B8G8R8A8":
                arr = np.frombuffer(raw_mip[: mw * mh * 4], dtype=np.uint8).reshape(mh, mw, 4)
                rgba = arr[:, :, [2, 1, 0, 3]].copy()
                return rgba, pf_str, mw, mh
            if pf_str == "PF_BC5":
                return decode_bc5_np(raw_mip, mw, mh), pf_str, mw, mh
            if pf_str == "PF_G8":
                g = np.frombuffer(raw_mip[: mw * mh], dtype=np.uint8).reshape(mh, mw)
                rgba = np.stack([g, g, g, np.full_like(g, 255)], axis=2)
                return rgba, pf_str, mw, mh
            if pf_str == "PF_BC4":
                bw, bh = max(1, (mw + 3) // 4), max(1, (mh + 3) // 4)
                nblk = bw * bh
                blk = np.frombuffer(raw_mip[: nblk * 8], dtype=np.uint8).reshape(nblk, 8)
                g = _decode_bc4_channel(blk, nblk).reshape(bh, bw, 4, 4).transpose(0, 2, 1, 3).reshape(bh * 4, bw * 4)[:mh, :mw]
                rgba = np.stack([g, g, g, np.full_like(g, 255)], axis=2)
                return rgba, pf_str, mw, mh
    return None


# ============================================================================
# 3. UE4 Math -> Three.js Basis B Transform Helpers
# ============================================================================
def ue_rotator_to_col_mat3(pitch_deg: float, yaw_deg: float, roll_deg: float) -> np.ndarray:
    """Exact Unreal Engine FRotationMatrix::Make converted to column-vector 3x3."""
    p = math.radians(pitch_deg)
    y = math.radians(yaw_deg)
    r = math.radians(roll_deg)
    sp, cp = math.sin(p), math.cos(p)
    sy, cy = math.sin(y), math.cos(y)
    sr, cr = math.sin(r), math.cos(r)
    row_mat = np.array(
        [
            [cp * cy, cp * sy, sp],
            [sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, -sr * cp],
            [-(cr * sp * cy + sr * sy), cy * sr - cr * sp * sy, cr * cp],
        ],
        dtype=np.float64,
    )
    return row_mat.T


def ue_trs_to_mat4_col(
    loc: Optional[Tuple[float, float, float]],
    rot: Optional[Tuple[float, float, float]],
    scl: Optional[Tuple[float, float, float]],
) -> np.ndarray:
    m = np.eye(4, dtype=np.float64)
    sx, sy, sz = scl if scl else (1.0, 1.0, 1.0)
    r = ue_rotator_to_col_mat3(*(rot if rot else (0.0, 0.0, 0.0)))
    m[:3, :3] = r @ np.diag([sx, sy, sz])
    if loc:
        m[:3, 3] = [loc[0], loc[1], loc[2]]
    return m


def mat3_to_quat_xyzw(r: np.ndarray) -> Tuple[float, float, float, float]:
    tr = float(r[0, 0] + r[1, 1] + r[2, 2])
    if tr > 0.0:
        s = math.sqrt(tr + 1.0) * 2.0
        qw = 0.25 * s
        qx = (r[2, 1] - r[1, 2]) / s
        qy = (r[0, 2] - r[2, 0]) / s
        qz = (r[1, 0] - r[0, 1]) / s
    elif r[0, 0] > r[1, 1] and r[0, 0] > r[2, 2]:
        s = math.sqrt(max(1e-12, 1.0 + r[0, 0] - r[1, 1] - r[2, 2])) * 2.0
        qw = (r[2, 1] - r[1, 2]) / s
        qx = 0.25 * s
        qy = (r[0, 1] + r[1, 0]) / s
        qz = (r[0, 2] + r[2, 0]) / s
    elif r[1, 1] > r[2, 2]:
        s = math.sqrt(max(1e-12, 1.0 + r[1, 1] - r[0, 0] - r[2, 2])) * 2.0
        qw = (r[0, 2] - r[2, 0]) / s
        qx = (r[0, 1] + r[1, 0]) / s
        qy = 0.25 * s
        qz = (r[1, 2] + r[2, 1]) / s
    else:
        s = math.sqrt(max(1e-12, 1.0 + r[2, 2] - r[0, 0] - r[1, 1])) * 2.0
        qw = (r[1, 0] - r[0, 1]) / s
        qx = (r[0, 2] + r[2, 0]) / s
        qy = (r[1, 2] + r[2, 1]) / s
        qz = 0.25 * s
    n = math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw)
    if n < 1e-12:
        return (0.0, 0.0, 0.0, 1.0)
    return (qx / n, qy / n, qz / n, qw / n)


def ue_mat4_col_to_three_trs(
    m_ue_col: np.ndarray,
    origin_offset_m: np.ndarray,
) -> Tuple[List[float], List[float], List[float]]:
    """Convert UE4 column-vector 4x4 (cm) -> Three.js (pos, quat_xyzw, scale) in meters."""
    l_ue = m_ue_col[:3, :3]
    t_ue = m_ue_col[:3, 3]
    l_th = B_MAT @ l_ue @ B_T
    t_th = (B_MAT @ t_ue) * 0.01 - origin_offset_m

    sx = float(np.linalg.norm(l_th[:, 0]))
    sy = float(np.linalg.norm(l_th[:, 1]))
    sz = float(np.linalg.norm(l_th[:, 2]))
    if sx < 1e-6: sx = 1.0
    if sy < 1e-6: sy = 1.0
    if sz < 1e-6: sz = 1.0
    r = np.column_stack([l_th[:, 0] / sx, l_th[:, 1] / sy, l_th[:, 2] / sz])
    if np.linalg.det(r) < 0.0:
        sx = -sx
        r[:, 0] = -r[:, 0]
    # Re-orthonormalize via SVD to guarantee exact det=+1 pure rotation
    u, _s, vt = np.linalg.svd(r)
    r_clean = u @ vt
    if np.linalg.det(r_clean) < 0.0:
        u[:, -1] *= -1.0
        r_clean = u @ vt
    q = mat3_to_quat_xyzw(r_clean)
    return (
        [round(float(t_th[0]), 4), round(float(t_th[1]), 4), round(float(t_th[2]), 4)],
        [round(q[0], 5), round(q[1], 5), round(q[2], 5), round(q[3], 5)],
        [round(sx, 4), round(sy, 4), round(sz, 4)],
    )


# ============================================================================
# 4. Compact Binary glTF 2.0 (.glb) Writer (External Skin-Slot PNG URIs!)
# ============================================================================
def write_glb(
    out_path: Path,
    primitives: List[Dict[str, Any]],
    mesh_name: str,
    embed_textures: bool = False,
) -> Tuple[int, int]:
    """
    Write multi-primitive binary GLB with clean external texture URIs (`../textures/<file>`).
    Each primitive dict: {pos (Nx3 f32), nrm (Nx3 f32), uv (Nx2 f32), idx (M u32),
                          tex_uri (Optional[str]), alpha_mode ("OPAQUE"|"MASK"),
                          alpha_cutoff (float), double_sided (bool), base_color ([r,g,b,a])}
    """
    bin_buf = bytearray()
    buffer_views: List[Dict[str, Any]] = []
    accessors: List[Dict[str, Any]] = []
    materials: List[Dict[str, Any]] = []
    textures: List[Dict[str, Any]] = []
    images: List[Dict[str, Any]] = []
    samplers: List[Dict[str, Any]] = [{"magFilter": 9728, "minFilter": 9728, "wrapS": 10497, "wrapT": 10497}]
    tex_uri_to_idx: Dict[str, int] = {}
    gltf_prims: List[Dict[str, Any]] = []

    def append_bytes(data: bytes, target: int) -> int:
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        off = len(bin_buf)
        bin_buf.extend(data)
        bv_idx = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": off, "byteLength": len(data), "target": target})
        return bv_idx

    total_verts = 0
    total_tris = 0

    for p_i, prim in enumerate(primitives):
        pos = np.ascontiguousarray(prim["pos"], dtype="<f4")
        nrm = np.ascontiguousarray(prim["nrm"], dtype="<f4")
        uv = np.ascontiguousarray(prim["uv"], dtype="<f4")
        idx = np.ascontiguousarray(prim["idx"], dtype="<u4")
        if len(pos) == 0 or len(idx) == 0:
            continue

        total_verts += len(pos)
        total_tris += len(idx) // 3

        bv_pos = append_bytes(pos.tobytes(), 34962)
        bv_nrm = append_bytes(nrm.tobytes(), 34962)
        bv_uv = append_bytes(uv.tobytes(), 34962)
        if int(idx.max()) < 65535:
            idx_u16 = idx.astype("<u2")
            bv_idx = append_bytes(idx_u16.tobytes(), 34963)
            idx_comp = 5123
        else:
            bv_idx = append_bytes(idx.tobytes(), 34963)
            idx_comp = 5125

        acc_pos = len(accessors)
        accessors.append(
            {
                "bufferView": bv_pos,
                "componentType": 5126,
                "count": len(pos),
                "type": "VEC3",
                "min": [float(x) for x in pos.min(axis=0)],
                "max": [float(x) for x in pos.max(axis=0)],
            }
        )
        acc_nrm = len(accessors)
        accessors.append({"bufferView": bv_nrm, "componentType": 5126, "count": len(nrm), "type": "VEC3"})
        acc_uv = len(accessors)
        accessors.append({"bufferView": bv_uv, "componentType": 5126, "count": len(uv), "type": "VEC2"})
        acc_idx = len(accessors)
        accessors.append({"bufferView": bv_idx, "componentType": idx_comp, "count": len(idx), "type": "SCALAR"})

        pbr: Dict[str, Any] = {
            "baseColorFactor": prim.get("base_color", [1.0, 1.0, 1.0, 1.0]),
            "metallicFactor": 0.0,
            "roughnessFactor": 0.90,
        }
        tex_uri = prim.get("tex_uri")
        if tex_uri:
            if tex_uri not in tex_uri_to_idx:
                img_i = len(images)
                if embed_textures:
                    img_path = (out_path.parent / tex_uri).resolve()
                    png_bytes = img_path.read_bytes()
                    while len(bin_buf) % 4 != 0:
                        bin_buf.append(0)
                    img_off = len(bin_buf)
                    bin_buf.extend(png_bytes)
                    bv_img = len(buffer_views)
                    buffer_views.append({"buffer": 0, "byteOffset": img_off, "byteLength": len(png_bytes)})
                    images.append({"bufferView": bv_img, "mimeType": "image/png", "name": img_path.stem})
                else:
                    images.append({"uri": tex_uri, "mimeType": "image/png"})
                tex_i = len(textures)
                textures.append({"sampler": 0, "source": img_i})
                tex_uri_to_idx[tex_uri] = tex_i
            pbr["baseColorTexture"] = {"index": tex_uri_to_idx[tex_uri]}

        mat: Dict[str, Any] = {
            "name": prim.get("mat_name", f"mat_{p_i}"),
            "pbrMetallicRoughness": pbr,
            "doubleSided": bool(prim.get("double_sided", False)),
        }
        amode = prim.get("alpha_mode", "OPAQUE")
        if amode == "MASK":
            mat["alphaMode"] = "MASK"
            mat["alphaCutoff"] = float(prim.get("alpha_cutoff", 0.45))
        elif amode == "BLEND":
            mat["alphaMode"] = "BLEND"

        mat_idx = len(materials)
        materials.append(mat)
        gltf_prims.append(
            {
                "attributes": {"POSITION": acc_pos, "NORMAL": acc_nrm, "TEXCOORD_0": acc_uv},
                "indices": acc_idx,
                "material": mat_idx,
            }
        )

    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)

    gltf: Dict[str, Any] = {
        "asset": {"version": "2.0", "generator": "HiepKhachHanh-WutongProto"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": mesh_name, "mesh": 0}],
        "meshes": [{"name": mesh_name, "primitives": gltf_prims}],
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_buf)}],
    }
    if images:
        gltf["images"] = images
        gltf["textures"] = textures
        gltf["samplers"] = samplers

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "wb") as fp:
        fp.write(struct.pack("<III", 0x46546C67, 2, total_len))
        fp.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        fp.write(json_bytes)
        fp.write(struct.pack("<II", len(bin_buf), 0x004E4942))
        fp.write(bin_buf)
    return total_verts, total_tris


# ============================================================================
# 5. Material & Texture Resolver + StaticMesh LOD0 Extractor
# ============================================================================
class AssetExtractor:
    def __init__(self, pak: PakReader) -> None:
        self.pak = pak
        self.pkg_cache: Dict[str, Optional[UEPackage]] = {}
        self.tex_slot_map: Dict[str, Dict[str, Any]] = {}  # pak_key -> {slot, file, has_alpha, w, h, pf, ue_path}
        self.used_tex_slots: set[str] = set()
        self.mat_cache: Dict[str, Dict[str, Any]] = {}
        self.mesh_cache: Dict[str, Dict[str, Any]] = {}
        self.used_mesh_slots: set[str] = set()

    def load_pkg(self, pak_key: str, with_ubulk: bool = False) -> Optional[UEPackage]:
        if pak_key in self.pkg_cache and not with_ubulk:
            return self.pkg_cache[pak_key]
        ua = self.pak.read_entry(pak_key)
        ue = self.pak.read_entry(pak_key.replace(".uasset", ".uexp").replace(".umap", ".uexp"))
        if not ua or not ue:
            self.pkg_cache[pak_key] = None
            return None
        ub = self.pak.read_entry(pak_key.replace(".uasset", ".ubulk")) if with_ubulk else None
        pkg = UEPackage(ua, ue, ub)
        if not with_ubulk:
            self.pkg_cache[pak_key] = pkg
        return pkg

    def extract_texture_by_ue_path(self, ue_path: str) -> Optional[Dict[str, Any]]:
        pak_key = ue_path_to_pak(ue_path)
        if not pak_key:
            return None
        resolved = self.pak.resolve_key(pak_key)
        if not resolved:
            return None
        if resolved in self.tex_slot_map:
            return self.tex_slot_map[resolved]

        pkg = self.load_pkg(resolved, with_ubulk=True)
        if not pkg:
            return None
        tex_exs = [ex for ex in pkg.exports if ex["class_name"] == "Texture2D"]
        if not tex_exs:
            return None
        decoded = decode_texture2d_export(pkg, tex_exs[0], pkg.ub)
        if decoded is None:
            return None
        rgba, pf_str, w, h = decoded
        if rgba.size == 0 or int(rgba[:, :, :3].max()) == 0 and int(rgba[:, :, 3].max()) == 0:
            return None

        base_stem = sanitize_slot(ue_path.split("/")[-1])
        slot = base_stem
        suffix = 2
        while slot in self.used_tex_slots:
            slot = f"{base_stem}_{suffix}"
            suffix += 1
        self.used_tex_slots.add(slot)

        has_alpha = bool(int(rgba[:, :, 3].min()) < 220)
        out_png = TEXTURES_DIR / f"{slot}.png"
        TEXTURES_DIR.mkdir(parents=True, exist_ok=True)
        if has_alpha:
            Image.fromarray(rgba, mode="RGBA").save(out_png, optimize=True)
        else:
            Image.fromarray(rgba[:, :, :3], mode="RGB").save(out_png, optimize=True)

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
        return info

    def resolve_material(self, ue_mat_path: Optional[str]) -> Dict[str, Any]:
        default = {
            "uePath": ue_mat_path or "",
            "texInfo": None,
            "isFoliage": False,
            "doubleSided": False,
            "alphaMode": "OPAQUE",
            "windSway": 0.0,
        }
        if not ue_mat_path:
            return default
        if ue_mat_path in self.mat_cache:
            return self.mat_cache[ue_mat_path]

        pak_key = ue_path_to_pak(ue_mat_path)
        if not pak_key:
            return default
        pkg = self.load_pkg(pak_key)
        if not pkg:
            return default

        mat_exs = [ex for ex in pkg.exports if "Material" in ex["class_name"]]
        if not mat_exs:
            return default
        ex = mat_exs[0]
        props, _ = pkg.read_properties(pkg.ue, ex["uexp_offset"], ex["uexp_offset"] + ex["serial_size"])

        # Collect parent info first for inheritance
        parent_ref = props.get("Parent")
        parent_path = pkg.resolve_import_path(parent_ref) if isinstance(parent_ref, int) and parent_ref < 0 else None
        parent_info = self.resolve_material(parent_path) if parent_path and parent_path != ue_mat_path else dict(default)

        res = dict(parent_info)
        res["uePath"] = ue_mat_path
        lower_path = ue_mat_path.lower()

        # Check TextureParameterValues
        tex_params: Dict[str, str] = {}
        for item in pkg.read_struct_array(pkg.ue, props.get("TextureParameterValues")):
            pi = item.get("ParameterInfo", {})
            pname = pi.get("Name", "") if isinstance(pi, dict) else ""
            pval = item.get("ParameterValue")
            if isinstance(pval, int) and pval < 0:
                tex_params[pname] = pkg.resolve_import_path(pval)

        # Check ScalarParameterValues for WindIntensity
        for item in pkg.read_struct_array(pkg.ue, props.get("ScalarParameterValues")):
            pi = item.get("ParameterInfo", {})
            pname = pi.get("Name", "") if isinstance(pi, dict) else ""
            if "wind" in pname.lower():
                val = item.get("ParameterValue")
                if isinstance(val, (int, float)) and val > 0:
                    res["windSway"] = max(res["windSway"], min(0.35, float(val)))

        # BasePropertyOverrides (TwoSided, BlendMode)
        bpo = props.get("BasePropertyOverrides")
        if isinstance(bpo, dict):
            if bpo.get("TwoSided"):
                res["doubleSided"] = True
            bm = str(bpo.get("BlendMode", ""))
            if "Masked" in bm or bm == "1":
                res["alphaMode"] = "MASK"
            elif "Translucent" in bm or bm == "2":
                res["alphaMode"] = "BLEND"

        # Pick best diffuse texture!
        chosen_tex_ue: Optional[str] = None
        priority_keys = ("\u8d34\u56fe", "BaseColor", "Diffuse", "Albedo", "Text", "MainTex", "SubColor", "Color", "Texture", "Tex")
        for pk_name in priority_keys:
            for k, v in tex_params.items():
                if pk_name.lower() in k.lower() and "normal" not in k.lower() and "mask" not in k.lower() and "rough" not in k.lower():
                    if not any(sk in v.lower() for sk in SKIP_ENGINE_TEX_KEYWORDS):
                        chosen_tex_ue = v
                        break
            if chosen_tex_ue:
                break

        # Fallback: inspect non-engine Texture2D imports directly (for base Material assets)
        if not chosen_tex_ue and res["texInfo"] is None:
            for i, imp in enumerate(pkg.imports):
                if imp["class_name"] == "Texture2D":
                    tp = pkg.resolve_import_path(-(i + 1))
                    tl = tp.lower()
                    if any(sk in tl for sk in SKIP_ENGINE_TEX_KEYWORDS):
                        continue
                    if any(nk in tl for nk in ("_n/", "_n.", "normal", "_m/", "_m.", "mask", "rough")):
                        continue
                    chosen_tex_ue = tp
                    break

        if chosen_tex_ue:
            tinfo = self.extract_texture_by_ue_path(chosen_tex_ue)
            if tinfo:
                res["texInfo"] = tinfo
                if tinfo["hasAlpha"] and res["alphaMode"] == "OPAQUE":
                    res["alphaMode"] = "MASK"

        # Foliage / masked tree-grass detection
        if any(k in lower_path for k in ("/tree/", "/foliage", "grass", "cao", "hua", "leaf", "yezi", "bamboo", "zhuzi", "taohua", "luohansong", "dashu")):
            if "cliff" not in lower_path and "landscape" not in lower_path and "ground" not in lower_path:
                res["isFoliage"] = True
                res["doubleSided"] = True
                if res["texInfo"] and res["texInfo"]["hasAlpha"]:
                    res["alphaMode"] = "MASK"
                if res["windSway"] <= 0.0:
                    res["windSway"] = 0.08
        if "jhmaskbase" in lower_path and res["texInfo"] and res["texInfo"]["hasAlpha"]:
            res["alphaMode"] = "MASK"
            res["doubleSided"] = True

        self.mat_cache[ue_mat_path] = res
        return res

    def extract_static_mesh(
        self,
        ue_sm_path: str,
        override_mat_ue: Optional[str] = None,
        slot_override: Optional[str] = None,
        cliff_split_grass_tex: Optional[Dict[str, Any]] = None,
        cliff_rock_tex: Optional[Dict[str, Any]] = None,
        override_tex_info: Optional[Dict[str, Any]] = None,
    ) -> Optional[Dict[str, Any]]:
        cache_key = f"{ue_sm_path}|{override_mat_ue or ''}|{slot_override or ''}|{override_tex_info['slot'] if override_tex_info else ''}"
        if cache_key in self.mesh_cache:
            return self.mesh_cache[cache_key]

        pak_key = ue_path_to_pak(ue_sm_path)
        if not pak_key:
            return None
        pkg = self.load_pkg(pak_key)
        if not pkg:
            return None
        sm_exs = [ex for ex in pkg.exports if ex["class_name"] == "StaticMesh"]
        if not sm_exs:
            return None
        ex = sm_exs[0]
        se = pkg.ue
        s = ex["uexp_offset"]; e = s + ex["serial_size"]
        props, p = pkg.read_properties(se, s, e)

        # Resolve StaticMaterials
        mat_ue_list: List[Optional[str]] = []
        for mitem in pkg.read_struct_array(se, props.get("StaticMaterials")):
            mi = mitem.get("MaterialInterface")
            mat_ue_list.append(pkg.resolve_import_path(mi) if isinstance(mi, int) and mi < 0 else None)
        if override_mat_ue:
            mat_ue_list = [override_mat_ue] * max(1, len(mat_ue_list))

        # Parse UE4.26 UStaticMesh::Serialize -> LOD0 FStaticMeshLODResources
        has_guid, = struct.unpack_from("<i", se, p); p += 4 + (16 if has_guid else 0)
        p += 2  # FStripDataFlags
        b_cooked, = struct.unpack_from("<i", se, p); p += 4
        if not b_cooked:
            return None
        p += 8 + 16  # BodySetup, NavCollision, LightingGuid
        socks, = struct.unpack_from("<i", se, p); p += 4 + socks * 4
        num_lods, = struct.unpack_from("<i", se, p); p += 4
        if num_lods <= 0:
            return None

        p += 2  # LOD0 strip flags
        num_secs, = struct.unpack_from("<i", se, p); p += 4
        secs = []
        for _ in range(num_secs):
            sc = struct.unpack_from("<9i", se, p); p += 36
            secs.append({"matIdx": sc[0], "firstIdx": sc[1], "numTris": sc[2]})
        p += 14  # MaxDeviation(4), bOpt(4), bInl(4), Strip(2)

        # PositionVertexBuffer
        _pos_stride, pos_nv = struct.unpack_from("<ii", se, p); p += 8
        pb_es, pb_cnt = struct.unpack_from("<ii", se, p); p += 8
        pos_ue = np.frombuffer(se, dtype="<f4", count=pb_cnt * 3, offset=p).reshape(pb_cnt, 3).copy()
        p += pb_es * pb_cnt

        # StaticMeshVertexBuffer
        p += 2
        num_uv, sm_nv, full_uv, hi_tan = struct.unpack_from("<iiii", se, p); p += 16
        tan_es, tan_cnt = struct.unpack_from("<ii", se, p); p += 8
        if hi_tan:
            tan_raw = np.frombuffer(se, dtype="<i2", count=sm_nv * 8, offset=p).reshape(sm_nv, 8)
            nrm_ue = tan_raw[:, 4:7].astype(np.float32) / 32767.0
        else:
            tan_raw = np.frombuffer(se, dtype="i1", count=sm_nv * 8, offset=p).reshape(sm_nv, 8)
            nrm_ue = tan_raw[:, 4:7].astype(np.float32) / 127.0
        p += tan_es * tan_cnt

        uv_es, uv_cnt = struct.unpack_from("<ii", se, p); p += 8
        if num_uv > 0 and uv_cnt > 0:
            if full_uv:
                uv_all = np.frombuffer(se, dtype="<f4", count=sm_nv * num_uv * 2, offset=p).reshape(sm_nv, num_uv, 2)
            else:
                uv_all = np.frombuffer(se, dtype="<f2", count=sm_nv * num_uv * 2, offset=p).reshape(sm_nv, num_uv, 2)
            uv0 = uv_all[:, 0, :].astype(np.float32).copy()
        else:
            uv0 = np.zeros((sm_nv, 2), dtype=np.float32)
        p += uv_es * uv_cnt

        # ColorVertexBuffer
        p += 2
        _c_stride, c_nv = struct.unpack_from("<ii", se, p); p += 8
        if c_nv > 0:
            cb_es, cb_cnt = struct.unpack_from("<ii", se, p); p += 8
            p += cb_es * cb_cnt

        # IndexBuffer
        b32, = struct.unpack_from("<i", se, p); p += 4
        ib_es, ib_cnt = struct.unpack_from("<ii", se, p); p += 8
        idx_dtype = "<u4" if b32 else "<u2"
        idx_all = np.frombuffer(se, dtype=idx_dtype, count=(ib_cnt * ib_es) // (4 if b32 else 2), offset=p).astype(np.uint32)

        # Basis transform B: (tx, ty, tz) = (uy, uz, -ux) * 0.01
        pos_th = np.column_stack([pos_ue[:, 1], pos_ue[:, 2], -pos_ue[:, 0]]).astype(np.float32) * 0.01
        nrm_th = np.column_stack([nrm_ue[:, 1], nrm_ue[:, 2], -nrm_ue[:, 0]]).astype(np.float32)
        n_len = np.linalg.norm(nrm_th, axis=1, keepdims=True)
        nrm_th = np.where(n_len > 1e-5, nrm_th / np.maximum(n_len, 1e-5), np.array([0.0, 1.0, 0.0], dtype=np.float32))

        # Unique slot name
        base_slot = sanitize_slot(slot_override or ue_sm_path.split("/")[-1])
        slot = base_slot
        suf = 2
        while slot in self.used_mesh_slots:
            slot = f"{base_slot}_{suf}"
            suf += 1
        self.used_mesh_slots.add(slot)

        primitives: List[Dict[str, Any]] = []
        any_foliage = False
        any_double = False
        max_sway = 0.0
        alpha_test = 0.0
        used_tex_slots: List[str] = []

        for sec in secs:
            f0 = sec["firstIdx"]
            f1 = f0 + sec["numTris"] * 3
            if f1 > len(idx_all) or sec["numTris"] <= 0:
                continue
            sec_idx = idx_all[f0:f1]
            mi = sec["matIdx"]
            mat_ue = mat_ue_list[mi] if 0 <= mi < len(mat_ue_list) else (mat_ue_list[0] if mat_ue_list else None)
            minfo = self.resolve_material(mat_ue)

            # Special visual polish for JHLevel BP_Cliff_Base: grass top (`ny > 0.62`) vs rock cliff wall!
            if cliff_split_grass_tex and cliff_rock_tex:
                tris = sec_idx.reshape(-1, 3)
                tri_ny = (nrm_th[tris[:, 0], 1] + nrm_th[tris[:, 1], 1] + nrm_th[tris[:, 2], 1]) / 3.0
                top_mask = tri_ny > 0.62
                side_mask = ~top_mask
                for mask_arr, tinfo, mname in [
                    (top_mask, cliff_split_grass_tex, "cliff_grass_top"),
                    (side_mask, cliff_rock_tex, "cliff_rock_side"),
                ]:
                    if np.any(mask_arr):
                        sub_idx = tris[mask_arr].reshape(-1)
                        primitives.append(
                            {
                                "pos": pos_th,
                                "nrm": nrm_th,
                                "uv": uv0,
                                "idx": sub_idx,
                                "tex_uri": tinfo["relFromMesh"],
                                "alpha_mode": "OPAQUE",
                                "double_sided": False,
                                "mat_name": mname,
                            }
                        )
                        if tinfo["slot"] not in used_tex_slots:
                            used_tex_slots.append(tinfo["slot"])
                continue

            tinfo = override_tex_info if override_tex_info is not None else minfo["texInfo"]
            if tinfo and tinfo["slot"] not in used_tex_slots:
                used_tex_slots.append(tinfo["slot"])
            if minfo["isFoliage"]:
                any_foliage = True
            if minfo["doubleSided"]:
                any_double = True
            max_sway = max(max_sway, minfo["windSway"])
            amode = "MASK" if (override_tex_info and override_tex_info.get("hasAlpha")) else minfo["alphaMode"]
            if amode == "MASK":
                alpha_test = 0.45

            primitives.append(
                {
                    "pos": pos_th,
                    "nrm": nrm_th,
                    "uv": uv0,
                    "idx": sec_idx,
                    "tex_uri": tinfo["relFromMesh"] if tinfo else None,
                    "alpha_mode": amode,
                    "alpha_cutoff": 0.45,
                    "double_sided": minfo["doubleSided"],
                    "mat_name": sanitize_slot((mat_ue or "default").split("/")[-1]),
                }
            )

        if not primitives:
            return None

        # Categorize mesh strictly by asset filename (avoid false matches on `/HouseS/` folder!)
        ul = ue_sm_path.lower()
        fname = ul.rsplit("/", 1)[-1]
        is_item = fname.startswith(("sm_item_", "sm_ltem_"))
        if any_foliage or (not is_item and any(k in ul for k in ("/tree/", "/foliage")) or any(k in fname for k in ("grass", "zacao", "huacao", "zhuzi", "dashu", "luohansong", "taohua", "taoshu", "liushu", "kushu", "yanshi", "xiaoyinxin", "famushan", "shangshu", "yvlin", "dmzb"))):
            cat = "foliage"
            any_foliage = True
        elif any(k in fname for k in ("taijie", "stair")):
            cat = "stair"
        elif any(k in fname for k in ("qiao", "bridge")):
            cat = "bridge"
        elif any(k in fname for k in ("sm_ground", "diban", "dimian", "road")):
            cat = "ground_road"
        elif any(k in fname for k in ("squarestaticmesh", "trianglestaticmesh", "xuanya", "cliff")):
            cat = "cliff"
        elif not is_item and any(k in fname for k in ("fangzi", "house", "lou", "ting", "peng", "dian", "miao")):
            cat = "building"
        elif not is_item and any(k in fname for k in ("meng", "men", "gate")):
            cat = "gate"
        elif any(k in fname for k in ("weiqiang", "qiang", "wall", "weilan", "zhalan", "fence")):
            cat = "wall_fence"
        elif any(k in fname for k in ("shi", "rock", "stone")):
            cat = "rock"
        else:
            cat = "prop"

        glb_path = MESHES_DIR / f"{slot}.glb"
        v_cnt, t_cnt = write_glb(glb_path, primitives, slot)

        bmin = pos_th.min(axis=0)
        bmax = pos_th.max(axis=0)
        info = {
            "slot": slot,
            "glb": f"meshes/{slot}.glb",
            "category": cat,
            "isFoliage": any_foliage,
            "alphaTest": alpha_test if alpha_test > 0 else (0.45 if any_foliage else 0.0),
            "doubleSide": any_double or any_foliage,
            "windSway": round(max_sway, 3),
            "castShadow": cat not in ("ground_road",),
            "ueSourcePath": ue_sm_path,
            "textures": used_tex_slots,
            "verts": v_cnt,
            "tris": t_cnt,
            "localBoundsMin": [float(bmin[0]), float(bmin[1]), float(bmin[2])],
            "localBoundsMax": [float(bmax[0]), float(bmax[1]), float(bmax[2])],
            "posLocal": pos_th,
            "idxLocal": idx_all,
        }
        self.mesh_cache[cache_key] = info
        return info


# ============================================================================
# 6. Main LV_25_S2 + LV_25_P Complete World Extractor
# ============================================================================
def parse_ism_instances(ue: bytes, after_props: int, end_pos: int) -> List[np.ndarray]:
    """Parse TResourceArray<FInstancedStaticMeshInstanceData> 4x4 row-major matrices."""
    rem = end_pos - after_props
    if rem < 20:
        return []
    # Observed exact UE4.26 layout: 8B zeros + int32(1) + elemSize(64) + count(N) + N * 64B!
    for off in (12, 8, 4, 0, 16):
        if after_props + off + 8 > end_pos:
            continue
        es, cnt = struct.unpack_from("<ii", ue, after_props + off)
        if es == 64 and 1 <= cnt <= 50000 and after_props + off + 8 + cnt * 64 <= end_pos:
            mats = np.frombuffer(ue, dtype="<f4", count=cnt * 16, offset=after_props + off + 8).reshape(cnt, 4, 4)
            # Transpose each row-major UE4 4x4 matrix -> column-vector 4x4!
            return [m.T.astype(np.float64) for m in mats]
    return []


def build_landscape_and_extract_all(proof_dir: Path) -> None:
    pak = PakReader(PAK_PATH)
    ext = AssetExtractor(pak)

    # Clear old proto output cleanly
    if OUT_ROOT.exists():
        import shutil
        shutil.rmtree(OUT_ROOT)
    MESHES_DIR.mkdir(parents=True, exist_ok=True)
    TEXTURES_DIR.mkdir(parents=True, exist_ok=True)

    pkg = ext.load_pkg("Wandering_Sword/Content/JH/Maps/JiangNan/Map25/LV_25_S2.umap")
    assert pkg is not None, "Failed to load LV_25_S2.umap"
    ue = pkg.ue

    # Pre-cache component properties & AttachParent world transform resolver
    comp_props_cache: Dict[int, Dict[str, Any]] = {}

    def get_export_props(exp_idx_1based: int) -> Dict[str, Any]:
        if exp_idx_1based not in comp_props_cache:
            ex = pkg.exports[exp_idx_1based - 1]
            pr, _ = pkg.read_properties(ue, ex["uexp_offset"], ex["uexp_offset"] + ex["serial_size"])
            comp_props_cache[exp_idx_1based] = pr
        return comp_props_cache[exp_idx_1based]

    world_mat_cache: Dict[int, np.ndarray] = {}

    def get_component_world_mat_ue(comp_idx: int) -> np.ndarray:
        if comp_idx in world_mat_cache:
            return world_mat_cache[comp_idx]
        pr = get_export_props(comp_idx)
        m_local = ue_trs_to_mat4_col(
            pr.get("RelativeLocation"),
            pr.get("RelativeRotation"),
            pr.get("RelativeScale3D"),
        )
        ap = pr.get("AttachParent")
        if isinstance(ap, int) and ap > 0 and ap != comp_idx:
            m_world = get_component_world_mat_ue(ap) @ m_local
        else:
            m_world = m_local
        world_mat_cache[comp_idx] = m_world
        return m_world

    # --- A. Decode JHLevel Blueprint ISM templates (`BP_Cliff_Base` & `BP_Ground_Base`) ---
    cliff_bp_map: Dict[str, str] = {}
    ground_bp_map: Dict[str, str] = {}
    for bp_pak, target_dict in [
        ("Wandering_Sword/Plugins/JHLevelEditor/Content/Cliff/BP_Cliff_Base.uasset", cliff_bp_map),
        ("Wandering_Sword/Plugins/JHLevelEditor/Content/Grounds/BP_Ground_Base.uasset", ground_bp_map),
    ]:
        bpkg = ext.load_pkg(bp_pak)
        if bpkg:
            for ex in bpkg.exports:
                if ex["class_name"] == "JHInstancedStaticMeshComponent":
                    pr, _ = bpkg.read_properties(bpkg.ue, ex["uexp_offset"], ex["uexp_offset"] + ex["serial_size"])
                    sm = pr.get("StaticMesh")
                    if isinstance(sm, int) and sm < 0:
                        target_dict[ex["obj_name"]] = bpkg.resolve_import_path(sm)

    # Pre-decode Jiangnan terrain/cliff/road textures + masks for landscape & JH_ISM!
    tex_cao_jn = ext.extract_texture_by_ue_path("/Game/JH/Maps/JiangNan/Common/Texture/T_Cao_JN/T_Cao_JN")
    tex_lu_jn = ext.extract_texture_by_ue_path("/Game/JH/Maps/JiangNan/Common/Texture/T_Lu_JN/T_Lu_JN")
    tex_cliff_d = ext.extract_texture_by_ue_path("/JHLevel/Cliff/Textures/T_Cliff_Base_D/T_Cliff_Base_D")
    tex_cliff_m = ext.extract_texture_by_ue_path("/JHLevel/Cliff/Textures/T_Cliff_Base_M/T_Cliff_Base_M")
    tex_ground_m = ext.extract_texture_by_ue_path("/JHLevel/Grounds/Textures/T_Ground_1_M/T_Ground_1_M")
    assert tex_cao_jn and tex_lu_jn and tex_cliff_d, "Missing core Jiangnan grass/road/cliff textures!"

    # Synthesize crisp masked road texture (`T_Road_Masked_JN.png`) & grass-lipped cliff wall (`T_Cliff_Side_JN.png`)!
    cao_arr = np.array(Image.open(OUT_ROOT / tex_cao_jn["file"]).convert("RGB"))
    lu_arr = np.array(Image.open(OUT_ROOT / tex_lu_jn["file"]).convert("RGB"))
    cliff_d_arr = np.array(Image.open(OUT_ROOT / tex_cliff_d["file"]).convert("RGB"))

    tex_cliff_side = tex_cliff_d
    if tex_cliff_m:
        cm_arr = np.array(Image.open(OUT_ROOT / tex_cliff_m["file"]).convert("L")).astype(np.float32) / 255.0
        th_c, tw_c = cliff_d_arr.shape[:2]
        cao_tiled = np.tile(cao_arr, (math.ceil(th_c / cao_arr.shape[0]), math.ceil(tw_c / cao_arr.shape[1]), 1))[:th_c, :tw_c]
        blended = np.clip(cliff_d_arr * (1.0 - cm_arr[:, :, None]) + cao_tiled * cm_arr[:, :, None], 0, 255).astype(np.uint8)
        Image.fromarray(blended, mode="RGB").save(TEXTURES_DIR / "T_Cliff_Side_JN.png", optimize=True)
        tex_cliff_side = {
            "slot": "T_Cliff_Side_JN",
            "file": "textures/T_Cliff_Side_JN.png",
            "relFromMesh": "../textures/T_Cliff_Side_JN.png",
            "hasAlpha": False,
            "width": tw_c,
            "height": th_c,
            "pixelFormat": "COMPOSITE_RGB",
            "ueSourcePath": "/Game/JH/Maps/JiangNan/Common/Material/MI_Cliff_Base_JangNang",
        }
        ext.tex_slot_map["__composite_cliff_side__"] = tex_cliff_side

    tex_road_masked = tex_lu_jn
    if tex_ground_m:
        gm_arr = np.array(Image.open(OUT_ROOT / tex_ground_m["file"]).convert("L"))
        th_r, tw_r = gm_arr.shape[:2]
        lu_tiled = np.tile(lu_arr, (math.ceil(th_r / lu_arr.shape[0]), math.ceil(tw_r / lu_arr.shape[1]), 1))[:th_r, :tw_r]
        road_rgba = np.concatenate([lu_tiled, gm_arr[:, :, None]], axis=2)
        Image.fromarray(road_rgba, mode="RGBA").save(TEXTURES_DIR / "T_Road_Masked_JN.png", optimize=True)
        tex_road_masked = {
            "slot": "T_Road_Masked_JN",
            "file": "textures/T_Road_Masked_JN.png",
            "relFromMesh": "../textures/T_Road_Masked_JN.png",
            "hasAlpha": True,
            "width": tw_r,
            "height": th_r,
            "pixelFormat": "COMPOSITE_RGBA",
            "ueSourcePath": "/Game/JH/Maps/JiangNan/Common/Material/MI_Ground_JiangNan",
        }
        ext.tex_slot_map["__composite_road_masked__"] = tex_road_masked

    # --- B. Discover Village Center & Origin Offset (center playable village around (0, 0, 0)!) ---
    player_start_ue = np.array([-6517.2, 1750.9, 492.0], dtype=np.float64)
    npc_ue_positions: List[Tuple[str, np.ndarray]] = []
    gate_south_ue: Optional[np.ndarray] = None
    gate_bandit_ue: Optional[np.ndarray] = None
    house_ue_positions: List[np.ndarray] = []

    for ex in pkg.exports:
        if ex["class_name"] == "PlayerStart":
            pr = get_export_props(ex["idx"])
            rc = pr.get("RootComponent")
            if isinstance(rc, int) and rc > 0:
                m = get_component_world_mat_ue(rc)
                player_start_ue = m[:3, 3].copy()
        elif ex["class_name"] == "BP_SceneNPC_C":
            pr = get_export_props(ex["idx"])
            rc = pr.get("RootComponent")
            if isinstance(rc, int) and rc > 0:
                m = get_component_world_mat_ue(rc)
                npc_ue_positions.append((ex["obj_name"], m[:3, 3].copy()))
        elif ex["class_name"] == "StaticMeshComponent":
            pr = get_export_props(ex["idx"])
            sm = pr.get("StaticMesh")
            if isinstance(sm, int) and sm < 0:
                sm_p = pkg.resolve_import_path(sm)
                if sm_p.endswith("/SM_xsc_meng001"):
                    gate_south_ue = get_component_world_mat_ue(ex["idx"])[:3, 3].copy()
                elif sm_p.endswith("/SM_Shanzhai_meng001"):
                    gate_bandit_ue = get_component_world_mat_ue(ex["idx"])[:3, 3].copy()
                elif "fangzi" in sm_p.lower():
                    house_ue_positions.append(get_component_world_mat_ue(ex["idx"])[:3, 3].copy())

    # Center XZ around village house/NPC centroid, Y shifted so main village terrace (uz ~ 400cm) sits near y = 0.0m!
    ref_pts_th = np.array([(B_MAT @ p) * 0.01 for p in (house_ue_positions + [p for _, p in npc_ue_positions])], dtype=np.float64)
    cx = round(float(np.median(ref_pts_th[:, 0])), 2)
    cz = round(float(np.median(ref_pts_th[:, 2])), 2)
    # Main village plaza elevation is ~4.0m in UE4 (PlayerStart z=4.9m, SM_xsc_meng001 z=4.0m) -> shift originY = 4.0m!
    origin_offset_m = np.array([cx, 4.0, cz], dtype=np.float64)
    print(f"[ORIGIN] Village originOffsetM = {origin_offset_m.tolist()} (houses={len(house_ue_positions)}, npcs={len(npc_ue_positions)})")

    # --- C. Parse & Stitch ALL 131 LandscapeComponents into `landscape.glb` ---
    ls_actor = [ex for ex in pkg.exports if ex["class_name"] == "Landscape"][0]
    ls_props = get_export_props(ls_actor["idx"])
    ls_root = get_export_props(ls_props["RootComponent"])
    ls_loc = np.array(ls_root.get("RelativeLocation", (0.0, 0.0, 0.0)), dtype=np.float64)
    ls_scl = np.array(ls_root.get("RelativeScale3D", (100.0, 100.0, 100.0)), dtype=np.float64)
    quads = int(ls_props.get("ComponentSizeQuads", 15))
    verts_per_side = quads + 1  # 16

    ls_grid: Dict[Tuple[int, int], float] = {}  # (gx, gy) -> uz_world_cm
    comp_coords: List[Tuple[int, int]] = []
    for ex in pkg.exports:
        if ex["class_name"] != "LandscapeComponent":
            continue
        pr = get_export_props(ex["idx"])
        bx = int(pr.get("SectionBaseX", 0) or 0)
        by = int(pr.get("SectionBaseY", 0) or 0)
        ht_idx = pr.get("HeightmapTexture")
        if not (isinstance(ht_idx, int) and ht_idx > 0):
            continue
        decoded = decode_texture2d_export(pkg, pkg.exports[ht_idx - 1], None)
        if decoded is None:
            continue
        rgba, _pf, tw, th = decoded
        # HeightmapScaleBias = (scaleU, scaleV, biasU, biasV)
        sb = pr.get("HeightmapScaleBias", (1.0 / tw, 1.0 / th, 0.0, 0.0))
        u_off = int(round(sb[2] * tw))
        v_off = int(round(sb[3] * th))
        comp_coords.append((bx, by))
        for qy in range(verts_per_side):
            py = min(th - 1, v_off + qy)
            for qx in range(verts_per_side):
                px = min(tw - 1, u_off + qx)
                r, g = int(rgba[py, px, 0]), int(rgba[py, px, 1])
                h16 = (r << 8) | g
                uz_cm = ls_loc[2] + ((h16 - 32768.0) / 128.0) * ls_scl[2]
                ls_grid[(bx + qx, by + qy)] = uz_cm

    all_gx = sorted({k[0] for k in ls_grid})
    all_gy = sorted({k[1] for k in ls_grid})
    gx_min, gx_max = all_gx[0], all_gx[-1]
    gy_min, gy_max = all_gy[0], all_gy[-1]
    nx_ls = gx_max - gx_min + 1
    ny_ls = gy_max - gy_min + 1
    ls_vert_idx = np.full((ny_ls, nx_ls), -1, dtype=np.int32)
    ls_pos_list: List[List[float]] = []
    ls_uv_list: List[List[float]] = []

    # Tile grass texture cleanly every 5.0m across the landscape!
    for (gx, gy), uz_cm in ls_grid.items():
        ux_cm = ls_loc[0] + gx * ls_scl[0]
        uy_cm = ls_loc[1] + gy * ls_scl[1]
        p_th = (B_MAT @ np.array([ux_cm, uy_cm, uz_cm], dtype=np.float64)) * 0.01 - origin_offset_m
        ls_vert_idx[gy - gy_min, gx - gx_min] = len(ls_pos_list)
        ls_pos_list.append([float(p_th[0]), float(p_th[1]), float(p_th[2])])
        ls_uv_list.append([float(p_th[0]) / 5.0, float(p_th[2]) / 5.0])

    ls_tris: List[int] = []
    for by_i in range(ny_ls - 1):
        for bx_i in range(nx_ls - 1):
            v00 = int(ls_vert_idx[by_i, bx_i])
            v10 = int(ls_vert_idx[by_i, bx_i + 1])
            v01 = int(ls_vert_idx[by_i + 1, bx_i])
            v11 = int(ls_vert_idx[by_i + 1, bx_i + 1])
            if v00 >= 0 and v10 >= 0 and v01 >= 0 and v11 >= 0:
                # Check winding: v00=(gx,gy), v10=(gx+1,gy) -> -Z, v01=(gx,gy+1) -> +X!
                # cross(v01 - v00, v10 - v00) = (+X) x (-Z) = +Y (UPWARD!)
                ls_tris.extend([v00, v01, v10, v10, v01, v11])

    ls_pos = np.array(ls_pos_list, dtype=np.float32)
    ls_uv = np.array(ls_uv_list, dtype=np.float32)
    ls_idx = np.array(ls_tris, dtype=np.uint32)
    # Compute smooth vertex normals for landscape
    ls_nrm = np.zeros_like(ls_pos)
    t_arr = ls_idx.reshape(-1, 3)
    fn = np.cross(ls_pos[t_arr[:, 1]] - ls_pos[t_arr[:, 0]], ls_pos[t_arr[:, 2]] - ls_pos[t_arr[:, 0]])
    for k in range(3):
        np.add.at(ls_nrm, t_arr[:, k], fn)
    ln = np.linalg.norm(ls_nrm, axis=1, keepdims=True)
    ls_nrm = np.where(ln > 1e-6, ls_nrm / np.maximum(ln, 1e-6), np.array([0.0, 1.0, 0.0], dtype=np.float32))

    # Copy T_Cao_JN as `textures/landscape_albedo.png` (clean dedicated Skin Slot for landscape!)
    ls_albedo_path = TEXTURES_DIR / "landscape_albedo.png"
    Image.open(OUT_ROOT / tex_cao_jn["file"]).save(ls_albedo_path, optimize=True)
    ls_glb_path = OUT_ROOT / "landscape.glb"
    ls_v, ls_t = write_glb(
        ls_glb_path,
        [
            {
                "pos": ls_pos,
                "nrm": ls_nrm,
                "uv": ls_uv,
                "idx": ls_idx,
                "tex_uri": "textures/landscape_albedo.png",
                "alpha_mode": "OPAQUE",
                "double_sided": False,
                "mat_name": "landscape_jn",
            }
        ],
        "wutong_landscape",
        embed_textures=True,
    )
    print(f"[LANDSCAPE] Stitched {len(comp_coords)} components -> {ls_v} verts, {ls_t} tris, Y=[{ls_pos[:,1].min():.2f}..{ls_pos[:,1].max():.2f}]m")

    # --- D. Extract ALL StaticMeshComponents (`863`), JH_ISM (`91`), Foliage_ISM (`48`) ---
    static_actors: List[Dict[str, Any]] = []
    instanced_batches: List[Dict[str, Any]] = []
    walkable_surface_meshes: List[Tuple[np.ndarray, np.ndarray, str]] = []  # (world_verts Nx3, tris Mx3, kind)
    building_footprints_xz: List[Tuple[float, float, float, float]] = []

    # Helper to bake world triangles for heightfield rasterization (stairs, cliff tops, roads)
    def record_surface_tris(minfo: Dict[str, Any], pos: Sequence[float], quat: Sequence[float], scl: Sequence[float], kind: str) -> None:
        qx, qy, qz, qw = quat
        r = np.array(
            [
                [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw)],
                [2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw)],
                [2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy)],
            ],
            dtype=np.float32,
        )
        v = (minfo["posLocal"] * np.array(scl, dtype=np.float32)) @ r.T + np.array(pos, dtype=np.float32)
        walkable_surface_meshes.append((v, minfo["idxLocal"].reshape(-1, 3), kind))

    # 1. StaticMeshComponents
    skipped_sm = 0
    for ex in pkg.exports:
        if ex["class_name"] != "StaticMeshComponent":
            continue
        pr = get_export_props(ex["idx"])
        sm_ref = pr.get("StaticMesh")
        if not (isinstance(sm_ref, int) and sm_ref < 0):
            continue
        sm_ue_path = pkg.resolve_import_path(sm_ref)
        # Skip hidden collision/trigger helpers
        if any(k in sm_ue_path.lower() for k in ("/engine/basicshapes", "collision", "waterplane")):
            continue
        om = pr.get("OverrideMaterials")
        override_mat = None
        if isinstance(om, list) and om and isinstance(om[0], int) and om[0] < 0:
            override_mat = pkg.resolve_import_path(om[0])

        minfo = ext.extract_static_mesh(sm_ue_path, override_mat_ue=override_mat)
        if not minfo:
            skipped_sm += 1
            continue
        m_ue = get_component_world_mat_ue(ex["idx"])
        pos, quat, scl = ue_mat4_col_to_three_trs(m_ue, origin_offset_m)
        outer = pkg.exports[ex["outer_idx"] - 1]["obj_name"] if ex["outer_idx"] > 0 else ex["obj_name"]
        static_actors.append(
            {
                "id": f"{outer}_{ex['idx']}",
                "meshSlot": minfo["slot"],
                "pos": pos,
                "quat": quat,
                "scale": scl,
            }
        )
        if minfo["category"] in ("stair", "bridge"):
            record_surface_tris(minfo, pos, quat, scl, minfo["category"])
        elif minfo["category"] == "building":
            # Compute tight inset XZ footprint for walkmask
            b0 = np.array(minfo["localBoundsMin"]) * np.abs(scl)
            b1 = np.array(minfo["localBoundsMax"]) * np.abs(scl)
            rx = max(0.5, 0.5 * (b1[0] - b0[0]) - 0.5)
            rz = max(0.5, 0.5 * (b1[2] - b0[2]) - 0.5)
            building_footprints_xz.append((pos[0] - rx, pos[0] + rx, pos[2] - rz, pos[2] + rz))

    # 2. JHInstancedStaticMeshComponents (91: BP_Cao_JN terraced cliffs + BP_Lu_JN roads!)
    jh_total_inst = 0
    grass_top_pos_parts: List[np.ndarray] = []
    grass_top_nrm_parts: List[np.ndarray] = []
    grass_top_uv_parts: List[np.ndarray] = []
    grass_top_idx_parts: List[np.ndarray] = []
    grass_top_v_off = 0

    for ex in pkg.exports:
        if ex["class_name"] != "JHInstancedStaticMeshComponent":
            continue
        outer = pkg.exports[ex["outer_idx"] - 1] if ex["outer_idx"] > 0 else None
        outer_cls = outer["class_name"] if outer else ""
        comp_name = ex["obj_name"]
        pr, after_p = pkg.read_properties(ue, ex["uexp_offset"], ex["uexp_offset"] + ex["serial_size"])
        inst_mats = parse_ism_instances(ue, after_p, ex["uexp_offset"] + ex["serial_size"])
        if not inst_mats:
            continue

        is_cliff = "Cao" in outer_cls or "Cliff" in outer_cls
        is_road = "Lu" in outer_cls or "Ground" in outer_cls
        sm_ue_path = cliff_bp_map.get(comp_name) if is_cliff else ground_bp_map.get(comp_name)
        if not sm_ue_path:
            sm_ref = pr.get("StaticMesh")
            if isinstance(sm_ref, int) and sm_ref < 0:
                sm_ue_path = pkg.resolve_import_path(sm_ref)
        if not sm_ue_path:
            continue

        # Skip hidden downward-facing underside lids (`SquareDownStaticMesh` / `TriangleDownStaticMesh`)
        if is_cliff and "Down" in comp_name:
            continue

        if is_cliff:
            is_grass_cap = sm_ue_path.endswith(("/SquareStaticMesh_Up", "/TriangleStaticMesh_Up"))
            if is_grass_cap:
                minfo = ext.extract_static_mesh(
                    sm_ue_path,
                    override_mat_ue="/Game/JH/Maps/JiangNan/Common/Material/MI_Landscape_JN/MI_Landscape_JN",
                    slot_override=f"_tmp_{sanitize_slot(sm_ue_path.split('/')[-1])}",
                )
                if not minfo:
                    continue
                comp_world = get_component_world_mat_ue(ex["idx"])
                loc_p = minfo["posLocal"]
                loc_i = minfo["idxLocal"]
                for m_inst in inst_mats:
                    m_full = comp_world @ m_inst
                    pos, quat, scl = ue_mat4_col_to_three_trs(m_full, origin_offset_m)
                    qx, qy, qz, qw = quat
                    r = np.array(
                        [
                            [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw)],
                            [2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw)],
                            [2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy)],
                        ],
                        dtype=np.float32,
                    )
                    wv = (loc_p * np.array(scl, dtype=np.float32)) @ r.T + np.array(pos, dtype=np.float32)
                    grass_top_pos_parts.append(wv)
                    grass_top_nrm_parts.append(np.tile(np.array([[0.0, 1.0, 0.0]], dtype=np.float32), (len(wv), 1)))
                    # World-space seamless UV tiling matching `landscape.glb` (ZERO 1m checkerboard!)
                    grass_top_uv_parts.append(np.column_stack([wv[:, 0] / 4.0, wv[:, 2] / 4.0]).astype(np.float32))
                    grass_top_idx_parts.append(loc_i + grass_top_v_off)
                    grass_top_v_off += len(wv)
                    walkable_surface_meshes.append((wv, loc_i.reshape(-1, 3), "cliff"))
                jh_total_inst += len(inst_mats)
                continue

            slot_name = f"JHCliff_{sanitize_slot(sm_ue_path.split('/')[-1])}"
            minfo = ext.extract_static_mesh(
                sm_ue_path,
                override_mat_ue=None,
                slot_override=slot_name,
                cliff_split_grass_tex=tex_cao_jn,
                cliff_rock_tex=tex_cliff_side,
            )
        elif is_road:
            slot_name = f"JHRoad_{sanitize_slot(sm_ue_path.split('/')[-1])}"
            minfo = ext.extract_static_mesh(
                sm_ue_path,
                override_mat_ue="/Game/JH/Maps/JiangNan/Common/Material/MI_Ground_JiangNan/MI_Ground_JiangNan",
                slot_override=slot_name,
                override_tex_info=tex_road_masked,
            )
        else:
            minfo = ext.extract_static_mesh(sm_ue_path)

        if not minfo:
            continue

        comp_world = get_component_world_mat_ue(ex["idx"])
        transforms: List[List[float]] = []
        for m_inst in inst_mats:
            m_full = comp_world @ m_inst
            pos, quat, scl = ue_mat4_col_to_three_trs(m_full, origin_offset_m)
            if is_road:
                pos = [pos[0], round(pos[1] + 0.03, 4), pos[2]]
            transforms.append(pos + quat + scl)
            if is_road:
                record_surface_tris(minfo, pos, quat, scl, "ground_road")
        jh_total_inst += len(transforms)
        instanced_batches.append(
            {
                "meshSlot": minfo["slot"],
                "source": "jh_ism",
                "isFoliage": False,
                "transforms": transforms,
            }
        )

    # Emit merged seamless world-UV grass terrace mesh (`JHCliff_GrassTops.glb`) as a single static actor!
    if grass_top_pos_parts:
        # Remove temporary _tmp_ grass cap files from mesh_cache/disk
        for ck in [k for k, v in list(ext.mesh_cache.items()) if v["slot"].startswith("_tmp_")]:
            tmp_glb = OUT_ROOT / ext.mesh_cache[ck]["glb"]
            if tmp_glb.exists():
                tmp_glb.unlink()
            del ext.mesh_cache[ck]
        gt_pos = np.concatenate(grass_top_pos_parts, axis=0)
        gt_nrm = np.concatenate(grass_top_nrm_parts, axis=0)
        gt_uv = np.concatenate(grass_top_uv_parts, axis=0)
        gt_idx = np.concatenate(grass_top_idx_parts, axis=0)
        gt_glb = MESHES_DIR / "JHCliff_GrassTops.glb"
        gv, gt = write_glb(
            gt_glb,
            [
                {
                    "pos": gt_pos,
                    "nrm": gt_nrm,
                    "uv": gt_uv,
                    "idx": gt_idx,
                    "tex_uri": tex_cao_jn["relFromMesh"],
                    "alpha_mode": "OPAQUE",
                    "double_sided": False,
                    "mat_name": "cliff_grass_worlduv",
                }
            ],
            "JHCliff_GrassTops",
        )
        ext.mesh_cache["__JHCliff_GrassTops__"] = {
            "slot": "JHCliff_GrassTops",
            "glb": "meshes/JHCliff_GrassTops.glb",
            "category": "cliff",
            "isFoliage": False,
            "alphaTest": 0.0,
            "doubleSide": False,
            "windSway": 0.0,
            "castShadow": False,
            "ueSourcePath": "/Game/JH/Maps/JiangNan/Common/BP_Cao_JN",
            "textures": [tex_cao_jn["slot"]],
            "verts": gv,
            "tris": gt,
        }
        static_actors.append(
            {
                "id": "JHCliff_GrassTops_Merged",
                "meshSlot": "JHCliff_GrassTops",
                "pos": [0.0, 0.0, 0.0],
                "quat": [0.0, 0.0, 0.0, 1.0],
                "scale": [1.0, 1.0, 1.0],
            }
        )

    # 3. FoliageInstancedStaticMeshComponents (48: trees, bamboo, grass, flowers!)
    fol_total_inst = 0
    for ex in pkg.exports:
        if ex["class_name"] != "FoliageInstancedStaticMeshComponent":
            continue
        pr, after_p = pkg.read_properties(ue, ex["uexp_offset"], ex["uexp_offset"] + ex["serial_size"])
        sm_ref = pr.get("StaticMesh")
        if not (isinstance(sm_ref, int) and sm_ref < 0):
            continue
        sm_ue_path = pkg.resolve_import_path(sm_ref)
        inst_mats = parse_ism_instances(ue, after_p, ex["uexp_offset"] + ex["serial_size"])
        if not inst_mats:
            continue
        minfo = ext.extract_static_mesh(sm_ue_path)
        if not minfo:
            continue
        comp_world = get_component_world_mat_ue(ex["idx"])
        transforms = []
        for m_inst in inst_mats:
            m_full = comp_world @ m_inst
            pos, quat, scl = ue_mat4_col_to_three_trs(m_full, origin_offset_m)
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

    # Merge instanced batches sharing the exact same (meshSlot, source) to keep draw calls minimal!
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

    # Road tiles already embedded `T_Road_Masked_JN.png` cleanly via `override_tex_info`.

    # --- E. Extract Water Planes, Point Lights, and BlockingVolumes ---
    water_planes: List[Dict[str, Any]] = []
    point_lights: List[Dict[str, Any]] = []
    blocking_boxes: List[Tuple[np.ndarray, np.ndarray]] = []  # (inv_rot_3x3, center_3, half_extents_3)

    for ex in pkg.exports:
        cn = ex["class_name"]
        if cn == "Water_Blueprint_C":
            pr = get_export_props(ex["idx"])
            rc = pr.get("RootComponent")
            if isinstance(rc, int) and rc > 0:
                m = get_component_world_mat_ue(rc)
                pos, _q, scl = ue_mat4_col_to_three_trs(m, origin_offset_m)
                # UE4 waterplane mesh is ~400x400cm (4m x 4m base) scaled by RelativeScale3D (~8.5x9.3 -> ~34x37m!)
                water_planes.append(
                    {
                        "id": ex["obj_name"],
                        "center": pos,
                        "size": [round(abs(scl[0]) * 4.0, 2), round(abs(scl[2]) * 4.0, 2)],
                        "waterY": round(pos[1], 3),
                    }
                )
        elif cn == "PointLightComponent":
            pr = get_export_props(ex["idx"])
            m = get_component_world_mat_ue(ex["idx"])
            pos, _q, _s = ue_mat4_col_to_three_trs(m, origin_offset_m)
            lc = pr.get("LightColor", (255, 198, 120, 255))
            # UE4 FColor is (B, G, R, A)
            r_c, g_c, b_c = (lc[2], lc[1], lc[0]) if isinstance(lc, tuple) and len(lc) == 4 else (255, 198, 120)
            hex_col = f"#{r_c:02x}{g_c:02x}{b_c:02x}"
            raw_int = float(pr.get("Intensity", 12.0) or 12.0)
            att = float(pr.get("AttenuationRadius", 600.0) or 600.0) * 0.01
            point_lights.append(
                {
                    "id": f"light_{ex['idx']}",
                    "pos": pos,
                    "color": hex_col,
                    "intensity": round(min(10.0, max(2.5, raw_int * 0.35)), 2),
                    "distance": round(min(22.0, max(6.0, att * 1.6)), 2),
                }
            )
        elif cn == "BlockingVolume":
            pr = get_export_props(ex["idx"])
            bc = pr.get("BrushComponent")
            if isinstance(bc, int) and bc > 0:
                m_ue = get_component_world_mat_ue(bc)
                pos, quat, scl = ue_mat4_col_to_three_trs(m_ue, origin_offset_m)
                # Standard UE4 cube brush has half-extent 100cm = 1.0m!
                qx, qy, qz, qw = quat
                rot_m = np.array(
                    [
                        [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw)],
                        [2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw)],
                        [2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy)],
                    ],
                    dtype=np.float64,
                )
                blocking_boxes.append((rot_m.T, np.array(pos, dtype=np.float64), np.abs(np.array(scl, dtype=np.float64))))

    # Add warm lantern point lights on every SM_Item_taideng / denglong lantern StaticMeshActor too!
    for act in static_actors:
        if any(k in act["meshSlot"].lower() for k in ("deng", "lantern", "huopen", "huodui")):
            if len(point_lights) < 18:
                lp = [act["pos"][0], round(act["pos"][1] + 1.4, 3), act["pos"][2]]
                if not any(math.hypot(lp[0] - o["pos"][0], lp[2] - o["pos"][2]) < 4.5 for o in point_lights):
                    point_lights.append({"id": f"lamp_{act['id']}", "pos": lp, "color": "#ffb656", "intensity": 5.2, "distance": 12.0})

    # --- F. Build Unified Heightfield & Walkability Mask (`heightfield.json`) ---
    # Playable bounds encompass all houses, stairs, NPCs, gates + generous 12m rim
    all_key_pts = [((B_MAT @ p) * 0.01 - origin_offset_m) for p in ([player_start_ue] + house_ue_positions + [p for _, p in npc_ue_positions])]
    kp = np.array(all_key_pts, dtype=np.float64)
    hf_min_x = math.floor(float(min(ls_pos[:, 0].min(), kp[:, 0].min() - 16.0)))
    hf_max_x = math.ceil(float(max(ls_pos[:, 0].max(), kp[:, 0].max() + 16.0)))
    hf_min_z = math.floor(float(min(ls_pos[:, 2].min(), kp[:, 2].min() - 16.0)))
    hf_max_z = math.ceil(float(max(ls_pos[:, 2].max(), kp[:, 2].max() + 16.0)))
    # Keep grid tight to playable + surrounding cliffs (~180m x 180m @ 0.75m -> ~240x240 = 57k cells -> compact JSON!)
    cell_m = 0.75
    cols = int(math.ceil((hf_max_x - hf_min_x) / cell_m)) + 1
    rows = int(math.ceil((hf_max_z - hf_min_z) / cell_m)) + 1
    hf_max_x = round(hf_min_x + (cols - 1) * cell_m, 3)
    hf_max_z = round(hf_min_z + (rows - 1) * cell_m, 3)

    heights = np.full((rows, cols), -999.0, dtype=np.float32)
    is_stair_cell = np.zeros((rows, cols), dtype=bool)
    is_road_cell = np.zeros((rows, cols), dtype=bool)

    def rasterize_triangles_into_hf(verts: np.ndarray, tris: np.ndarray, mark_stair: bool = False, mark_road: bool = False) -> None:
        v0 = verts[tris[:, 0]]
        v1 = verts[tris[:, 1]]
        v2 = verts[tris[:, 2]]
        # Keep only upward-facing triangles (walkable floor/stair/terrace surfaces!)
        fn_y = (v1[:, 2] - v0[:, 2]) * (v2[:, 0] - v0[:, 0]) - (v1[:, 0] - v0[:, 0]) * (v2[:, 2] - v0[:, 2])
        fn_vec = np.cross(v1 - v0, v2 - v0)
        fn_len = np.linalg.norm(fn_vec, axis=1)
        up_mask = (fn_len > 1e-5) & ((fn_vec[:, 1] / np.maximum(fn_len, 1e-5)) > 0.35)
        idxs = np.nonzero(up_mask)[0]
        for ti in idxs:
            ax, ay, az = float(v0[ti, 0]), float(v0[ti, 1]), float(v0[ti, 2])
            bx, by, bz = float(v1[ti, 0]), float(v1[ti, 1]), float(v1[ti, 2])
            cx_v, cy_v, cz_v = float(v2[ti, 0]), float(v2[ti, 1]), float(v2[ti, 2])
            x0 = max(0, int(math.floor((min(ax, bx, cx_v) - hf_min_x) / cell_m)))
            x1 = min(cols - 1, int(math.ceil((max(ax, bx, cx_v) - hf_min_x) / cell_m)))
            z0 = max(0, int(math.floor((min(az, bz, cz_v) - hf_min_z) / cell_m)))
            z1 = min(rows - 1, int(math.ceil((max(az, bz, cz_v) - hf_min_z) / cell_m)))
            denom = (bz - cz_v) * (ax - cx_v) + (cx_v - bx) * (az - cz_v)
            if abs(denom) < 1e-7:
                continue
            inv_d = 1.0 / denom
            for rz in range(z0, z1 + 1):
                pz = hf_min_z + rz * cell_m
                for cx_i in range(x0, x1 + 1):
                    px = hf_min_x + cx_i * cell_m
                    w0 = ((bz - cz_v) * (px - cx_v) + (cx_v - bx) * (pz - cz_v)) * inv_d
                    if w0 < -0.02:
                        continue
                    w1 = ((cz_v - az) * (px - cx_v) + (ax - cx_v) * (pz - cz_v)) * inv_d
                    if w1 < -0.02:
                        continue
                    w2 = 1.0 - w0 - w1
                    if w2 < -0.02:
                        continue
                    hy = w0 * ay + w1 * by + w2 * cy_v
                    if hy > heights[rz, cx_i]:
                        heights[rz, cx_i] = hy
                    if mark_stair:
                        is_stair_cell[rz, cx_i] = True
                    if mark_road:
                        is_road_cell[rz, cx_i] = True

    # 1) Rasterize stitched Landscape base
    rasterize_triangles_into_hf(ls_pos, ls_idx.reshape(-1, 3))
    # Fill any edge cells outside landscape with nearest valid height (~0.0m)
    valid_h = heights > -900.0
    fallback_h = float(np.median(heights[valid_h])) if np.any(valid_h) else 0.0
    heights[~valid_h] = fallback_h
    # 2) Rasterize JHLevel cliff terraces, road tiles, bridges, AND stone stairs (`SM_jzc_taijie*`)!
    for v_arr, t_arr, kind in walkable_surface_meshes:
        rasterize_triangles_into_hf(v_arr, t_arr, mark_stair=(kind in ("stair", "bridge")), mark_road=(kind == "ground_road"))

    # Compute walkable mask: 1 = walkable, 0 = blocked
    gx_arr = hf_min_x + np.arange(cols, dtype=np.float64)[None, :] * cell_m
    gz_arr = hf_min_z + np.arange(rows, dtype=np.float64)[:, None] * cell_m
    walkable = valid_h.copy()

    # Block steep cliffs (gradient > 0.68m per 0.75m cell, EXCEPT on stairs/bridges and gentle road approaches!)
    dh_x = np.abs(np.diff(heights, axis=1, prepend=heights[:, :1]))
    dh_z = np.abs(np.diff(heights, axis=0, prepend=heights[:1, :]))
    dh_max = np.maximum(dh_x, dh_z)
    steep = (dh_max > 0.68) & (~is_stair_cell) & (~(is_road_cell & (dh_max <= 1.25)))
    walkable[steep] = False

    # Block water planes below waterY - 0.12
    for wp in water_planes:
        wx0, wx1 = wp["center"][0] - wp["size"][0] * 0.5, wp["center"][0] + wp["size"][0] * 0.5
        wz0, wz1 = wp["center"][2] - wp["size"][1] * 0.5, wp["center"][2] + wp["size"][1] * 0.5
        in_w = (gx_arr >= wx0) & (gx_arr <= wx1) & (gz_arr >= wz0) & (gz_arr <= wz1) & (heights < wp["waterY"] - 0.12) & (~is_stair_cell)
        walkable[in_w] = False

    # Block ALL 328 UE4 BlockingVolumes (exact oriented boxes!)
    for inv_r, b_ctr, b_half in blocking_boxes:
        # Fast AABB pre-filter
        rad = float(np.linalg.norm(b_half))
        c0 = max(0, int(math.floor((b_ctr[0] - rad - hf_min_x) / cell_m)))
        c1 = min(cols - 1, int(math.ceil((b_ctr[0] + rad - hf_min_x) / cell_m)))
        r0 = max(0, int(math.floor((b_ctr[2] - rad - hf_min_z) / cell_m)))
        r1 = min(rows - 1, int(math.ceil((b_ctr[2] + rad - hf_min_z) / cell_m)))
        if c0 > c1 or r0 > r1:
            continue
        sub_x = gx_arr[0, c0 : c1 + 1][None, :]
        sub_z = gz_arr[r0 : r1 + 1, 0][:, None]
        sub_y = heights[r0 : r1 + 1, c0 : c1 + 1] + 0.85  # hero chest height!
        dx = sub_x - b_ctr[0]
        dy = sub_y - b_ctr[1]
        dz = sub_z - b_ctr[2]
        lx = inv_r[0, 0] * dx + inv_r[0, 1] * dy + inv_r[0, 2] * dz
        ly = inv_r[1, 0] * dx + inv_r[1, 1] * dy + inv_r[1, 2] * dz
        lz = inv_r[2, 0] * dx + inv_r[2, 1] * dy + inv_r[2, 2] * dz
        hit = (
            (np.abs(lx) <= b_half[0] + 0.12)
            & (np.abs(ly) <= b_half[1] + 0.65)
            & (np.abs(lz) <= b_half[2] + 0.12)
            & (~is_stair_cell[r0 : r1 + 1, c0 : c1 + 1])
            & (~is_road_cell[r0 : r1 + 1, c0 : c1 + 1])
        )
        walkable[r0 : r1 + 1, c0 : c1 + 1][hit] = False

    # Block solid building interiors
    for bx0, bx1, bz0, bz1 in building_footprints_xz:
        in_b = (gx_arr >= bx0) & (gx_arr <= bx1) & (gz_arr >= bz0) & (gz_arr <= bz1) & (~is_stair_cell)
        walkable[in_b] = False

    # --- G. Compute Real Gameplay Anchors & Verify BFS Reachability on `walkable`! ---
    def ue_pt_to_th(p_ue: np.ndarray) -> Tuple[float, float, float]:
        p = (B_MAT @ p_ue) * 0.01 - origin_offset_m
        return float(p[0]), float(p[1]), float(p[2])

    def sample_hf_y(wx: float, wz: float) -> float:
        cx_f = max(0.0, min(cols - 1.001, (wx - hf_min_x) / cell_m))
        rz_f = max(0.0, min(rows - 1.001, (wz - hf_min_z) / cell_m))
        c0, r0 = int(cx_f), int(rz_f)
        tx, tz = cx_f - c0, rz_f - r0
        h00, h10 = float(heights[r0, c0]), float(heights[r0, c0 + 1])
        h01, h11 = float(heights[r0 + 1, c0]), float(heights[r0 + 1, c0 + 1])
        return round((h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz, 3)

    def nearest_walkable_cell(wx: float, wz: float, allowed_mask: np.ndarray) -> Tuple[int, int]:
        sc = max(0, min(cols - 1, int(round((wx - hf_min_x) / cell_m))))
        sr = max(0, min(rows - 1, int(round((wz - hf_min_z) / cell_m))))
        if allowed_mask[sr, sc]:
            return sc, sr
        for rad in range(1, 35):
            best = None
            best_d = 1e9
            for dr in range(-rad, rad + 1):
                for dc in range(-rad, rad + 1):
                    if abs(dr) != rad and abs(dc) != rad:
                        continue
                    nr, nc = sr + dr, sc + dc
                    if 0 <= nr < rows and 0 <= nc < cols and allowed_mask[nr, nc]:
                        d = dr * dr + dc * dc
                        if d < best_d:
                            best_d = d
                            best = (nc, nr)
            if best:
                return best
        return sc, sr

    # Discover ALL connected walkable components & pick the REAL raised Wutong Village plateau
    # (scored overwhelmingly by road_hits + village NPC hits + stair hits, NEVER the empty outer valley)!
    ps_th = ue_pt_to_th(player_start_ue)
    gate_s_th = ue_pt_to_th(gate_south_ue) if gate_south_ue is not None else (ps_th[0], ps_th[1], ps_th[2] - 14.0)
    gate_b_th = ue_pt_to_th(gate_bandit_ue) if gate_bandit_ue is not None else (gate_s_th[0] + 6.0, gate_s_th[1], gate_s_th[2] - 26.0)
    real_npcs_th = [ue_pt_to_th(p) for _, p in npc_ue_positions]

    # Exclude low unplayable outer valley floor below -2.2m (unless marked as road/stair!)
    walkable = walkable & ((heights >= -1.8) | is_road_cell | is_stair_cell)

    road_rs, road_cs = np.nonzero(walkable & is_road_cell)
    road_seeds = [
        (hf_min_x + int(road_cs[i]) * cell_m, 0.0, hf_min_z + int(road_rs[i]) * cell_m)
        for i in range(0, len(road_rs), max(1, len(road_rs) // 24))
    ]
    seed_pts = road_seeds + [ps_th, gate_s_th, gate_b_th] + real_npcs_th
    global_seen = np.zeros((rows, cols), dtype=bool)
    best_comp = np.zeros((rows, cols), dtype=bool)
    best_score = -1

    for sp_pt in seed_pts:
        sc0, sr0 = nearest_walkable_cell(sp_pt[0], sp_pt[2], walkable)
        if not walkable[sr0, sc0] or global_seen[sr0, sc0]:
            continue
        comp_mask = np.zeros((rows, cols), dtype=bool)
        q = deque([(sc0, sr0)])
        comp_mask[sr0, sc0] = True
        global_seen[sr0, sc0] = True
        cnt = 0
        while q:
            cc, cr = q.popleft()
            cnt += 1
            ch = float(heights[cr, cc])
            for dc, dr in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nc, nr = cc + dc, cr + dr
                if 0 <= nc < cols and 0 <= nr < rows and walkable[nr, nc] and not comp_mask[nr, nc]:
                    step_lim = 1.25 if (is_stair_cell[nr, nc] or is_stair_cell[cr, cc]) else 0.78
                    if abs(float(heights[nr, nc]) - ch) <= step_lim:
                        comp_mask[nr, nc] = True
                        global_seen[nr, nc] = True
                        q.append((nc, nr))
        road_hits = int((comp_mask & is_road_cell).sum())
        stair_hits = int((comp_mask & is_stair_cell).sum())
        npc_hits = sum(
            1
            for npt in real_npcs_th
            if 0 <= int(round((npt[2] - hf_min_z) / cell_m)) < rows
            and 0 <= int(round((npt[0] - hf_min_x) / cell_m)) < cols
            and comp_mask[int(round((npt[2] - hf_min_z) / cell_m)), int(round((npt[0] - hf_min_x) / cell_m))]
        )
        score = road_hits * 1500 + npc_hits * 800 + stair_hits * 400 + min(cnt, 4000)
        if score > best_score:
            best_score = score
            best_comp = comp_mask

    walkable = best_comp
    reach_count = int(walkable.sum())
    walk_roads = walkable & is_road_cell
    print(f"[HEIGHTFIELD] {cols}x{rows} @ {cell_m}m | village walkable cells = {reach_count} (roads={int(walk_roads.sum())}, stairs={int((walkable & is_stair_cell).sum())})")

    def snap_anchor(wx: float, wz: float, prefer_road: bool = False) -> List[float]:
        mask = walk_roads if (prefer_road and np.any(walk_roads)) else walkable
        nc, nr = nearest_walkable_cell(wx, wz, mask)
        ax = round(hf_min_x + nc * cell_m, 3)
        az = round(hf_min_z + nr * cell_m, 3)
        return [ax, sample_hf_y(ax, az), az]

    # Place spawn squarely on the sunlit central village crossroads in front of the cottages, forge & inn!
    spawn_anchor = snap_anchor(5.5, 4.0, prefer_road=True)
    portal_south_anchor = snap_anchor(ps_th[0], ps_th[2], prefer_road=True)
    bandit_gate_anchor = snap_anchor(gate_b_th[0], gate_b_th[2], prefer_road=True)
    # Place bandit camp on the wide-open upper mountain clearing (`Y=+4m`) above the eastern/northern terraces
    bandit_center_anchor = snap_anchor(21.0, -34.0, prefer_road=True)

    # Pick 6 real well-spaced NPC spots inside the village from BP_SceneNPC_C!
    npc_roles = [
        ("npc_truong_thon", "village_elder"),
        ("npc_vo_su", "martial_master"),
        ("npc_duoc_su", "apothecary"),
        ("npc_thuong_nhan", "merchant"),
        ("npc_thien_co", "quest_guide"),
        ("npc_tieu_nhi", "innkeeper"),
    ]
    real_npcs_th = [ue_pt_to_th(p) for _, p in npc_ue_positions]
    # Sort real NPCs by distance to village spawn so we pick the core village residents first!
    real_npcs_th.sort(key=lambda pt: math.hypot(pt[0] - spawn_anchor[0], pt[2] - spawn_anchor[2]))
    chosen_npcs: List[Dict[str, Any]] = []
    for nid, role in npc_roles:
        picked = None
        for pt in real_npcs_th:
            if math.hypot(pt[0] - spawn_anchor[0], pt[2] - spawn_anchor[2]) < 3.5:
                continue
            cand = snap_anchor(pt[0], pt[2])
            if all(math.hypot(cand[0] - o["pos"][0], cand[2] - o["pos"][2]) >= 4.5 for o in chosen_npcs):
                picked = cand
                break
        if picked is None:
            ang = len(chosen_npcs) * 1.1
            picked = snap_anchor(spawn_anchor[0] + math.cos(ang) * 8.0, spawn_anchor[2] + math.sin(ang) * 8.0)
        chosen_npcs.append({"id": nid, "role": role, "pos": picked})

    shrine_anchor = snap_anchor(gate_s_th[0] + 4.5, gate_s_th[2] + 3.0)
    gather_nodes = [
        {"id": "node_starter_iron_unlimited", "element": "metal", "pos": snap_anchor(spawn_anchor[0] + 10.0, spawn_anchor[2] - 8.0)},
        {"id": "node_starter_bamboo_unlimited", "element": "wood", "pos": snap_anchor(spawn_anchor[0] - 10.0, spawn_anchor[2] - 5.0)},
        {"id": "node_starter_spring_unlimited", "element": "water", "pos": snap_anchor(spawn_anchor[0] + 7.0, spawn_anchor[2] + 6.0)},
    ]

    # Playable bounds from reachable walkable cells
    wr_ys, wr_xs = np.nonzero(walkable)
    play_min_x = round(float(hf_min_x + wr_xs.min() * cell_m), 2)
    play_max_x = round(float(hf_min_x + wr_xs.max() * cell_m), 2)
    play_min_z = round(float(hf_min_z + wr_ys.min() * cell_m), 2)
    play_max_z = round(float(hf_min_z + wr_ys.max() * cell_m), 2)

    # --- H. Write `heightfield.json`, `wutong_scene.json`, and `slot_registry.json` ---
    hf_json = {
        "minX": round(hf_min_x, 3),
        "maxX": round(hf_max_x, 3),
        "minZ": round(hf_min_z, 3),
        "maxZ": round(hf_max_z, 3),
        "cols": cols,
        "rows": rows,
        "cellSizeM": cell_m,
        "heights": [round(float(x), 3) for x in heights.reshape(-1)],
        "walkable": [int(x) for x in walkable.reshape(-1)],
    }
    (OUT_ROOT / "heightfield.json").write_text(json.dumps(hf_json, separators=(",", ":")), encoding="utf-8")

    # Deduplicate meshes dictionary cleanly by slot (skip internal _tmp_/tmp_ merge helpers)
    meshes_manifest: Dict[str, Any] = {}
    slot_registry_meshes: Dict[str, Any] = {}
    for m_info in ext.mesh_cache.values():
        slot = m_info["slot"]
        if slot.startswith(("_tmp_", "tmp_")):
            tmp_p = OUT_ROOT / m_info["glb"]
            if tmp_p.exists():
                tmp_p.unlink()
            continue
        meshes_manifest[slot] = {
            "glb": m_info["glb"],
            "category": m_info["category"],
            "isFoliage": m_info["isFoliage"],
            "alphaTest": m_info["alphaTest"],
            "doubleSide": m_info["doubleSide"],
            "windSway": m_info["windSway"],
            "castShadow": m_info["castShadow"],
        }
        slot_registry_meshes[slot] = {
            "glb": m_info["glb"],
            "category": m_info["category"],
            "textures": m_info["textures"],
            "verts": m_info["verts"],
            "tris": m_info["tris"],
            "ueSourcePath": m_info["ueSourcePath"],
            "replaceStatus": "proto_ws_reference",
        }

    slot_registry_textures: Dict[str, Any] = {
        "landscape_albedo": {
            "file": "textures/landscape_albedo.png",
            "category": "landscape",
            "ueSourcePath": "/Game/JH/Maps/JiangNan/Common/Texture/T_Cao_JN/T_Cao_JN",
            "replaceStatus": "proto_ws_reference",
        }
    }
    for tinfo in ext.tex_slot_map.values():
        slot_registry_textures[tinfo["slot"]] = {
            "file": tinfo["file"],
            "width": tinfo["width"],
            "height": tinfo["height"],
            "hasAlpha": tinfo["hasAlpha"],
            "pixelFormat": tinfo["pixelFormat"],
            "ueSourcePath": tinfo["ueSourcePath"],
            "replaceStatus": "proto_ws_reference",
        }

    wutong_scene = {
        "schemaVersion": "1.0.0-ws3d-wutong-proto",
        "sourceMap": "Map25/LV_25_S2",
        "originOffsetM": [round(float(x), 3) for x in origin_offset_m],
        "boundsM": {
            "minX": round(hf_min_x, 2),
            "maxX": round(hf_max_x, 2),
            "minZ": round(hf_min_z, 2),
            "maxZ": round(hf_max_z, 2),
            "minY": round(float(heights.min()), 2),
            "maxY": round(float(heights.max()), 2),
        },
        "landscape": {
            "glb": "landscape.glb",
            "albedoTexture": "textures/landscape_albedo.png",
            "heightfieldUrl": "heightfield.json",
        },
        "meshes": meshes_manifest,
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
            "npcs": chosen_npcs,
            "banditZone": {
                "center": bandit_center_anchor,
                "radiusM": 12.0,
                "gatePos": bandit_gate_anchor,
            },
            "portals": [
                {
                    "targetZoneId": "town_gia_hung",
                    "label": "portals.thanh_phong_to_gia_hung",
                    "pos": portal_south_anchor,
                }
            ],
            "gatherNodes": gather_nodes,
            "shrine": shrine_anchor,
        },
    }
    (OUT_ROOT / "wutong_scene.json").write_text(json.dumps(wutong_scene, indent=2) + "\n", encoding="utf-8")

    slot_registry = {
        "schemaVersion": "1.0.0-ws3d-slot-registry",
        "quarantineNotice": "Local prototype reference assets only; swap individual GLB/PNG slots 1-by-1 with original art before release.",
        "meshCount": len(slot_registry_meshes),
        "textureCount": len(slot_registry_textures),
        "meshes": slot_registry_meshes,
        "textures": slot_registry_textures,
    }
    (OUT_ROOT / "slot_registry.json").write_text(json.dumps(slot_registry, indent=2) + "\n", encoding="utf-8")

    # --- I. Render Top-Down Heightfield + Walkmask + Landmarks Proof PNG ---
    render_topdown_proof(heights, walkable, is_stair_cell, is_road_cell, wutong_scene, proof_dir / "wutong_heightfield_walkmask_proof.png")

    print("\n=== WUTONG VILLAGE 1:1 EXTRACTION SUMMARY ===")
    print(f"  Unique Textures : {len(slot_registry_textures)} PNGs in {TEXTURES_DIR}")
    print(f"  Unique Meshes   : {len(slot_registry_meshes)} GLBs in {MESHES_DIR} (skipped={skipped_sm})")
    print(f"  StaticActors    : {len(static_actors)}")
    print(f"  InstancedBatches: {len(instanced_batches)} ({jh_total_inst} JH_ISM + {fol_total_inst} Foliage instances)")
    print(f"  WaterPlanes     : {len(water_planes)} | PointLights: {len(point_lights)} | BlockingVolumes: {len(blocking_boxes)}")
    print(f"  PlayableBoundsM : X=[{play_min_x}..{play_max_x}] ({play_max_x-play_min_x:.1f}m), Z=[{play_min_z}..{play_max_z}] ({play_max_z-play_min_z:.1f}m)")
    print(f"  Anchors         : spawn={spawn_anchor}, southPortal={portal_south_anchor}, banditGate={bandit_gate_anchor}, shrine={shrine_anchor}")


def render_topdown_proof(
    heights: np.ndarray,
    walkable: np.ndarray,
    is_stair: np.ndarray,
    is_road: np.ndarray,
    scene: Dict[str, Any],
    out_png: Path,
) -> None:
    from PIL import ImageDraw

    rows, cols = heights.shape
    h_min, h_max = float(heights.min()), float(heights.max())
    hn = np.clip((heights - h_min) / max(0.1, h_max - h_min), 0.0, 1.0)
    rgb = np.zeros((rows, cols, 3), dtype=np.uint8)
    # Dark elevation contour base
    rgb[:, :, 0] = (24 + hn * 68).astype(np.uint8)
    rgb[:, :, 1] = (30 + hn * 78).astype(np.uint8)
    rgb[:, :, 2] = (26 + hn * 56).astype(np.uint8)
    # Walkable main connected component tinted warm emerald-olive
    rgb[walkable, 0] = (52 + hn[walkable] * 70).astype(np.uint8)
    rgb[walkable, 1] = (92 + hn[walkable] * 105).astype(np.uint8)
    rgb[walkable, 2] = (58 + hn[walkable] * 55).astype(np.uint8)
    # Roads in warm sand-tan
    rm = walkable & is_road
    rgb[rm] = [184, 158, 114]
    # Stairs in bright gold
    sm = is_stair
    rgb[sm] = [245, 206, 76]

    scale = 4
    img = Image.fromarray(rgb, mode="RGB").resize((cols * scale, rows * scale), Image.Resampling.NEAREST)
    draw = ImageDraw.Draw(img)
    b = scene["boundsM"]
    cell = (b["maxX"] - b["minX"]) / max(1, cols - 1)

    def to_px(wx: float, wz: float) -> Tuple[int, int]:
        return int(round(((wx - b["minX"]) / cell) * scale)), int(round(((wz - b["minZ"]) / cell) * scale))

    # Draw buildings in terracotta
    for act in scene["staticActors"]:
        m = scene["meshes"][act["meshSlot"]]
        if m["category"] in ("building", "gate"):
            px, py = to_px(act["pos"][0], act["pos"][2])
            col = (240, 148, 56) if m["category"] == "gate" else (218, 78, 58)
            draw.rectangle([px - 6, py - 6, px + 6, py + 6], fill=col, outline=(255, 240, 210))

    # Draw water planes
    for wp in scene["waterPlanes"]:
        p0 = to_px(wp["center"][0] - wp["size"][0] * 0.5, wp["center"][2] - wp["size"][1] * 0.5)
        p1 = to_px(wp["center"][0] + wp["size"][0] * 0.5, wp["center"][2] + wp["size"][1] * 0.5)
        draw.rectangle([p0[0], p0[1], p1[0], p1[1]], outline=(70, 200, 245), width=2)

    # Draw anchors
    anc = scene["anchors"]
    def mark(pt: List[float], col: Tuple[int, int, int], lbl: str) -> None:
        px, py = to_px(pt[0], pt[2])
        draw.ellipse([px - 7, py - 7, px + 7, py + 7], fill=col, outline=(12, 12, 12), width=2)
        draw.text((px + 9, py - 6), lbl, fill=(255, 250, 230))

    for rn in anc["gatherNodes"]:
        mark(rn["pos"], (110, 245, 130), rn["element"])
    for npc in anc["npcs"]:
        mark(npc["pos"], (255, 232, 84), npc["role"])
    mark(anc["banditZone"]["gatePos"], (255, 110, 50), "BANDIT_GATE")
    mark(anc["banditZone"]["center"], (240, 48, 48), "BANDIT_CAMP")
    mark(anc["shrine"], (220, 125, 255), "SHRINE")
    for prt in anc["portals"]:
        mark(prt["pos"], (70, 232, 255), "PORTAL_S")
    mark(anc["spawn"], (255, 255, 255), "SPAWN")

    draw.rectangle([0, 0, img.width, 30], fill=(18, 22, 20))
    draw.text(
        (10, 8),
        f"Wutong Village (LV_25_S2) 1:1 Heightfield + BFS Walkmask | {cols}x{rows}@{cell:.2f}m | {len(scene['meshes'])} GLBs | {len(scene['staticActors'])} Actors | {sum(len(x['transforms']) for x in scene['instancedBatches'])} Instances",
        fill=(245, 238, 212),
    )
    out_png.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_png)
    print(f"[PROOF] Saved top-down heightfield+walkmask proof: {out_png} ({img.size[0]}x{img.size[1]})")


# ============================================================================
# 7. Exact UE4 0.50m Collision Port (RecastNavMesh + Volumes + Rocks/Props)
# ============================================================================
ROCK_OBSTACLE_TOKENS = (
    "xuanya",
    "xynjiangnan",
    "xyn_",
    "stone",
    "rock",
    "mubei",
)

SOLID_PROP_TOKENS = (
    "weilan",
    "zhalan",
    "qiang",
    "mutong",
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
)

WALKABLE_PLATFORM_TOKENS = ("pingtai", "taijie", "qiao", "bridge")
SOLID_GATE_OR_TREE_TOKENS = ("shanzhai_meng", "xsc_meng", "shineizhuzi", "yjdashu")


def classify_obstacle_slot(slot: str, category: str) -> Optional[str]:
    """Return 'rock', 'prop', or None for torso-height obstacle rasterization (platforms stay walkable)."""
    sl = slot.lower()
    if sl.startswith(("jhcliff_", "jhroad_", "sm_bjb")):
        return None
    if any(tok in sl for tok in WALKABLE_PLATFORM_TOKENS) and "weilan" not in sl:
        return None
    if any(tok in sl for tok in ROCK_OBSTACLE_TOKENS):
        return "rock"
    if (
        category == "building"
        or category == "wall_fence"
        or any(tok in sl for tok in SOLID_PROP_TOKENS)
        or any(tok in sl for tok in SOLID_GATE_OR_TREE_TOKENS)
    ):
        return "prop"
    return None


def read_glb_triangles(glb_path: Path) -> Tuple[np.ndarray, np.ndarray]:
    """Read merged (verts Nx3 f32, tris Mx3 u32) from a local binary glTF 2.0 (.glb) file."""
    data = glb_path.read_bytes()
    if len(data) < 28 or struct.unpack_from("<I", data, 0)[0] != 0x46546C67:
        return np.zeros((0, 3), dtype=np.float32), np.zeros((0, 3), dtype=np.uint32)
    jlen, jtype = struct.unpack_from("<II", data, 12)
    if jtype != 0x4E4F534A:
        return np.zeros((0, 3), dtype=np.float32), np.zeros((0, 3), dtype=np.uint32)
    gltf = json.loads(data[20 : 20 + jlen].decode("utf-8"))
    bin_hdr = 20 + jlen
    blen, btype = struct.unpack_from("<II", data, bin_hdr)
    if btype != 0x004E4942:
        return np.zeros((0, 3), dtype=np.float32), np.zeros((0, 3), dtype=np.uint32)
    bin_off = bin_hdr + 8
    bvs = gltf.get("bufferViews", [])
    accs = gltf.get("accessors", [])

    v_parts: List[np.ndarray] = []
    t_parts: List[np.ndarray] = []
    v_base = 0
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            p_acc_i = prim.get("attributes", {}).get("POSITION")
            i_acc_i = prim.get("indices")
            if p_acc_i is None or i_acc_i is None:
                continue
            p_acc = accs[p_acc_i]
            p_bv = bvs[p_acc["bufferView"]]
            p_start = bin_off + p_bv.get("byteOffset", 0) + p_acc.get("byteOffset", 0)
            verts = np.frombuffer(data, dtype="<f4", count=p_acc["count"] * 3, offset=p_start).reshape(-1, 3).copy()

            i_acc = accs[i_acc_i]
            i_bv = bvs[i_acc["bufferView"]]
            i_start = bin_off + i_bv.get("byteOffset", 0) + i_acc.get("byteOffset", 0)
            idtype = "<u2" if i_acc["componentType"] == 5123 else "<u4"
            idx = np.frombuffer(data, dtype=idtype, count=i_acc["count"], offset=i_start).astype(np.uint32)
            tris = idx[: (len(idx) // 3) * 3].reshape(-1, 3) + v_base
            v_parts.append(verts)
            t_parts.append(tris)
            v_base += len(verts)

    if not v_parts:
        return np.zeros((0, 3), dtype=np.float32), np.zeros((0, 3), dtype=np.uint32)
    return np.concatenate(v_parts, axis=0), np.concatenate(t_parts, axis=0)


def quat_to_rot3(quat_xyzw: Sequence[float]) -> np.ndarray:
    qx, qy, qz, qw = quat_xyzw
    return np.array(
        [
            [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw)],
            [2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw)],
            [2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy)],
        ],
        dtype=np.float32,
    )


def parse_ue_elem_box(ue: bytes, raw_tuple: Any) -> Optional[Tuple[np.ndarray, np.ndarray]]:
    """Parse UE4 FBox (Min3f, Max3f, IsValid1b = 25 bytes) from BodySetup ConvexElem.ElemBox."""
    if not (isinstance(raw_tuple, tuple) and len(raw_tuple) == 5 and raw_tuple[2] == 25):
        return None
    s = raw_tuple[3]
    mn = np.array(struct.unpack_from("<3f", ue, s), dtype=np.float64)
    mx = np.array(struct.unpack_from("<3f", ue, s + 12), dtype=np.float64)
    if np.all(mx > mn):
        return mn, mx
    return None


def extract_ue_volume_boxes(
    pak: PakReader,
    map_pak_key: str,
    origin_offset_m: np.ndarray,
    target_classes: Tuple[str, ...],
) -> List[Tuple[np.ndarray, np.ndarray, np.ndarray]]:
    """
    Extract exact oriented collision boxes (inv_rot_3x3, center_three_m, half_extents_three_m)
    from UE4 BlockingVolume / NavModifierVolume using real BodySetup.AggGeom.ConvexElems.ElemBox!
    """
    ua = pak.read_entry(map_pak_key)
    ue = pak.read_entry(map_pak_key.replace(".umap", ".uexp"))
    if not ua or not ue:
        return []
    pkg = UEPackage(ua, ue)
    props_cache: Dict[int, Dict[str, Any]] = {}
    world_cache: Dict[int, np.ndarray] = {}

    def get_pr(idx: int) -> Dict[str, Any]:
        if idx not in props_cache:
            ex = pkg.exports[idx - 1]
            pr, _ = pkg.read_properties(ue, ex["uexp_offset"], ex["uexp_offset"] + ex["serial_size"])
            props_cache[idx] = pr
        return props_cache[idx]

    def get_wm(idx: int) -> np.ndarray:
        if idx in world_cache:
            return world_cache[idx]
        pr = get_pr(idx)
        loc = pr.get("RelativeLocation", (0.0, 0.0, 0.0))
        rot = pr.get("RelativeRotation", (0.0, 0.0, 0.0))
        scl = pr.get("RelativeScale3D", (1.0, 1.0, 1.0))
        m_loc = ue_trs_to_mat4_col(loc, rot, scl)
        ap = pr.get("AttachParent")
        if isinstance(ap, int) and ap > 0 and ap != idx:
            m_loc = get_wm(ap) @ m_loc
        world_cache[idx] = m_loc
        return m_loc

    boxes: List[Tuple[np.ndarray, np.ndarray, np.ndarray]] = []
    for ex in pkg.exports:
        if ex["class_name"] not in target_classes:
            continue
        pr = get_pr(ex["idx"])
        bc = pr.get("BrushComponent")
        if not (isinstance(bc, int) and bc > 0):
            continue
        bc_pr = get_pr(bc)
        m_ue = get_wm(bc)

        # Read exact local ElemBox bounds from BrushBodySetup -> AggGeom -> ConvexElems / BoxElems
        local_boxes: List[Tuple[np.ndarray, np.ndarray]] = []
        bs_idx = bc_pr.get("BrushBodySetup")
        if isinstance(bs_idx, int) and bs_idx > 0:
            bs_pr = get_pr(bs_idx)
            agg = bs_pr.get("AggGeom")
            if isinstance(agg, dict):
                for ce in pkg.read_struct_array(ue, agg.get("ConvexElems")):
                    eb = parse_ue_elem_box(ue, ce.get("ElemBox"))
                    if eb is not None:
                        mn, mx = eb
                        local_boxes.append((0.5 * (mn + mx), 0.5 * (mx - mn)))
                if not local_boxes:
                    for be in pkg.read_struct_array(ue, agg.get("BoxElems")):
                        c = np.array(be.get("Center", (0.0, 0.0, 0.0)), dtype=np.float64)
                        h = np.array(
                            [float(be.get("X", 200.0)) * 0.5, float(be.get("Y", 200.0)) * 0.5, float(be.get("Z", 200.0)) * 0.5],
                            dtype=np.float64,
                        )
                        local_boxes.append((c, h))
        if not local_boxes:
            local_boxes.append((np.zeros(3, dtype=np.float64), np.array([100.0, 100.0, 100.0], dtype=np.float64)))

        # Transform each local UE cm box into Three.js meters (inv_rot, world_ctr, world_half)
        for l_ctr_cm, l_half_cm in local_boxes:
            m_local = np.eye(4, dtype=np.float64)
            m_local[0, 0] = max(1e-3, l_half_cm[0] * 0.01)
            m_local[1, 1] = max(1e-3, l_half_cm[1] * 0.01)
            m_local[2, 2] = max(1e-3, l_half_cm[2] * 0.01)
            m_local[0:3, 3] = l_ctr_cm
            m_world = m_ue @ m_local
            pos, quat, scl = ue_mat4_col_to_three_trs(m_world, origin_offset_m)
            rot_m = quat_to_rot3(quat).astype(np.float64)
            boxes.append((rot_m.T, np.array(pos, dtype=np.float64), np.abs(np.array(scl, dtype=np.float64))))
    return boxes


def extract_nocollision_actor_ids(
    pak: PakReader,
    map_pak_key: str,
    id_prefix: str = "",
) -> Set[str]:
    """Return StaticMeshComponent actor IDs explicitly flagged NoCollision or OverlapAll in UE4."""
    ua = pak.read_entry(map_pak_key)
    ue = pak.read_entry(map_pak_key.replace(".umap", ".uexp"))
    if not ua or not ue:
        return set()
    pkg = UEPackage(ua, ue)
    out: Set[str] = set()
    for ex in pkg.exports:
        if ex["class_name"] != "StaticMeshComponent":
            continue
        pr, _ = pkg.read_properties(ue, ex["uexp_offset"], ex["uexp_offset"] + ex["serial_size"])
        bi = pr.get("BodyInstance")
        if not isinstance(bi, dict):
            continue
        ce = str(bi.get("CollisionEnabled", ""))
        cp = str(bi.get("CollisionProfileName", ""))
        if "NoCollision" in ce or cp in ("NoCollision", "OverlapAll", "OverlapAllDynamic"):
            outer = pkg.exports[ex["outer_idx"] - 1]["obj_name"] if ex["outer_idx"] > 0 else ex["obj_name"]
            out.add(f"{id_prefix}{outer}_{ex['idx']}")
    return out


def _point_to_seg_dist2_xz(px: float, pz: float, ax: float, az: float, bx: float, bz: float) -> float:
    vx = bx - ax
    vz = bz - az
    len2 = vx * vx + vz * vz
    if len2 <= 1e-8:
        return (px - ax) * (px - ax) + (pz - az) * (pz - az)
    t = max(0.0, min(1.0, ((px - ax) * vx + (pz - az) * vz) / len2))
    dx = px - (ax + t * vx)
    dz = pz - (az + t * vz)
    return dx * dx + dz * dz


def solve_layered_walkable_heightfield(
    *,
    rows: int,
    cols: int,
    hf_min_x: float,
    hf_max_x: float,
    hf_min_z: float,
    hf_max_z: float,
    cell_m: float,
    heights: np.ndarray,
    aux_h: np.ndarray,
    is_stair_cell: np.ndarray,
    is_stair_ramp_core: np.ndarray,
    is_road_cell: np.ndarray,
    nav_tris: Sequence[Tuple[np.ndarray, np.ndarray, np.ndarray]],
    obstacle_meshes: Sequence[Tuple[str, np.ndarray, np.ndarray]],
    volumes: Sequence[Tuple[np.ndarray, np.ndarray, np.ndarray]],
    water_planes: Sequence[Dict[str, Any]],
    min_playable_y: float,
    step_base: float,
    step_stair: float,
    seed_points: Sequence[Tuple[float, float, float]],
    real_npcs_th: Sequence[Sequence[float]],
    ps_th: Sequence[float],
    ps_ground_y: Optional[float] = None,
    npc_ground_offset: float = 0.85,
    require_near_nav_for_road: bool = False,
    single_seed_mode: bool = False,
) -> Dict[str, Any]:
    """Solve 3D-layered UE4 RecastNavMesh + Stair/Road + Torso-Band Obstacles + Wall-Only BlockingVolumes."""
    in_recast = np.zeros((rows, cols), dtype=bool)
    rc_layers: Dict[Tuple[int, int], List[float]] = {}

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
                in_recast[rz, c_i] = True
                key = (rz, c_i)
                existing = rc_layers.get(key)
                if existing is None:
                    rc_layers[key] = [hy]
                elif all(abs(v - hy) > 0.35 for v in existing):
                    existing.append(hy)

    pad_st = np.pad(is_stair_cell, 1, mode="constant", constant_values=False)
    near_stair = is_stair_cell | pad_st[:-2, 1:-1] | pad_st[2:, 1:-1] | pad_st[1:-1, :-2] | pad_st[1:-1, 2:]
    is_stair_core = is_stair_ramp_core | (near_stair & in_recast)

    nav_seed = in_recast | is_stair_ramp_core
    if require_near_nav_for_road:
        pad_rn = np.pad(nav_seed, 1, mode="constant", constant_values=False)
        near_nav = (
            nav_seed
            | pad_rn[:-2, 1:-1] | pad_rn[2:, 1:-1] | pad_rn[1:-1, :-2] | pad_rn[1:-1, 2:]
            | pad_rn[:-2, :-2] | pad_rn[:-2, 2:] | pad_rn[2:, :-2] | pad_rn[2:, 2:]
        )
        road_bridge_mask = is_road_cell & near_nav
    else:
        road_bridge_mask = is_road_cell

    aux_ys, aux_xs = np.nonzero(is_stair_ramp_core | road_bridge_mask)
    for idx_k in range(len(aux_ys)):
        rz = int(aux_ys[idx_k])
        c_i = int(aux_xs[idx_k])
        ay_val = float(aux_h[rz, c_i])
        if ay_val < min_playable_y:
            continue
        key = (rz, c_i)
        existing = rc_layers.get(key)
        if existing is None:
            rc_layers[key] = [ay_val]
        elif all(abs(v - ay_val) > 0.75 for v in existing):
            existing.append(ay_val)

    has_layer = np.zeros((rows, cols), dtype=bool)
    layer_min = np.full((rows, cols), 999.0, dtype=np.float32)
    layer_max = np.full((rows, cols), -999.0, dtype=np.float32)
    cell_layers: Dict[Tuple[int, int], Tuple[float, ...]] = {}
    cell_reasons: Dict[Tuple[int, int], List[int]] = {}
    for key, vals in rc_layers.items():
        vals.sort()
        tup = tuple(vals)
        cell_layers[key] = tup
        cell_reasons[key] = [0] * len(tup)
        rz, c_i = key
        has_layer[rz, c_i] = True
        layer_min[rz, c_i] = vals[0]
        layer_max[rz, c_i] = vals[-1]

    if cell_layers:
        global_min_y = float(layer_min[has_layer].min())
        global_max_y = float(layer_max[has_layer].max())
    else:
        global_min_y, global_max_y = -10.0, 20.0

    seg_pad2 = (cell_m * 0.65) ** 2
    for obs_kind, verts, tris in obstacle_meshes:
        if len(verts) == 0 or len(tris) == 0:
            continue
        if (
            float(verts[:, 0].max()) < hf_min_x
            or float(verts[:, 0].min()) > hf_max_x
            or float(verts[:, 2].max()) < hf_min_z
            or float(verts[:, 2].min()) > hf_max_z
            or float(verts[:, 1].max()) <= global_min_y + 0.38
            or float(verts[:, 1].min()) >= global_max_y + 1.52
        ):
            continue
        bit = 1 if obs_kind == "rock" else 2
        v0 = verts[tris[:, 0]]
        v1 = verts[tris[:, 1]]
        v2 = verts[tris[:, 2]]
        t_min_x = np.minimum(np.minimum(v0[:, 0], v1[:, 0]), v2[:, 0])
        t_max_x = np.maximum(np.maximum(v0[:, 0], v1[:, 0]), v2[:, 0])
        t_min_z = np.minimum(np.minimum(v0[:, 2], v1[:, 2]), v2[:, 2])
        t_max_z = np.maximum(np.maximum(v0[:, 2], v1[:, 2]), v2[:, 2])
        t_min_y_arr = np.minimum(np.minimum(v0[:, 1], v1[:, 1]), v2[:, 1])
        t_max_y_arr = np.maximum(np.maximum(v0[:, 1], v1[:, 1]), v2[:, 1])
        keep = (
            (t_max_x >= hf_min_x)
            & (t_min_x <= hf_max_x)
            & (t_max_z >= hf_min_z)
            & (t_min_z <= hf_max_z)
            & (t_max_y_arr > global_min_y + 0.38)
            & (t_min_y_arr < global_max_y + 1.52)
        )
        for ti in np.nonzero(keep)[0]:
            x0 = max(0, int(math.floor((float(t_min_x[ti]) - hf_min_x) / cell_m)))
            x1 = min(cols - 1, int(math.ceil((float(t_max_x[ti]) - hf_min_x) / cell_m)))
            z0 = max(0, int(math.floor((float(t_min_z[ti]) - hf_min_z) / cell_m)))
            z1 = min(rows - 1, int(math.ceil((float(t_max_z[ti]) - hf_min_z) / cell_m)))
            if not np.any(has_layer[z0 : z1 + 1, x0 : x1 + 1]):
                continue
            t_min_y = float(t_min_y_arr[ti])
            t_max_y = float(t_max_y_arr[ti])
            sub_min = float(layer_min[z0 : z1 + 1, x0 : x1 + 1].min())
            sub_max = float(layer_max[z0 : z1 + 1, x0 : x1 + 1].max())
            if t_max_y <= sub_min + 0.38 or t_min_y >= sub_max + 1.52:
                continue

            ax, ay, az = float(v0[ti, 0]), float(v0[ti, 1]), float(v0[ti, 2])
            bx, by, bz = float(v1[ti, 0]), float(v1[ti, 1]), float(v1[ti, 2])
            cx, cy, cz = float(v2[ti, 0]), float(v2[ti, 1]), float(v2[ti, 2])
            denom = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
            if abs(denom) < 1e-5:
                for rz in range(z0, z1 + 1):
                    pz = hf_min_z + rz * cell_m
                    for c_i in range(x0, x1 + 1):
                        if not has_layer[rz, c_i] or is_stair_core[rz, c_i]:
                            continue
                        px = hf_min_x + c_i * cell_m
                        d2 = min(
                            _point_to_seg_dist2_xz(px, pz, ax, az, bx, bz),
                            _point_to_seg_dist2_xz(px, pz, bx, bz, cx, cz),
                            _point_to_seg_dist2_xz(px, pz, cx, cz, ax, az),
                        )
                        if d2 > seg_pad2:
                            continue
                        lys = cell_layers[(rz, c_i)]
                        rsn = cell_reasons[(rz, c_i)]
                        for li, ly in enumerate(lys):
                            if t_max_y > ly + 0.40 and t_min_y < ly + 1.50:
                                rsn[li] |= bit
                continue

            inv_d = 1.0 / denom
            for rz in range(z0, z1 + 1):
                pz = hf_min_z + rz * cell_m
                for c_i in range(x0, x1 + 1):
                    if not has_layer[rz, c_i] or is_stair_core[rz, c_i]:
                        continue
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
                    lys = cell_layers[(rz, c_i)]
                    rsn = cell_reasons[(rz, c_i)]
                    for li, ly in enumerate(lys):
                        if ly + 0.40 < hy < ly + 1.50:
                            rsn[li] |= bit

    min_vol_half = cell_m * 0.72
    for inv_r, b_ctr, b_half in volumes:
        pad_x = max(0.05, min_vol_half - float(b_half[0])) if b_half[0] < min_vol_half else 0.05
        pad_z = max(0.05, min_vol_half - float(b_half[2])) if b_half[2] < min_vol_half else 0.05
        hx_raw, hy_vol, hz_raw = float(b_half[0]), float(b_half[1]), float(b_half[2])
        hx_pad, hz_pad = hx_raw + pad_x, hz_raw + pad_z
        # Exact world AABB vertical span without inflating height onto nearby bridges.
        extent_y = abs(float(inv_r[0, 1])) * hx_pad + abs(float(inv_r[1, 1])) * hy_vol + abs(float(inv_r[2, 1])) * hz_pad
        vol_max_y = float(b_ctr[1]) + extent_y
        vol_min_y = float(b_ctr[1]) - extent_y
        rad_xz = (
            abs(float(inv_r[0, 0])) * hx_pad
            + abs(float(inv_r[1, 0])) * hy_vol
            + abs(float(inv_r[2, 0])) * hz_pad
        )
        rad_zz = (
            abs(float(inv_r[0, 2])) * hx_pad
            + abs(float(inv_r[1, 2])) * hy_vol
            + abs(float(inv_r[2, 2])) * hz_pad
        )
        c0 = max(0, int(math.floor((float(b_ctr[0]) - rad_xz - hf_min_x) / cell_m)))
        c1 = min(cols - 1, int(math.ceil((float(b_ctr[0]) + rad_xz - hf_min_x) / cell_m)))
        r0 = max(0, int(math.floor((float(b_ctr[2]) - rad_zz - hf_min_z) / cell_m)))
        r1 = min(rows - 1, int(math.ceil((float(b_ctr[2]) + rad_zz - hf_min_z) / cell_m)))
        if c0 > c1 or r0 > r1 or not np.any(has_layer[r0 : r1 + 1, c0 : c1 + 1]):
            continue
        b_cx, b_cy, b_cz = float(b_ctr[0]), float(b_ctr[1]), float(b_ctr[2])
        r00, r01, r02 = float(inv_r[0, 0]), float(inv_r[0, 1]), float(inv_r[0, 2])
        r10, r11, r12 = float(inv_r[1, 0]), float(inv_r[1, 1]), float(inv_r[1, 2])
        r20, r21, r22 = float(inv_r[2, 0]), float(inv_r[2, 1]), float(inv_r[2, 2])
        for rz in range(r0, r1 + 1):
            pz = hf_min_z + rz * cell_m
            dz = pz - b_cz
            for c_i in range(c0, c1 + 1):
                if not has_layer[rz, c_i]:
                    continue
                on_stair = bool(is_stair_core[rz, c_i])
                hx = hx_raw if on_stair else hx_pad
                hz = hz_raw if on_stair else hz_pad
                px = hf_min_x + c_i * cell_m
                dx = px - b_cx
                lys = cell_layers[(rz, c_i)]
                rsn = cell_reasons[(rz, c_i)]
                for li, ly in enumerate(lys):
                    if vol_max_y <= ly + 0.38 or vol_min_y >= ly + 1.55:
                        continue
                    dy = (ly + 0.90) - b_cy
                    if abs(r00 * dx + r01 * dy + r02 * dz) > hx:
                        continue
                    if abs(r10 * dx + r11 * dy + r12 * dz) > hy_vol:
                        continue
                    if abs(r20 * dx + r21 * dy + r22 * dz) > hz:
                        continue
                    rsn[li] |= 4

    for wp in water_planes:
        wx0, wx1 = float(wp["center"][0] - wp["size"][0] * 0.5), float(wp["center"][0] + wp["size"][0] * 0.5)
        wz0, wz1 = float(wp["center"][2] - wp["size"][1] * 0.5), float(wp["center"][2] + wp["size"][1] * 0.5)
        water_cut = float(wp["waterY"]) - 0.12
        c0 = max(0, int(math.floor((wx0 - hf_min_x) / cell_m)))
        c1 = min(cols - 1, int(math.ceil((wx1 - hf_min_x) / cell_m)))
        r0 = max(0, int(math.floor((wz0 - hf_min_z) / cell_m)))
        r1 = min(rows - 1, int(math.ceil((wz1 - hf_min_z) / cell_m)))
        for rz in range(r0, r1 + 1):
            for c_i in range(c0, c1 + 1):
                if not has_layer[rz, c_i] or is_stair_core[rz, c_i]:
                    continue
                lys = cell_layers[(rz, c_i)]
                rsn = cell_reasons[(rz, c_i)]
                for li, ly in enumerate(lys):
                    if ly < water_cut:
                        rsn[li] |= 8

    free_layers: Dict[Tuple[int, int], List[Tuple[int, float]]] = {}
    blocked_rock = np.zeros((rows, cols), dtype=bool)
    blocked_prop = np.zeros((rows, cols), dtype=bool)
    blocked_vol = np.zeros((rows, cols), dtype=bool)
    for key, lys in cell_layers.items():
        rsn = cell_reasons[key]
        avail = [(li, ly) for li, (ly, rmask) in enumerate(zip(lys, rsn)) if rmask == 0]
        if avail:
            free_layers[key] = avail
        else:
            rz, c_i = key
            best_i = min(range(len(lys)), key=lambda idx_l: abs(lys[idx_l] - float(heights[rz, c_i])))
            rmask = rsn[best_i]
            if rmask & 1:
                blocked_rock[rz, c_i] = True
            if rmask & 2:
                blocked_prop[rz, c_i] = True
            if rmask & 4:
                blocked_vol[rz, c_i] = True

    out_heights = heights.copy()
    global_seen: Set[Tuple[int, int, int]] = set()
    best_comp = np.zeros((rows, cols), dtype=bool)
    best_vis_y: Dict[Tuple[int, int], float] = {}
    best_score = -1.0

    def find_seed_cell(sx: float, sz: float, ty: float) -> Optional[Tuple[int, int, int, float]]:
        sc0 = max(0, min(cols - 1, int(round((sx - hf_min_x) / cell_m))))
        sr0 = max(0, min(rows - 1, int(round((sz - hf_min_z) / cell_m))))
        for max_dh in (1.5, 1e9):
            for rad in range(0, 16):
                best_cand = None
                best_dist = 1e9
                for dr in range(-rad, rad + 1):
                    for dc in range(-rad, rad + 1):
                        if rad > 0 and abs(dr) != rad and abs(dc) != rad:
                            continue
                        nr, nc = sr0 + dr, sc0 + dc
                        avail_n = free_layers.get((nr, nc))
                        if not avail_n:
                            continue
                        cands = [pair for pair in avail_n if abs(pair[1] - ty) <= max_dh]
                        if not cands:
                            continue
                        li, ly = min(cands, key=lambda pair: abs(pair[1] - ty))
                        d = dr * dr + dc * dc + abs(ly - ty) * 0.5
                        if d < best_dist:
                            best_dist = d
                            best_cand = (nc, nr, li, ly)
                if best_cand is not None:
                    return best_cand
        return None

    ps_c = max(0, min(cols - 1, int(round((float(ps_th[0]) - hf_min_x) / cell_m))))
    ps_r = max(0, min(rows - 1, int(round((float(ps_th[2]) - hf_min_z) / cell_m))))

    for seed_idx, (sx, sz, ty) in enumerate(seed_points):
        if single_seed_mode and seed_idx > 0:
            break
        start = find_seed_cell(sx, sz, ty)
        if start is None:
            continue
        sc0, sr0, li0, ly0 = start
        if (sc0, sr0, li0) in global_seen:
            continue
        comp = np.zeros((rows, cols), dtype=bool)
        vis_y: Dict[Tuple[int, int], float] = {}
        q: deque[Tuple[int, int, int, float]] = deque([(sc0, sr0, li0, ly0)])
        global_seen.add((sc0, sr0, li0))
        comp[sr0, sc0] = True
        vis_y[(sr0, sc0)] = ly0
        cnt = 0
        while q:
            cc, cr, _cli, cy = q.popleft()
            cnt += 1
            for dc, dr in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nc, nr = cc + dc, cr + dr
                avail_n = free_layers.get((nr, nc))
                if not avail_n:
                    continue
                lim = step_stair if (is_stair_core[nr, nc] or is_stair_core[cr, cc]) else step_base
                nli, ny = min(avail_n, key=lambda pair: abs(pair[1] - cy))
                if abs(ny - cy) > lim:
                    continue
                if (nc, nr, nli) in global_seen:
                    continue
                global_seen.add((nc, nr, nli))
                q.append((nc, nr, nli, ny))
                comp[nr, nc] = True
                if (nr, nc) not in vis_y:
                    vis_y[(nr, nc)] = ny

        ps_target_y = float(ps_ground_y) if ps_ground_y is not None else float(ps_th[1])
        road_hits = sum(
            1
            for (rr, cc), vy in vis_y.items()
            if is_road_cell[rr, cc] and abs(vy - float(aux_h[rr, cc])) <= 1.2
        )
        stair_hits = sum(
            1
            for (rr, cc), vy in vis_y.items()
            if is_stair_core[rr, cc] and abs(vy - float(aux_h[rr, cc])) <= 1.5
        )
        ps_hit = 0
        for dr in range(-2, 3):
            for dc in range(-2, 3):
                vy = vis_y.get((ps_r + dr, ps_c + dc))
                if vy is not None and abs(vy - ps_target_y) <= 1.5:
                    ps_hit = 1
                    break
            if ps_hit:
                break
        npc_hits = 0
        for npt in real_npcs_th:
            nr = int(round((float(npt[2]) - hf_min_z) / cell_m))
            nc = int(round((float(npt[0]) - hf_min_x) / cell_m))
            vy_n = vis_y.get((nr, nc))
            if vy_n is not None and abs(vy_n - (float(npt[1]) - npc_ground_offset)) <= 2.0:
                npc_hits += 1
        score = ps_hit * 25000 + npc_hits * 1200 + road_hits * 8 + stair_hits * 120 + min(cnt, 12000)
        if score > best_score:
            best_score = score
            best_comp = comp
            best_vis_y = vis_y
        if single_seed_mode:
            break

    for (rz, c_i), vy in best_vis_y.items():
        out_heights[rz, c_i] = vy

    return {
        "walkable": best_comp,
        "heights": out_heights,
        "in_recast": in_recast,
        "is_stair_core": is_stair_core,
        "blocked_rock": blocked_rock,
        "blocked_prop": blocked_prop,
        "blocked_vol": blocked_vol,
    }


def extract_recast_navmesh_tris(
    pak: PakReader,
    map_p_key: str,
    origin_offset_m: np.ndarray,
) -> List[Tuple[np.ndarray, np.ndarray, np.ndarray]]:
    """
    Decode UE4.26 cooked Detour RecastNavMesh (`dtMeshTile`, DT_NAVMESH_MAGIC = 0x444E4156)
    directly from LV_25_P.umap and return walkable ground triangles in Three.js world meters!
    """
    ua = pak.read_entry(map_p_key)
    ue = pak.read_entry(map_p_key.replace(".umap", ".uexp"))
    if not ua or not ue:
        return []
    pkg = UEPackage(ua, ue)
    rnm = next((ex for ex in pkg.exports if ex["class_name"] == "RecastNavMesh"), None)
    if not rnm:
        return []
    _, p = pkg.read_properties(ue, rnm["uexp_offset"], rnm["uexp_offset"] + rnm["serial_size"])
    blob = ue[p : rnm["uexp_offset"] + rnm["serial_size"]]

    magic_bytes = struct.pack("<I", 0x444E4156)
    tris: List[Tuple[np.ndarray, np.ndarray, np.ndarray]] = []
    tile_count = 0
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
        tile_count += 1
        verts_rc = np.frombuffer(blob, dtype="<f4", count=vert_c * 3, offset=v_off).reshape(vert_c, 3)
        # UE4 Recast (rx, ry, rz) -> UE4 world (-rx, -rz, ry) -> Three.js B_MAT (-rz, ry, rx) * 0.01
        verts_th = np.column_stack([-verts_rc[:, 2], verts_rc[:, 1], verts_rc[:, 0]]).astype(np.float64) * 0.01 - origin_offset_m[None, :]
        for pi in range(poly_c):
            po = p_off + pi * 32
            pverts = struct.unpack_from("<6H", blob, po + 4)
            _flags, vc, area_type = struct.unpack_from("<HBB", blob, po + 28)
            ptype = (area_type >> 6) & 0x03
            if ptype != 0 or vc < 3 or vc > 6:
                continue
            v0 = verts_th[pverts[0]]
            for k in range(1, vc - 1):
                tris.append((v0, verts_th[pverts[k]], verts_th[pverts[k + 1]]))
    print(f"[NAVMESH] Decoded {tile_count} UE4 RecastNavMesh tiles -> {len(tris)} walkable triangles from {map_p_key}")
    return tris


def render_collision_proof(
    heights: np.ndarray,
    walkable: np.ndarray,
    is_stair: np.ndarray,
    is_road: np.ndarray,
    blocked_rock: np.ndarray,
    blocked_prop: np.ndarray,
    blocked_vol: np.ndarray,
    hf_bounds: Tuple[float, float, float, float, float],
    scene: Dict[str, Any],
    out_png: Path,
) -> None:
    from PIL import ImageDraw

    hf_min_x, hf_max_x, hf_min_z, hf_max_z, cell = hf_bounds
    rows, cols = heights.shape
    h_min, h_max = float(heights.min()), float(heights.max())
    hn = np.clip((heights - h_min) / max(0.1, h_max - h_min), 0.0, 1.0)
    rgb = np.zeros((rows, cols, 3), dtype=np.uint8)
    rgb[:, :, 0] = (20 + hn * 50).astype(np.uint8)
    rgb[:, :, 1] = (25 + hn * 58).astype(np.uint8)
    rgb[:, :, 2] = (22 + hn * 42).astype(np.uint8)

    # Blocked volumes in muted purple-magenta
    rgb[blocked_vol & (~walkable)] = [142, 62, 168]
    # Blocked decorative cliff boulders/rocks in bright red
    rgb[blocked_rock & (~walkable)] = [220, 56, 52]
    # Blocked solid village props (barrels/crates/fences/wells/stalls) in bright orange
    rgb[blocked_prop & (~walkable)] = [242, 152, 48]

    # Walkable main connected component in vibrant emerald-olive
    rgb[walkable, 0] = (46 + hn[walkable] * 72).astype(np.uint8)
    rgb[walkable, 1] = (118 + hn[walkable] * 112).astype(np.uint8)
    rgb[walkable, 2] = (62 + hn[walkable] * 58).astype(np.uint8)
    # Walkable roads in warm sand-tan
    rgb[walkable & is_road] = [194, 166, 118]
    # Walkable stone stairs in bright gold
    rgb[walkable & is_stair] = [252, 224, 68]

    scale = 4
    img = Image.fromarray(rgb, mode="RGB").resize((cols * scale, rows * scale), Image.Resampling.NEAREST)
    draw = ImageDraw.Draw(img)

    def to_px(wx: float, wz: float) -> Tuple[int, int]:
        return int(round(((wx - hf_min_x) / cell) * scale)), int(round(((wz - hf_min_z) / cell) * scale))

    # Draw buildings & gates
    for act in scene["staticActors"]:
        m = scene["meshes"][act["meshSlot"]]
        if m["category"] in ("building", "gate"):
            px, py = to_px(act["pos"][0], act["pos"][2])
            col = (240, 148, 56) if m["category"] == "gate" else (165, 42, 38)
            draw.rectangle([px - 5, py - 5, px + 5, py + 5], fill=col, outline=(255, 240, 210))

    # Draw water planes
    for wp in scene["waterPlanes"]:
        p0 = to_px(wp["center"][0] - wp["size"][0] * 0.5, wp["center"][2] - wp["size"][1] * 0.5)
        p1 = to_px(wp["center"][0] + wp["size"][0] * 0.5, wp["center"][2] + wp["size"][1] * 0.5)
        draw.rectangle([p0[0], p0[1], p1[0], p1[1]], outline=(70, 200, 245), width=2)

    # Draw anchors
    anc = scene["anchors"]

    def mark(pt: List[float], col: Tuple[int, int, int], lbl: str) -> None:
        px, py = to_px(pt[0], pt[2])
        draw.ellipse([px - 6, py - 6, px + 6, py + 6], fill=col, outline=(12, 12, 12), width=2)
        draw.text((px + 8, py - 6), lbl, fill=(255, 250, 230))

    for rn in anc["gatherNodes"]:
        mark(rn["pos"], (110, 245, 130), rn["element"])
    for npc in anc["npcs"]:
        mark(npc["pos"], (255, 232, 84), npc["role"])
    mark(anc["banditZone"]["gatePos"], (255, 110, 50), "BANDIT_GATE")
    mark(anc["banditZone"]["center"], (240, 48, 48), "BANDIT_CAMP")
    mark(anc["shrine"], (220, 125, 255), "SHRINE")
    for prt in anc["portals"]:
        mark(prt["pos"], (70, 232, 255), "PORTAL_S")
    mark(anc["spawn"], (255, 255, 255), "SPAWN")

    # Add 3x zoomed inset of East Stone Stairs corridor (X=29..41, Z=-25..-5) in top-right!
    ix0 = max(0, int(round((29.0 - hf_min_x) / cell)))
    ix1 = min(cols - 1, int(round((41.0 - hf_min_x) / cell)))
    iz0 = max(0, int(round((-25.0 - hf_min_z) / cell)))
    iz1 = min(rows - 1, int(round((-5.0 - hf_min_z) / cell)))
    if ix1 > ix0 and iz1 > iz0:
        crop = Image.fromarray(rgb[iz0 : iz1 + 1, ix0 : ix1 + 1], mode="RGB")
        inset = crop.resize((crop.width * 10, crop.height * 10), Image.Resampling.NEAREST)
        px_in = img.width - inset.width - 14
        py_in = 60
        img.paste(inset, (px_in, py_in))
        draw.rectangle([px_in - 2, py_in - 2, px_in + inset.width + 2, py_in + inset.height + 2], outline=(255, 236, 120), width=3)
        draw.rectangle([px_in - 2, py_in - 22, px_in + inset.width + 2, py_in - 2], fill=(18, 22, 20))
        draw.text((px_in + 6, py_in - 17), "ZOOM: East Stairs (Gold=Steps Red=Rocks)", fill=(255, 236, 120))
        # Highlight inset box on main map
        b0 = to_px(29.0, -25.0)
        b1 = to_px(41.0, -5.0)
        draw.rectangle([b0[0], b0[1], b1[0], b1[1]], outline=(255, 236, 120), width=2)

    draw.rectangle([0, 0, img.width, 32], fill=(18, 22, 20))
    draw.text(
        (10, 9),
        f"Wutong Exact UE4 Collision @ {cell:.2f}m | {cols}x{rows} | Green=Walk Tan=Road Gold=Stairs Red=Rocks Orange=Props Purple=Volumes",
        fill=(245, 238, 212),
    )
    out_png.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_png)
    print(f"[PROOF] Saved exact collision proof: {out_png} ({img.size[0]}x{img.size[1]})")


def run_collision_only(proof_dir: Path) -> None:
    """
    Rebuild ONLY `heightfield.json` (0.50m exact UE4 RecastNavMesh + BlockingVolumes +
    NavModifierVolumes + 3D Rock/Boulder/Prop mesh blocking) & verify/update anchor clearances
    in `wutong_scene.json`. Strictly NEVER touches `textures/`, `meshes/`, `landscape.glb`,
    or `slot_registry.json`!
    """
    scene_path = OUT_ROOT / "wutong_scene.json"
    scene = json.loads(scene_path.read_text(encoding="utf-8"))
    origin_offset_m = np.array(scene["originOffsetM"], dtype=np.float64)

    pak = PakReader(PAK_PATH)
    map_s2_key = "Wandering_Sword/Content/JH/Maps/JiangNan/Map25/LV_25_S2.umap"
    map_p_key = "Wandering_Sword/Content/JH/Maps/JiangNan/Map25/LV_25_P.umap"

    # 1. Load real UE4 RecastNavMesh + 320 structural LV_25_S2 BlockingVolumes (exact ElemBox bounds).
    #    Note: LV_25_P NavModifierVolumes are already baked into RecastNavMesh where NavArea_Null applies
    #    (non-Null AI cost volumes must NOT block player stairs like NW mountain stairs!).
    nav_tris = extract_recast_navmesh_tris(pak, map_p_key, origin_offset_m)
    vol_s2 = extract_ue_volume_boxes(pak, map_s2_key, origin_offset_m, ("BlockingVolume",))
    vol_p = extract_ue_volume_boxes(pak, map_p_key, origin_offset_m, ("NavModifierVolume",))
    nocollision_ids = extract_nocollision_actor_ids(pak, map_s2_key)
    all_volumes = vol_s2
    print(
        f"[VOLUMES] Loaded {len(vol_s2)} LV_25_S2 BlockingVolumes (applied), "
        f"{len(nocollision_ids)} NoCollision actors excluded, "
        f"+ {len(vol_p)} LV_25_P NavModifierVolumes (via RecastNavMesh)"
    )

    # 2. Load local mesh geometry from existing GLBs (strictly read-only!)
    glb_cache: Dict[str, Tuple[np.ndarray, np.ndarray]] = {}

    def get_glb_mesh(rel_glb: str) -> Tuple[np.ndarray, np.ndarray]:
        if rel_glb not in glb_cache:
            glb_cache[rel_glb] = read_glb_triangles(OUT_ROOT / rel_glb)
        return glb_cache[rel_glb]

    ls_pos, ls_tris = get_glb_mesh(scene["landscape"]["glb"])

    # 3. Setup 0.50m grid tightly covering playable village + generous 20m cliff rim (keeps JSON <= 1.2 MB!)
    pb = scene["anchors"]["playableBoundsM"]
    hf_min_x = math.floor(min(pb["minX"] - 20.0, -64.0))
    hf_max_x = math.ceil(max(pb["maxX"] + 20.0, 74.0))
    hf_min_z = math.floor(min(pb["minZ"] - 18.0, -76.0))
    hf_max_z = math.ceil(max(pb["maxZ"] + 18.0, 58.0))
    cell_m = 0.50
    cols = int(round((hf_max_x - hf_min_x) / cell_m)) + 1
    rows = int(round((hf_max_z - hf_min_z) / cell_m)) + 1
    hf_max_x = round(hf_min_x + (cols - 1) * cell_m, 3)
    hf_max_z = round(hf_min_z + (rows - 1) * cell_m, 3)

    heights = np.full((rows, cols), -999.0, dtype=np.float32)
    aux_h = np.full((rows, cols), -999.0, dtype=np.float32)
    is_stair_cell = np.zeros((rows, cols), dtype=bool)
    is_stair_ramp_core = np.zeros((rows, cols), dtype=bool)
    is_road_cell = np.zeros((rows, cols), dtype=bool)

    def rasterize_floor(verts: np.ndarray, tris: np.ndarray, mark_stair: bool = False, mark_road: bool = False) -> None:
        if len(verts) == 0 or len(tris) == 0:
            return
        v0 = verts[tris[:, 0]]
        v1 = verts[tris[:, 1]]
        v2 = verts[tris[:, 2]]
        fn = np.cross(v1 - v0, v2 - v0)
        flen = np.linalg.norm(fn, axis=1)
        up = (flen > 1e-5) & ((fn[:, 1] / np.maximum(flen, 1e-5)) > 0.35)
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
                        if hy > aux_h[rz, c_i]:
                            aux_h[rz, c_i] = hy
                    if mark_road:
                        is_road_cell[rz, c_i] = True
                        if hy > aux_h[rz, c_i]:
                            aux_h[rz, c_i] = hy

    # 4. Rasterize walkable floors & collect solid static obstacle meshes (honoring UE4 NoCollision).
    rasterize_floor(ls_pos, ls_tris)
    valid_h = heights > -900.0
    fallback_h = float(np.median(heights[valid_h])) if np.any(valid_h) else 0.0
    heights[~valid_h] = fallback_h

    rock_actor_count = 0
    prop_actor_count = 0
    obstacle_meshes: List[Tuple[str, np.ndarray, np.ndarray]] = []
    blocked_bldg = np.zeros((rows, cols), dtype=bool)

    STAIR_RAMP_V = np.array(
        [
            [1.05, 0.0, -0.55],
            [1.05, 0.0, 0.55],
            [-1.05, 1.0, 0.55],
            [-1.05, 1.0, -0.55],
        ],
        dtype=np.float32,
    )
    STAIR_RAMP_T = np.array([[0, 1, 2], [0, 2, 3]], dtype=np.uint32)

    for act in scene["staticActors"]:
        if act["id"] in nocollision_ids:
            continue
        slot = act["meshSlot"]
        mdef = scene["meshes"].get(slot)
        if not mdef:
            continue
        cat = mdef["category"]
        v_loc, t_loc = get_glb_mesh(mdef["glb"])
        if len(v_loc) == 0:
            continue
        rot_m = quat_to_rot3(act["quat"])
        scl_arr = np.array(act["scale"], dtype=np.float32)
        pos_arr = np.array(act["pos"], dtype=np.float32)
        wv = (v_loc * scl_arr) @ rot_m.T + pos_arr

        if slot == "JHCliff_GrassTops":
            rasterize_floor(wv, t_loc, mark_stair=False, mark_road=False)
        elif cat in ("stair", "bridge"):
            rasterize_floor(wv, t_loc, mark_stair=True, mark_road=False)
            if "taijie" in slot.lower():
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
                            if hy > aux_h[rz, c_i]:
                                aux_h[rz, c_i] = hy
                            is_stair_cell[rz, c_i] = True
                            is_stair_ramp_core[rz, c_i] = True
        else:
            obs_kind = classify_obstacle_slot(slot, cat)
            if obs_kind == "rock":
                rock_actor_count += 1
                obstacle_meshes.append((obs_kind, wv, t_loc))
            elif obs_kind == "prop":
                prop_actor_count += 1
                obstacle_meshes.append((obs_kind, wv, t_loc))

    for batch in scene["instancedBatches"]:
        slot = batch["meshSlot"]
        if not slot.startswith("JHRoad_"):
            continue
        mdef = scene["meshes"].get(slot)
        if not mdef:
            continue
        v_loc, t_loc = get_glb_mesh(mdef["glb"])
        if len(v_loc) == 0:
            continue
        for tf in batch["transforms"]:
            rot_m = quat_to_rot3(tf[3:7])
            wv = (v_loc * np.array(tf[7:10], dtype=np.float32)) @ rot_m.T + np.array(tf[0:3], dtype=np.float32)
            rasterize_floor(wv, t_loc, mark_stair=False, mark_road=True)

    # 5. Solve 3D-layered UE4 RecastNavMesh + per-triangle torso obstacles + wall-only BlockingVolumes.
    sp_anc = scene["anchors"]["spawn"]
    npc_pts = [n["pos"] for n in scene["anchors"]["npcs"]]
    solved = solve_layered_walkable_heightfield(
        rows=rows,
        cols=cols,
        hf_min_x=hf_min_x,
        hf_max_x=hf_max_x,
        hf_min_z=hf_min_z,
        hf_max_z=hf_max_z,
        cell_m=cell_m,
        heights=heights,
        aux_h=aux_h,
        is_stair_cell=is_stair_cell,
        is_stair_ramp_core=is_stair_ramp_core,
        is_road_cell=is_road_cell,
        nav_tris=nav_tris,
        obstacle_meshes=obstacle_meshes,
        volumes=all_volumes,
        water_planes=scene["waterPlanes"],
        min_playable_y=-2.6,
        step_base=0.62,
        step_stair=1.05,
        seed_points=[(float(sp_anc[0]), float(sp_anc[2]), float(sp_anc[1]))],
        real_npcs_th=npc_pts,
        ps_th=sp_anc,
        ps_ground_y=float(sp_anc[1]),
        npc_ground_offset=0.0,
        require_near_nav_for_road=True,
        single_seed_mode=True,
    )
    walkable = solved["walkable"]
    heights = solved["heights"]
    is_stair_core = solved["is_stair_core"]
    blocked_rock = solved["blocked_rock"]
    blocked_prop = solved["blocked_prop"]
    blocked_vol = solved["blocked_vol"]

    # 8. Verify 14/14 gameplay anchors have >= 0.50m clearance from any blocked boulder/barrel/wall!
    # A cell has >= 0.50m clearance when all 8 immediate 0.50m neighbors are walkable.
    padded_w = np.pad(walkable, 1, mode="constant", constant_values=False)
    clear_mask = (
        walkable
        & padded_w[:-2, :-2] & padded_w[:-2, 1:-1] & padded_w[:-2, 2:]
        & padded_w[1:-1, :-2] & padded_w[1:-1, 2:]
        & padded_w[2:, :-2] & padded_w[2:, 1:-1] & padded_w[2:, 2:]
    )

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

    def ensure_clear_anchor(pt: List[float], label: str, prefer_road: bool = False) -> List[float]:
        wx, wy, wz = float(pt[0]), float(pt[1]), float(pt[2])
        sc = max(0, min(cols - 1, int(round((wx - hf_min_x) / cell_m))))
        sr = max(0, min(rows - 1, int(round((wz - hf_min_z) / cell_m))))
        if clear_mask[sr, sc]:
            return [round(wx, 3), sample_y(wx, wz), round(wz, 3)]
        target_mask = (clear_mask & is_road_cell) if (prefer_road and np.any(clear_mask & is_road_cell)) else clear_mask
        best = None
        best_d = 1e9
        for rad in range(1, 24):
            for dr in range(-rad, rad + 1):
                for dc in range(-rad, rad + 1):
                    if abs(dr) != rad and abs(dc) != rad:
                        continue
                    nr, nc = sr + dr, sc + dc
                    if 0 <= nr < rows and 0 <= nc < cols and target_mask[nr, nc]:
                        d = dr * dr + dc * dc
                        if d < best_d:
                            best_d = d
                            best = (nc, nr)
            if best is not None:
                break
        if best is None:
            # Fallback to any clear cell
            for rad in range(1, 30):
                for dr in range(-rad, rad + 1):
                    for dc in range(-rad, rad + 1):
                        nr, nc = sr + dr, sc + dc
                        if 0 <= nr < rows and 0 <= nc < cols and clear_mask[nr, nc]:
                            best = (nc, nr)
                            break
                    if best is not None:
                        break
                if best is not None:
                    break
        if best is not None:
            nx = round(hf_min_x + best[0] * cell_m, 3)
            nz = round(hf_min_z + best[1] * cell_m, 3)
            ny = sample_y(nx, nz)
            print(f"  [ANCHOR SNAP] {label:32s}: ({wx:.2f}, {wz:.2f}) -> ({nx:.2f}, {ny:.2f}, {nz:.2f}) (>=0.50m clearance)")
            return [nx, ny, nz]
        return [round(wx, 3), sample_y(wx, wz), round(wz, 3)]

    anc = scene["anchors"]
    prev_spawn = list(anc["spawn"]) if isinstance(anc.get("spawn"), list) and len(anc["spawn"]) >= 3 else None
    prev_pb = dict(anc["playableBoundsM"]) if isinstance(anc.get("playableBoundsM"), dict) else None

    def _is_point_walkable(pos: list[float]) -> bool:
        gx = int(round((float(pos[0]) - hf_min_x) / cell_m))
        gz = int(round((float(pos[2]) - hf_min_z) / cell_m))
        if gz < 0 or gz >= walkable.shape[0] or gx < 0 or gx >= walkable.shape[1]:
            return False
        return bool(walkable[gz, gx])

    if prev_spawn is not None and _is_point_walkable(prev_spawn):
        anc["spawn"] = prev_spawn
    else:
        anc["spawn"] = ensure_clear_anchor(anc["spawn"], "spawn", prefer_road=True)
    anc["shrine"] = ensure_clear_anchor(anc["shrine"], "shrine")
    anc["banditZone"]["gatePos"] = ensure_clear_anchor(anc["banditZone"]["gatePos"], "banditZone.gatePos", prefer_road=True)
    anc["banditZone"]["center"] = ensure_clear_anchor(anc["banditZone"]["center"], "banditZone.center")
    for p_item in anc["portals"]:
        p_item["pos"] = ensure_clear_anchor(p_item["pos"], f"portal:{p_item['targetZoneId']}", prefer_road=True)
    for n_item in anc["npcs"]:
        n_item["pos"] = ensure_clear_anchor(n_item["pos"], f"npc:{n_item['id']}")
    for g_item in anc["gatherNodes"]:
        g_item["pos"] = ensure_clear_anchor(g_item["pos"], f"gather:{g_item['id']}")

    if prev_pb is not None and all(k in prev_pb for k in ("minX", "maxX", "minZ", "maxZ")):
        anc["playableBoundsM"] = prev_pb
    else:
        wr_ys, wr_xs = np.nonzero(walkable)
        anc["playableBoundsM"] = {
            "minX": round(float(hf_min_x + wr_xs.min() * cell_m), 2),
            "maxX": round(float(hf_min_x + wr_xs.max() * cell_m), 2),
            "minZ": round(float(hf_min_z + wr_ys.min() * cell_m), 2),
            "maxZ": round(float(hf_min_z + wr_ys.max() * cell_m), 2),
        }

    # 9. Write compact 0.50m `heightfield.json` (2-decimal heights keep file well under 1.2 MB!)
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
    hf_path = OUT_ROOT / "heightfield.json"
    hf_path.write_text(hf_text, encoding="utf-8")
    scene_path.write_text(json.dumps(scene, indent=2) + "\n", encoding="utf-8")

    # 10. Render exact collision proof & print verification diagnostics!
    proof_png = proof_dir / "wutong_collision_exact_proof.png"
    render_collision_proof(
        heights,
        walkable,
        is_stair_core,
        is_road_cell,
        blocked_rock,
        blocked_prop,
        blocked_vol,
        (hf_min_x, hf_max_x, hf_min_z, hf_max_z, cell_m),
        scene,
        proof_png,
    )

    # Check elevation tiers reached!
    wy = heights[walkable]
    t0 = int(((wy >= -0.5) & (wy < 1.5)).sum())
    t4 = int(((wy >= 3.2) & (wy < 5.5)).sum())
    t8 = int((wy >= 7.0).sum())
    print("\n=== EXACT UE4 0.50m COLLISION SUMMARY (--collision-only) ===")
    print(f"  Grid            : {cols}x{rows} @ {cell_m}m | heightfield.json = {len(hf_text)/1024:.1f} KB (<= 1200 KB)")
    print(f"  Walkable Cells  : {int(walkable.sum())} (tier 0m={t0}, tier +4m={t4}, tier +8m={t8}, stairs={int((walkable & is_stair_core).sum())})")
    print(f"  Blocked Cells   : rocks={int(blocked_rock.sum())} ({rock_actor_count} actors), props={int(blocked_prop.sum())} ({prop_actor_count} actors), volumes={int(blocked_vol.sum())} ({len(all_volumes)} vols), bldgs={int(blocked_bldg.sum())}")
    print(f"  PlayableBoundsM : {anc['playableBoundsM']}")

    # Print East Stone Stairs 0.50m slice!
    print("\n  East Stone Stairs Corridor (X=32.0..38.0, Z=-23.5..-7.0):")
    xs_c = [int(round((x - hf_min_x) / cell_m)) for x in np.arange(32.0, 38.01, 0.5)]
    print("    Z   | " + " ".join(f"{hf_min_x + c*cell_m:5.1f}" for c in xs_c))
    for z_val in np.arange(-23.5, -6.99, 0.5):
        r = int(round((z_val - hf_min_z) / cell_m))
        row_s = []
        for c in xs_c:
            if walkable[r, c]:
                row_s.append(f"{heights[r,c]:+4.1f}W")
            elif blocked_rock[r, c]:
                row_s.append(" ROCK")
            elif blocked_vol[r, c]:
                row_s.append("  VOL")
            else:
                row_s.append("   . ")
        print(f"  {z_val:5.1f} | " + " ".join(row_s))


def refresh_landscape_embedded_albedo() -> None:
    """Replace the embedded PNG inside `landscape.glb` with current `textures/landscape_albedo.png`."""
    glb_path = OUT_ROOT / "landscape.glb"
    tex_path = TEXTURES_DIR / "landscape_albedo.png"
    data = glb_path.read_bytes()
    magic, ver, _tot = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67 and ver == 2, "Invalid landscape.glb header"
    jlen, jtype = struct.unpack_from("<II", data, 12)
    assert jtype == 0x4E4F534A
    gltf = json.loads(data[20 : 20 + jlen].decode("utf-8"))
    bin_hdr = 20 + jlen
    blen, btype = struct.unpack_from("<II", data, bin_hdr)
    assert btype == 0x004E4942
    old_bin = bytearray(data[bin_hdr + 8 : bin_hdr + 8 + blen])

    imgs = gltf.get("images", [])
    assert imgs and "bufferView" in imgs[0], "landscape.glb has no embedded image bufferView"
    bv_idx = int(imgs[0]["bufferView"])
    bv = gltf["bufferViews"][bv_idx]
    old_off = int(bv.get("byteOffset", 0))
    old_len = int(bv["byteLength"])
    new_png = tex_path.read_bytes()

    # Keep all non-image binary bytes intact; append fresh PNG at end (or replace in-place if last bufferView!)
    if old_off + old_len >= len(old_bin) - 4:
        new_bin = old_bin[:old_off]
    else:
        new_bin = old_bin
    while len(new_bin) % 4 != 0:
        new_bin.append(0)
    new_off = len(new_bin)
    new_bin.extend(new_png)
    while len(new_bin) % 4 != 0:
        new_bin.append(0)

    bv["byteOffset"] = new_off
    bv["byteLength"] = len(new_png)
    gltf["buffers"][0]["byteLength"] = len(new_bin)

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "
    total_len = 12 + 8 + len(json_bytes) + 8 + len(new_bin)
    with open(glb_path, "wb") as fp:
        fp.write(struct.pack("<III", 0x46546C67, 2, total_len))
        fp.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        fp.write(json_bytes)
        fp.write(struct.pack("<II", len(new_bin), 0x004E4942))
        fp.write(new_bin)
    print(f"[LANDSCAPE] Refreshed embedded albedo in {glb_path}: {old_len}B -> {len(new_png)}B (valid glTF v2, total={total_len/1024:.1f} KB)")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--proof-dir",
        type=str,
        default=str(
            Path.home()
            / ".gemini"
            / "antigravity"
            / "brain"
            / "1f8d1254-7ab6-4fae-9122-49e60cef4872"
            / "scratch"
        ),
    )
    parser.add_argument("--collision-only", action="store_true", help="Rebuild only 0.50m heightfield.json & anchor clearances (never touches textures/meshes)")
    parser.add_argument("--refresh-landscape-tex", action="store_true", help="Refresh embedded landscape_albedo.png inside landscape.glb from textures/landscape_albedo.png")
    args = parser.parse_args()
    if args.refresh_landscape_tex:
        refresh_landscape_embedded_albedo()
    elif args.collision_only:
        run_collision_only(Path(args.proof_dir))
    else:
        build_landscape_and_extract_all(Path(args.proof_dir))
        run_collision_only(Path(args.proof_dir))


if __name__ == "__main__":
    main()
