---
title: "Lane keeping with a PD controller"
slug: 02-lane-keeping
order: 2
summary: The Ackermann car follows the white lane line around a street block, steering with a proportional-derivative loop on a QTR-8RC sensor array.
durationMinutes: 60
level: intermediate
parts: [l298n, servo, qtr-8]
goals:
  - Read a QTR-8RC reflectance array by timing each channel's discharge
  - Turn eight readings into one number, the line's offset, with a weighted average
  - Steer with a proportional-derivative (PD) loop and explain what each term does
  - Pass a path-error check that measures how far the car strays from the lane
---

In the figure eight the car steered blind, by timing. Now it will look at the road. Under its front bumper sits a **QTR-8RC**: eight infrared sensors in a row, 9.5 mm apart. The street has dark asphalt with a white centre line around the block. The car keeps that line under the middle of the array by steering, like **lane keeping assist** in a real car.

Open the **Sandbox** tab. The car stands on the bottom side of the block, facing the first intersection. The circuit has the servo and the L298N from lesson 1; you will wire the QTR array and write the steering loop.

### How a QTR-8RC reads the floor

Each channel has an IR LED, a phototransistor and a small capacitor. To read it, the sketch:

1. drives the pin HIGH for 10 µs, which charges the capacitor;
2. switches the pin to an input;
3. times how long the pin takes to read LOW.

The phototransistor drains the capacitor. Over white it gets a lot of light and drains it fast (tens of microseconds). Over dark asphalt it takes up to 2.5 ms. So a **short time means white**, the opposite of the digital line sensor in "Self-driving basics". The sketch reads all eight at once: charge all, release all, then watch which pins have dropped.

### From eight readings to one offset

Number the sensors from −3.5 to +3.5 (sensor 1 on the left is −3.5, sensor 8 on the right +3.5), and multiply by the 9.525 mm spacing. Give each sensor a weight w from 0 (dark) to 1 (white). The line's offset from the centre is the **weighted average**

offset = Σ wᵢ · xᵢ / Σ wᵢ

If only sensors 4 and 5 see the line equally, the offset is 0: the line is centred. If sensor 6 sees it most, the offset is about +14 mm: the line is right of the centre, so the car has drifted left.

### The steering law

The simplest loop is **proportional** (P): steer by an amount proportional to the error.

angle = −K_P · offset

A line 10 mm to the right gives −16° with K_P = 1.6°/mm, a turn to the right, back towards it. The minus sign is there because a positive angle turns left.

P alone overshoots: the car turns back towards the line, crosses it still turning, and wobbles. The **derivative** (D) term looks at how fast the offset changes and brakes the correction:

angle = −(K_P · offset + K_D · (offset − lastOffset))

If the offset is shrinking fast, (offset − lastOffset) is negative and cancels part of the turn before the car overshoots. Together they make a **PD controller**.

```blocks
title Lane-keeping PD loop
row qtr:"QTR-8RC" -> off:"lineOffset()" -> pd:"PD" -> st:"steer()" -> sv:"servo" -> car:plant:"car"
back car -> qtr "line position"
note off "offset in mm"
note st "±30° limit"
```

Why does this work for a car at all? The car's heading changes at a rate v · tan δ / L (the bicycle model again). Steering towards the line turns the heading towards it, and the heading carries the car back. The D term adds damping to that loop, like the dampers on the suspension.

## Step 1: Wire the QTR-8RC

The array (`qtr1`) has eleven pins:

| QTR pin | Board pin | What it is                              |
| ------- | --------- | --------------------------------------- |
| VCC     | 5V        | power                                   |
| GND     | GND       | ground                                  |
| LEDON   | 5V        | emitters on (LOW would switch them off) |
| 1–4     | D2–D5     | sensors 1 to 4, the left half           |
| 5–8     | A0–A3     | sensors 5 to 8, the right half          |

The analog pins A0–A3 work as digital pins too. D6 (ENA), D7 and D8 (IN2, IN1) and D10 (the servo) are already taken.

What you should see: nothing moves yet. Check your work.

**Hint:** Sensor 1 is the left end of the array as the car drives away from you. If "QTR sensor 1 goes to D2" fails, look for a sensor wire moved by one pin.

## Step 2: Read the line's offset

The sketch already has `readQtr()` and `lineOffset()`. Read them through.

`readQtr()` charges every pin, waits 10 µs, makes them inputs and loops until every pin reads LOW or 2.5 ms pass. It records each pin's time in `us[i]`.

