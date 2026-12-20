---
title: "Wall following"
slug: 07-wall-following
order: 7
summary: A side sonar and a PD controller keep the car 15 cm from a wall, and a front sonar makes it turn the corner.
durationMinutes: 50
level: intermediate
parts: [l298n, hc-sr04]
goals:
  - Hold a distance from a wall with a PD controller on a range sensor
  - Combine two sensors with priorities (corner ahead beats wall beside)
  - Clamp a sensor reading to keep one bad value from upsetting the controller
  - Explain how wall following lets a robot find its way through a maze
---

A robot that keeps a wall on its right and follows it will, sooner or later, get out of any maze whose walls are all connected: the **right-hand rule**. Robot vacuums use wall following to clean along skirting boards. In this lesson the car follows a wall at 15 cm along a corridor, turns the corner, and drives on to the finish.

The car has two HC-SR04 sensors: `side1` on the right side looking right (TRIG 11, ECHO 12) and `front1` looking ahead (TRIG 10, ECHO 2).

### The control loop

This is the same PD controller as the line follower, with a different error:

error = measured distance − 15 cm.

Positive error means the car is too far from the wall (on its right), so it must steer right: speed up the left wheel. Negative error means too close: steer left.

turn = K_P × e + K_D × (e − e_previous), left = BASE + turn, right = BASE − turn.

```blocks
title Wall-following PD loop
row t:io:"target 15 cm" -> s:sum -> pd:"PD" -> mix:"BASE ± turn" -> car:plant:"car"
sign t -> s -
back car -> s + "side sonar"
note s "error"
```

The D term matters more here than on the line. The side sensor only sees the distance, not the car's angle. A car angled toward the wall shows a shrinking distance, and D steers away before it gets too close.

### Two sensors, one decision

When the front sonar sees a wall closer than 22 cm, the corridor turns. That beats everything else: turn left on the spot until the way ahead is clear, then go back to following the side wall. Giving one sensor priority over another is the simplest way to combine them.

```blocks
title Front sonar has priority
row follow:state:"FOLLOW WALL" turn:state:"TURN LEFT"
edge follow -> turn "front < 22 cm"
back turn -> follow "way ahead clear"
```

## Step 1: Read both sonars

The sketch already has `distanceCm(trig, echo)`, which takes the two pins as arguments so one function serves both sensors, and sets up the pins in `setup()`. In `loop()` read the front one first:

```cpp
long front = distanceCm(FRONT_TRIG, FRONT_ECHO);
```

**Hint:** Print both readings with `Serial` at first and drive the car with `drive(0, 0)`: in the sandbox, the side sensor should read about 12 cm at the start.

## Step 2: Follow the wall

```cpp
const float KP = 9, KD = 40;
float lastError = 0;
...
long side = min(distanceCm(SIDE_TRIG, SIDE_ECHO), 40L);
float error = side - TARGET;
float turn = KP * error + KD * (error - lastError);
lastError = error;
drive(BASE + turn, BASE - turn);
delay(30);
```

`min(..., 40L)` **clamps** the reading. Past the end of the wall the sensor sees nothing and reads 500 cm; an error of 485 would make the car spin. Clamping to 40 limits the error to 25. (`40L` is a `long` constant, the same type as the reading.)

At the start the car is 12 cm from the wall: error −3, turn −27, wheels 123 and 177, a gentle left turn away from the wall.

**Hint:** If the car swings into the wall, check the sign: too far must speed up the **left** wheel to turn right toward the wall.

## Step 3: Turn the corner

Before following the wall, handle a wall ahead:

```cpp
if (front < 22) {
  drive(-140, 140);  // turn left on the spot
  delay(40);
  return;
}
```

The short `delay(40)` turns a little at a time and then measures again, so the car stops turning as soon as the way is clear.

When you check your work, the checker runs the car for 8 seconds. Its path must stay within 4 cm of the reference path (15 cm from the wall) on average, it must reach the corner and then the finish, and it must never touch a wall.

```simulator
solution
```

**Hint:** If the car turns too early or too late at the corner, change the 22 cm threshold. It must be larger than the car's distance from its centre to its nose plus a little room.

### Common mistakes

- **The error's sign flipped.** The car steers toward the wall when it is too close and hits it.
- **No front sensor check.** The car follows the wall into the corner and stays there, pressed against it.
- **No clamp.** At the end of a wall the reading jumps to 500 cm and the car spins in circles.
- **Loop too slow.** Long delays give the car time to drift far between decisions.

## Step 4: Going further

- **Left-hand wall.** In the Robot tab, move the side sensor to the car's left side, then flip the error's sign and turn right at corners.
- **Escape a maze.** In the World tab, choose the maze from **Start from a sample world**. The right-hand rule gets you out, if you also handle openings where the side wall disappears (turn right into them).
- **Use a ToF sensor.** A VL53L0X laser sensor has a narrower beam than the HC-SR04 and sees thin chair legs. Swap one in and compare.

**Hint:** Print the side distance with `Serial.println` and open the serial plotter to watch it settle at 15 cm.

## Quiz

```yaml
- question: The side sensor reads 20 cm and the target is 15 cm. Which way must the car steer?
  options:
    - Right, toward the wall
    - Left, away from the wall
    - Straight on
  answer: 0
  explanation: "The error is +5: too far from the wall on the right, so steer right toward it."
- question: Why does the sketch clamp the side reading with min(..., 40)?
  options:
    - The HC-SR04 cannot measure further than 40 cm
    - When the wall ends the reading jumps to 500 cm, and the huge error would make the car spin
    - To make the car faster
  answer: 1
  explanation: Clamping limits the error to a size the controller can handle, so one missing wall does not throw the car off.
- question: Why is the front check before the wall-following code?
  options:
    - Because a wall ahead must win over the side wall, or the car drives into the corner
    - Because the Arduino reads pins in order
    - It does not matter where it is
  answer: 0
  explanation: Checking it first and returning early gives it priority.
- question: What is the right-hand rule?
  options:
    - Keep a wall on your right and follow it; you get out of any maze whose walls are connected
    - Always turn right at a junction
    - Drive on the right side of the road
  answer: 0
  explanation: Following one wall traces the whole connected wall, which leads past the exit.
```
