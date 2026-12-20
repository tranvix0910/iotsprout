"""Builds a glTF model for every part in the robot catalog, inside Blender.

Run with `pnpm models:build` (see tools/blender/README.md), or directly:

    blender --background --factory-startup --python tools/blender/generate.py -- \
        --parts tools/blender/build/parts.json --out apps/web/public/models/parts [--only id,id]

Input is the catalog export from packages/robot/scripts/export-parts.run.ts: each part's
primitives in the part frame (metres, three.js axes: +y up). Output is one <part id>.glb per
part, in the same frame, so the web app can swap it for the primitive meshes without moving
anything. The physics keeps using the primitives; these models are only what the learner sees.

What the generator adds on top of the primitives:
- bevelled edges and smooth shading, so boxes and cylinders catch the light;
- a PBR material per primitive, picked from the part's category and colour (plastic, PCB,
  aluminium, rubber, brass, carbon fibre, foam, acrylic);
- small visual details that never collide: tyre treads and rims, screw heads on motors and
  servos, pin headers on boards, and fins on brushless motors.
Everything is built from code: no downloaded models or textures.
"""

import argparse
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import recipes  # noqa: E402  (detailed looks for the most visible parts)

# three.js frame (x right, y up, z towards the viewer) -> Blender frame (x right, y away, z up).
# The glTF exporter with export_yup=True applies the inverse, so the file is in three.js axes.
TO_BLENDER = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--parts", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--only", default="")
    p.add_argument("--render", default="", help="folder for PNG previews of the --only parts")
    return p.parse_args(argv)


# ---------------------------------------------------------------------------------------------
# Materials


def hex_rgb(h):
    h = h.lstrip("#")
    srgb = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    # Principled BSDF takes linear colour.
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]


def luminance(rgb):
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]


def saturation(rgb):
    return max(rgb) - min(rgb)


# (metallic, roughness, coat) for each surface kind.
FINISH = {
    "plastic": (0.0, 0.42, 0.0),
    "gloss": (0.0, 0.22, 0.6),
    "pcb": (0.0, 0.35, 0.5),
    "metal": (1.0, 0.32, 0.0),
    "brushed": (1.0, 0.45, 0.0),
    "brass": (1.0, 0.3, 0.0),
    "rubber": (0.0, 0.85, 0.0),
    "carbon": (0.2, 0.3, 0.8),
    "foam": (0.0, 0.95, 0.0),
    "acrylic": (0.0, 0.08, 0.0),
}


def finish_of(part, prim):
    """Which surface a primitive gets, from what the part is and the primitive's colour."""
    cat = part["category"]
    rgb = hex_rgb(prim["color"])
    lum, sat = luminance(rgb), saturation(rgb)
    grey = sat < 0.05
    col = prim["color"].lower()
    if col in ("#b8bec6", "#bdc3c7", "#d0d0d0", "#dcdde1", "#c0c0c0"):
        return "brushed" if cat in ("structure", "frame", "linear", "chassis") else "metal"
    if col in ("#c9a227", "#b8860b"):
        return "brass"
    if col == "#f2c94c" and cat == "chassis":
        return "acrylic"
    if col in ("#2b2b2b",) or (cat == "frame" and grey and lum < 0.05):
        return "carbon"
    if part["wheel"] and grey and lum < 0.05:
        return "rubber"
    if col in ("#ecf0f1", "#ffffff") and cat in ("marine", "aero"):
        return "foam" if cat == "aero" else "gloss"
    if cat == "electronics":
        return "pcb" if not grey else "plastic"
    if cat in ("marine", "aero") and not grey:
        return "gloss"
    if grey and lum < 0.02:
        return "rubber" if cat == "wheel" else "plastic"
    return "plastic"


_materials = {}


def material(color, kind):
    key = (color.lower(), kind)
    if key in _materials:
        return _materials[key]
    m = bpy.data.materials.new(f"{kind}_{color.lstrip('#')}")
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    metallic, rough, coat = FINISH[kind]
    rgb = hex_rgb(color)
    if kind == "acrylic":
        # Tinted clear acrylic reads better as glossy solid than as glass in real time.
        rough = 0.1
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = rough
    # A clear coat only where the finish has one: an unused coat still adds the glTF clearcoat
    # extension to every material.
    if coat and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.08
    elif "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    # The parts have no transparency: export them as opaque (glTF alphaMode OPAQUE).
    m.blend_method = "OPAQUE"
    _materials[key] = m
    return m


