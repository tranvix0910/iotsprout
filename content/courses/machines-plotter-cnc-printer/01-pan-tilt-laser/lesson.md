---
title: "Pan-tilt: draw a square with a laser dot"
slug: 01-pan-tilt-laser
order: 1
summary: Two servos aim a laser at a wall 1 m away; trigonometry turns a point on the wall into pan and tilt angles, and the dot traces a 200 mm square.
durationMinutes: 40
level: beginner
parts: [servo]
goals:
  - Explain pan and tilt as two rotations, about the vertical and about a horizontal axis
  - Turn a point on a wall into pan and tilt angles with atan2
  - Draw a straight line with a pointing device by stepping along it
---

A **pan-tilt** is the simplest robot arm: two servos, one turning left and right (**pan**, about the vertical axis), one tipping up and down (**tilt**, about a horizontal axis). Security cameras, stage lights and telescope mounts are pan-tilts. Ours carries a laser module, and the laser marks the white wall 1 m in front of it: the dot leaves a trail, so you can draw.

The pan servo is on D3 and the tilt servo on D5. At write(90) on both, the laser points straight ahead, level, at the wall. It sits 100 mm above the floor.

### Aiming at a point

Put a point on the wall at `left` mm to the left of straight ahead and `up` mm above the floor. Seen from above, the laser must turn by

pan = atan2(left, WALL)

where WALL = 1000 mm is the distance to the wall. Seen from the side, the point is up − 100 mm above the laser, at a horizontal distance √(WALL² + left²) (the wall gets farther as you turn). So

tilt = atan2(up − HEIGHT, √(WALL² + left²))

**atan2(y, x)** is the angle of the point (x, y) from the x axis. Unlike atan(y / x) it works in every direction and never divides by zero.

### Lines on the wall

The servos turn in angles, but you want straight lines on the wall. If you only command the corners, each servo turns at its own speed and the dot curves between them. Step along the line instead: 20 small points per side, aiming at each, 40 ms apart. Every point lands on the line, so the trail is straight.

From a point on the wall to the two servo angles:

```blocks
title Aiming the laser
row pt:io:"point (left, up) mm" -> step:"20 steps per side" -> aim:"pan = atan2, tilt = atan2" -> srv:"pan D3, tilt D5" -> dot:plant:"dot on the wall"
```

## Step 1: Wire the pan servo

The tilt servo's signal is on D5. Wire the pan servo:

| Servo | Uno pin |
| ----- | ------- |
| pan   | 3       |

**Hint:** The pan servo is servo1 on the canvas.

## Step 2: Write the aiming function

Fill in `aim(left, up)`:

```cpp
  pan.write(90 + degrees(atan2(left, WALL)));
  tilt.write(90 + degrees(atan2(up - HEIGHT, sqrt(WALL * WALL + left * left))));
```

Positive pan turns left and positive tilt aims up on this rig, so both add to 90. Check one by hand: the square's top-left corner (−100, 300): pan = atan2(−100, 1000) = −5.7°, so write(84.3); tilt = atan2(200, 1005) = 11.3°, so write(101.3).

Run it and watch the wall: the dot draws a 200 mm square from 100 mm to 300 mm up. Check your work.

**Hint:** If the square sits 100 mm higher than expected, the laser's own height is missing from the tilt.

## Step 3: Common mistakes, and going further

**Forgetting the laser's height.** atan2(up, …) aims as if the laser were on the floor. Everything shifts up by 100 mm.

**Mirror image.** `90 − pan` draws the square mirrored left to right. For a square that looks the same, which shows why test shapes should not be symmetric: draw an "L" to catch it.

**Exercises:**

- Draw a circle of radius 100 mm: 36 points, `aim(100 * cos(a), 200 + 100 * sin(a))`.
- Each servo has a resolution of about 1°. At 1 m, how big is one degree on the wall? (About 17 mm.) That is why distant targets need finer servos or gears.
- Make the laser follow a slow sine wave across the wall, like a cat toy.

**Hint:** The dot only marks where the beam hits within 5 m; aim it at the floor and it draws there too.

## Quiz

```yaml
- question: What do pan and tilt rotate about?
  options:
    - Pan about the vertical axis, tilt about a horizontal axis
    - Both about the vertical axis
    - Pan moves forward, tilt sideways
  answer: 0
  explanation: Pan swings left and right, tilt up and down; together they aim in any direction.
- question: Why atan2(y, x) rather than atan(y / x)?
  options:
    - It gives the right angle in every direction and never divides by zero
    - It is faster
    - It returns degrees
  answer: 0
  explanation: atan(y / x) cannot tell (1, 1) from (−1, −1), and fails at x = 0. atan2 looks at both signs.
- question: Why step along each side instead of jumping to the corners?
  options:
    - So the dot follows a straight line, not a curve
    - To save battery
    - The servos cannot turn far
  answer: 0
  explanation: Two servos reaching their targets at different speeds draw a curve. Aiming at points along the line keeps the trail straight.
- question: The laser is 100 mm up and the target 300 mm up the wall, 1 m away. What tilt?
  options:
    - atan2(200, 1000) ≈ 11.3° up
    - atan2(300, 1000) ≈ 16.7° up
    - "0°"
  answer: 0
  explanation: The tilt is measured from the laser, so only the 200 mm above it counts.
```
