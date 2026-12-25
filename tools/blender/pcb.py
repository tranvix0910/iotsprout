"""Printed text and circuit-board detail for circuit.py: markings on chips, silkscreen pin names,
copper traces, mounting holes and small surface-mount parts, all as thin flat meshes.

`dress()` runs after a recipe has placed its big parts. It looks at what the recipe built and adds
detail only where the board is still empty, so nothing is printed under or through a part.
"""

import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

PX = 0.00025
SILK = "#f4f4f0"

# What is printed on a board or a chip when it is not simply the part's type in capitals.
TITLES = {
    "arduino-uno": "UNO",
    "arduino-leonardo": "LEONARDO",
    "arduino-mega": "MEGA 2560",
    "arduino-nano": "NANO",
    "arduino-micro": "MICRO",
    "arduino-pro-mini": "PRO MINI",
    "nano-rp2040-connect": "NANO RP2040",
    "franzininho": "FRANZININHO",
    "pi-pico": "PICO",
    "pi-pico-w": "PICO W",
    "esp32-devkit-v1": "ESP32 DEVKIT",
    "esp32-s3-devkitc-1": "ESP32-S3",
    "esp32-c3-devkitm-1": "ESP32-C3",
    "lcd1602": "LCD 1602",
    "lcd1602-i2c": "LCD 1602 I2C",
    "lcd2004": "LCD 2004",
    "lcd2004-i2c": "LCD 2004 I2C",
    "ssd1306": "OLED 0.96",
    "ssd1306-i2c": "OLED 0.96",
    "ili9341": "TFT 240x320",
    "neopixel-matrix": "8x8 RGB",
    "max7219-matrix": "MAX7219",
    "max7219-matrix-4": "MAX7219 x4",
    "relay-module-1": "RELAY 5V",
    "relay-module-2": "2 RELAY 5V",
    "pir-motion-sensor": "PIR",
    "photoresistor": "LDR",
    "ntc-temperature-sensor": "NTC 10K",
    "tilt-switch": "TILT",
    "gas-sensor": "MQ-2 GAS",
    "flame-sensor": "FLAME",
    "big-sound-sensor": "SOUND",
    "small-sound-sensor": "SOUND",
    "heart-beat-sensor": "PULSE",
    "photodiode-module": "LIGHT",
    "soil-moisture": "SOIL MOISTURE",
    "ttp223": "TOUCH",
    "line-sensor": "LINE x3",
    "line-sensor-5": "LINE x5",
    "ir-obstacle": "IR OBSTACLE",
    "wheel-encoder": "ENCODER",
    "wind-sensor": "WIND",
    "touch-panel": "TOUCH PANEL",
    "microsd-card": "MICRO SD",
    "gps-neo6m": "GPS",
    "mfrc522": "RFID-RC522",
    "uln2003-stepper": "ULN2003",
    "analog-joystick": "JOYSTICK",
    "rotary-encoder": "KY-040",
    "slide-potentiometer": "10K",
    "esc": "ESC",
    "emg-sensor": "EMG",
    "fsr": "FSR",
    "rplidar-a1": "LIDAR",
}
CHIPS = {
    "arduino-uno": "ATMEGA328P",
    "arduino-leonardo": "ATMEGA32U4",
    "arduino-mega": "ATMEGA 2560",
    "arduino-nano": "MEGA 328P",
    "arduino-micro": "MEGA 32U4",
    "arduino-pro-mini": "MEGA 328P",
    "nano-rp2040-connect": "RP2040",
    "franzininho": "ATTINY85",
    "pi-pico": "RP2040",
    "pi-pico-w": "RP2040",
    "ttp223": "TTP",
    "photoresistor": "LM393",
    "flame-sensor": "LM393",
    "big-sound-sensor": "LM393",
    "small-sound-sensor": "LM393",
    "photodiode-module": "LM393",
    "soil-moisture": "LM393",
    "line-sensor": "LM393",
    "line-sensor-5": "LM393",
    "microsd-card": "LVC",
    "mfrc522": "RC522",
    "emg-sensor": "AD",
}


