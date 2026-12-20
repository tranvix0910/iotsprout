---
title: "State machines"
slug: 12-state-machines
order: 12
summary: Write a robot's behaviour as states and transitions, with timers that never block, and show each state on an LED.
durationMinutes: 45
level: beginner
parts: [resistor, led, pushbutton]
goals:
  - Describe a behaviour as states, transitions and actions
  - Write a state machine with an enum and a switch
  - Time states with millis() instead of delay()
  - Explain why a blocking delay makes a robot blind
---

A robot vacuum drives until it bumps, backs up, turns, and drives again. Written as a pile of `if`s and `delay()`s, that logic grows hard to follow and the robot ignores its sensors while it waits. A **state machine** names each thing the robot can be doing, and says exactly what makes it change.

### States, transitions, actions

- A **state** is one mode: DRIVE, BACKUP, TURN.
- A **transition** is a rule to move to another state: "in DRIVE, if the bumper is pressed, go to BACKUP".
- An **action** runs when a state is entered (set the motors, turn on an LED) or while in it.

Draw it first, as circles for states and arrows for transitions:

```blocks
title The bump-and-turn state machine
row drive:state:"DRIVE" backup:state:"BACKUP" turn:state:"TURN"
edge drive -> backup "bumper pressed"
edge backup -> turn "600 ms"
back turn -> drive "400 ms"
```

### Non-blocking timers

Instead of `delay(600)`, remember when the state started and check the time every loop:

`if (millis() - enteredAt >= BACKUP_MS) enter(TURN);`

The loop keeps running, so the robot can still read a cliff sensor or a stop button while it backs up.

## Step 1: Wire the bumper and the state LEDs

The circuit has three LEDs through 220 Ω resistors: green on D10 (DRIVE), yellow on D11 (BACKUP), red on D12 (TURN). A pushbutton from D2 to GND is the bumper; `INPUT_PULLUP` makes D2 read LOW when it is pressed.

**Hint:** The wires are already there in the start project. Check that the button really goes from D2 to GND.

## Step 2: The enum and enter()

```cpp
enum State { DRIVE, BACKUP, TURN };
State state = DRIVE;
unsigned long enteredAt = 0;

void enter(State s) {
  state = s;
  enteredAt = millis();
  digitalWrite(LED_DRIVE, s == DRIVE);
  ...
}
```

`enter()` is the only place that changes state, so the entry actions (LEDs, printing the name, and on a robot the motor speeds) always happen.

**Hint:** An `enum` gives the states names. The compiler turns them into numbers, but you never need to know which.

## Step 3: The transitions

Fill in the two timed transitions in `loop()`:

```cpp
case BACKUP:
  if (inState >= BACKUP_MS) enter(TURN);
  break;
case TURN:
  if (inState >= TURN_MS) enter(DRIVE);
  break;
```

The checker presses the bumper at 0.5 s and watches the LEDs: green, then yellow for about 600 ms, then red for about 400 ms, then green again. The Serial monitor shows `DRIVE`, `BACKUP`, `TURN`, `DRIVE`.

```simulator
solution
```

**Hint:** If the red LED stays on forever, TURN has no way out. Every state needs at least one transition, or a good reason to be final.

### Try it in the sandbox

The [robot vacuum](/playground?example=robot-vacuum) is this state machine on a real robot: bump, back up, turn by a random angle, plus a CLIFF state for the top of the stairs.

### Common mistakes

- **Using delay().** It works in this simple test (a variant proves it), but while the robot waits it cannot see a second bump or a cliff.
- **Changing state in many places.** Then entry actions get skipped. Always go through `enter()`.
- **Forgetting `break`** in a `switch`: the code falls into the next case.
- **`millis()` overflow.** `millis() - enteredAt` with unsigned longs is correct even when `millis()` wraps after 49 days; `millis() > enteredAt + T` is not.

### Exercises

1. Add a STOP state: holding the button for 2 s stops the robot until it is pressed again.
2. Make TURN last a random 300–700 ms, like a real vacuum.
3. Draw the vacuum's full state machine (DRIVE, BACKUP, TURN, CLIFF) before reading its code.

## Quiz

```yaml
- question: "Why are millis() timers better than delay() in a robot?"
  options:
    [
      "They are more accurate",
      "The loop keeps running, so sensors are still read",
      "They use less memory",
      "delay() does not work on Uno",
    ]
  answer: 1
  explanation: "delay() stops the loop; with millis() the robot keeps reacting while it waits."
- question: "Where should a state's entry actions go?"
  options:
    [
      "Spread over loop()",
      "In one enter() function that every transition calls",
      "In setup()",
      "In an interrupt",
    ]
  answer: 1
  explanation: "One function for changing state means the actions always run."
- question: "Which expression is safe when millis() overflows?"
  options:
    [
      "millis() > start + T",
      "millis() - start >= T",
      "millis() == start + T",
      "start - millis() > T",
    ]
  answer: 1
  explanation: "Unsigned subtraction wraps correctly; the addition form breaks at the wrap."
- question: "A state has no transition out. What happens?"
  options:
    [
      "The program crashes",
      "The robot stays in it for ever",
      "It goes back to the first state",
      "The compiler refuses it",
    ]
  answer: 1
  explanation: "Nothing ever calls enter() again, so the state never changes."
```
