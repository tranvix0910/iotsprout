---
title: "Delta robot: parallel kinematics"
slug: 05-delta-robot
order: 5
summary: Three servos and three closed chains move a delta robot's effector around a 30 mm circle, using one inverse-kinematics equation solved three times.
durationMinutes: 60
level: advanced
parts: [servo]
goals:
  - Tell a parallel robot from a serial arm and say what each is good at
  - Solve the delta robot's inverse kinematics for one arm with the law of cosines
  - Rotate a target into each arm's own frame, 120° apart
  - Explain why a wrong branch or a missing offset distorts the whole path
---

The arms in lessons 1 to 4 are **serial** robots: one joint after another, each carrying the next. A **delta robot** is a **parallel** robot. Three arms hang from a fixed frame, and all three hold the same small plate, the **effector**. Each arm's servo sits on the frame, so nothing heavy moves: the effector can be very fast. Pick-and-place machines that sort chocolates at several picks per second are deltas.

The price is in the maths. In a serial arm you can find where the tip is by adding up the joints (forward kinematics) and the reverse is the hard part. For a delta it is the other way round. Given the effector's position, each arm's angle follows from one short equation, but given the three angles, finding the position means solving three equations together. Luckily the sketch only needs the easy direction: **inverse kinematics** (IK).

The robot here hangs 340 mm above the floor. Three MG996R servos on D3, D5 and D6 swing upper arms 80 mm long; a 180 mm rod with a ball joint at each end links each arm to the effector. A laser on the effector points straight down, so the dot on the floor shows the path.

### One arm, in its own frame

Look at one arm from the side. Its servo hinge is BASE = 70 mm from the frame's centre, and the rod meets the effector EFF = 30 mm from the effector's centre. Put the effector at (x, y, z). For an arm pointing along the angle φ around the vertical axis, turn the target into that arm's frame:

u = x·cos φ − z·sin φ + EFF − BASE (outward from the hinge)
w = x·sin φ + z·cos φ (along the hinge axis)
h = HEIGHT − y (down from the hinge)

Adding EFF and subtracting BASE moves the problem to the hinge: the rod's lower end is at (u, h, w) from it.

### The equation

The arm turns by θ, down from level. Its elbow is then at UPPER·(cos θ, sin θ) in the arm's plane. The rod is LOWER long, so the elbow must be LOWER from the rod's lower end:

(u − UPPER·cos θ)² + (h − UPPER·sin θ)² + w² = LOWER²

Multiply it out and collect the terms with θ:

A·cos θ + B·sin θ = C, with A = 2·UPPER·u, B = 2·UPPER·h, C = UPPER² + u² + h² + w² − LOWER²

A sum A·cos θ + B·sin θ is one cosine: R·cos(θ − α), with R = √(A² + B²) and α = atan2(B, A). So

θ = α − acos(C / R)

There are two answers, α ± acos(C/R): the elbow out or the elbow in. A delta always uses the elbow-out one. If |C / R| > 1 there is no answer at all: the point is out of reach.

## Step 1: Wire the third arm

Arms 1 and 2 are wired. Connect servo 3's **PWM** to **D6**, its V+ to 5V and GND to GND.

In a real build, three MG996R servos can draw over 2 A together when they start. Give them their own 5–6 V supply and join its ground to the Uno's.

**Hint:** Press "Check my work": this step only checks the signal wires of arms 1 and 3.

## Step 2: Read the sketch

`moveTo(x, y, z)` solves each arm at its own angle, 0°, 120° and 240°:

```cpp
void moveTo(float x, float y, float z) {
  for (int i = 0; i < 3; i++)
    arm[i].write(90 + degrees(armAngle(i * 2 * PI / 3, x, y, z)));
}
```

`write(90)` is the arm level, and a higher angle swings it down, so the servo angle is 90 plus θ. `setup()` moves to (30, 170, 0), then around the circle in 10° steps, 60 ms apart, at a height y of 170 mm above the floor.

The start project's `armAngle` returns 0 for every point, so all three arms stay level and the laser dot does not move.

**Hint:** Open the **Sandbox** tab and look from the side: the three rods make a cone down to the effector.

## Step 3: Solve the arm angle

