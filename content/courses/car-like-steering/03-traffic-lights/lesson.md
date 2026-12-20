---
title: "Traffic lights with a colour sensor"
slug: 03-traffic-lights
order: 3
summary: The lane-keeping car reads the roadside traffic light with a TCS34725 colour sensor, stops on red and goes on green.
durationMinutes: 45
level: intermediate
parts: [l298n, servo, qtr-8, tcs34725]
goals:
  - Read raw red, green, blue and clear counts from a TCS34725 over I2C
  - Classify a colour with simple ratios that do not depend on brightness
  - Combine two behaviours in one loop with a remembered state
  - Stop a car within a centimetre by braking with the motor
---

Your car keeps its lane. A real road also has rules. On this street the first intersection has a **traffic light** on the right-hand side of the lane. It cycles red for 4 s, green for 5 s and yellow for 1 s, starting red. The car must stop at red and go on green.

The car carries a **TCS34725** colour sensor on two standoffs at its right edge, looking sideways at the roadside at the height of the lamp. Open the **Sandbox** tab and look for the light at the first crossing; it changes colour as the simulation runs.

### How a colour sensor sees colour

The TCS34725 has a 3 × 4 grid of photodiodes behind red, green, blue and clear (unfiltered) filters, and a 16-bit counter for each colour. It integrates the light for a set time (2.4 ms to 614 ms), then reports four counts: **R, G, B and C**. More light gives bigger counts; the module's white LED lights up whatever is in front of it.

Counts depend on brightness as much as on colour: a red lamp 2 cm away gives bigger counts than one 4 cm away. So compare the channels with each other, not with fixed numbers:

| Colour seen | Rule                    |
| ----------- | ----------------------- |
| red, yellow | R > 2 · B (lots of red) |
| green       | G > 2 · R               |
| nothing     | C < 50 (no light back)  |

Yellow is red plus green, so it also has much more red than blue and counts as "stop". That is what a careful driver does too.

The sensor sees about 5 cm in the sandbox. Away from the lamp it sees nothing in range and the clear count stays near 0.

## Step 1: Wire the colour sensor

The TCS34725 (`rgb1`) talks **I2C**: two wires, a clock (SCL) and data (SDA), shared by any number of chips with different addresses (this one is 0x29). On the Uno, I2C is on A4 (SDA) and A5 (SCL):

| Sensor pin | Board pin | What it is |
| ---------- | --------- | ---------- |
| VCC        | 5V        | power      |
| GND        | GND       | ground     |
| SDA        | A4        | I2C data   |
| SCL        | A5        | I2C clock  |

The QTR array uses A0–A3 and does not get in the way.

What you should see: the car still keeps its lane and drives straight through the red light. Check your work for the wiring.

**Hint:** SDA and SCL are easy to swap. On the Uno, SDA is A4 and SCL is A5.

## Step 2: Read and classify the colour

The sketch sets up the Adafruit library with a 24 ms integration and 60× gain: the lamp is only a few centimetres away, but the module's LED is weak at that distance.

```cpp
Adafruit_TCS34725 tcs(TCS34725_INTEGRATIONTIME_24MS, TCS34725_GAIN_60X);
```

`look()` reads the four counts and returns one of three answers:

```cpp
int look() {
  uint16_t r, g, b, c;
  tcs.getRawData(&r, &g, &b, &c);
  if (c < 50) return NOTHING;
  if (r > 2 * b) return STOP_LIGHT;
  if (g > 2 * r) return GO_LIGHT;
  return NOTHING;
}
```

`NOTHING`, `STOP_LIGHT` and `GO_LIGHT` are plain integer constants. (An `enum` would be tidier, but the Arduino IDE writes function prototypes at the top of the sketch, above the `enum`, and a function returning that type then fails to compile.)

`getRawData` waits for one integration, so each call takes about 24 ms. At 0.35 m/s the car moves 8 mm per reading, less than the 4 cm lamp is wide, so it cannot drive past without seeing it.

