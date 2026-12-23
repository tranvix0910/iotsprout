---
title: "Batteries and power"
slug: 07-batteries-and-power
order: 7
summary: Estimate runtime, build series and parallel packs, predict voltage sag and measure a battery above 5 V with a voltage divider.
durationMinutes: 45
level: beginner
parts: []
goals:
  - Estimate a robot's runtime from capacity and current
  - Compute voltage, capacity and energy of series and parallel packs
  - Explain voltage sag from internal resistance
  - Size a voltage divider so the Arduino can read the battery
---

A robot that worked on the bench and resets the moment its motors start almost always has a power problem, not a code problem. This lesson covers the numbers behind batteries so you can pick a pack and see trouble coming.

### Capacity, voltage and energy

- **Voltage** (V) decides how fast motors spin. A fresh alkaline AA is 1.5 V; a NiMH AA 1.2 V; a lithium cell (Li-ion or LiPo) 3.7 V nominal, 4.2 V full, about 3.0–3.3 V empty.
- **Capacity** (mAh) is how much charge the pack holds: 2000 mAh delivers 2000 mA for one hour, or 1000 mA for two.
- **Energy** (Wh) = V × Ah, the fair way to compare packs of different voltages.

Cells in **series** add their voltages (a "2S" LiPo is 7.4 V). Cells in **parallel** add their capacities. A 2S2P pack has four cells.

### Runtime

Runtime = capacity / current. Do not plan to use all of it: lithium cells are damaged by deep discharge, and the voltage at the end is too low for the motors anyway. Plan on 80%.

### Voltage sag

Every cell has an **internal resistance**, a few tens of milliohms for a LiPo, more for alkaline AAs. When the motors pull current I, the pack's voltage drops by I × R. Two stalled motors can pull several amps; if the voltage falls below what the Arduino's regulator needs, the board resets. This is called a **brownout**.

### Measuring the battery

The Arduino's analog input reads 0–5 V. To read a 7–8.4 V pack, a **voltage divider** of two resistors scales it down: V_pin = V_bat × R_bottom / (R_top + R_bottom).

Where the battery's voltage goes, and how the sketch watches it:

```blocks
title Battery, sag and sense
row bat:"pack: cells in series / parallel" -> sag:"V = V_open − I·R" -> drv:"driver + motors" -> load:plant:"robot load"
row div:"divider R_top / R_bottom"@1 -> adc:"analogRead A0"@2 -> chk:"low-battery check"@3
edge sag -> div
back load -> sag "current I"
```

## Step 1: Runtime

A 2000 mAh pack feeds two motors, the Arduino and sensors, 650 mA on average. Using 80%:

1600 mAh / 650 mA = 2.46 h = 148 minutes.

**Hint:** Measure the average current on the real robot with a multimeter in series, driving normally. Motors on a carpet draw far more than on a smooth floor.

## Step 2: Series and parallel

Four 3.7 V, 2000 mAh cells as 2S2P: 7.4 V, 4000 mAh, 7.4 × 4 = 29.6 Wh.

**Hint:** Only put cells in parallel that are the same type, capacity and charge. A full cell connected to an empty one pushes a big current into it.

## Step 3: Voltage sag

The pack's internal resistance: two cells in series add (0.1 Ω), two strings in parallel halve it (0.05 Ω). With 4 A stall current, the sag is 0.20 V: a full 8.4 V pack drops to 8.2 V. LiPos sag little. Four alkaline AAs (about 0.15 Ω each, 0.6 Ω total) would drop 2.4 V and likely reset the Arduino.

**Hint:** The cure for brownouts is a separate supply for the logic (or a big capacitor near the driver), and a common ground between the two.

## Step 4: The voltage divider

Fill in the divider ratio:

```cpp
float ratio = R_BOTTOM / (R_TOP + R_BOTTOM);
```

With 20 kΩ on top and 10 kΩ below, the pin sees a third of the battery. 8.4 V becomes 2.8 V, well inside the 5 V range, and a reading of 573 means 573 × 5 / 1023 × 3 = 8.40 V. The divider itself draws only 280 µA, which is why it uses tens of kilohms and not hundreds of ohms.

```simulator
solution
```

**Hint:** Pick the resistors so the full battery gives a little under 5 V, never over. An input above 5 V can damage the Arduino.

### Common mistakes

- **Running lithium cells flat.** Below about 3.0 V per cell they lose capacity for good, and can swell. The real-hardware course adds a low-battery cut-off.
- **The divider upside down.** R_bottom is the one to ground; the ratio is R_bottom over the total.
- **No common ground.** A divider or sensor powered from another supply must share GND with the Arduino.
- **Powering motors from the Arduino's 5 V pin.** The USB port and the regulator can give a few hundred mA. Motors need their own supply through the driver.

### Exercises

1. A robot draws 1.5 A and must run for 20 minutes. What capacity do you need with the 80% rule?
2. Design a divider for a 3S LiPo (12.6 V full) that gives at most 4.5 V at the pin.
3. Compare the energy of 4 × NiMH AA (1.2 V, 2000 mAh) with one 2S 1000 mAh LiPo.

## Quiz

```yaml
- question: "Three 3.7 V 1500 mAh cells in series give…"
  options: ["3.7 V, 4500 mAh", "11.1 V, 1500 mAh", "11.1 V, 4500 mAh", "3.7 V, 1500 mAh"]
  answer: 1
  explanation: "Series adds voltage; capacity stays that of one cell."
- question: "Why does a robot reset when its motors start?"
  options:
    [
      "The code crashes",
      "Voltage sag drops the supply below what the board needs",
      "The motors send radio noise only",
      "The Arduino overheats",
    ]
  answer: 1
  explanation: "High motor current through the pack's internal resistance sags the voltage: a brownout."
- question: "A 30 kΩ / 10 kΩ divider (30k on top). The pin reads 2.0 V. What is the battery voltage?"
  options: ["2.0 V", "6.0 V", "8.0 V", "0.5 V"]
  answer: 2
  explanation: "The ratio is 10 / 40 = 0.25, so the battery is 2.0 / 0.25 = 8.0 V."
- question: "Why use large resistors (tens of kΩ) in a battery divider?"
  options:
    [
      "They are cheaper",
      "So the divider wastes very little current",
      "So the reading is larger",
      "The Arduino needs them",
    ]
  answer: 1
  explanation: "The divider is always connected; large resistors keep its current at a few hundred microamps."
```
