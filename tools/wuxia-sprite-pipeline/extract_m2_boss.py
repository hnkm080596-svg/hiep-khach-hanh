"""Extract upright PBR maps for M2 Grandmaster Boss (bb025) and sword weapon (wp2013a).

Reads strictly from read-only AssetBundles/character into work/_pbr_maps_m2/ and work/_extracted_extras_m2/.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from extract_nonreadable_extras import collect_gameobject_container_map, find_mesh_and_albedo  # noqa: E402
from extract_pbr import unpack_and_save_material  # noqa: E402
from extract_wave1_assets import _resolve_tex  # noqa: E402
from wuxia_pipeline.constants import load_pipeline_config  # noqa: E402

BB025_SPECS: list[tuple[str, str, str, str, str, str]] = [
    ("bb025_clotha", "cloth", "CUTOUT", "bb025_clotha_D", "bb025_clotha_N", "bb025_clotha_RGB"),
    ("bb025_clothb", "cloth", "OPAQUE", "bb025_clothb_D", "bb025_clothb_N", "bb025_clothb_RGB"),
    ("bb025_face", "face", "OPAQUE", "bb025_face_D", "bb025_face_N", "bb025_face_RGB"),
    ("bb025_skin", "skin", "OPAQUE", "bb025_skin_D", "bb025_skin_N", "bb025_skin_RGB"),
    ("bb025_eye", "eye", "OPAQUE", "bb025_eye", "bb025_eye_N", "bb025_eye_RGB"),
    ("bb025_hair_cutout", "hair", "CUTOUT", "bb025_hair_D", "bb025_hair_N", "bb025_hair_RGB"),
    ("bb025_hair_transparent", "hair", "BLEND", "bb025_hair_D", "bb025_hair_N", "bb025_hair_RGB"),
    ("bb025_bread", "hair", "BLEND", "bb025_bread_D", "bb025_bread_N", "bb025_hair_RGB"),
    ("mouth", "mouth", "OPAQUE", "mouth_D", "mouth_N", "mouth_RGB"),
]

EXTRA_SWORDS: list[tuple[str, str]] = [
    ("wp2013a", "assets/character/weapon/wp2/wp2013/prefab/wp2013a.prefab"),
]


def _resolve_alpha_mode(albedo_im: Image.Image, default_mode: str) -> str:
    if default_mode != "CUTOUT":
        return default_mode
    alpha = np.asarray(albedo_im.convert("RGBA"), dtype=np.uint8)[:, :, 3]
    return "OPAQUE" if int(np.min(alpha)) >= 250 else "CUTOUT"


def extract_m2_boss_assets(bundle_char: Path, work_dir: Path, UnityPy: Any) -> None:
    """Unpack upright PBR textures for bb025 and sword OBJ mesh wp2013a."""
    needed_tex: set[str] = set()
    for _, _, _, a, n, m in BB025_SPECS:
        needed_tex.update((a, n, m, Path(a).stem, Path(n).stem, Path(m).stem))

    print(f"Loading character bundle ({bundle_char})...")
    env = UnityPy.load(str(bundle_char))

    bundle_tex: dict[str, Image.Image] = {}
    for obj in env.objects:
        if obj.type.name == "Texture2D":
            d = obj.read()
            nm = getattr(d, "m_Name", "")
            if nm in needed_tex and nm not in bundle_tex:
                bundle_tex[nm] = d.image.copy()

    pbr_root = work_dir / "_pbr_maps_m2"
    pbr_root.mkdir(parents=True, exist_ok=True)
    pbr_index: dict[str, dict[str, Any]] = {"bb025": {}}

    for mat_name, role, default_alpha_mode, t_alb, t_nrm, t_msk in BB025_SPECS:
        ia = _resolve_tex(t_alb, bundle_tex)
        inrm = _resolve_tex(t_nrm, bundle_tex)
        imsk = _resolve_tex(t_msk, bundle_tex)
        eff_alpha = _resolve_alpha_mode(ia, default_alpha_mode)
        pbr_index["bb025"][mat_name] = unpack_and_save_material(
            pbr_root / "bb025" / mat_name,
            ia,
            inrm,
            imsk,
            role,
            eff_alpha,
            mat_name,
        )

    pbr_idx_path = pbr_root / "pbr-index.json"
    pbr_idx_path.write_text(json.dumps(pbr_index, indent=2), encoding="utf-8")
    print(f"Wrote {pbr_idx_path}")

    extras_dir = work_dir / "_extracted_extras_m2"
    extras_dir.mkdir(parents=True, exist_ok=True)
    go_map = collect_gameobject_container_map(env)
    extras_idx: dict[str, Any] = {}

    for name, cpath in EXTRA_SWORDS:
        asset_ref = go_map.get(cpath.lower())
        if asset_ref is None:
            raise KeyError(f"Missing sword prefab in container: {cpath}")
        obj = asset_ref.read()
        mesh, tex, is_skinned = find_mesh_and_albedo(obj)
        if mesh is None:
            raise RuntimeError(f"No mesh found on sword {name}")
        obj_txt = mesh.export()
        obj_p = extras_dir / f"{name}.obj"
        obj_p.write_text(obj_txt, encoding="utf-8")
        alb_p = None
        if tex is not None:
            alb_p = extras_dir / f"{name}_albedo.png"
            tex.image.save(alb_p)
        v_cnt = sum(1 for ln in obj_txt.splitlines() if ln.startswith("v "))
        f_cnt = sum(1 for ln in obj_txt.splitlines() if ln.startswith("f "))
        extras_idx[name] = {
            "obj": str(obj_p),
            "albedo": str(alb_p) if alb_p else None,
            "verts": v_cnt,
            "faces": f_cnt,
            "skinned": is_skinned,
        }
        print(f"[SWORD EXTRA] {name}: verts={v_cnt} faces={f_cnt} albedo={alb_p.name if alb_p else None}")

    extras_idx_path = extras_dir / "extras-index.json"
    extras_idx_path.write_text(json.dumps(extras_idx, indent=2), encoding="utf-8")
    print(f"Wrote {extras_idx_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract M2 boss PBR maps & sword extras.")
    parser.add_argument("--config", type=Path, default=SCRIPT_DIR / "work" / "config.json")
    args = parser.parse_args()

    cfg = load_pipeline_config(args.config)
    unitypy_path = str(cfg.get("unitypy_site_packages", ""))
    if unitypy_path and unitypy_path not in sys.path:
        sys.path.insert(0, unitypy_path)
    import UnityPy  # noqa: E402

    bundle_char = Path(cfg["bundles_dir"]) / "character"
    if not bundle_char.is_file():
        raise FileNotFoundError(f"Missing character AssetBundle: {bundle_char}")
    extract_m2_boss_assets(bundle_char, Path(cfg["work_dir"]), UnityPy)
    print("EXTRACT_M2_BOSS_DONE")


if __name__ == "__main__":
    main()
