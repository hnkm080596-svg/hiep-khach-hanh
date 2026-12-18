"""Restore original Co Long Than Vu (vo_mon_nam_ba026.glb) textures and hair crown.

Reads strictly read-only source PBR textures (`_pbr_maps/ba026/ba026_clotha/albedo.png`,
`ba026_clothb/albedo.png`) and the original `ba026_headdress_LOD` crown mesh from
`tools/wuxia-sprite-pipeline/work/glb/wave1_hd30/ba026_idle.glb`, strips the
custom bamboo hat (`hkh_bamboo_hat`), restores un-recolored Than Vu robe/vest/sash
textures, aligns `ba026_headdress.001` in exact Bip001 Head bind space, and
repacks `public/assets/ws3d/actors/vo_mon_nam_ba026.glb` + `manifest.json`.
"""

from __future__ import annotations

import io
import json
import struct
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
ACTORS_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "actors"
TARGET_GLB = ACTORS_DIR / "vo_mon_nam_ba026.glb"
MANIFEST_JSON = ACTORS_DIR / "manifest.json"
SOURCE_IDLE_GLB = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work" / "glb" / "wave1_hd30" / "ba026_idle.glb"
PBR_BA026_DIR = REPO_ROOT / "tools" / "wuxia-sprite-pipeline" / "work" / "_pbr_maps" / "ba026"

COMP_DTYPES: dict[int, Any] = {
    5120: np.int8,
    5121: np.uint8,
    5122: np.int16,
    5123: np.uint16,
    5125: np.uint32,
    5126: np.float32,
}
TYPE_DIMS: dict[str, int] = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def read_glb(path: Path) -> tuple[dict[str, Any], bytes]:
    data = path.read_bytes()
    if len(data) < 28 or data[:4] != b"glTF":
        raise RuntimeError(f"Invalid GLB: {path}")
    jlen = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20 : 20 + jlen].decode("utf-8"))
    blen = struct.unpack_from("<I", data, 20 + jlen)[0]
    bin_buf = data[28 + jlen : 28 + jlen + blen]
    return gltf, bin_buf


def read_accessor(gltf: dict[str, Any], bin_buf: bytes, acc_idx: int) -> np.ndarray:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    off = int(bv.get("byteOffset", 0)) + int(acc.get("byteOffset", 0))
    dt = COMP_DTYPES[int(acc["componentType"])]
    dim = TYPE_DIMS[str(acc["type"])]
    cnt = int(acc["count"])
    stride = bv.get("byteStride")
    if stride and int(stride) != dim * np.dtype(dt).itemsize:
        out = np.zeros((cnt, dim), dtype=dt)
        for i in range(cnt):
            out[i] = np.frombuffer(bin_buf, dtype=dt, count=dim, offset=off + i * int(stride))
        return out
    arr = np.frombuffer(bin_buf, dtype=dt, count=cnt * dim, offset=off)
    return arr.reshape((cnt, dim)) if dim > 1 else arr.copy()


def write_glb(path: Path, gltf: dict[str, Any], bin_buf: bytearray) -> int:
    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)
    gltf["buffers"][0]["byteLength"] = len(bin_buf)
    jbytes = bytearray(json.dumps(gltf, ensure_ascii=True, separators=(",", ":")).encode("utf-8"))
    while len(jbytes) % 4 != 0:
        jbytes.append(0x20)
    total_len = 12 + 8 + len(jbytes) + 8 + len(bin_buf)
    out = bytearray()
    out += struct.pack("<4sII", b"glTF", 2, total_len)
    out += struct.pack("<II", len(jbytes), 0x4E4F534A)
    out += jbytes
    out += struct.pack("<II", len(bin_buf), 0x004E4942)
    out += bin_buf
    path.write_bytes(out)
    return len(out)


