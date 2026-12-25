"""Builds a 3D model of every circuit part (the Circuit tab's parts), inside Blender.

    blender --background --factory-startup --python tools/blender/circuit.py -- \
        --parts tools/blender/build/circuit-parts.json --out apps/web/public/models/circuit \
        [--only type,type] [--render previews/]

Input is packages/circuit/scripts/export-circuit-parts.run.ts: each part's canvas size and pin
positions in CSS pixels. Every model keeps that footprint at 1 px = 0.25 mm (a 2.54 mm pitch is
about 10 px on the canvas), laid in the x-z plane with +y up and the part's top-left corner at
the origin, so the web app can put it exactly where the part sits on the 2D canvas and wires
meet the legs. Everything is drawn from code: no downloaded models or textures.

The shapes come from each part's datasheet outline, simplified (a TO-92, a DIP, a 5 mm LED,
a breadboard); the live parts (LEDs, servo horns) get named sub-objects that the web app
lights or turns: "glow" materials and "horn" / "knob" objects.
"""

import argparse
import json
import math
import os
import re
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import generate as g  # noqa: E402  (materials, primitives, export, preview)
from recipes import (  # noqa: E402
    ALONG_X,
    ALONG_Z,
    BLACK,
    GOLD,
    ID,
    SILVER,
    WHITE,
    Kit,
    q_axis,
    q_mul,
)

PX = 0.00025  # metres per canvas pixel
PITCH = 0.00254

LED_COLORS = {
    "red": "#ff2a2a",
    "green": "#22e05a",
    "blue": "#3b82ff",
    "yellow": "#ffd21f",
    "orange": "#ff8a1f",
    "white": "#f5f5ff",
    "purple": "#b14bff",
}


def args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--parts", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--only", default="")
    p.add_argument("--render", default="")
    return p.parse_args(argv)


class C:
    """Canvas-pixel helpers on top of the robot Kit: x right, z down the canvas, y up (m)."""

    def __init__(self, kit, part):
        self.k = kit
        self.part = part
        self.w = part["width"] * PX
        self.d = part["height"] * PX
        self.pins = {p["name"]: p for p in part["pins"]}

    def at(self, px, pz, y=0.0):
        return (px * PX, y, pz * PX)

    def pin(self, name):
        """A pin by name, or by index (0, 1, ...) for parts whose pin names vary."""
        p = self.part["pins"][name] if isinstance(name, int) else self.pins[name]
        return p["x"] * PX, p["y"] * PX

    # Shapes, all sizes in metres, positions in canvas px -------------------------------------

    def box(self, x, z, w, d, h, color, kind="plastic", y0=0.0, bevel=None, rot=ID):
        """A box whose footprint is [x, x+w] × [z, z+d] px (w, d in px), from y0 up by h m."""
        return self.k.box((w * PX, h, d * PX), ((x + w / 2) * PX, y0 + h / 2, (z + d / 2) * PX), color, kind, rot=rot, bevel=bevel)

    def cyl(self, x, z, r, h, color, kind="plastic", y0=0.0, segs=None, r2=None, bevel=None):
        return self.k.cyl(r, h, (x * PX, y0 + h / 2, z * PX), color, kind, segs=segs, r2=r2, bevel=bevel)

    def leg(self, x, z, top, length=0.003, color=SILVER, round_=True):
        """A component lead from height `top` down through the board (below y = 0)."""
        if round_:
            self.k.cyl(0.00025, top + length, (x * PX, (top - length) / 2, z * PX), color, "metal", segs=8, bevel=0)
        else:
            self.k.box((0.0005, top + length, 0.00025), (x * PX, (top - length) / 2, z * PX), color, "metal", bevel=0)

    def legs_to_pins(self, top, round_=True, color=SILVER):
        for p in self.part["pins"]:
            self.leg(p["x"], p["y"], top, round_=round_, color=color)

    def lead(self, x0, z0, x1, z1, y, color=SILVER):
        """A lead lying flat at height `y` from (x0, z0) to a pin at (x1, z1), then down through the board."""
        dx, dz = (x1 - x0) * PX, (z1 - z0) * PX
        rot = q_mul(q_axis((0, 1, 0), -math.atan2(dz, dx)), ALONG_X)
        self.k.cyl(0.00025, math.hypot(dx, dz) + 0.0005, ((x0 + x1) / 2 * PX, y, (z0 + z1) / 2 * PX), color, "metal", rot=rot, segs=8, bevel=0)
        self.leg(x1, z1, y, color=color)

    def pcb(self, color, t=0.0016, x=0, z=0, w=None, d=None, y0=0.0):
        w = self.part["width"] if w is None else w
        d = self.part["height"] if d is None else d
        self.box(x, z, w, d, t, color, "pcb", y0=y0, bevel=0.0004)
        return y0 + t

    def header_pins(self, y0, length=0.006, names=None, strip=True):
        """Male header pins standing up at each pin position (a module's connector)."""
        bm = bmesh.new()
        for p in self.part["pins"]:
            if names and p["name"] not in names:
                continue
            tmp = bmesh.new()
            bmesh.ops.create_cube(tmp, size=1.0)
            bmesh.ops.scale(tmp, vec=(0.00064, length, 0.00064), verts=tmp.verts)
            bmesh.ops.translate(tmp, vec=(p["x"] * PX, y0 + length / 2, p["y"] * PX), verts=tmp.verts)
            _merge(bm, tmp)
        self.k._add(bm, GOLD, "brass", (0, 0, 0), ID, smooth_angle=30)
        if strip:
            for p in self.part["pins"]:
                if names and p["name"] not in names:
                    continue
                self.k.box((0.0025, 0.0025, 0.0025), (p["x"] * PX, y0 + 0.00125, p["y"] * PX), BLACK, "plastic", bevel=0.0003)

    def pads(self, y0, r=0.0009):
        for p in self.part["pins"]:
            self.k.torus(r * 0.8, r * 0.3, (p["x"] * PX, y0 + 0.00005, p["y"] * PX), GOLD, "brass", segs=14)

    def chip(self, x, z, w, d, h=0.0012, y0=0.0, color="#16181b", legs=True, label_dot=True):
        self.box(x, z, w, d, h, color, "plastic", y0=y0, bevel=0.0002)
        if label_dot:
            self.cyl(x + min(w, d) * 0.18, z + min(w, d) * 0.18, min(w, d) * PX * 0.06, 0.0001, "#3a3d42", y0=y0 + h, segs=10, bevel=0)
        if not legs:
            return
        n = max(2, int(w * PX / 0.00127))
        bm = bmesh.new()
        for side in (0, 1):
            for i in range(n):
                tx = (x + (i + 0.5) * w / n) * PX
                tz = (z + side * d) * PX + (0.0005 if side else -0.0005)
                tmp = bmesh.new()
                bmesh.ops.create_cube(tmp, size=1.0)
                bmesh.ops.scale(tmp, vec=(0.0004, 0.0003, 0.0011), verts=tmp.verts)
                bmesh.ops.translate(tmp, vec=(tx, y0 + 0.00015, tz), verts=tmp.verts)
                _merge(bm, tmp)
        self.k._add(bm, SILVER, "metal", (0, 0, 0), ID, smooth_angle=30)

    def smd(self, x, z, w=8, d=4, color="#3a2a1e", y0=0.0):
        self.box(x, z, w, d, 0.0005, color, "plastic", y0=y0, bevel=0.0001)
        self.box(x, z, 1.4, d, 0.0005, SILVER, "metal", y0=y0, bevel=0)
        self.box(x + w - 1.4, z, 1.4, d, 0.0005, SILVER, "metal", y0=y0, bevel=0)

    def led_smd(self, x, z, color, y0, name="glow"):
        o = self.box(x, z, 6, 4, 0.0006, color, "gloss", y0=y0, bevel=0.0001)
        o.name = name
        return o

    def label(self, x, z, w, d, y0, color=WHITE):
        """A flat printed label strip (silkscreen block)."""
        self.box(x, z, w, d, 0.00004, color, "plastic", y0=y0, bevel=0)


def _merge(dst, src):
    me = bpy.data.meshes.new("tmp")
    src.to_mesh(me)
    src.free()
    dst.from_mesh(me)
    bpy.data.meshes.remove(me)


def glow_mat(obj):
    """Marks an object as one the web app lights (its material name starts with glow_)."""
    m = obj.data.materials[0].copy()
    m.name = "glow_" + m.name
    obj.data.materials[0] = m
    return obj


# ---------------------------------------------------------------------------------------------
# Discrete parts


def r_led(c, part):
    color = LED_COLORS.get(str(part["defaults"].get("color", "red")), "#ff2a2a")
    cx = (c.pin("A")[0] + c.pin("C")[0]) / 2 / PX
    cz = c.pin("A")[1] / PX
    r = 0.0025
    k = c.k
    body = k.cyl(r, 0.0055, (cx * PX, 0.0012 + 0.00275, cz * PX), color, "acrylic", segs=32)
    dome = k.sphere(r, (cx * PX, 0.0012 + 0.0055, cz * PX), color, "acrylic", segs=32)
    rim = k.cyl(r * 1.15, 0.001, (cx * PX, 0.0012 + 0.0005, cz * PX), color, "acrylic", segs=32)
    for o in (body, dome, rim):
        o.name = "glow"
        glow_mat(o)
    for name, length in (("A", 0.0012), ("C", 0.0012)):
        x, z = c.pin(name)
        c.leg(x / PX, z / PX, length)


def r_rgb_led(c, part):
    xs = [c.pin(n)[0] for n in ("R", "COM", "G", "B")]
    cx = sum(xs) / 4 / PX
    cz = c.pin("R")[1] / PX
    k = c.k
    for o in (
        k.cyl(0.0025, 0.0055, (cx * PX, 0.0012 + 0.00275, cz * PX), "#f4f4f8", "acrylic", segs=32),
        k.sphere(0.0025, (cx * PX, 0.0012 + 0.0055, cz * PX), "#f4f4f8", "acrylic", segs=32),
    ):
        o.name = "glow"
        glow_mat(o)
    k.cyl(0.0029, 0.001, (cx * PX, 0.0017, cz * PX), "#f4f4f8", "acrylic", segs=32)
    for n in ("R", "COM", "G", "B"):
        x, z = c.pin(n)
        c.leg(x / PX, z / PX, 0.0012)


