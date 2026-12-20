---
title: "Attitude representation"
slug: 04-attitude
order: 4
summary: Read roll and pitch from an accelerometer, integrate a gyro into a quaternion, and see gimbal lock in Euler angles.
durationMinutes: 55
level: advanced
parts: []
goals:
  - Compute roll and pitch from a still accelerometer
  - Integrate gyro rates into an orientation quaternion
  - Convert a quaternion to roll, pitch and yaw
  - Explain gimbal lock and why flight controllers avoid Euler angles inside
---

A drone's **attitude** is its orientation: how it is tilted (roll and pitch) and which way it faces (yaw). The flight controller estimates it hundreds of times a second from an IMU. The robotics fundamentals course introduced quaternions; here they do real work.

### Axes

This lesson uses the aerospace convention: x forward, y right, z **down**. Roll turns about x (right wing down is positive), pitch about y (nose up is positive), yaw about z (nose right is positive).

### Tilt from the accelerometer

Held still, an accelerometer feels only gravity, 1 g pointing down. Its direction in the sensor's frame gives the tilt:

- roll = atan2(a_y, a_z)
- pitch = atan2(−a_x, √(a_y² + a_z²))

It cannot see yaw: turning about the vertical does not change where gravity points.

### Integrating a gyro into a quaternion

The gyro measures body rates ω = (ω_x, ω_y, ω_z) in rad/s. Over a small step dt, the orientation turns by a tiny rotation. For small angles that rotation's quaternion is (1, ½ω_x dt, ½ω_y dt, ½ω_z dt), so:

q = normalise(q × (1, ½ω_x dt, ½ω_y dt, ½ω_z dt))

The ½ is the same half angle as in every quaternion. Normalising each step stops rounding from building up.

```blocks
title Gyro to attitude, every step
row gyro:io:"gyro ω (rad/s)" -> d:"d = (1, ½ω·dt)" -> mul:"q × d" -> norm:"normalise" -> q:store:"attitude q" -> eul:"toEuler()" -> out:io:"roll, pitch, yaw"
back q -> mul + "previous q"
```

### Gimbal lock

Euler angles turn about three axes one after the other. At pitch ±90° the first and the last axis line up, so roll and yaw do the same thing and only their difference is defined. Near that pose the formulas jump. Quaternions have no such pose, which is why flight controllers store attitude as a quaternion and only show Euler angles to people.

## Step 1: Tilt from the accelerometer

The drone sits still on a slope with a = (−0.259, 0, 0.966) g. Roll = atan2(0, 0.966) = 0°, pitch = atan2(0.259, 0.966) = 15°.

**Hint:** The minus sign on a_x is part of the convention: nose up tilts gravity towards −x in the sensor's frame.

## Step 2: The Euler conversion

`toEuler()` turns a quaternion into roll, pitch and yaw. The pitch line clamps its input to ±1 before asin, because rounding can push it to 1.0000001 and asin of that is NaN.

**Hint:** That clamp is your first sign of gimbal lock: the formula breaks right where pitch is ±90°.

## Step 3: Integrate the gyro

Fill in the integration step:

```cpp
Quat d = {1, 0.5f * wx * DT, 0.5f * wy * DT, 0.5f * wz * DT};
q = normalise(mul(q, d));
```

90 °/s about x for 1 s, in 1000 steps of 1 ms, rolls exactly 90°. Then the sketch builds a pitch of +90° directly and shows that its roll and yaw share an axis.

```simulator
solution
```

**Hint:** Multiply on the right (`q × d`) because gyro rates are in the body frame. Multiplying on the left would apply them in the world frame.

### Common mistakes

- **Forgetting the ½.** The drone thinks it turned twice as far.
- **Not normalising.** |q| drifts and the rotation starts to scale.
- **Body vs world order** in the product.
- **Using the accelerometer while accelerating.** In a turn or climb it feels more than gravity; a filter (complementary or Kalman) must blend it with the gyro.

### Exercises

1. Add yaw: integrate 45 °/s about z for 2 s. What yaw do you read?
2. Roll 90° then pitch 90°, in body axes. Print the Euler angles. Are they what you expected?
3. Blend the accelerometer tilt into q with a small correction each step (a complementary filter on quaternions).

## Quiz

```yaml
- question: "Why can't an accelerometer measure yaw?"
  options:
    [
      "It is too noisy",
      "Turning about the vertical does not change where gravity points",
      "It only measures x",
      "It can",
    ]
  answer: 1
  explanation: "Gravity's direction is the same for every heading."
- question: "What is gimbal lock?"
  options:
    [
      "A stuck motor",
      "At pitch ±90° two Euler axes line up and one degree of freedom is lost",
      "A failsafe",
      "A quaternion error",
    ]
  answer: 1
  explanation: "Roll and yaw become the same rotation, so Euler angles cannot describe the pose uniquely."
- question: "In the small-angle step quaternion, why is there a ½?"
  options:
    [
      "To slow the drone",
      "Quaternions use half the rotation angle",
      "For averaging",
      "It is the dt",
    ]
  answer: 1
  explanation: "A quaternion's vector part is axis × sin(angle/2) ≈ axis × angle/2."
- question: "Why normalise q every step?"
  options:
    [
      "To make it faster",
      "Rounding drifts |q| from 1, and a non-unit q scales vectors",
      "To remove noise",
      "To fix gimbal lock",
    ]
  answer: 1
  explanation: "Only unit quaternions are pure rotations."
```