def encode_image_512(src_path: Path, is_png_alpha: bool) -> tuple[bytes, str]:
    img = Image.open(src_path).convert("RGBA")
    if img.size != (512, 512):
        img = img.resize((512, 512), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    if is_png_alpha:
        img.save(buf, format="PNG", optimize=True)
        return buf.getvalue(), "image/png"
    img.convert("RGB").save(buf, format="JPEG", quality=86, optimize=True)
    return buf.getvalue(), "image/jpeg"


def extract_aligned_headdress(
    tg: dict[str, Any], tb: bytes, sg: dict[str, Any], sb: bytes
) -> dict[str, np.ndarray]:
    tskin = tg["skins"][0]
    t_name_to_ji = {tg["nodes"][ni].get("name", ""): i for i, ni in enumerate(tskin["joints"])}
    tibms = np.transpose(read_accessor(tg, tb, tskin["inverseBindMatrices"]).reshape(-1, 4, 4), (0, 2, 1))
    thead_ji = t_name_to_ji["Bip001 Head"]

    hnode = next(
        n
        for n in sg["nodes"]
        if "mesh" in n and "ba026_headdress_lod" in n.get("name", "").lower()
    )
    sskin = sg["skins"][hnode["skin"]]
    sibms = np.transpose(read_accessor(sg, sb, sskin["inverseBindMatrices"]).reshape(-1, 4, 4), (0, 2, 1))
    s_name_to_ji = {sg["nodes"][ni].get("name", ""): i for i, ni in enumerate(sskin["joints"])}
    shead_ji = s_name_to_ji["Bip001 Head"]

    xform = np.linalg.inv(tibms[thead_ji]) @ sibms[shead_ji]
    rot3 = xform[:3, :3]
    if float(np.linalg.det(rot3)) <= 0.0:
        raise RuntimeError("Unexpected negative determinant aligning headdress transform")
    nrm_mat = np.linalg.inv(rot3).T

    pr = sg["meshes"][hnode["mesh"]]["primitives"][0]
    pos_raw = read_accessor(sg, sb, pr["attributes"]["POSITION"]).astype(np.float64)
    nrm_raw = read_accessor(sg, sb, pr["attributes"]["NORMAL"]).astype(np.float64)
    uv_raw = read_accessor(sg, sb, pr["attributes"]["TEXCOORD_0"]).astype(np.float32)
    j0_raw = read_accessor(sg, sb, pr["attributes"]["JOINTS_0"]).astype(np.int64)
    w0_raw = read_accessor(sg, sb, pr["attributes"]["WEIGHTS_0"]).astype(np.float32)
    idx_raw = read_accessor(sg, sb, pr["indices"]).astype(np.uint16)

    p4 = np.hstack([pos_raw, np.ones((len(pos_raw), 1), dtype=np.float64)])
    pos_out = (xform @ p4.T).T[:, :3].astype(np.float32)
    nrm_out = (nrm_mat @ nrm_raw.T).T
    nrm_len = np.maximum(1e-7, np.linalg.norm(nrm_out, axis=1, keepdims=True))
    nrm_out = (nrm_out / nrm_len).astype(np.float32)

    s_ji_to_t_ji = {}
    for ji, ni in enumerate(sskin["joints"]):
        bname = sg["nodes"][ni].get("name", "")
        s_ji_to_t_ji[ji] = t_name_to_ji.get(bname, thead_ji)

    j0_out = np.zeros_like(j0_raw, dtype=np.uint8)
    for row_i in range(len(j0_raw)):
        for col_i in range(4):
            w_val = float(w0_raw[row_i, col_i])
            if w_val > 0.0:
                tji = s_ji_to_t_ji.get(int(j0_raw[row_i, col_i]), thead_ji)
                if tji >= 256:
                    raise RuntimeError(f"Target joint index {tji} exceeds uint8 JOINTS_0")
                j0_out[row_i, col_i] = tji
            else:
                j0_out[row_i, col_i] = thead_ji

    # Normalize weights cleanly
    w_sum = np.sum(w0_raw, axis=1, keepdims=True)
    w0_out = np.where(w_sum > 1e-6, w0_raw / np.maximum(w_sum, 1e-6), np.array([[1.0, 0.0, 0.0, 0.0]], dtype=np.float32))

    return {
        "POSITION": pos_out,
        "NORMAL": nrm_out,
        "TEXCOORD_0": uv_raw,
        "JOINTS_0": j0_out,
        "WEIGHTS_0": w0_out.astype(np.float32),
        "indices": idx_raw,
    }


def append_bytes_aligned(bin_buf: bytearray, payload: bytes) -> tuple[int, int]:
    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)
    off = len(bin_buf)
    bin_buf.extend(payload)
    return off, len(payload)


