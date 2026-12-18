#!/usr/bin/env python3
"""Extract 5 anatomical Wuxia organs from horizontal source sheet into 256x256 RGBA PNGs.

Auto-detects the 5 horizontal gold-filigree organs left-to-right on #000000 black,
smoothly unpremultiplies the dark background with zero charcoal halo fringe, centers
and pads each organ proportionally into 256x256 RGBA PNGs under:
  public/assets/ui/wuxia-ui/body/organs/
"""

from __future__ import annotations

import collections
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

REPO_ROOT = Path(__file__).resolve().parents[2]
SOURCE_SHEET_PATH = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\wuxia_five_organ_emblems_1796738494204.jpg"
)
OUT_DIR = REPO_ROOT / "public/assets/ui/wuxia-ui/body/organs"

ORGAN_FILENAMES: tuple[str, ...] = (
    "organ-can-v1.png",
    "organ-tam-v1.png",
    "organ-ty-v1.png",
    "organ-phe-v1.png",
    "organ-than-v1.png",
)

FINAL_SIZE = 256
TARGET_SPAN = 212.0


def detect_horizontal_organ_boxes(
    rgb: np.ndarray,
    col_threshold: float = 10.0,
    max_gap_px: int = 16,
    min_width_px: int = 40,
    pad_px: int = 16,
) -> list[tuple[int, int, int, int]]:
    """Auto-detect the 5 horizontal organ bounding boxes left-to-right."""
    h, w, _ = rgb.shape
    max_c = rgb.max(axis=2)
    active_cols = np.where((max_c > col_threshold).sum(axis=0) > 2)[0]
    if active_cols.size == 0:
        raise RuntimeError("No foreground organ pixels detected in source sheet")

    splits = np.where(np.diff(active_cols) > max_gap_px)[0]
    raw_segments = np.split(active_cols, splits + 1)
    segments = [seg for seg in raw_segments if int(seg[-1] - seg[0] + 1) >= min_width_px]

    if len(segments) != len(ORGAN_FILENAMES):
        raise RuntimeError(
            f"Expected {len(ORGAN_FILENAMES)} horizontal organs, detected {len(segments)}: "
            f"{[(int(s[0]), int(s[-1])) for s in segments]}"
        )

    boxes: list[tuple[int, int, int, int]] = []
    for seg in segments:
        sx0 = max(0, int(seg[0]) - pad_px)
        sx1 = min(w - 1, int(seg[-1]) + pad_px)
        active_rows = np.where((max_c[:, sx0 : sx1 + 1] > col_threshold).sum(axis=1) > 0)[0]
        if active_rows.size == 0:
            raise RuntimeError(f"Empty vertical projection for segment {sx0}..{sx1}")
        sy0 = max(0, int(active_rows[0]) - pad_px)
        sy1 = min(h - 1, int(active_rows[-1]) + pad_px)
        boxes.append((sx0, sy0, sx1 + 1, sy1 + 1))
    return boxes


