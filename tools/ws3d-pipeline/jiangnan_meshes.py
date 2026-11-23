"""
100% original Blender 5.2 bmesh 3D volumetric architectural, organic cliff, prop,
and tree builders for kit_jiangnan_village (Hiep Khach Hanh — authentic HD-2D
reskin of thanh_phong_thon).

Coordinate convention inside Blender (Z-up):
- +X = Right (glTF +X)
- -Y = Front facade (becomes glTF +Z facing South toward camera under export_yup=True)
- +Y = Back wall (becomes glTF -Z North)
- +Z = Up (becomes glTF +Y Up)
- (0, 0, 0) = Ground bottom-center pivot
"""

from __future__ import annotations

import math
from typing import Callable, Dict, List, Sequence, Tuple

import bmesh
import bpy
from mathutils import Matrix, Vector

from jiangnan_atlas import ATLAS_REGIONS, ATLAS_SIZE, PX_PER_METER

MAT_OPAQUE = 0
MAT_FOLIAGE = 1

Vec3 = Tuple[float, float, float]


def region_uv_bounds(name: str, pad_px: float = 1.5) -> Tuple[float, float, float, float, float, float]:
    """Return (u0, v0, u1, v1, tile_w_m, tile_h_m) in Blender UV space (v=0 bottom, v=1 top)."""
    x, y, w, h = ATLAS_REGIONS[name]
    u0 = (x + pad_px) / ATLAS_SIZE
    u1 = (x + w - pad_px) / ATLAS_SIZE
    v1 = 1.0 - (y + pad_px) / ATLAS_SIZE
    v0 = 1.0 - (y + h - pad_px) / ATLAS_SIZE
    return u0, v0, u1, v1, w / PX_PER_METER, h / PX_PER_METER


