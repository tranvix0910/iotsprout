---
title: "Quadruped: inverse kinematics and the crawl gait"
slug: 02-quadruped-crawl
order: 2
summary: An 8-servo quadruped on a PCA9685 places each foot with 2-joint inverse kinematics and walks 60 cm with the crawl gait.
durationMinutes: 75
level: intermediate
parts: [pca9685, servo]
goals:
  - Drive many servos from one I2C chip, the PCA9685, register by register
  - Compute where a 2-joint leg's foot is from its angles (forward kinematics)
  - Compute the joint angles that put the foot at a target point (inverse kinematics)
  - Describe a gait by duty factor and leg phases, and build the statically stable crawl
---

Otto had four servos and a hand-written table. A quadruped with eight servos needs a better idea: instead of writing angles, you say **where each foot should be**, and math turns that into angles. That math is **inverse kinematics**. In this lesson you wire a PCA9685 servo driver, write the inverse kinematics of a 2-joint leg, and make the robot crawl 60 cm straight ahead.

The robot is the 8-servo quadruped: a 160 × 100 mm body, four legs of two 60 mm segments on SG90 servos, an Uno and a PCA9685 on top, a 2S LiPo below. Open the **Sandbox** tab to see it.

### Many servos, one chip: the PCA9685

An Uno can drive servos on its own pins, but eight or twelve servos use up the pins and the timers. The **PCA9685** is a 16-channel PWM chip on the **I2C** bus. The Uno sends it a few bytes over two wires (SDA, data, and SCL, clock) and the chip makes all 16 pulses by itself, forever, until told otherwise.

Inside, each channel has a 12-bit counter that counts 0 to 4095 over each period. You set two numbers per channel: the count where the output turns on (ON) and the count where it turns off (OFF). For servos the period is 20 ms (50 Hz), set by the **prescaler**:

prescale = 25 MHz / (4096 × 50 Hz) − 1 ≈ 121

A pulse of `us` microseconds is then OFF = us × 4096 / 20000 counts (with ON = 0). A 1472 µs pulse is 301 counts.

### Forward kinematics of a 2-joint leg

Look at one leg from the side. The hip is at the origin, x points forward and y up. The **femur** (upper segment) has length L1 = 60 mm; the **tibia** with its rubber foot has L2 = 68 mm. The hip angle θ1 and the knee angle θ2 are measured from straight down, positive swinging the foot forward.

The knee sits at the end of the femur, and the foot at the end of the tibia, whose direction is θ1 + θ2:

x = L1·sin θ1 + L2·sin(θ1 + θ2)
y = −L1·cos θ1 − L2·cos(θ1 + θ2)

This is **forward kinematics**: angles in, foot position out. With both angles at 0 the leg hangs straight and the foot is 128 mm below the hip.

### Inverse kinematics

Walking needs the opposite: the foot must go to a point (x, y), so which angles put it there? Draw the triangle hip, knee, foot. Two sides are L1 and L2, and the third is the distance d from hip to foot:

d = √(x² + y²)

The **law of cosines** gives the knee angle from those three sides:

cos θ2 = (d² − L1² − L2²) / (2·L1·L2)

There are two answers, the knee bent forward or backward. This robot's knees bend backward, so θ2 = −acos(…) ≤ 0. The hip angle is the direction to the foot, atan2(x, −y), minus the angle the bent knee adds inside the triangle:

θ1 = atan2(x, −y) − atan2(L2·sin θ2, L1 + L2·cos θ2)

Two details keep it safe. If the target is farther than L1 + L2, the leg cannot reach it: the code pulls the target in to just within reach. And `acos` only accepts −1 to 1, so the value is clamped first.

### Gaits: duty factor and phase

Every walking gait in this course follows one pattern per leg. A foot is on the ground (the **stance**) for a share of each cycle called the **duty factor**, sliding back at constant speed while the body moves forward over it. Then it lifts and swings forward (the **swing**) to start again. Each leg has a **phase**: the moment in the cycle when its stance starts.

| Gait  | Duty factor | Phases (LF, RF, LH, RH) | Feet down    | Statically stable |
| ----- | ----------- | ----------------------- | ------------ | ----------------- |
| crawl | 0.75        | 0, 0.5, 0.75, 0.25      | 3 at a time  | yes               |
| trot  | 0.5         | 0, 0.5, 0.5, 0          | 2 (diagonal) | no                |

