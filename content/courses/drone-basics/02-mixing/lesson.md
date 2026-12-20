---
title: "Four motors, three axes: mixing"
slug: 02-mixing
order: 2
summary: "Work out how a quad X shares thrust, roll, pitch and yaw between its four motors, write the mixer table, and hold a 450 quad at 1 m."
durationMinutes: 60
level: intermediate
parts: [esc, mpu6050, vl53l0x]
goals:
  - Explain how a quadcopter rolls, pitches and yaws with nothing but four motor speeds
  - Derive each motor's sign for roll, pitch and yaw from its position and spin direction
  - Write a mixer table and check it against a hover in the sandbox
  - Recognise a swapped sign from how the drone flips
---

The test rig had one axis and two motors: more on one side, less on the other. A quadcopter has three axes to control, roll, pitch and yaw, plus the total thrust, and only four motor speeds to do it with. The **mixer** is the small table that turns "roll this much, pitch that much, yaw a bit, and this much thrust" into four throttles. Get one sign wrong and the drone flips the moment it leaves the ground, so it is worth working out properly.

The drone is a 450 mm X quadcopter: an F450-style frame, four 2212 920 Kv motors with 10" props, a 3S 2200 mAh LiPo, landing skids, an MPU6050, and a VL53L0X laser rangefinder looking straight down. It weighs 794 g. A Nano runs the flight controller; four ESCs are on D9, D10, D11 and D6.

### The numbers: how hard does each motor work?

The quad weighs 0.794 kg × 9.81 = 7.79 N, so each motor must push 1.95 N to hover. A 10" prop has k_T ≈ 1.42 × 10⁻⁵ N·s², so it needs ω = √(1.95 / 1.42 × 10⁻⁵) ≈ 370 rad/s, about 3500 rpm. The 2212 reaches 0.8 × 920 rpm/V × 12.3 V ≈ 9050 rpm at full throttle, so hover is near 3500 / 9050 ≈ 0.39 throttle. At full throttle the four props make 51 N, 6.5 times the weight: a **thrust-to-weight ratio** of 6.5. Below 2 a drone can barely climb or fight wind; 4 to 8 is usual.

### The layout

Seen from above with the nose pointing up the screen:

| Motor | Position    | Spins (from above) | ESC pin |
| ----- | ----------- | ------------------ | ------- |
| 1     | front right | counter-clockwise  | D9      |
| 2     | rear right  | clockwise          | D10     |
| 3     | rear left   | counter-clockwise  | D11     |
| 4     | front left  | clockwise          | D6      |

Diagonal motors spin the same way (1 and 3 counter-clockwise, 2 and 4 clockwise).

### Roll, pitch, yaw, each from four speeds

- **Roll** (right side down is positive) is about the forward axis. To roll left, push the right side up: more on the right motors (1, 2), less on the left (3, 4). So a correction that rolls **left** (negative) adds to the right motors. In the table, motors 1 and 2 get −1 and motors 3 and 4 get +1 for roll.
- **Pitch** (nose up is positive) is about the left-right axis. To pitch the nose up, more on the front (1, 4), less on the rear (2, 3): front +1, rear −1.
- **Yaw** (nose turning left is positive) uses the drag torques. A clockwise prop twists the frame counter-clockwise, which is to the left seen from above. So to yaw left, speed up the clockwise props (2, 4) and slow the counter-clockwise ones (1, 3): +1 for 2 and 4, −1 for 1 and 3. The total thrust stays the same, so the drone turns without climbing.

Each motor's throttle is then:

throttle_i = thrust + MIX[i][0] · roll + MIX[i][1] · pitch + MIX[i][2] · yaw

```blocks
title From four commands to four motors
row thr:io:"thrust" -> mix:"MIX table" -> esc1:"ESC 1 (D9)" -> drone:plant:"quad"
row r:io:"roll r"@0 esc2:"ESC 2 (D10)"@2
row p:io:"pitch p"@0 esc3:"ESC 3 (D11)"@2
row y:io:"yaw y"@0 esc4:"ESC 4 (D6)"@2
edge r -> mix
edge p -> mix
edge y -> mix
edge mix -> esc2
edge mix -> esc3
edge mix -> esc4
edge esc2 -> drone
edge esc3 -> drone
edge esc4 -> drone
back drone -> r "IMU tilt → attitude loop"
note mix "thrust + MIX[i]·(r, p, y)"
```

Each column sums to zero, so roll, pitch and yaw only move thrust between motors and never change the total. That is what makes the axes independent.

### Why yaw is weak

Drag torque is small compared with thrust (k_Q / k_T ≈ 0.017 m here: a 1 N push gives only 0.017 N·m of twist), so yaw is the weakest axis on any multirotor. That is fine; you rarely need to yaw fast, and the controller here only damps spinning.

