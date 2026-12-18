"""Pack live Moc Nhan Dojo v4 JPEG frame sequences for all 3 Vo Dang kits (15 clips) into < 825 KB 16 FPS GIFs
and generate 4 high-res 24-bit RGB visual inspection contact sheets for view_file review:
  1. proof_v4_bo1.png  (Cast #1 & Cast #2 DoubleSide 3D Taiji + Yin/Yang fish split + f00 reset + Luu Van / Tu Phuong)
  2. proof_v4_bo2.png  (HL-Q5 golden clones, HL-Q6 open courtyard 1784->1916->1784, ORIG-6A golden swirl/burst, CL-R2 8 stations)
  3. proof_v4_bo3a.png (6 rows for 1..6 MP-scaled wp2005a Kiem Chi piercing hits + 1/8..6/8 foot Bagua)
  4. proof_v4_bo3b.png (W pure 7-Star Big Dipper + 7 wp2005a, E 1810->1948 backleap, R 8/8 Bagua -> 3.1x wp2005a Dai Kiem)
"""

from __future__ import annotations

import argparse
import glob
import os
import sys
from typing import Sequence

from PIL import Image, ImageDraw

REPO_ROOT = os.environ.get("CLOUD_REPO_ROOT", os.getcwd())
SCRATCH_DIR = os.environ.get("CLOUD_SCRATCH_DIR", os.path.join(REPO_ROOT, ".tmp_dojo"))
SRC_ROOT = os.environ.get("DOJO_RAW_DIR", os.path.join(SCRATCH_DIR, "vo_dang_all3_raw_v2"))
OUT_DIR = os.environ.get("DOJO_OUT_DIR", os.path.join(SCRATCH_DIR, "vo_dang_all3_live_v2"))
MAX_GIF_KB = 820.0

# (kit_tag, folder_name, out_gif_name, target_width_px, fps)
CLIPS: tuple[tuple[str, str, str, int, int], ...] = (
    # Kit #1: Thai Cuc Vo Chieu
    ("1", "vd1_v2_lac_anh_2casts", "vd1_v2_lac_anh_2casts.gif", 400, 16),
    ("1", "vd1_v2_luu_van_tu_phuong", "vd1_v2_luu_van_tu_phuong.gif", 390, 16),
    # Kit #2: Luong Nghi Hoa Kinh
    ("2", "vd2_v2_normal_parry_du_long", "vd2_v2_normal_parry_du_long.gif", 395, 16),
    ("2", "vd2_v2_perfect_parry_du_than", "vd2_v2_perfect_parry_du_than.gif", 395, 16),
    ("2", "vd2_v2_di_hoa_orig6a", "vd2_v2_di_hoa_orig6a.gif", 400, 16),
    ("2", "vd2_v2_bagua_8quai_da_ty", "vd2_v2_bagua_8quai_da_ty.gif", 385, 16),
    # Kit #3A: Chan Vo That Tiet - 1..6 Hit Selector
    ("3a", "vd3_v2_kc1_hit1", "vd3_v2_kc1_hit1.gif", 400, 16),
    ("3a", "vd3_v2_kc1_hit2", "vd3_v2_kc1_hit2.gif", 400, 16),
    ("3a", "vd3_v2_kc1_hit3", "vd3_v2_kc1_hit3.gif", 395, 16),
    ("3a", "vd3_v2_kc1_hit4", "vd3_v2_kc1_hit4.gif", 395, 16),
    ("3a", "vd3_v2_kc1_hit5", "vd3_v2_kc1_hit5.gif", 390, 16),
    ("3a", "vd3_v2_kc1_hit6", "vd3_v2_kc1_hit6.gif", 390, 16),
    # Kit #3B: Chan Vo That Tiet - Separate W, E, R
    ("3b", "vd3_v2_w_that_tinh_prison", "vd3_v2_w_that_tinh_prison.gif", 390, 16),
    ("3b", "vd3_v2_e_dap_hac_backleap", "vd3_v2_e_dap_hac_backleap.gif", 410, 16),
    ("3b", "vd3_v2_r_target_bagua_8hit_dai_kiem", "vd3_v2_r_target_bagua_8hit_dai_kiem.gif", 395, 16),
)

