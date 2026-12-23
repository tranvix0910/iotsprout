---
title: "Cable climber: friction wheels on a rope"
slug: 02-cable-climber
order: 2
summary: Two spring-loaded wheels squeeze a vertical cable and drive a robot up it. Work out the grip from the clamp force, the speed from the motors, stop at a limit switch and hold on.
durationMinutes: 50
level: advanced
parts: [l298n, limit-switch]
goals:
  - Work out the most a friction drive can lift from its clamp force and friction coefficient
  - Predict the climbing speed from the motor's no-load speed and the wheel radius
  - Read a limit switch with INPUT_PULLUP and explain active-low logic
  - Explain why a back-drivable gearbox needs a holding duty on a vertical drive
---

Robots that inspect bridge cables, power lines and elevator ropes climb by squeezing the cable between wheels. There is no track or rack to grip: only **friction** between rubber and steel, pressed together by springs.

The robot in the **Sandbox** tab is a small clamp on a cable that hangs from the ceiling: two 30 mm urethane wheels, one on each side of the cable, each turned by an N20 gear motor. Springs squeeze each wheel onto the cable with 20 N. Both motors run on L298N channel A. A limit switch on top touches a stop plate on the cable 1.6 m up. Climb to the stop and stay there.

### How much the clamp can lift

Each wheel presses on the cable with N = 20 N. Friction between the wheel and the cable can be anything up to μ·N (Coulomb's law of friction). Urethane on steel has μ ≈ 0.9. With n = 2 wheels:

F_max = n · μ · N = 2 × 0.9 × 20 N = 36 N

That is the most the clamp can push on the cable before the wheels slip. The robot weighs about 0.25 kg, m·g ≈ 2.5 N, so the clamp has a big margin. A heavier load or a wet cable (lower μ) eats into it; past F_max the wheels spin in place and the robot slides down.

### How fast it climbs

The N20 turns at 300 rpm with no load: ω₀ = 300 × 2π / 60 ≈ 31.4 rad/s. The wheels do not slip, so the robot moves at the rim speed:

v = ω · r ≈ 31.4 × 0.015 ≈ 0.47 m/s

Lifting the robot loads the motors and slows them a little (a DC motor's speed drops linearly with its torque), so the real speed is a bit less, about 0.45 m/s here. The stop is 1.5 m above the start: a little over 3 s.

The climb loop, with friction setting the limit:

```blocks
title Cable climber
row ard:"Arduino" -> drv:"driver" -> mot:"2 N20 motors" -> wheels:"wheels: F ≤ n·μ·N" -> bot:plant:"climber on the cable"
back bot -> ard "limit switch at the top"
```

## Step 1: Wire the limit switch

A limit switch is a push button with a lever. The board here pulls SIG to GND when the lever is pressed.

| Switch pin | Uno pin | What it does                   |
| ---------- | ------- | ------------------------------ |
| VCC        | 5V      | powers the board's LED         |
| GND        | GND     | ground                         |
| SIG        | 2       | LOW while the lever is pressed |

**Hint:** A switch that pulls to GND needs a pull-up so the pin reads HIGH when it is open. INPUT_PULLUP turns on the Uno's internal 20–50 kΩ pull-up.

## Step 2: Read the code

```cpp
const int HOLD = 60;

void drive(int speed) {
  digitalWrite(IN1, speed >= 0 ? HIGH : LOW);
  digitalWrite(IN2, speed >= 0 ? LOW : HIGH);
  analogWrite(ENA, abs(speed));
}
```

`HOLD` is the duty that holds the robot still on the cable. Why is it needed? The N20's gearbox is a spur gearbox: turn the output shaft by hand and the motor turns too (it is **back-drivable**). With the motors off, the robot's weight turns the wheels slowly backward through the gears and the robot creeps down the cable. At duty 60 out of 255, the motors' torque just balances the weight.

**Hint:** You can estimate HOLD. The torque at the wheels to hold the robot is m·g·r = 2.5 N × 0.015 m ≈ 0.037 N·m, shared by two motors. Each N20 stalls at 0.059 N·m at full voltage, so each needs about a third of full torque, and a stalled motor's torque is proportional to its voltage: about 85 of 255. Battery sag and the motor's other losses bring it lower in practice; 60 holds here.

## Step 3: Climb and stop at the top

Fill in `loop()`:

```cpp
void loop() {
  if (digitalRead(LIMIT) == LOW) {
    drive(HOLD);
    Serial.println("top");
    while (true) delay(1000);
  }
  drive(255);
}
```

The switch reads LOW when pressed: **active-low**. That is the usual wiring for switches, because a pull-up is free (it is inside the chip) and a broken wire then reads as "not pressed", which is the safe side for most machines.

Run it, then check your work.

**Hint:** If the robot never moves, check the test: with INPUT_PULLUP the pin is HIGH until the switch is pressed.

## Step 4: Common mistakes, and going further

**Motors off at the top.** It looks right on paper, and the robot slides back down. Any vertical drive needs to hold its load: a worm gear that cannot be back-driven, a brake, or a holding current.

**Inverted switch logic.** Testing for HIGH with a pull-up makes the robot think it is already at the top: it holds at the bottom and never climbs.

**Exercises:**

- Add a second limit switch at the bottom and make the robot go up and down between the two stops.
- Lower the clamp force: what is the smallest N at which the robot still climbs? Work it out from n·μ·N ≥ m·g, then remember the motors must also accelerate the robot at the start.
- Use a slower climb (duty 150). How long does it take? Does the speed follow v = ω·r with ω proportional to the duty?

**Hint:** The Telemetry panel shows the robot's height (Position y) and the motor input `l298n1:A`.

## Quiz

```yaml
- question: Two wheels each press on the cable with 20 N, and μ = 0.9. What is the most the clamp can lift?
  options:
    - "18 N"
    - "36 N"
    - "40 N"
  answer: 1
  explanation: F_max = n·μ·N = 2 × 0.9 × 20 N = 36 N.
- question: An N20 turns at 300 rpm and the wheel's radius is 15 mm. About how fast can the robot climb?
  options:
    - "About 0.05 m/s"
    - "About 0.47 m/s"
    - "About 4.7 m/s"
  answer: 1
  explanation: ω = 300 × 2π/60 ≈ 31.4 rad/s; v = ω·r ≈ 0.47 m/s, a little less under load.
- question: With INPUT_PULLUP and a switch to GND, what does digitalRead return while the switch is pressed?
  options:
    - HIGH
    - LOW
    - It changes randomly
  answer: 1
  explanation: The switch connects the pin to ground, which wins over the weak pull-up.
- question: Why does the robot slide down when the motors are switched off?
  options:
    - The cable stretches
    - The spur gearbox is back-drivable, so the weight turns the wheels backward
    - The clamp springs let go
  answer: 1
  explanation: A spur gearbox can be turned from its output; a worm gear could not.
```
