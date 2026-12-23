---
title: "Self-balancing robot"
slug: 01-self-balancing-robot
order: 1
summary: Keep a two-wheeled robot upright with an MPU6050, a complementary filter and a PID loop, then stop it from wandering with its wheel encoders.
durationMinutes: 75
level: intermediate
parts: [tb6612, mpu6050, wheel-encoder]
goals:
  - Explain why a two-wheeled robot is an inverted pendulum and why it falls without control
  - Work out the tilt from an accelerometer and a gyro, and say what each gets wrong on its own
  - Fuse the two with a complementary filter and pick its constant from a time constant
  - Write a PD balance loop and add an outer loop on wheel speed and position
  - Tune the gains in a repeatable order and recognise the symptoms of each wrong gain
---

A self-balancing robot stands on two wheels side by side, like a Segway. It has no third wheel to lean on, so it falls over as soon as nothing holds it up. The only thing that keeps it standing is a control loop that runs 200 times a second: measure the tilt, drive the wheels under the falling body, measure again. In this lesson you build that loop for the robot in the **Sandbox** tab and pass a 30 second test.

The robot and its circuit are already built: a 140 mm tower on two 85 mm wheels, two JGA25 gear motors on a **TB6612FNG** motor driver, two wheel encoders, and the 2S battery on the top deck. You wire the **MPU6050** and write the sketch.

### Why it falls: the inverted pendulum

Balance a broom upright on your hand and you are solving the same problem. The broom is an **inverted pendulum**: a mass on a stick, pivoting at the bottom. When it leans by an angle θ, gravity pulls its centre of mass sideways with a torque m·g·l·sin θ about the pivot, where l is the height of the centre of mass above the pivot. For small angles sin θ ≈ θ, and the equation of motion is

θ̈ = (g / l) · θ

The tilt's acceleration grows with the tilt itself. A tilt of 1° becomes 2°, which falls faster, which becomes 4°. The solution grows like e^(t/τ) with the **time constant** τ = √(l / g). For this robot l ≈ 0.11 m above the axle (the battery on top pulls it up), so τ = √(0.11 / 9.81) ≈ 0.11 s. A small tilt doubles about every 0.07 s (ln 2 · τ). Your loop must react much faster than that. At 200 Hz it gets 15 looks in each doubling time, which is plenty.

This is also why a tall robot is easier to balance than a short one: a bigger l gives a slower fall. A broom is easier to balance than a pencil for the same reason.

### How the wheels push it back

The robot has no muscles at the top, only wheels at the bottom. When the body leans forward, driving the wheels forward moves the pivot back under the centre of mass, like moving your hand under the broom. Accelerating the base by a tilts the body back with θ̈ = (g·θ − a) / l. To stop the fall, the wheels must accelerate in the direction of the lean, harder the more it leans.

### Measuring the tilt

The MPU6050 has two sensors in one chip, and each gets the tilt wrong in its own way.

**The accelerometer** measures the force that holds the chip up, which at rest is gravity pointing up. Tilt the chip by θ and gravity splits between its X axis (forward) and its Z axis (up): a_x = g·sin θ and a_z = g·cos θ. So θ = atan2(a_x, √(a_y² + a_z²)). This is correct on average but **noisy**, and worse, it cannot tell gravity from motion: when the wheels accelerate the robot forward by a, the chip also feels a, and the computed angle jumps by about atan(a / g). A balance loop that trusts it fights its own acceleration.

**The gyroscope** measures the rate of rotation in degrees per second. Add up (integrate) the rate over time and you get the angle: θ ← θ + ω·dt. It is smooth and does not care about acceleration, but every gyro has a small **bias**: it reads, say, 0.3 °/s while standing still. Integrated, the bias becomes an angle that **drifts** without limit, 18° after a minute.

### The complementary filter

Each sensor is good where the other is bad: the gyro over short times, the accelerometer over long times. The **complementary filter** blends them:

θ ← α · (θ + ω·dt) + (1 − α) · θ_acc

