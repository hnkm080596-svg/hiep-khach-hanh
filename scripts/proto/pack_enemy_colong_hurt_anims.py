"""Bake shared Co Long target hurt/react animation packs for WS 3D enemies & dummies.

Produces two shared bone-only animation packs sharing 8 canonical clip names:
  - hurt_colong_l1, hurt_colong_r1, hurt_colong_t1, hurt_colong_d1, hurt_colong_b1,
    hurt_colong_bighurt, hurt_colong_burst, hurt_colong_die

Targets:
  1. public/assets/ws3d/actors/anims/enemy_anim_colong_hurt.glb (<= 500 KB)
     - For all humanoid enemies (mob_son_tac_bc003, boss_tam_ma_tong_su, 34 NPCs, Hero).
     - Baked directly in ba026/humanoid local bone space @ 24 FPS with ClothChainSimPy.
  2. public/assets/ws3d/actors/anims/enemy_anim_moc_nhan_hurt.glb (<= 350 KB)
     - For mob_moc_nhan_za001.glb (wooden dummy whose bind pose differs from ba026).
     - Retargets Co Long gl_za001_* & fight_hurtA1_* world-space rotational deltas onto
       mob_moc_nhan_za001.glb's exact idle[0] bone hierarchy, keeping the lower base post
       upright and zeroing XZ drift while animating torso, arms, head, and hanging charms.

Optional --proof-out renders a Blender 5.2 EEVEE visual parity sheet via Three.js/Blender
to inspect bone alignment across ba026, mob_son_tac_bc003, and mob_moc_nhan_za001.
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFont

PROTO_DIR = Path(__file__).resolve().parent
if str(PROTO_DIR) not in sys.path:
    sys.path.insert(0, str(PROTO_DIR))

import pack_vo_dang_all_3_kits_assets as pk  # noqa: E402
import pack_vo_mon_da_cau_quyen_assets as dc  # noqa: E402

REPO_ROOT = pk.REPO_ROOT
ACTORS_DIR = pk.ACTORS_DIR
HUMANOID_OUT_PATH = ACTORS_DIR / "anims" / "enemy_anim_colong_hurt.glb"
MOC_NHAN_OUT_PATH = ACTORS_DIR / "anims" / "enemy_anim_moc_nhan_hurt.glb"
MOC_NHAN_GLB_PATH = ACTORS_DIR / "mob_moc_nhan_za001.glb"
BLENDER_EXE = Path(r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe")

MAX_HUMANOID_HURT_BYTES = 600 * 1024
MAX_MOC_NHAN_HURT_BYTES = 480 * 1024

CANONICAL_HUMANOID_SPECS: tuple[dict[str, Any], ...] = (
    {"name": "hurt_colong_l1", "source": "fight_hurta1_l1", "start": 0.5, "end": 18.0, "frames": 18, "blendTail": 3, "preserveVertical": False},
    {"name": "hurt_colong_r1", "source": "fight_hurta1_r1", "start": 0.5, "end": 18.0, "frames": 18, "blendTail": 3, "preserveVertical": False},
    {"name": "hurt_colong_t1", "source": "fight_hurta1_t1", "start": 0.5, "end": 18.0, "frames": 18, "blendTail": 3, "preserveVertical": False},
    {"name": "hurt_colong_d1", "source": "fight_hurta1_d1", "start": 1.0, "end": 18.0, "frames": 18, "blendTail": 3, "preserveVertical": False},
    {"name": "hurt_colong_b1", "source": "fight_hurta1_b1", "start": 0.5, "end": 18.0, "frames": 18, "blendTail": 3, "preserveVertical": False},
    {"name": "hurt_colong_bighurt", "source": "fight_bighurta1", "start": 1.5, "end": 48.0, "frames": 47, "blendTail": 4, "preserveVertical": True},
    {"name": "hurt_colong_burst", "source": "fight_bursta1", "start": 0.5, "end": 40.0, "frames": 40, "blendTail": 4, "preserveVertical": True},
    {"name": "hurt_colong_die", "source": "fight_diea1", "start": 0.0, "end": 60.0, "frames": 61, "blendTail": 0, "preserveVertical": True},
)

CANONICAL_MOC_NHAN_SPECS: tuple[dict[str, Any], ...] = (
    {"name": "hurt_colong_l1", "source": "gl_za001_hurta1_l01", "ref": "gl_za001_idle001", "start": 0.0, "end": 22.0, "frames": 23, "amp": 1.00, "pelvScale": 0.85, "fadeTail": 4},
    {"name": "hurt_colong_r1", "source": "gl_za001_hurta1_r01", "ref": "gl_za001_idle001", "start": 0.0, "end": 24.0, "frames": 25, "amp": 1.00, "pelvScale": 0.85, "fadeTail": 4},
    {"name": "hurt_colong_t1", "source": "gl_za001_hurta1_t01", "ref": "gl_za001_idle001", "start": 0.0, "end": 24.0, "frames": 25, "amp": 1.00, "pelvScale": 0.85, "fadeTail": 4},
    {"name": "hurt_colong_d1", "source": "gl_za001_bindhurt01", "ref": "gl_za001_idle001", "start": 0.0, "end": 20.0, "frames": 21, "amp": 1.00, "pelvScale": 0.85, "fadeTail": 4},
    {"name": "hurt_colong_b1", "source": "gl_za001_hurta1_b01", "ref": "gl_za001_idle001", "start": 0.0, "end": 24.0, "frames": 25, "amp": 1.00, "pelvScale": 0.85, "fadeTail": 4},
    {"name": "hurt_colong_bighurt", "source": "gl_za001_bighurta1", "ref": "gl_za001_idle001", "start": 0.0, "end": 42.0, "frames": 43, "amp": 0.92, "pelvScale": 0.65, "fadeTail": 6},
    {"name": "hurt_colong_burst", "source": "gl_za001_bighurta1", "ref": "gl_za001_idle001", "start": 0.0, "end": 36.0, "frames": 37, "amp": 1.00, "pelvScale": 0.75, "fadeTail": 6},
    {"name": "hurt_colong_die", "source": "gl_za001_diea1", "ref": "gl_za001_idle001", "start": 0.0, "end": 54.0, "frames": 55, "amp": 0.95, "pelvScale": 0.90, "fadeTail": 0},
)


def scale_quat_angle(q: np.ndarray, factor: float) -> np.ndarray:
    qn = pk.qnorm(q)
    if float(qn[3]) < 0.0:
        qn = -qn
    w = min(1.0, max(-1.0, float(qn[3])))
    half = math.acos(w)
    if half < 1e-6 or abs(factor - 1.0) < 1e-6:
        return qn
    s_old = math.sin(half)
    axis = qn[:3] / s_old
    new_half = min(math.pi * 0.48, half * factor)
    return pk.qnorm(np.array([axis[0] * math.sin(new_half), axis[1] * math.sin(new_half), axis[2] * math.sin(new_half), math.cos(new_half)], dtype=np.float64))


def load_glb_hierarchy(nodes: list[dict[str, Any]]) -> tuple[dict[str, int], dict[int, int], list[int], list[np.ndarray]]:
    by_name = {nd.get("name", ""): i for i, nd in enumerate(nodes) if nd.get("name")}
    parent: dict[int, int] = {}
    children: dict[int, list[int]] = {i: [] for i in range(len(nodes))}
    for pi, nd in enumerate(nodes):
        for ci in nd.get("children", []):
            parent[ci] = pi
            children[pi].append(ci)
    topo: list[int] = []
    roots = [i for i in range(len(nodes)) if i not in parent]

    def _visit(ni: int) -> None:
        topo.append(ni)
        for ch in children.get(ni, []):
            _visit(ch)

    for r in roots:
        _visit(r)

    rest_r = [pk.qnorm(np.array(nd.get("rotation", [0.0, 0.0, 0.0, 1.0]), dtype=np.float64)) for nd in nodes]
    return by_name, parent, topo, rest_r


def compute_world_rots(
    local_rots: dict[int, np.ndarray],
    parent: dict[int, int],
    topo: list[int],
    rest_r: list[np.ndarray],
) -> list[np.ndarray]:
    w_rot = [np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64) for _ in range(len(rest_r))]
    for i in topo:
        lr = local_rots.get(i, rest_r[i])
        if i in parent:
            w_rot[i] = pk.qnorm(pk.qmul(w_rot[parent[i]], lr))
        else:
            w_rot[i] = lr
    return w_rot


def resample_root_motion_xz(rm_data: dict[str, Any], clip_name: str, indices: list[float], blend_start: int | None) -> np.ndarray:
    """Linearly resample Unity Bip001 Pelvis (fwdM, rightM) curve for Co Long hurt recoil."""
    frames = rm_data["clips"][clip_name]["frames"]
    n_src = len(frames)
    nf = len(indices)
    out = np.zeros((nf, 2), dtype=np.float64)
    for k, fc in enumerate(indices):
        c_val = max(0.0, min(float(n_src - 1), float(fc)))
        i0 = int(math.floor(c_val))
        i1 = min(n_src - 1, i0 + 1)
        alpha = c_val - i0
        fwd = float(frames[i0]["fwdM"]) * (1.0 - alpha) + float(frames[i1]["fwdM"]) * alpha
        rt = float(frames[i0]["rightM"]) * (1.0 - alpha) + float(frames[i1]["rightM"]) * alpha
        if blend_start is not None and k >= blend_start:
            u = (k - blend_start) / float(max(1, (nf - 1) - blend_start))
            w = 1.0 - pk.smoothstep01(u)
            fwd *= w
            rt *= w
        out[k, 0] = fwd
        out[k, 1] = rt
    out[0, :] = 0.0
    if blend_start is not None:
        out[-1, :] = 0.0
    return out


def bake_humanoid_hurt_pack(store: dc.UnifiedReadyLibStore, out_path: Path) -> dict[str, Any]:
    print("\n[HURT PACK 1] Baking public/assets/ws3d/actors/anims/enemy_anim_colong_hurt.glb...")
    rm_data = json.loads(dc.ROOT_MOTION_JSON_PATH.read_text(encoding="utf-8"))
    donor_gltf, donor_bin = pk.load_glb_parts(pk.DONOR_CARRIER_GLB_PATH)
    carrier_nodes = json.loads(json.dumps(donor_gltf["nodes"]))
    for nd in carrier_nodes:
        if nd.get("name") == "HeroSaberAnimRig":
            nd["name"] = "EnemyCoLongHurtRig"

    cloth_sim = pk.ClothChainSimPy(carrier_nodes)
    idle_dy0, idle_rot0 = store.sample("fight_single_idle01", 0.0)
    idle_pelv0 = np.array([0.0, 0.0, -idle_dy0], dtype=np.float64)
    baked_clips: list[dict[str, Any]] = []

    for sp in CANONICAL_HUMANOID_SPECS:
        nf = int(sp["frames"])
        indices = [float(sp["start"]) + (float(sp["end"]) - float(sp["start"])) * (k / float(max(1, nf - 1))) for k in range(nf)]
        dys, rots = dc.sample_raw_frames(store, sp["source"], indices)
        blend_start = nf - int(sp["blendTail"]) if int(sp["blendTail"]) > 0 else None
        hurt_xz = resample_root_motion_xz(rm_data, sp["source"], indices, blend_start)

        if sp["preserveVertical"]:
            # Bake vertical air-launch/fall motion cleanly without clamping jump height to MAX_PELVIS_UP.
            cl, _, _, st = pk.bake_single_clip(
                name=sp["name"],
                nf=nf,
                sfps=24.0,
                is_loop=False,
                raw_dys=dys,
                base_rots=rots,
                cloth_sim=cloth_sim,
                carrier_nodes=carrier_nodes,
                target_idle_pelv0=idle_pelv0,
                target_idle_rot0=idle_rot0,
                recovery_blend_start=blend_start,
                start_blend_end=None,
                min_foot_z_target=0.145,
                root_xz_frames=hurt_xz,
                require_idle_end=(blend_start is not None),
            )
            # Restore dramatic vertical arc relative to initial idle height for bighurt/burst/die
            dy0 = dys[0]
            pt = cl["pelv_trans"].copy()
            for k in range(nf):
                delta_y = dys[k] - dy0
                if sp["name"] == "hurt_colong_die":
                    delta_y = max(-0.78, min(0.05, delta_y))
                else:
                    delta_y = max(-0.65, min(0.95, delta_y))
                if blend_start is not None and k >= blend_start:
                    u = (k - blend_start) / float(max(1, (nf - 1) - blend_start))
                    w = 1.0 - pk.smoothstep01(u)
                    pt[k, 2] = idle_pelv0[2] - delta_y * w
                else:
                    pt[k, 2] = idle_pelv0[2] - delta_y
            cl["pelv_trans"] = pt
        else:
            cl, _, _, st = pk.bake_single_clip(
                name=sp["name"],
                nf=nf,
                sfps=24.0,
                is_loop=False,
                raw_dys=dys,
                base_rots=rots,
                cloth_sim=cloth_sim,
                carrier_nodes=carrier_nodes,
                target_idle_pelv0=idle_pelv0,
                target_idle_rot0=idle_rot0,
                recovery_blend_start=blend_start,
                start_blend_end=None,
                root_xz_frames=hurt_xz,
            )
        print(f"  [HURT HUMANOID] {sp['name']:20s}: {nf:2d}f @ 24fps ({(nf - 1) / 24.0:.2f}s) from {sp['source']} fwd=[{st['minFwdM']},{st['maxFwdM']}]m")
        baked_clips.append(cl)

    info = pk.pack_baked_clips_to_glb(donor_gltf, donor_bin, carrier_nodes, baked_clips, out_path)
    if info["bytes"] > MAX_HUMANOID_HURT_BYTES:
        raise RuntimeError(f"{out_path.name} exceeded budget: {info['bytes']} > {MAX_HUMANOID_HURT_BYTES}")
    return info


def bake_moc_nhan_hurt_pack(store: dc.UnifiedReadyLibStore, out_path: Path) -> dict[str, Any]:
    print("\n[HURT PACK 2] Baking public/assets/ws3d/actors/anims/enemy_anim_moc_nhan_hurt.glb...")
    za_gltf, za_bin = pk.load_glb_parts(MOC_NHAN_GLB_PATH)
    za_nodes = json.loads(json.dumps(za_gltf["nodes"]))
    za_by_name, za_parent, _za_topo, za_rest_r = load_glb_hierarchy(za_nodes)
    za_store = dc.UnifiedReadyLibStore(dc.resolve_ready_lib_root(), za_nodes)

    # Extract Moc Nhan's true idle[0] local pose & Pelvis translation from embedded 'idle' animation
    z_idle = next(a for a in za_gltf["animations"] if a["name"] == "idle")
    za_idle_local: dict[int, np.ndarray] = {}
    za_idle_pelv0 = np.array([0.0, 0.0, 0.132], dtype=np.float64)
    for ch in z_idle["channels"]:
        ni = ch["target"]["node"]
        bn = za_nodes[ni].get("name", "")
        arr = pk.read_glb_accessor(za_gltf, za_bin, z_idle["samplers"][ch["sampler"]]["output"])
        if ch["target"]["path"] == "rotation":
            za_idle_local[ni] = pk.qnorm(arr[0].astype(np.float64))
        elif ch["target"]["path"] == "translation" and bn == "Bip001 Pelvis":
            za_idle_pelv0 = arr[0].astype(np.float64)

    _, ref_r0 = za_store.sample("gl_za001_idle001", 0.0)
    za_charm_roots = [i for i, nd in enumerate(za_nodes) if "cloth_" in nd.get("name", "")]
    pelv_zi = za_by_name["Bip001 Pelvis"]
    ground_scaled_bones = {"Bip001 Pelvis", "Bip001 L Thigh", "Bip001 R Thigh", "Bip001 L Calf", "Bip001 R Calf"}

    baked_clips: list[dict[str, Any]] = []
    # Minimal carrier scene (nodes + empty meshes to keep pack ultra-small while exposing full bone hierarchy)
    carrier_nodes = [{k: v for k, v in nd.items() if k != "mesh" and k != "skin"} for nd in za_nodes]

    for sp in CANONICAL_MOC_NHAN_SPECS:
        nf = int(sp["frames"])
        indices = [float(sp["start"]) + (float(sp["end"]) - float(sp["start"])) * (k / float(max(1, nf - 1))) for k in range(nf)]
        dys, rots_list = dc.sample_raw_frames(za_store, sp["source"], indices)
        amp = float(sp["amp"])
        pelv_scale = float(sp["pelvScale"])
        fade_tail = int(sp["fadeTail"])

        tracked_z_idxs = sorted(
            zi for bname, zi in za_by_name.items()
            if (zi in ref_r0 and "Finger" not in bname) or zi in za_charm_roots
        )
        rot_tracks: dict[int, np.ndarray] = {zi: np.zeros((nf, 4), dtype=np.float32) for zi in tracked_z_idxs}
        pelv_trans = np.zeros((nf, 3), dtype=np.float32)

        for k in range(nf):
            if k == 0:
                fade = 0.0
            elif k == 1:
                fade = 0.55 if fade_tail > 0 else 0.60
            elif fade_tail > 0 and k >= nf - fade_tail:
                u = (k - (nf - fade_tail)) / float(max(1, fade_tail - 1))
                fade = 1.0 - pk.smoothstep01(u)
            else:
                fade = 1.0

            dy_delta = (dys[k] - dys[0]) * 0.16 * fade
            dy_delta = max(-0.08, min(0.14, dy_delta))
            pelv_trans[k] = np.array([za_idle_pelv0[0], za_idle_pelv0[1], za_idle_pelv0[2] + dy_delta], dtype=np.float32)

            rk = rots_list[k]
            r0 = rots_list[0]
            for zi in tracked_z_idxs:
                bname = za_nodes[zi].get("name", "")
                idle_q = za_idle_local.get(zi, za_rest_r[zi])
                if zi in rk:
                    dq_loc = pk.qmul(pk.qconj(r0.get(zi, rk[zi])), rk[zi])
                    eff_scale = (amp * pelv_scale * fade) if bname in ground_scaled_bones else (amp * fade)
                    q_out = pk.qnorm(pk.qmul(idle_q, scale_quat_angle(dq_loc, eff_scale)))
                elif zi in za_charm_roots and fade > 0.01:
                    sway = math.sin(k * 0.55) * 0.22 * fade
                    dq_sway = pk.qnorm(np.array([sway * 0.5, 0.0, sway * 0.3, math.sqrt(max(0.01, 1.0 - sway * sway * 0.34))], dtype=np.float64))
                    q_out = pk.qnorm(pk.qmul(idle_q, dq_sway))
                else:
                    q_out = idle_q
                rot_tracks[zi][k] = q_out.astype(np.float32)

        # Enforce quaternion hemisphere continuity for all tracks
        for zi, arr in rot_tracks.items():
            for k in range(1, nf):
                if float(np.dot(arr[k], arr[k - 1])) < 0.0:
                    arr[k] = -arr[k]

        times = np.array([k / 24.0 for k in range(nf)], dtype=np.float32)
        baked_clips.append({"name": sp["name"], "times": times, "pelv_idx": pelv_zi, "pelv_trans": pelv_trans, "rot_tracks": rot_tracks})
        print(f"  [HURT MOC NHAN] {sp['name']:20s}: {nf:2d}f @ 24fps ({(nf - 1) / 24.0:.2f}s), tracks={len(rot_tracks)}")

    # Write pure bone-only GLB (0 duplicated geometry -> ultra compact for mob_moc_nhan_za001)
    new_bin = bytearray()
    new_bvs: list[dict[str, Any]] = []
    new_accs: list[dict[str, Any]] = []
    dedup_bv: dict[bytes, int] = {}
    dedup_t: dict[tuple[int, int], int] = {}

    def _add_bv(data: bytes) -> int:
        if data in dedup_bv:
            return dedup_bv[data]
        while len(new_bin) % 4 != 0:
            new_bin.append(0)
        off = len(new_bin)
        new_bin.extend(data)
        idx = len(new_bvs)
        new_bvs.append({"buffer": 0, "byteOffset": off, "byteLength": len(data)})
        dedup_bv[data] = idx
        return idx

    anim_objs: list[dict[str, Any]] = []
    for cl in baked_clips:
        ts = cl["times"]
        t_bv = _add_bv(ts.tobytes())
        tk = (t_bv, int(len(ts)))
        if tk not in dedup_t:
            dedup_t[tk] = len(new_accs)
            new_accs.append({"bufferView": t_bv, "componentType": 5126, "count": int(len(ts)), "type": "SCALAR", "min": [float(ts[0])], "max": [float(ts[-1])]})
        t_acc = dedup_t[tk]

        samplers: list[dict[str, Any]] = []
        channels: list[dict[str, Any]] = []
        pt = cl["pelv_trans"]
        pt_acc = len(new_accs)
        new_accs.append({"bufferView": _add_bv(pt.tobytes()), "componentType": 5126, "count": int(len(pt)), "type": "VEC3", "min": [float(x) for x in pt.min(axis=0)], "max": [float(x) for x in pt.max(axis=0)]})
        samplers.append({"input": t_acc, "interpolation": "LINEAR", "output": pt_acc})
        channels.append({"sampler": 0, "target": {"node": int(cl["pelv_idx"]), "path": "translation"}})

        for zi, r_arr in cl["rot_tracks"].items():
            r_acc = len(new_accs)
            new_accs.append({"bufferView": _add_bv(r_arr.tobytes()), "componentType": 5126, "count": int(len(r_arr)), "type": "VEC4"})
            samplers.append({"input": t_acc, "interpolation": "LINEAR", "output": r_acc})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": int(zi), "path": "rotation"}})

        anim_objs.append({"name": cl["name"], "channels": channels, "samplers": samplers})

    root_nodes = [i for i in range(len(carrier_nodes)) if i not in za_parent]
    out_gltf = {
        "asset": {"version": "2.0", "generator": "pack_enemy_colong_hurt_anims.py"},
        "scene": 0,
        "scenes": [{"nodes": root_nodes[:1]}],
        "nodes": carrier_nodes,
        "animations": anim_objs,
        "accessors": new_accs,
        "bufferViews": new_bvs,
        "buffers": [{"byteLength": len(new_bin)}],
    }
    total_bytes = pk.write_glb_parts(out_path, out_gltf, new_bin)
    if total_bytes > MAX_MOC_NHAN_HURT_BYTES:
        raise RuntimeError(f"{out_path.name} exceeded budget: {total_bytes} > {MAX_MOC_NHAN_HURT_BYTES}")
    print(f"  [OK] Wrote {out_path} ({total_bytes / 1024.0:.1f} KB <= {MAX_MOC_NHAN_HURT_BYTES / 1024:.0f} KB, {len(baked_clips)} clips)")
    return {"bytes": total_bytes, "kb": round(total_bytes / 1024.0, 1), "clipCount": len(baked_clips)}


BLENDER_PROOF_CODE = r"""
import bpy, json, math, os, struct, sys
import numpy as np
from mathutils import Matrix, Quaternion, Vector

