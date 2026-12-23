---
title: "Kiwi drive: three omni wheels"
slug: 02-kiwi-drive
order: 2
summary: Three omni wheels 120° apart move a robot in any direction. Derive each wheel's speed with sine and cosine and drive an L-shaped path.
durationMinutes: 50
level: intermediate
parts: [l298n]
goals:
  - Explain how an omni wheel grips along its rolling direction and slides along its axle
  - Derive the kiwi drive's wheel speeds from the robot's motion with sin and cos
  - Use radians in Arduino trigonometry and avoid the degrees trap
  - Drive a holonomic robot along a path and check it against the grader's path error
---

A **kiwi drive** is a round robot with three **omni wheels** spaced 120° apart. It is holonomic like the mecanum car of lesson 1, but needs only three motors, and the maths is a neat use of trigonometry. Robot football teams (RoboCup small size league) use three- and four-wheel omni drives so their robots can dodge sideways while facing the ball.

The robot in the **Sandbox** tab has three N20 gear motors with 58 mm omni wheels on a 17 cm round plate, all wired. You write the kinematics and drive along the L-shaped line: 1.6 m forward, then 1.7 m to the left, ending in the green circle.

### How an omni wheel works

An omni wheel's rollers sit around its rim with their axes along the rim, at 90° to the axle. The roller touching the floor rolls freely along the axle direction. So an omni wheel grips in one direction only, its rolling direction, and slides freely sideways. It is the 90° version of a mecanum wheel.

That is exactly what three wheels in a triangle need: each wheel drives along its own direction and slides out of the way of the others.

### The kinematics with sin and cos

Put wheel i at the angle a_i around the centre, measured counter-clockwise from the front: wheel 1 at 0°, wheel 2 at 120° (rear left) and wheel 3 at 240° (rear right). Each wheel's axle points to the centre, so its rolling direction is at a right angle to the radius: (−sin a_i, cos a_i) in the robot frame with x forward and y to the left.

A robot moving at (vx, vy) and turning at ω moves the floor under wheel i along its rolling direction at

v_i = −sin(a_i) · vx + cos(a_i) · vy + R · ω

where R is the distance from the centre to the wheel (8 cm). The first two terms are the dot product of the robot's velocity with the wheel's rolling direction: how much of the motion this wheel has to provide. The last term is the turning: every wheel rolls at R·ω in the same direction to spin the robot. The sideways part of the motion, the part along the wheel's axle, the rollers handle by sliding.

Check forward driving, vx = 1, vy = 0, ω = 0:

| Wheel | a_i  | −sin a_i | Speed  |
| ----- | ---- | -------- | ------ |
| 1     | 0°   | 0        | 0      |
| 2     | 120° | −0.866   | −0.866 |
| 3     | 240° | +0.866   | +0.866 |

Wheel 1 at the front stands still and slides sideways; the two rear wheels turn in opposite directions. Sideways, vy = 1, gives 1, −0.5 and −0.5: the front wheel works twice as hard as the rear ones. And ω alone gives the same speed on all three: the robot spins.

Each wheel speed is a dot product with that wheel's rolling direction:

```blocks
title Kiwi drive kinematics
row want:io:"vx, vy, ω" -> ik:"v_i = −sin a_i·vx + cos a_i·vy + Rω" -> sc:"scale to PWM" -> mot:"3 N20 motors" -> bot:plant:"round robot"
note ik "a_i = 0°, 120°, 240°"
```

## Step 1: Look at the robot

Open the Robot tab and the Circuit tab. The motor drivers are wired: `drv1` drives wheel 1 (channel A, pins 9, 8, 7) and wheel 2 (channel B, pins 3, 5, 4), `drv2` drives wheel 3 (channel A, pins 10, 12, 13). A positive drive turns each wheel counter-clockwise around the robot, seen from above. So "all three forward" spins the robot to the left, which you can try with `wheel(W1, 150); wheel(W2, 150); wheel(W3, 150);` in `loop()`.

**Hint:** If a wheel does not turn, check that its enable pin is a PWM pin (3, 9 and 10 here).