class KitMeshBuilder:
    """Clean bmesh helper producing strictly outward-facing, 32px/m UV-mapped 3D meshes."""

    def __init__(self, name: str) -> None:
        self.name = name
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")
        self.has_foliage = False
        self.has_emissive = False

    def _add_face_uv(
        self,
        pts: Sequence[Vector],
        uvs: Sequence[Tuple[float, float]],
        mat_index: int = MAT_OPAQUE,
    ) -> None:
        verts = [self.bm.verts.new(p) for p in pts]
        try:
            face = self.bm.faces.new(verts)
        except ValueError:
            return
        face.material_index = mat_index
        face.smooth = False
        for loop, uv in zip(face.loops, uvs):
            loop[self.uv_layer].uv = uv
        if mat_index == MAT_FOLIAGE:
            self.has_foliage = True

    def add_tri(self, p0: Vec3, p1: Vec3, p2: Vec3, region: str, mat_index: int = MAT_OPAQUE) -> None:
        v0p, v1p, v2p = Vector(p0), Vector(p1), Vector(p2)
        base_len = max(0.01, (v1p - v0p).length)
        edge2 = v2p - v0p
        u_dir = (v1p - v0p).normalized()
        proj = edge2.dot(u_dir)
        perp_h = max(0.01, (edge2 - u_dir * proj).length)
        u0, v0, u1, v1, tw_m, th_m = region_uv_bounds(region)
        fu = min(1.0, base_len / max(0.25, tw_m))
        fv = min(1.0, perp_h / max(0.25, th_m))
        fp = min(1.0, max(0.0, proj / base_len)) * fu
        uvs = [
            (u0, v0),
            (u0 + fu * (u1 - u0), v0),
            (u0 + fp * (u1 - u0), v0 + fv * (v1 - v0)),
        ]
        self._add_face_uv([v0p, v1p, v2p], uvs, mat_index)

    def add_quad_fit(
        self,
        p0: Vec3,
        p1: Vec3,
        p2: Vec3,
        p3: Vec3,
        region: str,
        mat_index: int = MAT_OPAQUE,
        flip_u: bool = False,
        flip_v: bool = False,
        rot90: bool = False,
        sub_uv: Tuple[float, float, float, float] = (0.0, 0.0, 1.0, 1.0),
    ) -> None:
        u0, v0, u1, v1, _, _ = region_uv_bounds(region)
        su0, sv0, su1, sv1 = sub_uv
        ru0 = u0 + su0 * (u1 - u0)
        ru1 = u0 + su1 * (u1 - u0)
        rv0 = v0 + sv0 * (v1 - v0)
        rv1 = v0 + sv1 * (v1 - v0)
        if flip_u:
            ru0, ru1 = ru1, ru0
        if flip_v:
            rv0, rv1 = rv1, rv0
        if not rot90:
            uvs = [(ru0, rv0), (ru1, rv0), (ru1, rv1), (ru0, rv1)]
        else:
            uvs = [(ru0, rv1), (ru0, rv0), (ru1, rv0), (ru1, rv1)]
        self._add_face_uv([Vector(p0), Vector(p1), Vector(p2), Vector(p3)], uvs, mat_index)
        if region in ("window_bars_lit", "window_clerestory_lit", "door_lodge_rustic", "door_cottage_wood", "lantern_paper_warm"):
            self.has_emissive = True

    def add_quad_tiled(
        self,
        p0: Vec3,
        p1: Vec3,
        p2: Vec3,
        p3: Vec3,
        region: str,
        mat_index: int = MAT_OPAQUE,
        fit_v: bool = False,
        fit_u: bool = False,
        rot90: bool = False,
        sub_uv: Tuple[float, float, float, float] = (0.0, 0.0, 1.0, 1.0),
    ) -> None:
        v0p, v1p, v2p, v3p = Vector(p0), Vector(p1), Vector(p2), Vector(p3)
        w_m = max(0.01, 0.5 * ((v1p - v0p).length + (v2p - v3p).length))
        h_m = max(0.01, 0.5 * ((v3p - v0p).length + (v2p - v1p).length))
        u0, v0, u1, v1, tw_m, th_m = region_uv_bounds(region)
        su0, sv0, su1, sv1 = sub_uv
        ru0 = u0 + su0 * (u1 - u0)
        ru1 = u0 + su1 * (u1 - u0)
        rv0 = v0 + sv0 * (v1 - v0)
        rv1 = v0 + sv1 * (v1 - v0)
        tw_m *= max(0.05, su1 - su0)
        th_m *= max(0.05, sv1 - sv0)
        if rot90:
            tw_m, th_m = th_m, tw_m

        nx = 1 if fit_u else max(1, math.ceil(w_m / max(0.25, tw_m)))
        ny = 1 if fit_v else max(1, math.ceil(h_m / max(0.25, th_m)))

        def interp(s: float, t: float) -> Vector:
            return v0p.lerp(v1p, s).lerp(v3p.lerp(v2p, s), t)

        for iy in range(ny):
            t0, t1 = iy / ny, (iy + 1) / ny
            fv = 1.0 if fit_v else min(1.0, (h_m / ny) / max(0.25, th_m))
            for ix in range(nx):
                s0, s1 = ix / nx, (ix + 1) / nx
                fu = 1.0 if fit_u else min(1.0, (w_m / nx) / max(0.25, tw_m))
                q0, q1, q2, q3 = interp(s0, t0), interp(s1, t0), interp(s1, t1), interp(s0, t1)
                if not rot90:
                    cu1 = ru0 + fu * (ru1 - ru0)
                    cv1 = rv0 + fv * (rv1 - rv0)
                    uvs = [(ru0, rv0), (cu1, rv0), (cu1, cv1), (ru0, cv1)]
                else:
                    cu1 = ru0 + fv * (ru1 - ru0)
                    cv1 = rv0 + fu * (rv1 - rv0)
                    uvs = [(ru0, cv1), (ru0, rv0), (cu1, rv0), (cu1, cv1)]
                self._add_face_uv([q0, q1, q2, q3], uvs, mat_index)

    def add_box(
        self,
        cx: float,
        cy: float,
        z0: float,
        sx: float,
        sy: float,
        sz: float,
        region: str,
        top_region: str | None = None,
        bot_region: str | None = None,
        front_region: str | None = None,
        back_region: str | None = None,
        side_region: str | None = None,
        fit_v: bool = False,
        fit_u: bool = False,
        rot90_sides: bool = False,
        rot90_top: bool = False,
        sub_uv: Tuple[float, float, float, float] = (0.0, 0.0, 1.0, 1.0),
    ) -> None:
        x0, x1 = cx - sx * 0.5, cx + sx * 0.5
        y0, y1 = cy - sy * 0.5, cy + sy * 0.5
        z1 = z0 + sz
        rf = front_region or region
        rb = back_region or region
        rs = side_region or region
        rt = top_region or region
        rbot = bot_region or region

        self.add_quad_tiled((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), rf, fit_v=fit_v, fit_u=fit_u, rot90=rot90_sides, sub_uv=sub_uv)
        self.add_quad_tiled((x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1), rb, fit_v=fit_v, fit_u=fit_u, rot90=rot90_sides, sub_uv=sub_uv)
        self.add_quad_tiled((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1), rs, fit_v=fit_v, fit_u=fit_u, rot90=rot90_sides, sub_uv=sub_uv)
        self.add_quad_tiled((x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1), rs, fit_v=fit_v, fit_u=fit_u, rot90=rot90_sides, sub_uv=sub_uv)
        self.add_quad_tiled((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), rt, rot90=rot90_top, sub_uv=sub_uv)
        self.add_quad_tiled((x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0), rbot, rot90=rot90_top, sub_uv=sub_uv)

    def add_panel_relief(
        self,
        cx: float,
        cy: float,
        z0: float,
        width: float,
        depth: float,
        height: float,
        face_dir: str,
        front_region: str,
        frame_region: str = "timber_walnut_aged",
    ) -> None:
        sx, sy = (width, depth) if face_dir in ("-Y", "+Y") else (depth, width)
        x0, x1 = cx - sx * 0.5, cx + sx * 0.5
        y0, y1 = cy - sy * 0.5, cy + sy * 0.5
        z1 = z0 + height

        self.add_quad_tiled((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), frame_region)
        self.add_quad_tiled((x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0), frame_region)
        if face_dir == "-Y":
            self.add_quad_fit((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), front_region)
            self.add_quad_tiled((x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1), frame_region)
            self.add_quad_tiled((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1), frame_region)
            self.add_quad_tiled((x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1), frame_region)
        elif face_dir == "+Y":
            self.add_quad_fit((x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1), front_region)
            self.add_quad_tiled((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), frame_region)
            self.add_quad_tiled((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1), frame_region)
            self.add_quad_tiled((x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1), frame_region)
        elif face_dir == "+X":
            self.add_quad_fit((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1), front_region)
            self.add_quad_tiled((x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1), frame_region)
            self.add_quad_tiled((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), frame_region)
            self.add_quad_tiled((x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1), frame_region)
        elif face_dir == "-X":
            self.add_quad_fit((x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1), front_region)
            self.add_quad_tiled((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1), frame_region)
            self.add_quad_tiled((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), frame_region)
            self.add_quad_tiled((x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1), frame_region)

    def add_cylinder(
        self,
        p0: Vec3,
        p1: Vec3,
        r0: float,
        r1: float,
        sides: int,
        region: str,
        cap_region: str | None = None,
        cap_ends: bool = True,
        sub_uv: Tuple[float, float, float, float] = (0.0, 0.0, 1.0, 1.0),
    ) -> None:
        a, b = Vector(p0), Vector(p1)
        axis = b - a
        length = axis.length
        if length < 1e-4:
            return
        z_dir = axis.normalized()
        ref = Vector((0.0, 0.0, 1.0)) if abs(z_dir.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        x_dir = ref.cross(z_dir).normalized()
        y_dir = z_dir.cross(x_dir).normalized()

        u0, v0, u1, v1, tw_m, th_m = region_uv_bounds(region)
        su0, sv0, su1, sv1 = sub_uv
        ru0 = u0 + su0 * (u1 - u0)
        ru1 = u0 + su1 * (u1 - u0)
        rv0 = v0 + sv0 * (v1 - v0)
        rv1 = v0 + sv1 * (v1 - v0)
        u_span = min(1.0, (math.pi * (r0 + r1)) / max(0.4, tw_m * (su1 - su0)))
        v_span = min(1.0, length / max(0.4, th_m * (sv1 - sv0)))

        ring0, ring1 = [], []
        for i in range(sides):
            ang = (i / sides) * math.tau
            radial = x_dir * math.cos(ang) + y_dir * math.sin(ang)
            ring0.append(a + radial * r0)
            ring1.append(b + radial * r1)

        for i in range(sides):
            j = (i + 1) % sides
            cu0 = ru0 + (i / sides) * u_span * (ru1 - ru0)
            cu1 = ru0 + ((i + 1) / sides) * u_span * (ru1 - ru0)
            cv1 = rv0 + v_span * (rv1 - rv0)
            self._add_face_uv([ring0[i], ring0[j], ring1[j], ring1[i]], [(cu0, rv0), (cu1, rv0), (cu1, cv1), (cu0, cv1)])

        if cap_ends:
            cr = cap_region or region
            cu0, cv0, cu1, cv1, _, _ = region_uv_bounds(cr)
            if cap_region is None:
                cu0, cv0, cu1, cv1 = ru0, rv0, ru1, rv1
            cmu, cmv = 0.5 * (cu0 + cu1), 0.5 * (cv0 + cv1)
            ruc, rvc = 0.46 * (cu1 - cu0), 0.46 * (cv1 - cv0)
            uvs = [(cmu + math.cos((i / sides) * math.tau) * ruc, cmv + math.sin((i / sides) * math.tau) * rvc) for i in range(sides)]
            self._add_face_uv(list(reversed(ring0)), uvs)
            self._add_face_uv(ring1, uvs)

    def add_segmented_stalk(self, points: Sequence[Vec3], radii: Sequence[float], sides: int, region: str) -> None:
        """Continuous welded multi-segment 3D tree trunk / bamboo culm (zero joint seams)."""
        n_pts = len(points)
        if n_pts < 2:
            return
        u0, v0, u1, v1, tw_m, th_m = region_uv_bounds(region)
        vecs = [Vector(p) for p in points]
        rings: List[List[Vector]] = []
        cum_len = [0.0]

        for i in range(n_pts):
            if i == 0:
                tangent = (vecs[1] - vecs[0]).normalized()
            elif i == n_pts - 1:
                tangent = (vecs[-1] - vecs[-2]).normalized()
                cum_len.append(cum_len[-1] + (vecs[-1] - vecs[-2]).length)
            else:
                tangent = (vecs[i + 1] - vecs[i - 1]).normalized()
                cum_len.append(cum_len[-1] + (vecs[i] - vecs[i - 1]).length)
            ref = Vector((1.0, 0.0, 0.0)) if abs(tangent.x) < 0.85 else Vector((0.0, 1.0, 0.0))
            y_dir = tangent.cross(ref).normalized()
            x_dir = y_dir.cross(tangent).normalized()
            if i == 0 and abs(tangent.z) > 0.98:
                x_dir, y_dir = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0))
            rings.append([vecs[i] + (x_dir * math.cos((s / sides) * math.tau) + y_dir * math.sin((s / sides) * math.tau)) * radii[i] for s in range(sides)])

        avg_r = sum(radii) / n_pts
        u_span = min(1.0, (math.tau * avg_r) / max(0.5, tw_m))
        for seg in range(n_pts - 1):
            r_a, r_b = rings[seg], rings[seg + 1]
            va = v0 + min(1.0, (cum_len[seg] % th_m) / th_m) * (v1 - v0)
            vb = min(v1, va + min(1.0, max(0.05, cum_len[seg + 1] - cum_len[seg]) / th_m) * (v1 - v0))
            for s in range(sides):
                sn = (s + 1) % sides
                su_a = u0 + (s / sides) * u_span * (u1 - u0)
                su_b = u0 + ((s + 1) / sides) * u_span * (u1 - u0)
                self._add_face_uv([r_a[s], r_a[sn], r_b[sn], r_b[s]], [(su_a, va), (su_b, va), (su_b, vb), (su_a, vb)])

        cu, cv = 0.5 * (u0 + u1), 0.5 * (v0 + v1)
        ru, rv = 0.45 * (u1 - u0), 0.45 * (v1 - v0)
        cap_uvs = [(cu + math.cos((s / sides) * math.tau) * ru, cv + math.sin((s / sides) * math.tau) * rv) for s in range(sides)]
        self._add_face_uv(list(reversed(rings[0])), cap_uvs)
        self._add_face_uv(rings[-1], cap_uvs)

    def add_curved_rustic_roof(
        self,
        cx: float,
        cy: float,
        z_eave: float,
        span_x: float,
        span_y: float,
        rise_z: float,
        roof_region: str = "roof_mossy_autumn_tiles",
        corner_lift: float = 0.24,
        slab_thick: float = 0.13,
        add_gable_walls: bool = True,
        gable_region: str = "wall_timber_weathered",
        gable_inset_x: float = 0.55,
        gable_inset_y: float = 0.58,
        add_rafters: bool = True,
        add_ridge: bool = True,
    ) -> None:
        """Curved mossy-slate Jiangnan mountain-village pitched gable roof (faithful to hut_north & hut_west)."""
        hx, hy = span_x * 0.5, span_y * 0.5
        nx, ny = 12, 5

        def roof_pt(ux: float, ty: float, side_sign: float) -> Vector:
            ax = abs(ux)
            flare = 0.08 * (ax ** 3.0) * ((1.0 - ty) ** 2.0)
            x = cx + ux * (hx + flare)
            y = cy + side_sign * (hy + flare) * (1.0 - ty)
            catenary = ty ** 1.32
            eave_up = corner_lift * (ax ** 3.0) * ((1.0 - ty) ** 2.2)
            ridge_up = corner_lift * 0.35 * (ax ** 3.5) * ty
            z = z_eave + rise_z * catenary + eave_up + ridge_up
            return Vector((x, y, z))

        u0, v0, u1, v1, tw_m, th_m = region_uv_bounds(roof_region)
        su0, sv0, su1, sv1, stw_m, sth_m = region_uv_bounds("roof_eave_soffit")
        ru0, rv0, ru1, rv1, _, _ = region_uv_bounds("roof_ridge_rustic")
        slope_len = math.hypot(hy, rise_z)
        u_span = min(1.0, span_x / tw_m)
        v_span = min(1.0, slope_len / th_m)

        slope_grids: Dict[int, List[List[Vector]]] = {}
        for side_sign in (-1, 1):
            t_grid, b_grid = [], []
            for iy in range(ny + 1):
                ty = iy / ny
                t_row, b_row = [], []
                for ix in range(nx + 1):
                    pt = roof_pt(-1.0 + 2.0 * (ix / nx), ty, side_sign)
                    t_row.append(pt)
                    b_row.append(Vector((pt.x, pt.y, pt.z - slab_thick)))
                t_grid.append(t_row)
                b_grid.append(b_row)
            slope_grids[side_sign] = t_grid

            for iy in range(ny):
                for ix in range(nx):
                    ca = u0 + (ix / nx) * u_span * (u1 - u0)
                    cb = u0 + ((ix + 1) / nx) * u_span * (u1 - u0)
                    va = v0 + (iy / ny) * v_span * (v1 - v0)
                    vb = v0 + ((iy + 1) / ny) * v_span * (v1 - v0)
                    p00, p10, p11, p01 = t_grid[iy][ix], t_grid[iy][ix + 1], t_grid[iy + 1][ix + 1], t_grid[iy + 1][ix]
                    b00, b10, b11, b01 = b_grid[iy][ix], b_grid[iy][ix + 1], b_grid[iy + 1][ix + 1], b_grid[iy + 1][ix]
                    sca = su0 + (ix / nx) * min(1.0, span_x / stw_m) * (su1 - su0)
                    scb = su0 + ((ix + 1) / nx) * min(1.0, span_x / stw_m) * (su1 - su0)
                    sva = sv0 + (iy / ny) * min(1.0, slope_len / sth_m) * (sv1 - sv0)
                    svb = sv0 + ((iy + 1) / ny) * min(1.0, slope_len / sth_m) * (sv1 - sv0)
                    if side_sign == -1:
                        self._add_face_uv([p00, p10, p11, p01], [(ca, va), (cb, va), (cb, vb), (ca, vb)])
                        self._add_face_uv([b01, b11, b10, b00], [(sca, svb), (scb, svb), (scb, sva), (sca, sva)])
                    else:
                        self._add_face_uv([p10, p00, p01, p11], [(ca, va), (cb, va), (cb, vb), (ca, vb)])
                        self._add_face_uv([b00, b10, b11, b01], [(scb, sva), (sca, sva), (sca, svb), (scb, svb)])

            # Front/back scalloped drip-tile lip
            wv0, wv1 = sv0, sv0 + (26.0 / 256.0) * (sv1 - sv0)
            for ix in range(nx):
                p0, p1, p2, p3 = b_grid[0][ix], b_grid[0][ix + 1], t_grid[0][ix + 1], t_grid[0][ix]
                wu0 = su0 + (ix / nx) * min(1.0, span_x / stw_m) * (su1 - su0)
                wu1 = su0 + ((ix + 1) / nx) * min(1.0, span_x / stw_m) * (su1 - su0)
                if side_sign == -1:
                    self._add_face_uv([p0, p1, p2, p3], [(wu0, wv0), (wu1, wv0), (wu1, wv1), (wu0, wv1)])
                else:
                    self._add_face_uv([p1, p0, p3, p2], [(wu0, wv0), (wu1, wv0), (wu1, wv1), (wu0, wv1)])

            # Side weathered wooden bargeboard fascia edges
            bv0, bv1 = rv0, rv0 + 0.34 * (rv1 - rv0)
            for end_ix, is_right in ((0, False), (nx, True)):
                for iy in range(ny):
                    b0, b1, t1, t0 = b_grid[iy][end_ix], b_grid[iy + 1][end_ix], t_grid[iy + 1][end_ix], t_grid[iy][end_ix]
                    bu0 = ru0 + (iy / ny) * 0.5 * (ru1 - ru0)
                    bu1 = ru0 + ((iy + 1) / ny) * 0.5 * (ru1 - ru0)
                    if (is_right and side_sign == -1) or (not is_right and side_sign == 1):
                        self._add_face_uv([b0, b1, t1, t0], [(bu0, bv0), (bu1, bv0), (bu1, bv1), (bu0, bv1)])
                    else:
                        self._add_face_uv([b1, b0, t0, t1], [(bu0, bv0), (bu1, bv0), (bu1, bv1), (bu0, bv1)])

        if add_gable_walls:
            gw_hx = max(0.4, hx - gable_inset_x)
            gw_hy = max(0.4, hy - gable_inset_y)
            z_base = z_eave + 0.04
            z_peak = z_eave + rise_z - 0.06
            for x_sign in (-1, 1):
                gx_out = cx + x_sign * gw_hx
                gx_in = gx_out - x_sign * 0.22
                pf, pb, ptop = (gx_out, cy - gw_hy, z_base), (gx_out, cy + gw_hy, z_base), (gx_out, cy, z_peak)
                if x_sign == 1:
                    self.add_tri(pf, pb, ptop, gable_region)
                    self.add_tri((gx_in, cy + gw_hy, z_base), (gx_in, cy - gw_hy, z_base), (gx_in, cy, z_peak), gable_region)
                else:
                    self.add_tri(pb, pf, ptop, gable_region)
                    self.add_tri((gx_in, cy - gw_hy, z_base), (gx_in, cy + gw_hy, z_base), (gx_in, cy, z_peak), gable_region)
                # Rustic timber collar tie-beam & king-post on gable face (exact hut_north / hut_west carpentry!)
                self.add_box(gx_out + x_sign * 0.03, cy, z_base, 0.08, gw_hy * 2.0, 0.13, "timber_walnut_aged")
                self.add_box(gx_out + x_sign * 0.03, cy, z_base + (z_peak - z_base) * 0.48, 0.08, gw_hy * 1.04, 0.11, "timber_walnut_aged")
                self.add_box(gx_out + x_sign * 0.03, cy, z_base, 0.08, 0.13, z_peak - z_base, "timber_walnut_aged")

        if add_rafters:
            n_raf = max(5, int(span_x / 0.82))
            for i in range(n_raf):
                rx = cx - (hx - 0.30) + (i / max(1, n_raf - 1)) * (span_x - 0.60)
                for side_sign in (-1, 1):
                    ry_out = cy + side_sign * (hy - 0.05)
                    ry_in = cy + side_sign * max(0.3, hy - 0.85)
                    self.add_box(rx, 0.5 * (ry_out + ry_in), z_eave - 0.16, 0.08, abs(ry_out - ry_in), 0.09, "timber_walnut_aged")

        if add_ridge:
            z_ridge = z_eave + rise_z - 0.04
            self.add_box(cx, cy, z_ridge, span_x + 0.08, 0.24, 0.24, "roof_ridge_rustic", fit_v=True, sub_uv=(0.0, 0.36, 1.0, 1.0))
            # Modest rustic upturned slate end caps (matching hut_north & hut_west — NOT palace dragon horns!)
            for x_sign in (-1, 1):
                fx = cx + x_sign * (hx + 0.02)
                self.add_cylinder((fx, cy, z_ridge + 0.14), (fx + x_sign * 0.18, cy, z_ridge + 0.36), 0.10, 0.045, 6, "roof_ridge_rustic")
            for side_sign in (-1, 1):
                grid = slope_grids[side_sign]
                for end_ix in (0, nx):
                    for iy in range(ny):
                        qa, qb = grid[iy][end_ix], grid[iy + 1][end_ix]
                        self.add_cylinder((qa.x, qa.y, qa.z + 0.04), (qb.x, qb.y, qb.z + 0.04), 0.068, 0.062, 6, "roof_ridge_rustic")

    def add_earthenware_jar(self, cx: float, cy: float, z0: float, scale: float = 1.0) -> None:
        """Chunky 3D glazed village wine jar bound with hemp rope & crimson cloth seal (hut_north.png!)."""
        h = 0.58 * scale
        pts = [(cx, cy, z0), (cx, cy, z0 + h * 0.45), (cx, cy, z0 + h * 0.82), (cx, cy, z0 + h)]
        rads = [0.16 * scale, 0.25 * scale, 0.18 * scale, 0.13 * scale]
        for i in range(len(pts) - 1):
            self.add_cylinder(pts[i], pts[i + 1], rads[i], rads[i + 1], 8, "terracotta_and_cloth", cap_ends=(i == 0 or i == 2), sub_uv=(0.0, 0.0, 0.48, 0.82))
        # Red cloth top jar seal
        self.add_cylinder((cx, cy, z0 + h * 0.88), (cx, cy, z0 + h * 1.03), 0.145 * scale, 0.125 * scale, 8, "terracotta_and_cloth", sub_uv=(0.0, 0.86, 0.48, 1.0))

    def add_foliage_dome(
        self,
        cx: float,
        cy: float,
        cz: float,
        radius_xy: float,
        dome_h: float,
        region: str,
        yaw_rad: float = 0.0,
        tilt_x: float = 0.0,
        tilt_y: float = 0.0,
    ) -> None:
        u0, v0, u1, v1, _, _ = region_uv_bounds(region, pad_px=2.0)
        rot = Matrix.Rotation(yaw_rad, 3, "Z") @ Matrix.Rotation(tilt_x, 3, "X") @ Matrix.Rotation(tilt_y, 3, "Y")
        center = Vector((cx, cy, cz))
        grid: List[List[Vector]] = []
        for iy in range(3):
            ny = -1.0 + iy
            row = []
            for ix in range(3):
                nx = -1.0 + ix
                r2 = min(1.0, 0.5 * (nx * nx + ny * ny))
                row.append(center + rot @ Vector((nx * radius_xy, ny * radius_xy, (1.0 - r2) * dome_h)))
            grid.append(row)
        for iy in range(2):
            for ix in range(2):
                su0, su1 = u0 + ix * 0.5 * (u1 - u0), u0 + (ix + 1) * 0.5 * (u1 - u0)
                sv0, sv1 = v0 + iy * 0.5 * (v1 - v0), v0 + (iy + 1) * 0.5 * (v1 - v0)
                self._add_face_uv([grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]], [(su0, sv0), (su1, sv0), (su1, sv1), (su0, sv1)], MAT_FOLIAGE)

    def add_foliage_card(
        self,
        cx: float,
        cy: float,
        cz: float,
        width: float,
        height: float,
        region: str,
        yaw_rad: float = 0.0,
        pitch_rad: float = 0.0,
        bend_depth: float = 0.22,
    ) -> None:
        u0, v0, u1, v1, _, _ = region_uv_bounds(region, pad_px=2.0)
        rot = Matrix.Rotation(yaw_rad, 3, "Z") @ Matrix.Rotation(pitch_rad, 3, "X")
        center = Vector((cx, cy, cz))
        hw, hh = width * 0.5, height * 0.5
        grid: List[List[Vector]] = []
        for iy in range(3):
            vy = -1.0 + iy
            row = []
            for ix in range(3):
                vx = -1.0 + ix
                row.append(center + rot @ Vector((vx * hw, bend_depth * (1.0 - 0.5 * (vx * vx + vy * vy)), vy * hh)))
            grid.append(row)
        for iy in range(2):
            for ix in range(2):
                su0, su1 = u0 + ix * 0.5 * (u1 - u0), u0 + (ix + 1) * 0.5 * (u1 - u0)
                sv0, sv1 = v0 + iy * 0.5 * (v1 - v0), v0 + (iy + 1) * 0.5 * (v1 - v0)
                self._add_face_uv([grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]], [(su0, sv0), (su1, sv0), (su1, sv1), (su0, sv1)], MAT_FOLIAGE)

    def add_organic_rock_mass(
        self,
        cx: float,
        cy: float,
        rx: float,
        ry: float,
        height: float,
        n_az: int,
        n_el: int,
        seed: int,
        rock_region: str = "cliff_limestone_organic",
        crown_region: str = "cliff_moss_crown",
        ridge_elongation: float = 0.0,
        crag_sharpness: float = 1.0,
        uv_density_scale: float = 1.6,
    ) -> None:
        """Sculpt an authentic organic, tapered, craggy mountain limestone ridge/crag/boulder
        using multi-octave displaced spherical/ridge coordinates & triplanar 32 px/m UVs.
        ZERO boxy 90-degree vertical walls, ZERO Minecraft cubes!
        """

        def rock_disp(ang: float, elev: float) -> Tuple[float, float, float]:
            # Multi-frequency deterministic geological facet ripples
            s1 = math.sin(ang * 3.0 + seed * 1.3 + elev * 2.2)
            s2 = math.cos(ang * 5.0 - seed * 2.1 + elev * 3.7)
            s3 = math.sin(ang * 7.0 + seed * 0.7 - elev * 4.5)
            # Subtle stepped geological rock terrace ledges along elevation
            ledge = 0.06 * math.sin(elev * math.pi * 4.0 + seed)
            r_mod = 1.0 + (0.14 * s1 + 0.08 * s2 + 0.05 * s3) * crag_sharpness + ledge
            z_mod = 1.0 + (0.10 * s1 - 0.07 * s2 + 0.04 * s3) * crag_sharpness
            return r_mod, z_mod, ledge

        rings: List[List[Vector]] = []
        for ie in range(n_el + 1):
            t = ie / float(n_el)  # 0 at ground z=0 -> 1 at undulating ridge crest
            # Tapered mountain profile: steep rocky lower skirt, irregular stepped shoulders, organic tapered ridge crest!
            if t == 0.0:
                rad_profile = 1.0
                z_base = 0.0
            else:
                rad_profile = math.cos(t * math.pi * 0.485) ** 0.78
                z_base = height * (math.sin(t * math.pi * 0.5) ** 0.88)

            ring: List[Vector] = []
            for ia in range(n_az):
                ang = (ia / float(n_az)) * math.tau
                r_mod, z_mod, _ = rock_disp(ang, t)
                ca, sa = math.cos(ang), math.sin(ang)
                # Optional twin/undulating ridge crest modulation along X
                ridge_h = 1.0
                if ridge_elongation > 0.0:
                    ridge_h = 1.0 - ridge_elongation * (0.28 * (ca * ca) + 0.16 * math.sin(ca * 3.6 + seed))
                # Slight organic front/back asymmetry so silhouette feels hand-sculpted
                asym = 1.0 + 0.10 * math.sin(ang * 2.0 + seed * 0.9) * (1.0 - 0.3 * t)
                px = cx + ca * rx * rad_profile * r_mod * asym
                py = cy + sa * ry * rad_profile * r_mod * (1.0 - 0.08 * sa)
                pz = 0.0 if ie == 0 else max(0.04, z_base * z_mod * ridge_h)
                ring.append(Vector((px, py, pz)))
            rings.append(ring)

        # Peak crown center vertex (undulating crest)
        top_avg_z = sum(p.z for p in rings[-1]) / len(rings[-1]) + height * 0.04
        peak = Vector((cx + 0.08 * rx * math.sin(seed), cy + 0.05 * ry * math.cos(seed), top_avg_z))

        # Helper for distortion-free triplanar 32 px/m UV projection onto rock/crown atlas regions!
        def map_face_triplanar(pts: List[Vector]) -> None:
            e1 = pts[1] - pts[0]
            e2 = pts[2] - pts[0]
            normal = e1.cross(e2)
            if normal.length < 1e-6:
                return
            normal.normalize()
            use_crown = normal.z > 0.56
            reg = crown_region if use_crown else rock_region
            u0, v0, u1, v1, tw_m, th_m = region_uv_bounds(reg, pad_px=2.0)

            # Project vertices onto dominant axis plane
            if abs(normal.z) >= max(abs(normal.x), abs(normal.y)):
                coords = [(p.x, p.y) for p in pts]
            elif abs(normal.y) >= abs(normal.x):
                coords = [(p.x, p.z) for p in pts]
            else:
                coords = [(p.y, p.z) for p in pts]

            min_u = min(c[0] for c in coords)
            min_v = min(c[1] for c in coords)
            # Offset deterministically per face centroid so neighboring faces span the whole texture seamlessly!
            fc = sum(pts, Vector((0, 0, 0))) / len(pts)
            u_off = ((fc.x * 0.37 + fc.y * 0.23) % 0.65)
            v_off = ((fc.z * 0.28 + fc.y * 0.17) % 0.55) if not use_crown else ((fc.y * 0.31) % 0.55)

            uvs: List[Tuple[float, float]] = []
            for cu, cv in coords:
                lu = u_off + ((cu - min_u) * uv_density_scale) / max(0.5, tw_m)
                lv = v_off + ((cv - min_v) * uv_density_scale) / max(0.5, th_m)
                lu = max(0.0, min(0.98, lu))
                lv = max(0.0, min(0.98, lv))
                uvs.append((u0 + lu * (u1 - u0), v0 + lv * (v1 - v0)))
            self._add_face_uv(pts, uvs, MAT_OPAQUE)

        # Stitch side rings into crisp faceted triangles
        for ie in range(n_el):
            r0, r1 = rings[ie], rings[ie + 1]
            for ia in range(n_az):
                ib = (ia + 1) % n_az
                map_face_triplanar([r0[ia], r0[ib], r1[ib]])
                map_face_triplanar([r0[ia], r1[ib], r1[ia]])

        # Cap top ridge crown & bottom ground seal
        top_ring = rings[-1]
        bot_ring = rings[0]
        bot_center = Vector((cx, cy, 0.0))
        for ia in range(n_az):
            ib = (ia + 1) % n_az
            map_face_triplanar([top_ring[ia], top_ring[ib], peak])
            map_face_triplanar([bot_ring[ib], bot_ring[ia], bot_center])

    def build_objects(
        self,
        mat_opaque: bpy.types.Material,
        mat_foliage: bpy.types.Material,
        is_tree: bool = False,
    ) -> List[bpy.types.Object]:
        bmesh.ops.dissolve_degenerate(self.bm, dist=1e-4, edges=self.bm.edges[:])
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces[:])
        self.bm.normal_update()

        opaque_faces = [f for f in self.bm.faces if f.material_index == MAT_OPAQUE]
        foliage_faces = [f for f in self.bm.faces if f.material_index == MAT_FOLIAGE]
        objs: List[bpy.types.Object] = []

        def emit_subset(sub_name: str, faces: Sequence[bmesh.types.BMFace], mat: bpy.types.Material) -> None:
            if not faces:
                return
            sub_bm = bmesh.new()
            sub_uv = sub_bm.loops.layers.uv.new("UVMap")
            for face in faces:
                verts = [sub_bm.verts.new(v.co.copy()) for v in face.verts]
                try:
                    nf = sub_bm.faces.new(verts)
                except ValueError:
                    continue
                nf.material_index = 0
                nf.smooth = False
                for src_loop, dst_loop in zip(face.loops, nf.loops):
                    dst_loop[sub_uv].uv = src_loop[self.uv_layer].uv.copy()
            sub_bm.normal_update()
            mesh = bpy.data.meshes.new(sub_name)
            sub_bm.to_mesh(mesh)
            sub_bm.free()
            mesh.materials.append(mat)
            obj = bpy.data.objects.new(sub_name, mesh)
            bpy.context.scene.collection.objects.link(obj)
            objs.append(obj)

        if foliage_faces:
            opaque_name = f"{self.name}_trunk" if is_tree else f"{self.name}_arch"
            foliage_name = f"{self.name}_foliage"
            emit_subset(opaque_name, opaque_faces, mat_opaque)
            emit_subset(foliage_name, foliage_faces, mat_foliage)
        else:
            emit_subset(self.name, opaque_faces, mat_opaque)

        self.bm.free()
        return objs


