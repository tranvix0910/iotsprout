---
title: "Sumo 2: find and push the opponent"
slug: 02-sumo-find-and-push
order: 2
summary: Search with the sonar, charge what it finds and keep pushing through contact, to beat the ring's built-in opponent, a robot that hunts you back.
durationMinutes: 60
level: intermediate
parts: [l298n, hc-sr04, line-sensor]
goals:
  - Search a ring with one forward-looking sonar by spinning on the spot
  - Explain why a sonar goes blind at contact and how a hold time fixes it
  - Use friction and normal force to explain why the robot that pushes lower wins
  - Submit a run to the mini sumo leaderboard
---

Now the opponent fights back. It is a 500 g two-wheeled robot with an AI: after the 3 s start delay it turns toward your robot and drives at it, and when it gets near the edge with nobody in front of it, it goes back to the middle. Its motors are as strong as yours. Standing still, your robot is pushed out in about two seconds.

To win you need three things: **find** it, **charge** it, and **keep pushing** until it is out, all while the edge reflex from lesson 1 keeps you in. The checks here are the mini sumo leaderboard's own: the opponent leaves the ring within 20 s and your robot never does. When they pass, press **Submit run** in the Sandbox tab.

### The physics of a push

Two robots pressing nose to nose are a tug of war in reverse. Each one's wheels can push only as hard as friction lets them: F ≤ μ·N, where N is the weight on the driving wheels and μ the tyre's friction (about 0.9 here). With 0.5 kg on the wheels that is 0.9 × 0.5 × 9.81 ≈ 4.4 N. The motors can give a little less (two N20s at 7.4 V stall at about 3.4 N each), so the robot that keeps its motors at full power and its weight on its wheels wins.

The **scoop** changes the sum. The front of the steel plate is a wedge whose tip is 1 mm off the floor. When the opponent's nose rides up the wedge, part of its weight moves onto your scoop: its N drops, its grip drops with it, and your wheels gain the load it lost. That is why sumo robots are low and heavy at the front.

### Why the sonar goes blind

The HC-SR04 measures from 2 cm to 4 m. Pressed against the opponent, the echo comes back too soon and the module reports nothing. A sketch that charges only "while the sonar sees something" stops pushing the moment it touches. The fix is a **hold time**: keep charging for `HOLD_MS` after the last good reading.

## Step 1: Search, attack, back off

The sketch from lesson 1 is your start, with the search and the attack left empty. Read the state machine again:

```blocks
title Find, charge, keep pushing, stay in
row wait:state:"WAIT" search:state:"SEARCHING" attack:state:"ATTACK_ST"
row back_off:state:"BACK_OFF"@1 turn:state:"TURN"@2
edge wait -> search "START_MS (3 s)"
edge search -> attack "cm < SEE_CM"
back attack -> search "not seen for HOLD_MS"
edge attack -> back_off "edge eye sees white"
edge search -> back_off "edge eye sees white"
edge back_off -> turn "BACK_MS"
back turn -> search "TURN_MS"
note attack "keeps pushing while the sonar is blind at contact"
```

- **WAIT**: do nothing until `START_MS` (3 s).
- **SEARCHING**: spin on the spot and look.
- **ATTACK_ST**: charge.
- **BACK_OFF** and **TURN**: the edge reflex.

`loop()` measures the distance once per pass and remembers when it last saw something:

```cpp
long cm = distanceCm();
if (cm < SEE_CM) lastSeen = now;   // SEE_CM = 60: the ring is 77 cm across
```

`distanceCm()` waits at most 6 ms for the echo (`pulseIn(ECHO, HIGH, 6000)`), about 1 m of range. Nothing further away matters in a 77 cm ring, and a short timeout keeps `loop()` fast, so the edge sensors are read often.

**Hint:** In the Sandbox, turn on **Sensor rays**: the sonar's ray turns orange when it sees the opponent.

## Step 2: Spin to search

