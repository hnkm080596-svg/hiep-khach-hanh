"""Pure-Python unit tests for Wuxia Level B pipeline, PBR unpacking, and VFX flipbook converter.

Runs completely offline using synthetic in-memory images and temporary directories
without requiring Unity, Blender, or external AssetBundles.
"""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

PIPELINE_ROOT = Path(__file__).resolve().parents[1]
if str(PIPELINE_ROOT) not in sys.path:
    sys.path.insert(0, str(PIPELINE_ROOT))

from wuxia_pipeline.constants import (  # noqa: E402
    CANONICAL_ACTIONS,
    CELL_SIZE,
    DIRECTION_YAW_DEG,
    DIRECTIONS_8,
    SCHEMA_VERSION,
    VFX_SCHEMA_VERSION,
    compute_foot_pivot,
    load_pipeline_config,
    resolve_directions,
    unitypy_obj_to_gltf_xyz,
)
from wuxia_pipeline.level_b_core import (  # noqa: E402
    apply_palette_lut,
    assert_frame_hygiene,
    build_crimson_gold_palette,
    build_horizontal_sprite_sheet,
    build_master_palette,
    build_pack_manifest,
    composite_modular_layers,
    is_safe_relative_png_path,
    prepare_pixel_frame,
    quantize_frame_indices,
)
from wuxia_pipeline.pbr_utils import (  # noqa: E402
    split_unity_mask_map,
    unpack_unity_normal_dxt5nm,
)
from wuxia_pipeline.vfx_flipbook import (  # noqa: E402
    convert_to_vfx_flipbook,
    extract_vfx_alpha,
)


def _count_outline_thickness(alpha_2d: np.ndarray) -> int:
    """Measure opaque pixel span on row 64 around a solid centered box."""
    ys, xs = np.where(alpha_2d > 0)
    return int(xs.max() - xs.min() + 1) if len(xs) > 0 else 0


