"""Zero-Unity Co Long Flute & Dagger Modular Weapon Exporter.

Reads E:\\AS555\\Gu.Long.Fengyun.Lu.v20240329-GoldBerg\\AssetBundles\\character strictly
read-only via UnityPy, calibrates the exact Unity-weapon -> ha_Hand_R glTF socket
transform directly from canonical wp2001a_sword.glb, and exports:
  - public/assets/ws3d/weapons/wp_flute.glb  (Co Long wp5008a bamboo/jade Xiao/Di flute)
  - public/assets/ws3d/weapons/wp_dagger.glb (Co Long wp5019a jade-hilted short dagger)
"""

from __future__ import annotations

import io
import json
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
CHAR_BUNDLE_PATH = Path(r"E:\AS555\Gu.Long.Fengyun.Lu.v20240329-GoldBerg\AssetBundles\character")
WEAPONS_DIR = REPO_ROOT / "public" / "assets" / "ws3d" / "weapons"
REF_SWORD_GLB = WEAPONS_DIR / "wp2001a_sword.glb"

WEAPON_SPECS: tuple[dict[str, Any], ...] = (
    {
        "id": "wp_flute",
        "prefab": "wp5008a",
        "outFile": "wp_flute.glb",
        "texPx": 512,
        "gripOffsetZ": -0.05,  # place grip directly inside ha_Hand_R palm (Y ~ [-0.47, +0.14])
    },
    {
        "id": "wp_dagger",
        "prefab": "wp5019a",
        "outFile": "wp_dagger.glb",
        "texPx": 512,
        "gripOffsetZ": 0.0,
    },
)


