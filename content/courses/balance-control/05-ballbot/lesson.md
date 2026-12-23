---
title: "Ballbot"
slug: 05-ballbot
order: 5
summary: Balance a robot on a single ball, driven by three omni wheels on top of it. Split the balance into two lean loops, forward and sideways, and work out how much of each goes to every wheel.
durationMinutes: 75
level: advanced
parts: [l298n, mpu6050]
goals:
  - Explain why a ballbot is two inverted pendulums at once
  - Work out which way each omni wheel turns the ball, from its axle
  - Mix two lean loops into three wheel commands
  - Explain why a ballbot without encoders needs a loop on its own drive
---

A **ballbot** stands on one ball. It can move in any direction without turning first, which makes it a favourite of research labs building robots that move among people. It is also the most unstable robot in this course: it can fall in every direction at once.

The robot in the **Sandbox** tab has a round deck on top of a 200 mm rubber ball. Three omni wheels hang under the deck, 120° apart, and press on the ball 45° down from its top. Each is driven by a JGA25 gear motor through two L298N drivers. A 3S LiPo on a mast and an MPU6050 on the deck complete it. The ball is a free body: nothing holds it, it just sits on the floor under the robot.

### Two inverted pendulums

Seen from the side, the ballbot is the self-balancing robot of lesson 1: a body whose centre of mass is above the point where it touches the ground, here the ball's contact with the floor. If it leans forward, the ball must roll forward to get back under it. Seen from the front, it is the same again, leaning left or right. For small leans the two directions do not affect each other, so the sketch runs two copies of the lesson 1 controller:

d_x = −(K_p·θ_pitch + K_d·θ̇_pitch)
d_z = −(K_p·θ_roll + K_d·θ̇_roll)

d_x is how hard to roll the ball forward and d_z how hard to roll it to the right. The minus sign is the same as in lesson 1: lean forward (θ_pitch > 0 in this sketch), roll the ball forward, which here means driving the top of the ball backward.

### Three wheels, two directions

An omni wheel has free rollers around its rim (you met them in the special-wheels course). It can only push along its rim; along its axle it slides freely. Pressed on the ball, wheel i turns the ball about one axis: its own axle. To roll the ball forward, the ball must spin about the robot's sideways axis; to roll it right, about the forward axis.

