# @iotsprout/circuit

The circuit a learner builds, and what it does.

- `schema.ts`: the saved project format (`version: 1`), validated with zod.
- `parts/`: the ten beginner parts. Pin positions are measured from the `@wokwi/elements`
  components that draw them, so wires land on the drawn pins.
- `netlist.ts`: merges wires into nets (union-find).
- `resolve.ts`: board pin outputs → LED/buzzer/servo state, board input levels, analog voltages.
- `checks.ts`: beginner warnings (LED without a resistor, short circuit, no ground).

## Model limits

This is a level-based model, not SPICE. Nets are HIGH, LOW or floating; resistors pass a level
but lose to a direct drive; dividers (potentiometer, photoresistor) are ideal with no load. That
is enough for the beginner course. Current, brightness and component damage are not simulated.
