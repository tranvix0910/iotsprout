# IoTSprout architecture

```
Browser
 ├─ apps/web (Next.js)              course pages, lesson player, circuit canvas, code editor
 │   ├─ packages/sim-core           runs firmware (.hex) with avr8js in a Web Worker
 │   └─ packages/circuit            project format, parts, netlist, resolver, warnings
 └─ HTTP ─► services/compiler       POST /compile { code, board } → { ok, hex, log }

Later phases
 ├─ PostgreSQL                      users, projects, progress (Phase 6)
 └─ MQTT broker                     IoT lessons (Phase 10)
```

## Running a sketch

1. The learner writes code in the editor.
2. The web app sends the code to `POST /compile`.
3. The compiler runs `arduino-cli compile` in a container with no network and returns Intel HEX.
4. `loadHex()` turns the HEX into a flash image and `AvrRunner` executes it.
5. On each pin change, `resolve()` from `packages/circuit` turns the board's outputs into part
   states (LED lit, buzzer on) for the canvas, and feeds button levels and analog voltages back
   to the simulator.

## Circuit canvas (`apps/web/src/features/canvas`)

- `store.ts`: a zustand store holding the `Project` from `packages/circuit`, the selection, and
  undo/redo history (capped at 200 steps; one drag is one step).
- `Canvas.tsx`: pan, zoom and grid; parts drawn by `PartView.tsx` with `@wokwi/elements` web
  components at the sizes in `packages/circuit/src/parts`; wires drawn in SVG from pin positions
  in `geometry.ts`, so a wire always ends on the drawn pin.
- `live.ts` + `useSimulation.ts`: the worker posts pin batches and pin modes; `PinTracker`
  turns them into `BoardState`, `resolve()` gives part states, and input changes (buttons,
  knobs) go back to the worker. Servo angle comes from the pulse width, buzzer pitch from the
  toggle period (played with Web Audio).

## Module boundaries

- `sim-core` has no React or DOM dependency and is fully testable in Node.
- `circuit` has no simulator dependency; it is a pure function of the project and pin levels.
- `compiler` is stateless; every request body is untrusted input.
- `web` is the only module that knows about UI.

## Key decisions

| Decision      | Choice                               | Reason                                   |
| ------------- | ------------------------------------ | ---------------------------------------- |
| CPU emulation | avr8js, rp2040js (MIT)               | Cycle-accurate, permissive license       |
| Part graphics | @wokwi/elements (MIT)                | Ready-made SVG web components            |
| Circuit model | Rule-based digital nets, not SPICE   | Enough for beginner lessons, far simpler |
| Compiler      | arduino-cli in an isolated container | Official toolchain, real compiler errors |
| Web backend   | Next.js route handlers + PostgreSQL  | One deployable instead of a separate API |
| Lessons       | MDX files in the repo                | Versioned, reviewable, no CMS to run     |
