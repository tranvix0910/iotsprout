---
title: "Behaviour cloning: a car that learns to steer by copying"
slug: 01-behaviour-cloning
order: 1
summary: Record camera pictures with the steering that went with them, fit a small linear model to them in the browser, and let the model drive the camera car round the lane loop over MQTT.
durationMinutes: 120
level: advanced
parts: [l298n]
goals:
  - Explain behaviour cloning as supervised learning from (picture, steering) pairs
  - Turn a greyscale picture into features a linear model can use
  - Fit a linear model by least squares, and say why a small penalty on the weights helps
  - Split the work between the Uno (motors) and a program outside the firmware (the model) over MQTT
  - Name the classic failure of behaviour cloning, drifting into states the teacher never showed
---

In 1989 a van called ALVINN drove itself along roads near Pittsburgh. It had no lane-finding code at all. A small neural network looked at a 30 × 32 camera picture and chose the steering, and it had learned that choice by watching a person drive. In 2016 a team at NVIDIA did the same with a modern network and drove on motorways. This method is called **behaviour cloning**: you learn a driver's behaviour by copying what it did in each situation.

This lesson builds the whole loop on the camera car from the "Lidar, maps and cameras" course. The car is the same 2WD car with a mast camera on the same lane loop. The teacher is the lane-keeping sketch you already wrote. The model is a few hundred numbers that the page fits to its driving. You will see the model drive a lap on its own.

### Who does what

An Uno cannot hold a picture, let alone a model. So the work is split three ways, all joined by MQTT:

```blocks
title Behaviour cloning: who sends what over MQTT
row cam:io:"camera (simulator)" uno:"Uno: lane keeper" car:plant:"motors"
row rec:store:"recorder (page)"@1 model:"model (page)"
edge cam -> uno "camera/cam1"
edge uno -> car "wheel duty"
edge cam -> rec "camera/cam1/frame"
edge uno -> rec "drive/turn"
edge rec -> model "train"
back model -> uno "drive/cmd"
```

The simulator's camera publishes each 32 × 24 frame twice: in small chunks on `camera/cam1` for the Uno, and whole on `camera/cam1/frame` for programs outside the car. The car publishes every steering number it uses on `drive/turn`. The page pairs each steering number with the last whole frame, which gives one training example. Later the page runs the model on each new frame and publishes the result on `drive/cmd`, and the Uno turns it into wheel speeds.

This is how real robots with small controllers use learned models: a bigger computer (a Raspberry Pi, a laptop, a server) runs the model and sends commands, and the microcontroller does the motors and the safety.

## Step 1: Run the teacher and share its steering

Open the starter from the **Behaviour cloning** robot page, or from this lesson. The circuit is the 2WD car: the L298N on ENA D9, IN1 D8, IN2 D7, IN3 D5, IN4 D4, ENB D3. The sketch is the lane keeper from the camera lesson with two additions.

The first addition is in `steer()`. After it computes `turn`, it shares it:

```cpp
char buf[8];
itoa(turn, buf, 10);
mqtt.publish("drive/turn", buf);
```

`itoa` writes the integer as text ("−21", "8"), which is what the recorder reads. Ten frames a second means ten training examples a second, so a 30 s lap gives about 300.

Run the sketch in the **Sandbox** tab. The car drives round the lane as before. In the Serial Monitor you see the lane error every second.

**Hint:** If the recorder later says "Record some driving first", check that `drive/turn` messages appear in the Network panel while the car runs. No messages means the publish is missing or `mqtt.loop()` is not called often enough.

## Step 2: Record pictures and steering

In the Sandbox's side panel, the **Behaviour cloning** panel has three controls. Tick **Record pictures and steering** while the car is running. The sample counter climbs by about ten a second. Let the car drive at least one full lap (about 25 s), so the recording has both straights and all four curves, then untick it.

What gets stored is a list of pairs:

- **x**: the whole 32 × 24 picture, 768 numbers from 0 to 255;
- **y**: the steering number the teacher used for that picture, about −60 to +60.

This is **supervised learning**. Every example comes with the right answer, and the model's job is to reproduce the answer from the picture.

**Hint:** Record only good driving. A model copies everything, including mistakes. If the car hit something while you were recording, press **Clear** and record again.

## Step 3: Hand the wheel over

The second addition makes the car obey a steering command from outside. The sketch subscribes to `drive/cmd`:

```cpp
mqtt.subscribe("drive/cmd");
```

and `onMessage` sends that topic to `command()`:

```cpp
void command(const uint8_t* payload, unsigned int length) {
  char buf[8];
  unsigned int n = min(length, sizeof buf - 1);
  memcpy(buf, payload, n);
  buf[n] = 0;
  int turn = constrain(atoi(buf), -120, 120);
  drive(BASE + turn, BASE - turn);
  following = true;
  lastCmd = millis();
  itoa(turn, buf, 10);
  mqtt.publish("drive/turn", buf);
}
```

Read it line by line. The payload is not zero-terminated, so it is copied into a small buffer that is. `atoi` reads the number. `constrain` keeps a wild command from saturating the motors. Once the first command arrives, `following` is true, and `steer()` stops driving the car itself. The command is echoed on `drive/turn`, so anything recording sees what the car actually did.

In the start project the subscription is missing. Add it in `setup()` after `camera/cam1`.

One more safety line in `loop()`: if commands stop for more than 500 ms, the car stops. A model that crashes or a dropped network link must not leave the car driving blind. Real robots call this a **watchdog** or **dead-man's switch**.

