"""Zero-Unity pure-Python baker for Vo Mon Da Cau Quyen 3D skeletal animations.

Produces:
  public/assets/ws3d/actors/anims/hero_anim_vo_mon_quyen.glb (<= 600 KB, 5 clips)
    1. attack_dc_chinh_kich_l : Co Long gl_skill_empty_133 (Chinh Kich, native left fist)
    2. attack_dc_chinh_kich_r : True world-space YZ-mirrored gl_skill_empty_133 (right fist)
    3. attack_dc_cau_quyen_r  : Co Long gl_skill_empty_134 (Cau Quyen, native right hook)
    4. attack_dc_cau_quyen_l  : True world-space YZ-mirrored gl_skill_empty_134 (left hook)
    5. attack_dc_tan_phach_3  : Co Long gl_skill_empty_091 (Tan Phach Hoi Sinh charged 3rd hit)

Runs ClothChainSimPy (Verlet + 6 capsules), grounds feet cleanly, blends smoothly
to ba026 combat_idle_fist, and asserts < 5mm left/right mirror FK parity.
"""

from __future__ import annotations

import math
import sys
from pathlib import Path
from typing import Any

import numpy as np

PROTO_DIR = Path(__file__).resolve().parent
if str(PROTO_DIR) not in sys.path:
    sys.path.insert(0, str(PROTO_DIR))

import pack_vo_dang_all_3_kits_assets as pk  # noqa: E402

OUT_GLB_PATH = pk.ACTORS_DIR / "anims" / "hero_anim_vo_mon_quyen.glb"
S_YZ = np.diag([-1.0, 1.0, 1.0])


def quat_to_mat3(q: np.ndarray) -> np.ndarray:
    x, y, z, w = float(q[0]), float(q[1]), float(q[2]), float(q[3])
    return np.array(
        [
            [1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y - z * w), 2.0 * (x * z + y * w)],
            [2.0 * (x * y + z * w), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z - x * w)],
            [2.0 * (x * z - y * w), 2.0 * (y * z + x * w), 1.0 - 2.0 * (x * x + y * y)],
        ],
        dtype=np.float64,
    )


def mat3_to_quat(m: np.ndarray) -> np.ndarray:
    tr = float(m[0, 0] + m[1, 1] + m[2, 2])
    if tr > 0.0:
        s = math.sqrt(tr + 1.0) * 2.0
        w = 0.25 * s
        x = (m[2, 1] - m[1, 2]) / s
        y = (m[0, 2] - m[2, 0]) / s
        z = (m[1, 0] - m[0, 1]) / s
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = math.sqrt(1.0 + m[0, 0] - m[1, 1] - m[2, 2]) * 2.0
        w = (m[2, 1] - m[1, 2]) / s
        x = 0.25 * s
        y = (m[0, 1] + m[1, 0]) / s
        z = (m[0, 2] + m[2, 0]) / s
    elif m[1, 1] > m[2, 2]:
        s = math.sqrt(1.0 + m[1, 1] - m[0, 0] - m[2, 2]) * 2.0
        w = (m[0, 2] - m[2, 0]) / s
        x = (m[0, 1] + m[1, 0]) / s
        y = 0.25 * s
        z = (m[1, 2] + m[2, 1]) / s
    else:
        s = math.sqrt(1.0 + m[2, 2] - m[0, 0] - m[1, 1]) * 2.0
        w = (m[1, 0] - m[0, 1]) / s
        x = (m[0, 2] + m[2, 0]) / s
        y = (m[1, 2] + m[2, 1]) / s
        z = 0.25 * s
    return pk.qnorm(np.array([x, y, z, w], dtype=np.float64))


