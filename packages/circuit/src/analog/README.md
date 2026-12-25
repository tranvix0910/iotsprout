# Analog solver (`@iotsprout/circuit/analog`)

A small DC and transient circuit solver for the analog parts, and the part catalog that uses
it. Pure TypeScript: no DOM, no dependencies, deterministic, safe to run in a Web Worker.

```ts
import {
  Circuit,
  Transient,
  solveDc,
  resistor,
  vsource,
  capacitor,
} from "@iotsprout/circuit/analog";

const c = new Circuit();
c.add(vsource("V1", "in", "0", 5));
c.add(resistor("R1", "in", "out", 1000));
c.add(capacitor("C1", "out", "0", 1e-6));

solveDc(c).v("out"); // 5: capacitors are open in DC
const sim = new Transient(c, { initial: "zero" });
sim.step(1e-5).v("out"); // charging along 5·(1 − e^(−t/1 ms))
```

Nets are strings; `"0"`, `"gnd"` and `"GND"` are ground.

## How it solves

- **Modified nodal analysis.** Unknowns are node voltages plus one current per voltage source
  and inductor. The system is dense and solved by LU with partial pivoting; lesson circuits
  have tens of unknowns.
- **Newton iteration** for diodes, transistors, op-amps and regulators, with junction-voltage
  limiting and a 1e-12 S conductance from every node to ground (as SPICE does). A DC point that
  does not converge is retried by ramping the sources up in 20 steps.
- **Backward-Euler integration** for capacitors and inductors. A transient step that does not
  converge is halved, at most 8 times.
- **Errors, never hangs or NaN.** Every loop is bounded. Failures throw `AnalogError` with a
  `code`:
  - `singular`: no unique solution (loop of voltage sources, parallel inductors). The message
    names the node or source.
  - `floating`: nodes with no DC path to ground; `error.nodes` lists them. In DC a capacitor is
    not a path.
  - `no-convergence`: Newton did not settle within `maxIterations` (default 100).
  - `invalid`: a non-finite or non-positive value, a duplicate id, an empty circuit.
- `Solution.warnings` reports problems that still solve, such as an electrolytic capacitor
  reverse biased by more than 1 V (`reverse-polarity`).

Measured: about 10 µs per transient step for a 20-unknown circuit (RC ladder, op-amp,
transistor, rectifier) on an Apple-silicon Mac (`perf.test.ts`).

## Devices

| Factory                             | Model                                                                |
| ----------------------------------- | -------------------------------------------------------------------- |
| `resistor`, `capacitor`, `inductor` | Ideal; `capacitor(..., { polarized: true })` is an electrolytic      |
| `vsource`, `isource`, `battery`     | Voltage may be a function of time; optional series resistance        |
| `waveform`                          | Sine, square or triangle for the signal generator                    |
| `diode`                             | Shockley, plus exponential breakdown for Zeners                      |
| `bjt`                               | Ebers–Moll transport model (no Early effect, no series resistances)  |
| `mosfet`                            | Square law, symmetric drain/source, no body diode or capacitances    |
| `opamp`                             | Gain, output resistance, tanh-limited swing set by the supply pins   |
| `regulator`                         | `min(vout, Vin − dropout)` from the reference pin, quiescent current |
| `optocoupler`                       | LED driving a phototransistor with CTR, saturates like a real one    |

Parameters are in `models.ts`, each with the datasheet figures it comes from (`DIODES`,
`BJTS`, `MOSFETS`, `OPAMPS`, `REGULATORS`, `OPTOCOUPLERS`, `BATTERIES`).

## Microcontroller pins

This is the interface the simulator uses to drive the solver from firmware and read it back.

```ts
import { mcuPin, readDigital, readAdc, ATMEGA328P } from "@iotsprout/circuit/analog";

const d9 = c.add(mcuPin("D9", "net-d9", { mode: "output", level: 1 }, ATMEGA328P));
// ... later, when firmware changes the pin:
d9.setDrive({ mode: "input-pullup" });

const r = sim.step(dt);
const volts = r.v("net-d9");
const level = readDigital(volts, ATMEGA328P, previousLevel); // 0 | 1, with hysteresis
const code = readAdc(volts, ATMEGA328P); // 0–1023
const floating = r.floating.includes("net-d9"); // only a high-impedance input holds it
```

