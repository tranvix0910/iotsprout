---
title: "Drone gate race"
slug: 04-drone-gate-race
order: 4
summary: Plan waypoints that take a GPS quadcopter straight through three gates on a slalom, and race it to the landing pad without touching a gate.
durationMinutes: 50
level: advanced
parts: [esc, mpu6050, vl53l0x, gps-neo6m]
goals:
  - Plan a path through gates as a list of waypoints
  - Explain why a drone must cross a gate straight on, not at an angle
  - Read the speed limit and the turn radius of a position controller
  - Race a timed run with a no-touch rule
---

Drone racing pilots fly through gates as fast as they dare; touching a gate usually ends the run. In this race the pilot is your code. The course has three gates, 1.2 m wide and 1 m tall, their openings 0.6 to 1.6 m above the floor, on a slalom: gate 1 at (2, 0), gate 2 at (4.5, 1.5), gate 3 at (7, 0), and the landing pad at (9, 0). The clock runs from takeoff to the pad, and no gate may be touched.

The drone is the 450 quadcopter from _Multirotor flight control_: a cascade of angle and rate loops keeps it level, an altitude loop on the downward VL53L0X holds 1.1 m, and a GPS position loop flies it toward each waypoint in turn at up to 1 m/s. If that controller is new to you, do those lessons first; here you only plan the path.

### Crossing a gate straight on

The position loop points the drone straight at its next waypoint. If the waypoint is the gate's centre, the drone arrives at whatever angle it came from: on a slalom that is a diagonal, and a 1.2 m gate crossed at 45° is only 1.2 × cos 45° ≈ 0.85 m wide. Add the drone's own 0.45 m frame and the GPS position noise, and it clips a post.

The trick racing pilots use: aim for a point **before** the gate on the line through it, then a point **after** it. Between those two the drone flies straight through the middle. The gates here face along x, so for a gate at (gx, gz) use (gx − 0.8, gz) and (gx + 0.8, gz).

```blocks
title Waypoints feed the position loop
row wp:store:"WP table" -> s:sum -> pos:"position loop (≤ 1 m/s)" -> att:"angle and rate loops" -> mix:"mixer" -> drone:plant:"quad"
row gps:io:"GPS"@1
row next:"next waypoint within 40 cm"@0
back drone -> s "position (GPS)"
edge gps -> s
edge s -> next "distance"
note wp "before and after each gate"
```

## Step 1: The waypoint table

The sketch flies `WP`, a table of [east, south] points in metres from the start, in order. It moves on to the next one within 40 cm, and holds the last one, where it lands after 2 s:

```cpp
const int NWP = 7;
const float WP[NWP][2] = {{9, 0}, {9, 0}, {9, 0}, {9, 0}, {9, 0}, {9, 0}, {9, 0}};
```

The start file aims every waypoint at the pad: the drone flies a straight line and misses gate 2.

**Hint:** In the Sandbox, the 2D view draws the gates as lines across the course; the drone's trail shows the path it really flew.

## Step 2: Before and after each gate

```cpp
const float WP[NWP][2] = {{1.2, 0}, {2.8, 0}, {3.7, 1.5}, {5.3, 1.5}, {6.2, 0}, {7.8, 0}, {9, 0}};
```

Gate 1: 1.2 and 2.8 on z = 0. Gate 2: 3.7 and 5.3 on z = 1.5. Gate 3: 6.2 and 7.8 on z = 0. Then the pad.

Between an "after" point and the next "before" point the drone flies a diagonal, but far from any post.

```simulator
solution
```

The check is the gate race leaderboard's own: through g1, g2 and g3 in order to the pad within 40 s, touching nothing. The reference lands in 21.6 s.

**Hint:** If the drone touches gate 2, its "before" point is too close to the gate: the drone has not finished turning when it gets there.

### Common mistakes

- **Waypoints at the gate centres.** The drone crosses gate 2 diagonally and clips a post.
- **Leaving out a gate.** The drone flies straight past gate 2; the run never finishes.
- **Points too close to a gate.** The 40 cm switching radius means the drone turns toward the next point before it reaches this one.
- **Flying too low.** The openings start at 0.6 m; the altitude plan holds 1.1 m, in the middle.

### Exercises

1. Move the "before" and "after" points to 0.5 m from each gate. Does the drone still pass cleanly? Is it faster?
2. Raise the speed limit in the position loop from 1 m/s to 1.5 m/s. What happens at gate 2?
3. Add a fourth gate at (11, 0) and move the pad to (13, 0) in the World tab, then extend the table.

## Step 3: Going further

- **Racing lines.** Real pilots do not stop at waypoints: they fly smooth curves (splines) through the gates and change speed with the curvature, as in the line race.
- **Better position.** The sandbox's GPS is RTK-class (10 cm). With a normal NEO-6M's 2.5 m error, gates need vision or a motion-capture system instead.
- **The leaderboard.** The server runs your code in the official course for 40 s and ranks the time from takeoff to the pad.

**Hint:** The [Competitions page](/robotics/competitions) shows the gate race leaderboard.

## Quiz

```yaml
- question: Why use a waypoint before and after each gate instead of one at its centre?
  options:
    - So the drone flies straight through the gate instead of crossing it at an angle
    - The GPS only works with pairs of points
    - It makes the run shorter
  answer: 0
  explanation: Between the two points the drone flies along the line through the gate, so it uses the gate's full width.
- question: A 1.2 m gate is crossed at 45°. About how wide is the opening the drone sees?
  options:
    - 0.85 m
    - 1.2 m
    - 0.6 m
  answer: 0
  explanation: 1.2 × cos 45° ≈ 0.85 m, before taking away the drone's own width.
- question: What ends a gate race run without a time here?
  options:
    - Touching a gate or missing one
    - Flying above 1 m
    - Landing in the pad
  answer: 0
  explanation: The checks need every gate passed in order and no gate touched; then the time is taken at the pad.
- question: When does the drone move on to the next waypoint?
  options:
    - Within 40 cm of the current one
    - After 2 s at each one
    - When it crosses a gate
  answer: 0
  explanation: The sketch switches when the distance to the waypoint drops below 0.4 m; it holds the last one and lands there.
```
