# Course content

Courses live here as plain files: Markdown for the text, JSON for circuits and checks. The
layout is format-neutral on purpose, so the lesson UI can map it into MDX (or anything else)
without rewriting the content. `packages/content` loads and validates every file, and its
tests grade every lesson in the simulator.

```
content/courses/
  <course>/
    course.json
    <NN-lesson>/
      lesson.md          text: frontmatter, steps, quiz
      start.json         project the learner opens
      solution.json      finished project, including the final code
      checkpoints.json   checks that "Check my work" runs at the end of the lesson
      steps/<N>.json     optional checks for step N only
      variants/*.json    wrong (or surprisingly fine) versions, used by tests only
      *.hex, *.sha256    firmware compiled from each project's code, and the code's hash
```

## course.json

```json
{
  "title": "...",
  "slug": "arduino-basics",
  "summary": "...",
  "level": "beginner",
  "lessons": ["01-blink", "02-digital-output"]
}
```

`slug` equals the folder name; `lessons` lists lesson folder names in order. Schema: `Course`
in `packages/content/src/index.ts`.

## lesson.md

YAML frontmatter (schema `LessonMeta`):

| Field             | Meaning                                              |
| ----------------- | ---------------------------------------------------- |
| `title`           | Shown as the lesson heading                          |
| `slug`            | Same as the folder name                              |
| `order`           | Position in the course, from 1                       |
| `summary`         | One sentence for the course page                     |
| `durationMinutes` | Rough time to finish                                 |
| `level`           | `beginner`, `intermediate` or `advanced`             |
| `parts`           | Part types used, besides the board (circuit `PARTS`) |
| `goals`           | What the learner can do afterwards                   |

The body has three kinds of section, in this order:

1. **Intro**: any Markdown before the first `##` heading.
2. **Steps**: `## Step N: <title>`, numbered from 1 with no gaps. Each step says what to do,
   why it works, and what the learner should see, and ends with a paragraph that starts with
   `**Hint:**`. The hint is meant to be hidden until the learner asks for it (T7.6).
3. **Quiz**: `## Quiz` holding one ` ```yaml ` block, a list of
   `{ question, options, answer, explanation }`. `answer` is the 0-based index of the right
   option, or a list of indexes for a multiple-choice question where the learner must tick
   exactly those (schema `QuizQuestion`). Scores are stored with the learner's progress.

No other `##` headings are allowed; use `###` or bold text inside a step.

### Embeds

Two embeds work anywhere in the intro or a step. They can only point inside the lesson
folder, and `packages/content` fails the build when one points at something missing.

- **Wiring image**: `![alt text](images/<name>.svg)`. The file lives in the lesson's
  `images/` folder; `.svg`, `.png`, `.jpg` and `.webp` are allowed, up to 300 kB. Always
  write alt text that says what the picture shows, for learners who cannot see it. Images
  from anywhere else, including web addresses, are not shown.
- **Inline simulator**: a fenced block with the language `simulator` and one line naming a
  project of the lesson: `start`, `solution` or `variants/<name>`. It shows that circuit
  with a "Run this example" button that runs its precompiled `.hex` (so run
  `build-content` after changing its code). It is separate from the learner's playground,
  and nothing the learner does in it is saved.

  ````md
  ```simulator
  solution
  ```
  ````

Raw HTML is never rendered, so there is no other way to embed anything.

Mapping to MDX: frontmatter → MDX frontmatter; each step → one step of the lesson player;
the `**Hint:**` paragraph → a hint component; the quiz YAML → `<Quiz/>` props.
`parseLessonMarkdown` in `packages/content` already does this split and returns
`{ meta, intro, steps: [{ number, title, body }], quiz }`.

## Projects: start.json and solution.json

Both are circuit `Project` files (`packages/circuit/src/schema.ts`), the same format the
editor saves. `start.json` is what the learner opens: the parts placed, some wires done, and
starter code with comments saying which step fills in what. `solution.json` is the finished
lesson and can be loaded by a "Show solution" button. Every step of a lesson uses the same
start project; the learner keeps building on their own work.

## Checkpoints

`checkpoints.json` and `steps/<N>.json` are `Checkpoints` (`packages/circuit/src/checkpoints.ts`):
`runMs`, scripted `inputs` such as button presses or knob turns, and `rules`. Every rule has a
`label` written for the learner, which the checklist shows instead of the generated text.
`grade(project, hex, checkpoints)` from `@iotsprout/grader` runs them.

"Check my work" in the lesson player runs `steps/<N>.json` on step N, and the lesson's
`checkpoints.json` on the last step. The learner has to pass a step's checks before Next
(and later steps) unlock; steps with nothing to check unlock at once.

