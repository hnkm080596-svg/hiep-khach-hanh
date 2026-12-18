"""Bake Wave 4 Song-Ming item icons from generated contact sheets into 128x128 RGBA PNGs.

Reads 11 raw grid contact sheets (10 4x4 sheets + 1 2x2 sheet = 164 icons),
finds low-energy grid seams, removes outer #111314 backgrounds via per-cell
border-BFS flood fill (keeping dark interior solids opaque), applies clean
edge decontamination, center-fits each object (~106x106) into a 128x128 RGBA
transparent PNG, emits public/assets/ui/wuxia-ui/icons/items/<cat>/<id>.png,
and generates visual QA contact grids for manual inspection.
"""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path
from typing import Iterable

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


CANVAS_SIZE = 128
FIT_SIZE = 106
MOUNT_FIT_SIZE = 108

DEFAULT_SHEETS_DIR = Path(
    r"C:\Users\hnkm0\.gemini\antigravity\brain\1f8d1254-7ab6-4fae-9122-49e60cef4872\wave4_sheets"
)
DEFAULT_OUT_DIR = Path(r"e:\HiepKhachHanh\public\assets\ui\wuxia-ui\icons\items")

# Items whose center or handle rings contain enclosed transparent background loops.
HOLE_PUNCH_ITEMS: frozenset[str] = frozenset(
    {
        "equipment/ring_t0",
        "equipment/ring_t1",
        "equipment/ring_t2",
        "equipment/ring_t3",
        "equipment/necklace_t0",
        "equipment/necklace_t1",
        "equipment/necklace_t2",
        "equipment/necklace_t3",
        "consumables/my_tuu_ngo_dao",
        "consumables/ruou_tuy_sinh_mong_tu",
        "consumables/ruou_do_khang",
        "consumables/tra_long_tinh",
        "equipment/dual_dagger_t0",
        "equipment/cuu_hoan_gioi_dao_t0",
        "equipment/saber_t1",
        "equipment/saber_t2",
        "equipment/boots_t1",
        "equipment/boots_t2",
        "equipment/boots_t3",
        "materials/moi_cau",
        "materials/nong_san_luong",
    }
)

# Dark metallic / horse / poison objects needing a tighter BFS stop distance
# so dark interiors stay 100% opaque while outer #111314 background peels away.
TIGHT_BG_ITEMS: frozenset[str] = frozenset(
    {
        "mounts/o_truy_tuan_ma",
        "mounts/tuyet_anh_hac_ma",
        "mounts/thien_ly_truy_van",
        "gems/bat_dong_t1",
        "gems/bat_dong_t2",
        "gems/bat_dong_t3",
        "gems/bat_dong_t4",
        "materials/quang_sat",
        "materials/huyen_thiet_tinh",
        "materials/than_cui",
        "consumables/o_dau_thoi_cot_cao",
        "consumables/hac_ngoc_doan_truong_doc",
    }
)

