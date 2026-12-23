---
title: "PID line following"
slug: 05-pid-line
order: 5
summary: Adding a derivative term to the steering lets the car take the hard track's hairpins at speed without swinging wide.
durationMinutes: 55
level: intermediate
parts: [l298n, line-sensor-5]
goals:
  - Explain the P, I and D terms of a PID controller in plain words
  - Add a derivative term to a proportional controller
  - Keep a control loop running at a fixed rate
  - Tune two gains in order and tell their effects apart
---

The P controller from the last lesson steers by how far the line is off centre. At higher speed it runs into a problem: by the time the error is large, the car is already moving sideways fast, and it swings past the line before the steering catches up. A driver does better by looking at **how fast** the car is drifting, and steering against that too. That is the **D** (derivative) in PID.

This lesson uses the hard track: hairpins of about 15 cm radius and a zig-zag, from start to finish. The goal is to drive it in under 15.5 seconds.

### P, I and D

A PID controller adds three terms:

- **P (proportional)**: K_P × error. Steer toward the line, harder the further away it is.
- **I (integral)**: K_I × (sum of all past errors). Fixes a steady offset, for example a car that always drifts slightly left. A line follower rarely needs it.
- **D (derivative)**: K_D × (change in error since last time). Steer against the error's motion. If the error is shrinking fast, D eases off before the car overshoots; if it is growing fast, D adds steering early.

So the car's steering becomes:

turn = K_P × e + K_D × (e − e_previous).

```blocks
title PD steering
row err:io:"error e" -> kp:"K_P" -> s:sum -> mix:"BASE ± turn" -> car:plant:"car"
row d:"e − e_previous"@1 -> kd:"K_D"
edge err -> d
edge kd -> s
back car -> err "lineError()"
note s "turn"
```

### Why the loop rate matters

`e − e_previous` is a change per loop. If one loop takes 2 ms and the next 20 ms, the same drift gives a ten times different D term. Real controllers run at a **fixed rate**. Here the loop ends with `delay(20)`, so it runs about 50 times a second. The sensors and the steering are fast; 20 ms is short enough that the car moves less than 1 cm between two decisions at this speed.

## Step 1: Speed up and watch it fail

Start from the P controller with `BASE = 200`, `KP = 80` and `delay(20)`. Run it and watch the **Path trail**. The car follows the straights and gentle curves, but on each hairpin it runs wide, loses the line and turns back late. It finishes, but too slowly for the 15.5 s target.

**Hint:** Use the timeline under the sandbox to scrub back to a hairpin and see exactly where the car leaves the line.

## Step 2: Add the derivative term

```cpp
const float KP = 80;
const float KD = 150;
float lastError = 0;

void loop() {
  float error = lineError();
  float turn = KP * error + KD * (error - lastError);
  lastError = error;
  drive(BASE + turn, BASE - turn);
  delay(20);
}
```

Note the order: compute the D term with the **previous** error, then remember the current one for next time.

Walk through a hairpin entry. The line moves from under the middle eye (e = 0) to one eye right (e = +1) in one loop. P gives 80 and D gives 150 × (1 − 0) = 150: a hard turn early, before the error has grown. A few loops later the car has turned and the error is shrinking, e − e_previous is negative, and D takes steering away so the car does not overshoot.

**Hint:** If the car now shakes on the straights, K_D is too high for your speed. Halve it and try again.

## Step 3: Check the time

Run the full track. With K_D = 150 the car takes each hairpin tightly and reaches the finish in about 14.7 s.

The checker drives the car for 16 seconds. It must stay within 3 cm of the line 85% of the time and reach the finish within 15.5 s. Gains near these work as well; K_D anywhere between about 100 and 200 passes.

```simulator
solution
```

**Hint:** Tune in order: first find a K_P that follows the line without swinging, then add K_D until the bends tighten up. Changing both at once hides which one helped.

### Common mistakes

- **D with the wrong sign.** `KD = -150`, or `lastError - error`, steers with the motion instead of against it: every swing grows, and the car weaves off the track.
- **Updating lastError before using it.** Then e − e_previous is always 0 and D does nothing.
- **An uneven loop.** Printing a lot to Serial in some loops and not others changes the time step and makes D noisy.
- **Too much D.** D amplifies sudden jumps in the error (the line moving one eye is a jump), so a very high K_D makes the car twitch.

## Step 4: Going further

- **Plot the terms.** Print `KP * error` and `KD * (error - lastError)` on one line and open the serial plotter. See how D spikes on each hairpin entry.
- **Faster still.** Try BASE 230. Which gain do you have to change?
- **Add I.** Add `integral += error;` and `KI * integral` to the turn, with a small K_I like 0.5. On this track it barely helps; on a car with one weaker motor it removes the steady drift.
- **Tuning by numbers.** Look up the Ziegler–Nichols method: raise K_P until the car oscillates steadily, measure the period, and compute K_P and K_D from it.

**Hint:** Save a copy of a sketch that works before you start tuning.

## Quiz

```yaml
- question: What does the D term of a PID controller react to?
  options:
    - How large the error is
    - How fast the error is changing
    - The sum of all past errors
  answer: 1
  explanation: D is the gain times the change in error per step. It steers against the motion, which damps overshoot.
- question: The error was +1 last loop and is +0.5 now. KP = 80, KD = 150. What is the turn?
  options:
    - "+40 − 75 = −35"
    - "+40 + 75 = +115"
    - "+80"
  answer: 0
  explanation: "P = 80 × 0.5 = 40; D = 150 × (0.5 − 1) = −75. The error is shrinking, so D eases the steering early."
- question: Why does the PID loop end with a fixed delay(20)?
  options:
    - The motors need 20 ms to respond
    - So the change in error is always measured over the same time step
    - To save battery
  answer: 1
  explanation: The D term divides by the time step implicitly. A steady loop rate keeps it meaningful.
- question: With KD = −150 the car weaves off the line. Why?
  options:
    - A negative D steers with the error's motion, so every swing grows
    - Negative numbers break analogWrite
    - It makes the car slower
  answer: 0
  explanation: D should resist change. With the sign flipped it adds to it, which is unstable.
```
