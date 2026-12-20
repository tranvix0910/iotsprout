/**
 * Advanced robots (T15.27–T15.29): each starter opens from its /robotics page, compiles, runs in
 * the sandbox and does what the page promises, read from robot 0's telemetry: the lidar car
 * leaves its corner for the goal across the room, the camera car drives round the lane loop,
 * the platoon leader and the crossroads car drive east, and the swarm leader climbs. Needs
 * COMPILER_URL, like the other Run tests.
 */
import { ROBOT_TYPES } from "@iotsprout/robot/robot-types";
import { expect, test, type Page } from "@playwright/test";

const slow = { timeout: 150_000 };
const num = async (page: Page, id: string) =>
  parseFloat(await page.locator(`[data-telemetry="${id}"]`).innerText());

const CASES: { id: string; example: string; serial: RegExp; id_: string; min: number }[] = [
  // Starts at x = −1.5 and plans round the half wall to the goal at x = 1.5.
  { id: "A8", example: "robot-lidar-map", serial: /path \d+/, id_: "x", min: -0.5 },
  // Starts mid-way along the bottom straight at x = 0 and follows the lane east.
  { id: "A9", example: "robot-lane-camera", serial: /error/, id_: "x", min: 0.8 },
  // The leader starts at x = −2.4 and drives a speed plan east.
  { id: "A13", example: "robot-platoon", serial: /car 0/, id_: "x", min: -1 },
  // Drone 0 takes off and holds about 1 m.
  { id: "D13", example: "drone-swarm", serial: /./, id_: "y", min: 0.6 },
];

test.describe("advanced robot starter projects", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(300_000);

  for (const c of CASES) {
    const r = ROBOT_TYPES.find((t) => t.id === c.id)!;
    test(`${c.id} ${r.name}: the page opens a starter that works in the sandbox`, async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`/robotics/${r.slug}`);
      await expect(page.getByText("coming in a later release")).toHaveCount(0);
      await page.getByTestId("open-starter").click();
      await expect(page).toHaveURL(new RegExp(`example=${c.example}`));
      await page.getByRole("tab", { name: "Sandbox" }).click();
      await page.getByText("Top-down 2D", { exact: true }).click();
      await page.getByRole("button", { name: "Run" }).click();
      await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 120_000 });
      await expect(page.getByTestId("telemetry")).toBeVisible(slow);
      await expect.poll(() => num(page, c.id_), slow).toBeGreaterThan(c.min);
      await expect(page.getByTestId("serial")).toContainText(c.serial, slow);
      expect(errors).toEqual([]);
    });
  }
});

test("the crossroads starter runs: car 0 crosses and tells car 1 the box is clear", async ({
  page,
}) => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(300_000);
  await page.goto("/playground?example=robot-crossroads");
  await page.getByRole("tab", { name: "Sandbox" }).click();
  await page.getByText("Top-down 2D", { exact: true }).click();
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 120_000 });
  await expect.poll(() => num(page, "x"), slow).toBeGreaterThan(1);
  await expect(page.getByTestId("serial")).toContainText("clear", slow);
});

test("A12 behaviour cloning: record, train and let the model drive from the page", async ({
  page,
}) => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(300_000);
  const r = ROBOT_TYPES.find((t) => t.id === "A12")!;
  await page.goto(`/robotics/${r.slug}`);
  await expect(page.getByText("coming in a later release")).toHaveCount(0);
  await page.getByTestId("open-starter").click();
  await expect(page).toHaveURL(/example=robot-behaviour-cloning/);
  await page.getByRole("tab", { name: "Sandbox" }).click();
  await page.getByText("Top-down 2D", { exact: true }).click();
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 120_000 });
  // Record the lane keeper's own driving.
  await page.getByTestId("cloning-record").check();
  await expect
    .poll(
      async () => Number(await page.getByTestId("cloning-samples").getAttribute("data-count")),
      slow,
    )
    .toBeGreaterThan(40);
  await page.getByTestId("cloning-record").uncheck();
  await page.getByTestId("cloning-train").click();
  await expect(page.getByTestId("cloning-model")).toContainText("256 weights");
  // The model takes the wheel: the car says so and keeps going round the lane.
  await page.getByTestId("cloning-drive").check();
  await expect(page.getByTestId("serial")).toContainText("following drive/cmd", slow);
  const x0 = await num(page, "x");
  await expect.poll(() => num(page, "x"), slow).not.toBeCloseTo(x0, 1);
});

test("the advanced robot pages link their courses", async ({ page }) => {
  for (const [id, course] of [
    ["A8", "lidar-maps-and-cameras"],
    ["A9", "lidar-maps-and-cameras"],
    ["A13", "multi-robot-systems"],
    ["D13", "multi-robot-systems"],
    ["A12", "swarms-and-machine-learning"],
  ] as const) {
    const r = ROBOT_TYPES.find((t) => t.id === id)!;
    await page.goto(`/robotics/${r.slug}`);
    await expect(page.getByTestId("open-starter")).toBeVisible();
    await expect(page.getByRole("main").locator(`a[href="/courses/${course}"]`)).toBeVisible();
  }
});
