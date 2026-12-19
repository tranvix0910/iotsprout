# IoTSprout implementation plan

## How to read this file

Every task has a GitHub issue (linked after its title). The issue is where work is tracked;
this file keeps the full plan in one place.

Each task has:

- **Files**: where the work goes.
- **Depends on**: tasks that must be done first.
- **Done when**: a check anyone (or an agent) can run to prove the task is finished.
- **Size**: S ≤ half a day, M ≈ 1–2 days, L ≈ 3–5 days, for one developer.
- `[review]`: a person must check the result (UI, security, accuracy). An automated loop must stop here.

Rules that apply to every task:

1. `pnpm lint && pnpm typecheck && pnpm test` and the compiler checks pass before a task is marked done.
2. New logic ships with tests. A task without an automated check must be marked `[review]`.
3. Never copy code from any AGPL/GPL project. Read only official docs of the libraries in use.
4. One task per commit, message `T<id>: <summary>`.

## Milestones

| Milestone              | Phases | What a user can do                                          | Estimate    |
| ---------------------- | ------ | ----------------------------------------------------------- | ----------- |
| M1 Playground          | 0–5    | Build an Uno circuit, write code, run it, see Serial output | 6–8 weeks   |
| M2 Learning platform   | 6–8    | Sign up, follow step-by-step lessons, save progress         | 5–7 weeks   |
| M3 Launch              | 9      | Use the public site at iotsprout.com                        | 2–3 weeks   |
| M4 IoT and more boards | 10–11  | Pico boards, MQTT projects, live dashboards                 | 6–8 weeks   |
| M6 Robotics and 3D     | 15     | Design, wire, program and grade robots in a 3D sandbox      | 24–32 weeks |

---

## Phase 0: Repository skeleton

