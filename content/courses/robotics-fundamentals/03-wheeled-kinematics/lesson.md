---
title: "Kinematics of wheeled robots"
slug: 03-wheeled-kinematics
order: 3
summary: Turn wheel speeds into the robot's motion and back for a differential drive, and work out Ackermann steering angles for a car.
durationMinutes: 50
level: beginner
parts: []
goals:
  - Compute a differential-drive robot's speed and turn rate from its wheel speeds
  - Compute the wheel speeds that give a wanted speed and turn rate
  - Explain the instantaneous centre of rotation
  - Compute Ackermann steering angles for a car turning on a circle
---

**Kinematics** is motion without forces: given how the wheels turn, how does the robot move? It is the first model every robot needs, because it links the numbers in your code (wheel speeds, steering angles) to what you want (go there, turn this much).

### Differential drive

A 2WD car with a caster, a robot vacuum, a Micromouse and a tank all steer the same way: two driven wheels on one axle, each with its own speed. The distance between the wheels is the **track** b.

If the left wheel moves at v_L and the right at v_R (m/s along the ground), the robot's centre moves at the average and turns by the difference:

- v = (v_L + v_R) / 2
- ω = (v_R − v_L) / b (rad/s, counter-clockwise positive)

The robot then drives on a circle of radius R = v / ω around a point on the axle line called the **instantaneous centre of rotation (ICR)**. Equal speeds put the ICR at infinity (straight line); opposite speeds put it at the centre (spin on the spot).

### Ackermann steering

A car cannot turn its rear wheels sideways, so all four wheels must roll on circles around one point on the rear axle line. For a turn of radius R (to the middle of the rear axle), a car with wheelbase L and front track w needs:

- inner wheel: δ_in = atan(L / (R − w/2))
- outer wheel: δ_out = atan(L / (R + w/2))

The inner wheel turns more. A steering linkage that gives both wheels the same angle makes one of them scrub sideways. The **bicycle model** squashes the two front wheels into one in the middle, at δ = atan(L / R), and is what most car controllers use.

Forward and inverse kinematics go opposite ways between the wheels and the body:

```blocks
title Wheel speeds and body motion
row wheels:io:"v_L, v_R" -> fk:"forward: v = avg, ω = diff / b" -> body:io:"v, ω (and ICR)"
row want:io:"wanted v, ω"@0 -> ik:"inverse: v ∓ ω·b/2"@1 -> cmd:io:"wheel commands"@2
```

## Step 1: Forward kinematics

The left wheel runs at 0.20 m/s and the right at 0.30 m/s, with a 15 cm track. Fill in `forward()`:

```cpp
v = (vl + vr) / 2;
w = (vr - vl) / TRACK;
```

v = 0.25 m/s, ω = 0.10 / 0.15 = 0.667 rad/s, and the circle's radius is v / ω = 0.375 m. The right wheel is faster, so ω is positive: the robot curves left.

**Hint:** A common slip is dividing by half the track. Picture the robot spinning on the spot at ω: each wheel is b/2 from the centre, so each moves at ω b/2, and the difference between them is ω b.

## Step 2: Inverse kinematics

Controllers think in v and ω: "drive at 0.3 m/s and turn at 1 rad/s". The motors need wheel speeds. Solve the two equations for v_L and v_R:

```cpp
vl = v - w * TRACK / 2;
vr = v + w * TRACK / 2;
```

For v = 0.3 and ω = 1: v_L = 0.225 m/s, v_R = 0.375 m/s. Each wheel differs from the middle by ω × b/2 = 0.075 m/s.

**Hint:** Check your inverse by putting its result back into `forward()`: you must get v and ω back.

## Step 3: Ackermann angles

The car in the car-like steering course has a 26 cm wheelbase and a 16 cm front track. For a 1 m turn:

- bicycle model: atan(0.26 / 1) = 14.6°
- inner: atan(0.26 / 0.92) = 15.8°
- outer: atan(0.26 / 1.08) = 13.5°

The sketch prints all three. The difference of 2.3° looks small, but at full lock on a tight turn it is the difference between rolling and dragging a tyre sideways.

```simulator
solution
```

**Hint:** The radius is measured to the middle of the rear axle, so the inner front wheel is w/2 closer to the centre of the turn and the outer one w/2 further.

### Try it in the sandbox

Open the [2WD car that drives a square](/playground?example=robot-square) and the [Ackermann car](/playground?example=robot-ackermann). Watch the Path trail: the 2WD car pivots on the spot at each corner (ICR at its centre), while the car can only draw circles, never sharper than its full-lock radius.

### Common mistakes

- **Half the track in the turn rate.** ω = (v_R − v_L) / b, not / (b/2).
- **Sign conventions.** Here counter-clockwise (left) is positive. If your robot turns the wrong way, check whether your code assumed the opposite.
- **Wheel speed vs motor PWM.** Kinematics gives speeds; a PWM value is not a speed. The motors lesson and PID lesson close that gap.
- **Ackermann with the radius to the wrong point.** These formulas use the middle of the rear axle.

### Exercises

1. What wheel speeds make the robot spin on the spot at 2 rad/s?
2. What is the tightest turn the car can make if its wheels steer at most 30°?
3. Write `arcForDistance(float d, float r, float &vl, float &vr)` that drives a quarter circle of radius r at 0.2 m/s.

## Quiz

```yaml
- question: "A differential-drive robot has v_L = 0.4 m/s and v_R = 0.4 m/s. What does it do?"
  options: ["Spins on the spot", "Drives straight", "Curves left", "Curves right"]
  answer: 1
  explanation: "Equal speeds mean ω = 0: it drives straight at 0.4 m/s."
- question: "v_L = −0.1 m/s, v_R = 0.1 m/s, track 0.2 m. What is ω?"
  options: ["0 rad/s", "0.5 rad/s", "1 rad/s", "2 rad/s"]
  answer: 2
  explanation: "ω = (0.1 − (−0.1)) / 0.2 = 1 rad/s, and v = 0: it spins on the spot."
- question: "In Ackermann steering, which front wheel turns more?"
  options: ["The outer wheel", "The inner wheel", "Both the same", "It depends on speed"]
  answer: 1
  explanation: "The inner wheel is closer to the centre of the turn, so it rolls on a tighter circle and needs a bigger angle."
- question: "What is the instantaneous centre of rotation of a car?"
  options:
    [
      "The car's centre of mass",
      "A point on the rear axle line that every wheel circles",
      "The front axle's middle",
      "The steering wheel",
    ]
  answer: 1
  explanation: "All wheels roll on circles around one point, which lies on the line of the rear axle for a car."
```
