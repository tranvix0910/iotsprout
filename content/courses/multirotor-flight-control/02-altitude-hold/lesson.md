---
title: "Altitude hold: barometer, laser and sensor fusion"
slug: 02-altitude-hold
order: 2
summary: "Hold 1 m ± 10 cm with a PID on height, measured by a downward VL53L0X laser, and see why a BMP280 barometer alone needs fusing with the accelerometer and still is not enough indoors."
durationMinutes: 90
level: advanced
parts: [esc, mpu6050, vl53l0x, bmp280]
goals:
  - Write an altitude PID with a hover feed-forward, a climb-rate term and an integral
  - Read a VL53L0X without stalling the flight loop, and correct its reading for tilt
  - Turn BMP280 pressure into height with the standard atmosphere, and know its noise
  - Fuse a slow, noisy height sensor with the accelerometer and estimate the accelerometer's bias
---

Holding a height is the first thing that makes a multirotor feel like it flies by itself. It needs a measurement of height and a controller that turns the height error into throttle. Both are harder than they look: thrust changes with battery voltage, a barometer sees a few centimetres of noise and drift, and a laser rangefinder only works within a couple of metres of the floor. This lesson builds the altitude loop and compares the two sensors on the same quad.

The quad has both: a VL53L0X laser looking straight down from under the centre plate, and a BMP280 barometer on top. Both share the I2C bus with the MPU6050 (SDA A4, SCL A5).

### The altitude loop

The total thrust must balance the weight: about 0.39 throttle on each motor (Drone basics, lesson 2). The controller adds a PID to that **hover feed-forward**:

thrust = HOVER + Kp · (sp − h) + Kd · (climb − vz) + Ki · ∫(sp − h) dt

- `h` is the measured height and `vz` the measured climb rate.
- `sp` is the **set point**. It does not jump to the target: it moves toward it at 0.5 m/s at most (`step = constrain(target − sp, −0.5·dt, 0.5·dt)`). A step from 0 to 1 m would ask the controller for an instant climb, and it would overshoot.
- `climb = step / dt` is the rate the set point moves at. The D term damps the difference between it and the measured climb rate, so the quad follows the ramp instead of fighting it.
- The integral learns what HOVER got wrong: a battery that has sagged, a heavier payload.

The gains here: Kp 0.4 throttle per metre, Kd 0.3 per m/s, Ki 0.3 per m·s.

```blocks
title Altitude hold loop
row in:io:"target" -> ramp:"ramp ≤ 0.5 m/s" -> sp:io:"set point sp" -> s:sum -> pid:"PID altP" -> s2:sum -> mot:"4 motors" -> quad:plant:"quad"
row hov:io:"HOVER"@5
edge hov -> s2
back quad -> s "h, vz (laser)"
note s "sp − h"
```

### The VL53L0X laser

The VL53L0X sends an infrared laser pulse and times its return: a **time-of-flight** sensor. It measures 30 mm to 2 m in its default mode, with a few millimetres of noise. It needs 33 ms per measurement, and `readRangeContinuousMillimeters()` waits for the next one: a 33 ms stall in a flight loop that must run every few ms. So the sketch checks the "sample ready" bits in register 0x13 and reads the range (register 0x1E) only when there is one.

Two corrections turn the reading into height:

- **Tilt.** A sensor tilted by roll and pitch measures a slant distance. The vertical part is distance × cos(roll) × cos(pitch).
- **Mounting.** The sensor is 1.5 cm below the centre plate, so the plate's height is the reading + 0.015 m. On its skids the plate is at 11.5 cm.

### The BMP280 barometer

Air pressure falls as you climb, by about 12 Pa per metre near sea level. The **International Standard Atmosphere** relates the two:

p = p₀ · (1 − 0.0065 · h / 288.15)^5.255

and the Adafruit library's `readAltitude(1013.25)` inverts it. The BMP280 resolves 0.16 Pa (1.3 cm) at 16× oversampling, but its noise is 1.3 Pa RMS: **about ±11 cm** sample to sample, plus slow drift with temperature and weather. The height that matters is the change since take-off, so the sketch averages 40 readings on the ground as the reference.

### Fusing the barometer with the accelerometer

The accelerometer measures vertical acceleration every loop: az · cos(roll) · cos(pitch) − 1 g. Integrated once it gives climb rate, twice the height. That is smooth and fast, but any bias (a few mg on every MPU6050) integrated twice drifts by metres within a minute. The fix is the complementary filter again, now with three states:

```cpp
vz += aUp * dt;  h += vz * dt;          // every loop: predict from the accelerometer
e = baroHeight - h;                     // every 44 ms: how wrong was the prediction?
h += 0.1 * e;  vz += 0.4 * e;  aBias -= 0.1 * e;
```

The last line is the key: a prediction that keeps coming out high means the accelerometer reads high, so the filter learns its bias and subtracts it.

