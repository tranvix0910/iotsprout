---
title: "Sensors and noise"
slug: 08-sensors-and-noise
order: 8
summary: Measure a noisy sensor's mean and standard deviation, and prove that averaging N readings shrinks the noise by the square root of N.
durationMinutes: 45
level: beginner
parts: []
goals:
  - Describe a sensor reading as the true value plus noise
  - Compute the mean and standard deviation of many readings
  - Predict how much averaging reduces noise
  - Name the resolution limits of an ADC and an ultrasonic sensor
---

No sensor gives the true value. A sonar pointed at a wall 50 cm away reads 49.3, 50.8, 50.1, 48.9… The sandbox adds noise to every sensor on purpose, with the amounts from their datasheets, so code that works there works with real parts too.

### Signal plus noise

Think of each reading as **true value + noise**. Two numbers describe the noise:

- The **mean** (average) of many readings. If it is not the true value, the sensor has a **bias** (an offset); calibration fixes it.
- The **standard deviation** σ: how far a typical reading is from the mean. About 68% of readings fall within ±1σ and 95% within ±2σ for bell-shaped (Gaussian) noise.

σ² is the **variance**. A handy formula for both from one pass over the data:

mean = Σx / n, σ = √(Σx² / n − mean²)

### Averaging

Averaging N independent readings keeps the mean and divides σ by **√N**. Four readings halve the noise; sixteen quarter it. The cost is time: 16 sonar readings take 16 × 30 ms ≈ half a second, during which a robot moves.

```blocks
title A reading, and an average of N
row tv:io:"true value" -> s:sum -> avg:"average N" -> out:io:"mean, σ / √N"
row nz:io:"noise σ"@0
edge nz -> s
note s "one reading"
```

### Resolution

Some limits are not noise but **quantisation**: the Uno's 10-bit ADC splits 0–5 V into 1024 steps of 4.88 mV. An HC-SR04 times the echo in microseconds; sound covers 0.0343 cm per µs, there and back, so each microsecond is 0.017 cm.

## Step 1: A noisy sensor

`readSensor()` returns 50 cm plus noise. The noise is the sum of four random numbers between −1 and +1. By the **central limit theorem**, adding several random numbers gives a bell curve; this one has σ ≈ 1.15 cm.

`randomSeed(42)` makes the "random" sequence the same every run, so your numbers match the checker's. On a real robot you would never seed with a constant.

**Hint:** `random(-1000, 1001) / 1000.0` gives a number from −1.000 to 1.000. The `.0` matters: dividing by the integer 1000 would give −1, 0 or 1.

## Step 2: Mean and standard deviation

Fill in the standard deviation:

```cpp
sd = sqrt(sumSq / n - mean * mean);
```

200 single readings: mean 49.9 cm, σ 1.2 cm.

**Hint:** Without the square root you get the variance, in cm². It has the wrong unit, which is the easiest way to spot the mistake.

## Step 3: Average 16 readings

`stats(100, 16, …)` makes each sample the average of 16 readings. σ drops to 0.27 cm, close to the predicted 1.15 / √16 = 0.29 cm.

```simulator
solution
```

**Hint:** Averaging only helps against noise that changes between readings. A bias, or a wall that is really at 52 cm because the sonar is mounted crooked, stays.

### Try it in the sandbox

Open the [obstacle avoider](/playground?example=robot-avoider), run it and open the telemetry. The sonar's distance trace is jagged even when the robot drives straight at a flat wall. Add `Serial.println(distance)` to its loop and compare a few readings.

### Common mistakes

- **Averaging too much.** A long average lags: by the time it reacts, the robot has hit the wall. The filters lesson shows better tools.
- **Averaging readings that are not independent.** Reading an analog pin 16 times in a row in 1 ms does not average out a noise that changes every 10 ms.
- **Integer maths.** `int` sums of many large readings can overflow; use `long` or `float`.
- **Seeding with a constant on a real robot.** Use `randomSeed(analogRead(A5))` on an unconnected pin, or do not seed at all.

### Exercises

1. Average 4 readings instead of 16. Does σ halve?
2. Add a 2 cm bias to `readSensor()`. Which number changes, the mean or σ?
3. Make the noise from 12 random numbers and divide by 3. What σ do you get?

## Quiz

```yaml
- question: "You average 25 independent readings with σ = 5 cm. What is the new σ?"
  options: ["5 cm", "1 cm", "0.2 cm", "25 cm"]
  answer: 1
  explanation: "σ / √N = 5 / 5 = 1 cm."
- question: "A sensor's readings average 52 cm for a wall at exactly 50 cm. This is…"
  options: ["Noise", "A bias, fixed by calibration", "Quantisation", "Normal for every sensor"]
  answer: 1
  explanation: "A steady offset of the mean is a bias. Averaging does not remove it; calibration does."
- question: "What is the Uno's ADC step size on 5 V?"
  options: ["1 mV", "4.88 mV", "19.5 mV", "0.5 V"]
  answer: 1
  explanation: "5 V / 1024 steps ≈ 4.88 mV."
- question: "What does randomSeed(42) do?"
  options:
    [
      "Makes the noise bigger",
      "Starts the same pseudo-random sequence every run",
      "Turns noise off",
      "Picks a truly random number",
    ]
  answer: 1
  explanation: "random() is pseudo-random; the same seed always gives the same sequence."
```
