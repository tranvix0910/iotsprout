---
title: "Coaxial drone: two rotors, one axis, thrust vectoring"
slug: 07-coaxial
order: 7
summary: "Two counter-rotating props on one axis: yaw on their speed difference, lean by tilting the lower rotor on a gimbal, and find out why the obvious tilt direction is the wrong one."
durationMinutes: 75
level: advanced
parts: [esc, mpu6050, vl53l0x, servo]
goals:
  - Explain how two counter-rotating rotors cancel each other's twist, and how a speed difference yaws the body
  - Work out which way to tilt a rotor that sits below the centre of mass
  - Control roll and pitch by thrust vectoring with a two-servo gimbal
  - Tune a yaw loop for a light airframe with a small yaw inertia
---

A coaxial drone has two props on the same axis, one above the other, spinning opposite ways. It is the most compact multirotor there is: a tube no wider than one prop. Coaxial designs are used for drones that fly through windows and pipes. They are harder to control than a quad, because nothing sticks out to the sides to tip the body. This one leans by tilting its lower rotor on a gimbal, which is called **thrust vectoring**.

The drone is a 60 mm tube with a 2212 motor and a 10" prop on top (counter-clockwise, ESC on D9) and another hanging upside down below (clockwise, D10). The lower motor sits on a two-axis gimbal: an MG90S on D5 tilts it about the roll axis, and another on D6 about the pitch axis. There is an MPU6050, a downward VL53L0X and a 3S pack standing up inside the tube. It weighs 512 g.

### Yaw: the speed difference

The upper prop twists the body clockwise and the lower one counter-clockwise, each with Q = k_Q · ω². At equal speeds the twists cancel. Speed up the lower one (and slow the upper one by the same amount, so the total lift stays the same) and the body turns left.

The difficulty is the body's small **yaw inertia**. A quad's motors are 22 cm from the centre, and spinning the frame means swinging them round. The coax's mass is all within 3 cm of its axis, and its yaw inertia is 0.0023 kg·m², a quarter of the quad's. The same twist turns it four times as fast. So the yaw gains are small, and the altitude gains are smaller than the quad's too. The coax is lighter (0.51 kg against 0.79 kg) with the same motors, so a throttle change moves it harder. Servo.h sends the two ESCs their pulses one after the other, and for part of every 20 ms frame one rotor has the new throttle and the other the old one. If the throttle swings a lot, that brief mismatch is a yaw kick.

### Lean: which way to tilt?

Tilt the lower rotor's thrust toward the right (+z). It pushes the bottom of the drone to the right. The lower rotor is 9 cm **below** the centre of mass, so a push at the bottom to the right turns the body about its centre: the bottom swings right and the top swings left. **The body leans left.**

So to fix a lean to the right (right side down, roll positive), tilt the gimbal to the right too, _with_ the lean. That is the opposite of what most people expect, and it is the mistake the start project makes.

The gimbal controller is a PD on the lean:

```cpp
float gr = constrain(0.6 * roll + 0.35 * rollRate, -20, 20);
gRoll.writeMicroseconds(servoUs(90 + VECTOR_SIGN * gr));
```

and the same for pitch. It uses `writeMicroseconds()` instead of `write()`, because `write()` only moves in whole degrees. On a gimbal, one degree is a visible jerk that the loop keeps hunting around. A microsecond step is about 0.1°.

```blocks
title Gimbal lean loop (roll axis)
row imu:"roll (filter)" -> pd:"0.6·roll + 0.35·rate" -> lim:"limit ±20°" -> sgn:"× VECTOR_SIGN" -> servo:"roll servo D5" -> coax:plant:"coax"
back coax -> imu "lean"
```

### Yaw on the gyro

As on the tricopter, the heading comes from integrating the gyro's Z rate, and a cascade turns the heading error into a wanted rate (1 °/s per degree, at most 20 °/s). A PI loop turns the rate error into the speed difference `u`. The upper motor gets `thr - u` and the lower one `thr + u`. The integral learns the small difference between the props' twists. The lower prop works in the upper one's downwash, so the two are never exactly equal.

