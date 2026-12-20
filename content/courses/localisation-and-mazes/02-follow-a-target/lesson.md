---
title: "Follow a moving target"
slug: 02-follow-a-target
order: 2
summary: Two HC-SR04 sonars keep a 2WD car about 40 cm behind a target that walks away and turns.
durationMinutes: 50
level: intermediate
parts: [l298n, hc-sr04]
goals:
  - Measure distance with an HC-SR04 and explain its beam, range and timing
  - Use the difference between two sonars to find which side a target is on
  - Write a proportional controller for distance and one for direction
  - Tune the gains and explain what happens when they are too small or too large
---

A shopping cart that follows you, a camera dolly that follows an actor, a robot that walks behind a nurse: all of them hold a distance and a direction to a moving target. In this lesson the target is an orange box the size of a person's legs. It starts 48 cm ahead of the car, walks away at 0.2 m/s for 1.2 m, then curves to the left.

The car is the 2WD car with two HC-SR04 sonars on its nose, each turned 15° out to its side.

### How an HC-SR04 measures distance

A 10 µs pulse on TRIG makes the sensor send eight 40 kHz ultrasonic clicks. It then holds ECHO HIGH until the echo comes back. Sound travels about 343 m/s, there and back, so

distance (cm) = echo time (µs) / 58

The beam is a cone about 30° wide. Anything inside the cone can make the echo, the nearest first. The sensor sees from 2 cm to about 4 m; the starter sketch gives up after 25 ms (4.3 m) and returns 500.

### Two sonars find a direction

Turn the two sonars out a little, and their cones overlap straight ahead. A target straight ahead gives both the same distance. A target to the left is nearer the left sonar's axis and farther from the right one's, so the left reading is shorter. The difference `r − l` is positive when the target is on the left: that is the steering signal.

## Step 1: Wire the sonars

Power is wired. Connect the signals:

| Sonar pin   | Board pin |
| ----------- | --------- |
| sonarL TRIG | D11       |
| sonarL ECHO | D12       |
| sonarR TRIG | A0        |
| sonarR ECHO | A1        |

A0 and A1 work as ordinary digital pins. The pins 3 to 9 are the L298N's.

**Hint:** TRIG is an output of the board and ECHO an input. If a reading is always 500, its ECHO wire probably goes to the wrong pin.

## Step 2: Read both sonars

`sonarCm()` is already in the sketch. Read the left sonar, wait 10 ms, then the right one:

```cpp
long l = sonarCm(TRIG_L, ECHO_L);
delay(10);
long r = sonarCm(TRIG_R, ECHO_R);
long nearest = min(l, r);
```

The wait matters. Both sensors listen at 40 kHz. If the right sonar pings while the left one's echo is still bouncing around the room, the right one may hear the left one's echo and report a wrong distance. This is called **crosstalk**.

**Hint:** Print `l` and `r` on the serial monitor and watch them in the Sandbox tab as the walker moves.

## Step 3: Hold the distance and the direction

Two proportional controllers, one for each job:

```cpp
const int KEEP_CM = 40;

void loop() {
  long l = sonarCm(TRIG_L, ECHO_L);
  delay(10);
  long r = sonarCm(TRIG_R, ECHO_R);
  long nearest = min(l, r);
  int speed = 0, turn = 0;
  if (nearest < 150) {
    speed = constrain((nearest - KEEP_CM) * 8, -120, 200);
    turn = constrain((r - l) * 6, -90, 90);
  }
  drive(speed - turn, speed + turn);
  delay(10);
}
```

- **Distance:** the error is `nearest − 40`. 10 cm too far gives speed 80; too close gives a negative speed and the car backs off. `constrain` keeps the speed in a range the motors can do.
- **Direction:** `r − l` is positive when the target is on the left. A positive `turn` slows the left wheel and speeds up the right, so the car turns left toward it.
- **Lost:** if nothing is closer than 1.5 m the car stops instead of chasing the wall at the end of the room.

```blocks
title Two P controllers follow the target
row son:"2 sonars" -> near:"min(l, r) − 40" -> ps:"× 8" -> mix:"speed ± turn" -> car:plant:"car"
row diff:"r − l"@1 -> pt:"× 6"
edge son -> diff
edge pt -> mix "turn"
back car -> son "target echo"
note ps "speed"
```

The checker runs the car for 12 s and measures the true distance, centre to centre, from the car to the walker. From 1 s on it must stay between **35 and 85 cm** at least 95% of the time, and the car must never touch the walker. Centre to centre is the sonar reading plus about 18 cm (half the walker and the sonar's distance from the car's centre), so holding 40 cm on the sonar gives about 60 cm centre to centre.

```simulator
solution
```

**Hint:** If the car turns away from the walker in the curve, the steering sign is swapped: use `r − l`, not `l − r`.

## Step 4: Tune the gains

The numbers 8 and 6 are the **gains**. Try changing them one at a time:

- **Speed gain too small (2):** the car falls back as the walker speeds away, because a small error gives too little speed.
- **Speed gain too large (30):** the car lurches forward and brakes hard, and can bump into the walker when it stops.
- **Steering gain 0:** the car follows straight on and loses the walker in the curve.
- **Steering gain too large:** the car swings left and right, because noise in the readings (a few cm) makes big turns.

A proportional controller always leaves a small error when the target moves: to drive at 0.2 m/s the car needs a speed command of about 60, so it settles about 8 cm behind its set point. An integral term would remove that (the balance lessons build a full PID).

### Common mistakes

- **No delay between the pings.** Readings jump at random from crosstalk.
- **Set point too close.** With `KEEP_CM` at 5 the car drives right up behind the walker and the check fails.
- **No "lost" case.** The car chases the farthest wall when the walker is out of range.

**Hint:** Plot `l`, `r` and the motor inputs in the Sandbox tab's live plot to see what the controller does.

## Step 5: Going further

- Make the speed depend on how fast the distance changes, not only on the distance (a PD controller). The car then brakes earlier when it closes in.
- Use three sonars, or an IR obstacle sensor on each side, to follow a target that turns sharply.
- Real follow-me robots use a camera, a UWB radio tag or a lidar to tell their person from a wall. A sonar cannot tell what it sees.

**Hint:** For the PD controller, keep the last distance in a `static` variable and add `(nearest - last) * gain` to the speed.

## Quiz

```yaml
- question: An HC-SR04's ECHO stays HIGH for 1160 µs. How far is the object?
  options:
    - About 10 cm
    - About 20 cm
    - About 40 cm
  answer: 1
  explanation: "distance = 1160 / 58 = 20 cm. The 58 covers the trip there and back at 343 m/s."
- question: The left sonar reads 50 cm and the right one 60 cm. Where is the target?
  options:
    - To the left
    - To the right
    - Straight ahead
  answer: 0
  explanation: The left sonar is nearer, so the target is closer to its axis, on the left. r − l = 10 is positive, and the car turns left.
- question: Why does the sketch wait 10 ms between the two pings?
  options:
    - The HC-SR04 needs 10 ms to charge
    - So one sonar does not hear the other's echo (crosstalk)
    - To save power
  answer: 1
  explanation: Both sonars use 40 kHz. Waiting lets the first ping's echoes die away before the second sonar listens.
- question: The walker moves at a steady speed. Why does a proportional controller follow it a little farther back than KEEP_CM?
  options:
    - The sonar is not accurate
    - To keep moving the car needs a speed command, and P gives one only when there is an error
    - The motors are too weak
  answer: 1
  explanation: Speed is gain × error, so a constant speed needs a constant error. An integral term would remove it.
```
