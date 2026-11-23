"""
100% original Blender 5.2 bmesh builders for all 17 modular 3D architectural,
bridge, gate, camp, and prop GLBs in `public/assets/ws3d/kits/ws_modular/`.

Every mesh binds the single canonical material slot `"ws3d_arch_trim"` mapped
cleanly at ~32 px/m to `ARCH_ATLAS_REGIONS` so `@ws-engine` swaps skin packs
(`skins/<skinTheme>/arch_{albedo,normal,emissive}.png`) dynamically at runtime!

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
from mathutils import Vector

from build_jiangnan_starter_skin import ARCH_ATLAS_REGIONS, ATLAS_SIZE, PX_PER_METER

Vec3 = Tuple[float, float, float]


def region_uv_bounds(name: str, pad_px: float = 1.5) -> Tuple[float, float, float, float, float, float]:
    x, y, w, h = ARCH_ATLAS_REGIONS[name]
    u0 = (x + pad_px) / ATLAS_SIZE
    u1 = (x + w - pad_px) / ATLAS_SIZE
    v1 = 1.0 - (y + pad_px) / ATLAS_SIZE
    v0 = 1.0 - (y + h - pad_px) / ATLAS_SIZE
    return u0, v0, u1, v1, w / PX_PER_METER, h / PX_PER_METER


class ArchMeshBuilder:
    """Single-material (`ws3d_arch_trim`) outward-facing 32 px/m bmesh builder."""

    def __init__(self, name: str) -> None:
        self.name = name
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")
        self.has_emissive = False

    def _add_face_uv(self, pts: Sequence[Vector], uvs: Sequence[Tuple[float, float]]) -> None:
        verts = [self.bm.verts.new(p) for p in pts]
        try:
            face = self.bm.faces.new(verts)
        except ValueError:
            return
        face.material_index = 0
        face.smooth = False
        for loop, uv in zip(face.loops, uvs):
            loop[self.uv_layer].uv = uv

    def add_tri(self, p0: Vec3, p1: Vec3, p2: Vec3, region: str) -> None:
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
        self._add_face_uv(
            [v0p, v1p, v2p],
            [(u0, v0), (u0 + fu * (u1 - u0), v0), (u0 + fp * (u1 - u0), v0 + fv * (v1 - v0))],
        )

    def add_quad_fit(
        self,
        p0: Vec3,
        p1: Vec3,
        p2: Vec3,
        p3: Vec3,
        region: str,
        flip_u: bool = False,
        flip_v: bool = False,
        rot90: bool = False,
        sub_uv: Tuple[float, float, float, float] = (0.0, 0.0, 1.0, 1.0),
    ) -> None:
        u0, v0, u1, v1, _, _ = region_uv_bounds(region)
        su0, sv0, su1, sv1 = sub_uv
        ru0, ru1 = u0 + su0 * (u1 - u0), u0 + su1 * (u1 - u0)
        rv0, rv1 = v0 + sv0 * (v1 - v0), v0 + sv1 * (v1 - v0)
        if flip_u:
            ru0, ru1 = ru1, ru0
        if flip_v:
            rv0, rv1 = rv1, rv0
        uvs = [(ru0, rv0), (ru1, rv0), (ru1, rv1), (ru0, rv1)] if not rot90 else [(ru0, rv1), (ru0, rv0), (ru1, rv0), (ru1, rv1)]
        self._add_face_uv([Vector(p0), Vector(p1), Vector(p2), Vector(p3)], uvs)
        if region in ("window_bars_lit", "window_clerestory_lit", "door_lodge_rustic", "door_cottage_wood", "lantern_paper_warm", "campfire_embers_lit"):
            self.has_emissive = True

    def add_quad_tiled(
        self,
        p0: Vec3,
        p1: Vec3,
        p2: Vec3,
        p3: Vec3,
        region: str,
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
        ru0, ru1 = u0 + su0 * (u1 - u0), u0 + su1 * (u1 - u0)
        rv0, rv1 = v0 + sv0 * (v1 - v0), v0 + sv1 * (v1 - v0)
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
                    uvs = [(ru0, rv0), (ru0 + fu * (ru1 - ru0), rv0), (ru0 + fu * (ru1 - ru0), rv0 + fv * (rv1 - rv0)), (ru0, rv0 + fv * (rv1 - rv0))]
                else:
                    uvs = [(ru0, rv0 + fu * (rv1 - rv0)), (ru0, rv0), (ru0 + fv * (ru1 - ru0), rv0), (ru0 + fv * (ru1 - ru0), rv0 + fu * (rv1 - rv0))]
                self._add_face_uv([q0, q1, q2, q3], uvs)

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
        rf, rb, rs = front_region or region, back_region or region, side_region or region
        rt, rbot = top_region or region, bot_region or region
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
        ru0, ru1 = u0 + su0 * (u1 - u0), u0 + su1 * (u1 - u0)
        rv0, rv1 = v0 + sv0 * (v1 - v0), v0 + sv1 * (v1 - v0)
        u_span = min(1.0, (math.pi * (r0 + r1)) / max(0.4, tw_m * (su1 - su0)))
        v_span = min(1.0, length / max(0.4, th_m * (sv1 - sv0)))

        ring0 = [a + (x_dir * math.cos((i / sides) * math.tau) + y_dir * math.sin((i / sides) * math.tau)) * r0 for i in range(sides)]
        ring1 = [b + (x_dir * math.cos((i / sides) * math.tau) + y_dir * math.sin((i / sides) * math.tau)) * r1 for i in range(sides)]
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
        corner_lift: float = 0.22,
        slab_thick: float = 0.13,
        add_gable_walls: bool = True,
        gable_region: str = "wall_timber_weathered",
        gable_inset_x: float = 0.55,
        gable_inset_y: float = 0.58,
        add_rafters: bool = True,
        add_ridge: bool = True,
    ) -> None:
        hx, hy = span_x * 0.5, span_y * 0.5
        nx, ny = 12, 5

        def roof_pt(ux: float, ty: float, side_sign: float) -> Vector:
            ax = abs(ux)
            flare = 0.08 * (ax ** 3.0) * ((1.0 - ty) ** 2.0)
            x = cx + ux * (hx + flare)
            y = cy + side_sign * (hy + flare) * (1.0 - ty)
            z = z_eave + rise_z * (ty ** 1.32) + corner_lift * (ax ** 3.0) * ((1.0 - ty) ** 2.2) + corner_lift * 0.35 * (ax ** 3.5) * ty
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
                    ca, cb = u0 + (ix / nx) * u_span * (u1 - u0), u0 + ((ix + 1) / nx) * u_span * (u1 - u0)
                    va, vb = v0 + (iy / ny) * v_span * (v1 - v0), v0 + ((iy + 1) / ny) * v_span * (v1 - v0)
                    p00, p10, p11, p01 = t_grid[iy][ix], t_grid[iy][ix + 1], t_grid[iy + 1][ix + 1], t_grid[iy + 1][ix]
                    b00, b10, b11, b01 = b_grid[iy][ix], b_grid[iy][ix + 1], b_grid[iy + 1][ix + 1], b_grid[iy + 1][ix]
                    sca, scb = su0 + (ix / nx) * min(1.0, span_x / stw_m) * (su1 - su0), su0 + ((ix + 1) / nx) * min(1.0, span_x / stw_m) * (su1 - su0)
                    sva, svb = sv0 + (iy / ny) * min(1.0, slope_len / sth_m) * (sv1 - sv0), sv0 + ((iy + 1) / ny) * min(1.0, slope_len / sth_m) * (sv1 - sv0)
                    if side_sign == -1:
                        self._add_face_uv([p00, p10, p11, p01], [(ca, va), (cb, va), (cb, vb), (ca, vb)])
                        self._add_face_uv([b01, b11, b10, b00], [(sca, svb), (scb, svb), (scb, sva), (sca, sva)])
                    else:
                        self._add_face_uv([p10, p00, p01, p11], [(ca, va), (cb, va), (cb, vb), (ca, vb)])
                        self._add_face_uv([b00, b10, b11, b01], [(scb, sva), (sca, sva), (sca, svb), (scb, svb)])

            wv0, wv1 = sv0, sv0 + (26.0 / 256.0) * (sv1 - sv0)
            for ix in range(nx):
                p0, p1, p2, p3 = b_grid[0][ix], b_grid[0][ix + 1], t_grid[0][ix + 1], t_grid[0][ix]
                wu0 = su0 + (ix / nx) * min(1.0, span_x / stw_m) * (su1 - su0)
                wu1 = su0 + ((ix + 1) / nx) * min(1.0, span_x / stw_m) * (su1 - su0)
                if side_sign == -1:
                    self._add_face_uv([p0, p1, p2, p3], [(wu0, wv0), (wu1, wv0), (wu1, wv1), (wu0, wv1)])
                else:
                    self._add_face_uv([p1, p0, p3, p2], [(wu0, wv0), (wu1, wv0), (wu1, wv1), (wu0, wv1)])

            bv0, bv1 = rv0, rv0 + 0.34 * (rv1 - rv0)
            for end_ix, is_right in ((0, False), (nx, True)):
                for iy in range(ny):
                    b0, b1, t1, t0 = b_grid[iy][end_ix], b_grid[iy + 1][end_ix], t_grid[iy + 1][end_ix], t_grid[iy][end_ix]
                    bu0, bu1 = ru0 + (iy / ny) * 0.5 * (ru1 - ru0), ru0 + ((iy + 1) / ny) * 0.5 * (ru1 - ru0)
                    if (is_right and side_sign == -1) or (not is_right and side_sign == 1):
                        self._add_face_uv([b0, b1, t1, t0], [(bu0, bv0), (bu1, bv0), (bu1, bv1), (bu0, bv1)])
                    else:
                        self._add_face_uv([b1, b0, t0, t1], [(bu0, bv0), (bu1, bv0), (bu1, bv1), (bu0, bv1)])

        if add_gable_walls:
            gw_hx = max(0.35, hx - gable_inset_x)
            gw_hy = max(0.35, hy - gable_inset_y)
            z_base, z_peak = z_eave + 0.04, z_eave + rise_z - 0.06
            for x_sign in (-1, 1):
                gx_out = cx + x_sign * gw_hx
                gx_in = gx_out - x_sign * 0.20
                pf, pb, ptop = (gx_out, cy - gw_hy, z_base), (gx_out, cy + gw_hy, z_base), (gx_out, cy, z_peak)
                if x_sign == 1:
                    self.add_tri(pf, pb, ptop, gable_region)
                    self.add_tri((gx_in, cy + gw_hy, z_base), (gx_in, cy - gw_hy, z_base), (gx_in, cy, z_peak), gable_region)
                else:
                    self.add_tri(pb, pf, ptop, gable_region)
                    self.add_tri((gx_in, cy - gw_hy, z_base), (gx_in, cy + gw_hy, z_base), (gx_in, cy, z_peak), gable_region)
                self.add_box(gx_out + x_sign * 0.03, cy, z_base, 0.07, gw_hy * 2.0, 0.12, "timber_walnut_aged")
                self.add_box(gx_out + x_sign * 0.03, cy, z_base + (z_peak - z_base) * 0.48, 0.07, gw_hy * 1.04, 0.10, "timber_walnut_aged")
                self.add_box(gx_out + x_sign * 0.03, cy, z_base, 0.07, 0.12, z_peak - z_base, "timber_walnut_aged")

        if add_rafters:
            n_raf = max(4, int(span_x / 0.85))
            for i in range(n_raf):
                rx = cx - (hx - 0.28) + (i / max(1, n_raf - 1)) * (span_x - 0.56)
                for side_sign in (-1, 1):
                    ry_out = cy + side_sign * (hy - 0.05)
                    ry_in = cy + side_sign * max(0.25, hy - 0.80)
                    self.add_box(rx, 0.5 * (ry_out + ry_in), z_eave - 0.15, 0.08, abs(ry_out - ry_in), 0.09, "timber_walnut_aged")

        if add_ridge:
            z_ridge = z_eave + rise_z - 0.04
            self.add_box(cx, cy, z_ridge, span_x + 0.08, 0.22, 0.22, "roof_ridge_rustic", fit_v=True, sub_uv=(0.0, 0.36, 1.0, 1.0))
            for x_sign in (-1, 1):
                fx = cx + x_sign * (hx + 0.02)
                self.add_cylinder((fx, cy, z_ridge + 0.12), (fx + x_sign * 0.16, cy, z_ridge + 0.34), 0.095, 0.042, 6, "roof_ridge_rustic")
            for side_sign in (-1, 1):
                grid = slope_grids[side_sign]
                for end_ix in (0, nx):
                    for iy in range(ny):
                        qa, qb = grid[iy][end_ix], grid[iy + 1][end_ix]
                        self.add_cylinder((qa.x, qa.y, qa.z + 0.04), (qb.x, qb.y, qb.z + 0.04), 0.065, 0.058, 6, "roof_ridge_rustic")

    def add_earthenware_jar(self, cx: float, cy: float, z0: float, scale: float = 1.0) -> None:
        h = 0.56 * scale
        pts = [(cx, cy, z0), (cx, cy, z0 + h * 0.45), (cx, cy, z0 + h * 0.82), (cx, cy, z0 + h)]
        rads = [0.15 * scale, 0.24 * scale, 0.17 * scale, 0.12 * scale]
        for i in range(3):
            self.add_cylinder(pts[i], pts[i + 1], rads[i], rads[i + 1], 8, "terracotta_and_cloth", cap_ends=(i == 0 or i == 2), sub_uv=(0.0, 0.0, 0.48, 0.82))
        self.add_cylinder((cx, cy, z0 + h * 0.88), (cx, cy, z0 + h * 1.02), 0.14 * scale, 0.12 * scale, 8, "terracotta_and_cloth", sub_uv=(0.0, 0.86, 0.48, 1.0))

    def add_hanging_paper_lantern(self, cx: float, cy: float, z_hang: float, scale: float = 1.0) -> None:
        cord = 0.16 * scale
        bh = 0.34 * scale
        r_cap, r_mid = 0.095 * scale, 0.14 * scale
        z_top = z_hang - cord
        z_bot = z_top - bh
        z_mid = 0.5 * (z_top + z_bot)
        self.add_cylinder((cx, cy, z_hang), (cx, cy, z_top), 0.015 * scale, 0.015 * scale, 5, "iron_dark_metal")
        self.add_cylinder((cx, cy, z_top - 0.02 * scale), (cx, cy, z_top + 0.04 * scale), r_cap * 1.15, r_cap * 0.55, 6, "timber_walnut_aged")
        self.add_cylinder((cx, cy, z_bot - 0.04 * scale), (cx, cy, z_bot + 0.02 * scale), r_cap * 0.80, r_cap * 1.05, 6, "timber_walnut_aged")
        u0, v0, u1, v1, _, _ = region_uv_bounds("lantern_paper_warm")
        vm = 0.5 * (v0 + v1)
        self.has_emissive = True
        for i in range(6):
            j = (i + 1) % 6
            a0, a1 = (i / 6.0) * math.tau, (j / 6.0) * math.tau
            t0, t1 = Vector((cx + math.cos(a0) * r_cap, cy + math.sin(a0) * r_cap, z_top)), Vector((cx + math.cos(a1) * r_cap, cy + math.sin(a1) * r_cap, z_top))
            m0, m1 = Vector((cx + math.cos(a0) * r_mid, cy + math.sin(a0) * r_mid, z_mid)), Vector((cx + math.cos(a1) * r_mid, cy + math.sin(a1) * r_mid, z_mid))
            b0, b1 = Vector((cx + math.cos(a0) * r_cap, cy + math.sin(a0) * r_cap, z_bot)), Vector((cx + math.cos(a1) * r_cap, cy + math.sin(a1) * r_cap, z_bot))
            self._add_face_uv([b0, b1, m1, m0], [(u0, v0), (u1, v0), (u1, vm), (u0, vm)])
            self._add_face_uv([m0, m1, t1, t0], [(u0, vm), (u1, vm), (u1, v1), (u0, v1)])

    def build_object(self, mat_trim: bpy.types.Material) -> bpy.types.Object:
        bmesh.ops.dissolve_degenerate(self.bm, dist=1e-4, edges=self.bm.edges[:])
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces[:])
        self.bm.normal_update()
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        mesh.materials.append(mat_trim)
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        return obj


# ---------------------------------------------------------------------------
# ALL 17 MODULAR 3D GLB BUILDERS
# ---------------------------------------------------------------------------
def build_hall_martial_2f() -> ArchMeshBuilder:
    """1. Grand 2-story rustic timber martial lodge (~10.4 x 6.8 x 7.0m)."""
    b = ArchMeshBuilder("hall_martial_2f")
    sill_w, sill_d, sill_h = 8.8, 5.0, 0.34
    sill_cy = 0.22
    b.add_box(0.0, sill_cy, 0.0, sill_w, sill_d, sill_h, "stone_foundation_rustic", top_region="porch_wood_deck")
    y_sf = sill_cy - sill_d * 0.5
    b.add_box(0.0, y_sf - 0.22, 0.0, 2.4, 0.44, sill_h * 0.65, "timber_cedar_rustic")
    b.add_box(0.0, y_sf - 0.52, 0.0, 2.4, 0.34, sill_h * 0.34, "timber_cedar_rustic")

    hall_w, hall_d, hall_cy = 8.2, 4.3, 0.42
    z0, wall_h = sill_h, 2.70
    z_top = z0 + wall_h
    y_fw, y_bw = hall_cy - hall_d * 0.5, hall_cy + hall_d * 0.5
    b.add_box(0.0, hall_cy, z0, hall_w, hall_d, wall_h, "wall_timber_weathered", top_region="timber_walnut_aged", fit_v=True)

    for cx_p in (-hall_w * 0.5, -1.65, 1.65, hall_w * 0.5):
        for cy_p in (y_fw, y_bw):
            b.add_box(cx_p, cy_p, z0, 0.22, 0.22, wall_h, "timber_walnut_aged")
    for cx_s in (-hall_w * 0.5, hall_w * 0.5):
        b.add_box(cx_s, hall_cy, z0, 0.20, 0.20, wall_h, "timber_walnut_aged")

    b.add_panel_relief(0.0, y_fw - 0.05, z0 + 0.02, 2.02, 0.14, 2.10, "-Y", "door_lodge_rustic")
    for wx in (-2.88, 2.88):
        b.add_panel_relief(wx, y_fw - 0.05, z0 + 0.82, 1.60, 0.12, 1.30, "-Y", "window_bars_lit")
        b.add_panel_relief(wx, y_bw + 0.05, z0 + 0.82, 1.60, 0.12, 1.30, "+Y", "window_bars_lit")
    b.add_panel_relief(0.0, y_bw + 0.05, z0 + 0.82, 1.72, 0.12, 1.30, "+Y", "window_bars_lit")
    b.add_panel_relief(-hall_w * 0.5 - 0.05, hall_cy, z0 + 0.82, 1.56, 0.12, 1.26, "-X", "window_bars_lit")
    b.add_panel_relief(hall_w * 0.5 + 0.05, hall_cy, z0 + 0.82, 1.56, 0.12, 1.26, "+X", "window_bars_lit")

    # Sloped woven-bamboo porch awning + twin porch posts + hanging lanterns
    y_aw_b, y_aw_f = y_fw - 0.02, y_sf - 0.84
    z_aw_b, z_aw_f = z_top - 0.06, z0 + 1.94
    for px in (-1.48, 1.48):
        b.add_cylinder((px, y_aw_f + 0.16, 0.0), (px, y_aw_f + 0.16, z_aw_f + 0.04), 0.09, 0.08, 7, "timber_cedar_rustic")
        b.add_cylinder((px, y_aw_f + 0.16, z_aw_f - 0.06), (px, y_aw_b, z_aw_b - 0.08), 0.06, 0.06, 6, "timber_walnut_aged")
    b.add_cylinder((-1.58, y_aw_f + 0.16, z_aw_f - 0.05), (1.58, y_aw_f + 0.16, z_aw_f - 0.05), 0.065, 0.065, 6, "timber_walnut_aged")
    b.add_quad_fit((-1.70, y_aw_f, z_aw_f), (1.70, y_aw_f, z_aw_f), (1.70, y_aw_b, z_aw_b), (-1.70, y_aw_b, z_aw_b), "awning_bamboo_thatch")
    b.add_quad_tiled((-1.70, y_aw_b, z_aw_b - 0.09), (1.70, y_aw_b, z_aw_b - 0.09), (1.70, y_aw_f, z_aw_f - 0.09), (-1.70, y_aw_f, z_aw_f - 0.09), "roof_eave_soffit")
    b.add_quad_tiled((-1.70, y_aw_f, z_aw_f - 0.09), (1.70, y_aw_f, z_aw_f - 0.09), (1.70, y_aw_f, z_aw_f), (-1.70, y_aw_f, z_aw_f), "timber_cedar_rustic")
    b.add_hanging_paper_lantern(-1.26, y_aw_f + 0.24, z_aw_f - 0.06, scale=0.72)
    b.add_hanging_paper_lantern(1.26, y_aw_f + 0.24, z_aw_f - 0.06, scale=0.72)

    # Tucked wine jars & drying rack strictly within footprint
    b.add_earthenware_jar(3.75, y_sf - 0.18, 0.0, scale=0.90)
    b.add_earthenware_jar(4.22, y_sf - 0.24, 0.0, scale=0.84)
    b.add_earthenware_jar(3.98, y_sf - 0.20, 0.48, scale=0.78)
    rx_l, rx_r, ry_r = -4.05, -2.45, y_sf - 0.36
    for rx_e in (rx_l, rx_r):
        b.add_cylinder((rx_e, ry_r - 0.18, 0.015), (rx_e, ry_r, 1.04), 0.03, 0.026, 5, "timber_walnut_aged")
        b.add_cylinder((rx_e, ry_r + 0.18, 0.015), (rx_e, ry_r, 1.04), 0.03, 0.026, 5, "timber_walnut_aged")
    b.add_cylinder((rx_l - 0.08, ry_r, 1.00), (rx_r + 0.08, ry_r, 1.00), 0.03, 0.03, 6, "timber_cedar_rustic")
    b.add_box(-3.60, ry_r, 0.32, 0.48, 0.06, 0.68, "terracotta_and_cloth", sub_uv=(0.52, 0.52, 0.98, 0.98), fit_u=True, fit_v=True)
    b.add_box(-2.90, ry_r, 0.42, 0.40, 0.06, 0.58, "terracotta_and_cloth", sub_uv=(0.52, 0.02, 0.98, 0.48), fit_u=True, fit_v=True)

    b.add_curved_rustic_roof(0.0, hall_cy, z_top - 0.18, 10.10, 6.20, 1.74, "roof_mossy_autumn_tiles", corner_lift=0.22, gable_inset_x=0.82, gable_inset_y=0.86)

    u_w, u_d, u_cx, z_u0, u_h = 5.0, 3.0, -0.25, 4.22, 1.14
    b.add_box(u_cx, hall_cy, z_u0, u_w, u_d, u_h, "wall_timber_weathered", top_region="timber_walnut_aged", fit_v=True)
    for ux in (u_cx - u_w * 0.5, u_cx, u_cx + u_w * 0.5):
        for uy in (hall_cy - u_d * 0.5, hall_cy + u_d * 0.5):
            b.add_box(ux, uy, z_u0, 0.18, 0.18, u_h, "timber_walnut_aged")
    for wx_o in (-1.20, 1.20):
        b.add_panel_relief(u_cx + wx_o, hall_cy - u_d * 0.5 - 0.04, z_u0 + 0.16, 1.50, 0.10, 0.78, "-Y", "window_clerestory_lit")
        b.add_panel_relief(u_cx + wx_o, hall_cy + u_d * 0.5 + 0.04, z_u0 + 0.16, 1.50, 0.10, 0.78, "+Y", "window_clerestory_lit")
    b.add_curved_rustic_roof(u_cx, hall_cy, z_u0 + u_h - 0.12, 6.50, 4.35, 1.38, "roof_mossy_autumn_tiles", corner_lift=0.22, gable_inset_x=0.70, gable_inset_y=0.62)
    return b


def build_house_cottage_1f() -> ArchMeshBuilder:
    """2. Rustic timber cottage/clinic (~8.2 x 5.6 x 5.2m)."""
    b = ArchMeshBuilder("house_cottage_1f")
    sill_w, sill_d, sill_h = 7.0, 4.2, 0.30
    b.add_box(0.0, 0.10, 0.0, sill_w, sill_d, sill_h, "stone_foundation_rustic", top_region="porch_wood_deck")
    b.add_box(0.0, -2.18, 0.0, 1.80, 0.40, sill_h * 0.60, "timber_cedar_rustic")

    hall_w, hall_d, hall_cy = 6.4, 3.7, 0.22
    z0, wall_h = sill_h, 2.55
    z_top = z0 + wall_h
    y_fw, y_bw = hall_cy - hall_d * 0.5, hall_cy + hall_d * 0.5
    b.add_box(0.0, hall_cy, z0, hall_w, hall_d, wall_h, "wall_timber_weathered", top_region="timber_walnut_aged", fit_v=True)
    b.add_box(0.0, hall_cy, z0, hall_w + 0.04, hall_d + 0.04, 0.44, "wall_timber_plaster_trim", fit_v=True)
    for cx_p in (-hall_w * 0.5, -1.60, 1.60, hall_w * 0.5):
        for cy_p in (y_fw, y_bw):
            b.add_box(cx_p, cy_p, z0, 0.20, 0.20, wall_h, "timber_walnut_aged")
    for cx_s in (-hall_w * 0.5, hall_w * 0.5):
        b.add_box(cx_s, hall_cy, z0, 0.20, 0.20, wall_h, "timber_walnut_aged")

    b.add_panel_relief(0.0, y_fw - 0.05, z0 + 0.02, 1.64, 0.12, 1.98, "-Y", "door_cottage_wood")
    b.add_panel_relief(-2.05, y_fw - 0.05, z0 + 0.76, 1.44, 0.12, 1.22, "-Y", "window_bars_lit")
    b.add_panel_relief(2.05, y_fw - 0.05, z0 + 0.76, 1.44, 0.12, 1.22, "-Y", "window_bars_lit")
    b.add_panel_relief(-1.75, y_bw + 0.05, z0 + 0.76, 1.46, 0.12, 1.22, "+Y", "window_bars_lit")
    b.add_panel_relief(1.75, y_bw + 0.05, z0 + 0.76, 1.46, 0.12, 1.22, "+Y", "window_bars_lit")
    b.add_panel_relief(-hall_w * 0.5 - 0.05, hall_cy, z0 + 0.76, 1.44, 0.12, 1.20, "-X", "window_bars_lit")
    b.add_panel_relief(hall_w * 0.5 + 0.05, hall_cy, z0 + 0.76, 1.44, 0.12, 1.20, "+X", "window_bars_lit")

    sx_c, sy_c = 2.55, y_fw - 0.38
    for dx in (-0.48, 0.48):
        for dy in (-0.20, 0.20):
            b.add_box(sx_c + dx, sy_c + dy, 0.0, 0.07, 0.07, 1.76, "timber_walnut_aged")
    for sz in (0.44, 0.88, 1.32, 1.72):
        b.add_box(sx_c, sy_c, sz, 1.04, 0.48, 0.06, "timber_cedar_rustic")

    for px in (-1.30, 1.30):
        b.add_cylinder((px, y_fw - 0.62, z0), (px, y_fw - 0.62, z_top - 0.34), 0.08, 0.075, 6, "timber_walnut_aged")
    b.add_box(0.0, y_fw - 0.40, z_top - 0.34, 3.00, 0.74, 0.12, "timber_cedar_rustic", top_region="roof_slate_weathered")
    b.add_curved_rustic_roof(0.0, hall_cy, z_top - 0.18, 7.95, 5.45, 2.18, "roof_mossy_autumn_tiles", corner_lift=0.20, gable_inset_x=0.72, gable_inset_y=0.84)
    return b


def build_shop_pavilion() -> ArchMeshBuilder:
    """3. Open-front Jiangnan village shop/teahouse (~6.2 x 4.4 x 4.2m)."""
    b = ArchMeshBuilder("shop_pavilion")
    sill_h = 0.24
    b.add_box(0.0, 0.0, 0.0, 5.4, 3.6, sill_h, "stone_foundation_rustic", top_region="porch_wood_deck")

    z0, wall_h = sill_h, 2.45
    z_top = z0 + wall_h
    x_p, y_f, y_b = 2.45, -1.55, 1.55
    # 4 corner + 2 mid timber pillars
    for px in (-x_p, x_p):
        for py in (y_f, y_b):
            b.add_box(px, py, z0, 0.18, 0.18, wall_h, "timber_walnut_aged")
    b.add_box(0.0, y_b, z0, 0.18, 0.18, wall_h, "timber_walnut_aged")
    # Solid back wall + rear glowing windows + half-depth side walls (leaving front open!)
    b.add_box(0.0, y_b + 0.02, z0, x_p * 2.0 + 0.12, 0.20, wall_h, "wall_timber_weathered", fit_v=True)
    for wx in (-1.20, 1.20):
        b.add_panel_relief(wx, y_b + 0.14, z0 + 0.80, 1.35, 0.10, 1.15, "+Y", "window_bars_lit")
    for sx in (-x_p - 0.02, x_p + 0.02):
        b.add_box(sx, 0.35, z0, 0.18, 2.40, wall_h, "wall_timber_weathered", fit_v=True)
    # Front timber shop counter + wooden merchandise display shelf + jars + hanging crimson shop banners!
    b.add_box(0.0, y_f + 0.30, z0, 4.55, 0.62, 0.92, "timber_cedar_rustic", top_region="porch_wood_deck")
    b.add_box(0.0, y_f + 0.28, z0 + 0.92, 4.70, 0.72, 0.08, "timber_walnut_aged")
    b.add_earthenware_jar(-1.55, y_f + 0.26, z0 + 1.00, scale=0.68)
    b.add_earthenware_jar(-1.05, y_f + 0.26, z0 + 1.00, scale=0.58)
    b.add_box(1.35, y_f + 0.26, z0 + 1.00, 0.44, 0.38, 0.34, "crate_and_burlap")
    # Rear merchandise shelf inside shop
    b.add_box(0.0, y_b - 0.36, z0 + 1.10, 4.20, 0.42, 0.08, "timber_cedar_rustic")
    b.add_earthenware_jar(-0.6, y_b - 0.36, z0 + 1.18, scale=0.62)
    b.add_earthenware_jar(0.5, y_b - 0.36, z0 + 1.18, scale=0.62)
    # Top front frieze lintel + warm hanging shop lantern + side crimson tea/merchant banner
    b.add_box(0.0, y_f, z_top - 0.20, 5.10, 0.18, 0.20, "timber_walnut_aged")
    b.add_hanging_paper_lantern(0.0, y_f - 0.14, z_top - 0.20, scale=0.85)
    b.add_box(x_p + 0.32, y_f, z_top - 0.22, 0.62, 0.06, 0.06, "timber_walnut_aged")
    b.add_box(x_p + 0.44, y_f, z_top - 1.48, 0.42, 0.05, 1.24, "shop_banner_crimson", fit_u=True, fit_v=True)

    b.add_curved_rustic_roof(0.0, 0.0, z_top - 0.16, 6.00, 4.25, 1.38, "roof_mossy_autumn_tiles", corner_lift=0.20, gable_inset_x=0.50, gable_inset_y=0.55)
    return b


def build_woodpile_shed() -> ArchMeshBuilder:
    """4. Rustic rough-plank woodshed (~4.8 x 2.8 x 2.5m)."""
    b = ArchMeshBuilder("woodpile_shed")
    h_f, h_b, x_p, y_f, y_b = 2.24, 1.66, 1.98, -0.95, 0.95
    for px in (-x_p, -0.66, 0.66, x_p):
        b.add_box(px, y_b, 0.0, 0.14, 0.14, h_b, "timber_walnut_aged")
    for px in (-x_p, x_p):
        b.add_box(px, y_f, 0.0, 0.15, 0.15, h_f, "timber_walnut_aged")
    b.add_box(0.0, y_f, h_f - 0.14, x_p * 2.0 + 0.26, 0.14, 0.14, "timber_walnut_aged")
    b.add_box(0.0, y_b, h_b - 0.14, x_p * 2.0 + 0.26, 0.14, 0.14, "timber_walnut_aged")
    b.add_box(0.0, y_b + 0.05, 0.0, x_p * 2.0 + 0.16, 0.10, h_b, "wall_timber_weathered", fit_v=True)
    for sx in (-x_p - 0.05, x_p + 0.05):
        b.add_box(sx, 0.0, 0.0, 0.10, y_b - y_f + 0.10, h_b, "wall_timber_weathered", fit_v=True)

    rw, rd, z_rf, z_rb, thick = 4.76, 2.78, 2.48, 1.72, 0.11
    x0, x1, y0, y1 = -rw * 0.5, rw * 0.5, -rd * 0.5, rd * 0.5
    b.add_quad_tiled((x0, y0, z_rf), (x1, y0, z_rf), (x1, y1, z_rb), (x0, y1, z_rb), "roof_rough_planks", fit_v=True)
    b.add_quad_tiled((x0, y1, z_rb - thick), (x1, y1, z_rb - thick), (x1, y0, z_rf - thick), (x0, y0, z_rf - thick), "timber_walnut_aged")
    b.add_quad_tiled((x0, y0, z_rf - thick), (x1, y0, z_rf - thick), (x1, y0, z_rf), (x0, y0, z_rf), "timber_cedar_rustic")
    b.add_quad_tiled((x1, y1, z_rb - thick), (x0, y1, z_rb - thick), (x0, y1, z_rb), (x1, y1, z_rb), "timber_walnut_aged")
    b.add_quad_tiled((x1, y0, z_rf - thick), (x1, y1, z_rb - thick), (x1, y1, z_rb), (x1, y0, z_rf), "timber_walnut_aged")
    b.add_quad_tiled((x0, y1, z_rb - thick), (x0, y0, z_rf - thick), (x0, y0, z_rf), (x0, y1, z_rb), "timber_walnut_aged")
    for t_b in (0.20, 0.78):
        b.add_box(0.0, y0 + t_b * (y1 - y0), z_rf + t_b * (z_rb - z_rf), rw + 0.04, 0.12, 0.06, "timber_cedar_rustic")

    for lz, ly, lx0, lx1, lr in [
        (0.16, 0.25, -1.82, 0.02, 0.155), (0.16, 0.25, 0.08, 1.78, 0.150),
        (0.44, 0.28, -1.78, -0.02, 0.145), (0.44, 0.28, 0.06, 1.72, 0.142),
        (0.71, 0.30, -1.68, -0.06, 0.135), (0.71, 0.30, 0.08, 1.62, 0.135),
        (0.96, 0.32, -1.52, -0.10, 0.125), (0.96, 0.32, 0.12, 1.48, 0.125),
        (0.15, -0.32, -1.45, 0.55, 0.145), (0.42, -0.30, -1.38, 0.48, 0.138), (0.67, -0.28, -1.25, 0.36, 0.128),
    ]:
        b.add_cylinder((lx0, ly, lz), (lx1, ly, lz), lr, lr * 0.96, 7, "mossy_log_bark", cap_region="woodpile_log_ends")
    for sx_s in (-1.30, 0.32, 1.55):
        b.add_cylinder((sx_s, -0.52, 0.0), (sx_s, -0.52, 0.92), 0.038, 0.034, 5, "timber_walnut_aged")
    b.add_cylinder((1.42, -0.45, 0.0), (1.42, -0.45, 0.52), 0.25, 0.23, 8, "mossy_log_bark", cap_region="woodpile_log_ends")
    return b


def build_village_gate_arch() -> ArchMeshBuilder:
    """5. Open-arch timber & tile village entrance gate (~5.6 x 2.2 x 4.8m, wide 3.8m walkthrough!)."""
    b = ArchMeshBuilder("village_gate_arch")
    # Twin sturdy gate piers spaced cleanly at x = +/-2.15m (inner clear opening = 3.80m wide, > 3.1m high!)
    for sx in (-1, 1):
        px = sx * 2.15
        # Carved stone base plinths
        b.add_box(px, 0.0, 0.0, 0.62, 0.88, 0.56, "stone_bridge_dressed")
        # Twin braced main vertical walnut columns per pier
        b.add_box(px, 0.0, 0.56, 0.30, 0.30, 2.95, "timber_walnut_aged")
        # Flanking buttress struts along Y for authentic Jiangnan pailou stability
        for sy in (-0.36, 0.36):
            b.add_cylinder((px, sy * 1.15, 0.50), (px, sy * 0.35, 1.85), 0.075, 0.068, 6, "timber_walnut_aged")
        # Diagonal knee-brace under main lintel beam
        b.add_cylinder((px - sx * 0.12, 0.0, 2.55), (px - sx * 0.72, 0.0, 3.16), 0.075, 0.075, 6, "timber_walnut_aged")

    # Overhead double tie-beams + carved gold-black village gate plaque facing both front & back!
    b.add_box(0.0, 0.0, 3.12, 4.90, 0.26, 0.24, "timber_walnut_aged")
    b.add_box(0.0, 0.0, 3.58, 4.70, 0.22, 0.20, "timber_walnut_aged")
    b.add_panel_relief(0.0, -0.14, 2.96, 1.95, 0.10, 0.68, "-Y", "plaque_village_gate")
    b.add_panel_relief(0.0, 0.14, 2.96, 1.95, 0.10, 0.68, "+Y", "plaque_village_gate")
    # Twin warm hanging lanterns flanking the open archway!
    b.add_hanging_paper_lantern(-1.55, -0.16, 3.12, scale=0.84)
    b.add_hanging_paper_lantern(1.55, -0.16, 3.12, scale=0.84)

    # Sweeping curved overhanging mossy-slate gatehouse roof peaking right at ~4.8m!
    b.add_curved_rustic_roof(0.0, 0.0, 3.56, 5.45, 2.15, 0.96, "roof_mossy_autumn_tiles", corner_lift=0.22, gable_inset_x=0.42, gable_inset_y=0.35, add_rafters=True, add_ridge=True)
    return b


def build_bridge_stone_arch() -> ArchMeshBuilder:
    """6. Low arched Jiangnan stone bridge (~4.2m W x 6.4m L, deck +0.22m center, 0.0m ends, piers -1.6m)."""
    b = ArchMeshBuilder("bridge_stone_arch")
    half_l = 3.20
    deck_w = 3.56
    parapet_w = 0.28  # Total outer width = 3.56 + 2*0.30 = 4.16m (~4.2m)

    def deck_z(y: float) -> float:
        u = min(1.0, abs(y) / half_l)
        return 0.22 * (1.0 - u * u)

    def arch_underside_z(y: float) -> float:
        u = min(1.0, abs(y) / 2.25)
        if abs(y) <= 2.25:
            return -0.52 + 0.48 * math.sqrt(max(0.0, 1.0 - u * u))
        return -0.52

    n_seg = 12
    for i in range(n_seg):
        ya = -half_l + (i / n_seg) * (2.0 * half_l)
        yb = -half_l + ((i + 1) / n_seg) * (2.0 * half_l)
        za, zb = deck_z(ya), deck_z(yb)
        ua, ub = min(za - 0.18, arch_underside_z(ya)), min(zb - 0.18, arch_underside_z(yb))
        x0, x1 = -deck_w * 0.5, deck_w * 0.5
        # Walkable cut-stone deck surface + arched spandrel side walls + vaulted underside!
        b.add_quad_tiled((x0, ya, za), (x1, ya, za), (x1, yb, zb), (x0, yb, zb), "stone_bridge_dressed")
        b.add_quad_tiled((x0, yb, ub), (x1, yb, ub), (x1, ya, ua), (x0, ya, ua), "stone_arch_voussoir")
        b.add_quad_tiled((x1, ya, ua), (x1, yb, ub), (x1, yb, zb), (x1, ya, za), "stone_arch_voussoir")
        b.add_quad_tiled((x0, yb, ub), (x0, ya, ua), (x0, ya, za), (x0, yb, zb), "stone_arch_voussoir")

    # Twin submerged heavy stone abutment piers descending cleanly to y = -1.60m!
    for py_c in (-2.55, 2.55):
        b.add_box(0.0, py_c, -1.60, deck_w + 0.54, 1.25, 1.62, "stone_foundation_rustic")

    # Low carved arched stone parapet railings & lotus-cap end posts along both sides (-X, +X)
    px_r = deck_w * 0.5 + parapet_w * 0.5
    for sx in (-1, 1):
        rx = sx * px_r
        for i in range(n_seg):
            ya = -half_l + (i / n_seg) * (2.0 * half_l)
            yb = -half_l + ((i + 1) / n_seg) * (2.0 * half_l)
            za, zb = deck_z(ya), deck_z(yb)
            ym, zm = 0.5 * (ya + yb), 0.5 * (za + zb)
            b.add_box(rx, ym, zm - 0.06, parapet_w, (yb - ya) + 0.03, 0.72, "stone_parapet_trim")
            b.add_box(rx, ym, zm + 0.66, parapet_w + 0.06, (yb - ya) + 0.03, 0.08, "stone_bridge_dressed")
        # Carved square stone newel pillars at ends & center of bridge
        for py_p in (-3.06, 0.0, 3.06):
            zp = deck_z(py_p)
            b.add_box(rx, py_p, zp - 0.04, 0.36, 0.36, 0.92, "stone_bridge_dressed")
            b.add_box(rx, py_p, zp + 0.88, 0.24, 0.24, 0.14, "stone_parapet_trim")
    return b


def build_bridge_wood_rustic() -> ArchMeshBuilder:
    """7. Low rustic wooden footbridge (~3.6m W x 5.6m L, deck +0.12m center, 0.0m ends, pilings -1.5m)."""
    b = ArchMeshBuilder("bridge_wood_rustic")
    half_l = 2.80
    deck_w = 3.26
    thick = 0.12

    def arch_z(y: float) -> float:
        u = min(1.0, abs(y) / half_l)
        return 0.12 * (1.0 - u * u)

    n_seg = 10
    for i in range(n_seg):
        ya, yb = -half_l + (i / n_seg) * (2.0 * half_l), -half_l + ((i + 1) / n_seg) * (2.0 * half_l)
        za, zb = arch_z(ya), arch_z(yb)
        x0, x1 = -deck_w * 0.5, deck_w * 0.5
        b.add_quad_tiled((x0, ya, za), (x1, ya, za), (x1, yb, zb), (x0, yb, zb), "wood_planks_bridge", rot90=True)
        b.add_quad_tiled((x0, yb, zb - thick), (x1, yb, zb - thick), (x1, ya, za - thick), (x0, ya, za - thick), "timber_walnut_aged")
        b.add_quad_tiled((x1, ya, za - thick), (x1, yb, zb - thick), (x1, yb, zb), (x1, ya, za), "timber_walnut_aged")
        b.add_quad_tiled((x0, yb, zb - thick), (x0, ya, za - thick), (x0, ya, za), (x0, yb, zb), "timber_walnut_aged")
        for sx in (-deck_w * 0.5 - 0.05, deck_w * 0.5 + 0.05):
            b.add_box(sx, 0.5 * (ya + yb), 0.5 * (za + zb) - 0.10, 0.13, (yb - ya) + 0.02, 0.14, "timber_walnut_aged")

    for gx in (-1.12, 1.12):
        for i in range(5):
            ya, yb = -2.40 + (i / 5.0) * 4.80, -2.40 + ((i + 1) / 5.0) * 4.80
            b.add_cylinder((gx, ya, arch_z(ya) - thick - 0.09), (gx, yb, arch_z(yb) - thick - 0.09), 0.11, 0.11, 6, "timber_walnut_aged")
        for py in (-1.75, 0.0, 1.75):
            b.add_cylinder((gx, py, -1.50), (gx, py, arch_z(py) - thick), 0.13, 0.12, 7, "mossy_log_bark")
    for py in (-1.75, 0.0, 1.75):
        b.add_box(0.0, py, arch_z(py) - thick - 0.18, deck_w, 0.15, 0.14, "timber_walnut_aged")

    rail_x = 1.72
    post_ys = [-2.65, -1.32, 0.0, 1.32, 2.65]
    for sx in (-1, 1):
        rx = sx * rail_x
        for py in post_ys:
            zb = arch_z(py)
            b.add_cylinder((rx, py, zb - 0.04), (rx, py, zb + 0.78), 0.06, 0.054, 6, "timber_walnut_aged")
        for i in range(len(post_ys) - 1):
            ya, yb = post_ys[i], post_ys[i + 1]
            b.add_cylinder((rx, ya, arch_z(ya) + 0.70), (rx, yb, arch_z(yb) + 0.70), 0.045, 0.045, 6, "timber_cedar_rustic")
            b.add_cylinder((rx, ya, arch_z(ya) + 0.36), (rx, yb, arch_z(yb) + 0.36), 0.035, 0.035, 6, "timber_cedar_rustic")
    return b


def build_courtyard_wall() -> ArchMeshBuilder:
    """8. Plastered Jiangnan courtyard wall with dark slate tile coping (~4.0 x 0.45 x 1.65m)."""
    b = ArchMeshBuilder("courtyard_wall")
    # Main X-tileable plastered wall over stone dado (4.0m W x 0.32m D x 1.42m H)
    b.add_box(0.0, 0.0, 0.0, 4.00, 0.32, 1.42, "wall_courtyard_plaster", fit_v=True)
    # Sloped double-sided dark mossy slate tile coping rooflet (4.0m W x 0.46m D, peaking at 1.65m!)
    x0, x1 = -2.00, 2.00
    ye, z_e, z_p = 0.23, 1.40, 1.60
    b.add_quad_tiled((x0, -ye, z_e), (x1, -ye, z_e), (x1, 0.0, z_p), (x0, 0.0, z_p), "roof_tile_coping_dark")
    b.add_quad_tiled((x1, ye, z_e), (x0, ye, z_e), (x0, 0.0, z_p), (x1, 0.0, z_p), "roof_tile_coping_dark")
    b.add_quad_tiled((x0, -ye, z_e - 0.06), (x1, -ye, z_e - 0.06), (x1, -ye, z_e), (x0, -ye, z_e), "roof_ridge_rustic")
    b.add_quad_tiled((x1, ye, z_e - 0.06), (x0, ye, z_e - 0.06), (x0, ye, z_e), (x1, ye, z_e), "roof_ridge_rustic")
    b.add_box(0.0, 0.0, z_p - 0.03, 4.00, 0.12, 0.08, "roof_ridge_rustic", fit_v=True, sub_uv=(0.0, 0.4, 1.0, 1.0))
    return b


def build_fence_wood() -> ArchMeshBuilder:
    """9. Rustic split-rail village fence (~2.6 x 0.16 x 0.92m)."""
    b = ArchMeshBuilder("fence_wood")
    for px in (-1.18, 0.0, 1.18):
        b.add_box(px, 0.0, 0.0, 0.12, 0.12, 0.92, "timber_walnut_aged")
    b.add_box(0.0, -0.04, 0.28, 2.60, 0.06, 0.10, "timber_cedar_rustic", rot90_sides=True)
    b.add_box(0.0, -0.04, 0.68, 2.60, 0.06, 0.10, "timber_cedar_rustic", rot90_sides=True)
    b.add_cylinder((-1.14, 0.04, 0.30), (-0.04, 0.04, 0.70), 0.032, 0.032, 5, "timber_cedar_rustic")
    b.add_cylinder((0.04, 0.04, 0.70), (1.14, 0.04, 0.30), 0.032, 0.032, 5, "timber_cedar_rustic")
    return b


def build_village_lamp_post() -> ArchMeshBuilder:
    """10. Slim rustic timber lantern post (~0.55 x 0.55 x 2.35m)."""
    b = ArchMeshBuilder("village_lamp_post")
    px = -0.06
    b.add_segmented_stalk([(px, 0.0, 0.0), (px, 0.0, 0.55), (px + 0.01, 0.0, 1.45), (px, 0.0, 2.34)], [0.082, 0.074, 0.064, 0.054], 7, "mossy_log_bark")
    b.add_cylinder((px, 0.0, 1.98), (px, 0.0, 2.18), 0.072, 0.072, 7, "timber_walnut_aged")
    b.add_box(px + 0.14, 0.0, 2.06, 0.34, 0.06, 0.06, "timber_walnut_aged")
    b.add_cylinder((px + 0.02, 0.0, 1.82), (px + 0.22, 0.0, 2.06), 0.026, 0.026, 5, "timber_walnut_aged")
    b.add_hanging_paper_lantern(px + 0.26, 0.0, 2.06, scale=1.0)
    return b


def build_wooden_cart() -> ArchMeshBuilder:
    """11. Rustic two-wheel spoked wooden village handcart (~1.8 x 1.3 x 1.05m)."""
    b = ArchMeshBuilder("wooden_cart")
    wheel_r, axle_x = 0.43, -0.22
    for wy in (-0.56, 0.56):
        b.add_cylinder((axle_x, wy - 0.08, wheel_r), (axle_x, wy + 0.08, wheel_r), 0.09, 0.09, 8, "timber_walnut_aged")
        for i in range(12):
            a0, a1 = (i / 12.0) * math.tau, ((i + 1) / 12.0) * math.tau
            p0 = (axle_x + math.cos(a0) * (wheel_r - 0.035), wy, wheel_r + math.sin(a0) * (wheel_r - 0.035))
            p1 = (axle_x + math.cos(a1) * (wheel_r - 0.035), wy, wheel_r + math.sin(a1) * (wheel_r - 0.035))
            b.add_cylinder(p0, p1, 0.038, 0.038, 6, "timber_walnut_aged")
            if i % 2 == 0:
                b.add_cylinder((axle_x, wy, wheel_r), p0, 0.024, 0.020, 5, "timber_cedar_rustic")
    b.add_cylinder((axle_x, -0.62, wheel_r), (axle_x, 0.62, wheel_r), 0.048, 0.048, 6, "timber_walnut_aged")

    bed_cx, bed_w, bed_d, z_bed = -0.31, 1.14, 0.92, 0.48
    b.add_box(bed_cx, 0.0, z_bed, bed_w, bed_d, 0.07, "wood_planks_bridge")
    b.add_box(bed_cx - bed_w * 0.5 + 0.04, 0.0, z_bed + 0.07, 0.07, bed_d, 0.46, "timber_cedar_rustic")
    for sy in (-bed_d * 0.5 + 0.04, bed_d * 0.5 - 0.04):
        b.add_box(bed_cx, sy, z_bed + 0.07, bed_w, 0.06, 0.34, "timber_cedar_rustic")
        for sx in (bed_cx - bed_w * 0.46, bed_cx + bed_w * 0.46):
            b.add_box(sx, sy, z_bed + 0.04, 0.08, 0.08, 0.48, "timber_walnut_aged")
    for sy in (-0.34, 0.34):
        b.add_cylinder((bed_cx - 0.20, sy, z_bed - 0.02), (0.88, sy, z_bed + 0.06), 0.036, 0.028, 6, "timber_cedar_rustic")
        b.add_box(0.28, sy, 0.0, 0.06, 0.06, z_bed, "timber_walnut_aged")
    b.add_earthenware_jar(bed_cx - 0.22, -0.14, z_bed + 0.07, scale=0.68)
    b.add_box(bed_cx + 0.16, 0.14, z_bed + 0.07, 0.36, 0.36, 0.28, "crate_and_burlap")
    return b


def build_carrot_garden_bed() -> ArchMeshBuilder:
    """12. Tilled dark-earth carrot garden plot (~3.4 x 2.0 x 0.45m, 100% opaque 3D leafy fronds!)."""
    b = ArchMeshBuilder("carrot_garden_bed")
    w, d = 3.4, 2.0
    b.add_box(0.0, -d * 0.5 + 0.06, 0.0, w, 0.12, 0.11, "timber_walnut_aged")
    b.add_box(0.0, d * 0.5 - 0.06, 0.0, w, 0.12, 0.11, "timber_walnut_aged")
    b.add_box(-w * 0.5 + 0.06, 0.0, 0.0, 0.12, d - 0.16, 0.11, "timber_walnut_aged")
    b.add_box(w * 0.5 - 0.06, 0.0, 0.0, 0.12, d - 0.16, 0.11, "timber_walnut_aged")
    b.add_box(0.0, 0.0, 0.0, w - 0.20, d - 0.20, 0.09, "soil_tilled_garden")

    row_ys = [-0.56, 0.0, 0.56]
    for ry in row_ys:
        x0, x1, zb, zt = -1.52, 1.52, 0.08, 0.17
        b.add_quad_tiled((x0, ry - 0.24, zb), (x1, ry - 0.24, zb), (x1, ry - 0.13, zt), (x0, ry - 0.13, zt), "soil_tilled_garden")
        b.add_quad_tiled((x1, ry + 0.24, zb), (x0, ry + 0.24, zb), (x0, ry + 0.13, zt), (x1, ry + 0.13, zt), "soil_tilled_garden")
        b.add_quad_tiled((x0, ry - 0.13, zt), (x1, ry - 0.13, zt), (x1, ry + 0.13, zt), (x0, ry + 0.13, zt), "soil_tilled_garden")

    for r_i, ry in enumerate(row_ys):
        for c_i, cx in enumerate((-1.20, -0.60, 0.0, 0.60, 1.20)):
            px = cx + ((r_i * 5 + c_i * 11) % 5 - 2) * 0.03
            py = ry + ((r_i * 7 + c_i * 3) % 5 - 2) * 0.02
            b.add_cylinder((px, py, 0.13), (px, py, 0.22), 0.052, 0.038, 6, "carrot_orange_skin")
            # 5 radiating 3D faceted emerald frond stalks per carrot (100% opaque `ws3d_arch_trim`!)
            for k in range(5):
                ang = (k / 5.0) * math.tau + (r_i + c_i) * 0.4
                b.add_cylinder((px, py, 0.21), (px + math.cos(ang) * 0.15, py + math.sin(ang) * 0.15, 0.43), 0.028, 0.012, 4, "carrot_leaf_opaque")
    return b


def build_well_stone() -> ArchMeshBuilder:
    """13. Jiangnan octagonal village stone well with windlass & mini tiled roof (~1.6 x 1.6 x 2.2m)."""
    b = ArchMeshBuilder("well_stone")
    # Octagonal stepped stone base pad & cylindrical stone curb wall (r=0.58m, h=0.78m)
    b.add_cylinder((0.0, 0.0, 0.0), (0.0, 0.0, 0.12), 0.78, 0.76, 8, "stone_foundation_rustic")
    # Outer 8-segment thick stone well ring (built from 8 curved walls so interior shows water!)
    sides = 8
    r_out, r_in, z_wall = 0.58, 0.42, 0.78
    for i in range(sides):
        j = (i + 1) % sides
        a0, a1 = (i / sides) * math.tau, (j / sides) * math.tau
        ox0, oy0, ox1, oy1 = math.cos(a0) * r_out, math.sin(a0) * r_out, math.cos(a1) * r_out, math.sin(a1) * r_out
        ix0, iy0, ix1, iy1 = math.cos(a0) * r_in, math.sin(a0) * r_in, math.cos(a1) * r_in, math.sin(a1) * r_in
        b.add_quad_tiled((ox0, oy0, 0.10), (ox1, oy1, 0.10), (ox1, oy1, z_wall), (ox0, oy0, z_wall), "stone_bridge_dressed")
        b.add_quad_tiled((ix1, iy1, 0.36), (ix0, iy0, 0.36), (ix0, iy0, z_wall), (ix1, iy1, z_wall), "stone_foundation_rustic")
        b.add_quad_tiled((ox0, oy0, z_wall), (ox1, oy1, z_wall), (ix1, iy1, z_wall), (ix0, iy0, z_wall), "stone_parapet_trim")
    # Recessed deep shimmering well water disc inside well
    b.add_cylinder((0.0, 0.0, 0.34), (0.0, 0.0, 0.44), r_in + 0.01, r_in + 0.01, 8, "well_water_deep")

    # Twin timber side posts supporting windlass roller, rope, bucket & mini tiled rooflet!
    for sx in (-0.64, 0.64):
        b.add_box(sx, 0.0, 0.08, 0.13, 0.13, 1.72, "timber_walnut_aged")
    b.add_cylinder((-0.68, 0.0, 1.38), (0.76, 0.0, 1.38), 0.065, 0.065, 8, "timber_cedar_rustic")
    b.add_cylinder((0.76, 0.0, 1.38), (0.76, 0.0, 1.56), 0.028, 0.028, 5, "iron_dark_metal")
    b.add_cylinder((0.0, 0.0, 0.92), (0.0, 0.0, 1.38), 0.016, 0.016, 5, "tent_hemp_cloth")
    b.add_cylinder((0.0, 0.0, 0.78), (0.0, 0.0, 1.02), 0.12, 0.15, 7, "timber_cedar_rustic")
    # Charming miniature pitched tiled well rooflet peaking right at ~2.20m!
    b.add_curved_rustic_roof(0.0, 0.0, 1.72, 1.56, 1.36, 0.44, "roof_slate_weathered", corner_lift=0.08, slab_thick=0.07, add_gable_walls=False, add_rafters=False, add_ridge=True)
    return b


def build_signpost_wood() -> ArchMeshBuilder:
    """14. Wooden directional village signpost (~0.9 x 0.3 x 1.9m)."""
    b = ArchMeshBuilder("signpost_wood")
    # Small grounding base stones
    b.add_cylinder((0.0, 0.0, 0.0), (0.0, 0.0, 0.18), 0.17, 0.14, 7, "stone_foundation_rustic")
    # Rustic vertical cedar post rising to 1.90m
    b.add_box(0.0, 0.0, 0.0, 0.12, 0.12, 1.90, "timber_walnut_aged")
    # Twin solid 3D pointed wooden directional signboards (upper pointing +X, lower pointing -X)
    b.add_box(0.16, -0.07, 1.44, 0.68, 0.05, 0.22, "signpost_board", rot90_sides=True)
    for y_face, flip_f in ((-0.095, False), (-0.045, True)):
        if not flip_f:
            b.add_tri((0.50, y_face, 1.44), (0.64, y_face, 1.55), (0.50, y_face, 1.66), "signpost_board")
        else:
            b.add_tri((0.50, y_face, 1.66), (0.64, y_face, 1.55), (0.50, y_face, 1.44), "signpost_board")
    b.add_quad_tiled((0.50, -0.095, 1.44), (0.50, -0.045, 1.44), (0.64, -0.045, 1.55), (0.64, -0.095, 1.55), "timber_walnut_aged")
    b.add_quad_tiled((0.64, -0.095, 1.55), (0.64, -0.045, 1.55), (0.50, -0.045, 1.66), (0.50, -0.095, 1.66), "timber_walnut_aged")

    b.add_box(-0.14, 0.07, 1.10, 0.64, 0.05, 0.20, "signpost_board", rot90_sides=True)
    for y_face, flip_f in ((0.095, False), (0.045, True)):
        if not flip_f:
            b.add_tri((-0.46, y_face, 1.10), (-0.58, y_face, 1.20), (-0.46, y_face, 1.30), "signpost_board")
        else:
            b.add_tri((-0.46, y_face, 1.30), (-0.58, y_face, 1.20), (-0.46, y_face, 1.10), "signpost_board")
    b.add_quad_tiled((-0.46, 0.045, 1.10), (-0.46, 0.095, 1.10), (-0.58, 0.095, 1.20), (-0.58, 0.045, 1.20), "timber_walnut_aged")
    b.add_quad_tiled((-0.58, 0.045, 1.20), (-0.58, 0.095, 1.20), (-0.46, 0.095, 1.30), (-0.46, 0.045, 1.30), "timber_walnut_aged")
    return b


def build_bandit_camp_tent() -> ArchMeshBuilder:
    """15. Weathered cloth lean-to / A-frame outlaw tent (~3.6 x 3.2 x 2.4m)."""
    b = ArchMeshBuilder("bandit_camp_tent")
    hw, hd, h_peak = 1.75, 1.55, 2.36
    # Ground anchor wooden stakes keeping minY === 0.000
    for py in (-hd + 0.12, hd - 0.12):
        for sx in (-hw + 0.06, hw - 0.06):
            b.add_box(sx, py, 0.0, 0.12, 0.12, 0.14, "timber_walnut_aged")
        b.add_cylinder((-hw + 0.06, py, 0.06), (0.08, py, h_peak), 0.056, 0.048, 6, "timber_walnut_aged")
        b.add_cylinder((hw - 0.06, py, 0.06), (-0.08, py, h_peak), 0.056, 0.048, 6, "timber_walnut_aged")
    b.add_cylinder((0.0, -hd - 0.06, h_peak - 0.14), (0.0, hd + 0.06, h_peak - 0.14), 0.065, 0.065, 6, "timber_walnut_aged")

    # Thick double-sided weathered hemp canvas slopes + closed back triangle (open front -Y!)
    t_off = 0.06
    b.add_quad_tiled((-hw, -hd, 0.04), (-hw, hd, 0.04), (0.0, hd, h_peak - 0.10), (0.0, -hd, h_peak - 0.10), "tent_hemp_cloth")
    b.add_quad_tiled((0.0, -hd, h_peak - 0.10 - t_off), (0.0, hd, h_peak - 0.10 - t_off), (-hw + t_off, hd, 0.04), (-hw + t_off, -hd, 0.04), "tent_hemp_cloth")
    b.add_quad_tiled((hw, hd, 0.04), (hw, -hd, 0.04), (0.0, -hd, h_peak - 0.10), (0.0, hd, h_peak - 0.10), "tent_hemp_cloth")
    b.add_quad_tiled((0.0, hd, h_peak - 0.10 - t_off), (0.0, -hd, h_peak - 0.10 - t_off), (hw - t_off, -hd, 0.04), (hw - t_off, hd, 0.04), "tent_hemp_cloth")
    b.add_tri((hw, hd, 0.04), (-hw, hd, 0.04), (0.0, hd, h_peak - 0.10), "tent_hemp_cloth")
    b.add_tri((-hw, hd - t_off, 0.04), (hw, hd - t_off, 0.04), (0.0, hd - t_off, h_peak - 0.10), "tent_hemp_cloth")

    # Interior outlaw supplies positioned clearly visible inside open front (-Y)
    b.add_box(-0.56, -0.35, 0.0, 0.64, 0.54, 0.48, "crate_and_burlap")
    b.add_box(-0.52, -0.38, 0.48, 0.48, 0.44, 0.36, "timber_cedar_rustic")
    b.add_earthenware_jar(0.48, -0.25, 0.0, scale=0.82)
    b.add_cylinder((0.12, -0.68, 0.16), (0.86, -0.68, 0.16), 0.16, 0.15, 7, "terracotta_and_cloth", sub_uv=(0.52, 0.02, 0.98, 0.48))
    return b


def build_bandit_palisade() -> ArchMeshBuilder:
    """16. Sharpened timber stakes outlaw palisade (~3.0 x 0.35 x 1.85m)."""
    b = ArchMeshBuilder("bandit_palisade")
    n_stakes = 11
    for i in range(n_stakes):
        sx = -1.38 + (i / (n_stakes - 1)) * 2.76
        sy = ((i * 5) % 3 - 1) * 0.03
        h_body = 1.38 + ((i * 7) % 5) * 0.06
        r_st = 0.115 + ((i * 3) % 3) * 0.008
        b.add_cylinder((sx, sy, 0.0), (sx, sy, h_body), r_st, r_st * 0.92, 6, "palisade_bark_stakes")
        # Sharpened wooden spear point cone tip!
        b.add_cylinder((sx, sy, h_body), (sx, sy, h_body + 0.26), r_st * 0.92, 0.015, 6, "timber_cedar_rustic")
    # Twin heavy horizontal lashed crossbars front & back
    b.add_box(0.0, -0.11, 0.48, 3.00, 0.09, 0.12, "timber_walnut_aged", rot90_sides=True)
    b.add_box(0.0, -0.11, 1.14, 3.00, 0.09, 0.12, "timber_walnut_aged", rot90_sides=True)
    b.add_box(0.0, 0.11, 0.80, 3.00, 0.08, 0.12, "timber_walnut_aged", rot90_sides=True)
    return b


def build_campfire_stone() -> ArchMeshBuilder:
    """17. Stone-ring campfire with charred logs & glowing red-orange emissive embers (~1.2 x 1.2 x 0.45m)."""
    b = ArchMeshBuilder("campfire_stone")
    # Glowing ember mound in center (emissive mapped!)
    b.add_cylinder((0.0, 0.0, 0.0), (0.0, 0.0, 0.14), 0.40, 0.28, 8, "campfire_embers_lit")
    b.has_emissive = True
    # Circle of 9 chunky hearth stones
    for i in range(9):
        ang = (i / 9.0) * math.tau
        r_ring = 0.47 + ((i % 2) * 0.03)
        sx, sy = math.cos(ang) * r_ring, math.sin(ang) * r_ring
        sh = 0.18 + ((i * 3) % 4) * 0.03
        sr = 0.13 + ((i * 5) % 3) * 0.02
        b.add_cylinder((sx, sy, 0.0), (sx, sy, sh), sr, sr * 0.78, 6, "stone_foundation_rustic")
    # 5 crossed charred firewood logs teepee-stacked over glowing embers!
    for i in range(5):
        ang = (i / 5.0) * math.tau + 0.2
        p0 = (math.cos(ang) * 0.36, math.sin(ang) * 0.36, 0.08)
        p1 = (-math.cos(ang) * 0.12, -math.sin(ang) * 0.12, 0.42 + (i % 2) * 0.03)
        b.add_cylinder(p0, p1, 0.058, 0.044, 6, "charred_wood_logs", cap_region="woodpile_log_ends")
    return b


WS_MODULAR_BUILDERS: Dict[str, Tuple[str, Callable[[], ArchMeshBuilder]]] = {
    "hall_martial_2f": ("building", build_hall_martial_2f),
    "house_cottage_1f": ("building", build_house_cottage_1f),
    "shop_pavilion": ("building", build_shop_pavilion),
    "woodpile_shed": ("building", build_woodpile_shed),
    "village_gate_arch": ("building", build_village_gate_arch),
    "bridge_stone_arch": ("bridge", build_bridge_stone_arch),
    "bridge_wood_rustic": ("bridge", build_bridge_wood_rustic),
    "courtyard_wall": ("wall", build_courtyard_wall),
    "fence_wood": ("fence", build_fence_wood),
    "village_lamp_post": ("lantern", build_village_lamp_post),
    "wooden_cart": ("prop", build_wooden_cart),
    "carrot_garden_bed": ("prop", build_carrot_garden_bed),
    "well_stone": ("prop", build_well_stone),
    "signpost_wood": ("prop", build_signpost_wood),
    "bandit_camp_tent": ("building", build_bandit_camp_tent),
    "bandit_palisade": ("fence", build_bandit_palisade),
    "campfire_stone": ("prop", build_campfire_stone),
}