**Hint:** Print `r`, `g`, `b` and `c` with `Serial.print` while the car drives past the light. You will see zeros everywhere except for a few readings beside the lamp.

## Step 3: Stop on red, go on green

The car must remember that it is waiting. Seeing red sets `waiting`; seeing green clears it. While waiting, the motor stops:

```cpp
void loop() {
  keepLane();
  int seen = look();
  if (seen == STOP_LIGHT && !waiting) {
    drive(-255);   // brake
    delay(120);
    waiting = true;
  }
  if (seen == GO_LIGHT) waiting = false;
  drive(waiting ? 0 : SPEED);
}
```

Why brake? With `drive(0)` the L298N stops pushing, but the car rolls on several centimetres, out of the sensor's view of the lamp. Then it never sees green. A short pulse of full reverse stops it within about a centimetre, as a motor's **active braking** does. A memory variable like `waiting` that decides what the loop does is called a **state**; the next lesson builds a whole **state machine**.

```blocks
title Stop on red, go on green
row go:state:"DRIVING" wait:state:"WAITING"
edge go -> wait "red or yellow"
back wait -> go "green"
note wait "brake, then drive(0)"
```

Run it. The car drives up, stops beside the red light, waits, and drives on when it turns green.

When you check your work, the grader runs 12 seconds and checks that the car reaches the intersection **between 4 and 9 seconds**: not before the light turns green at 4 s (it ran the red) and not too late (it never went on). It must also hit nothing.

```simulator
solution
```

**Hint:** If the car stops and never goes on, check that it is still beside the lamp when it stops: brake harder or longer. If it never stops, print what `look()` returns as the car passes the lamp.

### Common mistakes

- **Fixed thresholds on one channel.** "R > 1000 means red" fails as soon as the distance or the gain changes. Compare channels with each other.
- **Forgetting the state.** Without `waiting`, the car stops only while it sees red and drives on as soon as it rolls past the lamp.
- **Rolling out of view.** `drive(0)` lets the car coast away from the lamp; brake.
- **A slow integration.** With 614 ms per reading the car would cross the 4 cm lamp between two readings.

## Step 4: Going further

- **Stop line.** Real cars stop at a painted line, not beside the light. Detect the white stop line across the lane with the QTR (many sensors white at once) and stop there.
- **Stop sign.** The street has a red STOP sign at the right-hand bend. Make the car stop for 2 s at the sign and then go on, even though the sign stays red.
- **Smooth stop.** Ramp the speed down over 200 ms instead of braking hard. Does the sensor still see the lamp when the car comes to rest?

**Hint:** Draw the states and the arrows between them on paper before you code a new behaviour.

## Quiz

```yaml
- question: Why does the sketch compare R with B instead of checking R > 1000?
  options:
    - Ratios between channels stay the same when the lamp is nearer or further; raw counts do not
    - The sensor cannot count above 1000
    - Blue light is always zero
  answer: 0
  explanation: Counts scale with the light that reaches the sensor. The ratio between channels depends on the colour, not on how bright it is.
- question: Why does yellow count as a stop light here?
  options:
    - Yellow is red plus green, so its red count is much larger than its blue count
    - The sensor cannot see yellow
    - Yellow lights are brighter
  answer: 0
  explanation: The rule R > 2·B catches red and yellow. A driver should stop on yellow when it is safe to.
- question: Why does the car brake with a short reverse pulse instead of drive(0)?
  options:
    - drive(0) is not allowed on the L298N
    - With drive(0) the car rolls on out of the sensor's view of the lamp and never sees it turn green
    - Reverse charges the battery
  answer: 1
  explanation: The sensor only sees the lamp within a few centimetres. Coasting carries the car past it.
- question: The grader checks that the car reaches the crossing between 4 and 9 s. What does a time of 2.8 s mean?
  options:
    - The car was too slow
    - The car ran the red light, which only turns green at 4 s
    - The car hit something
  answer: 1
  explanation: The light is red from 0 to 4 s. Reaching the crossing before 4 s means the car did not wait.
```
