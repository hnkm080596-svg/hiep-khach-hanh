"""Extract Wave 1 (M1) upright PBR maps, non-readable weapons, and intact Tieu Xa cart meshes/textures.

Sources (strictly read-only):
- AssetBundles/character -> _pbr_maps/ (ba026, dd001, bc003, za001) + _extracted_extras/ (wp2001a, wp3001a)
- AssetBundles/eventbox  -> _tieu_xa/ (wooden_cart_03, wooden_cart_03_box, flag_LOD01 + unpacked PBR maps)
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
from extract_pbr import BA026_SPECS, DD001_SPECS, unpack_and_save_material  # noqa: E402
from wuxia_pipeline.constants import load_pipeline_config  # noqa: E402
from wuxia_pipeline.pbr_utils import split_unity_mask_map, unpack_unity_normal_dxt5nm  # noqa: E402

BC003_SPECS = [
    ("bc003_clotha", "cloth", "CUTOUT", "bc003_cloth_a_D", "bc001_cloth_a_N", "bc001_cloth_a_RGB"),
    ("bc001_clothb", "cloth", "OPAQUE", "bc001_cloth_b_D", "bc001_cloth_b_N", "bc001_cloth_b_RGB"),
    ("bc002_cloth", "cloth", "OPAQUE", "bc002_cloth_D", "bc002_cloth_N", "bc002_cloth_RGB"),
    ("bc002_head", "face", "OPAQUE", "bc002_head_D", "bc002_head_N", "bc002_head_RGB"),
    ("bc001_eye", "eye", "OPAQUE", "bc001_eye_D", "bc001_eye_N", "bc001_eye_RGB"),
    ("bc002_bread_cutout", "hair", "CUTOUT", "bc002_beard_D", "bc002_beard_N", "bc002_beard_RGB"),
    ("bc002_hair_transparnet", "hair", "BLEND", "bc002_hair_D", "bc002_hair_N", "bc002_hair_RGB"),
    ("hair03_transparent", "hair", "CUTOUT", "hair03_D", "hair03_N", "hair03_RGB"),
    ("bc002_eyeblow", "hair", "BLEND", "bc002_eyebrow_D", "bc002_eyebrow_N", "bc002_hair_RGB"),
    ("mouth", "mouth", "OPAQUE", "mouth_D", "mouth_N", "mouth_RGB"),
]

ZA001_SPECS = [
    ("za001_cloht_A", "cloth", "OPAQUE", "z0001_cloht_A_D", "z0001_cloht_A_N", "z0001_cloht_A_RGBA"),
    ("za001_cloht_B", "cloth", "OPAQUE", "z0001_cloht_B_D", "z0001_cloht_B_N", "z0001_cloht_B_RGBA"),
    ("za001_cloht_C", "cloth", "CUTOUT", "z0001_cloht_C_D", "z0001_cloht_C_N", "z0001_cloht_C_RGBA"),
    ("za001_head_1", "cloth", "OPAQUE", "z0001_head_1_D", "z0001_head_1_N", "z0001_head_1_RGB"),
    ("za001_head_2", "cloth", "OPAQUE", "z0001_head_2_D", "z0001_head_2_N", "z0001_head_2_RGB"),
]

CHAR_SPECS_BY_CODE = {
    "ba026": BA026_SPECS,
    "dd001": DD001_SPECS,
    "bc003": BC003_SPECS,
    "za001": ZA001_SPECS,
}

EXTRA_WEAPONS: list[tuple[str, str]] = [
    ("wp2001a", "assets/character/weapon/wp2/wp2001/prefab/wp2001a.prefab"),
    ("wp3001a", "assets/character/weapon/wp3/wp3001/prefab/wp3001a.prefab"),
]


def _resolve_tex(name: str, tex_cache: dict[str, Image.Image]) -> Image.Image:
    stem = Path(name).stem
    if name in tex_cache:
        return tex_cache[name]
    if stem in tex_cache:
        return tex_cache[stem]
    raise KeyError(f"Texture '{name}' not found in AssetBundle")


def extract_character_assets(bundle_char: Path, work_dir: Path, UnityPy: Any) -> None:
    """Extract PBR maps for all Wave 1 characters and non-readable weapon OBJs."""
    needed_tex: set[str] = set()
    for specs in CHAR_SPECS_BY_CODE.values():
        for _, _, _, a, n, m in specs:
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

    pbr_root = work_dir / "_pbr_maps"
    pbr_root.mkdir(parents=True, exist_ok=True)
    pbr_index: dict[str, dict[str, Any]] = {}

    for code, specs in CHAR_SPECS_BY_CODE.items():
        print(f"Unpacking PBR maps for {code}:")
        pbr_index[code] = {}
        for mat_name, role, alpha_mode, t_alb, t_nrm, t_msk in specs:
            ia = _resolve_tex(t_alb, bundle_tex)
            inrm = _resolve_tex(t_nrm, bundle_tex)
            imsk = _resolve_tex(t_msk, bundle_tex)
            pbr_index[code][mat_name] = unpack_and_save_material(
                pbr_root / code / mat_name, ia, inrm, imsk, role, alpha_mode, mat_name
            )

    pbr_idx_path = pbr_root / "pbr-index.json"
    pbr_idx_path.write_text(json.dumps(pbr_index, indent=2), encoding="utf-8")
    print(f"Wrote {pbr_idx_path}")

    # Extract weapon OBJs & albedos (wp2001a, wp3001a)
    extras_dir = work_dir / "_extracted_extras"
    extras_dir.mkdir(parents=True, exist_ok=True)
    go_map = collect_gameobject_container_map(env)
    extras_idx: dict[str, Any] = {}

    for name, cpath in EXTRA_WEAPONS:
        asset_ref = go_map.get(cpath.lower())
        if asset_ref is None:
            raise KeyError(f"Missing weapon prefab in container: {cpath}")
        obj = asset_ref.read()
        mesh, tex, is_skinned = find_mesh_and_albedo(obj)
        if mesh is None:
            raise RuntimeError(f"No mesh found on weapon {name}")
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
        print(f"[WEAPON EXTRA] {name}: verts={v_cnt} faces={f_cnt} albedo={alb_p.name if alb_p else None}")

    extras_idx_path = extras_dir / "extras-index.json"
    extras_idx_path.write_text(json.dumps(extras_idx, indent=2), encoding="utf-8")
    print(f"Wrote {extras_idx_path}")


def extract_tieu_xa_assets(bundle_eventbox: Path, work_dir: Path, UnityPy: Any) -> None:
    """Extract intact wooden_cart_03 + cargo box + flag_LOD01 meshes and PBR textures."""
    out_dir = work_dir / "_tieu_xa"
    out_dir.mkdir(parents=True, exist_ok=True)

    wanted_meshes = {"wooden_cart_03", "wooden_cart_03_box", "wooden_cart_03_wood", "flag_LOD01"}
    wanted_tex = {
        "03 Object_carts_04_D",
        "03 Object_carts_04_N",
        "03 Object_carts_04_RGBA",
        "03 Object_carts_04_box_D",
        "03 Object_carts_04_box_N",
        "03 Object_carts_04_box_RGBA",
        "03 Object_transport_flag_01_D",
        "03 Object_transport_flag_01_N",
    }

    print(f"Loading eventbox bundle ({bundle_eventbox})...")
    env = UnityPy.load(str(bundle_eventbox))

    meshes_out: dict[str, str] = {}
    tex_imgs: dict[str, Image.Image] = {}

    for obj in env.objects:
        if obj.type.name == "Mesh":
            d = obj.read()
            nm = getattr(d, "m_Name", "")
            if nm in wanted_meshes and nm not in meshes_out:
                obj_p = out_dir / f"{nm}.obj"
                obj_txt = d.export()
                obj_p.write_text(obj_txt, encoding="utf-8")
                meshes_out[nm] = str(obj_p)
                v_cnt = sum(1 for ln in obj_txt.splitlines() if ln.startswith("v "))
                print(f"[TIEU_XA MESH] {nm} -> {obj_p.name} (verts={v_cnt})")
        elif obj.type.name == "Texture2D":
            d = obj.read()
            nm = getattr(d, "m_Name", "")
            if nm in wanted_tex and nm not in tex_imgs:
                tex_imgs[nm] = d.image.copy()

    missing_m = wanted_meshes - set(meshes_out.keys())
    if missing_m:
        raise RuntimeError(f"Missing Tieu Xa meshes in eventbox: {sorted(missing_m)}")
    missing_t = wanted_tex - set(tex_imgs.keys())
    if missing_t:
        raise RuntimeError(f"Missing Tieu Xa textures in eventbox: {sorted(missing_t)}")

    mats_out: dict[str, Any] = {}
    for mat_key, role, alpha_mode, alb_k, nrm_k, msk_k in (
        ("cart_body", "prop", "CUTOUT", "03 Object_carts_04_D", "03 Object_carts_04_N", "03 Object_carts_04_RGBA"),
        ("cart_box", "prop", "OPAQUE", "03 Object_carts_04_box_D", "03 Object_carts_04_box_N", "03 Object_carts_04_box_RGBA"),
    ):
        mats_out[mat_key] = unpack_and_save_material(
            out_dir / "tex" / mat_key,
            tex_imgs[alb_k],
            tex_imgs[nrm_k],
            tex_imgs[msk_k],
            role,
            alpha_mode,
            mat_key,
        )

    # Flag material (Albedo + Normal; flat neutral mask)
    flag_dir = out_dir / "tex" / "flag"
    flag_dir.mkdir(parents=True, exist_ok=True)
    flag_alb_p = flag_dir / "albedo.png"
    flag_alb_im = tex_imgs["03 Object_transport_flag_01_D"].convert("RGBA")
    flag_alb_im.save(flag_alb_p)
    flag_nrm_u8, _ = unpack_unity_normal_dxt5nm(tex_imgs["03 Object_transport_flag_01_N"])
    flag_nrm_p = flag_dir / "normal_gl.png"
    Image.fromarray(flag_nrm_u8, mode="RGB").save(flag_nrm_p)
    # Check if flag albedo has alpha cutout
    a_arr = np.asarray(flag_alb_im)[:, :, 3]
    flag_alpha_mode = "CUTOUT" if int(a_arr.min()) < 245 else "OPAQUE"
    mats_out["flag"] = {
        "albedo": str(flag_alb_p),
        "normal": str(flag_nrm_p),
        "alpha_mode": flag_alpha_mode,
    }
    print(f"  [flag                  ] {flag_alb_im.size[0]}x{flag_alb_im.size[1]} alpha={flag_alpha_mode}")

    idx = {"meshes": meshes_out, "materials": mats_out}
    idx_p = out_dir / "tieu-xa-index.json"
    idx_p.write_text(json.dumps(idx, indent=2), encoding="utf-8")
    print(f"Wrote {idx_p}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract Wave 1 PBR maps, extras, and Tieu Xa assets.")
    parser.add_argument("--config", type=Path, default=None)
    parser.add_argument("--skip-chars", action="store_true")
    parser.add_argument("--skip-tieu-xa", action="store_true")
    args = parser.parse_args()

    cfg = load_pipeline_config(args.config)
    bundles_dir = Path(cfg["bundles_dir"])
    work_dir = Path(cfg["work_dir"])

    unitypy_path = cfg.get("unitypy_site_packages", "")
    if unitypy_path:
        sys.path.insert(0, str(unitypy_path))
    import UnityPy  # noqa: E402

    if not args.skip_chars:
        extract_character_assets(bundles_dir / "character", work_dir, UnityPy)
    if not args.skip_tieu_xa:
        extract_tieu_xa_assets(bundles_dir / "eventbox", work_dir, UnityPy)

    print("WAVE1_ASSETS_EXTRACTED_OK")


if __name__ == "__main__":
    main()