def resistor_bands(value):
    digits = "black brown red orange yellow green blue violet grey white".split()
    colors = ["#111111", "#7a4a1f", "#d32f2f", "#f57c00", "#fdd835", "#2e7d32", "#1565c0", "#6a1b9a", "#9e9e9e", "#fafafa"]
    v = max(1.0, float(value))
    exp = int(math.floor(math.log10(v))) - 1
    sig = int(round(v / 10**exp))
    if sig >= 100:
        sig //= 10
        exp += 1
    d1, d2 = sig // 10, sig % 10
    exp = max(0, min(9, exp))
    return [colors[d1], colors[d2], colors[exp], "#c9a227"]


def r_resistor(c, part):
    x1, z1 = c.pin("1")
    x2, _ = c.pin("2")
    L = x2 - x1
    mid = (x1 + x2) / 2
    k = c.k
    y = 0.0012
    body_l = min(L * 0.55, 0.0065)
    k.capsule(0.0011, body_l - 0.0022, (mid, y, z1), "#d9c9a3", "plastic", rot=ALONG_X)
    for i, col in enumerate(resistor_bands(part["defaults"].get("resistance", 220))):
        off = -body_l * 0.32 + i * body_l * 0.2 + (body_l * 0.08 if i == 3 else 0)
        k.cyl(0.00115, 0.0006, (mid + off, y, z1), col, "plastic", rot=ALONG_X, segs=20, bevel=0)
    for sx in (x1, x2):
        inner = mid + (body_l / 2 if sx > mid else -body_l / 2)
        k.cyl(0.00025, abs(inner - sx), ((inner + sx) / 2, y, z1), SILVER, "metal", rot=ALONG_X, segs=8, bevel=0)
        c.leg(sx / PX, z1 / PX, y)


def r_cap_ceramic(c, part):
    x1, z = c.pin(0)
    x2, _ = c.pin(1)
    mid = (x1 + x2) / 2
    k = c.k
    disc = k.cyl(0.0024, 0.0012, (mid, 0.0045, z), "#e07b1a", "gloss", rot=ALONG_Z, segs=32)
    for sx in (x1, x2):
        c.leg(sx / PX, z / PX, 0.0035)


def r_cap_electrolytic(c, part):
    x1, z = c.pin(0)
    x2, _ = c.pin(1)
    mid = (x1 + x2) / 2
    k = c.k
    r = 0.0025
    k.cyl(r, 0.0075, (mid, 0.001 + 0.00375, z), "#1d3d8f", "gloss", segs=32)
    k.cyl(r * 0.95, 0.0002, (mid, 0.001 + 0.0076, z), "#c9ced5", "metal", segs=32, bevel=0)
    # The minus stripe on the side of pin 2.
    k.box((0.0014, 0.0074, 0.0002), (mid + r * 0.55, 0.001 + 0.00375, z - r * 0.82), "#cfd8e3", "plastic", rot=q_axis((0, 1, 0), -0.6), bevel=0)
    for sx in (x1, x2):
        c.leg(sx / PX, z / PX, 0.001)


def r_axial(c, part, body_color, band_color, body_r=0.0011, body_l=0.0042, glass=False):
    names = [p["name"] for p in part["pins"]]
    (x1, z), (x2, _) = c.pin(names[0]), c.pin(names[1])
    mid = (x1 + x2) / 2
    k = c.k
    y = 0.0012
    k.cyl(body_r, body_l, (mid, y, z), body_color, "acrylic" if glass else "gloss", rot=ALONG_X, segs=24)
    # Cathode band on the second pin's side (the canvas puts the cathode on the right).
    k.cyl(body_r * 1.02, body_l * 0.14, (mid + body_l * 0.36, y, z), band_color, "plastic", rot=ALONG_X, segs=24, bevel=0)
    for sx in (x1, x2):
        inner = mid + (body_l / 2 if sx > mid else -body_l / 2)
        k.cyl(0.00025, abs(inner - sx), ((inner + sx) / 2, y, z), SILVER, "metal", rot=ALONG_X, segs=8, bevel=0)
        c.leg(sx / PX, z / PX, y)


def r_inductor(c, part):
    names = [p["name"] for p in part["pins"]]
    (x1, z), (x2, _) = c.pin(names[0]), c.pin(names[1])
    mid = (x1 + x2) / 2
    k = c.k
    k.capsule(0.0018, 0.004, (mid, 0.002, z), "#2e7d4f", "gloss", rot=ALONG_X)
    for i, col in enumerate(("#7a4a1f", "#111111", "#d32f2f", "#c9a227")):
        k.cyl(0.00185, 0.0005, (mid - 0.0018 + i * 0.0011, 0.002, z), col, "plastic", rot=ALONG_X, segs=20, bevel=0)
    for sx in (x1, x2):
        inner = mid + (0.0035 if sx > mid else -0.0035)
        k.cyl(0.00025, abs(inner - sx), ((inner + sx) / 2, 0.002, z), SILVER, "metal", rot=ALONG_X, segs=8, bevel=0)
        c.leg(sx / PX, z / PX, 0.002)


def r_to92(c, part, label_color="#16181b"):
    pins = part["pins"]
    xs = [p["x"] * PX for p in pins]
    z = pins[0]["y"] * PX
    cx = sum(xs) / len(xs)
    k = c.k
    y0 = 0.004
    # A TO-92: a half cylinder with a flat face toward -z.
    r = max(0.0024, (max(xs) - min(xs)) / 2 + 0.0005)
    pts = [(r * math.cos(a), r * math.sin(a) * 0.9 - 0.0008) for a in [math.pi * i / 16 for i in range(17)]]
    k.slab(pts, 0.0048, (cx, y0 + 0.0024, z), label_color, "plastic", bevel=0.0002)
    for p in pins:
        c.leg(p["x"], p["y"], y0, round_=False)


def r_to220(c, part, label_color="#16181b"):
    pins = part["pins"]
    xs = [p["x"] * PX for p in pins]
    z = pins[0]["y"] * PX
    cx = sum(xs) / len(xs)
    k = c.k
    y0 = 0.004
    # Plastic body, then the metal tab with its hole above it, standing up.
    k.box((0.010, 0.009, 0.0045), (cx, y0 + 0.0045, z), label_color, "plastic", bevel=0.0003)
    k.box((0.010, 0.0065, 0.0013), (cx, y0 + 0.009 + 0.00325, z + 0.0016), "#c9ced5", "brushed", bevel=0.0003)
    k.cyl(0.0018, 0.0014, (cx, y0 + 0.0125, z + 0.0016), "#0a0a0a", "plastic", rot=ALONG_Z, segs=20, bevel=0)
    for p in pins:
        c.leg(p["x"], p["y"], y0, round_=False)


def r_to3(c, part):
    """2N3055 in TO-3: a diamond flange with a domed can."""
    k = c.k
    cx, cz = c.w / 2, c.d / 2
    pts = [(-0.0195, 0.0), (-0.012, -0.0065), (0.012, -0.0065), (0.0195, 0.0), (0.012, 0.0065), (-0.012, 0.0065)]
    k.slab(pts, 0.0015, (cx, 0.00075, cz), "#c9ced5", "brushed", bevel=0.0004)
    k.cyl(0.0095, 0.0065, (cx, 0.0015 + 0.00325, cz), "#c9ced5", "brushed", segs=40)
    for side in (-1, 1):
        k.cyl(0.0021, 0.0016, (cx + side * 0.015, 0.0008, cz), "#0a0a0a", "plastic", segs=16, bevel=0)
    for p in part["pins"]:
        c.leg(p["x"], p["y"], 0.0)


def r_dip(c, part, n_side, label="", color="#16181b"):
    """A DIP package across the canvas pins (pins on the top and bottom canvas edges)."""
    pins = part["pins"]
    zs = sorted({p["y"] for p in pins})
    xs = sorted({p["x"] for p in pins})
    z0, z1 = zs[0], zs[-1]
    x0, x1 = xs[0] - 5, xs[-1] + 5
    k = c.k
    y0 = 0.0008
    h = 0.0033
    c.box(x0, z0 + 6, x1 - x0, (z1 - z0) - 12, h, color, "plastic", y0=y0, bevel=0.0004)
    # The notch at pin 1's end.
    k.cyl(0.0007, 0.0001, (x0 * PX + 0.0011, y0 + h, (z0 + z1) / 2 * PX), "#0a0a0a", "plastic", segs=16, bevel=0)
    k.cyl(0.0004, 0.0001, ((x0 + 6) * PX, y0 + h, (z1 - 9) * PX), "#3a3d42", "plastic", segs=12, bevel=0)
    for p in pins:
        side = -1 if p["y"] == z0 else 1
        x, z = p["x"] * PX, p["y"] * PX
        k.box((0.0005, 0.0003, 0.0016), (x, y0 + h * 0.4, z - side * 0.0006), SILVER, "metal", bevel=0)
        c.leg(p["x"], p["y"], y0 + h * 0.4, round_=False)


