---
title: "Rotations and quaternions"
slug: 02-rotations-and-quaternions
order: 2
summary: Represent a 3D orientation with a quaternion, rotate vectors with it, and see why the order of rotations matters.
durationMinutes: 50
level: intermediate
parts: []
goals:
  - Describe a rotation as an axis and an angle
  - Build a unit quaternion from an axis and an angle
  - Rotate a vector with q v q* and combine rotations by multiplying quaternions
  - Explain why rotations about different axes do not commute
---

On the floor a robot's orientation is one number, its heading. A drone, a submarine or a robot arm's wrist can point anywhere, and its orientation needs three numbers. How those numbers are stored changes how easy the maths is and what can go wrong.

### Three ways to store an orientation

- **Euler angles**: roll, pitch and yaw, three turns about three axes in a fixed order. Easy to read, but the order matters and at pitch ±90° two of the axes line up and you lose one degree of freedom (**gimbal lock**, covered in the drone course).
- **Rotation matrix**: 9 numbers, a 3×3 matrix whose columns are the body's axes in the world. No gimbal lock, but 9 numbers for 3 degrees of freedom and they drift apart from a true rotation under rounding.
- **Quaternion**: 4 numbers (w, x, y, z) with w² + x² + y² + z² = 1. No gimbal lock, cheap to combine, easy to re-normalise. Flight controllers and IMU chips (the BNO055, the MPU-6050's DMP) use them.

### The intuition: axis and angle

Any 3D rotation is a turn by some angle α about some axis (a unit vector **u**). This is Euler's rotation theorem. A quaternion is just a clever way to write that axis and angle:

q = (cos(α/2), u_x sin(α/2), u_y sin(α/2), u_z sin(α/2))

Why **half** the angle? Because a vector is rotated by q v q*, which uses q twice. Each use turns by α/2.

How a quaternion is built, combined and used in this lesson:

```blocks
title Axis-angle to rotated vector
row ax:io:"axis u, angle α" -> q:"q = (cos α/2, u·sin α/2)" -> mul:"q2 · q1 (order matters)" -> norm:"normalise" -> rot:"v' = q v q*" -> out:io:"rotated vector"
back norm -> mul "next rotation"
```

## Step 1: Read the starter

The sketch defines a `Quat` (w, x, y, z) and a `Vec` (x, y, z), and four functions:

- `fromAxisAngle()` builds a quaternion (you fill it in).
- `mul(a, b)` is the **Hamilton product**. The result means "first rotate by b, then by a".
- `rotate(q, v)` computes q v q*, where v is written as the quaternion (0, v) and q* = (w, −x, −y, −z) is the **conjugate**.
- `yawDeg()` reads the rotation about z back out as an angle.

`clean()` only exists to print `0.00` instead of `-0.00` when rounding leaves a tiny negative number.

**Hint:** You do not need to memorise the Hamilton product. It comes from the rules i² = j² = k² = ijk = −1, and the code writes out every term once.

## Step 2: Build a quaternion

```cpp
Quat fromAxisAngle(float ax, float ay, float az, float deg) {
  float half = radians(deg) / 2;
  float s = sin(half);
  return {cos(half), ax * s, ay * s, az * s};
}
```

For 90° about z: half is 45°, cos 45° = sin 45° ≈ 0.707, so q = (0.707, 0, 0, 0.707). The sketch prints it.

Rotating (1, 0, 0) by it gives (0, 1, 0): the x axis turned 90° counter-clockwise lands on y, as expected.

**Hint:** If the quaternion prints as (0, 0, 0, 1), you used the full angle: that quaternion turns 180°, so x lands on −x.

## Step 3: Combine rotations, and see that order matters

Multiplying quaternions combines rotations. Turning 30° about z and then 60° about z is the same as 90° about z, and `yaw 90.0` proves it. About one axis, the order does not matter.

About two different axes it does. Take a book, turn it 90° about the vertical axis, then 90° about the axis pointing at you. Start again and do the two turns the other way round. The book ends up in different poses. The sketch shows the same thing with the x axis:

- z then x: (1, 0, 0) → (0, 1, 0) → (0, 0, 1)
- x then z: (1, 0, 0) → (1, 0, 0) → (0, 1, 0)

So `mul(x90, z90)` and `mul(z90, x90)` are different quaternions. In code, always write down which rotation is applied first.

```simulator
solution
```

**Hint:** `mul(a, b)` applies b first. Read a product right to left, like matrix products.

### Common mistakes

- **The full angle instead of half.** Every rotation comes out doubled.
- **Forgetting the conjugate.** q v alone is not a vector; you must multiply by q* on the right.
- **Not normalising.** After many multiplications, rounding makes |q| drift from 1 and the rotation starts to scale vectors. Divide by the length now and then (the attitude lesson does this every step).
- **q and −q.** Both describe the same rotation. Do not compare quaternions with `==`; compare the rotations they produce.

### Exercises

1. Rotate (1, 0, 0) by 180° about z. What do you get, and what is the quaternion?
2. Write `Quat inverse(Quat q)` (for a unit quaternion, the conjugate) and check that `mul(q, inverse(q))` is (1, 0, 0, 0).
3. Rotate (0, 0, 1) by 90° about x. Which way does it point, and does that match the right-hand rule?

### Going further

The robot packages in this site describe each part's mounting rotation with Euler angles for readability and turn them into quaternions for the physics engine, because Rapier, like most physics engines, stores orientations as unit quaternions. To blend smoothly between two orientations (for a camera, or a robot arm's wrist), look up **slerp**, spherical linear interpolation.

## Quiz

```yaml
- question: "The quaternion for a rotation of α about axis u uses…"
  options: ["cos α and sin α", "cos(α/2) and sin(α/2)", "tan α", "α itself in w"]
  answer: 1
  explanation: "q = (cos(α/2), u sin(α/2)). It is used twice in q v q*, so each use turns by half."
- question: "How do you rotate vector v by unit quaternion q?"
  options: ["q + v", "q v", "q v q*", "q* v q*"]
  answer: 2
  explanation: "Write v as (0, v) and compute q v q*, where q* is the conjugate."
- question: "Rotate 90° about z, then 90° about x. Is that the same as x then z?"
  options:
    [
      "Always",
      "Only for small angles",
      "No, rotations about different axes do not commute",
      "Only for quaternions, not matrices",
    ]
  answer: 2
  explanation: "3D rotations about different axes do not commute; the order changes the final pose, whatever you store it in."
- question: "Why do flight controllers often prefer quaternions to Euler angles?"
  options:
    [
      "They use less memory than one float",
      "No gimbal lock, cheap to combine and easy to normalise",
      "They are easier to read",
      "Sensors only output them",
    ]
  answer: 1
  explanation: "Quaternions avoid gimbal lock, combine with one product and re-normalise with one division."
```
