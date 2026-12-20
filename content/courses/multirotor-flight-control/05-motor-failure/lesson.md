---
title: "Hexacopter: survive a motor failure and land"
slug: 05-motor-failure
order: 5
summary: "A hexacopter loses motor 1 at 8 s. Detect it from the attitude, cut the opposite motor so four balanced ones remain, give up yaw, and land upright."
durationMinutes: 75
level: advanced
parts: [esc, mpu6050, vl53l0x]
goals:
  - Write a mixer for six motors from their arm angles and spin directions
  - Explain why a quad cannot survive a motor loss and a hexa can
  - Detect a dead motor from the way the frame tips
  - Reconfigure the mixer in flight and land with what is left
---

A quadcopter has no spare motor: lose one and the other three cannot balance roll, pitch and yaw at once. It spins and falls. That is why drones that carry cameras worth more than themselves fly with six or eight motors. This lesson takes a hexacopter, kills one of its motors in flight, and writes the code that notices and lands safely.

The drone is a 550 mm hexacopter: six 2212 motors with 10" props, a 4S 1500 mAh pack, the MPU6050 and the downward VL53L0X. It weighs 1.15 kg and has a thrust-to-weight ratio of 6.3. ESCs 1–6 are on D3, D5, D6, D9, D10, D11. At 8 s the sandbox stops motor 1 (front right), as a burnt-out ESC or a broken prop would.

### The hexa mixer

The arms are 60° apart, starting at 30° (front right), clockwise seen from above. A motor at angle a (from the nose, clockwise) is at forward position cos a and sideways position sin a. Its roll weight is −sin a (motors on the right correct a right-side-down roll), its pitch weight cos a, and its yaw weight ±1 by spin direction:

| Motor | Angle | Roll | Pitch  | Yaw | Spin |
| ----- | ----- | ---- | ------ | --- | ---- |
| 1     | 30°   | −0.5 | +0.866 | −1  | CCW  |
| 2     | 90°   | −1.0 | 0      | +1  | CW   |
| 3     | 150°  | −0.5 | −0.866 | −1  | CCW  |
| 4     | 210°  | +0.5 | −0.866 | +1  | CW   |
| 5     | 270°  | +1.0 | 0      | −1  | CCW  |
| 6     | 330°  | +0.5 | +0.866 | +1  | CW   |

```blocks
title Hexa mixer with failure detection
row thr:io:"thrust" -> mix:"6-row MIX" -> alive:"alive[i] mask" -> escs:"ESC 1–6" -> hexa:plant:"hexa"
row rpy:io:"roll, pitch, yaw"@0 det:"detector: tilt > 6° for 100 ms"@2
edge rpy -> mix
back hexa -> det "roll, pitch (IMU)"
edge det -> alive "cut dead motor + opposite"
note det "yaw weights set to 0 after a failure"
```

Every column still sums to zero. Opposite motors (1 and 4, 2 and 5, 3 and 6) spin opposite ways.

### What a dead motor does

At hover each motor carries a sixth of the weight. When motor 1 stops, the front right loses its push: the frame tips toward that arm, and it also yaws, because motor 1's counter-clockwise twist is gone. The attitude loop asks motor 1 for more and more, and gets nothing.

### Why cut a second motor?

Five motors cannot balance well: the remaining thrust is lopsided, and to stay level the controller must run motor 4 (opposite) much slower than the rest, which then also leaves yaw unbalanced. The simple, robust answer is to stop motor 4 as well. Motors 2, 3, 5 and 6 are left: two opposite pairs (2 and 5, 3 and 6) across the centre, a balanced quad with its motors on a slanted rectangle. They have thrust to spare (thrust-to-weight 6.3 × 4/6 = 4.2), and the existing mixer rows still work for them.

Of the four left, 2 and 6 spin clockwise and 3 and 5 counter-clockwise, so their twists still cancel at equal speeds. Yaw control, though, would mean running one pair faster than the other, and that steals thrust roll and pitch need. So the sketch also sets every yaw weight to 0: the hexa may turn slowly as it comes down, and that is fine. A drone that spins gently but stays level lands safely.

