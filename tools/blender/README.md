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

Every one of the 195 parts has a recipe. `recipes.py` draws the most visible 78 from scratch ( wheels with tread and spoked rims, mecanum rollers, tracks, TT and JGA25 gear motors, servos, NEMA17, brushless motors, twisted propellers, Uno, Nano, Pico, ESP32 and L298N boards, battery packs, chassis plates, multirotor frames, sensors, knuckles and coil-overs), and `recipes_more.py` the other 117 (arms, grippers, linear axes, aircraft, boats, drone rigs and the remaining sensors). Add a function `r_<name>(k, part)` there and register the part id in `RECIPES`; the `Kit` passed in has helpers for boxes, cylinders, tubes, tyres, blades, pin headers and chips.

Parts without a recipe use the styled catalog primitives: materials come from `finish_of()` and small details from `details()` in `generate.py`.

Keep every model inside its part's catalog box (within a few millimetres), or `check.py` will fail.

## Circuit parts

`circuit.py` builds a model for each of the 179 parts in the Circuit tab (`packages/circuit`), for its 3D view. A model keeps its part's canvas footprint and pin positions at 1 px = 0.25 mm, so it sits exactly where the 2D drawing does and wires meet its legs. LEDs, segments and bar graphs carry `glow*` materials that the web app lights; servo horns, knobs and dials are named objects it turns. It also paints a resistor's `band0`-`band2` for its value and writes on `readout` screens (the meters and the power supply). Everything else is merged by material, one draw call each. `pcb.py` adds the printed markings and the board detail: traces, pin names, mounting holes and small parts, placed only where the board is empty.

```bash
pnpm --filter @iotsprout/circuit models:build
```
