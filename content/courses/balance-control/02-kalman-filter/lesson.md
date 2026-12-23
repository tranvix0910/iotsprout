---
title: "Kalman filter"
slug: 02-kalman-filter
order: 2
summary: Replace the complementary filter with a two-state Kalman filter that estimates the tilt and the gyro's bias, and learn what Q and R mean.
durationMinutes: 60
level: advanced
parts: [tb6612, mpu6050, wheel-encoder]
goals:
  - Explain a Kalman filter as predict, then correct, weighted by how sure each side is
  - Write the two-state tilt filter (angle and gyro bias) and its covariance update
  - Choose Q and R and predict what happens when each is too big or too small
  - Compare the Kalman filter with the complementary filter on the same robot
---

In lesson 1 the complementary filter mixed the gyro and the accelerometer with a fixed weight, α = 0.98. That works, but the weight is a guess, and the gyro's bias is removed only once, at start-up. A **Kalman filter** works out the best weight at every step from how uncertain each source is, and it estimates the bias as it goes. It is the standard tool for fusing sensors: phones, drones and spacecraft use it.

You start from the finished robot of lesson 1, with its filter line replaced by the raw accelerometer angle, so the robot falls. You write the Kalman filter and the robot stands again.

### The idea: predict, then correct

The filter keeps an **estimate** of the state and a number for how sure it is, the **variance** P (the square of the expected error). Every step does two things:

1. **Predict.** Move the estimate forward with a model: the angle changes by the gyro's rate times dt. The model is not perfect, so P grows by Q, the **process noise**.
2. **Correct.** Compare the prediction with a measurement, the accelerometer's angle. The difference y = measured − predicted is the **innovation**. Move the estimate a fraction K of the way towards the measurement: θ ← θ + K·y.

The **Kalman gain** K is the heart of it. With the measurement's variance R:

K = P / (P + R)

If the prediction is very uncertain (P large) compared with the measurement, K is near 1 and the filter trusts the measurement. If the measurement is very noisy (R large), K is near 0 and the filter trusts its prediction. After correcting, the uncertainty shrinks: P ← (1 − K)·P.

```blocks
title Kalman filter: predict, then correct
row gyro:io:"gyro rate" -> pred:"predict θ, P += Q" -> s:sum -> k:"× K = P/(P+R)" -> upd:"θ += K·y" -> out:io:"angle θ"
row acc:io:"accel angle"@1
edge acc -> s "measured"
back pred -> s "predicted"
back upd -> pred + "next step"
note s "innovation y"
```

### One state first

With one state (only the angle), the whole filter is four lines:

```cpp
angle += rate * dt;          // predict
P += Q * dt;
float K = P / (P + R);       // correct
angle += K * (accAngle - angle);
P *= 1 - K;
```

Run it a few steps in your head. P grows by Q·dt every step and shrinks by the factor (1 − K). It settles at a value where both balance, and then K is constant. A one-state Kalman filter in steady state **is** a complementary filter, with 1 − α = K. The Kalman filter tells you which α to use from Q and R.

### Two states: the angle and the gyro's bias

The gyro's bias b is slowly changing and unknown, so add it to the state: x = (θ, b). The prediction uses the corrected rate:

θ ← θ + dt · (ω − b), b ← b

Now P is a 2 × 2 matrix: P₀₀ is the angle's variance, P₁₁ the bias's, and P₀₁ = P₁₀ how their errors are linked. The prediction of P, from the general formula P ← F·P·Fᵀ + Q with F = [[1, −dt], [0, 1]], works out to

P₀₀ += dt · (dt·P₁₁ − P₀₁ − P₁₀ + Q_angle)
P₀₁ −= dt · P₁₁, P₁₀ −= dt · P₁₁
P₁₁ += Q_bias · dt

The accelerometer measures only the angle, so the correction has a gain for each state: K₀ = P₀₀ / S and K₁ = P₁₀ / S with S = P₀₀ + R. The angle moves by K₀·y, the bias by K₁·y. The link P₁₀ is what lets the filter learn the bias: when the angle keeps drifting the same way, the filter blames the bias.

### Choosing Q and R

R is the variance of one accelerometer angle. While the robot stands still, the accelerometer angle wobbles by a few hundredths of a degree from noise, and when the wheels push, by much more. R = 0.03 (in degrees squared) is a common starting value for the MPU6050. Q_angle = 0.001 and Q_bias = 0.003 say the gyro model is good and the bias wanders slowly. The rules of thumb:

- R too small: the filter trusts every accelerometer reading and copies its errors, as the accelerometer-only robot did in lesson 1.
- Q too big: the same thing from the other side; the prediction looks so uncertain that K goes to 1.
- R too big or Q too small: the filter barely listens to the accelerometer and drifts like a gyro.

## Step 1: Add the filter's state