# ---------------------------------------------------------------------------
# 1. LODGE NORTH 3D (~10.5m W x 7.0m D x 7.0m H) -- 1:1 faithful to hut_north.png!
# ---------------------------------------------------------------------------
def build_lodge_north_3d() -> KitMeshBuilder:
    b = KitMeshBuilder("lodge_north_3d")

    # 1. Low rustic fieldstone foundation sill (9.0m W x 5.2m D x 0.34m H) + low wooden entry steps
    sill_w, sill_d, sill_h = 9.0, 5.2, 0.34
    sill_cy = 0.25
    b.add_box(0.0, sill_cy, 0.0, sill_w, sill_d, sill_h, "stone_foundation_rustic", top_region="porch_wood_deck")
    y_sfront = sill_cy - sill_d * 0.5  # -2.35
    # Low 2-step rustic wooden porch stairs at front center (-Y)
    b.add_box(0.0, y_sfront - 0.24, 0.0, 2.5, 0.48, sill_h * 0.65, "timber_cedar_rustic")
    b.add_box(0.0, y_sfront - 0.56, 0.0, 2.5, 0.36, sill_h * 0.34, "timber_cedar_rustic")

    # 2. Main Ground Floor — 4 COMPLETE Weathered Timber Walls (8.4m W x 4.4m D, z=0.34..3.04)
    hall_w, hall_d = 8.4, 4.4
    hall_cy = 0.45
    z0 = sill_h
    wall_h = 2.70
    z_top = z0 + wall_h  # 3.04
    y_fw = hall_cy - hall_d * 0.5  # -1.75
    y_bw = hall_cy + hall_d * 0.5  # +2.65

    b.add_box(0.0, hall_cy, z0, hall_w, hall_d, wall_h, "wall_timber_weathered", top_region="timber_walnut_aged", fit_v=True)

    # Stout rustic hewn cedar structural corner & bay posts on all 4 walls
    for cx_p in (-hall_w * 0.5, -1.7, 1.7, hall_w * 0.5):
        for cy_p in (y_fw, y_bw):
            b.add_box(cx_p, cy_p, z0, 0.22, 0.22, wall_h, "timber_walnut_aged")
    for cx_s in (-hall_w * 0.5, hall_w * 0.5):
        b.add_box(cx_s, hall_cy, z0, 0.20, 0.20, wall_h, "timber_walnut_aged")

    # Rustic double wooden lodge entrance doors with twin crimson duilian couplets!
    b.add_panel_relief(0.0, y_fw - 0.05, z0 + 0.02, 2.05, 0.14, 2.12, "-Y", "door_lodge_rustic")

    # Vertical wooden-bar glowing windows on front, sides, AND back wall (360-deg detail!)
    for wx in (-2.95, 2.95):
        b.add_panel_relief(wx, y_fw - 0.05, z0 + 0.82, 1.65, 0.12, 1.32, "-Y", "window_bars_lit")
        b.add_panel_relief(wx, y_bw + 0.05, z0 + 0.82, 1.65, 0.12, 1.32, "+Y", "window_bars_lit")
    b.add_panel_relief(0.0, y_bw + 0.05, z0 + 0.82, 1.75, 0.12, 1.32, "+Y", "window_bars_lit")
    b.add_panel_relief(-hall_w * 0.5 - 0.05, hall_cy, z0 + 0.82, 1.60, 0.12, 1.28, "-X", "window_bars_lit")
    b.add_panel_relief(hall_w * 0.5 + 0.05, hall_cy, z0 + 0.82, 1.60, 0.12, 1.28, "+X", "window_bars_lit")

    # 3. Signature Sloped Woven-Bamboo/Thatch Front Porch Awning (exact homage to hut_north.png!)
    aw_w = 3.45
    y_aw_back = y_fw - 0.02        # -1.77
    y_aw_front = y_sfront - 0.88   # -3.23 (projects nicely over front steps within 7.0m D!)
    z_aw_back = z_top - 0.06       # 2.98
    z_aw_front = z0 + 1.94         # 2.28
    aw_t = 0.09
    # Two rustic round cedar porch posts supporting front awning
    for px in (-1.52, 1.52):
        b.add_cylinder((px, y_aw_front + 0.18, 0.0), (px, y_aw_front + 0.18, z_aw_front + 0.04), 0.095, 0.085, 7, "timber_cedar_rustic")
        b.add_cylinder((px, y_aw_front + 0.18, z_aw_front - 0.06), (px, y_aw_back, z_aw_back - 0.08), 0.06, 0.06, 6, "timber_walnut_aged")
    b.add_cylinder((-1.62, y_aw_front + 0.18, z_aw_front - 0.05), (1.62, y_aw_front + 0.18, z_aw_front - 0.05), 0.065, 0.065, 6, "timber_walnut_aged")
    # Sloped woven bamboo/thatch canopy mat (solid slab with top & underside)
    x0a, x1a = -aw_w * 0.5, aw_w * 0.5
    b.add_quad_fit((x0a, y_aw_front, z_aw_front), (x1a, y_aw_front, z_aw_front), (x1a, y_aw_back, z_aw_back), (x0a, y_aw_back, z_aw_back), "awning_bamboo_thatch")
    b.add_quad_tiled((x0a, y_aw_back, z_aw_back - aw_t), (x1a, y_aw_back, z_aw_back - aw_t), (x1a, y_aw_front, z_aw_front - aw_t), (x0a, y_aw_front, z_aw_front - aw_t), "roof_eave_soffit")
    b.add_quad_tiled((x0a, y_aw_front, z_aw_front - aw_t), (x1a, y_aw_front, z_aw_front - aw_t), (x1a, y_aw_front, z_aw_front), (x0a, y_aw_front, z_aw_front), "timber_cedar_rustic")

    # 4. Porch Storytelling Props tucked tightly inside lodge footprint (wine jars + drying rack!)
    # 3 stacked glazed earthenware wine jars tucked beside right porch corner
    b.add_earthenware_jar(3.92, y_sfront - 0.22, 0.0, scale=0.95)
    b.add_earthenware_jar(4.42, y_sfront - 0.28, 0.0, scale=0.88)
    b.add_earthenware_jar(4.16, y_sfront - 0.24, 0.52, scale=0.82)
    # Compact rustic wooden drying rack with red & sage cloth tucked along left porch edge
    rx_l, rx_r, ry_rack = -4.25, -2.55, y_sfront - 0.42
    for rx_end in (rx_l, rx_r):
        b.add_cylinder((rx_end, ry_rack - 0.20, 0.015), (rx_end, ry_rack, 1.08), 0.032, 0.028, 5, "timber_walnut_aged")
        b.add_cylinder((rx_end, ry_rack + 0.20, 0.015), (rx_end, ry_rack, 1.08), 0.032, 0.028, 5, "timber_walnut_aged")
    b.add_cylinder((rx_l - 0.10, ry_rack, 1.04), (rx_r + 0.10, ry_rack, 1.04), 0.032, 0.032, 6, "timber_cedar_rustic")
    # Draped crimson & sage cloth towels on rack (solid thin 3D panels)
    b.add_box(-3.75, ry_rack, 0.34, 0.52, 0.06, 0.70, "terracotta_and_cloth", sub_uv=(0.52, 0.52, 0.98, 0.98), fit_u=True, fit_v=True)
    b.add_box(-3.00, ry_rack, 0.44, 0.42, 0.06, 0.60, "terracotta_and_cloth", sub_uv=(0.52, 0.02, 0.98, 0.48), fit_u=True, fit_v=True)

    # 5. Main Lower Curved Mossy-Slate Roof with Rich Golden Autumn Leaves (~10.4m W x 6.5m D)
    b.add_curved_rustic_roof(
        cx=0.0,
        cy=hall_cy,
        z_eave=z_top - 0.18,  # 2.86m
        span_x=10.30,
        span_y=6.35,
        rise_z=1.78,          # Ridge at 4.64m
        roof_region="roof_mossy_autumn_tiles",
        corner_lift=0.22,
        slab_thick=0.13,
        add_gable_walls=True,
        gable_region="wall_timber_weathered",
        gable_inset_x=0.85,
        gable_inset_y=0.90,
        add_rafters=True,
        add_ridge=True,
    )

    # 6. Upper 2nd-Tier Rustic Clerestory Pavilion rising from main roof (faithful to hut_north.png!)
    u_w, u_d = 5.1, 3.1
    u_cx = -0.35  # Subtle charming asymmetry echoing hut_north.png!
    z_u0 = 4.25
    u_h = 1.15
    b.add_box(u_cx, hall_cy, z_u0, u_w, u_d, u_h, "wall_timber_weathered", top_region="timber_walnut_aged", fit_v=True)
    for ux in (u_cx - u_w * 0.5, u_cx, u_cx + u_w * 0.5):
        for uy in (hall_cy - u_d * 0.5, hall_cy + u_d * 0.5):
            b.add_box(ux, uy, z_u0, 0.18, 0.18, u_h, "timber_walnut_aged")
    for wx_off in (-1.22, 1.22):
        b.add_panel_relief(u_cx + wx_off, hall_cy - u_d * 0.5 - 0.04, z_u0 + 0.16, 1.55, 0.10, 0.80, "-Y", "window_clerestory_lit")
        b.add_panel_relief(u_cx + wx_off, hall_cy + u_d * 0.5 + 0.04, z_u0 + 0.16, 1.55, 0.10, 0.80, "+Y", "window_clerestory_lit")

    # 7. Upper Main Curved Mossy-Slate Pitched Roof with Autumn Leaves (peaking right at ~7.0m H!)
    b.add_curved_rustic_roof(
        cx=u_cx,
        cy=hall_cy,
        z_eave=z_u0 + u_h - 0.12,  # 5.28m
        span_x=6.65,
        span_y=4.45,
        rise_z=1.38,               # Ridge at 6.66m, rustic upturned tips at ~7.02m!
        roof_region="roof_mossy_autumn_tiles",
        corner_lift=0.22,
        slab_thick=0.13,
        add_gable_walls=True,
        gable_region="wall_timber_weathered",
        gable_inset_x=0.72,
        gable_inset_y=0.65,
        add_rafters=True,
        add_ridge=True,
    )
    return b


