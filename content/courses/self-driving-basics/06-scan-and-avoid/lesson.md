---
title: "Scan and avoid obstacles"
slug: 06-scan-and-avoid
order: 6
summary: An HC-SR04 on a servo looks left and right, and the car picks the more open way through a room full of boxes and posts.
durationMinutes: 55
level: intermediate
parts: [l298n, hc-sr04, servo]
goals:
  - Turn a hobby servo to an angle with the Servo library
  - Measure in several directions with one sensor by scanning it
  - Write a robot behaviour as states (drive, stop and look, turn)
  - Explain why the Servo library moves the motor PWM off pin 9 on an Uno
---

An ultrasonic sensor that only looks ahead tells the car "something is in the way" but not which way to go. Put it on a servo and the car can look around: stop, look right, look left, and turn toward the side with more room. In this lesson the car explores a 3 × 3 m room with boxes and posts for 30 seconds without touching anything.

The car has an SG90 micro servo on its nose with the HC-SR04 on top. The servo's signal is on pin 10.

### How a hobby servo works

A servo is a small motor, a gearbox and a position sensor in one case. You send it a pulse every 20 ms; the pulse's width says where to point. The Arduino Servo library's `write(angle)` does this for you: 0° is about 0.5 ms (the servo turned fully right here), 90° is 1.5 ms (straight ahead), 180° is about 2.4 ms (fully left). The SG90 turns about 60° in 0.1 s, so a 120° swing takes about 0.2 s.

### Why ENA moved to pin 6

On an Uno, `analogWrite` on pins 9 and 10 uses the chip's Timer1. The Servo library needs Timer1 for its precise pulses and takes it over, which stops PWM on 9 and 10. So in this car the L298N's ENA is wired to pin 6 (Timer0) instead of 9. ENB stays on 3 (Timer2).

### A behaviour in states

The sketch is a small **state machine**:

1. **Drive**: go forward while the way ahead is clear (more than 30 cm).
2. **Look**: stop, measure at 30° (right) and at 150° (left).
3. **Turn**: spin toward the side that measured further, for 0.2 to 0.6 s (a different angle each time), then go back to Drive.

```blocks
title Drive, look, turn
row drive:state:"DRIVE" look:state:"LOOK" turn:state:"TURN"
edge drive -> look "ahead ≤ 30 cm"
edge look -> turn "freer side"
back turn -> drive "0.2 to 0.6 s"
note turn "back out if < 15 cm"
```

## Step 1: Attach the servo

```cpp
#include <Servo.h>
Servo pan;

void setup() {
  ...
  pan.attach(10);
  pan.write(90);  // look straight ahead
  delay(300);
}
```

`attach` starts the pulses on pin 10. Remember that ENA is `6` in this sketch: `const int ENA = 6, ...`.

**Hint:** If the left wheel never turns, ENA is still 9 and the Servo library has taken its timer.

## Step 2: Look in a direction

```cpp
long lookAt(int angle) {
  pan.write(angle);
  delay(350);  // turn, then settle
  return distanceCm();
}
```

The wait matters: measuring while the servo is still turning gives the distance in some direction on the way.

**Hint:** Turn on **Sensor rays** in the Sandbox tab: the ray turns with the servo head, so you can see where the sensor is looking.

## Step 3: Drive, look, turn

While driving, glance a little to each side, because the HC-SR04's 15° cone is narrower than the car: a box corner in front of a wheel can hide outside it.

```cpp
const int GLANCE[4] = {65, 90, 115, 90};
int glance = 0;

void loop() {
  pan.write(GLANCE[glance]);
  glance = (glance + 1) % 4;
  delay(60);
  long ahead = distanceCm();
  if (ahead > 30) {
    drive(170, 170);
    return;
  }
  drive(0, 0);
  long right = lookAt(30);
  long left = lookAt(150);
  pan.write(90);
  if (min(left, right) < 15) {  // hemmed in: back out first
    drive(-150, -150);
    delay(400);
  }
  if (left > right) drive(-170, 170);
  else drive(170, -170);
  delay(200 + random(400));  // about 50 to 140 degrees, different every time
  drive(0, 0);
  delay(150);
}
```

`return` ends this pass of `loop()` early; `loop()` starts again at once. Backing out when a side is close gives the car's tail room: the car spins about its axle, and the back corners sweep a circle about 13 cm across.

`random(400)` returns a whole number from 0 to 399, so each turn lasts between 0.2 s and 0.6 s. Why not a fixed 0.3 s? In a corner, a fixed turn can leave the car facing the other wall, which sends it back the way it came. It then swings between the two walls for ever: always safe, but it never explores. A turn of a different size each time breaks that loop.

When you check your work, the checker runs the car for 30 seconds in the room. It must never touch a wall, box or post, and it must explore: its path must cover at least a fifth of the room.

```simulator
solution
```

**Hint:** If the car hits a box while turning, it is too close when it stops. Stop earlier (a larger threshold than 30 cm) or back out first.

### Common mistakes

- **ENA on pin 9 with the Servo library.** The left wheel never gets PWM and the car only spins.
- **Measuring before the servo arrives.** Readings come from the wrong direction and the car picks the wrong side.
- **Stopping too late.** At 6 cm there is no room to turn; the car's corner hits the obstacle.
- **Always turning the same way.** The car gets stuck in corners. Comparing left and right fixes most of them.
- **Turning by the same angle every time.** In a corner the car can swing back and forth between two walls and never leave. Vary the turn time.

## Step 4: Going further

- **Scan more directions.** Measure at 0°, 45°, 90°, 135° and 180° and turn toward the largest, by an amount that matches the angle.
- **Map the room.** Print each angle and distance; plot them as points around the car. That is a tiny version of what a lidar does 360 times a turn.
- **Never stop.** Instead of stopping to look, keep driving and steer away from whichever glance is closest, in proportion to how close it is.

**Hint:** Try the World tab: add boxes to the room and see whether your car still finds its way.

## Quiz

```yaml
- question: What does pan.write(150) do on this car?
  options:
    - Turns the sensor to look 60 degrees to the left
    - Turns the sensor to look 60 degrees to the right
    - Sets the motor speed to 150
  answer: 0
  explanation: 90 is straight ahead. Larger angles turn the head left on this car; 150 is 60 degrees left of ahead.
- question: Why is the L298N's ENA on pin 6 in this lesson?
  options:
    - Pin 9 is broken on the Uno
    - The Servo library uses Timer1, which stops analogWrite on pins 9 and 10
    - The servo needs pin 9
  answer: 1
  explanation: On an Uno, Timer1 makes PWM on pins 9 and 10. The Servo library takes Timer1 for its pulses.
- question: Why does lookAt() wait 350 ms after pan.write()?
  options:
    - So the servo has reached the angle before the distance is measured
    - The HC-SR04 needs 350 ms between measurements
    - To slow the car down
  answer: 0
  explanation: The SG90 needs about 0.1 s per 60 degrees plus time to settle. Measuring earlier looks in the wrong direction.
- question: The car measured left 90 cm and right 40 cm. Which way does it turn?
  options:
    - Left
    - Right
    - It backs up
  answer: 0
  explanation: It turns toward the side with more room, the larger distance. Neither side is under 15 cm, so it does not back out first.
```
