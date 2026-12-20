---
title: "GPS boat: buoys against a current"
slug: 03-gps-boat
order: 3
summary: A catamaran with a NEO-6M GPS and a QMC5883L compass visits three buoys on a lake while a current pushes it south. Learn why a boat that holds a heading drifts off its track, and why re-aiming at the target every loop fixes it.
durationMinutes: 75
level: intermediate
parts: [l298n, gps-neo6m, qmc5883l]
goals:
  - Read a GPS position and a compass heading and steer a boat to a waypoint
  - Explain heading, course over ground and drift in a current with velocity vectors
  - Explain why aiming at the target every loop (pure pursuit) beats holding one bearing
  - Choose an arrival radius from the GPS error and the buoy size
---

Autonomous survey boats, water-sampling robots and the RoboBoat competition all navigate by GPS. This boat is the twin-propeller catamaran from lesson 1 with a NEO-6M GPS and a QMC5883L compass on a 10 cm mast, away from the thruster motors' magnets. The lake is 16 × 12 m with its origin on a lake in the Bois de Boulogne in Paris, 48.86° N. Three orange buoys with a 1.5 m radius are the waypoints, and the water flows south (+z) at 0.15 m/s.

If you did the **Outdoor autonomous vehicles** course, the GPS and compass code is the same as on the GPS rover. What is new is the water: it moves.

### Heading is not course

On land a robot goes where it points. On water the boat moves **through the water**, and the water itself moves over the ground. The boat's velocity over the ground is the sum of two vectors:

v_ground = v_through_water + v_current

The direction the bow points is the **heading** (what the compass reads). The direction the boat actually moves over the ground is the **course over ground** (what the GPS sees). With a current from the side they differ. Going east at 1.4 m/s through the water with 0.15 m/s of current to the south, the boat moves over the ground at atan(0.15 / 1.4) ≈ 6° south of its heading. Over 10 m that is a metre off course, enough to miss a buoy.

There are two ways to deal with it:

- **Crab:** point the bow a few degrees into the current, so the two vectors add up to the course you want. That needs to know the current.
- **Re-aim:** work out the bearing from where you are now to the buoy, every loop, and steer to it. When the current pushes the boat south of its line, the bearing to the buoy turns a little north, and the boat turns into the current on its own. The path curves slightly, but it always ends at the buoy. This is called **pure pursuit**, and it is what the starter does.

```blocks
title Re-aiming at the buoy every loop
row gps:"NEO-6M" -> brg:"bearingTo()" -> s:sum -> k:"× 3" -> drv:"speed ± turn" -> boat:plant:"boat"
row cmp:"compass"@2 cur:io:"current 0.15 m/s"@5
edge cmp -> s -
edge cur -> boat
back boat -> gps "position"
note s "turnTo() error"
```

Holding one bearing that you worked out at the start (as a ship would steer a compass course) misses: the current carries the boat downstream, and it passes south of the buoy.

## Step 1: Wire the GPS and the compass

| Part pin     | Board pin | What it is                                        |
| ------------ | --------- | ------------------------------------------------- |
| gps1 TX      | D0 (RX)   | the GPS talks, the Uno listens on its serial port |
| compass1 SDA | A4        | I2C data                                          |
| compass1 SCL | A5        | I2C clock                                         |

The L298N is wired as in lesson 1: left thruster on channel A, right on B.

**Hint:** GPS TX goes to the board's RX, D0. The serial monitor then shows the GPS sentences rather than your prints.

## Step 2: Read the navigation code

The starter already has these from the GPS rover:

- `readGps()` collects characters into a line and `handleSentence()` reads latitude and longitude from each `$GPRMC` sentence. `fix` turns true with the first valid position.
- `compassHeading()` reads the QMC5883L and returns the heading, 0–360° clockwise from north.
- `bearingTo(lat, lon, metres)` returns the bearing to a point and its distance on a flat-Earth approximation, with the east distance multiplied by cos(latitude).
- `turnTo(from, to)` returns the shortest turn, −180° to 180°, positive to the right.

The three buoys are stored as latitude and longitude in `BUOY_LAT[]` and `BUOY_LON[]`, and `next` is the buoy the boat is heading for.

**Hint:** At 48.86° N one degree of latitude is 111.2 km and one of longitude 73.2 km; the buoys are a few metres apart, so their coordinates differ in the fifth decimal.