# ---------------------------------------------------------------------------
# 2. COTTAGE WEST 3D (~8.4m W x 5.8m D x 5.3m H) -- 1:1 faithful to hut_west.png!
# ---------------------------------------------------------------------------
def build_cottage_west_3d() -> KitMeshBuilder:
    b = KitMeshBuilder("cottage_west_3d")

    # 1. Low rustic fieldstone foundation sill (7.2m W x 4.4m D x 0.30m H) + doorstep
    sill_w, sill_d, sill_h = 7.2, 4.4, 0.30
    b.add_box(0.0, 0.10, 0.0, sill_w, sill_d, sill_h, "stone_foundation_rustic", top_region="porch_wood_deck")
    b.add_box(0.0, -2.26, 0.0, 1.85, 0.42, sill_h * 0.60, "timber_cedar_rustic")

    # 2. Main 4-Wall Weathered Timber Workshop Cottage (6.6m W x 3.8m D, z=0.30..2.90)
    hall_w, hall_d = 6.6, 3.8
    hall_cy = 0.25
    z0 = sill_h
    wall_h = 2.60
    z_top = z0 + wall_h  # 2.90
    y_fw = hall_cy - hall_d * 0.5  # -1.65
    y_bw = hall_cy + hall_d * 0.5  # +2.15

    b.add_box(0.0, hall_cy, z0, hall_w, hall_d, wall_h, "wall_timber_weathered", top_region="timber_walnut_aged", fit_v=True)
    # Subtle warm weathered plaster dado trim band along bottom of walls
    b.add_box(0.0, hall_cy, z0, hall_w + 0.04, hall_d + 0.04, 0.44, "wall_timber_plaster_trim", fit_v=True)

    # Rustic timber posts on all 4 walls
    for cx_p in (-hall_w * 0.5, -1.65, 1.65, hall_w * 0.5):
        for cy_p in (y_fw, y_bw):
            b.add_box(cx_p, cy_p, z0, 0.20, 0.20, wall_h, "timber_walnut_aged")
    for cx_s in (-hall_w * 0.5, hall_w * 0.5):
        b.add_box(cx_s, hall_cy, z0, 0.20, 0.20, wall_h, "timber_walnut_aged")

    # Front workshop door + vertical-bar glowing windows on front, sides, AND back!
    b.add_panel_relief(0.0, y_fw - 0.05, z0 + 0.02, 1.68, 0.12, 2.02, "-Y", "door_cottage_wood")
    b.add_panel_relief(-2.10, y_fw - 0.05, z0 + 0.78, 1.48, 0.12, 1.24, "-Y", "window_bars_lit")
    b.add_panel_relief(2.10, y_fw - 0.05, z0 + 0.78, 1.48, 0.12, 1.24, "-Y", "window_bars_lit")
    b.add_panel_relief(-1.80, y_bw + 0.05, z0 + 0.78, 1.50, 0.12, 1.24, "+Y", "window_bars_lit")
    b.add_panel_relief(1.80, y_bw + 0.05, z0 + 0.78, 1.50, 0.12, 1.24, "+Y", "window_bars_lit")
    b.add_panel_relief(-hall_w * 0.5 - 0.05, hall_cy, z0 + 0.78, 1.50, 0.12, 1.24, "-X", "window_bars_lit")
    b.add_panel_relief(hall_w * 0.5 + 0.05, hall_cy, z0 + 0.78, 1.50, 0.12, 1.24, "+X", "window_bars_lit")

    # Tucked multi-tier wooden drying shelf rack on front-right apron (echoing hut_west.png!)
    sx_c, sy_c = 2.65, y_fw - 0.42
    for dx in (-0.52, 0.52):
        for dy in (-0.22, 0.22):
            b.add_box(sx_c + dx, sy_c + dy, 0.0, 0.07, 0.07, 1.82, "timber_walnut_aged")
    for sz in (0.45, 0.92, 1.38, 1.78):
        b.add_box(sx_c, sy_c, sz, 1.12, 0.52, 0.06, "timber_cedar_rustic")

    # Compact front porch canopy eaves & posts over entry
    for px in (-1.35, 1.35):
        b.add_cylinder((px, y_fw - 0.65, z0), (px, y_fw - 0.65, z_top - 0.36), 0.08, 0.075, 6, "timber_walnut_aged")
    b.add_box(0.0, y_fw - 0.42, z_top - 0.36, 3.10, 0.78, 0.12, "timber_cedar_rustic", top_region="roof_slate_weathered")

    # 3. Steeply Pitched Curved Mossy-Slate Roof with Rich Autumn Leaves (~8.35m W x 5.75m D, peak ~5.3m H!)
    b.add_curved_rustic_roof(
        cx=0.0,
        cy=hall_cy,
        z_eave=z_top - 0.20,  # 2.70m
        span_x=8.25,
        span_y=5.65,
        rise_z=2.24,          # Steep authentic hut_west gable peaking right at ~5.3m!
        roof_region="roof_mossy_autumn_tiles",
        corner_lift=0.20,
        slab_thick=0.13,
        add_gable_walls=True,
        gable_region="wall_timber_weathered",
        gable_inset_x=0.78,
        gable_inset_y=0.88,
        add_rafters=True,
        add_ridge=True,
    )
    return b


