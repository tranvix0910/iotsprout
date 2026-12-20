---
title: "Line race: fast and on the line"
slug: 03-line-race
order: 3
summary: Tune a PD line follower for speed on the race loop and slow it in bends, then race the clock from the start gate to the finish.
durationMinutes: 50
level: intermediate
parts: [l298n, line-sensor-5]
goals:
  - Write a PD steering controller on a 5-eye line sensor from memory
  - Explain the trade-off between speed and staying on the line in a bend
  - Slow the robot in proportion to the steering error
  - Read a timed run the way a race official does
---

A line-following race is the oldest robot competition. The track is a black line on a light floor; the robot that laps it fastest wins, and leaving the line ends the run. The race loop here is about 6.5 m long: a long top straight, a hairpin, an S bend in the middle and a long bottom straight. The clock starts when your robot drives through the green start gate and stops when it reaches the finish zone behind the gate, after passing the half-way mark.

The robot is the W1 2WD car with a 5-eye TCRT5000 bar, the same as in _Self-driving basics_. If the PID line follower there is new to you, do that lesson first: this one starts where it ended.

### Why corners limit speed

Driving round a curve of radius r at speed v needs a sideways (centripetal) acceleration a = v²/r. The tyres can give at most a = μ·g, about 8 m/s² here, so the car slides only above v = √(μ·g·r). For the hairpin's 0.25 m radius that is about 1.4 m/s, faster than this car can go. So the real limit is the **sensor**: the eyes sit 10 cm ahead of the axle and see only 3 cm to each side. At speed, the line leaves the bar's view in a bend before the controller has turned the car enough. Slowing in bends gives the controller time.

### The controller

The error e is the weighted average of the eyes that see the line: −2 (far left) to +2 (far right). The steering is

turn = K_p·e + K_d·(e − e_previous)

```blocks
title PD steering with slow-down in bends
row eyes:io:"5 eyes" -> err:"error e (−2…+2)" -> kp:"K_p" -> s:sum -> mix:"base ± turn" -> car:plant:"car"
row d:"e − e_previous"@2 -> kd:"K_d"
row slow:"BASE − 25·|e|"@4
edge err -> d
edge kd -> s
edge err -> slow
edge slow -> mix "base"
back car -> eyes "line position"
note s "turn"
```

The proportional term turns toward the line; the derivative term, the change since the last pass, damps the swing so the car does not overshoot. The wheel speeds are base + turn and base − turn.

## Step 1: Read the bar

The sketch reads the five eyes every 10 ms:

```cpp
int seen = 0;
float sum = 0;
for (int i = 0; i < 5; i++)
  if (digitalRead(EYES[i]) == HIGH) {   // HIGH: black line under this eye
    sum += i - 2;
    seen++;
  }
float error = seen ? sum / seen : (lastError < 0 ? -2.5 : 2.5);
```

When no eye sees the line, the car keeps turning the way it last went (an error of ±2.5), which finds the line again after a sharp bend.

**Hint:** The Sandbox's telemetry shows `line1 (line)`: "over the line" means at least one eye sees it.

## Step 2: Steer with PD

```cpp
float turn = KP * error + KD * (error - lastError);   // KP = 70, KD = 160
lastError = error;
```

Positive error means the line is to the right, so the left wheel speeds up: `drive(base + turn, base - turn)`.

**Hint:** If the car turns away from the line at the first bend, the two sides in `drive()` are swapped.

## Step 3: Slow down in bends

```cpp
int base = BASE - 25 * abs(error);   // BASE = 230
drive(base + turn, base - turn);
```

On a straight the error is 0 and the car runs at 230. With the line under an outer eye (|e| = 2) the base drops to 180, so the turn makes up more of each wheel's speed and the car turns tighter.

```simulator
solution
```

The check is the line race leaderboard's own: one full lap within 30 s. The reference finishes in 22.2 s.

**Hint:** Press **Submit run** in the Sandbox tab when the lap passes. Your time is the server's, measured from the start gate to the finish.

### Common mistakes

- **Swapped sides in `drive()`.** The car steers away from the line and leaves it at once.
- **A gain too small for the hairpin.** With K_p = 15 the car turns too gently and runs wide.
- **No `lastError = error`.** The D term then compares with 0 every time and becomes a second P term.
- **A loop without a fixed delay.** The D term divides by the time between passes; if that changes, so does the damping.

### Exercises

1. Remove the D term (K_d = 0). The car still laps, but how much slower? Watch it wobble on the straights.
2. Raise `BASE` to 255. Does it still lap? Where does it lose the line?
3. Change 25 to 40 in the bend slowdown. Is the lap faster or slower, and why?

## Step 4: Going further

- **Look ahead.** A wider bar sees bends earlier. Mount a QTR-8 (8 eyes, 9.5 mm apart) and use an analog error for finer steering.
- **Learn the track.** Count the bends on the first lap with the wheel encoders, then on later laps speed up on the straights you know are coming.
- **Race rules.** Real contests allow a few restarts and give the best of three laps. Here every submitted run is one lap and only your fastest counts.

**Hint:** The [Competitions page](/robotics/competitions) shows the line race leaderboard.

## Quiz

```yaml
- question: What limits this car's speed in the hairpin?
  options:
    - The line leaves the sensor bar's view before the controller has turned enough
    - The tyres slide at 0.3 m/s
    - The motors cannot go faster in a bend
  answer: 0
  explanation: Tyre grip allows about 1.4 m/s in that bend; the bar seeing only 3 cm to each side is the tighter limit.
- question: What does the D term do in the steering?
  options:
    - It damps the swing by reacting to how fast the error changes
    - It removes a steady offset
    - It sets the base speed
  answer: 0
  explanation: K_d times the change in error opposes fast swings, so the car settles on the line instead of overshooting.
- question: With BASE = 230 and an error of 2, what base speed does the sketch use?
  options:
    - "180"
    - "230"
    - "205"
  answer: 0
  explanation: 230 − 25 × 2 = 180.
- question: When does the lap clock start?
  options:
    - When the robot crosses the start gate
    - When the sketch starts
    - When the robot first sees the line
  answer: 0
  explanation: The lapTime rule starts the clock at the start gate and stops it in the finish zone after the half-way mark.
```
