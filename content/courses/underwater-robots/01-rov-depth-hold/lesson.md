---
title: "ROV: buoyancy, trim and depth hold"
slug: 01-rov-depth-hold
order: 1
summary: A four-thruster ROV is trimmed to float just a little, reads its depth from an MS5837 pressure sensor and holds 1 m with a PI controller driving two vertical thrusters through ESCs.
durationMinutes: 90
level: advanced
parts: [esc, ms5837]
goals:
  - Trim an underwater robot near neutral buoyancy and explain why slightly positive is safer
  - Explain trim (pitch) from where the centres of mass and buoyancy sit
  - Turn water pressure into depth with p = p0 + ρ·g·h, reading the MS5837 register by register
  - Hold a depth with a PI controller, and explain why a P controller alone settles off target
---

A **ROV** (remotely operated vehicle) is an underwater robot on a tether. Ship inspectors, fish farms and scientists use them; the BlueROV2 is a popular open design. Your ROV is an open frame 400 × 300 mm with two sealed tubes for the electronics, a block of buoyancy foam on top, lead weights below, an MS5837 depth sensor, and four T200-class thrusters: two at the back pushing it forward and two in the middle pushing it **down**, each on a brushless ESC.

Open the **Sandbox**. The dive tank is 4 × 4 m and 2 m deep. The ROV floats just under the surface. Your job: dive to 1 m and stay there within 5 cm.

### Neutral buoyancy

Fully under water, an object is pushed up by ρ·g·V (Archimedes, as in the boats course) and pulled down by m·g. The difference is its **net buoyancy**:

F_net = (ρ · V − m) · g

- If ρ·V > m, it floats up (positively buoyant).
- If ρ·V < m, it sinks (negatively buoyant).
- If they are equal, it is **neutrally buoyant**: it stays at any depth with no thrust.

This ROV displaces 4.83 L, so fully under water it is lifted by 4.83 kg of fresh water. Its frame, tubes and thrusters weigh 3.4 kg, and you **trim** it by adding lead: six 200 g weights bring it to 4.62 kg, about 4% positive. It floats with its foam just awash, and needs about 2 N of down thrust to stay under.

Why not exactly neutral? A ROV that loses power or its tether should come back to the surface on its own. Real ROV pilots trim slightly positive for that reason.

### Trim: keeping it level

Where the weights go matters as much as how much. The buoyancy acts at the **centre of buoyancy** (the centre of the displaced volume), the weight at the **centre of mass**. Put the foam on top and the lead at the bottom, and the centre of buoyancy sits above the centre of mass: the ROV hangs level like a pendulum and rights itself if tipped. Put the lead too far forward and it hangs nose-down. That is why the lead in this ROV sits forward of the middle: it balances the heavy thrusters at the back.

### Pressure and depth

Water pressure grows with depth:

p = p0 + ρ · g · h

p0 is the air pressure at the surface (about 1013 mbar), and every metre of fresh water adds 997 × 9.81 × 1 = 9781 Pa = 97.8 mbar. So:

h = (p − p0) / 97.8 mbar per metre

The **MS5837-30BA** (in the Blue Robotics Bar30) measures absolute pressure up to 30 bar, to 0.2 mbar: 2 mm of water.

### Why a P controller is not enough

A **P controller** pushes in proportion to the error: thrust = Kp · (target − depth). But the ROV floats, so to stay at 1 m it needs a steady 2 N of down thrust, about 9% throttle per thruster with this thrust curve. A P controller only gives that much thrust if there is an error: it settles where Kp · error equals the needed throttle, too shallow. That leftover gap is the **steady-state error**.

A **PI controller** adds the integral of the error, which keeps growing as long as there is any error:

thrust = Kp · e + Ki · ∫ e dt

The integral builds up until it alone supplies the 2 N, and the error goes to zero.

```blocks
title ROV depth hold (PI)
row in:io:"TARGET 1 m" -> s:sum -> pi:"KP·e + KI·∫e" -> lim:"clamp 0..1" -> esc:"vertical ESCs" -> rov:plant:"ROV"
row ms:"MS5837 depth"@5
back rov -> ms
back ms -> s "depth"
note s "error e"
```

## Step 1: Wire the depth sensor and the vertical ESCs

| Part pin           | Board pin | What it is                         |
| ------------------ | --------- | ---------------------------------- |
| depth1 SDA, SCL    | A4, A5    | MS5837 on I2C (address 0x76)       |
| escVL SIG          | D5        | left vertical thruster ESC signal  |
| escVR SIG          | D6        | right vertical thruster ESC signal |
| escL SIG, escR SIG | D9, D10   | forward thrusters (not used here)  |

**Hint:** ESCs take a servo-style pulse: 1000 µs is stop, 2000 µs is full. Servo.h's `writeMicroseconds()` makes it on any pin.

## Step 2: Read the MS5837

The starter reads the sensor the way its datasheet describes:

1. **Reset** (command `0x1E`), then read the six factory **calibration** words C1–C6 from PROM (`0xA2`–`0xAC`).
2. Start a pressure conversion (`0x4A`, oversampling 8192), wait 20 ms, read the 24-bit result D1 with command `0x00`. Do the same for the temperature, D2 (`0x5A`).
3. Combine them with the datasheet's first-order formulas: dT = D2 − C5·2⁸, OFF = C2·2¹⁶ + C4·dT/2⁷, SENS = C1·2¹⁵ + C3·dT/2⁸, and P = (D1·SENS/2²¹ − OFF)/2¹³ in 0.1 mbar.

