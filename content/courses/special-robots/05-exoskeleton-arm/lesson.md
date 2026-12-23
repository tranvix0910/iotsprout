---
title: "Exoskeleton arm assist: help a muscle lift"
slug: 05-exoskeleton-arm
order: 5
summary: An EMG sensor on the biceps tells an elbow servo when its wearer is trying to lift. Work out the elbow torque a 2 kg load needs, filter the EMG envelope, and make the servo lift with the muscle.
durationMinutes: 60
level: advanced
parts: [emg-sensor, servo]
goals:
  - Work out the torque about the elbow from the forearm's weight and a load in the hand
  - Explain what an EMG sensor measures and why its envelope is noisy
  - Smooth a signal with an exponential moving average and pick a threshold
  - Drive a 270° servo with Servo.h's write and explain the mapping
---

Exoskeletons help people who have lost strength after a stroke, and help workers lift heavy things without hurting their backs. The simplest kind is a powered elbow: a motor on a cuff around the arm adds torque when the wearer bends their elbow.

How does it know when to help? Muscles are switched on by electrical signals from the nerves, and electrodes on the skin over the muscle pick them up: **electromyography**, EMG. The louder the signal, the harder the muscle works.

In the **Sandbox** tab a stand holds a wearer's upper arm still with the elbow 0.5 m up. The forearm and hand hang from the elbow, holding a 2 kg dumbbell. A DS3218 servo on the elbow cuff turns the elbow with the arm, and a MyoWare-style EMG sensor on the biceps reads the muscle. The wearer's biceps is simulated: relaxed for 1.5 s, then trying to lift with all it has for 6 s, then relaxed again.

### The torque the elbow needs

Gravity pulls on the forearm and on the dumbbell. About the elbow, each makes a torque equal to its weight times its horizontal distance from the elbow (the lever arm). With the forearm level:

- Forearm and hand: 1.5 kg (about 2.2 % of a 70 kg body, from anthropometric tables) with its centre of mass about 0.13 m from the elbow: 1.5 × 9.81 × 0.13 ≈ 1.9 N·m.
- Dumbbell: 2 kg at 0.29 m: 2 × 9.81 × 0.29 ≈ 5.7 N·m.

Together about 7.6 N·m. The simulated biceps can give 6.5 N·m at most: weakened, as after an injury. On its own it can raise the arm partway but not hold it level.

The DS3218 adds up to 19 kgf·cm ≈ 1.9 N·m. Muscle plus servo: 8.4 N·m, enough.

### What the EMG sensor gives

The raw EMG is a fast, noisy signal of a few millivolts. The sensor board amplifies it, rectifies it (takes its absolute value) and smooths it into an **envelope**: a voltage that rises with the muscle's effort. Here it is about 0.3 V at rest and about 3.5 V at a full contraction, plus noise of about 60 mV. On the Uno's 10-bit ADC that is about 60 counts at rest and 700 at full effort.

From the muscle's signal to the extra elbow torque:

```blocks
title EMG assist loop
row emg:"EMG sensor" -> env:"envelope (smoothed)" -> dec:"threshold: help or not" -> srv:"DS3218 on the cuff" -> arm:plant:"forearm + dumbbell"
row mus:io:"biceps torque"@3
edge mus -> arm
back arm -> emg "muscle effort"
```

## Step 1: Wire the EMG sensor

| EMG pin | Uno pin | What it does           |
| ------- | ------- | ---------------------- |
| VCC     | 5V      | power                  |
| GND     | GND     | ground                 |
| SIG     | A0      | the envelope, 0 to 5 V |

The servo's signal is on D9.

**Hint:** SIG is an analog output: it must go to one of A0–A5 for analogRead to measure it.

## Step 2: Smooth the envelope

The envelope still carries noise. A single reading can jump past a threshold for no reason, and the servo would twitch. The sketch smooths it with an **exponential moving average**:

```cpp
level = ALPHA * analogRead(EMG_PIN) + (1 - ALPHA) * level;
```

Each new reading counts for 10 % (α = 0.1), and the old average for 90 %. It reacts within a few tenths of a second (100 readings × 10 ms ≈ 1 s for 99 %), and the noise shrinks by about √(α / (2 − α)) ≈ 0.23.

**Hint:** A bigger α reacts faster but lets more noise through. Try 0.3 and watch the serial monitor.

## Step 3: Decide when to help, and move the elbow

Fill in the decision:

```cpp
bool lifting = level > THRESHOLD;
if (lifting && angle < UP) angle++;
if (!lifting && angle > DOWN) angle--;
elbow.write(map(angle, 0, 270, 0, 180));
```

THRESHOLD = 300 counts, about 1.5 V: well above the resting 60 and the noise, well below the 700 of a full contraction. While the muscle works, the servo turns the elbow toward level, one degree every 10 ms (100°/s, a gentle pace for an arm), and back down when it relaxes.

The DS3218 turns 270°, but Servo.write takes 0 to 180: it maps 180 to the longest pulse (2500 µs here, set by `attach(pin, 500, 2500)`). So the sketch maps its 0–270° angles onto 0–180.

Run it, then check your work.

**Hint:** If the arm never lifts, print `level` and compare it with THRESHOLD while the muscle works.

## Step 4: Common mistakes, and going further

**Threshold too high.** At 900 counts the envelope never gets there, and the exoskeleton never helps.

**Ignoring the EMG.** `bool lifting = true;` lifts the arm, but when the wearer relaxes at 7.5 s the servo keeps forcing the elbow up. An assist must follow the wearer both ways; the checkpoint checks that the arm is back down at the end.

**Forgetting the mapping.** `elbow.write(225)` is clamped to 180, which on a 270° servo is 180°, nowhere near level. The arm stays low.

**Safety.** Real exoskeletons limit the motor's torque and speed, stop if the EMG signal disappears (an electrode falling off reads as "relaxed", the safe side), and have a mechanical end stop so the elbow can never be bent past its natural range.

**Exercises:**

- Make the assist proportional: instead of all-or-nothing, set the target angle from the level, map(level, 60, 700, DOWN, UP). How does it feel different?
- Measure how long after the muscle starts working the servo starts moving. Where does the delay come from?
- Put a second EMG sensor on the triceps and lower the arm actively when it fires.

**Hint:** The Telemetry panel shows the servo input `servo1` (the pulse width).

## Quiz

```yaml
- question: A 2 kg dumbbell is held 0.29 m from the elbow, forearm level. About what torque does it make about the elbow?
  options:
    - "About 0.6 N·m"
    - "About 5.7 N·m"
    - "About 57 N·m"
  answer: 1
  explanation: τ = m·g·d = 2 × 9.81 × 0.29 ≈ 5.7 N·m.
- question: What does an EMG sensor's envelope output measure?
  options:
    - The muscle's length
    - How strongly the muscle is being activated by the nerves
    - The arm's angle
  answer: 1
  explanation: It is the rectified, smoothed electrical activity of the muscle, which rises with effort.
- question: Why smooth the envelope before comparing it with a threshold?
  options:
    - The noise would make single readings cross the threshold and the servo twitch
    - analogRead is too slow otherwise
    - To save memory
  answer: 0
  explanation: An exponential moving average trades a little delay for much less noise.
- question: Servo.write takes 0 to 180, but the DS3218 turns 270°. How does the sketch command 225°?
  options:
    - elbow.write(225)
    - elbow.write(map(225, 0, 270, 0, 180)), which is 150
    - It cannot
  answer: 1
  explanation: Servo.write's 0–180 spans the servo's full pulse range, which on this servo is 270°.
```