def parse_obj_mesh(obj_text: str) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Parses UnityPy Mesh.export() OBJ text into indexed float32 pos/nrm/uv + uint16/32 tris."""
    raw_v: list[tuple[float, float, float]] = []
    raw_vt: list[tuple[float, float]] = []
    raw_vn: list[tuple[float, float, float]] = []
    vert_map: dict[tuple[int, int, int], int] = {}
    out_pos: list[tuple[float, float, float]] = []
    out_uv: list[tuple[float, float]] = []
    out_nrm: list[tuple[float, float, float]] = []
    tris: list[tuple[int, int, int]] = []

    def get_vert(tok: str) -> int:
        parts = tok.split("/")
        vi = int(parts[0]) - 1
        vti = int(parts[1]) - 1 if len(parts) > 1 and parts[1] else -1
        vni = int(parts[2]) - 1 if len(parts) > 2 and parts[2] else -1
        key = (vi, vti, vni)
        existing = vert_map.get(key)
        if existing is not None:
            return existing
        idx = len(out_pos)
        vert_map[key] = idx
        out_pos.append(raw_v[vi])
        out_uv.append(raw_vt[vti] if 0 <= vti < len(raw_vt) else (0.0, 0.0))
        out_nrm.append(raw_vn[vni] if 0 <= vni < len(raw_vn) else (0.0, 1.0, 0.0))
        return idx

    for line in obj_text.splitlines():
        if line.startswith("v "):
            p = line.split()
            raw_v.append((float(p[1]), float(p[2]), float(p[3])))
        elif line.startswith("vt "):
            p = line.split()
            # UnityPy OBJ exporter uses bottom-left V; glTF uses top-left V.
            raw_vt.append((float(p[1]), 1.0 - float(p[2])))
        elif line.startswith("vn "):
            p = line.split()
            raw_vn.append((float(p[1]), float(p[2]), float(p[3])))
        elif line.startswith("f "):
            p = line.split()[1:]
            if len(p) < 3:
                continue
            ids = [get_vert(tok) for tok in p]
            for k in range(1, len(ids) - 1):
                tris.append((ids[0], ids[k], ids[k + 1]))

    pos = np.asarray(out_pos, dtype=np.float64)
    nrm = np.asarray(out_nrm, dtype=np.float64)
    uv = np.asarray(out_uv, dtype=np.float32)
    tri_arr = np.asarray(tris, dtype=np.uint32)
    return pos, nrm, uv, tri_arr


def find_prefab_mesh_and_mat(root_go: Any) -> tuple[Any, Any]:
    target_mesh = None
    target_mat = None

    def walk(go: Any, depth: int = 0) -> None:
        nonlocal target_mesh, target_mat
        if depth > 12:
            return
        tr = None
        for cp in go.m_Component:
            c = cp.component.read()
            cn = cp.component.type.name
            if cn == "Transform":
                tr = c
            elif cn == "MeshFilter" and c.m_Mesh.path_id and target_mesh is None:
                target_mesh = c.m_Mesh.read()
            elif cn in ("MeshRenderer", "SkinnedMeshRenderer"):
                if cn == "SkinnedMeshRenderer" and c.m_Mesh.path_id and target_mesh is None:
                    target_mesh = c.m_Mesh.read()
                if target_mat is None:
                    for mp in c.m_Materials:
                        if mp.path_id:
                            target_mat = mp.read()
                            break
        if tr is not None:
            for ch in tr.m_Children:
                walk(ch.read().m_GameObject.read(), depth + 1)

    walk(root_go)
    if target_mesh is None or target_mat is None:
        raise RuntimeError(f"Could not find mesh/material on {root_go.m_Name}")
    return target_mesh, target_mat


def calibrate_unity_weapon_to_hand_r(env: Any, root_map: dict[str, Any]) -> np.ndarray:
    """Computes exact 4x4 affine transform mapping Unity weapon OBJ space -> ha_Hand_R glTF space."""
    data = REF_SWORD_GLB.read_bytes()
    jlen = struct.unpack_from("<I", data, 12)[0]
    g = json.loads(data[20 : 20 + jlen].decode("utf-8"))
    blen = struct.unpack_from("<I", data, 20 + jlen)[0]
    buf = data[28 + jlen : 28 + jlen + blen]
    acc = g["accessors"][g["meshes"][0]["primitives"][0]["attributes"]["POSITION"]]
    bv = g["bufferViews"][acc["bufferView"]]
    glb_pts = np.frombuffer(
        buf, dtype=np.float32, count=acc["count"] * 3, offset=bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    ).reshape(-1, 3).astype(np.float64)

    # Extract wp2001a principal axis in OBJ space (blade points +Z or -Z; measure extents).
    ref_mesh, _ = find_prefab_mesh_and_mat(root_map["wp2001a"])
    obj_pts, _, _, _ = parse_obj_mesh(ref_mesh.export())

    # Principal blade direction in glTF ha_Hand_R space (from pommel max-Y toward blade tip min-Y):
    cov_g = np.cov(glb_pts.T)
    vals_g, vecs_g = np.linalg.eigh(cov_g)
    blade_g = vecs_g[:, np.argmax(vals_g)]
    if blade_g[1] > 0:
        blade_g = -blade_g
    blade_g /= np.linalg.norm(blade_g)

    # Secondary width axis (guard width in glTF is mainly along X/Z orthogonal to blade_g)
    order_g = np.argsort(vals_g)
    guard_g = vecs_g[:, order_g[1]]
    guard_g -= np.dot(guard_g, blade_g) * blade_g
    guard_g /= np.linalg.norm(guard_g)
    thick_g = np.cross(blade_g, guard_g)
    thick_g /= np.linalg.norm(thick_g)

    # In Unity OBJ space (UnityPy negates X on OBJ export), Z is blade axis (+Z toward tip; check skew):
    # Compute projection of glb_pts along blade_g to locate exact grip origin offset in ha_Hand_R.
    proj_g = glb_pts @ blade_g
    proj_o = obj_pts[:, 2]
    # In wp2001a OBJ, pommel is at min Z (~-0.16), tip is at max Z (~+0.99); verify orientation:
    if abs(proj_o.max()) < abs(proj_o.min()):
        obj_blade_sign = -1.0
        pommel_o = proj_o.max()
    else:
        obj_blade_sign = 1.0
        pommel_o = proj_o.min()
    pommel_g = proj_g.min()
    # Build clean orthonormal rotation mapping:
    #   OBJ +Z * obj_blade_sign -> blade_g
    #   OBJ +Y (guard width)    -> guard_g
    #   OBJ +X (thickness)      -> thick_g (ensuring det(R) = +1, no mirror inversion!)
    z_col = blade_g * obj_blade_sign
    y_col = guard_g
    x_col = np.cross(y_col, z_col)
    x_col /= np.linalg.norm(x_col)
    rot = np.column_stack([x_col, y_col, z_col])

    # Align grip origin so OBJ (0,0,0) lands at exact ha_Hand_R palm center matching wp2001a_sword.glb:
    grip_shift_along_blade = pommel_g - (pommel_o * obj_blade_sign)
    # Center X/Z lateral offset at grip plane (near proj_g ~ 0):
    near_grip = glb_pts[np.abs(proj_g) < 0.08]
    grip_center = near_grip.mean(axis=0) if len(near_grip) > 0 else np.array([-0.08, 0.0, 0.0])
    # Project out blade component from grip_center so Z=0 stays at grip_shift_along_blade:
    lateral_origin = grip_center - np.dot(grip_center, blade_g) * blade_g
    trans = lateral_origin + blade_g * grip_shift_along_blade

    mat = np.eye(4, dtype=np.float64)
    mat[:3, :3] = rot
    mat[:3, 3] = trans

    # Sanity check transformed wp2001a bounds vs wp2001a_sword.glb
    test_pts = (rot @ obj_pts.T).T + trans
    print(
        f"[CALIB] wp2001a ref glb Y=[{glb_pts[:,1].min():.3f}, {glb_pts[:,1].max():.3f}] "
        f"vs mapped OBJ Y=[{test_pts[:,1].min():.3f}, {test_pts[:,1].max():.3f}] "
        f"X=[{test_pts[:,0].min():.3f}, {test_pts[:,0].max():.3f}]"
    )
    return mat


def encode_diffuse_png(mat: Any, tex_px: int) -> bytes:
    te = mat.m_SavedProperties.m_TexEnvs
    pairs = te.items() if isinstance(te, dict) else te
    tex_obj = None
    for prop, env_val in pairs:
        if prop in ("_MainTex", "_BaseMap") and env_val.m_Texture.path_id:
            tex_obj = env_val.m_Texture.read()
            break
    if tex_obj is None:
        for _, env_val in pairs:
            if env_val.m_Texture.path_id:
                tex_obj = env_val.m_Texture.read()
                break
    img = tex_obj.image.convert("RGBA") if tex_obj is not None else Image.new("RGBA", (64, 64), (160, 195, 170, 255))
    if img.width > tex_px or img.height > tex_px:
        img = img.resize((tex_px, tex_px), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def export_weapon_glb(spec: dict[str, Any], root_go: Any, m_hand_r: np.ndarray) -> Path:
    mesh, mat = find_prefab_mesh_and_mat(root_go)
    pos_raw, nrm_raw, uv, tris = parse_obj_mesh(mesh.export())

    # Apply optional grip Z shift in weapon-local space before mapping to ha_Hand_R.
    if abs(float(spec.get("gripOffsetZ", 0.0))) > 1e-6:
        pos_raw = pos_raw.copy()
        pos_raw[:, 2] += float(spec["gripOffsetZ"])

    rot = m_hand_r[:3, :3]
    trans = m_hand_r[:3, 3]
    pos = ((rot @ pos_raw.T).T + trans).astype(np.float32)
    nrm = (rot @ nrm_raw.T).T
    nrm /= np.maximum(1e-8, np.linalg.norm(nrm, axis=1, keepdims=True))
    nrm = nrm.astype(np.float32)

    # UnityPy OBJ flips X vs Unity LH -> flip winding if needed to keep outward normals consistent.
    v0 = pos[tris[:, 0]]
    v1 = pos[tris[:, 1]]
    v2 = pos[tris[:, 2]]
    face_n = np.cross(v1 - v0, v2 - v0)
    avg_vn = nrm[tris[:, 0]] + nrm[tris[:, 1]] + nrm[tris[:, 2]]
    if float(np.sum(face_n * avg_vn)) < 0:
        tris = tris[:, [0, 2, 1]]

    png_bytes = encode_diffuse_png(mat, int(spec["texPx"]))
    bin_buf = bytearray()
    bvs: list[dict[str, Any]] = []
    accs: list[dict[str, Any]] = []

    def add_bv(raw: bytes, target: int | None = None) -> int:
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        off = len(bin_buf)
        bin_buf.extend(raw)
        bv: dict[str, Any] = {"buffer": 0, "byteOffset": off, "byteLength": len(raw)}
        if target is not None:
            bv["target"] = target
        bvs.append(bv)
        return len(bvs) - 1

    def add_acc(arr: np.ndarray, comp_type: int, acc_type: str, target: int | None = None, bounds: bool = False) -> int:
        bv_i = add_bv(arr.tobytes(), target=target)
        obj: dict[str, Any] = {
            "bufferView": bv_i,
            "componentType": comp_type,
            "count": int(arr.shape[0]),
            "type": acc_type,
        }
        if bounds:
            obj["min"] = [float(x) for x in arr.min(axis=0)]
            obj["max"] = [float(x) for x in arr.max(axis=0)]
        accs.append(obj)
        return len(accs) - 1

    acc_pos = add_acc(pos, 5126, "VEC3", target=34962, bounds=True)
    acc_nrm = add_acc(nrm, 5126, "VEC3", target=34962)
    acc_uv = add_acc(uv, 5126, "VEC2", target=34962)
    use_u32 = pos.shape[0] > 65535
    idx_flat = tris.reshape(-1).astype(np.uint32 if use_u32 else np.uint16)
    acc_idx = add_acc(idx_flat, 5125 if use_u32 else 5123, "SCALAR", target=34963)
    img_bv = add_bv(png_bytes)

    gltf = {
        "asset": {"version": "2.0", "generator": "pack_flute_dagger_weapons.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": spec["id"], "mesh": 0}],
        "meshes": [
            {
                "name": f"{spec['id']}_mesh",
                "primitives": [
                    {
                        "attributes": {"POSITION": acc_pos, "NORMAL": acc_nrm, "TEXCOORD_0": acc_uv},
                        "indices": acc_idx,
                        "material": 0,
                    }
                ],
            }
        ],
        "materials": [
            {
                "name": f"{spec['id']}_mat",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 0},
                    "metallicFactor": 0.15,
                    "roughnessFactor": 0.65,
                },
                "doubleSided": True,
            }
        ],
        "textures": [{"sampler": 0, "source": 0}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
        "images": [{"bufferView": img_bv, "mimeType": "image/png"}],
        "accessors": accs,
        "bufferViews": bvs,
        "buffers": [{"byteLength": len(bin_buf)}],
    }

    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)
    j_bytes = json.dumps(gltf, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
    while len(j_bytes) % 4 != 0:
        j_bytes += b" "

    out_path = WEAPONS_DIR / spec["outFile"]
    out_path.parent.mkdir(parents=True, exist_ok=True)
    total_len = 12 + 8 + len(j_bytes) + 8 + len(bin_buf)
    header = struct.pack("<III", 0x46546C67, 2, total_len)
    j_hdr = struct.pack("<II", len(j_bytes), 0x4E4F534A)
    b_hdr = struct.pack("<II", len(bin_buf), 0x004E4942)
    out_path.write_bytes(header + j_hdr + j_bytes + b_hdr + bytes(bin_buf))
    print(
        f"  [WEAPON] {spec['id']:10s} <- {spec['prefab']}: {out_path.stat().st_size / 1024:.1f} KB | "
        f"v={pos.shape[0]} t={tris.shape[0]} | "
        f"min={pos.min(axis=0).round(3).tolist()} max={pos.max(axis=0).round(3).tolist()}"
    )
    return out_path


def main() -> None:
    env = UnityPy.load(str(CHAR_BUNDLE_PATH))
    want = {"wp2001a"} | {s["prefab"] for s in WEAPON_SPECS}
    root_map: dict[str, Any] = {}
    for o in env.objects:
        if o.type.name != "GameObject":
            continue
        go = o.read()
        nm = getattr(go, "m_Name", "")
        if nm in want:
            tr = next((c.component.read() for c in go.m_Component if c.component.type.name == "Transform"), None)
            if tr and not tr.m_Father.path_id:
                root_map[nm] = go
    m_hand_r = calibrate_unity_weapon_to_hand_r(env, root_map)
    for spec in WEAPON_SPECS:
        export_weapon_glb(spec, root_map[spec["prefab"]], m_hand_r)
    print("[DONE WEAPONS] Exported wp_flute.glb and wp_dagger.glb")


if __name__ == "__main__":
    main()