Below the other globals, add the noise settings and the filter's state:

```cpp
const float Q_ANGLE = 0.001, Q_BIAS = 0.003, R_MEASURE = 0.03;
float bias = 0, P00 = 0, P01 = 0, P10 = 0, P11 = 0;
```

`angle` already exists from lesson 1 and is the filter's first state. Starting P at zero says "the starting angle from the accelerometer is exactly right"; the filter then learns how wrong it was.

**Hint:** Keep the lesson 1 constant `ALPHA` for now; you can delete it once the Kalman filter works.

## Step 2: Write the filter

```cpp
float kalman(float accAngle, float rate, float dt) {
  // Predict: the angle moves by the bias-corrected rate; the uncertainty grows.
  angle += dt * (rate - bias);
  P00 += dt * (dt * P11 - P01 - P10 + Q_ANGLE);
  P01 -= dt * P11;
  P10 -= dt * P11;
  P11 += Q_BIAS * dt;
  // Correct: the gain K says how far to move towards the measurement.
  float S = P00 + R_MEASURE;
  float K0 = P00 / S, K1 = P10 / S;
  float y = accAngle - angle;  // the innovation: measured minus predicted
  angle += K0 * y;
  bias += K1 * y;
  float p00 = P00, p01 = P01;
  P00 -= K0 * p00;
  P01 -= K0 * p01;
  P10 -= K1 * p00;
  P11 -= K1 * p01;
  return angle;
}
```

Walk through it: the first block is the predict step, the second the correct step. `p00` and `p01` keep the old values, because the four covariance lines would otherwise use values already changed by the lines above them. In `loop()`, replace the line that sets `angle` with `kalman(accAngle, rate, dt);`.

Run it. The robot stands as it did with the complementary filter.

When you check your work, the checker runs your sketch for 30 seconds: no tilt over 10° after the first half second, and the robot still on its 30 cm spot at the end.

```simulator
solution
```

**Hint:** If the robot falls at once, check the sign of the innovation: it is measured minus predicted, `accAngle - angle`. If it falls after a second or two, check that the predict step adds `dt * (rate - bias)` to the angle.

### Common mistakes

- **Innovation backwards.** Every correction pushes the estimate away from the measurement and the angle runs off.
- **Prediction forgotten.** The angle moves only when the accelerometer pulls it, so it lags the real tilt and the loop reacts late.
- **Overwriting P too early.** Updating P00 before computing P10's update uses the new value. Copy the old values first.
- **R too small or Q too big.** The filter copies the accelerometer's errors, and the robot falls when the wheels accelerate.
- **Units.** The rate must be in degrees per second if the angle is in degrees, and dt in seconds.

## Step 3: Going further

- Print `bias` every second. It settles near the gyro's real bias after calibration, a fraction of a degree per second.
- Print `K0` as the filter runs. It settles to a constant: that is the 1 − α of an equivalent complementary filter. Compare it with 0.02.
- Remove the start-up calibration (`gyroBias = 0`) and see the filter find the bias by itself.
- An **extended Kalman filter** (EKF) handles models that are not linear, such as the full 3D attitude of a drone, by linearising the model at every step. A drone flight controller runs one with 7 to 15 states.

**Hint:** Change Q and R by factors of 10, not small steps: the filter's behaviour depends on their ratio, which spans many orders of magnitude.

## Quiz

```yaml
- question: What does the Kalman gain K = P / (P + R) do when the accelerometer is very noisy (R large)?
  options:
    - K goes towards 1, so the filter follows the accelerometer
    - K goes towards 0, so the filter trusts its gyro prediction
    - K does not depend on R
  answer: 1
  explanation: A big R makes the denominator large and K small, so a noisy measurement only nudges the estimate.
- question: Why does the filter have the gyro's bias as a second state?
  options:
    - So it can estimate the bias and subtract it while running, instead of only once at start-up
    - Because the accelerometer has a bias too
    - It is needed to compute atan2
  answer: 0
  explanation: The bias drifts with temperature and time. As a state, the filter keeps learning it from the innovation, through the link P₁₀ between angle and bias errors.
- question: What is the innovation y in the correct step?
  options:
    - The predicted angle minus the measured angle
    - The measured angle minus the predicted angle
    - The gyro rate times dt
  answer: 1
  explanation: "y = accAngle − angle: how far the measurement is from the prediction. The estimate moves by K·y towards the measurement."
- question: In steady state, how is a one-state Kalman filter related to the complementary filter?
  options:
    - It is the same filter, with 1 − α equal to the steady Kalman gain
    - It is always more accurate by a factor of two
    - They are unrelated
  answer: 0
  explanation: Once P settles, K is constant and the update θ ← θ + K·(θ_acc − θ) is exactly a complementary filter with 1 − α = K.
```