### Detecting the failure

The sketch does not know which motor failed; it works it out. When roll or pitch exceeds 6°, it scores each motor by how much the tilt points toward its arm:

score_i = −MIX[i][0] · roll − MIX[i][1] · pitch

and the highest score is the low arm. If the tilt stays past 6° for 100 ms (longer than a gust), that motor is declared dead: it and its opposite are cut, yaw is dropped, the sketch prints `motor 1 failed, landing on four`, and `landNow` makes the height target 0.

## Step 1: Fly without detection

Run the start project. It is the same sketch with no failure check. The hexa hovers at 1 m, motor 1 stops at 8 s, the frame tips past 45°, and it falls.

**Hint:** In the Telemetry panel, esc1 still has a command after 8 s, but the thrust overlay shows no push from motor 1.

## Step 2: Read the detector

The failure check runs just before the motors are written. Follow it once for motor 1 dying: the front right drops, so roll goes positive (right side down) and pitch negative (nose down). Motor 1's score is −(−0.5) · roll − 0.866 · pitch: both terms positive, the largest of all six. After 100 ms `dead = 0` (motor 1), motor 4 (`(0 + 3) % 6`) is cut too, and yaw is zeroed.

**Hint:** `alive[i]` decides whether motor i gets its command or 0. The mixer still computes all six.

## Step 3: Turn the detector on

The solution is the full sketch with the check in place (`hexaSketch()` with detection). Run it: the hexa tips about 18° when motor 1 stops, catches itself within half a second, prints the failure and comes down level onto its skids, turning slowly. The checker wants it at 1 m before the failure, never past 20°, and down on its skids by 13 s.

```simulator
solution
```

**Hint:** If the hexa catches itself but tips again, check that the opposite motor is cut too: five motors are not enough.

### Common mistakes

- **Cutting only the dead motor.** Five motors are lopsided: the hexa tips past 20° and struggles.
- **Detecting too fast.** A gust also tips the frame; 100 ms of tilt past 6° tells a failure from a gust.
- **Keeping yaw control.** On four motors, fighting yaw takes thrust from roll and pitch; give it up.
- **Landing too fast.** A frame that is still settling needs the gentle 0.5 m/s descent.

## Step 4: Going further

- Fail motor 2 instead (in the World tab, change the failure's rotor to esc2). Does the detector find it?
- Fail at 4 m instead of 1 m. Does it still land upright?
- An octocopter (eight motors at 45°) could cut just the dead motor and its opposite and keep six. Write its mixer table.

**Hint:** For eight motors at 22.5° + 45° i, the roll weight is −sin a and the pitch weight cos a, as for the hexa.

## Quiz

```yaml
- question: Why can a quadcopter not survive a motor failure?
  options:
    - The other three cannot balance roll, pitch and yaw at once
    - Its battery is too small
    - It can, always
  answer: 0
  explanation: With three motors there is no way to cancel the lost torque and thrust together. Hexacopters and octocopters have spare motors.
- question: After motor 1 dies, why does the sketch also stop motor 4?
  options:
    - To save power
    - So the remaining four, in opposite pairs, are balanced like a quad
    - Motor 4 is also broken
  answer: 1
  explanation: Five motors leave the thrust lopsided. Cutting the opposite one leaves two balanced pairs with thrust to spare.
- question: How does the sketch know which motor failed?
  options:
    - The ESC tells it
    - The frame keeps tipping toward that motor's arm; the motor whose arm the tilt points at is the dead one
    - It guesses motor 1
  answer: 1
  explanation: It scores each motor by how much the tilt points at its arm and declares the best match dead after 100 ms.
- question: Why give up yaw control after the failure?
  options:
    - Fighting yaw with four motors would take thrust that roll and pitch need; a slow spin is harmless
    - The gyro stops working
    - Yaw is not needed for flight
  answer: 0
  explanation: Staying level is what keeps the drone in the air. A gentle turn on the way down does no harm.
```