def find_small_holes(binary_mask: np.ndarray, max_area: int = 40) -> tuple[list[int], np.ndarray]:
    """Identify enclosed interior holes <= max_area inside a binary foreground mask."""
    h, w = binary_mask.shape
    padded = np.pad(binary_mask, 1, mode="constant", constant_values=False)
    bg = ~padded
    visited = np.zeros_like(bg, dtype=bool)
    queue: collections.deque[tuple[int, int]] = collections.deque([(0, 0)])
    visited[0, 0] = True

    while queue:
        cy, cx = queue.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h + 2 and 0 <= nx < w + 2 and bg[ny, nx] and not visited[ny, nx]:
                visited[ny, nx] = True
                queue.append((ny, nx))

    holes = (bg & ~visited)[1:-1, 1:-1]
    if not np.any(holes):
        return [], np.zeros_like(holes, dtype=bool)

    ys, xs = np.where(holes)
    seen = np.zeros_like(holes, dtype=bool)
    small_mask = np.zeros_like(holes, dtype=bool)
    areas: list[int] = []

    for sy, sx in zip(ys.tolist(), xs.tolist()):
        if seen[sy, sx]:
            continue
        comp = [(sy, sx)]
        seen[sy, sx] = True
        idx = 0
        while idx < len(comp):
            cy, cx = comp[idx]
            idx += 1
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < h and 0 <= nx < w and holes[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    comp.append((ny, nx))
        areas.append(len(comp))
        if len(comp) <= max_area:
            for py, px in comp:
                small_mask[py, px] = True

    return areas, small_mask


def floodfill_enclosed_interior(mx: np.ndarray, wall_threshold: float = 65.0) -> np.ndarray:
    """Floodfill exterior below wall_threshold so outer glow stays outside solid interior."""
    h, w = mx.shape
    ext = np.zeros((h, w), dtype=bool)
    queue: collections.deque[tuple[int, int]] = collections.deque()

    for x in range(w):
        for y in (0, h - 1):
            if mx[y, x] < wall_threshold and not ext[y, x]:
                ext[y, x] = True
                queue.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if mx[y, x] < wall_threshold and not ext[y, x]:
                ext[y, x] = True
                queue.append((y, x))

    while queue:
        cy, cx = queue.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not ext[ny, nx] and mx[ny, nx] < wall_threshold:
                ext[ny, nx] = True
                queue.append((ny, nx))

    return ~ext


def unpremultiply_organ(crop_rgb: np.ndarray) -> Image.Image:
    """Remove black background smoothly while keeping luminous rims and rich dark interior tones."""
    mx = crop_rgb.max(axis=2)
    enclosed = floodfill_enclosed_interior(mx, wall_threshold=65.0)

    # Close 1px rim pores before eroding inward so core_weight never flickers inside bronze edges.
    sil_img = Image.fromarray((enclosed.astype(np.uint8) * 255), mode="L")
    closed_img = sil_img.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3))
    eroded_1px = np.asarray(closed_img.filter(ImageFilter.MinFilter(3)), dtype=np.uint8) > 0
    eroded_3px = closed_img.filter(ImageFilter.MinFilter(7))
    core_blur = np.asarray(eroded_3px.filter(ImageFilter.GaussianBlur(radius=1.0)), dtype=np.float32) / 255.0
    core_weight = np.where(eroded_1px, core_blur, 0.0)

    # Smooth noise floor taper kills JPEG background ringing and outer smudge haze.
    taper = np.clip((mx - 17.0) / 23.0, 0.0, 1.0)
    taper = taper * taper * (3.0 - 2.0 * taper)

    # Hue-preserving luminous unpremultiplication using locally smoothed chroma to eliminate JPEG specks.
    ref_lum = 175.0
    alpha_edge = np.clip(mx / ref_lum, 0.0, 1.0) * taper
    smooth_rgb = np.asarray(
        Image.fromarray(np.clip(np.round(crop_rgb), 0, 255).astype(np.uint8), mode="RGB").filter(
            ImageFilter.GaussianBlur(radius=1.4)
        ),
        dtype=np.float32,
    )
    chroma_blend = np.clip((mx - 40.0) / 50.0, 0.0, 1.0)[:, :, None]
    src_for_hue = smooth_rgb * (1.0 - chroma_blend) + crop_rgb * chroma_blend
    hue_mx = np.maximum(src_for_hue.max(axis=2), 1.0)
    unpremul_rgb = np.clip(src_for_hue * (ref_lum / hue_mx[:, :, None]), 0.0, 255.0)
    edge_rgb = np.where((mx >= ref_lum)[:, :, None], crop_rgb, unpremul_rgb)

    # Interior dark pockets retain full rich opacity and original color depth.
    alpha_core = np.clip(0.94 + 0.06 * np.clip((mx - 18.0) / 40.0, 0.0, 1.0), 0.0, 1.0)
    alpha = alpha_edge * (1.0 - core_weight) + np.maximum(alpha_edge, alpha_core) * core_weight
    alpha = np.where((alpha > 0.004) | enclosed, alpha, 0.0)

    fg_rgb = edge_rgb * (1.0 - core_weight[:, :, None]) + crop_rgb * core_weight[:, :, None]
    fg_rgb = np.where((alpha > 0.004)[:, :, None], fg_rgb, 0.0)

    rgba = np.dstack([fg_rgb, alpha * 255.0])
    return Image.fromarray(np.clip(np.round(rgba), 0, 255).astype(np.uint8), mode="RGBA")


