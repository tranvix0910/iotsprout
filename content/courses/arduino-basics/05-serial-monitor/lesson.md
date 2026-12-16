---
title: Serial monitor
slug: 05-serial-monitor
order: 5
summary: Send text from the board to your screen, and count with a variable.
durationMinutes: 20
level: beginner
parts: []
goals:
  - Start serial communication with Serial.begin
  - Know the difference between Serial.print and Serial.println
  - Use the serial monitor to see what your sketch is doing
---

LEDs can only show on or off. To find out what is going on inside your sketch, you need the board to send you words and numbers. The **serial monitor** is a window that shows text the board sends to the computer. This lesson needs no parts at all, only the board.

## Step 1: Say hello

**Serial** communication sends data one bit after another over a wire, like Morse code. Both sides must agree on the speed, called the **baud rate**, in bits per second. 9600 is a common choice.

In `setup()`, write:

```cpp
Serial.begin(9600);
Serial.println("Hello, IoTSprout!");
```

`Serial.begin(9600)` switches the serial port on. `Serial.println` sends the text in quotes. Text in double quotes is called a **string**.

What you should see: open the serial monitor and run the simulation. It shows `Hello, IoTSprout!` once, because `setup()` runs once.

**Hint:** Nothing printed? Check that `Serial.begin(9600);` comes before the first `Serial.println`. The capital S in `Serial` matters.

## Step 2: Count

Add a variable at the top of the sketch, above `setup()`:

```cpp
int count = 0;
```

A variable made outside any `{ }` keeps its value while `loop()` repeats. Now, in `loop()`:

```cpp
Serial.print("Count: ");
Serial.println(count);
count = count + 1;
delay(1000);
```

- `Serial.print` sends text and stays on the same line.
- `Serial.println` sends text and then starts a new line (the "ln" is short for "line").
- `count = count + 1` reads the old value, adds one and stores the result.

So each second you get one line: `Count: 0`, `Count: 1`, `Count: 2` and so on.

What you should see: a new line in the serial monitor every second, with the number going up.

**Hint:** If everything ends up on one long line, like `Count: 0Count: 1`, change the second `Serial.print` to `Serial.println`. If the number never changes, you forgot `count = count + 1;`.

## Step 3: Use it to find bugs

The serial monitor is your best tool when something does not work. Printing a value shows you what the board really sees. You will use it in the next lessons to read a knob and a light sensor.

Try it: print `count * 2` instead of `count`. `*` means multiply. Then put the code back to `count` before you check your work.

**Hint:** You can print text and numbers on one line by using several `Serial.print` calls, then one `Serial.println` at the end.

## Quiz

```yaml
- question: What is the difference between Serial.print and Serial.println?
  options:
    - println also starts a new line after the text
    - print is faster
    - println only works with numbers
  answer: 0
  explanation: The "ln" stands for line. println adds a line break after the text.
- question: What does Serial.begin(9600) do?
  options:
    - Prints the number 9600
    - Waits 9600 milliseconds
    - Switches on the serial port at 9600 bits per second
  answer: 2
  explanation: Both the board and the serial monitor have to use the same speed, the baud rate.
- question: Why is "int count = 0;" written above setup() and not inside loop()?
  options:
    - Variables can only be made at the top
    - Inside loop() it would be set back to 0 every time loop() runs
    - It makes the sketch run faster
  answer: 1
  explanation: A variable made inside loop() starts fresh each time. One made outside keeps its value.
```