# Each proof sheet: (kit_tag, filename, cell_w, cell_h, rows_of_4_panels[(folder, frame_idx_in_trimmed, label)])
PROOF_SHEETS: tuple[tuple[str, str, int, int, tuple[tuple[tuple[str, int, str], ...], ...]], ...] = (
    (
        "1",
        "proof_v4_bo1.png",
        360,
        214,
        (
            (
                ("vd1_v2_lac_anh_2casts", 5, "Cast#1 ~f07: DoubleSide 3D Taiji"),
                ("vd1_v2_lac_anh_2casts", 14, "Cast#1 ~f21: Yin/Yang Fish Split"),
                ("vd1_v2_lac_anh_2casts", 32, "Cast#2 ~f07: DoubleSide 3D Taiji"),
                ("vd1_v2_lac_anh_2casts", 41, "Cast#2 ~f21: Yin/Yang Fish Split"),
            ),
            (
                ("vd1_v2_lac_anh_2casts", 25, "Pre-Cast#2 Stance (1.61s)"),
                ("vd1_v2_lac_anh_2casts", 27, "Cast#2 f00 Reset Start"),
                ("vd1_v2_lac_anh_2casts", 44, "Cast#2 S-Curve Uncoil Split"),
                ("vd1_v2_lac_anh_2casts", 56, "Clean Return to Sword Idle"),
            ),
            (
                ("vd1_v2_luu_van_tu_phuong", 3, "[2]W Ribbons + [3]E Glide #1"),
                ("vd1_v2_luu_van_tu_phuong", 14, "[3]E Flank Glide #2 (Quadrants)"),
                ("vd1_v2_luu_van_tu_phuong", 24, "[3]E Flank Glide #3"),
                ("vd1_v2_luu_van_tu_phuong", 36, "[4]R Tu Phuong Quy Nhat Burst"),
            ),
        ),
    ),
    (
        "2",
        "proof_v8_bo2.png",
        360,
        214,
        (
            (
                ("vd2_v2_normal_parry_du_long", 10, "HL-Q5 1.50s Bagua + Hero Ghost"),
                ("vd2_v2_normal_parry_du_long", 15, "HL-Q5 Translucent Ghost Trail"),
                ("vd2_v2_normal_parry_du_long", 22, "HL-Q5 Golden Qi-Dust Burst"),
                ("vd2_v2_normal_parry_du_long", 34, "HL-Q5 Complete Return (0 Cut)"),
            ),
            (
                ("vd2_v2_perfect_parry_du_than", 7, "HL-Q6 Front Hero Ghost + Behind!"),
                ("vd2_v2_perfect_parry_du_than", 10, "HL-Q6 1.48s Rear Strike #1/#2"),
                ("vd2_v2_perfect_parry_du_than", 16, "HL-Q6 Twin-Palm Cone (0 Overlap)"),
                ("vd2_v2_perfect_parry_du_than", 30, "HL-Q6 Complete Return (0 Cut)"),
            ),
            (
                ("vd2_v2_di_hoa_orig6a", 9, "[2]W ORIG-6A Wide Slate-Gold Swirl"),
                ("vd2_v2_di_hoa_orig6a", 15, "[2]W ORIG-6A Hand Qi Gather"),
                ("vd2_v2_di_hoa_orig6a", 21, "[2]W ORIG-6A Cloud + Tall Sunburst!"),
                ("vd2_v2_di_hoa_orig6a", 34, "[2]W Embers + [3]E Yin-Yang Mark"),
            ),
            (
                ("vd2_v2_bagua_8quai_da_ty", 4, "[4]R Bagua Open + Station #1"),
                ("vd2_v2_bagua_8quai_da_ty", 15, "[4]R Station #4 Pale-Gold Fists"),
                ("vd2_v2_bagua_8quai_da_ty", 28, "[4]R Station #7 Blink Barrage"),
                ("vd2_v2_bagua_8quai_da_ty", 43, "[4]R 64-Palm Finisher & Return"),
            ),
        ),
    ),
    (
        "3a",
        "proof_v4_bo3a.png",
        340,
        198,
        (
            (
                ("vd3_v2_kc1_hit1", 0, "1 Hit: 1 wp2005a Back Sword"),
                ("vd3_v2_kc1_hit1", 6, "1 Hit: Pierce Sword-Qi #1 (f07)"),
                ("vd3_v2_kc1_hit1", 11, "1 Hit: Target Foot Bagua 1/8"),
                ("vd3_v2_kc1_hit1", 24, "1 Hit: Return Kiem Chi Idle"),
            ),
            (
                ("vd3_v2_kc1_hit2", 0, "2 Hits: 2 wp2005a Back Swords"),
                ("vd3_v2_kc1_hit2", 6, "2 Hits: Pierce Launch #1"),
                ("vd3_v2_kc1_hit2", 14, "2 Hits: Pierce #2 (2/8 Bagua)"),
                ("vd3_v2_kc1_hit2", 30, "2 Hits: Return Kiem Chi Idle"),
            ),
            (
                ("vd3_v2_kc1_hit3", 0, "3 Hits: 3 wp2005a Back Swords"),
                ("vd3_v2_kc1_hit3", 6, "3 Hits: Pierce Launch #1"),
                ("vd3_v2_kc1_hit3", 19, "3 Hits: Pierce #3 (3/8 Bagua)"),
                ("vd3_v2_kc1_hit3", 36, "3 Hits: Return Kiem Chi Idle"),
            ),
            (
                ("vd3_v2_kc1_hit4", 0, "4 Hits: 4 wp2005a Back Swords"),
                ("vd3_v2_kc1_hit4", 7, "4 Hits: Pierce Launch #1"),
                ("vd3_v2_kc1_hit4", 24, "4 Hits: Pierce #4 (4/8 Bagua)"),
                ("vd3_v2_kc1_hit4", 42, "4 Hits: Return Kiem Chi Idle"),
            ),
            (
                ("vd3_v2_kc1_hit5", 0, "5 Hits: 5 wp2005a Back Swords"),
                ("vd3_v2_kc1_hit5", 8, "5 Hits: Pierce Launch #2"),
                ("vd3_v2_kc1_hit5", 29, "5 Hits: Pierce #5 (5/8 Bagua)"),
                ("vd3_v2_kc1_hit5", 48, "5 Hits: Return Kiem Chi Idle"),
            ),
            (
                ("vd3_v2_kc1_hit6", 0, "6 Hits: 6 wp2005a Back Swords"),
                ("vd3_v2_kc1_hit6", 8, "6 Hits: Pierce Launch #2"),
                ("vd3_v2_kc1_hit6", 35, "6 Hits: Pierce #6 (6/8 Bagua)"),
                ("vd3_v2_kc1_hit6", 56, "6 Hits: Return Kiem Chi Idle"),
            ),
        ),
    ),
    (
        "3b",
        "proof_v4_bo3b.png",
        360,
        214,
        (
            (
                ("vd3_v2_w_that_tinh_prison", 5, "[2]W KC-6 + Pure 7-Star Dipper"),
                ("vd3_v2_w_that_tinh_prison", 17, "[2]W wp2005a Swords #1-#2 Plunge"),
                ("vd3_v2_w_that_tinh_prison", 33, "[2]W wp2005a #4-#5 Planted + DoT"),
                ("vd3_v2_w_that_tinh_prison", 49, "[2]W All 7/7 wp2005a Planted"),
            ),
            (
                ("vd3_v2_e_dap_hac_backleap", 0, "[3]E Start x=1810 Facing West"),
                ("vd3_v2_e_dap_hac_backleap", 5, "[3]E High Backleap + Wind Step #1"),
                ("vd3_v2_e_dap_hac_backleap", 11, "[3]E Mid-Air Wind Step #2"),
                ("vd3_v2_e_dap_hac_backleap", 24, "[3]E Landed x~1948 (+138px East)"),
            ),
            (
                ("vd3_v2_r_target_bagua_8hit_dai_kiem", 0, "[4]R Pre-Seed 5/8 + Low MP"),
                ("vd3_v2_r_target_bagua_8hit_dai_kiem", 8, "[4]R Foot Bagua 6/8 -> 7/8"),
                ("vd3_v2_r_target_bagua_8hit_dai_kiem", 16, "[4]R 8/8: 3.1x wp2005a Dai Kiem!"),
                ("vd3_v2_r_target_bagua_8hit_dai_kiem", 28, "[4]R Aftermath + +45% MaxMP Refill"),
            ),
        ),
    ),
)


