import { Checkpoints, type Project } from "@iotsprout/circuit";
import { gatesProject } from "../robot/droneSamples";
import { raceProject, sumoProject } from "../robot/competitionSamples";
import { COMPETITIONS, type Competition } from "./list";

/*
 * What the server grades for each competition (server only: it pulls in the robots and the
 * arenas). A submission is only the learner's code: it runs in the official circuit, robot and
 * arena, so a run cannot bring a lighter robot, stronger motors or an easier track. Every
 * rule must pass; the leaderboard time is the value of the `score` rule, lower is better.
 */

interface Official {
  project: () => Project;
  checkpoints: Checkpoints;
  /** The rule whose value (ms) is the time. */
  score: "pushOut" | "lapTime";
}

const runMs = (id: Competition["id"]) => COMPETITIONS.find((c) => c.id === id)!.runMs;

export const OFFICIAL: Record<Competition["id"], Official> = {
  sumo: {
    project: () => sumoProject(),
    score: "pushOut",
    checkpoints: Checkpoints.parse({
      runMs: runMs("sumo"),
      rules: [
        { type: "pushOut", object: "opponent", zone: "ring", label: "The opponent is pushed out" },
        { type: "stayInZone", zone: "ring", label: "Your robot stays in the ring" },
      ],
    }),
  },
  "line-race": {
    project: () => raceProject(),
    score: "lapTime",
    checkpoints: Checkpoints.parse({
      runMs: runMs("line-race"),
      rules: [
        {
          type: "lapTime",
          start: "start",
          zones: ["half"],
          finish: "finish",
          // The PD starter strays up to ~15 cm in the hairpin; cutting the infield goes far more.
          maxOffLine: 0.2,
          label: "One full lap",
        },
      ],
    }),
  },
  "gate-race": {
    project: () => gatesProject(),
    score: "lapTime",
    checkpoints: Checkpoints.parse({
      runMs: runMs("gate-race"),
      rules: [
        {
          type: "lapTime",
          gates: ["g1", "g2", "g3"],
          finish: "pad",
          label: "Through the three gates to the pad",
        },
        { type: "noCollision", label: "No gate touched" },
      ],
    }),
  },
};
