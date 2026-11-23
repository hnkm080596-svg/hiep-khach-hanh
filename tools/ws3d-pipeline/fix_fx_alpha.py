"""Clean semi-opaque dark rectangular backgrounds from HD-2D weather FX sprite sheets.

Fixes public/assets/hd2d/fx/{fireflies,cherry-blossoms,falling-leaves,rain,fog}.webp
so every weather sheet has pure alpha=0 transparent backgrounds and clean corners
while preserving crisp glowing firefly orbs, petals, autumn leaves, rain streaks, and fog.

Usage:
  python tools/ws3d-pipeline/fix_fx_alpha.py
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Callable

import numpy as np
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
FX_DIR = REPO_ROOT / "public" / "assets" / "hd2d" / "fx"
MANIFEST_PATH = FX_DIR / "fx-manifest.json"


def _row_bg_stats(cell: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Compute per-row median RGB and alpha of a sprite cell (H, W, 4)."""
    rgb_med = np.median(cell[:, :, :3], axis=1, keepdims=True).astype(np.float32)
    a_med = np.median(cell[:, :, 3], axis=1, keepdims=True).astype(np.float32)
    return rgb_med, a_med


def _feather_cell_edges(out: np.ndarray, margin_x: int = 3, margin_y: int = 3) -> None:
    """Ensure every cell border fades cleanly to alpha=0 so tile edges never show seams or non-zero corners."""
    h, w, _ = out.shape
    for i in range(margin_y):
        scale = i / float(margin_y)
        out[i, :, 3] = np.round(out[i, :, 3] * scale)
        out[h - 1 - i, :, 3] = np.round(out[h - 1 - i, :, 3] * scale)
    for i in range(margin_x):
        scale = i / float(margin_x)
        out[:, i, 3] = np.round(out[:, i, 3] * scale)
        out[:, w - 1 - i, 3] = np.round(out[:, w - 1 - i, 3] * scale)
    zero_mask = out[:, :, 3] == 0
    out[zero_mask] = 0


def clean_fireflies_cell(cell: np.ndarray) -> np.ndarray:
    """Strip dark sky box + bottom demo grass silhouette; preserve glowing golden-green firefly orbs."""
    h, w, _ = cell.shape
    rgb = cell[:, :, :3].astype(np.float32)
    # Estimate smooth sky background from top/mid rows to ignore bottom grass band
    bg_rgb, _ = _row_bg_stats(cell)
    sky_ref = np.median(cell[120:152, :, :3].reshape(-1, 3), axis=0).astype(np.float32)
    bg_rgb[152:, :, :] = sky_ref

    diff = np.maximum(0.0, rgb - bg_rgb)
    # Firefly orbs are bright warm yellow-green (strong R+G), whereas dark grass is low R & dim G
    orb_energy = np.maximum(diff[:, :, 0] * 1.15, diff[:, :, 1] * 0.92)
    out = np.zeros((h, w, 4), dtype=np.float32)

    # Clear the entire bottom grass band (y >= 155) so only floating glowing firefly orbs remain
    orb_energy[155:, :] = 0.0

    # Smooth luminous alpha ramp with hard zero floor below background noise
    alpha01 = np.clip((orb_energy - 14.0) / 118.0, 0.0, 1.0)
    alpha01 = np.where(alpha01 < 0.03, 0.0, alpha01 ** 0.82)

    # Boost un-darkened glowing orb color so fireflies pop cleanly in both Normal and Additive blending
    safe_a = np.maximum(alpha01, 0.18)[..., None]
    glow_rgb = np.clip((diff / safe_a) * 1.15, 0.0, 255.0)
    # Warm golden-jade hue floor on bright firefly cores
    glow_rgb[:, :, 0] = np.clip(glow_rgb[:, :, 0] * 1.08, 0.0, 255.0)
    glow_rgb[:, :, 1] = np.clip(glow_rgb[:, :, 1] * 1.05, 0.0, 255.0)

    out[:, :, :3] = np.where(alpha01[..., None] > 0.0, glow_rgb, 0.0)
    out[:, :, 3] = np.round(alpha01 * 255.0)
    _feather_cell_edges(out, margin_x=4, margin_y=4)
    return out.astype(np.uint8)


