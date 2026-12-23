---
title: "PID control and tuning"
slug: 11-pid-and-tuning
order: 11
summary: Hold a wheel at a set speed with P, PI and PID controllers on a simulated motor, measure overshoot and settling time, and tune the gains to a spec.
durationMinutes: 60
level: intermediate
parts: []
goals:
  - Explain the P, I and D terms and what each fixes
  - Measure overshoot, settling time and steady-state error
  - Add anti-windup to the integral
  - Tune a PID controller by a clear procedure
---

A robot that should drive at 100 rpm sets a PWM value, but the speed it gets depends on the battery, the floor and the load. A **feedback controller** measures the speed, compares it with the **set point** and corrects the PWM, many times a second. PID is the controller almost every robot uses.

```blocks
title Wheel speed PID loop
row sp:io:"set point" -> s:sum -> pid:"P + I + D" -> lim:"PWM limit" -> mot:plant:"motor"
back mot -> s "speed (encoder)"
note s "error e"
```

The sketch simulates a motor (a first-order system with a 0.3 s time constant and some friction) so you can try many gains in one second of simulated time. The same code runs unchanged on a real motor with an encoder.

### The three terms

With error e = set point − measured:

- **P**: K_P × e. Push harder the further off you are. Alone it leaves a **steady-state error**: some error is needed to make any output at all, and friction eats some of that.
- **I**: K_I × ∫e dt. The integral keeps growing while any error remains, so it removes the steady error. Too much I overshoots and oscillates.
- **D**: K_D × de/dt. Push against fast changes, which damps overshoot. It amplifies noise, so keep it small or filter it.

### Measuring a response

Three numbers describe a **step response** (set point jumps from 0 to 100):

- **Overshoot**: how far past the set point it goes.
- **Settling time**: when it stays within a band (here ±2 rpm).
- **Steady-state error**: what is left at the end.

### Anti-windup

While the motor is saturated (PWM at 255) or stalled, the integral keeps adding up and later causes a huge overshoot. **Anti-windup** caps the integral: `integral = constrain(integral, -200, 200)`.

## Step 1: P only

With K_P = 2, the wheel settles at 70 rpm: a steady error of 30. K_P = 8 brings it to 90.8, but never to 100. The motor needs about 80 PWM just to beat friction, and P only gives output when there is error.

**Hint:** Raising K_P until the error is small also makes a real motor jittery and noisy. That is the signal to add I instead.

## Step 2: Add I

K_I = 4 removes the error but takes 1.4 s to settle. K_I = 30 is fast but overshoots by 19 rpm. Somewhere in between is right.

**Hint:** Watch the integral, not just the output. When the output overshoots, the integral has stored too much and must "unwind".

## Step 3: Add D

D reacts to the error's rate of change. On this smooth simulated motor it adds a little damping. On a real encoder, whose readings come in steps, it can make things worse; many speed controllers are just PI.

**Hint:** Compute D from the change of the measurement, not of the error, and a sudden set-point change will not cause a "derivative kick".

## Step 4: Tune to a spec

The spec: overshoot under 5 rpm, settled within ±2 rpm in under 1 s. Set `KP`, `KI` and `KD` and run until the sketch prints `tuned meets the spec`.

A reliable procedure:

1. Set K_I = K_D = 0. Raise K_P until the response is fast but does not oscillate.
2. Raise K_I until the steady error is gone in the time you need. Back off if it overshoots.
3. Add a little K_D only if overshoot is still too big.

K_P = 3, K_I = 12, K_D = 0.05 settles in 0.48 s with 2.3 rpm overshoot. Many other gains pass too; the checker only tests the spec.

```simulator
solution
```

**Hint:** Change one gain at a time and write down each result. Changing two at once hides which one helped.

### Try it in the sandbox

The [PID line follower](/playground?example=robot-pid-line) runs a PD controller on the line position. The balance course runs PID on the lean angle. Same equation, different error.

### Common mistakes

- **No anti-windup.** A stalled wheel winds up the integral; when it frees, the robot leaps.
- **Uneven loop time.** I and D depend on dt. Use a fixed-rate loop.
- **Error with the wrong sign.** The controller pushes the wrong way and the output runs to its limit.
- **Tuning with the robot in the air.** The load changes everything. Tune it on the floor.

### Exercises

1. Find the largest K_I that still meets the spec with K_P = 3.
2. Remove the anti-windup and set K_I = 30. How much worse is the overshoot?
3. Change the friction from 20 to 40 rpm. Do your gains still meet the spec?

### Going further

Classic tuning rules like **Ziegler–Nichols** start from the gain at which P alone oscillates steadily and its period. They give aggressive gains that you then soften. For robots with a model (like this one), you can also compute gains from the time constant directly (**pole placement**).

## Quiz

```yaml
- question: "Which term removes steady-state error?"
  options: ["P", "I", "D", "None"]
  answer: 1
  explanation: "The integral keeps growing while any error remains, until the error is gone."
- question: "What does anti-windup prevent?"
  options:
    [
      "Noise in D",
      "The integral growing huge while the output is saturated",
      "Steady error",
      "The motor reversing",
    ]
  answer: 1
  explanation: "Capping the integral stops it storing a large value that later causes overshoot."
- question: "What is the first step of the tuning procedure in this lesson?"
  options:
    [
      "Set all gains high",
      "P only: raise K_P until fast without oscillation",
      "Add D first",
      "Set K_I to 1",
    ]
  answer: 1
  explanation: "Tune P first with I and D at zero, then add I, then a little D if needed."
- question: "Why is D often small or zero in a speed controller on a real encoder?"
  options:
    [
      "It is too slow",
      "Encoder readings come in steps, and D amplifies them",
      "It removes steady error",
      "Arduino cannot compute it",
    ]
  answer: 1
  explanation: "D responds to the rate of change, so quantised or noisy measurements make it jump."
```
