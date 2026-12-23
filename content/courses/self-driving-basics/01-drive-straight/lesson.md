---
title: "Drive straight and stop"
slug: 01-drive-straight
order: 1
summary: A 2WD car drives down a hallway and stops before the wall at its end, measuring the distance with an ultrasonic sensor.
durationMinutes: 40
level: beginner
parts: [l298n, hc-sr04]
goals:
  - Drive two DC motors forward and backward through an L298N motor driver
  - Control a motor's speed with PWM and analogWrite
  - Measure a distance with an HC-SR04 and stop the car at a set distance
  - Run a sketch in the 3D sandbox and read the grader's report on the run
---

Every self-driving car starts with two skills: move, and stop before it hits something. In this lesson your 2WD car drives down a 3 m hallway and stops 20 cm before the wall at its end, all by itself.

The car, the hallway and the wiring are ready. Open the **Sandbox** tab to see the car in 3D, and the **Circuit** tab to see the Uno, the L298N motor driver and the HC-SR04 ultrasonic sensor. You write the sketch.

### How the L298N drives a motor

A DC motor turns one way when current flows through it one way, and the other way when the current is reversed. An Arduino pin gives 20 mA at most, far too little for a motor, so the L298N sits in between: two **H-bridges**, each a set of four transistor switches that connect the motor's two wires to the battery either way round.

You control each H-bridge with three pins:

| L298N pin | Board pin | What it does                                          |
| --------- | --------- | ----------------------------------------------------- |
| ENA       | 9         | left motor on/off; PWM on this pin sets the speed     |
| IN1, IN2  | 8, 7      | left motor direction: HIGH/LOW forward, LOW/HIGH back |
| ENB       | 3         | right motor on/off and speed                          |
| IN3, IN4  | 5, 4      | right motor direction                                 |

Both IN pins the same level brakes the motor (both wires connected together).

### Speed is PWM

`analogWrite(pin, value)` does not give a lower voltage. It switches the pin on and off about 490 times a second and sets how much of each cycle it is on: 0 is always off, 255 always on, 128 on half the time. The motor's inertia smooths that into an average, so it turns at roughly `value / 255` of its full speed. That fraction is the **duty cycle**.

### How the HC-SR04 measures distance

The sensor sends a burst of ultrasound (40 kHz, above human hearing) and listens for the echo. You start a measurement with a 10 µs HIGH pulse on TRIG; the sensor then holds ECHO HIGH for as long as the sound took to fly to the wall and back.

Sound travels at about 343 m/s, which is 0.0343 cm per microsecond. The sound goes there and back, so the distance is half the path:

distance = time × 0.0343 / 2 ≈ time / 58 cm.

An echo time of 1160 µs means 20 cm.

## Step 1: Drive both wheels

Write a function that sets both wheels from −255 (full backward) to 255 (full forward). A negative number flips the direction pins and uses its absolute value as the speed:

```cpp
void drive(int left, int right) {
  left = constrain(left, -255, 255);
  right = constrain(right, -255, 255);
  digitalWrite(IN1, left >= 0 ? HIGH : LOW);
  digitalWrite(IN2, left >= 0 ? LOW : HIGH);
  digitalWrite(IN3, right >= 0 ? HIGH : LOW);
  digitalWrite(IN4, right >= 0 ? LOW : HIGH);
  analogWrite(ENA, abs(left));
  analogWrite(ENB, abs(right));
}

void motorPins() {
  int outs[] = {ENA, IN1, IN2, IN3, IN4, ENB};
  for (int p : outs) pinMode(p, OUTPUT);
}
```

`constrain` keeps a value inside a range, so a caller that asks for 300 gets 255 instead of a wrapped-around byte. `cond ? a : b` is C's short if/else: `a` when the condition is true, `b` otherwise.

Call `motorPins()` in `setup()`. You will use this same `drive` in every lesson of the course.

**Hint:** Every pin you `digitalWrite` or `analogWrite` must be made an output first, or the L298N never switches on. That is what `motorPins()` is for.

## Step 2: Drive forward

Put `drive(180, 180);` in `loop()` and press **Run**. In the Sandbox tab the car drives down the hallway and hits the wall at the end. That is fine for now: the next step stops it.

