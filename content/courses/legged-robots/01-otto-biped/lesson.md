---
title: "Otto biped: walking with a gait table"
slug: 01-otto-biped
order: 1
summary: A four-servo biped rocks from foot to foot and swings its legs forward, driven by a table of servo angles.
durationMinutes: 50
level: beginner
parts: [servo]
goals:
  - Explain how a hobby servo holds an angle and what a chain of servo joints is
  - Describe a walking gait as a table of joint angles over one step cycle
  - Explain static stability with the centre of mass and the support area
  - Step smoothly through a gait table with linear interpolation in a sketch
---

Otto is a small open-source biped: a head that holds the board, two legs and two flat feet. It has only four servos, yet it walks. In this lesson you wire its ankles, make it stand, and then write the **gait table** that makes it walk at least 15 cm forward in the 3D sandbox.

The robot and the floor are already built. Open the **Sandbox** tab to see Otto in 3D. In the **Circuit** tab the two hip servos are wired; you will wire the ankles and write the sketch.

### How a hobby servo holds an angle

A hobby servo such as the SG90 is a small DC motor, a gearbox and a potentiometer on the output shaft, with a control chip. Every 20 ms the board sends a pulse. Its length is the angle you ask for: about 544 µs is 0°, 1472 µs is 90° and 2400 µs is 180° (the numbers `Servo.h` uses). The chip compares the potentiometer with the pulse and drives the motor until they match. If something pushes the shaft away, the motor pushes back. This is called a **position servo**.

The servo has limits. An SG90 turns about 60° in 0.1 s and gives about 0.18 N·m of torque at stall. Ask for an angle it cannot reach in time, or a load it cannot hold, and it lags behind. The sandbox models both limits.

### A chain of servo joints

Each of Otto's legs is a short **kinematic chain**: body, hip servo, leg, ankle servo, foot. A **joint** connects two rigid parts and lets them turn about one axis. Otto's hips turn the legs about the vertical (the foot swings forward and back). Its ankles turn the feet about the forward axis (the foot rolls onto its inner or outer edge). Turning a joint near the body moves everything after it in the chain.

| Servo  | Board pin | Joint       | Angle above 90 means                  |
| ------ | --------- | ----------- | ------------------------------------- |
| servo1 | D2        | left hip    | the left leg's toe turns to the left  |
| servo2 | D3        | right hip   | the right leg's toe turns to the left |
| servo3 | D4        | left ankle  | the foot rolls, tilting body left     |
| servo4 | D5        | right ankle | the foot rolls, tilting body left     |

The servos are mounted so that the same angle turns both legs the same way: both toes left, or both feet tilting the body left. That keeps the gait table simple.

### Static stability

A robot standing still does not fall when its **centre of mass** (the point where its weight acts) is above its **support area**, the shape you get by stretching a rubber band around every part of the feet touching the ground. Move the centre of mass outside that area and gravity turns the robot over its edge.

Otto's two feet make a wide support area. To lift one foot, it first has to move its centre of mass over the other foot. That is what the ankles do: they roll both feet so the body leans sideways, the weight goes onto one foot, and the other foot comes off the ground. A gait that keeps the centre of mass over the support area at every moment is **statically stable**: you could freeze it at any instant and it would not fall.

Otto walks by stepping through a table of poses:

```blocks
title Gait table walking
row tbl:store:"gait table (poses)" -> pose:"pose i: hip + ankle angles" -> srv:"4 SG90 servos" -> otto:plant:"Otto on the floor"
back pose -> tbl "next row after the delay"
note otto "CoM stays over the standing foot"
```

## Step 1: Wire the ankle servos

The hips are wired already. Wire the ankles the same way:

| Servo pin  | Board pin |
| ---------- | --------- |
| servo3 PWM | D4        |
| servo3 V+  | 5V        |
| servo3 GND | GND       |
| servo4 PWM | D5        |
| servo4 V+  | 5V        |
| servo4 GND | GND       |

