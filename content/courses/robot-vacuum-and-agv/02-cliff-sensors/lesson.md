---
title: "Cliff sensors"
slug: 02-cliff-sensors
order: 2
summary: Two infrared sensors looking down at the floor stop the robot vacuum at the top of the stairs.
durationMinutes: 45
level: intermediate
parts: [l298n, limit-switch, ir-obstacle]
goals:
  - Use an IR obstacle sensor pointed at the floor as a cliff sensor
  - Explain why a sensor must see a drop before the wheels reach it
  - Work out a robot's stopping distance and place sensors to match it
  - Give a safety check priority over every other behaviour
---

A robot vacuum that falls down the stairs breaks, and may hurt someone. Every real one has **cliff sensors**: small infrared sensors under the front edge, looking down. While they see the floor a couple of centimetres away, all is well. When the floor disappears, the robot stops and backs away before its wheels reach the edge.

The robot from the last lesson has two IR obstacle modules (`cliffL`, `cliffR`) under its front edge, 30° to each side of the nose. In this lesson you wire them and add the check. The robot starts near the open top of the stairs, facing them.

### An obstacle sensor as a cliff sensor

The FC-51 module shines infrared light and has a receiver next to the LED. If something is close enough (under about 10 cm here) the light reflects back and the module's OUT pin goes **LOW**. Normally you point it forward to see walls. Point it down at the floor 2.5 cm below, and it always sees "an obstacle": the floor. Over the stairs there is nothing within range, no reflection, and OUT goes **HIGH**.

| Under the sensor | OUT  |
| ---------------- | ---- |
| floor            | LOW  |
| a drop           | HIGH |

### How far ahead must it look?

When the sensor sees the edge, the robot is still moving. Its motors need a moment to brake: from 0.5 m/s this robot rolls about 4 cm before it stops. The sensors sit 7.4 cm ahead of the robot's centre, and the front caster ball touches the floor 5.3 cm ahead of it. So when a sensor crosses the edge, the caster is still about 2 cm from it, and the robot then has 2 cm to stop.

That is not enough at full speed. The robot from the last lesson drives at duty 140 (about 0.4 m/s), and the escape brakes before it backs off. Safety designs are always like this: work out the worst case, and leave room for it.

The cliff check comes before everything else in the loop:

```blocks
title Cliff check first
row cliff:io:"cliffL, cliffR (HIGH = no floor)" -> chk:"drop?" -> esc:state:"brake, back off, turn"
row clean:state:"clean (bump and turn)"@2
edge chk -> clean "floor OK"
back esc -> chk "next loop"
```

## Step 1: Wire the cliff sensors

| Sensor pin | Board pin |
| ---------- | --------- |
| cliffL OUT | A0        |
| cliffR OUT | A1        |

VCC and GND are wired. In `setup()`:

```cpp
const int CLIFF_L = A0, CLIFF_R = A1;
...
pinMode(CLIFF_L, INPUT);
pinMode(CLIFF_R, INPUT);
```

The modules drive their OUT pins themselves, so no pull-up is needed.

**Hint:** Check that `cliffL` goes to A0 and `cliffR` to A1. Swapped wires still stop the robot, but it then turns toward the edge instead of away from it.

## Step 2: Check for a drop first

The cliff check goes before the bumper check, so a drop always wins:

```cpp
void loop() {
  bool cliffL = digitalRead(CLIFF_L) == HIGH;
  bool cliffR = digitalRead(CLIFF_R) == HIGH;
  if (cliffL || cliffR) {
    Serial.println("cliff");
    escape(400, cliffR);  // turn away from the side that saw the edge
  } else if (digitalRead(BUMP) == LOW) {
    Serial.println("bump");
    escape(250, random(2) == 0);
  } else {
    drive(140, 140);
  }
}
```

`escape` now takes how long to back off and which way to turn. After a cliff it backs off longer (400 ms) and turns away from the edge: if the right sensor saw it, turn left.

```cpp
void escape(int backMs, bool left) {
  drive(0, 0);  // brake first
  delay(60);
  drive(-160, -160);
  delay(backMs);
  int turnMs = random(200, 900);
  if (left) drive(-170, 170);
  else drive(170, -170);
  delay(turnMs);
}
```

**Hint:** `||` means "or": the robot escapes if either sensor sees a drop.

## Step 3: Clean by the stairs

Run it. The robot drives at the stairs, stops at the edge, backs away and turns, and cleans on. Run it a few times with different seeds (`randomSeed(7)`): it never falls.

When you check your work, the checker runs the robot for 30 seconds from next to the stairs. It must never tip over (a fall shows as a large tilt), it must see the edge at least once, and it must keep cleaning: an eighth of the floor swept.

```simulator
solution
```

**Hint:** If the robot falls when it meets the edge at an angle, look at where the sensors are: a sensor must reach the edge before the wheel on its side does.

### Common mistakes

- **No cliff check.** The robot drives off the top of the stairs.
- **Inverted logic.** Taking LOW for a drop makes the floor look like a cliff everywhere: the robot backs and turns forever and never cleans.
- **Checking the bumper first.** If the robot bumps a banister right at the edge, the bumper escape runs first and may back it the wrong way. Safety checks go first.
- **Driving too fast.** At full speed the robot rolls past the edge before it stops.

## Step 4: Going further

- **Measure the margin.** Print `millis()` when a cliff is seen, and stop the robot (`drive(0,0); while (true);`) to see how far over the edge the sensor ends up. Try faster speeds until it falls; that is your speed limit.
- **Three sensors.** Real vacuums have four to six. Where would you put a third?
- **Go home.** The room has a small green dock zone. Add a timer: after 50 s, stop cleaning and look for the dock with a sensor of your choice.

**Hint:** Cliff sensors also see dark carpet as a drop on some real robots: black absorbs infrared. That is a known problem with real vacuums.

## Quiz

```yaml
- question: What does the cliff sensor's OUT pin read over the floor?
  options:
    - HIGH
    - LOW
    - It depends on the robot's speed
  answer: 1
  explanation: "The floor reflects the infrared light back, which the module reports as an obstacle: OUT LOW."
- question: Why does the cliff check come before the bumper check?
  options:
    - It is faster
    - A drop is the most dangerous case, so it must win over every other behaviour
    - The bumper only works after the cliff sensors
  answer: 1
  explanation: Giving the safety check priority means nothing else can stop it from acting.
- question: The right cliff sensor sees a drop. Which way should the robot turn after backing off?
  options:
    - Left, away from the edge
    - Right, toward the edge
    - It does not matter
  answer: 0
  explanation: The edge is on the right, so turning left points the robot away from it.
- question: Why must the sensors sit ahead of the wheels and casters?
  options:
    - So they see the edge while the robot still has room to stop
    - So they are protected from dust
    - Because the wires are shorter
  answer: 0
  explanation: The robot needs some distance to brake. Sensors ahead of the wheels give it that distance.
```