Watch the telemetry panel: **Position x** grows by about 0.4 m every second. At duty 180/255 ≈ 0.7 the TT motors turn the 65 mm wheels at about 2 turns per second, and each turn moves the car π × 6.5 cm ≈ 20 cm.

**Hint:** If the car spins on the spot instead, one motor is turning backward. Check that IN3 is HIGH and IN4 LOW for a positive `right`.

## Step 3: Stop before the wall

Write the distance function from the datasheet's timing:

```cpp
long distanceCm() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long us = pulseIn(ECHO, HIGH, 30000);  // no echo within 30 ms: nothing in range
  return us == 0 ? 500 : us / 58;
}
```

`pulseIn` waits for ECHO to go HIGH and returns how many microseconds it stayed HIGH, or 0 if nothing came within 30 ms (about 5 m). We treat "no echo" as far away.

Make TRIG an output and ECHO an input in `setup()`, then decide in `loop()`:

```cpp
const int STOP_CM = 20;

void loop() {
  long cm = distanceCm();
  Serial.println(cm);
  if (cm > STOP_CM) drive(180, 180);
  else drive(0, 0);
  delay(20);
}
```

Run it. The car drives down the hallway and stops about 20 cm before the wall. The serial monitor shows the distance counting down.

```blocks
title Drive until the wall is near
row s:"HC-SR04" -> d:"distanceCm()" -> c:"cm > STOP_CM?" -> m:"drive(180 or 0)" -> l:"L298N" -> car:plant:"car"
back car -> s "distance to wall"
```

When you check your work, the checker drives your car for 8 seconds. It must stop in the green zone (15 to 30 cm before the wall), never touch the wall, and stay on its wheels. Other speeds and stop distances inside the zone pass too.

```simulator
solution
```

**Hint:** If the car stops too late, it may be driving blind: a long `delay` in `loop()` means it travels many centimetres between two measurements. At 0.4 m/s, 100 ms is 4 cm.

### Common mistakes

- **One motor reversed.** The car spins instead of driving straight. Swap the HIGH and LOW of that motor's IN pins (or its two motor wires on a real car).
- **No pinMode.** Nothing moves. Every driver pin needs `pinMode(pin, OUTPUT)`.
- **Dividing by 29 instead of 58.** 29 µs per cm is the one-way time; the echo comes back, so it is twice that.
- **Never stopping.** An `else` that keeps driving, or a stop distance shorter than the car can brake in.

## Step 4: Going further

- **Brake smoothly.** Instead of jumping from 180 to 0, set the speed in proportion to the distance left: `drive(min(180, 6 * (cm - STOP_CM)), ...)`. This is a first **proportional controller**; the car slows down as it gets close.
- **Back away.** If the wall is closer than 10 cm, drive backward slowly until it is 20 cm away again.
- **Measure your braking distance.** Print the distance at the moment you call `drive(0, 0)` and the distance one second later. The difference is how far the car rolls after the motors stop.

**Hint:** Turn on the **Sensor rays** overlay in the Sandbox tab to see where the HC-SR04 is looking.

## Quiz

```yaml
- question: What does analogWrite(ENA, 128) do to the left motor?
  options:
    - Gives it 2.5 V
    - Switches the motor on for about half of each PWM cycle, so it turns at about half speed
    - Turns it backward
  answer: 1
  explanation: analogWrite makes a PWM signal. 128 of 255 is a 50% duty cycle, and the motor's inertia averages it.
- question: The HC-SR04's ECHO pin stays HIGH for 1740 µs. How far is the wall?
  options:
    - About 15 cm
    - About 30 cm
    - About 60 cm
  answer: 1
  explanation: 1740 / 58 = 30 cm. The sound travels to the wall and back, so the time covers twice the distance.
- question: Which IN levels make the left motor brake?
  options:
    - IN1 HIGH, IN2 LOW
    - IN1 LOW, IN2 HIGH
    - IN1 and IN2 at the same level
  answer: 2
  explanation: With both inputs equal, both motor wires connect to the same side of the supply, which shorts the motor and brakes it.
- question: Why does the sketch return 500 when pulseIn returns 0?
  options:
    - pulseIn returns 0 when no echo came back in time, which means nothing is in range
    - 0 means the wall is touching the sensor
    - 500 is the speed of sound
  answer: 0
  explanation: With a 30 ms timeout pulseIn gives up after about 5 m of flight. Treating that as far away keeps the car driving.
```
