---
title: "Platooning: three cars in a convoy"
slug: 01-platoon
order: 1
summary: Three cars run the same sketch on three Unos. The leader drives a speed plan and shares it over MQTT; the followers hold a 20 cm gap with feedforward from the car ahead and feedback from their own sonar.
durationMinutes: 75
level: advanced
parts: [l298n, hc-sr04]
goals:
  - Run one sketch on several robots, each finding its role from its robot number
  - Explain why feedback from a sonar alone makes a convoy lag and stretch
  - Combine feedforward from MQTT with feedback from a sensor
  - Explain string stability, and why each car listens to the car directly ahead
---

Trucks on a motorway driving a few metres apart to save fuel, trains of carts in a warehouse, a line of robot cars in a classroom: they are all **platoons**. Each vehicle follows the one in front at a short, steady gap. A driver could not hold that gap safely. A controller that knows what the car ahead is about to do can.

The **Sandbox** tab has three 2WD cars on a straight road, 30 cm apart centre to centre, all facing east. Each has its own **Uno** running the same sketch, a sonar on its nose, and the network module. They share one MQTT broker. Car 0 is in front.

This is the first lesson where the simulator runs several boards at once. Every board steps in lockstep with the one physics world, so the cars see each other exactly where they are.

### One sketch, many robots

Writing one sketch per car would mean three copies to keep in step. Instead every car runs the same code and asks "who am I?" at start-up. The simulator writes each robot's number in **EEPROM byte 0** before the run (as you would once, with a small setup sketch, on real boards): 0 for the first car, 1 for the second, 2 for the third.

```cpp
id = EEPROM.read(0);
if (id == 255) id = 0;  // a fresh EEPROM reads 0xFF: lead
```

Car 0 leads. Car n follows car n − 1.

### Why a sonar is not enough

A follower with only its sonar sees the gap grow when the car ahead speeds up, and only then speeds up itself. By then the car ahead is faster still. The gap overshoots, the follower brakes, and so on. Each car in the line adds its own delay, so the third car lags more than the second. Errors that grow down the line make a platoon **string unstable**: a small speed change at the front becomes a stop-and-go wave at the back. This is what happens in a traffic jam with no accident.

### Feedforward plus feedback

The fix is to tell each follower what the car ahead is doing **now**. Every 50 ms each car publishes the duty it is driving at on `platoon/<id>/duty`. A follower subscribes to the car ahead's topic and drives at the same duty (the **feedforward**), plus a correction from its own sonar (the **feedback**):

duty = duty_ahead + KP · (gap − 20 cm)

The feedforward does most of the work: if all cars are the same, the same duty gives the same speed, and the gap stays as it is. The feedback fixes what the feedforward gets wrong (a weaker motor, a slipping wheel). The follower then publishes its own duty, so the car behind it gets the same news one link later.

One follower as a block diagram. The duty of the car ahead arrives over MQTT and is added after the sonar loop, and the result is shared with the car behind:

```blocks
title Platoon follower: feedforward plus sonar feedback
row want:io:"20 cm" -> s:sum -> kp:"KP" -> add:sum -> motors:"L298N + motors" -> car:plant:"follower"
row ahead:io:"platoon/(n−1)/duty"@3 pub:io:"platoon/n/duty"
edge ahead -> add
edge add -> pub "own duty"
sign want -> s -
back car -> s + "gap (sonar)"
```

## Step 1: Check the wiring

The L298N is on ENA 9, IN1 8, IN2 7, IN3 5, IN4 4, ENB 3. The HC-SR04 is on TRIG D11 and ECHO D12, with VCC on 5V and GND on GND. Each car has the same circuit; the canvas shows it once.

**Hint:** If the sonar reads 400 cm all the time, ECHO is on the wrong pin: `pulseIn` waits for an echo that never comes.

## Step 2: Find the car's role

