---
title: "Tuning on real hardware"
slug: 03-tuning-on-real-hardware
order: 3
summary: Tune a controller on a real robot with step tests, CSV logs you can plot, and gains you change over Serial without reflashing.
durationMinutes: 50
level: intermediate
parts: []
goals:
  - Run a repeatable step test and log it
  - Write logs as CSV for a spreadsheet or plotter
  - Change gains over Serial at run time
  - Explain why gains from the sandbox are a starting point, not the answer
---

Gains that work in the sandbox are a good start, but the real robot differs: motors from the same batch vary by 10%, gearboxes have backlash, the battery sags, the floor is not the sandbox's floor. You tune again on the real robot. This lesson shows a workflow that makes that quick and safe.

### The workflow

1. **A step test**: start from rest, command one set point, record the response for a fixed time. Always the same test, so results compare.
2. **Log as CSV**: one header line, then `time,setpoint,measured` lines. Paste into a spreadsheet, or use the Arduino IDE's Serial Plotter.
3. **Change gains without reflashing**: a tiny command parser over Serial (`kp 3`). Flashing takes 20 s and resets the robot; a command takes one.
4. **Write down every run**: the gains and the result. Tuning by memory goes in circles.

```blocks
title The tuning loop
row st:"step test 2 s" -> log:"CSV log" -> res:"read result" -> rec:"write down run" -> g:"kp 3 over Serial"
back g -> st "rerun"
```

### Why the sandbox helps

The sandbox's motor, battery and friction models are close enough that its gains are in the right range. On the real robot you usually only need to scale them, not start from zero. And you can try a dangerous gain in the sandbox first.

## Step 1: The step test

`stepTest()` runs 2 s from rest to 100 rpm, logging every 100 ms. It prints a comment line with the gains (`# kp=1.00 ki=0.00`), then the CSV header and data.

**Hint:** Lines starting with `#` are ignored by most plotting tools, so you can keep notes in the log.

## Step 2: Log and read the result

The end of each test prints `result: settled` or `result: steady error …`. With kp = 1 and no ki the error is 48 rpm.

**Hint:** Copy the Serial monitor's output into a file named after the gains. Next week you will want to compare.

## Step 3: Tune

Add a second step test with your tuned gains:

```cpp
kp = 3.0;
ki = 6.0;
stepTest();
```

It settles with no steady error. On the real robot, `loop()` reads commands like `kp 3` from the Serial Monitor and reruns the test at once.

```simulator
solution
```

**Hint:** On a real wheel, run step tests with the robot on a block first, then on the floor. The load changes the gains you need.

### Common mistakes

- **Different tests each time** (another set point, another start), so results do not compare.
- **Logging too often.** Printing every loop at 9600 baud slows the loop and changes the controller. Use 115200 baud and log every few loops.
- **Error with the wrong sign.** The controller pushes the motor the wrong way; it stops or runs away.
- **Tuning on a nearly flat battery.** Gains tuned at 6.8 V fail on a full pack.

### Exercises

1. Add `sp 150` to change the set point over Serial.
2. Print the overshoot and settling time at the end of each test, like the PID lesson.
3. Run the step test at three battery voltages (change the plant's gain) and find gains that work for all three.

## Quiz

```yaml
- question: "Why use a fixed step test when tuning?"
  options:
    [
      "It is faster",
      "So every run can be compared with the others",
      "The robot needs it",
      "To save battery",
    ]
  answer: 1
  explanation: "The same test each time means differences come from the gains, not the test."
- question: "Why change gains over Serial instead of reflashing?"
  options:
    [
      "Reflashing is not possible",
      "It is much faster and keeps the robot's state",
      "It uses less memory",
      "It is safer for the motors",
    ]
  answer: 1
  explanation: "A command takes a second; flashing takes many and resets the robot."
- question: "Are gains from the sandbox final?"
  options:
    [
      "Yes",
      "No, they are a good starting point; tune again on the real robot",
      "Only for drones",
      "Only for cars",
    ]
  answer: 1
  explanation: "Real parts vary; the sandbox gets you close."
- question: "A CSV log line looks like…"
  options: ["t=100 rpm=50", "100,100,50.3", "{t:100}", "100 100 50.3 ok"]
  answer: 1
  explanation: "Comma-separated values, matching the header line."
```