SHEET_SPECS: list[tuple[str, int, int, list[str]]] = [
    (
        "wave4_sheet_01_weapons_a",
        4,
        4,
        [
            "equipment/sword_t0",
            "equipment/sword_t1",
            "equipment/sword_t2",
            "equipment/sword_t3",
            "equipment/saber_t0",
            "equipment/saber_t1",
            "equipment/saber_t2",
            "equipment/saber_t3",
            "equipment/spear_staff_t0",
            "equipment/spear_staff_t1",
            "equipment/spear_staff_t2",
            "equipment/spear_staff_t3",
            "equipment/fist_t0",
            "equipment/fist_t1",
            "equipment/fist_t2",
            "equipment/fist_t3",
        ],
    ),
    (
        "wave4_sheet_02_weapons_b_armor",
        4,
        4,
        [
            "equipment/dual_dagger_t0",
            "equipment/dual_dagger_t1",
            "equipment/dual_dagger_t2",
            "equipment/dual_dagger_t3",
            "equipment/hidden_flute_t0",
            "equipment/hidden_flute_t1",
            "equipment/hidden_flute_t2",
            "equipment/hidden_flute_t3",
            "equipment/helmet_t0",
            "equipment/helmet_t1",
            "equipment/helmet_t2",
            "equipment/helmet_t3",
            "equipment/armor_t0",
            "equipment/armor_t1",
            "equipment/armor_t2",
            "equipment/armor_t3",
        ],
    ),
    (
        "wave4_sheet_03_gear_c_misc",
        4,
        4,
        [
            "equipment/boots_t0",
            "equipment/boots_t1",
            "equipment/boots_t2",
            "equipment/boots_t3",
            "equipment/ring_t0",
            "equipment/ring_t1",
            "equipment/ring_t2",
            "equipment/ring_t3",
            "equipment/necklace_t0",
            "equipment/necklace_t1",
            "equipment/necklace_t2",
            "equipment/necklace_t3",
            "equipment/cuu_hoan_gioi_dao_t0",
            "consumables/tra_long_tinh",
            "consumables/luong_kho_chien_tieu",
            "materials/moi_cau",
        ],
    ),
    (
        "wave4_sheet_04_gems_a",
        4,
        4,
        [
            "gems/liet_tam_t1",
            "gems/liet_tam_t2",
            "gems/liet_tam_t3",
            "gems/liet_tam_t4",
            "gems/huyet_phach_t1",
            "gems/huyet_phach_t2",
            "gems/huyet_phach_t3",
            "gems/huyet_phach_t4",
            "gems/tu_hai_t1",
            "gems/tu_hai_t2",
            "gems/tu_hai_t3",
            "gems/tu_hai_t4",
            "gems/tinh_hon_t1",
            "gems/tinh_hon_t2",
            "gems/tinh_hon_t3",
            "gems/tinh_hon_t4",
        ],
    ),
    (
        "wave4_sheet_05_gems_b",
        4,
        4,
        [
            "gems/sinh_mach_t1",
            "gems/sinh_mach_t2",
            "gems/sinh_mach_t3",
            "gems/sinh_mach_t4",
            "gems/tat_anh_t1",
            "gems/tat_anh_t2",
            "gems/tat_anh_t3",
            "gems/tat_anh_t4",
            "gems/pha_quan_t1",
            "gems/pha_quan_t2",
            "gems/pha_quan_t3",
            "gems/pha_quan_t4",
            "gems/tinh_nhan_t1",
            "gems/tinh_nhan_t2",
            "gems/tinh_nhan_t3",
            "gems/tinh_nhan_t4",
        ],
    ),
    (
        "wave4_sheet_06_gems_c_fish_dishes",
        4,
        4,
        [
            "gems/tran_son_t1",
            "gems/tran_son_t2",
            "gems/tran_son_t3",
            "gems/tran_son_t4",
            "gems/bat_dong_t1",
            "gems/bat_dong_t2",
            "gems/bat_dong_t3",
            "gems/bat_dong_t4",
            "fish/ca_chep_thanh_giang",
            "fish/ca_tram_co",
            "fish/ca_loc_hac_thuy",
            "fish/ngan_ngu_thai_ho",
            "fish/ca_que_kim_tuyen",
            "consumables/com_chay_tinh_tam",
            "consumables/thanh_tam_tra",
            "consumables/my_tuu_ngo_dao",
        ],
    ),
    (
        "wave4_sheet_07_mounts_wines",
        4,
        4,
        [
            "mounts/tuan_ma_thuong",
            "mounts/hoang_phieu_ma",
            "mounts/bach_ngoc_cau",
            "mounts/o_truy_tuan_ma",
            "mounts/xich_tho_truy_phong",
            "mounts/tuyet_anh_hac_ma",
            "mounts/han_huyet_bao_ma",
            "mounts/da_chieu_ngoc_su_tu",
            "mounts/thien_ly_truy_van",
            "mounts/dich_lo_tuyet_anh",
            "consumables/ruou_thieu_dao_tu",
            "consumables/ruou_nu_nhi_hong",
            "consumables/ruou_truc_diep_thanh",
            "consumables/ruou_do_khang",
            "consumables/ruou_hau_nhi",
            "consumables/ruou_tuy_sinh_mong_tu",
        ],
    ),
    (
        "wave4_sheet_08_materials_ores_stones",
        4,
        4,
        [
            "materials/quang_sat",
            "materials/iron_scrap",
            "materials/tinh_luyen_thiet",
            "materials/huyen_thiet_tinh",
            "materials/thien_tinh_thiet",
            "materials/hoa_vi_phoi",
            "materials/than_binh_nguyen_phoi",
            "materials/doan_bao_thach",
            "materials/huyet_tinh_thach",
            "materials/tho_tinh",
            "materials/nuoc_toi_thep",
            "materials/ngu_hanh_tinh_hoa",
            "materials/tinh_hoa_bao_the",
            "materials/tuy_co_ngoc_gian",
            "materials/giay_vo_kinh",
            "materials/lua_tuyet",
        ],
    ),
    (
        "wave4_sheet_09_crops_wood_pills_a",
        4,
        4,
        [
            "materials/to_tam",
            "materials/go_tho",
            "materials/go_than",
            "materials/than_cui",
            "materials/cao_luong",
            "materials/gao_nep",
            "materials/thanh_mai",
            "materials/hat_giong_luong",
            "materials/nong_san_luong",
            "materials/la_dau_tam",
            "consumables/kim_sang_duoc",
            "consumables/tieu_hoan_dan",
            "consumables/cuu_hoa_ngoc_lo_hoan",
            "consumables/sinh_sinh_tao_hoa_dan",
            "consumables/thua_khi_am",
            "consumables/sinh_mach_dan",
        ],
    ),
    (
        "wave4_sheet_10_pills_poisons_b",
        4,
        4,
        [
            "consumables/dai_hoan_dan",
            "consumables/thien_linh_nguyen_duong_dan",
            "consumables/thanh_tam_giai_doc_dan",
            "consumables/dai_luc_ho_cot_hoan",
            "consumables/ngung_than_tu_khi_dan",
            "consumables/tuyet_lien_bang_tam_dan",
            "consumables/thong_mach_dan",
            "consumables/man_luc_long_cot_dan",
            "consumables/tat_phong_khinh_than_dan",
            "consumables/thai_hu_can_cot_dan",
            "consumables/uyen_hai_noi_tuc_dan",
            "consumables/minh_tam_kien_tinh_dan",
            "consumables/pha_vong_vo_tran_dan",
            "consumables/ban_bo_thanh_doc",
            "consumables/thap_huong_nhuoc_can_tan",
            "consumables/hac_ngoc_doan_truong_doc",
        ],
    ),
    (
        "wave4_sheet_11_poisons_bound",
        2,
        2,
        [
            "consumables/o_dau_thoi_cot_cao",
            "consumables/man_da_la_me_hon_cao",
            "consumables/tam_tieu_tieu_dao_tan",
            "consumables/bound_cuu_hoa_ngoc_lo_hoan",
        ],
    ),
]


