---
title: "Parallel parking"
slug: 04-parallel-parking
order: 4
summary: The car measures the gap between two parked cars with a side sonar, then reverses into it in two arcs, a state machine with timed manoeuvres.
durationMinutes: 60
level: advanced
parts: [l298n, servo, hc-sr04]
goals:
  - Measure the length of a gap from a side sonar and the car's speed
  - Work out the two-arc parallel parking path from the turning radius
  - Write a state machine that searches, pulls up and reverses
  - Park between two cars without touching them or the curb
---

Parallel parking is the manoeuvre most learner drivers dread, and one of the first that cars learned to do by themselves. The idea is simple. Drive past the row of parked cars and measure the gaps. When one is long enough, stop beside the car in front of it, then reverse in two arcs: first steering towards the curb so the tail swings in, then away from it so the nose follows and the car straightens.

Open the **Sandbox** tab. The **parking lot** has a curb along the bottom, three parked cars (blue boxes) and a marked space 65 cm long between the first two. The car starts on the left, facing along the row. It carries two HC-SR04 sonars: one on its right side, looking at the parked cars, and one at the back.

### Measuring the gap

The side sonar sees a parked car's side about 15 cm away. In a gap it sees nothing within 20 cm (the curb is low and the sonar looks over it). The sketch drives at constant speed v and notes the time t₀ when the side opens up and t₁ when it closes again. The gap is

gap = v · (t₁ − t₀)

At speed 110 the car drives about 0.27 m/s, so 2.4 s of open side is 0.65 m. A sonar's beam is about 15° wide, so it sees each parked car a little before and after its ends; the measured gap comes out a bit shorter than the real one. That errs on the safe side.

### The two-arc path

At full lock (30°) the car's rear axle drives a circle of radius R = L / tan 30° = 0.18 / 0.577 = 0.31 m. Reversing on one arc through an angle θ and then on the opposite arc through θ moves the car sideways by

d = 2R (1 − cos θ)

and along the road by 2R sin θ. To move 30 cm sideways into the space: 1 − cos θ = 0.30 / 0.62 = 0.48, so θ ≈ 59°, and the manoeuvre takes 2 · 0.31 · sin 59° = 0.53 m of road. Add the car's own length (0.26 m) at the end and the space must be about 0.65 m, 2.5 car lengths. A real car manages with about 1.3 car lengths because its turning circle is larger compared with its length; scale models steer tighter than scale.

The timings that turn this into a sketch, each arc's duration and how far to pull up past the gap, depend on the car's speed and on how the tyres creep. The reference solution's values were found by trying them in the sandbox, which is also how parking assistants are calibrated.

### A state machine

The sketch must do different things at different times: search, measure, pull up, arc one way, arc the other, stop. A **state machine** keeps one variable, `state`, and lets `loop()` do what that state needs and decide when to move to the next one:

| State     | What the car does                         | Next when                                           |
| --------- | ----------------------------------------- | --------------------------------------------------- |
| `SEARCH`  | drive straight, watch the side            | side opens up → `IN_GAP`                            |
| `IN_GAP`  | keep driving, time the gap                | side closes: long enough → `PULL_UP`, else `SEARCH` |
| `PULL_UP` | drive on beside the front car             | after `PULL_UP_MS` → brake, `ARC1`                  |
| `ARC1`    | reverse on full right lock (towards curb) | after `ARC1_MS` → `ARC2`                            |
| `ARC2`    | reverse on full left lock (straighten)    | after `ARC2_MS` or rear sonar < 5 cm → `DONE`       |

```blocks
title Parallel parking states
row search:state:"SEARCH" gap:state:"IN_GAP" pull:state:"PULL_UP" arc1:state:"ARC1" arc2:state:"ARC2" done:state:"DONE"
edge search -> gap "side opens"
edge gap -> pull "long enough"
edge pull -> arc1 "PULL_UP_MS"
edge arc1 -> arc2 "ARC1_MS"
edge arc2 -> done "time or rear < 5"
back gap -> search "too short"
```

## Step 1: Look at the wiring

The two sonars are wired already: the side one (`sonarSide`) on D11 (TRIG) and D12 (ECHO), the rear one (`sonarRear`) on D4 and D5. The servo and the L298N are as before. Each HC-SR04 starts a measurement on a 10 µs TRIG pulse; its ECHO pin then stays HIGH for the sound's round trip, 58 µs per centimetre. `cm()` in the sketch does exactly this with `pulseIn()`.

Run the start project. The car drives along the row, finds the gap, pulls up and stops. Then nothing happens: the reversing states are empty.

**Hint:** Open the serial monitor. The sketch prints `gap` and the length it measured, first for the open space before the first parked car (too short), then for the real gap.

