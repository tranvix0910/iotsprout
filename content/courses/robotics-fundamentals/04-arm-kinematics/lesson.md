---
title: "Arm kinematics"
slug: 04-arm-kinematics
order: 4
summary: Find where a two-link arm's tip is from its joint angles, and the joint angles that put the tip on a target.
durationMinutes: 55
level: intermediate
parts: []
goals:
  - Compute the tip position of a two-link planar arm (forward kinematics)
  - Derive the joint angles for a target with the law of cosines (inverse kinematics)
  - Recognise unreachable targets and the two elbow solutions
  - Check an inverse solution with forward kinematics
---

A robot arm is a chain of links joined by joints. Servos set the joint angles, but you want to place the gripper at a point. **Forward kinematics** goes from angles to the tip position; **inverse kinematics** (IK) goes from a target position to the angles. Every arm, leg and pan-tilt in this site uses one or both.

This lesson uses the simplest useful arm: two links in a plane, like a shoulder and an elbow, with L1 = 10 cm and L2 = 8 cm. The legged robots use exactly this maths for each leg.

### Forward kinematics

Put the shoulder at the origin. The shoulder angle θ1 is measured from the x axis; the elbow angle θ2 is measured from the first link. The elbow is at (L1 cos θ1, L1 sin θ1), and the tip adds the second link at the angle θ1 + θ2:

- x = L1 cos θ1 + L2 cos(θ1 + θ2)
- y = L1 sin θ1 + L2 sin(θ1 + θ2)

### Inverse kinematics

Draw the triangle shoulder–elbow–tip. Its sides are L1, L2 and the distance r = √(x² + y²). The **law of cosines** gives the elbow angle:

cos θ2 = (x² + y² − L1² − L2²) / (2 L1 L2)

Then the shoulder angle is the direction to the target minus the angle the second link adds:

θ1 = atan2(y, x) − atan2(L2 sin θ2, L1 + L2 cos θ2)

Two things fall out of this:

- If |cos θ2| > 1, there is no triangle: the target is out of reach (further than L1 + L2 or closer than |L1 − L2|).
- acos gives one answer, but −θ2 works too. That is the **elbow-up** and **elbow-down** pair. Pick the one your servos can reach and that does not hit the table.

Forward kinematics and inverse kinematics are the same triangle read in two directions:

```blocks
title Two-link arm
row ang:io:"θ1, θ2" -> fk:"FK: x, y from cos, sin" -> tip:io:"tip x, y"
row tgt:io:"target x, y"@0 -> reach:"reachable? |cos θ2| ≤ 1"@1 -> ik:"IK: law of cosines, atan2"@2 -> sol:io:"θ1, θ2 (elbow up or down)"@3
```

## Step 1: Forward kinematics

The function is written for you. For θ1 = 30° and θ2 = 45°, the elbow is at (8.66, 5.00) and the second link points at 75°, adding (2.07, 7.73). The tip is at (10.73, 12.73).

**Hint:** θ2 is relative to the first link, so the second link's direction is θ1 + θ2. Using θ2 alone is the classic bug.

## Step 2: Inverse kinematics

Fill in `inverseKin()`:

```cpp
float c2 = (x * x + y * y - L1 * L1 - L2 * L2) / (2 * L1 * L2);
if (c2 < -1 || c2 > 1) return false;
float t2 = acos(c2);
float t1 = atan2(y, x) - atan2(L2 * sin(t2), L1 + L2 * cos(t2));
a1 = degrees(t1);
a2 = degrees(t2);
return true;
```

For the target (12, 6): c2 = (144 + 36 − 100 − 64) / 160 = 0.1, θ2 = 84.3°, θ1 = −9.8°. The shoulder dips slightly below horizontal and the elbow bends almost square.

**Hint:** Always use `atan2(y, x)`, not `atan(y / x)`. atan2 knows which quadrant the point is in and does not divide by zero when x = 0.

## Step 3: Check the answer, and handle the impossible

The sketch puts the IK answer back into forward kinematics and prints `check 12.00 6.00`. This round trip is the best test for any IK code.

The target (20, 0) is 20 cm away but the arm is only 18 cm long. c2 comes out at 1.5, the function returns false, and the sketch says so. Without that check, `acos(1.5)` returns NaN ("not a number") and NaN servo angles can do anything.

```simulator
solution
```

**Hint:** In a real arm, also clamp the angles to the servo's range after IK. A reachable point can still need a joint angle the servo cannot make.

### Try it in the sandbox

The [8-servo quadruped](/playground?example=robot-quadruped) runs this IK for each leg, 50 times a second, to put each foot on its gait path. Open its code and find the law of cosines.

### Common mistakes

- **Elbow angle measured from x instead of from the first link.**
- **No reach check**, so NaN goes to a servo.
- **Degrees vs radians** again: `acos()` and `atan2()` return radians.
- **Servo zero is not your zero.** A servo at 90° may be your θ = 0. Add the offset when you write the servo, not in the IK.

### Exercises

1. Change the code to return the elbow-up solution (−θ2) and check it with forward kinematics.
2. Find the arm's workspace: print which points on a 2 cm grid are reachable.
3. Add a third link (a wrist) and keep the gripper level: solve the first two links for the wrist position.

## Quiz

```yaml
- question: "Forward kinematics computes…"
  options:
    [
      "Joint angles from a target",
      "The tip position from joint angles",
      "The motor torque",
      "The arm's speed",
    ]
  answer: 1
  explanation: "Forward kinematics goes from joint angles to the tip position; inverse goes the other way."
- question: "A two-link arm with L1 = 10 and L2 = 8. Which target is out of reach?"
  options: ["(10, 5)", "(0, 15)", "(19, 0)", "(5, 5)"]
  answer: 2
  explanation: "19 is more than L1 + L2 = 18. (5, 5) is 7.1 away, more than |L1 − L2| = 2, so it is reachable."
- question: "Why does a two-link IK usually have two answers?"
  options:
    [
      "Rounding errors",
      "Elbow up and elbow down reach the same point",
      "One for each servo",
      "It does not",
    ]
  answer: 1
  explanation: "acos gives ±θ2; the mirror-image elbow reaches the same tip."
- question: "What is the best quick test for IK code?"
  options:
    [
      "Run it twice",
      "Feed its answer to forward kinematics and compare with the target",
      "Check that the angles are under 180°",
      "Print the law of cosines",
    ]
  answer: 1
  explanation: "Forward kinematics of a correct IK answer lands back on the target."
```
