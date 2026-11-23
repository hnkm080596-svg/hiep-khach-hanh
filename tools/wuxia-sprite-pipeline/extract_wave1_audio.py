"""Curate and export Wave 1 (M1 Vertical Slice) audio assets into art-source/audio/.

- Copies the 20 verified ambient + footstep WAV files from the read-only Pilot VSK.
- Extracts curated BGM, combat SFX, 5-profession + convoy cart SFX, UI SFX, and extra ambient
  from the read-only Gu Long `audio` AssetBundle via UnityPy 1.25.4.
- Validates every output file header (RIFF WAV / MP3 / Ogg) and emits audio-manifest.json.
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import wave
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from wuxia_pipeline.constants import load_pipeline_config  # noqa: E402

VSK_AUDIO_ROOT = Path(
    r"E:\tutienidle\art-output\asset-vault-pilot-20261118\vertical-slice-kit\audio"
)

# (category, output_stem, container_path, role_description)
WAVE1_BUNDLE_AUDIO: list[tuple[str, str, str, str]] = [
    # Extra Ambient (+2)
    ("ambient", "people01", "assets/resources_audio/ambient/people/people01.wav", "Town crowd / marketplace chatter"),
    ("ambient", "waterfall01", "assets/resources_audio/ambient/water/audiosource/waterfall01.wav", "Mountain waterfall ambience"),
    # BGM (5 tracks)
    ("bgm", "bgm001", "assets/resources_audio/bgm/bgm001.wav", "Town peaceful theme (Gia Hung)"),
    ("bgm", "bgm002", "assets/resources_audio/bgm/bgm002.wav", "Jianghu wilderness / bamboo forest"),
    ("bgm", "bgm004", "assets/resources_audio/bgm/bgm004.wav", "Martial sect / temple hall"),
    ("bgm", "bgm007", "assets/resources_audio/bgm/bgm007.wav", "Skirmish / wild combat tension"),
    ("bgm", "bgm012", "assets/resources_audio/bgm/bgm012.wav", "Elite / boss encounter theme"),
    # Combat SFX (23 tracks)
    ("combat", "block", "assets/resources_audio/skillsound/block.wav", "Weapon parry / block"),
    ("combat", "bighurt", "assets/resources_audio/skillsound/bighurt.wav", "Heavy hit reaction"),
    ("combat", "die", "assets/resources_audio/skillsound/die.wav", "Defeat / death impact"),
    ("combat", "burst", "assets/resources_audio/skillsound/burst.wav", "Qi burst release"),
    ("combat", "explode", "assets/resources_audio/skillsound/explode.wav", "Heavy strike explosion"),
    ("combat", "collapse", "assets/resources_audio/skillsound/collapse.wav", "Body / wooden dummy collapse"),
    ("combat", "gl_skill_empty_001", "assets/resources_audio/skillsound/gl_skill_empty_001.wav", "Unarmed palm/fist strike 1"),
    ("combat", "gl_skill_empty_002", "assets/resources_audio/skillsound/gl_skill_empty_002.wav", "Unarmed palm/fist strike 2"),
    ("combat", "gl_skill_empty_003", "assets/resources_audio/skillsound/gl_skill_empty_003.wav", "Unarmed palm/fist strike 3"),
    ("combat", "gl_skill_empty_005", "assets/resources_audio/skillsound/gl_skill_empty_005.wav", "Unarmed combo strike"),
    ("combat", "q_punch", "assets/resources_audio/soundeffect/usual/q_punch.mp3", "Quick unarmed punch impact"),
    ("combat", "gl_skill_single_001", "assets/resources_audio/skillsound/gl_skill_single_001.wav", "Single blade/sword swing 1"),
    ("combat", "gl_skill_single_002", "assets/resources_audio/skillsound/gl_skill_single_002.wav", "Single blade/sword swing 2"),
    ("combat", "gl_skill_single_003", "assets/resources_audio/skillsound/gl_skill_single_003.wav", "Single sword/saber slash 3"),
    ("combat", "gl_skill_single_005", "assets/resources_audio/skillsound/gl_skill_single_005.wav", "Single sword/saber thrust/slash 4"),
    ("combat", "q_hit", "assets/resources_audio/soundeffect/usual/q_hit.mp3", "Weapon / body hit impact"),
    ("combat", "q_kongfu", "assets/resources_audio/soundeffect/usual/q_kongfu.mp3", "Martial arts strike exclamation"),
    ("combat", "q_blade_voice", "assets/resources_audio/soundeffect/usual/q_blade voice.mp3", "Steel blade whoosh"),
    ("combat", "gl_skill_both_001", "assets/resources_audio/skillsound/gl_skill_both_001.wav", "Two-handed staff/polearm swing 1"),
    ("combat", "gl_skill_both_002", "assets/resources_audio/skillsound/gl_skill_both_002.wav", "Two-handed staff/polearm swing 2"),
    ("combat", "fight_shoot_001", "assets/resources_audio/skillsound/fight_shoot_001.wav", "Hidden dart / projectile launch"),
    ("combat", "fight_curea_001", "assets/resources_audio/skillsound/fight_curea_001.wav", "Internal Qi recovery / heal"),
    ("combat", "gl_skill_buff_001", "assets/resources_audio/skillsound/gl_skill_buff_001.wav", "Aura / buff activation"),
    ("combat", "gl_za001_skill001", "assets/resources_audio/skillsound/gl_za001_skill001.wav", "Wooden/Bronze dummy strike 1"),
    ("combat", "gl_za001_skill002", "assets/resources_audio/skillsound/gl_za001_skill002.wav", "Wooden/Bronze dummy strike 2"),
    # 5 Professions + Convoy Cart (10 tracks)
    ("profession", "bmse_collectore01", "assets/resources_audio/uisoundrelease/bmse_collectore01.wav", "Metal / Blacksmith mining ore"),
    ("profession", "bmse_collectwood01", "assets/resources_audio/uisoundrelease/bmse_collectwood01.wav", "Wood / Forester timber harvest"),
    ("profession", "bmse_collectherb01", "assets/resources_audio/uisoundrelease/bmse_collectherb01.wav", "Water / Apothecary herb gather"),
    ("profession", "bmse_collectpoison01", "assets/resources_audio/uisoundrelease/bmse_collectpoison01.wav", "Venom / Material extraction"),
    ("profession", "bmse_collectcloth01", "assets/resources_audio/uisoundrelease/bmse_collectcloth01.wav", "Cloth / Supply gather"),
    ("profession", "bmse_treasurecollect01", "assets/resources_audio/uisoundrelease/bmse_treasurecollect01.wav", "Treasure / rare node gather"),
    ("profession", "bmse_carriage01", "assets/resources_audio/uisoundrelease/bmse_carriage01.wav", "Earth / Escort Tieu Xa cart dispatch"),
    ("profession", "q_blacksmith_01", "assets/resources_audio/soundeffect/usual/q_blacksmith_01.mp3", "Blacksmith hammer anvil"),
    ("profession", "uise_party_craftforge01", "assets/resources_audio/uisoundrelease/uise_party_craftforge01.wav", "Forge crafting completion"),
    ("profession", "uise_party_craftpotion01", "assets/resources_audio/uisoundrelease/uise_party_craftpotion01.wav", "Alchemy / medicine brew completion"),
    # UI SFX (10 tracks)
    ("ui", "uise_common_select01", "assets/resources_audio/uisoundrelease/uise_common_select01.wav", "UI select / click"),
    ("ui", "uise_common_cancel01", "assets/resources_audio/uisoundrelease/uise_common_cancel01.wav", "UI cancel / back"),
    ("ui", "uise_common_reward01", "assets/resources_audio/uisoundrelease/uise_common_reward01.wav", "Reward chest / loot claim"),
    ("ui", "uise_party_equipweapon01", "assets/resources_audio/uisoundrelease/uise_party_equipweapon01.wav", "Equip weapon"),
    ("ui", "uise_party_equiparmor01", "assets/resources_audio/uisoundrelease/uise_party_equiparmor01.wav", "Equip armor"),
    ("ui", "uise_party_upgrade01", "assets/resources_audio/uisoundrelease/uise_party_upgrade01.wav", "Enhance / upgrade success"),
    ("ui", "btse_levelup01", "assets/resources_audio/uisoundrelease/btse_levelup01.wav", "Breakthrough / level up"),
    ("ui", "uise_quest_finish01", "assets/resources_audio/uisoundrelease/uise_quest_finish01.wav", "Quest complete"),
    ("ui", "uise_shop_trade01", "assets/resources_audio/uisoundrelease/uise_shop_trade01.wav", "Shop / consignment trade"),
    ("ui", "bmse_entervillage01", "assets/resources_audio/uisoundrelease/bmse_entervillage01.wav", "Enter town / relay notification"),
]


def detect_audio_format(raw: bytes) -> str:
    """Detect audio container format from file magic bytes."""
    if len(raw) < 12:
        raise ValueError(f"Audio payload too small ({len(raw)} bytes)")
    if raw[:4] == b"RIFF" and raw[8:12] == b"WAVE":
        return "wav"
    if raw[:4] == b"OggS":
        return "ogg"
    if raw[:3] == b"ID3" or (raw[0] == 0xFF and (raw[1] & 0xE0) == 0xE0):
        return "mp3"
    raise ValueError(f"Unsupported audio magic header: {raw[:16]!r}")


def inspect_wav_metadata(path: Path) -> dict[str, Any]:
    """Read sample rate, channel count, and duration from a WAV file."""
    with wave.open(str(path), "rb") as wf:
        frames = wf.getnframes()
        rate = wf.getframerate()
        channels = wf.getnchannels()
        duration = round(frames / float(rate), 3) if rate > 0 else 0.0
        return {
            "channels": channels,
            "sampleRateHz": rate,
            "durationSec": duration,
        }


def collect_audio_container_map(env: Any) -> dict[str, Any]:
    """Build lowercase container path -> AssetBundle object map."""
    out: dict[str, Any] = {}
    for bo in env.objects:
        if bo.type.name != "AssetBundle":
            continue
        d = bo.read()
        items = d.m_Container.items() if isinstance(d.m_Container, dict) else d.m_Container
        for key, asset_info in items:
            asset = getattr(asset_info, "asset", None)
            if asset is not None and getattr(getattr(asset, "type", None), "name", None) == "AudioClip":
                out[key.lower()] = asset
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract curated Wave 1 M1 audio assets.")
    parser.add_argument("--config", type=Path, default=None)
    parser.add_argument("--out-dir", type=Path, default=Path(r"e:\HiepKhachHanh\art-source\audio"))
    args = parser.parse_args()

    cfg = load_pipeline_config(args.config)
    bundle_audio = Path(cfg["bundles_dir"]) / "audio"
    if not bundle_audio.is_file():
        raise FileNotFoundError(f"Missing audio AssetBundle: {bundle_audio}")

    unitypy_path = cfg.get("unitypy_site_packages", "")
    if unitypy_path:
        sys.path.insert(0, str(unitypy_path))
    import UnityPy  # noqa: E402

    out_dir: Path = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    entries: list[dict[str, Any]] = []
    seen_files: set[str] = set()

    # 1) Copy the 20 verified VSK WAV files (12 ambient + 8 footstep).
    vsk_manifest_p = VSK_AUDIO_ROOT / "audio-manifest.json"
    vsk_manifest = json.loads(vsk_manifest_p.read_text(encoding="utf-8"))
    for item in vsk_manifest:
        rel = item["file"].removeprefix("audio/")
        src = VSK_AUDIO_ROOT / rel
        if not src.is_file():
            raise FileNotFoundError(f"Missing VSK audio file: {src}")
        dst = out_dir / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        raw = dst.read_bytes()
        fmt = detect_audio_format(raw)
        meta = inspect_wav_metadata(dst) if fmt == "wav" else {}
        entries.append(
            {
                "id": dst.stem,
                "category": item["category"],
                "file": rel.replace("\\", "/"),
                "format": fmt,
                "bytes": len(raw),
                "source": "vsk:" + item["source_path"],
                **meta,
            }
        )
        seen_files.add(rel.replace("\\", "/"))

    # 2) Extract Wave 1 additions from AssetBundles/audio.
    env = UnityPy.load(str(bundle_audio))
    ac_map = collect_audio_container_map(env)

    for category, stem, container_path, role in WAVE1_BUNDLE_AUDIO:
        ptr = ac_map.get(container_path.lower())
        if ptr is None:
            raise KeyError(f"Missing AudioClip in bundle: {container_path}")
        clip = ptr.read()
        samples = clip.samples
        if not samples:
            raise RuntimeError(f"Empty decoded samples for {container_path}")
        _, raw_bytes = next(iter(samples.items()))
        fmt = detect_audio_format(raw_bytes)
        rel_out = f"{category}/{stem}.{fmt}"
        if rel_out in seen_files:
            raise RuntimeError(f"Duplicate audio output path: {rel_out}")
        dst = out_dir / rel_out
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(raw_bytes)
        seen_files.add(rel_out)

        meta: dict[str, Any] = {
            "channels": int(getattr(clip, "m_Channels", 0)),
            "sampleRateHz": int(getattr(clip, "m_Frequency", 0)),
            "durationSec": round(float(getattr(clip, "m_Length", 0.0)), 3),
        }
        if fmt == "wav":
            meta = inspect_wav_metadata(dst)

        entries.append(
            {
                "id": stem,
                "category": category,
                "file": rel_out,
                "format": fmt,
                "bytes": len(raw_bytes),
                "role": role,
                "source": "bundle:" + container_path,
                **meta,
            }
        )
        print(f"  [{category:10s}] {rel_out:42s} {len(raw_bytes):10d} B  {meta.get('durationSec', 0):.2f}s")

    manifest_out = {
        "schemaVersion": "1.0.0-wuxia-audio-m1",
        "totalFiles": len(entries),
        "categories": {
            cat: sum(1 for e in entries if e["category"] == cat)
            for cat in sorted({e["category"] for e in entries})
        },
        "entries": entries,
    }
    manifest_p = out_dir / "audio-manifest.json"
    manifest_p.write_text(json.dumps(manifest_out, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"WAVE1_AUDIO_OK total={len(entries)} -> {manifest_p}")


if __name__ == "__main__":
    main()
