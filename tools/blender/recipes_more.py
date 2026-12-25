"""Detailed looks for the rest of the catalog: structure, arms, grippers, linear axes, aircraft,
boats, drone frames, special chassis and the remaining sensors. Same rules as recipes.py: draw
in the part frame (three.js axes, metres), stay within the catalog part's bounding box.
"""

import math

import bmesh
from mathutils import Quaternion, Vector

from recipes import (
    ALONG_X,
    ALONG_Z,
    ALU,
    BLACK,
    BRASS,
    CARBON,
    COPPER,
    DARK,
    GOLD,
    ID,
    PCB_BLUE,
    PCB_GREEN,
    PCB_RED,
    RUBBER,
    SILVER,
    WHITE,
    q_axis,
    q_mul,
)

HOLE = "#141414"
WOOD = "#a0785a"
CARDBOARD = "#c8a165"
ORANGE = "#e67e22"


# ---------------------------------------------------------------------------------------------
# Helpers


def world(prim_or_at, rot, local):
    """A point given in a primitive's local frame, in the part frame."""
    at = prim_or_at["at"] if isinstance(prim_or_at, dict) else prim_or_at
    q = Quaternion((rot[3], rot[0], rot[1], rot[2]))
    w = q @ Vector(local)
    return (at[0] + w.x, at[1] + w.y, at[2] + w.z)


