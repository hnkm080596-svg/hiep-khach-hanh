"""Zero-Unity Co Long Modular Wardrobe Prototype Extractor.

Reads E:\\AS555\\Gu.Long.Fengyun.Lu.v20240329-GoldBerg\\AssetBundles\\character strictly
read-only via UnityPy, aligns SkinnedMesh vertices into vo_mon_nam_ba026.glb Bip001 space,
collapses secondary cloth/hair bone weights onto canonical 58 core Bip001 bones via prefab
Transform ancestry, embeds compact 256/512px textures, and exports 6 modular GLBs + manifest:
  public/assets/ws3d/modular/{hair_bb033,hair_ba007,hair_ba010,outfit_bb033,outfit_ba007,outfit_ba010}.glb
"""

from __future__ import annotations

import copy
import io
import json
import re
import struct
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

UNITYPY_SITE = r"E:\tutienidle\art-output\asset-vault-pilot-20261118\.runtime\python"
if UNITYPY_SITE not in sys.path:
    sys.path.insert(0, UNITYPY_SITE)

import UnityPy  # type: ignore  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[2]
BA026_GLB_PATH = REPO_ROOT / "public" / "assets" / "ws3d" / "actors" / "vo_mon_nam_ba026.glb"
DD001_GLB_PATH = REPO_ROOT / "public" / "assets" / "ws3d" / "actors" / "vo_mon_nu_dd001.glb"
CHAR_BUNDLE_PATH = Path(r"E:\AS555\Gu.Long.Fengyun.Lu.v20240329-GoldBerg\AssetBundles\character")
OUT_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "modular"

CORE_BONE_RE = re.compile(r"^Bip001($|\s+(Pelvis|Spine\d*|Neck|Head|L |R ))")
FMT_BYTES = {0: 4, 1: 2, 2: 1, 3: 1, 4: 2, 5: 2, 6: 1, 7: 2, 8: 4, 9: 2, 10: 4, 11: 4}
F_BONE_LH_TO_RH = np.diag([1.0, 1.0, -1.0, 1.0])


def quat_to_mat4(
    qx: float, qy: float, qz: float, qw: float, px: float, py: float, pz: float, sx: float, sy: float, sz: float
) -> np.ndarray:
    xx, yy, zz = qx * qx, qy * qy, qz * qz
    xy, xz, yz = qx * qy, qx * qz, qy * qz
    wx, wy, wz = qw * qx, qw * qy, qw * qz
    m = np.eye(4, dtype=np.float64)
    m[0, 0] = (1.0 - 2.0 * (yy + zz)) * sx
    m[0, 1] = (2.0 * (xy - wz)) * sy
    m[0, 2] = (2.0 * (xz + wy)) * sz
    m[1, 0] = (2.0 * (xy + wz)) * sx
    m[1, 1] = (1.0 - 2.0 * (xx + zz)) * sy
    m[1, 2] = (2.0 * (yz - wx)) * sz
    m[2, 0] = (2.0 * (xz - wy)) * sx
    m[2, 1] = (2.0 * (yz + wx)) * sy
    m[2, 2] = (1.0 - 2.0 * (xx + yy)) * sz
    m[0, 3], m[1, 3], m[2, 3] = px, py, pz
    return m


def mat3_to_quat_xyzw(r: np.ndarray) -> list[float]:
    tr = float(r[0, 0] + r[1, 1] + r[2, 2])
    if tr > 0.0:
        s = 2.0 * float(np.sqrt(tr + 1.0))
        qw = 0.25 * s
        qx = float(r[2, 1] - r[1, 2]) / s
        qy = float(r[0, 2] - r[2, 0]) / s
        qz = float(r[1, 0] - r[0, 1]) / s
    elif r[0, 0] > r[1, 1] and r[0, 0] > r[2, 2]:
        s = 2.0 * float(np.sqrt(max(1e-12, 1.0 + r[0, 0] - r[1, 1] - r[2, 2])))
        qw = float(r[2, 1] - r[1, 2]) / s
        qx = 0.25 * s
        qy = float(r[0, 1] + r[1, 0]) / s
        qz = float(r[0, 2] + r[2, 0]) / s
    elif r[1, 1] > r[2, 2]:
        s = 2.0 * float(np.sqrt(max(1e-12, 1.0 + r[1, 1] - r[0, 0] - r[2, 2])))
        qw = float(r[0, 2] - r[2, 0]) / s
        qx = float(r[0, 1] + r[1, 0]) / s
        qy = 0.25 * s
        qz = float(r[1, 2] + r[2, 1]) / s
    else:
        s = 2.0 * float(np.sqrt(max(1e-12, 1.0 + r[2, 2] - r[0, 0] - r[1, 1])))
        qw = float(r[1, 0] - r[0, 1]) / s
        qx = float(r[0, 2] + r[2, 0]) / s
        qy = float(r[1, 2] + r[2, 1]) / s
        qz = 0.25 * s
    q = np.array([qx, qy, qz, qw], dtype=np.float64)
    n = float(np.linalg.norm(q))
    if n > 1e-12:
        q /= n
    else:
        q = np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)
    return [float(x) for x in q]