```blocks
title Coaxial yaw cascade
row in:io:"wanted heading" -> s1:sum -> kh:"× 1, ≤ 20 °/s" -> r:io:"wanted rate" -> s2:sum -> pi:"PI → u" -> mix:"upper thr − u, lower thr + u" -> coax:plant:"coax"
back coax -> s2 "yaw rate (gyro)"
back coax -> s1 "heading (∫ gyro)"
```

## Step 1: Check the wiring

The roll servo must be on D5 and the pitch servo on D6. Check my work confirms both.

**Hint:** D5 and D6 are PWM pins on the Nano, but Servo.h does not need PWM pins. It makes its own pulses with a timer, on any pin.

## Step 2: Fly the start project

Run it. The start sketch has `VECTOR_SIGN = -1`: it tilts the gimbal against the lean, the way it seems it should go. Any small lean grows. The drone tips over within a second of leaving the ground.

**Hint:** Watch "Roll" in the Telemetry panel. It grows steadily instead of swinging back, which is the sign of positive feedback.

## Step 3: Tilt with the lean

Set `VECTOR_SIGN` to 1 and run again. The coax climbs to 1 m and stays level within a degree. Its nose wobbles a few degrees but stays near north. At 8 s it turns left to 90° and holds there, and at 18 s it lands. The checker wants 1 m ± 10 cm, the heading within 10° before and after the turn (coaxial drones are known for loose yaw), and never more than 15° of tilt.

```simulator
solution
```

**Hint:** If the heading drifts away and the turn never ends, check that `yawP` is used. With `YAW_KP` at 0 the coax turns slowly round and round.

### Common mistakes

- **Tilting against the lean.** For a rotor below the centre of mass that is positive feedback: it flips at once.
- **A yaw loop with quad gains.** The small yaw inertia makes it ring and wobble.
- **Big altitude gains.** The throttle swings, and the two ESCs' updates landing at different moments turn the swings into a yaw wobble.
- **`write()` on the gimbal.** Whole-degree steps make the loop hunt round the right angle.

## Step 4: Going further

- Lean the coax forward 5° and fly it 2 m along +x. Which gimbal servo does it, and which way?
- Put the gimbal on the upper rotor instead (above the centre of mass). Which way should it tilt now?
- Compare the yaw wobble with `YAW_KP` at 0.001, 0.002 and 0.004.

**Hint:** Above the centre of mass the push at the top tilts the body the same way as the push, so the sign flips back to the intuitive one.

## Quiz

```yaml
- question: How does a coaxial drone turn left?
  options:
    - It speeds up the clockwise (lower) prop and slows the counter-clockwise (upper) one, so their twists no longer cancel
    - It tilts the gimbal
    - It cannot turn
  answer: 0
  explanation: The faster clockwise prop twists the body counter-clockwise, which is left seen from above. Slowing the other one keeps the total lift the same.
- question: The lower rotor is below the centre of mass and the drone leans right. Which way should the gimbal tilt?
  options:
    - Left, against the lean
    - Right, with the lean
    - It should not tilt
  answer: 1
  explanation: A push to the right at the bottom swings the top to the left, which brings a right lean back.
- question: Why does the coax need smaller yaw gains than a quad?
  options:
    - Its mass is close to its axis, so its yaw inertia is small and the same twist turns it much faster
    - Its props are smaller
    - The gyro is less accurate
  answer: 0
  explanation: Its yaw inertia is about a quarter of the 450 quad's, so the same gain makes it four times as lively.
- question: Why use writeMicroseconds() for the gimbal servos?
  options:
    - write() moves in whole degrees, which is a visible jerk on a gimbal; microseconds give about 0.1° steps
    - writeMicroseconds() is faster to run
    - The servos need it to arm
  answer: 0
  explanation: Small, smooth corrections keep the loop from hunting around the right angle.
```
