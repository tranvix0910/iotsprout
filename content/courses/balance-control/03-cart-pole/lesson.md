---
title: "Inverted pendulum on a cart"
slug: 03-cart-pole
order: 3
summary: The classic control problem. Keep a free rod upright by driving a cart under it, read its angle straight from an encoder, and find out why the position loop has the "wrong" sign.
durationMinutes: 60
level: intermediate
parts: [tb6612, wheel-encoder]
goals:
  - Read an angle from a quadrature encoder counted on both edges
  - Write a PD loop for the cart-pole and explain each term
  - Explain why the cart must first move away from where it wants to go
  - Recognise the symptoms of a wrong gain or sign from the way the rod falls
---

The **cart-pole** is the first problem in almost every control textbook, and a favourite of reinforcement learning research: a cart on a track, a rod on a free pivot on top, and one motor. It is the self-balancing robot of lesson 1 with the hard parts taken away. The pivot has an encoder, so you measure the angle directly, with no filter, and you can concentrate on the controller.

The rig in the **Sandbox** tab is a small four-wheel cart whose wheels all run on one TB6612FNG channel, so it only drives straight, between two walls 3 m apart. A 300 mm aluminium rod with a brass weight at the top sits on a free pivot at its side and starts upright. You wire the pivot encoder and write the controller.

### Why the cart must move away first

The rod is an inverted pendulum, like the robot in lesson 1: θ̈ = (g/l)·θ − a/l, where a is the cart's acceleration. Driving the cart forward tips the rod **back**. That has an odd consequence. Say the cart is 20 cm right of the middle and the rod is upright. To drive left, the cart must lean the rod left first, or the rod falls right as soon as the cart moves left. To lean it left, the cart must briefly drive **right**, further away. Only then can it drive left under the leaning rod.

So the position term has the sign that looks wrong: when the cart is right of the middle (x > 0), the controller adds a push to the right. The angle loop does the rest. This is called **non-minimum phase** behaviour: the system first moves the wrong way. You feel it when you balance a broom and want to walk forward with it: first your hand goes back.

### The controller

u = K_p·θ + K_d·θ̇ + K_x·x + K_v·v

- **K_p·θ**: the rod tips forward (θ > 0), drive forward to get under it.
- **K_d·θ̇**: the rod is falling forward fast, drive forward harder now, before the angle is big. This damps the swing.
- **K_x·x** and **K_v·v**: the slow outer loop that brings the cart back to the middle, with the "wrong" sign.

The gains are in the sketch's units (degrees, degrees per second, cm and cm/s). The full-state controller is the same shape that LQR produces for this system; lesson 1 explains LQR.

```blocks
title Cart-pole full-state controller
row penc:"pivot encoder" -> pd:"KP·θ + KD·θ̇" -> s:sum -> pwm:"constrain ±255" -> drv:"TB6612 + motor" -> cart:plant:"cart + rod"
row cenc:"wheel encoder"@1 -> xv:"KX·x + KV·v"@2
edge xv -> s
back cart -> penc "rod angle"
back cart -> cenc "cart position"
```

### Reading the angle from an encoder

A **quadrature encoder** has two outputs, A and B, square waves a quarter period apart. Which one leads tells you the direction. Counting only A's rising edges gives one count per line. Counting every change of A gives two, and on each change "A differs from B" means one direction, "A equals B" the other. The pivot encoder has 2000 lines, so the sketch gets 4000 counts per turn: 0.09° per count. That resolution matters: with 1000 counts per turn (0.36° each), the angle jumps in steps as large as the corrections the controller makes, the rate estimate is noisy, and the rod wobbles until it falls.

## Step 1: Wire the pivot encoder

| Encoder pin | Board pin | What it is                       |
| ----------- | --------- | -------------------------------- |
| VCC         | 5V        | power                            |
| GND         | GND       | ground                           |
| A           | 2         | channel A, on interrupt 0        |
| B           | 11        | channel B, read in the interrupt |

The wheel encoder (`encC`) is already on pins 3 and 12. Pins 2 and 3 are the Uno's only two external interrupt pins, so the two A channels take both.