def decompose_trs_gltf(mat4: np.ndarray) -> tuple[list[float], list[float], list[float]]:
    t = [float(mat4[0, 3]), float(mat4[1, 3]), float(mat4[2, 3])]
    c0, c1, c2 = mat4[:3, 0], mat4[:3, 1], mat4[:3, 2]
    sx = max(1e-6, float(np.linalg.norm(c0)))
    sy = max(1e-6, float(np.linalg.norm(c1)))
    sz = max(1e-6, float(np.linalg.norm(c2)))
    r = np.column_stack((c0 / sx, c1 / sy, c2 / sz))
    if float(np.linalg.det(r)) < 0.0:
        sx = -sx
        r[:, 0] = -r[:, 0]
    return t, mat3_to_quat_xyzw(r), [sx, sy, sz]

PART_SPECS: tuple[dict[str, Any], ...] = (
    # Male hairs (5 modular + default = 6)
    {
        "id": "hair_bb033",
        "slot": "hair",
        "gender": "male",
        "prefab": "bb033",
        "smrs": ("bb033_hair_cutout",),
        "texPx": 256,
        "alphaMask": True,
        "label": "Toc Vo Dang (bb033)",
    },
    {
        "id": "hair_ba007",
        "slot": "hair",
        "gender": "male",
        "prefab": "ba007",
        "smrs": ("ba007_hair_cutout_LOD",),
        "texPx": 256,
        "alphaMask": True,
        "label": "Toc Lanh Khoi (ba007)",
    },
    {
        "id": "hair_ba010",
        "slot": "hair",
        "gender": "male",
        "prefab": "ba010",
        "smrs": ("ba010_hair_cutout_LOD", "ba010_hair_green_cutout_LOD"),
        "texPx": 256,
        "alphaMask": True,
        "label": "Toc Thanh Ngoc (ba010)",
    },
    {
        "id": "hair_ba001",
        "slot": "hair",
        "gender": "male",
        "prefab": "ba001",
        "smrs": ("ba001_hair_LOD",),
        "texPx": 256,
        "alphaMask": True,
        "label": "Toc Truc Lam (ba001)",
    },
    {
        "id": "hair_ba018",
        "slot": "hair",
        "gender": "male",
        "prefab": "ba018",
        "smrs": ("ba018_hair_cutout_LOD",),
        "texPx": 256,
        "alphaMask": True,
        "label": "Toc Mac Vu (ba018)",
    },
    # Female hairs (5 modular + default = 6)
    {
        "id": "hair_da001",
        "slot": "hair",
        "gender": "female",
        "prefab": "da001",
        "smrs": ("da001_hair_LOD",),
        "texPx": 256,
        "alphaMask": True,
        "label": "Toc Van Tram (da001)",
    },
    {
        "id": "hair_da004",
        "slot": "hair",
        "gender": "female",
        "prefab": "da004",
        "smrs": ("da004_hair_cutout_LOD", "da004_hairdress_LOD"),
        "texPx": 256,
        "alphaMask": True,
        "label": "Toc Phuong Quan (da004)",
    },
    {
        "id": "hair_db016",
        "slot": "hair",
        "gender": "female",
        "prefab": "db016",
        "smrs": ("db016_hair_cutout",),
        "texPx": 256,
        "alphaMask": True,
        "label": "Toc Nguyet Hoan (db016)",
    },
    {
        "id": "hair_da002",
        "slot": "hair",
        "gender": "female",
        "prefab": "da002",
        "smrs": ("da002_hair_cutout_LOD",),
        "texPx": 256,
        "alphaMask": True,
        "label": "Toc Bach Tuyet (da002)",
    },
    {
        "id": "hair_db005",
        "slot": "hair",
        "gender": "female",
        "prefab": "db005",
        "smrs": ("db005_hair_cutout_lod",),
        "texPx": 256,
        "alphaMask": True,
        "label": "Toc Han Mai (db005)",
    },
    # Male outfits (9 modular + default ba026 = 10)
    {
        "id": "outfit_ba001",
        "slot": "outfit",
        "gender": "male",
        "prefab": "ba001",
        "smrs": ("ba001_cloth_LOD", "ba001_cloth_MC_LOD"),
        "texPx": 512,
        "alphaMask": False,
        "label": "Kiem Thuong Truc Lam (ba001)",
    },
    {
        "id": "outfit_ba004",
        "slot": "outfit",
        "gender": "male",
        "prefab": "ba004",
        "smrs": ("ba004_cloth_LOD",),
        "texPx": 512,
        "alphaMask": False,
        "label": "Kim Giap Ho Ve (ba004)",
    },
    {
        "id": "outfit_ba005",
        "slot": "outfit",
        "gender": "male",
        "prefab": "ba005",
        "smrs": ("ba005_cloth_LOD",),
        "texPx": 512,
        "alphaMask": False,
        "label": "Cam Y Lang Tu (ba005)",
    },
    {
        "id": "outfit_ba006",
        "slot": "outfit",
        "gender": "male",
        "prefab": "ba006",
        "smrs": ("ba006_cloth_LOD",),
        "texPx": 512,
        "alphaMask": False,
        "label": "Xich Tieu Ho Hiep (ba006)",
    },
    {
        "id": "outfit_ba007",
        "slot": "outfit",
        "gender": "male",
        "prefab": "ba007",
        "smrs": ("ba007_cloth_LOD",),
        "texPx": 512,
        "alphaMask": False,
        "label": "Huyen Y Hiep Khach (ba007)",
    },
    {
        "id": "outfit_ba010",
        "slot": "outfit",
        "gender": "male",
        "prefab": "ba010",
        "smrs": ("ba010_cloth_LOD",),
        "texPx": 512,
        "alphaMask": False,
        "label": "Thanh Y Phien Phien (ba010)",
    },
    {
        "id": "outfit_ba018",
        "slot": "outfit",
        "gender": "male",
        "prefab": "ba018",
        "smrs": ("ba018_cloth_a_LOD", "ba018_cloth_b_LOD"),
        "texPx": 512,
        "alphaMask": False,
        "label": "Mac Vu Phi Phong (ba018)",
    },
    {
        "id": "outfit_ba020",
        "slot": "outfit",
        "gender": "male",
        "prefab": "ba020",
        "smrs": ("ba020_cloth_a_LOD", "ba020_cloth_b_LOD"),
        "texPx": 512,
        "alphaMask": False,
        "label": "Luu Van Trang Sam (ba020)",
    },
    {
        "id": "outfit_bb033",
        "slot": "outfit",
        "gender": "male",
        "prefab": "bb033",
        "smrs": ("bb033_clotha", "bb033_skin", "bb033_scarf", "bb033_accessories"),
        "texPx": 512,
        "alphaMask": False,
        "label": "Dao Bao Vo Dang (bb033)",
    },
    # Female outfits (9 modular + default dd001 = 10)
    {
        "id": "outfit_da001",
        "slot": "outfit",
        "gender": "female",
        "prefab": "da001",
        "smrs": ("da001_cloth_LOD",),
        "texPx": 512,
        "alphaMask": False,
        "label": "Tu Ha Nghiem Trang (da001)",
    },
    {
        "id": "outfit_da002",
        "slot": "outfit",
        "gender": "female",
        "prefab": "da002",
        "smrs": ("da002_cloth_LOD",),
        "texPx": 512,
        "alphaMask": False,
        "label": "Bach Tuyet Phien Sam (da002)",
    },
    {
        "id": "outfit_da004",
        "slot": "outfit",
        "gender": "female",
        "prefab": "da004",
        "smrs": ("da004_cloth_LOD",),
        "texPx": 512,
        "alphaMask": False,
        "label": "Ngoc Nu Thanh Loan (da004)",
    },
    {
        "id": "outfit_da005",
        "slot": "outfit",
        "gender": "female",
        "prefab": "da005",
        "smrs": ("da005_cloth_LOD",),
        "texPx": 512,
        "alphaMask": False,
        "label": "Hong Tran Vo Khuc (da005)",
    },
    {
        "id": "outfit_da011",
        "slot": "outfit",
        "gender": "female",
        "prefab": "da011",
        "smrs": ("da011_cloth",),
        "texPx": 512,
        "alphaMask": False,
        "label": "Yen Vu Khinh Y (da011)",
    },
    {
        "id": "outfit_db005",
        "slot": "outfit",
        "gender": "female",
        "prefab": "db005",
        "smrs": ("db005_cloth_A",),
        "texPx": 512,
        "alphaMask": False,
        "label": "Han Mai Tuyet Y (db005)",
    },
    {
        "id": "outfit_db016",
        "slot": "outfit",
        "gender": "female",
        "prefab": "db016",
        "smrs": ("db016_cloth", "db016_neck"),
        "texPx": 512,
        "alphaMask": False,
        "label": "Minh Nguyet Nho Sam (db016)",
    },
    {
        "id": "outfit_db018",
        "slot": "outfit",
        "gender": "female",
        "prefab": "db018",
        "smrs": ("db018_clotha", "db018_clothb", "db018_skin"),
        "texPx": 512,
        "alphaMask": False,
        "label": "Tram Huong Cam Bao (db018)",
    },
    {
        "id": "outfit_dd005",
        "slot": "outfit",
        "gender": "female",
        "prefab": "dd005",
        "smrs": ("dd005_clothA", "dd005_clothB", "dd005_clothC", "dd005_skin"),
        "texPx": 512,
        "alphaMask": False,
        "label": "Huyen Vu Duyen Y (dd005)",
    },
)


