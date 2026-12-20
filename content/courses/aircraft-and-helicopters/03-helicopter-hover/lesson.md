---
title: "Helicopter: collective, cyclic and the tail rotor"
slug: 03-helicopter-hover
order: 3
summary: "How one big rotor lifts and steers a helicopter, why it needs a tail rotor, CCPM swashplate mixing, and a sketch that spools up a 450 heli, hovers at 1 m holding its heading and lands."
durationMinutes: 90
level: advanced
parts: [esc, servo, mpu6050, vl53l0x]
goals:
  - Explain collective pitch, cyclic pitch and the swashplate
  - Work out a rotor's thrust from blade element momentum theory
  - Explain why a single main rotor twists the body and how the tail rotor cancels it
  - Mix collective, roll and pitch onto three servos in 120° CCPM
  - Hold a heading with a tail-rotor PI loop on the yaw gyro
---

A quadcopter changes its motors' speeds to fly. A helicopter keeps one big rotor turning at a steady speed and changes the **pitch of its blades** instead. That reacts much faster than speeding a heavy rotor up and down, and it is why a helicopter can carry so much on one rotor.

The heli is a 450-size collective-pitch helicopter. A 3500 KV motor on ESC D9 turns the main rotor (two 325 mm blades, radius 0.36 m) through 150:13 gears, and a torque tube turns the tail rotor 4.5 times faster. Three SG90s move the swashplate (front-left D3, front-right D5, back D6). A fourth (D10) sets the tail blades' pitch. An MPU6050 and a downward VL53L0X sit on I2C. It weighs about 0.85 kg.

### Collective and cyclic

Under the rotor head sits the **swashplate**: a ring the servos push up and down, and tilt. Links from the swashplate twist each blade.

- **Collective**: raise the whole swashplate and every blade's pitch goes up together. More thrust, the heli climbs.
- **Cyclic**: tilt the swashplate and each blade's pitch rises and falls once per turn. The rotor disc tilts, and the thrust tilts with it. Tilt it forward and the heli flies forward.

### Rotor thrust

The sim uses **blade element momentum theory** (Leishman, _Principles of Helicopter Aerodynamics_, chapter 3). For blades with no twist at collective θ₀:

C_T = (σ · a / 2) · (θ₀/3 − λ/2)

where σ is the solidity (blade area over disc area, N·c/(π·R) = 0.062 here), a ≈ 5.7 is the blade's lift slope, and λ is the inflow (how fast air goes down through the disc, over the tip speed). In a hover λ = √(C_T / 2), so the two are solved together. The thrust is T = C_T · ρ · π R² · (ΩR)².

At 2300 rpm the tip moves at 87 m/s. About 4.5° of collective then lifts the heli's 8.3 N weight. Climbing makes air flow up through the disc, which lowers the thrust. Flying forward raises it (translational lift).

### The twist, and the tail

Turning a rotor through the air takes torque. The motor pushes the rotor one way and the body the other. Seen from above our rotor turns clockwise, so the body wants to turn counter-clockwise (nose left).

The tail rotor pushes the tail sideways to stop that. Its blades also have adjustable pitch: about 3° just cancels the main rotor's twist at hover. More pitch turns the nose right, less turns it left. That is how a helicopter yaws.

The tail's push is also a sideways force on the whole heli, so a hovering heli slowly drifts sideways. Pilots trim it out with a little cyclic. In the sketch that trim is `ROLL_TRIM`.

### CCPM mixing

The three swashplate servos stand 120° apart: two at the front, one at the back. Each one moves the swashplate's edge at its corner:

- collective: all three up together;
- roll: the two front servos opposite (front-left up, front-right down tilts the plate right);
- pitch: the back servo against the front pair, the back moving twice as far.

```blocks
title CCPM: three commands, three servos
row col:io:"collective" -> mix:"CCPM mixer (÷ K = 0.5)" -> fl:"front-left servo" -> plate:plant:"swashplate"
row roll:io:"roll cyclic"@0 fr:"front-right servo"@2
row pitch:io:"pitch cyclic"@0 bk:"back servo"@2
edge roll -> mix
edge pitch -> mix
edge mix -> fr
edge mix -> bk
edge fr -> plate
edge bk -> plate
```

The sketch turns blade-pitch commands into servo angles through the linkage ratio, K = 0.5° of blade pitch per servo degree:

```cpp
float c = col / K, r = rollC / K, p = pitchC / (2 * K);
servoDeg(sFL, c + r + p);
servoDeg(sFR, c - r + p);
servoDeg(sBack, c - 2 * p);
```

### Attitude without the accelerometer

A rotor's thrust is what the accelerometer feels, and it always points down the shaft, however the heli leans. So in a hover the accelerometer reads "level" even when the heli is tilted, and it cannot be used to level the attitude estimate. The sketch uses the gyro alone, starting from level on the pad. For a short hover that is fine. Real flight controllers use the accelerometer only when the heli is not accelerating, or add GPS.

## Step 1: Check the wiring

The tail pitch servo goes to D10 and the ESC to D9. Check my work confirms both.

