---
title: "Tricopter: yaw with a tilting tail rotor"
slug: 06-tricopter-yaw
order: 6
summary: "Three rotors cannot cancel their own twist. Tilt the tail motor with a servo to balance it, hold the nose steady, and turn 90° on command."
durationMinutes: 75
level: advanced
parts: [esc, mpu6050, vl53l0x, servo]
goals:
  - Explain why a tricopter needs a servo to control yaw and a quad does not
  - Work out the side force and yaw torque of a tilted rotor
  - Mix three motors for roll and pitch with unequal arm lengths
  - Write a heading loop on the gyro with an integral that learns the twist to cancel
---

A quadcopter yaws by speeding up its clockwise props and slowing its counter-clockwise ones. Their twists stop cancelling and the frame turns. A tricopter cannot do that. With three props, two spin one way and one the other, so their twists never cancel by themselves. The answer, used on tricopters since the early days of the hobby, is to mount the tail motor on a servo. Tilting the tail motor sideways points part of its thrust sideways, and that pushes the tail round.

The drone is a Y3 tricopter: two 2212 motors with 10" props at the front (front left on D9, clockwise; front right on D10, counter-clockwise) and a third on the 200 mm tail boom (D11, counter-clockwise). The tail motor sits on an MG90S servo (D3) that tilts it about the boom. There is an MPU6050, a downward VL53L0X and a 3S 2200 mAh pack. It weighs 610 g and has a thrust-to-weight ratio of 4.9.

### The twist that never cancels

Each prop twists the frame against its own spin with a torque Q = k_Q · ω². At hover the front left spins clockwise and twists the frame counter-clockwise. The other two spin counter-clockwise and twist it clockwise. Two against one: the frame turns clockwise unless something stops it.

### What a tilted rotor does

Tilt the tail rotor by an angle δ about the boom. Its thrust T now has a sideways part T · sin δ, pushing at the tail, 200 mm behind the centre. That is a yaw torque of

τ = T · sin δ · 0.2 m

The tail carries about a third of the 6 N weight, so T ≈ 2.2 N. At δ = 4° that gives 2.2 × 0.07 × 0.2 = 0.03 N·m, about the unbalanced twist of one prop at hover. So the tail sits tilted 4° even when hovering still, and more tilt one way or the other turns the frame.

The upward part is T · cos δ. At 4° that is 99.8% of T, so the tilt costs almost no lift.

### Mixing three motors

Roll: the two front motors work against each other, `+r` on the left and `-r` on the right. Pitch: the front pair against the tail. The front motors are 156 mm ahead of the centre and the tail is 200 mm behind it, so for the frame to balance the tail must push a little harder than each front motor would alone. The sketch gives it 1.11 × the throttle. A pitch command takes thrust from the tail and gives 0.6 of it to each front motor.

### The yaw loop

The gyro's Z axis gives the turn rate `yawRate` (left positive), and integrating it gives the heading turned since take-off. The loop is a cascade:

1. Heading error (wanted minus measured) × 1.5 gives a wanted turn rate, at most 30 °/s.
2. The turn-rate error goes into a PI controller whose output is the tail tilt in degrees, at most ±25°.

The integral matters here. With no heading error the tail still has to sit at about 4° to cancel the unbalanced twist. A P-only loop can only produce that tilt from a steady rate error, so the nose creeps round. The integral learns the 4° and holds it.

```blocks
title Tricopter yaw cascade
row in:io:"wanted heading" -> s1:sum -> kh:"× 1.5, ≤ 30 °/s" -> r:io:"wanted rate" -> s2:sum -> pi:"PI, ≤ ±25°" -> servo:"tail servo D3" -> tri:plant:"tricopter"
back tri -> s2 "yawRate (gyro)"
back tri -> s1 "heading (∫ gyro)"
note s1 "heading error"
note s2 "rate error"
```

The gyro heading drifts by a few degrees a minute (its bias is calibrated at start-up, but not perfectly). That is fine for a 20 s flight. For long flights, add a compass.

## Step 1: Check the wiring

The tail servo's signal must be on D3 and the tail ESC on D11. Check my work confirms both.

**Hint:** The servo is powered from the Nano's 5 V. On a real drone, power servos from a separate 5 V regulator (a BEC), because a servo under load can pull the Nano's supply down.

## Step 2: Fly without the tail servo

Run the start project. It hovers, but `tail.write(90)` keeps the tail upright. The unbalanced twist spins the frame slowly round, and the turn to 90° never comes. The checker reports the heading off by up to 180°.

**Hint:** Watch "Turn rate" in the Telemetry panel. It settles at a steady value that nothing corrects.

## Step 3: Tilt the tail

Replace `tail.write(90);` with:

```cpp
tail.write((int)(90 + SERVO_SIGN * tiltDeg));
```

Run it. The nose stays within a degree or two of north. At 8 s the frame turns left at up to 30 °/s, slows as it nears 90° and holds there. At 18 s it lands. The checker wants 1 m ± 10 cm, the heading held within 5° before and after the turn, and never more than 15° of tilt.

```simulator
solution
```

**Hint:** If it spins faster and faster, the servo is the other way round. Set `SERVO_SIGN` to −1. Real tricopters have a "servo reverse" setting for exactly this.

### Common mistakes

- **Servo reversed.** Every heading error makes the tail push the wrong way. The tricopter spins up, gets dizzy and falls.
- **No integral.** The nose creeps a few degrees per second, and the turn ends short.
- **Too much tilt.** Past about 30° the tail loses lift and the frame pitches nose-up while turning. The sketch limits the tilt to 25°.
- **Equal throttle on all three.** The tail is farther from the centre than the front pair, so equal thrust tips the nose down.

## Step 4: Going further

- Turn 180° instead of 90°. How long does it take at 30 °/s, and does it overshoot?
- Raise the yaw loop's P gain (`yawP`'s first number) from 0.3 to 1 and then 2. When does the yaw loop start to ring, and why?
- Fly a slow circle: a constant wanted rate of 15 °/s with a gentle forward lean.

**Hint:** The servo turns at 60° per 0.1 s and only gets a new pulse every 20 ms. That lag limits how hard the yaw loop can push before it overshoots.

## Quiz

```yaml
- question: Why does a tricopter need a tilting tail motor?
  options:
    - Two props spin one way and one the other, so their twists never cancel; the tilt adds a sideways push that balances them and steers
    - To fly faster forward
    - The servo makes it lighter
  answer: 0
  explanation: With three props the reaction torques cannot cancel, and speed differences alone would also upset roll and pitch.
- question: The tail rotor pushes 2.2 N and is 0.2 m behind the centre. What yaw torque does a 10° tilt give?
  options:
    - About 0.076 N·m
    - About 0.44 N·m
    - About 0.022 N·m
  answer: 0
  explanation: τ = T · sin δ · r = 2.2 × sin(10°) × 0.2 = 2.2 × 0.174 × 0.2 = 0.076 N·m.
- question: Why does the yaw loop need an integral term?
  options:
    - The tail must stay tilted about 4° just to hover still; the integral learns that tilt without a steady error
    - To make the turn faster
    - The gyro needs it
  answer: 0
  explanation: Without it, the tilt that cancels the unbalanced twist only comes from a heading that keeps drifting.
- question: Why does the tail motor get 1.11 × the throttle?
  options:
    - It is farther from the centre of mass than the front pair, so it needs more push for the frame to balance in pitch
    - It has a smaller prop
    - The servo uses some of its power
  answer: 0
  explanation: Torques about the centre must balance, so each motor's thrust times its distance must match on both sides.
```
