---
title: "SCARA: an arm in the horizontal plane with a lead-screw Z"
slug: 03-scara
order: 3
summary: A SCARA arm moves a part between two trays with two horizontal joints, a stepper-driven lead screw for height and a wrist that keeps the gripper square.
durationMinutes: 60
level: intermediate
parts: [servo, a4988]
goals:
  - Explain why assembly lines use SCARA arms, and their workspace
  - Solve two-link IK seen from above, and pick the elbow's side
  - Drive a vertical axis with a stepper and a lead screw, from millimetres to steps
  - Keep a tool's orientation fixed while the arm turns
---

A **SCARA** (Selective Compliance Assembly Robot Arm) is the arm on most electronics assembly lines. Its shoulder and elbow turn about vertical axes, so the arm swings in a horizontal plane like your own arm on a desk, and a separate vertical axis lifts and lowers the tool. The two kinds of motion are independent: the arm sets where the tool is seen from above, the Z axis sets its height. That makes it fast, stiff downward (good for pressing parts into place), and easy to program.

The arm here: a shoulder servo (D3) and an elbow servo (D5), links of 120 mm and 100 mm, a NEMA 17 stepper on an A4988 driver (STEP D2, DIR D4) turning a T8 lead screw, a wrist servo (D9) that turns the gripper about the vertical, and the parallel gripper from the last lesson (D6). A 20 mm part waits on the left tray; put it on the right one.

### Seen from above: the same IK

Look down on the arm. x points forward, y to the left (counter-clockwise is positive). The two links are a two-link planar arm, exactly as in lesson 1, only lying flat. So the same law of cosines gives the elbow angle, and atan2 the shoulder angle:

cos θ2 = (x² + y² − L1² − L2²) / (2·L1·L2)
θ1 = atan2(y, x) − atan2(L2·sin θ2, L1 + L2·cos θ2)

Here θ2 = −acos(…): the elbow bends to the right. Both servos read 90 with the arm straight along x, so each gets 90 + θ.

The **workspace** of a SCARA is a ring seen from above: points between |L1 − L2| = 20 mm and L1 + L2 = 220 mm from the shoulder, at any height the Z axis reaches.

### The lead screw: millimetres to steps

A **lead screw** turns rotation into straight motion: one turn of the screw moves the nut along it by the screw's **lead**. A T8 screw has a lead of 8 mm. The NEMA 17 makes 200 full steps per turn, so:

steps per mm = 200 / 8 = 25, or 0.04 mm per step

That is fine resolution, and the screw holds its position with the motor off: the nut cannot turn the screw back. The price is speed: at 1 ms per step, Z moves 40 mm/s.

### Keeping the gripper square

The gripper hangs from the end of the forearm, so it turns with both links: its heading seen from above is θ1 + θ2. A part on the tray has its faces along x and y; the jaws must close on two faces, not on corners. The wrist servo turns the gripper back by the same amount:

wrist = 90 − (θ1 + θ2)

so the jaws always close across the world's x axis, whatever the arm angles. Industrial SCARAs call this fourth axis "θ" or "R".

```blocks
title Arm from above, Z on its own
row xy:io:"target x, y" -> ik:"IK θ1, θ2, wrist" -> sv:"3 servos" -> arm:plant:"SCARA arm"
row h:io:"jaw height h"@0 -> st:"steps (80−h)·25" -> drv:"A4988 + T8 screw"
edge drv -> arm "height"
note ik "wrist = 90−θ1−θ2"
```

## Step 1: Wire the Z driver

The A4988 has its power and its motor connected. Wire its control pins:

| A4988 pin | Uno pin | What it does                      |
| --------- | ------- | --------------------------------- |
| STEP      | 2       | one step on each rising edge      |
| DIR       | 4       | HIGH steps one way, LOW the other |

SLP and RST are tied together on the board, which keeps the driver awake. Here, positive (DIR HIGH) steps lower the gripper.

**Hint:** If the arm swings but the gripper never goes down, DIR or STEP is not wired.

## Step 2: Read the Z code

