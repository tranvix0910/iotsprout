---
title: "Micromouse: flood fill"
slug: 03-micromouse
order: 3
summary: A Micromouse maps a seeded 6×6 maze with three sonars and finds the goal square in the middle by flood fill.
durationMinutes: 90
level: advanced
parts: [l298n, hc-sr04, wheel-encoder, mpu6050]
goals:
  - Store a maze's walls in a compact grid with one bit per wall
  - Explain flood fill and run it with a queue (breadth-first search)
  - Combine encoders, a gyro and side sonars to drive exactly one cell
  - Explain why flood fill finds the goal in a maze where the left-hand rule never can
---

Micromouse is a robot competition from the 1970s that still runs today. A small robot is put in the corner of a maze of 18 cm cells and must find the 2 × 2 goal square in the middle by itself. It knows nothing about the maze at the start. Then it races back and forth to set its fastest time.

Your mouse has two N20 motors with 43 mm wheels, an encoder on each, three HC-SR04 sonars (ahead, left and right), and an MPU6050 gyro. The maze here is 6 × 6 cells (seed 4). The starter project opened from the robotics page uses the full 16 × 16 competition size with the same code.

### Why not the left-hand rule?

Keep your left hand on the wall and walk: in a maze with no loops you will visit every corridor and come back out. But the Micromouse goal is in the **middle**. Real mazes are built with loops around it on purpose, and a wall follower circles the outside forever. The mouse needs to plan.

### Flood fill in one picture

Give each goal cell the number 0. Every open neighbour of a 0 gets 1, every open neighbour of a 1 gets 2, and so on, like water flooding out from the middle. Each cell's number is then the fewest moves from it to the goal, through the walls known so far. The mouse always steps to the neighbour with the **smallest number**. When it finds a new wall, it floods again.

At the start the mouse knows only the outer walls, so the numbers are distances in an empty box and the mouse heads straight for the middle. Walls it meets push the numbers up, and the mouse turns to the next best way. It never needs a full map to move, and it always ends up in the goal.

## Step 1: The wall map and the sensors

Read the top of the sketch before writing anything:

- `walls[x][y]` holds 4 bits per cell: bit 0 north, 1 east, 2 south, 3 west. `setWall()` sets a wall on both sides, in this cell and the neighbour.
- `DX` and `DY` turn a direction 0 to 3 into a step. The heading counts clockwise, so `heading + 1` is always the mouse's right.
- `senseWalls()` reads the three sonars. Centred in a cell, a wall is about 4 cm away, and the next cell's far wall 22 cm: anything under 10 to 12 cm is a wall in this cell.
- `forwardOneCell()` and `turn()` drive exactly one cell or a quarter turn, using the encoders, the gyro and the side walls. Step 4 explains how.

The outer walls are set in `setup()`: the mouse knows the maze is 6 × 6.

**Hint:** 6 × 6 cells × 1 byte is 36 bytes for walls and 36 for distances. A 16 × 16 maze needs 512 bytes for both, a quarter of the Uno's 2 KB of RAM.

## Step 2: Flood fill with a queue

Write `flood()`. Use a **queue** so cells are numbered in order of distance (this is a breadth-first search):

```cpp
byte queue[N * N];
void flood() {
  memset(dist, 255, sizeof dist);
  byte head = 0, tail = 0;
  for (byte a = 0; a < N; a++)
    for (byte b = 0; b < N; b++)
      if (isGoal(a, b)) {
        dist[a][b] = 0;
        queue[tail++] = a * N + b;
      }
  int count = tail;
  while (count > 0) {
    byte c = queue[head++];
    count--;
    byte a = c / N, b = c % N;
    for (byte d = 0; d < 4; d++) {
      if (walls[a][b] & (1 << d)) continue;
      int na = a + DX[d], nb = b + DY[d];
      if (!inside(na, nb) || dist[na][nb] != 255) continue;
      dist[na][nb] = dist[a][b] + 1;
      queue[tail++] = na * N + nb;
      count++;
    }
  }
}
```

- 255 means "not reached yet". Every cell goes into the queue once, so the queue needs N × N places.
- A cell is stored as one number `a * N + b`, and split again with `/` and `%`.
- A known wall (`walls[a][b] & (1 << d)`) stops the water.

Check it by hand on a 2 × 2 corner of paper before you run it. Flooding is cheap: 36 cells take well under a millisecond on the Uno.

**Hint:** If the mouse stands still, `dist` may be 255 everywhere: check that the goal cells go in the queue first.

## Step 3: The decision loop