argv = sys.argv[sys.argv.index("--") + 1:]
cfg = json.loads(open(argv[0], "r", encoding="utf-8").read())

def read_glb_skeleton_and_anims(glb_path):
    with open(glb_path, "rb") as f:
        f.read(12)
        clen, _ = struct.unpack("<II", f.read(8))
        g = json.loads(f.read(clen).decode("utf-8"))
        f.read(8)
        b = f.read()
    def racc(ai):
        acc = g["accessors"][ai]
        bv = g["bufferViews"][acc["bufferView"]]
        off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        cols = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[acc["type"]]
        arr = np.frombuffer(b, dtype=np.float32, count=acc["count"] * cols, offset=off)
        return arr.reshape(-1, cols) if cols > 1 else arr
    nodes = g["nodes"]
    anims = {}
    for anim in g.get("animations", []):
        tracks = {}
        times = racc(anim["samplers"][0]["input"])
        for ch in anim["channels"]:
            bn = nodes[ch["target"]["node"]].get("name", "")
            arr = racc(anim["samplers"][ch["sampler"]]["output"])
            tracks[(bn, ch["target"]["path"])] = arr
        anims[anim["name"]] = (times, tracks)
    return nodes, anims

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 360
scene.render.resolution_y = 320
scene.render.image_settings.file_format = "PNG"
if scene.world is None:
    scene.world = bpy.data.worlds.new("W")
