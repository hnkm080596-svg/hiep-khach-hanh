"""Deep integrity verifier for Wave 1 (M1) sprite packs and audio assets."""

from __future__ import annotations

import json
import sys
import wave
from pathlib import Path

import numpy as np
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from wuxia_pipeline.constants import DIRECTIONS_8, SCHEMA_VERSION  # noqa: E402
from wuxia_pipeline.level_b_core import assert_frame_hygiene, is_safe_relative_png_path  # noqa: E402

EXPECTED_PACKS = {
    "vo_mon_nam_ba026": {
        "cellSize": 128,
        "actions": ("idle", "walk", "run", "attack", "hurt", "die", "rest"),
        "requireLayers": True,
    },
    "vo_mon_nu_dd001": {
        "cellSize": 128,
        "actions": ("idle", "walk", "run", "attack", "hurt", "die", "rest"),
        "requireLayers": False,
    },
    "mob_son_tac_bc003": {
        "cellSize": 128,
        "actions": ("idle", "walk", "run", "attack", "hurt", "die", "rest"),
        "requireLayers": False,
    },
    "mob_moc_nhan_za001": {
        "cellSize": 128,
        "actions": ("idle", "walk", "run", "attack", "hurt", "die", "rest"),
        "requireLayers": False,
    },
    "mob_dong_nhan_za001": {
        "cellSize": 128,
        "actions": ("idle", "walk", "run", "attack", "hurt", "die", "rest"),
        "requireLayers": False,
    },
    "prop_tieu_xa": {
        "cellSize": 256,
        "actions": ("idle", "walk", "run"),
        "requireLayers": False,
    },
}


def verify_sprite_packs(packs_root: Path) -> None:
    for pack_id, spec in EXPECTED_PACKS.items():
        pack_dir = packs_root / pack_id
        manifest_p = pack_dir / "manifest.json"
        if not manifest_p.is_file():
            raise FileNotFoundError(f"Missing manifest: {manifest_p}")
        m = json.loads(manifest_p.read_text(encoding="utf-8"))

        assert m["schemaVersion"] == SCHEMA_VERSION, f"{pack_id}: bad schemaVersion"
        assert m["packId"] == pack_id, f"{pack_id}: packId mismatch"
        assert m["cellSize"] == spec["cellSize"], f"{pack_id}: unexpected cellSize {m['cellSize']}"
        assert "meditate" not in m["actions"], f"{pack_id}: forbidden 'meditate' pose present"
        for req_act in spec["actions"]:
            assert req_act in m["actions"], f"{pack_id}: missing action '{req_act}'"

        cell = int(m["cellSize"])
        checked_sheets = 0
        for act_name, act_def in m["actions"].items():
            fc = int(act_def["frameCount"])
            dirs = act_def["directions"]
            for d in DIRECTIONS_8:
                assert d in dirs, f"{pack_id}/{act_name}: missing direction '{d}'"
                entry = dirs[d]
                assert "composite" in entry and entry["composite"], f"{pack_id}/{act_name}/{d}: missing composite"
                paths_to_check = [entry["composite"]]
                if spec["requireLayers"]:
                    layers = entry.get("layers") or {}
                    for lkey in ("body", "head", "weapon"):
                        assert lkey in layers and layers[lkey], f"{pack_id}/{act_name}/{d}: missing layer '{lkey}'"
                        paths_to_check.append(layers[lkey])

                for rel in paths_to_check:
                    assert is_safe_relative_png_path(rel), f"{pack_id}: unsafe path '{rel}'"
                    png_p = pack_dir / rel
                    assert png_p.is_file(), f"{pack_id}: missing file '{png_p}'"
                    with Image.open(png_p) as im:
                        arr = np.asarray(im.convert("RGBA"))
                    assert arr.shape == (cell, cell * fc, 4), (
                        f"{pack_id}/{rel}: shape {arr.shape} != {(cell, cell * fc, 4)}"
                    )
                    for k in range(fc):
                        frame = arr[:, k * cell : (k + 1) * cell, :]
                        assert_frame_hygiene(
                            frame,
                            label=f"{pack_id}/{act_name}/{d}/{Path(rel).name}#f{k}",
                            check_border_clip=True,
                        )
                    checked_sheets += 1
        print(f"[PASS PACK] {pack_id:22s} cellSize={cell} actions={len(m['actions'])} verified_strips={checked_sheets}")


def verify_audio(audio_root: Path) -> None:
    manifest_p = audio_root / "audio-manifest.json"
    if not manifest_p.is_file():
        raise FileNotFoundError(f"Missing audio manifest: {manifest_p}")
    m = json.loads(manifest_p.read_text(encoding="utf-8"))
    entries = m["entries"]
    assert len(entries) == 72, f"Expected 72 Wave 1 audio entries, got {len(entries)}"
    for e in entries:
        fp = audio_root / e["file"]
        assert fp.is_file(), f"Missing audio file: {fp}"
        raw = fp.read_bytes()
        assert len(raw) == e["bytes"] and len(raw) > 1000, f"Bad byte length for {fp}"
        assert raw[:4] == b"RIFF" and raw[8:12] == b"WAVE", f"Invalid RIFF WAVE header on {fp}"
        with wave.open(str(fp), "rb") as wf:
            assert wf.getnframes() > 0 and wf.getframerate() > 0, f"Empty WAV frames on {fp}"
    print(f"[PASS AUDIO] verified_files={len(entries)} categories={m['categories']}")


def main() -> None:
    packs_root = Path(r"e:\HiepKhachHanh\art-source\wuxia-sprite-packs")
    audio_root = Path(r"e:\HiepKhachHanh\art-source\audio")
    verify_sprite_packs(packs_root)
    verify_audio(audio_root)
    print("WAVE1_DEEP_VERIFICATION_OK")


if __name__ == "__main__":
    main()
