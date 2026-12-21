---
title: "Ball turret: flywheels, projectiles and air drag"
slug: 05-ball-turret
order: 5
summary: A pan-tilt turret spins up two flywheels and fires three foam balls onto a target 2 m away, with the launch speed, the flight with air drag and the roll all worked out.
durationMinutes: 60
level: advanced
parts: [l298n, servo]
goals:
  - Explain how a flywheel launcher sets a ball's speed, and why it must spin up first
  - Compute a projectile's range in a vacuum, and say why a light ball falls short
  - Estimate air drag on a sphere with F = ½·ρ·C_d·A·v²
  - Tell which of speed and angle matters most for a short, low shot
---

A ball turret aims with two servos, a **pan** (left and right) and a **tilt** (up and down), and fires with two **flywheels**: wheels spinning in opposite directions with a gap a little narrower than the ball. A third servo pushes a ball into the gap; the wheels grab it and throw it out. Toy foam-dart blasters, tennis-ball machines and robot competition shooters all work this way.

The turret here has an MG996R pan servo on D3, an MG996R tilt servo on D5, an SG90 feed servo on D6, and two 130 motors on the L298N's channel A for the flywheels (ENA on D11). A red target 60 cm across lies on the floor, 2 m ahead. It fires three 40 mm foam balls of 3 g each.

### Launch speed from the flywheels

A ball pinched between two wheels leaves at about the speed of their rims, minus what is lost as it squashes and slips. With ω the wheels' angular speed and r their radius:

v₀ = η · ω · r

with η the share of rim speed the ball keeps, about 0.5 for foam. The 130 motors spin at about 1047 rad/s (10 000 rpm) at full power. At `analogWrite(ENA, 90)`, 35% duty, they reach 0.35 × 1047 ≈ 370 rad/s, so the 20 mm wheels' rims move at 7.4 m/s and the ball leaves at about **3.7 m/s**.

### Spin-up

The wheels do not reach that speed at once. A motor with a heavy wheel speeds up like a first-order system:

ω(t) = ω_final · (1 − e^(−t/τ))

with τ = 0.4 s here. After 0.3 s the wheels are at 1 − e^(−0.75) ≈ 53% of their speed; after 1.5 s (almost 4 τ) at 98%. Each ball also takes energy from the wheels (½·m·v₀²), so they need a moment to recover between shots. The sketch waits 500 ms between them.

### The flight: vacuum first

Without air, a ball thrown at speed v₀ and angle θ from the ground lands at

R = v₀² · sin(2θ) / g

At 3.7 m/s and 10°, R = 3.7² × sin 20° / 9.81 ≈ 0.48 m. The muzzle is 13 cm up, which adds a bit: about 0.83 m before the ball touches the floor.

### Air drag

A 40 mm foam ball is light for its size. Air pushes back on it with

F = ½ · ρ · C_d · A · v²

with ρ = 1.204 kg/m³ the air's density, C_d ≈ 0.47 for a sphere, and A = π·r² = 1.26 × 10⁻³ m² its cross-section. At 3.7 m/s that is about 4.9 mN, 16% of the ball's 29 mN weight. In this short flight the ball loses about a tenth of its speed in the air and flies 0.85 m instead of 0.83 m in a vacuum (the drag slows it, but it also left a little higher).

At three times the speed the drag is nine times as big: a fast foam ball is slowed down much more. Its **terminal velocity**, where drag equals weight, is √(m·g / (½·ρ·C_d·A)) ≈ 9 m/s.

### The roll

A foam ball does not stop where it lands. It bounces a little and rolls, slowed by rolling resistance: a force of C_rr·m·g against the motion, C_rr ≈ 0.3. Landing at about 3.3 m/s, it rolls

s = v² / (2 · C_rr · g) = 3.3² / (2 × 0.3 × 9.81) ≈ 1.85 m

That is an upper bound: the first bounce on landing takes some of the speed, so the real roll is shorter. In the sandbox the three balls land about 0.85 m out and stop between 2.0 and 2.1 m from the turret, inside the red target (2 m away, 30 cm radius). So most of this shot is the **roll**, not the flight.

## Step 1: Wire the feed servo

The flywheels and the aiming servos are wired. Connect the feed servo (servo 3): **PWM** to **D6**, V+ to 5V, GND to GND.

