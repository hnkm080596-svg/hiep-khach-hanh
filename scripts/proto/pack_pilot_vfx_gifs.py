#!/usr/bin/env python3
"""Pack Pilot #1 (Kiếm Pháp Võ Ý) and Pilot #2 (Lăng Ba Vi Bộ) JPEGs into <825 KB 16 FPS GIFs + 8-frame strips."""

import glob
import os
import shutil
from PIL import Image, ImageDraw

RAW_ROOT = r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\scratch\pilot_vfx\raw"
OUT_SCRATCH = r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\scratch\pilot_vfx"
OUT_ARTIFACT = r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872"
MAX_GIF_KB = 825.0

SPECS = [
    ("pilot_kiem_voy", "pilot_kiem_voy_v2.gif", "pilot_kiem_voy_strip.png", 460, 16, [0, 2, 3, 4, 5, 6, 8, 12]),
    ("pilot_lang_ba", "pilot_lang_ba_v2.gif", "pilot_lang_ba_strip.png", 500, 16, [0, 1, 2, 3, 4, 6, 9, 13]),
]


def build_global_palette(imgs, colors):
    step = max(1, len(imgs) // 7)
    samples = list(imgs[::step][:7])
    w, h = samples[0].size
    sw, sh = min(180, w), min(120, h)
    atlas = Image.new("RGB", (sw * len(samples), sh))
    for i, im in enumerate(samples):
        atlas.paste(im.resize((sw, sh), Image.Resampling.BILINEAR), (i * sw, 0))
    return atlas.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)


def main():
    os.makedirs(OUT_SCRATCH, exist_ok=True)
    for folder, gif_name, strip_name, target_w, fps, pick_idxs in SPECS:
        files = sorted(glob.glob(os.path.join(RAW_ROOT, folder, "f_*.jpg")))
        if len(files) <= 2:
            raise RuntimeError(f"Missing frames for {folder}")
        # Drop f_0000 stale pre-RAF ghost frame
        files = files[1:]

        out_gif = os.path.join(OUT_SCRATCH, gif_name)
        trials = [(1, 1.00, 128), (1, 0.92, 96), (1, 0.85, 72), (1, 0.78, 56)]
        for step, w_scale, colors in trials:
            chosen = files[::step]
            tw = int(round(target_w * w_scale))
            imgs = []
            for fp in chosen:
                with Image.open(fp) as raw:
                    im = raw.convert("RGB")
                w, h = im.size
                nh = int(round(h * tw / w))
                imgs.append(im.resize((tw, nh), Image.Resampling.LANCZOS))
            pal = build_global_palette(imgs, colors)
            pal_frames = [im.quantize(palette=pal, dither=Image.Dither.NONE) for im in imgs]
            dur = int(round(1000 / max(8, fps / step)))
            pal_frames[0].save(
                out_gif,
                save_all=True,
                append_images=pal_frames[1:],
                duration=dur,
                loop=0,
                optimize=True,
                disposal=1,
            )
            kb = os.path.getsize(out_gif) / 1024.0
            if kb < MAX_GIF_KB or (w_scale == 0.78):
                print(f"[GIF OK] {gif_name}: {kb:.1f} KB ({len(pal_frames)}f @ {fps} FPS, {tw}x{nh}, {colors}c)")
                break

        # Build 4x2 sequential strip sheet for crisp visual inspection
        cw, ch = 360, int(round(360 * imgs[0].height / imgs[0].width))
        hdr = 24
        strip = Image.new("RGB", (cw * 4, (ch + hdr) * 2), (16, 18, 22))
        draw = ImageDraw.Draw(strip)
        for j, idx in enumerate(pick_idxs):
            fp = files[min(idx, len(files) - 1)]
            with Image.open(fp) as raw:
                tile = raw.convert("RGB").resize((cw, ch), Image.Resampling.LANCZOS)
            col, row = j % 4, j // 4
            x0, y0 = col * cw, row * (ch + hdr)
            draw.rectangle([x0, y0, x0 + cw - 1, y0 + hdr - 1], fill=(24, 28, 34))
            draw.text((x0 + 8, y0 + 5), f"{folder} | step {idx:02d} ({idx * 62}ms)", fill=(165, 232, 255))
            strip.paste(tile, (x0, y0 + hdr))

        out_strip = os.path.join(OUT_SCRATCH, strip_name)
        strip.save(out_strip)
        shutil.copy2(out_gif, os.path.join(OUT_ARTIFACT, gif_name))
        shutil.copy2(out_strip, os.path.join(OUT_ARTIFACT, strip_name))
        print(f"[STRIP OK] {out_strip}")


if __name__ == "__main__":
    main()
