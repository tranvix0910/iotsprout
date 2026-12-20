/**
 * Aircraft (T15.22): each starter opens from its /robotics page, compiles for the Nano, runs in
 * the sandbox and really flies: the trainer rolls down the runway, lifts off and climbs, the
 * flying wing is thrown and climbs, the helicopter lifts off and hovers at 1 m, and the VTOL
 * climbs vertically to 8 m. Needs COMPILER_URL (the compiler service).
 */
import { expect, test, type Page } from "@playwright/test";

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

async function until(
  page: Page,
  ids: string[],
  done: (t: Record<string, number>) => boolean,
  timeout = 200_000,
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

test.describe("aircraft starters fly", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(300_000);

  test("trainer: rolls down the runway, takes off and climbs", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await openAndRun(page, "fixed-wing-plane", "aircraft-trainer");
    // It starts at the runway's west end (x = −60) and lifts off near x = −40 at about 9 s.
    const t = await until(page, ["time", "x", "y", "roll"], (t) => t.time! > 13);
    expect(t.x).toBeGreaterThan(0);
    expect(t.y).toBeGreaterThan(3);
    expect(Math.abs(t.roll!)).toBeLessThan(15);
    expect(errors).toEqual([]);
  });

  test("flying wing: thrown at 5 s, climbs away", async ({ page }) => {
    await openAndRun(page, "flying-wing", "aircraft-flying-wing");
    const t = await until(page, ["time", "x", "y"], (t) => t.time! > 11);
    expect(t.x).toBeGreaterThan(-20);
    expect(t.y).toBeGreaterThan(5);
  });

  test("helicopter: spools up, lifts off and hovers at 1 m", async ({ page }) => {
    await openAndRun(page, "helicopter", "aircraft-helicopter");
    const t = await until(page, ["time", "y", "heading", "roll", "pitch"], (t) => t.time! > 13);
    expect(Math.abs(t.y! - 1)).toBeLessThan(0.15);
    expect(Math.abs(t.heading!)).toBeLessThan(15);
    expect(Math.max(Math.abs(t.roll!), Math.abs(t.pitch!))).toBeLessThan(10);
  });

  test("VTOL: climbs vertically to 8 m as a quad", async ({ page }) => {
    await openAndRun(page, "hybrid-vtol", "aircraft-vtol");
    const t = await until(page, ["time", "x", "y"], (t) => t.time! > 13);
    expect(Math.abs(t.y! - 8)).toBeLessThan(0.8);
    expect(Math.abs(t.x! + 60)).toBeLessThan(6);
  });
});

test("the aircraft pages link their course and starters", async ({ page }) => {
  for (const slug of ["fixed-wing-plane", "flying-wing", "helicopter", "hybrid-vtol"]) {
    await page.goto(`/robotics/${slug}`);
    await expect(page.getByTestId("open-starter")).toBeVisible();
    await expect(page.getByText("coming in a later release")).toHaveCount(0);
    await expect(
      page.getByRole("main").locator('a[href="/courses/aircraft-and-helicopters"]'),
    ).toBeVisible();
  }
});