`lineOffset()` turns each time into a weight: `1.0 − us[i] / 1500.0` below 1.5 ms, else 0. Bright white (80 µs) gives 0.95; asphalt gives 0. Then it forms the weighted average of the positions. If almost nothing sees the line (total weight under 0.2), it returns `NAN`, "not a number", so the caller knows the line is lost.

Try it: in `loop()`, print the offset with `Serial.println(lineOffset());`, run and open the serial monitor. With the car centred you see values near 0.

**Hint:** If you always get `nan`, check LEDON goes to 5V. With LEDON low the emitters are off and every sensor sees dark.

## Step 3: Steer with the PD loop

Fill in `keepLane()`:

```cpp
void keepLane() {
  float offset = lineOffset();
  if (isnan(offset)) offset = lastOffset;  // lost: keep the last correction
  float angle = -(KP * offset + KD * (offset - lastOffset));
  lastOffset = offset;
  steer(angle);
}
```

Line by line: read the offset; if the line is lost, pretend it is still where it was last seen, so the car keeps turning the same way and finds it again; compute the PD angle; remember the offset for the next derivative; steer. `loop()` calls `keepLane()`, drives at speed 150 and waits 10 ms, so the loop runs about 60 times a second, and `steer()` limits the angle to ±30°.

Run it. The car drives along the lane, through both intersections and round the corners.

When you check your work, the grader drives the car for 20 seconds and measures its distance from the lane centre every 10 ms. It must stay within **3 cm on average and 8 cm at worst** (a `pathError` rule), go more than half way round the block, and hit nothing. A good PD loop keeps it within about 1 cm.

```simulator
solution
```

**Hint:** If the car turns away from the line, the sign is wrong: a line to the right (positive offset) must give a negative (right) angle. If it weaves from side to side, lower K_P or raise K_D.

### Common mistakes

- **Wrong sign.** The car steers away from the line and leaves the road at once.
- **K_P too small.** The car turns too little and runs wide in the first corner. Try 0.2 and watch the grader's error.
- **K_P too big without D.** The car weaves. On this gentle loop P alone still passes; on a tighter track it would not.
- **Long delays in the loop.** At 0.35 m/s a 100 ms delay is 3.5 cm without looking, more than the 2.5 cm line is wide.
- **Reading the array slowly.** Timing one pin after the other takes up to 20 ms; charge and time them all at once.

## Step 4: Going further

- **Pure pursuit.** Instead of steering on the offset under the bumper, pick a point on the line a **look-ahead distance** ℓ in front of the car and steer for the arc that passes through it: δ = atan(2 L sin α / ℓ), with α the angle to that point. Most autonomous cars use a version of this. A longer ℓ is smoother but cuts corners.
- **Speed control.** Slow down when the steering angle is large (in corners) and speed up on straights: `drive(SPEED - 2 * abs(angle))`. This is how a driver takes a bend.
- **Integral term.** A constant error (a bias in one sensor) needs an I term, which sums the offset over time. With this symmetric sensor it is not needed.
- Plot `offset` and `angle` in the serial plotter while the car drives.

**Hint:** Change one gain at a time by a factor of 2, run, and compare the grader's mean error.

## Quiz

```yaml
- question: Over white floor, how does a QTR-8RC channel's discharge time compare with dark floor?
  options:
    - Shorter, because more reflected light drains the capacitor faster
    - Longer, because white is cooler
    - The same; only the voltage changes
  answer: 0
  explanation: The phototransistor conducts more with more light, so the capacitor drains in tens of microseconds over white and up to milliseconds over dark.
- question: Only sensors 6 and 7 (positions +1.5 and +2.5 times 9.525 mm) see the line, equally. What is the offset?
  options:
    - About 0 mm
    - About +19 mm
    - About −19 mm
  answer: 1
  explanation: "The weighted average is (1.5 + 2.5) / 2 × 9.525 = 2 × 9.525 ≈ 19 mm, to the right."
- question: What does the derivative term of the PD controller do?
  options:
    - It removes a constant offset over time
    - It reacts to how fast the error changes, damping the correction before the car overshoots
    - It sets the car's speed
  answer: 1
  explanation: The D term is proportional to the change of the error. As the car swings back towards the line, it reduces the steering before the car crosses it.
- question: The line is 10 mm to the right of centre and K_P = 1.6°/mm. Ignoring D, what angle does steer() get?
  options:
    - +16°, a left turn
    - −16°, a right turn
    - −1.6°, a right turn
  answer: 1
  explanation: "angle = −K_P · offset = −1.6 × 10 = −16°. Negative is a right turn, towards the line."
```