```cpp
case SEARCHING:
  drive(SEARCH, -SEARCH);  // spin right on the spot, sweeping the sonar round
  if (cm < SEE_CM) enter(ATTACK_ST);
  break;
```

`SEARCH` is 150 out of 255. The sonar's cone is about 15° wide and it reads every few milliseconds, so a slow spin never sweeps past the opponent between two readings.

**Hint:** Spinning on the spot keeps the robot near the middle while it looks, far from the edge.

## Step 3: Charge and hold

```cpp
case ATTACK_ST:
  drive(ATTACK, ATTACK);
  // Not seen for HOLD_MS (it slid away sideways): search again.
  if (now - lastSeen > HOLD_MS) enter(SEARCHING);
  break;
```

`ATTACK` is 255, full power, and `HOLD_MS` is 800. While the robots press together the sonar reads nothing, but the robot keeps pushing. If the opponent slides off to one side, 0.8 s later the robot starts searching again.

The edge reflex still wins over the attack: when your nose reaches the border while pushing, the opponent is already past it.

```simulator
solution
```

**Hint:** Watch the bout in the 2D view: your robot is the green arrow, the opponent the red square. The Telemetry lists `opponent` with its position; it is out when its distance from the centre passes 0.385 m.

### Common mistakes

- **Charging only while the sonar sees.** At contact the sonar is blind, the robot turns away and the opponent wins (try `HOLD_MS = 0`).
- **Charging at half power.** The push is a contest of forces; at duty 128 your wheels give half the force and lose.
- **A long `pulseIn` timeout.** With the default 1 s timeout, a missed echo stalls `loop()` for a second, the edge sensors are not read, and the robot drives out.
- **Forgetting the start delay.** Moving before 3 s is a foul in real contests. Here it simply gives the opponent your side to push.

### Exercises

1. Change `SEE_CM` to 30. Does the robot still find the opponent? How much later does the bout end?
2. Try `SEARCH` at 255. The robot may still win, but by how much later? Why does it overshoot?
3. Submit your fastest version to the leaderboard. What does the leaderboard show for a run that pushes the opponent out at 15.7 s?

## Step 4: Going further

- **Attack from the side.** A robot hit from the side cannot push back with its wheels. Search with a curve instead of a spin and charge when the opponent is beside you.
- **Two sonars.** One on each corner tells you whether the opponent is to the left or right of straight ahead; steer toward the closer one while charging.
- **The leaderboard.** The server compiles your code, runs it in the official ring for 20 s and records the time the opponent went out. The run is deterministic, so the same code always gets the same time; only a faster run replaces your entry.

**Hint:** The [Competitions page](/robotics/competitions) shows the mini sumo leaderboard.

## Quiz

```yaml
- question: Why does the robot keep charging for HOLD_MS after the sonar last saw the opponent?
  options:
    - Pressed against it, the sonar is closer than its 2 cm minimum and reports nothing
    - The motors need 800 ms to reach full speed
    - The rules require it
  answer: 0
  explanation: An HC-SR04 cannot measure under about 2 cm. Without the hold time the robot would stop pushing at the moment of contact.
- question: The opponent's nose rides up your scoop. What happens to its grip?
  options:
    - It drops, because part of its weight now rests on your scoop instead of its wheels
    - It grows, because it is higher
    - It stays the same
  answer: 0
  explanation: Friction is μ·N. Less weight on its wheels means a smaller N and less force to push back with.
- question: Why does distanceCm() use a 6 ms pulseIn timeout?
  options:
    - Nothing beyond about 1 m matters in the ring, and a short timeout keeps loop() fast so the edge sensors are read often
    - The HC-SR04 cannot measure beyond 6 cm
    - It makes the sonar more accurate
  answer: 0
  explanation: Sound travels about 1 m in 6 ms there and back. A long timeout could stall loop() while the robot drives out.
- question: Which behaviour wins when the robot reaches the white border while attacking?
  options:
    - The edge reflex (back off and turn)
    - The attack
    - The search
  answer: 0
  explanation: The edge check runs first and switches the state to BACK_OFF, overriding the attack.
```
