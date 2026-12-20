"""Checks every generated part model against the catalog it was built from.

    blender --background --factory-startup --python tools/blender/check.py -- \
        --parts tools/blender/build/parts.json --models apps/web/public/models/parts

For each part: a <id>.glb exists, it loads, and its bounding box (in three.js axes, as the web
app sees it) covers the catalog primitives' bounding box within a few millimetres. A model
that is smaller or offset would no longer match the physics collider, so it fails. Visual
details may stick out a little (tyre treads, pins), which the tolerance allows.
Exits non-zero on any failure.
"""

import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

# Blender (z up) -> three.js (y up), the inverse of generate.py's TO_BLENDER.
TO_THREE = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))


def args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--parts", required=True)
    p.add_argument("--models", required=True)
    return p.parse_args(argv)


def corners(prim):
    """Corners of a primitive's local bounding box, in three.js axes."""
    s = prim["shape"]
    if s == "box":
        hx, hy, hz = (v / 2 for v in prim["size"])
    elif s in ("cylinder", "cone"):
        hx = hz = prim["radius"]
        hy = prim["height"] / 2
    elif s == "capsule":
        hx = hz = prim["radius"]
        hy = prim["height"] / 2 + prim["radius"]
    elif s == "sphere":
        hx = hy = hz = prim["radius"]
    elif s == "torus":
        hx = hz = prim["radius"] + prim["tube"]
        hy = prim["tube"]
    else:
        xs = [p[0] for p in prim["points"]]
        zs = [p[1] for p in prim["points"]]
        h = prim["height"] / 2
        return [Vector((x, y, z)) for x in (min(xs), max(xs)) for y in (-h, h) for z in (min(zs), max(zs))]
    return [Vector((x, y, z)) for x in (-hx, hx) for y in (-hy, hy) for z in (-hz, hz)]


def surface_points(prim):
    """Points on a round primitive's surface, so a rotated capsule or cylinder gets its real
    extent rather than the corners of its (larger) local bounding box."""
    s = prim["shape"]
    r = prim.get("radius", 0)
    if s in ("cylinder", "cone", "capsule"):
        h = prim["height"] / 2
        ring = [Vector((r * math.cos(a), 0, r * math.sin(a))) for a in (i * math.pi / 32 for i in range(64))]
        if s == "capsule":
            # Each end is a hemisphere of radius r around y = ±h.
            sphere = [
                Vector((r * math.cos(a) * math.cos(b), r * math.sin(b), r * math.sin(a) * math.cos(b)))
                for a in (i * math.pi / 16 for i in range(32))
                for b in (j * math.pi / 16 - math.pi / 2 for j in range(17))
            ]
            return [p + Vector((0, y, 0)) for p in sphere for y in (-h, h)]
        top = 0.0 if s == "cone" else 1.0
        return [p + Vector((0, -h, 0)) for p in ring] + [p * top + Vector((0, h, 0)) for p in ring]
    if s == "sphere":
        return [Vector((r * math.cos(a) * math.cos(b), r * math.sin(b), r * math.sin(a) * math.cos(b)))
                for a in (i * math.pi / 16 for i in range(32)) for b in (j * math.pi / 16 - math.pi / 2 for j in range(17))]
    return corners(prim)


def expected_bounds(part):
    lo = Vector((math.inf,) * 3)
    hi = Vector((-math.inf,) * 3)
    for prim in part["primitives"]:
        q = Quaternion((prim["rot"][3], prim["rot"][0], prim["rot"][1], prim["rot"][2]))
        for c in surface_points(prim):
            p = q @ c + Vector(prim["at"])
            lo = Vector(map(min, lo, p))
            hi = Vector(map(max, hi, p))
    return lo, hi


def model_bounds(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    lo = Vector((math.inf,) * 3)
    hi = Vector((-math.inf,) * 3)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for o in meshes:
        m = TO_THREE @ o.matrix_world
        for v in o.data.vertices:
            p = m @ v.co
            lo = Vector(map(min, lo, p))
            hi = Vector(map(max, hi, p))
    return lo, hi, len(meshes)


def main():
    a = args()
    parts = json.load(open(a.parts))["parts"]
    failures = []
    for part in parts:
        if not part["primitives"]:
            continue
        path = os.path.join(a.models, f"{part['id']}.glb")
        if not os.path.exists(path):
            failures.append(f"{part['id']}: no model")
            continue
        lo, hi, n = model_bounds(path)
        if n == 0:
            failures.append(f"{part['id']}: model has no meshes")
            continue
        elo, ehi = expected_bounds(part)
        # The bevel may round a corner inwards by its width; details may add up to a few mm.
        size = (ehi - elo).length
        inner = 0.0016
        # Pin headers stand 6 mm proud of a board (as on real boards); other details stay close.
        outer = max(0.0065 if part["category"] == "electronics" else 0.004, 0.06 * size)
        for i, axis in enumerate("xyz"):
            if lo[i] > elo[i] + inner or hi[i] < ehi[i] - inner:
                failures.append(f"{part['id']}: {axis} [{lo[i]:.4f}, {hi[i]:.4f}] smaller than [{elo[i]:.4f}, {ehi[i]:.4f}]")
            if lo[i] < elo[i] - outer or hi[i] > ehi[i] + outer:
                failures.append(f"{part['id']}: {axis} [{lo[i]:.4f}, {hi[i]:.4f}] larger than [{elo[i]:.4f}, {ehi[i]:.4f}]")
    print(f"CHECKED {len(parts)} parts, {len(failures)} failures")
    for f in failures:
        print("FAIL", f)
    sys.exit(1 if failures else 0)


main()
