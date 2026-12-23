---
title: "Camera lane keeping"
slug: 02-camera-lane-keeping
order: 2
summary: A small camera on a mast sees the floor ahead as a 32 × 24 greyscale picture. Find the two white lane lines in it, steer toward the middle between them and keep going when one line leaves the picture in a curve.
durationMinutes: 90
level: advanced
parts: [l298n]
goals:
  - Explain how a camera's pixel rows map to distances on the floor ahead
  - Threshold a greyscale row and find lane lines in it
  - Turn a lane-centre error in pixels into a steering command
  - Keep following a lane when only one line is visible
  - Explain why the pictures travel over MQTT and not over a wire to the Uno
---

The first self-driving cars in races and in research labs kept to their lane with a camera and a few lines of image processing. Long before neural networks, the method was: find the lane markings in the picture, work out where the middle of the lane is, and steer toward it. This lesson builds that method on an Uno.

The robot in the **Sandbox** tab is the 2WD car with a camera on a 12 cm mast at the nose, tilted 30° down, with a wide 90° × 60° lens. The world is a closed lane loop on dark asphalt with two white lines 30 cm apart. The car starts in the middle of the bottom straight, heading east. It has to drive more than one lap (6 m) and stay within a few centimetres of the lane centre all the way.

### How the picture reaches the Uno

An Uno has 2 KB of RAM and no camera bus. Real camera modules (an OV7670, an ESP32-CAM) need a fast parallel interface and tens of kilobytes for one frame. So in this simulator the camera is a sensor of the **world**: ten times a second it takes a 32 × 24 greyscale picture by casting one ray per pixel from the lens into the scene. Each pixel is 0 (black) to 255 (white). The asphalt is about 60, the lines about 245.

