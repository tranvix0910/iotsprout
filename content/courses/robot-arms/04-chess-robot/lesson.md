---
title: "A chess robot: from board squares to arm moves"
slug: 04-chess-robot
order: 4
summary: The 5-servo arm plays e2-e4 on a fixed board, turning square names into coordinates and planning a pick, a high carry and a place that never touches the other pieces.
durationMinutes: 45
level: advanced
parts: [servo]
goals:
  - Map a grid of named squares (files and ranks) to robot coordinates
  - Keep the state of the world in the program when there is no camera
  - Plan a pick-and-place that avoids other objects by carrying high
  - Explain the limits of open-loop, scripted recognition
---

A chess robot shows what an arm needs beyond kinematics: knowing _what_ is _where_. Real chess robots look at the board with a camera, recognise the pieces and track the game. This one has no camera, so it uses **scripted recognition**: the program knows the starting position, and since only the robot moves pieces, it can keep the board's state itself. Industrial robots work the same way more often than you might think: parts arrive in fixtures at known places, so the robot never needs to look.

The arm is the one from lesson 2, over the corner of a chessboard it can reach: files c to f, ranks 1 to 4, 25 mm squares. White's e-pawn stands on e2, a pawn on c2 and one on d3, bishops on c1 and f1. The task: play the move **e2-e4** without disturbing anything else.

### Squares to millimetres

A square's name is a **file** (column, a letter) and a **rank** (row, a digit). In the arm's frame the files run toward +z and the ranks toward +x, away from the arm. Square c1's centre is at x 100 mm, z −37.5 mm, and each square is 25 mm. So for a square like "e2":

z = −37.5 + (file − 'c') × 25
x = 100 + (rank − '1') × 25

In C, a `char` is a number: 'e' − 'c' is 2, and '2' − '1' is 1. So e2 is at x 125, z 12.5, and e4 at x 175, z 12.5.

### Planning around the other pieces

A move is the pick-and-place of lesson 2 with one more constraint: the pieces have height, and the arm must not hit the ones between the two squares. The plan:

1. Go above the start square at a safe height (75 mm, higher than any piece).
2. Descend, grip the piece around its middle (14.5 mm for a 29 mm pawn), lift back up.
3. Carry at the safe height to above the target square.
4. Descend, release, rise.

Each line is a straight-line move, so the jaws only ever go up, down, or across at the safe height. Checking for **collisions** this simply (one height above everything) is crude but safe; real planners compute a path around each obstacle.

A chess move is a plan built from square names:

```blocks
title Square names to arm moves
row mv:io:"move e2-e4" -> sq:"square → x, z (mm)" -> plan:"safe height, pick, carry, place" -> ik:"IK per waypoint" -> arm:plant:"arm + pieces"
back plan -> mv "next move"
```

## Step 1: Read the sketch

The sketch reuses lesson 2's `solve`, `moveTo` and `gripTo` unchanged. Two new functions turn squares into coordinates, and `playMove(from, to)` does the four phases above. `setup()` calls `playMove("e2", "e4")` and prints "e2-e4".

Run the start project. The arm moves, but `fileZ` and `rankX` return fixed numbers, so it grabs the wrong place.

**Hint:** The board's dark squares are painted on the floor; the green zone is e4.

## Step 2: Map squares to coordinates

Write the two functions:

```cpp
float fileZ(char file) { return -37.5 + (file - 'c') * 25; }
float rankX(char rank) { return 100 + (rank - '1') * 25; }
```

Run it. The arm reaches over d3 at the safe height, picks the e-pawn, carries it and sets it down on e4. Check your work: the grader checks the pawn is on e4 and the c-pawn is still on c2.

**Hint:** If the arm grabs two files to the left of the pawn, it counts files from 'a': the board corner in reach starts at file c.

## Step 3: Common mistakes, and going further

**Counting from the wrong corner.** `file - 'a'` puts every square two files left: the arm closes on an empty square. Maps between names and coordinates need one agreed origin, written down.

**Carrying too low.** A 20 mm carry height drags the pawn through the d3 pawn on the way: the pieces get knocked over. The grader checks the c-pawn is still on its square.

**Trusting the state blindly.** Scripted recognition fails the moment the world differs from the program's idea of it: a piece slightly off its square, or one the opponent moved. A real chess robot checks the board after every move, with a camera or with reed switches under each square.

**Exercises:**

- Play a second move after e2-e4: d3-d4. Does the carry still clear the pieces?
- Write the board as an array `char board[4][4]` of piece letters, update it in `playMove`, and print it after each move. This is the state a game engine would plan from.
- Capture: put a black piece on e4 first. Remove it to a "graveyard" square off the board, then play the move.

**Hint:** Square names are two characters, file then rank: `playMove("d3", "d4")`.

## Quiz

```yaml
- question: What does scripted recognition mean here?
  options:
    - The program knows where each piece starts and keeps the board's state itself, without a camera
    - A camera reads the board
    - The pieces have barcodes
  answer: 0
  explanation: With fixed starting positions and only the robot moving pieces, the program can track the state on its own.
- question: With c1 at x 100, z −37.5 and 25 mm squares, where is e4?
  options:
    - x 175, z 12.5
    - x 150, z 37.5
    - x 125, z 12.5
  answer: 0
  explanation: Rank 4 is three squares out (100 + 75) and file e two files over (−37.5 + 50).
- question: Why does the arm carry the piece at 75 mm?
  options:
    - To clear every piece on the board, so the carry cannot hit one
    - Because the servos are faster up there
    - To see the board
  answer: 0
  explanation: One safe height above the tallest object keeps a straight carry collision-free without computing a path around each piece.
- question: When does scripted recognition fail?
  options:
    - When the real board differs from the program's state, such as a piece moved by a person
    - When the arm moves slowly
    - Never
  answer: 0
  explanation: The program cannot see. Anything it did not do itself is invisible to it.
```
