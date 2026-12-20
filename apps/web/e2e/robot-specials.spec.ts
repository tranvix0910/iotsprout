/**
 * Special robots (T15.33): each starter opens from its /robotics page, compiles, runs in the
 * sandbox and moves as the page promises, read from the telemetry: the climber goes up the wall,
 * the cable climber up the cable, the sphere rolls to its target, the snake slithers forward,
 * the exoskeleton lifts the forearm, the hand closes on the ball. Needs COMPILER_URL, like the
 * other Run tests.
 */
import { ROBOT_TYPES } from "@iotsprout/robot/robot-types";
import { expect, test, type Page } from "@playwright/test";

const slow = { timeout: 150_000 };
const num = async (page: Page, id: string) =>
  parseFloat(await page.locator(`[data-telemetry="${id}"]`).innerText());

type Check = (page: Page) => Promise<void>;

/** A telemetry value passes `min` (or stays below `max`) at some point. */
const reaches =
  (id: string, min: number): Check =>
  async (page) => {
    await expect.poll(() => num(page, id), slow).toBeGreaterThan(min);
  };
/** A servo input's pulse width passes `us`. */
const servoPast = reaches;

const CASES: { id: string; serial: RegExp; checks: Check[] }[] = [
  // The chassis centre starts 0.1 m up and climbs to about 0.9 m.
  { id: "X1", serial: /top/, checks: [reaches("y", 0.8)] },
  { id: "X2", serial: /top/, checks: [reaches("y", 1.4)] },
  { id: "X3", serial: /stopped/, checks: [reaches("x", 1.4)] },
  { id: "X4", serial: /slither/, checks: [reaches("x", 1)] },
  // 225° on the 270° servo, written as 150 on Servo.h's 0–180 scale: about 2047 µs.
  { id: "X5", serial: /assist/, checks: [servoPast("in-servo1", 1900)] },
  // The fingers close past 150° (about 2090 µs on 544–2400 µs) and stop on the ball.
  { id: "X6", serial: /gripped/, checks: [servoPast("in-servo2", 2050)] },
];

test.describe("special robot starter projects", () => {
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
      await expect(page.getByTestId("serial")).toContainText(c.serial, slow);
      expect(errors).toEqual([]);
    });
  }
});

test("the special robot pages link the Special robots course", async ({ page }) => {
  for (const r of ROBOT_TYPES.filter((t) => t.group === "X")) {
    await page.goto(`/robotics/${r.slug}`);
    await expect(page.getByTestId("open-starter")).toBeVisible();
    await expect(page.getByRole("main").locator('a[href="/courses/special-robots"]')).toBeVisible();
  }
});

test("the 3D view draws the wall climber on its wall", async ({ page }) => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(240_000);
  await page.goto("/playground?example=robot-wall-climber");
  await expect(page.locator('[data-part="uno"] wokwi-arduino-uno')).toBeVisible(slow);
  await page.getByRole("tab", { name: "Sandbox" }).click();
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.locator('[data-view="3d"] canvas')).toBeVisible(slow);
  await expect.poll(() => num(page, "y"), slow).toBeGreaterThan(0.3);
  await expect(page.getByTestId("no-webgl")).toHaveCount(0);
});