In the crawl only one foot is in the air at any moment, and the leg order (left front, right hind, right front, left hind) keeps the body's centre of mass inside the triangle of the three feet down. You will meet the trot in the next lesson.

Each loop pass decides where each foot goes, then turns that into servo pulses:

```blocks
title Crawl gait with IK
row gait:"crawl gait: one leg lifts" -> foot:"foot target x, y" -> ik:"leg IK → θ1, θ2" -> pca:"PCA9685 over I2C" -> srv:"8 SG90" -> dog:plant:"quadruped"
back dog -> gait "next phase"
```

## Step 1: Wire the PCA9685 to the I2C bus

The servos are already wired to the PCA9685's outputs PWM0 to PWM7, and the chip has power. Wire its I2C pins:

| PCA9685 pin | Uno pin | What it is |
| ----------- | ------- | ---------- |
| SDA         | A4      | I2C data   |
| SCL         | A5      | I2C clock  |

On an Uno, the I2C bus is fixed to A4 and A5 (on a Mega it is D20 and D21). Every I2C device on the bus has an address: the PCA9685's is 0x40.

What you should see: nothing moves yet. Check your work to confirm the wiring.

**Hint:** If "SDA goes to A4" fails, you may have swapped SDA and SCL. SDA is data (A4), SCL is clock (A5).

## Step 2: Talk to the PCA9685

The starter code already has the PCA9685 driver, written register by register so you can see every byte. Read it:

```cpp
void pcaBegin() {
  Wire.begin();
  pcaWrite(0x00, 0x10);  // MODE1: sleep, so the prescaler can be set
  pcaWrite(0xFE, 121);   // PRE_SCALE: 25 MHz / (4096 * 50 Hz) - 1 = 121
  pcaWrite(0x00, 0x20);  // wake up, auto-increment on
  delay(1);              // the oscillator needs 500 us to start
}
```

The chip only accepts a new prescaler while asleep, so the code puts it to sleep, sets 121 (50 Hz), and wakes it with **auto-increment** on: after each byte the chip moves to the next register by itself, so one transmission can write all four bytes of a channel.

`servoAngle(ch, deg)` turns degrees into the `Servo.h` pulse (544 to 2400 µs), then into counts, and writes channel `ch`'s four registers starting at 0x06 + 4·ch: ON low, ON high, OFF low, OFF high.

The channels follow the legs in the order left front, right front, left hind, right hind: hip on channel 2i, knee on 2i + 1. Servo angle 90 is the joint at 0°, so the sketch sends 90 + θ.

Run the start project now: the robot stands with its legs straight down, because `legIk` returns 0 for both angles.

**Hint:** If no leg moves at all, the PCA9685 is not answering: check the wiring from step 1. A chip that never wakes up gives no pulses.

## Step 3: Write the inverse kinematics

Fill in `legIk` with the math above:

```cpp
void legIk(float x, float y, float &hip, float &knee) {
  float d = sqrt(x * x + y * y);
  if (d > L1 + L2 - 0.0005) {  // out of reach: aim at it with the leg straight
    float k = (L1 + L2 - 0.0005) / d;
    x *= k; y *= k; d *= k;
  }
  float c = (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2);
  float kn = -acos(constrain(c, -1, 1));
  float h = atan2(x, -y) - atan2(L2 * sin(kn), L1 + L2 * cos(kn));
  hip = degrees(h);
  knee = degrees(kn);
}
```

The `&` in `float &hip` means the function writes its answers into the caller's variables. C++'s `sin`, `cos`, `acos` and `atan2` work in **radians**; `degrees()` converts at the end, because `servoAngle` wants degrees.

Check it by hand for the standing pose, the foot straight below at y = −0.100 m: d = 0.100, cos θ2 = (0.0100 − 0.0036 − 0.004624) / (2 × 0.060 × 0.068) ≈ 0.217, so θ2 ≈ −77.5°. The hip then leans forward by about 41° so the foot ends up straight below the hip. Run it: the robot crouches into its stance, knees bent backward, body 100 mm above the floor.

**Hint:** If the robot crouches the wrong way, or its legs fold under the body, check the sign of the knee: this robot needs `kn = -acos(...)`.

