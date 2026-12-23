---
title: "Line follower"
slug: 03-line-follower
order: 3
summary: A 2WD car reads a black line with three infrared sensors and steers along it by itself.
durationMinutes: 45
level: beginner
parts: [l298n, line-sensor]
goals:
  - Explain how a reflective infrared sensor tells a black line from a white floor
  - Steer a two-wheeled car by giving its wheels different speeds
  - Write a control loop that reads sensors and drives motors many times a second
  - Test a robot in the 3D sandbox and read what the grader says about its run
---

A line follower is the classic first self-driving robot. Factories still use the same idea to move parts around on carts that follow tape on the floor. Your car has two motors, an L298N motor driver and a sensor bar with three infrared eyes under its nose. At the end of this lesson it follows a curved loop by itself, through an S-bend to the finish.

The car and the track are already built. Open the **Sandbox** tab to see them in 3D. In the **Circuit** tab, the L298N is wired to the board as in the last two lessons; you will wire the line sensor and write the sketch.

### How an infrared line sensor works

Each eye of the sensor is a TCRT5000: an infrared LED and a phototransistor side by side, looking at the floor a few millimetres below. The LED shines down. A white floor reflects most of the light back into the phototransistor. A black line absorbs it. A small comparator chip (LM393) on the module turns that into a clean digital signal:

| Under the eye | Light reflected | OUT pin |
| ------------- | --------------- | ------- |
| white floor   | a lot           | LOW     |
| black line    | very little     | HIGH    |

So `digitalRead` gives `HIGH` when an eye is over the line. The module's green LEDs show the same thing: lit over white, dark over black.

### How a 2WD car steers

The car has no steering wheel. It turns by driving its two wheels at different speeds, called **differential drive**. If the left wheel turns slower than the right, the car curves to the left. The bigger the difference, the tighter the turn.

The math: with wheel speeds v_L and v_R and the distance between the wheels b (15 cm on this car), the car moves forward at v = (v_L + v_R) / 2 and turns at ω = (v_R − v_L) / b radians per second. Slow the left wheel to v_L = 0.25 m/s and run the right at v_R = 0.65 m/s: v = 0.45 m/s and ω = 0.4 / 0.15 ≈ 2.7 rad/s, about 150° each second. The turn radius is v / ω ≈ 17 cm, tight enough for the bends of the track.

## Step 1: Wire the line sensor

The sensor bar (`line1`) has five pins. Wire them to the board:

| Sensor pin | Board pin | What it is                      |
| ---------- | --------- | ------------------------------- |
| VCC        | 5V        | power for the LEDs and the chip |
| GND        | GND       | ground                          |
| OUT1       | A0        | left eye                        |
| OUT2       | A1        | middle eye                      |
| OUT3       | A2        | right eye                       |

The analog pins A0 to A2 work as ordinary digital pins too, and keeping the sensor on them leaves the PWM pins free for the motors. The L298N already uses pins 3 to 9: ENA (9) and ENB (3) set each wheel's speed with PWM, and IN1 to IN4 set each wheel's direction.

OUT1 is the **left** eye when you look at the car from above, driving away from you. Getting left and right the wrong way round is the most common mistake in this lesson, so take a second look.

What you should see: nothing moves yet. Check your work to confirm the wiring.

**Hint:** Follow each wire from the sensor pin to the board. If "OUT1 goes to A0" fails, you may have swapped OUT1 and OUT3.

## Step 2: Drive both wheels

Write a function that sets both wheels' speeds. On the L298N, IN1 HIGH and IN2 LOW turns motor A (the left wheel) forward, IN3 HIGH and IN4 LOW turns motor B (the right wheel) forward, and `analogWrite` on ENA and ENB sets the speed from 0 (stopped) to 255 (full):

```cpp
void drive(int left, int right) {
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
  analogWrite(ENA, left);
  analogWrite(ENB, right);
}
```

In `setup()`, make the six driver pins outputs and the three sensor pins inputs. A loop over an array saves typing:

```cpp
int outs[] = {ENA, IN1, IN2, IN3, IN4, ENB};
for (int p : outs) pinMode(p, OUTPUT);
pinMode(LEFT, INPUT);
pinMode(MIDDLE, INPUT);
pinMode(RIGHT, INPUT);
```

Try it: put `drive(170, 170);` in `loop()`, press **Run** and open the Sandbox tab. The car drives straight, leaves the line at the first bend and keeps going. That is fine for now.

**Hint:** If the car does not move at all, check that every driver pin is in `outs[]`. Without `pinMode(OUTPUT)`, `digitalWrite` only switches the pin's pull-up and the L298N never turns on.

## Step 3: Steer along the line