The PWM wire carries the 20 ms pulses. V+ and GND power the motor. On a real Otto, four SG90 servos can draw over 1 A together when they all move, more than a USB port gives. Real builds use four AA cells; the sandbox powers them for you.

What you should see: nothing moves yet. Check your work to confirm the wiring.

**Hint:** Follow the green PWM wires. If "The left ankle servo's signal goes to D4" fails, look for servo3's PWM pin on another board pin.

## Step 2: Attach the servos and stand straight

`Servo.h` makes the pulses for you. Make four `Servo` objects, attach each one to its pin, and send all of them to 90°, the straight standing pose:

```cpp
#include <Servo.h>

Servo hipL, hipR, ankleL, ankleR;

void pose(float a, float b, float c, float d) {
  hipL.write(a);
  hipR.write(b);
  ankleL.write(c);
  ankleR.write(d);
}

void setup() {
  Serial.begin(115200);
  hipL.attach(2);
  hipR.attach(3);
  ankleL.attach(4);
  ankleR.attach(5);
  pose(90, 90, 90, 90);  // stand straight
  delay(1000);
  Serial.println("walking");
}
```

`write()` takes degrees. `pose()` sets all four joints in one call, which keeps the gait code short. The one-second `delay` lets the robot settle on the floor before it starts walking.

Press **Run** and open the Sandbox tab. Otto drops onto its feet and stands still.

**Hint:** If one foot is tilted while the others are straight, that servo is not attached or is attached to the wrong pin. Compare each `attach()` with the table in step 1.

## Step 3: Write the gait table

A **gait** is the pattern of joint movements that repeats with every step. Otto's walking gait is two waves, a quarter cycle apart:

- The ankles rock the body from foot to foot: ankle = 90 + 20·sin(2πt).
- The hips swing both legs: hip = 90 + 25·cos(2πt).

Here t runs from 0 to 1 over one step cycle. The quarter-cycle shift matters. When the body has rocked fully onto one foot (the sine at its peak), the hips are in the middle of their swing (the cosine passes 90), so the unloaded foot moves forward through the air while the loaded foot pushes the body forward.

Sampling both waves at eight moments of the cycle gives the table, one row per moment and one column per servo:

```cpp
// One step cycle in 8 rows: left hip, right hip, left ankle, right ankle (degrees).
const int STEPS = 8;
const int WALK[STEPS][4] = {
  {115, 115, 90, 90},
  {108, 108, 104, 104},
  {90, 90, 110, 110},
  {72, 72, 104, 104},
  {65, 65, 90, 90},
  {72, 72, 76, 76},
  {90, 90, 70, 70},
  {108, 108, 76, 76},
};
const unsigned long CYCLE_MS = 1000;  // one full step cycle
```

Check row 0: t = 0, cos(0) = 1 so the hips are at 90 + 25 = 115, and sin(0) = 0 so the ankles are at 90. Row 2 is a quarter cycle: the hips are back at 90 and the ankles at 110, rocked fully to one side.

Both hips get the same number, and both ankles get the same number. Turning both legs about their hips the same way twists the robot: the loaded foot stays planted by friction, so the body turns over it while the lifted foot swings ahead. Half a cycle later the other foot is loaded and the hips swing back, so the twists cancel and what is left is a step forward.

**Hint:** Compute one row yourself with a calculator: row 1 is t = 1/8, so 2πt = 45°, cos 45° ≈ 0.71 and sin 45° ≈ 0.71. That gives 90 + 25 × 0.71 ≈ 108 and 90 + 20 × 0.71 ≈ 104.

## Step 4: Step through the table smoothly

If you jumped from row to row every 125 ms, the servos would snap to each new pose at full speed and the robot would shake. Instead, work out where you are in the cycle as a fractional row number, and move in a straight line between the row before and the row after. This is **linear interpolation**:

```cpp
void loop() {
  // Where we are in the cycle, as a row number with a fraction: move smoothly between rows.
  float u = (millis() % CYCLE_MS) * (float)STEPS / CYCLE_MS;
  int i = (int)u;
  float f = u - i;
  const int *a = WALK[i];
  const int *b = WALK[(i + 1) % STEPS];
  pose(a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]),
       a[2] + f * (b[2] - a[2]), a[3] + f * (b[3] - a[3]));
  delay(10);
}
```

Walk through it. `millis() % CYCLE_MS` is the time inside the current cycle, 0 to 999 ms. Multiplying by `STEPS / CYCLE_MS` turns that into 0 to 7.99. The whole part `i` is the row you are leaving, the fraction `f` is how far you are toward the next row. `(i + 1) % STEPS` wraps from row 7 back to row 0, so the cycle never stops. The 10 ms delay sends 100 updates a second, which is more than enough for a servo that only reads a new pulse every 20 ms.

Run it. Otto rocks from foot to foot and shuffles forward about 2 to 3 cm with every step.

When you check your work, the checker walks Otto for 14 seconds. It checks that Otto reaches the green zone 15 cm ahead, and that it never tilts more than 35° (it rocks about 20° on purpose).

```simulator
solution
```

**Hint:** If Otto rocks but does not move forward, compare your hip and ankle columns: the hips must be at 90 when the ankles are at their extremes (rows 2 and 6), and the other way round (rows 0 and 4).

### Common mistakes

- **Only the ankles move.** Otto rocks from side to side forever but never steps. The hips must swing.
- **Hips and ankles in phase.** If both use the same wave (both sine), each foot is pushed forward while it carries the weight, and Otto shuffles on the spot.
- **Bigger is not faster.** Push the ankles past about 30° and Otto falls over its own foot edge: its centre of mass leaves the support area.
- **No interpolation.** Writing a whole row at once and then waiting makes the servos snap and the feet slide.

## Step 5: Going further

- Turn on the **Path trail** overlay in the Sandbox tab and measure how far one cycle takes Otto. Change `CYCLE_MS` to 800 or 1500. Does a faster cycle walk faster, or do the feet start to slip?
- Make Otto walk backward: swap the sign of the hip wave (use 90 − 25·cos instead of 90 + 25·cos).
- Make Otto turn: give the two hips different amplitudes, for example 25° on the left and 10° on the right.
- Otto's real firmware uses an **oscillator** for each servo (amplitude, offset, phase and period) instead of a table. Write one `oscillate(amplitude, offset, phase)` function and compute the angles directly. A table and an oscillator are two ways of writing the same gait.

**Hint:** Change one number at a time and watch the run. The Telemetry panel's pitch and roll show how far the body leans.

## Quiz

```yaml
- question: What does the length of a servo's control pulse set?
  options:
    - The speed of the motor
    - The angle the servo turns to and holds
    - The torque of the servo
  answer: 1
  explanation: The servo's chip compares the pulse length (about 544 to 2400 µs) with the potentiometer on its shaft and drives the motor until the angle matches.
- question: When is a standing robot statically stable?
  options:
    - When its centre of mass is above the area surrounded by its feet on the ground
    - When all its servos are at 90°
    - When it moves slowly
  answer: 0
  explanation: Gravity acts at the centre of mass. If that point is above the support area, the ground pushes back and the robot cannot tip.
- question: Why do Otto's hips move a quarter cycle ahead of its ankles?
  options:
    - So the robot rocks faster
    - So each foot swings forward while it is lifted, not while it carries the weight
    - Because the servos are slow
  answer: 1
  explanation: The ankles lift one foot at the peak of their wave. A quarter cycle shift puts the hips in the middle of their swing at that moment, so the lifted foot moves forward.
- question: A gait table has 8 rows and a 1000 ms cycle. At 300 ms, which rows does the sketch interpolate between, and how far?
  options:
    - Rows 2 and 3, 40% of the way
    - Rows 3 and 4, 0% of the way
    - Rows 2 and 3, 30% of the way
  answer: 0
  explanation: "300 × 8 / 1000 = 2.4: row 2, with a fraction of 0.4 toward row 3."
```
