---
title: "Bump and turn"
slug: 01-bump-and-turn
order: 1
summary: A round robot vacuum covers a living room the way the first robot vacuums did, by driving until its bumper hits something and turning by a random angle.
durationMinutes: 45
level: intermediate
parts: [l298n, limit-switch, ir-obstacle]
goals:
  - Read a bumper switch with the board's internal pull-up resistor
  - Explain why random turns cover a room better than fixed ones
  - Write an escape manoeuvre (brake, back off, turn) as a function
  - Measure coverage, the share of the floor a cleaning robot has swept
---

The first robot vacuums had no map and no camera. They drove straight until they bumped into something, backed off, turned by a random angle and drove on. Given enough time, random bounces cover almost the whole floor. It is simple, it needs one switch, and it still works: many cheap vacuums clean this way today.

Your robot is round, 170 mm across, on two N20 gear motors with 43 mm wheels in the middle and a ball caster front and back, so it can spin on the spot. A bumper across its front presses a micro switch (`bump1`) on pin 2 when it touches anything. It also has two cliff sensors; you will use them in the next lesson.

The sandbox is a 3 × 2.4 m living room: a sofa, a coffee table on legs and an armchair. The right side of the room is open: it is the top of the stairs.

### Reading a switch with a pull-up

A switch connects two wires or not. The bumper switch connects pin 2 to GND when pressed. When it is not pressed, pin 2 is connected to nothing and would "float", reading random values. `pinMode(2, INPUT_PULLUP)` turns on a resistor of about 35 kΩ inside the chip from pin 2 to 5 V, so:

| Bumper  | Pin 2                |
| ------- | -------------------- |
| free    | HIGH (pulled up)     |
| pressed | LOW (shorted to GND) |

This is called **active low**: the pin goes LOW when something happens.

### Why random turns

Turn by the same angle every time and the robot often falls into a loop: wall, turn 90°, wall, turn 90°, the same four lines over and over. A random angle sends it in a new direction each time. Mathematically the robot's path then behaves like a random walk, which visits every reachable spot of a closed room if you wait long enough. Coverage grows fast at first and slows down, because the robot keeps crossing places it has already cleaned.

## Step 1: Set up the bumper

```cpp
const int BUMP = 2;

void setup() {
  Serial.begin(115200);
  motorPins();
  pinMode(BUMP, INPUT_PULLUP);
  randomSeed(42);
}
```

`randomSeed(42)` starts the Arduino's pseudo-random number generator at a fixed point. The numbers still look random, but the same seed gives the same run every time, so you can compare two versions of your sketch fairly.

**Hint:** Without `INPUT_PULLUP` the pin has nothing pulling it HIGH, and the robot may think it is bumping all the time.

## Step 2: Write the escape

```cpp
void escape() {
  drive(0, 0);  // brake first
  delay(60);
  drive(-160, -160);
  delay(250);
  // Turn for 200-900 ms (about 50-230 degrees), left or right at random.
  if (random(2) == 0) drive(-170, 170);
  else drive(170, -170);
  delay(random(200, 900));
}
```

`random(a, b)` gives a whole number from `a` up to but not including `b`. `random(2)` is 0 or 1, a coin toss. Backing off first matters: a round robot pressed against a wall can spin freely, but a robot touching a chair leg can't turn until it has some room.

```blocks
title Bump and turn
row drive:state:"DRIVE" brake:state:"BRAKE" back:state:"BACK OFF" turn:state:"RANDOM TURN"
edge drive -> brake "bumper LOW"
edge brake -> back "60 ms"
edge back -> turn "250 ms"
back turn -> drive "200 to 900 ms"
```

**Hint:** If the robot gets stuck in a corner, back off for longer.

## Step 3: Drive and bounce

```cpp
void loop() {
  if (digitalRead(BUMP) == LOW) {
    Serial.println("bump");
    escape();
  } else {
    drive(140, 140);
  }
}
```

Run it and switch to **Top-down 2D** with **Path trail** on. Watch the trail fill the room. After 30 simulated seconds the robot has swept about a sixth of the floor.

When you check your work, the checker runs the robot for 30 seconds. It counts the floor cells (5 cm squares) the robot's 17 cm body passed over: at least an eighth of the room must be swept, and the robot must notice at least one bump.

```simulator
solution
```

**Hint:** A slower robot (`drive(100, 100)`) bumps more gently but covers less floor in 30 s. Try a few speeds.

### Common mistakes

- **Testing for HIGH.** With the pull-up, a pressed bumper reads LOW. Testing `== HIGH` makes the robot escape all the time and spin in place.
- **No pull-up.** The pin floats and gives random readings.
- **Never reading the bumper.** The robot pushes against the first wall for the whole run.
- **Fixed turns.** Always turning 90° traps the robot in loops; coverage stays low.

## Step 4: Going further

- **Measure the coverage curve.** Change the checker's idea of time in your head: run 10, 20, 40 and 60 seconds and note how far the trail gets. Coverage slows down; why?
- **Spiral first.** Real vacuums start with a spiral in open floor: slowly increase the difference between the wheels. Add a spiral for the first 5 seconds.
- **Follow the edge.** After every fifth bump, follow the wall for a while (lesson 7 of the first course). Edges are where dust collects.

**Hint:** The cliff sensors are already on the robot and wired. Do not drive near the stairs yet: the next lesson is about them.

## Quiz

```yaml
- question: With pinMode(BUMP, INPUT_PULLUP), what does the pin read when the bumper is pressed?
  options:
    - HIGH
    - LOW
    - Random values
  answer: 1
  explanation: The switch connects the pin to GND, which wins over the weak pull-up resistor. Active low.
- question: Why does the robot turn by a random angle?
  options:
    - Random angles are faster to compute
    - A fixed angle can trap it in the same loop, while random angles send it somewhere new each time
    - The motors cannot turn by an exact angle
  answer: 1
  explanation: Random bounces behave like a random walk, which eventually covers the whole reachable floor.
- question: What does randomSeed(42) do?
  options:
    - Makes random() always return 42
    - Starts the pseudo-random generator at a fixed point, so every run gets the same sequence
    - Makes the numbers truly random
  answer: 1
  explanation: The Arduino's random() is pseudo-random. The same seed gives the same sequence, which makes runs repeatable.
- question: Why does coverage grow more slowly as the run goes on?
  options:
    - The battery runs down
    - The robot more and more often crosses floor it has already swept
    - The checker stops counting
  answer: 1
  explanation: Early on almost every path is new floor. Later most paths cross cleaned floor, so each second adds less.
```