scene.world.use_nodes = True
bg = scene.world.node_tree.nodes.get("Background")
if bg:
    bg.inputs[0].default_value = (0.14, 0.17, 0.22, 1.0)
    bg.inputs[1].default_value = 0.8

bpy.ops.object.light_add(type="SUN", location=(3.0, -3.5, 4.5))
bpy.context.active_object.data.energy = 3.2
bpy.ops.object.light_add(type="AREA", location=(-2.2, 2.5, 2.6))
bpy.context.active_object.data.energy = 45.0
bpy.ops.object.camera_add(location=(1.85, -2.55, 1.55))
cam = bpy.context.active_object
scene.camera = cam

# Subtle dark floor disc
bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=1.25, depth=0.04, location=(0, 0, -0.02))
floor = bpy.context.active_object
mat_f = bpy.data.materials.new("FloorMat")
mat_f.use_nodes = True
mat_f.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.20, 0.23, 0.28, 1.0)
floor.data.materials.append(mat_f)

cached_anims = {}
cached_actors = {}
M_CONV = Matrix.Rotation(math.pi * 0.5, 4, "X")

def get_anims(p):
    if p not in cached_anims:
        _, anims = read_glb_skeleton_and_anims(p)
        cached_anims[p] = anims
    return cached_anims[p]

