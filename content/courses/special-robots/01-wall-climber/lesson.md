---
title: "Wall climber: suction from a ducted fan"
slug: 01-wall-climber
order: 1
summary: A 2WD robot sticks to a wall because a fan pulls the air out from under its skirt. Work out the force, arm an ESC, climb 1 m with a laser rangefinder, and hold on at the top.
durationMinutes: 75
level: advanced
parts: [esc, l298n, vl53l0x]
goals:
  - Explain how a pressure difference across a skirt becomes a force, and estimate it
  - Work out the suction a robot needs from its weight and its tyres' friction
  - Arm a hobby ESC and run a fan at a chosen throttle with Servo.h
  - Measure height with a VL53L0X and hold a position against gravity with a P controller
---

Window-cleaning robots and the inspection robots that crawl over ship hulls and storage tanks have no magnets and no claws. They stay on vertical walls by **suction**: a fan pulls air out of a space sealed by a soft skirt, and the room's air pressure pushes the robot onto the wall.

The robot in the **Sandbox** tab is the 2WD car from the first robot lessons, turned into a climber: two JGA25 gear motors on an L298N, a 120 mm foam skirt under the plate, and a 64 mm ducted fan above it on an ESC. A VL53L0X laser rangefinder on a post at the nose looks back past the tail, which is down the wall while the robot climbs, so it reads the height of the nose above the floor. The robot starts standing on its tail at the foot of a 3 m wall, its wheels on the wall. Your job: make it climb until its nose is 1 m up and stay there.

### Where the force comes from

Air at sea level presses on every surface with about 101 kPa. The fan sucks air out from under the skirt, so the pressure there drops by Δp. Outside, the full air pressure still pushes on the robot's back; inside, a little less pushes on its belly. The difference is a force toward the wall:

F = Δp · A

with A the area the skirt seals. This skirt is 120 mm across: A = π · 0.06² ≈ 0.0113 m². A 64 mm ducted fan at full speed holds about Δp = 1.2 kPa (its static pressure), so

F = 1200 Pa × 0.0113 m² ≈ 13.6 N

That is more than twice the robot's weight, from a fan you can hold in one hand. A **fan law** says the pressure grows with the square of the speed: at half speed, a quarter of the pressure. The simulator follows it, Δp = u² · Δp_max for throttle u, and the air under the skirt takes about 0.15 s to get there.

The skirt does not touch the wall: it rides a couple of millimetres off it, and air leaks in through the gap. The wider the gap, the more the fan has to move just to keep up, and the less pressure is left. In the simulator the force falls linearly to zero at a 10 mm gap.

### What the force must do

Suction alone does not hold the robot up: it presses the wheels onto the wall. Their **friction** holds the weight. With N the force pressing the wheels on and μ the friction coefficient of rubber on the wall, friction can give at most μ·N along the wall. To hold a robot of mass m:

μ · N ≥ m · g

The climber weighs about 0.6 kg, so m·g ≈ 5.9 N. With μ ≈ 0.8, N must be at least 7.4 N. The fan's 13.6 N less what the leaks cost (about 11 N in the sandbox) gives a safety factor of 1.5: enough to hold on and to drive. At 40 % throttle the pressure is 0.4² = 16 % of full, under 2 N of suction: the wheels just spin on the wall.

Suction holds the robot on; the wheels move it:

```blocks
title Wall climber
row esc:"ESC throttle" -> fan:"ducted fan" -> dp:"Δp ∝ speed²" -> f:"F = Δp·A (grip)" -> bot:plant:"robot on the wall"
row tof:"VL53L0X (top edge)"@0 -> ard:"Arduino: climb, stop"@1 -> drv:"L298N + wheels"@2
edge drv -> bot
back bot -> tof "distance to the top"
```

## Step 1: Wire the ESC

The ESC (electronic speed controller) runs the fan's brushless motor. It takes the same signal as a servo: a 1000–2000 µs pulse every 20 ms sets the throttle from 0 to 100 %.

| Wire     | Uno pin | What it does                              |
| -------- | ------- | ----------------------------------------- |
| ESC SIG  | 10      | the throttle pulse                        |
| ESC GND  | GND     | the signal's return                       |
| ESC VBAT | VIN     | battery power for the fan (already wired) |

The L298N (wheels) and the VL53L0X (SDA A4, SCL A5) are already wired.

**Hint:** Any pin works for Servo.h, but D10 keeps the wheels' PWM pins D5 and D6 free: those run on Timer0, which Servo.h does not touch.

## Step 2: Arm the ESC and start the fan

A hobby ESC ignores the throttle after power-up until it has seen **low throttle for about a second**. That is a safety rule: a propeller must never start by surprise because the transmitter's stick was up. So the sketch sends 1000 µs, waits, and only then asks for full throttle:

```cpp
esc.attach(ESC_PIN, 1000, 2000);
esc.writeMicroseconds(1000);
delay(1200);
// Full suction, and give the air under the skirt time to reach full pressure.
esc.writeMicroseconds(2000);
delay(800);
```

The 800 ms wait matters too. The fan needs a moment to spin up and the skirt to fill: drive off at once and the wheels slip before the suction is there.

**Hint:** Watch the ESC on the canvas: its state goes from "disarmed" to "armed" after the low-throttle second. If it stays "disarmed", the first pulses were not low.

## Step 3: Climb, and hold on at the top

```cpp
void loop() {
  int height = tof.readRangeSingleMillimeters();
  bool valid = height < 2000;
  if (valid && height >= TARGET_MM && !atTop) {
    atTop = true;
    Serial.println("top");
  }
  if (atTop) {
    int err = valid ? TARGET_MM - height : 0;
    drive(constrain(HOLD + KP * err, -255, 255));
  } else {
    drive(200);
  }
  delay(20);
}
```

The VL53L0X reports 8190 mm when it has no valid target, under 30 mm or past 2 m, so the sketch only trusts readings under 2000.

Stopping at the top is harder than it looks. A DC gear motor at duty 0 only brakes: its shorted winding resists turning, but it does not lock. On a wall, gravity turns the wheels slowly backward and the robot rolls down. So at the top the motors keep pushing with **HOLD**, the duty that balances the robot's weight. That alone would drift: a little too much and it creeps up, too little and it slides down. The **P term** fixes it: KP · err adds duty when the robot is below the target and takes some away above it. This is a feed-forward (HOLD, what we know it needs) plus feedback (KP · err, correcting what we got wrong), the pattern behind most real controllers.

Run it, then check your work.

**Hint:** If the robot reaches 1 m and then slides back down, the hold duty is missing or too small; if it buzzes up and down around the target, KP is too big.

## Step 4: Common mistakes, and going further

**No arming.** Sending 2000 µs straight away is the most common ESC bug. The fan never starts, the wheels spin on the wall, and nothing on the serial monitor says why.

**Too little suction.** Half-throttle sounds like half the force; the fan law makes it a quarter, and leaks take their share. Always work out μ·N ≥ m·g with the fan you actually run.

**Stopping at the top.** Duty 0 is a brake, not a lock. Robots that must hold still on a slope or a wall use a worm gear (which cannot be back-driven), a brake, or a hold controller like this one.

**Exercises:**

- Find the lowest throttle that still climbs: try 1700, 1600 and 1500 µs. Compare with the fan law: at what fraction of full pressure does μ·N drop below m·g?
- Add a descent: after 3 s at the top, drive down at −120 until the rangefinder reads 200 mm. Why does going down need less power than going up?
- Keep the fan on, but make the hold controller use only KP (no HOLD). How far below the target does the robot settle, and why? (This is the steady-state error of a pure P controller.)

**Hint:** The Telemetry panel shows the throttle (`esc1`) and both wheel inputs. The red stripe on the wall marks 1 m.

## Quiz

```yaml
- question: A 120 mm skirt holds 1.2 kPa. Roughly what force presses the robot onto the wall?
  options:
    - "About 1.4 N"
    - "About 14 N"
    - "About 140 N"
  answer: 1
  explanation: F = Δp·A = 1200 Pa × π·0.06² m² ≈ 13.6 N.
- question: What actually holds the robot's weight on the wall?
  options:
    - The suction, directly
    - The wheels' friction, μ·N, which the suction makes possible by pressing them on
    - The fan's thrust
  answer: 1
  explanation: Suction pushes the robot onto the wall (normal force N). Only friction acts along the wall, and it can give at most μ·N.
- question: The fan runs at half speed. How much pressure does it hold, compared with full speed?
  options:
    - Half
    - A quarter
    - The same
  answer: 1
  explanation: A fan's pressure grows with the square of its speed, so 0.5² = 0.25.
- question: Why does the sketch send 1000 µs for over a second before full throttle?
  options:
    - To calibrate the rangefinder
    - The ESC only arms after it has seen low throttle, so the fan cannot start by surprise
    - To charge the battery
  answer: 1
  explanation: Hobby ESCs ignore the throttle until they see a low signal for about a second after power-up.
- question: Why does the robot need a hold duty at the top instead of duty 0?
  options:
    - Duty 0 brakes the motors but does not lock them, and gravity rolls the robot down
    - Duty 0 turns the fan off
    - The rangefinder needs the motors running
  answer: 0
  explanation: A gear motor with shorted windings resists turning but still turns under a steady load like the robot's weight.
```
