import { addPart, emptyRobot, linkPart, wireInputs, withBattery } from "./edit";

/** The W1 2WD car, built the way a learner does it in the builder. */
export function buildCar() {
  const plateAdd = addPart(emptyRobot("Built car"), { part: "chassis-2wd" });
  const plate = plateAdd.id;
  const left = addPart(plateAdd.robot, {
    part: "motor-tt",
    onto: { part: plate, snap: "motor-left" },
  });
  const mL = left.id;
  const right = addPart(left.robot, {
    part: "motor-tt",
    onto: { part: plate, snap: "motor-right" },
  });
  const mR = right.id;
  let r = right.robot;
  r = addPart(r, { part: "wheel-65", onto: { part: mL, snap: "shaft-left" } }).robot;
  r = addPart(r, { part: "wheel-65", onto: { part: mR, snap: "shaft-right" } }).robot;
  r = addPart(r, { part: "caster-ball", onto: { part: plate, snap: "caster" } }).robot;
  r = addPart(r, { part: "battery-aa-4", onto: { part: plate, snap: "top" } }).robot;
  r = linkPart(r, mL, { motor: "m1", driver: "l298n1", channel: "A" });
  r = linkPart(r, mR, { motor: "m2", driver: "l298n1", channel: "B" });
  return { robot: wireInputs(withBattery(r)), plate, mL, mR };
}
