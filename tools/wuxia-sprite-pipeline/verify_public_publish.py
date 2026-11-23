"""Verify final M1 published assets in public/assets/ match policy and Level B invariants."""

from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import verify_wave1_outputs as v  # noqa: E402

REPO_ROOT = SCRIPT_DIR.parent.parent
PUBLIC_ASSETS = REPO_ROOT / "public" / "assets"

EXPECTED_PUBLIC_SPRITES = (
    "vo_mon_nam_ba026",
    "vo_mon_nu_dd001",
    "mob_son_tac_bc003",
    "mob_moc_nhan_za001",
    "prop_tieu_xa",
)
EXPECTED_VFX = (
    "vfx_slash_basic",
    "vfx_wind_strike",
    "vfx_qinggong_dash",
    "vfx_wuxing_burst",
)
EXPECTED_MAPS = ("thanh_phong_thon",)


def _verify_map_bundle(map_dir: Path, mcs_bundle_p: Path) -> None:
    """Assert public bundle.json is valid MCS output and byte-identical to compiled draft-preview."""
    pub_bundle_p = map_dir / "bundle.json"
    if not pub_bundle_p.is_file():
        raise AssertionError(f"Missing published map bundle.json: {pub_bundle_p}")
    if not mcs_bundle_p.is_file():
        raise AssertionError(f"Missing MCS compiled bundle.json: {mcs_bundle_p}")

    pub_bytes = pub_bundle_p.read_bytes()
    mcs_bytes = mcs_bundle_p.read_bytes()
    if pub_bytes != mcs_bytes:
        raise AssertionError(f"Byte mismatch between {pub_bundle_p} and {mcs_bundle_p}")

    bundle = json.loads(pub_bytes.decode("utf-8"))
    if bundle.get("schemaVersion") != "1.0.0-mcs":
        raise AssertionError(f"Unexpected bundle schemaVersion: {bundle.get('schemaVersion')!r}")
    report = bundle.get("compileReport", {})
    if report.get("ok") is not True:
        raise AssertionError(f"bundle compileReport.ok is not True: {report.get('ok')!r}")
    if report.get("errors") != [] or report.get("warnings") != []:
        raise AssertionError(
            f"bundle compileReport has diagnostics: errors={report.get('errors')!r}, warnings={report.get('warnings')!r}"
        )


def verify_public_assets(public_root: Path = PUBLIC_ASSETS) -> None:
    """Assert published sprite packs, audio, VFX, maps, and asset-catalog.json match M1 locks."""
    sprites_dir = public_root / "sprites"
    v.EXPECTED_PACKS = {k: v.EXPECTED_PACKS[k] for k in EXPECTED_PUBLIC_SPRITES}
    v.verify_sprite_packs(sprites_dir)

    # Bronze dummy (17B Shaolin) must NOT be published to M1 starter public sprites.
    dong_dir = sprites_dir / "mob_dong_nhan_za001"
    if dong_dir.exists():
        raise AssertionError(f"mob_dong_nhan_za001 must remain unpublished in art-source only: {dong_dir}")

    v.verify_audio(public_root / "audio")

    # Verify M1 VFX flipbooks + manifest
    vfx_dir = public_root / "vfx"
    vfx_index = json.loads((vfx_dir / "vfx-manifest.json").read_text(encoding="utf-8"))
    if vfx_index.get("schemaVersion") != "1.0.0-wuxia-vfx-index":
        raise AssertionError(f"Unexpected vfx-manifest schemaVersion: {vfx_index.get('schemaVersion')}")
    entries_by_id = {e["vfxId"]: e for e in vfx_index.get("entries", [])}
    if set(entries_by_id.keys()) != set(EXPECTED_VFX):
        raise AssertionError(f"Unexpected VFX entries: {sorted(entries_by_id.keys())}")
    for vid in EXPECTED_VFX:
        meta = json.loads((vfx_dir / vid / f"{vid}.vfx.json").read_text(encoding="utf-8"))
        if meta.get("schemaVersion") != "1.0.0-wuxia-vfx":
            raise AssertionError(f"Invalid VFX schemaVersion in {vid}")
        sheet_p = vfx_dir / vid / meta["sheet"]
        if not sheet_p.is_file():
            raise AssertionError(f"Missing VFX sheet: {sheet_p}")
        with Image.open(sheet_p) as im:
            exp_size = (meta["frameWidth"] * meta["frameCount"], meta["frameHeight"])
            if im.size != exp_size:
                raise AssertionError(f"{vid} sheet size {im.size} != {exp_size}")

    # Verify published Thanh Phong Thon Mau 1 map
    map_dir = public_root / "maps" / "thanh_phong_thon"
    map_manifest = json.loads((map_dir / "manifest.json").read_text(encoding="utf-8"))
    expected_fields = {
        "schemaVersion": "1.0.0-wuxia-map",
        "zoneId": "zone_starter_courtyard",
        "slug": "thanh_phong_thon",
        "width": 2000,
        "height": 1280,
        "groundUrl": "maps/thanh_phong_thon/ground.png",
    }
    for k, exp in expected_fields.items():
        if map_manifest.get(k) != exp:
            raise AssertionError(f"Map manifest field '{k}'={map_manifest.get(k)!r} != {exp!r}")
    if map_manifest.get("occluders") != []:
        raise AssertionError(f"Map manifest occluders must be [], got {map_manifest.get('occluders')!r}")

    ground_p = public_root / map_manifest["groundUrl"]
    if not ground_p.is_file():
        raise AssertionError(f"Missing map ground PNG: {ground_p}")
    with Image.open(ground_p) as gim:
        if gim.size != (2000, 1280):
            raise AssertionError(f"Map ground.png size {gim.size} != (2000, 1280)")

    mcs_bundle_p = (
        REPO_ROOT
        / "tools"
        / "map-creation-studio"
        / "projects"
        / "thanh_phong_thon"
        / "compiled"
        / "draft-preview"
        / "bundle.json"
    )
    _verify_map_bundle(map_dir, mcs_bundle_p)

    # Verify top-level asset-catalog.json parity
    catalog = json.loads((public_root / "asset-catalog.json").read_text(encoding="utf-8"))
    if catalog.get("spritePacks") != list(EXPECTED_PUBLIC_SPRITES):
        raise AssertionError(f"Catalog spritePacks mismatch: {catalog.get('spritePacks')}")
    if catalog.get("vfxPacks") != list(EXPECTED_VFX):
        raise AssertionError(f"Catalog vfxPacks mismatch: {catalog.get('vfxPacks')}")
    if catalog.get("maps") != list(EXPECTED_MAPS):
        raise AssertionError(f"Catalog maps mismatch: {catalog.get('maps')}")

    print(
        f"[PASS PUBLIC M1] sprites={len(EXPECTED_PUBLIC_SPRITES)} (no dong_nhan), "
        f"vfx={len(EXPECTED_VFX)}, maps={list(EXPECTED_MAPS)} (2000x1280, bundle=1.0.0-mcs)"
    )


if __name__ == "__main__":
    verify_public_assets()