# ---------------------------------------------------------------------------
# 3. WOODPILE SHED 3D (~4.8m W x 2.8m D x 2.5m H) -- 1:1 faithful to shed_sw_woodpile.png!
# ---------------------------------------------------------------------------
def build_woodpile_shed_3d() -> KitMeshBuilder:
    b = KitMeshBuilder("woodpile_shed_3d")

    # Rustic rough-hewn vertical timber corner & bay posts (open front -Y!)
    h_front, h_back = 2.25, 1.68
    x_p = 1.98
    y_f, y_b = -0.95, 0.95

    for px in (-x_p, -0.66, 0.66, x_p):
        b.add_box(px, y_b, 0.0, 0.14, 0.14, h_back, "timber_walnut_aged")
    for px in (-x_p, x_p):
        b.add_box(px, y_f, 0.0, 0.15, 0.15, h_front, "timber_walnut_aged")

    # Top horizontal front & back purlins + sloped side rafters
    b.add_box(0.0, y_f, h_front - 0.14, x_p * 2.0 + 0.26, 0.14, 0.14, "timber_walnut_aged")
    b.add_box(0.0, y_b, h_back - 0.14, x_p * 2.0 + 0.26, 0.14, 0.14, "timber_walnut_aged")

    # Rustic weathered vertical plank back & side walls (open front!)
    b.add_box(0.0, y_b + 0.05, 0.0, x_p * 2.0 + 0.16, 0.10, h_back, "wall_timber_weathered", fit_v=True)
    for sx in (-x_p - 0.05, x_p + 0.05):
        b.add_box(sx, 0.0, 0.0, 0.10, y_b - y_f + 0.10, h_back, "wall_timber_weathered", fit_v=True)

    # Sloped Rough-Plank Weathered Wooden Shed Roof (4.8m W x 2.8m D, matching shed_sw_woodpile.png!)
    rw, rd = 4.76, 2.78
    z_rf, z_rb = 2.48, 1.72
    thick = 0.11
    x0, x1 = -rw * 0.5, rw * 0.5
    y0, y1 = -rd * 0.5, rd * 0.5
    b.add_quad_tiled((x0, y0, z_rf), (x1, y0, z_rf), (x1, y1, z_rb), (x0, y1, z_rb), "roof_rough_planks", fit_v=True)
    b.add_quad_tiled((x0, y1, z_rb - thick), (x1, y1, z_rb - thick), (x1, y0, z_rf - thick), (x0, y0, z_rf - thick), "timber_walnut_aged")
    b.add_quad_tiled((x0, y0, z_rf - thick), (x1, y0, z_rf - thick), (x1, y0, z_rf), (x0, y0, z_rf), "timber_cedar_rustic")
    b.add_quad_tiled((x1, y1, z_rb - thick), (x0, y1, z_rb - thick), (x0, y1, z_rb), (x1, y1, z_rb), "timber_walnut_aged")
    b.add_quad_tiled((x1, y0, z_rf - thick), (x1, y1, z_rb - thick), (x1, y1, z_rb), (x1, y0, z_rf), "timber_walnut_aged")
    b.add_quad_tiled((x0, y1, z_rb - thick), (x0, y0, z_rf - thick), (x0, y0, z_rf), (x0, y1, z_rb), "timber_walnut_aged")
    # Horizontal cross-battens nailing rough planks together across roof (exact shed_sw_woodpile.png detail!)
    for t_bat in (0.20, 0.78):
        by = y0 + t_bat * (y1 - y0)
        bz = z_rf + t_bat * (z_rb - z_rf)
        b.add_box(0.0, by, bz, rw + 0.04, 0.12, 0.06, "timber_cedar_rustic")

    # Horizontal Stacked Mossy Felled Tree Logs inside shed (matching shed_sw_woodpile.png!)
    log_layers = [
        # (z, y, x0, x1, radius)
        (0.16, 0.25, -1.82, 0.02, 0.155),
        (0.16, 0.25, 0.08, 1.78, 0.150),
        (0.44, 0.28, -1.78, -0.02, 0.145),
        (0.44, 0.28, 0.06, 1.72, 0.142),
        (0.71, 0.30, -1.68, -0.06, 0.135),
        (0.71, 0.30, 0.08, 1.62, 0.135),
        (0.96, 0.32, -1.52, -0.10, 0.125),
        (0.96, 0.32, 0.12, 1.48, 0.125),
        # Front lower tier logs
        (0.15, -0.32, -1.45, 0.55, 0.145),
        (0.42, -0.30, -1.38, 0.48, 0.138),
        (0.67, -0.28, -1.25, 0.36, 0.128),
    ]
    for lz, ly, lx0, lx1, lr in log_layers:
        b.add_cylinder((lx0, ly, lz), (lx1, ly, lz), lr, lr * 0.96, 7, "mossy_log_bark", cap_region="woodpile_log_ends")
    # Vertical holding stakes in front of stacked logs
    for sx_st in (-1.30, 0.32, 1.55):
        b.add_cylinder((sx_st, -0.52, 0.0), (sx_st, -0.52, 0.92), 0.038, 0.034, 5, "timber_walnut_aged")
    # Chunky 3D chopping stump tucked at right front corner
    b.add_cylinder((1.42, -0.45, 0.0), (1.42, -0.45, 0.52), 0.25, 0.23, 8, "mossy_log_bark", cap_region="woodpile_log_ends")
    return b


