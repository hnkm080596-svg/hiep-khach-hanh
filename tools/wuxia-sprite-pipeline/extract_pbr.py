"""Extract and unpack upright 2K PBR texture maps for character GLBs.

- Reads optional upright character textures from --source-tex-dir
- Reads remaining textures directly from read-only Unity AssetBundle (character)
- Unpacks Unity DXT5nm normal maps -> OpenGL RGB normal_gl.png
- Splits Unity Mask/RGB maps -> metallic.png, ao.png, roughness.png
- Optionally verifies upright alignment against an embedded baked GLB
"""

from __future__ import annotations

import argparse
import io
import json
import struct
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from wuxia_pipeline.constants import load_pipeline_config  # noqa: E402
from wuxia_pipeline.pbr_utils import split_unity_mask_map, unpack_unity_normal_dxt5nm  # noqa: E402

BA026_SPECS = [
    ("ba026_clotha", "cloth", "CUTOUT", "ba026_clotha_D.png", "ba026_clotha_N.png", "ba026_clotha_RGB.png"),
    ("ba026_clothb", "cloth", "OPAQUE", "ba026_clothb_D.png", "ba026_clothb_N.png", "ba026_clothb_RGB.png"),
    ("ba026_head", "face", "OPAQUE", "ba026_head_D.png", "ba026_head_N.png", "ba026_head_RGB.png"),
    ("ba026_skin", "skin", "OPAQUE", "ba026_skin_D.png", "ba026_skin_N.png", "ba026_skin_RGB.png"),
    ("ba026_eye", "eye", "OPAQUE", "ba026_eye_D.png", "ba026_eye_N.png", "ba026_eye_RGB.png"),
    ("ba026_hair_cutout", "hair", "CUTOUT", "ba026_hair_D.png", "ba026_hair_N.png", "ba026_hair_RGB.png"),
    ("ba026_hair_transpant", "hair", "BLEND", "ba026_hair_D.png", "ba026_hair_N.png", "ba026_hair_RGB.png"),
    ("ba026_eyebrow", "hair", "BLEND", "ba026_hair_D.png", "ba026_hair_N.png", "ba026_hair_RGB.png"),
    ("mouth", "mouth", "OPAQUE", "mouth_D.png", "mouth_N.png", "mouth_RGB.png"),
]

DD001_SPECS = [
    ("dd001_clotha", "cloth", "OPAQUE", "dd001_cloth_a_Albedo", "dd001_cloth_a_Normal", "dd001_cloth_a_Mask"),
    ("dd001_clothb", "cloth", "OPAQUE", "dd001_cloth_b_Albedo", "dd001_cloth_b_Normal", "dd001_cloth_b_Mask"),
    ("dd001_accessories", "accessories", "OPAQUE", "dd01_04_accessories_Albedo", "dd01_04_accessories_Normal", "dd01_04_accessories_Mask"),
    ("dd001_face", "face", "OPAQUE", "dd001_head_Albedo", "dd001_head_N", "dd001_head_RGB"),
    ("dd001_skin", "skin", "OPAQUE", "dd001_girl_body_Albedo", "dd001_girl_body_Normal", "dd001_girl_body_Mask"),
    ("dd001_hair_cutout", "hair", "CUTOUT", "dd01_04_hair_basecolor", "dd01_04_hair_normal", "dd01_04_hair_RGB"),
    ("dd001_hair_transparent", "hair", "BLEND", "dd01_04_hair_basecolor", "dd01_04_hair_normal", "dd01_04_hair_RGB"),
    ("da002_eye", "eye", "OPAQUE", "da002_eye_D", "da002_eye_N", "da002_eye_RGB"),
]


def _resolve_texture(
    stem_or_name: str,
    tex_dir: Path | None,
    bundle_cache: dict[str, Image.Image],
) -> Image.Image:
    if tex_dir is not None:
        candidate = tex_dir / stem_or_name
        if candidate.is_file():
            with Image.open(candidate) as im:
                return im.copy()
        stem = Path(stem_or_name).stem
        png_cand = tex_dir / f"{stem}.png"
        if png_cand.is_file():
            with Image.open(png_cand) as im:
                return im.copy()
    stem = Path(stem_or_name).stem
    if stem_or_name in bundle_cache:
        return bundle_cache[stem_or_name]
    if stem in bundle_cache:
        return bundle_cache[stem]
    raise FileNotFoundError(f"Texture '{stem_or_name}' not found in source_tex_dir or character AssetBundle")


def unpack_and_save_material(
    out_dir: Path,
    albedo_im: Image.Image,
    normal_im: Image.Image,
    mask_im: Image.Image,
    role: str,
    alpha_mode: str,
    mat_name: str,
) -> dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)

    alb_rgba = albedo_im.convert("RGBA")
    alb_p = out_dir / "albedo.png"
    alb_rgba.save(alb_p)

    nrm_rgb_u8, is_dxt5nm = unpack_unity_normal_dxt5nm(normal_im)
    nrm_p = out_dir / "normal_gl.png"
    Image.fromarray(nrm_rgb_u8, mode="RGB").save(nrm_p)

    met_u8, ao_u8, rgh_u8 = split_unity_mask_map(mask_im)
    met_p = out_dir / "metallic.png"
    ao_p = out_dir / "ao.png"
    rgh_p = out_dir / "roughness.png"
    Image.fromarray(met_u8, mode="L").save(met_p)
    Image.fromarray(ao_u8, mode="L").save(ao_p)
    Image.fromarray(rgh_u8, mode="L").save(rgh_p)

    print(
        f"  [{mat_name:22s}] {alb_rgba.size[0]}x{alb_rgba.size[1]} role={role:11s} "
        f"alpha={alpha_mode:6s} dxt5nm={is_dxt5nm}"
    )
    return {
        "role": role,
        "alpha_mode": alpha_mode,
        "albedo": str(alb_p),
        "normal": str(nrm_p),
        "metallic": str(met_p),
        "ao": str(ao_p),
        "roughness": str(rgh_p),
    }