class TestConstantsAndConfig(unittest.TestCase):
    def test_eight_direction_yaw_mapping_and_order(self) -> None:
        self.assertEqual(len(DIRECTIONS_8), 8)
        self.assertEqual(set(DIRECTION_YAW_DEG.keys()), set(DIRECTIONS_8))
        self.assertEqual(DIRECTION_YAW_DEG["south"], 180.0)
        self.assertEqual(DIRECTION_YAW_DEG["south-east"], -135.0)
        self.assertEqual(DIRECTION_YAW_DEG["north"], 0.0)
        self.assertEqual(resolve_directions("south-east"), ("south-east",))
        self.assertEqual(resolve_directions("all"), DIRECTIONS_8)
        self.assertEqual(resolve_directions("east, west, east"), ("east", "west"))
        with self.assertRaises(ValueError):
            resolve_directions("upward")

    def test_compute_foot_pivot_and_rest_taxonomy(self) -> None:
        pivot = compute_foot_pivot()
        self.assertEqual(pivot["x"], 0.5)
        self.assertAlmostEqual(pivot["y"], 0.8582, places=4)
        self.assertIn("rest", CANONICAL_ACTIONS)
        self.assertNotIn("meditate", CANONICAL_ACTIONS)

    def test_unitypy_obj_to_gltf_preserves_right_handed_det(self) -> None:
        mat = np.array([
            unitypy_obj_to_gltf_xyz(1.0, 0.0, 0.0),
            unitypy_obj_to_gltf_xyz(0.0, 1.0, 0.0),
            unitypy_obj_to_gltf_xyz(0.0, 0.0, 1.0),
        ], dtype=np.float64)
        self.assertAlmostEqual(float(np.linalg.det(mat)), 1.0, places=6)

    def test_load_pipeline_config_json_and_env_precedence(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            cfg_p = Path(tmp) / "cfg.json"
            cfg_p.write_text(
                json.dumps({"bundles_dir": "/from/file", "camera": {"samples": 16}}),
                encoding="utf-8",
            )
            cfg = load_pipeline_config(cfg_p, env={"WUXIA_PIPELINE_BUNDLES_DIR": "/from/env"})
            self.assertEqual(cfg["bundles_dir"], "/from/env")
            self.assertEqual(cfg["camera"]["samples"], 16)
            self.assertEqual(cfg["camera"]["cell_size"], CELL_SIZE)


class TestLevelBCore(unittest.TestCase):
    def test_prepare_quantize_hygiene_and_composite_outline(self) -> None:
        raw = np.zeros((256, 256, 4), dtype=np.uint8)
        # Body patch centered at [96:160, 96:160] -> downsamples cleanly to 128px [48:80, 48:80]
        raw[96:160, 96:160] = [40, 50, 80, 255]
        # Warm skin highlight inside body
        raw[104:120, 112:136] = [215, 165, 130, 255]
        # Jade sash stripe
        raw[132:144, 100:156] = [45, 165, 135, 255]
        # Isolated 1x1 orphan noise spec far from character
        raw[40, 40] = [200, 200, 200, 255]

        rgb, mask = prepare_pixel_frame(Image.fromarray(raw, mode="RGBA"), CELL_SIZE)
        # Orphan speck at (20, 20) should be stripped by 4-connected orphan guard
        self.assertFalse(bool(mask[20, 20]))

        pal = build_master_palette([(rgb, mask)], colors=16)
        self.assertLessEqual(len(pal), 16)

        body_rgba, idx_map = quantize_frame_indices(rgb, mask, pal, with_outline=False)
        assert_frame_hygiene(body_rgba, label="body")

        # Crimson LUT preserves warm skin while boosting red channel on dark coat pixels
        crim_pal = build_crimson_gold_palette(pal)
        crim_rgba = apply_palette_lut(idx_map, crim_pal)
        assert_frame_hygiene(crim_rgba, label="body_crimson")
        skin_px_orig = body_rgba[55, 62, :3]
        skin_px_crim = crim_rgba[55, 62, :3]
        self.assertTrue(int(skin_px_orig[0]) > int(skin_px_orig[1]) > int(skin_px_orig[2]))
        self.assertTrue(np.allclose(skin_px_orig, skin_px_crim, atol=2))

        # Coat pixel at (72, 62) turns crimson (R becomes dominant)
        coat_orig = body_rgba[75, 62, :3]
        coat_crim = crim_rgba[75, 62, :3]
        self.assertGreater(int(coat_crim[0]), int(coat_orig[0]))

        # Head and weapon overlapping slices test Z-precedence (weapon > head > body) and single 1px outline
        head_rgba = np.zeros((CELL_SIZE, CELL_SIZE, 4), dtype=np.uint8)
        head_rgba[40:56, 56:72] = [30, 28, 32, 255]
        weapon_rgba = np.zeros((CELL_SIZE, CELL_SIZE, 4), dtype=np.uint8)
        weapon_rgba[44:64, 62:66] = [210, 220, 235, 255]

        comp = composite_modular_layers(body_rgba, head_rgba, weapon_rgba)
        comp_arr = np.asarray(comp)
        assert_frame_hygiene(comp_arr, label="composite")
        # Overlap pixel (50, 63) belongs to top weapon layer
        self.assertEqual(tuple(comp_arr[50, 63].tolist()), (210, 220, 235, 255))
        # Verify single 1px outline (body [48:80] grows by 1px each side -> 34px wide on lower row)
        self.assertEqual(_count_outline_thickness(comp_arr[74:75, :, 3]), 34)

    def test_hygiene_rejects_semi_alpha_and_border_clip(self) -> None:
        bad_alpha = np.zeros((32, 32, 4), dtype=np.uint8)
        bad_alpha[10, 10] = [100, 100, 100, 128]
        with self.assertRaises(ValueError):
            assert_frame_hygiene(bad_alpha, label="semi")

        bad_border = np.zeros((32, 32, 4), dtype=np.uint8)
        bad_border[0, 16] = [255, 255, 255, 255]
        with self.assertRaises(ValueError):
            assert_frame_hygiene(bad_border, label="border")

    def test_sprite_sheet_and_manifest_security(self) -> None:
        fr1 = Image.new("RGBA", (32, 32), (10, 20, 30, 255))
        fr2 = Image.new("RGBA", (32, 32), (40, 50, 60, 255))
        sheet = build_horizontal_sprite_sheet([fr1, fr2])
        self.assertEqual(sheet.size, (64, 32))

        manifest = build_pack_manifest(
            pack_id="ba026_test",
            display_name="Test Hero",
            character_code="ba026",
            actions={
                "rest": {
                    "fps": 8,
                    "loop": True,
                    "frameCount": 2,
                    "directions": {
                        "south-east": {
                            "composite": "sheets/rest_south-east_composite.png",
                            "layers": {"body": "sheets/rest_south-east_body.png"},
                        }
                    },
                }
            },
        )
        self.assertEqual(manifest["schemaVersion"], SCHEMA_VERSION)
        self.assertEqual(manifest["defaultAction"], "rest")

        self.assertFalse(is_safe_relative_png_path("../secret.png"))
        self.assertFalse(is_safe_relative_png_path("/abs/path.png"))
        self.assertFalse(is_safe_relative_png_path("sheets/not_png.txt"))
        with self.assertRaises(ValueError):
            build_pack_manifest(
                pack_id="ba026_test",
                display_name="Bad",
                character_code="ba026",
                actions={
                    "idle": {
                        "fps": 12,
                        "loop": True,
                        "frameCount": 1,
                        "directions": {"south-east": {"composite": "../evil.png"}},
                    }
                },
            )


class TestPbrUtils(unittest.TestCase):
    def test_dxt5nm_unpack_and_mask_split(self) -> None:
        nrm = np.zeros((8, 8, 4), dtype=np.uint8)
        nrm[:, :, 0] = 255
        # Mix two halves to yield non-zero std dev on G and A channels
        nrm[:4, :, 1] = 128
        nrm[4:, :, 1] = 200
        nrm[:, :4, 3] = 128
        nrm[:, 4:, 3] = 190
        out_rgb, is_dxt = unpack_unity_normal_dxt5nm(nrm)
        self.assertTrue(is_dxt)
        self.assertEqual(int(out_rgb[0, 0, 0]), 128)
        self.assertEqual(int(out_rgb[0, 0, 1]), 128)
        self.assertGreaterEqual(int(out_rgb[0, 0, 2]), 250)

        msk = np.zeros((4, 4, 4), dtype=np.uint8)
        msk[:, :, 0] = 200  # metallic
        msk[:, :, 1] = 150  # ao
        msk[:, :, 3] = 60   # smoothness -> roughness 195
        met, ao, rgh = split_unity_mask_map(msk)
        self.assertEqual(int(met[0, 0]), 200)
        self.assertEqual(int(ao[0, 0]), 150)
        self.assertEqual(int(rgh[0, 0]), 195)


class TestVfxFlipbook(unittest.TestCase):
    def test_luma_add_zeroes_outer_border_to_prevent_add_box_seam(self) -> None:
        # Even if raw AI video has full glow reaching the edges, edge_fade guarantees 0 alpha border.
        frame = np.full((64, 64, 4), [240, 180, 60, 255], dtype=np.uint8)
        out = extract_vfx_alpha(frame, mode="luma-add", alpha_floor=10, edge_fade_px=6)
        self.assertEqual(int(out[0, :, 3].max()), 0)
        self.assertEqual(int(out[-1, :, 3].max()), 0)
        self.assertEqual(int(out[:, 0, 3].max()), 0)
        self.assertEqual(int(out[:, -1, 3].max()), 0)
        self.assertEqual(int(out[32, 32, 3]), 239)

    def test_ink_white_extracts_dark_stroke_and_drops_white_paper(self) -> None:
        frame = np.full((64, 64, 4), 255, dtype=np.uint8)
        frame[24:40, 24:40] = [18, 16, 20, 255]
        out = extract_vfx_alpha(frame, mode="ink-white", alpha_floor=10, edge_fade_px=4)
        self.assertEqual(int(out[8, 8, 3]), 0)
        self.assertEqual(int(out[32, 32, 3]), 238)
        self.assertLess(int(out[32, 32, 0]), 30)

    def test_convert_gif_and_pixel_finish_and_fail_closed_missing_ffmpeg(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_p = Path(tmp)
            gif_frames = []
            for idx in range(6):
                arr = np.zeros((64, 64, 3), dtype=np.uint8)
                r = 8 + idx * 2
                arr[32 - r : 32 + r, 32 - r : 32 + r] = [255, 160, 40]
                gif_frames.append(Image.fromarray(arr, mode="RGB"))
            gif_path = tmp_p / "dragon_glow.gif"
            gif_frames[0].save(
                gif_path,
                save_all=True,
                append_images=gif_frames[1:],
                duration=80,
                loop=0,
            )

            out_dir = tmp_p / "out_hd"
            res = convert_to_vfx_flipbook(
                input_path=gif_path,
                out_dir=out_dir,
                vfx_id="dragon_glow",
                mode="luma-add",
                target_size=64,
                target_frames=4,
                fps=16,
                finish="hd",
                ground_squash_y=0.55,
            )
            self.assertEqual(res["manifest"]["schemaVersion"], VFX_SCHEMA_VERSION)
            self.assertEqual(res["manifest"]["blendMode"], "ADD")
            self.assertEqual(res["manifest"]["groundSquashY"], 0.55)
            with Image.open(res["sheet_path"]) as sheet_im:
                self.assertEqual(sheet_im.size, (256, 64))

            # Pixel finish with pre-keyed PNG dir produces binary {0, 255} alpha sheet
            png_dir = tmp_p / "png_seq"
            png_dir.mkdir()
            for idx in range(3):
                rgba = np.zeros((64, 64, 4), dtype=np.uint8)
                rgba[20:44, 20:44] = [240, 80, 60, 255]
                Image.fromarray(rgba, mode="RGBA").save(png_dir / f"f_{idx:02d}.png")
            out_px = tmp_p / "out_px"
            res_px = convert_to_vfx_flipbook(
                input_path=png_dir,
                out_dir=out_px,
                vfx_id="spark_px",
                mode="alpha-normal",
                target_size=32,
                target_frames=3,
                finish="pixel",
                edge_fade_px=2,
            )
            self.assertEqual(res_px["manifest"]["sampling"], "NEAREST")
            with Image.open(res_px["sheet_path"]) as px_sheet:
                alpha_vals = set(np.unique(np.asarray(px_sheet)[:, :, 3]).tolist())
                self.assertTrue(alpha_vals.issubset({0, 255}))

            fake_mp4 = tmp_p / "clip.mp4"
            fake_mp4.write_bytes(b"not-a-real-mp4")
            with self.assertRaises(RuntimeError) as ctx:
                convert_to_vfx_flipbook(
                    input_path=fake_mp4,
                    out_dir=tmp_p / "out_fail",
                    vfx_id="fail_clip",
                    ffmpeg_exe="__nonexistent_ffmpeg_binary__",
                )
            self.assertIn("ffmpeg", str(ctx.exception).lower())


if __name__ == "__main__":
    unittest.main()
