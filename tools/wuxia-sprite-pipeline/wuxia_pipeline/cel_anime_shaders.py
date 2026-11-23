"""Reusable Blender 5.2 Unified Cel Anime shader and Freestyle setup helpers.

Provides Panel-C-locked cel emission shaders (anime_env, anime_ground,
anime_tree_trunk, anime_tree_foliage, anime_char, anime_water) with:
  - Hue-preserving dark albedo lift so dark timber/earth never crushes or turns gray
  - Automatic bamboo culm vs leaf UV split detection (Bamboo_01a <= 0.275, Bamboo_02a <= 0.4535)
  - Solid bark vs foliage classification so pale foliage never blows out white
  - Cutout-alpha-preserving Holdout and White Emission masks
  - Clean thin warm-brown Freestyle linework setup (solid geometry only)

Only stdlib + bpy are imported so Blender Python runs without extra packages.
"""

from __future__ import annotations

import math
from typing import Any

try:
    import bpy
except ImportError:
    bpy = None  # Allow non-Blender Python postprocessing scripts to share helpers.

CEL_SHADER_PRESETS: dict[str, dict[str, Any]] = {
    "anime_env": {
        "sat": 1.18,
        "val": 1.16,
        "ao_keep": 0.15,
        "floor": 0.20,
        "min_black": (0.09, 0.075, 0.065),
        "max_scale": 3.0,
        "ramp": [
            (0.00, (0.58, 0.56, 0.80)),
            (0.30, (0.94, 0.93, 0.96)),
            (0.62, (1.06, 1.03, 0.98)),
        ],
        "rim": {"threshold": 0.76, "color": (0.22, 0.18, 0.12)},
    },
    "anime_ground": {
        "sat": 1.38,
        "val": 1.10,
        "ao_keep": 0.0,
        "floor": 0.15,
        "min_black": (0.07, 0.07, 0.055),
        "max_scale": 3.2,
        "ramp": [
            (0.00, (0.58, 0.62, 0.82)),
            (0.32, (1.03, 1.02, 0.95)),
        ],
        "rim": None,
    },
    "anime_tree_trunk": {
        "sat": 1.18,
        "val": 0.92,
        "ao_keep": 0.45,
        "floor": 0.14,
        "min_black": (0.06, 0.05, 0.04),
        "max_scale": 2.6,
        "ramp": [
            (0.00, (0.46, 0.44, 0.66)),
            (0.32, (1.00, 0.98, 0.92)),
        ],
        "rim": None,
    },
    "anime_tree_foliage": {
        "sat": 1.35,
        "val": 0.92,
        "ao_keep": 0.45,
        "ramp": [
            (0.00, (0.44, 0.54, 0.76)),
            (0.32, (1.04, 1.04, 0.92)),
        ],
        "rim": {"threshold": 0.76, "color": (0.24, 0.22, 0.10)},
    },
    "anime_char": {
        "sat": 1.30,
        "val": 1.18,
        "ao_keep": 0.0,
        "ramp": [
            (0.00, (0.64, 0.58, 0.86)),
            (0.32, (1.05, 1.02, 1.00)),
        ],
        "rim": {"threshold": 0.70, "color": (0.42, 0.34, 0.24)},
    },
}

# Known bamboo atlases where culms and leaves share one cutout material slot.
BAMBOO_UV_SPLITS: tuple[tuple[str, float], ...] = (
    ("bamboo_01a", 0.275),
    ("bamboo_02a", 0.4535),
)

SOLID_TREE_TOKENS = ("bark", "stump", "trunk", "logpile", "wood_")


def _sock(node: Any, identifier: str, outputs: bool = False) -> Any:
    coll = node.outputs if outputs else node.inputs
    for s in coll:
        if s.identifier == identifier:
            return s
    raise KeyError(f"{node.bl_idname}: socket {identifier} not found")


