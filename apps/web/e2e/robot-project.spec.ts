/**
 * Robot projects (T15.4): a project file with a robot and its sandbox next to the circuit
 * imports in the playground and exports again with the robot intact; a robot saved with the
 * provisional v1 spec is upgraded on import; a broken robot is refused with its path.
 */
import { ROBOT_SPEC_VERSION, robotSpec, twoWheelCar } from "@iotsprout/robot";
import { lineTrack } from "@iotsprout/world/spec";
import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { openPlayground } from "./helpers";

const circuit = {
  version: 1,
  board: "arduino-uno",
  parts: [{ id: "uno", type: "arduino-uno", x: 20, y: 20, rotation: 0, props: {} }],
  wires: [],
  code: "void setup() {}\nvoid loop() {}\n",
};

async function importFile(page: import("@playwright/test").Page, body: object) {
  await page.getByTestId("import-file").setInputFiles({
    name: "car.sprout.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(body)),
  });
}

test("a robot project round-trips through import and export", async ({ page }) => {
  const { errors } = await openPlayground(page);
  const robot = robotSpec.parse(twoWheelCar());
  await importFile(page, { ...circuit, robot, world: lineTrack() });
  await expect(page.locator("#project-name")).toHaveValue("car");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  const saved = JSON.parse(await readFile((await (await download).path())!, "utf8"));
  expect(saved.robot).toEqual(robot);
  expect(saved.world.floor.lines).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("a v1 robot is upgraded on import, a broken one is refused", async ({ page }) => {
  await openPlayground(page);
  await importFile(page, {
    ...circuit,
    robot: { version: 1, chassis: { size: [0.2, 0.03, 0.12], mass: 0.4 } },
  });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  const saved = JSON.parse(await readFile((await (await download).path())!, "utf8"));
  expect(saved.robot.version).toBe(ROBOT_SPEC_VERSION);

  const robot = robotSpec.parse(twoWheelCar());
  await importFile(page, {
    ...circuit,
    robot: { ...robot, joints: [{ ...robot.joints[0], child: "ghost" }] },
  });
  await expect(page.getByTestId("project-message")).toHaveText(
    "That file is not a valid IoTSprout project.",
  );
  await expect(page.getByTestId("import-issues")).toContainText(
    'robot.joints.0.child: Unknown body "ghost"',
  );
});
