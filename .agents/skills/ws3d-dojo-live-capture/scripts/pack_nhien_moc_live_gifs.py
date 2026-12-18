"""Pack live Moc Nhan Dojo JPEG frame sequences into < 825 KB 16 FPS GIFs + 5x4 PNG proof sheet.

Drops the stale pre-RAF f_0000.jpg frame from each clip, builds a global MEDIANCUT palette
with Dither.NONE, encodes GIFs with disposal=1 under 825 KB, and writes nm_v8_dojo_proof.png.
"""

from __future__ import annotations

import glob
import os
import sys
from typing import Sequence

from PIL import Image, ImageDraw

SCRATCH_DIR = os.environ.get("CLOUD_SCRATCH_DIR", "/tmp")
PREFIX = os.environ.get("DOJO_PREFIX", "nm_v11")
SRC_ROOT = os.environ.get("DOJO_RAW_DIR", os.path.join(SCRATCH_DIR, "nhien_moc_dojo_v11"))
OUT_DIR = os.environ.get("DOJO_OUT_DIR", os.path.join(SCRATCH_DIR, "thieu_lam_nhien_moc_live_v11"))
PROOF_NAME = os.environ.get("DOJO_PROOF_NAME", f"{PREFIX}_dojo_proof.png")
MAX_GIF_KB = 825.0

CLIPS: tuple[tuple[str, str, int, int, list[int]], ...] = (
    ("slot1_tu_bi_1b", f"{PREFIX}_slot1_tu_bi_1b.gif", 390, 16, [5, 11, 18, 30]),
    ("slot2_bat_phuong_wave", f"{PREFIX}_slot2_bat_phuong_wave.gif", 410, 16, [8, 14, 17, 22]),
    ("slot3_nhat_thiem_x", f"{PREFIX}_slot3_nhat_thiem_x.gif", 390, 16, [7, 13, 18, 22]),
    ("slot4_phap_tuong_and_phach_tuyet", f"{PREFIX}_slot4_phap_tuong_phach_tuyet.gif", 360, 16, [12, 18, 41, 65]),
    ("slot4_khai_thien_1hp", f"{PREFIX}_slot4_khai_thien_1hp.gif", 355, 16, [28, 31, 36, 45]),
)


def build_global_palette(imgs: Sequence[Image.Image], colors: int) -> Image.Image:
    step = max(1, len(imgs) // 7)
    samples = list(imgs[::step][:7])
    w, h = samples[0].size
    sw, sh = min(160, w), min(100, h)
    atlas = Image.new("RGB", (sw * len(samples), sh))
    for i, im in enumerate(samples):
        atlas.paste(im.resize((sw, sh), Image.Resampling.BILINEAR), (i * sw, 0))
    return atlas.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)


def save_truecolor_webp(files: Sequence[str], out_webp_path: str, target_w: int, fps: int) -> float:
    tw = max(460, int(round(target_w * 1.24)))
    imgs: list[Image.Image] = []
    nh = tw
    for frame_path in files:
        with Image.open(frame_path) as raw_im:
            im = raw_im.convert("RGB")
        w, h = im.size
        nh = int(round(h * tw / w))
        imgs.append(im.resize((tw, nh), Image.Resampling.LANCZOS))
    dur = int(round(1000 / max(8, fps)))
    for q in (76, 68, 60):
        imgs[0].save(
            out_webp_path,
            format="WEBP",
            save_all=True,
            append_images=imgs[1:],
            duration=dur,
            loop=0,
            quality=q,
            method=4,
        )
        kb = os.path.getsize(out_webp_path) / 1024.0
        if kb <= 820.0 or q == 60:
            print(f"{os.path.basename(out_webp_path)}: {kb:.1f} KB ({len(imgs)}f, {tw}x{nh}, 24-bit TrueColor q={q})")
            return kb
    return 0.0


def save_gif(folder: str, out_name: str, target_w: int, fps: int) -> tuple[list[str], float]:
    files = sorted(glob.glob(os.path.join(SRC_ROOT, folder, "f_*.jpg")))
    if not files:
        return [], 0.0
    if len(files) > 2:
        # Drop pre-RAF stale f_0000.jpg ghost frame captured before first loop step
        files = files[1:]

    webp_name = out_name[:-4] + ".webp" if out_name.endswith(".gif") else out_name + ".webp"
    save_truecolor_webp(files, os.path.join(OUT_DIR, webp_name), target_w, fps)

    out_path = os.path.join(OUT_DIR, out_name)
    trials = [
        (1, 1.00, 72),
        (1, 0.90, 64),
        (1, 0.82, 56),
        (1, 0.76, 48),
        (2, 1.00, 72),
        (2, 0.90, 64),
    ]
    for step, w_scale, colors in trials:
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
        if kb < MAX_GIF_KB or (step == 2 and colors == 64):
            print(f"{out_name}: {kb:.1f} KB ({len(pal_frames)}f, {tw}x{nh}, {colors}c, step={step})")
            return files, kb

    return files, 0.0


def main() -> int:
    if "--help" in sys.argv or "-h" in sys.argv:
        print("Usage: python3 pack_nhien_moc_live_gifs.py")
        print("Env: CLOUD_SCRATCH_DIR, DOJO_RAW_DIR, DOJO_OUT_DIR, DOJO_PROOF_NAME")
        return 0

    os.makedirs(OUT_DIR, exist_ok=True)
    rows: list[list[Image.Image]] = []

    for folder, out_name, tw, fps, sample_idxs in CLIPS:
        files, _ = save_gif(folder, out_name, tw, fps)
        if not files:
            print(f"[SKIP] No frames found in {os.path.join(SRC_ROOT, folder)}")
            continue
        row_imgs: list[Image.Image] = []
        for idx in sample_idxs:
            chosen_file = files[min(idx, len(files) - 1)]
            with Image.open(chosen_file) as raw_im:
                im = raw_im.convert("RGB").resize((360, 215), Image.Resampling.LANCZOS)
            draw = ImageDraw.Draw(im)
            draw.rectangle([0, 0, 360, 22], fill=(16, 18, 24))
            draw.text((6, 4), f"{folder} | f{idx:02d}", fill=(255, 220, 120))
            row_imgs.append(im)
        rows.append(row_imgs)

    if not rows:
        print(f"[ERROR] No captured frame folders found under SRC_ROOT={SRC_ROOT}", file=sys.stderr)
        return 1

    sheet = Image.new("RGB", (360 * 4, 215 * len(rows)), (12, 14, 18))
    for r_idx, row_imgs in enumerate(rows):
        for c_idx, im in enumerate(row_imgs):
            sheet.paste(im, (c_idx * 360, r_idx * 215))

    proof_path = os.path.join(OUT_DIR, PROOF_NAME)
    sheet.save(proof_path)
    print("Saved proof sheet:", proof_path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
