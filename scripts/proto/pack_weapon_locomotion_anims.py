"""Zero-Unity 1:1 Co Long baker for weapon-specific alternate locomotion clips (idle, walk, run).

Generates public/assets/ws3d/actors/anims/hero_anim_weapon_locomotion.glb containing:
  - walk_relaxed <- gl_m_walk001
  - run_relaxed  <- gl_m_run001
  - walk_fist    <- ev0602_empty_move00
  - run_fist     <- fight_empty_run001
  - walk_sword   <- ev0601_single_move00
  - run_sword    <- fight_single_run001
  - walk_saber   <- gl_k_walk001
  - run_saber    <- fight_single_run001
  - walk_staff   <- ev0601_both_move00
  - run_staff    <- fight_both_run001
  - combat_idle_dual <- m_each_idle00
  - walk_dual    <- ev0601_stand00_move00
  - run_dual     <- fight_each_run001
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import numpy as np

PROTO_DIR = Path(__file__).resolve().parent
if str(PROTO_DIR) not in sys.path:
    sys.path.insert(0, str(PROTO_DIR))

import pack_vo_dang_all_3_kits_assets as pk  # noqa: E402
from pack_vo_mon_da_cau_quyen_assets import UnifiedReadyLibStore, resolve_ready_lib_root  # noqa: E402

OUT_GLB_PATH = pk.ACTORS_DIR / "anims" / "hero_anim_weapon_locomotion.glb"

LOCO_SPECS: tuple[tuple[str, str], ...] = (
    # Out-of-combat random relaxed standing poses (weapon hidden).
    ("idle_relaxed_01", "gl_m_standa01"),
    ("idle_relaxed_02", "gl_m_standa02"),
    ("idle_relaxed_03", "gl_m_standa04"),
    ("idle_relaxed_04", "gl_m_standa05"),
    ("idle_relaxed_05", "m_stand00_await00"),
    ("idle_relaxed_06", "m_stand01_await00"),
    ("idle_relaxed_07", "m_stand03_await00"),
    # Unified out-of-combat leisurely walk and two-arm natural run (no guard, hero-rig native).
    ("walk_relaxed", "gl_m_walk001"),
    ("run_relaxed", "gl_m_run001"),
    # Auto-skill battle stances (shown only while in combat).
    ("stance_fist_brawler", "fight_empty_idle01"),
    ("stance_fist_steady", "fight_empty_idle02"),
    ("stance_fist_palm", "fight_empty_idle03"),
    ("stance_fist_shaolin", "fight_empty_idle05"),
    ("stance_sword_classic", "fight_single_idle01"),
    ("stance_sword_low", "fight_single_idle02"),
    ("stance_sword_taiji", "fight_single_idle06"),
    ("stance_saber_guard", "fight_single_idle04"),
    ("stance_saber_shoulder", "fight_single_idle05"),
    ("stance_staff_guard", "fight_both_idle002"),
    ("stance_dual_guard", "m_each_idle00"),
    # Weapon-specific combat walk/run clips on hero-rig-compatible stride curves.
    ("walk_fist", "ev0602_empty_move00"),
    ("run_fist", "fight_empty_run001"),
    ("walk_sword", "ev0601_single_move00"),
    ("run_sword", "fight_single_run001"),
    ("walk_saber", "gl_k_walk001"),
    ("run_saber", "fight_single_run001"),
    ("walk_staff", "ev0601_both_move00"),
    ("run_staff", "fight_both_run001"),
    ("combat_idle_dual", "m_each_idle00"),
    ("walk_dual", "ev0601_stand00_move00"),
    ("run_dual", "fight_each_run001"),
)


def main() -> None:
    lib_dir = resolve_ready_lib_root()
    print(f"[WEAPON LOCO] Using Ready Library: {lib_dir}")
    donor_gltf, donor_bin = pk.load_glb_parts(pk.DONOR_CARRIER_GLB_PATH)
    carrier_nodes = json.loads(json.dumps(donor_gltf["nodes"]))
    for nd in carrier_nodes:
        if nd.get("name") == "HeroSaberAnimRig":
            nd["name"] = "HeroWeaponLocoAnimRig"

    cloth_sim = pk.ClothChainSimPy(carrier_nodes)
    store = UnifiedReadyLibStore(lib_dir, carrier_nodes)
    pk.MAX_ANIM_PACK_BYTES = 16_000_000

    baked_clips: list[dict[str, Any]] = []
    for out_name, src_name in LOCO_SPECS:
        c = store.get_clip(src_name)
        nf = int(c["nf"])
        dys: list[float] = []
        rots: list[dict[int, np.ndarray]] = []
        for k in range(nf):
            dy, rm = store.sample(src_name, float(k))
            dys.append(dy)
            rots.append(rm)
        # Self-closing loop (target_idle=None so loop wraps smoothly back to its own stride f0).
        try:
            cl, _, _, st = pk.bake_single_clip(
                name=out_name,
                nf=nf,
                sfps=24.0,
                is_loop=True,
                raw_dys=dys,
                base_rots=rots,
                cloth_sim=cloth_sim,
                carrier_nodes=carrier_nodes,
                target_idle_pelv0=None,
                target_idle_rot0=None,
                recovery_blend_start=None,
                start_blend_end=None,
                root_xz_frames=None,
                require_idle_end=False,
            )
        except RuntimeError:
            cl, _, _, st = pk.bake_single_clip(
                name=out_name,
                nf=nf,
                sfps=24.0,
                is_loop=True,
                raw_dys=dys,
                base_rots=rots,
                cloth_sim=cloth_sim,
                carrier_nodes=carrier_nodes,
                target_idle_pelv0=None,
                target_idle_rot0=None,
                recovery_blend_start=None,
                start_blend_end=None,
                min_foot_z_target=0.185,
                root_xz_frames=None,
                require_idle_end=False,
            )
        print(f"  [LOCO] {out_name:22s} <- {src_name:20s}: {st['frames']}f @ 24fps, minFootY={st['minFootY']}m")
        baked_clips.append(cl)

    info = pk.pack_baked_clips_to_glb(donor_gltf, donor_bin, carrier_nodes, baked_clips, OUT_GLB_PATH)
    print(f"[DONE WEAPON LOCO] {OUT_GLB_PATH}: {info['kb']} KB, clips={[c['name'] for c in baked_clips]}")


if __name__ == "__main__":
    main()
