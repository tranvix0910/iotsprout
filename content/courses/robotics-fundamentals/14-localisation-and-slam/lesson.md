---
title: "Localisation and SLAM concepts"
slug: 14-localisation-and-slam
order: 14
summary: Find a lost robot in a corridor with a histogram filter, by alternating Bayes' rule for each sensor reading with a blurred shift for each move.
durationMinutes: 60
level: advanced
parts: []
goals:
  - Represent where the robot might be as a probability for each place
  - Apply Bayes' rule to a sensor reading
  - Blur the belief for an uncertain move
  - Describe how particle filters and SLAM extend the idea
---

Odometry adds up wheel turns, and its error only grows. A robot with a **map** can do better: compare what it sees with the map and work out where it must be. That is **localisation**. If it has no map and builds one while localising in it, that is **SLAM** (simultaneous localisation and mapping).

This lesson builds the simplest localisation filter, on a corridor of 20 cells with doors at cells 2, 7, 8 and 14. The robot has a door sensor that is right 90% of the time and moves one cell right each step, successfully 80% of the time.

### Belief

Instead of one position, the robot keeps a **belief**: a probability for every cell, adding up to 1. Lost, it starts with 1/20 everywhere.

### Sense: Bayes' rule

When the sensor says "door", multiply each cell's probability by how likely that reading is there: 0.9 for door cells, 0.1 for the others. Then **normalise**: divide by the sum so the probabilities add up to 1 again.

### Move: shift and blur

When the robot moves one cell, shift the belief one cell. Because the move works only 80% of the time, each cell gets 80% of its left neighbour's probability and keeps 20% of its own. Moving always makes the belief less certain.

Sense sharpens, move blurs. Repeat.

```blocks
title Histogram filter: sense, then move
row init:io:"uniform 1/20" -> sense:"× 0.9 or 0.1" -> norm:"normalise" -> move:"shift and blur" -> bel:store:"belief"
row door:io:"door sensor"@1
edge door -> sense
back move -> sense "next step"
```

## Step 1: Start lost

Every cell has 0.05. The robot is really at cell 6.

**Hint:** A uniform belief is honest. Starting with a guess you are not sure of makes the filter slow to correct it.

## Step 2: Sense

Fill in the measurement update:

```cpp
for (int i = 0; i < N; i++) belief[i] *= (DOOR[i] == sawDoor) ? P_HIT : 1 - P_HIT;
```

At cell 6 the robot sees no door, so the 16 cells without doors all look alike: the best is only 0.06.

**Hint:** Without `normalise()`, the numbers shrink every step. The ranking is right but they stop being probabilities, and after many steps they underflow to zero.

## Step 3: Move and repeat

After the first move the robot is at cell 7 and sees a door. The belief now favours the door cells, and its best guess (cell 2) is still wrong. After the robot passes the door pair at 7–8, the pattern "no door, door, door" fits only one spot. At step 3 it is at cell 9 with p = 0.43, and it keeps tracking as it moves on.

```simulator
solution
```

**Hint:** Watch the best probability fall a little after each blind stretch: moving without seeing anything special makes the robot less sure.

### Particle filters

A histogram needs a cell for every possible pose, which explodes for x, y and heading in a big room. A **particle filter** (Monte Carlo localisation) keeps a few hundred guesses (**particles**) instead. Move each with noise, weight each by how well the sensor fits the map there, and resample: likely particles multiply, unlikely ones vanish. Same sense-and-move idea.

### SLAM

Without a map, the robot must estimate both its pose and the map. Each new scan is placed using the current pose estimate, and the pose is corrected by matching the scan to the map so far. Errors still build up until the robot recognises a place it has seen before (**loop closure**) and spreads the correction around the loop. Lidar robot vacuums do this in real time.

### Common mistakes

- **Forgetting to normalise.**
- **A perfect motion model.** With P_MOVE = 1 the belief stays too sharp and one bad step throws it off.
- **Over-trusting the sensor.** P_HIT = 1 makes a single false reading set a cell to zero for ever.
- **Confusing localisation with odometry.** Odometry needs no map and drifts; localisation uses a map and does not.

### Exercises

1. Start the robot at cell 0 instead. How many steps until the best cell is right?
2. Make the sensor 99% right. Is the robot found faster, and what happens if one reading is wrong?
3. Make the corridor not wrap around: what should happen at the last cell?

## Quiz

```yaml
- question: "What does the belief hold?"
  options:
    [
      "The robot's exact position",
      "A probability for every possible position",
      "The map",
      "The sensor readings",
    ]
  answer: 1
  explanation: "The histogram filter keeps one probability per cell."
- question: "What does a move do to the belief?"
  options: ["Makes it sharper", "Shifts and blurs it", "Resets it", "Nothing"]
  answer: 1
  explanation: "An uncertain move spreads probability, so the robot is less sure afterwards."
- question: "Why normalise after sensing?"
  options:
    [
      "To make it faster",
      "So the probabilities add up to 1 again",
      "To remove noise",
      "It is optional",
    ]
  answer: 1
  explanation: "Multiplying by likelihoods changes the total; dividing by the sum restores a probability distribution."
- question: "What is loop closure in SLAM?"
  options:
    [
      "Ending the program",
      "Recognising a place seen before and correcting the drift",
      "A closed corridor",
      "A PID loop",
    ]
  answer: 1
  explanation: "Matching a revisited place lets SLAM spread the accumulated error around the loop."
```