The picture then travels the way it would from a camera board to a robot over Wi-Fi: on **MQTT**. The topic `camera/cam1` carries each frame as 8 messages of 3 rows each (byte 0 the first row's number, byte 1 the frame number, then 3 × 32 pixels), small enough for the IoTSproutMQTT library's 128-byte buffer. The sketch never holds a whole picture: it reads the rows it needs as they arrive. A second topic, `camera/cam1/frame`, carries the whole frame in one message for programs outside the car (the next course uses it to train a model).

### Which rows look where

Row 0 is the top of the picture and looks toward the horizon. Row 23 is the bottom and looks at the floor just in front of the bumper. With the camera 12 cm up, tilted 30° down, with a 60° vertical view, the bottom row sees the floor about 7 cm ahead of the lens, and the rows above it look further and further away. The sketch uses rows 15 to 22, which look at the floor 15 to 30 cm ahead. That is far enough to see a curve coming and near enough that the lines are several pixels apart and sharp.

Here is the whole control loop. The error is the lane centre minus the picture's middle column, and the steering is KP times that error:

```blocks
title Camera lane keeping over MQTT
row cam:io:"camera (simulator)" rows:"rows 15–22" -> centre:"lane centre per row" -> err:sum -> kp:"KP = 7" -> drv:"drive(BASE ± turn)" -> car:plant:"car"
row mid:io:"middle column 15.5"@3
edge cam -> rows "camera/cam1"
edge mid -> err -
back car -> cam "new view"
```

## Step 1: Check the wiring and the subscription

The L298N is wired as in every 2WD car: ENA on D9, IN1 D8, IN2 D7, IN3 D5, IN4 D4, ENB D3. There is no camera on the circuit: its pictures come in over the network module.

In `setup()` the sketch connects to the broker, registers `onMessage` and subscribes to `camera/cam1`:

```cpp
mqtt.begin();
while (!mqtt.connected()) delay(10);
mqtt.onMessage(onMessage);
mqtt.subscribe("camera/cam1");
```

**Hint:** Call `mqtt.loop()` often in `loop()`. A frame is 8 messages every 100 ms, and messages that arrive while the sketch is busy wait in a small inbox that drops the newest when full.

## Step 2: Find the lines in one row

`row(r, px)` looks at one row of 32 pixels. Anything brighter than `WHITE = 128` is a line: halfway between the asphalt and the paint, so noise or a slightly darker line still lands on the right side. This is **thresholding**, the simplest image segmentation there is.

The left line is the rightmost bright pixel in the left half of the row; the right line the leftmost bright pixel in the right half. Each is the line's **inner edge**, the side facing the lane. Then:

- **Both found:** the lane centre is halfway between them, `(left + right) / 2`, and half the lane's width in this row, `(right − left) / 2`, is remembered in `halfW[r]`.
- **One found:** the centre is that line plus or minus the remembered half width.
- **None:** this row says nothing this frame.

The half width is different for each row (perspective: the lane looks narrower further away), which is why it is kept per row.

**Hint:** If the car turns the wrong way on the straight, print `left` and `right` for row 20. A line found on the wrong side means the threshold is too low and the asphalt counts as paint.

## Step 3: Average the rows into one error

When row 22, the last of the band, arrives, `steer()` averages the centre over every row that saw the lane and subtracts the picture's middle column, 15.5:

error = mean(centre) − 15.5

A negative error means the lane's centre is to the left of the picture's middle: the car is right of centre and must steer left. Averaging 8 rows smooths out a row where a line was missed and also looks a little ahead, so the car starts to turn as a curve begins rather than when it is already in it.

**Hint:** The Serial Monitor shows the error every 10 frames. On a straight it should stay within about ±1 pixel.

## Step 4: Steer

In the start project the steering line is

```cpp
int turn = 0;  // Step 4: steer by KP × error
```

Make it a **proportional** controller:

```cpp
int turn = KP * error;
drive(BASE + turn, BASE - turn);
```

With KP = 7, one pixel of error speeds one wheel up by 7 and slows the other by 7 from the cruise duty of 120. A positive error (lane centre to the right) drives the left wheel faster, which turns the car right, toward the centre.

Run it, then check your work.

**Hint:** Too small a KP and the car drifts wide in the curves. Too big and it weaves from side to side on the straights: the picture comes only every 100 ms, and a strong correction overshoots before the next one.

## Step 5: Common mistakes, and going further

**The sign.** Flip `turn` and the controller steers away from the centre. The error grows instead of shrinking, and the car leaves the lane within a second. When a controller runs away like this, check the sign first.

**Needing both lines.** Remove the remembered half width and the car is fine on the straights. In the first curve the outer line leaves the side of the picture, every row loses its centre, and the car keeps its last command and goes straight on, off the lane.

**Too high a threshold.** At 250, the line's softer edge pixels drop out and the line seems to jump. At 40, the asphalt counts as a line.

**Exercises:**

- Measure the curve speed: raise `BASE` to 160. What is the highest speed at which the car still passes? What breaks first?
- Add a derivative term: keep the last error and add `KD * (error − lastError)`. Does it allow a higher KP without weaving?
- Use only rows 20–22 (near) or only 15–17 (far). Which keeps the car closer to the centre on the straights, and which in the curves?

**Going further:** real lane keeping fits a curve through the line pixels (a straight line with a Hough transform, or a second-order polynomial) and steers to stay on it a set distance ahead, the **pure pursuit** method. The next course trains a model on this car's pictures that learns to steer by copying this sketch.
**Hint:** The Serial Monitor's "error" lines are the quickest way to compare two settings: a smaller spread on the straights means a steadier car.

## Quiz

```yaml
- question: Why do the camera pictures reach the Uno over MQTT?
  options:
    - MQTT is faster than a wire
    - An Uno has no camera bus and not enough RAM to hold a picture, so the camera is a separate device that sends rows over the network
    - The simulator cannot draw pictures
  answer: 1
  explanation: Real camera boards are separate computers; here the picture arrives in small chunks the sketch reads as they come.
- question: What does thresholding a row at 128 do?
  options:
    - Turns each pixel into "line" (brighter than 128) or "floor"
    - Makes the picture brighter
    - Removes half the pixels
  answer: 0
  explanation: "It is the simplest segmentation: one comparison per pixel splits paint from asphalt."
- question: The error is −3 pixels. Which way does the car steer?
  options:
    - Left
    - Right
    - Straight on
  answer: 0
  explanation: A negative error means the lane's centre is left of the picture's middle; turn = KP × error is negative, so the right wheel speeds up and the car turns left.
- question: Why does the sketch remember the lane's half width for each row?
  options:
    - So it can still find the centre when only one line is in view, as in a curve
    - To save RAM
    - Because the lines are different colours
  answer: 0
  explanation: In a curve the outer line leaves the picture; one line plus the known half width still gives the centre.
- question: Which rows look furthest ahead?
  options:
    - The rows near the bottom of the picture
    - The rows near the top of the picture
    - All rows look the same distance ahead
  answer: 1
  explanation: The camera is tilted down; the top rows look toward the horizon and the bottom rows at the floor just ahead.
```
