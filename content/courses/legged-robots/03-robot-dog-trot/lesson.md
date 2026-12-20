---
title: "Robot dog: trot, 3-joint legs and a gyro"
slug: 03-robot-dog-trot
order: 3
summary: A 12-servo robot dog trots on diagonal leg pairs and holds its course by integrating an MPU6050 gyro.
durationMinutes: 75
level: advanced
parts: [pca9685, servo, mpu6050]
goals:
  - Solve the inverse kinematics of a 3-joint leg by reducing it to the 2-joint case
  - Explain why the trot is a dynamic gait and how it differs from the crawl
  - Read a gyro's yaw rate over I2C and integrate it into a heading
  - Steer a legged robot with a proportional correction of the stride length
---

The 12-servo robot dog is the quadruped of the last lesson with stronger MG996R servos, a third joint on every leg, and an MPU6050 motion sensor. It trots: two diagonal feet move together, so it is twice as fast as the crawl. But a trotting robot drifts. Small slips add up and after a metre it points somewhere else. In this lesson you read the gyro, add up how far the dog has turned, and make it steer itself back on course.

Everything is wired and the gait works. Run the start project and watch the dog curve away from the straight line. Open the **Sandbox** tab and turn on the **Path trail** overlay to see it.

### The third joint: abduction

Each leg has an **abduction** joint at the hip that turns the whole leg about the forward axis, swinging the foot outward or inward. Channels per leg i: abduction 3i, hip 3i + 1, knee 3i + 2.

The 3-joint inverse kinematics splits into two problems you already solved. Put the foot at (x forward, y up, z outward) from the hip. Looking from the front, the abduction angle tilts the leg's plane toward the foot:

θ0 = atan2(z, −y)

In that tilted plane, the foot is √(y² + z²) below the hip and x ahead. That is the 2-joint problem from the last lesson, so `legIk(x, −√(y² + z²))` gives the hip and knee. Walking straight needs z = 0, so this lesson's sketch holds every abduction servo at 90° (0°), but the same code would let the dog lean, sidestep or turn on the spot.

### The trot is dynamic

In the trot the duty factor is 0.5 and the phases are LF 0, RF 0.5, LH 0.5, RH 0: the left front and right hind feet are down together, then the right front and left hind. Two feet make a line, not a support area, so the trot is **not statically stable**. Freeze it and the body would tip about the diagonal. It stays up because the pairs swap faster than the body can fall, and each pair catches the body as it starts to tip. That is a **dynamic gait**, and it is why real dogs, horses and robot dogs trot when they want to go fast.

With a 60 mm stride per 0.5 s cycle the feet push at 120 mm/s. The diagonal pairs also push off, so the body coasts a little and goes slightly faster than that.

### A gyro measures turning

The MPU6050 contains a three-axis **gyroscope**: tiny vibrating masses that feel the Coriolis force when the chip turns. It reports the **angular rate** about each axis. At its default ±250 °/s range, 131 counts mean 1 °/s. It sits on the same I2C bus as the PCA9685, at address 0x68 (the PCA9685 is 0x40).

A gyro does not tell you the heading. It tells you how fast the heading changes. Add up rate × time over every short interval and you get how far the robot has turned:

heading += ω · Δt

This is **integration**, and it is how every phone, drone and robot keeps track of turning between slower corrections from a compass or a camera. Its weakness is **drift**: a tiny constant error in ω adds up forever. Over the 10 s of this run it is small.

## Step 1: Read the gyro

The starter code wakes the MPU6050 and reads its yaw rate. Read through `yawRate()`:

```cpp
float yawRate() {
  Wire.beginTransmission(MPU);
  Wire.write(0x47);  // GYRO_ZOUT_H
  Wire.endTransmission(false);
  Wire.requestFrom(MPU, (uint8_t)2);
  uint8_t hi = Wire.read();  // two statements: C++ does not fix the order of a | b's reads
  uint8_t lo = Wire.read();
  int16_t raw = (hi << 8) | lo;
  return raw / 131.0;  // 131 counts per degree/s at +-250 dps
}
```

The sketch writes the register address 0x47, then reads two bytes: the high and low halves of the z rate. `endTransmission(false)` keeps the bus between the write and the read, a **repeated start**. The chip's z axis points up through the board, so a positive rate is a turn to the left.

`setup()` also calls `Wire.setClock(400000)`. Twelve servo channels and a gyro share the bus, and the default 100 kHz would spend most of each loop on I2C.

**Hint:** Add `Serial.println(yawRate());` to `loop()` and open the Serial Monitor. Standing still it reads near 0. While trotting it shakes: walking rocks the body every step.

## Step 2: Integrate the heading

Fill in `updateHeading()`. It must add the turn since the last call:

```cpp
void updateHeading() {
  unsigned long now = micros();
  heading += radians(yawRate()) * (now - lastGyro) / 1e6;
  lastGyro = now;
}
```

`micros()` counts microseconds, so `(now - lastGyro) / 1e6` is Δt in seconds. `radians()` turns °/s into rad/s, because the correction below works in radians.

Where you call it matters. The loop calls `updateHeading()` after every leg update, four times per loop, about every 4 ms. The body shakes with every footstep, back and forth several times a second. If you sampled the gyro only once per 50 ms loop, you would catch the shaking at random moments and the sum would wander. This is called **aliasing**: sampling too slowly turns fast motion into a fake slow one.

**Hint:** If the heading grows even when the dog walks straight, check the units: a rate in °/s times seconds gives degrees, not radians.

## Step 3: Steer with the stride

A legged robot turns the way a tank does: longer strides on one side than the other. The loop already scales each leg's stride by the heading:

```cpp
// Turned left (heading > 0): longer strides on the left legs (0 and 2) turn it right.
bool left = i % 2 == 0;
float stride = STRIDE * constrain(1 + (left ? K_HEADING : -K_HEADING) * heading, 0.3, 1.7);
```

This is a **proportional controller**: the correction is K × error, here K_HEADING = 2 per radian. A 0.1 rad (6°) turn to the left makes the left strides 20% longer and the right ones 20% shorter, which turns the dog back. `constrain` keeps every stride between 30% and 170% of normal, so a big error cannot fold a leg.

```blocks
title Gyro heading correction
row gyro:"MPU6050 gyro" -> int:"∫ ω dt" -> k:"K_HEADING" -> str:"stride L / R" -> legs:"leg IK + servos" -> dog:plant:"dog"
back dog -> gyro "yaw rate"
note int "heading"
```

Run it with your `updateHeading()`. The dog trots 1.2 m, and the path trail stays close to the straight line.

When you check your work, the checker trots the dog for 10 seconds. It must reach the green zone 1.2 m ahead, stay within 15 cm of the line on average, and keep its body within 15° of level.

```simulator
solution
```

**Hint:** If the dog now turns away faster than before, the correction has the wrong sign: a left turn must lengthen the left strides.

### Common mistakes

- **Forgetting to call `updateHeading()`.** The heading stays 0 and nothing corrects the drift.
- **The wrong sign.** Shortening the left strides after a left turn makes the turn worse: positive feedback.
- **K too large.** With K = 10 the dog swings from side to side, overcorrecting every step.
- **Sampling the gyro too rarely.** One reading per loop aliases the footstep shaking into a fake turn.

## Step 4: Going further

- Change `K_HEADING` to 0.5, 2 and 8 and compare the path trails. Which settles fastest without swinging?
- Turn on purpose: set a target heading of 0.5 rad and steer to `heading - target`.
- Use the abduction joints: with the 3-joint IK, move every foot 10 mm outward. A wider stance is more stable against tipping sideways.
- Read the accelerometer too (registers 0x3B to 0x40) and compute the body's pitch. A **complementary filter** mixes the gyro and the accelerometer to get a tilt that neither drifts nor shakes.

**Hint:** The Telemetry panel shows the heading the sandbox measures. Compare it with what your sketch prints.

## Quiz

```yaml
- question: How does the 3-joint leg's inverse kinematics reuse the 2-joint solution?
  options:
    - The abduction angle tilts the leg plane toward the foot; in that plane the hip and knee solve the 2-joint problem
    - It runs the 2-joint solution three times
    - It ignores the abduction joint
  answer: 0
  explanation: "θ0 = atan2(z, −y) tilts the plane; the foot is then √(y² + z²) below the hip in it, and legIk does the rest."
- question: Why is the trot called a dynamic gait?
  options:
    - It uses more power
    - Only two diagonal feet are down at a time, so the robot would tip if it stopped; it stays up by switching pairs quickly
    - The servos move faster
  answer: 1
  explanation: Two feet make a line, not a support area. The body starts to tip and the next pair catches it.
- question: A gyro reads 10 °/s for 0.5 s. How far has the robot turned?
  options:
    - 20°
    - 5°
    - 10°
  answer: 1
  explanation: "Heading change = rate × time = 10 °/s × 0.5 s = 5°."
- question: The dog has turned 0.1 rad to the left and K_HEADING is 2. What happens to the strides?
  options:
    - Left strides 20% longer, right strides 20% shorter
    - All strides 20% shorter
    - Left strides 20% shorter, right strides 20% longer
  answer: 0
  explanation: "1 ± 2 × 0.1 gives 1.2 on the left and 0.8 on the right. Longer strides on the left push the dog back to the right."
```