def upstream_albedo_tex(sock: Any, depth: int = 0) -> Any:
    """Return first sRGB TEX_IMAGE feeding `sock`, or None for procedural graphs."""
    if depth > 8 or not sock.is_linked:
        return None
    node = sock.links[0].from_node
    if node.type == "TEX_IMAGE" and node.image is not None:
        if node.image.colorspace_settings.name.lower() in ("srgb", "srgb_texture"):
            return node
    for inp in node.inputs:
        found = upstream_albedo_tex(inp, depth + 1)
        if found is not None:
            return found
    return None


def upstream_image_name(sock: Any, depth: int = 0) -> str:
    """Return lowercase image filename feeding `sock`, or empty string."""
    if depth > 8 or not sock.is_linked:
        return ""
    node = sock.links[0].from_node
    if node.type == "TEX_IMAGE" and node.image is not None:
        return node.image.name.lower()
    for inp in node.inputs:
        found = upstream_image_name(inp, depth + 1)
        if found:
            return found
    return ""


def bamboo_uv_split_for_image(img_name: str, mat_name: str = "") -> float | None:
    """Return UV.x cutoff separating culm strips from leaf cards, or None."""
    hay = f"{img_name} {mat_name}".lower()
    for token, split_u in BAMBOO_UV_SPLITS:
        if token in hay:
            return split_u
    return None


def is_solid_tree_bark(mat_name: str, img_name: str, bsdf: Any) -> bool:
    """Classify opaque bark/stump materials so cutout-flagged barks still shade as trunks."""
    hay = f"{mat_name} {img_name}".lower()
    if any(tok in hay for tok in SOLID_TREE_TOKENS):
        return True
    alpha_in = bsdf.inputs["Alpha"]
    return not (alpha_in.is_linked or float(alpha_in.default_value) < 0.999)


def is_cutout_bsdf(bsdf: Any) -> bool:
    alpha_in = bsdf.inputs["Alpha"]
    return alpha_in.is_linked or float(alpha_in.default_value) < 0.999


def build_hue_preserving_lift(
    nt: Any,
    albedo_sock: Any,
    floor_val: float,
    min_black: tuple[float, float, float] = (0.08, 0.07, 0.06),
    max_scale: float = 3.0,
) -> Any:
    """Lift dark RGB values proportionally by luminance so timber and soil retain hue."""
    bw = nt.nodes.new("ShaderNodeRGBToBW")
    nt.links.new(albedo_sock, bw.inputs["Color"])

    denom = nt.nodes.new("ShaderNodeMath")
    denom.operation = "MAXIMUM"
    denom.inputs[1].default_value = 0.055
    nt.links.new(bw.outputs["Val"], denom.inputs[0])

    ratio = nt.nodes.new("ShaderNodeMath")
    ratio.operation = "DIVIDE"
    ratio.inputs[0].default_value = float(floor_val)
    nt.links.new(denom.outputs["Value"], ratio.inputs[1])

    sc_min = nt.nodes.new("ShaderNodeMath")
    sc_min.operation = "MAXIMUM"
    sc_min.inputs[1].default_value = 1.0
    nt.links.new(ratio.outputs["Value"], sc_min.inputs[0])

    sc_cap = nt.nodes.new("ShaderNodeMath")
    sc_cap.operation = "MINIMUM"
    sc_cap.inputs[1].default_value = float(max_scale)
    nt.links.new(sc_min.outputs["Value"], sc_cap.inputs[0])

    scaled = nt.nodes.new("ShaderNodeVectorMath")
    scaled.operation = "SCALE"
    nt.links.new(albedo_sock, scaled.inputs[0])
    nt.links.new(sc_cap.outputs["Value"], scaled.inputs["Scale"])

    vmax = nt.nodes.new("ShaderNodeVectorMath")
    vmax.operation = "MAXIMUM"
    nt.links.new(scaled.outputs["Vector"], vmax.inputs[0])
    vmax.inputs[1].default_value = tuple(min_black)
    return vmax.outputs["Vector"]