Fill in the end of `armAngle`, after u, w and h:

```cpp
float A = 2 * UPPER * u, B = 2 * UPPER * h;
float C = UPPER * UPPER + u * u + h * h + w * w - LOWER * LOWER;
float R = sqrt(A * A + B * B);
return atan2(B, A) - acos(constrain(C / R, -1, 1));  // the elbow-out branch
```

`constrain` keeps `acos` from returning NaN when a point is just out of reach; the arm then points as close as it can.

Check one point by hand. At the start, (30, 170, 0), arm 1 (φ = 0) has u = 30 + 30 − 70 = −10, w = 0, h = 340 − 170 = 170. Then A = −1600, B = 27 200, C = 6400 + 100 + 28 900 − 32 400 = 3000, R ≈ 27 247, α = atan2(27 200, −1600) ≈ 93.4°, acos(3000 / 27 247) ≈ 83.7°, so θ ≈ 9.7°: the arm points about 10° below level, servo angle 100.

```simulator
solution
```

When you check your work, the grader follows the laser dot on the floor. At least 80% of it must lie within 4 mm of the 30 mm circle, and it must cover the whole circle.

**Hint:** If the dot draws a smaller, squashed circle, check `+ EFF - BASE` in u: without the effector offset every arm aims 30 mm too far out.

### Common mistakes

- **Forgetting the effector offset.** Without `+ EFF`, each arm solves for a point 30 mm further out than the real joint. The arms fight each other through the rods and the effector ends up far from the circle.
- **Not rotating into each arm's frame.** Using φ = 0 for all three arms gives them the same angle: the effector can only move straight up and down.
- **The wrong branch.** `atan2(B, A) + acos(...)` folds the elbows inward. That pose exists on paper, but the arms would hit the frame.
- **Degrees and radians.** `armAngle` returns radians; `write()` wants degrees, hence `degrees()`.

### Exercises

1. Work out θ for arm 2 (φ = 120°) at the start point (30, 170, 0). Why is it not the same as arm 1's?
2. Draw a square of side 40 mm instead of the circle, with straight lines in 2 mm steps.
3. Lower the circle to y = 120 mm. Does every point still have an answer, or does `constrain` start to clip?

## Step 4: Going further

- **Forward kinematics.** Given the three servo angles, the effector is where three spheres meet: each of radius LOWER around an elbow (moved in by EFF). Intersecting three spheres is a classic exercise in solving equations together.
- **Workspace.** Sweep x and z over a grid and print where `C / R` leaves −1…1. The reachable region is a rounded cone, wider at the bottom.
- **Speed.** Real deltas plan the path so the effector accelerates smoothly. Try a cosine speed profile instead of equal 10° steps.

**Hint:** For the sphere intersection, subtract the sphere equations pairwise: that removes the squares and leaves two plane equations.

## Quiz

```yaml
- question: What makes a delta robot a parallel robot?
  options:
    - Three arms from a fixed frame all hold the same effector, so the motors do not move
    - It has three servos in a row, each carrying the next
    - It moves only in parallel lines
  answer: 0
  explanation: Each arm is a separate chain from the frame to the effector. The chains work side by side, in parallel, and the heavy motors stay on the frame.
- question: Why is inverse kinematics the easy direction for a delta?
  options:
    - Each arm's angle depends only on the effector position, one short equation per arm
    - The servos measure the effector's position
    - It has no gravity
  answer: 0
  explanation: Given the position, each arm is solved on its own. Forward kinematics needs all three equations at once.
- question: In A·cos θ + B·sin θ = C, what does |C / R| > 1 mean, with R = √(A² + B²)?
  options:
    - The point is out of reach for that arm
    - The arm is level
    - Both branches give the same angle
  answer: 0
  explanation: "A cosine cannot exceed 1, so no angle θ solves the equation: the rod is too short or too long for that point."
- question: Why does the target get rotated by φ = 0°, 120° and 240°?
  options:
    - Each arm points a different way around the frame, so it needs the target in its own frame
    - To make the circle round
    - The servos only turn one way
  answer: 0
  explanation: The same equation works for every arm once the target is expressed along and across that arm's hinge.
```
