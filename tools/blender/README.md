# Robot part models (Blender)

`generate.py` turns every part in the `packages/robot` catalog into a styled `.glb` model for the 3D sandbox. It uses the same primitives (box, cylinder, cone, sphere, capsule, torus, extrude) as the physics colliders and adds only visual detail: bevels, materials, tyre tread, screw heads, header pins and motor fins. Physics never reads these files, so they cannot change a simulation.

## Rebuild

Needs Blender 4.2 or newer (tested with 5.3). Set `BLENDER` if it is not at the default macOS path.

```bash
pnpm --filter @iotsprout/robot models:build
```

This runs three steps:

1. `models:export` writes the catalog to `tools/blender/build/parts.json` (not committed).
2. `generate.py` writes one Draco-compressed GLB per part to `apps/web/public/models/parts/`.
3. `check.py` loads every GLB and fails if a model is missing or its size drifts from the catalog shape.

Rebuild after any change to a part's primitives in `packages/robot/src/catalog/`, and commit the GLBs.

## One part, with a preview render

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python tools/blender/generate.py -- --parts tools/blender/build/parts.json --out /tmp/models --only servo-sg90 --render /tmp/previews
```

## Adding detail

Materials are chosen in `finish_of()` and detail is added per part category in `details()`. Keep detail inside the part's catalog box, or `check.py` will fail.