- [x] **T0.1 Monorepo skeleton** ([#2](https://github.com/tranvix0910/iotsprout/issues/2))
  - Files: root config, `apps/web`, `packages/sim-core`, `services/compiler`, `.github/workflows/ci.yml`
  - Done when: lint, typecheck, test and build pass locally. Size: M

- [x] **T0.2 Push to GitHub and get CI green** ([#3](https://github.com/tranvix0910/iotsprout/issues/3))
  - Files: none (repository settings)
  - Depends on: T0.1
  - Done when: a GitHub repo exists, both CI jobs pass on `main`, branch protection requires CI. Size: S

- [x] **T0.3 Shared TypeScript and ESLint config** ([#4](https://github.com/tranvix0910/iotsprout/issues/4))
  - Files: `packages/config/` (`tsconfig.base.json`, `eslint.config.mjs`), used by `apps/web` and `packages/*`
  - Depends on: T0.1
  - Done when: `sim-core` runs real ESLint (not just `tsc`) and all packages extend the base tsconfig. Size: S

- [x] **T0.4 Prettier and pre-commit hook** ([#5](https://github.com/tranvix0910/iotsprout/issues/5))
  - Files: `.prettierrc`, `lefthook.yml` (or husky + lint-staged)
  - Done when: committing a badly formatted file is blocked; CI runs `prettier --check`. Size: S

- [x] **T0.5 License check in CI** ([#6](https://github.com/tranvix0910/iotsprout/issues/6))
  - Files: `.github/workflows/ci.yml`, `scripts/check-licenses.mjs`
  - Done when: CI fails if any production dependency is licensed GPL, AGPL, LGPL or SSPL. Size: S
  - Result: the check is an allow-list (MIT, MIT-0, Apache-2.0, BSD, 0BSD, ISC, BlueOak-1.0.0), so unknown licenses fail too. Exceptions, each with its reason in `scripts/check-licenses.mjs` and `docs/LICENSING.md`: `@img/sharp-libvips-*` (LGPL-3.0, loaded at runtime by sharp for Next.js images), `caniuse-lite` (CC-BY-4.0), `lightningcss` (MPL-2.0, build time) and `sentry` (FSL-1.1-Apache-2.0, build time).

---

## Phase 1: Compiler service

- [x] **T1.1 [review] Real compile in Docker** ([#7](https://github.com/tranvix0910/iotsprout/issues/7))
  - Files: `services/compiler/Dockerfile`, `docker-compose.yml`. Size: M
  - Result: arduino-cli 1.6.0 with `arduino:avr` 1.8.8. Blink compiles in about 0.4 s (922 bytes). A syntax error returns `ok: false` with the GCC message and line number. The compiler sits only on an internal network; a socat gateway publishes it on `127.0.0.1:8010`. Verified from inside the container: no outbound connections, read-only root filesystem, non-root user, all capabilities dropped.
  - Follow-up: the person reviewing should rerun `docker compose up --build` on their own machine; it was verified here with equivalent `docker run` commands because the Compose plugin is not installed.

- [x] **T1.2 Integration test against real arduino-cli** ([#8](https://github.com/tranvix0910/iotsprout/issues/8))
  - Files: `services/compiler/tests/test_integration.py`, CI job using the Docker image
  - Depends on: T1.1
  - Done when: CI compiles `blink.ino` and a sketch with a syntax error, and asserts the error message names the right line. Size: S
  - Result: `tests/test_integration.py` (Blink, syntax error at line 2:3, one sketch per library, Nano and Mega, cache). CI job `compiler-integration` builds the image, starts it in the same sandbox as production, checks it has no outbound network, then runs the tests.

- [x] **T1.3 Readable compiler errors** ([#9](https://github.com/tranvix0910/iotsprout/issues/9))
  - Files: `services/compiler/app/errors.py`
  - Done when: the response includes `errors: [{line, column, message}]` parsed from GCC output; tested with 3 sample error logs. Size: S
  - Result: `errors: [{file, line, column, severity, message}]`; notes are dropped and `fatal error` is reported as `error`. Tested with undeclared identifier, missing semicolon plus warning, and missing header.

- [x] **T1.4 Compile cache** ([#10](https://github.com/tranvix0910/iotsprout/issues/10))
  - Files: `services/compiler/app/cache.py`
  - Done when: an identical `(code, board, core version)` request returns from cache in under 50 ms; the cache is size-capped (LRU). Size: S
  - Result: key is SHA-256 of (arduino-cli version + installed cores, board, code). Measured on the real container: 380 ms compile, 2 ms cache hit. Timeouts are not cached. Default 500 entries (`CACHE_ENTRIES`).

- [x] **T1.5 Rate limit and concurrency cap** ([#11](https://github.com/tranvix0910/iotsprout/issues/11))
  - Files: `services/compiler/app/limits.py`
  - Done when: more than 10 requests a minute from one client returns 429; no more than N compiles run at once (others queue or get 503). Size: S
  - Result: 10 compiles per client per minute (sliding window), cache hits do not count. 2 compiles at once; others wait up to 10 s, then 503. Verified on the real container: 10 × 200, then 429. Note: behind the socat gateway every request has the gateway's IP, so the limit is effectively global until a proxy sets `X-Forwarded-For` and `TRUST_PROXY_HEADER` is enabled (T9.5).

- [x] **T1.6 Library allow-list** ([#12](https://github.com/tranvix0910/iotsprout/issues/12))
  - Files: `services/compiler/Dockerfile`, `services/compiler/libraries.txt`
  - Done when: common libraries (Servo, LiquidCrystal_I2C, DHT sensor library, Adafruit NeoPixel, Adafruit SSD1306) are pre-installed at build time, and a test sketch using each one compiles. Size: S
  - Result: pinned in `libraries.txt`; dependencies BusIO, GFX and Unified Sensor come in automatically. Image is 221 MB.
  - License note: Servo (LGPL-2.1) and Adafruit NeoPixel (LGPL-3.0) are linked into the learner's firmware, not into IoTSprout's code, so the npm license check does not apply. LiquidCrystal I2C publishes no license file. Review both before launch (T9.8).

---

## Phase 2: AVR simulation engine (`packages/sim-core`)

- [x] **T2.1 AvrRunner core** ([#13](https://github.com/tranvix0910/iotsprout/issues/13)): ports B/C/D, Timer0, `onPinChange`, HEX loader. Size: M

- [x] **T2.2 Arduino pin map** ([#14](https://github.com/tranvix0910/iotsprout/issues/14))
  - Files: `src/avr/pins.ts`
  - Done when: `pinOf("D13")` returns `{port: "B", bit: 5}` for all of D0–D13 and A0–A5, and `onArduinoPin("D13", fn)` works; table-driven test. Size: S
  - Result: `pinOf`, `arduinoPinAt`, `adcChannelOf` in `src/avr/pins.ts`; `onArduinoPin`, `readPin`, `setPin`, `releasePin` on AvrRunner.

- [x] **T2.3 Real firmware fixtures** ([#15](https://github.com/tranvix0910/iotsprout/issues/15))
  - Files: `test/fixtures/*.ino` and the matching compiled `*.hex` (from T1.1), `scripts/build-fixtures.sh`
  - Depends on: T1.1
  - Done when: fixtures exist for blink, button, serial-hello, analog-read, pwm-fade, servo, tone. Size: S
  - Result: 11 sketches in `test/fixtures/` (blink, button, serial_hello, serial_echo, analog_read, pwm_levels, servo, tone, i2c_write, spi_transfer, busy_loop), compiled by `scripts/build-fixtures.sh` through the compiler service.

- [x] **T2.4 Serial (USART) output and input** ([#16](https://github.com/tranvix0910/iotsprout/issues/16))
  - Files: `src/avr/serial.ts`
  - Depends on: T2.3
  - Done when: running `serial-hello.hex` emits `"Hello, IoTSprout!\n"` through `onSerial`; `writeSerial("x")` is read back by an echo sketch. Size: S
  - Result: `onSerial`, `writeSerial` (paced at the sketch's baud rate).

- [x] **T2.5 Digital input** ([#17](https://github.com/tranvix0910/iotsprout/issues/17))
  - Files: `src/avr/AvrRunner.ts`
  - Done when: `setPin("D2", high)` is seen by `digitalRead` in `button.hex`, and `INPUT_PULLUP` reads high when nothing is connected. Size: S
  - Result: avr8js leaves floating pins LOW, so AvrRunner applies the internal pull-up to any pin not driven from outside.

- [x] **T2.6 Timer1 and Timer2** ([#18](https://github.com/tranvix0910/iotsprout/issues/18))
  - Done when: `pwm-fade.hex` produces a changing duty cycle on D9; `servo.hex` produces a 50 Hz pulse of 1–2 ms on D9; `tone.hex` produces the requested frequency ±1% on D8. Size: M
  - Result: Servo: 50 Hz, 1.47 ms pulse for `write(90)`. Tone: 440 Hz within 1%.

- [x] **T2.7 ADC (analogRead)** ([#19](https://github.com/tranvix0910/iotsprout/issues/19))
  - Files: `src/avr/adc.ts`
  - Done when: `setAnalog("A0", 2.5)` makes `analog-read.hex` print `512 ± 2` over Serial. Size: S
  - Result: `setAnalog(pin, volts)`; result delivered after the real conversion time. 0, 1.1, 2.5, 5 V and a changing input tested.

- [x] **T2.8 PWM duty-cycle meter** ([#20](https://github.com/tranvix0910/iotsprout/issues/20))
  - Files: `src/avr/pwm.ts`
  - Done when: `getDuty("D9")` matches the `analogWrite` value ±1% for 0, 64, 128, 255. Size: S
  - Result: `measureDuty`, `getDuty`, `resetDuty`. Within 1% for 0, 64, 128, 255 on D9 (Timer1), D3 (Timer2) and D6 (Timer0).

- [x] **T2.9 Real-time scheduler** ([#21](https://github.com/tranvix0910/iotsprout/issues/21))
  - Files: `src/runtime/Scheduler.ts`
  - Done when: simulated time tracks wall-clock time within 5% in a browser, the tab stays responsive (under 16 ms of work per frame), and `pause`, `resume`, `reset` work. Size: M
  - Result: `src/runtime/Scheduler.ts`: 1 ms slices, 12 ms work budget per frame, 50 ms catch-up cap, reports `speed`.

- [x] **T2.10 Run in a Web Worker** ([#22](https://github.com/tranvix0910/iotsprout/issues/22))
  - Files: `src/runtime/worker.ts`, `src/runtime/SimulatorClient.ts`
  - Depends on: T2.9
  - Done when: the CPU runs off the main thread, pin and serial events arrive over `postMessage`, and a CPU-heavy sketch does not freeze the UI. Size: M
  - Result: `SimulatorClient` (page) ↔ `worker.ts` ↔ `SimulationHost`. Measured in Chrome over 2 s: Blink and a never-sleeping busy loop both ran at speed 1.00, the page kept 60 fps with no frame gap over 9 ms.

- [x] **T2.11 I2C bus and device interface** ([#23](https://github.com/tranvix0910/iotsprout/issues/23))
  - Files: `src/avr/i2c.ts`, `src/devices/I2CDevice.ts`
  - Done when: a fake I2C device sees the address and bytes written by a `Wire.h` sketch. Size: M
  - Result: `addI2CDevice(address, {connect, write, read, stop})`; unknown addresses are NACKed. Tested with `Wire` write and `requestFrom`.

- [x] **T2.12 SPI bus** ([#24](https://github.com/tranvix0910/iotsprout/issues/24))
  - Files: `src/avr/spi.ts`
  - Done when: bytes sent with `SPI.transfer` reach a test device in order. Size: S
  - Result: `setSPIDevice(byte => reply)`. Tested with three `SPI.transfer` calls.

---

## Phase 3: Circuit model (`packages/circuit`, new package)

- [x] **T3.1 Circuit data model and schema** ([#25](https://github.com/tranvix0910/iotsprout/issues/25))
  - Files: `packages/circuit/src/schema.ts` (zod)
  - Done when: a project (`board`, `parts[]`, `wires[]`, `code`) round-trips through JSON with schema validation; versioned format with `version: 1`. Size: S
  - Result: `Project` (zod) with `parseProject`/`serializeProject`; rejects other versions, bad rotations, duplicate part ids and wires to missing parts.

- [x] **T3.2 Part definitions** ([#26](https://github.com/tranvix0910/iotsprout/issues/26))
  - Files: `packages/circuit/src/parts/*.ts`
  - Done when: Uno, LED, resistor, push button, potentiometer, buzzer, servo, RGB LED, slide switch and photoresistor each declare their pins (name, type, position). Size: M
  - Result: All ten parts, with pin positions and sizes measured in Chrome from `@wokwi/elements` 1.9.2. Each part declares its electrical behaviour (link, diode, divider, load).

- [x] **T3.3 Netlist builder** ([#27](https://github.com/tranvix0910/iotsprout/issues/27))
  - Files: `packages/circuit/src/netlist.ts`
  - Depends on: T3.1
  - Done when: wires are merged into nets with union-find; tests cover chains, branches and unconnected pins. Size: S
  - Result: Union-find in `netlist.ts`; the Uno's three GND pins are joined internally.

- [x] **T3.4 Digital signal resolver** ([#28](https://github.com/tranvix0910/iotsprout/issues/28))
  - Files: `packages/circuit/src/resolve.ts`
  - Depends on: T3.3, T2.5
  - Done when: an LED lights only when its anode net is driven HIGH and its cathode reaches GND (directly or through a resistor); a button connects two nets while pressed. Size: M
  - Result: Also covers RGB LEDs, slide switches, external pull-downs, buzzers and servos. End-to-end test: real Blink firmware lights the LED about half the time; a pressed button turns on the LED in the button sketch.

- [x] **T3.5 Circuit validation warnings** ([#29](https://github.com/tranvix0910/iotsprout/issues/29))
  - Files: `packages/circuit/src/checks.ts`
  - Done when: it warns about an LED without a resistor, a pin driven HIGH shorted to GND, and a part with no ground; each has a test. Size: S
  - Result: Warnings say which part and how to fix it. Parts not wired yet produce no warnings.

- [x] **T3.6 [review] Analog approximation** ([#30](https://github.com/tranvix0910/iotsprout/issues/30))
  - Done when: potentiometer and photoresistor voltage dividers produce the expected `analogRead` value ±2%; documented as a simplification, not full SPICE. Size: M
  - Result: Ideal dividers, documented in `packages/circuit/README.md`. Potentiometer at 0–1023 and photoresistor at 10/100/1000 lux within 2%; the potentiometer value reaches `analogRead` in the real firmware. Photoresistor uses a typical GL5528 curve, not a calibrated one; a person should check it feels right in the UI.

---

## Phase 4: Circuit canvas (`apps/web`)

- [x] **T4.1 Canvas: pan, zoom, grid** ([#31](https://github.com/tranvix0910/iotsprout/issues/31))
  - Files: `apps/web/src/features/canvas/Canvas.tsx`
  - Done when: mouse wheel zooms around the cursor, drag pans, the grid scales; a Playwright test covers it. Size: M
  - Result: `Canvas.tsx` pans by dragging the grid, zooms with the wheel around the cursor (25–400 %, plus buttons and +/−/0 keys), and the two-level grid scales with the zoom. Playwright `e2e/canvas.spec.ts` checks the point under the cursor stays fixed, the grid size changes and panning moves parts by the drag distance; `geometry.test.ts` unit-tests `zoomAt`.

- [x] **T4.2 Render parts with @wokwi/elements** ([#32](https://github.com/tranvix0910/iotsprout/issues/32))
  - Files: `apps/web/src/features/canvas/PartView.tsx`
  - Depends on: T3.2
  - Done when: every part from T3.2 renders and its pin positions line up with the drawing (checked visually). Size: M
  - Result: `PartView.tsx` draws all 10 parts with @wokwi/elements 1.9.2 at the sizes in `packages/circuit/src/parts`. Checked in the browser: every pin marker was compared with the element's own `pinInfo` for all parts, at 0° and 90°, max offset 0.46 px. The Uno's extra element pins (IOREF, RESET, second A4/A5) are not in the circuit model and get no marker.

- [x] **T4.3 Parts palette and drag-to-place** ([#33](https://github.com/tranvix0910/iotsprout/issues/33))
  - Done when: dragging a part from the sidebar places it on the grid; parts can be moved, rotated (R) and deleted (Delete). Size: M
  - Result: `Palette.tsx` sidebar; dragging a part onto the canvas places it snapped to the 10 px grid (Enter/click also adds one). Parts move by dragging (snapped), rotate with R and delete with Delete/Backspace; the board cannot be deleted. Covered by Playwright `canvas.spec.ts`.

- [x] **T4.4 Wiring** ([#34](https://github.com/tranvix0910/iotsprout/issues/34))
  - Done when: clicking pin to pin creates a wire, wires bend at corners, a wire can be selected, recolored and deleted, and the circuit model updates. Size: L
  - Result: clicking a pin starts a wire (dashed preview follows the cursor), clicks on the grid add bend points, clicking a second pin finishes it; wires are drawn with right-angle corners (`orthogonal()` in `geometry.ts`). Wires can be selected (click or Tab), recolored and deleted in the properties panel or with Delete, and `checkCircuit()` warnings update from the new wiring. Unit tests in `store.test.ts`/`geometry.test.ts`, browser test in `canvas.spec.ts`.

- [x] **T4.5 Undo and redo** ([#35](https://github.com/tranvix0910/iotsprout/issues/35))
  - Done when: Ctrl/Cmd+Z and Shift+Z work for place, move, rotate, delete and wire actions; unit-tested store. Size: S
  - Result: zustand store `store.ts` with undo/redo history (200 steps, one drag = one step, prop edits on the same field merge). Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z (or Ctrl+Y) redoes for place, move, rotate, delete and wire actions. `store.test.ts` covers each action; `canvas.spec.ts` checks the keys in the browser.

- [x] **T4.6 Part properties panel** ([#36](https://github.com/tranvix0910/iotsprout/issues/36))
  - Done when: selecting a part shows its editable props (resistor value, LED color); changes are saved in the project. Size: S
  - Result: `PropertiesPanel.tsx` shows the selected part's props (resistor value, LED and button color, potentiometer position, photoresistor light, slide switch position) and the selected wire's color. Changes go through the store into the project and can be undone. Browser test in `canvas.spec.ts`, unit test in `store.test.ts`.

- [x] **T4.7 Live part state while running** ([#37](https://github.com/tranvix0910/iotsprout/issues/37))
  - Depends on: T3.4, T2.10
  - Done when: during a run, LEDs light, servos rotate and buzzers sound from simulator events; buttons and potentiometers on the canvas drive inputs. Size: M
  - Result: `useSimulation.ts` runs firmware in sim-core's Web Worker; the worker now also reports pin modes and the simulated time (sim-core `pinModes()`, `modes` message, tested). `live.ts` turns pin batches into `resolve()` input: LEDs light, the servo angle follows the pulse width, the buzzer sounds at the toggle frequency (Web Audio), and canvas buttons, knobs and switches drive the board inputs. `checkCircuit()` warnings show next to the canvas. `/playground` has built-in Blink, Button, Servo, Buzzer and Potentiometer examples using sim-core fixture HEX files. `live.test.ts` runs the real fixtures through `SimulationHost`; `canvas.spec.ts` checks each example in the browser; also checked by hand in a production build.

- [x] **T4.8 [review] Canvas accessibility and touch** ([#38](https://github.com/tranvix0910/iotsprout/issues/38))
  - Done when: parts can be selected and moved with the keyboard, and pan/zoom works on a tablet. Size: M
  - Result: the canvas, parts and wires are keyboard focusable (Tab), focus selects, arrows move a part by one grid step (Shift: 5), R rotates, Delete removes, Esc cancels a wire, +/−/0 zoom; instructions are in an `aria-describedby` hint. Touch: one finger pans or drags a part, two fingers pinch-zoom. Playwright runs `e2e/touch.spec.ts` on a Galaxy Tab S9 profile (touch events through CDP) and the keyboard test in `canvas.spec.ts`. Not tested on a physical tablet.

---

## Phase 5: Editor and run loop

- [x] **T5.1 Code editor** ([#39](https://github.com/tranvix0910/iotsprout/issues/39))
  - Files: `apps/web/src/features/editor/CodeEditor.tsx`
  - Done when: Monaco with Arduino C++ highlighting and an Arduino API autocomplete list loads lazily (not in the first page bundle). Size: S
  - Result: `CodeEditor.tsx` loads Monaco (`@monaco-editor/react` + local `monaco-editor`, no CDN) with a dynamic import, so it is a separate ~3 MB chunk that is not in /playground's first-load chunks (checked in the build output). An `arduino` language reuses the C++ grammar and highlights Arduino functions, constants and types; autocomplete lists the core API, with `Serial.` members after `Serial.` and parameter snippets. Tests: `editor.test.ts`.

- [x] **T5.2 Run and stop** ([#40](https://github.com/tranvix0910/iotsprout/issues/40))
  - Depends on: T1.1, T2.10, T5.1
  - Done when: Run compiles, loads and starts the simulation; Stop resets it; the button shows compiling/running/error states. Size: M
  - Result: Run posts the sketch to `/api/compile`, a route handler that validates `{ code, board }` (JSON only, code a string of 64 KB at most, board one of the project board ids, mapped to its FQBN on the server) and forwards it to the server-side `COMPILER_URL`, or `ESP32_COMPILER_URL` for ESP32 boards (503 when unset, 502/429/503 passed on with a learner-facing message). The HEX then loads into the canvas simulator. The status shows Compiling…, Loading…, Running, Compile failed or Error; Stop cancels a compile or resets the run. Tests: `editor.test.ts` (proxy) and `e2e/playground.spec.ts`.

- [x] **T5.3 Inline compiler errors** ([#41](https://github.com/tranvix0910/iotsprout/issues/41))
  - Depends on: T1.3
  - Done when: errors appear as red squiggles on the right line in the editor and in a problems list. Size: S
  - Result: `errors[]` from the compiler become Monaco markers (red squiggles under the word at the reported line and column; only `sketch.ino` lines) and a Problems tab; clicking a problem moves the cursor there; editing clears stale squiggles. Tests: `editor.test.ts`, `e2e/playground.spec.ts`.

- [x] **T5.4 Serial monitor** ([#42](https://github.com/tranvix0910/iotsprout/issues/42))
  - Depends on: T2.4
  - Done when: output streams live, auto-scrolls, can be cleared, and the user can send input; handles 10,000 lines without lag. Size: S
  - Result: `SerialMonitor.tsx` streams output into a virtualised list (only visible rows render; 20,000-line cap), auto-scrolls while at the bottom, has Clear, and sends input with a chosen line ending while running. `serial.test.ts` covers chunked/CRLF lines and a 10,000-line append; `e2e/playground.spec.ts` covers streaming, send/echo and clear.

- [x] **T5.5 Serial plotter** ([#43](https://github.com/tranvix0910/iotsprout/issues/43))
  - Done when: lines of comma-separated numbers are drawn as live line charts. Size: M
  - Result: `SerialPlotter.tsx` draws comma, space or tab separated numbers (optionally `name:value`) as live line charts on a canvas, one colour per series, with a 500-sample window, auto range and a hover readout. Tests: `serial.test.ts`, `e2e/playground.spec.ts`.

- [x] **T5.6 [review] Playground page end to end** ([#44](https://github.com/tranvix0910/iotsprout/issues/44))
  - Files: `apps/web/src/app/playground/page.tsx`
  - Done when: a new visitor can place an Uno, an LED and a resistor, write Blink, press Run, and see the LED blink; a Playwright test covers this flow. Size: S
  - Result: `e2e/playground.spec.ts` (needs `COMPILER_URL`; the `playground-run-loop` CI job runs it against the sandboxed compiler): starting from an empty board, the test drags in a resistor and an LED, wires pin 13 to GND through them, types Blink, presses Run and sees the LED turn on and off. It also covers compile errors and the serial tools. Fixed on the way: the wiring hint banner was blocking clicks on pins underneath it.

- [x] **T5.7 Starter examples** ([#45](https://github.com/tranvix0910/iotsprout/issues/45))
  - Done when: 8 examples (Blink, Button, Fade, Serial, Potentiometer, Servo, Buzzer melody, Traffic light) load from a menu and run correctly. Size: M
  - Result: `features/examples/examples.ts` has 8 examples (Blink, Button, Fade, Serial, Potentiometer, Servo, Buzzer melody, Traffic light), each a circuit Project with code, loaded from the Example menu. `examples.test.ts` checks each is a valid Project with no circuit warnings; `examples.compile.test.ts` compiles each with the real compiler and runs it in the simulator, checking its behaviour (blink timing, button, PWM duty, serial echo, analog value, servo sweep, melody notes, light order).

**Milestone M1 reached here.**

---

## Phase 6: Accounts and projects

- [x] **T6.1 Database and ORM** ([#46](https://github.com/tranvix0910/iotsprout/issues/46))
  - Files: `apps/web/src/db/schema.ts` (Drizzle), `docker-compose.yml` (PostgreSQL), migrations
  - Done when: `pnpm db:migrate` creates the schema locally and in CI; tables `users`, `projects`, `progress`, `submissions`. Size: S
  - Result: Drizzle ORM + PostgreSQL. `apps/web/src/db/schema.ts` has `users` (with `role`: learner/teacher/admin, default learner), `projects`, `progress`, `submissions` and the Auth.js `accounts`, `sessions`, `verification_tokens`; SQL migrations in `apps/web/drizzle/`. `pnpm db:migrate` applies them; the `database` CI job runs it on a Postgres service container and checks the migrations match the schema. `docker-compose.yml` has a `postgres` service; setup in `docs/SETUP.md`.

- [ ] **T6.2 [review] Authentication** ([#47](https://github.com/tranvix0910/iotsprout/issues/47))
  - Files: `apps/web/src/auth.ts` (Auth.js)
  - Done when: sign-in with GitHub, Google and email magic link works; sessions are httpOnly cookies; protected routes redirect to sign-in. Size: M
  - Status: Auth.js (next-auth v5) in `apps/web/src/auth.ts` with database sessions (httpOnly, SameSite=Lax cookie). GitHub and Google turn on from `AUTH_GITHUB_*` / `AUTH_GOOGLE_*`; email links go through a pluggable transport (`features/auth/mail.ts`: SMTP via `EMAIL_SERVER`, or the server log and an outbox file outside production), 10-minute links, 3 per address per 10 minutes. With nothing set the app builds and runs and `/signin` lists what is not configured. `/projects` redirects signed-out visitors to `/signin`. Browser tests sign in by email and check the cookie flags. Left: GitHub and Google sign-in are wired but were not tried against real OAuth apps; the owner needs to register them (steps in `docs/SETUP.md`) and confirm a sign-in with each.

- [x] **T6.3 Save and load projects** ([#48](https://github.com/tranvix0910/iotsprout/issues/48))
  - Depends on: T3.1, T6.1
  - Done when: signed-in users can save, rename, list and delete projects; a user can never read another user's private project (tested). Size: M
  - Result: `/api/projects` (GET list, POST create), `/api/projects/[id]` (GET, PATCH, DELETE); every query filters by owner in SQL, and someone else's private project answers 404 like a missing one. Bodies are strict zod objects using the circuit `Project` schema plus known part types, 512 KB at most; writes are limited to 30 per user per minute. Playground Save and name field, `/projects` page with open, rename and delete. `handlers.db.test.ts` proves another user or a signed-out visitor cannot read, update, share, fork or delete a private project.

- [x] **T6.4 Autosave and offline draft** ([#49](https://github.com/tranvix0910/iotsprout/issues/49))
  - Done when: unsaved work survives a page reload (localStorage) and syncs on the next save. Size: S
  - Result: the playground writes a draft (name, circuit and code) to localStorage 400 ms after each change, per project; on reload it restores the draft and says so, and the next Save sends it and clears the draft. Offline loads fall back to the draft. Tested in `draft.test.ts` and the accounts browser test.

- [x] **T6.5 Share and fork** ([#50](https://github.com/tranvix0910/iotsprout/issues/50))
  - Done when: a project can be made public with a link; anyone can open it read-only and fork it into their account. Size: M
  - Result: "Public link" toggle and "Copy link" (`/playground?project=<id>`). Anyone, signed in or not, can open a public project read-only; signed-in users can Fork it (`POST /api/projects/[id]/fork`) into a private copy with `forked_from` set. Tested in the route tests and the browser test.

- [x] **T6.6 Import and export** ([#51](https://github.com/tranvix0910/iotsprout/issues/51))
  - Done when: a project downloads as a `.sprout.json` file and imports back with schema validation. Size: S
  - Result: Export downloads `<name>.sprout.json`; Import validates it with the same schema as the API and lists each problem, or opens it as an unsaved project. Works without an account. Round trip of every example in `validate.test.ts`, and in the browser test.

---

## Phase 7: Lessons and courses

- [x] **T7.1 Content model** ([#52](https://github.com/tranvix0910/iotsprout/issues/52))
  - Files: `content/courses/<course>/<lesson>.mdx`, `apps/web/src/content/loader.ts`
  - Done when: courses, modules, lessons and steps are read from MDX with frontmatter validated by zod; a broken file fails the build. Size: M
  - Result: the site reads the format-neutral layout from PR #102 (`content/courses/<course>/course.json` plus `<NN-lesson>/lesson.md`, start/solution/checkpoints JSON) through `packages/content`'s zod-validated loaders instead of MDX; `apps/web/src/features/lessons/catalog.ts` adds lesson ids and splits each step's hint. Markdown is rendered with react-markdown + remark-gfm, raw HTML skipped and unsafe URLs dropped (`Markdown.test.ts`). A broken file fails `next build` (checked by hand with a bad `order:`) and `catalog.test.ts` proves broken frontmatter, sections, projects, JSON and lesson lists throw.

- [x] **T7.2 Course catalog and course page** ([#53](https://github.com/tranvix0910/iotsprout/issues/53))
  - Done when: `/courses` lists courses with level and duration; `/courses/[slug]` shows modules and lessons; pages are statically rendered. Size: M
  - Result: `/courses` lists each course with level, lesson count and duration; `/courses/[course]` shows its lessons in order with steps and minutes. Both, and every lesson page, are prerendered from `generateStaticParams` (partial prerender: only the account menu and progress stream in). The content has one course of ten lessons and no modules, so the course page lists lessons directly.

- [x] **T7.3 Lesson player** ([#54](https://github.com/tranvix0910/iotsprout/issues/54))
  - Done when: steps on the left, playground on the right, Next/Back between steps, and each step can load a starting project. Size: L
  - Result: `/courses/[course]/[lesson]` puts the intro, goals, part list and one step at a time on the left and the full playground (canvas, editor, Run, serial) on the right, with step dots, Next/Back and `?step=N` links. The playground was split into a reusable `Workbench` for this. The lesson opens its `start.json`, and the learner's work is kept as a per-lesson draft in the browser, so it survives step changes and reloads; "Load the starting project" resets it. Every step of a lesson shares the start project, as the content defines. Per-step checks wait for Phase 8.

- [x] **T7.4 MDX components** ([#55](https://github.com/tranvix0910/iotsprout/issues/55))
  - Done when: `<Simulator project="..."/>`, `<Code/>`, `<Callout/>`, `<Quiz/>`, `<PartList/>` and `<WiringImage/>` work inside lessons. Size: M
  - Result: the content stays Markdown (no MDX, so lessons cannot run code). Code blocks, tables and blockquote callouts render from Markdown; the part list comes from `parts`; the quiz is the interactive `<Quiz/>`. Two embeds cover the rest, documented in `content/courses/README.md`: a ` ```simulator ` block naming a lesson project (`start`, `solution`, `variants/<name>`) renders an inline simulator that runs its precompiled `.hex`, and `![alt](images/<name>.svg)` renders a wiring image from the lesson's `images/` folder (svg/png/jpg/webp, 300 kB max, served as a data: URL). `packages/content` resolves both and fails the build on a missing project, stale firmware, a path outside `images/` or a remote URL; raw HTML stays off. Blink uses both. Tests: `index.test.ts` (resolution and rejections), `Markdown.test.ts` (rendering), and the browser test runs the inline example and sees its LED blink.

- [x] **T7.5 Progress tracking** ([#56](https://github.com/tranvix0910/iotsprout/issues/56))
  - Depends on: T6.1, T7.3
  - Done when: finished steps are saved; course pages show percent complete; "continue where you left off" works. Size: S
  - Result: Next marks a step done (Finish on the last step). Signed in, progress goes to the `progress` table (new `steps` and `current_step` columns, migration `0001_lesson_progress.sql`) through `GET/PUT /api/progress`, which validates the body, the lesson id and step numbers against the content and only ever adds finished steps; signed out it goes to localStorage and moves into the account at the next sign-in. Course pages show percent complete and a "Continue" link to the last step, or the next unfinished lesson. Tested in `progress.test.ts`, `handlers.test.ts` (with a real PostgreSQL) and `e2e/lessons.spec.ts` (signed out and signed in).

- [x] **T7.6 Hints and solutions** ([#57](https://github.com/tranvix0910/iotsprout/issues/57))
  - Done when: each step can reveal a hint and then a full solution that loads into the playground. Size: S
  - Result: each step hides its `**Hint:**` paragraph behind "Show a hint"; after it, "Load the solution" replaces the playground with the lesson's `solution.json` (after a confirm). The browser test loads the solution and, with the compiler, runs it and sees the LED blink.

---

## Phase 8: Checkpoints and auto-grading

- [x] **T8.1 Checkpoint rule format** ([#58](https://github.com/tranvix0910/iotsprout/issues/58))
  - Files: `packages/circuit/src/checkpoints.ts`
  - Done when: rules such as `serialContains`, `pinToggles {pin, minTimes, withinMs}`, `partConnected {part, pin, toNet}` and `pinStateAfter` are defined in lesson frontmatter and validated. Size: S
  - Result: the rules are zod schemas in `packages/circuit/src/checkpoints.ts` (`serialContains`, `pinToggles`, `pinPeriod`, `sequence`, `partConnected`, `pinStateAfter`, `partState`, `mqttPublishes`, `mqttSubscribes`). They live in each lesson's `checkpoints.json` and `steps/<N>.json` next to `lesson.md` instead of the frontmatter, and `@iotsprout/content` validates every file when it loads a course. Tests: `checkpoints.test.ts`.
  - Timing tolerance (track grading-ui): added `pinPeriod {pin, minMs, maxMs, cycles}` and `sequence {fromMs?, steps: [{name?, parts?, pins? high|low|toggling, minMs?, maxMs?}]}`, which accept a range of timings instead of sampling fixed moments. Blink, Digital output, Fade, Buzzer melody and Traffic light now use them, and new `expect: "pass"` variants prove other valid timings pass: Blink 250/1000 ms, a 100 ms running light, Arduino's own Fade example (single loop, `delay(30)`), a faster melody, and 2 s yellow / 4 s red. Every wrong variant still fails with a reason. The lesson texts no longer ask learners to keep exact numbers.

- [x] **T8.2 Checkpoint runner** ([#59](https://github.com/tranvix0910/iotsprout/issues/59))
  - Depends on: T8.1, T2.10
  - Done when: a headless run of the learner's project evaluates the rules and returns pass/fail with a reason; tested against correct and incorrect solutions. Size: M
  - Result: `packages/grader` (`grade(project, hex, checkpoints)`) runs the project headless in simulated time, at most `MAX_RUN_MS`, and returns each rule's pass or fail with a reason; it is deterministic. The lesson page runs it in a worker (T8.3). Tests: `grade.test.ts` against correct and wrong firmware (wrong pin, no `pinMode`, LED on the wrong pin, too slow, no pull-up), and `packages/content/src/courses.test.ts`, where every lesson's solution passes, its start project fails and each variant gets its expected result.

- [x] **T8.3 Checkpoint UI** ([#60](https://github.com/tranvix0910/iotsprout/issues/60))
  - Done when: a "Check my work" button runs the checks, shows what passed and what failed, and unlocks the next step on success. Size: S
  - Result: each step with `steps/<N>.json`, and the last step with the lesson's `checkpoints.json`, shows "Check my work" (`features/lessons/CheckPanel.tsx`). It compiles the sketch through `/api/compile` only when a rule needs the sketch running (wiring checks need no compiler) and grades in a fresh Web Worker (`grade.worker.ts`) with `@iotsprout/grader`, ended after 60 s. A worker, not a server route: grading is the same simulator the learner already runs in the browser, it costs the server nothing, and its result only unlocks steps, which the learner could do anyway by loading the solution; the certificate is decided on the server from saved progress. The checklist marks each rule ✓ or ✗ with the grader's reason; passing marks the step done, unlocks Next and later steps (step dots stay locked until then), and on the last step completes the lesson. Tests: `check.test.ts`, `player.test.ts`, and browser tests for the wiring check without a compiler and for the full compile-and-grade path with the real compiler.

- [x] **T8.4 Quiz grading** ([#61](https://github.com/tranvix0910/iotsprout/issues/61))
  - Done when: single and multiple choice quizzes are scored and the result is stored with progress. Size: S
  - Result: `answer` in lesson.md is an index (single choice) or a list of indexes (multiple choice: tick exactly those, then "Check answer"); Fade has a multiple-choice question. When every question is answered the score is saved with the lesson's progress: in the browser when signed out, and in the account (`progress.quiz_right`/`quiz_total`, migration 0003) when signed in, where the server scores the submitted answers itself and keeps the best score. Signed-out scores move into the account at sign-in. Tests: `quizScore.test.ts`, `progress.test.ts`, the database route tests and the browser test.

- [x] **T8.5 Course completion certificate** ([#62](https://github.com/tranvix0910/iotsprout/issues/62))
  - Done when: finishing every step of a course produces a shareable certificate page with a unique ID. Size: S
  - Result: at 100% the course page offers "Get my certificate" with the name to print. `POST /api/certificates` checks the account's saved progress for every step of every lesson, then issues one certificate per user and course (`certificates` table, random UUID id; asking again returns the same one). `/certificates/<id>` is public and shows the name, course, date and id, with "Copy link"; unknown or malformed ids are not found. Needs accounts (DATABASE_URL); signed-out learners are asked to sign in. Tests: `certificates/handlers.test.ts` (validation and database) and a browser test that finishes the course, claims the certificate and opens it from a signed-out browser.

**Milestone M2 reached here.**

---

## Phase 9: Launch

- [x] **T9.1 Landing page** ([#63](https://github.com/tranvix0910/iotsprout/issues/63))
  - Done when: hero, live mini demo, course list and call to action; Lighthouse performance ≥ 90 on mobile. Size: M
  - Result: `apps/web/src/app/page.tsx`. The mini demo runs the traffic-light lesson's compiled solution on the real Uno simulator in a worker (`features/landing/MiniDemo.tsx`), started after the load event and paused off screen; the button lets people cross and a logic trace shows pins 12, 11, 10. Lighthouse 12 mobile on `next start`: performance 98 (FCP 0.8 s, LCP 2.5 s, TBT 10 ms, CLS 0), accessibility, best practices and SEO 100. Browser test `e2e/landing.spec.ts`.

- [x] **T9.2 First course content: "Arduino Basics" (10 lessons)** ([#64](https://github.com/tranvix0910/iotsprout/issues/64))
  - Lessons: Blink, Digital output, Push button, Fade with PWM, Serial monitor, Potentiometer, Light sensor, Buzzer melody, Servo, Final project traffic light.
  - Done when: every lesson has steps, a starting project, a checkpoint and a solution, and passes its own checkpoint test in CI. Size: L (content-heavy)
  - Result: `content/courses/arduino-basics/01-blink` to `10-traffic-light`, each with `lesson.md` (steps), `start.json`, `solution.json`, `checkpoints.json` and wrong and right `variants`. CI checks them twice: `courses.test.ts` grades the committed HEX files, and the `compiler-integration` job compiles every solution with the real compiler and grades the result.

- [x] **T9.3 SEO and social** ([#65](https://github.com/tranvix0910/iotsprout/issues/65))
  - Done when: per-page titles and descriptions, sitemap, robots.txt and Open Graph images exist. Size: S
  - Result: every page has a title, description and canonical link; `/sitemap.xml` lists home, playground, courses, lessons and legal pages; `/robots.txt` (everything disallowed on previews, `DEPLOY_ENV=preview`); generated Open Graph images for the site, each course and each lesson (`features/site/ogImage.tsx`). `SITE_URL` sets the origin.

- [x] **T9.4 Analytics and error tracking** ([#66](https://github.com/tranvix0910/iotsprout/issues/66))
  - Done when: privacy-friendly analytics (e.g. Plausible) and Sentry are on for web and compiler. Size: S
  - Result: Plausible when `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` is set; Sentry for the server (`SENTRY_DSN`, `instrumentation.ts`) and browser (`NEXT_PUBLIC_SENTRY_DSN`, loaded after the page is interactive). Compiler failures are reported by `/api/compile`, because the sandboxed compiler has no network. Reports are scrubbed of cookies, headers, bodies and user data. With nothing set, no SDK or script loads. The CSP allows the two origins only when configured. Docs: `docs/SETUP.md`.

- [ ] **T9.5 [review] Infrastructure** ([#67](https://github.com/tranvix0910/iotsprout/issues/67))
  - Done when: the web app runs on Vercel or a container host; the compiler runs on a container service with autoscaling and no outbound network; PostgreSQL is managed with daily backups; `iotsprout.com` serves over HTTPS. Size: M
  - Status: everything that needs no account is done. Production Dockerfiles for web (standalone Next.js plus the migration runner), compiler, esp32-sim and mqtt; `deploy/compose.yml` (one VM, Caddy with automatic HTTPS, sandboxed compiler and QEMU), `deploy/terraform` (DigitalOcean droplet, firewall, reserved IP, managed PostgreSQL 17 with daily backups, database firewall). Target and trade-offs (no autoscaling at launch) in `docs/DEPLOY.md`. Verified locally end to end with the built images; Terraform validates and plans 10 resources. Needs the owner: a DigitalOcean account, `terraform apply`, DNS for the domain.

- [ ] **T9.6 Deploy pipeline** ([#68](https://github.com/tranvix0910/iotsprout/issues/68))
  - Done when: every pull request gets a preview deployment, merging to `main` deploys production, and migrations run before the new version starts. Size: S
  - Status: built and verified locally, off until the owner turns it on. `.github/workflows/deploy.yml` (push to `main`: build and push the four images to GHCR, then `deploy/release.sh`, which runs migrations before replacing the containers) and `.github/workflows/preview.yml` (`pr-<n>.<PREVIEW_DOMAIN>` per pull request with its own database, removed on close; never for forks). Both skip every job until `DEPLOY_ENABLED` / `PREVIEW_ENABLED` and the environment secrets are set (`docs/DEPLOY.md`, "First setup"). CI job `deploy-config` validates the compose file, Caddyfile, scripts and Terraform.

- [x] **T9.7 [review] Security review** ([#69](https://github.com/tranvix0910/iotsprout/issues/69))
  - Done when: a checklist is completed for the compiler sandbox, auth, project access control, rate limits, security headers (CSP) and secrets handling. Size: M
  - Result: `docs/SECURITY.md`, each item with its evidence (tests, `docker inspect`, no-network checks, a forged `X-Forwarded-For` that does not get around the compile limit, CSP with no violations in the browser). Fixed: `nodemailer`, `dompurify` and `esbuild` advisories (`pnpm audit` and `pip-audit` now clean); the Python services install hash-checked locked versions. Accepted with reasons: `script-src 'unsafe-inline'` (prerendered pages), in-memory web rate limits (one web container). Owner: enable Dependabot alerts.
  - Follow-up review (2026-12-16) of `integration/all-phases`: OAuth needs a verified email ([#123](https://github.com/tranvix0910/iotsprout/pull/123)), `/api/compile` needs JSON and keeps compiler details private, `/api/search` limits project lookups per visitor, and compiler timeouts kill the whole process group, with builds kept out of the shared cache ([#124](https://github.com/tranvix0910/iotsprout/pull/124)). `docs/SECURITY.md` has the details.

- [x] **T9.8 Legal pages** ([#70](https://github.com/tranvix0910/iotsprout/issues/70))
  - Done when: privacy policy, terms of use and third-party license notices (MIT attributions for avr8js, rp2040js, @wokwi/elements) are published. Size: S
  - Result: `/legal/privacy`, `/legal/terms` and `/legal/third-party-notices` render `content/legal/*.md` (`features/legal`), linked from the site footer, with anchors for each license text. The notices file stays current through `pnpm check:notices` in CI.

**Milestone M3 reached here.**

---

## Phase 10: More hardware

- [x] **T10.1 I2C LCD 16x2** ([#71](https://github.com/tranvix0910/iotsprout/issues/71))
  - Depends on: T2.11
  - Done when: `LiquidCrystal_I2C` text appears on the canvas LCD. Size: M
  - Result: the `lcd1602-i2c` part names the `lcd1602-i2c` model; the playground attaches it on Run (on any board's hardware I2C pins) and draws its characters, cursor and backlight on the element. The "LCD (I2C)" starter example compiles with the real compiler and shows its text in `examples.compile.test.ts` and in the browser (`e2e/catalog.spec.ts`).

- [x] **T10.2 SSD1306 OLED** ([#72](https://github.com/tranvix0910/iotsprout/issues/72))
  - Done when: an Adafruit_SSD1306 sketch draws text and shapes on the canvas display. Size: M
  - Result: the `ssd1306` model posts its 128x64 pixels, which `PartView` writes into the element's canvas. The "OLED display" example's circle, rectangle and text are checked in the simulator and as canvas pixels in Playwright.

- [x] **T10.3 DHT22 temperature and humidity sensor** ([#73](https://github.com/tranvix0910/iotsprout/issues/73))
  - Done when: the sensor's values are adjustable on the canvas and read correctly by the DHT library. Size: M
  - Result: temperature and humidity sliders in the properties panel; each change is saved in the project and sent to the running `Dht22`. The DHT library reads 24.0/40.0, then −5.5/87.0 after a change (`examples.compile.test.ts`), and a slider change reaches the running sketch in Playwright.

- [x] **T10.4 NeoPixel (WS2812) strip** ([#74](https://github.com/tranvix0910/iotsprout/issues/74))
  - Done when: colors set by Adafruit_NeoPixel show on the canvas strip. Size: M
  - Result: single NeoPixels, rings and matrices run `Ws2812Strip` and their colours are drawn with the elements' `setPixel` (or r/g/b). The "NeoPixel ring" rainbow is checked in the simulator and as ring colours in the browser.

- [x] **T10.5 HC-SR04 ultrasonic sensor** ([#75](https://github.com/tranvix0910/iotsprout/issues/75))
  - Done when: the distance set on the canvas produces the matching echo pulse width. Size: S
  - Result: a distance slider (2–400 cm) drives the `hc-sr04` model; the worker never lets the circuit glue override ECHO. The "Ultrasonic distance" example prints the slider's distance to within 1 cm, in the simulator and in Playwright.

- [x] **T10.6 Raspberry Pi Pico (RP2040)** ([#76](https://github.com/tranvix0910/iotsprout/issues/76))
  - Files: `packages/sim-core/src/rp2040/`
  - Done when: an Arduino-Pico Blink and Serial sketch runs with rp2040js, and the compiler supports the `rp2040:rp2040:rpipico` board. Size: L
  - Result: `PicoRunner` (PR #103) runs Blink and Serial fixtures; the compiler builds `rp2040:rp2040:rpipico` and now `rp2040:rp2040:arduino_nano_connect`. In the playground the Nano RP2040 Connect is a selectable board: Run compiles for it and the worker runs `PicoRunner`. The "Pico blink (RP2040)" example blinks the built-in and an external LED and prints on Serial, in Vitest and Playwright. Left for later: a part for the bare Raspberry Pi Pico (@wokwi/elements 1.9.2 has no Pico element) and device models on the RP2040.

- [x] **T10.7 Arduino Nano and Mega boards** ([#77](https://github.com/tranvix0910/iotsprout/issues/77))
  - Done when: both boards appear in the palette with correct pin maps and run the starter examples. Size: M
  - Result: a Board picker (Uno, Nano, Mega, Nano RP2040 Connect, Franzininho) swaps the board part in place and keeps the wires its header has; the compile proxy maps the board to its FQBN and the worker runs the matching engine. Blink, Button, Potentiometer and Traffic light compile for the Nano and the Mega and behave as on the Uno (`examples.compile.test.ts`).

---

## Phase 11: IoT cloud

- [ ] **T11.1 [review] MQTT broker** ([#78](https://github.com/tranvix0910/iotsprout/issues/78))
  - Done when: an EMQX or Mosquitto broker runs with TLS; each user gets credentials that only allow their own topic prefix `u/<userId>/#`. Size: M
  - Status: built, waiting for a person's review. `services/mqtt` is an Aedes broker (MIT) instead of EMQX or Mosquitto, over TLS (8883) and WebSocket. It accepts only HS256 tokens from `POST /api/mqtt/token`, signed with `MQTT_AUTH_SECRET`: 1 hour for pages, 30 days with `?for=device`. Publish and subscribe are allowed only under `u/<userId>/`, and client ids are scoped per user. Tests: `broker.test.ts`, `servers.test.ts`, `token.test.ts`, and the `iot-broker` CI job. Known limit: a device token cannot be revoked before it expires (for example when the user is suspended), but it only reaches that user's own topics.

- [x] **T11.2 Simulated network bridge** ([#79](https://github.com/tranvix0910/iotsprout/issues/79))
  - Done when: a simulated sketch can publish and subscribe through a bridge in the web app (simulated WiFi + MQTT API), without real sockets in the emulator. Size: L
  - Result: sketches that include `IoTSproutMQTT.h` get the virtual network module in the simulator Worker; the page carries its calls over MQTT.js on WebSocket to the broker (`MQTT_WS_URL`) with a one-hour token from `POST /api/mqtt/token`, or through an in-page broker (`LoopbackNetwork`) when signed out or no broker is set. The playground has a Network tab (live log, publish form). There is no WiFi API: the library is MQTT only, and the connection is the simulator's. `e2e/iot.spec.ts` switches the LED of a running sketch from the dashboard through the real broker (CI job `iot-broker`).

- [x] **T11.3 Device dashboard** ([#80](https://github.com/tranvix0910/iotsprout/issues/80))
  - Done when: a user can add gauges, charts and switches bound to their topics and see live data over WebSocket. Size: L
  - Result: `/dashboard` with gauge, chart, switch and text widgets bound to topics in the user's space, live over the broker's WebSocket. The layout is validated (zod, 24 widgets, no wildcards) and saved per user (`dashboards` table, `GET`/`PUT /api/dashboard`), or in the browser when signed out. It starts with the smart-garden widgets.

- [x] **T11.4 Real hardware connection guide** ([#81](https://github.com/tranvix0910/iotsprout/issues/81))
  - Done when: a lesson shows how to connect a physical ESP32 to the same broker with the user's credentials. Size: S
  - Result: lesson `iot-with-mqtt/04-real-esp32`. The dashboard's "Connect a real board" panel shows host, port, username and a 30-day token (`?for=device`). The ESP32 sketch (ESP-IDF MQTT client over TLS, with a last will) is in the lesson and in `hardware/esp32_board.ino`; it compiles with the ESP32 core 3.3.13. Not tried on a physical board.

- [x] **T11.5 Second course: "IoT with MQTT" and a capstone project** ([#82](https://github.com/tranvix0910/iotsprout/issues/82))
  - Project: smart garden (soil moisture, pump relay, MQTT, dashboard, alerts).
  - Done when: lessons and the project pass their checkpoints in CI. Size: L
  - Result: `content/courses/iot-with-mqtt`, five lessons in the Arduino Basics layout: Hello MQTT, Publish readings, Remote control, A real ESP32, and the smart-garden project (soil probe, pump relay with hysteresis, auto switch from the dashboard, alert LED and messages). New checkpoint rules `mqttPublishes` and `mqttSubscribes` and MQTT inputs grade them against an in-memory broker; every solution passes and 9 wrong variants fail with the expected reasons in `packages/content` tests.

---

## Phase 12: Platform extras

Milestone M5. Added on 2026-12-16 at the owner's request. Builds on Phase 6 (accounts) and
Phase 7 (lessons).

- [x] **T12.1 Admin: roles and access** ([#90](https://github.com/tranvix0910/iotsprout/issues/90))
  - Users have a role: learner, teacher or admin. The first admins come from the `ADMIN_EMAILS` env var; admins can change other users' roles.
  - Done when: every admin route and server action checks the role on the server; tests prove a learner or teacher gets 403 on each admin route.
  - Result: `users.role` (learner, teacher, admin) plus `ADMIN_EMAILS`, which always wins (`features/auth/roles.ts`) and is synced into the row at sign-in. Admins change roles at `/admin/users/[id]` with a reason. Every admin and teacher API route goes through `allow()` in `features/platform/http.ts`, which reads the role from the database session on each request; `proxy.ts` sends signed-out visitors to sign-in and rewrites to a `forbidden()` page for a real 403. `access.test.ts` proves learners and teachers get 403 on all 7 admin routes (and learners on all 10 teacher routes) before the database is touched; `platform.spec.ts` checks the 403 pages in the browser.

- [x] **T12.2 Admin: user management** ([#91](https://github.com/tranvix0910/iotsprout/issues/91))
  - Admin page to list and search users, see their courses and projects, suspend and unsuspend.
  - Done when: a suspended user cannot sign in, publish or post; their public projects are hidden; every action is in the audit log (T12.3); tested.
  - Result: `/admin/users` (search by email, name or handle, LIKE wildcards escaped) and `/admin/users/[id]` (courses, projects, role, suspend). Suspending deletes the user's sessions, the Auth.js `signIn` callback refuses new ones (`maySignIn`), and public projects, profiles and search results of suspended users are hidden. Role changes, suspensions and unsuspensions are audited in the same transaction. Tested in `admin.db.test.ts` and the browser.

- [x] **T12.3 Admin: moderation and audit log** ([#92](https://github.com/tranvix0910/iotsprout/issues/92))
  - A "Report" button on public projects and profiles with a reason; an admin queue of reports (dismiss, unpublish, delete, suspend owner); a read-only audit log of every admin action (who, what, when, why).
  - Done when: the full report → action flow works in the browser and is covered by a Playwright test; reports are rate-limited per user.
  - Result: a Report button (reason and note) on other users' public projects in the playground and on public profiles; `/admin/reports` with dismiss, unpublish, delete project and suspend owner, each needing a reason and closing every open report on the same target; `/admin/audit` is read-only (who, what, about whom, why, when). Reports are limited to 5 per user per 10 minutes and one open report per target. `platform.spec.ts` runs report → queue → unpublish → audit → suspend in the browser; `admin.db.test.ts` covers every action and the rate limit.

- [x] **T12.4 Admin: learning statistics** ([#93](https://github.com/tranvix0910/iotsprout/issues/93))
  - Dashboard: sign-ups, weekly active learners, completions per course and lesson, the step where learners drop off, checkpoint failure rates. Aggregates only; no per-learner data on this page.
  - Done when: numbers match a seeded test database exactly; the page loads in under 1 s with 100k progress rows (indexed queries).
  - Result: `/admin` shows sign-ups and weekly active learners for 8 weeks, completions per course and lesson, the step most unfinished learners stopped on, and checkpoint failure rates; every query is a GROUP BY and returns no user ids. `stats.db.test.ts` checks exact numbers on a seeded database of its own and that the queries answer in under 1 s with 100k progress rows (indexes `progress_lesson_idx`, `progress_updated_idx`, `submissions_checkpoint_idx`). Checkpoint rows appear once Phase 8 writes `submissions`.

- [x] **T12.5 Classroom: classes and join codes** ([#94](https://github.com/tranvix0910/iotsprout/issues/94))
  - A teacher creates a class and gets a join code and link; learners join while signed in; the teacher can rename, archive, and remove members.
  - Done when: joining with a wrong, expired or archived code fails with a clear message; a teacher only sees their own classes; tested.
  - Result: `/teach` and `/teach/[id]`: create, rename, archive, new code, remove members. Codes are 8 characters from 31 unambiguous ones, valid 30 days, with a `/join?code=` link; learners join while signed in from the link or `/classes`. Wrong, expired and archived codes each get their own message; join attempts are limited to 10 per 10 minutes. Every teacher query names the teacher in its WHERE clause; `classroom.db.test.ts` proves another teacher (and an admin who is not the teacher) gets 404 on every class route.

- [x] **T12.6 Classroom: assignments** ([#95](https://github.com/tranvix0910/iotsprout/issues/95))
  - Teachers assign lessons or a starting project to a class, with an optional due date. Learners see their assignments and due dates on their dashboard.
  - Done when: assignment, submission and late states work end to end in a Playwright test.
  - Result: teachers assign a lesson or a starting project (an exported `.sprout.json`) with an optional due date. Learners see them on their dashboard of classes, `/classes` (linked as "My classes"; `/dashboard` is the IoT device dashboard), with the due date and state (not started, in progress, overdue, submitted, submitted late); a project assignment starts as the learner's own copy and is handed in as a snapshot. A lesson counts as handed in when it is first completed (`progress.completed_at`). `platform.spec.ts` covers assignment, submission and late states end to end.

- [x] **T12.7 Classroom: progress, results and export** ([#96](https://github.com/tranvix0910/iotsprout/issues/96))
  - Teacher view per class: each learner's progress, checkpoint results (pass/fail with the grader's reason), quiz scores and submitted project (read-only, can open in the playground). CSV export of the class results.
  - Done when: a teacher can never see learners outside their classes (tested on every route); CSV escapes values safely (no formula injection).
  - Result: the class page shows each member's steps per lesson, the best quiz score per lesson (scored on the server and stored with progress by T8.4), the latest checkpoint result with the grader's first failing reason, and assignment states with a read-only link to the handed-in project (`/teach/submissions/[id]`, openable in the playground with `?submission=`). `?format=csv` downloads the results: every field quoted, values starting with `= + - @`, tab or CR prefixed with `'`. Teachers see only current members of their own classes on every route (tested).

- [x] **T12.8 Search: lessons, parts, examples and public projects** ([#97](https://github.com/tranvix0910/iotsprout/issues/97))
  - One search across courses, lessons, parts, starter examples and public projects; a results page and a Cmd/Ctrl+K quick search, fully keyboard accessible.
  - Done when: results are relevant for 20 sample queries in a test (e.g. "servo", "button", "lcd", "traffic light"); private projects never appear; search is fast with 10k public projects.
  - Result: one index over courses, lessons, parts and starter examples (built once per process) plus public projects of users who are not suspended (`is_public` in the WHERE clause). `/search` and a Ctrl/Cmd+K combobox dialog (arrow keys, Enter, Escape). `search.test.ts` checks 20 sample queries; `search.db.test.ts` checks private and suspended projects never appear and the search answers in under 300 ms with 10k public projects.

- [x] **T12.9 Search: part palette filter** ([#98](https://github.com/tranvix0910/iotsprout/issues/98))
  - Filter the canvas parts palette by name and group as the learner types (the catalog now has 55 parts).
  - Done when: typing filters instantly, arrow keys and Enter place a part, and a Playwright test covers it.
  - Result: the palette lists every placeable part under its group (Output, Input, Sensors, Displays, Motors, Communication) with a search box: every typed word must match a part's label, type, group or keywords, so the list narrows on each keystroke. The box is a combobox: arrow keys, Home and End move the highlight and Enter places the part; Escape clears. `e2e/catalog.spec.ts` covers filtering and keyboard placement.

- [x] **T12.10 Learner profiles** ([#99](https://github.com/tranvix0910/iotsprout/issues/99))
  - Opt-in public profile at `/u/[handle]`: display name, avatar, completed courses, certificates (Phase 8), public projects. Off by default; each section can be hidden.
  - Done when: a private profile returns 404 to others; a public one shows only what the learner enabled; tested.
  - Result: `/u/[handle]` shows the display name, avatar (initials or the provider picture, allowed in the CSP), completed courses with a link to each certificate (T8.5), and public projects. It is off by default, each section can be hidden in `/settings`, and a private, suspended or missing profile answers a real 404 (set in `proxy.ts`, which rewrites to a route that calls `notFound()` before streaming). Tested in `profile.db.test.ts` and `platform.spec.ts`.

- [x] **T12.11 Account settings, data export and deletion** ([#100](https://github.com/tranvix0910/iotsprout/issues/100))
  - Settings page: handle, display name, avatar, email preferences, profile visibility. Export all my data as JSON, and delete my account (removes projects, progress, class memberships; anonymises audit-log entries).
  - Done when: export contains everything stored about the user and nothing about others; deletion removes it all and is tested against every table.
  - Result: `/settings` for handle, display name, avatar, profile visibility and email preferences; `GET /api/me/export` returns every row about the user (OAuth tokens and session ids left out) and nothing about others; deleting (the email typed back) removes the user's rows from every table through foreign keys and keeps audit entries with the user set to null. `account.db.test.ts` checks the export for leaks, the deletion table by table, and fails when a new table with a user column is not covered.

**Milestone M5 reached here.**

---

## Phase 13: Full catalog

Work that already landed on `integration/all-phases` without a task in this file: a part for
every `@wokwi/elements` 1.9.2 component, sim-core device models for the parts the resolver cannot
express, more boards, and a first ESP32 attempt. T13.6 and T13.7 then brought it into the
playground: every board is selectable, and device models run in the browser on the AVR, RP2040 and ATtiny85 boards.

- [x] **T13.1 Part definitions for every @wokwi/elements component** ([PR #104](https://github.com/tranvix0910/iotsprout/pull/104))
  - Result: 38 new part definitions in `packages/circuit/src/parts/catalog/`; `PARTS` has 55 parts with the boards from T10.7. Every part has a palette `group`, and 27 name a sim-core `model`. Behaviours reuse the resolver's kinds where they fit (segments and LED bars as diodes; DIP switch, keypad, tilt switch and relay contacts as links; joystick, slide pot and NTC as dividers). `parts.test.ts` checks that every 1.9.2 element except the ESP32 DevKit has a part, with unique pins inside its bounds; `catalog.e2e.test.ts` runs firmware for the 7-segment displays, DIP switch, membrane keypad, joystick, slide pot, LED bar, NTC, tilt switch, relay and 6 mm button.

- [x] **T13.2 Device models, batch 1: IR, DS1307, microSD, ATtiny85** ([PR #109](https://github.com/tranvix0910/iotsprout/pull/109))
  - Result: `IrReceiver`/`IrRemote` (NEC frames and repeats), `Ds1307` (BCD registers, CH bit, 12/24 h, SQW, RAM), `MicroSd` + `FatImage` (SDHC in SPI mode over an in-memory FAT16 image), and `Attiny85Runner` for the Franzininho board. SPI devices share the bus. Tested with IRremote, RTClib and SdFat firmware and ATTinyCore sketches (`catalog1.test.ts`, `models1.e2e.test.ts`).

- [x] **T13.3 Device models, batch 2: displays and the rotary encoder** ([PR #105](https://github.com/tranvix0910/iotsprout/pull/105))
  - Result: a shared `Hd44780`; `LcdParallel` (4- and 8-bit), `Lcd2004I2c`, `SevenSegmentMux`, `Ili9341` (write path), the NeoPixel matrix and ring on `Ws2812Strip`, and `RotaryEncoder`. Added the generic glue: sim-core `DEVICE_MODELS`/`attachModel` and circuit `modelBindings`, which traces each model part's pins to board pins through wires, then resistors. Tested with SevSeg, LiquidCrystal, LiquidCrystal I2C, Adafruit ILI9341 and Adafruit NeoPixel firmware.

- [x] **T13.4 Device models, batch 3: motors, relay, PIR, gas, dialer** ([PR #106](https://github.com/tranvix0910/iotsprout/pull/106))
  - Result: `StepperMotor`, `BiaxialStepper`, `RotaryDialer`, `PirSensor`, `AnalogSensorModule`/`GasSensor`, and the circuit-side `relay` model with `resolveWithModels` (relay chains settle). On integration the batch's separate registry was folded into `devices/models.ts`, so every batch goes through `attachModel`. Tested with Stepper and Adafruit NeoPixel firmware (`catalog-models.test.ts`, `models2.e2e.test.ts`).

- [x] **T13.5 Device models, batch 4: sensors** ([PR #108](https://github.com/tranvix0910/iotsprout/pull/108))
  - Result: `FlameSensor`, `SoundSensor`, `HeartBeatSensor`, `Mpu6050` (no FIFO, DMP or INT pin) and `Hx711`. `AvrRunner.setAnalog` accepts a function sampled at each conversion. `analog-sensor-module` is one model: `ppm` selects the MQ-2, `volts` the generic module, otherwise the flame sensor. Tested with Adafruit MPU6050, HX711 and PulseSensor Playground firmware (`sensors.test.ts`, `models4.e2e.test.ts`).

- [x] **T13.6 Boards: Pico, Nano, Mega and the catalog boards** ([PR #103](https://github.com/tranvix0910/iotsprout/pull/103), track esp32-boards)
  - Result: every board part runs in the playground. The Board selector sets `Project.board`; `/api/compile` maps the part to its FQBN (the client never sends one); `useSimulation` runs the firmware in the Worker through sim-core's `createEngine` or, for the ESP32, in esp32-sim. New boards, each with compiler FQBN, integration test and Blink and Serial tests on the real compiler's output:
    - Arduino Leonardo and Micro (ATmega32U4, `LEONARDO`/`MICRO`): ports B–F, Timers 0, 1, 3, USART1 as `Serial1`, ADC with MUX5, and `avr/usb.ts`, a USB device controller with a host that opens the CDC port, so `Serial` (USB) prints and reads. The Leonardo has a part on the Uno drawing (same R3 header; @wokwi/elements has no Leonardo). Timer 4 (PWM on pins 6 and 13) is not emulated. The Micro has no drawing and no part.
    - Arduino Pro Mini 5 V/16 MHz (`PRO_MINI`, the Nano's ATmega328P): engine and compiler only, no drawing.
    - Franzininho / ATtiny85 with ATTinyCore 1.5.2 (LGPL-2.1, checked in the image's `LICENSE.md`): now a board part. `Attiny85Runner` decodes ATTinyCore's software-UART `Serial` (TX on PB0) and drives RX on PB1 through a modelled analog comparator.
    - Raspberry Pi Pico W (`picow`): Blink and USB Serial run; the runner reports a Pico's VSYS reading on GP29, so the core drives `LED_BUILTIN` on GP25. There is no CYW43 radio: `WiFi.begin()` never connects and blocks for its timeout. No drawing, no part.
    - Nano RP2040 Connect: the part now has a `board` (header → GPIO map from the Arduino-Pico variant); A6 and A7 belong to the WiFi module and are not mapped.
    - Pico 2: not possible. rp2040js 1.4.3 emulates only the RP2040, not the RP2350.
  - Pin positions of the Nano RP2040 Connect, Franzininho and ESP32 DevKit parts were re-measured with Playwright from the rendered @wokwi/elements 1.9.2 elements (`el.pinInfo`, svg size) and match. Browser: `e2e/boards.spec.ts` runs Blink and Serial on the Leonardo, Nano RP2040 Connect and Franzininho against the real compiler.

- [x] **T13.7 Device models in the playground**
  - Done when: each catalog part with a model runs its fixture sketch in the browser, covered by a Playwright test.
  - Result: on Run, `modelBindings` goes with the firmware; `SimulationHost` attaches each model, posts its `view()` about 10 times a second and routes `input` messages (keypad keys, remote codes, dial digits, encoder turns, PIR motion, sensor sliders) to it; pins a device drives are off limits to the page. Device models now take a `ModelRunner` (`devices/runner.ts`) instead of the AVR runner, and `createEngine` gives every board one (`runtime/modelRunners.ts`), so models also run on the Pico, Pico W, Nano RP2040 Connect and Franzininho. On the RP2040, model time is 16 MHz cycles on the chip's clock, models' analog volts are read against 3.3 V like the page's dividers, I2C devices sit on I2C0 (Wire: GP4/GP5 on the Pico, A4/A5 on the Connect, including Arduino-Pico's bit-banged address probe) and SPI devices on SPI0. Tests: `modelRunners.test.ts` (DHT22, DS1307 on and off the I2C pins, ILI9341 on the Pico; HC-SR04 and NeoPixels on the ATtiny85; clock events) and `models.boards.e2e.test.ts` (header names to simulator pins, then firmware), all on real compiler output. Playwright: `e2e/catalog.spec.ts` runs the LCD, OLED, NeoPixel ring, keypad, IR remote, DHT22, HC-SR04 and Pico examples; `e2e/device-models.spec.ts` runs every other model part from its fixture sketch: ILI9341, DS1307, microSD, rotary encoder and dialer, sound, heart beat, MPU6050, HX711, parallel 16x2 and 20x4 LCDs, 20x4 I2C LCD, both 4-digit 7-segments, NeoPixel matrix and single NeoPixel, stepper and biaxial stepper, relay, PIR, gas and flame sensors, the 4x3 keypad, the 1.54" and 2.13" e-paper, a DS1307 and DHT22 on the Pico, and an HC-SR04 and NeoPixel ring on the Franzininho. The e-paper 2.9", 4-pin OLED, BMP280, photodiode, GPS and DS3231 are in `e2e/modules.spec.ts`.
  - Known limits: rp2040js runs PIO on `setTimeout`, not in simulated time, so models fed by PIO (Adafruit NeoPixel on the RP2040) see nothing; the ATtiny85 has no I2C or SPI bus model (its USI), so bus devices attach there but are not on a bus; the network module is still AVR-only. The HC-SR04 model now fires on a trigger of 8 µs or more (ATTinyCore's `delayMicroseconds(10)` is 9.8 µs).

- [x] **T13.8 ESP32 simulation** (track esp32-boards)
  - Done when: both ESP32 images build in CI, the integration tests pass against them, and an ESP32 DevKit part runs Blink in the playground.
  - Result: `services/compiler/Dockerfile.esp32` (arduino-esp32 3.3.13) builds `esp32:esp32:esp32`, `esp32s3` and `esp32c3` to a merged flash image and links a GPIO harness; `services/esp32-sim` runs it in Espressif's QEMU (official release binary, unmodified, GPL-2.0, in its own container, over unix sockets only). QEMU's GPIO model does not expose pin levels, so pin output, PWM, tones, inputs, interrupts and analog values go through the harness on UART1; register-level and ESP-IDF driver GPIO is not seen, and there is no WiFi. Sandbox: internal network with no route out, read-only root, no capabilities, pids/memory/CPU caps, per-QEMU rlimits, wall-clock and idle limits per session, `MAX_SESSIONS`, origin allow-list. The CI job `esp32-integration` builds both images, checks the sandbox, and runs the 14 integration tests (Blink timing, Serial in/out on all three chips, button interrupt and potentiometer, reset, tone, pause/resume, bad messages, oversized message, garbage firmware, max sessions, time limit, dropped connection), sim-core's `Esp32Client` tests, and `e2e/boards.spec.ts`, where the ESP32 DevKit part runs Blink on GPIO2 and Serial in the playground. The playground offers ESP32 boards only when `ESP32_COMPILER_URL` and `ESP32_SIM_URL` are set (`GET /api/esp32`). The ESP32-S3 and C3 run in the service but have no drawing and no part.

---

## Phase 14: More parts

- [x] **T14.1 Digital logic parts and breadboards** ([PR #119](https://github.com/tranvix0910/iotsprout/pull/119))
  - Files: `packages/circuit/src/logic/` (engine, gates, flip-flops, 74HC chips, part definitions, drawings, `circuit.ts`), `packages/circuit/src/breadboard.ts`, `packages/circuit/src/plugged.ts`, `apps/web/src/features/canvas/logicElements.ts`, `apps/web/e2e/logic.spec.ts`, fixture `packages/sim-core/test/fixtures/shift595.ino`
  - Step B: the parts are in `PARTS` with palette groups Logic and Wiring, drawn by `iotsprout-*` web components from `drawPart`. `buildNetlist` joins breadboard strips and every part pin that sits in a hole (`pluggedPins`). On Run, `PinTracker.useLogic` builds a `LogicCircuit` from the project: board supplies, ground and every output pin drive it edge by edge in simulated time, and its outputs go to `resolve()` as `driven` pins, so they light LEDs and reach board inputs. Tests: `logic/circuit.test.ts` (gate to LED, gate to board input, a 74HC04 on a breadboard, an unpowered chip); Playwright `e2e/logic.spec.ts` places every logic part and breadboard, and runs a sketch whose D13 goes through a breadboarded 74HC04 to an LED.
  - Known limits of step B: a logic input reads board pins, supplies and other logic outputs only, not buttons or dividers (it floats as x); wokwi parts whose pins are off the 10 px grid do not plug into holes, so they are wired to the breadboard instead.
  - Step A: `LogicSim` is event-driven with transport delays (10 ns per component), levels 0/1/x/z, contention to x, pull resistors, and 74HC input thresholds for analog voltages (0.7/0.3 VCC). NAND and NOR SR latches settle; a gated ring oscillator toggles every 3 gate delays, and `run`/`settle` stop at an event budget instead of hanging. Gates NOT, XOR, XNOR and AND/OR/NAND/NOR with 2–4 inputs; D, T and JK flip-flops; 74HC00/02/04/08/14/32/86/595 with TI datasheet pinouts, outputs floating unless VCC is 1 and GND is 0. Every gate and 14-pin chip is tested over its whole input space; the 74HC595 against its function table, and two cascaded chips with compiled `shiftOut` firmware. Full-size (830 holes, 4 unbroken rails) and mini (170) breadboards with strips, a leg-in-hole rule (within a quarter pitch, rotation-aware), and a wire junction part. Original SVG drawings for all 41 parts. Review fixes ([PR #119](https://github.com/tranvix0910/iotsprout/pull/119) review): every pin stays on the 10 px grid at 0/90/180/270° (14-pin chips are one pitch taller, 4-input gates 60 px, the junction 20 × 20), and both chip sizes plug every leg into a breadboard at all four rotations; outside sources drive nets under their own ids, so two board pins that disagree give x; an unknown clock that resolves to 1 applies one edge; unknown J/K or SRCLR merge the possible outcomes.
  - Known limits: one delay for every part, not datasheet timing; no setup/hold checks; flip-flops and the 595 power up as 0, not undefined; Schmitt thresholds are the datasheet's typical values at 2, 4.5 and 6 V, linear between; holes are 10 px apart (the canvas grid), not true scale.

- [x] **T14.2 Analog engine and analog parts** (steps A and B)
  - Files: `packages/circuit/src/analog/` (solver, devices, models, part catalog and drawings, `project.ts` bridge, `register.ts`), the analog hook in `packages/circuit/src/resolve.ts`, `apps/web/src/features/canvas/analogElements.ts`, `apps/web/src/features/canvas/analog.live.test.ts`, `apps/web/e2e/analog.spec.ts`.
  - Step B: the solver moved from `packages/analog` into `packages/circuit/src/analog/` (exported as `@iotsprout/circuit/analog`). The 34 analog parts (all but the resistor, which the playground already had) are in `PARTS` under the palette groups Analog and Power, drawn by `iotsprout-analog-*` web components from each part's own SVG, with value presets in the properties panel (capacitance, inductance, supply voltage, signal shape, frequency, amplitude, offset). `resolve()` is unchanged for projects without analog parts; a project with one is also solved as a whole circuit (`AnalogCircuit`): board supplies become sources, GPIO pins `McuPin`s, playground resistors, LEDs (color-specific forward curves), potentiometers and loads their analog equivalents, logic outputs stiff drivers. Its answer (LEDs lit by current, board inputs by threshold, A-pin voltages) replaces the level-based one. On Run, `PinTracker.useAnalog` steps a circuit with capacitors, inductors or a signal generator in simulated time (0.1 ms steps) with every pin edge in order; other circuits are solved at their DC point per frame. Tests: `analog/project.test.ts` (battery divider, NPN switch, transistor pulling a board input, 7805, isolated battery circuit, RC charge and discharge against 5·(1 − e^(−t/τ))); `analog.live.test.ts` runs Blink and AnalogReadSerial firmware through an NPN switch, an RC network and a 7805; Playwright places every analog part, picks a capacitor preset and, with the compiler, runs an NPN-switched LED, Blink into an RC read on A0, and a 7805 powering an LED and a divider.
  - Known limits of step B: editing the circuit while running rebuilds it from its DC point, so capacitor charge is not carried over; a PWM pin counts as HIGH in circuits without capacitors; the "not connected to GND" check does not know that a transistor can complete an LED's path, so it still warns for an LED on a collector.
  - Step A: a modified-nodal-analysis solver with Newton iteration (junction limiting, source stepping) and backward-Euler transient steps (halved up to 8 times), reporting `singular`, `floating`, `no-convergence` and `invalid` as `AnalogError` instead of hanging or returning NaN. Models from datasheets for 35 parts: resistor, ceramic and electrolytic capacitors (reverse-polarity warning), inductor, six diodes including the 1N4733 Zener, five BJTs, four MOSFETs, five op-amps with supply-limited swing, two optocouplers, four regulators with dropout, three batteries, an adjustable supply and a signal generator, each with an original SVG drawing. The microcontroller pin interface (output behind 25 Ω, high-impedance input, pull-up, digital thresholds with hysteresis, 10-bit ADC) is documented in the module README. 152 tests cover the divider, RC and RL curves, diode drops, rectifier and ripple, Zener regulation, transistor and MOSFET switching, inverting and non-inverting amplifiers with clipping, 7805 in and out of dropout, LM317, and optocoupler transfer. Measured about 10 µs per transient step for 20 unknowns.
  - Limits: no AC analysis, temperature or device capacitances; op-amp output current is not drawn from its supply pins; regulators have no current limit; MOSFETs have no body diode; BJTs have no Early effect or series resistance, so VCE(sat) reads lower than real parts.

- [x] **T14.3 Modules and sensors** (branch `feat/modules`, one PR per batch)
  - Done when: e-paper displays (1.54", 2.13", 2.9"), the 4-pin I2C SSD1306, BMP280 (I2C and SPI), GPS NEO-6M, a photodiode module, DS3231, A4988, L293D and 1- and 2-channel relay modules each have a device model from the datasheet with unit tests, a palette entry, run-loop wiring, a starter example and a Playwright check.
  - Modules have no @wokwi/elements component, so each `PartDef` in `packages/circuit/src/parts/catalog/` carries its own SVG (`draw`, built from `catalog/art.ts`) and its live element properties (`live`). `apps/web/src/features/canvas/moduleElements.ts` turns them into `iotsprout-*` web components: `data-show`/`data-hide`/`data-rotate`/`data-text` follow the live values, and a `<canvas data-screen>` takes a display's pixels through `imageData`/`redraw()` like the wokwi OLED.
  - Batch 1, displays: `Epaper` (SSD1680-family command set of Waveshare's B/W V2 modules: RAM window and counters, the 8 data entry modes, Display Update Control 1/2, Master Activation with BUSY high for 2 s (full) or 0.3 s (partial), SW and hardware reset, deep sleep; the image stays after a run stops) and the `ssd1306-i2c` binding of `Ssd1306` for the 4-pin module. Example "E-paper display" streams Adafruit GFX bands with raw commands (no e-paper library: the common ones are GPL); "OLED (4-pin I2C)" uses Adafruit_SSD1306. Tests: `epaper.test.ts`, `oledI2c.test.ts`, `circuit/src/modules.test.ts`, `e2e/modules.spec.ts`.
  - Known limits: the red RAM, LUT and voltage commands are accepted but not shown or used; no 3-wire SPI.
  - Batch 2, sensors: `Bmp280` (datasheet registers, the int32/int64 compensation formulas inverted by binary search over the datasheet's example trimming values, forced and normal modes with t_meas, status, soft reset; I2C at 0x76/0x77 by SDO, or 4-wire SPI chosen by wiring), `PhotodiodeModule` (BPW34 responsivity, 50 µA at 1 klx, into 47 kΩ; LM393 DO), `Gps` (NEO-6M default NMEA burst RMC, VTG, GGA, GSA, GSV, GLL each second with checksums; to a hardware UART's RX or bit-banged 8N1 on any pin) and `Ds3231` (time with century bit, both alarms with mask bits and DY/DT, INT/SQW interrupt or square wave, OSF/BSY/CONV, temperature in 0.25 °C). The Adafruit BMP280 Library (MIT) joins the compiler image. Properties panel: BMP280 temperature and pressure, light in lux, GPS position, altitude, speed, course, satellites and fix, DS3231 temperature. Datasheet fixes ([PR #138](https://github.com/tranvix0910/iotsprout/pull/138)): BMP280 readings have 16 bits at ×1 to 20 at ×16 oversampling (tables 4 and 5); the DS3231 part's `initTime` is the time its CR2032 kept ("now", the default, uses this computer's clock; an ISO time sets one), with OSF clear, and "none" ("No battery (fresh chip)" in the properties panel) is a fresh chip: OSF set, time registers at 2000-01-01 00:00:00, so RTClib `lostPower()` is true; EOSC does not set OSF, because the model runs on VCC. Tests: `bmp280.test.ts`, `sensors2.test.ts`, `e2e/modules.spec.ts`.
  - Known limits: no BMP280 IIR filter or oversampling noise; no DS3231 battery-only (VBAT) mode; the GPS ignores what arrives on RX (UBX/PUBX); the DS3231 32K pin is not driven. RTClib 2.1.4 reads the DS3231 temperature MSB unsigned, so sketches print 252.50 for -3.50 °C (the model's registers follow the datasheet).
  - Batch 3, drivers: `A4988` (translator in sixteenth steps, the MS1–MS3 table, moves to the next position of the selected resolution, ENABLE keeps counting with the outputs off and the rotor snaps to the nearest coil phase on re-enable, RESET home, SLEEP, carrier pull-ups and pull-downs, needs VMOT and VDD), `L293d` (function table, high-impedance outputs, motor drive integrated over every pin edge so PWM on EN or IN gives the duty's speed, brake and coast, needs VCC1 and VCC2) and the 1- and 2-channel relay modules (circuit model: the optocoupler input is a `load` per channel, `trigger` "low" or "high" picks which one energizes it, COM switches between NC and NO). `load` behaviors gained an optional `channel` so one part can report several coils. Tests: `drivers.test.ts`, the relay and binding tests in `circuit/src/modules.test.ts`, `e2e/modules.spec.ts`.
  - Batch 4, more e-paper panels (branch `feat/epaper-more`): `Epaper` gained the 2.13" and 2.9" B/W/R panels (RED RAM shown as red after Display Update Control 1's red option, no partial waveform) and the 4.2" 400x300 B/W panel, each with Waveshare's published full refresh time (15 s, 14 s, 5 s). New `Uc8179` (7.5" 800x480 B/W: PSR KW/KWR, DDX polarity, N2OCP, PON required, partial window PTL/PTIN/PTOUT that drives only pixels whose new and old bits differ, BUSY_N LOW 4 s full / 0.4 s partial) and `Acep565` (5.65" 600x448 seven-colour: 3-bit codes two per byte with the DDX table, 35 s refresh) run behind the same `epaper` model, chosen by the `size` prop. Pixels are colour codes (`EPAPER_CODE`); the canvas colours them with `EPAPER_INK`. Five palette parts (`epaper-213-bwr`, `epaper-290-bwr`, `epaper-420`, `epaper-565`, `epaper-750`) and one starter example each, written with raw controller commands and Adafruit GFX bands (no new library). Tests: `epaperMore.test.ts` (compiled fixtures and register-level timing), `examples.compile.test.ts`, `e2e/modules.spec.ts` (each panel's picture in the browser, and the 7.5" partial refresh).
  - Known limits: the 5.65" refresh time uses Waveshare's "< 35 s" bound; the 7.5" power on/off time (20 ms) is not specified; LUTs, VCOM, border and the temperature sensor are not modelled.
  - Sensors 2 (branch `feat/modules-sensors-2`): `Dht11` (the DHT22 protocol and timings, but it answers only an 18 ms start pulse and sends whole % RH and °C, 20–90 % and 0–50 °C), `Ds18b20` (a 1-Wire slave timed in the host's slots: reset and presence pulse, READ/MATCH/SKIP/SEARCH/ALARM SEARCH ROM, CONVERT T with 93.75–750 ms by 9–12 bit resolution and read slots 0 until done, WRITE/READ/COPY SCRATCHPAD, RECALL E², READ POWER SUPPLY, scratchpad and ROM with Dallas CRC8, 85 °C at power-up; sensors on one pin share the line wired-AND, each with its own ROM), `SoilMoistureSensor` (capacitive v1.2: AOUT 3.0 V dry to 1.2 V wet), `Ttp223` (SIG HIGH while touched; jumpers A active low and B toggle; a tap lasts at least the chip's 60 ms response) and `LineSensor` (3-channel TCRT5000 + LM393: OUT HIGH over a black line, channel LED lit over white). OneWire (MIT) and DallasTemperature (MIT) join the compiler image and the notices. Palette parts `dht11`, `ds18b20`, `soil-moisture`, `ttp223`, `line-sensor` with their own drawings; properties panel sliders (DHT11, DS18B20, moisture), TTP223 jumpers and "Line under sensor" toggles; the TTP223 pad is tapped on the canvas while running (`data-press` in a module drawing sends button-press/release). One starter example each.
  - Result: unit tests with compiled firmware (`sensors3.test.ts`: DHT library, OneWire + DallasTemperature finding two sensors by SEARCH ROM, 12 and 9 bit reads by address and SKIP ROM, the 750 ms wait), `examples.compile.test.ts`, and `e2e/modules.spec.ts` runs each example in the browser.
  - Known limits: no DS18B20 parasite power (READ POWER SUPPLY always says VDD) and EEPROM is not kept between runs; one 1-Wire line per pin, no strong pull-up timing; only the 3-channel line sensor (no 1- or 5-channel part); soil moisture ignores supply voltage (3.3 V supply gives the same curve).
  - Decision: the A4988 and L293D drawings include the motors they drive (a NEMA 17 face, two DC motor shafts with their speed), because device models bind to board pins only and cannot reach a separate motor part. Their coil and motor outputs are pins for wiring but are not simulated as nets.
  - Result: all three batches are merged into `integration/all-phases`: batch 1 (e-paper, 4-pin I2C OLED), batch 2 (#129: BMP280, photodiode, GPS, DS3231) and batch 3 (#131: A4988, L293D, 1- and 2-channel relay modules). Every module has a datasheet model with unit tests, a palette entry, run-loop wiring, a starter example and a Playwright check in `e2e/modules.spec.ts`.

- [x] **T14.4 Motors** (branch `feat/modules-motors`)
  - Done when: a DC motor, an L298N dual H-bridge module and a 28BYJ-48 geared stepper on a ULN2003 board can be placed from the palette, their pins meet their drawings, each behaves per its datasheet in the running simulation, and each has a unit test, a starter example and a Playwright check running a compiled sketch.
  - `DcMotor` (sim-core `dcMotor.ts`): speed proportional to the voltage across + and −, `rpm` at 5 V (prop, default 200), reversed with the voltage, still when braked or floating, shaft angle integrated over every edge so PWM gives the duty's speed. Drawn as a TT gear motor with its shaft and speed label turning live.
  - Driver outputs as nets: `PartDef.outputs` lists pins a model drives itself (L293D and L298N OUT1–OUT4). `modelBindings` binds a model pin on such a net to `"partId:OUT1"`, and `attachModel` lets a model find another part's `ModelInstance.outputs` (volts and change events) whatever the attach order. So a DC motor wired to an L293D or L298N follows its outputs; it also runs straight from a board pin or a supply.
  - `l298n` reuses `L293d` (same function table, ST L298 datasheet figure 6): IN1/IN2 to OUT1/OUT2 gated by ENA, IN3/IN4 to OUT3/OUT4 gated by ENB, brake on equal inputs, coast with the enable LOW. The `enaJumper`/`enbJumper` props (checkboxes in the properties panel, default on, drawn as jumper caps) tie an enable HIGH; off, the ENA/ENB pin takes a PWM pin. Needs `12V` on a supply; the power LED shows it.
  - `Uln2003Stepper` (sim-core `uln2003.ts`): a HIGH IN1–IN4 sinks the blue/pink/yellow/orange coil, LED A–D lights for it, the rotor follows the vector sum of the energized coils, 4096 half steps or 2048 full steps per output turn (64 per rotor turn, 1:64 gearbox). Opposite coils or no coil hold; no VCC, nothing moves. The Arduino Stepper library drives it as `Stepper(2048, IN1, IN3, IN2, IN4)`.
  - Examples: "DC motor" (L293D, full/half PWM/backward/brake), "Dual motor driver (L298N)" (ENA PWM on motor A, ENB jumper on motor B), "28BYJ-48 geared motor (ULN2003)" (one turn with the Stepper library's full steps, one back with hand-written half steps). No new library (AccelStepper is GPL).
  - Tests: `sim-core/src/devices/motors.test.ts` (fixtures `l298n` and `uln2003`), the binding test in `circuit/src/modules.test.ts`, `examples.compile.test.ts`, `e2e/motors.spec.ts` (pin hotspots on the drawings, and each example running in the browser).
  - Known limits: no motor inertia, load, back-EMF or stall; the motor's speed scales with the driver's logic-level output (5 V) and ignores the L298N's ~2 V drop and the actual 12V supply voltage; the 28BYJ-48 has no torque limit, so it follows any step rate (the real one tops out near 15 rpm at 5 V); a DC motor wired between two drivers' outputs or through a resistor is not traced.
  - Result: all three parts work in the playground from their starter examples; see the PR for the verification run.
- [x] **T14.5 Displays and RFID: MAX7219 matrix, TM1637, RC522** (branch `feat/modules-displays-rfid`)
  - Files: `packages/sim-core/src/devices/max7219.ts`, `tm1637.ts`, `mfrc522.ts` with `displays.test.ts` and fixtures `max7219.ino`, `tm1637.ino`, `mfrc522.ino`; parts in `packages/circuit/src/parts/catalog/max7219.ts`, `tm1637.ts`, `mfrc522.ts`; examples in `apps/web/src/features/examples`; `e2e/modules.spec.ts`.
  - Result: `Max7219` (16-bit frames shifted on CLK rising edges, latched on LOAD/CS rising; digit, decode-mode with the Code B font, intensity, scan-limit, shutdown (the power-up state) and display-test registers; No-Op; chains of n chips where the first word clocked out lands in the far chip; bit-banged pins or the hardware SPI bus) drives two parts: `max7219-matrix` (one 8x8) and `max7219-matrix-4` (the FC-16 4-in-1, device 0 on the right next to its input header). The drawing shows every LED at its intensity live. `Tm1637` (open-drain CLK/DIO with the module pull-ups, start/stop, LSB-first bytes, ACK from the 8th falling edge to the 9th, data command with auto/fixed address, address command, display control with on/off and the 8 pulse widths) drives `tm1637`; grid 1's bit 7 is the colon, brightness dims the lit segments. `Mfrc522` (register file with datasheet reset values, VersionReg 0x92, 64-byte FIFO, ComIrq/DivIrq set/clear writes, Idle, CalcCRC with ModeReg's CRC preset, Transceive with StartSend and TxLastBits, MFAuthent, SoftReset, NRSTPD hard reset, the TAuto timer from TPrescaler/TReload) with a `MifareClassic1k` card (ISO 14443-3A REQA/WUPA, anticollision and select at cascade level 1, HLTA, SAK 0x08; MIFARE READ, two-step WRITE with ACK/NAK, authentication with key A or B against the sector trailer, factory keys and transport access bits) drives `mfrc522`. The properties panel has "Card on the reader" and "Card UID (4 hex bytes)"; both apply to a running sketch. Libraries added to the compiler: LedControl 1.0.6 (MIT), TM1637 1.2.0 (sources LGPL-2.1-or-later, LICENSE file LGPL-3.0) and MFRC522 1.4.12 (Unlicense), with their notices. Starter examples: "LED matrix (MAX7219)", "LED matrix 4-in-1 (MAX7219)", "4-digit display (TM1637)", "RFID reader (RC522)". Tests: `displays.test.ts` runs the three fixtures compiled with the real libraries (LedControl on a chain of two, TM1637Display commands, MFRC522 version, UID, authenticate, write and read, halt, UID change, card removed) plus register-level cases; `examples.compile.test.ts` and `e2e/modules.spec.ts` run each example in the simulator and in the browser.
  - Decisions: LedControl rather than MD_MAX72XX (LGPL-2.1, and its font tables are larger than beginner sketches need). The matrix is one red colour; the canvas colours each LED level with `MATRIX_INK`. The module drawings gained a `data-opacity` live attribute for brightness.
  - Known limits: Crypto1 is not computed (frames go in the clear after MFAuthent, so a sniffer-style sketch would not see ciphertext); access bits are not decoded (every block but block 0 is writable after authentication); only 4-byte UIDs and one card at a time, so there are no collisions; the MFRC522 IRQ pin, the self test, MIFARE value blocks (increment, decrement, transfer) and Ultralight are not modelled; the reader's 3.3 V supply is not checked. The TM1637 does not answer key-scan reads, and its other four grids are unused by the 4-digit module. The MAX7219 DOUT of the last chip is not a pin, so two separate matrix parts cannot be chained by wire (use the 4-in-1 part). On the hardware SPI bus the matrix shifts in every byte, as the real chip does; only its own CS rising edge latches them.
- [x] **T14.6 Boards: Arduino Micro, Pro Mini, ESP32-S3 and ESP32-C3 DevKits** (branch `feat/boards-micro-promini-esp32s3c3`)
  - Done when: each board is in the Board picker, drawn with its official header and an on-board LED, and compiles and runs Blink in the playground with that LED lighting.
  - Result: four board parts in `packages/circuit/src/parts/catalog/devBoards.ts`, drawn by IoTSprout (`draw`, turned into `iotsprout-*` elements by `boardElements.ts`; `#led` takes the `led` property). Pins are on the 10 px grid (one 0.1" pitch) and each pin has a `data-pad` centred on it.
    - Arduino Micro (`micro` engine, `arduino:avr:micro`): both 17-pin rows from Arduino's A000053 pinout, header 0–17 (14–17 are MISO, SCK, MOSI, SS) and A0–A5; L LED on D13.
    - Arduino Pro Mini 5 V/16 MHz (`promini`, `arduino:avr:pro:cpu=16MHzatmega328`): JP6/JP7, the FTDI header (CTS tied to GND, TXO/RXI linked to D1/D0, VCC to VCC) and the A4–A7 breakouts from SparkFun's v14 schematic; green LED on D13.
    - ESP32-S3-DevKitC-1 and ESP32-C3-DevKitM-1 (`esp32`, `esp32:esp32:esp32s3` / `esp32c3`): J1 and J3 from Espressif's user guides, header pins named by GPIO, TX/RX mapped to GPIO 43/44 and 21/20. In arduino-esp32 3.3.13 `LED_BUILTIN` is the RGB LED (`SOC_GPIO_PIN_COUNT` + GPIO 48 on the S3, GPIO 8 on the C3); the firmware harness (`iotsprout_sim.cpp`) now maps that number to its GPIO in `pinMode`/`digitalWrite`/`digitalRead`, so Blink reports GPIO48 / GPIO8 and the board's LED lights. The page adapter checks GPIO numbers per chip (40, 49, 22, as esp32-sim does).
  - Tests: `boards.test.ts` (header order, sim pins, supplies, internal links, every pad at its pin and on the grid), `boards.e2e.test.ts` and `live.test.ts` (Micro and Pro Mini Blink fixtures through the circuit and the on-board LED), `esp32.test.ts` (GPIO limits per chip), esp32-sim `test_led_builtin_is_the_rgb_led_gpio` (S3 and C3, real compiler and QEMU), and Playwright `e2e/boards.spec.ts`: Blink and Serial on the Micro and Pro Mini, Blink in QEMU on the S3 and C3 (skipped without `ESP32_COMPILER_URL`/`ESP32_SIM_URL`, run by the `esp32-integration` CI job), and each drawing's box and pads checked against the canvas pin positions.
  - Known limits: the S3 drawing follows the first DevKitC-1 (RGB LED on GPIO48, as the arduino-esp32 variant; v1.1 boards moved it to GPIO38); the RGB LED is shown on/off in white, `rgbLedWrite()` colours are not reported by the harness; the Pro Mini's FTDI and A4–A7 pads are off the breadboard grid lines inside the board, so they take wires but do not plug into holes; the Micro's ICSP header is not drawn (its pins are on the edge headers as 14–16).

---

## Phase 15: Robotics and 3D

Milestone M6. Added on 2026-12-18 at the owner's request. The full plan, catalog (W, A, L, R, D, S, X
robot IDs), force models, sensors, UI, lessons and wave order are in `docs/ROBOTICS-PLAN.md`. Every robot
type, basic to advanced, is in scope. Stack: three.js, @react-three/fiber, @react-three/drei, and Rapier
(`@dimforge/rapier3d-compat`) in the simulation worker with a fixed 1 ms step and a seeded RNG;
robot visuals are procedural. Pages without robots do not load three.js or Rapier.

- [x] **T15.1 `packages/world` and the lockstep loop** ([#172](https://github.com/tranvix0910/iotsprout/issues/172))
  - Files: `packages/world/src/` (`world.ts`, `lockstep.ts`, `rng.ts`, `hash.ts`, `math.ts`, `robotSpec.ts`, `session.ts`, `physicsFactory.ts`, `robot.worker.ts`, `client.ts`), the hook in `packages/sim-core/src/runtime/SimulationHost.ts` and `protocol.ts`, docs in `packages/world/README.md`
  - Depends on: —
  - Done when: a 2-wheel box robot at a fixed duty travels v·t (error < 2%); 2 runs with the same input give the same trajectory hash; 1 s of simulated 2WD runs on Node in < 100 ms. Rapier (`@dimforge/rapier3d-compat`) with a fixed 1 ms step and a seeded RNG. Size: L
  - Result: `World` builds a Rapier world from a `RobotSpec` and a `WorldSpec`. The robot has a box chassis, wheels on force-based revolute joint motors and frictionless ball casters. `step()` runs plugins' `beforeStep`, one 1 ms Rapier step, then `afterStep`, and folds the chassis pose into an FNV-1a `trajectoryHash`. `setInput` records every actuator change, and `replay()` re-runs a recording to the same hash. `runHeadless()` and `Lockstep` serve Node tests and grading. `SimulationHost` takes an optional `PhysicsFactory`. With one, a `robot` message builds the sandbox, the CPU (AVR or RP2040) and physics step together 1 ms at a time (fractions carry over), Reset rebuilds the sandbox, and poses stream as a transferred `Float32Array` (7 floats per body) about every 16 simulated ms. The robot worker (`@iotsprout/world/client`, `createRobotSimulator`) is separate from sim-core's worker, so pages without robots never load Rapier. The `WorldPlugin` API (setup, beforeStep, afterStep) and `BridgeFactory` (plugins that see the running board) are where T15.2, T15.3 and later force models plug in. Measured: 0.4% error from v·t at half duty, and about 22 ms for 1 s of a 2WD car on the line track after warm-up (Apple silicon, Node 24).
  - Decision: `RobotSpec` in `packages/world/src/robotSpec.ts` was provisional and minimal (chassis box, wheels with an optional motor, casters, battery). T15.4 replaced it with `@iotsprout/robot`; old v1 robots are migrated on load.
  - Known limits: no tyre slip or rolling resistance; casters are frictionless balls fixed to the chassis; determinism holds on the same Rapier WASM build only (`rapier3d-deterministic-compat` can replace it if cross-machine replays are needed); AVR `millis` can end a few cycles past a whole ms because `runFor` stops on an instruction boundary; the ESP32 (QEMU) is not in lockstep (T15.30).

- [x] **T15.2 Actuator bridge** ([#173](https://github.com/tranvix0910/iotsprout/issues/173))
  - Files: `packages/sim-core/src/devices/` (`hbridge.ts`, `l293d.ts`, `tb6612.ts`, `pca9685.ts`, `pulse.ts`, `esc.ts`, `dcMotor.ts`, `models.ts`, `actuators.test.ts`), `packages/world/src/actuators/` (`bridge.ts`, `bridge.test.ts`), `packages/world/src/forces/` (`bldc.ts`, `servo.ts`, `joints.ts`), `packages/circuit/src/parts/catalog/actuators.ts`, the servo part in `parts/basic.ts`, examples in `apps/web/src/features/examples/`, `apps/web/e2e/actuators.spec.ts`, fixtures `tb6612`, `pca9685`, `servo_steps`, `esc`
  - Depends on: T15.1
  - Done when: each driver outputs `{ duty, direction }`, `{ angle }` or `{ steps }` to `world`, with a unit test going from a compiled sketch to a speed or angle in `world`; the motor speed code inside `L293d` is split out and shared. Reuses the L298N, DC motor and 28BYJ-48 models from `integration/all-phases`. Size: M
  - Result: the motor speed code is gone from `L293d`. `hbridge.ts` holds what the H-bridges share: `LatchedPins` (input levels latched from their edges, PWM included), `motorDrive` and `DriveMeters`, so each reader averages a motor's drive on its own clock (the canvas every 100 ms, the world every 1 ms) without disturbing the others. `L293d` (also the L298N's core) and the new `Tb6612` (Toshiba datasheet H-SW table: CW, CCW, short brake on PWM LOW or IN1 = IN2 = H, stop with outputs off on IN1 = IN2 = L, standby, pull-downs on every input, VM and VCC required) report outputs and drive only; the drawn shaft angle of the L293D part moved into its view. `DcMotor` got its own `meter()` of the terminal voltage. New `Pca9685` (NXP datasheet: MODE1/MODE2 reset values, LEDn ON/OFF with full-on/full-off bits and wrap-around, ALL_LED, PRE_SCALE only while asleep with a minimum of 3, auto-increment from LED15_OFF_H back to MODE1, RESTART, INVRT; outputs as duty and µs per cycle). `PulseMeter` times pulses in CPU cycles; `ServoSignal` is the servo part's model (the wokwi servo now has `model: "servo"`, its signal from a board pin or a PCA9685 output). New `Esc`: 1000–2000 µs, arms after 1 s of low throttle, throttle calibration from a high-then-low first signal, failsafe disarm after 250 ms without pulses. Each model offers `actuators()`, fresh readers by channel; `attachedParts(runner)` lists them. In `packages/world`, `actuatorBridge()` (on by default in the robot worker) copies them into world inputs every 1 ms before the physics step (input ids `part` or `part:channel`, `invert` for mirrored motors). The world's force models then give the motion: wheel motors (`dcMotor`), `servoPlugin` with new MG90S and MG996R presets next to SG90, `stepperPlugin`, and a new `bldc` model (Kv·V·load factor with a first-order time constant, solved exactly per step) with `bldcPlugin`. Fixed on the way: servo and stepper joints now track their angle continuously over many turns and give Rapier a target near its wrapped angle (before, a stepper went wild past 1.5 turns). Palette parts TB6612FNG, PCA9685 and "Brushless ESC + motor" with drawings and live values, ESC Kv and battery sliders, and three starter examples (robot drive, two servos over I2C with raw register writes, ESC arming and throttle steps).
  - Tests: `actuators.test.ts` (TB6612 table and a compiled sketch, PCA9685 registers and a compiled Wire sketch feeding a servo, Servo.h pulse widths, ESC arming, calibration and failsafe, independent meters); `bridge.test.ts` runs each driver from a compiled sketch through `SimulationHost` to the world: L298N wheel speeds at full, PWM 128 and reverse, L293D through a DC motor part, TB6612FNG on a stand, an SG90 on a board pin at 600°/s to 90° and 180°, an MG996R on a PCA9685 output, A4988 to 360° and back to 270°, the 28BYJ-48's 2048 steps per turn, and an ESC spinning the rotor up with τ = 30 ms; `examples.compile.test.ts` and `e2e/actuators.spec.ts` run the three new examples on the canvas.
  - Known limits: the bridge averages a motor's drive per 1 ms step, so the Uno's 490 Hz PWM shows as a small speed ripple, as on a real motor; reversed wiring is declared with `invert`, not traced from the canvas; until T15.4 links wheels and joints to circuit parts, a RobotSpec names the input (`drv1:A`); the servo still holds its last angle when pulses stop; the PCA9685's oscillator is the nominal 25 MHz, OE is taken as LOW, and output changes apply at once rather than at the next cycle; the ESC has no beeps, menus, braking, reverse or DShot; the BLDC model has one time constant for spin-up and spin-down and no thrust (T15.21). The Adafruit PWM Servo Driver library is not in the compiler image; the examples write PCA9685 registers with Wire.

- [x] **T15.3 Basic sensor bridge** ([#174](https://github.com/tranvix0910/iotsprout/issues/174)) (branch `track/robotics-core-sensors`)
  - Files: `packages/world/src/sensors/` (`bridge.ts`, `physics.ts`, `bridge.test.ts`), `sensors` in the RobotSpec (now `sensorMount` in `packages/robot/src/spec.ts`), `partDevice` in `packages/sim-core/src/devices/models.ts`, `robot.worker.ts`
  - Depends on: T15.1
  - Done when: with a wall at 50 cm the sketch prints 50 ± 1 cm; tilting the car 10° gives an MPU6050 angle of 10 ± 0.5°. Size: M
  - Result: `RobotSpec.sensors` mounts a circuit part (by id) on the chassis with a kind, position, yaw and pitch. `sensorPlugin` runs in `afterStep` and writes the inputs of that part's sim-core device, so the firmware reads the chip as it would a real one. `sensorBridge` (a `BridgeFactory`) finds devices with `partDevice(engine.models, part)` and is on in the robot worker. Kinds: `sonar` (HC-SR04: 17 rays in a 15° cone, nearest echo), `tof` (VL53L0X/L1X: axis ray, floor included), `ir-obstacle` (40 cm ray), `line` (floor colour luminance under each eye: QTR-8 reflectance or a TCRT5000 module's `setLine`), `color` (TCS34725: the floor or object colour within 5 cm, LED light falling with distance²), `imu` (MPU6050: specific force f = Rᵀ(a − g) in g and angular rate, chip axes X forward, Y left, Z up), `compass` (Earth field 49.2 µT, dip 66°, north along −z), `barometer` (ISA pressure and temperature, ICAO Doc 7488), `depth` (MS5837: surface pressure + ρ g d with sea water), `gps` (local tangent plane from `geoOrigin`, course and speed over ground), `encoder` (integrated wheel shaft angle), `bumper` (shape intersection with anything but the floor and the robot), `load-cell` (mass of dynamic bodies resting on a box), `power` (INA219: wheel motor currents and battery terminal voltage), `lidar` (the RPLIDAR asks for a bearing and gets a cast ray) and `wind` (apparent wind = true wind − robot velocity). Slow kinds (GPS, barometer, colour, depth, wind, power) refresh every 20 ms, the rest every 1 ms. All noise comes from `world.rng`, with datasheet defaults scaled by the mount's `noise` (0 = exact).
  - Tests (`bridge.test.ts`, compiled sketches in lockstep): `sonar_cm` with a wall 50 cm from the sensor prints 50 ± 1 cm; `mpu_tilt` on a chassis tilted 10° nose-up prints 10 ± 0.5° (with seeded noise and bias); `qmc5883l` gives the robot's compass heading within 2° at four headings; the same seed gives the same serial output; a `SimulationHost` with `physicsFactory([sensorBridge])` feeds the HC-SR04 the page attached. Device-level checks for line eyes, IR, ToF, bumper contact after driving into a wall, encoder angle against chassis travel, BMP280 at 1000 m, GPS course east, INA219 with a 2S battery, lidar rays and the colour of a red floor patch. Textbook checks for specific force, ISA (898.75 hPa at 1000 m), geo offsets, compass dip and the sonar cone.
  - Known limits: the IMU's acceleration is the chassis centre's finite difference over 1 ms, so a hard contact gives a one-step spike, and lever-arm (centripetal) terms at the mount point are ignored; the sonar has no multipath, no soft-surface absorption and no minimum-angle reflection loss; line and colour sensors read flat floor paint only (not the colour of a heightfield or of a ramp's surface); the bumper sees any contact, not force; the load cell weighs resting bodies by mass, so it misses impacts and partial support; magnetic distortion from motors is not modelled. The MPU6050 per-run bias is a calibrated module's (σ 5 mg, 0.5 °/s), not the raw datasheet tolerance. The 3-channel TCRT5000 `line-sensor` (PR #170) is fed through its `setLine`, with its eyes 15 mm apart by default.

- [x] **T15.4 `packages/robot`: schema and calculations** ([#175](https://github.com/tranvix0910/iotsprout/issues/175))
  - Files: `packages/robot/src/` (`spec.ts`, `geometry.ts`, `mass.ts`, `performance.ts`, `params.ts`, `migrate.ts`, `samples.ts`, `math.ts`, `catalog/`), docs in `packages/robot/README.md`; the world side in `packages/world/src/world.ts` and `spec.ts` (the provisional `robotSpec.ts` removed); storage in `apps/web/src/features/projects/validate.ts`
  - Depends on: —
  - Done when: mass, centre of mass and thrust-to-weight of 3 sample robots match hand calculations; `RobotSpec` links wheels and joints to circuit parts by id and carries a `version`; the schema round-trips through save and load; every catalog part has a geometry test. Size: M
  - Result: `robotSpec` (zod, `version: 2`) describes a robot as bodies made of catalog parts and custom shapes, joined by revolute, prismatic, ball or fixed joints with limits and a drive (a motor, servo or stepper part, or DC motor params). Parts can mount on another part's snap point and link to circuit parts by id (`{ motor: "m1", driver: "l298n1", channel: "A" }`). The schema checks every id, snap point, joint body and motor or battery part and caps counts. `MECH_PARTS` holds 171 parts covering every robot in plan section 3: 2WD, 4WD, round, tank, rover, Ackermann, race, balance, sumo, bicycle and trailer chassis; 65 mm and other wheels, mecanum, omni, tracks, casters and a ballbot ball; TT, N20, JGA25 and 540 motors; 2205, 2306, 2212 and 1104 brushless motors with 5045, 1045 and 3020 props and a ducted fan; SG90, MG90S, MG996R, DS3218 and sail-winch servos; NEMA 17 and 28BYJ-48 steppers; links, brackets, horns, legs, feet and body plates for arms, bipeds, quadrupeds, hexapods, snakes and Jansen walkers; grippers, launcher, payload hook; belt, lead-screw and plotter axes, conveyor, pen, hot end, laser, spindle, delta arms and a gantry; quad X/+, F450, hexa, octo, tri and coaxial frames, a gimbal rig, a heli frame with main and tail rotor heads, wings, tails, ailerons, elevators, rudders, elevons, a blimp envelope; mono, catamaran, sailboat and ROV hulls, a fish body and fin, keel, rudder, sail rig, T200-class and mini thrusters, ballast and foam; 18650, 2S, AA, NiMH and 1S–4S LiPo packs; board, driver and ESC outlines; and sensor mounts (HC-SR04, line arrays, ToF, lidar, camera, GPS, compass, colour, depth, wind, bumper, EMG, FSR, load cell, encoder, RC522). Each part has mass, size, snap points, a source and its force-model data. Its shape is a list of primitives (box, cylinder, cone, sphere, capsule, torus, convex extrusion) that the renderer and the colliders share. `geometryMass` gives mass, centre of mass and inertia from textbook solid formulas and the parallel-axis theorem; `placeParts`, `bodyMass` and `robotMass` resolve mounts and combine them; `performance` gives thrust-to-weight (static propeller thrust C_T ρ n² D⁴), hover current (momentum theory) and run or flight time. `World` now builds every body, collider (with its mass share and principal inertia) and joint from this spec, and adds `servoPlugin` or `stepperPlugin` for servo and stepper drives. The T15.3 `sensors` mounts moved into the spec unchanged (`sensorMount`), and sensors now ignore every body of their own robot (`world.robotBodies`), not only the chassis and wheels. Projects store `robot` and `world` next to the circuit in the `data` JSON column; `storedRobotSpec` migrates the provisional v1 spec on read, so no SQL migration is needed. Measured: the three samples (2WD car 0.353 kg, CoM x −2.41 mm; 250 mm X quad 0.45 kg, thrust-to-weight 6.5, 19 min hover; 2-DOF arm 0.237 kg) match the hand calculations in `samples.test.ts` to 1e-9; Rapier body masses and centres of mass equal `bodyMass`.
  - Decision: robot data lives in the projects' JSON column and is migrated in code (`packages/robot/src/migrate.ts`), not in `packages/migrate`, which only runs SQL migrations. A new RobotSpec version bumps `ROBOT_SPEC_VERSION` and adds a step there.
  - Known limits: mass is shared over a part's primitives by volume × weight, as one material per part; bodies have no rest rotation; thrust and run-time figures are estimates (static coefficients, fixed efficiencies, 80% usable capacity, no sag); prismatic joints cannot be driven yet (T15.17); wheel kinds (mecanum, omni, track, tyre) are data only until T15.14 and T15.15 add their contact models; torus primitives are visual only and extrusions must be convex; catalog values are typical datasheet or vendor numbers.

- [x] **T15.5 Basic force models** ([#176](https://github.com/tranvix0910/iotsprout/issues/176))
  - Files: `packages/world/src/forces/` (`dcMotor.ts`, `servo.ts`, `stepper.ts`, `battery.ts`, `joints.ts`, `forces.test.ts`), tests in `packages/world/src/world.test.ts`
  - Depends on: T15.1
  - Done when: each model follows its datasheet, has unit tests against hand-computed values and a "Known limits" note. Size: M
  - Result: `dcMotor` derives k_e, k_t and R from rated voltage, no-load speed, stall torque and stall current, and gives τ = k_t(V − k_e ω)/R. The world applies it as a velocity motor (ω₀ = V/k_e, damping k_t k_e/R) so Rapier solves it implicitly. `TT_MOTOR` holds the yellow TT motor's datasheet values. `servo` maps pulse to angle linearly between the end pulses, slews at the datasheet speed (SG90: 0.1 s/60°) and pushes with at most the stall torque. `servoPlugin` drives any revolute joint that way. `stepper` gives the step angle and the ±2-step sync rule, losing a whole electrical cycle (4 steps) beyond it. `stepperPlugin` drives a joint at the field angle with the holding torque as its limit. `NEMA17` and `BYJ48` are included. `battery` is a Thevenin pack: OCV(soc) tables for Li-ion, LiPo, NiMH and alkaline, internal resistance and coulomb counting. It feeds every wheel motor, so a car slows as the pack sags.
  - Known limits: each file's header has them. PWM is averaged and the motor's inductance and friction are ignored. The servo loop is an ideal spring-damper. Stepper pull-out torque does not fall with step rate. The battery has no RC relaxation, temperature or Peukert effect.

- [x] **T15.6 `WorldSpec` and the first sample sandboxes** ([#177](https://github.com/tranvix0910/iotsprout/issues/177))
  - Files: `packages/world/src/worldSpec.ts`, `packages/world/src/sandboxes/` (`lineTrack.ts`, `maze.ts`, `index.ts`)
  - Depends on: T15.1
  - Done when: floor, line, walls, obstacles and goal zones load from a zod-validated `WorldSpec`; the line track and maze sandboxes build in Rapier and are covered by tests. Size: M
  - Result: `worldSpec` (zod, `version: 1`) holds a flat or heightfield floor with painted lines as polylines, walls, fixed obstacles and movable objects (box, cylinder, sphere), goal zones (circle or rectangle), scripted objects moving along paths (kinematic bodies, there and back), a spawn pose, and placeholders for water, wind and the geographic origin. Coordinates, sizes and counts are capped, because specs are untrusted worker input. `floorColorAt`, `distanceToLine` and `inGoal` serve sensor bridges and grading. Sandboxes: `lineTrack()` (an oval of 1.2 m straights and 0.5 m bends in 19 mm tape) and `maze({ cells, cell, seed })` (a seeded depth-first maze, 18 cm Micromouse cells, goal in the far corner), listed in `SANDBOXES` with `micromouse-16`.
  - Known limits: the heightfield builds in Rapier but no sandbox uses it yet (T15.20); water and wind have no force model yet (T15.21, T15.23); lines have no collider and no texture (Scene3D draws them, T15.7); traffic lights, signs and opponent robots are not in the schema yet (T15.19, T15.25).

- [ ] **T15.7 [review] Scene3D and the Sandbox tab** ([#178](https://github.com/tranvix0910/iotsprout/issues/178)) (branch `track/robotics-ui-scene`)
  - Files: `apps/web/src/features/robot/` (`SandboxView.tsx`, `Scene3D.tsx`, `TopDown2D.tsx`, `Telemetry.tsx`, `meshes.ts`, `world3d.ts`, `frames.ts`, `run.ts`, `start.ts`, `project.ts`, `samples.ts`, `examples.ts`, `site.ts`), the tab in `features/canvas/Playground.tsx` and `useSimulation.ts`, `packages/world/src/telemetry.ts`, the `telemetry` field and `replay` message in `packages/sim-core/src/runtime/protocol.ts`, `SimulationHost.ts` and `SimulatorClient.ts`; site pages `apps/web/src/app/robotics/` (`page.tsx`, `catalog/page.tsx`, `[robot]/page.tsx`) and the data in `packages/robot/src/robotTypes.ts`; `apps/web/e2e/robot.spec.ts`
  - Depends on: T15.1
  - Done when: Playwright opens a sample lesson, presses Run and the telemetry changes; the bundle of pages without robots does not grow (three.js and Rapier lazy-loaded with `next/dynamic`, `ssr: false`); ≥ 50 fps on the reference machine; the 2D mode works without WebGL. Size: L
  - Result: a project with `robot` and `world` gets a "Circuit | Sandbox" tab bar above the canvas. Run starts the robot worker instead of sim-core's worker (`robot/start.ts`, loaded with a dynamic `import()`), sends the robot and sandbox with seed 1, and the Sandbox tab (`next/dynamic`, `ssr: false`) draws the run. `Scene3D` (@react-three/fiber, drei `OrbitControls`) builds every robot body from the same `bodyPrimitives` the colliders use, and the floor, painted lines (flat ribbons), walls, obstacles, goals and water from the `WorldSpec`; meshes and materials are shared and cached. Each animation frame poses the bodies from the latest pose buffer. Cameras: orbit (follows the robot), follow (chase, flattened so it does not roll), first person, and top-down 2D. `TopDown2D` is a plain canvas view used when the learner picks it, when the browser has no WebGL, and when the WebGL context is lost. The light mode turns off shadows and antialiasing, caps the pixel ratio at 1 and uses fewer segments and Lambert materials; `prefers-reduced-motion` starts in the light mode with the top-down view. Settings persist in localStorage. The worker now sends `telemetry` with every pose frame (`packages/world/src/telemetry.ts`: chassis position, velocity, heading, pitch, roll, centre of mass, actuator inputs, battery, each sensor's ray cast again, and force vectors from `world.forces`); it is read-only and draws nothing from `world.rng`, and a test proves the trajectory hash is the same with and without it. The telemetry panel is a `<dl>` refreshed 4 times a second with `aria-live` off by default and a "Read aloud" switch. The first sample robot project is "Robot: 2WD obstacle avoider" (`robot/samples.ts`): W1 with its wheels on the L298N's channels (`l298n1:A`, `l298n1:B`), an HC-SR04 at the nose, a 2 × 2 m walled room with a box, and a sketch that drives forward and spins right below 25 cm; `samples.compile.test.ts` compiles it and runs 10 s in `SimulationHost` with the actuator and sensor bridges: the car moves, turns through more than 3 headings, prints readings under 25 cm and never reaches a wall. The CSP gains `'wasm-unsafe-eval'` (WebAssembly compilation only, not JavaScript eval) so the worker can load Rapier's WASM in production. Site: a "Robotics" link in the main navigation and footer; `/robotics` with the learning path (beginner, intermediate, advanced from the plan's waves, each listing its robots) and the plan's 18 courses (marked coming soon); `/robotics/catalog` with every robot type by group; `/robotics/<slug>` for each of the 72 types (what it is, how it moves or what it needs, the boards, the physics in plain words and in the simulator, its parts by catalog name, its starter project, its courses, and previous/next in the group). The pages read only `ROBOT_TYPES`, `ROBOT_GROUPS` and `ROBOT_COURSES` (`@iotsprout/robot/robot-types`); later robot tracks fill in their entries. `robotTypes.test.ts` checks the list against plan section 3, unique slugs, every part id in `MECH_PARTS`, and course links both ways. The sitemap lists all 74 robotics paths.
  - Measured (Apple M5 Pro, Chromium): the sample runs at 59–60 fps in the follow camera, both with SwiftShader (software WebGL, Playwright's default) and with the GPU (ANGLE Metal). The Playwright run headless reports less (3 fps: headless Chromium throttles rAF for the hidden test page), so the spec prints the frame rate and enforces ≥ 50 only with `FPS_CHECK=1`; measure on a visible browser. Bundle, gzip of the JS each page loads, `next build` of `origin/integration/robotics` against this branch: home, courses, dashboard, settings and the robotics pages unchanged (±0.1 KB); playground and lesson pages +3.7 to +4.8 KB (the tab bar and `useSimulation`'s robot branch, about 1 KB, and Turbopack moving the 0.9 KB `twoWheelCar` sample into the shared robot-schema chunk the workbench already loads). No page without a robot loads three.js, @react-three or Rapier's WASM; a Playwright test checks the script requests.
  - Tests: `packages/world/src/telemetry.test.ts` (sonar ray range to a wall, centre of mass, inputs, battery, force vectors, telemetry leaves the hash unchanged, attitude from quaternions, a session replay of inputs set during steps matches), `apps/web/src/features/robot/frames.test.ts`, `examples.test.ts`, `samples.compile.test.ts` (needs `COMPILER_URL`), `packages/robot/src/robotTypes.test.ts`, the sitemap and CSP tests, and `e2e/robot.spec.ts`: Run on the sample, telemetry position and step change, L298N inputs and the sonar show, the fps badge; the top-down view, overlays, timeline and replay; no WebGL falls back to 2D and still runs; the transmitter; the playground without a robot has no Sandbox tab and requests no three/Rapier script; the nav link, the learning path, the catalog per group, and every robot page renders with its parts and no broken link.
  - Known limits: poses arrive about every 16 simulated ms and are drawn as they are, without interpolation, so a run slower than real time looks stepped; the follow and first-person cameras use fixed offsets, not the robot's size; two sample robot projects exist, the obstacle avoider and the RC car (the other robot types say their sandbox comes later); a real WebGL context loss falls back to 2D until the page reloads (switching to the top-down view disposes the renderer and is not treated as a loss); the 2D view draws obstacles as squares and the robot as an arrow; the robotics courses are listed but not written.

- [ ] **T15.8 [review] Robot Builder** ([#179](https://github.com/tranvix0910/iotsprout/issues/179)) (branch `track/robotics-ui-editors`)
  - Files: `apps/web/src/features/robot/builder/` (`edit.ts`, `RobotBuilder.tsx`, `BuilderScene.tsx`, `fixtures.ts`), `apps/web/src/features/canvas/store.ts` (`setSandbox`), `Playground.tsx` (Robot tab, "New robot"), `robot/samples.ts` (`newRobot`)
  - Depends on: T15.4, T15.7
  - Done when: an e2e test builds a 2WD car from scratch, saves, reloads and runs it; the stats panel shows mass, thrust-to-weight (warning below 2) and estimated run or flight time. Size: L
  - Result: a "Robot" tab next to Circuit, World and Sandbox on robot projects, and "New robot (build it in 3D)" in the example picker (an Uno and an L298N wired, an empty robot, an empty floor). The palette lists all 171 catalog parts by category with a search box. Drag a part (or click it) and drop it on a yellow snap point in the 3D view, or pick a snap point from the "Attach" list, which is also the keyboard path; the floor places it free. A part snapped onto another uses `mount` (its matching snap kind faces the target's), so it follows its target. A wheel snapped onto a motor, servo or stepper shaft gets its own body and a revolute joint at the shaft driven by that motor, so it turns. The selected part can be moved in 5 mm steps (free parts), turned 90° about x, y or z, linked to a circuit part (a motor to an L298N/L293D/TB6612 channel, a PCA9685 output or an actuator part; a sensor to its module, which also adds the `sensorMount` the sensor bridge reads), or removed with everything snapped on it and the bodies its motor drove. Joints show their bodies, motor and input; their type and ±90° limits can be changed. Every edit goes through the canvas store, so undo works and the robot saves with the project; `wireInputs` points each driven joint at its motor's link (`l298n1:A`), and `withBattery` picks the first battery part. The spec panel shows mass, part count, the pack, thrust-to-weight (amber with a warning below 2 when the robot has rotors or thrusters) and run or flight time from `performance()`, with its assumptions.
  - Tests: `builder/edit.test.ts` builds the W1 car from scratch with the edits (snap points, two driven joints at the shafts, the battery), checks its mass against the hand-built `twoWheelCar` minus the Uno, drives it forward in Rapier, covers move, rotate, joint limits and cascading removal, and a quad whose thrust-to-weight drops below 2 as packs are added. Playwright (`e2e/robot-editors.spec.ts`): builds the car from scratch (7 parts, 2 joints), links both motors to the L298N, draws a world, exports, imports into a fresh page, and runs the compiled starter sketch: the car crosses the goal zone and stops at the custom wall. A second test shows the thrust-to-weight warning.
  - Known limits: parts are placed by snap points or 5 mm steps, not dragged freely in 3D after placing; rotation is in 90° steps; the 3D view picks parts by clicking their meshes, and a new part only shows snap points of existing parts, not of the part being dragged; custom shapes (`custom`) and sensor mount angles are not editable here; linking a motor does not check that the circuit really wires that channel.

- [ ] **T15.9 [review] World Editor** ([#180](https://github.com/tranvix0910/iotsprout/issues/180)) (branch `track/robotics-ui-editors`)
  - Files: `apps/web/src/features/robot/world-editor/` (`edit.ts`, `WorldEditor.tsx`), `packages/world/src/worldSpec.ts` (`smooth` lines, `ramps`, `gates`, `signals`, water `area`, `linePoints`, `rampCorners`, `signalAt`), `packages/world/src/world.ts` (their colliders, `ground`)
  - Depends on: T15.6, T15.7
  - Done when: an e2e test draws a line with a spline, places a wall and a goal zone, saves and reloads the sandbox. Size: M
  - Result: a "World" tab with the sandbox from above on a 10 cm grid. Tools: line (click points, Finish line; drawn and sensed as a uniform Catmull-Rom spline), wall (two clicks), obstacle, movable cube, goal zone, ramp (a wedge collider the robot drives up), gate (two posts and a bar; an elevated gate has a bottom bar too), traffic light and sign (a post and a face whose colour follows a looping script in simulated time, so colour sensors see it change; "red 5, green 4, yellow 1" sets it), water (two corners), start point, and select (click an item, click elsewhere to move it, or remove it). Terrain switches between flat and a heightfield of gentle hills (flat around the start); wind along x sets `wind`. The sample picker loads an empty floor, the line track, the maze and the other sample sandboxes. Every change goes to the project, so the world saves with it and the robot runs in it.
  - Tests: `world-editor/edit.test.ts` places every item kind and builds the result in Rapier, moves and removes items, terrain, wind and scripts, parses every sample, and grades the builder's car reaching a goal in an edited world. `packages/world` tests still pass with the new fields. Playwright: the 2WD e2e above draws a spline line, a wall and a goal, exports and imports the project and checks the counts; another test loads a sample world.
  - Known limits: items get default sizes (resize by editing the file); headings of gates, ramps and signs are 0 (along x) from the editor; wind and water are stored for the drone and boat models (T15.21, T15.23), which do not exist yet, so a car ignores them; the heightfield is one fixed hill pattern. The 3D and 2D sandbox views draw ramps, gates and lights, and lights change colour with their script; a camera model (T15.29) will see them.

- [ ] **T15.10 [review] Overlays, plots, replay** ([#181](https://github.com/tranvix0910/iotsprout/issues/181)) (branch `track/robotics-ui-scene`)
  - Files: `apps/web/src/features/robot/` (`Scene3D.tsx` and `TopDown2D.tsx` overlays, `LivePlot.tsx`, `frames.ts`, the timeline and replay in `SandboxView.tsx`), `packages/world/src/world.ts` (`forces`, input staging), `packages/world/src/session.ts` (`replay`)
  - Depends on: T15.7
  - Done when: sensor rays, thrust vectors, centre of mass, travelled path and PID plots can be toggled; a stored run replays to the same trajectory hash; Playwright check. Size: M
  - Result: four overlay switches, drawn in 3D and in the 2D view: sensor rays (each mount's axis from the telemetry, orange when it hits, green when free; line eyes as a drop to the floor), thrust vectors (every force a force model puts in `world.forces`, 5 cm per newton; empty until the rotor and wing models of T15.21 and T15.22 fill it), centre of mass (the robot's mass-weighted body centres, drawn over everything) and the path trail (the chassis positions, decimated to 2000 points, always ending at the robot). Live plots draw up to three series over the last 10 s: speed, heading, pitch, roll, height, every actuator input (motor duties, servo pulses, so a PID output reaches the plot through the driver it commands) and every ranging sensor. The timeline keeps the frames of the run (up to about 5 minutes) and scrubs the view, telemetry and plots back; "Live" follows the run again. "Check replay" sends `replay` to the worker: the session re-runs `world.recording` in a fresh world without the firmware and returns both trajectory hashes, and the panel says whether they match. To make that exact, `World.setInput` now holds inputs set during a step (the actuator bridge writes in `beforeStep`, after the motor model has read its inputs) and records them at the next step, the one that first uses them; before, a replay applied such inputs one step early. Playwright: the sample replays to `data-match="true"`.
  - Known limits: the timeline scrubs the frames that were drawn (every ~16 ms), not a re-simulation at any step; the replay check runs the whole run again in the worker, so a long run takes a moment and pauses nothing; plots auto-scale each series on its own axis; there are no PID-specific plots of setpoint and error yet: plot the input the controller drives, or print values to the serial plotter.

- [ ] **T15.11 [review] Controller and virtual RC receiver** ([#182](https://github.com/tranvix0910/iotsprout/issues/182)) (branch `track/robotics-ui-scene`)
  - Files: `apps/web/src/features/robot/gamepad.ts`, `Transmitter.tsx`; the receiver model is `packages/sim-core/src/devices/rcReceiver.ts` (PPM/SBUS, from T15.26)
  - Depends on: T15.7
  - Done when: Gamepad API and keyboard input reach a sketch as PPM or SBUS channel values, tested with a compiled sketch. Size: S
  - Result: a virtual transmitter in the Sandbox panel. With "Transmitter on" and the sandbox focused, the keyboard (W/S pitch, A/D roll, Q/E yaw, R/F throttle that holds its position and ramps at 0.8 per second, 1 arm switch, 2 mode switch) or the first connected standard-mapping gamepad (Mode 2: left stick throttle and yaw, right stick roll and pitch, A and B toggle the switches once per press, 6% dead band) moves four sticks and two switches. `channelMicros` turns them into AETR channel pulses (1000–2000 µs, 1500 centred, channels 5 and 6 at 1000 or 2000), and every 20 ms the channels that changed go to each `rc-receiver` part as `ch1`…`ch6` inputs, which the receiver model sends to the board as PPM or SBUS. Unit tests cover the mapping, clamping, the dead band, key spring-back, the throttle ramp and one toggle per press; the receiver model's own tests (`robotSensors.test.ts`) decode PPM and SBUS from compiled sketches; Playwright checks that holding D moves channel 1 to 2000 µs and back, and that 1 arms channel 5.
  - Compiled-sketch checks: the second sample robot project "Robot: 2WD RC car" (`robot/samples.ts`, `robot-rc-car`) puts an `rc-receiver` on D2 and a sketch that decodes its PPM with an interrupt and mixes channel 2 (forward) and channel 1 (turn) into the L298N. `samples.compile.test.ts` sends the transmitter's `ch1`/`ch2` input messages to `SimulationHost`: centred sticks print 1500 µs, full pitch drives the car forward more than 10 cm, full roll spins it in place by more than 15°. Playwright (`robot.spec.ts`) opens the sample, presses Run, turns the transmitter on, holds W and sees the sketch print channel 2 at 2000 µs and the telemetry x grow.
  - Known limits: only the first gamepad is read, with the W3C standard mapping (no axis calibration or remapping); keys only work while the sandbox view has focus; there is no expo, trim or channel reversing.

- [ ] **T15.12 Sandbox grading rules** ([#183](https://github.com/tranvix0910/iotsprout/issues/183)) (branch `track/robotics-ui-editors`)
  - Files: `packages/circuit/src/checkpoints.ts` (the 15 world rules, `world` and `seed` on checkpoints, `needsWorld`), `packages/grader/src/world.ts` (`worldSandbox`, `checkWorld`, one probe per rule), `packages/grader/src/grade.ts` (`GradeOptions.sandbox`), `packages/grader/src/glue.ts` (pins device models drive), `apps/web/src/features/lessons/grade.worker.ts`, `packages/content` (lesson projects keep `robot` and `world`), `content/courses/self-driving-basics/`
  - Depends on: T15.1, T15.3
  - Done when: each rule has tests with a reference and a wrong solution, run headless in `grade.worker.ts`. Size: M
  - Result: checkpoints can use `reachZone`, `noCollision`, `followLine`, `withinTime`, `pathError`, `holdAltitude`, `maxTilt`, `hover`, `passGates`, `servoAngle`, `objectInZone`, `drawingMatches`, `stayAfloat`, `depthHold` and `batteryLeft` next to the circuit rules, with a `world` (sample id or WorldSpec) the lesson grades in. When any world rule is present, `grade` hands the run to a sandbox: `worldSandbox` attaches the device models, the actuator and sensor bridges and the Rapier world, and steps CPU and world 1 ms at a time as the robot worker does; each rule's probe watches the world after every step and explains its verdict ("on the line only 6% of the time", "hit something at 1.42 s at x 0.48 m"). The circuit glue leaves pins that device models drive alone, so an HC-SR04's echo or a line sensor's outputs reach the sketch. `grade.worker.ts` loads Rapier only for checkpoints with world rules (`@iotsprout/grader/world` is a separate subpath), so circuit lessons do not grow. `checkWorld` grades world rules on scripted inputs without firmware. The lesson format gains robot projects and the world rules (`content/courses/README.md`), and the first robot lesson, "Line follower" in the new course "Self-driving basics": concept and the TCRT5000, differential-drive math, wiring with a step check, a full code walkthrough, common mistakes, going further, quiz; its reference solution passes, and the variants for swapped steering, swapped sensor wires, no steering and a missing pinMode fail, while slower speeds pass.
  - Tests: `packages/grader/src/world.test.ts` gives every rule a passing and a failing run (scripted duties, a steering plugin, or a test force for flying and floating bodies) plus missing-zone, missing-water and no-battery reasons; the content tests grade the line-follower lesson's compiled solution and variants through `worldSandbox` like the worker; Playwright (`e2e/lessons.spec.ts`) checks the lesson in the browser: the start fails its wiring check, the solution passes the step and then the lesson's 12 s run in the grade worker.
  - Known limits: the grader runs an Uno (the grader's AvrRunner), not the other boards; the geometric probes sample every 10 ms (the pen every 5 ms); `noCollision` counts contacts within 1 mm and ignores pushed objects unless `movables: true`; `servoAngle` reads the joint's geometric angle; `hover`, `holdAltitude`, `stayAfloat` and `depthHold` are tested with test forces until the rotor and hull models (T15.21, T15.23) exist; a 12 s robot run takes about 4 s to grade on a laptop.

- [x] **T15.13 Basic wheeled vehicles** ([#184](https://github.com/tranvix0910/iotsprout/issues/184)) (branch `track/robotics-wheels`)
  - Files: `packages/robot/src/wheeled.ts` (W1 variants, W2, W12, W13), `robotTypes.ts` (`example`, course `robot-vacuum-and-agv`); `packages/world/src/sandboxes/wheeled.ts`, `worldSpec.ts` (`tags`), `sensors/bridge.ts` (`mountPose` on any body, `rfid`, cliff IR), `telemetry.ts`, `wheeled.test.ts`; `packages/circuit` (`line-sensor-5` part, `coverage` world rule), `packages/sim-core/src/devices/models.ts` (`line-sensor-5`); `packages/grader/src/world.ts` (`coverage` probe); `apps/web/src/features/robot/` (`wheeledSamples.ts`, `wheeledSketches.ts`, `wheeledLessons.ts` and its `.gen.test.ts`, `wheeled.compile.test.ts`), `app/robotics/[robot]/page.tsx`; `content/courses/self-driving-basics/` (7 lessons), `content/courses/robot-vacuum-and-agv/` (4 lessons); `apps/web/e2e/robot-wheeled.spec.ts`
  - Depends on: T15.2, T15.3, T15.7, T15.12
  - Done when: W1, W2 and W12 with procedural visuals and A1–A3 behaviours run in the sandbox; the "Self-driving basics" course has a reference and a wrong solution per lesson and a test proves the grader passes the first and fails the second. Size: M
  - Result: robots built from catalog parts, so the Scene3D and 2D views draw them procedurally like every other robot: the W1 2WD car with a 3- or 5-eye line bar, a front sonar, a sonar on an SG90 pan head (a second body on a servo joint; the sensor mount follows it with the new `body` field), or side and front sonars; W2 on the 4WD chassis with two TT motors per L298N channel; W12, a round vacuum on N20 motors with a bumper box and two downward IR cliff sensors at the front edge; W13, a 4WD AGV on JGA25 motors with a QTR-8RC and an RC522 facing the floor. Worlds: three line tracks (rounded rectangle, smooth S-loop, hairpins and zig-zag), a 3 × 3 m obstacle room, a wall-following corridor, a living room with sofa, table legs, armchair and an open stairwell edge between banisters, and a warehouse with two shelf rows, an aisle loop and four RFID floor tags (`WorldSpec.tags`, read by the sensor bridge into sim-core's Mfrc522 card). A new world rule `coverage` scores the share of a zone the robot's footprint swept. Seven starter projects (circuit, robot, world, sketch), opened from the W1, W2, W12, W13, A1, A2 and A3 pages: drive a square, 4WD spin, PD line follower on 5 eyes, scanning-sonar avoider (ENA moves to pin 6 because Servo.h takes Timer1), wall follower, bump-and-turn vacuum that stops at the stairs, and an AGV that follows the aisle and prints every tag. Robot pages link their starter and their written courses. Courses: "Self-driving basics" (drive straight and stop, turn a square, the existing 3-eye line follower now lesson 3, five eyes and P steering, PID on the hard track, scan and avoid, wall following) and "Robot vacuum and warehouse AGV" (bump and turn, cliff sensors, follow the aisle with a QTR-8, stop at station B by RFID UID).
  - Tests: `packages/world/src/wheeled.test.ts` (every robot level at rest, drives straight, spins on the spot; vacuum bumper and cliff edge distance; the servo-turned sonar sees the wall it points at; side sonar range; RC522 holds a card only over the tag; every sandbox builds); `packages/grader/src/world.test.ts` (`coverage` passes a lawn-mower sweep and fails one pass); `apps/web/src/features/robot/wheeled.compile.test.ts` (with `COMPILER_URL`: each compiled starter graded in its sandbox with world rules and serial checks); `wheeledLessons.gen.test.ts` (lesson files on disk match their generator); `packages/content` grades every lesson's solution, start and variants (each lesson has at least one wrong variant that fails with the expected reason, and some have a second correct one that passes); Playwright `e2e/robot-wheeled.spec.ts` opens each robot page, follows "Open the starter project", runs it in the Sandbox and checks from the telemetry that the robot moves and turns as promised and prints its serial lines.
  - Known limits: the lesson projects are generated from the starter projects (`WRITE_LESSONS=1`), the texts and checkpoints are written by hand; tuning was done in the simulator, so real cars need their own TURN_MS and gains; wheels have no tyre slip model yet (T15.14), so the 4WD skid turn is plain Coulomb friction; the vacuum's casters sit 1.5 mm above the wheels so the wheels carry the weight, a stand-in for the spring suspension real vacuums have; RFID and cliff-sensor limits are in `packages/world/README.md`; a robot resting with a wall in contact is not always reported by `noCollision` (contacts deeper than 1 mm count), so lessons check stopping with `reachZone` and `stay`; the content tests now take several minutes because every robot lesson variant runs 8–45 simulated seconds; the scanning avoider turns for a random 0.2–0.6 s because a fixed turn can trap it swinging between two corner walls (that showed up once servo robots got 16 solver iterations in T15.16), so its path depends on `random()`'s fixed unseeded sequence.
  - CI fix (review of PR #220): the `playground-run-loop` job timed out in `e2e/robot.spec.ts` on software WebGL. A profile showed the part palette (about 200 part previews) re-rendering on every serial line and sim frame while the Sandbox ran; under 6x CPU throttling the page locked up. `Palette` is now `memo`ised (6x throttle: from no response to 26 s). The transmitter kept its 20 ms interval in an effect keyed on a `receivers` array the playground rebuilds every render, so a busy page restarted the interval before it fired; it now reads `receivers` and `send` through a ref.

- [ ] **T15.14 [review] Ackermann vehicles** ([#185](https://github.com/tranvix0910/iotsprout/issues/185)) (branch `track/robotics-ackermann`)
  - Files: `packages/world/src/forces/` (`steering.ts`, `tire.ts`, `suspension.ts`, `car.test.ts`, `joints.ts` linkage), `packages/world/src/world.ts` (tyres, struts, differential share), `packages/world/src/sandboxes/roads.ts`, `packages/robot/src/cars.ts`, `packages/robot/src/spec.ts` (`spring`, `ackermann` on joints), parts in `packages/robot/src/catalog/ground.ts`, `packages/robot/src/robotTypes.ts` (W3, W4, W11), `apps/web/src/features/robot/` (`carSamples.ts`, `carSketches.ts`, `carCourse.ts`, `carCourse.gen.test.ts`, `cars.compile.test.ts`), `apps/web/src/app/robotics/[robot]/page.tsx`, `apps/web/e2e/cars.spec.ts`, `content/courses/car-like-steering/`
  - Depends on: T15.13
  - Done when: W3, W4 and W11 with the `tire` model and suspension; the "Car-like steering" course is graded like T15.13. Size: M
  - Result: a joint can carry `ackermann: { wheelbase, maxSteer }` (servo-driven knuckles) and `spring: { stiffness, damping }` (prismatic struts). `servoPlugin` takes a linkage: each knuckle turns to atan(L·tan δ / (L + z·tan δ)) for the servo's bicycle-model angle δ, so both front wheels share one turning centre. `suspensionPlugin` applies F = −k·x − c·v at each strut's anchors. A DC motor part driving several joints is a differential: each joint gets 1/n of its damping (`Wheel.motor.share`). Wheels of kind `tire` get `tirePlugin`: the contact friction follows the simplified Pacejka curve D·sin(C·atan(B·σ)) (B 12, C 1.3) on the combined slip σ, flat at the peak while gripping and falling once sliding. Samples (`cars.ts`): `ackermannCar` (W3, 1/16, 180 mm wheelbase, 744 g), `raceCar` (W4, 1/10, ESC input, 110 mm tyres, 1.86 kg) and `carWithTrailer` (W11, ball hitch, free trailer axle). New parts: `knuckle-steering`, `knuckle-steering-10`, `strut-coilover`, `strut-coilover-10`. Sandboxes: `street` (a lane loop block with two crossings, scripted traffic lights, a stop sign, houses), `parking-lot` (curb, parked cars, a 65 cm parallel space and a free bay), `race-track` (a 12 × 6 m smooth loop). Starters on the /robotics pages (`robot-ackermann`, `robot-race-car`, `robot-trailer`, plus `robot-lane-keeping`, `robot-traffic-lights`, `robot-parking`), each an Uno with the servo on D10 and the L298N (ENA on D6: Servo.h takes Timer1) or an ESC. Course "Car-like steering and autonomous driving": 1 Ackermann figure eight (geometry, bicycle model, the Timer1 clash), 2 PD lane keeping on a QTR-8RC (graded by `pathError` against the lane centre: mean 0.8 cm, worst 2.7 cm), 3 traffic lights (T15.19), 4 parallel parking (T15.19). The lesson JSON is generated from `carCourse.ts` and checked against it, so lessons and starters run the same code.
  - Measured: knuckles at 20° bicycle angle 24.0° / 17.9° (Ackermann 23.99° / 17.12°); circles 6–14% wider than L / tan δ (the contact creeps, like a tyre's slip angle); sag 3.6 mm per corner; the race car holds the bicycle radius at 1.6 m/s and runs more than twice as wide at 0.8 duty, lateral acceleration capped below μg; a 12–20 s car run grades in 7–11 s on a laptop.
  - Tests: `forces/car.test.ts` (Ackermann and bicycle hand values, the magic formula's peak and tail, strut force, W3 mass, sag, straight driving, knuckle angles, circle radius and the differential, the trailer following, the race car sliding wide); `cars.compile.test.ts` runs every starter compiled through `SimulationHost` (figure eight turns both ways, lane error under 3 cm, stop at red and go on green, parked in the gap, race car over 2 m/s, trailer reversing); the content tests grade every lesson's solution, start and variants (wrong sign, too weak, D9 timer clash, one direction only, runs the red, never goes, no counter-steer, first arc too long; `p-only` passes); Playwright `e2e/cars.spec.ts` opens each starter from its page and checks it moves as expected, and grades the parking lesson in the browser.
  - Known limits: below the peak the tyre grips like a rigid contact (no cornering stiffness), and the friction is isotropic (no friction ellipse); the strut is linear with one damping rate; the steering linkage is ideal, the servo drives each knuckle with its full torque; the race car's ESC throttle (0–1) drives the brushed 540 model as a duty, so it has no reverse or brake; the starters and the parking lesson are open loop (timed arcs and loops) and tuned to this car's speed and the solver settings (the parking arcs clear the curb by about 3 cm; the T15.16 merge, with 16 solver iterations for servo robots and no self-collision, moved the tail 2 cm and the arcs were retuned to 1.0 s and 1.15 s); the trailer starter shows the jackknife but has no hitch-angle sensor, so the trailer-reversing lesson is not written; there is no race-track lesson yet; light faces are 4 cm boxes, so the colour sensor must stop within a lamp's width.

- [ ] **T15.15 Special wheels** ([#186](https://github.com/tranvix0910/iotsprout/issues/186))
  - Files: `packages/world/src/forces/rollerWheel.ts`, `track.ts`, `content/courses/special-wheels/`
  - Depends on: T15.13
  - Done when: W5, W6 and W7 move as their kinematics predict (Mecanum strafe, kiwi rotation, tank skid) in tests; the "Special wheels" course is graded. Size: M

- [x] **T15.16 Legged robots** ([#187](https://github.com/tranvix0910/iotsprout/issues/187)) (branch `track/robotics-legged`)
  - Files: `packages/robot/src/` (`legged.ts`, `gait.ts`, `legged.test.ts`, `leg-biped-otto` in `catalog/actuators.ts`, `loop` joints in `spec.ts`, L1–L6 in `robotTypes.ts`), `packages/world/src/` (`world.ts`: solver iterations and robot collision groups, `legged.test.ts`), `apps/web/src/features/robot/` (`leggedSamples.ts`, `leggedSketches.ts`, `legged.compile.test.ts`, `samples.ts`), `apps/web/src/app/robotics/` (starter button and course links on the robot pages, course links on the hub), `content/courses/legged-robots/` (5 lessons), `apps/web/e2e/legged.spec.ts`
  - Depends on: T15.2, T15.5
  - Done when: a 1-day spike first: L3 walks straight and stable on Rapier, otherwise MuJoCo WASM is evaluated; then L1–L6 walk with their gaits and the "Legged robots" course is graded. Size: L
  - Result: **Spike result: go, Rapier is enough; MuJoCo WASM was not needed.** With Rapier's default 4 solver iterations, a chain of servo joints sagged by up to 25° under the hexapod's weight and the Jansen linkage lost 40% of its stride. Raising the solver to 16 iterations (only for robots with servo joints or closed loops, `LEG_SOLVER_ITERATIONS`) holds every leg within 3° of its set point. Robot colliders now never collide with each other (collision groups), so a leg folding past the body cannot jam it. The PCA9685 model from T15.2 drives the legs: a PCA9685 leg's joint input is its channel (`pca1:0`). New robot builders in `packages/robot`, all from catalog parts, with procedural 3D from their part geometry (no models): `ottoBiped()` (L1, 4 SG90 on board pins, hips about the vertical, ankles about the forward axis), `quadruped8()` (L3, 8 SG90 on a PCA9685), `robotDog()` (L4, 12 MG996R with abduction joints and an MPU6050), `hexapod()` (L5, 12 SG90, coxa and femur per leg) and `jansenWalker()` (L6, one JGA25 on an L298N turning a crank with four pins, eight 11-link Jansen legs at 1 unit = 1 mm, 73 joints). A joint with `loop: true` closes a kinematic loop (its child already has a parent joint); the joint limit went from 64 to 128 for the walker. `gait.ts` holds the math the lessons teach, as plain functions: 2-joint forward and inverse kinematics (`legFk`, `legIk`, law of cosines, out-of-reach targets clamped to the reach circle), 3-joint IK (`leg3Ik`, abduction then the 2-joint case), the duty-factor gait (`gaitFoot`, `QUAD_GAITS` crawl and trot), the Otto gait table (`OTTO_WALK`, `gaitTableAt`) and the Jansen linkage solved circle by circle (`circleMeet`, `jansenLeg`, Jansen's "holy numbers"). Five ready-to-run starters (`robot-otto`, `robot-quadruped`, `robot-dog`, `robot-hexapod`, `robot-jansen`: circuit, robot, a walking floor with a goal zone, and an Arduino sketch that drives the PCA9685 register by register with Wire) open from the L1, L3, L4, L5 and L6 pages, which now link the course. L2 (6–10 DOF biped) is listed with no starter. The "Legged robots" course: Otto biped (servos, kinematic chains, static stability, gait tables with interpolation), quadruped crawl (PCA9685 registers, FK and IK of a 2-joint leg, duty factor and phases), robot dog trot (3-joint IK, dynamic gaits, gyro integration and aliasing, proportional steering by stride), hexapod tripod (tripod stability, normalised gaits) and the Jansen linkage (closed chains, circle intersection, the foot path, the L298N), each graded in its sandbox with `withinTime`/`reachZone`, `maxTilt` and `pathError`.
  - Tests: `packages/robot/src/legged.test.ts` (FK by hand, IK undoes FK, reach clamping, 3-joint IK, Servo.h pulse range, duty factor and crawl/trot phases, every Jansen link keeps its length over a crank turn, the flat stroke and lift, catalog masses, one PCA9685 channel per leg servo, a second parent joint must be a loop); `packages/world/src/legged.test.ts` drives the robots through world inputs: L3 crawls more than 1 m in 15 s within 0.15 m of the line and 10° of level, the trot is more than twice as fast, L4 trots 1 m, L5 walks 1 m with the tripod gait, heading within 15° and tilt under 8°, servo legs hold their set point under load within 3°, L1 walks more than 25 cm with its gait table and stands still at 90°, L6 walks 10–16 cm per crank turn; `legged.compile.test.ts` (with COMPILER_URL) compiles every starter and walks it through `SimulationHost`, the PCA9685 and the actuator bridge (quadruped and hexapod 1 m, dog 1 m, Otto 20 cm, Jansen 50 cm in 5 s); the course tests grade every lesson's solution (passes), start and wrong variants (fail with the listed rules); `e2e/legged.spec.ts` opens each starter from its /robotics page, runs it in the browser and checks the robot moves forward without falling, checks the course links, and grades the hexapod lesson with Check my work.
  - Known limits: servo joints are Rapier position motors with the servo's speed and torque limits, no gear backlash, no deadband and no compliance; feet are rubber spheres or boxes with Coulomb friction, so slip is all-or-nothing and the crawl makes about 10% less than its stride; the robot dog's sketch holds its abduction at 0° (the 3-joint IK is taught but not graded); the hexapod walks on flat ground only (no slope world yet); the Jansen walker advances about 13 cm per crank turn (riding on the lowest foot through a turn gives 137 mm by hand; it is more than the 37 mm flat stroke because the body moves at the feet's speed while each foot covers its stroke in under half a turn), its legs are rigid acrylic with frictionless pins, and it drifts up to about 45° in heading over 8 s on some floors (a symmetric linkage on Coulomb contacts), so the starter floors have walls at their edges; L2 has no robot, starter or lesson yet; the Mega robots (L4, L5) run on an Uno in the sandbox, as the grader and sandbox are AVR and only the I2C pins differ (A4/A5 here, D20/D21 on a Mega); the Adafruit PWM Servo Driver library is not in the compiler image, so the sketches write PCA9685 registers with Wire.

- [ ] **T15.17 Arms and fixed machines** ([#188](https://github.com/tranvix0910/iotsprout/issues/188))
  - Files: `packages/world/src/` (gripping, conveyor, pen strokes, deposition), `content/courses/robot-arms/`, `content/courses/plotters-pan-tilt/`, `content/courses/puzzle-robots/`
  - Depends on: T15.2, T15.5, T15.12
  - Done when: R1–R13 run in the sandbox: gripper picks by friction, conveyor carries objects, pen strokes and printed layers appear, the R13 cube solver and chess robot move pieces; each course is graded. Size: L

- [ ] **T15.18 Balance lessons** ([#189](https://github.com/tranvix0910/iotsprout/issues/189))
  - Files: `content/courses/balance-control/`
  - Depends on: T15.13, T15.14
  - Done when: W9, W15, R11 and R12 reference PID solutions balance for 10 s; a wrong tuning falls and fails the grade. Size: M

- [ ] **T15.19 Advanced self-driving** ([#190](https://github.com/tranvix0910/iotsprout/issues/190)) (A4–A6 on `track/robotics-navigation`, A10 and A11 on `track/robotics-ackermann`)
  - Files: `packages/robot/src/navigation.ts` (micromouse, odometry car, follower car), `packages/robot/src/catalog/ground.ts` (`chassis-micromouse`), `packages/world/src/sandboxes/maze.ts` (centre goal), `packages/world/src/sandboxes/navigation.ts` (`odometryFloor`, `followTrack`), `packages/circuit/src/checkpoints.ts` and `packages/grader/src/world.ts` (`stopAt`, `followDistance`, `visitZones`), `apps/web/src/features/robot/navigationSamples.ts`, `navigationSketches.ts`, `content/courses/localisation-and-mazes/`
  - Depends on: T15.13, T15.26
  - Done when: A4–A6, A10 and A11 lessons are graded (maze solved, odometry error, parking without collision, stop on red). Size: M
  - Result: three starters open from their /robotics pages (`RobotType.example`, the "Open the starter project" button). A4: a 100 × 56 mm Micromouse on two N20 motors with 43 mm wheels, two skids, three HC-SR04s, two encoders and an MPU6050, in a seeded 16 × 16 maze (`maze({ goal: "center" })` opens the 2 × 2 goal square). Its sketch keeps a wall map with 4 bits per cell, floods distances from the goal with a queue after every cell, drives one cell on a running encoder target with gyro heading hold and side-wall centring, stops 4 cm from a wall ahead, and turns by the gyro. It solves the seeded maze (seed 5) in about 78 simulated seconds. A5: the W1 car with encoders dead-reckons its pose (midpoint rule) and stops 2.6 cm from (1 m, 0.5 m left); the track width is calibrated to 17 cm because the wide tyres scrub (15 cm on the ruler leaves it 6 cm off). A6: two sonars turned 15° out keep the car behind a scripted walker that goes 1.2 m straight and then curves left. New world rules: `stopAt` (still for `stillMs` within `maxError` of a point, with the error in cm), `followDistance` (centre-to-centre distance to a scripted object within a band for a share of the time) and `visitZones` (goal zones in order). Course "Localisation and mazes": odometry (encoders, quadrature, the odometry equations, calibration, drift), follow a target (HC-SR04 timing, crosstalk, two P controllers, tuning) and Micromouse flood fill on a 6 × 6 maze (`micromouse-6`, seed 4), each with concept, math, wiring, code walkthrough, common mistakes, going further and a quiz.
  - Tests: `apps/web/src/features/robot/navigation.compile.test.ts` (COMPILER_URL) compiles each starter and runs it in `SimulationHost` with the bridges: the micromouse prints "goal" and stops inside the middle 2 × 2 cells of the 16 × 16 maze; the odometry car stops within 5 cm; the follower ends in the walker's curve; `packages/grader/src/world.test.ts` passes and fails each new rule; `packages/world/src/navigation.test.ts` (seeded centre-goal maze stays connected, micromouse drives straight); `packages/robot/src/navigation.test.ts`; the content tests grade every lesson's solution (pass), start (fail) and variants (wrong wheel size, uncalibrated track, swapped turn sign, set point too close, no steering, never sensing walls, picking the farthest cell: all fail with their reasons); Playwright `e2e/robot-navigation.spec.ts` opens each starter from its robot page, runs it and checks the robot moves as its job needs, and that the pages link their course.
  - Known limits: the 16 × 16 maze takes about 80 s of exploring, over the grader's 60 s run limit, so the lesson grades a 6 × 6 maze; the mouse explores once and stops (no speed run); sonar walls are read only in cell centres; `followDistance` measures centre to centre, not the gap; the walker stops at the end of its path; TCS34725, the street and car park sandboxes and A10, A11 are not built.
  - A10 and A11 (`track/robotics-ackermann`, with T15.14): the `street` and `parking-lot` sandboxes, starters `robot-traffic-lights` (TCS34725 on the car's right edge, colour ratios, a waiting state, an active brake) and `robot-parking` (side and rear HC-SR04, gap timing, a two-arc state machine), and lessons 3 and 4 of `content/courses/car-like-steering/` graded by `withinTime` (crossing only after the light turns green) and `reachZone` with `stay`, `noCollision` and `maxTilt`.

- [ ] **T15.20 Outdoors and GPS** ([#191](https://github.com/tranvix0910/iotsprout/issues/191)) (branch `track/robotics-navigation`)
  - Files: `packages/world/src/sandboxes/navigation.ts` (`gpsPark`, `marsTerrain`), `packages/world/src/forces/differential.ts`, `packages/robot/src/navigation.ts` (GPS rover, rocker-bogie), `packages/robot/src/spec.ts` (`differential`), `packages/robot/src/catalog/ground.ts` (`rocker-arm`, `bogie-arm`, `knuckle-rover`), `packages/grader/src/world.ts` (`visitZones`, `wheelsOnGround`), `apps/web/src/features/robot/navigationSamples.ts`, `content/courses/outdoor-autonomous-vehicles/`
  - Depends on: T15.3, T15.26
  - Done when: A7 waypoint navigation and W8 rocker-bogie on rough terrain are graded; the compass reading follows the robot heading in tests. Size: M
  - Result: A7: the W1 car on a 2S LiPo with a NEO-6M (noise 0.4, about 1 m CEP) and a QMC5883L on a 10 cm mast, in a 16 × 16 m park with a geographic origin on the Champ de Mars, three 1 m waypoint zones and trees and a bench. Its sketch parses `$GPRMC`, works out bearing and distance on a flat-Earth approximation with cos(latitude), steers by the compass and visits the three waypoints in order in about 24 s. W8: a six-wheel rocker-bogie (rocker and bogie arms on free revolute joints, six N20 wheel motors on the L298N's two channels, four MG90S corner servos, a compass) on a seeded Mars heightfield (two octaves of value noise and seeded rocks up to 3.5 cm, flat around the start, a rim wall). The rockers are linked by a differential: a torsion spring and damper on the sum of the two rocker angles, equal torques on both rockers and the opposite on the body. The rover holds east with corner steering and crosses the finish 2 m away in about 4.7 s with all six wheels down. The QMC5883L model and its heading test came with T15.3. Course "Outdoor autonomous vehicles": GPS waypoints (NMEA, degrees and minutes, cos(latitude), bearing, arrival radius vs GPS error, calibration) and the rocker-bogie (how rocker and bogie keep six wheels down, the differential, corner steering, heading hold).
  - Tests: `packages/world/src/navigation.test.ts` (differential torque signs and damping, rockers level on the flat, Mars terrain seeded, rough and flat at the start, the GPS park's zones and geo origin, the rover holds its line over the rocks); `packages/grader/src/world.test.ts` (`wheelsOnGround` passes the rover on the rocks and fails a 2-wheel car asked for six; `visitZones` in order, out of order, missing); `navigation.compile.test.ts` (COMPILER_URL: the GPS rover enters the three zones in order, the rover reaches the finish upright); the content tests (GPS solution passes, swapped steering fails, a missing cos(latitude) still passes; rover solution passes, swapped steering and too-slow fail); Playwright `e2e/robot-navigation.spec.ts`.
  - Known limits: the differential is a stiff spring, not an exact constraint, and ignores the bar's mass and friction; the terrain is one heightfield (no loose sand, no wheel sinkage, rocks are smooth bumps); the rover stops on time instead of measuring distance; the W8 starter runs on an Uno (the grader and sandbox run AVR) instead of the plan's Mega; magnetic north is true north and the compass is not tilt-compensated; the flat-Earth bearing is fine over a park, not over kilometres.

- [ ] **T15.21 Multirotor drones** ([#192](https://github.com/tranvix0910/iotsprout/issues/192))
  - Files: `packages/world/src/forces/rotor.ts`, `wind.ts`, ESC model, `content/courses/drones-first-flights/`
  - Depends on: T15.2, T15.3
  - Done when: D1–D7 and D12 fly; the reference solution holds 1 m ± 10 cm altitude for 10 s; a wrong PID falls and fails the grade. Size: L

- [ ] **T15.22 Aircraft and helicopters** ([#193](https://github.com/tranvix0910/iotsprout/issues/193))
  - Files: `packages/world/src/forces/wing.ts`, `rotorHead.ts`, `content/courses/aircraft-helicopters/`
  - Depends on: T15.21
  - Done when: D8–D11 fly, including the D11 VTOL transition and stall above ~15°; the course is graded. Size: L

- [ ] **T15.23 Surface water** ([#194](https://github.com/tranvix0910/iotsprout/issues/194))
  - Files: `packages/world/src/forces/` (`buoyancy`, `thruster`, `sail`, `fin`), water shader, `content/courses/boats-underwater/`
  - Depends on: T15.5
  - Done when: S1–S4 and S6 float and move as the models predict in tests; the boat lessons are graded. Size: L

- [ ] **T15.24 Underwater** ([#195](https://github.com/tranvix0910/iotsprout/issues/195))
  - Files: MS5837 model, 3-axis drag
  - Depends on: T15.23
  - Done when: the S5 ROV holds depth ± 5 cm in the reference solution; a wrong one fails `depthHold`. Size: M

- [ ] **T15.25 Competitions** ([#196](https://github.com/tranvix0910/iotsprout/issues/196))
  - Files: built-in opponent AI, `content/courses/competitions/`, leaderboard
  - Depends on: T15.13, T15.21
  - Done when: W14 sumo with a built-in opponent, line racing and drone gate racing are graded and ranked deterministically. Size: M

- [x] **T15.26 New sensor models** ([#197](https://github.com/tranvix0910/iotsprout/issues/197)) (branch `track/robotics-core-sensors`)
  - Files: `packages/sim-core/src/devices/` (`vl53l0x.ts`, `vl53l1x.ts`, `compass.ts`, `ms5837.ts`, `ina219.ts`, `tcs34725.ts`, `robotSensors.ts`, `rcReceiver.ts`, `lidar.ts`, `uart.ts`, `robotSensors.test.ts`), `packages/circuit/src/parts/catalog/robotSensors.ts`, examples in `apps/web/src/features/examples/`, `apps/web/e2e/robot-sensors.spec.ts`
  - Depends on: —
  - Done when: each model follows its datasheet, has unit tests and an example, like the Phase 14 models. Size: M
  - Result: chip models, each with its register map or protocol from the datasheet: **VL53L0X** (single, back-to-back and timed ranging, 33 ms budget, RESULT_INTERRUPT_STATUS and the 0x1E range, factory pages for ST's init sequence; 30–2000 mm, else 8190), **VL53L1X** (16-bit registers, model ID 0xEACC, single and continuous ranging, active-low interrupt bit, the result block with the API's 2011/2048 gain undone, short/medium/long range limits), **QMC5883L** (0x0D, ODR 10–200 Hz, ±2/±8 G, DRDY, OVL, DOR, ROL_PNT), **HMC5883L** (0x1E, X/Z/Y order, eight gains, single and continuous mode, −4096 overflow, "H43"), **MS5837-30BA** (PROM with CRC-4, D1/D2 conversions at OSR 256–8192 with their conversion times, raw values found by inverting the datasheet's first and second order compensation in BigInt), **INA219** (all six registers, PGA clipping, the CAL-based current and power, reset), **TCS34725** (command byte, PON/AEN, ATIME integration of 2.4 ms per step, four gains, saturation at 1024 × cycles), **IR obstacle** (FC-51, LOW within the trimmer's 2–30 cm), **QTR-8RC / QTR-8A** (RC decay time from 80 µs white to 2.5 ms black after the pin turns to input, A as a voltage; LEDON off reads black), **wheel encoder** (20-slot optical or a quadrature Hall encoder, edges spread over each ms), **limit switch** (active-low SIG), **RC receiver** (PPM 8 channels in a 22.5 ms frame with 300 µs separators; SBUS 25-byte frames at 100000 8E2 every 14 ms, inverted by default, FrSky value mapping, lost-frame and failsafe flags), **wind sensor** (the weather meter's 16-position vane resistor table on a 10 kΩ pull-up and 2.4 km/h per anemometer closure per second), and **RPLIDAR A1** (from Slamtec's published protocol document LR001: request packets, response descriptors, GET_INFO, GET_HEALTH, GET_SAMPLERATE, SCAN/FORCE_SCAN/EXPRESS_SCAN, STOP, RESET, 5-byte standard samples at 2000 a second and 5.5 Hz rotation, MOTOCTL). `UartTx`/`UartRx` (`uart.ts`) are a shared module UART: bytes go into a hardware UART paced at the line rate, or are bit-banged (8N1, 8E2, inverted) on other pins; the GPS uses it now. `ModelRunner.writeSerial` takes raw bytes and `onSerial` lets modules hear the sketch.
  - Each chip: a compiled-fixture unit test with its real library (Pololu VL53L0X and VL53L1X, Blue Robotics MS5837, Adafruit INA219 and TCS34725; the compasses, QTR, encoder, PPM, SBUS, wind and lidar sketches use plain Wire, pulse timing, interrupts or Serial1), a palette part drawn by IoTSprout with properties panel inputs, the `DEVICE_MODELS` run-loop wiring, a starter example (12 examples, compiled and run in `examples.compile.test.ts`) and a Playwright check (`e2e/robot-sensors.spec.ts`, 10 tests). The compiler image adds VL53L0X 1.3.1 (MIT and BSD-3-Clause), VL53L1X 1.3.1 (BSD-3-Clause), BlueRobotics MS5837 1.1.1 (MIT), Adafruit INA219 1.2.3 and Adafruit TCS34725 1.4.4 (BSD-3-Clause), with their licence texts in `scripts/notices/`.
  - Known limits: per model in each file's header. In short: the ToF chips report `distance` with no signal-rate or ambient model and a fixed timing budget; the compasses have no hard/soft-iron distortion unless the sandbox adds it; the MS5837 02BA variant is not modelled; the INA219 has no conversion time or averaging; the TCS34725 sees three flat spectral bands; the encoder caps at 50 edges per ms; SBUS on a hardware UART reaches it as data bytes (parity is not checked by the simulated UART); the lidar's express scan sends standard samples and its motor speed is fixed. The lidar's occupancy-grid lesson is T15.28.

- [ ] **T15.27 Several robots in one sandbox** ([#198](https://github.com/tranvix0910/iotsprout/issues/198))
  - Files: `packages/world`, `packages/sim-core` (one CPU per robot), MQTT bridge
  - Depends on: T15.1, T15.7
  - Done when: two or more robots share one `world` and talk over MQTT; A13 platooning and D13 drone swarm lessons are graded. Size: L

- [ ] **T15.28 360° lidar** ([#199](https://github.com/tranvix0910/iotsprout/issues/199))
  - Files: lidar UART model + raycasts, `content/courses/lidar-mapping-cameras/`
  - Depends on: T15.3
  - Done when: a sketch decodes the UART packets; the occupancy grid and A\* lesson (A8) is graded. Size: M

- [ ] **T15.29 Virtual camera** ([#200](https://github.com/tranvix0910/iotsprout/issues/200))
  - Files: OffscreenCanvas renderer in the worker, MQTT image path
  - Depends on: T15.7, T15.27
  - Done when: A9 lane keeping and A12 behaviour cloning run; without rendering support camera lessons show a clear error and do not hang. Size: L

- [x] **T15.30 ESP32 lockstep and I2C** ([#201](https://github.com/tranvix0910/iotsprout/issues/201)): spike done, **no-go**
  - Files: `services/esp32-sim/spike/` (`lockstep_spike.py`, `lockstep.ino`), `services/esp32-sim/README.md`, `apps/web/src/features/canvas/Playground.tsx` (ESP32 note), `apps/web/e2e/boards.spec.ts`, `docs/ROBOTICS-PLAN.md`
  - Depends on: T15.1
  - Done when (the no-go branch): the measurements and the decision are written down, and the UI says which boards can run real-time robots. Size: L (spike: M)
  - Spike setup: Espressif QEMU 9.2.2 (`esp_develop_9.2.2_20261109`, the binary in the esp32-sim image, unmodified), ESP32 machine, arduino-esp32 3.3.13 sketch, Docker on an Apple-silicon Mac, `--cpus 1` and `--cpus 2`. Reproduce with `services/esp32-sim/spike/lockstep_spike.py` (instructions at its top).
  - What was tried and measured:
    - Free-running QEMU (today's service): 0.95–1.0x real time, but not deterministic; two runs of the same firmware report different `millis()` values and loop counts at the same point.
    - `-icount shift=N,sleep=off`: `millis()` follows instruction count, but runs are only deterministic once QEMU starts halted (`-S`). Even then they split into two repeatable outcomes (boot offset 500 vs 540 ms), seemingly because of timing during startup on the host side. `-seed` and `-rtc clock=vm` did not change this. shift=0 is far too slow (0.05–0.08x); shift 2–6 boots at 1–3x.
    - QMP `stop`/`cont` (the plan's idea): 0.28 ms per pair, but QMP has no "run N instructions" or "run until virtual time T" command, so a pause lands at a wall-clock moment, not at a simulated millisecond. It cannot give a 1 ms lockstep.
    - QEMU gdbstub (`-gdb`, GDB remote protocol, still an unmodified separate process): the sketch calls a fixed label once per simulated ms; the host breaks there, reads `millis()`, writes a sensor value into RAM and sets PC past the label. This **works exactly** (3000 of 3000 steps on consecutive milliseconds, values reach the sketch) but costs a median 2.1–2.4 ms of wall time per 1 ms step: **0.42–0.56x real time** at shift 3–6, 1 or 2 CPUs. Syncing every 5 ms reaches 1.0x, which breaks the 1 ms physics contract (`packages/world`, fixed 1 ms step) and is still single-session on a 2-CPU box.
  - Decision: no lockstep, so no shim `Wire`. A Wire shim without lockstep would read sensor values that are stale by a non-deterministic amount, which makes graded robot lessons flaky. Robots, drones and other fast control loops run on the Uno, Nano, Mega and Pico, which run inside the simulation worker in lockstep with physics. The ESP32 stays the board for WiFi/MQTT lessons (Phase 11) and for robots that only exchange slow telemetry over MQTT (T15.27).
  - UI: when an ESP32 board is selected, the playground toolbar says "ESP32 runs on a server, not in step with the 3D physics. For robots, drones and other fast control loops, use the Uno, Nano, Mega or Pico." Playwright: `e2e/boards.spec.ts` (Uno shows no note; with `ESP32_SIM_URL`, the ESP32 shows it).
  - Known limits / what could reopen it: a QEMU plugin or a patched QEMU could sync without the gdb round trip, but plugins are built against QEMU's GPL headers and patching breaks the "unmodified separate process" boundary, so neither is acceptable here. A faster host (the numbers are from a 2-CPU Docker VM) or batching 2 ms steps would not reach the 1 ms step at 1x. The `R`/`H` UART1 heartbeat protocol in the shim is unchanged. TODO for the robot sandbox tracks: hide or disable ESP32 boards in the robot board picker, with the same message, when that picker exists.

- [ ] **T15.31 [review] Performance, accessibility, security** ([#202](https://github.com/tranvix0910/iotsprout/issues/202))
  - Files: `packages/robot` and `packages/world` limits, `apps/web/src/features/robot/`
  - Depends on: T15.7
  - Done when: keyboard camera controls and screen-reader telemetry; zod limits on bodies, joints and rays so one project cannot hang the worker; a time budget per physics step, all tested. Size: M

- [ ] **T15.32 [review] Procedural 3D visuals** ([#203](https://github.com/tranvix0910/iotsprout/issues/203))
  - Files: `apps/web/src/features/robot/meshes/`
  - Depends on: T15.7
  - Done when: every part in the catalog has a procedural mesh from primitives (no downloaded models), with shared materials and a light-mode level of detail; Playwright renders each group. Size: L

- [ ] **T15.33 Special robots** ([#204](https://github.com/tranvix0910/iotsprout/issues/204))
  - Files: `packages/world/src/forces/` (`suction`, `anisotropicFriction`, `humanArm`), EMG and FSR models, climbing wall sandbox, `content/courses/special-robots/`
  - Depends on: T15.2, T15.5, T15.16
  - Done when: X1 wall climber, X2 cable climber, X3 sphere robot, X4 snake robot, X5 exoskeleton arm assist and X6 EMG prosthetic hand run in the sandbox; the "Special robots" course is graded. Size: L

- [ ] **T15.34 Robotics fundamentals courses** ([#205](https://github.com/tranvix0910/iotsprout/issues/205))
  - Files: `content/courses/robotics-fundamentals/` and follow-up theory courses
  - Depends on: T15.12
  - Done when: theory lessons with checkpoints and small sandboxes cover coordinate frames and transforms, forward and inverse kinematics, rigid body dynamics, motors and gearing, sensors and noise, filters (complementary, Kalman), PID and cascaded control, path planning (BFS, A\*, potential fields), localisation and mapping; each checkpoint has a reference and a wrong answer tested by the grader. Size: L

---

## Backlog (not planned yet)

- Breadboard view in addition to the schematic-style canvas.
- Comments and Q&A under each lesson.
- Paid courses and payments.