Why is ENA on D11 and not D9? `Servo.h` takes over Timer1, which also makes the PWM on D9 and D10. With a servo attached, `analogWrite(9, …)` stops working. D3, D5, D6 and D11 run from other timers.

**Hint:** The step check looks at the feed servo's signal and the flywheels' ENA.

## Step 2: Spin up and aim

`setup()` attaches the servos, aims the tilt 10° up and starts the flywheels:

```cpp
tilt.write(90 + 10);
digitalWrite(IN1, HIGH);
digitalWrite(IN2, LOW);
analogWrite(ENA, 90);   // flywheels at 35%
delay(1500);            // spin up: about 4 time constants of 0.4 s
```

The 1.5 s wait is the spin-up from above. Fire earlier and the balls leave too slowly.

**Hint:** In the Telemetry panel, `l298n1:A` is the flywheels' duty, 0.35.

## Step 3: Feed one ball

Write `fire()`: swing the feed servo past 90° to push one ball in, then back.

```cpp
void fire() {
  feed.write(150);  // push one ball between the wheels
  delay(300);
  feed.write(30);
  delay(500);
}
```

The launcher fires each time the feed servo's pulse rises past 1500 µs (90°). Waiting 300 ms lets the SG90 swing all the way (120° at 0.1 s per 60°); the 500 ms back at 30° lets the flywheels recover.

```simulator
solution
```

When you check your work, all three balls must end in the red target.

**Hint:** If no ball ever leaves, `fire()` never takes the feed servo past 90°.

### Common mistakes

- **Firing before spin-up.** At 0.3 s the wheels are at half speed; the balls trickle out and stop under the turret.
- **Too much power.** At 43% (`analogWrite(ENA, 110)`) the balls leave about 20% faster, and the roll grows with the square of the speed: they stop 2.7 m out, past the target.
- **Trusting the vacuum formula for a long shot.** For this short, slow shot drag changes little. Fire twice as fast and the vacuum formula overshoots by a lot.
- **D9 for ENA.** With Servo.h, D9's PWM stops: the flywheels never spin.

### Exercises

1. Change the tilt to 15° and run it. The checker still passes. Why does the angle matter so little here? (Hint: compare the air distance with the roll.)
2. Work out the flight distance in a vacuum at 5 m/s and 10° (`analogWrite(ENA, 122)` gives about that), then watch where the ball first lands in the sandbox. How far off is the vacuum formula now?
3. Make the turret sweep: fire one ball at pan 80°, one at 90° and one at 100°. Where do they land?

## Step 4: Going further

- **Aiming with drag.** Solve the flight with drag numerically: step the velocity and position forward by 1 ms at a time, with a = g − (k/m)·|v|·v. Search for the angle that lands at a given distance. This is how real ballistics tables are made.
- **Spin.** Real flywheels rarely spin at exactly the same speed. The difference puts spin on the ball, and the Magnus effect curves its path. The sandbox does not model it.
- **Closed loop.** Add a sensor that measures the flywheel speed, and fire only when it is back up to speed.

**Hint:** For the numerical flight, start with dt = 0.001 s and check that halving it changes the range by less than 1 cm.

## Quiz

```yaml
- question: How fast does a ball leave if the rims move at 7.4 m/s and the ball keeps half the rim speed?
  options:
    - 3.7 m/s
    - 7.4 m/s
    - 14.8 m/s
  answer: 0
  explanation: "v₀ = η·ω·r = 0.5 × 7.4 m/s = 3.7 m/s."
- question: Why does the sketch wait 1.5 s before firing?
  options:
    - The flywheels need about four time constants of 0.4 s to reach full speed
    - The servos need to warm up
    - The target appears after 1.5 s
  answer: 0
  explanation: "After 1.5 s the wheels are at 1 − e^(−3.75) ≈ 98% of their final speed."
- question: How does the drag force on the ball change if it flies three times as fast?
  options:
    - It is three times as big
    - It is nine times as big
    - It stays the same
  answer: 1
  explanation: Drag grows with the square of the speed, F = ½·ρ·C_d·A·v².
- question: Why does a steeper aim of 15° still hit this target?
  options:
    - Most of the distance is the roll after landing, which depends on the speed more than the angle
    - The tilt servo cannot reach 15°
    - Drag cancels the angle exactly
  answer: 0
  explanation: The ball flies under a metre and rolls the rest. Speed sets the roll, so the angle changes the total only a little.
```
