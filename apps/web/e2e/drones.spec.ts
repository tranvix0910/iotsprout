/**
 * Drones (T15.21): each starter opens from its /robotics page, compiles for the Nano, runs in
 * the sandbox and really flies: the rig levels its bar, the quads climb to their height and
 * stay level, the gates quad heads down the course, the delivery drone opens its hook, the
 * hexacopter survives its motor failure, the tricopter and the coax turn on command and the
 * blimp flies its first leg. Needs COMPILER_URL with the VL53L0X library.
 */
import { expect, test, type Page } from "@playwright/test";

/** Several telemetry rows in one read: on a busy CI runner each read can take a while. */
const read = (page: Page, ids: string[]) =>
  page.evaluate(
    (ids) =>
      Object.fromEntries(
        ids.map((id) => [
          id,
          parseFloat(document.querySelector(`[data-telemetry="${id}"]`)?.textContent ?? "NaN"),
        ]),
      ),
    ids,
  );

async function openAndRun(page: Page, slug: string, example: string) {
  await page.goto(`/robotics/${slug}`);
  const open = page.getByTestId("open-starter");
  await expect(open).toHaveAttribute("href", `/playground?example=${example}`);
  await open.click();
  await expect(page.locator('[data-part="nano"] wokwi-arduino-nano')).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("tab", { name: "Sandbox" }).click();
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 90_000 });
  await expect(page.getByTestId("telemetry")).toBeVisible({ timeout: 30_000 });
}

/** Polls telemetry until `done` holds, returning the last read. */
async function until(
  page: Page,
  ids: string[],
  done: (t: Record<string, number>) => boolean,
  timeout = 150_000,
) {
  let last: Record<string, number> = {};
  await expect
    .poll(
      async () => {
        last = await read(page, ids);
        return done(last);
      },
      { timeout, intervals: [1000] },
    )
    .toBe(true);
  return last;
}

test.describe("drone starters fly", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(300_000);

  test("test rig: the bar lifts off its stop and holds level", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await openAndRun(page, "gimbal-test-rig", "drone-gimbal-rig");
    // The bar starts on its 45° stop; after arming the PID brings it level.
    const t = await until(page, ["time", "roll"], (t) => t.time! > 5 && Math.abs(t.roll!) < 5);
    expect(Math.abs(t.roll!)).toBeLessThan(5);
    expect(errors).toEqual([]);
  });

  test("quadcopter: climbs to 1 m and hovers level", async ({ page }) => {
    await openAndRun(page, "quadcopter", "drone-quad-hover");
    const t = await until(page, ["time", "y", "pitch", "roll"], (t) => t.time! > 7);
    expect(t.y).toBeGreaterThan(0.85);
    expect(t.y).toBeLessThan(1.15);
    expect(Math.abs(t.pitch!)).toBeLessThan(10);
    expect(Math.abs(t.roll!)).toBeLessThan(10);
  });

  test("position-hold quad: heads down the gates course past gate 1", async ({ page }) => {
    await openAndRun(page, "position-hold-quadcopter", "drone-quad-gates");
    // Gate 1 is 2 m ahead; the quad climbs to 1.1 m and flies through it.
    const t = await until(page, ["x", "y", "pitch", "roll"], (t) => t.x! > 2.5);
    expect(t.y).toBeGreaterThan(0.6);
    expect(Math.abs(t.roll!)).toBeLessThan(20);
  });

  test("delivery drone: flies to the target and opens the hook", async ({ page }) => {
    await openAndRun(page, "delivery-drone", "drone-delivery");
    // The hook servo's pulse jumps from about 544 µs (closed) to about 2400 µs (open).
    const t = await until(page, ["x", "in-servo1"], (t) => t["in-servo1"]! > 1900, 200_000);
    expect(t.x).toBeGreaterThan(3.3);
    expect(t.x).toBeLessThan(4.7);
  });

  test("hexacopter: survives the motor failure and lands upright", async ({ page }) => {
    await openAndRun(page, "hexacopter", "drone-hexa-failure");
    await until(page, ["time", "y"], (t) => t.time! > 6 && t.y! > 0.85);
    // Motor 1 stops at 8 s; by 13 s it is down on its skids, upright.
    const t = await until(page, ["time", "y", "pitch", "roll"], (t) => t.time! > 13);
    expect(t.y).toBeLessThan(0.2);
    expect(Math.abs(t.pitch!)).toBeLessThan(10);
    expect(Math.abs(t.roll!)).toBeLessThan(10);
  });

  test("tricopter: hovers and turns 90° left on its tail servo", async ({ page }) => {
    await openAndRun(page, "tricopter", "drone-tricopter");
    await until(page, ["time", "y"], (t) => t.time! > 6 && t.y! > 0.85);
    // The turn starts at 8 s; by 15 s the nose points 90° left (heading +90).
    const t = await until(page, ["time", "heading", "y"], (t) => t.time! > 15);
    expect(Math.abs(t.heading! - 90)).toBeLessThan(10);
    expect(t.y).toBeGreaterThan(0.85);
  });

  test("coaxial drone: hovers level, then yaws 90° on the rotor speed difference", async ({
    page,
  }) => {
    await openAndRun(page, "coaxial-drone", "drone-coaxial");
    const hover = await until(page, ["time", "y", "pitch", "roll"], (t) => t.time! > 7);
    expect(hover.y).toBeGreaterThan(0.85);
    expect(Math.max(Math.abs(hover.pitch!), Math.abs(hover.roll!))).toBeLessThan(10);
    const t = await until(page, ["time", "heading"], (t) => t.time! > 15);
    expect(Math.abs(t.heading! - 90)).toBeLessThan(15);
  });

  test("blimp: climbs to 1.5 m and flies its first leg east", async ({ page }) => {
    await openAndRun(page, "blimp", "drone-blimp");
    // Leg 1 runs east (+x) from 2 to 12 s at about 0.75 m/s, at 1.5 m.
    const t = await until(page, ["time", "x", "y"], (t) => t.time! > 14, 200_000);
    expect(t.x).toBeGreaterThan(5);
    expect(t.y).toBeGreaterThan(1.2);
    expect(t.y).toBeLessThan(1.8);
  });
});