def title(kind):
    return TITLES.get(kind, kind.upper())


def text_mesh(s, size):
    """Text as a flat mesh in the x-y plane, `size` metres tall, centred on the origin."""
    curve = bpy.data.curves.new("text", "FONT")
    curve.body = s
    curve.size = size * 1.4  # Blender sizes text by its line height, not its capitals
    curve.align_x, curve.align_y = "CENTER", "CENTER"
    curve.resolution_u = 2
    obj = bpy.data.objects.new("text", curve)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(obj)
    bpy.data.curves.remove(curve)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bpy.data.meshes.remove(mesh)
    return bm


class Ink:
    """Collects flat prints by colour, so each colour ends up as one mesh in the model."""

    def __init__(self, kit):
        self.kit = kit
        self.sheets = {}

    def sheet(self, color, kind):
        return self.sheets.setdefault((color, kind), bmesh.new())

    def _stamp(self, bm, matrix, color, kind):
        bmesh.ops.transform(bm, matrix=matrix, verts=bm.verts)
        me = bpy.data.meshes.new("tmp")
        bm.to_mesh(me)
        bm.free()
        self.sheet(color, kind).from_mesh(me)
        bpy.data.meshes.remove(me)

    def text(self, s, x, z, y, size, color=SILK, fit=None, turn=0.0, front=False, kind="plastic"):
        """Prints `s` centred at (x, z) px and height `y` m, `size` px tall and at most `fit` px
        wide. It lies on top (read from the front, +z); `front` stands it up facing +z."""
        bm = text_mesh(s, size * PX)
        if not bm.verts:
            bm.free()
            return
        width = max(v.co.x for v in bm.verts) - min(v.co.x for v in bm.verts)
        if fit and width > fit * PX:
            bmesh.ops.scale(bm, vec=(fit * PX / width,) * 3, verts=bm.verts)
        lay = Matrix.Identity(4) if front else Matrix.Rotation(-math.pi / 2, 4, "X")
        at = Matrix.Translation((x * PX, y, z * PX))
        self._stamp(bm, at @ Matrix.Rotation(turn, 4, "Y") @ lay, color, kind)

    def rect(self, x, z, w, d, y, color, kind="plastic"):
        """A flat rectangle with its top-left corner at (x, z) px."""
        bm = self.sheet(color, kind)
        corners = ((x, z), (x, z + d), (x + w, z + d), (x + w, z))
        bm.faces.new([bm.verts.new((a * PX, y, b * PX)) for a, b in corners])

    def line(self, points, width, y, color, kind="pcb"):
        """A flat line through `points` (px), `width` px wide."""
        bm = self.sheet(color, kind)
        for (x0, z0), (x1, z1) in zip(points, points[1:]):
            n = math.hypot(x1 - x0, z1 - z0)
            if n < 1e-6:
                continue
            ux, uz = (x1 - x0) / n * width / 2, (z1 - z0) / n * width / 2
            quad = (
                (x0 - ux - uz, z0 - uz + ux),
                (x1 + ux - uz, z1 + uz + ux),
                (x1 + ux + uz, z1 + uz - ux),
                (x0 - ux + uz, z0 - uz - ux),
            )
            bm.faces.new([bm.verts.new((a * PX, y, b * PX)) for a, b in quad])

    def disc(self, x, z, r, y, color, kind="plastic", segs=20):
        bm = self.sheet(color, kind)
        ring = [(x + r * math.cos(-2 * math.pi * i / segs), z + r * math.sin(-2 * math.pi * i / segs)) for i in range(segs)]
        bm.faces.new([bm.verts.new((a * PX, y, b * PX)) for a, b in ring])

    def flush(self):
        for (color, kind), bm in self.sheets.items():
            # Face corners may not be shared, and every print faces up or to the front.
            self.kit._add(bm, color, kind, (0, 0, 0), (0, 0, 0, 1), smooth_angle=30)
        self.sheets = {}