```cpp
void loop() {
  if (isGoal(x, y)) {
    drive(0, 0);
    Serial.println("goal");
    while (true) {}
  }
  senseWalls();
  flood();
  byte best = 255, bestDir = heading;
  for (byte k = 0; k < 4; k++) {
    byte d = (heading + k) % 4;
    if (walls[x][y] & (1 << d)) continue;
    byte v = dist[x + DX[d]][y + DY[d]];
    if (v < best) {
      best = v;
      bestDir = d;
    }
  }
  int q = (bestDir - heading + 4) % 4;
  if (q == 3) q = -1;
  if (q != 0) turn(q);
  forwardOneCell();
}
```

The loop starts the search from the current heading (k = 0), and only a strictly smaller number wins, so on a tie the mouse goes straight on: turns are slow and each one adds a little error. A turn of three quarters right is one quarter left (`q = -1`).

```blocks
title Micromouse decision loop
row sense:"senseWalls()" -> map:store:"walls[x][y]" -> flood:"flood()" -> pick:"smallest neighbour" -> turn:"turn(q)" -> fwd:"forwardOneCell()" -> goal:io:"goal?"
back fwd -> sense "next cell"
```

The checker runs the mouse for 16 s in the seeded maze. It must reach the 2 × 2 goal square in the middle and stay there. The reference solution gets there in about 12 s.

```simulator
solution
```

**Hint:** Watch the serial monitor: the sketch prints each cell it enters. If the cells it prints and where you see it in the Sandbox tab stop agreeing, the mouse has lost count of its position: see Step 4.

## Step 4: Driving one cell exactly

A maze mouse that is 2 cm off after ten cells hits a wall. The sketch uses three tricks, the same as real mice:

- **Distance from the encoders, with a running target.** Each cell adds 53 counts (18 cm ÷ 0.338 cm) to a total target. A count lost braking in one cell is made up in the next instead of adding up.
- **Turns from the gyro.** In a spin on the spot the tyres scrub sideways, and the encoders count more than the mouse turned. The gyro measures the turn rate directly; the sketch adds it up into `yaw` and turns until it reads the next multiple of 90°. It measures the gyro's offset at rest first (`calibrateGyro()`), or the heading would drift by the offset every second.
- **Walls as references.** Driving, the mouse steers to keep 4 cm from a side wall right beside it. With a wall ahead, it ignores the encoders and stops when the front sonar reads 4 cm: then it is centred in the cell.

The PWM is 31 kHz instead of the Uno's 490 Hz default (`TCCR1B`, `TCCR2B` in `setup()`): the small motors run smoother.

### Common mistakes

- **Never sensing.** Calling `flood()` without `senseWalls()`: the map stays empty and the mouse drives into the first wall.
- **Picking the largest number.** The mouse runs away from the goal.
- **Updating x and y before the move is done.** If the mouse is stopped by a wall, it believes it is a cell ahead of where it is.
- **Not flooding after a new wall.** The numbers are stale and the mouse goes back and forth between two cells.

**Hint:** Put a `Serial.print` of `dist[x][y]` in the loop: it should mostly go down by 1 each cell.

## Step 5: Going further

- **The speed run.** Once in the goal, flood from the start, drive back, and then drive the shortest known path without stopping in each cell. Real mice explore once and then race.
- **Diagonals.** Fast mice cut zig-zags at 45°. That needs turns of 45° and a path planner that knows them.
- **The full maze.** Open the Micromouse starter from the robotics page: the same code with `N = 16` solves a seeded 16 × 16 maze in about 80 s of exploring.
- **Fewer floods.** Flooding the whole maze after every cell is simple but wasteful on a 16 × 16 maze. The "modified flood fill" only updates cells whose numbers changed.

**Hint:** For the speed run, swap the roles: flood from the start cell, and follow the numbers down from the goal.

## Quiz

```yaml
- question: Why does the left-hand rule fail in a Micromouse maze?
  options:
    - The mouse has no left sensor
    - The goal is in the middle, and loops around it make a wall follower circle the outside
    - It is too slow
  answer: 1
  explanation: Wall following only works when the goal is on the wall you follow. The middle of a Micromouse maze is surrounded by loops on purpose.
- question: After flooding, the mouse's cell has 5, the open neighbour ahead 6, the one on the left 4. Where does it go?
  options:
    - Ahead
    - Left
    - It floods again first
  answer: 1
  explanation: It always moves to the open neighbour with the lowest number, here 4 on the left.
- question: Why does flood fill use a queue instead of numbering cells in any order?
  options:
    - A queue uses less memory
    - It takes cells in order of distance, so each cell is numbered once with its shortest distance
    - Arduino has no recursion
  answer: 1
  explanation: A queue gives breadth-first order. The first time a cell is reached is by the shortest path, so its number is final.
- question: Why does the mouse measure its turns with a gyro instead of the encoders?
  options:
    - Encoders do not work when a wheel turns backward
    - In a spin the tyres scrub sideways, so the wheels turn more than the mouse does
    - The gyro is faster
  answer: 1
  explanation: Scrubbing tyres make the encoder counts over-estimate a turn. The gyro measures the rotation of the body itself.
```
