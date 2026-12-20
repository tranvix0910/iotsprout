---
title: "Thrust, torque and a PID loop on a test rig"
slug: 01-test-rig
order: 1
summary: "Hold a bar level on two brushless motors with a PID loop, the safe first step to flight control."
durationMinutes: 75
level: intermediate
parts: [esc, mpu6050]
goals:
  - Explain where a propeller's thrust and twisting torque come from, and why both grow with the square of its speed
  - Read tilt and tilt rate from an MPU6050 and combine them with a complementary filter
  - Write a PID controller and say what each of P, I and D does to a swinging bar
  - Tell a controller that is too weak, too strong or wrongly signed by watching the bar
---

A drone is a machine that falls unless a computer catches it, hundreds of times a second. Before you trust that computer with a flying frame, you test it on a **rig**: a bar on a bearing with a motor at each end. The rig can tip but not fly away, so a bad loop costs nothing. Every flight controller learns its first lesson on one of these.

The rig here is a 400 mm carbon bar on a bearing 300 mm above a heavy stand. Each end has a small 1104 brushless motor with a 3" propeller, driven by an ESC (D9 left, D10 right). An MPU6050 at the pivot measures the bar's angle and its rate of turn. A 5 g clip near the right end makes it slightly unbalanced, as any real rig is. Open the **Sandbox** tab: the bar rests against its stop at 45°.

### Thrust: why a propeller pushes