def r_opto(c, part):
    r_dip(c, part, len(part["pins"]) // 2, color="#f2f2f2" if part["type"] == "opto-4n25" else "#16181b")


def r_logic_gate(c, part):
    """A gate symbol made solid: a small IC with its gate printed on top, legs at its pins."""
    k = c.k
    w, d = part["width"], part["height"]
    c.box(8, 3, w - 16, d - 6, 0.003, "#16181b", "plastic", y0=0.0008, bevel=0.0004)
    t = part["type"].replace("logic-", "")
    kind = re.sub(r"-\d$", "", t)
    # A printed symbol: the gate outline as a raised white strip shape.
    cx, cz = w / 2, d / 2
    top = 0.0038
    if kind in ("and", "nand"):
        c.box(cx - 10, cz - 7, 10, 14, 0.00005, WHITE, y0=top, bevel=0)
        k.cyl(7 * PX, 0.00005, (cx * PX, top, cz * PX), WHITE, segs=24, bevel=0)
    elif kind in ("or", "nor", "xor", "xnor"):
        pts = [(-10, -7), (2, -7), (10, 0), (2, 7), (-10, 7), (-6, 0)]
        k.slab([(cx * PX + x * PX, cz * PX + z * PX) for x, z in pts], 0.00005, (0, top, 0), WHITE, "plastic", bevel=0)
    elif kind == "not":
        k.slab([(cx * PX + x * PX, cz * PX + z * PX) for x, z in ((-8, -7), (8, 0), (-8, 7))], 0.00005, (0, top, 0), WHITE, "plastic", bevel=0)
    elif kind.endswith("flipflop"):
        c.box(cx - 10, cz - 10, 20, 20, 0.00005, WHITE, y0=top, bevel=0)
    if kind in ("nand", "nor", "xnor", "not"):
        k.torus(2 * PX, 0.6 * PX, ((cx + 12) * PX, top, cz * PX), WHITE, segs=12)
    # Legs: short gull wings out to each pin.
    for p in part["pins"]:
        x, z = p["x"], p["y"]
        inner_x = min(max(x, 8), w - 8)
        c.box(min(x, inner_x), z - 1, abs(inner_x - x) + 1, 2, 0.0003, SILVER, "metal", y0=0.0015, bevel=0)
        c.leg(x, z, 0.0015, round_=False)


def r_74hc(c, part):
    r_dip(c, part, len(part["pins"]) // 2)


def r_opamp(c, part):
    if part["type"] == "opamp-ideal":
        r_logic_gate(c, part)
        k = c.k
        w, d = part["width"], part["height"]
        k.slab([((w / 2 + x) * PX, (d / 2 + z) * PX) for x, z in ((-10, -10), (12, 0), (-10, 10))], 0.00005, (0, 0.0039, 0), "#facc15", "plastic", bevel=0)
        return
    r_dip(c, part, len(part["pins"]) // 2)


def r_regulator(c, part):
    r_to220(c, part)


# ---------------------------------------------------------------------------------------------
# Input


def r_pushbutton(c, part, size=12):
    k = c.k
    w, d = part["width"], part["height"]
    color = {"red": "#e53935", "green": "#43a047", "blue": "#1e88e5", "yellow": "#fdd835", "black": "#212121", "white": "#f5f5f5"}.get(
        str(part["defaults"].get("color", "red")), "#e53935"
    )
    s = size * 0.001
    cx, cz = w / 2 * PX, d / 2 * PX
    k.box((s, 0.0035, s), (cx, 0.00175, cz), "#2a2a2c", "plastic", bevel=0.0004)
    k.box((s * 0.98, 0.0004, s * 0.98), (cx, 0.0037, cz), "#c9ced5", "brushed", bevel=0.0002)
    cap = k.cyl(s * 0.3, 0.0025, (cx, 0.004 + 0.00125, cz), color, "gloss", segs=32)
    cap.name = "press"
    for p in part["pins"]:
        x, z = p["x"] * PX, p["y"] * PX
        inner = cx + math.copysign(s / 2, x - cx)
        k.box((abs(inner - x) + 0.0003, 0.0003, 0.0007), ((inner + x) / 2, 0.0005, z), SILVER, "metal", bevel=0)
        c.leg(p["x"], p["y"], 0.0005, round_=False)


def r_potentiometer(c, part):
    k = c.k
    w = part["width"]
    cx, cz = w / 2 * PX, 30 * PX
    k.box((0.0095, 0.0075, 0.0045), (cx, 0.00375, cz + 0.006), "#1d4f91", "plastic", bevel=0.0005)
    k.cyl(0.0048, 0.007, (cx, 0.0045, cz), "#c9ced5", "brushed", rot=ALONG_Z, segs=32)
    k.cyl(0.0035, 0.002, (cx, 0.0045, cz - 0.0045), "#c9ced5", "brushed", rot=ALONG_Z, segs=24)
    knob = k.cyl(0.0032, 0.009, (cx, 0.0045, cz - 0.0095), "#1c1c1e", "plastic", rot=ALONG_Z, segs=24)
    knob.name = "knob"
    k.box((0.0005, 0.0025, 0.0003), (cx, 0.0068, cz - 0.0141), WHITE, "plastic", bevel=0)
    for p in part["pins"]:
        c.leg(p["x"], p["y"], 0.0015, round_=False)


def r_slide_switch(c, part):
    k = c.k
    xs = [p["x"] for p in part["pins"]]
    cx = sum(xs) / 3 * PX
    z = part["pins"][0]["y"] * PX
    k.box((0.0086, 0.0035, 0.0036), (cx, 0.00175, z - 0.0018), "#c9ced5", "brushed", bevel=0.0003)
    k.box((0.0018, 0.003, 0.0018), (cx - 0.0015, 0.0035 + 0.0015, z - 0.0018), "#1c1c1e", "plastic", bevel=0.0003)
    for p in part["pins"]:
        c.leg(p["x"], p["y"], 0.0005, round_=False)


def r_dip_switch(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    c.box(2, 8, w - 4, d - 16, 0.0045, "#c62828", "gloss", y0=0.0005, bevel=0.0005)
    for i in range(8):
        x = 8 + i * (w - 16) / 7
        c.box(x - 2.5, d / 2 - 6, 5, 12, 0.0002, "#2a0a0a", y0=0.005, bevel=0)
        c.box(x - 2, d / 2 - 5, 4, 5, 0.0015, WHITE, y0=0.005, bevel=0.0002)
    for p in part["pins"]:
        c.leg(p["x"], p["y"], 0.0008, round_=False)


def r_slide_pot(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    c.pcb("#1d4f91", y0=0.0)
    c.box(14, d / 2 - 10, w - 28, 20, 0.006, "#1c1c1e", "plastic", y0=0.0016, bevel=0.0006)
    c.box(16, d / 2 - 1, w - 32, 2, 0.0002, "#0a0a0a", y0=0.0076, bevel=0)
    knob = c.box(w / 2 - 6, d / 2 - 12, 12, 24, 0.009, "#d0d4da", "plastic", y0=0.0076, bevel=0.001)
    knob.name = "knob"
    c.header_pins(0.0016, length=0.004)


def r_joystick(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    c.pcb("#1c1c1e")
    cx, cz = w / 2 * PX, 50 * PX
    k.box((0.016, 0.009, 0.016), (cx, 0.0016 + 0.0045, cz), "#2a2a2c", "plastic", bevel=0.001)
    k.sphere(0.006, (cx, 0.0106 + 0.002, cz), "#3a3a3c", "plastic", segs=32)
    k.cyl(0.0018, 0.008, (cx, 0.0106 + 0.007, cz), "#3a3a3c", "plastic", segs=16)
    k.cyl(0.0085, 0.0045, (cx, 0.0106 + 0.0115, cz), "#1c1c1e", "rubber", segs=32)
    c.header_pins(0.0016, length=0.004)


def r_encoder(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    c.pcb("#1d4f91")
    cx, cz = 45 * PX, d / 2 * PX
    k.box((0.012, 0.006, 0.013), (cx, 0.0016 + 0.003, cz), "#c9ced5", "brushed", bevel=0.0005)
    k.cyl(0.0035, 0.004, (cx, 0.0076 + 0.002, cz), "#c9ced5", "brushed", segs=24)
    knob = k.cyl(0.0035, 0.008, (cx, 0.0096 + 0.004, cz), "#1c1c1e", "plastic", segs=24)
    knob.name = "knob"
    for i in range(18):
        a = 2 * math.pi * i / 18
        k.box((0.0005, 0.007, 0.0004), (cx + 0.0035 * math.cos(a), 0.0136, cz + 0.0035 * math.sin(a)), "#2a2a2c", "plastic", rot=q_axis((0, 1, 0), -a), bevel=0)
    c.header_pins(0.0016, length=0.004)


def r_keypad(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    cols = 4 if part["type"] == "membrane-keypad" else 3
    c.box(0, 0, w, d - 40, 0.0008, "#1c1c1e", "plastic", bevel=0.0004)
    colors = ["#e8e8e8"] * 3 + ["#e53935"]
    for r in range(4):
        for col in range(cols):
            x = 20 + col * (w - 40) / cols
            z = 20 + r * (d - 80) / 4
            c.box(x + 4, z + 4, (w - 40) / cols - 8, (d - 80) / 4 - 8, 0.0006, colors[col] if col == 3 else "#e8e8e8", "plastic", y0=0.0008, bevel=0.0003)
    c.box(w / 2 - 40, d - 40, 80, 32, 0.0003, "#c9a227", "brass", bevel=0)
    for p in part["pins"]:
        c.leg(p["x"], p["y"], 0.0003, round_=False)


def r_dialer(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    cx, cz = w / 2 * PX, (d / 2 - 10) * PX
    R = min(w, d) / 2 * PX * 0.9
    k.cyl(R, 0.006, (cx, 0.003, cz), "#1c1c1e", "gloss", segs=64)
    dial = k.cyl(R * 0.92, 0.002, (cx, 0.007, cz), "#d0d4da", "brushed", segs=64)
    dial.name = "knob"
    for i in range(10):
        a = math.radians(-60 + i * 28)
        k.cyl(R * 0.1, 0.0022, (cx + R * 0.7 * math.cos(a), 0.0072, cz + R * 0.7 * math.sin(a)), "#1c1c1e", "plastic", segs=20, bevel=0)
    for p in part["pins"]:
        c.lead(p["x"], cz / PX + R / PX * 0.95, p["x"], p["y"], 0.001)


def r_limit_switch(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    c.box(10, 4, w - 20, d - 14, 0.006, "#1c1c1e", "plastic", bevel=0.0006)
    k.box((0.012, 0.0003, 0.0025), ((w / 2 + 6) * PX, 0.0068, (d / 2 - 5) * PX), SILVER, "metal", rot=q_axis((0, 0, 1), 0.15), bevel=0)
    c.box(w / 2 - 30, d / 2 - 9, 6, 6, 0.0004, "#e53935", y0=0.006, bevel=0)
    for p in part["pins"]:
        c.lead(12, min(p["y"], d - 14), p["x"], p["y"], 0.0015)


# ---------------------------------------------------------------------------------------------
# Output and power


def r_buzzer(c, part):
    k = c.k
    xs = [p["x"] for p in part["pins"]]
    cx = sum(xs) / len(xs) * PX
    cz = 38 * PX
    k.cyl(0.006, 0.0095, (cx, 0.0005 + 0.00475, cz), "#1c1c1e", "gloss", segs=48)
    k.cyl(0.0012, 0.0002, (cx, 0.0101, cz), "#0a0a0a", "plastic", segs=16, bevel=0)
    k.box((0.0045, 0.00005, 0.0015), (cx, 0.01005, cz + 0.003), WHITE, "plastic", bevel=0)
    for p, color in zip(part["pins"], ("#1c1c1e", "#d32f2f")):
        c.lead(p["x"], 50, p["x"], p["y"], 0.0012, color)


def r_neopixel(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    c.box(0, 0, w, d, 0.0016, "#e4e4e0", "plastic", bevel=0.0003)
    mid = (w / 2 * PX, d / 2 * PX)
    k.cyl(0.0020, 0.0001, (mid[0], 0.00162, mid[1]), "#8d939b", "metal", segs=32, bevel=0)
    o = k.cyl(0.0018, 0.0002, (mid[0], 0.0017, mid[1]), "#f3e9b8", "acrylic", segs=32, bevel=0)
    o.name = "glow"
    glow_mat(o)
    k.box((0.0007, 0.00006, 0.0007), (mid[0] - 0.0004, 0.00182, mid[1]), "#1c1c1e", "plastic", bevel=0)
    for p in part["pins"]:
        k.box((0.0007, 0.0007, 0.001), (p["x"] * PX, 0.00035, p["y"] * PX), GOLD, "brass", bevel=0)


def r_led_bar(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    c.box(8, 0, w - 16, d, 0.008, "#1c1c1e", "plastic", y0=0.0008, bevel=0.0006)
    for i in range(10):
        o = c.box(11, 2 + i * (d - 4) / 10 + 1, w - 22, (d - 4) / 10 - 2.5, 0.0002, "#3a0a0a", "gloss", y0=0.0088, bevel=0)
        o.name = f"glow{i}"
        glow_mat(o)
    for p in part["pins"]:
        c.leg(p["x"], p["y"], 0.0008, round_=False)


def r_led_ring(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    cx, cz = w / 2 * PX, (d / 2 - 6) * PX
    R = min(w, d) / 2 * PX * 0.92
    k.tube(R, R * 0.72, 0.0016, (cx, 0.0008, cz), "#1c1c1e", "pcb", segs=64)
    for i in range(16):
        a = 2 * math.pi * i / 16
        x, z = cx + R * 0.86 * math.cos(a), cz + R * 0.86 * math.sin(a)
        k.box((0.005, 0.0016, 0.005), (x, 0.0024, z), "#f2f2f2", "plastic", rot=q_axis((0, 1, 0), -a), bevel=0.0003)
        o = k.cyl(0.0016, 0.0002, (x, 0.0033, z), "#fafafa", "acrylic", segs=20, bevel=0)
        o.name = f"glow{i}"
        glow_mat(o)
    c.header_pins(0.0016, length=0.004)


def r_relay(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    c.box(3, 3, w - 6, d - 6, 0.0095, "#f2a93b", "gloss", y0=0.0005, bevel=0.0006)
    c.label(10, 10, w - 20, d - 20, 0.01, "#6b4a12")
    for p in part["pins"]:
        c.leg(p["x"], p["y"], 0.0005, round_=False)


def r_relay_module(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    top = c.pcb("#1d4f91")
    n = 2 if part["type"].endswith("2") else 1
    for i in range(n):
        z0 = 6 + i * (d - 12) / n
        dz = (d - 12) / n
        c.box(30, z0 + 4, 46, dz - 8, 0.0155, "#2f6fd6", "gloss", y0=top, bevel=0.0008)
        c.label(36, z0 + 10, 34, dz - 20, top + 0.0155)
        c.box(w - 26, z0 + 4, 22, dz - 8, 0.01, "#2f7fd6", "plastic", y0=top, bevel=0.0006)
        for j in range(3):
            c.cyl(w - 15, z0 + 8 + j * (dz - 16) / 2, 0.0012, 0.0006, SILVER, "metal", y0=top + 0.01, segs=12)
        o = c.led_smd(12, z0 + dz / 2 - 2, "#ff2a2a", top)
        glow_mat(o)
    c.header_pins(top, length=0.006)


def r_battery_9v(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    c.box(0, 4, w, d - 4, 0.0175, "#1c1c1e", "plastic", bevel=0.0012)
    c.box(0, d * 0.35, w, d * 0.4, 0.0176, "#f2b51d", "plastic", bevel=0)
    for name in ("+", "-"):
        x, z = c.pin(name)
        if name == "+":
            k.cyl(0.0028, 0.0035, (x, 0.0175 / 2, z + 0.0018), SILVER, "metal", rot=ALONG_Z, segs=20)
        else:
            k.cyl(0.0034, 0.0035, (x, 0.0175 / 2, z + 0.0018), SILVER, "metal", rot=ALONG_Z, segs=6)


def r_battery_aa(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    r = 0.007
    k.cyl(r, w * PX * 0.9, (w / 2 * PX, r, d / 2 * PX), "#2e7d32", "gloss", rot=ALONG_X, segs=40)
    k.cyl(r * 1.001, w * PX * 0.3, (w * 0.3 * PX, r, d / 2 * PX), "#f2f2f2", "gloss", rot=ALONG_X, segs=40)
    k.cyl(0.0025, 0.0012, (w * PX * 0.96, r, d / 2 * PX), SILVER, "metal", rot=ALONG_X, segs=20)
    k.cyl(r * 0.85, 0.0006, (w * PX * 0.04, r, d / 2 * PX), SILVER, "metal", rot=ALONG_X, segs=30)


def r_coin_cell(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    k.cyl(0.006, 0.002, (w / 2 * PX, 0.002, d / 2 * PX), "#1c1c1e", "plastic", segs=40)
    k.cyl(0.005, 0.0032, (w / 2 * PX, 0.0016, d / 2 * PX), "#d0d4da", "metal", segs=40)
    k.box((0.004, 0.00005, 0.002), (w / 2 * PX, 0.0032, d / 2 * PX), "#8d939b", "metal", bevel=0)
    for p in part["pins"]:
        c.lead(p["x"], d * 0.75, p["x"], p["y"], 0.0014)


def r_bench_box(c, part, accent):
    k = c.k
    w, d = part["width"], part["height"]
    c.box(0, 0, w, d, 0.018, "#2a2d31", "plastic", bevel=0.0015)
    c.box(6, 6, w * 0.55, d * 0.4, 0.0002, "#0b1a10", "gloss", y0=0.018, bevel=0)
    c.box(10, 10, w * 0.4, d * 0.2, 0.0002, accent, "gloss", y0=0.0182, bevel=0)
    knob = c.cyl(w * 0.8, d * 0.3, 0.0035, 0.004, "#c9ced5", "brushed", y0=0.018, segs=32)
    knob.name = "knob"
    for i, col in ((0, "#e53935"), (1, "#1c1c1e")):
        x, z = c.pin(i)
        k.cyl(0.0022, 0.005, (x, 0.0025, z - 0.0018), col, "plastic", rot=ALONG_Z, segs=20)


def r_dc_motor(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    cx = w / 2 * PX
    k.cyl(0.010, 0.022, (cx, 0.010, d * 0.45 * PX), "#c9ced5", "brushed", rot=ALONG_Z, segs=40)
    k.cyl(0.0085, 0.003, (cx, 0.010, (d * 0.45 * PX) + 0.0125), "#1c1c1e", "plastic", rot=ALONG_Z, segs=32)
    k.cyl(0.001, 0.008, (cx, 0.010, (d * 0.45 * PX) - 0.015), SILVER, "metal", rot=ALONG_Z, segs=12)
    for p in part["pins"]:
        c.leg(p["x"], p["y"], 0.004, color="#b87333")


def r_servo(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    # An SG90 lying on its side at the right of the footprint, wires running to the pins.
    sx, sz = 0.0228, 0.0122
    cx, cz = (w - 60) * PX, d / 2 * PX
    k.box((sx, 0.0225, sz), (cx, 0.0113, cz), "#2f6db5", "plastic", bevel=0.001)
    k.box((0.0319, 0.0025, sz), (cx, 0.0168, cz), "#2f6db5", "plastic", bevel=0.0004)
    k.cyl(0.0035, 0.004, (cx + 0.0057, 0.0245, cz), "#2f6db5", "plastic", segs=24)
    horn = k.box((0.016, 0.0015, 0.0045), (cx + 0.0057 + 0.005, 0.0272, cz), WHITE, "plastic", bevel=0.0005)
    horn.name = "horn"
    k.cyl(0.0035, 0.002, (cx + 0.0057, 0.0272, cz), WHITE, "plastic", segs=20)
    for i, (name, col) in enumerate((("GND", "#7a4a1f"), ("V+", "#c0392b"), ("PWM", "#f39c12"))):
        x, z = c.pin(name)
        k.cyl(0.0005, cx - sx / 2 - x, ((x + cx - sx / 2) / 2, 0.002, z), col, "plastic", rot=ALONG_X, segs=8, bevel=0)
    c.box(0, d / 2 - 12, 6, 24, 0.0025, BLACK, "plastic", bevel=0.0003)


def r_stepper(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    cx, cz = w / 2 * PX, (d / 2 - 20) * PX
    s = 0.042
    k.box((s, 0.04, s), (cx, 0.02, cz), "#1c1c1e", "metal", bevel=0.0015)
    for i in range(6):
        k.box((s * 0.99, 0.004, s * 0.99), (cx, 0.006 + i * 0.006, cz), "#3b3f45", "brushed", bevel=0.0008)
    shaft = k.cyl(0.0025, 0.024, (cx, 0.052, cz), SILVER, "metal", segs=16)
    shaft.name = "horn"
    for p, color in zip(part["pins"], ("#1e5bd6", "#d32f2f", "#2e7d4f", "#1c1c1e")):
        c.lead(p["x"], cz / PX + 80, p["x"], p["y"], 0.004, color)


def r_biaxial_stepper(c, part):
    """A VID28-style gauge motor: a flat oval gearbox with two concentric shafts, pins on its left."""
    k = c.k
    x0, x1, z0, z1 = 48, 162, 30, 255  # the 2D drawing's outline, px
    cx, cz, r = (x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2
    half = (z1 - z0) / 2 - r
    arc = [math.pi * i / 16 for i in range(17)]
    pts = [(r * math.cos(a) * PX, (half + r * math.sin(a)) * PX) for a in arc]
    pts += [(-x, -z) for x, z in pts]
    k.slab(pts, 0.008, (cx * PX, 0.004, cz * PX), "#3b3f45", "plastic", bevel=0.0008)
    k.slab([(x * 0.86, z * 0.93) for x, z in pts], 0.0006, (cx * PX, 0.0082, cz * PX), "#55595f", "plastic", bevel=0.0002)
    shaft_z = 107
    k.cyl(0.003, 0.0015, (cx * PX, 0.0092, shaft_z * PX), "#facc15", "gloss", segs=24)
    k.cyl(0.002, 0.004, (cx * PX, 0.0105, shaft_z * PX), SILVER, "metal", segs=20)
    k.cyl(0.0008, 0.007, (cx * PX, 0.012, shaft_z * PX), "#8d939b", "metal", segs=16)
    for p in part["pins"]:
        c.lead(x0 + 8, p["y"], p["x"], p["y"], 0.002)


# ---------------------------------------------------------------------------------------------
# Modules: a PCB and its big parts


def module(c, part, color, build, pins_up=True):
    top = c.pcb(color)
    build(top)
    if part["pins"] and pins_up:
        c.header_pins(top, length=0.006)


def r_board_mcu(c, part):
    t = part["type"]
    color = {
        "arduino-uno": "#1f78b4",
        "arduino-leonardo": "#1f78b4",
        "arduino-mega": "#1f78b4",
        "arduino-nano": "#14808a",
        "arduino-micro": "#14707a",
        "arduino-pro-mini": "#1f78b4",
        "nano-rp2040-connect": "#0d5e6b",
        "franzininho": "#1f8a3b",
        "pi-pico": "#1d7a44",
        "pi-pico-w": "#1d7a44",
        "esp32-devkit-v1": "#1c1c1e",
        "esp32-s3-devkitc-1": "#1c1c1e",
        "esp32-c3-devkitm-1": "#1c1c1e",
    }.get(t, "#1f78b4")
    k = c.k
    w, d = part["width"], part["height"]
    top = c.pcb(color)
    if t in ("arduino-uno", "arduino-leonardo", "arduino-mega"):
        c.box(-6, 30, 46, 46, 0.011, SILVER, "metal", y0=top, bevel=0.0006)
        c.box(-8, d - 70, 52, 36, 0.011, BLACK, "plastic", y0=top, bevel=0.0008)
        chip_w = 140 if t != "arduino-mega" else 60
        c.chip(w * 0.42, d * 0.5, chip_w, 30 if t != "arduino-mega" else 60, 0.004 if t != "arduino-mega" else 0.0012, top)
        c.box(w * 0.3, d * 0.42, 40, 18, 0.0035, SILVER, "metal", y0=top, bevel=0.0008)
        c.cyl(30, 105, 0.0035, 0.002, "#d8d8d8", "metal", y0=top, segs=20)
        c.cyl(30, 105, 0.0018, 0.0035, "#e53935", "plastic", y0=top, segs=16)
        for z in (d * 0.62, d * 0.75):
            c.cyl(70, z, 0.003, 0.008, "#2b2b2b", "metal", y0=top, segs=24)
        # Female headers along both long edges, through the pin positions.
        rows = {}
        for p in part["pins"]:
            rows.setdefault(round(p["y"]), []).append(p["x"])
        for z, xs in rows.items():
            if len(xs) < 3:
                continue
            x0, x1 = min(xs) - 5, max(xs) + 5
            c.box(x0, z - 5, x1 - x0, 10, 0.0085, BLACK, "plastic", y0=top, bevel=0.0003)
            for x in xs:
                c.box(x - 1.5, z - 1.5, 3, 3, 0.00005, "#050505", y0=top + 0.0085, bevel=0)
        c.label(w * 0.55, d * 0.3, 60, 14, top)
    else:
        # Smaller boards: the MCU, USB port, buttons, and pin headers at every pin.
        if t.startswith("esp32"):
            cx = w / 2
            c.box(cx - 36, 8, 72, 100, 0.0008, "#141414", "pcb", y0=top, bevel=0)
            c.box(cx - 30, 30, 60, 70, 0.0024, "#cfd3d8", "brushed", y0=top + 0.0008, bevel=0.0004)
            c.box(cx - 30, 10, 60, 16, 0.0003, "#c9a227", "brass", y0=top + 0.0008, bevel=0)
            c.box(cx - 16, d - 20, 32, 22, 0.003, SILVER, "metal", y0=top, bevel=0.0006)
        elif t.startswith("pi-pico"):
            cx = w / 2
            c.chip(cx - 14, d * 0.45, 28, 28, 0.001, top)
            c.box(cx - 15, -4, 30, 20, 0.003, SILVER, "metal", y0=top, bevel=0.0006)
            c.box(cx - 8, 30, 16, 16, 0.0025, WHITE, "plastic", y0=top, bevel=0.0004)
            if t.endswith("-w"):
                c.box(cx - 20, d - 40, 40, 30, 0.0024, "#cfd3d8", "brushed", y0=top, bevel=0.0004)
        else:
            cx, cz = w / 2, d / 2
            c.chip(cx - 16, cz - 16, 32, 32, 0.0012, top)
            if w > d:
                c.box(-4, cz - 15, 26, 30, 0.004, SILVER, "metal", y0=top, bevel=0.0006)
            else:
                c.box(cx - 15, -4, 30, 26, 0.004, SILVER, "metal", y0=top, bevel=0.0006)
            c.box(cx + 30 if w > d else cx - 8, cz - 8 if w > d else cz + 30, 16, 16, 0.0025, "#d8d8d8", "metal", y0=top, bevel=0.0004)
        c.header_pins(top, length=0.0025)
        for p in part["pins"]:
            c.leg(p["x"], p["y"], 0.0, color=GOLD)
    o = c.led_smd(w * 0.25, d * 0.2, "#ffd21f", top, name="glow_led")
    glow_mat(o)


def r_display_lcd(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    top = c.pcb("#1f6b3a")
    c.box(10, 18, w - 20, d - 46, 0.007, "#111111", "plastic", y0=top, bevel=0.0006)
    scr = c.box(22, 26, w - 44, d - 62, 0.0002, "#5ea12b", "gloss", y0=top + 0.007, bevel=0)
    scr.name = "screen"
    for x in (6, w - 6):
        for z in (6, d - 6):
            c.cyl(x, z, 0.0014, 0.0001, "#e9e5da", y0=top, segs=12, bevel=0)
    c.header_pins(top, length=0.006)


def r_display_oled(c, part):
    w, d = part["width"], part["height"]
    top = c.pcb("#1d4f91")
    c.box(8, 24, w - 16, d - 34, 0.0015, "#0a0a0a", "gloss", y0=top, bevel=0.0003)
    scr = c.box(12, 30, w - 24, d - 50, 0.0001, "#060a12", "gloss", y0=top + 0.0015, bevel=0)
    scr.name = "screen"
    c.header_pins(top, length=0.006)


def r_display_tft(c, part):
    w, d = part["width"], part["height"]
    top = c.pcb("#b3261e")
    c.box(6, 30, w - 12, d - 50, 0.003, "#0a0a0a", "gloss", y0=top, bevel=0.0004)
    scr = c.box(10, 36, w - 20, d - 62, 0.0001, "#0b1220", "gloss", y0=top + 0.003, bevel=0)
    scr.name = "screen"
    c.header_pins(top, length=0.006)


def r_display_epaper(c, part):
    w, d = part["width"], part["height"]
    top = c.pcb("#1c1c1e")
    c.box(8, 8, w - 16, d - 40, 0.0012, "#ecebe4", "plastic", y0=top, bevel=0.0003)
    scr = c.box(14, 14, w - 28, d - 52, 0.0001, "#f4f3ee", "plastic", y0=top + 0.0012, bevel=0)
    scr.name = "screen"
    c.header_pins(top, length=0.006)


def segment_bars(cx, cz, sw, sh):
    """The seven bars of one digit as (x, z, w, d) px; each half is `sh` tall."""
    return {
        "A": (cx - sw / 2, cz - sh - 1.5, sw, 3),
        "G": (cx - sw / 2, cz - 1.5, sw, 3),
        "D": (cx - sw / 2, cz + sh - 1.5, sw, 3),
        "F": (cx - sw / 2 - 2, cz - sh, 3, sh),
        "B": (cx + sw / 2 - 1, cz - sh, 3, sh),
        "E": (cx - sw / 2 - 2, cz, 3, sh),
        "C": (cx + sw / 2 - 1, cz, 3, sh),
    }


def r_seven_segment(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    digits = 4 if "-4" in part["type"] else 1
    c.box(2, 8, w - 4, d - 16, 0.008, "#1c1c1e", "plastic", y0=0.0008, bevel=0.0005)
    segs = []
    for dg in range(digits):
        ox = 6 + dg * (w - 12) / digits
        dw = (w - 12) / digits
        cx, cz = ox + dw / 2, d / 2
        sw, sh = dw * 0.55, (d - 30) / 2
        for name, (x, z, bw, bd) in segment_bars(cx, cz, sw, sh).items():
            o = c.box(x, z, bw, bd, 0.0002, "#3a0a0a", "gloss", y0=0.0088, bevel=0)
            o.name = f"glow_{dg}_{name}"
            glow_mat(o)
        o = c.cyl(cx + sw / 2 + 5, cz + sh, 1.6 * PX, 0.0002, "#3a0a0a", "gloss", y0=0.0088, segs=12, bevel=0)
        o.name = f"glow_{dg}_DP"
        glow_mat(o)
    for p in part["pins"]:
        c.leg(p["x"], p["y"], 0.0008, round_=False)


def r_matrix(c, part):
    w, d = part["width"], part["height"]
    if part["type"] == "neopixel-matrix":
        top = c.pcb("#1c1c1e")
        n = 8
        for r in range(n):
            for col in range(n):
                x = 12 + col * (w - 24) / n
                z = 10 + r * (d - 30) / n
                c.box(x + 2, z + 2, (w - 24) / n - 4, (d - 30) / n - 4, 0.0016, "#f2f2f2", "plastic", y0=top, bevel=0.0002)
        c.header_pins(top, length=0.004)
        return
    blocks = 4 if part["type"].endswith("-4") else 1
    top = c.pcb("#1d4f91")
    bw = (w - 30) / blocks
    for b in range(blocks):
        x0 = 4 + b * bw
        c.box(x0, 4, bw - 2, d - 30, 0.008, "#1a1a1a", "plastic", y0=top, bevel=0.0005)
        for r in range(8):
            for col in range(8):
                c.cyl(x0 + (col + 0.5) * (bw - 2) / 8, 4 + (r + 0.5) * (d - 30) / 8, min(bw, d) / 20 * PX, 0.0002, "#3a0a0a", "gloss", y0=top + 0.008, segs=10, bevel=0)
    c.chip(w - 24, d - 24, 18, 14, 0.0012, top - 0.0016 - 0.0012)
    c.header_pins(top, length=0.006)


def r_tm1637(c, part):
    w, d = part["width"], part["height"]
    top = c.pcb("#1d4f91")
    c.box(10, 6, w - 40, d - 16, 0.007, "#1a1a1a", "plastic", y0=top, bevel=0.0005)
    dw = (w - 44) / 4
    cz = 6 + (d - 16) / 2
    for dg in range(4):
        for x, z, bw, bd in segment_bars(12 + (dg + 0.5) * dw, cz, dw * 0.55, (d - 34) / 2).values():
            c.box(x, z, bw, bd, 0.0002, "#5a1212", "gloss", y0=top + 0.007, bevel=0)
    for z in (cz - 9, cz + 9):
        c.cyl(12 + 2 * dw, z, 0.0004, 0.0002, "#5a1212", "gloss", y0=top + 0.007, segs=12, bevel=0)
    c.header_pins(top, length=0.006)


# ---------------------------------------------------------------------------------------------
# Sensor and driver modules


def r_hcsr04(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    top = c.pcb("#1d4f91")
    for cx in (w * 0.24, w * 0.76):
        c.cyl(cx, d * 0.45, 0.008, 0.012, "#cfd3d8", "brushed", y0=top, segs=48)
        c.cyl(cx, d * 0.45, 0.0068, 0.0003, "#2a2a2a", "plastic", y0=top + 0.012, segs=48, bevel=0)
    c.box(w / 2 - 10, d * 0.15, 20, 10, 0.0035, SILVER, "metal", y0=top, bevel=0.0008)
    c.header_pins(top, length=0.0025)
    for p in part["pins"]:
        c.leg(p["x"], p["y"], 0.0, color=GOLD)


def r_dht(c, part):
    w, d = part["width"], part["height"]
    color = "#f2f2f2" if part["type"] == "dht22" else "#2f6fd6"
    c.box(4, 2, w - 8, d * 0.78, 0.0075, color, "plastic", y0=0.0008, bevel=0.0008)
    for r in range(5):
        for col in range(3):
            c.box(10 + col * (w - 20) / 3, 8 + r * d * 0.13, (w - 20) / 3 - 4, d * 0.09, 0.0002, "#2a2a2a", y0=0.0083, bevel=0)
    for p in part["pins"]:
        c.lead(p["x"], d * 0.75, p["x"], p["y"], 0.002)


def r_ds18b20(c, part):
    r_to92(c, part)


def r_pir(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    top = c.pcb("#1f6b3a")
    k.box((0.023, 0.003, 0.023), (w / 2 * PX, top + 0.0015, (d / 2 - 6) * PX), "#f2f2f2", "plastic", bevel=0.0004)
    dome = k.sphere(0.0115, (w / 2 * PX, top + 0.003, (d / 2 - 6) * PX), "#f4f4f0", "foam", segs=32)
    for i in range(6):
        k.torus(0.0115 * math.cos(i * 0.25), 0.0002, (w / 2 * PX, top + 0.003 + 0.0115 * math.sin(i * 0.25), (d / 2 - 6) * PX), "#d8d8d0", "foam", segs=32)
    c.header_pins(top, length=0.004)


def r_generic_module(c, part, color, features):
    """Sensor breakout: a PCB with its main parts (a list of feature callables) and pins."""
    w, d = part["width"], part["height"]
    top = c.pcb(color)
    for f in features:
        f(c, w, d, top)
    o = c.led_smd(w * 0.2, d * 0.15, "#ff2a2a", top)
    glow_mat(o)
    c.header_pins(top, length=0.006)


def f_chip(size=24):
    return lambda c, w, d, top: c.chip(w / 2 - size / 2, d / 2 - size / 2, size, size, 0.0011, top)


def f_pot():
    return lambda c, w, d, top: (
        c.box(w * 0.55, d * 0.25, 18, 18, 0.0045, "#2f6fd6", "plastic", y0=top, bevel=0.0005),
        c.cyl(w * 0.55 + 9, d * 0.25 + 9, 0.0012, 0.0006, "#c9a227", "brass", y0=top + 0.0045, segs=12),
    )


def f_part(kind):
    def run(c, w, d, top):
        k = c.k
        cx, cz = w * 0.82, d / 2
        if kind == "ldr":
            k.cyl(0.0025, 0.0018, (cx * PX, top + 0.004, cz * PX), "#d88a3a", "gloss", segs=24)
            k.torus(0.0016, 0.0002, (cx * PX, top + 0.0049, cz * PX), "#8b3a1a", "plastic", segs=20)
            c.leg(cx - 2, cz, top + 0.003)
            c.leg(cx + 2, cz, top + 0.003)
        elif kind == "flame":
            k.cyl(0.0025, 0.005, (cx * PX, top + 0.004, cz * PX), "#111111", "acrylic", segs=24)
            k.sphere(0.0025, (cx * PX, top + 0.0065, cz * PX), "#111111", "acrylic", segs=24)
        elif kind == "mic-big":
            k.cyl(0.005, 0.008, (cx * PX, top + 0.004, cz * PX), "#c9ced5", "brushed", segs=32)
            k.cyl(0.0045, 0.0002, (cx * PX, top + 0.0081, cz * PX), "#1a1a1a", "foam", segs=32, bevel=0)
        elif kind == "mic-small":
            k.cyl(0.003, 0.005, (cx * PX, top + 0.0025, cz * PX), "#c9ced5", "brushed", segs=32)
            k.cyl(0.0026, 0.0002, (cx * PX, top + 0.0051, cz * PX), "#1a1a1a", "foam", segs=32, bevel=0)
        elif kind == "mq":
            k.cyl(0.009, 0.007, (w * 0.62 * PX, top + 0.0035, cz * PX), "#c9ced5", "brushed", segs=40)
            k.cyl(0.0085, 0.0003, (w * 0.62 * PX, top + 0.0071, cz * PX), "#8d939b", "metal", segs=40, bevel=0)
            for i in range(6):
                k.torus(0.0085 - i * 0.0012, 0.0002, (w * 0.62 * PX, top + 0.0073, cz * PX), "#5a6068", "metal", segs=32)
        elif kind == "ntc":
            k.sphere(0.0018, (cx * PX, top + 0.004, cz * PX), "#1a1a1a", "gloss", segs=20)
        elif kind == "tilt":
            k.cyl(0.0025, 0.009, (cx * PX, top + 0.003, cz * PX), "#c9ced5", "brushed", rot=ALONG_X, segs=24)
        elif kind == "heart":
            k.cyl(0.006, 0.0012, (w / 2 * PX, top + 0.0006, cz * PX), "#2a2a2a", "plastic", segs=32)
            k.box((0.004, 0.001, 0.003), (w / 2 * PX, top + 0.0015, cz * PX), "#2e7d32", "gloss", bevel=0.0002)
        elif kind == "photodiode":
            k.box((0.004, 0.003, 0.004), (cx * PX, top + 0.0015, cz * PX), "#111111", "acrylic", bevel=0.0003)
        elif kind == "soil":
            pass
        elif kind == "touch":
            k.cyl(0.006, 0.0002, (w / 2 * PX, top + 0.0001, cz * PX), "#d4a72c", "brass", segs=32, bevel=0)
        elif kind == "ir-pair":
            for dz in (-6, 6):
                k.cyl(0.0025, 0.005, (cx * PX, top + 0.003, (cz + dz) * PX), "#111111" if dz < 0 else "#e8f0ff", "acrylic", rot=ALONG_X, segs=20)
        elif kind == "line":
            n = 5 if "5" in c.part["type"] else (8 if "qtr" in c.part["type"] else 3)
            for i in range(n):
                z = 8 + i * (d - 16) / max(n - 1, 1)
                k.box((0.004, 0.0025, 0.0035), (w * 0.85 * PX, top - 0.0016 - 0.0012, z * PX), "#1a1a2a", "plastic", bevel=0.0003)
        elif kind == "laser":
            c.box(w / 2 - 8, d / 2 - 6, 16, 12, 0.001, "#1a1a1a", y0=top, bevel=0.0002)
            for dx in (-3, 3):
                c.cyl(w / 2 + dx, d / 2, 0.0006, 0.0001, "#3a3a5a", y0=top + 0.001, segs=12, bevel=0)
        elif kind == "lidar":
            k.cyl(w * 0.4 * PX, 0.008, (w / 2 * PX, top + 0.004, d * 0.45 * PX), "#1a1a1d", "plastic", segs=48)
            k.cyl(w * 0.3 * PX, 0.01, (w / 2 * PX, top + 0.013, d * 0.45 * PX), "#202024", "gloss", segs=48)
        elif kind == "wind":
            k.cyl(0.0015, 0.03, (w / 2 * PX, top + 0.015, d / 2 * PX), SILVER, "metal", segs=12)
            for i in range(3):
                a = 2 * math.pi * i / 3
                k.sphere(0.003, ((w / 2) * PX + 0.012 * math.cos(a), top + 0.03, (d / 2) * PX + 0.012 * math.sin(a)), "#f2f2f2", "plastic", segs=16)
                k.cyl(0.0006, 0.012, ((w / 2) * PX + 0.006 * math.cos(a), top + 0.03, (d / 2) * PX + 0.006 * math.sin(a)), SILVER, "metal", rot=q_mul(q_axis((0, 1, 0), -a), ALONG_X), segs=8)
        elif kind == "encoder":
            k.cyl(0.012, 0.0012, (w * 0.35 * PX, top + 0.008, d / 2 * PX), "#1a1a1a", "plastic", rot=ALONG_Z, segs=40)
            c.box(w * 0.6, d / 2 - 8, 14, 16, 0.009, "#1a1a1a", "plastic", y0=top, bevel=0.0005)
        elif kind == "touch-panel":
            c.box(4, 4, w - 8, d - 24, 0.0012, "#cfd8dc", "acrylic", y0=top, bevel=0.0002)
        elif kind == "gps":
            c.box(w / 2 - 25, d / 2 - 25, 50, 50, 0.004, "#d8c9a8", "plastic", y0=top, bevel=0.0008)
            c.box(w / 2 - 18, d / 2 - 18, 36, 36, 0.0002, "#c3c8ce", "metal", y0=top + 0.004, bevel=0)
        elif kind == "rtc":
            c.cyl(w * 0.7, d / 2, 0.006, 0.0032, "#d0d4da", "metal", y0=top, segs=40)
        elif kind == "sd":
            c.box(w * 0.2, d * 0.2, w * 0.6, d * 0.5, 0.002, "#c9ced5", "brushed", y0=top, bevel=0.0003)
        elif kind == "rfid":
            for i in range(4):
                s = 0.8 - i * 0.1
                for (x, z, bw, bd) in ((0.1, 0.1, s, 0.01), (0.1, 0.1 + s * 0.6, s, 0.01), (0.1, 0.1, 0.01, s * 0.6), (0.1 + s, 0.1, 0.01, s * 0.6)):
                    c.box(w * (x + i * 0.04), d * (z + i * 0.03), w * bw, d * bd, 0.00005, "#d4a72c", "brass", y0=top, bevel=0)
        elif kind == "ir-recv":
            pass
        elif kind == "hx711":
            c.box(20, 20, w * 0.55, 20, 0.0127, "#c3c8ce", "brushed", y0=top, bevel=0.0008)
        elif kind == "blue-term":
            c.box(w - 26, 10, 22, d - 20, 0.01, "#2f7fd6", "plastic", y0=top, bevel=0.0006)
        elif kind == "heatsink":
            for i in range(7):
                c.box(w * 0.3, d * 0.2 + i * d * 0.07, w * 0.4, d * 0.03, 0.016, "#151515", "metal", y0=top, bevel=0.0002)
        elif kind == "cap":
            for i in range(2):
                c.cyl(w * 0.2 + i * 20, d * 0.8, 0.003, 0.008, "#1d3d8f", "gloss", y0=top, segs=24)
        elif kind == "stepper-28":
            c.cyl(w * 0.72, d / 2, 0.014, 0.019, "#c9ced5", "brushed", y0=0.0, segs=40)
            c.cyl(w * 0.72, d / 2 + 30, 0.0025, 0.009, "#c9a227", "brass", y0=0.019, segs=14)
        elif kind == "bldc":
            c.cyl(w * 0.78, d / 2, 0.0135, 0.018, "#6c3483", "metal", y0=0.0, segs=40)
            c.cyl(w * 0.78, d / 2, 0.0025, 0.024, SILVER, "metal", y0=0.0, segs=14)
        elif kind == "dc":
            c.cyl(w * 0.75, d / 2, 0.01, 0.02, "#c9ced5", "brushed", y0=0.0, segs=40)
        elif kind == "rc":
            c.box(w * 0.1, d * 0.1, w * 0.8, d * 0.8, 0.008, "#1a1a1a", "plastic", y0=top, bevel=0.001)
            c.cyl(w * 0.85, d * 0.5, 0.0005, 0.03, "#111111", "rubber", y0=top + 0.008, segs=8)

    return run


def r_l298n(c, part):
    r_generic_module(c, part, "#b3261e", [f_part("heatsink"), f_part("cap")])


def r_a4988(c, part):
    w, d = part["width"], part["height"]
    top = c.pcb("#1f6b3a", w=60)
    c.chip(18, 30, 24, 24, 0.0011, top)
    c.box(20, 62, 20, 14, 0.0015, "#9aa5b1", "metal", y0=top, bevel=0.0003)
    c.header_pins(top, length=0.006)
    r_stepper_side(c, 60, w, d)


def r_stepper_side(c, x0, w, d):
    k = c.k
    cx, cz = (x0 + (w - x0) / 2) * PX, d / 2 * PX
    k.box((0.022, 0.022, 0.022), (cx, 0.011, cz), "#1c1c1e", "metal", bevel=0.001)
    k.cyl(0.0025, 0.012, (cx, 0.028, cz), SILVER, "metal", segs=16).name = "horn"


def sensor(color, *features):
    return lambda c, p: r_generic_module(c, p, color, list(features))


RECIPES = {
    "led": r_led,
    "rgb-led": r_rgb_led,
    "resistor": r_resistor,
    "capacitor-ceramic": r_cap_ceramic,
    "capacitor-electrolytic": r_cap_electrolytic,
    "inductor": r_inductor,
    "diode": lambda c, p: r_axial(c, p, "#1a1a1a", "#d0d4da"),
    "diode-1n4007": lambda c, p: r_axial(c, p, "#1a1a1a", "#d0d4da", body_r=0.0013, body_l=0.0052),
    "diode-1n4148": lambda c, p: r_axial(c, p, "#e04a2a", "#111111", body_r=0.0008, body_l=0.0035, glass=True),
    "diode-1n5817": lambda c, p: r_axial(c, p, "#1a1a1a", "#d0d4da", body_r=0.0013, body_l=0.005),
    "diode-1n5819": lambda c, p: r_axial(c, p, "#1a1a1a", "#d0d4da", body_r=0.0013, body_l=0.005),
    "zener-1n4733": lambda c, p: r_axial(c, p, "#e07b1a", "#111111", body_r=0.0011, body_l=0.0042, glass=True),
    "bjt-2n2222": r_to92,
    "bjt-2n3906": r_to92,
    "bjt-bc547": r_to92,
    "bjt-bc557": r_to92,
    "mosfet-2n7000": r_to92,
    "bjt-2n3055": r_to3,
    "mosfet-irf540": r_to220,
    "mosfet-irf9540": r_to220,
    "mosfet-fqp27p06": r_to220,
    "regulator-7805": r_regulator,
    "regulator-7812": r_regulator,
    "regulator-7905": r_regulator,
    "regulator-lm317": r_regulator,
    "opamp-ideal": r_opamp,
    "opamp-lm324": r_opamp,
    "opamp-lm358": r_opamp,
    "opamp-lm741": r_opamp,
    "opamp-tl072": r_opamp,
    "opto-4n25": r_opto,
    "opto-pc817": r_opto,
    "pushbutton": r_pushbutton,
    "pushbutton-6mm": lambda c, p: r_pushbutton(c, p, size=6),
    "potentiometer": r_potentiometer,
    "slide-switch": r_slide_switch,
    "dip-switch-8": r_dip_switch,
    "slide-potentiometer": r_slide_pot,
    "analog-joystick": r_joystick,
    "rotary-encoder": r_encoder,
    "membrane-keypad": r_keypad,
    "membrane-keypad-4x3": r_keypad,
    "rotary-dialer": r_dialer,
    "limit-switch": r_limit_switch,
    "buzzer": r_buzzer,
    "neopixel": r_neopixel,
    "led-bar-graph": r_led_bar,
    "led-ring": r_led_ring,
    "relay": r_relay,
    "relay-module-1": r_relay_module,
    "relay-module-2": r_relay_module,
    "battery-9v": r_battery_9v,
    "battery-aa": r_battery_aa,
    "battery-cr2032": r_coin_cell,
    "power-supply": lambda c, p: r_bench_box(c, p, "#22c55e"),
    "signal-generator": lambda c, p: r_bench_box(c, p, "#38bdf8"),
    "dc-motor": r_dc_motor,
    "servo": r_servo,
    "stepper-motor": r_stepper,
    "biaxial-stepper": r_biaxial_stepper,
    "lcd1602": r_display_lcd,
    "lcd1602-i2c": r_display_lcd,
    "lcd2004": r_display_lcd,
    "lcd2004-i2c": r_display_lcd,
    "ssd1306": r_display_oled,
    "ssd1306-i2c": r_display_oled,
    "ili9341": r_display_tft,
    "7segment": r_seven_segment,
    "7segment-cc": r_seven_segment,
    "7segment-4": r_seven_segment,
    "7segment-4-cc": r_seven_segment,
    "neopixel-matrix": r_matrix,
    "max7219-matrix": r_matrix,
    "max7219-matrix-4": r_matrix,
    "tm1637": r_tm1637,
    "hc-sr04": r_hcsr04,
    "dht22": r_dht,
    "dht11": r_dht,
    "ds18b20": r_ds18b20,
    "pir-motion-sensor": r_pir,
    "photoresistor": sensor("#1c1c1e", f_part("ldr"), f_pot(), f_chip(14)),
    "tilt-switch": sensor("#1d4f91", f_part("tilt")),
    "ntc-temperature-sensor": sensor("#1d4f91", f_part("ntc")),
    "gas-sensor": sensor("#1d4f91", f_part("mq"), f_pot()),
    "flame-sensor": sensor("#1c1c1e", f_part("flame"), f_pot(), f_chip(14)),
    "big-sound-sensor": sensor("#b3261e", f_part("mic-big"), f_pot(), f_chip(14)),
    "small-sound-sensor": sensor("#b3261e", f_part("mic-small"), f_pot(), f_chip(14)),
    "heart-beat-sensor": sensor("#5b2a86", f_part("heart")),
    "mpu6050": sensor("#1d4f91", f_chip(16)),
    "hx711": sensor("#1f6b3a", f_chip(20), f_part("hx711")),
    "bmp280": sensor("#5b2a86", f_chip(10)),
    "photodiode-module": sensor("#1c1c1e", f_part("photodiode"), f_pot(), f_chip(14)),
    "soil-moisture": sensor("#c9a227", f_part("soil"), f_chip(14)),
    "ttp223": sensor("#b3261e", f_part("touch"), f_chip(8)),
    "line-sensor": sensor("#1c1c1e", f_part("line"), f_chip(14)),
    "line-sensor-5": sensor("#1c1c1e", f_part("line"), f_chip(14)),
    "qtr-8": sensor("#1f6b3a", f_part("line")),
    "vl53l0x": sensor("#5b2a86", f_part("laser")),
    "vl53l1x": sensor("#5b2a86", f_part("laser")),
    "qmc5883l": sensor("#1d4f91", f_chip(10)),
    "hmc5883l": sensor("#1d4f91", f_chip(10)),
    "ms5837": sensor("#1f6b3a", f_chip(12)),
    "ina219": sensor("#5b2a86", f_chip(12), f_part("blue-term")),
    "tcs34725": sensor("#1d4f91", f_chip(10), f_part("ir-pair")),
    "ir-obstacle": sensor("#1d4f91", f_part("ir-pair"), f_pot()),
    "wheel-encoder": sensor("#1d4f91", f_part("encoder")),
    "touch-panel": sensor("#1c1c1e", f_part("touch-panel")),
    "wind-sensor": sensor("#2a2d31", f_part("wind")),
    "rplidar-a1": sensor("#1c1c1e", f_part("lidar")),
    "ir-receiver": lambda c, p: r_ir_receiver(c, p),
    "ir-remote": lambda c, p: r_ir_remote(c, p),
    "ds1307": sensor("#1d4f91", f_chip(14), f_part("rtc")),
    "ds3231": sensor("#1d4f91", f_chip(18), f_part("rtc")),
    "microsd-card": sensor("#1d4f91", f_part("sd"), f_chip(10)),
    "gps-neo6m": sensor("#1d4f91", f_part("gps")),
    "mfrc522": sensor("#1d4f91", f_part("rfid"), f_chip(14)),
    "rc-receiver": sensor("#1c1c1e", f_part("rc")),
    "a4988": r_a4988,
    "l293d": lambda c, p: r_dip(c, p, 8),
    "l298n": r_l298n,
    "uln2003-stepper": sensor("#1f6b3a", f_chip(20), f_part("stepper-28")),
    "tb6612": sensor("#b3261e", f_chip(14)),
    "pca9685": sensor("#1d4f91", f_chip(16), f_part("blue-term")),
    "esc": sensor("#5b2a86", f_part("bldc")),
}


def r_ir_receiver(c, part):
    k = c.k
    w, d = part["width"], part["height"]
    xs = [p["x"] for p in part["pins"]]
    cx = sum(xs) / len(xs) * PX
    z = part["pins"][0]["y"] * PX
    k.box((0.006, 0.0075, 0.0035), (cx, 0.004 + 0.00375, z), "#1a1a1a", "plastic", bevel=0.0005)
    k.sphere(0.0017, (cx, 0.0085, z - 0.0018), "#1a1a1a", "gloss", segs=20)
    for p in part["pins"]:
        c.leg(p["x"], p["y"], 0.004, round_=False)


def r_ir_remote(c, part):
    w, d = part["width"], part["height"]
    c.box(4, 4, w - 8, d - 8, 0.008, "#1c1c1e", "plastic", bevel=0.003)
    for r in range(7):
        for col in range(3):
            c.cyl(25 + col * (w - 50) / 2, 70 + r * (d - 110) / 6, 0.0035, 0.002, "#e53935" if r == 0 else "#3a3d42", "rubber", y0=0.008, segs=24)


BOARD_TYPES = [
    "arduino-uno",
    "arduino-nano",
    "arduino-mega",
    "arduino-leonardo",
    "pi-pico",
    "pi-pico-w",
    "nano-rp2040-connect",
    "franzininho",
    "esp32-devkit-v1",
    "arduino-micro",
    "arduino-pro-mini",
    "esp32-s3-devkitc-1",
    "esp32-c3-devkitm-1",
]
for t in BOARD_TYPES:
    RECIPES[t] = r_board_mcu
for t in ("logic-not", "logic-xor", "logic-xnor"):
    RECIPES[t] = r_logic_gate
for g_ in ("and", "or", "nand", "nor"):
    for n in (2, 3, 4):
        RECIPES[f"logic-{g_}-{n}"] = r_logic_gate
for t in ("logic-d-flipflop", "logic-t-flipflop", "logic-jk-flipflop"):
    RECIPES[t] = r_logic_gate
for t in ("74hc00", "74hc02", "74hc04", "74hc08", "74hc14", "74hc32", "74hc86", "74hc595"):
    RECIPES[t] = r_74hc


def r_breadboard(c, part):
    """A breadboard: white body, holes at every pin, red and blue rail lines."""
    k = c.k
    w, d = part["width"], part["height"]
    c.box(0, 0, w, d, 0.0085, "#f4f2ea", "plastic", bevel=0.0012)
    ys = sorted({round(p["y"]) for p in part["pins"]})
    # The channel down the middle.
    c.box(4, d / 2 - 4, w - 8, 8, 0.0002, "#d9d6cb", y0=0.0085, bevel=0)
    # One mesh for all the holes: dark squares just above the top.
    bm = bmesh.new()
    for p in part["pins"]:
        tmp = bmesh.new()
        bmesh.ops.create_cube(tmp, size=1.0)
        bmesh.ops.scale(tmp, vec=(0.00095, 0.0001, 0.00095), verts=tmp.verts)
        bmesh.ops.translate(tmp, vec=(p["x"] * PX, 0.00856, p["y"] * PX), verts=tmp.verts)
        _merge(bm, tmp)
    k._add(bm, "#2a2824", "plastic", (0, 0, 0), ID, smooth_angle=30)
    # Rail lines along the top and bottom power rails (full breadboard only).
    rails = [p for p in part["pins"] if not re.match(r"^[a-j]\d+$", p["name"])]
    if rails:
        rz = sorted({round(p["y"]) for p in rails})
        for z, color in zip((rz[0] - 6, rz[-1] + 6), ("#d32f2f", "#1e5bd6")):
            c.box(10, z - 0.6, w - 20, 1.2, 0.00005, color, y0=0.0085, bevel=0)
        for z, color in zip((rz[1] + 6, rz[-2] - 6) if len(rz) > 3 else (), ("#1e5bd6", "#d32f2f")):
            c.box(10, z - 0.6, w - 20, 1.2, 0.00005, color, y0=0.0085, bevel=0)


for t in ("epaper-154", "epaper-213", "epaper-290", "epaper-213-bwr", "epaper-290-bwr", "epaper-420", "epaper-565", "epaper-750"):
    RECIPES[t] = r_display_epaper
RECIPES["breadboard-full"] = r_breadboard
RECIPES["breadboard-mini"] = r_breadboard
def f_fsr_pad():
    """A round FSR 402 pad on a printed tail, beside the module's divider resistor."""

    def run(c, w, d, top):
        k = c.k
        cx, cz = w * 0.7, d / 2
        k.cyl(0.0045, 0.0004, (cx * PX, top + 0.0002, cz * PX), "#1a1a1a", "plastic", segs=40, bevel=0)
        k.cyl(0.0037, 0.0002, (cx * PX, top + 0.0005, cz * PX), "#c9a227", "brass", segs=40, bevel=0)
        c.box(w * 0.42, d / 2 - 4, 30, 8, 0.0003, "#c9a227", "brass", y0=top, bevel=0)

    return run


RECIPES["emg-sensor"] = sensor("#b3261e", f_chip(10), f_pot(), f_chip(6))
RECIPES["fsr"] = sensor("#1d4f91", f_fsr_pad())
RECIPES["wire-junction"] = lambda c, p: c.k.sphere(0.0008, (p["width"] / 2 * PX, 0.0008, p["height"] / 2 * PX), "#facc15", "metal", segs=12)


def build(part):
    kit = Kit(g, {"id": part["type"]})
    c = C(kit, part)
    RECIPES[part["type"]](c, part)
    return kit.objects


def main():
    a = args()
    data = json.load(open(a.parts))
    only = {s for s in a.only.split(",") if s}
    os.makedirs(a.out, exist_ok=True)
    built, missing = 0, []
    for part in data["parts"]:
        if only and part["type"] not in only:
            continue
        if part["type"] not in RECIPES:
            missing.append(part["type"])
            continue
        g.reset()
        objects = build(part)
        g.export(objects, os.path.join(a.out, f"{part['type']}.glb"))
        if a.render:
            os.makedirs(a.render, exist_ok=True)
            g.render_preview(objects, os.path.join(a.render, f"{part['type']}.png"))
        built += 1
    print(f"BUILT {built} circuit models into {a.out}")
    if missing:
        print("MISSING", " ".join(missing))
        sys.exit(1)


main()