def loft(k, rings, color, kind, at=(0, 0, 0), rot=ID, smooth=60):
    """A closed surface through rings of points (each ring the same length), capped at both ends."""
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(rings[0])
    for i in range(len(vs) - 1):
        for j in range(n):
            j2 = (j + 1) % n
            bm.faces.new((vs[i][j], vs[i][j2], vs[i + 1][j2], vs[i + 1][j]))
    bm.faces.new(list(reversed(vs[0])))
    bm.faces.new(vs[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return k._add(bm, color, kind, at, rot, smooth_angle=smooth)


def ellipse_x(x, ry, rz, cy=0.0, cz=0.0, n=24, power=2.0):
    """A ring at station x in the y-z plane (a superellipse when power > 2)."""
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        e = 2.0 / power
        out.append((x, cy + ry * math.copysign(abs(s) ** e, s), cz + rz * math.copysign(abs(c) ** e, c)))
    return out


def airfoil(chord, thick, n=20):
    """A symmetric NACA-style section in the x-y plane: leading edge at +chord/2."""
    pts = []
    for i in range(n):
        th = 2 * math.pi * i / n
        u = (1 - math.cos(th)) / 2
        yt = 5 * thick * (0.2969 * math.sqrt(u) - 0.126 * u - 0.3516 * u**2 + 0.2843 * u**3 - 0.1036 * u**4)
        y = yt if math.sin(th) >= 0 else -yt
        pts.append((chord * (0.5 - u), y))
    return pts


def wing_z(k, stations, color, kind="foam", at=(0, 0, 0), rot=ID, n=20):
    """A wing along z through stations (z, x_centre, chord, thickness, y_offset)."""
    rings = []
    for z, xc, c, t, yo in stations:
        rings.append([(xc + x, yo + y, z) for x, y in airfoil(c, t, n)])
    return loft(k, rings, color, kind, at, rot, smooth=70)


def surface_z(k, chord, thick, span, at, color, kind="foam", rot=ID, horn=True):
    """A control surface hinged at x = 0 (thick) running back to a thin trailing edge at -chord."""
    sec = [(0.0, thick / 2), (-chord, thick * 0.08), (-chord, -thick * 0.08), (0.0, -thick / 2), (thick * 0.4, 0.0)]
    rings = [[(at[0] + x, at[1] + y, at[2] + z) for x, y in sec] for z in (-span / 2, span / 2)]
    loft(k, rings, color, kind, smooth=20)
    # The hinge line and a control horn.
    k.cyl(thick * 0.18, span, (at[0], at[1], at[2]), "#9aa0a6", "metal", rot=ALONG_Z, segs=10, bevel=0)
    if horn:
        k.box((chord * 0.3, thick * 2.2, 0.0015), (at[0] - chord * 0.15, at[1] + thick * 1.1, at[2] + span * 0.25), BLACK, "plastic", bevel=0.0002)


def stadium(length, width, n=10):
    r = width / 2
    a = length / 2 - r
    pts = []
    for i in range(n + 1):
        t = -math.pi / 2 + math.pi * i / n
        pts.append((a + r * math.cos(t), r * math.sin(t)))
    for i in range(n + 1):
        t = math.pi / 2 + math.pi * i / n
        pts.append((-a + r * math.cos(t), r * math.sin(t)))
    return pts


def bar(k, length, width, thick, at, color, kind="brushed", holes=2, rot=ID):
    """A flat bar with rounded ends lying in the x-z plane, with mounting holes."""
    k.slab(stadium(length, width), thick, at, color, kind, rot=rot, bevel=min(thick * 0.3, 0.0006))
    if holes:
        r = width * 0.22
        span = length - width
        for i in range(holes):
            x = -span / 2 + span * i / max(holes - 1, 1)
            for side in (-1, 1):
                k.cyl(r, 0.0001, world(at, rot, (x, side * (thick / 2 + 0.00005), 0)), HOLE, "plastic", rot=rot, segs=14, bevel=0)


def hole_disc(k, at, r, normal="y"):
    rot = {"y": ID, "x": ALONG_X, "z": ALONG_Z}[normal]
    k.cyl(r, 0.0001, at, HOLE, "plastic", rot=rot, segs=14, bevel=0)


def extrusion(k, length, side, at, along="x", color="#c3c8ce"):
    """A 20 × 20 style aluminium extrusion with a dark slot down each face."""
    if along == "x":
        size, slot_y, slot_z = (length, side, side), (length * 0.98, 0.0002, side * 0.3), (length * 0.98, side * 0.3, 0.0002)
    elif along == "y":
        size, slot_y, slot_z = (side, length, side), (side * 0.3, length * 0.98, 0.0002), (0.0002, length * 0.98, side * 0.3)
    else:
        size, slot_y, slot_z = (side, side, length), (side * 0.3, 0.0002, length * 0.98), (0.0002, side * 0.3, length * 0.98)
    k.box(size, at, color, "brushed", bevel=side * 0.08)
    h = side / 2 + 0.0001
    if along == "x":
        for y in (-h, h):
            k.box(slot_y, (at[0], at[1] + y, at[2]), HOLE, "plastic", bevel=0)
        for z in (-h, h):
            k.box(slot_z, (at[0], at[1], at[2] + z), HOLE, "plastic", bevel=0)
    elif along == "y":
        for z in (-h, h):
            k.box(slot_y, (at[0], at[1], at[2] + z), HOLE, "plastic", bevel=0)
        for x in (-h, h):
            k.box(slot_z, (at[0] + x, at[1], at[2]), HOLE, "plastic", bevel=0)
    else:
        for y in (-h, h):
            k.box(slot_y, (at[0], at[1] + y, at[2]), HOLE, "plastic", bevel=0)
        for x in (-h, h):
            k.box(slot_z, (at[0] + x, at[1], at[2]), HOLE, "plastic", bevel=0)


def p(part, i):
    return part["primitives"][i]


# ---------------------------------------------------------------------------------------------
# Chassis and structure


def r_chassis_balance(k, part):
    for i in range(3):
        pl = p(part, i)
        sx, sy, sz = pl["size"]
        k.box(pl["size"], pl["at"], pl["color"], "acrylic", bevel=0.0008)
        for x in (-sx * 0.25, 0, sx * 0.25):
            for z in (-sz * 0.3, sz * 0.3):
                hole_disc(k, (x, pl["at"][1] + sy / 2 + 0.00005, z), 0.0018)
    for i in range(3, 7):
        rod = p(part, i)
        k.cyl(rod["radius"], rod["height"], rod["at"], BRASS, "brass", segs=6, bevel=0.0002)
        for y in (0.002, 0.07 + 0.003, 0.14 + 0.003):
            k.cyl(rod["radius"] * 1.6, 0.0016, (rod["at"][0], y, rod["at"][2]), SILVER, "metal", segs=6, bevel=0.0002)


def r_chassis_sumo(k, part):
    pl, wedge = p(part, 0), p(part, 1)
    k.box(pl["size"], pl["at"], "#3b3f45", "brushed", bevel=0.001)
    k.slab(wedge["points"], wedge["height"], wedge["at"], "#d9dde2", "metal", rot=wedge["rot"], bevel=0.0006)
    for x in (-0.035, 0.0, 0.035):
        for z in (-0.04, 0.04):
            k.screw((x, 0.0026, z), r=0.0018)
    k.box((0.004, 0.0015, 0.06), (-0.04, 0.0028, 0), "#c0392b", "gloss", bevel=0.0003)


def r_chassis_bike(k, part):
    for i in range(3):
        t = p(part, i)
        k.capsule(t["radius"], t["height"], t["at"], "#c0392b", "gloss", rot=t["rot"])
    deck = p(part, 3)
    k.box(deck["size"], deck["at"], "#f2c94c", "acrylic", bevel=0.0008)
    # A saddle at the rear and the head-tube bearing cups.
    k.capsule(0.006, 0.02, (-0.085, 0.074, 0), BLACK, "rubber", rot=ALONG_X)
    # A gusset joins the top tube to the head tube.
    k.capsule(0.005, 0.03, (0.095, 0.0735, 0), "#c0392b", "gloss", rot=q_mul(q_axis((0, 0, 1), 0.23), ALONG_X))
    for y in (0.071, 0.083):
        k.cyl(0.0075, 0.002, (0.11, y, 0), SILVER, "metal", segs=20)


def r_fork_bike(k, part):
    for i in (0, 1):
        b = p(part, i)
        sx, sy, sz = b["size"]
        k.capsule(min(sx, 0.008) / 2, sy - sx, b["at"], "#c0392b", "gloss")
        k.box((sx, 0.006, sz * 1.4), (b["at"][0], b["at"][1] - sy / 2 + 0.003, b["at"][2]), SILVER, "metal", bevel=0.0006)
    crown = p(part, 2)
    k.box(crown["size"], crown["at"], "#c0392b", "gloss", bevel=0.0015)
    k.cyl(0.003, 0.003, (0, 0.0015, 0), SILVER, "metal", segs=16)


def r_chassis_trailer(k, part):
    bed, bar_ = p(part, 0), p(part, 1)
    sx, sy, sz = bed["size"]
    k.box(bed["size"], bed["at"], WOOD, "plastic", bevel=0.0006)
    for i in range(1, 6):
        k.box((sx, 0.0002, 0.0006), (0, sy / 2 + 0.0001, -sz / 2 + sz * i / 6), "#6b4f3a", "plastic", bevel=0)
    for z in (-sz / 2 + 0.002, sz / 2 - 0.002):
        k.box((sx, 0.008, 0.004), (0, sy / 2 + 0.004, z), "#3b3f45", "brushed", bevel=0.0006)
    k.box((0.004, 0.008, sz), (-sx / 2 + 0.002, sy / 2 + 0.004, 0), "#3b3f45", "brushed", bevel=0.0006)
    bx = bar_["size"]
    k.box(bx, bar_["at"], "#3b3f45", "brushed", bevel=0.001)
    k.cyl(0.006, 0.006, (bar_["at"][0] + bx[0] / 2 - 0.004, 0, 0), "#2a2a2c", "metal", segs=24)


def r_hitch_ball(k, part):
    ball, shank = p(part, 0), p(part, 1)
    k.sphere(ball["radius"], ball["at"], "#e3e6ea", "metal", segs=32)
    k.cyl(shank["radius"], shank["height"], shank["at"], SILVER, "metal", rot=shank["rot"], segs=16)
    k.cyl(shank["radius"] * 1.9, 0.0025, (-0.002, 0, 0), SILVER, "metal", rot=ALONG_X, segs=6)


def r_shell_sphere(k, part):
    s = p(part, 0)
    k.sphere(s["radius"], s["at"], "#cfe3f2", "acrylic", segs=48)
    k.torus(s["radius"], 0.0015, s["at"], "#9aa6b2", "plastic", rot=ALONG_Z, segs=48)


def r_cart_rail(k, part):
    body, shaft = p(part, 0), p(part, 1)
    sx, sy, sz = body["size"]
    k.box(body["size"], body["at"], "#9aa0a8", "brushed", bevel=0.002)
    for x in (-sx * 0.3, sx * 0.3):
        for z in (-sz / 2 - 0.002, sz / 2 + 0.002):
            k.cyl(0.008, 0.004, (x, -sy * 0.2, z), "#1b1b1b", "plastic", rot=ALONG_Z, segs=24)
            k.cyl(0.003, 0.0045, (x, -sy * 0.2, z), SILVER, "metal", rot=ALONG_Z, segs=12)
    k.cyl(shaft["radius"], shaft["height"], shaft["at"], DARK, "metal", rot=shaft["rot"], segs=20)
    for x in (-sx * 0.35, sx * 0.35):
        for z in (-sz * 0.35, sz * 0.35):
            k.screw((x, sy / 2 + 0.0004, z), r=0.0016)


def r_arm_bars(k, part):
    """Rocker and bogie arms: square aluminium tubes, end bosses and a pivot bearing."""
    for b in part["primitives"]:
        if b["shape"] == "box":
            L, h, w = b["size"]
            k.box(b["size"], b["at"], "#b9bfc7", "brushed", rot=b["rot"], bevel=0.0012)
            for side in (-1, 1):
                end = world(b, b["rot"], (side * (L / 2 - h / 2), 0, 0))
                k.cyl(h * 0.62, w * 1.05, end, "#8d939b", "metal", rot=ALONG_Z, segs=20)
        else:
            k.cyl(b["radius"], b["height"], b["at"], "#1d1d1f", "metal", rot=b["rot"], segs=28)
            k.cyl(b["radius"] * 0.45, b["height"] * 1.06, b["at"], SILVER, "metal", rot=b["rot"], segs=16)


def r_knuckle_rover(k, part):
    a, b = p(part, 0), p(part, 1)
    k.box(a["size"], a["at"], "#b9bfc7", "brushed", bevel=0.0008)
    k.box(b["size"], b["at"], "#b9bfc7", "brushed", bevel=0.0008)
    for i in range(4):
        ang = math.pi / 4 + i * math.pi / 2
        k.screw((0.005 * math.cos(ang), 0.012 + 0.005 * math.sin(ang), -0.028 - 0.0004), r=0.0009, rot=ALONG_Z)
    k.cyl(0.003, 0.004, (0, 0.04, -0.013), SILVER, "metal", segs=12)


def r_caster_swivel(k, part):
    plate, fork, wheel = p(part, 0), p(part, 1), p(part, 2)
    k.box(plate["size"], plate["at"], ALU, "brushed", bevel=0.0006)
    for x in (-0.007, 0.007):
        for z in (-0.007, 0.007):
            hole_disc(k, (x, plate["at"][1] + 0.0016, z), 0.0011)
    k.cyl(0.006, 0.004, (0, 0.0265, 0), SILVER, "metal", segs=24)
    for z in (-0.0105, 0.0105):
        k.box((0.022, 0.018, 0.0015), (-0.006, 0.02, z), ALU, "brushed", bevel=0.0004)
    r = wheel["radius"]
    k.tyre(r, 0.018, wheel["at"], ALONG_Z, tread="rib", color="#1b1b1b")
    k.cyl(r * 0.6, 0.017, wheel["at"], "#d0d0d0", "plastic", rot=ALONG_Z, segs=24)
    k.cyl(0.0015, 0.023, wheel["at"], SILVER, "metal", rot=ALONG_Z, segs=10)


def r_ballbot_ball(k, part):
    s = p(part, 0)
    r = s["radius"]
    k.sphere(r, s["at"], "#d4532d", "rubber", segs=48)
    for rot in (ID, ALONG_X, ALONG_Z):
        k.torus(r * 0.995, 0.0012, s["at"], "#1a1a1a", "rubber", rot=rot, segs=64)


def r_motor_540(k, part):
    can, gear = p(part, 0), p(part, 1)
    r, h = can["radius"], can["height"]
    k.cyl(r, h, can["at"], "#2f4a6b", "metal", rot=can["rot"], segs=40)
    for i in range(8):
        x = -h / 2 + h * 0.15 + i * h * 0.09
        k.torus(r * 0.98, 0.0012, (x, 0, 0), "#24384f", "metal", rot=q_axis((0, 0, 1), math.pi / 2), segs=40)
    k.cyl(r * 0.9, 0.004, (-h / 2 + 0.002, 0, 0), BLACK, "plastic", rot=ALONG_X, segs=32)
    for z in (-0.006, 0.006):
        k.box((0.002, 0.004, 0.003), (-h / 2 + 0.001, r * 0.95, z), COPPER, "brass", bevel=0)
    k.box(gear["size"], gear["at"], "#1d1d1f", "plastic", bevel=0.003)
    k.cyl(0.012, 0.002, (gear["at"][0] + 0.0095, 0, 0), "#3a3a3c", "metal", rot=ALONG_X, segs=32)
    k.cyl(0.0025, 0.002, (gear["at"][0] + 0.009, 0, 0), SILVER, "metal", rot=ALONG_X, segs=12)


def r_fan_ducted(k, part):
    duct, hub = p(part, 0), p(part, 1)
    R, H = duct["radius"], duct["height"]
    k.tube(R, R * 0.9, H, duct["at"], "#2d3436", "plastic", segs=56)
    k.torus(R * 0.95, R * 0.05, (0, H / 2, 0), "#2d3436", "plastic", segs=56)
    k.cyl(hub["radius"], hub["height"], hub["at"], "#3a3f45", "metal", segs=32)
    k.cyl(hub["radius"] * 0.6, hub["height"] * 0.3, (0, hub["height"] / 2 + 0.002, 0), SILVER, "metal", segs=24, r2=0.002)
    rh = hub["radius"]
    for i in range(11):
        a = 2 * math.pi * i / 11
        k.blade(R * 0.88 - rh, 0.01, 0.009, 0.0016, math.radians(35), (rh * math.cos(a), 0.006, -rh * math.sin(a)), "#e9ecef", "plastic", rot=q_axis((0, 1, 0), a))
    for i in range(5):
        a = 2 * math.pi * i / 5 + 0.3
        k.box((R * 0.9 - rh, 0.012, 0.0012), (((R * 0.9 + rh) / 2) * math.cos(a), -H * 0.25, -((R * 0.9 + rh) / 2) * math.sin(a)), "#2d3436", "plastic", rot=q_axis((0, 1, 0), a), bevel=0)


def r_stepper_28byj(k, part):
    can, ears, shaft = p(part, 0), p(part, 1), p(part, 2)
    k.cyl(can["radius"], can["height"], can["at"], "#c9ced5", "brushed", segs=40)
    k.slab(stadium(ears["size"][0], ears["size"][2] * 1.2), ears["size"][1] * 1.5, ears["at"], "#c9ced5", "brushed", bevel=0.0003)
    for x in (-0.0145, 0.0145):
        hole_disc(k, (x, ears["at"][1] + 0.0007, 0), 0.0018)
    k.cyl(0.0045, 0.0015, (0, 0.0105, 0.008), "#c9ced5", "brushed", segs=20)
    k.cyl(shaft["radius"], shaft["height"], shaft["at"], BRASS, "brass", segs=14)
    k.box((0.016, 0.017, 0.004), (0, -0.001, -0.012), "#2d6fcf", "plastic", bevel=0.0006)
    for i, c in enumerate(("#2d6fcf", "#ff69b4", "#f1c40f", "#f39c12", "#c0392b")):
        k.cyl(0.0006, 0.002, ((i - 2) * 0.0014, -0.006, -0.0128), c, "plastic", rot=ALONG_Z, segs=8)


def r_link(k, part):
    b = p(part, 0)
    L, t, w = b["size"]
    color = "#f39c12" if part["id"] == "link-jansen" else "#b9bfc7"
    holes = {"link-50": 3, "link-80": 5, "link-120": 7}.get(part["id"], 2)
    bar(k, L, w, t, b["at"], color, "acrylic" if color == "#f39c12" else "brushed", holes=holes)


def r_bracket(k, part):
    for b in part["primitives"]:
        k.box(b["size"], b["at"], b["color"] if b["color"] != "#b8bec6" else "#c3c8ce", "brushed" if b["color"] == "#b8bec6" else "plastic", bevel=0.0006)
        sx, sy, sz = b["size"]
        thin = min(range(3), key=lambda i: b["size"][i])
        axis = "xyz"[thin]
        face = [0, 0, 0]
        face[thin] = b["size"][thin] / 2 + 0.00006
        for side in (-1, 1):
            pos = list(b["at"])
            pos[thin] += side * face[thin]
            hole_disc(k, tuple(pos), min(sorted(b["size"])[1] * 0.18, 0.004), axis)
            # Two small screw holes beside the big one.
            others = [i for i in range(3) if i != thin]
            o = others[0] if b["size"][others[0]] >= b["size"][others[1]] else others[1]
            for s2 in (-1, 1):
                q = list(pos)
                q[o] += s2 * b["size"][o] * 0.32
                hole_disc(k, tuple(q), 0.0011, axis)


def r_horn_disc(k, part):
    d = p(part, 0)
    r, h = d["radius"], d["height"]
    k.cyl(r, h, d["at"], WHITE, "plastic", segs=40)
    k.cyl(r * 0.32, h * 2.2, (0, h * 0.6, 0), WHITE, "plastic", segs=24)
    hole_disc(k, (0, h * 1.75, 0), r * 0.12)
    for ring, n in ((0.55, 6), (0.82, 8)):
        for i in range(n):
            a = 2 * math.pi * i / n
            hole_disc(k, (r * ring * math.cos(a), h / 2 + 0.00006, r * ring * math.sin(a)), 0.0006)


def r_horn_arm(k, part):
    b = p(part, 0)
    L, h, w = b["size"]
    pts = [(b["at"][0] + x, z) for x, z in [(-L / 2, -w / 2), (L / 2 - w * 0.3, -w * 0.3), (L / 2, 0), (L / 2 - w * 0.3, w * 0.3), (-L / 2, w / 2)]]
    k.slab(pts, h, (0, 0, 0), WHITE, "plastic", bevel=0.0004)
    k.cyl(0.0035, h * 2.2, (0, h * 0.6, 0), WHITE, "plastic", segs=20)
    for i in range(5):
        hole_disc(k, (0.006 + i * 0.004, h / 2 + 0.00006, 0), 0.0005)


def r_turntable(k, part):
    base, top = p(part, 0), p(part, 1)
    R, H = base["radius"], base["height"]
    k.cyl(R, H, base["at"], "#25313d", "plastic", segs=56)
    k.torus(R * 0.98, 0.0012, (0, -H / 2 + 0.002, 0), "#1a222b", "plastic", segs=56)
    for i in range(8):
        a = 2 * math.pi * i / 8
        k.screw((R * 0.86 * math.cos(a), H / 2 + 0.0004, R * 0.86 * math.sin(a)), r=0.0018)
    k.cyl(top["radius"], top["height"], top["at"], "#c3c8ce", "brushed", segs=56)
    k.torus(top["radius"] * 0.92, 0.0008, (0, top["at"][1] + top["height"] / 2, 0), "#8d939b", "metal", segs=56)
    for i in range(6):
        a = 2 * math.pi * i / 6
        hole_disc(k, (top["radius"] * 0.6 * math.cos(a), top["at"][1] + top["height"] / 2 + 0.00006, top["radius"] * 0.6 * math.sin(a)), 0.0016)


def r_plate_ball(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.box(b["size"], b["at"], "#f4f4f4", "plastic", bevel=0.0012)
    for i in range(1, 10):
        t = -sx / 2 + sx * i / 10
        k.box((0.0006, 0.0001, sz * 0.98), (t, sy / 2 + 0.00005, 0), "#d0d4da", "plastic", bevel=0)
        k.box((sx * 0.98, 0.0001, 0.0006), (0, sy / 2 + 0.00005, t), "#d0d4da", "plastic", bevel=0)
    k.box((sx, 0.003, 0.004), (0, sy / 2 + 0.0015, sz / 2 - 0.002), "#3b3f45", "plastic", bevel=0.0004)
    k.box((sx, 0.003, 0.004), (0, sy / 2 + 0.0015, -sz / 2 + 0.002), "#3b3f45", "plastic", bevel=0.0004)
    k.box((0.004, 0.003, sz), (sx / 2 - 0.002, sy / 2 + 0.0015, 0), "#3b3f45", "plastic", bevel=0.0004)
    k.box((0.004, 0.003, sz), (-sx / 2 + 0.002, sy / 2 + 0.0015, 0), "#3b3f45", "plastic", bevel=0.0004)


def r_ball_steel(k, part):
    s = p(part, 0)
    k.sphere(s["radius"], s["at"], "#e8ebef", "metal", segs=40)


def r_pendulum_rod(k, part):
    rod, bob = p(part, 0), p(part, 1)
    k.cyl(rod["radius"], rod["height"], rod["at"], SILVER, "metal", segs=16)
    k.cyl(bob["radius"], bob["height"], bob["at"], "#c0392b", "metal", segs=40)
    for dy in (-bob["height"] * 0.35, bob["height"] * 0.35):
        k.torus(bob["radius"], 0.0008, (0, bob["at"][1] + dy, 0), "#8e2a1f", "metal", segs=40)
    k.cyl(0.008, 0.012, (0, 0.006, 0), "#3a3a3c", "metal", rot=ALONG_Z, segs=24)


def r_foot(k, part):
    s = p(part, 0)
    k.slab(s["points"], s["height"], s["at"], WHITE, "plastic", bevel=0.0008)
    k.slab([(x * 0.94, z * 0.9) for x, z in s["points"]], 0.0012, (0, -s["height"] / 2 - 0.0006, 0), RUBBER, "rubber", bevel=0.0003)
    for x in (-0.006, 0.006):
        hole_disc(k, (x, s["height"] / 2 + 0.00006, 0), 0.0012)


def r_leg_otto(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.box(b["size"], b["at"], WHITE, "plastic", bevel=0.003)
    k.box((sx * 0.75, sy * 0.45, 0.0002), (0, b["at"][1] + sy * 0.1, sz / 2 + 0.0001), "#d8d8d8", "plastic", bevel=0)
    for i in range(8):
        k.box((sx * 0.98, 0.0003, sz * 1.002), (0, b["at"][1] - sy / 2 + sy * (i + 1) / 9, 0), "#e6e6e6", "plastic", bevel=0)
    k.cyl(0.0035, 0.002, (0, b["at"][1] - sy / 2 - 0.0008, 0), "#d8d8d8", "plastic", segs=20)


def r_leg_segment(k, part):
    c = p(part, 0)
    k.capsule(c["radius"] * 0.85, c["height"], c["at"], ORANGE, "gloss")
    for y in (0.0, -0.06):
        k.cyl(c["radius"] * 1.0, c["radius"] * 2.1, (0, y, 0), "#3a3a3c", "metal", rot=ALONG_Z, segs=24)
        k.cyl(c["radius"] * 0.4, c["radius"] * 2.2, (0, y, 0), SILVER, "metal", rot=ALONG_Z, segs=12)


def r_leg_tip(k, part):
    s = p(part, 0)
    k.sphere(s["radius"], s["at"], RUBBER, "rubber", segs=28)
    k.cyl(s["radius"] * 0.7, s["radius"] * 0.6, (0, s["radius"] * 0.7, 0), "#3a3a3c", "metal", segs=20)


def r_body_otto(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.box(b["size"], b["at"], "#7d3c98", "plastic", bevel=0.004)
    k.box((sx * 1.01, 0.0015, sz * 1.01), (0, sy * 0.25, 0), "#5b2a86", "plastic", bevel=0.0004)
    for z in (-0.013, 0.013):
        k.cyl(0.008, 0.006, (sx / 2 + 0.002, sy * 0.08, z), "#cfd3d8", "brushed", rot=ALONG_X, segs=28)
        k.cyl(0.0065, 0.0004, (sx / 2 + 0.0052, sy * 0.08, z), "#2a2a2a", "plastic", rot=ALONG_X, segs=24, bevel=0)
    k.box((0.0006, 0.004, 0.02), (sx / 2 + 0.0003, -sy * 0.25, 0), "#ff5d5d", "gloss", bevel=0)


def r_segment_snake(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.box((sx * 0.9, sy, sz), (b["at"][0] - sx * 0.05, 0, 0), "#27ae60", "gloss", bevel=0.006)
    for i in range(4):
        k.box((0.002, sy * 1.01, sz * 1.01), (0.008 + i * 0.01, 0, 0), "#1e8449", "gloss", bevel=0.0005)
    k.cyl(0.006, sy * 0.8, (sx - 0.003, 0, 0), "#3a3a3c", "metal", segs=24)
    for z in (-sz * 0.3, sz * 0.3):
        k.cyl(0.003, 0.003, (sx * 0.15, sy * 0.25, z), "#f1c40f", "gloss", rot=ALONG_X, segs=12)


def r_forearm(k, part):
    cap, hand = p(part, 0), p(part, 1)
    r = cap["radius"]
    rings = []
    for i in range(9):
        t = i / 8
        x = -0.035 + t * 0.29
        ry = r * (1.0 - 0.28 * t) * (0.35 + 0.65 * math.sin(min(1, t * 4 + 0.15) * math.pi / 2))
        rings.append(ellipse_x(x, ry * 0.95, ry, n=28))
    loft(k, rings, "#f0c8a0", "plastic")
    for x in (0.03, 0.2):
        k.torus(r * (1 - 0.28 * (x + 0.035) / 0.29) * 0.98, 0.002, (x, 0, 0), "#34495e", "plastic", rot=q_axis((0, 0, 1), math.pi / 2), segs=36)
    k.box(hand["size"], hand["at"], "#e3b68b", "plastic", bevel=0.008)


def r_cuff(k, part):
    c = p(part, 0)
    R, H = c["radius"], c["height"]
    k.tube(R, R * 0.86, H, c["at"], "#34495e", "plastic", rot=c["rot"], segs=48)
    for x in (-H * 0.3, H * 0.3):
        k.torus(R * 1.0, 0.0025, (x, 0, 0), BLACK, "rubber", rot=q_axis((0, 0, 1), math.pi / 2), segs=48)
    k.box((H * 0.6, 0.006, 0.02), (0, R - 0.002, 0), "#2c3e50", "plastic", bevel=0.001)


def r_palm(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.box(b["size"], b["at"], "#f2f2f2", "plastic", bevel=0.007)
    for i in range(4):
        z = -sz * 0.36 + i * sz * 0.24
        k.cyl(0.007, sy * 0.9, (sx / 2 - 0.004, 0, z), "#d8d8d8", "plastic", segs=20)
    k.sphere(0.012, (-sx * 0.15, -sy * 0.15, -sz / 2 + 0.006), "#e6e6e6", "plastic")


def r_finger(k, part):
    c = p(part, 0)
    k.capsule(c["radius"] * 0.92, c["height"], c["at"], "#f2f2f2", "plastic", rot=c["rot"])
    k.cyl(c["radius"] * 0.75, c["radius"] * 2.0, (0, 0, 0), "#9aa0a6", "metal", rot=ALONG_Z, segs=18)
    k.box((c["height"] * 0.6, 0.0012, c["radius"] * 1.2), (c["at"][0] + 0.004, -c["radius"] * 0.85, 0), RUBBER, "rubber", bevel=0.0004)


def r_skirt(k, part):
    c = p(part, 0)
    R, H = c["radius"], c["height"]
    k.cyl(R, H * 0.5, (0, -H * 0.25, 0), RUBBER, "rubber", segs=56, r2=R * 0.8)
    k.cyl(R * 0.75, H * 0.5, (0, H * 0.25, 0), "#2a2a2c", "plastic", segs=48)
    k.cyl(R * 0.2, H * 1.0, (0, 0, 0), "#3a3a3c", "metal", segs=24)
    for i in range(3):
        k.torus(R * (0.85 - i * 0.1), 0.0008, (0, -H * 0.5, 0), "#0a0a0a", "rubber", segs=48)


def r_clamp(k, part):
    a, b, r1, r2 = (p(part, i) for i in range(4))
    for s in (a, b):
        k.box(s["size"], s["at"], "#c3c8ce", "brushed", bevel=0.002)
        for x in (-0.022, 0.022):
            for y in (-0.032, 0.032):
                k.screw((x, y, s["at"][2] + math.copysign(0.0054, s["at"][2])), r=0.0016, rot=ALONG_Z)
    for r in (r1, r2):
        k.cyl(r["radius"], r["height"], r["at"], RUBBER, "rubber", segs=32)
        k.cyl(0.003, 0.04, r["at"], SILVER, "metal", rot=ALONG_Z, segs=12)


def r_sphere_drive(k, part):
    box, shaft = p(part, 0), p(part, 1)
    k.box(box["size"], box["at"], "#2c3e50", "plastic", bevel=0.003)
    k.cyl(shaft["radius"], shaft["height"], shaft["at"], SILVER, "metal", rot=shaft["rot"], segs=16)
    for z in (-0.034, 0.034):
        k.box((0.016, 0.012, 0.006), (0, -0.002, z), "#3a3a3c", "metal", bevel=0.001)
    k.cyl(0.012, 0.03, (0, -0.02, 0), "#c9ced5", "brushed", rot=ALONG_X, segs=32)


# ---------------------------------------------------------------------------------------------
# Grippers and tools


def r_gripper_parallel(k, part):
    body, f1, f2 = p(part, 0), p(part, 1), p(part, 2)
    k.box(body["size"], body["at"], "#9aa0a8", "brushed", bevel=0.002)
    k.box((0.004, 0.012, body["size"][2] * 0.9), (body["size"][0] / 2 + 0.001, 0, 0), "#2a2a2c", "metal", bevel=0.0006)
    for f in (f1, f2):
        k.box(f["size"], f["at"], "#c3c8ce", "brushed", bevel=0.0008)
        side = math.copysign(1, f["at"][2])
        k.box((f["size"][0] * 0.7, f["size"][1] * 0.9, 0.0015), (f["at"][0] + f["size"][0] * 0.12, 0, f["at"][2] - side * 0.0024), RUBBER, "rubber", bevel=0.0003)
    k.cyl(0.006, 0.012, (-body["size"][0] / 2 + 0.004, 0, 0), "#3a7bd5", "metal", rot=ALONG_X, segs=24)


def r_gripper_jaw(k, part):
    a, pad = p(part, 0), p(part, 1)
    k.box(a["size"], a["at"], "#c3c8ce", "brushed", bevel=0.0008)
    k.box(pad["size"], pad["at"], RUBBER, "rubber", bevel=0.0003)
    for i in range(5):
        k.box((0.0006, pad["size"][1], 0.0006), (-0.007 + i * 0.0035, 0, pad["at"][2] + 0.0011), "#050505", "rubber", bevel=0)


def r_claw(k, part):
    base, f1, f2 = p(part, 0), p(part, 1), p(part, 2)
    k.box(base["size"], base["at"], "#3498db", "acrylic", bevel=0.001)
    for f in (f1, f2):
        side = math.copysign(1, f["at"][2])
        pts = [(-0.015, 0.0015), (0.012, 0.0015), (0.015, -0.0005), (0.013, -0.0015), (-0.015, -0.0015)]
        pts = [(f["at"][0] + x, f["at"][2] + side * z) for x, z in pts]
        k.slab(pts, f["size"][1], (0, 0, 0), "#3498db", "acrylic", bevel=0.0005)
        for i in range(4):
            k.box((0.001, f["size"][1] * 0.9, 0.0008), (f["at"][0] - 0.006 + i * 0.005, 0, f["at"][2] - side * 0.0018), "#1f6aa5", "acrylic", bevel=0)
    for z in (-0.006, 0.006):
        k.cyl(0.0055, base["size"][1] * 0.6, (0.004, base["size"][1] * 0.2 + 0.0015, z), "#1f6aa5", "acrylic", segs=12)
    k.box((0.016, 0.006, 0.008), (-0.004, -base["size"][1] / 2 + 0.003, 0), "#2f6db5", "plastic", bevel=0.0006)


def r_release(k, part):
    body, pin = p(part, 0), p(part, 1)
    k.box(body["size"], body["at"], "#1d1d1f", "plastic", bevel=0.0012)
    k.cyl(0.003, 0.002, (0.005, body["size"][1] / 2 + 0.001, 0), WHITE, "plastic", segs=16)
    k.box(pin["size"], pin["at"], SILVER, "metal", bevel=0.0004)
    k.torus(0.0035, 0.0007, (0.005, -0.017, 0), SILVER, "metal", rot=ALONG_Z, segs=20)


def r_pusher(k, part):
    b = p(part, 0)
    L, h, t = b["size"]
    pts = [(x + b["at"][0], z) for x, z in stadium(L, h)]
    # The arm lies in the x-y plane (thin along z): build it in x-z, then turn it.
    k.slab(pts, t, (0, 0, 0), ORANGE, "acrylic", rot=q_axis((1, 0, 0), math.pi / 2), bevel=0.0005)
    k.cyl(0.004, t * 2, (0.004, 0, 0), WHITE, "plastic", rot=ALONG_Z, segs=20)
    for i in range(3):
        hole_disc(k, (0.016 + i * 0.012, 0, t / 2 + 0.00006), 0.0012, "z")


def r_launcher(k, part):
    box, w1, w2 = p(part, 0), p(part, 1), p(part, 2)
    k.box(box["size"], box["at"], "#1d1d1f", "plastic", bevel=0.003)
    k.box((box["size"][0] * 1.0, 0.012, 0.012), (0, 0, 0), "#0a0a0a", "plastic", bevel=0.001)
    for w in (w1, w2):
        k.cyl(w["radius"], w["height"], w["at"], "#e74c3c", "metal", segs=40)
        k.torus(w["radius"] * 0.98, w["height"] * 0.3, w["at"], RUBBER, "rubber", segs=40)
        k.cyl(0.006, 0.012, (w["at"][0], w["at"][1] + 0.012, w["at"][2]), "#c9ced5", "brushed", segs=24)


# ---------------------------------------------------------------------------------------------
# Linear axes and machine heads


def r_axis(k, part):
    rail, carriage = p(part, 0), p(part, 1)
    L = rail["size"][0]
    extrusion(k, L, rail["size"][1], rail["at"])
    x0, x1 = rail["at"][0] - L / 2, rail["at"][0] + L / 2
    # End plates, a motor block at the far end, an idler at the other.
    for x in (x0 + 0.003, x1 - 0.003):
        k.box((0.006, 0.02, 0.02), (x, 0, 0), "#2a2a2c", "plastic", bevel=0.0008)
    k.box((0.02, 0.019, 0.019), (x1 - 0.016, 0, 0), "#1c1c1e", "metal", bevel=0.0015)
    screw = "leadscrew" in part["id"]
    if screw:
        # The screw: a rod with a ring every 4 mm reads as a thread at sandbox scale.
        k.cyl(0.0035, L - 0.03, (rail["at"][0] - 0.004, 0.012, 0), "#c9ced5", "metal", rot=ALONG_X, segs=16)
        n = int((L - 0.03) / 0.004)
        for i in range(n):
            k.cyl(0.0042, 0.0012, (x0 + 0.01 + i * 0.004, 0.012, 0), "#b0b6be", "metal", rot=ALONG_X, segs=16, bevel=0.0003)
    else:
        k.box((L - 0.02, 0.001, 0.006), (rail["at"][0], 0.0105, 0), RUBBER, "rubber", bevel=0)
    cx, cy, cz = carriage["size"]
    k.box(carriage["size"], carriage["at"], "#1d1d1f", "metal", bevel=0.0012)
    for x in (-cx * 0.3, cx * 0.3):
        for z in (-cz * 0.3, cz * 0.3):
            k.screw((x, carriage["at"][1] + cy / 2 + 0.0004, z), r=0.0014)
    for x in (-cx * 0.3, cx * 0.3):
        for z in (-cz / 2 + 0.002, cz / 2 - 0.002):
            k.cyl(0.006, 0.004, (x, 0.004, z), "#2a2a2c", "plastic", rot=ALONG_Z, segs=20)


def r_conveyor(k, part):
    belt = p(part, 0)
    k.box(belt["size"], belt["at"], "#262a2e", "rubber", bevel=0.002)
    for i in range(24):
        x = -0.24 + i * 0.02
        k.box((0.002, 0.0006, 0.076), (x, 0.0053, 0), "#15181b", "rubber", bevel=0)
    for i in (1, 2):
        r = p(part, i)
        k.cyl(r["radius"], r["height"], r["at"], "#c3c8ce", "brushed", rot=r["rot"], segs=32)
        k.cyl(0.004, r["height"] + 0.004, r["at"], SILVER, "metal", rot=r["rot"], segs=12)
    for z in (-0.0425, 0.0425):
        k.box((0.52, 0.016, 0.003), (0, -0.006, z), "#9aa0a8", "brushed", bevel=0.0005)
    for i in range(3, 7):
        leg = p(part, i)
        k.box(leg["size"], leg["at"], "#9aa0a8", "brushed", bevel=0.0008)
        k.box((0.024, 0.003, 0.012), (leg["at"][0], leg["at"][1] - 0.0235, leg["at"][2]), RUBBER, "rubber", bevel=0.0005)


def r_rail(k, part):
    b = p(part, 0)
    extrusion(k, b["size"][0], b["size"][1], b["at"])
    for x in (-b["size"][0] / 2 + 0.002, b["size"][0] / 2 - 0.002):
        k.box((0.004, b["size"][1] * 1.02, b["size"][2] * 1.02), (x, 0, 0), BLACK, "plastic", bevel=0.0006)


def r_head_pen(k, part):
    body, pen = p(part, 0), p(part, 1)
    k.box(body["size"], body["at"], ORANGE, "plastic", bevel=0.002)
    k.box((0.012, 0.012, 0.022), (0.005, 0.006, 0), "#2f6db5", "plastic", bevel=0.0008)
    x, y = pen["at"][0], pen["at"][1]
    k.cyl(pen["radius"], pen["height"] * 0.8, (x, y + pen["height"] * 0.1, 0), "#2980b9", "gloss", segs=24)
    k.cyl(pen["radius"] * 0.8, pen["height"] * 0.12, (x, y - pen["height"] * 0.36, 0), WHITE, "plastic", segs=20, r2=pen["radius"] * 0.3)
    k.cyl(pen["radius"] * 0.2, 0.003, (x, y - pen["height"] / 2 + 0.0015, 0), "#1a1a1a", "plastic", segs=10)
    k.box((0.0012, pen["height"] * 0.35, 0.002), (x + pen["radius"], y + pen["height"] * 0.2, 0), SILVER, "metal", bevel=0)


def r_head_hotend(k, part):
    body, nozzle = p(part, 0), p(part, 1)
    sx, sy, sz = body["size"]
    for i in range(7):
        y = 0.003 + i * 0.0026
        k.cyl(sx * 0.45, 0.0012, (0, y, 0), "#c9ced5", "brushed", segs=32)
    k.cyl(0.004, sy * 0.55, (0, sy * 0.22, 0), "#c9ced5", "brushed", segs=16)
    k.box((sx, sy * 0.28, sz * 0.7), (0, -sy * 0.28, 0), "#d0d4da", "brushed", bevel=0.0008)
    k.cyl(0.0015, sz * 0.75, (sx * 0.25, -sy * 0.28, 0), "#c0392b", "plastic", rot=ALONG_Z, segs=10)
    k.cyl(nozzle["radius"], nozzle["height"], nozzle["at"], "#d4a72c", "brass", rot=nozzle["rot"], segs=6, r2=nozzle["radius"] * 0.3)
    k.box((0.004, sy * 0.5, sz), (-sx / 2 + 0.002, sy * 0.18, 0), "#1d1d1f", "plastic", bevel=0.0006)


def r_head_laser(k, part):
    body, lens = p(part, 0), p(part, 1)
    sx, sy, sz = body["size"]
    k.box((sx * 0.7, sy, sz * 0.7), body["at"], "#1d1d1f", "metal", bevel=0.0012)
    for i in range(8):
        z = -sz / 2 + 0.0006 + i * (sz - 0.0012) / 7
        k.box((sx, sy * 0.7, 0.0012), (0, sy * 0.1, z), "#2a2a2c", "metal", bevel=0)
    k.cyl(lens["radius"], lens["height"], lens["at"], SILVER, "metal", segs=24)
    k.cyl(lens["radius"] * 0.5, 0.0005, (0, lens["at"][1] - lens["height"] / 2 - 0.0002, 0), "#ff3b3b", "gloss", segs=16, bevel=0)
    k.tube(sx * 0.42, sx * 0.38, 0.004, (0, sy / 2 - 0.002, 0), "#2a2a2c", "plastic", segs=32)


def r_spindle(k, part):
    body, bit = p(part, 0), p(part, 1)
    R, H = body["radius"], body["height"]
    k.cyl(R, H, body["at"], "#6f7b85", "metal", segs=48)
    for i in range(6):
        k.torus(R, 0.001, (0, H / 2 - 0.006 - i * 0.004, 0), "#4f5962", "metal", segs=48)
    k.cyl(R * 0.5, 0.008, (0, -H / 2 - 0.004, 0), "#c9ced5", "metal", segs=6)
    k.cyl(bit["radius"], bit["height"], bit["at"], "#d9dde2", "metal", segs=10)
    for i in range(3):
        k.torus(bit["radius"] * 0.95, 0.0005, (0, bit["at"][1] - bit["height"] * 0.3 + i * 0.003, 0), "#9aa0a6", "metal", segs=12)


def r_arm_delta(k, part):
    for r in part["primitives"]:
        k.cyl(r["radius"], r["height"] * 0.92, r["at"], CARBON, "carbon", segs=16)
        for dy in (-r["height"] / 2 + 0.003, r["height"] / 2 - 0.003):
            k.sphere(r["radius"] * 1.6, (r["at"][0], r["at"][1] + dy, r["at"][2]), SILVER, "metal", segs=16)


def r_effector(k, part):
    s = p(part, 0)
    k.slab(s["points"], s["height"], s["at"], ORANGE, "plastic", bevel=0.001)
    for x, z in s["points"]:
        k.sphere(0.0025, (x * 0.8, s["height"] / 2 + 0.0015, z * 0.8), SILVER, "metal", segs=14)
    hole_disc(k, (0, s["height"] / 2 + 0.00006, 0), 0.006)


def r_gantry(k, part):
    for i in range(8):
        b = p(part, i)
        along = "xyz"[max(range(3), key=lambda j: b["size"][j])]
        extrusion(k, max(b["size"]), min(b["size"]), b["at"], along=along)
    bed = p(part, 8)
    k.box(bed["size"], bed["at"], "#ecf0f1", "plastic", bevel=0.001)
    for x in (-0.18, 0.18):
        for z in (-0.18, 0.18):
            k.box((0.015, 0.006, 0.015), (x, 0.016, z), "#2a2a2c", "metal", bevel=0.001)
            k.box((0.025, 0.025, 0.004), (x * 1.06, 0.022, z * 1.06), "#2a2a2c", "metal", bevel=0.001)


# ---------------------------------------------------------------------------------------------
# Drone and rig parts


def r_frame_coax(k, part):
    c = p(part, 0)
    R, H = c["radius"], c["height"]
    k.cyl(R, H, c["at"], "#f4f4f4", "gloss", segs=48)
    for y in (-H * 0.35, H * 0.35):
        k.torus(R, 0.0015, (0, y, 0), "#bfc5cc", "plastic", segs=48)
    k.box((0.0006, H * 0.3, R * 0.8), (R - 0.0001, 0, 0), "#2a2a2c", "gloss", bevel=0)
    for i in range(6):
        a = 2 * math.pi * i / 6
        k.box((0.004, 0.0015, 0.0006), (R * math.cos(a), H * 0.25, R * math.sin(a)), "#222222", "plastic", rot=q_axis((0, 1, 0), -a), bevel=0)


def r_rig_gimbal(k, part):
    b = p(part, 0)
    L, h, w = b["size"]
    k.box(b["size"], b["at"], CARBON, "carbon", bevel=0.001)
    for x in (-L / 2 + 0.015, L / 2 - 0.015):
        k.cyl(0.014, h * 1.05, (x, 0, 0), CARBON, "carbon", segs=32)
        for i in range(4):
            a = math.pi / 4 + i * math.pi / 2
            k.screw((x + 0.009 * math.cos(a), h / 2 + 0.0004, 0.009 * math.sin(a)), r=0.0009)
    k.cyl(0.006, w * 1.1, (0, 0, 0), SILVER, "metal", rot=ALONG_Z, segs=24)


def r_gimbal_stand(k, part):
    base, post = p(part, 0), p(part, 1)
    k.box(base["size"], base["at"], WOOD, "plastic", bevel=0.003)
    for i in range(1, 6):
        k.box((base["size"][0], 0.0003, 0.0008), (0, base["size"][1] + 0.00015, -0.1 + i * 0.034), "#8a6548", "plastic", bevel=0)
    extrusion(k, post["size"][1], post["size"][0], post["at"], along="y", color="#8d939b")
    k.cyl(0.012, 0.03, (0, 0.29, 0), "#2a2a2c", "metal", rot=ALONG_Z, segs=32)
    for x in (-0.13, 0.13):
        for z in (-0.085, 0.085):
            k.cyl(0.008, 0.003, (x, -0.0005, z), RUBBER, "rubber", segs=16)


def r_skids(k, part):
    for i in (0, 1):
        s = p(part, i)
        L = s["size"][0]
        k.cyl(0.004, L * 0.92, s["at"], CARBON, "carbon", rot=ALONG_X, segs=16)
        for side in (-1, 1):
            k.sphere(0.004, (s["at"][0] + side * (L / 2 - 0.004), s["at"][1], s["at"][2]), CARBON, "carbon", segs=16)
        k.cyl(0.006, 0.04, (s["at"][0] - 0.06, s["at"][1], s["at"][2]), "#f39c12", "foam", rot=ALONG_X, segs=16)
        k.cyl(0.006, 0.04, (s["at"][0] + 0.06, s["at"][1], s["at"][2]), "#f39c12", "foam", rot=ALONG_X, segs=16)
    for i in range(2, 6):
        s = p(part, i)
        k.cyl(0.003, s["size"][1], s["at"], CARBON, "carbon", segs=12)
        k.box((0.012, 0.008, 0.012), (s["at"][0], -0.004, s["at"][2]), "#2a2a2c", "plastic", bevel=0.001)


def r_parcel(k, part):
    box, hook = p(part, 0), p(part, 1)
    sx, sy, sz = box["size"]
    k.box(box["size"], box["at"], CARDBOARD, "plastic", bevel=0.0015)
    k.box((sx * 1.005, sy * 1.005, 0.012), (0, 0, 0), "#d9c79e", "plastic", bevel=0)
    k.box((0.02, 0.0003, 0.015), (sx * 0.2, sy / 2 + 0.0002, sz * 0.25), WHITE, "plastic", bevel=0)
    k.box((0.012, 0.0003, 0.003), (sx * 0.2, sy / 2 + 0.0004, sz * 0.25), BLACK, "plastic", bevel=0)
    k.torus(0.004, 0.0008, (hook["at"][0], hook["at"][1] + 0.001, 0), "#8d939b", "metal", rot=ALONG_Z, segs=20)


def r_heli_fuselage(k, part):
    body, boom, s1, s2 = (p(part, i) for i in range(4))
    sx, sy, sz = body["size"]
    rings = []
    for i in range(11):
        t = i / 10
        x = -sx / 2 + sx * t
        f = math.sin(math.pi * (0.08 + 0.84 * t)) ** 0.5
        rings.append(ellipse_x(x, sy / 2 * f, sz / 2 * f, cy=0.0, n=28, power=2.6))
    loft(k, rings, "#2c3e50", "gloss")
    rings = [ellipse_x(sx * 0.1 + sx * 0.38 * t, sy * 0.3 * math.sin(math.pi * (0.1 + 0.8 * t)) ** 0.5, sz * 0.32 * math.sin(math.pi * (0.1 + 0.8 * t)) ** 0.5, cy=sy * 0.18, n=24) for t in [i / 8 for i in range(9)]]
    loft(k, rings, "#4a90c2", "acrylic")
    k.cyl(boom["radius"], boom["height"], boom["at"], "#c3c8ce", "brushed", rot=boom["rot"], segs=20)
    k.slab([(-0.48, 0.0), (-0.5, 0.0), (-0.5, 0.04), (-0.47, 0.03)], 0.002, (0, 0.02, 0), "#2c3e50", "gloss", rot=q_axis((1, 0, 0), -math.pi / 2))
    for s in (s1, s2):
        k.cyl(0.003, s["size"][0], s["at"], "#c3c8ce", "brushed", rot=ALONG_X, segs=12)
        for x in (-0.06, 0.06):
            k.cyl(0.002, 0.03, (x, -0.055, s["at"][2] * 0.9), "#c3c8ce", "brushed", segs=10)


# ---------------------------------------------------------------------------------------------
# Aircraft


def r_fuselage_plane(k, part):
    cap, boom = p(part, 0), p(part, 1)
    r = cap["radius"]
    x_nose, x_tail = cap["height"] / 2 + r, -cap["height"] / 2 - r
    rings = []
    for i in range(17):
        t = i / 16
        x = x_tail + (x_nose - x_tail) * t
        if t > 0.8:
            f = math.sqrt(max(0.0, 1 - ((t - 0.8) / 0.2) ** 2)) * 0.97 + 0.03
        elif t < 0.45:
            f = 0.25 + 0.75 * (t / 0.45) ** 0.7
        else:
            f = 1.0
        rings.append(ellipse_x(x, r * f, r * f, n=28))
    loft(k, rings, "#ecf0f1", "foam")
    rings = [ellipse_x(0.06 + 0.16 * t, r * 0.45 * math.sin(math.pi * t) ** 0.6 + 0.001, r * 0.55 * math.sin(math.pi * t) ** 0.6 + 0.001, cy=r * 0.7, n=20) for t in [i / 8 for i in range(9)]]
    loft(k, rings, "#1f2d3d", "acrylic")
    k.cyl(boom["size"][1] / 2, boom["size"][0], boom["at"], CARBON, "carbon", rot=ALONG_X, segs=16)
    k.cyl(0.012, 0.006, (x_nose + 0.001, 0, 0), "#2a2a2c", "metal", rot=ALONG_X, segs=24)
    k.box((0.004, 0.006, 0.02), (0.12, -r * 0.85, 0), "#3a3a3c", "plastic", bevel=0.001)


def r_wing(k, part):
    w = p(part, 0)
    c, t, span = w["size"]
    st = []
    for i in range(9):
        z = -span / 2 + span * i / 8
        tip = abs(z) / (span / 2)
        f = 1.0 if tip < 0.94 else 1.0 - (tip - 0.94) * 4
        st.append((z, -c * 0.02 * tip, c * f, t * (1 - 0.35 * tip), 0.0))
    wing_z(k, st, "#ecf0f1", "foam")
    for side in (-1, 1):
        k.box((c * 0.22, 0.0003, span * 0.3), (-c * 0.36, t * 0.25, side * span * 0.3), "#bdc3c7", "foam", bevel=0)
        k.box((0.03, 0.0003, 0.04), (0.0, t * 0.48, side * span * 0.2), "#cfd4da", "plastic", bevel=0)


def r_wing_flying(k, part):
    for prim in part["primitives"]:
        (le0, _), (le1, tip), (te1, _), (te0, _) = prim["points"]
        st = []
        for i in range(9):
            tt = i / 8
            le = le0 + (le1 - le0) * tt
            te = te0 + (te1 - te0) * tt
            st.append((tip * tt, (le + te) / 2, le - te, prim["height"] * (1 - 0.5 * tt), 0.0))
        wing_z(k, st, "#8e9aa3", "foam")
        fin = [(te1 + x, y) for x, y in ((0.02, 0.0), (0.0, 0.0), (0.0, 0.05), (0.015, 0.04))]
        k.slab(fin, 0.002, (0, 0.006, tip - math.copysign(0.001, tip)), "#2c3e50", "foam", rot=q_axis((1, 0, 0), -math.pi / 2))
    k.box((0.07, 0.012, 0.04), (0.02, 0.006, 0), "#2c3e50", "foam", bevel=0.004)


def r_wing_vtol(k, part):
    w, b1, b2 = p(part, 0), p(part, 1), p(part, 2)
    c, t, span = w["size"]
    st = [(-span / 2 + span * i / 10, 0.0, c * (1 - 0.25 * abs(i - 5) / 5), t * (1 - 0.3 * abs(i - 5) / 5), 0.0) for i in range(11)]
    wing_z(k, st, "#ecf0f1", "foam")
    for b in (b1, b2):
        k.cyl(b["size"][1] / 2, b["size"][0], b["at"], CARBON, "carbon", rot=ALONG_X, segs=16)
        for x in (-b["size"][0] / 2 + 0.01, b["size"][0] / 2 - 0.01):
            k.cyl(0.011, 0.01, (x, b["at"][1] + 0.008, b["at"][2]), "#2a2a2c", "metal", segs=24)


def r_tail_h(k, part):
    w = p(part, 0)
    c, t, span = w["size"]
    st = [(-span / 2 + span * i / 6, 0.0, c * (1 - 0.3 * abs(i - 3) / 3), t, 0.0) for i in range(7)]
    wing_z(k, st, "#ecf0f1", "foam")


def r_tail_v(k, part):
    w = p(part, 0)
    c, h, t = w["size"]
    rings = []
    for i in range(7):
        tt = i / 6
        y = h * tt
        ch = c * (1 - 0.4 * tt)
        xc = -c * 0.2 * tt
        rings.append([(xc + x, y, yy) for x, yy in airfoil(ch, t)])
    loft(k, rings, "#ecf0f1", "foam", smooth=70)


def r_surface(k, part):
    s = p(part, 0)
    c, t, span = s["size"]
    surface_z(k, c, t, span, (0, 0, 0), "#bdc3c7", "foam")


def r_rotor_head(k, part):
    hub, span = p(part, 0), p(part, 1)
    k.cyl(hub["radius"], hub["height"], hub["at"], "#7f8c8d", "metal", segs=32)
    k.cyl(hub["radius"] * 1.6, 0.004, (0, -0.008, 0), "#3a3a3c", "metal", segs=32)
    k.box((0.05, 0.008, 0.012), (0, span["at"][1] - 0.002, 0), "#2a2a2c", "metal", bevel=0.001)
    L = span["size"][0] / 2
    for side in (0, 1):
        k.blade(L, span["size"][2], span["size"][2] * 0.9, span["size"][1], math.radians(6), (0, span["at"][1], 0), "#2b2b2b", "carbon", rot=q_axis((0, 1, 0), math.pi * side))
        k.box((0.02, 0.006, 0.012), (math.cos(math.pi * side) * 0.025, span["at"][1], 0), "#3a3a3c", "metal", bevel=0.001)


def r_rotor_tail(k, part):
    hub, span = p(part, 0), p(part, 1)
    k.cyl(hub["radius"], hub["height"], hub["at"], "#7f8c8d", "metal", rot=hub["rot"], segs=24)
    L = span["size"][0] / 2
    for side in (0, 1):
        rot = q_mul(q_axis((0, 0, 1), math.pi * side), q_axis((1, 0, 0), math.pi / 2))
        k.blade(L, span["size"][1], span["size"][1] * 0.8, span["size"][2], math.radians(10), (0, 0, span["at"][2]), "#2b2b2b", "carbon", rot=rot)


def r_blimp(k, part):
    env, gondola = p(part, 0), p(part, 1)
    r = env["radius"]
    L = env["height"] / 2 + r
    rings = []
    for i in range(21):
        t = i / 20
        x = -L + 2 * L * t
        f = math.sqrt(max(0.0, 1 - ((x + 0.08) / (L + (0.08 if x < -0.08 else -0.08))) ** 2)) if abs(x + 0.08) < L else 0.0
        f = max(f, 0.03)
        rings.append(ellipse_x(x, r * f, r * f, n=32))
    loft(k, rings, "#dfe6e9", "gloss")
    for a in (0, math.pi / 2, math.pi, 3 * math.pi / 2):
        rot = q_axis((1, 0, 0), a)
        pts = [(-0.4, 0.0), (-0.58, 0.0), (-0.58, 0.07), (-0.46, 0.07)]
        k.slab(pts, 0.003, world((0, 0, 0), rot, (0, 0.11, 0)), "#e17055", "foam", rot=q_mul(rot, q_axis((1, 0, 0), -math.pi / 2)))
    gx, gy, gz = gondola["size"]
    k.box(gondola["size"], gondola["at"], "#2d3436", "plastic", bevel=0.006)
    for z in (-gz / 2 - 0.004, gz / 2 + 0.004):
        k.cyl(0.012, 0.002, (0, gondola["at"][1], z), "#636e72", "plastic", rot=ALONG_Z, segs=24)


# ---------------------------------------------------------------------------------------------
# Boats and underwater


def hull_from_outline(k, outline, depth, at, color, deck_color="#d9dde2"):
    """A V-bottomed hull whose deck follows `outline` (x, half-width pairs from bow to stern)."""
    rings = []
    for x, hw in outline:
        hw = max(hw, 0.002)
        ring = []
        n = 16
        for i in range(n):
            a = 2 * math.pi * i / n
            c, s = math.cos(a), math.sin(a)
            # Upper half: a flat deck; lower half: a V hull.
            y = depth / 2 if s > 0 else -depth / 2 * abs(s) ** 0.7
            z = hw * c * (1.0 if s > 0 else (1 - 0.25 * abs(s)))
            ring.append((at[0] + x, at[1] + y * (abs(s) ** 0.15 if s > 0 else 1), at[2] + z))
        rings.append(ring)
    loft(k, rings, color, "gloss", smooth=55)


def outline_from_points(points, n=14):
    """Turns a symmetric catalog outline (x, z points) into (x, half-width) stations."""
    xs = [x for x, _ in points]
    x0, x1 = min(xs), max(xs)
    up = sorted([(x, abs(z)) for x, z in points if z >= 0])

    def width(x):
        for (xa, za), (xb, zb) in zip(up, up[1:]):
            if xa <= x <= xb:
                return za + (zb - za) * (x - xa) / (xb - xa or 1)
        return 0.0

    return [(x1 - (x1 - x0) * i / (n - 1), width(x1 - (x1 - x0) * i / (n - 1))) for i in range(n)]


def r_hull_mono(k, part):
    s = p(part, 0)
    outline = outline_from_points(s["points"])
    hull_from_outline(k, outline, s["height"], s["at"], "#f5f6fa")
    k.box((0.12, 0.012, 0.07), (-0.05, s["height"] / 2 + 0.006, 0), "#2d6fcf", "gloss", bevel=0.003)
    k.box((0.06, 0.008, 0.06), (0.06, s["height"] / 2 + 0.004, 0), "#dfe4ea", "plastic", bevel=0.002)
    k.torus(0.012, 0.0015, (-0.15, s["height"] / 2 + 0.002, 0), "#e74c3c", "gloss", segs=20)


def r_hull_cat(k, part):
    h1, h2, deck = p(part, 0), p(part, 1), p(part, 2)
    for h in (h1, h2):
        r = h["radius"]
        L = h["height"] / 2 + r
        rings = []
        for i in range(15):
            t = i / 14
            x = -L + 2 * L * t
            f = (0.5 + 0.5 * math.sin(math.pi * min(1, t * 1.2))) if t < 0.85 else max(0.05, (1 - t) / 0.15 * 0.9)
            ring = ellipse_x(x, r * f, r * f * 0.8, cz=h["at"][2], n=20)
            rings.append(ring)
        loft(k, rings, "#f5f6fa", "gloss")
    k.box(deck["size"], deck["at"], "#dcdde1", "brushed", bevel=0.001)
    for x in (-0.1, 0.1):
        k.cyl(0.004, 0.24, (x, 0.035, 0), "#9aa0a6", "metal", rot=ALONG_Z, segs=12)
    k.box((0.1, 0.03, 0.08), (0, 0.058, 0), "#2d6fcf", "gloss", bevel=0.004)


def r_hull_sail(k, part):
    s = p(part, 0)
    outline = outline_from_points(s["points"])
    hull_from_outline(k, outline, s["height"], s["at"], "#f5f6fa")
    k.box((0.14, 0.003, 0.06), (-0.17, s["height"] / 2 + 0.0015, 0), "#c8a165", "plastic", bevel=0.0008)
    k.box((0.6, 0.002, 0.004), (0, s["height"] / 2 + 0.001, 0), "#2d6fcf", "gloss", bevel=0)


def r_hull_rov(k, part):
    base, t1, t2, foam = (p(part, i) for i in range(4))
    k.box(base["size"], base["at"], "#1d1d1f", "plastic", bevel=0.002)
    for z in (-0.145, 0.145):
        k.box((0.38, 0.11, 0.008), (0, -0.05, z), "#1d1d1f", "plastic", bevel=0.002)
        for x in (-0.12, 0.0, 0.12):
            hole_disc(k, (x, -0.05, z + math.copysign(0.0041, z)), 0.02, "z")
    for t in (t1, t2):
        k.cyl(t["radius"], t["height"] * 0.9, t["at"], "#dfe4ea", "acrylic", rot=t["rot"], segs=40)
        for side in (-1, 1):
            k.cyl(t["radius"] * 1.06, 0.012, (side * t["height"] * 0.45, t["at"][1], t["at"][2]), "#2a2a2c", "metal", rot=ALONG_X, segs=40)
        k.cyl(t["radius"] * 0.7, t["height"] * 0.6, t["at"], "#1f6b3a", "pcb", rot=t["rot"], segs=24)
    k.box(foam["size"], foam["at"], "#f1c40f", "foam", bevel=0.006)


def r_fish(k, part):
    cap, head = p(part, 0), p(part, 1)
    r = cap["radius"]
    x0, x1 = -cap["height"] / 2 - r, head["at"][0] + head["height"] / 2
    rings = []
    for i in range(17):
        t = i / 16
        x = x0 + (x1 - x0) * t
        f = min(1.0, 1.06 * math.sin(math.pi * (0.04 + 0.92 * t) ** 0.85)) if t < 0.85 else (1 - t) / 0.15 * 0.75 + 0.05
        f = max(f, 0.05)
        rings.append(ellipse_x(x, r * f, r * f, n=24))
    loft(k, rings, "#e67e22", "gloss")
    for z in (-r * 0.45, r * 0.45):
        k.sphere(0.006, (x1 - 0.03, r * 0.3, z), WHITE, "gloss")
        k.sphere(0.0035, (x1 - 0.028, r * 0.31, z * 1.08), BLACK, "gloss")
    k.slab([(0.02, 0.0), (-0.04, 0.0), (-0.03, 0.014)], 0.002, (0, r * 0.98, 0), "#d35400", "gloss", rot=q_axis((1, 0, 0), -math.pi / 2))
    for i in range(5):
        k.box((0.0008, r * 1.6, r * 1.4 * 0.7), (x0 + 0.05 + i * 0.04, 0, 0), "#d35400", "gloss", bevel=0)


def r_fin_tail(k, part):
    for s in part["primitives"]:
        k.slab(s["points"], s["height"], s["at"], "#e67e22", "gloss", rot=s["rot"])
        (_, _), (xb, zb), _ = s["points"]
        for i in range(1, 4):
            t = i / 4
            k.box((0.0006, abs(zb) * t, 0.0035), (xb * t, -math.copysign(1, zb) * abs(zb) * t / 2, 0), "#d35400", "gloss", rot=q_axis((0, 0, 1), math.copysign(0.6, -zb)), bevel=0)


def r_keel(k, part):
    fin, bulb = p(part, 0), p(part, 1)
    c, h, t = fin["size"]
    rings = [[(x, y, yy) for x, yy in airfoil(c, t)] for y in (fin["at"][1] - h / 2, fin["at"][1] + h / 2)]
    loft(k, rings, "#1d1d1f", "gloss", smooth=70)
    r = bulb["radius"]
    L = bulb["height"] / 2 + r
    rings = [ellipse_x(-L + 2 * L * i / 12, r * max(0.06, math.sin(math.pi * (0.05 + 0.9 * i / 12)) ** 0.7), r * max(0.06, math.sin(math.pi * (0.05 + 0.9 * i / 12)) ** 0.7), cy=bulb["at"][1], n=24) for i in range(13)]
    loft(k, rings, "#6b7480", "metal")


def r_rudder_boat(k, part):
    b = p(part, 0)
    c, h, t = b["size"]
    rings = []
    for i in range(6):
        tt = i / 5
        y = -h * tt
        ch = c * (1 - 0.35 * tt ** 2)
        rings.append([(xx, y, yy) for xx, yy in airfoil(ch, t)])
    loft(k, rings, "#1d1d1f", "gloss", at=(-c / 2, 0, 0), smooth=70)
    k.cyl(0.002, 0.012, (-0.004, -0.006, 0), SILVER, "metal", segs=12)


def r_sail_rig(k, part):
    mast, boom, sail = p(part, 0), p(part, 1), p(part, 2)
    k.cyl(mast["radius"], mast["height"], mast["at"], "#c3c8ce", "brushed", segs=16)
    k.cyl(boom["radius"], boom["height"], boom["at"], "#c3c8ce", "brushed", rot=boom["rot"], segs=14)
    k.slab(sail["points"], 0.0012, sail["at"], "#fafafa", "foam", rot=sail["rot"], bevel=0)
    for i in range(1, 4):
        t = i / 4
        k.box((0.22 * (1 - t) * 0.8, 0.002, 0.0016), (-0.11 * (1 - t) * 0.8, 0.06 + 0.72 * t, 0), "#9aa0a6", "plastic", bevel=0)
    k.cyl(0.006, 0.004, (0, 0.798, 0), "#2a2a2c", "plastic", segs=16)


def r_thruster(k, part):
    duct, pod = p(part, 0), p(part, 1)
    R, L = duct["radius"], duct["height"]
    k.tube(R, R * 0.86, L * 0.6, (-L * 0.2, 0, 0), "#1d1d1f", "plastic", rot=duct["rot"], segs=48)
    k.torus(R * 0.93, R * 0.07, (-L * 0.5 + R * 0.07, 0, 0), "#1d1d1f", "plastic", rot=q_axis((0, 0, 1), math.pi / 2), segs=48)
    k.cyl(pod["radius"], pod["height"], pod["at"], "#2c3e50", "metal", rot=pod["rot"], segs=32)
    k.cyl(pod["radius"] * 0.9, L * 0.18, (pod["height"] / 2 + L * 0.085, 0, 0), "#2c3e50", "metal", rot=q_axis((0, 0, 1), -math.pi / 2), segs=32, r2=pod["radius"] * 0.3)
    for i in range(3):
        a = 2 * math.pi * i / 3
        k.box((0.02, R * 0.78, 0.002), (-L * 0.32, 0, 0), "#1d1d1f", "plastic", rot=q_axis((1, 0, 0), a), bevel=0)
    for i in range(3):
        a = 2 * math.pi * i / 3
        k.blade(R * 0.8 - pod["radius"], 0.018, 0.016, 0.003, math.radians(30), (-L * 0.12, 0, 0), "#e8ecef", "plastic", rot=q_mul(q_axis((1, 0, 0), a), q_axis((0, 0, 1), math.pi / 2)))
    k.cyl(0.003, 0.012, (L * 0.44, pod["radius"] * 0.6, 0), BLACK, "rubber", rot=ALONG_X, segs=10)


def r_thruster_mini(k, part):
    body, guard = p(part, 0), p(part, 1)
    k.cyl(body["radius"], body["height"], body["at"], "#1d1d1f", "metal", rot=body["rot"], segs=32)
    k.cyl(body["radius"] * 0.8, 0.004, (body["height"] / 2 - 0.002, 0, 0), "#1d1d1f", "metal", rot=ALONG_X, segs=32, r2=body["radius"] * 0.3)
    k.tube(guard["radius"], guard["radius"] * 0.85, guard["height"], guard["at"], "#e67e22", "plastic", rot=guard["rot"], segs=36)
    for i in range(3):
        a = 2 * math.pi * i / 3
        k.blade(guard["radius"] * 0.8, 0.008, 0.007, 0.0015, math.radians(30), guard["at"], "#e8ecef", "plastic", rot=q_mul(q_axis((1, 0, 0), a), q_axis((0, 0, 1), math.pi / 2)))


def r_ballast(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.box(b["size"], b["at"], "#6b7480", "metal", bevel=0.002)
    for x in (-sx * 0.3, sx * 0.3):
        hole_disc(k, (x, sy / 2 + 0.00006, 0), 0.003)
    k.box((sx * 0.3, 0.0003, sz * 0.3), (0, sy / 2 + 0.00015, 0), "#59616c", "metal", bevel=0)


def r_float(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.box(b["size"], b["at"], "#f1c40f", "foam", bevel=0.008)
    k.box((0.012, sy * 1.02, sz * 1.02), (0, 0, 0), "#2d3436", "plastic", bevel=0.001)


# ---------------------------------------------------------------------------------------------
# Electronics and sensors


def r_esc_4in1(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    t = 0.0016
    k.box((sx, t, sz), (0, t / 2, 0), "#1c1c1c", "pcb", bevel=0.0005)
    for x in (-sx * 0.4, sx * 0.4):
        for z in (-sz * 0.4, sz * 0.4):
            k.torus(0.0018, 0.0006, (x, t + 0.0001, z), GOLD, "brass", segs=16)
            k.chip((0.005, 0.0012, 0.005), (x * 0.45, t + 0.0006, z * 0.45), "#111111")
            k.box((0.004, 0.0002, 0.003), (x * 1.08, t + 0.0001, z * 0.6), GOLD, "brass", bevel=0)
    k.chip((0.006, 0.001, 0.006), (0, t + 0.0005, 0), "#111111")
    k.cyl(0.004, sy - t - 0.0005, (sx * 0.38, t + (sy - t) / 2, 0), "#1d3d8f", "plastic", segs=20)


def r_gps(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.box((sx, 0.0016, sz), (0, -sy / 2 + 0.0008, 0), "#1d7a44", "pcb", bevel=0.0004)
    k.box((sx * 0.7, sy - 0.0016, sz * 0.7), (0, 0.0008, 0), "#d8c9a8", "plastic", bevel=0.001)
    k.box((sx * 0.5, 0.0002, sz * 0.5), (0, sy / 2 + 0.0001, 0), "#c3c8ce", "metal", bevel=0)
    k.cyl(0.001, 0.0004, (0, sy / 2 + 0.0003, 0), "#c9a227", "brass", segs=12, bevel=0)


def r_flat_breakout(k, part, color, chip=(0.003, 0.0008, 0.003), holes=5):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.box(b["size"], b["at"], color, "pcb", bevel=0.0003)
    k.chip(chip, (sx * 0.05, sy / 2 + chip[1] / 2, 0), "#111111", legs=False)
    for i in range(holes):
        z = (i - (holes - 1) / 2) * 0.00254
        k.torus(0.0006, 0.0003, (-sx / 2 + 0.0015, sy / 2 + 0.00005, z), GOLD, "brass", segs=12)


def r_depth(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.cyl(sy / 2, sx * 0.6, (-sx * 0.2, 0, 0), "#c3c8ce", "brushed", rot=ALONG_X, segs=6)
    k.cyl(sy * 0.42, sx * 0.4, (sx * 0.3, 0, 0), "#c3c8ce", "brushed", rot=ALONG_X, segs=32)
    for i in range(5):
        k.torus(sy * 0.42, 0.0004, (sx * 0.14 + i * 0.002, 0, 0), "#9aa0a6", "metal", rot=q_axis((0, 0, 1), math.pi / 2), segs=24)
    k.torus(sy * 0.4, 0.0008, (sx * 0.1, 0, 0), "#111111", "rubber", rot=q_axis((0, 0, 1), math.pi / 2), segs=24)
    k.cyl(sy * 0.2, 0.0004, (sx / 2, 0, 0), "#e6e6e6", "plastic", rot=ALONG_X, segs=16, bevel=0)


def r_wind(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.box((0.02, 0.016, sz), (0, -sy / 2 + 0.008, 0), "#ecf0f1", "plastic", bevel=0.002)
    k.cyl(0.0025, sy * 0.55, (0, -0.01, 0), SILVER, "metal", segs=12)
    k.slab([(-0.03, -0.009), (-0.015, -0.009), (-0.015, 0.01), (-0.03, 0.016)], 0.0015, (0, 0.012, 0), "#e74c3c", "plastic", rot=q_axis((1, 0, 0), -math.pi / 2))
    k.box((0.045, 0.002, 0.002), (-0.0075, 0.012, 0), SILVER, "metal", bevel=0)
    k.cyl(0.0035, 0.008, (0.026, 0.012, 0), "#2a2a2c", "metal", rot=ALONG_X, segs=16, r2=0.001)
    k.sphere(0.003, (0, sy / 2 - 0.003, 0), "#2a2a2c", "metal")
    k.cyl(0.0012, sy / 2 - 0.012, (0, (sy / 2 + 0.012) / 2 - 0.0015, 0), SILVER, "metal", segs=10)


def r_bumper(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.box((sx * 0.5, sy, sz), (-sx * 0.25, 0, 0), "#1d1d1f", "plastic", bevel=0.001)
    k.capsule(sx * 0.25, sz - sx * 0.5, (sx * 0.25, 0, 0), RUBBER, "rubber", rot=ALONG_Z)
    for z in (-sz * 0.3, sz * 0.3):
        k.box((0.004, 0.006, 0.008), (-sx * 0.3, -sy * 0.2, z), "#2d6fcf", "plastic", bevel=0.0004)


def r_emg(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.box((0.0016, sy, sz), (-sx / 2 + 0.0008, 0, 0), "#c0392b", "pcb", bevel=0.0003)
    for z in (-sz * 0.33, 0, sz * 0.33):
        k.cyl(0.0035, sx - 0.0016, (0.0008, 0, z), "#d9dde2", "metal", rot=ALONG_X, segs=20)
    k.chip((0.004, 0.0008, 0.003), (-sx / 2 - 0.0004, sy * 0.3, 0), "#111111", legs=False, rot=q_axis((0, 0, 1), math.pi / 2))


def r_fsr(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    r = sy / 2
    k.cyl(r, sx, (0, 0, 0), "#2a2a2c", "plastic", rot=ALONG_X, segs=32)
    for i in range(4):
        k.torus(r * (0.25 + i * 0.18), 0.0002, (sx / 2 + 0.0001, 0, 0), "#9aa0a6", "metal", rot=q_axis((0, 0, 1), math.pi / 2), segs=28)


def r_loadcell(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.box(b["size"], b["at"], "#c3c8ce", "brushed", bevel=0.0008)
    for x in (-0.006, 0.006):
        hole_disc(k, (x, 0, sz / 2 + 0.00006), 0.004, "z")
        hole_disc(k, (x, 0, -sz / 2 - 0.00006), 0.004, "z")
    k.box((0.012, 0.0002, sz * 0.6), (0, 0, 0) if False else (0, sy / 2 + 0.0001, 0), "#f2f2f2", "plastic", bevel=0)
    for x in (-sx * 0.4, -sx * 0.3, sx * 0.3, sx * 0.4):
        hole_disc(k, (x, sy / 2 + 0.00006, 0), 0.0018)
    for i, c in enumerate(("#c0392b", "#111111", "#27ae60", "#f2f2f2")):
        k.cyl(0.0005, 0.004, (-sx / 2 + 0.002, sy * 0.3 + 0.0006, (i - 1.5) * 0.0013), c, "plastic", rot=ALONG_X, segs=8)


def r_encoder(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    r = sy / 2
    k.cyl(r, sx * 0.4, (0, 0, 0), "#1d1d1f", "plastic", rot=ALONG_X, segs=48)
    for i in range(20):
        a = 2 * math.pi * i / 20
        k.box((sx * 0.42, r * 0.2, r * 0.07), (0, r * 0.8 * math.cos(a), r * 0.8 * math.sin(a)), "#d8d8d8", "plastic", rot=q_axis((1, 0, 0), -a), bevel=0)
    k.cyl(r * 0.2, sx, (0, 0, 0), SILVER, "metal", rot=ALONG_X, segs=16)


def r_rfid(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.box((sx, 0.0016, sz), (0, -sy / 2 + 0.0008, 0), "#1d5fa8", "pcb", bevel=0.0004)
    top = -sy / 2 + 0.0016
    for i in range(4):
        w, d = sx * (0.7 - i * 0.06), sz * (0.7 - i * 0.07)
        for (cx, cz, lx, lz) in ((0, d / 2, w, 0.0006), (0, -d / 2, w, 0.0006), (w / 2, 0, 0.0006, d), (-w / 2, 0, 0.0006, d)):
            k.box((lx, 0.0001, lz), (cx + sx * 0.08, top + 0.00005, cz), "#d4a72c", "brass", bevel=0)
    k.chip((0.005, 0.001, 0.005), (-sx * 0.32, top + 0.0005, 0), "#111111")
    k.pins(8, 0.00254, (-sx / 2 + 0.002, top, 0), along="z", length=sy * 0.5, strip=False)


def r_mount_sensor_servo(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.box((sx, 0.002, sz), (0, 0.001, 0), "#c3c8ce", "brushed", bevel=0.0005)
    for z in (-sz / 2 + 0.001, sz / 2 - 0.001):
        k.box((sx, sy, 0.002), (0, sy / 2, z), "#c3c8ce", "brushed", bevel=0.0005)
    k.box((0.002, sy, sz), (-sx / 2 + 0.001, sy / 2, 0), "#c3c8ce", "brushed", bevel=0.0005)
    hole_disc(k, (0, 0.0021, 0), 0.0045)
    for z in (-0.012, 0.012):
        hole_disc(k, (-sx / 2 - 0.00006, sy * 0.6, z), 0.0016, "x")


def r_standoff(k, part):
    s = p(part, 0)
    k.cyl(s["radius"], s["height"] * 0.9, s["at"], BRASS, "brass", segs=6, bevel=0.0002)
    for y in (0.0005, s["height"] - 0.0005):
        k.cyl(s["radius"] * 0.6, 0.001, (0, y, 0), "#a6821d", "brass", segs=12)


def r_camera_tilt(k, part):
    b = p(part, 0)
    sx, sy, sz = b["size"]
    k.box((sx, 0.002, sz), (0, 0.001, 0), "#1d1d1f", "plastic", bevel=0.0005)
    for z in (-sz / 2 + 0.001, sz / 2 - 0.001):
        k.box((sx * 0.6, sy, 0.002), (0, sy / 2, z), "#1d1d1f", "plastic", bevel=0.0005)
    k.cyl(0.003, sz, (0, sy * 0.7, 0), "#3a3a3c", "metal", rot=ALONG_Z, segs=16)
    k.box((sx * 0.8, sy * 0.4, sz * 0.7), (0, sy * 0.45, 0), "#2f6db5", "plastic", bevel=0.0008)


def r_gps_mast(k, part):
    pole, plate = p(part, 0), p(part, 1)
    k.cyl(pole["radius"], pole["height"], pole["at"], CARBON, "carbon", segs=16)
    k.box((0.012, 0.012, 0.012), (0, 0.006, 0), "#e74c3c", "metal", bevel=0.0015)
    k.cyl(0.006, 0.008, (0, 0.05, 0), "#e74c3c", "metal", segs=20)
    k.box(plate["size"], plate["at"], "#1d1d1f", "plastic", bevel=0.0005)


# ---------------------------------------------------------------------------------------------
# Registry

RECIPES = {
    "chassis-balance": r_chassis_balance,
    "chassis-sumo": r_chassis_sumo,
    "chassis-bike": r_chassis_bike,
    "fork-bike": r_fork_bike,
    "chassis-trailer": r_chassis_trailer,
    "hitch-ball": r_hitch_ball,
    "shell-sphere": r_shell_sphere,
    "cart-rail": r_cart_rail,
    "rocker-arm": r_arm_bars,
    "bogie-arm": r_arm_bars,
    "knuckle-rover": r_knuckle_rover,
    "caster-swivel": r_caster_swivel,
    "ball-ballbot": r_ballbot_ball,
    "motor-hub-rc540": r_motor_540,
    "fan-ducted-64": r_fan_ducted,
    "stepper-28byj48": r_stepper_28byj,
    "link-50": r_link,
    "link-80": r_link,
    "link-120": r_link,
    "link-jansen": r_link,
    "bracket-servo-u": r_bracket,
    "bracket-servo-l": r_bracket,
    "bracket-sg90": r_bracket,
    "plate-pan-tilt": r_bracket,
    "horn-disc": r_horn_disc,
    "horn-arm": r_horn_arm,
    "base-turntable": r_turntable,
    "plate-ball": r_plate_ball,
    "ball-steel-25": r_ball_steel,
    "pendulum-rod": r_pendulum_rod,
    "foot-biped": r_foot,
    "leg-biped-otto": r_leg_otto,
    "leg-segment": r_leg_segment,
    "leg-tip": r_leg_tip,
    "body-biped-otto": r_body_otto,
    "segment-snake": r_segment_snake,
    "arm-forearm": r_forearm,
    "cuff-exo": r_cuff,
    "palm-hand": r_palm,
    "finger-segment": r_finger,
    "skirt-suction": r_skirt,
    "clamp-cable": r_clamp,
    "pendulum-sphere-drive": r_sphere_drive,
    "gripper-parallel": r_gripper_parallel,
    "gripper-jaw": r_gripper_jaw,
    "gripper-claw-sg90": r_claw,
    "release-payload": r_release,
    "pusher-servo": r_pusher,
    "launcher-flywheel": r_launcher,
    "axis-belt-300": r_axis,
    "axis-leadscrew-100": r_axis,
    "axis-plotter-200": r_axis,
    "conveyor-500": r_conveyor,
    "rail-cart-1m": r_rail,
    "head-pen": r_head_pen,
    "head-hotend": r_head_hotend,
    "head-laser": r_head_laser,
    "spindle-cnc": r_spindle,
    "arm-delta": r_arm_delta,
    "effector-delta": r_effector,
    "frame-gantry": r_gantry,
    "frame-coax": r_frame_coax,
    "rig-gimbal": r_rig_gimbal,
    "rig-gimbal-stand": r_gimbal_stand,
    "landing-skids-450": r_skids,
    "payload-parcel": r_parcel,
    "fuselage-heli-450": r_heli_fuselage,
    "fuselage-plane": r_fuselage_plane,
    "wing-1000": r_wing,
    "wing-flying-800": r_wing_flying,
    "wing-vtol-1200": r_wing_vtol,
    "tail-h-stab": r_tail_h,
    "tail-v-fin": r_tail_v,
    "surface-aileron": r_surface,
    "surface-elevator": r_surface,
    "surface-rudder": r_surface,
    "surface-elevon": r_surface,
    "rotor-head-450": r_rotor_head,
    "rotor-tail-450": r_rotor_tail,
    "envelope-blimp": r_blimp,
    "hull-mono-500": r_hull_mono,
    "hull-catamaran-600": r_hull_cat,
    "hull-sail-650": r_hull_sail,
    "hull-rov": r_hull_rov,
    "body-fish": r_fish,
    "fin-tail": r_fin_tail,
    "keel-bulb": r_keel,
    "rudder-boat": r_rudder_boat,
    "sail-rig": r_sail_rig,
    "thruster-t200": r_thruster,
    "thruster-mini": r_thruster_mini,
    "ballast-200": r_ballast,
    "float-foam": r_float,
    "esc-4in1": r_esc_4in1,
    "sensor-gps": r_gps,
    "sensor-compass": lambda k, p_: r_flat_breakout(k, p_, PCB_BLUE, chip=(0.003, 0.0008, 0.003), holes=5),
    "sensor-depth": r_depth,
    "sensor-wind": r_wind,
    "sensor-bumper": r_bumper,
    "sensor-emg": r_emg,
    "sensor-fsr": r_fsr,
    "sensor-loadcell": r_loadcell,
    "sensor-encoder": r_encoder,
    "sensor-rfid": r_rfid,
    "mount-sensor-servo": r_mount_sensor_servo,
    "mount-standoff": r_standoff,
    "mount-camera-tilt": r_camera_tilt,
    "mount-gps-mast": r_gps_mast,
}


# ---- Parts added after the first pass (aircraft, competitions) ----

import recipes as recipes_base  # noqa: E402 (loaded by recipes._load_more, after its recipes exist)


def r_heli_motor(k, part):
    """A 450-size inrunner: a long can with end bells, cooling slots and a brass pinion."""
    can = p(part, 0)
    r, h = can["radius"], can["height"]
    y = can["at"][1]
    # Pinion end hangs down inside the part box (top face is the mount), so the can is shorter.
    c, ch = y + 0.006, h - 0.012
    k.cyl(r, ch * 0.8, (0, c, 0), can["color"], "metal", segs=40)
    for s in (-1, 1):
        k.cyl(r * 0.94, ch * 0.1, (0, c + s * ch * 0.45, 0), "#2a2a2c", "metal", segs=40)
    for i in range(8):
        a = 2 * math.pi * i / 8
        k.box((r * 0.14, ch * 0.3, 0.0012), (r * math.cos(a), c, r * math.sin(a)), "#111111", "plastic", rot=q_axis((0, 1, 0), -a), bevel=0)
    bot = y - h / 2
    k.cyl(0.0016, 0.012, (0, bot + 0.006, 0), SILVER, "metal", segs=16)
    k.cyl(0.0035, 0.005, (0, bot + 0.0025, 0), "#c9a227", "brass", segs=12)


def r_wire_gear(k, part):
    """Wire landing gear: a mounting plate, piano-wire legs down to the axles, and the axles."""
    prims = part["primitives"]
    k.box(tuple(prims[0]["size"]), prims[0]["at"], "#3a3a3c", "metal", bevel=0.0008)
    for q in prims[1:]:
        if q["shape"] == "cylinder":
            k.cyl(q["radius"], q["height"], q["at"], SILVER, "metal", rot=tuple(q["rot"]), segs=12)
            k.cyl(q["radius"] * 2.2, 0.002, q["at"], "#c9a227", "brass", rot=tuple(q["rot"]), segs=12)
    axles = [q for q in prims[1:] if q["shape"] == "cylinder" and abs(q["at"][2]) > 0.05]
    for q in axles:
        # The catalog's leg boxes stop short of both ends (see its note on mass), so the drawn leg
        # runs from the plate to the axle's inner end instead.
        side = math.copysign(1, q["at"][2])
        top = Vector((0, prims[0]["at"][1], side * 0.015))
        end = Vector((q["at"][0], q["at"][1], q["at"][2] - side * q["height"] / 2))
        d = end - top
        k.capsule(0.0022, d.length, tuple((top + end) / 2), SILVER, "metal", rot=q_axis((1, 0, 0), math.atan2(d.z, d.y)))
    if not axles:
        for q in prims[1:]:
            if q["shape"] == "box":
                sx, sy, sz = q["size"]
                w = min(sx, sz) * 0.35
                k.box((w, sy, w), q["at"], SILVER, "metal", rot=tuple(q["rot"]), bevel=w * 0.45)


def r_skid(k, part):
    """A belly skid: a rounded strip of hard plastic."""
    q = p(part, 0)
    k.box(tuple(q["size"]), q["at"], "#2b2b2b", "plastic", bevel=0.004)


def r_tail_vtol(k, part):
    """VTOL tail: two carbon booms, a foam tailplane between them and the fins."""
    for q in part["primitives"]:
        sx, sy, sz = q["size"]
        if q["color"] == "#2b2b2b" and sx > sz:
            k.cyl(sy / 2, sx, q["at"], "#1c1c1e", "carbon", rot=ALONG_X, segs=20)
        else:
            k.box((sx, sy, sz), q["at"], q["color"], "foam", rot=tuple(q["rot"]), bevel=min(sx, sy, sz) * 0.4)


RECIPES.update(
    {
        "prop-9060": recipes_base.r_prop,
        "motor-heli-450": r_heli_motor,
        "gear-plane-main": r_wire_gear,
        "gear-plane-nose": r_wire_gear,
        "wheel-plane-55": recipes_base.r_wheel_plain,
        "skid-flying-wing": r_skid,
        "tail-vtol": r_tail_vtol,
        "battery-lipo-3s-1300": recipes_base.r_lipo,
        "sensor-edge-3": lambda k, p_: recipes_base.r_sensor_board(k, p_, recipes_base.PCB_BLACK, eye_color="#2a2a40", eyes=3, face="y"),
    }
)