def build_cel_emission_shader(nt: Any, base_in: Any, preset_name: str) -> Any:
    """Build a Cel Anime emission shader node inside `nt` fed from Principled `base_in`."""
    preset = CEL_SHADER_PRESETS[preset_name]
    linked_src = base_in.links[0].from_socket if base_in.is_linked else None
    alb_tex = upstream_albedo_tex(base_in)

    ao_keep = float(preset.get("ao_keep", 0.0))
    if ao_keep <= 0.001:
        # Procedural ground/character graphs route linked_src cleanly without redundant mix.
        if linked_src is not None:
            albedo_sock = linked_src
        elif alb_tex is not None:
            albedo_sock = alb_tex.outputs["Color"]
        else:
            col_node = nt.nodes.new("ShaderNodeRGB")
            col_node.outputs["Color"].default_value = tuple(base_in.default_value)
            albedo_sock = col_node.outputs["Color"]
    else:
        alb_mix = nt.nodes.new("ShaderNodeMix")
        alb_mix.data_type = "RGBA"
        alb_mix.blend_type = "MIX"
        _sock(alb_mix, "Factor_Float").default_value = ao_keep
        a_in = _sock(alb_mix, "A_Color")
        b_in = _sock(alb_mix, "B_Color")
        if alb_tex is not None:
            nt.links.new(alb_tex.outputs["Color"], a_in)
        elif linked_src is not None:
            nt.links.new(linked_src, a_in)
        else:
            a_in.default_value = tuple(base_in.default_value)
        if linked_src is not None:
            nt.links.new(linked_src, b_in)
        else:
            b_in.default_value = tuple(base_in.default_value)
        albedo_sock = _sock(alb_mix, "Result_Color", outputs=True)

    if "floor" in preset:
        albedo_sock = build_hue_preserving_lift(
            nt,
            albedo_sock,
            float(preset["floor"]),
            tuple(preset.get("min_black", (0.08, 0.07, 0.06))),
            float(preset.get("max_scale", 3.0)),
        )

    hs = nt.nodes.new("ShaderNodeHueSaturation")
    hs.inputs["Saturation"].default_value = float(preset["sat"])
    hs.inputs["Value"].default_value = float(preset["val"])
    nt.links.new(albedo_sock, hs.inputs["Color"])

    diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
    diff.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    s2r = nt.nodes.new("ShaderNodeShaderToRGB")
    nt.links.new(diff.outputs["BSDF"], s2r.inputs["Shader"])
    to_bw = nt.nodes.new("ShaderNodeRGBToBW")
    nt.links.new(s2r.outputs["Color"], to_bw.inputs["Color"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    stops = preset["ramp"]
    els = ramp.color_ramp.elements
    while len(els) > 1:
        els.remove(els[-1])
    els[0].position = stops[0][0]
    els[0].color = (*stops[0][1], 1.0)
    for pos, col in stops[1:]:
        el = els.new(pos)
        el.color = (*col, 1.0)
    nt.links.new(to_bw.outputs["Val"], ramp.inputs["Fac"])

    mul = nt.nodes.new("ShaderNodeMix")
    mul.data_type = "RGBA"
    mul.blend_type = "MULTIPLY"
    _sock(mul, "Factor_Float").default_value = 1.0
    nt.links.new(hs.outputs["Color"], _sock(mul, "A_Color"))
    nt.links.new(ramp.outputs["Color"], _sock(mul, "B_Color"))
    final_col = _sock(mul, "Result_Color", outputs=True)

    rim = preset.get("rim")
    if rim:
        lw = nt.nodes.new("ShaderNodeLayerWeight")
        lw.inputs["Blend"].default_value = 0.5
        rim_ramp = nt.nodes.new("ShaderNodeValToRGB")
        rim_ramp.color_ramp.interpolation = "CONSTANT"
        rels = rim_ramp.color_ramp.elements
        rels[0].position = 0.0
        rels[0].color = (0.0, 0.0, 0.0, 1.0)
        rels[1].position = float(rim["threshold"])
        rels[1].color = (*rim["color"], 1.0)
        nt.links.new(lw.outputs["Facing"], rim_ramp.inputs["Fac"])

        rim_lit = nt.nodes.new("ShaderNodeMix")
        rim_lit.data_type = "RGBA"
        rim_lit.blend_type = "MULTIPLY"
        _sock(rim_lit, "Factor_Float").default_value = 1.0
        nt.links.new(rim_ramp.outputs["Color"], _sock(rim_lit, "A_Color"))
        nt.links.new(ramp.outputs["Color"], _sock(rim_lit, "B_Color"))

        add = nt.nodes.new("ShaderNodeMix")
        add.data_type = "RGBA"
        add.blend_type = "ADD"
        _sock(add, "Factor_Float").default_value = 1.0
        nt.links.new(final_col, _sock(add, "A_Color"))
        nt.links.new(_sock(rim_lit, "Result_Color", outputs=True), _sock(add, "B_Color"))
        final_col = _sock(add, "Result_Color", outputs=True)

    emis = nt.nodes.new("ShaderNodeEmission")
    emis.inputs["Strength"].default_value = 1.0
    nt.links.new(final_col, emis.inputs["Color"])
    return emis


def wrap_alpha_cutout(nt: Any, bsdf: Any, surface_sock: Any, *, force_opaque: bool = False) -> Any:
    """Wrap surface shader in Transparent BSDF mix when `bsdf` uses cutout alpha."""
    if force_opaque or not is_cutout_bsdf(bsdf):
        return surface_sock
    alpha_in = bsdf.inputs["Alpha"]
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix_sh = nt.nodes.new("ShaderNodeMixShader")
    if alpha_in.is_linked:
        nt.links.new(alpha_in.links[0].from_socket, mix_sh.inputs["Fac"])
    else:
        mix_sh.inputs["Fac"].default_value = float(alpha_in.default_value)
    nt.links.new(transp.outputs["BSDF"], mix_sh.inputs[1])
    nt.links.new(surface_sock, mix_sh.inputs[2])
    return mix_sh.outputs["Shader"]


def build_uv_split_bamboo_shader(nt: Any, bsdf: Any, split_u: float) -> Any:
    """Shade UV.x <= split_u as anime_tree_trunk and UV.x > split_u as anime_tree_foliage."""
    em_trunk = build_cel_emission_shader(nt, bsdf.inputs["Base Color"], "anime_tree_trunk")
    em_foliage = build_cel_emission_shader(nt, bsdf.inputs["Base Color"], "anime_tree_foliage")

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    gt = nt.nodes.new("ShaderNodeMath")
    gt.operation = "GREATER_THAN"
    gt.inputs[1].default_value = float(split_u)
    nt.links.new(tc.outputs["UV"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["X"], gt.inputs[0])

    mix_sh = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(gt.outputs["Value"], mix_sh.inputs["Fac"])
    nt.links.new(em_trunk.outputs["Emission"], mix_sh.inputs[1])
    nt.links.new(em_foliage.outputs["Emission"], mix_sh.inputs[2])
    return wrap_alpha_cutout(nt, bsdf, mix_sh.outputs["Shader"])


def _rewire_material_cel(mat: Any, mode: str, name_hint: str) -> bool:
    """Rewire `mat` in place into Cel Anime emission surface; return True if converted."""
    if mat is None or not mat.use_nodes or mat.node_tree is None:
        return False
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None)
    if out is None:
        out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
    if bsdf is None or out is None:
        return False

    if mode == "anime_tree_auto":
        img_name = upstream_image_name(bsdf.inputs["Base Color"])
        split_u = bamboo_uv_split_for_image(img_name, name_hint)
        if split_u is not None:
            surf = build_uv_split_bamboo_shader(nt, bsdf, split_u)
        elif is_solid_tree_bark(name_hint, img_name, bsdf):
            em = build_cel_emission_shader(nt, bsdf.inputs["Base Color"], "anime_tree_trunk")
            surf = em.outputs["Emission"]
        else:
            em = build_cel_emission_shader(nt, bsdf.inputs["Base Color"], "anime_tree_foliage")
            surf = wrap_alpha_cutout(nt, bsdf, em.outputs["Emission"])
    else:
        em = build_cel_emission_shader(nt, bsdf.inputs["Base Color"], mode)
        surf = wrap_alpha_cutout(nt, bsdf, em.outputs["Emission"])

    nt.links.new(surf, out.inputs["Surface"])
    return True


def convert_material_cel(src_mat: Any, mode: str, suffix: str = "cel") -> Any:
    """Create a Cel Anime copy of `src_mat` (`mode`: preset key or 'anime_tree_auto')."""
    mat = src_mat.copy()
    mat.name = f"{src_mat.name}_{suffix}_{mode}"
    _rewire_material_cel(mat, mode, name_hint=src_mat.name)
    return mat


def convert_material_cel_in_place(mat: Any, mode: str = "anime_char") -> bool:
    """Convert `mat` node tree in place into Cel Anime (`mode` preset key)."""
    name_hint = getattr(mat, "name", "")
    return _rewire_material_cel(mat, mode, name_hint=name_hint)


def convert_all_cel_materials(mode: str = "anime_char", objects: Any = None) -> int:
    """Convert every unique mesh material in `objects` (or `bpy.data.objects`) in place."""
    if bpy is None:
        raise RuntimeError("convert_all_cel_materials requires Blender bpy")
    seen: set[str] = set()
    converted = 0
    objs = objects if objects is not None else bpy.data.objects
    for obj in objs:
        if obj.type != "MESH":
            continue
        for slot in obj.material_slots:
            mat = slot.material
            if mat is None or mat.name in seen:
                continue
            seen.add(mat.name)
            if convert_material_cel_in_place(mat, mode):
                converted += 1
    return converted


def build_cel_water_material(name: str = "M_CelAnimeWater") -> tuple[Any, Any, Any, Any]:
    """Build stylized Cel Anime turquoise-jade stream shader with loopable ripple controllers."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")

    tc = nt.nodes.new("ShaderNodeTexCoord")

    mp_a = nt.nodes.new("ShaderNodeMapping")
    nt.links.new(tc.outputs["Object"], mp_a.inputs["Vector"])
    ns_a = nt.nodes.new("ShaderNodeTexNoise")
    ns_a.inputs["Scale"].default_value = 1.45
    ns_a.inputs["Detail"].default_value = 3.0
    ns_a.inputs["Roughness"].default_value = 0.45
    nt.links.new(mp_a.outputs["Vector"], ns_a.inputs["Vector"])

    mp_b = nt.nodes.new("ShaderNodeMapping")
    mp_b.inputs["Location"].default_value = (2.3, 3.7, 0.0)
    nt.links.new(tc.outputs["Object"], mp_b.inputs["Vector"])
    ns_b = nt.nodes.new("ShaderNodeTexNoise")
    ns_b.inputs["Scale"].default_value = 1.45
    ns_b.inputs["Detail"].default_value = 3.0
    ns_b.inputs["Roughness"].default_value = 0.45
    nt.links.new(mp_b.outputs["Vector"], ns_b.inputs["Vector"])

    mix_n = nt.nodes.new("ShaderNodeMix")
    mix_n.data_type = "FLOAT"
    mix_n.inputs[0].default_value = 0.0
    nt.links.new(ns_a.outputs["Fac"], mix_n.inputs[2])
    nt.links.new(ns_b.outputs["Fac"], mix_n.inputs[3])

    # 3-band Cel Anime turquoise-jade stream + crisp seafoam crest highlights.
    col_ramp = nt.nodes.new("ShaderNodeValToRGB")
    col_ramp.color_ramp.interpolation = "CONSTANT"
    els = col_ramp.color_ramp.elements
    els[0].position = 0.00
    els[0].color = (0.095, 0.42, 0.56, 1.0)
    els[1].position = 0.46
    els[1].color = (0.18, 0.64, 0.74, 1.0)
    el2 = els.new(0.66)
    el2.color = (0.56, 0.90, 0.92, 1.0)
    nt.links.new(mix_n.outputs[0], col_ramp.inputs["Fac"])

    # Receive cel bridge/tree cast shadows gracefully via Diffuse -> ShaderToRGB.
    diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
    diff.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    s2r = nt.nodes.new("ShaderNodeShaderToRGB")
    nt.links.new(diff.outputs["BSDF"], s2r.inputs["Shader"])
    to_bw = nt.nodes.new("ShaderNodeRGBToBW")
    nt.links.new(s2r.outputs["Color"], to_bw.inputs["Color"])

    sh_ramp = nt.nodes.new("ShaderNodeValToRGB")
    sh_ramp.color_ramp.interpolation = "CONSTANT"
    sh_els = sh_ramp.color_ramp.elements
    sh_els[0].position = 0.0
    sh_els[0].color = (0.64, 0.70, 0.90, 1.0)
    sh_els[1].position = 0.30
    sh_els[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(to_bw.outputs["Val"], sh_ramp.inputs["Fac"])

    mul = nt.nodes.new("ShaderNodeMix")
    mul.data_type = "RGBA"
    mul.blend_type = "MULTIPLY"
    _sock(mul, "Factor_Float").default_value = 1.0
    nt.links.new(col_ramp.outputs["Color"], _sock(mul, "A_Color"))
    nt.links.new(sh_ramp.outputs["Color"], _sock(mul, "B_Color"))

    emis = nt.nodes.new("ShaderNodeEmission")
    emis.inputs["Strength"].default_value = 1.0
    nt.links.new(_sock(mul, "Result_Color", outputs=True), emis.inputs["Color"])
    nt.links.new(emis.outputs["Emission"], out.inputs["Surface"])
    return mat, mp_a, mp_b, mix_n


def make_holdout_material(src_mat: Any | None, cache: dict[str, Any]) -> Any:
    """Return Holdout material preserving cutout Alpha links when `src_mat` has cutout alpha."""
    if "__solid__" not in cache:
        solid = bpy.data.materials.new("Cel_Holdout_Solid")
        solid.use_nodes = True
        nt = solid.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        hd = nt.nodes.new("ShaderNodeHoldout")
        nt.links.new(hd.outputs["Holdout"], out.inputs["Surface"])
        cache["__solid__"] = solid

    if src_mat is None or not src_mat.use_nodes or src_mat.node_tree is None:
        return cache["__solid__"]
    bsdf = next((n for n in src_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None or not is_cutout_bsdf(bsdf):
        return cache["__solid__"]
    if src_mat.name in cache:
        return cache[src_mat.name]

    mat = src_mat.copy()
    mat.name = f"{src_mat.name}_cel_holdout"
    nt2 = mat.node_tree
    b2 = next(n for n in nt2.nodes if n.type == "BSDF_PRINCIPLED")
    out2 = next((n for n in nt2.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None) or next(
        n for n in nt2.nodes if n.type == "OUTPUT_MATERIAL"
    )
    hd2 = nt2.nodes.new("ShaderNodeHoldout")
    nt2.links.new(wrap_alpha_cutout(nt2, b2, hd2.outputs["Holdout"]), out2.inputs["Surface"])
    cache[src_mat.name] = mat
    return mat


def make_white_emission_material(src_mat: Any | None, cache: dict[str, Any]) -> Any:
    """Return pure white Emission(1,1,1) material preserving cutout Alpha when present."""
    if "__solid__" not in cache:
        solid = bpy.data.materials.new("Cel_White_Solid")
        solid.use_nodes = True
        nt = solid.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        em.inputs["Strength"].default_value = 1.0
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
        cache["__solid__"] = solid

    if src_mat is None or not src_mat.use_nodes or src_mat.node_tree is None:
        return cache["__solid__"]
    bsdf = next((n for n in src_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None or not is_cutout_bsdf(bsdf):
        return cache["__solid__"]
    if src_mat.name in cache:
        return cache[src_mat.name]

    mat = src_mat.copy()
    mat.name = f"{src_mat.name}_cel_white"
    nt2 = mat.node_tree
    b2 = next(n for n in nt2.nodes if n.type == "BSDF_PRINCIPLED")
    out2 = next((n for n in nt2.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None) or next(
        n for n in nt2.nodes if n.type == "OUTPUT_MATERIAL"
    )
    em2 = nt2.nodes.new("ShaderNodeEmission")
    em2.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    em2.inputs["Strength"].default_value = 1.0
    nt2.links.new(wrap_alpha_cutout(nt2, b2, em2.outputs["Emission"]), out2.inputs["Surface"])
    cache[src_mat.name] = mat
    return mat


def setup_cel_color_management(scene: Any) -> None:
    try:
        scene.view_settings.view_transform = "Standard"
    except Exception:
        pass
    try:
        scene.view_settings.look = "None"
    except Exception:
        pass
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0


def setup_cel_lighting(
    scene: Any,
    sun_energy: float = math.pi,
    other_scale: float = 0.08,
    world_strength: float = 0.12,
    *,
    disable_shadow_sun_keep_main: bool = True,
) -> None:
    """Normalize scene lighting once into cel-ramp domain (~1.0 lit, ~0.12 shadow)."""
    main_sun_kept = False
    for obj in scene.objects:
        if obj.type != "LIGHT":
            continue
        if obj.data.type == "SUN":
            if obj.data.use_shadow or not main_sun_kept:
                obj.data.energy = sun_energy
                main_sun_kept = True
            elif disable_shadow_sun_keep_main:
                obj.data.energy = sun_energy * 0.15
            else:
                obj.data.energy = sun_energy
        else:
            obj.data.energy = obj.data.energy * other_scale
    if scene.world and scene.world.use_nodes:
        bg = next((n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND"), None)
        if bg is not None:
            bg.inputs["Strength"].default_value = world_strength


def setup_cel_freestyle(
    scene: Any,
    *,
    sil: bool,
    crease: bool,
    thickness: float,
    px_scale: float = 1.0,
    crease_deg: float = 144.0,
    coll: Any = None,
    negation: str = "INCLUSIVE",
    line_color: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> None:
    """Configure a single crisp white-background Freestyle mask pass on solid collections."""
    vl = bpy.context.view_layer
    scene.render.use_freestyle = True
    scene.render.line_thickness_mode = "ABSOLUTE"
    scene.render.line_thickness = 1.0
    vl.use_freestyle = True
    fs = vl.freestyle_settings
    fs.mode = "EDITOR"
    fs.crease_angle = math.radians(crease_deg)
    while len(fs.linesets):
        fs.linesets.remove(fs.linesets[0])

    ls = fs.linesets.new("CelLineMask")
    ls.select_by_visibility = True
    ls.visibility = "VISIBLE"
    ls.select_by_edge_types = True
    ls.select_silhouette = sil
    ls.select_border = sil
    ls.select_crease = crease
    if coll is not None:
        ls.select_by_collection = True
        ls.collection = coll
        ls.collection_negation = negation

    lst = bpy.data.linestyles.new("LS_CelLineMask")
    lst.color = line_color
    lst.alpha = 1.0
    lst.thickness = float(thickness) * px_scale
    lst.caps = "ROUND"
    lst.use_chaining = True
    ls.linestyle = lst


def _sobel_mag(rgb: Any) -> Any:
    import numpy as np

    lum = rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114
    p = np.pad(lum, 1, mode="edge")
    gx = (p[:-2, 2:] + 2.0 * p[1:-1, 2:] + p[2:, 2:]) - (p[:-2, :-2] + 2.0 * p[1:-1, :-2] + p[2:, :-2])
    gy = (p[2:, :-2] + 2.0 * p[2:, 1:-1] + p[2:, 2:]) - (p[:-2, :-2] + p[:-2, 1:-1] + p[:-2, 2:])
    return np.hypot(gx, gy)


def _dilate(mask: Any, size: int) -> Any:
    import numpy as np
    from PIL import Image, ImageFilter

    img = Image.fromarray((mask * 255).astype(np.uint8))
    return np.asarray(img.filter(ImageFilter.MaxFilter(size)), np.uint8) > 127


def bleed_transparent_rgb(out_arr: Any) -> Any:
    """Bleed foreground RGB into alpha==0 pixels to prevent dark fringes under LINEAR filtering."""
    from scipy import ndimage

    fg = out_arr[..., 3] > 0
    if fg.any() and (~fg).any():
        _, indices = ndimage.distance_transform_edt(~fg, return_indices=True)
        bg = ~fg
        out_arr[bg, 0] = out_arr[indices[0][bg], indices[1][bg], 0]
        out_arr[bg, 1] = out_arr[indices[0][bg], indices[1][bg], 1]
        out_arr[bg, 2] = out_arr[indices[0][bg], indices[1][bg], 2]
    return out_arr


def anime_char_post(
    rgba: Any,
    *,
    sobel_thresh: float = 190.0,
    border_pad: int = 0,
    bleed_alpha: bool = True,
) -> Any:
    """Apply anime_char post-process: Sobel interior lines, 1px darkened hue outline,
    soft 10% bloom, 1.06 color boost, crisp binary alpha, and optional RGB bleed.
    """
    import numpy as np
    from PIL import Image, ImageEnhance, ImageFilter

    arr = np.asarray(rgba.convert("RGBA"), dtype=np.float32)
    mask = arr[..., 3] > 127

    # Keep outer border margin clean so dilated 1px outline never touches cell boundaries.
    if border_pad > 0:
        mask[:border_pad, :] = False
        mask[-border_pad:, :] = False
        mask[:, :border_pad] = False
        mask[:, -border_pad:] = False

    rgb = arr[..., :3].copy()
    mag = _sobel_mag(rgb)
    inner = (
        np.asarray(
            Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)),
            np.uint8,
        )
        > 127
    )
    lines = (mag > sobel_thresh) & inner
    rgb[lines] = rgb[lines] * 0.55

    spread = np.asarray(
        Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA").filter(ImageFilter.MaxFilter(3)),
        dtype=np.float32,
    )
    ring = _dilate(mask, 3) & ~mask
    line_col = spread[..., :3] * 0.32 + np.array((40.0, 18.0, 22.0), np.float32) * 0.5
    rgb[ring] = line_col[ring]
    out_a = mask | ring

    im = Image.fromarray(
        np.dstack([np.clip(rgb, 0, 255), np.where(out_a, 255.0, 0.0)]).astype(np.uint8),
        mode="RGBA",
    )
    glow = im.filter(ImageFilter.GaussianBlur(3))
    rgb_im = Image.blend(im.convert("RGB"), glow.convert("RGB"), 0.10)
    rgb_im = ImageEnhance.Color(rgb_im).enhance(1.06)

    out_arr = np.dstack([np.asarray(rgb_im, dtype=np.uint8), np.where(out_a, 255, 0).astype(np.uint8)])
    if bleed_alpha:
        bleed_transparent_rgb(out_arr)

    return Image.fromarray(out_arr, mode="RGBA")