# ---------------------------------------------------------------------------------------------
# Geometry


def place(obj, at, quat):
    """Puts an object built at the origin (three.js axes) at `at` with rotation `quat` (x,y,z,w)."""
    q = Quaternion((quat[3], quat[0], quat[1], quat[2]))
    obj.matrix_world = TO_BLENDER @ Matrix.Translation(Vector(at)) @ q.to_matrix().to_4x4()


def new_object(name, mesh):
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def mesh_from(bm, name):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return me


def z_to_y(bm):
    """Turns a shape built along +z (bmesh's cone and sphere poles) onto +y, the three.js axis.

    Every mesh here is built in three.js axes (y up); place() converts to Blender's frame once.
    """
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(-math.pi / 2, 3, "X"))


def build_box(sx, sy, sz):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    return bm


def build_cylinder(r, h, segs, r2=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r,
        radius2=r if r2 is None else r2,
        depth=h,
    )
    z_to_y(bm)
    return bm


def build_sphere(r, segs):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=max(8, segs // 2), radius=r)
    return bm


def build_capsule(r, h, segs):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=max(8, segs // 2), radius=r)
    # The sphere's poles are on z: push each half apart to make the straight middle, then turn
    # the capsule onto +y.
    for v in bm.verts:
        if v.co.z > 1e-9:
            v.co.z += h / 2
        elif v.co.z < -1e-9:
            v.co.z -= h / 2
    z_to_y(bm)
    return bm


def build_torus(r, tube, segs):
    bm = bmesh.new()
    major, minor = segs, max(8, segs // 3)
    verts = []
    for i in range(major):
        a = 2 * math.pi * i / major
        ring = []
        for j in range(minor):
            b = 2 * math.pi * j / minor
            # Torus in the three.js x-z plane, axis +y.
            x = (r + tube * math.cos(b)) * math.cos(a)
            z = (r + tube * math.cos(b)) * math.sin(a)
            y = tube * math.sin(b)
            ring.append(bm.verts.new((x, y, z)))
        verts.append(ring)
    for i in range(major):
        for j in range(minor):
            a, b = verts[i][j], verts[(i + 1) % major][j]
            c, d = verts[(i + 1) % major][(j + 1) % minor], verts[i][(j + 1) % minor]
            bm.faces.new((a, b, c, d))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # Built in three.js axes already; nothing to rotate.
    return bm


def build_extrude(points, h):
    bm = bmesh.new()
    # Points are [x, z] in the three.js x-z plane, extruded along +y, centred on y = 0.
    bottom = [bm.verts.new((x, -h / 2, z)) for x, z in points]
    face = bm.faces.new(bottom)
    bmesh.ops.recalc_face_normals(bm, faces=[face])
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    top = [v for v in ext["geom"] if isinstance(v, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, h, 0), verts=top)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def min_dim(prim):
    s = prim["shape"]
    if s == "box":
        return min(prim["size"])
    if s in ("cylinder", "cone", "capsule"):
        return min(2 * prim["radius"], prim["height"])
    if s == "sphere":
        return 2 * prim["radius"]
    if s == "torus":
        return 2 * prim["tube"]
    return prim["height"]


def bevel(obj, prim):
    """Rounds edges in proportion to the primitive's smallest size (spheres and tori stay as is)."""
    if prim["shape"] in ("sphere", "torus", "capsule"):
        return False
    width = min(0.0015, 0.12 * min_dim(prim))
    if width < 0.00012:
        return False
    m = obj.modifiers.new("bevel", "BEVEL")
    m.width = width
    m.segments = 3
    m.limit_method = "ANGLE"
    m.angle_limit = math.radians(40)
    # Keeps big flat faces flat next to the rounded edges (no shading gradient across them).
    m.harden_normals = True
    return True


def smooth(obj):
    # Smooth by angle keeps flat faces flat and round faces round.
    with bpy.context.temp_override(object=obj, selected_editable_objects=[obj], active_object=obj):
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))


def segments_for(r):
    # Enough sides that a 65 mm wheel looks round, few for a 3 mm shaft.
    return int(max(16, min(48, r * 1100)))


def build_primitive(prim, name):
    s = prim["shape"]
    if s == "box":
        bm = build_box(*prim["size"])
    elif s == "cylinder":
        bm = build_cylinder(prim["radius"], prim["height"], segments_for(prim["radius"]))
    elif s == "cone":
        bm = build_cylinder(prim["radius"], prim["height"], segments_for(prim["radius"]), r2=0.0)
    elif s == "sphere":
        bm = build_sphere(prim["radius"], segments_for(prim["radius"]))
    elif s == "capsule":
        bm = build_capsule(prim["radius"], prim["height"], segments_for(prim["radius"]))
    elif s == "torus":
        bm = build_torus(prim["radius"], prim["tube"], segments_for(prim["radius"]))
    else:
        bm = build_extrude(prim["points"], prim["height"])
    obj = new_object(name, mesh_from(bm, name))
    return obj


# ---------------------------------------------------------------------------------------------
# Details (visual only)


def add_detail(objects, name, bm, color, kind, at, quat=(0, 0, 0, 1)):
    obj = new_object(name, mesh_from(bm, name))
    obj.data.materials.append(material(color, kind))
    place(obj, at, quat)
    smooth(obj)
    objects.append(obj)


def tyre_details(part, prim, objects):
    """Tread blocks around a rubber tyre cylinder whose axis is the primitive's local y."""
    r, w = prim["radius"], prim["height"]
    if r < 0.012 or not part["wheel"] or part["wheel"]["kind"] not in ("plain", "tire"):
        return
    n = int(max(18, min(40, r * 700)))
    depth = min(0.0018, r * 0.05)
    q = Quaternion((prim["rot"][3], prim["rot"][0], prim["rot"][1], prim["rot"][2]))
    bm = bmesh.new()
    for i in range(n):
        a = 2 * math.pi * i / n
        block = bmesh.new()
        bmesh.ops.create_cube(block, size=1.0)
        # A block on the tread at angle a around the wheel's axis (local +y), radial along x.
        bmesh.ops.scale(block, vec=(depth * 2, w * 0.78, 2 * math.pi * r / n * 0.55), verts=block.verts)
        rot = Matrix.Rotation(a, 4, "Y")
        bmesh.ops.transform(block, matrix=rot @ Matrix.Translation((r + depth * 0.4, 0, 0)), verts=block.verts)
        tmp = bpy.data.meshes.new("tmp")
        block.to_mesh(tmp)
        block.free()
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    add_detail(objects, f"{part['id']}_tread", bm, "#151515", "rubber", prim["at"], prim["rot"])
    # A hub cap on each side, in the rim colour if there is a second primitive.
    rim = next((p for p in part["primitives"] if p is not prim and p["shape"] == "cylinder" and not p["collide"]), None)
    cap_color = rim["color"] if rim else "#b8bec6"
    for side in (-1, 1):
        hub = build_cylinder(r * 0.28, w * 0.08, 24)
        offset = q @ Vector((0, side * w * 0.52, 0))
        at = [prim["at"][i] + offset[i] for i in range(3)]
        add_detail(objects, f"{part['id']}_hub{side}", hub, cap_color, "plastic", at, prim["rot"])


def screw_details(part, prim, objects):
    """Four screw heads on the top face of a box (motors, servos, drivers)."""
    sx, sy, sz = prim["size"]
    if min(sx, sz) < 0.012:
        return
    r = min(0.0016, min(sx, sz) * 0.06)
    q = Quaternion((prim["rot"][3], prim["rot"][0], prim["rot"][1], prim["rot"][2]))
    for ix in (-1, 1):
        for iz in (-1, 1):
            local = Vector((ix * (sx / 2 - r * 2.2), sy / 2 + r * 0.25, iz * (sz / 2 - r * 2.2)))
            w = q @ local
            at = [prim["at"][i] + w[i] for i in range(3)]
            head = build_cylinder(r, r * 0.6, 16)
            add_detail(objects, f"{part['id']}_screw{ix}{iz}", head, "#9aa0a6", "metal", at, prim["rot"])


def header_details(part, prim, objects):
    """Rows of gold pin headers along both long edges of a board's top face."""
    for side in (1, -1):
        header_row(part, prim, objects, side)


def header_row(part, prim, objects, side):
    sx, sy, sz = prim["size"]
    long_x = sx >= sz
    length = sx if long_x else sz
    if length < 0.02:
        return
    pitch = 0.00254
    n = int((length * 0.8) // pitch)
    q = Quaternion((prim["rot"][3], prim["rot"][0], prim["rot"][1], prim["rot"][2]))
    bm = bmesh.new()
    for i in range(n):
        t = (i - (n - 1) / 2) * pitch
        pin = bmesh.new()
        bmesh.ops.create_cube(pin, size=1.0)
        bmesh.ops.scale(pin, vec=(0.0006, 0.006, 0.0006), verts=pin.verts)
        x, z = (t, side * (sz / 2) * 0.82) if long_x else (side * (sx / 2) * 0.82, t)
        bmesh.ops.translate(pin, vec=(x, 0, z), verts=pin.verts)
        tmp = bpy.data.meshes.new("tmp")
        pin.to_mesh(tmp)
        pin.free()
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    # bmesh builders are in Blender axes; our offsets were written in three.js axes (y up).
    local = q @ Vector((0, sy / 2 + 0.003, 0))
    at = [prim["at"][i] + local[i] for i in range(3)]
    add_detail(objects, f"{part['id']}_pins{side}", bm, "#d4a72c", "brass", at, prim["rot"])
    # A black plastic strip under the pins.
    strip = build_box(*((length * 0.8, 0.0025, 0.0025) if long_x else (0.0025, 0.0025, length * 0.8)))
    off = (
        Vector((0, sy / 2 + 0.00125, side * (sz / 2) * 0.82))
        if long_x
        else Vector((side * (sx / 2) * 0.82, sy / 2 + 0.00125, 0))
    )
    w = q @ off
    at2 = [prim["at"][i] + w[i] for i in range(3)]
    add_detail(objects, f"{part['id']}_header{side}", strip, "#1a1a1a", "plastic", at2, prim["rot"])


def bell_fins(part, prim, objects):
    """Cooling slots on a brushless motor bell: thin dark ribs around the top."""
    r, h = prim["radius"], prim["height"]
    if r < 0.008:
        return
    for i in range(12):
        a = 2 * math.pi * i / 12
        rib = build_box(r * 0.5, h * 0.02 + 0.0004, r * 0.08)
        q = Quaternion((prim["rot"][3], prim["rot"][0], prim["rot"][1], prim["rot"][2]))
        spin = Quaternion((0, 1, 0), a)
        local = spin @ Vector((r * 0.55, h / 2 + 0.0003, 0))
        w = q @ local
        at = [prim["at"][i2] + w[i2] for i2 in range(3)]
        rot = q @ spin
        add_detail(objects, f"{part['id']}_fin{i}", rib, "#111111", "plastic", at, (rot.x, rot.y, rot.z, rot.w))


def details(part, objects):
    cat = part["category"]
    prims = part["primitives"]
    main = prims[0] if prims else None
    if not main:
        return
    if part["wheel"] and main["shape"] == "cylinder":
        tyre_details(part, main, objects)
    if cat in ("motor", "servo", "stepper") and main["shape"] == "box":
        screw_details(part, main, objects)
    if cat == "electronics" and main["shape"] == "box" and part["id"].startswith(("board-", "driver-", "module-")):
        header_details(part, main, objects)
    if cat == "propulsion" and part["id"].startswith("motor-") and main["shape"] == "cylinder":
        bell_fins(part, main, objects)


# ---------------------------------------------------------------------------------------------
# Build and export


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _materials.clear()


def union_boxes(objects, prims):
    """Fuses boxes of one material that overlap (a servo body and its flange) into one solid,
    so the bevel rounds the outer edges and the seam between them disappears."""
    groups = {}
    for obj, prim in zip(objects, prims):
        if prim["shape"] == "box":
            groups.setdefault(obj.data.materials[0].name, []).append(obj)
    out = list(objects)
    for members in groups.values():
        if len(members) < 2:
            continue
        base = members[0]
        for other in members[1:]:
            mod = base.modifiers.new("union", "BOOLEAN")
            mod.operation = "UNION"
            mod.solver = "EXACT"
            mod.object = other
            with bpy.context.temp_override(object=base, active_object=base):
                bpy.ops.object.modifier_apply(modifier=mod.name)
            bpy.data.objects.remove(other)
            out.remove(other)
    return out


def build_part(part):
    recipe = recipes.RECIPES.get(part["id"])
    if recipe:
        kit = recipes.Kit(sys.modules[__name__], part)
        recipe(kit, part)
        return kit.objects
    objects, prims = [], []
    for i, prim in enumerate(part["primitives"]):
        obj = build_primitive(prim, f"{part['id']}_{i}")
        obj.data.materials.append(material(prim["color"], finish_of(part, prim)))
        place(obj, prim["at"], prim["rot"])
        objects.append(obj)
        prims.append(prim)
    fused = set(union_boxes(objects, prims))
    finished = []
    for obj, prim in zip(objects, prims):
        if obj not in fused:
            continue
        if bevel(obj, prim):
            # A bevel with hardened normals shades itself: flat faces flat, rounded edges round.
            for poly in obj.data.polygons:
                poly.use_smooth = True
        else:
            smooth(obj)
        finished.append(obj)
    details(part, finished)
    return finished


def export(objects, path):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_extras=False,
        # Draco cuts the set from 3.3 MB to 1.2 MB; the web app decodes it with three's decoder,
        # served from /draco/ (see tools/blender/README.md).
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=7,
    )


def render_preview(objects, path):
    """A quick Eevee render of one part, for checking the look without opening the browser."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items.keys() else "BLENDER_EEVEE"
    scene.render.resolution_x = scene.render.resolution_y = 512
    # Standard shows the colours the web app will show; Blender's default AgX desaturates them.
    scene.view_settings.view_transform = "Standard"
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.08, 0.08, 0.09, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
    scene.world = world
    # Fit a camera to the part's bounding box.
    lo = Vector((math.inf,) * 3)
    hi = Vector((-math.inf,) * 3)
    for o in objects:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
    centre, size = (lo + hi) / 2, max((hi - lo).length, 0.01)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    cam.data.lens = 50
    cam.data.clip_start = size * 0.01
    cam.data.clip_end = size * 100
    cam.location = centre + Vector((1.1, -1.4, 0.9)) * size * 1.3
    cam.rotation_euler = (centre - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    for loc, energy in (((2, -2, 3), 400), ((-3, 1, 2), 150)):
        lamp = bpy.data.objects.new("l", bpy.data.lights.new("l", "AREA"))
        lamp.data.energy = energy * size * size * 4
        lamp.data.size = size * 2
        lamp.location = centre + Vector(loc) * size
        lamp.rotation_euler = (centre - lamp.location).to_track_quat("-Z", "Y").to_euler()
        # Eevee's shadow maps are too coarse for millimetre parts (dark acne); the web app
        # lights the models itself, so the preview only needs to show shape and material.
        lamp.data.use_shadow = False
        scene.collection.objects.link(lamp)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    a = args()
    data = json.load(open(a.parts))
    only = {s for s in a.only.split(",") if s}
    os.makedirs(a.out, exist_ok=True)
    built = 0
    for part in data["parts"]:
        if only and part["id"] not in only:
            continue
        if not part["primitives"]:
            continue
        reset()
        objects = build_part(part)
        export(objects, os.path.join(a.out, f"{part['id']}.glb"))
        if a.render:
            os.makedirs(a.render, exist_ok=True)
            render_preview(objects, os.path.join(a.render, f"{part['id']}.png"))
        built += 1
    print(f"BUILT {built} models into {a.out}")


# Blender runs a --python script as __main__; circuit.py imports this file for its helpers.
if __name__ == "__main__":
    main()
