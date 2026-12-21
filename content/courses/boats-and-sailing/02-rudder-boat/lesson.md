---
title: "Rudder boat: steering with a foil"
slug: 02-rudder-boat
order: 2
summary: A monohull with one thruster and a rudder on a servo turns round a buoy. Learn how a rudder makes a side force from the water flowing past it, why it does nothing when the boat is still, and why Servo.h and PWM on D9 do not mix.
durationMinutes: 60
level: intermediate
parts: [l298n, servo]
goals:
  - Explain how a rudder makes lift, and why its force grows with the square of the speed
  - Explain why a rudder stalls at large angles and why a boat cannot steer when it is not moving
  - Drive a rudder servo with Servo.h and a thruster from an L298N on the same Uno
  - Know which Uno timers Servo.h takes away from analogWrite
---

Most boats have one propeller and steer with a **rudder**: a small blade behind the hull that swings left and right. Your boat is a 500 mm monohull with one mini thruster under the stern and a 40 × 60 mm rudder blade turned by an SG90 servo. Open the **Sandbox**: the boat starts at the west end of the pool. The orange buoy is ahead and to the left. Your job is to swing round it.

### A rudder is a wing in the water

Hold your hand out of a car window, flat, and tilt the front edge up a little. The air pushes your hand up hard, and the push grows quickly with speed. The same happens to a rudder in the water flowing past it. The angle between the blade and the flow is the **angle of attack** α, and the side force it makes is called **lift** (even though it points sideways here):

L = ½ · ρ · v² · A · C_L, C_L ≈ a · α

For a thin blade, wing theory gives the lift slope a = 2π · AR / (AR + 2), with AR the **aspect ratio** (span² / area). The rudder is 60 mm deep and 40 mm long. Its top touches the hull, which acts like a mirror and doubles its effective aspect ratio to 3, so a ≈ 3.8 per radian. At 1.5 m/s and 10° (0.17 rad):

L = ½ · 997 · 1.5² · 0.0024 · (3.8 · 0.17) ≈ 1.7 N

That force acts 25 cm behind the boat's centre, so it turns the boat. Three things follow from the formula:

- **No speed, no steering.** The force goes with v². A boat that is not moving cannot steer, however far you turn the rudder. Run the solution in the sandbox and look at how the boat does nothing in the first moment, before it has speed.
- **Twice the speed, four times the force.** A fast boat needs only small rudder angles.
- **Too much angle stalls.** Above about 20° the water cannot follow the back of the blade, it breaks away in swirls, and lift stops growing while drag jumps. The rudder then acts as a brake. So the servo limits the blade to ±35°, and you will use 30°.

### Which way does it turn?

The rudder pushes the **stern** sideways. Turn the rudder's trailing edge to the left (port), and the water pushes the stern to the right, so the bow swings left. On this boat, `rudder.write(90)` is straight, less than 90 turns the boat left and more turns it right.

The rudder only steers while water flows past it:

```blocks
title Rudder steering
row want:io:"wanted heading" -> s:sum -> p:"P controller" -> srv:"rudder servo ±20°" -> lift:"L = ½ρv²A·C_L" -> boat:plant:"boat"
row thr:"thruster → speed v"@4
edge thr -> lift
back boat -> s "compass heading"
```

## Step 1: Wire the rudder and the thruster

| Part pin       | Board pin | What it is                   |
| -------------- | --------- | ---------------------------- |
| rudder PWM     | D10       | servo signal                 |
| rudder V+, GND | 5V, GND   | servo power                  |
| l298n ENB      | D3        | thruster speed (PWM, Timer2) |
| l298n IN3, IN4 | D5, D4    | thruster direction           |

The thruster is on the L298N's **channel B**. That is on purpose: see the box below.

**Hint:** The servo has three wires: signal (orange), power (red), ground (brown or black).

### Servo.h and analogWrite share timers

The Uno makes PWM with three hardware timers. Timer0 drives D5 and D6 (and `millis()`), Timer1 drives D9 and D10, Timer2 drives D3 and D11. The **Servo** library takes over **Timer1** to make its 50 Hz pulses, and once a servo is attached `analogWrite()` on D9 and D10 no longer makes PWM. Channel A's enable pin is D9, so a thruster on channel A would not run. Channel B's enable is D3 on Timer2, which is free.