def clean_petals_or_leaves_cell(cell: np.ndarray, bottom_cut_y: int) -> np.ndarray:
    """Strip semi-opaque dark sky box + bottom ground pile line; preserve crisp petals or autumn leaves."""
    h, w, _ = cell.shape
    rgb = cell[:, :, :3].astype(np.float32)
    alpha = cell[:, :, 3].astype(np.float32)
    bg_rgb, bg_a = _row_bg_stats(cell)

    color_dist = np.linalg.norm(rgb - bg_rgb, axis=2)
    alpha_excess = np.maximum(0.0, alpha - bg_a)
    # Real petals/leaves are either much brighter/more colorful than dark sky OR much more opaque than sky box
    fg_mask = (color_dist > 26.0) | (alpha_excess > 42.0)

    # Remove the flat demo horizon ground pile at the bottom of each frame
    fg_mask[bottom_cut_y:, :] = False

    out = np.zeros((h, w, 4), dtype=np.float32)
    # Crisp alpha for foreground petals/leaves, pure 0 everywhere else
    fg_alpha = np.where(alpha > 180.0, 255.0, np.clip((color_dist - 22.0) * 6.0, 0.0, 255.0))
    out[:, :, :3] = np.where(fg_mask[..., None], rgb, 0.0)
    out[:, :, 3] = np.where(fg_mask, fg_alpha, 0.0)
    _feather_cell_edges(out, margin_x=2, margin_y=2)
    return out.astype(np.uint8)


def clean_rain_cell(cell: np.ndarray) -> np.ndarray:
    """Strip semi-opaque navy sky gradient + bottom puddle bar; preserve crisp cool-white rain streaks."""
    h, w, _ = cell.shape
    rgb = cell[:, :, :3].astype(np.float32)
    alpha = cell[:, :, 3].astype(np.float32)
    if float(alpha.max()) < 10.0:
        return np.zeros((h, w, 4), dtype=np.uint8)

    bg_rgb, _ = _row_bg_stats(cell)
    diff = np.maximum(0.0, rgb - bg_rgb)
    streak_lum = 0.25 * diff[:, :, 0] + 0.45 * diff[:, :, 1] + 0.30 * diff[:, :, 2]

    # Strip bottom puddle/splash horizon line (y >= 158)
    streak_lum[158:, :] = 0.0

    alpha01 = np.clip((streak_lum - 18.0) / 88.0, 0.0, 1.0)
    alpha01 = np.where(alpha01 < 0.06, 0.0, alpha01)

    out = np.zeros((h, w, 4), dtype=np.float32)
    # Clean cool silver-blue rain streak color
    out[:, :, 0] = np.where(alpha01 > 0.0, np.clip(175.0 + streak_lum * 0.7, 0.0, 255.0), 0.0)
    out[:, :, 1] = np.where(alpha01 > 0.0, np.clip(198.0 + streak_lum * 0.55, 0.0, 255.0), 0.0)
    out[:, :, 2] = np.where(alpha01 > 0.0, np.clip(226.0 + streak_lum * 0.35, 0.0, 255.0), 0.0)
    out[:, :, 3] = np.round(alpha01 * 220.0)
    _feather_cell_edges(out, margin_x=3, margin_y=3)
    return out.astype(np.uint8)


def clean_fog_cell(cell: np.ndarray) -> np.ndarray:
    """Preserve soft rolling mist bands while zeroing stray dark edge/corner pixels."""
    out = cell.astype(np.float32).copy()
    # Strip tiny dark smudge pixels (lum < 25 and alpha < 70)
    lum = 0.299 * out[:, :, 0] + 0.587 * out[:, :, 1] + 0.114 * out[:, :, 2]
    smudge = (lum < 24.0) & (out[:, :, 3] < 75.0)
    out[smudge] = 0.0
    _feather_cell_edges(out, margin_x=4, margin_y=4)
    return out.astype(np.uint8)


CELL_CLEANERS: dict[str, Callable[[np.ndarray], np.ndarray]] = {
    "fireflies.webp": clean_fireflies_cell,
    "cherry-blossoms.webp": lambda c: clean_petals_or_leaves_cell(c, bottom_cut_y=168),
    "falling-leaves.webp": lambda c: clean_petals_or_leaves_cell(c, bottom_cut_y=162),
    "rain.webp": clean_rain_cell,
    "fog.webp": clean_fog_cell,
}


