---
title: "DC motors, gearing, torque and drivers"
slug: 06-motors-and-gearing
order: 6
summary: Read a DC motor's datasheet, find its torque, power and current at any speed, and see what a gearbox and a motor driver change.
durationMinutes: 55
level: intermediate
parts: []
goals:
  - Use the torque-speed and torque-current lines of a DC motor
  - Find the speed of maximum power and the motor's efficiency
  - Compute the torque and speed after a gearbox
  - Compare the voltage lost in an L298N and a MOSFET driver, and explain PWM
---

The yellow "TT" gear motors on most robot kits are a small brushed DC motor plus a plastic gearbox. To pick a motor, a gear ratio and a driver, you need four numbers from the datasheet: the **no-load speed**, the **stall torque**, the **stall current** and the **no-load current**.

### Two straight lines

A brushed DC motor at a fixed voltage follows two straight lines:

- **Torque vs speed**: from the stall torque at 0 rpm down to zero at the no-load speed.
- **Current vs torque**: from the no-load current at zero torque up to the stall current.

The reason is the **back-EMF**: a spinning motor is also a generator, and its voltage opposes the supply. The faster it spins, the less voltage is left to push current through the windings, and torque is proportional to current.

### Power and efficiency

Mechanical power is P = τ × ω (ω in rad/s). It is zero at stall (no speed) and at no load (no torque), and peaks exactly halfway, at half the no-load speed. Electrical power in is V × I. Small hobby motors are only 20–60% efficient; the rest heats the windings.

### Gearboxes

A gearbox with ratio N (N:1) divides the speed by N and multiplies the torque by N, minus losses: each gear stage loses a few percent, and a plastic multi-stage box is often only 60–80% efficient.

### Drivers and PWM

An Arduino pin gives 20 mA. A motor takes amps. A **motor driver** (an H-bridge) switches the battery onto the motor and can reverse it. The old **L298N** uses bipolar transistors that drop about 2 V together; a MOSFET driver like the **TB6612FNG** or **DRV8833** drops a few tenths of a volt. On a 6 V supply the L298N throws away a third of the voltage.

Speed control uses **PWM**: `analogWrite(pin, 128)` switches the full voltage on and off about 490 times a second, on 50% of the time. The motor's inductance and inertia smooth that into roughly half the voltage.

The power chain from the Arduino pin to the wheel:

```blocks
title Pin, driver, motor, gearbox
row pin:io:"analogWrite duty" -> drv:"H-bridge (L298N drops ~2 V)" -> mot:"DC motor: τ = k·I" -> gb:"gearbox N:1, η" -> wheel:plant:"wheel: ω/N, τ·N·η"
back wheel -> mot "back-EMF at speed"
```

## Step 1: The motor at half speed

The sketch uses a "130" size motor at 6 V: 9000 rpm no-load, 6 mN·m stall, 2 A stall, 0.15 A no-load. At half speed (4500 rpm):

- torque = 6 × (1 − 0.5) = 3.00 mN·m
- ω = 4500 × 2π / 60 = 471 rad/s, so P = 0.003 × 471 = 1.41 W
- current = 0.15 + 1.85 × 0.5 = 1.08 A, electrical power 6.5 W
- efficiency 22%

**Hint:** Convert rpm to rad/s before multiplying by torque. Using rpm directly gives a power about ten times too big.

## Step 2: Why robots need a gearbox

At 9000 rpm a 65 mm wheel would go 30 m/s, and 6 mN·m of torque could not even turn the wheel under the robot's weight. The gearbox trades the speed nobody needs for torque.

**Hint:** Work out what you need at the wheel first (force × radius for torque, speed / circumference for rpm), then pick the ratio that fits the motor's curve.

## Step 3: Add a 48:1 gearbox

Fill in the two gearbox lines:

```cpp
Serial.print(STALL_TORQUE * RATIO * GEAR_EFF, 3);
...
Serial.print(NO_LOAD_RPM / RATIO, 0);
```

The TT motor's 48:1 box, 80% efficient, gives 0.230 N·m at stall and 188 rpm. On a 65 mm wheel that is about 0.64 m/s top speed, and 7 N of force per wheel at stall. That is plenty for a small car.

Then the driver: the L298N's 2 V drop leaves 4 V for the motor, so the top speed falls to 125 rpm. A TB6612 leaves 5.8 V: 181 rpm. The motor model in the sandbox (`packages/world/src/forces/dcMotor.ts`) uses these same lines, and the L298N device model subtracts its drop.

```simulator
solution
```

**Hint:** The gearbox efficiency multiplies the torque, not the speed. Gears do not slow down because of friction; they lose torque to it.

### Common mistakes

- **Running near stall.** At stall the motor draws its full stall current and makes no mechanical power: all of it is heat. Stall for a few seconds can melt a TT motor's windings or trip a driver's protection.
- **A driver too small.** The driver must handle the stall current, not the running current. An L298N handles 2 A per channel.
- **Expecting PWM 128 to give half speed.** The motor has a dead band: below some PWM it does not overcome friction at all.
- **Ignoring the driver's drop.** Budget 2 V for an L298N.

### Exercises

1. At what speed does the 130 motor give 1 W? Solve P = τ(rpm) × ω for both answers.
2. What ratio gives the robot from the dynamics lesson (needs 0.08 N·m per wheel) the highest top speed?
3. Change the supply to 9 V. The no-load speed scales with voltage and the stall torque too. What is the new top speed after the gearbox and the L298N?

## Quiz

```yaml
- question: "At what speed does a DC motor give its maximum mechanical power?"
  options: ["At stall", "At half the no-load speed", "At no-load speed", "At 90% of no-load speed"]
  answer: 1
  explanation: "P = τ ω with τ falling linearly; the product peaks halfway between stall and no load."
- question: "A 30:1 gearbox, 75% efficient, on a motor with 10 mN·m stall. What is the stall torque at the output?"
  options: ["0.3 N·m", "0.225 N·m", "0.0075 N·m", "0.4 N·m"]
  answer: 1
  explanation: "10 mN·m × 30 × 0.75 = 225 mN·m = 0.225 N·m."
- question: "Why does an L298N make a robot slower than a TB6612 on the same battery?"
  options:
    [
      "Its PWM is slower",
      "Its bipolar transistors drop about 2 V",
      "It limits current to 100 mA",
      "It cannot reverse",
    ]
  answer: 1
  explanation: "The L298N's output transistors lose about 2 V together; MOSFET drivers lose a few tenths."
- question: "What does analogWrite(pin, 64) do to a motor through a driver?"
  options:
    [
      "Gives it a steady 1.25 V",
      "Switches the full voltage on about a quarter of the time",
      "Sets 64 rpm",
      "Sets 64 mA",
    ]
  answer: 1
  explanation: "PWM switches the full voltage on and off; 64/255 is about 25% on time."
```
