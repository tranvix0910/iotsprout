---
title: "A drone swarm flies a triangle"
slug: 03-drone-swarm
order: 3
summary: Three GPS quadcopters run one sketch. Drone 0 flies two waypoints and shares its position over MQTT; drones 1 and 2 hold their places in a triangle behind it by chasing the leader's position plus an offset, with its velocity as feedforward.
durationMinutes: 90
level: advanced
parts: [esc, mpu6050, vl53l0x, gps-neo6m]
goals:
  - Put several drones' positions in one shared frame
  - Hold a formation as a leader's position plus a fixed offset for each follower
  - Estimate the leader's velocity from its messages and use it as feedforward
  - Keep drones apart by choosing offsets and checking the spacing
---

Light shows with hundreds of drones, search patterns over a field, a formation that carries a load together: a **swarm** is many simple flyers following simple rules. The simplest rule of all is **leader–follower**: one drone flies a route, and each of the others keeps a fixed place relative to it.

The **Sandbox** tab has three 450 mm quadcopters lined up 1.5 m apart on a grass field. Each has its own **Nano** running the same flight controller sketch from the multirotor course: angle and rate loops, altitude hold on a VL53L0X, and position hold on a NEO-6M GPS. Each also has the network module, and all three share one broker. Drone 0 is in the middle.

The goal: drone 0 takes off and flies 6 m east in two waypoints. Drones 1 and 2 keep a triangle behind it, 1.5 m back and 1.2 m to either side, for most of the flight, all three at least 1 m up and never closer than 80 cm.

### One frame for everyone

Each drone's GPS position in the sketch starts at (0, 0) at its own first fix. Drone 1's (0, 0) is not drone 0's. To compare positions, every drone adds its **take-off place** in the field (`START[id]`) to its own position before it shares it or compares it. Now drone 0 takes off at (0, 0), drone 1 at (0, 1.5) and drone 2 at (0, −1.5), in one **shared frame**.

### Leader plus offset

Each follower's target is

target = leader's position + OFFSET[id]

with OFFSET[1] = (−1.5, 1.2) and OFFSET[2] = (−1.5, −1.2), east and south in metres. The flight controller's position loop then flies to that target exactly as it would fly to a waypoint.

### Why followers also need the leader's speed

A follower that chases only where the leader **was** always arrives late: by the time it reaches the target, the target has moved on. The same thing happened to the platoon followers with only a sonar. The fix is the same too: **feedforward**. From two messages in a row the follower works out the leader's velocity,

v = (x_now − x_before) / (t_now − t_before)

smoothed (70 % old, 30 % new) because GPS positions are noisy. It adds that velocity to the speed its position loop asks for, so it flies along with the leader and only corrects the remaining error.

Put together, one follower's loop looks like this. Every position on it is in the shared frame:

```blocks
title Swarm follower: leader plus offset, with feedforward
row lead:io:"leader position (MQTT)" -> tgt:sum -> e:sum -> loop:"position loop" -> ff:sum -> fc:"flight controller" -> drone:plant:"drone"
row off:io:"OFFSET[id]"@1 lv:io:"feedforward: leader velocity"@4
edge off -> tgt
edge lv -> ff
back drone -> e "own GPS + START[id]"
```

## Step 1: Check the circuit

Each drone has four ESCs on D9, D10, D11 and D6, an MPU6050 and a VL53L0X on I2C (A4/A5), and the GPS on the Nano's Serial at 9600 baud. It is the multirotor course's GPS quad; the canvas shows one.

**Hint:** If one drone flips on take-off, its ESC order or the mixer is wrong; the multirotor course's first lesson covers that.

## Step 2: Share the leader's position

Every drone runs `share()` every 100 ms: it publishes its own position in the shared frame on `swarm/<id>/pos` as text, `"x,z"`. Followers subscribe to `swarm/0/pos`. `onMessage` parses the two numbers, updates the smoothed velocity and remembers when the last message came.

**Hint:** `dtostrf` turns a float into text on an AVR; `sprintf("%f")` does not work there.

## Step 3: Wait for the leader

Until a follower has heard from drone 0 it holds its own take-off spot, so it does not fly toward (0, 0) plus an offset before it knows where drone 0 is.

**Hint:** Drone 0 waits a moment on the ground before it takes off, so its first messages arrive while the followers are still climbing.

## Step 4: Fly to your place

In the start project a follower's target is its take-off spot:

```cpp
tx = START[id][0];  // Step 4: fly to the leader + OFFSET
tz = START[id][1];
```

Replace it with the leader's position plus this drone's offset, once the leader is known:

```cpp
tx = leadKnown ? leadX + OFFSET[id][0] : START[id][0];
tz = leadKnown ? leadZ + OFFSET[id][1] : START[id][1];
```

The next lines already add the leader's velocity as feedforward (`ffx`, `ffz`) and let followers fly up to 1.6 m/s, faster than the leader's 0.7 m/s, so they can catch up.

Run it, then check your work. The grader checks that after 9 s drones 1 and 2 are within 60 cm of their places, all at least 1 m up, for 80 % of the time, and that no two drones ever come within 80 cm.

**Hint:** Watch the 3D view from above: the triangle should form during the first waypoint and keep its shape through the second.

## Step 5: Common mistakes, and going further

**No feedforward.** Set `ffx` and `ffz` to 0 and the followers trail a metre behind their places while the leader moves. They catch up only when it stops.

**The same offset twice.** Give both followers the same place and they fly to the same spot. Their position loops each push toward it, and the two drones come within a few centimetres of each other. Every offset must be different, and far enough apart for GPS noise and gusts.

**Mixing frames.** Compare a follower's own GPS position with the leader's shared position without adding `START[id]` and every follower is off by its take-off spacing.

**Exercises:**

- Change the formation to a line abreast: offsets (0, 1.5) and (0, −1.5). Is it easier or harder to hold than the triangle? Why?
- Add **collision avoidance**: if a follower is closer than 1 m to another drone (it would need to hear the other followers' positions too), push its target away from it.
- Make drone 0 fly a square. Does the triangle turn with it? (It does not: the offsets are fixed in the field's frame. How would you make them turn with the leader's heading?)

**Going further:** real swarms often have no leader: each drone follows rules about its neighbours (keep apart, match their velocity, stay near their centre). These are Reynolds' **boids** rules, and they make flocks that hold together with no drone in charge.
**Hint:** Change one offset at a time and keep every pair of places at least 1.5 m apart.

## Quiz

```yaml
- question: Why does each drone add its take-off place to its GPS position?
  options:
    - To make the numbers bigger
    - So every drone's position is in the same shared frame and can be compared
    - Because GPS is inaccurate
  answer: 1
  explanation: Each drone's GPS starts at its own (0, 0); adding START puts them all in the field's frame.
- question: What is a follower's target?
  options:
    - The leader's position plus that follower's offset
    - The next waypoint
    - The other follower's position
  answer: 0
  explanation: Leader plus offset is the leader–follower rule.
- question: Why does a follower add the leader's velocity to its own speed command?
  options:
    - To fly higher
    - So it moves along with the leader instead of always arriving where the leader was
    - To save battery
  answer: 1
  explanation: It is feedforward; the position loop only corrects what is left.
- question: Two followers have the same offset. What happens?
  options:
    - They fly side by side
    - They fly to the same spot and come dangerously close
    - One of them lands
  answer: 1
  explanation: Each offset must be different and far enough apart for GPS noise.
```
