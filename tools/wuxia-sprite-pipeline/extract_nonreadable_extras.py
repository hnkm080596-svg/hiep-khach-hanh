"""Extract non-readable static/skinned accessory meshes (hats, weapons, flute) and
upright albedo textures from the read-only character AssetBundle using UnityPy.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from wuxia_pipeline.constants import load_pipeline_config  # noqa: E402

DEFAULT_PREFAB_TARGETS: list[tuple[str, str]] = [
    ("hat05", "assets/character/npc/fbx/180_male/cloth/hat05.prefab"),
    ("wp2001a", "assets/character/weapon/wp2/wp2001/prefab/wp2001a.prefab"),
    ("wp2002a", "assets/character/weapon/wp2/wp2002/prefab/wp2002a.prefab"),
    ("wp2003a", "assets/character/weapon/wp2/wp2003/prefab/wp2003a.prefab"),
    ("wp3001a", "assets/character/weapon/wp3/wp3001/prefab/wp3001a.prefab"),
    ("wp3002a", "assets/character/weapon/wp3/wp3002/prefab/wp3002a.prefab"),
    ("wp3003a", "assets/character/weapon/wp3/wp3003/prefab/wp3003a.prefab"),
    ("wp4001a", "assets/character/weapon/wp4/wp4001/prefab/wp4001a.prefab"),
    ("wp4002a", "assets/character/weapon/wp4/wp4002/prefab/wp4002a.prefab"),
    ("wp4003a", "assets/character/weapon/wp4/wp4003/prefab/wp4003a.prefab"),
    ("wp5001a", "assets/character/weapon/wp5/wp5001/prefab/wp5001a.prefab"),
    ("wp5002a", "assets/character/weapon/wp5/wp5002/prefab/wp5002a.prefab"),
    ("wp5003a", "assets/character/weapon/wp5/wp5003/prefab/wp5003a.prefab"),
    ("wp6002b", "assets/character/weapon/wp6/wp6002/prefab/wp6002b.prefab"),
    ("wp6003a", "assets/character/weapon/wp6/wp6002/prefab/wp6003a.prefab"),
    ("wp6004a", "assets/character/weapon/wp6/wp6002/prefab/wp6004a.prefab"),
    ("wp7001a", "assets/character/weapon/wp7/wp7001/prefab/wp7001a.prefab"),
    ("wp7002", "assets/character/weapon/wp7/wp7002/prefab/wp7002.prefab"),
    ("wp7003", "assets/character/weapon/wp7/wp7003/prefab/wp7003.prefab"),
]

FLUTE_TARGET = ("wp7012", "assets/character/weapon/wp7/wp7012/prefab/wp7012.prefab")


def pick_main_tex(mat: Any) -> Any:
    fallback = None
    for tex_name, tex_env in mat.m_SavedProperties.m_TexEnvs:
        if not tex_env.m_Texture.path_id:
            continue
        tex = tex_env.m_Texture.read()
        if tex_name == "_MainTex":
            return tex
        if fallback is None and any(k in tex.m_Name.lower() for k in ("_d", "_a", "albedo", "diff", "cloth")):
            fallback = tex
        elif fallback is None:
            fallback = tex
    return fallback


def find_mesh_and_albedo(prefab_go: Any) -> tuple[Any, Any, bool]:
    found_mesh = None
    found_tex = None
    is_skinned = False

    def walk(tf: Any) -> None:
        nonlocal found_mesh, found_tex, is_skinned
        go = tf.m_GameObject.read()
        for cp in go.m_Component:
            tn = cp.component.type.name
            if tn == "MeshFilter" and found_mesh is None:
                mf = cp.component.read()
                if mf.m_Mesh.path_id:
                    found_mesh = mf.m_Mesh.read()
            elif tn == "SkinnedMeshRenderer" and found_mesh is None:
                smr = cp.component.read()
                if smr.m_Mesh.path_id:
                    found_mesh = smr.m_Mesh.read()
                    is_skinned = True
                for mp in smr.m_Materials:
                    if mp.path_id and found_tex is None:
                        found_tex = pick_main_tex(mp.read())
            elif tn in ("MeshRenderer", "SkinnedMeshRenderer") and found_tex is None:
                mr = cp.component.read()
                for mp in mr.m_Materials:
                    if mp.path_id and found_tex is None:
                        found_tex = pick_main_tex(mp.read())
        for ch in tf.m_Children:
            walk(ch.read())

    for cp in prefab_go.m_Component:
        if cp.component.type.name == "Transform":
            walk(cp.component.read())
    return found_mesh, found_tex, is_skinned


def collect_gameobject_container_map(env: Any) -> dict[str, Any]:
    """Iterate AssetBundle.m_Container filtering GameObject assets (avoids MonoBehaviour collisions)."""
    go_map: dict[str, Any] = {}
    for bo in env.objects:
        if bo.type.name != "AssetBundle":
            continue
        d = bo.read()
        items = d.m_Container.items() if isinstance(d.m_Container, dict) else d.m_Container
        for key, asset_info in items:
            asset = getattr(asset_info, "asset", None)
            if asset is not None and getattr(getattr(asset, "type", None), "name", None) == "GameObject":
                go_map[key.lower()] = asset
    return go_map


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract non-readable Unity meshes + albedo textures via UnityPy.")
    parser.add_argument("--config", type=Path, default=None, help="Optional pipeline JSON config")
    parser.add_argument("--bundle-char", type=Path, default=None, help="Path to read-only character AssetBundle")
    parser.add_argument("--out-dir", type=Path, default=None, help="Output _extracted_extras directory")
    parser.add_argument("--targets-json", type=Path, default=None, help="Optional JSON [[name, prefab_path], ...]")
    parser.add_argument("--include-flute", action="store_true", help="Include wp7012 bamboo flute prefab")
    parser.add_argument("--unitypy-path", type=str, default=None, help="Optional UnityPy site-packages path")
    args = parser.parse_args()

    cfg = load_pipeline_config(args.config)
    bundle_char = args.bundle_char or (Path(cfg["bundles_dir"]) / "character" if cfg["bundles_dir"] else None)
    if bundle_char is None or not bundle_char.is_file():
        raise FileNotFoundError(f"Missing character AssetBundle: {bundle_char}")

    unitypy_path = args.unitypy_path or cfg.get("unitypy_site_packages", "")
    if unitypy_path:
        sys.path.insert(0, str(unitypy_path))
    import UnityPy  # noqa: E402

    out_dir = args.out_dir or (Path(cfg["work_dir"]) / "_extracted_extras")
    out_dir.mkdir(parents=True, exist_ok=True)

    if args.targets_json is not None:
        raw_targets = json.loads(args.targets_json.read_text(encoding="utf-8"))
        targets = [(str(item[0]), str(item[1])) for item in raw_targets]
    else:
        targets = list(DEFAULT_PREFAB_TARGETS)
    if args.include_flute and all(name != FLUTE_TARGET[0] for name, _ in targets):
        targets.append(FLUTE_TARGET)

    env = UnityPy.load(str(bundle_char))
    go_map = collect_gameobject_container_map(env)
    index: dict[str, Any] = {}

    for name, cpath in targets:
        asset_ref = go_map.get(cpath.lower())
        if asset_ref is None:
            raise KeyError(f"Missing GameObject container path: {cpath}")
        obj = asset_ref.read()
        mesh, tex, is_skinned = find_mesh_and_albedo(obj)
        if mesh is None:
            raise RuntimeError(f"No Mesh found on {name}")

        obj_txt = mesh.export()
        obj_p = out_dir / f"{name}.obj"
        obj_p.write_text(obj_txt, encoding="utf-8")

        alb_p = None
        if tex is not None:
            alb_p = out_dir / f"{name}_albedo.png"
            tex.image.save(alb_p)

        v_cnt = sum(1 for ln in obj_txt.splitlines() if ln.startswith("v "))
        f_cnt = sum(1 for ln in obj_txt.splitlines() if ln.startswith("f "))
        if v_cnt <= 0 or f_cnt <= 0:
            raise RuntimeError(f"Empty OBJ exported for {name}")

        index[name] = {
            "obj": str(obj_p),
            "albedo": str(alb_p) if alb_p else None,
            "verts": v_cnt,
            "faces": f_cnt,
            "skinned": is_skinned,
        }
        print(f"[EXTRA] {name}: verts={v_cnt} faces={f_cnt} albedo={alb_p.name if alb_p else None} skinned={is_skinned}")

    idx_p = out_dir / "extras-index.json"
    idx_p.write_text(json.dumps(index, indent=2), encoding="utf-8")
    print(f"EXTRACTED_EXTRAS_OK count={len(index)} -> {idx_p}")


if __name__ == "__main__":
    main()
