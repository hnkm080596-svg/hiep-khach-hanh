#!/usr/bin/env python3
"""
Build Map 1: `sect_tung_son_thieu_lam` (original_zones/thieu_lam + maps/sect_tung_son_thieu_lam + bundle + TS manifest).
Run directly with Python; invokes Blender 5.2 headless automatically unless `--skip-blender` is passed.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import List, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import sect_zone_build_utils as utils
import thieu_lam_spec as spec

ZONE_DIR = utils.ORIGINAL_ZONES_ROOT / spec.SLUG
MAPS_DIR = utils.MAPS_ROOT / spec.ZONE_ID
LANDSCAPE_GLB = ZONE_DIR / "landscape.glb"
SPLAT_PNG = ZONE_DIR / "splat.png"
HEIGHTFIELD_JSON = ZONE_DIR / "heightfield.json"
SCENE_JSON = ZONE_DIR / "scene.json"
SCENE3D_JSON = MAPS_DIR / "scene3d.json"
BUNDLE_JSON = utils.DATA_MAPS_ROOT / f"{spec.ZONE_ID}.bundle.json"
MANIFEST_TS = utils.DATA_MAPS_ROOT / "thieuLamZoneManifest.ts"


def build_landscape_glb_in_blender() -> None:
    Builder = utils.make_blender_landscape_builder([
        ("mat_paving_flagstone", "tl_temple_flagstone.png", 0.88),
        ("mat_turf_mountain", "dtd_meadow_grass.png", 0.94),
        ("mat_cliff_limestone", "dtd_limestone_cliff.png", 0.92),
        ("mat_void_black", "", 1.0),
    ])
    b = Builder()
    bx = [
        -58.0, -54.0, -31.5, -28.5, -19.5, -6.8, -4.2, 0.2, 2.8, 12.0, 27.5, 28.0, 53.5, 58.0,
    ]
    bz = [
        -48.0, -40.0, -38.0, -32.0, -24.0, -22.8, -18.0, 22.0, 32.0, 37.8,
    ]

    for x0, x1 in zip(bx[:-1], bx[1:]):
        cx = 0.5 * (x0 + x1)
        for z0, z1 in zip(bz[:-1], bz[1:]):
            cz = 0.5 * (z0 + z1)
            # Exclude South Void cells (Z >= 32.0 outside Son Mon terrace [-6.8..+2.8] x [32.0..37.8])
            if z0 >= 32.0 and not (-6.8 <= cx <= 2.8 and z1 <= 37.8):
                continue
            # Handle Y-fork polygon zone [-19.5..+12.0] x [-38.0..-22.8] cleanly via smooth diagonal polygons below
            if -19.5 <= cx <= 12.0 and -38.0 <= cz <= -22.8:
                continue
            mat_i = 0 if spec.is_flagstone_surface(cx, cz) else 1
            step = 4.0 if mat_i == 1 else 6.0
            b.emit_ground_quad(x0, x1, z0, z1, lambda _x, _z: 0.0, mat_i, step_x=step, step_z=step)

    # Razor-smooth non-overlapping Y-fork diagonal stone roads + grass shoulders inside [-19.5..+12.0] x [-38.0..-22.8]
    yfork_polys = [
        # Band 0: Z in [-24.0..-22.8]
        (1, [(-19.5, -22.8), (-4.2, -22.8), (-6.8, -24.0), (-19.5, -24.0)]),
        (0, [(-4.2, -22.8), (0.2, -22.8), (2.8, -24.0), (-6.8, -24.0)]),
        (1, [(0.2, -22.8), (12.0, -22.8), (12.0, -24.0), (2.8, -24.0)]),
        # Band A: Z in [-28.5..-24.0]
        (1, [(-19.5, -24.0), (-6.8, -24.0), (-14.5, -28.5), (-19.5, -28.5)]),
        (0, [(-6.8, -24.0), (-2.0, -24.0), (-9.5, -28.5), (-14.5, -28.5)]),
        (1, [(-2.0, -24.0), (4.3, -28.5), (-9.5, -28.5)]),
        (0, [(-2.0, -24.0), (2.8, -24.0), (9.9379, -28.5), (4.3, -28.5)]),
        (1, [(2.8, -24.0), (12.0, -24.0), (12.0, -28.5), (9.9379, -28.5)]),
        # Band B1: Z in [-29.8..-28.5] (Right branch enters center of Arena West edge X=12.0, Z in [-34.0..-29.8])
        (1, [(-19.5, -28.5), (-14.5, -28.5), (-16.3571, -29.8), (-19.5, -29.8)]),
        (0, [(-14.5, -28.5), (-9.5, -28.5), (-11.4686, -29.8), (-16.3571, -29.8)]),
        (1, [(-9.5, -28.5), (4.3, -28.5), (6.12, -29.8), (-11.4686, -29.8)]),
        (0, [(4.3, -28.5), (9.9379, -28.5), (12.0, -29.8), (6.12, -29.8)]),
        (1, [(9.9379, -28.5), (12.0, -28.5), (12.0, -29.8)]),
        # Band B2: Z in [-32.0..-29.8]
        (1, [(-19.5, -29.8), (-16.3571, -29.8), (-19.5, -32.0)]),
        (0, [(-16.3571, -29.8), (-11.4686, -29.8), (-14.8, -32.0), (-19.5, -32.0)]),
        (1, [(-11.4686, -29.8), (6.12, -29.8), (9.2, -32.0), (-14.8, -32.0)]),
        (0, [(6.12, -29.8), (12.0, -29.8), (12.0, -32.0), (9.2, -32.0)]),
        # Band C1: Z in [-34.0..-32.0]
        (0, [(-19.5, -32.0), (-14.8, -32.0), (-17.4857, -34.0), (-19.5, -34.0)]),
        (1, [(-14.8, -32.0), (9.2, -32.0), (12.0, -34.0), (-17.4857, -34.0)]),
        (0, [(9.2, -32.0), (12.0, -32.0), (12.0, -34.0)]),
        # Band C2: Z in [-38.0..-34.0]
        (0, [(-19.5, -34.0), (-17.4857, -34.0), (-19.5, -35.5)]),
        (1, [(-17.4857, -34.0), (12.0, -34.0), (12.0, -38.0), (-19.5, -38.0), (-19.5, -35.5)]),
    ]
    for mi, pts_xz in yfork_polys:
        b.emit_ground_quad_pts(pts_xz, 0.0, mi)

    # Pure void-black cover south of main South Wall (Z >= 32..58m), exposing ONLY Son Mon stone terrace
    for vx0, vx1, vz0, vz1 in (
        (-62.0, -6.8, 32.0, 58.0),
        (2.8, 62.0, 32.0, 58.0),
        (-6.8, 2.8, 37.8, 58.0),
    ):
        b.emit_void_quad(vx0, vx1, vz0, vz1, 0.0, 3)

    # Son Mon terrace masonry skirt dropping into the South void
    for p0, p1 in (
        ((-6.8, 32.0), (-6.8, 37.8)),
        ((-6.8, 37.8), (2.8, 37.8)),
        ((2.8, 37.8), (2.8, 32.0)),
    ):
        b.emit_vertical_wall(p0, p1, lambda _x, _z: -2.4, lambda _x, _z: 0.0, 2)

    # Outer rocky cliff skirt along West, North, East plateau edges (South rim hidden by VoidBlack_South)
    skirt = (
        ((-58.0, 32.0), (-58.0, -48.0), bz),
        ((-58.0, -48.0), (58.0, -48.0), bx),
        ((58.0, -48.0), (58.0, 32.0), bz),
    )
    for p0, p1, brk in skirt:
        b.emit_vertical_wall(
            p0,
            p1,
            lambda _x, _z: -2.4,
            lambda _x, _z: 0.0,
            2,
            breaks_x=brk if abs(p0[1] - p1[1]) < 1e-4 else (),
            breaks_z=brk if abs(p0[0] - p1[0]) < 1e-4 else (),
        )

    sz = b.finalize_and_export("ThieuLam_Landscape", LANDSCAPE_GLB)
    print(f"Exported {LANDSCAPE_GLB} ({sz} bytes)")


def sample_splat_rgba(wx: float, wz: float) -> Tuple[int, int, int, int]:
    if spec.is_in_south_void(wx, wz):
        return (0, 255, 0, 24)
    if spec.is_flagstone_surface(wx, wz):
        return (24, 0, 232, 12)
    if wz >= 31.2 and (wx < -6.8 or wx > 2.8):
        return (0, 255, 0, 24)
    n_lo = utils.fbm2d(wx * 0.24, wz * 0.24, seed=202601, octaves=3)
    n_hi = utils.fbm2d(wx * 0.68, wz * 0.68, seed=202607, octaves=2)
    noise_m = (n_lo - 0.5) * 1.4 + (n_hi - 0.5) * 0.55

    # Smooth fBM dirt/pebble shoulders framing Hau Son Y-fork branches + Dat Ma Dong -> NW trail
    d_yfork = min(
        spec.point_to_seg_dist(wx, wz, -2.0, -21.8, -12.0, -28.0),
        spec.point_to_seg_dist(wx, wz, -12.0, -28.0, -24.0, -34.5),
        spec.point_to_seg_dist(wx, wz, 0.4, -23.8, 11.8, -31.9),
    )
    d_nw_spur = spec.point_to_seg_dist(wx, wz, -24.0, -34.5, -42.0, -27.5)
    d_island = spec.point_to_seg_dist(wx, wz, -1.5, -26.5, -1.5, -37.0)
    near_edge = abs(wx) > 53.5 or wz < -43.5
    if near_edge:
        g_val = int(max(30, min(95, 58 + noise_m * 30)))
        a_val = int(max(50, min(125, 92 + noise_m * 28)))
        return (110, g_val, 0, a_val)

    # Shoulder around stone Y-fork paths (1.9..3.6m from centerline)
    if 1.85 <= d_yfork + noise_m * 0.55 <= 3.75:
        t = max(0.0, min(1.0, 1.0 - (d_yfork + noise_m * 0.55 - 1.85) / 1.90))
        g_val = int(175 * t)
        a_val = int(34 * t + 6)
        return (255 - g_val, g_val, 0, a_val)

    # Organic fBM forest dirt trail leading from Dat Ma Dong into NW clearing
    if d_nw_spur + noise_m * 0.65 <= 1.85:
        t = max(0.0, min(1.0, 1.0 - (d_nw_spur + noise_m * 0.65) / 1.85))
        g_val = int(165 * (0.45 + 0.55 * t))
        return (255 - g_val, g_val, 0, 18)

    # Earth & mossy stone underfoot inside central Hau Son cliff island
    if d_island + noise_m * 0.7 <= 4.2 and -38.5 <= wz <= -25.0:
        return (120, 108, 0, 48)

    # Clean NW combat clearing patch blends subtly along ground without noisy global speckles
    in_nw_arena = -50.5 <= wx <= -38.0 and -37.5 <= wz <= -15.0
    if in_nw_arena:
        patch = utils.fbm2d(wx * 0.19, wz * 0.19, seed=7177, octaves=3)
        if patch > 0.60:
            g_val = int(min(130, (patch - 0.60) * 320))
            return (255 - g_val, g_val, 0, 12)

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
        "sourceMap": "Original/ThieuLam/Gate4_SongshanMonastery116x96",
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
            "minY": -2.4,
            "maxY": 16.0,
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
        "hearthZones": [{"wx": 40.2, "wy": 0.4, "wz": 14.2, "radiusM": 3.8}],
        "anchors": {
            "spawn": [spec.SPAWN_WX, 0.0, spec.SPAWN_WZ],
            "worldScalePxPerMeter": utils.PX_PER_METER,
            "playableBoundsM": {
                "minX": spec.MAPPER.playable_min_x,
                "maxX": spec.MAPPER.playable_max_x,
                "minZ": spec.MAPPER.playable_min_z,
                "maxZ": spec.MAPPER.playable_max_z,
            },
            "shrine": [-2.0, 0.0, 11.5],
            "npcs": [{"id": n["npcId"], "role": n["role"], "pos": [n["wx"], 0.0, n["wz"]]} for n in spec.NPCS_WORLD],
            "portals": [
                {"targetZoneId": p["targetZoneId"], "label": "Chan Nui Thieu Lam", "pos": [p["wx"], 0.0, p["wz"]]}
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
            "id": "thieu_lam_walkable_surface",
            "points": [{"x": round(px0, 2), "y": round(py0, 2)}, {"x": round(px1, 2), "y": round(py0, 2)}, {"x": round(px1, 2), "y": round(py1, 2)}, {"x": round(px0, 2), "y": round(py1, 2)}],
            "provenance": "walkSurface",
        }
    ]
    bundle = utils.compile_mcs_bundle(
        BUNDLE_JSON, spec.ZONE_ID, spec.MAPPER, walk_surfaces, obstacles, "2026.12.ws3d-stage4.thieu_lam"
    )
    utils.audit_heightfield_bundle_parity(HEIGHTFIELD_JSON, BUNDLE_JSON, spec.MAPPER)

    targets: List[Tuple[str, float, float]] = [
        ("portal_foot", -2.0, 35.0),
        ("courtyard_center", -2.0, 19.0),
        ("moc_nhan_w", -20.0, 10.0),
        ("moc_nhan_e", 14.0, 10.0),
        ("north_avenue", -2.0, -8.0),
        ("hau_son_fork", -2.0, -24.0),
        ("y_fork_left_branch", -12.0, -28.0),
        ("y_fork_right_branch", 8.0, -28.0),
        ("dat_ma_dong_forecourt", -24.0, -34.0),
        ("ore_node_approach", -14.5, -32.0),
        ("thap_bat_dong_nhan_arena", 20.0, -32.0),
        ("tang_xa_courtyard", 42.0, 6.0),
        ("bep_trai_duong_front", 41.5, 11.2),
        ("nw_wilderness_clearing", -45.0, -26.0),
        *[(n["npcId"], n["wx"], n["wz"]) for n in spec.NPCS_WORLD],
    ]
    astar = utils.verify_bundle_astar_routes(bundle, spec.MAPPER, targets)

    half_w, half_d = spec.WORLD_W * 0.5, spec.WORLD_D * 0.5
    s3d_elev = [
        {"id": "flat_monastery_ground", "minX": 0, "maxX": spec.WORLD_W, "minZ": 0, "maxZ": spec.WORLD_D, "elevationM": 0.0, "surface": "grass", "walkable": True}
    ]
    s3d_patches = [
        {"id": "monastery_courtyard", "minX": round(-31.5 + half_w, 2), "maxX": round(27.5 + half_w, 2), "minZ": round(-18.0 + half_d, 2), "maxZ": round(32.0 + half_d, 2), "surface": "flagstone"},
        {"id": "thap_bat_arena", "minX": round(12.0 + half_w, 2), "maxX": round(28.0 + half_w, 2), "minZ": round(-40.0 + half_d, 2), "maxZ": round(-24.0 + half_d, 2), "surface": "flagstone"},
        {"id": "tang_xa_court", "minX": round(27.5 + half_w, 2), "maxX": round(53.5 + half_w, 2), "minZ": round(-18.0 + half_d, 2), "maxZ": round(22.0 + half_d, 2), "surface": "flagstone"},
    ]
    biome = {
        "climate": "mountain",
        "weatherDefault": "clear",
        "windStrength": 0.48,
        "windAngleRad": 0.34,
        "dayNightBias": "golden_dawn",
        "skyTintDay": "#cfe4f2",
        "skyTintDusk": "#d9825b",
        "skyTintNight": "#162138",
        "waterKind": "stream",
        "waterTintShallow": "#88e2d7",
        "waterTintDeep": "#0a4e6b",
        "wildlife": [{"kind": "bird", "count": 4}],
    }
    utils.write_scene3d_json(
        SCENE3D_JSON,
        spec.ZONE_ID,
        spec.ZONE_ID,
        "shaolin_songshan",
        spec.WORLD_W,
        spec.WORLD_D,
        biome,
        s3d_elev,
        s3d_patches,
        [],
        static_actors,
        meshes_meta,
        [{"wx": round(-2.0 + half_w, 2), "wy": 2.0, "wz": round(12.0 + half_d, 2), "widthM": 6.0, "heightM": 18.0, "rotY": 0.2, "tiltZ": -0.2}],
        [{"wx": round(-24.0 + half_w, 2), "wy": 3.5, "wz": round(-35.0 + half_d, 2), "widthM": 24.0, "depthM": 10.0, "opacity": 0.14}],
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
        f"Static Songshan Shaolin Temple manifest ({int(spec.WORLD_W)}x{int(spec.WORLD_D)}m -> {spec.ZONE_W_PX}x{spec.ZONE_H_PX}px) derived from compiled WS 3D bundle.",
        f"{spec.ZONE_ID}.bundle.json",
        "THIEU_LAM_ZONE_ID",
        spec.ZONE_ID,
        "adaptedThieuLamBundle",
        "THIEU_LAM_ZONE_DEF",
        "THIEU_LAM_ZONE_GROUND_MANIFEST",
        "Chua Thieu Lam Tu",
        "Tung Son - Hanh Kim Chinh Dao",
        "Songshan orthodox Metal-element monastery featuring Son Mon Gate, Dai Hung Bao Dien, Moc Nhan Courts, Dat Ma Dong, Thap Bat Dong Nhan Arena, and Tang Xa East Wing.",
        True,
        1,
        (260, 120),
        "sect_hub",
        portals_ts,
        [],
        npcs_ts,
    )
    print(f"thieu_lam OK: meshes={len(meshes_meta)}, actors={len(static_actors)}, hf={hf_stats}, astar={astar}, arena_px={spec.ARENA_CENTER_PX}")


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    if "--blender-only" in argv:
        build_landscape_glb_in_blender()
    elif "--skip-blender" in argv:
        compile_all_non_blender()
    else:
        utils.run_blender_script(Path(__file__), ("--blender-only",))
        compile_all_non_blender()