Now close the loop: read the sensors, decide, drive, and do it again thousands of times a second. Start the car centred on the line, so the middle eye sees black and the outer eyes see white. When the line drifts under the left eye, the car has drifted right of the line and must turn left. When it drifts under the right eye, turn right:

```cpp
const int FAST = 170;  // speed on a straight (0-255)
const int SLOW = 60;   // inner wheel in a turn

void loop() {
  bool left = digitalRead(LEFT) == HIGH;
  bool right = digitalRead(RIGHT) == HIGH;
  if (left && !right) drive(SLOW, FAST);        // line on the left: turn left
  else if (right && !left) drive(FAST, SLOW);   // line on the right: turn right
  else drive(FAST, FAST);                       // centred (or lost): straight on
}
```

Walk through it once. To turn left the left wheel must be the slow one, so the left eye seeing the line gives `drive(SLOW, FAST)`. The `else` covers two cases: only the middle eye sees the line (centred, go straight) and no eye sees it (lost, keep going and hope to cross it again). This is a **bang-bang** controller: it only knows "left", "right" and "straight", never "a little left".

```blocks
title Bang-bang line following
row eyes:"3 IR eyes" -> dec:"left or right?" -> drv:"drive(SLOW, FAST)" -> l298:"L298N" -> car:plant:"car"
back car -> eyes "line under eyes"
note dec "3 cases only"
```

Run it. The car follows the loop, wiggling slightly on the straights as it corrects.

When you check your work, the checker drives your car for 12 seconds on this track and watches the run. It checks that the front of the car stays within 2.5 cm of the line at least 85% of the time, that the car reaches the green finish zone on the S-bend within 12 seconds, and that it hits nothing. Other speeds pass too, as long as the car keeps up with the bends.

```simulator
solution
```

**Hint:** If the car turns away from the line and drives off, your left and right are swapped, either in the wires (OUT1 and OUT3) or in the `if`. Check one at a time: put the car on the line in your head, move the line under the left eye, and follow your code.

### Common mistakes

- **Left and right swapped.** The car leaves the line at the first bend, turning the wrong way. Fix the wires or swap the two `drive` calls.
- **Missing pinMode.** The car stands still. Every driver pin needs `pinMode(pin, OUTPUT)`.
- **Speeds that do not fit the bends.** With `SLOW` close to `FAST` the car cannot turn tightly enough for the bends. With both at full speed it swings across the line. Try values and watch the run.
- **Using `delay()` in the loop.** A `delay(100)` means the car drives blind for 100 ms, about 5 cm at this speed, longer than the line is wide.

## Step 4: Going further

Your car follows the line. Some ideas to try on your own, after you check your work:

- Plot the sensors: print `left`, the middle eye and `right` with `Serial.print` and open the serial plotter while the car drives.
- Make it smoother. Instead of three fixed cases, use a **proportional** controller: compute an error (−1 when the line is left, +1 when it is right, 0 when centred) and set `drive(FAST + K * error, FAST - K * error)`. Real line followers use five or eight eyes and a PID controller; you will build one in the next two lessons.
- Remember where the line went. When all three eyes see white, keep turning the way you last turned instead of driving straight. The car then finds the line again after a tight bend.
- Build your own track: in the Sandbox tab's world editor, draw a new line with a spline and see whether your sketch still follows it.

**Hint:** Change one thing at a time and run after each change. Turn on the **Path trail** overlay in the Sandbox tab to see exactly where the car went.

## Quiz

```yaml
- question: Why does a line sensor's OUT pin go HIGH over the black line?
  options:
    - The black line is warmer than the floor
    - The black line absorbs the infrared light, so little reflects back into the phototransistor
    - The black line conducts electricity
  answer: 1
  explanation: White reflects most of the infrared light from the sensor's LED; black absorbs it. The comparator turns "little light" into HIGH.
- question: The car has drifted to the right of the line, so the line is under the left eye. What must the wheels do?
  options:
    - Left wheel slower than the right, so the car turns left
    - Right wheel slower than the left, so the car turns right
    - Both wheels stop
  answer: 0
  explanation: A differential-drive car turns toward its slower wheel. Slowing the left wheel turns it left, back onto the line.
- question: Wheels 15 cm apart run at 0.25 m/s (left) and 0.65 m/s (right). How fast does the car turn?
  options:
    - About 0.4 rad/s
    - About 2.7 rad/s
    - About 6 rad/s
  answer: 1
  explanation: "ω = (v_R − v_L) / b = (0.65 − 0.25) / 0.15 ≈ 2.7 rad/s."
- question: Why should a line follower's loop not use delay(100)?
  options:
    - delay does not work with motors
    - The car drives blind during the delay and can cross the line before it looks again
    - It makes the motors slower
  answer: 1
  explanation: The car keeps moving during the delay. At 0.5 m/s it travels 5 cm in 100 ms, more than twice the line's width.
```
