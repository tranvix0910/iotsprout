---
title: "Path planning: BFS, Dijkstra and A*"
slug: 13-path-planning
order: 13
summary: Find a path across a grid map with breadth-first search, Dijkstra and A*, and compare the paths and how much work each did.
durationMinutes: 60
level: advanced
parts: []
goals:
  - Represent a map as a grid of cells with costs
  - Explain breadth-first search, Dijkstra and A*
  - Write an admissible heuristic and explain why it must not overestimate
  - Rebuild the path from the search's back-pointers
---

A robot with a map still has to decide how to get from here to there. **Path planning** searches the map for a route. On a grid map, three classic algorithms do it, and each is a small change to the one before.

### The map

The sketch's map is 12 × 9 cells. `#` is a wall, `.` costs 1 to enter and `~` is mud that costs 5. The start S is on the left and the goal G on the right. A wall splits the map, with a muddy gap in the middle.

### Three searches, one loop

All three keep a **cost so far** for every cell, start at S with cost 0, and repeat: pick an open cell, mark it done, and offer each neighbour a cheaper cost through it. They differ only in which cell they pick and what a step costs:

- **Breadth-first search (BFS)** treats every step as 1 and picks the cell with the fewest steps. It finds the path with the fewest cells, ignoring the mud.
- **Dijkstra** uses the real cell costs and picks the cheapest cell so far. It finds the cheapest path.
- **A\*** picks the cell with the lowest cost so far **plus a guess of the cost still to go** (the **heuristic**). It finds the same cheapest path but looks at fewer cells, because it heads towards the goal.

```blocks
title One search loop for BFS, Dijkstra and A*
row st:io:"S, cost 0" -> pick:"pick lowest score" -> mark:"mark done" -> relax:"offer neighbours"
row back_:"walk back fromDir"@2 -> path:io:"path to G"
edge mark -> back_ "reached G"
back relax -> pick "repeat"
note pick "cost (+ heuristic)"
```

### The heuristic

On a grid where you move in four directions and every cell costs at least 1, the **Manhattan distance** |dx| + |dy| never overestimates the remaining cost. A heuristic that never overestimates is **admissible**, and with one A\* is guaranteed to find the cheapest path.

## Step 1: Read the map and the search loop

`search(mode)` uses a simple priority queue: scan every cell for the open one with the lowest score. That is slow for big maps (a real planner uses a heap) but easy to read and fine for 108 cells.

`fromDir` remembers which direction each cell was reached from, so the path can be rebuilt backwards from G.

**Hint:** `cost[y][x] == 32767` means "not reached yet". It is the largest `int` on the Uno.

## Step 2: BFS

With every step costing 1, BFS takes the short way through the mud: 11 steps, but a real cost of 23 (three mud cells at 5 each). It looked at 62 cells.

**Hint:** BFS is exactly right when every move costs the same, like the Micromouse's flood fill.

## Step 3: Dijkstra

Fill in the step cost so that Dijkstra and A\* pay for mud:

```cpp
int step = mode == 0 ? 1 : cellCost(nx, ny);
```

Dijkstra now goes around the wall: 21 steps, cost 21, cheaper than the mud. It looked at 81 cells, spreading out evenly in every direction.

**Hint:** Dijkstra needs costs that are never negative. Map costs always are.

## Step 4: A*

Add the heuristic to the score:

```cpp
int score = cost[y][x] + (mode == 2 ? heuristic(x, y) : 0);
```

A\* finds the same 21-cost path and looks at only 59 cells, because cells that lead away from G score worse.

```simulator
solution
```

**Hint:** Make the heuristic 5 times the Manhattan distance and A\* gets greedy: faster, but it can return a path that is not the cheapest. A variant proves it.

### Common mistakes

- **An overestimating heuristic.** A\* stops being optimal.
- **Diagonal moves with a Manhattan heuristic.** With 8 directions use the octile or Euclidean distance instead.
- **Forgetting walls at the map edge.** Check bounds before reading `MAP[y][x]`.
- **Planning once.** A robot's map changes as it sees new obstacles; real robots replan (D\* Lite does it efficiently).

### Exercises

1. Make mud cost 2. Which path does Dijkstra pick now?
2. Add diagonal moves costing 14 (and straight moves 10). Change the heuristic to match.
3. Print the path as a map, with `*` on the cells it uses.

### Going further

The maze lesson's flood fill is BFS run backwards from the goal. Outdoor robots plan on much larger grids or graphs of waypoints, and for robot arms the "map" is the space of joint angles, where sampling planners like **RRT** work better than grids.

## Quiz

```yaml
- question: "Which algorithm finds the path with the fewest cells, ignoring costs?"
  options: ["BFS", "Dijkstra", "A*", "All three"]
  answer: 0
  explanation: "BFS counts every step as 1."
- question: "What does A* add to Dijkstra?"
  options:
    [
      "Negative costs",
      "A heuristic estimate of the cost still to go",
      "Random choices",
      "Diagonal moves",
    ]
  answer: 1
  explanation: "A* scores each cell by cost so far plus the heuristic, so it heads towards the goal."
- question: "When is a heuristic admissible?"
  options:
    [
      "When it is exact",
      "When it never overestimates the remaining cost",
      "When it is always 0",
      "When it is fast",
    ]
  answer: 1
  explanation: "Never overestimating guarantees A* returns the cheapest path. 0 is admissible too, and gives Dijkstra."
- question: "On a 4-connected grid with costs of at least 1, which heuristic is admissible?"
  options:
    [
      "5 × Manhattan distance",
      "Manhattan distance",
      "Number of mud cells",
      "Square of the distance",
    ]
  answer: 1
  explanation: "Each step changes x or y by one and costs at least 1, so |dx| + |dy| cannot be too high."
```
