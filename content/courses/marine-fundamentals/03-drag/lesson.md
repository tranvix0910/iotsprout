---
title: "Drag in water"
slug: 03-drag
order: 3
summary: Use quadratic drag to find a boat's top speed and how long it takes to reach it, include added mass, and see why twice the speed costs eight times the power.
durationMinutes: 45
level: intermediate
parts: []
goals:
  - Use the drag equation D = ½ ρ C_d A v²
  - Compute the top speed for a given thrust
  - Explain added mass
  - Relate power to the cube of speed
---

Water is about 800 times denser than air. Every robot that moves through it fights **drag**, and drag decides its top speed, its range and how much battery it needs.

### Quadratic drag

At the speeds and sizes of robot boats and ROVs:

D = ½ ρ C_d A v²

- ρ = 1000 kg/m³.
- A is the frontal area under water.
- C_d is the **drag coefficient**: about 0.1–0.3 for a streamlined shape, 0.8–1.2 for a blunt box.

Drag grows with v², so a thruster's force runs out quickly: **top speed** is where thrust = drag, v_max = √(2 T / (ρ C_d A)).

### Added mass

To speed up, a hull must also push the water around it to speed up. The water acts like extra mass, called **added mass**. For a small hull it is often 10–50% of the hull's own mass along its length, and more sideways. It slows acceleration and makes a hull drift on after the thrusters stop.

### Power

Power = drag × speed ∝ v³. Twice the speed needs eight times the power. Long-range boats go slowly.

Speed builds until the thrust and the drag balance:

```blocks
title Thrust against drag
row thr:io:"thrust T" -> s:sum -> a:"a = F / (m + added mass)" -> v:"speed v" -> out:io:"top speed √(2T / ρ C_d A)"
back v -> s "drag ½ρ C_d A v²"
```

## Step 1: Top speed

Fill in `drag()`:

```cpp
float drag(float v) { return 0.5 * RHO * CD * AREA * v * fabs(v); }
```

`v * fabs(v)` keeps the sign: drag always opposes motion, forwards or backwards. With 3 N of thrust, C_d = 0.9 and 0.012 m², the top speed is 0.75 m/s.

**Hint:** If the boat reaches 0.75 m/s but takes far too long, check that drag uses v² and not v.

## Step 2: Speeding up with added mass

From rest, the hull (2.0 kg + 0.4 kg added mass) reaches 90% of top speed after 0.88 s. Without added mass it would look quicker than any real boat.

**Hint:** Added mass only appears when speed changes. At a steady speed it does nothing.

## Step 3: Power and coasting

At 0.3 m/s drag takes 0.146 W; at 0.6 m/s 1.166 W: eight times. With the motors off from top speed, the hull coasts 0.31 m before it has slowed to half speed.

```simulator
solution
```

**Hint:** That coasting distance is why a boat's station-keeping controller needs a D term: it must brake before reaching the target.

### Common mistakes

- **Linear drag.** True only at a crawl (very low Reynolds number); robots are well past that.
- **`v * v` instead of `v * fabs(v)`.** Drag pushes forwards when going backwards.
- **Forgetting added mass.**
- **Using the whole hull's side area.** Drag uses the area facing the flow.

### Exercises

1. Streamline the hull to C_d = 0.3. What is the new top speed?
2. How much thrust doubles the top speed?
3. The battery holds 20 Wh. How far can the boat go at 0.3 m/s and at 0.6 m/s, if the motors are 50% efficient?

## Quiz

```yaml
- question: "Drag doubles in speed. By how much does drag change?"
  options: ["2×", "4×", "8×", "No change"]
  answer: 1
  explanation: "D ∝ v², so 2× speed is 4× drag."
- question: "And the power?"
  options: ["2×", "4×", "8×", "16×"]
  answer: 2
  explanation: "P = D × v ∝ v³."
- question: "What is added mass?"
  options: ["Ballast", "Water that must be accelerated with the hull", "Fuel", "The payload"]
  answer: 1
  explanation: "Moving a hull moves water around it, which behaves like extra mass."
- question: "Why write drag as v × |v|?"
  options:
    [
      "It is faster",
      "So drag always opposes motion, in either direction",
      "To make it linear",
      "For added mass",
    ]
  answer: 1
  explanation: "v² is always positive; v|v| has the sign of v."
```