```blocks
title Barometer and accelerometer fusion
row acc:io:"aUp − aBias" -> iv:"∫ → vz" -> ih:"∫ → h" -> out:io:"height h"
row baro:io:"baroHeight"@1 -> se:sum@2 -> k:"× 0.1, 0.4, 0.1"@3
edge ih -> se
sign ih -> se -
back k -> iv "fix h, vz, aBias"
note se "e = baro − h"
```

Even so, this holds height to about ±15 cm here. That is fine outdoors at 30 m and too loose for ±10 cm at 1 m. Indoor drones look down with a laser or a camera for this reason.

### Wiring

Both sensors are on I2C, at different addresses: VL53L0X 0x29, BMP280 0x76 (SDO to GND), MPU6050 0x68. Three devices share two wires.

## Step 1: Wire the two sensors

Wire the VL53L0X's SDA to A4 and SCL to A5, and the BMP280's the same way. Both take 5 V and GND.

**Hint:** One SDA wire and one SCL wire per device, all to the same two Nano pins. The addresses keep them apart.

## Step 2: Read the height function

Read `height()` and `tofNew()` in the sketch: the ready check, the range read, the tilt and the mounting corrections. In `loop()` find where `h` and `vz` are updated each time a new range arrives. The climb rate is a low-passed difference of heights, because a raw difference of two noisy readings 33 ms apart is noisy.

Run the start project: the throttle is only `HOVER`, with no PID. Since 0.42 is a little above the true hover throttle, the quad climbs slowly forever.

**Hint:** In the live plot, plot height and esc1. The throttle stays flat and the height keeps rising.

## Step 3: Close the loop

Replace `float thr = HOVER;` with the altitude PID:

```cpp
float thr = HOVER + pidStep(altP, sp - h, step / dt - vz, dt);
```

Run it. The quad rises along the set point ramp, levels off at 1 m within a few centimetres and stays there; at 15 s the target drops to 0 and it lands. The checker wants 1 m ± 10 cm for 10 s and never more than 15° of tilt.

```simulator
solution
```

**Hint:** If the quad bobs up and down, the D term is fighting the ramp: check that it is `step / dt - vz`, not `-vz` alone.

## Step 4: Compare the barometer

The `barometer-only` variant is the same sketch built with `altitude: "baro"`: height from the BMP280 fused with the accelerometer, the laser used only to detect touchdown. Run it and plot height: it holds 1 m to about ±15 cm, and fails the ±10 cm check. The `no-integral` variant has a hover guess that is too low and no integral: it settles 25 cm under the target and never catches up.

**Hint:** Steady error means a missing integral; noise around the target means a noisy sensor.

### Common mistakes

- **A blocking range read.** Waiting 33 ms for every laser reading stalls the attitude loop, and the quad wobbles.
- **No tilt correction.** Leaning 10° makes the laser read 1.5% long, so the quad sinks a little every time it moves.
- **A set point step.** Jumping straight to 1 m makes a big overshoot; ramp the set point.
- **Integrating the accelerometer without a bias estimate.** The height drifts by metres in a minute.
- **The BMP280's default sampling.** The library's 500 ms standby gives two readings a second: far too slow to fly on.

## Step 5: Going further

- Raise the target to 1.8 m. The laser still works; at what height does the VL53L0X's 2 m range run out?
- Change `HOVER` to 0.35 and 0.5. How long does the integral take to correct each?
- In the barometer sketch, change the filter's 0.1 and 0.4. Faster correction follows the barometer's noise; slower trusts the accelerometer's bias longer.
- Fly over a box (add an obstacle under the quad in the World tab). What does the laser-based hold do, and the barometer?

**Hint:** Over a box the laser height drops by the box's height and the quad climbs to keep 1 m above the box. The barometer does not care what is under it.

## Quiz

```yaml
- question: Why does the height set point move toward the target at 0.5 m/s instead of jumping?
  options:
    - To save battery
    - A jump asks for an instant climb, so the controller overshoots; a ramp lets the quad follow smoothly
    - The ESCs cannot accept jumps
  answer: 1
  explanation: A large step error drives a large correction, and with the motor lag the quad overshoots. A ramp keeps the error small.
- question: What is the BMP280's noise in height, sample to sample?
  options:
    - About 1 mm
    - About ±11 cm (1.3 Pa at 12 Pa per metre)
    - About 10 m
  answer: 1
  explanation: 1.3 Pa RMS divided by about 12 Pa per metre near sea level is about 11 cm.
- question: Why does the barometer filter estimate the accelerometer's bias?
  options:
    - Integrated twice, even a few mg of bias drifts the height by metres within a minute
    - The barometer has no bias
    - To make the code longer
  answer: 0
  explanation: A constant acceleration error a gives a height error of a·t²/2. 0.05 m/s² over 20 s is 10 m.
- question: The quad holds 25 cm below the target, steadily. Which term is missing or too weak?
  options:
    - The integral
    - The D term
    - The tilt correction
  answer: 0
  explanation: A steady error is what the integral removes. P alone settles where its push balances the hover error.
```