```cpp
void jawsAt(float h) {
  long target = lround((JAW_TOP - h) * 25);
  digitalWrite(Z_DIR, target > z ? HIGH : LOW);
  while (z != target) {
    digitalWrite(Z_STEP, HIGH);
    delayMicroseconds(2);
    digitalWrite(Z_STEP, LOW);
    z += target > z ? 1 : -1;
    delay(1);
  }
}
```

The jaws are at 80 mm with Z at 0 steps (`JAW_TOP`). To put them at h mm, the screw must lower them by 80 − h mm: that many millimetres times 25 steps. `z` counts the steps sent so far, so the sketch always knows where Z is without a sensor. That is **open-loop** control: it works as long as the motor never misses a step.

**Hint:** The A4988 needs its STEP pulse to be at least 1 µs long; 2 µs is safe.

## Step 3: Write the SCARA inverse kinematics

Fill in `reach(x, y)`:

```cpp
  float t2 = -acos(constrain(c2, -1, 1));
  float t1 = atan2(y, x) - atan2(L2 * sin(t2), L1 + L2 * cos(t2));
  shoulder.write(90 + degrees(t1));
  elbow.write(90 + degrees(t2));
  twist.write(90 - degrees(t1 + t2));
```

`constrain` keeps `acos` inside its domain; a point slightly out of reach then gets the straight arm pointing at it. The sketch moves over the left tray (160, 80), lowers the jaws around the part's middle (30 mm up: the tray is 20 mm high and the part 20 mm), grips, lifts, swings to (160, −80) and lets go.

Run it, then check your work.

**Hint:** If the arm reaches the right tray first, the sign of y is flipped: y is positive to the left, as in a counter-clockwise turn seen from above.

## Step 4: Common mistakes, and going further

**Mirror-image y.** With atan2(−y, x) the arm goes to the right tray first and grips nothing. Frames are the most common bug in robot code. Write down where x and y point before you write any trigonometry.

**Wrong steps per millimetre.** A belt axis moves 40 mm per turn (5 steps per mm), a lead screw 8 mm. With 5 instead of 25 the gripper drops only a fifth of the way.

**Missed steps.** Ask Z for more steps than its travel and the motor stalls against the end: it loses steps, and from then on `z` is wrong. Real machines **home** at power-up: they step toward a limit switch until it clicks and call that 0.

**Exercises:**

- Remove the wrist line (leave the twist servo at 90). Over the left tray, the arm's links point at about 40°: watch the jaws close diagonally on the part.
- Move three parts. Put two more in the world on the left tray and stack them on the right one: each one 20 mm higher.
- Speed Z up: use `delayMicroseconds(400)` instead of `delay(1)`. At what speed does the NEMA 17 start missing steps with this load? (The stepper model loses steps when the rotor falls two full steps behind the field.)

**Hint:** The Telemetry shows `drvZ`, the step count the driver has made. Compare it with your `z`.

## Quiz

```yaml
- question: What makes a SCARA different from the 5-servo arm?
  options:
    - Its arm joints turn about vertical axes, and a separate axis sets the height
    - It has no gripper
    - It can only move in a straight line
  answer: 0
  explanation: The arm sweeps in a horizontal plane and the Z axis moves up and down, so position seen from above and height are independent.
- question: A T8 lead screw (8 mm per turn) on a 200-step motor moves how far per step?
  options:
    - "0.2 mm"
    - "0.04 mm"
    - "8 mm"
  answer: 1
  explanation: 8 mm / 200 steps = 0.04 mm per step, so 25 steps per millimetre.
- question: Why does the wrist turn by −(θ1 + θ2)?
  options:
    - The gripper turns with both links; the wrist undoes that so the jaws close on the part's faces
    - To lift the gripper
    - To balance the arm
  answer: 0
  explanation: Seen from above the gripper's heading is the sum of the joint angles. Turning the wrist back by that sum keeps it fixed in the world.
- question: The sketch counts steps in z instead of reading a sensor. When does that go wrong?
  options:
    - When the motor misses steps, for example pushing against an end stop
    - Never
    - When the arm turns
  answer: 0
  explanation: Open-loop step counting assumes every step happened. A stalled motor loses steps silently, which is why machines home against a switch.
```
