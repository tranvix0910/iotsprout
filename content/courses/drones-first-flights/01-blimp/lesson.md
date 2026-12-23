---
title: "A blimp: buoyancy, trim and a lap of the hall"
slug: 01-blimp
order: 1
summary: "A helium blimp floats by itself. Hold its height by tilting the thrust, steer it by running one motor faster, and fly a square lap of a sports hall on the compass."
durationMinutes: 90
level: intermediate
parts: [esc, mpu6050, vl53l0x, qmc5883l, servo]
goals:
  - Work out how much a helium envelope lifts from its volume, with Archimedes' principle
  - Explain trim, and why an indoor blimp is flown a few grams heavy
  - Hold a height by tilting the thrust, with a moving set point and damping on the climb-rate error
  - Steer by differential thrust and fly compass headings with a cascaded heading and turn-rate loop
  - Explain why a slow, heavy-for-its-push vehicle needs gentle, damped loops
---

Most aircraft hold themselves up by pushing air down hard. A blimp does not: it floats. Its helium bag is lighter than the air it pushes aside, and the difference holds the whole blimp up with no power at all. The motors only move it about. That makes a blimp the gentlest first aircraft there is. When the code goes wrong it drifts instead of crashing. It is also a lesson in patience, because everything happens slowly and a control loop that is too eager makes it worse.

The blimp here is a 1.2 m indoor blimp. Its envelope holds 0.13 m³ of helium. Under it hangs a small gondola with a Nano, a 1S LiPo, an MPU6050, a QMC5883L compass and a VL53L0X laser looking down. Two 1104 brushless motors with 3" props sit on a carbon tube across the gondola, one each side (ESC on D9 left, D10 right). An SG90 servo on D3 tilts the tube: at 90° the props push straight up, at 0° straight forward. The whole blimp weighs 140 g.

Open the **Sandbox** tab. The world is a 30 m sports hall with the lap's corners marked on the floor.

### Buoyancy: why it floats

Archimedes' principle: a body in a fluid is pushed up by the weight of the fluid it displaces. Air at sea level weighs 1.225 kg/m³ and helium 0.169 kg/m³, so every cubic metre of helium lifts

(1.225 − 0.169) kg = 1.056 kg

The 0.13 m³ bag lifts 1.056 × 0.13 = 0.137 kg, which is 137 g, or a force of 0.137 × 9.81 = 1.35 N. The blimp weighs 140 g, so it is **3 g heavy**. Switched off, it sinks very slowly to the floor.

That is on purpose. A blimp that is exactly neutral drifts away when the motors stop, and one that is light rises to the ceiling. Flown a few grams heavy, it stays where it is put and comes down by itself when the battery dies. Setting this balance with small weights is called **trim**.

Lift acts at the centre of the bag, and the gondola hangs 25 cm below it. That makes the blimp a pendulum: tip it, and gravity on the low gondola swings it back upright. Roll and pitch look after themselves, and the code never needs to control them.

### Drag: why it is slow

The air pushes back on anything that moves through it. The drag force is

D = ½ · ρ · C_d · A · v²

with ρ the air's density, C_d about 1 for a blunt body, A the area facing the flow and v the speed. The envelope's side is about 0.5 m², so at 1 m/s the drag is about 0.3 N. Two 1104 motors with 3" props push about 0.08 N at the cruise throttle of 0.45. Thrust equals drag at about 0.75 m/s, a slow walking pace. The drag also grows with the square of the speed, so pushing twice as hard only goes about 40% faster.

Turning is slow too. When the blimp turns, each slice of the long bag moves sideways through the air, and the air pushes back. That damps any turn hard. The motors are only 32 cm apart, so their turning push is small. The result is a blimp that turns at 20–40 °/s and takes a wide curve.

### Height: tilting the thrust

The tube's tilt sends part of the thrust up and part forward. While cruising, about 18° up holds the height. The props then push up with sin(18°) × 0.08 N ≈ 0.025 N, which carries the 3 g of trim and the small loss of lift when the bag flies nose-up. More tilt climbs and less sinks.

The controller is a PID on the height the laser measures, with two details that matter on something this slow:

- **A moving set point.** The target climbs from the floor at 0.2 m/s instead of jumping to 1.5 m. A jump would ask for full tilt, the blimp would build speed, and it would coast half a metre past the target before anything could stop it.
- **D on the climb-rate error, not the climb rate.** The derivative term damps the difference between how fast the set point rises and how fast the blimp rises. Damping the raw climb rate would fight the planned climb all the way up.

The integral learns the exact trim, but only once the blimp is within 15 cm. During the climb it would wind up and cause the same overshoot.

### Steering: differential thrust

Run the right motor faster than the left and the blimp turns left. There is no rudder. The code uses a cascade, the same structure as a drone's angle and rate loops:

1. The compass gives the heading, and `turnTo()` gives the shortest turn to the target heading (positive means turn right).
2. The heading error sets a **wanted turn rate**: 2 °/s per degree of error, at most 40 °/s.
3. The gyro measures the real turn rate (`yawRate`, left positive). The difference, times `RATE_KP`, is how much faster one motor runs than the other.

The inner rate loop is what makes this work. A blimp keeps turning after you stop pushing, so steering on the heading error alone would overshoot every corner.

