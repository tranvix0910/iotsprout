---
title: "Rocker-bogie rover on Mars"
slug: 02-rocker-bogie
order: 2
summary: A six-wheel rocker-bogie rover drives across a seeded Mars rock field, holding its heading with the compass and corner steering, with all six wheels on the ground.
durationMinutes: 60
level: intermediate
parts: [l298n, qmc5883l, servo]
goals:
  - Explain how a rocker-bogie suspension keeps six wheels on rough ground without springs
  - Explain what the differential between the two rockers does
  - Steer a six-wheeler with four corner servos so it turns about its middle
  - Hold a heading with a compass on rough ground, and read the wheels-on-ground check
---

NASA's Sojourner, Spirit, Opportunity, Curiosity and Perseverance all roll on a **rocker-bogie**: six wheels on two pairs of hinged arms, with no springs at all. It can climb a rock about as tall as its wheel and keeps every wheel on the ground while it does.

Your rover is a 1/10 hobby build: six N20 motors with 80 mm tyres (the three left wheels on the L298N's channel A, the three right on channel B), four MG90S servos that steer the corner wheels, and a QMC5883L compass on a mast. The sandbox is a 4 × 4 m field of red sand with seeded rocks up to 3.5 cm high. The finish line is 2 m east of the start.

### How the suspension works

On each side, a **rocker** arm pivots on the body. Its front end carries the front wheel; its back end carries a **bogie**, a smaller arm that pivots in the middle and carries the middle and rear wheels.

- When the front wheel climbs a rock, the rocker tips up about its pivot, and the bogie end goes down: the other two wheels on that side stay on the ground.
- When the middle wheel climbs, the bogie tips about its own pivot, and the rear wheel stays down.

Every joint is free, so the arms just follow the ground. Each wheel carries roughly its share of the weight all the time, which is what traction needs on loose sand.

### The differential

If both rockers were free on their own, the body could tip back and fall onto the ground between them. A **differential** links the two rockers so that when one tips up by an angle θ, the other tips down by θ. The body then pitches by their average: half the rise of the climbing wheel. On Curiosity it is the bar you can see across the top of the deck. In the simulation the link is a stiff torsion spring with a damper between the two rocker angles (`packages/world`, `forces/differential.ts`).

The rover steers its corners toward a compass heading:

```blocks
title Rover heading control
row want:io:"heading to the goal" -> s:sum -> ctl:"steer angle" -> srv:"4 corner servos" -> rover:plant:"rocker-bogie rover"
row drv:"L298N: 6 wheels"@3
edge drv -> rover
back rover -> s "QMC5883L heading"
```

## Step 1: Read the starter

The circuit is complete: the L298N drives the six motors (three in parallel on each channel), the servos are on D10 to D13, the compass on I2C. Read the sketch:

- `compassHeading()` is the same as in the GPS lesson.
- `steer(angle)` turns the front corners by the angle and the rear corners the opposite way. The rover then turns about its middle wheels, in a circle half as wide as if only the front wheels steered.
- `MISSION_MS` stops the rover after 7.5 s. It has no odometry: at about 0.35 m/s over the rocks it is past the finish by then.

**Hint:** Servos read 90 as straight. `steer(10)` sends 80 to the front servos and 100 to the rear ones.

## Step 2: Why steer the corners?

A six-wheeler could steer like a tank, left side slower than right. On loose ground the middle wheels then drag sideways and dig in, and the motors must push the dragging wheels. Steering the corners makes every wheel roll along its own circle, so nothing scrubs. Perseverance can also turn all four corner wheels inward and spin on the spot.

For small heading errors a proportional steer is enough: e degrees off, steer by −1.5 × e degrees (limited to ±25°).

**Hint:** The compass grows clockwise. If the rover drifts north of east, its heading is less than 90°, `e` is negative, and it must turn right: a positive steer.

## Step 3: Drive across the rocks

Write `loop()`:

```cpp
void loop() {
  if (millis() > MISSION_MS) {
    drive(0, 0);
    return;
  }
  float e = compassHeading() - TARGET;
  while (e > 180) e -= 360;
  while (e < -180) e += 360;
  steer(-e * 1.5);
  drive(200, 200);
  delay(20);
}
```

The checker runs the rover for 9 s and checks three things:

- it crosses the green finish line 2 m east of the start;
- **at least six wheels touch the ground 90% of the time** from 0.5 s on, measured from the physics contacts;
- it never tilts more than 25°.

Watch the Sandbox tab with the Centre of mass overlay: the arms swing over the rocks while the body barely moves.

```simulator
solution
```

**Hint:** If the rover swings wider and wider and misses the finish, the steering sign is swapped: use `-e`.

### Common mistakes

- **Steering sign swapped.** Every drift is made worse; the rover turns away and misses the finish.
- **Too gentle.** `drive(70, 70)` cannot push the rover over the bigger rocks before time runs out.
- **Too much steering gain.** The corners flick left and right on every rock, because the compass sees a little roll as a heading change.

## Step 4: Going further

- **Compare with a car.** Load the 2WD car into this sandbox in the Robot tab and drive it east: its caster and wheels leave the ground over the rocks, and it gets stuck where the rover rolls on.
- **Tilt compensation.** On rough ground the compass tilts with the body. With an MPU6050, measure pitch and roll and rotate the magnetic field back to level before `atan2`.
- **Find the finish.** Add a GPS and drive to a waypoint, as in the previous lesson, instead of stopping on time.
- **Point turns.** Turn the four corners to about 45° (front inward, rear outward), run the left side backward and the right forward, and the rover spins on the spot.

**Hint:** Turn on the Centre of mass and Path trail overlays to compare the rover and the car on the same rocks.

## Quiz

```yaml
- question: The left front wheel climbs a 4 cm rock. What keeps the left middle and rear wheels on the ground?
  options:
    - Springs push them down
    - The rocker tips about its pivot, so its bogie end goes down with them
    - The motors push harder
  answer: 1
  explanation: A rocker-bogie has no springs. The free rocker and bogie joints let the arms follow the ground.
- question: What does the differential between the two rockers do?
  options:
    - It shares the motor power between the sides
    - It makes the rockers tip equal and opposite, so the body pitches by their average and does not fall back
    - It locks the rockers on flat ground
  answer: 1
  explanation: Without it the body could rotate freely between the rockers. The differential holds it at the average of the two.
- question: Why does the rover steer its corner wheels instead of turning like a tank?
  options:
    - Turning like a tank is not possible with six wheels
    - So every wheel rolls on its own circle and no wheel drags sideways in loose sand
    - It needs fewer motors
  answer: 1
  explanation: Skid steering drags the wheels sideways. Steered corners let every wheel roll.
- question: The compass reads 80° and the target is 90°. What does steer(-e * 1.5) do?
  options:
    - Steers 15° to the right
    - Steers 15° to the left
    - Does nothing
  answer: 0
  explanation: "e = 80 − 90 = −10, so steer(15): positive is to the right, back toward east."
```
