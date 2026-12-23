---
title: "Brushless ESCs, arming and flying safely"
slug: 03-escs-and-safety
order: 3
summary: "How a brushless ESC turns a servo pulse into motor speed, why it arms only at zero throttle, and the rules that keep you safe with real props and LiPo batteries."
durationMinutes: 60
level: intermediate
parts: [esc, mpu6050, vl53l0x]
goals:
  - Explain how an ESC drives a brushless motor from a 1000–2000 µs pulse
  - Follow an ESC's arming and failsafe behaviour and write a sketch that respects it
  - Make a flight sketch land and cut its motors on its own
  - Apply the safety rules for props, LiPo packs and first flights on real hardware
---

Every motor on a drone is a **brushless** motor, and every one has its own **ESC** (electronic speed controller). The flight controller never drives the motor directly: it sends the ESC a servo-style pulse, and the ESC does the hard part. This lesson is about that hand-over: what the ESC expects, what happens when it does not get it, and how not to get hurt on the day you fly a real one.

The drone is the 450 quad from the last lesson. Its sketch is complete except for one line in `setup()`.

### What an ESC does

A brushless motor has three coils on the stator and magnets on the spinning bell. To turn it, current must switch from coil to coil in step with the bell's position, thousands of times a second. The ESC does that switching with six transistors, timing it from the voltage the spinning magnets induce in the unpowered coil (the **back-EMF**). The faster it switches, the faster the motor spins, up to Kv × volts with no load. The 2212 here is 920 Kv: 920 rpm per volt, so about 11 300 rpm on 12.3 V without a prop and 9000 with one.

The flight controller only says how much: a pulse every 20 ms (50 Hz with Servo.h), **1000 µs for stop and 2000 µs for full throttle**. `esc.writeMicroseconds(1000 + 1000 * t)` gives a throttle t from 0 to 1.

### Arming: why the motor ignores you at first

An ESC that started its motor as soon as it saw a pulse would be a hazard: plug in the battery while the transmitter's stick is up, and the prop spins at full speed in your hand. So every hobby ESC **arms** first:

1. At power-up it waits for a valid pulse.
2. It needs to see **minimum throttle** (1000 µs) steadily for about a second.
3. Then it beeps and is armed: from now on it follows the throttle.

If the first pulses are at **full** throttle instead, most ESCs enter **calibration**: they learn that pulse as the new maximum. That is how you calibrate a set of ESCs to one transmitter, and also why a sketch that starts at full throttle can confuse them.

**Failsafe:** if the pulses stop for about a quarter of a second (a loose wire, a crashed sketch), the ESC cuts its motor and disarms. To restart, it needs minimum throttle again.

In the simulator the ESC model follows exactly these rules; its state (`no-signal`, `disarmed`, `armed`) shows on the canvas.

```blocks
title ESC arming states
row ns:state:"no-signal" dis:state:"disarmed" arm:state:"armed"
edge ns -> dis "valid pulse"
edge dis -> arm "1000 µs for ~1 s"
back arm -> dis "no pulse ~0.25 s"
```

### What goes wrong without the wait

The starter sketch attaches the ESCs at 1000 µs and starts flying right away. The ESCs are still disarmed and ignore it. But the flight controller does not know: it sees the drone stay on the ground, its altitude integral grows and grows, and when the ESCs arm a second later the motors jump to a high throttle. The quad leaps up, overshoots, and the hold fails. Real flight controllers refuse to run their loops until they are armed for the same reason.

### Battery current

The ESCs and motors draw their power from the LiPo. At hover each motor turns its prop against a drag torque of 0.032 N·m at 370 rad/s: 12 W of shaft power, about 15 W from the battery at 80% efficiency, 1.2 A at 12.3 V. Four motors draw about 5 A. A 2200 mAh pack at 80% usable gives 1.76 Ah, about 20 minutes of hover in theory; real drones get 10–15 because they climb, fight wind and the pack sags. In the simulator the battery model sags with current: under full throttle the pack drops more than half a volt, and the motors weaken.

### Safety on real hardware

Simulated drones cannot hurt you. Real ones can, so before you fly the hardware version of this project:

- **Props off on the bench.** Every time you change code or wiring, test with the props removed. Put them on only to fly.
- **Check each motor's direction** with props off, against the diagram, and put each prop on its matching motor.
- **Arm last, disarm first.** Plug in the battery with the drone on the ground and you behind it. Unplug it before you pick the drone up.
- **A kill switch.** Have a way to cut the motors instantly: a transmitter switch your sketch reads, or a battery lead you can pull.
- **LiPo care.** Never discharge a cell below 3.0 V (most packs are flown down to 3.5 V a cell), never puncture or overcharge one, charge it on a fireproof surface and never unattended. A swollen pack goes to recycling.
- **Where to fly.** Indoors in a netted cage, or outdoors away from people, roads and buildings, below the height your local rules allow. Many countries require a registration for drones over 250 g; this one is 794 g.

