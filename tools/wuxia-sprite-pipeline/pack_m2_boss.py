"""Pack M2 Breakthrough Boss `boss_tam_ma_tong_su` (bb025 + wp2013a) into Level B 128px format.

Staged strictly in art-source/wuxia-sprite-packs/boss_tam_ma_tong_su/ and _previews/m2_*
pending coordinator & user visual inspection (NEVER published to public/assets/sprites/).
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from pack_wave1_m1 import ACTION_FPS_MAP, ACTION_ORDER, _emit_char_preview_board_and_gif  # noqa: E402
from wuxia_pipeline.constants import CELL_SIZE, DIRECTIONS_8, compute_foot_pivot, load_pipeline_config  # noqa: E402
from wuxia_pipeline.level_b_core import (  # noqa: E402
    assert_frame_hygiene,
    build_horizontal_sprite_sheet,
    build_master_palette,
    build_pack_manifest,
    prepare_pixel_frame,
    quantize_frame_indices,
)


def _load_continuous_boss_seq(frame_dir: Path, n_frames: int, target_res: int) -> list[tuple[np.ndarray, np.ndarray]]:
    """Load sequence keeping thin oblique sword edges continuous via 8-connected alpha bridge."""
    seq: list[tuple[np.ndarray, np.ndarray]] = []
    for k in range(n_frames):
        fp = frame_dir / f"f_{k:02d}.png"
        if not fp.is_file():
            raise FileNotFoundError(f"Missing raw frame: {fp}")
        with Image.open(fp) as raw_im:
            rgb, mask = prepare_pixel_frame(raw_im, target_res=target_res)
            # Recover diagonal blade pixels >= 0.22 box alpha that touch the silhouette via 8-connectivity
            arr = np.asarray(raw_im.convert("RGBA"), dtype=np.float32) / 255.0
            a = arr[:, :, 3]
            a_rs = np.asarray(Image.fromarray(a, mode="F").resize((target_res, target_res), Image.Resampling.BOX), dtype=np.float32)
            rgb_pm = arr[:, :, :3] * a[:, :, None]
            valid = a_rs > 0.05
            denom = np.where(valid, a_rs, 1.0)
            rgb_box = np.stack([
                np.where(valid, np.asarray(Image.fromarray(rgb_pm[:, :, ch], mode="F").resize((target_res, target_res), Image.Resampling.BOX), dtype=np.float32) / denom, 0.0)
                for ch in range(3)
            ], axis=2)

            thin_cand = a_rs >= 0.22
            nb8 = np.zeros_like(mask, dtype=bool)
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if dy == 0 and dx == 0:
                        continue
                    ys_dst = slice(max(0, dy), target_res + min(0, dy))
                    xs_dst = slice(max(0, dx), target_res + min(0, dx))
                    ys_src = slice(max(0, -dy), target_res + min(0, -dy))
                    xs_src = slice(max(0, -dx), target_res + min(0, -dx))
                    nb8[ys_dst, xs_dst] |= thin_cand[ys_src, xs_src]
            # Keep original mask + thin continuous candidates (excluding completely isolated specks)
            merged_mask = mask | (thin_cand & nb8)
            merged_mask[:2, :] = False
            merged_mask[-2:, :] = False
            merged_mask[:, :2] = False
            merged_mask[:, -2:] = False

            added = merged_mask & ~mask
            rgb_final = np.where(added[:, :, None], np.clip(rgb_box, 0.0, 1.0), rgb)
            rgb_final = np.where(merged_mask[:, :, None], rgb_final, 0.0)
            seq.append((rgb_final, merged_mask))
    return seq


def _pack_boss_with_bridge(
    pack_id: str,
    display_name: str,
    raw_root: Path,
    packs_root: Path,
    action_counts: dict[str, int],
) -> tuple[dict[tuple[str, str], list[Image.Image]], dict[str, float]]:
    prep: dict[tuple[str, str], list[tuple[np.ndarray, np.ndarray]]] = {}
    pooled: list[tuple[np.ndarray, np.ndarray]] = []
    for act in ACTION_ORDER:
        n_frames = action_counts[act]
        for dir_key in DIRECTIONS_8:
            seq = _load_continuous_boss_seq(raw_root / act / dir_key / "mono", n_frames, CELL_SIZE)
            prep[(act, dir_key)] = seq
            pooled.extend(seq)

    pal = build_master_palette(pooled, colors=36)
    out_dir = packs_root / pack_id
    sheets_dir = out_dir / "sheets"
    sheets_dir.mkdir(parents=True, exist_ok=True)

    manifest_actions: dict[str, Any] = {}
    comp_cache: dict[tuple[str, str], list[Image.Image]] = {}
    for act in ACTION_ORDER:
        n_frames = action_counts[act]
        fps, is_loop = ACTION_FPS_MAP[act]
        dir_entries: dict[str, Any] = {}
        for dir_key in DIRECTIONS_8:
            comp_frames: list[Image.Image] = []
            for k, (rgb, mask) in enumerate(prep[(act, dir_key)]):
                rgba, _ = quantize_frame_indices(rgb, mask, pal, with_outline=True)
                assert_frame_hygiene(rgba, f"{pack_id}/{act}/{dir_key}/f_{k:02d}", check_border_clip=True)
                comp_frames.append(Image.fromarray(rgba, mode="RGBA"))
            comp_cache[(act, dir_key)] = comp_frames
            fn = f"{act}_{dir_key}_composite.png"
            build_horizontal_sprite_sheet(comp_frames).save(sheets_dir / fn)
            dir_entries[dir_key] = {"composite": f"sheets/{fn}"}
        manifest_actions[act] = {
            "fps": fps,
            "loop": is_loop,
            "frameCount": n_frames,
            "directions": dir_entries,
        }

    pivot = compute_foot_pivot()
    manifest = build_pack_manifest(
        pack_id=pack_id,
        display_name=display_name,
        character_code="bb025",
        cell_size=CELL_SIZE,
        foot_pivot=pivot,
        actions=manifest_actions,
    )
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"PACKED {pack_id} -> {out_dir / 'manifest.json'}")
    return comp_cache, pivot


def main() -> None:
    parser = argparse.ArgumentParser(description="Pack M2 Boss boss_tam_ma_tong_su Level B sprites + previews.")
    parser.add_argument("--config", type=Path, default=SCRIPT_DIR / "work" / "config.json")
    args = parser.parse_args()

    cfg = load_pipeline_config(args.config)
    work_dir = Path(cfg["work_dir"])
    packs_root = Path(cfg["output_packs_dir"])
    previews_dir = packs_root / "_previews"
    previews_dir.mkdir(parents=True, exist_ok=True)

    rep_path = work_dir / "bake-wave1-bb025-report.json"
    rep = json.loads(rep_path.read_text(encoding="utf-8"))
    counts = {it["action"]: int(it["frameCount"]) for it in rep.get("wave1", []) if it.get("code") == "bb025"}
    if not counts:
        raise RuntimeError(f"Missing bb025 actions in {rep_path}")

    pack_id = "boss_tam_ma_tong_su"
    comp, piv = _pack_boss_with_bridge(
        pack_id,
        "Tam Ma Tong Su (bb025 + wp2013a)",
        work_dir / "_raw_m2" / "bb025",
        packs_root,
        counts,
    )
    _emit_char_preview_board_and_gif(
        pack_id,
        "M2 Boss: Tam Ma Tong Su (bb025 + wp2013a) - Level B 128px (7 poses x 8 dirs, STAGED)",
        comp,
        piv["y"],
        previews_dir,
    )

    shutil.copy2(previews_dir / f"{pack_id}_board.png", previews_dir / f"m2_{pack_id}_board.png")
    shutil.copy2(previews_dir / f"{pack_id}.gif", previews_dir / f"m2_{pack_id}.gif")
    print(f"PACK_M2_BOSS_STAGED -> {packs_root / pack_id}")


if __name__ == "__main__":
    main()
