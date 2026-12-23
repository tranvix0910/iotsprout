---
title: "Units and coordinate frames"
slug: 01-units-and-frames
order: 1
summary: Work in SI units, and move points between the robot's own frame and the world frame with a rotation and a translation.
durationMinutes: 45
level: beginner
parts: []
goals:
  - Convert wheel size and rpm into a ground speed in metres per second
  - Explain what a coordinate frame is and why a robot has more than one
  - Turn a point seen by a sensor into world coordinates
  - Turn a world goal into the robot's own frame
---

Every robot program mixes numbers from different places: a wheel diameter in millimetres from a shop page, a motor speed in rpm from a datasheet, a sonar distance in centimetres, an angle in degrees from a compass. Most bugs in robot maths are not hard maths. They are a number in the wrong **unit** or measured from the wrong **frame**.

This lesson has no wiring. The sketch does its maths in `setup()` and prints the results to the Serial monitor, and the checker reads them. The same functions run inside every navigation sketch in the later courses.

### SI units

Robotics uses the **SI units** almost everywhere: metres, seconds, kilograms, radians, newtons. Convert everything to SI as soon as you read it, do the maths in SI, and convert back only for printing. Then a formula that is right on paper is right in code.

| Quantity      | SI unit | Common other units     | Convert                      |
| ------------- | ------- | ---------------------- | ---------------------------- |
| Length        | m       | mm, cm, inch (25.4 mm) | mm ÷ 1000                    |
| Angle         | rad     | degrees                | `radians(deg)` = deg × π/180 |
| Angular speed | rad/s   | rpm (turns per minute) | rpm × 2π / 60                |
| Mass          | kg      | g                      | g ÷ 1000                     |
| Force         | N       | gram-force, kgf        | kgf × 9.81                   |

Arduino's `sin()`, `cos()` and `atan2()` work in **radians**. Passing degrees is the single most common bug in robot code.

### Coordinate frames

A **coordinate frame** is an origin plus directions for the axes. A robot uses at least two:

- The **world frame** is fixed to the floor: origin at the start, x along the room, y to the left.
- The **robot frame** moves with the robot: origin at its centre, x straight ahead, y to its left.

