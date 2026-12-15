# IoTSprout architecture

```
Browser
 ├─ apps/web (Next.js)              course pages, lesson player, circuit canvas, code editor
 │   └─ packages/sim-core           runs firmware (.hex) with avr8js, reports pin changes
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
5. `onPinChange` updates the parts on the canvas (LED, buzzer, ...).

## Module boundaries

- `sim-core` has no React or DOM dependency and is fully testable in Node.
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
