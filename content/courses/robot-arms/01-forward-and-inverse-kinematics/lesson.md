---
title: "Forward and inverse kinematics of a two-link arm"
slug: 01-forward-and-inverse-kinematics
order: 1
summary: Compute where a 2-joint arm's tip is from its servo angles, then solve the angles that put the tip on three target points.
durationMinutes: 60
level: intermediate
parts: [servo]
goals:
  - Describe an arm as links and joints, and measure joint angles in a consistent frame
  - Compute the tip position from the joint angles (forward kinematics)
  - Solve the joint angles for a target point with the law of cosines (inverse kinematics)
  - Pick between the elbow-up and elbow-down solutions, and detect points out of reach
---

A robot arm is a chain: a base, then a **link** (a rigid bar), a **joint** (a servo that turns the next link), another link, and so on. To use an arm you need to answer two questions. If the servos are at these angles, where is the tip? That is **forward kinematics**. And the harder one: which angles put the tip on that point? That is **inverse kinematics**, usually shortened to **IK**.

In this lesson you program a two-link arm standing on the table. Its shoulder is an MG996R servo 60 mm above the table, the upper arm is 120 mm long, the elbow is an SG90, and the forearm with its red pointer is 100 mm long. Both joints turn in the same vertical plane, so the tip moves in two dimensions: forward (x) and up (y). Open the **Sandbox** tab to see it.

### Frames and angles

Everything starts with agreeing where zero is. Put the origin at the shoulder joint, x forward, y up. Measure the upper arm's angle **θ1** from the x axis, counter-clockwise positive (lifting the arm). Measure the forearm's angle **θ2** relative to the upper arm, also counter-clockwise positive.

The servos work in their own degrees: `Servo.write(90)` is the middle of their travel. This arm is built so that write(90) on both servos is its **rest pose**: the upper arm straight up (θ1 = 90°) and the forearm pointing forward (θ2 = −90°, a right-angle bend down from the upper arm). Each servo turns its joint by (angle − 90)°. So:

| Joint    | Servo angle at rest | Joint angle at rest | Servo angle for joint angle θ |
| -------- | ------------------- | ------------------- | ----------------------------- |
| shoulder | 90                  | θ1 = 90°            | θ1                            |
| elbow    | 90                  | θ2 = −90°           | 180 + θ2                      |

### Forward kinematics

The elbow is at the end of the upper arm, and the tip at the end of the forearm, whose direction from the x axis is θ1 + θ2. Add the two vectors:

x = L1·cos θ1 + L2·cos(θ1 + θ2)
y = L1·sin θ1 + L2·sin(θ1 + θ2)

with L1 = 120 mm and L2 = 100 mm. Check the rest pose: cos 90° = 0 and cos 0° = 1, so x = 0 + 100 = 100 mm, and y = 120 + 0 = 120 mm. The tip is 100 mm forward and 120 mm above the shoulder, as the picture in the sandbox shows.

### Inverse kinematics

Now go the other way: the tip must reach (x, y). Draw the triangle shoulder, elbow, tip. Two sides are L1 and L2. The third is the distance from the shoulder to the target, d = √(x² + y²). The **law of cosines** relates the three sides to the angle at the elbow:

d² = L1² + L2² + 2·L1·L2·cos θ2

so

cos θ2 = (x² + y² − L1² − L2²) / (2·L1·L2)

Two angles have that cosine, +acos(…) and −acos(…). They are the **elbow-down** and **elbow-up** solutions: the same tip position, reached with the elbow bent one way or the other. This arm reaches forward with the elbow up, so θ2 = −acos(…).

With θ2 known, the shoulder points at the target, corrected for the bend. The direction to the target is atan2(y, x). The bent forearm adds an angle inside the triangle, atan2(L2·sin θ2, L1 + L2·cos θ2). So:

θ1 = atan2(y, x) − atan2(L2·sin θ2, L1 + L2·cos θ2)

If the target is farther than L1 + L2 = 220 mm, or closer than |L1 − L2| = 20 mm, no triangle exists and cos θ2 comes out above 1 or below −1. The code checks for that and reports "out of reach" instead of sending nonsense to the servos.

From a target point to the servos, and back to check it:

```blocks
title Two-link arm control
row tgt:io:"target x, y (mm)" -> ik:"IK: θ1, θ2" -> map:"angle → Servo.write" -> srv:"MG996R + SG90" -> arm:plant:"arm"
back arm -> ik "FK check of the tip"
```

## Step 1: Wire the elbow servo

The shoulder servo is wired: its signal (PWM) goes to D3, and both servos take 5 V and GND from the Uno. Wire the elbow servo's signal:

| Servo pin | Uno pin |
| --------- | ------- |
| PWM       | 5       |

Any digital pin works with `Servo.h`, but using it stops `analogWrite` on D9 and D10, because the library takes over the timer behind them (Timer1). Keep that in mind for the next lessons, where motors share the board with servos.

What you should see: nothing yet. Check your work to confirm the wiring.

**Hint:** The servo's three wires are PWM (signal), V+ and GND. Only PWM needs a new wire here.

## Step 2: Read the sketch

Open the code. It has three parts:

```cpp
const float L1 = 120, L2 = 100;
Servo shoulder, elbow;
```

The link lengths in millimetres. Using one unit everywhere avoids a whole family of mistakes.

