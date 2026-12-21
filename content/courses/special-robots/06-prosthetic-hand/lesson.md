---
title: "EMG prosthetic hand: a gentle grip"
slug: 06-prosthetic-hand
order: 6
summary: A forearm muscle's EMG signal closes five servo fingers on a ball, and a force sensor on the fingertip stops them at a gentle grip. Read an FSR through a voltage divider and close a force loop.
durationMinutes: 60
level: advanced
parts: [emg-sensor, fsr, servo]
goals:
  - Explain how a myoelectric prosthesis turns a muscle signal into a grip
  - Read a force-sensitive resistor through a voltage divider and estimate the force
  - Stop an actuator on a force threshold instead of a position
  - Drive five servos from one sketch and explain why pins matter with Servo.h
---

People who have lost a hand can control a prosthetic one with the muscles that are left in their forearm. When they try to close the missing hand, those muscles still fire, electrodes in the socket pick up the signal, and motors close the fingers. This is a **myoelectric** prosthesis. Open-source printed hands (InMoov, Open Bionics' designs) work the same way, with hobby servos.

A hand that only knows "open" and "closed" crushes a paper cup and drops an egg. It needs touch. The cheapest touch sensor is a **force-sensitive resistor**, an FSR: a pad whose resistance falls when you press it.

In the **Sandbox** tab a hand on a stand faces up with a 50 mm foam ball resting on its palm. Five two-segment fingers are hinged at the palm's front edge, each curled by an SG90 (thumb to little finger on D3, D5, D6, D9 and D10). An FSR 402 on the index fingertip reads the grip, and an EMG sensor on the forearm reads the wearer's muscle, which contracts after 1 s and stays contracted.

### The FSR and its divider

An FSR 402's resistance falls roughly as 1/F above its turn-on force of about 0.1 N: about 6 kΩ at 1 N and 600 Ω at 10 N (from the maker's integration guide). The Uno measures voltages, not resistances, so the FSR sits in a **voltage divider** with a fixed 10 kΩ resistor to ground:

V_out = 5 V · R_m / (R_m + R_FSR)

| Force | R_FSR   | V_out | analogRead |
| ----- | ------- | ----- | ---------- |
| 0     | > 10 MΩ | 0 V   | 0          |
| 0.5 N | 12 kΩ   | 2.3 V | 465        |
| 1 N   | 6 kΩ    | 3.1 V | 640        |
| 10 N  | 600 Ω   | 4.7 V | 965        |

The reading rises fast at a light touch and flattens out at high force, which is just what a grip needs: fine control where it is gentle.

The grip closes until the fingertip feels enough force:

```blocks
title Force-limited grip
row want:io:"close command" -> s:sum -> ctl:"step fingers closed" -> srv:"5 SG90 fingers" -> hand:plant:"hand + ball"
back hand -> s "FSR force (divider → A0)"
```

## Step 1: Wire the FSR

| FSR board pin | Uno pin | What it does                     |
| ------------- | ------- | -------------------------------- |
| VCC           | 5V      | the top of the divider           |
| GND           | GND     | the bottom of the 10 kΩ resistor |
| OUT           | A1      | the middle of the divider        |

The EMG sensor's SIG is on A0, as in the last lesson.

**Hint:** OUT is an analog voltage: it needs an analog pin.

## Step 2: Read the code

```cpp
const int EMG_ON = 400;
const int GRIP = 600;
...
emg = 0.1 * analogRead(EMG_PIN) + 0.9 * emg;
int force = analogRead(FSR_PIN);
```

The EMG envelope is smoothed as in the last lesson. EMG_ON = 400 counts (about 2 V) is the "grip" command. The FSR is not smoothed: it is much less noisy, and the grip must react quickly.

All five servos use Servo.h on board pins. Servo.h takes over Timer1, so analogWrite would stop working on D9 and D10, but this sketch does not use analogWrite, so any pins will do.

**Hint:** Servo.h can drive up to 12 servos on an Uno; it makes all their pulses from one timer.

## Step 3: Close until the fingertip feels the ball

Fill in the closing:

```cpp
if (emg > EMG_ON) {
  if (force < GRIP && angle < CLOSED) angle++;
} else if (angle > OPEN) {
  angle--;
}
setAll(angle);
```

While the wearer wants to grip, the fingers close one degree every 15 ms, but only until the FSR reads GRIP = 600 counts, about 0.9 N. Then they hold where they are: a gentle grip that does not squeeze any harder. This is control by **force**, not position: the sketch does not know where the ball is or how big it is. It closes until it touches. A smaller ball would stop at a smaller angle.

Run it, then check your work.

**Hint:** If the fingers close all the way to 180°, the force test is missing, or the FSR is not wired to A1 (analogRead of an unwired pin floats low, so it never reaches GRIP).

## Step 4: Common mistakes, and going further

**Ignoring the EMG.** `if (true)` closes the hand before the wearer asks for a grip. The checkpoint checks that the fingers are still open while the muscle is relaxed in the first second.

**Ignoring the FSR.** Without the force test the servos drive to 180° and keep pushing with all their torque. A real ball (or an egg) is crushed; in the simulator the fingers end at a much tighter angle.

**EMG threshold too high.** If EMG_ON is above the wearer's strongest contraction the hand never closes. Thresholds must be set for each person: real prostheses are calibrated by asking the wearer to relax and then to contract as hard as they can.

**One FSR for five fingers.** Here every finger stops when the index finger feels the ball. Real hands put a sensor on each fingertip, or measure each servo's current, so each finger stops on its own.

**Exercises:**

- Make the grip proportional: the harder the wearer contracts, the firmer the grip. Set GRIP from the EMG level, for example map(emg, 400, 700, 400, 800).
- Open the hand when the muscle relaxes. In this sandbox the muscle stays contracted; change the code so the hand opens after 3 s, then closes again when you set a new threshold.
- A real FSR reads 10–20 % lower while unloading than while loading (hysteresis). How would you make the "stop closing" test robust to that?

**Hint:** The Telemetry panel shows the ball's position and every servo input.

## Quiz

```yaml
- question: Why does the FSR sit in a voltage divider?
  options:
    - The Uno measures voltages, so the changing resistance must become a changing voltage
    - To protect the FSR
    - To make it faster
  answer: 0
  explanation: With a fixed resistor, V_out = 5 V · R_m / (R_m + R_FSR) changes with the force.
- question: The FSR is 6 kΩ and the divider resistor is 10 kΩ. What is V_out?
  options:
    - "1.9 V"
    - "3.1 V"
    - "5 V"
  answer: 1
  explanation: 5 V × 10 / (10 + 6) ≈ 3.1 V.
- question: What does "control by force, not position" mean here?
  options:
    - The fingers close until the fingertip feels a set force, wherever that is
    - The fingers always go to 180°
    - The servo measures its own force
  answer: 0
  explanation: The sketch does not know the ball's size; it stops when the FSR reads GRIP.
- question: What is a myoelectric prosthesis?
  options:
    - A hand moved by cables from the shoulder
    - A hand whose motors are controlled by the electrical signals of the wearer's remaining muscles
    - A hand with no motors
  answer: 1
  explanation: Electrodes in the socket pick up the muscles' EMG, and the electronics turn it into motor commands.
```
