---
title: "Humanoid: shift your weight, stand on one foot, then step"
slug: 06-humanoid-weight-shift
order: 6
summary: A 10-servo humanoid on a PCA9685 walks by keeping its centre of mass over the foot it stands on, the static walk every humanoid robot starts with.
durationMinutes: 75
level: advanced
parts: [pca9685, servo]
goals:
  - Explain static balance with the centre of mass and the support polygon of one foot
  - Work out how far a hip roll moves the body sideways, with trigonometry
  - Keep a foot flat on the floor by making the ankle undo the hip and the knee
  - Write a static walk as a sequence of slow poses, and say why slow matters
---

Otto, in lesson 1, walked by rocking: its feet never fully left the floor. A humanoid lifts a whole leg off the ground, and while it does, the robot stands on **one** foot. That is only possible if the robot's weight is right above that foot. Every humanoid kit, from a 10-servo Robonova-style robot to a full-size research robot, learns this first. It is called a **static walk**: at every moment the robot could freeze and it would not fall.

The robot here is a 10-servo humanoid: a printed torso with an Uno, a PCA9685 and a 2S LiPo, and two legs of five MG90S servos on U brackets. It weighs 469 g. The circuit is wired except one servo, and the sketch can stand and crouch. You will make it stand on one foot, then walk 20 cm.

### Five joints per leg

| Channel (left, right) | Joint       | Turns about   | Angle above 90 means         |
| --------------------- | ----------- | ------------- | ---------------------------- |
| 0, 5                  | hip roll    | forward axis  | the foot swings to the left  |
| 1, 6                  | hip pitch   | sideways axis | the foot swings forward      |
| 2, 7                  | knee        | sideways axis | (below 90) the knee bends    |
| 3, 8                  | ankle pitch | sideways axis | the toe lifts                |
| 4, 9                  | ankle roll  | forward axis  | the sole tilts the other way |

Two **roll** joints (hip and ankle) move the body sideways. Three **pitch** joints (hip, knee, ankle) fold the leg in its own plane, like yours when you squat. Each leg has its own five channels, so one line of code can move one joint of one leg.

### Static balance: the centre of mass over the foot

Gravity pulls on every gram of the robot, but you can treat the whole pull as one force at one point: the **centre of mass** (CoM). Draw a vertical line down from it. The robot cannot tip as long as that line lands inside the **support polygon**: the outline of the parts of the feet that touch the floor.

With both feet down, the support polygon is the area under and between both soles, and the CoM is in the middle of it. Lift the left foot and the polygon shrinks to the right sole alone: 90 × 55 mm. The CoM is still in the middle, between the feet, 25 mm left of the right leg, over nothing. The robot falls toward the lifted leg.

So before lifting a foot, the robot must move its CoM sideways over the other one: it **shifts its weight**, exactly as you do before you lift a foot.

### How far does a hip roll move the body?

With both feet flat on the floor, rolling both hips by the same angle θ and both ankles by −θ turns the two legs into a parallelogram. The feet stay where they are and the torso slides sideways, still level. The hip roll axis is h = 155 mm above the ankle roll axis, so the body moves

d = h · sin θ

For θ = 14°: d = 155 × sin 14° ≈ 37 mm. The CoM was 25 mm from each leg, so 37 mm puts it about 12 mm past the right leg's centre line. The sole reaches 37.5 mm outward from that line (half of 55 plus the 10 mm the sole sits outward), so the CoM is inside the support area, with about 25 mm to spare on the outside edge.

Too little shift and the CoM is still over the gap. Too much and it passes the outer edge of the foot. Between them is the window this lesson works in.

### Keeping the foot flat

Bending the knee by 2b and the hip by b lifts the foot straight up, but it also tilts the shin. If the ankle did nothing, the foot would hit the floor toe first. The sole is level when the ankle undoes everything above it:

ankle pitch = −(hip pitch + knee), ankle roll = −hip roll