So each wheel gets the share of the wanted spin that lies along its axle. Wheel 1 sits at the front, so its axle points across the robot: it only rolls the ball sideways. Wheels 2 and 3, at 120° and 240°, have axles at an angle and do a mix of both. Working out the axle directions (they are in the robot's spec, `packages/robot/src/samples.ts`) gives:

```cpp
wheel(W1, -0.707 * dz);
wheel(W2, 0.354 * dz - 0.612 * dx);
wheel(W3, 0.354 * dz + 0.612 * dx);
```

0.707 is cos 45°, the wheels' tilt down from the top of the ball; 0.612 = sin 60° · cos 45° and 0.354 = cos 60° · cos 45° come from their 120° spacing. All three together cover every direction. Turning them all the same way would spin the deck on the ball, which this controller never asks for.

### A loop on the drive itself

The self-balancing robot had wheel encoders. Their speed and position loop kept it on its spot and also removed a small error in the angle: a robot that thinks it is upright but really leans a little drives off ever faster, and the speed loop pulls it back. This ballbot has no encoders, but the same thing happens. The MPU6050's gyro bias is never removed perfectly by the start-up calibration, so the filter's angle is off by a fraction of a degree. The robot then holds a small real lean, and the ball must accelerate to stay under it.

The fix is a loop on the drive itself. The sketch keeps a slow average of each drive command, driveX and driveZ, and adds K_v times it back:

d_x = −(K_p·θ_pitch + K_d·θ̇_pitch) + K_v·driveX

When the wheels keep driving one way, this term grows and tips the robot back the other way, which makes the lean loop slow the ball down. It works like the speed loop with the wheels' command standing in for the measured speed. Without it (K_v = 0), the ballbot balances for a few seconds, then runs away and falls.

```blocks
title Two lean loops into the wheel mix
row pimu:"pitch (filter)" -> ppd:"−(KP·θ + KD·θ̇)" -> sx:sum -> mix:"3-wheel mix" -> wh:"3 omni wheels" -> bot:plant:"ballbot"
row rimu:"roll (filter)" -> rpd:"−(KP·θ + KD·θ̇)" -> sz:sum
edge sz -> mix "d_z"
back mix -> sx + "KV·driveX"
back mix -> sz + "KV·driveZ"
back bot -> pimu "pitch, roll (IMU)"
```

## Step 1: Wire the MPU6050

| MPU6050 pin | Board pin | What it is |
| ----------- | --------- | ---------- |
| VCC         | 5V        | power      |
| GND         | GND       | ground     |
| SDA         | A4        | I2C data   |
| SCL         | A5        | I2C clock  |

The two L298Ns are already wired: drv1 runs wheels 1 (ENA 9, IN1 8, IN2 7) and 2 (ENB 3, IN3 5, IN4 4), drv2 runs wheel 3 (ENA 10, IN1 12, IN2 13).

**Hint:** On the Uno, I2C is always A4 (SDA) and A5 (SCL).

## Step 2: Read pitch and roll

The chip lies flat with its X axis forward. Leaning forward tips X down, so gravity shows up as a negative a_x; leaning right tips Y down:

```cpp
accPitch = atan2(-(float)ax, (float)az) * 180 / PI;
accRoll = atan2((float)ay, (float)az) * 180 / PI;
pitchRate = gy / 131.0;
rollRate = gx / 131.0;
```

In `loop()`, subtract the gyro biases and run one complementary filter per axis, as in lesson 1:

```cpp
pitch = ALPHA * (pitch + pitchRate * dt) + (1 - ALPHA) * accPitch;
roll = ALPHA * (roll + rollRate * dt) + (1 - ALPHA) * accRoll;
```

**Hint:** Print pitch and roll and tilt the robot in the Robot tab: each must grow in its own direction only.

## Step 3: Two lean loops and the mix

```cpp
float dx = -(KP * pitch + KD * pitchRate) + KV * driveX;
float dz = -(KP * roll + KD * rollRate) + KV * driveZ;
driveX += 0.02 * (dx - driveX);
driveZ += 0.02 * (dz - driveZ);
```

Then send the mix from above to the three wheels. Use K_p = 36, K_d = 2.7 and K_v = 2. The 0.02 makes driveX the average over about 50 loops, a quarter of a second.

Run it. The ballbot stands still on its ball, rocking by a fraction of a degree, and drifts a little over the floor.

When you check your work, the checker runs for 10 seconds. The robot must stay within 10° of upright, and it must still be within 1 m of where it started at the end.

```simulator
solution
```

**Hint:** If it falls at once in one direction, one of the lean loops has the wrong sign. If it falls only after a few seconds, after drifting faster and faster, check the K_v term.

### Common mistakes

- **One loop with the wrong sign.** The robot falls in that direction right away, the ball rolling out from under it.
- **A wheel on the wrong driver channel.** The mix sends a forward correction to the wrong wheel; the robot spins and falls.
- **K_p too small.** The ball is too slow to get under the robot, which falls after a swing or two.
- **No drive loop.** It looks fine for a few seconds, then runs away.
- **Accelerometer only (ALPHA = 0).** Each push of the wheels reads as a lean, the loop reacts to its own pushes, and the robot shakes itself off.

## Step 4: Going further

- Move: add a target lean to each loop (pitch − 1, for example) and the robot rolls off in that direction and holds its speed.
- Turn: add the same amount to all three wheels. The deck spins on the ball. Does the balance care?
- Lesson 2's Kalman filter tracks the gyro bias by itself. Use it for both axes and see if you still need K_v.
- Real ballbots (CMU's ballbot, Rezero from ETH Zürich) use an LQR controller designed from a model of the robot. Lesson 1 explains how its four gains relate to the ones you tuned here.

**Hint:** Add the ball's position from the telemetry to the live plot to see the drift.

## Quiz

```yaml
- question: Why does the sketch run two separate lean loops?
  options:
    - Because there are two motors
    - Because for small leans, falling forward and falling sideways do not affect each other, so each is an inverted pendulum on its own
    - To save processing time
  answer: 1
  explanation: A ballbot is two inverted pendulums at right angles. Each gets the controller from lesson 1.
- question: Wheel 1 sits at the front of the robot. Which way can it roll the ball?
  options:
    - Forward and back
    - Only sideways, because it turns the ball about its own axle, which points across the robot
    - In any direction
  answer: 1
  explanation: An omni wheel pushes only along its rim. Wheel 1's rim at the front runs sideways, so it rolls the ball left and right.
- question: What does the K_v·driveX term replace?
  options:
    - The gyro
    - The wheel encoders' speed loop, which stops a small angle error from making the robot run away
    - The complementary filter
  answer: 1
  explanation: A small leftover gyro bias makes the robot hold a small real lean. Feeding back the average drive tips it back, as a speed loop would.
```