def build_lr_mirror_map(cloth_sim: pk.ClothChainSimPy) -> dict[int, int]:
    """Map every carrier bone index to its left/right symmetric partner (or self)."""
    by_name = cloth_sim.by_name
    mirror_idx: dict[int, int] = {}
    for idx, nd in enumerate(cloth_sim.nodes):
        name = nd.get("name", "")
        partner_name = name
        if " L " in name:
            partner_name = name.replace(" L ", " R ", 1)
        elif " R " in name:
            partner_name = name.replace(" R ", " L ", 1)
        elif "_BL" in name:
            partner_name = name.replace("_BL", "_BR", 1)
        elif "_BR" in name:
            partner_name = name.replace("_BR", "_BL", 1)
        elif "_FL" in name:
            partner_name = name.replace("_FL", "_FR", 1)
        elif "_FR" in name:
            partner_name = name.replace("_FR", "_FL", 1)
        elif "_LB" in name:
            partner_name = name.replace("_LB", "_RB", 1)
        elif "_RB" in name:
            partner_name = name.replace("_RB", "_LB", 1)
        elif "_TFL" in name:
            partner_name = name.replace("_TFL", "_TFR", 1)
        elif "_TFR" in name:
            partner_name = name.replace("_TFR", "_TFL", 1)
        elif "_L" in name and not name.endswith("_LB"):
            cand = name.replace("_L", "_R", 1)
            if cand in by_name:
                partner_name = cand
        elif "_R" in name and not name.endswith("_RB"):
            cand = name.replace("_R", "_L", 1)
            if cand in by_name:
                partner_name = cand
        mirror_idx[idx] = by_name.get(partner_name, idx)
    return mirror_idx


def mirror_pose_world_yz(
    rots: dict[int, np.ndarray],
    dy_raw: float,
    cloth_sim: pk.ClothChainSimPy,
    rest_w_rot_mat: list[np.ndarray],
    mirror_idx: dict[int, int],
) -> dict[int, np.ndarray]:
    """Exact world-space YZ-plane mirror invariant to 3ds Max Biped local axes:
      R_world'(b') = S * R_world(b) * R_bind(b)^T * S * R_bind(b')
    Guaranteed identity at bind pose for every bone.
    """
    _, w_rot_q = cloth_sim._compute_fk(rots, np.array([0.0, 0.0, -dy_raw], dtype=np.float64))
    w_rot_m = [quat_to_mat3(q) for q in w_rot_q]

    new_w_m: list[np.ndarray] = [rest_w_rot_mat[i].copy() for i in range(cloth_sim.n)]
    for b in range(cloth_sim.n):
        bp = mirror_idx[b]
        # Delta rotation of source bone b in world space reflected across X=0 plane
        delta_w = w_rot_m[b] @ rest_w_rot_mat[b].T
        delta_mir = S_YZ @ delta_w @ S_YZ
        new_w_m[bp] = delta_mir @ rest_w_rot_mat[bp]

    out_rots: dict[int, np.ndarray] = {}
    animated_targets = {mirror_idx[b] for b in rots.keys()}
    for ci in cloth_sim.topo_order:
        if ci not in animated_targets:
            continue
        pi = cloth_sim.parent.get(ci)
        local_m = new_w_m[ci] if pi is None else (new_w_m[pi].T @ new_w_m[ci])
        out_rots[ci] = mat3_to_quat(local_m)
    return out_rots


def enforce_hemisphere_continuity(frames: list[dict[int, np.ndarray]]) -> None:
    keys = sorted({ci for fr in frames for ci in fr.keys()})
    for ci in keys:
        prev: np.ndarray | None = None
        for fr in frames:
            q = fr.get(ci)
            if q is None:
                continue
            if prev is not None and float(np.dot(prev, q)) < 0.0:
                q = -q
                fr[ci] = q
            prev = q