## Step 3: Steer to each buoy

```cpp
void loop() {
  readGps();
  if (!fix) return;  // wait for the first position
  // After the last buoy the boat keeps station on it: a boat that stops drifts with the current.
  byte target = next < BUOYS ? next : BUOYS - 1;
  float metres;
  float bearing = bearingTo(BUOY_LAT[target], BUOY_LON[target], metres);
  if (next < BUOYS && metres < ARRIVE_M) {
    next++;
    return;
  }
  if (next >= BUOYS && metres < ARRIVE_M) {
    drive(0, 0);
    return;
  }
  float error = turnTo(compassHeading(), bearing);
  int turn = constrain(error * 3, -120, 120);
  int speed = abs(error) > 60 ? 60 : 160;
  drive(speed + turn, speed - turn);
  delay(20);
}
```

Line by line:

- The bearing is worked out from the current position **every loop**: that is the re-aiming that beats the current.
- Within `ARRIVE_M` = 1 m the boat moves on. The buoys have a 1.5 m radius and the GPS is about 1 m off, so 1 m keeps the boat inside the circle without making it circle round a point it can never quite reach.
- The steering gain is 3 rather than the rover's 4, and the boat never turns on the spot (it keeps 60 of speed): a boat slides after a turn, and too much gain makes it zig-zag.
- After the last buoy the boat does not just stop: with no thrust, the current would carry it away at 0.15 m/s. It keeps station, motoring back each time it drifts out of the arrival radius.

The checker runs 60 s: the boat must visit the three buoys in order and stay afloat.

```simulator
solution
```

**Hint:** If the boat turns away from the buoy and circles, the turn is the wrong way round: a positive error (turn right) must make the left thruster faster.

### Common mistakes

- **Holding the first bearing.** The current sets the boat downstream and it misses the buoy. Re-aim every loop.
- **Arrival radius smaller than the GPS error.** The boat circles the buoy, as the measured position jumps around.
- **Too much steering gain.** A boat does not stop turning when the rudder or thrusters straighten: it slides. A high gain overshoots and the boat zig-zags.
- **Stopping at the end.** A stopped boat drifts. Keep station, or tell the grader where it ends up.

## Step 4: Exercises and going further

- **Exercise:** Change the arrival radius to 0.3 m and watch the boat circle a buoy.
- **Exercise:** Hold the first bearing instead of re-aiming (save it in a variable when `next` changes). Watch the boat pass south of the buoy.
- **Exercise:** Use the GPS course over ground (field 8 of `$GPRMC`) and the compass heading to measure the current's angle on the way to the first buoy, and print it.
- **Going further:** Real autonomous boats use **cross-track error** control: they steer to stay on the straight line between two buoys, not just toward the next one, which gives a straight track even in a current.
- **Going further:** Waves add a fast rolling and pitching that makes the compass jump. Real boats filter the heading or use a compass with tilt compensation.

**Hint:** Turn on the trail overlay to see the boat's track bend into the current.

## Quiz

```yaml
- question: A boat points east and moves through the water at 1 m/s. The current flows south at 0.2 m/s. Where does it go over the ground?
  options:
    - Due east at 1 m/s
    - About 11° south of east, at about 1.02 m/s
    - Due south
  answer: 1
  explanation: "Add the vectors: (1, 0.2 south). atan(0.2) = 11.3°, and the length is √(1 + 0.04) = 1.02 m/s."
- question: Why does the starter work out the bearing to the buoy again in every loop?
  options:
    - The GPS is slow
    - So the boat turns into the current on its own when it is pushed off its line
    - To save memory
  answer: 1
  explanation: When the current carries the boat downstream, the bearing to the buoy turns upstream, and steering to it corrects the drift.
- question: What does the compass measure, and what does the GPS course measure?
  options:
    - Both measure the same thing
    - The compass gives the heading (where the bow points), the GPS gives the course over ground (where the boat moves)
    - The compass gives the course, the GPS the heading
  answer: 1
  explanation: In a current the two differ by the drift angle.
- question: Why does the boat keep running its thrusters after the last buoy?
  options:
    - To charge the battery
    - Without thrust the current would carry it away from the buoy
    - The grader needs it to move
  answer: 1
  explanation: A boat is always in moving water. Staying in one place, called station keeping, needs thrust.
```