def verify_glb_head_upright(glb_path: Path, ref_head_albedo: Image.Image) -> None:
    """Confirm embedded glTF baseColor PNG matches upright orientation (diff_same < 2.0)."""
    if not glb_path.is_file():
        print(f"[WARN] Missing GLB for upright check: {glb_path}")
        return
    glb = glb_path.read_bytes()
    jlen = struct.unpack_from("<I", glb, 12)[0]
    g = json.loads(glb[20 : 20 + jlen].decode("utf-8"))
    bin_off = 20 + jlen + 8

    a_src = np.array(ref_head_albedo.convert("RGB").resize((256, 256)), dtype=np.float32)
    for m in g.get("materials", []):
        if m.get("name") == "ba026_head":
            ti = m["pbrMetallicRoughness"]["baseColorTexture"]["index"]
            img_i = g["textures"][ti]["source"]
            bv = g["bufferViews"][g["images"][img_i]["bufferView"]]
            png_bytes = glb[bin_off + bv["byteOffset"] : bin_off + bv["byteOffset"] + bv["byteLength"]]
            glb_im = Image.open(io.BytesIO(png_bytes)).convert("RGB")
            a_glb = np.array(glb_im.resize((256, 256)), dtype=np.float32)
            diff_same = float(np.abs(a_src - a_glb).mean())
            diff_flip = float(np.abs(a_src[::-1, :, :] - a_glb).mean())
            print(f"[UPRIGHT CHECK] {glb_path.name} :: ba026_head diff_same={diff_same:.2f}, diff_vflip={diff_flip:.2f}")
            if diff_same >= 2.0:
                raise RuntimeError(f"{glb_path.name} head texture is not upright (diff_same={diff_same:.2f})")
            return
    raise RuntimeError(f"ba026_head material not found in {glb_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract and unpack character PBR maps.")
    parser.add_argument("--config", type=Path, default=None, help="Optional pipeline JSON config")
    parser.add_argument("--bundle-char", type=Path, default=None, help="Path to read-only character AssetBundle")
    parser.add_argument("--source-tex-dir", type=Path, default=None, help="Optional dir with pre-decoded upright PNGs")
    parser.add_argument("--out-dir", type=Path, default=None, help="Output _pbr_maps directory")
    parser.add_argument("--unitypy-path", type=str, default=None, help="Optional UnityPy site-packages path")
    parser.add_argument("--verify-glb", type=Path, default=None, help="Optional GLB path to check head orientation")
    args = parser.parse_args()

    cfg = load_pipeline_config(args.config)
    bundle_char = args.bundle_char or (Path(cfg["bundles_dir"]) / "character" if cfg["bundles_dir"] else None)
    if bundle_char is None or not bundle_char.is_file():
        raise FileNotFoundError(f"Missing character AssetBundle: {bundle_char}")

    unitypy_path = args.unitypy_path or cfg.get("unitypy_site_packages", "")
    if unitypy_path:
        sys.path.insert(0, str(unitypy_path))
    import UnityPy  # noqa: E402

    tex_dir = args.source_tex_dir or (Path(cfg["source_tex_dir"]) if cfg.get("source_tex_dir") else None)
    pbr_root = args.out_dir or (Path(cfg["work_dir"]) / "_pbr_maps")
    pbr_root.mkdir(parents=True, exist_ok=True)

    needed_names: set[str] = set()
    for _, _, _, a, n, m in [*BA026_SPECS, *DD001_SPECS]:
        needed_names.update((a, n, m, Path(a).stem, Path(n).stem, Path(m).stem))

    bundle_tex: dict[str, Image.Image] = {}
    env = UnityPy.load(str(bundle_char))
    for obj in env.objects:
        if obj.type.name == "Texture2D":
            d = obj.read()
            nm = getattr(d, "m_Name", "")
            if nm in needed_names and nm not in bundle_tex:
                bundle_tex[nm] = d.image.copy()

    index: dict[str, dict[str, Any]] = {"ba026": {}, "dd001": {}}
    for code, specs in (("ba026", BA026_SPECS), ("dd001", DD001_SPECS)):
        for mat_name, role, alpha_mode, t_alb, t_nrm, t_msk in specs:
            ia = _resolve_texture(t_alb, tex_dir, bundle_tex)
            inrm = _resolve_texture(t_nrm, tex_dir, bundle_tex)
            imsk = _resolve_texture(t_msk, tex_dir, bundle_tex)
            index[code][mat_name] = unpack_and_save_material(
                pbr_root / code / mat_name, ia, inrm, imsk, role, alpha_mode, mat_name
            )

    idx_path = pbr_root / "pbr-index.json"
    idx_path.write_text(json.dumps(index, indent=2), encoding="utf-8")
    print(f"Wrote {idx_path}")

    if args.verify_glb is not None:
        head_im = _resolve_texture("ba026_head_D.png", tex_dir, bundle_tex)
        verify_glb_head_upright(args.verify_glb, head_im)

    print("PBR_EXTRACTED_OK")


if __name__ == "__main__":
    main()