`long long` (64-bit) is needed because the products overflow 32 bits.

```cpp
const float SURFACE = 1013.25;
float depthM() {
  return (msPressure() - SURFACE) / 97.8;
}
```

The surface pressure is the sea-level standard, as Blue Robotics' library uses. Zeroing on the reading at start-up would be wrong by however deep the sensor already sits: here about 3 cm.

**Hint:** Two conversions of 20 ms each make the loop run at about 25 Hz. That is plenty for a slow ROV.

## Step 3: Arm the ESCs

```cpp
void thrust(float t) {
  t = constrain(t, 0, 1);
  escVL.writeMicroseconds(1000 + 1000 * t);
  escVR.writeMicroseconds(1000 + 1000 * t);
}
```

In `setup()` the sketch sends zero throttle for 1.2 s. A hobby ESC ignores its input until it has seen low throttle for a second: that **arming** stops a propeller from starting the moment the battery is plugged in. The ESC model here has no reverse, so the vertical thrusters only push down; the ROV rises on its own buoyancy, so the controller output is clamped to 0–1.

**Hint:** If the thrusters never start, the ESCs never armed: check the 1.2 s of zero throttle in `setup()`.

## Step 4: Hold the depth

```cpp
const float TARGET = 1.0;  // m
const float KP = 1.2, KI = 0.25;
float integral = 0;

void loop() {
  float d = depthM();
  float dt = (millis() - last) / 1000.0;
  last = millis();
  float error = TARGET - d;  // positive: too shallow, push down harder
  integral = constrain(integral + error * dt, 0, 1.5);
  thrust(KP * error + KI * integral);
  Serial.println(d, 3);
}
```

- A positive error means the ROV is too shallow, so push down harder.
- The integral is clamped (**anti-windup**): during the dive the error is large for several seconds, and an unclamped integral would grow so big that the ROV overshoots far below the target before it unwinds.
- Kp = 1.2 means 10 cm too shallow gives 12% throttle. Ki = 0.25 builds the 9% the ROV needs to stay down within a few seconds.

The ROV reaches 1 m in about 3 s, overshoots by about 7 cm, and settles within 2 cm. The checker samples the depth from 12 s to 25 s: it must stay within 5 cm of 1 m.

```simulator
solution
```

**Hint:** Open the plot in the sandbox and plot **Position y (height)**: the tank floor is at 0 and the surface at 2 m, so 1 m deep is a height of 1 m.

### Common mistakes

- **Sign of the error.** depth − target makes the thrusters push only when the ROV is too deep, which a floating ROV never is: it stays at the surface.
- **P only.** The ROV settles 10 cm too shallow and stays there.
- **No anti-windup.** The integral grows during the long dive and the ROV overshoots by tens of centimetres.
- **Zeroing on the first reading.** The sensor starts a few cm under water; every depth is then a few cm short.
- **Sea water vs fresh water.** Sea water is 1025 kg/m³: use 100.5 mbar per metre in the sea.

## Step 5: Exercises and going further

- **Exercise:** Set KI to 0 and measure the steady-state error. Work it out first: the ROV needs about 9% throttle to stay down, and Kp is 1.2.
- **Exercise:** Try Kp 3. The ROV holds closer, but starts to bob: the 25 Hz loop, the sensor's 40 ms of conversions and the thrusters' push add a delay, and a high gain overshoots on each cycle.
- **Exercise:** Add a **D** term (Kd times the rate of change of depth) to damp the overshoot. Filter the depth first: differences of noisy readings are noisier still.
- **Exercise:** Hold the depth while driving forward with the other two thrusters (D9, D10). Does the pitch change the depth reading?
- **Going further:** Real ROVs trim with **ballast tanks** or a piston that changes their volume, and use six to eight thrusters so they can move in every direction, including up.
- **Going further:** Water gets darker with depth because it absorbs light, red first. Look at the 3D view as the ROV dives.

**Hint:** Change one gain at a time and compare the plots.

## Quiz

```yaml
- question: A ROV displaces 5 L and weighs 5.2 kg. In fresh water, what does it do with its thrusters off?
  options:
    - It floats up
    - It sinks
    - It stays where it is
  answer: 1
  explanation: 5 L of fresh water weighs about 4.99 kg, less than 5.2 kg, so it is negatively buoyant and sinks.
- question: Why is this ROV trimmed a little positive rather than exactly neutral?
  options:
    - So it surfaces by itself if it loses power or the controller fails
    - It is easier to compute
    - The thrusters work better
  answer: 0
  explanation: A slightly buoyant ROV comes back to the surface on its own. A heavy one would sit on the bottom.
- question: The MS5837 reads 1111 mbar and the surface is at 1013 mbar. How deep is it in fresh water?
  options:
    - 0.98 m
    - 1.1 m
    - 9.8 m
  answer: 0
  explanation: (1111 − 1013) / 97.8 = 1.0 m. Each metre of fresh water adds 97.8 mbar.
- question: Why does a P-only depth controller settle a little too shallow on a floating ROV?
  options:
    - The sensor is wrong
    - It needs a steady down thrust to stay under, and a P controller only gives thrust when there is an error
    - The water is moving
  answer: 1
  explanation: The integral term supplies that steady thrust with no error left.
```
