---
title: "Tracks: turn on the spot and climb"
slug: 03-tank-tracks
order: 3
summary: A tank turns by skid steering and climbs with the grip of its tracks. Work out the turn rate and the force a slope needs, then park on top of a ramp.
durationMinutes: 45
level: intermediate
parts: [l298n]
goals:
  - Explain skid steering and why a tracked vehicle turns more slowly than a wheeled one
  - Compute the pull a slope needs and compare it with the grip of the tracks
  - Time a turn on the spot from a measured turn rate
  - Drive a tracked vehicle up a ramp and stop on top
---

Tanks, excavators and many outdoor robots run on **tracks**. A rubber belt loops around a drive sprocket and the vehicle rests on its lower run, so its weight spreads over a long strip instead of a few small tyre patches. That gives grip on soft or steep ground, but turning is harder.

The tank in the **Sandbox** tab has two 200 mm rubber tracks, each driven by a JGA25 gear motor through an L298N (left track on channel A, right on B). Ahead of it is a 15° ramp onto a platform. You drive it: turn once around on the spot, then climb the ramp and park on top.

### Skid steering

A tank has no steering. Like the 2WD car, it turns by running its two tracks at different speeds: left track backward and right forward turns it to the left on the spot. But a track is long: to turn, its front and rear ends must slide sideways over the ground. Friction resists that slide all along the track, so a tank turns more slowly than a wheeled car with the same motors, and turning on the spot takes more power than driving straight. This is **skid steering** (the 4WD car of the first course skids too, less).

In the simulator each track has a belt speed set by its motor. Friction pushes on the belt where it touches the ground, forward for traction and sideways against the slide. You can see the result: at PWM ±200 the tank turns about 115° per second, about one full turn in 3 s.

### Climbing a slope

On a slope of angle θ, gravity pulls the tank back down with the force m·g·sin θ, and presses it into the slope with m·g·cos θ. The tracks can push forward with at most μ·m·g·cos θ (Coulomb friction, coefficient μ). The tank climbs if

μ·m·g·cos θ > m·g·sin θ, that is μ > tan θ

The mass cancels. For a 15° ramp, tan 15° = 0.27, and rubber tracks on the ramp give μ ≈ 1, so there is plenty of grip. The motors must also deliver the force: m·g·sin θ = 0.8 kg × 9.81 × 0.26 ≈ 2 N for this tank, shared by two tracks with a 27 mm sprocket, so 27 mN·m per motor. A JGA25 gives 0.42 N·m at stall, so it is fine, but at low PWM the motors slow down a lot, and a slow climb runs out of time.

The plan the sketch runs, and the physics that decides if it works:

```blocks
title Spin, then climb
row spin:state:"spin on the spot" -> climb:state:"drive up the ramp" -> stop:state:"stop on the platform"
row grip:"grip μ·m·g·cos θ"@1 -> s:sum@2
row grav:"gravity m·g·sin θ"@1
edge grav -> s "−"
```

## Step 1: Look at the tank and the ramp

Open the Sandbox tab. The ramp is 75 cm long and rises 20 cm, to a 50 cm platform. The tank starts 42 cm in front of its foot, facing it. The L298N is wired: ENA (9), IN1 (8) and IN2 (7) for the left track, IN3 (5), IN4 (4) and ENB (3) for the right.

The sketch already has `drive(left, right)`, which takes a speed from −255 to 255 for each track.

**Hint:** In the Robot tab, the tracks are fixed to the hull: they do not turn as wheels do; the belt moves around them.

## Step 2: Turn around, then climb

```cpp
void loop() {
  drive(-200, 200);  // turn on the spot, to the left
  delay(3000);       // about one full turn
  drive(220, 220);   // forward up the ramp
  delay(3500);
  drive(0, 0);
  while (true) {}    // done: stay parked on top
}
```

The turn rate of 115°/s is measured, not computed: try `delay(1000)` and read the heading in the telemetry. 360° / 115°/s ≈ 3.1 s, so 3 s leaves the tank pointing almost straight at the ramp. Then 3.5 s at PWM 220 covers the 40 cm to the ramp, the 75 cm slope and part of the platform.

When you check your work, the checker runs the sketch for 7 seconds and checks that the tank is parked on the platform at the end and never tips over.

```simulator
solution
```

**Hint:** If the tank drives off the other way, the turn was too short: it ended facing away from the ramp. If it stops on the slope, drive faster.

### Common mistakes

- **Turning half a turn.** 1.5 s turns only about 170°: the tank faces away from the ramp.
- **Driving too slowly.** At PWM 90 the motors barely move the tank up the slope and the time runs out halfway.
- **Driving too long.** The platform is 50 cm deep; drive on for too long and the tank falls off its far edge.
- **Expecting a wheeled car's turn rate.** The side friction of the tracks slows the turn; measure it.

## Step 3: Going further

- Measure the turn rate at PWM 100, 150 and 255. Is it proportional to the PWM?
- Turn with one track still and the other forward: the tank pivots around the still track.
- Make the ramp steeper in the World tab until the tank can no longer climb. Compare the angle with atan(μ).
- Add an MPU6050 and stop when the pitch drops back to zero: the tank parks itself however long the ramp is.

**Hint:** Turn on the force overlay: the arrows show each track's traction. On the ramp they point up the slope and grow.

## Quiz

```yaml
- question: Why does a tracked vehicle turn more slowly than a wheeled one with the same motors?
  options:
    - The tracks are heavier
    - The long tracks must slide sideways over the ground to turn, and friction resists that all along them
    - The motors are weaker in reverse
  answer: 1
  explanation: Skid steering drags the ends of each track sideways. Side friction along the whole contact strip opposes the turn.
- question: When can a tracked vehicle climb a slope of angle θ, ignoring motor power?
  options:
    - When μ > tan θ
    - When its mass is large enough
    - Always
  answer: 0
  explanation: "The grip is μ·m·g·cos θ and gravity pulls back with m·g·sin θ. The mass cancels: climb while μ > tan θ."
- question: The tank turns at 115°/s. About how long does one full turn take?
  options:
    - 1.5 s
    - 3.1 s
    - 6 s
  answer: 1
  explanation: 360 / 115 ≈ 3.1 s.
```