def rebuild_than_vu_glb() -> tuple[int, int]:
    tg, tb = read_glb(TARGET_GLB)
    sg, sb = read_glb(SOURCE_IDLE_GLB)

    clotha_bytes, clotha_mime = encode_image_512(PBR_BA026_DIR / "ba026_clotha" / "albedo.png", True)
    clothb_bytes, clothb_mime = encode_image_512(PBR_BA026_DIR / "ba026_clothb" / "albedo.png", False)
    headdress_geo = extract_aligned_headdress(tg, tb, sg, sb)

    hat_mat_idx = next(i for i, m in enumerate(tg["materials"]) if m.get("name") == "hkh_bamboo_hat")
    clotha_mat_idx = next(i for i, m in enumerate(tg["materials"]) if m.get("name") == "ba026_clotha.001")
    clotha_tex_idx = tg["materials"][clotha_mat_idx]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    clotha_img_idx = tg["textures"][clotha_tex_idx]["source"]
    clothb_mat_idx = next(i for i, m in enumerate(tg["materials"]) if m.get("name") == "ba026_clothb.001")
    clothb_img_idx = tg["textures"][tg["materials"][clothb_mat_idx]["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]

    # Reuse the hat material slot cleanly as authentic ba026_headdress.001 referencing original clotha.
    tg["materials"][hat_mat_idx] = {
        "name": "ba026_headdress.001",
        "alphaMode": "MASK",
        "alphaCutoff": 0.42,
        "doubleSided": True,
        "pbrMetallicRoughness": {
            "baseColorTexture": {"index": clotha_tex_idx},
            "metallicFactor": 0,
            "roughnessFactor": 0.82,
        },
    }

    body_mesh = next(m for m in tg["meshes"] if "vo_mon_nam_ba026" in m.get("name", ""))
    body_mesh["primitives"] = [pr for pr in body_mesh["primitives"] if pr.get("material") != hat_mat_idx]

    # Collect referenced bufferViews AFTER removing bamboo hat primitive, then repack cleanly.
    used_bvs: set[int] = set()
    for acc in tg["accessors"]:
        if "bufferView" in acc:
            used_bvs.add(int(acc["bufferView"]))
    # Note: we check which images/bufferViews belong to existing materials.
    old_hat_img_idx = 1
    tg["images"][clotha_img_idx]["mimeType"] = clotha_mime
    tg["images"][clothb_img_idx]["mimeType"] = clothb_mime

    new_buf = bytearray()
    bv_remap: dict[int, int] = {}
    new_bvs: list[dict[str, Any]] = []

    def copy_bv(old_idx: int) -> int:
        if old_idx in bv_remap:
            return bv_remap[old_idx]
        old_bv = tg["bufferViews"][old_idx]
        old_off = int(old_bv.get("byteOffset", 0))
        old_len = int(old_bv["byteLength"])
        chunk = tb[old_off : old_off + old_len]
        new_off, new_len = append_bytes_aligned(new_buf, chunk)
        cloned = dict(old_bv)
        cloned["buffer"] = 0
        cloned["byteOffset"] = new_off
        cloned["byteLength"] = new_len
        idx = len(new_bvs)
        new_bvs.append(cloned)
        bv_remap[old_idx] = idx
        return idx

    # Preserve accessor ordering & remap only referenced accessors' bufferViews.
    ref_accs: set[int] = set()
    for m in tg["meshes"]:
        for pr in m["primitives"]:
            if "indices" in pr:
                ref_accs.add(int(pr["indices"]))
            for ai in pr["attributes"].values():
                ref_accs.add(int(ai))
    for sk in tg.get("skins", []):
        if "inverseBindMatrices" in sk:
            ref_accs.add(int(sk["inverseBindMatrices"]))
    for an in tg.get("animations", []):
        for samp in an.get("samplers", []):
            ref_accs.add(int(samp["input"]))
            ref_accs.add(int(samp["output"]))

    for ai, acc in enumerate(tg["accessors"]):
        if ai in ref_accs:
            if "bufferView" in acc:
                acc["bufferView"] = copy_bv(int(acc["bufferView"]))
        else:
            acc.pop("bufferView", None)
            acc.pop("byteOffset", None)
            acc["count"] = 1

    for img_i, img_obj in enumerate(tg["images"]):
        if img_i == old_hat_img_idx:
            # Tiny 2x2 dummy placeholder so indices remain stable while 0 bamboo pixels exist.
            tiny = io.BytesIO()
            Image.new("RGB", (2, 2), (24, 24, 28)).save(tiny, format="JPEG", quality=80)
            off, ln = append_bytes_aligned(new_buf, tiny.getvalue())
            img_obj["name"] = "unused_slot_placeholder"
            img_obj["mimeType"] = "image/jpeg"
        elif img_i == clotha_img_idx:
            off, ln = append_bytes_aligned(new_buf, clotha_bytes)
        elif img_i == clothb_img_idx:
            off, ln = append_bytes_aligned(new_buf, clothb_bytes)
        else:
            old_bv_i = int(img_obj["bufferView"])
            old_bv = tg["bufferViews"][old_bv_i]
            old_off = int(old_bv.get("byteOffset", 0))
            chunk = tb[old_off : old_off + int(old_bv["byteLength"])]
            off, ln = append_bytes_aligned(new_buf, chunk)
        img_bv_idx = len(new_bvs)
        new_bvs.append({"buffer": 0, "byteOffset": off, "byteLength": ln})
        img_obj["bufferView"] = img_bv_idx

    def add_accessor(arr: np.ndarray, comp_type: int, acc_type: str, target: int, include_minmax: bool = False) -> int:
        raw = arr.tobytes(order="C")
        off, ln = append_bytes_aligned(new_buf, raw)
        bv_idx = len(new_bvs)
        new_bvs.append({"buffer": 0, "byteOffset": off, "byteLength": ln, "target": target})
        acc_obj: dict[str, Any] = {
            "bufferView": bv_idx,
            "componentType": comp_type,
            "count": int(len(arr)),
            "type": acc_type,
        }
        if include_minmax:
            acc_obj["min"] = [float(x) for x in arr.min(axis=0)]
            acc_obj["max"] = [float(x) for x in arr.max(axis=0)]
        acc_idx = len(tg["accessors"])
        tg["accessors"].append(acc_obj)
        return acc_idx

    headdress_prim = {
        "attributes": {
            "POSITION": add_accessor(headdress_geo["POSITION"], 5126, "VEC3", 34962, include_minmax=True),
            "NORMAL": add_accessor(headdress_geo["NORMAL"], 5126, "VEC3", 34962),
            "TEXCOORD_0": add_accessor(headdress_geo["TEXCOORD_0"], 5126, "VEC2", 34962),
            "JOINTS_0": add_accessor(headdress_geo["JOINTS_0"], 5121, "VEC4", 34962),
            "WEIGHTS_0": add_accessor(headdress_geo["WEIGHTS_0"], 5126, "VEC4", 34962),
        },
        "indices": add_accessor(headdress_geo["indices"], 5123, "SCALAR", 34963),
        "material": hat_mat_idx,
    }
    body_mesh["primitives"].append(headdress_prim)
    tg["bufferViews"] = new_bvs

    total_tris = 0
    for m in tg["meshes"]:
        for pr in m["primitives"]:
            total_tris += int(tg["accessors"][pr["indices"]]["count"]) // 3

    out_bytes = write_glb(TARGET_GLB, tg, new_buf)

    manifest = json.loads(MANIFEST_JSON.read_text(encoding="utf-8"))
    manifest["packs"]["vo_mon_nam_ba026"]["triCount"] = total_tris
    MANIFEST_JSON.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    return total_tris, out_bytes


if __name__ == "__main__":
    tris, size_bytes = rebuild_than_vu_glb()
    print(f"[RESTORE THAN VU] vo_mon_nam_ba026.glb -> tris={tris} size={size_bytes / 1024:.1f}KB")
    assert size_bytes <= 3 * 1024 * 1024, f"GLB exceeds 3MB limit: {size_bytes}"
    assert tris <= 6500, f"triCount exceeds 6500 limit: {tris}"
