---
title: "Mecanum wheels: drive sideways"
slug: 01-mecanum-strafe
order: 1
summary: Four mecanum wheels let a car slide sideways without turning. Work out each wheel's speed from the motion you want, then drive to a corner.
durationMinutes: 60
level: intermediate
parts: [l298n]
goals:
  - Explain how a wheel with free rollers at 45° pushes along one direction only
  - Write the mecanum inverse kinematics that turn (vx, vy, ω) into four wheel speeds
  - Check the kinematics by hand for driving, strafing, turning and a diagonal
  - Drive a holonomic robot along a path made of straight legs
---

An ordinary car cannot move sideways: to park, it has to drive forward and back while it turns. A **holonomic** robot can move in any direction at any moment, and turn at the same time, independently. Warehouse robots and forklifts use **mecanum wheels** for this: they can slide sideways into a gap between shelves.

The car in the **Sandbox** tab has four mecanum wheels on JGA25 gear motors, driven by two L298N boards: `drv1` for the front wheels and `drv2` for the rear ones. You wire the rear driver, write the kinematics and drive the car to the corner of the L-shaped line: 54 cm forward, then 51 cm to the left, without turning.

### How a mecanum wheel works

A mecanum wheel has no tyre. Its rim carries small free **rollers**, each mounted at 45° to the wheel's axle. The roller touching the floor can spin freely about its own axis, so the floor cannot push the wheel along the roller's rolling direction, across the roller. It can only push along the roller's axis.

So when the motor turns the wheel, the floor's push on it is not straight forward but at 45°: half forward, half sideways. A wheel with its rollers the other way pushes forward and to the other side. The car has two of each, arranged in an **X** seen from above: the front-left and rear-right wheels have their rollers one way, the front-right and rear-left the other way.

- All four wheels forward: the sideways halves cancel in pairs and the car drives forward.
- Front-left and rear-right backward, the other two forward: now the forward halves cancel and the sideways halves add up. The car slides to the side.
- Left side backward, right side forward: it turns on the spot, like a tank.

### The inverse kinematics

**Inverse kinematics** answers "what must each wheel do to get the motion I want?". Write the motion as vx (forward), vy (to the left) and ω (turning left, counter-clockwise from above). For wheels of radius r, with the wheel axles ±l_x from the centre along the car and ±l_y across it, each wheel's speed (rad/s, forward positive) is:

| Wheel       | Speed × r                 |
| ----------- | ------------------------- |
| front-left  | vx − vy − (l_x + l_y) · ω |
| front-right | vx + vy + (l_x + l_y) · ω |
| rear-left   | vx + vy − (l_x + l_y) · ω |
| rear-right  | vx − vy + (l_x + l_y) · ω |

The signs of vy come from the roller directions: a front-left wheel with its rollers in the X pushes to the right when it turns forward, so to go left it must turn backward. The ω column is the same as on any tank: the left side backward, the right side forward. The **forward kinematics** go the other way and give the car's motion from the four wheel speeds: vx = r/4 · (fl + fr + rl + rr), vy = r/4 · (−fl + fr + rl − rr) and ω = r / (4(l_x + l_y)) · (−fl + fr − rl + rr).

Check one case by hand: strafing left at vy = 0.3 m/s with r = 30 mm gives the wheel speeds −10, +10, +10 and −10 rad/s. Put them into vx: (−10 + 10 + 10 − 10) = 0, no forward motion. Into ω: (+10 + 10 − 10 − 10) = 0, no turning. Into vy: 0.03 / 4 × 40 = 0.3 m/s. It works.

In a sketch you drop the constants and write the speeds in PWM units, −255 to 255. Driving at "150 forward" then means each wheel gets 150.

### How far does 150 go?

The JGA25 turns at 280 rpm (29.3 rad/s) at its rated 12 V. The 2S pack gives about 8 V, and PWM 150 is 59% of it, so the wheel turns at about 29.3 × (8 × 0.59 / 12) ≈ 11.5 rad/s, and the car moves at 11.5 × 0.03 ≈ 0.35 m/s. In 1.5 s that is about 0.5 m, a little less while the motors spin up. On the sandbox floor the car goes 0.54 m forward and 0.51 m sideways, because strafing loses a little to the rollers.

The sketch turns one wanted motion into four wheel commands:

```blocks
title Mecanum inverse kinematics
row want:io:"vx, vy, ω" -> ik:"4-wheel mixer (vx ∓ vy ∓ kω)" -> sc:"scale to ±255" -> drv:"drv1 + drv2 (L298N)" -> car:plant:"car on 45° rollers"
back car -> want "position on the L"
```

## Step 1: Wire the rear driver

The front driver `drv1` is wired. Wire the rear driver `drv2` the same way, but to other pins:

| drv2 pin | Board pin | Wheel                  |
| -------- | --------- | ---------------------- |
| ENA      | 10        | rear-left speed (PWM)  |
| IN1      | 12        | rear-left direction    |
| IN2      | 13        | rear-left direction    |
| IN3      | A0        | rear-right direction   |
| IN4      | A1        | rear-right direction   |
| ENB      | 11        | rear-right speed (PWM) |
| 12V      | VIN       | motor supply           |
| GND      | GND       | ground                 |

Four PWM wheels need four PWM pins. The Uno has six (3, 5, 6, 9, 10, 11) and pins 5 and 6 share a timer with `millis()`, so the sketch uses 3, 9, 10 and 11 for speed and puts the direction pins anywhere else, including A0 and A1, which work as digital pins too.

**Hint:** The ENA and ENB jumpers must be off (they are on this board), or the wheel always runs at full speed.

## Step 2: Write drive()

The sketch describes each wheel as a struct with its three pins, and `wheel()` sets one wheel's speed and direction. Now write `drive()` from the table:

```cpp
void drive(int vx, int vy, int w) {
  wheel(FL, vx - vy - w);
  wheel(FR, vx + vy + w);
  wheel(RL, vx + vy - w);
  wheel(RR, vx - vy + w);
}
```

`wheel()` clamps each speed to ±255, so a command like `drive(200, 200, 0)` makes two wheels ask for 400 and get 255: the car still drives a diagonal, a little slower than asked. A careful driver scales all four speeds down together when one is too big, which keeps the direction exact.

**Hint:** Write the four lines one at a time and test each case: all wheels forward first, then strafing. If the car strafes the wrong way, the vy signs are swapped.

## Step 3: Drive to the corner

```cpp
const int SPEED = 150;
const unsigned long LEG_MS = 1500;

void loop() {
  drive(SPEED, 0, 0);   // forward
  delay(LEG_MS);
  drive(0, SPEED, 0);   // strafe left
  delay(LEG_MS);
  drive(0, 0, 0);       // stop
  while (true) {}
}
```

Run it and watch from above (the Top-down 2D view shows it best). The car drives along the line, then slides left along the second leg. Its heading never changes: the arrow on the car keeps pointing the same way the whole time.

When you check your work, the checker runs the sketch for 4.5 seconds and checks that the car stops in the green corner zone, 12 cm across, and stays flat.

```simulator
solution
```

**Hint:** If the car spins at the corner instead of sliding, you put SPEED in the w argument, not vy.

### Common mistakes

- **vy and w mixed up.** The car turns on the spot instead of sliding.
- **Signs of vy swapped.** The car slides right instead of left.
- **Only two wheels driven.** With one driver unwired, two mecanum wheels cannot balance each other's sideways push and the car drifts and turns.
- **Wheels mounted the wrong hand.** If all four rollers point the same way (not an X), strafing turns into turning. Check the Robot tab: the front-left and rear-right wheels are the right-handed ones.
- **Speeds over 255.** A diagonal at full speed asks for 510 on two wheels; scale the four speeds together to keep the direction.

## Step 4: Going further

- Drive a diagonal with `drive(SPEED, SPEED, 0)`: only two wheels turn. Why?
- Drive a circle while always facing the same way: `drive(SPEED * cos(t), SPEED * sin(t), 0)` with t growing over time.
- Turn while you move: add a small w and watch the car spiral.
- Add encoders to all four wheels and compute the forward kinematics on the board, to know where the car is.

**Hint:** Turn on the Path trail overlay to see the exact path; mecanum cars slip a little, especially sideways, so the path is never a perfect copy of the plan.

## Quiz

```yaml
- question: Why can the floor push a mecanum wheel only along one direction?
  options:
    - The rollers spin freely, so the floor cannot push across them; it can only push along the roller's axis
    - The wheel is made of metal
    - The motor only turns one way
  answer: 0
  explanation: A free roller rolls away from any push across it. Only the component along its axis reaches the wheel.
- question: Which wheel speeds make the car strafe left, in the order front-left, front-right, rear-left, rear-right?
  options:
    - "+, +, +, +"
    - "−, +, +, −"
    - "−, +, −, +"
  answer: 1
  explanation: From the table, vy alone gives −vy, +vy, +vy, −vy. The third option turns the car on the spot.
- question: Wheel speeds −10, +10, +10, −10 rad/s with r = 30 mm. What is vx?
  options:
    - 0.3 m/s
    - 0 m/s
    - 0.15 m/s
  answer: 1
  explanation: "vx = r/4 · (fl + fr + rl + rr) = 0.0075 × (−10 + 10 + 10 − 10) = 0. The car does not move forward; it strafes."
- question: Why do the rollers have to form an X seen from above?
  options:
    - For looks
    - So that the sideways pushes of the wheels can cancel (to drive straight) or add up (to strafe), depending on how the wheels turn
    - So that the wheels are lighter
  answer: 1
  explanation: With two left-handed and two right-handed wheels in an X, the sideways halves cancel when all turn forward, and add up when the diagonal pairs turn opposite ways.
```
