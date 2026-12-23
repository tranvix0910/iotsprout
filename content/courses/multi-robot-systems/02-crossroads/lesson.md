---
title: "Giving way at a crossroads"
slug: 02-crossroads
order: 2
summary: Two cars meet at a crossroads where neither can see the other. Car 0 has priority and tells car 1 over MQTT when the crossing is clear; car 1 waits at its stop line. A small state machine and one message keep them apart.
durationMinutes: 60
level: advanced
parts: [l298n]
goals:
  - Write a robot's behaviour as a state machine with clear states and transitions
  - Use a message to share a resource (the crossing) between two robots
  - Estimate distance from speed and time when there are no encoders
  - Explain why a safe protocol must handle a message that never comes
---

At a crossroads, two drivers must agree who goes first. Traffic lights decide for them; at a quiet junction, a rule does ("give way to the right", or a stop sign). Robots in a warehouse face the same problem at every aisle crossing, and they solve it by **talking**: one asks for the crossing, the other waits until it is free.

The **Sandbox** tab has two plain 2WD cars on two roads that cross in the middle of a 4 × 4 m floor. Car 0 starts 1.2 m west of the crossing, heading east. Car 1 starts 1.2 m south, heading north. The yellow square is the crossing box. Driven blind, they meet in it. There are no sensors on these cars at all: the only thing that can keep them apart is MQTT.

### The crossing as a shared resource

The box is a **shared resource**: only one car may be in it at a time. This is the same problem as two programs writing to one file, and the solution is the same: a **lock**. Car 0 holds it from the start (it has priority) and publishes `busy` on `cross/0`. When it is through, it publishes `clear`. Car 1 may enter only after it has heard `clear`.

### A state machine

Car 1's behaviour is a **state machine**: it is always in exactly one of four states, and each state has a rule for when to move to the next.

| State    | The car | Moves on when                       |
| -------- | ------- | ----------------------------------- |
| DRIVE_IN | drives  | it has reached its stop line → WAIT |
| WAIT     | stands  | it has heard `clear` → CROSS        |
| CROSS    | drives  | it has reached its goal → DONE      |
| DONE     | stands  | (never)                             |

Writing it this way makes each case easy to read and to check, and nothing happens "between" states.

The same machine as a diagram. Car 0's `clear` message on `cross/0` is the only thing that moves car 1 out of WAIT:

```blocks
title Car 1's crossing state machine
row din:state:"DRIVE_IN" wait:state:"WAIT" cross:state:"CROSS" done:state:"DONE"
row car0:io:"car 0: clear on cross/0"@1
edge din -> wait "at stop line"
edge wait -> cross "heard clear"
edge cross -> done "at goal"
edge car0 -> wait
```

## Step 1: Check the wiring

Each car has only its L298N: ENA 9, IN1 8, IN2 7, IN3 5, IN4 4, ENB 3. No sonar: round a corner it would not see the other car anyway.

**Hint:** Both cars run the same sketch; car 0 and car 1 differ only by the number in EEPROM byte 0.

## Step 2: Distance from time

The cars have no encoders. They drive at a fixed duty of 150, which on this car is about 0.38 m/s (measured by timing 1 m in the sandbox). The sketch adds up the time it spends driving and multiplies:

distance = SPEED × time driving

Time spent waiting does not count, so car 1 still knows how far it has come after standing at its line.

**Hint:** Dead reckoning by time is only as good as the speed constant. A heavier car or a lower battery is slower, and every distance comes out short. Encoders (as in the lidar lesson) fix that.

## Step 3: Car 0 announces the crossing

Car 0 publishes `busy` as soon as it is connected, drives through, and once it has driven 1.75 m (the whole car is past the box) publishes `clear`:

```cpp
if (!told && d > PAST_BOX) {
  mqtt.publish("cross/0", "clear");
  told = true;
}
```

**Hint:** `told` makes sure the message is sent once, not every loop.

## Step 4: Car 1 waits for clear

`onMessage` sets `clear` when the payload is exactly `clear`. In the start project the WAIT state moves on straight away:

```cpp
if (state == WAIT) {  // Step 4: wait for car 0's clear
```

Make it wait for the message:

```cpp
if (state == WAIT && clear) {
  state = CROSS;
  Serial.println("crossing");
}
```

Run it, then check your work. The grader checks that each car reaches the goal past the crossing on its own road, that the two cars never come within 25 cm of each other, and that neither hits anything.

**Hint:** In the 2D view car 1 should stop just short of the box, wait while car 0 passes, then go.

## Step 5: Common mistakes, and going further

**Not stopping.** If car 1 goes straight from DRIVE_IN to CROSS, both cars arrive at the box at the same moment and collide.

**A message that never comes.** If car 0 forgets to publish `clear`, car 1 waits at its line for ever. That is **safe** (no collision) but not **live** (it never gets anywhere). A real protocol adds a timeout and a way to ask again. Which is worse for a robot: waiting for ever, or crossing on a guess?

**A lost message.** MQTT over a real network can drop a message. Publishing `clear` with `retain` set means a car that subscribes late still hears it.

**Exercises:**

- Swap the priority: make car 1 go first and car 0 wait.
- Add a timeout: if car 1 has waited 5 s without hearing anything, print "no answer" and keep waiting. Why not just cross?
- Add a third car from the north. What has to change in the protocol? (Look up "mutual exclusion" and "token passing".)

**Going further:** warehouse fleets use a traffic manager that hands out crossings like tokens, or a reservation table of which robot may be in which cell at which time.
**Hint:** Print the state every time it changes; a state machine is easiest to debug from its transitions.

## Quiz

```yaml
- question: Why is the crossing box like a lock in a program?
  options:
    - Only one car may be in it at a time, so the cars must agree who holds it
    - It locks the cars' wheels
    - It needs a password
  answer: 0
  explanation: The box is a shared resource; the clear message hands it from car 0 to car 1.
- question: What is car 1's state while it stands at its stop line?
  options:
    - DRIVE_IN
    - WAIT
    - CROSS
  answer: 1
  explanation: It stays in WAIT until it has heard clear.
- question: Car 0 never sends clear. What happens?
  options:
    - The cars collide
    - Car 1 waits at its line for ever; safe, but it never arrives
    - Car 1 crosses after a timeout
  answer: 1
  explanation: The protocol is safe without the message but not live; a real one adds a timeout and a retry.
- question: How do these cars know how far they have driven?
  options:
    - Wheel encoders
    - A known speed multiplied by the time spent driving
    - GPS
  answer: 1
  explanation: Dead reckoning by time; it is only as good as the speed constant.
```