## Step 2: Read the search states

Read `SEARCH` and `IN_GAP` in the sketch. A few details matter:

- The gap length is `(now − gapStart) * CM_PER_MS`, distance from time at the known speed. `CM_PER_MS = 0.027` is 0.27 m/s.
- A gap shorter than `GAP_NEEDED_CM` (55 cm, the 65 cm space minus the sonar's blur) sends the car back to `SEARCH`, to look for the next one.
- `PULL_UP` drives on for 550 ms, so the car stops with its rear axle beside the front car's back bumper, the classic starting point. Then it brakes with a short full-reverse pulse, as in the traffic-light lesson.

**Hint:** If the car never finds a gap, print `side` every loop and check the threshold `CAR_SIDE_CM` (20 cm) lies between the parked cars' 15 cm and the gap's "nothing".

## Step 3: Reverse into the space

Fill in the two arc states:

```cpp
  } else if (state == ARC1) {
    steer(-MAX_STEER);
    drive(-SPEED);
    if (now - t0 >= ARC1_MS) {
      state = ARC2;
      t0 = now;
    }
  } else if (state == ARC2) {
    steer(MAX_STEER);
    drive(-SPEED);
    if (now - t0 >= ARC2_MS || cm(REAR_TRIG, REAR_ECHO) < 5) {
      ...
```

`steer(-MAX_STEER)` is full right lock. Reversing with the wheels turned right swings the car's tail to the right, into the space. After `ARC1_MS` (1 s) the car is at about 40° to the curb with its rear wheels in the space. Full left lock then swings the nose in while the tail keeps going back, and the car straightens. The rear sonar is a safety net: if the car behind is closer than 5 cm, stop at once.

Run it. The car reverses into the space and stops parallel to the curb.

When you check your work, the grader runs 14 seconds and checks that the car **ends inside the space** (a zone along the curb between the two parked cars), that it **never touches** the parked cars or the curb, and that it stays on its wheels.

```simulator
solution
```

**Hint:** If the car ends with its nose sticking out, ARC2 was too short or ARC1 too long. If its tail hits the curb, ARC1 was too long. Change one timing by 200 ms at a time.

### Common mistakes

- **Steering the wrong way in reverse.** Reversing, the tail moves the way the wheels point. Right lock swings the tail right.
- **First arc too long.** At 1.6 s instead of 1 s the tail swings in too far and the right rear wheel hits the curb before the car can straighten. The space is tight: 100 ms more or less moves the tail by about 2 cm.
- **Only one arc.** Staying on right lock turns the car until its corner hits the curb.
- **Counting on the time only.** Timed arcs work for one car at one speed. A real parking assistant measures the car's heading with wheel encoders or an IMU.

## Step 4: Going further

- **Closed loop.** Add an MPU6050 and end each arc on the heading (40° and back to 0°), not on time. The manoeuvre then works at any speed.
- **Perpendicular parking.** The lot has a row of bays at the top, the middle one free. Reverse into it: one arc of 90° on full lock.
- **Reversing a trailer.** Open the **car with trailer** starter. Reversing, the trailer turns away from the car's steering, and a small error grows until it jackknifes. Keeping it straight needs feedback from the hitch angle: steer the car's tail _towards_ where the trailer's tail should go.
- Check the geometry: with R = 0.31 m and θ = 59°, how far along the road does the manoeuvre take? Measure it with the path trail.

**Hint:** Write each new state in the table first, with its "next when" condition, before you code it.

## Quiz

```yaml
- question: The side opens up for 2.4 s while the car drives at 0.27 m/s. How long is the gap?
  options:
    - About 0.11 m
    - About 0.65 m
    - About 2.4 m
  answer: 1
  explanation: "gap = v · t = 0.27 × 2.4 ≈ 0.65 m."
- question: Reversing with the front wheels turned right, which way does the car's tail move?
  options:
    - To the right
    - To the left
    - Straight back
  answer: 0
  explanation: The car turns about a centre on the side the wheels point to. Reversing, the tail swings towards that side, here the curb.
- question: Two arcs of radius R through an angle θ move the car sideways by d = 2R(1 − cos θ). With R = 0.31 m, about what θ moves it 0.30 m?
  options:
    - About 30°
    - About 59°
    - About 90°
  answer: 1
  explanation: "1 − cos θ = 0.30 / 0.62 = 0.48, so cos θ = 0.52 and θ ≈ 59°."
- question: What is a state machine?
  options:
    - A loop that waits with delay() between steps
    - One variable holds what the robot is doing, and the loop does that and decides when to change to the next state
    - A machine that measures the state of the battery
  answer: 1
  explanation: Each state has its own action and its own exit condition, so the loop never blocks and stays easy to follow.
```