Sketches that include `IoTSproutMQTT.h` are graded against an in-memory broker. Their
checkpoints can send messages as a dashboard would (an input `{ atMs, topic, payload,
retain? }`) and check what the sketch did with the rules `mqttPublishes` (`topic`, optional
`text`, `retain`, `withinMs`) and `mqttSubscribes` (`topic`). Topics are written as the sketch
writes them, relative to the learner's space. See `iot-with-mqtt` for examples.

A step file exists only where a step has something to check on its own, usually the wiring.
Steps without one are checked by the lesson's `checkpoints.json` at the end.

**Accept every correct solution.** Rules that look at fixed moments (`pinStateAfter`,
`partState` with `afterMs`) fail a correct sketch that uses other delays. When the lesson
lets the learner pick timings, use the timing-tolerant rules instead:

- `pinPeriod`: the pin repeats with a period between `minMs` and `maxMs`
  (`{ type: pinPeriod, pin: D13, minMs: 100, maxMs: 2000, cycles: 2 }`).
- `sequence`: the circuit goes through `steps` in order, each lasting between its `minMs`
  and `maxMs`. A step lists `parts` (`{ led1: { lit: true } }`) and/or `pins` that are
  `high`, `low` or `toggling` (PWM or `tone()`). Make consecutive steps exclude each other,
  e.g. "only LED 1 on" then "only LED 2 on". `fromMs` starts watching later, e.g. after a
  scripted button press.

Add a `variants/*.json` with `expect: "pass"` for each valid alternative you know of (other
delays, the Arduino IDE's own example), so tests prove it passes.

### Robot lessons

A robot lesson's projects carry a `robot` (RobotSpec, `packages/robot`) and a `world`
(WorldSpec, `packages/world`) next to the circuit, as saved robot projects do. Its checkpoints
may use the world rules, which run the sketch, the device models and the 3D physics together
headless (`@iotsprout/grader/world`, the same lockstep as the Sandbox tab):

| Rule             | Passes when                                                                |
| ---------------- | -------------------------------------------------------------------------- |
| `reachZone`      | the robot gets into goal zone `zone` (and is still there with `stay`)      |
| `withinTime`     | it first reaches `zone` between `minMs` and `maxMs`                        |
| `noCollision`    | it never touches a wall, obstacle, gate or sign after `fromMs`             |
| `followLine`     | `point` stays within `tolerance` of a floor line `minShare` of the time    |
| `pathError`      | its path stays within `maxMean` (and `maxError`) of `path` or the line     |
| `holdAltitude`   | its height stays within `tolerance` of `altitude` from `fromMs` to `toMs`  |
| `maxTilt`        | pitch and roll stay within `maxDeg`                                        |
| `hover`          | it stays within `radius` of a spot and `tolerance` of `altitude`           |
| `passGates`      | it passes through `gates` (in order unless `ordered: false`)               |
| `servoAngle`     | joint `joint` is at `angle` ± `tolerance` at `afterMs` or the end          |
| `objectInZone`   | movable `object` is in `zone` at the end (or ever, with `atEnd: false`)    |
| `drawingMatches` | the pen's trace (or `tool`'s marks) matches `target` (precision, coverage) |
| `stayAfloat`     | it never sinks below the water level by more than `margin` or capsizes     |
| `depthHold`      | its depth below the water stays within `tolerance` of `depth`              |
| `batteryLeft`    | at least `minPercent` of the battery is left at the end                    |
| `coverage`       | the robot's footprint (`radius`) swept `minShare` of zone `zone`'s cells   |

Give the checkpoints a `world` (a sample id like `"line-track"`, or a whole WorldSpec) so the
lesson grades in its own sandbox whatever the learner changes in theirs, and a `seed` if the
sensor noise should differ from the playground's default of 1. Every rule's options are in
`packages/circuit/src/checkpoints.ts`. See `self-driving-basics/01-line-follower` for an
example: wiring checks per step, and `followLine`, `withinTime` and `noCollision` at the end.

## variants/

Each variant is `{ about, expect, failing, reasonIncludes, warnings, project }` (schema
`Variant`). It is a copy of the solution with one typical mistake (no pull-up, LED backwards,
wrong pin). Tests prove the checkpoints fail it, with the listed rule labels failing and the
listed text in the reasons. A few variants have `expect: "pass"` to show that an equivalent
circuit is accepted, e.g. the resistor on the other side of the LED. `warnings` lists the
`checkCircuit()` warnings the variant must raise. The UI does not need these files.

## Firmware: *.hex and *.sha256

Every project with code (start, solution, variants) has a `.hex` compiled by the real
compiler and a `.sha256` of the code it was built from, so tests and CI grade lessons without
a compiler. A test fails when a hash does not match the code. After editing any code, start
the compiler and run:

```bash
node scripts/build-content.mjs http://127.0.0.1:8010   # add --force to rebuild everything
```

## Writing style

English, for complete beginners. Short sentences. Bold a new term and explain it the first
time it appears. Teach the electronics, not just the code: why a part is there and what
happens to the voltage or current.