# ---------------------------------------------------------------------------
# 4. VILLAGE LAMP POST 3D (~0.55m W x 0.55m D x 2.35m H) -- SLIM faithful to lamp_02.png!
# ---------------------------------------------------------------------------
def build_village_lamp_post_3d() -> KitMeshBuilder:
    b = KitMeshBuilder("village_lamp_post_3d")

    # Slim tapered rustic wooden post (mossy base, ZERO bulky pagoda roof or wide pedestal!)
    px = -0.06
    b.add_segmented_stalk(
        [(px, 0.0, 0.0), (px, 0.0, 0.55), (px + 0.01, 0.0, 1.45), (px, 0.0, 2.34)],
        [0.082, 0.074, 0.064, 0.054],
        sides=7,
        region="mossy_log_bark",
    )
    # Dark hemp rope / iron lashing collar near top (exact lamp_02.png top silhouette!)
    b.add_cylinder((px, 0.0, 1.98), (px, 0.0, 2.18), 0.072, 0.072, 7, "timber_walnut_aged")

    # Short slim rustic timber/iron bracket arm (+X by only 0.28m -> total width <= 0.55m!)
    b.add_box(px + 0.14, 0.0, 2.06, 0.34, 0.06, 0.06, "timber_walnut_aged")
    b.add_cylinder((px + 0.02, 0.0, 1.82), (px + 0.22, 0.0, 2.06), 0.026, 0.026, 5, "timber_walnut_aged")

    # Single modest warm glowing paper/oil village lantern hanging neatly from bracket
    lx = px + 0.26
    z_top = 1.96
    z_bot = 1.62
    z_mid = 0.5 * (z_top + z_bot)
    r_cap, r_mid = 0.095, 0.135
    b.add_cylinder((lx, 0.0, 2.06), (lx, 0.0, z_top), 0.014, 0.014, 5, "timber_walnut_aged")
    b.add_cylinder((lx, 0.0, z_top - 0.02), (lx, 0.0, z_top + 0.05), r_cap * 1.15, r_cap * 0.55, 6, "timber_walnut_aged")
    b.add_cylinder((lx, 0.0, z_bot - 0.04), (lx, 0.0, z_bot + 0.02), r_cap * 0.80, r_cap * 1.05, 6, "timber_walnut_aged")

    u0, v0, u1, v1, _, _ = region_uv_bounds("lantern_paper_warm")
    vm = 0.5 * (v0 + v1)
    b.has_emissive = True
    for i in range(6):
        j = (i + 1) % 6
        a0, a1 = (i / 6.0) * math.tau, (j / 6.0) * math.tau
        pt_t0 = Vector((lx + math.cos(a0) * r_cap, math.sin(a0) * r_cap, z_top))
        pt_t1 = Vector((lx + math.cos(a1) * r_cap, math.sin(a1) * r_cap, z_top))
        pt_m0 = Vector((lx + math.cos(a0) * r_mid, math.sin(a0) * r_mid, z_mid))
        pt_m1 = Vector((lx + math.cos(a1) * r_mid, math.sin(a1) * r_mid, z_mid))
        pt_b0 = Vector((lx + math.cos(a0) * r_cap, math.sin(a0) * r_cap, z_bot))
        pt_b1 = Vector((lx + math.cos(a1) * r_cap, math.sin(a1) * r_cap, z_bot))
        b._add_face_uv([pt_b0, pt_b1, pt_m1, pt_m0], [(u0, v0), (u1, v0), (u1, vm), (u0, vm)])
        b._add_face_uv([pt_m0, pt_m1, pt_t1, pt_t0], [(u0, vm), (u1, vm), (u1, v1), (u0, v1)])
    return b


# ---------------------------------------------------------------------------
# 5. WOODEN CART 3D (~1.8m W x 1.3m D x 1.05m H) -- 1:1 faithful to props_cart_west.png!
# ---------------------------------------------------------------------------
def build_wooden_cart_3d() -> KitMeshBuilder:
    b = KitMeshBuilder("wooden_cart_3d")

    # Oriented with pulling shafts extending toward +X (1.80m W x 1.28m D x 1.04m H, grounded at z=0.0!)
    wheel_r = 0.43
    axle_x = -0.22
    axle_z = wheel_r

    # 1. Twin 3D Spoked Wooden Wheels sitting flush at z = 0.0 (left y=-0.58, right y=+0.58)
    for wy in (-0.56, 0.56):
        # Central wheel hub
        b.add_cylinder((axle_x, wy - 0.08, axle_z), (axle_x, wy + 0.08, axle_z), 0.09, 0.09, 8, "timber_walnut_aged")
        # 12-segment wooden wheel rim + 6 solid radial wooden spokes
        rim_segs = 12
        for i in range(rim_segs):
            a0 = (i / rim_segs) * math.tau
            a1 = ((i + 1) / rim_segs) * math.tau
            p0 = (axle_x + math.cos(a0) * (wheel_r - 0.035), wy, axle_z + math.sin(a0) * (wheel_r - 0.035))
            p1 = (axle_x + math.cos(a1) * (wheel_r - 0.035), wy, axle_z + math.sin(a1) * (wheel_r - 0.035))
            b.add_cylinder(p0, p1, 0.038, 0.038, 6, "timber_walnut_aged")
            if i % 2 == 0:
                b.add_cylinder((axle_x, wy, axle_z), p0, 0.024, 0.020, 5, "timber_cedar_rustic")

    # Transverse wooden axle connecting both wheels
    b.add_cylinder((axle_x, -0.62, axle_z), (axle_x, 0.62, axle_z), 0.048, 0.048, 6, "timber_walnut_aged")

    # 2. Wooden Flatbed Tray Box (x in [-0.88..+0.26], y in [-0.46..+0.46], bed at z=0.48)
    bed_cx = -0.31
    bed_w, bed_d = 1.14, 0.92
    z_bed = 0.48
    b.add_box(bed_cx, 0.0, z_bed, bed_w, bed_d, 0.07, "wood_planks_bridge")
    # Raised low wooden side-boards & back headboard (rising to z=1.02m)
    b.add_box(bed_cx - bed_w * 0.5 + 0.04, 0.0, z_bed + 0.07, 0.07, bed_d, 0.46, "timber_cedar_rustic")
    for sy in (-bed_d * 0.5 + 0.04, bed_d * 0.5 - 0.04):
        b.add_box(bed_cx, sy, z_bed + 0.07, bed_w, 0.06, 0.34, "timber_cedar_rustic")
        # Corner wooden stakes
        for sx in (bed_cx - bed_w * 0.46, bed_cx + bed_w * 0.46):
            b.add_box(sx, sy, z_bed + 0.04, 0.08, 0.08, 0.48, "timber_walnut_aged")

    # 3. Twin Pulling Shafts extending to +X (+0.90m) + twin resting legs down to z=0.0
    for sy in (-0.34, 0.34):
        b.add_cylinder((bed_cx - 0.20, sy, z_bed - 0.02), (0.88, sy, z_bed + 0.06), 0.036, 0.028, 6, "timber_cedar_rustic")
        b.add_box(0.28, sy, 0.0, 0.06, 0.06, z_bed, "timber_walnut_aged")
    # Small rustic crate/jar tucked in cart bed for village life
    b.add_earthenware_jar(bed_cx - 0.22, -0.14, z_bed + 0.07, scale=0.68)
    b.add_box(bed_cx + 0.16, 0.14, z_bed + 0.07, 0.36, 0.36, 0.28, "timber_walnut_aged")
    return b


