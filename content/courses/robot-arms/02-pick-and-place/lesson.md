---
title: "Pick and place with a 5-servo arm"
slug: 02-pick-and-place
order: 2
summary: A 5-servo arm with a parallel gripper picks a 25 mm cube held only by friction and places it in a box, using 3D inverse kinematics and straight-line moves.
durationMinutes: 75
level: intermediate
parts: [servo]
goals:
  - Extend two-link IK to 3D with a base that turns toward the target
  - Keep a gripper pointing down by solving the wrist angle
  - Move the gripper along a straight line by interpolating in Cartesian space
  - Explain why a gripper holds an object, with friction and the squeeze force
---

The arm in this lesson has five servos, like the desktop arms sold in kits: a **base** that turns the whole arm about the vertical (D3), a **shoulder** (D5) and an **elbow** (D6) like the last lesson's arm, a **wrist** (D9) that tips the gripper, and the **gripper** (D10). The gripper's two jaws slide on a rack: as the servo turns, both jaws close toward the middle. A 25 mm red cube waits on the table; a box with low walls is beside it. Your job: put the cube in the box.

Lengths, in millimetres: the shoulder is 70 mm above the table, the upper arm and the forearm are 120 mm each, the wrist link is 30 mm, and the middle of the jaws is 40 mm below the wrist link's end.

### From 2D to 3D: the base angle

The shoulder and elbow move the arm in a vertical plane. The base turns that plane. So solve IK in two parts. Seen from above, the target (x, z) is at an angle atan2(−z, x) from the arm's forward axis (z points to the arm's right, and a positive base angle turns left). Turn the base by that much. The target is now in the arm's plane at a horizontal distance r = √(x² + z²).

Then solve the familiar two-link IK in that plane, for the point (r, h), where h is the height of the **wrist joint** above the shoulder, not the height of the jaws.

### Keeping the gripper vertical

To pick a cube from above, the gripper must point straight down. In the arm's plane, the forearm points at angle θ1 + θ2 from horizontal. The wrist link hangs at −90° to the forearm when its servo is at 90. To point it straight down (−90° from horizontal), the wrist must cancel the forearm's tilt:

wrist servo = 90 − (θ1 + θ2)

Since the gripper points down, the wrist joint is always `WRIST + REACH` = 70 mm above the jaws, which is why the IK targets h = y + 70 − 70 (the shoulder height) for jaws at height y.

### Straight-line moves

If you set the servos straight to the end angles, each servo turns at its own speed and the jaws sweep along a curve. A curve can pass through the cube you are about to pick, or the wall of the box. The fix: split the move into small steps along the straight line between the start and the end, and solve IK for each step. This is **Cartesian interpolation**, the basis of a robot **trajectory**. The sketch steps 5 mm at a time, 40 ms apart, which moves the jaws at 125 mm/s.

### Why the cube does not fall

Nothing glues the cube to the jaws. The jaws squeeze it with a **normal force** N on each side, and friction can then push up on the cube with at most μ·N per jaw, where μ is the friction coefficient between the rubber pads and the cube (about 0.8 here). The cube stays up while the friction can carry its weight:

2·μ·N ≥ m·g

For the 10 g cube, m·g = 0.098 N, so the jaws need N ≥ 0.06 N each. That sounds easy, but N comes from the servo. The gripper's rack turns the SG90's torque into force: the jaws move 100 mm per servo turn, so F = T·2π / 0.1 m. At its full 0.18 N·m the SG90 squeezes with about 11 N. It only pushes that hard if you command it past the point where the jaws touch the cube: the servo pushes in proportion to how far it is from its target. That is why `CLOSED` is 130°, beyond the 117° at which the jaws touch.

The pick-and-place sequence, each move solved by IK:

```blocks
title Pick and place
row above:state:"above cube" -> down:state:"lower" -> grip:state:"close gripper" -> up:state:"lift" -> move:state:"over target" -> drop:state:"lower + open"
row ik:"base angle + planar IK + wrist down"@1 -> srv:"5 servos"@2
edge down -> ik "each step"
```

## Step 1: Wire the gripper servo

The four arm servos are wired. Wire the gripper's signal:

| Servo   | Uno pin |
| ------- | ------- |
| gripper | 10      |

**Hint:** The gripper servo is servo5 on the canvas.

## Step 2: Read the inverse kinematics

The sketch's `solve(x, y, z, out)` does the work for a jaw position. Read it line by line:

```cpp
  float yaw = atan2(-z, x);                  // turn the base toward the point
  float r = sqrt(x * x + z * z);             // distance out from the base axis
  float h = y + WRIST + REACH - SHOULDER_Y;  // wrist joint height above the shoulder
```

Then the two-link IK from lesson 1 with the elbow up, and the four servo angles:

```cpp
  out[0] = 90 + degrees(yaw);
  out[1] = degrees(t1);
  out[2] = 180 + degrees(t2);
  out[3] = 90 - degrees(t1 + t2);            // keep the gripper vertical
```