def list_trimmed_frames(src_root: str, folder: str) -> list[str]:
    files = sorted(glob.glob(os.path.join(src_root, folder, "f_*.jpg")))
    if len(files) > 2:
        files = files[1:]
    return files


def build_global_palette(imgs: Sequence[Image.Image], colors: int) -> Image.Image:
    step = max(1, len(imgs) // 7)
    samples = list(imgs[::step][:7])
    w, h = samples[0].size
    sw, sh = min(160, w), min(100, h)
    atlas = Image.new("RGB", (sw * len(samples), sh))
    for i, im in enumerate(samples):
        atlas.paste(im.resize((sw, sh), Image.Resampling.BILINEAR), (i * sw, 0))
    return atlas.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)


def save_gif(src_root: str, out_dir: str, folder: str, out_name: str, target_w: int, fps: int) -> tuple[list[str], float]:
    files = list_trimmed_frames(src_root, folder)
    if not files:
        return [], 0.0

    out_path = os.path.join(out_dir, out_name)
    trials = [
        (1, 1.00, 72),
        (1, 0.90, 64),
        (1, 0.82, 56),
        (1, 0.74, 48),
        (1, 0.66, 42),
        (2, 1.00, 72),
        (2, 0.90, 64),
        (2, 0.80, 52),
        (2, 0.72, 46),
        (2, 0.64, 40),
    ]
    for idx_trial, (step, w_scale, colors) in enumerate(trials):
        chosen = files[::step]
        tw = int(round(target_w * w_scale))
        imgs: list[Image.Image] = []
        nh = tw
        for frame_path in chosen:
            with Image.open(frame_path) as raw_im:
                im = raw_im.convert("RGB")
            w, h = im.size
            nh = int(round(h * tw / w))
            imgs.append(im.resize((tw, nh), Image.Resampling.LANCZOS))

        pal_ref = build_global_palette(imgs, colors)
        pal_frames = [im.quantize(palette=pal_ref, dither=Image.Dither.NONE) for im in imgs]
        dur = int(round(1000 / max(8, fps / step)))
        pal_frames[0].save(
            out_path,
            save_all=True,
            append_images=pal_frames[1:],
            duration=dur,
            loop=0,
            optimize=True,
            disposal=1,
        )
        kb = os.path.getsize(out_path) / 1024.0
        if kb < MAX_GIF_KB or idx_trial == len(trials) - 1:
            print(f"{out_name}: {kb:.1f} KB ({len(pal_frames)}f, {tw}x{nh}, {colors}c, step={step})")
            return files, kb

    return files, 0.0