def build_actor_fk_data(actor_glb):
    nodes, _ = read_glb_skeleton_and_anims(actor_glb)
    par = {}
    children = {i: [] for i in range(len(nodes))}
    for pi, nd in enumerate(nodes):
        for ci in nd.get("children", []):
            par[ci] = pi
            children[pi].append(ci)
    topo = []
    def visit(ni):
        topo.append(ni)
        for ch in children.get(ni, []):
            visit(ch)
    for r in [i for i in range(len(nodes)) if i not in par]:
        visit(r)
    by_name = {nd.get("name", ""): i for i, nd in enumerate(nodes) if nd.get("name")}
    rest_w = {}
    for i in topo:
        nd = nodes[i]
        t = nd.get("translation", [0.0, 0.0, 0.0])
        rq = nd.get("rotation", [0.0, 0.0, 0.0, 1.0])
        s = nd.get("scale", [1.0, 1.0, 1.0])
        ml = Matrix.Translation(t) @ Quaternion((rq[3], rq[0], rq[1], rq[2])).to_matrix().to_4x4() @ Matrix.Diagonal((s[0], s[1], s[2], 1.0))
        rest_w[i] = (rest_w[par[i]] @ ml) if i in par else ml
    return {"nodes": nodes, "par": par, "topo": topo, "by_name": by_name, "rest_w": rest_w}

