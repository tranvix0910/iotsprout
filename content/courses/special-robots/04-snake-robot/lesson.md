---
title: "Snake robot: the serpentine gait"
slug: 04-snake-robot
order: 4
summary: Eight segments and seven servos on a PCA9685 slither forward with a travelling wave. Learn why it only works because the skids slide easily along the body and grip sideways, and how amplitude, frequency and phase lag set the speed.
durationMinutes: 60
level: advanced
parts: [pca9685, servo]
goals:
  - Explain anisotropic friction and why lateral undulation needs it
  - Write a travelling wave of joint angles with amplitude, frequency and phase lag
  - Predict which way the snake moves from the direction the wave travels
  - Drive seven servos from one PCA9685 over I2C
---

Snakes have no legs, yet they move fast on rough ground. The commonest snake gait is **lateral undulation**, or serpentine motion: a wave of bends runs down the body from head to tail, and the body slides forward along its own S-shaped path. Snake robots copy it to crawl through rubble, pipes and narrow gaps where wheels get stuck.

The robot in the **Sandbox** tab has eight 50 mm segments joined by seven SG90 servos, each turning its joint about the vertical. The servos are on a PCA9685's channels 0 to 6, head first. The segments ride on passive skids. The finish line is 1 m ahead of the head.

### Why a wave pushes forward

Put a straight snake on ice and wiggle it: it flaps but goes nowhere, because nothing holds it. A real snake's belly scales, or a snake robot's skids or passive wheels, slide easily **along** the body and resist sliding **sideways**. That difference is called **anisotropic friction**. Here the skids have μ = 0.1 along the segment and μ = 0.8 across it.

Look at one segment as the wave passes. It is tilted to the snake's direction of travel. The wave pushes it sideways against the ground. It cannot slide sideways, so the ground pushes back, at right angles to the segment. Because the segment is tilted, part of that push points forward. Along the segment it slides easily, so it moves forward along its own axis. Every segment does this in turn as the wave passes: the snake follows its own S.

With the same friction in every direction there is no such push: the robot just wiggles in place. Shigeo Hirose's first snake robot (the ACM, 1972) put passive wheels on each segment to get exactly this effect.

### The travelling wave

Each joint follows the same sine wave, a little later than the one in front:

φ_i(t) = A · sin(2π f t − i · λ)

- **A**, the amplitude: how far each joint bends, here 30°.
- **f**, the frequency: waves per second, here 0.8.
- **λ**, the phase lag between neighbouring joints, here 0.9 rad. Joint i reaches its peak λ / (2πf) seconds after joint i − 1, so the peak travels from head to tail.

Seven joints × 0.9 rad ≈ 6.3 rad, one full wave along the body: the snake always has one complete S on the ground.

The serpentine gait is one sine wave delayed along the body:

```blocks
title Travelling wave
row clk:io:"time t" -> wave:"φ_i = A·sin(2πft − i·λ)" -> pca:"PCA9685 ch 0..6" -> srv:"7 SG90 joints" -> snake:plant:"segments on skids"
note snake "low friction along, high across"
```

## Step 1: Wire the PCA9685

The PCA9685 makes 16 servo pulses on its own and listens on I2C, so seven servos need only two Uno pins.

| PCA9685 pin | Uno pin | What it does           |
| ----------- | ------- | ---------------------- |
| SDA         | A4      | I2C data               |
| SCL         | A5      | I2C clock              |
| VCC         | 5V      | the chip's logic power |
| V+          | VIN     | the servos' power      |

The servos are already on outputs 0 to 6.

**Hint:** On the Uno the hardware I2C pins are A4 (SDA) and A5 (SCL); no other pins work with Wire.

## Step 2: Read the PCA9685 driver

The sketch writes the PCA9685's registers itself (the same code as the legged robots'): it sets the prescaler for 50 Hz, then for each channel writes when the pulse goes high (0) and low (the pulse length in 1/4096 of 20 ms).

```cpp
uint16_t us = 544 + deg * (2400 - 544) / 180.0;
uint16_t off = (uint32_t)us * 4096 / 20000;
```

544–2400 µs is the Servo library's range, so 90° is the joint's centre, and the snake starts straight.

**Hint:** 4096 counts per 20 ms is 4.9 µs per count: about 0.5° of servo resolution.

## Step 3: Write the wave

Fill in the joint angle in `loop()`:

```cpp
for (int i = 0; i < JOINTS; i++)
  servoAngle(i, 90 + AMPLITUDE * sin(2 * PI * FREQ * s - i * LAG));
delay(20);
```

The `− i · LAG` makes each joint later than the one in front, so the wave travels from the head (joint 0) to the tail. The snake moves the other way: forward.

Run it, then check your work.

**Hint:** If the snake moves backward, the wave is running toward the head: check the sign of `i * LAG`.

## Step 4: Common mistakes, and going further

**No phase lag.** With λ = 0 every joint bends at once: the body flaps from side to side, the same at every instant, and no wave travels. The snake goes nowhere.

**Wave toward the head.** With `+ i * LAG` the wave runs tail to head and pushes the snake backward. Real snakes reverse exactly this way.

**Too small an amplitude.** At 5° the body is almost straight: its segments barely tilt, the sideways push has almost no forward part, and the snake creeps.

**Exercises:**

- Measure the speed for f = 0.4, 0.8 and 1.2. Is it proportional to f? What stops it from growing for ever? (The servos' speed: an SG90 turns 60° in 0.1 s.)
- Find the amplitude that gives the fastest speed. Very large amplitudes curl the snake up; very small ones push weakly.
- Turn: add a constant offset to every joint's angle (90 + 10 + …). The snake swims in a circle. Which way, and why?

**Hint:** The Telemetry panel shows the head's Position x and every servo input `pca1:0`–`pca1:6`.

## Quiz

```yaml
- question: Why does the serpentine gait need friction that is low along the body and high sideways?
  options:
    - So the snake can push sideways against the ground and slide forward along its own axis
    - So the servos need less torque
    - It does not matter; any friction works
  answer: 0
  explanation: The sideways grip turns the wave's push into a forward force; the low friction along the body lets the segments slide forward.
- question: What happens with no phase lag between joints?
  options:
    - The snake goes faster
    - The body flaps in place, because no wave travels down it
    - The snake turns in a circle
  answer: 1
  explanation: A travelling wave needs each joint to lag the one before; all in phase is a standing flap.
- question: The wave of bends runs from head to tail. Which way does the snake move?
  options:
    - Forward, toward the head
    - Backward, toward the tail
    - Sideways
  answer: 0
  explanation: The ground pushes the body opposite to the wave's travel.
- question: Seven joints with a 0.9 rad lag. About how many waves are on the body?
  options:
    - Half a wave
    - About one wave
    - Seven waves
  answer: 1
  explanation: 7 × 0.9 rad ≈ 6.3 rad ≈ 2π, one full wavelength.
```
