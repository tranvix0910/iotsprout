---
title: "Motor mixing"
slug: 03-motor-mixing
order: 3
summary: Turn throttle, roll, pitch and yaw commands into four motor outputs for an X quadcopter, and keep the motors in range without losing control.
durationMinutes: 50
level: intermediate
parts: []
goals:
  - Explain how a quadcopter rolls, pitches and yaws with four fixed props
  - Write a mixer table for an X layout
  - Explain why yaw uses the props' reaction torque
  - Desaturate the outputs so control survives at full throttle
---

A quadcopter has no ailerons and no rudder. It steers only by changing the speeds of four fixed props. The **mixer** turns what the flight controller wants (more lift, roll right, pitch up, yaw right) into one number per motor.

### The layout

This lesson's quad is an **X**: two front motors (M4 left, M2 right) and two back (M3 left, M1 right). Diagonal props spin the same way: M1 and M4 clockwise (CW), M2 and M3 counter-clockwise (CCW). Opposite spins cancel each other's reaction torque, so the drone does not spin when all four are equal.

### Roll and pitch

- **Roll right** (right side down): speed up the left motors, slow the right.
- **Pitch up** (nose up): speed up the front motors, slow the back.

The total thrust stays the same, so the drone tilts without climbing.

### Yaw

A spinning prop pushes the air one way and the frame the other. A CW prop twists the frame CCW. To yaw right (clockwise from above), speed up the CCW props and slow the CW props. The total thrust again stays the same.

### Mixer table

Each motor gets throttle plus its sign for each axis:

out_i = throttle + r_i × roll + p_i × pitch + y_i × yaw

The mixer sits between the controller and the four motors:

```blocks
title X quad mixer
row cmd:io:"throttle, roll, pitch, yaw" -> mix:"out_i = T + r_i·roll + p_i·pitch + y_i·yaw" -> clip:"clip to motor range" -> esc:"M1..M4" -> quad:plant:"quad frame"
note clip "saturation loses control authority"
```

## Step 1: Hover and roll

At throttle 0.5 and no commands, every motor gets 0.50. A roll command of 0.1 gives the left motors 0.60 and the right ones 0.40.

**Hint:** The signs come only from geometry: a motor on the left side gets +1 for roll right, one on the right gets −1.

## Step 2: Pitch and yaw

Pitch up speeds up M2 and M4 (front). Yaw right speeds up M2 and M3 (CCW). The sketch prints both.

**Hint:** Check the yaw signs against a real build's spin directions. Mixing up CW and CCW makes the drone yaw the wrong way, and the yaw controller fights itself.

## Step 3: What saturation does

At throttle 0.95 with a 0.1 roll, the left motors would need 1.05. A motor cannot go past 1. Clip them and the left side gets 1.00 and the right 0.85: the difference, which makes the roll, shrinks from 0.2 to 0.15.

**Hint:** In a real flight this shows up as a drone that cannot hold attitude when punched to full throttle.

## Step 4: Desaturate

Fill in the shift:

```cpp
if (hi > 1) shift = 1 - hi;
if (lo + shift < 0) shift = -lo;
```

Moving all four motors down by 0.05 keeps the full 0.2 difference: 0.80, 0.80, 1.00, 1.00. The drone gives up a little thrust to keep the attitude. Losing a bit of altitude is better than flipping.

```simulator
solution
```

**Hint:** Attitude matters more than throttle. Good mixers keep the differences and change the average.

### Common mistakes

- **Wrong spin directions** in the table.
- **Clipping instead of shifting.**
- **Different motor order.** Every flight controller numbers its motors its own way; follow its diagram, not this lesson's.
- **Forgetting yaw authority is weak.** Yaw only uses reaction torque, which is small, so drones yaw slowly.

### Exercises

1. Write the mixer for a "+" layout (motors front, back, left and right).
2. Add a hexacopter (six motors) table. Which motors help roll the most?
3. What happens when roll and yaw both saturate the same motor?

## Quiz

```yaml
- question: "To roll right, an X quad…"
  options:
    [
      "Speeds up the right motors",
      "Speeds up the left motors",
      "Speeds up the CW props",
      "Speeds up all four",
    ]
  answer: 1
  explanation: "More thrust on the left lifts the left side, so the right side goes down."
- question: "How does a quadcopter yaw?"
  options:
    [
      "With a rudder",
      "By changing the balance of CW and CCW props' reaction torque",
      "By tilting",
      "It cannot",
    ]
  answer: 1
  explanation: "Speeding up one spin direction and slowing the other leaves a net reaction torque."
- question: "Why shift all motors together when one would exceed 1?"
  options:
    [
      "To save battery",
      "To keep the differences that control the attitude",
      "To climb faster",
      "To stop the motors",
    ]
  answer: 1
  explanation: "Clipping one motor loses the difference; shifting all four keeps it."
- question: "Why do diagonal props spin the same way?"
  options:
    [
      "Cheaper motors",
      "So the reaction torques cancel when all four are equal",
      "For roll",
      "For pitch",
    ]
  answer: 1
  explanation: "Two CW and two CCW props give zero net torque in a hover."
```
