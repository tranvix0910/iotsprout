---
title: "Brushless motors and Kv"
slug: 02-motors-and-kv
order: 2
summary: Use a brushless motor's Kv rating to find its speed, torque constant, current under load and efficiency, and pick the right Kv for a battery.
durationMinutes: 45
level: intermediate
parts: []
goals:
  - Explain what Kv means and why high Kv is fast but weak per amp
  - Compute the torque constant Kt from Kv
  - Find the current a prop load draws and the loaded speed
  - Choose a Kv for a different battery voltage
---

Drone motors are **brushless DC motors (BLDC)**: the magnets spin and the coils stay still, switched in turn by an **ESC** (electronic speed controller). They are light, powerful and efficient. Each is sold with one main number: **Kv**.

### Kv

Kv is the no-load speed per volt, in rpm/V. A 2300 Kv motor on 10 V spins about 23000 rpm with nothing on it. Kv is set by the windings: fewer turns of thicker wire give a higher Kv.

### Kt, the other side of Kv

The same windings set how much torque each amp makes, the **torque constant** Kt in N·m/A. For an ideal motor:

Kt = 60 / (2π Kv)

So high Kv means high speed but low torque per amp: to turn the same prop it draws more current. Big props need low-Kv motors.

### Loaded speed and losses

Under load the motor draws I = τ / Kt plus its no-load current. The winding resistance R loses I × R volts, so the loaded speed is Kv × (V − I R). Copper loss I² R becomes heat.

### Picking Kv

A LiPo cell is 3.7 V nominal. A "4S" pack is 14.8 V; "6S" is 22.2 V. To spin the same prop at the same speed on 6S, you need 4/6 of the Kv.

What a brushless motor's numbers mean once a prop is on it:

```blocks
title Kv, Kt and the loaded speed
row v:io:"battery V" -> esc:"ESC" -> mot:"motor: ω = Kv·(V − I·R)" -> prop:plant:"prop load τ"
row kt:"I = τ / Kt, Kt = 60 / (2π Kv)"@2
back prop -> kt "torque"
edge kt -> mot "current"
```

## Step 1: No-load speed

On 4S (14.8 V) a 2300 Kv motor spins 34040 rpm without a prop.

**Hint:** Use the nominal 3.7 V per cell for typical flying, not 4.2 V, which is only true right after charging.

## Step 2: The torque constant

Fill in Kt:

```cpp
float kt = 60 / (2 * PI * KV);
```

That is 4.15 mN·m per amp. A 0.04 N·m prop load then draws 0.04 / 0.00415 + 1 = 10.6 A.

**Hint:** Kt = 1/Kv would be right only if Kv were in rad/s per volt. With rpm/V, convert with 60 / 2π.

## Step 3: Loaded speed, efficiency and Kv for 6S

The winding loses 10.6 × 0.08 = 0.85 V, so the loaded speed is 2300 × 13.95 = 32083 rpm. Mechanical power out is 134 W, electrical in 157 W: 85% efficient. On 6S the same speed needs a 1533 Kv motor.

```simulator
solution
```

**Hint:** Real motors also lose power to iron losses and the ESC. 80–85% is good for a small drone motor at its best load; at full throttle it is lower.

### Common mistakes

- **High-Kv motors with big props.** The current soars, and the motor or ESC overheats.
- **Ignoring the ESC's current rating.** It must exceed the motor's peak current.
- **Kt = 1/Kv in rpm units.**
- **Too high a voltage.** A 2300 Kv motor on 6S would try to spin 51000 rpm, far beyond the prop's safe speed.

### Exercises

1. What Kv spins a prop at 25000 rpm on 3S (11.1 V) with no load?
2. What current does a 1500 Kv motor draw for the same 0.04 N·m load?
3. Find the copper loss I² R at 10.6 A. Where does that power go?

## Quiz

```yaml
- question: "A 1000 Kv motor on 12 V spins about…"
  options: ["1000 rpm", "12000 rpm", "83 rpm", "12 rpm"]
  answer: 1
  explanation: "Kv × V = 1000 × 12 = 12000 rpm without load."
- question: "Compared with a 1000 Kv motor, a 2000 Kv motor of the same size makes…"
  options:
    ["Twice the torque per amp", "Half the torque per amp", "The same torque per amp", "No torque"]
  answer: 1
  explanation: "Kt ∝ 1 / Kv: twice the Kv is half the torque per amp."
- question: "Why does a motor slow down under load?"
  options:
    [
      "The battery gets lighter",
      "The winding resistance loses I × R volts",
      "Kv changes",
      "It does not",
    ]
  answer: 1
  explanation: "More current means more voltage lost in the windings, leaving less for speed."
- question: "Moving from 4S to 6S with the same prop speed, the Kv should be…"
  options: ["1.5 times higher", "2/3 of the old Kv", "The same", "Doubled"]
  answer: 1
  explanation: "rpm = Kv × V; 1.5× the voltage needs 1/1.5 = 2/3 of the Kv."
```
