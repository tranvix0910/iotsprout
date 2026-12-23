---
title: "Theo Jansen walker: one motor, eight legs"
slug: 05-jansen-linkage
order: 5
summary: A single gear motor turns a crank, and Theo Jansen's linkage turns the crank's circle into a walking step for eight legs.
durationMinutes: 50
level: intermediate
parts: [l298n]
goals:
  - Explain how a linkage turns rotation into another motion
  - Find the joints of a closed kinematic chain by intersecting circles
  - Describe the shape of Jansen's foot path and why it walks
  - Drive a DC motor's direction and speed with an L298N
---

The artist Theo Jansen builds walking beach animals, the Strandbeests, out of plastic tubes. They walk on the wind, with no electronics at all. The secret is one linkage: eleven rods per leg, joined by pins, that turn a crank's circle into a foot path with a long flat bottom. In this lesson you drive a crank with one motor and watch eight Jansen legs walk a metre in a few seconds.

Every robot so far needed a sketch that knew where each foot should be. This one does not. The legs need no code at all: the geometry of the rods is the gait.

### Linkages and closed chains

A **linkage** is a set of rigid rods joined by pin joints. The quadruped's legs were **open chains**: body, hip, femur, knee, tibia, each joint driven by its own servo. A Jansen leg is a **closed chain**: rods form loops, and only one joint, the crank, is driven. Once the crank angle is known, every other pin has exactly one place to be.

### Finding the joints: intersecting circles

How do you find where a pin is? Take a pin C joined to the crank pin A by a rod of length j and to the fixed pivot B by a rod of length b. C must be at distance j from A and at distance b from B, so it is on both circles: one of radius j around A, one of radius b around B. Two circles meet in at most two points. The linkage is assembled on one side, so you pick that one.

Solve the leg pin by pin, each from two pins you already know:

| Pin       | From        | Rod lengths (Jansen units) |
| --------- | ----------- | -------------------------- |
| A (crank) | crank angle | m = 15                     |
| C         | A and B     | j = 50, b = 41.5           |
| D         | A and B     | k = 61.9, c = 39.3         |
| E         | B and C     | d = 40.1, e = 55.8         |
| F         | E and D     | f = 39.4, g = 36.7         |
| G (foot)  | F and D     | h = 65.7, i = 49           |

These are Jansen's "holy numbers", found by a computer search for the flattest foot path. The fixed pivot B sits 38 units behind and 7.8 below the crank axle. The walker uses 1 unit = 1 mm.

### The foot path

Turn the crank through a whole circle and the foot G traces a loop shaped like a capital D lying on its flat side. The bottom is nearly straight: about 37 mm long at almost constant height. While the foot is on that flat stroke, it moves at an almost constant speed, so the body glides with no bobbing. Then the foot lifts about 18 mm and comes back.

Each leg is on the ground for part of the cycle. The crank has four pins, at 0° and 180° on the left and 90° and 270° on the right. Each pin drives a pair of legs, one facing forward and one mirrored behind, so the walker has eight legs and there are always feet on the flat stroke. The feet on the ground always surround the crank axle, so the walker is statically stable through the whole cycle. In the sandbox the walker advances about 13 cm per crank turn, more than the 37 mm flat stroke. One foot covers its stroke in less than half a turn, and with eight legs another foot is always on its stroke, so the body keeps moving at stroke speed for the whole turn: about 37 mm ÷ 0.4 ≈ 90 mm. The weight also rests on the lowest feet, which move fastest, and riding on the lowest foot through a whole turn gives 137 mm by hand.

### The L298N motor driver

The crank is turned by a JGA25 gear motor through an L298N **H-bridge**. Four switches around the motor connect each terminal to the battery or to ground. IN1 and IN2 choose which pair conducts, so they set the direction. ENA turns the bridge on and off, and PWM on ENA sets the average voltage, and so the speed.

| IN1  | IN2  | ENA         | Motor           |
| ---- | ---- | ----------- | --------------- |
| HIGH | LOW  | PWM 0 – 255 | forward, speed  |
| LOW  | HIGH | PWM 0 – 255 | backward, speed |
| LOW  | LOW  | any         | stopped         |

One motor drives everything; the linkage does the rest:

```blocks
title One crank, eight legs
row ard:"Arduino: direction + PWM" -> drv:"L298N" -> mot:"gear motor" -> crank:"crank" -> link:"11-rod Jansen linkage" -> foot:plant:"feet on the ground"
note link "geometry is the gait"
```

## Step 1: Check the wiring

The L298N is already wired: ENA to D9 (a PWM pin), IN1 to D8, IN2 to D7, and the L298N's 12V and GND to the board's VIN and GND, so the motor runs from the battery. The sandbox connects the motor to the L298N's channel A for you. The jumper on ENA has been removed so that D9 controls the speed. With the jumper on, ENA is tied to 5 V and the motor always runs at full speed.

What you should see: nothing moves yet. Check your work to confirm the wiring.

**Hint:** If "ENA goes to D9" fails, look for a wire from ENA to another pin. Only the PWM pins (marked ~ on the board) can set a speed.

## Step 2: Set the direction and the speed

In `setup()`, set the direction and turn the motor on:

```cpp
digitalWrite(IN1, HIGH);  // forward
digitalWrite(IN2, LOW);
delay(500);
analogWrite(ENA, 255);    // full speed: the eight legs need the torque
```

The half-second delay lets the walker settle on its feet before the crank starts. `analogWrite(ENA, 255)` gives full voltage. `loop()` stays empty: once the motor turns, the linkage does everything.

Run it and open the **Sandbox** tab. The crank turns about three times a second and the walker strides forward, the feet rising and falling in a wave.

When you check your work, the checker runs the walker for 6 seconds. It must reach the green zone 1 m ahead and never tip more than 15°.

```simulator
solution
```

**Hint:** If the walker goes backward, swap HIGH and LOW on IN1 and IN2. If it does not move at all, check that `analogWrite` uses ENA's pin, D9.

### Common mistakes

- **IN1 and IN2 swapped.** The crank turns the other way and the walker walks backward. A Jansen leg's path is not symmetric, so backward walking also lifts the body unevenly and it may tip.
- **Too little PWM.** At a PWM of 60 the motor gets about a quarter of the voltage, and its torque is not enough to lift eight legs. It stalls.
- **ENA jumper left on.** The speed is always full, whatever `analogWrite` says.
- **Wrong rod lengths.** Change one holy number by 10% and the flat stroke becomes a curve: the body bobs, or the circles stop meeting and the linkage locks.

## Step 3: Going further

- Change the PWM from 255 to 180 and 120. At what value does the walker stall? The motor's torque grows with its voltage; the legs' friction and weight need a minimum.
- Compute the foot path yourself: write a small program that intersects the circles for crank angles 0° to 360° and plots G. Is the flat stroke really flat?
- Add a second motor for the other side. Running the two sides at different speeds steers the walker like a tank.
- Read about the Strandbeests' "stomachs": bottles that store compressed air from the wind, so they keep walking when it drops.

**Hint:** The Telemetry panel shows the L298N's input A as a duty from −1 to 1. Watch it while you change the PWM.

## Quiz

```yaml
- question: How many motors does the Jansen walker need to move eight legs?
  options:
    - Eight, one per leg
    - One, turning a crank; the linkage moves every leg
    - Sixteen, two per leg
  answer: 1
  explanation: A closed linkage has one degree of freedom. Once the crank angle is set, every pin of every leg has exactly one place to be.
- question: How does the solver find a pin joined to two known pins by rods of lengths r and s?
  options:
    - It intersects a circle of radius r around one pin with a circle of radius s around the other, and picks the point on the side the leg is built
    - It averages the two pins
    - It guesses and checks
  answer: 0
  explanation: The pin must be at distance r from one and s from the other. Two circles meet in at most two points; the assembly picks one.
- question: Why does the walker's body glide instead of bobbing?
  options:
    - The motor turns slowly
    - The foot path has a long, nearly flat bottom, so the feet on the ground stay at the same height
    - The legs are light
  answer: 1
  explanation: Jansen's numbers make the bottom of the foot loop almost straight, so the body moves level.
- question: What do IN1 and IN2 do on the L298N?
  options:
    - They set the speed
    - They choose which pair of H-bridge switches conducts, and so the motor's direction
    - They power the motor
  answer: 1
  explanation: HIGH/LOW turns one way and LOW/HIGH the other. The speed comes from PWM on ENA.
```
