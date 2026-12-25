"""Detailed looks for the parts a learner sees most (cars, drones, boards, sensors).

A recipe draws one part from scratch with the `Kit` below, in the part's own frame (metres,
three.js axes: +x forward, +y up, +z right), inside the catalog part's bounding box. When a
part has a recipe, generate.py uses it instead of the styled primitives; parts without one keep
the generic look. The physics never sees any of this: it keeps the catalog primitives.

Keep each recipe within its catalog size (check.py fails a model that is more than a few
millimetres smaller or larger) and keep the shapes simple enough for the web (a few thousand
triangles per part).
"""

import math

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

# Colours that read as the real parts.
PCB_BLUE = "#1d5fa8"
PCB_GREEN = "#1f6b3a"
PCB_BLACK = "#1c1c1c"
PCB_RED = "#b3261e"
PCB_PURPLE = "#5b2a86"
SILVER = "#c8ccd2"
ALU = "#b8bec6"
DARK = "#202022"
BLACK = "#121214"
RUBBER = "#151515"
BRASS = "#c9a227"
GOLD = "#d4a72c"
WHITE = "#f2f2f2"
CARBON = "#1e1e20"
COPPER = "#b87333"


def q_axis(axis, angle):
    """Quaternion (x, y, z, w) for a rotation about a three.js axis."""
    v = Vector(axis).normalized()
    q = Quaternion(v, angle)
    return (q.x, q.y, q.z, q.w)


def q_mul(a, b):
    qa = Quaternion((a[3], a[0], a[1], a[2]))
    qb = Quaternion((b[3], b[0], b[1], b[2]))
    q = qa @ qb
    return (q.x, q.y, q.z, q.w)


ID = (0, 0, 0, 1)
# A cylinder is built along +y; these lay it along x or z.
ALONG_X = q_axis((0, 0, 1), math.pi / 2)
ALONG_Z = q_axis((1, 0, 0), math.pi / 2)