## Step 1: Check the ESC wiring

Each ESC's SIG wire goes to one Nano pin. Check that motor 1 (front right) is on D9, motor 2 (rear right) on D10, motor 3 (rear left) on D11 and motor 4 (front left) on D6. All grounds are common, and each ESC's VBAT is on the battery.

Check your work: the checker confirms all four.

**Hint:** D9, D10, D11 and D6 are all PWM pins, but Servo.h does not need that: it can drive any digital pin. Putting ESCs on these pins keeps the wiring the same as most flight-controller boards.

## Step 2: Wait for the ESCs to arm

In `setup()`, find the comment that says to wait for the ESCs. `escBegin()` has already set all four to 1000 µs. Add:

```cpp
delay(1500);  // ESCs arm after a second at 1000 us
```

then the sketch prints `armed` and starts the loops. 1.5 s gives the ESC's one second plus a margin.

Run it and watch an ESC on the canvas: its state goes from `no-signal` to `disarmed`, then `armed` before the quad lifts off.

**Hint:** If the quad leaps up at the start and overshoots, the loops started before the ESCs armed.

## Step 3: Land on your own

Read the height plan:

```cpp
const float PLAN[NPLAN][2] = {{0, 1}, {15, 0}};
```

From take-off the target is 1 m; at 15 s it becomes 0. The set point `sp` follows the target at no more than 0.5 m/s, so the quad descends gently. When the target is 0 and the laser says the plate is within 4 cm of resting on its skids (11.5 cm), `landed` becomes true and every ESC gets 0 for good.

Run it. The quad takes off, holds 1 m, comes down at 15 s and stops its motors. The checker runs 23 s: it must print `armed`, hold 1 m ± 10 cm from 6 s to 16 s, and be on its skids by 21 s.

```simulator
solution
```

**Hint:** "Landed" must stop the motors and keep them stopped. A drone that touches down with its motors still trying to hold a height set point bounces.

### Common mistakes

- **No arming wait.** The ESCs ignore the first second, the controller winds up and the quad jumps.
- **Starting at full throttle.** The ESCs go into calibration instead of arming, and the motors may not start at all.
- **Landing on a timer.** Cutting the motors at a fixed time instead of on the measured height drops the drone from wherever it is.
- **Writing the ESCs only sometimes.** Servo.h keeps sending the last pulse, so this is safe here; on a real flight controller that sends one-shot pulses, a sketch that stops writing triggers the ESC failsafe.

## Step 4: Going further

- Make the plan climb to 1 m, then 1.5 m at 8 s, then land at 15 s. Watch the battery voltage in the Telemetry panel on the way up.
- Start the sketch with `escWrite(i, 1)` for two seconds. What does the ESC's state say?
- Add a kill switch: a push button on D2 that, when pressed, sets `landed = true` at once. When would you want that instead of a gentle landing?

**Hint:** A real kill switch cuts the motors at once, even in the air: the drone falls, but nobody gets cut. A landing button is the gentler choice when nothing is wrong.

## Quiz

```yaml
- question: What pulse does an ESC need to see before it arms?
  options:
    - Full throttle, 2000 µs, for a second
    - Minimum throttle, 1000 µs, steadily for about a second
    - Any pulse at all
  answer: 1
  explanation: Arming at minimum throttle means a motor never starts by surprise. A full-throttle start puts most ESCs into calibration instead.
- question: The pulses to an ESC stop for half a second in flight. What does the ESC do?
  options:
    - It keeps the last throttle
    - It cuts its motor and disarms (failsafe)
    - It goes to full throttle
  answer: 1
  explanation: No signal means something is wrong with the controller or the wiring, so the ESC stops the motor. It needs minimum throttle again to re-arm.
- question: Why does a quad leap up if the loops start before the ESCs are armed?
  options:
    - The ESCs are faster when they start
    - The altitude integral winds up while the motors ignore the throttle, then all of it hits the motors at once when they arm
    - The battery voltage is higher at the start
  answer: 1
  explanation: The controller sees no climb and keeps adding to its integral. When the ESCs finally follow the throttle it is far too high.
- question: Which of these should you do every time you change code on a real drone?
  options:
    - Test with the props removed first
    - Fly it straight away to see
    - Charge the battery to the maximum
  answer: 0
  explanation: "Props off on the bench is the first rule: a wrong sign or a wrong pin with props on can flip the drone into you."
```