`setLeg()` in the sketch does this for you. You give each leg a roll, a bend and a swing, and it writes all five servos.

## Step 1: Wire the last servo

The right ankle roll servo (servo10) is the only one not wired. Connect its **PWM** to the PCA9685's output **PWM9**, its V+ to VIN and its GND to GND, like the other nine.

Why a PCA9685? An Uno can drive about 12 servos with Servo.h, but every pulse takes processor time and jitters when interrupts run. The PCA9685 makes all 16 pulses in hardware from its own clock, and the Uno only tells it a new pulse width over I2C when an angle changes.

**Hint:** The servos are numbered 1 to 10 on the canvas and use channels 0 to 9: servo10 is channel 9, the last joint of the right leg.

## Step 2: Read the pose code

The sketch's `moveTo()` takes six numbers, a roll, a bend and a swing for the left leg, then the same for the right, and moves both legs there in 30 small steps over `MOVE_MS` (600 ms):

```cpp
for (int k = 1; k <= 30; k++) {
  float f = k / 30.0;
  for (int i = 0; i < 6; i++) now[i] = from[i] + f * (to[i] - from[i]);
  setLeg(LEFT, now[0], now[1], now[2]);
  setLeg(RIGHT, now[3], now[4], now[5]);
  delay(MOVE_MS / 30);
}
```

This is **linear interpolation**, as in Otto's gait table. It matters more here: a servo snaps to a new angle as fast as it can (60° in 0.1 s), and the torso, 155 mm up, swings with it. A fast lean gives the body momentum that carries the CoM past the standing foot. Slow poses keep the robot **quasi-static**: so slow that the momentum is too small to matter, and balance is decided by where the CoM is, not how fast it moves.

`setup()` stands straight, then bends both knees by `CROUCH` (10). A slightly bent knee is a spring that can take a bump; a straight one cannot move any further.

**Hint:** Run the start project and open the **Sandbox** tab. The robot stands, crouches, prints "walking", and then stands still.

## Step 3: Stand on one foot

Add the weight shift and the lift in `setup()`, after the crouch:

```cpp
moveTo(SHIFT, CROUCH, 0, SHIFT, CROUCH, 0, 400);   // lean right: both hips at +SHIFT
moveTo(SHIFT, LIFT, 0, SHIFT, CROUCH, 0, 1000);    // fold the left knee: the foot lifts
Serial.println("on one foot");
```

The first line rolls both hips to +14° (and both ankles to −14°): the torso slides about 37 mm to the right. Only then does the second line fold the left knee to `LIFT` (28): the left foot comes about 2 cm off the floor. The robot holds that for a second on its right foot alone.

Turn on the **Centre of mass** overlay in the Sandbox. Watch its dot move over the right foot before the left foot lifts.

**Hint:** If the robot falls to its left the moment the foot lifts, the shift is too small or has the wrong sign: a positive hip roll moves the body to the right.

## Step 4: Step

In `loop()`, take one step with each leg. For the left leg:

```cpp
moveTo(SHIFT, CROUCH, -STEP, SHIFT, CROUCH, STEP, 600);   // weight on the right foot
moveTo(SHIFT, LIFT, -STEP, SHIFT, CROUCH, STEP, 200);     // lift the left foot
moveTo(SHIFT, LIFT, STEP, SHIFT, CROUCH, -STEP, 200);     // swing it forward
moveTo(SHIFT, CROUCH, STEP, SHIFT, CROUCH, -STEP, 400);   // put it down ahead
```

While the left foot swings from −10° to +10° of hip pitch, the right hip turns the other way, from +10° to −10°. The standing leg pushes the body forward over its foot while the free leg reaches ahead. Then the robot leans left (−`SHIFT`) and does the same with the right leg. The leg is about 135 mm from the hip pitch axis to the sole, so each swing moves the foot up to 2 × 135 × sin 10° ≈ 47 mm. The robot gains much less, about 4 cm per two steps, because a foot that swings back while it is still carrying weight slides back too.