## Step 4: Crawl

Now move every foot through the crawl. The starter has `gaitFoot`, which gives a foot's forward offset `dx` and lift for a cycle position `t`, and `setLeg`, which runs your inverse kinematics and writes both servos. In `loop()`, compute where in the cycle you are and set all four legs:

```cpp
void loop() {
  float t = (millis() - start) / 1000.0 / PERIOD;
  for (int i = 0; i < 4; i++) {
    float stride = STRIDE;
    float dx, lift;
    gaitFoot(t, PHASE[i], stride, dx, lift);
    setLeg(i, dx, lift);
  }
  delay(10);  // 100 updates a second is plenty for a servo (50 Hz pulses)
}
```

Walk through `gaitFoot` once for leg 0 with PHASE 0 and DUTY 0.75. From t = 0 to 0.75 the foot is down, and `dx` goes from +35 mm to −35 mm: the foot slides back under the body, which means the body moves forward over the foot. From 0.75 to 1 the foot swings from −35 mm back to +35 mm, raised on a half sine up to 25 mm. The other legs do the same, shifted by their phase.

Run it. The robot walks forward with one leg in the air at a time, about 70 mm per second.

When you check your work, the checker walks the robot for 10 seconds. It must reach the green zone 60 cm ahead, keep its body within 10° of level, and stay within 6 cm of the straight line on average.

```simulator
solution
```

**Hint:** If the robot tips at one corner, compare `PHASE` with the table: crawl phases are LF 0, RF 0.5, LH 0.75, RH 0.25 with a duty factor of 0.75.

### Common mistakes

- **Degrees into sin and cos.** `sin(30)` is the sine of 30 radians. Mixing degrees and radians sends the feet to random places and the robot stumbles.
- **The wrong knee branch.** `+acos` bends the knee forward; this robot's knees only fold backward.
- **Trot phases with a crawl duty factor.** With phases 0, 0.5, 0.5, 0 and a 0.75 duty factor, two feet on the same side are sometimes the only ones down: the body tips and the robot curves away.
- **A stride too long for the legs.** Past about 90 mm the target leaves the reach circle, the IK clamps it and the foot drags.

## Step 5: Going further

- Change `PERIOD` and `STRIDE`. Speed is stride ÷ period. Does doubling the stride double the speed, or do the feet start to slip?
- Raise `STANCE` from 0.100 to 0.115. The knees straighten. What happens to the reach of the stride?
- Write the forward kinematics as a function and print the foot position for the angles your IK returns. Do you get the target back? That is how real robot code tests its IK.
- Use a smaller `LIFT`. How low can the swing be before the feet catch the floor?

**Hint:** The Telemetry panel shows each PCA9685 channel's pulse in µs. Watch one leg's two channels while it walks.

## Quiz

```yaml
- question: What does the PCA9685's prescaler value of 121 set?
  options:
    - The servo angle
    - The PWM period, 20 ms (50 Hz), as 25 MHz / (4096 × 50) − 1
    - The I2C address
  answer: 1
  explanation: The 25 MHz clock divided by (prescale + 1) drives a 12-bit counter. 121 gives 4096 counts per 20 ms, the period servos expect.
- question: Forward kinematics and inverse kinematics differ how?
  options:
    - Forward gives the foot position from the joint angles; inverse gives the joint angles for a foot position
    - Forward is for walking forward, inverse for walking backward
    - They are the same thing written twice
  answer: 0
  explanation: Forward kinematics follows the chain from the angles. Inverse kinematics solves it backward, here with the law of cosines.
- question: The foot target is 0.15 m from the hip, but L1 + L2 = 0.128 m. What does the sketch do?
  options:
    - It crashes
    - It pulls the target in to just within reach and points the straight leg at it
    - It moves the hip
  answer: 1
  explanation: A point out of reach has no solution, so the code scales it back onto the reach circle; acos would otherwise get a value above 1.
- question: Why is the crawl statically stable and the trot not?
  options:
    - The crawl keeps three feet down, with the centre of mass inside their triangle; the trot stands on two diagonal feet, a line
    - The crawl is slower
    - The trot uses more servos
  answer: 0
  explanation: A support area needs at least three feet. Two feet only give a line, so the trotting body would tip if it stopped; it stays up by moving.
```
