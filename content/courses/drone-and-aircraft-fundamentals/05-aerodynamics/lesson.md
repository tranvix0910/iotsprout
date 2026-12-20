---
title: "Aerodynamics of wings"
slug: 05-aerodynamics
order: 5
summary: Compute a small plane's lift, drag, stall speed and glide ratio from its wing area and coefficients, and find its best gliding speed.
durationMinutes: 55
level: advanced
parts: []
goals:
  - Use the lift equation L = ½ ρ v² S C_L
  - Compute the stall speed
  - Use the drag polar C_D = C_D0 + C_L² / (π e AR)
  - Find the glide ratio and the speed of best glide
---

A drone holds itself up with raw thrust. A plane is far more efficient: its wing turns forward speed into lift, so a small motor only has to overcome drag. The aircraft robots in this site (planes, the flying wing, the glider) use these formulas in their force model.

### Lift

L = ½ ρ v² S C_L

- ½ ρ v² is the **dynamic pressure**: the air's push from moving through it.
- S is the wing area.
- C_L is the **lift coefficient**, set by the wing's shape and its **angle of attack** (the angle between wing and airflow). It rises with angle until about 12–16°, then the flow tears off the top of the wing and lift collapses: the **stall**. C_L,max is about 1.2–1.5 for a simple model wing.

### Stall speed

In level flight L = weight. The slowest speed that still works is at C_L,max:

v_stall = √(2 W / (ρ S C_L,max))

### Drag

D = ½ ρ v² S C_D, with the **drag polar**:

C_D = C_D0 + C_L² / (π e AR)

- C_D0: **parasite drag**, from the body, tail and everything that is not lift.
- The second term is **induced drag**, the price of making lift. AR = span² / S is the **aspect ratio**; e ≈ 0.7–0.9 is the span efficiency. Long thin wings (gliders) have low induced drag.

### Glide ratio

With the motor off, a plane glides L/D metres forward for every metre it sinks. The best L/D is where induced and parasite drag are equal.

The chain from airspeed to lift, drag and glide:

```blocks
title Wing forces
row v:io:"airspeed v, angle α" -> q:"q = ½ρv²" -> cl:"C_L(α), stalls past ~15°" -> lift:"L = q·S·C_L" -> out:io:"stall speed, glide ratio L/D"
row cd:"C_D = C_D0 + C_L² / (π e AR)"@2 -> drag:"D = q·S·C_D"@3
edge cl -> cd
edge drag -> out
```

## Step 1: Stall speed

The plane: 1 kg, a 1 m span wing of 0.25 m², C_L,max = 1.2. Its weight is 9.81 N, so v_stall = √(19.62 / (1.225 × 0.25 × 1.2)) = 7.3 m/s.

**Hint:** Doubling the weight raises the stall speed by √2, not 2. A heavy plane must take off and land faster.

## Step 2: Cruise lift and drag

At 12 m/s the wing needs C_L = 0.44. Fill in the drag polar:

```cpp
float cd = CD0 + cl * cl / (PI * E * ar);
```

AR = 4, so the induced part is 0.44² / (π × 0.8 × 4) = 0.020. C_D = 0.050 and the drag is 1.10 N: the motor only needs to push 1.1 N to carry 9.8 N.

**Hint:** If the drag comes out at 0.66 N, you left out induced drag. At slow speeds it is the bigger part.

## Step 3: Glide ratio

At 12 m/s, L/D = 0.44 / 0.050 = 9.0. The best is 9.2 at 10.8 m/s, where C_L = √(C_D0 π e AR). Fly slower and induced drag grows; faster and parasite drag grows.

```simulator
solution
```

**Hint:** Best glide speed is also roughly the speed of longest range with the motor on. Gliders and long-range drones cruise near it.

### Common mistakes

- **Forgetting the ½** in the dynamic pressure.
- **Ignoring induced drag.**
- **Flying near the stall.** A gust or a turn (which needs more lift) stalls the wing; keep 1.3 × v_stall as a minimum.
- **Mixing up span and chord.** AR uses the span (tip to tip).

### Exercises

1. Make the wing 1.5 m long with the same area. What happens to AR and the best L/D?
2. In a 45° banked turn the wing must carry 1.41 × the weight. What is the stall speed in the turn?
3. Compute the power needed to fly level at 12 m/s (drag × speed), and compare it with the drone's hover power.

## Quiz

```yaml
- question: "Lift grows with the square of…"
  options: ["Wing area", "Airspeed", "Weight", "Angle of attack"]
  answer: 1
  explanation: "L = ½ ρ v² S C_L: lift goes with v²."
- question: "What happens past the stall angle of attack?"
  options:
    [
      "Lift keeps rising",
      "The flow separates and lift collapses",
      "Drag falls",
      "The plane speeds up",
    ]
  answer: 1
  explanation: "Air can no longer follow the wing's top surface; C_L falls sharply."
- question: "Which wing has the lowest induced drag for the same area?"
  options: ["Short and wide", "Long and thin (high aspect ratio)", "Square", "Round"]
  answer: 1
  explanation: "Induced drag ∝ C_L² / (π e AR): a higher aspect ratio lowers it."
- question: "A plane with L/D = 10 glides from 100 m. About how far?"
  options: ["10 m", "100 m", "1 km", "10 km"]
  answer: 2
  explanation: "10 m forward per metre down, so 1000 m."
```
