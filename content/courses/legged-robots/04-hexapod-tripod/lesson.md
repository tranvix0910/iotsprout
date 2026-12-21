---
title: "Hexapod: the alternating tripod gait"
slug: 04-hexapod-tripod
order: 4
summary: A 12-servo hexapod walks 1 m straight with two tripods of feet that take turns, statically stable at every moment.
durationMinutes: 60
level: intermediate
parts: [pca9685, servo]
goals:
  - Explain why a hexapod can walk fast and stay statically stable at the same time
  - Group six legs into two tripods and drive them half a cycle apart
  - Map a normalised gait (stride and lift as fractions) onto joint angles
  - Find a gait bug by watching which feet are on the ground
---

Insects walk on six legs, and most of the time they use one gait: the **alternating tripod**. Three legs (front and hind on one side, middle on the other) stand while the other three swing. Three feet always make a triangle, so the body is statically stable at every moment, and half of the legs are always pushing, so it is fast too. The quadruped had to choose between the stable crawl and the fast trot. A hexapod gets both.

The robot is a 200 × 140 mm hexapod with six legs of two joints: a **coxa** servo on the body turns the leg about the vertical (forward and back), and a **femur** servo lifts it. The tibia is fixed to the femur. Twelve SG90 servos sit on one PCA9685. Everything is wired, and the gait code works, but the start project has no legs in tripod A, so all six legs move together.

### Legs and channels

| Leg | Name         | Coxa channel | Femur channel | Tripod |
| --- | ------------ | ------------ | ------------- | ------ |
| 0   | left front   | 0            | 1             | A      |
| 1   | left middle  | 2            | 3             | B      |
| 2   | left hind    | 4            | 5             | A      |
| 3   | right front  | 6            | 7             | B      |
| 4   | right middle | 8            | 9             | A      |
| 5   | right hind   | 10           | 11            | B      |

On every leg, a coxa angle above 90 swings the foot forward and a femur angle above 90 lifts the foot, whatever side it is on. The robot was built that way so the gait code does not need a sign per side.

### Why a tripod is stable

Tripod A's feet (left front, right middle, left hind) make a large triangle under the body, and so do tripod B's. The body's centre of mass is near its middle, inside both triangles. As long as one complete tripod is down, the robot cannot tip. With a duty factor of 0.5, tripod A stands for the first half of each cycle and tripod B for the second.

### A normalised gait

The hexapod's legs do not need inverse kinematics for straight walking: the coxa angle sets how far forward a foot is, and the femur angle how high. So the sketch uses the gait function with **normalised** values. `gaitFoot` returns `dx` from −0.5 to 0.5 and `lift` from 0 to 1, and the sketch scales them:

coxa = 90 + SWING × dx, femur = 90 + RAISE × lift

With SWING = 40 the coxa sweeps ±20°. A foot about 110 mm from the coxa axis then moves about 2 × 110 × sin 20° ≈ 75 mm per stride. With a 0.8 s cycle that is about 94 mm/s, and the robot needs about 8 s for its first metre after standing up.

The two tripods take turns:

```blocks
title Alternating tripod gait
row a:state:"tripod A stands, B swings" -> b:state:"tripod B stands, A swings"
back b -> a "every half cycle"
row g:"gaitFrame(phase) → coxa, femur"@0 -> pca:"PCA9685 → 12 servos"@1 -> hex:plant:"hexapod"@2
```

## Step 1: Group the legs into tripods

Fill in `TRIPOD_A`, one entry per leg in the order of the table: `true` for tripod A (left front, right middle, left hind).

```cpp
const bool TRIPOD_A[6] = {true, false, true, false, true, false};
```

The loop gives tripod A phase 0 and tripod B phase 0.5:

```cpp
gaitFoot(t, TRIPOD_A[i] ? 0 : 0.5, dx, lift);
servoAngle(2 * i, 90 + SWING * dx);
servoAngle(2 * i + 1, 90 + RAISE * lift);
```

Run it and open the **Sandbox** tab. Watch one side: front and hind legs move together, the middle leg does the opposite.

**Hint:** Read the table again: indexes 0, 2 and 4 are tripod A. Index 4 is the right middle leg, which belongs with the left front and left hind.

## Step 2: Watch it walk

Run the finished sketch and turn on the **Path trail** overlay. The body stays level, within a couple of degrees, and the trail is nearly straight. Turn on **Contacts** to see which feet touch the ground: always three.

When you check your work, the checker walks the hexapod for 10 seconds. It must reach the green zone 1 m ahead, keep its body within 5° of level, and stay within 6 cm of the straight line on average.

```simulator
solution
```

**Hint:** If the robot drifts sideways, check that tripods A and B each have two legs on one side and one on the other.

### Common mistakes

- **Tripods by side.** Putting all left legs in one tripod and all right legs in the other: each half-cycle the robot stands on one side only and falls onto the other.
- **No lift.** With `RAISE` at 0 the swinging feet drag back over the floor as fast as the standing feet push forward, and the robot stays where it is.
- **Too much swing.** Past about ±35° the front and middle feet hit each other.
- **The same phase for all legs.** All six feet swing at once and the body drops onto the floor every cycle.

## Step 3: Going further

- Try the **wave gait**: one leg at a time, duty factor 5/6, phases 0, 1/6, 2/6, … in the order left hind, left middle, left front, right hind, right middle, right front. It is slower but stands on five feet.
- Turn on the spot: give the right legs `90 − SWING × dx` while the left keep `90 + SWING × dx`.
- Make the stride smaller as the cycle gets shorter. When does the robot start to bounce?
- Build a slope in the Sandbox tab's world editor. Does the tripod still climb 10°?

**Hint:** Write each idea as a change to one line and keep the old line commented out, so you can switch back.

## Quiz

```yaml
- question: Why is the alternating tripod gait statically stable?
  options:
    - Three feet are always down, and the centre of mass is inside their triangle
    - The hexapod is heavy
    - The servos are strong
  answer: 0
  explanation: One complete tripod stands at every moment. Its triangle surrounds the body's centre of mass, so the robot cannot tip.
- question: Which legs make up tripod A?
  options:
    - Left front, left middle, left hind
    - Left front, right middle, left hind
    - Left front, right front, left middle
  answer: 1
  explanation: A tripod takes the front and hind legs of one side and the middle leg of the other, so its feet make a wide triangle.
- question: The coxa sweeps ±20° and the foot is 110 mm from the coxa axis. About how long is the stride?
  options:
    - 20 mm
    - 75 mm
    - 220 mm
  answer: 1
  explanation: "The chord is 2 × 110 × sin 20° ≈ 75 mm."
- question: What happens if the femurs never lift?
  options:
    - The robot walks faster
    - The swinging feet drag back over the floor and cancel the push, so the robot barely moves
    - The robot falls over
  answer: 1
  explanation: All six feet touch the ground, and the swinging ones push the wrong way as hard as the standing ones push forward.
```
