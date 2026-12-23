---
title: "Odometry: drive to a coordinate"
slug: 01-odometry
order: 1
summary: A 2WD car works out where it is from its wheel encoders and drives to a point 1 m ahead and 50 cm to the left.
durationMinutes: 60
level: intermediate
parts: [l298n, wheel-encoder]
goals:
  - Explain how a quadrature encoder counts wheel turns and tells forward from backward
  - Derive the odometry equations of a differential-drive robot from the wheel distances
  - Write a dead-reckoning loop that keeps x, y and heading up to date
  - Calibrate the wheel size and track width from a test run, and say why odometry drifts
---

A robot that knows where it is can go somewhere on purpose. Outdoors it can use GPS; indoors, the simplest way is **odometry**: count how far each wheel has turned and add the small moves up. Robot vacuum cleaners, warehouse carts and Micromouse robots all do this, usually helped by a gyro or a camera.

Your car is the 2WD car from the line follower, with an encoder disc on each motor shaft. The target is a red cross 1 m ahead of the start and 50 cm to its left. There is nothing on the floor for the car to see: it gets there only by counting.

### How a wheel encoder works

The encoder disc has 20 slots. An infrared gate on each side of the disc gives two outputs, **A** and **B**, placed a quarter of a slot apart. As the wheel turns, A and B make square waves, one a quarter period behind the other (this is called **quadrature**).

- Count every change of A: 2 changes per slot, 40 counts per wheel turn.
- At each change of A, look at B. If A and B are now different, the wheel turns forward; if they are equal, backward.

So the counts go up driving forward and down driving backward. A plain single-channel encoder cannot tell the two apart.

### From counts to distance

A 65 mm wheel rolls π × 6.5 cm = 20.42 cm per turn. With 40 counts per turn, one count is 20.42 / 40 = **0.5105 cm**.

## Step 1: Wire the encoders

Each encoder has VCC, GND, A and B. Power is already wired. Connect the signals:

| Encoder pin | Board pin | Why this pin                                  |
| ----------- | --------- | --------------------------------------------- |
| encL A      | D2        | an external interrupt pin (INT0)              |
| encL B      | D6        | any digital pin, read inside the interrupt    |
| encR A      | D10       | a pin-change interrupt pin (PCINT2 on port B) |
| encR B      | D13       | any digital pin                               |

The Uno has only two external interrupt pins, D2 and D3, and D3 is taken by the L298N's ENB. So the right encoder uses a **pin-change interrupt**: the chip can watch any pin of port B (D8 to D13) and run one interrupt routine when one of them changes. The starter sketch already has both interrupt routines; read `countLeft()` and `ISR(PCINT0_vect)` to see the forward/backward rule from above in code.

**Hint:** If the car drives but the counts never change, check that A (not B) of each encoder goes to D2 and D10. Only A triggers an interrupt.

## Step 2: Update the pose

The car's **pose** is its position (x forward from the start, y to the left, in cm) and its heading θ (counter-clockwise, in radians). Every few milliseconds, read both counters and work out how far each wheel rolled since last time:

d_L = ΔcountsL × 0.5105 cm, d_R = ΔcountsR × 0.5105 cm

For a short move the car is on an arc. Its centre moves the average distance, and it turns by the difference over the track width b, the distance between the wheels:

d = (d_L + d_R) / 2, Δθ = (d_R − d_L) / b

Then move along the average heading of the step:

x += d · cos(θ + Δθ/2), y += d · sin(θ + Δθ/2), θ += Δθ

Write it in `updatePose()`:

```cpp
void updatePose() {
  long l, r;
  readTicks(l, r);
  float dl = (l - lastL) * CM_PER_TICK;
  float dr = (r - lastR) * CM_PER_TICK;
  lastL = l;
  lastR = r;
  float d = (dl + dr) / 2;
  float dTheta = (dr - dl) / TRACK_CM;
  px += d * cos(theta + dTheta / 2);
  py += d * sin(theta + dTheta / 2);
  theta += dTheta;
}
```

`readTicks()` copies both counters with interrupts off, so an interrupt cannot change a `long` half way through the copy (the Uno reads a `long` one byte at a time).

Check the signs with a thought experiment: the right wheel rolls 1 cm, the left 0. Then d = 0.5 cm and Δθ = +1/17 rad, a small turn to the left. Counter-clockwise is positive, as it should be.

**Hint:** Using θ + Δθ/2 instead of θ is the midpoint rule. With the old θ the error grows in every turn; try both and print the pose.

## Step 3: Drive to the target

Now use the pose. Each loop, work out the distance and the direction to the target:

