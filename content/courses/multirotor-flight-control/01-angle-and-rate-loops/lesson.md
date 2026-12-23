---
title: "Cascaded control: the angle loop and the rate loop"
slug: 01-angle-and-rate-loops
order: 1
summary: "Build the two-loop attitude controller every flight controller uses, and see why one loop is not enough when motors and ESCs lag."
durationMinutes: 75
level: advanced
parts: [esc, mpu6050, vl53l0x]
goals:
  - Explain a cascade controller and why the inner loop must be faster than the outer one
  - Write an angle loop that asks for a rotation rate and a rate loop that turns it into motor differences
  - Estimate the delays in the loop (ESC frame, motor lag) and see their effect on stability
  - Recognise a wrong PID from how the drone fails, and tune the two loops one at a time
---

On the test rig a single PID on the angle was enough: the bar had one axis, small props and a lot of friction in its bearing. A free-flying quad has none of that. It sits in the air with nothing to damp it, its 10" props take 50 ms to change speed, and each ESC only hears a new command every 20 ms. A single angle loop strong enough to hold it level will oscillate through those delays. Every flight controller, from a toy to an autopilot, solves this with a **cascade**: two loops, one inside the other.

The drone is the 450 quad. The sketch has everything but the two lines that compute the roll and pitch corrections.

### The cascade

- The **outer loop** (angle loop) compares the angle you want with the angle the filter measures, and asks for a **rotation rate** to fix it: "you are 5° tilted right, roll left at 15°/s".
- The **inner loop** (rate loop) compares the rate asked for with the rate the gyro measures, and moves thrust between motors to get it.

```blocks
title Cascaded angle and rate control
row in:io:"want angle" -> s1:sum -> kp:"ANGLE_KP" -> r:io:"want rate" -> s2:sum -> rkp:"RATE_KP" -> mix:"mixer" -> mot:"motors" -> drone:plant:"drone"
back drone -> s2 "rate (gyro)"
back drone -> s1 "angle (filter)"
note s1 "angle error"
note s2 "rate error"
```

Why it works: the rate loop sees the gyro directly, with no filter and no integration, so it reacts at once to any disturbance. It turns the drone into something simple for the outer loop: "a thing that turns at the rate I ask". The outer loop then only needs a P gain: the rate it asks for is proportional to the angle error, and a rate that shrinks as the error shrinks brings the angle in smoothly, like a well-damped spring.

In code:

```cpp
float r = pidStep(rollRateP, ANGLE_KP * (wantRoll - roll) - rollRate, 0, dt);
```

`ANGLE_KP * (wantRoll - roll)` is the wanted rate; minus `rollRate` is the rate error; `rollRateP` (P only here, Kp = 0.0012) turns it into a throttle difference for the mixer.

### Gains in units

