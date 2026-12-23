---
title: "Position hold and GPS waypoints through gates"
slug: 03-gps-waypoints
order: 3
summary: "Parse NMEA from a NEO-6M, turn latitude and longitude into metres, fuse GPS with the tilt for a smooth position, and fly a waypoint list through three gates to a landing pad."
durationMinutes: 90
level: advanced
parts: [esc, mpu6050, vl53l0x, gps-neo6m]
goals:
  - Read $GPGGA and $GPRMC sentences and keep GPS coordinates accurate on an 8-bit board
  - Convert latitude and longitude to metres east and south of a home point
  - Predict position between GPS fixes from the tilt, and correct it at each fix
  - Write the outer position loop (distance to speed to lean angle) and a waypoint list
---

So far the quad held its height and its attitude, but it drifted with every gust. Holding a **position** needs one more loop around the others: measure where you are, compare with where you want to be, and lean toward it. Outdoors that measurement comes from GPS. This lesson reads a NEO-6M, builds that position loop, and flies a course through three gates to a landing pad.

The course is a field with three gates 1.2 m wide and 1 m tall, their openings 0.6 to 1.6 m above the ground: gate 1 at 2 m ahead, gate 2 at 4.5 m ahead and 1.5 m to the right, gate 3 at 7 m ahead. The pad is at 9 m. The GPS's TX goes to the Nano's RX (D0), at 9600 baud.

### NMEA: what a GPS says

A GPS module sends lines of text called **NMEA sentences**, once a second. Two matter here:

```
$GPGGA,120000.00,4851.50220,N,00217.66886,E,1,08,0.62,35.0,M,0.0,M,,*5A
$GPRMC,120000.00,A,4851.50220,N,00217.66886,E,0.389,92.13,201226,,,A*5C
```

GGA gives the fix: latitude `4851.50220,N` means 48° 51.50220′ north (degrees, then minutes), longitude `00217.66886,E` 2° 17.66886′ east, then the fix quality (1 = GPS fix, 0 = none) and the number of satellites. RMC gives the speed over ground in knots (0.389) and the course in degrees from north (92.13).

`field(line, k, out)` copies field k (counting commas); `readGps()` reads characters from Serial into a line and parses it at the newline.

### Metres from degrees, on an 8-bit board

On an AVR a `double` is only a 4-byte float, about 7 significant digits. 4851.50220 has 9, and the last ones are the metres: a float would throw them away. So the sketch keeps the minutes as a `long` integer in units of 0.00001 minute (`nmeaMin`), about 2 cm. Then, relative to the first fix:

- north: Δlat minutes × 1852 m (one minute of latitude is a nautical mile)
- east: Δlon minutes × 1852 m × cos(latitude)

The sandbox's +x is east and +z is south, so `gpsX()` is east and `gpsZ()` is minus north.

### Between fixes: dead reckoning from the tilt

One fix a second is too slow to fly on: at 1 m/s the quad covers a metre between fixes. But the tilt says how it accelerates. Leaning by an angle a, the thrust's horizontal part pushes with g · tan(a), and the air slows it by about 0.3 m/s² per m/s. So every loop:

```cpp
pvx += (-9.81 * tan(radians(pitch)) - 0.3 * pvx) * dt;   px += pvx * dt;
```

and at each fix the prediction is corrected toward the GPS by its error (the **innovation**): 70% of the position error, and 40% of it into the velocity. A prediction that is always behind means the velocity was too low.

### GPS accuracy