```blocks
title Blimp heading cascade
row in:io:"leg heading" -> tt:"turnTo()" -> kh:"× 2, max 40 °/s" -> r:io:"wantRate" -> s:sum -> kr:"× RATE_KP" -> mix:"base ± STEER·u" -> esc:"ESCs D9, D10" -> blimp:plant:"blimp"
back blimp -> s "yawRate (gyro)"
back blimp -> tt "heading (compass)"
note tt "heading error"
```

### The lap

The sketch flies four compass legs of 10 s: east (90°), north (0°), west (270°) and south (180°). That makes a left-hand square, because in the sandbox north is −z and east is +x. The last leg runs on until the blimp is back over the start. Then the motors stop and the tube points up, and the slightly heavy blimp sinks gently to the floor.

## Step 1: Check the wiring

The two ESCs, the servo and the three I2C modules are wired already. The servo's signal goes to D3, and the compass, laser and IMU share the I2C bus on A4 (SDA) and A5 (SCL). Click **Check my work** to confirm the wiring.

**Hint:** I2C modules can share two wires because each one has its own address: 0x68 for the MPU6050, 0x0D for the QMC5883L and 0x29 for the VL53L0X.

## Step 2: Read the sketch

Read `loop()` from the top. It updates the attitude and reads the laser when a sample is ready. It works out which leg it is on from the time since take-off, and at the end of the lap it switches the motors off. Find the heading cascade: `err`, then `wantRate`, then `u`, which goes to `escWrite(0, base - STEER * u)` for the left motor and `escWrite(1, base + STEER * u)` for the right.

Run the start project. The blimp flies its legs, but the tube is fixed pointing up. It climbs and climbs, and none of the thrust pushes it forward.

**Hint:** In the Telemetry panel, watch "Position y (height)" keep rising and "Input servo1" stay at about 1472 µs (90°).

## Step 3: Close the height loop

Replace `float up = 90;` with the height PID:

```cpp
float up = constrain(18 + 25 * e + 60 * (step / dt - vz) + 3 * iH, 0, 90);
```

Here 18 is the trim tilt, `25 * e` the P term on the height error, `60 * (step / dt - vz)` the D term on the climb-rate error, and `3 * iH` the integral. Run it. The blimp climbs at 0.2 m/s, levels off at 1.5 m, flies the lap at that height and comes back over the green start circle. The checker wants it within 25 cm of 1.5 m from 14 s on, round all three corners in order and back over the start, and never tilted more than 20°.

```simulator
solution
```

**Hint:** If it overshoots to 2 m, check that the D term uses `step / dt - vz` and not just `-vz`.

### Common mistakes

- **Steering the wrong way.** If `STEER` is −1, every heading error turns the blimp further away, and it circles on the spot.
- **Damping the climb itself.** `- 60 * vz` fights the climb all the way up, then lets the blimp coast past the target.
- **An eager heading loop.** With a high `HEADING_KP` and no rate loop the blimp swings past each heading and snakes down the legs.
- **Forgetting the trim.** A blimp trimmed light floats to the ceiling with the motors off, and the height loop has to fight it all flight.

## Step 4: Going further

- Print `iH` and `up` on the serial monitor during the lap. What tilt does the blimp settle on while cruising, and how much of it does the integral supply?
- Make the legs 8 s and the cruise 0.55. Do the corners still line up?
- Add a breeze in the World tab (wind 0.3 m/s from the east). Which leg suffers most, and why?

**Hint:** A head wind slows the eastward leg, so the blimp turns north before it reaches c1. A real blimp pilot flies the lap on positions from GPS or beacons, not on time.

## Quiz

```yaml
- question: How much does 0.13 m³ of helium lift at sea level?
  options:
    - About 22 g
    - About 137 g
    - About 1.3 kg
  answer: 1
  explanation: (1.225 − 0.169) kg/m³ × 0.13 m³ = 0.137 kg. That is the weight of the air pushed aside minus the weight of the helium.
- question: Why is an indoor blimp trimmed a few grams heavy?
  options:
    - So it stays put and sinks slowly when the motors stop
    - So it flies faster
    - So the compass works
  answer: 0
  explanation: A neutral blimp drifts, and a light one rises to the ceiling. A slightly heavy one settles gently to the floor when nothing pushes it.
- question: Why does the blimp not need roll and pitch control?
  options:
    - The gyro does it
    - The lift acts high up and the gondola hangs below it, so it swings back upright like a pendulum
    - Blimps cannot roll
  answer: 1
  explanation: Weight below the centre of lift makes any tilt create a restoring torque.
- question: What does the inner turn-rate loop add to the heading control?
  options:
    - It stops the blimp from coasting through a turn, because it damps the turn rate itself
    - It reads the compass faster
    - Nothing; the heading loop alone works as well
  answer: 0
  explanation: A blimp keeps turning after the push stops. Controlling the rate makes it slow down before it reaches the new heading.
- question: Why does the height loop damp the climb-rate error instead of the climb rate?
  options:
    - Damping the climb rate would fight the planned climb all the way up, then let the blimp coast past the target
    - It uses less memory
    - The laser cannot measure speed
  answer: 0
  explanation: While the set point rises at 0.2 m/s, the blimp should rise at 0.2 m/s too. Only the difference is an error.
```
