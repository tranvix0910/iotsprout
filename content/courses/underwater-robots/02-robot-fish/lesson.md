---
title: "Robot fish: swimming with a flapping tail"
slug: 02-robot-fish
order: 2
summary: A robot fish swims with one servo flapping its tail fin in a sine wave. Learn how a flapping fin pushes, why thrust grows with the square of the amplitude and of the frequency, and how ballast makes the fish swim level.
durationMinutes: 45
level: intermediate
parts: [servo]
goals:
  - Explain how a flapping fin pushes a fish forward, and why the push grows with the fin's sideways speed squared
  - Generate a smooth sine-wave motion on a servo from millis()
  - Predict how amplitude and frequency change the thrust, and test it
  - Trim a small swimming robot with ballast so it floats level, just awash
---

Fish do not have propellers. They bend their body and sweep their tail from side to side, and the water pushed back by the tail pushes the fish forward. Robot fish copy this to swim quietly, efficiently and without a spinning propeller that could catch weeds or harm animals.

Your robot fish is a 300 mm printed body with an SG90 servo near the tail, a 2S pack, two 200 g lead weights low in the belly and a 100 mm forked tail fin on the servo horn. Open the **Sandbox**: the fish floats in a 4 × 2 m tank, and the green circle 1.2 m ahead is the finish.

### Ballast: floating just awash

The fish's body displaces 1.18 L and the whole fish weighs 0.78 kg, so it floats with two thirds of its volume under water. The lead sits low, so its centre of mass is well below its centre of buoyancy and it swims upright. Its back stays just above the surface, which makes it easy to see in the tank.

### How a flapping fin pushes

The tail fin swings about the servo shaft. Its centre of area is L = 5 cm behind the hinge, so when the servo turns at an angular speed ω, the fin moves sideways at v = ω · L. A fin sweeping through the water throws water sideways and backward; the reaction pushes the fin forward and sideways. The sideways pushes cancel over a flap (left, then right), and the forward part adds up.

The force goes with the square of the fin's sideways speed, as all water forces do:

T ≈ ½ · ρ · C_T · A · v²

With a sine wave θ(t) = θ0 · sin(2π f t), the fin's peak sideways speed is 2π · f · θ0 · L, and the average thrust over a flap is:

T_mean ≈ ¼ · ρ · C_T · A · (2π · f · θ0 · L)²

So **twice the amplitude gives four times the thrust**, and so does twice the frequency. For this fin (A = 30 cm², ±35° = 0.61 rad, 2 Hz): (2π · 2 · 0.61 · 0.05)² = 0.15, and T ≈ ¼ · 997 · 0.003 · 0.15 ≈ 0.11 N. Small, but the fish is streamlined, and it reaches about 0.2 m/s.

As the fish speeds up, the fin meets water that already moves past it, and the push falls. It stops when the fish moves as fast as the fin sweeps. That sets its top speed.

This is a simplified model, after Lighthill's slender-body theory of fish swimming. Real fish also shed swirls of water (vortices) from the tail, and swim best at a particular ratio of flap frequency × amplitude to speed, the Strouhal number, of about 0.25–0.35.

## Step 1: Wire the tail servo

| Part pin     | Board pin | What it is   |
| ------------ | --------- | ------------ |
| tail PWM     | D9        | servo signal |
| tail V+, GND | 5V, GND   | servo power  |

**Hint:** On a real robot fish the electronics sit in a sealed box and the servo is a waterproof one, or sits inside with a magnetic coupling to the tail.

## Step 2: A sine wave on a servo

```cpp
#include <Servo.h>

Servo tail;
const float AMPLITUDE = 35;  // degrees either side of straight
const float FREQUENCY = 2;   // flaps per second

void setup() {
  tail.attach(9);
  tail.write(90);
}
```

The tail is straight at 90°. `millis()` gives the time since start in ms, so `t = millis() / 1000.0` is seconds, and `sin(2 * PI * FREQUENCY * t)` goes from −1 to 1 and back FREQUENCY times a second.