**Hint:** The tail servo has to be fast. A real heli uses a digital tail servo with a 760 µs centre pulse at 333 Hz. An SG90 on Servo.h at 50 Hz is slow, so the tail loop's gains are low.

## Step 2: Hover without the tail loop

Run the start project. In it `float tail = 0;`, so the tail blades sit at 0° pitch and push nothing. At 6 s the heli lifts off. The main rotor's twist spins the body round, faster and faster. The heading check fails within the first second of the hover.

**Hint:** Watch "Heading" in the Telemetry panel run away while "Height" holds 1 m. The collective loop still works; the yaw does not.

## Step 3: The height loop

Read the collective line:

```cpp
float col = t < LIFT_AT ? 0 : constrain(4 + 3 * e + 2 * (step / dt - vz) + 3 * iAlt, -6, 12);
```

```blocks
title Height loop
row sp:io:"set point (0.4 m/s ramp)" -> s:sum -> pid:"4° + 3·e + 2·(climb error) + 3·∫e" -> col:"collective" -> heli:plant:"helicopter"
row tof:"VL53L0X (tilt-corrected)"@2
back heli -> tof "height"
edge tof -> s - "height"
note pid "limited to −6°…12°"
```

4° is the hover feed-forward: about what holds the weight. The height error, the climb-rate error and an integral trim it. The set point `sp` moves toward the plan at 0.4 m/s, so the heli climbs gently instead of jumping. The VL53L0X reads height up to 2 m, and the sketch corrects it for tilt.

**Hint:** For the first 6 s the collective stays at 0 while the head spools up to 2300 rpm. Lifting off on a slow head means a lot of pitch, a lot of drag and a sagging rotor.

## Step 4: Write the tail loop

Replace `float tail = 0;` with:

```cpp
float tail = constrain(3 + TAIL_SIGN * (0.05 * yawRate + 0.08 * iYaw), -20, 20);
```

```blocks
title Tail loop: PI on the yaw rate
row ff:io:"3° (cancels the twist)" -> s:sum -> tail:"tail rotor pitch" -> heli:plant:"helicopter"
row pi:"TAIL_SIGN·(0.05·rate + 0.08·∫rate)"@1 gyro:"gyro yaw rate"@2
back heli -> gyro "yaw"
edge gyro -> pi
edge pi -> s +
note tail "limited to ±20°"
```

3° cancels the twist at hover. `yawRate` is the turn rate from the gyro. `iYaw` is its integral, the heading turned since take-off. A PI loop on the rate is a PD loop on the heading: it damps the turn and pulls the nose back.

Run it. The heli spools up, lifts off at 6 s, hovers at 1 m with its nose within a few degrees of where it started, and at 18 s lands back by the pad. The checker wants 1 m ± 15 cm from 11 s to 18 s, the heading within 15°, no more than 15° of tilt, and the heli back within 3 m of the pad at the end.

```simulator
solution
```

**Hint:** If it spins up and tumbles, the tail feedback has the wrong sign: set `TAIL_SIGN` to −1. A real heli's gyro has a "reverse" switch for exactly this.

### Common mistakes

- **Tail feedback reversed.** Each yaw makes the tail push harder the same way. The heli pirouettes, the cyclic loses track and it tumbles.
- **Too much tail gain.** The slow servo and the 20 ms pulse make a high-gain tail wag back and forth, faster and faster.
- **Lifting before the head is up to speed.** At low rpm the collective loop asks for a lot of pitch, then overshoots as the head speeds up.
- **Trusting the accelerometer.** In a hover it always reads level, so a filter that uses it slowly levels a tilted estimate and the heli slides away.

## Step 5: Going further

- Fly the heli 10 m north to the orange pad: tilt the disc forward with a small `pitchC`, then back to stop.
- Turn 90° in the hover: ramp the wanted heading in `iYaw`'s place.
- Find the hover collective: print `col` once a second and see where the integral settles.

**Hint:** Translational lift is easy to see: fly forward at 3 m/s and the collective needed to hold the height drops.

## Quiz

```yaml
- question: What does the collective do?
  options:
    - Raises every blade's pitch together, changing the thrust
    - Tilts the rotor disc
    - Changes the rotor's speed
  answer: 0
  explanation: Collective moves the whole swashplate up or down. Cyclic tilts it.
- question: Why does a single-rotor helicopter need a tail rotor?
  options:
    - Turning the main rotor twists the body the other way, and the tail rotor's push cancels that twist
    - To fly forward
    - To cool the motor
  answer: 0
  explanation: Torque on the rotor means equal and opposite torque on the body. The tail's push on a long boom balances it, and changing it yaws the heli.
- question: In 120° CCPM, which servos move for a roll command?
  options:
    - The two front servos, opposite ways
    - All three, the same way
    - Only the back servo
  answer: 0
  explanation: Roll tilts the swashplate about the nose-to-tail line, so only the two side-by-side front servos move.
- question: Why does the sketch not use the accelerometer to level the attitude in a hover?
  options:
    - The rotor's thrust is along the shaft, so the accelerometer reads level however the heli leans
    - It is too noisy
    - It is not wired
  answer: 0
  explanation: The accelerometer measures thrust per unit mass. In a hover that thrust always points along the heli's own up axis.
```
