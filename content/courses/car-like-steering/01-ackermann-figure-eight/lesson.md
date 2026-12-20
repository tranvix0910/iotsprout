---
title: "Ackermann steering: a figure eight"
slug: 01-ackermann-figure-eight
order: 1
summary: A car with servo steering and one rear motor drives a figure eight, and you learn why its two front wheels turn by different angles.
durationMinutes: 50
level: intermediate
parts: [l298n, servo]
goals:
  - Explain Ackermann steering geometry and why the inner wheel turns more
  - Use the bicycle model to work out a car's turning radius from its steering angle
  - Steer with a servo and drive with an L298N in the same sketch, without a timer clash
  - Drive a figure eight and check the steering angles the grader measures
---

The 2WD robots in "Self-driving basics" turn by running their wheels at different speeds. Real cars cannot do that: their front wheels **steer**. This course uses a small car (1/16 scale) that steers like a real one. A servo turns both front wheels, and one motor drives the two rear wheels through a **differential**. Each corner has a spring and a damper, the **suspension**.

Open the **Sandbox** tab to see the car in 3D. Turn the camera to look at the front wheels from above. In the **Circuit** tab, the L298N is already wired to the board. You will wire the servo and write the sketch.

### Why the two front wheels turn differently

When a car turns, every wheel rolls around one point, the **turning centre**. For the tyres to roll without scrubbing sideways, each wheel must point at right angles to the line from that centre. The rear wheels cannot steer, so the turning centre lies on the line through the rear axle.

Now look at the two front wheels. The inner one (nearer the centre) is on a smaller circle than the outer one, so it must turn **more**. A steering linkage built to do this is called **Ackermann steering**, after Rudolph Ackermann, who patented it for horse carriages in 1818.

![Ackermann geometry: both front wheels point at the turning centre on the rear axle line](images/ackermann.svg)

### The bicycle model

To reason about the car, lump the two front wheels into one imaginary wheel in the middle, steered by angle δ, and the two rear wheels into one. That is the **bicycle model**. With **wheelbase** L (front axle to rear axle, 18 cm on this car), the rear axle's centre drives a circle of radius

R = L / tan δ

At δ = 25°: R = 0.18 / tan 25° = 0.18 / 0.466 = 0.39 m. At δ = 10° the circle is 1.02 m. A small change in angle changes the circle a lot at small angles, and less near full lock.

A front wheel sitting a distance z to the side of the centre line (half the **track**, 9 cm here) is on a circle of radius R − z (inner) or R + z (outer), so it must turn to

δ_wheel = atan(L / (R ∓ z))

For the 25° turn: inner atan(0.18 / 0.30) = 31°, outer atan(0.18 / 0.48) = 20°. The simulator gives each front wheel exactly its Ackermann angle from the servo's angle. On a real car, a trapezoid of tie rods comes close.

### The parts

- **Steering servo (SG90)** on D10. `servo.write(90)` points the wheels straight ahead. `servo.write(90 + 25)` steers 25° left; the knuckles stop at ±30°.
- **Rear motor (JGA25-370)** on the L298N's channel A: ENA sets the speed with PWM, IN1 and IN2 the direction.
- **Differential.** When the car turns, the outer rear wheel must roll further than the inner one. A differential lets them turn at different speeds while the motor drives both. In the sandbox, one motor drives both rear joints and the solver shares its torque.

## Step 1: Wire the steering servo

Wire the servo (`servo1`) to the board:

| Servo pin | Board pin | What it is                |
| --------- | --------- | ------------------------- |
| PWM       | 10        | the control pulse         |
| V+        | 5V        | power for the servo motor |
| GND       | GND       | ground                    |

A hobby servo reads one pulse every 20 ms. The pulse's width, from about 0.5 ms to 2.4 ms, sets its angle from 0° to 180°. The Arduino `Servo` library makes those pulses for you.

What you should see: nothing moves yet. Check your work to confirm the wiring.

**Hint:** The servo's three pins are on its left side in the drawing: GND, V+ and PWM from top to bottom. Follow each wire to the board.

## Step 2: Steer and drive

Fill in the two helpers. `steer` takes an angle in degrees, positive to the left, and limits it to the knuckles' ±30°:

```cpp
void steer(float deg) {
  deg = constrain(deg, -MAX_STEER, MAX_STEER);
  steering.write(CENTRE + (int)round(deg));
}
```

`drive` takes a speed from −255 (full reverse) to 255 (full forward). The sign picks the direction with IN1 and IN2; the size goes to ENA as PWM:

```cpp
void drive(int speed) {
  speed = constrain(speed, -255, 255);
  digitalWrite(IN1, speed >= 0 ? HIGH : LOW);
  digitalWrite(IN2, speed >= 0 ? LOW : HIGH);
  analogWrite(ENA, abs(speed));
}
```

Look at the pin numbers at the top of the sketch. ENA is on **D6**, not D9. The `Servo` library uses the Uno's **Timer1** to time its pulses. Timer1 also makes the PWM on D9 and D10, so once a servo is attached, `analogWrite` on D9 or D10 stops working. D6 uses Timer0, which the servo leaves alone. This catches out almost everyone the first time.

