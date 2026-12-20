/**
 * Arms and machines (T15.17): each starter opens from its /robotics page, compiles, runs in the
 * sandbox and does what the page promises, read from the telemetry: the arm's cube lands in its
 * box, the plotter's pen draws, the CNC cuts, the printer lays filament, the conveyor sorts, the
 * turret fires. Needs COMPILER_URL, like the other Run tests.
 */
import { ROBOT_TYPES } from "@iotsprout/robot/robot-types";
import { expect, test, type Page } from "@playwright/test";

const slow = { timeout: 150_000 };
const text = (page: Page, id: string) => page.locator(`[data-telemetry="${id}"]`).innerText();
const xyz = async (page: Page, id: string) => (await text(page, id)).split(",").map(parseFloat);
const marks = async (page: Page, tool: string) =>
  parseInt((await text(page, `marks-${tool}`)).split(", ")[1]!, 10);

type Check = (page: Page) => Promise<void>;

/** An object ends inside a box on the floor, [x0, x1] × [z0, z1]. */
const objectIn =
  (id: string, [x0, x1]: [number, number], [z0, z1]: [number, number]): Check =>
  async (page) => {
    await expect
      .poll(async () => {
        const [x, , z] = await xyz(page, `obj-${id}`);
        return x! >= x0 && x! <= x1 && z! >= z0 && z! <= z1;
      }, slow)
      .toBe(true);
  };
/** A tool has made at least `n` mark points. */
const marked =
  (tool: string, n: number): Check =>
  async (page) => {
    await expect.poll(() => marks(page, tool), slow).toBeGreaterThan(n);
  };
const inputMoves =
  (id: string): Check =>
  async (page) => {
    const loc = page.locator(`[data-telemetry="in-${id}"]`);
    await expect(loc).toBeVisible(slow);
    const a = await loc.innerText();
    await expect.poll(() => loc.innerText(), slow).not.toBe(a);
  };

const CASES: { id: string; serial?: RegExp; checks: Check[] }[] = [
  { id: "R1", serial: /side 4/, checks: [marked("laser", 200)] },
  { id: "R2", serial: /point 3/, checks: [inputMoves("servo1")] },
  { id: "R3", serial: /placed/, checks: [objectIn("cube", [0.115, 0.185], [-0.115, -0.045])] },
  { id: "R4", serial: /moved/, checks: [objectIn("part", [0.125, 0.195], [0.045, 0.115])] },
  { id: "R5", serial: /square done/, checks: [marked("pen", 300)] },
  { id: "R6", serial: /G1 Y40/, checks: [marked("spindle", 20)] },
  { id: "R7", serial: /layer 2/, checks: [marked("hotend", 300)] },
  { id: "R8", serial: /circle done/, checks: [inputMoves("servo1"), marked("pointer", 50)] },
  { id: "R9", serial: /red/, checks: [objectIn("red1", [0.06, 0.2], [0.05, 0.17])] },
  { id: "R10", serial: /fired 1/, checks: [objectIn("launcher:ball1", [0.7, 1.3], [-0.3, 0.3])] },
  { id: "R13", serial: /e2-e4/, checks: [objectIn("e2", [0.162, 0.188], [0, 0.025])] },
];

test.describe("arm and machine starter projects", () => {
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
      await expect(page).toHaveURL(new RegExp(`example=${r.example}`));
      await expect(page.locator('[data-part="uno"] wokwi-arduino-uno')).toBeVisible(slow);
      await page.getByRole("tab", { name: "Sandbox" }).click();
      await page.getByText("Top-down 2D", { exact: true }).click();
      await page.getByRole("button", { name: "Run" }).click();
      await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 120_000 });
      await expect(page.getByTestId("telemetry")).toBeVisible(slow);
      for (const check of c.checks) await check(page);
      if (c.serial) await expect(page.getByTestId("serial")).toContainText(c.serial, slow);
      expect(errors).toEqual([]);
    });
  }
});

test("the arm and machine pages link their courses", async ({ page }) => {
  for (const [id, course] of [
    ["R3", "robot-arms"],
    ["R5", "machines-plotter-cnc-printer"],
    ["R8", "robot-arms"],
    ["R9", "conveyor-and-sorting"],
    ["R10", "machines-plotter-cnc-printer"],
  ] as const) {
    const r = ROBOT_TYPES.find((t) => t.id === id)!;
    await page.goto(`/robotics/${r.slug}`);
    await expect(page.getByRole("main").locator(`a[href="/courses/${course}"]`)).toBeVisible();
  }
});

test("the 3D view draws the plotter's ink on the paper", async ({ page }) => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(240_000);
  await page.goto("/playground?example=robot-plotter");
  await expect(page.locator('[data-part="uno"] wokwi-arduino-uno')).toBeVisible(slow);
  await page.getByRole("tab", { name: "Sandbox" }).click();
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.locator('[data-view="3d"] canvas')).toBeVisible(slow);
  await expect.poll(() => marks(page, "pen"), slow).toBeGreaterThan(50);
  await expect(page.getByTestId("no-webgl")).toHaveCount(0);
});