```cpp
bool reach(float x, float y) {
  ...
  shoulder.write(degrees(t1));
  elbow.write(180 + degrees(t2));
  return true;
}
```

`reach` solves the IK and writes both servos. C++'s trigonometry (`sin`, `cos`, `acos`, `atan2`) works in **radians**; `degrees()` converts, because `Servo.write` wants degrees. The two writes follow the table above: shoulder = θ1, elbow = 180 + θ2.

In `setup()` the sketch visits three points, (150, 60), (80, 150) and (180, −20) mm from the shoulder, waiting 1.5 s at each and printing "point 1", "point 2", "point 3". The third point is below the shoulder: the tip reaches down toward the table.

Run the start project: the arm stays in its rest pose, because `reach` returns fixed angles for now.

**Hint:** If Serial shows nothing, open the Serial monitor before you press Run; the sketch prints as it goes.

## Step 3: Write the inverse kinematics

Replace the placeholder in `reach` with the two formulas:

```cpp
  float c2 = (x * x + y * y - L1 * L1 - L2 * L2) / (2 * L1 * L2);
  if (c2 < -1 || c2 > 1) return false;
  float t2 = -acos(c2);
  float t1 = atan2(y, x) - atan2(L2 * sin(t2), L1 + L2 * cos(t2));
```

Work the first point by hand to know what to expect. For (150, 60): x² + y² = 26100, so c2 = (26100 − 14400 − 10000) / 24000 = 0.0708 and θ2 = −acos(0.0708) = −85.9°. Then atan2(60, 150) = 21.8° and atan2(100·sin(−85.9°), 120 + 100·cos(−85.9°)) = atan2(−99.7, 127.1) = −38.1°, so θ1 = 21.8° + 38.1° = 59.9°. The shoulder servo goes to 59.9 and the elbow to 180 − 85.9 = 94.1.

Run it. The arm swings to the first point, then up to the second, then down to the third. Turn on the **Path trail** overlay to see the tip's track. Check your work: the grader watches the shoulder's angle at 1.4 s and the elbow's at the end.

**Hint:** If the arm folds the other way, check the sign of t2: `-acos(c2)` is elbow up. If it barely moves, you probably wrote radians to the servos; use `degrees()`.

## Step 4: Common mistakes, and going further

**Radians and degrees.** `shoulder.write(t1)` with t1 in radians writes 1.05 instead of 59.9: the servo goes almost to 0°. The checkpoint fails with the shoulder near 0°.

**The wrong branch.** `acos` instead of `-acos` gives the elbow-down solution. On paper it reaches the same point. On this arm the shoulder would have to lean past its travel for most targets, and the angles differ from what the grader expects. Real arms pick one branch and stay on it, so the arm never flips through a singular pose in the middle of a move.

**Not checking reach.** Without the `c2` check, `acos(1.3)` returns NaN ("not a number"), and `Servo.write(NaN)` sends a meaningless pulse. Try `reach(250, 0)` and read the Serial monitor.

**Exercises:**

- Add a fourth point. Which points between the shoulder and the table can the arm reach? Sketch the **workspace**: a ring between radius 20 mm and 220 mm, cut by the joints' limits.
- Write the forward kinematics as a function `fk(t1, t2)` and print the tip position for the angles `reach` computes. You should get your target back. Testing IK with FK is what real robot software does.
- Move the tip in a straight line from the first point to the second by calling `reach` for 20 points in between, 40 ms apart. Does the tip move straight if you only interpolate the angles instead? Try it with the path trail on.

**Hint:** The Telemetry panel lists each servo's pulse width in µs. 544 µs is 0°, 2400 µs is 180°.

## Quiz

```yaml
- question: Forward and inverse kinematics differ how?
  options:
    - Forward gives the tip position from the joint angles; inverse gives the joint angles for a tip position
    - Forward is for moving forward, inverse for moving back
    - Forward uses degrees and inverse radians
  answer: 0
  explanation: Forward kinematics follows the chain from known angles. Inverse kinematics solves it backward, here with the law of cosines.
- question: At rest both servos are at 90. Where is the tip, with L1 = 120 mm and L2 = 100 mm?
  options:
    - 220 mm straight up
    - 100 mm forward and 120 mm up from the shoulder
    - 120 mm forward and 100 mm up
  answer: 1
  explanation: The upper arm points up (θ1 = 90°), the forearm forward (θ1 + θ2 = 0°), so x = 0 + 100 and y = 120 + 0.
- question: The formula gives cos θ2 = 1.3. What does that mean?
  options:
    - The elbow must turn 130°
    - The point is out of reach, farther than L1 + L2 from the shoulder
    - The servo is overloaded
  answer: 1
  explanation: A cosine is always between −1 and 1. A value outside means no triangle with those sides exists, so the arm cannot reach the point.
- question: Why does the sketch call degrees() before Servo.write()?
  options:
    - Servo.write wants degrees, and acos and atan2 return radians
    - To make the movement smoother
    - To round the angle
  answer: 0
  explanation: Arduino's trigonometry works in radians (π radians = 180°). Writing radians to a servo moves it to about 1°.
- question: Elbow-up and elbow-down solutions...
  options:
    - Put the tip on different points
    - Put the tip on the same point with the elbow bent opposite ways
    - Are the same angles
  answer: 1
  explanation: The ±acos gives two mirror-image triangles with the same third side, so the tip ends up on the same point.
```