`setup()` reads the robot number, makes the two topic names with `sprintf` and subscribes to the car ahead:

```cpp
sprintf(myTopic, "platoon/%d/duty", id);
sprintf(aheadTopic, "platoon/%d/duty", id - 1);
...
if (id > 0) mqtt.subscribe(aheadTopic);
```

`onMessage` keeps the latest duty from that topic in `aheadDuty`.

**Hint:** The Serial Monitor shows "car 0" for the first robot. In the sandbox all boards print to it; robot 0's output is shown.

## Step 3: The leader's plan

Car 0 runs a fixed plan, `leaderDuty(millis())`: still for 1 s, then duty 170 until 6 s, 110 until 9 s, then stop. Two speed changes and a stop are what the followers must handle.

**Hint:** A real leader would follow a line or a lane; a fixed plan keeps this lesson about the following.

## Step 4: Follow

In the start project a follower's duty is

```cpp
duty = 0;  // Step 4: feedforward plus feedback
```

Replace it with feedforward plus feedback:

```cpp
long error = sonarCm() - GAP_CM;  // positive: too far back
duty = aheadDuty + KP * error;
```

Two safety lines follow and stay: a gap under half the target stops the car at once, and the duty is limited to −120…220. Every car then publishes the duty it drives at.

Run it, then check your work. The grader checks that both followers stay 15–45 cm behind the car ahead for 90 % of the run after the first 1.5 s, that the leader drives at least 2 m, and that no two cars ever touch.

**Hint:** Watch the 2D view: the three cars should move off nearly together and keep even gaps through the slow-down.

## Step 5: Common mistakes, and going further

**Feedback only.** Remove `aheadDuty +` and the followers only react to the gap. With a weak KP they fall a metre or more behind; with a strong KP they surge and brake. Neither keeps the convoy.

**Listening to yourself.** Subscribe to `platoon/<id>` instead of `platoon/<id − 1>` and each follower hears only its own duty, which starts at 0. The convoy starts late and stretches.

**Following the leader instead of the car ahead.** It looks better (everyone hears the leader at once) and works on a short line. But a follower then does not know what the car directly in front of it is doing when that car is correcting a gap, and the errors are no longer damped link by link.

**Exercises:**

- Change `GAP_CM` to 10. What limits how close the cars can follow? (Think about the sonar's update rate and the cars' braking.)
- Add a fourth car (add a fourth entry to the world's `fleet`). Does the gap error get bigger toward the back?
- Publish every 200 ms instead of 50. What happens when the leader brakes?

**Going further:** real platoons (cooperative adaptive cruise control, CACC) send acceleration as well as speed, and use a gap that grows with speed (a time gap) so the convoy stays safe at motorway speeds.
**Hint:** The grader's message names the car that fell out of the gap and when; start with that car.

## Quiz

```yaml
- question: How does each car know whether it leads or follows?
  options:
    - Each car has a different sketch
    - It reads its robot number from EEPROM byte 0
    - It measures its position on the road
  answer: 1
  explanation: One sketch runs on every board; the number in EEPROM gives each its role.
- question: Why does a follower with only its sonar lag behind?
  options:
    - The sonar is too slow
    - It only reacts after the gap has changed, so it is always a step behind the car ahead
    - Its motors are weaker
  answer: 1
  explanation: Feedback acts on an error that has already happened; feedforward acts on what the car ahead is doing now.
- question: In duty = aheadDuty + KP × (gap − 20), which part is the feedforward?
  options:
    - KP × (gap − 20)
    - aheadDuty
    - "20"
  answer: 1
  explanation: aheadDuty is what the car ahead is doing, sent over MQTT before the gap changes.
- question: What is a string-unstable platoon?
  options:
    - One where errors grow from car to car down the line
    - One where the cars drive in a circle
    - One with too many cars
  answer: 0
  explanation: Small speed changes at the front become larger at the back, like stop-and-go waves in traffic.
```
