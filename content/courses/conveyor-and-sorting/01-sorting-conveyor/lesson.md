---
title: "A sorting conveyor with a colour sensor"
slug: 01-sorting-conveyor
order: 1
summary: A belt carries red and blue blocks past a TCS34725 colour sensor; the sketch spots each block, names its colour and fires a servo pusher when a red block reaches it.
durationMinutes: 75
level: intermediate
parts: [l298n, servo, tcs34725]
goals:
  - Explain how a belt moves objects by friction, and what happens while they slip
  - Read a TCS34725 colour sensor over I2C and classify red and blue
  - Detect the moment a new block arrives (an edge, not a level)
  - Time an action from the belt's speed and the distance between sensor and actuator
  - Use Servo.h and analogWrite together without a timer conflict
---

Factories sort things on belts: parcels by address, fruit by ripeness, recycled bottles by colour. The pattern is always the same: a **conveyor** carries objects past a **sensor**, the controller decides, and an **actuator** further down the line acts at the right moment. This lesson builds the whole chain.

The machine: a 500 mm belt on two rollers, driven by a JGA25 gear motor through an L298N (channel A: ENA D6, IN1 D8, IN2 D7). A TCS34725 colour sensor looks down at the belt from 30 mm above it, at x = −50 mm. 150 mm further on, at x = 100 mm, an SG90 servo on a rack slides a paddle across the belt (D5; write(90) parks it, write(180) pushes 70 mm). A red and a blue 25 mm block ride on the belt. Red ones go into the bin beside the belt; blue ones ride to the end.

### How a belt carries a block

The belt's top surface moves at v = ω·r: the roller's speed times its radius (15 mm). The block sits on it. Where they slide against each other, **kinetic friction** pushes the block along with a force μ·m·g (μ ≈ 0.6 here). So a block put on a running belt accelerates at μ·g ≈ 5.9 m/s² until it moves with the belt, then rides along. At 0.22 m/s that takes 0.22 / 5.9 ≈ 0.04 s.

The motor sets the speed. The JGA25 turns at 29 rad/s with no load at 12 V; at half duty (analogWrite 128) about half of that, so v ≈ 0.5 × 29 × 0.015 ≈ 0.22 m/s. The blocks are so light that the belt barely slows when they land on it.

### The TCS34725

The **TCS34725** has four light sensors behind red, green, blue and clear filters, and a white LED that lights what is below it. It sits on the I2C bus at address 0x29, and the Adafruit library reads it:

```cpp
uint16_t r, g, b, c;
tcs.getRawData(&r, &g, &b, &c);
```

`c` is the clear channel: all the light. The belt is dark and 30 mm away; a block passes 5 mm under the sensor and reflects much more of the LED's light (light falls off with the square of the distance), so `c` jumps from near 0 to hundreds. A red block reflects mostly red: `r` is more than twice `g` and `b`.

The sensor **integrates** light for a set time before each reading. The default 50 ms is too slow here: a block passes under the sensor in about 0.1 s. So the sketch uses the shortest time, 2.4 ms, and the highest gain, 60×, to make up for the short exposure.

### Edges and timing

`c > 50` is true for every reading while the block is under the sensor: dozens of times. The sketch must act once per block, so it looks for the **edge**: the reading where `block` is true and was false the time before (`block && !onBlock`). That is when a new block arrives.

The sensor sees a block's front edge; the pusher must fire when the block's middle is in front of it. That is about 150 mm, which takes 0.68 s at 0.22 m/s; the pusher takes about 0.12 s to swing across, so it starts after 560 ms. The sketch remembers when it saw red and fires when `millis()` has moved on by that much, without `delay()`, so it keeps reading the sensor in the meantime.

```blocks
title Sense, decide, act
row blk:io:"block on belt" -> tcs:"TCS34725" -> det:"new block? (edge)" -> cls:"r > 2g and r > 2b" -> wait:"wait 560 ms" -> push:"servo pusher" -> bin:io:"bin"
row blue:io:"rides to end"@4
edge cls -> blue "blue"
note cls "red?"
```

### Servo.h and analogWrite