Try it: put `steer(0); drive(140);` in `loop()` and run. The car drives straight ahead.

**Hint:** If the car does not move, check that ENA is wired to D6 and that the sketch says `ENA = 6`. If it moves but does not steer, check the servo's PWM wire goes to D10, the pin `steering.attach()` uses.

## Step 3: Drive a figure eight

A figure eight is a left circle followed by a right circle that touches it. Steer 25° left for one full loop, then 25° right for the next:

```cpp
const unsigned long LOOP_MS = 8200;

void loop() {
  steer(25);
  drive(140);
  delay(LOOP_MS);
  steer(-25);
  delay(LOOP_MS);
}
```

How long is one loop? The bicycle model gives R = 0.39 m, so the loop is 2πR = 2.4 m long. At speed 140 the car drives at about 0.3 m/s, so one loop takes about 8 s. The value 8200 ms was found by trying it: the tyres creep sideways a little in a turn, so the real circle is about 8% wider than the model's. This is **open-loop** control: the car does not measure where it is, it only follows the timing. A change of speed, battery or floor would throw it off. Later lessons close the loop with sensors.

```blocks
title Open-loop figure eight
row t:io:"timer 8.2 s" -> st:"steer(±25)" -> sv:"servo D10" -> ack:"Ackermann link" -> car:plant:"car"
row dr:"drive(140)"@2 -> l298:"L298N" -> mot:"rear motor"
edge mot -> car
note t "no feedback"
```

Run it and watch from above with the **Path trail** overlay on. The trail draws an 8.

When you check your work, the grader runs the car for 16 seconds and checks:

- at 3 s, in the left loop, the inner (left) front wheel is at about 31°, the Ackermann angle for a 25° command;
- at 11 s, in the right loop, the same wheel is now the outer wheel, at about 20° to the right;
- the car reaches a zone on the far side of each loop;
- it hits nothing.

```simulator
solution
```

**Hint:** If the car only ever turns one way, check the sign of the second `steer`. If the 8 drifts across the floor, tune `LOOP_MS` up or down by a few hundred milliseconds until the loops close.

### Common mistakes

- **ENA on D9 with a servo attached.** The motor never turns, because Servo.h took Timer1. Move ENA to D3, D5, D6 or D11.
- **Steering past the stops.** `steering.write(150)` asks for 60°, but the knuckles stop at 30°. The servo then pushes against its stop and draws stall current. Always limit the angle.
- **Thinking the steering angle is the wheel angle.** The servo sets the bicycle model's δ; each front wheel turns by its own Ackermann angle.
- **Expecting exact timing.** Open-loop driving is never exact. Tyres creep, and speed depends on the battery.

## Step 4: Going further

- Change the steering to 15° and work out the new loop length with R = L / tan δ before you run it. Then measure it with the trail.
- The **kinematic** bicycle model assumes the tyres roll exactly where they point. Drive faster (speed 255) and see whether the circle grows: that is the tyres' **slip angle**: the tyre points one way and rolls a few degrees off it. To see it grow until the tyres let go, open the **1/10 race car** starter on the robotics page (a sandbox to explore, not a graded lesson).
- Remove the delay: use `millis()` to switch loops, so the sketch can do other work at the same time (read sensors, blink an LED).
- Try the **car with trailer** starter on the robotics page. Reversing with a trailer is unstable: the trailer swings away from the way the car steers, and the car must steer the other way to keep it straight.

**Hint:** Write your prediction down before each run. A model is only useful if you check it against what really happens.

## Quiz

```yaml
- question: In a left turn, which front wheel turns by the larger angle?
  options:
    - The left wheel, because it is on the smaller circle around the turning centre
    - The right wheel, because it is on the outside
    - Both turn by the same angle
  answer: 0
  explanation: Every wheel must point at right angles to the line from the turning centre. The inner (left) wheel is closer to it, so it must turn more.
- question: A car with a 0.18 m wheelbase steers δ = 25° in the bicycle model. About how big is the circle its rear axle drives?
  options:
    - R ≈ 0.08 m
    - R ≈ 0.39 m
    - R ≈ 1.0 m
  answer: 1
  explanation: "R = L / tan δ = 0.18 / tan 25° = 0.18 / 0.466 ≈ 0.39 m."
- question: Why is the motor's ENA on D6 instead of D9 in this sketch?
  options:
    - D9 cannot be an output
    - The Servo library uses Timer1, which stops analogWrite on D9 and D10
    - D6 gives more current
  answer: 1
  explanation: On the Uno, Servo.h takes over Timer1 to time its pulses. Timer1 also drives the PWM of D9 and D10.
- question: What does the differential do in this car?
  options:
    - It steers the front wheels
    - It lets the two rear wheels turn at different speeds in a turn while one motor drives both
    - It makes the motor spin faster
  answer: 1
  explanation: In a turn the outer rear wheel rolls further than the inner one. Without a differential one of them would have to skid.
```