def _mix(color, other, t):
    a, b = (([int(c.lstrip("#")[i : i + 2], 16) for i in (0, 2, 4)]) for c in (color, other))
    return "#" + "".join(f"{round(p + (q - p) * t):02x}" for p, q in zip(a, b))


class Room:
    """The rectangles of a board, px, that parts and prints already use."""

    def __init__(self, x, z, w, d, objects, top, keep=()):
        self.board = (x, z, x + w, z + d)
        self.used = list(keep)
        self.hidden = []  # behind tall parts, seen from the front
        bpy.context.view_layer.update()
        for o in objects:
            if "spread" in o:
                continue
            pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
            hi = max(p.z for p in pts)  # Blender's z is the model's y
            lo = min(p.z for p in pts)
            if hi <= top + 0.0002 or lo > top + 0.012:
                continue
            xs, zs = [p.x / PX for p in pts], [-p.y / PX for p in pts]
            self.used.append((min(xs), min(zs), max(xs), max(zs)))
            self.hidden.append((min(xs), min(zs) - (hi - top) / PX * 0.9, max(xs), min(zs)))

    def free(self, x, z, w, d, gap=1.5, seen=False):
        x0, z0, x1, z1 = self.board
        if x < x0 + 2 or z < z0 + 2 or x + w > x1 - 2 or z + d > z1 - 2:
            return False
        return all(
            x + w + gap <= a or c + gap <= x or z + d + gap <= b or e + gap <= z for a, b, c, e in self.used + (self.hidden if seen else [])
        )

    def take(self, x, z, w, d):
        self.used.append((x, z, x + w, z + d))


def _pin_names(c, room, y):
    """Each header pin's name printed beside it, turned to run away from the edge it is on."""
    x0, z0, x1, z1 = room.board
    for p in c.part["pins"]:
        name = p["name"].split(".")[0]
        gaps = {"left": p["x"] - x0, "right": x1 - p["x"], "top": p["y"] - z0, "bottom": z1 - p["y"]}
        # A pin near a corner belongs to the edge its neighbours line up along.
        same_x = sum(abs(q["x"] - p["x"]) < 2 for q in c.part["pins"])
        same_z = sum(abs(q["y"] - p["y"]) < 2 for q in c.part["pins"])
        sides = ("left", "right") if same_x > same_z else ("top", "bottom")
        side = min(sides, key=gaps.get)
        size = 4.2
        length = min(26, len(name) * size * 0.8 + 1)
        for off in (7, 9.5, 12):
            if side in ("left", "right"):
                x = p["x"] + off if side == "left" else p["x"] - off - length
                spot = (x, p["y"] - size / 2, length, size)
            else:
                z = p["y"] + off if side == "top" else p["y"] - off - length
                spot = (p["x"] - size / 2, z, size, length)
            if room.free(*spot, gap=0.3):
                turn = 0.0 if side in ("left", "right") else math.pi / 2
                c.ink.text(name, spot[0] + spot[2] / 2, spot[1] + spot[3] / 2, y, size, fit=length - 1, turn=turn)
                room.take(*spot)
                break


def _title(c, room, y):
    x0, z0, x1, z1 = room.board
    s = title(c.part["type"])
    if s.startswith("ESP32"):
        return  # printed on the radio module's can
    sizes = (13, 11, 9, 7.5, 6, 5)
    # First where nothing tall stands in front of it, else wherever the board is bare.
    for seen, size in [(True, n) for n in sizes] + [(False, n) for n in sizes]:
        w, d = len(s) * size * 0.86, size * 1.2
        best = None
        for i in range(25):
            for j in range(25):
                x, z = x0 + (x1 - x0 - w) * i / 24, z0 + (z1 - z0 - d) * j / 24
                if room.free(x, z, w, d, gap=2, seen=seen):
                    # As near the middle as it fits.
                    off = abs(x + w / 2 - (x0 + x1) / 2) + abs(z + d / 2 - (z0 + z1) / 2)
                    if best is None or off < best[0]:
                        best = (off, x, z)
        if best:
            c.ink.text(s, best[1] + w / 2, best[2] + d / 2, y, size, fit=w * 0.96)
            room.take(best[1], best[2], w, d)
            return