def find_sheet_file(sheets_dir: Path, prefix: str) -> Path:
    matches = sorted(sheets_dir.glob(f"{prefix}*.jpg")) + sorted(sheets_dir.glob(f"{prefix}*.png"))
    if not matches:
        raise FileNotFoundError(f"No contact sheet matching prefix '{prefix}' in {sheets_dir}")
    return matches[0]


def find_grid_seams(rgb: np.ndarray, rows: int, cols: int) -> tuple[list[int], list[int]]:
    """Locate low-energy vertical and horizontal seam indices near nominal splits."""
    h, w, _ = rgb.shape
    border_samples = np.concatenate(
        [
            rgb[0:2, :, :].reshape(-1, 3),
            rgb[h - 2 : h, :, :].reshape(-1, 3),
            rgb[:, 0:2, :].reshape(-1, 3),
            rgb[:, w - 2 : w, :].reshape(-1, 3),
        ],
        axis=0,
    )
    bg = np.median(border_samples, axis=0)
    energy = np.linalg.norm(rgb.astype(np.float32) - bg.astype(np.float32), axis=2)

    col_profile = energy.mean(axis=0)
    row_profile = energy.mean(axis=1)

    def pick_splits(profile: np.ndarray, total: int, parts: int) -> list[int]:
        splits = [0]
        window = max(12, int(total * 0.03))
        for k in range(1, parts):
            nominal = int(round(k * total / parts))
            lo = max(1, nominal - window)
            hi = min(total - 1, nominal + window)
            seg = profile[lo : hi + 1]
            best_offset = int(np.argmin(seg))
            splits.append(lo + best_offset)
        splits.append(total)
        return splits

    return pick_splits(row_profile, h, rows), pick_splits(col_profile, w, cols)


