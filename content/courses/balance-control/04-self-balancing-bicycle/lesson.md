---
title: "Self-balancing bicycle"
slug: 04-self-balancing-bicycle
order: 4
summary: Balance a bicycle the way a rider does, by steering into the fall. Work out why steering lifts a leaning bike, why the filter must trust the gyro more while the bike turns, and how a lean loop also steers the bike back onto its course.
durationMinutes: 75
level: advanced
parts: [tb6612, servo, mpu6050]
goals:
  - Explain how steering into a lean brings a bicycle back upright
  - Read the lean (roll) and the turn rate from an MPU6050
  - Explain why a turning robot's accelerometer reads a false lean, and set the complementary filter for it
  - Write a PD loop on the lean that drives a steering servo
  - Hold a course with an outer loop that asks for a small lean
---

A two-wheeled robot like the one in lesson 1 balances front to back: it drives its wheels under its centre of mass. A **bicycle** has to balance side to side, and it has no motor that pushes sideways. Yet a rider stays up without thinking about it. The rider steers.

In the **Sandbox** tab a small robot bicycle stands on a long, flat track. The rear wheel has an N20 gear motor on a TB6612FNG. The front fork turns on a vertical steering axis, driven by an MG90S servo. An MPU6050 sits on the frame, and the battery is on a mast 20 cm up, a few millimetres right of the centre line, as on any real bike that is not perfectly symmetric. Two smooth skids on outriggers catch the bike at about 15° of lean, like training wheels, so it can start from rest. Your sketch must keep it upright and riding straight.

### Why steering lifts a leaning bike

Look at the bike from behind while it leans to the right. Its centre of mass is to the right of the line where the tyres touch the ground, so gravity pulls the top further right. To stop the fall, the tyres must get back under the centre of mass. Steer right, and the front wheel runs off to the right. The rear wheel follows it. The line of contact moves right, under the bike, and the bike comes back up.

There is a second way to see it. A bike that turns right is pushed to the left by the turn's **centripetal force** (in the bike's own frame it feels a pull outward, to the left). That pull tips it back to the left. So steering into the fall always rights the bike, as long as it moves forward. Standing still, steering does nothing, which is why you cannot balance a bicycle that does not move.

For a turn of radius r at speed v, the sideways acceleration is a = v²/r. For a small steering angle δ and a wheelbase L, the radius is about r = L/δ, so a ≈ v²·δ/L. The bike's lean φ has a falling acceleration of about (g/h)·φ, where h is the height of the centre of mass. The steering wins when v²·δ/L > g·φ, so the controller must steer by an angle that grows with the lean:

δ = K_p·φ + K_d·φ̇

The faster the bike rides, the smaller the steering it needs. That is why a fast bike feels steady and a slow one wobbles.

### What the IMU reads on a turning bike

In lesson 1 the accelerometer gave a good long-term angle: standing still, it only measures gravity. A bike that turns feels the centripetal acceleration too. In a turn to the right at 0.9 m/s with a 1 m radius, that is 0.8 m/s², about 5° of false lean, and it points the wrong way: the turn pushes the bike outward, so the accelerometer says "leaning left" while the bike leans right into the turn.

The complementary filter from lesson 1 trusted the accelerometer 2% per step (ALPHA = 0.98, a time constant of about 0.25 s at 200 Hz). On the bike that is too much: a turn lasts long enough for the false lean to pull the angle estimate over, the controller steers to "correct" a lean that is not there, the turn gets tighter, and the bike spirals in and falls. With ALPHA = 0.995 the time constant is 1 s. The gyro carries the angle through each turn, and the accelerometer only removes the gyro's slow drift.

### Holding a course

The lean loop keeps the bike up but does not care where it goes. Every correction turns the bike a little, so it slowly wanders off in circles. To ride straight, the sketch adds a slow outer loop on the heading. To turn back left, a rider first leans left; and to lean left, the bike must first steer a little to the right. So the outer loop does not steer. It asks the lean loop for a small lean:

φ_target = K_h·ψ

