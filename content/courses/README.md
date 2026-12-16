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
   option (schema `QuizQuestion`).

No other `##` headings are allowed; use `###` or bold text inside a step.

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

Sketches that include `IoTSproutMQTT.h` are graded against an in-memory broker. Their
checkpoints can send messages as a dashboard would (an input `{ atMs, topic, payload,
retain? }`) and check what the sketch did with the rules `mqttPublishes` (`topic`, optional
`text`, `retain`, `withinMs`) and `mqttSubscribes` (`topic`). Topics are written as the sketch
writes them, relative to the learner's space. See `iot-with-mqtt` for examples.

A step file exists only where a step has something to check on its own, usually the wiring.
Steps without one are checked by the lesson's `checkpoints.json` at the end.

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