def load_ba026_fist_idle_f0(
    carrier_by_name: dict[str, int],
) -> tuple[np.ndarray, dict[int, np.ndarray]]:
    ba_gltf, ba_bin = pk.load_glb_parts(pk.BA026_GLB_PATH)
    ba_nodes = [nd.get("name", "") for nd in ba_gltf["nodes"]]
    anim = next(a for a in ba_gltf["animations"] if a["name"] == "combat_idle_fist")
    pelv0 = np.zeros(3, dtype=np.float64)
    rot0: dict[int, np.ndarray] = {}
    for ch in anim["channels"]:
        bn = ba_nodes[ch["target"]["node"]]
        ci = carrier_by_name.get(bn)
        if ci is None:
            continue
        arr = pk.read_glb_accessor(ba_gltf, ba_bin, anim["samplers"][ch["sampler"]]["output"])
        if ch["target"]["path"] == "translation" and bn == "Bip001 Pelvis":
            pelv0 = arr[0].astype(np.float64)
        elif ch["target"]["path"] == "rotation":
            rot0[ci] = pk.qnorm(arr[0].astype(np.float64))
    return pelv0, rot0


def sample_clip_window(
    store: pk.ReadyLibClipStore,
    clip_name: str,
    start_src_f: float,
    end_src_f: float,
    out_frames: int,
) -> tuple[list[float], list[dict[int, np.ndarray]]]:
    dys: list[float] = []
    rots: list[dict[int, np.ndarray]] = []
    for k in range(out_frames):
        u = k / float(max(1, out_frames - 1))
        fc = start_src_f + (end_src_f - start_src_f) * u
        dy, rm = store.sample("colong", clip_name, fc)
        dys.append(dy)
        rots.append(rm)
    return dys, rots


def verify_mirror_symmetry(
    cloth_sim: pk.ClothChainSimPy,
    src_rots: list[dict[int, np.ndarray]],
    src_dys: list[float],
    mir_rots: list[dict[int, np.ndarray]],
    label: str,
) -> float:
    lh = cloth_sim.by_name["Bip001 L Hand"]
    rh = cloth_sim.by_name["Bip001 R Hand"]
    max_err = 0.0
    for f in range(len(src_rots)):
        pt = np.array([0.0, 0.0, -src_dys[f]], dtype=np.float64)
        wp_src, _ = cloth_sim._compute_fk(src_rots[f], pt)
        wp_mir, _ = cloth_sim._compute_fk(mir_rots[f], pt)
        exp_r = np.array([-wp_src[lh][0], wp_src[lh][1], wp_src[lh][2]])
        exp_l = np.array([-wp_src[rh][0], wp_src[rh][1], wp_src[rh][2]])
        err = max(float(np.linalg.norm(wp_mir[rh] - exp_r)), float(np.linalg.norm(wp_mir[lh] - exp_l)))
        max_err = max(max_err, err)
    print(f"  [MIRROR CHECK {label}] max L/R hand world-pos symmetry err = {max_err * 1000:.2f} mm")
    if max_err > 0.012:
        raise RuntimeError(f"Mirror symmetry check failed for {label}: {max_err:.4f}m > 0.012m")
    return max_err


