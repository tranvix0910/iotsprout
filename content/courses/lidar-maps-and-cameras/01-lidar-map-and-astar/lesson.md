---
title: "Lidar mapping and A* path planning"
slug: 01-lidar-map-and-astar
order: 1
summary: A 2WD car with an RPLIDAR A1 maps a room it has never seen in an occupancy grid, plans the shortest safe path round a half wall with A*, drives it and corrects its own position against the map.
durationMinutes: 120
level: advanced
parts: [l298n, rplidar-a1, wheel-encoder]
goals:
  - Decode an RPLIDAR A1's scan samples into angle and distance
  - Build an occupancy grid with log-odds and Bresenham's line
  - Plan the shortest path on a grid with A*, and explain why the octile heuristic keeps it optimal
  - Grow obstacles by the robot's radius so a path for a point is safe for a car
  - Correct odometry drift by matching a scan against the map (a simple SLAM)
---

A robot vacuum that knows where it has cleaned, a warehouse robot that finds its way round pallets, a self-driving car in a car park: they all keep a **map** and plan on it. This lesson builds the classic pipeline from the ground up, on a microcontroller small enough that every byte matters.

The robot in the **Sandbox** tab is the 2WD car with an RPLIDAR A1 on two standoffs and an optical encoder on each wheel. It starts in the south-west corner of a 4 × 3 m room (x = −1.5, z = 1.0). The goal is the north-east corner (x = 1.5, z = −1.0). A half wall runs across the middle of the room, and two boxes stand in the way. The car knows none of this. It has to look.

The board is an **Arduino Mega**, not an Uno. The map, the planner's tables and one scan take about 7 KB of RAM, and an Uno has 2 KB.

### How a lidar measures

The RPLIDAR's head spins about 5.5 times a second. A laser in the head fires, the light bounces off whatever it hits and comes back to a sensor beside the laser. From the angle at which it comes back (triangulation) the lidar works out the distance. It does this thousands of times a turn and reports each one as a **sample**: an angle and a distance. One turn gives a ring of points: the outline of the room as seen from where the car stands, at the height of the scan plane (6 cm here, so it sees walls and boxes but not the floor).

### What a map is

An **occupancy grid** cuts the floor into square cells, 10 cm here, and stores for each one how sure the robot is that something is there. The grid in this sketch is 44 × 34 cells, which covers 4.4 × 3.4 m, a little more than the room.

Each beam says two things. The cell at its end holds something (it is **occupied**). Every cell the beam passed through on its way there is **free**, or the light would have stopped sooner. One beam is not proof: the lidar has noise, and a beam can graze an edge. So each cell keeps a running score, and each beam nudges it up or down.

The score is a **log-odds** value. If p is the probability that a cell is occupied, its log-odds is

L = log(p / (1 − p))

L = 0 means "no idea" (p = 0.5), large positive means occupied, large negative means free. Log-odds are used because a new reading is combined by **adding**: L ← L + l_hit or L ← L + l_miss. A hit adds +12 here and a miss adds −3: walls are thin and easy to miss, open floor is crossed by many beams, so a hit counts for more. The score is clamped to ±100 so one cell can change its mind if the world changes. All of this fits in one signed byte per cell, 1.5 KB for the whole map.

### How A* finds a path

A path planner answers: what is the shortest way from this cell to that cell, over free cells only? **Dijkstra's algorithm** answers it by spreading outward from the start in rings of equal cost until it reaches the goal. It is correct, but it searches in every direction, including away from the goal.

**A\*** spreads out in the same way but always expands next the cell with the smallest

f = g + h

where g is the cost from the start to this cell (known exactly) and h is a guess of the cost from this cell to the goal. A good guess pulls the search toward the goal, and it expands far fewer cells. The guess must never **overestimate** the true remaining cost, or A* can return a longer path than the shortest. Such a guess is called **admissible**.

On a grid where the robot moves to any of its 8 neighbours, a straight step costs 1 and a diagonal step √2 ≈ 1.4. The **octile distance** is the cost of the best path on an empty grid:

h = max(dx, dy) + (√2 − 1) · min(dx, dy)

Walls can only make the path longer, so the octile distance never overestimates. In whole numbers (tenths of a cell, so no floats): h = 10 · max + 4 · min.

The whole loop in one picture. Odometry from the encoders gives a first guess of the pose, the scan corrects it and goes on the map, A* plans on the map, and the car's move starts the next round:

```blocks
title Lidar mapping and planning
row enc:io:"wheel encoders" -> odo:"odometry" -> slam:"correctPose()" -> grid:store:"occupancy grid" -> plan:"astar()" -> way:"drive waypoints" -> car:plant:"car"
row lidar:io:"RPLIDAR scan"@2
edge lidar -> slam
back car -> enc "the car moves"
note grid "log-odds per 10 cm cell"
```