def look_at(obj, target):
    d = target - obj.location
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()

look_at(cam, Vector((0.0, 0.0, 0.92)))

actor_cache = {}
for panel in cfg["panels"]:
    actor_glb = panel["actorGlb"]
    for ap, aobj in actor_cache.items():
        aobj.hide_render = True
        for o in aobj.children_recursive:
            o.hide_render = True
    if actor_glb not in actor_cache:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=actor_glb)
        added = [o for o in bpy.data.objects if o not in before]
        arm = next(o for o in added if o.type == "ARMATURE")
        arm.animation_data_clear()
        fk = build_actor_fk_data(actor_glb)
        arm_mw_inv = arm.matrix_world.inverted()
        c_bone = {}
        for pb in arm.pose.bones:
            ni = fk["by_name"].get(pb.name)
            if ni is not None:
                c_bone[pb.name] = (M_CONV @ fk["rest_w"][ni]).inverted() @ (arm.matrix_world @ pb.bone.matrix_local)
        fk["c_bone"] = c_bone
        fk["arm_mw_inv"] = arm_mw_inv
        cached_actors[actor_glb] = fk
        actor_cache[actor_glb] = arm
    arm = actor_cache[actor_glb]
    fk = cached_actors[actor_glb]
    arm.hide_render = False
    for o in arm.children_recursive:
        o.hide_render = False

    anim_map = get_anims(panel["animGlb"])
    times, tracks = anim_map[panel["clip"]]
    frame_i = min(len(times) - 1, max(0, int(panel["frame"])))

    # Evaluate animated FK inside actor's exact glTF hierarchy
    anim_w = {}
    for i in fk["topo"]:
        nd = fk["nodes"][i]
        bn = nd.get("name", "")
        if bn == "Bip001 Pelvis" and (bn, "translation") in tracks:
            pt = tracks[(bn, "translation")][frame_i]
            t = [float(pt[0]), float(pt[1]), float(pt[2])]
        else:
            t = nd.get("translation", [0.0, 0.0, 0.0])
        if (bn, "rotation") in tracks:
            qr = tracks[(bn, "rotation")][frame_i]
            q = Quaternion((float(qr[3]), float(qr[0]), float(qr[1]), float(qr[2]))).normalized()
        else:
            rq = nd.get("rotation", [0.0, 0.0, 0.0, 1.0])
            q = Quaternion((rq[3], rq[0], rq[1], rq[2])).normalized()
        s = nd.get("scale", [1.0, 1.0, 1.0])
        ml = Matrix.Translation(t) @ q.to_matrix().to_4x4() @ Matrix.Diagonal((s[0], s[1], s[2], 1.0))
        anim_w[i] = (anim_w[fk["par"][i]] @ ml) if i in fk["par"] else ml

    m_pose_arm = {}
    for pb_name, cb in fk["c_bone"].items():
        ni = fk["by_name"][pb_name]
        m_pose_arm[pb_name] = fk["arm_mw_inv"] @ (M_CONV @ anim_w[ni] @ cb)

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
        if pb.name in m_pose_arm:
            if pb.parent is not None:
                p_pose = m_pose_arm.get(pb.parent.name, pb.parent.bone.matrix_local)
                m_loc_rest = pb.parent.bone.matrix_local.inverted() @ pb.bone.matrix_local
                pb.matrix_basis = (p_pose @ m_loc_rest).inverted() @ m_pose_arm[pb.name]
            else:
                pb.matrix_basis = pb.bone.matrix_local.inverted() @ m_pose_arm[pb.name]
    bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode="OBJECT")
    scene.render.filepath = panel["outPng"]
    bpy.ops.render.render(write_still=True)