**Hint:** If the check fails on A, make sure it goes to pin 2, not 3: pin 3 is the wheel encoder's.

## Step 2: Count and convert

```cpp
void edgeP() { pivotCount += digitalRead(ENC_P_A) != digitalRead(ENC_P_B) ? 1 : -1; }
void edgeC() { cartCount += digitalRead(ENC_C_B) ? -1 : 1; }
```

In `setup()`, attach `edgeP` with `CHANGE` (both edges) and `edgeC` with `RISING`. In `loop()`, copy the counts with interrupts off, then convert:

```cpp
float angle = p * 360.0 / P_COUNTS;            // degrees from upright
float x = c * 2 * PI * WHEEL_R / C_PPR * 100;  // cart position, cm
rate = 0.7 * rate + 0.3 * (angle - lastAngle) / dt;
speed = 0.7 * speed + 0.3 * (x - lastX) / dt;
```

The rod starts upright, so a count of 0 means upright. The rate and speed come from differences between loops, smoothed a little because one count is a big step over 5 ms.

**Hint:** If the angle shows 0 all the time, the interrupt is not attached; if it moves the wrong way when the rod tips forward, the comparison in `edgeP` is the wrong way round.

## Step 3: Close the loop

```cpp
float out = KP * angle + KD * rate + KX * x + KV * speed;
int pwm = constrain((int)out, -255, 255);
if (abs(angle) > 30) pwm = 0;  // fallen: stop
motor(pwm);
```

Use K_p = 60, K_d = 6, K_x = 1 and K_v = 2. Run it. The rod stays up and the cart drifts back and forth around the middle by a few tens of centimetres.

When you check your work, the checker runs for 20 seconds. The rod must stay within 10° of vertical, the cart must never hit the end walls, and it must finish within 30 cm of the middle.

```simulator
solution
```

**Hint:** If the cart runs off to a wall with the rod leaning more and more, the outer loop's sign is the "obvious" one; flip it to plus.

### Common mistakes

- **The obvious sign on the position loop.** Driving back to the middle tips the rod the wrong way; the angle loop chases it and the cart runs away.
- **The angle loop backwards.** The rod falls in half a second, with the cart driving away from under it.
- **K_p too small.** The cart is too gentle and the rod's swing grows until it falls.
- **Counting one edge only.** The angle is too coarse, the rate too noisy, and the rod wobbles.
- **Reading a `long` count without `noInterrupts()`.** An interrupt in the middle of the 4-byte read gives a wildly wrong count now and then.

## Step 4: Going further

- Move the target: replace x with x − target and change target every 5 seconds. Watch the cart move away first every time.
- Remove K_d. It still balances here; try a lighter rod tip mass in the Robot tab and see when it stops working.
- Swing-up, on paper: with the rod hanging down, the cart pumps energy in by driving back and forth in time with the swing, and switches to this controller near the top. Work out when in each swing the cart should push.
- Compare with lesson 1. What does the balancing robot need that the cart-pole does not?

**Hint:** Turn on the live plot of pitch in the Sandbox tab and the serial plotter for `angle` and `x`, and change one gain at a time.

## Quiz

```yaml
- question: The cart is 20 cm right of the middle and the rod is upright. Which way must the cart move first?
  options:
    - Left, straight to the middle
    - Right, further away, to lean the rod left before driving left
    - It must not move
  answer: 1
  explanation: Driving left would tip the rod right. The cart first drives right, which tips the rod left; then the angle loop drives left under it.
- question: Why is the pivot encoder counted on both edges of A?
  options:
    - To double the resolution, so the angle and its rate are precise enough for the controller
    - Because the B channel is not connected
    - To save power
  answer: 0
  explanation: Counting every change of A gives two counts per line. 4000 counts per turn is 0.09° per count.
- question: What does the K_d term do?
  options:
    - It brings the cart back to the middle
    - It pushes against the speed of the fall, which damps the rod's swing
    - It removes a steady lean
  answer: 1
  explanation: K_d·θ̇ reacts to how fast the rod is falling, before the angle itself is large.
```