def load_core_skeleton(glb_path: Path) -> tuple[list[dict[str, Any]], np.ndarray, list[str], dict[str, int]]:
    data = glb_path.read_bytes()
    jlen = struct.unpack_from("<I", data, 12)[0]
    g = json.loads(data[20 : 20 + jlen].decode("utf-8"))
    blen = struct.unpack_from("<I", data, 20 + jlen)[0]
    bin_buf = data[28 + jlen : 28 + jlen + blen]

    skin = g["skins"][0]
    acc = g["accessors"][skin["inverseBindMatrices"]]
    bv = g["bufferViews"][acc["bufferView"]]
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    ibms_col = np.frombuffer(bin_buf, dtype=np.float32, count=acc["count"] * 16, offset=off).reshape(-1, 4, 4)
    ibms_row = np.transpose(ibms_col, (0, 2, 1)).astype(np.float64)

    all_nodes = g["nodes"]
    orig_joint_nodes = skin["joints"]
    old_to_new_node: dict[int, int] = {}
    core_nodes: list[dict[str, Any]] = []
    core_ibms: list[np.ndarray] = []
    core_names: list[str] = []

    core_orig_set = {ni for ni in orig_joint_nodes if CORE_BONE_RE.match(all_nodes[ni].get("name", ""))}
    pelv_orig = next(ni for ni in core_orig_set if all_nodes[ni]["name"] == "Bip001 Pelvis")

    # Build BFS order starting at Bip001 Pelvis so joint parent indices are topological.
    ordered_orig: list[int] = []
    queue = [pelv_orig]
    while queue:
        cur = queue.pop(0)
        ordered_orig.append(cur)
        for ch in all_nodes[cur].get("children", []):
            if ch in core_orig_set and ch not in ordered_orig:
                queue.append(ch)

    ibm_by_orig_node = {orig_joint_nodes[i]: ibms_row[i] for i in range(len(orig_joint_nodes))}
    for new_i, orig_ni in enumerate(ordered_orig):
        old_to_new_node[orig_ni] = new_i

    for orig_ni in ordered_orig:
        nd = json.loads(json.dumps(all_nodes[orig_ni]))
        nd_children = [old_to_new_node[ch] for ch in nd.get("children", []) if ch in old_to_new_node]
        if nd_children:
            nd["children"] = nd_children
        else:
            nd.pop("children", None)
        core_nodes.append(nd)
        core_ibms.append(ibm_by_orig_node[orig_ni])
        core_names.append(nd["name"])

    name_to_core = {n: i for i, n in enumerate(core_names)}
    return core_nodes, np.asarray(core_ibms, dtype=np.float64), core_names, name_to_core