def build_contact_sheet(
    out_dir: str,
    out_filename: str,
    cw: int,
    ch: int,
    rows_spec: Sequence[Sequence[tuple[str, int, str]]],
    files_by_folder: dict[str, list[str]],
) -> bool:
    rendered_rows: list[list[Image.Image]] = []
    for row_panels in rows_spec:
        if any(not files_by_folder.get(folder) for folder, _, _ in row_panels):
            return False
        row_imgs: list[Image.Image] = []
        for folder, frame_idx, label in row_panels:
            files = files_by_folder[folder]
            clamped_idx = min(max(0, frame_idx), len(files) - 1)
            chosen_file = files[clamped_idx]
            with Image.open(chosen_file) as raw_im:
                im = raw_im.convert("RGB").resize((cw, ch), Image.Resampling.LANCZOS)
            draw = ImageDraw.Draw(im)
            draw.rectangle([0, 0, cw, 22], fill=(12, 16, 24))
            draw.line([(0, 22), (cw, 22)], fill=(214, 178, 94), width=1)
            draw.text((6, 4), f"{label} [f{clamped_idx + 1:02d}]", fill=(255, 228, 138))
            row_imgs.append(im)
        rendered_rows.append(row_imgs)

    if not rendered_rows:
        return False

    cols = max(len(r) for r in rendered_rows)
    sheet = Image.new("RGB", (cw * cols, ch * len(rendered_rows)), (12, 14, 18))
    for r_idx, row_imgs in enumerate(rendered_rows):
        for c_idx, im in enumerate(row_imgs):
            sheet.paste(im, (c_idx * cw, r_idx * ch))
            if c_idx > 0:
                draw_s = ImageDraw.Draw(sheet)
                draw_s.line([(c_idx * cw, r_idx * ch), (c_idx * cw, (r_idx + 1) * ch)], fill=(44, 52, 68), width=1)
        if r_idx > 0:
            draw_s = ImageDraw.Draw(sheet)
            draw_s.line([(0, r_idx * ch), (cw * cols, r_idx * ch)], fill=(64, 76, 96), width=1)

    proof_path = os.path.join(out_dir, out_filename)
    sheet.save(proof_path, format="PNG", optimize=True)
    print(f"Saved 24-bit RGB proof sheet: {proof_path} ({os.path.getsize(proof_path) / 1024.0:.1f} KB)")
    return True