## Step 2: Read the starter code

The starter attaches the rudder and centres it:

```cpp
#include <Servo.h>
Servo rudder;
const int STRAIGHT = 90;  // degrees; less turns the boat left, more turns it right

void setup() {
  driverPins();
  rudder.attach(10);
  rudder.write(STRAIGHT);
}
```

`drive(left, right)` from the previous lesson still works: the thruster is the `right` argument (channel B), so `drive(0, 200)` runs it ahead.

**Hint:** A real rudder servo is rarely exactly straight at 90; trim `STRAIGHT` until the boat goes straight with the rudder centred.

## Step 3: Turn round the buoy

```cpp
void setup() {
  driverPins();
  rudder.attach(10);
  rudder.write(STRAIGHT);
  drive(0, 200);                // the thruster is on channel B
  delay(900);                   // build up speed: the rudder needs water flowing past
  rudder.write(STRAIGHT - 30);  // hard to port: the stern swings right, the bow left
  delay(1500);
  rudder.write(STRAIGHT);
  drive(0, 0);                  // stop: the boat coasts on round the buoy
}
```

First the boat goes straight for 0.9 s to build up speed, then the rudder goes over 30° and the boat swings left in an arc of about 1 m radius, past the buoy. Then the rudder comes back and the thruster stops; the boat coasts to a stop before the north wall.

The checker runs 6 s: the boat must stay afloat and upright, pass through the buoy's circle, and touch no wall.

```simulator
solution
```

**Hint:** If the boat turns right, the sign is the wrong way round: use `STRAIGHT - 30`, not `STRAIGHT + 30`. If it runs into the wall, stop the thruster sooner.

### Common mistakes

- **Steering before moving.** Putting the rudder over at once and then starting the thruster gives a wider turn: the rudder does nothing until the boat has speed.
- **Rudder the wrong way.** Remember that the rudder moves the stern. Trailing edge left, bow left.
- **Too much rudder.** Past the stall angle more rudder only slows the boat. Real helmsmen rarely use more than 30°.
- **Thruster on D9 or D10 with a servo attached.** Servo.h has taken Timer1: the thruster gets no PWM.

## Step 4: Exercises and going further

- **Exercise:** Make the boat do a full circle. How does the circle's size change if you slow the thruster? (Hint: both the rudder force and the force needed to turn grow with v², so the circle stays nearly the same size.)
- **Exercise:** Turn right round an imaginary buoy at (0.6, 1.0), the mirror image of the real one.
- **Exercise:** Use 15° instead of 30°. Is the circle twice as big?
- **Going further:** Ships have a **pivot point** about a third of the way back from the bow: when they turn, the bow swings in and the stern swings out. Watch the trail overlay in the sandbox during the turn.
- **Going further:** A boat going astern steers the other way round and badly, because its rudder is now at the front of the flow.

**Hint:** Turn on the trail overlay in the sandbox to compare the circles.

## Quiz

```yaml
- question: A boat drifts with its engine off and no current. What happens when you turn the rudder?
  options:
    - The boat turns slowly
    - Nothing, because no water flows past the rudder
    - The boat turns quickly
  answer: 1
  explanation: The rudder's force is ½·ρ·v²·A·C_L. With no flow past it, v is zero and so is the force.
- question: The boat doubles its speed. How does the rudder's side force change for the same angle?
  options:
    - It doubles
    - It is four times as large
    - It stays the same
  answer: 1
  explanation: The force goes with the square of the speed.
- question: Why is the rudder limited to about 35° and not 90°?
  options:
    - The servo cannot turn further
    - Past about 20° the flow breaks away (stall) and more angle only adds drag
    - The rudder would hit the propeller
  answer: 1
  explanation: A foil makes most side force just before it stalls. Beyond that it acts as a brake.
- question: "On an Uno, after `rudder.attach(10)`, which pin can still drive the thruster's speed with analogWrite?"
  options:
    - D9
    - D10
    - D3
  answer: 2
  explanation: Servo.h takes Timer1, which makes the PWM on D9 and D10. D3 is on Timer2.
```