**Hint:** At rest the jaws are at (120, 70, 0) mm. Plug that into `solve` by hand: yaw = 0, r = 120, h = 70, and you should get 90 for every servo.

## Step 3: Read the straight-line move

`moveTo(x, y, z)` splits the line from the current point (cx, cy, cz) into steps of 5 mm:

```cpp
  float d = sqrt(sq(x - cx) + sq(y - cy) + sq(z - cz));
  int n = max(1, (int)ceil(d / 5));
  for (int i = 1; i <= n; i++) {
    float k = (float)i / n;
    solve(cx + (x - cx) * k, cy + (y - cy) * k, cz + (z - cz) * k, a);
    ...
    delay(40);
  }
```

`k` goes from 1/n to 1, so each step is a point a little further along the line. `gripTo(angle)` sets the gripper and waits 0.5 s for it to close.

**Hint:** Speed is step length over step time: 5 mm / 40 ms = 125 mm/s. Halve the delay to go twice as fast.

## Step 4: Plan the pick and place

The cube's centre is at x 150, z 60 (on the arm's right). The box is at x 150, z −80. Fill in `setup()` with the moves:

```cpp
  moveTo(150, 60, 60);      // above the cube
  moveTo(150, 14.5, 60);    // jaws around its middle
  gripTo(CLOSED);
  Serial.println("gripped");
  moveTo(150, 70, 60);      // lift
  moveTo(150, 70, -80);     // carry
  moveTo(150, 30, -80);     // lower into the box
  gripTo(OPEN);
  Serial.println("placed");
  moveTo(150, 70, -80);
```

Every pick and place in industry looks like this: approach from above, descend, grip, lift straight up, carry high, descend, release, retreat. Going straight up and down keeps the jaws from dragging the object sideways, and carrying high clears everything on the table.

Run it and watch in the Sandbox. Check your work: the grader runs the arm for 14 s and checks the cube ends in the box.

**Hint:** If the cube slips out while the arm lifts, the grip is too weak: check `CLOSED`. If the jaws close above the cube, the descent height is wrong: the cube's middle is 12.5 mm up.

## Step 5: Common mistakes, and going further

**A weak grip.** With `CLOSED = 115` the jaws barely touch the cube. The servo has almost reached its target, so it pushes with almost no force, friction cannot carry the cube's weight, and it stays on the table.

**Gripping too high.** Jaws closed 30 mm up meet above a 25 mm cube: they grab air.

**Jumping instead of interpolating.** Set `n = 1` in `moveTo` and the servos race to the end angles. The path is no longer straight. On this table nothing is in the way, so it still works, but try putting the box behind the cube.

**Exercises:**

- Make the cube heavier: in the world editor set its mass to 0.2 kg. How far past touching do you need to close the jaws now? Compare with 2·μ·N ≥ m·g.
- Stack: put a second cube in the world and place it on top of the first. You need the box's floor height plus one cube.
- Measure the IK error: print the jaw position from the Telemetry for each `moveTo` end point. How far off is it, and why? (Servos settle within a degree, and a degree at 240 mm is 4 mm.)

**Hint:** In the world editor, a movable's friction and mass are its own fields; the jaws' rubber pads have μ = 1.1.

## Quiz

```yaml
- question: How does the base angle come from the target (x, z)?
  options:
    - atan2(−z, x), so the arm's plane points at the target
    - sqrt(x² + z²)
    - It is always 90
  answer: 0
  explanation: The base turns the arm's vertical plane toward the target; then the shoulder and elbow work in that plane at distance √(x² + z²).
- question: Why does the wrist servo get 90 − (θ1 + θ2)?
  options:
    - To cancel the forearm's tilt so the gripper points straight down
    - To make the arm faster
    - Because the wrist is twice as long
  answer: 0
  explanation: The forearm is tilted by θ1 + θ2. The wrist turns the other way by the same amount, so the gripper stays vertical.
- question: Why move in 5 mm steps instead of sending the end angles at once?
  options:
    - The servos cannot take large angles
    - So the jaws follow a straight line and do not sweep through objects
    - To save power
  answer: 1
  explanation: Servos each turn at their own speed, so jumping straight to the end angles makes the tip follow a curve. Many small IK steps keep it on the line.
- question: What holds the cube up between the jaws?
  options:
    - Friction, at most μ·N per jaw, which must carry its weight
    - Magnetism
    - The jaws' shape locks it in
  answer: 0
  explanation: The jaws only squeeze; friction from that squeeze pushes up. If 2·μ·N is less than m·g, the cube slides out.
- question: Why is CLOSED 130 when the jaws touch the cube at 117?
  options:
    - The servo pushes in proportion to how far it is from its target, so aiming past the cube squeezes it
    - 130 is the servo's maximum
    - To leave room for a bigger cube
  answer: 0
  explanation: A servo's controller drives toward its set point. Aimed exactly at the touching angle it pushes with almost nothing; aimed beyond it, it squeezes with up to its stall torque.
```