A sonar reports "40 cm straight ahead": that is in the robot frame (or even the sensor's own frame, a few centimetres in front of the centre). To put the obstacle on a map you must turn it into world coordinates. To drive to a goal on the map you do the opposite: find where the goal is relative to the robot's nose.

The robot's **pose** (x, y, heading θ) is exactly the information that links the two frames.

The path every number takes through a robot sketch:

```blocks
title Convert in, compute in SI, convert out
row raw:io:"datasheet units (mm, rpm, °)" -> si:"convert to SI" -> rf:"robot frame (x fwd, y left)" -> rot:"rotate by heading θ, add position" -> wf:"world frame" -> out:io:"print or drive"
```

## Step 1: Wheel speed in metres per second

A 65 mm wheel turning at 120 rpm: how fast does the robot go?

One turn rolls the wheel's **circumference**, π × d. With d in metres, that is metres per turn. 120 rpm is 120 / 60 = 2 turns per second. So:

v = π × 0.065 × 120 / 60 ≈ 0.41 m/s.

Fill in `wheelSpeed()`:

```cpp
float circumference = PI * diameterMm / 1000.0;  // metres travelled per turn
return circumference * rpm / 60.0;               // turns per second times metres per turn
```

Note the `1000.0`: written as `1000` it would still work here because `diameterMm` is a float, but the habit of writing floats with a decimal point saves you from integer division (`65 / 1000` is 0 in C++).

**Hint:** Run the sketch and look for `speed 0.41 m/s` in the Serial monitor. If you see `408.41`, the millimetres were never turned into metres.

## Step 2: From the robot's frame to the world

The robot is at (1.0, 0.5) facing 30° left of the world's x axis. Its sonar, 10 cm in front of the centre, sees an obstacle 40 cm ahead. In the robot frame the obstacle is at (0.5, 0). Where is it in the world?

Two moves take a point from the robot frame to the world frame:

1. **Rotate** it by the heading θ, so "ahead" points the way the robot faces.
2. **Translate** it by the robot's position.

The rotation of a point (x, y) by θ is:

x' = x cos θ − y sin θ
y' = x sin θ + y cos θ

So:

```cpp
wx = ROBOT_X + rx * cos(h) - ry * sin(h);
wy = ROBOT_Y + rx * sin(h) + ry * cos(h);
```

with `h = radians(ROBOT_HEADING_DEG)`. The result is (1.43, 0.75): 0.5 m along a line 30° up from x.

Check it by eye: cos 30° ≈ 0.87 and sin 30° = 0.5, so the obstacle is 0.43 m further in x and 0.25 m further in y than the robot. That is right.

**Hint:** If the obstacle comes out somewhere strange like (1.08, 0.01), you passed 30 to `cos()` as if it were degrees. Use `radians()`.

## Step 3: From the world to the robot's frame

The goal is at (2.0, 1.0) on the map. To steer towards it the robot needs it in its own frame: how far ahead, and how far to the left?

Undo the two moves in reverse order: first subtract the robot's position, then rotate by **minus** θ. Since cos(−θ) = cos θ and sin(−θ) = −sin θ:

```cpp
float dx = wx - ROBOT_X, dy = wy - ROBOT_Y;
rx = dx * cos(h) + dy * sin(h);
ry = -dx * sin(h) + dy * cos(h);
```

The goal is (1.12, −0.07) in the robot's frame: 1.12 m ahead and 7 cm to the **right** (negative y). The robot only needs a small right turn.

A steering controller would now use `atan2(ry, rx)`, the angle to the goal seen from the nose, as its error. That is exactly what the odometry lesson's controller does.

```simulator
solution
```

**Hint:** If you get (1.00, 0.50), you translated but forgot to rotate: that is the goal relative to the robot's position, but measured along the world's axes, not the robot's.

### Common mistakes

- **Degrees into `sin()` and `cos()`.** Always `radians()` first.
- **Integer division.** `int d = 65; d / 1000` is 0. Use float variables or `1000.0`.
- **Rotating before translating when going world → robot.** Subtract the position first, then rotate.
- **Mixing up left and right.** In the frames used here y is to the left and angles are counter-clockwise. Some libraries use y to the right; check before copying a formula.

### Exercises

1. Change `ROBOT_HEADING_DEG` to 90. Where is the obstacle now? (It should be straight "up" from the robot in the world.)
2. Write `float rpmFor(float speed, float diameterMm)` that does the opposite of `wheelSpeed()`.
3. Put the goal behind the robot, at (0, 0). What sign does `rx` have, and what does that mean for steering?

### Going further

Frames chain: a sonar on a servo on a robot in a room has three transforms, each a rotation and a translation. Robotics libraries store them as 3×3 (in 2D) or 4×4 (in 3D) **homogeneous transform matrices** so a chain is just a product of matrices. The ROS `tf` system keeps a whole tree of frames this way.

## Quiz

```yaml
- question: "Which units do Arduino's sin() and cos() expect?"
  options: ["Degrees", "Radians", "Either; they detect it", "Turns"]
  answer: 1
  explanation: "They take radians. Convert with radians(deg), which multiplies by π/180."
- question: "A 100 mm wheel turns at 60 rpm. How fast does the robot go?"
  options: ["0.1 m/s", "0.31 m/s", "6 m/s", "31.4 m/s"]
  answer: 1
  explanation: "One turn is π × 0.1 m ≈ 0.314 m; 60 rpm is one turn per second, so 0.314 m/s."
- question: "To turn a world point into the robot's frame, you…"
  options:
    [
      "Add the robot's position, then rotate by the heading",
      "Subtract the robot's position, then rotate by minus the heading",
      "Rotate by the heading only",
      "Subtract the position only",
    ]
  answer: 1
  explanation: "Undo the robot-to-world moves in reverse order: undo the translation first, then rotate by −θ."
- question: "In the robot frame used here, a point with negative y is…"
  options: ["Behind the robot", "To the robot's right", "To the robot's left", "Above the robot"]
  answer: 1
  explanation: "x is forward and y is to the left, so negative y is to the right."
```
