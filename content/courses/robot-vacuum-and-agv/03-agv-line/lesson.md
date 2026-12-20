---
title: "Follow the aisle with a QTR-8"
slug: 03-agv-line
order: 3
summary: A warehouse AGV follows the painted aisle line with an 8-eye QTR-8RC reflectance array, read by timing how fast each eye's capacitor discharges.
durationMinutes: 55
level: intermediate
parts: [l298n, qtr-8, mfrc522]
goals:
  - Read a QTR-8RC array by timing the discharge of each eye's capacitor
  - Turn eight analogue readings into a line position with a weighted average
  - Steer a heavier 4WD vehicle with a PD controller
  - Explain why factories guide vehicles with lines and tags on the floor
---

In warehouses and factories, **automated guided vehicles** (AGVs) carry shelves, pallets and parts between stations. Many follow painted lines or magnetic tape, and read tags on the floor to know where they are. In these two lessons you build one: first it follows the aisle line, then it stops at the right station.

Your AGV is a 4WD skid-steer base on JGA25 12 V gear motors, with a Pololu-style **QTR-8RC** array under its nose and an RC522 RFID reader facing the floor behind it. The warehouse has two shelf rows, a line around them, and a tag at each station.

### How a QTR-8RC eye works

Each of the 8 eyes is an infrared LED and a phototransistor over a small capacitor. To read an eye:

1. Drive its pin HIGH for 10 µs: the capacitor charges to 5 V.
2. Switch the pin to an input. The phototransistor now drains the capacitor; the more light it gets back from the floor, the faster.
3. Time how long until the pin reads LOW.

White floor reflects a lot: the pin falls in about 100 µs. A black line reflects little: it takes about 2.5 ms. So the time is an analogue reading of darkness, measured with a digital pin. It is the same trick as reading a potentiometer with an RC circuit.

### From 8 readings to a position

Give eye i (0 to 7, left to right) the position i × 1000. The line's position is the average of the positions weighted by how dark each eye sees:

position = Σ (i × 1000 × t_i) / Σ t_i, using only eyes darker than a threshold.

3500 means centred. The error for the PD controller is position − 3500, from −3500 to +3500. Because the weights use the timing, not just on/off, the position moves smoothly as the line slides under the array, which gives smoother steering than five on/off eyes.

```blocks
title AGV line-following loop
row qtr:"QTR-8RC" -> pos:"weighted position" -> s:sum -> pd:"PD" -> mix:"BASE ± turn" -> agv:plant:"AGV"
row c:io:"3500 (centre)"@2
edge c -> s -
back agv -> qtr "line under array"
note s "error"
```

## Step 1: Read the array

```cpp
const int QTR[8] = {2, A0, A1, A2, A3, 6, A4, A5};

void readQtr(unsigned int t[8]) {
  for (int i = 0; i < 8; i++) {
    pinMode(QTR[i], OUTPUT);
    digitalWrite(QTR[i], HIGH);
  }
  delayMicroseconds(10);
  for (int i = 0; i < 8; i++) {
    pinMode(QTR[i], INPUT);
    t[i] = 3000;
  }
  unsigned long start = micros();
  int left = 8;
  while (left && micros() - start < 3000)
    for (int i = 0; i < 8; i++)
      if (t[i] == 3000 && digitalRead(QTR[i]) == LOW) {
        t[i] = micros() - start;
        left--;
      }
}
```

All eight charge together and are timed together: the `while` loop keeps checking every eye that has not fallen yet, and stops when all have or after 3 ms. An eye that has not fallen by then keeps 3000, "very dark".

The pins are spread over the board because pins 3, 4, 5, 7, 8 and 9 drive the L298N and 10–13 are the RFID reader's SPI bus.

**Hint:** The timeout must be longer than a black eye's fall time (about 2.5 ms). With a shorter one, every dark eye reads the same as the timeout and the position gets coarse.

## Step 2: Steer along the line

```cpp
const int BASE = 140;
const float KP = 0.06, KD = 0.4;
long lastError = 0;

void loop() {
  unsigned int t[8];
  readQtr(t);
  long sum = 0, weight = 0;
  for (int i = 0; i < 8; i++)
    if (t[i] > 800) {
      sum += (long)i * 1000 * t[i];
      weight += t[i];
    }
  long error = weight ? sum / weight - 3500 : (lastError < 0 ? -3500 : 3500);
  float turn = KP * error + KD * (error - lastError);
  lastError = error;
  drive(BASE + turn, BASE - turn);
}
```

The gains look tiny because the error is in thousandths of an eye: an error of 1000 (the line one eye to the right) gives a turn of 60. `(long)i * 1000 * t[i]` multiplies in `long`, because 7 × 1000 × 2500 is 17.5 million, far more than an `int` holds on an Uno (32767).

Run it. The AGV drives the loop around the shelves, smoothly through the corners. Turning a 4WD base means skidding its tyres sideways, so the corners need more power than a 2WD car's.

When you check your work, the checker drives the AGV for 15 seconds. The front of the array must stay within 3 cm of the line 85% of the time, it must get past station C, and it must not touch a shelf or wall.

```simulator
solution
```

**Hint:** If the AGV turns away from the line at once, check the order of the QTR pins: eye 1 must be the leftmost.

### Common mistakes

- **Pins in the wrong order.** Listing them right to left makes every correction turn the wrong way.
- **An int overflow.** `i * 1000 * t[i]` in `int` wraps around and gives nonsense positions. Cast to `long`.
- **A short timeout.** Under 2.5 ms, dark eyes all read the timeout.
- **Forgetting to recharge.** Each reading must start with the pins as outputs HIGH; an input pin that was never charged reads LOW at once.

## Step 3: Going further

- **Calibrate.** Real arrays see different floors differently. Drive over the line once while recording each eye's lowest and highest time, and scale every reading to 0–1000 between them. That is what Pololu's QTR library does.
- **Turn the emitters off.** The QTR-8 has an LEDON pin. Read once with the LEDs off to measure the room light, and subtract it.
- **Faster.** Raise BASE to 180. Which gain needs to change?

**Hint:** The RFID reader is already wired for the next lesson; leaving it in does no harm.

## Quiz

```yaml
- question: Over a black line, why does a QTR-8RC eye take longer to read LOW?
  options:
    - Black reflects little infrared, so the phototransistor drains the capacitor slowly
    - Black lines are warmer
    - The LED turns off over black
  answer: 0
  explanation: The discharge current depends on the reflected light. Less light, slower discharge, longer time.
- question: Eyes 3 and 4 (positions 3000 and 4000) are equally dark, the others white. What is the line position?
  options:
    - "3000"
    - "3500"
    - "7000"
  answer: 1
  explanation: "The weighted average of 3000 and 4000 with equal weights is 3500: centred."
- question: Why is the position computed with (long)i * 1000 * t[i]?
  options:
    - The product can be millions, more than an int holds on an Uno
    - long is faster than int
    - micros() returns a long
  answer: 0
  explanation: An int on the Uno holds up to 32767. 7 × 1000 × 2500 overflows it.
- question: Why does turning a 4WD skid-steer AGV need more power than a 2WD car?
  options:
    - Its wheels are bigger
    - All four tyres must slide sideways to turn, and that friction resists the turn
    - It weighs less
  answer: 1
  explanation: With no steering, the front and back wheels scrub sideways in every turn.
```
