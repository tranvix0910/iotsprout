---
title: "Turn a square"
slug: 02-turn-a-square
order: 2
summary: The car drives a 70 cm square by itself, turning on the spot with differential drive and timing each move.
durationMinutes: 40
level: beginner
parts: [l298n, hc-sr04]
goals:
  - Explain how a two-wheeled car turns by running its wheels at different speeds
  - Compute a turn rate from the wheel speeds and the distance between the wheels
  - Drive a planned path with timed moves (dead reckoning)
  - Tune a timing constant by watching the robot and adjusting
---

The classic first program for a robot car: drive a square. Forward, turn 90° left, four times, and the car is back where it started. It sounds easy. Doing it well teaches you how a car turns and why robots need sensors.

The practice floor has a grey square drawn on it with green zones at its corners. Your car starts at one corner facing along the first side.

### How a 2WD car turns

The car has no steering wheel. It turns by driving its two wheels at different speeds, called **differential drive**. With left wheel speed v_L, right wheel speed v_R and the wheels a distance b apart (15 cm on this car):

- forward speed: v = (v_L + v_R) / 2
- turn rate: ω = (v_R − v_L) / b radians per second

Run the left wheel backward and the right wheel forward at the same speed, and v = 0 while ω = 2 v / b: the car **spins on the spot** about the middle of its axle. That is the easiest turn to plan, because the car does not move while it turns.

At duty 180 each wheel rolls at about 0.4 m/s, so ω ≈ 2 × 0.4 / 0.15 ≈ 5.3 rad/s, about 300° per second. A 90° turn should take about 0.3 s.

### Dead reckoning

Driving by time alone ("forward for 1.5 s, turn for 0.31 s") is called **dead reckoning**: the car works out where it is from what it did, not from what it sees. Ships navigated like this for centuries. Its weakness is that errors add up: a turn that is 5° short makes each side point a bit more wrong, and after four sides the car misses the start.

Driving a square by time is a four-times-repeated pair of states:

```blocks
title Dead-reckoning square
row fwd:state:"forward 1.5 s" -> turn:state:"spin left ~0.3 s"
back turn -> fwd "4 times"
note turn "ω = 2v / b, no sensor checks it"
```

## Step 1: Choose the timings

Add three constants above `setup()`:

```cpp
const int SPEED = 180;
const unsigned long STRAIGHT_MS = 1500;  // about 70 cm, speeding up from rest
const unsigned long TURN_MS = 310;       // about 90 degrees
```

`unsigned long` is the type `millis()` and `delay()` use for times in milliseconds. The `drive()` and `motorPins()` functions are the ones from the last lesson.

**Hint:** Start from the calculation (0.3 s for 90°) and adjust after you have watched one run. The real number depends on the motors, the battery and the floor.

## Step 2: Drive four sides

The whole path happens once, so put it in `setup()` and leave `loop()` empty:

```cpp
void setup() {
  Serial.begin(115200);
  motorPins();
  for (int side = 1; side <= 4; side++) {
    Serial.print("side ");
    Serial.println(side);
    drive(SPEED, SPEED);
    delay(STRAIGHT_MS);
    drive(0, 0);  // stop first, so every turn starts from rest
    delay(300);
    drive(-SPEED, SPEED);  // left wheel back, right forward: spin left
    delay(TURN_MS);
    drive(0, 0);
    delay(300);
  }
  drive(0, 0);
  Serial.println("done");
}
```

Why stop before turning? A car at full speed does not spin cleanly: it keeps rolling forward while the wheels change direction, so the turn starts from a different place every time. Stopping makes every turn the same.

Run it and watch from above: choose **Top-down 2D** and turn on **Path trail**. The car draws a square on the floor.

When you check your work, the checker runs your car for 10 seconds. It must pass through the green zones at the first three corners and print `done`.

```simulator
solution
```

**Hint:** If the car turns right instead of left, your spin has the wheels the wrong way round: for a left turn the left wheel goes backward (`drive(-SPEED, SPEED)`).

### Common mistakes

- **Turning the wrong way.** `drive(SPEED, -SPEED)` spins right, and the square ends up on the other side of the start.
- **A turn that is too short or too long.** The shape drifts and misses the corners. Change `TURN_MS` 10 ms at a time.
- **Putting the path in loop().** The car drives the square over and over and never prints `done` once. That is fine on a real car, but this lesson wants one square.

## Step 3: Going further

- **Drive a triangle.** Three sides and three turns of 120°. How long is a 120° turn?
- **Measure the error.** Make the car drive ten squares in a row and see how far from the start it ends. That drift is why the next lessons use sensors.
- **Turn with one wheel.** Stop the left wheel and drive only the right one. The car now turns about its left wheel. Is the turn faster or slower? (Hint: ω = v_R / b, half the spin rate.)
- **Count wheel turns.** Real robots use wheel encoders to measure how far each wheel turned instead of trusting time. You will meet them in the localisation course.

**Hint:** Keep the speed the same while you tune the turn; changing two things at once makes it hard to see what helped.

## Quiz

```yaml
- question: The left wheel turns backward at 0.3 m/s and the right wheel forward at 0.3 m/s, 15 cm apart. What does the car do?
  options:
    - Drives forward at 0.3 m/s
    - Spins left on the spot at about 4 rad/s
    - Spins right on the spot
  answer: 1
  explanation: "v = (−0.3 + 0.3) / 2 = 0, ω = (0.3 − (−0.3)) / 0.15 = 4 rad/s. Positive ω turns left (counter-clockwise from above)."
- question: Why does the sketch stop the car for 300 ms before each turn?
  options:
    - To let the battery recover
    - So every turn starts from rest and turns the same angle
    - The L298N needs a pause to change direction
  answer: 1
  explanation: Turning straight from full speed, the car keeps rolling while the wheels reverse, so each turn starts in a slightly different place and comes out different.
- question: What is dead reckoning?
  options:
    - Working out where the robot is from what it did (speeds and times), without looking
    - Following a line on the floor
    - Stopping when the robot hits something
  answer: 0
  explanation: The car trusts its own commands. Small errors add up, which is why real robots also use sensors.
- question: At 300° per second, how long should a 90° turn take?
  options:
    - 0.03 s
    - 0.3 s
    - 3 s
  answer: 1
  explanation: 90 / 300 = 0.3 s. Real motors take a moment to speed up, so the tuned value is a little longer.
```