- `PinDrive` is `{ mode: "output", level: 0 | 1 }`, `{ mode: "input" }` or
  `{ mode: "input-pullup" }`. `setDrive` takes effect at the next solve or step; the wiring of
  a `Circuit` stays fixed.
- An **output** is `vdd` or 0 V behind `rOut`. **INPUT_PULLUP** is `vdd` behind `rPullUp`.
  **INPUT** is `rInput` to ground and counts as a weak path: a net held only by inputs is
  listed in `Solution.floating` (its voltage is meaningless) instead of failing the solve.
- `readDigital(volts, spec, previous)` returns 0 at or below `vil`, 1 at or above `vih`, and
  `previous` in between. `readAdc` returns `floor(V·2^bits / vref)`, clamped.
- `McuPinSpec` describes a chip. `ATMEGA328P` (Uno, Nano) uses its datasheet: 25 Ω drivers
  (VOH ≥ 4.2 V at 20 mA), 35 kΩ pull-up (20–50 kΩ), VIL 0.3·VCC, VIH 0.6·VCC, 10-bit ADC.
  Another board adds its own spec.
- The pin's supply is ideal: current drawn from pins does not load the board's 5 V net.

## Parts

`ANALOG_PARTS` lists one `AnalogPartDef` per part: type, label, palette group, size, pins (in
package order, positions in CSS pixels), defaults, an `svg(props)` drawing made for this
project, and `elements(id, props, net)`. `buildPart(def, id, props, node, connected?)` returns
the solver elements for a placed part and leaves out elements that touch an unconnected pin,
so an unused half of an LM358 adds nothing.

`voltmeter` (10 MΩ across its leads) and `ammeter` (10 mΩ in series) report `reading` in the
frame's part state: the average over 200 ms of simulated time, so a PWM pin reads its average
voltage. They measure DC only. `photodiode` is a bare BPW34: a diode with a light current of
50 nA per lux (`lux`).

Parts that differ only in value share a definition with a value prop: `resistor`
(`resistance`), `capacitor-ceramic` and `capacitor-electrolytic` (`capacitance`), `inductor`
(`inductance`), `power-supply` (`voltage`), `signal-generator` (`shape`, `frequency`,
`amplitude`, `offset`). Parts with their own parameters or pinout have their own type.

Every part but the resistor (the playground has its own) is registered in `PARTS` by
`register.ts`, with `presets` for the properties panel's value pickers.

## Playground projects

`project.ts` solves a whole project when it has at least one analog part. `resolve()` calls it
only then, so digital-only circuits behave as before.

- Board supply pins are sources behind 50 mΩ, GND pins are ground, GPIO pins are `McuPin`s
  (ATmega328P, or 3.3 V for the RP2040 boards and the ESP32) driven by the sketch's pin modes and levels.
- Playground resistors, LEDs (forward curves per color in `LEDS`), potentiometer and
  photoresistor dividers (10 kΩ) and buzzer/servo signal inputs (10 kΩ) get analog models.
  Logic-part outputs are stiff drivers.
- A circuit with no path to the board's ground (a battery and an LED on their own) gets a
  1 GΩ reference to ground from each floating node.
- `AnalogCircuit` keeps state across a run: with capacitors, inductors or a signal generator
  it steps in 0.1 ms steps (at most 2000 per call) and follows every pin edge in order;
  otherwise it solves the DC point with the present outputs.
- The `AnalogFrame` it returns lists LEDs lit above 0.5 mA, the digital level of each board
  input (with hysteresis) and the voltage of each analog pin; resolve() lays it over its
  level-based answer. A solver error is reported as `Resolution.analogError`.

## Limits

- No temperature, noise, AC (frequency-domain) analysis or device capacitances; switching
  edges are as fast as the time step.
- Backward Euler damps fast oscillations; pick `dt` well below the shortest time constant
  (1 % of τ gives about 0.5 % error).
- Op-amp output current is referenced to ground, not drawn from its supply pins; input
  offset, bias currents, slew rate and bandwidth are not modelled.
- Regulators have no current limit or thermal shutdown; the LM317 has no minimum load.
- The 4N25 base pin is not connected to the model.
