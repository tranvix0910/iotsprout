---
title: "Stability and cascaded control"
slug: 06-stability-and-cascaded-control
order: 6
summary: Model one axis of a quadcopter as a rigid body with motor lag, see why an angle-only controller swings, and fix it with a cascaded angle and rate loop.
durationMinutes: 60
level: advanced
parts: []
goals:
  - Model one rotation axis with torque, inertia and motor lag
  - Explain why a proportional angle loop alone oscillates on a drone
  - Build a cascaded controller with an outer angle loop and an inner rate loop
  - Describe static and dynamic stability of aircraft
---

A wheeled robot stops if its code stops. A drone falls. Worse, a drone has no natural damping: tilt it and nothing pulls it back. Its stability comes entirely from the control loop, which makes the loop's design matter far more than on a car.

### One axis as a rigid body

Roll alone behaves like a spinning wheel:

- Torque from the motors: τ = ΔT × arm, where ΔT is the thrust difference between left and right.
- Angular acceleration: α = τ / I, with I the **moment of inertia** about the roll axis.
- The motors cannot change speed instantly: ΔT follows the command with a time constant of about 20 ms.

Torque sets acceleration, not angle. Between the command and the angle there are two integrations and a lag. That is why a plain P loop on the angle swings: by the time the angle is right, the drone is still turning fast.

### Cascaded control

Split the job in two, nested:

- The **outer loop** turns the angle error into a wanted **turn rate**: "20° off, so turn at 160 °/s towards it".
- The **inner loop** turns the rate error into a thrust difference, using the gyro's rate directly.

The inner loop is fast and damps the motion; the outer loop only has to ask for rates. Every hobby flight controller has this structure. In "acro" mode the pilot's sticks set the rate directly and the outer loop is off.

```blocks
title Cascaded roll control on one axis
row in:io:"target angle" -> s1:sum -> ka:"kAngle" -> r:io:"wantRate" -> s2:sum -> kr:"kRate" -> lag:"motor lag 20 ms" -> axis:plant:"roll axis"
back axis -> s2 "rate (gyro)"
back axis -> s1 "angle"
note s1 "angle error"
note s2 "rate error"
```

### Static and dynamic stability of aircraft

A plane is **statically stable** if a disturbance creates a force that pushes it back (a tail behind the centre of gravity does this for pitch). It is **dynamically stable** if the resulting swings die out. Quadcopters are neither; planes can be designed to be both, which is why a well-trimmed glider flies itself.

## Step 1: The model

`step()` advances the axis by 1 ms: lag the thrust difference, turn it into torque and acceleration, and integrate twice. I = 0.004 kg·m², arm 9 cm, thrust difference at most ±2 N.

**Hint:** α = τ / I is Newton's second law for rotation, the twin of a = F / m.

## Step 2: Angle-only P

The command is K × (target − angle) with K = 3. After 1.5 s toward 20°, the drone has overshot by 40° and is still far from the target: it swings to and fro with almost no damping.

**Hint:** Raising K makes it swing faster, not settle. Only damping (rate feedback) helps.

## Step 3: Cascade it

Fill in the two loops:

```cpp
float wantRate = kAngle * (target - angle);
cmd = kRate * (wantRate - rate);
```

With an angle gain of 8 /s and a rate gain of 0.25 N per rad/s, the drone reaches 20° with 5.7° overshoot and settles within half a degree.

```simulator
solution
```

**Hint:** Tune the inner loop first, with the outer loop off: command rates and make the rate follow cleanly. Then add the outer loop and raise its gain until it is quick but does not overshoot much.

### Common mistakes

- **Tuning the outer loop first.** If the inner loop is wrong, nothing outside it can work.
- **Rate feedback with the wrong sign.** The inner loop pushes the swing further and the drone flips.
- **An inner loop that is too slow.** Run it at least 4 times faster than the outer loop; flight controllers run rate loops at 1–8 kHz.
- **Ignoring motor lag.** Gains that work in a lag-free model can oscillate on real motors.

### Exercises

1. Raise the motor time constant to 50 ms. What rate gain keeps the overshoot under 10°?
2. Add an I term to the inner loop to cancel a constant torque (an off-centre battery).
3. Double the inertia (a bigger frame). How should both gains change?

## Quiz

```yaml
- question: "Why does a P loop on angle alone swing on a drone?"
  options:
    [
      "The gyro is noisy",
      "Torque sets acceleration; with no damping the drone overshoots",
      "The motors are too fast",
      "It does not",
    ]
  answer: 1
  explanation: "Between torque and angle are two integrations; nothing slows the rotation down before the target."
- question: "In a cascaded attitude controller, the inner loop controls…"
  options: ["Altitude", "Angle", "Turn rate", "Battery voltage"]
  answer: 2
  explanation: "The inner loop makes the measured rate follow the rate the outer loop asks for."
- question: "Which loop do you tune first?"
  options: ["The outer angle loop", "The inner rate loop", "Both at once", "Neither"]
  answer: 1
  explanation: "The outer loop depends on the inner one; tune the inner first."
- question: "A plane that returns to level flight after a gust is…"
  options: ["Statically stable", "Unstable", "In gimbal lock", "Stalled"]
  answer: 0
  explanation: "Static stability means a disturbance creates a force back towards the trimmed state."
```
