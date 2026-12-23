---
title: "Stop at the right station"
slug: 04-agv-stations
order: 4
summary: The AGV reads the RFID tag on the floor at each station with an RC522 reader and stops at station B.
durationMinutes: 50
level: intermediate
parts: [l298n, qtr-8, mfrc522]
goals:
  - Explain how a passive RFID tag is powered and read by the reader's field
  - Read a MIFARE tag's UID with the MFRC522 library over SPI
  - Compare two byte arrays with memcmp
  - Keep a "done" state so the robot stays stopped
---

Following the aisle line gets the AGV around the warehouse, but it does not know where it is. Floor tags fix that: a sticker with an RFID chip sits on the line at every station, and a reader under the vehicle reads it as it passes over. Each tag has a unique number, so reading one is like seeing a street sign.

The warehouse has four tags on the line: the depot where the AGV starts, then stations A, B and C. Their UIDs are printed on the floor plan:

| Tag   | UID      |
| ----- | -------- |
| depot | D0D0D0D0 |
| A     | A1A1A1A1 |
| B     | B2B2B2B2 |
| C     | C3C3C3C3 |

Your job: drive the aisle and stop for good at station B.

### How passive RFID works

The RC522 reader drives a coil with a 13.56 MHz alternating current, which makes a magnetic field a few centimetres around it. The tag has no battery: its own coil picks up energy from that field, enough to power its chip. The chip answers by changing how much energy it draws, a few bits at a time; the reader sees those changes in its coil and decodes them. That is why the reader must be close, here less than 5 cm above the tag and within 3 cm of its centre.

Every MIFARE Classic tag has a 4-byte **UID** (unique ID) set at the factory. Reading the UID does not need a key; reading the tag's memory blocks does.

### SPI wiring

The RC522 talks **SPI**: SCK (clock, pin 13), MOSI (board to reader, 11), MISO (reader to board, 12) and SDA, which here means "chip select" (pin 10). The reader runs on 3.3 V. The MFRC522 library does the protocol; you ask it whether a new tag is there and read its UID.

## Step 1: Read every tag

The sketch from the last lesson already starts the reader in `setup()`:

```cpp
#include <SPI.h>
#include <MFRC522.h>
MFRC522 rfid(10, 255);  // SDA on 10, no reset pin
...
SPI.begin();
rfid.PCD_Init();
```

and prints each tag at the end of `loop()`:

```cpp
if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
  Serial.print("TAG ");
  for (byte i = 0; i < rfid.uid.size; i++) {
    if (rfid.uid.uidByte[i] < 0x10) Serial.print('0');
    Serial.print(rfid.uid.uidByte[i], HEX);
  }
  Serial.println();
  rfid.PICC_HaltA();
}
```

`PICC_IsNewCardPresent` asks whether a tag answers in the field; `PICC_ReadCardSerial` reads its UID into `rfid.uid`. `PICC_HaltA` puts the tag to sleep so it is not read again while it is still under the reader. Run it: the serial monitor lists all four tags as the AGV drives the loop.

**Hint:** `Serial.print(x, HEX)` prints in hexadecimal but drops a leading zero, so the sketch prints `0` first for values under 0x10.

## Step 2: Stop at station B

Keep station B's UID as four bytes and compare each tag with it:

```cpp
const byte STATION_B[4] = {0xB2, 0xB2, 0xB2, 0xB2};
bool arrived = false;
...
    if (memcmp(rfid.uid.uidByte, STATION_B, 4) == 0) {
      arrived = true;
      drive(0, 0);
      Serial.println("at station B");
    }
```

`memcmp(a, b, n)` compares n bytes and returns 0 when they are all equal. Then, at the very start of `loop()`, stay stopped once arrived:

```cpp
void loop() {
  if (arrived) {
    drive(0, 0);
    return;
  }
  ...
}
```

Without the `arrived` flag the next pass of `loop()` would start following the line again.

```blocks
title Stop at station B
row follow:state:"FOLLOW LINE" stop:state:"ARRIVED"
edge follow -> stop "UID = B2B2B2B2"
note stop "drive(0, 0) forever"
```

**Hint:** `0xB2` is how C writes the hexadecimal number B2 (178).

## Step 3: Check the stop

Run it. The AGV leaves the depot, passes A (printing its tag), and stops over B.

When you check your work, the checker runs the AGV for 12 seconds. It must stop in station B's zone and still be there at the end, it must read station A's tag on the way, and it must print `at station B`.

```simulator
solution
```

**Hint:** The AGV rolls a little after it brakes. The stop zone is 12 cm across, more than the rolling distance at this speed.

### Common mistakes

- **Stopping at any tag.** Without the UID comparison the AGV stops at the depot, where it started.
- **Comparing with ==.** `rfid.uid.uidByte == STATION_B` compares the addresses of two arrays, which are never equal. Use `memcmp`.
- **No arrived flag.** The AGV stops for one loop and drives on.
- **The reader too high.** Real RC522 modules read MIFARE stickers from 2–4 cm. Mount the reader low.

## Step 4: Going further

- **A delivery route.** Visit A, then C, then back to the depot, pausing 3 seconds at each. Keep the route as an array of UIDs and an index of the next stop.
- **Read the tag's memory.** Write the station's name into block 4 of each tag (see the RFID reader example in the playground), and print it instead of the UID.
- **Lost tags.** If the AGV drives a whole loop without seeing the tag it wants, stop and print an error. A real AGV must never drive around forever.

**Hint:** The Uno's 2 KB of RAM fits a route of dozens of 4-byte UIDs easily.

## Quiz

```yaml
- question: Where does a passive RFID tag get its power?
  options:
    - From a tiny battery
    - From the reader's 13.56 MHz magnetic field, picked up by the tag's coil
    - From the floor
  answer: 1
  explanation: Passive tags have no battery. The reader's field powers the chip while it is close.
- question: What does memcmp(a, b, 4) return when the four bytes are equal?
  options:
    - "1"
    - "0"
    - "4"
  answer: 1
  explanation: memcmp returns 0 for equal memory, and a positive or negative number for the first difference.
- question: Why does the sketch keep an arrived flag?
  options:
    - So loop() keeps the AGV stopped on every pass after it reached B
    - So the RFID reader turns off
    - To save memory
  answer: 0
  explanation: loop() runs again and again. Without the flag it would go back to following the line.
- question: Which pins does the RC522 use on the Uno in this lesson?
  options:
    - SDA 10, SCK 13, MOSI 11, MISO 12
    - A4 and A5 (I2C)
    - Any digital pins
  answer: 0
  explanation: The RC522 module talks SPI, on the Uno's hardware SPI pins 11–13, with chip select on pin 10.
```