Each step it moves the angle by the gyro, then pulls it a small fraction (1 − α) of the way towards the accelerometer's angle. For fast changes it behaves like the gyro; over a long time the accelerometer wins and the drift is cancelled. The filter's time constant is T = α·dt / (1 − α). With α = 0.98 and dt = 5 ms, T ≈ 0.25 s: changes faster than a quarter of a second come from the gyro, slower ones from the accelerometer. The name says the two weights add up to one: α + (1 − α) = 1.

```blocks
title Complementary filter
row gyro:io:"gyro rate ω" -> int:"θ + ω·dt" -> ka:"× α" -> s:sum -> out:io:"angle θ"
row acc:io:"accel angle"@1 -> kb:"× (1 − α)"@2
edge kb -> s
back out -> int + "previous θ"
```

### PID, and why balance needs two loops

The controller turns the angle into a motor command. A **PD** controller uses the angle and its rate:

u = −(K_p · θ + K_d · θ̇)

K_p (proportional) pushes back harder the more the robot leans. K_d (derivative) pushes against the speed of the fall, which damps the swinging. The gyro gives θ̇ directly, which is much cleaner than differentiating the angle. An **I** term (integral) would remove a steady lean caused by an off-centre battery; here the second loop does that job.

The angle loop alone keeps the body upright, but the robot can stand upright while rolling away at a steady speed: a slight forward lean balanced by a steady acceleration. It drives faster and faster until the motors run out of speed, and then it falls. So a second, slower loop watches the wheels through the encoders:

u = −(K_p · θ + K_d · θ̇) + K_v · v + K_x · x

where v is the wheel speed and x the distance travelled, both in encoder counts. The signs look backward but are right: to stop moving forward, the robot must first lean backward, and to lean backward it must briefly drive its wheels forward, out from under itself. The outer terms do exactly that.

```blocks
title Balance loop with encoder loop
row imu:"MPU6050 + filter" -> pd:"−(KP·θ + KD·θ̇)" -> s:sum -> pwm:"constrain ±255" -> drv:"TB6612 + motors" -> bot:plant:"robot"
row enc:"encoders"@1 -> kv:"KV·v + KX·x"@2
edge kv -> s
back bot -> imu "tilt"
back bot -> enc "wheel turns"
```

### LQR: where the gains come from

PID is tuned by hand. A **linear-quadratic regulator** (LQR) computes all four gains at once from a model of the robot. You write the robot's motion as x' = A·x + B·u with the state x = (θ, θ̇, x, v), then choose how much you care about each error and about the motor effort with two weights Q and R. LQR finds the gain row K that minimises the total cost ∫(xᵀQx + uᵀRu) dt, and the controller is u = −K·x: the same four-term formula as above, with gains on θ, θ̇, x and v. So the PD loop plus the encoder loop is an LQR controller in shape. LQR also tells you that the position and speed gains must have the "wrong" sign, which the hand tuning below finds by trial. Computing K needs a matrix solver (MATLAB's `lqr`, or Python's `scipy.linalg.solve_continuous_are`), and the result is only as good as the model, so on a real robot the gains still get a final hand tuning.

## Step 1: Wire the MPU6050

The MPU6050 (`imu1`) talks over **I2C**, a two-wire bus. On the Uno, I2C is on A4 (SDA, data) and A5 (SCL, clock). Wire:

| MPU6050 pin | Board pin | What it is |
| ----------- | --------- | ---------- |
| VCC         | 5V        | power      |
| GND         | GND       | ground     |
| SDA         | A4        | I2C data   |
| SCL         | A5        | I2C clock  |

The module sits on the middle deck with its X axis pointing forward and Z up, so a forward lean is a rotation about its Y axis. The TB6612FNG and the encoders are already wired: PWMA (5), AIN1 (7) and AIN2 (8) run the left wheel, PWMB (6), BIN1 (9) and BIN2 (10) the right, STBY (4) must be HIGH, and the encoders' A channels are on the interrupt pins 2 and 3.

What you should see: nothing yet. Press Run and the robot tips over in about a second. That is the inverted pendulum with no controller.