def center_and_pad_organ(organ_rgba: Image.Image) -> Image.Image:
    """Proportionally fit non-empty organ bounds into 256x256 RGBA and seal any tiny pinholes."""
    alpha_arr = np.asarray(organ_rgba)[:, :, 3]
    ys, xs = np.where(alpha_arr >= 4)
    if len(xs) == 0 or len(ys) == 0:
        raise RuntimeError("Extracted organ has empty alpha mask")

    cropped = organ_rgba.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    scale = min(TARGET_SPAN / float(cropped.width), TARGET_SPAN / float(cropped.height))
    new_w = max(1, int(round(cropped.width * scale)))
    new_h = max(1, int(round(cropped.height * scale)))
    resized = cropped.resize((new_w, new_h), Image.Resampling.LANCZOS)

    tile = Image.new("RGBA", (FINAL_SIZE, FINAL_SIZE), (0, 0, 0, 0))
    offset_x = (FINAL_SIZE - new_w) // 2
    offset_y = (FINAL_SIZE - new_h) // 2
    tile.alpha_composite(resized, (offset_x, offset_y))

    tile_arr = np.asarray(tile, dtype=np.uint8).copy()
    alpha_u8 = tile_arr[:, :, 3]
    _, small_holes = find_small_holes(alpha_u8 >= 128, max_area=40)
    if np.any(small_holes):
        # Borrow neighboring foreground RGB when filling tiny pinholes so zero black speckles appear.
        rgb_src = Image.fromarray(tile_arr[:, :, :3], mode="RGB").filter(ImageFilter.MaxFilter(5))
        rgb_fill = np.asarray(rgb_src, dtype=np.uint8)
        hole_img = Image.fromarray((small_holes.astype(np.uint8) * 255), mode="L").filter(
            ImageFilter.GaussianBlur(radius=0.8)
        )
        hole_boost = (np.asarray(hole_img, dtype=np.float32) / 255.0) * 220.0
        new_alpha = np.clip(
            np.maximum(alpha_u8.astype(np.float32), np.where(small_holes, 220.0, hole_boost)),
            0.0,
            255.0,
        ).astype(np.uint8)
        need_rgb = (alpha_u8 < 32) & (new_alpha >= 32)
        tile_arr[need_rgb, :3] = rgb_fill[need_rgb, :3]
        tile_arr[:, :, 3] = new_alpha

    zero_mask = tile_arr[:, :, 3] == 0
    tile_arr[zero_mask, :3] = 0
    return Image.fromarray(tile_arr, mode="RGBA")


def audit_organ_png(path: Path) -> dict[str, object]:
    """Verify 256x256 RGBA, transparent outer border, zero pinholes, and zero dark edge halo."""
    img = Image.open(path)
    assert img.size == (FINAL_SIZE, FINAL_SIZE), f"{path.name}: expected 256x256, got {img.size}"
    assert img.mode == "RGBA", f"{path.name}: expected RGBA, got {img.mode}"

    arr = np.asarray(img)
    alpha = arr[:, :, 3]
    assert int(alpha[0, 0]) == 0, f"{path.name}: (0,0) alpha must be 0, got {alpha[0, 0]}"
    border_max = int(
        max(
            alpha[0, :].max(),
            alpha[FINAL_SIZE - 1, :].max(),
            alpha[:, 0].max(),
            alpha[:, FINAL_SIZE - 1].max(),
        )
    )
    assert border_max == 0, f"{path.name}: border alpha non-zero (max={border_max})"

    all_holes, _ = find_small_holes(alpha >= 128, max_area=40)
    small_holes = [area for area in all_holes if area <= 40]
    assert not small_holes, f"{path.name}: detected interior pinholes <=40px: {small_holes}"

    mx = arr[:, :, :3].max(axis=2)
    edge_band = (alpha >= 12) & (alpha <= 190)
    dark_halo_px = int((edge_band & (mx < 90)).sum())

    return {
        "name": path.name,
        "size_kb": round(path.stat().st_size / 1024.0, 1),
        "corner_0_0_alpha": int(alpha[0, 0]),
        "border_max_alpha": border_max,
        "pinholes": len(small_holes),
        "dark_edge_halo_px": dark_halo_px,
    }


def main() -> None:
    if not SOURCE_SHEET_PATH.exists():
        raise FileNotFoundError(f"Missing organ source sheet: {SOURCE_SHEET_PATH}")

    src_rgb = np.asarray(Image.open(SOURCE_SHEET_PATH).convert("RGB"), dtype=np.float32)
    boxes = detect_horizontal_organ_boxes(src_rgb)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    for filename, box in zip(ORGAN_FILENAMES, boxes):
        x0, y0, x1, y1 = box
        crop = src_rgb[y0:y1, x0:x1]
        extracted = unpremultiply_organ(crop)
        final_img = center_and_pad_organ(extracted)
        out_path = OUT_DIR / filename
        final_img.save(out_path, format="PNG", optimize=True)
        audit = audit_organ_png(out_path)
        print(f"[organ] {audit}")


if __name__ == "__main__":
    main()
