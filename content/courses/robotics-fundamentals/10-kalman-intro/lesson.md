---
title: "A first Kalman filter"
slug: 10-kalman-intro
order: 10
summary: Track a robot's position by predicting from its speed and correcting with a noisy sensor, weighting each by how uncertain it is.
durationMinutes: 60
level: advanced
parts: []
goals:
  - Describe an estimate as a value plus a variance
  - Run the predict and update steps of a one-dimensional Kalman filter
  - Explain what the Kalman gain means
  - Choose the process and measurement noise
---

The complementary filter blends two sources with a fixed weight. A **Kalman filter** works out the best weight at every step, from how uncertain each source is. It is the filter inside GPS receivers, phone orientation, drone flight controllers and robot localisation.

This lesson builds the simplest one: a robot driving along a corridor, knowing its own commanded speed and measuring its position with a noisy distance sensor at the end of the corridor.

### Value and variance

The filter keeps two numbers:

- x, its best estimate of the position.
- P, the **variance** of that estimate (σ²): how unsure it is.

### Predict

Move the estimate with the motion model, and grow the uncertainty because the motion is not perfect (wheels slip):

- x = x + v × dt
- P = P + Q

Q is the **process noise** variance per step.

### Update

A measurement z arrives, with variance R (**measurement noise**). Blend it in with the **Kalman gain**:

- K = P / (P + R)
- x = x + K (z − x)
- P = (1 − K) P

K is between 0 and 1. If our estimate is very unsure (P ≫ R), K ≈ 1: trust the sensor. If the sensor is very noisy (R ≫ P), K ≈ 0: keep the prediction. Each update shrinks P.

```blocks
title Kalman filter: predict, then update
row v:io:"speed v" -> pred:"x += v·dt, P += Q" -> s:sum -> k:"× K = P/(P+R)" -> upd:"x += K·y" -> out:io:"estimate x"
row z:io:"sensor z"@1
edge z -> s "measured"
back pred -> s "predicted"
back upd -> pred + "next step"
note s "y = z − x"
```

## Step 1: Set up the noise

The robot drives at 0.2 m/s with 0.1 s steps. Each step really moves 2 cm ± 2 cm (uniform), so Q = 0.0004 m² is a fair guess. The sensor has σ = 5 cm, so R = 0.0025 m².

The filter starts at x = 0 with P = 1 m²: it knows it knows nothing.

**Hint:** Q and R are variances, so square the standard deviations: 5 cm = 0.05 m, R = 0.0025 m².

## Step 2: Predict

The two predict lines are written for you. Without the update, x would follow the commanded speed and P would grow forever: dead reckoning.

**Hint:** Predict uses what the robot _commands_, not what it measures. In a real robot that is the wheel encoders' distance or the motor command.

## Step 3: Update

Fill in the gain:

```cpp
float K = P / (P + R);
```

On step 1 K is 0.998: the filter knows nothing, so it copies the sensor. By step 100 K has settled at 0.328: the filter now trusts its prediction twice as much as one sensor reading. The position error drops from 4.9 cm (the raw sensor) to 2.4 cm.

```simulator
solution
```

**Hint:** If K stays near 1 forever, you never shrank P after the update. If K goes to 0 and the estimate stops following the sensor, you forgot to add Q in predict.

### Common mistakes

- **Standard deviations for variances.** Q and R are σ².
- **Q = 0.** The filter becomes certain, K goes to 0 and it ignores every measurement, even when the robot is lifted and moved.
- **Tuning by guesswork only.** Measure R: put the robot still and compute the sensor's variance, as in the noise lesson.
- **Using it for things that are not roughly Gaussian.** A sonar that sometimes reports a far wall by mistake needs outlier rejection first.

### Exercises

1. Make R ten times bigger. What does the gain settle to, and is the estimate better or worse?
2. Make the robot's true speed 0.22 m/s while the filter predicts 0.2. What happens to the error?
3. Extend the state to position and speed (a 2×2 P matrix). That is the standard tracking filter.

### Going further

Real robots have more than one state and non-linear models (a car's heading changes how x and y move). The **extended Kalman filter** (EKF) linearises the model at each step, and is what ROS's `robot_localization` and most drone autopilots run. The next lesson's histogram filter is the other classic approach.

## Quiz

```yaml
- question: "What does a Kalman gain of 0.9 mean?"
  options:
    [
      "Trust the prediction 90%",
      "Move 90% of the way towards the measurement",
      "The sensor is 90% accurate",
      "90% of readings are rejected",
    ]
  answer: 1
  explanation: "x += K (z − x): K = 0.9 moves most of the way to the measurement."
- question: "What happens to P in the predict step?"
  options: ["It shrinks", "It grows by Q", "It is reset to R", "It stays the same"]
  answer: 1
  explanation: "Motion adds uncertainty: P = P + Q."
- question: "A sensor has σ = 0.1 m. What is R?"
  options: ["0.1", "0.01", "0.316", "1"]
  answer: 1
  explanation: "R is the variance, σ² = 0.01 m²."
- question: "Why does the gain start near 1?"
  options:
    [
      "The sensor is perfect at first",
      "The filter starts with a large P: it knows little",
      "Q is large",
      "It is a bug",
    ]
  answer: 1
  explanation: "With P ≫ R, K = P / (P + R) ≈ 1."
```