## Step 1: Wire the lidar and the encoders

The RPLIDAR talks over a serial port at 115 200 baud. The Mega has four hardware serial ports; Serial is the USB link to the Serial Monitor, so the lidar gets **Serial1**: the lidar's TX (what it sends) to the Mega's RX1 on D19, and the lidar's RX (what it receives) to TX1 on D18. TX always goes to RX. Power is 5V and GND.

The encoders count slots in a disc on each wheel. Their A outputs go to D2 and D3, the Mega's interrupt pins, so no slot is missed while the sketch is busy planning. Their B outputs go to D6 and D7 and give the direction. The L298N is on ENA 9, IN1 8, IN2 13, IN3 5, IN4 4, ENB 10.

**Hint:** If the Serial Monitor shows "mapping" but nothing ever happens, the lidar's TX is probably on D18 instead of D19: the Mega is listening on a pin the lidar is not talking on.

## Step 2: Read the scan and build the map

The sketch sends the lidar two bytes, `A5 20`, the SCAN command. The lidar answers with a 7-byte descriptor (`A5 5A 05 00 00 40 81`) and then a stream of 5-byte samples. `lidarRead()` decodes each one:

- Byte 0, bit 0 is the **start flag**: set on the first sample of a new turn. Bit 1 is its inverse, a check that the sketch is in step with the stream.
- Bytes 1 and 2 hold the angle in 1/64 degree, shifted left by one bit (bit 0 of byte 1 is another check bit).
- Bytes 3 and 4 hold the distance in 1/4 mm.

If a check bit is wrong, a byte was lost. The sketch slides its 5-byte window along by one byte and tries again, until the samples line up. Each sample goes into `ranges[]`, one slot per 3 degrees, so a turn's 120 beams are kept together.

At the end of each turn, `mapScan()` sends every beam through `beam()`. `beam()` walks the cells from the robot to the beam's end with **Bresenham's line algorithm**, which steps cell by cell using only integer additions, and lowers each cell's score by 3. If the beam hit something closer than 3.5 m it raises the end cell by 12.

The RPLIDAR's angles run **clockwise** seen from above, while the car's heading θ runs counter-clockwise. So a beam at bearing b points along world angle θ − b. Getting this sign wrong mirrors the whole map left to right.

**Hint:** The car stands still for its first 3 turns (about half a second). They give it a first map before it plans anything.

## Step 3: Make the path safe for a car

A* plans a path for a **point**: it can pass between two occupied cells with nothing on either side. The car is 15 cm wide. A path that brushes a wall's corner puts the car's side into the wall.

The fix is to plan for the car's centre in a world where every obstacle has been grown by the car's radius. That is what `blocked(c, r)` does: a cell is blocked if any cell within R = 2 cells (20 cm) of it is occupied. The car's centre can then go anywhere that is not blocked, and its body clears every wall. This trick is called **inflating** the map, or planning in **configuration space**.

The planner also refuses to cut corners: a diagonal step is allowed only if both cells beside it are free, or the car would squeeze between two blocked cells that touch at a corner.

**Hint:** Inflate by too much and the doorway past the half wall closes: A* returns no path (`path -1` on the Serial Monitor). Inflate by too little and the car clips walls.

## Step 4: Plan with A*

Every second the sketch stops the motors and calls `astar()`. In the start project this line is

```cpp
bool ok = false;  // Step 4: plan with astar() on the map
```

Change it to call the planner:

```cpp
bool ok = astar();
```

Walk through `astar()` with the code open:

1. Every cell's cost g starts at 65535 ("not reached"), the start cell's at 0. The **open list** holds cells reached but not yet expanded, as `row * COLS + col`.
2. Each round picks the open cell with the smallest f = g + h. A heap would find it faster; a scan of up to 220 entries is short enough here and easy to read.
3. If it is the goal, the search is done. Otherwise it is **closed** (bit 7 of `node[][]`), and each of its 8 neighbours that is not blocked gets a new cost g + 10 or g + 14. If that is better than what the neighbour had, the neighbour remembers which direction it was reached from (bits 0–3 of `node[][]`) and joins the open list.
4. At the goal, the sketch walks back along the remembered directions and keeps only the cells where the direction changes. These are the **waypoints**. Reversed, they run from the car to the goal.

Then the car drives the waypoints: it turns on the spot toward the next one when it is more than 0.4 rad (23°) off, and otherwise drives and steers with `turn = err * 200`. When it is within 8 cm of a waypoint it moves on to the next, and within 12 cm of the goal it stops and prints "goal".