def walk_prefab_tree(pgo: Any) -> tuple[dict[int, int | None], dict[int, str], dict[str, Any], dict[int, Any]]:
    tr_ptr = next(c.component for c in pgo.m_Component if c.component.type.name == "Transform")
    parent_by_tr: dict[int, int | None] = {}
    go_by_tr: dict[int, str] = {}
    smrs_by_name: dict[str, Any] = {}
    tr_by_pid: dict[int, Any] = {}

    def walk(t_ptr: Any, par_pid: int | None = None, depth: int = 0) -> None:
        if depth > 25:
            return
        t = t_ptr.read()
        pid = t_ptr.path_id
        tr_by_pid[pid] = t
        parent_by_tr[pid] = par_pid
        go = t.m_GameObject.read()
        go_by_tr[pid] = go.m_Name
        for cc in go.m_Component:
            if cc.component.type.name == "SkinnedMeshRenderer":
                smrs_by_name[go.m_Name] = cc.component.read()
        for ch in t.m_Children:
            walk(ch, pid, depth + 1)

    walk(tr_ptr)
    return parent_by_tr, go_by_tr, smrs_by_name, tr_by_pid


def pick_albedo_texture(mat: Any, tex_px: int, is_cutout: bool) -> tuple[bytes, str, bool]:
    tex_by_prop: dict[str, Any] = {}
    fallback = None
    for prop_name, tex_env in mat.m_SavedProperties.m_TexEnvs:
        if not tex_env.m_Texture.path_id:
            continue
        t = tex_env.m_Texture.read()
        tex_by_prop[prop_name] = t
        tn = getattr(t, "m_Name", "").lower()
        if fallback is None and not any(k in tn for k in ("_n", "_normal", "_rgb", "_mask", "_m", "noise")):
            fallback = t
    tex_obj = tex_by_prop.get("_MainTex") or tex_by_prop.get("_BaseMap") or fallback
    if tex_obj is None:
        img = Image.new("RGBA", (32, 32), (180, 175, 165, 255))
    else:
        img = tex_obj.image.convert("RGBA")
    if img.width > tex_px or img.height > tex_px:
        img = img.resize((tex_px, tex_px), Image.Resampling.LANCZOS)
    alpha_arr = np.asarray(img)[:, :, 3]
    has_tex_alpha = bool(int(alpha_arr.min()) < 245 and float((alpha_arr < 128).mean()) > 0.005)
    use_alpha = bool(is_cutout or has_tex_alpha)
    buf = io.BytesIO()
    if use_alpha:
        img.save(buf, format="PNG", optimize=True)
        return buf.getvalue(), "image/png", True
    img.convert("RGB").save(buf, format="JPEG", quality=86, optimize=True)
    return buf.getvalue(), "image/jpeg", False


def compute_smr_align(
    smr: Any,
    core_ibms: np.ndarray,
    name_to_core: dict[str, int],
    go_by_tr: dict[int, str],
    m_align_fallback: np.ndarray | None,
) -> tuple[np.ndarray, Any, list[str]]:
    mesh = smr.m_Mesh.read()
    bones_names = [go_by_tr.get(bp.path_id, "") if bp.path_id else "" for bp in smr.m_Bones]
    anchor = next(
        (pref for pref in ("Bip001 Pelvis", "Bip001 Head", "Bip001 Spine2", "Bip001 Spine", "Bip001 Neck")
         if pref in bones_names and pref in name_to_core),
        None,
    )
    if anchor is None:
        anchor = next((bn for bn in bones_names if bn in name_to_core), None)
    m_align = m_align_fallback
    if anchor is not None:
        bi = bones_names.index(anchor)
        bp = mesh.m_BindPose[bi]
        u_ibm = np.array(
            [
                [bp.e00, bp.e01, bp.e02, bp.e03],
                [bp.e10, bp.e11, bp.e12, bp.e13],
                [bp.e20, bp.e21, bp.e22, bp.e23],
                [bp.e30, bp.e31, bp.e32, bp.e33],
            ],
            dtype=np.float64,
        )
        g_bind = np.linalg.inv(core_ibms[name_to_core[anchor]])
        m_align = g_bind @ F_BONE_LH_TO_RH @ u_ibm
    if m_align is None:
        raise RuntimeError(f"Unable to compute M_align for mesh {mesh.m_Name}")
    return m_align, mesh, bones_names