```simulator
solution
```

When you check your work, the checker runs 40 s: the robot must print "on one foot", never tilt more than 15° (a fall is far more), and reach the green zone 20 cm ahead.

**Hint:** Write the right leg's step as the mirror of the left one: every SHIFT becomes −SHIFT, and the two legs swap their bend and swing.

### Common mistakes

- **Lifting before leaning.** The CoM is between the feet, over nothing. The robot falls toward the lifted leg (try `SHIFT = 0`).
- **Moving too fast.** With `MOVE_MS = 100` every lean throws the torso past the standing foot. A static walk only works when it is slow.
- **A tilted foot.** If the ankle does not undo the hip and the knee, the foot lands on its toe or heel, and the support area is a line, not a rectangle.
- **Too much shift.** Past about 24° (155 × sin 24° ≈ 63 mm) the CoM reaches the outer edge of the sole and the robot tips outward.
- **Swinging only the free leg.** If the standing hip does not turn back, the body never moves over the new foot, and the robot steps on the spot.

### Exercises

1. Work out the body's sideways shift for θ = 10° and 20°. Which of the two leaves the CoM over the gap between the feet?
2. Change `STEP` to 6 and to 14. Measure the distance walked in 40 s with the path trail. Compare it with 2 · 135 mm · sin(STEP) per step: where does the rest go?
3. Make the robot turn: give the left hip pitch a larger swing than the right.

## Step 5: Going further

- **The zero-moment point.** A static walk is slow because the CoM must always be over a foot. Fast humanoids walk **dynamically**: the CoM falls forward between steps and the next foot catches it. They control the **zero-moment point** (ZMP), where the floor's push has no turning effect, and keep it inside the foot. Look up the "linear inverted pendulum" model.
- **Feedback.** This sketch is open loop: it trusts the poses. Add an MPU6050 to the torso and use its roll angle to correct the hip roll, as the robot dog lesson does with its heading.
- **More joints.** Real humanoids add a hip yaw joint per leg (12 DOF) to turn, and arms that swing to cancel the legs' spin.

**Hint:** For the ZMP, start with Kajita's "Introduction to Humanoid Robotics", chapter 3.

## Quiz

```yaml
- question: Why must the robot shift its weight before lifting a foot?
  options:
    - So the centre of mass is over the standing foot, inside its support area
    - To warm up the servos
    - So the PCA9685 can update the channels
  answer: 0
  explanation: On one foot the support polygon is that sole alone. The vertical line from the centre of mass must land inside it, or the robot tips.
- question: The hip roll axis is 155 mm above the ankle roll axis. How far does a 14° roll of both hips move the torso sideways?
  options:
    - About 14 mm
    - About 37 mm
    - About 150 mm
  answer: 1
  explanation: "d = h · sin θ = 155 × sin 14° ≈ 37 mm."
- question: Why does the ankle pitch equal −(hip pitch + knee)?
  options:
    - It undoes the tilt of the leg above it, so the sole stays level on the floor
    - It makes the robot faster
    - The servos need it to stay cool
  answer: 0
  explanation: The angles add along the chain. Turning the ankle by minus their sum brings the foot back level.
- question: What goes wrong when each pose is reached in 100 ms instead of 600 ms?
  options:
    - Nothing, it only walks faster
    - The torso gains momentum and swings past the standing foot, so the robot falls
    - The PCA9685 cannot keep up
  answer: 1
  explanation: A static walk assumes the robot is nearly still. Fast moves add momentum, and balance then depends on speed, not just on where the centre of mass is.
- question: Which joints move the body sideways over a foot?
  options:
    - The hip and ankle roll joints
    - The knees
    - The hip pitch joints
  answer: 0
  explanation: Hip and ankle roll turn about the forward axis; together they make the legs a parallelogram that slides the torso sideways.
```