def _small_parts(c, room, top, rnd):
    x0, z0, x1, z1 = room.board
    count = max(3, min(16, int((x1 - x0) * (z1 - z0) / 1400)))
    placed = 0
    for _ in range(count * 14):
        if placed >= count:
            return
        upright = rnd.random() < 0.4
        w, d = (4, 8) if upright else (8, 4)
        x, z = rnd.uniform(x0 + 3, x1 - 12), rnd.uniform(z0 + 3, z1 - 12)
        if not room.free(x, z, w, d, gap=2.5):
            continue
        room.take(x, z, w, d)
        body = "#17181a" if placed % 2 else "#b08a5e"
        c.box(x, z, w, d, 0.0005 if placed % 2 else 0.0008, body, "plastic", y0=top, bevel=0.0001)
        h = 0.00052 if placed % 2 else 0.00082
        for end in (0, 1):
            if upright:
                c.box(x - 0.1, z + end * (d - 1.8) - 0.1, w + 0.2, 2, h, "#d5d9de", "metal", y0=top, bevel=0)
            else:
                c.box(x + end * (w - 1.8) - 0.1, z - 0.1, 2, d + 0.2, h, "#d5d9de", "metal", y0=top, bevel=0)
        placed += 1


def _traces(c, room, top, color, rnd):
    """Copper under the solder mask: from each pin inwards, one 45° jog, ending in a via."""
    x0, z0, x1, z1 = room.board
    tint = _mix(color, "#ffffff", 0.16 if color != "#1c1c1e" else 0.12)
    span = min(x1 - x0, z1 - z0)
    for p in c.part["pins"]:
        gaps = [(p["x"] - x0, 1, 0), (x1 - p["x"], -1, 0), (p["y"] - z0, 0, 1), (z1 - p["y"], 0, -1)]
        _, dx, dz = min(gaps)
        a, jog, b = rnd.uniform(0.1, 0.3) * span, rnd.uniform(-0.14, 0.14) * span, rnd.uniform(0.1, 0.35) * span
        pts = [(p["x"], p["y"]), (p["x"] + dx * a, p["y"] + dz * a)]
        x, z = pts[-1]
        pts.append((x + dx * abs(jog) + dz * jog, z + dz * abs(jog) + dx * jog))
        x, z = pts[-1]
        pts.append((x + dx * b, z + dz * b))
        pts = [(min(max(u, x0 + 4), x1 - 4), min(max(v, z0 + 4), z1 - 4)) for u, v in pts]
        c.ink.line(pts, 1.3, top + 0.00002, tint)
        c.ink.disc(*pts[-1], 1.5, top + 0.00003, "#c9a24a", "brass", segs=10)


def _holes(c, room, top):
    x0, z0, x1, z1 = room.board
    r = 5 if min(x1 - x0, z1 - z0) >= 70 else 3.6
    for x in (x0 + r + 3, x1 - r - 3):
        for z in (z0 + r + 3, z1 - r - 3):
            if not room.free(x - r, z - r, 2 * r, 2 * r, gap=0.5):
                continue
            c.ink.disc(x, z, r, top + 0.00004, "#cfd3d8", "metal", segs=24)
            c.ink.disc(x, z, r * 0.68, top + 0.00006, "#0b0c0d", segs=24)
            room.take(x - r, z - r, 2 * r, 2 * r)


def dress(c):
    """Finishes the board a recipe laid with C.pcb(): copper, holes, prints and small parts."""
    (x, z, w, d), top, color = c.board
    rnd = random.Random(c.part["type"])  # the same board every time
    room = Room(x, z, w, d, c.k.objects, top, c.keep)
    _traces(c, room, top, color, rnd)
    _holes(c, room, top)
    _pin_names(c, room, top + 0.00005)
    _title(c, room, top + 0.00005)
    _small_parts(c, room, top, rnd)
