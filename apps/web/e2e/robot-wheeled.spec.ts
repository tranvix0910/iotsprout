/**
 * Wheeled robots (T15.13): each robot type page opens its starter project, Run drives the robot
 * in the Sandbox and the telemetry shows it moving the way the starter promises. Needs
 * COMPILER_URL (the compiler service), like the other Run tests.
 */
import { ROBOT_TYPES } from "@iotsprout/robot/robot-types";
import { expect, test, type Page } from "@playwright/test";

const slow = { timeout: 60_000 };
const num = async (page: Page, id: string) =>
  parseFloat(await page.locator(`[data-telemetry="${id}"]`).innerText());

/** What the robot must do in its first seconds, from the telemetry. */
type Check = (page: Page, start: { x: number; z: number; heading: number }) => Promise<void>;

const moved =
  (metres: number): Check =>
  async (page, s) => {
    await expect
      .poll(
        async () => Math.hypot((await num(page, "x")) - s.x, (await num(page, "z")) - s.z),
        slow,
      )
      .toBeGreaterThan(metres);
  };
const turned =
  (degrees: number): Check =>
  async (page, s) => {
    await expect
      .poll(async () => {
        const d = (await num(page, "heading")) - s.heading;
        return Math.abs(((d + 540) % 360) - 180);
      }, slow)
      .toBeGreaterThan(degrees);
  };

const CASES: { id: string; serial?: RegExp; checks: Check[] }[] = [
  { id: "W1", serial: /side 2/, checks: [moved(0.3), turned(60)] },
  { id: "W2", serial: /spin right/, checks: [moved(0.3), turned(60)] },
  { id: "W12", serial: /bump/, checks: [moved(0.4), turned(30)] },
  { id: "W13", serial: /TAG D0D0D0D0/, checks: [moved(0.4)] },
  { id: "A1", checks: [moved(0.4), turned(45)] },
  { id: "A2", serial: /left \d+ right \d+/, checks: [moved(0.4), turned(45)] },
  { id: "A3", checks: [moved(0.5)] },
];

test.describe("wheeled starter projects", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(300_000);

  for (const c of CASES) {
    const r = ROBOT_TYPES.find((t) => t.id === c.id)!;
    test(`${c.id} ${r.name}: the page opens a starter that drives in the sandbox`, async ({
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
      const start = {
        x: await num(page, "x"),
        z: await num(page, "z"),
        heading: await num(page, "heading"),
      };
      for (const check of c.checks) await check(page, start);
      if (c.serial) await expect(page.getByTestId("serial")).toContainText(c.serial, slow);
      expect(errors).toEqual([]);
    });
  }
});

test("the wheeled robot pages link their course", async ({ page }) => {
  for (const id of ["W1", "W12", "W13"]) {
    const r = ROBOT_TYPES.find((t) => t.id === id)!;
    await page.goto(`/robotics/${r.slug}`);
    const slug = id === "W1" ? "self-driving-basics" : "robot-vacuum-and-agv";
    await expect(page.getByRole("main").locator(`a[href="/courses/${slug}"]`)).toBeVisible();
  }
});