A propeller blade is a small wing. Spinning, it meets the air at an angle and throws air downward; the air pushes the blade up with the same force (Newton's third law). How hard depends on how much air it moves and how fast. Both grow with the blade's speed, so the force grows with the **square** of it. Propeller makers measure a **thrust coefficient** C_T for each size, and:

T = C_T · ρ · n² · D⁴

where ρ is the air density (1.225 kg/m³ at sea level), n the speed in revolutions per second and D the diameter in metres. With ω in rad/s (n = ω / 2π) this is usually written T = k_T · ω², with k_T = C_T · ρ · D⁴ / (2π)².

For the 3" props here, C_T ≈ 0.10 and D = 0.0762 m, so k_T ≈ 1.05 × 10⁻⁷ N·s². The 1104 motor is rated 4000 rpm per volt with no load and reaches about 80% of that with a prop. At half throttle on the 2S pack (8 V) it spins at 0.5 × 4000 × 8 × 0.8 = 12 800 rpm, 1340 rad/s, and pushes 1.05 × 10⁻⁷ × 1340² ≈ 0.19 N, the weight of 19 g. Double the speed and you get four times the thrust.

### Torque: why a propeller twists

Throwing the air down also drags the blades back, so the motor must keep turning them against a **drag torque** Q = k_Q · ω², again with the square of the speed. The motor pushes back on whatever holds it: the frame. So a propeller spinning clockwise twists its frame **counter-clockwise**. That is why drones mix clockwise and counter-clockwise props (the "-ccw" or "R" props): their twists cancel. On the rig the two props turn opposite ways for the same reason, so the bar does not try to spin about its post.

### Motors are not instant

A brushless motor with a propeller takes time to change speed: the prop has inertia and the motor only has so much torque. It behaves like a first-order system with a **time constant** τ, about 30 ms for these small props and 50 ms for 10" ones. After a step in throttle the speed covers 63% of the change in τ, 95% in 3τ. The ESC adds its own delay: it reads a new pulse only every 20 ms. Your controller must work through those delays.

### Measuring the tilt: the MPU6050 and a complementary filter

The MPU6050 has two sensors:

- The **gyroscope** measures the rate of turn in degrees per second. Add up rate × time and you have the angle. It is smooth and fast, but a tiny error adds up too: the angle **drifts**.
- The **accelerometer** measures which way gravity pulls. From that, atan2 gives the angle directly, with no drift, but it is noisy and any shaking or acceleration fools it.

The **complementary filter** takes the best of both: each step, it moves the gyro's angle forward, then pulls it a tiny bit toward the accelerometer's angle:

angle = 0.999 · (angle + rate · dt) + 0.001 · accelAngle

The gyro rules over short times; over seconds, the accelerometer slowly corrects the drift.

### The PID controller

The bar should be level: the **error** is 0 − roll. A **PID controller** turns the error into a correction u, which goes to one motor as more throttle and to the other as less:

u = Kp · error + Ki · ∫error dt + Kd · d(error)/dt

- **P** pushes back in proportion to the tilt. Alone, it makes a spring: the bar swings through level and back, like a weight on a spring, and the motor lag makes each swing bigger.
- **D** pushes against the rate of turn. It is a damper, the brake that stops the swinging. Here d(error)/dt is just −rollRate from the gyro, which is cleaner than differencing the angle.
- **I** adds up the error over time. A steady push, like the 5 g clip, leaves P and D with a small steady lean; the integral grows until it cancels it.

In code, `pidStep(level, 0 - roll, -rollRate, dt)` returns u. The integral is clamped (`iMax`) so it cannot grow without limit while the bar lies on its stop.

```blocks
title Test rig level loop
row in:io:"level 0°" -> s:sum -> pid:"PID level" -> mix:"BASE ± u" -> esc:"ESCs D9, D10" -> bar:plant:"rig bar"
back bar -> s "roll (filter)"
note s "error = 0 − roll"
```

### Real hardware: rig safety

A 3" prop at 25 000 rpm cuts skin. On a real rig: fasten the stand to the bench, wear safety glasses, keep fingers and cables out of the prop disc, and power the motors from a battery you can unplug in one move. Always start with the props **off** while you check that each motor turns the right way.

## Step 1: Check the wiring

The rig is built. Check the two ESC signal wires: the left ESC's SIG on D9, the right one on D10. Both ESC grounds go to the Nano's GND, and their battery leads (VBAT) to the pack. The MPU6050 is on the I2C bus: SDA on A4, SCL on A5.

Check your work: the checker confirms the ESC wiring.

**Hint:** An ESC only needs its signal and ground from the Nano. Its power comes from the battery, never from the Nano's 5 V pin.

## Step 2: Read the starter code

The sketch has the flight-controller core you will use in every drone lesson:

- `mpuBegin()` wakes the MPU6050 and sets the gyro to ±500 °/s (65.5 counts per °/s) and the accelerometer to ±8 g (4096 counts per g).
- `mpuRead()` reads 14 bytes from register 0x3B in one go: three accelerometer axes, the temperature, three gyro axes.
- `calibrateGyro()` waits until the frame is still, then averages 200 gyro readings: a gyro reads a small offset even at rest, and that offset would add up into drift. It also starts the filter at the accelerometer's angle.
- `updateAttitude(dt)` is the complementary filter. The chip's X points along the bar, so roll rate is gyro X.
- `escBegin()` attaches each ESC with Servo.h and sends 1000 µs (stop); `escWrite(i, t)` sends 1000 + 1000 · t µs for a throttle t from 0 to 1.

In `loop()`, the bar's error drives `u`, the left motor gets `BASE + u` and the right `BASE − u`. Right now `u = 0`: run it and watch the bar rise, then fall back onto its stop as the clip pulls it right.

**Hint:** The Telemetry panel shows esc1 and esc2, each ESC's throttle. With u = 0 they stay equal.

## Step 3: Write the PID

Replace `float u = 0;` with the PID:

```cpp
float u = pidStep(level, 0 - roll, -rollRate, dt);
```

with the gains `Pid level = {0.012, 0.004, 0.002, 20, 0};`: Kp, Ki, Kd, the integral limit and the running integral.

Follow the signs once. The bar tips right end down: roll is positive, the error 0 − roll is negative, so u is negative. The left motor gets BASE + u, less thrust; the right motor gets BASE − u, more thrust. The right end comes back up. That is negative feedback: the correction opposes the error.

Run it. Within two seconds of arming the bar lifts off its stop, swings once or twice, and settles level. The checker watches it for 10 s: from 6 s on, it must stay within 3° of level.

```simulator
solution
```

**Hint:** If the bar slams to the other stop, the correction has the wrong sign: the low end must get more thrust, not less.

### Common mistakes

- **The wrong sign.** Swap `BASE + u` and `BASE − u` and the low end gets less thrust: the bar falls harder the more it tilts. Positive feedback always runs to a stop.
- **P only.** Without D, nothing brakes the swing, and with 20 ms of ESC delay and 30 ms of motor lag each swing overshoots more than the last.
- **D on the angle difference.** Differencing a noisy angle every 4 ms amplifies the noise. Use the gyro's rate directly, as here.
- **Degrees and radians.** `atan2` returns radians; the filter works in degrees. `degrees()` converts.

## Step 4: Going further

- Set Ki to 0 and run: the bar settles with a small lean against the clip. How big? Now raise Ki: the lean goes away, but too much and the bar wobbles slowly.
- Double Kp. Does it settle faster, or start to buzz? Halve Kd and see how many swings it takes.
- Change the clip: in the Robot tab, give it 20 g. Which term does the extra work?
- Print `u` and plot it with the live plot next to roll: you will see D act first, then P, then I slowly take over.

**Hint:** Change one gain at a time and by a factor of two. Tuning by halves and doubles finds the right range quickly.

## Quiz

```yaml
- question: A propeller's speed doubles. What happens to its thrust?
  options:
    - It doubles
    - It is four times as large
    - It stays the same
  answer: 1
  explanation: Thrust is k_T · ω², so twice the speed gives four times the thrust. The same is true of its drag torque.
- question: Why does a multirotor have both clockwise and counter-clockwise propellers?
  options:
    - So it looks symmetric
    - So their drag torques on the frame cancel and it does not spin
    - Because one way is faster
  answer: 1
  explanation: Each spinning prop twists the frame the other way. Pairs that spin opposite ways cancel the twist, and speeding up one set yaws the drone.
- question: What does the D term of the rig's PID do?
  options:
    - It removes the steady lean from the clip
    - It brakes the swing by pushing against the rate of turn
    - It sets the base throttle
  answer: 1
  explanation: D acts on the rate of change of the error, here the gyro rate. It is the damper. The integral removes steady errors.
- question: The complementary filter uses 0.999 of the gyro angle and 0.001 of the accelerometer angle each step. Why so little accelerometer?
  options:
    - The accelerometer is broken
    - The accelerometer is noisy and fooled by shaking, so it only slowly corrects the gyro's drift
    - The gyro is always exactly right
  answer: 1
  explanation: The gyro is smooth over short times but drifts; the accelerometer has no drift but is noisy. A small share of it corrects the drift over a few seconds without the noise.
```