`Servo.h` uses the Uno's **Timer1** to make its pulses. Timer1 also makes the PWM on D9 and D10, so once a servo is attached, `analogWrite(9, …)` stops working. That is why ENA is on D6 (Timer0).

## Step 1: Wire the colour sensor

The sensor has power. Wire its I2C pins:

| TCS34725 pin | Uno pin | What it is |
| ------------ | ------- | ---------- |
| SDA          | A4      | I2C data   |
| SCL          | A5      | I2C clock  |

**Hint:** If the Serial monitor never prints a colour, the sensor is not answering: check SDA and SCL.

## Step 2: Read the sketch

`setup()` parks the pusher, starts the sensor, waits half a second, then starts the belt with IN1 HIGH, IN2 LOW and analogWrite(ENA, 128).

`loop()` reads the sensor every pass, sets `block` when the clear count is above 50, and at the end, if a red block is waiting and its time has come, sweeps the pusher out for 400 ms and back.

**Hint:** `write()` before `attach()` makes the servo's first pulse the park position, so it does not jump at power-up.

## Step 3: Spot and classify each block

Fill in the arrival test:

```cpp
  if (block && !onBlock) {
    if (r > 2 * b && r > 2 * g) {
      Serial.println("red");
      redSeenAt = millis();
      waiting = true;
    } else Serial.println("blue");
  }
  onBlock = block;
```

Run it. The Serial monitor prints "red" then "blue" as the blocks pass the sensor; the red one is swept into the bin and the blue one rides to the end. Check your work.

**Hint:** If the pusher misses the red block, it fires too early or too late: change `TRAVEL_MS` in steps of 50 ms.

## Step 4: Common mistakes, and going further

**Not checking the colour.** `if (true)` pushes every block: blue ones end in the bin too.

**Firing at once.** With `TRAVEL_MS = 0` the pusher sweeps empty belt while the block is still 150 mm away.

**Belt PWM on D9.** With ENA on D9, Servo.h's Timer1 takes the pin over: analogWrite does nothing and the belt never moves.

**Exercises:**

- Add a third colour: put a green block on the belt (world editor), and a second pusher for it further on.
- Run the belt at full speed (255). Recompute the delay from the new speed instead of guessing: t = distance / speed.
- Count the blocks of each colour and print a tally every 5 s.
- What if two red blocks are closer together than the pusher's cycle (800 ms)? Store the times in a small queue instead of one `redSeenAt`.

**Hint:** The Telemetry shows the belt's speed under "belts" and the L298N's duty as `l298n1:A`.

## Quiz

```yaml
- question: What moves the block along with the belt?
  options:
    - Friction between belt and block, up to μ·m·g, until they move together
    - The pusher
    - Air flow
  answer: 0
  explanation: While the block slips, kinetic friction speeds it up at μ·g. Once it matches the belt it rides along.
- question: Why does the sketch look for `block && !onBlock`?
  options:
    - To act once when a block arrives, not on every reading while it is under the sensor
    - To save power
    - Because the sensor is slow
  answer: 0
  explanation: That is the rising edge of the "block present" signal, true exactly once per block.
- question: Why is the belt's ENA on D6, not D9?
  options:
    - Servo.h takes over Timer1, which drives PWM on D9 and D10
    - D9 is an input only
    - D6 is faster
  answer: 0
  explanation: Once a servo is attached, analogWrite on D9 and D10 stops working, so the motor needs a Timer0 or Timer2 pin.
- question: The pusher is 150 mm past the sensor and the belt runs at 0.25 m/s. Roughly how long after seeing a block should it fire?
  options:
    - "0.6 s"
    - "6 s"
    - "0.06 s"
  answer: 0
  explanation: t = distance / speed = 0.15 m / 0.25 m/s = 0.6 s, plus a little for the servo to move.
- question: Why does the sketch use a 2.4 ms integration time?
  options:
    - The default 50 ms is too slow for a block that passes in about 0.1 s
    - It saves memory
    - The sensor needs it for red
  answer: 0
  explanation: Short exposures give many readings while the block passes; the 60× gain makes up for the light lost.
```