def border_bfs_mask(cell_rgb: np.ndarray, dist_thresh: float) -> tuple[np.ndarray, np.ndarray]:
    """Run 4-connected BFS from all 4 cell borders across near-background pixels."""
    h, w, _ = cell_rgb.shape
    ring = np.concatenate(
        [
            cell_rgb[0:2, :, :].reshape(-1, 3),
            cell_rgb[h - 2 : h, :, :].reshape(-1, 3),
            cell_rgb[:, 0:2, :].reshape(-1, 3),
            cell_rgb[:, w - 2 : w, :].reshape(-1, 3),
        ],
        axis=0,
    )
    bg_rgb = np.median(ring, axis=0).astype(np.float32)
    dist = np.linalg.norm(cell_rgb.astype(np.float32) - bg_rgb, axis=2)

    bg_mask = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    def try_seed(y: int, x: int) -> None:
        if not bg_mask[y, x] and dist[y, x] <= dist_thresh:
            bg_mask[y, x] = True
            q.append((y, x))

    for x in range(w):
        try_seed(0, x)
        try_seed(h - 1, x)
    for y in range(h):
        try_seed(y, 0)
        try_seed(y, w - 1)

    while q:
        y, x = q.popleft()
        if y > 0 and not bg_mask[y - 1, x] and dist[y - 1, x] <= dist_thresh:
            bg_mask[y - 1, x] = True
            q.append((y - 1, x))
        if y + 1 < h and not bg_mask[y + 1, x] and dist[y + 1, x] <= dist_thresh:
            bg_mask[y + 1, x] = True
            q.append((y + 1, x))
        if x > 0 and not bg_mask[y, x - 1] and dist[y, x - 1] <= dist_thresh:
            bg_mask[y, x - 1] = True
            q.append((y, x - 1))
        if x + 1 < w and not bg_mask[y, x + 1] and dist[y, x + 1] <= dist_thresh:
            bg_mask[y, x + 1] = True
            q.append((y, x + 1))

    return bg_mask, dist, bg_rgb


def punch_interior_holes(
    cell_rgb: np.ndarray, bg_mask: np.ndarray, dist: np.ndarray
) -> np.ndarray:
    """Remove flat background islands trapped inside rings, discs, and pot handles."""
    h, w, _ = cell_rgb.shape
    padded = cell_rgb.astype(np.float32)
    max_nb = np.maximum.reduce(
        [
            np.roll(padded, 1, axis=0),
            np.roll(padded, -1, axis=0),
            np.roll(padded, 1, axis=1),
            np.roll(padded, -1, axis=1),
            padded,
        ]
    )
    min_nb = np.minimum.reduce(
        [
            np.roll(padded, 1, axis=0),
            np.roll(padded, -1, axis=0),
            np.roll(padded, 1, axis=1),
            np.roll(padded, -1, axis=1),
            padded,
        ]
    )
    local_range = np.linalg.norm(max_nb - min_nb, axis=2)
    candidate = (~bg_mask) & (dist <= 11.0) & (local_range <= 12.0)

    visited = np.zeros((h, w), dtype=bool)
    updated = bg_mask.copy()
    for sy in range(2, h - 2):
        for sx in range(2, w - 2):
            if not candidate[sy, sx] or visited[sy, sx]:
                continue
            comp: list[tuple[int, int]] = []
            q: deque[tuple[int, int]] = deque([(sy, sx)])
            visited[sy, sx] = True
            while q:
                y, x = q.popleft()
                comp.append((y, x))
                for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                    if (
                        0 < ny < h - 1
                        and 0 < nx < w - 1
                        and not visited[ny, nx]
                        and not bg_mask[ny, nx]
                        and dist[ny, nx] <= 15.0
                    ):
                        visited[ny, nx] = True
                        q.append((ny, nx))
            if len(comp) >= 24:
                for cy, cx in comp:
                    updated[cy, cx] = True
    return updated


def prune_tiny_speckles(fg_mask: np.ndarray, min_area: int = 18) -> np.ndarray:
    """Keep foreground connected components larger than min_area pixels."""
    h, w = fg_mask.shape
    visited = np.zeros((h, w), dtype=bool)
    cleaned = np.zeros((h, w), dtype=bool)
    for sy in range(h):
        for sx in range(w):
            if not fg_mask[sy, sx] or visited[sy, sx]:
                continue
            comp: list[tuple[int, int]] = []
            q: deque[tuple[int, int]] = deque([(sy, sx)])
            visited[sy, sx] = True
            while q:
                y, x = q.popleft()
                comp.append((y, x))
                for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                    if 0 <= ny < h and 0 <= nx < w and fg_mask[ny, nx] and not visited[ny, nx]:
                        visited[ny, nx] = True
                        q.append((ny, nx))
            if len(comp) >= min_area:
                for cy, cx in comp:
                    cleaned[cy, cx] = True
    return cleaned


