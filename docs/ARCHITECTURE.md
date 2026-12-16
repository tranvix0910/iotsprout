# IoTSprout architecture

```
Browser
 ├─ apps/web (Next.js)              course pages, lesson player, circuit canvas, code editor
 │   ├─ packages/sim-core           runs firmware: AVR (.hex) with avr8js, Pico (.bin) with rp2040js
 │   └─ packages/circuit            project format, parts, netlist, resolver, warnings
 └─ HTTP ─► services/compiler       POST /compile { code, board } → { ok, hex | bin, log }

Later phases
 ├─ PostgreSQL                      users, projects, progress (Phase 6)
 └─ MQTT broker                     IoT lessons (Phase 10)
```

## Running a sketch

1. The learner writes code in the editor.
2. The web app sends the code to `POST /compile`.
3. The compiler runs `arduino-cli compile` in a container with no network and returns Intel HEX.
4. `loadHex()` turns the HEX into a flash image and `AvrRunner` executes it.
   For the Raspberry Pi Pico (`rp2040:rp2040:rpipico`) it returns `bin` instead: the raw flash
   image, base64-encoded, which `PicoRunner` loads at 0x10000000.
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
  turns them into `BoardState`, `resolveWithModels()` gives part states (relays switch their
  contacts), and input changes (buttons, knobs) go back to the worker. Servo angle comes from
  the pulse width, buzzer pitch from the toggle period (played with Web Audio).
- Device models: on Run, `modelBindings(project)` traces each model part's pins to the board
  and is sent with the firmware. The worker's `SimulationHost` attaches each with sim-core
  `attachModel`, posts each device's `view()` (LCD characters, OLED and TFT pixels, NeoPixel
  colours, 7-segment digits, stepper angles) about 10 times a second, and routes canvas inputs
  (`{ type: "input", part, name, value }`: keypad keys, remote codes, sensor sliders) to the
  device's `input()`, which ignores names and values it does not accept. Pins a device drives
  are off limits to the page's circuit glue. `PartView.tsx` maps views onto the elements.
- `Palette.tsx`: every placeable part grouped by `group`, with a search box (combobox): words
  match label, type, group and `keywords`; arrow keys, Home/End and Enter place a part.

## Boards

| Board                       | Compiler board                                | Part type             | Engine     |
| --------------------------- | --------------------------------------------- | --------------------- | ---------- |
| Arduino Uno                 | `arduino:avr:uno`                             | `arduino-uno`         | `uno`      |
| Arduino Nano                | `arduino:avr:nano`                            | `arduino-nano`        | `nano`     |
| Arduino Mega                | `arduino:avr:mega`                            | `arduino-mega`        | `mega`     |
| Arduino Nano RP2040 Connect | `rp2040:rp2040:arduino_nano_connect`          | `nano-rp2040-connect` | `rp2040`   |
| Franzininho (ATtiny85)      | `ATTinyCore:avr:attinyx5:chip=85,clock=16pll` | `franzininho`         | `attiny85` |
| Raspberry Pi Pico           | `rp2040:rp2040:rpipico`                       | none yet              | `rp2040`   |

`Project.board` is one of the board part types. Board parts in `packages/circuit` carry a
`board` field (id, FQBN, sim-core engine, sim-pin mapping, supply pins, pins tied together on
the board), so the resolver, checks, compile proxy and run loop work for any board without
naming one. The browser sends the board id; `/api/compile` maps it to the FQBN. sim-core's
`createEngine` (`runtime/engines.ts`) puts AvrRunner, PicoRunner and Attiny85Runner behind one
pin API: on the RP2040 "Dn" is GPIO n and "A0"–"A3" GPIO 26–29; on the ATtiny85 "Dn" is PBn.
Device models run on the AVR boards; on the RP2040 and ATtiny85 only the resolver's parts do.
The Mega's ATmega2560 is modelled from its datasheet: ports A–L, Timers 0–5 (16-bit Timers 3–5
with a C channel), USART0–3 for `Serial`–`Serial3`, and ADC8–ADC15 through MUX5.

The Pico emulator cannot use the real RP2040 boot ROM (its float library may only be used on
RP2040 chips), so `sim-core/src/rp2040/bootrom.ts` provides the ROM's lookup tables with
JavaScript implementations of the functions Arduino-Pico calls. Only core 0 runs.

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