The gains have units, which helps you pick them. ANGLE_KP = 3 means 3 °/s of rotation per degree of error: a 5° tilt is corrected at 15 °/s, so it takes about a third of a second (1 / 3 s, the outer loop's time constant). The rate gain 0.0012 is throttle per °/s: a 50 °/s spin gives a 0.06 throttle difference, about a sixth of hover throttle.

### Delays and stability

Count the delays in the inner loop: the ESC reads a pulse every 20 ms (10 ms on average), the motor reaches 63% of a new speed in 50 ms, and the loop itself runs every 6 ms. Together that is about 65 ms between "the gyro saw a turn" and "the thrust changed". If the loop gain is so high that it over-corrects within 65 ms, the correction arrives late, pushes too far, and the drone oscillates, faster and wider until it flips. Raising a gain makes a loop faster only up to that limit.

The rule of thumb: tune the inner loop first, as high as it goes without oscillating, then the outer loop at a few times slower.

### The yaw axis

Yaw only has a rate loop here: `y = -0.004 * yawRate` damps any spin. The quad does not need to hold a heading to hover, and yaw is the weakest axis (lesson 2 of Drone basics).

## Step 1: Fly the start project

Run the start project. `r` and `p` are both 0, so nothing corrects roll or pitch. The quad climbs straight on its altitude loop, then the smallest tilt (a gust, sensor noise) grows and it tips over.

**Hint:** Watch roll and pitch in the live plot: they start at zero and wander off with nothing to bring them back.

## Step 2: Write the cascade

Replace the two zeros with the two loops:

```cpp
float r = pidStep(rollRateP, ANGLE_KP * (wantRoll - roll) - rollRate, 0, dt);
float p = pidStep(pitchRateP, ANGLE_KP * (wantPitch - pitch) - pitchRate, 0, dt);
```

`wantRoll` and `wantPitch` are 0 for a hover; in the GPS lesson they will lean the drone toward a waypoint.

Run it. The quad climbs to 1 m and sits there within a degree or two of level. The checker wants 1 m ± 10 cm for 10 s and never more than 15° of tilt.

```simulator
solution
```

**Hint:** If the quad wobbles faster and faster, a sign is wrong: the rate error must be wanted rate minus measured rate.

## Step 3: Break it on purpose

Learn the failure modes, because you will meet them on real drones:

1. **Angle loop only.** Drop the `- rollRate` and `- pitchRate`. Now the motor difference is proportional to the angle alone, with nothing to brake the turn. The quad swings through level and oscillates with growing swings until it flips. Without damping, a single P loop on angle can never hold a free-flying multirotor.
2. **A wrong sign.** Make the roll rate gain −0.0012. Each wobble is reinforced instead of damped, and the quad flips over within a second of leaving the ground.
3. **Too much rate gain.** Make it 0.005, four times higher. The rate loop now over-corrects within the 65 ms delay: the quad buzzes, rocks and falls out of its altitude hold.

Put the solution back before you check your work.

**Hint:** Telling the three apart: no damping gives slow swings that grow; a wrong sign flips at once; too much gain gives a fast buzz.

### Common mistakes

- **Rate error with the wrong sign.** `rollRate - want` instead of `want - rollRate` turns damping into amplification.
- **Mixing up rate units.** The gyro reads degrees per second; if your angle is in radians the angle loop asks for a rate 57 times too small.
- **An integral on the rate loop that winds up on the ground.** Real flight controllers reset it until take-off; this sketch uses no rate integral at all.
- **Tuning both loops at once.** Change the inner gain first; the outer loop's best gain depends on it.

## Step 4: Going further

- Try ANGLE_KP = 1 and 8. Push the quad with a gust (raise the world's `gust` in the World tab): which recovers faster, and which overshoots?
- Add a small rate D term: `Pid rollRateP = {0.0012, 0, 0.00002, 0, 0};` and pass the change of the rate error as `de`. What happens to the buzz at high P?
- Hold a heading: add a yaw angle loop using an integrated `yawRate`, so a gust that turns the quad is turned back.

**Hint:** For the yaw angle, integrate `yawRate * dt` into a heading, just as the filter does for roll before the accelerometer correction.

## Quiz

```yaml
- question: In a cascade controller, what does the outer (angle) loop output?
  options:
    - A motor throttle
    - A wanted rotation rate for the inner loop
    - A battery voltage
  answer: 1
  explanation: The angle loop turns an angle error into a rate to rotate at; the rate loop turns the rate error into motor differences.
- question: Why can a single P loop on the angle not hold a free-flying quad?
  options:
    - It has nothing to brake the rotation, so with motor and ESC delays every swing overshoots more
    - The angle cannot be measured
    - P loops are too slow for drones
  answer: 0
  explanation: Damping comes from acting on the rate. The rate loop provides it, measured straight from the gyro.
- question: A quad flips over within a second of take-off, every time, in the same direction it first tilts. What is most likely wrong?
  options:
    - The battery is low
    - A sign in the rate loop or the mixer, so corrections push the tilt further
    - The angle gain is a little too low
  answer: 1
  explanation: A wrong sign turns negative feedback into positive feedback. Low gains make a drone sluggish, not flip at once.
- question: About how long does it take from a gyro reading to a change in thrust here?
  options:
    - About 1 ms
    - About 65 ms (ESC frame, motor time constant, loop time)
    - About 2 s
  answer: 1
  explanation: 10 ms average wait for the next ESC pulse, 50 ms of motor lag to 63%, and a few ms of loop. Gains must be low enough not to over-correct within that time.
```
