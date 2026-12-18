#!/usr/bin/env python3
"""
Build Map 2: `sect_vo_dang` (original_zones/vo_dang + maps/sect_vo_dang + bundle + TS manifest).
Run directly with Python; invokes Blender 5.2 headless automatically unless `--skip-blender` is passed.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import List, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import sect_zone_build_utils as utils
import vo_dang_spec as spec

ZONE_DIR = utils.ORIGINAL_ZONES_ROOT / spec.SLUG
MAPS_DIR = utils.MAPS_ROOT / spec.ZONE_ID
LANDSCAPE_GLB = ZONE_DIR / "landscape.glb"
SPLAT_PNG = ZONE_DIR / "splat.png"
HEIGHTFIELD_JSON = ZONE_DIR / "heightfield.json"
SCENE_JSON = ZONE_DIR / "scene.json"
SCENE3D_JSON = MAPS_DIR / "scene3d.json"
BUNDLE_JSON = utils.DATA_MAPS_ROOT / f"{spec.ZONE_ID}.bundle.json"
MANIFEST_TS = utils.DATA_MAPS_ROOT / "voDangZoneManifest.ts"


def build_landscape_glb_in_blender() -> None:
    Builder = utils.make_blender_landscape_builder([
        ("mat_paving_courtyard", "vd_courtyard_stone.png", 0.88),
        ("mat_turf_wudang", "dtd_meadow_grass.png", 0.94),
        ("mat_cliff_limestone", "dtd_limestone_cliff.png", 0.92),
        ("mat_paving_nosing_slate", "gh_courtyard_slate.png", 0.84),
    ])
    b = Builder()
    bx = [
        -59.0, -33.5, -24.0, -15.9, -11.1, -10.5, -8.5, -5.5, -1.5, 1.5, 5.5, 6.5, 28.0, 33.5, 55.0, 59.0,
    ]
    bz = [
        -49.0, -44.5, -38.0, -36.5, -31.5, -30.0, -28.0, -24.0, -20.5, -16.5, -13.0, -12.0, -2.5, 15.0, 38.0, 44.0, 49.0,
    ]

    leg1_flights = {(-16.5, -13.0): (0.0, 1.0), (-24.0, -20.5): (1.0, 2.0), (-31.5, -28.0): (2.0, 3.0)}
    leg2_flights = {(-8.5, -5.5): (3.0, 3.9), (-1.5, 1.5): (3.9, 4.8)}

    for x0, x1 in zip(bx[:-1], bx[1:]):
        cx = 0.5 * (x0 + x1)
        for z0, z1 in zip(bz[:-1], bz[1:]):
            cz = 0.5 * (z0 + z1)
            reg = spec.classify_region(cx, cz)
            if reg == "stair_leg1" and (round(z0, 3), round(z1, 3)) in leg1_flights:
                y_lo, y_hi = leg1_flights[(round(z0, 3), round(z1, 3))]
                b.emit_stepped_stair_z(x0, x1, z1, z0, y_lo, y_hi, 6, mat_tread=0, mat_nosing=3, mat_riser=2)
                continue
            if reg == "stair_leg2" and (round(x0, 3), round(x1, 3)) in leg2_flights:
                y_lo, y_hi = leg2_flights[(round(x0, 3), round(x1, 3))]
                b.emit_stepped_stair_x(x0, x1, z0, z1, y_lo, y_hi, 5, mat_tread=0, mat_nosing=3, mat_riser=2)
                continue
            mat_i = 0 if (reg != "ground" or spec.is_flagstone_surface(cx, cz)) else 1
            y_fn = lambda wx, wz, _r=reg: spec.height_for_region(_r, wx, wz)
            b.emit_ground_quad(x0, x1, z0, z1, y_fn, mat_i, step_x=4.0, step_z=4.0)

    # Vertical cliff/masonry walls sealing EVERY drop-off on stepped Inverted-L stairs, Vong Van & Plateau
    def emit_drop(p0: Tuple[float, float], p1: Tuple[float, float], top_reg: str) -> None:
        b.emit_vertical_wall(
            p0, p1, lambda _x, _z: 0.0, lambda wx, wz, _r=top_reg: spec.height_for_region(_r, wx, wz),
            2, breaks_x=bx, breaks_z=bz,
        )

    # 1. Leg 1 stepped retaining walls (X=-15.9 West face, X=-11.1 East face, Z=-31.5..-12.0)
    leg1_step_z_breaks = sorted({
        *bz,
        *[round(zs - (i / 6.0) * 3.5, 5) for zs in (-13.0, -20.5, -28.0) for i in range(1, 6)],
    })
    b.emit_vertical_wall(
        (-15.9, -31.5), (-15.9, -12.0),
        lambda _x, _z: 0.0, lambda _x, z: spec.stair_leg1_step_top_y(z),
        2, breaks_z=leg1_step_z_breaks, midpoint_top=True,
    )
    b.emit_vertical_wall(
        (-11.1, -12.0), (-11.1, -31.5),
        lambda _x, _z: 0.0, lambda _x, z: spec.stair_leg1_step_top_y(z),
        2, breaks_z=leg1_step_z_breaks, midpoint_top=True,
    )

    # 2. Vong Van Overlook Terrace (+3.0m): [-24..-15.9] x [-38..-30] + L-Bend [-15.9..-10.5] x [-36.5..-31.5]
    emit_drop((-24.0, -30.0), (-15.9, -30.0), "terrace_vong_van")  # South edge of Vong Van terrace
    emit_drop((-15.9, -30.0), (-15.9, -31.5), "terrace_vong_van")  # Inner step to Leg1 West edge
    emit_drop((-11.1, -31.5), (-10.5, -31.5), "terrace_vong_van")  # Small 0.6m lip East of Leg1 top
    emit_drop((-24.0, -38.0), (-24.0, -30.0), "terrace_vong_van")  # West face
    emit_drop((-15.9, -38.0), (-24.0, -38.0), "terrace_vong_van")  # North face of [-24..-15.9]
    emit_drop((-15.9, -36.5), (-15.9, -38.0), "terrace_vong_van")  # Step West at X=-15.9
    emit_drop((-10.5, -36.5), (-15.9, -36.5), "terrace_vong_van")  # North face of L-Bend

    # 3. Leg 2 East-Climbing Stepped Retaining Walls (Z=-31.5 South face to camera, Z=-36.5 North face)
    leg2_step_x_breaks = sorted({
        *bx,
        *[round(xs + (i / 5.0) * 3.0, 5) for xs in (-8.5, -1.5) for i in range(1, 5)],
    })
    b.emit_vertical_wall(
        (-10.5, -31.5), (5.5, -31.5),
        lambda _x, _z: 0.0, lambda x, _z: spec.stair_leg2_step_top_y(x),
        2, breaks_x=leg2_step_x_breaks, midpoint_top=True,
    )
    b.emit_vertical_wall(
        (5.5, -36.5), (-10.5, -36.5),
        lambda _x, _z: 0.0, lambda x, _z: spec.stair_leg2_step_top_y(x),
        2, breaks_x=leg2_step_x_breaks, midpoint_top=True,
    )

    # 4. Upper Cliff Plateau ([+5.5..+28.0] x [-44.5..-24.0], Y=+4.8m): 4 faces skipping [-36.5..-31.5] West junction
    emit_drop((5.5, -24.0), (28.0, -24.0), "plateau_upper")    # South wall
    emit_drop((28.0, -24.0), (28.0, -44.5), "plateau_upper")   # East wall
    emit_drop((28.0, -44.5), (5.5, -44.5), "plateau_upper")    # North wall
    emit_drop((5.5, -44.5), (5.5, -36.5), "plateau_upper")     # West-North wall
    emit_drop((5.5, -31.5), (5.5, -24.0), "plateau_upper")     # West-South wall

    # 5. Outer world edge cliff rim down to -2.6m
    outer_skirt = (
        ((-59.0, 49.0), (59.0, 49.0), bx),
        ((59.0, 49.0), (59.0, -49.0), bz),
        ((59.0, -49.0), (-59.0, -49.0), bx),
        ((-59.0, -49.0), (-59.0, 49.0), bz),
    )
    for p0, p1, brk in outer_skirt:
        b.emit_vertical_wall(
            p0, p1, lambda _x, _z: -2.6, lambda _x, _z: 0.0, 2,
            breaks_x=brk if abs(p0[1] - p1[1]) < 1e-4 else (),
            breaks_z=brk if abs(p0[0] - p1[0]) < 1e-4 else (),
        )

    sz = b.finalize_and_export("VoDang_Landscape", LANDSCAPE_GLB)
    print(f"Exported {LANDSCAPE_GLB} ({sz} bytes)")


def sample_splat_rgba(wx: float, wz: float) -> Tuple[int, int, int, int]:
    if spec.is_flagstone_surface(wx, wz):
        return (24, 0, 232, 12)
    n_lo = utils.fbm2d(wx * 0.24, wz * 0.24, seed=202612, octaves=3)
    n_hi = utils.fbm2d(wx * 0.68, wz * 0.68, seed=202619, octaves=2)
    noise_m = (n_lo - 0.5) * 1.4 + (n_hi - 0.5) * 0.55

    near_edge = abs(wx) > 54.5 or abs(wz) > 44.5
    if near_edge:
        g_val = int(max(30, min(95, 58 + noise_m * 30)))
        a_val = int(max(50, min(125, 92 + noise_m * 28)))
        return (112, g_val, 0, a_val)

    # Organic winding West mountain footpath & feathered South gate approach shoulder
    if -53.8 <= wx <= -36.2 and -25.5 <= wz <= 22.0:
        trail_cx = -45.5 + 1.8 * math.sin(wz * 0.14)
        d_trail = abs(wx - trail_cx)
        edge_fade = min(
            1.0,
            max(0.0, (wx - (-53.8)) / 2.6),
            max(0.0, (-36.2 - wx) / 2.6),
            max(0.0, (wz - (-25.5)) / 3.2),
            max(0.0, (22.0 - wz) / 3.2),
        )
        fbm_p = utils.fbm2d(wx * 0.22, wz * 0.22, seed=8811, octaves=3)
        trail_w = max(0.0, 1.0 - max(0.0, d_trail - 1.1) / 2.4) * 0.86
        patch_w = max(0.0, (fbm_p - 0.50) / 0.24) * 0.72
        raw_w = min(1.0, max(trail_w, patch_w) * edge_fade + (fbm_p - 0.5) * 0.14 * edge_fade)
        if raw_w > 0.08:
            if raw_w >= 0.72:
                g_val = int(min(252, max(217, 217 + ((raw_w - 0.72) / 0.28) * 35)))
            else:
                g_val = int(max(0, min(216, (raw_w / 0.72) * 216)))
            return (255 - g_val, g_val, 0, 14)

    # Organic earthen shoulder flanking Nam Nham Gate flagstone edge & South portal trail
    if abs(wx) <= 10.2 and 38.2 <= wz <= 46.5:
        d_x = max(0.0, abs(wx) - 6.8)
        d_z = max(0.0, 41.2 - wz) if wz < 41.2 else max(0.0, wz - 44.2)
        d_apron = math.hypot(d_x / 2.4, d_z / 1.8)
        d_south_path = math.hypot(max(0.0, abs(wx) - 1.8) / 1.8, max(0.0, 43.8 - wz) / 1.0)
        gate_w = max(max(0.0, 1.0 - d_apron), max(0.0, 1.0 - d_south_path) if wz >= 43.2 else 0.0)
        raw_gate = min(1.0, max(0.0, gate_w + noise_m * 0.14 * (1.0 if gate_w > 0.1 else 0.0)))
        if raw_gate > 0.08:
            if raw_gate >= 0.70:
                g_val = int(min(252, max(217, 217 + ((raw_gate - 0.70) / 0.30) * 35)))
            else:
                g_val = int(max(0, min(216, (raw_gate / 0.70) * 216)))
            return (255 - g_val, g_val, 0, 18)

    # Subtle rock/earth footing inside Stair Nook beneath boulders while keeping moss/grass open
    if -10.5 <= wx <= 5.5 and -31.5 <= wz <= -12.0 and n_lo > 0.64:
        g_val = int(min(115, (n_lo - 0.64) * 300))
        return (255 - g_val, g_val, 0, 32)

    return (255, 0, 0, 4)


def compile_all_non_blender() -> None:
    static_actors, point_lights = spec.build_static_actors()
    batches = spec.build_instanced_batches(static_actors)
    all_slots = [a["meshSlot"] for a in static_actors] + [b["meshSlot"] for b in batches]
    meshes_meta = utils.build_reusable_mesh_catalog(all_slots)
    if len(meshes_meta) < 25:
        raise RuntimeError(f"Expected >= 25 mesh slots, got {len(meshes_meta)}")

    scene_payload = {
        "schemaVersion": "1.0.0-ws3d-wutong-proto",
        "sourceMap": "Original/VoDang/Gate4_WudangSanctuary118x98",
        "assetBaseDir": "assets/ws3d/original_kits/core_song_ming",
        "enableFourSeasons": True,
        "smoothGroundFilter": False,
        "pixelWaterMode": False,
        "originOffsetM": [0.0, 0.0, 0.0],
        "boundsM": {
            "minX": spec.WORLD_MIN_X,
            "maxX": spec.WORLD_MAX_X,
            "minZ": spec.WORLD_MIN_Z,
            "maxZ": spec.WORLD_MAX_Z,
            "minY": -2.6,
            "maxY": 20.0,
        },
        "landscape": {
            "glb": "landscape.glb",
            "albedoTexture": "textures/dtd_meadow_grass.png",
            "splatTexture": "splat.png",
            "earthTexture": "textures/dtd_meadow_earth.png",
            "pebbleTexture": "textures/dtd_coastal_rock.png",
            "groundRepeatM": 7.0,
            "smoothGroundFilter": False,
            "enableFourSeasons": True,
            "pixelWaterMode": False,
            "heightfieldUrl": "heightfield.json",
            "preserveEmbeddedMaterials": True,
        },
        "meshes": meshes_meta,
        "staticActors": static_actors,
        "instancedBatches": batches,
        "waterPlanes": [],
        "pointLights": point_lights,
        "hearthZones": [{"wx": -21.0, "wy": 0.4, "wz": 2.5, "radiusM": 3.5}],
        "anchors": {
            "spawn": [spec.SPAWN_WX, 0.0, spec.SPAWN_WZ],
            "worldScalePxPerMeter": utils.PX_PER_METER,
            "playableBoundsM": {
                "minX": spec.MAPPER.playable_min_x,
                "maxX": spec.MAPPER.playable_max_x,
                "minZ": spec.MAPPER.playable_min_z,
                "maxZ": spec.MAPPER.playable_max_z,
            },
            "shrine": [17.0, 4.8, -32.0],
            "npcs": [{"id": n["npcId"], "role": n["role"], "pos": [n["wx"], n["wy"], n["wz"]]} for n in spec.NPCS_WORLD],
            "portals": [
                {"targetZoneId": p["targetZoneId"], "label": "Chan Nui Vo Dang", "pos": [p["wx"], 0.0, p["wz"]]}
                for p in spec.PORTALS_WORLD
            ],
            "gatherNodes": spec.GATHER_NODES,
        },
    }
    SCENE_JSON.parent.mkdir(parents=True, exist_ok=True)
    SCENE_JSON.write_text(json.dumps(scene_payload, indent=2) + "\n", encoding="utf-8")

    utils.write_zone_splat_png(
        SPLAT_PNG, spec.WORLD_MIN_X, spec.WORLD_MAX_X, spec.WORLD_MIN_Z, spec.WORLD_MAX_Z, sample_splat_rgba
    )

    obstacles = spec.build_vector_obstacles(static_actors)
    hf_stats = utils.build_heightfield_and_audit(HEIGHTFIELD_JSON, spec.MAPPER, spec.sample_height, obstacles)

    px0, py0 = spec.MAPPER.w2cx(spec.MAPPER.playable_min_x), spec.MAPPER.w2cy(spec.MAPPER.playable_min_z)
    px1, py1 = spec.MAPPER.w2cx(spec.MAPPER.playable_max_x), spec.MAPPER.w2cy(spec.MAPPER.playable_max_z)
    walk_surfaces = [
        {
            "id": "vo_dang_walkable_surface",
            "points": [{"x": round(px0, 2), "y": round(py0, 2)}, {"x": round(px1, 2), "y": round(py0, 2)}, {"x": round(px1, 2), "y": round(py1, 2)}, {"x": round(px0, 2), "y": round(py1, 2)}],
            "provenance": "walkSurface",
        }
    ]
    bundle = utils.compile_mcs_bundle(
        BUNDLE_JSON, spec.ZONE_ID, spec.MAPPER, walk_surfaces, obstacles, "2026.12.ws3d-stage4.vo_dang"
    )
    utils.audit_heightfield_bundle_parity(HEIGHTFIELD_JSON, BUNDLE_JSON, spec.MAPPER)

    targets: List[Tuple[str, float, float]] = [
        ("portal_foot", 0.0, 41.0),
        ("taiji_center", 0.0, 17.0),
        ("taiji_north", 0.0, 12.0),
        ("duoc_lu_garden", -21.5, 5.5),
        ("cloud_herb_approach", -26.5, 7.2),
        ("dao_tang_front", 21.5, 4.0),
        ("east_arch", 33.5, 6.0),
        ("chan_vo_kiem_dai", 46.0, 6.0),
        ("stair_approach", -13.5, -2.0),
        ("stair_leg1_mid", -13.5, -21.0),
        ("vong_van_overlook", -17.0, -34.0),
        ("stair_leg2_mid", -2.5, -34.0),
        ("upper_plateau_entry", 9.0, -34.0),
        ("west_wilderness_trail", -46.0, -5.0),
        *[(n["npcId"], n["wx"], n["wz"]) for n in spec.NPCS_WORLD],
    ]
    astar = utils.verify_bundle_astar_routes(bundle, spec.MAPPER, targets)

    half_w, half_d = spec.WORLD_W * 0.5, spec.WORLD_D * 0.5
    s3d_elev = [
        {"id": "flat_sanctuary", "minX": 0, "maxX": spec.WORLD_W, "minZ": 0, "maxZ": spec.WORLD_D, "elevationM": 0.0, "surface": "grass", "walkable": True},
        {"id": "vong_van_overlook_3m", "minX": round(-24.0 + half_w, 2), "maxX": round(-10.5 + half_w, 2), "minZ": round(-38.0 + half_d, 2), "maxZ": round(-30.0 + half_d, 2), "elevationM": 3.0, "surface": "flagstone", "walkable": True},
        {"id": "to_su_plateau_48m", "minX": round(5.5 + half_w, 2), "maxX": round(28.0 + half_w, 2), "minZ": round(-44.5 + half_d, 2), "maxZ": round(-24.0 + half_d, 2), "elevationM": 4.8, "surface": "flagstone", "walkable": True},
    ]
    s3d_patches = [
        {"id": "taiji_courtyard", "minX": round(-33.5 + half_w, 2), "maxX": round(33.5 + half_w, 2), "minZ": round(-12.0 + half_d, 2), "maxZ": round(38.0 + half_d, 2), "surface": "flagstone"},
        {"id": "kiem_dai_court", "minX": round(33.5 + half_w, 2), "maxX": round(55.0 + half_w, 2), "minZ": round(-2.5 + half_d, 2), "maxZ": round(15.0 + half_d, 2), "surface": "flagstone"},
    ]
    s3d_stairs = [
        {"id": "stair_leg1_n", "wx": round(-13.5 + half_w, 2), "wz": round(-21.75 + half_d, 2), "widthM": 4.8, "lengthM": 19.5, "fromY": 0.0, "toY": 3.0, "ascentDir": "north"},
        {"id": "stair_leg2_e", "wx": round(-2.5 + half_w, 2), "wz": round(-34.0 + half_d, 2), "widthM": 5.0, "lengthM": 16.0, "fromY": 3.0, "toY": 4.8, "ascentDir": "east"},
    ]
    biome = {
        "climate": "misty_peak",
        "weatherDefault": "clear",
        "windStrength": 0.52,
        "windAngleRad": 0.28,
        "dayNightBias": "crisp_mist",
        "skyTintDay": "#cfe4f2",
        "skyTintDusk": "#d9825b",
        "skyTintNight": "#162138",
        "waterKind": "stream",
        "waterTintShallow": "#88e2d7",
        "waterTintDeep": "#0a4e6b",
        "wildlife": [{"kind": "bird", "count": 4}, {"kind": "butterfly", "count": 4}],
    }
    utils.write_scene3d_json(
        SCENE3D_JSON,
        spec.ZONE_ID,
        spec.ZONE_ID,
        "wudang_peak",
        spec.WORLD_W,
        spec.WORLD_D,
        biome,
        s3d_elev,
        s3d_patches,
        s3d_stairs,
        static_actors,
        meshes_meta,
        [{"wx": round(0.0 + half_w, 2), "wy": 2.0, "wz": round(17.0 + half_d, 2), "widthM": 7.0, "heightM": 20.0, "rotY": 0.15, "tiltZ": -0.22}],
        [{"wx": round(-18.0 + half_w, 2), "wy": 4.5, "wz": round(-35.0 + half_d, 2), "widthM": 28.0, "depthM": 12.0, "opacity": 0.14}],
        point_lights,
    )

    portals_ts = [
        {
            "id": p["id"],
            "zoneId": spec.ZONE_ID,
            "x": spec.MAPPER.w2core(p["wx"], p["wz"])[0],
            "y": spec.MAPPER.w2core(p["wx"], p["wz"])[1],
            "radius": p["radius"],
            "label": p["label"],
            "targetZoneId": p["targetZoneId"],
            "targetSpawn": p["targetSpawn"],
            "arrowDirection": p["arrowDirection"],
            "portalVisualStyle": p["portalVisualStyle"],
        }
        for p in spec.PORTALS_WORLD
    ]
    npcs_ts = []
    for n in spec.NPCS_WORLD:
        nx, ny = spec.MAPPER.w2core(n["wx"], n["wz"])
        item = {
            "npcId": n["npcId"],
            "nameKey": n["nameKey"],
            "role": n["role"],
            "position": {"x": nx, "y": ny},
            "interactRadiusPx": n["interactRadiusPx"],
            "sectId": n["sectId"],
            "dialogKey": n["dialogKey"],
        }
        if "requiredSectId" in n:
            item["requiredSectId"] = n["requiredSectId"]
        npcs_ts.append(item)

    utils.write_zone_manifest_ts(
        MANIFEST_TS,
        f"Static Vo Dang Phai Temple manifest ({int(spec.WORLD_W)}x{int(spec.WORLD_D)}m -> {spec.ZONE_W_PX}x{spec.ZONE_H_PX}px) derived from compiled WS 3D bundle.",
        f"{spec.ZONE_ID}.bundle.json",
        "VO_DANG_ZONE_ID",
        spec.ZONE_ID,
        "adaptedVoDangBundle",
        "VO_DANG_ZONE_DEF",
        "VO_DANG_ZONE_GROUND_MANIFEST",
        "Vo Dang Phai",
        "Tu Tieu Cung - Hanh Tho Chinh Dao",
        "Wudang Mountain Taoist sanctuary featuring Nam Nham Gate, Taiji Courtyard, Chan Vo Dien, Inverted-L Stairway, Vong Van Pavilion, elevated To Su Dien, and Chan Vo Kiem Dai.",
        True,
        1,
        (420, 100),
        "sect_hub",
        portals_ts,
        [],
        npcs_ts,
    )
    print(f"vo_dang OK: meshes={len(meshes_meta)}, actors={len(static_actors)}, hf={hf_stats}, astar={astar}, arena_px={spec.ARENA_CENTER_PX}")


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    if "--blender-only" in argv:
        build_landscape_glb_in_blender()
    elif "--skip-blender" in argv:
        compile_all_non_blender()
    else:
        utils.run_blender_script(Path(__file__), ("--blender-only",))
        compile_all_non_blender()