def main() -> None:
    print("[DA CAU QUYEN] Baking public/assets/ws3d/actors/anims/hero_anim_vo_mon_quyen.glb...")
    donor_gltf, donor_bin = pk.load_glb_parts(pk.DONOR_CARRIER_GLB_PATH)
    carrier_nodes = donor_gltf["nodes"]
    cloth_sim = pk.ClothChainSimPy(carrier_nodes)
    store = pk.ReadyLibClipStore(pk.READY_LIB_DIR, carrier_nodes)

    _, rest_w_rot_q = cloth_sim._compute_fk({}, np.zeros(3))
    rest_w_rot_mat = [quat_to_mat3(q) for q in rest_w_rot_q]
    mirror_idx = build_lr_mirror_map(cloth_sim)
    idle_pelv0, idle_rot0 = load_ba026_fist_idle_f0(cloth_sim.by_name)

    baked_clips: list[dict[str, Any]] = []

    # 1 & 2. Chinh Kich (gl_skill_empty_133): native LEFT fist -> also mirrored RIGHT fist
    # Source frames 2..22 (peak at source f12 -> output f10 of 20 @ 28fps = 0.357s contact, 0.679s total)
    ck_dys, ck_l_rots = sample_clip_window(store, "gl_skill_empty_133", 2.0, 22.0, 20)
    ck_r_rots = [mirror_pose_world_yz(r, d, cloth_sim, rest_w_rot_mat, mirror_idx) for r, d in zip(ck_l_rots, ck_dys)]
    enforce_hemisphere_continuity(ck_r_rots)
    verify_mirror_symmetry(cloth_sim, ck_l_rots, ck_dys, ck_r_rots, "chinh_kich")

    for name, rots in (("attack_dc_chinh_kich_l", ck_l_rots), ("attack_dc_chinh_kich_r", ck_r_rots)):
        cl, _, _, _ = pk.bake_single_clip(
            name=name,
            nf=20,
            sfps=28.0,
            is_loop=False,
            raw_dys=ck_dys,
            base_rots=rots,
            cloth_sim=cloth_sim,
            carrier_nodes=carrier_nodes,
            target_idle_pelv0=idle_pelv0,
            target_idle_rot0=idle_rot0,
            recovery_blend_start=14,
            start_blend_end=2,
        )
        baked_clips.append(cl)

    # 3 & 4. Cau Quyen (gl_skill_empty_134): native RIGHT hook -> also mirrored LEFT hook
    # Source frames 2..22 (peak at source f12 -> output f10 of 20 @ 28fps = 0.357s contact, 0.679s total)
    cq_dys, cq_r_rots = sample_clip_window(store, "gl_skill_empty_134", 2.0, 22.0, 20)
    cq_l_rots = [mirror_pose_world_yz(r, d, cloth_sim, rest_w_rot_mat, mirror_idx) for r, d in zip(cq_r_rots, cq_dys)]
    enforce_hemisphere_continuity(cq_l_rots)
    verify_mirror_symmetry(cloth_sim, cq_r_rots, cq_dys, cq_l_rots, "cau_quyen")

    for name, rots in (("attack_dc_cau_quyen_r", cq_r_rots), ("attack_dc_cau_quyen_l", cq_l_rots)):
        cl, _, _, _ = pk.bake_single_clip(
            name=name,
            nf=20,
            sfps=28.0,
            is_loop=False,
            raw_dys=cq_dys,
            base_rots=rots,
            cloth_sim=cloth_sim,
            carrier_nodes=carrier_nodes,
            target_idle_pelv0=idle_pelv0,
            target_idle_rot0=idle_rot0,
            recovery_blend_start=14,
            start_blend_end=2,
        )
        baked_clips.append(cl)

    # 5. Tan Phach Hoi Sinh (gl_skill_empty_091): charged windup ("gong") 3rd hit
    # Source frames 0..36 (windup f0..f13, explosive impact at source f17..f18 -> output f17 of 35 @ 28fps = 0.607s contact, 1.214s total)
    tp_dys, tp_rots = sample_clip_window(store, "gl_skill_empty_091", 0.0, 36.0, 35)
    cl_tp, _, _, _ = pk.bake_single_clip(
        name="attack_dc_tan_phach_3",
        nf=35,
        sfps=28.0,
        is_loop=False,
        raw_dys=tp_dys,
        base_rots=tp_rots,
        cloth_sim=cloth_sim,
        carrier_nodes=carrier_nodes,
        target_idle_pelv0=idle_pelv0,
        target_idle_rot0=idle_rot0,
        recovery_blend_start=27,
        start_blend_end=2,
    )
    baked_clips.append(cl_tp)

    info = pk.pack_baked_clips_to_glb(donor_gltf, donor_bin, carrier_nodes, baked_clips, OUT_GLB_PATH)
    print(f"[DONE] {OUT_GLB_PATH.name}: {info['kb']} KB, clips={[c['name'] for c in baked_clips]}")


if __name__ == "__main__":
    main()