**Hint:** If the wiring check fails on SDA or SCL, you may have swapped them. SDA is the data line and goes to A4.

## Step 2: Read the tilt

The MPU6050 starts asleep. Wake it by writing 0 to its power register 0x6B, then read 14 bytes from register 0x3B: accelerometer X, Y, Z, the temperature, and gyro X, Y, Z, each as a 16-bit number, high byte first.

```cpp
int16_t read16() { return Wire.read() << 8 | Wire.read(); }

void readImu(float &accAngle, float &rate) {
  Wire.beginTransmission(MPU);
  Wire.write(0x3B);
  Wire.endTransmission(false);
  Wire.requestFrom(MPU, (byte)14);
  int16_t ax = read16(), ay = read16(), az = read16();
  read16();  // temperature
  read16();  // gyro x
  int16_t gy = read16();
  read16();  // gyro z
  accAngle = atan2((float)ax, sqrt((float)ay * ay + (float)az * az)) * 180 / PI;
  rate = -gy / 131.0;  // nose up is negative about the chip's Y axis
}
```

`atan2` gives the angle from the two components of gravity; the result is negative when the robot leans forward. At the default range the gyro gives 131 counts per °/s. The minus sign makes a nose-up rotation positive, the same sign as the angle.

In `setup()`, measure the gyro's bias while the robot stands still: average 100 readings and subtract it from every reading after that. This removes most of the drift before the filter even starts.

**Hint:** If every reading is 0, the chip is still asleep: check that `setup()` writes 0 to register 0x6B after `Wire.begin()`.

## Step 3: Fuse the sensors

Run the loop at a fixed rate. `delay()` would add the time the loop itself takes, so use `micros()` and a deadline:

```cpp
const unsigned long DT_US = 5000;  // a 200 Hz control loop
const float ALPHA = 0.98;

void loop() {
  if (micros() - last < DT_US) return;
  last += DT_US;
  float dt = DT_US / 1e6;
  float accAngle, rate;
  readImu(accAngle, rate);
  rate -= gyroBias;
  angle = ALPHA * (angle + rate * dt) + (1 - ALPHA) * accAngle;
  // ...
}
```

`last += DT_US` (not `last = micros()`) keeps the period exact even if one loop runs late. Start `angle` from the accelerometer's reading in `setup()`, so the filter does not need a second to settle.

**Hint:** Print `angle` and `accAngle` side by side and open the serial plotter. While the robot stands, `angle` is the smooth one; when it starts to fall, both agree.

## Step 4: Close the loop

Count the encoder pulses in interrupts (A on pins 2 and 3, the B channel says which way the wheel turns), and once per loop work out the average count and a smoothed speed:

```cpp
noInterrupts();
long count = (countL + countR) / 2;
interrupts();
speedCounts = 0.9 * speedCounts + 0.1 * (count - lastCount) / dt;
lastCount = count;

float out = -(KP * angle + KD * rate) + KV * speedCounts + KX * count;
int pwm = constrain((int)out, -255, 255);
if (abs(angle) > 45) pwm = 0;  // fallen over: stop the wheels
motor(PWMA, AIN1, AIN2, pwm);
motor(PWMB, BIN1, BIN2, pwm);
```

`noInterrupts()` stops an encoder interrupt from changing a 4-byte `long` halfway through reading it. The `abs(angle) > 45` line is a safety cut-out that every real balancing robot has: once it is down, spinning the wheels only damages things.

Start with the gains of the solution: K_p = 100, K_d = 1, K_v = 0.6 and K_x = 0.15. Run it. The robot stands, rocks gently back and forth over a few centimetres, and keeps doing so.

When you check your work, the checker runs your sketch for 30 seconds. The robot must never tilt more than 10° after the first half second, and it must end within 30 cm of where it started.

```simulator
solution
```

**Hint:** If the robot throws itself over at once, the sign of the angle loop is backward: leaning forward (a negative angle) must give a positive PWM, forward. If it stands for a few seconds and then rolls away, the encoder loop is missing or has the wrong sign.

### Tuning, step by step

Tune in this order, one gain at a time, on the real robot or in the sandbox:

1. Set K_d, K_v and K_x to 0. Raise K_p until the robot pushes back hard against a lean and starts to oscillate quickly. Too small and it just falls slowly; the motors push too gently to beat gravity.
2. Raise K_d until the fast oscillation dies away. Too much K_d makes the motors buzz and twitch, because the derivative amplifies sensor noise.
3. Add K_v, then K_x, a little at a time, until the robot stops wandering. Too much makes a slow back-and-forth swing that grows.

### Common mistakes

- **Wrong sign.** The robot drives the wrong way and falls within half a second. Flip the sign of the angle term.
- **Accelerometer only.** The angle jumps every time the wheels accelerate, and the loop chases its own motion. Use the filter.
- **Gyro only.** It works for a while, then the angle drifts and the robot balances leaning over until it falls. In the sandbox the bias is small after calibration, so it may last 30 s; on a real robot it rarely does.
- **K_d too big.** The motors chatter between full forward and full reverse and the robot falls after a few seconds.
- **No encoder loop.** It stands, then creeps away faster and faster until the motors cannot keep up.
- **`delay()` in the loop.** The loop period changes with whatever else runs, so dt in the filter is wrong.

## Step 5: Going further

- Add an I term to the angle loop and move the battery forward a few millimetres in the Robot tab: without I, the robot balances leaning; with it, the lean goes away.
- Drive while balancing: add an offset to the position target (`count - target`) and slowly increase it. The robot leans forward, then follows.
- Try α = 0.9 and α = 0.998. Plot the angle: one is noisy, the other drifts after a push. Work out the time constant for each.
- Compute LQR gains for the robot with Python's `scipy` from the inverted pendulum model and compare them with your hand-tuned ones.
- Lesson 2 replaces the complementary filter with a Kalman filter, which also estimates the gyro bias.

**Hint:** Change one gain at a time by about a factor of 1.5 and run after each change. The live plot in the Sandbox tab shows the pitch over time, which is the fastest way to see whether a change helped.

## Quiz

```yaml
- question: A tall robot falls more slowly than a short one. Why?
  options:
    - It is heavier
    - The fall's time constant is √(l/g), so a higher centre of mass gives a slower fall
    - Its wheels are bigger
  answer: 1
  explanation: For an inverted pendulum θ̈ = (g/l)·θ, so the tilt grows like e^(t/τ) with τ = √(l/g). A bigger l means a bigger τ and more time to react.
- question: Why can the balance loop not use the accelerometer's angle alone?
  options:
    - The accelerometer is too slow
    - When the wheels accelerate the robot, the accelerometer feels that acceleration too and reports a false tilt
    - The accelerometer cannot measure angles at all
  answer: 1
  explanation: An accelerometer measures gravity plus any acceleration. Driving the wheels changes the reading by about atan(a/g), so the loop fights its own motion.
- question: With α = 0.98 and a 5 ms loop, which changes of the angle does the complementary filter take from the gyro?
  options:
    - Changes faster than about a quarter of a second
    - Changes slower than about a quarter of a second
    - None; the gyro is only used for the bias
  answer: 0
  explanation: "The filter's time constant is α·dt/(1−α) = 0.98 × 0.005 / 0.02 ≈ 0.25 s. Faster changes follow the gyro, slower ones the accelerometer."
- question: The robot stays upright but slowly rolls away and falls after a few seconds. What is missing?
  options:
    - A bigger K_p
    - The outer loop on wheel speed and position from the encoders
    - A faster I2C clock
  answer: 1
  explanation: The angle loop alone can hold the robot upright while it accelerates away. The encoder terms K_v·v and K_x·x bring it back to its spot.
- question: Which gains does an LQR controller for this robot have?
  options:
    - Only a gain on the angle
    - One gain on each state, the angle, its rate, the position and the speed, the same shape as the PD plus encoder loop
    - A gain for every motor separately
  answer: 1
  explanation: LQR computes u = −K·x with x = (θ, θ̇, x, v), so it has the same four terms as the hand-tuned controller; it just picks the gains from a model and a cost.
```