def bake_single_cell(cell_rgb: np.ndarray, item_rel_path: str) -> Image.Image:
    """Extract painted object, decontaminate dark fringe, and fit into 128x128 RGBA."""
    tight = item_rel_path in TIGHT_BG_ITEMS
    bfs_thresh = 14.5 if tight else 19.0
    bg_mask, dist, bg_rgb = border_bfs_mask(cell_rgb, dist_thresh=bfs_thresh)

    if item_rel_path in HOLE_PUNCH_ITEMS:
        bg_mask = punch_interior_holes(cell_rgb, bg_mask, dist)

    fg_mask = prune_tiny_speckles(~bg_mask, min_area=18)

    # Identify 1px and 2px boundary rings around background for clean feather + fringe removal.
    b_up = np.roll(~fg_mask, 1, axis=0)
    b_dn = np.roll(~fg_mask, -1, axis=0)
    b_lt = np.roll(~fg_mask, 1, axis=1)
    b_rt = np.roll(~fg_mask, -1, axis=1)
    edge1 = fg_mask & (b_up | b_dn | b_lt | b_rt)

    alpha = np.where(fg_mask, 1.0, 0.0).astype(np.float32)
    feather_hi = bfs_thresh + (8.0 if tight else 12.0)
    feather_lo = max(4.0, bfs_thresh - 4.0)
    edge_alpha = np.clip((dist - feather_lo) / max(1.0, feather_hi - feather_lo), 0.15, 1.0)
    alpha = np.where(edge1 & (dist < feather_hi), edge_alpha, alpha)

    rgb_f = cell_rgb.astype(np.float32)
    decon_mask = edge1 & (alpha > 0.05) & (alpha < 0.98)
    safe_a = np.maximum(alpha[..., None], 0.35)
    decon_rgb = np.clip((rgb_f - (1.0 - alpha[..., None]) * bg_rgb[None, None, :]) / safe_a, 0, 255)
    rgb_clean = np.where(decon_mask[..., None], decon_rgb, rgb_f)

    # Soft bottom feather on cropped horse bust icons so bottom edges integrate smoothly.
    ys, xs = np.where(alpha > 0.08)
    if ys.size == 0:
        raise ValueError(f"Empty foreground detected for {item_rel_path}")
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1

    if item_rel_path.startswith("mounts/"):
        fade_rows = min(8, max(3, (y1 - y0) // 18))
        for k in range(fade_rows):
            ry = y1 - 1 - k
            factor = (k + 1) / (fade_rows + 1)
            alpha[ry, :] *= factor
        fade_cols = min(8, max(3, (x1 - x0) // 18))
        for k in range(fade_cols):
            cx = x0 + k
            factor = (k + 1) / (fade_cols + 1)
            alpha[:, cx] *= factor

    rgba_crop = np.dstack([np.clip(rgb_clean, 0, 255).astype(np.uint8), np.clip(alpha * 255.0, 0, 255).astype(np.uint8)])
    crop_img = Image.fromarray(rgba_crop[y0:y1, x0:x1], mode="RGBA")

    cw, ch = crop_img.size
    target_box = MOUNT_FIT_SIZE if item_rel_path.startswith("mounts/") else FIT_SIZE
    scale = min(target_box / max(1, cw), target_box / max(1, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))

    r, g, b, a = crop_img.split()
    rgb_resized = Image.merge("RGB", (r, g, b)).resize((nw, nh), Image.Resampling.LANCZOS)
    rgb_sharp = rgb_resized.filter(ImageFilter.UnsharpMask(radius=0.7, percent=60, threshold=2))
    a_resized = a.resize((nw, nh), Image.Resampling.LANCZOS)
    icon_resized = Image.merge("RGBA", (*rgb_sharp.split(), a_resized))

    canvas = Image.new("RGBA", (CANVAS_SIZE, CANVAS_SIZE), (0, 0, 0, 0))
    px = (CANVAS_SIZE - nw) // 2
    py = (CANVAS_SIZE - nh) // 2
    canvas.alpha_composite(icon_resized, dest=(px, py))
    return canvas


def build_qa_contact_grids(
    baked: list[tuple[str, Image.Image]], qa_dir: Path
) -> list[Path]:
    """Write dark-slot + checkerboard QA contact grids for visual inspection."""
    groups: list[tuple[str, list[tuple[str, Image.Image]]]] = [
        (
            "qa_baked_01_equipment.png",
            [item for item in baked if item[0].startswith("equipment/")],
        ),
        (
            "qa_baked_02_gems.png",
            [item for item in baked if item[0].startswith("gems/")],
        ),
        (
            "qa_baked_03_mounts_fish_wines.png",
            [
                item
                for item in baked
                if item[0].startswith(("mounts/", "fish/"))
                or (
                    item[0].startswith("consumables/")
                    and any(
                        tok in item[0]
                        for tok in ("ruou_", "tuu", "com_chay", "tra_", "luong_kho")
                    )
                )
            ],
        ),
        (
            "qa_baked_04_materials_alchemy.png",
            [
                item
                for item in baked
                if item[0].startswith("materials/")
                or (
                    item[0].startswith("consumables/")
                    and not any(
                        tok in item[0]
                        for tok in ("ruou_", "tuu", "com_chay", "tra_", "luong_kho")
                    )
                )
            ],
        ),
    ]

    emitted: list[Path] = []
    cols = 8
    tile_w = 144
    tile_h = 160
    for filename, items in groups:
        if not items:
            continue
        rows = (len(items) + cols - 1) // cols
        board = Image.new("RGBA", (cols * tile_w, rows * tile_h), (18, 20, 22, 255))
        draw = ImageDraw.Draw(board)
        for idx, (rel_path, icon) in enumerate(items):
            r = idx // cols
            c = idx % cols
            ox = c * tile_w
            oy = r * tile_h
            # Draw subtle checkerboard left half + dark slot #1b1d20 right half behind icon
            # so both bright and dark halo defects are immediately obvious.
            slot_x = ox + (tile_w - CANVAS_SIZE) // 2
            slot_y = oy + 4
            draw.rectangle(
                [slot_x, slot_y, slot_x + CANVAS_SIZE - 1, slot_y + CANVAS_SIZE - 1],
                fill=(27, 29, 32, 255),
                outline=(68, 56, 40, 255),
            )
            for cy in range(slot_y, slot_y + CANVAS_SIZE, 16):
                for cx in range(slot_x, slot_x + CANVAS_SIZE // 2, 16):
                    light = ((cx // 16) + (cy // 16)) % 2 == 0
                    shade = (44, 46, 50, 255) if light else (32, 34, 38, 255)
                    draw.rectangle([cx, cy, cx + 15, cy + 15], fill=shade)
            board.alpha_composite(icon, dest=(slot_x, slot_y))
            short_label = rel_path.split("/", 1)[-1][:20]
            draw.text((ox + 8, oy + 138), short_label, fill=(214, 198, 164, 255))

        out_path = qa_dir / filename
        board.save(out_path, optimize=True)
        emitted.append(out_path)
    return emitted


def bake_all(sheets_dir: Path, out_dir: Path, qa_dir: Path) -> list[tuple[str, Image.Image]]:
    baked: list[tuple[str, Image.Image]] = []
    seen_paths: set[str] = set()

    for prefix, rows, cols, item_paths in SHEET_SPECS:
        sheet_path = find_sheet_file(sheets_dir, prefix)
        with Image.open(sheet_path) as im:
            rgb = np.array(im.convert("RGB"))
        row_splits, col_splits = find_grid_seams(rgb, rows, cols)
        expected = rows * cols
        if len(item_paths) != expected:
            raise ValueError(f"{prefix}: expected {expected} items, got {len(item_paths)}")

        for r in range(rows):
            for c in range(cols):
                rel_path = item_paths[r * cols + c]
                if rel_path in seen_paths:
                    raise ValueError(f"Duplicate item path: {rel_path}")
                seen_paths.add(rel_path)

                y0, y1 = row_splits[r], row_splits[r + 1]
                x0, x1 = col_splits[c], col_splits[c + 1]
                cell_rgb = rgb[y0:y1, x0:x1]
                icon = bake_single_cell(cell_rgb, rel_path)
                dest = out_dir / f"{rel_path}.png"
                dest.parent.mkdir(parents=True, exist_ok=True)
                icon.save(dest, optimize=True)
                baked.append((rel_path, icon))

    qa_dir.mkdir(parents=True, exist_ok=True)
    qa_paths = build_qa_contact_grids(baked, qa_dir)
    print(f"Baked {len(baked)} icons to {out_dir}")
    for qp in qa_paths:
        print(f"QA contact grid: {qp}")
    return baked


def parse_args(argv: Iterable[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Bake Wave 4 painted item icons.")
    parser.add_argument("--sheets-dir", type=Path, default=DEFAULT_SHEETS_DIR)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument("--qa-dir", type=Path, default=DEFAULT_SHEETS_DIR)
    return parser.parse_args(list(argv) if argv is not None else None)


def main(argv: Iterable[str] | None = None) -> int:
    args = parse_args(argv)
    bake_all(args.sheets_dir, args.out_dir, args.qa_dir)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