## Step 2: Write drive()

Write the formula once per wheel. Arduino's `sin()` and `cos()` take **radians**, not degrees: 120° is 2π/3 radians.

```cpp
void drive(float vx, float vy, float w) {
  const float a[] = {0, 2 * PI / 3, 4 * PI / 3};
  wheel(W1, -sin(a[0]) * vx + cos(a[0]) * vy + w);
  wheel(W2, -sin(a[1]) * vx + cos(a[1]) * vy + w);
  wheel(W3, -sin(a[2]) * vx + cos(a[2]) * vy + w);
}
```

The speeds are in PWM units, so R is folded into w. `wheel()` clamps each to ±255.

**Hint:** Writing `{0, 120, 240}` is the most common mistake: sin(120) is sin of 120 radians, about 0.58, not 0.87.

## Step 3: Drive the L

```cpp
const int SPEED = 170;

void loop() {
  drive(SPEED, 0, 0);  // forward
  delay(2000);
  drive(0, SPEED, 0);  // to the left, still facing forward
  delay(2000);
  drive(0, 0, 0);
  while (true) {}
}
```

Forward at 170 runs the rear wheels at 0.866 × 170 = 147, and the robot covers about 1.6 m in 2 s. Sideways at 170 runs the front wheel at 170 and the rear ones at 85 each.

When you check your work, the checker drives for 4.5 seconds. The robot must end in the green circle and its path must stay within 12 cm of the line on average.

```simulator
solution
```

**Hint:** If the robot drives backward, wheels 2 and 3 are the wrong way round: wheel 2 is at the rear left, 120° counter-clockwise from the front.

### Common mistakes

- **Degrees in sin().** Every wheel gets a nonsense speed and the robot spins and wanders.
- **Wheels 2 and 3 swapped.** Forward becomes backward, because sin(120°) and sin(240°) have opposite signs.
- **Wrong sign of the rolling direction.** If you use (sin a, −cos a), every motion is reversed.
- **Expecting equal wheel speeds sideways.** Sideways the front wheel does twice the work of each rear wheel; that is correct.

## Step 4: Going further

- Drive a circle while always facing forward: `drive(SPEED * cos(t), SPEED * sin(t), 0)` with t = millis() / 1000.0.
- Spin and translate at the same time, and work out what the floor sees: each wheel's speed is the sum of the two motions.
- Solve the forward kinematics: given the three wheel speeds, find vx, vy and ω. It is a 3 × 3 linear system; invert it once on paper.
- Add a fourth wheel at 90° spacing. Four omni wheels give the same freedom with more grip, and one spare equation.

**Hint:** Plot each wheel's PWM with `Serial.print` while the robot drives the circle. The three speeds are sine waves 120° apart, like three-phase power.

## Quiz

```yaml
- question: In which direction can the floor push an omni wheel?
  options:
    - Only along its rolling direction; it slides freely along its axle
    - In every direction
    - Only along its axle
  answer: 0
  explanation: The rollers turn freely along the axle direction, so only the rolling direction has grip.
- question: Driving straight forward, which wheel stands still?
  options:
    - Wheel 1 at the front
    - Wheel 2
    - None
  answer: 0
  explanation: "Wheel 1 is at 0°: −sin(0) = 0, so it gets no forward speed. Its rolling direction is sideways, so it just slides."
- question: Why does drive() write 2 * PI / 3 and not 120?
  options:
    - The Arduino sin() and cos() take radians
    - It is faster
    - 120 is too big for a float
  answer: 0
  explanation: 120° = 2π/3 rad. sin(120) treats 120 as radians and gives about 0.58 instead of 0.87.
- question: The robot moves sideways at vy = 1 (no vx, no turning). What are the three wheel speeds?
  options:
    - 1, 1, 1
    - 1, −0.5, −0.5
    - 0, −0.87, 0.87
  answer: 1
  explanation: "cos(0) = 1, cos(120°) = cos(240°) = −0.5. The front wheel does twice the work of each rear wheel."
```