# ---------------------------------------------------------------------------
# 6. CARROT GARDEN BED 3D (~3.4m W x 2.0m D x 0.45m H) -- faithful to props_garden_carrots.png!
# ---------------------------------------------------------------------------
def build_carrot_garden_bed_3d() -> KitMeshBuilder:
    b = KitMeshBuilder("carrot_garden_bed_3d")

    # Low rustic split-timber border edging (3.4m W x 2.0m D x 0.11m H)
    w, d = 3.4, 2.0
    b.add_box(0.0, -d * 0.5 + 0.06, 0.0, w, 0.12, 0.11, "timber_walnut_aged")
    b.add_box(0.0, d * 0.5 - 0.06, 0.0, w, 0.12, 0.11, "timber_walnut_aged")
    b.add_box(-w * 0.5 + 0.06, 0.0, 0.0, 0.12, d - 0.16, 0.11, "timber_walnut_aged")
    b.add_box(w * 0.5 - 0.06, 0.0, 0.0, 0.12, d - 0.16, 0.11, "timber_walnut_aged")

    # Tilled dark-earth base bed + 3 raised sculpted soil furrow ridges along X
    b.add_box(0.0, 0.0, 0.0, w - 0.20, d - 0.20, 0.09, "soil_tilled_garden")
    row_ys = [-0.56, 0.0, 0.56]
    for ry in row_ys:
        # Gently mounded trapezoidal raised soil row
        x0, x1 = -1.52, 1.52
        y_b0, y_b1 = ry - 0.24, ry + 0.24
        y_t0, y_t1 = ry - 0.13, ry + 0.13
        zb, zt = 0.08, 0.17
        b.add_quad_tiled((x0, y_b0, zb), (x1, y_b0, zb), (x1, y_t0, zt), (x0, y_t0, zt), "soil_tilled_garden")
        b.add_quad_tiled((x1, y_b1, zb), (x0, y_b1, zb), (x0, y_t1, zt), (x1, y_t1, zt), "soil_tilled_garden")
        b.add_quad_tiled((x0, y_t0, zt), (x1, y_t0, zt), (x1, y_t1, zt), (x0, y_t1, zt), "soil_tilled_garden")
        b.add_quad_tiled((x1, y_b0, zb), (x1, y_b1, zb), (x1, y_t1, zt), (x1, y_t0, zt), "soil_tilled_garden")
        b.add_quad_tiled((x0, y_b1, zb), (x0, y_b0, zb), (x0, y_t0, zt), (x0, y_t1, zt), "soil_tilled_garden")

    # 15 planted 3D orange carrot crowns + crossed feathery pixel carrot-leaf tufts!
    xs = [-1.20, -0.60, 0.0, 0.60, 1.20]
    for r_idx, ry in enumerate(row_ys):
        for c_idx, cx in enumerate(xs):
            jx = ((r_idx * 5 + c_idx * 11) % 5 - 2) * 0.03
            jy = ((r_idx * 7 + c_idx * 3) % 5 - 2) * 0.02
            px, py = cx + jx, ry + jy
            # Peeking bright orange 3D carrot shoulder poking above soil mound
            b.add_cylinder((px, py, 0.13), (px, py, 0.22), 0.048, 0.036, 6, "carrot_orange_skin")
            # Crossed double-sided alpha-cutout feathery carrot foliage sprays (height up to ~0.45m!)
            yaw = (r_idx * 0.7 + c_idx * 0.5)
            b.add_foliage_card(px, py, 0.32, 0.34, 0.26, "foliage_carrot_tops", yaw_rad=yaw, pitch_rad=0.0, bend_depth=0.04)
            b.add_foliage_card(px, py, 0.32, 0.34, 0.26, "foliage_carrot_tops", yaw_rad=yaw + math.pi * 0.5, pitch_rad=0.0, bend_depth=0.04)
    return b


# ---------------------------------------------------------------------------
# 7. BRIDGE WOOD 3D (~3.8m W x 5.4m L, deck top +0.08m flush at ends, pilings -1.30m)
# ---------------------------------------------------------------------------
def build_bridge_wood_3d() -> KitMeshBuilder:
    b = KitMeshBuilder("bridge_wood_3d")

    # Low rustic timber plank footbridge spanning North-South along Blender Y (glTF Z), ZERO brick abutments!
    half_l = 2.70  # Total length 5.40m
    deck_w = 3.46
    deck_thick = 0.12

    def arch_z(y: float) -> float:
        """Top of deck: +0.08m at center, smoothly flush 0.00m at ends y=+/-2.70m!"""
        u = min(1.0, abs(y) / half_l)
        return 0.08 * (1.0 - u * u)

    n_seg = 10
    for i in range(n_seg):
        ya = -half_l + (i / n_seg) * (2.0 * half_l)
        yb = -half_l + ((i + 1) / n_seg) * (2.0 * half_l)
        za, zb = arch_z(ya), arch_z(yb)
        x0, x1 = -deck_w * 0.5, deck_w * 0.5
        b.add_quad_tiled((x0, ya, za), (x1, ya, za), (x1, yb, zb), (x0, yb, zb), "wood_planks_bridge", rot90=True)
        b.add_quad_tiled((x0, yb, zb - deck_thick), (x1, yb, zb - deck_thick), (x1, ya, za - deck_thick), (x0, ya, za - deck_thick), "timber_walnut_aged")
        b.add_quad_tiled((x1, ya, za - deck_thick), (x1, yb, zb - deck_thick), (x1, yb, zb), (x1, ya, za), "timber_walnut_aged")
        b.add_quad_tiled((x0, yb, zb - deck_thick), (x0, ya, za - deck_thick), (x0, ya, za), (x0, yb, zb), "timber_walnut_aged")
        for sx in (-deck_w * 0.5 - 0.06, deck_w * 0.5 + 0.06):
            b.add_box(sx, 0.5 * (ya + yb), 0.5 * (za + zb) - 0.10, 0.14, (yb - ya) + 0.02, 0.14, "timber_walnut_aged")

    # Twin longitudinal log girders underneath + 6 rustic round timber pilings descending to y = -1.30m!
    for gx in (-1.18, 1.18):
        for i in range(5):
            ya = -2.30 + (i / 5.0) * 4.60
            yb = -2.30 + ((i + 1) / 5.0) * 4.60
            b.add_cylinder((gx, ya, arch_z(ya) - deck_thick - 0.09), (gx, yb, arch_z(yb) - deck_thick - 0.09), 0.12, 0.12, 6, "timber_walnut_aged")
        for py in (-1.65, 0.0, 1.65):
            b.add_cylinder((gx, py, -1.30), (gx, py, arch_z(py) - deck_thick), 0.13, 0.12, 7, "mossy_log_bark")
    for py in (-1.65, 0.0, 1.65):
        b.add_box(0.0, py, arch_z(py) - deck_thick - 0.18, deck_w, 0.16, 0.14, "timber_walnut_aged")

    # Simple SLIM rustic wooden side rails (outer width = 3.8m, modest height ~0.78m!)
    rail_x = 1.82
    post_ys = [-2.55, -1.28, 0.0, 1.28, 2.55]
    for sx in (-1, 1):
        rx = sx * rail_x
        for py in post_ys:
            zb = arch_z(py)
            b.add_cylinder((rx, py, zb - 0.04), (rx, py, zb + 0.78), 0.062, 0.056, 6, "timber_walnut_aged")
        for i in range(len(post_ys) - 1):
            ya, yb = post_ys[i], post_ys[i + 1]
            za, zb = arch_z(ya), arch_z(yb)
            b.add_cylinder((rx, ya, za + 0.70), (rx, yb, zb + 0.70), 0.046, 0.046, 6, "timber_cedar_rustic")
            b.add_cylinder((rx, ya, za + 0.36), (rx, yb, zb + 0.36), 0.036, 0.036, 6, "timber_cedar_rustic")
    return b


# ---------------------------------------------------------------------------
# 8. FENCE WOOD 3D (~2.6m W x 0.16m D x 0.92m H)
# ---------------------------------------------------------------------------
def build_fence_wood_3d() -> KitMeshBuilder:
    b = KitMeshBuilder("fence_wood_3d")
    for px in (-1.18, 0.0, 1.18):
        b.add_box(px, 0.0, 0.0, 0.12, 0.12, 0.92, "timber_walnut_aged")
    b.add_box(0.0, -0.04, 0.28, 2.60, 0.06, 0.10, "timber_cedar_rustic", rot90_sides=True)
    b.add_box(0.0, -0.04, 0.68, 2.60, 0.06, 0.10, "timber_cedar_rustic", rot90_sides=True)
    b.add_cylinder((-1.14, 0.04, 0.30), (-0.04, 0.04, 0.70), 0.032, 0.032, 5, "timber_cedar_rustic")
    b.add_cylinder((0.04, 0.04, 0.70), (1.14, 0.04, 0.30), 0.032, 0.032, 5, "timber_cedar_rustic")
    return b


# ---------------------------------------------------------------------------
# 9. ORGANIC SCULPTED CLIFFS & STREAM BROOK BOULDERS (ZERO MINECRAFT CUBES!)
# ---------------------------------------------------------------------------
def build_cliff_ridge_organic() -> KitMeshBuilder:
    """Low organically sculpted tapered pale-grey limestone ridge matching cliff_25.png (~7.0m W x 3.6m D x 2.3m H)."""
    b = KitMeshBuilder("cliff_ridge_organic")
    # Overlapping organically tapered limestone ridge lobes -> natural mountain hillside silhouette!
    b.add_organic_rock_mass(0.0, 0.05, 3.10, 1.55, 2.15, n_az=14, n_el=5, seed=11, ridge_elongation=0.55, crag_sharpness=0.95)
    b.add_organic_rock_mass(-1.85, 0.18, 1.65, 1.25, 1.68, n_az=12, n_el=4, seed=23, ridge_elongation=0.35, crag_sharpness=0.85)
    b.add_organic_rock_mass(1.92, -0.10, 1.58, 1.22, 1.52, n_az=12, n_el=4, seed=37, ridge_elongation=0.30, crag_sharpness=0.85)
    # Subtle lower rocky talus foot buttress on front slope
    b.add_organic_rock_mass(-0.55, -0.92, 1.35, 0.78, 1.02, n_az=10, n_el=3, seed=49, ridge_elongation=0.20, crag_sharpness=0.80)
    return b


