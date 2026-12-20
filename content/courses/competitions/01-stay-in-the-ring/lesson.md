---
title: "Sumo 1: stay in the ring"
slug: 01-stay-in-the-ring
order: 1
summary: A mini sumo robot reads the ring's white border with three edge sensors and backs away from it, so it can push a standing opponent out without falling out itself.
durationMinutes: 50
level: intermediate
parts: [l298n, hc-sr04, line-sensor]
goals:
  - Explain the mini sumo rules and why the first rule of sumo is "do not leave the ring"
  - Read three TCRT5000 reflective sensors and tell white from black
  - Write a behaviour that always wins over the others (an edge reflex)
  - Work out how far a robot travels before it can stop, and why it must back off before turning
---

Robot sumo copies the Japanese sport: two robots in a round ring, and the first one pushed out loses. The **mini sumo** class most school contests use has simple rules: the robot fits in a 10 × 10 cm square, weighs at most 500 g, and the ring (the _dohyo_) is a black disc 77 cm across with a 2.5 cm white border. After the start signal both robots wait five seconds (three in this sandbox), then move on their own.

The robot in this course is the W14 sumo robot: a 4 mm steel plate with a scoop on the nose, two N20 gear motors on 43 mm wheels, a 2S LiPo, an Uno, an HC-SR04 sonar looking ahead and a bar of three TCRT5000 edge sensors under the nose. All together it weighs 497 g.

Before you can win, you must not lose by yourself. A robot that charges in a straight line reaches the edge in about half a second and drives out. So this lesson builds the **edge reflex** first; the next lesson adds the search and the charge. Here the opponent stands still (its motors are off, so its wheels brake), and the check is that your robot pushes it out and stays in for 20 seconds.

### How the edge sensor sees white

A TCRT5000 is an infrared LED and a phototransistor side by side, looking down. White paint reflects most of the light back into the phototransistor; black paint absorbs it. The module's comparator (an LM393) turns that into a digital output: **LOW over white**, HIGH over black. That is the opposite of what many people guess, so write it down.

The three eyes sit 40 mm apart across the nose: OUT1 on the left, OUT2 in the middle, OUT3 on the right. Which eye sees white first tells you which way the edge is.

### How far does it go before it stops?

At full power the robot drives at about 0.5 m/s. The sketch checks the sensors about every millisecond, but the motors cannot stop the robot at once: reversing the motors brakes it in roughly 0.1 s, during which it travels about half its speed times the time, s = ½·v·t = ½ × 0.5 × 0.1 = 2.5 cm. The eyes are 4 cm ahead of the plate's centre and the border is 2.5 cm wide, so the robot has the border plus a little black to stop in. Turning on the spot instead of backing off does not stop the forward motion first: the nose keeps sliding outward while it turns.

## Step 1: Wire the edge sensor

The motors, the L298N and the sonar are wired already. Connect the edge sensor's outputs to the analog pins, which work as plain digital inputs too:

- OUT1 (left) to **A0**
- OUT2 (centre) to **A1**
- OUT3 (right) to **A2**

VCC goes to 5V and GND to GND, as for any module.

**Hint:** Press "Check my work": this step only checks the three signal wires.

## Step 2: Read which eye sees white

```cpp
const int EDGE[3] = {A0, A1, A2};

// Which edge eye sees white: -1 left, 0 centre, 1 right, 2 none.
int edgeSeen() {
  if (digitalRead(EDGE[0]) == LOW) return -1;
  if (digitalRead(EDGE[2]) == LOW) return 1;
  if (digitalRead(EDGE[1]) == LOW) return 0;
  return 2;
}
```

`setup()` sets the three pins as `INPUT`. The left and right eyes are checked first because they tell the robot which way to turn; the centre eye only says "edge straight ahead".

**Hint:** Open the Sandbox tab and turn on **Sensor rays**. The telemetry lists `edge1 (line)` and says "over the line" whenever an eye is over the white border.

## Step 3: Back off, then turn away

The sketch is a **state machine**: the variable `state` says what the robot is doing (`WAIT`, `SEARCHING`, `ATTACK_ST`, `BACK_OFF`, `TURN`), and `enter(s)` switches state and remembers the time in `since`. The edge reflex goes before everything else in `loop()`:

```cpp
int edge = edgeSeen();
if (edge != 2 && state != BACK_OFF && state != TURN) {
  // White under the nose: back off, then turn away from the side that saw it.
  turnDir = edge < 0 ? 1 : -1;
  enter(BACK_OFF);
}
```

and the two states it starts:

```cpp
case BACK_OFF:
  drive(-200, -200);
  if (now - since > BACK_MS) enter(TURN);   // BACK_MS = 250
  break;
case TURN:
  drive(200 * turnDir, -200 * turnDir);
  if (now - since > TURN_MS) enter(SEARCHING);   // TURN_MS = 300
  break;
```

If the left eye saw white, the edge is on the left, so `turnDir = 1` turns right, away from it. The check `state != BACK_OFF && state != TURN` stops the reflex from restarting itself while the robot is still over the border on its way back.

```blocks
title The sumo state machine, with the edge reflex
row wait:state:"WAIT" search:state:"SEARCHING" attack:state:"ATTACK_ST"
row back_off:state:"BACK_OFF"@1 turn:state:"TURN"@2
edge wait -> search "START_MS passed"
edge search -> attack "sonar sees < SEE_CM"
edge attack -> back_off "white under an eye"
edge search -> back_off "white under an eye"
edge back_off -> turn "BACK_MS"
back turn -> search "TURN_MS"
note back_off "the edge reflex wins over every other state"
```

Why put the reflex first? Because it must **win over** every other behaviour. When the robot is charging at an opponent and reaches the border, staying in matters more than the push. Robotics calls this a _subsumption_ order: higher-priority behaviours override lower ones.

```simulator
solution
```

**Hint:** If the robot still drives out, check the comparison: white is `LOW`. A robot that reads `HIGH` as white thinks the whole black ring is the edge.

### Common mistakes

- **White read as HIGH.** The robot sees "edge" everywhere on the black ring and misses the real border.
- **Turning without backing off first.** The nose keeps moving outward during the turn and crosses the border.
- **The reflex at the end of `loop()`.** Another state runs `drive()` first, and for that pass the robot keeps going.
- **Backing off for too short a time.** 50 ms is not enough to stop and leave the border; the next pass sees white again and the robot jitters on the edge.

### Exercises

1. Set `BACK_MS` to 100. Does the robot still stay in? Watch the 2D view as it touches the border.
2. Make the centre eye turn the robot by a random direction instead of always the same one.
3. Print the state names on the Serial monitor (the sketch already does) and count how often the robot meets the edge in 20 s.

## Step 4: Going further

- **Real rings are raised.** A real dohyo stands 2.5 cm off the floor, so a robot that leaves it falls. In the sandbox the ring is painted on a flat floor; the grader checks whether your robot's centre leaves the circle.
- **Rear sensors.** A robot being pushed backward needs eyes at the back too. Add a fourth sensor at the tail in the Robot tab and wire it to A3.
- **Sensor height.** A TCRT5000 reads best 2 to 10 mm above the surface. Mounted higher, the white border's reflection spreads out and the output flickers.

**Hint:** Open the World tab to see the ring: a goal zone called `ring` 0.385 m in radius, and the white border drawn as a floor line.

## Quiz

```yaml
- question: What does a TCRT5000 edge module output over the white border?
  options:
    - LOW
    - HIGH
    - A PWM signal
  answer: 0
  explanation: White reflects the infrared light back to the phototransistor, and the comparator pulls OUT low. Over black it stays high.
- question: The left edge eye sees white. Which way should the robot turn after backing off?
  options:
    - Right, away from the edge
    - Left, toward the edge
    - It does not matter
  answer: 0
  explanation: The edge is on the left, so turning right points the robot back toward the middle of the ring.
- question: Why does the edge check come before the search and the attack in loop()?
  options:
    - Staying in the ring matters more than any push, so the reflex must override the other behaviours
    - It makes the sketch shorter
    - The sonar needs the edge pins to be read first
  answer: 0
  explanation: Behaviours are ordered by priority. Leaving the ring loses the bout, so the edge reflex overrides everything.
- question: Why back off before turning instead of turning straight away?
  options:
    - Turning on the spot does not stop the forward slide, so the nose would cross the border
    - The motors cannot turn without backing off
    - Backing off charges the battery
  answer: 0
  explanation: The robot still moves outward while it brakes. Reversing first stops that motion and moves the nose back off the border.
```