class Kit:
    """Shape helpers for recipes. Every call adds one finished object."""

    def __init__(self, g, part):
        self.g = g  # the generate module (geometry builders, materials, place)
        self.part = part
        self.objects = []
        self.n = 0

    def _add(self, bm, color, kind, at, rot, bevel_w=0.0, smooth_angle=35):
        self.n += 1
        name = f"{self.part['id']}_r{self.n}"
        obj = self.g.new_object(name, self.g.mesh_from(bm, name))
        obj.data.materials.append(self.g.material(color, kind))
        self.g.place(obj, at, rot)
        if bevel_w > 0:
            m = obj.modifiers.new("bevel", "BEVEL")
            m.width = bevel_w
            m.segments = 2
            m.limit_method = "ANGLE"
            m.angle_limit = math.radians(40)
            m.harden_normals = True
            for p in obj.data.polygons:
                p.use_smooth = True
        else:
            with bpy.context.temp_override(object=obj, selected_editable_objects=[obj], active_object=obj):
                bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth_angle))
        self.objects.append(obj)
        return obj

    # Basic solids ---------------------------------------------------------------------------

    def box(self, size, at, color, kind="plastic", rot=ID, bevel=None):
        bm = self.g.build_box(*size)
        b = min(size) * 0.18 if bevel is None else bevel
        return self._add(bm, color, kind, at, rot, bevel_w=min(b, 0.0015))

    def cyl(self, r, h, at, color, kind="plastic", rot=ID, segs=None, r2=None, bevel=None):
        segs = segs or max(12, min(48, int(r * 1400)))
        bm = self.g.build_cylinder(r, h, segs, r2=r2)
        b = min(r, h) * 0.15 if bevel is None else bevel
        return self._add(bm, color, kind, at, rot, bevel_w=min(b, 0.001))

    def sphere(self, r, at, color, kind="plastic", segs=24):
        bm = self.g.build_sphere(r, segs)
        return self._add(bm, color, kind, at, ID)

    def capsule(self, r, h, at, color, kind="plastic", rot=ID, segs=20):
        bm = self.g.build_capsule(r, h, segs)
        return self._add(bm, color, kind, at, rot)

    def torus(self, r, tube, at, color, kind="plastic", rot=ID, segs=32):
        bm = self.g.build_torus(r, tube, segs)
        return self._add(bm, color, kind, at, rot)

    def slab(self, points, h, at, color, kind="plastic", rot=ID, bevel=None):
        """An outline in the x-z plane, extruded `h` along y."""
        bm = self.g.build_extrude(points, h)
        b = h * 0.3 if bevel is None else bevel
        return self._add(bm, color, kind, at, rot, bevel_w=min(b, 0.0012))

    def tube(self, r_out, r_in, h, at, color, kind="plastic", rot=ID, segs=32):
        """A hollow cylinder along y (a rim, a duct, a bearing)."""
        bm = bmesh.new()
        outer, inner = [], []
        for y in (-h / 2, h / 2):
            outer.append([bm.verts.new((r_out * math.cos(a), y, r_out * math.sin(a))) for a in _angles(segs)])
            inner.append([bm.verts.new((r_in * math.cos(a), y, r_in * math.sin(a))) for a in _angles(segs)])
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((outer[0][i], outer[0][j], outer[1][j], outer[1][i]))
            bm.faces.new((inner[0][j], inner[0][i], inner[1][i], inner[1][j]))
            bm.faces.new((outer[1][i], outer[1][j], inner[1][j], inner[1][i]))
            bm.faces.new((outer[0][j], outer[0][i], inner[0][i], inner[0][j]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return self._add(bm, color, kind, at, rot)

    def blade(self, length, chord_root, chord_tip, thick, twist, at, color, kind="plastic", rot=ID, sweep=0.0):
        """A propeller or rotor blade along +x from the hub, twisted from root to tip."""
        bm = bmesh.new()
        n = 10
        rings = []
        for i in range(n + 1):
            t = i / n
            x = t * length
            c = chord_root + (chord_tip - chord_root) * t
            # Rounded tip: shrink the chord in the last 15 %.
            if t > 0.85:
                c *= math.cos((t - 0.85) / 0.15 * math.pi / 2) * 0.9 + 0.1
            a = twist * (1 - t)
            th = thick * (1 - 0.6 * t)
            zoff = sweep * t * t
            ring = []
            # A flat airfoil-ish section: 6 points around (chord along z, thickness along y).
            for (u, v) in ((-0.5, 0), (-0.2, 0.6), (0.3, 0.5), (0.5, 0), (0.2, -0.35), (-0.3, -0.3)):
                z, y = u * c, v * th
                # Pitch the section about x.
                yr = y * math.cos(a) - z * math.sin(a)
                zr = y * math.sin(a) + z * math.cos(a)
                ring.append(bm.verts.new((x, yr, zr + zoff)))
            rings.append(ring)
        m = len(rings[0])
        for i in range(n):
            for k in range(m):
                k2 = (k + 1) % m
                bm.faces.new((rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]))
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return self._add(bm, color, kind, at, rot, smooth_angle=60)

    def tyre(self, r, w, at, rot, tread="block", color=RUBBER):
        """A rubber tyre around y with rounded shoulders and a tread pattern."""
        bm = bmesh.new()
        segs = max(32, min(64, int(r * 1500)))
        # Profile in (radius, y): sidewall, shoulder, tread.
        rin = r * 0.62
        prof = [
            (rin, -w * 0.46),
            (r * 0.9, -w * 0.5),
            (r * 0.97, -w * 0.46),
            (r, -w * 0.36),
            (r, w * 0.36),
            (r * 0.97, w * 0.46),
            (r * 0.9, w * 0.5),
            (rin, w * 0.46),
        ]
        rings = [[bm.verts.new((pr * math.cos(a), py, pr * math.sin(a))) for (pr, py) in prof] for a in _angles(segs)]
        m = len(prof)
        for i in range(segs):
            j = (i + 1) % segs
            for k in range(m - 1):
                bm.faces.new((rings[i][k], rings[j][k], rings[j][k + 1], rings[i][k + 1]))
            bm.faces.new((rings[i][m - 1], rings[j][m - 1], rings[j][0], rings[i][0]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        self._add(bm, color, "rubber", at, rot, smooth_angle=50)
        # Tread lugs on the rolling surface, alternating left and right (all in one mesh).
        lugs = bmesh.new()
        n = max(16, min(36, int(r * 700)))
        depth = min(0.0022, r * 0.06)
        for i in range(n):
            a = 2 * math.pi * i / n
            for side in ((-1, 1) if tread == "block" else (0,)):
                lw = w * (0.34 if tread == "block" else 0.7)
                y = side * w * 0.19
                if tread == "block" and i % 2:
                    y = -y
                tmp = bmesh.new()
                bmesh.ops.create_cube(tmp, size=1.0)
                bmesh.ops.scale(tmp, vec=(depth * 2, lw, 2 * math.pi * r / n * 0.5), verts=tmp.verts)
                mat = Matrix.Rotation(-a, 4, "Y") @ Matrix.Translation((r + depth * 0.2, y, 0))
                bmesh.ops.transform(tmp, matrix=mat, verts=tmp.verts)
                _merge(lugs, tmp)
        self._add(lugs, color, "rubber", at, rot, smooth_angle=30)

    def ring_of(self, n, radius, make, phase=0.0):
        """Calls make(angle, x, z) n times around the y axis."""
        for i in range(n):
            a = phase + 2 * math.pi * i / n
            make(a, radius * math.cos(a), radius * math.sin(a))

    def pins(self, count, pitch, at, along="x", color=GOLD, length=0.006, strip=True):
        """A row of 2.54 mm header pins standing up (+y) on a black plastic strip."""
        bm = bmesh.new()
        for i in range(count):
            t = (i - (count - 1) / 2) * pitch
            tmp = bmesh.new()
            bmesh.ops.create_cube(tmp, size=1.0)
            bmesh.ops.scale(tmp, vec=(0.00064, length, 0.00064), verts=tmp.verts)
            off = (t, length / 2, 0) if along == "x" else (0, length / 2, t)
            bmesh.ops.translate(tmp, vec=off, verts=tmp.verts)
            _merge(bm, tmp)
        self._add(bm, color, "brass", at, ID, smooth_angle=30)
        if strip:
            L = count * pitch
            size = (L, 0.0025, 0.0025) if along == "x" else (0.0025, 0.0025, L)
            self.box(size, (at[0], at[1] + 0.00125, at[2]), BLACK, "plastic", bevel=0.0003)

    def female_header(self, count, pitch, at, along="x"):
        L = count * pitch
        size = (L, 0.0085, 0.0025) if along == "x" else (0.0025, 0.0085, L)
        self.box(size, (at[0], at[1] + 0.00425, at[2]), BLACK, "plastic", bevel=0.0003)

    def chip(self, size, at, color=BLACK, legs=True, rot=ID):
        """An IC package with gull-wing legs on its long sides."""
        self.box(size, at, color, "plastic", rot=rot, bevel=0.0002)
        if not legs:
            return
        sx, sy, sz = size
        n = max(2, int(sx / 0.00127))
        bm = bmesh.new()
        for side in (-1, 1):
            for i in range(n):
                t = (i - (n - 1) / 2) * (sx / n)
                tmp = bmesh.new()
                bmesh.ops.create_cube(tmp, size=1.0)
                bmesh.ops.scale(tmp, vec=(0.0004, 0.0004, 0.0012), verts=tmp.verts)
                bmesh.ops.translate(tmp, vec=(t, -sy * 0.3, side * (sz / 2 + 0.0005)), verts=tmp.verts)
                _merge(bm, tmp)
        self._add(bm, SILVER, "metal", at, rot, smooth_angle=30)

    def screw(self, at, r=0.0012, rot=ID, color=SILVER):
        self.cyl(r, r * 0.7, at, color, "metal", rot=rot, segs=12, bevel=r * 0.3)


def _angles(n):
    return [2 * math.pi * i / n for i in range(n)]


def _merge(dst, src):
    me = bpy.data.meshes.new("tmp")
    src.to_mesh(me)
    src.free()
    dst.from_mesh(me)
    bpy.data.meshes.remove(me)


def frame_quat(part, idx=0):
    p = part["primitives"][idx]
    return tuple(p["rot"])


# ---------------------------------------------------------------------------------------------
# Wheels


def wheel_rim(k, r, w, at, rot, color, spokes=6):
    """A rim with a hub and spokes, inside a tyre of outer radius r and width w."""
    rr = r * 0.62
    k.tube(rr, rr * 0.86, w * 0.84, at, color, "plastic", rot=rot, segs=40)
    # Hub (axis along the wheel axis) and spokes.
    k.cyl(r * 0.2, w * 0.9, at, color, "plastic", rot=rot, segs=24)
    k.cyl(r * 0.08, w * 0.96, at, SILVER, "metal", rot=rot, segs=12)
    q = Quaternion((rot[3], rot[0], rot[1], rot[2]))
    for i in range(spokes):
        a = 2 * math.pi * i / spokes
        # A spoke in the wheel plane (local x-z), from the hub to the rim.
        mid = (r * 0.2 + rr * 0.86) / 2
        local = Vector((mid * math.cos(a), 0, mid * math.sin(a)))
        wpos = q @ local
        srot = q_mul(rot, q_axis((0, 1, 0), -a))
        k.box(
            (rr * 0.86 - r * 0.18, w * 0.5, r * 0.11),
            (at[0] + wpos.x, at[1] + wpos.y, at[2] + wpos.z),
            color,
            "plastic",
            rot=srot,
            bevel=0.0005,
        )


def r_wheel_plain(k, part):
    p = part["primitives"][0]
    r, w = p["radius"], p["height"]
    rim = part["primitives"][1]["color"] if len(part["primitives"]) > 1 else "#f5c518"
    k.tyre(r, w, p["at"], p["rot"], tread="block")
    wheel_rim(k, r, w, p["at"], p["rot"], rim, spokes=6)


def r_wheel_rc(k, part):
    p = part["primitives"][0]
    r, w = p["radius"], p["height"]
    k.tyre(r, w, p["at"], p["rot"], tread="block")
    wheel_rim(k, r, w, p["at"], p["rot"], "#d8dade", spokes=5)
    # A hex nut in the middle.
    q = Quaternion((p["rot"][3], p["rot"][0], p["rot"][1], p["rot"][2]))
    off = q @ Vector((0, w * 0.47, 0))
    k.cyl(r * 0.11, w * 0.1, (p["at"][0] + off.x, p["at"][1] + off.y, p["at"][2] + off.z), SILVER, "metal", rot=p["rot"], segs=6)


def r_wheel_bike(k, part):
    p = part["primitives"][1]
    r, w = p["radius"], p["height"]
    k.tyre(r, w, p["at"], p["rot"], tread="rib")
    q = Quaternion((p["rot"][3], p["rot"][0], p["rot"][1], p["rot"][2]))
    k.tube(r * 0.85, r * 0.8, w * 0.7, p["at"], SILVER, "metal", rot=p["rot"], segs=48)
    k.cyl(r * 0.08, w * 1.0, p["at"], SILVER, "metal", rot=p["rot"], segs=16)
    for i in range(16):
        a = 2 * math.pi * i / 16
        mid = r * 0.45
        local = Vector((mid * math.cos(a), (0.2 if i % 2 else -0.2) * w, mid * math.sin(a)))
        wp = q @ local
        k.box((r * 0.76, 0.0006, 0.0006), (p["at"][0] + wp.x, p["at"][1] + wp.y, p["at"][2] + wp.z), SILVER, "metal", rot=q_mul(p["rot"], q_axis((0, 1, 0), -a)), bevel=0)


def r_wheel_rollers(k, part):
    """Mecanum and omni wheels: a two-plate hub with barrel rollers around it."""
    hub = part["primitives"][0]
    r, w = hub["radius"], hub["height"]
    q = Quaternion((hub["rot"][3], hub["rot"][0], hub["rot"][1], hub["rot"][2]))
    for side in (-1, 1):
        off = q @ Vector((0, side * w * 0.42, 0))
        k.cyl(r * 0.78, w * 0.12, (hub["at"][0] + off.x, hub["at"][1] + off.y, hub["at"][2] + off.z), "#2a2a2c", "metal", rot=hub["rot"], segs=40)
    k.cyl(r * 0.3, w * 0.9, hub["at"], "#2a2a2c", "metal", rot=hub["rot"], segs=24)
    k.cyl(r * 0.1, w * 0.95, hub["at"], SILVER, "metal", rot=hub["rot"], segs=12)
    for prim in part["primitives"][1:]:
        if prim["shape"] != "capsule":
            continue
        rr, hh = prim["radius"], prim["height"]
        # A barrel roller: a capsule in rubber, a little fatter in the middle.
        k.capsule(rr * 1.05, hh, prim["at"], "#3c3c3e", "rubber", rot=prim["rot"])
        k.cyl(rr * 0.35, hh + rr * 2.1, prim["at"], SILVER, "metal", rot=prim["rot"], segs=10)


def r_track(k, part):
    """A tank track: drive sprocket, idler, road wheels and a loop of track shoes."""
    prims = part["primitives"]
    front, rear = prims[2], prims[3]
    r, w = front["radius"], front["height"]
    x0, x1 = rear["at"][0], front["at"][0]
    # Wheels inside the loop.
    for at in (front["at"], rear["at"]):
        k.cyl(r * 0.78, w * 0.8, at, "#3a3f2e", "metal", rot=front["rot"], segs=24)
        k.cyl(r * 0.3, w * 0.86, at, SILVER, "metal", rot=front["rot"], segs=12)
    for i in range(3):
        x = x0 + (x1 - x0) * (i + 1) / 4
        k.cyl(r * 0.5, w * 0.7, (x, -r + r * 0.5 + 0.004, 0), "#3a3f2e", "metal", rot=front["rot"], segs=20)
    # Shoes around a stadium path.
    straight = x1 - x0
    perim = 2 * straight + 2 * math.pi * r
    n = int(perim / 0.009)
    bm_shoes = bmesh.new()
    for i in range(n):
        s = perim * i / n
        if s < straight:
            x, y, a = x0 + s, -r, 0.0
        elif s < straight + math.pi * r:
            t = (s - straight) / r
            x, y, a = x1 + r * math.sin(t), -r * math.cos(t), t
        elif s < 2 * straight + math.pi * r:
            x, y, a = x1 - (s - straight - math.pi * r), r, math.pi
        else:
            t = (s - 2 * straight - math.pi * r) / r
            x, y, a = x0 - r * math.sin(t), r * math.cos(t), math.pi + t
        tmp = bmesh.new()
        bmesh.ops.create_cube(tmp, size=1.0)
        bmesh.ops.scale(tmp, vec=(0.0075, 0.0035, w), verts=tmp.verts)
        # Bmesh is in three.js axes here: rotate about z (the track turns in the x-y plane).
        bmesh.ops.transform(tmp, matrix=Matrix.Translation((x, y, 0)) @ Matrix.Rotation(a, 4, "Z"), verts=tmp.verts)
        _merge(bm_shoes, tmp)
    k._add(bm_shoes, RUBBER, "rubber", (0, 0, 0), ID, smooth_angle=30)


def r_caster_ball(k, part):
    pl = part["primitives"][0]
    k.box(pl["size"], pl["at"], ALU, "brushed", bevel=0.0006)
    for prim in part["primitives"][1:3]:
        k.cyl(prim["radius"], prim["height"], prim["at"], BRASS, "brass", segs=6)
    housing = part["primitives"][3]
    k.cyl(housing["radius"], housing["height"], housing["at"], BLACK, "plastic", segs=32)
    ball = part["primitives"][4]
    k.sphere(ball["radius"], ball["at"], "#d9dde2", "metal", segs=32)


# ---------------------------------------------------------------------------------------------
# Motors and servos


def r_motor_tt(k, part):
    """TT gear motor: yellow gearbox with screw bosses, a silver can motor and a double D shaft."""
    gb, can, shaft = part["primitives"]
    sx, sy, sz = gb["size"]
    k.box((sx, sy, sz), gb["at"], "#f5c518", "plastic", bevel=0.0012)
    # Raised screw bosses and the clip on the gearbox face.
    for x in (-sx * 0.32, sx * 0.32):
        k.cyl(0.0022, sz + 0.001, (x, -sy * 0.3, 0), "#e8b70f", "plastic", rot=ALONG_Z, segs=16)
        k.cyl(0.0012, sz + 0.0016, (x, -sy * 0.3, 0), SILVER, "metal", rot=ALONG_Z, segs=10)
    k.box((sx * 0.25, sy * 0.3, sz + 0.0012), (-sx * 0.05, sy * 0.25, 0), "#e8b70f", "plastic", bevel=0.0005)
    # The can motor with its end cap and two solder tabs.
    k.cyl(can["radius"], can["height"] * 0.86, (can["at"][0] + can["height"] * 0.07, 0, 0), "#c9ced5", "brushed", rot=can["rot"], segs=32)
    k.cyl(can["radius"] * 0.92, can["height"] * 0.14, (can["at"][0] - can["height"] * 0.43, 0, 0), BLACK, "plastic", rot=can["rot"], segs=32)
    for z in (-0.003, 0.003):
        k.box((0.0012, 0.004, 0.0018), (can["at"][0] - can["height"] * 0.5 - 0.0004, can["radius"] * 0.55, z), COPPER, "brass", bevel=0)
    # The white output shaft (double D), across the gearbox.
    k.cyl(shaft["radius"], shaft["height"], shaft["at"], WHITE, "plastic", rot=shaft["rot"], segs=6)


def r_motor_can_gear(k, part):
    """A JGA25 / N20 style: a gearbox in brass, a can motor and a D shaft."""
    prims = part["primitives"]
    for prim in prims:
        if prim["shape"] == "cylinder" and prim["color"] == "#c9a227":
            k.cyl(prim["radius"], prim["height"], prim["at"], "#c2a14a", "brass", rot=prim["rot"], segs=32)
            # Two screws on the gearbox face.
            fx = prim["at"][0] + prim["height"] / 2
            for z in (-prim["radius"] * 0.6, prim["radius"] * 0.6):
                k.screw((fx + 0.0002, 0, z), r=0.0011, rot=ALONG_X)
        elif prim["shape"] == "cylinder" and prim["color"] == "#b8bec6":
            k.cyl(prim["radius"], prim["height"], prim["at"], "#c9ced5", "brushed", rot=prim["rot"], segs=32)
            ex = prim["at"][0] - prim["height"] / 2
            k.cyl(prim["radius"] * 0.9, 0.003, (ex - 0.0012, 0, 0), BLACK, "plastic", rot=ALONG_X, segs=24)
        elif prim["shape"] == "box":
            k.box(prim["size"], prim["at"], "#c2a14a" if prim["color"] == "#c9a227" else "#c9ced5", "brass" if prim["color"] == "#c9a227" else "brushed", bevel=0.0006)
        else:
            k.cyl(prim["radius"], prim["height"], prim["at"], SILVER, "metal", rot=prim["rot"], segs=8)


def r_servo(k, part):
    """A hobby servo: case with a flange and screw holes, a top gear dome, the spline and a horn."""
    body, flange, spline = part["primitives"]
    color = {"#2f6db5": "#2f6db5", "#222222": "#1d1d1f", "#1e3a5f": "#1e3a5f"}.get(body["color"], body["color"])
    sx, sy, sz = body["size"]
    k.box(body["size"], body["at"], color, "plastic", bevel=0.001)
    fx, fy, fz = flange["size"]
    k.box(flange["size"], flange["at"], color, "plastic", bevel=0.0005)
    # Holes in the flange (dark discs) at both ends.
    for x in (-(fx / 2 - (fx - sx) / 4), fx / 2 - (fx - sx) / 4):
        k.cyl(fz * 0.12, fy + 0.0002, (x, flange["at"][1], 0), BLACK, "plastic", segs=12)
    # The gear dome on top, around the output.
    top = body["at"][1] + sy / 2
    k.cyl(sz * 0.42, spline["at"][1] - top - spline["height"] / 2 + 0.0004, (spline["at"][0], (top + spline["at"][1] - spline["height"] / 2) / 2, 0), color, "plastic", segs=32)
    k.cyl(sz * 0.22, (spline["at"][1] - top) * 0.6, (spline["at"][0] - sx * 0.32, top + (spline["at"][1] - top) * 0.3, 0), color, "plastic", segs=24)
    # Output spline and a white single-arm horn.
    k.cyl(spline["radius"] * 0.5, spline["height"], spline["at"], "#e8e8e8", "metal", segs=16)
    k.cyl(spline["radius"], spline["height"] * 0.6, (spline["at"][0], spline["at"][1] + spline["height"] * 0.2, 0), WHITE, "plastic", segs=24)
    # Label band on the side.
    k.box((sx * 0.7, sy * 0.35, 0.0002), (0, body["at"][1], sz / 2 + 0.0001), "#e8e8e8", "plastic", bevel=0)
    # The three-wire lead leaving the case end.
    for i, c in enumerate(("#7a4a1f", "#c0392b", "#f39c12")):
        k.cyl(0.0006, 0.004, (-sx / 2 - 0.0018, -sy * 0.3, (i - 1) * 0.0013), c, "plastic", rot=ALONG_X, segs=8)


def r_stepper_nema17(k, part):
    body, shaft = part["primitives"]
    s, h, _ = body["size"]
    # Two black end caps and the laminated stack between them.
    k.box((s, h * 0.22, s), (0, h * 0.39, 0), "#1c1c1e", "metal", bevel=0.0015)
    k.box((s, h * 0.22, s), (0, -h * 0.39, 0), "#1c1c1e", "metal", bevel=0.0015)
    for i in range(9):
        y = -h * 0.28 + i * h * 0.07
        k.box((s * 0.985, h * 0.05, s * 0.985), (0, y, 0), "#3b3f45", "brushed", bevel=0.0008)
    # Pilot boss, shaft, corner screws, connector.
    k.cyl(0.011, 0.002, (0, h / 2 + 0.001, 0), "#1c1c1e", "metal", segs=40)
    k.cyl(shaft["radius"], shaft["height"], shaft["at"], SILVER, "metal", segs=16)
    for x in (-s * 0.37, s * 0.37):
        for z in (-s * 0.37, s * 0.37):
            k.cyl(0.0016, 0.001, (x, h / 2 + 0.0004, z), "#0d0d0d", "metal", segs=12)
    k.box((0.016, 0.006, 0.004), (0, -h * 0.2, s / 2 + 0.002), "#f2f2f2", "plastic", bevel=0.0004)


def r_bldc(k, part):
    """An outrunner: base with arms, a stator showing through the bell vents, a bell and a shaft."""
    bell, shaft = part["primitives"][:2]
    r, h = bell["radius"], bell["height"]
    y0 = bell["at"][1] - h / 2
    k.cyl(r * 0.92, h * 0.16, (0, y0 + h * 0.08, 0), "#202022", "metal", segs=40)
    # Copper windings visible in the gap.
    k.cyl(r * 0.86, h * 0.2, (0, y0 + h * 0.26, 0), COPPER, "brass", segs=36)
    # The bell: a coloured can with a darker top and vent slots.
    k.cyl(r, h * 0.62, (0, y0 + h * 0.67, 0), bell["color"], "metal", segs=48)
    k.cyl(r * 0.96, h * 0.04, (0, y0 + h * 0.99, 0), "#1a1a1a", "metal", segs=48)
    for i in range(6):
        a = 2 * math.pi * i / 6
        k.box((r * 0.55, h * 0.05, r * 0.16), (r * 0.5 * math.cos(a), y0 + h * 1.0, r * 0.5 * math.sin(a)), "#0a0a0a", "plastic", rot=q_axis((0, 1, 0), -a), bevel=0)
    k.cyl(shaft["radius"], shaft["height"], shaft["at"], SILVER, "metal", segs=16)
    k.cyl(shaft["radius"] * 1.8, shaft["height"] * 0.4, (0, shaft["at"][1] - shaft["height"] * 0.1, 0), SILVER, "metal", segs=6)


def r_prop(k, part):
    """A two-blade propeller with twisted, tapered blades and a hub."""
    hub, span = part["primitives"][0], part["primitives"][1]
    L = span["size"][0] / 2
    chord = span["size"][2]
    color = span["color"]
    k.cyl(hub["radius"], hub["height"], hub["at"], color, "plastic", segs=24)
    k.cyl(hub["radius"] * 0.4, hub["height"] * 1.05, hub["at"], SILVER, "metal", segs=12)
    ccw = part["id"].endswith("-ccw")
    twist = math.radians(-24 if ccw else 24)
    for side in (0, 1):
        rot = q_axis((0, 1, 0), math.pi * side)
        k.blade(L, chord * 1.0, chord * 0.75, span["size"][1] * 1.0, twist, (0, 0, 0), color, "plastic", rot=rot)


# ---------------------------------------------------------------------------------------------
# Boards and electronics


def board(k, part, color, build):
    """A PCB of the catalog size: the board, then `build(k, sx, sz, top)` adds components."""
    prim = part["primitives"][0]
    sx, sy, sz = prim["size"]
    t = 0.0016
    base = prim["at"][1] - sy / 2
    # The board sits at the bottom of the catalog box; components fill the height above it.
    k.box((sx, t, sz), (prim["at"][0], base + t / 2, prim["at"][2]), color, "pcb", bevel=0.0005)
    build(k, sx, sz, base + t, sy - t)


def r_uno(k, part):
    def build(k, sx, sz, top, room):
        # USB-B socket and the DC barrel jack at the back edge (-x).
        k.box((0.016, 0.011, 0.012), (-sx / 2 + 0.0065, top + 0.0055, -sz / 2 + 0.0095), SILVER, "metal", bevel=0.0006)
        k.box((0.014, 0.011, 0.009), (-sx / 2 + 0.006, top + 0.0055, sz / 2 - 0.0075), BLACK, "plastic", bevel=0.0008)
        # ATmega328P in its DIP socket, the crystal and the 16U2.
        k.chip((0.035, 0.004, 0.0075), (0.012, top + 0.002, 0.012), "#1a1a1a")
        k.box((0.011, 0.0035, 0.0045), (-0.006, top + 0.00175, -0.002), SILVER, "metal", bevel=0.001)
        k.chip((0.006, 0.0012, 0.006), (-0.019, top + 0.0006, -0.010), "#1a1a1a", legs=False)
        # Female headers along both long edges (z = ±).
        k.female_header(10, 0.00254, (0.010, top, -sz / 2 + 0.0025))
        k.female_header(8, 0.00254, (-0.014, top, -sz / 2 + 0.0025))
        k.female_header(8, 0.00254, (-0.008, top, sz / 2 - 0.0025))
        k.female_header(6, 0.00254, (0.018, top, sz / 2 - 0.0025))
        # Reset button, two capacitors, power LED.
        k.box((0.006, 0.003, 0.006), (-sx / 2 + 0.006, top + 0.0015, 0.004), "#d8d8d8", "metal", bevel=0.0005)
        k.cyl(0.0012, 0.0015, (-sx / 2 + 0.006, top + 0.0035, 0.004), "#b3261e", "plastic", segs=12)
        for z in (0.004, 0.0105):
            k.cyl(0.003, 0.006, (-0.024, top + 0.003, z), "#2b2b2b", "metal", segs=20)
        k.box((0.0016, 0.0008, 0.0008), (0.02, top + 0.0004, -0.004), "#4ade80", "gloss", bevel=0)
        # ICSP header.
        k.pins(3, 0.00254, (sx / 2 - 0.004, top, 0.0), along="z", length=0.006)

    board(k, part, "#1f78b4", build)


def r_nano(k, part):
    def build(k, sx, sz, top, room):
        k.chip((0.007, 0.0012, 0.007), (0.004, top + 0.0006, 0), "#1a1a1a")
        k.box((0.008, 0.004, 0.0075), (-sx / 2 + 0.003, top + 0.002, 0), SILVER, "metal", bevel=0.0006)
        k.box((0.004, 0.0025, 0.0045), (sx * 0.25, top + 0.00125, 0), "#d8d8d8", "metal", bevel=0.0004)
        for side in (-1, 1):
            k.pins(15, 0.00254, (0, top, side * (sz / 2 - 0.0013)), along="x", length=room)

    board(k, part, "#1f78b4", build)


def r_pico(k, part):
    def build(k, sx, sz, top, room):
        k.chip((0.007, 0.001, 0.007), (0.002, top + 0.0005, 0), "#1a1a1a")
        k.chip((0.004, 0.0009, 0.005), (-0.010, top + 0.00045, 0.003), "#1a1a1a", legs=False)
        k.box((0.008, 0.003, 0.0075), (-sx / 2 + 0.003, top + 0.0015, 0), SILVER, "metal", bevel=0.0006)
        k.box((0.0035, 0.0025, 0.0035), (-0.016, top + 0.00125, -0.006), WHITE, "plastic", bevel=0.0004)
        # Castellated edge pads.
        for side in (-1, 1):
            for i in range(20):
                x = (i - 9.5) * 0.00254
                k.box((0.0013, 0.00005, 0.0016), (x, top + 0.000025, side * (sz / 2 - 0.0008)), GOLD, "brass", bevel=0)
            # Soldered-on headers fill the part's height (the catalog keeps room for them).
            k.pins(20, 0.00254, (0, top, side * (sz / 2 - 0.0013)), along="x", length=room)

    board(k, part, "#1d7a44", build)


def r_esp32(k, part):
    def build(k, sx, sz, top, room):
        # The WROOM module with its RF shield can and the PCB antenna.
        k.box((0.018, 0.0008, 0.0175), (0.012, top + 0.0004, 0), "#1a1a1a", "pcb", bevel=0)
        k.box((0.0125, 0.0024, 0.0155), (0.009, top + 0.002, 0), "#cfd3d8", "brushed", bevel=0.0004)
        k.box((0.0055, 0.0003, 0.015), (0.0195, top + 0.0009, 0), "#c9a227", "brass", bevel=0)
        k.box((0.008, 0.003, 0.0075), (-sx / 2 + 0.003, top + 0.0015, 0), SILVER, "metal", bevel=0.0006)
        k.chip((0.004, 0.0012, 0.004), (-0.012, top + 0.0006, 0.004), "#1a1a1a", legs=False)
        for x in (-0.018, -0.012):
            k.box((0.004, 0.0018, 0.003), (x, top + 0.0009, -0.008), "#d8d8d8", "metal", bevel=0.0003)
        for side in (-1, 1):
            k.pins(19, 0.00254, (0, top, side * (sz / 2 - 0.0013)), along="x", length=room)

    board(k, part, "#1c1c1c", build)


def r_l298n(k, part):
    def build(k, sx, sz, top, room):
        # The big black heatsink with fins, standing up.
        hs_h = room * 0.95
        k.box((0.023, 0.003, 0.016), (0.002, top + 0.0015, 0.002), "#111111", "metal", bevel=0.0004)
        for i in range(7):
            z = -0.0055 + i * 0.0025
            k.box((0.023, hs_h, 0.0012), (0.002, top + hs_h / 2, z + 0.002), "#151515", "metal", bevel=0.0003)
        # Blue screw terminals: two at the motor sides, one 3-way for power.
        for (x, z, n) in ((-sx / 2 + 0.005, -sz / 2 + 0.006, 2), (-sx / 2 + 0.005, sz / 2 - 0.006, 2), (sx / 2 - 0.004, 0.0, 3)):
            along = "z" if x < 0 else "z"
            L = n * 0.005
            k.box((0.008, 0.009, L), (x, top + 0.0045, z), "#2d7fd3", "plastic", bevel=0.0006)
            for i in range(n):
                zz = z + (i - (n - 1) / 2) * 0.005
                k.cyl(0.0013, 0.0008, (x, top + 0.0094, zz), SILVER, "metal", segs=12)
        # The 78M05 regulator, capacitors and the jumper headers.
        k.box((0.007, 0.007, 0.0025), (sx / 2 - 0.01, top + 0.0035, -0.012), BLACK, "plastic", bevel=0.0003)
        for x, z in ((-0.006, -0.015), (-0.006, 0.015)):
            k.cyl(0.003, 0.008, (x, top + 0.004, z), "#1d3d8f", "plastic", segs=20)
        k.pins(6, 0.00254, (sx / 2 - 0.0025, top, 0.011), along="z", length=0.006)

    board(k, part, "#b3261e", build)


def r_small_board(k, part, color, chip=(0.004, 0.001, 0.004), pins=6):
    def build(k, sx, sz, top, room):
        k.chip(chip, (sx * 0.1, top + chip[1] / 2, 0), "#1a1a1a", legs=chip[0] > 0.005)
        n = min(pins, int(sz / 0.00254))
        k.pins(n, 0.00254, (-sx / 2 + 0.0015, top, 0), along="z", length=room)
        for i in range(2):
            k.box((0.0016, 0.0008, 0.0008), (sx * 0.3, top + 0.0004, (i - 0.5) * sz * 0.4), "#d4d4d4", "metal", bevel=0)

    board(k, part, color, build)


def r_esc(k, part):
    prim = part["primitives"][0]
    sx, sy, sz = prim["size"]
    # Heat-shrink wrapped ESC with a label and wires.
    k.box((sx * 0.8, sy, sz), prim["at"], prim["color"], "gloss", bevel=0.003)
    k.box((sx * 0.5, 0.0003, sz * 0.7), (0, prim["at"][1] + sy / 2 + 0.0002, 0), WHITE, "plastic", bevel=0)
    for i, c in enumerate(("#c0392b", "#111111")):
        k.cyl(0.0014, sx * 0.1, (-sx * 0.45, prim["at"][1], (i - 0.5) * 0.006), c, "rubber", rot=ALONG_X, segs=10)
    for i in range(3):
        k.cyl(0.0012, sx * 0.1, (sx * 0.45, prim["at"][1], (i - 1) * 0.005), "#111111", "rubber", rot=ALONG_X, segs=10)


# ---------------------------------------------------------------------------------------------
# Power


def r_aa4(k, part):
    """A 4 × AA holder: black tray, four cells (green wrap, silver ends), red and black leads."""
    prim = part["primitives"][0]
    sx, sy, sz = prim["size"]
    base = prim["at"][1] - sy / 2
    k.box((sx, sy * 0.35, sz), (0, base + sy * 0.175, 0), "#1b1b1b", "plastic", bevel=0.001)
    for wall in (-1, 1):
        k.box((sx, sy * 0.75, 0.0012), (0, base + sy * 0.375, wall * (sz / 2 - 0.0006)), "#1b1b1b", "plastic", bevel=0.0004)
    cell_r = min(sy * 0.48, sz / 8.4)
    for i in range(4):
        z = (i - 1.5) * (sz / 4)
        k.cyl(cell_r, sx * 0.86, (0, base + sy - cell_r, z), "#2e7d32" if i % 2 == 0 else "#1565c0", "gloss", rot=ALONG_X, segs=24)
        k.cyl(cell_r * 0.35, sx * 0.03, (sx * 0.445, base + sy - cell_r, z), SILVER, "metal", rot=ALONG_X, segs=12)
    for i, c in enumerate(("#c0392b", "#111111")):
        k.cyl(0.0008, 0.004, (-sx / 2 - 0.0012, base + sy * 0.3, (i - 0.5) * 0.004), c, "rubber", rot=ALONG_X, segs=8)


def r_18650_2s(k, part):
    holder, c1, c2 = part["primitives"]
    sx, sy, sz = holder["size"]
    k.box((sx, sy * 0.4, sz), (0, holder["at"][1] - sy * 0.3, 0), "#1b1b1b", "plastic", bevel=0.001)
    for end in (-1, 1):
        k.box((0.003, sy, sz), (end * (sx / 2 - 0.0015), 0, 0), "#1b1b1b", "plastic", bevel=0.0006)
    for c in (c1, c2):
        k.cyl(c["radius"], c["height"], c["at"], "#1e88e5", "gloss", rot=c["rot"], segs=32)
        k.cyl(c["radius"] * 0.5, 0.001, (c["height"] / 2 + 0.0003, c["at"][1], c["at"][2]), SILVER, "metal", rot=ALONG_X, segs=16)


def r_lipo(k, part):
    """A LiPo pack: soft rounded pack in a printed wrap, balance lead and a main connector."""
    prim = part["primitives"][0]
    sx, sy, sz = prim["size"]
    k.box((sx, sy, sz), prim["at"], "#26323a", "gloss", bevel=min(sy * 0.35, 0.004))
    k.box((sx * 0.62, 0.0003, sz * 0.8), (sx * 0.05, sy / 2 + 0.0001, 0), "#f39c12", "plastic", bevel=0)
    k.box((sx * 0.16, 0.0003, sz * 0.8), (-sx * 0.34, sy / 2 + 0.0001, 0), "#ecf0f1", "plastic", bevel=0)
    # XT60-style connector on short leads and a white balance plug.
    k.box((0.0045, min(0.008, sy * 0.8), min(0.016, sz * 0.45)), (-sx / 2 - 0.0016, 0, -sz * 0.15), "#f1c40f", "plastic", bevel=0.0008)
    k.box((0.003, min(0.003, sy * 0.4), min(0.008, sz * 0.3)), (-sx / 2 - 0.0012, 0, sz * 0.3), WHITE, "plastic", bevel=0.0004)


def r_18650(k, part):
    c = part["primitives"][0]
    k.cyl(c["radius"], c["height"] * 0.97, c["at"], "#1e88e5", "gloss", rot=c["rot"], segs=32)
    k.cyl(c["radius"] * 0.45, c["height"], c["at"], SILVER, "metal", rot=c["rot"], segs=16)


# ---------------------------------------------------------------------------------------------
# Chassis


def acrylic_plate(k, prim, holes=True):
    """A laser-cut plate from the catalog outline, with a slot pattern."""
    pts = prim["points"]
    h = prim["height"]
    k.slab(pts, h, prim["at"], prim["color"], "acrylic", bevel=h * 0.25)
    if not holes:
        return
    xs = [p[0] for p in pts]
    zs = [p[1] for p in pts]
    x0, x1, z0, z1 = min(xs), max(xs), min(zs), max(zs)
    # Rows of mounting holes (dark discs just above the surface).
    y = prim["at"][1] + h / 2 + 0.00005
    for i in range(7):
        for j in range(4):
            x = x0 + (x1 - x0) * (i + 1) / 8
            z = z0 + (z1 - z0) * (j + 1) / 5
            k.cyl(0.0016, 0.0001, (x, y, z), "#3a3020", "plastic", segs=12, bevel=0)
    # Two long slots for wires.
    for z in (z0 + (z1 - z0) * 0.3, z0 + (z1 - z0) * 0.7):
        k.box(((x1 - x0) * 0.18, 0.0001, 0.004), ((x0 + x1) / 2, y, z), "#3a3020", "plastic", bevel=0)


def r_chassis_plate(k, part):
    for prim in part["primitives"]:
        if prim["shape"] == "extrude":
            acrylic_plate(k, prim)
        elif prim["shape"] == "cylinder":
            # Brass hex standoffs.
            k.cyl(prim["radius"], prim["height"], prim["at"], BRASS, "brass", segs=6, bevel=0.0003)
        elif prim["shape"] == "sphere":
            k.sphere(prim["radius"], prim["at"], "#e0e0e0", "plastic")
        elif prim["shape"] == "torus":
            k.torus(prim["radius"], prim["tube"], prim["at"], RUBBER, "rubber")
        elif prim["shape"] == "box":
            k.box(prim["size"], prim["at"], prim["color"], "brushed", bevel=0.001)


def r_chassis_ackermann(k, part):
    """A 1/16 RC rolling chassis: a moulded tub, front bumper and bulkhead, a gearbox at the rear."""
    plate, front, gear = part["primitives"]
    pts, h = plate["points"], plate["height"]
    k.slab(pts, h, plate["at"], "#2a2a2c", "plastic", bevel=0.001)
    xs = [p[0] for p in pts]
    zs = [p[1] for p in pts]
    x0, x1, z0, z1 = min(xs), max(xs), min(zs), max(zs)
    # Raised side rails along the tub.
    for z in (z0 + 0.008, z1 - 0.008):
        k.box(((x1 - x0) * 0.72, 0.006, 0.003), (0, h / 2 + 0.003, z), "#2a2a2c", "plastic", bevel=0.0008)
    # Front bulkhead (aluminium) and a black foam bumper ahead of it.
    fx, fy, fz = front["size"]
    k.box((fx * 0.6, fy, fz * 0.7), (front["at"][0] - fx * 0.2, front["at"][1], 0), "#8a9099", "brushed", bevel=0.0015)
    k.box((fx * 0.4, fy * 0.7, fz), (front["at"][0] + fx * 0.3, front["at"][1], 0), "#111111", "foam", bevel=0.003)
    # Rear gearbox with the differential cover.
    gx, gy, gz = gear["size"]
    k.box(gear["size"], gear["at"], "#2a2a2c", "plastic", bevel=0.003)
    k.cyl(gz * 0.36, gx * 0.6, (gear["at"][0], gear["at"][1], 0), "#5a6068", "brushed", rot=ALONG_X, segs=32)
    # Body posts.
    for x in (x0 + 0.03, x1 - 0.05):
        for z in (-0.02, 0.02):
            k.cyl(0.002, 0.03, (x, h / 2 + 0.015, z), "#e6e6e6", "plastic", segs=12)


def r_chassis_race(k, part):
    """A 1/10 touring chassis: carbon tub, upper deck on aluminium posts."""
    plate, deck, *posts = part["primitives"]
    k.slab(plate["points"], plate["height"], plate["at"], CARBON, "carbon", bevel=0.0012)
    k.box(deck["size"], deck["at"], CARBON, "carbon", bevel=0.001)
    for p in posts:
        k.cyl(p["radius"] * 1.3, p["height"], p["at"], "#3a7bd5", "metal", segs=12)
        k.screw((p["at"][0], deck["at"][1] + deck["size"][1] / 2 + 0.0004, p["at"][2]), r=0.0018)


def r_chassis_tank(k, part):
    hull, deck = part["primitives"]
    sx, sy, sz = hull["size"]
    k.box(hull["size"], hull["at"], "#4a5a3a", "plastic", bevel=0.004)
    # Sloped glacis plate at the front and engine deck grilles.
    k.box((0.03, 0.003, sz * 0.96), (sx / 2 - 0.012, sy / 2 - 0.004, 0), "#556645", "plastic", rot=q_axis((0, 0, 1), -0.45), bevel=0.0008)
    k.box(deck["size"], deck["at"], "#556645", "plastic", bevel=0.001)
    for i in range(6):
        k.box((0.004, 0.0008, 0.05), (-sx * 0.3 + i * 0.008, deck["at"][1] + 0.0016, 0), "#2f3a25", "plastic", bevel=0)
    for z in (-deck["size"][2] / 2 + 0.012, deck["size"][2] / 2 - 0.012):
        for x in (-0.05, 0.0, 0.05):
            k.screw((x, deck["at"][1] + 0.0016, z), r=0.0016)


def r_chassis_rover(k, part):
    body = part["primitives"][0]
    sx, sy, sz = body["size"]
    k.box((sx, sy * 0.7, sz), (0, -sy * 0.15, 0), "#d8dade", "brushed", bevel=0.004)
    k.box((sx * 0.94, sy * 0.3, sz * 0.94), (0, sy * 0.35, 0), "#c8a84a", "foam", bevel=0.006)
    # Solar panel on top.
    k.box((sx * 0.6, 0.003, sz * 0.7), (-sx * 0.1, sy / 2 - 0.0009, 0), "#18304d", "gloss", bevel=0.0008)
    for i in range(5):
        k.box((0.0008, 0.0002, sz * 0.7), (-sx * 0.1 - sx * 0.24 + i * sx * 0.12, sy / 2 + 0.0007, 0), SILVER, "metal", bevel=0)


def r_body_legged(k, part):
    """Quadruped / hexapod body: two plates with standoffs and a battery between them."""
    plate = part["primitives"][0]
    pts, h = plate["points"], plate["height"]
    k.slab(pts, h, plate["at"], "#1f1f22", "carbon", bevel=0.0008)
    xs = [p[0] for p in pts]
    zs = [p[1] for p in pts]
    x0, x1, z0, z1 = min(xs), max(xs), min(zs), max(zs)
    # Orange top shell (the catalog body is one plate; the shell sits on it within 2 mm).
    k.slab([(x * 0.8, z * 0.75) for x, z in pts], 0.0015, (0, h / 2 + 0.00075, 0), plate["color"], "gloss", bevel=0.0005)
    for x in (x0 * 0.6, x1 * 0.6):
        for z in (z0 * 0.55, z1 * 0.55):
            k.screw((x, h / 2 + 0.0016, z), r=0.0018)


def r_frame_multirotor(k, part):
    """A carbon multirotor frame: twin plates, arms with motor mounts, standoffs and screws."""
    prims = part["primitives"]
    plate = prims[0]
    k.slab(plate["points"], plate["height"], plate["at"], CARBON, "carbon", bevel=0.0006)
    for arm in prims[1:]:
        if arm["shape"] != "box":
            continue
        L, t, w = arm["size"]
        k.box((L, t, w), arm["at"], CARBON, "carbon", rot=arm["rot"], bevel=0.0008)
        # A round motor mount at the outer end and a lightening slot.
        q = Quaternion((arm["rot"][3], arm["rot"][0], arm["rot"][1], arm["rot"][2]))
        tip = q @ Vector((L / 2 - w * 0.6, 0, 0))
        at = (arm["at"][0] + tip.x, arm["at"][1] + tip.y, arm["at"][2] + tip.z)
        k.cyl(w * 0.9, t, at, CARBON, "carbon", segs=32)
        for i in range(4):
            a = math.pi / 4 + i * math.pi / 2
            k.screw((at[0] + w * 0.5 * math.cos(a), at[1] + t / 2 + 0.0003, at[2] + w * 0.5 * math.sin(a)), r=0.0009)
        mid = q @ Vector((-L * 0.05, t / 2 + 0.00005, 0))
        k.box((L * 0.4, 0.0001, w * 0.3), (arm["at"][0] + mid.x, arm["at"][1] + mid.y, arm["at"][2] + mid.z), "#050505", "plastic", rot=arm["rot"], bevel=0)
    # Aluminium standoffs at the plate corners and a red top plate outline.
    pts = plate["points"]
    for x, z in pts:
        k.cyl(0.0022, plate["height"] * 1.4, (x * 0.7, plate["at"][1], z * 0.7), "#c0392b", "metal", segs=12)


# ---------------------------------------------------------------------------------------------
# Sensors and mounts


def r_hcsr04(k, part):
    """HC-SR04 on its bracket: blue board facing +x with two silver transducers and a crystal."""
    prim = part["primitives"][0]
    sx, sy, sz = prim["size"]
    bx = sx / 2 - 0.0008
    k.box((0.0016, sy, sz), (bx - 0.0008 - 0.011, 0, 0), "#1d5fa8", "pcb", bevel=0.0004)
    # The bracket behind it.
    k.box((0.002, sy * 0.5, sz * 0.8), (-sx / 2 + 0.001, -sy * 0.25, 0), "#3a3a3a", "plastic", bevel=0.0004)
    k.box((sx - 0.002, 0.002, sz * 0.6), (0, -sy / 2 + 0.001, 0), "#3a3a3a", "plastic", bevel=0.0004)
    for z in (-0.013, 0.013):
        k.cyl(0.008, 0.011, (bx - 0.0055 - 0.0011 + 0.0005, 0, z), "#cfd3d8", "brushed", rot=ALONG_X, segs=32)
        k.cyl(0.0068, 0.0004, (bx + 0.0002, 0, z), "#2a2a2a", "plastic", rot=ALONG_X, segs=32, bevel=0)
    k.box((0.002, 0.0035, 0.007), (bx - 0.0045, sy * 0.3, 0), SILVER, "metal", bevel=0.0005)
    k.pins(4, 0.00254, (bx - 0.012, -sy / 2, 0), along="z", length=0.004, strip=False)


def r_lidar(k, part):
    prim = part["primitives"][0]
    sx, sy, sz = prim["size"]
    base = prim["at"][1] - sy / 2
    k.box((sx, sy * 0.35, sz), (0, base + sy * 0.175, 0), "#1b1b1d", "plastic", bevel=0.003)
    k.cyl(sx * 0.42, sy * 0.65, (0, base + sy * 0.35 + sy * 0.325, 0), "#202024", "gloss", segs=48)
    k.cyl(sx * 0.43, sy * 0.12, (0, base + sy * 0.6, 0), "#0b0b0c", "gloss", segs=48)
    k.box((0.0008, sy * 0.1, 0.012), (sx * 0.43, base + sy * 0.6, 0), "#ff4d4d", "gloss", bevel=0)
    k.cyl(0.005, 0.004, (sx * 0.38, base + sy * 0.12, sz * 0.38), "#111111", "rubber", segs=12)


def r_camera(k, part):
    prim = part["primitives"][0]
    sx, sy, sz = prim["size"]
    k.box((0.0016, sy, sz), (-sx / 2 + 0.0008, 0, 0), "#1f6b3a", "pcb", bevel=0.0003)
    k.box((sx * 0.35, sy * 0.4, sz * 0.4), (-sx / 2 + 0.0016 + sx * 0.175, 0, 0), "#111111", "plastic", bevel=0.0005)
    k.cyl(sy * 0.16, sx * 0.55, (sx / 2 - sx * 0.275, 0, 0), "#0b0b0c", "plastic", rot=ALONG_X, segs=32)
    k.cyl(sy * 0.1, 0.0005, (sx / 2 - 0.00025, 0, 0), "#2a3a66", "gloss", rot=ALONG_X, segs=24, bevel=0)
    for y in (-sy * 0.4, sy * 0.4):
        for z in (-sz * 0.4, sz * 0.4):
            k.cyl(0.0012, 0.0017, (-sx / 2 + 0.0008, y, z), GOLD, "brass", rot=ALONG_X, segs=12, bevel=0)


def r_sensor_board(k, part, color, eye_color="#111111", eyes=2, face="x"):
    """Small sensor breakouts: a PCB with emitters or a sensor chip on the lens face (+x)."""
    prim = part["primitives"][0]
    sx, sy, sz = prim["size"]
    if face == "x":
        k.box((min(sx, 0.0016), sy, sz), (sx / 2 - min(sx, 0.0016) / 2, 0, 0), color, "pcb", bevel=0.0003)
        for i in range(eyes):
            z = (i - (eyes - 1) / 2) * sz / max(eyes, 1) * 0.9
            k.cyl(min(sy, sz / eyes) * 0.22, 0.003, (sx / 2 + 0.0, 0, z), eye_color, "gloss", rot=ALONG_X, segs=16)
    else:
        k.box((sx, min(sy, 0.0016), sz), (0, -sy / 2 + 0.0008, 0), color, "pcb", bevel=0.0003)
        for i in range(eyes):
            z = (i - (eyes - 1) / 2) * sz / max(eyes, 1)
            k.box((0.0035, 0.002, 0.0035), (0, -sy / 2 - 0.0005, z), eye_color, "plastic", bevel=0.0003)
        k.pins(min(6, max(3, int(sz / 0.008))), 0.00254, (-sx / 2 + 0.0015, -sy / 2 + 0.0016, 0), along="z", length=min(0.006, sy), strip=False)


# ---------------------------------------------------------------------------------------------
# Steering and suspension


def r_knuckle(k, part):
    king, spindle, arm = part["primitives"]
    k.cyl(king["radius"] * 1.1, king["height"], king["at"], "#2a2a2c", "plastic", segs=20)
    k.cyl(king["radius"] * 0.5, king["height"] * 1.05, king["at"], SILVER, "metal", segs=12)
    k.cyl(spindle["radius"], spindle["height"], spindle["at"], SILVER, "metal", rot=spindle["rot"], segs=16)
    k.box(arm["size"], arm["at"], "#2a2a2c", "plastic", bevel=0.0008)
    k.sphere(arm["size"][1] * 0.45, (arm["at"][0] + arm["size"][0] * 0.4, arm["at"][1], arm["at"][2]), SILVER, "metal", segs=16)


def r_coilover(k, part):
    body, rod = part["primitives"]
    h, r = body["height"], body["radius"]
    k.cyl(r * 0.62, h, body["at"], "#1d1d1f", "metal", segs=24)
    k.cyl(rod["radius"], rod["height"], rod["at"], SILVER, "metal", segs=16)
    # The spring: a helix of small segments (one mesh).
    bm = bmesh.new()
    turns, n = 6, 120
    for i in range(n):
        t0, t1 = i / n, (i + 1) / n
        a0, a1 = t0 * turns * 2 * math.pi, t1 * turns * 2 * math.pi
        p0 = Vector((r * 0.88 * math.cos(a0), -h / 2 + t0 * h, r * 0.88 * math.sin(a0)))
        p1 = Vector((r * 0.88 * math.cos(a1), -h / 2 + t1 * h, r * 0.88 * math.sin(a1)))
        tmp = bmesh.new()
        bmesh.ops.create_cone(tmp, cap_ends=True, segments=6, radius1=r * 0.13, radius2=r * 0.13, depth=(p1 - p0).length * 1.15)
        d = (p1 - p0).normalized()
        rot = Vector((0, 0, 1)).rotation_difference(d).to_matrix().to_4x4()
        bmesh.ops.transform(tmp, matrix=Matrix.Translation((p0 + p1) / 2) @ rot, verts=tmp.verts)
        _merge(bm, tmp)
    k._add(bm, body["color"], "gloss", body["at"], ID, smooth_angle=80)
    for y in (-h / 2, h / 2):
        k.cyl(r, 0.0015, (body["at"][0], body["at"][1] + y, body["at"][2]), "#d0d4da", "metal", segs=24)
    for y in (-rod["height"] / 2 + rod["radius"] * 1.8, rod["height"] / 2 - rod["radius"] * 1.8):
        k.tube(rod["radius"] * 1.8, rod["radius"] * 0.9, rod["radius"] * 1.6, (rod["at"][0], rod["at"][1] + y, rod["at"][2]), SILVER, "metal", rot=ALONG_Z, segs=16)


# ---------------------------------------------------------------------------------------------
# Registry


def _ids(prefix_or_ids, fn):
    return {i: fn for i in prefix_or_ids}


RECIPES = {}
RECIPES.update(_ids(["wheel-65", "wheel-43", "wheel-85", "wheel-rover-80"], r_wheel_plain))
RECIPES.update(_ids(["wheel-rc-65", "wheel-rc-110"], r_wheel_rc))
RECIPES.update(_ids(["wheel-bike-70"], r_wheel_bike))
RECIPES.update(_ids(["wheel-mecanum-60-left", "wheel-mecanum-60-right", "wheel-omni-58"], r_wheel_rollers))
RECIPES.update(_ids(["track-200"], r_track))
RECIPES.update(_ids(["caster-ball"], r_caster_ball))
RECIPES.update(_ids(["motor-tt"], r_motor_tt))
RECIPES.update(_ids(["motor-jga25", "motor-n20"], r_motor_can_gear))
RECIPES.update(_ids(["servo-sg90", "servo-mg90s", "servo-mg996r", "servo-ds3218", "servo-sail-winch"], r_servo))
RECIPES.update(_ids(["stepper-nema17"], r_stepper_nema17))
RECIPES.update(_ids(["motor-2205", "motor-2306", "motor-2212", "motor-1104"], r_bldc))
RECIPES.update(_ids(["prop-5045", "prop-5045-ccw", "prop-1045", "prop-1045-ccw", "prop-3020", "prop-3020-ccw"], r_prop))
RECIPES.update(_ids(["board-uno", "board-mega"], r_uno))
RECIPES.update(_ids(["board-nano"], r_nano))
RECIPES.update(_ids(["board-pico"], r_pico))
RECIPES.update(_ids(["board-esp32"], r_esp32))
RECIPES.update(_ids(["driver-l298n"], r_l298n))
RECIPES["driver-tb6612"] = lambda k, p: r_small_board(k, p, PCB_RED, chip=(0.006, 0.0012, 0.004), pins=8)
RECIPES["driver-pca9685"] = lambda k, p: r_small_board(k, p, PCB_BLUE, chip=(0.009, 0.0012, 0.005), pins=6)
RECIPES["module-mpu6050"] = lambda k, p: r_small_board(k, p, PCB_BLUE, chip=(0.004, 0.0009, 0.004), pins=6)
RECIPES["module-bmp280"] = lambda k, p: r_small_board(k, p, PCB_PURPLE, chip=(0.0025, 0.0009, 0.002), pins=4)
RECIPES.update(_ids(["esc-30a"], r_esc))
RECIPES.update(_ids(["battery-aa-4"], r_aa4))
RECIPES.update(_ids(["battery-18650-2s"], r_18650_2s))
RECIPES.update(_ids(["battery-18650"], r_18650))
RECIPES.update(
    _ids(
        ["battery-lipo-2s-1000", "battery-lipo-3s-2200", "battery-lipo-4s-1500", "battery-lipo-1s-500", "battery-nimh-7"],
        r_lipo,
    )
)
RECIPES.update(_ids(["chassis-2wd", "chassis-4wd", "chassis-round", "chassis-micromouse"], r_chassis_plate))
RECIPES.update(_ids(["chassis-ackermann"], r_chassis_ackermann))
RECIPES.update(_ids(["chassis-race"], r_chassis_race))
RECIPES.update(_ids(["chassis-tank"], r_chassis_tank))
RECIPES.update(_ids(["chassis-rover"], r_chassis_rover))
RECIPES.update(_ids(["body-quadruped", "body-hexapod"], r_body_legged))
RECIPES.update(
    _ids(["frame-quad-x-250", "frame-quad-plus-250", "frame-quad-450", "frame-hexa-550", "frame-octo-650", "frame-tri"], r_frame_multirotor)
)
RECIPES.update(_ids(["sensor-hcsr04"], r_hcsr04))
RECIPES.update(_ids(["sensor-lidar-360"], r_lidar))
RECIPES.update(_ids(["sensor-camera"], r_camera))
RECIPES["sensor-ir-obstacle"] = lambda k, p: r_sensor_board(k, p, PCB_BLUE, eye_color="#1a1a1a", eyes=2, face="y")
RECIPES["sensor-line-5"] = lambda k, p: r_sensor_board(k, p, PCB_BLACK, eye_color="#2a2a40", eyes=5, face="y")
RECIPES["sensor-qtr8"] = lambda k, p: r_sensor_board(k, p, PCB_BLACK, eye_color="#2a2a40", eyes=8, face="y")
RECIPES["sensor-tof"] = lambda k, p: r_sensor_board(k, p, PCB_PURPLE, eye_color="#0b0b0c", eyes=1, face="x")
RECIPES["sensor-color"] = lambda k, p: r_sensor_board(k, p, PCB_BLUE, eye_color="#fafafa", eyes=1, face="x")
RECIPES.update(_ids(["knuckle-steering", "knuckle-steering-10"], r_knuckle))
RECIPES.update(_ids(["strut-coilover", "strut-coilover-10"], r_coilover))


# The rest of the catalog lives in recipes_more.py (it imports the helpers above).
def _load_more():
    import recipes_more

    RECIPES.update(recipes_more.RECIPES)


_load_more()