def build_cliff_crag_tall() -> KitMeshBuilder:
    """Tapered organic mountain limestone crag peak for far outer slopes (~5.6m W x 3.8m D x 3.6m H)."""
    b = KitMeshBuilder("cliff_crag_tall")
    b.add_organic_rock_mass(-0.22, 0.14, 2.05, 1.55, 3.08, n_az=14, n_el=6, seed=71, ridge_elongation=0.25, crag_sharpness=1.08)
    b.add_organic_rock_mass(1.38, -0.14, 1.25, 1.18, 2.15, n_az=12, n_el=5, seed=83, ridge_elongation=0.20, crag_sharpness=0.98)
    b.add_organic_rock_mass(-1.48, -0.28, 1.15, 1.08, 1.75, n_az=12, n_el=4, seed=97, ridge_elongation=0.15, crag_sharpness=0.90)
    return b


def build_stream_boulder_mossy() -> KitMeshBuilder:
    """Organic smooth/faceted mossy mountain brook boulder cluster (~2.2m W x 1.8m D x 1.1m H)."""
    b = KitMeshBuilder("stream_boulder_mossy")
    b.add_organic_rock_mass(
        -0.12, 0.06, 0.88, 0.74, 1.05, n_az=10, n_el=4, seed=131,
        rock_region="stream_rock_mossy", crown_region="cliff_moss_crown",
        crag_sharpness=0.68, uv_density_scale=2.2,
    )
    b.add_organic_rock_mass(
        0.66, -0.22, 0.54, 0.48, 0.64, n_az=9, n_el=3, seed=149,
        rock_region="stream_rock_mossy", crown_region="cliff_moss_crown",
        crag_sharpness=0.60, uv_density_scale=2.4,
    )
    b.add_organic_rock_mass(
        -0.68, -0.32, 0.48, 0.42, 0.52, n_az=8, n_el=3, seed=163,
        rock_region="stream_rock_mossy", crown_region="stream_rock_mossy",
        crag_sharpness=0.58, uv_density_scale=2.4,
    )
    return b


# ---------------------------------------------------------------------------
# 10. PAINTERLY HD-2D 3D TREES (Bamboo, Pine, Apple — *_trunk + *_foliage)
# ---------------------------------------------------------------------------
def build_tree_pine_3d() -> KitMeshBuilder:
    b = KitMeshBuilder("tree_pine_3d")
    trunk_pts = [(0.0, 0.0, 0.0), (0.0, 0.0, 0.65), (0.06, -0.04, 1.38), (-0.08, 0.06, 2.28), (0.05, -0.05, 3.30), (0.0, 0.0, 4.32)]
    trunk_r = [0.28, 0.23, 0.19, 0.15, 0.11, 0.055]
    b.add_segmented_stalk(trunk_pts, trunk_r, sides=7, region="bark_pine")

    for i in range(3):
        ang = i * (math.tau / 3.0) + 0.4
        b.add_cylinder((math.cos(ang) * 0.40, math.sin(ang) * 0.40, 0.08), (math.cos(ang) * 0.12, math.sin(ang) * 0.12, 0.52), 0.09, 0.08, 5, "bark_pine")

    for p0, p1 in [
        ((0.0, 0.0, 2.15), (-1.12, -0.52, 2.48)),
        ((0.0, 0.0, 2.55), (1.10, -0.38, 2.86)),
        ((0.0, 0.0, 2.90), (0.34, 1.02, 3.20)),
        ((0.0, 0.0, 3.28), (-0.72, 0.62, 3.58)),
    ]:
        b.add_cylinder(p0, p1, 0.095, 0.042, 6, "bark_pine")

    b.add_foliage_dome(-0.84, -0.44, 2.38, 1.18, 0.52, "foliage_pine_cluster_a", yaw_rad=0.2, tilt_x=0.12)
    b.add_foliage_dome(0.84, -0.32, 2.74, 1.14, 0.50, "foliage_pine_cluster_b", yaw_rad=1.4, tilt_x=-0.10)
    b.add_foliage_dome(0.24, 0.84, 3.04, 1.10, 0.48, "foliage_pine_cluster_a", yaw_rad=2.5, tilt_y=0.12)
    b.add_foliage_dome(-0.60, 0.54, 3.40, 1.08, 0.48, "foliage_pine_cluster_b", yaw_rad=3.8, tilt_y=-0.10)
    b.add_foliage_dome(0.0, 0.0, 3.66, 1.36, 0.62, "foliage_pine_cluster_b", yaw_rad=0.7)
    b.add_foliage_dome(0.0, 0.0, 4.28, 1.04, 0.68, "foliage_pine_cluster_a", yaw_rad=2.1)
    for idx_c, yaw in enumerate((0.0, math.pi / 3.0, 2.0 * math.pi / 3.0, math.pi * 0.5)):
        reg = "foliage_pine_cluster_a" if idx_c % 2 == 0 else "foliage_pine_cluster_b"
        b.add_foliage_card(0.0, 0.0, 3.34 + (idx_c % 2) * 0.55, 2.52, 1.65, reg, yaw_rad=yaw, pitch_rad=0.22, bend_depth=0.28)
    return b


def build_tree_bamboo_3d() -> KitMeshBuilder:
    b = KitMeshBuilder("tree_bamboo_3d")
    culm_specs = [
        (0.00, 0.00, 0.24, -0.18, 6.00, 0.070),
        (-0.40, -0.26, -0.56, -0.34, 5.50, 0.064),
        (0.42, -0.20, 0.60, -0.28, 5.72, 0.066),
        (-0.32, 0.38, -0.44, 0.50, 5.18, 0.060),
        (0.35, 0.40, 0.46, 0.44, 5.42, 0.062),
        (-0.64, 0.10, -0.78, 0.08, 4.62, 0.054),
        (0.62, 0.14, 0.74, 0.20, 4.82, 0.056),
    ]
    for idx, (bx, by, lx, ly, h, r0) in enumerate(culm_specs):
        pts, rads = [], []
        for s in range(6):
            t = s / 5.0
            arch = t * t
            pts.append((bx + lx * arch, by + ly * arch, h * t))
            rads.append(r0 * (1.0 - 0.52 * t))
        b.add_segmented_stalk(pts, rads, sides=6, region="bamboo_culm")
        reg_a = "foliage_bamboo_spray_a" if idx % 2 == 0 else "foliage_bamboo_spray_b"
        reg_b = "foliage_bamboo_spray_b" if idx % 2 == 0 else "foliage_bamboo_spray_a"
        yaw0 = idx * 0.95
        b.add_foliage_card(pts[3][0], pts[3][1], pts[3][2], 1.72, 1.32, reg_a, yaw_rad=yaw0, pitch_rad=0.28, bend_depth=0.22)
        b.add_foliage_dome(pts[5][0], pts[5][1], pts[5][2] - 0.18, 1.02, 0.42, reg_b, yaw_rad=yaw0 + 0.7, tilt_x=0.18)

    b.add_foliage_card(0.0, 0.0, 4.62, 2.30, 1.72, "foliage_bamboo_spray_b", yaw_rad=0.35, pitch_rad=0.14, bend_depth=0.25)
    b.add_foliage_card(0.0, 0.0, 5.10, 2.12, 1.62, "foliage_bamboo_spray_a", yaw_rad=1.90, pitch_rad=-0.12, bend_depth=0.25)
    return b


def build_tree_apple_3d() -> KitMeshBuilder:
    b = KitMeshBuilder("tree_apple_3d")
    b.add_segmented_stalk([(0.0, 0.0, 0.0), (0.0, 0.0, 0.72), (0.04, -0.02, 1.50)], [0.27, 0.21, 0.16], sides=7, region="bark_apple")
    for p0, p1 in [
        ((0.04, -0.02, 1.44), (-0.80, -0.44, 2.44)),
        ((0.04, -0.02, 1.44), (0.82, -0.30, 2.50)),
        ((0.04, -0.02, 1.44), (0.05, 0.76, 2.56)),
    ]:
        b.add_cylinder(p0, p1, 0.125, 0.062, 6, "bark_apple")

    for cx, cy, cz, r_xy, dh, reg, yaw in [
        (-0.80, -0.42, 2.42, 1.14, 0.58, "foliage_apple_canopy_a", 0.3),
        (0.82, -0.30, 2.48, 1.14, 0.58, "foliage_apple_canopy_b", 1.6),
        (0.04, 0.72, 2.55, 1.16, 0.60, "foliage_apple_canopy_a", 2.9),
        (-0.34, -0.58, 3.04, 1.12, 0.60, "foliage_apple_canopy_b", 0.9),
        (0.38, 0.32, 3.16, 1.12, 0.60, "foliage_apple_canopy_a", 2.1),
        (0.00, 0.00, 3.66, 1.16, 0.72, "foliage_apple_canopy_b", 0.5),
    ]:
        b.add_foliage_dome(cx, cy, cz, r_xy, dh, reg, yaw_rad=yaw)
    for idx_c, yaw in enumerate((0.0, math.pi * 0.25, math.pi * 0.5, math.pi * 0.75)):
        reg = "foliage_apple_canopy_a" if idx_c % 2 == 0 else "foliage_apple_canopy_b"
        b.add_foliage_card(0.0, 0.0, 2.94, 2.60, 2.02, reg, yaw_rad=yaw, pitch_rad=0.14, bend_depth=0.32)
    return b


ALL_MODEL_BUILDERS: Dict[str, Tuple[str, Callable[[], KitMeshBuilder]]] = {
    "lodge_north_3d": ("building", build_lodge_north_3d),
    "cottage_west_3d": ("building", build_cottage_west_3d),
    "woodpile_shed_3d": ("building", build_woodpile_shed_3d),
    "village_lamp_post_3d": ("prop", build_village_lamp_post_3d),
    "wooden_cart_3d": ("prop", build_wooden_cart_3d),
    "carrot_garden_bed_3d": ("prop", build_carrot_garden_bed_3d),
    "bridge_wood_3d": ("bridge", build_bridge_wood_3d),
    "fence_wood_3d": ("prop", build_fence_wood_3d),
    "cliff_ridge_organic": ("cliff", build_cliff_ridge_organic),
    "cliff_crag_tall": ("cliff", build_cliff_crag_tall),
    "stream_boulder_mossy": ("cliff", build_stream_boulder_mossy),
    "tree_bamboo_3d": ("tree", build_tree_bamboo_3d),
    "tree_pine_3d": ("tree", build_tree_pine_3d),
    "tree_apple_3d": ("tree", build_tree_apple_3d),
}