where ψ is the heading, in degrees turned left since the start (the gyro's z rate added up). Turned left of the course, ask for a lean to the right; the lean loop steers right to get there, and the bike curves back. This nesting, a fast inner loop on the lean and a slow outer loop on the heading, is the same shape as the position loop on the self-balancing robot.

```blocks
title Heading loop around the lean loop
row in:io:"heading 0" -> s1:sum -> kh:"× KH" -> want:io:"want lean" -> s2:sum -> pd:"−(KP·e + KD·φ̇)" -> servo:"steering servo" -> bike:plant:"bicycle"
back bike -> s2 "lean φ (filter)"
back bike -> s1 "heading ψ (gyro)"
note s2 "lean error"
```

## Step 1: Wire the steering servo

| Servo wire | Board pin | What it is  |
| ---------- | --------- | ----------- |
| PWM        | 9         | the signal  |
| V+         | 5V        | servo power |
| GND        | GND       | ground      |

The TB6612FNG (rear motor on channel A) and the MPU6050 (on A4 and A5) are already wired. An MG90S draws up to about 0.7 A when it stalls; on a real bike give it its own 5 V supply, with the grounds joined.

**Hint:** The servo's signal must be on pin 9, the pin the sketch attaches. Any GND pin on the Uno works.

## Step 2: Read the lean and the heading

```cpp
void readImu(float &accRoll, float &rollRate, float &yawRate) {
  ...
  accRoll = atan2((float)ay, (float)az) * 180 / PI;
  rollRate = gx / 131.0;
  yawRate = gz / 131.0;
}
```

The chip sits flat on the frame with its X axis forward. Leaning right tips its Y axis down, so gravity shows up on Y: the lean from the accelerometer is atan2(a_y, a_z). The gyro's X axis is the bike's forward axis, so g_x is the lean rate; g_z is the turn rate. 131 counts per °/s is the ±250 °/s range.

In `loop()`, remove the biases measured in `setup()`, then run the filter and add up the heading:

```cpp
rollRate -= biasX;
yawRate -= biasZ;
roll = ALPHA * (roll + rollRate * dt) + (1 - ALPHA) * accRoll;
heading += yawRate * dt;
```

**Hint:** If the lean grows by itself while the bike stands still, the gyro bias is not subtracted. If it only moves while the bike turns, ALPHA is too small.

## Step 3: Steer into the fall

```cpp
float wantRoll = KH * heading;
setSteer(-(KP * (roll - wantRoll) + KD * rollRate));
```

`setSteer()` limits the angle to ±30° (the fork's end stops) and converts it to a pulse: 1472 µs is straight ahead, and a positive angle steers left. Leaning right is a positive roll, so the sign is minus: steer right. Use K_p = 6, K_d = 0.4 and K_h = 0.3.

Run it. The bike sets off, weaves a little in the first second while the heading loop finds its course, and then rides straight with a lean of a degree or two.

When you check your work, the checker runs for 10 seconds. The bike must stay within 10° of upright after the first half second, and it must cross the finish line 5 m ahead.

```simulator
solution
```

**Hint:** If the bike drops onto a skid at once, the steering sign is wrong: leaning right, it must steer right.

### Common mistakes

- **Steering away from the fall.** It looks like it should "balance against" the lean. It speeds the fall up instead.
- **K_p too small.** The bike leans, the steering reacts too little, and it ends up on a skid.
- **The filter from the standing robot.** ALPHA = 0.98 lets the turns' false lean in. The bike spirals and falls a few seconds in.
- **No heading loop.** It balances, but it rides in circles and never gets anywhere.
- **Riding too slowly.** Below about half the starter's speed no steering angle within the end stops is enough. Try halving `SPEED`.

## Step 4: Going further

- Change `SPEED` and watch the weave. How do K_p and K_d need to change at a lower speed? (Hint: the steering needed grows like 1/v².)
- Steer a course: change the heading target to 30° after 4 s (`wantRoll = KH * (heading - 30)`). Watch the bike lean the wrong way first, then turn. This is **countersteering**, and every motorcyclist uses it.
- Real bicycles are partly self-stable: the front fork's trail and the wheels' gyroscopic effect steer the front wheel into a lean without a rider. This robot's fork has no trail, so it needs the controller. Look up the Whipple bicycle model to see how much of a real bike's stability comes from its geometry.

**Hint:** Plot `roll` and `heading` from the serial output, and change one gain at a time.

## Quiz

```yaml
- question: The bike leans to the right. Which way must it steer to come back up?
  options:
    - Left, away from the lean
    - Right, into the lean, so the wheels run back under the centre of mass
    - Straight ahead, and speed up
  answer: 1
  explanation: Steering into the lean moves the tyres' contact line under the centre of mass, and the turn's centripetal force tips the bike back up.
- question: Why does the bike need ALPHA = 0.995 when the standing robot used 0.98?
  options:
    - The bike's gyro is noisier
    - In a turn the accelerometer also feels the centripetal acceleration and reads a false lean, so it must be trusted less
    - The bike's loop runs slower
  answer: 1
  explanation: The turn's acceleration adds a sideways reading of several degrees. A filter that follows the accelerometer quickly steers to correct a lean that is not there.
- question: The bike has turned 10° left of its course. What does the outer loop do?
  options:
    - It steers right directly
    - It asks the lean loop for a small lean to the right, and the lean loop steers so that the bike curves back
    - Nothing, the lean loop handles it
  answer: 1
  explanation: A bike changes direction by leaning. The heading loop sets the lean target; the lean loop does the steering.
- question: Why can a bicycle not balance standing still?
  options:
    - The motor is off
    - Steering only moves the wheels sideways when the bike moves forward
    - The gyro does not work at zero speed
  answer: 1
  explanation: "The sideways acceleration from steering is v²·δ/L: zero when v is zero."
```
