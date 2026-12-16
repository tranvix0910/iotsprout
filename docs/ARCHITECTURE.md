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
   For RP2040 boards it returns `bin` instead: the raw flash image, base64-encoded, which
   `PicoRunner` loads at 0x10000000. ESP32 boards return `flash`, run in the esp32-sim service
   (see below). `/api/compile` hands any of these to the browser as `hex`, the firmware.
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

## Boards

The board selector in the playground sets `Project.board`; `/api/compile` maps the board part to
its compiler board, and `useSimulation` picks the simulator from `board.sim`. In-browser boards
run in the Worker through `createRunner(board, firmware)` (`sim-core/src/runtime/boards.ts`).

| Board                  | Compiler board                       | Part type             | Simulator (sim id)              |
| ---------------------- | ------------------------------------ | --------------------- | ------------------------------- |
| Arduino Uno            | `arduino:avr:uno`                    | `arduino-uno`         | `AvrRunner` (`uno`)             |
| Arduino Nano           | `arduino:avr:nano`                   | `arduino-nano`        | `AvrRunner` + `NANO` (`nano`)   |
| Arduino Mega           | `arduino:avr:mega`                   | `arduino-mega`        | `AvrRunner` + `MEGA` (`mega`)   |
| Arduino Leonardo       | `arduino:avr:leonardo`               | `arduino-leonardo`    | `AvrRunner` + `LEONARDO`        |
| Arduino Micro          | `arduino:avr:micro`                  | no part (engine only) | `AvrRunner` + `MICRO`           |
| Arduino Pro Mini 5 V   | `arduino:avr:pro:cpu=16MHzatmega328` | no part (engine only) | `AvrRunner` + `PRO_MINI`        |
| Franzininho (ATtiny85) | `ATTinyCore:avr:attinyx5:...`        | `franzininho`         | `Attiny85Runner` (`attiny85`)   |
| Raspberry Pi Pico      | `rp2040:rp2040:rpipico`              | no part (engine only) | `PicoRunner` (`pico`)           |
| Raspberry Pi Pico W    | `rp2040:rp2040:rpipicow`             | no part (engine only) | `PicoRunner`, no WiFi (`picow`) |
| Nano RP2040 Connect    | `rp2040:rp2040:arduino_nano_connect` | `nano-rp2040-connect` | `PicoRunner` (`nanoconnect`)    |
| ESP32 DevKit V1        | `esp32:esp32:esp32`                  | `esp32-devkit-v1`     | esp32-sim service (QEMU)        |
| ESP32-S3, ESP32-C3     | `esp32:esp32:esp32s3`, `esp32c3`     | no part               | esp32-sim service (QEMU)        |

Board parts in `packages/circuit` carry a `board` field (sim id, logic voltage, sim-pin mapping,
supply pins, pins tied together on the board, the on-board LED), so the resolver and checks work
for any board without naming one. @wokwi/elements 1.9.2 has drawings only for the Uno, Nano,
Mega, Nano RP2040 Connect, Franzininho and ESP32 DevKit V1. The Leonardo keeps the Uno R3
header, so it uses the Uno drawing; the other boards run in sim-core but have no part.

- The Mega's ATmega2560 is modelled from its datasheet: ports A–L, Timers 0–5 (16-bit Timers 3–5
  with a C channel), USART0–3 for `Serial`–`Serial3`, and ADC8–ADC15 through MUX5.
- The Leonardo and Micro's ATmega32U4 (`LEONARDO` in `avr/boards.ts`, from avr-libc iom32u4.h):
  ports B–F, Timers 0, 1 and 3 (Timer 4, the 10-bit PWM on pins 6 and 13, is not emulated),
  USART1 as `Serial1`, ADC0–ADC13 with MUX5 in ADCSRB bit 5. `Serial` is the chip's USB port:
  `avr/usb.ts` models the USB device controller with a host that configures the device and opens
  the CDC port, so `while (!Serial)` returns and Serial reads and writes work.
- The ATtiny85 (`avr/attiny85.ts`): ATTinyCore's `Serial` is a software UART (TX on PB0, RX on
  PB1 with the analog comparator interrupt). The runner decodes TX edges and drives RX bits at
  9600 baud, the rate the browser assumes.
- The Pico emulator cannot use the real RP2040 boot ROM (its float library may only be used on
  RP2040 chips), so `sim-core/src/rp2040/bootrom.ts` provides the ROM's lookup tables with
  JavaScript implementations of the functions Arduino-Pico calls. Only core 0 runs. The Pico W
  core reads VSYS on GP29 at boot to tell a Pico W from a Pico; the runner reports a Pico's
  reading, so `LED_BUILTIN` drives GP25. There is no CYW43 radio: `WiFi.begin()` never connects.
  rp2040js 1.4.3 emulates only the RP2040, so the Pico 2 (RP2350) is not supported.

### ESP32 (`services/esp32-sim`)

ESP32 sketches compile in a separate image (`services/compiler/Dockerfile.esp32`, arduino-esp32
3.3.13) to a merged flash image. They run in Espressif's QEMU fork (GPL-2.0), the official
release binary, unmodified, as a separate program in its own container. The FastAPI service
talks to it only over unix sockets: UART0 is `Serial`, UART1 carries pin events, QMP pauses and
resumes. QEMU's ESP32 GPIO model does not expose pin levels to the host, so the compiler links a
harness (`services/compiler/app/shims/iotsprout_sim.cpp`) that replaces the Arduino pin
functions and reports levels, PWM and tones on UART1, and reads inputs and analog values from it.
Only the Arduino API is seen: code that writes GPIO registers directly, or uses ESP-IDF drivers,
is invisible to the canvas. WiFi is not emulated (`-nic none`).

The browser opens a WebSocket to the service (`ESP32_SIM_URL`, handed out by `GET /api/esp32`).
`Esp32Client` in sim-core has the same event shape as `SimulatorClient`. Each session is one
QEMU with CPU, memory, file-size and open-file rlimits, a wall-clock limit
(`SESSION_TIMEOUT_S`), an idle limit, and the service caps concurrent sessions (`MAX_SESSIONS`).
The container runs read-only, with no capabilities and on an internal network with no route out.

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