def decode_unity_mesh(
    smr: Any,
    core_ibms: np.ndarray,
    name_to_core: dict[str, int],
    go_by_tr: dict[int, str],
    pid_to_joint_idx: dict[int, int],
    joint_count: int,
    m_align_fallback: np.ndarray | None,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray, list[np.ndarray], np.ndarray]:
    m_align, mesh, bones_names = compute_smr_align(smr, core_ibms, name_to_core, go_by_tr, m_align_fallback)
    vd = mesh.m_VertexData
    vc = int(vd.m_VertexCount)
    raw = bytes(vd.m_DataSize)

    streams_len: dict[int, int] = {}
    for ch in vd.m_Channels:
        if ch.dimension == 0:
            continue
        end = int(ch.offset) + int(ch.dimension) * FMT_BYTES.get(int(ch.format), 4)
        streams_len[int(ch.stream)] = max(streams_len.get(int(ch.stream), 0), end)
    stream_layout: dict[int, tuple[int, int]] = {}
    off = 0
    for s in sorted(streams_len):
        off = (off + 15) & ~15
        stride = streams_len[s]
        stream_layout[s] = (off, stride)
        off += vc * stride

    def read_ch(ch_idx: int, want_dim: int | None = None) -> np.ndarray | None:
        ch = vd.m_Channels[ch_idx]
        if ch.dimension == 0:
            return None
        s_off, stride = stream_layout[int(ch.stream)]
        buf = raw[s_off : s_off + vc * stride]
        fmt = int(ch.format)
        dim = want_dim or int(ch.dimension)
        dt = {0: np.float32, 1: np.float16, 10: np.uint32, 2: np.uint8}.get(fmt)
        if dt is None:
            raise RuntimeError(f"Unsupported channel fmt {fmt} at ch {ch_idx}")
        el_size = np.dtype(dt).itemsize
        view = np.ndarray(shape=(vc, dim), dtype=dt, buffer=buf, offset=int(ch.offset), strides=(stride, el_size))
        return np.array(view)

    upos = read_ch(0, 3).astype(np.float64)
    unrm = read_ch(1, 3)
    unrm = np.zeros((vc, 3), dtype=np.float64) if unrm is None else unrm.astype(np.float64)
    uv_raw = read_ch(4, 2)
    uv = np.zeros((vc, 2), dtype=np.float32) if uv_raw is None else uv_raw.astype(np.float32)
    # Match ba026.glb & Three.js GLTFLoader PNG/JPG top-left origin cleanly.
    uv[:, 1] = 1.0 - uv[:, 1]

    # Preserve exact secondary cloth/hair joints while mapping core body/limb bones to master skeleton.
    smr_bone_to_joint: list[int] = []
    pelv_core = name_to_core["Bip001 Pelvis"]
    for bi, bp in enumerate(smr.m_Bones):
        if not bp.path_id:
            smr_bone_to_joint.append(pelv_core)
            continue
        cname = bones_names[bi]
        if cname in name_to_core:
            smr_bone_to_joint.append(name_to_core[cname])
        elif bp.path_id in pid_to_joint_idx:
            smr_bone_to_joint.append(pid_to_joint_idx[bp.path_id])
        else:
            smr_bone_to_joint.append(pelv_core)

    ch_w = vd.m_Channels[12]
    ch_i = vd.m_Channels[13]
    if 1 <= ch_w.dimension <= 4 and ch_w.dimension == ch_i.dimension:
        d = int(ch_w.dimension)
        raw_w = np.zeros((vc, 4), dtype=np.float64)
        raw_i = np.zeros((vc, 4), dtype=np.int64)
        raw_w[:, :d] = read_ch(12, d).astype(np.float64)
        raw_i[:, :d] = read_ch(13, d).astype(np.int64)
    elif ch_i.dimension == 1:
        raw_i_1 = read_ch(13, 1).astype(np.int64)
        raw_w = np.zeros((vc, 4), dtype=np.float64)
        raw_w[:, 0] = 1.0
        raw_i = np.zeros((vc, 4), dtype=np.int64)
        raw_i[:, 0] = raw_i_1[:, 0]
    else:
        raise RuntimeError(f"Unsupported skin channels in {mesh.m_Name}: w={ch_w.dimension} i={ch_i.dimension}")

    joints_dtype = np.uint16 if joint_count > 255 else np.uint8
    joints_out = np.zeros((vc, 4), dtype=joints_dtype)
    weights_out = np.zeros((vc, 4), dtype=np.uint8)
    nb = len(smr_bone_to_joint)
    for vi in range(vc):
        acc: dict[int, float] = {}
        for k in range(4):
            w = float(raw_w[vi, k])
            bi = int(raw_i[vi, k])
            if w <= 1e-6 or bi < 0 or bi >= nb:
                continue
            ji = smr_bone_to_joint[bi]
            acc[ji] = acc.get(ji, 0.0) + w
        if not acc:
            acc[pelv_core] = 1.0
        top = sorted(acc.items(), key=lambda kv: -kv[1])[:4]
        w_sum = sum(v for _, v in top)
        if w_sum <= 1e-8:
            top = [(pelv_core, 1.0)]
            w_sum = 1.0
        u8_ws = [int(round((v / w_sum) * 255.0)) for _, v in top]
        diff = 255 - sum(u8_ws)
        if u8_ws:
            u8_ws[0] = max(0, min(255, u8_ws[0] + diff))
        for k, (ji, _) in enumerate(top):
            joints_out[vi, k] = ji
            weights_out[vi, k] = u8_ws[k]

    pos_glb = ((m_align[:3, :3] @ upos.T).T + m_align[:3, 3]).astype(np.float32)
    nrm_mat = np.linalg.inv(m_align[:3, :3]).T
    nrm_glb = (nrm_mat @ unrm.T).T
    nrm_len = np.maximum(1e-8, np.linalg.norm(nrm_glb, axis=1, keepdims=True))
    nrm_glb = (nrm_glb / nrm_len).astype(np.float32)

    idx_raw = bytes(mesh.m_IndexBuffer)
    idx_dtype = np.uint32 if int(getattr(mesh, "m_IndexFormat", 0)) == 1 else np.uint16
    all_idx = np.frombuffer(idx_raw, dtype=idx_dtype)
    det_neg = np.linalg.det(m_align[:3, :3]) < 0
    sub_tris: list[np.ndarray] = []
    for sm in mesh.m_SubMeshes:
        el_b = np.dtype(idx_dtype).itemsize
        start_i = int(sm.firstByte) // el_b
        tris = all_idx[start_i : start_i + int(sm.indexCount)].reshape(-1, 3).copy()
        if det_neg:
            tris = tris[:, [0, 2, 1]]
        sub_tris.append(tris)

    return pos_glb, nrm_glb, uv, joints_out, weights_out, sub_tris, m_align