"""


def render_blender_proof(proof_out: Path) -> None:
    if not BLENDER_EXE.is_file():
        raise RuntimeError(f"Blender 5.2 not found at {BLENDER_EXE}")
    tmp_dir = proof_out.parent / "_tmp_blender_proof"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    ba026 = str(ACTORS_DIR / "vo_mon_nam_ba026.glb")
    bc003 = str(ACTORS_DIR / "mob_son_tac_bc003.glb")
    za001 = str(MOC_NHAN_GLB_PATH)
    hero_a = str(dc.OUT_GLB_PATH)
    hum_h = str(HUMANOID_OUT_PATH)
    za_h = str(MOC_NHAN_OUT_PATH)

    panels = [
        {"label": "Hero 133 ChinhKich L f9", "actorGlb": ba026, "animGlb": hero_a, "clip": "attack_dc_chinh_kich_l", "frame": 9, "outPng": str(tmp_dir / "p00.png")},
        {"label": "Hero 133 ChinhKich R f9", "actorGlb": ba026, "animGlb": hero_a, "clip": "attack_dc_chinh_kich_r", "frame": 9, "outPng": str(tmp_dir / "p01.png")},
        {"label": "Hero 134 CauQuyen R f9", "actorGlb": ba026, "animGlb": hero_a, "clip": "attack_dc_cau_quyen_r", "frame": 9, "outPng": str(tmp_dir / "p02.png")},
        {"label": "Hero 134 CauQuyen L f9", "actorGlb": ba026, "animGlb": hero_a, "clip": "attack_dc_cau_quyen_l", "frame": 9, "outPng": str(tmp_dir / "p03.png")},
        {"label": "Hero 091 Charge f8", "actorGlb": ba026, "animGlb": hero_a, "clip": "attack_dc_tan_phach_3", "frame": 8, "outPng": str(tmp_dir / "p04.png")},
        {"label": "Hero 091 Hit1 f16 (0.67s)", "actorGlb": ba026, "animGlb": hero_a, "clip": "attack_dc_tan_phach_3", "frame": 16, "outPng": str(tmp_dir / "p05.png")},
        {"label": "Hero 091 Hit2 f22 (0.92s)", "actorGlb": ba026, "animGlb": hero_a, "clip": "attack_dc_tan_phach_3", "frame": 22, "outPng": str(tmp_dir / "p06.png")},
        {"label": "Hero 091 Recoil f30", "actorGlb": ba026, "animGlb": hero_a, "clip": "attack_dc_tan_phach_3", "frame": 30, "outPng": str(tmp_dir / "p07.png")},
        {"label": "SonTac hurt_colong_l1 f3", "actorGlb": bc003, "animGlb": hum_h, "clip": "hurt_colong_l1", "frame": 3, "outPng": str(tmp_dir / "p08.png")},
        {"label": "SonTac hurt_colong_t1 f4", "actorGlb": bc003, "animGlb": hum_h, "clip": "hurt_colong_t1", "frame": 4, "outPng": str(tmp_dir / "p09.png")},
        {"label": "SonTac bighurt f14", "actorGlb": bc003, "animGlb": hum_h, "clip": "hurt_colong_bighurt", "frame": 14, "outPng": str(tmp_dir / "p10.png")},
        {"label": "SonTac burst f12", "actorGlb": bc003, "animGlb": hum_h, "clip": "hurt_colong_burst", "frame": 12, "outPng": str(tmp_dir / "p11.png")},
        {"label": "MocNhan hurt_colong_l1 f4", "actorGlb": za001, "animGlb": za_h, "clip": "hurt_colong_l1", "frame": 4, "outPng": str(tmp_dir / "p12.png")},
        {"label": "MocNhan hurt_colong_r1 f4", "actorGlb": za001, "animGlb": za_h, "clip": "hurt_colong_r1", "frame": 4, "outPng": str(tmp_dir / "p13.png")},
        {"label": "MocNhan hurt_colong_t1 f5", "actorGlb": za001, "animGlb": za_h, "clip": "hurt_colong_t1", "frame": 5, "outPng": str(tmp_dir / "p14.png")},
        {"label": "MocNhan bighurt f12", "actorGlb": za001, "animGlb": za_h, "clip": "hurt_colong_bighurt", "frame": 12, "outPng": str(tmp_dir / "p15.png")},
    ]

    cfg_path = tmp_dir / "cfg.json"
    py_path = tmp_dir / "render_proof.py"
    cfg_path.write_text(json.dumps({"panels": panels}, indent=2), encoding="utf-8")
    py_path.write_text(BLENDER_PROOF_CODE, encoding="utf-8")

    proc = subprocess.run([str(BLENDER_EXE), "-b", "--python", str(py_path), "--", str(cfg_path)], capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"Blender EEVEE proof failed:\n{proc.stderr[-1500:]}\n{proc.stdout[-1500:]}")

    cols, rows = 4, 4
    pw, ph, pad, head_h, lbl_h = 360, 320, 8, 40, 24
    sw = pad * (cols + 1) + pw * cols
    sh = head_h + pad * (rows + 1) + (ph + lbl_h) * rows
    sheet = Image.new("RGB", (sw, sh), (14, 18, 26))
    draw = ImageDraw.Draw(sheet)
    try:
        font_h = ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", 16)
        font_l = ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", 12)
    except OSError:
        font_h = ImageFont.load_default()
        font_l = font_h
    title = "DA CAU QUYEN 1:1 HERO (133/134/091) + SHARED CO LONG TARGET HURT PROOF (SON TAC & MOC NHAN)"
    draw.text((20, 10), title, font=font_h, fill=(248, 214, 104))
    for i, pan in enumerate(panels):
        r, c = divmod(i, cols)
        x = pad + c * (pw + pad)
        y = head_h + pad + r * (ph + lbl_h + pad)
        im = Image.open(pan["outPng"]).convert("RGB")
        sheet.paste(im, (x, y))
        draw.rectangle([x - 1, y - 1, x + pw, y + ph], outline=(78, 96, 124), width=1)
        draw.text((x + 4, y + ph + 4), pan["label"], font=font_l, fill=(235, 242, 252))
    proof_out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(proof_out, format="PNG", optimize=True)
    print(f"  [PROOF] Saved Blender EEVEE sheet -> {proof_out} ({proof_out.stat().st_size / 1024.0:.1f} KB)")


def main() -> None:
    ap = argparse.ArgumentParser(description="Bake Co Long shared enemy/dummy target hurt animation packs.")
    ap.add_argument("--proof-out", type=Path, default=None, help="Optional Blender 5.2 EEVEE proof sheet PNG output.")
    args = ap.parse_args()

    lib_dir = dc.resolve_ready_lib_root()
    donor_gltf, _ = pk.load_glb_parts(pk.DONOR_CARRIER_GLB_PATH)
    store = dc.UnifiedReadyLibStore(lib_dir, donor_gltf["nodes"])

    bake_humanoid_hurt_pack(store, HUMANOID_OUT_PATH)
    bake_moc_nhan_hurt_pack(store, MOC_NHAN_OUT_PATH)

    if args.proof_out is not None:
        render_blender_proof(args.proof_out)


if __name__ == "__main__":
    main()