```cpp
void loop() {
  updatePose();
  float dx = TARGET_X - px, dy = TARGET_Y - py;
  float distance = sqrt(dx * dx + dy * dy);
  float error = atan2(dy, dx) - theta;
  while (error > PI) error -= 2 * PI;
  while (error < -PI) error += 2 * PI;
  if (distance < 2) {
    drive(0, 0);
    Serial.println("arrived");
    while (true) {}
  }
  int turn = constrain(error * 300, -120, 120);
  int speed = abs(error) > 0.3 ? 0 : constrain(distance * 6, 70, 170);
  drive(speed - turn, speed + turn);
  delay(5);
}
```

Walk through it:

- `atan2(dy, dx)` is the direction to the target, −π to π. Subtracting θ gives how far the car must still turn. The two `while` lines wrap the error into −π to π, so the car never turns 350° right instead of 10° left.
- The car turns on the spot while the error is over 0.3 rad (17°), then drives forward and keeps steering. It slows down near the target so it does not overshoot.
- It stops within 2 cm, by its own count.

```blocks
title Odometry go-to-target loop
row enc:"encoders A/B" -> isr:"interrupt counts" -> pose:"updatePose()" -> st:store:"x, y, θ" -> ctl:"heading to target" -> drv:"drive(L, R)" -> car:plant:"car"
row tgt:io:"target (100, 50)"@4
edge tgt -> ctl
back car -> enc "wheel turns"
```

The checker runs your car for 10 s and checks where it really is, from the physics, not from your variables. It must be still and within **5 cm** of the cross. The serial monitor prints the pose the car believes; compare it with the telemetry in the Sandbox tab.

```simulator
solution
```

**Hint:** If the car turns the wrong way and spins, a sign is swapped: either `theta += dTheta` became `-=`, or the `turn` goes the wrong way into `drive`.

## Step 4: Calibrate

Run the solution, and look at the true position in the telemetry. Your car believes it reached (100, 50) but may really be a few cm off. Two numbers decide that:

- **CM_PER_TICK** sets every distance. A wheel 1 mm smaller than you think makes every distance 1.5% long.
- **TRACK_CM** sets every turn. The wheel centres on this car are 15 cm apart, but its wide rubber tyres touch the floor over a patch, and in a turn the patch scrubs. The car turns as if its wheels were about 17 cm apart. With b = 15 cm the car under-estimates each turn and ends about 6 cm from the cross.

Real robots calibrate both. A simple test: spin the car on the spot 10 turns (watch the telemetry heading), then set b = (counts_R − counts_L) × CM_PER_TICK / (10 × 2π). Then drive 2 m straight against a tape measure to fix CM_PER_TICK.

### Common mistakes

- **Wrong wheel size.** A 60 mm wheel in the code: the car believes it went 8% less far than it did, so it overshoots.
- **Track width from the ruler.** The car stops a few cm off to the side after its first turn.
- **Reading the counters without `noInterrupts()`.** Once in a while a count jumps by 256 and the pose jumps with it.
- **Forgetting to wrap the angle.** The car spins the long way round when the target crosses behind it.

**Hint:** Calibrate one number at a time, and test turns and straight lines separately.

## Step 5: Going further

- **Why it drifts.** Every count has an error of up to half a count, and every small heading error turns into a growing sideways error as the car drives on. After a few metres odometry alone is off by centimetres; after a few hundred metres by metres. Combine it with a gyro (the Micromouse lesson does) or with landmarks.
- **Drive a square.** Visit four corners and come back. How far from the start does the car end? That is your odometry error after a 4 m loop.
- **Speed control.** Use the encoder counts per 50 ms as a speed and hold both wheels at the same speed with a PI controller. The car then drives straighter, even with one weaker motor.

**Hint:** Turn on the Path trail overlay to compare the true path with where the car believed it went.

## Quiz

```yaml
- question: An encoder disc has 20 slots and the sketch counts every change of channel A. How many counts is one wheel turn?
  options:
    - "20"
    - "40"
    - "80"
  answer: 1
  explanation: Each slot makes A rise once and fall once, so there are 2 changes per slot and 40 per turn.
- question: Why does a quadrature encoder have two channels, A and B?
  options:
    - To count twice as fast
    - To tell forward from backward, from which channel changes first
    - So one can fail without losing the count
  answer: 1
  explanation: B is a quarter of a slot behind A. Whether A and B are equal just after A changes tells the direction.
- question: In one update the left wheel rolls 2 cm and the right wheel 4 cm, with a 17 cm track. How much does the car turn?
  options:
    - About 0.12 rad to the left
    - About 0.12 rad to the right
    - About 0.35 rad to the left
  answer: 0
  explanation: "Δθ = (d_R − d_L) / b = (4 − 2) / 17 ≈ 0.118 rad. Positive is counter-clockwise, to the left."
- question: Why does odometry alone drift over a long drive?
  options:
    - The battery runs down
    - Small errors in every step, especially in heading, add up and are never corrected
    - The encoder loses counts when the wheel turns fast
  answer: 1
  explanation: Odometry adds up small moves with nothing outside to check them against, so the errors add up too. A heading error grows into a sideways error.
```