**Hint:** The check sends one command, "117", near the end of the run and expects to see it echoed on `drive/turn`. If that check fails, look at the topic name in `strcmp` and in `subscribe`: both must be exactly `drive/cmd`.

## Step 4: Train the model

Press **Train model**. It takes well under a second. Here is what it does.

**Features.** A raw picture has 768 pixels, but the floor rows 15 to 22 are where the lane lines are, the same rows the lane keeper uses. Each of those 8 × 32 = 256 pixels becomes 1 if it is brighter than 128 (a line) and 0 if not (asphalt). So each picture becomes a vector **x** of 256 zeros and ones.

**The model.** The steering is a weighted sum of those pixels plus a constant:

steering = w₁x₁ + w₂x₂ + … + w₂₅₆x₂₅₆ + b

Each weight says how much a line in that pixel pushes the steering left or right. A line on the right side of the picture, where the right lane line belongs when the car is centred, should push little. A line pixel near the middle should push hard away from it.

**Least squares.** Training chooses the weights that make the model's steering closest to the teacher's on every recorded example: it minimises

E = Σ (w·x − steering)² + λ |w|²

The first term is the squared error. The second, with λ = 1, is a small **penalty on large weights** (ridge regression). Without it, 256 weights fit to a few hundred examples can memorise noise: pixels that were never lit in training get any weight at all. The penalty keeps those weights near zero. Setting the derivative of E to zero gives the **normal equations**,

(XᵀX + λI) w = Xᵀy

a 256 × 256 linear system that the page solves exactly with a Cholesky factorisation. No gradient descent and no learning rate are needed. The status line shows how many samples and weights the model has.

**Hint:** "Record some driving first" means no samples were recorded. Run the car, tick Record, and wait for the counter to pass 200.

## Step 5: Let the model drive, and where copying fails

Press **Reset** and **Run**, then tick **Model drives**. For every new frame the page computes the model's steering and publishes it on `drive/cmd`. The first command hands the wheel over, and from then on the car is steered by the model. Watch it go round the lap. The Serial Monitor shows "following drive/cmd".

**Common mistakes:**

- **No echo on `drive/turn`.** The car obeys but does not report. If you record again while the model drives, the pictures get paired with stale steering and the second model is worse.
- **Not sharing the teacher's steering.** There is nothing to record and nothing to train on.
- **Recording one direction only.** The lane loop turns left every time. A model trained on it has never seen a right curve and has no idea what to do in one.
- **The wrong sign.** Flip every weight and the model steers away from the lane centre. It leaves the lane within a second, just like a P controller with the wrong sign.

**Why cloning drifts.** The teacher drives near the centre, so almost every recorded picture shows the car near the centre. When the model makes a small mistake, the car ends up slightly off-centre, in a picture the teacher rarely showed. Its next guess is a little worse, and the errors add up. This is called **compounding error** or **covariate shift**. NVIDIA's fix was to add side cameras that show off-centre views labelled with a corrective steering. The DAgger algorithm's fix is to let the model drive, ask the teacher what it would have done in each picture, and add those pairs to the training set.

**Exercises:**

- Record half a lap and train. Does the model still get round? Which part of the lap does it fail in?
- Change the threshold idea: what would the model learn if the features were the raw 0–255 pixels instead of 0 and 1?
- Implement a DAgger round by hand: let the model drive while the lane keeper still computes (but does not use) its steering, and record those pairs.

**Going further:** a linear model can only learn steering that is a weighted sum of pixels. A small neural network with one hidden layer can learn curves and line patterns, at the price of training by gradient descent. The same pipeline, with the same topics, works for it unchanged: only the program outside the firmware changes.

**Hint:** If the model weaves, record a longer, steadier lap. Fewer, noisier examples give noisier weights.

## Quiz

```yaml
- question: What does the model learn from?
  options:
    - The lane-keeping sketch's source code
    - Pairs of a camera picture and the steering the teacher used for it
    - The positions of the lane lines in the world file
  answer: 1
  explanation: Behaviour cloning is supervised learning. Each example is an input (the picture) with the answer the teacher gave (the steering).
- question: Why does the model run in the page and not on the Uno?
  options:
    - The Uno is too slow to drive motors
    - An Uno has 2 KB of RAM and cannot hold a picture or 257 floating-point weights; a bigger computer runs the model and sends commands over MQTT
    - MQTT only works in the browser
  answer: 1
  explanation: Splitting the work keeps the motors and the safety on the microcontroller and the heavy computation on a bigger computer, as on real robots.
- question: What does the λ|w|² term in the training error do?
  options:
    - Makes the model drive faster
    - Keeps weights small, so pixels that were rarely lit in training cannot get wild weights
    - Removes the bias term
  answer: 1
  explanation: It is ridge regression. It also makes the normal equations solvable even when some pixels never change.
- question: Why does the car stop if no drive/cmd arrives for 500 ms?
  options:
    - To save the battery
    - So a crashed model or a lost network link cannot leave the car driving blind
    - Because MQTT messages expire
  answer: 1
  explanation: It is a watchdog. Anything that commands a moving robot from outside needs one.
- question: What is the classic failure of behaviour cloning?
  options:
    - The model trains too slowly
    - Small mistakes take the car into situations the teacher never showed, and the errors compound
    - The camera stops working
  answer: 1
  explanation: The training data only covers the teacher's own path. DAgger and side cameras add examples of how to recover.
```
