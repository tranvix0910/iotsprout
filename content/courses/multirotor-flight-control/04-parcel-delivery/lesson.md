---
title: "Delivery drone: fly to a target and drop a parcel"
slug: 04-parcel-delivery
order: 4
summary: "Carry a 100 g parcel on a servo hook, fly to a target circle 4 m away in a light wind, wait until the drone is steady over it, and release."
durationMinutes: 60
level: advanced
parts: [esc, mpu6050, vl53l0x, gps-neo6m, servo]
goals:
  - Work out how a payload changes hover throttle and why the integral handles it
  - Decide when to release from position, speed and time, not from the first pass
  - Predict where a dropped object lands from the drone's height and speed
  - Run a small mission as a sequence of states (fly, hold, drop, land)
---

A delivery drone combines everything so far: attitude and altitude hold, a GPS waypoint, and one more output, a servo that opens a hook. The interesting part is **when** to open it. Release too early and the parcel misses; release while the drone is still moving and the parcel keeps that speed as it falls. This lesson writes that decision.

The drone is the 450 quad with a 100 g parcel hanging under the frame on a hook driven by an SG90 servo on D3 (0° closed, 180° open). The target is a 1 m circle 4 m ahead. A light wind blows: 0.5 m/s along the course and 0.3 m/s across, with gusts.

### The payload

The parcel adds 100 g to the 794 g quad: 12.6% more weight, so each motor needs 12.6% more thrust, which is √1.126 = 6% more speed, about 0.41 throttle instead of 0.39. The sketch's hover guess stays the same: the altitude integral finds the difference within a couple of seconds. When the parcel drops, the integral has to unlearn it, and the quad rises a few centimetres for a moment.

### Where does a dropped parcel land?

Released at height h, a parcel falls for t = √(2h / g): from 1.5 m, √(3 / 9.81) = 0.55 s. If the drone was moving at v when it let go, the parcel keeps that speed and lands v · t further on: at 0.5 m/s that is 28 cm. Drag from the wind adds a little more. So the rule is: be over the target **and slow**.

### The release decision

The sketch opens the hook when all three are true for half a second:

- the fused position is within 30 cm of the target,
- the fused speed is below 0.4 m/s,
- it is at the last waypoint.

Half a second of "all true" filters out a pass through the target at speed or a gust that swings it through. Then the mission moves on: two seconds after the drop it lands.

This is a **state machine**. Real missions are long lists of these states.

```blocks
title Parcel delivery mission
row fly:state:"FLY TO TARGET" hold:state:"HOLD STEADY" drop:state:"DROP" wait:state:"WAIT" land:state:"LAND"
edge fly -> hold "last waypoint"
edge hold -> drop "over for 0.5 s"
edge drop -> wait "hook open"
edge wait -> land "2 s"
```

### Real hardware

The servo must be strong enough for the hook under load (an SG90 has 1.8 kgf·cm, plenty for 100 g on a short lever). On a real drone a dropped object must never fall where people are: drone rules everywhere restrict dropping things, so test drops over an empty field, with a soft parcel.

## Step 1: Wire the hook servo

The servo's signal (PWM) goes to D3, V+ to 5 V and GND to GND.

**Hint:** D3 is free on the Nano: the ESCs use D6, D9, D10 and D11.

## Step 2: Read the mission code

In `setup()` the hook is attached and closed: `hook.write(0)`. In `loop()`, at the last waypoint, `over` checks position and speed, `steady` remembers when it last was not over, and after 0.5 s of being over the hook should open. Run the start project: the quad flies to the target, holds over it, then lands two seconds later with the parcel still on, because nothing opens the hook.

**Hint:** Watch servo1 in the Telemetry panel: it stays at the closed pulse.

## Step 3: Open the hook

At the comment, open the hook:

```cpp
hook.write(180);
```

The next lines mark the parcel as dropped, note the time and print `parcel dropped`.

Run it. The quad flies 4 m, settles over the circle, the hook opens, the parcel falls into the red circle and the quad lands. The checker runs 30 s: the parcel must end inside the target, and the drone must never tilt more than 20°.

```simulator
solution
```

**Hint:** If the parcel lands outside, look at the speed when it was released: it should be under 0.4 m/s.

### Common mistakes

- **Releasing on the first pass.** The drone arrives at up to 1 m/s; the parcel lands half a metre further on.
- **Releasing from too high.** Every extra metre of height gives the wind more time to carry the parcel.
- **Forgetting the weight change.** A controller without an integral sags under the parcel and jumps up after the drop.
- **Opening at start-up.** A servo's power-on position is not guaranteed: write the closed angle in `setup()`, before anything else.

## Step 4: Going further

- Drop from 0.8 m instead of 1.5 m (change the plan). Does it land closer to the centre?
- Make the wind 1.5 m/s. Where does the parcel land now? Move the release point upwind to compensate.
- Add a second target and a second parcel (two hooks), and deliver both.

**Hint:** To aim upwind, offset the last waypoint against the wind by about the drift you measured.

## Quiz

```yaml
- question: A parcel is released 1.5 m up while the drone moves at 0.5 m/s. About how far past the release point does it land?
  options:
    - 0 cm
    - About 28 cm
    - About 1.5 m
  answer: 1
  explanation: "It falls for √(2 × 1.5 / 9.81) = 0.55 s and keeps the drone's 0.5 m/s: 0.28 m."
- question: Why does the sketch wait until the drone has been over the target and slow for half a second?
  options:
    - The servo needs to warm up
    - To make sure it is steady there, not passing through or swung by a gust
    - To save battery
  answer: 1
  explanation: A single moment over the target can be a pass at speed. Holding the condition filters that out.
- question: The 100 g parcel adds 12.6% to the weight. How much more motor speed is needed?
  options:
    - 12.6%
    - About 6%, because thrust grows with the square of speed
    - 25%
  answer: 1
  explanation: √1.126 = 1.061. Thrust ∝ ω², so a 12.6% increase in thrust needs about 6% more speed.
- question: What handles the weight change in the altitude loop?
  options:
    - The integral term
    - The tilt correction
    - The mixer
  answer: 0
  explanation: The integral adds up the steady height error and raises the throttle until the extra weight is held.
```
