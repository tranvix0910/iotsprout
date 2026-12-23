---
title: "Five eyes and proportional steering"
slug: 04-five-eyes
order: 4
summary: A 5-channel line sensor tells the car how far the line is off centre, and the car steers in proportion to that error.
durationMinutes: 50
level: intermediate
parts: [l298n, line-sensor-5]
goals:
  - Turn five on/off sensor readings into one number for the line's position
  - Explain what an error signal is in a control loop
  - Write a proportional (P) controller and choose its gain
  - Handle the case where the sensor loses the line
---

The line follower in lesson 3 knew three things: line on the left, on the right, or centred. It steered hard or not at all, so it wiggled. A sensor with five eyes can say **how far** the line is off centre, and the car can steer just as much as it needs. This idea, steering in proportion to the error, is the heart of almost every control system.

The car has a 5-channel line sensor bar under its nose: five TCRT5000 eyes 15 mm apart, OUT1 on the far left to OUT5 on the far right. The track is the S-loop from lesson 3.

### From five eyes to one number

Number the eyes −2, −1, 0, +1, +2 from left to right. Each one that sees the line votes with its number, and the **error** is the average of the votes:

| Eyes over the line (L to R) | Error |
| --------------------------- | ----- |
| `00100`                     | 0     |
| `00110`                     | +0.5  |
| `00010`                     | +1    |
| `00001`                     | +2    |
| `11000`                     | −1.5  |

A 19 mm line is wider than the 15 mm spacing, so often two eyes see it, which gives the half steps.

### The P controller

Positive error means the line is to the right of centre: the car has drifted left and must turn right. Speed up the left wheel and slow the right one by the same amount:

turn = K_P × error, left = BASE + turn, right = BASE − turn.

K_P is the **gain**: how many PWM steps of steering per unit of error. Too low, and the car turns too gently and runs wide on the bends. Too high, and it overcorrects and swings from side to side. Somewhere in between, it glides along the line.

```blocks
title Proportional line steering
row eyes:"5 IR eyes" -> err:"lineError()" -> kp:"K_P" -> mix:"BASE ± turn" -> l298:"L298N" -> car:plant:"car"
back car -> eyes "line under bar"
note err "error −2 … +2"
note kp "turn"
```

## Step 1: Wire the sensor bar

Wire the five outputs to the analog pins, which work as digital inputs too:

| Sensor pin       | Board pin |
| ---------------- | --------- |
| OUT1 (far left)  | A0        |
| OUT2             | A1        |
| OUT3 (middle)    | A2        |
| OUT4             | A3        |
| OUT5 (far right) | A4        |

VCC and GND are already wired. In `setup()`, make the five pins inputs:

```cpp
const int EYES[5] = {A0, A1, A2, A3, A4};
...
for (int p : EYES) pinMode(p, INPUT);
```

**Hint:** Keep the order: OUT1 must be the left eye on A0. Mixing two wires makes the car steer the wrong way when the line is under them.

## Step 2: Compute the error

```cpp
float lastError = 0;

float lineError() {
  int seen = 0;
  float sum = 0;
  for (int i = 0; i < 5; i++)
    if (digitalRead(EYES[i]) == HIGH) {
      sum += i - 2;
      seen++;
    }
  if (seen == 0) return lastError < 0 ? -2.5 : 2.5;
  return sum / seen;
}
```

`i - 2` turns the index 0…4 into the weight −2…+2. The last line is the **lost line** case: no eye sees black. The car has just run off the line on the side it was drifting to, so return an error a bit bigger than the biggest real one, on that side. The car then keeps turning back toward the line.

**Hint:** `sum / seen` must be a float division. `sum` is a `float`, so it is; with two `int`s, 1 / 2 would be 0.

## Step 3: Steer in proportion

```cpp
const int BASE = 150;
const float KP = 55;

void loop() {
  float error = lineError();
  lastError = error;
  float turn = KP * error;
  drive(BASE + turn, BASE - turn);
  delay(2);
}
```

At error +1 (line one eye to the right) the wheels get 205 and 95; at +2, 260 (capped at 255 by `drive`) and 40. Run it: the car follows the S-loop smoothly, with hardly any wiggle on the straights.

When you check your work, the checker drives the car for 12 seconds. The front of the car must stay within 2.5 cm of the line 85% of the time, and it must reach the finish zone on the S-bend. A range of gains passes; try 40.

```simulator
solution
```

**Hint:** If the car swings off at the first bend, print `error` and `turn` with `Serial` and watch the plotter. A sign mistake shows as the turn growing while the error grows.

### Common mistakes

- **Steering the wrong way.** `drive(BASE - turn, BASE + turn)` turns away from the line. Check one case by hand: line on the right, error +1, the left wheel must be faster.
- **Gain too low.** With K_P = 10, error +1 changes the wheels by only 10 steps. The car cannot make the bends.
- **Gain too high.** With K_P = 200 the car slams from side to side. It may still finish, but the path is ragged.
- **Forgetting the lost-line case.** With error 0 when no eye sees the line, the car drives straight off the track at the first sharp bend.

## Step 4: Going further

- **Find the best gain.** Try K_P = 20, 40, 55, 80, 120 and watch the **Path trail**. Note which one stays closest to the line.
- **Go faster.** Raise BASE to 200. Does the same K_P still work? A faster car needs to steer earlier, which is what the next lesson adds.
- **Use a QTR-8.** An 8-eye array gives weights −3.5…+3.5 and a finer error. The warehouse AGV in the next course uses one.

**Hint:** Turn on **Sensor rays** to see the five eyes as dots under the bar, dark when they see the line.

## Quiz

```yaml
- question: Eyes 4 and 5 (weights +1 and +2) see the line. What is the error?
  options:
    - "+1.5"
    - "+3"
    - "−1.5"
  answer: 0
  explanation: The error is the average of the weights of the eyes that see the line, (1 + 2) / 2 = 1.5.
- question: The error is +1 and K_P is 55, BASE 150. What does drive() get?
  options:
    - drive(95, 205)
    - drive(205, 95)
    - drive(150, 150)
  answer: 1
  explanation: Positive error is a line to the right, so the left wheel speeds up to 150 + 55 and the right slows to 150 − 55. The car turns right.
- question: What happens if K_P is far too high?
  options:
    - The car cannot make the bends
    - The car overcorrects and swings from side to side across the line
    - The motors stop
  answer: 1
  explanation: A small error gives a huge turn, which overshoots to a large error on the other side, and so on.
- question: No eye sees the line. Why does lineError return ±2.5 instead of 0?
  options:
    - So the car keeps turning back toward the side where it lost the line
    - Because 0 would crash the program
    - To make the car stop
  answer: 0
  explanation: The line was last seen on that side. An error larger than any real one makes the car turn hard back toward it.
```
