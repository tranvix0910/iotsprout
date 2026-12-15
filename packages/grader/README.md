# @iotsprout/grader

Checks a learner's project against a lesson's checkpoint rules (see
`packages/circuit/src/checkpoints.ts`).

```ts
import { parseCheckpoints } from "@iotsprout/circuit";
import { grade } from "@iotsprout/grader";

const { passed, results } = grade(project, hex, parseCheckpoints(frontmatter.checkpoints));
// results: [{ description, passed, reason }, ...]
```

`grade` loads the compiled HEX into sim-core, connects it to the circuit with `CircuitGlue`, runs
for `runMs` of simulated time (re-resolving the circuit every simulated millisecond and applying
scripted `inputs` such as button presses), then evaluates each rule. It uses only simulated
time, so the same project always gets the same result.

`CircuitGlue` is the reusable sim-core ↔ circuit glue: call `glue.sync(project)` between
`runner.runFor` slices to get part states and feed input levels and analog voltages back to
the board.

Fixtures in `test/fixtures` are correct and incorrect lesson solutions compiled by the real
toolchain (`scripts/build-fixtures.sh <url> packages/grader/test/fixtures`).