def matches_kit_filter(kit_tag: str, only_kit: str | None) -> bool:
    if not only_kit:
        return True
    norm = only_kit.strip().lower()
    if norm == "3":
        return kit_tag in ("3a", "3b")
    return kit_tag == norm


def parse_args(argv: Sequence[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Pack Vo Dang v4 Dojo GIFs and per-kit 24-bit RGB proof sheets")
    parser.add_argument("--raw-dir", default=SRC_ROOT, help="Directory containing per-clip f_*.jpg folders")
    parser.add_argument("--out-dir", default=OUT_DIR, help="Output directory for GIFs and proof_v4_bo*.png sheets")
    parser.add_argument("--kit", default=None, help="Optional kit filter: 1, 2, 3, 3a, or 3b")
    parser.add_argument("--clip", default=None, help="Optional single clip folder name filter")
    return parser.parse_args(argv)


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv if argv is not None else sys.argv[1:])
    os.makedirs(args.out_dir, exist_ok=True)
    files_by_folder: dict[str, list[str]] = {}
    packed_count = 0

    for kit_tag, folder, out_name, tw, fps in CLIPS:
        existing = list_trimmed_frames(args.raw_dir, folder)
        if existing:
            files_by_folder[folder] = existing
        if args.clip and folder != args.clip:
            continue
        if not matches_kit_filter(kit_tag, args.kit):
            continue
        files, _ = save_gif(args.raw_dir, args.out_dir, folder, out_name, tw, fps)
        if not files:
            print(f"[SKIP] No frames found in {os.path.join(args.raw_dir, folder)}")
            continue
        files_by_folder[folder] = files
        packed_count += 1

    if packed_count == 0:
        print(f"[ERROR] No captured frame folders found under raw_dir={args.raw_dir}", file=sys.stderr)
        return 1

    for kit_tag, proof_name, cw, ch, rows_spec in PROOF_SHEETS:
        if args.kit and not matches_kit_filter(kit_tag, args.kit):
            continue
        if args.clip and all(folder != args.clip for row in rows_spec for folder, _, _ in row):
            continue
        if not build_contact_sheet(args.out_dir, proof_name, cw, ch, rows_spec, files_by_folder):
            print(f"[SKIP PROOF] {proof_name} (waiting for remaining clip folders in group)")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