test("the drone pages link their courses and starters", async ({ page }) => {
  for (const [slug, courses] of [
    ["gimbal-test-rig", ["drone-basics"]],
    ["quadcopter", ["drone-basics", "multirotor-flight-control"]],
    ["position-hold-quadcopter", ["multirotor-flight-control"]],
    ["hexacopter", ["multirotor-flight-control"]],
    ["delivery-drone", ["multirotor-flight-control"]],
    ["tricopter", ["multirotor-flight-control"]],
    ["coaxial-drone", ["multirotor-flight-control"]],
    ["blimp", ["drones-first-flights"]],
  ] as const) {
    await page.goto(`/robotics/${slug}`);
    await expect(page.getByTestId("open-starter")).toBeVisible();
    await expect(page.getByText("coming in a later release")).toHaveCount(0);
    for (const c of courses)
      await expect(page.getByRole("main").locator(`a[href="/courses/${c}"]`)).toBeVisible();
  }
});

test.describe("a drone lesson", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(300_000);

  test("Check my work fails the start rig and passes the solution", async ({ page }) => {
    await page.goto("/courses/drone-basics/01-test-rig");
    await expect(page.getByRole("heading", { name: "Step 1: Check the wiring" })).toBeVisible();
    await expect(page.locator('[data-part="esc1"]')).toBeVisible({ timeout: 60_000 });
    const result = page.getByTestId("check-result");
    // Step 1 has its own wiring check, which unlocks the later steps.
    await page.getByRole("button", { name: "Check my work" }).click();
    await expect(result).toContainText("The next step is unlocked.", { timeout: 60_000 });
    for (let i = 0; i < 3; i++)
      await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Check my work" }).click();
    await expect(result).toContainText("tilted", { timeout: 150_000 });
    await page.getByRole("button", { name: "Show a hint" }).click();
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Load the solution" }).click();
    await page.getByRole("button", { name: "Check my work" }).click();
    await expect(result).toContainText("All checks passed. Lesson complete!", { timeout: 150_000 });
  });
});
