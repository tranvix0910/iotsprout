---
title: Buzzer melody
slug: 08-buzzer-melody
order: 8
summary: Play notes and a short tune on a buzzer with tone().
durationMinutes: 25
level: beginner
parts: [buzzer]
goals:
  - Explain how frequency makes a sound high or low
  - Play notes with tone
  - Store a melody in an array and play it with a for loop
---

Sound is air moving back and forth. If something pushes the air back and forth 440 times a second, you hear the note A. In this lesson the Arduino pushes a small speaker, a **buzzer**, at different speeds to play a tune.

## Step 1: Wire the buzzer

A **buzzer** (here a piezo buzzer) has a thin disc inside that bends a little each time the voltage changes. Switching the voltage on and off fast makes the disc vibrate, and the vibration is the sound.

On a real board, use a **passive** buzzer. An **active** buzzer has its own circuit that always makes the same beep, so it cannot play different notes.

1. Wire the buzzer's **+ pin (pin 2)** to **pin 8**.
2. Wire the buzzer's **− pin (pin 1)** to **GND**.

What you should see: silence, for now.

**Hint:** Like an LED, the buzzer only works if current can flow back to GND. Check the − pin.

## Step 2: Play one note

**Frequency** is how many times something repeats each second, measured in **hertz** (Hz). A higher frequency makes a higher note.

`tone(pin, frequency, duration)` makes a pin switch on and off at that frequency for `duration` milliseconds. Try one note in `loop()`:

```cpp
tone(BUZZER, 440, 300);   // the note A, for 300 ms
delay(1000);
```

What you should see: a short beep every second. Try 262 (a low C) and 880 (a high A).

**Hint:** `tone()` starts the sound and returns right away; it does not wait for the note to finish. That is why you need the `delay`.

## Step 3: Play a melody

Notes have names. Add their frequencies as constants at the top:

```cpp
const int NOTE_C4 = 262;
const int NOTE_G4 = 392;
const int NOTE_A4 = 440;
```

Then store the tune in an array, like the LED pins in lesson 2:

```cpp
int melody[] = {NOTE_C4, NOTE_C4, NOTE_G4, NOTE_G4, NOTE_A4, NOTE_A4, NOTE_G4};
int notes = 7;
```

And play it in `loop()`:

```cpp
for (int i = 0; i < notes; i++) {
  tone(BUZZER, melody[i], 300);
  delay(400);
}
delay(1000);
```

Each note plays for 300 ms. The `delay(400)` waits for the note to end plus 100 ms of silence, so notes do not run into each other. After the tune, the sketch rests for one second.

What you should see: "Twinkle, Twinkle, Little Star", then a pause, then again.

When you check your work, the checker listens for seven notes, each followed by a short quiet gap, and a rest after the tune. Other note lengths and tempos pass too, as long as the gaps stay.

**Hint:** If you only hear one short note each time round, the `delay(400)` is missing: each `tone()` replaces the one before it at once, so only the last note is heard. If the notes blur together with no gaps, give `tone()` its third value, the duration.

## Quiz

```yaml
- question: What makes one note sound higher than another?
  options:
    - A higher frequency, more vibrations per second
    - A bigger resistor
    - A longer delay
  answer: 0
  explanation: Pitch is frequency. 880 Hz sounds one octave higher than 440 Hz.
- question: Why is there a delay after each tone() call?
  options:
    - tone() needs time to warm up
    - tone() returns right away, so without a delay the next note would start at once
    - The buzzer needs to cool down
  answer: 1
  explanation: tone() runs in the background. The delay gives each note time to play.
- question: "What does tone(8, 440, 300) do?"
  options:
    - Plays 300 Hz for 440 ms on pin 8
    - Plays 440 Hz for 300 ms on pin 8
    - Plays 8 Hz for 440 ms on pin 300
  answer: 1
  explanation: The order is pin, frequency in hertz, duration in milliseconds.
```
