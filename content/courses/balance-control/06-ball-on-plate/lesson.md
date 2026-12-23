---
title: "Ball on plate"
slug: 06-ball-on-plate
order: 6
summary: Roll a steel ball to the centre of a plate and hold it there. Read where the ball is with a 4-wire resistive touch panel, find the ball's speed, and tilt the plate with two servos and a PD loop on each axis.
durationMinutes: 60
level: intermediate
parts: [servo, touch-panel]
goals:
  - Explain how a 4-wire resistive touch panel measures a position with two analogRead calls
  - Derive how fast a ball rolls down a tilted plate
  - Write a PD loop that tilts the plate from the ball's position and speed
  - Explain why the ball overshoots and rolls off without the D term
---

The **ball on plate** is a classic laboratory rig in control courses. A flat plate sits on a two-axis joint, and two servos tilt it. A ball rolls on it. The goal: bring the ball to a spot and hold it there.

The rig in the **Sandbox** tab has a 200 mm plate on a gimbal at the top of a post, tilted by two MG996R servos (servoX on pin 10 lifts the plate's +X edge, servoY on pin 11 its +Y edge). A 25 mm steel ball starts 64 mm from the centre. On the plate lies a 4-wire **resistive touch panel**, the same kind as on old phones and point-of-sale screens. It tells the Arduino where the ball presses on it.

### How a resistive touch panel works

The panel is two sheets of transparent plastic, each coated with a thin resistive layer, with a tiny gap between them. One sheet has metal bars (electrodes) on its left and right edges, called X+ and X−. The other has bars on its top and bottom, Y+ and Y−. Where the ball presses, the two sheets touch.

To measure X, drive X+ HIGH (5 V) and X− LOW (0 V). Current flows across the X sheet, and the voltage on it falls evenly from 5 V at X+ to 0 V at X−: it is a long, flat potentiometer. The Y sheet touches the X sheet only at the ball, so the Y sheet takes on the voltage there. Read Y+ with `analogRead()` (the Y sheet carries no current, so it has the same voltage everywhere) and you get x · 5 V, where x runs from 0 at X− to 1 at X+.

To measure Y, swap the roles: drive Y+ and Y−, and read X+. So X+ and Y+ go to analog pins (they are read in turn), while X− and Y− can go to any digital pins (they are only driven). Between the two readings the sketch changes every pin's mode, and waits 20 µs for the sheets to settle. With nothing on the panel the sense sheet floats; the sketch reads that as "no ball".

### How the ball rolls

On a plate tilted by a small angle α, gravity pulls the ball downhill with g·sin α ≈ g·α. A rolling ball also has to spin up, which takes some of that force. For a solid ball the acceleration is

a = (5/7)·g·α

(the 5/7 comes from the ball's moment of inertia, 2/5·m·r²). At α = 1° that is 0.12 m/s²: in one second the ball rolls 6 cm. The servos change the tilt, so they set the ball's acceleration. That makes the ball a **double integrator**: tilt sets acceleration, acceleration adds up to speed, and speed adds up to position.

### Why it needs the D term

A double integrator cannot be held with a P term alone. Tilt by where the ball is (α = K_p·x), and the ball accelerates toward the centre, passes it at full speed, and rolls out the other side as far as it came from. With the servos' small delay it goes a little further each swing and rolls off. The D term tilts by the ball's speed too:

α = K_p·x + K_d·v

so the plate starts tilting against the ball before it reaches the centre and brakes it. It is the same pair of terms as the cart-pole, for the same reason. The ball's speed comes from the difference between two readings, smoothed a little:

v = 0.6·v + 0.4·(x − x_last)/Δt

```blocks
title Ball-on-plate loop (one axis)
row panel:"touch panel" -> spd:"x, smoothed v" -> pd:"KP·x + KD·v" -> lim:"limit ±20°" -> servo:"MG996R servo" -> plate:plant:"plate + ball"
back plate -> panel "ball position"
```

## Step 1: Wire the touch panel

| Panel pin | Board pin | What it is                           |
| --------- | --------- | ------------------------------------ |
| X+        | A0        | X sheet electrode; read to measure Y |
| Y+        | A1        | Y sheet electrode; read to measure X |
| X−        | 8         | X sheet electrode, only driven       |
| Y−        | 9         | Y sheet electrode, only driven       |

The servos are already on pins 10 and 11. A panel needs no power wires: the sketch powers each sheet in turn through its pins.

**Hint:** X+ and Y+ must be on analog pins, because the sketch reads them; X− and Y− only ever output HIGH or LOW.

## Step 2: Read the ball's position

```cpp
float readAxis(int high, int low, int sense, int other) {
  pinMode(other, INPUT);
  pinMode(sense, INPUT);
  pinMode(high, OUTPUT);
  pinMode(low, OUTPUT);
  digitalWrite(high, HIGH);
  digitalWrite(low, LOW);
  delayMicroseconds(20);
  int raw = analogRead(sense);
  if (raw < 5) return -999;
  return (raw / 1023.0 - 0.5) * SIZE_MM;
}
```

`readAxis(XP, XM, YP, YM)` gives x and `readAxis(YP, YM, XP, XM)` gives y, both in mm from the centre. The two pins of the other sheet are set as inputs, so they do not load the sense sheet.

Then work out the speed. Start from the first reading, or the first speed is huge:

```cpp
if (first) { lastX = x; lastY = y; first = false; }
vx = 0.6 * vx + 0.4 * (x - lastX) / dt;
```

**Hint:** If x and y are swapped, check which sheet is driven: X+ and X− for x, Y+ and Y− for y.

## Step 3: Tilt the plate

```cpp
tilt(servoX, KP * x + KD * vx);
tilt(servoY, KP * y + KD * vy);
```

`tilt()` limits the angle to ±20° and turns it into a pulse (1472 µs is level). The ball is right of the centre (x > 0): lift the right edge, and it rolls back. Use K_p = 0.3 (degrees per mm) and K_d = 0.06 (degrees per mm/s). The loop runs at 50 Hz; a hobby servo takes a new position every 20 ms, so it gains nothing from running faster.

Run it. The ball rolls towards the centre, slows down as it gets close, and stays within a few millimetres of it.

When you check your work, the checker runs for 10 seconds and checks that the ball ends within 25 mm of the centre.

```simulator
solution
```

**Hint:** If the ball rolls off at once, a tilt sign is wrong: x > 0 must lift the +X edge.

### Common mistakes

- **No D term.** The ball swings through the centre further each time and rolls off.
- **A sign the wrong way.** The plate tilts the ball away; it rolls off in a second.
- **The servos swapped.** The X error tilts the Y axis, every correction pushes the ball sideways, and it spirals off.
- **The first speed.** Starting with x_last = 0 makes the first speed estimate thousands of mm/s, and the plate jumps to its end stop.
- **Reading a sheet that carries the current.** The voltage then depends on the pin's own position, not the ball's.

## Step 4: Going further

- Move the target: subtract a target from x and y, and make the ball follow a circle by changing the target every loop.
- Remove the smoothing of the speed (0.6 → 0). The panel's steps make the speed noisy: hear the servos chatter.
- Add an I term for a slightly bent plate: a ball that stops a few millimetres off the centre is pushed the rest of the way.
- The servos here turn the plate's axes directly. A real rig moves the plate with push rods; the tilt is then not exactly the servo angle. Work out the relation for a 30 mm servo horn and a push rod 80 mm from the centre.

**Hint:** Print x and y at 50 Hz and plot them in the serial plotter, to see the ball spiral in.

## Quiz

```yaml
- question: To measure the ball's X position, what does the sketch do?
  options:
    - Reads X+ and X− with analogRead
    - Drives X+ HIGH and X− LOW, and reads the Y sheet on Y+
    - Drives Y+ HIGH and reads X+
  answer: 1
  explanation: The X sheet then carries a voltage gradient across it, and the Y sheet picks up the voltage where the ball presses.
- question: Why does a P term alone not hold the ball?
  options:
    - It tilts the plate too slowly
    - The tilt sets the ball's acceleration, so with only the position fed back the ball passes the centre at full speed and swings out as far
    - The touch panel is too slow
  answer: 1
  explanation: The ball is a double integrator. Without a term on the speed, nothing brakes it before it reaches the centre.
- question: How fast does a solid ball roll down a plate tilted by a small angle α?
  options:
    - g·α
    - (5/7)·g·α, because part of the pull goes into spinning the ball up
    - (2/5)·g·α
  answer: 1
  explanation: A solid ball's moment of inertia is 2/5·m·r², which leaves 5/7 of g·α for the rolling motion.
```
