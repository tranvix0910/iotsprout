---
title: "Wiring and power"
slug: 02-wiring-and-power
order: 2
summary: Wire a battery sense line through a voltage divider, average out motor noise, and cut the motors at a safe voltage with hysteresis.
durationMinutes: 50
level: intermediate
parts: [resistor, led, potentiometer]
goals:
  - Wire a robot's power with a common ground and separate motor and logic supplies
  - Read the battery through a divider and average the readings
  - Cut the motors at a low-voltage threshold
  - Use hysteresis so the cut-off does not flicker
---

The sandbox's battery model sags and empties, but nothing burns. On a real robot, a wrong wire can destroy a board, and a LiPo run flat is damaged for good. This lesson covers the wiring habits and the low-battery cut-off every real robot needs.

### Wiring habits

- **One common ground.** The battery's negative, the motor driver's GND and the Arduino's GND are joined. Signals are measured against GND; without a shared one they mean nothing.
- **Motors on their own supply.** Power the driver straight from the battery. Feed the Arduino through its VIN or a separate regulator, never the motors from the Arduino's 5V pin.
- **Thick wires for motors, thin for signals.** Motor current through a thin jumper heats it and drops voltage.
- **A fuse or switch** in the battery's positive lead, near the battery.
- **Decoupling.** A 100 µF capacitor across the driver's supply, and 100 nF across each brushed motor's terminals, cut the spikes that reset boards.
- **Twist motor wires** together to reduce the noise they radiate.

### Battery sense

A 2S LiPo is 8.4 V full, 7.4 V nominal, and should not go below about 3.3 V per cell under load: 6.6 V. A 20 kΩ / 10 kΩ divider brings 8.4 V down to 2.8 V for A0. In this lesson the knob plays the divider's output.

### Hysteresis

If the motors cut at 6.6 V, the pack recovers a little with no load, reads 6.7 V, the motors restart, the pack sags, and the robot stutters. **Hysteresis** uses two thresholds: cut below 6.6 V, restart only above 7.0 V.

The battery-sense path and the cut-off decision:

```blocks
title Low-battery cut-off
row bat:"2S LiPo" -> div:"20k / 10k divider" -> adc:"A0, averaged" -> hys:"hysteresis: off < 6.6 V, on > 7.0 V" -> mot:io:"motors on / off"
back mot -> bat "load sags the voltage"
```

## Step 1: Wire the sense line

The start project has the "motor" LED wired. Wire the knob: VCC to 5V, GND to GND, and SIG to **A0**. On a real robot, SIG would be the middle of the divider.

**Hint:** Check the wire on A0: the checker tests that the knob's SIG pin reaches A0.

## Step 2: Read and average

`batteryVolts()` averages 16 readings and scales them by 5 / 1023 and the divider ratio of 3. The knob starts at 573: 8.40 V.

**Hint:** Motors make the reading jump with every PWM edge. Averaging, or reading only while the PWM is off, keeps it steady.

## Step 3: Cut-off with hysteresis

Fill in the state change:

```cpp
if (!low && v < CUTOFF) {
  low = true;
  Serial.println("LOW BATTERY: motors off");
} else if (low && v > RECOVER) {
  low = false;
  Serial.println("battery ok");
}
```

The checker turns the knob to 5.86 V at 1 s (the motor stops), to 6.74 V at 2 s (still off: below 7.0 V), and to 7.18 V at 3 s (the motor runs again).

```simulator
solution
```

**Hint:** On a real robot you may not want to restart at all after a low-battery cut. Land the drone, stop the car, and wait for a human.

### Common mistakes

- **No common ground**, so every reading is garbage.
- **The wrong divider ratio.** For 20k on top and 10k below, the ratio is 3, not 2.
- **One threshold.** The robot stutters at the cut-off.
- **Measuring with no load.** A pack reads higher at rest; set the cut-off for the voltage under load.

### Exercises

1. Make a 3S version: what divider and what thresholds?
2. Add a warning at 7.0 V that blinks the built-in LED before the cut.
3. Estimate the remaining charge from the voltage with a small table.

## Quiz

```yaml
- question: "Why must the Arduino and the motor driver share GND?"
  options:
    [
      "To save wire",
      "Signals are measured against ground; without a shared one they mean nothing",
      "To charge the battery",
      "It is optional",
    ]
  answer: 1
  explanation: "A logic HIGH is a voltage relative to GND. Both sides need the same reference."
- question: "What is hysteresis in a low-battery cut-off?"
  options: ["Averaging readings", "Two thresholds: cut low, recover higher", "A fuse", "A divider"]
  answer: 1
  explanation: "Different thresholds for off and on stop the output flickering at the edge."
- question: "Where should motors get their power?"
  options: ["The Arduino's 5V pin", "The battery, through the motor driver", "The USB port", "A0"]
  answer: 1
  explanation: "The Arduino's regulator and USB cannot supply motor currents."
- question: "Why put a capacitor across a brushed motor's terminals?"
  options:
    [
      "To store energy for later",
      "To cut the electrical noise from the brushes",
      "To make it faster",
      "To reverse it",
    ]
  answer: 1
  explanation: "Brushes spark and make spikes; a small capacitor shunts them."
```