def process_sheet(entry: dict[str, object]) -> None:
    sheet = str(entry["sheet"])
    cleaner = CELL_CLEANERS.get(sheet)
    if cleaner is None:
        return
    path = FX_DIR / sheet
    fw = int(entry["frameWidth"])
    fh = int(entry["frameHeight"])
    cols = int(entry["cols"])
    frame_count = int(entry["frameCount"])

    arr = np.array(Image.open(path).convert("RGBA"))
    already_clean = float((arr[:, :, 3] == 0).mean()) > 0.60
    out = arr.copy() if already_clean else np.zeros_like(arr)
    for idx in range(frame_count):
        r = idx // cols
        c = idx % cols
        y0, y1 = r * fh, (r + 1) * fh
        x0, x1 = c * fw, (c + 1) * fw
        if y1 <= arr.shape[0] and x1 <= arr.shape[1]:
            if already_clean:
                cell = out[y0:y1, x0:x1].astype(np.float32)
                if sheet == "fireflies.webp":
                    cell[155:, :, :] = 0.0
                _feather_cell_edges(cell, margin_x=3, margin_y=3)
                out[y0:y1, x0:x1] = cell.astype(np.uint8)
            else:
                out[y0:y1, x0:x1] = cleaner(arr[y0:y1, x0:x1])

    Image.fromarray(out, mode="RGBA").save(path, format="WEBP", lossless=False, quality=92, method=4)
    entry["bytes"] = path.stat().st_size
    pct_zero = float((out[:, :, 3] == 0).mean() * 100.0)
    pct_vis = float((out[:, :, 3] > 20).mean() * 100.0)
    print(f"  [FIXED] {sheet:22s}: zeroA={pct_zero:5.1f}% visible={pct_vis:4.1f}% bytes={entry['bytes']}")


def verify_all_sheets(manifest: dict[str, object]) -> None:
    effects = manifest["effects"]
    assert isinstance(effects, list)
    print("\n=== Verifying ALL 15 FX sheets in fx-manifest.json ===")
    failures: list[str] = []
    for e in effects:
        sheet = str(e["sheet"])
        p = FX_DIR / sheet
        arr = np.array(Image.open(p).convert("RGBA"))
        h, w, _ = arr.shape
        corners = [int(arr[0, 0, 3]), int(arr[0, w - 1, 3]), int(arr[h - 1, 0, 3]), int(arr[h - 1, w - 1, 3])]
        fw, fh, cols, count = int(e["frameWidth"]), int(e["frameHeight"]), int(e["cols"]), int(e["frameCount"])
        max_cell_corner_a = 0
        for idx in range(count):
            r, c = idx // cols, idx % cols
            y0, x0 = r * fh, c * fw
            y1, x1 = y0 + fh - 1, x0 + fw - 1
            if y1 < h and x1 < w:
                max_cell_corner_a = max(
                    max_cell_corner_a,
                    int(arr[y0, x0, 3]),
                    int(arr[y0, x1, 3]),
                    int(arr[y1, x0, 3]),
                    int(arr[y1, x1, 3]),
                )
        vis_pct = float((arr[:, :, 3] > 16).mean() * 100.0)
        ok = max(corners) == 0 and max_cell_corner_a == 0 and vis_pct > 0.05
        status = "PASS" if ok else "FAIL"
        print(f"  [{status}] {sheet:22s} cornersA={corners} maxCellCornerA={max_cell_corner_a} visible={vis_pct:5.2f}%")
        if not ok:
            failures.append(sheet)
    if failures:
        raise RuntimeError(f"FX alpha verification failed for: {failures}")
    print(f"[ALL PASS] {len(effects)}/{len(effects)} FX sheets have pure alpha=0 corners and visible particles!")


def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    print("=== Cleaning corrupted weather FX alpha sheets ===")
    for entry in manifest["effects"]:
        process_sheet(entry)
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    verify_all_sheets(manifest)


if __name__ == "__main__":
    main()