Replanning every second matters: the first plan is made on a map with half the room unseen (unknown cells score 0 and count as free). As the car drives, more of the room appears, and the next plan goes round what it has just found.

Run it, then check your work.

**Hint:** `path 4` on the Serial Monitor means A* found a path with 4 waypoints. `path -1` means no path: the goal is blocked, or the map has closed the gap.

## Step 5: Keep the position honest (simple SLAM)

The car knows where it is by **odometry**: each encoder tick moves a wheel 3.14159 × 0.065 / 40 ≈ 5.1 mm, and

d = (d_L + d_R) / 2, Δθ = (d_R − d_L) / track

with a track of 0.15 m. Wheels slip a little, most of all when the car spins on the spot, and every error in θ swings every future beam. After a few turns the walls in the map come out doubled and smeared.

**SLAM** (simultaneous localisation and mapping) fixes the pose with the map itself. Before a new scan goes on the map, `correctPose()` asks: if the car were turned by a little, or moved by a few centimetres, would the scan's end points land on more of the walls already on the map? It tries 8 headings (±0.08 rad in steps of 0.02) and then 24 positions (±6 cm in steps of 3 cm), and keeps the best. A shift must win by a clear margin (3 more hits and 25 % more), so in a long featureless corridor, where every shift along it scores the same, the odometry is left alone.

This is **scan-to-map matching** by brute force. Real SLAM systems (Hector SLAM, Cartographer, GMapping) use the same idea with smarter search and probabilities, and they also correct the map itself when the robot returns to a place it has seen (**loop closure**). This sketch does not need that: the room is small.

**Hint:** Scans taken while the car spins are left off the map. The head spins 5.5 times a second and the car up to twice a second, so one turn's beams would come from many headings at once.

## Step 6: Common mistakes, and going further

**Driving at the goal without a plan.** A straight line from the start to the goal crosses the half wall. The car drives into it. The map shows the wall clearly, but nothing uses it.

**Planning for a point.** With R = 0 the path hugs the end of the half wall, and the car's side clips it.

**Trusting odometry alone.** Turn `correctPose()` off and watch the map: after a few spins the walls double. The car still reaches the goal in this small room, but in a bigger one it would not.

**Running out of RAM.** The grid is 1.5 KB, the cost table 3 KB, the node table 1.5 KB. On a Mega that is fine. Halving the cell size quadruples all three.

**Exercises:**

- Set the A* heuristic weight to 0 (Dijkstra). Does the path change? Count how many cells are expanded (add a counter in the main loop of `astar()`).
- Set the weight to 3. The search is faster, but the path can be longer. Why? (Hint: the heuristic now overestimates.)
- Print the map to the Serial Monitor once the car arrives: `#` for occupied, `.` for free, a space for unknown.
- Move the goal to the south-east corner. Which way does A* go round the boxes?

**Going further:** a real robot would also put the goal on the map from a click in a web page (MQTT), replan when the map changes instead of every second, and smooth the waypoints into curves.
**Hint:** Try one change at a time and watch the Serial Monitor: "path" lines show each plan, "pose" lines where the car thinks it is.

## Quiz

```yaml
- question: Why does the occupancy grid store log-odds instead of probabilities?
  options:
    - They take less memory
    - A new reading is combined by simply adding to the score
    - The lidar reports log-odds
  answer: 1
  explanation: With log-odds, Bayes' rule for independent readings becomes an addition, which is fast on a microcontroller and fits in one byte.
- question: What does a beam that hits a wall 2 m away tell the map?
  options:
    - Only that the end cell is occupied
    - The end cell is occupied and every cell before it on the beam is free
    - Only that the cells before the end are free
  answer: 1
  explanation: The light passed through the cells on the way, so they are free; it stopped at the end cell, so something is there.
- question: Why must A*'s heuristic never overestimate the remaining cost?
  options:
    - Otherwise A* might return a longer path than the shortest one
    - Otherwise A* runs out of memory
    - Otherwise the robot drives too fast
  answer: 0
  explanation: An admissible heuristic guarantees that the first time A* reaches the goal, it has the cheapest path.
- question: Why does the planner grow every obstacle by the car's radius?
  options:
    - To make the map look bigger
    - So a path planned for the car's centre keeps the whole car clear of walls
    - To slow the car down near walls
  answer: 1
  explanation: A* plans for a point. Inflating obstacles by the radius turns "the car's body clears the wall" into "the centre stays out of blocked cells".
- question: What does the scan-matching step correct?
  options:
    - The lidar's distance readings
    - The car's estimated heading and position, from how well the scan fits the map
    - The motor speeds
  answer: 1
  explanation: It tries small changes to the pose and keeps the one whose beam ends land on the most walls already mapped.
```
