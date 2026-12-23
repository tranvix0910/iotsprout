---
title: "Safety first"
slug: 01-safety-first
order: 1
summary: Before a robot runs on your desk, give it an arming switch, a failsafe that stops it when the control link goes quiet, and a soft start.
durationMinutes: 45
level: beginner
parts: [resistor, led, slide-switch, pushbutton]
goals:
  - Explain why a real robot needs an arming switch and a failsafe
  - Write a heartbeat failsafe with millis()
  - Ramp the motor up slowly but stop it at once
  - Plan a safe first power-up
---

In the sandbox a robot that drives off the table is a reset button away. On your desk it falls, a drone prop cuts fingers, and a stalled motor can overheat a battery. The code in this lesson goes into every real robot before anything else.

### Rules for a first power-up

1. **Props off, wheels off the ground.** Test drones without props and cars on a block.
2. **A physical way to cut power** within reach: a switch in the battery lead, or unplug.
3. **Arming.** Motors stay off until a deliberate action (a switch, a stick pattern on the transmitter), never just because the board powered up.
4. **Failsafe.** If the controller stops hearing from the pilot or the planner, it stops the motors (a drone lands or cuts motors, depending on its design).
5. **Soft start.** Ramp the PWM instead of jumping from 0 to full; a jump can lift the front of a car, strip a gear or brown out the board.
6. **Stop must never wait.** Ramping down is for comfort, not for safety. A stop command cuts the motors at once.

### The circuit

- A **slide switch** from D2 to GND is the arming switch.
- A **pushbutton** on D3 stands for the heartbeat: on a real robot it would be the RC receiver's signal or a message from the companion computer.
- The motor is the blue LED on D9 through 220 Ω: its brightness is the PWM.

The motors only run while every safety condition holds:

```blocks
title Arming and failsafe
row off:state:"disarmed (motors off)" -> armed:state:"armed: soft start" -> run:state:"running"
back run -> off "switch off or no signal: stop now"
```

## Step 1: Motors off first

In `setup()`, `analogWrite(MOTOR, 0)` comes right after `pinMode`, before anything that might take time. A pin is an input with no output after reset, so a motor driver's input floats until the sketch sets it.

**Hint:** On a real driver, add a pull-down resistor (10 kΩ) on each PWM and enable input, so the motor is off even before the sketch runs.

## Step 2: Arming

`armed` is true only while D2 reads LOW: the switch to GND. With the switch off, the target PWM is 0 whatever else happens. The built-in LED on D13 shows the armed state.

**Hint:** Some flight controllers also refuse to arm unless the throttle is at zero. Add that check if your robot has a throttle.

## Step 3: The failsafe

Each change of the heartbeat line counts as a sign of life. Fill in:

```cpp
bool alive = seenBeat && millis() - lastBeat < FAILSAFE_MS;
```

The checker arms the robot at 0.1 s and toggles the heartbeat from 0.2 s to 1.0 s. The motor waits until the first heartbeat, ramps up, runs, then 300 ms after the last heartbeat it stops and the sketch prints `failsafe: no heartbeat`.

`seenBeat` matters: without it, `millis() - 0` is under 300 ms for the first 300 ms after power-up, and the motor would start before the controller had said anything.

**Hint:** Pick the failsafe time from how fast your robot can get into trouble. 300 ms suits a small car; RC planes often use about 1 s, and some systems hold the last command briefly before cutting.

## Step 4: Soft start, instant stop

```cpp
if (want == 0) pwm = 0;
else if (pwm < want) pwm = min(want, pwm + RAMP_PER_MS);
```

The motor ramps from 0 to 200 over 200 ms, but cuts to 0 in one loop. The checker tests that the motor is off within 50 ms of the failsafe.

```simulator
solution
```

**Hint:** If you want a gentle stop for normal driving, put it in the planner ("slow down before the target"), never in the failsafe path.

### Common mistakes

- **Motors that start at power-up** because the code assumes it is the only thing that can turn them on.
- **A failsafe based on the last command only.** If the link dies while the command was "full speed", the robot runs away. Use a timeout.
- **Ramping down in the failsafe.**
- **Testing with props on.**

### Exercises

1. Add a "kill" button that stops the motor and disarms until the switch is cycled off and on.
2. Make the robot refuse to arm unless the heartbeat has been present for 1 s.
3. On the RC car example, find where its PPM receiver code could feed the failsafe.

## Quiz

```yaml
- question: "What should a robot do when its control link goes quiet?"
  options: ["Keep the last command", "Stop the motors (failsafe)", "Speed up", "Reset the board"]
  answer: 1
  explanation: "A failsafe stops the motors, or lands a drone, after a timeout with no signal."
- question: "Why ramp the PWM up?"
  options:
    [
      "To save code",
      "To avoid jerks, stripped gears and brownouts",
      "Because PWM must start at 0",
      "It is required by the Arduino",
    ]
  answer: 1
  explanation: "A jump to full power pulls a big current and shocks the mechanics."
- question: "How fast should a stop command act?"
  options: ["After a ramp", "At once", "After 1 s", "When the battery is low"]
  answer: 1
  explanation: "Stopping must never wait; ramp-downs belong in normal driving logic."
- question: "What is the safest way to first test a drone's motors?"
  options: ["Hold it in your hand", "With the props removed", "On full throttle", "Outdoors only"]
  answer: 1
  explanation: "Without props, a mistake in the code cannot injure anyone."
```