## Step 1: Look at the drone

Open the **Sandbox** tab and turn on the thrust vector overlay. Find the four motors, and match each to its ESC on the canvas. The props marked "reverse" are the counter-clockwise ones.

**Hint:** A prop's colour in the 3D view tells its direction: the reverse props are drawn in a different colour from the normal ones.

## Step 2: Read the controller

The sketch is the full flight controller you will build on in the next course: the MPU6050 and filter from the test rig, an altitude loop on the VL53L0X, and an attitude loop that produces `r`, `p` and `y`, the roll, pitch and yaw corrections. In the last lines of `loop()`:

```cpp
for (int i = 0; i < 4; i++) {
  cmd[i] = thr + MIX[i][0] * r + MIX[i][1] * p + MIX[i][2] * y;
  escWrite(i, alive[i] ? cmd[i] : 0);
}
```

The corrections follow the same sign rule as the test rig: when the drone rolls right (roll > 0), `r` comes out negative. Run the start project: with every MIX entry 0, all four motors get the same throttle. The quad lifts off straight, then the slightest tilt grows and it drifts off and crashes.

**Hint:** In the Telemetry panel, the four esc values stay identical with the empty table.

## Step 3: Fill in the mixer

From the rules above, fill in the table:

```cpp
float MIX[4][3] = {
  {-1, +1, -1},  // 1 front right
  {-1, -1, +1},  // 2 rear right
  {+1, -1, -1},  // 3 rear left
  {+1, +1, +1},  // 4 front left
};
```

Check one row against the physics. Motor 1 is front right and spins counter-clockwise. The drone rolls right: r < 0, so motor 1 gets −1 × r > 0, more thrust on the right. Good. The nose drops: p > 0, and motor 1 gets +1 × p, more on the front. Good. The drone yaws left: y < 0 (it damps the spin), and motor 1 gets −1 × y > 0, more on a counter-clockwise prop, which twists the frame right, against the spin. Good.

Run it: the quad climbs smoothly to 1 m on its laser, holds there for 10 s, then lands. The checker wants 1 m ± 10 cm for 10 s and never more than 15° of tilt.

```simulator
solution
```

**Hint:** If the quad flips as soon as it lifts off, one axis has its signs backwards. Which way it flips tells you which: over the side is roll, over the nose or tail is pitch.

### Common mistakes

- **Roll and pitch swapped.** The quad corrects a roll by pitching and the other way round: it wobbles and falls over a diagonal.
- **Left and right swapped.** Every lean gets more thrust on the low side's opposite, so the lean grows: an instant flip.
- **Yaw with the wrong sign.** It feeds the spin instead of damping it. The drone turns faster and faster until the yaw correction uses up all the motor range and roll and pitch lose control.
- **Props on the wrong motors.** A normal prop on a counter-clockwise motor blows upward. On a real drone this is the most common first-flight crash: always check props against the diagram.

## Step 4: Going further

- Make a "+" quad on paper: motors front, right, rear, left. Write its mixer table. Which motors share roll now?
- Set yaw's gain to 0. Does the quad still hover? Now give it −0.02 instead of −0.004: what limits how hard you can damp yaw?
- Add a constant yaw command `y = 0.05;` for one second in the air. Which way does the quad turn, and does it climb or sink while it does?

**Hint:** In a + layout, roll uses only the left and right motors, and pitch only the front and rear.

## Quiz

```yaml
- question: The quad rolls right (right side down). Which motors need more thrust?
  options:
    - The front ones (1 and 4)
    - The right ones (1 and 2)
    - The clockwise ones (2 and 4)
  answer: 1
  explanation: "To bring the right side back up, push it up: the two right motors, 1 and 2."
- question: How does a quadcopter yaw?
  options:
    - It tilts the motors
    - It speeds up the props of one spin direction and slows the other, so the drag torques no longer cancel
    - It cannot yaw
  answer: 1
  explanation: Each prop's drag twists the frame against its spin. More on the clockwise props twists the frame counter-clockwise, and the total thrust stays the same.
- question: Each column of the mixer sums to zero. Why does that matter?
  options:
    - It makes roll, pitch and yaw move thrust between motors without changing the total, so they do not make the drone climb
    - It saves battery
    - It is needed for the ESCs to arm
  answer: 0
  explanation: With columns summing to zero, the sum of the four throttles is always 4 × thrust, so attitude corrections and height control do not fight.
- question: The 794 g quad hovers at about 0.39 throttle. What is its thrust-to-weight ratio at full throttle?
  options:
    - About 1
    - About 6.5
    - About 0.39
  answer: 1
  explanation: Thrust grows with the square of speed. 51 N at full throttle against 7.79 N of weight is 6.5.
```
