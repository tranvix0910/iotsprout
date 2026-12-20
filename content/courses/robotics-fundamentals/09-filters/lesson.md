---
title: "Filters: moving average, low-pass and complementary"
slug: 09-filters
order: 9
summary: Smooth noisy readings with a moving average and a low-pass filter, and fuse a drifting gyro with a noisy accelerometer in a complementary filter.
durationMinutes: 55
level: intermediate
parts: []
goals:
  - Write a moving average with a ring buffer
  - Write an exponential low-pass filter and choose its weight
  - Explain why a gyro drifts and an accelerometer is noisy
  - Fuse them with a complementary filter
---

The last lesson averaged a block of readings. A robot cannot wait for a block: it needs a fresh, smooth value every loop. A **filter** updates its output with each new reading.

### Moving average

Keep the last N readings in a **ring buffer** and average them. Each new reading pushes out the oldest. Noise falls by √N, but the output lags by about N/2 samples.

### Exponential low-pass filter

One line and one variable:

y = y + β (x − y)

Each step moves the output a fraction β of the way towards the new reading. β = 1 is no filtering; β = 0.1 smooths a lot. It behaves like a moving average of about 2/β samples but needs no buffer.

### Two imperfect sensors

An IMU has two ways to measure tilt:

- The **accelerometer** feels gravity. Its tilt is right on average but noisy, and every bump or acceleration adds a false tilt.
- The **gyroscope** measures turn rate. Integrating it (angle += rate × dt) is smooth and fast, but any small bias adds up: a 0.5 °/s bias is 30° after a minute. That is **drift**.

### The complementary filter

Trust the gyro for fast changes and the accelerometer for the long-term average:

angle = α (angle + gyro × dt) + (1 − α) accel

```blocks
title Complementary filter
row gyro:io:"gyro rate" -> int:"angle + gyro·dt" -> ka:"× α" -> s:sum -> out:io:"angle"
row acc:io:"accel angle"@1 -> kb:"× (1 − α)"@2
edge kb -> s
back out -> int + "previous angle"
```

With α = 0.98 at 100 Hz, the accelerometer pulls the angle back with a time constant of about dt / (1 − α) = 0.5 s. Drift cannot build up and the noise is filtered.

## Step 1: Gyro alone and accelerometer alone

The sketch simulates 10 s: the true tilt is 0° for 1 s, then 20°. The gyro has a 0.5 °/s bias and the accelerometer ±6° of noise.

The gyro-only angle ends at 25°: 20° of real tilt plus 10 s × 0.5 °/s of drift.

**Hint:** Drift is not noise. It is a bias integrated over time, so it grows without limit.

## Step 2: Moving average and low-pass

Both settle near 20° (19.8° and 19.9° at the end), but they jitter and they lag the step at 1 s by several samples. Try β = 0.02 in the low-pass: smoother, but much slower to follow the step.

**Hint:** A filter that only uses the accelerometer cannot tell a real tilt from the robot braking hard. Only the gyro knows the difference.

## Step 3: The complementary filter

Fill in the line:

```cpp
comp = ALPHA * (comp + gyro * DT) + (1 - ALPHA) * accel;
```

It ends at 20.3°, and its mean error after 5 s is 0.28° against 2.86° for the raw accelerometer: ten times better.

```simulator
solution
```

**Hint:** If the result is far too large, you added `gyro` without `* DT`. The gyro gives degrees per second; one loop is 0.01 s.

### Try it in the sandbox

The balance robots in the balance course use exactly this filter on an MPU-6050 to know their lean angle. Their sketches print the filtered angle; compare it with the sandbox's true pitch in the telemetry.

### Common mistakes

- **α and 1 − α swapped.** 98% accelerometer brings all its noise straight through.
- **Uneven loop timing.** dt must be the real time between updates. Use a fixed-rate loop or measure it with `micros()`.
- **Mixing degrees and radians** between the gyro and the accelerometer angle.
- **Filtering the wrong thing.** Filter sensor readings, not the motor command, or you add lag inside the control loop.

### Exercises

1. Set α to 0.9 and 0.995. Which is noisier, and which drifts more?
2. Write the moving average without the loop, keeping a running sum.
3. Make the gyro bias 2 °/s. How does the complementary filter's error change?

## Quiz

```yaml
- question: "Why does integrating a gyro drift?"
  options:
    [
      "The gyro is too fast",
      "A small bias in the rate adds up over time",
      "Gravity pulls it",
      "It does not drift",
    ]
  answer: 1
  explanation: "angle += (rate + bias) × dt accumulates the bias every step."
- question: "In y = y + β(x − y), a smaller β gives…"
  options:
    [
      "Less smoothing, faster response",
      "More smoothing, slower response",
      "No change",
      "An unstable filter",
    ]
  answer: 1
  explanation: "Each step moves only a fraction β towards the new reading: smoother but slower."
- question: "The complementary filter trusts the gyro for…"
  options: ["The long-term average", "Fast changes", "Nothing", "Gravity"]
  answer: 1
  explanation: "The gyro is smooth and quick; the accelerometer corrects the long-term drift."
- question: "A moving average of 8 samples at 100 Hz lags by about…"
  options: ["0 ms", "40 ms", "800 ms", "8 s"]
  answer: 1
  explanation: "About N/2 samples, 4 × 10 ms = 40 ms."
```