def export_part_glb(
    spec: dict[str, Any],
    env: Any,
    core_nodes: list[dict[str, Any]],
    core_ibms: np.ndarray,
    name_to_core: dict[str, int],
) -> dict[str, Any]:
    pname = spec["prefab"]
    pgo = next(o.read() for o in env.objects if o.type.name == "GameObject" and getattr(o.read(), "m_Name", "") == pname)
    parent_by_tr, go_by_tr, smrs_by_name, tr_by_pid = walk_prefab_tree(pgo)

    # First locate canonical prefab body alignment matrix from any SMR containing Pelvis/Head.
    m_align_prefab: np.ndarray | None = None
    for probe_name in spec["smrs"]:
        smr_probe = smrs_by_name.get(probe_name)
        if not smr_probe:
            continue
        mesh_p = smr_probe.m_Mesh.read()
        bones_p = [bp.read().m_GameObject.read().m_Name if bp.path_id else "" for bp in smr_probe.m_Bones]
        for pref in ("Bip001 Pelvis", "Bip001 Head", "Bip001 Spine2", "Bip001 Spine", "Bip001 Neck"):
            if pref in bones_p and pref in name_to_core:
                bp = mesh_p.m_BindPose[bones_p.index(pref)]
                u_ibm = np.array(
                    [
                        [bp.e00, bp.e01, bp.e02, bp.e03],
                        [bp.e10, bp.e11, bp.e12, bp.e13],
                        [bp.e20, bp.e21, bp.e22, bp.e23],
                        [bp.e30, bp.e31, bp.e32, bp.e33],
                    ],
                    dtype=np.float64,
                )
                m_align_prefab = np.linalg.inv(core_ibms[name_to_core[pref]]) @ F_BONE_LH_TO_RH @ u_ibm
                break
        if m_align_prefab is not None:
            break

    bin_buf = bytearray()
    bvs: list[dict[str, Any]] = []
    accs: list[dict[str, Any]] = []
    images: list[dict[str, Any]] = []
    textures: list[dict[str, Any]] = []
    materials: list[dict[str, Any]] = []
    primitives: list[dict[str, Any]] = []

    def add_bv(raw_bytes: bytes, target: int | None = None) -> int:
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        off = len(bin_buf)
        bin_buf.extend(raw_bytes)
        bv = {"buffer": 0, "byteOffset": off, "byteLength": len(raw_bytes)}
        if target is not None:
            bv["target"] = target
        bvs.append(bv)
        return len(bvs) - 1

    def add_acc(arr: np.ndarray, comp_type: int, acc_type: str, normalized: bool = False, target: int | None = None, bounds: bool = False) -> int:
        bv_i = add_bv(arr.tobytes(), target=target)
        obj: dict[str, Any] = {
            "bufferView": bv_i,
            "componentType": comp_type,
            "count": int(arr.shape[0]),
            "type": acc_type,
        }
        if normalized:
            obj["normalized"] = True
        if bounds:
            obj["min"] = [float(x) for x in arr.min(axis=0)]
            obj["max"] = [float(x) for x in arr.max(axis=0)]
        accs.append(obj)
        return len(accs) - 1

    # Build full core + secondary cloth/hair skeleton preserving Unity Transform ancestry.
    nodes = copy.deepcopy(core_nodes)
    g_nodes = [np.linalg.inv(core_ibms[i]) for i in range(len(core_nodes))]
    all_ibms = [np.array(m, dtype=np.float64) for m in core_ibms]
    pid_to_joint_idx: dict[int, int] = {}
    u_ibm_by_pid: dict[int, tuple[np.ndarray, np.ndarray]] = {}
    sec_chains: list[list[int]] = []

    for smr_name in spec["smrs"]:
        smr = smrs_by_name.get(smr_name)
        if not smr:
            raise RuntimeError(f"Missing SMR {smr_name} on prefab {pname}")
        m_align_smr, mesh_smr, bnames_smr = compute_smr_align(smr, core_ibms, name_to_core, go_by_tr, m_align_prefab)
        for bi, bp_ptr in enumerate(smr.m_Bones):
            if not bp_ptr.path_id:
                continue
            if bnames_smr[bi] in name_to_core:
                continue
            if bp_ptr.path_id not in u_ibm_by_pid and bi < len(mesh_smr.m_BindPose):
                bp_m = mesh_smr.m_BindPose[bi]
                u_ibm = np.array(
                    [
                        [bp_m.e00, bp_m.e01, bp_m.e02, bp_m.e03],
                        [bp_m.e10, bp_m.e11, bp_m.e12, bp_m.e13],
                        [bp_m.e20, bp_m.e21, bp_m.e22, bp_m.e23],
                        [bp_m.e30, bp_m.e31, bp_m.e32, bp_m.e33],
                    ],
                    dtype=np.float64,
                )
                u_ibm_by_pid[bp_ptr.path_id] = (m_align_smr, u_ibm)
            chain: list[int] = []
            cur: int | None = bp_ptr.path_id
            while cur is not None and go_by_tr.get(cur, "") not in name_to_core:
                chain.append(cur)
                cur = parent_by_tr.get(cur)
            if cur is not None and chain:
                sec_chains.append(list(reversed(chain)))

    used_node_names: dict[str, int] = {}
    for nd in nodes:
        nm = nd.get("name", "")
        if nm:
            used_node_names[nm] = used_node_names.get(nm, 0) + 1

    for chain in sec_chains:
        for tid in chain:
            if tid in pid_to_joint_idx:
                continue
            par_pid = parent_by_tr.get(tid)
            par_name = go_by_tr.get(par_pid, "") if par_pid is not None else ""
            if par_name in name_to_core:
                parent_idx = name_to_core[par_name]
            elif par_pid in pid_to_joint_idx:
                parent_idx = pid_to_joint_idx[par_pid]
            else:
                continue
            if tid in u_ibm_by_pid:
                m_align_smr, u_ibm = u_ibm_by_pid[tid]
                g_sec_raw = m_align_smr @ np.linalg.inv(u_ibm) @ F_BONE_LH_TO_RH
                l_local = np.linalg.inv(g_nodes[parent_idx]) @ g_sec_raw
            else:
                tobj = tr_by_pid[tid]
                lp, lr, ls = tobj.m_LocalPosition, tobj.m_LocalRotation, tobj.m_LocalScale
                l_u = quat_to_mat4(lr.x, lr.y, lr.z, lr.w, lp.x, lp.y, lp.z, ls.x, ls.y, ls.z)
                l_local = F_BONE_LH_TO_RH @ l_u @ F_BONE_LH_TO_RH
            t_vec, q_xyzw, s_vec = decompose_trs_gltf(l_local)
            l_clean = quat_to_mat4(
                q_xyzw[0], q_xyzw[1], q_xyzw[2], q_xyzw[3],
                t_vec[0], t_vec[1], t_vec[2],
                s_vec[0], s_vec[1], s_vec[2],
            )
            g_sec = g_nodes[parent_idx] @ l_clean
            sec_idx = len(nodes)
            raw_sec_name = go_by_tr[tid]
            seen_cnt = used_node_names.get(raw_sec_name, 0)
            used_node_names[raw_sec_name] = seen_cnt + 1
            unique_sec_name = raw_sec_name if seen_cnt == 0 else f"{raw_sec_name}_dup{seen_cnt + 1}"
            sec_node: dict[str, Any] = {
                "name": unique_sec_name,
                "translation": t_vec,
                "rotation": q_xyzw,
            }
            if max(abs(sv - 1.0) for sv in s_vec) > 1e-4:
                sec_node["scale"] = s_vec
            nodes.append(sec_node)
            nodes[parent_idx].setdefault("children", []).append(sec_idx)
            g_nodes.append(g_sec)
            all_ibms.append(np.linalg.inv(g_sec))
            pid_to_joint_idx[tid] = sec_idx

    mat_cache: dict[str, int] = {}
    total_tris = 0
    total_verts = 0
    bbox_min = np.array([1e9, 1e9, 1e9], dtype=np.float32)
    bbox_max = np.array([-1e9, -1e9, -1e9], dtype=np.float32)

    for smr_name in spec["smrs"]:
        smr = smrs_by_name[smr_name]
        pos, nrm, uv, j0, w0, sub_tris, _ = decode_unity_mesh(
            smr, core_ibms, name_to_core, go_by_tr, pid_to_joint_idx, len(nodes), m_align_prefab
        )
        total_verts += int(pos.shape[0])
        bbox_min = np.minimum(bbox_min, pos.min(axis=0))
        bbox_max = np.maximum(bbox_max, pos.max(axis=0))

        acc_pos = add_acc(pos, 5126, "VEC3", target=34962, bounds=True)
        acc_nrm = add_acc(nrm, 5126, "VEC3", target=34962)
        acc_uv = add_acc(uv, 5126, "VEC2", target=34962)
        acc_j0 = add_acc(j0, 5123 if j0.dtype == np.uint16 else 5121, "VEC4", target=34962)
        acc_w0 = add_acc(w0, 5121, "VEC4", normalized=True, target=34962)

        mat_ptrs = list(smr.m_Materials)
        for sub_i, tris in enumerate(sub_tris):
            total_tris += int(tris.shape[0])
            mp = mat_ptrs[min(sub_i, len(mat_ptrs) - 1)]
            mat_obj = mp.read()
            raw_mname = mat_obj.m_Name
            is_cutout = bool(
                "cutout" in raw_mname.lower()
                or "hair" in raw_mname.lower()
                or "transparent" in raw_mname.lower()
                or "transpant" in raw_mname.lower()
                or spec.get("alphaMask", False)
            )
            cache_k = f"{raw_mname}|{'mask' if is_cutout else 'auto'}"
            if cache_k not in mat_cache:
                img_bytes, mime, use_alpha = pick_albedo_texture(mat_obj, int(spec["texPx"]), is_cutout)
                img_bv = add_bv(img_bytes)
                img_idx = len(images)
                images.append({"bufferView": img_bv, "mimeType": mime})
                tex_idx = len(textures)
                textures.append({"sampler": 0, "source": img_idx})
                mat_def: dict[str, Any] = {
                    "name": f"{raw_mname}_mod",
                    "pbrMetallicRoughness": {
                        "baseColorTexture": {"index": tex_idx},
                        "metallicFactor": 0.0,
                        "roughnessFactor": 0.9,
                    },
                    "doubleSided": True,
                }
                if use_alpha:
                    mat_def["alphaMode"] = "MASK"
                    mat_def["alphaCutoff"] = 0.42
                mat_cache[cache_k] = len(materials)
                materials.append(mat_def)

            use_u32 = pos.shape[0] > 65535
            idx_flat = tris.reshape(-1).astype(np.uint32 if use_u32 else np.uint16)
            acc_idx = add_acc(idx_flat, 5125 if use_u32 else 5123, "SCALAR", target=34963)
            primitives.append(
                {
                    "attributes": {
                        "POSITION": acc_pos,
                        "NORMAL": acc_nrm,
                        "TEXCOORD_0": acc_uv,
                        "JOINTS_0": acc_j0,
                        "WEIGHTS_0": acc_w0,
                    },
                    "indices": acc_idx,
                    "material": mat_cache[cache_k],
                }
            )

    # Pack full core + secondary Bip001 joints and column-major inverseBindMatrices.
    ibms_arr = np.asarray(all_ibms, dtype=np.float64)
    ibms_col = np.transpose(ibms_arr, (0, 2, 1)).astype(np.float32)
    acc_ibm = add_acc(ibms_col.reshape(-1, 16), 5126, "MAT4")

    mesh_node_idx = len(nodes)
    nodes.append({"name": f"{spec['id']}_mesh", "mesh": 0, "skin": 0})
    root_children = [0, mesh_node_idx]
    scene_nodes = root_children

    gltf = {
        "asset": {"version": "2.0", "generator": "pack_modular_wardrobe_proto.py"},
        "scene": 0,
        "scenes": [{"nodes": scene_nodes}],
        "nodes": nodes,
        "skins": [{"name": "Bip001", "joints": list(range(len(all_ibms))), "inverseBindMatrices": acc_ibm}],
        "meshes": [{"name": f"{spec['id']}_geo", "primitives": primitives}],
        "materials": materials,
        "textures": textures,
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
        "images": images,
        "accessors": accs,
        "bufferViews": bvs,
        "buffers": [{"byteLength": len(bin_buf)}],
    }

    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)
    j_bytes = json.dumps(gltf, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
    while len(j_bytes) % 4 != 0:
        j_bytes += b" "

    out_path = OUT_DIR / f"{spec['id']}.glb"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    total_len = 12 + 8 + len(j_bytes) + 8 + len(bin_buf)
    header = struct.pack("<III", 0x46546C67, 2, total_len)
    j_hdr = struct.pack("<II", len(j_bytes), 0x4E4F534A)
    b_hdr = struct.pack("<II", len(bin_buf), 0x004E4942)
    out_path.write_bytes(header + j_hdr + j_bytes + b_hdr + bytes(bin_buf))

    size_kb = round(out_path.stat().st_size / 1024.0, 1)
    print(
        f"  [MODULAR] {spec['id']:13s} ({spec['slot']:6s}): {size_kb:6.1f} KB | "
        f"v={total_verts:5d} t={total_tris:5d} | bbox Y=[{bbox_min[1]:.3f}, {bbox_max[1]:.3f}]m"
    )
    return {
        "id": spec["id"],
        "slot": spec["slot"],
        "gender": spec["gender"],
        "file": f"{spec['id']}.glb",
        "label": spec["label"],
        "bytes": out_path.stat().st_size,
        "verts": total_verts,
        "tris": total_tris,
    }


def main() -> None:
    skeletons = {
        "male": load_core_skeleton(BA026_GLB_PATH),
        "female": load_core_skeleton(DD001_GLB_PATH),
    }
    print(f"[MODULAR] Loaded {len(skeletons['male'][2])} male + {len(skeletons['female'][2])} female canonical Bip001 joints")
    env = UnityPy.load(str(CHAR_BUNDLE_PATH))

    entries: list[dict[str, Any]] = []
    for sp in PART_SPECS:
        core_nodes, core_ibms, _core_names, name_to_core = skeletons[sp["gender"]]
        entries.append(export_part_glb(sp, env, core_nodes, core_ibms, name_to_core))

    manifest_path = OUT_DIR / "manifest.json"
    manifest_path.write_text(
        json.dumps({"schemaVersion": "1.0.0-ws3d-modular-proto", "parts": entries}, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"[DONE MODULAR] Wrote {len(entries)} GLBs + {manifest_path}")


if __name__ == "__main__":
    main()