A NEO-6M is good to about 2.5 m (CEP: half of its fixes are within 2.5 m). Gates 1.2 m wide need better: drone racers and surveyors use **RTK** GPS, which corrects with a base station to about 2 cm. The quad here carries an RTK-class fix (the GPS mount's noise is set to 10 cm); with the module's default 2.5 m the course is a gamble.

### The position loop

Three steps, like the attitude cascade:

1. **Distance to speed.** Want a speed toward the waypoint of POS_KP × distance (0.8 m/s per metre), at most 1 m/s.
2. **Speed to lean.** Lean by POS_KD × (wanted speed − speed) degrees (6° per m/s), plus an integral for steady wind, at most 6°.
3. **Lean to motors.** That angle goes to the attitude cascade as `wantPitch` and `wantRoll`. The nose faces +x, so to go +x the nose pitches down: `wantPitch` is minus the lean along x.

```blocks
title Position loop around the attitude cascade
row wp:io:"waypoint" -> s1:sum -> kp:"POS_KP, ≤ 1 m/s" -> v:io:"wanted speed" -> s2:sum -> kd:"POS_KD + I, ≤ 6°" -> att:"attitude cascade" -> quad:plant:"quad"
row gps:"GPS + tilt filter"@7
back quad -> gps
back gps -> s2 "speed"
back gps -> s1 "position"
note s1 "distance"
```

### Waypoints

The waypoint list puts a point 0.8 m before and 0.8 m after each gate, on the line through it, so the quad crosses every gate straight on, then the pad:

```cpp
const float WP[NWP][2] = {{1.2, 0}, {2.8, 0}, {3.7, 1.5}, {5.3, 1.5}, {6.2, 0}, {7.8, 0}, {9, 0}};
```

Within 40 cm of the current waypoint the quad moves on to the next. Settled over the last one for 2 s, it lands.

## Step 1: Wire the GPS

Wire the GPS's TX to the Nano's RX, D0. The Nano does not talk back to the module, so its RX pin can stay free. VCC to 5 V, GND to GND.

**Hint:** TX of one device goes to RX of the other: the GPS transmits, the Nano receives.

## Step 2: Read the parser and the position filter

Read `readGps()`, `nmeaMin()`, `gpsX()` and `gpsZ()`, then `updatePosition()`. Check the arithmetic once: 1.5 m south is −1.5 / 1852 = −0.00081 minutes of latitude, 81 units of the `long`. Run the start project: the quad takes off and flies to the first waypoint, then holds there, because it never moves on.

**Hint:** The Telemetry panel shows the quad's position. It stops at x = 1.2 m.

## Step 3: Move along the waypoints

At the comment in `loop()`, advance to the next waypoint when the quad is within 40 cm of the current one, but never past the last:

```cpp
if (sqrt(ex * ex + ez * ez) < 0.4 && wp < NWP - 1) wp++;
```

Run it. The quad flies the S through the three gates, settles over the pad and lands. The checker runs 40 s: it must pass gates 1, 2 and 3 in order, end on the pad, and never touch a gate.

```simulator
solution
```

**Hint:** If the quad cuts the corner and hits a gate post, the waypoints before and after each gate are what keep it straight through.

### Common mistakes

- **Floats for coordinates.** `atof("4851.50220")` on an AVR rounds away the metres, and the quad jumps between points metres apart.
- **North and south mixed up.** The sandbox's +z is south. Get it wrong and the quad flies away from gate 2.
- **Leaning toward the target with no speed term.** The quad arrives at full speed and overshoots by metres. The speed loop is the brake.
- **A waypoint radius smaller than the GPS noise.** The quad circles a point it can never be sure it reached.

## Step 4: Going further

- Set the GPS mount's noise back to 1 (2.5 m, the NEO-6M's datasheet value) in the Robot tab. How often does it still pass the gates?
- Add wind in the World tab (2 m/s from the side). Which term holds the line against it?
- Raise the speed limit to 2 m/s. The run is faster, but what happens at gate 2's sharp turn?
- Write a figure-of-eight around two of the gates.

**Hint:** The integral term in the speed loop (POS_KI) learns a steady lean into the wind.

## Quiz

```yaml
- question: Why does the sketch keep GPS minutes as a long integer instead of a float?
  options:
    - An AVR float has about 7 significant digits, and the last digits of ddmm.mmmmm are the metres
    - Longs are faster to print
    - The GPS sends integers
  answer: 0
  explanation: 4851.50220 needs 9 digits. In units of 0.00001 minute (about 2 cm) a long keeps all of them.
- question: How far is one minute of latitude?
  options:
    - 1 km
    - 1852 m, a nautical mile
    - 111 km
  answer: 1
  explanation: A nautical mile is defined as one minute of latitude. A whole degree is 60 of them, about 111 km.
- question: Between two GPS fixes, how does the sketch know how the quad is moving?
  options:
    - It guesses
    - "From the tilt: leaning by an angle accelerates it by g·tan(angle), integrated into speed and position"
    - From the barometer
  answer: 1
  explanation: That dead reckoning is corrected toward each fix, a complementary filter like the attitude and altitude ones.
- question: Why is there a waypoint before and after each gate?
  options:
    - To slow down
    - So the quad crosses each gate straight on instead of cutting the corner into a post
    - The GPS needs them
  answer: 1
  explanation: Flying from point to point cuts corners. Points on the line through the gate make the path pass through it squarely.
```