**Hint:** Using `millis()` rather than counting loop passes keeps the frequency right whatever else the loop does.

## Step 3: Swim

```cpp
void loop() {
  float t = millis() / 1000.0;
  tail.write(90 + AMPLITUDE * sin(2 * PI * FREQUENCY * t));
  delay(10);
}
```

The servo gets a new angle every 10 ms, 50 points per flap at 2 Hz: a smooth curve. The SG90 turns at 600°/s, and a ±35° sine at 2 Hz needs at most 2π · 2 · 35 = 440°/s, so the servo keeps up.

```blocks
title From sine wave to thrust
row t:io:"millis() / 1000" -> sin:"90 + A·sin(2πft)" -> sv:"SG90 servo" -> fin:"fin v = ω·L" -> th:"thrust ∝ v²" -> fish:plant:"fish"
back fish -> th "speed lowers push"
```

The checker runs 12 s: the fish must reach the finish 1.2 m ahead and stay upright near the surface. The solution gets there in about 5.5 s.

```simulator
solution
```

**Hint:** If the fish wobbles but does not move, the amplitude is too small; if it swims in circles, the sine wave is not centred on 90.

### Common mistakes

- **Tiny flaps.** 5° instead of 35° gives (5/35)² = 1/49 of the thrust. The fish barely moves.
- **Too fast for the servo.** At 5 Hz and ±35° the servo would need 1100°/s; it cannot keep up and the real amplitude shrinks.
- **Off-centre wave.** `tail.write(AMPLITUDE * sin(...))` swings between −35 and +35, which the servo clamps at 0: the fin only moves on one side and the fish turns.
- **No ballast.** Without lead low down the fish rolls over.

## Step 4: Exercises and going further

- **Exercise:** Try 25° at 3 Hz. The peak sideways speed is 2π · 3 · 25 vs 2π · 2 · 35 (75 vs 70): about the same thrust, and the same speed.
- **Exercise:** Steer the fish: add an offset to the centre (`90 + 15 + AMPLITUDE * sin(...)`). Which way does it turn?
- **Exercise:** Start slow and speed up: ramp the frequency from 0.5 to 2 Hz over 3 s, as a fish accelerates.
- **Going further:** Real robot fish (and real fish) bend their whole body in a travelling wave, with two or more joints, so the wave runs from head to tail. Add a second servo in the middle and drive it with the same sine wave a little earlier (a phase lead).
- **Going further:** Look up the Strouhal number St = f · A / U (A the tail's peak-to-peak width, U the speed) and work it out for your fish.

**Hint:** Watch the speed in the telemetry plot and compare runs.

## Quiz

```yaml
- question: You double the tail's flapping amplitude at the same frequency. How does the mean thrust change?
  options:
    - It doubles
    - It is about four times as large
    - It stays the same
  answer: 1
  explanation: Thrust goes with the square of the fin's sideways speed, which is proportional to amplitude × frequency.
- question: Why does the fish's thrust fall as it speeds up?
  options:
    - The servo gets tired
    - The fin meets water already moving past it, so it pushes less; at the fin's sweep speed it stops pushing
    - The battery drains
  answer: 1
  explanation: That is why the fish has a top speed.
- question: "What does `tail.write(90 + 35 * sin(2 * PI * 2 * t))` do?"
  options:
    - Flaps the tail ±35° around straight, twice a second
    - Flaps it 35 times a second
    - Turns it slowly to 125°
  answer: 0
  explanation: The sine goes between −1 and 1 twice a second, so the angle goes between 55° and 125°.
- question: Why are the lead weights low in the belly?
  options:
    - To make the fish faster
    - So the centre of mass is below the centre of buoyancy and the fish floats upright
    - To protect the servo
  answer: 1
  explanation: With the weight low and the buoyancy above it, the fish hangs upright like a pendulum.
```
