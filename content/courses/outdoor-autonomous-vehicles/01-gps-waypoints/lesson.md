---
title: "GPS waypoints with a compass"
slug: 01-gps-waypoints
order: 1
summary: An outdoor rover reads NMEA sentences from a NEO-6M GPS and a QMC5883L compass and visits three waypoints in a park, in order.
durationMinutes: 75
level: intermediate
parts: [l298n, gps-neo6m, qmc5883l]
goals:
  - Read latitude and longitude from a GPS module's $GPRMC sentence
  - Read a heading from a QMC5883L compass over I2C
  - Work out the distance and bearing to a waypoint on a flat-Earth approximation
  - Steer to a bearing and move through a list of waypoints, allowing for GPS error
---

Lawn mowers, farm tractors, survey boats and delivery robots navigate outdoors by GPS. Your rover is the 2WD car on a 2S LiPo, with a NEO-6M GPS and a QMC5883L compass on a 10 cm mast (away from the motors' magnets). The sandbox is a 16 × 16 m lawn on the Champ de Mars in Paris, at about 48.856° N. Three yellow circles 1 m in radius are the waypoints. Trees and a bench stand around, away from the straight lines between them.

### What a GPS module sends

A GPS module works out its position from the time signals of the satellites it can see, and sends it over a serial line as text, once a second at 9600 baud, in the **NMEA 0183** format. One sentence carries all you need:

```
$GPRMC,123519.00,A,4851.3360,N,00217.9160,E,0.5,54.7,191226,,,A*6C
```

Fields, counted from 0 after the `$GPRMC`: 1 the time, **2 the status** (`A` valid, `V` no fix yet), **3 and 4 the latitude** and N/S, **5 and 6 the longitude** and E/W. The position is written as degrees and minutes run together: `4851.3360` is 48° 51.3360′ = 48 + 51.336 / 60 = 48.8556°.

The simulated module's position has an error of about 1 m, like a real one with a clear view of the sky.

## Step 1: Wire the GPS and the compass

| Part pin     | Board pin | What it is                                        |
| ------------ | --------- | ------------------------------------------------- |
| gps1 TX      | D0 (RX)   | the GPS talks, the Uno listens on its serial port |
| compass1 SDA | A4        | I2C data                                          |
| compass1 SCL | A5        | I2C clock                                         |

The GPS uses the Uno's only hardware serial port, so the serial monitor shows the GPS sentences rather than your prints. That is fine here; on a Mega you would use `Serial1`.

**Hint:** TX of the GPS goes to RX of the board, not TX to TX: one side's transmit is the other side's receive.

## Step 2: Parse, compass and bearing

The starter sketch already parses `$GPRMC` (`readGps()`, `handleSentence()`, `toDegrees()`) and reads the compass:

- `compassHeading()` reads the X and Y of the magnetic field and returns `atan2(y, x)` in degrees, 0 to 360, clockwise from magnetic north. Keep the compass level: tilted, part of the vertical field leaks into X and Y. In the sandbox magnetic north is true north; outdoors, add the local declination.

Now write `bearingTo()`. Over a park, the Earth is flat enough: one degree of latitude is always R × π / 180 = 111.2 km, and one degree of longitude is that times **cos(latitude)**, because the circles of longitude come together toward the poles. In Paris cos(48.86°) = 0.658.

```cpp
const float EARTH_M = 6371000.0;
float bearingTo(float tlat, float tlon, float &metres) {
  float north = (tlat - lat) * PI / 180 * EARTH_M;
  float east = (tlon - lon) * PI / 180 * EARTH_M * cos(lat * PI / 180);
  metres = sqrt(north * north + east * east);
  float b = atan2(east, north) * 180 / PI;
  return b < 0 ? b + 360 : b;
}
```

`atan2(east, north)` (east first) gives the bearing clockwise from north, the same way the compass counts. A waypoint due east has bearing 90°.

**Hint:** The Uno's `float` has about 7 digits. 48.85561 keeps the position to about 1 m, just enough. Store waypoints as offsets from a nearby origin when you need better.

## Step 3: Visit the waypoints

```cpp
void loop() {
  readGps();
  if (!fix) return;
  if (next >= WAYPOINTS) {
    drive(0, 0);
    return;
  }
  float metres;
  float bearing = bearingTo(WP_LAT[next], WP_LON[next], metres);
  if (metres < ARRIVE_M) {
    next++;
    return;
  }
  float error = turnTo(compassHeading(), bearing);
  int turn = constrain(error * 4, -140, 140);
  int speed = abs(error) > 45 ? 0 : 200;
  drive(speed + turn, speed - turn);
  delay(20);
}
```

- Nothing happens until the first valid fix.
- `turnTo()` gives the shortest turn, −180° to 180°, positive to the right. A compass heading grows clockwise, so a positive error means turn right: the left wheel faster.
- More than 45° off, the rover turns on the spot; otherwise it drives and steers.
- Within `ARRIVE_M` (0.6 m) of a waypoint it moves on to the next. It must be smaller than the 1 m zone, but not much smaller than the GPS error, or the rover circles a waypoint it can never quite reach.

```blocks
title GPS waypoint steering
row gps:"NEO-6M" -> brg:"bearingTo()" -> s:sum -> k:"× 4" -> drv:"speed ± turn" -> rover:plant:"rover"
row cmp:"compass"@2
edge cmp -> s -
back rover -> gps "position"
note s "turnTo() error"
note brg "next waypoint"
```

The checker runs the rover for 32 s. It must enter the three zones in order and touch no tree or bench.

```simulator
solution
```

**Hint:** If the rover turns away and circles, the steering is the wrong way round: positive error must speed up the left wheel.

### Common mistakes

- **TX to TX.** No sentences arrive, `fix` stays false and the rover never moves.
- **Bearing from atan2(north, east).** The angle is measured from east, counter-clockwise, and the rover drives 90° off.
- **Forgetting cos(latitude).** In Paris east-west distances are 52% too long. The rover still gets there because it re-aims every loop, but it drives a curve and misjudges when it has arrived. Near the poles it would fail.
- **Arrival radius smaller than the GPS error.** The rover circles a waypoint.

## Step 4: Going further

- **Compass calibration.** Real compasses read a few degrees off near motors and steel. Turn the rover on the spot, record the minimum and maximum of X and Y, and subtract the centre (hard-iron calibration).
- **Speed and course from the GPS.** Field 7 of `$GPRMC` is the speed over ground in knots and field 8 the course. Above walking speed, the course is a heading that no magnet disturbs.
- **Better GPS.** RTK GPS, with a base station nearby, is accurate to about 2 cm. Farm robots use it to drive rows.
- **Bigger distances.** Over kilometres use the haversine formula for distance and the great-circle bearing.

**Hint:** Try one idea at a time, and print the parsed latitude, longitude and heading with `Serial.print` on a board where the GPS has its own serial port.

## Quiz

```yaml
- question: "A $GPRMC sentence has the latitude 4851.3360,N. What is it in degrees?"
  options:
    - "48.513°"
    - "48.856°"
    - "4851.336°"
  answer: 1
  explanation: NMEA writes degrees and minutes together. 48° + 51.336′ / 60 = 48.8556°.
- question: Why is a degree of longitude shorter in Paris than at the equator?
  options:
    - The Earth is flatter at the poles
    - Lines of longitude come together toward the poles, so the distance is multiplied by cos(latitude)
    - The GPS is less accurate there
  answer: 1
  explanation: A circle of latitude has radius R × cos(latitude). At 48.9° that is 0.66 of the equator's.
- question: The compass reads 350° and the bearing to the waypoint is 20°. Which way and how far should the rover turn?
  options:
    - 330° to the left
    - 30° to the right
    - 30° to the left
  answer: 1
  explanation: The shortest turn wraps around north. 20 − 350 = −330, plus 360 is 30°, positive, to the right.
- question: Why is ARRIVE_M not set to 0.1 m?
  options:
    - The GPS position has an error of about a metre, so the rover could circle without ever getting within 10 cm
    - The rover is too slow
    - The waypoints are 0.1 m apart
  answer: 0
  explanation: The arrival radius must be larger than the GPS error, or the measured position jumps around a point the rover can never reach.
```
